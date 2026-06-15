// Next-item selection per session scope. Handles bundle grouping (reading phase +
// ordered members), priority-weighted resurfacing, and recency down-weighting.
import { db } from "./db.js";
import { CONFIG } from "./config.js";
import { resolveCap } from "./caps.js";
import { elapsedSeconds } from "./time.js";
import {
  SECTION_COMPOSITION,
  type BundleRow,
  type QuestionRow,
  type Qtype,
  type Section,
  type SessionRow,
} from "./types.js";

export interface NextItem {
  done: boolean;
  question?: QuestionRow;
  bundle?: BundleRow;
  needsReading: boolean;
  capS: number | null;
  readingCapS?: number;
  index: number; // 1-based position in this session
  total?: number; // planned total when known (section / plan-based)
}

const getQuestionById = db.prepare(`SELECT * FROM questions WHERE id = ?`);
const getBundleById = db.prepare(`SELECT * FROM bundles WHERE id = ?`);
const attemptedIdsStmt = db.prepare(
  `SELECT DISTINCT question_id FROM attempts WHERE session_id = ?`
);
const bundleReadingDoneStmt = db.prepare(
  `SELECT 1 FROM attempts WHERE session_id = ? AND bundle_id = ? LIMIT 1`
);

function attemptedSet(sessionId: number): Set<number> {
  const rows = attemptedIdsStmt.all(sessionId) as { question_id: number }[];
  return new Set(rows.map((r) => r.question_id));
}

function qtypeFilter(session: SessionRow): Qtype[] {
  if (session.scope === "drill" && session.qtype_filter) {
    return [session.qtype_filter];
  }
  if (session.scope === "section" && session.section) {
    return SECTION_COMPOSITION[session.section].qtypes;
  }
  // mixed: all types (or restricted by section_order if provided)
  if (session.section_order) {
    try {
      const sections = JSON.parse(session.section_order) as Section[];
      return sections.flatMap((s) => SECTION_COMPOSITION[s].qtypes);
    } catch {
      /* fall through */
    }
  }
  return SECTION_COMPOSITION.quant.qtypes
    .concat(SECTION_COMPOSITION.verbal.qtypes)
    .concat(SECTION_COMPOSITION.data_insights.qtypes);
}

interface Candidate {
  questionId: number;
  bundleId: number | null;
  priority: number;
  lastSeenAt: string | null;
}

// Entry points for a fresh pick: standalone questions + first member of each bundle.
const candidatesStmt = db.prepare(`
  SELECT q.id AS questionId, q.bundle_id AS bundleId,
         COALESCE(r.priority, 1.0) AS priority,
         r.last_seen_at AS lastSeenAt,
         q.bundle_order AS bundleOrder
    FROM questions q
    LEFT JOIN resurfacing r ON r.question_id = q.id
   WHERE q.qtype = ?
`);

function entryCandidates(qtypes: Qtype[]): Candidate[] {
  const out: Candidate[] = [];
  for (const qt of qtypes) {
    const rows = candidatesStmt.all(qt) as (Candidate & {
      bundleOrder: number | null;
    })[];
    for (const r of rows) {
      // For bundles, only the first member is an entry point.
      if (r.bundleId !== null && r.bundleOrder !== 1) continue;
      out.push({
        questionId: r.questionId,
        bundleId: r.bundleId,
        priority: r.priority,
        lastSeenAt: r.lastSeenAt,
      });
    }
  }
  return out;
}

function weightedPick(cands: Candidate[]): Candidate | null {
  if (cands.length === 0) return null;
  const cooldownS = CONFIG.resurfaceCooldownHours * 3600;
  const weights = cands.map((c) => {
    let w = Math.max(0.01, c.priority);
    if (c.lastSeenAt && elapsedSeconds(c.lastSeenAt) < cooldownS) {
      w *= 0.1; // recently seen: strongly down-weight, but not impossible
    }
    return w;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * total;
  for (let i = 0; i < cands.length; i++) {
    r -= weights[i];
    if (r <= 0) return cands[i];
  }
  return cands[cands.length - 1];
}

// Next unattempted member (lowest order) of an in-progress bundle, if any.
const inProgressBundleMemberStmt = db.prepare(`
  SELECT q.* FROM questions q
   WHERE q.bundle_id IN (
     SELECT DISTINCT bundle_id FROM attempts
      WHERE session_id = @sid AND bundle_id IS NOT NULL
   )
     AND q.id NOT IN (
     SELECT question_id FROM attempts WHERE session_id = @sid
   )
   ORDER BY q.bundle_id, q.bundle_order
   LIMIT 1
`);

function bundleMembersOrdered(bundleId: number): QuestionRow[] {
  return db
    .prepare(
      `SELECT * FROM questions WHERE bundle_id = ? ORDER BY bundle_order`
    )
    .all(bundleId) as QuestionRow[];
}

function buildItem(
  session: SessionRow,
  q: QuestionRow,
  index: number,
  total?: number
): NextItem {
  const capS = resolveCap(q.qtype, session.mode);
  let bundle: BundleRow | undefined;
  let needsReading = false;
  let readingCapS: number | undefined;
  if (q.bundle_id !== null) {
    bundle = getBundleById.get(q.bundle_id) as BundleRow;
    // Reading phase is shown once per bundle per session, before its first member.
    const seen = bundleReadingDoneStmt.get(session.id, q.bundle_id);
    if (!seen) {
      needsReading = true;
      readingCapS = bundle.reading_cap_s;
    }
  }
  return { done: false, question: q, bundle, needsReading, capS, readingCapS, index, total };
}

/** Section / plan-based sessions store a flat question-id plan in config_json. */
function planFor(session: SessionRow): number[] | null {
  if (!session.config_json) return null;
  try {
    const cfg = JSON.parse(session.config_json) as { plan?: number[] };
    return Array.isArray(cfg.plan) ? cfg.plan : null;
  } catch {
    return null;
  }
}

export function nextItem(session: SessionRow): NextItem {
  const done = attemptedSet(session.id);

  // Plan-based (section): follow the precomputed order.
  const plan = planFor(session);
  if (plan) {
    const next = plan.find((id) => !done.has(id));
    if (next === undefined) {
      return { done: true, needsReading: false, capS: null, index: done.size, total: plan.length };
    }
    const q = getQuestionById.get(next) as QuestionRow;
    return buildItem(session, q, done.size + 1, plan.length);
  }

  // Continue an in-progress bundle first (no reading phase re-shown).
  const cont = inProgressBundleMemberStmt.get({ sid: session.id }) as
    | QuestionRow
    | undefined;
  if (cont) return buildItem(session, cont, done.size + 1);

  // Otherwise pick a fresh entry point (priority-weighted, recency-aware).
  const cands = entryCandidates(qtypeFilter(session)).filter(
    (c) => !done.has(c.questionId)
  );
  const pick = weightedPick(cands);
  if (!pick) {
    return { done: true, needsReading: false, capS: null, index: done.size };
  }
  const q = getQuestionById.get(pick.questionId) as QuestionRow;
  return buildItem(session, q, done.size + 1);
}

/**
 * Build a presentation plan for a full timed section. Bundles are kept contiguous;
 * counts are capped at what the seeded bank can supply (demo banks are small).
 */
export function buildSectionPlan(section: Section): number[] {
  const comp = SECTION_COMPOSITION[section];
  const target = comp.count;
  const plan: number[] = [];
  const usedBundles = new Set<number>();

  const rows = db
    .prepare(
      `SELECT q.id, q.bundle_id, q.bundle_order, COALESCE(r.priority,1.0) AS priority
         FROM questions q
         LEFT JOIN resurfacing r ON r.question_id = q.id
        WHERE q.section = ?
        ORDER BY r.priority DESC, q.bundle_id, q.bundle_order`
    )
    .all(section) as {
    id: number;
    bundle_id: number | null;
    bundle_order: number | null;
    priority: number;
  }[];

  for (const row of rows) {
    if (plan.length >= target) break;
    if (row.bundle_id === null) {
      plan.push(row.id);
    } else if (!usedBundles.has(row.bundle_id)) {
      usedBundles.add(row.bundle_id);
      for (const m of bundleMembersOrdered(row.bundle_id)) {
        if (plan.length >= target) break;
        plan.push(m.id);
      }
    }
  }
  return plan;
}

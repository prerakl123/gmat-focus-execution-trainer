// Analytics aggregates. The careless-rate is the scoreboard (§1, §16).
import { db } from "./db.js";
import { CONFIG } from "./config.js";
import { ALL_QTYPES, QTYPE_LABELS, type Mode, type Qtype } from "./types.js";

export interface Filter {
  mode?: Mode;
  from?: string; // ISO date (inclusive)
  to?: string; // ISO date (inclusive)
}

function whereClause(f: Filter): { sql: string; params: unknown[] } {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (f.mode) {
    clauses.push("a.mode = ?");
    params.push(f.mode);
  }
  if (f.from) {
    clauses.push("a.presented_at >= ?");
    params.push(f.from);
  }
  if (f.to) {
    // include the whole 'to' day
    clauses.push("a.presented_at <= ?");
    params.push(f.to.length === 10 ? f.to + "T23:59:59.999Z" : f.to);
  }
  return { sql: clauses.length ? "WHERE " + clauses.join(" AND ") : "", params };
}

function median(nums: number[]): number | null {
  if (nums.length === 0) return null;
  const s = [...nums].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export interface QtypeStats {
  qtype: Qtype;
  label: string;
  attempts: number;
  answered: number;
  accuracyPct: number | null;
  medianTimeS: number | null;
  carelessRatePct: number | null;
  timeoutRatePct: number | null;
  bailRatePct: number | null;
}

export function statsByQtype(f: Filter): QtypeStats[] {
  const { sql, params } = whereClause(f);
  const rows = db
    .prepare(
      `SELECT q.qtype AS qtype, a.time_taken_s AS t, a.is_correct AS correct,
              a.cause_tag AS cause, a.bailed AS bailed
         FROM attempts a JOIN questions q ON q.id = a.question_id ${sql}`
    )
    .all(...params) as {
    qtype: Qtype;
    t: number;
    correct: number | null;
    cause: string | null;
    bailed: number;
  }[];

  const byType = new Map<Qtype, typeof rows>();
  for (const r of rows) {
    if (!byType.has(r.qtype)) byType.set(r.qtype, []);
    byType.get(r.qtype)!.push(r);
  }

  const out: QtypeStats[] = [];
  for (const qtype of ALL_QTYPES) {
    const rs = byType.get(qtype) ?? [];
    const attempts = rs.length;
    const answered = rs.filter((r) => r.correct !== null).length;
    const correct = rs.filter((r) => r.correct === 1).length;
    const careless = rs.filter((r) => r.cause === "careless").length;
    const timeout = rs.filter((r) => r.cause === "timeout").length;
    const bailed = rs.filter((r) => r.bailed === 1).length;
    const pct = (n: number, d: number) => (d > 0 ? (100 * n) / d : null);
    out.push({
      qtype,
      label: QTYPE_LABELS[qtype],
      attempts,
      answered,
      accuracyPct: pct(correct, answered),
      medianTimeS: median(rs.map((r) => r.t)),
      carelessRatePct: pct(careless, attempts),
      timeoutRatePct: pct(timeout, attempts),
      bailRatePct: pct(bailed, attempts),
    });
  }
  return out;
}

/** 7-day Race-mode careless-rate, used for the Overspeed nudge (§14.7). */
export function recentRaceCarelessRate(): { rate: number; attempts: number } {
  const since = new Date(
    Date.now() - CONFIG.carelessNudgeWindowDays * 86400_000
  ).toISOString();
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n,
              SUM(CASE WHEN cause_tag = 'careless' THEN 1 ELSE 0 END) AS careless
         FROM attempts
        WHERE mode = 'race' AND presented_at >= ?`
    )
    .get(since) as { n: number; careless: number | null };
  const n = row.n ?? 0;
  const careless = row.careless ?? 0;
  return { rate: n > 0 ? careless / n : 0, attempts: n };
}

export function shouldNudgeOverspeed(): boolean {
  return recentRaceCarelessRate().rate > CONFIG.carelessNudgeThreshold;
}

/**
 * Bailed-but-reachable (§10, M3): of questions bailed at least once, how many were
 * later answered correctly in Accuracy mode? High reachability => bailing too early.
 */
export interface ReachableStats {
  qtype: Qtype;
  label: string;
  bailedQuestions: number;
  laterCorrectInAccuracy: number;
  reachablePct: number | null;
}

export function bailedReachable(): ReachableStats[] {
  const bailed = db
    .prepare(
      `SELECT DISTINCT a.question_id AS qid, q.qtype AS qtype
         FROM attempts a JOIN questions q ON q.id = a.question_id
        WHERE a.bailed = 1`
    )
    .all() as { qid: number; qtype: Qtype }[];

  const laterCorrect = db.prepare(
    `SELECT 1 FROM attempts
      WHERE question_id = ? AND mode = 'accuracy' AND is_correct = 1 LIMIT 1`
  );

  const byType = new Map<Qtype, { total: number; reachable: number }>();
  for (const b of bailed) {
    const e = byType.get(b.qtype) ?? { total: 0, reachable: 0 };
    e.total++;
    if (laterCorrect.get(b.qid)) e.reachable++;
    byType.set(b.qtype, e);
  }

  const out: ReachableStats[] = [];
  for (const [qtype, e] of byType) {
    out.push({
      qtype,
      label: QTYPE_LABELS[qtype],
      bailedQuestions: e.total,
      laterCorrectInAccuracy: e.reachable,
      reachablePct: e.total > 0 ? (100 * e.reachable) / e.total : null,
    });
  }
  return out.sort((a, b) => (b.reachablePct ?? 0) - (a.reachablePct ?? 0));
}

/** Daily careless-rate trend per qtype (§13 M3 trend charts). */
export interface TrendPoint {
  day: string;
  qtype: Qtype;
  attempts: number;
  carelessPct: number | null;
  medianTimeS: number | null;
}

export function carelessTrend(f: Filter): TrendPoint[] {
  const { sql, params } = whereClause(f);
  const rows = db
    .prepare(
      `SELECT substr(a.presented_at,1,10) AS day, q.qtype AS qtype,
              a.cause_tag AS cause, a.time_taken_s AS t
         FROM attempts a JOIN questions q ON q.id = a.question_id ${sql}
        ORDER BY day`
    )
    .all(...params) as {
    day: string;
    qtype: Qtype;
    cause: string | null;
    t: number;
  }[];

  const groups = new Map<string, { cause: (string | null)[]; t: number[] }>();
  for (const r of rows) {
    const key = `${r.day}|${r.qtype}`;
    const g = groups.get(key) ?? { cause: [], t: [] };
    g.cause.push(r.cause);
    g.t.push(r.t);
    groups.set(key, g);
  }
  const out: TrendPoint[] = [];
  for (const [key, g] of groups) {
    const [day, qtype] = key.split("|") as [string, Qtype];
    const careless = g.cause.filter((c) => c === "careless").length;
    out.push({
      day,
      qtype,
      attempts: g.cause.length,
      carelessPct: g.cause.length ? (100 * careless) / g.cause.length : null,
      medianTimeS: median(g.t),
    });
  }
  return out.sort((a, b) => (a.day < b.day ? -1 : 1));
}

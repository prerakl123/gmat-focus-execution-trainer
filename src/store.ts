// Common DB reads/writes shared across routes.
import { db } from "./db.js";
import { nowIso } from "./time.js";
import { capsSnapshot } from "./caps.js";
import { buildSectionPlan } from "./selection.js";
import type {
  AttemptRow,
  Mode,
  QuestionRow,
  Scope,
  Section,
  SessionRow,
  Qtype,
} from "./types.js";

const getSessionStmt = db.prepare(`SELECT * FROM sessions WHERE id = ?`);
const getAttemptStmt = db.prepare(`SELECT * FROM attempts WHERE id = ?`);
const getQuestionStmt = db.prepare(`SELECT * FROM questions WHERE id = ?`);

export function getSession(id: number): SessionRow | undefined {
  return getSessionStmt.get(id) as SessionRow | undefined;
}
export function getAttempt(id: number): AttemptRow | undefined {
  return getAttemptStmt.get(id) as AttemptRow | undefined;
}
export function getQuestion(id: number): QuestionRow | undefined {
  return getQuestionStmt.get(id) as QuestionRow | undefined;
}

const createSessionStmt = db.prepare(`
  INSERT INTO sessions (mode, scope, section, qtype_filter, section_order, started_at, config_json)
  VALUES (@mode, @scope, @section, @qtype_filter, @section_order, @started_at, @config_json)
`);

export interface NewSession {
  mode: Mode;
  scope: Scope;
  section?: Section | null;
  qtypeFilter?: Qtype | null;
  sectionOrder?: Section[] | null;
}

export function createSession(s: NewSession): number {
  const config: Record<string, unknown> = { caps: capsSnapshot() };
  // For full-section scope, precompute the question plan so order is stable.
  if (s.scope === "section" && s.section) {
    config.plan = buildSectionPlan(s.section);
  }
  const info = createSessionStmt.run({
    mode: s.mode,
    scope: s.scope,
    section: s.section ?? null,
    qtype_filter: s.qtypeFilter ?? null,
    section_order: s.sectionOrder ? JSON.stringify(s.sectionOrder) : null,
    started_at: nowIso(),
    config_json: JSON.stringify(config),
  });
  return Number(info.lastInsertRowid);
}

const endSessionStmt = db.prepare(
  `UPDATE sessions SET ended_at = ? WHERE id = ? AND ended_at IS NULL`
);
export function endSession(id: number): void {
  endSessionStmt.run(nowIso(), id);
}

export const insertAttemptStmt = db.prepare(`
  INSERT INTO attempts
    (session_id, question_id, bundle_id, mode, cap_s, reading_time_s, time_taken_s,
     capped, bailed, answer_json, is_correct, cause_tag, flagged, presented_at, answered_at)
  VALUES
    (@session_id, @question_id, @bundle_id, @mode, @cap_s, @reading_time_s, @time_taken_s,
     @capped, @bailed, @answer_json, @is_correct, @cause_tag, @flagged, @presented_at, @answered_at)
`);

export const setCauseTagStmt = db.prepare(
  `UPDATE attempts SET cause_tag = ? WHERE id = ?`
);

export const setFlagStmt = db.prepare(
  `UPDATE attempts SET flagged = ? WHERE id = ?`
);

export const updateAttemptAnswerStmt = db.prepare(`
  UPDATE attempts
     SET answer_json = @answer_json, is_correct = @is_correct, cause_tag = @cause_tag
   WHERE id = @id
`);

// Whether this bundle already has a recorded attempt in the session (=> not first).
const bundleHasAttemptStmt = db.prepare(
  `SELECT 1 FROM attempts WHERE session_id = ? AND bundle_id = ? LIMIT 1`
);
export function bundleHasAttempt(sessionId: number, bundleId: number): boolean {
  return !!bundleHasAttemptStmt.get(sessionId, bundleId);
}

export function sessionAttempts(sessionId: number): AttemptRow[] {
  return db
    .prepare(
      `SELECT * FROM attempts WHERE session_id = ? ORDER BY id`
    )
    .all(sessionId) as AttemptRow[];
}

// Spaced-resurfacing state (§10). Resurface weak TYPES, not memorized items:
// down-weight anything seen recently and weight selection by priority.
import { db } from "./db.js";
import { nowIso } from "./time.js";
import type { CauseTag } from "./types.js";

const PRIORITY_CAP = 8.0;
const PRIORITY_FLOOR = 0.25;

const getRes = db.prepare(
  `SELECT priority FROM resurfacing WHERE question_id = ?`
);
const ensureRes = db.prepare(
  `INSERT INTO resurfacing (question_id, priority) VALUES (?, 1.0)
   ON CONFLICT(question_id) DO NOTHING`
);
const updateRes = db.prepare(`
  UPDATE resurfacing
     SET priority = @priority,
         last_seen_at = @last_seen_at,
         times_seen = times_seen + 1,
         times_wrong = times_wrong + @wrong
   WHERE question_id = @question_id
`);

export function updatePriority(params: {
  questionId: number;
  isCorrect: boolean | null;
  causeTag: CauseTag | null;
  bailed: boolean;
}): void {
  const { questionId, isCorrect, causeTag, bailed } = params;
  ensureRes.run(questionId);
  const row = getRes.get(questionId) as { priority: number } | undefined;
  let p = row ? row.priority : 1.0;

  // Unanswered/timeout (isCorrect === null) counts as wrong for resurfacing.
  const wrong = isCorrect !== true || bailed;
  if (wrong) {
    p = p * 2;
  } else if (isCorrect === true && causeTag === "clean") {
    p = p * 0.5;
  }
  if (causeTag === "careless") {
    p = p + 1.0; // careless misses should return soon
  }

  p = Math.min(PRIORITY_CAP, Math.max(PRIORITY_FLOOR, p));
  updateRes.run({
    question_id: questionId,
    priority: p,
    last_seen_at: nowIso(),
    wrong: wrong ? 1 : 0,
  });
}

export interface TypePriority {
  qtype: string;
  avg_priority: number;
  total_seen: number;
  total_wrong: number;
}

const typePriorityStmt = db.prepare(`
  SELECT q.qtype AS qtype,
         AVG(r.priority) AS avg_priority,
         SUM(r.times_seen) AS total_seen,
         SUM(r.times_wrong) AS total_wrong
    FROM resurfacing r
    JOIN questions q ON q.id = r.question_id
   GROUP BY q.qtype
   ORDER BY avg_priority DESC
`);

export function typePriorities(): TypePriority[] {
  return typePriorityStmt.all() as TypePriority[];
}

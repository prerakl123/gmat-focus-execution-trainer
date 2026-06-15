// Grade a submitted answer against the stored correct answer (per format),
// and decide the auto cause-tag (or signal that the user must tag).
import type { CauseTag, Format } from "./types.js";

type Json = Record<string, unknown>;

function eq(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * Returns true/false for correctness, or null if no gradeable answer was given.
 */
export function grade(
  format: Format,
  correct: Json,
  answer: Json | null
): boolean | null {
  if (!answer || Object.keys(answer).length === 0) return null;

  switch (format) {
    case "mcq_single":
    case "data_sufficiency":
    case "multi_source_reasoning":
    case "reading_comprehension":
      if (answer.choice === undefined) return null;
      return answer.choice === correct.choice;

    case "two_part_analysis":
      if (answer.col1 === undefined || answer.col2 === undefined) return null;
      return answer.col1 === correct.col1 && answer.col2 === correct.col2;

    case "table_analysis":
    case "graphics_interpretation": {
      // Every key in the correct answer must be present and equal.
      const keys = Object.keys(correct);
      if (keys.length === 0) return false;
      for (const k of keys) {
        if (answer[k] === undefined) return null;
        if (!eq(answer[k], correct[k])) return false;
      }
      return true;
    }

    default:
      return null;
  }
}

export const NEEDS_TAG = "__NEEDS_TAG__" as const;
export type CauseResult = CauseTag | typeof NEEDS_TAG | null;

/**
 * Decide the cause tag automatically where the spec allows, otherwise return
 * NEEDS_TAG to signal the UI must force a one-tap tag.
 *
 *  - bailed                      -> no forced tag (the bail flag is the signal)
 *  - capped & not correct        -> 'timeout' (auto)
 *  - correct & within cap        -> 'clean'   (auto)
 *  - correct & over cap          -> no forced tag (optional, encouraged) -> null
 *  - wrong & within cap          -> NEEDS_TAG (careless | stuck | concept)
 */
export function autoCause(params: {
  bailed: boolean;
  capped: boolean;
  isCorrect: boolean | null;
}): CauseResult {
  const { bailed, capped, isCorrect } = params;
  if (bailed) return null;
  if (capped && isCorrect !== true) return "timeout";
  if (isCorrect === true) return capped ? null : "clean";
  // wrong (or unanswered) and not capped
  return NEEDS_TAG;
}

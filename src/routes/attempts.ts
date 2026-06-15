// Attempt recording, cause-tagging, flagging, and the bundle reading phase.
import { Router } from "express";
import {
  bundleHasAttempt,
  getAttempt,
  getQuestion,
  getSession,
  insertAttemptStmt,
  setCauseTagStmt,
  setFlagStmt,
  updateAttemptAnswerStmt,
} from "../store.js";
import { resolveCap } from "../caps.js";
import { elapsedSeconds, isCapped, nowIso } from "../time.js";
import { autoCause, grade, NEEDS_TAG } from "../scoring.js";
import { updatePriority } from "../resurfacing.js";
import {
  completeReading,
  consumePendingReading,
} from "../readingState.js";
import type { CauseTag } from "../types.js";

export const attemptsRouter = Router();

const VALID_TAGS: CauseTag[] = ["careless", "stuck", "concept"];

function parseJson(s: unknown): Record<string, unknown> | null {
  if (!s) return null;
  if (typeof s === "object") return s as Record<string, unknown>;
  try {
    const v = JSON.parse(String(s));
    return v && typeof v === "object" ? v : null;
  } catch {
    return null;
  }
}

// --- Reading phase completion (bundles) ---------------------------------------
attemptsRouter.post("/session/:id/reading-done", (req, res) => {
  const sessionId = Number(req.params.id);
  const bundleId = Number(req.body.bundle_id);
  const presentedAt = String(req.body.reading_presented_at || nowIso());
  const readingTime = elapsedSeconds(presentedAt);
  if (sessionId && bundleId) {
    completeReading(sessionId, bundleId, readingTime);
  }
  res.redirect(`/session/${sessionId}/play`);
});

// --- Submit an answer (or a bail) --------------------------------------------
attemptsRouter.post("/api/attempts", (req, res) => {
  const b = req.body ?? {};
  const sessionId = Number(b.session_id);
  const questionId = Number(b.question_id);
  const session = getSession(sessionId);
  const question = getQuestion(questionId);
  if (!session || !question) {
    res.status(400).send("Invalid session or question");
    return;
  }

  const presentedAt = String(b.presented_at || nowIso());
  const answeredAt = nowIso();
  const timeTaken = elapsedSeconds(presentedAt, answeredAt);
  const capS = resolveCap(question.qtype, session.mode);
  const bailed = b.bailed === "1" || b.bailed === 1 || b.bailed === true;
  const flagged = b.flagged === "1" || b.flagged === 1 || b.flagged === true;
  const capped = isCapped(timeTaken, capS);

  const answer = parseJson(b.answer_json);
  const correctAns = parseJson(question.correct_json) ?? {};
  const isCorrect = bailed && !answer ? null : grade(question.format, correctAns, answer);

  // Reading time is recorded on the bundle's FIRST member only.
  let readingTimeS: number | null = null;
  if (question.bundle_id !== null && !bundleHasAttempt(sessionId, question.bundle_id)) {
    const pending = consumePendingReading(sessionId, question.bundle_id);
    if (pending !== undefined) readingTimeS = pending;
  }

  const cause = autoCause({ bailed, capped, isCorrect });
  const needsTag = cause === NEEDS_TAG;
  const causeToStore = needsTag ? null : (cause as CauseTag | null);

  const info = insertAttemptStmt.run({
    session_id: sessionId,
    question_id: questionId,
    bundle_id: question.bundle_id,
    mode: session.mode,
    cap_s: capS ?? 0,
    reading_time_s: readingTimeS,
    time_taken_s: timeTaken,
    capped: capped ? 1 : 0,
    bailed: bailed ? 1 : 0,
    answer_json: answer ? JSON.stringify(answer) : null,
    is_correct: isCorrect === null ? null : isCorrect ? 1 : 0,
    cause_tag: causeToStore,
    flagged: flagged ? 1 : 0,
    presented_at: presentedAt,
    answered_at: answeredAt,
  });
  const attemptId = Number(info.lastInsertRowid);

  if (needsTag) {
    // Resurfacing priority is updated once the user supplies the tag.
    res.redirect(`/session/${sessionId}/tag/${attemptId}`);
    return;
  }

  updatePriority({
    questionId,
    isCorrect,
    causeTag: causeToStore,
    bailed,
  });

  if (session.mode === "accuracy" && !bailed) {
    res.redirect(`/session/${sessionId}/feedback/${attemptId}`);
  } else {
    res.redirect(`/session/${sessionId}/play`);
  }
});

// --- Force a cause tag (one tap) ---------------------------------------------
attemptsRouter.post("/api/attempts/:id/tag", (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = getAttempt(attemptId);
  const tag = String(req.body.cause) as CauseTag;
  if (!attempt || !VALID_TAGS.includes(tag)) {
    res.status(400).send("Invalid tag");
    return;
  }
  setCauseTagStmt.run(tag, attemptId);
  updatePriority({
    questionId: attempt.question_id,
    isCorrect: attempt.is_correct === null ? null : attempt.is_correct === 1,
    causeTag: tag,
    bailed: attempt.bailed === 1,
  });

  const session = getSession(attempt.session_id)!;
  if (session.mode === "accuracy" && attempt.bailed !== 1) {
    res.redirect(`/session/${attempt.session_id}/feedback/${attemptId}`);
  } else {
    res.redirect(`/session/${attempt.session_id}/play`);
  }
});

// --- Edit an answer on the review screen (real test allows up to 3/section) ---
const editsBySession = new Map<number, number>();
const MAX_EDITS = 3;

attemptsRouter.post("/api/attempts/:id/edit", (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = getAttempt(attemptId);
  if (!attempt) {
    res.status(404).send("Attempt not found");
    return;
  }
  const used = editsBySession.get(attempt.session_id) ?? 0;
  if (used >= MAX_EDITS) {
    res.redirect(`/session/${attempt.session_id}/review?error=limit`);
    return;
  }
  const question = getQuestion(attempt.question_id)!;
  const answer = parseJson(req.body.answer_json);
  const correctAns = parseJson(question.correct_json) ?? {};
  const isCorrect = grade(question.format, correctAns, answer);

  updateAttemptAnswerStmt.run({
    id: attemptId,
    answer_json: answer ? JSON.stringify(answer) : null,
    is_correct: isCorrect === null ? null : isCorrect ? 1 : 0,
    cause_tag: attempt.cause_tag, // preserve existing tag
  });
  editsBySession.set(attempt.session_id, used + 1);
  res.redirect(`/session/${attempt.session_id}/review`);
});

// --- Toggle flag/bookmark on an existing attempt (review screen) --------------
attemptsRouter.post("/api/attempts/:id/flag", (req, res) => {
  const attemptId = Number(req.params.id);
  const attempt = getAttempt(attemptId);
  if (!attempt) {
    res.status(404).json({ ok: false });
    return;
  }
  const flagged = attempt.flagged === 1 ? 0 : 1;
  setFlagStmt.run(flagged, attemptId);
  res.json({ ok: true, flagged });
});

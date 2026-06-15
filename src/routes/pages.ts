// Server-rendered pages (EJS). Holds the play-state machine and dashboards.
import { Router } from "express";
import { db } from "../db.js";
import { getAttempt, getQuestion, getSession, sessionAttempts } from "../store.js";
import { nextItem } from "../selection.js";
import { isReadingDone } from "../readingState.js";
import { nowIso } from "../time.js";
import { listCaps } from "../caps.js";
import {
  bailedReachable,
  carelessTrend,
  recentRaceCarelessRate,
  shouldNudgeOverspeed,
  statsByQtype,
  type Filter,
} from "../analytics.js";
import { typePriorities } from "../resurfacing.js";
import {
  ALL_QTYPES,
  MODE_LABELS,
  QTYPE_LABELS,
  SECTION_COMPOSITION,
  type AttemptRow,
  type Mode,
  type QuestionRow,
} from "../types.js";

export const pagesRouter = Router();

function parse(s: string | null): any {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {
    return null;
  }
}

function bundleContent(bundleId: number | null): any {
  if (bundleId === null) return null;
  const row = db
    .prepare(`SELECT content_json FROM bundles WHERE id = ?`)
    .get(bundleId) as { content_json: string } | undefined;
  return row ? parse(row.content_json) : null;
}

// --- Home --------------------------------------------------------------------
pagesRouter.get("/", (_req, res) => {
  res.render("home", {
    title: "GMAT Focus Execution Trainer",
    qtypes: ALL_QTYPES,
    qtypeLabels: QTYPE_LABELS,
    sections: SECTION_COMPOSITION,
    nudgeOverspeed: shouldNudgeOverspeed(),
    raceCareless: recentRaceCarelessRate(),
  });
});

// --- Play state machine ------------------------------------------------------
pagesRouter.get("/session/:id/play", (req, res) => {
  const sessionId = Number(req.params.id);
  const session = getSession(sessionId);
  if (!session) {
    res.status(404).send("Session not found");
    return;
  }

  const item = nextItem(session);
  if (item.done || !item.question) {
    res.redirect(`/session/${sessionId}/summary`);
    return;
  }

  const q = item.question;
  let needsReading = item.needsReading;
  if (item.bundle && isReadingDone(sessionId, item.bundle.id)) {
    needsReading = false;
  }

  if (needsReading && item.bundle) {
    res.render("reading", {
      title: "Reading Phase",
      session,
      modeLabel: MODE_LABELS[session.mode],
      bundle: item.bundle,
      content: bundleContent(item.bundle.id),
      readingCapS: item.readingCapS ?? item.bundle.reading_cap_s,
      presentedAt: nowIso(),
      index: item.index,
      total: item.total,
    });
    return;
  }

  res.render("play", {
    title: "Question",
    session,
    modeLabel: MODE_LABELS[session.mode],
    qtypeLabel: QTYPE_LABELS[q.qtype],
    question: q,
    stem: parse(q.stem_json),
    options: parse(q.options_json),
    content: bundleContent(q.bundle_id),
    capS: item.capS,
    presentedAt: nowIso(),
    index: item.index,
    total: item.total,
  });
});

// --- Cause-tag interstitial --------------------------------------------------
pagesRouter.get("/session/:id/tag/:attemptId", (req, res) => {
  const attempt = getAttempt(Number(req.params.attemptId));
  if (!attempt) {
    res.status(404).send("Attempt not found");
    return;
  }
  const q = getQuestion(attempt.question_id)!;
  res.render("tag", {
    title: "Why was it wrong?",
    sessionId: attempt.session_id,
    attempt,
    qtypeLabel: QTYPE_LABELS[q.qtype],
    stem: parse(q.stem_json),
  });
});

// --- Feedback (accuracy mode only) -------------------------------------------
pagesRouter.get("/session/:id/feedback/:attemptId", (req, res) => {
  const attempt = getAttempt(Number(req.params.attemptId));
  if (!attempt) {
    res.status(404).send("Attempt not found");
    return;
  }
  const q = getQuestion(attempt.question_id)!;
  res.render("feedback", {
    title: "Feedback",
    sessionId: attempt.session_id,
    attempt,
    question: q,
    qtypeLabel: QTYPE_LABELS[q.qtype],
    stem: parse(q.stem_json),
    options: parse(q.options_json),
    correct: parse(q.correct_json),
    answer: parse(attempt.answer_json),
  });
});

// --- Session summary / review (reveals withheld correctness) -----------------
function summaryRows(sessionId: number) {
  const attempts = sessionAttempts(sessionId);
  return attempts.map((a) => {
    const q = getQuestion(a.question_id)!;
    return { attempt: a, question: q, label: QTYPE_LABELS[q.qtype] };
  });
}

pagesRouter.get("/session/:id/summary", (req, res) => {
  const sessionId = Number(req.params.id);
  const session = getSession(sessionId);
  if (!session) {
    res.status(404).send("Session not found");
    return;
  }
  const rows = summaryRows(sessionId);
  const answered = rows.filter((r) => r.attempt.is_correct !== null);
  const correct = rows.filter((r) => r.attempt.is_correct === 1).length;
  res.render("summary", {
    title: "Session Summary",
    session,
    modeLabel: MODE_LABELS[session.mode],
    rows,
    total: rows.length,
    answeredCount: answered.length,
    correct,
    bailed: rows.filter((r) => r.attempt.bailed === 1).length,
    timeout: rows.filter((r) => r.attempt.cause_tag === "timeout").length,
    careless: rows.filter((r) => r.attempt.cause_tag === "careless").length,
  });
});

// --- Review / edit screen (M3): bookmarks + edit up to 3 answers --------------
pagesRouter.get("/session/:id/review", (req, res) => {
  const sessionId = Number(req.params.id);
  const session = getSession(sessionId);
  if (!session) {
    res.status(404).send("Session not found");
    return;
  }
  const rows = summaryRows(sessionId).map((r) => ({
    ...r,
    stem: parse(r.question.stem_json),
    options: parse(r.question.options_json),
    answer: parse(r.attempt.answer_json),
  }));
  res.render("review", {
    title: "Review & Edit",
    session,
    rows,
    editsRemaining: 3,
    error: (req.query.error as string) || null,
  });
});

// --- Analytics dashboard -----------------------------------------------------
pagesRouter.get("/analytics", (req, res) => {
  const f: Filter = {};
  const q = req.query as Record<string, string>;
  if (q.mode && ["accuracy", "race", "overspeed"].includes(q.mode)) {
    f.mode = q.mode as Mode;
  }
  if (q.from) f.from = q.from;
  if (q.to) f.to = q.to;

  res.render("analytics", {
    title: "Analytics",
    filter: f,
    stats: statsByQtype(f),
    priorities: typePriorities(),
    reachable: bailedReachable(),
    trend: carelessTrend(f),
    raceCareless: recentRaceCarelessRate(),
    nudgeOverspeed: shouldNudgeOverspeed(),
    qtypeLabels: QTYPE_LABELS,
  });
});

// --- Caps editor -------------------------------------------------------------
pagesRouter.get("/caps", (_req, res) => {
  const caps = listCaps();
  const byType: Record<string, { race?: number; overspeed?: number }> = {};
  for (const c of caps) {
    (byType[c.qtype] ??= {})[c.mode] = c.cap_s;
  }
  res.render("caps", {
    title: "Time Caps",
    qtypes: ALL_QTYPES,
    qtypeLabels: QTYPE_LABELS,
    byType,
  });
});

// Runtime-tunable knobs (env-overridable). Keep training behavior as data, not code.

function num(name: string, fallback: number): number {
  const v = process.env[name];
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function bool(name: string, fallback: boolean): boolean {
  const v = process.env[name];
  if (v === undefined) return fallback;
  return v === "1" || v.toLowerCase() === "true";
}

export const CONFIG = {
  // Accuracy mode: if soft cap enabled, cap = race * multiplier; else no cap.
  accuracySoftCap: bool("ACCURACY_SOFT_CAP", false),
  accuracySoftMultiplier: num("ACCURACY_SOFT_MULTIPLIER", 1.5),

  // Resurfacing: avoid re-showing a question seen within this window (hours).
  resurfaceCooldownHours: num("RESURFACE_COOLDOWN_HOURS", 12),

  // Nudge: warn before Overspeed if 7-day Race careless-rate exceeds this (fraction).
  carelessNudgeThreshold: num("CARELESS_NUDGE_THRESHOLD", 0.15),
  carelessNudgeWindowDays: num("CARELESS_NUDGE_WINDOW_DAYS", 7),

  // Feedback: show correctness immediately only in accuracy mode (test-like otherwise).
  // Set RACE_INSTANT_FEEDBACK=1 to also reveal in race/overspeed.
  instantFeedbackInTimedModes: bool("RACE_INSTANT_FEEDBACK", false),

  port: num("PORT", 3000),
};

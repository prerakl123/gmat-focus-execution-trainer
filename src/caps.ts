// Cap resolution. Caps are DATA (caps table), editable at runtime via PATCH /api/caps.
// Accuracy mode applies no cap (or a soft +N% cap if configured) and is resolved here.
import { db } from "./db.js";
import { CONFIG } from "./config.js";
import type { CapRow, Mode, Qtype } from "./types.js";

const getCap = db.prepare(
  `SELECT cap_s FROM caps WHERE qtype = ? AND mode = ?`
);

/**
 * Resolve the in-force cap (seconds) for a (qtype, mode).
 * Returns null when there is no cap (accuracy mode with soft cap disabled).
 */
export function resolveCap(qtype: Qtype, mode: Mode): number | null {
  if (mode === "accuracy") {
    if (!CONFIG.accuracySoftCap) return null;
    const race = getCap.get(qtype, "race") as { cap_s: number } | undefined;
    if (!race) return null;
    return Math.round(race.cap_s * CONFIG.accuracySoftMultiplier);
  }
  const row = getCap.get(qtype, mode) as { cap_s: number } | undefined;
  return row ? row.cap_s : null;
}

const listCapsStmt = db.prepare(
  `SELECT qtype, mode, cap_s FROM caps ORDER BY qtype, mode`
);

export function listCaps(): CapRow[] {
  return listCapsStmt.all() as CapRow[];
}

const updateCapStmt = db.prepare(`
  INSERT INTO caps (qtype, mode, cap_s) VALUES (@qtype, @mode, @cap_s)
  ON CONFLICT(qtype, mode) DO UPDATE SET cap_s = excluded.cap_s
`);

export function setCap(qtype: Qtype, mode: "race" | "overspeed", capS: number): void {
  updateCapStmt.run({ qtype, mode, cap_s: Math.max(1, Math.round(capS)) });
}

/** Snapshot of all caps for storing in sessions.config_json (reproducibility). */
export function capsSnapshot(): Record<string, Record<string, number>> {
  const out: Record<string, Record<string, number>> = {};
  for (const c of listCaps()) {
    (out[c.qtype] ??= {})[c.mode] = c.cap_s;
  }
  return out;
}

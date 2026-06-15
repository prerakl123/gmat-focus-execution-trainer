// Runtime cap editing (§14.2): change a cap with no code edit; next question uses it.
import { Router } from "express";
import { listCaps, setCap } from "../caps.js";
import { ALL_QTYPES, type Qtype } from "../types.js";

export const capsRouter = Router();

const QTYPES = new Set<string>(ALL_QTYPES);

function applyUpdate(qtype: string, mode: string, capS: number): boolean {
  if (!QTYPES.has(qtype)) return false;
  if (mode !== "race" && mode !== "overspeed") return false;
  if (!Number.isFinite(capS) || capS <= 0) return false;
  setCap(qtype as Qtype, mode, capS);
  return true;
}

capsRouter.get("/api/caps", (_req, res) => {
  res.json(listCaps());
});

capsRouter.patch("/api/caps", (req, res) => {
  const { qtype, mode, cap_s } = req.body ?? {};
  if (!applyUpdate(String(qtype), String(mode), Number(cap_s))) {
    res.status(400).json({ ok: false, error: "Invalid cap update" });
    return;
  }
  res.json({ ok: true, caps: listCaps() });
});

// Form-friendly POST (the caps editor page) -> redirect back.
capsRouter.post("/caps", (req, res) => {
  const { qtype, mode, cap_s } = req.body ?? {};
  applyUpdate(String(qtype), String(mode), Number(cap_s));
  res.redirect("/caps");
});

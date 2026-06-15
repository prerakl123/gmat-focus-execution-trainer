// Session lifecycle.
import { Router } from "express";
import { createSession, endSession, getSession } from "../store.js";
import type { Mode, Scope, Section, Qtype } from "../types.js";

export const sessionsRouter = Router();

const MODES: Mode[] = ["accuracy", "race", "overspeed"];
const SCOPES: Scope[] = ["drill", "section", "mixed"];

sessionsRouter.post("/api/sessions", (req, res) => {
  const body = req.body ?? {};
  const mode = (MODES.includes(body.mode) ? body.mode : "accuracy") as Mode;
  const scope = (SCOPES.includes(body.scope) ? body.scope : "drill") as Scope;

  const section = (body.section || null) as Section | null;
  const qtypeFilter = (body.qtype_filter || null) as Qtype | null;
  let sectionOrder: Section[] | null = null;
  if (body.section_order) {
    sectionOrder = Array.isArray(body.section_order)
      ? body.section_order
      : String(body.section_order)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean) as Section[];
  }

  const id = createSession({ mode, scope, section, qtypeFilter, sectionOrder });
  res.redirect(`/session/${id}/play`);
});

sessionsRouter.post("/api/sessions/:id/end", (req, res) => {
  const id = Number(req.params.id);
  if (getSession(id)) endSession(id);
  const wantsJson = req.headers.accept?.includes("application/json");
  if (wantsJson) return res.json({ ok: true });
  res.redirect(`/session/${id}/summary`);
});

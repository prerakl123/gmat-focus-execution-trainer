// JSON analytics endpoints (consumed by the dashboard's inline-SVG charts).
import { Router } from "express";
import {
  carelessTrend,
  statsByQtype,
  type Filter,
} from "../analytics.js";
import type { Mode } from "../types.js";

export const analyticsRouter = Router();

function filterFromQuery(q: Record<string, unknown>): Filter {
  const f: Filter = {};
  if (q.mode && ["accuracy", "race", "overspeed"].includes(String(q.mode))) {
    f.mode = String(q.mode) as Mode;
  }
  if (q.from) f.from = String(q.from);
  if (q.to) f.to = String(q.to);
  return f;
}

analyticsRouter.get("/api/analytics/by-qtype", (req, res) => {
  res.json(statsByQtype(filterFromQuery(req.query as Record<string, unknown>)));
});

analyticsRouter.get("/api/analytics/trend", (req, res) => {
  res.json(carelessTrend(filterFromQuery(req.query as Record<string, unknown>)));
});

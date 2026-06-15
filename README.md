# GMAT Focus Execution Trainer

A **timed-execution trainer** for the GMAT Focus Edition. This is *not* a question
bank or a teaching app — it is a whetstone for **pacing and consistency**. Its single
most important output is a per-question-type breakdown of *why* answers go wrong
(**careless / stuck / concept / timeout**) so you can drive the careless-rate down
while holding pace.

> **The careless-rate is the scoreboard — not the number of questions you've done.**
> Knowledge isn't the bottleneck; bleeding time and making careless slips under the
> clock is. Train accuracy and speed as separate skills, in separate modes, and watch
> one number: can you cut careless errors while keeping your median time under the cap?

## Setup (one command path)

```bash
npm install
npm run seed     # creates data/trainer.db, loads caps + demo questions (idempotent)
npm start        # builds (tsc) and serves at http://localhost:3000
```

Then open **http://localhost:3000**. During development use `npm run dev`
(auto-reload via tsx) or `npm run start:tsx` (run TS directly, no build).

- Change the port with `PORT=3210 npm start`.
- Everything is local: one SQLite file at `data/trainer.db`, no auth, no network egress.

## The three modes — and the order to use them

Use them **in this order**:

1. **Accuracy** (no clock). Rebuild a clean setup; kill careless errors. Use first and
   heavily. Correctness feedback + explanations are shown immediately.
2. **Race** (real per-type caps). The main training mode: hit the real budget
   consistently. Hitting the cap auto-advances and is logged as a **timeout**. Feedback
   is withheld until the session summary, to mimic the test.
3. **Overspeed** (deliberately tighter caps). Short doses only — builds time margin and
   the reflex to commit and move on. Lower accuracy here is expected and fine.

The app **defaults to Accuracy**. If you pick Overspeed while your 7-day Race
careless-rate is above 15%, it shows a (non-blocking) nudge: fix careless in Race first.

## How a session works

- **Drill** one question type, run a **Mixed** set, or sit a full timed **Section**
  (Quant 21 / Verbal 23 / Data Insights 20, 45 min each).
- Every question has a **server-authoritative countdown** (the client timer is only
  UX; the server recomputes your time on submit), a **Bail** button (flag-and-guess:
  abandon a time-sink — logged distinctly so analytics can later tell you whether you
  bail too early), and a **Flag** toggle.
- **Wrong answers force a one-tap cause tag** (careless / stuck / concept; keys 1–3).
  Correct-and-within-cap auto-tags `clean`; hitting the cap auto-tags `timeout`.
- **Composite questions (RC, MSR) are timed as bundles**: a one-time **reading phase**
  (its own cap) followed by each attached question on its own cap. Reading time is
  recorded separately from thinking time.

## Analytics

`/analytics` answers, per question type and filterable by mode + date range:
**accuracy %, median time, careless-rate, timeout-rate, bail-rate**. It also shows
resurfacing priority (which weak types to drill), a **bailed-but-reachable** table
(of questions you bailed, how many you later got right in Accuracy — high % means you
bail too early), and a careless-rate **trend** over time.

## Tuning caps

Caps are **data**, not code — keyed by `(qtype, mode)` and editable live:

- UI: **/caps** — change a value; the very next presented question uses it (no restart).
- API: `PATCH /api/caps` with `{ "qtype": "quant_problem_solving", "mode": "race", "cap_s": 110 }`.
- Defaults live in `seed/caps.json` (re-seeding upserts them).

Caps are intentionally per-type/per-mode and anchored on the real section budgets
(Quant ≈ 128s, Verbal ≈ 117s, DI ≈ 135s per question). There is **no** flat universal
cap by design — a single 69s cap would just train panic.

Optional environment knobs: `ACCURACY_SOFT_CAP=1` (+50% soft cap in Accuracy),
`RESURFACE_COOLDOWN_HOURS`, `CARELESS_NUDGE_THRESHOLD`, `RACE_INSTANT_FEEDBACK=1`.

## Adding your own questions

Ship-with content is a tiny demo set covering every format. Enter your real questions
as JSON, then load them:

```bash
npm run validate   # check every seed file without touching the DB
npm run seed       # idempotent upsert by external_id (also validates first)
```

See **[`seed/README.md`](seed/README.md)** for the full guide: per-format `correct_json`
shapes, the **bulk workflow** for loading lots of questions, **images/figures**, and
**equations**. The short version:

- **Bulk**: split questions across as many `seed/questions/*.json` (and `seed/bundles/*.json`)
  files as you like; the loader reads them all and upserts by a stable `external_id`.
  Re-seeding is incremental — add a batch file and re-run, no wipe needed.
- **Validation**: `npm run validate` (and `npm run seed`) refuse to load bad data and
  print the exact file + id + problem (duplicate ids, wrong `correct_json`, etc.).
- **Images**: drop files under `public/` (e.g. `public/figures/`) and reference by URL —
  `"stem_json": { "image": "/figures/q1.png" }` — works in every format.
- **Equations**: write LaTeX with `\( ... \)` (inline) / `\[ ... \]` (display); rendered
  by **MathJax**, served locally so it stays offline. Single-`$` is intentionally *not*
  a math delimiter, so dollar amounts render literally. Remember to escape backslashes in
  JSON (`\\(`, `\\frac`). Example: `q_ps_eq_demo` in the quant seed file.

## Project layout

```
src/            TypeScript: db, migrate, seed, validate, caps, scoring, resurfacing,
                selection, analytics, time, config, store, routes/*
views/          EJS server-rendered pages + per-format partials + partials/stemmedia
public/         styles.css, play.js (countdown/serializer/tabs/sort), charts/, figures/
seed/           caps.json, questions/*.json, bundles/*.json, README.md
data/           trainer.db (generated, gitignored)
```

## Tech

Node + TypeScript (ESM), Express, better-sqlite3, EJS. No bundler, no SPA framework,
runs entirely offline from this repo.

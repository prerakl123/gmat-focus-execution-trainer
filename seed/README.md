# Seed data — how to add real questions

This app ships with a **small demo set** that exercises every format. The real
question bank is yours to enter (from the Official Guide / official free questions /
GMAT Club, for personal use). Seeding is **idempotent**: it upserts by `external_id`,
so you can re-run `npm run seed` after editing files without creating duplicates.

```
seed/
  caps.json            # time caps (see "Tuning caps" in the main README)
  questions/*.json     # arrays of standalone questions
  bundles/*.json       # one composite (passage / sources) + its member questions
```

**Workflow for every change:**

```bash
npm run validate   # check all files WITHOUT touching the DB (do this first)
npm run seed       # upsert everything (it also validates and aborts on any error)
```

`npm run seed` runs the validator itself and **refuses to load anything** if a single
row is bad, so a typo in one file can never half-corrupt your bank.

## Standalone questions (`seed/questions/<anything>.json`)

A JSON **array** of question objects:

```json
[
  {
    "external_id": "q_ps_0001",          // unique, stable id (upsert key)
    "section": "quant",                  // quant | verbal | data_insights
    "qtype": "quant_problem_solving",    // see taxonomy below
    "format": "mcq_single",              // render hint, see formats below
    "difficulty": "medium",              // optional, informational only
    "stem_json": { "text": "..." },      // prompt (+ extra data per format)
    "options_json": { "choices": [...] },// answer options (shape per format)
    "correct_json": { "choice": "D" },   // correct answer (shape per format)
    "explanation": "...",                // optional; shown in Accuracy-mode feedback
    "source": "OG2026 #123"              // optional provenance note
  }
]
```

## Bundles (`seed/bundles/<anything>.json`)

One shared `content_json` (passage or tabbed sources) + its member questions.
`reading_cap_s` is the one-time reading phase budget for the whole set.

```json
{
  "bundle": {
    "external_id": "b_rc_0001",
    "section": "verbal",
    "bundle_type": "reading_comprehension",   // or "multi_source_reasoning"
    "reading_cap_s": 130,
    "content_json": { "word_count": 178, "title": "...", "passage": "..." }
  },
  "questions": [
    { "external_id": "q_rc_0001_a", "section": "verbal",
      "qtype": "verbal_reading_comprehension", "format": "mcq_single",
      "bundle_order": 1, "stem_json": {...}, "options_json": {...}, "correct_json": {...} }
  ]
}
```

- **RC**: `content_json` has `passage` (and `title`, `word_count`). Member `format` is `mcq_single`.
- **MSR**: `content_json` has `sources: [{ "tab": "Email", "body": "..." }, ...]`. Member `format` is `multi_source_reasoning`.

## qtype taxonomy

```
quant_problem_solving
verbal_critical_reasoning
verbal_reading_comprehension     (bundle member)
di_data_sufficiency
di_multi_source_reasoning        (bundle member)
di_two_part_analysis
di_table_analysis
di_graphics_interpretation
```

## Per-format `stem_json` / `options_json` / `correct_json` shapes

### `mcq_single` (Quant PS, CR, RC members)
```json
"stem_json":   { "text": "..." },
"options_json":{ "choices": [ { "id": "A", "text": "..." } ] },
"correct_json":{ "choice": "A" }
```

### `data_sufficiency` (DI)
The A–E answer set is fixed by the app; you only supply the question + two statements.
```json
"stem_json":   { "text": "What is n?", "statements": ["...", "..."] },
"correct_json":{ "choice": "C" }
```

### `two_part_analysis` (DI)
Two columns, one selection each, sharing a list of row options.
```json
"stem_json":   { "text": "...", "columns": [ {"id":"col1","label":"Muffins"}, {"id":"col2","label":"Cookies"} ] },
"options_json":{ "rows": [ {"id":"r10","text":"10"}, {"id":"r20","text":"20"} ] },
"correct_json":{ "col1": "r30", "col2": "r20" }
```

### `table_analysis` (DI)
A sortable data table + 2–3 true/false statements.
```json
"stem_json": {
  "text": "...",
  "table": { "columns": ["Office","Q1"], "rows": [ ["North",120] ] },
  "statements": [ {"id":"s1","text":"..."}, {"id":"s2","text":"..."} ]
},
"correct_json": { "s1": true, "s2": false }
```

### `graphics_interpretation` (DI)
A chart image (put files in `public/charts/`) + dropdown-completion sentences.
```json
"stem_json": {
  "text": "...",
  "image": "/charts/gi_0001.svg",
  "blanks": [ { "id":"blank1", "prefix":"The peak was", "suffix":".",
               "options":[ {"id":"apr","text":"April"} ] } ]
},
"correct_json": { "blank1": "apr", "blank2": "o25" }
```

### `multi_source_reasoning` (DI, bundle member)
Tabbed sources come from the bundle's `content_json`; the member is an MCQ.
```json
"stem_json":   { "text": "..." },
"options_json":{ "choices": [ { "id": "A", "text": "..." } ] },
"correct_json":{ "choice": "C" }
```

---

## Bulk entry — how to load a LOT of questions

There is no row limit and no special bulk format — the same JSON files scale fine.
Recommended approach:

1. **Split by type and batch**, not one giant file. Use as many files as you like; the
   loader reads *every* `.json` in `seed/questions/` and `seed/bundles/`. A practical
   convention:
   ```
   seed/questions/quant_og2026_001-050.json
   seed/questions/quant_gmatclub_batch1.json
   seed/questions/cr_og2026.json
   seed/bundles/rc_og2026_passage12.json
   ```
2. **Make `external_id` stable and unique** — it is the upsert key. A good scheme is
   `source_type_number`, e.g. `og26_ps_017`, `gc_cr_204`, `og26_rc_p12_q3`. Re-running
   `npm run seed` updates existing ids in place (no duplicates) and inserts new ones.
3. **Generate the JSON however you like** (spreadsheet → export, a script, by hand).
   The files are plain JSON arrays; nothing is database-specific.
4. **Always `npm run validate` before seeding.** With hundreds of questions you *will*
   fumble a `correct_json` id or duplicate an `external_id`; the validator prints the
   exact file + id + problem so you can fix it in seconds.
5. **Re-seed is incremental and safe.** Add a new batch file → `npm run seed` → only the
   new/changed rows are written. You never need to wipe `data/trainer.db`.

> Tip: if you maintain questions in a spreadsheet, keep one column per JSON field and a
> formula/script that emits the array. Keep `external_id` in column 1 so duplicates are
> easy to spot.

### Editing / fixing later
- Change a question: edit its object (same `external_id`) and re-seed — it updates.
- Remove a question: delete its object from the file. (Seed only inserts/updates; to
  drop a row from an already-seeded DB, delete it from the file **and** remove it from
  the DB, or just rebuild: `rm data/trainer.db* && npm run seed`.)

---

## Images & figures

Put image files anywhere under **`public/`** and reference them by their URL path
(the leading `/` maps to `public/`):

```
public/figures/og26_ps_017.png   ->  reference as  "/figures/og26_ps_017.png"
public/charts/gi_0001.svg        ->  reference as  "/charts/gi_0001.svg"
```

Attach images to **any** question via `stem_json`:

```json
"stem_json": {
  "text": "In the figure above, what is the area of the shaded region?",
  "image": "/figures/og26_ps_017.png"
}
```

- `image` (single string) and/or `images` (array of strings) are both supported and
  render right under the stem in every format.
- For `graphics_interpretation`, the chart is just the same `stem_json.image` field.
- SVG, PNG, JPG, GIF all work. SVG is ideal for diagrams/charts (crisp, tiny, text
  stays selectable). Keep files in the repo so the app stays fully offline.

---

## Equations (MathJax)

Equations are rendered by **MathJax v3**, served locally (offline) — no internet needed.
Write LaTeX inline in any text field (`stem_json.text`, choice `text`, statements,
`explanation`, RC passages, etc.).

**Delimiters:**

| Math type | Delimiter | Example in JSON |
|---|---|---|
| Inline | `\( ... \)` | `"If \\( x^2 = 9 \\), then..."` |
| Display (centered block) | `\[ ... \]` | `"\\[ \\int_0^1 x\\,dx = \\tfrac12 \\]"` |

**Important — escape the backslash in JSON.** JSON uses `\` for its own escapes, so a
LaTeX backslash must be written as `\\` in the file:

```json
"text": "Solve \\( \\frac{3x-7}{2} = x + 5 \\) for \\( x \\)."
```
renders as: Solve \(\frac{3x-7}{2} = x + 5\) for \(x\).

**Why not `$...$`?** Single-dollar math is deliberately **disabled** because GMAT
content is full of dollar amounts (`a $40 item`). Use `\( ... \)` for inline math and
plain `$` for currency — they won't collide.

Common bits: `\frac{a}{b}`, `x^2`, `x_{1}`, `\sqrt{2}`, `\le \ge \ne`, `\times \cdot`,
`\pi`, `\%`. Inequalities are fine inside math: `"\\( x < 5 \\)"` renders correctly
(the `<` is HTML-escaped on output and MathJax reads it back as a real `<`).

See `seed/questions/quant_problem_solving.json` → `q_ps_eq_demo` for a live example that
combines an equation and a figure.

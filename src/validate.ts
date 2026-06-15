// Validate seed files BEFORE inserting. Run with `npm run validate`.
// Catches the mistakes that bite during bulk entry: duplicate external_ids,
// missing fields, wrong correct_json shape per format, broken bundle members.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SEED_DIR } from "./paths.js";
import { ALL_QTYPES, type Format } from "./types.js";

const QTYPES = new Set<string>(ALL_QTYPES);
const SECTIONS = new Set(["quant", "verbal", "data_insights"]);
const FORMATS = new Set<Format>([
  "mcq_single",
  "data_sufficiency",
  "two_part_analysis",
  "table_analysis",
  "graphics_interpretation",
  "multi_source_reasoning",
  "reading_comprehension",
]);

export interface ValidationError {
  file: string;
  externalId: string;
  message: string;
}

function isStr(v: unknown): v is string {
  return typeof v === "string" && v.length > 0;
}

function checkQuestion(
  q: any,
  file: string,
  errors: ValidationError[],
  isBundleMember: boolean
): void {
  const id = q?.external_id ?? "(missing external_id)";
  const err = (m: string) => errors.push({ file, externalId: id, message: m });

  if (!isStr(q?.external_id)) err("external_id is required (non-empty string)");
  if (!SECTIONS.has(q?.section)) err(`section invalid: ${q?.section}`);
  if (!QTYPES.has(q?.qtype)) err(`qtype invalid: ${q?.qtype}`);
  if (!FORMATS.has(q?.format)) err(`format invalid: ${q?.format}`);
  if (!q?.stem_json || typeof q.stem_json !== "object")
    err("stem_json is required (object)");
  if (!q?.correct_json || typeof q.correct_json !== "object")
    err("correct_json is required (object)");
  if (isBundleMember && typeof q?.bundle_order !== "number")
    err("bundle members need a numeric bundle_order");

  const stem = q?.stem_json ?? {};
  const opts = q?.options_json ?? {};
  const correct = q?.correct_json ?? {};

  switch (q?.format as Format) {
    case "mcq_single":
    case "multi_source_reasoning":
    case "reading_comprehension":
      if (!Array.isArray(opts.choices) || opts.choices.length < 2)
        err("options_json.choices must list >= 2 choices");
      if (!isStr(correct.choice)) err("correct_json.choice (string) required");
      else if (
        Array.isArray(opts.choices) &&
        !opts.choices.some((c: any) => c.id === correct.choice)
      )
        err(`correct_json.choice "${correct.choice}" is not among the choice ids`);
      break;
    case "data_sufficiency":
      if (!Array.isArray(stem.statements) || stem.statements.length !== 2)
        err("stem_json.statements must be exactly 2 statements");
      if (!["A", "B", "C", "D", "E"].includes(correct.choice))
        err("correct_json.choice must be one of A-E");
      break;
    case "two_part_analysis":
      if (!Array.isArray(stem.columns) || stem.columns.length !== 2)
        err("stem_json.columns must define exactly 2 columns");
      if (!Array.isArray(opts.rows) || opts.rows.length < 2)
        err("options_json.rows must list the shared row options");
      for (const col of stem.columns || []) {
        if (!isStr(correct[col.id]))
          err(`correct_json missing selection for column "${col?.id}"`);
      }
      break;
    case "table_analysis":
      if (!stem.table || !Array.isArray(stem.table.rows))
        err("stem_json.table.rows required");
      if (!Array.isArray(stem.statements) || stem.statements.length < 1)
        err("stem_json.statements (true/false) required");
      for (const s of stem.statements || []) {
        if (typeof correct[s.id] !== "boolean")
          err(`correct_json.${s?.id} must be true/false`);
      }
      break;
    case "graphics_interpretation":
      if (!Array.isArray(stem.blanks) || stem.blanks.length < 1)
        err("stem_json.blanks required");
      for (const bl of stem.blanks || []) {
        if (!Array.isArray(bl.options) || bl.options.length < 2)
          err(`blank "${bl?.id}" needs >= 2 dropdown options`);
        if (!isStr(correct[bl.id]))
          err(`correct_json.${bl?.id} required`);
        else if (
          Array.isArray(bl.options) &&
          !bl.options.some((o: any) => o.id === correct[bl.id])
        )
          err(`correct_json.${bl?.id} "${correct[bl.id]}" not among that blank's option ids`);
      }
      break;
  }
}

export function validate(): ValidationError[] {
  const errors: ValidationError[] = [];
  const seenIds = new Map<string, string>(); // external_id -> file

  const note = (id: string, file: string) => {
    if (id && seenIds.has(id)) {
      errors.push({
        file,
        externalId: id,
        message: `duplicate external_id (also in ${seenIds.get(id)})`,
      });
    } else if (id) {
      seenIds.set(id, file);
    }
  };

  // Standalone questions
  const qDir = path.join(SEED_DIR, "questions");
  if (fs.existsSync(qDir)) {
    for (const f of fs.readdirSync(qDir).filter((x) => x.endsWith(".json"))) {
      const file = `questions/${f}`;
      let arr: any;
      try {
        arr = JSON.parse(fs.readFileSync(path.join(qDir, f), "utf-8"));
      } catch (e) {
        errors.push({ file, externalId: "-", message: `invalid JSON: ${(e as Error).message}` });
        continue;
      }
      if (!Array.isArray(arr)) {
        errors.push({ file, externalId: "-", message: "file must be a JSON array of questions" });
        continue;
      }
      for (const q of arr) {
        note(q?.external_id, file);
        checkQuestion(q, file, errors, false);
      }
    }
  }

  // Bundles
  const bDir = path.join(SEED_DIR, "bundles");
  if (fs.existsSync(bDir)) {
    for (const f of fs.readdirSync(bDir).filter((x) => x.endsWith(".json"))) {
      const file = `bundles/${f}`;
      let data: any;
      try {
        data = JSON.parse(fs.readFileSync(path.join(bDir, f), "utf-8"));
      } catch (e) {
        errors.push({ file, externalId: "-", message: `invalid JSON: ${(e as Error).message}` });
        continue;
      }
      const b = data?.bundle;
      if (!b) {
        errors.push({ file, externalId: "-", message: "missing top-level `bundle` object" });
      } else {
        note(b.external_id, file);
        if (!isStr(b.external_id)) errors.push({ file, externalId: "-", message: "bundle.external_id required" });
        if (!SECTIONS.has(b.section)) errors.push({ file, externalId: b.external_id, message: `bundle.section invalid: ${b.section}` });
        if (typeof b.reading_cap_s !== "number") errors.push({ file, externalId: b.external_id, message: "bundle.reading_cap_s (number) required" });
        if (!b.content_json || typeof b.content_json !== "object") errors.push({ file, externalId: b.external_id, message: "bundle.content_json required" });
      }
      if (!Array.isArray(data?.questions) || data.questions.length < 1) {
        errors.push({ file, externalId: b?.external_id ?? "-", message: "bundle needs a non-empty `questions` array" });
      } else {
        for (const q of data.questions) {
          note(q?.external_id, file);
          checkQuestion(q, file, errors, true);
        }
      }
    }
  }

  return errors;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const errors = validate();
  if (errors.length === 0) {
    console.log("✓ Seed data is valid.");
    process.exit(0);
  }
  console.error(`✗ ${errors.length} problem(s) found:\n`);
  for (const e of errors) {
    console.error(`  [${e.file}] ${e.externalId}: ${e.message}`);
  }
  process.exit(1);
}

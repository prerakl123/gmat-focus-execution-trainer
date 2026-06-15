// Idempotent seed: loads caps.json + questions/*.json + bundles/*.json into the DB.
// Upserts by external_id (content) / (qtype,mode) (caps). Safe to run repeatedly.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db } from "./db.js";
import { migrate } from "./migrate.js";
import { SEED_DIR } from "./paths.js";
import { validate } from "./validate.js";

interface RawQuestion {
  external_id: string;
  section: string;
  qtype: string;
  format: string;
  difficulty?: string | null;
  bundle_order?: number | null;
  stem_json: unknown;
  options_json?: unknown;
  correct_json: unknown;
  explanation?: string | null;
  source?: string | null;
}

const upsertBundle = db.prepare(`
  INSERT INTO bundles (external_id, section, bundle_type, content_json, reading_cap_s)
  VALUES (@external_id, @section, @bundle_type, @content_json, @reading_cap_s)
  ON CONFLICT(external_id) DO UPDATE SET
    section = excluded.section,
    bundle_type = excluded.bundle_type,
    content_json = excluded.content_json,
    reading_cap_s = excluded.reading_cap_s
`);

const upsertQuestion = db.prepare(`
  INSERT INTO questions
    (external_id, section, qtype, format, difficulty, bundle_id, bundle_order,
     stem_json, options_json, correct_json, explanation, source)
  VALUES
    (@external_id, @section, @qtype, @format, @difficulty, @bundle_id, @bundle_order,
     @stem_json, @options_json, @correct_json, @explanation, @source)
  ON CONFLICT(external_id) DO UPDATE SET
    section = excluded.section,
    qtype = excluded.qtype,
    format = excluded.format,
    difficulty = excluded.difficulty,
    bundle_id = excluded.bundle_id,
    bundle_order = excluded.bundle_order,
    stem_json = excluded.stem_json,
    options_json = excluded.options_json,
    correct_json = excluded.correct_json,
    explanation = excluded.explanation,
    source = excluded.source
`);

const upsertCap = db.prepare(`
  INSERT INTO caps (qtype, mode, cap_s) VALUES (@qtype, @mode, @cap_s)
  ON CONFLICT(qtype, mode) DO UPDATE SET cap_s = excluded.cap_s
`);

const ensureResurfacing = db.prepare(`
  INSERT INTO resurfacing (question_id, priority) VALUES (?, 1.0)
  ON CONFLICT(question_id) DO NOTHING
`);

const getBundleId = db.prepare(`SELECT id FROM bundles WHERE external_id = ?`);
const getQuestionId = db.prepare(`SELECT id FROM questions WHERE external_id = ?`);

function asText(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  return typeof v === "string" ? v : JSON.stringify(v);
}

function insertQuestion(q: RawQuestion, bundleId: number | null): void {
  upsertQuestion.run({
    external_id: q.external_id,
    section: q.section,
    qtype: q.qtype,
    format: q.format,
    difficulty: q.difficulty ?? null,
    bundle_id: bundleId,
    bundle_order: q.bundle_order ?? null,
    stem_json: asText(q.stem_json),
    options_json: asText(q.options_json),
    correct_json: asText(q.correct_json),
    explanation: q.explanation ?? null,
    source: q.source ?? null,
  });
  const row = getQuestionId.get(q.external_id) as { id: number };
  ensureResurfacing.run(row.id);
}

function seedCaps(): number {
  const file = path.join(SEED_DIR, "caps.json");
  const raw = JSON.parse(fs.readFileSync(file, "utf-8")) as Record<
    string,
    Record<string, number>
  >;
  let count = 0;
  for (const [qtype, modes] of Object.entries(raw)) {
    for (const mode of ["race", "overspeed"] as const) {
      if (typeof modes[mode] === "number") {
        upsertCap.run({ qtype, mode, cap_s: modes[mode] });
        count++;
      }
    }
  }
  return count;
}

function seedStandaloneQuestions(): number {
  const dir = path.join(SEED_DIR, "questions");
  if (!fs.existsSync(dir)) return 0;
  let count = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const arr = JSON.parse(
      fs.readFileSync(path.join(dir, file), "utf-8")
    ) as RawQuestion[];
    for (const q of arr) {
      insertQuestion(q, null);
      count++;
    }
  }
  return count;
}

function seedBundles(): { bundles: number; questions: number } {
  const dir = path.join(SEED_DIR, "bundles");
  if (!fs.existsSync(dir)) return { bundles: 0, questions: 0 };
  let bundles = 0;
  let questions = 0;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const data = JSON.parse(fs.readFileSync(path.join(dir, file), "utf-8")) as {
      bundle: {
        external_id: string;
        section: string;
        bundle_type: string;
        reading_cap_s: number;
        content_json: unknown;
      };
      questions: RawQuestion[];
    };
    const b = data.bundle;
    upsertBundle.run({
      external_id: b.external_id,
      section: b.section,
      bundle_type: b.bundle_type,
      content_json: asText(b.content_json),
      reading_cap_s: b.reading_cap_s,
    });
    bundles++;
    const bid = (getBundleId.get(b.external_id) as { id: number }).id;
    for (const q of data.questions) {
      insertQuestion(q, bid);
      questions++;
    }
  }
  return { bundles, questions };
}

export function seed(): void {
  migrate();

  // Refuse to load invalid data — a single bad row should not corrupt the bank.
  const errors = validate();
  if (errors.length > 0) {
    console.error(`✗ Seed aborted: ${errors.length} validation problem(s):\n`);
    for (const e of errors) {
      console.error(`  [${e.file}] ${e.externalId}: ${e.message}`);
    }
    console.error("\nFix the files above (or run `npm run validate`) and re-seed.");
    process.exit(1);
  }

  const run = db.transaction(() => {
    const caps = seedCaps();
    const standalone = seedStandaloneQuestions();
    const { bundles, questions: bundleQs } = seedBundles();
    console.log(
      `Seed complete: ${caps} caps, ${standalone} standalone questions, ` +
        `${bundles} bundles (${bundleQs} member questions).`
    );
  });
  run();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  seed();
}

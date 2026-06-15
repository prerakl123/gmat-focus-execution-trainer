// better-sqlite3 connection singleton. The schema is created here (idempotently)
// immediately after connecting, so any module that prepares statements at import
// time finds its tables already present.
import Database from "better-sqlite3";
import fs from "node:fs";
import { DATA_DIR, DB_PATH } from "./paths.js";

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

export const SCHEMA_SQL = `
  CREATE TABLE IF NOT EXISTS bundles (
    id            INTEGER PRIMARY KEY,
    external_id   TEXT UNIQUE NOT NULL,
    section       TEXT NOT NULL,
    bundle_type   TEXT NOT NULL,
    content_json  TEXT NOT NULL,
    reading_cap_s INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS questions (
    id            INTEGER PRIMARY KEY,
    external_id   TEXT UNIQUE NOT NULL,
    section       TEXT NOT NULL,
    qtype         TEXT NOT NULL,
    format        TEXT NOT NULL,
    difficulty    TEXT,
    bundle_id     INTEGER,
    bundle_order  INTEGER,
    stem_json     TEXT NOT NULL,
    options_json  TEXT,
    correct_json  TEXT NOT NULL,
    explanation   TEXT,
    source        TEXT,
    FOREIGN KEY (bundle_id) REFERENCES bundles(id)
  );

  CREATE TABLE IF NOT EXISTS sessions (
    id            INTEGER PRIMARY KEY,
    mode          TEXT NOT NULL,
    scope         TEXT NOT NULL,
    section       TEXT,
    qtype_filter  TEXT,
    section_order TEXT,
    started_at    TEXT NOT NULL,
    ended_at      TEXT,
    config_json   TEXT
  );

  CREATE TABLE IF NOT EXISTS attempts (
    id              INTEGER PRIMARY KEY,
    session_id      INTEGER NOT NULL,
    question_id     INTEGER NOT NULL,
    bundle_id       INTEGER,
    mode            TEXT NOT NULL,
    cap_s           INTEGER NOT NULL,
    reading_time_s  REAL,
    time_taken_s    REAL NOT NULL,
    capped          INTEGER NOT NULL,
    bailed          INTEGER NOT NULL,
    answer_json     TEXT,
    is_correct      INTEGER,
    cause_tag       TEXT,
    flagged         INTEGER NOT NULL DEFAULT 0,
    presented_at    TEXT NOT NULL,
    answered_at     TEXT,
    FOREIGN KEY (session_id) REFERENCES sessions(id),
    FOREIGN KEY (question_id) REFERENCES questions(id)
  );

  CREATE TABLE IF NOT EXISTS caps (
    qtype        TEXT NOT NULL,
    mode         TEXT NOT NULL,
    cap_s        INTEGER NOT NULL,
    PRIMARY KEY (qtype, mode)
  );

  CREATE TABLE IF NOT EXISTS resurfacing (
    question_id   INTEGER PRIMARY KEY,
    last_seen_at  TEXT,
    times_seen    INTEGER NOT NULL DEFAULT 0,
    times_wrong   INTEGER NOT NULL DEFAULT 0,
    priority      REAL NOT NULL DEFAULT 1.0,
    FOREIGN KEY (question_id) REFERENCES questions(id)
  );

  CREATE INDEX IF NOT EXISTS idx_attempts_session ON attempts(session_id);
  CREATE INDEX IF NOT EXISTS idx_attempts_question ON attempts(question_id);
  CREATE INDEX IF NOT EXISTS idx_questions_type ON questions(section, qtype);
`;

db.exec(SCHEMA_SQL);

export default db;

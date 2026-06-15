// Schema creation. The DDL lives in db.ts and runs on connect (so modules that
// prepare statements at import time always find their tables). This re-applies it
// idempotently and exists as the `npm run migrate` entry point.
import { db, SCHEMA_SQL } from "./db.js";

export function migrate(): void {
  db.exec(SCHEMA_SQL);
}

import { fileURLToPath } from "node:url";
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrate();
  console.log("Migration complete.");
}

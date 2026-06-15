// Resolve project-relative paths so the app works whether run via tsx (src/)
// or as compiled JS (dist/). All asset roots are anchored at the cwd, which is
// always the project root when launched through the npm scripts.
import path from "node:path";

export const ROOT = process.cwd();
export const DATA_DIR = path.join(ROOT, "data");
export const DB_PATH = path.join(DATA_DIR, "trainer.db");
export const SEED_DIR = path.join(ROOT, "seed");
export const VIEWS_DIR = path.join(ROOT, "views");
export const PUBLIC_DIR = path.join(ROOT, "public");

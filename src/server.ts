// App entry: middleware, EJS view engine, static assets, route wiring.
import express from "express";
import path from "node:path";
import { CONFIG } from "./config.js";
import { PUBLIC_DIR, ROOT, VIEWS_DIR } from "./paths.js";
import { migrate } from "./migrate.js";
import { pagesRouter } from "./routes/pages.js";
import { sessionsRouter } from "./routes/sessions.js";
import { attemptsRouter } from "./routes/attempts.js";
import { capsRouter } from "./routes/caps.js";
import { analyticsRouter } from "./routes/analytics.js";

// Ensure schema exists even if `npm run seed` was skipped.
migrate();

const app = express();

app.set("view engine", "ejs");
app.set("views", VIEWS_DIR);

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(PUBLIC_DIR));
// Serve MathJax locally (keeps the app fully offline) at /vendor/mathjax/*.
app.use(
  "/vendor/mathjax",
  express.static(path.join(ROOT, "node_modules", "mathjax", "es5"))
);

app.use(sessionsRouter);
app.use(attemptsRouter);
app.use(capsRouter);
app.use(analyticsRouter);
app.use(pagesRouter);

// Basic error guard so a bad request never takes the server down.
app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction
  ) => {
    console.error(err);
    res.status(500).send("Internal error: " + err.message);
  }
);

app.listen(CONFIG.port, () => {
  console.log(
    `GMAT Focus Execution Trainer running at http://localhost:${CONFIG.port}`
  );
});

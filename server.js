/* JetFill backend — server.js
 * Exposes POST /parse, /tailor, /answer (the AI endpoints the extension calls)
 * and GET /health. Holds the Anthropic API key server-side.
 *
 * Production hardening (all via env vars):
 *   ALLOWED_ORIGIN     - lock CORS to your extension, e.g. chrome-extension://<id>
 *   JETFILL_APP_TOKEN  - required Bearer token on the AI endpoints
 *   (PORT defaults to 8787)
 */

import express from "express";
import cors from "cors";
import rateLimit from "express-rate-limit";
import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tailor } from "./tailor.js";
import { parseResume } from "./parse.js";
import { analyze } from "./analyze.js";
import { answerQuestion } from "./answer.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.set("trust proxy", 1); // correct client IPs behind a host's proxy

// CORS: lock to your extension origin in production via ALLOWED_ORIGIN.
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "*";
app.use(cors({ origin: ALLOWED_ORIGIN }));
app.use(express.json({ limit: "1mb" }));

// Serve the marketing website (public landing, pricing, bridge pages).
// Note: this is a static folder served at the root — API routes below take
// precedence because they're registered before fall-through to static.
app.use(express.static(path.join(__dirname, "web"), {
  extensions: ["html"],
  maxAge: "1h"
}));

// Rate limit the AI endpoints so a leaked token can't drain your API budget.
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: Number(process.env.RATE_LIMIT_PER_MIN || 20),
  standardHeaders: true,
  legacyHeaders: false
});

// Require a shared app token if one is configured. Without it (local dev) the
// endpoints stay open but we warn at boot.
const APP_TOKEN = process.env.JETFILL_APP_TOKEN || "";
function requireToken(req, res, next) {
  if (!APP_TOKEN) return next();
  const auth = req.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : req.get("x-jetfill-token");
  if (token === APP_TOKEN) return next();
  return res.status(401).json({ error: "unauthorized" });
}

// Cap input size so a giant resume/listing can't blow up token cost.
const clamp = (s, n) => (typeof s === "string" ? s.slice(0, n) : "");

app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/parse", aiLimiter, requireToken, async (req, res) => {
  const { resumeText } = req.body || {};
  if (!resumeText || !resumeText.trim()) {
    return res.status(400).json({ error: "resumeText is required" });

app.post("/analyze", aiLimiter, requireToken, async (req, res) => {
  const { resumeText, jobDescription = "", company = "" } = req.body || {};
  if (!resumeText || !resumeText.trim()) {
    return res.status(400).json({ error: "resumeText is required" });
  }
  try {
    const analysis = await analyze({
      resumeText: clamp(resumeText, 12000),
      jobDescription: clamp(jobDescription, 12000),
      company: clamp(company, 200)
    });
    res.json({ analysis });
  } catch (err) {
    console.error("analyze failed:", err.message || err);
    res.status(502).json({ error: "analyze_failed" });
  }
});
  }
  try {
    const profile = await parseResume(clamp(resumeText, 12000));
    res.json({ profile });
  } catch (err) {
    console.error("parse failed:", err.message || err); // never log the resume
    res.status(502).json({ error: "parse_failed" });
  }
});

app.post("/tailor", aiLimiter, requireToken, async (req, res) => {
  const {
    resumeText,
    profile = {},
    jobListing = "",
    company = "",
    fields = ["coverLetter", "summary"]
  } = req.body || {};

  if (!resumeText || !resumeText.trim()) {
    return res.status(400).json({ error: "resumeText is required" });
  }

  try {
    const tailored = await tailor({
      resumeText: clamp(resumeText, 12000),
      profile,
      jobListing: clamp(jobListing, 12000),
      company: clamp(company, 200),
      fields
    });
    res.json({ tailored });
  } catch (err) {
    console.error("tailor failed:", err.message || err);
    res.status(502).json({ error: "tailoring_failed" });
  }
});

app.post("/answer", aiLimiter, requireToken, async (req, res) => {
  const { question, resumeText, jobListing = "", company = "" } = req.body || {};
  if (!question || !resumeText) {
    return res.status(400).json({ error: "question and resumeText are required" });
  }
  try {
    const answer = await answerQuestion({
      question: clamp(question, 600),
      resumeText: clamp(resumeText, 12000),
      jobListing: clamp(jobListing, 8000),
      company: clamp(company, 200)
    });
    res.json({ answer });
  } catch (err) {
    console.error("answer failed:", err.message || err);
    res.status(502).json({ error: "answer_failed" });
  }
});

const PORT = process.env.PORT || 8787;
app.listen(PORT, () => {
  console.log(`JetFill backend listening on port ${PORT}`);
  if (!APP_TOKEN) console.warn("⚠  JETFILL_APP_TOKEN is not set — endpoints are OPEN. Set it before deploying.");
  if (ALLOWED_ORIGIN === "*") console.warn("⚠  ALLOWED_ORIGIN is '*' — lock this to your extension origin in production.");
});


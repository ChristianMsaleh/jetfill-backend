/* JetFill backend — analyze.js
 * The ATS-combat engine. Given the applicant's resume and a job description,
 * returns ONE object with everything needed to beat the ATS for that role:
 *   - matchScore        0-100, how well the resume currently fits the JD
 *   - matchingKeywords  JD terms the resume already supports (truthfully)
 *   - missingKeywords   JD terms the resume lacks (gaps to consider adding)
 *   - tailoredSummary   resume summary rewritten toward the JD (grounded)
 *   - tailoredCoverLetter  cover letter rewritten toward the JD (grounded)
 *
 * Uses web_search so the model can learn what the company values, then writes.
 * Same honesty rules as tailor.js: optimize real experience, never fabricate.
 */

import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const MODEL = process.env.JETFILL_MODEL || "claude-sonnet-4-6";

const WEB_SEARCH_TOOL = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: 2
};

const SYSTEM_PROMPT = `You are an ATS-optimization analyst working for a job applicant. You compare their resume against a specific job description and produce a single JSON analysis that helps them beat keyword-based applicant tracking systems — honestly.

Hard rules — never break these:
- Ground everything in the applicant's real resume. Never invent employers, titles, dates, degrees, certifications, metrics, or skills.
- "matchingKeywords" must be skills/terms the resume genuinely supports.
- "missingKeywords" are real terms from the job description the resume does NOT clearly support — these are honest gaps, not things to fabricate.
- The tailored summary and cover letter may rephrase, reorder, and emphasize REAL experience and adopt the listing's terminology only where it truthfully applies. Never claim an unsupported skill.
- Be concrete and confident. No clichés, no filler.

Scoring: matchScore is your honest 0-100 estimate of how well the resume, as written, matches this job's stated requirements (keyword coverage + relevant experience). Be realistic, not flattering.

Process: optionally use web search to learn what the company does and values, then analyze.

Output: respond with ONLY a single JSON object, no markdown fences, no commentary, with exactly these keys:
{
  "matchScore": <number 0-100>,
  "matchingKeywords": [<string>, ...],   // up to 12, most important first
  "missingKeywords":  [<string>, ...],   // up to 12, most important first
  "tailoredSummary": "<2-3 sentence professional summary, first person/headline, packed with real matching keywords>",
  "tailoredCoverLetter": "<200-300 words, 3 short paragraphs, grounded in the resume, mirroring the JD where honest; no salutation header, no signature block>"
}`;

export async function analyze({ resumeText, jobDescription, company }) {
  const userPrompt = `COMPANY: ${company || "(unknown — infer from the job description)"}

JOB DESCRIPTION:
"""
${jobDescription || "(none provided)"}
"""

APPLICANT RESUME:
"""
${resumeText}
"""

Produce the JSON analysis now.`;

  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
    tools: [WEB_SEARCH_TOOL]
  });

  const text = resp.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");

  return normalize(extractJson(text));
}

// Make sure every key exists and has the right type so the extension never
// crashes on a missing field.
function normalize(o) {
  o = o && typeof o === "object" ? o : {};
  let score = Number(o.matchScore);
  if (!Number.isFinite(score)) score = 0;
  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    matchScore: score,
    matchingKeywords: Array.isArray(o.matchingKeywords) ? o.matchingKeywords.slice(0, 12) : [],
    missingKeywords: Array.isArray(o.missingKeywords) ? o.missingKeywords.slice(0, 12) : [],
    tailoredSummary: typeof o.tailoredSummary === "string" ? o.tailoredSummary.trim() : "",
    tailoredCoverLetter: typeof o.tailoredCoverLetter === "string" ? o.tailoredCoverLetter.trim() : ""
  };
}

function extractJson(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      /* fall through */
    }
  }
  return {};
}

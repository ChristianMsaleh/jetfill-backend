/* JetFill backend — parse.js  (upgraded)
 * Extracts structured profile fields from a raw resume. No web search needed —
 * this is pure reading. Returns a JSON object whose keys match the extension's
 * form field ids so the onboarding page can drop them straight in.
 *
 * Upgrades:
 *  - Computes yearsExperience from the work-history date range.
 *  - Flattens the most-recent education entry into school/fieldOfStudy/gradYear
 *    so the onboarding form fields populate directly.
 *  - Guarantees country is filled (infers "United States" from a US state when
 *    the resume omits an explicit country).
 */

import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY
const MODEL = process.env.JETFILL_MODEL || "claude-sonnet-4-6";

const SYSTEM_PROMPT = `You extract structured fields from a resume. Return ONLY a single JSON object — no markdown fences, no commentary.

Rules:
- Never invent information. For any field not clearly present in the resume, use an empty string "".
- Use the resume's own wording; do not embellish.

Extract exactly these keys:
- firstName, lastName
- email, phone
- linkedin   (full URL if present)
- portfolio  (GitHub URL or personal website URL — prefer GitHub if both exist)
- addressLine, city, state, country
- currentTitle    (their current or most recent job title)
- currentCompany  (their current or most recent employer)
- summary  (their professional summary if the resume has one, condensed to 2–3 sentences; otherwise a brief factual 2–3 sentence summary based ONLY on their actual experience — never invent)
- workHistory  (an array, most recent first, of { "title", "company", "location", "startDate", "endDate", "description" }; dates as 4-digit years when possible; use "" for missing parts and "Present" for current roles)
- education  (an array, most recent first, of { "school", "degree", "field", "endDate" })

Output the JSON object with exactly those keys and nothing else.`;

export async function parseResume(resumeText) {
  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      { role: "user", content: `RESUME:\n"""\n${resumeText}\n"""\n\nReturn the JSON now.` }
    ]
  });

  const text = resp.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");

  const parsed = extractJson(text);
  return enrich(parsed);
}

// Post-process the model's JSON into the exact flat shape the form wants.
function enrich(p) {
  if (!p || typeof p !== "object") return {};

  // 1. yearsExperience — derive from the span of work history if not present.
  if (!p.yearsExperience) {
    const years = computeYears(p.workHistory);
    if (years != null) p.yearsExperience = String(years);
  }

  // 2. Flatten most-recent education into the flat form fields.
  if (Array.isArray(p.education) && p.education.length) {
    const ed = p.education[0] || {};
    if (!p.school && ed.school) p.school = ed.school;
    if (!p.degree && ed.degree) p.degree = ed.degree;
    if (!p.fieldOfStudy && ed.field) p.fieldOfStudy = ed.field;
    if (!p.gradYear && ed.endDate) {
      const m = String(ed.endDate).match(/\d{4}/);
      if (m) p.gradYear = m[0];
    }
  }

  // 3. Country fallback — infer United States from a US state abbreviation.
  if (!p.country && p.state && isUSState(p.state)) {
    p.country = "United States";
  }

  // 4. Provide a workAuthText hint when clearly a US citizen context isn't known
  //    (left blank intentionally — never assume work authorization).

  return p;
}

// Sum distinct employment years from workHistory date ranges. Returns a rounded
// integer or null if we can't tell.
function computeYears(workHistory) {
  if (!Array.isArray(workHistory) || !workHistory.length) return null;
  const now = new Date().getFullYear();
  let earliest = null, latest = null;
  for (const job of workHistory) {
    const s = yearOf(job.startDate);
    const e = /present|current/i.test(String(job.endDate)) ? now : yearOf(job.endDate);
    if (s != null) earliest = earliest == null ? s : Math.min(earliest, s);
    if (e != null) latest = latest == null ? e : Math.max(latest, e);
  }
  if (earliest == null) return null;
  const end = latest == null ? now : latest;
  const span = end - earliest;
  if (span < 0 || span > 60) return null; // sanity guard
  return span;
}

function yearOf(v) {
  if (!v) return null;
  const m = String(v).match(/\d{4}/);
  return m ? parseInt(m[0], 10) : null;
}

const US_STATES = new Set([
  "AL","AK","AZ","AR","CA","CO","CT","DE","FL","GA","HI","ID","IL","IN","IA","KS",
  "KY","LA","ME","MD","MA","MI","MN","MS","MO","MT","NE","NV","NH","NJ","NM","NY",
  "NC","ND","OH","OK","OR","PA","RI","SC","SD","TN","TX","UT","VT","VA","WA","WV",
  "WI","WY","DC"
]);
function isUSState(s) {
  const t = String(s).trim().toUpperCase();
  if (US_STATES.has(t)) return true;
  // also accept full state names
  const full = String(s).trim().toLowerCase();
  const names = ["texas","california","new york","florida","illinois","washington",
    "georgia","virginia","ohio","michigan","arizona","colorado","massachusetts",
    "new jersey","north carolina","pennsylvania","tennessee","oregon","nevada"];
  return names.includes(full);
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

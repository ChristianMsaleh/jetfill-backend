/* JetFill backend — parse.js
 * Extracts structured profile fields from a raw resume. No web search needed —
 * this is pure reading. Returns a JSON object whose keys match the extension's
 * form field ids so the onboarding page can drop them straight in.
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
- workHistory  (an array, most recent first, of { "title", "company", "location", "startDate", "endDate", "description" }; use "" for missing parts and "Present" for current roles)
- education  (an array of { "school", "degree", "field", "endDate" })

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

  return extractJson(text);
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

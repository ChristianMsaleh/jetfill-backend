/* JetFill backend — tailor.js
 * Single call to the Anthropic Messages API. web_search is a SERVER-side tool:
 * the model runs the searches itself within this one request and returns the
 * final assistant message, so there's no manual tool loop to write.
 */

import Anthropic from "@anthropic-ai/sdk";
import { SYSTEM_PROMPT, buildUserPrompt } from "./prompts.js";

const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the environment

// Sonnet 4.6 is a good cost/quality balance for this. Override with JETFILL_MODEL.
const MODEL = process.env.JETFILL_MODEL || "claude-sonnet-4-6";

// The dated tool versions. 20250305 is broadly supported; 20260209 adds
// dynamic result filtering and needs a 4.6+ model. Default to the stable one.
const WEB_SEARCH_TOOL = {
  type: "web_search_20250305",
  name: "web_search",
  max_uses: 3
};

export async function tailor({ resumeText, profile, jobListing, company, fields }) {
  const userPrompt = buildUserPrompt({ resumeText, profile, jobListing, company, fields });

  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: userPrompt }],
    tools: [WEB_SEARCH_TOOL]
  });

  // Concatenate every text block; the model may emit citation text alongside
  // its searches before the final JSON.
  const text = resp.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n");

  return extractJson(text, fields);
}

// Robustly pull a JSON object out of the model's text. Falls back to putting
// the raw text in the first requested field if parsing fails, so the user
// still gets *something* usable rather than an empty fill.
function extractJson(text, fields) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end !== -1 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      /* fall through */
    }
  }
  const key = (fields && fields[0]) || "coverLetter";
  return { [key]: text.trim() };
}

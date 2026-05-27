/* JetFill backend — answer.js
 * Given a single free-text application question (e.g. "Why do you want to work
 * here?"), the resume, and the listing, produce a grounded, tailored answer.
 * Used for essay questions the form filler can't answer from flat profile data.
 */

import Anthropic from "@anthropic-ai/sdk";

const client = new Anthropic();
const MODEL = process.env.JETFILL_MODEL || "claude-sonnet-4-6";

const SYSTEM_PROMPT = `You answer a single job-application question on behalf of an applicant, in their first person.

Rules:
- Ground everything in the applicant's resume. Never invent experience, skills, employers, or facts.
- Use the job listing and company to make the answer specific and relevant, mirroring its language where it truthfully applies.
- Be concrete and genuine. No clichés or filler. Keep it to a tight 80–160 words unless the question implies otherwise.
- Output ONLY the answer text — no preamble, no quotes, no labels.`;

export async function answerQuestion({ question, resumeText, jobListing, company }) {
  const resp = await client.messages.create({
    model: MODEL,
    max_tokens: 700,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `QUESTION:\n${question}\n\nCOMPANY: ${company || "(unknown)"}\n\nJOB LISTING:\n"""\n${jobListing || "(none)"}\n"""\n\nAPPLICANT RESUME:\n"""\n${resumeText}\n"""\n\nWrite the answer now.`
      }
    ]
  });

  return resp.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

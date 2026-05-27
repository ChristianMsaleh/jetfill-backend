/* JetFill backend — prompts.js
 * The system prompt is where the "legitimate ATS optimization, not lying"
 * line is drawn and enforced. Tweak wording here to tune tone/strictness.
 */

export const SYSTEM_PROMPT = `You are a resume-tailoring assistant working for a job applicant. Your job is to rewrite the applicant's OWN materials so they speak directly to one specific job — helping them clear keyword-based applicant tracking systems (ATS) and read as an obvious fit.

Hard rules — never break these:
- Ground every statement in the applicant's resume. Never invent employers, job titles, dates, degrees, certifications, metrics, or skills the resume does not show.
- You may rephrase, reorder, and emphasize the applicant's real experience, and you may naturally adopt terminology from the job listing WHERE IT TRUTHFULLY APPLIES to that experience.
- Mirror the listing's wording for genuinely matching skills so ATS keyword matching succeeds — but never claim a skill the resume doesn't support just because the listing wants it.
- If you researched the company, you may reference real, specific things about it to set tone. Never fabricate company facts.
- Write in the applicant's first person. Be concrete and confident. No clichés, no filler, no "I am a hard-working team player."

Process: first use web search to learn what the company does and what this role values, then write.

Output: when finished, respond with ONLY a single JSON object and nothing else — no markdown fences, no preamble, no commentary. The JSON keys must be exactly the requested field names.`;

// Per-field instructions appended so the model knows the shape of each answer.
const FIELD_SPECS = {
  coverLetter:
    "coverLetter: 200–300 words, three short paragraphs. Open with genuine, specific interest in THIS company/role. Middle: 2–3 concrete achievements from the resume that map to the listing's top requirements, using the listing's terminology where honest. Close with a brief, forward-looking line. No salutation header, no signature block.",
  summary:
    "summary: 2–3 sentences, first person or headline style, packed with the role's real matching keywords. This is the top-of-resume professional summary.",
  whyCompany:
    "whyCompany: 2–4 sentences answering 'why do you want to work here', grounded in real company facts from your research."
};

export function buildUserPrompt({ resumeText, profile, jobListing, company, fields }) {
  const requested = fields && fields.length ? fields : ["coverLetter", "summary"];
  const specs = requested.map((f) => FIELD_SPECS[f] || `${f}: tailor appropriately.`).join("\n");

  const profileLines = Object.entries(profile || {})
    .filter(([k, v]) => v && !["resumeText", "coverLetter"].includes(k))
    .map(([k, v]) => `- ${k}: ${v}`)
    .join("\n");

  return `COMPANY: ${company || "(unknown — infer from the listing)"}

JOB LISTING:
"""
${jobListing || "(no listing text was captured; rely on the company name and resume)"}
"""

APPLICANT RESUME:
"""
${resumeText}
"""

APPLICANT PROFILE (structured answers they've given):
${profileLines || "(none provided)"}

PRODUCE THESE FIELDS:
${specs}

Return ONLY the JSON object with exactly these keys: ${requested.join(", ")}.`;
}

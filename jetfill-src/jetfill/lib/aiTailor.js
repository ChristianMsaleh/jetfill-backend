/* JetFill — aiTailor.js  (ES module, imported by background.js)
 *
 * Turns the user's generic resume into job-specific answers. It does NOT call
 * an LLM provider directly from the extension — shipping an API key inside a
 * browser extension means anyone can extract and abuse it. Instead it calls
 * YOUR backend, which holds the key and runs the actual model + web search.
 *
 * Replace BACKEND_URL with your endpoint. The expected contract is documented
 * below so you can build the server side to match.
 *
 *  POST {BACKEND_URL}/tailor
 *  body: {
 *    resumeText: string,        // the user's raw resume
 *    profile:    object,        // structured answers from onboarding
 *    jobListing: string,        // text scraped from the listing page
 *    company:    string,        // company name (for web-search context)
 *    fields:     string[]       // which free-text fields need tailoring,
 *                               // e.g. ["coverLetter","summary"]
 *  }
 *  -> 200 {
 *    tailored: {                // keyed by field; merged over the profile
 *      coverLetter: "…",
 *      summary: "…"
 *    }
 *  }
 *
 * On the server you'd:
 *   1. Run a web search on `company` for recent context (mission, products,
 *      news) — this is the "behind the scenes" research step.
 *   2. Prompt the model with resume + listing + research and ask for tailored
 *      copy that mirrors the listing's language (this is what helps clear
 *      keyword-based ATS screening) WITHOUT fabricating experience.
 *   3. Return the tailored fields.
 */

const DEFAULT_BACKEND = "http://localhost:8787";

// Backend URL + access token are configured on the profile page and stored in
// chrome.storage.local under "jetfill_backend". Falls back to localhost.
async function backendConfig() {
  try {
    const d = await chrome.storage.local.get("jetfill_backend");
    const c = d.jetfill_backend || {};
    return { url: (c.url || DEFAULT_BACKEND).replace(/\/+$/, ""), token: c.token || "" };
  } catch {
    return { url: DEFAULT_BACKEND, token: "" };
  }
}

function authHeaders(token) {
  const h = { "Content-Type": "application/json" };
  if (token) h["Authorization"] = `Bearer ${token}`;
  return h;
}

export async function tailorProfile({ resumeText, profile, jobListing, company, fields }) {
  if (!resumeText) {
    return { tailored: {}, note: "No resume on file — skipping AI tailoring." };
  }
  try {
    const { url, token } = await backendConfig();
    const res = await fetch(`${url}/tailor`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ resumeText, profile, jobListing, company, fields })
    });
    if (!res.ok) throw new Error(`Backend responded ${res.status}`);
    const data = await res.json();
    return { tailored: data.tailored || {} };
  } catch (err) {
    // Tailoring is best-effort: if the backend is unreachable we still let the
    // user autofill with their base profile.
    console.warn("JetFill: tailoring failed, using base profile.", err);
    return { tailored: {}, error: String(err) };
  }
}

// Ask the backend to extract structured profile fields from a raw resume.
// Best-effort: if the backend is unreachable the onboarding page falls back
// to its local regex extraction.
export async function parseResumeProfile(resumeText) {
  if (!resumeText) return { profile: {} };
  try {
    const { url, token } = await backendConfig();
    const res = await fetch(`${url}/parse`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ resumeText })
    });
    if (!res.ok) throw new Error(`Backend responded ${res.status}`);
    const data = await res.json();
    return { profile: data.profile || {} };
  } catch (err) {
    console.warn("JetFill: AI resume parse unavailable.", err);
    return { profile: {}, error: String(err) };
  }
}

// Ask the backend to write a tailored answer to a single application question.
export async function answerQuestion({ question, resumeText, jobListing, company }) {
  if (!question || !resumeText) return { answer: "" };
  try {
    const { url, token } = await backendConfig();
    const res = await fetch(`${url}/answer`, {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify({ question, resumeText, jobListing, company })
    });
    if (!res.ok) throw new Error(`Backend responded ${res.status}`);
    const data = await res.json();
    return { answer: data.answer || "" };
  } catch (err) {
    console.warn("JetFill: answer unavailable.", err);
    return { answer: "", error: String(err) };
  }
}

// Quick reachability probe for the connected/offline indicator.
export async function backendHealth() {
  try {
    const { url } = await backendConfig();
    const res = await fetch(`${url}/health`, { method: "GET" });
    return { connected: res.ok };
  } catch {
    return { connected: false };
  }
}

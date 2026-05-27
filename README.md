# JetFill Backend — tailoring service

The "brain" the extension (and later the mobile app / web app) calls. It holds
the Anthropic API key, researches the company with web search, and rewrites the
applicant's **own** resume content to fit a specific job. It exposes the exact
`/tailor` endpoint `lib/aiTailor.js` in the extension already calls.

## Run it locally

```bash
cp .env.example .env        # then put your real ANTHROPIC_API_KEY in .env
npm install
npm start                   # -> http://localhost:8787
```

Quick check:

```bash
curl http://localhost:8787/health        # {"ok":true}
```

The extension already points at `http://localhost:8787` (in `lib/aiTailor.js`).
Load the extension, turn on "Tailor answers to this job," and Start autofill —
the background worker calls this server, which calls Claude.

## Endpoint

```
POST /tailor
{
  "resumeText": "…",                       // required
  "profile":    { … },                     // structured answers (optional)
  "jobListing": "…",                       // scraped by the extension
  "company":    "Acme",                    // scraped by the extension
  "fields":     ["coverLetter","summary"]  // which fields to generate
}
-> 200 { "tailored": { "coverLetter": "…", "summary": "…" } }
-> 400 { "error": "resumeText is required" }
-> 502 { "error": "tailoring_failed", "detail": "…" }
```

```
POST /parse
{ "resumeText": "…" }                          // required
-> 200 { "profile": { firstName, lastName, email, phone, linkedin,
                       portfolio, addressLine, city, state, country,
                       currentTitle, currentCompany, summary } }
```
The onboarding page calls /parse to auto-fill the profile from an uploaded
resume. It never invents data — missing fields come back as "".

## How it works

`server.js` validates and clamps input → `tailor.js` makes one Messages API
call with the server-side `web_search` tool. Because web search runs server-side,
Claude does the company research *inside that one request* and returns the
finished answer — no manual tool loop. `tailor.js` then pulls the JSON object
out of the response and returns it.

### The prompt is the product
`prompts.js` holds the system prompt, which draws the line between legitimate
ATS optimization and lying. It instructs the model to:
- ground every claim in the resume — never invent employers, titles, dates,
  degrees, metrics, or skills;
- mirror the listing's wording only for skills the resume genuinely supports
  (this is what gets keyword-matched by the ATS);
- use real company facts from search for tone, never fabricated ones.

Tune strictness/voice by editing `SYSTEM_PROMPT` and the per-field specs there.

## Models & the search tool
- Default model: `claude-sonnet-4-6` (good cost/quality for this). Override with
  `JETFILL_MODEL`, e.g. `claude-opus-4-7` for the strongest writing.
- Search tool: `web_search_20250305` (broadly supported). A newer
  `web_search_20260209` adds dynamic result filtering and needs a 4.6+ model —
  swap the `type` in `tailor.js` if you want it.
- Docs: https://docs.claude.com/en/docs/agents-and-tools/tool-use/web-search-tool

## Cost control
Input is clamped (`resumeText`/`jobListing` to ~12k chars) and `max_uses` on
search is 3. Each application = one Messages call plus up to 3 searches. Add
caching of tool definitions / system prompt if volume grows.

## Before production
- Lock CORS to your extension id: `app.use(cors({ origin: "chrome-extension://YOUR_ID" }))`.
- Put auth on `/tailor` (an app token) so it isn't an open relay to your API key.
- Add rate limiting per user.
- Update `BACKEND_URL` in the extension's `lib/aiTailor.js` to your deployed URL.

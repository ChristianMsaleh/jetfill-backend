# JetFill — Job Application Autofill (MV3 extension scaffold)

Scan any job-application page, detect the fields, and fill them from a saved
profile. Optionally tailor free-text answers (cover letter, summary) to the
specific listing before filling. Built so the user clears CAPTCHAs themselves,
then JetFill fills the form below.

## Install (unpacked)

1. `chrome://extensions` → enable **Developer mode**.
2. **Load unpacked** → select this `jetfill/` folder.
3. First run opens the onboarding page. Paste your resume + answers, **Save**.
4. On a job form, click the JetFill icon → **Scan this page** → **Start autofill**.

Works in Chrome / Edge / Brave (any Chromium browser, MV3).

## How it fits together

```
manifest.json            Permissions, content scripts, popup, onboarding
background.js             Opens onboarding on install; bridges AI tailoring
lib/fieldMatcher.js       ← the core: scores form fields → resume categories
lib/resumeStore.js        chrome.storage wrapper for the profile
lib/aiTailor.js           Calls YOUR backend to tailor copy per job
content/content.js        Scans page, draws overlay, fills (React/Vue-safe)
content/overlay.css       On-page progress overlay
popup/                    Main control surface (scan → tailor → fill)
onboarding/               One-time profile + resume capture
```

### Why field matching is the whole game
Workday, Greenhouse, Lever, iCIMS, Taleo, and Ashby all name and structure
inputs differently. `fieldMatcher.js` ignores structure and scores each field
on every text signal it can find — label, placeholder, `name`, `id`,
`aria-label`, `autocomplete`, and surrounding text — against keyword sets per
category. Highest score above a confidence floor wins. Add a category by
appending one entry to `CATEGORIES`.

### Why filling needs the native-setter trick
Most ATS run on React/Vue. Setting `el.value = x` doesn't update their
internal state, so the value reverts on submit. `content.js` calls the
prototype's native value setter, resets React's `_valueTracker`, then
dispatches `input`/`change`/`blur`. Checkboxes/radios use `.click()` because
that's what their handlers listen for.

### How tailoring "beats" ATS keyword screening (legitimately)
ATS filters mostly rank on keyword overlap with the job description. The
tailoring step rewrites the user's *real* summary/cover letter to mirror the
listing's language and surface the relevant skills — it should **not**
fabricate experience. The model work happens on your backend (see below),
which can web-search the company first for extra context.

## Wiring the AI backend

The extension never holds an API key (anyone could extract it). `aiTailor.js`
POSTs to your server, which holds the key and runs the model + web search:

```
POST {BACKEND_URL}/tailor
{ resumeText, profile, jobListing, company, fields:["coverLetter","summary"] }
-> { tailored: { coverLetter, summary } }
```

Set `BACKEND_URL` in `lib/aiTailor.js`. Anthropic's Messages API supports a
server-side `web_search` tool, which is a clean fit for the company-research
step. Without a backend, autofill still works with the base profile.

## Known hard parts (the roadmap)

- **Multi-step / paginated forms** (Workday especially). Current scan is
  single-page. Re-scan on DOM mutation (`MutationObserver`) and re-fill each
  step.
- **Resume file upload.** ATS often require attaching the actual PDF. An
  extension can't auto-attach a local file to an `<input type=file>` for
  security reasons — the user picks the file. You can pre-detect the upload
  field and prompt them.
- **Custom dropdown widgets** (not native `<select>`). React comboboxes need
  open → type → click-option simulation per library. Add adapters as you hit
  them.
- **PDF resume parsing** in onboarding. Currently accepts pasted text / .txt.
  Add `pdf.js` to parse uploaded PDFs into `resumeText`.
- **CAPTCHA is intentionally out of scope.** JetFill waits for the user to
  clear it, then fills — don't try to automate that boundary.
- **Per-ATS overrides.** A small map of `hostname → field hints` will push
  accuracy past the generic matcher on the big platforms.

## Privacy note
Everything lives in `chrome.storage.local`. The only network call is to your
own tailoring backend (and only when the toggle is on). Worth stating plainly
in your store listing — applicants are handing over their whole resume.

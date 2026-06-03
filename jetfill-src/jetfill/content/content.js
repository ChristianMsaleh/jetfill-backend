/* JetFill — content.js
 * Runs in the page. Responsibilities:
 *   1. Respond to "scan" / "fill" messages from the popup.
 *   2. Render a small on-page overlay showing progress + per-field status.
 *   3. Fill fields in a framework-safe way (React/Vue controlled inputs
 *      ignore a plain `el.value = x`, so we use the native setter + events).
 */

(function () {
  "use strict";

  let lastScan = [];

  // ---- Framework-safe value setting -------------------------------------
  // React tracks input values via a private valueTracker; the only reliable
  // way to set a controlled input is to call the prototype's native setter
  // and then dispatch the events React/Vue listen for.
  function setNativeValue(el, value) {
    const proto = Object.getPrototypeOf(el);
    const desc = Object.getOwnPropertyDescriptor(proto, "value");
    const setter = desc && desc.set;
    const valueTracker = el._valueTracker;
    if (valueTracker) valueTracker.setValue(""); // force React to see a change

    if (setter) {
      setter.call(el, value);
    } else {
      el.value = value;
    }

    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    el.dispatchEvent(new Event("blur", { bubbles: true }));
  }

  function fillText(el, value) {
    el.focus();
    setNativeValue(el, value);
  }

  // Checkbox handling. Three cases:
  //  - consent / acknowledgment boxes  -> never auto-check (user must do it)
  //  - boolean answer ("yes"/true)     -> check it
  //  - option in a group (e.g. "How did you hear" -> LinkedIn) -> check the
  //    box whose own label matches the value
  const CONSENT_RE = /\backnowledge\b|\bagree\b|\bconsent\b|\bterms\b|privacy policy|i have read|i confirm|i affirm|responsible use|certify/i;
  // AI-use attestations must NEVER be auto-checked or one-click "agreed" — the
  // user has to physically tick these on the page themselves.
  const AI_ATTESTATION_RE = /responsible use|reflect my own work|my own work and experience|ai responsible|generated (with|by) ai/i;

  function fillCheckboxField(el, value) {
    // Guard against legal/consent boxes using ALL surrounding text, not just
    // the box's own label — attestation wording often sits in a paragraph above.
    if (CONSENT_RE.test(consentText(el))) return "skipped";
    const label = (checkboxLabel(el) || "").toLowerCase();

    const v = String(value).toLowerCase().trim();
    const wantBool = v === "yes" || v === "true" || value === true;
    if (wantBool) {
      if (!el.checked) clickControl(el);
      return "filled";
    }
    // Option-style: check the box whose label matches the value.
    if (label && v && (label.includes(v) || v.includes(label))) {
      if (!el.checked) clickControl(el);
      return "filled";
    }
    return "skipped";
  }

  // Gather ALL text inside the checkbox's field block: its own label/aria/name
  // PLUS surrounding text in containing ancestors, but stop climbing the moment
  // we'd cross into a neighboring field (an ancestor that contains other
  // unrelated input controls). This prevents wording from one question (e.g.
  // an AI attestation paragraph) from leaking into the consent decision for an
  // unrelated checkbox nearby.
  function consentText(el) {
    const parts = [
      checkboxLabel(el),
      el.getAttribute("aria-label") || "",
      el.getAttribute("name") || ""
    ];
    const ownName = el.getAttribute("name") || "";
    let node = el.parentElement, hops = 0;
    while (node && hops < 5) {
      const others = [...node.querySelectorAll("input, select, textarea")].filter((i) => {
        if (i === el) return false;
        // Option-siblings of the same radio/checkbox group (same name) don't
        // count as "other fields" — they're part of the same question.
        if (ownName && i.getAttribute("name") === ownName) return false;
        return true;
      });
      if (others.length) break; // we've reached an ancestor that holds another field
      const t = (node.innerText || node.textContent || "").trim();
      if (t && t.length < 700) parts.push(t);
      node = node.parentElement;
      hops++;
    }
    return parts.join(" ").toLowerCase();
  }

  function checkboxLabel(el) {
    if (el.id) {
      const l = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (l) return l.textContent.trim();
    }
    const wrap = el.closest("label");
    if (wrap) return wrap.textContent.trim();
    const aria = el.getAttribute("aria-label");
    if (aria) return aria.trim();
    // sibling text (e.g. <input><span>LinkedIn</span>)
    const sib = el.nextElementSibling;
    if (sib && sib.textContent) return sib.textContent.trim();
    return "";
  }

  // Country-name aliases used when matching against <select> options. ATSes
  // are wildly inconsistent — some list "United States", some "USA", some "US",
  // some "🇺🇸 United States of America". We try all variants for the country
  // category before falling back to fuzzy match.
  const COUNTRY_ALIASES = {
    "united states": ["us", "usa", "u s", "u s a", "united states of america", "america"],
    "united kingdom": ["uk", "u k", "great britain", "britain", "england"],
    "argentina": ["arg"], "colombia": ["col"], "mexico": ["mex", "méxico"],
    "canada": ["can"], "germany": ["deu", "deutschland", "ger"],
    "france": ["fra"], "spain": ["esp", "espana", "españa"],
    "italy": ["ita", "italia"], "brazil": ["bra", "brasil"],
    "australia": ["aus"], "india": ["ind"], "china": ["chn"],
    "japan": ["jpn"], "south korea": ["kor", "korea"],
    "netherlands": ["nld", "holland"], "ireland": ["irl"]
  };

  // Normalize text for matching: lowercase, strip accents, strip flag emoji
  // and most punctuation, "&" → "and", collapse whitespace.
  function normalizeForMatch(s) {
    return String(s == null ? "" : s)
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, "")
      .replace(/&/g, " and ")
      .replace(/[^\w\s.\-/]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  // Build the set of acceptable text variants for a value, including country
  // aliases when the field is the country field.
  function valueVariants(value, key) {
    const norm = normalizeForMatch(value);
    const set = new Set([norm]);
    if (key === "country") {
      for (const [canonical, aliases] of Object.entries(COUNTRY_ALIASES)) {
        if (norm === canonical || aliases.includes(norm)) {
          set.add(canonical);
          aliases.forEach((a) => set.add(a));
        }
      }
    }
    return [...set].filter(Boolean);
  }

  // Best-effort match of a desired value against <select> options. Tries
  // (in order): exact equality on normalized text/value, alias hit, "starts
  // with" match (e.g. "United States" matches "United States of America"),
  // then bidirectional substring match.
  function fillSelect(el, value, key) {
    const variants = valueVariants(value, key);
    if (!variants.length) return false;

    const opts = [...el.options].map((opt) => ({
      opt, text: normalizeForMatch(opt.textContent), val: normalizeForMatch(opt.value)
    }));

    // Pass 1: exact text or value match against any variant.
    for (const v of variants) {
      const exact = opts.find((o) => o.text === v || o.val === v);
      if (exact) return commitSelect(el, exact.opt);
    }
    // Pass 2: option starts with variant (e.g. "United States of America"
    // for variant "united states") — high-confidence partial.
    for (const v of variants) {
      if (v.length < 3) continue;
      const starts = opts.find((o) => o.text.startsWith(v) || o.val === v);
      if (starts) return commitSelect(el, starts.opt);
    }
    // Pass 3: bidirectional substring match — fallback.
    for (const v of variants) {
      if (v.length < 3) continue;
      const sub = opts.find((o) => o.text && (o.text.includes(v) || v.includes(o.text)));
      if (sub) return commitSelect(el, sub.opt);
    }
    return false;
  }

  function commitSelect(el, option) {
    el.value = option.value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function fillRadioGroup(el, value) {
    const name = el.getAttribute("name");
    const group = name
      ? document.querySelectorAll(`input[type="radio"][name="${CSS.escape(name)}"]`)
      : [el];
    const target = String(value).toLowerCase().trim();
    if (!target) return false;
    for (const radio of group) {
      const lbl = (radioLabel(radio) || radio.value || "").toLowerCase().trim();
      if (!lbl) continue; // never match an empty label (would match everything)
      if (lbl === target || lbl.includes(target) || target.includes(lbl)) {
        clickControl(radio);
        return true;
      }
    }
    return false;
  }

  function radioLabel(radio) {
    if (radio.id) {
      const l = document.querySelector(`label[for="${CSS.escape(radio.id)}"]`);
      if (l) return l.textContent.trim();
    }
    const wrap = radio.closest("label");
    if (wrap) return wrap.textContent.trim();
    return radio.value;
  }

  // Reliable way to toggle a radio/checkbox: click the visible <label> (where
  // the page's handler usually lives, since the input itself is often hidden),
  // then make sure state + events fire even if the click hit a styled proxy.
  function clickControl(input) {
    let labelEl = null;
    if (input.id) labelEl = document.querySelector(`label[for="${CSS.escape(input.id)}"]`);
    if (!labelEl) labelEl = input.closest("label");
    if (labelEl) labelEl.click();
    else input.click();
    if (!input.checked) {
      try {
        input.checked = true;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } catch (e) { /* ignore */ }
    }
  }

  // ---- Normalize profile values to radio/checkbox-compatible answers ------
  // Many radio groups use "Yes"/"No" but profile stores "US Citizen" or "No".
  // This maps profile values to the answer the radio/checkbox expects.
  function normalizeValue(key, value) {
    if (!value && value !== false) return value;
    const v = String(value).toLowerCase().trim();
    // Work authorization: any truthy non-"no" value means Yes
    if (key === "workAuth") {
      if (!v || v === "no" || v === "false") return "No";
      return "Yes";
    }
    // Sponsorship: "No" means they don't need it (most common answer)
    if (key === "sponsorship") {
      if (v === "yes" || v === "true") return "Yes";
      return "No";
    }
    // Relocate: pass through yes/no
    if (key === "relocate") {
      if (v === "yes" || v === "true") return "Yes";
      if (v === "no" || v === "false") return "No";
      return value;
    }
    // Background check and drug test: default Yes if field exists in profile
    if (key === "backgroundCheck" || key === "drugTest") return "Yes";
    // Driver license: Yes if they have one
    if (key === "driverLicense") {
      if (!v || v === "no" || v === "none") return "No";
      return "Yes";
    }
    // Veteran: pass through (sensitive � don't assume)
    if (key === "veteran") return value;
    // Disability: pass through
    if (key === "disability") return value;
    return value;
  }

  // ---- Normalize profile values to radio/checkbox-compatible answers ------
  // Many radio groups use "Yes"/"No" but profile stores "US Citizen" or "No".
  // This maps profile values to the answer the radio/checkbox expects.
  function normalizeValue(key, value) {
    if (!value && value !== false) return value;
    const v = String(value).toLowerCase().trim();
    // Work authorization: any truthy non-"no" value means Yes
    if (key === "workAuth") {
      if (!v || v === "no" || v === "false") return "No";
      return "Yes";
    }
    // Sponsorship: "No" means they don't need it (most common answer)
    if (key === "sponsorship") {
      if (v === "yes" || v === "true") return "Yes";
      return "No";
    }
    // Relocate: pass through yes/no
    if (key === "relocate") {
      if (v === "yes" || v === "true") return "Yes";
      if (v === "no" || v === "false") return "No";
      return value;
    }
    // Background check and drug test: default Yes if field exists in profile
    if (key === "backgroundCheck" || key === "drugTest") return "Yes";
    // Driver license: Yes if they have one
    if (key === "driverLicense") {
      if (!v || v === "no" || v === "none") return "No";
      return "Yes";
    }
    // Veteran: pass through (sensitive � don't assume)
    if (key === "veteran") return value;
    // Disability: pass through
    if (key === "disability") return value;
    return value;
  }

  // ---- Apply one resolved field -----------------------------------------
  function applyField(entry, value) {
    if (value === undefined || value === null || value === "") return "skipped";
    try {
      if (entry.kind === "select") {
        return fillSelect(entry.el, value, entry.key) ? "filled" : "no-option";
      }
      if (entry.kind === "checkbox") {
        return fillCheckboxField(entry.el, normalizeValue(entry.key, value));
      }
      if (entry.kind === "radio") {
        return fillRadioGroup(entry.el, normalizeValue(entry.key, value)) ? "filled" : "no-option";
      }
      if (isCombobox(entry.el)) {
        return fillCombobox(entry.el, value) ? "filled" : "filled-text";
      }
      fillText(entry.el, value);
      return "filled";
    } catch (e) {
      console.warn("JetFill: failed to fill", entry.key, e);
      return "error";
    }
  }

  // Many ATS (Greenhouse, Lever, Workday) use custom JS dropdowns rather than
  // native <select>. Best-effort detection + fill: open it, type the value,
  // then click the option that matches.
  function isCombobox(el) {
    const role = el.getAttribute("role");
    if (role === "combobox") return true;
    if (el.getAttribute("aria-autocomplete") || el.getAttribute("aria-haspopup") === "listbox") return true;
    const container = el.closest("[class*='select'],[class*='Select'],[class*='dropdown'],[class*='combobox']");
    return !!container && el.tagName.toLowerCase() === "input";
  }

  function fillCombobox(el, value) {
    try {
      el.focus();
      setNativeValue(el, String(value));
      // Give the widget a tick to render its option list, then pick a match.
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
      const want = String(value).toLowerCase();
      const options = document.querySelectorAll(
        "[role='option'], li[class*='option'], [class*='menu'] li, [class*='Option']"
      );
      for (const opt of options) {
        const txt = (opt.textContent || "").toLowerCase().trim();
        if (txt && (txt === want || txt.includes(want) || want.includes(txt))) {
          opt.click();
          return true;
        }
      }
      // No visible option matched — press Enter to accept the typed value.
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      return false;
    } catch (e) {
      return false;
    }
  }

  // ---- Overlay UI --------------------------------------------------------
  let overlay = null;

  function ensureOverlay() {
    if (overlay) return overlay;
    overlay = document.createElement("div");
    overlay.id = "jetfill-overlay";
    overlay.innerHTML = `
      <div class="jf-head">
        <span class="jf-dot"></span>
        <span class="jf-title">JetFill</span>
        <button class="jf-close" aria-label="Close">&times;</button>
      </div>
      <div class="jf-status">Idle</div>
      <ul class="jf-list"></ul>
    `;
    document.documentElement.appendChild(overlay);
    overlay.querySelector(".jf-close").addEventListener("click", () => {
      overlay.classList.add("jf-hidden");
    });
    return overlay;
  }

  function setStatus(text) {
    ensureOverlay().querySelector(".jf-status").textContent = text;
    overlay.classList.remove("jf-hidden");
  }

  function logField(key, state) {
    const list = ensureOverlay().querySelector(".jf-list");
    const li = document.createElement("li");
    li.className = `jf-${state}`;
    li.innerHTML = `<span>${prettyKey(key)}</span><em>${state}</em>`;
    list.appendChild(li);
  }

  function clearLog() {
    ensureOverlay().querySelector(".jf-list").innerHTML = "";
  }

  function prettyKey(k) {
    return k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
  }

  function highlight(el) {
    el.classList.add("jetfill-touched");
    setTimeout(() => el.classList.remove("jetfill-touched"), 1500);
  }

  // ---- Job-listing extraction -------------------------------------------
  // Best-effort scrape of the job description so the backend can tailor the
  // resume to it. Tries common ATS/listing containers, falls back to body.
  function extractListing() {
    const selectors = [
      '[class*="job-description"]',
      '[class*="jobDescription"]',
      '[data-automation-id="jobPostingDescription"]', // Workday
      "#job-details",
      '[class*="posting"]',
      "main",
      "article"
    ];
    for (const sel of selectors) {
      const node = document.querySelector(sel);
      if (node && node.innerText && node.innerText.length > 200) {
        return node.innerText.slice(0, 8000);
      }
    }
    return (document.body.innerText || "").slice(0, 8000);
  }

  function extractCompany() {
    const og = document.querySelector('meta[property="og:site_name"]');
    if (og && og.content) return og.content;
    const appName = document.querySelector('meta[name="application-name"]');
    if (appName && appName.content) return appName.content;
    // hostname stripped of TLD/subdomain noise as a last resort
    return location.hostname.replace(/^www\./, "").split(".")[0];
  }

  // ---- Message handling --------------------------------------------------
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.type === "JETFILL_GET_LISTING") {
      sendResponse({ jobListing: extractListing(), company: extractCompany() });
      return true;
    }

    if (msg.type === "JETFILL_SCAN") {
      lastScan = window.JetFillMatcher.scanPage(document);
      const detected = lastScan.map((e) => ({ key: e.key, kind: e.kind, confidence: e.confidence }));
      setStatus(`Detected ${detected.length} fields`);
      sendResponse({ ok: true, detected });
      return true;
    }

    if (msg.type === "JETFILL_FILL") {
      runFill(msg.values).then((report) => sendResponse(report));
      return true; // async
    }
  });

  let lastValues = null;
  let stepObserver = null;

  async function runFill(values) {
    lastValues = values;
    if (!lastScan.length) lastScan = window.JetFillMatcher.scanPage(document);
    clearLog();
    setStatus("Filling…");

    const report = { filled: 0, skipped: 0, failed: 0 };
    const review = []; // things JetFill couldn't decide -> guided review after
    for (const entry of lastScan) {
      const value = values[entry.key];
      const state = applyField(entry, value);
      if (state === "filled" || state === "filled-text") {
        report.filled++;
        entry.el.dataset.jfFilled = "1";
        highlight(entry.el);
      } else if (state === "no-option" || state === "error") {
        report.failed++;
        review.push({ el: entry.el, type: "field", label: prettyKey(entry.key) });
      } else {
        report.skipped++;
      }
      logField(entry.key, state);
      await new Promise((r) => setTimeout(r, 60));
    }

    // "Do you have experience in X?" Yes/No questions — resolved locally
    // against the user's experience tags + resume, AI only as fallback.
    const experienceAnswered = await answerExperienceQuestions(values);
    if (experienceAnswered) report.filled += experienceAnswered;

    // Best-effort AI answers for free-text essay questions (needs backend).
    const essays = await answerEssays(values);
    if (essays) report.filled += essays;

    // Auto-attach the user's stored resume file and certificates to matching
    // file inputs on the application.
    const attached = await attachDocuments();
    if (attached) report.filled += attached;

    // Acknowledgment / consent boxes: auto-check only if the user opted in,
    // otherwise add them to the guided review so the user agrees themselves.
    // AI-use attestations are special: never auto-checked, never one-click
    // agreed — always surfaced for the user to tick manually on the page.
    const autoAck = values.autoAck === true || values.autoAck === "true";
    const consent = findConsentBoxes();
    consent.forEach((cb) => {
      const label = checkboxLabel(cb) || "Acknowledgment";
      // Use the full surrounding text to decide if this is an AI attestation —
      // the wording ("reflect my own work", "responsible use") lives above the box.
      const isAI = AI_ATTESTATION_RE.test(consentText(cb));
      if (isAI) {
        review.push({ el: cb, type: "attestation", label });
      } else if (autoAck) {
        if (!cb.checked) clickControl(cb);
        cb.dataset.jfFilled = "1";
        highlight(cb);
      } else {
        review.push({ el: cb, type: "consent", label });
      }
    });

    // Keep filling as the user advances through multi-step forms.
    startStepObserver();

    setStatus(`Done — ${report.filled} filled · ${review.length} to review`);

    // Walk the user through anything that still needs a human decision.
    if (review.length) startGuidedReview(review);
    return report;
  }

  // ---- Consent box detection (used by the guided review) -----------------
  function findConsentBoxes() {
    return [...document.querySelectorAll('input[type="checkbox"]')].filter((cb) => {
      if (cb.checked || cb.dataset.jfFilled) return false;
      const r = cb.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return false;
      return CONSENT_RE.test(consentText(cb));
    });
  }

  // ---- Guided review panel ----------------------------------------------
  // After autofill, step the user through each box that needs them: scroll to
  // it, wrap it in a neon-green highlight, and let them Agree/Next one at a time.
  let guideItems = [];
  let guideIdx = 0;

  function startGuidedReview(items) {
    guideItems = items;
    guideIdx = 0;
    ensureGuidePanel();
    showGuideStep();
  }

  function ensureGuidePanel() {
    let p = document.getElementById("jetfill-guide");
    if (p) return p;
    p = document.createElement("div");
    p.id = "jetfill-guide";
    p.innerHTML =
      '<div class="jg-head"><span class="jg-dot"></span><span class="jg-title">Review with JetFill</span>' +
      '<button class="jg-close" aria-label="Close">&times;</button></div>' +
      '<div class="jg-progress" id="jgProgress"></div>' +
      '<div class="jg-label" id="jgLabel"></div>' +
      '<div class="jg-actions" id="jgActions">' +
      '<button class="jg-skip" id="jgSkip">Skip</button>' +
      '<button class="jg-next" id="jgNext">Next</button></div>';
    document.documentElement.appendChild(p);
    p.querySelector(".jg-close").addEventListener("click", endGuidedReview);
    p.querySelector("#jgSkip").addEventListener("click", () => advanceGuide(false));
    p.querySelector("#jgNext").addEventListener("click", () => advanceGuide(true));
    return p;
  }

  function guideTarget(el) {
    return el.closest("label, fieldset, .field, [class*='field'], [class*='question']") || el;
  }

  function showGuideStep() {
    clearGuideHighlight();
    if (guideIdx >= guideItems.length) return finishGuide();
    const item = guideItems[guideIdx];
    if (!item.el || !document.body.contains(item.el)) { advanceGuide(false); return; }

    const target = guideTarget(item.el);
    target.classList.add("jetfill-guide-highlight");
    target.scrollIntoView({ behavior: "smooth", block: "center" });

    const panel = ensureGuidePanel();
    panel.classList.remove("jg-hidden");
    panel.querySelector("#jgProgress").textContent = `${guideIdx + 1} of ${guideItems.length}`;
    const label = panel.querySelector("#jgLabel");
    const nextBtn = panel.querySelector("#jgNext");
    if (item.type === "consent") {
      label.textContent = truncate(item.label.trim(), 160);
      nextBtn.textContent = "Agree & next";
    } else if (item.type === "attestation") {
      label.textContent = "This is an AI-use attestation. JetFill won't tick it for you — read it and check the box yourself if you agree, then continue.";
      nextBtn.textContent = "I've handled it · next";
    } else {
      label.textContent = `Needs your input: ${item.label}`;
      nextBtn.textContent = "Done · next";
    }
  }

  function advanceGuide(act) {
    const item = guideItems[guideIdx];
    // Only one-click "Agree" applies to ordinary consent boxes — never to AI
    // attestations or plain input fields.
    if (act && item && item.type === "consent" && item.el && !item.el.checked) {
      clickControl(item.el);
      highlight(item.el);
    }
    guideIdx++;
    showGuideStep();
  }

  function finishGuide() {
    const panel = ensureGuidePanel();
    panel.querySelector("#jgProgress").textContent = "All set";
    panel.querySelector("#jgLabel").textContent = "Everything's reviewed — give it a final look, then submit.";
    panel.querySelector("#jgActions").innerHTML = '<button class="jg-next" id="jgDone">Done</button>';
    panel.querySelector("#jgDone").addEventListener("click", endGuidedReview);
  }

  function endGuidedReview() {
    clearGuideHighlight();
    const p = document.getElementById("jetfill-guide");
    if (p) p.remove();
  }

  function clearGuideHighlight() {
    document.querySelectorAll(".jetfill-guide-highlight").forEach((e) =>
      e.classList.remove("jetfill-guide-highlight")
    );
  }

  // ---- File attachments (resume + certificates) -------------------------
  async function attachDocuments() {
    const inputs = [...document.querySelectorAll('input[type="file"]')].filter((i) => {
      if (i.dataset.jfFilled) return false;
      if (i.files && i.files.length) return false;
      const r = i.getBoundingClientRect();
      return r.width !== 0 || r.height !== 0 || i.offsetParent !== null;
    });
    if (!inputs.length) return 0;

    let resp;
    try { resp = await chrome.runtime.sendMessage({ type: "JETFILL_DOCS_FOR_FILL" }); }
    catch (e) { return 0; }
    const docs = (resp && resp.docs) || [];
    if (!docs.length) return 0;

    let count = 0;
    for (const input of inputs) {
      const label = (getFieldLabel(input) || "").toLowerCase();
      const pick = matchDocsForInput(label, input, docs);
      if (!pick.length) continue;
      if (attachFilesToInput(input, pick)) {
        input.dataset.jfFilled = "1";
        highlight(input);
        count++;
      }
    }
    return count;
  }

  function matchDocsForInput(label, input, docs) {
    const isResume = /\bresume\b|\bcv\b|curriculum vitae/i.test(label);
    const isCert = /certif|credential|\blicense\b|diploma|transcript|supporting|attachment|upload your document/i.test(label);
    let pick = [];
    if (isResume) {
      const r = docs.find((d) => d.kind === "resume");
      if (r) pick = [r];
    } else if (isCert) {
      pick = docs.filter((d) => d.kind === "cert");
      if (pick.length && !input.multiple) pick = [pick[0]];
    }
    const accept = (input.getAttribute("accept") || "").toLowerCase();
    if (accept) pick = pick.filter((d) => acceptAllows(accept, d));
    return pick;
  }

  function acceptAllows(accept, doc) {
    const parts = accept.split(",").map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return true;
    const ext = "." + (doc.name.split(".").pop() || "").toLowerCase();
    return parts.some((p) => {
      if (p.startsWith(".")) return p.toLowerCase() === ext;
      if (p.endsWith("/*")) return (doc.type || "").startsWith(p.slice(0, -1));
      return doc.type === p;
    });
  }

  function attachFilesToInput(input, docs) {
    try {
      const dt = new DataTransfer();
      for (const d of docs) {
        const blob = base64ToBlobLocal(d.base64, d.type || "application/octet-stream");
        dt.items.add(new File([blob], d.name, { type: d.type || "application/octet-stream" }));
      }
      input.files = dt.files;
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    } catch (e) {
      console.warn("JetFill: file attach failed", e);
      return false;
    }
  }

  function base64ToBlobLocal(b64, type) {
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  }

  function startStepObserver() {
    if (stepObserver) stepObserver.disconnect();
    let timer = null;
    stepObserver = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(refillNewFields, 700);
    });
    stepObserver.observe(document.body, { childList: true, subtree: true });
    // Auto-stop after 5 minutes so we don't observe forever.
    setTimeout(() => stepObserver && stepObserver.disconnect(), 5 * 60 * 1000);
  }

  async function refillNewFields() {
    if (!lastValues) return;
    const scan = window.JetFillMatcher.scanPage(document);
    const fresh = scan.filter((e) => !e.el.dataset.jfFilled && isEmptyEl(e.el));
    if (!fresh.length) return;
    let n = 0;
    for (const entry of fresh) {
      const state = applyField(entry, lastValues[entry.key]);
      if (state === "filled" || state === "filled-text") {
        entry.el.dataset.jfFilled = "1";
        highlight(entry.el);
        n++;
      }
    }
    if (n) setStatus(`Filled ${n} new field${n > 1 ? "s" : ""} on this step`);
  }

  // Criminal history / arrest / conviction questions must NEVER be auto-answered.
  // These have legal implications and depend on jurisdiction (ban-the-box, etc).
  // We surface them to the guided review panel so the user answers them manually.
  const CRIMINAL_RE = /\b(criminal|convict|felony|misdemeanor|arrest record|ever been charged|criminal history|criminal record)\b/i;

  // ---- AI essay answers --------------------------------------------------
  async function answerEssays(values) {
    // Long-form: textareas. Short-form: text/number inputs whose label is a
    // proper question (LinkedIn/Indeed screening questions are usually this).
    const textareas = [...document.querySelectorAll("textarea")].filter(
      (t) => isEmptyEl(t) && !t.dataset.jfFilled
    );
    const screeningInputs = [...document.querySelectorAll(
      "input[type=number], input[type=text]:not([data-jf-filled])"
    )].filter((el) => {
      if (!isEmptyEl(el) || el.dataset.jfFilled) return false;
      // Screening question detector: use the field's label text directly, not
      // essayQuestion (which requires a question verb). LinkedIn often labels
      // these as statements: "Years of professional experience with X".
      const label = getFieldLabel(el).trim();
      if (!label || label.length < 12) return false;
      return /\?|how many|how long|how often|years of|experience with|year experience|years experience|professional experience/i.test(label);
    });

    const candidates = [...textareas, ...screeningInputs];
    if (!candidates.length) return 0;

    const stored = await chrome.storage.local.get("jetfill_profile");
    const saved = (stored && stored.jetfill_profile && stored.jetfill_profile.savedAnswers) || [];

    const jobListing = extractListing();
    const company = extractCompany();
    let count = 0;
    let aiCount = 0;
    for (const ta of candidates) {
      // For textareas, use the question-detector (requires a question shape).
      // For text/number inputs in the screening filter, the label IS the question
      // (we already filtered down to screening-style labels above).
      const question = ta.tagName === "TEXTAREA"
        ? essayQuestion(ta)
        : getFieldLabel(ta).trim();
      if (!question) continue;

      // CRITICAL: never auto-answer criminal-history questions.
      if (CRIMINAL_RE.test(question)) {
        // Mark visited so the guided panel can flag it for manual answering.
        ta.dataset.jfManualOnly = "1";
        continue;
      }

      // 1) Reuse a saved answer if one matches (free, instant).
      const hit = matchSaved(question, saved);
      if (hit) {
        setNativeValue(ta, hit.answer);
        ta.dataset.jfFilled = "1";
        highlight(ta);
        count++;
        continue;
      }

      // 2) Otherwise ask the backend for a tailored answer (capped, best-effort).
      if (aiCount >= 3) continue;
      setStatus(`Writing answer: "${truncate(question, 40)}"…`);

      // Build a length/format hint based on the field type. LinkedIn/Indeed
      // screening questions are usually small inputs — a 120-word essay there
      // breaks the form. Numeric inputs need just a number.
      const isNum = ta.tagName === "INPUT" && ta.type === "number";
      const isText = ta.tagName === "INPUT" && ta.type !== "number";
      let questionForAI = question;
      if (isNum) {
        questionForAI = question + "\n\n(Answer with just a number. Estimate honestly from the resume — if not directly stated, give a reasonable estimate based on dates and roles. If genuinely zero, answer 0.)";
      } else if (isText) {
        questionForAI = question + "\n\n(Answer in 1–2 short sentences — this is a single-line input, not an essay.)";
      }

      try {
        const resp = await chrome.runtime.sendMessage({
          type: "JETFILL_ANSWER", question: questionForAI, jobListing, company
        });
        if (resp && resp.answer) {
          let answer = resp.answer;
          // For number inputs, pull out the first plain integer (max 60 — guards
          // against AI returning a year like 2018 instead of years-of-experience).
          if (isNum) {
            const m = answer.match(/\b(\d{1,2})\b/);
            answer = m ? m[1] : "0";
          }
          setNativeValue(ta, answer);
          ta.dataset.jfFilled = "1";
          highlight(ta);
          count++;
          aiCount++;
        } else {
          break; // backend unavailable — stop trying
        }
      } catch (e) {
        break;
      }
    }
    return count;
  }

  // ---- "Do you have experience in X" questions ---------------------------
  // These are usually a Yes/No <select> or radio group with a label like:
  //   "Do you have experience in oil and gas?"
  //   "Have you worked in healthcare?"
  //   "Are you familiar with Salesforce?"
  // The matcher doesn't categorize them because the topic varies. We resolve
  // them by: (1) checking the user's experienceTags list, (2) checking their
  // resume text for the topic, (3) asking the AI as a last resort.
  const EXPERIENCE_TOPIC_PATTERNS = [
    /(?:do you have|have you any|do you have any|got any)\s+(?:any\s+)?experience\s+(?:in|with|working\s+(?:in|with)|of)\s+(.+?)[\?\.]?$/i,
    /have\s+you\s+(?:ever\s+)?worked\s+(?:in|with|for|at)\s+(.+?)[\?\.]?$/i,
    /are\s+you\s+familiar\s+with\s+(.+?)[\?\.]?$/i,
    /are\s+you\s+experienced\s+(?:in|with)\s+(.+?)[\?\.]?$/i,
    /do\s+you\s+know\s+(?:how\s+to\s+use\s+)?(.+?)[\?\.]?$/i,
    /do\s+you\s+have\s+(.+?)\s+experience\??\s*$/i,
    /^(.+?)\s+experience\?\s*$/i
  ];
  const STOPWORDS_IN_TOPIC = /^(any|some|prior|previous|relevant|professional)\s+/i;

  function extractExperienceTopic(label) {
    if (!label) return null;
    const text = label.trim().replace(/\s+/g, " ");
    if (text.length < 8 || text.length > 200) return null;
    for (const pat of EXPERIENCE_TOPIC_PATTERNS) {
      const m = text.match(pat);
      if (m && m[1]) {
        let topic = m[1].trim().replace(/[\?\.]+$/, "").replace(STOPWORDS_IN_TOPIC, "").trim();
        // Reject topics that are clearly not a topic (full sentences, etc.)
        if (topic.length >= 2 && topic.length <= 80 && !/\s(and|or)\s.{40,}/i.test(topic)) {
          return topic;
        }
      }
    }
    return null;
  }

  function findExperienceFields() {
    const out = [];
    // Yes/No <select>
    for (const sel of document.querySelectorAll("select")) {
      if (sel.dataset.jfFilled || sel.value) continue;
      const opts = [...sel.options].map((o) => (o.textContent || "").trim().toLowerCase());
      const hasYes = opts.some((o) => /^yes\b/.test(o));
      const hasNo  = opts.some((o) => /^no\b/.test(o));
      if (!hasYes || !hasNo) continue;
      const label = getFieldLabel(sel);
      const topic = extractExperienceTopic(label);
      if (topic) out.push({ el: sel, kind: "select", topic, label });
    }
    // Yes/No radio groups
    const seenNames = new Set();
    for (const r of document.querySelectorAll('input[type="radio"]')) {
      const name = r.getAttribute("name");
      if (!name || seenNames.has(name)) continue;
      seenNames.add(name);
      const group = [...document.querySelectorAll(`input[type="radio"][name="${cssEsc(name)}"]`)];
      if (group.some((x) => x.checked || x.dataset.jfFilled)) continue;
      const labels = group.map((x) => (radioLabel(x) || "").toLowerCase());
      const hasYes = labels.some((l) => /^yes\b/.test(l));
      const hasNo  = labels.some((l) => /^no\b/.test(l));
      if (!hasYes || !hasNo) continue;
      const qLabel = (window.JetFillMatcher.findGroupQuestion
        ? window.JetFillMatcher.findGroupQuestion(r) : "") || getFieldLabel(r);
      const topic = extractExperienceTopic(qLabel);
      if (topic) out.push({ el: r, kind: "radio", topic, label: qLabel });
    }
    return out;
  }

  function tagsMatch(topic, tags) {
    const t = normalizeForMatch(topic);
    if (!t) return false;
    for (const tag of tags) {
      const g = normalizeForMatch(tag);
      if (!g) continue;
      if (t === g) return true;
      // Word-boundary match in either direction prevents false positives like
      // "Sales" matching "Salesforce" (different things) while still catching
      // "Sales" inside "B2B sales experience".
      const escG = g.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const escT = t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`\\b${escG}\\b`, "i").test(t)) return true;
      if (new RegExp(`\\b${escT}\\b`, "i").test(g)) return true;
    }
    return false;
  }

  function resumeMentionsTopic(topic, resumeText) {
    if (!resumeText) return false;
    const t = normalizeForMatch(topic);
    const r = normalizeForMatch(resumeText);
    if (t.length < 3) return false;
    // Word-boundary check on the normalized topic — must appear as a phrase.
    const pat = new RegExp(`\\b${t.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}\\b`, "i");
    return pat.test(r);
  }

  async function answerExperienceQuestions(profile) {
    const fields = findExperienceFields();
    if (!fields.length) return 0;

    const tags = String(profile.experienceTags || "")
      .split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);
    const resumeText = profile.resumeText || "";

    let filled = 0;
    let aiCount = 0;
    for (const { el, kind, topic, label } of fields) {
      let answer = null;

      // 1. Local tag match (free, instant)
      if (tags.length && tagsMatch(topic, tags)) {
        answer = "Yes";
      }
      // 2. Resume text mentions the topic (free, instant)
      else if (resumeMentionsTopic(topic, resumeText)) {
        answer = "Yes";
      }
      // 3. AI fallback (capped at 3 to keep cost down)
      else if (aiCount < 3) {
        setStatus(`Checking experience: ${truncate(topic, 30)}…`);
        try {
          const resp = await chrome.runtime.sendMessage({
            type: "JETFILL_ANSWER",
            question: `Based ONLY on the resume below, do I have experience in "${topic}"? Answer with exactly one word: Yes or No. If the resume doesn't clearly show this experience, answer No — do not assume.`,
            jobListing: extractListing(),
            company: extractCompany()
          });
          const ans = (resp && resp.answer || "").trim().toLowerCase();
          if (/^yes/.test(ans)) answer = "Yes";
          else if (/^no/.test(ans)) answer = "No";
          aiCount++;
        } catch (e) {
          // backend unreachable — leave unfilled, the guided panel will catch it
          continue;
        }
      } else {
        continue;
      }

      // 4. Apply the answer
      const applied = kind === "select"
        ? fillSelect(el, answer)
        : fillRadioGroup(el, answer);
      if (applied) {
        if (kind === "select") {
          el.dataset.jfFilled = "1";
        } else {
          // Mark the whole group so it's not re-scanned next step.
          const name = el.getAttribute("name");
          if (name) document.querySelectorAll(`input[type="radio"][name="${cssEsc(name)}"]`).forEach((x) => x.dataset.jfFilled = "1");
        }
        highlight(el);
        filled++;
      }
    }
    return filled;
  }

  function matchSaved(question, saved) {
    if (!saved || !saved.length) return null;
    const q = question.toLowerCase();
    const qWords = new Set(q.split(/\W+/).filter((w) => w.length > 3));
    for (const item of saved) {
      const s = (item.question || "").toLowerCase();
      if (!s) continue;
      if (q.includes(s) || s.includes(q)) return item;
      const overlap = s.split(/\W+/).filter((w) => w.length > 3 && qWords.has(w)).length;
      if (overlap >= 2) return item;
    }
    return null;
  }

  function essayQuestion(el) {
    const label = getFieldLabel(el).trim();
    if (!label) return null;
    if (/\?/.test(label)) return label;
    if (/\b(why|describe|tell us|what|how|explain|share|cover letter|motivat)\b/i.test(label)) return label;
    return null;
  }

  function getFieldLabel(el) {
    if (el.id) {
      const l = document.querySelector(`label[for="${cssEsc(el.id)}"]`);
      if (l) return l.textContent;
    }
    const wrap = el.closest("label");
    if (wrap) return wrap.textContent;
    const aria = el.getAttribute("aria-label");
    if (aria) return aria;
    // climb for a nearby label-ish element
    let node = el.parentElement, hops = 0;
    while (node && hops < 3) {
      const lbl = node.querySelector(":scope > label, :scope > .label, :scope > [class*='label'], :scope > legend");
      if (lbl && !lbl.contains(el)) return lbl.textContent;
      node = node.parentElement; hops++;
    }
    return el.getAttribute("placeholder") || "";
  }

  function cssEsc(v) {
    return (window.CSS && CSS.escape) ? CSS.escape(v) : v.replace(/([^\w-])/g, "\\$1");
  }

  function isEmptyEl(el) {
    if (el.tagName.toLowerCase() === "select") return false;
    return !el.value || !el.value.trim();
  }

  function truncate(s, n) { return s.length > n ? s.slice(0, n) + "…" : s; }

  // ---- "Fill this application" page badge --------------------------------
  function looksLikeApplication() {
    const knownHosts = /greenhouse|lever\.co|myworkdayjobs|workday|icims|ashbyhq|smartrecruiters|taleo|jobvite|bamboohr|workable|linkedin\.com|indeed\.com|glassdoor|ziprecruiter|jobs\./i;
    if (knownHosts.test(location.hostname)) return true;
    return window.JetFillMatcher.scanPage(document).length >= 4;
  }

  function injectBadge() {
    if (document.getElementById("jetfill-badge")) return;
    if (!looksLikeApplication()) return;
    const b = document.createElement("button");
    b.id = "jetfill-badge";
    b.innerHTML = "⚡ Fill with JetFill";
    b.addEventListener("click", pageInitiatedFill);
    document.documentElement.appendChild(b);
  }

  async function pageInitiatedFill() {
    const data = await chrome.storage.local.get("jetfill_profile");
    const profile = (data && data.jetfill_profile) || {};
    if (!profile.email && !profile.firstName) {
      setStatus("Open JetFill and set up your profile first.");
      return;
    }
    lastScan = window.JetFillMatcher.scanPage(document);
    await runFill(profile);
  }

  // Job pages are often single-page apps that load late, so re-check a few
  // times and on history changes.
  function watchForApplication() {
    let tries = 0;
    const tick = () => { injectBadge(); if (++tries < 6) setTimeout(tick, 1500); };
    tick();
    window.addEventListener("popstate", () => setTimeout(injectBadge, 1000));
  }

  watchForApplication();
})();

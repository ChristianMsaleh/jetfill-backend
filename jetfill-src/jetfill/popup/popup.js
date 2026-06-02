/* JetFill — popup.js : orchestrates the scan → tailor → fill flow. */

const $ = (id) => document.getElementById(id);

let detected = [];

document.addEventListener("DOMContentLoaded", init);

async function init() {
  wireButtons();
  const profile = await JetFillStore.getProfile();
  const hasProfile = profile && (profile.email || profile.resumeText || profile.firstName);

  if (!hasProfile) {
    $("empty").classList.remove("hidden");
    return;
  }

  $("main").classList.remove("hidden");
  const tab = await activeTab();
  $("siteHost").textContent = tab ? hostFromUrl(tab.url) : "—";
  checkBackend();
}

function wireButtons() {
  $("editProfile").addEventListener("click", openOnboarding);
  $("setup").addEventListener("click", openOnboarding);
  $("scan").addEventListener("click", onScan);
  $("fill").addEventListener("click", onFill);
  $("apps").addEventListener("click", () => {
    chrome.tabs.create({ url: chrome.runtime.getURL("dashboard/dashboard.html") });
  });
  $("gap").addEventListener("click", onGap);
}

async function checkBackend() {
  const dot = $("backendStatus");
  try {
    const res = await chrome.runtime.sendMessage({ type: "JETFILL_HEALTH" });
    const ok = res && res.connected;
    dot.classList.toggle("on", !!ok);
    dot.querySelector(".be-text").textContent = ok ? "AI on" : "AI off";
    dot.title = ok ? "Backend connected — AI tailoring active" : "Backend offline — base profile only";
  } catch {
    dot.querySelector(".be-text").textContent = "AI off";
  }
}

function openOnboarding() {
  chrome.tabs.create({ url: chrome.runtime.getURL("onboarding/onboarding.html") });
}

async function activeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

function hostFromUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./, ""); }
  catch { return "—"; }
}

// Safe wrapper — content script may not be present on chrome:// or store pages.
async function sendToTab(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (e) {
    return { __error: "JetFill can't run on this page. Open the company's application form first." };
  }
}

async function onScan() {
  const tab = await activeTab();
  if (!tab) return;
  $("scan").textContent = "Scanning…";
  const res = await sendToTab(tab.id, { type: "JETFILL_SCAN" });
  $("scan").textContent = "Scan this page";

  if (res.__error) return showHint(res.__error, true);

  detected = res.detected || [];
  renderDetected(detected);
  $("fill").disabled = detected.length === 0;
}

function renderDetected(list) {
  $("scanResult").classList.remove("hidden");
  $("fieldCount").textContent = list.length;
  const ul = $("fieldList");
  ul.innerHTML = "";
  list.forEach((f) => {
    const li = document.createElement("li");
    li.innerHTML = `<span class="fk">${pretty(f.key)}</span><span class="fc">${Math.round(f.confidence * 100)}%</span>`;
    ul.appendChild(li);
  });
}

async function onFill() {
  const tab = await activeTab();
  if (!tab) return;

  $("fill").disabled = true;
  $("fill").textContent = "Working…";

  let values;
  if ($("tailorToggle").checked) {
    // 1. Grab the listing text + company from the page.
    const ctx = await sendToTab(tab.id, { type: "JETFILL_GET_LISTING" });
    // 2. Ask the background to tailor (it owns the backend call).
    const tailored = await chrome.runtime.sendMessage({
      type: "JETFILL_TAILOR",
      jobListing: ctx.jobListing || "",
      company: ctx.company || ""
    });
    values = tailored.values || (await JetFillStore.getProfile());
    if (tailored.error) showHint("Tailoring offline — filled with base profile.", true);
  } else {
    values = await JetFillStore.getProfile();
  }

  // 3. Fill the page.
  const report = await sendToTab(tab.id, { type: "JETFILL_FILL", values });
  $("fill").textContent = "Start autofill";
  $("fill").disabled = false;

  if (report.__error) return showHint(report.__error, true);
  renderReport(report);

  // Log this application to the tracker.
  try {
    const ctx = await sendToTab(tab.id, { type: "JETFILL_GET_LISTING" });
    await JetFillTracker.add({
      company: (ctx && ctx.company) || hostFromUrl(tab.url),
      role: tab.title ? tab.title.replace(/\s*[-|].*$/, "").trim() : "",
      url: tab.url,
      status: "Filled"
    });
  } catch (e) { /* tracking is best-effort */ }
}

function renderReport(r) {
  const box = $("report");
  box.classList.remove("hidden");
  const reviewNote = r.failed
    ? ` · <span class="warn">${r.failed} need review</span>`
    : "";
  box.innerHTML = `<span class="ok">${r.filled} filled</span>${reviewNote}. Check the page before submitting.`;
}

function showHint(text, warn) {
  const h = $("hint");
  h.textContent = text;
  h.style.color = warn ? "var(--warn)" : "var(--muted)";
}

function pretty(k) {
  return k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
}

async function onGap() {
  const tab = await activeTab();
  if (!tab) return;
  const profile = await JetFillStore.getProfile();
  if (!profile.resumeText) {
    return showHint("Add your resume on the profile page first.", true);
  }
  $("gap").textContent = "Analyzing…";
  const ctx = await sendToTab(tab.id, { type: "JETFILL_GET_LISTING" });
  $("gap").textContent = "Keyword gap vs. this job";
  if (ctx.__error) return showHint(ctx.__error, true);

  const result = JetFillKeywords.analyze(ctx.jobListing || "", profile.resumeText);
  renderGap(result);
}

function renderGap(r) {
  const box = $("gapResult");
  box.classList.remove("hidden");
  const missing = r.missing.slice(0, 12);
  const chips = missing.length
    ? missing.map((m) => `<span class="chip">${pretty2(m.term)}</span>`).join("")
    : `<span class="chip ok">Great overlap — nothing major missing</span>`;
  box.innerHTML = `
    <div class="gap-score"><span class="gs-n">${r.score}%</span><span class="gs-l">keyword match</span></div>
    <div class="gap-sub">Listing terms missing from your resume:</div>
    <div class="chips">${chips}</div>`;
}

function pretty2(s) { return s.replace(/\b\w/g, (c) => c.toUpperCase()); }

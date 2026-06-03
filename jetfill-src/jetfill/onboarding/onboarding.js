/* JetFill — onboarding.js : load existing profile into the form, save on submit. */

const FIELDS = [
  "resumeText", "firstName", "lastName", "email", "phone", "linkedin", "portfolio",
  "addressLine", "city", "state", "zip", "country",
  "currentTitle", "currentCompany", "salary", "noticePeriod",
  "workAuth", "sponsorship", "relocate", "referral",
  "gender", "race", "veteran", "disability", "summary"
];

document.addEventListener("DOMContentLoaded", async () => {
  // Hydrate the form from any saved profile.
  const profile = await JetFillStore.getProfile();
  FIELDS.forEach((id) => {
    const el = document.getElementById(id);
    if (el && profile[id] != null) el.value = profile[id];
  });
  savedAnswers = Array.isArray(profile.savedAnswers) ? profile.savedAnswers : [];
  renderSavedAnswers();
  document.getElementById("autoAck").checked = profile.autoAck === true;
  try {
    const be = (await chrome.storage.local.get("jetfill_backend")).jetfill_backend || {};
    document.getElementById("backendUrl").value = be.url || "";
    document.getElementById("backendToken").value = be.token || "";
  } catch (e) { /* ignore */ }
  checkBackend();

  // Resume dropzone: click to browse + drag and drop.
  const dz = document.getElementById("dropzone");
  const fileInput = document.getElementById("resumeFile");
  dz.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", (e) => readResumeFile(e.target.files[0]));
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("drag"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("drag");
    readResumeFile(e.dataTransfer.files && e.dataTransfer.files[0]);
  });

  document.getElementById("form").addEventListener("submit", handleSave);
  document.getElementById("exportResume").addEventListener("click", exportResume);
  document.getElementById("exportProfile").addEventListener("click", exportProfile);
  document.getElementById("saAdd").addEventListener("click", addSavedAnswer);
  // Belt-and-suspenders: never let the form do a native submit/reload.
  document.getElementById("form").addEventListener("submit", (e) => e.preventDefault());
  // Pressing Enter in the saved-answer inputs should add, not reload.
  ["saQuestion", "saAnswer"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addSavedAnswer(); }
    });
  });

  // When the user pastes/edits the resume text and clicks away, try to
  // auto-fill the profile from it.
  document.getElementById("resumeText").addEventListener("change", (e) => {
    autofillFromResume(e.target.value);
  });

  // If a file is dropped anywhere outside the dropzone, don't let the browser
  // navigate away from the form by opening it.
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());
});

// ---- Saved answers -----------------------------------------------------
let savedAnswers = [];

function renderSavedAnswers() {
  const list = document.getElementById("savedList");
  list.innerHTML = "";
  savedAnswers.forEach((qa, i) => {
    const li = document.createElement("li");
    li.className = "saved-item";
    li.innerHTML = `<div class="sa-q">${escapeHtml(qa.question)}</div><div class="sa-a">${escapeHtml(qa.answer)}</div>`;
    const del = document.createElement("button");
    del.type = "button";
    del.className = "sa-del";
    del.textContent = "×";
    del.title = "Remove";
    del.addEventListener("click", () => { savedAnswers.splice(i, 1); renderSavedAnswers(); });
    li.appendChild(del);
    list.appendChild(li);
  });
}

function addSavedAnswer(e) {
  if (e) e.preventDefault();
  const q = document.getElementById("saQuestion");
  const a = document.getElementById("saAnswer");
  if (!q.value.trim() || !a.value.trim()) return;
  savedAnswers.push({ question: q.value.trim(), answer: a.value.trim() });
  q.value = ""; a.value = "";
  renderSavedAnswers();
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}

// ---- Backend status indicator ------------------------------------------
async function checkBackend() {
  const el = document.getElementById("backendStatus");
  try {
    const res = await chrome.runtime.sendMessage({ type: "JETFILL_HEALTH" });
    const ok = res && res.connected;
    el.classList.toggle("on", !!ok);
    el.querySelector(".be-text").textContent = ok
      ? "AI backend connected"
      : "AI backend offline — local extraction only";
  } catch {
    el.querySelector(".be-text").textContent = "AI backend offline — local extraction only";
  }
}

function setDropMessage(text, warn) {
  const t = document.getElementById("dzTitle");
  t.textContent = text;
  t.classList.toggle("warn", !!warn);
}

// Point pdf.js at its bundled worker (loaded from inside the extension).
if (window.pdfjsLib) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = chrome.runtime.getURL("lib/vendor/pdf.worker.min.js");
}

// Route a dropped/chosen file to the right extractor and load the text into
// the textarea. Supports plain text, PDF (pdf.js text layer, OCR fallback for
// scans), Word .docx (mammoth), and images (OCR via Tesseract).
async function readResumeFile(file) {
  if (!file) return;
  const name = file.name.toLowerCase();
  const type = file.type || "";
  const isText = type.startsWith("text/") || /\.(txt|md|text|rtf)$/.test(name);
  const isPdf = type === "application/pdf" || name.endsWith(".pdf");
  const isDocx = name.endsWith(".docx") ||
    type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  const isLegacyDoc = name.endsWith(".doc") || type === "application/msword";
  const isImage = type.startsWith("image/") || /\.(png|jpe?g|webp|bmp|gif)$/.test(name);

  try {
    if (isText) {
      setDropMessage(`Reading ${file.name}…`, false);
      finishLoad(file, await file.text());
    } else if (isPdf) {
      if (!window.pdfjsLib) return setDropMessage("PDF reader didn't load — try reloading the extension.", true);
      setDropMessage(`Reading ${file.name}…`, false);
      const text = await extractPdf(await file.arrayBuffer());
      if (text.trim().length < 20) {
        // No text layer — almost certainly a scanned/image PDF, so OCR it.
        setDropMessage("Scanned PDF detected — running OCR (this can take a moment)…", false);
        finishLoad(file, await ocrPdf(file));
      } else {
        finishLoad(file, text);
      }
    } else if (isDocx) {
      if (!window.mammoth) return setDropMessage("Word reader didn't load — try reloading the extension.", true);
      setDropMessage(`Reading ${file.name}…`, false);
      const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
      finishLoad(file, result.value);
    } else if (isImage) {
      setDropMessage(`Running OCR on ${file.name}…`, false);
      finishLoad(file, await ocrImage(file));
    } else if (isLegacyDoc) {
      setDropMessage(`Legacy .doc isn't supported — re-save "${file.name}" as .docx or PDF`, true);
    } else {
      setDropMessage(`"${file.name}" isn't a supported type — use PDF, Word (.docx), image, or text`, true);
    }
  } catch (err) {
    console.warn("JetFill: resume parse failed", err);
    setDropMessage(`Couldn't read ${file.name} — try a different file or paste the text below`, true);
  }
}

async function extractPdf(arrayBuffer) {
  const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => it.str).join(" "));
  }
  return pages.join("\n\n");
}

// ---- OCR (Tesseract.js, all assets bundled) ----------------------------
let ocrWorker = null;

async function getOcrWorker() {
  if (ocrWorker) return ocrWorker;
  if (!window.Tesseract) throw new Error("OCR engine not loaded");
  const base = chrome.runtime.getURL("lib/vendor/tesseract/");
  ocrWorker = await Tesseract.createWorker("eng", 1, {
    workerPath: base + "worker.min.js",
    corePath: base + "tesseract-core-simd-lstm.wasm.js",
    langPath: base,
    workerBlobURL: false,
    logger: (m) => {
      if (m.status === "recognizing text") {
        setDropMessage(`OCR ${Math.round((m.progress || 0) * 100)}%…`, false);
      }
    }
  });
  return ocrWorker;
}

// OCR a single image File/Blob.
async function ocrImage(source) {
  const worker = await getOcrWorker();
  const { data } = await worker.recognize(source);
  return data.text;
}

// OCR a scanned PDF by rendering each page to a canvas then recognizing it.
// Capped at 10 pages so a huge PDF can't hang the page.
async function ocrPdf(file) {
  const pdf = await pdfjsLib.getDocument({ data: await file.arrayBuffer() }).promise;
  const worker = await getOcrWorker();
  const maxPages = Math.min(pdf.numPages, 10);
  const out = [];
  for (let i = 1; i <= maxPages; i++) {
    setDropMessage(`OCR page ${i} of ${maxPages}…`, false);
    const page = await pdf.getPage(i);
    const viewport = page.getViewport({ scale: 2 }); // upscale for accuracy
    const canvas = document.createElement("canvas");
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
    const { data } = await worker.recognize(canvas);
    out.push(data.text);
  }
  return out.join("\n\n");
}

function finishLoad(file, text) {
  const clean = (text || "").trim();
  if (!clean) {
    setDropMessage(`${file.name} had no readable text (it may be a scanned image)`, true);
    return;
  }
  document.getElementById("resumeText").value = clean;
  setDropMessage(`Loaded ${file.name} ✓`, false);
  // Save the original file too so JetFill can re-attach it on applications.
  saveResumeFile(file).then(loadDocs).catch(() => {});
  autofillFromResume(clean);
}

async function saveResumeFile(file) {
  if (!file || file.size > 8 * 1024 * 1024) return;
  const base64 = await fileToBase64(file);
  await chrome.runtime.sendMessage({
    type: "JETFILL_DOC_ADD",
    name: file.name,
    docType: file.type || "application/octet-stream",
    base64,
    kind: "resume"
  });
}

// ---- Auto-fill the profile from the resume text ------------------------
// Extracts only high-confidence fields and only fills inputs the user has
// left empty, so it never clobbers something they typed. Fuzzy fields like
// job title / company are left alone (the AI tailoring step handles those).
function normalizeUrl(u) {
  u = u.replace(/[).,;]+$/, "");
  return /^https?:\/\//i.test(u) ? u : "https://" + u;
}

function parseResume(text) {
  const out = {};
  const flat = text.replace(/\r/g, "");
  const lines = flat.split("\n").map((l) => l.trim()).filter(Boolean);

  const email = flat.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
  if (email) out.email = email[0];

  // Phone: pick the candidate with a plausible digit count (9–13) so we don't
  // grab zip codes or dates.
  const phones = flat.match(/(\+?\d{1,3}[\s.\-]?)?\(?\d{2,4}\)?[\s.\-]?\d{3,4}[\s.\-]?\d{3,4}/g) || [];
  const phone = phones
    .map((s) => ({ s: s.trim(), d: (s.match(/\d/g) || []).length }))
    .filter((x) => x.d >= 9 && x.d <= 13)
    .sort((a, b) => b.d - a.d)[0];
  if (phone) out.phone = phone.s;

  const li = flat.match(/(?:https?:\/\/)?(?:www\.)?linkedin\.com\/[A-Za-z0-9_\-\/%.]+/i);
  if (li) out.linkedin = normalizeUrl(li[0]);

  const gh = flat.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9_\-\/%.]+/i);
  if (gh) {
    out.portfolio = normalizeUrl(gh[0]); // the form field is "GitHub / Portfolio"
  } else {
    const urls = flat.match(/https?:\/\/[A-Za-z0-9._\-\/%?=&#:]+/gi) || [];
    const other = urls.find((u) => !/linkedin\.com|github\.com/i.test(u));
    if (other) out.portfolio = normalizeUrl(other);
  }

  // Name: first line near the top that looks like a person's name.
  const nameLine = lines.slice(0, 6).find((l) =>
    !/[@\d]|http|linkedin|github|résumé|resume|curriculum|vitae/i.test(l) &&
    l.split(/\s+/).length >= 2 && l.split(/\s+/).length <= 4 && l.length <= 40
  );
  if (nameLine) {
    const parts = nameLine.replace(/[,|]/g, " ").split(/\s+/).filter(Boolean);
    out.firstName = parts[0];
    out.lastName = parts[parts.length - 1];
  }

  // "City, ST" pattern (best effort, US-style).
  const cs = flat.match(/([A-Z][a-zA-Z.\- ]{1,28}),\s*([A-Z]{2})\b/);
  if (cs) {
    out.city = cs[1].trim();
    out.state = cs[2].trim();
  }

  return out;
}

// Apply extracted {field: value} pairs, filling only EMPTY inputs so we never
// clobber something the user typed (or that a previous pass already got right).
function applyExtracted(data) {
  let filled = 0;
  Object.entries(data || {}).forEach(([key, value]) => {
    const el = document.getElementById(key);
    if (el && value && !String(el.value).trim()) {
      el.value = String(value);
      el.classList.add("autofilled");
      setTimeout(() => el.classList.remove("autofilled"), 2400);
      filled++;
    }
  });
  return filled;
}

function showAutofillNote(text) {
  const note = document.getElementById("autofillNote");
  note.textContent = text;
  note.classList.remove("hidden");
}

function autofillFromResume(text) {
  if (!text || text.trim().length < 20) return;

  // 1) Instant local extraction (no network) for the high-confidence fields.
  const localCount = applyExtracted(parseResume(text));
  if (localCount) {
    showAutofillNote(`Auto-filled ${localCount} field${localCount > 1 ? "s" : ""} from your resume — please review.`);
  }

  // 2) AI extraction via the backend to fill the rest (title, company,
  //    summary, location, and anything the patterns missed). Falls back
  //    silently to local-only if the backend isn't running.
  aiAugment(text, localCount);
}

async function aiAugment(text, localCount) {
  try {
    const resp = await chrome.runtime.sendMessage({ type: "JETFILL_PARSE", resumeText: text });
    if (!resp || !resp.profile) return;
    const extra = applyExtracted(resp.profile);
    const total = localCount + extra;
    if (extra) {
      showAutofillNote(`Auto-filled ${total} field${total > 1 ? "s" : ""} from your resume (AI read the rest) — please review.`);
    }
  } catch (err) {
    // Backend not reachable — local extraction already did what it could.
    console.warn("JetFill: AI augment skipped", err);
  }
}

// Trigger a client-side file download (works on extension pages, no permission).
function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime || "text/plain" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportResume() {
  const profile = await JetFillStore.getProfile();
  const text = (profile.resumeText || "").trim();
  if (!text) {
    alert("No resume text is saved yet. Paste your resume above and click Save profile first.");
    return;
  }
  download("resume.txt", text, "text/plain");
}

async function exportProfile() {
  const profile = await JetFillStore.getProfile();
  if (!profile || Object.keys(profile).length === 0) {
    alert("No profile is saved yet. Fill in your details above and click Save profile first.");
    return;
  }
  download("jetfill-profile.json", JSON.stringify(profile, null, 2), "application/json");
}

async function handleSave(e) {
  e.preventDefault();
  const patch = {};
  FIELDS.forEach((id) => {
    const el = document.getElementById(id);
    if (el) patch[id] = el.value.trim();
  });
  // Compose a fullName for single-field name inputs.
  patch.fullName = [patch.firstName, patch.lastName].filter(Boolean).join(" ");
  patch.savedAnswers = savedAnswers;
  patch.autoAck = document.getElementById("autoAck").checked;
  // coverLetter is intentionally left to the tailoring step.

  await JetFillStore.saveProfile(patch);

  // Backend connection settings live in their own storage key (read by the
  // background's AI module).
  await chrome.storage.local.set({
    jetfill_backend: {
      url: document.getElementById("backendUrl").value.trim(),
      token: document.getElementById("backendToken").value.trim()
    }
  });
  checkBackend();

  const saved = document.getElementById("saved");
  saved.classList.remove("hidden");
  setTimeout(() => saved.classList.add("hidden"), 2200);
}

// ---- Documents (resume file + certificates) --------------------------------
async function loadDocs() {
  const slot = document.getElementById("resumeDocSlot");
  const list = document.getElementById("certList");
  let docs = [];
  try {
    const resp = await chrome.runtime.sendMessage({ type: "JETFILL_DOC_LIST" });
    docs = (resp && resp.docs) || [];
  } catch (e) { return; }

  const resume = docs.find((d) => d.kind === "resume");
  if (resume) {
    slot.outerHTML = `<div id="resumeDocSlot" class="doc-item"><span class="doc-name">${escapeHtml(resume.name)}</span><span class="micro">${formatKB(resume.size)}</span><button type="button" class="cert-del" data-id="${resume.id}" title="Remove">&times;</button></div>`;
  } else {
    slot.outerHTML = `<div id="resumeDocSlot" class="docs-empty">No file yet — drop your resume above and the original file gets saved here automatically.</div>`;
  }
  document.querySelectorAll('#resumeDocSlot .cert-del').forEach((btn) => {
    btn.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "JETFILL_DOC_DELETE", id: btn.dataset.id });
      loadDocs();
    });
  });

  list.innerHTML = "";
  const certs = docs.filter((d) => d.kind === "cert");
  certs.forEach((c) => {
    const li = document.createElement("li");
    li.className = "cert-item";
    li.innerHTML = `<span class="doc-name">${escapeHtml(c.name)}</span><span class="micro">${formatKB(c.size)}</span>`;
    const del = document.createElement("button");
    del.type = "button"; del.className = "cert-del"; del.textContent = "×"; del.title = "Remove";
    del.addEventListener("click", async () => {
      await chrome.runtime.sendMessage({ type: "JETFILL_DOC_DELETE", id: c.id });
      loadDocs();
    });
    li.appendChild(del);
    list.appendChild(li);
  });
}

function formatKB(n) {
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return Math.round(n / 1024) + " KB";
  return (n / 1024 / 1024).toFixed(1) + " MB";
}

function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result);
      const comma = s.indexOf(",");
      resolve(comma >= 0 ? s.slice(comma + 1) : s);
    };
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

async function addCertFiles(files) {
  for (const f of files) {
    if (f.size > 8 * 1024 * 1024) {
      alert(`${f.name} is over 8MB — skipped.`);
      continue;
    }
    const base64 = await fileToBase64(f);
    await chrome.runtime.sendMessage({
      type: "JETFILL_DOC_ADD",
      name: f.name,
      docType: f.type || "application/octet-stream",
      base64,
      kind: "cert"
    });
  }
  loadDocs();
}

document.addEventListener("DOMContentLoaded", () => {
  const drop = document.getElementById("certDrop");
  const file = document.getElementById("certFile");
  const pick = document.getElementById("certPick");
  if (!drop) return;
  pick.addEventListener("click", (e) => { e.preventDefault(); file.click(); });
  file.addEventListener("change", () => { if (file.files.length) { addCertFiles(file.files); file.value = ""; } });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("dragover"); });
  drop.addEventListener("dragleave", () => drop.classList.remove("dragover"));
  drop.addEventListener("drop", (e) => {
    e.preventDefault(); drop.classList.remove("dragover");
    if (e.dataTransfer.files.length) addCertFiles(e.dataTransfer.files);
  });
  loadDocs();
});

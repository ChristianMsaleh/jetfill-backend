/* JetFill — background.js (service worker, ES module) */

import { tailorProfile, parseResumeProfile, answerQuestion, backendHealth } from "./lib/aiTailor.js";
import { addDoc, listDocs, deleteDoc, getAllWithBlobs, setResumeFile } from "./lib/docStore.js";

const PROFILE_KEY = "jetfill_profile";

// chrome.runtime.sendMessage serializes via JSON — blobs don't survive. We
// shuttle file bytes as base64 between contexts.
async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  // chunked so big files don't blow the call stack
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}
function base64ToBlob(b64, type) {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
}

// First run → open onboarding so we capture the resume + key answers.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") {
    chrome.tabs.create({ url: chrome.runtime.getURL("onboarding/onboarding.html") });
  }
});

async function getProfile() {
  const data = await chrome.storage.local.get(PROFILE_KEY);
  return data[PROFILE_KEY] || {};
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  // The popup asks the background to do the AI tailoring step, because the
  // backend fetch + model logic lives off-page (and out of the content script).
  if (msg.type === "JETFILL_TAILOR") {
    (async () => {
      const profile = await getProfile();
      const result = await tailorProfile({
        resumeText: profile.resumeText,
        profile,
        jobListing: msg.jobListing || "",
        company: msg.company || "",
        fields: ["coverLetter", "summary"]
      });
      // Merge tailored copy over the stored profile to produce final values.
      const values = { ...profile, ...result.tailored };
      sendResponse({ ok: true, values, note: result.note, error: result.error });
    })();
    return true; // async
  }

  // The onboarding page asks the background to AI-extract profile fields from
  // a resume (backend fetch lives off-page).
  if (msg.type === "JETFILL_PARSE") {
    (async () => {
      const result = await parseResumeProfile(msg.resumeText || "");
      sendResponse({ ok: !result.error, profile: result.profile || {}, error: result.error });
    })();
    return true; // async
  }

  // The content script asks for a tailored answer to one essay question.
  if (msg.type === "JETFILL_ANSWER") {
    (async () => {
      const profile = await getProfile();
      const result = await answerQuestion({
        question: msg.question || "",
        resumeText: profile.resumeText || "",
        jobListing: msg.jobListing || "",
        company: msg.company || ""
      });
      sendResponse(result);
    })();
    return true; // async
  }

  // Lightweight backend reachability check for the connected/offline indicator.
  if (msg.type === "JETFILL_HEALTH") {
    (async () => sendResponse(await backendHealth()))();
    return true; // async
  }

  // ---- Document store (resume file + certificates) ---------------------
  if (msg.type === "JETFILL_DOC_LIST") {
    (async () => {
      try { sendResponse({ ok: true, docs: await listDocs() }); }
      catch (e) { sendResponse({ ok: false, error: String(e), docs: [] }); }
    })();
    return true;
  }
  if (msg.type === "JETFILL_DOC_ADD") {
    (async () => {
      try {
        const blob = base64ToBlob(msg.base64, msg.docType || "application/octet-stream");
        const fn = msg.kind === "resume" ? setResumeFile : addDoc;
        const id = await fn({ name: msg.name, type: msg.docType, blob, kind: msg.kind });
        sendResponse({ ok: true, id });
      } catch (e) { sendResponse({ ok: false, error: String(e) }); }
    })();
    return true;
  }
  if (msg.type === "JETFILL_DOC_DELETE") {
    (async () => {
      try { await deleteDoc(msg.id); sendResponse({ ok: true }); }
      catch (e) { sendResponse({ ok: false, error: String(e) }); }
    })();
    return true;
  }
  // Content script asks for all docs with bytes so it can attach them to
  // file inputs on the application page.
  if (msg.type === "JETFILL_DOCS_FOR_FILL") {
    (async () => {
      try {
        const docs = await getAllWithBlobs();
        const out = [];
        for (const d of docs) {
          out.push({
            id: d.id, name: d.name, type: d.type, kind: d.kind, size: d.size,
            base64: await blobToBase64(d.blob)
          });
        }
        sendResponse({ ok: true, docs: out });
      } catch (e) { sendResponse({ ok: false, error: String(e), docs: [] }); }
    })();
    return true;
  }
});

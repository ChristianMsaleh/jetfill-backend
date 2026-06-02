/* JetFill — resumeStore.js
 * Thin wrapper over chrome.storage.local for the user's profile + resume.
 * Loaded as a plain script by popup.html and onboarding.html (attaches to
 * window). The content script reads chrome.storage directly; the background
 * worker reads it directly too.
 *
 * Profile shape (the keys here MUST match fieldMatcher category keys so the
 * filler can resolve a value for each detected field):
 *
 *   {
 *     firstName, lastName, fullName, email, phone,
 *     linkedin, github, portfolio,
 *     addressLine, city, state, zip, country,
 *     currentTitle, currentCompany, salary,
 *     summary, coverLetter,          // coverLetter is regenerated per-job
 *     workAuth, sponsorship, veteran, disability, gender, race,
 *     noticePeriod, relocate, referral,
 *     resumeText                     // raw resume, used for AI tailoring
 *   }
 */

(function (global) {
  "use strict";

  const KEY = "jetfill_profile";

  async function getProfile() {
    const data = await chrome.storage.local.get(KEY);
    return data[KEY] || {};
  }

  async function saveProfile(patch) {
    const current = await getProfile();
    const merged = { ...current, ...patch };
    await chrome.storage.local.set({ [KEY]: merged });
    return merged;
  }

  async function clearProfile() {
    await chrome.storage.local.remove(KEY);
  }

  global.JetFillStore = { getProfile, saveProfile, clearProfile, KEY };
})(typeof window !== "undefined" ? window : globalThis);

/* JetFill — tracker.js
 * Stores a history of applications the user has filled, in chrome.storage.local.
 * Each entry: { id, company, role, url, status, date }.
 * Loaded as a plain script (attaches to window) by popup and dashboard pages.
 */

(function (global) {
  "use strict";
  const KEY = "jetfill_applications";

  const STATUSES = ["Filled", "Applied", "Interviewing", "Offer", "Rejected"];

  async function list() {
    const data = await chrome.storage.local.get(KEY);
    return data[KEY] || [];
  }

  async function add(entry) {
    const items = await list();
    // De-dupe by url+role on the same day so re-filling doesn't pile up.
    const today = new Date().toISOString().slice(0, 10);
    const exists = items.find(
      (i) => i.url === entry.url && i.role === entry.role && i.date.slice(0, 10) === today
    );
    if (exists) return exists;
    const record = {
      id: "app_" + Date.now() + "_" + Math.random().toString(36).slice(2, 7),
      company: entry.company || "",
      role: entry.role || "",
      url: entry.url || "",
      status: entry.status || "Filled",
      date: new Date().toISOString()
    };
    items.unshift(record);
    await chrome.storage.local.set({ [KEY]: items });
    return record;
  }

  async function update(id, patch) {
    const items = await list();
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) return null;
    items[idx] = { ...items[idx], ...patch };
    await chrome.storage.local.set({ [KEY]: items });
    return items[idx];
  }

  async function remove(id) {
    const items = (await list()).filter((i) => i.id !== id);
    await chrome.storage.local.set({ [KEY]: items });
  }

  global.JetFillTracker = { list, add, update, remove, STATUSES, KEY };
})(typeof window !== "undefined" ? window : globalThis);

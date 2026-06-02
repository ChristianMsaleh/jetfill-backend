/* JetFill app.js — cinematic dark theme
 * 1. Scrolling job feed columns (hero background)
 * 2. Scroll reveal
 * 3. Extension bridge
 */
(function () {
  "use strict";

  /* ── 1. JOB FEED ─────────────────────────────────────────── */
  const JOBS = [
    "SOFTWARE ENGINEER","PRODUCT MANAGER","DATA SCIENTIST","UX DESIGNER",
    "MARKETING MANAGER","SALES DIRECTOR","OPERATIONS LEAD","FINANCIAL ANALYST",
    "DEVOPS ENGINEER","CONTENT STRATEGIST","HR BUSINESS PARTNER","ACCOUNT EXEC",
    "BACKEND DEVELOPER","FRONTEND ENGINEER","GROWTH MANAGER","BRAND DESIGNER",
    "APPLIED","TAILORED","SUBMITTED","INTERVIEWED","OFFER RECEIVED",
    "SENIOR ENGINEER","VP OF PRODUCT","CHIEF OF STAFF","DIRECTOR OF ENG",
    "RECRUITER","TALENT PARTNER","HIRING MANAGER","TECHNICAL LEAD",
    "SCRUM MASTER","AGILE COACH","SOLUTIONS ARCHITECT","CLOUD ENGINEER",
    "CYBERSECURITY ANALYST","MACHINE LEARNING ENG","AI RESEARCHER","DATA ENGINEER",
  ];

  const SPECIAL = new Set(["APPLIED","TAILORED","SUBMITTED","INTERVIEWED","OFFER RECEIVED"]);

  function buildFeedCol(colEl) {
    // Build enough items to fill + repeat for seamless loop
    const items = [];
    const count = 28;
    for (let i = 0; i < count; i++) {
      const text = JOBS[Math.floor(Math.random() * JOBS.length)];
      const div = document.createElement("div");
      div.className = "feed-item" + (SPECIAL.has(text) ? " applied" : "");
      div.textContent = text;
      items.push(div);
    }
    // Duplicate for seamless loop
    [...items, ...items.map(el => el.cloneNode(true))].forEach(el => colEl.appendChild(el));
  }

  ["feedCol1","feedCol2","feedCol3"].forEach(id => {
    const el = document.getElementById(id);
    if (el) buildFeedCol(el);
  });

  /* ── 2. SCROLL REVEALS ───────────────────────────────────── */
  const reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && reveals.length) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => {
        if (e.isIntersecting) {
          e.target.classList.add("visible");
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.1 });
    reveals.forEach(el => io.observe(el));
  } else {
    reveals.forEach(el => el.classList.add("visible"));
  }

  /* ── 3. EXTENSION BRIDGE ─────────────────────────────────── */
  function applyBridge() {
    const marker = document.getElementById("jetfill-extension-installed");
    const extId  = marker ? marker.dataset.extId : null;
    if (extId) {
      document.querySelectorAll("[data-ext-link]").forEach(a => {
        a.href = `chrome-extension://${extId}/${a.getAttribute("data-ext-link")}`;
      });
    }
  }

  function checkBridgePage() {
    const meta = document.querySelector("meta[name='jetfill-bridge']");
    if (!meta) return;
    const target = meta.getAttribute("content");
    const marker = document.getElementById("jetfill-extension-installed");
    if (marker && marker.dataset.extId && target) {
      window.location.href = `chrome-extension://${marker.dataset.extId}/${target}`;
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { applyBridge(); checkBridgePage(); });
  } else {
    applyBridge(); checkBridgePage();
  }
})();

/* JetFill website — animated job feed + extension bridge
 *
 * (1) Animated background: three vertical columns each scrolling a mix of
 *     job titles, statuses, skills, and "Applied" / "Tailored" markers. CSS
 *     handles the animation; this just generates and seeds the content.
 *
 * (2) Extension bridge: detects the JetFill content-script-injected marker,
 *     rewrites [data-ext-link] anchors to chrome-extension:// URLs, and on
 *     bridge pages auto-redirects to the extension page if installed.
 */

(function () {
  "use strict";

  // ------------------------------------------------------------------ FEED
  const ROLES = [
    "Sales Manager", "Software Engineer", "Account Executive", "Product Designer",
    "Marketing Director", "Operations Analyst", "Financial Analyst", "Data Scientist",
    "Customer Success Lead", "Project Manager", "Recruiter", "Brand Strategist",
    "Underwriter", "Insurance Agent", "Field Sales Rep", "Inside Sales", "BDR",
    "VP of Sales", "Director of Marketing", "Growth Manager", "Mechanical Engineer",
    "Electrical Engineer", "Civil Engineer", "Construction Manager", "Site Foreman",
    "Logistics Coordinator", "Supply Chain Analyst", "HR Business Partner",
    "Talent Acquisition", "Office Manager", "Executive Assistant", "Paralegal",
    "Accountant", "Bookkeeper", "Financial Advisor", "Risk Analyst",
    "Backend Engineer", "Frontend Developer", "DevOps Engineer", "QA Engineer",
    "UX Researcher", "Content Strategist", "Copywriter", "SEO Specialist",
    "Pharmaceutical Sales", "Medical Sales Rep", "Nurse Practitioner",
    "Physical Therapist", "Real Estate Agent", "Property Manager"
  ];

  const STATUSES = [
    "TAILORED", "FILLED", "APPLIED", "SUBMITTED", "TRACKED", "MATCHED",
    "DRAFTED", "REVIEWED", "ANSWERED", "ATTACHED"
  ];

  const SKILLS = [
    "B2B Sales", "Salesforce", "Excel", "SQL", "Python", "Figma",
    "Project Management", "CRM", "Lead Generation", "Negotiation",
    "Account Management", "Forecasting", "Cold Outreach"
  ];

  // Build one column of N items, mixing roles, skills, and status lines.
  function buildColumn(n, seed) {
    const items = [];
    for (let i = 0; i < n; i++) {
      const r = (i + seed) % 4;
      if (r === 0) {
        items.push({ kind: "role", role: pick(ROLES, i + seed), status: pick(STATUSES, i + seed * 3) });
      } else if (r === 1) {
        items.push({ kind: "skill", skill: pick(SKILLS, i + seed * 2), n: ((i + seed) % 9) + 1 });
      } else if (r === 2) {
        items.push({ kind: "role", role: pick(ROLES, i + seed * 5), status: pick(STATUSES, i + seed) });
      } else {
        items.push({ kind: "log", role: pick(ROLES, i + seed * 7) });
      }
    }
    return items;
  }

  function pick(arr, i) { return arr[i % arr.length]; }

  function renderItem(item) {
    const div = document.createElement("div");
    div.className = "bg-item";
    if (item.kind === "role") {
      div.innerHTML =
        `<span class="check">✓</span>` +
        `<span class="role">${esc(item.role)}</span>` +
        `<span class="sep">·</span>` +
        `<span class="status">${esc(item.status)}</span>`;
    } else if (item.kind === "skill") {
      div.innerHTML =
        `<span class="role">${esc(item.skill)}</span>` +
        `<span class="sep">·</span>` +
        `<span class="status">${item.n}y exp</span>`;
    } else {
      div.innerHTML =
        `<span class="status">JF-${(Math.floor(Math.random() * 9000) + 1000)}</span>` +
        `<span class="sep">/</span>` +
        `<span class="role">${esc(item.role)}</span>`;
    }
    return div;
  }

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;" }[c]));
  }

  function buildFeed() {
    const feed = document.querySelector(".bg-feed");
    if (!feed) return;
    // Three columns, each with ~36 items doubled (for seamless loop).
    for (let c = 0; c < 3; c++) {
      const col = document.createElement("div");
      col.className = "bg-col";
      const track = document.createElement("div");
      track.className = "bg-track";
      const items = buildColumn(36, c * 7 + 3);
      // Build content twice so the keyframe -50% scroll loops seamlessly.
      [...items, ...items].forEach((it) => track.appendChild(renderItem(it)));
      col.appendChild(track);
      feed.appendChild(col);
    }
  }

  // Pause animation when the tab is hidden (saves CPU + GPU).
  function watchVisibility() {
    document.addEventListener("visibilitychange", () => {
      document.body.classList.toggle("bg-paused", document.hidden);
    });
  }

  // ------------------------------------------------------------------ BRIDGE

  function detectExtension(callback) {
    const start = Date.now();
    function check() {
      const marker = document.getElementById("jetfill-extension-installed");
      if (marker) {
        callback({
          installed: true,
          id: marker.getAttribute("data-extension-id"),
          version: marker.getAttribute("data-version")
        });
        return;
      }
      if (Date.now() - start > 1500) {
        callback({ installed: false });
        return;
      }
      setTimeout(check, 80);
    }
    check();
  }

  function applyBridge() {
    const bridge = document.querySelector("[data-bridge]");
    const links = document.querySelectorAll("[data-ext-link]");

    detectExtension((state) => {
      if (state.installed) {
        document.body.classList.add("ext-installed");
        document.body.classList.remove("ext-missing");

        links.forEach((a) => {
          const path = a.getAttribute("data-ext-link");
          a.href = `chrome-extension://${state.id}/${path}`;
          a.target = "_blank";
          a.rel = "noopener";
        });

        if (bridge) {
          const page = bridge.getAttribute("data-bridge");
          const target = `chrome-extension://${state.id}/${page}`;
          const status = document.getElementById("bridge-status");
          if (status) status.textContent = "Opening JetFill…";
          setTimeout(() => { window.location.href = target; }, 600);
        }
      } else {
        document.body.classList.add("ext-missing");
        links.forEach((a) => { a.href = "/get-started.html"; });
        if (bridge) {
          const fallback = document.getElementById("bridge-fallback");
          const loading = document.getElementById("bridge-loading");
          if (loading) loading.style.display = "none";
          if (fallback) fallback.style.display = "block";
        }
      }
    });
  }

  // ------------------------------------------------------------------ INIT

  function init() {
    buildFeed();
    watchVisibility();
    applyBridge();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

/* JetFill — website app.js
 * 1. Animated particle / grid canvas background
 * 2. Intersection Observer scroll reveals
 * 3. Extension bridge (detect extension, rewrite nav links)
 */

(function () {
  "use strict";

  /* ─── 1. PARTICLE CANVAS ──────────────────────────────────────── */
  const canvas = document.getElementById("bg-canvas");
  if (canvas) {
    const ctx = canvas.getContext("2d");
    let W, H, particles = [], gridLines = [];

    const PARTICLE_COUNT = 55;
    const COLORS = [
      "rgba(201,168,76,",   // gold
      "rgba(245,240,232,",  // paper
      "rgba(224,92,58,",    // ember
    ];

    function resize() {
      W = canvas.width  = window.innerWidth;
      H = canvas.height = window.innerHeight;
      buildGrid();
    }

    function buildGrid() {
      gridLines = [];
      const cols = Math.floor(W / 120);
      const rows = Math.floor(H / 120);
      for (let c = 0; c <= cols; c++) {
        gridLines.push({ x1: c * 120, y1: 0, x2: c * 120, y2: H });
      }
      for (let r = 0; r <= rows; r++) {
        gridLines.push({ x1: 0, y1: r * 120, x2: W, y2: r * 120 });
      }
    }

    function mkParticle() {
      const color = COLORS[Math.floor(Math.random() * COLORS.length)];
      return {
        x:  Math.random() * W,
        y:  Math.random() * H,
        vx: (Math.random() - 0.5) * 0.4,
        vy: (Math.random() - 0.5) * 0.4,
        r:  0.5 + Math.random() * 1.5,
        color,
        life: Math.random(),
        decay: 0.0005 + Math.random() * 0.001,
      };
    }

    function init() {
      particles = Array.from({ length: PARTICLE_COUNT }, mkParticle);
    }

    function drawGrid() {
      ctx.strokeStyle = "rgba(245,240,232,0.04)";
      ctx.lineWidth = 1;
      for (const l of gridLines) {
        ctx.beginPath();
        ctx.moveTo(l.x1, l.y1);
        ctx.lineTo(l.x2, l.y2);
        ctx.stroke();
      }
    }

    let raf;
    function frame() {
      ctx.clearRect(0, 0, W, H);
      drawGrid();

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.life -= p.decay;

        if (p.life <= 0 || p.x < -10 || p.x > W + 10 || p.y < -10 || p.y > H + 10) {
          particles[i] = mkParticle();
          continue;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = p.color + (p.life * 0.9) + ")";
        ctx.fill();

        // Draw connection lines to nearby particles
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x, dy = p.y - q.y;
          const dist = Math.sqrt(dx * dx + dy * dy);
          if (dist < 140) {
            const alpha = (1 - dist / 140) * 0.12 * Math.min(p.life, q.life);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = "rgba(201,168,76," + alpha + ")";
            ctx.lineWidth = 0.6;
            ctx.stroke();
          }
        }
      }

      raf = requestAnimationFrame(frame);
    }

    document.addEventListener("visibilitychange", () => {
      if (document.hidden) { cancelAnimationFrame(raf); }
      else { raf = requestAnimationFrame(frame); }
    });

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.addEventListener("resize", resize);
    resize();
    init();
    if (!reduced) raf = requestAnimationFrame(frame);
  }

  /* ─── 2. SCROLL REVEALS ──────────────────────────────────────── */
  const reveals = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window && reveals.length) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add("visible");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    // Fallback: just show everything
    reveals.forEach((el) => el.classList.add("visible"));
  }

  /* ─── 3. EXTENSION BRIDGE ────────────────────────────────────── */
  function applyBridge() {
    const marker = document.getElementById("jetfill-extension-installed");
    const extId  = marker ? marker.dataset.extId : null;

    if (extId) {
      document.querySelectorAll("[data-ext-link]").forEach((a) => {
        const page = a.getAttribute("data-ext-link");
        a.href = `chrome-extension://${extId}/${page}`;
      });
    }
  }

  // Bridge for pages that should auto-redirect when ext is detected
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
    document.addEventListener("DOMContentLoaded", () => {
      applyBridge();
      checkBridgePage();
    });
  } else {
    applyBridge();
    checkBridgePage();
  }
})();

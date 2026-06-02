/* JetFill onboarding — rain.js
 * Canvas rain on the "window": fast diagonal streaks behind the glass plus a
 * handful of fat droplets that slide down the surface leaving a faint trail.
 * Loaded as an external script because extension-page CSP blocks inline JS.
 */

(function () {
  "use strict";

  const canvas = document.getElementById("rain");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let W = 0, H = 0, dpr = 1;
  let streaks = [];
  let drops = [];

  const WIND = 1.1; // horizontal drift of falling rain

  function rand(min, max) { return min + Math.random() * (max - min); }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    seed();
  }

  function seed() {
    // Scale particle counts to viewport area; calmer when reduced motion.
    const area = W * H;
    const streakCount = reduce ? Math.round(area / 26000) : Math.round(area / 9000);
    const dropCount = reduce ? 6 : Math.round(area / 60000) + 10;

    streaks = [];
    for (let i = 0; i < streakCount; i++) streaks.push(newStreak(true));
    drops = [];
    for (let i = 0; i < dropCount; i++) drops.push(newDrop(true));
  }

  function newStreak(anywhere) {
    const depth = Math.random();          // 0 = far/faint, 1 = near/bold
    return {
      x: rand(-40, W + 40),
      y: anywhere ? rand(-H, H) : rand(-60, -10),
      len: 8 + depth * 18,
      speed: (reduce ? 4 : 9) + depth * (reduce ? 3 : 12),
      width: 0.6 + depth * 1.1,
      alpha: 0.08 + depth * 0.22
    };
  }

  function newDrop(anywhere) {
    return {
      x: rand(0, W),
      y: anywhere ? rand(-H, H) : rand(-40, -10),
      r: rand(1.4, 3.6),
      speed: rand(0.25, reduce ? 0.6 : 1.4),
      wobble: rand(0, Math.PI * 2),
      trail: rand(20, 70)
    };
  }

  function frame() {
    ctx.clearRect(0, 0, W, H);

    // Falling streaks
    ctx.lineCap = "round";
    for (const s of streaks) {
      ctx.strokeStyle = "rgba(190,210,235," + s.alpha + ")";
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + WIND * (s.len / 9), s.y + s.len);
      ctx.stroke();
      s.y += s.speed;
      s.x += WIND;
      if (s.y > H + 20) Object.assign(s, newStreak(false));
    }

    // Droplets sliding down the glass
    for (const d of drops) {
      d.wobble += 0.02;
      const x = d.x + Math.sin(d.wobble) * 0.6;

      // faint trail behind the drop
      const grad = ctx.createLinearGradient(x, d.y - d.trail, x, d.y);
      grad.addColorStop(0, "rgba(200,215,240,0)");
      grad.addColorStop(1, "rgba(200,215,240,0.10)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = d.r * 0.8;
      ctx.beginPath();
      ctx.moveTo(x, d.y - d.trail);
      ctx.lineTo(x, d.y);
      ctx.stroke();

      // the drop body + a tiny highlight
      ctx.fillStyle = "rgba(205,220,245,0.22)";
      ctx.beginPath();
      ctx.arc(x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.30)";
      ctx.beginPath();
      ctx.arc(x - d.r * 0.3, d.y - d.r * 0.3, d.r * 0.35, 0, Math.PI * 2);
      ctx.fill();

      d.y += d.speed;
      if (d.y - d.trail > H) Object.assign(d, newDrop(false));
    }

    requestAnimationFrame(frame);
  }

  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(resize, 150);
  });

  resize();
  requestAnimationFrame(frame);
})();

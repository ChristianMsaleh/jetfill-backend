// gauge.js — BLOOD RED profile-strength HUD ring
(function () {
  var canvas = document.getElementById("gaugeCanvas");
  if (!canvas) return;
  var ctx = canvas.getContext("2d");
  var W = 150, H = 150, cx = 75, cy = 75, R = 60, SW = 13;
  canvas.width = W; canvas.height = H;
  var current = 0, target = 0, raf;

  function draw(s) {
    var st = Math.PI * 0.75, en = Math.PI * 2.25;
    var fi = st + (en - st) * (Math.max(0, Math.min(100, s)) / 100);
    ctx.clearRect(0, 0, W, H);

    // Track
    ctx.beginPath(); ctx.arc(cx, cy, R, st, en);
    ctx.strokeStyle = "rgba(255,31,46,0.10)"; ctx.lineWidth = SW; ctx.lineCap = "round"; ctx.stroke();

    if (s > 0) {
      // Outer glow
      ctx.beginPath(); ctx.arc(cx, cy, R, st, fi);
      ctx.strokeStyle = "rgba(255,31,46,0.25)"; ctx.lineWidth = SW + 12; ctx.lineCap = "round"; ctx.stroke();
      // Main arc — gradient deep-red -> bright-red
      var grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, "#b3000c");
      grad.addColorStop(1, "#ff3b47");
      ctx.beginPath(); ctx.arc(cx, cy, R, st, fi);
      ctx.strokeStyle = grad; ctx.lineWidth = SW; ctx.lineCap = "round"; ctx.stroke();
      // Inner shine
      ctx.beginPath(); ctx.arc(cx, cy, R - 3, st, fi);
      ctx.strokeStyle = "rgba(255,255,255,0.10)"; ctx.lineWidth = 2; ctx.stroke();
    }

    // Tick marks
    for (var i = 0; i <= 10; i++) {
      var a = st + (en - st) * (i / 10);
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (R - 8), cy + Math.sin(a) * (R - 8));
      ctx.lineTo(cx + Math.cos(a) * (R + 8), cy + Math.sin(a) * (R + 8));
      ctx.strokeStyle = "rgba(255,31,46,0.22)"; ctx.lineWidth = 1; ctx.stroke();
    }

    // Center dot
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,31,46,0.7)"; ctx.fill();
  }

  function animate() {
    if (Math.abs(current - target) < 0.5) {
      current = target; draw(current);
      var e = document.getElementById("gaugeScore"); if (e) e.textContent = Math.round(current);
      return;
    }
    current += (target - current) * 0.07;
    var e = document.getElementById("gaugeScore"); if (e) e.textContent = Math.round(current);
    draw(current); raf = requestAnimationFrame(animate);
  }

  function setGauge(s) {
    target = Math.round(s); cancelAnimationFrame(raf); animate();
    var w = document.getElementById("gaugeWord"); if (!w) return;
    if (s === 0)      { w.textContent = "No Data";   w.style.color = "rgba(255,233,234,0.3)"; }
    else if (s < 40)  { w.textContent = "Weak";      w.style.color = "#ff6b6b"; }
    else if (s < 65)  { w.textContent = "Fair";      w.style.color = "#ff4d4d"; }
    else if (s < 85)  { w.textContent = "Strong";    w.style.color = "#ff2e3a"; }
    else              { w.textContent = "Excellent"; w.style.color = "#ff1f2e"; }
  }

  function val(id) { var e = document.getElementById(id); return e ? String(e.value || "").trim() : ""; }
  function setBar(fid, vid, pct, label) {
    var b = document.getElementById(fid), v = document.getElementById(vid);
    if (b) b.style.width = Math.min(100, pct) + "%";
    if (v) v.textContent = label;
  }

  function update() {
    var cf = ["firstName", "lastName", "email", "phone", "city"];
    var c = cf.filter(function (f) { return val(f).length > 0; }).length;
    var wf = ["currentTitle", "currentCompany", "yearsExperience", "workAuthText"];
    var w = wf.filter(function (f) { return val(f).length > 0; }).length;
    var rw = val("resumeText").split(/\s+/).filter(Boolean).length;
    var sw = val("summary").split(/\s+/).filter(Boolean).length;

    var cp = (c / 5) * 100, wp = (w / 4) * 100;
    var rp = Math.min((rw / 100) * 100, 100), lp = Math.min((sw / 30) * 100, 100);
    var ov = Math.round(cp * 0.25 + wp * 0.25 + rp * 0.35 + lp * 0.15);
    setGauge(ov);

    setBar("gbContact", "gbValContact", cp, c + "/5");
    setBar("gbWork", "gbValWork", wp, w + "/4");
    setBar("gbResume", "gbValResume", rp, rw > 0 ? rw + " words" : "missing");
    setBar("gbCover", "gbValCover", lp, sw > 0 ? sw + " words" : "missing");

    var tips = [];
    if (cp < 100)        tips.push("Add phone and city — required by most ATS");
    if (!val("linkedin")) tips.push("LinkedIn URL boosts recruiter callback rate");
    if (rw < 100)        tips.push("Paste your full resume for better AI cover letters");
    if (wp < 100)        tips.push("Complete the work section — used on every form fill");
    if (sw === 0)        tips.push("Add a professional summary to power tailoring");
    var te = document.getElementById("gaugeTips");
    if (te) te.innerHTML = tips.slice(0, 3).map(function (t) { return '<div class="gauge-tip">' + t + '</div>'; }).join("");
  }

  draw(0);
  setTimeout(function () {
    ["firstName", "lastName", "email", "phone", "city", "state",
     "currentTitle", "currentCompany", "yearsExperience", "workAuthText",
     "resumeText", "summary", "linkedin", "portfolio"].forEach(function (id) {
      var e = document.getElementById(id);
      if (e) e.addEventListener("input", update);
    });
    update();
  }, 400);
})();

/* JetFill  wizard.js
 * Step-by-step profile completion. Pre-fills from any existing profile,
 * collects everything an ATS could ask, saves to chrome.storage.
 *
 * The STEPS array is the single source of truth: each entry has a render()
 * that returns DOM and gathers values back from the DOM on next/skip.
 */

const PREFER = "Prefer not to answer";

const RACE_OPTS = [
  "American Indian or Alaska Native",
  "Asian",
  "Black or African American",
  "Hispanic or Latino",
  "Native Hawaiian or Other Pacific Islander",
  "White",
  "Two or More Races",
  PREFER
];

const GENDER_OPTS = ["Male", "Female", "Non-binary", PREFER];

const VETERAN_OPTS = [
  "I am not a protected veteran",
  "I identify as one or more classifications of a protected veteran",
  "I am a veteran but not a protected veteran",
  PREFER
];

const DISABILITY_OPTS = [
  "Yes, I have a disability, or have had one in the past",
  "No, I do not have a disability and have not had one in the past",
  PREFER
];

const DEGREE_OPTS = ["High School", "Associate's", "Bachelor's", "Master's", "Doctorate / PhD", "Other"];

const RELOCATE_OPTS = ["Yes", "No", "Open to discussing"];
const REMOTE_OPTS = ["Remote only", "Hybrid", "In-office", "Flexible"];
const TRAVEL_OPTS = ["No travel", "Up to 25%", "Up to 50%", "50%+"];

const REFERRAL_OPTS = [
  "LinkedIn",
  "Indeed",
  "Company website / Careers page",
  "Employee referral",
  "Glassdoor",
  "Other job board",
  "Other"
];

const STEPS = [
  {
    id: "welcome",
    render: () => intro(
      "Let's get your profile complete.",
      "About 3 minutes. We'll pre-fill from your resume where we can. Skip anything you'd rather not answer  every sensitive question has a 'prefer not to answer' option.",
      ""
    ),
    save: () => {}
  },
  {
    id: "basics",
    title: "The basics",
    subtitle: "Confirm or fix what we pulled from your resume.",
    render: (p) => row2(textField("firstName", "First name", p.firstName), textField("lastName", "Last name", p.lastName)) +
                   textField("email", "Email", p.email, "you@example.com", "email") +
                   textField("phone", "Phone", p.phone, "+1 555 123 4567", "tel"),
    save: (p) => {
      p.firstName = val("firstName"); p.lastName = val("lastName");
      p.fullName = [p.firstName, p.lastName].filter(Boolean).join(" ");
      p.email = val("email"); p.phone = val("phone");
    }
  },
  {
    id: "address",
    title: "Where you're based",
    subtitle: "Used to fill the address fields on applications.",
    render: (p) => textField("addressLine", "Street address (optional)", p.addressLine) +
                   row2(textField("city", "City", p.city), textField("state", "State / Province", p.state)) +
                   row2(textField("country", "Country", p.country, "United States"), textField("zip", "Zip / Postal code", p.zip)),
    save: (p) => {
      p.addressLine = val("addressLine"); p.city = val("city"); p.state = val("state");
      p.country = val("country"); p.zip = val("zip");
    }
  },
  {
    id: "online",
    title: "Online presence",
    subtitle: "Most applications ask for these. Paste the full URLs.",
    render: (p) => textField("linkedin", "LinkedIn URL", p.linkedin, "https://linkedin.com/in/...", "url") +
                   textField("portfolio", "Portfolio or GitHub URL", p.portfolio, "https://github.com/...", "url"),
    save: (p) => { p.linkedin = val("linkedin"); p.portfolio = val("portfolio"); }
  },
  {
    id: "current",
    title: "Your current role",
    subtitle: "What's on your resume now (or most recent).",
    render: (p) => textField("currentTitle", "Job title", p.currentTitle) +
                   textField("currentCompany", "Company", p.currentCompany) +
                   textField("yearsExperience", "Total years of professional experience", p.yearsExperience, "e.g. 7", "number"),
    save: (p) => {
      p.currentTitle = val("currentTitle");
      p.currentCompany = val("currentCompany");
      p.yearsExperience = val("yearsExperience");
    }
  },
  {
    id: "experienceTags",
    title: "Industries and specific experience",
    subtitle: "When an application asks 'Do you have experience in oil & gas?' or 'Are you familiar with Salesforce?', JetFill checks this list first and answers instantly. Be honest  only list what you've actually worked in. AI is the fallback when nothing here matches.",
    render: (p) => `<div class="field"><label for="experienceTags">Industries / sectors / specific tools you've worked in</label>
      <textarea id="experienceTags" rows="4" placeholder="Sales, Insurance, B2B, Tire sealant, Fleet management, Oil & Gas, Salesforce, Excel">${esc(p.experienceTags || "")}</textarea>
      <span class="hint">Comma-separated. Mix industries (Sales, Healthcare), tools (Salesforce, Excel), and specific specialties (Fleet management, B2B). Aim for 820 tags that reflect your real background.</span></div>`,
    save: (p) => { p.experienceTags = val("experienceTags"); }
  },
  {
    id: "comp",
    title: "Compensation",
    subtitle: "Skip what you don't want to share. Many forms make these required, so a number here helps autofill  even an approximate one.",
    render: (p) => row2(textField("currentSalary", "Current salary (annual)", p.currentSalary, "Skippable"),
                        textField("salary", "Expected salary (annual)", p.salary, "e.g. 120000")) +
                   textField("currency", "Currency", p.currency || "USD"),
    save: (p) => { p.currentSalary = val("currentSalary"); p.salary = val("salary"); p.currency = val("currency"); }
  },
  {
    id: "auth",
    title: "Work authorization",
    subtitle: "These are usually knockout questions on US applications. Answer truthfully  wrong answers here get you auto-rejected.",
    render: (p) => choiceField("workAuth", "Authorized to work in the United States without sponsorship?", ["Yes", "No"], p.workAuth) +
                   choiceField("sponsorship", "Will you now or in the future require visa sponsorship (e.g. H-1B)?", ["Yes", "No"], p.sponsorship) +
                   choiceField("sanctioned", "Are you a citizen or resident of Cuba, Iran, North Korea, Syria, or the Crimea region?", ["Yes", "No"], p.sanctioned),
    save: (p) => { p.workAuth = val("workAuth"); p.sponsorship = val("sponsorship"); p.sanctioned = val("sanctioned"); }
  },
  {
    id: "screening",
    title: "Common screening questions",
    subtitle: "LinkedIn and Indeed lean on these heavily. Answer honestly  these are reused on every application.",
    render: (p) => choiceField("backgroundCheck", "Consent to a background check if offered the role?", ["Yes", "No"], p.backgroundCheck) +
                   choiceField("drugTest", "Consent to a pre-employment drug test if required?", ["Yes", "No"], p.drugTest) +
                   choiceField("driverLicense", "Do you have a valid driver's license?", ["Yes", "No"], p.driverLicense),
    save: (p) => { p.backgroundCheck = val("backgroundCheck"); p.drugTest = val("drugTest"); p.driverLicense = val("driverLicense"); }
  },
  {
    id: "education",
    title: "Education",
    subtitle: "Add all your degrees  use the + button to add more.",
    render: (p) => choiceField("highestDegree", "Highest degree completed", DEGREE_OPTS, p.highestDegree) +
                   row2(textField("school", "School name", p.school), textField("fieldOfStudy", "Field of study", p.fieldOfStudy)) +
                   textField("gradYear", "Graduation year", p.gradYear, "2018", "number"),
    save: (p) => { p.highestDegree = val("highestDegree"); p.school = val("school"); p.fieldOfStudy = val("fieldOfStudy"); p.gradYear = val("gradYear"); }
  },
  {
    id: "selfid",
    title: "Voluntary self-identification",
    subtitle: "These are voluntary EEO questions US employers must offer. Every one has a 'prefer not to answer' option  that's a fine choice.",
    render: (p) => choiceField("gender", "Gender", GENDER_OPTS, p.gender) +
                   choiceField("race", "Race / Ethnicity", RACE_OPTS, p.race, true) +
                   choiceField("veteran", "Veteran status", VETERAN_OPTS, p.veteran, true) +
                   choiceField("disability", "Disability status", DISABILITY_OPTS, p.disability, true),
    save: (p) => { p.gender = val("gender"); p.race = val("race"); p.veteran = val("veteran"); p.disability = val("disability"); }
  },
  {
    id: "prefs",
    title: "Job preferences",
    subtitle: "How you'd like to work and what you're open to.",
    render: (p) => choiceField("relocate", "Willing to relocate?", RELOCATE_OPTS, p.relocate) +
                   choiceField("remotePref", "Work location preference", REMOTE_OPTS, p.remotePref) +
                   choiceField("travel", "Willing to travel for the role?", TRAVEL_OPTS, p.travel) +
                   textField("noticePeriod", "Earliest start / notice period", p.noticePeriod, "e.g. 2 weeks notice, or June 1"),
    save: (p) => {
      p.relocate = val("relocate"); p.remotePref = val("remotePref");
      p.travel = val("travel"); p.noticePeriod = val("noticePeriod");
    }
  },
  {
    id: "referral",
    title: "How you usually hear about jobs",
    subtitle: "Used to default 'How did you hear about us?' answers. Employee referral ranks highest with most ATS  if you ever apply through someone, change this temporarily and add their name.",
    render: (p) => choiceField("referral", "Default referral source", REFERRAL_OPTS, p.referral, true) +
                   textField("referrerName", "Referrer's name (if applicable)", p.referrerName, "Leave blank if no specific person"),
    save: (p) => { p.referral = val("referral"); p.referrerName = val("referrerName"); }
  },
  {
    id: "coverletter",
    title: "Cover letter template",
    subtitle: "Most applications ask for one. Paste a base cover letter here  when Tailor mode is on in the popup, JetFill rewrites it per job (mirroring the JD language, keeping your real facts). Leave blank and the AI writes one from scratch each time using your resume.",
    render: (p) => choiceField("coverLetterTone", "Preferred tone", ["Professional", "Warm & personable", "Confident & direct", "Concise"], p.coverLetterTone) +
                   `<div class="field"><label for="coverLetter">Base cover letter (optional)</label>
                    <textarea id="coverLetter" placeholder="Dear hiring team,&#10;&#10;Three years building..." rows="6">${esc(p.coverLetter || "")}</textarea>
                    <span class="hint">Keep it generic  leave the company name out, or use {{company}} as a placeholder. Tailor mode replaces details per job.</span></div>`,
    save: (p) => {
      p.coverLetterTone = val("coverLetterTone");
      p.coverLetter = val("coverLetter");
    }
  },
  {
    id: "saved",
    title: "Saved answers (optional)",
    subtitle: "Common questions you've answered before. JetFill will reuse these on new applications when the question matches. You can keep this empty  the AI backend will write tailored answers for any question it doesn't recognize.",
    render: (p) => savedAnswersUI(p),
    save: (p) => { /* saved answers are managed in the UI directly */ }
  },
  {
    id: "done",
    render: (p) => summaryView(p),
    save: () => {}
  }
];

// ---- DOM helpers ----------------------------------------------------------

function textField(id, label, value, placeholder, type) {
  return `<div class="field">
    <label for="${id}">${label}</label>
    <input id="${id}" type="${type || "text"}" value="${esc(value || "")}" placeholder="${esc(placeholder || "")}" />
  </div>`;
}

function choiceField(id, label, options, currentValue, singleCol) {
  const choices = options.map((opt) => `
    <div class="choice ${currentValue === opt ? "selected" : ""}" data-group="${id}" data-value="${esc(opt)}">${esc(opt)}</div>
  `).join("");
  return `<div class="field">
    <label>${label}</label>
    <input type="hidden" id="${id}" value="${esc(currentValue || "")}" />
    <div class="choices ${singleCol ? "single-col" : ""}">${choices}</div>
  </div>`;
}

function row2(a, b) { return `<div class="row-2">${a}${b}</div>`; }

function intro(big, lede, glyph) {
  return `<div class="intro-card"><div class="big">${glyph || ""}</div><div class="step-title" style="text-align:center">${esc(big)}</div><div class="lede">${esc(lede)}</div></div>`;
}

function summaryView(p) {
  const rows = [
    ["Name", `${p.firstName || ""} ${p.lastName || ""}`.trim()],
    ["Email", p.email],
    ["Phone", p.phone],
    ["City", [p.city, p.state, p.country].filter(Boolean).join(", ")],
    ["LinkedIn", p.linkedin],
    ["Portfolio / GitHub", p.portfolio],
    ["Current role", [p.currentTitle, p.currentCompany].filter(Boolean).join(" @ ")],
    ["Expected salary", [p.salary, p.currency].filter(Boolean).join(" ")],
    ["Work authorization", p.workAuth],
    ["Needs sponsorship", p.sponsorship],
    ["Degree", [p.highestDegree, p.fieldOfStudy, p.school].filter(Boolean).join("  ")],
    ["Gender", p.gender],
    ["Race", p.race],
    ["Veteran", p.veteran],
    ["Disability", p.disability],
    ["Relocate", p.relocate],
    ["Remote preference", p.remotePref],
    ["Referral source", p.referral]
  ];
  const html = rows.map(([k, v]) => `<div class="summary-row"><span class="k">${esc(k)}</span><span class="v ${v ? "" : "empty"}">${esc(v || "")}</span></div>`).join("");
  return `<div class="step-title">Profile complete</div>
    <div class="step-subtitle">Here's what's saved. You can edit any of these later on the profile page. Hit "Save profile" to finish.</div>
    <div class="summary-list">${html}</div>`;
}

function savedAnswersUI(p) {
  const list = (p.savedAnswers || []).map((qa, i) => `
    <li class="sa-item" data-i="${i}">
      <div class="sa-q">${esc(qa.question)}</div>
      <div class="sa-a">${esc(qa.answer)}</div>
      <button type="button" class="sa-del" data-i="${i}" title="Remove">&times;</button>
    </li>
  `).join("");
  return `<ul id="saList" class="sa-list">${list}</ul>
    <button id="saAddBtn" type="button" class="sa-add-btn">+ Add a saved answer</button>
    <button id="saStarterBtn" type="button" class="sa-add-btn" style="margin-top:8px;opacity:0.7;">+ Load 10 common screening questions</button>
    <p class="hint" style="margin-top:6px;">Adds questions almost every application asks. Fill in your answers once, JetFill reuses them automatically.</p>
    <div class="field" style="margin-top:14px">
      <label>Question</label>
      <input id="saQ" type="text" placeholder="e.g. Why do you want to work here?" />
    </div>
    <div class="field">
      <label>Your answer</label>
      <textarea id="saA" placeholder="The answer you'd reuse for this kind of question"></textarea>
    </div>`;
}

function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;" }[c])); }
function val(id) { const el = document.getElementById(id); return el ? el.value : ""; }

// ---- Wizard state ---------------------------------------------------------

let profile = {};
let idx = 0;

document.addEventListener("DOMContentLoaded", async () => {
  profile = await JetFillStore.getProfile();
  if (!Array.isArray(profile.savedAnswers)) profile.savedAnswers = [];
  document.getElementById("btnBack").addEventListener("click", goBack);
  document.getElementById("btnSkip").addEventListener("click", () => advance(true));
  document.getElementById("btnNext").addEventListener("click", () => advance(false));
  render();
});

function render() {
  const step = STEPS[idx];
  const main = document.getElementById("stepContainer");
  if (step.title) {
    main.innerHTML = `<div class="step-title">${esc(step.title)}</div>
      <div class="step-subtitle">${esc(step.subtitle || "")}</div>
      <div>${step.render(profile)}</div>`;
  } else {
    main.innerHTML = step.render(profile);
  }
  // Wire up choice clicks
  main.querySelectorAll(".choice").forEach((c) => {
    c.addEventListener("click", () => {
      const group = c.dataset.group;
      main.querySelectorAll(`.choice[data-group="${group}"]`).forEach((x) => x.classList.remove("selected"));
      c.classList.add("selected");
      const hidden = document.getElementById(group);
      if (hidden) hidden.value = c.dataset.value;
    });
  });
  // Wire saved-answers controls if present
  if (step.id === "saved") wireSavedAnswers();

  // Footer state
  document.getElementById("btnBack").disabled = idx === 0;
  document.getElementById("btnSkip").style.display = (idx === 0 || idx === STEPS.length - 1) ? "none" : "";
  document.getElementById("btnNext").textContent = idx === STEPS.length - 1 ? "Save profile " : (idx === 0 ? "Let's go " : "Next ");

  // Progress
  const pct = Math.round((idx / (STEPS.length - 1)) * 100);
  document.getElementById("progressFill").style.width = pct + "%";
  document.getElementById("progressLabel").textContent = `Step ${idx + 1} of ${STEPS.length}`;
}

function advance(skip) {
  const step = STEPS[idx];
  if (!skip && step.save) {
    try { step.save(profile); } catch (e) { console.warn("step save failed", e); }
  }
  if (idx === STEPS.length - 1) return finish();
  idx++;
  render();
}

function goBack() {
  if (idx === 0) return;
  idx--;
  render();
}

async function finish() {
  await JetFillStore.saveProfile(profile);
  // Tiny confirmation, then close the tab if we can, or redirect to onboarding.
  const main = document.getElementById("stepContainer");
  main.innerHTML = intro("Profile saved.", "JetFill will use these answers across every application from now on. You can edit anything on the profile page.", "");
  const footer = document.querySelector(".wiz-footer");
  footer.innerHTML = `<div class="wiz-footer-spacer"></div>
    <button id="btnClose" class="primary">Close & go to profile</button>`;
  document.getElementById("btnClose").addEventListener("click", () => {
    location.href = "../onboarding/onboarding.html";
  });
}

// Saved-answers controls
function wireSavedAnswers() {
  const list = document.getElementById("saList");
  list.querySelectorAll(".sa-del").forEach((btn) => {
    btn.addEventListener("click", () => {
      profile.savedAnswers.splice(parseInt(btn.dataset.i, 10), 1);
      render();
    });
  });
  const starterBtn = document.getElementById("saStarterBtn");
  if (starterBtn) starterBtn.addEventListener("click", () => {
    const STARTER = [
      { question: "Are you legally authorized to work in the United States?", answer: "" },
      { question: "Will you now or in the future require sponsorship for employment visa status?", answer: "" },
      { question: "Why do you want to work at this company?", answer: "" },
      { question: "Tell us about yourself.", answer: "" },
      { question: "What are your salary expectations?", answer: "" },
      { question: "Are you willing to relocate?", answer: "" },
      { question: "Are you willing to travel for this role?", answer: "" },
      { question: "How did you hear about this position?", answer: "" },
      { question: "What is your highest level of education?", answer: "" },
      { question: "Do you have experience managing or leading a team?", answer: "" },
    ];
    const existing = (profile.savedAnswers || []).map(a => a.question.toLowerCase());
    let added = 0;
    STARTER.forEach(qa => {
      if (!existing.includes(qa.question.toLowerCase())) {
        profile.savedAnswers.push(qa);
        added++;
      }
    });
    renderStep(currentStep);
    if (added === 0) alert("All 10 questions are already in your list.");
  });

  document.getElementById("saAddBtn").addEventListener("click", () => {
    const q = document.getElementById("saQ").value.trim();
    const a = document.getElementById("saA").value.trim();
    if (!q || !a) return;
    profile.savedAnswers.push({ question: q, answer: a });
    render();
  });
}

/* JetFill — fieldMatcher.js
 * Maps arbitrary form fields to known resume categories using a weighted
 * scoring system. This is the part that makes autofill survive the fact that
 * every ATS (Workday, Greenhouse, Lever, iCIMS, Taleo, Ashby...) names and
 * structures its inputs differently.
 *
 * Strategy: for each field we gather every text signal we can (label,
 * placeholder, name, id, aria-label, autocomplete, surrounding text), then
 * score it against each known category's keyword set. Highest score wins,
 * provided it clears a confidence floor.
 */

(function (global) {
  "use strict";

  // ---- Category definitions ---------------------------------------------
  // `kw`      : keyword fragments matched against the field's combined text.
  // `auto`    : HTML autocomplete tokens that are a strong direct signal.
  // `weight`  : multiplier — bumps high-value, low-ambiguity fields.
  // `negative`: fragments that, if present, should suppress this category
  //             (e.g. "company name" should NOT match the person's name).
  const CATEGORIES = [
    { key: "firstName",   kw: ["first name", "firstname", "given name", "fname"], auto: ["given-name"], negative: ["company", "employer", "reference", "emergency"] },
    { key: "lastName",    kw: ["last name", "lastname", "surname", "family name", "lname"], auto: ["family-name"], negative: ["company", "employer", "reference", "emergency"] },
    { key: "fullName",    kw: ["full name", "your name", "legal name", "name on resume"], auto: ["name"], negative: ["company", "employer", "user name", "username", "reference"] },
    { key: "email",       kw: ["email", "e-mail"], auto: ["email"], weight: 1.2, negative: ["confirm", "verify"] },
    { key: "phone",       kw: ["phone", "mobile", "telephone", "cell", "contact number"], auto: ["tel"], weight: 1.1 },
    { key: "linkedin",    kw: ["linkedin"], auto: [], weight: 1.3 },
    { key: "github",      kw: ["github", "git hub"], auto: [], weight: 1.3 },
    { key: "portfolio",   kw: ["portfolio", "website", "personal site", "url", "web page"], auto: ["url"] },
    { key: "addressLine", kw: ["address", "street"], auto: ["street-address", "address-line1"], negative: ["email", "ip"] },
    { key: "city",        kw: ["city", "town"], auto: ["address-level2"] },
    { key: "state",       kw: ["state", "province", "region"], auto: ["address-level1"], negative: ["email", "citizen", "countries", "ukraine"] },
    { key: "zip",         kw: ["zip", "postal", "post code"], auto: ["postal-code"] },
    { key: "country",     kw: ["country"], auto: ["country", "country-name"] },
    { key: "currentTitle",kw: ["current title", "job title", "current position", "your title", "current role"], auto: ["organization-title"], negative: ["desired"] },
    { key: "currentCompany", kw: ["current company", "current employer", "present employer"], auto: ["organization"], negative: ["desired", "previous"] },
    { key: "salary",      kw: ["salary", "compensation", "expected pay", "desired pay", "pay expectation"], auto: [] },
    { key: "coverLetter", kw: ["cover letter", "letter of motivation", "motivation letter", "why do you want", "why are you interested", "why this role", "why this company", "why you", "tell us about yourself", "in your own words", "personal statement", "introduction", "additional information", "anything else", "anything we should know", "message to", "motivation", "what excites you", "what interests you", "share your story"], auto: [], weight: 1.1 },
    { key: "summary",     kw: ["summary", "professional summary", "about you", "bio", "introduce yourself"], auto: [] },
    { key: "workAuth",    kw: ["authorized to work", "work authorization", "legally authorized", "right to work", "eligible to work"], auto: [] },
    { key: "sponsorship", kw: ["sponsorship", "require sponsorship", "visa sponsor", "need sponsorship"], auto: [] },
    { key: "veteran",     kw: ["veteran", "protected veteran", "military"], auto: [] },
    { key: "disability",  kw: ["disability", "disabled"], auto: [] },
    { key: "gender",      kw: ["gender", "sex"], auto: ["sex"] },
    { key: "race",        kw: ["race", "ethnicity", "ethnic"], auto: [] },
    { key: "noticePeriod",kw: ["notice period", "when can you start", "availability", "start date"], auto: [] },
    { key: "relocate",    kw: ["relocate", "willing to relocate", "open to relocation"], auto: [] },
    { key: "referral",    kw: ["how did you hear", "referral", "referred by", "source"], auto: [] },
    { key: "backgroundCheck", kw: ["background check", "consent to background", "undergo a background", "willing to undergo background"], auto: [] },
    { key: "drugTest",    kw: ["drug test", "drug screen", "drug screening", "pre-employment drug"], auto: [] },
    { key: "driverLicense", kw: ["driver's license", "drivers license", "driving license", "valid driver", "valid license"], auto: [] },
    { key: "yearsExperience", kw: ["years of experience", "total years of experience", "total professional experience", "years of professional experience"], auto: [] }
  ];

  // Spanish synonyms merged into the categories above so the matcher works on
  // Argentine / Latin American / Spanish forms, not just English ones.
  const SPANISH = {
    firstName: ["nombre", "nombres", "primer nombre"],
    lastName: ["apellido", "apellidos"],
    fullName: ["nombre completo"],
    email: ["correo", "correo electronico", "e mail"],
    phone: ["telefono", "teléfono", "celular", "movil", "móvil", "numero de contacto"],
    addressLine: ["direccion", "dirección", "calle", "domicilio"],
    city: ["ciudad", "localidad"],
    state: ["provincia", "estado", "region", "región"],
    zip: ["codigo postal", "código postal", "cp"],
    country: ["pais", "país"],
    currentTitle: ["puesto", "cargo", "puesto actual", "titulo", "título"],
    currentCompany: ["empresa", "empresa actual", "empleador", "compania", "compañia"],
    salary: ["salario", "sueldo", "pretension salarial", "pretensión salarial", "remuneracion", "remuneración"],
    coverLetter: ["carta de presentacion", "carta de presentación", "por que quieres", "por qué quieres", "cuentanos sobre ti", "cuéntanos sobre ti", "informacion adicional", "información adicional"],
    summary: ["resumen", "resumen profesional", "acerca de ti", "sobre ti"],
    workAuth: ["autorizado para trabajar", "autorizacion para trabajar", "autorización para trabajar"],
    sponsorship: ["patrocinio", "requiere visa", "visado"],
    noticePeriod: ["disponibilidad", "cuando puedes empezar", "cuándo puedes empezar", "fecha de inicio"],
    relocate: ["reubicarse", "dispuesto a mudarse", "mudanza"],
    referral: ["como se entero", "cómo se enteró", "como nos conociste", "cómo nos conociste", "referencia"]
  };
  for (const cat of CATEGORIES) {
    if (SPANISH[cat.key]) cat.kw = cat.kw.concat(SPANISH[cat.key]);
  }

  const FIELD_FLOOR = 2; // minimum score to accept a match

  // ---- Signal extraction -------------------------------------------------

  function normalize(str) {
    return (str || "")
      .toLowerCase()
      .replace(/[_\-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Find the human-readable label associated with a field, trying the many
  // ways forms wire labels to inputs.
  function findLabelText(el) {
    const parts = [];

    // 1. <label for="id">
    if (el.id) {
      const explicit = document.querySelector(`label[for="${cssEscape(el.id)}"]`);
      if (explicit) parts.push(explicit.textContent);
    }

    // 2. aria-labelledby
    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      labelledBy.split(/\s+/).forEach((id) => {
        const node = document.getElementById(id);
        if (node) parts.push(node.textContent);
      });
    }

    // 3. Wrapping <label>
    const wrapping = el.closest("label");
    if (wrapping) parts.push(wrapping.textContent);

    // 4. Common ATS wrapper patterns — climb up to a few ancestors and grab
    //    the first label-ish text node we find.
    let node = el.parentElement;
    let hops = 0;
    while (node && hops < 4) {
      const lbl = node.querySelector(":scope > label, :scope > .label, :scope > legend, :scope > [class*='label']");
      if (lbl && !lbl.contains(el)) {
        parts.push(lbl.textContent);
        break;
      }
      node = node.parentElement;
      hops++;
    }

    return parts.join(" ");
  }

  // CSS.escape isn't available in every context; small fallback.
  function cssEscape(value) {
    if (global.CSS && typeof global.CSS.escape === "function") return global.CSS.escape(value);
    return value.replace(/([^a-zA-Z0-9_-])/g, "\\$1");
  }

  // For radio/checkbox inputs, the meaningful text is the GROUP QUESTION above
  // the options ("Are you legally authorized to work…?"), not the option's own
  // label ("Yes"/"No"). Find that question text by climbing to the group
  // container and reading the lead text before the options.
  function findGroupQuestion(el) {
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (el.tagName.toLowerCase() !== "input" || (type !== "radio" && type !== "checkbox")) {
      return "";
    }
    const fs = el.closest("fieldset");
    if (fs) {
      const lg = fs.querySelector("legend");
      if (lg && lg.textContent.trim().length >= 8) return lg.textContent;
    }
    let node = el.parentElement;
    for (let i = 0; i < 6 && node; i++) {
      const text = (node.innerText || node.textContent || "").replace(/\s+/g, " ").trim();
      if (text.length >= 15) {
        const q = leadQuestion(node);
        if (q) return q;
      }
      node = node.parentElement;
    }
    return "";
  }

  // The text inside a container that precedes the first input — i.e. the
  // question, stripped of the option labels.
  function leadQuestion(container) {
    let q = "";
    for (const child of container.childNodes) {
      if (child.nodeType === 3) {
        q += " " + child.textContent;
      } else if (child.nodeType === 1) {
        const tag = child.tagName;
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") break;
        if (child.querySelector && child.querySelector("input, select, textarea")) break;
        q += " " + (child.textContent || "");
      }
    }
    q = q.replace(/\s+/g, " ").trim();
    return q.length >= 8 ? q : "";
  }

  function gatherSignals(el) {
    const parts = [
      el.getAttribute("name"),
      el.getAttribute("id"),
      el.getAttribute("placeholder"),
      el.getAttribute("aria-label"),
      el.getAttribute("data-qa"),
      el.getAttribute("data-testid"),
      findLabelText(el)
    ];
    const groupQ = findGroupQuestion(el);
    if (groupQ) parts.push(groupQ);
    return normalize(parts.filter(Boolean).join(" "));
  }

  // ---- Scoring -----------------------------------------------------------

  function scoreCategory(signals, autocomplete, category) {
    let score = 0;

    // Negative guards — bail entirely if a disqualifier is present.
    if (category.negative) {
      for (const bad of category.negative) {
        if (signals.includes(bad)) return 0;
      }
    }

    // Autocomplete is a strong, intentional signal.
    if (category.auto && autocomplete) {
      for (const token of category.auto) {
        if (autocomplete.includes(token)) score += 4;
      }
    }

    // Keyword fragments. Longer, more specific phrases score higher.
    for (const phrase of category.kw) {
      if (signals.includes(phrase)) {
        score += phrase.includes(" ") ? 3 : 2;
      }
    }

    return score * (category.weight || 1);
  }

  // Returns { key, confidence } or null.
  function classify(el) {
    const signals = gatherSignals(el);
    if (!signals) return null;
    const autocomplete = normalize(el.getAttribute("autocomplete"));

    let best = null;
    let bestScore = 0;

    for (const category of CATEGORIES) {
      const s = scoreCategory(signals, autocomplete, category);
      if (s > bestScore) {
        bestScore = s;
        best = category.key;
      }
    }

    if (!best || bestScore < FIELD_FLOOR) return null;
    return { key: best, confidence: Math.min(1, bestScore / 6) };
  }

  // ---- Field discovery ---------------------------------------------------

  function isFillable(el) {
    if (!el || el.disabled || el.readOnly) return false;
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (["hidden", "submit", "button", "reset", "image", "file"].includes(type)) return false;
    const style = global.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden") return false;

    // Radio/checkbox inputs are very often visually hidden (0×0, opacity:0,
    // clipped) behind a styled fake control. Don't reject them for size — judge
    // by whether the styled control (label / wrapper) is actually on the page.
    if (type === "radio" || type === "checkbox") {
      const proxy = el.closest("label") || el.parentElement || el;
      const pr = proxy.getBoundingClientRect();
      return pr.width > 0 || pr.height > 0 || el.offsetParent !== null;
    }

    // Everything else must have a visible box.
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    return true;
  }

  // Scans the document and returns an array of { el, key, confidence, kind }.
  function scanPage(root) {
    const scope = root || document;
    const elements = scope.querySelectorAll("input, textarea, select");
    const results = [];
    const seenRadioGroups = new Set();
    elements.forEach((el) => {
      if (!isFillable(el)) return;
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute("type") || "text").toLowerCase();
      // A radio group is filled as a whole (by name), so only consider it once.
      if (type === "radio") {
        const name = el.getAttribute("name");
        if (name) {
          if (seenRadioGroups.has(name)) return;
          seenRadioGroups.add(name);
        }
      }
      const match = classify(el);
      if (!match) return;
      const kind = tag === "select" ? "select" : tag === "textarea" ? "textarea" : type;
      results.push({ el, key: match.key, confidence: match.confidence, kind });
    });
    return results;
  }

  global.JetFillMatcher = { scanPage, classify, CATEGORIES, findGroupQuestion };
})(typeof window !== "undefined" ? window : globalThis);

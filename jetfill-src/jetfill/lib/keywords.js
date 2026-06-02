/* JetFill — keywords.js
 * Local keyword-gap analysis: which meaningful terms in the job listing are
 * missing from the resume. Runs fully offline. The backend can do a smarter
 * AI version, but this gives an instant, useful baseline.
 */

(function (global) {
  "use strict";

  // Common words to ignore so the gap list is signal, not noise.
  const STOP = new Set(
    ("a an the and or but if then else for to of in on at by with from as is are be been being this that these those we you they our your their will would can could should may might must have has had do does did not no yes job role position company team work experience years year ability strong excellent good great responsibilities requirements preferred plus etc into out over under more most other across including include includes per via using used use also who what when where which while about above below than them they i it its his her your you'll we're you're who's seek seeking looking candidate candidates ideal join growing opportunity opportunities help build building make making").split(
      /\s+/
    )
  );

  // Multi-word skills/phrases worth catching as units.
  const PHRASES = [
    "machine learning", "data analysis", "project management", "customer service",
    "user experience", "product management", "business development", "social media",
    "supply chain", "quality assurance", "continuous integration", "version control",
    "agile", "scrum", "rest api", "ci/cd", "unit testing", "data structures"
  ];

  function tokenize(text) {
    return (text || "")
      .toLowerCase()
      .replace(/[^a-z0-9+#./ ]+/g, " ")
      .split(/\s+/)
      .filter(Boolean);
  }

  function termSet(text) {
    const set = new Set(tokenize(text).map((t) => t.replace(/[.]+$/, "")));
    return set;
  }

  // Returns { missing: [{term, count}], present: [...], score }.
  function analyze(jobListing, resumeText) {
    const resumeTerms = termSet(resumeText);
    const resumeLower = (resumeText || "").toLowerCase();
    const counts = new Map();

    // Single-word candidates: alphabetic-ish, length >= 3, not stopwords.
    for (const tok of tokenize(jobListing)) {
      const t = tok.replace(/[.]+$/, "");
      if (t.length < 3 || STOP.has(t) || /^\d+$/.test(t)) continue;
      counts.set(t, (counts.get(t) || 0) + 1);
    }

    // Phrase candidates.
    const jobLower = (jobListing || "").toLowerCase();
    for (const ph of PHRASES) {
      if (jobLower.includes(ph)) counts.set(ph, (counts.get(ph) || 0) + 2);
    }

    const ranked = [...counts.entries()]
      .map(([term, count]) => ({ term, count }))
      .sort((a, b) => b.count - a.count);

    const missing = [];
    const present = [];
    for (const item of ranked) {
      const inResume = item.term.includes(" ")
        ? resumeLower.includes(item.term)
        : resumeTerms.has(item.term);
      (inResume ? present : missing).push(item);
    }

    const top = ranked.slice(0, 30);
    const matched = top.filter((t) =>
      t.term.includes(" ") ? resumeLower.includes(t.term) : resumeTerms.has(t.term)
    ).length;
    const score = top.length ? Math.round((matched / top.length) * 100) : 0;

    return { missing: missing.slice(0, 20), present: present.slice(0, 20), score };
  }

  global.JetFillKeywords = { analyze };
})(typeof window !== "undefined" ? window : globalThis);

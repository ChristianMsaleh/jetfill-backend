import io
p = 'server.js'
t = io.open(p, encoding='utf-8').read()

ia = 'import { parseResume } from "./parse.js";'
if 'from "./analyze.js"' in t:
    print("import already present")
elif ia in t:
    t = t.replace(ia, ia + '\nimport { analyze } from "./analyze.js";')
    print("import added OK")
else:
    print("WARN: import anchor not found")

if 'app.post("/analyze"' in t:
    print("/analyze already present")
elif 'app.post("/parse"' in t:
    idx = t.index('app.post("/parse"')
    end = t.index("});", idx) + 3
    route = '''

app.post("/analyze", aiLimiter, requireToken, async (req, res) => {
  const { resumeText, jobDescription = "", company = "" } = req.body || {};
  if (!resumeText || !resumeText.trim()) {
    return res.status(400).json({ error: "resumeText is required" });
  }
  try {
    const analysis = await analyze({
      resumeText: clamp(resumeText, 12000),
      jobDescription: clamp(jobDescription, 12000),
      company: clamp(company, 200)
    });
    res.json({ analysis });
  } catch (err) {
    console.error("analyze failed:", err.message || err);
    res.status(502).json({ error: "analyze_failed" });
  }
});'''
    t = t[:end] + route + t[end:]
    print("/analyze route added OK")
else:
    print("WARN: /parse anchor not found")

io.open(p, 'w', encoding='utf-8').write(t)
print("done")

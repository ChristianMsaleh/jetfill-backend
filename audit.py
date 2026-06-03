import os, subprocess, re, json
ROOT='jetfill-src/jetfill'
js,html,css,jsn=[],[],[],[]
for r,d,fs in os.walk(ROOT):
    if 'vendor' in r: continue
    for f in fs:
        p=os.path.join(r,f)
        if f.endswith('.js'): js.append(p)
        elif f.endswith('.html'): html.append(p)
        elif f.endswith('.css'): css.append(p)
        elif f.endswith('.json'): jsn.append(p)
print("\n[1] ENCODING (Chrome needs UTF-8)")
eb=0
for p in js+html+css+jsn:
    try: open(p,'rb').read().decode('utf-8')
    except Exception as e: eb+=1; print("  BAD:",p)
if not eb: print("  all UTF-8 OK")
print("\n[2] JS SYNTAX")
sb=0
for p in js:
    r=subprocess.run(['node','--check',p],capture_output=True,text=True)
    if r.returncode!=0:
        sb+=1; print("  BROKEN:",p); print("   ",r.stderr.strip().split(chr(10))[0])
if not sb: print("  all JS valid OK")
print("\n[3] DUPLICATE FUNCTIONS")
df=False
for p in js:
    t=open(p,encoding='utf-8',errors='ignore').read()
    s={}
    for fn in re.findall(r'function\s+(\w+)\s*\(',t): s[fn]=s.get(fn,0)+1
    dd={k:v for k,v in s.items() if v>1}
    if dd: df=True; print("  ",p,dd)
if not df: print("  none OK")
print("\n[4] MANIFEST")
for p in jsn:
    if 'manifest' in p:
        try:
            m=json.load(open(p,encoding='utf-8'))
            print("  valid. content js:",m.get('content_scripts',[{}])[0].get('js'))
        except Exception as e: print("  BROKEN:",e)
print("\nDONE")

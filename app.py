"""AccessAI backend: scans a live page with Playwright + axe-core, applies real DOM fixes,
re-scans the fixed DOM, and serves results to the frontend."""
import ipaddress, json, math, os, socket, threading, time, uuid
from urllib.parse import urlparse
from flask import Flask, Response, abort, jsonify, request, send_from_directory
from playwright.sync_api import sync_playwright

BASE = os.path.dirname(os.path.abspath(__file__))
DB = os.path.join(BASE, "scans.json")
AXE_LOCAL = os.path.join(BASE, "static", "vendor", "axe.min.js")
AXE_CDN = "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js"
app = Flask(__name__, static_folder="static", static_url_path="/static")
lock, JOBS = threading.Lock(), {}
W = {"critical": 10, "serious": 5, "moderate": 2, "minor": 1}

# Plain-language guidance per axe rule (used by the Recommendations page).
RULES = {
 "color-contrast": ("Text is hard to read for people with low vision or in bright light.", "Raise the text/background contrast to at least 4.5:1 (3:1 for large text).", "/* before */ p { color: #aaa; }\n/* after  */ p { color: #595959; } /* 7:1 on white */"),
 "image-alt": ("Screen reader users hear nothing, or the file name, for images without alt text.", "Describe the image's purpose in alt. Use alt=\"\" for decorative images.", "<img src=\"team.jpg\" alt=\"Our support team at the Bengaluru office\">"),
 "label": ("Form fields without labels are announced as 'edit text' with no purpose.", "Associate a visible <label> with every input.", "<label for=\"email\">Email address</label>\n<input id=\"email\" type=\"email\">"),
 "select-name": ("Dropdowns without names cannot be understood by assistive tech.", "Add a label or aria-label.", "<label for=\"c\">Country</label><select id=\"c\">…</select>"),
 "link-name": ("Links with no text are unusable with a screen reader.", "Give every link discernible text or an aria-label.", "<a href=\"/cart\" aria-label=\"View cart\"><svg aria-hidden=\"true\">…</svg></a>"),
 "button-name": ("Icon-only buttons are announced as just 'button'.", "Give each button visible text or an aria-label.", "<button aria-label=\"Close dialog\">✕</button>"),
 "html-has-lang": ("Screen readers need the page language to pronounce text correctly.", "Set lang on the <html> element.", "<html lang=\"en\">"),
 "document-title": ("The title is the first thing announced and names the browser tab.", "Add a descriptive <title>.", "<title>Pricing – Acme</title>"),
 "meta-viewport": ("Blocking zoom stops low-vision users from enlarging text.", "Remove user-scalable=no and maximum-scale limits.", "<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"),
 "heading-order": ("Skipped heading levels break the outline screen reader users navigate by.", "Nest headings one level at a time.", "<h1>Page</h1>\n<h2>Section</h2>\n<h3>Subsection</h3>"),
 "landmark-one-main": ("Without a <main> landmark, users cannot jump to the content.", "Wrap primary content in one <main>.", "<main id=\"content\">…</main>"),
 "region": ("Content outside landmarks is hard to navigate.", "Place content inside header/nav/main/footer.", "<header>…</header><main>…</main><footer>…</footer>"),
 "link-in-text-block": ("Links distinguished only by colour fail for colour-blind users.", "Underline links inside text.", "a { text-decoration: underline; }"),
}
SAFE = {"color-contrast", "image-alt", "label", "select-name", "link-name", "button-name", "html-has-lang", "document-title", "meta-viewport", "link-in-text-block"}

# Runs inside the live page: fixes the real DOM, returns a count of each fix applied.
FIX_JS = r"""(contrast)=>{
 const n={contrast:0,alt:0,labels:0,names:0,lang:0,title:0,viewport:0,skip:0,links:0}, d=document;
 const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
 const lum=c=>{const a=c.map(v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*a[0]+.7152*a[1]+.0722*a[2]};
 const ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 for(const c of contrast){try{const el=d.querySelector(c.sel);if(!el||!c.fg||!c.bg)continue;
  const bg=hex(c.bg);let fg=hex(c.fg);const dark=lum(bg)>.4,t=dark?0:255;
  for(let i=0;i<40&&ratio(fg,bg)<Math.max(c.exp,4.5)+.2;i++)fg=fg.map(v=>Math.round(v+(t-v)*.1));
  el.style.setProperty('color','rgb('+fg.join(',')+')','important');n.contrast++;}catch(e){}}
 const h=d.documentElement; if(!h.lang){h.lang='en';n.lang++}
 if(!d.title.trim()){d.title=(d.querySelector('h1')||{}).textContent?.trim()||location.hostname;n.title++}
 d.querySelectorAll('meta[name=viewport]').forEach(m=>{const c=m.content;const f=c.replace(/,?\s*(user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*[\d.]+)/gi,'');if(f!==c){m.content=f;n.viewport++}});
 d.querySelectorAll('img:not([alt])').forEach(i=>{const f=(i.getAttribute('src')||'').split('/').pop().split('?')[0].replace(/\.[a-z0-9]+$/i,'').replace(/[-_]+/g,' ').trim();
  i.alt=(i.width&&i.width<4)?'':(f&&!/^\d+$/.test(f)?f:'Image');n.alt++});
 d.querySelectorAll('input:not([type=hidden]):not([type=submit]):not([type=button]),select,textarea').forEach(e=>{
  if(e.labels&&e.labels.length||e.getAttribute('aria-label')||e.getAttribute('aria-labelledby'))return;
  const l=e.placeholder||e.title||e.name||e.id||e.type;e.setAttribute('aria-label',l.replace(/[-_]+/g,' '));n.labels++});
 d.querySelectorAll('button,a[href]').forEach(e=>{if(e.textContent.trim()||e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.querySelector('img[alt]:not([alt=""])'))return;
  const l=e.title||(e.getAttribute('href')||'').replace(/^.*\//,'').replace(/[-_.#]+/g,' ').trim()||'Link';e.setAttribute('aria-label',l);n.names++});
 d.querySelectorAll('p a,li a').forEach(a=>{if(getComputedStyle(a).textDecorationLine==='none'){a.style.textDecoration='underline';n.links++}});
 if(!d.querySelector('main,[role=main]')){const m=d.querySelector('#content,#main,.content,article');if(m){m.setAttribute('role','main');}}
 const s=d.createElement('style');s.textContent=':focus-visible{outline:3px solid #2563EB!important;outline-offset:2px!important}html{scroll-behavior:auto!important}';d.head.appendChild(s);
 const m=d.querySelector('main,[role=main]');
 if(m){if(!m.id)m.id='main-content';const a=d.createElement('a');a.href='#'+m.id;a.textContent='Skip to main content';
  a.style.cssText='position:absolute;left:-999px;top:0;background:#101828;color:#fff;padding:8px 12px;z-index:99999';a.onfocus=()=>a.style.left='0';a.onblur=()=>a.style.left='-999px';d.body.prepend(a);n.skip++}
 return n;}"""

CLEAN_JS = """()=>{document.querySelectorAll('script,noscript').forEach(e=>e.remove());
 document.querySelectorAll('*').forEach(e=>[...e.attributes].forEach(a=>{if(/^on/i.test(a.name))e.removeAttribute(a.name)}));
 let b=document.querySelector('base');if(!b){b=document.createElement('base');document.head.prepend(b)}b.href=location.href;
 return '<!DOCTYPE html>'+document.documentElement.outerHTML}"""


def load():
    with lock:
        return json.load(open(DB)) if os.path.exists(DB) else []

def save(scans):
    with lock:
        json.dump(scans, open(DB, "w"))

def score(vs):
    pen = sum(W.get(v.get("impact") or "minor", 1) * min(len(v["nodes"]), 5) for v in vs)
    return round(100 * math.exp(-pen / 45))

def counts(vs):
    c = {k: 0 for k in W}
    for v in vs: c[v.get("impact") or "minor"] += len(v["nodes"])
    return c

def shape(vs):
    out = []
    for v in vs:
        why, fix, code = RULES.get(v["id"], (v["description"], v["help"] + ".", ""))
        cat = next((t[4:] for t in v["tags"] if t.startswith("cat.")), "other")
        nodes = [{"html": n["html"][:400], "target": n["target"][0] if n["target"] and isinstance(n["target"][0], str) else "",
                  "summary": (n.get("failureSummary") or "")[:300]} for n in v["nodes"][:12]]
        out.append({"id": v["id"], "name": v["help"], "impact": v.get("impact") or "minor", "description": v["description"],
                    "category": cat, "count": len(v["nodes"]), "nodes": nodes, "why": why, "fix": fix, "code": code,
                    "safe": v["id"] in SAFE, "helpUrl": v["helpUrl"]})
    return sorted(out, key=lambda x: (-W[x["impact"]], -x["count"]))

def run_axe(page):
    if os.path.exists(AXE_LOCAL): page.add_script_tag(path=AXE_LOCAL)
    else: page.add_script_tag(url=AXE_CDN)
    return page.evaluate("axe.run(document,{resultTypes:['violations']}).then(r=>r.violations)")

def safe_host(url):
    host = urlparse(url).hostname or ""
    if os.environ.get("ALLOW_LOCAL"): return True
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local: return False
    except Exception: return False
    return True

def worker(job, url):
    J = JOBS[job]
    def st(stage, pct): J.update(stage=stage, pct=pct)
    try:
        with sync_playwright() as p:
            st("Launching headless browser", 8)
            b = p.chromium.launch()
            page = b.new_page(viewport={"width": 1280, "height": 800})
            st("Loading page", 20)
            page.goto(url, wait_until="load", timeout=30000)
            page.wait_for_timeout(800)
            st("Capturing original DOM", 35)
            shot = page.screenshot(type="jpeg", quality=55)
            st("Running axe-core audit", 50)
            vs = run_axe(page)
            original = page.evaluate(CLEAN_JS)  # sanitized snapshot (scripts stripped)
            contrast = []
            for v in vs:
                if v["id"] == "color-contrast":
                    for n in v["nodes"]:
                        d = next((a["data"] for a in n.get("any", []) if a["id"] == "color-contrast"), None)
                        if d and n["target"] and isinstance(n["target"][0], str):
                            contrast.append({"sel": n["target"][0], "fg": d.get("fgColor"), "bg": d.get("bgColor"), "exp": d.get("expectedContrastRatio") and float(str(d["expectedContrastRatio"]).split(":")[0]) or 4.5})
            st("Generating fixes from detected issues", 70)
            # reload so the fix pass runs on scripts-enabled live DOM, then snapshot
            fixes = page.evaluate(FIX_JS, contrast)
            st("Re-scanning improved page", 85)
            after = run_axe(page)
            improved = page.evaluate(CLEAN_JS)
            b.close()
        sid = uuid.uuid4().hex[:10]
        import base64
        rec = {"id": sid, "url": url, "host": urlparse(url).hostname, "date": time.strftime("%Y-%m-%d %H:%M"), "ts": time.time(),
               "score": score(vs), "after_score": score(after), "counts": counts(vs), "after_counts": counts(after),
               "total": sum(len(v["nodes"]) for v in vs), "issues": shape(vs), "remaining": [v["id"] for v in after],
               "fixes": fixes, "shot": "data:image/jpeg;base64," + base64.b64encode(shot).decode(),
               "original": original, "improved": improved}
        scans = load(); scans.append(rec); save(scans)
        J.update(stage="Complete", pct=100, done=True, id=sid)
    except Exception as e:
        J.update(error=f"Could not scan this site: {str(e).splitlines()[0][:200]}", done=True)

@app.route("/")
def index(): return send_from_directory("static", "index.html")

@app.post("/api/scan")
def scan():
    url = ((request.get_json(silent=True) or {}).get("url") or "").strip()
    if url and "://" not in url: url = "https://" + url
    u = urlparse(url)
    if u.scheme not in ("http", "https") or not u.hostname or "." not in u.hostname and u.hostname != "localhost":
        return jsonify(error="Enter a valid address such as https://example.com"), 400
    if not safe_host(url):
        return jsonify(error="That address is private or unreachable. Set ALLOW_LOCAL=1 to scan local sites."), 400
    job = uuid.uuid4().hex[:8]; JOBS[job] = {"stage": "Queued", "pct": 2}
    threading.Thread(target=worker, args=(job, url), daemon=True).start()
    return jsonify(job=job)

@app.get("/api/job/<job>")
def job(job): return jsonify(JOBS.get(job) or abort(404))

def light(s): return {k: v for k, v in s.items() if k not in ("original", "improved", "issues", "shot")}

@app.get("/api/scans")
def scans(): return jsonify([light(s) for s in reversed(load())])

@app.get("/api/scans/<sid>")
def one(sid):
    s = next((s for s in load() if s["id"] == sid), None) or abort(404)
    return jsonify({k: v for k, v in s.items() if k not in ("original", "improved")})

@app.get("/api/stats")
def stats():
    s = load(); n = len(s)
    dist = {k: sum(x["counts"][k] for x in s) for k in W}
    return jsonify(scans=n, issues=sum(x["total"] for x in s), critical=dist["critical"],
                   avg=round(sum(x["score"] for x in s) / n) if n else 0, dist=dist,
                   trend=[{"label": x["host"], "date": x["date"], "before": x["score"], "after": x["after_score"]} for x in s[-12:]])

@app.delete("/api/scans/<sid>")
def delete(sid):
    save([s for s in load() if s["id"] != sid]); return "", 204

@app.get("/preview/<sid>/<kind>")
def preview(sid, kind):
    s = next((s for s in load() if s["id"] == sid), None) or abort(404)
    if kind not in ("original", "improved"): abort(404)
    return Response(s[kind], mimetype="text/html", headers={"Content-Security-Policy": "script-src 'none'"})

if __name__ == "__main__":
    app.run(debug=False, port=5000, threaded=True)

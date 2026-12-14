/* AccessAI frontend. Every number on screen comes from the Flask API (/api/*). */
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const api = (u, o) => fetch(u, o).then(async r => { const j = r.status === 204 ? {} : await r.json().catch(() => ({})); if (!r.ok) throw j; return j; });
const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d } catch { return d } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)) } catch { } } };
const cfg = () => LS.get('aai.cfg', { name: 'Hackathon Demo', email: 'demo@accessai.app', theme: 'light', reduce: false, big: false });
const sevCol = s => s >= 80 ? 'var(--ok)' : s >= 50 ? '#EA580C' : 'var(--bad)';
const SEV = ['critical', 'serious', 'moderate', 'minor'];
let charts = [], cur = null, hl = null;

function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 3200) }
function applyCfg() { const c = cfg(); document.documentElement.dataset.theme = c.theme; document.documentElement.dataset.reduce = c.reduce; document.documentElement.style.fontSize = c.big ? '18px' : '16px' }
const ring = s => `<div class="score" style="--p:${s};--c:${sevCol(s)}" role="img" aria-label="Score ${s} out of 100"><span>${s}</span></div>`;
const badge = s => `<span class="badge ${s}">${s}</span>`;

async function currentScan(id) {
  id = id || LS.get('aai.cur');
  if (!id) { const l = await api('/api/scans'); id = l[0]?.id; if (!id) return null }
  try { cur = await api('/api/scans/' + id); LS.set('aai.cur', id); return cur } catch { LS.set('aai.cur', null); return null }
}
const noScan = () => `<div class="card empty"><h2>No scan selected yet</h2><p class="mute">Scan a website to see real accessibility results here.</p><a class="btn pri" href="#/scan">Scan a website</a></div>`;

/* ---------- routing ---------- */
const NAV = [['dashboard', 'Dashboard', '▦'], ['scan', 'Scanner', '⌕'], ['results', 'Results', '☰'], ['recommendations', 'AI Recommendations', '✦'], ['compare', 'Original vs Improved', '⇄'], ['toolkit', 'Accessibility Toolkit', '♿'], ['report', 'Report', '▤'], ['settings', 'Settings', '⚙']];
async function route() {
  charts.forEach(c => c.destroy()); charts = [];
  const [path, q] = location.hash.replace(/^#\/?/, '').split('?'); const p = path || 'landing', params = new URLSearchParams(q || '');
  applyCfg(); document.title = (p === 'landing' ? 'AccessAI' : NAV.find(n => n[0] === p)?.[1] + ' – AccessAI');
  if (p === 'landing') { $('#app').innerHTML = landing(); bindHero(); window.scrollTo(0, 0); return }
  const page = PAGES[p]; if (!page) { location.hash = '#/dashboard'; return }
  const sec = NAV.find(n => n[0] === p);
  $('#app').innerHTML = `<div class="shell"><aside class="side" id="side" aria-label="Main"><a class="logo" href="#/"><i>A</i>AccessAI</a>${NAV.map(n => `<a class="nl" href="#/${n[0]}" ${n[0] === p ? 'aria-current="page"' : ''}><span aria-hidden="true">${n[2]}</span>${n[1]}</a>`).join('')}<div style="flex:1"></div><a class="btn pri" href="#/scan">+ Quick scan</a></aside>
  <main class="main" id="view" tabindex="-1"><div class="top"><div class="row"><button class="btn sm menu" id="menu" aria-label="Open menu" aria-expanded="false">☰ Menu</button><h1 style="margin:0;font-size:1.6rem">${sec[1]}</h1></div><span class="mute" id="who"></span></div><div id="page"><div class="card"><div class="stage"><span class="spin"></span>Loading…</div></div></div></main></div>`;
  $('#menu').onclick = e => { const o = $('#side').classList.toggle('open'); e.currentTarget.setAttribute('aria-expanded', o) };
  $('#who').textContent = cfg().name;
  try { await page($('#page'), params) } catch (e) { $('#page').innerHTML = `<div class="card empty"><h2>Something went wrong</h2><p class="err">${esc(e.error || 'The server could not be reached. Is Flask running on port 5000?')}</p><button class="btn" onclick="route()">Try again</button></div>` }
  $('#view').focus({ preventScroll: true });
}
addEventListener('hashchange', route); addEventListener('DOMContentLoaded', route);

/* ---------- landing ---------- */
function landing() {
  return `<header class="hero"><div style="grid-column:1/-1"><div class="nav"><a class="logo" href="#/" style="color:#fff"><i>A</i>AccessAI</a><nav aria-label="Primary" style="color:#fff"><a href="#features" style="color:#CBD5E1">Features</a><a href="#how" style="color:#CBD5E1">How it works</a><a href="#benefits" style="color:#CBD5E1">Benefits</a><a href="#/dashboard" style="color:#fff">Dashboard</a></nav></div></div>
  <div><h1>Make Every Website Accessible to Everyone.</h1><p class="lead">Scan, identify and fix website accessibility issues using intelligent AI-powered analysis.</p>
  <form class="scanbox" id="hf" novalidate><label class="sr" for="hu" style="position:absolute;left:-999px">Website URL</label><input id="hu" type="text" inputmode="url" placeholder="https://your-website.com" autocomplete="url" aria-describedby="he"><button class="btn pri big">Scan Website</button></form><div class="err" id="he" role="alert"></div></div>
  <div class="mock" aria-hidden="true"><div class="bar"><span></span><span></span><span></span></div><div class="half"><div class="pane"><b>Original</b><p class="low">Low contrast text is hard to read</p><div class="fake" style="background:#ccc;color:#eee">Buy</div><div class="fake" style="border:1px solid #ddd;color:#ccc">email?</div></div><div class="pane" style="border-color:#16A34A"><b>Improved <span class="hl">+34</span></b><p class="hi">Readable text with strong contrast</p><div class="fake" style="background:#1D4ED8;color:#fff">Buy now</div><div class="fake" style="border:2px solid #101828">Email address</div></div></div><div class="beam"></div></div></header>
  <section class="pg" id="features"><h2>Everything you need to find and fix barriers</h2><div class="grid g3">${[['Real axe-core audits', 'A headless Chromium browser loads your page and runs the industry-standard axe-core engine.'], ['Fixes on the real DOM', 'Contrast, labels, alt text, language and more are corrected on your actual page, then re-scanned.'], ['Side-by-side proof', 'Compare original and improved versions and see the score change.'], ['Plain-language guidance', 'Each issue explains who it affects, why it matters and how to fix it with code.'], ['Accessibility toolkit', 'Test text size, high contrast, dark mode, dyslexia-friendly font and keyboard focus.'], ['Shareable reports', 'Download a report with scores, severity and recommended improvements.']].map(f => `<div class="card"><h3>${f[0]}</h3><p class="mute" style="margin:0">${f[1]}</p></div>`).join('')}</div></section>
  <section class="pg" id="how"><h2>How it works</h2><div class="grid g4 steps">${[['Enter a URL', 'Paste any public web address.'], ['We scan the page', 'Playwright renders it and axe-core audits it.'], ['AI-assisted fixes', 'Safe fixes are applied to a copy of the DOM.'], ['Review and download', 'Compare, tweak with the toolkit, export the report.']].map(f => `<div class="card"><h3>${f[0]}</h3><p class="mute" style="margin:0">${f[1]}</p></div>`).join('')}</div></section>
  <section class="pg" id="benefits"><h2>Why accessibility matters</h2><div class="grid g3"><div class="card"><h3>Reach more people</h3><p class="mute" style="margin:0">Over a billion people live with a disability. Accessible sites let them use your product.</p></div><div class="card"><h3>Reduce legal risk</h3><p class="mute" style="margin:0">Align with WCAG 2.1 AA, the benchmark used by most accessibility regulation.</p></div><div class="card"><h3>Better for everyone</h3><p class="mute" style="margin:0">Clear contrast, labelled forms and keyboard support improve usability for all.</p></div></div></section>
  <footer class="foot"><span>© AccessAI. Making Every Website Accessible to Everyone.</span><span>Built with Flask, Playwright, axe-core and Chart.js</span></footer>`;
}
function validUrl(v) { v = v.trim(); if (!v) return 'Enter a website address to scan.'; try { const u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); if (!/\./.test(u.hostname) && u.hostname !== 'localhost') throw 0; return '' } catch { return 'That doesn’t look like a valid address. Try https://example.com' } }
function bindHero() { $('#hf').onsubmit = e => { e.preventDefault(); const v = $('#hu').value, m = validUrl(v); $('#he').textContent = m; if (!m) { sessionStorage.setItem('aai.pending', v.trim()); location.hash = '#/scan' } } }

/* ---------- pages ---------- */
const PAGES = {};
PAGES.dashboard = async el => {
  const [s, list] = await Promise.all([api('/api/stats'), api('/api/scans')]);
  if (!s.scans) { el.innerHTML = `<div class="card empty"><h2>No scans yet</h2><p class="mute">Your dashboard fills with real data after your first scan.</p><a class="btn pri big" href="#/scan">Scan your first website</a></div>`; return }
  el.innerHTML = `<div class="row sp" style="margin-bottom:1rem"><p class="mute" style="margin:0">Live statistics from all stored scans.</p><a class="btn pri" href="#/scan">+ Quick scan</a></div>
  <div class="grid g4">${[['Websites scanned', s.scans], ['Total issues', s.issues], ['Critical issues', s.critical], ['Average score', s.avg + '/100']].map(c => `<div class="card stat"><span class="mute">${c[0]}</span><b>${c[1]}</b></div>`).join('')}</div>
  <div class="grid g2" style="margin:1rem 0"><div class="card"><h2 style="font-size:1.1rem">Accessibility score, before and after fixes</h2><canvas id="c1" height="200" aria-label="Line chart of scores per scan"></canvas></div><div class="card"><h2 style="font-size:1.1rem">Issue distribution by severity</h2><canvas id="c2" height="200" aria-label="Doughnut chart of issues by severity"></canvas></div></div>
  <div class="card"><h2 style="font-size:1.1rem">Recent scans</h2><div class="tw"><table><thead><tr><th>Website</th><th>Date</th><th>Score</th><th>Issues</th><th>Actions</th></tr></thead><tbody>${list.slice(0, 10).map(x => `<tr><td><b>${esc(x.host)}</b></td><td>${esc(x.date)}</td><td><span class="badge ${x.score >= 80 ? 'good' : x.score >= 50 ? 'moderate' : 'critical'}">${x.score}</span> → <b>${x.after_score}</b></td><td>${x.total}</td><td class="row"><button class="btn sm" data-open="${x.id}">Open results</button><button class="btn sm" data-del="${x.id}" aria-label="Delete scan of ${esc(x.host)}">Delete</button></td></tr>`).join('')}</tbody></table></div></div>`;
  const grid = getComputedStyle(document.body).getPropertyValue('--line'), tc = getComputedStyle(document.body).color;
  charts.push(new Chart($('#c1'), { type: 'line', data: { labels: s.trend.map(t => t.label), datasets: [{ label: 'Before', data: s.trend.map(t => t.before), borderColor: '#EA580C', tension: .35 }, { label: 'After fixes', data: s.trend.map(t => t.after), borderColor: '#2563EB', backgroundColor: 'rgba(37,99,235,.1)', fill: true, tension: .35 }] }, options: { scales: { y: { min: 0, max: 100 } }, plugins: { legend: { labels: { color: tc } } } } }));
  charts.push(new Chart($('#c2'), { type: 'doughnut', data: { labels: SEV, datasets: [{ data: SEV.map(k => s.dist[k]), backgroundColor: ['#B91C1C', '#EA580C', '#F59E0B', '#6366F1'] }] }, options: { plugins: { legend: { position: 'bottom', labels: { color: tc } } } } }));
  el.onclick = async e => { const o = e.target.dataset.open, d = e.target.dataset.del; if (o) { LS.set('aai.cur', o); location.hash = '#/results' } if (d && confirm('Delete this scan?')) { await api('/api/scans/' + d, { method: 'DELETE' }); if (LS.get('aai.cur') === d) LS.set('aai.cur', null); toast('Scan deleted'); route() } };
};

PAGES.scan = async el => {
  el.innerHTML = `<div class="card"><form class="scanbox" id="sf" novalidate style="margin:0"><label for="su" style="position:absolute;left:-999px">Website URL</label><input id="su" type="text" inputmode="url" placeholder="https://example.com" aria-describedby="se" style="flex:1;min-width:220px"><button class="btn pri big" id="sb">Scan Website</button></form><div class="err" id="se" role="alert"></div>
  <div id="prog" hidden><div class="stage" aria-live="polite"><span class="spin"></span><b id="stg">Queued</b></div><div class="prog" role="progressbar" aria-label="Scan progress" aria-valuemin="0" aria-valuemax="100"><i id="bar" style="width:0"></i></div></div></div>
  <div class="grid g2" style="margin-top:1rem"><div class="card"><h2 style="font-size:1.1rem">Website preview</h2><div id="pv" class="mute" style="min-height:220px;display:grid;place-items:center;border:1px dashed var(--line);border-radius:10px">Preview appears after the page loads</div></div>
  <div class="card"><h2 style="font-size:1.1rem">Scan stages</h2><ol id="st" class="mute" style="padding-left:1.2rem;line-height:2">${['Launching headless browser', 'Loading page', 'Capturing original DOM', 'Running axe-core audit', 'Generating fixes from detected issues', 'Re-scanning improved page', 'Complete'].map(x => `<li data-s="${x}">${x}</li>`).join('')}</ol></div></div>`;
  const run = async v => {
    const m = validUrl(v); $('#se').textContent = m; if (m) return; $('#sb').disabled = true; $('#prog').hidden = false;
    try {
      const { job } = await api('/api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ url: v }) });
      for (; ;) {
        await new Promise(r => setTimeout(r, 900)); if (!$('#bar')) return; const j = await api('/api/job/' + job);
        $('#stg').textContent = j.stage; $('#bar').style.width = j.pct + '%'; $('.prog').setAttribute('aria-valuenow', j.pct);
        const idx = [...$('#st').children].findIndex(li => li.dataset.s === j.stage); [...$('#st').children].forEach((li, i) => { li.style.color = i <= idx ? 'var(--ok)' : ''; li.style.fontWeight = i === idx ? 800 : 400 });
        if (j.error) throw { error: j.error };
        if (j.done) { LS.set('aai.cur', j.id); const s = await api('/api/scans/' + j.id); $('#pv').innerHTML = `<img src="${s.shot}" alt="Screenshot of ${esc(s.host)}" style="width:100%;border-radius:8px">`; toast(`Scan complete: score ${s.score}/100`); $('#prog').innerHTML = `<p style="margin:1rem 0 .5rem"><b>Scan complete.</b> Found ${s.total} issues. Score ${s.score} → ${s.after_score} after fixes.</p><div class="row"><a class="btn pri" href="#/results">View results</a><a class="btn" href="#/compare">Compare original vs improved</a></div>`; break }
      }
    } catch (e) { $('#se').textContent = e.error || 'Scan failed. Check that the server is running.'; $('#prog').hidden = true } finally { const b = $('#sb'); if (b) b.disabled = false }
  };
  $('#sf').onsubmit = e => { e.preventDefault(); run($('#su').value) };
  const p = sessionStorage.getItem('aai.pending'); if (p) { sessionStorage.removeItem('aai.pending'); $('#su').value = p; run(p) }
};

PAGES.results = async (el, q) => {
  const s = await currentScan(q.get('id')); if (!s) { el.innerHTML = noScan(); return }
  let sev = 'all', cat = 'all', term = '';
  const cats = [...new Set(s.issues.map(i => i.category))];
  el.innerHTML = `<div class="card row" style="gap:2rem">${ring(s.score)}<div class="grow"><h2 style="margin:0">${esc(s.host)}</h2><p class="mute">${esc(s.url)} · scanned ${esc(s.date)}</p><div class="row">${SEV.map(k => `<span class="badge ${k}">${s.counts[k]} ${k}</span>`).join('')}</div></div></div>
  <div class="row" style="margin:1rem 0"><label class="grow"><span style="position:absolute;left:-999px">Search issues</span><input type="search" id="q" placeholder="Search issues, e.g. contrast, label…" style="width:100%"></label><label><span style="position:absolute;left:-999px">Category</span><select id="cat"><option value="all">All categories</option>${cats.map(c => `<option>${esc(c)}</option>`).join('')}</select></label></div>
  <div class="chips" id="sv" role="group" aria-label="Filter by severity">${['all', ...SEV].map(k => `<button class="chip" data-k="${k}" aria-pressed="${k === 'all'}">${k === 'all' ? 'All' : k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div><p class="mute" id="cnt" aria-live="polite" style="margin:1rem 0 .5rem"></p><div class="grid" id="il"></div>`;
  const draw = () => {
    const f = s.issues.filter(i => (sev === 'all' || i.impact === sev) && (cat === 'all' || i.category === cat) && (i.name + i.description + i.category).toLowerCase().includes(term));
    $('#cnt').textContent = `${f.length} of ${s.issues.length} issue types`;
    $('#il').innerHTML = f.length ? f.map(i => `<article class="card issue ${i.impact}"><div class="row sp"><h3 style="margin:0">${esc(i.name)}</h3><div class="row">${badge(i.impact)}<span class="badge minor">${i.count} element${i.count > 1 ? 's' : ''}</span></div></div><p class="mute" style="margin:.5rem 0">${esc(i.why)}</p>
    <b>Affected element</b><pre>${esc(i.nodes[0]?.html || '')}</pre><b>Recommended fix</b><p style="margin:.3rem 0">${esc(i.fix)}</p>${i.code ? `<pre>${esc(i.code)}</pre>` : ''}<div class="row"><button class="btn sm" data-hl="${esc(i.nodes[0]?.target)}">View affected element</button><a class="btn sm" href="#/recommendations?rule=${i.id}">AI recommendation</a><a class="btn sm" href="${esc(i.helpUrl)}" target="_blank" rel="noopener">Learn more</a></div></article>`).join('') : `<div class="card empty"><h3>No issues match</h3><p class="mute">Clear the search or choose another severity.</p></div>`;
  };
  $('#q').oninput = e => { term = e.target.value.toLowerCase(); draw() }; $('#cat').onchange = e => { cat = e.target.value; draw() };
  $('#sv').onclick = e => { const k = e.target.dataset.k; if (!k) return; sev = k; [...$('#sv').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.k === k)); draw() };
  el.onclick = e => { const t = e.target.dataset.hl; if (t !== undefined) { hl = t; location.hash = '#/compare' } }; draw();
};

PAGES.recommendations = async (el, q) => {
  const s = await currentScan(); if (!s) { el.innerHTML = noScan(); return }
  if (!s.issues.length) { el.innerHTML = `<div class="card empty"><h2>No issues found 🎉</h2><p class="mute">axe-core found no automatically detectable problems.</p></div>`; return }
  let sel = s.issues.find(i => i.id === q.get('rule')) || s.issues[0];
  const draw = () => {
    const applied = sel.safe && !s.remaining.includes(sel.id);
    $('#rd').innerHTML = `<div class="row sp"><h2 style="margin:0">${esc(sel.name)}</h2>${badge(sel.impact)}</div>
    <h3 style="margin-top:1rem">Detected problem</h3><p>${esc(sel.description)} Found on <b>${sel.count}</b> element${sel.count > 1 ? 's' : ''}.</p><pre>${esc(sel.nodes[0]?.html || '')}</pre>
    <h3>Why it matters</h3><p>${esc(sel.why)}</p><h3>Explanation</h3><p>${esc(sel.nodes[0]?.summary || sel.fix).replace(/\n/g, '<br>')}</p>
    <h3>Recommended solution</h3><p>${esc(sel.fix)}</p>${sel.code ? `<h3>Corrected example</h3><pre>${esc(sel.code)}</pre><button class="btn sm" id="cp">Copy code</button>` : ''}
    <div class="row" style="margin-top:1rem">${sel.safe ? `<span class="badge ${applied ? 'good' : 'moderate'}">${applied ? 'Fix applied to improved preview' : 'Partly fixed, review remaining elements'}</span><button class="btn pri" id="ap">Apply fix and view preview</button>` : `<span class="badge moderate">Needs manual review. Not safe to automate</span><button class="btn" id="ap">View affected element</button>`}</div>`;
    $('#cp') && ($('#cp').onclick = () => navigator.clipboard.writeText(sel.code).then(() => toast('Code copied')));
    $('#ap').onclick = () => { hl = sel.nodes[0]?.target || null; location.hash = '#/compare' };
    [...$('#rl').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.id === sel.id));
  };
  el.innerHTML = `<div class="grid" style="grid-template-columns:minmax(220px,300px) 1fr;align-items:start"><div class="card"><h3 style="font-size:1rem">Detected problems</h3><div id="rl" style="display:grid;gap:.4rem">${s.issues.map(i => `<button class="chip" style="text-align:left;border-radius:10px" data-id="${i.id}">${esc(i.name)} <span class="badge ${i.impact}">${i.count}</span></button>`).join('')}</div></div><div class="card" id="rd"></div></div>`;
  $('#rl').onclick = e => { const b = e.target.closest('[data-id]'); if (b) { sel = s.issues.find(i => i.id === b.dataset.id); draw() } }; draw();
};

function chg(s) { const f = s.fixes || {}; return [['Colour contrast', f.contrast, 'text colours adjusted to meet WCAG contrast'], ['Text readability', f.links, 'in-text links underlined'], ['Accessible buttons & links', f.names, 'unnamed controls given accessible names'], ['Navigation', f.skip, 'skip link and focus indicators added'], ['Form labels', f.labels, 'unlabelled fields now labelled'], ['Image descriptions', f.alt, 'images given alt text'], ['Page language & title', (f.lang || 0) + (f.title || 0) + (f.viewport || 0), 'document-level fixes']] }
function mark(fr, sel) { try { const d = fr.contentDocument, e = d.querySelector(sel); if (e) { e.style.cssText += ';outline:4px solid #7C3AED!important;outline-offset:3px;background-image:linear-gradient(rgba(124,58,237,.18),rgba(124,58,237,.18))'; e.scrollIntoView({ block: 'center' }) } } catch { } }
PAGES.compare = async el => {
  const s = await currentScan(); if (!s) { el.innerHTML = noScan(); return }
  let mode = 'both';
  el.innerHTML = `<div class="row sp" style="margin-bottom:1rem"><div class="tab" role="group" aria-label="Preview mode">${[['both', 'Side by side'], ['original', 'Original'], ['improved', 'Improved']].map(m => `<button data-m="${m[0]}" aria-pressed="${m[0] === 'both'}">${m[1]}</button>`).join('')}</div><div class="row"><span class="badge ${s.score >= 80 ? 'good' : 'moderate'}">Before ${s.score}</span><span class="badge good">After ${s.after_score}</span><a class="btn sm" href="#/toolkit">Open accessibility toolkit</a></div></div>
  <div class="frames" id="fm"><div class="fr on" data-k="original"><header><span>Original website</span><span class="badge critical">${s.total} issues</span></header><iframe title="Original page" sandbox="allow-same-origin" src="/preview/${s.id}/original"></iframe></div><div class="fr imp on" data-k="improved"><header><span>Improved accessible website</span><span class="badge good">${(s.issues.reduce((a, i) => a + (s.remaining.includes(i.id) ? 0 : i.count), 0))} issues fixed</span></header><iframe title="Improved page" sandbox="allow-same-origin" src="/preview/${s.id}/improved"></iframe></div></div>
  <div class="card" style="margin-top:1rem"><h2 style="font-size:1.1rem">What changed, generated from this page</h2><div class="grid g3">${chg(s).map(c => `<div><span class="hl">${c[1] || 0}</span> <b>${c[0]}</b><div class="mute" style="font-size:.85rem">${c[2]}</div></div>`).join('')}</div></div>`;
  $('.tab').onclick = e => { const m = e.target.dataset.m; if (!m) return; mode = m; [...$('.tab').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); $('#fm').className = 'frames' + (m === 'both' ? '' : ' one'); $$('.fr').forEach(f => f.classList.toggle('on', m === 'both' || f.dataset.k === m)) };
  if (hl) { const h = hl; hl = null; $$('.fr iframe').forEach(f => f.addEventListener('load', () => mark(f, h))); toast('Highlighting the affected element') }
};
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

PAGES.toolkit = async el => {
  const s = await currentScan(); if (!s) { el.innerHTML = noScan(); return }
  const st = { size: 100, contrast: false, dark: false, links: false, dys: false, kbd: false };
  const T = [['contrast', 'High contrast', '◐'], ['dark', 'Dark mode', '☾'], ['links', 'Highlight links', '🔗'], ['dys', 'Dyslexia-friendly font', 'Aa'], ['kbd', 'Keyboard navigation assist', '⌨']];
  el.innerHTML = `<div class="card"><p class="mute">These controls change the improved preview below so you can test how people with different needs experience the page.</p><div class="tools" id="tl"><button data-a="inc"><span aria-hidden="true">A+</span>Increase text size</button><button data-a="dec"><span aria-hidden="true">A−</span>Decrease text size</button>${T.map(t => `<button data-t="${t[0]}" aria-pressed="false"><span aria-hidden="true">${t[2]}</span>${t[1]}</button>`).join('')}<button data-a="reset"><span aria-hidden="true">↺</span>Reset</button></div><p class="mute" id="ts" style="margin:.7rem 0 0">Text size: 100%</p></div>
  <div class="fr imp" style="margin-top:1rem"><header><span>Improved preview</span><span class="badge good">Score ${s.after_score}</span></header><iframe id="tf" title="Improved page with accessibility toolkit" sandbox="allow-same-origin" src="/preview/${s.id}/improved"></iframe></div>`;
  const apply = () => {
    const d = $('#tf').contentDocument; if (!d) return; let x = d.getElementById('aai-tk'); if (!x) { x = d.createElement('style'); x.id = 'aai-tk'; d.head.appendChild(x) }
    x.textContent = `html{font-size:${st.size}%!important}` + (st.contrast ? `html{filter:contrast(1.35)}body,body *{background-color:#000!important;color:#fff!important;border-color:#fff!important}a,a *{color:#FFEB3B!important}img{filter:grayscale(.2)}` : '') + (st.dark && !st.contrast ? `html{filter:invert(.92) hue-rotate(180deg)}img,video{filter:invert(1) hue-rotate(180deg)}` : '') + (st.links ? `a{background:#FFF59D!important;color:#0B3D91!important;text-decoration:underline!important;outline:2px solid #0B3D91;padding:0 2px}` : '') + (st.dys ? `*{font-family:'Comic Sans MS','Comic Neue','OpenDyslexic',Verdana,sans-serif!important;letter-spacing:.06em!important;word-spacing:.12em!important;line-height:1.7!important}` : '') + (st.kbd ? `a:focus,button:focus,input:focus,select:focus,textarea:focus,[tabindex]:focus{outline:4px solid #F97316!important;outline-offset:3px!important;box-shadow:0 0 0 7px rgba(249,115,22,.3)!important}` : '');
    d.querySelectorAll('.aai-n').forEach(n => n.remove());
    if (st.kbd) d.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]:not([tabindex="-1"])').forEach((e, i) => { const n = d.createElement('span'); n.className = 'aai-n'; n.textContent = i + 1; n.style.cssText = 'position:absolute;background:#F97316;color:#000;font:700 11px sans-serif;padding:1px 5px;border-radius:9px;z-index:9999;pointer-events:none'; const r = e.getBoundingClientRect(); n.style.top = r.top + d.defaultView.scrollY - 8 + 'px'; n.style.left = r.left + d.defaultView.scrollX - 8 + 'px'; d.body.appendChild(n) });
    $('#ts').textContent = 'Text size: ' + st.size + '%';
  };
  $('#tf').addEventListener('load', apply);
  $('#tl').onclick = e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a, t = b.dataset.t;
    if (a === 'inc') st.size = Math.min(200, st.size + 10); if (a === 'dec') st.size = Math.max(70, st.size - 10);
    if (a === 'reset') { Object.assign(st, { size: 100, contrast: false, dark: false, links: false, dys: false, kbd: false }); $$('[data-t]').forEach(x => x.setAttribute('aria-pressed', false)) }
    if (t) { st[t] = !st[t]; b.setAttribute('aria-pressed', st[t]) } apply() };
};

PAGES.report = async el => {
  const s = await currentScan(); if (!s) { el.innerHTML = noScan(); return }
  const imp = [...new Set(s.issues.map(i => i.fix))].slice(0, 6), tot = SEV.reduce((a, k) => a + s.counts[k], 0) || 1;
  el.innerHTML = `<div class="row sp" style="margin-bottom:1rem"><p class="mute" style="margin:0">Report for ${esc(s.host)}</p><div class="row"><button class="btn" onclick="print()">Print / Save PDF</button><button class="btn pri" id="dl">Download report</button></div></div>
  <div class="card" id="rp"><div class="row" style="gap:2rem">${ring(s.score)}<div class="grow"><h2 style="margin:0">${esc(s.host)}</h2><p class="mute" style="margin:0">${esc(s.url)}<br>Scanned ${esc(s.date)} · WCAG 2.1 AA via axe-core</p></div><div><span class="mute">After fixes</span><b style="display:block;font-size:2rem;color:var(--ok)">${s.after_score}/100</b></div></div>
  <h3 style="margin-top:1.5rem">Severity distribution</h3>${SEV.map(k => `<div class="row" style="margin:.3rem 0"><span style="width:80px">${k}</span><div class="prog grow"><i style="width:${s.counts[k] / tot * 100}%"></i></div><b>${s.counts[k]}</b></div>`).join('')}
  <h3 style="margin-top:1.5rem">Issue summary</h3><div class="tw"><table><thead><tr><th>Issue</th><th>Severity</th><th>Elements</th><th>Status</th></tr></thead><tbody>${s.issues.map(i => `<tr><td>${esc(i.name)}</td><td>${badge(i.impact)}</td><td>${i.count}</td><td>${s.remaining.includes(i.id) ? 'Needs review' : 'Fixed in preview'}</td></tr>`).join('')}</tbody></table></div>
  <h3 style="margin-top:1.5rem">Recommended improvements</h3><ul>${imp.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
  <h3>Before and after</h3><div class="grid g2"><div class="card"><b>Before</b><br>Score ${s.score} · ${s.total} issues · ${s.counts.critical} critical</div><div class="card"><b>After</b><br>Score ${s.after_score} · ${s.after_counts.critical} critical · ${SEV.reduce((a, k) => a + s.after_counts[k], 0)} issues remaining</div></div></div>`;
  $('#dl').onclick = () => {
    const h = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>AccessAI report – ${esc(s.host)}</title><style>body{font:16px/1.6 system-ui;max-width:820px;margin:2rem auto;padding:0 1rem;color:#101828}th,td{text-align:left;padding:.5rem;border-bottom:1px solid #ddd}table{width:100%;border-collapse:collapse}</style></head><body><h1>AccessAI accessibility report</h1><p><b>${esc(s.url)}</b><br>Scanned ${esc(s.date)}</p><h2>Score: ${s.score}/100 → ${s.after_score}/100 after fixes</h2><p>Critical ${s.counts.critical}, serious ${s.counts.serious}, moderate ${s.counts.moderate}, minor ${s.counts.minor}</p><table><tr><th>Issue</th><th>Severity</th><th>Elements</th><th>Fix</th></tr>${s.issues.map(i => `<tr><td>${esc(i.name)}</td><td>${i.impact}</td><td>${i.count}</td><td>${esc(i.fix)}</td></tr>`).join('')}</table></body></html>`;
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([h], { type: 'text/html' })); a.download = `accessai-report-${s.host}.html`; a.click(); toast('Report downloaded')
  };
};

PAGES.settings = async el => {
  const c = cfg(), list = await api('/api/scans');
  el.innerHTML = `<div class="grid g2"><form class="card" id="pf"><h2 style="font-size:1.1rem">Profile</h2><p><label>Name<br><input type="text" id="nm" value="${esc(c.name)}" style="width:100%"></label></p><p><label>Email<br><input type="text" id="em" value="${esc(c.email)}" style="width:100%"></label></p><button class="btn pri">Save profile</button></form>
  <div class="card"><h2 style="font-size:1.1rem">Appearance and accessibility</h2><div class="grid"><label><input type="checkbox" id="dk" ${c.theme === 'dark' ? 'checked' : ''}> Dark theme</label><label><input type="checkbox" id="rm" ${c.reduce ? 'checked' : ''}> Reduce motion</label><label><input type="checkbox" id="bg" ${c.big ? 'checked' : ''}> Larger interface text</label></div></div>
  <div class="card"><h2 style="font-size:1.1rem">Application</h2><p class="mute">AccessAI v1.0 · Flask, Playwright, axe-core 4.10, Chart.js<br>${list.length} scans stored on this server.</p><button class="btn" id="cl" ${list.length ? '' : 'disabled'}>Delete all scans</button></div></div>`;
  const save = p => { LS.set('aai.cfg', { ...cfg(), ...p }); applyCfg() };
  $('#pf').onsubmit = e => { e.preventDefault(); save({ name: $('#nm').value, email: $('#em').value }); $('#who').textContent = $('#nm').value; toast('Profile saved') };
  $('#dk').onchange = e => save({ theme: e.target.checked ? 'dark' : 'light' }); $('#rm').onchange = e => save({ reduce: e.target.checked }); $('#bg').onchange = e => save({ big: e.target.checked });
  $('#cl').onclick = async () => { if (confirm('Delete all ' + list.length + ' scans?')) { await Promise.all(list.map(x => api('/api/scans/' + x.id, { method: 'DELETE' }))); LS.set('aai.cur', null); toast('All scans deleted'); route() } };
};

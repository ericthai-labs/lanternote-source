// Copyright © 2026 Eric Thai - Thai Ba Hoa. All rights reserved. See LICENSE.txt.
// Lumen Notes — Command Center: a dashboard page built from one ordinary note.
// `# Left` / `# Center` / `# Right` headings pick the column, each `## Heading`
// is a card, and a card holds any Markdown: ```dataview queries, links, lists,
// and ```lumen blocks for what a query cannot say (stats, recent, folders, tags).
// Without that note a built-in layout is shown. The starry background is a
// plain 2D canvas (no graphics card needed) and can be moving, still or off.
'use strict';

const CC = (() => {
  const g = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const TEMPLATE = [
    '# Command Center',
    '',
    '%% Lumen Notes shows this note as the Command Center (⌂, Ctrl+Shift+H).',
    '   "# Left", "# Center" and "# Right" choose the column; every "## Heading" is a card.',
    '   Cards take any Markdown: ```dataview queries, [[links]], lists, and ```lumen blocks:',
    '   stats · recent 10 · recent 10 Some/Folder · folders · folders A, B/C · tags 12 %%',
    '',
    '# Left',
    '',
    '## Today',
    '```lumen',
    'stats',
    '```',
    '',
    '## Tags',
    '```lumen',
    'tags 12',
    '```',
    '',
    '# Center',
    '',
    '## Folders',
    '```lumen',
    'folders',
    '```',
    '',
    '## Recently edited',
    '```lumen',
    'recent 10',
    '```',
    '',
    '# Right',
    '',
    '## Due in the next 14 days',
    '%% Change "due" to the date field your notes use. %%',
    '```dataview',
    'TABLE WITHOUT ID file.link AS "Note", due AS "Due"',
    'WHERE due AND due >= date(today) AND due <= date(today) + dur(14 days)',
    'SORT due ASC',
    'LIMIT 8',
    '```',
    '',
  ].join('\n');

  const COLS = { left: 'left', 'trái': 'left', trai: 'left', center: 'center', centre: 'center', middle: 'center', 'giữa': 'center', giua: 'center', right: 'right', 'phải': 'right', phai: 'right' };

  let visible = false, seq = 0, clock = 0, source = null;

  const cfgPath = () => String(Prefs.get('ccNote') || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  const hasCfg = () => { const p = cfgPath(); return !!p && isNote(p); };

  // ---------------- note → columns and cards ----------------
  function parse(md) {
    const { body } = splitFm(md);
    const cols = { left: [], center: [], right: [], none: [] };
    let title = '', col = 'none', card = null, fence = null, used = false;
    // a card with only %% comments %% in it is not drawn
    const push = () => { if (card && (card.title || card.lines.join('\n').replace(/%%[\s\S]*?%%/g, '').trim())) cols[col].push(card); card = null; };
    for (const line of body.split('\n')) {
      const f = /^\s*(`{3,}|~{3,})/.exec(line);
      if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length && !line.trim().slice(f[1].length).trim()) fence = null; }
      else if (f) fence = f[1];
      else {
        const h = /^(#{1,2})\s+(.*?)\s*#*\s*$/.exec(line);
        if (h && h[1] === '#') {
          const c = COLS[h[2].toLowerCase()];
          push();
          if (c) { col = c; used = true; } else if (!title) title = h[2];
          else card = { title: h[2], lines: [] };
          continue;
        }
        if (h) { push(); card = { title: h[2], lines: [] }; continue; }
      }
      if (!card) card = { title: '', lines: [] };
      card.lines.push(line);
    }
    push();
    if (!used) { cols.center = cols.none; cols.none = []; } else cols.left.unshift(...cols.none.splice(0));
    return { title: title || 'Command Center', cols, columns: used };
  }

  // ---------------- drawing ----------------
  async function render() {
    if (!visible) return;
    const my = ++seq;
    const p = hasCfg() ? cfgPath() : null;
    let md = TEMPLATE;
    if (p) {
      try { await ensureLoaded(p); md = V.text.get(p) || ''; } catch (e) { toast('Could not read the Command Center note: ' + e.message); }
    }
    if (my !== seq || !visible) return;
    source = p;
    const L = parse(md);
    g('ccTitle').textContent = L.title;
    g('ccSource').innerHTML = p
      ? `From <a class="internal" data-path="${esc(p)}">${esc(stem(p))}</a>`
      : `Built-in layout · <button class="link" id="ccCreate">Create "${esc(cfgPath() || 'Command Center.md')}" to change it</button>`;
    const cardHtml = (c) => {
      stack.push({ from: p, depth: 1 });
      let html;
      try { html = marked.parse(c.lines.join('\n').replace(/\s\^[\w-]+[ \t]*$/gm, '')); } finally { stack.pop(); }
      return `<section class="cc-card">${c.title ? `<h2 class="cc-h"><span>${esc(c.title)}</span><span class="cc-count"></span></h2>` : ''}<div class="cc-c">${html}</div></section>`;
    };
    const colHtml = (name) => `<div class="cc-col cc-${name}">${L.cols[name].map(cardHtml).join('')}</div>`;
    const body = g('ccBody');
    body.className = L.columns ? 'cc-cols' : 'cc-grid';
    body.innerHTML = sanitize(L.columns ? ['left', 'center', 'right'].map(colHtml).join('') : L.cols.center.map(cardHtml).join(''));
    body.querySelectorAll('pre > code.language-lumen').forEach((code) => {
      const d = document.createElement('div');
      d.className = 'cc-lumen'; d.dataset.cmd = code.textContent.trim();
      code.parentElement.replaceWith(d);
    });
    drawBlocks();
    postProcess(body, p);
    // cards are not the note: no heading ids (they would clash with the note's), no live checkboxes
    body.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    body.querySelectorAll('input[type=checkbox]').forEach((cb) => { cb.disabled = true; delete cb.dataset.task; });
    tick();
  }

  // ```lumen blocks, redrawn whenever the index changes
  function drawBlocks() {
    g('ccBody').querySelectorAll('.cc-lumen').forEach((d) => {
      const [cmd, ...rest] = d.dataset.cmd.split(/\s+/);
      const arg = rest.join(' ');
      const fn = BLOCKS[cmd.toLowerCase()];
      d.innerHTML = fn ? fn(arg, d) : `<div class="dv-error">Unknown lumen block "${esc(cmd)}" — use stats, recent, folders or tags</div>`;
    });
  }

  const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
  function ago(ms) {
    const s = (Date.now() - ms) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + ' min ago';
    if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    if (s < 86400 * 30) return Math.floor(s / 86400) + ' d ago';
    return new Date(ms).toLocaleDateString();
  }
  const setCount = (el, n) => { const c = el.closest('.cc-card')?.querySelector('.cc-count'); if (c) c.textContent = n.toLocaleString(); };

  const BLOCKS = {
    stats() {
      const t0 = dayStart(), w0 = t0 - 6 * 86400000;
      let today = 0, week = 0;
      for (const p of V.notes) { const t = V.mtimes[V.idx.get(p)] || 0; if (t >= t0) today++; if (t >= w0) week++; }
      const tile = (n, l, c) => `<div class="cc-stat"><b style="--dot:var(--c-${c})">${n.toLocaleString()}</b><span>${l}</span></div>`;
      return `<div class="cc-stats">${tile(V.notes.length, 'notes', 'blue')}${tile(V.edges.length / 2, 'links', 'purple')}${tile(V.tags.size, 'tags', 'cyan')}${tile(today, 'edited today', 'green')}${tile(week, 'edited in 7 days', 'orange')}</div>`;
    },
    recent(arg, el) {
      const m = /^(\d+)?\s*(.*)$/.exec(arg.trim());
      const n = Math.min(+(m[1] || 8), 100);
      const dir = m[2].replace(/^["']|["']$/g, '').replace(/^\/+|\/+$/g, '');
      const top = [];
      for (const p of V.notes) {
        if (p === source || (dir && !p.startsWith(dir + '/'))) continue;
        const t = V.mtimes[V.idx.get(p)] || 0;
        if (top.length < n || t > top[top.length - 1].t) { top.push({ p, t }); top.sort((a, b) => b.t - a.t); if (top.length > n) top.pop(); }
      }
      setCount(el, top.length);
      return top.length ? `<div class="cc-list">${top.map(({ p, t }) => `<a class="cc-item" data-path="${esc(p)}" title="${esc(p)}"><span class="cc-name">${esc(stem(p))}</span><span class="cc-sub">${esc(dirOf(p) || V.name)} · ${esc(ago(t))}</span></a>`).join('')}</div>` : '<div class="muted small">No notes</div>';
    },
    folders(arg) {
      const want = arg.trim();
      let dirs;
      const count = new Map();
      if (want && !/^\d+$/.test(want)) {
        dirs = want.split(',').map((s) => s.trim().replace(/^["']|["']$/g, '').replace(/^\/+|\/+$/g, '')).filter(Boolean);
        for (const d of dirs) count.set(d, 0);
        for (const p of V.notes) for (const d of dirs) if (p.startsWith(d + '/')) count.set(d, count.get(d) + 1);
      } else {
        for (const p of V.notes) { const i = p.indexOf('/'); if (i > 0) { const d = p.slice(0, i); count.set(d, (count.get(d) || 0) + 1); } }
        dirs = [...count.keys()].sort(cmpName).slice(0, +(want || 12));
      }
      if (!dirs.length) return '<div class="muted small">No folders</div>';
      return `<div class="cc-gates">${dirs.map((d, i) => {
        const nm = d.split('/').pop();
        const num = /^(\d+)[-_. ]+(.*)$/.exec(nm);
        return `<a class="cc-gate" data-cc-dir="${esc(d)}" title="${esc(d)}"><span class="cc-gnum">${esc(num ? num[1] : String(i + 1).padStart(2, '0'))}</span><span class="cc-gname">${esc((num ? num[2] : nm).replace(/[-_]+/g, ' '))}</span><span class="cc-sub">${(count.get(d) || 0).toLocaleString()} notes</span></a>`;
      }).join('')}</div>`;
    },
    tags(arg, el) {
      const n = Math.min(+(arg.trim() || 12) || 12, 200);
      const list = [...V.tags.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).slice(0, n);
      setCount(el, V.tags.size);
      return list.length ? `<div class="cc-tags">${list.map(([t, ps]) => `<a class="tag" data-tag="${esc(t)}">#${esc(t)} <span class="cc-sub">${ps.length.toLocaleString()}</span></a>`).join('')}</div>` : '<div class="muted small">No tags</div>';
    },
  };

  function tick() {
    const d = new Date();
    g('ccDate').textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  }

  // ---------------- actions ----------------
  async function editLayout() {
    let p = cfgPath() || 'Command Center.md';
    if (!/\.md$/i.test(p)) p += '.md';
    if (!isNote(p)) {
      if (await window.api.exists(p)) { toast('A file with that name already exists: ' + p); return; }
      try { await window.api.createNote(p, TEMPLATE); } catch (e) { toast('Could not create the note: ' + e.message); return; }
      if (p !== cfgPath()) Prefs.set('ccNote', p);
      for (let i = 0; i < 40 && !isNote(p); i++) await new Promise((r) => setTimeout(r, 100));
    }
    await Ed.toggleTo('edit');
    await openNote(p);
  }
  function showFolder(d) {
    let acc = '';
    for (const seg of d.split('/')) { acc = acc ? acc + '/' + seg : seg; openDirs.add(acc); }
    g('fileFilter').value = '';
    renderTree();
    showLeft();
    const row = g('tree').querySelector(`[data-dir="${CSS.escape(d)}"] > .row`);
    if (row) { row.scrollIntoView({ block: 'start' }); flash(row); }
  }
  g('ccView').addEventListener('click', (e) => {
    const gate = e.target.closest('[data-cc-dir]');
    if (gate) { e.preventDefault(); showFolder(gate.dataset.ccDir); return; }
    if (e.target.closest('#ccCreate')) { editLayout(); return; }
    const b = e.target.closest('[data-cc-act]');
    if (!b) return;
    ({
      open: () => openSwitcher(), search: () => { setTab('search'); showLeft(); }, graph: () => toggleGraph('global'),
      note: () => Ed.newNote(), daily: () => Ed.dailyNote(), edit: editLayout, settings: () => Prefs.open('Command Center'),
    }[b.dataset.ccAct] || (() => {}))();
  });
  // a card holding one query shows its row count in the title
  g('ccBody').addEventListener('dv-done', (e) => {
    const card = e.target.closest('.cc-card');
    if (card && card.querySelectorAll('.dv').length === 1 && e.detail.total != null) setCount(e.target, e.detail.total);
  });

  // ---------------- sky ----------------
  // Everything that does not move is painted once into an offscreen layer;
  // a frame is that layer plus ~2,000 dots, at most 30 times a second, and
  // only while the page is on screen. "Automatic" drops to a still picture
  // when frames cost too much (slow PC, no graphics card) or motion is reduced.
  const Sky = (() => {
    const cv = g('ccSky'), cx = cv.getContext('2d', { alpha: false });
    let mode = 'plain', layer = null, dots = [], stars = [], W = 0, H = 0, dpr = 1, raf = 0, last = 0, angle = 0.6, cost = 0, frames = 0, slow = false;
    const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const gauss = (r) => { let u = 0; for (let i = 0; i < 3; i++) u += r(); return u / 1.5 - 1; };
    function want() {
      const s = Prefs.get('ccBackground');
      if (s === 'plain' || s === 'still' || s === 'moving') return s;
      const still = slow || matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.hardwareConcurrency || 4) <= 2;
      return still ? 'still' : 'moving';
    }
    function build() {
      const r = cv.parentElement.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, mode === 'still' ? 2 : 1.5);
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      const R = rng(7);
      layer = document.createElement('canvas'); layer.width = cv.width; layer.height = cv.height;
      const l = layer.getContext('2d'); l.scale(dpr, dpr);
      const bg = l.createLinearGradient(0, 0, W * 0.3, H);
      bg.addColorStop(0, '#04060d'); bg.addColorStop(0.55, '#0a1022'); bg.addColorStop(1, '#070a16');
      l.fillStyle = bg; l.fillRect(0, 0, W, H);
      for (const [x, y, rad, c] of [[0.18, 0.25, 0.45, '123,91,214'], [0.82, 0.3, 0.4, '47,111,219'], [0.7, 0.85, 0.5, '214,91,170'], [0.3, 0.8, 0.35, '21,146,166'], [0.5, 0.52, 0.28, '255,190,140']]) {
        const gr = l.createRadialGradient(x * W, y * H, 0, x * W, y * H, rad * Math.max(W, H));
        gr.addColorStop(0, `rgba(${c},0.16)`); gr.addColorStop(1, `rgba(${c},0)`);
        l.fillStyle = gr; l.fillRect(0, 0, W, H);
      }
      const faint = Math.min(1600, Math.round(W * H / 1500));
      for (let i = 0; i < faint; i++) { l.fillStyle = `rgba(220,230,255,${0.12 + R() * 0.5})`; l.fillRect(R() * W, R() * H, R() < 0.9 ? 1 : 1.6, R() < 0.9 ? 1 : 1.6); }
      const core = l.createRadialGradient(W / 2, H * 0.52, 0, W / 2, H * 0.52, Math.min(W, H) * 0.3);
      core.addColorStop(0, 'rgba(255,225,190,0.5)'); core.addColorStop(1, 'rgba(255,225,190,0)');
      l.fillStyle = core; l.fillRect(0, 0, W, H);
      // galaxy: two spiral arms and a bulge, in polar coordinates so a frame only rotates them
      const n = Math.min(2200, Math.round(W * H / 380));
      const COL = ['rgba(255,220,185,', 'rgba(160,195,255,', 'rgba(225,165,255,'];
      dots = [];
      for (let i = 0; i < n; i++) {
        let rr, th, c;
        if (R() < 0.2) { rr = Math.abs(gauss(R)) * 0.18; th = R() * Math.PI * 2; c = 0; }
        else { const t = Math.pow(R(), 0.75); rr = 0.08 + t * 0.92; th = (i % 2) * Math.PI + t * 4.4 + gauss(R) * 0.32 * (1.1 - t * 0.5); c = R() < 0.65 ? 1 : 2; }
        dots.push({ r: rr, th, c, a: 0.35 + R() * 0.6, s: R() < 0.75 ? 1.2 : 2 });
      }
      dots.sort((a, b) => a.c - b.c || a.s - b.s);
      dots.col = COL;
      stars = [];
      for (let i = 0; i < 90; i++) stars.push({ x: R() * W, y: R() * H, a: 0.4 + R() * 0.6, f: 0.6 + R() * 2.2, ph: R() * 6.3, s: R() < 0.7 ? 1.4 : 2.2 });
    }
    function draw(t) {
      cx.setTransform(1, 0, 0, 1, 0, 0);
      cx.drawImage(layer, 0, 0);
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const gx = W / 2, gy = H * 0.52, R = Math.min(W * 0.46, H * 0.95);
      let key = '';
      for (const d of dots) {
        const k = d.c + ':' + d.a.toFixed(1);
        if (k !== key) { key = k; cx.fillStyle = dots.col[d.c] + d.a.toFixed(1) + ')'; }
        const th = d.th + angle * (1.2 - d.r * 0.4);
        cx.fillRect(gx + Math.cos(th) * d.r * R, gy + Math.sin(th) * d.r * R * 0.38, d.s, d.s);
      }
      for (const s of stars) {
        const a = mode === 'moving' ? s.a * (0.55 + 0.45 * Math.sin(t / 1000 * s.f + s.ph)) : s.a;
        cx.fillStyle = `rgba(235,240,255,${a.toFixed(2)})`;
        cx.fillRect(s.x, s.y, s.s, s.s);
      }
    }
    function loop(t) {
      raf = 0;
      if (!visible || mode !== 'moving') return;
      raf = requestAnimationFrame(loop);
      if (t - last < 33) return;
      const dt = last ? Math.min(t - last, 100) : 0; last = t;
      angle += dt * 0.000018;
      const t0 = performance.now(); draw(t); const c = performance.now() - t0;
      cost = frames ? cost * 0.9 + c * 0.1 : c; frames++;
      if (Prefs.get('ccBackground') === 'auto' && frames > 45 && cost > 9) {
        slow = true; console.log('Command Center: background frames cost', cost.toFixed(1), 'ms — switching to a still picture');
        start();
      }
    }
    function start() {
      stop();
      mode = visible ? want() : 'plain';
      g('ccView').classList.toggle('space', mode !== 'plain');
      cv.hidden = mode === 'plain';
      if (mode === 'plain') { layer = null; dots = []; return; }
      build(); draw(performance.now());
      if (mode === 'moving') { last = 0; frames = 0; raf = requestAnimationFrame(loop); }
    }
    function stop() { if (raf) cancelAnimationFrame(raf); raf = 0; }
    let rT = 0;
    new ResizeObserver(() => { if (!visible || mode === 'plain') return; clearTimeout(rT); rT = setTimeout(() => { build(); draw(performance.now()); }, 120); }).observe(cv.parentElement);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && visible && mode === 'moving' && !raf) { last = 0; raf = requestAnimationFrame(loop); } });
    return { start, stop, get mode() { return mode; }, get cost() { return cost; } };
  })();

  // ---------------- view ----------------
  function show() {
    if (visible) return;
    visible = true;
    Sky.start();
    render();
    clearInterval(clock); clock = setInterval(tick, 20000);
  }
  function hide() {
    if (!visible) return;
    visible = false;
    Sky.stop();
    clearInterval(clock);
  }
  // the index changed: the layout note itself → redraw; otherwise refresh counts and queries
  let rT = 0;
  function refresh(changed) {
    if (!visible) return;
    clearTimeout(rT);
    rT = setTimeout(() => {
      if (!changed || changed.includes(source) || (!source && hasCfg())) render();
      else { drawBlocks(); DvView.refresh(g('ccBody')); }
    }, 300);
  }
  function settingsChanged(k) {
    if (!visible) return;
    if (k === 'ccBackground') Sky.start(); else if (k === 'ccNote') render();
  }

  return { show, hide, refresh, render, settingsChanged, editLayout, parse, TEMPLATE, get visible() { return visible; }, get sky() { return Sky; } };
})();

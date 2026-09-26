// MQA Notes — renderer. Everything the reader shows is built here from the
// vault snapshot the main process hands over (file list + note texts).
'use strict';

const g = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const IMG_EXT = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;
const MD_EXT = /\.(md|markdown)$/i;
const vaultUrl = (p) => 'vault://v/' + p.split('/').map(encodeURIComponent).join('/');

// ---------------- state ----------------
const V = {
  name: '', files: [], fileSet: new Set(), notes: {}, mtimes: {},
  byBase: new Map(),   // lower-case basename (with and without .md) → [paths]
  out: new Map(),      // note → Set of notes it links to
  back: new Map(),     // note → Set of notes linking to it
  tags: new Map(),     // tag → Set of notes
  noteTags: new Map(), // note → Set of tags
};
let current = null;        // path of the note on screen
const hist = []; let hIdx = -1;
const stack = [];          // render context stack (for embeds)
const ctx = () => stack[stack.length - 1] || { from: current, depth: 0 };

// ---------------- path helpers ----------------
const baseOf = (p) => p.split('/').pop();
const dirOf = (p) => { const i = p.lastIndexOf('/'); return i < 0 ? '' : p.slice(0, i); };
const stem = (p) => baseOf(p).replace(MD_EXT, '');
function norm(p) {
  const out = [];
  for (const seg of p.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') out.pop(); else out.push(seg);
  }
  return out.join('/');
}
function safeDecode(s) { try { return decodeURIComponent(s); } catch { return s; } }

// Obsidian-style link resolution: exact path, then relative to the note,
// then any file with that name (shortest path wins).
function resolve(raw, from) {
  if (!raw) return null;
  const t = safeDecode(raw).replace(/\\/g, '/').trim();
  if (!t) return null;
  const tries = [];
  if (from) { const d = dirOf(from); tries.push(norm(d ? d + '/' + t : t)); }
  tries.push(norm(t));
  for (const c of tries) {
    if (V.fileSet.has(c)) return c;
    if (V.fileSet.has(c + '.md')) return c + '.md';
  }
  const lc = norm(t).toLowerCase();
  const b = baseOf(lc);
  const cands = [...(V.byBase.get(b) || []), ...(V.byBase.get(b + '.md') || [])];
  let best = null;
  for (const p of cands) {
    const pl = p.toLowerCase();
    if (pl === lc || pl === lc + '.md' || pl.endsWith('/' + lc) || pl.endsWith('/' + lc + '.md')) {
      if (!best || p.length < best.length) best = p;
    }
  }
  return best;
}

// ---------------- front matter ----------------
function splitFm(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  if (!m) return { fm: null, body: text };
  return { fm: parseYaml(m[1]), body: text.slice(m[0].length) };
}
const unq = (s) => s.replace(/^(["'])(.*)\1$/, '$2');
function parseYaml(y) {
  const o = {}; let key = null;
  for (const line of y.split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const li = /^\s*-\s+(.*)$/.exec(line);
    if (li && key) { if (!Array.isArray(o[key])) o[key] = []; o[key].push(unq(li[1].trim())); continue; }
    const kv = /^([^:\s][^:]*):\s*(.*)$/.exec(line);
    if (kv) {
      key = kv[1].trim();
      let v = kv[2].trim();
      if (/^\[.*\]$/.test(v)) v = v.slice(1, -1).split(',').map((s) => unq(s.trim())).filter(Boolean);
      else v = unq(v);
      o[key] = v;
    }
  }
  return o;
}

// ---------------- indexing ----------------
const TAG_RE = /(^|[\s(,;])#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/gu;
const stripCode = (s) => s.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '');

function linkTarget(inner) {
  const raw = inner.replace(/\\\|/g, '|').split('|')[0];
  const hash = raw.indexOf('#');
  return { file: hash < 0 ? raw : raw.slice(0, hash), sub: hash < 0 ? '' : raw.slice(hash + 1) };
}

function buildIndex() {
  V.fileSet = new Set(V.files);
  V.byBase = new Map();
  for (const p of V.files) {
    const b = baseOf(p).toLowerCase();
    if (!V.byBase.has(b)) V.byBase.set(b, []);
    V.byBase.get(b).push(p);
  }
  V.out = new Map(); V.back = new Map(); V.tags = new Map(); V.noteTags = new Map();
  for (const [p, text] of Object.entries(V.notes)) {
    const { fm, body } = splitFm(text);
    const clean = stripCode(body);
    const outs = new Set();
    for (const m of clean.matchAll(/!?\[\[([^[\]\n]+?)\]\]/g)) {
      const { file } = linkTarget(m[1]);
      const r = file ? resolve(file, p) : null;
      if (r && r !== p && MD_EXT.test(r)) outs.add(r);
    }
    for (const m of clean.matchAll(/\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(m[1]) || m[1].startsWith('#')) continue;
      const r = resolve(m[1].split('#')[0], p);
      if (r && r !== p && MD_EXT.test(r)) outs.add(r);
    }
    V.out.set(p, outs);
    for (const o of outs) { if (!V.back.has(o)) V.back.set(o, new Set()); V.back.get(o).add(p); }

    const tags = new Set();
    if (fm) {
      let ft = fm.tags ?? fm.tag;
      if (typeof ft === 'string') ft = ft.split(/[,\s]+/);
      if (Array.isArray(ft)) ft.forEach((t) => { t = String(t).replace(/^#/, '').trim(); if (t) tags.add(t); });
    }
    for (const m of clean.matchAll(TAG_RE)) tags.add(m[2]);
    V.noteTags.set(p, tags);
    for (const t of tags) {
      const k = t.toLowerCase();
      if (!V.tags.has(k)) V.tags.set(k, new Set());
      V.tags.get(k).add(p);
    }
  }
}

// ---------------- markdown ----------------
const CALLOUTS = {
  note: ['blue', '✎'], info: ['blue', 'ℹ'], todo: ['blue', '☐'], abstract: ['cyan', '≡'], summary: ['cyan', '≡'], tldr: ['cyan', '≡'],
  tip: ['cyan', '✦'], hint: ['cyan', '✦'], important: ['cyan', '✦'], success: ['green', '✓'], check: ['green', '✓'], done: ['green', '✓'],
  question: ['orange', '?'], help: ['orange', '?'], faq: ['orange', '?'], warning: ['orange', '⚠'], caution: ['orange', '⚠'], attention: ['orange', '⚠'],
  failure: ['red', '✗'], fail: ['red', '✗'], missing: ['red', '✗'], danger: ['red', '⚡'], error: ['red', '⚡'], bug: ['red', '✱'],
  example: ['purple', '☰'], quote: ['grey', '❝'], cite: ['grey', '❝'],
};


function renderWiki(tok) {
  const inner = tok.inner.replace(/\\\|/g, '|');
  const bar = inner.indexOf('|');
  const alias = bar < 0 ? '' : inner.slice(bar + 1).trim();
  const { file, sub } = linkTarget(inner);
  const c = ctx();
  const p = file ? resolve(file, c.from) : c.from;
  const label = alias || (file ? baseOf(file).replace(MD_EXT, '') : '') + (sub ? (file ? ' › ' : '') + sub.replace(/^\^/, '') : '');

  if (tok.embed) {
    if (!p) return `<span class="unresolved-embed muted">![[${esc(inner)}]] — not found</span>`;
    if (IMG_EXT.test(p)) {
      const w = /^(\d+)(?:x(\d+))?$/.exec(alias);
      const size = w ? ` width="${w[1]}"${w[2] ? ` height="${w[2]}"` : ''}` : '';
      return `<img data-vault-src="${esc(p)}" alt="${esc(w ? baseOf(p) : alias || baseOf(p))}"${size}>`;
    }
    if (/\.(mp3|wav|ogg|m4a)$/i.test(p)) return `<audio controls data-vault-src="${esc(p)}"></audio>`;
    if (/\.(mp4|webm|mov)$/i.test(p)) return `<video controls data-vault-src="${esc(p)}"></video>`;
    if (MD_EXT.test(p) && V.notes[p] != null && c.depth < 3 && !stack.some((s) => s.from === p)) {
      return `<div class="embed"><div class="embed-title"><a class="internal" data-path="${esc(p)}" data-sub="${esc(sub)}">${esc(stem(p))}${sub ? ' › ' + esc(sub) : ''}</a></div>${renderMarkdown(p, c.depth + 1, sub)}</div>`;
    }
    return `<a class="internal" data-path="${esc(p)}">${esc(label || baseOf(p))}</a>`;
  }
  if (!p) return `<a class="internal unresolved" data-missing="${esc(file)}" title="Note not found">${esc(label)}</a>`;
  return `<a class="internal" data-path="${esc(p)}" data-sub="${esc(sub)}" title="${esc(p)}">${esc(label || stem(p))}</a>`;
}

marked.use({
  gfm: true,
  breaks: true,
  extensions: [
    {
      name: 'wikilink', level: 'inline',
      start(src) { const i = src.indexOf('[['); if (i < 0) return; return i > 0 && src[i - 1] === '!' ? i - 1 : i; },
      tokenizer(src) {
        const m = /^(!?)\[\[([^[\]\n]+?)\]\]/.exec(src);
        if (m) return { type: 'wikilink', raw: m[0], embed: !!m[1], inner: m[2] };
      },
      renderer: renderWiki,
    },
    {
      name: 'highlight', level: 'inline',
      start(src) { const i = src.indexOf('=='); return i < 0 ? undefined : i; },
      tokenizer(src) {
        const m = /^==(?=\S)([^\n]*?\S)==/.exec(src);
        if (m) return { type: 'highlight', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) };
      },
      renderer(t) { return '<mark>' + this.parser.parseInline(t.tokens) + '</mark>'; },
    },
    {
      name: 'tag', level: 'inline',
      start(src) { const m = /(^|[\s(,;])#[^\s#]/u.exec(src); return m ? m.index + m[1].length : undefined; },
      tokenizer(src) {
        const m = /^#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/u.exec(src);
        if (m) return { type: 'tag', raw: m[0], tag: m[1] };
      },
      renderer(t) { return `<a class="tag" data-tag="${esc(t.tag)}">#${esc(t.tag)}</a>`; },
    },
    {
      // %% Obsidian comments %% are hidden in reading view
      name: 'comment', level: 'inline',
      start(src) { const i = src.indexOf('%%'); return i < 0 ? undefined : i; },
      tokenizer(src) { const m = /^%%[\s\S]*?%%/.exec(src); if (m) return { type: 'comment', raw: m[0] }; },
      renderer() { return ''; },
    },
  ],
  renderer: {
    link(href, title, text) {
      const t = title ? ` title="${esc(title)}"` : '';
      if (!href) return text;
      if (/^[a-z][a-z0-9+.-]*:/i.test(href)) return `<a class="external" href="${esc(href)}"${t}>${text}</a>`;
      if (href.startsWith('#')) return `<a class="internal" data-path="${esc(ctx().from)}" data-sub="${esc(safeDecode(href.slice(1)))}"${t}>${text}</a>`;
      const [file, sub = ''] = href.split('#');
      const p = resolve(file, ctx().from);
      if (!p) return `<a class="internal unresolved" data-missing="${esc(safeDecode(file))}"${t}>${text}</a>`;
      return `<a class="internal" data-path="${esc(p)}" data-sub="${esc(safeDecode(sub))}"${t}>${text}</a>`;
    },
    image(href, title, text) {
      const t = title ? ` title="${esc(title)}"` : '';
      if (!href) return '';
      if (/^(https?:|data:)/i.test(href)) return `<img src="${esc(href)}" alt="${esc(text)}"${t}>`;
      const p = resolve(href, ctx().from);
      if (!p) return `<span class="muted">[image not found: ${esc(safeDecode(href))}]</span>`;
      return `<img data-vault-src="${esc(p)}" alt="${esc(text)}"${t}>`;
    },
  },
});

// Only the part of a note under one heading (for [[Note#Heading]] embeds).
function sectionOf(body, heading) {
  if (!heading || heading.startsWith('^')) {
    if (heading && heading.startsWith('^')) {
      const id = heading.slice(1);
      const line = body.split('\n').find((l) => new RegExp('\\s\\^' + id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$').test(l));
      if (line) return line.replace(/\s\^[\w-]+\s*$/, '');
    }
    return body;
  }
  const lines = body.split('\n');
  const want = slug(heading);
  let start = -1, level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(lines[i]);
    if (!m) continue;
    if (start < 0 && slug(m[2]) === want) { start = i; level = m[1].length; continue; }
    if (start >= 0 && m[1].length <= level) return lines.slice(start, i).join('\n');
  }
  return start >= 0 ? lines.slice(start).join('\n') : body;
}

function renderMarkdown(p, depth = 0, sub = '') {
  const { fm, body } = splitFm(V.notes[p] || '');
  stack.push({ from: p, depth });
  try {
    const src = sub ? sectionOf(body, sub) : body;
    const clean = src.replace(/\s\^[\w-]+[ \t]*$/gm, ''); // hide ^block-ids
    return (depth === 0 && fm ? renderProps(fm) : '') + marked.parse(clean);
  } finally {
    stack.pop();
  }
}

function renderProps(fm) {
  const keys = Object.keys(fm);
  if (!keys.length) return '';
  const val = (k, v) => {
    if (Array.isArray(v)) return v.map((x) => `<span class="chip">${/^tags?$/i.test(k) ? '#' : ''}${marked.parseInline(String(x))}</span>`).join('');
    return marked.parseInline(String(v));
  };
  return '<div class="props">' + keys.map((k) => `<div class="pr"><div class="k">${esc(k)}</div><div class="v">${val(k, fm[k])}</div></div>`).join('') + '</div>';
}

const slug = (s) => String(s).toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');

// ---------------- showing a note ----------------
function sanitize(html) {
  return DOMPurify.sanitize(html, { ADD_ATTR: ['data-path', 'data-sub', 'data-tag', 'data-missing', 'data-vault-src'] });
}

function openNote(p, sub = '', { push = true } = {}) {
  if (!p || V.notes[p] == null) {
    if (p && V.fileSet.has(p)) { window.api.reveal(p); return; } // non-note file → show in Explorer
    toast('Note not found: ' + (p || ''));
    return;
  }
  if (p === current && push) { if (sub) scrollToSub(sub); else g('main').scrollTop = 0; return; }
  current = p;
  if (push) { hist.splice(hIdx + 1); hist.push(p); hIdx = hist.length - 1; }
  const art = g('note');
  const dir = dirOf(p);
  const words = (V.notes[p].match(/\S+/g) || []).length;
  const mod = V.mtimes[p] ? new Date(V.mtimes[p]).toLocaleString() : '';
  art.innerHTML = sanitize(
    `<div class="crumbs"><span>${esc(dir ? dir.split('/').join(' / ') : V.name)}</span><span>${words.toLocaleString()} words</span>${mod ? `<span>Modified ${esc(mod)}</span>` : ''}<button class="link" data-reveal>Show in folder</button></div>` +
    `<div class="inline-title">${esc(stem(p))}</div>` + renderMarkdown(p)
  );
  art.hidden = false;
  g('welcome').hidden = true;
  postProcess(art);
  g('main').scrollTop = 0;
  if (sub) scrollToSub(sub);
  document.title = stem(p) + ' — MQA Notes';
  markTree();
  renderSide();
  updateNav();
  window.api.setSetting('lastNote:' + V.name, p);
  if (matchMedia('(max-width: 900px)').matches) g('layout').classList.remove('show-left', 'show-right');
}

function postProcess(root) {
  // heading ids (top level only; embeds keep theirs out of the outline)
  const seen = {};
  root.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((h) => {
    if (h.closest('.embed')) return;
    let id = slug(h.textContent) || 'h';
    if (seen[id] != null) id += '-' + ++seen[id]; else seen[id] = 0;
    h.id = id;
  });
  // attachments
  root.querySelectorAll('[data-vault-src]').forEach((el) => { el.src = vaultUrl(el.getAttribute('data-vault-src')); });
  // task lists
  root.querySelectorAll('li > input[type=checkbox]').forEach((cb) => {
    const li = cb.parentElement; li.classList.add('task'); if (cb.checked) li.classList.add('done');
  });
  // callouts:  > [!type]± Title
  root.querySelectorAll('blockquote').forEach((bq) => {
    const p = bq.firstElementChild;
    if (!p || p.tagName !== 'P') return;
    const m = /^\s*\[!([\w-]+)\]([+-]?)[ \t]*([^\n<]*)(?:<br>\s*)?/i.exec(p.innerHTML);
    if (!m) return;
    const type = m[1].toLowerCase();
    const [color, icon] = CALLOUTS[type] || ['blue', '✎'];
    const box = document.createElement('div');
    box.className = 'callout' + (m[2] ? ' foldable' : '') + (m[2] === '-' ? ' folded' : '');
    box.dataset.c = color;
    const title = document.createElement('div');
    title.className = 'callout-title';
    title.innerHTML = `<span class="ico">${icon}</span><span>${m[3].trim() || esc(type[0].toUpperCase() + type.slice(1))}</span>`;
    const content = document.createElement('div');
    content.className = 'callout-content';
    p.innerHTML = p.innerHTML.slice(m[0].length);
    if (!p.innerHTML.trim()) p.remove();
    while (bq.firstChild) content.appendChild(bq.firstChild);
    box.append(title, content);
    bq.replaceWith(box);
  });
  // mermaid diagrams — the library is only loaded when a note uses it
  const blocks = root.querySelectorAll('pre > code.language-mermaid');
  if (blocks.length) {
    const nodes = [...blocks].map((code) => {
      const d = document.createElement('div'); d.className = 'mermaid'; d.textContent = code.textContent;
      code.parentElement.replaceWith(d); return d;
    });
    loadMermaid().then((m) => m.run({ nodes })).catch((e) => { console.error('Mermaid failed', e); toast('Could not draw a diagram: ' + e.message); });
  }
}

let mermaidP = null;
function loadMermaid() {
  if (!mermaidP) mermaidP = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'vendor/mermaid.min.js';
    s.onload = () => { window.mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: isDark() ? 'dark' : 'default' }); res(window.mermaid); };
    s.onerror = () => rej(new Error('mermaid library missing'));
    document.head.appendChild(s);
  });
  return mermaidP;
}

function scrollToSub(sub) {
  if (sub.startsWith('^')) {
    const id = sub.slice(1);
    const raw = V.notes[current] || '';
    const line = raw.split('\n').find((l) => l.trimEnd().endsWith('^' + id));
    if (line) {
      const text = line.replace(/\s\^[\w-]+\s*$/, '').replace(/[#>*_`[\]-]/g, '').trim().slice(0, 40);
      const el = [...g('note').querySelectorAll('p,li,td,blockquote')].find((e) => e.textContent.includes(text));
      if (el) { el.scrollIntoView({ block: 'center' }); flash(el); return; }
    }
  }
  const el = g(slug(sub));
  if (el) { el.scrollIntoView({ block: 'start' }); flash(el); } else toast('Heading not found: ' + sub);
}
function flash(el) { el.animate([{ background: 'var(--accent-bg)' }, { background: 'transparent' }], { duration: 1400 }); }

// ---------------- side panels ----------------
function snippetFor(src, target) {
  const names = [stem(target).toLowerCase(), target.toLowerCase()];
  const line = (V.notes[src] || '').split('\n').find((l) => { const ll = l.toLowerCase(); return names.some((n) => ll.includes(n)); });
  return line ? line.trim().slice(0, 160) : '';
}

function renderSide() {
  const art = g('note');
  const hs = [...art.querySelectorAll('h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]')];
  g('outline').innerHTML = hs.length
    ? hs.map((h) => `<a data-h="${esc(h.id)}" style="padding-left:${(+h.tagName[1] - 1) * 12 + 4}px">${esc(h.textContent)}</a>`).join('')
    : '<div class="muted small">No headings</div>';
  const bl = [...(V.back.get(current) || [])].sort((a, b) => stem(a).localeCompare(stem(b)));
  g('blCount').textContent = bl.length || '';
  g('backlinks').innerHTML = bl.length
    ? bl.map((s) => `<div class="bl" data-path="${esc(s)}"><div>${esc(stem(s))}</div><div class="s">${esc(snippetFor(s, current))}</div></div>`).join('')
    : '<div class="muted small">No notes link here</div>';
  const ol = [...(V.out.get(current) || [])].sort((a, b) => stem(a).localeCompare(stem(b)));
  g('olCount').textContent = ol.length || '';
  g('outlinks').innerHTML = ol.length
    ? ol.map((s) => `<div class="bl" data-path="${esc(s)}">${esc(stem(s))}</div>`).join('')
    : '<div class="muted small">No links</div>';
}

// ---------------- file tree ----------------
const openDirs = new Set();
function renderTree() {
  const filter = g('fileFilter').value.trim().toLowerCase();
  const notes = Object.keys(V.notes).filter((p) => !filter || p.toLowerCase().includes(filter));
  const root = { dirs: new Map(), files: [] };
  for (const p of notes) {
    const parts = p.split('/');
    let node = root;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!node.dirs.has(parts[i])) node.dirs.set(parts[i], { dirs: new Map(), files: [], path: parts.slice(0, i + 1).join('/') });
      node = node.dirs.get(parts[i]);
    }
    node.files.push(p);
  }
  const cmp = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  const draw = (node) => {
    let h = '<ul>';
    for (const name of [...node.dirs.keys()].sort(cmp)) {
      const d = node.dirs.get(name);
      const open = filter || openDirs.has(d.path);
      h += `<li class="dir${open ? '' : ' closed'}" data-dir="${esc(d.path)}"><div class="row"><span class="caret">▾</span><span class="nm">${esc(name)}</span></div>${draw(d)}</li>`;
    }
    for (const p of node.files.sort((a, b) => cmp(stem(a), stem(b)))) {
      h += `<li><div class="row file" data-path="${esc(p)}" title="${esc(p)}"><span class="caret"></span><span class="nm">${esc(stem(p))}</span></div></li>`;
    }
    return h + '</ul>';
  };
  g('tree').innerHTML = notes.length ? draw(root) : '<div class="muted small">No notes</div>';
  markTree();
}
function markTree() {
  if (current) dirOf(current).split('/').reduce((acc, seg) => { if (!seg) return acc; const d = acc ? acc + '/' + seg : seg; openDirs.add(d); return d; }, '');
  g('tree').querySelectorAll('li.dir').forEach((li) => li.classList.toggle('closed', !g('fileFilter').value && !openDirs.has(li.dataset.dir)));
  g('tree').querySelectorAll('.row.file').forEach((r) => r.classList.toggle('active', r.dataset.path === current));
  const a = g('tree').querySelector('.row.active');
  if (a) a.scrollIntoView({ block: 'nearest' });
}

// ---------------- search ----------------
function runSearch() {
  const q = g('searchInput').value.trim();
  const box = g('searchResults');
  if (!q) { box.innerHTML = ''; g('searchInfo').textContent = ''; return; }
  const tagM = /^tag:#?(\S+)$/i.exec(q);
  let hits = [];
  if (tagM) {
    const want = tagM[1].toLowerCase();
    const set = new Set();
    for (const [t, ps] of V.tags) if (t === want || t.startsWith(want + '/')) ps.forEach((p) => set.add(p));
    hits = [...set].map((p) => ({ p, s: '' }));
  } else {
    const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    for (const [p, text] of Object.entries(V.notes)) {
      const lt = text.toLowerCase(), lp = p.toLowerCase();
      if (!terms.every((t) => lt.includes(t) || lp.includes(t))) continue;
      const i = lt.indexOf(terms[0]);
      const s = i < 0 ? '' : text.slice(Math.max(0, i - 50), i + 110).replace(/\s+/g, ' ');
      hits.push({ p, s, score: terms.some((t) => stem(p).toLowerCase().includes(t)) ? 0 : 1 });
    }
    hits.sort((a, b) => a.score - b.score || stem(a.p).localeCompare(stem(b.p)));
  }
  g('searchInfo').textContent = hits.length + (hits.length === 1 ? ' note' : ' notes') + (hits.length > 300 ? ' (first 300 shown)' : '');
  const terms = tagM ? [] : q.toLowerCase().split(/\s+/).filter(Boolean);
  const hl = (s) => { let h = esc(s); for (const t of terms) h = h.replace(new RegExp(esc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`); return h; };
  box.innerHTML = hits.slice(0, 300).map(({ p, s }) =>
    `<div class="result" data-path="${esc(p)}"><div class="t">${hl(stem(p))}</div><div class="p">${esc(dirOf(p))}</div>${s ? `<div class="s">…${hl(s)}…</div>` : ''}</div>`).join('');
}

function renderTags() {
  const list = [...V.tags.entries()].sort((a, b) => b[1].size - a[1].size || a[0].localeCompare(b[0]));
  g('tagList').innerHTML = list.length
    ? list.map(([t, ps]) => `<div class="tagrow" data-tag="${esc(t)}"><span>#${esc(t)}</span><span class="count">${ps.size}</span></div>`).join('')
    : '<div class="muted small">No tags</div>';
}

function searchTag(t) {
  setTab('search');
  g('searchInput').value = 'tag:#' + t;
  runSearch();
  showLeft();
}

// ---------------- quick switcher ----------------
let swSel = 0, swItems = [];
function fuzzy(q, s) {
  // subsequence match; consecutive and word-start hits score higher
  let qi = 0, score = 0, run = 0; const pos = [];
  for (let i = 0; i < s.length && qi < q.length; i++) {
    if (s[i] === q[qi]) { pos.push(i); run++; score += run * 2 + (i === 0 || /[\s/_-]/.test(s[i - 1]) ? 5 : 0); qi++; } else run = 0;
  }
  return qi === q.length ? { score: score - s.length * 0.05, pos } : null;
}
function openSwitcher() {
  if (!V.name) return pickVault();
  g('switcher').hidden = false;
  g('swInput').value = '';
  swFilter();
  g('swInput').focus();
}
function swFilter() {
  const q = g('swInput').value.trim().toLowerCase();
  const all = Object.keys(V.notes);
  if (!q) {
    const recentHist = [...new Set(hist.slice().reverse())];
    swItems = [...recentHist, ...all.filter((p) => !recentHist.includes(p)).sort((a, b) => (V.mtimes[b] || 0) - (V.mtimes[a] || 0))].slice(0, 60).map((p) => ({ p, pos: [] }));
  } else {
    swItems = all.map((p) => { const n = stem(p).toLowerCase(); const r = fuzzy(q, n); const r2 = r ? null : fuzzy(q, p.toLowerCase()); return r ? { p, score: r.score + 10, pos: r.pos } : r2 ? { p, score: r2.score, pos: [] } : null; })
      .filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 60);
  }
  swSel = 0;
  drawSw();
}
function drawSw() {
  g('swList').innerHTML = swItems.length ? swItems.map(({ p, pos }, i) => {
    const n = stem(p); const set = new Set(pos);
    const name = [...n].map((ch, j) => (set.has(j) ? `<b>${esc(ch)}</b>` : esc(ch))).join('');
    return `<div class="switem${i === swSel ? ' sel' : ''}" data-i="${i}"><div>${name}</div><div class="p">${esc(dirOf(p))}</div></div>`;
  }).join('') : '<div class="muted small" style="padding:8px">No matching notes</div>';
  const sel = g('swList').querySelector('.sel');
  if (sel) sel.scrollIntoView({ block: 'nearest' });
}
function closeSwitcher() { g('switcher').hidden = true; }

// ---------------- vault loading ----------------
function loadVault(data, keepNote) {
  if (!data) return;
  V.name = data.name; V.files = data.files; V.notes = data.notes; V.mtimes = data.mtimes || {};
  buildIndex();
  g('vaultName').textContent = data.name;
  g('vaultName').title = data.root || '';
  renderTree(); renderTags();
  if (g('searchInput').value) runSearch();
  if (data.truncated) toast('Very large folder — only the first 50,000 files were read.');
  const target = data.open || (keepNote && V.notes[keepNote] != null ? keepNote : null);
  if (target) { current = null; openNote(target, '', { push: !keepNote }); return; }
  window.api.getSetting('lastNote:' + V.name).then((last) => {
    const first = [last, 'README.md', 'Home.md', 'index.md'].find((p) => p && V.notes[p] != null)
      || Object.keys(V.notes).sort()[0];
    hist.length = 0; hIdx = -1; current = null;
    if (first) openNote(first); else { g('note').hidden = true; g('welcome').hidden = false; toast('No Markdown files in this folder.'); }
  });
}

async function pickVault() {
  try { loadVault(await window.api.pickVault()); } catch (e) { toast('Could not open the folder: ' + e.message); }
}
async function reloadVault(quiet) {
  if (!V.name) return;
  try { loadVault(await window.api.reload(), current); if (!quiet) toast('Folder reloaded'); }
  catch (e) { toast('Reload failed: ' + e.message); }
}

// ---------------- chrome ----------------
function toast(msg) {
  const t = g('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}
function setTab(name) {
  document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
  document.querySelectorAll('.pane').forEach((p) => p.classList.toggle('on', p.id === 'pane-' + name));
  if (name === 'search') setTimeout(() => g('searchInput').focus(), 0);
}
const narrow = () => matchMedia('(max-width: 900px)').matches;
function toggleSide(side) {
  const L = g('layout');
  if (narrow()) { L.classList.toggle('show-' + side); L.classList.remove('show-' + (side === 'left' ? 'right' : 'left')); return; }
  L.classList.toggle('no-' + side);
  window.api.setSetting('hide-' + side, L.classList.contains('no-' + side));
}
function showLeft() { const L = g('layout'); if (narrow()) L.classList.add('show-left'); else L.classList.remove('no-left'); }
const isDark = () => document.documentElement.dataset.theme === 'dark';
function setTheme(t) { document.documentElement.dataset.theme = t; window.api.setSetting('theme', t); }
function updateNav() { g('btnBack').disabled = hIdx <= 0; g('btnFwd').disabled = hIdx >= hist.length - 1; }
function go(step) {
  const i = hIdx + step;
  if (i < 0 || i >= hist.length) return;
  hIdx = i; current = null;
  openNote(hist[i], '', { push: false });
}

// one click handler for every link-like element in the app
document.addEventListener('click', (e) => {
  const a = e.target.closest('a, [data-path], [data-tag], [data-h], [data-reveal], .callout.foldable > .callout-title, .row, [data-i]');
  if (!a) return;
  if (a.matches('.callout-title')) { a.parentElement.classList.toggle('folded'); return; }
  if (a.matches('[data-reveal]')) { window.api.reveal(current); return; }
  if (a.matches('[data-i]')) { const it = swItems[+a.dataset.i]; closeSwitcher(); if (it) openNote(it.p); return; }
  if (a.dataset.h) { e.preventDefault(); const h = g(a.dataset.h); if (h) h.scrollIntoView({ block: 'start' }); return; }
  if (a.dataset.tag) { e.preventDefault(); searchTag(a.dataset.tag); return; }
  if (a.dataset.missing != null) { e.preventDefault(); toast('This note does not exist yet: ' + a.dataset.missing); return; }
  if (a.dataset.path) { e.preventDefault(); openNote(a.dataset.path, a.dataset.sub || ''); return; }
  if (a.closest('li.dir') && a.matches('.row')) { const li = a.parentElement; const d = li.dataset.dir; if (openDirs.has(d)) openDirs.delete(d); else openDirs.add(d); li.classList.toggle('closed'); return; }
  if (a.tagName === 'A' && a.getAttribute('href')) { e.preventDefault(); window.api.openExternal(a.href); }
});
document.addEventListener('auxclick', (e) => { if (e.target.closest('a')) e.preventDefault(); });

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
g('btnOpen').onclick = g('btnOpen2').onclick = pickVault;
g('btnReload').onclick = () => reloadVault(false);
g('btnTheme').onclick = () => setTheme(isDark() ? 'light' : 'dark');
g('btnLeft').onclick = () => toggleSide('left');
g('btnRight').onclick = () => toggleSide('right');
g('btnBack').onclick = () => go(-1);
g('btnFwd').onclick = () => go(1);
g('btnSwitch').onclick = openSwitcher;
g('fileFilter').oninput = renderTree;
let sT; g('searchInput').oninput = () => { clearTimeout(sT); sT = setTimeout(runSearch, 150); };
g('swInput').oninput = swFilter;
g('swInput').onkeydown = (e) => {
  if (e.key === 'ArrowDown') { swSel = Math.min(swSel + 1, swItems.length - 1); drawSw(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { swSel = Math.max(swSel - 1, 0); drawSw(); e.preventDefault(); }
  else if (e.key === 'Enter') { const it = swItems[swSel]; closeSwitcher(); if (it) openNote(it.p); }
};
g('switcher').onclick = (e) => { if (e.target === g('switcher')) closeSwitcher(); };
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeSwitcher(); g('layout').classList.remove('show-left', 'show-right'); }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); openSwitcher(); }
});
window.addEventListener('mouseup', (e) => { if (e.button === 3) go(-1); if (e.button === 4) go(1); });

window.api.onMenu((cmd) => {
  ({
    open: pickVault, reload: () => reloadVault(false), print: () => window.print(), switcher: openSwitcher,
    search: () => { setTab('search'); showLeft(); }, back: () => go(-1), forward: () => go(1),
    'toggle-left': () => toggleSide('left'), 'toggle-right': () => toggleSide('right'),
    theme: () => setTheme(isDark() ? 'light' : 'dark'),
    'pending-open': async () => loadVault(await window.api.lastVault()),
  }[cmd] || (() => {}))();
});
// files changed on disk (edited in Obsidian, VS Code, synced by OneDrive…)
let rT;
window.api.onChanged(() => { clearTimeout(rT); rT = setTimeout(() => reloadVault(true), 300); });

// ---------------- start ----------------
(async function boot() {
  const theme = await window.api.getSetting('theme');
  document.documentElement.dataset.theme = theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  if (await window.api.getSetting('hide-left')) g('layout').classList.add('no-left');
  if (await window.api.getSetting('hide-right')) g('layout').classList.add('no-right');
  updateNav();
  const recent = await window.api.recent();
  g('recent').innerHTML = recent.length
    ? '<div class="muted small" style="margin:18px 0 6px">Recent folders</div>' + recent.map((r) => `<a class="recent-item" data-recent="${esc(r)}">${esc(r)}</a>`).join('')
    : '';
  g('recent').addEventListener('click', async (e) => {
    const a = e.target.closest('[data-recent]'); if (!a) return;
    e.stopPropagation();
    try { loadVault(await window.api.openVault(a.dataset.recent)); } catch (err) { toast('Could not open: ' + err.message); }
  }, true);
  try { loadVault(await window.api.lastVault()); }
  catch (e) { toast('Could not reopen the last folder: ' + e.message); }
})();

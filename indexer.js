// MQA Notes — indexer (worker thread).
// Owns everything that scales with the vault size so neither the main
// process nor the window has to hold 200,000 notes:
//   • walks the folder, reads and parses notes (links, tags);
//   • keeps a per-vault cache on disk so a reopen only re-reads changed files;
//   • holds a lower-cased copy of every note for full-text search;
//   • answers search / snippet requests and incremental updates.
// The window only ever receives the compact snapshot built by snapshot().
'use strict';
const { parentPort, workerData } = require('worker_threads');
const fs = require('fs');
const path = require('path');
const v8 = require('v8');
const crypto = require('crypto');
const Core = require('./src/core.js');

const MD_EXT = new Set(['.md', '.markdown']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash']);
const MAX_FILES = 1_000_000;
const CACHE_VERSION = 3;
const SEARCH_BUDGET = 1.5 * 1024 ** 3; // bytes of lower-cased text kept for search
const IO = 64;                         // concurrent file operations
const cacheDir = workerData.cacheDir;

let S = null; // state of the open vault

const isMd = (f) => MD_EXT.has(path.extname(f).toLowerCase());
const now = () => Number(process.hrtime.bigint() / 1000000n);
const progress = (phase, done, total) => parentPort.postMessage({ type: 'progress', phase, done, total });

// Run fn over items with at most `n` in flight.
async function pool(items, n, fn) {
  let i = 0;
  const run = async () => { while (i < items.length) { const k = i++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, run));
}

// Breadth-first walk with parallel readdir: much faster than a recursive
// await-per-folder on network or OneDrive disks.
async function walk(root) {
  const files = [];
  let dirs = [''];
  while (dirs.length && files.length < MAX_FILES) {
    const next = [];
    await pool(dirs, IO, async (rel) => {
      let ents;
      try { ents = await fs.promises.readdir(rel ? path.join(root, rel) : root, { withFileTypes: true }); }
      catch (e) { console.warn('Skip unreadable folder', rel, e.message); return; }
      for (const ent of ents) {
        if (ent.name.startsWith('.') || SKIP_DIRS.has(ent.name)) continue;
        const r = rel ? rel + '/' + ent.name : ent.name;
        if (ent.isDirectory()) next.push(r);
        else if (ent.isFile() && files.length < MAX_FILES) files.push(r);
      }
    });
    dirs = next;
  }
  // parallel readdir finishes in any order; a stable order lets a reopen
  // recognise an unchanged folder and reuse the cached link graph
  return files.sort();
}

// ---------------- cache on disk ----------------
const cacheFile = (root) => path.join(cacheDir, crypto.createHash('sha1').update(root.toLowerCase()).digest('hex').slice(0, 16) + '.bin');
function loadCache(root) {
  try {
    const c = v8.deserialize(fs.readFileSync(cacheFile(root)));
    if (c.version === CACHE_VERSION && c.root === root) return { meta: new Map(c.entries), snap: c.snap };
  } catch { /* no cache yet */ }
  return { meta: new Map(), snap: null };
}
let saveTimer = null;
function saveCache(soon) {
  clearTimeout(saveTimer);
  const doSave = () => {
    if (!S) return;
    try {
      fs.mkdirSync(cacheDir, { recursive: true });
      const entries = [];
      for (const [p, m] of S.meta) entries.push([p, m]);
      const tmp = cacheFile(S.root) + '.tmp';
      fs.writeFileSync(tmp, v8.serialize({ version: CACHE_VERSION, root: S.root, entries, snap: S.snap }));
      fs.renameSync(tmp, cacheFile(S.root));
    } catch (e) { console.warn('Could not save index cache:', e.message); }
  };
  if (soon) saveTimer = setTimeout(doSave, soon); else doSave();
}

// ---------------- reading ----------------
// meta entry: { mtime, size, links: string[], tags: string[] }
function keepText(p, text) {
  const old = S.text.get(p);
  if (old) S.textBytes -= old.length;
  if (S.textBytes >= SEARCH_BUDGET) { S.text.delete(p); S.textFull = false; return; }
  const b = Buffer.from(text.toLowerCase(), 'utf8');
  S.text.set(p, b);
  S.textBytes += b.length;
}

async function readNote(p) {
  const abs = path.join(S.root, p);
  const [text, st] = await Promise.all([fs.promises.readFile(abs, 'utf8'), fs.promises.stat(abs)]);
  const { links, tags } = Core.parseNote(text);
  S.meta.set(p, { mtime: st.mtimeMs, size: st.size, links, tags });
  keepText(p, text);
}

async function open(root) {
  const t0 = now();
  if (S && S.root !== root) saveCache();
  S = { root, name: path.basename(root), files: [], meta: new Map(), text: new Map(), textBytes: 0, textFull: true, textReady: false, gen: (S ? S.gen : 0) + 1 };
  const gen = S.gen;
  progress('scan', 0, 0);
  S.files = await walk(root);
  const t1 = now();
  const md = S.files.filter(isMd);
  const cache = loadCache(root);

  // Fast path: same file list as last time → show the cached graph at once,
  // then look for edits in the background (like Obsidian's metadata cache).
  const cs = cache.snap;
  if (cs && cs.files.length === S.files.length && cs.files.every((f, i) => f === S.files[i]) && md.every((p) => cache.meta.has(p))) {
    S.meta = cache.meta;
    resolveAll();
    S.snap = cs;
    S.timing = { walk: t1 - t0, cached: true, files: S.files.length, notes: md.length };
    cs.timing = S.timing;
    verify(gen, md).then(() => fillSearchText(gen));
    return cs;
  }

  // stat every note; unchanged notes keep their cached parse
  const stale = [];
  let done = 0;
  await pool(md, IO, async (p) => {
    try {
      const st = await fs.promises.stat(path.join(root, p));
      const c = cache.meta.get(p);
      if (c && c.mtime === st.mtimeMs && c.size === st.size) S.meta.set(p, c);
      else stale.push(p);
    } catch { /* vanished meanwhile */ }
    if (++done % 2000 === 0) progress('check', done, md.length);
  });
  const t2 = now();
  done = 0;
  await pool(stale, IO, async (p) => {
    try { await readNote(p); } catch (e) { console.warn('Could not read', p, e.message); }
    if (++done % 1000 === 0) progress('read', done, stale.length);
  });
  const t3 = now();
  resolveAll();
  const t4 = now();
  S.timing = { walk: t1 - t0, stat: t2 - t1, read: t3 - t2, resolve: t4 - t3, files: S.files.length, notes: md.length, reread: stale.length };
  const snap = snapshot();
  S.timing.snapshot = now() - t4;
  if (stale.length) saveCache(2000);
  // Notes that came from the cache still need their text for search:
  // fill it in the background so the window can show the vault right away.
  fillSearchText(gen);
  return snap;
}

// Background check after a fast open: stat every note and re-read the ones
// that changed while the app was closed; the window gets them as an update.
async function verify(gen, md) {
  const t0 = now();
  const changed = [];
  let done = 0;
  await pool(md, IO, async (p) => {
    if (!S || S.gen !== gen) return;
    try {
      const st = await fs.promises.stat(path.join(S.root, p));
      const m = S.meta.get(p);
      if (!m || m.mtime !== st.mtimeMs || m.size !== st.size) changed.push(p);
    } catch { changed.push(p); }
    if (++done % 5000 === 0) progress('check', done, md.length);
  });
  if (!S || S.gen !== gen) return;
  progress('check', md.length, md.length);
  S.timing.verify = now() - t0;
  if (changed.length) {
    const res = await update(changed);
    if (res && S.gen === gen) parentPort.postMessage({ type: 'changed', result: res });
  }
}

async function fillSearchText(gen) {
  const missing = [...S.meta.keys()].filter((p) => !S.text.has(p));
  let done = 0;
  const t0 = now();
  await pool(missing, IO / 2, async (p) => {
    if (!S || S.gen !== gen || S.textBytes >= SEARCH_BUDGET) return;
    try { keepText(p, await fs.promises.readFile(path.join(S.root, p), 'utf8')); } catch { /* ignore */ }
    if (++done % 2000 === 0) progress('search-index', done, missing.length);
  });
  if (!S || S.gen !== gen) return;
  if (missing.length && S.textBytes >= SEARCH_BUDGET) S.textFull = false;
  S.textReady = true;
  S.timing.searchFill = now() - t0;
  progress('search-index', missing.length, missing.length);
  parentPort.postMessage({ type: 'search-ready', full: S.textFull, bytes: S.textBytes, ms: S.timing.searchFill });
}

// ---------------- resolution ----------------
function resolveAll() {
  S.index = new Map();
  S.files.forEach((p, i) => S.index.set(p, i));
  S.byBase = Core.buildByBase(S.files);
  const resolve = Core.makeResolver((p) => S.index.has(p), S.byBase);
  // The same link text written in the same folder always resolves the same
  // way, and a big library repeats its links a lot: memoise per folder.
  const memo = new Map();
  S.resolveIdx = (raw, from) => {
    const key = Core.dirOf(from) + '\u0000' + raw;
    let j = memo.get(key);
    if (j === undefined) {
      const r = resolve(raw, from);
      j = r && isMd(r) ? S.index.get(r) : -1;
      if (j === undefined) j = -1;
      memo.set(key, j);
    }
    return j;
  };
}

// Compact, transferable picture of the vault for the window.
function snapshot() {
  const files = S.files;
  const n = files.length;
  const mtimes = new Float64Array(n);
  const edges = [];
  const tagMap = new Map();
  for (let i = 0; i < n; i++) {
    const p = files[i];
    const m = S.meta.get(p);
    if (!m) continue;
    mtimes[i] = m.mtime;
    const start = edges.length;
    for (const raw of m.links) {
      const j = S.resolveIdx(raw, p);
      if (j < 0 || j === i) continue;
      let dup = false;
      for (let k = start + 1; k < edges.length; k += 2) if (edges[k] === j) { dup = true; break; }
      if (!dup) edges.push(i, j);
    }
    for (const t of m.tags) {
      const k = t.toLowerCase();
      let arr = tagMap.get(k);
      if (!arr) tagMap.set(k, (arr = []));
      arr.push(i);
    }
  }
  const tagNames = [...tagMap.keys()];
  const tagOff = new Uint32Array(tagNames.length + 1);
  let total = 0;
  tagNames.forEach((t, k) => { tagOff[k] = total; total += tagMap.get(t).length; });
  tagOff[tagNames.length] = total;
  const tagFiles = new Uint32Array(total);
  tagNames.forEach((t, k) => tagFiles.set(tagMap.get(t), tagOff[k]));
  S.snap = {
    root: S.root, name: S.name, files, mtimes, edges: Uint32Array.from(edges),
    tagNames, tagOff, tagFiles, truncated: files.length >= MAX_FILES, timing: S.timing,
  };
  return S.snap;
}

// ---------------- incremental updates ----------------
async function update(changed) {
  if (!S) return null;
  const gen = S.gen;
  let setChanged = false;
  const touched = [];
  await pool([...new Set(changed)], IO, async (p) => {
    const abs = path.join(S.root, p);
    let st = null;
    try { st = await fs.promises.stat(abs); } catch { /* deleted */ }
    if (S.gen !== gen) return;
    if (!st) {
      // a deleted file, or a deleted folder (drop everything below it)
      const pre = p + '/';
      const gone = S.files.filter((f) => f === p || f.startsWith(pre));
      if (gone.length) {
        const g = new Set(gone);
        S.files = S.files.filter((f) => !g.has(f));
        gone.forEach((f) => { S.meta.delete(f); const b = S.text.get(f); if (b) { S.textBytes -= b.length; S.text.delete(f); } touched.push(f); });
        setChanged = true;
      }
      return;
    }
    if (st.isDirectory()) {
      // a new or renamed folder: pick up whatever is inside it
      const inner = (await walk(abs)).map((f) => p + '/' + f);
      const have = new Set(S.files);
      for (const f of inner) {
        if (have.has(f)) continue;
        S.files.push(f); setChanged = true;
        if (isMd(f)) { try { await readNote(f); touched.push(f); } catch { /* ignore */ } }
      }
      return;
    }
    if (!S.index.has(p)) { S.files.push(p); setChanged = true; }
    if (isMd(p)) {
      const m = S.meta.get(p);
      if (m && m.mtime === st.mtimeMs && m.size === st.size) return;
      try { await readNote(p); touched.push(p); } catch { /* locked while syncing — next event retries */ }
    }
  });
  if (S.gen !== gen) return null;
  if (!touched.length && !setChanged) return null;
  if (setChanged) { S.files.sort(); resolveAll(); }
  saveCache(10000);
  return { snapshot: snapshot(), changed: touched };
}

// ---------------- search ----------------
// Lower-cased byte search over every note: Buffer.indexOf is memchr-fast,
// so scanning a few hundred MB per query stays well under a second.
async function search(q, limit) {
  if (!S) return { total: 0, hits: [] };
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return { total: 0, hits: [] };
  const bt = terms.map((t) => Buffer.from(t, 'utf8'));
  const found = [];
  for (const [p, b] of S.text) {
    const lp = p.toLowerCase();
    let ok = true, first = -1;
    for (let k = 0; k < bt.length; k++) {
      const i = b.indexOf(bt[k]);
      if (i < 0 && !lp.includes(terms[k])) { ok = false; break; }
      if (k === 0) first = i;
    }
    if (!ok) continue;
    const st = Core.stem(p).toLowerCase();
    found.push({ p, score: terms.some((t) => st.includes(t)) ? 0 : 1, first });
  }
  found.sort((a, b) => a.score - b.score || Core.stem(a.p).localeCompare(Core.stem(b.p)));
  const top = found.slice(0, limit);
  // snippets come from the original file so they keep their case
  await pool(top, IO, async (h) => {
    if (h.first < 0) { h.s = ''; return; }
    try {
      const text = await fs.promises.readFile(path.join(S.root, h.p), 'utf8');
      const i = text.toLowerCase().indexOf(terms[0]);
      h.s = i < 0 ? '' : text.slice(Math.max(0, i - 50), i + 110).replace(/\s+/g, ' ');
    } catch { h.s = ''; }
  });
  return {
    total: found.length,
    hits: top.map(({ p, s }) => ({ p, s })),
    partial: !S.textReady || !S.textFull,
    indexed: S.text.size, notes: S.meta.size,
  };
}

// First line in each source note that mentions the target (for backlinks).
async function snippets(target, sources) {
  const names = [Core.stem(target).toLowerCase(), target.toLowerCase()];
  const out = {};
  await pool(sources, IO, async (src) => {
    try {
      const text = await fs.promises.readFile(path.join(S.root, src), 'utf8');
      const line = text.split('\n').find((l) => { const ll = l.toLowerCase(); return names.some((n) => ll.includes(n)); });
      out[src] = line ? line.trim().slice(0, 160) : '';
    } catch { out[src] = ''; }
  });
  return out;
}

// ---------------- message loop ----------------
const handlers = {
  open: ({ root }) => open(root),
  update: ({ changed }) => update(changed),
  search: ({ q, limit }) => search(q, limit || 300),
  snippets: ({ target, sources }) => snippets(target, sources),
  flush: () => { saveCache(); return true; },
};
parentPort.on('message', async (msg) => {
  const { id, cmd, args } = msg;
  try {
    const result = await handlers[cmd](args || {});
    parentPort.postMessage({ id, result });
  } catch (e) {
    parentPort.postMessage({ id, error: e.message || String(e) });
  }
});

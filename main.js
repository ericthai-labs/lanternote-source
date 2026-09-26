// MQA Notes — main process.
// Owns the file system: picks the vault folder, reads it, watches it, and
// serves attachments to the window through the vault:// protocol.
const { app, BrowserWindow, dialog, ipcMain, shell, protocol, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { Worker } = require('worker_threads');
const crypto = require('crypto');

const MD_EXT = new Set(['.md', '.markdown']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash']);

let win = null;
let vaultRoot = null;
let watcher = null;
let pendingOpen = null; // file passed on the command line / "Open with"

// ---------- settings (userData/settings.json) ----------
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
function readSettings() {
  try { return JSON.parse(fs.readFileSync(settingsFile(), 'utf8')); } catch { return {}; }
}
function writeSettings(s) {
  try { fs.writeFileSync(settingsFile(), JSON.stringify(s, null, 2)); }
  catch (e) { console.error('Could not save settings:', e.message); }
}
function setSetting(k, v) { const s = readSettings(); s[k] = v; writeSettings(s); }

// ---------- vault reading ----------
// All the heavy lifting (walk, parse, cache, search) happens in indexer.js on
// a worker thread; this process only relays requests and watches the folder.
const toPosix = (p) => p.split(path.sep).join('/');
let indexer = null;
let seq = 0;
const waits = new Map();
function startIndexer() {
  indexer = new Worker(path.join(__dirname, 'indexer.js'), { workerData: { cacheDir: path.join(app.getPath('userData'), 'index-cache') } });
  indexer.on('message', (m) => {
    if (m.type) { if (win && !win.isDestroyed()) win.webContents.send('index:event', m); return; }
    const w = waits.get(m.id); if (!w) return;
    waits.delete(m.id);
    if (m.error) w.rej(new Error(m.error)); else w.res(m.result);
  });
  indexer.on('error', (e) => console.error('Indexer crashed:', e));
  indexer.on('exit', (code) => {
    for (const w of waits.values()) w.rej(new Error('indexer stopped (' + code + ')'));
    waits.clear();
    indexer = null;
  });
}
function ask(cmd, args) {
  if (!indexer) startIndexer();
  return new Promise((res, rej) => { const id = ++seq; waits.set(id, { res, rej }); indexer.postMessage({ id, cmd, args }); });
}

// ---------- map layout (layout-worker.js) ----------
// Positions are cached per graph: the key is a hash of the links, the folder
// groups and the hub setting, so an unchanged vault reopens its map at once.
let layoutWorker = null;
let lseq = 0;
const lwaits = new Map();
function askLayout(msg, transfer) {
  if (!layoutWorker) {
    layoutWorker = new Worker(path.join(__dirname, 'layout-worker.js'));
    layoutWorker.on('message', (m) => {
      if (m.type === 'progress') { if (win && !win.isDestroyed()) win.webContents.send('index:event', { ...m, type: 'progress', phase: 'layout-' + m.phase }); return; }
      const w = lwaits.get(m.id); if (!w) return;
      lwaits.delete(m.id);
      if (m.error) w.rej(new Error(m.error)); else w.res(m.result);
    });
    layoutWorker.on('exit', () => { for (const w of lwaits.values()) w.rej(new Error('layout stopped')); lwaits.clear(); layoutWorker = null; });
  }
  return new Promise((res, rej) => { const id = ++lseq; lwaits.set(id, { res, rej }); layoutWorker.postMessage({ id, ...msg }, transfer || []); });
}
const LAYOUT_VERSION = 1;
const layoutFile = (a) => path.join(app.getPath('userData'), 'layout-cache', crypto.createHash('sha1')
  .update(`v${LAYOUT_VERSION}|${a.N}|${a.hubCap}|`)
  .update(Buffer.from(a.edges.buffer, a.edges.byteOffset, a.edges.byteLength))
  .update(Buffer.from(a.group.buffer, a.group.byteOffset, a.group.byteLength))
  .digest('hex').slice(0, 20) + '.bin');
async function putLayout(file, pos) {
  const dir = path.dirname(file);
  await fs.promises.mkdir(dir, { recursive: true });
  // keep only the newest few maps
  const old = (await fs.promises.readdir(dir)).filter((f) => f.endsWith('.bin'));
  if (old.length > 6) {
    const st = await Promise.all(old.map(async (f) => [f, (await fs.promises.stat(path.join(dir, f))).mtimeMs]));
    st.sort((x, y) => x[1] - y[1]);
    for (const [f] of st.slice(0, old.length - 6)) await fs.promises.rm(path.join(dir, f), { force: true });
  }
  await fs.promises.writeFile(file, Buffer.from(pos.buffer, pos.byteOffset, pos.byteLength));
}
ipcMain.handle('graph:putLayout', async (_e, a) => putLayout(layoutFile(a), a.pos));
ipcMain.handle('graph:layout', async (_e, a) => {
  const file = layoutFile(a);
  if (!a.noCache) {
    try {
      const b = await fs.promises.readFile(file);
      if (b.length === a.N * 8) return { pos: new Float32Array(b.buffer, b.byteOffset, a.N * 2).slice(), cached: true };
    } catch { /* not cached yet */ }
  }
  const res = await askLayout({ cmd: 'layout', N: a.N, edges: a.edges, group: a.group, hubCap: a.hubCap });
  if (!a.noCache) {
    try { await putLayout(file, res.pos); } catch (e) { console.warn('Could not cache the map layout:', e.message); }
  }
  return { ...res, cached: false };
});
ipcMain.handle('graph:raster', async (_e, a) => askLayout({ cmd: 'raster', ...a }));

function watchVault(root) {
  if (watcher) { try { watcher.close(); } catch {} watcher = null; }
  let timer = null;
  const changed = new Set();
  try {
    watcher = fs.watch(root, { recursive: true }, (_ev, file) => {
      if (!file) return;
      const f = toPosix(String(file));
      if (f.split('/').some((seg) => seg.startsWith('.') || SKIP_DIRS.has(seg))) return;
      changed.add(f);
      clearTimeout(timer);
      // OneDrive can touch thousands of files in a burst: wait for quiet.
      timer = setTimeout(async () => {
        const list = [...changed]; changed.clear();
        try {
          const res = await ask('update', { changed: list });
          if (res && win && !win.isDestroyed()) win.webContents.send('vault:changed', res);
        } catch (e) { console.warn('Update failed:', e.message); }
      }, 700);
    });
  } catch (e) {
    console.warn('File watching unavailable:', e.message); // the Reload button still works
  }
}

async function openVault(dir, openFile) {
  const root = path.resolve(dir);
  const st = await fs.promises.stat(root);
  if (!st.isDirectory()) throw new Error('Not a folder: ' + root);
  vaultRoot = root;
  const data = await ask('open', { root });
  watchVault(root);
  const s = readSettings();
  s.lastVault = root;
  s.recent = [root, ...(s.recent || []).filter((r) => r !== root)].slice(0, 8);
  writeSettings(s);
  if (win) win.setTitle('MQA Notes — ' + data.name);
  if (openFile) data.open = toPosix(path.relative(root, openFile));
  return data;
}

// Resolve a vault-relative path and refuse anything that escapes the vault.
function insideVault(rel) {
  if (!vaultRoot) return null;
  const abs = path.resolve(vaultRoot, rel);
  const r = path.relative(vaultRoot, abs);
  if (r.startsWith('..') || path.isAbsolute(r)) return null;
  return abs;
}

// ---------- IPC ----------
ipcMain.handle('vault:pick', async () => {
  const res = await dialog.showOpenDialog(win, { title: 'Open a notes folder', properties: ['openDirectory'] });
  if (res.canceled || !res.filePaths[0]) return null;
  return openVault(res.filePaths[0]);
});
ipcMain.handle('vault:open', async (_e, dir) => openVault(dir));
ipcMain.handle('vault:reload', async () => (vaultRoot ? ask('open', { root: vaultRoot }) : null));
ipcMain.handle('note:read', async (_e, rel) => {
  const abs = insideVault(rel);
  if (!abs) throw new Error('outside the folder');
  return fs.promises.readFile(abs, 'utf8');
});
ipcMain.handle('index:search', async (_e, q, limit) => ask('search', { q, limit }));
ipcMain.handle('index:snippets', async (_e, target, sources) => ask('snippets', { target, sources }));
ipcMain.handle('vault:last', async () => {
  if (pendingOpen) {
    const f = pendingOpen; pendingOpen = null;
    return openVault(path.dirname(f), f);
  }
  const last = readSettings().lastVault;
  if (last && fs.existsSync(last)) return openVault(last);
  return null;
});
ipcMain.handle('vault:recent', async () => (readSettings().recent || []).filter((r) => fs.existsSync(r)));
ipcMain.handle('file:reveal', async (_e, rel) => { const abs = insideVault(rel); if (abs) shell.showItemInFolder(abs); });
ipcMain.handle('shell:external', async (_e, url) => {
  if (/^(https?|mailto):/i.test(url)) await shell.openExternal(url);
});
ipcMain.handle('settings:get', async (_e, k) => readSettings()[k]);
ipcMain.handle('settings:set', async (_e, k, v) => setSetting(k, v));

// ---------- window ----------
protocol.registerSchemesAsPrivileged([
  { scheme: 'vault', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function buildMenu() {
  const send = (cmd) => () => win && win.webContents.send('menu', cmd);
  const isMac = process.platform === 'darwin';
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    ...(isMac ? [{ role: 'appMenu' }] : []),
    { label: 'File', submenu: [
      { label: 'Open folder…', accelerator: 'CmdOrCtrl+Shift+O', click: send('open') },
      { label: 'Reload folder', accelerator: 'CmdOrCtrl+R', click: send('reload') },
      { type: 'separator' },
      { label: 'Print / Save as PDF…', accelerator: 'CmdOrCtrl+P', click: send('print') },
      { type: 'separator' },
      isMac ? { role: 'close' } : { role: 'quit' },
    ] },
    { label: 'Go', submenu: [
      { label: 'Quick open…', accelerator: 'CmdOrCtrl+O', click: send('switcher') },
      { label: 'Search in all notes', accelerator: 'CmdOrCtrl+Shift+F', click: send('search') },
      { label: 'Graph of all notes', accelerator: 'CmdOrCtrl+G', click: send('graph') },
      { label: 'Graph around this note', accelerator: 'CmdOrCtrl+Shift+G', click: send('graph-local') },
      { label: 'Back', accelerator: 'Alt+Left', click: send('back') },
      { label: 'Forward', accelerator: 'Alt+Right', click: send('forward') },
    ] },
    { label: 'View', submenu: [
      { label: 'Toggle file panel', accelerator: 'CmdOrCtrl+\\', click: send('toggle-left') },
      { label: 'Toggle outline panel', accelerator: 'CmdOrCtrl+Shift+\\', click: send('toggle-right') },
      { label: 'Toggle dark mode', accelerator: 'CmdOrCtrl+Shift+D', click: send('theme') },
      { type: 'separator' },
      { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' },
      { type: 'separator' },
      { role: 'toggleDevTools' },
    ] },
  ]));
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 420, minHeight: 360,
    title: 'MQA Notes',
    backgroundColor: '#1e1e1e',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  // Links never navigate the app window away; web links open in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file:')) { e.preventDefault(); if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); }
  });
  win.loadFile(path.join(__dirname, 'src', 'index.html'));
}

function argFile(argv) {
  const f = argv.slice(1).find((a) => !a.startsWith('-') && MD_EXT.has(path.extname(a).toLowerCase()) && fs.existsSync(a));
  return f ? path.resolve(f) : null;
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  pendingOpen = argFile(process.argv);
  app.on('second-instance', (_e, argv) => {
    const f = argFile(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (f) { pendingOpen = f; win.webContents.send('menu', 'pending-open'); }
    }
  });
  app.on('open-file', (e, f) => { e.preventDefault(); pendingOpen = f; if (win) win.webContents.send('menu', 'pending-open'); });

  app.whenReady().then(() => {
    protocol.handle('vault', (req) => {
      const u = new URL(req.url);
      const abs = insideVault(decodeURIComponent(u.pathname.replace(/^\//, '')));
      if (!abs) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(abs).toString());
    });
    buildMenu();
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
  // let the indexer write its cache before the process goes away
  let flushed = false;
  app.on('before-quit', (e) => {
    if (flushed || !indexer) return;
    e.preventDefault(); flushed = true;
    Promise.race([ask('flush'), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}).finally(() => app.quit());
  });
}

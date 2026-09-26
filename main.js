// MQA Notes — main process.
// Owns the file system: picks the vault folder, reads it, watches it, and
// serves attachments to the window through the vault:// protocol.
const { app, BrowserWindow, dialog, ipcMain, shell, protocol, net, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const MD_EXT = new Set(['.md', '.markdown']);
const SKIP_DIRS = new Set(['node_modules', '.git', '.obsidian', '.trash']);
const MAX_FILES = 50000;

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
const toPosix = (p) => p.split(path.sep).join('/');

async function walk(dir, rel, out) {
  let entries;
  try { entries = await fs.promises.readdir(dir, { withFileTypes: true }); }
  catch (e) { console.warn('Skip unreadable folder', dir, e.message); return; }
  for (const ent of entries) {
    if (out.length >= MAX_FILES) return;
    if (ent.name.startsWith('.') || SKIP_DIRS.has(ent.name)) continue;
    const r = rel ? rel + '/' + ent.name : ent.name;
    if (ent.isDirectory()) await walk(path.join(dir, ent.name), r, out);
    else if (ent.isFile()) out.push(r);
  }
}

async function readVault(root) {
  const files = [];
  await walk(root, '', files);
  const notes = {};
  const mtimes = {};
  const md = files.filter((f) => MD_EXT.has(path.extname(f).toLowerCase()));
  // Read in batches so a big vault does not open thousands of handles at once.
  for (let i = 0; i < md.length; i += 64) {
    await Promise.all(md.slice(i, i + 64).map(async (f) => {
      const abs = path.join(root, f);
      try {
        const [text, st] = await Promise.all([fs.promises.readFile(abs, 'utf8'), fs.promises.stat(abs)]);
        notes[f] = text;
        mtimes[f] = st.mtimeMs;
      } catch (e) { console.warn('Could not read', f, e.message); }
    }));
  }
  return { root, name: path.basename(root), files, notes, mtimes, truncated: files.length >= MAX_FILES };
}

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
      timer = setTimeout(() => {
        if (win && !win.isDestroyed()) win.webContents.send('vault:changed', { files: [...changed] });
        changed.clear();
      }, 400);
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
  const data = await readVault(root);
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
ipcMain.handle('vault:reload', async () => (vaultRoot ? readVault(vaultRoot) : null));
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
}

// Screenshots for the user guide and adverts, taken on the made-up vault
// from scripts/make-demo-vault.js (never on a real one):
//   node scripts/make-demo-vault.js E:/lumen-demo-vault
//   node scripts/drive.js E:/lumen-demo-vault scripts/shots.js <out folder>
// Guide pictures are 1440x900; advert pictures (ad-*) 1920x1080 and 1080x1080.
const view = async (w, h) => { await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }); await sleep(600); };
const panels = (on) => ev(`g('layout').classList.toggle('no-left', ${!on}); g('layout').classList.toggle('no-right', ${!on})`);
const dvDone = "![...document.querySelectorAll('.dv')].some(b => b.isConnected && b.offsetParent && /Running|index/i.test(b.textContent))";
const hoverNote = async (rel) => {
  await ev(`(() => { const i = CC.sky.data.notes.indexOf(${JSON.stringify(rel)}); const [x, y] = CC.sky.screenOf(i); const r = g('ccSky').getBoundingClientRect(); g('ccSky').dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + x, clientY: r.top + y, bubbles: true })); })()`);
  await sleep(500);
};
const zoomTo = (rel, z) => ev(`(() => { const i = CC.sky.data.notes.indexOf(${JSON.stringify(rel)}); const [x, y] = CC.sky.screenOf(i); CC.sky.zoomAt(${z}, x, y); const [x2, y2] = CC.sky.screenOf(i); const r = g('ccSky').getBoundingClientRect(); CC.sky.zoomAt(${z}, x2, y2); })()`);

await until("typeof V !== 'undefined' && V.notes.length > 1000", 240000);
// wait for the text index, so the status bar shows the counts, not progress
await until("/ notes · /.test(g('status').textContent)", 600000);
await ev("Prefs.set('theme', 'dark'); Prefs.set('ccBackground', 'moving'); Prefs.set('dvDateFormat', 'dd/MM/yyyy')");
await ev("Ed.toggleTo('read')");
await view(1440, 900);
await panels(true);

// 1 main window
await ev("openNote('Welcome.md')"); await until("current === 'Welcome.md'", 10000); await sleep(800);
await shot('g01-giao-dien');
// 2 quick open
await ev("openSwitcher(); g('swInput').value = 'amber harbor'; swFilter()"); await sleep(500);
await shot('g02-mo-nhanh');
await ev('closeSwitcher()');
// 3 search (wait for the text index)
await ev("setTab('search'); g('searchInput').value = 'river pattern season'; runSearch()");
await until("/notes?/.test(g('searchInfo').textContent) && !/not complete|Searching/.test(g('searchInfo').textContent)", 240000);
await ev('runSearch()'); await sleep(800);
await shot('g03-tim-kiem');
await ev("setTab('files')");
// 4 editing
const proj = await ev("V.notes.find(p => p.startsWith('01-Projects/'))");
await ev(`openNote(${JSON.stringify(proj)})`); await ev("Ed.toggleTo('edit')"); await sleep(1500);
await shot('g04-soan-thao');
await ev("Ed.toggleTo('read')");
// 5 canvas
await ev("openNote('Ideas board.canvas')"); await until("CanvasView.active()", 10000); await sleep(1200);
await shot('g05-canvas');
// 6 dataview
await ev("openNote('Projects dashboard.md')"); await until("current === 'Projects dashboard.md'", 10000); await until(dvDone, 60000); await sleep(800);
await shot('g06-dataview');
// 7-8 graph
await ev("openNote('Welcome.md')"); await until("current === 'Welcome.md'", 10000);
await ev("toggleGraph('global')");
await until("!/Laying|Loading|Preparing/i.test(g('graphInfo').textContent) && g('graphInfo').textContent.length > 0", 600000);
await sleep(2500);
await ev("g('graphFit').click()"); await sleep(2000);
await shot('g07-do-thi');
await ev("toggleGraph('local')"); await sleep(3500);
await shot('g08-do-thi-quanh-note');
await ev("showView('note')");
// 9 command center (no outline panel: the page gets the room)
await ev("g('layout').classList.add('no-right')");
await ev('toggleCC()');
await until("view === 'cc' && document.querySelectorAll('#ccBody .dv').length === 2", 20000); await until(dvDone, 60000); await sleep(1500);
await shot('g09-command-center');
// 10-13 galaxy
await ev("document.querySelector('[data-cc-act=\"galaxy\"]').click()"); await sleep(1200);
await shot('g10-galaxy');
await zoomTo('06-Maps/Design map.md', 9); await sleep(800);
await shot('g11-galaxy-phong-to');
await hoverNote('06-Maps/Design map.md');
await shot('g12-galaxy-ten-note');
await ev('CC.sky.zoom = 1');
await ev("CC.sky.setExplore(false); CC.sky.setExplore(true)");
await ev("document.querySelector('.cc-lg[data-hl=\"1\"]').click()"); await sleep(800);
await shot('g13-galaxy-to-sang-nhanh');
await ev("document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))");
await ev("g('layout').classList.remove('no-right')");
// 14 settings, 15 palette
await ev("Prefs.open('Command Center')"); await sleep(600);
await shot('g14-cai-dat');
await ev("g('settings').hidden = true");
await ev("Ed.palette(); g('palInput').value = 'command'; g('palInput').dispatchEvent(new Event('input'))"); await sleep(500);
await shot('g15-command-palette');
await ev("g('palette').hidden = true");
// 16 light theme, plain background
await ev("Prefs.set('theme', 'light'); Prefs.set('ccBackground', 'plain')"); await sleep(1200);
await shot('g16-nen-sang');
await ev("Prefs.set('theme', 'dark'); Prefs.set('ccBackground', 'moving')"); await sleep(1200);

// adverts: raw captures, no side panels
await panels(false);
for (const [w, h, tag] of [[1920, 1080, 'wide'], [1080, 1080, 'square']]) {
  await view(w, h);
  await ev('CC.sky.setExplore(false)'); await sleep(1500);
  await shot(`ad-raw-cc-${tag}`);
  await ev('CC.sky.setExplore(true)'); await sleep(1500);
  await ev("g('ccLegend').style.visibility = 'hidden'; document.querySelector('.cc-dock').style.visibility = 'hidden'"); await sleep(300);
  await shot(`ad-raw-galaxy-${tag}`);
  await zoomTo('06-Maps/Design map.md', 7); await sleep(800);
  await shot(`ad-raw-galaxy-zoom-${tag}`);
  await ev("g('ccLegend').style.visibility = ''; document.querySelector('.cc-dock').style.visibility = ''; CC.sky.setExplore(false)");
}
await view(1920, 1080);
await ev("showView('note')"); await ev("openNote('Projects dashboard.md')"); await until(dvDone, 60000); await sleep(800);
await panels(true);
await shot('ad-raw-dataview-wide');
await panels(false);
await ev("toggleGraph('global')"); await sleep(3000); await ev("g('graphFit').click()"); await sleep(2500);
await ev("(() => { const c = document.querySelector('#graphCanvas canvas'); const r = c.getBoundingClientRect(); for (let k = 0; k < 4; k++) c.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: r.left + r.width * 0.55, clientY: r.top + r.height * 0.5, bubbles: true, cancelable: true })); })()"); await sleep(2500);
await shot('ad-raw-graph-wide');
await ev("showView('note')");
const errs = consoleLines.filter((l) => /EXCEPTION|^error:/i.test(l));
log('errors', errs.length, errs.join(' / '));

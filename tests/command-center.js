// Command Center test (run with scripts/drive.js on a TEMPORARY vault made
// by tests/make-cc-vault.js; needs TV=<vault folder>).
const fs = require('fs'), path = require('path');
const dir = process.env.TV;
const ok = (name, cond, extra = '') => log((cond ? 'PASS ' : 'FAIL ') + name, extra);
await until("typeof V !== 'undefined' && V.notes.length >= 9", 30000);
await ev("Ed.toggleTo('read')");
await ev("Prefs.set('ccBackground', 'auto')");
// open with the toolbar button: built-in layout
await ev("g('btnHome').click()");
await until("view === 'cc' && !g('ccView').hidden && g('main').hidden", 5000);
ok('toolbar button opens the Command Center', true);
ok('built-in layout when the note does not exist', /Built-in layout/.test(await ev("g('ccSource').textContent")));
ok('three columns', (await ev("[...document.querySelectorAll('#ccBody .cc-col')].map(c => c.className).join(',')")) === 'cc-col cc-left,cc-col cc-center,cc-col cc-right');
ok('no empty card from the comment', await ev("[...document.querySelectorAll('#ccBody .cc-card')].every(c => c.textContent.trim())"));
const stats = await ev("[...document.querySelectorAll('.cc-stat b')].map(b => b.textContent)");
ok('stats: notes, links, tags, edited today, 7 days', JSON.stringify(stats) === JSON.stringify(['9', '3', '3', '1', '5']), JSON.stringify(stats));
const gates = await ev("[...document.querySelectorAll('.cc-gate')].map(a => a.querySelector('.cc-gnum').textContent + ' ' + a.querySelector('.cc-gname').textContent + ' ' + a.querySelector('.cc-sub').textContent)");
ok('folder gates with numbers and counts', JSON.stringify(gates) === JSON.stringify(['00 Inbox 2 notes', '01 Process 1 notes', '03 Projects 4 notes']), JSON.stringify(gates));
const recent = await ev("[...document.querySelectorAll('.cc-item .cc-name')].map(a => a.textContent)");
ok('recent: newest first', recent[0] === 'Latest' && recent[1] === 'Home' && recent.length === 9, JSON.stringify(recent));
await until("document.querySelectorAll('#ccBody .dv tbody tr').length > 0", 10000);
const due = await ev("[...document.querySelectorAll('#ccBody .dv tbody tr')].map(tr => tr.cells[0].textContent)");
ok('dataview card: due in 14 days', JSON.stringify(due) === JSON.stringify(['Alpha', 'Beta']), JSON.stringify(due));
ok('query card shows its count', (await ev("[...document.querySelectorAll('.cc-card')].find(c => c.querySelector('.dv')).querySelector('.cc-count').textContent")) === '2');
ok('tags block', /#project/.test(await ev("document.querySelector('.cc-tags').textContent")));
// background
ok('automatic background is drawn (moving or still)', ['moving', 'still'].includes(await ev('CC.sky.mode')) && await ev("g('ccView').classList.contains('space') && !g('ccSky').hidden"), await ev('CC.sky.mode'));
await sleep(2500);
log('sky mode', await ev('CC.sky.mode'), 'frame cost ms', await ev('CC.sky.cost.toFixed(2)'));
await shot('cc1-space');
await ev("Prefs.set('ccBackground', 'moving')");
await sleep(2500);
ok('moving stars animate', (await ev('CC.sky.mode')) === 'moving' && (await ev('CC.sky.cost')) > 0);
log('moving: frame cost ms', await ev('CC.sky.cost.toFixed(2)'));
await ev("Prefs.set('ccBackground', 'still')");
ok('still picture', (await ev('CC.sky.mode')) === 'still');
await ev("Prefs.set('ccBackground', 'plain')");
ok('plain background follows the theme', (await ev('CC.sky.mode')) === 'plain' && await ev("g('ccSky').hidden && !g('ccView').classList.contains('space')"));
await shot('cc2-plain');
await ev("Prefs.set('ccBackground', 'auto')");
// a folder gate opens the folder in the file list, the page stays
await ev("document.querySelector('.cc-gate[data-cc-dir=\"03-Projects\"]').click()");
ok('folder gate opens the folder in the file list', await ev("openDirs.has('03-Projects') && !!g('tree').querySelector('[data-path=\"03-Projects/Alpha.md\"]') && view === 'cc'"));
// a note link leaves the page
await ev("document.querySelector('.cc-item[data-path=\"Home.md\"]').click()");
await until("current === 'Home.md' && view === 'note'", 5000);
ok('clicking a note opens it', true);
ok('sky stops when the page is hidden', !(await ev('CC.visible')));
await ev('toggleCC()'); await until("view === 'cc'", 3000);
ok('toggleCC opens again', true);
// "Layout" creates the note from the template and opens it for editing
await ev("document.querySelector('[data-cc-act=\"edit\"]').click()");
await until("current === 'Command Center.md' && Ed.active()", 8000);
ok('Layout creates the note and opens it for editing', fs.existsSync(path.join(dir, 'Command Center.md')) && fs.readFileSync(path.join(dir, 'Command Center.md'), 'utf8') === await ev('CC.TEMPLATE'));
// a custom layout, changed on disk while the page is open
await ev("Ed.toggleTo('read')");
await ev('toggleCC()'); await until("view === 'cc' && /From/.test(g('ccSource').textContent)", 5000);
ok('page now says where it comes from', /From Command Center/.test(await ev("g('ccSource').textContent")));
fs.writeFileSync(path.join(dir, 'Command Center.md'), '---\nx: 1\n---\n# Mission Control\n\n# Right\n## Focus\n- [ ] Ship it\n- [[Alpha]]\n\n```lumen\nrecent 2 03-Projects\n```\n\n```lumen\nbogus\n```\n\n# Left\n## Notes\nplain text\n');
await until("g('ccTitle').textContent === 'Mission Control'", 8000);
ok('layout note changes redraw the page', true);
ok('cards go to the columns named', await ev("document.querySelector('.cc-right .cc-h span').textContent === 'Focus' && document.querySelector('.cc-left .cc-h span').textContent === 'Notes' && !document.querySelector('.cc-center .cc-card')"));
ok('task checkboxes are read-only on the page', await ev("[...document.querySelectorAll('#ccBody input[type=checkbox]')].length === 1 && [...document.querySelectorAll('#ccBody input[type=checkbox]')].every(c => c.disabled)"));
ok('wiki links work in cards', await ev("!!document.querySelector('#ccBody a.internal[data-path=\"03-Projects/Alpha.md\"]')"));
const r2 = await ev("[...document.querySelectorAll('.cc-right .cc-item .cc-name')].map(a => a.textContent)");
ok('recent in one folder', JSON.stringify(r2) === JSON.stringify(['Beta', 'Alpha']), JSON.stringify(r2));
ok('unknown lumen block explains itself', /Unknown lumen block "bogus"/.test(await ev("document.querySelector('.cc-right').textContent")));
// another note changing refreshes the blocks
fs.writeFileSync(path.join(dir, '03-Projects', 'Delta.md'), '# Delta\n');
await until("[...document.querySelectorAll('.cc-right .cc-item .cc-name')].map(a => a.textContent).join() === 'Delta,Beta'", 8000);
ok('index changes reach the page', true);
await shot('cc3-custom');
const errs = consoleLines.filter((l) => /EXCEPTION|^error:/i.test(l));
ok('no errors in the window', errs.length === 0, errs.join('\n'));

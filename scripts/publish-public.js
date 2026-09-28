// Copyright © 2026 Eric Thai - Thai Ba Hoa. Licensed under PolyForm Noncommercial 1.0.0 — see LICENSE.txt.
// Publishes a cleaned copy of this repository to the public GitHub repository.
//
//   node scripts/publish-public.js [--ref <rev>] [--release] [--dry-run]
//
// What goes out is `git archive <ref>`: files marked `export-ignore` in
// .gitattributes (internal notes, machine setup, this script) never leave.
// Every exported file and the commit message are checked against the patterns
// in scripts/public-guard.txt; one hit stops the publish before anything is
// pushed. The public history is separate from this one: one commit per
// publish, author "Eric Thai" with a no-reply address.
//
// Runs by itself after every `git push` to the repository in the vault (the
// post-receive hook in scripts/hooks/), or by hand from a working clone.
// --release also uploads dist-<version>/Lanternote-<version>-portable.exe as
// a GitHub release for tag v<version>.
const { spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PUBLIC_URL = 'https://github.com/ericthai-labs/lanternote.git';
const PUBLIC_REPO = 'ericthai-labs/lanternote';
const AUTHOR = ['Eric Thai', 'ericthai-labs@users.noreply.github.com'];
const SRC = path.resolve(__dirname, '..');
const PUB = process.env.LANTERNOTE_PUBLIC_DIR || path.join(os.homedir(), '.lanternote-public', 'lanternote');

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const REF = opt('--ref', 'HEAD');
const DRY = flag('--dry-run');

// A hook runs with GIT_DIR etc. pointing at the vault repository; git commands
// on the public clone must not inherit them.
const env = { ...process.env };
for (const k of Object.keys(env)) if (/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|QUARANTINE_PATH|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES)$/.test(k)) delete env[k];

function run(cmd, argv, cwd, opts = {}) {
  const r = spawnSync(cmd, argv, { cwd, env, encoding: opts.binary ? null : 'utf8', maxBuffer: 1 << 30, input: opts.input });
  if (r.error) throw r.error;
  if (r.status !== 0 && !opts.allowFail) throw new Error(`${cmd} ${argv.join(' ')} failed (${r.status}):\n${r.stderr}`);
  return opts.binary ? r.stdout : (r.stdout || '').trim();
}
const git = (cwd, ...a) => run('git', a, cwd);
const log = (m) => console.log('[publish-public] ' + m);

// ---------- guard ----------
const guard = fs.readFileSync(path.join(SRC, 'scripts', 'public-guard.txt'), 'utf8')
  .split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
  .map((l) => new RegExp(l, 'i'));
const hits = (text) => guard.filter((re) => re.test(text)).map(String);
const SKIP_SCAN = new Set(['package-lock.json']); // integrity hashes, no prose

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== '.git') walk(p, base, out); } else out.push(path.relative(base, p).replace(/\\/g, '/'));
  }
  return out;
}

// ---------- 1. export ----------
const sha = git(SRC, 'rev-parse', REF);
const version = JSON.parse(git(SRC, 'show', `${sha}:package.json`)).version;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lanternote-export-'));
try {
  const tarFile = path.join(tmp, '..', path.basename(tmp) + '.tar');
  fs.writeFileSync(tarFile, run('git', ['archive', '--format=tar', sha], SRC, { binary: true }));
  // relative path, run inside the folder: GNU tar (Git Bash) reads "C:" as a remote host
  run('tar', ['-xf', path.relative(tmp, tarFile)], tmp);
  fs.rmSync(tarFile, { force: true });
  const files = walk(tmp);
  log(`exported ${files.length} files of ${version} (${sha.slice(0, 7)})`);

  // ---------- 2. guard every file ----------
  const bad = [];
  for (const f of files) {
    if (SKIP_SCAN.has(f)) continue;
    const buf = fs.readFileSync(path.join(tmp, f));
    if (buf.includes(0)) continue; // binary
    const h = hits(f + '\n' + buf.toString('utf8'));
    if (h.length) bad.push(`${f}: ${h.join(', ')}`);
  }
  if (bad.length) {
    console.error('[publish-public] STOPPED — internal text found, nothing was pushed:\n  ' + bad.join('\n  '));
    process.exit(2);
  }

  // ---------- 3. public clone ----------
  if (!fs.existsSync(path.join(PUB, '.git'))) {
    fs.mkdirSync(path.dirname(PUB), { recursive: true });
    git(path.dirname(PUB), 'clone', '-q', PUBLIC_URL, PUB);
  } else {
    git(PUB, 'fetch', '-q', 'origin');
    git(PUB, 'reset', '-q', '--hard', 'origin/main');
  }
  git(PUB, 'config', 'user.name', AUTHOR[0]);
  git(PUB, 'config', 'user.email', AUTHOR[1]);
  git(PUB, 'config', 'core.autocrlf', 'false');

  // Last source commit already published, from the trailer of the public HEAD.
  const lastBody = git(PUB, 'log', '-1', '--format=%B');
  const lastSrc = (lastBody.match(/^Source-Commit: ([0-9a-f]{40})$/m) || [])[1];

  for (const e of fs.readdirSync(PUB)) if (e !== '.git') fs.rmSync(path.join(PUB, e), { recursive: true, force: true });
  fs.cpSync(tmp, PUB, { recursive: true });
  git(PUB, 'add', '-A');
  const changed = spawnSync('git', ['diff', '--cached', '--quiet'], { cwd: PUB, env }).status !== 0;

  // ---------- 4. commit ----------
  if (changed) {
    const known = lastSrc && spawnSync('git', ['cat-file', '-e', lastSrc], { cwd: SRC, env }).status === 0;
    // Unknown starting point (first publish): list only the newest commit, not the whole history.
    const subjects = git(SRC, 'log', '--no-merges', '--format=%s', '-n', known ? '30' : '1',
      known ? `${lastSrc}..${sha}` : sha).split('\n').filter(Boolean);
    const kept = subjects.filter((s) => !hits(s).length);
    const msg = [`Lanternote ${version}`, '',
      ...kept.map((s) => '- ' + s),
      ...(kept.length < subjects.length ? [`- (${subjects.length - kept.length} internal change(s) not listed)`] : []),
      '', `Source-Commit: ${sha}`].join('\n');
    if (hits(msg).length) throw new Error('commit message still has internal text');
    if (DRY) { log('dry run — would commit:\n' + msg); process.exit(0); }
    run('git', ['commit', '-q', '-F', '-'], PUB, { input: msg });
    log(`committed ${git(PUB, 'rev-parse', '--short', 'HEAD')}`);
  } else log('no file changes since the last publish');

  // ---------- 5. tag ----------
  const tag = `v${version}`;
  const srcTags = git(SRC, 'tag', '--points-at', sha).split('\n');
  if (srcTags.includes(tag) && !git(PUB, 'tag', '--list', tag)) {
    if (!DRY) git(PUB, 'tag', tag);
    log(`tagged ${tag}`);
  }
  if (DRY) { log('dry run — nothing pushed'); process.exit(0); }
  git(PUB, 'push', '-q', 'origin', 'HEAD:main', '--tags');
  log(`pushed to ${PUBLIC_REPO}`);

  // ---------- 6. release (by hand, from a working clone that has the build) ----------
  if (flag('--release')) {
    const dist = path.join(SRC, `dist-${version}`);
    const exe = path.join(dist, `Lanternote-${version}-portable.exe`);
    if (!fs.existsSync(exe)) throw new Error(`no build at ${exe} — run npm run dist:win -- -c.directories.output=dist-${version}`);
    // the .zip (needed for the AI connection) and the Claude Desktop extension (scripts/make-mcpb.js) go with it
    const assets = [exe, path.join(dist, `Lanternote-${version}-win.zip`), path.join(dist, `lanternote-${version}.mcpb`)].filter((f) => fs.existsSync(f));
    const cl = fs.readFileSync(path.join(PUB, 'CHANGELOG.md'), 'utf8');
    const m = cl.match(new RegExp(`^## ${version.replace(/\./g, '\\.')}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm'));
    const notes = (m ? m[1].trim() : `Lanternote ${version}`) +
      '\n\nLicence: PolyForm Noncommercial 1.0.0 — free for personal and noncommercial use. Commercial use needs permission.';
    if (hits(notes).length) throw new Error('release notes have internal text');
    const exists = spawnSync('gh', ['release', 'view', tag, '-R', PUBLIC_REPO], { env }).status === 0;
    if (exists) run('gh', ['release', 'upload', tag, ...assets, '--clobber', '-R', PUBLIC_REPO], SRC);
    else run('gh', ['release', 'create', tag, ...assets, '-R', PUBLIC_REPO, '--title', `Lanternote ${version}`, '--notes-file', '-'], SRC, { input: notes });
    log(`release ${tag} ${exists ? 'updated' : 'created'}`);
  }
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}

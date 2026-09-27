// Copyright © 2026 Eric Thai - Thai Ba Hoa. All rights reserved. See LICENSE.txt.
// Stops a release build when CHANGELOG.md has no entry for the version in
// package.json, so every published version says what changed.
// Runs before `npm run dist:*` (npm "pre" scripts).
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const log = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8');
const re = new RegExp('^## \\[?' + version.replace(/\./g, '\\.') + '\\]?\\s', 'm');
if (!re.test(log)) {
  console.error(`CHANGELOG.md has no entry for version ${version}.\nAdd a "## ${version} — dd/mm/yyyy" section (Thêm / Thay đổi / Sửa lỗi) before building.`);
  process.exit(1);
}
console.log(`changelog: entry for ${version} found`);

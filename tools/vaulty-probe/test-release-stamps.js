/* v2.24.48 fixtures: RELEASE STAMPS.
   The release convention (js/update-notify.js): root version.json,
   data/site/version.json, TV_BUILD_VERSION in js/update-notify.js,
   the BAKED stamp in index.html, sw.js CACHE_NAME, and all HTML ?v=
   stamps move together to the new version, with no stale stamp left.
   Also guards the two open questions: the GHS video 3I6fezEFOaw must
   stay in videos.json and firestore.rules must be untouched.
   Usage: node tools/vaulty-probe/test-release-stamps.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const VER = '2.24.51';
const OLD = '2.24.50';

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

const rootVer = JSON.parse(read('version.json'));
check('V1: root version.json reads ' + VER, rootVer.version === VER, String(rootVer.version));
check('V2: root version.json notes lead with the Mod Mixer picker work (headline feature)',
  Array.isArray(rootVer.notes) && rootVer.notes.length > 0 && rootVer.notes[0].indexOf('MOD MIXER') !== -1);
const siteVer = JSON.parse(read('data/site/version.json'));
check('V3: data/site/version.json reads ' + VER, siteVer.version === VER, String(siteVer.version));
check('V4: update-notify.js TV_BUILD_VERSION is ' + VER,
  read('js/update-notify.js').includes("var TV_BUILD_VERSION = '" + VER + "'"));
check('V5: sw.js CACHE_NAME is foundry-v' + VER,
  read('sw.js').includes("var CACHE_NAME = 'foundry-v" + VER + "'"));
check('V6: index.html BAKED stamp is ' + VER,
  read('index.html').includes("var BAKED = '" + VER + "'"));

/* every ?v= stamp in every page must be the new version */
const htmlFiles = fs.readdirSync(ROOT).filter((f) => f.endsWith('.html'));
let stale = [], missing = [];
htmlFiles.forEach((f) => {
  const s = read(f);
  const stamps = s.match(/\?v=[\d.]+/g) || [];
  stamps.forEach((st) => { if (st !== '?v=' + VER) stale.push(f + ':' + st); });
});
check('V7: no stale ?v=' + OLD + ' stamp in any HTML file',
  stale.length === 0, stale.slice(0, 5).join(' | '));
const jsStamps = [];
fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).forEach((f) => {
  const s = read('js/' + f);
  (s.match(/\?v=[\d.]+/g) || []).forEach((st) => jsStamps.push(f + ':' + st));
});
check('V8: no ?v= stamps inside js/ files point at the old version',
  jsStamps.every((st) => st.indexOf(OLD) === -1), jsStamps.slice(0, 5).join(' | '));

/* new page + nav */
check('V9: mod-builder.html exists and loads the engine',
  fs.existsSync(path.join(ROOT, 'mod-builder.html')) &&
  read('mod-builder.html').includes('js/mod-builder.js?v=' + VER));
check('V10: the sidebar/tab nav lists the Mod Builder',
  read('js/app.js').includes("id: 'mod-builder'") &&
  read('js/app.js').includes("file: 'mod-builder.html'"));

/* open questions left alone */
const videos = JSON.parse(read('data/site/videos.json'));
check('V11: GHS video 3I6fezEFOaw is still in videos.json (open question — do not remove)',
  videos.some((v) => JSON.stringify(v).indexOf('3I6fezEFOaw') !== -1));
let changed = [];
try {
  changed = execSync('git diff --name-only', { cwd: ROOT, encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean);
} catch (e) { /* not a git checkout in some environments — skip */ }
check('V12: firestore.rules is untouched (open question — do not change)',
  changed.indexOf('firestore.rules') === -1);

/* changelog carries the new version */
const changelog = JSON.parse(read('changelog.json'));
check('V13: changelog.json leads with ' + VER,
  Array.isArray(changelog) && changelog.length > 0 && changelog[0].version === VER,
  changelog[0] && changelog[0].version);

console.log('\n== test-release-stamps: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

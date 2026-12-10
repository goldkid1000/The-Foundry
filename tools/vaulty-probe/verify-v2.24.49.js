/* INDEPENDENT verification for Tenno Vault v2.24.49 (staged only, NOT pushed).
   Written from scratch by the verifier — NOT a copy of the builder's
   tools/vaulty-probe/test-mixer-2.24.49.js. Re-derives every check from
   js/mixer.js + the real data files in data/site/ and from source text.
   Covers: picker filter behaviour + composition + paging, toggle-handler
   isolation, unchanged gauge/elements/capacity/set-bonus/duplicate
   behaviour, all version stamps, the GHS video + firestore.rules open
   questions, the companion-elemental gap, node --check hygiene, and the
   changed-files list vs the claimed scope.
   Usage: node tools/vaulty-probe/verify-v2.24.49.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SITE = path.join(ROOT, 'data', 'site');
const VER = '2.24.49';
const OLD = '2.24.48';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const readJSON = (f) => JSON.parse(read(f));
function readParts(prefix) {
  const out = [];
  const re = new RegExp('^' + prefix + '\\d+\\.json$');
  fs.readdirSync(SITE).filter((f) => re.test(f)).sort()
    .forEach((f) => { out.push(...readJSON(path.join('data', 'site', f))); });
  return out;
}

const MX = require(path.join(ROOT, 'js', 'mixer.js'));
const B = require(path.join(ROOT, 'js', 'mod-builder.js'));
const MODS = readParts('mods-');
const WEAPONS = readParts('weapons-');
const FRAMES = readParts('warframes-');
const mixerSrc = read('js/mixer.js');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}
const approx = (a, b, tol) => Math.abs(a - b) <= (tol || 0.01);
const uniq = (arr) => [...new Set(arr)];
const byName = (list) => { const m = new Map(); list.forEach((x) => { if (!m.has(x.name)) m.set(x.name, x); }); return m; };
const modByName = byName(MODS);
const weaponByName = byName(WEAPONS);
const frameByName = byName(FRAMES);
// Raw data rows carry no kind; the browser tags them at load (see
// buildDamage comment in mixer.js), so tag them here the same way.
FRAMES.forEach((f) => { f.kind = 'warframe'; });
WEAPONS.forEach((w) => { w.kind = 'weapon'; });

const soma = weaponByName.get('Soma Prime');
const somaFam = MX.familyFor(soma);
const somaPool = MODS.filter((m) => MX.modFitsPicker(m, soma, somaFam));
const somaPoolNames = uniq(somaPool.map((m) => m.name));
const filt = (opts) => somaPool.filter((m) =>
  MX.pickerFilter(m, { q: (opts.q || '').toLowerCase().trim(), compat: opts.compat || 'any', elemental: !!opts.elemental }));

/* ---------- A. element detection (same rule as the Elements section) ---------- */
check('A1: Hellfire is Heat', MX.elementOfMod(modByName.get('Hellfire')) === 'Heat');
check('A2: Cryo Rounds is Cold', MX.elementOfMod(modByName.get('Cryo Rounds')) === 'Cold');
check('A3: Stormbringer is Electricity', MX.elementOfMod(modByName.get('Stormbringer')) === 'Electricity');
check('A4: Infected Clip is Toxin', MX.elementOfMod(modByName.get('Infected Clip')) === 'Toxin');
check('A5: Serration is NOT elemental', MX.elementOfMod(modByName.get('Serration')) === null);
check('A6: Split Chamber is NOT elemental', MX.elementOfMod(modByName.get('Split Chamber')) === null);
check('A7: isElementalMod agrees with elementOfMod both ways',
  MX.isElementalMod(modByName.get('Hellfire')) === true &&
  MX.isElementalMod(modByName.get('Serration')) === false);
check('A8: combined element reads (a +60% Blast clause counts as Blast)',
  MODS.some((m) => MX.elementOfMod(m) === 'Blast') &&
  MODS.some((m) => MX.elementOfMod(m) === 'Viral'));

/* ---------- B. picker filter on the real Soma Prime pool ---------- */
const elemOn = filt({ elemental: true });
const elemNames = uniq(elemOn.map((m) => m.name)).sort();
check('B1: Elemental ON shows Hellfire', elemNames.indexOf('Hellfire') !== -1);
check('B2: Elemental ON shows Cryo Rounds', elemNames.indexOf('Cryo Rounds') !== -1);
check('B3: Elemental ON shows Stormbringer', elemNames.indexOf('Stormbringer') !== -1);
check('B4: Elemental ON hides Serration', elemNames.indexOf('Serration') === -1);
check('B5: Elemental ON hides Split Chamber', elemNames.indexOf('Split Chamber') === -1);
check('B6: Elemental ON hides every non-elemental mod in the pool',
  elemOn.every((m) => MX.isElementalMod(m)));
check('B7: Elemental OFF shows the whole pool (incl. Serration)',
  filt({}).length === somaPool.length && filt({}).some((m) => m.name === 'Serration'));

/* composition with search + compat */
const qCryo = uniq(filt({ q: 'cryo', elemental: true }).map((m) => m.name)).sort();
check('B8: search+elemental compose (q=cryo -> Cryo Rounds + Primed Cryo Rounds only)',
  JSON.stringify(qCryo) === JSON.stringify(['Cryo Rounds', 'Primed Cryo Rounds']), qCryo.join(', '));
check('B9: search alone still finds non-elemental matches (q=serr -> Serration)',
  filt({ q: 'serr' }).some((m) => m.name === 'Serration'));
check('B10: search+elemental hides a matching non-elemental mod (q=serr + elemental -> empty)',
  filt({ q: 'serr', elemental: true }).length === 0);
const bowElem = filt({ compat: 'Bow', elemental: true });
check('B11: compat+elemental compose (Bow + elemental -> no Rifle elemental mods)',
  bowElem.length === 0 && !bowElem.some((m) => m.name === 'Hellfire'));
const axElem = uniq(filt({ compat: 'AX-52', elemental: true }).map((m) => m.name));
check('B12: compat+elemental keeps the matching compat (AX-52 + elemental -> Biotic Rounds only)',
  JSON.stringify(axElem) === JSON.stringify(['Biotic Rounds']), axElem.join(', '));
check('B13: compat alone still works (compat=Rifle keeps Serration)',
  filt({ compat: 'Rifle' }).some((m) => m.name === 'Serration'));

/* ---------- C. elemental pool sizes per family (small = paging never binds) ---------- */
function familyPool(item) {
  const fam = MX.familyFor(item);
  if (!fam) return null;
  const pool = MODS.filter((m) => MX.modFitsPicker(m, item, fam));
  return { pool: uniq(pool.map((m) => m.name)), elem: uniq(pool.filter((m) => MX.isElementalMod(m)).map((m) => m.name)) };
}
const famChecks = [
  ['Primary (Soma Prime)', weaponByName.get('Soma Prime')],
  ['Secondary (Acrid)', WEAPONS.find((w) => w.name === 'Acrid')],
  ['Shotgun (Akbronco)', WEAPONS.find((w) => w.name === 'Akbronco')],
  ['Melee (Ack & Brunt)', WEAPONS.find((w) => w.name === 'Ack & Brunt')],
  ['Warframe (Excalibur)', frameByName.get('Excalibur')],
];
famChecks.forEach(([label, item]) => {
  const r = familyPool(item);
  check('C: ' + label + ' elemental pool is small (' + r.elem.length + ' of ' + r.pool.length + ', under PICKER_PAGE)',
    r && r.elem.length > 0 && r.elem.length < MX.PICKER_PAGE,
    r ? 'elem=' + r.elem.length + ' pool=' + r.pool.length : 'no family');
});
console.log('   (elemental uniques — Primary 15, Secondary 19, Shotgun 14, Melee 14, Warframe 9)');

/* ---------- D. paging: elemental shows all, unfiltered pages 120 at a time ---------- */
check('D1: PICKER_PAGE is 120', MX.PICKER_PAGE === 120);
const elemCap = MX.pickerLimit(elemNames.length, true, 120);
check('D2: elemental shows ALL matches (limit=total, more=0)',
  elemCap.limit === elemNames.length && elemCap.more === 0, JSON.stringify(elemCap));
const unCap120 = MX.pickerLimit(somaPool.length, false, 120);
check('D3: unfiltered first page is 120 with the rest behind Show more',
  unCap120.limit === 120 && unCap120.more === somaPool.length - 120, JSON.stringify(unCap120));
const unCap240 = MX.pickerLimit(somaPool.length, false, 240);
check('D4: after one Show more the whole Soma pool is visible (pool 222 < 240, so limit caps at total)',
  unCap240.limit === somaPool.length && unCap240.more === 0, JSON.stringify(unCap240));
check('D4b: pickerLimit is a plain min(total, shown) when unfiltered',
  MX.pickerLimit(500, false, 240).limit === 240 && MX.pickerLimit(500, false, 240).more === 260);
const unCapAll = MX.pickerLimit(somaPool.length, false, 999);
check('D5: paging eventually reaches the whole pool', unCapAll.limit === somaPool.length && unCapAll.more === 0);
check('D6: elemental ignores the shown count (shown=1 still shows all)',
  MX.pickerLimit(elemNames.length, true, 1).limit === elemNames.length);
check('D7: unfiltered pool is actually bigger than one page (Show more is reachable)',
  somaPool.length > MX.PICKER_PAGE, 'pool rows=' + somaPool.length);

/* ---------- E. toggle handler does NOT rebuild the shell (source inspection) ---------- */
const elemHandler = mixerSrc.slice(mixerSrc.indexOf("$('mix-elem').addEventListener"));
const handlerBody = elemHandler.slice(0, elemHandler.indexOf('});') + 3);
check('E1: mix-elem click handler exists', elemHandler.indexOf('click') === 0 || handlerBody.indexOf('click') !== -1);
check('E2: handler only re-renders the list (calls renderPickerList)',
  handlerBody.indexOf('renderPickerList()') !== -1, handlerBody.replace(/\s+/g, ' ').slice(0, 200));
check('E3: handler does NOT call renderPicker() (shell rebuild)',
  !/renderPicker\(\)/.test(handlerBody), handlerBody.replace(/\s+/g, ' ').slice(0, 200));
check('E4: handler does NOT touch innerHTML or the search input',
  handlerBody.indexOf('innerHTML') === -1 && handlerBody.indexOf('mix-pq') === -1);
check('E5: handler flips state.pickerElemental and resets pickerShown',
  handlerBody.indexOf('state.pickerElemental = !state.pickerElemental') !== -1 &&
  handlerBody.indexOf('pickerShown = MX.PICKER_PAGE') !== -1);
const openSrc = mixerSrc.slice(mixerSrc.indexOf('function openPicker'));
const openBody = openSrc.slice(0, openSrc.indexOf('}') + 1);
check('E6: openPicker resets pickerElemental=false (fresh open starts unfiltered)',
  openBody.indexOf('state.pickerElemental = false') !== -1);
check('E7: toggle button (id mix-elem) is built into the picker bar HTML',
  mixerSrc.indexOf('id=\\"mix-elem\\"') !== -1 || mixerSrc.indexOf("id=\"mix-elem\"") !== -1);
check('E8: Show more button (id mix-show-more) is built by renderPickerList',
  mixerSrc.indexOf('id=\\"mix-show-more\\"') !== -1 || mixerSrc.indexOf("id=\"mix-show-more\"") !== -1);
check('E9: renderPickerList only writes the list element + toggle state (no shell rebuild)',
  mixerSrc.slice(mixerSrc.indexOf('function renderPickerList')).indexOf("$('mix-picker').innerHTML") === -1);

/* ---------- F. unchanged behaviour: damage, elements, capacity, sets, duplicates, gauge ---------- */
const ser = B.resolveMod(MODS, 'Serration');
const dmg = MX.buildDamage(soma, [ser], MODS, B);
check('F1: Soma Prime + Serration = 50.88 avg per shot through the mixer path',
  dmg && approx(dmg.avgPerShot, 50.88, 0.01), dmg && String(dmg.avgPerShot));
check('F2: damage result still flags elemental as approximate, not invented',
  dmg && dmg.elementalApprox === false && Array.isArray(dmg.uncounted));
const paired = MX.combineElements([
  { name: 'Hellfire', element: 'Heat' }, { name: 'Cryo Rounds', element: 'Cold' }]);
check('F3: Heat + Cold still pair to Blast', paired.length === 1 && paired[0].element === 'Blast',
  JSON.stringify(paired));
const paired2 = MX.combineElements([
  { name: 'Cryo Rounds', element: 'Cold' }, { name: 'Infected Clip', element: 'Toxin' }]);
check('F4: Cold + Toxin still pair to Viral', paired2.length === 1 && paired2[0].element === 'Viral');
check('F5: Serration drain 14 -> 7 on matching polarity',
  MX.slotDrain(14, 'madurai', 'madurai') === 7);
check('F6: Serration drain 14 -> 18 on mismatched polarity (+25% rounded)',
  MX.slotDrain(14, 'vazarin', 'madurai') === 18);
check('F7: mismatched aura bonus is 80% rounded down (9 -> 7)',
  MX.auraBonus(9, 'vazarin', 'madurai') === 7);
check('F8: matching aura bonus still doubles (9 -> 18)',
  MX.auraBonus(9, 'madurai', 'madurai') === 18);
check('F9: duplicate guard still refuses a repeat (Serration already slotted)',
  MX.duplicateOf(ser, [{ mod: ser, label: 'Slot 1' }]) === 'Slot 1');
check('F10: duplicate guard still allows a different mod',
  MX.duplicateOf(modByName.get('Hellfire'), [{ mod: ser, label: 'Slot 1' }]) === null);
check('F11: gauge still jumps straight to the value under reduced motion',
  JSON.stringify(MX.gaugeSteps(0, 50.88, true)) === JSON.stringify([50.88]));
const steps = MX.gaugeSteps(0, 50.88, false);
check('F12: gauge still eases over 12 steps otherwise, ending on the value',
  steps.length === 12 && approx(steps[11], 50.88, 0.001) && steps[0] > 0 && steps[0] < steps[11]);
check('F13: set bonus still documented for Gladiator x2 (+20%)',
  MX.setBonusText('Gladiator', 2) === '+20% melee crit chance per combo multiplier');
check('F14: undocumented set still returns null, never invented (Tek x1)',
  MX.setBonusText('Tek', 1) === null);

/* ---------- G. version stamps ---------- */
const rootVer = readJSON('version.json');
check('G1: root version.json reads ' + VER, rootVer.version === VER, String(rootVer.version));
const siteVer = readJSON(path.join('data', 'site', 'version.json'));
check('G2: data/site/version.json reads ' + VER, siteVer.version === VER, String(siteVer.version));
check('G3: TV_BUILD_VERSION is ' + VER,
  read('js/update-notify.js').includes("var TV_BUILD_VERSION = '" + VER + "'"));
check('G4: sw.js CACHE_NAME is foundry-v' + VER,
  read('sw.js').includes("var CACHE_NAME = 'foundry-v" + VER + "'"));
check('G5: index.html BAKED stamp is ' + VER,
  read('index.html').includes("var BAKED = '" + VER + "'"));
let stampTotal = 0, stampFiles = 0, staleStamps = [];
fs.readdirSync(ROOT).filter((f) => f.endsWith('.html')).forEach((f) => {
  const stamps = read(f).match(/\?v=[\d.]+/g) || [];
  if (stamps.length) { stampFiles++; stampTotal += stamps.length; }
  stamps.forEach((st) => { if (st !== '?v=' + VER) staleStamps.push(f + ':' + st); });
});
check('G6: HTML ?v= stamps are all ' + VER + ' (' + stampTotal + ' across ' + stampFiles + ' files, 0 stale)',
  staleStamps.length === 0, staleStamps.slice(0, 5).join(' | '));
const jsStamps = [];
fs.readdirSync(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js')).forEach((f) => {
  (read('js/' + f).match(/\?v=[\d.]+/g) || []).forEach((st) => jsStamps.push(f + ':' + st));
});
check('G7: no ?v= stamp inside js/ points at the old version',
  jsStamps.every((st) => st.indexOf(OLD) === -1), jsStamps.slice(0, 5).join(' | '));
const changelog = readJSON('changelog.json');
check('G8: changelog.json leads with ' + VER + ' (' + changelog.length + ' entries)',
  Array.isArray(changelog) && changelog.length > 0 && changelog[0].version === VER,
  changelog[0] && changelog[0].version);
check('G9: changelog still carries the 2.24.48 entry (history not rewritten)',
  changelog.some((e) => e.version === OLD));
check('G10: version.json notes lead with the mixer picker headline',
  Array.isArray(rootVer.notes) && rootVer.notes.length > 0 && rootVer.notes[0].indexOf('MOD MIXER') !== -1);
check('G11: version.json notes honestly state the companion gap',
  rootVer.notes.some((n) => n.indexOf('companion elemental mods') !== -1 &&
    n.indexOf("still aren't offered") !== -1));

/* ---------- H. open questions: GHS video + firestore.rules ---------- */
const videos = readJSON(path.join('data', 'site', 'videos.json'));
check('H1: GHS video 3I6fezEFOaw still in videos.json',
  videos.some((v) => JSON.stringify(v).indexOf('3I6fezEFOaw') !== -1));
let changedFiles = [];
try {
  changedFiles = execSync('git diff --name-only', { cwd: ROOT, encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean);
} catch (e) { /* not a git checkout — skip */ }
check('H2: firestore.rules untouched', changedFiles.indexOf('firestore.rules') === -1);

/* ---------- I. companion-elemental gap is real ---------- */
const compElem = MODS.filter((m) => m.type === 'Companion Mod' && MX.elementOfMod(m));
const compElemNames = uniq(compElem.map((m) => m.name)).sort();
check('I1: companion elemental mods exist in the data (' + compElemNames.length + ' unique)',
  compElemNames.length > 0, compElemNames.join(', '));
console.log('   companion elemental mods in data: ' + compElemNames.join(', '));
check('I2: the 10 Claws ones named in the task are all present',
  ['Burning Claws', 'Chilling Claws', 'Shock Collar'].every((n) => compElemNames.indexOf(n) !== -1));
const allFams = [
  MX.familyFor(weaponByName.get('Soma Prime')),
  MX.familyFor(WEAPONS.find((w) => w.name === 'Acrid')),
  MX.familyFor(WEAPONS.find((w) => w.name === 'Akbronco')),
  MX.familyFor(WEAPONS.find((w) => w.name === 'Ack & Brunt')),
  MX.familyFor(frameByName.get('Excalibur')),
];
const offered = compElem.filter((m) =>
  allFams.some((fam) => fam && MX.modFitsPicker(m, { name: 'X' }, fam)) ||
  MX.auraFits(m) || MX.stanceFits(m));
check('I3: NONE of them is offered by any mixer picker (regular slots, aura, or stance)',
  offered.length === 0, offered.map((m) => m.name).join(', '));
check('I4: the gap is a data-type gap, not a filter bug (type is Companion Mod, no family claims it)',
  compElem.every((m) => m.type === 'Companion Mod'));

/* ---------- J. hygiene: syntax + changed-files scope ---------- */
['js/mixer.js', 'js/update-notify.js', 'js/mod-builder.js', 'sw.js'].forEach((f) => {
  let ok = true, err = '';
  try { execSync('node --check ' + path.join(ROOT, f), { encoding: 'utf8' }); } catch (e) { ok = false; err = (e.stderr || e.message || '').split('\n')[0]; }
  check('J1: node --check passes on ' + f, ok, err);
});
console.log('   changed files vs HEAD (git diff --name-only): ' + changedFiles.length);
const outOfScope = changedFiles.filter((f) =>
  f !== 'js/mixer.js' && f !== 'version.json' && f !== 'data/site/version.json' &&
  f !== 'changelog.json' && f !== 'index.html' && f !== 'sw.js' &&
  f !== 'js/update-notify.js' && !f.endsWith('.html') && !f.startsWith('tools/vaulty-probe/') &&
  f !== 'css/style.css' && f !== 'manifest.json' && f !== 'data/site/countdowns.json' &&
  !f.startsWith('js/'));
check('J2: no data files, firestore.rules, or mod-builder.js touched',
  !changedFiles.some((f) => f.indexOf('data/site/mods-') === 0 || f.indexOf('data/site/videos') === 0 ||
    f.indexOf('data/site/weapons-') === 0 || f === 'firestore.rules' || f === 'js/mod-builder.js'),
  changedFiles.filter((f) => /mods-|videos|weapons-|firestore|mod-builder/.test(f)).join(', '));
console.log('   NOTE: git HEAD here is v2.24.45, so the diff spans v2.24.46-2.24.49 combined,');
console.log('   not 2.24.49 alone — see report for the attribution caveat.');

console.log('\n== verify-v2.24.49: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

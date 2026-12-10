/* INDEPENDENT verification for Tenno Vault v2.24.50 (STAGED ONLY — NOT pushed).
   Written from scratch by the verifier — NOT a copy of the builder's
   tools/vaulty-probe/test-mixer-2.24.50.js. Re-derives every check from
   js/mixer.js + the real data files in data/site/ and from source text.
   Covers: (1) picker search name+effect+compat, Null Star facts,
   (2) Show-all toggle pools/badges/composition/reset/list-only re-render,
   (3) Search-N placeholder, (4) Rivens out, (5) won't-fit honesty through
   the engine (damage/elements/capacity/uncounted/copy text, incl. Aura
   wording), (6) release stamps, (7) suite counts are run separately —
   this script does node --check hygiene only, (8) change set vs the
   pushed v2.24.49 push directory, (9) Aura mods surfacing in the
   regular-slot pool, (10) no invented mod stats/names/effects in the
   new code. Usage: node tools/vaulty-probe/verify-v2.24.50.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const PUSH = path.join(ROOT, '..', 'the-foundry-push');
const SITE = path.join(ROOT, 'data', 'site');
const VER = '2.24.50';
const OLD = '2.24.49';
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const readJSON = (f) => JSON.parse(read(f));
function readParts(prefix, n) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(...readJSON(path.join('data', 'site', prefix + '-' + i + '.json')));
  return out;
}

const MX = require(path.join(ROOT, 'js', 'mixer.js'));
const B = require(path.join(ROOT, 'js', 'mod-builder.js'));
const MODS = readParts('mods', 9);
const WEAPONS = readParts('weapons', 3);
const FRAMES = readParts('warframes', 2);
const mixerSrc = read('js/mixer.js');
const pushMixerSrc = fs.readFileSync(path.join(PUSH, 'js', 'mixer.js'), 'utf8');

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
FRAMES.forEach((f) => { f.kind = 'warframe'; });
WEAPONS.forEach((w) => { w.kind = 'weapon'; });

const excal = frameByName.get('Excalibur');
const nova = frameByName.get('Nova');
const soma = weaponByName.get('Soma Prime');
const exFam = MX.familyFor(excal);
const novaFam = MX.familyFor(nova);
const somaFam = MX.familyFor(soma);
const pool = (item, fam, all) => MODS.filter((m) => MX.modFitsPicker(m, item, fam, all ? { all: true } : undefined));
const exCompat = pool(excal, exFam, false);
const exAll = pool(excal, exFam, true);
const novaCompat = pool(nova, novaFam, false);
const somaCompat = pool(soma, somaFam, false);
const somaAll = pool(soma, somaFam, true);

/* ---------- A. data facts: Null Star and the two augments ---------- */
check('A1: 1,737 mod records in data', MODS.length === 1737, 'got ' + MODS.length);
check('A2: 1,524 unique mod names', uniq(MODS.map((m) => m.name)).length === 1524,
  'got ' + uniq(MODS.map((m) => m.name)).length);
check('A3: NO mod is literally named "Null Star"',
  MODS.filter((m) => m.name === 'Null Star').length === 0);
const neutron = modByName.get('Neutron Star');
const fission = modByName.get('Molecular Fission');
check('A4: Neutron Star exists, type Warframe Mod, compat Nova',
  neutron && neutron.type === 'Warframe Mod' && neutron.compat === 'Nova', JSON.stringify(neutron));
check('A5: Neutron Star effect mentions Null Star ("Null Star Augment: Particles deal 240 Heat Damage…")',
  neutron && neutron.effect.indexOf('Null Star Augment') === 0 && neutron.effect.indexOf('240 Heat Damage') !== -1,
  neutron && neutron.effect);
check('A6: Molecular Fission exists, type Warframe Mod, compat Nova',
  fission && fission.type === 'Warframe Mod' && fission.compat === 'Nova', JSON.stringify(fission));
check('A7: Molecular Fission effect mentions Null Stars ("Molecular Prime Augment: Enemies hit by Null Stars…")',
  fission && fission.effect.indexOf('Molecular Prime Augment') === 0 && fission.effect.indexOf('Null Stars') !== -1,
  fission && fission.effect);
const novaAugNames = uniq(MODS.filter((m) => m.compat === 'Nova').map((m) => m.name)).sort();
check('A8: Nova has exactly 5 augments in the data',
  JSON.stringify(novaAugNames) === JSON.stringify(['Antimatter Absorb', 'Antimatter Mine', 'Escape Velocity', 'Molecular Fission', 'Neutron Star']),
  novaAugNames.join(', '));
check('A9: 14 Riven records in the data',
  MODS.filter((m) => MX.isRiven(m)).length === 14, 'got ' + MODS.filter((m) => MX.isRiven(m)).length);
check('A10: 455 Warframe Mod records in the data',
  MODS.filter((m) => m.type === 'Warframe Mod').length === 455);

/* ---------- B. picker search: name + effect + compat ---------- */
const search = (p, q) => p.filter((m) => MX.pickerFilter(m, { q: q, compat: 'any', elemental: false }));
const names = (list) => uniq(list.map((m) => m.name)).sort();
check('B1: "null star" on Nova pool finds exactly the 2 augments',
  JSON.stringify(names(search(novaCompat, 'null star'))) === JSON.stringify(['Molecular Fission', 'Neutron Star']),
  names(search(novaCompat, 'null star')).join(', '));
check('B2: "null star" on Excalibur compatible pool finds nothing',
  search(exCompat, 'null star').length === 0);
check('B3: "null star" on Excalibur all-mods pool finds exactly the 2 augments',
  JSON.stringify(names(search(exAll, 'null star'))) === JSON.stringify(['Molecular Fission', 'Neutron Star']),
  names(search(exAll, 'null star')).join(', '));
check('B4: "nova" on Excalibur all-mods pool finds exactly the 5 Nova augments',
  JSON.stringify(names(search(exAll, 'nova'))) === JSON.stringify(novaAugNames),
  names(search(exAll, 'nova')).join(', '));
check('B5: "nova" on Excalibur compatible pool finds nothing (no compatible mod mentions Nova)',
  search(exCompat, 'nova').length === 0);
const heatNames = names(search(exAll, 'heat'));
check('B6: "heat" finds heat mods by effect text (Firewalker, Flame Repellent, Searing Leap)',
  ['Firewalker', 'Flame Repellent', 'Searing Leap'].every((n) => heatNames.indexOf(n) !== -1),
  heatNames.slice(0, 12).join(', '));
check('B7: search is case-insensitive when the query is normalized the way the UI does it ("NULL STAR" == "null star")',
  JSON.stringify(names(search(exAll, MX.norm('NULL STAR')))) === JSON.stringify(['Molecular Fission', 'Neutron Star']) &&
  mixerSrc.indexOf('var q = norm(state.pickerQuery);') !== -1,
  'pickerFilter takes a pre-normalized q; renderPickerList normalizes with norm() before calling it');
check('B8: name-only match still works ("vitality" finds Vitality)',
  search(exCompat, 'vitality').some((m) => m.name === 'Vitality'));
check('B9: compat match works through the same haystack ("aura" finds aura mods)',
  search(exAll, 'aura').length > 0 && search(exAll, 'aura').every((m) => (m.compat || '').toLowerCase().indexOf('aura') !== -1 || (m.name || '').toLowerCase().indexOf('aura') !== -1 || (m.effect || '').toLowerCase().indexOf('aura') !== -1));
check('B10: search composes with Elemental-only (q=heat + elemental keeps only +N% element mods)',
  search(exAll, 'heat').filter((m) => MX.pickerFilter(m, { q: 'heat', compat: 'any', elemental: true }))
    .every((m) => MX.isElementalMod(m)) &&
  search(exAll, 'heat').filter((m) => MX.pickerFilter(m, { q: 'heat', compat: 'any', elemental: true })).length > 0);
const filterSrc = mixerSrc.slice(mixerSrc.indexOf('function renderPickerList'));
check('B11: renderPickerList is the single shared filter call site (aura/stance picker uses the same pickerFilter)',
  (mixerSrc.match(/MX\.pickerFilter\(/g) || []).length === 1 &&
  filterSrc.indexOf('MX.pickerFilter(m, { q: q, compat: state.pickerCompat, elemental: state.pickerElemental })') !== -1,
  'pickerFilter call sites: ' + ((mixerSrc.match(/MX\.pickerFilter\(/g) || []).length));

/* ---------- C. Show-all pools, badges, backward compat ---------- */
check('C1: Excalibur compatible pool is 199 rows', exCompat.length === 199, 'got ' + exCompat.length);
check('C2: Excalibur all-mods pool is 455 rows (every Warframe Mod record)', exAll.length === 455, 'got ' + exAll.length);
check('C3: Nova compatible pool is 198 rows', novaCompat.length === 198, 'got ' + novaCompat.length);
check('C4: Soma Prime pool is 222 rows either way (weapons unchanged)',
  somaCompat.length === 222 && somaAll.length === 222, somaCompat.length + ' / ' + somaAll.length);
check('C5: Riven mods stay out of every pool (Excalibur compat/all, Nova, Soma)',
  [exCompat, exAll, novaCompat, somaCompat, somaAll].every((p) => p.filter((m) => MX.isRiven(m)).length === 0));
check('C6: other frames\' augments hidden OFF / shown ON (Neutron Star)',
  !exCompat.some((m) => m.name === 'Neutron Star') && exAll.some((m) => m.name === 'Neutron Star'));
check('C7: modFitsPicker 3-arg call is backward-compatible (identical to no-opts call)',
  MODS.every((m) => MX.modFitsPicker(m, excal, exFam) === MX.modFitsPicker(m, excal, exFam, undefined)) &&
  MODS.every((m) => MX.modFitsPicker(m, soma, somaFam) === MX.modFitsPicker(m, soma, somaFam, undefined)));
check('C8: badge "Nova only" for Neutron Star on Excalibur',
  MX.otherFrameBadge(neutron, excal, exFam) === 'Nova only', String(MX.otherFrameBadge(neutron, excal, exFam)));
check('C9: badge is null for a generic mod (Vitality) and for this frame\'s own augment',
  MX.otherFrameBadge(modByName.get('Vitality'), excal, exFam) === null &&
  MX.otherFrameBadge(neutron, nova, novaFam) === null);
check('C10: badge is null for weapons (no frame concept)',
  MX.otherFrameBadge(modByName.get('Serration'), soma, somaFam) === null);
check('C11: badge is built from the real compat tag (any other frame: "Loki only" pattern)',
  (() => {
    const lokiAug = MODS.find((m) => m.compat === 'Loki');
    return lokiAug && MX.otherFrameBadge(lokiAug, excal, exFam) === 'Loki only';
  })());
const auraInAll = exAll.filter((m) => m.compat === 'AURA');
console.log('   (aura-compat rows in the Excalibur all-mods pool: ' + auraInAll.length + ' — see section F)');

/* ---------- D. toggle wiring (source) ---------- */
const allBtnSrc = mixerSrc.indexOf('id=\\"mix-all\\"') !== -1 || mixerSrc.indexOf('id="mix-all"') !== -1;
check('D1: "Show all mods" button exists in the picker bar with aria-pressed',
  allBtnSrc && mixerSrc.indexOf('Show all mods') !== -1 && mixerSrc.indexOf('aria-pressed') !== -1);
const allBtnLine = mixerSrc.slice(mixerSrc.indexOf('var allBtn ='));
check('D2: toggle is hidden when pickerTarget is \'extra\' (aura/stance picker)',
  allBtnLine.indexOf("state.pickerTarget === 'extra' ? ''") !== -1, allBtnLine.slice(0, 160));
const openSrc = mixerSrc.slice(mixerSrc.indexOf('function openPicker'));
check('D3: fresh open resets pickerAll=false (like the Elemental toggle)',
  openSrc.indexOf('state.pickerAll = false') !== -1 && openSrc.indexOf('state.pickerElemental = false') !== -1);
const allHandler = mixerSrc.slice(mixerSrc.indexOf("$('mix-all')"));
const allHandlerBody = allHandler.slice(0, allHandler.indexOf('});') + 3);
check('D4: Show-all click handler only re-renders the list (calls renderPickerList)',
  allHandlerBody.indexOf('renderPickerList()') !== -1, allHandlerBody.replace(/\s+/g, ' ').slice(0, 220));
check('D5: handler does NOT rebuild the shell (no renderPicker() call, no innerHTML, no mix-pq touch)',
  !/renderPicker\(\)/.test(allHandlerBody) && allHandlerBody.indexOf('innerHTML') === -1 && allHandlerBody.indexOf('mix-pq') === -1,
  allHandlerBody.replace(/\s+/g, ' ').slice(0, 220));
check('D6: handler flips state.pickerAll and resets pickerShown',
  allHandlerBody.indexOf('state.pickerAll = !state.pickerAll') !== -1 &&
  allHandlerBody.indexOf('pickerShown = MX.PICKER_PAGE') !== -1);
check('D7: renderPickerList re-syncs the Show-all pressed look (class + aria-pressed)',
  filterSrc.indexOf("ab2.classList.toggle('mix-mode-on', state.pickerAll)") !== -1 &&
  filterSrc.indexOf("ab2.setAttribute('aria-pressed'") !== -1);
check('D8: placeholder is updated in renderPickerList from the CURRENT pool length',
  filterSrc.indexOf("pq.setAttribute('placeholder', 'Search ' + pool.length + ' mods…')") !== -1);
check('D9: pickerPool() lifts the compat filter only when pickerAll is on (opts {all:true})',
  mixerSrc.indexOf('MX.modFitsPicker(m, state.item, fam, { all: true })') !== -1);
check('D10: .mix-row wraps so the extra button fits 390px (css/style.css, untouched)',
  read('css/style.css').indexOf('.mix-row{display:flex;gap:8px;flex-wrap:wrap;}') !== -1);

/* ---------- E. won't-fit honesty through the engine ---------- */
const vit = modByName.get('Vitality');
const cp = modByName.get('Corrosive Projection');
check('E1: Excalibur + Vitality effective health is 972 (engine, real data)',
  (() => { const r = MX.buildDamage(excal, [vit], MODS, B); return r && approx(r.effectiveHealth, 972); })(),
  String(MX.buildDamage(excal, [vit], MODS, B) && MX.buildDamage(excal, [vit], MODS, B).effectiveHealth));
check('E2: adding Neutron Star to the ENGINE input changes nothing (972 — augments are uncounted either way)',
  (() => { const r = MX.buildDamage(excal, [vit, neutron], MODS, B); return r && approx(r.effectiveHealth, 972); })(),
  String(MX.buildDamage(excal, [vit, neutron], MODS, B) && MX.buildDamage(excal, [vit, neutron], MODS, B).effectiveHealth));
check('E3: the engine WOULD count Corrosive Projection unfiltered (894.24) — so the exclusion is not a no-op',
  (() => { const r = MX.buildDamage(excal, [vit, cp], MODS, B); return r && approx(r.effectiveHealth, 894.24); })(),
  String(MX.buildDamage(excal, [vit, cp], MODS, B) && MX.buildDamage(excal, [vit, cp], MODS, B).effectiveHealth));
check('E4: modFitsItem says Corrosive Projection does NOT fit a regular slot on Excalibur',
  MX.modFitsItem(cp, excal, exFam) === false);
check('E5: modFitsItem says Neutron Star does NOT fit Excalibur, but DOES fit Nova',
  MX.modFitsItem(neutron, excal, exFam) === false && MX.modFitsItem(neutron, nova, novaFam) === true);
check('E6: modFitsItem says Vitality fits Excalibur',
  MX.modFitsItem(vit, excal, exFam) === true);
check('E7: exact wont-fit note for Neutron Star on Excalibur',
  MX.wontFitNote(neutron, excal, exFam) === 'This mod is for Nova — it won\'t fit on Excalibur in the game.',
  String(MX.wontFitNote(neutron, excal, exFam)));
check('E8: exact Aura wording for Corrosive Projection on Excalibur',
  MX.wontFitNote(cp, excal, exFam) === 'This is an Aura mod — it only fits in the Aura slot, not in a regular slot on Excalibur.',
  String(MX.wontFitNote(cp, excal, exFam)));
check('E9: wontFitNote is null for a fitting mod (Vitality on Excalibur)',
  MX.wontFitNote(vit, excal, exFam) === null);
check('E10: copyText includes the won\'t-fit note for a slotted Neutron Star',
  (() => {
    const t = MX.copyText(excal, [{ mod: vit }, { mod: neutron }], null, null);
    return t.indexOf('Neutron Star — This mod is for Nova') !== -1;
  })(), MX.copyText(excal, [{ mod: vit }, { mod: neutron }], null, null));
check('E11: copyText has no won\'t-fit note when every slotted mod fits',
  MX.copyText(excal, [{ mod: vit }], null, null).indexOf('won\'t fit') === -1);
check('E12: capacityCalc charges no drain for a filtered-out mod (fixture drains Vitality 10 / Neutron Star 9)',
  (() => {
    const drains = { vitality: 10, 'neutron star': 9 };
    const filtered = MX.capacityCalc([{ mod: vit, pol: 'none' }], null, drains, true);
    const unfiltered = MX.capacityCalc([{ mod: vit, pol: 'none' }, { mod: neutron, pol: 'none' }], null, drains, true);
    return filtered.used === 10 && unfiltered.used === 19;
  })());
check('E13: capNow() filters non-fitting slots before capacityCalc (source: the filter is the honesty rule)',
  mixerSrc.indexOf('slots = state.slots.filter(function (s) { return !s.mod || MX.modFitsItem(s.mod, state.item, state.family); })') !== -1);
check('E14: renderDamage passes only fitting mods to buildDamage (fittingSlotMods)',
  mixerSrc.indexOf('var mods = fittingSlotMods();') !== -1 &&
  mixerSrc.indexOf('return slotMods().filter(function (m) { return MX.modFitsItem(m, state.item, state.family); });') !== -1);
check('E15: renderElements skips non-fitting slotted mods (source)',
  mixerSrc.indexOf('if (s.mod && (!state.item || !state.family || MX.modFitsItem(s.mod, state.item, state.family)))') !== -1);
check('E16: won\'t-fit entries are appended to uncounted[] on BOTH the frame and weapon damage paths',
  (mixerSrc.match(/\.uncounted = \(.*\.uncounted \|\| \[\]\)\.concat\(wontFitEntries\(\)\)/g) || []).length === 2);
check('E17: the no-damage (Zaw) branch still renders won\'t-fit entries instead of clearing the list',
  mixerSrc.indexOf('var zf = wontFitEntries();') !== -1 && mixerSrc.indexOf("if (zf.length) renderLimits({ uncounted: zf });") !== -1);
check('E18: slot card shows the mod AND the plain-words note underneath (source)',
  mixerSrc.indexOf("var wontFit = state.item && state.family ? MX.wontFitNote(mod, state.item, state.family) : null;") !== -1 &&
  mixerSrc.indexOf("if (wontFit) html += '<p class=\"mix-warn\">' + esc(wontFit) + '</p>';") !== -1);
check('E19: non-fitting ELEMENTAL mods exist, so the Elements filter matters (8 in the Excalibur all-pool)',
  (() => {
    const bad = exAll.filter((m) => !MX.modFitsItem(m, excal, exFam) && MX.elementOfMod(m));
    const simulated = bad.map((m) => ({ name: m.name, element: MX.elementOfMod(m) }));
    const kept = exAll.filter((m) => MX.modFitsItem(m, excal, exFam) && MX.elementOfMod(m));
    return bad.length === 8 && MX.combineElements(simulated).length > 0 && kept.every((m) => MX.modFitsItem(m, excal, exFam));
  })(), exAll.filter((m) => !MX.modFitsItem(m, excal, exFam) && MX.elementOfMod(m)).map((m) => m.name).join(', '));

/* ---------- F. Aura mods in the regular-slot pool (builder's flagged finding) ---------- */
check('F1: Show-all DOES surface Aura mods in the regular-slot frame pool (36 AURA-compat rows)',
  auraInAll.length === 36 && auraInAll.some((m) => m.name === 'Corrosive Projection'),
  auraInAll.slice(0, 8).map((m) => m.name).join(', '));
check('F2: Corrosive Projection is NOT in the compatible pool (only via Show-all)',
  !exCompat.some((m) => m.name === 'Corrosive Projection'));
check('F3: that follows the spec literally — "all Warframe Mod records" (type Warframe Mod, 455 rows)',
  exAll.length === 455 && exAll.every((m) => m.type === 'Warframe Mod'));
check('F4: the honesty rule handles it — Aura mod gets the Aura note, not a "for AURA" note',
  MX.wontFitNote(cp, excal, exFam).indexOf('Aura mod') !== -1 &&
  MX.wontFitNote(cp, excal, exFam).indexOf('for AURA') === -1);
check('F5: the honesty rule excludes it from damage (E3/E4 prove the engine would otherwise count it)',
  MX.modFitsItem(cp, excal, exFam) === false);
check('F6: FLAG — the picker badge for an Aura mod reads "AURA only", duplicating its "AURA" compat badge',
  MX.otherFrameBadge(cp, excal, exFam) === 'AURA only',
  'badge=' + String(MX.otherFrameBadge(cp, excal, exFam)) + ' (see report: cosmetic, not a correctness gap)');

/* ---------- G. release stamps ---------- */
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
  const stamps = (read(f).match(/\?v=2\.24\.50/g) || []);
  const allV = (read(f).match(/\?v=[\d.]+/g) || []);
  if (stamps.length) { stampFiles++; stampTotal += stamps.length; }
  allV.forEach((st) => { if (st !== '?v=' + VER) staleStamps.push(f + ':' + st); });
});
check('G6: HTML ?v= stamps are all ' + VER + ' (828 across 36 files, 0 stale)',
  stampTotal === 828 && stampFiles === 36 && staleStamps.length === 0,
  'total=' + stampTotal + ' files=' + stampFiles + ' stale=' + staleStamps.slice(0, 5).join(' | '));
check('G7: mixer.html differs from pushed v2.24.49 ONLY by its ?v= stamps',
  (() => {
    const a = fs.readFileSync(path.join(PUSH, 'mixer.html'), 'utf8').replace(/\?v=2\.24\.49/g, '?v=2.24.50');
    return a === read('mixer.html');
  })());
const changelog = readJSON('changelog.json');
check('G8: changelog.json leads with ' + VER + ' (100 entries total)',
  Array.isArray(changelog) && changelog.length === 100 && changelog[0].version === VER,
  changelog[0] && changelog[0].version + ' / ' + changelog.length);
check('G9: changelog history kept (2.24.49 second, not rewritten)',
  changelog[1] && changelog[1].version === OLD);
check('G10: version.json notes lead with the all-mods picker headline',
  Array.isArray(rootVer.notes) && rootVer.notes.length > 0 && rootVer.notes[0].indexOf('MOD MIXER') !== -1 &&
  rootVer.notes[0].indexOf('null star') !== -1);
check('G11: version.json notes honestly state the companion gap',
  rootVer.notes.some((n) => n.indexOf('companion mods') !== -1 && n.indexOf("aren't offered") !== -1));
const stampsTest = read('tools/vaulty-probe/test-release-stamps.js');
check('G12: test-release-stamps.js rolled to VER ' + VER + ' / OLD ' + OLD,
  stampsTest.indexOf("const VER = '" + VER + "'") !== -1 && stampsTest.indexOf("const OLD = '" + OLD + "'") !== -1);
const uiTest = read('tools/vaulty-probe/test-ui-2.24.48.js');
check('G13: test-ui-2.24.48.js U28 guard rolled to ' + VER,
  uiTest.indexOf("version stamps read 2.24.50") !== -1 && uiTest.indexOf("'2.24.50'") !== -1);
check('G14: js/mixer.js file header reads v' + VER,
  mixerSrc.indexOf('/* The Foundry — Mod Mixer (v' + VER + ').') === 0);

/* ---------- H. change set vs pushed v2.24.49 (checksum diff, not git) ---------- */
function sameFile(rel) {
  try {
    return fs.readFileSync(path.join(ROOT, rel)).equals(fs.readFileSync(path.join(PUSH, rel)));
  } catch (e) { return false; }
}
function walk(dir, base) {
  let out = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    if (e.name === '.git') return;
    const p = path.join(dir, e.name);
    const rel = path.join(base, e.name);
    if (e.isDirectory()) out.push(...walk(p, rel));
    else out.push(rel);
  });
  return out;
}
const workFiles = walk(ROOT, '');
const pushFiles = walk(PUSH, '');
const changed = workFiles.filter((f) => pushFiles.indexOf(f) !== -1 && !sameFile(f));
const added = workFiles.filter((f) => pushFiles.indexOf(f) === -1 && f !== path.join('tools', 'vaulty-probe', 'verify-v2.24.50.js'));
const addedRaw = workFiles.filter((f) => pushFiles.indexOf(f) === -1);
const removed = pushFiles.filter((f) => workFiles.indexOf(f) === -1);
check('H1: change set vs pushed v2.24.49 is 45 paths (44 modified + 1 new, 0 removed)',
  changed.length === 44 && added.length === 1 && removed.length === 0,
  'changed=' + changed.length + ' added=' + added.join(',') + ' removed=' + removed.join(',') +
  ' (this verify script itself is a 2nd added file, excluded from the build\'s change set: ' + addedRaw.join(', ') + ')');check('H2: the 1 new path is tools/vaulty-probe/test-mixer-2.24.50.js',
  added.length === 1 && added[0] === path.join('tools', 'vaulty-probe', 'test-mixer-2.24.50.js'),
  added.join(', '));
check('H3: all 36 HTML files are among the changed paths (stamps only)',
  changed.filter((f) => f.endsWith('.html')).length === 36,
  'html changed=' + changed.filter((f) => f.endsWith('.html')).length);
check('H4: css/style.css untouched', sameFile('css/style.css'));
check('H5: firestore.rules untouched', sameFile('firestore.rules'));
check('H6: data/site/videos.json untouched (GHS video still present)',
  sameFile(path.join('data', 'site', 'videos.json')) &&
  readJSON(path.join('data', 'site', 'videos.json')).some((v) => JSON.stringify(v).indexOf('3I6fezEFOaw') !== -1));
check('H7: no data file touched except data/site/version.json',
  changed.filter((f) => f.indexOf('data' + path.sep) === 0).length === 1 &&
  changed.indexOf(path.join('data', 'site', 'version.json')) !== -1,
  changed.filter((f) => f.indexOf('data' + path.sep) === 0).join(', '));
check('H8: js/mod-builder.js untouched (no damage-engine change)',
  sameFile(path.join('js', 'mod-builder.js')));
check('H9: no companion picker built (no companion family in mixer.js)',
  MX.familyFor({ kind: 'companion' }) === null && mixerSrc.indexOf('Companion Mod') === -1 &&
  !/familyFor[\s\S]{0,400}companion/i.test(mixerSrc));
check('H10: push-directory baseline really is v2.24.49',
  JSON.parse(fs.readFileSync(path.join(PUSH, 'version.json'), 'utf8')).version === OLD);
console.log('   changed paths: ' + changed.length + ' | added: ' + added.join(', ') + ' | removed: ' + removed.length);

/* ---------- I. no invented mod stats / names / effects in the new code ---------- */
const addedLines = [];
pushMixerSrc.split('\n');
const pushLines = new Set(pushMixerSrc.split('\n'));
mixerSrc.split('\n').forEach((l) => { if (!pushLines.has(l)) addedLines.push(l); });
check('I1: no added line in js/mixer.js carries an invented stat ("+N%" number) outside the pre-existing comment pattern',
  addedLines.filter((l) => /\+?\d+(\.\d+)?%/.test(l) && l.indexOf('"+N% <Element>"') === -1).length === 0,
  addedLines.filter((l) => /\+?\d+(\.\d+)?%/.test(l)).join(' | ').slice(0, 200));
check('I2: any mod name appearing in added lines is a REAL mod from the data, and appears only in a comment (no hardcoded mod name in added code)',
  (() => {
    const hits = addedLines.filter((l) => l.indexOf('Neutron Star') !== -1 || l.indexOf('Molecular Fission') !== -1 || l.indexOf('Corrosive Projection') !== -1);
    return hits.length === 1 && hits[0].trim().indexOf('finds the Null Star augments') !== -1 &&
      modByName.has('Neutron Star') && modByName.has('Molecular Fission');
  })(),
  addedLines.filter((l) => l.indexOf('Neutron') !== -1 || l.indexOf('Molecular') !== -1 || l.indexOf('Corrosive') !== -1).join(' | ').slice(0, 200));
check('I3: the note wordings use the mod\'s own compat + the item name (dynamic), never a hardcoded example',
  mixerSrc.indexOf("'This mod is for ' + c + \" — it won't fit on \" + item.name + ' in the game.'") !== -1);
check('I4: every mod name the new test file asserts exists in the Vault data (spot: Neutron Star, Molecular Fission, Corrosive Projection, Firewalker, Flame Repellent, Searing Leap, Vitality, Serration)',
  ['Neutron Star', 'Molecular Fission', 'Corrosive Projection', 'Firewalker', 'Flame Repellent', 'Searing Leap', 'Vitality', 'Serration']
    .every((n) => modByName.has(n)));

/* ---------- J. hygiene: node --check on every JS file the build touched ---------- */
['js/mixer.js', 'js/update-notify.js', 'sw.js', 'tools/vaulty-probe/test-mixer-2.24.50.js',
 'tools/vaulty-probe/test-release-stamps.js', 'tools/vaulty-probe/test-ui-2.24.48.js'].forEach((f) => {
  let ok = true, err = '';
  try { execSync('node --check ' + path.join(ROOT, f), { encoding: 'utf8' }); } catch (e) { ok = false; err = (e.stderr || e.message || '').split('\n')[0]; }
  check('J1: node --check passes on ' + f, ok, err);
});

console.log('\n== verify-v2.24.50: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

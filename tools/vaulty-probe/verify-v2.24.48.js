/* v2.24.48 INDEPENDENT VERIFICATION.
   This script does NOT trust the builders' tests: it re-derives the
   headline numbers by hand from the raw data files and the wiki
   formulas written in the v2.24.47 build log and the v2.24.48 research
   file, then compares them against the engine AND the mixer's own
   damage path. It also re-checks the release stamps, capacity rules,
   Focus symbols, set bonuses, duplicate guard, CSS claims and data
   counts. Exit 1 on any failure.
   Usage: node tools/vaulty-probe/verify-v2.24.48.js */
'use strict';
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..', '..');
const SITE = path.join(ROOT, 'data', 'site');
const read = (f) => JSON.parse(fs.readFileSync(path.join(SITE, f), 'utf8'));
function readParts(prefix) {
  const out = [];
  const re = new RegExp('^' + prefix + '\\d+\\.json$');
  fs.readdirSync(SITE).filter((f) => re.test(f)).sort()
    .forEach((f) => { out.push(...read(f)); });
  return out;
}
const B = require(path.join(ROOT, 'js', 'mod-builder.js'));
const MX = require(path.join(ROOT, 'js', 'mixer.js'));

const FRAMES = readParts('warframes-');
const WEAPONS = readParts('weapons-');
const MODS = readParts('mods-');
const find = (list, name) => list.filter((x) => x.name === name);
const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
const mixerSrc = fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8');
const mixerHtml = fs.readFileSync(path.join(ROOT, 'mixer.html'), 'utf8');
const focusHtml = fs.readFileSync(path.join(ROOT, 'focus.html'), 'utf8');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}
const approx = (a, b, tol) => Math.abs(a - b) <= (tol || 0.01);

/* ---------- 1. release stamps ---------- */
check('S1: root version.json reads 2.24.48',
  JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version === '2.24.48');
check('S2: data/site/version.json reads 2.24.48',
  JSON.parse(fs.readFileSync(path.join(SITE, 'version.json'), 'utf8')).version === '2.24.48');
check('S3: TV_BUILD_VERSION, BAKED and CACHE_NAME all read 2.24.48',
  fs.readFileSync(path.join(ROOT, 'js', 'update-notify.js'), 'utf8').includes("TV_BUILD_VERSION = '2.24.48'") &&
  fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes("BAKED = '2.24.48'") &&
  fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("foundry-v2.24.48"));
let htmlFiles = [];
(function walk(dir) {
  fs.readdirSync(dir).forEach((f) => {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'node_modules') walk(p); }
    else if (f.endsWith('.html')) htmlFiles.push(p);
  });
})(ROOT);
let badStamps = [], stale47 = [];
htmlFiles.forEach((f) => {
  const t = fs.readFileSync(f, 'utf8');
  (t.match(/\?v=[0-9.]+/g) || []).forEach((s) => { if (s !== '?v=2.24.48') badStamps.push(path.basename(f) + ':' + s); });
  if (t.indexOf('2.24.47') !== -1) stale47.push(path.basename(f));
});
check('S4: every ?v= stamp in every HTML file is 2.24.48 (' + htmlFiles.length + ' files)',
  badStamps.length === 0, badStamps.slice(0, 5).join(', '));
check('S5: no stale 2.24.47 string in any HTML file', stale47.length === 0, stale47.join(', '));
const changelog = JSON.parse(fs.readFileSync(path.join(ROOT, 'changelog.json'), 'utf8'));
check('S6: changelog.json leads with 2.24.48 (98 entries)',
  changelog.length === 98 && changelog[0].version === '2.24.48',
  'entries=' + changelog.length + ' head=' + (changelog[0] && changelog[0].version));

/* ---------- 2. headline damage numbers, by hand ---------- */
const soma = find(WEAPONS, 'Soma Prime')[0];
check('D1: Soma Prime base stats are 12 dmg, 30% crit, 3.0x mult, 15/s',
  soma.totalDamage === 12 && soma.criticalChance === 30 &&
  soma.criticalMultiplier === 3 && soma.fireRate === 15);
/* Hand calc: 12 x 2.65 x (1 + 0.30 x (3 - 1)) = 50.88. Pass the
   WRONG +40% Serration entry to the mixer path on purpose: the
   mixer must resolve by name, never trust the picked entry. */
const serr40 = find(MODS, 'Serration').filter((m) => m.effect === '+40% Damage')[0];
const handSerr = 12 * (1 + 165 / 100) * (1 + 0.30 * (3 - 1));
const mixSerr = MX.buildDamage(soma, [serr40], MODS, B);
check('D2: mixer path Soma + Serration = 50.88 even from the +40% entry (resolveMod)',
  !!serr40 && approx(handSerr, 50.88, 0.001) && mixSerr && approx(mixSerr.avgPerShot, 50.88, 0.001),
  'hand=' + handSerr + ' mixer=' + (mixSerr && mixSerr.avgPerShot));
/* Full 8-mod build, hand-computed step by step (same as v2.24.47). */
const handBase = 12 * (1 + 165 / 100);
const handElem = handBase * (1 + (60 + 60) / 100);
const handCC = 30 * (1 + 150 / 100);
const handCD = 3 * (1 + 120 / 100);
const handCrit = 1 + (handCC / 100) * (handCD - 1);
const handPellets = 1 * (1 + 90 / 100);
const handShot = handElem * handCrit * handPellets * 1.55;
const fullNames = ['Serration', 'Split Chamber', 'Point Strike', 'Vital Sense',
  'Malignant Force', 'Rime Rounds', 'Hunter Munitions', 'Primed Bane Of Grineer'];
/* Feed the mixer the FIRST Vault entry for each name (several are
   wrong/low duplicates) — the mixer path must still land on the
   verified numbers via resolveMod/CURATED. */
const fullFirsts = fullNames.map((n) => find(MODS, n)[0]);
const mixFull = MX.buildDamage(soma, fullFirsts, MODS, B);
check('D3: mixer path 8-mod build = 1,071/shot (hand 1,071.36)',
  mixFull && approx(mixFull.avgPerShot, handShot, 0.01) && Math.round(mixFull.avgPerShot) === 1071,
  'hand=' + handShot.toFixed(2) + ' mixer=' + (mixFull && mixFull.avgPerShot.toFixed(2)));
check('D4: mixer path DPS = 16,071 (hand 16,070.4)',
  mixFull && Math.round(mixFull.dps) === 16071, String(mixFull && Math.round(mixFull.dps)));
const nm = B.effectiveDamage(mixFull.avgPerShot, 'normal');
const sp = B.effectiveDamage(mixFull.avgPerShot, 'steelpath');
check('D5: mixer build normal effective = 468, Steel Path = 107',
  Math.round(nm.effective) === 468 && Math.round(sp.effective) === 107,
  'normal=' + nm.effective.toFixed(1) + ' sp=' + sp.effective.toFixed(1));
check('D6: Hunter Munitions is uncounted by the mixer path, with a reason',
  mixFull && mixFull.uncounted.some((u) => u.mod === 'Hunter Munitions' && u.reason));

/* ---------- 3. capacity rules, by hand from the wiki ---------- */
/* Wiki Mod page table: drain 0-1 +0, 2-5 +1, 6-9 +2, 10-13 +3, 14-16 +4. */
const wikiTable = { 0: 0, 1: 0, 2: 1, 3: 1, 4: 1, 5: 1, 6: 2, 7: 2, 8: 2, 9: 2, 10: 3, 11: 3, 12: 3, 13: 3, 14: 4, 15: 4, 16: 4 };
let tableOk = true, tableBad = [];
Object.keys(wikiTable).forEach((d) => {
  if (MX.mismatchExtra(+d) !== wikiTable[d]) { tableOk = false; tableBad.push(d); }
});
check('C1: mismatchExtra reproduces the wiki +25% table for drains 0-16', tableOk, 'bad: ' + tableBad.join(','));
check('C2: Serration 14 drain -> 7 matching, 18 mismatched',
  MX.slotDrain(14, 'madurai', 'madurai') === 7 && MX.slotDrain(14, 'vazarin', 'madurai') === 18);
check('C3: Intensify 11 drain -> 6 matching, 14 mismatched (wiki worked example)',
  MX.slotDrain(11, 'madurai', 'madurai') === 6 && MX.slotDrain(11, 'vazarin', 'madurai') === 14);
check('C4: neutral slot charges listed drain; universal mod halves in any slot',
  MX.slotDrain(14, 'none', 'madurai') === 14 && MX.slotDrain(14, 'none', 'universal') === 7);
check('C5: aura/stance 9 drain -> 18 matched, 9 neutral, 7 mismatched (80% floor)',
  MX.auraBonus(9, 'madurai', 'madurai') === 18 && MX.auraBonus(9, 'none', 'madurai') === 9 &&
  MX.auraBonus(9, 'vazarin', 'madurai') === 7);
check('C6: capacityCalc end-to-end — Serration mismatched uses 18 of 60',
  (function () {
    const slots = [{ mod: { name: 'Serration', polarity: 'madurai' }, pol: 'vazarin' }];
    for (let i = 1; i < 8; i++) slots.push({ mod: null, pol: 'none' });
    const c = MX.capacityCalc(slots, null, { serration: 14 }, true);
    return c.used === 18 && c.capacity === 60 && c.over === false;
  })());
check('C7: capacityCalc end-to-end — Steel Charge mismatched adds 7 bonus',
  (function () {
    const slots = [];
    for (let i = 0; i < 8; i++) slots.push({ mod: null, pol: 'none' });
    const extra = { mod: { name: 'Steel Charge', polarity: 'madurai' }, pol: 'vazarin', kind: 'aura' };
    const c = MX.capacityCalc(slots, extra, { 'steel charge': 9 }, true);
    return c.bonus === 7 && c.capacity === 67 && c.used === 0;
  })());

/* ---------- 4. Focus symbols ---------- */
const symKeys = Object.keys(MX.POLARITY_SYMBOLS);
check('F1: symbol map has all 5 schools + Penjaga/Umbra/Universal/none (9 keys)',
  ['madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra', 'universal', 'none']
    .every((k) => symKeys.indexOf(k) !== -1), symKeys.join(','));
const motifs = symKeys.map((k) => MX.POLARITY_SYMBOLS[k].motif);
const tints = symKeys.map((k) => MX.POLARITY_SYMBOLS[k].tint);
check('F2: all 9 marks have distinct motifs and distinct tints',
  new Set(motifs).size === 9 && new Set(tints).size === 9, motifs.join(','));
check('F3: seal motifs match the wiki Module:Focus/data (cloud/tree/mountain/wave/crystal)',
  MX.POLARITY_SYMBOLS.madurai.motif === 'cloud' &&
  MX.POLARITY_SYMBOLS.naramon.motif === 'tree' &&
  MX.POLARITY_SYMBOLS.unairu.motif === 'mountain' &&
  MX.POLARITY_SYMBOLS.vazarin.motif === 'wave' &&
  MX.POLARITY_SYMBOLS.zenurik.motif === 'crystal');
check('F4: every motif in the map has an SVG in POLARITY_SVG (inline geometry, no images)',
  motifs.every((m) => MX.POLARITY_SVG[m] && MX.POLARITY_SVG[m].indexOf('<') === 0));
/* A mention of the filename inside a code comment is not a copy or a
   hotlink — strip comments first, then look for real references. */
function stripComments(t) {
  return t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1');
}
check('F5: no FocusLens art or wiki CDN hotlink in mixer.html / focus.html / js/mixer.js',
  [mixerHtml, focusHtml, stripComments(mixerSrc)].every((t) =>
    t.indexOf('FocusLens') === -1 && t.indexOf('wikia.nocookie') === -1));
check('F6: UI labels the marks as original Vault-drawn work, not official art (both pages)',
  mixerHtml.indexOf('original Vault-drawn marks') !== -1 &&
  mixerHtml.indexOf('not official Warframe artwork') !== -1 &&
  focusHtml.indexOf('original Vault-drawn symbols') !== -1 &&
  focusHtml.indexOf('not official Warframe artwork') !== -1);
check('F7: focus.json has exactly the 5 schools and focus.html renders them via polSymbolSVG',
  read('focus.json').schools.map((s) => s.name.toLowerCase()).sort().join(',') ===
    'madurai,naramon,unairu,vazarin,zenurik' &&
  focusHtml.indexOf('FM.polSymbolSVG(name)') !== -1);
check('F8: mixer legend shows all 8 non-none marks with matching tints',
  ['madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra', 'universal']
    .every((k) => mixerHtml.indexOf('mix-tint-' + k) !== -1 &&
      mixerHtml.indexOf('data-motif="' + MX.POLARITY_SYMBOLS[k].motif + '"') !== -1));

/* ---------- 5. set bonuses ---------- */
/* Wiki Set Mods page values, hard-coded here from the wiki text. */
const wikiSets = {
  Augur: [40, 80, 120, 160, 200, 240],
  Gladiator: [10, 20, 30, 40, 50, 60],
  Vigilante: [5, 10, 15, 20, 25, 30],
  Hunter: [25, 50, 75, 100, 125, 150],
  Mecha: ['every 60s for 3s, spread in 7.5m', 'every 45s for 6s, spread in 15m',
    'every 30s for 9s, spread in 22.5m', 'every 15s for 12s, spread in 30m']
};
let setsOk = true, setsBad = [];
Object.keys(wikiSets).forEach((s) => {
  if (JSON.stringify(MX.SET_BONUSES[s].levels) !== JSON.stringify(wikiSets[s])) { setsOk = false; setsBad.push(s); }
});
check('T1: the five documented set tables match the wiki Set Mods page exactly', setsOk, 'bad: ' + setsBad.join(','));
const setCounts = {};
MODS.forEach((m) => { const s = MX.setOfMod(m.name); if (s) setCounts[s] = (setCounts[s] || 0) + 1; });
check('T2: data set counts are Augur 6 / Gladiator 6 / Vigilante 6 / Hunter 6 / Mecha 4',
  setCounts.Augur === 6 && setCounts.Gladiator === 6 && setCounts.Vigilante === 6 &&
  setCounts.Hunter === 6 && setCounts.Mecha === 4, JSON.stringify(setCounts));
check('T3: the other 11 set prefixes return null (never invented)',
  ['Tek', 'Synth', 'Strain', 'Aero', 'Carnis', 'Jugulus', 'Motus', 'Proton', 'Saxum', 'Sacrificial', 'Umbral']
    .every((s) => MX.setBonusText(s, 2) === null));
check('T4: setSummary counts a documented set and labels an undocumented one',
  (function () {
    const s = MX.setSummary(['Augur Accord', 'Augur Message', 'Tek Assault']);
    const a = s.filter((x) => x.set === 'Augur')[0];
    const t = s.filter((x) => x.set === 'Tek')[0];
    return a && a.count === 2 && a.documented && a.bonus === '+80% of energy spent on abilities converted to shields' &&
      t && t.count === 1 && !t.documented && t.bonus === null;
  })());
/* Mecha Empowered is a compat-AURA set mod: slotted in the aura slot
   it must still count toward the Mecha set. renderSets builds its
   name list from the 8 regular slots only, so check the source. */
check('T5: renderSets counts the aura/stance slot toward set bonuses (Mecha Empowered is an aura)',
  (function () {
    const m = mixerSrc.match(/function renderSets\(\)[\s\S]*?^  \}/m);
    return !!m && m[0].indexOf('extra') !== -1;
  })(), 'renderSets reads slotMods() only — aura-slot set mods are not counted');

/* ---------- 6. duplicate-mod guard ---------- */
check('G1: duplicateOf refuses the same mod name, case-insensitively',
  MX.duplicateOf({ name: 'Serration' }, [{ mod: { name: 'serration' }, label: 'Slot 3' }]) === 'Slot 3');
check('G2: duplicateOf returns null for a different mod and for empty holders',
  MX.duplicateOf({ name: 'Serration' }, [{ mod: { name: 'Split Chamber' }, label: 'Slot 1' }]) === null &&
  MX.duplicateOf({ name: 'Serration' }, []) === null);
check('G3: the picker duplicate check includes the aura/stance slot in its holders',
  mixerSrc.indexOf("holders.push({ mod: state.extra.mod") !== -1);

/* ---------- 7. UI pass claims ---------- */
const cyanRe = /(#00d2ff|#0090b8|#0093c4|#00c8f5|#5ee6ff|0,210,255|0,144,184)/;
let uiBad = [];
css.split('}').forEach((b) => {
  const sel = (b.split('{')[0] || '').trim();
  if ((/\.btn\.primary/.test(sel) || /\.chip\.active/.test(sel) ||
       /#sidebar nav a\.active/.test(sel) || /#tabbar a\.active/.test(sel)) && cyanRe.test(b)) {
    uiBad.push(sel.slice(0, 70));
  }
});
check('U1: no cyan in any .btn.primary / .chip.active / sidebar-active / tabbar-active rule block',
  uiBad.length === 0, uiBad.join(' | '));
check('U2: v2.24.48 CSS blocks exist (mixer + full-app UI pass)',
  css.indexOf('v2.24.48: Mod Mixer') !== -1 && css.indexOf('v2.24.48: FULL-APP UI PASS') !== -1);
const rmBlocks = css.match(/@media\s*\(\s*prefers-reduced-motion[^)]*\)\s*\{/g) || [];
check('U3: prefers-reduced-motion blocks intact (28 @media blocks incl. the new guard)',
  rmBlocks.length === 28, 'found ' + rmBlocks.length);
check('U4: CSS braces balance', (css.match(/{/g) || []).length === (css.match(/}/g) || []).length);
const needIds = [
  ['mixer.html', mixerHtml, ['mix-q', 'mix-count', 'mix-items', 'mix-builder', 'mix-builder-head', 'mix-cap', 'mix-slots', 'mix-elements', 'mix-sets', 'mix-damage', 'mix-limits', 'mix-picker', 'mix-legend']],
  ['focus.html', focusHtml, ['f-detail', 'f-schools', 'f-table', 'f-farm', 'related']],
  ['mod-builder.html', fs.readFileSync(path.join(ROOT, 'mod-builder.html'), 'utf8'), ['mb-frame', 'mb-weapon', 'mb-gauge-arc', 'mb-suggest', 'mb-copy', 'mb-clear-weapon']]
];
let idsOk = true, idsBad = [];
needIds.forEach(([file, html, ids]) => {
  ids.forEach((id) => { if (html.indexOf('id="' + id + '"') === -1) { idsOk = false; idsBad.push(file + '#' + id); } });
});
check('U5: key ids the JS needs are still present on mixer/focus/mod-builder pages', idsOk, idsBad.join(', '));
check('U6: mixer legend tints exist as CSS classes with the map values',
  ['madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra', 'universal']
    .every((k) => css.indexOf('.mix-tint-' + k + '{color:' + MX.POLARITY_SYMBOLS[k].tint + '}') !== -1));

/* ---------- 8. data counts + open questions ---------- */
check('X1: data counts re-checked (123 frames / 648 weapons / 1,737 mods)',
  FRAMES.length === 123 && WEAPONS.length === 648 && MODS.length === 1737,
  FRAMES.length + '/' + WEAPONS.length + '/' + MODS.length);
check('X2: GHS video 3I6fezEFOaw still present in videos.json',
  JSON.stringify(read('videos.json')).indexOf('3I6fezEFOaw') !== -1);
let changed = [];
try {
  changed = execSync('git diff --name-only', { cwd: ROOT, encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean);
} catch (e) {}
check('X3: firestore.rules untouched in the working copy',
  changed.indexOf('firestore.rules') === -1);
check('X4: no data file modified except version.json (+ pre-existing countdowns.json)',
  !changed.some((f) => f.indexOf('data/site/') === 0 &&
    f !== 'data/site/version.json' && f !== 'data/site/countdowns.json'),
  changed.filter((f) => f.indexOf('data/') === 0).join(', '));
check('X5: no new image files added (git status shows no image paths)',
  (function () {
    let st = '';
    try { st = execSync('git status --short', { cwd: ROOT, encoding: 'utf8' }); } catch (e) {}
    return !/\.(png|jpe?g|svg|gif|webp|ico)\s*$/.test(st);
  })());

console.log('\n== verify-v2.24.48: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

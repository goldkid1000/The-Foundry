/* v2.24.47 fixtures: MOD BUILDER ENGINE.
   The builder must compute real damage from the Vault's own data and
   never invent a stat. These tests run the engine (js/mod-builder.js)
   in Node against the real data files — no DOM, no browser.
   Usage: node tools/vaulty-probe/test-mod-builder.js */
'use strict';
const fs = require('fs');
const path = require('path');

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
const AI = require(path.join(ROOT, 'js', 'ai-builder.js'));

const FRAMES = readParts('warframes-');
const WEAPONS = readParts('weapons-');
const MODS = readParts('mods-');
const VIDEOS = read('videos.json');
const byName = (list) => {
  const m = new Map();
  list.forEach((x) => { if (!m.has(x.name)) m.set(x.name, x); });
  return m;
};
const frameByName = byName(FRAMES);
const weaponByName = byName(WEAPONS);
/* mod lookup goes through the engine's duplicate resolver, exactly
   like the builder page does — never a raw first match. */
const modByName = new Map();
MODS.forEach((m) => { if (!modByName.has(m.name)) modByName.set(m.name, B.resolveMod(MODS, m.name)); });
const pick = (...names) => names.map((n) => modByName.get(n)).filter(Boolean);

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}
const approx = (a, b, tol) => Math.abs(a - b) <= (tol || 0.01);

/* ---------- 1. data counts (re-checked, not assumed) ---------- */
check('D1: 123 Warframes in the data', FRAMES.length === 123, String(FRAMES.length));
check('D2: 648 weapons in the data', WEAPONS.length === 648, String(WEAPONS.length));
check('D3: 1,737 mods in the data', MODS.length === 1737, String(MODS.length));
check('D4: 154 videos in the data', VIDEOS.length === 154, String(VIDEOS.length));
check('D5: 611 weapons have base damage (37 Zaw parts have 0)',
  WEAPONS.filter((w) => w.totalDamage > 0).length === 611,
  String(WEAPONS.filter((w) => w.totalDamage > 0).length));
check('D6: the 37 zero-damage weapons are all Zaw strike parts',
  WEAPONS.filter((w) => !w.totalDamage).every((w) => w.type === 'Melee' && /Zaw|strike component/i.test(w.description || '')));

/* ---------- 2. no-mods identity: the engine returns the Vault's own numbers ---------- */
let identityBad = [];
WEAPONS.filter((w) => w.totalDamage > 0).forEach((w) => {
  const r = B.computeWeapon(w, [], { faction: 'grineer' });
  if (!r || !approx(r.perShotNoCrit, w.totalDamage) ||
      !approx(r.critChance, w.criticalChance || 0) ||
      !approx(r.pellets, w.type === 'Melee' || w.type === 'Archmelee' ? 1 : (w.multishot || 1)) ||
      !approx(r.fireRate, w.fireRate || 0) ||
      !approx(r.statusChance, Math.min(100, w.statusChance || 0))) identityBad.push(w.name);
});
check('I1: every weapon with no mods computes exactly its Vault base stats',
  identityBad.length === 0, identityBad.slice(0, 5).join(', '));
let frameBad = [];
FRAMES.forEach((f) => {
  const r = B.computeFrame(f, []);
  if (r.strength !== 100 || r.duration !== 100 || r.range !== 100 || r.efficiency !== 100 ||
      !approx(r.health, f.health || 0) || !approx(r.armor, f.armor || 0) ||
      !approx(r.shields, f.shield || 0) || !approx(r.energy, f.energy || 0)) frameBad.push(f.name);
});
check('I2: every Warframe with no mods computes exactly its Vault base stats',
  frameBad.length === 0, frameBad.slice(0, 5).join(', '));
check('I3: the builder page loads all 123 Warframes (warframes parts = 2)',
  fs.readFileSync(path.join(ROOT, 'mod-builder.html'), 'utf8')
    .includes("getJSONParts('data/site/warframes', 2)"));

/* ---------- 3. a damage mod raises damage; removing it lowers it ---------- */
const soma = weaponByName.get('Soma Prime');
const serr = pick('Serration');
const bare = B.computeWeapon(soma, [], { faction: 'grineer' });
const withSerr = B.computeWeapon(soma, serr, { faction: 'grineer' });
check('M1: Serration raises Soma Prime damage per shot',
  withSerr.avgPerShot > bare.avgPerShot,
  bare.avgPerShot + ' -> ' + withSerr.avgPerShot);
check('M2: removing Serration returns to the bare number',
  approx(B.computeWeapon(soma, [], { faction: 'grineer' }).avgPerShot, bare.avgPerShot));
check('M3: Serration math is exact: 12 x 2.65 x crit 1.6 = 50.88',
  approx(withSerr.avgPerShot, 12 * 2.65 * (1 + 0.30 * (3 - 1)), 0.01),
  String(withSerr.avgPerShot));

/* ---------- 4. Steel Path numbers are lower (armor scaling) ---------- */
const fullBuild = pick('Serration', 'Split Chamber', 'Point Strike', 'Vital Sense',
  'Malignant Force', 'Rime Rounds', 'Hunter Munitions', 'Primed Bane Of Grineer');
const full = B.computeWeapon(soma, fullBuild, { faction: 'grineer' });
const nm = B.effectiveDamage(full.avgPerShot, 'normal');
const sp = B.effectiveDamage(full.avgPerShot, 'steelpath');
check('S1: Steel Path effective damage is lower than normal for the same build',
  sp.effective < nm.effective, nm.effective + ' vs ' + sp.effective);
check('S2: Steel Path blocks more damage (higher DR)',
  sp.dr > nm.dr, nm.dr + ' vs ' + sp.dr);
check('S3: Steel Path enemy armor hits the 2,700 cap at level 130',
  sp.armor === 2700, String(sp.armor));
check('S4: Steel Path DR at the cap is 90%',
  approx(sp.dr, 0.9, 0.001), String(sp.dr));
check('S5: normal level-30 armor is ~1,059 (wiki scaling)',
  approx(nm.armor, 1059, 2), String(nm.armor));
check('S6: Steel Path health is 2.5x the scaled base (x2.5 modifier)',
  approx(sp.health, B.healthAt(130, false) * 2.5, 1), String(sp.health));

/* ---------- 5. parser: known mods parse to their real numbers ---------- */
function statOf(name) { return B.parseMod(modByName.get(name)).stats; }
check('P1: Serration parses to +165% damage', statOf('Serration').damage === 165);
check('P2: Vital Sense parses to +120% crit damage', statOf('Vital Sense').critDamage === 120);
check('P3: Point Strike parses to +150% crit chance', statOf('Point Strike').critChance === 150);
check('P4: Critical Delay parses to +200% crit chance, -20% fire rate',
  statOf('Critical Delay').critChance === 200 && statOf('Critical Delay').fireRate === -20);
check('P5: Primed Bane Of Grineer parses to x1.55 vs Grineer',
  statOf('Primed Bane Of Grineer').factionMult === 1.55 && statOf('Primed Bane Of Grineer').faction === 'grineer');
check('P6: Primed Firestorm (+44% Blast Range) counts ZERO elemental damage',
  statOf('Primed Firestorm').elemental === 0);
check('P7: Galvanized Chamber counts +80% multishot, not the on-kill stacks',
  statOf('Galvanized Chamber').multishot === 80 &&
  B.parseMod(modByName.get('Galvanized Chamber')).uncounted.some((u) => /on kill/.test(u)));
check('P8: Blood Rush (combo scaling) counts nothing, says why',
  statOf('Blood Rush').critChance === 0 &&
  B.parseMod(modByName.get('Blood Rush')).uncounted.length > 0);
check('P9: Hunter Munitions counts nothing, says why',
  B.parseMod(modByName.get('Hunter Munitions')).uncounted.length > 0);

/* ---------- 6. curated overrides: the Vault's wrong numbers are fixed ---------- */
check('C1: Vitality uses the verified in-game +100% Health, not the Vault\'s +55%',
  statOf('Vitality').health === 100 && B.parseMod(modByName.get('Vitality')).source === 'curated');
check('C2: Intensify uses +30% Strength (Vault says +55%)', statOf('Intensify').strength === 30);
check('C3: Continuity uses +30% Duration (Vault says +12%)', statOf('Continuity').duration === 30);
check('C4: Streamline uses +30% Efficiency (Vault says +12%)', statOf('Streamline').efficiency === 30);
check('C5: Stretch uses +45% Range (Vault says +82.5%)', statOf('Stretch').range === 45);
check('C6: Steel Fiber uses +100% Armor (Vault says +55%)', statOf('Steel Fiber').armor === 100);
check('C7: Redirection uses +100% Shields (Vault says +55%)', statOf('Redirection').shields === 100);
check('C8: Flow uses +100% Energy Max (Vault says +50%)', statOf('Flow').energy === 100);
check('C9: Primed Flow needs no override — Vault text (+185%) already matches the game',
  statOf('Primed Flow').energy === 185 && B.parseMod(modByName.get('Primed Flow')).source === 'vault');

/* ---------- 7. frame math + ability damage never invented ---------- */
const ex = frameByName.get('Excalibur');
const f = B.computeFrame(ex, pick('Vitality', 'Steel Fiber', 'Intensify', 'Stretch', 'Primed Continuity', 'Streamline'));
check('F1: Excalibur core: 130% Strength, 155% Duration, 145% Range, 130% Efficiency',
  f.strength === 130 && f.duration === 155 && f.range === 145 && f.efficiency === 130,
  [f.strength, f.duration, f.range, f.efficiency].join('/'));
check('F2: Excalibur health/armor scale from the Vault base (270 -> 540, 240 -> 480)',
  approx(f.health, 540) && approx(f.armor, 480), f.health + '/' + f.armor);
check('F3: effective health = health x (1 + armor/300)',
  approx(f.effectiveHealth, 540 * (1 + 480 / 300), 0.01), String(f.effectiveHealth));
check('F4: every ability\'s damage is null (never invented)',
  f.abilities.length > 0 && f.abilities.every((a) => a.damage === null));
check('F5: efficiency caps at 175% in game (Fleeting 60 + Streamline 30 = 190 -> 175)',
  (function () { var r = B.computeFrame(ex, pick('Fleeting Expertise', 'Streamline')); return r.efficiency === 175 && r.efficiencyCapped; })());

/* ---------- 8. no invented stats: every parsed number is a sum of
   numbers in the Vault entry the builder resolved to ----------
   (multi-segment mods like Rending Strike sum their segments, so the
   check is subset-sum, not literal presence). */
const NUM_KEYS = ['damage', 'elemental', 'critChance', 'critDamage', 'multishot',
  'fireRate', 'statusChance', 'magazine', 'reload', 'strength', 'duration',
  'range', 'efficiency', 'health', 'armor', 'shields', 'energy', 'sprint',
  'factionAdd', 'factionMult'];
function subsetSum(nums, target, tol) {
  const reachable = new Set([0]);
  nums.forEach((n) => {
    Array.from(reachable).forEach((r) => reachable.add(r + n));
  });
  for (const r of reachable) if (Math.abs(r - target) <= (tol || 0.001)) return true;
  return false;
}
let invented = [];
B.dedupeMods(MODS).forEach((m) => {
  const p = B.parseMod(m);
  const nums = ((m.effect || '').match(/[\d.]+/g) || []).map(parseFloat);
  NUM_KEYS.forEach((k) => {
    const v = p.stats[k];
    if (!v || k === 'factionMult' && v === 1) return;
    if (!subsetSum(nums, Math.abs(v))) invented.push(m.name + ':' + k + '=' + v);
  });
});
check('N1: no parsed stat differs from the numbers in the mod\'s own Vault entry',
  invented.length === 0, invented.slice(0, 8).join(' | '));
check('N2: duplicates resolve to the verified entry (Serration -> +165% Damage)',
  B.parseMod(B.resolveMod(MODS, 'Serration')).stats.damage === 165);
check('N3: duplicates resolve to the verified entry (Vitality -> +100% Health)',
  B.parseMod(B.resolveMod(MODS, 'Vitality')).stats.health === 100);
check('N4: 1,737 entries dedupe to 1,524 unique mod names (132 duplicate names)',
  B.dedupeMods(MODS).length === 1524, String(B.dedupeMods(MODS).length));
check('N5: Archon Intensify counts only the flat +30% Strength, not the triggered +30%',
  B.parseMod(B.resolveMod(MODS, 'Archon Intensify')).stats.strength === 30);

/* ---------- 9. gauge math + reduced-motion handling on the page ---------- */
check('G1: gauge at 0 is empty (offset = circumference)',
  approx(B.gaugeOffset(0, 100).offset, B.GAUGE_CIRC, 0.01));
check('G2: gauge at max is full (offset = 0)',
  approx(B.gaugeOffset(100, 100).offset, 0, 0.01));
check('G3: gauge at half is half',
  approx(B.gaugeOffset(50, 100).offset, B.GAUGE_CIRC / 2, 0.01));
check('G4: gauge clamps above max',
  approx(B.gaugeOffset(500, 100).pct, 1));
const mbHtml = fs.readFileSync(path.join(ROOT, 'mod-builder.html'), 'utf8');
check('G5: the page jumps straight to the value with reduced motion',
  mbHtml.includes('prefers-reduced-motion') && mbHtml.includes('reducedMotion') &&
  mbHtml.includes('if (reducedMotion) { gaugeShown = value; draw(value); return; }'));

/* ---------- 10. suggestion engine (what the AI uses) ---------- */
AI._setData(FRAMES, WEAPONS, MODS);
const sug = B.suggestWeaponMods(soma, MODS, { faction: 'grineer', slots: 8 });
check('A1: suggestion returns 8 real mods from the data, no duplicates',
  sug && sug.mods.length === 8 &&
  sug.mods.every((m) => modByName.has(m.name)) &&
  new Set(sug.mods.map((m) => m.name)).size === 8,
  sug ? sug.mods.map((m) => m.name).join(', ') : 'null');
check('A2: suggested build beats the bare weapon',
  sug && sug.computed.avgPerShot > bare.avgPerShot,
  sug ? String(sug.computed.avgPerShot) : 'null');
check('A3: suggested build\'s Steel Path number is lower than its normal number',
  sug && sug.steelpath.effective < sug.normal.effective);
const aiHtml = AI.answerModQuestion('what mods should I put on Soma Prime');
check('A4: the AI answers "what mods should I put on Soma Prime" with computed numbers',
  aiHtml && /Soma Prime/.test(aiHtml) && /damage per shot/.test(aiHtml) && /Steel Path/.test(aiHtml) &&
  /mod-builder\.html\?weapon=Soma%20Prime/.test(aiHtml));
const aiFrame = AI.answerModQuestion('what mods should I put on Rhino');
check('A5: the AI answers a Warframe mod question with ability-stat totals, never ability damage',
  aiFrame && /Rhino/.test(aiFrame) && /Strength/.test(aiFrame) && !/damage: \d/i.test(aiFrame) &&
  /Ability damage isn\'t listed/.test(aiFrame));
check('A6: a non-mod question returns null (falls through to older paths)',
  AI.answerModQuestion('where do I farm Soma Prime') === null);

console.log('\n== test-mod-builder: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

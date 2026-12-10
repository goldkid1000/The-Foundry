/* v2.24.47 INDEPENDENT VERIFICATION.
   This script does NOT trust js/mod-builder.js: it re-derives the
   headline numbers by hand from the raw data files and the wiki
   formulas written in the build log, then compares them against the
   engine's outputs. It also re-checks the release stamps, the data
   counts, and the two open questions (GHS video, firestore.rules).
   Usage: node tools/vaulty-probe/verify-v2.24.47.js */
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

const FRAMES = readParts('warframes-');
const WEAPONS = readParts('weapons-');
const MODS = readParts('mods-');
const find = (list, name) => list.filter((x) => x.name === name);

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}
const approx = (a, b, tol) => Math.abs(a - b) <= (tol || 0.01);

/* ---------- hand-derived weapon math (no engine) ---------- */
const soma = find(WEAPONS, 'Soma Prime')[0];
check('H0: Soma Prime base stats are 12 dmg, 30% crit, 3.0x mult, 15/s',
  soma.totalDamage === 12 && soma.criticalChance === 30 &&
  soma.criticalMultiplier === 3 && soma.fireRate === 15);
/* Serration entry: resolve to the +165% Vault entry by hand */
const serrEntry = find(MODS, 'Serration').filter((m) => m.effect === '+165% Damage')[0];
check('H1: a +165% Serration entry exists in the Vault data', !!serrEntry);
const handSerr = soma.totalDamage * (1 + 165 / 100) * (1 + 0.30 * (3 - 1));
const engSerr = B.computeWeapon(soma, [B.resolveMod(MODS, 'Serration')], { faction: 'grineer' });
check('H2: engine Serration damage matches the hand calc (50.88)',
  approx(handSerr, 50.88, 0.001) && approx(engSerr.avgPerShot, handSerr, 0.001),
  'hand=' + handSerr + ' engine=' + engSerr.avgPerShot);
/* Full 8-mod build, hand-computed step by step */
const handBase = 12 * (1 + 165 / 100);            /* Serration */
const handElem = handBase * (1 + (60 + 60) / 100); /* Malignant + Rime */
const handCC = 30 * (1 + 150 / 100);               /* Point Strike */
const handCD = 3 * (1 + 120 / 100);                /* Vital Sense */
const handCrit = 1 + (handCC / 100) * (handCD - 1);
const handPellets = 1 * (1 + 90 / 100);            /* Split Chamber */
const handShot = handElem * handCrit * handPellets * 1.55; /* Primed Bane */
const fullMods = ['Serration', 'Split Chamber', 'Point Strike', 'Vital Sense',
  'Malignant Force', 'Rime Rounds', 'Hunter Munitions', 'Primed Bane Of Grineer']
  .map((n) => B.resolveMod(MODS, n));
const engFull = B.computeWeapon(soma, fullMods, { faction: 'grineer' });
check('H3: full-build average damage per shot matches the hand calc',
  approx(engFull.avgPerShot, handShot, 0.01),
  'hand=' + handShot.toFixed(2) + ' engine=' + engFull.avgPerShot.toFixed(2));
check('H4: full-build DPS matches hand calc (per-shot x 15/s)',
  approx(engFull.dps, handShot * 15, 0.1), String(engFull.dps));

/* ---------- hand-derived enemy math (wiki formulas, fresh code) ---------- */
function smooth(t) { t = Math.max(0, Math.min(1, t)); return 3 * t * t - 2 * t * t * t; }
function handArmor(level) {
  const d = level - 8;
  const f1 = 1 + 0.005 * Math.pow(d, 1.75);
  const f2 = 1 + 0.4 * Math.pow(d, 0.75);
  const mult = d < 70 ? f1 : d > 80 ? f2 : f1 * (1 - smooth((d - 70) / 10)) + f2 * smooth((d - 70) / 10);
  return Math.min(2700, 500 * mult);
}
function handHealth(level, sp) {
  const d = level - 8;
  const f1 = 1 + 0.015 * Math.pow(d, 2.12);
  const f2 = 1 + (24 * Math.sqrt(5) / 5) * Math.pow(d, 0.72);
  let base;
  if (d <= 15) base = 1;
  else if (d <= 25) base = 1 + 0.025 * (d - 15);
  else if (d <= 35) base = 1.25 + 0.125 * (d - 25);
  else if (d <= 50) base = 2.5 + (2 / 15) * (d - 35);
  else if (d <= 100) base = 4.5 + 0.03 * (d - 50);
  else base = 6;
  const mult = d < 70 ? base * f1 : d > 80 ? base * f2
    : base * (f1 * (1 - smooth((d - 70) / 10)) + f2 * smooth((d - 70) / 10));
  return 700 * mult * (sp ? 2.5 : 1);
}
check('H5: hand armor at level 30 is ~1,059 and matches the engine',
  approx(handArmor(30), 1059, 2) && approx(B.armorAt(30), handArmor(30), 0.01),
  'hand=' + handArmor(30).toFixed(1));
check('H6: armor at level 130 caps at 2,700 in both hand calc and engine',
  handArmor(130) === 2700 && B.armorAt(130) === 2700,
  'hand=' + handArmor(130) + ' engine=' + B.armorAt(130));
const handDR30 = 0.9 * Math.sqrt(handArmor(30) / 2700);
const handEffN = handShot * (1 - handDR30);
const engN = B.effectiveDamage(engFull.avgPerShot, 'normal');
check('H7: normal effective damage matches the hand calc',
  approx(engN.effective, handEffN, 0.5),
  'hand=' + handEffN.toFixed(1) + ' engine=' + engN.effective.toFixed(1));
const engSP = B.effectiveDamage(engFull.avgPerShot, 'steelpath');
check('H8: Steel Path effective damage is ~107 (90% blocked) and matches hand calc',
  approx(engSP.effective, handShot * 0.1, 0.5), String(engSP.effective.toFixed(1)));
check('H9: Steel Path health matches the hand calc (x2.5 on scaled base)',
  approx(engSP.health, handHealth(130, true), 1), String(engSP.health));

/* ---------- hand-derived frame math ---------- */
const ex = find(FRAMES, 'Excalibur')[0];
const fmods = ['Vitality', 'Steel Fiber', 'Intensify', 'Stretch', 'Primed Continuity', 'Streamline']
  .map((n) => B.resolveMod(MODS, n));
const engF = B.computeFrame(ex, fmods);
/* verified in-game values: Vitality +100, Steel Fiber +100, Intensify +30,
   Stretch +45, Primed Continuity +55, Streamline +30 */
check('H10: frame Strength/Duration/Range/Efficiency match hand totals (130/155/145/130)',
  engF.strength === 130 && engF.duration === 155 && engF.range === 145 && engF.efficiency === 130,
  [engF.strength, engF.duration, engF.range, engF.efficiency].join('/'));
check('H11: frame health/armor match hand totals (270x2=540, 240x2=480)',
  engF.health === 540 && engF.armor === 480, engF.health + '/' + engF.armor);

/* ---------- independent stamp + data re-checks ---------- */
check('H12: data counts re-checked (123 / 648 / 1,737 / 154)',
  FRAMES.length === 123 && WEAPONS.length === 648 && MODS.length === 1737 &&
  read('videos.json').length === 154);
check('H13: version stamps read 2.24.47 in all five places',
  JSON.parse(fs.readFileSync(path.join(ROOT, 'version.json'), 'utf8')).version === '2.24.47' &&
  JSON.parse(fs.readFileSync(path.join(SITE, 'version.json'), 'utf8')).version === '2.24.47' &&
  fs.readFileSync(path.join(ROOT, 'js', 'update-notify.js'), 'utf8').includes("TV_BUILD_VERSION = '2.24.47'") &&
  fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8').includes("foundry-v2.24.47") &&
  fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes("BAKED = '2.24.47'"));
check('H14: GHS video 3I6fezEFOaw still present in videos.json',
  JSON.stringify(read('videos.json')).indexOf('3I6fezEFOaw') !== -1);
let changed = [];
try {
  changed = execSync('git diff --name-only', { cwd: ROOT, encoding: 'utf8' })
    .split('\n').map((s) => s.trim()).filter(Boolean);
} catch (e) {}
check('H15: firestore.rules untouched in the working copy',
  changed.indexOf('firestore.rules') === -1);
/* data/site/countdowns.json was already modified before this task
   (uncommitted v2.24.46 staging in the working copy); the only data
   change this release makes is data/site/version.json. */
check('H16: no data file was modified except version.json (+ the pre-existing countdowns.json)',
  !changed.some((f) => f.indexOf('data/site/') === 0 &&
    f !== 'data/site/version.json' && f !== 'data/site/countdowns.json'),
  changed.filter((f) => f.indexOf('data/') === 0).join(', '));
check('H17: gauge math is exact (half value = half the circle)',
  Math.abs(B.gaugeOffset(50, 100).offset - B.GAUGE_CIRC / 2) < 0.01);

console.log('\n== verify-v2.24.47: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

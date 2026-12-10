/* v2.24.48 fixtures: MOD MIXER — symbols, capacity rules, set
   bonuses, duplicate guard, damage wiring, gauge math.
   Runs the mixer logic (js/mixer.js) plus the Mod Builder engine
   (js/mod-builder.js) in Node against the real data files — no DOM,
   no browser. Sources: official Warframe Mods Guide + wiki Mod /
   Polarity / Set Mods pages (see the v2.24.48 mixer notes).
   Usage: node tools/vaulty-probe/test-mixer-2.24.48.js */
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
const MX = require(path.join(ROOT, 'js', 'mixer.js'));
const B = require(path.join(ROOT, 'js', 'mod-builder.js'));

const FRAMES = readParts('warframes-');
const WEAPONS = readParts('weapons-');
const MODS = readParts('mods-');
const byName = (list) => {
  const m = new Map();
  list.forEach((x) => { if (!m.has(x.name)) m.set(x.name, x); });
  return m;
};
const frameByName = byName(FRAMES);
const weaponByName = byName(WEAPONS);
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

/* ---------- 1. polarity symbols ---------- */
const SCHOOLS = ['madurai', 'vazarin', 'naramon', 'zenurik', 'unairu'];
SCHOOLS.forEach((s) => {
  const sym = MX.POLARITY_SYMBOLS[s];
  check('S1: symbol exists for school ' + s,
    !!sym && !!sym.motif && !!sym.tint && !!sym.name,
    JSON.stringify(sym));
  check('S2: ' + s + ' symbol SVG is inline SVG with its motif marked',
    typeof MX.polSymbolSVG(s) === 'string' &&
    MX.polSymbolSVG(s).indexOf('<svg') === 0 &&
    MX.polSymbolSVG(s).indexOf('data-motif="' + sym.motif + '"') !== -1);
});
['penjaga', 'umbra', 'universal', 'none'].forEach((p) => {
  check('S3: symbol exists for polarity ' + p,
    !!MX.POLARITY_SYMBOLS[p] && !!MX.POLARITY_SYMBOLS[p].motif);
});
check('S4: all five school motifs are distinct',
  new Set(SCHOOLS.map((s) => MX.POLARITY_SYMBOLS[s].motif)).size === 5);
check('S5: all five school tints are distinct (Vault UI tints, not official colors)',
  new Set(SCHOOLS.map((s) => MX.POLARITY_SYMBOLS[s].tint)).size === 5);
check('S6: the seal motifs match the wiki seal names (cloud/tree/mountain/wave/crystal)',
  MX.POLARITY_SYMBOLS.madurai.motif === 'cloud' &&
  MX.POLARITY_SYMBOLS.naramon.motif === 'tree' &&
  MX.POLARITY_SYMBOLS.unairu.motif === 'mountain' &&
  MX.POLARITY_SYMBOLS.vazarin.motif === 'wave' &&
  MX.POLARITY_SYMBOLS.zenurik.motif === 'crystal');
check('S7: the mixer page carries the honesty note (original marks, not official art)',
  fs.readFileSync(path.join(ROOT, 'mixer.html'), 'utf8')
    .indexOf('original Vault-drawn marks') !== -1 &&
  fs.readFileSync(path.join(ROOT, 'focus.html'), 'utf8')
    .indexOf('original Vault-drawn symbols') !== -1);
check('S8: no official FocusLens artwork is embedded or hotlinked anywhere',
  !(/FocusLens\w*_b\.png|static\.wikia\.nocookie\.net\/warframe\/images\/.*FocusLens/i)
    .test(fs.readFileSync(path.join(ROOT, 'mixer.html'), 'utf8') +
          fs.readFileSync(path.join(ROOT, 'focus.html'), 'utf8') +
          fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8')));

/* ---------- 2. polarity cycle / picker lists all 8 ---------- */
check('P1: POLARITIES lists all 8 values',
  MX.POLARITIES.length === 8 &&
  ['none', 'madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra']
    .every((p) => MX.POLARITIES.indexOf(p) !== -1));
let cycled = ['none'];
for (let i = 0; i < 8; i++) cycled.push(MX.nextPolarity(cycled[cycled.length - 1]));
check('P2: nextPolarity cycles through all 8 and returns to none',
  cycled.length === 9 && cycled[8] === 'none' &&
  new Set(cycled.slice(0, 8)).size === 8, cycled.join(' > '));
check('P3: the slot polarity picker lists all 8 (mixer.js renders POLARITIES)',
  fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8')
    .indexOf('MX.POLARITIES.map(function (p)') !== -1);
check('P4: the mixer legend lists all 8 polarities with symbols',
  (() => {
    const html = fs.readFileSync(path.join(ROOT, 'mixer.html'), 'utf8');
    return MX.POLARITIES.filter((p) => p !== 'none')
      .every((p) => html.indexOf(MX.POLARITY_SYMBOLS[p].name) !== -1) &&
      html.indexOf('Universal') !== -1;
  })());

/* ---------- 3. mismatch drain math (wiki table) ---------- */
/* Wiki Mod page: drain 0-1 +0, 2-5 +1, 6-9 +2, 10-13 +3, 14-16 +4. */
const MISMATCH_TABLE = [
  [0, 0], [1, 0], [2, 1], [5, 1], [6, 2], [9, 2],
  [10, 3], [13, 3], [14, 4], [16, 4]
];
let tableBad = [];
MISMATCH_TABLE.forEach(([d, extra]) => {
  if (MX.mismatchExtra(d) !== extra) tableBad.push(d + '->' + MX.mismatchExtra(d));
});
check('M1: mismatch penalty matches the wiki table (0-1:+0, 2-5:+1, 6-9:+2, 10-13:+3, 14-16:+4)',
  tableBad.length === 0, tableBad.join(', '));
check('M2: Serration 14 drain -> 7 in a matching slot, 18 in a mismatched slot',
  MX.slotDrain(14, 'madurai', 'madurai') === 7 &&
  MX.slotDrain(14, 'vazarin', 'madurai') === 18,
  'match=' + MX.slotDrain(14, 'madurai', 'madurai') +
  ' mismatch=' + MX.slotDrain(14, 'vazarin', 'madurai'));
check('M3: Intensify 11 drain -> 6 matching, 14 mismatched (wiki worked example)',
  MX.slotDrain(11, 'zenurik', 'zenurik') === 6 &&
  MX.slotDrain(11, 'madurai', 'zenurik') === 14);
check('M4: neutral slot charges the listed drain (no discount, no penalty)',
  MX.slotDrain(14, 'none', 'madurai') === 14 &&
  MX.slotDrain(11, 'none', 'zenurik') === 11);
check('M5: Universal-polarity mod halves in any slot',
  MX.slotDrain(14, 'vazarin', 'universal') === 7 &&
  MX.slotDrain(14, 'none', 'universal') === 7);
check('M6: unknown drain stays unknown (never guessed)',
  MX.slotDrain(null, 'madurai', 'madurai') === null &&
  MX.mismatchExtra(null) === null);

/* ---------- 4. aura / stance bonus on mismatch (80%, rounded down) ---------- */
check('A1: aura 9 drain -> 18 matched, 9 neutral, 7 mismatched (80% rounded down)',
  MX.auraBonus(9, 'madurai', 'madurai') === 18 &&
  MX.auraBonus(9, 'none', 'madurai') === 9 &&
  MX.auraBonus(9, 'vazarin', 'madurai') === 7);
check('A2: stance bonus follows the same 80% rule (wiki Polarity page: Aura AND Stance)',
  MX.auraBonus(10, 'naramon', 'naramon') === 20 &&
  MX.auraBonus(10, 'madurai', 'naramon') === 8);
check('A3: capacityCalc uses the fixed rules end to end',
  (() => {
    const slots = [{ mod: { name: 'Serration', polarity: 'madurai' }, pol: 'vazarin' }];
    const drains = { serration: 14 };
    const cap = MX.capacityCalc(slots, null, drains, true);
    return cap.used === 18 && cap.capacity === 60 && cap.over === false;
  })());
check('A4: capacityCalc gives a mismatched aura 80% of its drain',
  (() => {
    const slots = [];
    const extra = { mod: { name: 'Steel Charge', polarity: 'madurai' }, pol: 'vazarin', kind: 'aura' };
    const drains = { 'steel charge': 9 };
    const cap = MX.capacityCalc(slots, extra, drains, true);
    return cap.bonus === 7 && cap.capacity === 67;
  })());

/* ---------- 5. duplicate-mod guard ---------- */
check('D1: the same mod is rejected when already slotted',
  MX.duplicateOf({ name: 'Serration' },
    [{ mod: { name: 'Serration' }, label: 'Slot 1' }]) === 'Slot 1');
check('D2: a different mod is allowed in the same build',
  MX.duplicateOf({ name: 'Split Chamber' },
    [{ mod: { name: 'Serration' }, label: 'Slot 1' }]) === null);
check('D3: duplicate check is case-insensitive and covers the aura slot',
  MX.duplicateOf({ name: 'steel charge' },
    [{ mod: { name: 'Steel Charge' }, label: 'Aura' }]) === 'Aura');
check('D4: the picker shows a plain message on a duplicate (mixer.js)',
  fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8')
    .indexOf('only lets you equip each mod once') !== -1);

/* ---------- 6. set bonuses ---------- */
check('T1: Augur x6 -> +240% of energy spent on abilities converted to shields',
  MX.setBonusText('Augur', 6) === '+240% of energy spent on abilities converted to shields');
check('T2: Gladiator x3 -> +30% melee crit chance per combo multiplier',
  MX.setBonusText('Gladiator', 3) === '+30% melee crit chance per combo multiplier');
check('T3: Vigilante x1 -> +5% chance to upgrade a primary crit by one tier',
  MX.setBonusText('Vigilante', 1).indexOf('+5%') === 0);
check('T4: Hunter x2 -> +50% companion damage vs Slash-procced enemies',
  MX.setBonusText('Hunter', 2) === '+50% companion damage vs Slash-procced enemies');
check('T5: Mecha x4 -> the 15s / 12s / 30m level',
  MX.setBonusText('Mecha', 4).indexOf('every 15s for 12s, spread in 30m') !== -1);
check('T6: setSummary counts Augur x3 + Tek x2 from real mod names',
  (() => {
    const s = MX.setSummary(['Augur Accord', 'Augur Pact', 'Augur Reach', 'Tek Assault', 'Tek Collateral']);
    const aug = s.filter((x) => x.set === 'Augur')[0];
    const tek = s.filter((x) => x.set === 'Tek')[0];
    return aug && aug.count === 3 && aug.documented && aug.bonus.indexOf('+120%') === 0 &&
      tek && tek.count === 2 && !tek.documented && tek.bonus === null;
  })());
check('T7: the five documented sets match the data (6/6/6/6/4 by prefix)',
  (() => {
    const counts = {};
    MODS.forEach((m) => {
      const s = MX.setOfMod(m.name);
      if (s) counts[s] = (counts[s] || 0) + 1;
    });
    return counts.Augur === 6 && counts.Gladiator === 6 && counts.Vigilante === 6 &&
      counts.Hunter === 6 && counts.Mecha === 4;
  })());
check('T8: undocumented sets are never given an invented bonus',
  MX.setBonusText('Tek', 2) === null &&
  MX.setBonusText('Umbral', 3) === null &&
  MX.setBonusText('Sacrificial', 2) === null);
check('T9: the mixer UI says so for undocumented sets (mixer.js)',
  fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8')
    .indexOf('set bonus not shown for this set') !== -1);
check('T10: renderSets counts the aura/stance slot toward set bonuses — Mecha Empowered is compat AURA, so aura + Mecha Pulse must read Mecha x2, not x1',
  (() => {
    const src = fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8');
    const m = src.match(/function renderSets\(\)[\s\S]*?^  \}/m);
    return !!m && m[0].indexOf('names.push(state.extra.mod.name)') !== -1;
  })());

/* ---------- 7. damage wiring: mixer numbers equal the engine's own ---------- */
const soma = weaponByName.get('Soma Prime');
check('W1: Soma Prime + Serration = 50.88 per shot through the mixer path',
  (() => {
    const r = MX.buildDamage(soma, pick('Serration'), MODS, B);
    return r && approx(r.avgPerShot, 50.88);
  })(), (() => {
    const r = MX.buildDamage(soma, pick('Serration'), MODS, B);
    return r ? String(r.avgPerShot) : 'null';
  })());
check('W2: mixer damage equals computeWeapon for the same mods (8-mod build)',
  (() => {
    const mods = pick('Serration', 'Split Chamber', 'Point Strike', 'Vital Sense',
      'Malignant Force', 'Rime Rounds', 'Hunter Munitions', 'Primed Bane of Grineer');
    const viaMixer = MX.buildDamage(soma, mods, MODS, B);
    const direct = B.computeWeapon(soma, mods, { faction: 'grineer' });
    return viaMixer && direct && approx(viaMixer.avgPerShot, direct.avgPerShot, 0.001) &&
      approx(viaMixer.dps, direct.dps, 0.001);
  })());
check('W3: the mixer passes mod NAMES through resolveMod (Serration +40% entry never wins)',
  (() => {
    /* The first Vault Serration entry says +40% Damage. If the mixer
       trusted the picked entry's text, per-shot would be 12 x 1.4 x
       1.6 = 26.88. Through resolveMod/CURATED it must be 50.88. */
    const r = MX.buildDamage(soma, [{ name: 'Serration', effect: '+40% Damage' }], MODS, B);
    return r && approx(r.avgPerShot, 50.88);
  })());
check('W4: mixer frame numbers equal computeFrame (Excalibur + Vitality/Steel Fiber/Intensify)',
  (() => {
    const frame = frameByName.get('Excalibur');
    const mods = pick('Vitality', 'Steel Fiber', 'Intensify');
    const viaMixer = MX.buildDamage(frame, mods, MODS, B);
    const direct = B.computeFrame(frame, mods);
    return viaMixer && direct && approx(viaMixer.strength, direct.strength) &&
      approx(viaMixer.effectiveHealth, direct.effectiveHealth, 0.01) &&
      viaMixer.strength === 130;
  })());
check('W5: uncounted effects reach the mixer output (Hunter Munitions is conditional)',
  (() => {
    const r = MX.buildDamage(soma, pick('Hunter Munitions'), MODS, B);
    return r && r.uncounted.some((u) => u.mod === 'Hunter Munitions');
  })());
check('W6: ability damage is never computed for frames',
  (() => {
    const frame = frameByName.get('Excalibur');
    const r = MX.buildDamage(frame, [], MODS, B);
    return r && r.abilities.every((a) => a.damage === null);
  })());
check('W7: the mixer page renders the live uncounted list, not a static disclaimer',
  fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8')
    .indexOf('What this build does not count') !== -1);

/* ---------- 8. gauge math + reduced motion ---------- */
check('G1: gaugeOffset is the v2.24.47 builder math (0 -> full circle, full -> 0)',
  (() => {
    const g0 = B.gaugeOffset(0, 100), g1 = B.gaugeOffset(100, 100), gH = B.gaugeOffset(50, 100);
    return approx(g0.offset, B.GAUGE_CIRC) && approx(g1.offset, 0) &&
      approx(gH.pct, 0.5) && approx(gH.offset, B.GAUGE_CIRC / 2);
  })());
check('G2: reduced motion jumps straight to the value (one step, no animation)',
  (() => {
    const steps = MX.gaugeSteps(0, 100, true);
    return steps.length === 1 && steps[0] === 100;
  })());
check('G3: motion allowed animates up through eased steps ending on the value',
  (() => {
    const steps = MX.gaugeSteps(0, 100, false);
    return steps.length === 12 && approx(steps[steps.length - 1], 100) &&
      steps.every((v, i) => i === 0 || v >= steps[i - 1]);
  })());
check('G4: the v2.24.47 builder gauge is itself motion-guarded (no fix needed there)',
  (() => {
    const html = fs.readFileSync(path.join(ROOT, 'mod-builder.html'), 'utf8');
    return html.indexOf("prefers-reduced-motion: reduce") !== -1 &&
      html.indexOf('if (reducedMotion) { gaugeShown = value; draw(value); return; }') !== -1;
  })());
check('G5: the mixer gauge reuses the builder pattern and its reduced-motion jump',
  (() => {
    const js = fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8');
    return js.indexOf('mixReducedMotion') !== -1 &&
      js.indexOf('if (mixReducedMotion) { mixGaugeShown = value; draw(value); return; }') !== -1 &&
      js.indexOf('B.gaugeOffset(v, max)') !== -1;
  })());

/* ---------- 9. picker focus fix + capacity verdict ---------- */
check('F1: picker search is debounced and only re-renders the list (no re-focus per keystroke)',
  (() => {
    const js = fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8');
    return js.indexOf('setTimeout(renderPickerList, 150)') !== -1 &&
      js.indexOf('renderPickerList') !== -1 &&
      /* the input handler must not call the full renderPicker */
      !/pq.*addEventListener\('input'[^}]*renderPicker\(\)/s.test(js);
  })());
check('F2: capacity verdict is a pill next to the number (fits / over / unknown)',
  (() => {
    const js = fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8');
    return js.indexOf('mix-verdict-fits') !== -1 &&
      js.indexOf('mix-verdict-over') !== -1 &&
      js.indexOf('mix-verdict-unknown') !== -1;
  })());
check('F3: the mixer fits 390px — one-column slots under 600px, no fixed wide grid',
  fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8')
    .indexOf('.mix-slots{grid-template-columns:1fr;}') !== -1);

console.log('\n== test-mixer-2.24.48: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

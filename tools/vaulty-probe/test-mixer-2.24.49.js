/* v2.24.49 fixtures: MOD MIXER PICKER — Elemental-only filter + Show more.
   The picker used to cap the list at 120 rows with "narrow the search to
   see more", so elemental mods could sit below the fold; and there was no
   way to ask for elemental mods only. Now the picker bar has an
   "Elemental only" toggle (same element detection as the Elements
   section), the filter composes with search + compat, the Elemental
   filter shows every match, and the unfiltered list pages behind a
   "Show more" button instead of a dead end. Runs the mixer logic
   (js/mixer.js) plus the Mod Builder engine (js/mod-builder.js) in Node
   against the real data files — no DOM, no browser.
   Usage: node tools/vaulty-probe/test-mixer-2.24.49.js */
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
const mixerJs = fs.readFileSync(path.join(ROOT, 'js', 'mixer.js'), 'utf8');

/* ---------- 1. element detection (the filter uses the Elements section's rule) ---------- */
check('E1: Hellfire is Heat', MX.elementOfMod(modByName.get('Hellfire')) === 'Heat');
check('E2: Cryo Rounds is Cold', MX.elementOfMod(modByName.get('Cryo Rounds')) === 'Cold');
check('E3: Stormbringer is Electricity', MX.elementOfMod(modByName.get('Stormbringer')) === 'Electricity');
check('E4: Infected Clip is Toxin', MX.elementOfMod(modByName.get('Infected Clip')) === 'Toxin');
check('E5: Fever Strike is Toxin', MX.elementOfMod(modByName.get('Fever Strike')) === 'Toxin');
check('E6: dual-stat text still reads the element (Malignant Force -> Toxin)',
  MX.elementOfMod(modByName.get('Malignant Force')) === 'Toxin');
check('E7: Rime Rounds is Cold', MX.elementOfMod(modByName.get('Rime Rounds')) === 'Cold');
check('E8: Volcanic Edge is Heat', MX.elementOfMod(modByName.get('Volcanic Edge')) === 'Heat');
check('E9: Vicious Frost is Cold', MX.elementOfMod(modByName.get('Vicious Frost')) === 'Cold');
check('E10: Voltaic Strike is Electricity', MX.elementOfMod(modByName.get('Voltaic Strike')) === 'Electricity');
check('E11: Scattering Inferno is Heat', MX.elementOfMod(modByName.get('Scattering Inferno')) === 'Heat');
check('E12: Shell Shock is Electricity', MX.elementOfMod(modByName.get('Shell Shock')) === 'Electricity');
check('E13: combined element names count too (Diamond Skin -> Radiation)',
  MX.elementOfMod(modByName.get('Diamond Skin')) === 'Radiation');
check('E14: frame resistance mod counts (Antitoxin -> Toxin)',
  MX.elementOfMod(modByName.get('Antitoxin')) === 'Toxin');
check('E15: Serration is not elemental', MX.elementOfMod(modByName.get('Serration')) === null);
check('E16: Split Chamber is not elemental', MX.elementOfMod(modByName.get('Split Chamber')) === null);
check('E17: Vitality is not elemental', MX.elementOfMod(modByName.get('Vitality')) === null);
check('E18: prose mentions do not count (Aerial Bond talks about cold, no +N%)',
  MX.elementOfMod(modByName.get('Aerial Bond')) === null);
check('E19: prose status mentions do not count (Archon Continuity: Toxin/Corrosive as effects)',
  MX.elementOfMod(modByName.get('Archon Continuity')) === null);
check('E20: isElementalMod is the boolean form of the same rule',
  MX.isElementalMod(modByName.get('Hellfire')) === true &&
  MX.isElementalMod(modByName.get('Serration')) === false);

/* ---------- 2. pickerFilter composition against real pools ---------- */
const soma = weaponByName.get('Soma Prime');
const somaFamily = MX.familyFor(soma);
const primaryPool = MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily));
const elemPrimary = primaryPool.filter((m) => MX.pickerFilter(m, { elemental: true }));
check('P1: Elemental-only Primary pool holds Hellfire, Cryo Rounds, Stormbringer, Infected Clip',
  ['Hellfire', 'Cryo Rounds', 'Stormbringer', 'Infected Clip']
    .every((n) => elemPrimary.some((m) => m.name === n)));
check('P2: Elemental-only Primary pool hides Serration and Split Chamber',
  !elemPrimary.some((m) => m.name === 'Serration' || m.name === 'Split Chamber'));
check('P3: every mod in the Elemental-only pool carries an element (no freeloaders)',
  elemPrimary.every((m) => MX.elementOfMod(m) !== null) &&
  primaryPool.filter((m) => MX.pickerFilter(m, { elemental: true }))
    .every((m) => MX.elementOfMod(m) !== null));
check('P4: the elemental pool per weapon family is small enough to show whole',
  (() => {
    const counts = {};
    ['Primary Mod', 'Secondary Mod', 'Melee Mod', 'Shotgun Mod', 'Warframe Mod']
      .forEach((t) => { counts[t] = MODS.filter((m) => m.type === t && MX.elementOfMod(m)).length; });
    return counts['Primary Mod'] === 22 && counts['Secondary Mod'] === 26 &&
      counts['Melee Mod'] === 21 && counts['Shotgun Mod'] === 20 &&
      counts['Warframe Mod'] === 27;
  })());
check('P5: search composes with the filter (hellfire + Elemental -> Hellfire only)',
  (() => {
    const hits = primaryPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('hellfire'), elemental: true }));
    return hits.length > 0 && hits.every((m) => m.name === 'Hellfire');
  })());
check('P6: search composes with the filter (cryo + Elemental -> the two Cryo Rounds only)',
  (() => {
    const hits = primaryPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('cryo'), elemental: true }));
    const names = [...new Set(hits.map((m) => m.name))].sort();
    return names.length === 2 && names[0] === 'Cryo Rounds' && names[1] === 'Primed Cryo Rounds';
  })());
check('P7: compat composes with the filter (own compat keeps, foreign compat drops)',
  (() => {
    const hell = modByName.get('Hellfire');
    return MX.pickerFilter(hell, { compat: hell.compat, elemental: true }) === true &&
      MX.pickerFilter(hell, { compat: '__no_such_compat__', elemental: true }) === false;
  })());
check('P8: filter off returns the whole pool (no mod lost by the new code path)',
  primaryPool.filter((m) => MX.pickerFilter(m, {})).length === primaryPool.length);
/* The boot loader tags frames with kind:'warframe' at load (mixer.js boot);
   raw data files carry no kind field, so the test mirrors that step. */
const excal = Object.assign({}, frameByName.get('Excalibur'), { kind: 'warframe' });
const excalFamily = MX.familyFor(excal);
const excalPool = MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily));
const elemExcal = excalPool.filter((m) => MX.pickerFilter(m, { elemental: true }));
check('P9: frame pool — Elemental-only holds Antitoxin, hides Vitality',
  elemExcal.some((m) => m.name === 'Antitoxin') &&
  !elemExcal.some((m) => m.name === 'Vitality'));
check('P10: frame pool — another frame\'s augment never re-enters (Conductive Sphere is Gyre-only)',
  !excalPool.some((m) => m.name === 'Conductive Sphere'));
check('P11: frame pool — Elemental-only set is small and all elemental',
  elemExcal.length > 0 && elemExcal.length < 40 &&
  elemExcal.every((m) => MX.elementOfMod(m) !== null));

/* ---------- 3. pickerLimit (cap rules) ---------- */
check('L1: unfiltered page is 120 of 222 (102 more)',
  (() => { const r = MX.pickerLimit(222, false, 120); return r.limit === 120 && r.more === 102; })());
check('L2: Show more reaches the end (240 shown of 222 -> all, 0 more)',
  (() => { const r = MX.pickerLimit(222, false, 240); return r.limit === 222 && r.more === 0; })());
check('L3: Elemental filter shows every match (35 of 35, 0 more)',
  (() => { const r = MX.pickerLimit(35, true, 120); return r.limit === 35 && r.more === 0; })());
check('L4: empty pool is empty either way',
  (() => { const r = MX.pickerLimit(0, true, 120); return r.limit === 0 && r.more === 0; })());
check('L5: the big Warframe pool pages too (455 -> 120 shown, 335 more)',
  (() => { const r = MX.pickerLimit(455, false, 120); return r.limit === 120 && r.more === 335; })());
check('L6: PICKER_PAGE is 120', MX.PICKER_PAGE === 120);

/* ---------- 4. shell wiring (source checks — the toggle must not rebuild the shell) ---------- */
check('S1: picker bar has an "Elemental only" toggle button (id mix-elem, aria-pressed)',
  mixerJs.indexOf('id="mix-elem"') !== -1 &&
  mixerJs.indexOf('Elemental only') !== -1 &&
  mixerJs.indexOf('aria-pressed') !== -1);
check('S2: toggling re-renders only the list — the shell (and the caret) is untouched',
  (() => {
    return mixerJs.indexOf("addEventListener('click', function ()") !== -1 &&
      !/\$\('mix-elem'\)\.addEventListener\('click'[^}]*renderPicker\(\)/s.test(mixerJs) &&
      mixerJs.indexOf('state.pickerElemental = !state.pickerElemental') !== -1;
  })());
check('S3: the toggle uses the existing pressed style (mix-mode-on, same as the damage toggle)',
  mixerJs.indexOf("mix-mode-on', state.pickerElemental") !== -1 ||
  mixerJs.indexOf("' mix-mode-on' : ''") !== -1);
check('S4: a "Show more" button pages the unfiltered list (id mix-show-more)',
  mixerJs.indexOf('id="mix-show-more"') !== -1 &&
  mixerJs.indexOf('Show more (') !== -1);
check('S5: opening a picker resets the Elemental filter (fresh open, no stale toggle)',
  mixerJs.indexOf('state.pickerElemental = false') !== -1);
check('S6: the shell still has search, compat filter and close (nothing else dropped)',
  mixerJs.indexOf('id="mix-pq"') !== -1 &&
  mixerJs.indexOf('id="mix-compat"') !== -1 &&
  mixerJs.indexOf('id="mix-pclose"') !== -1);

/* ---------- 5. no regression on gauge / elements / capacity (v2.24.48 behavior intact) ---------- */
check('R1: elements still pair in slot order (Heat + Cold -> Blast)',
  (() => {
    const groups = MX.combineElements([
      { name: 'Hellfire', element: 'Heat' },
      { name: 'Cryo Rounds', element: 'Cold' },
    ]);
    return groups.length === 1 && groups[0].element === 'Blast';
  })());
check('R2: mixer damage path unchanged (Soma Prime + Serration = 50.88 per shot)',
  (() => {
    const r = MX.buildDamage(soma, pick('Serration'), MODS, B);
    return r && approx(r.avgPerShot, 50.88);
  })());
check('R3: gauge math unchanged (reduced motion still jumps straight to the value)',
  (() => {
    const steps = MX.gaugeSteps(0, 100, true);
    return steps.length === 1 && steps[0] === 100;
  })());
check('R4: capacity rules unchanged (Serration 14 -> 7 matching, 18 mismatched)',
  MX.slotDrain(14, 'madurai', 'madurai') === 7 &&
  MX.slotDrain(14, 'vazarin', 'madurai') === 18);
check('R5: duplicate guard unchanged (Serration already slotted is refused)',
  MX.duplicateOf({ name: 'Serration' },
    [{ mod: { name: 'Serration' }, label: 'Slot 1' }]) !== null);

console.log('\n== test-mixer-2.24.49: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

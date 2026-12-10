/* v2.24.50 fixtures: MOD MIXER PICKER — "all mods in".
   The user typed "null star" in the Mod Mixer ("Upgrades Mix") picker
   and found nothing. There is no mod literally named "Null Star" — it
   is Nova's ability, and its two augments (Neutron Star, Molecular
   Fission) were hidden two ways: the picker search matched the mod
   NAME only, so "null star" matched neither augment's effect text;
   and the picker pool only offered augments for the picked frame, so
   on any other frame they never appeared at all. Now the search
   matches name + effect text + compat/frame name, and a "Show all
   mods" toggle lifts the compat filter within the item family (frames
   see every Warframe Mod record, other frames' augments badged with
   their frame name). A slotted mod that can't be equipped on the
   picked item contributes nothing to the numbers — no damage, no
   elements, no capacity drain — and is named in "What this build
   does not count" with a plain-words won't-fit note. Riven mods stay
   out of the picker, and there is still no companion picker.
   Runs the mixer logic (js/mixer.js) plus the Mod Builder engine
   (js/mod-builder.js) in Node against the real data files — no DOM,
   no browser.
   NOTE (v2.24.51 roll-forward): "Show all mods" now lifts the TYPE
   gate entirely, not just the frame compat filter within the family
   — the all-mods pool is every non-Riven record (1,723), so A1/A4
   below were updated from the v2.24.50 values (455 / weapons
   unchanged at 222) to the new ones (1,723 / weapons widen to 1,723
   too). The rest of this file's assertions are unchanged and still
   pin v2.24.50 behavior (search, badges, won't-fit notes, honesty).
   Usage: node tools/vaulty-probe/test-mixer-2.24.50.js */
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

/* The boot loader tags frames with kind:'warframe' at load (mixer.js boot);
   raw data files carry no kind field, so the test mirrors that step. */
const excal = Object.assign({}, frameByName.get('Excalibur'), { kind: 'warframe' });
const nova = Object.assign({}, frameByName.get('Nova'), { kind: 'warframe' });
const excalFamily = MX.familyFor(excal);
const novaFamily = MX.familyFor(nova);
const soma = weaponByName.get('Soma Prime');
const somaFamily = MX.familyFor(soma);
const compatPool = MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily));
const allPool = MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily, { all: true }));
const neutron = modByName.get('Neutron Star');
const fission = modByName.get('Molecular Fission');
const novaAugments = ['Antimatter Absorb', 'Antimatter Mine', 'Escape Velocity', 'Molecular Fission', 'Neutron Star'];

/* ---------- 1. the data facts behind "null star" ---------- */
check('F1: no mod is literally named "Null Star" (1,737 records, 1,524 unique names)',
  MODS.length === 1737 && new Set(MODS.map((m) => m.name)).size === 1524 &&
  !MODS.some((m) => m.name.toLowerCase() === 'null star'));
check('F2: Neutron Star is a Warframe Mod, compat Nova, effect starts "Null Star Augment"',
  neutron && neutron.type === 'Warframe Mod' && neutron.compat === 'Nova' &&
  String(neutron.effect).indexOf('Null Star Augment: Particles deal 240 Heat Damage') === 0);
check('F3: Molecular Fission is a Warframe Mod, compat Nova, effect mentions "Null Stars"',
  fission && fission.type === 'Warframe Mod' && fission.compat === 'Nova' &&
  String(fission.effect).indexOf('Null Stars') !== -1);
check('F4: Nova has exactly these five augments in the data',
  (() => {
    const got = MODS.filter((m) => m.compat === 'Nova').map((m) => m.name);
    const uniq = [...new Set(got)].sort();
    return uniq.length === 5 && novaAugments.slice().sort().every((n, i) => uniq[i] === n);
  })());
check('F5: Riven mods exist in the data (14 records) — the picker must still keep them out',
  MODS.filter((m) => MX.isRiven(m)).length === 14);

/* ---------- 2. search matches name + effect + compat ---------- */
check('S1: "null star" on Nova finds Neutron Star + Molecular Fission (effect-text match)',
  (() => {
    const pool = MODS.filter((m) => MX.modFitsPicker(m, nova, novaFamily));
    const hits = [...new Set(pool.filter((m) => MX.pickerFilter(m, { q: MX.norm('null star') })).map((m) => m.name))].sort();
    return hits.length === 2 && hits[0] === 'Molecular Fission' && hits[1] === 'Neutron Star';
  })());
check('S2: "null star" on Excalibur with the toggle OFF still finds nothing (pool, not search, hides them)',
  compatPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('null star') })).length === 0);
check('S3: "null star" on Excalibur with Show-all ON finds exactly the two augments',
  (() => {
    const hits = [...new Set(allPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('null star') })).map((m) => m.name))].sort();
    return hits.length === 2 && hits[0] === 'Molecular Fission' && hits[1] === 'Neutron Star';
  })());
check('S4: "nova" on Excalibur with Show-all ON finds exactly the five Nova augments (compat match)',
  (() => {
    const hits = [...new Set(allPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('nova') })).map((m) => m.name))].sort();
    return hits.length === 5 && novaAugments.slice().sort().every((n, i) => hits[i] === n);
  })());
check('S5: "nova" on Excalibur with the toggle OFF finds nothing (no Nova augment in the pool)',
  compatPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('nova') })).length === 0);
check('S6: "heat" finds heat mods by effect text (Firewalker, Flame Repellent, Searing Leap)',
  ['Firewalker', 'Flame Repellent', 'Searing Leap']
    .every((n) => compatPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('heat') })).some((m) => m.name === n)));
check('S7: name search still works ("vitality" finds Vitality)',
  compatPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('vitality') })).some((m) => m.name === 'Vitality'));
check('S8: compat search works ("warframe" matches the generic WARFRAME compat tag) — v2.24.51: it also matches by TYPE, so Neutron Star (a Warframe Mod) now matches "warframe" too; Serration (Primary Mod, compat Rifle) still does not',
  MX.pickerFilter(modByName.get('Vitality'), { q: MX.norm('warframe') }) === true &&
  MX.pickerFilter(neutron, { q: MX.norm('warframe') }) === true &&
  MX.pickerFilter(modByName.get('Serration'), { q: MX.norm('warframe') }) === false);
check('S9: search composes with Elemental-only ("heat" + elemental keeps Firewalker, drops Archon Vitality)',
  (() => {
    const hits = allPool.filter((m) => MX.pickerFilter(m, { q: MX.norm('heat'), elemental: true }));
    return hits.some((m) => m.name === 'Firewalker') &&
      !hits.some((m) => m.name === 'Archon Vitality') &&
      hits.every((m) => MX.elementOfMod(m) !== null);
  })());
check('S10: search composes with the compat filter on weapons (Serration kept by Rifle, dropped by Bow)',
  (() => {
    const serr = modByName.get('Serration');
    return MX.pickerFilter(serr, { q: MX.norm('serr'), compat: 'Rifle' }) === true &&
      MX.pickerFilter(serr, { q: MX.norm('serr'), compat: 'Bow' }) === false;
  })());

/* ---------- 3. Show-all toggle: the pool ---------- */
check('A1: Excalibur pool is 199 compatible mods, 1,723 with Show-all ON (every non-Riven record — v2.24.51 widened it from 455 Warframe Mods)',
  compatPool.length === 199 && allPool.length === 1723 &&
  allPool.length === MODS.filter((m) => !MX.isRiven(m)).length);
check('A2: toggle OFF hides other frames\' augments (Neutron Star, Conductive Sphere absent)',
  !compatPool.some((m) => m.name === 'Neutron Star' || m.name === 'Molecular Fission' || m.name === 'Conductive Sphere'));
check('A3: toggle ON shows other frames\' augments (Neutron Star, Molecular Fission, Conductive Sphere present)',
  ['Neutron Star', 'Molecular Fission', 'Conductive Sphere']
    .every((n) => allPool.some((m) => m.name === n)));
check('A4: weapons widen with Show-all too in v2.24.51 (Soma Prime 222 compatible, 1,723 all-mods — the v2.24.50 "unchanged" claim is superseded)',
  (() => {
    const a = MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily));
    const b = MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily, { all: true }));
    return a.length === 222 && b.length === 1723;
  })());
check('A5: Riven mods stay out of the all-mods pool',
  allPool.filter((m) => MX.isRiven(m)).length === 0 &&
  MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily, { all: true })).filter((m) => MX.isRiven(m)).length === 0);
check('A6: modFitsPicker is backward-compatible — the old 3-arg call still hides other frames\' augments',
  !MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily)).some((m) => m.name === 'Conductive Sphere'));

/* ---------- 4. badges + won't-fit helpers ---------- */
check('B1: Neutron Star on Excalibur is badged "Nova only"',
  MX.otherFrameBadge(neutron, excal, excalFamily) === 'Nova only');
check('B2: no badge for this frame\'s own augment, for a generic mod, or on a weapon',
  MX.otherFrameBadge(neutron, nova, novaFamily) === null &&
  MX.otherFrameBadge(modByName.get('Vitality'), excal, excalFamily) === null &&
  MX.otherFrameBadge(modByName.get('Serration'), soma, somaFamily) === null);
check('B3: modFitsItem is the strict rule — Neutron Star fits Nova, not Excalibur; Vitality fits both',
  MX.modFitsItem(neutron, nova, novaFamily) === true &&
  MX.modFitsItem(neutron, excal, excalFamily) === false &&
  MX.modFitsItem(modByName.get('Vitality'), excal, excalFamily) === true &&
  MX.modFitsItem(modByName.get('Serration'), soma, somaFamily) === true);
check('B4: an Aura mod does not fit a regular frame slot (Corrosive Projection on Excalibur)',
  MX.modFitsItem(modByName.get('Corrosive Projection'), excal, excalFamily) === false);
check('B5: the won\'t-fit note is built from the real compat + item name',
  MX.wontFitNote(neutron, excal, excalFamily) === "This mod is for Nova — it won't fit on Excalibur in the game." &&
  MX.wontFitNote(modByName.get('Molecular Fission'), excal, excalFamily) === "This mod is for Nova — it won't fit on Excalibur in the game.");
check('B6: the won\'t-fit note is null when the mod fits',
  MX.wontFitNote(modByName.get('Vitality'), excal, excalFamily) === null &&
  MX.wontFitNote(neutron, nova, novaFamily) === null &&
  MX.wontFitNote(modByName.get('Serration'), soma, somaFamily) === null);
check('B7: an Aura mod in a regular slot gets the Aura wording, not a frame name',
  MX.wontFitNote(modByName.get('Corrosive Projection'), excal, excalFamily) ===
  'This is an Aura mod — it only fits in the Aura slot, not in a regular slot on Excalibur.');
check('B8: copy text keeps the slotted mod visible AND adds the won\'t-fit note',
  (() => {
    const slots = [{ mod: neutron }, { mod: modByName.get('Vitality') }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }];
    const text = MX.copyText(excal, slots, null, null);
    return text.indexOf('1. Neutron Star') !== -1 &&
      text.indexOf("Neutron Star — This mod is for Nova — it won't fit on Excalibur in the game.") !== -1 &&
      text.indexOf('2. Vitality') !== -1;
  })());
check('B9: copy text adds no note when everything fits',
  (() => {
    const slots = [{ mod: modByName.get('Vitality') }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }];
    return MX.copyText(excal, slots, null, null).indexOf("won't fit") === -1;
  })());

/* ---------- 5. honesty: a mod that can't be equipped contributes nothing ---------- */
check('H1: damage — Corrosive Projection changes the engine number, but the fitting-only list does not',
  (() => {
    const vit = modByName.get('Vitality');
    const cp = modByName.get('Corrosive Projection');
    const fitting = [vit, cp].filter((m) => MX.modFitsItem(m, excal, excalFamily));
    const unfiltered = MX.buildDamage(excal, [vit, cp], MODS, B);
    const filtered = MX.buildDamage(excal, fitting, MODS, B);
    const vitOnly = MX.buildDamage(excal, [vit], MODS, B);
    return fitting.length === 1 && fitting[0].name === 'Vitality' &&
      approx(filtered.effectiveHealth, 972) &&
      approx(vitOnly.effectiveHealth, 972) &&
      !approx(unfiltered.effectiveHealth, 972) &&
      approx(unfiltered.effectiveHealth, 894.24);
  })());
check('H2: elements — only fitting mods pair (Fireball Frenzy is Ember-only, so only Firewalker\'s Heat counts)',
  (() => {
    const slotted = [modByName.get('Firewalker'), modByName.get('Fireball Frenzy')];
    const fitting = slotted.filter((m) => MX.modFitsItem(m, excal, excalFamily));
    const groups = MX.combineElements(fitting.map((m) => ({ name: m.name, element: MX.elementOfMod(m) })));
    return fitting.length === 1 && fitting[0].name === 'Firewalker' &&
      groups.length === 1 && groups[0].element === 'Heat' &&
      groups[0].mods.length === 1 && groups[0].mods[0] === 'Firewalker';
  })());
check('H3: capacity — a non-fitting slotted mod charges no drain (fixture drains: Vitality 10, Neutron Star 9)',
  (() => {
    const drains = { vitality: 10, 'neutron star': 9 };
    const slots = [
      { mod: modByName.get('Vitality'), pol: 'none' },
      { mod: neutron, pol: 'none' },
    ];
    const fitting = slots.filter((s) => !s.mod || MX.modFitsItem(s.mod, excal, excalFamily));
    const filtered = MX.capacityCalc(fitting, null, drains, true);
    const unfiltered = MX.capacityCalc(slots, null, drains, true);
    return filtered.used === 10 && unfiltered.used === 19 && filtered.unknown.length === 0;
  })());
check('H4: the won\'t-fit entry reuses the engine\'s uncounted shape ({mod, reason})',
  (() => {
    const entry = { mod: neutron.name, reason: MX.wontFitNote(neutron, excal, excalFamily) };
    return entry.mod === 'Neutron Star' &&
      entry.reason === "This mod is for Nova — it won't fit on Excalibur in the game.";
  })());

/* ---------- 6. shell wiring (source checks — the toggle must not rebuild the shell) ---------- */
check('W1: picker bar has a "Show all mods" toggle button (id mix-all, aria-pressed)',
  mixerJs.indexOf('id="mix-all"') !== -1 &&
  mixerJs.indexOf('Show all mods') !== -1 &&
  mixerJs.indexOf('aria-pressed') !== -1);
check('W2: the toggle is regular-slot only — hidden when pickerTarget is \'extra\' (aura/stance pool is already complete)',
  /var allBtn = state\.pickerTarget === 'extra' \? ''/.test(mixerJs));
check('W3: toggling re-renders only the list — the shell (and the caret) is untouched',
  (() => {
    return mixerJs.indexOf('state.pickerAll = !state.pickerAll') !== -1 &&
      !/\$\('mix-all'\)\.addEventListener\('click'[^}]*renderPicker\(\)/s.test(mixerJs) &&
      mixerJs.indexOf("if (ab) ab.addEventListener('click'") !== -1;
  })());
check('W4: opening a picker resets Show-all (fresh open, no stale toggle)',
  mixerJs.indexOf('state.pickerAll = false') !== -1);
check('W5: the toggle\'s pressed look is synced in renderPickerList (mix-mode-on + aria-pressed)',
  mixerJs.indexOf("ab2.classList.toggle('mix-mode-on', state.pickerAll)") !== -1 &&
  mixerJs.indexOf("ab2.setAttribute('aria-pressed'") !== -1);
check('W6: the "Search N mods…" placeholder is updated in renderPickerList from the current pool length',
  mixerJs.indexOf("pq.setAttribute('placeholder', 'Search ' + pool.length + ' mods…')") !== -1);
check('W7: pickerFilter matches effect text and compat, not just the name',
  mixerJs.indexOf('norm(mod.effect)') !== -1 && mixerJs.indexOf('norm(mod.compat)') !== -1);
check('W8: capacity skips non-fitting slotted mods (capNow filters by modFitsItem)',
  /function capNow\(\) \{[^}]*MX\.modFitsItem\(s\.mod, state\.item, state\.family\)/s.test(mixerJs));
check('W9: damage uses only fitting slotted mods (renderDamage calls fittingSlotMods)',
  mixerJs.indexOf('var mods = fittingSlotMods();') !== -1 &&
  mixerJs.indexOf('fres.uncounted = (fres.uncounted || []).concat(wontFitEntries())') !== -1 &&
  mixerJs.indexOf('wres.uncounted = (wres.uncounted || []).concat(wontFitEntries())') !== -1);
check('W10: elements skip non-fitting slotted mods (renderElements filters by modFitsItem)',
  /function renderElements\(\) \{[^}]*MX\.modFitsItem\(s\.mod, state\.item, state\.family\)/s.test(mixerJs));
check('W11: the slot card still shows a non-fitting mod, with the plain-words note',
  mixerJs.indexOf('MX.wontFitNote(mod, state.item, state.family)') !== -1);
check('W12: no companion picker — familyFor still knows no companion family',
  MX.familyFor({ kind: 'companion' }) === null &&
  MX.familyFor({ type: 'Companion' }) === null);
check('W13: the picker bar wraps at 390px (mix-row already wraps; no CSS change needed)',
  (() => {
    const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
    return /\.mix-row\{display:flex;gap:8px;flex-wrap:wrap;\}/.test(css);
  })());

/* ---------- 7. no regression on v2.24.48 / v2.24.49 behavior ---------- */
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
check('R6: Elemental-only filter unchanged (Hellfire elemental, Serration not)',
  MX.isElementalMod(modByName.get('Hellfire')) === true &&
  MX.isElementalMod(modByName.get('Serration')) === false);

console.log('\n== test-mixer-2.24.50: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

/* v2.24.51 fixtures: MOD MIXER PICKER — "Show all mods" means ALL mods.
   In v2.24.50 "Show all mods" only lifted the frame compat filter
   within the item family — on a weapon picker it changed nothing at
   all (Soma Prime: 222 mods either way), so the user still could not
   see Companion mods, Warframe mods on a weapon, or any other type.
   Now the toggle lifts the type gate entirely: ON shows every
   non-Riven mod record in the Vault (1,723 of 1,737), whatever its
   type, each row badged with its type and compat. Search also matches
   the mod TYPE, so "companion" finds Companion mods (most never say
   "companion" in their name, effect or compat). A slotted wrong-type
   mod still contributes nothing — no damage, no elements, no
   capacity, no set bonus — and is named in "What this build does not
   count" with a plain-words note built from its real type. Riven mods
   stay out of every pool, and there is still no companion picker.
   Data gaps recorded, NOT fixed here: the Vault data predates
   Warframe: Tau (Dec 9, 2026) by a day — 9 Tau mods and the frame
   Brysko are missing from the data entirely; and 6 Warframe Mod rows
   are stale/mis-typed (Parry x3 compat Melee, Intruder x2 compat
   Parazon, Ambush x1 compat Shade).
   Runs the mixer logic (js/mixer.js) plus the Mod Builder engine
   (js/mod-builder.js) in Node against the real data files — no DOM,
   no browser.
   Usage: node tools/vaulty-probe/test-mixer-2.24.51.js */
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
const nonRiven = MODS.filter((m) => !MX.isRiven(m));
const compatExcal = MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily));
const allExcal = MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily, { all: true }));
const compatSoma = MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily));
const allSoma = MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily, { all: true }));
const neutron = modByName.get('Neutron Star');
const serration = modByName.get('Serration');
const vitality = modByName.get('Vitality');

/* ---------- 1. the data facts: census + gaps recorded, not fixed ---------- */
check('F1: Vault data is 1,737 records, 1,524 unique names (unchanged)',
  MODS.length === 1737 && new Set(MODS.map((m) => m.name)).size === 1524);
check('F2: the all-mods pool is every non-Riven record: 1,723 (1,737 minus 14 Rivens)',
  nonRiven.length === 1723 && MODS.filter((m) => MX.isRiven(m)).length === 14);
check('F3: TAU DATA GAP — the 9 newest Tau mods are missing from the data (recorded, not added here)',
  ['Sensate Rounds', 'Sensate Shell', 'Sensate Shot', 'Sensate Strike', 'Sensate Claws',
   "Rakhali's Charge", 'Redline Barrage', 'Undying Rampage', 'Blazing Glory']
    .every((n) => !MODS.some((m) => m.name === n)));
check('F4: TAU DATA GAP — the frame Brysko is absent from the warframes data (123 frames, no Brysko)',
  FRAMES.length === 123 && !FRAMES.some((f) => f.name === 'Brysko'));
check('F5: STALE ROWS (follow-up, not re-typed here) — Parry x3 compat Melee, Intruder x2 compat Parazon, Ambush x1 compat Shade, all still typed Warframe Mod',
  MODS.filter((m) => m.name === 'Parry').length === 3 &&
  MODS.filter((m) => m.name === 'Parry').every((m) => m.type === 'Warframe Mod' && m.compat === 'Melee') &&
  MODS.filter((m) => m.name === 'Intruder').length === 2 &&
  MODS.filter((m) => m.name === 'Intruder').every((m) => m.type === 'Warframe Mod' && m.compat === 'Parazon') &&
  MODS.filter((m) => m.name === 'Ambush').length === 1 &&
  MODS.filter((m) => m.name === 'Ambush')[0].type === 'Warframe Mod' &&
  MODS.filter((m) => m.name === 'Ambush')[0].compat === 'Shade');

/* ---------- 2. Show-all ON: the pool is every non-Riven mod ---------- */
check('A1: Excalibur pool is 199 compatible mods, 1,723 with Show-all ON (every non-Riven record)',
  compatExcal.length === 199 && allExcal.length === 1723 &&
  allExcal.length === nonRiven.length);
check('A2: Soma Prime pool is 222 compatible mods, 1,723 with Show-all ON — the v2.24.50 "changes nothing on weapons" bug is fixed',
  compatSoma.length === 222 && allSoma.length === 1723);
check('A3: Show-all ON on a weapon now includes Warframe mods (Vitality appears on Soma Prime)',
  allSoma.some((m) => m.name === 'Vitality') && !compatSoma.some((m) => m.name === 'Vitality'));
check('A4: Show-all ON on a frame now includes weapon mods (Serration appears on Excalibur)',
  allExcal.some((m) => m.name === 'Serration') && !compatExcal.some((m) => m.name === 'Serration'));
check('A5: Show-all ON on a frame now includes all 158 Companion mods',
  allExcal.filter((m) => m.type === 'Companion Mod').length === 158 &&
  compatExcal.filter((m) => m.type === 'Companion Mod').length === 0);
check('A6: Show-all ON includes every other type too (Stance, Focus Way, K-Drive, Parazon, Plexus, Necramech, Arch-Gun, Arch-Melee, Archwing)',
  ['Stance Mod', 'Focus Way', 'K-Drive Mod', 'Parazon Mod', 'Plexus Mod',
   'Necramech Mod', 'Arch-Gun Mod', 'Arch-Melee Mod', 'Archwing Mod']
    .every((t) => allExcal.some((m) => m.type === t)));
check('A7: Riven mods stay out of every pool, toggle on or off',
  allExcal.filter((m) => MX.isRiven(m)).length === 0 &&
  allSoma.filter((m) => MX.isRiven(m)).length === 0 &&
  compatExcal.filter((m) => MX.isRiven(m)).length === 0 &&
  compatSoma.filter((m) => MX.isRiven(m)).length === 0);
check('A8: toggle OFF restores the compatible list (Excalibur 199, Soma Prime 222)',
  compatExcal.length === 199 && compatSoma.length === 222 &&
  !compatExcal.some((m) => m.name === 'Serration') &&
  !compatSoma.some((m) => m.name === 'Vitality'));
check('A9: modFitsPicker is backward-compatible — the old 3-arg call still hides other types',
  !MODS.filter((m) => MX.modFitsPicker(m, excal, excalFamily)).some((m) => m.name === 'Serration') &&
  !MODS.filter((m) => MX.modFitsPicker(m, soma, somaFamily)).some((m) => m.name === 'Vitality'));

/* ---------- 3. search now matches the mod TYPE ---------- */
check('S1: "companion" on Excalibur with Show-all ON finds companion mods (169 rows)',
  allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('companion') })).length === 169);
check('S2: most Companion mods match ONLY by type — 119 of 158 never say "companion" in name, effect or compat',
  (() => {
    const comp = MODS.filter((m) => m.type === 'Companion Mod');
    const typeOnly = comp.filter((m) =>
      ((m.name || '') + ' ' + (m.effect || '') + ' ' + (m.compat || '')).toLowerCase().indexOf('companion') === -1);
    return comp.length === 158 && typeOnly.length === 119;
  })());
check('S3: "primary" on Excalibur with Show-all ON finds Serration; with the toggle OFF it finds nothing',
  allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('primary') })).some((m) => m.name === 'Serration') &&
  compatExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('primary') })).length === 0);
check('S4: "melee" and "aura" find mods by type/compat ("melee" finds Pressure Point, "aura" finds Corrosive Projection)',
  allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('melee') })).some((m) => m.name === 'Pressure Point') &&
  allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('aura') })).some((m) => m.name === 'Corrosive Projection'));
check('S5: "null star" still finds exactly Neutron Star + Molecular Fission on the full pool',
  (() => {
    const hits = [...new Set(allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('null star') })).map((m) => m.name))].sort();
    return hits.length === 2 && hits[0] === 'Molecular Fission' && hits[1] === 'Neutron Star';
  })());
check('S6: "nova" on the full pool still finds exactly the five Nova augments',
  (() => {
    const hits = [...new Set(allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('nova') })).map((m) => m.name))].sort();
    return hits.length === 5 &&
      ['Antimatter Absorb', 'Antimatter Mine', 'Escape Velocity', 'Molecular Fission', 'Neutron Star']
        .every((n, i) => hits[i] === n);
  })());
check('S7: type search composes with Elemental-only ("heat" + elemental keeps Hellfire, drops Archon Vitality)',
  (() => {
    const hits = allExcal.filter((m) => MX.pickerFilter(m, { q: MX.norm('heat'), elemental: true }));
    return hits.some((m) => m.name === 'Hellfire') &&
      !hits.some((m) => m.name === 'Archon Vitality') &&
      hits.every((m) => MX.elementOfMod(m) !== null);
  })());
check('S8: type search composes with the compat filter (Serration kept by Rifle, dropped by Bow)',
  MX.pickerFilter(serration, { q: MX.norm('primary'), compat: 'Rifle' }) === true &&
  MX.pickerFilter(serration, { q: MX.norm('primary'), compat: 'Bow' }) === false);
check('S9: name + effect + compat search still works ("vitality" finds Vitality, "null star" finds the augments by effect)',
  MX.pickerFilter(vitality, { q: MX.norm('vitality') }) === true &&
  MX.pickerFilter(neutron, { q: MX.norm('null star') }) === true);

/* ---------- 4. badges: type badge on every all-mods row, no misleading "X only" ---------- */
check('B1: the all-mods list rows carry a type badge (source: tb built from m.type when pickerAll is on)',
  mixerJs.indexOf("var tb = state.pickerAll && m.type ? ' <span class=\"badge type\">' + esc(m.type) + '</span>' : '';") !== -1 &&
  mixerJs.indexOf("(ob ? ' <span class=\"badge type\">' + esc(ob) + '</span>' : '') + tb + '</h3>'") !== -1);
check('B2: Neutron Star on Excalibur is still badged "Nova only"',
  MX.otherFrameBadge(neutron, excal, excalFamily) === 'Nova only');
check('B3: no "X only" badge for a wrong-type mod — its compat tag is not a frame name (Serration "Rifle", Ammo Case "Carrier")',
  MX.otherFrameBadge(serration, excal, excalFamily) === null &&
  MX.otherFrameBadge(modByName.get('Ammo Case'), excal, excalFamily) === null);
check('B4: no redundant "AURA only" badge — Corrosive Projection already shows its "AURA" compat badge',
  MX.otherFrameBadge(modByName.get('Corrosive Projection'), excal, excalFamily) === null);
check('B5: no badge for this frame\'s own augment, for a generic mod, or on a weapon (unchanged)',
  MX.otherFrameBadge(neutron, nova, novaFamily) === null &&
  MX.otherFrameBadge(vitality, excal, excalFamily) === null &&
  MX.otherFrameBadge(serration, soma, somaFamily) === null);

/* ---------- 5. won't-fit note is type-aware ---------- */
check('N1: a Primary mod on Excalibur says so in plain words (not "for Rifle")',
  MX.wontFitNote(serration, excal, excalFamily) ===
  'This is a Primary mod — it only fits on primary weapons, so it adds nothing on Excalibur.');
check('N2: a Warframe mod on Soma Prime says so ("only fits on Warframes")',
  MX.wontFitNote(vitality, soma, somaFamily) ===
  'This is a Warframe mod — it only fits on Warframes, so it adds nothing on Soma Prime.');
check('N3: a Companion mod on Excalibur says so ("only fits on companions")',
  MX.wontFitNote(modByName.get('Ammo Case'), excal, excalFamily) ===
  'This is a Companion mod — it only fits on companions, so it adds nothing on Excalibur.');
check('N4: an Arch-Gun mod gets the right article ("an Arch-Gun mod … only fits on Archguns")',
  (() => {
    const arch = MODS.filter((m) => m.type === 'Arch-Gun Mod')[0];
    return MX.wontFitNote(arch, excal, excalFamily) ===
      'This is an Arch-Gun mod — it only fits on Archguns, so it adds nothing on Excalibur.';
  })());
check('N5: a type with no plain slot phrase falls back honestly (Focus Way: "does not fit")',
  (() => {
    const fw = MODS.filter((m) => m.type === 'Focus Way')[0];
    return MX.wontFitNote(fw, excal, excalFamily) ===
      'This is a Focus Way — it does not fit on Excalibur in the game.';
  })());
check('N6: the old wordings are unchanged — Nova augment ("for Nova") and Aura mod (Aura slot)',
  MX.wontFitNote(neutron, excal, excalFamily) === "This mod is for Nova — it won't fit on Excalibur in the game." &&
  MX.wontFitNote(modByName.get('Corrosive Projection'), excal, excalFamily) ===
  'This is an Aura mod — it only fits in the Aura slot, not in a regular slot on Excalibur.');
check('N7: the note is null when the mod fits',
  MX.wontFitNote(vitality, excal, excalFamily) === null &&
  MX.wontFitNote(neutron, nova, novaFamily) === null &&
  MX.wontFitNote(serration, soma, somaFamily) === null);
check('N8: copy text includes the type-aware note for a slotted wrong-type mod',
  (() => {
    const slots = [{ mod: serration }, { mod: vitality }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }, { mod: null }];
    const text = MX.copyText(excal, slots, null, null);
    return text.indexOf('1. Serration') !== -1 &&
      text.indexOf('Serration — This is a Primary mod — it only fits on primary weapons, so it adds nothing on Excalibur.') !== -1 &&
      text.indexOf('2. Vitality') !== -1;
  })());
check('N9: typeFitsOn covers the slotted types and honestly returns null for the rest',
  MX.typeFitsOn('Primary Mod') === 'primary weapons' &&
  MX.typeFitsOn('Companion Mod') === 'companions' &&
  MX.typeFitsOn('Stance Mod') === 'melee weapons, in the Stance slot' &&
  MX.typeFitsOn('Focus Way') === null &&
  MX.typeFitsOn('Posture Mod') === null &&
  MX.typeFitsOn('Tektolyst Artifact Mod') === null);

/* ---------- 6. honesty: a wrong-type slotted mod contributes nothing ---------- */
check('H1: capacity — a non-fitting slotted mod charges no drain (fixture drains: Serration 14 on Excalibur)',
  (() => {
    const drains = { serration: 14, vitality: 10 };
    const slots = [
      { mod: vitality, pol: 'none' },
      { mod: serration, pol: 'none' },
    ];
    const fitting = slots.filter((s) => !s.mod || MX.modFitsItem(s.mod, excal, excalFamily));
    const filtered = MX.capacityCalc(fitting, null, drains, true);
    const unfiltered = MX.capacityCalc(slots, null, drains, true);
    return filtered.used === 10 && unfiltered.used === 24 && filtered.unknown.length === 0;
  })());
check('H2: elements — a wrong-type elemental mod adds no element (Hellfire is Primary, so no Heat on Excalibur)',
  (() => {
    const slotted = [modByName.get('Hellfire'), vitality];
    const fitting = slotted.filter((m) => MX.modFitsItem(m, excal, excalFamily));
    const groups = MX.combineElements(fitting.map((m) => ({ name: m.name, element: MX.elementOfMod(m) })));
    return fitting.length === 1 && fitting[0].name === 'Vitality' && groups.length === 0;
  })());
check('H3: damage — Vitality slotted on Soma Prime changes nothing (Soma + Serration, with or without it)',
  (() => {
    const base = MX.buildDamage(soma, pick('Serration'), MODS, B);
    const withVit = MX.buildDamage(soma, pick('Serration', 'Vitality'), MODS, B);
    const fitting = pick('Serration', 'Vitality').filter((m) => MX.modFitsItem(m, soma, somaFamily));
    return fitting.length === 1 && fitting[0].name === 'Serration' &&
      base && withVit && approx(base.avgPerShot, withVit.avgPerShot) &&
      approx(base.avgPerShot, 50.88);
  })());
check('H4: SET-BONUS LEAK FIX — a wrong-type set mod does NOT inflate the bonus (Hunter Munitions is Primary, so Hunter x1 on Excalibur, not x2)',
  (() => {
    const hunterMun = modByName.get('Hunter Munitions');
    const hunterAdr = modByName.get('Hunter Adrenaline');
    if (!hunterMun || !hunterAdr) return false;
    if (MX.modFitsItem(hunterMun, excal, excalFamily) !== false) return false;
    if (MX.modFitsItem(hunterAdr, excal, excalFamily) !== true) return false;
    const fittingNames = [hunterAdr, hunterMun]
      .filter((m) => MX.modFitsItem(m, excal, excalFamily)).map((m) => m.name);
    const unfilteredNames = [hunterAdr, hunterMun].map((m) => m.name);
    const fit = MX.setSummary(fittingNames);
    const unfit = MX.setSummary(unfilteredNames);
    return fit.length === 1 && fit[0].set === 'Hunter' && fit[0].count === 1 &&
      fit[0].bonus === '+25% companion damage vs Slash-procced enemies' &&
      unfit.length === 1 && unfit[0].count === 2;
  })());
check('H5: renderSets uses only fitting slotted mods now (source: fittingSlotMods, aura/stance slot still counted)',
  (() => {
    const m = mixerJs.match(/function renderSets\(\)[\s\S]*?^  \}/m);
    return !!m && m[0].indexOf('fittingSlotMods().map') !== -1 &&
      m[0].indexOf('names.push(state.extra.mod.name)') !== -1;
  })());
check('H6: the won\'t-fit entry reuses the engine\'s uncounted shape ({mod, reason}) with the type-aware note',
  (() => {
    const entry = { mod: serration.name, reason: MX.wontFitNote(serration, excal, excalFamily) };
    return entry.mod === 'Serration' &&
      entry.reason === 'This is a Primary mod — it only fits on primary weapons, so it adds nothing on Excalibur.';
  })());

/* ---------- 7. placeholder, paging, compat select ---------- */
check('P1: the "Search N mods…" placeholder counts the pool actually shown (1,723 with Show-all ON, 199 OFF)',
  compatExcal.length === 199 && allExcal.length === 1723 &&
  mixerJs.indexOf("pq.setAttribute('placeholder', 'Search ' + pool.length + ' mods…')") !== -1);
check('P2: paging stays 120 at a time for the big pool (1,723 -> 120 shown, 1,603 more)',
  (() => { const r = MX.pickerLimit(1723, false, 120); return r.limit === 120 && r.more === 1603; })());
check('P3: the Elemental filter still shows every match at once (no paging)',
  (() => { const r = MX.pickerLimit(1723, true, 120); return r.limit === 1723 && r.more === 0; })());
check('P4: the compat select options track the pool (source: renderPickerList rebuilds them from the current pool)',
  mixerJs.indexOf("if (state.pickerCompat !== 'any' && pcompats.indexOf(state.pickerCompat) === -1) state.pickerCompat = 'any';") !== -1 &&
  mixerJs.indexOf("cs2.innerHTML = '<option value=\"any\">Any compat</option>'") !== -1);
check('P5: the all-mods pool has 239 compats, longest 19 chars ("Crescent Vulpaphyla") — a native select stays usable at 390px',
  (() => {
    const compats = [...new Set(allExcal.map((m) => m.compat).filter(Boolean))];
    const longest = compats.reduce((a, b) => (a.length > b.length ? a : b), '');
    return compats.length === 239 && longest === 'Crescent Vulpaphyla' && longest.length === 19;
  })());
check('P6: the picker bar wraps at 390px (mix-row already wraps; no CSS change needed)',
  (() => {
    const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
    return /\.mix-row\{display:flex;gap:8px;flex-wrap:wrap;\}/.test(css);
  })());

/* ---------- 8. shell wiring (source checks — the toggle must not rebuild the shell) ---------- */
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
check('W6: the compat-options refresh never touches the search input (keyboard/caret preserved)',
  (() => {
    const m = mixerJs.match(/var cs2 = \$\('mix-compat'\);[\s\S]*?cs2\.innerHTML = '<option value="any">Any compat<\/option>'[\s\S]*?\.join\(''\);\n    \}/);
    return !!m && m[0].indexOf('mix-pq') === -1;
  })());
check('W7: the aura/stance picker is untouched — its pool is still auraFits / stanceFits only',
  /if \(state\.pickerTarget === 'extra'\) \{\s*return allMods\.filter\(function \(m\) \{ return fam\.aura \? MX\.auraFits\(m\) : MX\.stanceFits\(m\); \}\);/.test(mixerJs));
check('W8: no companion picker — familyFor still knows no companion family',
  MX.familyFor({ kind: 'companion' }) === null &&
  MX.familyFor({ type: 'Companion' }) === null);
check('W9: capacity skips non-fitting slotted mods (capNow filters by modFitsItem)',
  /function capNow\(\) \{[^}]*MX\.modFitsItem\(s\.mod, state\.item, state\.family\)/s.test(mixerJs));
check('W10: damage uses only fitting slotted mods (renderDamage calls fittingSlotMods)',
  mixerJs.indexOf('var mods = fittingSlotMods();') !== -1 &&
  mixerJs.indexOf('fres.uncounted = (fres.uncounted || []).concat(wontFitEntries())') !== -1 &&
  mixerJs.indexOf('wres.uncounted = (wres.uncounted || []).concat(wontFitEntries())') !== -1);
check('W11: elements skip non-fitting slotted mods (renderElements filters by modFitsItem)',
  /function renderElements\(\) \{[^}]*MX\.modFitsItem\(s\.mod, state\.item, state\.family\)/s.test(mixerJs));
check('W12: the slot card still shows a non-fitting mod, with the plain-words note',
  mixerJs.indexOf('MX.wontFitNote(mod, state.item, state.family)') !== -1);

/* ---------- 9. no regression on v2.24.48 / v2.24.49 / v2.24.50 behavior ---------- */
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
  MX.isElementalMod(serration) === false);

console.log('\n== test-mixer-2.24.51: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

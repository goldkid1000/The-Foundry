/* The Foundry — Mod Mixer (v2.24.51).
   Pick a warframe or weapon, slot mods yourself, and see a build that is
   honest about what it knows:
   - Every mod comes from the Vault's real 1,737-mod list. Nothing invented.
   - Capacity uses LIVE drain data (warframestat.us, baseDrain +
     fusionLimit — the same source the Workshop's capacity check uses).
     A drain that can't be fetched is flagged unknown, never guessed.
   - Slot polarities are yours to set: a matching polarity halves the
     drain (rounded up); a mismatched polarity ADDS 25%, rounded
     mathematically (official Mods Guide + wiki Mod page — v2.24.48 fix,
     the mixer used to charge full drain on a mismatch). A Universal-
     polarity mod counts as matching any slot. Aura/Stance capacity
     bonus doubles on a polarity match and is 80% of drain, rounded
     down, on a mismatch (official guide; wiki Polarity page confirms
     the 80% rule for Aura AND Stance mods).
   - The same mod cannot be slotted twice in one build (in-game rule).
   - Set bonuses are shown for the five sets whose per-level bonuses
     are documented (Augur, Gladiator, Vigilante, Hunter, Mecha);
     other sets say so instead of inventing a number.
   - Damage IS shown now (v2.24.48), computed by the Mod Builder
     engine (js/mod-builder.js) from mod NAMES through its
     resolveMod/CURATED path — never from the picked entry's effect
     text, since the Vault lists most mods 2-3 times with different
     values. Elemental damage stays labelled "elemental (approx.)"
     (the Vault stores total damage only, no IPS/element split) and
     ability damage is never computed (no base ability numbers).
   - Elements come from the slotted mods in slot order, paired the way
     the game pairs them (first two distinct elements combine, a third
     stays single unless a fourth pairs with it). Only the element NAMES
     are used — never the numbers in the Vault's mod lines, which are
     not max-rank values (its Serration line says +40%, the real max is
     +165%).
   - Polarity symbols are ORIGINAL Vault-drawn marks inspired by the
     Focus school seals (Madurai cloud, Naramon tree, Unairu mountain,
     Vazarin wave, Zenurik crystal) — NOT official Warframe artwork,
     which is not clearly licensed for reuse. Tints are the Vault's
     own; they are not the official school colors (never verified).
   Pure logic lives on window.FoundryMixer (and module.exports under
   node) so it can be unit-tested without a browser. */
(function () {
  'use strict';

  var MX = {};

  function norm(s) { return String(s == null ? '' : s).toLowerCase().trim(); }
  MX.norm = norm;

  /* ---------- polarities ---------- */
  MX.POLARITIES = ['none', 'madurai', 'vazarin', 'naramon', 'zenurik', 'unairu', 'penjaga', 'umbra'];
  MX.nextPolarity = function (p) {
    var i = MX.POLARITIES.indexOf(p);
    return MX.POLARITIES[(i < 0 ? 0 : i + 1) % MX.POLARITIES.length];
  };
  MX.polLabel = function (p) { return p === 'none' ? 'no polarity' : p; };

  /* ---------- polarity symbols (v2.24.48) ----------
     ORIGINAL Vault-drawn marks, inspired by the Focus school seal
     motifs documented on the wiki (Madurai = cloud/storm, Naramon =
     tree, Unairu = mountain, Vazarin = wave, Zenurik = crystal).
     They are NOT Digital Extremes' official lens artwork
     (FocusLens*_b.png) — copying or hotlinking that art is not
     clearly licensed, so the Vault draws its own. Tints are the
     Vault's own UI colors; they are NOT claimed to be the official
     school colors (never verified). Penjaga, Umbra and Universal get
     simple distinct marks so every value in MX.POLARITIES has one. */
  MX.POLARITY_SYMBOLS = {
    madurai:   { motif: 'cloud',    tint: '#f0703c', name: 'Madurai',   blurb: 'Damage and power' },
    vazarin:   { motif: 'wave',     tint: '#4aa3ff', name: 'Vazarin',   blurb: 'Defense, health, armor' },
    naramon:   { motif: 'tree',     tint: '#3ecf8e', name: 'Naramon',   blurb: 'Utility' },
    zenurik:   { motif: 'crystal',  tint: '#b78cff', name: 'Zenurik',   blurb: 'Warframe augments, some stances' },
    unairu:    { motif: 'mountain', tint: '#d9a441', name: 'Unairu',    blurb: 'Some stances' },
    penjaga:   { motif: 'shield',   tint: '#c9d4de', name: 'Penjaga',   blurb: 'Companion and precept mods' },
    umbra:     { motif: 'u-mark',   tint: '#c93a4e', name: 'Umbra',     blurb: 'Umbra set only' },
    universal: { motif: 'ring',     tint: '#9aa7b4', name: 'Universal', blurb: 'Accepts any polarity except Umbra' },
    none:      { motif: 'empty',    tint: '#6b7683', name: 'No polarity', blurb: 'Neutral slot — listed drain, no discount or penalty' }
  };
  /* Small inline SVG per motif. Geometric shapes only, drawn in
     currentColor so the tint comes from the wrapper's CSS color. */
  MX.POLARITY_SVG = {
    cloud: '<circle cx="8.5" cy="11" r="4.5"/><circle cx="14" cy="8" r="5"/><circle cx="18" cy="12" r="3.5"/><rect x="5" y="11" width="15" height="6" rx="3"/>',
    wave: '<path d="M3 8.5 Q6 4.5 9 8.5 T15 8.5 T21 8.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3 15.5 Q6 11.5 9 15.5 T15 15.5 T21 15.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    tree: '<circle cx="12" cy="8.5" r="6"/><circle cx="6.5" cy="12.5" r="3"/><circle cx="17.5" cy="12.5" r="3"/><rect x="11" y="12" width="2" height="8" rx="1"/>',
    crystal: '<path d="M12 2.5 L18.5 9 L12 21.5 L5.5 9 Z"/><path d="M5.5 9 H18.5 M12 2.5 L12 21.5" fill="none" stroke="#141110" stroke-width="1"/>',
    mountain: '<path d="M2.5 20 L9.5 5.5 L13.5 13 L16.5 9 L21.5 20 Z"/>',
    shield: '<path d="M12 2.5 L19 5.5 V11 C19 16 16 19.5 12 21.5 C8 19.5 5 16 5 11 V5.5 Z"/>',
    'u-mark': '<path d="M6 3.5 V13 a6 6 0 0 0 12 0 V3.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
    ring: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.4"/><circle cx="12" cy="12" r="3"/>',
    empty: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 3"/>'
  };
  MX.polSymbolSVG = function (p) {
    var key = norm(p) || 'none';
    var sym = MX.POLARITY_SYMBOLS[key] || MX.POLARITY_SYMBOLS.none;
    var inner = MX.POLARITY_SVG[sym.motif] || MX.POLARITY_SVG.empty;
    return '<svg class="mix-pol-svg" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" data-motif="' +
      sym.motif + '" style="color:' + sym.tint + '"><g fill="currentColor">' + inner + '</g></svg>';
  };
  /* Symbol + name badge, used on slot buttons, mod rows and legends. */
  MX.polBadge = function (p) {
    var key = norm(p) || 'none';
    var sym = MX.POLARITY_SYMBOLS[key] || MX.POLARITY_SYMBOLS.none;
    return '<span class="mix-pol-badge">' + MX.polSymbolSVG(key) + '<span>' + sym.name + '</span></span>';
  };

  /* Mismatch penalty, wiki Mod page (verbatim table): drain 0-1 +0,
     2-5 +1, 6-9 +2, 10-13 +3, 14-16 +4 — i.e. +25% rounded
     mathematically. Math.round(drain * 0.25) reproduces the table
     exactly (0.5 rounds up in JS: 2 -> +1, 6 -> +2, 10 -> +3,
     14 -> +4). */
  MX.mismatchExtra = function (drain) {
    if (drain == null) return null;
    return Math.round(drain * 0.25);
  };
  /* Drain for one slotted mod. drain null = unknown (never guessed).
     Neutral slot ('none'): listed drain. Match or Universal mod:
     half, rounded up. Mismatch: +25%, rounded mathematically. */
  MX.slotDrain = function (drain, slotPol, modPol) {
    if (drain == null) return null;
    var mp = norm(modPol);
    if (mp === 'universal') return Math.ceil(drain / 2);
    if (slotPol && slotPol !== 'none' && slotPol === mp) return Math.ceil(drain / 2);
    if (!slotPol || slotPol === 'none') return drain;
    return drain + MX.mismatchExtra(drain);
  };
  /* Aura / Stance capacity bonus. Match (or Universal mod): double.
     Neutral slot: the listed drain. Mismatch: 80% of drain, rounded
     down (official Mods Guide for auras; wiki Polarity page confirms
     the same 80% rule for Aura AND Stance mods: "non-matching
     polarities reduce it by 20%"). */
  MX.auraBonus = function (drain, slotPol, modPol) {
    if (drain == null) return null;
    var mp = norm(modPol);
    if (mp === 'universal') return drain * 2;
    if (slotPol && slotPol !== 'none' && slotPol === mp) return drain * 2;
    if (!slotPol || slotPol === 'none') return drain;
    return Math.floor(drain * 0.8);
  };

  /* ---------- elements ---------- */
  MX.PAIR = {
    'Cold+Heat': 'Blast',
    'Cold+Electricity': 'Magnetic',
    'Cold+Toxin': 'Viral',
    'Electricity+Heat': 'Radiation',
    'Electricity+Toxin': 'Corrosive',
    'Heat+Toxin': 'Gas'
  };
  MX.COMBINED_NAMES = ['Blast', 'Corrosive', 'Gas', 'Magnetic', 'Radiation', 'Viral'];
  MX.BASE_ELEMENTS = ['Heat', 'Cold', 'Electricity', 'Toxin'];

  /* Element identity only: a "+N% <Element>" clause in the effect text.
     Prose mentions ("this ability deals Heat damage") are NOT counted —
     the percentage must sit right against the element name. */
  MX.elementOfMod = function (mod) {
    var eff = mod && mod.effect ? String(mod.effect) : '';
    var m = eff.match(/(\d+)%\s*(Heat|Cold|Electricity|Toxin|Blast|Corrosive|Gas|Magnetic|Radiation|Viral)/);
    return m ? m[2] : null;
  };

  /* Pair slotted elemental mods in slot order, the way the game does.
     Input: [{name, element}] (element null for non-elemental mods, which
     never interrupt pairing). Output: [{element, mods: [names]}]. */
  MX.combineElements = function (modsInOrder) {
    var groups = [], pending = -1;
    modsInOrder.forEach(function (mm) {
      if (!mm.element) return;
      var el = mm.element;
      if (MX.COMBINED_NAMES.indexOf(el) >= 0) { groups.push({ element: el, mods: [mm.name] }); return; }
      if (pending >= 0 && groups[pending].element === el) { groups[pending].mods.push(mm.name); return; }
      if (pending >= 0) {
        var other = groups[pending].element;
        var combo = MX.PAIR[[other, el].sort().join('+')];
        groups[pending] = { element: combo, mods: groups[pending].mods.concat([mm.name]) };
        pending = -1;
        return;
      }
      groups.push({ element: el, mods: [mm.name] });
      pending = groups.length - 1;
    });
    return groups;
  };

  /* ---------- item families ---------- */
  MX.familyFor = function (item) {
    if (!item) return null;
    if (item.kind === 'warframe') return { kind: 'warframe', modType: 'Warframe Mod', aura: true, stance: false };
    if (item.type === 'Melee') return { kind: 'weapon', modType: 'Melee Mod', aura: false, stance: true };
    if (item.category === 'Shotgun') return { kind: 'weapon', modType: 'Shotgun Mod', aura: false, stance: false };
    if (item.type === 'Primary') return { kind: 'weapon', modType: 'Primary Mod', aura: false, stance: false };
    if (item.type === 'Secondary') return { kind: 'weapon', modType: 'Secondary Mod', aura: false, stance: false };
    if (item.type === 'Archgun') return { kind: 'weapon', modType: 'Arch-Gun Mod', aura: false, stance: false };
    if (item.type === 'Archmelee') return { kind: 'weapon', modType: 'Arch-Melee Mod', aura: false, stance: false };
    return null;
  };
  MX.isRiven = function (mod) { return /riven/i.test(mod.type || '') || /riven/i.test(mod.name || ''); };

  /* Mods offered for the 8 regular slots. Weapons take any compat in the
     family (the Vault records no weapon subclass, so the compat tag is
     shown and a compat filter is offered) — frames take generic mods
     plus augments for exactly this frame, never another frame's.
     With opts.all (the "Show all mods" toggle, v2.24.51) the type
     gate is lifted entirely: every non-Riven mod record in the Vault
     is offered, whatever its type — Warframe mods on a weapon picker,
     weapon and Companion mods on a frame picker, Stance, Aura-compat,
     Focus Way, K-Drive, Parazon, Plexus, Necramech, Archwing and the
     rest — each row badged with its type. The toggle never changes
     what FITS (MX.modFitsItem is the strict in-game rule); it only
     changes what is OFFERED, and a slotted mod that can't be equipped
     still adds nothing to the numbers. Riven mods stay out either
     way — their stats are rolled per weapon and can't be planned
     from a list. */
  MX.modFitsPicker = function (mod, item, family, opts) {
    if (!mod || MX.isRiven(mod)) return false;
    if (opts && opts.all) return true;
    if (mod.type !== family.modType) return false;
    if (family.kind === 'warframe') {
      return MX.modFitsItem(mod, item, family);
    }
    return true;
  };
  /* The strict in-game rule: can this mod actually be equipped on
     this item? Same as modFitsPicker without "all" — a frame takes
     generic Warframe mods plus augments for exactly that frame; a
     weapon takes any mod of its weapon type. Used for the honesty
     rule in v2.24.50: a slotted mod that can't be equipped
     contributes nothing to the numbers. */
  MX.modFitsItem = function (mod, item, family) {
    if (!mod || MX.isRiven(mod)) return false;
    if (!family || mod.type !== family.modType) return false;
    if (family.kind === 'warframe') {
      var c = mod.compat || '';
      return c === 'WARFRAME' || (item && c === item.name);
    }
    return true;
  };
  /* Badge for an augment made for another frame (v2.24.50): shown in
     the picker when "Show all mods" lifts the compat filter, so a
     Nova augment offered for Excalibur is clearly marked "Nova only".
     Returns null for generic mods and for this frame's own augments.
     v2.24.51: only Warframe Mods get the badge — a wrong-type mod's
     compat tag is not a frame name ("Rifle", "Carrier"), and the type
     badge says what it is instead. An Aura mod's compat tag is the
     slot it belongs in, not a frame, so "AURA only" next to the "AURA"
     badge would read redundantly — null for that too. */
  MX.otherFrameBadge = function (mod, item, family) {
    if (!mod || !family || family.kind !== 'warframe') return null;
    if (mod.type !== family.modType) return null;
    var c = mod.compat || '';
    if (!c || c === 'WARFRAME' || c === 'AURA') return null;
    if (item && c === item.name) return null;
    return c + ' only';
  };
  /* Plain-words "what this fits on" for a mod type (v2.24.51): used
     by the won't-fit note so a Primary mod on a frame reads as a
     Primary mod, not as "for Rifle". Types with no plain slot phrase
     (Focus Way, Tektolyst Artifact, Transmutation, Peculiar, Posture,
     Railjack) return null and the note falls back to the generic
     "does not fit" wording — never a guessed slot. */
  MX.typeFitsOn = function (type) {
    var map = {
      'Primary Mod': 'primary weapons',
      'Secondary Mod': 'secondary weapons',
      'Melee Mod': 'melee weapons',
      'Shotgun Mod': 'shotguns',
      'Warframe Mod': 'Warframes',
      'Companion Mod': 'companions',
      'Arch-Gun Mod': 'Archguns',
      'Arch-Melee Mod': 'Archmelee weapons',
      'Stance Mod': 'melee weapons, in the Stance slot',
      'Plexus Mod': 'your Railjack Plexus',
      'Parazon Mod': 'your Parazon',
      'Necramech Mod': 'Necramechs',
      'K-Drive Mod': 'K-Drives',
      'Archwing Mod': 'Archwings'
    };
    return map[type] || null;
  };
  /* Plain-words note for a mod that cannot be equipped on this item
     (v2.24.50): built from the mod's own compat tag and the item's
     name, never a hardcoded example. Returns null when the mod fits.
     v2.24.51: a mod of the WRONG TYPE gets the type wording first —
     a Primary mod on Excalibur is "a Primary mod", never "for
     Rifle". The compat branch only runs when the type matches the
     family (another frame's augment, or a mis-typed Warframe Mod
     like Parry, whose compat tag says Melee). */
  MX.wontFitNote = function (mod, item, family) {
    if (!mod || !item) return null;
    if (MX.modFitsItem(mod, item, family)) return null;
    if (family && mod.type !== family.modType) {
      var fitsOn = MX.typeFitsOn(mod.type);
      var label = String(mod.type || 'mod').replace(/ Mod$/, ' mod');
      var art = /^[AEIOUaeiou]/.test(label) ? 'an' : 'a';
      if (fitsOn) return 'This is ' + art + ' ' + label + ' — it only fits on ' + fitsOn + ', so it adds nothing on ' + item.name + '.';
      return 'This is ' + art + ' ' + label + ' — it does not fit on ' + item.name + ' in the game.';
    }
    var c = mod.compat || '';
    if (family && family.kind === 'warframe' && c && c !== 'WARFRAME') {
      /* An aura mod in a regular slot: its compat tag is the slot it
         belongs in, not a frame — say so in plain words. */
      if (c === 'AURA') {
        return 'This is an Aura mod — it only fits in the Aura slot, not in a regular slot on ' + item.name + '.';
      }
      return 'This mod is for ' + c + " — it won't fit on " + item.name + ' in the game.';
    }
    return 'This mod will not fit on ' + item.name + ' in the game.';
  };
  MX.auraFits = function (mod) { return !MX.isRiven(mod) && mod.compat === 'AURA'; };
  MX.stanceFits = function (mod) { return !MX.isRiven(mod) && mod.type === 'Stance Mod'; };

  /* ---------- picker filtering (v2.24.49, search widened v2.24.50, type added v2.24.51) ----------
     Search text + compat + Elemental-only compose in one place, so the
     picker list and the tests share the same rule. The Elemental filter
     uses the same detection as the Elements section (MX.elementOfMod) —
     a mod counts as elemental only when its effect text carries a
     "+N% <Element>" clause. Search matches the mod NAME, its EFFECT
     text, its COMPAT (frame) name and its TYPE, all normalized — so
     "null star" finds the Null Star augments (Neutron Star, Molecular
     Fission) even though no mod is literally named "Null Star", "nova"
     finds Nova augments, and "companion" / "primary" / "melee" find
     those mods by type (most Companion mods never say "companion" in
     their name, effect or compat — the type is the only match). */
  MX.isElementalMod = function (mod) { return !!MX.elementOfMod(mod); };
  MX.pickerFilter = function (mod, opts) {
    if (!mod) return false;
    opts = opts || {};
    if (opts.q) {
      var hay = norm(mod.name) + ' ' + norm(mod.effect) + ' ' + norm(mod.compat) + ' ' + norm(mod.type);
      if (hay.indexOf(opts.q) === -1) return false;
    }
    if (opts.compat && opts.compat !== 'any' && mod.compat !== opts.compat) return false;
    if (opts.elemental && !MX.elementOfMod(mod)) return false;
    return true;
  };

  /* List cap (v2.24.49): the Elemental filter shows every match (the
     elemental pool is small — tens of records, not hundreds); otherwise
     the list pages PICKER_PAGE at a time behind a "Show more" button,
     so phones never render the whole Vault list at once. Pure, DOM-free. */
  MX.PICKER_PAGE = 120;
  MX.pickerLimit = function (total, elemental, shown) {
    var limit = elemental ? total : Math.min(total, shown || MX.PICKER_PAGE);
    return { limit: limit, more: total - limit };
  };

  /* ---------- capacity ---------- */
  /* slots: [{mod, pol}], extra: {mod, pol, kind} | null (aura/stance).
     drains: {normName: maxDrain}. potato: rank-30 capacity 60 vs 30.
     Returns capacity null + over null whenever any needed drain is
     unknown — the check is incomplete, not wrong. */
  MX.capacityCalc = function (slots, extra, drains, potato) {
    var base = potato ? 60 : 30, used = 0, full = 0, unknown = [], bonus = 0, bonusUnknown = false;
    slots.forEach(function (s) {
      if (!s.mod) return;
      var d = drains[norm(s.mod.name)];
      if (d == null) { unknown.push(s.mod.name); return; }
      used += MX.slotDrain(d, s.pol, s.mod.polarity);
      full += d;
    });
    var capacity = base;
    if (extra && extra.mod) {
      var ed = drains[norm(extra.mod.name)];
      if (ed == null) { bonusUnknown = true; unknown.push(extra.mod.name); }
      else {
        /* v2.24.48: match doubles, neutral gives the listed drain,
           mismatch gives 80% rounded down (MX.auraBonus). */
        bonus = MX.auraBonus(ed, extra.pol, extra.mod.polarity);
        capacity += bonus;
      }
    }
    /* Any unknown drain makes the whole verdict incomplete — a partial
       "fits" would be a wrong answer, so capacity/over go null and the
       UI shows "used + ?" with the unknown names instead. */
    var incomplete = unknown.length > 0;
    return {
      base: base, bonus: bonus, bonusUnknown: bonusUnknown,
      capacity: incomplete ? null : capacity,
      used: used, fullCost: full, unknown: unknown,
      over: incomplete ? null : (used > capacity)
    };
  };

  /* ---------- set bonuses (v2.24.48) ----------
     Wiki Set Mods page, per-level bonuses for 1-6 mods equipped.
     Only these five sets have documented per-level values in the
     research; every other set is listed as undocumented and its
     bonus is NEVER invented. The Vault's mod records carry no set
     field, so sets are matched by name prefix (63 set mods total
     across 16 prefixes in the data). */
  MX.SET_BONUSES = {
    Augur: {
      unit: '% of energy spent on abilities converted to shields',
      levels: [40, 80, 120, 160, 200, 240]
    },
    Gladiator: {
      unit: '% melee crit chance per combo multiplier',
      levels: [10, 20, 30, 40, 50, 60]
    },
    Vigilante: {
      unit: '% chance to upgrade a primary crit by one tier (yellow to orange to red)',
      levels: [5, 10, 15, 20, 25, 30]
    },
    Hunter: {
      unit: '% companion damage vs Slash-procced enemies',
      levels: [25, 50, 75, 100, 125, 150]
    },
    Mecha: {
      unit: 'Kubrow marks an enemy for a kill that spreads its status',
      levels: [
        'every 60s for 3s, spread in 7.5m',
        'every 45s for 6s, spread in 15m',
        'every 30s for 9s, spread in 22.5m',
        'every 15s for 12s, spread in 30m'
      ]
    }
  };
  MX.SET_PREFIXES = ['Augur', 'Gladiator', 'Vigilante', 'Hunter', 'Mecha',
    'Tek', 'Synth', 'Strain', 'Aero', 'Carnis', 'Jugulus', 'Motus',
    'Proton', 'Saxum', 'Sacrificial', 'Umbral'];
  MX.setOfMod = function (modName) {
    var n = String(modName || '');
    for (var i = 0; i < MX.SET_PREFIXES.length; i++) {
      if (n.indexOf(MX.SET_PREFIXES[i] + ' ') === 0) return MX.SET_PREFIXES[i];
    }
    return null;
  };
  /* Bonus text for a documented set at a given count (1-based), or
     null when the set has no documented per-level bonus. */
  MX.setBonusText = function (setName, count) {
    var def = MX.SET_BONUSES[setName];
    if (!def || !count || count < 1) return null;
    var lvl = def.levels[Math.min(count, def.levels.length) - 1];
    if (setName === 'Mecha') return 'Mark: ' + lvl;
    return '+' + lvl + def.unit;
  };
  /* Summarise the sets present in a list of slotted mod names.
     Returns [{set, count, documented, bonus}] — undocumented sets
     carry bonus null and the UI must say so with the reason. */
  MX.setSummary = function (modNames) {
    var counts = {};
    (modNames || []).forEach(function (n) {
      var s = MX.setOfMod(n);
      if (s) counts[s] = (counts[s] || 0) + 1;
    });
    return Object.keys(counts).sort().map(function (s) {
      var def = MX.SET_BONUSES[s];
      return {
        set: s, count: counts[s],
        documented: !!def,
        bonus: def ? MX.setBonusText(s, counts[s]) : null
      };
    });
  };

  /* ---------- duplicate-mod guard (v2.24.48) ----------
     In-game the same mod cannot be equipped twice in one build.
     holders: [{mod, label}] — label is shown in the message. */
  MX.duplicateOf = function (mod, holders) {
    if (!mod) return null;
    var key = norm(mod.name);
    for (var i = 0; i < (holders || []).length; i++) {
      var h = holders[i];
      if (h && h.mod && norm(h.mod.name) === key) return h.label || ('slot ' + (i + 1));
    }
    return null;
  };

  /* ---------- damage via the Mod Builder engine (v2.24.48) ----------
     engine: window.TVModBuilder (browser) or the required module
     (Node tests). Mods are passed by NAME through the engine's
     resolveMod/CURATED path — never trust the picked entry's effect
     text, since the Vault lists most mods 2-3 times with different
     values. Returns the engine's own result object, or null when the
     engine is absent / the item has no base damage. */
  MX.buildDamage = function (item, mods, allMods, engine) {
    if (!engine || !item) return null;
    var names = (mods || []).filter(Boolean).map(function (m) { return m.name; });
    var resolved = names.map(function (n) {
      return engine.resolveMod ? (engine.resolveMod(allMods, n) || null) : null;
    }).filter(Boolean);
    /* The browser tags records with kind at load; raw data records
       have no kind, so fall back to the record's own shape. */
    var kind = item.kind ||
      (item.health != null && item.shield != null ? 'warframe' :
        (item.totalDamage != null ? 'weapon' : null));
    if (kind === 'warframe') return engine.computeFrame(item, resolved);
    if (kind === 'weapon') return engine.computeWeapon(item, resolved, { faction: 'grineer' });
    return null;
  };

  /* ---------- gauge animation values (v2.24.48) ----------
     Pure helper for the animated gauge (same pattern as the v2.24.47
     builder: ~600ms ease-out). With reduced motion the gauge jumps
     straight to the value — the test checks that no intermediate
     steps are produced. */
  MX.gaugeSteps = function (from, to, reducedMotion) {
    if (reducedMotion) return [to];
    var steps = [], n = 12;
    for (var i = 1; i <= n; i++) {
      var t = i / n, e = 1 - Math.pow(1 - t, 3);
      steps.push(from + (to - from) * e);
    }
    return steps;
  };
  MX.shouldAnimate = function (reducedMotion) { return !reducedMotion; };

  /* ---------- copy text ---------- */
  MX.copyText = function (item, slots, extra, cap) {
    var lines = [item.name + ' — Mod Mixer build'];
    if (extra && extra.mod) lines.push((extra.kind === 'aura' ? 'Aura' : 'Stance') + ': ' + extra.mod.name);
    slots.forEach(function (s, i) { lines.push((i + 1) + '. ' + (s.mod ? s.mod.name : '(empty)')); });
    /* v2.24.50: a slotted mod that can't be equipped on this item is
       named here too, with the same plain-words note the build shows
       (the family is derived from the item, never assumed). */
    var family = MX.familyFor(item);
    (slots || []).forEach(function (s) {
      if (s && s.mod) {
        var note = MX.wontFitNote(s.mod, item, family);
        if (note) lines.push(s.mod.name + ' — ' + note);
      }
    });
    if (cap && cap.capacity != null) lines.push('Capacity: ' + cap.used + '/' + cap.capacity + (cap.over ? ' (OVER CAPACITY)' : ''));
    return lines.join('\n');
  };

  /* ================= browser wiring ================= */
  if (typeof module !== 'undefined' && module.exports) { module.exports = MX; }
  if (typeof window !== 'undefined') { window.FoundryMixer = MX; }
  if (typeof document === 'undefined' || typeof window === 'undefined' || !window.TV) return;

  var esc = window.TV.esc;
  var allMods = [], allItems = [];
  var state = {
    item: null, family: null,
    slots: [], extra: null, potato: true, dmgMode: 'normal',
    drains: {}, drainLoading: {},
    pickerTarget: null, pickerQuery: '', pickerCompat: 'any', pickerElemental: false, pickerAll: false
  };
  for (var si = 0; si < 8; si++) state.slots.push({ mod: null, pol: 'none' });

  function $(id) { return document.getElementById(id); }

  function baseStatsLine(item) {
    if (item.kind === 'warframe') {
      return 'HP ' + item.health + ' · Shield ' + item.shield + ' · Armor ' + item.armor +
        ' · Energy ' + item.energy + (item.sprint ? ' · Sprint ' + item.sprint : '');
    }
    var s = 'DMG ' + item.totalDamage + ' · Crit ' + item.criticalChance + '% ×' + item.criticalMultiplier +
      ' · Status ' + item.statusChance + '% · Fire rate ' + item.fireRate;
    if (item.magazine) s += ' · Mag ' + item.magazine;
    if (item.reload) s += ' · Reload ' + item.reload + 's';
    if (item.multishot && item.multishot !== 1) s += ' · Multishot ' + item.multishot;
    return s;
  }

  function familyChip(item) {
    if (item.kind === 'warframe') return 'Warframe';
    if (item.category === 'Shotgun') return 'Shotgun';
    return item.type || 'Weapon';
  }

  /* ---------- item picker ---------- */
  var itemFam = 'all', itemQuery = '';
  function renderItems() {
    var q = norm(itemQuery);
    var list = allItems.filter(function (it) {
      if (itemFam === 'warframe' && it.kind !== 'warframe') return false;
      if (itemFam === 'primary' && !(it.kind === 'weapon' && it.type === 'Primary' && it.category !== 'Shotgun')) return false;
      if (itemFam === 'shotgun' && !(it.kind === 'weapon' && it.category === 'Shotgun')) return false;
      if (itemFam === 'secondary' && !(it.kind === 'weapon' && it.type === 'Secondary')) return false;
      if (itemFam === 'melee' && !(it.kind === 'weapon' && it.type === 'Melee')) return false;
      if (q && norm(it.name).indexOf(q) === -1) return false;
      return true;
    });
    var capped = list.slice(0, 120);
    $('mix-count').textContent = list.length + ' items' + (list.length > capped.length ? ' — showing first ' + capped.length + ', refine your search' : '');
    $('mix-items').innerHTML = capped.map(function (it) {
      var sel = state.item && state.item.name === it.name ? ' mix-selected' : '';
      return '<a href="#" class="list-item' + sel + '" data-item="' + esc(it.name) + '">' +
        '<div><h3>' + esc(it.name) + ' <span class="badge type">' + esc(familyChip(it)) + '</span></h3>' +
        '<p class="muted small">' + esc(baseStatsLine(it)) + '</p></div></a>';
    }).join('') || '<p class="muted">Nothing matches — try another search.</p>';
    Array.prototype.forEach.call($('mix-items').querySelectorAll('[data-item]'), function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var it = allItems.filter(function (x) { return x.name === a.getAttribute('data-item'); })[0];
        if (it) selectItem(it);
      });
    });
  }

  function selectItem(it) {
    state.item = it;
    state.family = MX.familyFor(it);
    state.slots.forEach(function (s) { s.mod = null; s.pol = 'none'; });
    state.extra = state.family && (state.family.aura || state.family.stance)
      ? { mod: null, pol: 'none', kind: state.family.aura ? 'aura' : 'stance' } : null;
    state.pickerTarget = null;
    renderAll();
    $('mix-builder').scrollIntoView();
  }

  /* ---------- drains (live) ---------- */
  function ensureDrain(mod) {
    var key = norm(mod.name);
    if (state.drains[key] !== undefined || state.drainLoading[key]) return;
    state.drainLoading[key] = true;
    window.TV.getJSON('https://api.warframestat.us/items/search/' + encodeURIComponent(mod.name) + '?language=en')
      .then(function (arr) {
        var d = null;
        if (arr) for (var i = 0; i < arr.length; i++) {
          var it = arr[i];
          if (it && norm(it.name) === key && it.baseDrain != null && it.fusionLimit != null) { d = it.baseDrain + it.fusionLimit; break; }
        }
        state.drains[key] = d;
      })
      .catch(function () { state.drains[key] = null; })
      .then(function () { state.drainLoading[key] = false; renderCapacity(); renderSlots(); });
  }
  function retryDrains() {
    Object.keys(state.drains).forEach(function (k) { if (state.drains[k] == null) delete state.drains[k]; });
    var mods = [];
    state.slots.forEach(function (s) { if (s.mod) mods.push(s.mod); });
    if (state.extra && state.extra.mod) mods.push(state.extra.mod);
    mods.forEach(ensureDrain);
    renderCapacity(); renderSlots();
  }

  /* ---------- capacity + elements ---------- */
  /* One coherent rule (v2.24.50): a mod that can't be equipped on this
     item contributes nothing to the numbers. The slot card still shows
     it, so the user can see what they picked and remove it — but
     damage, elements and capacity all skip it. */
  function fittingSlotMods() {
    if (!state.item || !state.family) return slotMods();
    return slotMods().filter(function (m) { return MX.modFitsItem(m, state.item, state.family); });
  }
  function wontFitEntries() {
    if (!state.item || !state.family) return [];
    return slotMods().filter(function (m) { return !MX.modFitsItem(m, state.item, state.family); })
      .map(function (m) {
        return { mod: m.name, reason: MX.wontFitNote(m, state.item, state.family) || 'This mod will not fit on this item in the game.' };
      });
  }
  function capNow() {
    var slots = state.slots;
    if (state.item && state.family) {
      slots = state.slots.filter(function (s) { return !s.mod || MX.modFitsItem(s.mod, state.item, state.family); });
    }
    return MX.capacityCalc(slots, state.extra, state.drains, state.potato);
  }

  function renderCapacity() {
    var cap = capNow(), box = $('mix-cap');
    var usedTxt = cap.used + (cap.unknown.length ? ' + ?' : '');
    /* Verdict pill sits next to the number, not in a paragraph below
       it — the state (fits / over by N / drain unknown) must be
       visible at a glance while scrolling. */
    var verdict;
    if (cap.unknown.length) verdict = '<span class="mix-verdict mix-verdict-unknown">? drain unknown</span>';
    else if (cap.capacity == null) verdict = '<span class="mix-verdict mix-verdict-unknown">? no item yet</span>';
    else if (cap.over) verdict = '<span class="mix-verdict mix-verdict-over">Over by ' + (cap.used - cap.capacity) + '</span>';
    else verdict = '<span class="mix-verdict mix-verdict-fits">Fits — ' + (cap.capacity - cap.used) + ' left</span>';
    var html = '<h3>Capacity</h3><p class="mix-capnum">' + usedTxt + ' / ' +
      (cap.capacity == null ? '?' : cap.capacity) + ' ' + verdict + '</p>' +
      '<p class="muted small">Base ' + cap.base + (state.potato ? ' (potato: Orokin Reactor/Catalyst)' : ' (no potato)') +
      (cap.bonus ? ' + ' + cap.bonus + ' from ' + (state.extra.kind === 'aura' ? 'aura' : 'stance') : '') +
      ' · Full cost before polarity discounts: ' + cap.fullCost + '</p>';
    if (cap.over) html += '<p class="mix-over"><b>Over capacity by ' + (cap.used - cap.capacity) + '.</b> Swap in a cheaper mod, match a polarity, or drop a slot.</p>';
    if (cap.unknown.length) {
      html += '<p class="mix-warn">Capacity check incomplete — drain unknown for: ' +
        cap.unknown.map(esc).join(', ') + '. <button class="btn small" id="mix-retry">Retry drain check</button></p>';
    }
    box.innerHTML = html;
    var rb = $('mix-retry');
    if (rb) rb.addEventListener('click', retryDrains);
  }

  function renderElements() {
    var order = [];
    state.slots.forEach(function (s) {
      if (s.mod && (!state.item || !state.family || MX.modFitsItem(s.mod, state.item, state.family))) {
        order.push({ name: s.mod.name, element: MX.elementOfMod(s.mod) });
      }
    });
    if (state.extra && state.extra.mod) order.push({ name: state.extra.mod.name, element: MX.elementOfMod(state.extra.mod) });
    var groups = MX.combineElements(order);
    $('mix-elements').innerHTML = '<h3>Elements</h3>' + (groups.length ? groups.map(function (g) {
      return '<p><b>' + esc(g.element) + '</b> <span class="muted small">— from ' + g.mods.map(esc).join(' + ') + '</span></p>';
    }).join('') : '<p class="muted">No elemental mods slotted yet. Elemental mods combine in slot order: the first two different elements make a combined element.</p>');
  }

  /* ---------- slots ---------- */
  function drainBadge(mod) {
    if (!mod) return '';
    var d = state.drains[norm(mod.name)];
    if (d == null && state.drainLoading[norm(mod.name)]) return ' <span class="badge type">drain…</span>';
    if (d == null) return ' <span class="badge type">drain ?</span>';
    return ' <span class="badge type">' + d + ' drain</span>';
  }

  function slotCard(label, holder, isExtra) {
    var mod = holder.mod;
    /* The polarity button is a symbol + name now, never a bare text
       label — and it opens a picker listing all 8 polarities, so
       nobody has to tap 7 times to cycle. */
    var html = '<div class="mix-slot"><div class="mix-slot-head"><b>' + label + '</b> ' +
      '<button class="btn small mix-pol" data-polbtn="1" aria-label="Change polarity for ' + esc(label) + '">' +
      MX.polBadge(holder.pol) + '</button></div>' +
      '<div class="mix-pol-pop" hidden></div>';
    if (mod) {
      html += '<p><b>' + esc(mod.name) + '</b>' +
        (mod.polarity ? ' ' + MX.polBadge(mod.polarity) : '') +
        (mod.compat ? ' <span class="badge type">' + esc(mod.compat) + '</span>' : '') +
        drainBadge(mod) + '<br><span class="muted small">' + esc((mod.effect || '').slice(0, 110)) + '</span></p>';
      /* v2.24.50: the slot still shows the mod the user picked, with a
         plain-words note that it can't be equipped on this item — the
         numbers below ignore it, but the choice stays visible so it
         can be removed. */
      var wontFit = state.item && state.family ? MX.wontFitNote(mod, state.item, state.family) : null;
      if (wontFit) html += '<p class="mix-warn">' + esc(wontFit) + '</p>';
    } else html += '<p class="muted">Empty slot</p>';
    html += '<div class="mix-row"><button class="btn small mix-pick">Add / change</button>' +
      (mod ? '<button class="btn small mix-rm">Remove</button>' : '') + '</div></div>';
    var div = document.createElement('div');
    div.innerHTML = html;
    var pop = div.querySelector('.mix-pol-pop');
    function closePop() { pop.hidden = true; pop.innerHTML = ''; }
    div.querySelector('[data-polbtn]').addEventListener('click', function () {
      if (!pop.hidden) { closePop(); return; }
      /* close any other open polarity picker first */
      Array.prototype.forEach.call(document.querySelectorAll('.mix-pol-pop'), function (p) { p.hidden = true; p.innerHTML = ''; });
      pop.innerHTML = MX.POLARITIES.map(function (p) {
        return '<button type="button" class="mix-pol-opt' + (p === holder.pol ? ' mix-pol-opt-sel' : '') +
          '" data-pol="' + p + '">' + MX.polBadge(p) + '</button>';
      }).join('') +
        '<button type="button" class="mix-pol-opt mix-pol-cycle" data-cycle="1">Cycle to next (' +
        esc(MX.polLabel(MX.nextPolarity(holder.pol))) + ')</button>' +
        '<p class="muted small mix-pol-note">Matching halves drain (rounded up) · mismatched adds 25% · aura/stance mismatch gives 80% of the bonus, rounded down.</p>';
      pop.hidden = false;
      Array.prototype.forEach.call(pop.querySelectorAll('[data-pol]'), function (b) {
        b.addEventListener('click', function () {
          holder.pol = b.getAttribute('data-pol');
          closePop(); renderSlots(); renderCapacity();
        });
      });
      var cy = pop.querySelector('[data-cycle]');
      if (cy) cy.addEventListener('click', function () {
        holder.pol = MX.nextPolarity(holder.pol);
        closePop(); renderSlots(); renderCapacity();
      });
    });
    div.querySelector('.mix-pick').addEventListener('click', function () { openPicker(holder, isExtra); });
    var rm = div.querySelector('.mix-rm');
    if (rm) rm.addEventListener('click', function () { holder.mod = null; state.pickerTarget = null; renderAll(); });
    return div.firstChild;
  }

  function renderSlots() {
    var grid = $('mix-slots');
    grid.innerHTML = '';
    if (state.extra) grid.appendChild(slotCard(state.extra.kind === 'aura' ? 'Aura' : 'Stance', state.extra, true));
    state.slots.forEach(function (s, i) { grid.appendChild(slotCard('Slot ' + (i + 1), s, false)); });
  }

  function renderBuilderHead() {
    var head = $('mix-builder-head');
    if (!state.item) {
      head.innerHTML = '<p class="muted">Pick an item above to start mixing.</p>';
      return;
    }
    head.innerHTML = '<h2>' + esc(state.item.name) + ' <span class="badge type">' + esc(familyChip(state.item)) + '</span></h2>' +
      '<p class="muted small">Base stats (before mods): ' + esc(baseStatsLine(state.item)) + '</p>' +
      '<label class="mix-potato-label"><input type="checkbox" id="mix-potato"' + (state.potato ? ' checked' : '') + '> ' +
      'Orokin Reactor / Catalyst installed (+30 capacity, max-rank item)</label>' +
      '<button class="btn small" id="mix-clear">Clear build</button> ' +
      '<button class="btn small" id="mix-copy">Copy build</button> <span id="mix-copied" class="muted small"></span>';
    $('mix-potato').addEventListener('change', function (e) { state.potato = e.target.checked; renderCapacity(); });
    $('mix-clear').addEventListener('click', function () {
      state.slots.forEach(function (s) { s.mod = null; s.pol = 'none'; });
      if (state.extra) { state.extra.mod = null; state.extra.pol = 'none'; }
      state.pickerTarget = null; renderAll();
    });
    $('mix-copy').addEventListener('click', function () {
      var text = MX.copyText(state.item, state.slots, state.extra, capNow());
      var done = function () { $('mix-copied').textContent = 'Copied — paste it anywhere as your second screen.'; };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
      else { fallbackCopy(text); done(); }
    });
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      document.execCommand('copy'); document.body.removeChild(ta);
    } catch (e) {}
  }

  /* ---------- mod picker ---------- */
  function pickerPool() {
    var fam = state.family;
    if (!fam) return [];
    if (state.pickerTarget === 'extra') {
      return allMods.filter(function (m) { return fam.aura ? MX.auraFits(m) : MX.stanceFits(m); });
    }
    /* v2.24.51 "Show all mods": the type gate is lifted entirely —
       the pool is every non-Riven mod record in the Vault (1,723),
       whatever its type. For frames this used to change nothing on
       weapons in v2.24.50 (the pool was family-only either way); now
       a weapon picker with Show-all ON offers Warframe, Companion
       and every other type too. What FITS is unchanged — a slotted
       wrong-type mod still adds nothing to the numbers. */
    if (state.pickerAll) {
      return allMods.filter(function (m) { return MX.modFitsPicker(m, state.item, fam, { all: true }); });
    }
    return allMods.filter(function (m) { return MX.modFitsPicker(m, state.item, fam); });
  }

  function openPicker(holder, isExtra) {
    state.pickerTarget = isExtra ? 'extra' : holder;
    state.pickerQuery = ''; state.pickerCompat = 'any'; state.pickerElemental = false; state.pickerAll = false;
    pickerShown = MX.PICKER_PAGE;
    renderPicker();
    $('mix-picker').scrollIntoView();
  }

  /* The picker shell (search box, compat filter, close button) is
     built ONCE per open; typing only re-renders the result LIST, so
     the input keeps focus and the caret never jumps. Input is
     debounced 150ms — the old code rebuilt all 120 rows and
     re-focused the input on every keystroke. */
  var pickerShellFor = null, pickerDebounce = null;
  /* How many unfiltered rows the list shows (v2.24.49 paging). Reset on
     every fresh open / new search / filter change; the Elemental filter
     ignores it and shows every match. */
  var pickerShown = MX.PICKER_PAGE;
  function renderPicker() {
    var box = $('mix-picker');
    if (!state.pickerTarget) { box.innerHTML = ''; pickerShellFor = null; return; }
    if (pickerShellFor === state.pickerTarget && $('mix-pq')) { renderPickerList(); return; }
    pickerShellFor = state.pickerTarget;
    var pool = pickerPool();
    var compats = [];
    pool.forEach(function (m) { if (m.compat && compats.indexOf(m.compat) === -1) compats.push(m.compat); });
    compats.sort();
    var compatSel = state.family.kind === 'warframe' && state.pickerTarget !== 'extra' ? '' :
      '<label class="muted small">Compat: <select id="mix-compat"><option value="any">Any compat</option>' +
      compats.map(function (c) { return '<option value="' + esc(c) + '"' + (state.pickerCompat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('') +
      '</select></label> ';
    /* v2.24.50 "Show all mods": regular-slot picker only. The aura /
       stance pool is already complete — every aura / stance is
       offered — so the toggle would be a no-op there; hidden when
       pickerTarget is 'extra', the same conditional-shell pattern the
       compat select already uses. */
    var allBtn = state.pickerTarget === 'extra' ? '' :
      '<button class="btn small' + (state.pickerAll ? ' mix-mode-on' : '') + '" id="mix-all" type="button" aria-pressed="' + (state.pickerAll ? 'true' : 'false') + '">Show all mods</button> ';
    box.innerHTML = '<h3>Pick a mod</h3>' +
      '<div class="field"><input id="mix-pq" type="search" placeholder="Search ' + pool.length + ' mods…" value="' + esc(state.pickerQuery) + '" autocomplete="off"></div>' +
      '<div class="mix-row mix-picker-bar">' + compatSel + allBtn +
      '<button class="btn small' + (state.pickerElemental ? ' mix-mode-on' : '') + '" id="mix-elem" type="button" aria-pressed="' + (state.pickerElemental ? 'true' : 'false') + '">Elemental only</button> ' +
      '<button class="btn small" id="mix-pclose">Close picker</button></div>' +
      '<p id="mix-pick-msg" class="mix-warn" hidden></p>' +
      '<div id="mix-plist" class="item-list mix-plist"></div>';
    $('mix-pq').addEventListener('input', function (e) {
      state.pickerQuery = e.target.value;
      pickerShown = MX.PICKER_PAGE;
      if (pickerDebounce) clearTimeout(pickerDebounce);
      pickerDebounce = setTimeout(renderPickerList, 150);
    });
    var cs = $('mix-compat');
    if (cs) cs.addEventListener('change', function (e) { state.pickerCompat = e.target.value; pickerShown = MX.PICKER_PAGE; renderPickerList(); });
    $('mix-elem').addEventListener('click', function () {
      /* Toggling only re-renders the result list — the shell (and the
         search input) is untouched, so focus and caret stay put. */
      state.pickerElemental = !state.pickerElemental;
      pickerShown = MX.PICKER_PAGE;
      renderPickerList();
    });
    var ab = $('mix-all');
    if (ab) ab.addEventListener('click', function () {
      /* Same pattern as the Elemental toggle: only the result list
         re-renders, so the keyboard stays up and the caret never
         jumps. */
      state.pickerAll = !state.pickerAll;
      pickerShown = MX.PICKER_PAGE;
      renderPickerList();
    });
    $('mix-pclose').addEventListener('click', function () { state.pickerTarget = null; renderPicker(); });
    renderPickerList();
    var pq = $('mix-pq');
    if (pq) pq.focus();
  }

  function renderPickerList() {
    var box = $('mix-picker');
    var listEl = $('mix-plist');
    if (!state.pickerTarget || !listEl) return;
    var pool = pickerPool();
    /* v2.24.51: the compat select's options track the pool actually
       shown — with Show-all ON the all-mods pool has 239 compats, with
       it OFF just the compatible ones. Only the OPTIONS are rebuilt,
       never the select element and never the search input, so focus
       and caret stay put. A selection that no longer exists in the
       pool resets to "Any compat". */
    var cs2 = $('mix-compat');
    if (cs2) {
      var pcompats = [];
      pool.forEach(function (m) { if (m.compat && pcompats.indexOf(m.compat) === -1) pcompats.push(m.compat); });
      pcompats.sort();
      if (state.pickerCompat !== 'any' && pcompats.indexOf(state.pickerCompat) === -1) state.pickerCompat = 'any';
      cs2.innerHTML = '<option value="any">Any compat</option>' +
        pcompats.map(function (c) { return '<option value="' + esc(c) + '"' + (state.pickerCompat === c ? ' selected' : '') + '>' + esc(c) + '</option>'; }).join('');
    }
    var q = norm(state.pickerQuery);
    var filtered = pool.filter(function (m) {
      return MX.pickerFilter(m, { q: q, compat: state.pickerCompat, elemental: state.pickerElemental });
    });
    /* Keep the toggles' pressed look in step even when the shell was
       built on an earlier open (the shell is built once per target). */
    var eb = $('mix-elem');
    if (eb) {
      eb.classList.toggle('mix-mode-on', state.pickerElemental);
      eb.setAttribute('aria-pressed', state.pickerElemental ? 'true' : 'false');
    }
    var ab2 = $('mix-all');
    if (ab2) {
      ab2.classList.toggle('mix-mode-on', state.pickerAll);
      ab2.setAttribute('aria-pressed', state.pickerAll ? 'true' : 'false');
    }
    /* v2.24.50: the "Search N mods…" placeholder counts the pool
       actually shown (compatible pool vs all-mods pool). Changing the
       placeholder attribute does not move focus or the caret. */
    var pq = $('mix-pq');
    if (pq) pq.setAttribute('placeholder', 'Search ' + pool.length + ' mods…');
    var cap = MX.pickerLimit(filtered.length, state.pickerElemental, pickerShown);
    var list = filtered.slice(0, cap.limit);
    listEl.innerHTML = list.map(function (m) {
      var ob = MX.otherFrameBadge(m, state.item, state.family);
      /* v2.24.51: in the all-mods list every row is badged with its
         type ("Primary Mod", "Companion Mod", …) so a mod offered for
         the wrong item type is recognisable at a glance. In the
         compatible list every row has the same type, so no badge is
         needed there. */
      var tb = state.pickerAll && m.type ? ' <span class="badge type">' + esc(m.type) + '</span>' : '';
      return '<a href="#" class="list-item" data-mod="' + esc(m.name) + '"><div><h3>' + esc(m.name) +
        (m.polarity ? ' ' + MX.polBadge(m.polarity) : '') +
        (m.compat ? ' <span class="badge type">' + esc(m.compat) + '</span>' : '') +
        (ob ? ' <span class="badge type">' + esc(ob) + '</span>' : '') + tb + '</h3>' +
        '<p class="muted small">' + esc((m.effect || '').slice(0, 130)) + '</p></div></a>';
    }).join('') || '<p class="muted">Nothing matches.</p>';
    if (cap.more > 0) {
      listEl.innerHTML += '<p class="muted small">Showing ' + list.length + ' of ' + filtered.length +
        ' — <button class="btn small" id="mix-show-more" type="button">Show more (' + cap.more + ' more)</button></p>';
    } else if (filtered.length > MX.PICKER_PAGE) {
      listEl.innerHTML += '<p class="muted small">Showing all ' + filtered.length + '.</p>';
    }
    var sm = $('mix-show-more');
    if (sm) sm.addEventListener('click', function () { pickerShown += MX.PICKER_PAGE; renderPickerList(); });
    Array.prototype.forEach.call(box.querySelectorAll('[data-mod]'), function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        var m = allMods.filter(function (x) { return x.name === a.getAttribute('data-mod'); })[0];
        if (!m) return;
        /* Duplicate-mod guard: the same mod cannot be slotted twice
           in one build (in-game rule). Plain message, no silent swap. */
        var holders = [];
        if (state.extra) holders.push({ mod: state.extra.mod, label: state.extra.kind === 'aura' ? 'Aura' : 'Stance' });
        state.slots.forEach(function (s, i) { holders.push({ mod: s.mod, label: 'Slot ' + (i + 1) }); });
        var dup = MX.duplicateOf(m, holders);
        if (dup) {
          var msg = $('mix-pick-msg');
          if (msg) {
            msg.hidden = false;
            msg.textContent = m.name + ' is already slotted (' + dup + ') — the game only lets you equip each mod once in a build.';
          }
          return;
        }
        var holder = state.pickerTarget === 'extra' ? state.extra : state.pickerTarget;
        holder.mod = m;
        ensureDrain(m);
        state.pickerTarget = null;
        renderAll();
      });
    });
  }

  /* ---------- damage (v2.24.48) ----------
     Wires the Mod Builder engine (window.TVModBuilder): mods are
     passed by NAME through resolveMod/CURATED, never from the picked
     entry's effect text. Only the 8 regular slots go to the engine —
     aura/stance mods add capacity, not damage. Gauge reuses the
     v2.24.47 builder pattern (r=80, ~600ms ease-out, straight jump
     under prefers-reduced-motion / tv-no-anim). */
  var mixGaugeShown = 0, mixReducedMotion = false;
  try {
    mixReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      document.body.classList.contains('tv-no-anim');
  } catch (e) {}
  function fmt(n, d) {
    if (n == null || !isFinite(n)) return '—';
    return Number(n).toLocaleString(undefined, { maximumFractionDigits: (d == null ? 0 : d) });
  }
  function setMixGauge(value, max, label, sub) {
    var arc = $('mix-gauge-arc'), num = $('mix-gauge-num');
    if (!arc || !num) return;
    var B = window.TVModBuilder;
    $('mix-gauge-lbl').textContent = label;
    $('mix-gauge-sub').textContent = sub || '';
    function draw(v) {
      var g = B.gaugeOffset(v, max);
      arc.style.strokeDasharray = g.circ;
      arc.style.strokeDashoffset = g.offset;
      num.textContent = fmt(Math.round(v));
    }
    if (mixReducedMotion) { mixGaugeShown = value; draw(value); return; }
    var from = mixGaugeShown, to = value, start = null;
    mixGaugeShown = value;
    function step(ts) {
      if (start == null) start = ts;
      var t = Math.min(1, (ts - start) / 600);
      var e = 1 - Math.pow(1 - t, 3);
      draw(from + (to - from) * e);
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  function slotMods() {
    return state.slots.map(function (s) { return s.mod; }).filter(Boolean);
  }
  function renderSets() {
    var box = $('mix-sets');
    if (!box) return;
    if (!state.item) { box.innerHTML = ''; return; }
    /* v2.24.51: set bonuses count only mods that can actually be
       equipped here — a wrong-type set mod slotted through "Show all
       mods" (e.g. Hunter Munitions, a Primary mod, on a frame) must
       not inflate the displayed set bonus. The aura/stance slot
       still counts: its mod fits its own slot by construction. */
    var names = fittingSlotMods().map(function (m) { return m.name; });
    if (state.extra && state.extra.mod) names.push(state.extra.mod.name);
    var summary = MX.setSummary(names);
    if (!summary.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<h3>Set bonuses</h3>' + summary.map(function (s) {
      if (s.documented) {
        return '<p><b>' + esc(s.set) + ' ×' + s.count + '</b> — ' + esc(s.bonus) + '</p>';
      }
      return '<p><b>' + esc(s.set) + ' ×' + s.count + '</b> — <span class="muted">set bonus not shown for this set: the Vault has no verified per-level bonus recorded for it, so none is guessed.</span></p>';
    }).join('') +
      '<p class="muted small">Set bonuses grow with the number of mods from the set you have equipped — the bonus above is for the count you have now. Bonuses are from the wiki Set Mods page; the engine itself does not model them in damage.</p>';
  }
  function renderDamage() {
    var box = $('mix-damage');
    if (!box) return;
    if (!state.item) { box.innerHTML = ''; var lim0 = $('mix-limits'); if (lim0) lim0.innerHTML = ''; return; }
    var B = window.TVModBuilder;
    if (!B) {
      box.innerHTML = '<h3>Damage</h3><p class="muted">Damage engine not loaded — reload the page.</p>';
      return;
    }
    var mods = fittingSlotMods();
    var isFrame = state.family && state.family.kind === 'warframe';
    if (isFrame) {
      var fres = MX.buildDamage(state.item, mods, allMods, B);
      /* v2.24.50: a slotted mod that can't be equipped is not in the
         numbers above — it is listed here, in "What this build does
         not count", reusing the engine's uncounted[] handling. */
      if (fres) fres.uncounted = (fres.uncounted || []).concat(wontFitEntries());
      var base = B.computeFrame(state.item, []);
      var max = Math.max(base.effectiveHealth * 2, 1);
      var label = 'effective health';
      box.innerHTML = '<h3>Damage &amp; stats</h3>' +
        '<div class="mix-dmg-toggle"><span class="muted small">Warframes have no damage gauge — ability damage is never computed (the Vault stores ability descriptions only, no base damage numbers).</span></div>' +
        '<div class="mix-gauge-wrap">' +
        '<svg class="mb-gauge" viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="Effective health gauge">' +
        '<circle class="mb-gauge-track" cx="100" cy="100" r="80"></circle>' +
        '<circle class="mb-gauge-arc" id="mix-gauge-arc" cx="100" cy="100" r="80"></circle>' +
        '<text class="mb-gauge-num" id="mix-gauge-num" x="100" y="96" text-anchor="middle">0</text>' +
        '<text class="mb-gauge-lbl" id="mix-gauge-lbl" x="100" y="120" text-anchor="middle">effective health</text>' +
        '<text class="mb-gauge-sub" id="mix-gauge-sub" x="100" y="140" text-anchor="middle"></text></svg>' +
        '<div class="mb-gauge-stats">' +
        '<div class="stat-row"><span class="muted">Ability Strength</span><b>' + fmt(fres.strength) + '%</b></div>' +
        '<div class="stat-row"><span class="muted">Ability Duration</span><b>' + fmt(fres.duration) + '%</b></div>' +
        '<div class="stat-row"><span class="muted">Ability Range</span><b>' + fmt(fres.range) + '%</b></div>' +
        '<div class="stat-row"><span class="muted">Ability Efficiency</span><b>' + fmt(fres.efficiency) + '%' + (fres.efficiencyCapped ? ' (capped at 175% in game)' : '') + '</b></div>' +
        '<div class="stat-row"><span class="muted">Health / Armor</span><b>' + fmt(fres.health) + ' / ' + fmt(fres.armor) + '</b></div>' +
        '<div class="stat-row"><span class="muted">Shields / Energy</span><b>' + fmt(fres.shields) + ' / ' + fmt(fres.energy) + '</b></div>' +
        '<div class="stat-row"><span class="muted">Effective health</span><b>' + fmt(Math.round(fres.effectiveHealth)) + '</b></div>' +
        '</div></div>' +
        '<p class="muted small">Abilities: ' + fres.abilities.map(function (a) { return esc(a.name) + ' — damage not available'; }).join(' · ') + '</p>';
      setMixGauge(fres.effectiveHealth, max, label, 'gauge scaled to 2× unmodded effective health (' + fmt(Math.round(base.effectiveHealth)) + ')');
      renderLimits(fres);
      return;
    }
    /* weapon */
    var wres = MX.buildDamage(state.item, mods, allMods, B);
    if (!wres) {
      box.innerHTML = '<h3>Damage</h3><p class="muted">Damage not available for this weapon — the Vault has no base damage recorded for it (Zaw strike parts).</p>';
      var limZ = $('mix-limits');
      if (limZ) {
        /* v2.24.50: even with no damage numbers, a slotted mod that
           can't be equipped is still named in the limits list. */
        var zf = wontFitEntries();
        if (zf.length) renderLimits({ uncounted: zf });
        else limZ.innerHTML = '';
      }
      return;
    }
    var nm = B.effectiveDamage(wres.avgPerShot, 'normal');
    var sp = B.effectiveDamage(wres.avgPerShot, 'steelpath');
    var cur = state.dmgMode === 'steelpath' ? sp : nm;
    var maxW = Math.max(nm.effective, 1);
    box.innerHTML = '<h3>Damage</h3>' +
      '<div class="mix-dmg-toggle" role="group" aria-label="Enemy mode">' +
      '<button type="button" class="btn small' + (state.dmgMode === 'normal' ? ' mix-mode-on' : '') + '" data-mode="normal">Normal (level 30)</button> ' +
      '<button type="button" class="btn small' + (state.dmgMode === 'steelpath' ? ' mix-mode-on' : '') + '" data-mode="steelpath">Steel Path (level 130)</button>' +
      '<span class="muted small"> vs Grineer Heavy Gunner</span></div>' +
      '<div class="mix-gauge-wrap">' +
      '<svg class="mb-gauge" viewBox="0 0 200 200" width="200" height="200" role="img" aria-label="Damage gauge">' +
      '<circle class="mb-gauge-track" cx="100" cy="100" r="80"></circle>' +
      '<circle class="mb-gauge-arc" id="mix-gauge-arc" cx="100" cy="100" r="80"></circle>' +
      '<text class="mb-gauge-num" id="mix-gauge-num" x="100" y="96" text-anchor="middle">0</text>' +
      '<text class="mb-gauge-lbl" id="mix-gauge-lbl" x="100" y="120" text-anchor="middle">effective damage</text>' +
      '<text class="mb-gauge-sub" id="mix-gauge-sub" x="100" y="140" text-anchor="middle"></text></svg>' +
      '<div class="mb-gauge-stats">' +
      '<div class="stat-row"><span class="muted">Damage per shot (raw)</span><b>' + fmt(wres.avgPerShot, 2) + '</b></div>' +
      '<div class="stat-row"><span class="muted">Damage per second</span><b>' + fmt(Math.round(wres.dps)) + '</b></div>' +
      (wres.sustainedDps != null ? '<div class="stat-row"><span class="muted">Sustained DPS (with reload)</span><b>' + fmt(Math.round(wres.sustainedDps)) + '</b></div>' : '') +
      '<div class="stat-row"><span class="muted">Crit chance</span><b>' + fmt(wres.critChance, 1) + '% (' + wres.critTier.name + ')</b></div>' +
      '<div class="stat-row"><span class="muted">Crit multiplier</span><b>×' + fmt(wres.critMultiplier, 2) + '</b></div>' +
      '<div class="stat-row"><span class="muted">Status chance</span><b>' + fmt(wres.statusChance, 1) + '% per ' + (wres.isMelee ? 'hit' : 'pellet') + '</b></div>' +
      '<div class="stat-row"><span class="muted">Fire rate</span><b>' + fmt(wres.fireRate, 2) + '/s</b></div>' +
      (wres.isMelee ? '' : '<div class="stat-row"><span class="muted">Multishot</span><b>×' + fmt(wres.pellets, 2) + ' pellets</b></div>') +
      '<div class="stat-row"><span class="muted">Faction multiplier</span><b>×' + fmt(wres.factionMultiplier, 2) + (wres.factionApplied ? ' vs ' + wres.factionApplied : ' (no Bane mod)') + '</b></div>' +
      '<div class="stat-row"><span class="muted">Shots to kill (' + (state.dmgMode === 'steelpath' ? 'Steel Path' : 'normal') + ')</span><b>' + (cur.shotsToKill != null ? fmt(cur.shotsToKill) : '—') + '</b></div>' +
      '</div></div>' +
      '<p class="muted small">The gauge is scaled to this build\'s normal-mode damage, so the Steel Path number always reads lower — armor and health do that, not your build.' +
      (wres.elementalApprox ? ' Elemental damage is approximate: the Vault stores total damage, not the split between damage types.' : '') + '</p>';
    Array.prototype.forEach.call(box.querySelectorAll('[data-mode]'), function (b) {
      b.addEventListener('click', function () { state.dmgMode = b.getAttribute('data-mode'); renderDamage(); });
    });
    setMixGauge(cur.effective, maxW,
      state.dmgMode === 'steelpath' ? 'effective damage · Steel Path' : 'effective damage · normal',
      'vs ' + cur.enemy + ' · level ' + cur.level);
    /* v2.24.50: a slotted mod that can't be equipped is not in the
       numbers above — listed in "What this build does not count". */
    wres.uncounted = (wres.uncounted || []).concat(wontFitEntries());
    renderLimits(wres);
  }
  /* Live honest-limits block: exactly what THIS build does not count,
     from the engine's uncounted[] list — not a static disclaimer. */
  function renderLimits(res) {
    var lim = $('mix-limits');
    if (!lim) return;
    if (!res) { lim.innerHTML = ''; return; }
    var items = (res.uncounted || []).map(function (u) {
      return '<li><b>' + esc(u.mod) + '</b> — ' + esc(u.reason) + '</li>';
    });
    var extra = [];
    if (res.elementalApprox) extra.push('<li><b>Elemental damage</b> — approximate: the Vault stores total damage only, not the Impact/Slash/Puncture/element split.</li>');
    if (res.abilities) extra.push('<li><b>Ability damage</b> — never computed: the Vault stores ability descriptions only, no base damage numbers.</li>');
    extra.push('<li><b>Set bonuses</b> — not modelled in these numbers; see the Set bonuses section above for what your slotted sets give.</li>');
    extra.push('<li><b>Riven mods</b> — left out: their stats are rolled per weapon, so they can\'t be planned from a list.</li>');
    lim.innerHTML = '<h3>What this build does not count</h3>' +
      ((items.length || extra.length)
        ? '<ul class="mix-limits-list">' + items.join('') + extra.join('') + '</ul>'
        : '<p class="muted">Every slotted mod is counted in the numbers above.</p>');
  }

  function renderAll() {
    renderBuilderHead(); renderSlots(); renderCapacity(); renderElements(); renderSets(); renderDamage(); renderPicker(); renderItems();
  }

  /* ---------- boot ---------- */
  document.addEventListener('DOMContentLoaded', function () {
    if (!$('mix-items')) return;
    var famBtns = document.querySelectorAll('[data-mixfam]');
    famBtns.forEach(function (b) {
      b.addEventListener('click', function () { itemFam = b.getAttribute('data-mixfam'); renderItems(); });
    });
    $('mix-q').addEventListener('input', function (e) { itemQuery = e.target.value; renderItems(); });
    Promise.all([
      window.TV.getJSONParts('data/site/mods', 9),
      window.TV.getJSONParts('data/site/warframes', 2),
      window.TV.getJSONParts('data/site/weapons', 3)
    ]).then(function (parts) {
      allMods = parts[0];
      var frames = parts[1].map(function (w) { w.kind = 'warframe'; return w; });
      var weapons = parts[2].map(function (w) { w.kind = 'weapon'; return w; });
      allItems = frames.concat(weapons).sort(function (a, b) { return a.name < b.name ? -1 : 1; });
      renderItems();
      var params = {};
      location.search.replace(/[?&]+([^=&]+)=([^&]*)/gi, function (m, k, v) { params[decodeURIComponent(k)] = decodeURIComponent(v); });
      if (params.item) {
        var it = allItems.filter(function (x) { return norm(x.name) === norm(params.item); })[0];
        if (it) selectItem(it);
      }
    }).catch(function () {
      $('mix-items').innerHTML = '<p class="muted">Could not load the Vault data. Check your connection and reload.</p>';
    });
  });
})();

/* The Foundry — Mod Builder engine (v2.24.47).
 *
 * Computes real damage from the Vault's own data: warframes (123),
 * weapons (648, 611 with base damage — 37 Zaw strike parts have
 * totalDamage 0 and are not complete weapons), mods (1,737).
 *
 * FORMULAS — all from the WARFRAME Wiki (warframe.fandom.com), checked
 * Dec 9, 2026. See the v2.24.47 build log for the full write-up.
 *
 * WEAPON (per shot, average):
 *   moddedBase = totalDamage x (1 + base-damage mods)
 *   elemental  = moddedBase x (1 + sum of elemental/IPS mod %)
 *     NOTE: the Vault stores only TOTAL damage per weapon, not the
 *     Impact/Slash/Puncture/element split, so elemental and IPS mods
 *     are counted as adding their % of the modded base damage. That is
 *     the honest approximation the data allows; it is labelled on the
 *     build as "elemental (approx.)".
 *   critChance = baseCC x (1 + crit-chance mods)   [%]
 *   critMult   = baseCD x (1 + crit-damage mods)   [x]
 *   avgCrit    = 1 + critChance/100 x (critMult - 1)
 *     (crit tiers: yellow <100%, orange 100-199%, red 200%+; the
 *     average is a straight line — tiers change the colour, not the
 *     average.)
 *   pellets    = baseMultishot x (1 + multishot mods)
 *     (the Vault's multishot IS the pellet count: Hek 7, Boar Prime 8)
 *   fireRate   = base x (1 + fire-rate / attack-speed mods)
 *   status     = min(100, base x (1 + status mods))  [% per pellet]
 *   faction    = x1.55 Primed Bane / x1.3 Bane (or +N% Damage to X)
 *   avgPerShot = elemental x avgCrit x pellets x faction
 *   dps        = avgPerShot x fireRate
 *   sustained  = avgPerShot x mag / (mag/fireRate + reload)
 *     (reload time shrinks with +Reload Speed; magazine grows with
 *     +Magazine Capacity; melee has no reload — dps is per swing.)
 *
 * WARFRAME (ability stats, additive on 100%):
 *   strength/duration/range/efficiency = 100% + sum of mods.
 *   Ability Efficiency is capped at 175% in game (shown capped).
 *   Health/armor/shields/energy scale the frame's own base stats.
 *   Effective health = health x (1 + armor/300) — the Tenno armor
 *   formula (wiki: Armor).
 *   ABILITY DAMAGE: the Vault stores ability descriptions only — NO
 *   base damage numbers — so ability damage is NEVER computed here.
 *   The builder shows the stat totals and labels every ability's
 *   damage "not available".
 *
 * ENEMY (Steel Path vs normal) — reference enemy, stated on the build:
 *   Grineer Heavy Gunner, Codex base armor 500, base health 700,
 *   base level 8.
 *   Normal mode: level 30. Steel Path: level 130 (+100 levels) and
 *   health/shields x2.5. Since Update 36 Steel Path does NOT multiply
 *   armor; armor still scales with level and is capped at 2,700.
 *   Armor scaling (wiki: Enemy Level Scaling):
 *     d = level - baseLevel
 *     f1 = 1 + 0.005 x d^1.75            (d < 70)
 *     f2 = 1 + 0.4 x d^0.75              (d > 80)
 *     70-80: smoothstep blend of f1/f2
 *     armor = min(2700, 500 x multiplier)
 *   Enemy damage reduction (wiki: Armor, post-Update 36):
 *     DR = 90% x sqrt(armor / 2700)
 *   Health scaling, Grineer (wiki: Enemy Level Scaling):
 *     f1 = 1 + 0.015 x d^2.12           (d < 70)
 *     f2 = 1 + (24 x sqrt(5)/5) x d^0.72 (d > 80)
 *     70-80: smoothstep blend; plus the base-health bump
 *     (+0% to +25% at d 15-25, to +150% at 35, to +350% at 50,
 *     to +500% at 100, flat 6x f2 above d 100).
 *     Steel Path health x2.5 on top.
 *   effective damage = avgPerShot x (1 - DR)
 *   shots to kill = ceil(health / effective damage)
 *
 * MOD PARSING — mod effects are FREE TEXT. The parser takes a number
 * only from an unambiguous "+N% <stat>" phrase. Anything conditional
 * ("on kill", "per status type", "stacks with combo", "heavy attack",
 * "while aiming"...) is NOT counted and is listed on the build as
 * uncounted, with the reason.
 * CURATED OVERRIDES — the Vault lists most mods 2-3 times with
 * different effect values and no rank field (132 duplicate names).
 * Where a verified in-game max-rank value is known, the builder
 * picks the Vault entry whose text matches it (resolveMod); the
 * number used always comes from the Vault's own data. For eight
 * frame mods the Vault's text is wrong outright (Update 34.0
 * rework) and the verified value is used instead — see CURATED.
 * Non-curated duplicates resolve to their first entry; a full
 * dedupe of the mod data is a data task for a later version.
 *
 * Works in the browser (window.TVModBuilder) and in Node
 * (module.exports) so the test suite can run it without a DOM. */
(function () {
  'use strict';

  var ELEMENTS = ['Heat', 'Cold', 'Electricity', 'Toxin', 'Blast',
    'Corrosive', 'Gas', 'Magnetic', 'Radiation', 'Viral',
    'Slash', 'Impact', 'Puncture'];
  var FACTIONS = ['Grineer', 'Corpus', 'Infested', 'Corrupted',
    'Sentient', 'Orokin'];

  /* Verified in-game max-rank values (wiki + in-game knowledge,
     Dec 9, 2026). Two jobs:
     1. SELECTOR — the Vault lists most mods 2-3 times with different
        effect values and no rank field (132 duplicate names). Where a
        value below is known, resolveMod() picks the Vault entry whose
        text matches it, so the number used always comes from the
        Vault's own data.
     2. OVERRIDE — the Vault's text is wrong for the eight frame mods
        (Update 34.0 rework): Vitality/Redirection/Steel Fiber/Flow
        read +55%/+55%/+55%/+50% in the Vault but are +100% in game;
        Intensify/Continuity/Streamline read +55%/+12%/+12% but are
        +30%; Stretch reads +82.5% but is +45%. parseMod() replaces
        those with the verified values and marks them "curated".
     (Primed Flow's Vault text, +185% Energy Max, already matches the
     game after Update 34.0, so it needs no entry here.) */
  var CURATED = {
    'vitality': { health: 100 },
    'redirection': { shields: 100 },
    'steel fiber': { armor: 100 },
    'flow': { energy: 100 },
    'intensify': { strength: 30 },
    'continuity': { duration: 30 },
    'streamline': { efficiency: 30 },
    'stretch': { range: 45 },
    /* weapon mods whose FIRST Vault entry is NOT the max-rank value */
    'serration': { damage: 165 },
    'vital sense': { critDamage: 120 },
    'point strike': { critChance: 150 },
    'hornet strike': { damage: 220 },
    'split chamber': { multishot: 90 },
    'barrel diffusion': { multishot: 120 },
    "hell's chamber": { multishot: 120 },
    'organ shatter': { critDamage: 90 },
    'infected clip': { elemental: 90 },
    'contagious spread': { elemental: 90 },
    'blunderbuss': { critChance: 90 },
    'cryo rounds': { elemental: 90 },
    'bane of grineer': { factionMult: 1.3, faction: 'grineer' }
  };

  /* Phrases that make a stat conditional — never counted. */
  var CONDITIONAL = [
    'on kill', 'on headshot', 'on dodge', 'when damaged', 'while aiming',
    'while sliding', 'while airborne', 'on reload', 'after reload',
    'per status', 'per combo', 'stacks with', 'stacking', 'stacks up',
    'heavy attack', 'initial combo', 'on slide', 'on finisher',
    'on status', 'chance to', 'whenever', 'for each', 'per enemy',
    'grants', 'restoring health'
  ];

  function norm(s) { return String(s == null ? '' : s).toLowerCase().trim(); }
  function num(v) { var n = parseFloat(v); return isNaN(n) ? 0 : n; }

  function emptyStats() {
    return {
      damage: 0, elemental: 0, critChance: 0, critDamage: 0,
      multishot: 0, fireRate: 0, statusChance: 0,
      magazine: 0, reload: 0, factionAdd: 0, factionMult: 1,
      faction: null,
      strength: 0, duration: 0, range: 0, efficiency: 0,
      health: 0, armor: 0, shields: 0, energy: 0, sprint: 0
    };
  }

  /* Parse one mod's free-text effect into numbers, exactly as the
     Vault's text states them. Returns
     { stats, uncounted: [reasons], source: 'vault' }. */
  function parseModRaw(mod) {
    var stats = emptyStats();
    var uncounted = [];
    var effect = (mod && mod.effect) || '';
    var segments = effect.split(/[|\n]/);
    var anyParsed = false;
    var skipped = [];
    segments.forEach(function (seg) {
      var s = seg.trim();
      if (!s) return;
      var low = s.toLowerCase();
      var cond = null;
      for (var i = 0; i < CONDITIONAL.length; i++) {
        if (low.indexOf(CONDITIONAL[i]) !== -1) { cond = CONDITIONAL[i]; break; }
      }
      if (cond) { skipped.push(cond); return; }
      var m, matchedAny = false;
      /* faction: "x1.55 Damage to Grineer" or "+30% Damage to Grineer" */
      m = s.match(/x\s*([\d.]+)\s+damage to (grineer|corpus|infested|corrupted|sentient|orokin)/i);
      if (m) { stats.factionMult = num(m[1]); stats.faction = m[2].toLowerCase(); anyParsed = true; matchedAny = true; }
      m = s.match(/\+([\d.]+)%\s+damage to (grineer|corpus|infested|corrupted|sentient|orokin)/i);
      if (m) { stats.factionAdd += num(m[1]); stats.faction = m[2].toLowerCase(); anyParsed = true; matchedAny = true; }
      /* base damage — "+165% Damage", "+165% Melee Damage" */
      m = s.match(/\+([\d.]+)%\s+(?:melee\s+)?damage(?!\s+to)/i);
      if (m) { stats.damage += num(m[1]); anyParsed = true; matchedAny = true; }
      /* elemental / IPS — "+90% Heat", "+120% Slash". The lookahead
         keeps "+44% Blast Range" (Primed Firestorm) from counting as
         elemental damage. */
      var elRe = new RegExp('\\+([\\d.]+)%\\s+(' + ELEMENTS.join('|') + ')(?=\\s+Damage\\b|\\s*$)', 'i');
      m = s.match(elRe);
      if (m) { stats.elemental += num(m[1]); anyParsed = true; matchedAny = true; }
      /* crit */
      m = s.match(/\+([\d.]+)%\s+critical chance/i);
      if (m) { stats.critChance += num(m[1]); anyParsed = true; matchedAny = true; }
      m = s.match(/\+([\d.]+)%\s+critical (?:damage|multiplier)/i);
      if (m) { stats.critDamage += num(m[1]); anyParsed = true; matchedAny = true; }
      /* multishot / fire rate / attack speed / status */
      m = s.match(/\+([\d.]+)%\s+multishot/i);
      if (m) { stats.multishot += num(m[1]); anyParsed = true; matchedAny = true; }
      m = s.match(/([+-][\d.]+)%\s+fire rate/i);
      if (m) { stats.fireRate += num(m[1]); anyParsed = true; matchedAny = true; }
      m = s.match(/\+([\d.]+)%\s+attack speed/i);
      if (m) { stats.fireRate += num(m[1]); anyParsed = true; matchedAny = true; }
      m = s.match(/\+([\d.]+)%\s+status chance/i);
      if (m) { stats.statusChance += num(m[1]); anyParsed = true; matchedAny = true; }
      /* magazine / reload (feed sustained DPS) */
      m = s.match(/\+([\d.]+)%\s+magazine capacity/i);
      if (m) { stats.magazine += num(m[1]); anyParsed = true; matchedAny = true; }
      m = s.match(/\+([\d.]+)%\s+reload speed/i);
      if (m) { stats.reload += num(m[1]); anyParsed = true; matchedAny = true; }
      /* ability stats — signed, e.g. "-55% Ability Efficiency" */
      var abRe = /([+-][\d.]+)%\s+ability (strength|duration|range|efficiency)/gi;
      var am;
      while ((am = abRe.exec(s)) !== null) {
        matchedAny = true;
        stats[am[2].toLowerCase()] += num(am[1]);
        anyParsed = true;
      }
      /* frame survival stats — signed where it matters */
      m = s.match(/([+-][\d.]+)%\s+health(?!\s+orb|\s+pickup)/i);
      if (m) { matchedAny = true; stats.health += num(m[1]); anyParsed = true; }
      m = s.match(/([+-][\d.]+)%\s+armor/i);
      if (m) { matchedAny = true; stats.armor += num(m[1]); anyParsed = true; }
      m = s.match(/([+-][\d.]+)%\s+shield capacity/i);
      if (m) { matchedAny = true; stats.shields += num(m[1]); anyParsed = true; }
      m = s.match(/([+-][\d.]+)%\s+energy max/i);
      if (m) { matchedAny = true; stats.energy += num(m[1]); anyParsed = true; }
      m = s.match(/([+-][\d.]+)%\s+sprint speed/i);
      if (m) { stats.sprint += num(m[1]); anyParsed = true; matchedAny = true; }
      if (!matchedAny) {
        /* segment had text but yielded no number we can use */
        skipped.push('no usable number in "' + s.slice(0, 60) + '"');
      }
    });
    if (!anyParsed) uncounted.push('no number in the effect text I can use');
    skipped.forEach(function (r) {
      if (uncounted.indexOf(r) === -1) uncounted.push(r);
    });
    /* the "no usable number" note is noise when other segments parsed */
    if (anyParsed) {
      uncounted = uncounted.filter(function (r) {
        return r.indexOf('no usable number') !== 0;
      });
    }
    /* a specific reason ("chance to", "on kill"...) beats the generic one */
    if (uncounted.length > 1) {
      uncounted = uncounted.filter(function (r) {
        return r !== 'no number in the effect text I can use';
      });
    }
    return { stats: stats, uncounted: uncounted, source: 'vault' };
  }

  /* parseMod: raw parse, then the CURATED override (applied AFTER, so
     it can never be overwritten by a wrong duplicate's text). */
  function parseMod(mod) {
    var raw = parseModRaw(mod);
    var cur = CURATED[norm(mod && mod.name)];
    if (!cur) return raw;
    for (var k in cur) raw.stats[k] = cur[k];
    raw.source = 'curated';
    return raw;
  }

  /* resolveMod: the Vault lists most mods 2-3 times with different
     effect values and no rank field. Returns the ONE entry to use for
     a name: the entry whose raw text matches the verified CURATED
     value when one is known, else the first entry. */
  function resolveMod(allMods, name) {
    var key = norm(name);
    var cands = (allMods || []).filter(function (m) { return norm(m.name) === key; });
    if (!cands.length) return null;
    if (cands.length === 1) return cands[0];
    var cur = CURATED[key];
    if (cur) {
      for (var i = 0; i < cands.length; i++) {
        var raw = parseModRaw(cands[i]).stats;
        var ok = true;
        for (var k in cur) {
          if (raw[k] !== cur[k]) { ok = false; break; }
        }
        if (ok) return cands[i];
      }
    }
    return cands[0];
  }
  /* One entry per mod name, resolved the same way. */
  function dedupeMods(allMods) {
    var seen = {};
    var out = [];
    (allMods || []).forEach(function (m) {
      var key = norm(m.name);
      if (seen[key]) return;
      seen[key] = true;
      out.push(resolveMod(allMods, m.name) || m);
    });
    return out;
  }

  /* ---------- weapon math ---------- */
  function sumStats(parsedList) {
    var tot = emptyStats();
    parsedList.forEach(function (p) {
      var s = p.stats;
      for (var k in tot) {
        if (k === 'factionMult') continue;
        if (k === 'faction') continue;
        tot[k] += (s[k] || 0);
      }
      if (s.factionMult && s.factionMult !== 1) tot.factionMult *= s.factionMult;
    });
    return tot;
  }

  function critTier(cc) {
    if (cc < 100) return { tier: 1, name: 'yellow' };
    if (cc < 200) return { tier: 2, name: 'orange' };
    return { tier: 3, name: 'red' };
  }

  /* weapon: Vault weapon record. mods: array of Vault mod records.
     opts: { faction: 'grineer' | ... } — which faction the Bane mods
     are judged against. Returns null when the weapon has no base
     damage in the Vault (Zaw parts). */
  function computeWeapon(weapon, mods, opts) {
    opts = opts || {};
    var faction = (opts.faction || 'grineer').toLowerCase();
    if (!weapon || !weapon.totalDamage) return null;
    var parsed = (mods || []).map(parseMod);
    var st = sumStats(parsed);
    var base = weapon.totalDamage;
    var moddedBase = base * (1 + st.damage / 100);
    /* elemental/IPS: % of the modded base (see header note) */
    var perShotNoCrit = moddedBase * (1 + st.elemental / 100);
    var cc = (weapon.criticalChance || 0) * (1 + st.critChance / 100);
    var cd = (weapon.criticalMultiplier || 0) * (1 + st.critDamage / 100);
    var avgCrit = 1 + (cc / 100) * (cd - 1);
    var isMelee = weapon.type === 'Melee' || weapon.type === 'Archmelee';
    var pellets = isMelee ? 1 : (weapon.multishot || 1) * (1 + st.multishot / 100);
    var fireRate = (weapon.fireRate || 0) * (1 + st.fireRate / 100);
    var status = Math.min(100, (weapon.statusChance || 0) * (1 + st.statusChance / 100));
    var factionMult = 1;
    var factionApplied = null;
    parsed.forEach(function (p) {
      var s = p.stats;
      if (s.faction && s.faction === faction) {
        if (s.factionMult && s.factionMult !== 1) { factionMult *= s.factionMult; factionApplied = s.faction; }
        if (s.factionAdd) { factionMult *= (1 + s.factionAdd / 100); factionApplied = s.faction; }
      }
    });
    var avgPerShot = perShotNoCrit * avgCrit * pellets * factionMult;
    var dps = avgPerShot * fireRate;
    var sustained = null;
    if (!isMelee && weapon.magazine && fireRate > 0) {
      var mag = weapon.magazine * (1 + st.magazine / 100);
      var reload = (weapon.reload || 0) / (1 + st.reload / 100);
      var cycle = mag / fireRate + reload;
      sustained = (avgPerShot * mag) / cycle;
    }
    var uncounted = [];
    parsed.forEach(function (p, i) {
      p.uncounted.forEach(function (r) {
        uncounted.push({ mod: (mods[i] && mods[i].name) || '?', reason: r });
      });
    });
    /* mods that parsed but contribute nothing to THIS weapon kind */
    if (isMelee && st.multishot > 0) {
      uncounted.push({ mod: 'multishot mods', reason: 'melee has no multishot — not counted' });
    }
    return {
      weapon: weapon.name, type: weapon.type, isMelee: isMelee,
      baseDamage: base, moddedBase: moddedBase,
      perShotNoCrit: perShotNoCrit,
      critChance: cc, critMultiplier: cd, critTier: critTier(cc),
      avgCrit: avgCrit, pellets: pellets, fireRate: fireRate,
      statusChance: status, faction: faction,
      factionMultiplier: factionMult, factionApplied: factionApplied,
      avgPerShot: avgPerShot, dps: dps, sustainedDps: sustained,
      elementalApprox: st.elemental > 0,
      uncounted: uncounted,
      parsed: parsed
    };
  }

  /* ---------- warframe math ---------- */
  function computeFrame(frame, mods) {
    var parsed = (mods || []).map(parseMod);
    var st = sumStats(parsed);
    var eff = 100 + st.efficiency;
    var effCapped = eff > 175;
    if (effCapped) eff = 175; /* in-game Ability Efficiency cap */
    var health = (frame.health || 0) * (1 + st.health / 100);
    var armor = (frame.armor || 0) * (1 + st.armor / 100);
    var shields = (frame.shield || 0) * (1 + st.shields / 100);
    var energy = (frame.energy || 0) * (1 + st.energy / 100);
    var sprint = (frame.sprint || 0) * (1 + st.sprint / 100);
    var effHealth = health * (1 + armor / 300);
    var uncounted = [];
    parsed.forEach(function (p, i) {
      p.uncounted.forEach(function (r) {
        uncounted.push({ mod: (mods[i] && mods[i].name) || '?', reason: r });
      });
    });
    return {
      frame: frame.name,
      strength: 100 + st.strength,
      duration: 100 + st.duration,
      range: 100 + st.range,
      efficiency: eff, efficiencyCapped: effCapped,
      health: health, armor: armor, shields: shields,
      energy: energy, sprint: sprint,
      effectiveHealth: effHealth,
      /* Ability damage is NEVER computed: the Vault stores ability
         descriptions only, no base damage numbers. */
      abilities: (frame.abilities || []).map(function (a) {
        return { name: a.name, description: a.description, damage: null };
      }),
      uncounted: uncounted,
      parsed: parsed
    };
  }

  /* ---------- enemy model ---------- */
  var REFERENCE_ENEMY = {
    name: 'Grineer Heavy Gunner',
    baseArmor: 500, baseHealth: 700, baseLevel: 8
  };
  var NORMAL_LEVEL = 30;
  var STEEL_PATH_LEVEL = 130; /* +100 levels */

  function smoothstep(t) {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return 3 * t * t - 2 * t * t * t;
  }
  function armorMultiplier(d) {
    var f1 = 1 + 0.005 * Math.pow(d, 1.75);
    var f2 = 1 + 0.4 * Math.pow(d, 0.75);
    if (d < 70) return f1;
    if (d > 80) return f2;
    var s = smoothstep((d - 70) / 10);
    return f1 * (1 - s) + f2 * s;
  }
  function armorAt(level) {
    var d = Math.max(0, level - REFERENCE_ENEMY.baseLevel);
    return Math.min(2700, REFERENCE_ENEMY.baseArmor * armorMultiplier(d));
  }
  function drFromArmor(armor) {
    return 0.9 * Math.sqrt(armor / 2700);
  }
  function healthMultiplier(d) {
    var f1 = 1 + 0.015 * Math.pow(d, 2.12);
    var f2 = 1 + (24 * Math.sqrt(5) / 5) * Math.pow(d, 0.72);
    var base;
    if (d <= 15) base = 1;
    else if (d <= 25) base = 1 + 0.025 * (d - 15);
    else if (d <= 35) base = 1.25 + 0.125 * (d - 25);
    else if (d <= 50) base = 2.5 + (2 / 15) * (d - 35);
    else if (d <= 100) base = 4.5 + 0.03 * (d - 50);
    else base = 6;
    if (d < 70) return base * f1;
    if (d > 80) return base * f2;
    var s = smoothstep((d - 70) / 10);
    return base * (f1 * (1 - s) + f2 * s);
  }
  function healthAt(level, steelPath) {
    var d = Math.max(0, level - REFERENCE_ENEMY.baseLevel);
    var h = REFERENCE_ENEMY.baseHealth * healthMultiplier(d);
    if (steelPath) h *= 2.5;
    return h;
  }
  /* Effective damage of an average shot against the reference enemy. */
  function effectiveDamage(avgPerShot, mode) {
    var sp = mode === 'steelpath';
    var level = sp ? STEEL_PATH_LEVEL : NORMAL_LEVEL;
    var armor = armorAt(level);
    var dr = drFromArmor(armor);
    var eff = avgPerShot * (1 - dr);
    var health = healthAt(level, sp);
    return {
      mode: mode, level: level, armor: armor, dr: dr,
      effective: eff, health: health,
      shotsToKill: eff > 0 ? Math.ceil(health / eff) : null,
      enemy: REFERENCE_ENEMY.name
    };
  }

  /* ---------- gauge ---------- */
  /* SVG circle r=80 -> circumference 2*pi*80 = 502.655. Returns the
     dash offset for a value/max pair (0 = empty, 1 = full). */
  var GAUGE_CIRC = 2 * Math.PI * 80;
  function gaugeOffset(value, max) {
    var pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
    return { pct: pct, offset: GAUGE_CIRC * (1 - pct), circ: GAUGE_CIRC };
  }

  /* ---------- mod suggestion (used by the AI) ----------
     Greedy: start empty, repeatedly add the single mod that raises
     the average effective damage (normal mode, chosen faction) most,
     up to 8 mods. Only mods whose parsed stats can change this
     weapon's damage are candidates. Pure function over data — no DOM. */
  function weaponModPool(weapon, allMods) {
    var wantType = null;
    if (weapon.type === 'Primary') wantType = ['Primary Mod'];
    else if (weapon.type === 'Secondary') wantType = ['Secondary Mod'];
    else if (weapon.type === 'Melee') wantType = ['Melee Mod'];
    else if (weapon.type === 'Archgun') wantType = ['Arch-Gun Mod'];
    else if (weapon.type === 'Archmelee') wantType = ['Arch-Melee Mod'];
    else return [];
    var isMelee = weapon.type === 'Melee' || weapon.type === 'Archmelee';
    return dedupeMods(allMods).filter(function (m) {
      if (wantType.indexOf(m.type) === -1) return false;
      if (/riven/i.test(m.type || '') || /riven/i.test(m.name || '')) return false;
      var p = parseMod(m);
      var s = p.stats;
      var useful = s.damage > 0 || s.elemental > 0 || s.critChance > 0 ||
        s.critDamage > 0 || s.statusChance > 0 || s.fireRate !== 0 ||
        s.factionMult !== 1 || s.factionAdd > 0;
      if (!isMelee) useful = useful || s.multishot > 0 || s.magazine > 0 || s.reload > 0;
      return useful;
    });
  }
  function suggestWeaponMods(weapon, allMods, opts) {
    opts = opts || {};
    var faction = opts.faction || 'grineer';
    var slots = opts.slots || 8;
    var pool = weaponModPool(weapon, allMods);
    var picked = [];
    var base = computeWeapon(weapon, [], { faction: faction });
    if (!base) return null;
    var best = base.avgPerShot;
    for (var s = 0; s < slots; s++) {
      var bestMod = null, bestScore = best;
      pool.forEach(function (m) {
        if (picked.indexOf(m) !== -1) return;
        var r = computeWeapon(weapon, picked.concat([m]), { faction: faction });
        if (r && r.avgPerShot > bestScore + 0.001) { bestScore = r.avgPerShot; bestMod = m; }
      });
      if (!bestMod) break;
      picked.push(bestMod);
      best = bestScore;
    }
    var final = computeWeapon(weapon, picked, { faction: faction });
    var sp = effectiveDamage(final.avgPerShot, 'steelpath');
    var nm = effectiveDamage(final.avgPerShot, 'normal');
    return {
      weapon: weapon.name, faction: faction, mods: picked,
      computed: final, normal: nm, steelpath: sp,
      baseAvgPerShot: base.avgPerShot
    };
  }

  var api = {
    CURATED: CURATED, ELEMENTS: ELEMENTS, FACTIONS: FACTIONS,
    REFERENCE_ENEMY: REFERENCE_ENEMY,
    NORMAL_LEVEL: NORMAL_LEVEL, STEEL_PATH_LEVEL: STEEL_PATH_LEVEL,
    parseMod: parseMod, parseModRaw: parseModRaw,
    resolveMod: resolveMod, dedupeMods: dedupeMods,
    computeWeapon: computeWeapon,
    computeFrame: computeFrame, critTier: critTier,
    armorAt: armorAt, drFromArmor: drFromArmor,
    healthAt: healthAt, effectiveDamage: effectiveDamage,
    gaugeOffset: gaugeOffset, GAUGE_CIRC: GAUGE_CIRC,
    weaponModPool: weaponModPool, suggestWeaponMods: suggestWeaponMods
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.TVModBuilder = api;
})();

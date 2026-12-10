/* The Foundry — Mod Builder answers for the Vault Guide (v2.24.47).
 *
 * "What mods should I put on X?" used to be answered from the LLM's
 * memory or the curated templates. Now it is answered from the Vault's
 * own data through the Mod Builder engine (js/mod-builder.js):
 *
 *  - WEAPON named: the engine greedily picks the 8 mods that raise the
 *    computed average damage most (base damage, crit, multishot,
 *    elemental, faction — all from the mod text or the verified
 *    curated table), then reports the computed damage per shot, DPS,
 *    crit, and effective damage normal vs Steel Path.
 *  - WARFRAME named: the engine computes the ability-stat totals for
 *    a standard core (Intensify, Primed Continuity, Stretch,
 *    Streamline, Vitality, Steel Fiber — all real mods from the data)
 *    and reports Strength/Duration/Range/Efficiency plus health,
 *    armor, and effective health. Ability damage is never stated:
 *    no base ability damage exists in the Vault.
 *
 * Data loads in the background when this file loads; if a question
 * arrives before the data is ready, answerModQuestion returns null
 * and the guide falls through to its older paths — never a guess.
 * Works in the browser (window.TVBuilderAI) and in Node
 * (module.exports + _setData) for the test suite. */
(function () {
  'use strict';

  function engine() {
    if (typeof window !== 'undefined' && window.TVModBuilder) return window.TVModBuilder;
    try { return require('./mod-builder.js'); } catch (e) { return null; }
  }

  var D = { frames: null, weapons: null, mods: null };
  var ready = false;

  function esc(s) {
    if (typeof window !== 'undefined' && window.TV) return window.TV.esc(s);
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function norm(s) { return String(s || '').toLowerCase().trim(); }

  function loadData() {
    if (ready || typeof window === 'undefined' || !window.TV) return;
    Promise.all([
      window.TV.getJSONParts('data/site/warframes', 2),
      window.TV.getJSONParts('data/site/weapons', 3),
      window.TV.getJSONParts('data/site/mods', 9)
    ]).then(function (r) {
      D.frames = r[0]; D.weapons = r[1]; D.mods = r[2];
      ready = true;
    }).catch(function () { /* data stays unready; answers fall through */ });
  }
  /* tests / embedders can hand data in directly */
  function _setData(frames, weapons, mods) {
    D.frames = frames; D.weapons = weapons; D.mods = mods; ready = true;
  }
  function isReady() { return ready && D.frames && D.weapons && D.mods; }

  /* Find a named Warframe or weapon inside the question text. Longest
     word-boundary match wins, so "nova prime" beats "nova". */
  function resolveNamedItem(t) {
    if (!isReady()) return null;
    var best = null;
    function scan(list, kind) {
      list.forEach(function (e) {
        var name = norm(e.name);
        if (name.length < 3) return;
        var re = new RegExp('\\b' + name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b');
        if (re.test(t) && (!best || name.length > best.name.length)) {
          best = { name: name, e: e, kind: kind };
        }
      });
    }
    scan(D.weapons, 'weapon');
    scan(D.frames, 'warframe');
    return best;
  }

  function isModQuestion(t) {
    return /\bwhat mods\b|\bwhich mods\b|\bbest mods\b|\bmods (should|to|for|on)\b/.test(t) ||
      /mods should i (put|use|equip|slot|run)/.test(t);
  }

  function fmt(n, d) {
    if (n == null || !isFinite(n)) return '—';
    return Number(n).toLocaleString(undefined, { maximumFractionDigits: (d == null ? 0 : d) });
  }

  function weaponAnswer(item, t) {
    var eng = engine();
    if (!eng) return null;
    var faction = 'grineer';
    ['corpus', 'infested', 'corrupted', 'sentient'].forEach(function (f) {
      if (t.indexOf(f) !== -1) faction = f;
    });
    var s = eng.suggestWeaponMods(item.e, D.mods, { faction: faction, slots: 8 });
    if (!s) return null;
    var w = s.computed;
    var lines = [];
    lines.push('<p>Here\'s what the Mod Builder computes for <b>' + esc(item.e.name) + '</b> — ' +
      'these 8 mods give the highest damage the builder can actually measure, from the Vault\'s real mod data:</p>');
    lines.push('<ol>' + s.mods.map(function (m) {
      var p = eng.parseMod(m);
      var bits = [];
      if (p.stats.damage) bits.push('+' + p.stats.damage + '% damage');
      if (p.stats.elemental) bits.push('+' + p.stats.elemental + '% element');
      if (p.stats.critChance) bits.push('+' + p.stats.critChance + '% crit chance');
      if (p.stats.critDamage) bits.push('+' + p.stats.critDamage + '% crit damage');
      if (p.stats.multishot) bits.push('+' + p.stats.multishot + '% multishot');
      if (p.stats.fireRate) bits.push((p.stats.fireRate > 0 ? '+' : '') + p.stats.fireRate + '% fire rate');
      if (p.stats.statusChance) bits.push('+' + p.stats.statusChance + '% status');
      if (p.stats.factionMult !== 1) bits.push('×' + p.stats.factionMult + ' vs ' + p.stats.faction);
      return '<li><b>' + esc(m.name) + '</b> <span class="muted small">' + esc(bits.join(' · ') || 'no counted stat') + '</span></li>';
    }).join('') + '</ol>');
    lines.push('<p><b>' + fmt(Math.round(w.avgPerShot)) + '</b> damage per shot · ' +
      '<b>' + fmt(Math.round(w.dps)) + '</b> DPS · crit ' + fmt(w.critChance, 0) + '% (' + w.critTier.name + ') ×' + fmt(w.critMultiplier, 2) +
      ' · status ' + fmt(w.statusChance, 0) + '%.</p>');
    lines.push('<p>Against a Grineer Heavy Gunner: <b>' + fmt(Math.round(s.normal.effective)) + '</b> effective damage per shot ' +
      'on normal missions (level 30), <b>' + fmt(Math.round(s.steelpath.effective)) + '</b> on Steel Path (level 130, ' +
      fmt(s.steelpath.dr * 100, 0) + '% blocked by armor). Steel Path is lower because the enemy has far more armor and 2.5× health — ' +
      'strip armor or lean on slash procs to close the gap.</p>');
    if (w.uncounted.length) {
      lines.push('<p class="muted small">Not counted in those numbers: ' +
        w.uncounted.map(function (u) { return esc(u.mod) + ' (' + esc(u.reason) + ')'; }).join('; ') + '.</p>');
    }
    lines.push('<p><a href="mod-builder.html?weapon=' + encodeURIComponent(item.e.name) + '">Open this in the Mod Builder →</a> ' +
      '<span class="muted small">tweak any mod and watch the gauge move.</span></p>');
    return lines.join('');
  }

  /* A standard, computed ability-stat core. Not a "best build" claim —
     it is the totals the engine measures for these six real mods. */
  var FRAME_CORE = ['Intensify', 'Primed Continuity', 'Stretch', 'Streamline', 'Vitality', 'Steel Fiber'];
  function frameAnswer(item) {
    var eng = engine();
    if (!eng) return null;
    var core = FRAME_CORE.map(function (n) { return eng.resolveMod(D.mods, n); }).filter(Boolean);
    var f = eng.computeFrame(item.e, core);
    var lines = [];
    lines.push('<p>For <b>' + esc(item.e.name) + '</b>, here\'s what the Mod Builder measures for a solid starting core ' +
      '— the numbers come from the Vault\'s mod data, not from memory:</p>');
    lines.push('<ul>' + core.map(function (m) {
      return '<li><b>' + esc(m.name) + '</b> <span class="muted small">' + esc(m.effect || '') + '</span></li>';
    }).join('') + '</ul>');
    lines.push('<p>With those six: <b>' + fmt(f.strength) + '% Strength · ' + fmt(f.duration) + '% Duration · ' +
      fmt(f.range) + '% Range · ' + fmt(f.efficiency) + '% Efficiency</b>. ' +
      'Health ' + fmt(Math.round(f.health)) + ', armor ' + fmt(Math.round(f.armor)) +
      ', effective health ' + fmt(Math.round(f.effectiveHealth)) + '.</p>');
    lines.push('<p class="muted small">Ability damage isn\'t listed because the Vault has no base ability damage numbers — ' +
      'any number would be made up. The Strength/Duration/Range/Efficiency above are what those mods actually change.</p>');
    lines.push('<p><a href="mod-builder.html?frame=' + encodeURIComponent(item.e.name) + '">Open this in the Mod Builder →</a> ' +
      '<span class="muted small">swap mods and see the ability stats move.</span></p>');
    return lines.join('');
  }

  /* Returns HTML when this question is a mod question we can answer
     from computed data, else null (caller falls through). */
  function answerModQuestion(q) {
    if (!isReady()) return null;
    var t = norm(q);
    if (!isModQuestion(t)) return null;
    var item = resolveNamedItem(t);
    if (!item) return null;
    return item.kind === 'weapon' ? weaponAnswer(item, t) : frameAnswer(item);
  }

  var api = {
    isModQuestion: isModQuestion,
    answerModQuestion: answerModQuestion,
    resolveNamedItem: resolveNamedItem,
    isReady: isReady,
    _setData: _setData,
    FRAME_CORE: FRAME_CORE,
    EXAMPLES: [
      'what mods should I put on Soma Prime',
      'best mods for Kuva Zarr',
      'what mods should I put on Rhino',
      'which mods for Rubico Prime against Corpus'
    ]
  };
  if (typeof window !== 'undefined') {
    window.TVBuilderAI = api;
    loadData();
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})();

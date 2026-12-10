/* v2.24.48 fixtures: FULL-APP UI PASS — third Ember Forge pass.
   Checks the CSS/layout pass only: ember primary button, ember
   active-nav glows, the v2.24.48 UI block, reduced-motion blocks
   still present, key ids/classes the JS needs still in the HTML,
   inline styles moved to classes, canonical phone rules, and the
   guards (Vaulty cyan untouched, stamps rolled forward to 2.24.49 —
   the 2.24.48 UI block itself is unchanged in 2.24.49, only the stamp
   guard moved — GHS video still present). No DOM, no browser — reads
   files from disk.
   Usage: node tools/vaulty-probe/test-ui-2.24.48.js */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}

const cssRaw = read('css/style.css');
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, '');
const CYAN = /#00d2ff|#0090b8|#0093c4|#00c8f5|#5ee6ff|rgba\(0,210,255|rgba\(0,144,184/;
const EMBER = /#ff6b1a|rgba\(255,107,26/;

/* Extract every flat rule block: selector -> body. (Media-query
   wrappers never match; their inner rules do, which is what we want.) */
const blocks = [];
const re = /([^{}]+)\{([^{}]*)\}/g;
let m;
while ((m = re.exec(css))) {
  blocks.push({ sel: m[1].replace(/\s+/g, ' ').trim(), body: m[2] });
}
const blocksFor = (frag) => blocks.filter((b) => b.sel.indexOf(frag) !== -1);
const uiSection = cssRaw.slice(cssRaw.indexOf('v2.24.48: FULL-APP UI PASS'));

/* ---------- 1. primary button: ember, no cyan anywhere ---------- */
const primaryBlocks = blocksFor('.btn.primary');
check('U1: .btn.primary rules exist', primaryBlocks.length >= 4, 'found ' + primaryBlocks.length);
check('U2: no .btn.primary rule uses a cyan gradient or cyan glow',
  primaryBlocks.every((b) => !CYAN.test(b.body)),
  primaryBlocks.filter((b) => CYAN.test(b.body)).map((b) => b.sel).join(' | '));
check('U3: at least one .btn.primary rule is the ember gradient',
  primaryBlocks.some((b) => b.body.indexOf('#ff6b1a') !== -1));

/* ---------- 2. active-nav glows: ember, no cyan ---------- */
['.chip.active', '#sidebar nav a.active', '#tabbar a.active'].forEach((sel) => {
  const bs = blocksFor(sel);
  check('U4: ' + sel + ' rules exist (' + bs.length + ')', bs.length >= 2);
  check('U5: no ' + sel + ' rule uses a cyan shadow/background',
    bs.every((b) => !CYAN.test(b.body)),
    bs.filter((b) => CYAN.test(b.body)).map((b) => b.body.slice(0, 80)).join(' | '));
  check('U6: ' + sel + ' has an ember glow somewhere',
    bs.some((b) => EMBER.test(b.body)));
});

/* ---------- 3. UI block + reduced motion ---------- */
check('U7: v2.24.48 UI block exists in css/style.css',
  cssRaw.indexOf('v2.24.48: FULL-APP UI PASS') !== -1);
check('U8: every prefers-reduced-motion block from before is still present',
  (css.match(/@media\s*\(prefers-reduced-motion/g) || []).length >= 28,
  'found ' + (css.match(/@media\s*\(prefers-reduced-motion/g) || []).length);
check('U9: the new UI block carries its own reduced-motion guard',
  uiSection.indexOf('@media (prefers-reduced-motion: reduce)') !== -1);
check('U10: CSS parses — braces balance (comments stripped)',
  (css.match(/\{/g) || []).length === (css.match(/\}/g) || []).length);

/* ---------- 4. key ids/classes the JS needs are still in the HTML ---------- */
const mixerHtml = read('mixer.html');
const focusHtml = read('focus.html');
const mbHtml = read('mod-builder.html');
[
  ['mixer.html', mixerHtml, ['mix-q', 'mix-items', 'mix-slots', 'mix-cap', 'mix-picker', 'mix-builder-head', 'mix-elements', 'mix-sets', 'mix-damage', 'mix-limits', 'mix-legend']],
  ['focus.html', focusHtml, ['f-schools', 'f-detail', 'f-table', 'f-farm']],
  ['mod-builder.html', mbHtml, ['mb-frame', 'mb-weapon', 'mb-faction', 'mb-gauge-arc', 'mb-gauge-num', 'mb-gauge-stats', 'mb-frame-slots', 'mb-weapon-slots', 'mb-mode-normal', 'mb-mode-sp', 'mb-suggest', 'mb-clear-weapon', 'mb-copy', 'mb-pickers', 'mb-gauge-panel']],
].forEach(([file, html, ids]) => {
  const missing = ids.filter((id) => html.indexOf('id="' + id + '"') === -1);
  check('U11: ' + file + ' keeps its JS hook ids (' + ids.length + ')', missing.length === 0, 'missing: ' + missing.join(', '));
});
check('U12: mixer / focus / builder keep their key classes',
  mixerHtml.indexOf('mix-step') !== -1 && css.indexOf('.mix-selected') !== -1 &&
  focusHtml.indexOf('f-school-mark') !== -1 && focusHtml.indexOf('card-grid') !== -1 &&
  mbHtml.indexOf('mb-gauge') !== -1 && mbHtml.indexOf('mb-slots') !== -1 && mbHtml.indexOf('mb-picker') !== -1);
check('U13: main pages (home, Warframes, Weapons, Mods, Mixer, Mod Builder, Focus, Builds) have viewport meta + sidebar/tabbar/main hosts',
  ['index.html', 'warframes.html', 'weapons.html', 'mods.html', 'mixer.html', 'mod-builder.html', 'focus.html', 'builds.html'].every((f) => {
    const h = read(f);
    return h.indexOf('name="viewport"') !== -1 && h.indexOf('id="sidebar"') !== -1 &&
      h.indexOf('id="tabbar"') !== -1 && h.indexOf('id="main"') !== -1;
  }));

/* ---------- 5. inline styles moved to classes ---------- */
check('U14: mixer legend no longer uses inline style="color:…"',
  mixerHtml.indexOf('style="color:') === -1);
check('U15: mod-builder.html has no inline style="…" left',
  mbHtml.indexOf('style="') === -1);
check('U16: focus.html augment line no longer uses inline style',
  focusHtml.indexOf('style="color:var(--gold)"') === -1);
check('U17: the replacement classes exist in CSS',
  ['.mix-tint-madurai', '.mix-tint-vazarin', '.mix-tint-naramon', '.mix-tint-zenurik',
   '.mix-tint-unairu', '.mix-tint-penjaga', '.mix-tint-umbra', '.mix-tint-universal',
   '.mb-note', '.mb-btn-row', '.mb-actions', '.f-augment'].every((c) => css.indexOf(c) !== -1));
check('U18: mixer selected state is still a class, not an inline border',
  read('js/mixer.js').indexOf('mix-selected') !== -1 &&
  read('js/mixer.js').indexOf('style="border-color') === -1);

/* ---------- 6. canonical phone rules ---------- */
check('U19: canonical phone block sets main 16px sides / 190px bottom',
  uiSection.replace(/\s+/g, '').indexOf('main{padding:16px16px190px}') !== -1);
check('U20: phone block collapses grids to one column and keeps the hero bleed',
  uiSection.indexOf('.card-grid,.video-grid{grid-template-columns:1fr}') !== -1 &&
  uiSection.indexOf('.tv-hero{margin-left:-16px;margin-right:-16px}') !== -1);
check('U21: phone overflow guard still present (overflow-x clip at ≤767px)',
  css.indexOf('overflow-x: clip') !== -1 || css.indexOf('overflow-x:clip') !== -1);

/* ---------- 7. heading + card + badge unification present ---------- */
check('U22: h1 underline bar and h3 ember tick exist',
  uiSection.indexOf('main > h1::after') !== -1 && uiSection.indexOf('main > h3') !== -1);
check('U23: one card system — shared rule for .card/.list-item/.panel/.detail-box',
  uiSection.indexOf('.card,.list-item,.panel,.detail-box{') !== -1);
check('U24: badges share one base (.badge + .popular-badge)',
  uiSection.indexOf('.badge,.popular-badge{') !== -1);
check('U25: gauges share one ember accent (.mb-gauge-arc uses --accent)',
  uiSection.indexOf('.mb-gauge-arc{stroke:var(--accent)}') !== -1);

/* ---------- 8. guards: Vaulty cyan untouched, stamps, GHS video ---------- */
check('U26: Vaulty cyan untouched — #vault-ai-btn still cyan',
  blocksFor('#vault-ai-btn').some((b) => b.body.indexOf('#00d2ff') !== -1));
check('U27: .vbc-copy (Vaulty/AI-adjacent) left alone',
  css.indexOf('.vbc-copy') !== -1);
check('U28: version stamps read 2.24.49 (rolled forward from 2.24.48; the UI block itself unchanged)',
  JSON.parse(read('version.json')).version === '2.24.49' &&
  JSON.parse(read('data/site/version.json')).version === '2.24.49');
check('U29: GHS video 3I6fezEFOaw still in videos.json',
  read('data/site/videos.json').indexOf('3I6fezEFOaw') !== -1);

console.log('\n== test-ui-2.24.48: ' + pass + ' passed, ' + fail + ' failed ==');
if (failures.length) console.log('failures:', failures.join(' | '));
process.exit(fail ? 1 : 0);

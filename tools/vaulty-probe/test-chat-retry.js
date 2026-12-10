/* v2.24.47 fixtures: CHAT PANEL RETRY.
   The bug: js/chat.js ensureDB() cached its promise in dbPromise and
   never reset it on rejection, so once Firebase failed to load, the
   chat panel's Retry button re-ran ensureDB, got the same dead
   promise back, and could never succeed.
   The fix: the rejection handler clears dbPromise, so the next call
   builds a fresh promise and genuinely re-attempts the SDK load.
   This test loads the real js/chat.js in a vm with stubbed DOM /
   Firebase and proves: fail once (SDK load errors) -> retry ->
   SDK loads -> ensureDB succeeds; and a later call reuses the good
   connection without reloading the SDK.
   Usage: node tools/vaulty-probe/test-chat-retry.js */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const CHAT_SRC = fs.readFileSync(path.join(ROOT, 'js', 'chat.js'), 'utf8');

let pass = 0, fail = 0;
const failures = [];
function check(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; failures.push(name); console.log('FAIL', name, extra ? ':: ' + extra : ''); }
}

(async function () {
  /* ---------- stubs ---------- */
  const scripts = []; /* every <script> the page "appends" */
  function makeScript() {
    const s = { src: '', onload: null, onerror: null };
    scripts.push(s);
    return s;
  }
  const documentStub = {
    head: { appendChild(el) { /* recorded via makeScript */ } },
    createElement(tag) { return tag === 'script' ? makeScript() : {}; },
    addEventListener() {},
    getElementById() { return null; }, /* no #tv-chat box: skip auto-init */
    body: { contains() { return true; } }
  };
  const sandbox = {
    window: {},
    document: documentStub,
    localStorage: {
      _m: new Map(),
      getItem(k) { return this._m.has(k) ? this._m.get(k) : null; },
      setItem(k, v) { this._m.set(k, String(v)); },
      removeItem(k) { this._m.delete(k); }
    },
    console: console
  };
  sandbox.window.TV = {
    esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }
  };
  sandbox.window.TV_FIREBASE_READY = true;
  sandbox.window.TV_FIREBASE_CONFIG = { apiKey: 'test-key-not-real' };
  sandbox.window.firebase = undefined;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(CHAT_SRC, sandbox, { filename: 'chat.js' });
  const TVChat = sandbox.window.TVChat;
  check('R0: TVChat exposes ensureDB', TVChat && typeof TVChat.ensureDB === 'function');

  function ensureDB() {
    return new Promise((resolve) => {
      TVChat.ensureDB((err, db) => resolve({ err: err || null, db: db || null }));
    });
  }
  const tick = (ms) => new Promise((r) => setTimeout(r, ms || 10));

  /* ---------- attempt 1: SDK load fails ---------- */
  const p1 = ensureDB();
  await tick(20);
  check('R1: first attempt appends the Firebase app SDK script (loads are sequential)',
    scripts.length === 1, 'scripts=' + scripts.length);
  /* fail the first script load */
  scripts[0].onerror(new Error('network down'));
  const r1 = await p1;
  check('R2: first attempt reports an error', !!r1.err, r1.err && r1.err.message);
  check('R3: first attempt yields no db', !r1.db);

  /* ---------- attempt 2 (the Retry): SDK now loads fine ---------- */
  const p2 = ensureDB();
  await tick(20);
  check('R4: retry genuinely re-attempts — a fresh script is appended',
    scripts.length === 2, 'scripts=' + scripts.length);
  /* the SDK is now available */
  sandbox.window.firebase = {
    apps: [],
    initializeApp() { this.apps.push({ name: '[DEFAULT]' }); },
    firestore() { return { __fakeDb: true }; }
  };
  sandbox.firebase = sandbox.window.firebase;
  /* loadSDK checks `window.firebase && firebase.apps.length` — with
     apps empty it loads both scripts in sequence, then init runs */
  scripts[1].onload();
  await tick(10);
  scripts[2].onload();
  const r2 = await p2;
  check('R5: retry succeeds after the failure', !r2.err && !!r2.db,
    r2.err ? r2.err.message : 'no db');
  check('R6: retry returns a real firestore handle', r2.db && r2.db.__fakeDb === true);

  /* ---------- attempt 3: success is cached, no more SDK loads ---------- */
  const before = scripts.length;
  const r3 = await ensureDB();
  check('R7: a later call reuses the good connection (no new scripts)',
    scripts.length === before && !!r3.db, 'scripts=' + scripts.length);

  console.log('\n== test-chat-retry: ' + pass + ' passed, ' + fail + ' failed ==');
  if (failures.length) console.log('failures:', failures.join(' | '));
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('HARNESS ERROR', e); process.exit(2); });

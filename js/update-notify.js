/* The Foundry — update flow. When a new version is detected:
   1. Popup appears: "Update available" + version + what's new
   2. "Update" button next to it
   3. Tapping Update shows a loading bar, clears caches, unregisters the SW
   4. Auto-refreshes when done
   Works on mobile PWA, PC installed app, and regular browser tabs.
   v2.12.69: anti-strand rewrite —
   - TV_BUILD_VERSION is the source of truth for "am I old?", not localStorage.
     The old code marked the REMOTE version as seen on first load even when the
     running page was a stale cached build, so the popup never fired (stranded).
   - The notice is consumed only when the NEW build actually boots: tapping
     Update sets a sessionStorage pending flag; boot clears it only if the
     running build matches. A failed update re-prompts instead of going silent.
   - Dismiss/Later is remembered per version (not "never ask again" globally).
   - window.location.reload(true) was a deprecated no-op — plain reload(). */
(function () {
  'use strict';

  /* BUMP WITH EVERY RELEASE — this is how the running page knows its own age */
  /* v2.24.1: this stamp was missed by the 2.23.5/2.23.6/2.24.0 pushes — that stale
     stamp caused the update loop. It MUST move on every release, together with
     version.json, data/site/version.json, sw.js CACHE_NAME and the ?v= stamps. */
  var TV_BUILD_VERSION = '2.24.46';

  /* v2.17.0 — BOOT SELF-HEAL (the permanent stale-cache fix).
     Problem it ends: Safari's HTTP cache can serve an old index.html, which
     then loads old ?v= assets — the phone looks "stuck" on an old build for
     days and no push can reach it, because the stale page never asks the
     server for anything new.
     Fix: on every boot, fetch version.json with cache:'no-store' (always
     hits the network). If the published version differs from this page's
     baked-in TV_BUILD_VERSION, this page IS stale → unregister all service
     workers, delete the site's OWN Cache Storage caches, and reload once.
     (v2.19.2: only 'foundry-' caches are ever deleted, here and everywhere —
     the on-device AI's ~2GB model lives in 'webllm/...' caches and the old
     delete-everything wipe erased it on every update.) A
     sessionStorage guard (shared with the inline boot script in index.html)
     records the version we healed toward, so it can never loop: if the
     reload still serves the old build (deploy still propagating), we wait
     quietly instead of reloading forever. */
  (function bootSelfHeal() {
    var GUARD_KEY = 'tv-selfheal-target';
    function healedTarget() {
      try { return sessionStorage.getItem(GUARD_KEY); } catch (e) { return null; }
    }
    fetch('version.json', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.version || data.version === TV_BUILD_VERSION) return;
        if (healedTarget() === data.version) return; /* already healed once */
        try { sessionStorage.setItem(GUARD_KEY, data.version); } catch (e) {}
        var wipeSW = ('serviceWorker' in navigator)
          ? navigator.serviceWorker.getRegistrations().then(function (regs) {
              return Promise.all(regs.map(function (r) { return r.unregister(); }));
            }).catch(function () {})
          : Promise.resolve();
        var wipeCaches = ('caches' in window)
          ? caches.keys().then(function (names) {
              return Promise.all(names.filter(function (n) { return n.indexOf('foundry-') === 0; }).map(function (n) { return caches.delete(n); }));
            }).catch(function () {})
          : Promise.resolve();
        Promise.all([wipeSW, wipeCaches]).then(function () {
          window.location.reload();
        });
      })
      .catch(function () { /* offline — stay quiet */ });
  })();

  var CHECK_INTERVAL = 15 * 60 * 1000; /* check every 15 minutes */
  var updating = false;
  var pendingData = null;

  function dismissedFor(v) {
    try { return localStorage.getItem('tv-dismissed-' + v) === '1'; } catch (e) { return false; }
  }
  function markDismissed(v) {
    try { localStorage.setItem('tv-dismissed-' + v, '1'); } catch (e) {}
  }
  function getPending() {
    try { return sessionStorage.getItem('tv-update-pending'); } catch (e) { return null; }
  }
  function setPending(v) {
    try { sessionStorage.setItem('tv-update-pending', v); } catch (e) {}
  }
  function clearPending() {
    try { sessionStorage.removeItem('tv-update-pending'); } catch (e) {}
  }

  /* boot: consume the pending-update notice ONLY when the new build is running.
     If we're still on the old build, the update didn't land — leave the flag
     so check() re-prompts instead of going silent. */
  (function consumePending() {
    var p = getPending();
    if (p && p === TV_BUILD_VERSION) clearPending();
  })();

  function check() {
    if (updating) return;
    fetch('version.json', { cache: 'no-store' })
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.version) return;
        /* the RUNNING build is older than what's published → update available.
           Never mark anything "seen" here: a stale cached page must still fire. */
        if (data.version !== TV_BUILD_VERSION) {
          pendingData = data;
          /* only pop up for real updates WE push (notify flag) —
             not auto-added content like content-watch videos */
          if (data.notify === true && !dismissedFor(data.version)) {
            showUpdatePopup(data);
          }
        }
        /* running build == published version: nothing to do */
      })
      .catch(function () { /* offline — stay quiet */ });
  }

  /* ---------- the popup ---------- */
  function showUpdatePopup(data) {
    if (document.getElementById('tv-update-popup')) return;
    if (updating) return;

    var notesHTML = '';
    if (data.notes) {
      /* v2.24.3: notes is an ARRAY — one bullet per note. The old code turned
         the array into one string and split it on commas, which chopped at
         every comma INSIDE the sentences too, shredding each note into
         fragment bullets ("the Vault's real 1" / "756-mod"). */
      if (Array.isArray(data.notes)) {
        /* v2.24.46: cap the popup at the first 5 notes — the full array is
           20+ bullets and the popup used to scroll forever. The rest live
           in What's New (header pill); the link below opens it. */
        var shown = data.notes.slice(0, 5);
        var extra = data.notes.length - shown.length;
        notesHTML = '<ul class="tv-upd-list">' +
          shown.map(function (n) { return '<li>' + escapeHtml(String(n).trim()) + '</li>'; }).join('') +
          '</ul>';
        if (extra > 0) {
          notesHTML += '<p class="tv-upd-more"><a href="#" id="tv-upd-more-link">' +
            'See What\'s New for the full list →</a></p>';
        }
      } else {
        notesHTML = '<p class="tv-upd-notes">' + escapeHtml(String(data.notes)) + '</p>';
      }
    }

    var p = document.createElement('div');
    p.id = 'tv-update-popup';
    p.setAttribute('role', 'alertdialog');
    p.setAttribute('aria-label', 'Update available');
    p.innerHTML =
      '<div class="tv-upd-card">' +
        '<div class="tv-upd-head">' +
          '<span class="tv-upd-icon">🚀</span>' +
          '<div><b>Update available</b>' +
          '<span class="tv-upd-ver">v' + escapeHtml(data.version) + '</span></div>' +
          '<button class="tv-upd-dismiss" aria-label="Dismiss">×</button>' +
        '</div>' +
        notesHTML +
        '<div class="tv-upd-actions">' +
          '<button id="tv-upd-btn" class="btn primary">⬇ Update</button>' +
          '<button id="tv-upd-later" class="btn ghost">Later</button>' +
        '</div>' +
        '<div class="tv-upd-progress" hidden>' +
          '<div class="tv-upd-bar"><div class="tv-upd-fill"></div></div>' +
          '<span class="tv-upd-status">Updating…</span>' +
        '</div>' +
      '</div>';
    document.body.appendChild(p);
    requestAnimationFrame(function () {
      requestAnimationFrame(function () { p.classList.add('show'); });
    });

    p.querySelector('.tv-upd-dismiss').addEventListener('click', dismiss);
    p.querySelector('#tv-upd-later').addEventListener('click', dismiss);
    p.querySelector('#tv-upd-btn').addEventListener('click', startUpdate);
    /* v2.24.46: "See What's New" opens the header What's New panel, which
       lists the full changelog — dismiss this popup first so they don't stack. */
    var moreLink = p.querySelector('#tv-upd-more-link');
    if (moreLink) moreLink.addEventListener('click', function (e) {
      e.preventDefault();
      var pill = document.getElementById('tv-whatsnew');
      dismiss();
      if (pill) pill.click();
    });
  }

  /* Dismiss/Later = "not this version", remembered per version. A future
     version still prompts. */
  function dismiss() {
    var p = document.getElementById('tv-update-popup');
    if (!p || updating) return;
    if (pendingData && pendingData.version) markDismissed(pendingData.version);
    p.classList.remove('show');
    setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, 350);
  }

  /* ---------- the update with loading bar ---------- */
  function startUpdate() {
    if (updating) return;
    updating = true;
    var p = document.getElementById('tv-update-popup');
    if (!p) return;
    var prog = p.querySelector('.tv-upd-progress');
    var fill = p.querySelector('.tv-upd-fill');
    var status = p.querySelector('.tv-upd-status');
    var actions = p.querySelector('.tv-upd-actions');
    if (actions) actions.style.display = 'none';
    prog.hidden = false;

    var steps = [
      ['Checking for new files…', 15],
      ['Downloading update…', 45],
      ['Clearing old cache…', 70],
      ['Finalizing…', 90]
    ];
    var i = 0;
    function nextStep() {
      if (i < steps.length) {
        status.textContent = steps[i][0];
        fill.style.width = steps[i][1] + '%';
        i++;
        setTimeout(nextStep, 600 + Math.random() * 500);
      } else {
        doActualUpdate(fill, status);
      }
    }
    nextStep();
  }

  function doActualUpdate(fill, status) {
    status.textContent = 'Almost done…';
    fill.style.width = '95%';
    var done = function () {
      fill.style.width = '100%';
      status.textContent = 'Done! Refreshing…';
      /* notice is consumed only when the NEW build boots (see consumePending).
         If the reload still serves the old build, check() will re-prompt. */
      if (pendingData && pendingData.version) setPending(pendingData.version);
      setTimeout(function () { window.location.reload(); }, 800);
    };
    /* clear the site's OWN caches + unregister service worker so nothing
       stale survives. Foreign caches (the AI's 'webllm/...' model storage)
       are never touched — v2.19.2. */
    var clearCaches = ('caches' in window)
      ? caches.keys().then(function (names) {
          return Promise.all(names.filter(function (n) { return n.indexOf('foundry-') === 0; }).map(function (n) { return caches.delete(n); }));
        })
      : Promise.resolve();
    var unregSW = ('serviceWorker' in navigator)
      ? navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        })
      : Promise.resolve();
    Promise.all([clearCaches, unregSW]).then(done).catch(done);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* init: check shortly after load, then periodically */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(check, 3000); });
  } else {
    setTimeout(check, 3000);
  }
  setInterval(check, CHECK_INTERVAL);

  /* also check when the app comes back to foreground (mobile) */
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') check();
  });

  /* expose for manual trigger / debugging */
  window.TV = window.TV || {};
  window.TV.checkForUpdate = check;
  window.TV.buildVersion = TV_BUILD_VERSION;
})();
/* v2.12.72 joy-of-use: scroll reveals. Runs on every page (site-wide).
   v2.17.0: the old Vaulty ×-minimize injection that lived here is DELETED.
   Giel's standing rule is no × anywhere on Vaulty, and the button it
   appended (plus its restore dot) was a leftover ghost-element source
   from before the v2.15.0 rebuild. Vaulty is owned by mentor.js alone now. */
(function () {
  'use strict';

  /* --- scroll reveals: subtle rise on cards/panels --- */
  function initReveals() {
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var targets = document.querySelectorAll('.card-grid .card, .panel');
    if (!targets.length) return;
    if (reduce || !('IntersectionObserver' in window)) {
      targets.forEach(function (t) { t.classList.add('in'); });
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -6% 0px' });
    targets.forEach(function (t, i) {
      t.classList.add('tv-reveal');
      t.style.transitionDelay = Math.min((i % 6) * 45, 270) + 'ms';
      io.observe(t);
    });
  }

  function init() { initReveals(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();


// ==UserScript==
// @name         Fortnite Loadout Organizer (fortnite.gg)
// @namespace    personal.loadout.organizer
// @version      3.0-phone
// @description  Phone starter: each time you open your fortnite.gg locker, it loads the newest organizer from your GitHub repository, so updates need nothing from you.
// @match        https://fortnite.gg/*
// @match        https://www.fortnite.gg/*
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.listValues
// @grant        GM.xmlHttpRequest
// @connect      raw.githubusercontent.com
// @connect      fortnite-api.com
// @connect      api.github.com
// @connect      gist.githubusercontent.com
// @run-at       document-start
// @noframes
// ==/UserScript==

/*
 * This file stays the same. The organizer itself is downloaded from
 * github.com/caleblathrop/fortnite-loadout-organizer each time the page opens.
 * Only code from that repository is run, and only if it looks like the organizer.
 * The last copy that worked is kept, so it still works when GitHub can't be reached.
 */
(function () {
  'use strict';
  if (!/^\/(my-locker|locker)\/?$/i.test(location.pathname)) return;
  const SRC = 'https://raw.githubusercontent.com/caleblathrop/fortnite-loadout-organizer/main/loadout-organizer.user.js';
  const KEY = 'loader.code';

  const looksRight = c => typeof c === 'string' && c.length > 20000 &&
    /^\/\/ ==UserScript==/.test(c) && c.includes('@name         Fortnite Loadout Organizer') && c.includes('@namespace    personal.loadout.organizer');

  function note(text, bad) {
    const go = () => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:10px;right:10px;top:10px;z-index:2147483647;font:14px/1.4 system-ui,sans-serif;padding:12px 14px;border-radius:8px;white-space:pre-wrap;' +
        (bad ? 'background:#43211f;color:#ffd3cd' : 'background:#1f3a2a;color:#c9f2d6');
      d.textContent = text + '\n(tap to close)';
      d.onclick = () => d.remove();
      (document.body || document.documentElement).append(d);
      if (!bad) setTimeout(() => d.remove(), 4000);
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
  }

  function fetchLatest() {
    return new Promise(resolve => {
      let done = false;
      const finish = v => { if (!done) { done = true; resolve(v); } };
      setTimeout(() => finish(null), 6000);   // slow network: use the saved copy
      try {
        const p = GM.xmlHttpRequest({
          method: 'GET', url: SRC + '?t=' + Math.floor(Date.now() / 60000), timeout: 6000,
          onload: x => finish(x.status === 200 && looksRight(x.responseText) ? x.responseText : null),
          onerror: () => finish(null), ontimeout: () => finish(null)
        });
        if (p && p.catch) p.catch(() => finish(null));
      } catch (e) { finish(null); }
    });
  }

  function version(c) { const m = /@version\s+(\S+)/.exec(c || ''); return m ? m[1] : '?'; }

  function run(code) {
    // The organizer is written as a userscript; give it the same GM tools this script has.
    const fn = new Function('GM', 'unsafeWindow', code + '\n//# sourceURL=loadout-organizer.user.js');
    fn(GM, typeof unsafeWindow !== 'undefined' ? unsafeWindow : window);
  }

  (async () => {
    let saved = null;
    try { saved = await GM.getValue(KEY); } catch (e) { /* nothing saved yet */ }
    const latest = await fetchLatest();
    const code = latest || (looksRight(saved) ? saved : null);
    if (!code) { note('Loadout organizer: could not download it from GitHub, and there is no saved copy yet. Check your connection and reload.', true); return; }
    if (latest && latest !== saved) {
      try { await GM.setValue(KEY, latest); } catch (e) { /* still runs */ }
      if (saved) note('Loadout organizer updated to version ' + version(latest) + '.');
    }
    try { run(code); }
    catch (e) {
      note('Loadout organizer: Safari would not run the downloaded copy (' + (e && e.message || e) + ').\nUse the full loadout-organizer.user.js file from the chat instead.', true);
    }
  })();
})();

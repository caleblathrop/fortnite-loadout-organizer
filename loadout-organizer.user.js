// ==UserScript==
// @name         Fortnite Loadout Organizer (fortnite.gg)
// @namespace    personal.loadout.organizer
// @version      2.6
// @homepageURL  https://github.com/caleblathrop/fortnite-loadout-organizer
// @updateURL    https://raw.githubusercontent.com/caleblathrop/fortnite-loadout-organizer/main/loadout-organizer.user.js
// @downloadURL  https://raw.githubusercontent.com/caleblathrop/fortnite-loadout-organizer/main/loadout-organizer.user.js
// @description  Plan all 200 Fortnite saved loadouts from the cosmetics in your fortnite.gg locker.
// @match        https://fortnite.gg/*
// @match        https://www.fortnite.gg/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        unsafeWindow
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.listValues
// @grant        GM.xmlHttpRequest
// @connect      fortnite-api.com
// @connect      api.github.com
// @connect      gist.githubusercontent.com
// @run-at       document-start
// @noframes
// ==/UserScript==

/*
 * Privacy: this script never asks for a password, never contacts Epic and never
 * changes anything on your fortnite.gg or Epic account. It reads the locker link
 * in your address bar, fortnite.gg's public item list and the public cosmetics
 * catalog at fortnite-api.com. Your loadouts are saved inside Tampermonkey.
 * If you turn on Sync, they are also kept in one private gist on your own GitHub
 * account, using a token you paste in yourself. Nothing else is sent anywhere.
 */

(function () {
  'use strict';
  if (!/^\/(my-locker|locker)\/?$/i.test(location.pathname)) return;
  const START_URL = location.href;   // read before the page can tidy the address bar

  // ---------- Works in Tampermonkey and in the free Userscripts app ----------
  // Tampermonkey has GM_getValue and friends. Userscripts (Safari on iPhone) only has the
  // promise-based GM.* versions, so saved values are read into memory once before starting.
  const ASYNC = typeof GM_getValue !== 'function';
  const CACHE = {};
  const gmGet = k => ASYNC ? CACHE[k] : GM_getValue(k);
  const gmSet = (k, v) => { if (ASYNC) { CACHE[k] = v; GM.setValue(k, v); } else GM_setValue(k, v); };
  const gmDel = k => { if (ASYNC) { delete CACHE[k]; GM.deleteValue(k); } else GM_deleteValue(k); };
  const gmXhr = o => { if (!ASYNC) return GM_xmlhttpRequest(o); const pr = GM.xmlHttpRequest(o); if (pr && pr.catch) pr.catch(() => {}); };
  // If something goes wrong while starting, show it on the page instead of failing silently.
  function showStartError(e) {
    const go = () => {
      const d = document.createElement('div');
      d.style.cssText = 'position:fixed;left:10px;right:10px;top:10px;z-index:2147483647;background:#43211f;color:#ffd3cd;font:14px/1.4 system-ui,sans-serif;padding:12px 14px;border-radius:8px;white-space:pre-wrap';
      d.textContent = 'Loadout organizer could not start (' + (ASYNC ? 'Userscripts' : 'Tampermonkey') + '):\n' + (e && (e.stack || e.message) || e);
      d.onclick = () => d.remove();
      (document.body || document.documentElement).append(d);
    };
    if (document.body) go(); else document.addEventListener('DOMContentLoaded', go, { once: true });
  }
  const start = () => { try { main(); } catch (e) { showStartError(e); } };
  if (!ASYNC) start();
  else (async () => {
    try {
      if (typeof GM === 'undefined' || !GM.getValue) throw new Error('this script manager has neither GM_getValue nor GM.getValue');
      const keys = GM.listValues ? await GM.listValues() : ['lo.data', 'lo.owned', 'lo.catalog', 'lo.sync', 'lo.syncLast', 'lo.new', 'lo.autoAdd', 'lo.autoCheck', 'lo.useStyles', 'lo.myLockerId', 'lo.want', 'lo.quiet'];
      for (const k of keys) { const v = await GM.getValue(k); if (v != null) CACHE[k] = v; }
    } catch (e) { showStartError(e); return; }
    start();
  })();

  function main() {

  const SLOTS = 200;
  const CATALOG_DAYS = 3;
  const API = 'https://fortnite-api.com/v2/cosmetics/';

  // ---------- What a loadout holds ----------
  const SECTIONS = [
    ['Character', [['outfit', 'Outfit', ['outfit']], ['backpack', 'Back Bling', ['backpack']], ['pickaxe', 'Pickaxe', ['pickaxe']],
      ['glider', 'Glider', ['glider']], ['kicks', 'Kicks', ['shoe']], ['contrail', 'Contrail', ['contrail']], ['sidekick', 'Sidekick', ['sidekick']]]],
    ['Emotes', [1, 2, 3, 4, 5, 6].map(n => ['emote' + n, 'Emote ' + n, ['emote', 'emoji', 'spray', 'toy']])],
    ['Wraps', [1, 2, 3, 4, 5, 6, 7].map(n => ['wrap' + n, 'Wrap ' + n, ['wrap']])],
    ['Lobby', [['music', 'Music', ['music']], ['loading', 'Loading Screen', ['loadingscreen']]]],
    ['Car', [['body', 'Body', ['body']], ['decal', 'Decal', ['decal']], ['wheels', 'Wheels', ['wheel']], ['trail', 'Trail', ['trail']], ['boost', 'Boost', ['boost']]]],
    ['Instruments', [['guitar', 'Guitar', ['guitar']], ['bass', 'Bass', ['bass']], ['drums', 'Drums', ['drum']], ['mic', 'Microphone', ['mic']],
      ['keytar', 'Keytar', ['keytar']], ['aura', 'Aura', ['aura']]]]
  ];
  const SLOT = {};
  SECTIONS.forEach(([sec, list]) => list.forEach(([key, label, kinds]) => { SLOT[key] = { key, label, kinds, sec }; }));
  const SET_FILL = ['backpack', 'pickaxe', 'glider', 'kicks', 'contrail', 'sidekick', 'wrap1', 'emote1', 'music', 'loading'];
  const KIND = {
    outfit: 'outfit', backpack: 'backpack', pet: 'backpack', petcarrier: 'backpack', pickaxe: 'pickaxe', glider: 'glider',
    shoe: 'shoe', shoes: 'shoe', kicks: 'shoe', contrail: 'contrail', sidekick: 'sidekick', companion: 'sidekick',
    emote: 'emote', emoji: 'emoji', spray: 'spray', toy: 'toy', wrap: 'wrap', music: 'music', loadingscreen: 'loadingscreen',
    body: 'body', skin: 'decal', wheel: 'wheel', wheels: 'wheel', drifttrail: 'trail', booster: 'boost',
    guitar: 'guitar', bass: 'bass', drum: 'drum', drums: 'drum', mic: 'mic', microphone: 'mic', keyboard: 'keytar', aura: 'aura'
  };
  const RARITY = { common: '#6d7682', uncommon: '#3e8a2e', rare: '#2f6fc0', epic: '#8240c4', legendary: '#c06a26', mythic: '#b8902a' };

  // ---------- Storage ----------
  const get = (k, d) => { try { const v = gmGet(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  let onOwnedSaved = null;
  const put = (k, v) => { gmSet(k, JSON.stringify(v)); if (k === 'lo.owned' && onOwnedSaved) onOwnedSaved(); };
  const blank = () => ({ name: '', tags: [], items: {} });
  let data = get('lo.data', null);
  if (!data || !Array.isArray(data.loadouts)) data = { version: 1, loadouts: [] };
  while (data.loadouts.length < SLOTS) data.loadouts.push(blank());
  data.ratings = data.ratings || {};      // item id -> 1..10
  data.seasons = data.seasons || {};      // item id -> ['Winter', ...]
  const SEASONS = ['Winter', 'Christmas', 'Spring', 'Summer', 'Fall'];
  const SEASON_COLOR = { Winter: '#7cc4f2', Christmas: '#e05a5a', Spring: '#7fd27f', Summer: '#f5c04a', Fall: '#e08a3c' };
  const rating = id => data.ratings[id] || 0;
  // A loadout with no tags picks up the seasons you gave its outfit.
  data.noStyle = data.noStyle || {};      // style keys you said you don't have
  // ---------- Styles (variants) ----------
  const STYLE_IMG = 'https://fortnite-api.com/images/cosmetics/br/';
  const nice = t => /^[^a-z]*$/.test(t) ? t.toLowerCase().replace(/(^|[\s\-/(])\S/g, m => m.toUpperCase()) : t;
  const styleKey = (id, c, t) => id + '|' + String(c).toLowerCase() + ':' + String(t).toLowerCase();
  // Styles can be turned off. With them off, everything works on the base skin only.
  const useStyles = () => get('lo.useStyles', true);
  function stylesOf(id) {
    if (!useStyles()) return [];
    const it = item(id); if (!it || !it.v) return [];
    return it.v.flatMap(ch => ch.o.map(o => ({ key: styleKey(id, ch.c, o.t), c: nice(ch.c), n: nice(o.n), img: o.im ? (/^https?:/.test(o.im) ? o.im : STYLE_IMG + o.im) : '' })))
      .filter(x => !data.noStyle[x.key]);
  }
  const styleById = (id, key) => stylesOf(id).find(x => x.key === key) || null;
  const score = id => Math.max(rating(id), ...stylesOf(id).map(x => rating(x.key)));
  // Season tags. A style can have its own tags; a style with none uses the skin's tags.
  const ownTags = k => data.seasons[k] || [];
  const tagsOf = (id, styleK) => styleK && ownTags(styleK).length ? ownTags(styleK) : ownTags(id);
  // The best rated look of an item. With a season, only looks tagged for that season count, if any are.
  function bestStyle(id, season) {
    const looks = [null, ...stylesOf(id).map(x => x.key)];
    const fit = season && SEASONS.includes(season) ? looks.filter(k => tagsOf(id, k).includes(season)) : [];
    const pool = fit.length ? fit : looks;
    let best = pool[0], top = rating(best || id);
    for (const k of pool) if (rating(k || id) > top) { top = rating(k || id); best = k; }
    return best;
  }
  // Puts an item in a slot with its best rated style. A loadout with no tags picks up the outfit's seasons.
  function assignItem(l, key, id, season) {
    l.items[key] = id;
    const b = bestStyle(id, season);
    if (b) (l.styles || (l.styles = {}))[key] = b; else if (l.styles) delete l.styles[key];
    if (key === 'outfit' && !(l.tags || []).length && tagsOf(id, b).length) l.tags = [...tagsOf(id, b)];
  }
  function removeItem(l, key) { delete l.items[key]; if (l.styles) delete l.styles[key]; }
  const setOutfit = (l, id, season) => assignItem(l, 'outfit', id, season);
  // ---------- Change stamps, so two devices can merge ----------
  // Every rating, season tag, hidden style and loadout gets a time when it last changed.
  // When the phone and PC sync, the newer change wins for each one.
  const sortObj = o => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => a < b ? -1 : 1));
  function flat() {
    const f = {};
    for (const k in data.ratings) f['r:' + k] = String(data.ratings[k]);
    for (const k in data.seasons) if ((data.seasons[k] || []).length) f['s:' + k] = [...data.seasons[k]].sort().join(',');
    for (const k in data.noStyle) f['n:' + k] = '1';
    data.loadouts.forEach((l, i) => {
      if (!l.name && !(l.tags || []).length && !Object.keys(l.items || {}).length) return;
      f['l:' + i] = JSON.stringify({ name: l.name || '', tags: l.tags || [], items: sortObj(l.items), styles: sortObj(l.styles) });
    });
    return f;
  }
  function applyFlat(k, v) {
    const i = k.indexOf(':'), t = k.slice(0, i), id = k.slice(i + 1);
    if (t === 'r') { if (v == null) delete data.ratings[id]; else data.ratings[id] = Math.max(1, Math.min(10, Math.round(+v))); }
    else if (t === 's') { if (v == null) delete data.seasons[id]; else data.seasons[id] = v.split(',').filter(x => SEASONS.includes(x)); }
    else if (t === 'n') { if (v == null) delete data.noStyle[id]; else data.noStyle[id] = true; }
    else if (t === 'l') {
      const n = +id; if (!(n >= 0 && n < SLOTS)) return;
      if (v == null) { data.loadouts[n] = blank(); return; }
      try { const o = JSON.parse(v); data.loadouts[n] = { name: String(o.name || ''), tags: (o.tags || []).map(String), items: o.items || {}, styles: o.styles || {} }; } catch (e) { /* skip a bad entry */ }
    }
  }
  if (!data.mt) { data.mt = {}; for (const k in flat()) data.mt[k] = 1; }   // older data counts as "long ago"
  let snap = flat();
  function stamp() {
    const f = flat(), now = Date.now();
    for (const k of new Set([...Object.keys(f), ...Object.keys(snap)])) if (f[k] !== snap[k]) data.mt[k] = now;
    snap = f;
  }
  let afterSave = null;
  const save = () => { stamp(); put('lo.data', data); if (afterSave) afterSave(); };
  let owned = get('lo.owned', null);           // { ids: [epicIdLower], updated, total, unmatched }
  let catalog = null;                          // epicIdLower -> {i,n,k,r,s,img,a}

  // ---------- Network ----------
  function gmJSON(url) {
    return new Promise((resolve, reject) => gmXhr({
      method: 'GET', url, timeout: 90000, anonymous: true,
      onload: r => { try { r.status === 200 ? resolve(JSON.parse(r.responseText)) : reject(new Error('HTTP ' + r.status)); } catch (e) { reject(e); } },
      onerror: () => reject(new Error('network')), ontimeout: () => reject(new Error('timeout'))
    }));
  }
  async function loadCatalog(force) {
    const c = get('lo.catalog', null);
    if (!force && c && c.v === 2 && Date.now() - c.ts < CATALOG_DAYS * 864e5 && c.items) { catalog = c.items; return; }
    const out = {};
    for (const ep of ['br', 'cars', 'instruments']) {
      status('Loading the cosmetics catalog (' + ep + ')...');
      const j = await gmJSON(API + ep + '?language=en');
      for (const it of (j && j.data) || []) {
        if (!it || !it.id || /_random$/i.test(it.id)) continue;
        const id = it.id.toLowerCase();
        let k = KIND[String(it.type && it.type.value || '').toLowerCase()];
        if (!k && /^companion_/.test(id)) k = 'sidekick';
        if (!k && /^sparksaura_/.test(id)) k = 'aura';
        if (!k) continue;
        const im = it.images || {};
        const bv = String(it.rarity && it.rarity.backendValue || '');
        const r = (bv.split('::')[1] || 'common').toLowerCase();
        out[id] = {
          i: it.id, n: it.name || it.id, k, r, sr: it.series ? it.series.value : '', s: it.set ? it.set.value : '',
          img: im.smallIcon || im.small || im.icon || im.large || '', a: it.added || ''
        };
        // Styles: each option after the default one, for the item types you rate.
        const vs = (it.variants || []).filter(ch => ch && Array.isArray(ch.options) && ch.options.length > 1 && ch.options.length <= 30 && !/numeric|jersey|number/i.test(String(ch.type) + ' ' + String(ch.channel)));
        if (vs.length && ['outfit', 'backpack', 'pickaxe', 'glider'].includes(k)) {
          out[id].v = vs.map(ch => ({ c: String(ch.channel || ch.type || 'Style'), o: ch.options.slice(1).map(o => ({ t: String(o.tag), n: String(o.name || o.tag), im: String(o.image || '').replace(STYLE_IMG, '') })) }));
        }
      }
    }
    catalog = out;
    try { put('lo.catalog', { v: 2, ts: Date.now(), items: out }); } catch (e) { /* too large to cache, keep in memory */ }
  }
  async function fnggMap() {
    const r = await fetch('/api/items.json', { credentials: 'include', cache: 'no-cache' });
    if (!r.ok) throw new Error('fortnite.gg item list HTTP ' + r.status);
    const j = await r.json(), byNum = {};
    for (const [k, v] of Object.entries(j)) {
      const id = k.toLowerCase(), n = String(v);
      if (!byNum[n] || (catalog && catalog[id] && !catalog[byNum[n]])) byNum[n] = id;
    }
    return byNum;
  }

  // ---------- Reading a locker link ----------
  function lockerParam(text) {
    try {
      const u = new URL(String(text).trim(), location.origin);
      return u.searchParams.get('items') || u.searchParams.get('import') || '';
    } catch (e) { return ''; }
  }
  async function decodeLocker(param) {
    let b = param.replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const bin = atob(b), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const text = await new Response(stream).text();
    const parts = text.split(',');
    const ids = []; let run = 0;
    for (const p of parts) {
      if (!/^\d+$/.test(p.trim())) continue;       // the first part is the account's start date
      run += parseInt(p, 10); ids.push(String(run));
    }
    if (!ids.length) throw new Error('no items in that link');
    return ids;
  }
  async function importLocker(param) { return importNums(await decodeLocker(param), param.slice(-40)); }
  async function importNums(nums, sig) {
    status('Reading your locker...');
    if (!catalog) await loadCatalog(false);
    const map = await fnggMap();
    // Something brand new that the saved catalog has not heard of yet: reload it once.
    if (nums.some(n => map[n] && !catalog[map[n]] && /^(cid_|character_|bid_|backpack_|pickaxe_|glider_|eid_|wrap_|carbody_|sparks_)/.test(map[n]))) {
      try { await loadCatalog(true); } catch (e) { /* keep the saved one */ }
    }
    const ids = new Set(); let unmatched = 0;
    for (const n of nums) { const id = map[n]; if (id && catalog[id]) ids.add(id); else unmatched++; }
    const prev = owned && owned.ids && owned.ids.length ? new Set(owned.ids) : null;
    const added = prev ? [...ids].filter(id => !prev.has(id)) : [];
    owned = { ids: [...ids], updated: new Date().toISOString(), total: nums.length, unmatched, sig };
    put('lo.owned', owned);
    if (added.length) put('lo.new', [...new Set([...get('lo.new', []), ...added])]);
    owned.added = added;
    return owned;
  }

  // ---------- Reading your saved fortnite.gg locker page ----------
  // fortnite.gg/locker sends you to your own saved locker. Only that one is read, never someone else's.
  const pageWin = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  function hash(str) { let x = 5381; for (let i = 0; i < str.length; i++) x = ((x << 5) + x + str.charCodeAt(i)) | 0; return (x >>> 0).toString(36); }
  async function ownLockerId() {
    const cached = get('lo.myLockerId', null);
    if (cached) return cached;
    const r = await fetch('/locker', { credentials: 'include', cache: 'no-cache' });
    const id = new URL(r.url).searchParams.get('id');
    if (id) put('lo.myLockerId', id);
    return id;
  }
  async function savedLockerNums() {
    const here = new URLSearchParams(location.search).get('id');
    if (!/^\/locker\/?$/i.test(location.pathname) || !here) return null;
    if (document.readyState === 'loading') await new Promise(res => document.addEventListener('DOMContentLoaded', res, { once: true }));
    let list = null;
    for (let i = 0; i < 40 && !list; i++) {
      const v = pageWin.LockerItems;
      if (Array.isArray(v) && v.length && v.every(n => typeof n === 'number')) list = v.map(String);
      else await new Promise(res => setTimeout(res, 250));
    }
    if (!list) return null;
    let mine = await ownLockerId();
    if (mine !== here) { gmDel('lo.myLockerId'); mine = await ownLockerId(); }
    return mine === here ? list : null;
  }
  async function syncSaved(openAfter) {
    const nums = await savedLockerNums();
    if (!nums) return false;
    const sig = 'saved:' + nums.length + ':' + hash(nums.join(','));
    if (owned && owned.sig === sig) return false;
    busy = true; if (open) render();
    try {
      await loadCatalog(false);
      const o = await importNums(nums, sig);
      ownedSet = new Set(o.ids);
      notice = { t: summary(o, placeNew(o.added)) };
      if (openAfter && !open) openApp();
    } catch (e) { notice = { t: 'Could not read your saved locker (' + e.message + ').', bad: true }; }
    busy = false; render();
    return true;
  }

  // ---------- Sync between devices (one private gist on your GitHub) ----------
  const SYNC_FILE = 'fortnite-loadout-organizer.json';
  let syncCfg = get('lo.sync', null);          // { token, gist, login }
  let syncState = { busy: false, last: get('lo.syncLast', 0), err: '' }, syncAgain = false, pushTimer = null;
  function gh(method, path, body) {
    return new Promise((resolve, reject) => gmXhr({
      method, url: /^https:/.test(path) ? path : 'https://api.github.com' + path, timeout: 60000, anonymous: true,
      headers: Object.assign({ Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
        /^https:\/\/api\.github\.com/.test(path) || !/^https:/.test(path) ? { Authorization: 'Bearer ' + syncCfg.token } : {},
        body ? { 'Content-Type': 'application/json' } : {}),
      data: body ? JSON.stringify(body) : undefined,
      onload: x => {
        let j = null; try { j = x.responseText ? JSON.parse(x.responseText) : null; } catch (e) { j = x.responseText; }
        if (x.status >= 200 && x.status < 300) resolve(j);
        else { const e = new Error(x.status === 401 ? 'GitHub did not accept the token' : x.status === 404 ? 'not found' : x.status === 403 ? 'GitHub refused (check that the token has the gist permission)' : 'GitHub error ' + x.status); e.status = x.status; reject(e); }
      },
      onerror: () => reject(new Error('could not reach GitHub')), ontimeout: () => reject(new Error('GitHub timed out'))
    }));
  }
  const payload = () => JSON.stringify({ app: 'fortnite-loadout-organizer', v: 1, updated: new Date().toISOString(), f: flat(), mt: data.mt,
    owned: owned && owned.ids ? { ids: owned.ids, updated: owned.updated, total: owned.total, unmatched: owned.unmatched, sig: owned.sig } : null });
  async function findGist() {
    for (let page = 1; page <= 10; page++) {
      const list = await gh('GET', '/gists?per_page=100&page=' + page);
      const g = (list || []).find(x => x.files && x.files[SYNC_FILE]);
      if (g) return g.id;
      if (!list || list.length < 100) break;
    }
    const g = await gh('POST', '/gists', { description: 'Fortnite loadout organizer sync (private, made by the organizer)', public: false, files: { [SYNC_FILE]: { content: payload() } } });
    return g.id;
  }
  async function connectSync(token) {
    syncCfg = { token: token.trim() };
    try {
      const u = await gh('GET', '/user');
      syncCfg.login = u && u.login || '';
      syncCfg.gist = await findGist();
      put('lo.sync', syncCfg);
    } catch (e) { syncCfg = null; throw e; }
    await syncNow(true);
  }
  function disconnectSync() { gmDel('lo.sync'); syncCfg = null; syncState.err = ''; render(); }
  // Merges what the other device saved, then saves back anything this device has that is newer.
  async function syncNow(forcePush) {
    if (!syncCfg || !syncCfg.gist) return;
    if (syncState.busy) { syncAgain = true; return; }
    syncState.busy = true; syncState.err = ''; if (open) render();
    try {
      let remote = null;
      try {
        const g = await gh('GET', '/gists/' + syncCfg.gist);
        const file = g && g.files && g.files[SYNC_FILE];
        if (file) remote = JSON.parse(file.truncated ? await gh('GET', file.raw_url) : file.content);
      } catch (e) {
        if (e.status !== 404) throw e;
        syncCfg.gist = await findGist(); put('lo.sync', syncCfg);   // the gist was deleted: make a new one
      }
      let changed = false, needPush = !!forcePush || !remote;
      if (remote && remote.f && remote.mt) {
        const local = flat(), rf = remote.f, rmt = remote.mt;
        for (const k of new Set([...Object.keys(local), ...Object.keys(rf), ...Object.keys(data.mt), ...Object.keys(rmt)])) {
          const lt = data.mt[k] || 0, rt = rmt[k] || 0;
          if (rt > lt) { if (rf[k] !== local[k]) { applyFlat(k, rf[k]); changed = true; } data.mt[k] = rt; }
          else if (lt > rt) needPush = true;
          else if (rf[k] !== local[k]) { if (local[k] == null) { applyFlat(k, rf[k]); changed = true; } else needPush = true; }
        }
        if (changed) { while (data.loadouts.length < SLOTS) data.loadouts.push(blank()); snap = flat(); put('lo.data', data); }
      }
      const ro = remote && remote.owned;
      if (ro && Array.isArray(ro.ids) && (!owned || !owned.updated || ro.updated > owned.updated)) {
        owned = { ids: ro.ids.map(String), updated: ro.updated, total: ro.total, unmatched: ro.unmatched, sig: ro.sig };
        gmSet('lo.owned', JSON.stringify(owned)); ownedSet = new Set(owned.ids); changed = true;
        if (!catalog) { try { await loadCatalog(false); } catch (e) { /* the app shows its own catalog error */ } }
      } else if (owned && owned.updated && (!ro || owned.updated > ro.updated)) needPush = true;
      if (needPush) await gh('PATCH', '/gists/' + syncCfg.gist, { files: { [SYNC_FILE]: { content: payload() } } });
      syncState.last = Date.now(); put('lo.syncLast', syncState.last);
      if (changed && open && !modalMount.firstChild) render();
      if (changed && modalMount.firstChild && typeof modalRedraw === 'function') modalRedraw();
    } catch (e) { syncState.err = e.message; }
    syncState.busy = false;
    if (syncAgain) { syncAgain = false; return syncNow(false); }
    if (open) render();
  }
  function schedulePush() { if (!syncCfg) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => syncNow(false), 2500); }
  afterSave = schedulePush; onOwnedSaved = schedulePush;
  let modalRedraw = null;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && syncCfg) syncNow(false); });
  setInterval(() => { if (document.visibilityState === 'visible' && syncCfg && !syncState.busy) syncNow(false); }, 60000);
  function syncLabel() {
    if (!syncCfg) return 'Sync phone & PC';
    if (syncState.busy) return 'Syncing...';
    if (syncState.err) return 'Sync problem';
    return syncState.last ? 'Synced ' + ago(new Date(syncState.last).toISOString()) : 'Sync';
  }
  function syncModal() {
    if (syncCfg) {
      modal('small', h('h3', {}, 'Sync phone & PC'),
        h('p', {}, 'Connected to GitHub as ' + (syncCfg.login || 'you') + '. Ratings, season tags, hidden styles, loadouts and your locker list are kept in one private gist, and every device you connect with a token merges into it. When the same thing was changed on two devices, the newer change wins.'),
        syncState.err && h('div', { className: 'note bad', css: 'margin:0' }, 'Last sync failed: ' + syncState.err),
        h('p', {}, syncState.last ? 'Last synced ' + ago(new Date(syncState.last).toISOString()) + '.' : 'Not synced yet.'),
        h('div', { className: 'row2' },
          h('button', { className: 'btn main', onclick: async () => { closeModal(); await syncNow(true); status(syncState.err ? 'Sync failed: ' + syncState.err : 'Synced.', !!syncState.err); } }, 'Sync now'),
          h('button', { className: 'btn', onclick: () => { closeModal(); disconnectSync(); status('This device is no longer syncing. Your data here and in the gist is unchanged.'); } }, 'Stop syncing on this device'),
          h('button', { className: 'btn', onclick: closeModal }, 'Close')),
        h('p', { css: 'font-size:12.5px' }, 'To cut off access completely, delete the token on GitHub under Settings, Developer settings, Personal access tokens.'));
      return;
    }
    const tok = h('input', { type: 'password', autocomplete: 'off', spellcheck: false, placeholder: 'Paste your GitHub token here', 'aria-label': 'GitHub token', css: 'width:100%' });
    const msg = h('p', { css: 'min-height:1.4em' });
    const btn = h('button', { className: 'btn main', onclick: async () => {
      if (!tok.value.trim()) { msg.textContent = 'Paste the token first.'; return; }
      btn.disabled = true; msg.textContent = 'Connecting...';
      try { await connectSync(tok.value); closeModal(); status(syncState.err ? 'Connected, but the first sync failed: ' + syncState.err : 'Sync is on. Do the same on your other device with the same token.', !!syncState.err); render(); }
      catch (e) { btn.disabled = false; msg.textContent = 'Could not connect: ' + e.message + '.'; }
    } }, 'Connect');
    modal('small', h('h3', {}, 'Sync phone & PC'),
      h('p', {}, 'Your phone and PC share ratings, season tags, loadouts and your locker list through one private gist on your GitHub account.'),
      h('ol', { css: 'margin:0;padding-left:20px;color:#c9ced8' },
        h('li', {}, 'Open ', h('a', { href: 'https://github.com/settings/tokens/new?scopes=gist&description=Fortnite%20loadout%20organizer', target: '_blank', rel: 'noopener', css: 'color:#ffd84a' }, 'GitHub\'s new token page'), ' (sign in if asked). Only "gist" is ticked already.'),
        h('li', {}, 'Pick an expiration, press Generate token at the bottom, and copy the token.'),
        h('li', {}, 'Paste it below and press Connect. Then do the same on your other device with the same token.')),
      tok, msg,
      h('div', { className: 'row2' }, btn, h('button', { className: 'btn', onclick: closeModal }, 'Cancel')),
      h('p', { css: 'font-size:12.5px' }, 'The token stays inside Tampermonkey on this device and can only read and write gists. It is never shown again, and you can delete it on GitHub at any time.'));
  }

  // ---------- Derived info ----------
  let ownedSet = new Set(owned ? owned.ids : []);
  function usage() {
    const u = {};
    data.loadouts.forEach((l, i) => Object.values(l.items).forEach(id => { (u[id] = u[id] || []).push(i); }));
    return u;
  }
  const item = id => (catalog && catalog[id]) || null;
  const ownedOf = kinds => [...ownedSet].map(item).filter(x => x && kinds.includes(x.k));
  const label = (l, i) => l.name || (item(l.items.outfit) ? item(l.items.outfit).n : 'Loadout ' + (i + 1));

  // ---------- Interface ----------
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const CSS = `
  :host{all:initial}*{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
  button,input,select,textarea{font:inherit;color:inherit}button{cursor:pointer;border:0;background:none}
  :focus-visible{outline:2px solid #ffd84a;outline-offset:2px}
  .launch{position:fixed;right:20px;bottom:20px;z-index:2147483646;background:#ffd84a;color:#17181d;font-weight:700;font-size:15px;padding:12px 18px;border-radius:8px;box-shadow:0 6px 22px #0009}
  .app{position:fixed;inset:0;z-index:2147483646;background:#14161b;color:#eceef2;font-size:14px;line-height:1.4;display:grid;grid-template-rows:auto 1fr}
  .top{display:flex;flex-wrap:wrap;gap:10px;align-items:center;padding:12px 18px;border-bottom:1px solid #2b2f38}
  h1{font-size:19px;margin:0}.nums{color:#a9afbb;font-variant-numeric:tabular-nums}.nums b{color:#fff}.grow{flex:1}
  .btn{background:#262a33;border-radius:6px;padding:7px 12px;font-weight:600}.btn:hover{background:#333844}.btn.main{background:#ffd84a;color:#17181d}.btn:disabled{opacity:.45;cursor:default}
  .note{margin:0 18px;padding:9px 13px;border-radius:6px;background:#1d3427;color:#c5f0d3}.note.bad{background:#43211f;color:#ffd3cd}.note{margin-bottom:8px}.newbar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:#2b2a1a;color:#ffe9a0}
  .new{position:absolute;top:4px;left:4px;background:#ffd84a;color:#17181d;font-size:10px;font-weight:800;border-radius:3px;padding:1px 5px}
  .cols{display:grid;grid-template-columns:330px 1fr;min-height:0}
  .side{border-right:1px solid #2b2f38;display:flex;flex-direction:column;min-height:0}
  .side .tools{padding:10px;display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid #2b2f38}
  input[type=search],input[type=text],input[type=number],select{background:#1e2129;border:1px solid #343945;border-radius:6px;padding:7px 9px}
  .side input[type=search]{flex:1;min-width:120px}
  .list{overflow:auto;flex:1}
  .row{display:flex;gap:9px;align-items:center;width:100%;text-align:left;padding:6px 10px;border-bottom:1px solid #1f2229}
  .row:hover{background:#1c1f26}.row[aria-current=true]{background:#2a2f3a}
  .num{width:34px;color:#8a909c;font-variant-numeric:tabular-nums;font-size:12px}
  .thumb{width:38px;height:38px;border-radius:5px;flex:none;background:#262a33;overflow:hidden}.thumb img{width:100%;height:100%;object-fit:cover}
  .rn{flex:1;min-width:0}.rn b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:600}
  .rn span{font-size:12px;color:#8a909c}.empty .rn b{color:#6c727e;font-weight:400}
  .warn{color:#ffb4aa}
  .ed{overflow:auto;padding:16px 22px 60px}
  .head{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:6px}.head input[type=text]{font-size:17px;font-weight:700;min-width:240px}
  .tags input{width:100%;max-width:520px;margin-top:4px}
  h2{font-size:13px;text-transform:uppercase;letter-spacing:.06em;color:#a9afbb;margin:20px 0 8px}
  .tiles{display:flex;flex-wrap:wrap;gap:10px}
  .tile{width:104px;border-radius:8px;background:#1e2129;border:2px solid #2b2f38;text-align:left;overflow:hidden}
  .tile:hover{border-color:#ffd84a}
  .pic{height:84px;position:relative;display:grid;place-items:center;color:#59606e;font-size:26px}
  .pic img{width:100%;height:100%;object-fit:contain}
  .tl{padding:5px 7px;font-size:11.5px;line-height:1.25;min-height:42px}.tl small{display:block;color:#8a909c;font-size:10.5px;text-transform:uppercase;letter-spacing:.04em}
  .rate{position:absolute;bottom:4px;left:4px;background:#000c;color:#ffd84a;font-size:11px;font-weight:800;border-radius:3px;padding:1px 5px}
  .chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
  .chip{border-radius:14px;padding:5px 12px;background:#262a33;font-weight:600;font-size:12.5px;color:#c9ced8}.chip:hover{background:#333844}
  .chip[aria-pressed=true]{color:#17181d}
  .rcard{display:grid;grid-template-columns:280px 1fr;gap:20px;align-items:start}
  .rimg{width:280px;height:280px;border-radius:10px;overflow:hidden;display:grid;place-items:center;position:relative}.rimg img{width:100%;height:100%;object-fit:contain}
  .rname{font-size:22px;font-weight:800;margin:0}.rsub{color:#a9afbb;margin:2px 0 14px}
  .ghead{grid-column:1/-1;font-weight:800;color:#ffd84a;margin:8px 0 0;font-size:14px}
  .stiles{display:flex;flex-wrap:wrap;gap:8px}
  .stile{width:92px;border-radius:8px;background:#1e2129;border:2px solid #2b2f38;text-align:left;overflow:hidden;padding:0}.stile:hover{border-color:#5a6070}
  .stile[aria-pressed=true]{border-color:#ffd84a}
  .stile .sp{display:block;height:64px;background:#262a33}.stile .sp img{width:100%;height:100%;object-fit:contain}
  .stile .sn{display:block;padding:3px 6px 0;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .stile .sr{display:block;padding:0 6px 4px;font-size:11px;color:#ffd84a}
  .srow{display:flex;align-items:center;gap:12px;margin:2px 0 8px;flex-wrap:wrap}
  .stars{display:flex;gap:2px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;width:max-content;-webkit-tap-highlight-color:transparent}
  .stars:focus-visible{outline:2px solid #ffd84a;outline-offset:4px;border-radius:6px}
  .star{position:relative;font-size:46px;line-height:1;width:1em;height:1em;color:#3a404d}
  .star i{display:block;width:1em;text-align:center;font-style:normal}
  .star .f{position:absolute;left:0;top:0;height:100%;overflow:hidden;color:#ffd84a}
  .slabel{font-weight:800;font-size:18px;color:#ffd84a;min-width:5.5em}
  .rimg img{cursor:zoom-in}
  .viewer{position:fixed;inset:0;z-index:2147483647;background:rgba(8,9,12,.94);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;cursor:zoom-out}
  .viewer img{max-width:100%;max-height:calc(100% - 40px);object-fit:contain}.viewer p{color:#a9afbb;margin:10px 0 0;font-size:13px}
  .rbtns{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px}
  .rbtn{width:44px;height:44px;border-radius:8px;background:#262a33;font-weight:800;font-size:17px}.rbtn:hover{background:#3a404d}.rbtn.on{background:#ffd84a;color:#17181d}
  .keys{color:#8a909c;font-size:12.5px;margin-top:10px}
  .btn.warnb{background:#43211f;color:#ffd3cd}
  .badge{position:absolute;top:4px;right:4px;background:#000c;color:#ffd84a;font-size:10.5px;font-weight:700;border-radius:3px;padding:1px 5px}
  .modal{position:fixed;inset:0;background:#000b;display:grid;place-items:center;z-index:2147483647;padding:18px;color:#eceef2;font-size:14px;line-height:1.4}
  .box{background:#1b1e25;border-radius:10px;padding:18px;width:min(980px,100%);max-height:92vh;display:flex;flex-direction:column;gap:10px}
  .box.small{width:min(520px,100%)}.box h3{margin:0;font-size:17px}.box p{margin:0;color:#b9bfca}
  .pick{overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));grid-auto-rows:max-content;align-content:start;gap:9px;padding:2px;flex:1 1 auto;min-height:0}
  .pick .tile{width:auto;min-height:128px}.match{border-color:#5fd08a}
  textarea{width:100%;height:220px;background:#1e2129;border:1px solid #343945;border-radius:6px;padding:8px}
  .row2{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
  label.ck{display:flex;gap:6px;align-items:center;color:#c9ced8}
  .stat{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
  .stat div{background:#1e2129;border-radius:6px;padding:8px 10px;font-size:12.5px;color:#a9afbb}.stat b{display:block;color:#fff;font-size:16px}
  .start{max-width:640px;margin:40px auto;padding:0 20px}.start h2{font-size:18px;color:#fff;text-transform:none;letter-spacing:0}
  .start li{margin:6px 0;color:#c9ced8}
  @media(max-width:760px){.cols{grid-template-columns:1fr}.side{max-height:40vh}}
  @media(max-width:700px){
    .launch{right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 96px);font-size:16px;padding:14px 18px}
    .modal{padding:0;place-items:stretch}
    .box,.box.small{width:100%;max-height:none;height:100%;border-radius:0;overflow:auto;padding:14px 14px 28px}
    .box .row2>select{flex:1 1 40%;min-width:0}
    input,select,textarea{font-size:16px!important}
    .rcard{grid-template-columns:1fr;gap:12px}.rimg{width:100%;height:min(40vh,340px)}
    .star{font-size:60px}.stars{gap:4px}.slabel{font-size:20px}
    .rname{font-size:20px}.rsub{margin-bottom:8px}
    .rbtns{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.rbtn{width:auto;height:54px;font-size:20px}
    .chip{padding:9px 14px;font-size:14px}.stile{width:84px}
    .btn{padding:10px 13px}.top{padding:10px 12px}.top h1{font-size:17px}
    .pick{grid-template-columns:repeat(auto-fill,minmax(96px,1fr))}}
  @media(hover:none){.keys{font-size:0}.keys::before{content:'Slide across the stars to rate. Tap the picture to see it full size. Swipe left or right to change skins. Tap a style to rate it.';font-size:12.5px}}`;
  try { const s = new CSSStyleSheet(); s.replaceSync(CSS); root.adoptedStyleSheets = [s]; }
  catch (e) { const st = document.createElement('style'); st.textContent = CSS; root.append(st); }
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'css') el.style.cssText = v;
      else if (k in el && k !== 'list') el[k] = v;
      else el.setAttribute(k, v);
    }
    el.append(...kids.flat(Infinity).filter(x => x != null && x !== false));
    return el;
  }
  const mount = h('div'), modalMount = h('div');
  root.append(mount, modalMount);
  function attach() { if (!host.isConnected) (document.body || document.documentElement).append(host); }

  let pending = null, listOrder = 'slot';
  let open = false, sel = 0, q = '', filter = 'all', notice = null, busy = false;
  function status(t, bad) { notice = { t, bad }; if (open) render(); }
  function img(it, cls) {
    if (!it || !it.img) return h('span', {}, '+');
    const i = h('img', { src: it.img, alt: '', loading: 'lazy', className: cls || '' });
    i.addEventListener('error', () => i.replaceWith(h('span', { css: 'font-size:11px;padding:4px;text-align:center' }, it.n)));
    return i;
  }

  async function openApp() {
    open = true; render();
    if (!catalog) {
      try { busy = true; await loadCatalog(false); notice = null; }
      catch (e) { status('Could not load the cosmetics catalog from fortnite-api.com (' + e.message + '). Check that Tampermonkey allowed the connection, then press Reload catalog.', true); }
      busy = false;
    }
    if (pending) await pending;
    const p = lockerParam(START_URL);
    if (p && (!owned || owned.sig !== p.slice(-40))) await doImport(p);
    ownedSet = new Set(owned ? owned.ids : []);
    render();
  }
  async function doImport(param) {
    busy = true; render();
    try {
      const o = await importLocker(param);
      ownedSet = new Set(o.ids);
      status(summary(o, placeNew(o.added)));
    } catch (e) { status('That locker link could not be read (' + e.message + ').', true); }
    busy = false; render();
  }

  function ago(t) {
    const m = Math.round((Date.now() - Date.parse(t)) / 60000);
    if (m < 2) return 'just now'; if (m < 60) return m + ' min ago';
    const hr = Math.round(m / 60); if (hr < 36) return hr + ' hr ago';
    return Math.round(hr / 24) + ' days ago';
  }
  function summary(o, placed) {
    if (!o.added.length) return 'Locker updated: ' + o.ids.length + ' cosmetics, nothing new since last time.';
    let t = o.added.length + ' new cosmetic' + (o.added.length === 1 ? '' : 's') + ' since last time.';
    if (placed.outfits) t += ' ' + placed.outfits + ' new outfit' + (placed.outfits === 1 ? ' was' : 's were') + ' put in empty loadouts.';
    if (placed.extras) t += ' ' + placed.extras + ' matching set item' + (placed.extras === 1 ? ' was' : 's were') + ' added to loadouts.';
    return t;
  }
  const newIds = () => get('lo.new', []).filter(id => ownedSet.has(id) && item(id));

  // ---------- Getting new items through Fortnite.gg Companion ----------
  const want = () => Date.now() - get('lo.want', 0) < 15 * 60e3;
  function getNew() {
    const imp = document.getElementById('ibtn'), con = document.getElementById('lbtn');
    put('lo.quiet', false);
    if (imp && !imp.disabled) { put('lo.want', Date.now()); imp.click(); status('Importing your locker through Fortnite.gg Companion...'); return; }
    if (con) { put('lo.want', Date.now()); con.click(); status('Approve the Epic sign-in in the tab that opened. Your import starts by itself afterwards.'); return; }
    status('Fortnite.gg Companion is not showing its Import Locker button on this page. Install it, or open fortnite.gg/locker, then try again.', true);
  }
  let clicked = false, connectClicked = false, conSeen = 0, impSeen = 0;
  const STALE_HOURS = 12;
  function watchCompanion() {
    // The bookmark fortnite.gg/locker#get-new starts an update by itself.
    if (/^#get-?new$/i.test(location.hash)) { put('lo.want', Date.now()); put('lo.quiet', false); history.replaceState(null, '', location.pathname + location.search); }
    function check() {
      const imp = document.getElementById('ibtn'), con = document.getElementById('lbtn');
      if (con && !conSeen) conSeen = Date.now();
      if (imp && !impSeen) impSeen = Date.now();
      const impReady = imp && !imp.disabled && Date.now() - impSeen > 1000;
      // Already signed in to Epic through the Companion and the locker here is old: refresh it quietly.
      if (!want() && !clicked && impReady && get('lo.autoCheck', true) && owned && Date.now() - Date.parse(owned.updated) > STALE_HOURS * 36e5) { put('lo.want', Date.now()); put('lo.quiet', true); }
      if (want() && !connectClicked && !imp && con && Date.now() - conSeen > 1000) { connectClicked = true; con.click(); status('Approve the Epic sign-in. If no Epic page opened, use the Companion\'s "Login page didn\'t open? Click here" link.'); }
      if (want() && !clicked && impReady) { clicked = true; imp.click(); status('Importing your locker through Fortnite.gg Companion...'); }
      const m = document.getElementById('smodal'), url = m && m.dataset.url;
      if (url && m.dataset.lastSeen !== url) {
        m.dataset.lastSeen = url;
        const pr = lockerParam(url);
        if (pr && (!owned || owned.sig !== pr.slice(-40))) {
          const fromButton = want() && !get('lo.quiet', false); put('lo.want', 0); put('lo.quiet', false);
          doImport(pr).then(() => { if (fromButton && !open) openApp(); });
        }
      }
    }
    check();
    let ticks = 0;
    const timer = setInterval(() => { if (want() || ++ticks < 5) check(); if (ticks > 900) clearInterval(timer); }, 1000);
    new MutationObserver(check).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-url', 'disabled'] });
  }

  function render() {
    if (!open) {
      const n = newIds().length;
      mount.replaceChildren(h('button', { className: 'launch', onclick: openApp }, 'Loadout organizer' + (n ? ' \u2022 ' + n + ' new' : '')));
      return;
    }
    const keepList = mount.querySelector('.list'), keepEd = mount.querySelector('.ed');
    const ls = keepList ? keepList.scrollTop : 0, es = keepEd ? keepEd.scrollTop : 0;
    const typing = root.activeElement && root.activeElement.matches('input[type=search],input[type=text]') ? root.activeElement.dataset.f : null;
    const pos = typing ? root.activeElement.selectionStart : 0;

    const u = usage();
    const outfits = catalog ? ownedOf(['outfit']) : [];
    const usedOutfits = outfits.filter(o => u[o.i.toLowerCase()]).length;
    const filled = data.loadouts.filter(l => l.items.outfit).length;
    const top = h('div', {},
      h('div', { className: 'top' },
        h('h1', {}, 'Loadout organizer'),
        h('span', { className: 'nums' }, h('b', {}, filled + ' / ' + SLOTS), ' loadouts set, ', h('b', {}, String(outfits.length - usedOutfits)), ' of ', h('b', {}, String(outfits.length)), ' outfits unused', owned ? ', locker read ' + ago(owned.updated) : ''),
        h('span', { className: 'grow' }),
        h('button', { className: 'btn main', disabled: busy, onclick: getNew }, 'Get new items'),
        h('button', { className: 'btn', disabled: busy, onclick: () => rateModal('outfit') }, 'Rate skins'),
        h('button', { className: 'btn', disabled: busy, onclick: unusedModal }, 'Unused outfits'),
        h('button', { className: 'btn', disabled: busy || !outfits.length, onclick: autoFillModal }, 'Auto-fill empty'),
        h('button', { className: 'btn', disabled: busy, onclick: lockerModal }, 'Update locker'),
        h('button', { className: 'btn' + (syncState.err ? ' warnb' : ''), onclick: syncModal }, syncLabel()),
        h('button', { className: 'btn', disabled: busy, onclick: backupModal }, 'Backup'),
        h('button', { className: 'btn', onclick: () => { open = false; render(); } }, 'Close')),
      notice && h('div', { className: 'note' + (notice.bad ? ' bad' : ''), role: 'status' }, notice.t),
      newIds().length > 0 && h('div', { className: 'note newbar' }, h('span', {}, newIds().length + ' new cosmetics are marked NEW in the pickers.'),
        h('button', { className: 'btn', onclick: newModal }, 'See what\'s new'),
        h('button', { className: 'btn', onclick: () => { put('lo.new', []); render(); } }, 'Clear NEW marks')));

    if (!owned || !ownedSet.size) {
      mount.replaceChildren(h('div', { className: 'app' }, top, h('div', { className: 'start' },
        h('h2', {}, 'First, load your locker'),
        h('ol', {},
          h('li', {}, 'On fortnite.gg/locker, press Get new items above. It runs Fortnite.gg Companion\'s import, and the organizer picks up the result by itself.'),
          h('li', {}, 'Or run generator_fixed.py. The page it opens is read automatically.'),
          h('li', {}, 'Or press Update locker and paste a locker link you saved.')),
        h('p', { css: 'color:#a9afbb' }, 'Each time you import again, your locker here updates. Your loadouts stay as they are.'),
        h('p', { css: 'color:#a9afbb' }, 'Already set up on another device? Press the Sync button above and paste your token, and your locker comes over from there.'))));
      return;
    }

    // Left: the 200 loadouts
    const qq = q.toLowerCase();
    const rows = data.loadouts.map((l, i) => ({ l, i })).filter(({ l, i }) => {
      if (filter === 'empty' && l.items.outfit) return false;
      if (filter === 'set' && !l.items.outfit) return false;
      if (filter === 'problem' && !problems(l).length) return false;
      if (filter.startsWith('season:') && !(l.tags || []).includes(filter.slice(7))) return false;
      if (!qq) return true;
      const hay = [label(l, i), ...(l.tags || []), ...Object.values(l.items).map(id => (item(id) || {}).n || '')].join(' ').toLowerCase();
      return hay.includes(qq) || String(i + 1) === qq;
    });
    if (listOrder === 'rating') rows.sort((a, b) => outfitScore(b.l) - outfitScore(a.l) || a.i - b.i);
    const side = h('div', { className: 'side' },
      h('div', { className: 'tools' },
        h('input', { type: 'search', placeholder: 'Search loadouts, tags, items', 'aria-label': 'Search loadouts', value: q, 'data-f': 'q', oninput: e => { q = e.target.value; render(); } }),
        h('select', { 'aria-label': 'Show', onchange: e => { filter = e.target.value; render(); } },
          [['all', 'All 200'], ['set', 'Set up'], ['empty', 'Empty'], ['problem', 'Needs attention'], ...SEASONS.map(t => ['season:' + t, t])].map(([v, t]) => h('option', { value: v, selected: filter === v }, t))),
        h('select', { 'aria-label': 'Order', onchange: e => { listOrder = e.target.value; render(); } },
          [['slot', 'Slot order'], ['rating', 'Best rated first']].map(([v, t]) => h('option', { value: v, selected: listOrder === v }, t))),
        listOrder === 'rating' && h('button', { className: 'btn', css: 'width:100%', onclick: reorderModal }, 'Make this the slot order')),
      h('div', { className: 'list' }, rows.map(({ l, i }) => {
        const o = item(l.items.outfit), pr = problems(l), n = Object.keys(l.items).length;
        return h('button', { className: 'row' + (o ? '' : ' empty'), 'aria-current': String(i === sel), onclick: () => { sel = i; render(); } },
          h('span', { className: 'num' }, '#' + (i + 1)),
          h('span', { className: 'thumb' }, o && img(o)),
          h('span', { className: 'rn' }, h('b', {}, o || l.name ? label(l, i) : 'Empty'),
            h('span', { className: pr.length ? 'warn' : '' }, pr.length ? pr[0] : [outfitScore(l) ? '\u2605' + starText(outfitScore(l) - 0.5) : '', n ? n + (n === 1 ? ' item' : ' items') : '', (l.tags || []).join(', ')].filter(Boolean).join(' \u00b7 '))));
      })));

    // Right: the selected loadout
    const l = data.loadouts[sel];
    const ed = h('div', { className: 'ed' },
      h('div', { className: 'head' },
        h('span', { className: 'num', css: 'font-size:15px;width:auto' }, '#' + (sel + 1)),
        h('input', { type: 'text', placeholder: label(l, sel), 'aria-label': 'Loadout name', value: l.name, 'data-f': 'name', oninput: e => { l.name = e.target.value; save(); render(); } }),
        h('button', { className: 'btn', disabled: !l.items.outfit, onclick: () => { const n = fillFromSet(l); save(); status(n ? n + ' matching items added from the outfit\'s set.' : 'No unused matching items from this outfit\'s set.'); } }, 'Fill from set'),
        h('button', { className: 'btn', onclick: () => moveModal(sel) }, 'Move or copy'),
        h('button', { className: 'btn', disabled: !Object.keys(l.items).length && !l.name, onclick: () => clearModal(sel) }, 'Clear')),
      h('div', { className: 'chips', role: 'group', 'aria-label': 'Season tags' }, SEASONS.map(t => seasonChip(l.tags || (l.tags = []), t, () => { save(); render(); })),
        (l.tags || []).filter(t => !SEASONS.includes(t)).map(t => h('button', { className: 'chip', title: 'Remove this old tag', onclick: () => { l.tags = l.tags.filter(x => x !== t); save(); render(); } }, t + ' \u00d7'))),
      SECTIONS.map(([sec, list]) => [h('h2', {}, sec), h('div', { className: 'tiles' }, list.map(([key]) => tile(l, key, u)))]));

    mount.replaceChildren(h('div', { className: 'app' }, top, h('div', { className: 'cols' }, side, ed)));
    mount.querySelector('.list').scrollTop = ls; mount.querySelector('.ed').scrollTop = es;
    if (typing) { const f = root.querySelector('[data-f="' + typing + '"]'); if (f) { f.focus(); try { f.setSelectionRange(pos, pos); } catch (e) { /* select box */ } } }
  }

  function problems(l) {
    const p = [];
    for (const [k, id] of Object.entries(l.items)) {
      if (!item(id)) p.push(SLOT[k].label + ' is no longer in the catalog');
      else if (!ownedSet.has(id)) p.push((item(id).n) + ' is not in your locker');
    }
    return p;
  }

  function tile(l, key, u) {
    const s = SLOT[key], id = l.items[key], it = item(id);
    const st = id && l.styles && l.styles[key] ? styleById(id, l.styles[key]) : null;
    const others = id && u[id] ? u[id].filter(i => i !== sel) : [];
    return h('button', { className: 'tile', title: it ? it.n + (others.length ? ' (also in #' + others.map(i => i + 1).join(', #') + ')' : '') : 'Choose ' + s.label, onclick: () => pickModal(key) },
      h('div', { className: 'pic', css: it ? 'background:linear-gradient(160deg,' + (RARITY[it.r] || '#4a5261') + ',#1a1c22)' : '' }, img(st && st.img ? Object.assign({}, it, { img: st.img }) : it),
        others.length > 0 && h('span', { className: 'badge' }, '\u00d7' + (others.length + 1)), id && starBadge(id, st && st.key)),
      h('div', { className: 'tl' + (id && !ownedSet.has(id) ? ' warn' : '') }, h('small', {}, s.label), it ? it.n : '', st && h('small', { css: 'color:#ffd84a;text-transform:none;letter-spacing:0' }, st.n)));
  }

  // ---------- Set matching and auto-fill ----------
  function fillFromSet(l) {
    const o = item(l.items.outfit); if (!o || !o.s) return 0;
    const u = usage(); let added = 0;
    if (!ownedSet.size) return 0;
    for (const key of SET_FILL) {
      if (l.items[key]) continue;
      const opts = ownedOf(SLOT[key].kinds).filter(x => x.s === o.s && !Object.values(l.items).includes(x.i.toLowerCase()));
      opts.sort((a, b) => (u[a.i.toLowerCase()] ? 1 : 0) - (u[b.i.toLowerCase()] ? 1 : 0));
      if (opts.length) { assignItem(l, key, opts[0].i.toLowerCase()); added++; }
    }
    return added;
  }
  // New cosmetics go into empty slots by themselves, when that setting is on.
  function placeNew(added) {
    const res = { outfits: 0, extras: 0 };
    if (!get('lo.autoAdd', true) || !added.length) return res;
    const u = usage();
    const outs = sortOutfits(added.map(item).filter(x => x && x.k === 'outfit' && !u[x.i.toLowerCase()]), 'newest');
    for (const o of outs) {
      const l = data.loadouts.find(x => !x.items.outfit && !x.name);
      if (!l) break;
      setOutfit(l, o.i.toLowerCase()); fillFromSet(l); res.outfits++;
    }
    // A new back bling, pickaxe and so on joins loadouts whose outfit is from the same set, in an empty slot only.
    const extras = added.map(item).filter(x => x && x.s && x.k !== 'outfit');
    data.loadouts.forEach(l => {
      const o = item(l.items.outfit); if (!o || !o.s) return;
      for (const x of extras) {
        if (x.s !== o.s) continue;
        const key = SET_FILL.find(k => SLOT[k].kinds.includes(x.k) && !l.items[k]);
        if (key) { assignItem(l, key, x.i.toLowerCase()); res.extras++; }
      }
    });
    save();
    return res;
  }

  function sortOutfits(list, how) {
    const rank = { mythic: 6, legendary: 5, epic: 4, rare: 3, uncommon: 2, common: 1 };
    if (how === 'rating') return list.sort((a, b) => score(b.i.toLowerCase()) - score(a.i.toLowerCase()) || b.a.localeCompare(a.a));
    if (how === 'newest') return list.sort((a, b) => b.a.localeCompare(a.a));
    if (how === 'oldest') return list.sort((a, b) => a.a.localeCompare(b.a));
    if (how === 'rarity') return list.sort((a, b) => (rank[b.r] || 0) - (rank[a.r] || 0) || a.n.localeCompare(b.n));
    if (how === 'set') return list.sort((a, b) => (a.s || '\uffff').localeCompare(b.s || '\uffff') || a.n.localeCompare(b.n));
    return list.sort((a, b) => a.n.localeCompare(b.n));
  }

  // ---------- Dialogs ----------
  const closeModal = () => modalMount.replaceChildren();
  function modal(cls, ...kids) {
    modalMount.replaceChildren(h('div', { className: 'modal', onclick: e => { if (e.target === e.currentTarget) closeModal(); } },
      h('div', { className: 'box ' + cls, role: 'dialog', 'aria-modal': 'true' }, ...kids)));
    const f = modalMount.querySelector('input,textarea,button'); if (f) f.focus();
  }
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalMount.firstChild) closeModal(); }, true);

  function pickModal(key) {
    const s = SLOT[key], l = data.loadouts[sel], u = usage(), outfit = item(l.items.outfit);
    let pq = '', hide = key === 'outfit', order = 'best', season = '';
    const grid = h('div', { className: 'pick' }), info = h('p', {});
    const all = ownedOf(s.kinds), fresh = new Set(newIds());
    function draw() {
      const qq = pq.toLowerCase();
      let list = all.filter(x => (!qq || (x.n + ' ' + x.s + ' ' + x.sr).toLowerCase().includes(qq)) && seasonMatch(x.i.toLowerCase(), season) && !(hide && (u[x.i.toLowerCase()] || []).some(i => i !== sel)));
      const setOf = outfit && outfit.s;
      const isNew = x => fresh.has(x.i.toLowerCase()) ? 1 : 0;
      const rt = x => score(x.i.toLowerCase());
      if (order === 'newest') list.sort((a, b) => b.a.localeCompare(a.a));
      else if (order === 'name') list.sort((a, b) => a.n.localeCompare(b.n));
      else if (order === 'unrated') list = list.filter(x => !rating(x.i.toLowerCase())).sort((a, b) => b.a.localeCompare(a.a));
      else list.sort((a, b) => ((setOf && b.s === setOf) - (setOf && a.s === setOf)) || (isNew(b) - isNew(a)) || (rt(b) - rt(a)) || b.a.localeCompare(a.a));
      info.textContent = list.length + ' of ' + all.length + ' owned.' + (setOf && key !== 'outfit' ? ' Items from the ' + setOf + ' set come first.' : '') + (list.length > 400 ? ' Showing the first 400, so search to narrow it.' : '');
      grid.replaceChildren(...list.slice(0, 400).map(x => {
        const id = x.i.toLowerCase(), used = (u[id] || []).filter(i => i !== sel);
        return h('button', { className: 'tile' + (setOf && x.s === setOf && key !== 'outfit' ? ' match' : ''), title: x.n + (x.s ? ' (' + x.s + ' set)' : '') + (used.length ? ', in #' + used.map(i => i + 1).join(', #') : ''),
          onclick: () => { assignItem(l, key, id, season); save(); closeModal(); render(); } },
          h('div', { className: 'pic', css: 'background:linear-gradient(160deg,' + (RARITY[x.r] || '#4a5261') + ',#1a1c22)' }, img(x), fresh.has(id) && h('span', { className: 'new' }, 'NEW'), used.length > 0 && h('span', { className: 'badge' }, 'in ' + used.length), starBadge(id)),
          h('div', { className: 'tl' }, x.n));
      }));
    }
    const curStyles = l.items[key] ? stylesOf(l.items[key]) : [];
    const styleRow = h('div', { className: 'chips' });
    function drawStyles() {
      const cur = l.styles && l.styles[key];
      styleRow.replaceChildren(h('span', { css: 'color:#a9afbb;align-self:center;margin-right:4px' }, 'Style for ' + item(l.items[key]).n + ':'),
        h('button', { className: 'chip', 'aria-pressed': String(!cur), css: !cur ? 'background:#ffd84a' : '', onclick: () => { if (l.styles) delete l.styles[key]; save(); drawStyles(); render(); } }, 'Default' + (rating(l.items[key]) ? ' \u2605' + starText(rating(l.items[key])) : '')),
        ...curStyles.map(x => h('button', { className: 'chip', 'aria-pressed': String(cur === x.key), css: cur === x.key ? 'background:#ffd84a' : '', title: x.c,
          onclick: () => { (l.styles || (l.styles = {}))[key] = x.key; save(); drawStyles(); render(); } }, x.n + (rating(x.key) ? ' \u2605' + starText(rating(x.key)) : ''))));
    }
    if (curStyles.length) drawStyles();
    modal('', h('h3', {}, 'Choose ' + s.label + ' for #' + (sel + 1)), curStyles.length > 0 && styleRow,
      h('div', { className: 'row2' },
        h('input', { type: 'search', placeholder: 'Search by name, set or series', 'aria-label': 'Search', css: 'flex:1', oninput: e => { pq = e.target.value; draw(); } }),
        h('select', { 'aria-label': 'Sort', onchange: e => { order = e.target.value; draw(); } },
          [['best', 'Best match, then rating'], ['newest', 'Newest'], ['name', 'A to Z'], ['unrated', 'Not rated yet']].map(([v, t]) => h('option', { value: v }, t))),
        seasonSelect(season, v => { season = v; draw(); }),
        h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: hide, onchange: e => { hide = e.target.checked; draw(); } }), 'Hide ones used in other loadouts'),
        l.items[key] && h('button', { className: 'btn', onclick: () => { removeItem(l, key); save(); closeModal(); render(); } }, 'Remove'),
        h('button', { className: 'btn', onclick: closeModal }, 'Cancel')),
      info, grid);
    draw();
  }

  function unusedModal() {
    const u = usage();
    let how = 'rating', season = '';
    const grid = h('div', { className: 'pick' }), info = h('p', {});
    function draw() {
      const list = sortOutfits(ownedOf(['outfit']).filter(o => !u[o.i.toLowerCase()] && seasonMatch(o.i.toLowerCase(), season)), how);
      info.textContent = list.length + ' owned outfits' + (season ? ' (' + (season === 'none' ? 'no season yet' : season) + ')' : '') + ' are not in any loadout. Click one to put it in the next empty slot.';
      grid.replaceChildren(...list.slice(0, 500).map(o => h('button', { className: 'tile', title: o.n,
        onclick: () => {
          const i = data.loadouts.findIndex(x => !x.items.outfit);
          if (i < 0) { status('All 200 loadouts already have an outfit.', true); closeModal(); return; }
          setOutfit(data.loadouts[i], o.i.toLowerCase(), season); save(); sel = i; closeModal(); render();
        } }, h('div', { className: 'pic', css: 'background:linear-gradient(160deg,' + (RARITY[o.r] || '#4a5261') + ',#1a1c22)' }, img(o), starBadge(o.i.toLowerCase())), h('div', { className: 'tl' }, o.n))));
    }
    modal('', h('h3', {}, 'Unused outfits'),
      h('div', { className: 'row2' }, h('select', { 'aria-label': 'Sort', onchange: e => { how = e.target.value; draw(); } },
        [['rating', 'Highest rated first'], ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['rarity', 'Rarity'], ['set', 'By set'], ['name', 'A to Z']].map(([v, t]) => h('option', { value: v }, t))),
        seasonSelect(season, v => { season = v; draw(); }),
        h('button', { className: 'btn', onclick: closeModal }, 'Close')), info, grid);
    draw();
  }

  // Season filter shared by the pickers and the rating screen: '' any, 'none' untagged, or a season.
  // An item matches a season when the skin or any of its styles is tagged for it.
  function seasonMatch(id, f) {
    if (!f) return true;
    const looks = [null, ...stylesOf(id).map(x => x.key)];
    if (f === 'none') return looks.every(k => !ownTags(k || id).length);
    return looks.some(k => tagsOf(id, k).includes(f));
  }
  const seasonSelect = (cur, on) => h('select', { 'aria-label': 'Season', onchange: e => on(e.target.value) },
    [['', 'Any season'], ...SEASONS.map(t => [t, t]), ['none', 'No season yet']].map(([v, t]) => h('option', { value: v, selected: v === cur }, t)));
  // Ratings are stored as 1 to 10 points and shown as 5 stars with half stars (7 points = 3.5 stars).
  const starText = n => (n % 2 ? (n / 2).toFixed(1) : String(n / 2));
  function starBadge(id, styleK) { const n = styleK && rating(styleK) ? rating(styleK) : score(id); return n ? h('span', { className: 'rate' }, '\u2605' + starText(Math.round(n))) : null; }
  // Five stars you tap or slide a finger across. Each half star is one point.
  function starInput(cur, commit) {
    const stars = [0, 1, 2, 3, 4].map(() => { const f = h('span', { className: 'f' }, h('i', {}, '\u2605')); return { el: h('span', { className: 'star' }, h('i', {}, '\u2605'), f), f }; });
    const label = h('span', { className: 'slabel' });
    const wrap = h('div', { className: 'stars', role: 'slider', tabindex: '0', 'aria-label': 'Rating in stars', 'aria-valuemin': '1', 'aria-valuemax': '10' }, stars.map(x => x.el));
    const show = v => {
      stars.forEach((x, i) => { x.f.style.width = (Math.max(0, Math.min(2, v - 2 * i)) * 50) + '%'; });
      label.textContent = v ? starText(v) + (v === 2 ? ' star' : ' stars') : 'Not rated';
      wrap.setAttribute('aria-valuenow', String(v || 0)); wrap.setAttribute('aria-valuetext', label.textContent);
    };
    const at = e => { const b = wrap.getBoundingClientRect(); return Math.max(1, Math.min(10, Math.ceil((e.clientX - b.left) / b.width * 10))); };
    let down = false, v = cur;
    wrap.addEventListener('pointerdown', e => { down = true; try { wrap.setPointerCapture(e.pointerId); } catch (x) { /* fine */ } v = at(e); show(v); e.preventDefault(); });
    wrap.addEventListener('pointermove', e => { if (down) { v = at(e); show(v); } });
    wrap.addEventListener('pointerup', () => { if (!down) return; down = false; commit(v); });
    wrap.addEventListener('pointercancel', () => { down = false; v = cur; show(cur); });
    show(cur);
    return h('div', { className: 'srow' }, wrap, label);
  }
  function outfitScore(l) {
    if (!l.items.outfit) return 0;
    const st = l.styles && l.styles.outfit;
    return (st && rating(st) ? rating(st) : rating(l.items.outfit) || score(l.items.outfit)) + 0.5;
  }
  function seasonChip(list, t, after) {
    const on = list.includes(t);
    return h('button', { className: 'chip', 'aria-pressed': String(on), css: on ? 'background:' + SEASON_COLOR[t] : '',
      onclick: () => { const i = list.indexOf(t); if (i >= 0) list.splice(i, 1); else list.push(t); after(); } }, t);
  }

  function viewer(src, name) {
    const v = h('div', { className: 'viewer', role: 'dialog', 'aria-label': name, onclick: () => v.remove() },
      h('img', { src, alt: name }), h('p', {}, name + '  \u00b7  tap anywhere to close'));
    root.append(v);
  }

  const RATE_KINDS = [['outfit', 'Outfits'], ['backpack', 'Back blings'], ['pickaxe', 'Pickaxes'], ['glider', 'Gliders'], ['emote', 'Emotes'], ['wrap', 'Wraps'], ['body', 'Cars']];
  function rateModal(kind) {
    let show = 'unrated', season = '', list = [], idx = 0, active = null, view = 'card', confirmReset = false;   // active: a style key, or null for the default look
    const body = h('div', {}), prog = h('span', { className: 'nums' });
    const big = x => x.img.replace(/\/smallicon\.png$/, '/featured.png');   // the full-body render, when Epic has one
    function rebuild() {
      list = sortOutfits(ownedOf([kind]), 'newest').filter(x => {
        const id = x.i.toLowerCase();
        if (!seasonMatch(id, season)) return false;
        if (show === 'all') return true;
        if (show === 'unrated') return !rating(id);
        if (show === 'rated') return score(id) > 0;
        return score(id) >= +show;
      });
      if (show !== 'all' && show !== 'unrated') list.sort((a, b) => score(b.i.toLowerCase()) - score(a.i.toLowerCase()));
      idx = 0; active = null; draw();
    }
    const go = d => { idx = Math.max(0, Math.min(idx + d, list.length)); active = null; draw(); };
    function rate(n) {
      const x = list[idx]; if (!x) return;
      if (active) { data.ratings[active] = n; save(); draw(); return; }   // a style: stay on this skin
      data.ratings[x.i.toLowerCase()] = n; save(); go(1);
    }
    function noStyle() {
      if (!active) return;
      data.noStyle[active] = true; delete data.ratings[active];
      data.loadouts.forEach(l => { if (l.styles) for (const k in l.styles) if (l.styles[k] === active) delete l.styles[k]; });
      active = null; save(); draw();
    }
    function resetAll() {
      data.ratings = {}; save(); confirmReset = false; view = 'card'; show = 'unrated';
      const sel2 = modalMount.querySelector('select[aria-label=Show]'); if (sel2) sel2.value = 'unrated';
      rebuild(); status('All ratings were reset. Season tags and hidden styles were kept.');
    }
    function drawGrid() {
      const groups = [];
      for (let n = 10; n >= 1; n--) groups.push([n, list.filter(x => Math.round(score(x.i.toLowerCase())) === n)]);
      groups.push([0, list.filter(x => !score(x.i.toLowerCase()))]);
      const shown = groups.filter(([, g]) => g.length);
      body.replaceChildren(
        h('p', { css: 'margin:0 0 10px' }, 'Click any skin to open it and change its rating or styles.'),
        h('div', { className: 'pick', css: 'max-height:66vh' }, shown.length ? shown.map(([n, g]) => [
          h('div', { className: 'ghead' }, n ? '\u2605 ' + starText(n) + '  \u00b7  ' + g.length : 'Not rated  \u00b7  ' + g.length),
          ...g.map(x => { const id = x.i.toLowerCase(); return h('button', { className: 'tile', title: x.n, onclick: () => { view = 'card'; idx = list.indexOf(x); active = null; draw(); } },
            h('div', { className: 'pic', css: 'background:linear-gradient(160deg,' + (RARITY[x.r] || '#4a5261') + ',#1a1c22)' }, img(x), starBadge(id)),
            h('div', { className: 'tl' }, x.n)); })]) : h('p', {}, 'Nothing here. Try another filter.')));
    }
    function draw() {
      const all = ownedOf([kind]), done = all.filter(x => rating(x.i.toLowerCase())).length, total = Object.keys(data.ratings).length;
      prog.replaceChildren(h('b', {}, done + ' / ' + all.length), ' rated');
      viewBtn.textContent = view === 'grid' ? 'One at a time' : 'Grid view';
      resetBtn.disabled = !total;
      if (confirmReset) {
        body.replaceChildren(h('div', { className: 'note bad', css: 'margin:10px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
          'Reset all ' + total + ' ratings? This clears every skin and style rating. Your season tags, hidden styles and loadouts stay as they are.',
          h('button', { className: 'btn main', onclick: resetAll }, 'Reset ratings'),
          h('button', { className: 'btn', onclick: () => { confirmReset = false; draw(); } }, 'Cancel')));
        return;
      }
      if (view === 'grid') { drawGrid(); return; }
      const x = list[idx];
      if (!x) {
        body.replaceChildren(h('p', { css: 'padding:30px 0;text-align:center' }, list.length ? 'That\'s all of them. Nice work.' : 'Nothing here. Try another filter.'));
        return;
      }
      const id = x.i.toLowerCase(), styles = stylesOf(id), st = active ? styles.find(y => y.key === active) : null;
      if (active && !st) active = null;
      const target = st ? st.key : id, cur = rating(target), seasons = data.seasons[target] || (data.seasons[target] = []);
      const inherited = st && !seasons.length ? ownTags(id) : [];
      const src = st && st.img ? st.img : big(x), pic = h('img', { src, alt: '' });
      pic.addEventListener('error', () => {
        const icon = x.img.replace(/\/smallicon\.png$/, '/icon.png');
        if (/featured\.png$/.test(pic.src) && icon !== x.img) pic.src = icon; else if (pic.src !== x.img) pic.src = x.img;
      });
      pic.addEventListener('click', () => viewer(pic.src, st ? x.n + ' (' + st.n + ')' : x.n));
      const styleTile = (key, name, imgSrc) => h('button', { className: 'stile', 'aria-pressed': String((active || null) === key), title: 'Rate the ' + name + ' look',
        onclick: () => { active = key; draw(); } },
        h('span', { className: 'sp' }, imgSrc ? h('img', { src: imgSrc, alt: '', loading: 'lazy' }) : ''), h('span', { className: 'sn' }, name), h('span', { className: 'sr' }, (rating(key || id) ? '\u2605' + starText(rating(key || id)) : 'not rated') + (ownTags(key || id).length ? ' \u00b7 ' + ownTags(key || id).map(t => t.slice(0, 3)).join(' ') : '')));
      body.replaceChildren(h('div', { className: 'rcard' },
        h('div', { className: 'rimg', css: 'background:linear-gradient(160deg,' + (RARITY[x.r] || '#4a5261') + ',#1a1c22)' }, x.img ? pic : x.n),
        h('div', {},
          h('p', { className: 'rname' }, x.n),
          h('p', { className: 'rsub' }, [x.r.charAt(0).toUpperCase() + x.r.slice(1), x.s ? x.s + ' set' : '', x.sr].filter(Boolean).join(' \u00b7 ') + ' \u00b7 ' + (idx + 1) + ' of ' + list.length),
          h('p', { className: 'rsub', css: st ? 'color:#ffd84a;margin-bottom:6px' : 'margin-bottom:6px' }, st ? 'Rating the ' + st.n + ' style' : 'Rating the skin'),
          starInput(cur, n => rate(n)),
          styles.length > 0 && [h('h2', {}, 'Styles (optional)'),
            h('div', { className: 'stiles' }, styleTile(null, 'Default', x.img), ...styles.map(y => styleTile(y.key, y.n, y.img)))],
          h('h2', {}, st ? 'Seasons for the ' + st.n + ' style' : 'Seasons for this skin'),
          inherited.length > 0 && h('p', { css: 'margin:0 0 4px;color:#8a909c;font-size:12.5px' }, 'Untagged, so it counts as ' + inherited.join(', ') + ' like the skin. Tag it to give it its own seasons.'),
          h('div', { className: 'chips' }, SEASONS.map(t => seasonChip(seasons, t, () => { save(); draw(); }))),
          h('div', { className: 'row2', css: 'margin-top:16px' },
            h('button', { className: 'btn', disabled: idx === 0, onclick: () => go(-1) }, '\u2190 Back'),
            h('button', { className: 'btn', onclick: () => go(1) }, active ? 'Next skin \u2192' : 'Skip \u2192'),
            st && h('button', { className: 'btn', onclick: noStyle }, 'I don\'t have this style'),
            cur > 0 && h('button', { className: 'btn', onclick: () => { delete data.ratings[target]; save(); draw(); } }, 'Clear rating')),
          h('p', { className: 'keys' }, 'Tap or slide across the stars; each half star counts. Tap the picture to see it full size. Swipe left or right below the stars to change skins. Keys 1 to 9 and 0 set half stars (5 is 2.5 stars, 0 is 5 stars). Rating the skin moves to the next one. Rating a style keeps you on the same skin. With a style selected, season tags go on that style. Left and right arrows change skins. W, C, P, S and F toggle Winter, Christmas, Spring, Summer and Fall.'))));
    }
    const onKey = ev => {
      if (!modalMount.contains(body)) { document.removeEventListener('keydown', onKey, true); return; }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const tgt = ev.composedPath()[0] || ev.target;
      if (/^(SELECT|TEXTAREA)$/.test(tgt.tagName) || (tgt.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(tgt.type))) return;
      const k = ev.key.toLowerCase(), x = list[idx];
      if (view === 'grid' || confirmReset) return;
      if (/^[0-9]$/.test(k)) rate(k === '0' ? 10 : +k);
      else if (k === 'arrowright') go(1);
      else if (k === 'arrowleft') go(-1);
      else if (k === 'x' && active) noStyle();
      else if (x && k.length === 1 && 'wcpsf'.includes(k)) {
        const t = { w: 'Winter', c: 'Christmas', p: 'Spring', s: 'Summer', f: 'Fall' }[k], id = active || x.i.toLowerCase(), l = data.seasons[id] || (data.seasons[id] = []);
        const i = l.indexOf(t); if (i >= 0) l.splice(i, 1); else l.push(t); save(); draw();
      } else return;
      ev.preventDefault(); ev.stopPropagation();
    };
    document.addEventListener('keydown', onKey, true);
    modalRedraw = () => { if (modalMount.contains(body)) draw(); };
    let t0 = null;
    body.addEventListener('touchstart', e => { const t = e.touches[0]; t0 = t && !(e.target.closest && e.target.closest('.stars')) ? { x: t.clientX, y: t.clientY } : null; }, { passive: true });
    body.addEventListener('touchend', e => {
      const t = e.changedTouches[0]; if (!t0 || !t || view !== 'card' || confirmReset) return;
      const dx = t.clientX - t0.x, dy = t.clientY - t0.y; t0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) go(dx < 0 ? 1 : -1);
    }, { passive: true });
    const viewBtn = h('button', { className: 'btn', onclick: () => {
      view = view === 'grid' ? 'card' : 'grid';
      if (view === 'grid' && show === 'unrated') { show = 'rated'; const sl = modalMount.querySelector('select[aria-label=Show]'); if (sl) sl.value = 'rated'; rebuild(); }
      draw(); } }, 'Grid view');
    const resetBtn = h('button', { className: 'btn', onclick: () => { confirmReset = true; draw(); } }, 'Reset ratings');
    modal('', h('div', { className: 'row2' }, h('h3', { css: 'margin-right:auto' }, 'Rate skins'), prog,
        h('select', { 'aria-label': 'What to rate', onchange: ev => { kind = ev.target.value; rebuild(); } }, RATE_KINDS.map(([v, t]) => h('option', { value: v, selected: v === kind }, t))),
        h('select', { 'aria-label': 'Show', onchange: ev => { show = ev.target.value; rebuild(); } },
          [['unrated', 'Not rated yet'], ['rated', 'Rated'], ['all', 'All'], ['8', '4 stars and up'], ['5', '2.5 stars and up']].map(([v, t]) => h('option', { value: v }, t))),
        seasonSelect(season, v => { season = v; rebuild(); }),
        viewBtn, resetBtn,
        h('label', { className: 'ck', title: 'Show a style row on skins that have styles, and pick styles in loadouts' }, h('input', { type: 'checkbox', checked: useStyles(), onchange: ev => { put('lo.useStyles', ev.target.checked); active = null; draw(); } }), 'Styles'),
        h('button', { className: 'btn main', onclick: () => { closeModal(); render(); } }, 'Done')),
      body);
    rebuild();
  }

  function reorderModal() {
    modal('small', h('h3', {}, 'Reorder all 200 slots by rating?'),
      h('p', {}, 'Loadouts move so your highest rated outfits get the lowest slot numbers, with empty slots at the end. Nothing inside a loadout changes. Your slot numbers in Fortnite will no longer match until you redo them there, so download a backup first if you want a way back.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => {
        const order = data.loadouts.map((l, i) => ({ l, i })).sort((a, b) => outfitScore(b.l) - outfitScore(a.l) || a.i - b.i).map(x => x.l);
        data.loadouts = order; save(); sel = 0; listOrder = 'slot'; closeModal(); status('Slots reordered by rating.'); render();
      } }, 'Reorder'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
  }

  function newModal() {
    const u = usage(), list = newIds().map(item).sort((a, b) => a.k.localeCompare(b.k) || a.n.localeCompare(b.n));
    const slotFor = (l, x) => SECTIONS.flatMap(([, ls]) => ls).find(([k, , kinds]) => kinds.includes(x.k) && !l.items[k]);
    modal('', h('h3', {}, 'New since your last update'),
      h('p', {}, 'Click an outfit to put it in the next empty loadout. Click anything else to add it to the loadout you have open (#' + (sel + 1) + ').'),
      h('div', { className: 'pick' }, list.map(x => {
        const id = x.i.toLowerCase(), used = u[id] || [];
        return h('button', { className: 'tile', title: x.n + (used.length ? ', in #' + used.map(i => i + 1).join(', #') : ''), onclick: () => {
          if (x.k === 'outfit') {
            const i = data.loadouts.findIndex(l => !l.items.outfit && !l.name);
            if (i < 0) { status('All 200 loadouts already have an outfit.', true); closeModal(); return; }
            setOutfit(data.loadouts[i], id); fillFromSet(data.loadouts[i]); sel = i;
          } else {
            const l = data.loadouts[sel], slot = slotFor(l, x) || SECTIONS.flatMap(([, ls]) => ls).find(([, , kinds]) => kinds.includes(x.k));
            assignItem(l, slot[0], id);
          }
          save(); closeModal(); render();
        } }, h('div', { className: 'pic', css: 'background:linear-gradient(160deg,' + (RARITY[x.r] || '#4a5261') + ',#1a1c22)' }, img(x), used.length > 0 && h('span', { className: 'badge' }, 'in ' + used.length)),
          h('div', { className: 'tl' }, h('small', {}, (SECTIONS.flatMap(([, ls]) => ls).find(([, , kinds]) => kinds.includes(x.k)) || [, x.k])[1].replace(/ 1$/, '')), x.n));
      })),
      h('div', { className: 'row2' }, h('button', { className: 'btn', onclick: closeModal }, 'Close')));
  }

  function autoFillModal() {
    const empty = data.loadouts.filter(l => !l.items.outfit).length;
    const u = usage(), unused = ownedOf(['outfit']).filter(o => !u[o.i.toLowerCase()]).length;
    const n = Math.min(empty, unused);
    let how = 'rating', withSet = true;
    modal('small', h('h3', {}, 'Auto-fill ' + n + ' empty loadouts'),
      h('p', {}, 'Each empty loadout gets one of your unused outfits. Loadouts you already set up are not touched.'),
      h('div', { className: 'row2' }, 'Order:', h('select', { 'aria-label': 'Order', onchange: e => { how = e.target.value; } },
        [['rating', 'Highest rated first'], ['newest', 'Newest outfits first'], ['oldest', 'Oldest first'], ['rarity', 'Rarity'], ['set', 'Grouped by set'], ['name', 'A to Z']].map(([v, t]) => h('option', { value: v }, t)))),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: true, onchange: e => { withSet = e.target.checked; } }), 'Also add matching back bling, pickaxe, glider and more from each outfit\'s set'),
      h('div', { className: 'row2' }, h('button', { className: 'btn main', disabled: !n, onclick: () => {
        const list = sortOutfits(ownedOf(['outfit']).filter(o => !u[o.i.toLowerCase()]), how);
        let k = 0;
        data.loadouts.forEach(l => { if (!l.items.outfit && k < list.length) { setOutfit(l, list[k++].i.toLowerCase()); if (withSet) fillFromSet(l); } });
        save(); closeModal(); status(k + ' loadouts filled. Use Backup first next time if you want a way back.'); render();
      } }, 'Fill ' + n), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
  }

  function moveModal(i) {
    const to = h('input', { type: 'number', min: 1, max: SLOTS, value: i + 2 > SLOTS ? 1 : i + 2, 'aria-label': 'Slot number', css: 'width:90px' });
    const act = (mode) => {
      const j = parseInt(to.value, 10) - 1;
      if (!(j >= 0 && j < SLOTS) || j === i) return;
      const a = data.loadouts[i];
      if (mode === 'swap') { data.loadouts[i] = data.loadouts[j]; data.loadouts[j] = a; }
      else data.loadouts[j] = JSON.parse(JSON.stringify(a));
      save(); sel = j; closeModal(); render();
    };
    modal('small', h('h3', {}, 'Move or copy #' + (i + 1)),
      h('p', {}, 'Swap trades places with the loadout in that slot. Copy overwrites that slot with this loadout.'),
      h('div', { className: 'row2' }, 'Slot #', to),
      h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => act('swap') }, 'Swap'), h('button', { className: 'btn', onclick: () => act('copy') }, 'Copy over'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
  }
  function clearModal(i) {
    modal('small', h('h3', {}, 'Clear #' + (i + 1) + '?'), h('p', {}, 'This empties the name, tags and every item in this loadout.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => { data.loadouts[i] = blank(); save(); closeModal(); render(); } }, 'Clear'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
  }

  function lockerModal() {
    const ta = h('textarea', { placeholder: 'https://fortnite.gg/my-locker?items=...', 'aria-label': 'Locker link', css: 'height:110px' });
    const o = owned;
    const kinds = catalog ? [['Outfits', ['outfit']], ['Back blings', ['backpack']], ['Pickaxes', ['pickaxe']], ['Gliders', ['glider']], ['Emotes and more', ['emote', 'emoji', 'spray', 'toy']], ['Wraps', ['wrap']], ['Car parts', ['body', 'decal', 'wheel', 'trail', 'boost']], ['Instruments', ['guitar', 'bass', 'drum', 'mic', 'keytar', 'aura']]] : [];
    modal('small', h('h3', {}, 'Your locker'),
      o ? h('p', {}, 'Last read ' + new Date(o.updated).toLocaleString() + '.') : h('p', {}, 'No locker loaded yet.'),
      kinds.length > 0 && o && h('div', { className: 'stat' }, kinds.map(([t, k]) => h('div', {}, h('b', {}, String(ownedOf(k).length)), t))),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: get('lo.autoAdd', true), onchange: e => put('lo.autoAdd', e.target.checked) }),
        'When new cosmetics come in, put new outfits in empty loadouts and add new set items to loadouts with that outfit'),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: useStyles(), onchange: e => { put('lo.useStyles', e.target.checked); render(); } }),
        'Use styles: rate each style of a skin separately and pick a style for each loadout slot'),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: get('lo.autoCheck', true), onchange: e => put('lo.autoCheck', e.target.checked) }),
        'If the Companion is still signed in to Epic and this locker is over ' + STALE_HOURS + ' hours old, refresh it by itself when I open fortnite.gg/locker'),
      h('p', {}, 'Quickest update: bookmark fortnite.gg/locker#get-new. Opening that bookmark starts the whole update, so all you do is approve the Epic sign-in.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn', onclick: async e => { try { await navigator.clipboard.writeText('https://fortnite.gg/locker#get-new'); e.target.textContent = 'Copied'; } catch (x) { e.target.textContent = 'fortnite.gg/locker#get-new'; } } }, 'Copy bookmark link')),
      h('p', {}, 'Get new items runs Fortnite.gg Companion\'s import for you. You can also paste a locker link here:'),
      ta,
      h('div', { className: 'row2' },
        h('button', { className: 'btn main', onclick: async () => { const p = lockerParam(ta.value); if (!p) { status('That is not a fortnite.gg locker link with items in it.', true); closeModal(); return; } closeModal(); await doImport(p); } }, 'Read link'),
        h('button', { className: 'btn', onclick: async () => { closeModal(); busy = true; try { await loadCatalog(true); status('Catalog reloaded.'); } catch (e) { status('Catalog reload failed (' + e.message + ').', true); } busy = false; render(); } }, 'Reload catalog'),
        h('button', { className: 'btn', onclick: closeModal }, 'Close')));
  }

  function backupModal() {
    const text = data.loadouts.map((l, i) => {
      const parts = Object.entries(l.items).map(([k, id]) => { const st = l.styles && l.styles[k] ? styleById(id, l.styles[k]) : null; return SLOT[k].label + ': ' + ((item(id) || {}).n || id) + (st ? ' (' + st.n + ')' : ''); });
      return parts.length || l.name ? '#' + (i + 1) + ' ' + label(l, i) + ((l.tags || []).length ? ' [' + l.tags.join(', ') + ']' : '') + '\n   ' + parts.join(' | ') : null;
    }).filter(Boolean).join('\n');
    const file = h('input', { type: 'file', accept: '.json,application/json', css: 'display:none' });
    file.addEventListener('change', async () => {
      try {
        const j = JSON.parse(await file.files[0].text());
        if (!j || !Array.isArray(j.loadouts)) throw new Error('not a loadout backup');
        const ls = j.loadouts.slice(0, SLOTS).map(x => ({ name: String(x.name || ''), tags: Array.isArray(x.tags) ? x.tags.map(String) : [], items: Object.fromEntries(Object.entries(x.items || {}).filter(([k]) => SLOT[k]).map(([k, v]) => [k, String(v).toLowerCase()])), styles: Object.fromEntries(Object.entries(x.styles || {}).filter(([k]) => SLOT[k]).map(([k, v]) => [k, String(v).toLowerCase()])) }));
        while (ls.length < SLOTS) ls.push(blank());
        data.loadouts = ls;
        if (j.ratings && typeof j.ratings === 'object') data.ratings = Object.fromEntries(Object.entries(j.ratings).filter(([, v]) => v >= 1 && v <= 10).map(([k, v]) => [k.toLowerCase(), Math.round(v)]));
        if (j.noStyle && typeof j.noStyle === 'object') data.noStyle = Object.fromEntries(Object.keys(j.noStyle).map(k => [k.toLowerCase(), true]));
        if (j.seasons && typeof j.seasons === 'object') data.seasons = Object.fromEntries(Object.entries(j.seasons).map(([k, v]) => [k.toLowerCase(), (Array.isArray(v) ? v : []).filter(t => SEASONS.includes(t))]));
        save(); closeModal(); status('Backup restored.'); render();
      } catch (e) { closeModal(); status('That file could not be restored (' + e.message + ').', true); }
    });
    modal('', h('h3', {}, 'Backup and printout'),
      h('p', {}, 'Download a backup file to keep your plan safe or move it to another browser. The text below is a readable list to follow while you set loadouts up in Fortnite.'),
      h('textarea', { readOnly: true, value: text || 'No loadouts set up yet.', 'aria-label': 'Loadout list' }),
      h('div', { className: 'row2' },
        h('button', { className: 'btn main', onclick: () => {
          const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ version: 2, exported: new Date().toISOString(), loadouts: data.loadouts, ratings: data.ratings, seasons: data.seasons, noStyle: data.noStyle }, null, 1)], { type: 'application/json' })), download: 'fortnite-loadouts.json' });
          root.append(a); a.click(); a.remove();
        } }, 'Download backup'),
        h('button', { className: 'btn', onclick: () => file.click() }, 'Restore from file'), file,
        h('button', { className: 'btn', onclick: async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch (x) { root.querySelector('textarea').select(); } } }, 'Copy list'),
        h('button', { className: 'btn', onclick: closeModal }, 'Close')));
  }

  const ready = () => { attach(); render(); watchCompanion(); if (syncCfg) syncNow(false); if (/^#organizer$/i.test(location.hash)) openApp(); };
  window.addEventListener('hashchange', () => { if (/^#organizer$/i.test(location.hash) && !open) openApp(); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready, { once: true }); else ready();
  // A fresh locker link in the address bar is read in the background, so the organizer is current next time it opens.
  pending = (async () => {
    const p = lockerParam(START_URL);
    if (!p) { await syncSaved(want()); return; }
    if (owned && owned.sig === p.slice(-40)) return;
    try {
      await loadCatalog(false);
      const o = await importLocker(p);
      ownedSet = new Set(o.ids);
      notice = { t: summary(o, placeNew(o.added)) };
      if (o.added.length && want()) { put('lo.want', 0); if (!open) openApp(); }
    } catch (e) { notice = { t: 'Could not read the locker in this link (' + e.message + ').', bad: true }; }
    render();
  })();
  }
})();

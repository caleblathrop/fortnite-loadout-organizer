// ==UserScript==
// @name         Fortnite Loadout Organizer (fortnite.gg)
// @namespace    personal.loadout.organizer
// @version      6.7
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
      const keys = GM.listValues ? await GM.listValues() : ['lo.data', 'lo.rev', 'lo.syncWait', 'lo.colors', 'lo.matchParts', 'lo.beforeMatch', 'lo.ggStyles', 'lo.owned', 'lo.catalog', 'lo.sync', 'lo.syncLast', 'lo.new', 'lo.autoAdd', 'lo.autoCheck', 'lo.useStyles', 'lo.myLockerId', 'lo.view', 'lo.at', 'lo.recent', 'lo.want', 'lo.quiet'];
      for (const k of keys) { const v = await GM.getValue(k); if (v != null) CACHE[k] = v; }
    } catch (e) { showStartError(e); return; }
    start();
  })();

  function main() {

  const SLOTS = 200;
  const CATALOG_DAYS = 3;
  const API = 'https://fortnite-api.com/v2/cosmetics/', BANNERS = 'https://fortnite-api.com/v1/banners?language=en';

  // ---------- What a loadout holds ----------
  const SECTIONS = [
    ['Character', [['outfit', 'Outfit', ['outfit']], ['backpack', 'Back Bling', ['backpack']], ['pickaxe', 'Pickaxe', ['pickaxe']],
      ['glider', 'Glider', ['glider']], ['kicks', 'Kicks', ['shoe']], ['contrail', 'Contrail', ['contrail']], ['aura', 'Aura', ['aura']]]],
    ['Emotes', [1, 2, 3, 4, 5, 6, 7, 8].map(n => ['emote' + n, 'Emote ' + n, ['emote', 'emoji', 'spray', 'toy']])],
    ['Sidekick', [['sidekick', 'Sidekick', ['sidekick']]]],
    ['Wraps', [1, 2, 3, 4, 5, 6, 7].map(n => ['wrap' + n, 'Wrap ' + n, ['wrap']])],
    ['Lobby', [['banner', 'Banner Icon', ['banner']], ['music', 'Music', ['music']], ['loading', 'Loading Screen', ['loadingscreen']]]],
    ['Sports Car', [['body', 'Body', ['body']], ['decal', 'Decal', ['decal']], ['wheels', 'Wheels', ['wheel']], ['trail', 'Trail', ['trail']], ['boost', 'Boost', ['boost']]]],
    ['SUV / Truck', [['suvbody', 'SUV Body', ['body']], ['suvdecal', 'SUV Decal', ['decal']], ['suvwheels', 'SUV Wheels', ['wheel']], ['suvtrail', 'SUV Trail', ['trail']], ['suvboost', 'SUV Boost', ['boost']]]],
    ['Instruments', [['bass', 'Bass', ['bass']], ['guitar', 'Guitar', ['guitar']], ['drums', 'Drums', ['drum']], ['keytar', 'Keytar', ['keytar']],
      ['mic', 'Microphone', ['mic']]]]
  ];
  const SLOT = {};
  SECTIONS.forEach(([sec, list]) => list.forEach(([key, label, kinds]) => { SLOT[key] = { key, label, kinds, sec }; }));
  const slotName = k => SLOT[k] ? SLOT[k].label : k;
  const SET_FILL = ['backpack', 'pickaxe', 'glider', 'kicks', 'contrail', 'sidekick', 'wrap1', 'emote1', 'music', 'loading', 'banner'];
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
  const SEASON_COLOR = { Winter: '#7cc4f2', Christmas: '#f07b7b', Spring: '#7fd27f', Summer: '#f5c04a', Fall: '#e08a3c' };
  const rating = id => data.ratings[id] || 0;
  // A loadout with no tags picks up the seasons you gave its outfit.
  data.noStyle = data.noStyle || {};      // style keys you said you don't have
  data.skipped = data.skipped || {};      // item id -> when you skipped it while rating
  data.ranks = data.ranks || {};          // 'Fall all' -> { n, keys (best first), rest, at }: finished rankings
  data.swaps = data.swaps || {};          // swap look -> what it replaces: a skin's id (any style), 'id|' (its default look), a style key, or '' for nothing
  data.shuffle = data.shuffle || null;    // { slot, min, who }: the loadout that shuffles your favorites
  data.favs = data.favs || {};            // outfit id -> 1: ticked off as a favorite in Fortnite
  data.extra = data.extra || {};          // look -> 1: a variant you like enough to compete for a slot of its own
  data.out = data.out || {};              // outfit id -> 1: you don't want it in a slot
  data.pal = data.pal || {};              // car item -> its palette, for the ones you corrected (see carPalette)
  data.got = data.got || {};              // item -> when it first showed up in your locker, for items that came after the organizer
  data.fresh = data.fresh || {};          // new item -> 1 until you use it or skip it, then 0
  data.tailor = data.tailor || {};        // outfit id -> the season its look is set to now, for skins whose look changes by season. '1': marked but never worn, '': not marked
  data.mine = data.mine || {};            // gear id -> names of styles you added yourself
  data.fit = data.fit || {};              // 'winter>id' -> { look, note }: how that skin looks that season. Its items are in data.gear, under '@winter>id'
  data.gear = data.gear || {};            // look -> { at, name, items, styles }: what a skin had when it last left your loadouts
  data.duels = data.duels || {};          // 'a~b' -> which one you picked
  data.archive = data.archive || {};      // 'Spring 2027' -> { season, year, saved, loadouts }. A winter has the year it starts in: 'Winter 2026' is 26-27
  data.seasonal = data.seasonal || null;  // { season, year, skip }: what slots 1 to 15 hold now
  // ---------- Styles (variants) ----------
  const STYLE_IMG = 'https://fortnite-api.com/images/cosmetics/br/';
  const nice = t => /^[^a-z]*$/.test(t) ? t.toLowerCase().replace(/(^|[\s\-/(])\S/g, m => m.toUpperCase()) : t;
  const styleKey = (id, c, t) => id + '|' + String(c).toLowerCase() + ':' + String(t).toLowerCase();
  // Styles can be turned off. With them off, everything works on the base skin only.
  let stylesOn = get('lo.useStyles', true);
  const useStyles = () => stylesOn;
  const setUseStyles = on => { stylesOn = on; put('lo.useStyles', on); };
  const NONE = [], styleCache = new WeakMap();   // built once per catalog entry
  function stylesOf(id) {
    if (!stylesOn) return NONE;
    const it = item(id); if (!it || !it.v) return NONE;
    let all = styleCache.get(it);
    if (!all) styleCache.set(it, all = it.v.flatMap(ch => ch.o.map(o => ({ key: styleKey(id, ch.c, o.t), c: nice(ch.c), n: nice(o.n), img: o.sw || !o.im ? '' : /^https?:/.test(o.im) ? o.im : STYLE_IMG + o.im, sw: o.sw ? o.im : '' }))));
    return all.some(x => data.noStyle[x.key]) ? all.filter(x => !data.noStyle[x.key]) : all;
  }
  // Gear (anything but outfits) can have several choices at once, like Style and Reactivity. A slot keeps them together: 'id|material:mat2&&id|parts:stage2'.
  const JOIN = '&&', isGear = id => { const it = item(id); return !!it && it.k !== 'outfit'; }, groupCache = new WeakMap();
  const groupsOf = id => { const a = listedGroups(id), b = colorsFor(id); return !b.length ? a : a.length ? [...a, ...b] : b; };
  function listedGroups(id) {
    const own = data.mine[id], it = item(id); if (!it || !it.v && !own) return NONE;
    if (own && own.length && it.k !== 'outfit') { const a = it.v ? listed(id, it) : NONE; return [...a, { name: a.length ? 'Added by you' : 'Style', first: 'Default', pic: '', list: own.map(n => ({ key: styleKey(id, 'own', n), c: 'Style', n, img: '', sw: '' })) }]; }
    return it.v ? listed(id, it) : NONE;
  }
  function listed(id, it) {
    let all = groupCache.get(it);
    if (!all) groupCache.set(it, all = it.v.map(ch => ({ name: nice(ch.l || ch.c).replace(/^./, m => m.toUpperCase()), first: ch.d ? nice(ch.d) : 'Default', pic: !ch.di ? '' : /^https?:/.test(ch.di) ? ch.di : STYLE_IMG + ch.di, list: ch.o.map(o => ({ key: styleKey(id, ch.c, o.t), c: nice(ch.l || ch.c), n: nice(o.n), img: o.sw || !o.im ? '' : /^https?:/.test(o.im) ? o.im : STYLE_IMG + o.im, sw: o.sw ? o.im : '' })) })));
    if (all.length > 1 && !all.named) {   // the same name in two choices, like Thorn as the top and the bottom blade: say which one
      const seen = {}; for (const g of all) for (const n of new Set([g.first, ...g.list.map(x => x.n)])) seen[n] = (seen[n] || 0) + 1;
      for (const g of all) for (const x of g.list) if (seen[x.n] > 1) x.full = g.name + ' ' + x.n;
      for (const g of all) for (const x of g.list) if (/^(on|off)$/i.test(x.n)) x.full = g.name + ' ' + x.n;
      all.named = true;
    }
    return all;
  }
  // ---------- Styles of instruments and cars ----------
  // The cosmetics catalog has no styles for these, but fortnite.gg's own item pages do: a row of numbered pictures, with the
  // name of the one on show. This reads the pages of the ones you own, once, and keeps the result on this device.
  // Up to number GG_SEEN, only these are listed there as having styles. Anything newer gets looked at too.
  const GG_KINDS = new Set(['guitar', 'bass', 'drum', 'mic', 'keytar', 'body']), GG_SEEN = 25906;
  const GG_STYLED = new Set('25325 24305 23898 23897 23899 23680 23681 23807 23808 23324 23266 22698 22700 22699 22594 22518 21922 21924 21923 21702 21703 21495 21562 21497 21040 21039 20340 20015 19599 19596 19601 19192 19193 18734 18731 18730 18728 17644 17643 17648 17645 17451 16250 16249 16262 15116 14646 12660 12659 12658 12076 11948 11507 11785 11784 11680 11496 11252 11250 11139 11147 11136 11129 11126 11133 11145 11141 23376 21199 15695 14856 12667'.split(' ').map(Number));
  let ggStyles = get('lo.ggStyles', null) || {}, ggBusy = null, ggAsk = null, ggNums = null, ggFail = 0, ggCat = null;   // id -> { n, at, v } with v null for none
  function ggApply() { for (const id in ggStyles) { const it = catalog && catalog[id], s = ggStyles[id]; if (it && s && s.v && (!it.v || it.gg && it.v !== s.v)) { it.v = s.v; it.gg = 1; groupCache.delete(it); styleCache.delete(it); } } }
  const ggWaiting = id => { const it = item(id), s = ggStyles[id]; return !!it && GG_KINDS.has(it.k) && (!it.v || !!it.gg) && !(s && (s.r === 2 || !s.v && !GG_STYLED.has(s.n)) && (s.v || s.n <= GG_SEEN || Date.now() - s.at < 14 * 864e5)); };   // r: read by groups, since 6.1
  // What one page says: its style pictures, in groups. Each group has a line above it like "Paint (Gold)": its name, and the style on show.
  function ggRead(html, num, n) {
    const doc = new DOMParser().parseFromString(html, 'text/html'), pics = {}, hints = {}, groups = [], tidy = t => String(t || '').replace(/\s+/g, ' ').trim().replace(/^\(|\)$/g, '').trim(); let last = null;
    for (const im of doc.querySelectorAll('img')) {
      const src = String(im.getAttribute('src') || im.getAttribute('data-src') || ''), m = src.match(new RegExp('/img/items/' + num + '/style-(\\d+)\\.')); if (!m || pics[+m[1]]) continue;
      const k = +m[1]; pics[k] = new URL(src, 'https://fortnite.gg/').href; let line = null, e = im;
      for (let i = 0; i < 5 && e && !line; i++, e = e.parentElement) { const p = e.previousElementSibling; if (p && p.tagName !== 'IMG' && !p.querySelector('img') && p.textContent.trim()) line = p; }
      for (const x of [im, im.parentElement]) for (const a of x ? x.attributes : []) if (!hints[k] && /^(title|alt|aria-label|data-(name|title|label|style-?name))$/.test(a.name) && /[a-z]/i.test(a.value) && a.value.length < 50) hints[k] = tidy(a.value);
      if (!groups.length || line !== last) { groups.push({ line, ks: [] }); last = line; }
      groups[groups.length - 1].ks.push(k);
    }
    for (const g of groups) {
      let label = '', name = ''; const p = g.line;
      if (p) {
        const kid = [...p.children].filter(x => x.textContent.trim()).pop(), all = p.textContent.replace(/\s+/g, ' ').trim(), own = kid && all !== kid.textContent.replace(/\s+/g, ' ').trim() ? kid.textContent : '', m = all.match(/^(.*?)\s*\((.*)\)$/);
        if (m) { label = m[1]; name = m[2]; } else if (own) { name = own; label = all.slice(0, all.lastIndexOf(own.replace(/\s+/g, ' ').trim())); } else { label = 'Style'; name = all; }
      }
      g.label = /\btier$/i.test(tidy(label)) ? 'Tier' : tidy(label) || 'Style'; g.name = tidy(name);
    }
    return { pics, hints, groups, tagged: !!doc.querySelector('a[href*="tag=styles"]') };
  }
  async function ggPage(num, n) {
    const r = await fetch('/cosmetics?id=' + num + (n > 1 ? '-' + n : ''), { credentials: 'include' }); if (!r.ok) throw new Error('HTTP ' + r.status);
    const t = await r.text(); if (!/style-1\.|ID:|<h1/i.test(t)) throw new Error('not an item page'); return ggRead(t, num, n);
  }
  // A plain color, not a picture of the item. Those are only good as a swatch.
  const ggFlat = url => new Promise(done => {
    const im = new Image(), stop = setTimeout(() => done(false), 8000);
    im.onload = () => { clearTimeout(stop); try { const c = document.createElement('canvas'); c.width = c.height = 10; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 10, 10); const d = g.getImageData(1, 1, 8, 8).data; let far = 0; for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) far = Math.max(far, Math.abs(d[i + j] - d[j])); done(far < 28); } catch (e) { done(false); } };
    im.onerror = () => { clearTimeout(stop); done(false); }; im.src = url;
  });
  async function ggLookUp(id) {
    const num = ggNums[id]; if (!num) { ggStyles[id] = { n: 1e9, at: Date.now(), r: 2, v: null }; return; }
    if (num <= GG_SEEN && !GG_STYLED.has(num)) { ggStyles[id] = { n: num, at: Date.now(), r: 2, v: null }; return; }
    const one = await ggPage(num, 1), v = [], it = item(id);
    for (const [gi, g] of one.groups.entries()) {
      const [k0, ...ks] = g.ks, o = [];
      for (const k of ks) {
        let n = one.hints[k] || '';
        // Only the first group's styles have a page that names them. A switch says itself what the other one is.
        if (!n && !gi) n = ((await ggPage(num, k)).groups[0] || {}).name;
        if (!n && ks.length === 1) n = /^on$/i.test(g.name) ? 'Off' : /^off$/i.test(g.name) ? 'On' : '';
        o.push(Object.assign({ t: 'gg' + k, n: n || 'Style ' + (g.ks.indexOf(k) + 1), im: one.pics[k] }, await ggFlat(one.pics[k]) && { sw: 1 }));
      }
      if (o.length) v.push(Object.assign({ c: 'Style', l: g.label, d: g.name || 'Default', o }, !await ggFlat(one.pics[k0]) && { di: one.pics[k0] }));
    }
    // Marked there as having styles but without any pictures: James's ESP Snakebyte, Kirk's "Greeny" and The Grand Olympus. All three have this one choice.
    if (!v.length && one.tagged && it && it.k !== 'body') v.push({ c: 'Style', l: 'Style', d: 'Default', o: [{ t: 'nofx', n: 'No Idle FX', im: '' }] });
    ggStyles[id] = { n: num, at: Date.now(), r: 2, v: v.length ? v : null };
  }
  // Goes through what's still missing, a couple at a time. Runs while the organizer is open; whatever is left goes next time.
  // ask: { id, then } for one that's needed right now.
  function ggWork(ask) {
    if (ask) ggAsk = ask;
    if (catalog && catalog !== ggCat) { ggCat = catalog; ggApply(); }
    if (ggBusy) return ggBusy;
    if (!catalog || !ownedSet.size || ggFail > 2) return null;
    const left = [...ownedSet].filter(ggWaiting); if (!left.length) return null;
    return ggBusy = (async () => {
      try {
        if (!ggNums) { const r = await fetch('/api/items.json', { credentials: 'include' }), j = r.ok ? await r.json() : {}; ggNums = {}; for (const k in j) ggNums[k.toLowerCase()] = +j[k]; }
        let found = 0; const run = async () => { while (left.length && ggFail < 3) { const at = ggAsk ? left.indexOf(ggAsk.id) : -1, id = left.splice(at > 0 ? at : 0, 1)[0];
          try { await ggLookUp(id); if (ggStyles[id] && ggStyles[id].v) { found++; ggApply(); if (found % 5 === 0) keep(); } } catch (e) { ggFail++; } if (ggAsk && ggAsk.id === id) { const f = ggAsk.then; ggAsk = null; f(); } } };
        const keep = () => { try { put('lo.ggStyles', ggStyles); } catch (e) { /* no room, look again next time */ } };
        await Promise.all([run(), run()]); keep(); ggApply(); if (found && open) { if (shell) shell.sig.ed = ''; render(); }
      } catch (e) { ggFail++; }
      ggBusy = null;
    })();
  }
  // ---------- Car colors ----------
  // The catalog doesn't list these, so which item gets which palette is set here, from its page on the Fortnite wiki (fortnite.weirdgloop.org, December 2026).
  // Update 44.10 gave some bodies and decals a bigger grid. The rest kept the older one. The grid's colors have no names in the game.
  const carKey = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, ''), names = s => new Set(s.split('|').map(carKey));
  const bodyKey = s => carKey(s).replace(/(.)rle$/, '$1');   // an RLE has the same colors as the car it's based on
  const PAINT = 'Black 2b2b2b 0a0a0a,Burnt Sienna 6b3a22 2b190f,Cobalt 0150d3 013b9f,Crimson cc0202 990000,Forest Green 018404 016201,Grey 909090 5f5f5f,Lime c3ea03 91af01,Orange d58202 9f6303,Pink f765e1 b94ca9,Purple 8f00da 6b01a3,Saffron e8cf01 b09d01,Sky Blue 00a9d4 007f9f,Titanium White fbfbfb bbbbbb,Gold f0c75e 9a7420'
    .split(',').map(s => { const [, n, a, b] = s.match(/^(.*) (\w{6}) (\w{6})$/); return { t: n.replace(/ /g, ''), n, css: 'linear-gradient(160deg,#' + a + ',#' + b + ')' }; });
  const swatches = s => s.split(',').map(x => ({ t: x.slice(0, 6), n: x.slice(7), css: '#' + x.slice(0, 6) }));
  // The big grid, in the game's order: 4 grays, then 8 shades of each of 14 hues, 7 to a row.
  const SHADES = ['Pale ', 'Bright ', 'Deep ', 'Darker ', 'Light ', '', 'Dark ', 'Near-black '];
  const BIG = swatches('e5e5e5 White,bfbfbf Light Grey,999999 Grey,3f3f3f Black,' +
    ['Red ff7f7f ff3232 b20000 500303 ff5959 ff0000 660000 330000', 'Orange ff9f7f ff6532 b22c00 481100 ff8259 ff3f00 661900 330c00', 'Amber ffcf7f ffb232 b26f00 452a01 ffc059 ff9f00 663f00 331f00', 'Yellow efff7f e5ff32 9cb200 3a4301 eaff59 dfff00 596600 2c3300',
      'Lime afff7f 7fff32 42b200 183f01 97ff59 5fff00 266600 133300', 'Green 7fff7f 32ff32 00b200 014101 59ff59 00ff00 006600 003300', 'Mint 7fffb2 32ff84 00b247 02421b 59ff9b 00ff66 006628 003314', 'Cyan 7fe9ff 32dcff 0094b2 003843 4fd2f8 00d4ff 005466 002a33',
      'Azure 7fb0ff 3281ff 0044b2 00173d 5998ff 0061ff 002766 001333', 'Blue 7f88ff 3240ff 000bb2 020641 5964ff 0011ff 000666 000333', 'Violet ae7fff 7d32ff 4100b2 1a0148 9659ff 5d00ff 250066 120033', 'Purple e57fff d632ff 8e00b2 340142 dd59ff cc00ff 510066 280033',
      'Pink ff7fd0 ff32b4 b20071 400128 ff59c2 ff00a1 660040 330020', 'Rose ff7f94 ff3255 b1001d 43010b ff5974 ff002a 660011 330008'].flatMap(l => { const [n, ...c] = l.split(' '); return c.map((t, i) => t + ' ' + SHADES[i] + n); }).join());
  const SMALL = swatches('eaeaea White,97ff59 Light Lime,59ff59 Light Green,59ff9b Light Mint,59e4ff Light Cyan,5997ff Light Azure,5965ff Light Blue,9759ff Light Violet,d9d9d9 Pale Grey,85ff00 Lime,00ff00 Green,00ff66 Mint,00e1ff Cyan,0060ff Azure,0000ff Blue,6000ff Violet,c2c2c2 Light Grey,307600 Dark Lime,007600 Dark Green,007637 Dark Mint,006176 Dark Cyan,002d76 Dark Azure,000076 Dark Blue,2d0076 Dark Violet,a8a8a8 Silver,dc59ff Light Purple,ff59c4 Light Pink,ff5989 Light Rose,ff5959 Light Red,ff8559 Light Orange,ffc059 Light Amber,ecff59 Light Yellow,868686 Grey,cc00ff Purple,ff00a3 Pink,ff0051 Rose,ff2100 Red,ff4900 Orange,ffa000 Amber,dfff00 Yellow,505050 Dark Grey,56006c Dark Purple,6c0045 Dark Pink,6c001d Dark Rose,6c0000 Dark Red,6c1900 Dark Orange,6c4400 Dark Amber,ffe700 Bright Yellow,596600 Dark Yellow');
  // A few bodies have colors of their own after the grid, and the Battle Bus has its own version of both.
  const EXTRA = new Map([['rivianr1s', swatches('00658d Catalina Cove,07060a Midnight,f6f6f6 Glacier White,452653 Borealis')], ['chevroletcorvettezr1', swatches('ffd83c Competition Yellow')], ['nissanskylinegtrr32', swatches('212644 Navy')]].map(([k, x]) => [k, { b: [...BIG, ...x], s: [...SMALL, ...x] }]));
  EXTRA.set('battlebus', { b: [...swatches('e5e5e5 White,999999 Grey,3f3f3f Charcoal,0f0f0f Near-black,bfbfbf Light Grey,666666 Dark Grey,262626 Darker Grey,050505 Black'), ...BIG.slice(4).filter(x => !/Yellow/.test(x.n))], s: SMALL.filter(x => x.t === '6c1900' || !/Orange|Amber|Yellow/.test(x.n)) });
  const BIG_BODY = names('Masamune|McLaren Senna|Ripper|Zippy|Aston Martin Valhalla|Patty Wagon|Gummi Ship|Audi R8|Cadillac Escalade-V|Battle Bus|Rivian R1S|Chevrolet Corvette ZR1|Nissan Skyline GT-R (R32)|2027 Nissan Skyline|Colt VT|Fennec');
  const BIG_DECAL = names('Masamune|McLaren Senna|Ripper|Zippy|Battle Bus|Gummi Ship|2027 Nissan Skyline|Colt VT|Ford Focus RS');   // cars whose decals have it
  const NO_GRID = names('The Mystery Machine|Beskar|The Incredibile|Homer\'s Car|Team Lightning McQueen|LawnAero');
  const PAINT_BODY = names('Octane|Jäger 619|Cyclone|Pontiac Firebird|Nissan Fairlady Z|Porsche 911 Turbo|Chevrolet Astro|BMW 1 Series|Fuse|Mamba|Battle Bus|Patty Wagon|Mako|Admiral|Shokunin|Shokunin GXT|Dodge Charger Daytona Scat Pack|Komodo|Nimbus|Diestro|Tygris|Centio|Imperator DT5|Peregrine TT|Werewolf|Dominus GT|Samurai|Endo|Masamune|Octane ZSR|Diesel|Nissan Silvia|Takumi RX-T|Volkswagen Golf II GTI|Breakout X|Redline|Twinzer|Magnifique|Magnifique GXT|Corlay|Azura|2027 Nissan Skyline|Insidio|Jackal|Ripper|Dominus GT 76|Xentari|Zefira|BMW M2 Racing|Colt VT|Takumi|Vulcan|Dingo|Pareto 5S|Volkswagen Golf GTI Edition 50|Maven|Ryza Trophy|Ryza T60|Fennec|Scarab');
  const NO_BLACK = names('Porsche 911 Turbo|Komodo|Nimbus|Tygris|Peregrine TT|Samurai|Octane ZSR|Nissan Silvia|Takumi RX-T|Volkswagen Golf II GTI|Redline|2027 Nissan Skyline|Ripper|Colt VT|Takumi|Vulcan|Scarab|King Fang');
  const HAS_GOLD = names('Octane|Komodo|Diestro|2027 Nissan Skyline|Colt VT|Takumi|Fennec|Chakram|Mercedes-AMG G 63 \'G-Wagon\'|Drift Smoke|Discotheque|Stella|Bugatti Centodieci|Luminous|Torque TX: Inverted');
  // Decals you can color. All others have fixed colors.
  const COLOR_DECAL = names('Flames|Stripes|Wings|Lightning|L-ITA 99|Bat Boy|Silver|Whiteout|Storm Warning|Euphoria|Puppetmaster|Circuit Pro|The Summit|Kraken|Tech|Stars|Skulls|Buzz-Cut|King Fang|Kelper|A.W.|The Shrieker|Reaper|Longclaw|Whitecap|Chromagic|Tribalistic|LightLane|Tenured|Auto Aura|ZR1 Stripes|Wonderbot|Ombre|Huntress|Porsche 75th Anniversary|Llama-Matic|Stuntman|Chitchat|Sooo Fly|Lozano|Old Flame|Wildfire|Mean Streak|Interceptor|Peace|Namesake|Gobo|Reel Life|Reel Life (Custom)|Clean Cut|The Clutch|Twilight Skyline|2Bold|Home Stretch|2Cool|2Tuff|Protractor|Sunburst|Techno|MiNT|Tribal|Echo-Pulse|Flagman|Star Swash|Pegasus|Midnight D|Thunderspeck|Dyno|Cupcake|Cyrus|Formline|Anticlipse|Arcadia|Big Scratches|Shapeshifter|Pro|Geofade|Tigerclaw|Techy|Hellcat|Alameda Twin|Sinclair|Wheelman|Lamborghini Huracán STO v2|Classic Custom Turtle Van|GT Go|GT Solar|GT Prototype|Assetto Fiorano (Custom)|AMG|Porsche 918 Spyder|Color Trim|Cosmo Chrome|BMW Motorsport|Back to the Future Time Machine|Chairman|Slightly Stock|Ford Racing|Sporty Spots|Neon Stream|High Line|Medic|Armada|Cryo-Flames|Combat|ARC|Hyperspace|Figurator Huntress|Dots|Crispi|Fornax|Austromancer|Draft Racer|Windstripe|Skyrider|NBP|Righteous Sun|80s Grad|Skullcap|Overhaul|Midline|Aston Martin DB5|Limitless|Super RX-T|Chusho|Skullface|Rockat|Inked|Party-Chan|Blackwork|Arrowhead|Snakeskin|Tumbling Blocks|Fractal Point|Zhangtek|Fractured|Drop Zone|Okapi|Platformer|Mister Rad|Full Speed|Supercool|Metro|Chequered Past|GT3 RS Signature|R=CE|AWD|Slimed|Radium|Motor Monster|Unit.01|CDXL|Rally|Crazy Sandwich|Rakugaki|Road Rage|DJ Sushi|Otaku|Bomber|Stibium|Spikes|Shot Fox|Ockie|Hearts|Caboodle|Leopard|Callous|Tiger|Gummi Ship (Custom)|Chaser|Copycat|Whizzle|Crazy-8|Gaki|Reiko|Combo');
  const PAINT_DECAL = names('Chairman|Super RX-T|Chusho|King Fang|The Shrieker|Arrowhead|Tumbling Blocks');
  // Wheels, trails and boosts that come one way only.
  const ONE_WAY = {
    wheel: names('Shimada Spinners|Heartless|Hololive|AC Milan (PUMA x Off-White)|Chevrolet Corvette ZR1|Gummi Ship|Lucky Emblem|Phantom Thieves of Hearts (P5R)|Diamond Hearted|Darkerside|SD Whitewall|Chasing Light|007\'s Aston Martin DB5 (Obsidian Gold)|Lamborghini Urus SE|Quadra Turbo-R|Godzilla|Nissan Skyline GT-R (R32)|Nissan Z Performance|Beskar (Din Djarin)|Beskar (Bo-Katan Kryze)|Beskar (Boba Fett)|Beskar (The Armorer)|Beskar (Sabine Wren)|Jeep Wrangler Rubicon|Pandora\'s Armor Doom|Iron Man|Cyber|Lamborghini Huracán STO v2|Ram 1500 RHO|Scorpion Kombat|Sub-Zero Kombat|Ferrari F40|Hogwarts Crest|Maserati GT2 Stradale|Cadillac CT5-V Blackwing|Next Gen Goodyear Racing|Doctor Doom|Batmobile (1989)|S-Tire|Batmobile (2022)|Jurassic Jeep Wrangler|Jurassic Jeep Wrangler - Staff|Jurassic Jeep Wrangler - Tour|Straw Hats\' Jolly Roger|Faz-Token|Angler|CleanCog|Pixel Melon|ABXY|Walkzz|The Empire|Ratatouille|Monarch Tech|Cruise Caliber|Jeep Wrangler Rubicon (Off-Road)|Incrediwheel|Fast & Furious Nissan Skyline (Black)|Fast & Furious Nissan Skyline (White)|War Machine|McLaren Senna|Lamborghini Huracán STO v1|Lightning Ride|Behemoth Blackout|Porsche 911 GT3 RS (Pyro Red)|Void BUFFY|Void Gold|ROY G BUFFY|Lamborghini Countach LPI 800-4|Lamborghini Countach 70\'s|Turtle Van Stock|Ford Mustang Shelby GT500|Title Treads|Homer\'s Wheels|Mystery Machine Treads|Stampede|McLaren 570S (Silver)|McLaren 570S|Deadmau5 Rave|Deadmau5 Loop|Ford Bronco Raptor|BMW M3 (E30)|Power Rangers|Cyborg|Punch|Ford Mustang GTD|Ford Mustang GTD (2-Tone)|Ferrari 296 GTB|Battle Bus|Mercedes-AMG GT 63 S|Porsche 918 Spyder|Agora|Wheel of Thorns|Spin Dash|Aston Martin Valhalla|BMW M4 GT3 EVO|Steel Belted Pickles|Hakka no Togame|Fully-Hollowfied|Dark \'85|Back to \'55|Daft Punk Eternal|Daft Punk Vinyl|Chevrolet Corvette Stingray|Silver Assassin|Defender D7X-R|Pizza Planet Truck Wheels|McLaren P1|Rivian R1S|007\'s Aston Martin DBS|007\'s Aston Martin DB5|Dodge Viper GTS-R|Mercedes-Benz 190 E Evo II FN|Mercedes-Benz 190 E Evo II FN Redux|Porsche 911|Mona Car|Jeep Wrangler JK|Nissan GT-R Nismo|Nissan GT-R Nismo - Gold|Volkswagen Golf II GTI|Porsche Cayenne Turbo Electric|Volkswagen Golf II GTI RLE|Nissan Silvia RLE|Spider-Man|Spider-Man Symbiote|Ball-R|Mergepoint|FIFA Club World Cup Ball|Pontiac Firebird|Chevrolet Astro|Glitch P+M|Speedster|Land Smasher|Sonic Looper|Deadmau5 World|Shredders|Manhole Cover|Puma Hex|Rolled Leek|Scat Pack|R/T|Stonecutter White Walls|Waste Wheels|Axion|BMW M2 Racing|Dey KC O+B|Havoc|Hyundai Ioniq 6|Game Time|Sakura|Darth Maul|BMW 1 Series|Nissan Fairlady Z|BMW M240i|Porsche 911 GT3 RS|Miku Dark|Miku Pink|Miku\'s Beam|Hearse|K.I.T.T. (White)|K.I.T.T. (Black)|Champ Trophy|Arsenal F.C.|Manchester United|Fennec ZR-F|Real Madrid CF|Juventus|Track Attack|Infinite Overdrive|Off-Road Tactical|Ice Charger|Lamborghini Temerario GT3|Nissan 350Z|Air Jordan|GMC Sierra 2500 AT4X (Off-Road)|GMC Sierra 2500 AT4X|007\'s Aston Martin Valhalla|Nissan Silvia|Jeep Wrangler Off-Road|Fast & Furious Pontiac Fiero (Black)|Fast & Furious Pontiac Fiero (White)|Fast & Furious Pontiac Fiero|Chrysler Pacifica|Tread Runner|Turbind|S23 - Bronze|S23 - Silver|S23 - Gold|S23 - Platinum|S23 - Diamond|S23 - Supersonic Legend|S23 - Champion|S23 - Grand Champion|Volkswagen Golf GTI Edition 50|Tread Cast|Primetime|Furnacer|Gold Band|Pentarota|Win Column|Ultrastar|BMW 1 Series RLE|Playock (Frosted)|Decennium (Frosted)|Adidas - Defender|Candid|11-Senz|Hi-Hat|Punked|Adidas - Striker|No-Nonsense|Norse|EZ|Steerer|Brutalist|Securitor|Rocket Rivalry|Pinball|Superstar|Decadia|Tru Tri|Neon Octane|This is RL|Mad Rad|RLCS Raleigh Major 2025|10th Birthday|X-Tatic|Razera Ember|Razera Futura|High Range|LegoJinn|Étoile|Deity: Radiant|Heart Attack|Cathedral|Rollback|Deity|S18 - Silver|Pointbreak|S18 - Bronze|S18 - Platinum|S18 - Diamond|S18 - Gold|S18 - Champ|S18 - GC|S18 - Supersonic Legend|RLCS Birmingham Major 2025|Soar-Bae|UG-66|Stuffed|Fulltime|Origata|Futura Diodes|Off-Ramp|NeonFlux|Cybertread|Frosty Brew|Heat Lightning|Vorteka|Jordan Joga Sinistro|Neo Sketch: Radiant|Neo Sketch|Candy Box|Sinew|Jet Engine|Classic|Kick|Temple|Slotted|2027 Nissan Skyline|Alpha Structure|Death Star|Anti-Magic|Ford Focus RS|Platinum Daisy|Steel Daisy|The Trickstar (P5R)|Debutante (T+O)|Triplex PK|Pixelated Pizza|Landing Gear|Hex Lattice|Fast & Furious Dodge Charger SRT Hellcat|Lightyear Racing|Lightyear Dinoco|Lightyear Whitewall|Ferrari FXX-K EVO|Audi R8|Extra Yard'),
    trail: names('AC Milan (PUMA x Off-White)|Energy Binders|Frozone\'s Slipstream|Remy\'s Taste|Star Trails|Treble Trouble|Crossfade|Batmobile (2022)|Candy Cane|Miku Miku|Donut Drift|Mystery Groove|Tornado Marks|Flower Cloud Waves|Soul Reaper Drift|Time Flames|Anti-Magic|Going Merry Sea Trail|Morgana\'s Token|Scribbler|Goth|Champ Helix|Bad Bass|TCRI Ooze|Chalkboard Lines|Crime Scene|Oil Slick|Puma Run|Force Lightning|Mystic Streamer|Glister|Demigodly (Red)|Starlane|Plasma|Infrared|Light Speed|Symbiote|Web-Head|Vaporstream|Snowball|Wonder Stream|Rocketmancer'),
    boost: names('Polygonal Boost|Batmobile (2022)|AC Milan (PUMA x Off-White)|Beast Mode|Front Row|Unstable Red Lightsaber|Remy\'s Taste|Star Trails|Heat Ray|Scary Pumpkin|Frozone\'s Super Blast|Mobile Tire Fire|Mystery Groove|Soundrave|Tornado Boost|Sonic Invincibility|Jelly Parade|OutaTime|Soul Reaper Rush|Crossfade|Union Beams|Anti-Magic|Straw Hat Crew|Morgana\'s Token|Chemergency|Puma Shoebox|Glitch P+M|TCRI Ooze|Ravenclaw Scarf|S20 Grand Champion|S20 Supersonic Legend|Batmobile (1989)|Scooby Snacks|Force Lightning|Ribwich Fever|Slytherin Scarf|Hufflepuff Scarf|Gryffindor Scarf|Blazed Matrix|Tsuzure|Red Lightsaber|Leek Beam|Champ Helix|Light Speed|Lava Lamp|Dev Boost|Blue Chip|Pumpkin Bomb|Web-Head|Floeburner|Avatar Elemental|Color Rush|In-Finite|RLCS Raleigh Major 2025|Synth-Sonic|Gold Crush|S20 Champion|Champion\'s Gold|Sear Cell|S20 Bronze|S20 Platinum|S20 Silver|S20 Gold|S20 Diamond|Heartline|S16 - Champion|S16 - Gold|S16 - Bronze|S16 - Silver|S16 - Diamond|S16 - Platinum|S16 - Grand Champion|S16 - Supersonic Legend|Boba Tea|YouVee|Successory|Jordan Joga Sinistro|Jet Streamers|Toon Rainbow|Bitcrush|Throwback|FIFA 2026|Infrared|Booster Berry|Booster Irid|Booster Fusion|Booster Fusiondark|Booster Needler|Booster Interface|Booster MStar|Booster RM|Oogie\'s Worms|Torrent PK|Neo-Thermal (T+O)|Tsunami Beam G+G|Xenosplash: O+B|Slaymaker') };
  const hasColors = it => !!it && (it.k === 'body' || it.k === 'decal' || !!ONE_WAY[it.k]);
  const palCache = new WeakMap();
  // Which palette an item gets: 'b' big grid, 's' small grid, 'n' no grid, then 'p' if it also comes in painted styles. data.pal has the ones you set yourself.
  function carPalette(id, own) {
    if (own !== false && data.pal[id]) return data.pal[id];
    const it = item(id); let p = palCache.get(it); if (!p) palCache.set(it, p = listedPalette(id, it)); return p;
  }
  function listedPalette(id, it) {
    const k = it.k === 'body' ? bodyKey(it.n) : carKey(it.n);
    if (it.k === 'body') return (NO_GRID.has(k) ? 'n' : BIG_BODY.has(k) ? 'b' : 's') + (PAINT_BODY.has(k) ? 'p' : '');
    if (it.k === 'decal') return (!COLOR_DECAL.has(k) ? 'n' : carsOf(id).some(c => BIG_DECAL.has(bodyKey(item(c).n))) ? 'b' : 's') + (PAINT_DECAL.has(k) ? 'p' : '');
    return 'n' + (ONE_WAY[it.k].has(k) ? '' : 'p');
  }
  const gridFor = (it, g) => ((it.k === 'body' && EXTRA.get(bodyKey(it.n))) || { b: BIG, s: SMALL })[g] || NONE;
  // A color that isn't in the item's grid, like one picked before the game changed its palette, becomes the closest one that is.
  const nearest = new Map(), rgb = t => [0, 2, 4].map(i => parseInt(t.slice(i, i + 2), 16));
  const styleKeys = key => String(key || '').split(JOIN).map(k => {
    const m = k.match(/^(.*)\|color:([0-9a-f]{6})$/), it = m && item(m[1]); if (!it || !hasColors(it)) return k;
    const list = gridFor(it, carPalette(m[1])[0]); if (!list.length || list.some(x => x.t === m[2])) return k;
    let near = nearest.get(list); if (!near) nearest.set(list, near = {});
    if (!near[m[2]]) { const c = rgb(m[2]), far = x => rgb(x.t).reduce((n, v, i) => n + (v - c[i]) ** 2, 0); near[m[2]] = list.reduce((best, x) => far(x) < far(best) ? x : best).t; }
    return m[1] + '|color:' + near[m[2]];
  });
  const colorCache = new WeakMap();
  function colorsFor(id) {
    const it = item(id); if (!hasColors(it)) return NONE;
    const pal = carPalette(id), was = colorCache.get(it); if (was && was.pal === pal) return was.list;
    const group = (name, c, first, list) => ({ name, first, col: c === 'Color' ? 'grid' : 'paint', list: list.map(x => ({ key: styleKey(id, c, x.t), c: name, n: x.n, img: '', css: x.css })) });
    const k = it.k === 'body' ? bodyKey(it.n) : carKey(it.n), grid = gridFor(it, pal[0]), own = !!data.pal[id], list = [];
    if (pal[1] === 'p') list.push(group('Painted style', 'Paint', 'None', k === 'battlebus' && !own ? PAINT.filter(x => x.t === 'TitaniumWhite') : PAINT.filter(x => own || (x.t !== 'Gold' || HAS_GOLD.has(k)) && (x.t !== 'Black' || it.k === 'wheel' || !NO_BLACK.has(k)))));
    if (grid.length) list.push(group(it.k === 'body' ? 'Body color' : 'Decal color', 'Color', 'Default', grid));
    colorCache.set(it, { pal, list }); return list;
  }
  const asksStyle = id => isGear(id) && groupsOf(id).length > 0;
  const isSwitch = g => /reactiv|idle|emissive|\bfx\b|effect/i.test(g.name) || g.list.length > 0 && g.list.every(x => /^(on|off|enabled|disabled|yes|no)$/i.test(x.n));
  // On a sidekick only a whole other look changes the picture, not a shirt or a color swatch.
  const mainOf = (id, groups) => (item(id) || {}).k === 'sidekick' ? groups.find(g => !/^(none|off)$/i.test(g.first) && g.list.some(x => /\|outfit:/.test(x.key))) : groups.find(g => !isSwitch(g));
  function styleById(id, key) {
    if (!isGear(id)) return stylesOf(id).find(x => x.key === key) || null;
    // The thumbnail only follows the main choice. Reactivity, a second blade and the like change the name, not the picture.
    const want = styleKeys(key), groups = groupsOf(id), main = mainOf(id, groups), got = groups.flatMap(g => g.list.filter(x => want.includes(x.key)).map(x => g === main || !x.img ? x : Object.assign({}, x, { img: '' })));
    return !got.length ? null : got.length === 1 ? (got[0].full ? Object.assign({}, got[0], { n: got[0].full }) : got[0]) : { key: got.map(x => x.key).join(JOIN), c: got.map(x => x.c).join(', '), n: got.map(x => x.full || x.n).join(', '), img: (got.find(x => x.img) || got[0]).img, dots: got.filter(x => x.css).map(x => x.css) };
  }
  const score = id => { let n = rating(id); for (const x of stylesOf(id)) n = Math.max(n, rating(x.key)); return n; };
  // Season tags. A style can have its own tags; a style with none uses the skin's tags.
  const ownTags = k => data.seasons[k] || [];
  // All five seasons means all year, so that counts as everyday: no season at all.
  const tagsOf = (id, styleK) => { const t = styleK && ownTags(styleK).length ? ownTags(styleK) : ownTags(id); return t.length >= SEASONS.length ? NONE : t; };
  // The best rated look of an item. With a season, only looks tagged for that season count, if any are.
  function bestStyle(id, season) {
    const looks = [null, ...stylesOf(id).map(x => x.key)];
    const fit = looks.filter(k => season && SEASONS.includes(season) ? tagsOf(id, k).includes(season) : !tagsOf(id, k).length && rating(k || id));
    const pool = fit.length ? fit : looks;
    let best = pool[0], top = rating(best || id);
    for (const k of pool) if (rating(k || id) > top) { top = rating(k || id); best = k; }
    return best;
  }
  // Puts an item in a slot with its best rated style. A loadout picks up the outfit's seasons, unless you tagged it differently.
  // Wheels, trail and boost go on the SUV / Truck too, until you pick something else there.
  const TWIN = { wheels: 'suvwheels', trail: 'suvtrail', boost: 'suvboost' };
  const linked = (l, key) => !!TWIN[key] && (!l.items[TWIN[key]] || l.items[TWIN[key]] === l.items[key]);
  function assignItem(l, key, id, season) {
    if (linked(l, key)) assignItem(l, TWIN[key], id, season);
    if (key === 'outfit' && l.items.outfit && (l.tags || []).length) { const had = tagsOf(l.items.outfit, l.styles && l.styles.outfit); if (had.length === l.tags.length && had.every(t => l.tags.includes(t))) l.tags = []; }
    const kept = key !== 'outfit' && l.items[key] === id && l.styles && l.styles[key];
    if (l.items[key] !== id && data.loadouts.includes(l) && (data.fresh[id] || data.loadouts.some(x => todoOf(x).some(k => x.todo[k] === id)))) markTodo(l, key, id);
    l.items[key] = id; if (key === 'outfit' && l.styles) delete l.styles.was;
    const b = kept || bestStyle(id, season);
    if (b) (l.styles || (l.styles = {}))[key] = b; else if (l.styles) delete l.styles[key];
    if (key === 'outfit' && !(l.tags || []).length && tagsOf(id, b).length) l.tags = [...tagsOf(id, b)];
  }
  // l.todo: slot -> the new item you still have to add in Fortnite. It only counts while that item is still in the slot.
  const todoOf = l => Object.keys(l.todo || {}).filter(k => l.todo[k] && l.items[k] === l.todo[k]), hasTodo = l => todoOf(l).length > 0;
  const markTodo = (l, key, id) => { (l.todo || (l.todo = {}))[key] = id; }, clearTodo = (l, key) => { if (!l.todo) return; if (key) delete l.todo[key]; else l.todo = {}; if (!Object.keys(l.todo).length) delete l.todo; };
  const doneNew = id => { if (data.fresh[id]) { data.fresh[id] = 0; save(); } };   // you put it somewhere yourself, so it's no longer news
  const lText = l => { const t = todoOf(l).sort(), o = { name: l.name || '', tags: l.tags || [], items: sortObj(l.items), styles: sortObj(l.styles) }; if (t.length) o.todo = Object.fromEntries(t.map(k => [k, l.todo[k]])); return JSON.stringify(o); };
  function removeItem(l, key) { if (l.items[key] && linked(l, key)) removeItem(l, TWIN[key]); delete l.items[key]; if (l.styles) { delete l.styles[key]; if (key === 'outfit') delete l.styles.was; } }
  const setOutfit = (l, id, season) => assignItem(l, 'outfit', id, season);
  // ---------- Change stamps, so two devices can merge ----------
  // Every rating, season tag, hidden style and loadout gets a time when it last changed.
  // When the phone and PC sync, the newer change wins for each one.
  const sortObj = o => Object.fromEntries(Object.entries(o || {}).sort(([a], [b]) => a < b ? -1 : 1));
  const gearText1 = g => JSON.stringify([g.at, g.name || '', sortObj(g.items), sortObj(g.styles)]);
  function flat() {
    const f = {};
    for (const k in data.ratings) f['r:' + k] = String(data.ratings[k]);
    for (const k in data.seasons) if ((data.seasons[k] || []).length) f['s:' + k] = [...data.seasons[k]].sort().join(',');
    for (const k in data.noStyle) f['n:' + k] = '1';
    for (const k in data.duels) f['d:' + k] = data.duels[k];
    for (const k in data.ranks) { const x = data.ranks[k]; f['o:' + k] = JSON.stringify([x.n, x.keys, x.rest, x.at]); }
    if (data.shuffle) f['h:shuffle'] = JSON.stringify([data.shuffle.slot, data.shuffle.min, data.shuffle.who]);
    for (const k in data.favs) f['f:' + k] = '1';
    for (const k in data.out) f['x:' + k] = '1';
    for (const k in data.extra) f['e:' + k] = '1';
    for (const k in data.gear) f['m:' + k] = gearText1(data.gear[k]);
    for (const k in data.pal) f['p:' + k] = data.pal[k];
    for (const k in data.fresh) f['u:' + k] = data.fresh[k] ? '1' : '0';
    for (const k in data.got) f['c:' + k] = String(data.got[k]);
    for (const k in data.tailor) f['t:' + k] = data.tailor[k] || '-';
    for (const k in data.mine) if (data.mine[k].length) f['b:' + k] = JSON.stringify(data.mine[k]);
    for (const k in data.fit) f['i:' + k] = JSON.stringify([data.fit[k].look || '', data.fit[k].note || '']);
    for (const k in data.swaps) f['w:' + k] = data.swaps[k] || '-';
    for (const k in data.skipped) f['k:' + k] = String(data.skipped[k]);
    if (data.seasonal) f['g:seasonal'] = JSON.stringify([data.seasonal.season, data.seasonal.year, data.seasonal.skip || '']);
    for (const k in data.archive) { const a = data.archive[k]; f['a:' + k] = JSON.stringify([a.season, a.year, a.saved, a.loadouts.map(l => ({ name: l.name || '', tags: l.tags || [], items: sortObj(l.items), styles: sortObj(l.styles) }))]); }
    data.loadouts.forEach((l, i) => {
      if (!l.name && !(l.tags || []).length && !Object.keys(l.items || {}).length) return;
      f['l:' + i] = lText(l);
    });
    return f;
  }
  function applyFlat(k, v) {
    const i = k.indexOf(':'), t = k.slice(0, i), id = k.slice(i + 1);
    if (t === 'r') { if (v == null) delete data.ratings[id]; else if (+v > 0) data.ratings[id] = Math.max(1, Math.min(10, Math.round(+v))); }
    else if (t === 's') { if (v == null) delete data.seasons[id]; else data.seasons[id] = v.split(',').filter(x => SEASONS.includes(x)); }
    else if (t === 'n') { if (v == null) delete data.noStyle[id]; else data.noStyle[id] = true; }
    else if (t === 'o') { if (v == null) delete data.ranks[id]; else try { const [n, keys, rest, at] = JSON.parse(v); if (Array.isArray(keys) && Array.isArray(rest)) data.ranks[id] = { n, keys, rest, at }; } catch (e) { /* skip */ } }
    else if (t === 'h') { if (v == null) data.shuffle = null; else try { const [slot, min, who] = JSON.parse(v); if (slot >= 15 && slot < SLOTS) data.shuffle = { slot: +slot, min: +min || 0, who: ['now', 'all'].includes(who) ? who : '' }; } catch (e) { /* skip */ } }
    else if (t === 'm') { if (v == null) delete data.gear[id]; else try { const [at, name, items, styles] = JSON.parse(v); if (items && typeof items === 'object') data.gear[id] = { at: +at || 0, name: String(name || ''), items, styles: styles || {} }; } catch (e) { /* skip */ } }
    else if (t === 'p') { if (v == null) delete data.pal[id]; else if (/^[bsn]p?$/.test(v)) data.pal[id] = v; }
    else if (t === 'u') { if (v == null) delete data.fresh[id]; else data.fresh[id] = v === '1' ? 1 : 0; }
    else if (t === 'c') { if (v == null) delete data.got[id]; else if (+v > 0) data.got[id] = +v; }
    else if (t === 't') { if (v == null) delete data.tailor[id]; else data.tailor[id] = v === '1' || SEASONS.includes(v) ? v : ''; }
    else if (t === 'b') { if (v == null) delete data.mine[id]; else try { const a = JSON.parse(v); if (Array.isArray(a)) data.mine[id] = a.map(String).slice(0, 20); } catch (e) { /* skip */ } }
    else if (t === 'i') { if (v == null) delete data.fit[id]; else try { const [look, note] = JSON.parse(v); data.fit[id] = { look: String(look || ''), note: String(note || '') }; } catch (e) { /* skip */ } }
    else if (t === 'e') { if (v == null) delete data.extra[id]; else data.extra[id] = 1; }
    else if (t === 'x') { if (v == null) delete data.out[id]; else data.out[id] = 1; }
    else if (t === 'f') { if (v == null) delete data.favs[id]; else data.favs[id] = 1; }
    else if (t === 'w') { if (v == null) delete data.swaps[id]; else data.swaps[id] = v === '-' ? '' : String(v); }
    else if (t === 'k') { if (v == null) delete data.skipped[id]; else if (+v > 0) data.skipped[id] = +v; }
    else if (t === 'd') { if (v == null) delete data.duels[id]; else if (/^k?[012]$/.test(v)) data.duels[id] = v; }
    else if (t === 'g') { if (v == null) data.seasonal = null; else try { const [season, year, skip] = JSON.parse(v); if (SEASONS.includes(season)) data.seasonal = { season, year: +year, skip: String(skip || '') }; } catch (e) { /* skip */ } }
    else if (t === 'a') { if (v == null) delete data.archive[id]; else try { const [season, year, saved, ls] = JSON.parse(v); if (Array.isArray(ls)) data.archive[id] = { season, year, saved, loadouts: ls }; } catch (e) { /* skip */ } }
    else if (t === 'l') {
      const n = +id; if (!(n >= 0 && n < SLOTS)) return;
      if (v == null) { data.loadouts[n] = blank(); return; }
      try { const o = JSON.parse(v); data.loadouts[n] = { name: String(o.name || ''), tags: (o.tags || []).map(String), items: o.items || {}, styles: o.styles || {} }; if (o.todo && typeof o.todo === 'object') data.loadouts[n].todo = o.todo; } catch (e) { /* skip a bad entry */ }
    }
  }
  if (!data.mt) { data.mt = {}; for (const k in flat()) data.mt[k] = 1; }   // older data counts as "long ago"
  let snap = flat();
  // Before 5.8 each device had its own list of new items.
  { const old = get('lo.new', null); if (Array.isArray(old) && old.length) { for (const id of old) if (data.fresh[id] === undefined) { data.fresh[id] = 1; data.mt['u:' + id] = Date.now(); } snap = flat(); put('lo.data', data); put('lo.new', []); } }
  // Before 6.6 the winter of 26-27 turned into 'Winter 2027' on New Year's. It's one winter, so that goes back to 2026.
  function fixWinter() {
    if (Date.now() >= Date.UTC(2027, 8, 1)) return false;
    const OLD = 'Winter 2026', LATE = 'Winter 2027', s = data.seasonal, a = data.archive, who = ls => (ls || []).map(l => l && l.items && l.items.outfit || '').join();
    const on = !!s && s.season === 'Winter' && s.year === 2027; if (!on && !a[LATE] && !(s && s.skip === LATE)) return false;
    if (s && s.skip === LATE) s.skip = OLD;
    if (on) { s.year = 2026; if (a[OLD]) { if (who(a[OLD].loadouts) !== who(data.loadouts.slice(0, 15))) a['Earlier ' + OLD] = a[OLD]; delete a[OLD]; } }
    if (a[LATE]) { a[a[OLD] || s && s.season === 'Winter' && s.year === 2026 ? 'Later ' + OLD : OLD] = Object.assign(a[LATE], { year: 2026 }); delete a[LATE]; }
    const f = flat(); for (const k of new Set([...Object.keys(f), ...Object.keys(snap)])) if (f[k] !== snap[k]) data.mt[k] = Date.now();
    snap = f; return true;
  }
  if (fixWinter()) put('lo.data', data);
  // The last changes on this device, newest last, each as the entries it changed with their old and new values.
  const undoLog = []; let undoing = false;
  function remember(was, is, now) {
    const last = undoLog[undoLog.length - 1];
    if (last && now - last.at < 500) { for (const k in is) { if (!(k in last.was)) last.was[k] = was[k]; last.is[k] = is[k]; } last.at = now; }   // one tap can save twice
    else { undoLog.push({ was, is, at: now }); if (undoLog.length > 40) undoLog.shift(); }
  }
  function undoName(e) {
    const ks = Object.keys(e.is), ls = ks.filter(k => k.startsWith('l:')), r = ks.find(k => k.startsWith('r:')), d = ks.some(k => k.startsWith('d:'));
    return ls.length > 1 ? 'changes to ' + ls.length + ' loadouts' : ls.length ? 'change to #' + (+ls[0].slice(2) + 1) : d ? 'last comparison' : r ? 'rating of ' + ((item(r.slice(2).split('|')[0]) || {}).n || 'a skin') : 'last change';
  }
  function rewind(e, from, to) {
    const f = flat(), ok = Object.keys(e.is).filter(k => f[k] === from[k]); if (!ok.length) return false;   // newer changes from your other device stay
    undoing = true; try { for (const k of ok) applyFlat(k, to[k] === undefined ? null : to[k]); gearSeen = null; save(); } finally { undoing = false; } return true;
  }
  function undoLast() {
    const e = undoLog.pop(); if (!e) return; const name = undoName(e);
    if (!rewind(e, e.is, e.was)) { status('That was changed on your other device since, so it can\'t be undone.', true); return; }
    const one = Object.keys(e.is).filter(k => k.startsWith('l:')); if (one.length === 1) sel = +one[0].slice(2);
    status('Undid the ' + name + '.', false, ['Redo', () => { if (rewind(e, e.was, e.is)) undoLog.push(e); }]);
  }
  function stamp() {
    const f = flat(), now = Date.now(); rememberGear(f, now);
    const was = {}, is = {}; let n = 0;
    for (const k of new Set([...Object.keys(f), ...Object.keys(snap)])) if (f[k] !== snap[k]) { data.mt[k] = now; was[k] = snap[k]; is[k] = f[k]; n++; }
    snap = f; if (n && !undoing) remember(was, is, now);
  }
  // ---------- Items a skin had ----------
  // When a skin leaves your loadouts, what it had is kept under its look. It gets that back when it returns.
  const strip = (o, more) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => k !== 'outfit' && k !== 'was' && (!more || k in more)));
  const gearOf = (l, at) => { const items = strip(l.items); return { at, name: l.name || '', items, styles: strip(l.styles, items) }; };
  const hasGear = g => !!g && (!!g.name || Object.keys(g.items).length > 0);
  // f is the state being saved, snap the one before it.
  function rememberGear(f, now) {
    let here = null;
    for (const k in snap) {
      if (k[0] !== 'l' || k[1] !== ':' || f[k] === snap[k]) continue;
      const old = JSON.parse(snap[k]), look = homeLook(old), w = wasOf(old); if (!look) continue;
      if (w && !data.loadouts.some(l => wasOf(l) && wears(l) === wears(old))) keepSwap(wears(old), look, gearOf(old, now), f);
      here = here || new Set(data.loadouts.map(homeLook));
      const id = look.split('|')[0]; if (here.has(look) || homeId(data.loadouts[+k.slice(2)]) === id) continue;
      const g = w && data.gear['^' + look] ? Object.assign(clone(data.gear['^' + look]), { at: now }) : gearOf(old, now);
      if (!hasGear(g) && !Object.keys(data.gear).some(x => x.split('|')[0] === id)) continue;   // nothing to keep, nothing to replace
      data.gear[look] = g; f['m:' + look] = gearText1(g);
    }
  }
  // A swap and the regular skin it stands in for each have their own items. In data.gear, '~look' is what a swap wore
  // last time, and '^look' is what the regular skin gets back when the swap goes out.
  const gearSame = (a, b) => JSON.stringify([a.name || '', sortObj(a.items), sortObj(a.styles)]) === JSON.stringify([b.name || '', sortObj(b.items), sortObj(b.styles)]);
  function keepSwap(v, home, g, f) {
    const k = '~' + v, had = data.gear[k], reg = data.gear['^' + home];
    if (reg && gearSame(reg, g)) { delete data.gear[k]; if (f) delete f['m:' + k]; }   // never changed, so it keeps following the regular skin
    else if ((hasGear(g) || had) && !(had && gearSame(had, g))) { data.gear[k] = g; if (f) f['m:' + k] = gearText1(g); }
    gearSeen = null;
  }
  // The items a planned swap brings along, or null to keep what's there.
  function nextGear(l, p) {
    const w = wasOf(l), look = w ? w.look : p.look, home = data.gear['^' + look]; if (sharedHome(l, look)) return null;
    if (p.back) return w && home || null;
    return data.gear['~' + p.to] || (p.to.split('|')[0] !== look.split('|')[0] && ownGear(p.to, l)) || (w && home) || null;
  }
  // The same regular look in two loadouts: there's no telling whose items are whose, so they stay put.
  const sharedHome = (l, look) => data.loadouts.some(x => x !== l && homeLook(x) === look);
  // Everything known about what skins had: kept items, saved seasonal sets and moved out loadouts, and the last save. Newest first.
  let gearSeen = null;
  function gearIndex() {
    if (gearSeen && gearSeen.snap === snap && gearSeen.gear === data.gear && gearSeen.archive === data.archive) return gearSeen.map;
    const map = new Map(), add = (look, g, set) => { if (!look) return; const id = look.split('|')[0]; if (!map.has(id)) map.set(id, []); map.get(id).push({ look, g, set }); };
    for (const k in data.archive) for (const l of data.archive[k].loadouts || []) { const g = l && l.items && gearOf(l, data.archive[k].saved || 0); if (hasGear(g)) add(homeLook(l), g, k); }
    for (const k in data.gear) if (!/^[~^@]/.test(k)) add(k, data.gear[k]);
    for (const k in snap) if (k[0] === 'l' && k[1] === ':') { const l = JSON.parse(snap[k]); const st = wasOf(l) && data.gear['^' + homeLook(l)]; add(homeLook(l), st ? Object.assign({}, st, { at: Infinity }) : gearOf(l, Infinity)); }
    for (const list of map.values()) list.sort((a, b) => b.g.at - a.g.at);
    gearSeen = { snap, gear: data.gear, archive: data.archive, map }; return map;
  }
  // What a skin had last, or null if there's nothing, or if it has a loadout right now (other than self).
  function savedGear(look, self) { const g = ownGear(look, self), s = data.gear['~' + look]; return g || (hasGear(s) && !data.loadouts.some(l => l !== self && homeLook(l) === look) ? s : null); }
  function ownGear(look, self) {
    const id = look.split('|')[0], own = isOwn(look), list = gearIndex().get(id); if (!list) return null;
    if (data.loadouts.some(l => l !== self && homeId(l) === id && (own ? homeLook(l) === look : !isOwn(homeLook(l))))) return null;
    const x = list.find(y => own ? y.look === look : !isOwn(y.look)); return x && hasGear(x.g) ? x.g : null;
  }
  // Gives a loadout its skin's items back. Without over, only when it has nothing else in it yet.
  function dress(l, look, over) {
    const g = savedGear(look || homeLook(l), l); if (!g || (!over && Object.keys(l.items).some(k => k !== 'outfit'))) return false;
    const st = l.styles || {}, top = {}; for (const k of ['outfit', 'was']) if (st[k]) top[k] = st[k];
    l.items = Object.assign({ outfit: l.items.outfit }, g.items); l.styles = Object.assign(top, g.styles); l.name = g.name || ''; return true;
  }
  const gearUp = (l, look) => { if (!dress(l, look)) fillFromSet(l); };
  let afterSave = null, standing = null;   // standing: see swaps
  // Two tabs on one device each hold a copy. lo.rev names the last save, so a tab can tell that the other one
  // saved in between, and merge that in instead of writing over it.
  let rev = get('lo.rev', '');
  function store() { rev = Date.now().toString(36) + Math.random().toString(36).slice(2, 8); put('lo.data', data); put('lo.rev', rev); }
  function mergeIn(rf, rmt) {
    const local = flat(); let changed = false, newer = false;
    for (const k of new Set([...Object.keys(local), ...Object.keys(rf), ...Object.keys(data.mt), ...Object.keys(rmt)])) {
      const lt = data.mt[k] || 0, rt = rmt[k] || 0;
      if (rt > lt) { if (rf[k] !== local[k]) { applyFlat(k, rf[k]); changed = true; } data.mt[k] = rt; }
      else if (lt > rt) newer = true;
      else if (rf[k] !== local[k]) { if (local[k] == null) { applyFlat(k, rf[k]); changed = true; } else newer = true; }
    }
    if (changed) { standing = null; snap = flat(); if (fixWinter()) newer = true; }
    return { changed, newer };
  }
  function mergeTab(other) {
    if (!other || !Array.isArray(other.loadouts) || !other.mt) return { changed: false, newer: true };
    const mine = data; data = Object.assign({ ratings: {}, seasons: {}, noStyle: {}, skipped: {}, ranks: {}, swaps: {}, shuffle: null, favs: {}, out: {}, extra: {}, gear: {}, pal: {}, fresh: {}, got: {}, tailor: {}, fit: {}, mine: {}, duels: {}, archive: {}, seasonal: null }, other);
    let f; try { f = flat(); } finally { data = mine; }
    return mergeIn(f, other.mt);
  }
  const save = () => {
    for (const l of data.loadouts) if (l.todo) { const t = todoOf(l); if (!t.length) delete l.todo; else for (const k in l.todo) if (!t.includes(k)) delete l.todo[k]; }
    standing = null; stamp();
    if (!ASYNC) { const now = get('lo.rev', ''); if (now && now !== rev) mergeTab(get('lo.data', null)); }
    store(); if (afterSave) afterSave();
  };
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
    if (!force && c && c.v === 8 && Date.now() - c.ts < CATALOG_DAYS * 864e5 && c.items) { catalog = c.items; return; }
    // If the catalog site is down, the saved copy still works.
    try { await fetchCatalog(); } catch (e) { if (force || !(c && c.v >= 2 && c.items)) throw e; catalog = c.items; }
  }
  async function fetchCatalog() {
    const out = {}, was = (get('lo.catalog', null) || {}).items || {};   // was: if one of the smaller lists can't be read, its part of the saved copy stays
    const keepOld = test => { for (const k in was) if (!out[k] && test(was[k])) out[k] = was[k]; };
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
        if (it.introduction && +it.introduction.backendValue > 0 && String(it.added || '') < '2019-12') out[id].b = +it.introduction.backendValue;
        const h = themesIn([it.name, it.set && it.set.value, it.description, (it.searchTags || []).join(' ')].join(' ')); if (h.length) out[id].h = h; else out[id].h = NONE;
        // A decal's description names its car: 'Go for gold. Chevrolet Corvette ZR1 custom decal.'
        if (k === 'decal') { const f = String(it.description || '').trim().split(/[.!?]\s+/).pop(); if (/\b(decal|style)\b/i.test(f)) out[id].f = f; }
        // Styles: each option after the default one. d is the default's own name, l what the game calls the choice.
        // Shirt numbers are left out. On gear only a list of plain numbers is, because the Omni Sword's bottom blade is filed as 'Numeric' and its color as 'JerseyColor'.
        const shirt = ch => k === 'outfit' ? /numeric|jersey|number/i.test(String(ch.type) + ' ' + String(ch.channel)) : ch.options.every(o => /^\s*\d+\s*$/.test(String(o.name || o.tag)));
        // The catalog leaves out 'None' for a sidekick's shirt and emote, so its first option there is not the default. Other looks, like Spyro's scales, do start with the default.
        const bare = ch => k === 'sidekick' && !/^(none|off|default)$/i.test(String(ch.options[0].name || '').trim()) && (/^emote$/i.test(String(ch.channel)) || /\b(shirts?|sweaters?|hats?|capes?|scarf|jackets?|hoodies?|collars?|accessor(y|ies))\b/i.test(String(ch.type)));
        const last = ch => +(k === 'sidekick' && /^emote$/i.test(String(ch.channel))), pic = o => String(o.image || '').replace(STYLE_IMG, '');
        const vs = (it.variants || []).filter(ch => ch && Array.isArray(ch.options) && ch.options.length > 0 && (ch.options.length > 1 || bare(ch)) && ch.options.length <= (k === 'outfit' ? 30 : 250) && !shirt(ch));
        if (vs.length) {
          out[id].v = vs.sort((a, b) => last(a) - last(b)).map((ch, n) => Object.assign({ c: String(ch.channel || ch.type || 'Style'), l: String(ch.type || ch.channel || 'Style'), d: bare(ch) ? 'None' : String(ch.options[0].name || ''), o: ch.options.slice(bare(ch) ? 0 : 1).map(o => ({ t: String(o.tag), n: String(o.name || o.tag), im: pic(o) })) },
            k !== 'outfit' && (n > 0 || k === 'sidekick') && !bare(ch) && ch.options[0].image && { di: pic(ch.options[0]) }));   // di: the default's own picture, where the item's would say nothing
        }
      }
    }
    // Jam Tracks are songs you can also use as lobby music. They have a list of their own, with other fields.
    let songs = 0;
    try {
      status('Loading the cosmetics catalog (songs)...');
      const j = await gmJSON(API + 'tracks?language=en');
      for (const t of (j && j.data) || []) {
        if (!t || !t.id || out[String(t.id).toLowerCase()]) continue;
        out[String(t.id).toLowerCase()] = { i: String(t.id), n: String(t.title || t.id).trim(), k: 'music', j: 1, by: String(t.artist || '').trim(), r: 'rare', sr: '', s: '', img: t.albumArt || '', a: t.added || '', h: NONE }; songs++;
      }
    } catch (e) { /* no songs this time */ }
    if (!songs) keepOld(x => x.j);
    // Banner icons have their own list. Most share the name 'Banner Icon', so the game's internal name tells them apart. If it can't be read, the rest still works and it tries again next time.
    let banners = 0;
    try {
      const j = await gmJSON(BANNERS);
      for (const b of (j && j.data) || []) {
        if (!b || !b.id || out[b.id.toLowerCase()]) continue;
        const im = b.images || {}, own = b.name && !/^(homebase banner|banner icon|banner)$/i.test(b.name.trim()) ? b.name : String(b.devName || b.id).replace(/^(T_)?(icon|banners?)[_-]+/i, '').replace(/[_-]*banners?$/i, '').replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z0-9])/g, '$1 $2').replace(/(\d)([A-Z][a-z])/g, '$1 $2').trim();
        const val = x => x ? String(x.value || (typeof x === 'string' ? x : '')) : '';
        out[b.id.toLowerCase()] = { i: b.id, n: own || b.id, k: 'banner', r: 'common', sr: val(b.series), s: val(b.set), img: im.icon || im.smallIcon || '', a: '' }; banners++;
      }
    } catch (e) { /* no banners this time */ }
    if (!banners) keepOld(x => x.k === 'banner');
    catalog = out;
    try { put('lo.catalog', { v: 8, ts: banners && songs ? Date.now() : 1, items: out }); } catch (e) { /* too large to cache, keep in memory */ }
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
    if (nums.some(n => map[n] && !catalog[map[n]] && /^(cid_|character_|bid_|backpack_|pickaxe_|glider_|eid_|wrap_|carbody_|carskin_|sparks_|sid_|banner|brs)/.test(map[n]))) {
      try { await loadCatalog(true); } catch (e) { /* keep the saved one */ }
    }
    const ids = new Set(); let unmatched = 0;
    for (const n of nums) { const id = map[n]; if (id && catalog[id]) ids.add(id); else unmatched++; }
    const prev = owned && owned.ids && owned.ids.length ? new Set(owned.ids) : null;
    // bn: banner icons are in this list, sg: Jam Tracks are. The first time they are, the ones you've had all along aren't new.
    const all = Object.values(catalog), bn = all.some(x => x.k === 'banner'), sg = all.some(x => x.j), had = owned || {};
    const added = prev ? [...ids].filter(id => !prev.has(id) && (had.bn || catalog[id].k !== 'banner') && (had.sg || !catalog[id].j)) : [];
    owned = { ids: [...ids], updated: new Date().toISOString(), total: nums.length, unmatched, sig, bn, sg };
    put('lo.owned', owned);
    const fresh = added.filter(id => !QUIET.has(catalog[id].k) && data.fresh[id] === undefined); if (fresh.length) { for (const id of fresh) { data.fresh[id] = 1; data.got[id] = Date.now(); } save(); }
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
    const again = owned && owned.sig === sig;
    if (again && owned.bn && owned.sg) return false;
    busy = true; if (open) render();
    try {
      await loadCatalog(false);
      const o = await importNums(nums, sig);
      ownedSet = new Set(o.ids);
      const placed = placeNew(o.added); notice = again && !o.added.length ? null : { t: summary(o, placed) };
      if (openAfter && !open) openApp();
    } catch (e) { notice = again ? null : { t: 'Could not read your saved locker (' + e.message + ').', bad: true }; }
    busy = false; render();
    return true;
  }

  // ---------- Sync between devices (one private gist on your GitHub) ----------
  const SYNC_FILE = 'fortnite-loadout-organizer.json';
  let syncCfg = get('lo.sync', null);          // { token, gist, login }
  let syncState = { busy: false, last: get('lo.syncLast', 0), err: '' }, syncAgain = false, pushTimer = null, syncRun = 0;
  // GitHub allows about 500 saves an hour. While you're busy, changes go out together at most once a minute, and right away
  // when you leave the page. If GitHub still asks for a break, syncWait holds when it's over.
  const PUSH_GAP = 60000, PUSH_SOON = 4000;
  let lastPush = 0, sendNow = false, syncWait = get('lo.syncWait', 0), waits = 0;
  const clock = t => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  const waitText = () => 'GitHub asked for a break after a lot of syncing. Everything is saved on this device, and it tries again by itself after ' + clock(syncWait) + '.';
  const waiting = () => syncWait > Date.now();
  // Reads GitHub's answer when it says no. Returns the time to try again, or 0 when it isn't about too many requests.
  function breakUntil(x, j) {
    const head = n => { const m = new RegExp('^' + n + ':\\s*(\\S+)', 'im').exec(x.responseHeaders || ''); return m ? +m[1] : NaN; };
    const after = head('retry-after'), left = head('x-ratelimit-remaining'), reset = head('x-ratelimit-reset');
    if (x.status !== 429 && !(x.status === 403 && (after > 0 || left === 0 || /rate limit|abuse/i.test(j && j.message || '')))) return 0;
    const ms = after > 0 ? after * 1000 : left === 0 && reset > 0 ? reset * 1000 - Date.now() : 120000 * Math.pow(2, waits);
    return Date.now() + Math.max(60000, Math.min(ms, 3600000));
  }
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
        else {
          const until = breakUntil(x, j), why = j && j.message ? ': ' + String(j.message).slice(0, 140) : '';
          if (until) { syncWait = until; waits = Math.min(waits + 1, 5); put('lo.syncWait', syncWait); }
          const e = new Error(until ? waitText() : x.status === 401 ? 'GitHub did not accept the token' : x.status === 404 ? 'not found' : x.status === 403 ? 'GitHub refused' + (why || ' (check that the token has the gist permission)') : x.status >= 500 ? 'GitHub is having trouble right now (' + x.status + '). It tries again by itself' : 'GitHub error ' + x.status + why);
          e.status = x.status; reject(e);
        }
      },
      onerror: () => reject(new Error('could not reach GitHub')), ontimeout: () => reject(new Error('GitHub timed out'))
    }));
  }
  const payload = () => JSON.stringify({ app: 'fortnite-loadout-organizer', v: 1, updated: new Date().toISOString(), f: flat(), mt: data.mt,
    owned: owned && owned.ids ? { ids: owned.ids, updated: owned.updated, total: owned.total, unmatched: owned.unmatched, sig: owned.sig, bn: owned.bn, sg: owned.sg } : null });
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
  const topOnly = () => { if (open && shell && !menuOpen) renderTop(); };
  // Merges what the other device saved, then saves back anything this device has that is newer.
  async function syncNow(forcePush) {
    if (!syncCfg || !syncCfg.gist) return;
    if (waiting()) { syncState.err = waitText(); topOnly(); return; }
    // A phone can cut a request off without a word when you leave the page. After 100 seconds it counts as lost.
    if (syncState.busy && Date.now() - syncState.at < 1e5) { syncAgain = true; return; }
    const run = ++syncRun; syncState.busy = true; syncState.at = Date.now(); syncState.err = ''; topOnly();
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
      if (run !== syncRun) return;
      let changed = false, needPush = !!forcePush || !remote;
      if (remote && remote.f && remote.mt) {
        const m = mergeIn(remote.f, remote.mt); if (m.newer) needPush = true;
        if (m.changed) { changed = true; store(); }
      }
      const ro = remote && remote.owned;
      if (ro && Array.isArray(ro.ids) && (!owned || !owned.updated || ro.updated > owned.updated)) {
        owned = { ids: ro.ids.map(String), updated: ro.updated, total: ro.total, unmatched: ro.unmatched, sig: ro.sig, bn: ro.bn, sg: ro.sg };
        gmSet('lo.owned', JSON.stringify(owned)); ownedSet = new Set(owned.ids); changed = true;
        if (!catalog) { try { await loadCatalog(false); } catch (e) { /* the app shows its own catalog error */ } }
      } else if (owned && owned.updated && (!ro || owned.updated > ro.updated)) needPush = true;
      if (needPush && (forcePush || sendNow || !remote || Date.now() - lastPush >= PUSH_GAP)) {
        sendNow = false; lastPush = Date.now();
        await gh('PATCH', '/gists/' + syncCfg.gist, { files: { [SYNC_FILE]: { content: payload() } } });
      } else { sendNow = false; if (needPush) schedulePush(); }
      waits = 0;
      syncState.last = Date.now(); put('lo.syncLast', syncState.last);
      if (changed && open) render();
      if (changed && modalMount.firstChild && typeof modalRedraw === 'function') modalRedraw();
    } catch (e) { if (run === syncRun) syncState.err = e.message; }
    if (run !== syncRun) return;
    syncState.busy = false;
    if (syncAgain) { syncAgain = false; return syncNow(false); }
    topOnly();
  }
  function schedulePush() { if (!syncCfg) return; clearTimeout(pushTimer); pushTimer = setTimeout(() => { pushTimer = null; syncNow(false); }, Math.max(PUSH_SOON, lastPush + PUSH_GAP - Date.now())); }
  afterSave = schedulePush; onOwnedSaved = schedulePush;
  let modalRedraw = null;
  // Coming back to this tab: pick up what another tab on this device saved meanwhile.
  async function otherTab() {
    const read = async k => { try { const v = ASYNC ? await GM.getValue(k) : GM_getValue(k); return v == null ? null : JSON.parse(v); } catch (e) { return null; } };
    const now = await read('lo.rev'); if (!now || now === rev) return;
    const m = mergeTab(await read('lo.data')), o = await read('lo.owned');
    if (o && Array.isArray(o.ids) && (!owned || o.updated > owned.updated)) { owned = o; ownedSet = new Set(o.ids); if (ASYNC) CACHE['lo.owned'] = JSON.stringify(o); m.changed = true; }
    if (m.newer) store(); else rev = now;
    if (m.changed && open) { render(); if (modalMount.firstChild && typeof modalRedraw === 'function') modalRedraw(); }
  }
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible') { await otherTab(); if (syncCfg) syncNow(false); }
    else if (pushTimer) { clearTimeout(pushTimer); pushTimer = null; sendNow = true; syncNow(false); }   // leaving right after a change: send it now
  });
  setInterval(() => { if (document.visibilityState === 'visible' && syncCfg && !(syncState.busy && Date.now() - syncState.at < 1e5)) syncNow(false); }, 60000);
  function syncLabel() {
    if (!syncCfg) return 'Sync phone & PC';
    if (syncState.busy) return 'Syncing...';
    if (waiting()) return 'Sync paused';
    if (syncState.err) return 'Sync problem';
    return syncState.last ? 'Synced ' + ago(new Date(syncState.last).toISOString()) : 'Sync';
  }
  function syncModal() {
    if (syncCfg) {
      modal('small', h('h3', {}, 'Sync phone & PC'),
        h('p', {}, 'Connected to GitHub as ' + (syncCfg.login || 'you') + '. Ratings, season tags, hidden styles, loadouts and your locker list are kept in one private gist, and every device you connect with a token merges into it. When the same thing was changed on two devices, the newer change wins.'),
        waiting() ? h('div', { className: 'note', css: 'margin:0', 'data-wait': '1' }, waitText()) : syncState.err && h('div', { className: 'note bad', css: 'margin:0' }, 'Last sync failed: ' + syncState.err),
        h('p', {}, syncState.last ? 'Last synced ' + ago(new Date(syncState.last).toISOString()) + '.' : 'Not synced yet.'),
        h('div', { className: 'row2' },
          h('button', { className: 'btn main', onclick: async () => { closeModal(); await syncNow(true); status(waiting() ? waitText() : syncState.err ? 'Sync failed: ' + syncState.err : 'Synced.', !!syncState.err && !waiting()); } }, 'Sync now'),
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
    // A regular skin still counts as used while its swap is standing in for it.
    data.loadouts.forEach((l, i) => { for (const id of new Set(Object.values(l.items))) (u[id] = u[id] || []).push(i); const w = wasOf(l); if (w && w.id !== l.items.outfit) (u[w.id] = u[w.id] || []).push(i); });
    return u;
  }
  const item = id => (catalog && catalog[id]) || null;
  const ownedOf = kinds => [...ownedSet].map(item).filter(x => x && kinds.includes(x.k));
  const label = (l, i) => l.name || (isShuffle(i) && !l.items.outfit ? SHUFFLE : '') || (item(l.items.outfit) ? item(l.items.outfit).n : 'Loadout ' + (i + 1));

  // ---------- Interface ----------
  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  const CSS = `
  :host{all:initial;--bg:#14161b;--panel:#1b1e25;--card:#20242d;--line:#2d323d;--btn:#2a2f3a;--btn2:#363c49;--text:#eceef2;--soft:#b4bac6;--dim:#949baa;--gold:#ffd84a;--ink:#17181d;--top:2147483646}
  *{box-sizing:border-box;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-tap-highlight-color:transparent}
  button,input,select,textarea{font:inherit;color:inherit;margin:0}
  button{cursor:pointer;border:0;background:none;padding:0;touch-action:manipulation}button:disabled{cursor:default}
  :focus-visible{outline:2px solid var(--gold);outline-offset:2px}
  h1,h3,p{margin:0}h1{font-size:18px;white-space:nowrap}
  h2{font-size:12.5px;text-transform:uppercase;letter-spacing:.06em;color:var(--soft);margin:22px 0 9px}
  .ic{width:20px;height:20px;display:block;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  .launch{position:fixed;right:20px;bottom:20px;z-index:var(--top);background:var(--gold);color:var(--ink);font-weight:700;font-size:15px;padding:13px 19px;border-radius:10px;box-shadow:0 6px 22px #0009}

  .btn{background:var(--btn);border-radius:8px;padding:8px 13px;font-weight:600;line-height:20px;white-space:nowrap;transition:background .12s}
  .btn.main{background:var(--gold);color:var(--ink)}.btn.warnb{background:#4a2421;color:#ffd3cd}.btn:disabled{opacity:.42}.btn.x{padding:8px;flex:none}
  .btn:active{transform:scale(.97)}
  .chip{border-radius:16px;padding:5px 13px;background:var(--btn);font-weight:600;font-size:13px;color:#d0d5df;white-space:nowrap}.chip[aria-pressed=true]{color:var(--ink)}
  .chips{display:flex;flex-wrap:wrap;gap:7px}
  input[type=search],input[type=text],input[type=number],input[type=password],select,textarea{background:var(--card);border:1px solid #3a404d;border-radius:8px;padding:8px 10px;min-width:0}
  input::placeholder,textarea::placeholder{color:#858c9a}
  input[type=checkbox],input[type=radio]{accent-color:var(--gold);width:17px;height:17px;flex:none}
  textarea{width:100%;height:220px;resize:vertical;overscroll-behavior:contain}
  label.ck{display:flex;gap:9px;align-items:center;color:#ced3dd;cursor:pointer}
  .row2{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.grow{flex:1 1 200px}

  .app{position:fixed;inset:0;z-index:var(--top);background:var(--bg);color:var(--text);font-size:14px;line-height:1.4;display:grid;grid-template:auto minmax(0,1fr) auto/minmax(0,1fr)}
  .top{display:flex;gap:8px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line)}
  .who{display:flex;align-items:baseline;gap:12px;flex:1;min-width:0}
  .nums{color:var(--soft);font-variant-numeric:tabular-nums;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nums b{color:#fff}
  .more{position:relative}.shade{position:fixed;inset:0;z-index:4}
  .menu{position:absolute;right:0;top:calc(100% + 6px);z-index:5;background:#262b35;border:1px solid #3a404d;border-radius:12px;padding:6px;min-width:190px;box-shadow:0 14px 40px #000a;display:grid}
  .menu button{text-align:left;padding:10px 13px;border-radius:8px;font-weight:600;font-size:14px}.menu button:disabled{opacity:.42}
  .note{padding:9px 13px;border-radius:10px;background:#1f3a2a;color:#c9f2d6}.note.bad{background:#4a2421;color:#ffd9d3}
  .newbar{margin:10px 16px 0;display:flex;gap:8px;align-items:center;flex-wrap:wrap;background:#2c2a1b;color:#ffe9a0}.newbar span{flex:1 1 auto}
  .bars{display:flex;flex-wrap:wrap;gap:7px;padding:9px 16px 0}.bars:empty{display:none}.bars .newbar{margin:0;flex:1 1 380px;padding:5px 6px 5px 13px}.bars .newbar span{flex:1 1 0;min-width:150px}
  .toast.act{display:flex;align-items:center;flex-wrap:wrap;gap:8px 12px}
  .toast{position:fixed;left:50%;bottom:26px;transform:translateX(-50%);z-index:2147483647;max-width:min(560px,calc(100vw - 24px));width:max-content;font-size:14px;line-height:1.4;box-shadow:0 10px 34px #000b;cursor:pointer;animation:rise .18s ease-out}
  @keyframes rise{from{opacity:0;transform:translate(-50%,10px)}}

  .cols{display:grid;grid-template-columns:340px minmax(0,1fr);min-height:0;position:relative;overflow:hidden}.cols.one{display:block;overflow:auto}
  .side{border-right:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
  .tools{padding:10px;display:grid;grid-template-columns:1fr 1fr;gap:7px;border-bottom:1px solid var(--line)}.tools input,.tools .wide{grid-column:1/-1}
  .list{overflow:auto;flex:1;overscroll-behavior:contain;contain:strict}
  .row{display:flex;gap:11px;align-items:center;width:100%;text-align:left;padding:7px 12px;border-bottom:1px solid #20232b;contain:layout paint style}
  .row[aria-current=true]{background:#2b303c;box-shadow:inset 3px 0 var(--gold)}
  .num{width:36px;flex:none;color:var(--dim);font-variant-numeric:tabular-nums;font-size:12.5px}
  .thumb{width:42px;height:42px;border-radius:8px;flex:none;background:var(--btn);overflow:hidden}.thumb img{width:100%;height:100%;object-fit:cover;display:block}
  .rn{flex:1;min-width:0}.rn b,.rn span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rn b{font-weight:600}
  .rn span{font-size:12.5px;color:var(--dim)}.empty .rn b{color:#7d8492;font-weight:400}.rn .warn{color:#ffb4aa}
  .secs{display:flex;flex-direction:column;gap:20px;margin-top:16px;max-width:1120px}.sec{min-width:0}
  .sec .tiles{grid-template-columns:repeat(auto-fill,minmax(116px,136px));gap:10px;max-width:none}
  .ewheel{position:relative;width:min(540px,100%);aspect-ratio:1;user-select:none}.wc{position:absolute}.wc>.wtile{position:absolute;inset:0}.wc .tile{position:absolute;inset:0;clip-path:var(--clip);border:0;border-radius:0;background:var(--c);justify-content:center;align-items:center;padding:0 9% var(--b,0)}.wc .tile:hover,.wc .tile:focus-visible{filter:brightness(1.16);outline:0}.wc .tile.on{background:#27794a}.wc .tile.gone{background:#7c4039}
  .ewheel .wc .pic{background:none!important;width:var(--p,56%);height:56%;aspect-ratio:auto;flex:none}.wc .pic img{object-fit:contain}.wc .badge,.wc .rate{display:none}.ewheel .wc .tl{min-height:0;padding:0;flex:none;width:var(--w,100%);transform:translateX(calc(var(--s,0%) * 1.5));text-align:center;color:#fff}.wc .pic,.wc .nm,.wc .tl small{color:#fff}.wc .tl small{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.wc .nm{font-size:12px;line-height:1.15;font-weight:600;text-shadow:0 1px 3px #0009}
  .wno{position:absolute;left:0;right:0;bottom:0;display:none}.wc .ex{left:calc(50% + 12px);right:auto;top:8%}
  .ehub{position:absolute;left:27%;top:27%;width:46%;height:46%;border-radius:50%;display:grid;place-content:center;justify-items:center;text-align:center;gap:2px;pointer-events:none}.ehub b{font-size:30px;line-height:1.1}.ehub span{color:var(--soft);font-size:13.5px;max-width:170px}.ehub .hubpic{width:110px;height:110px;border-radius:50%;overflow:hidden;border:3px solid var(--gold)}.hubpic img{width:100%;height:100%;object-fit:contain;display:block}
  .sec .sech{margin:0 0 7px;min-height:22px;justify-content:flex-start;gap:4px 14px}.sec h2{flex:1;white-space:nowrap}.sec .pic{height:auto;aspect-ratio:1.12}.sec .tl{min-height:44px;padding:5px 7px 6px;font-size:11.5px}.sec .tl small{font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.02em}
  .lnk{color:#9fc7ea;font-size:12.5px;font-weight:600;padding:2px 0;white-space:nowrap}.jump{display:none}
  .tabs{display:flex;gap:4px;background:var(--btn);border-radius:10px;padding:4px}.tabs button{flex:1 1 auto;padding:8px 6px;border-radius:7px;font-weight:600;color:var(--soft)}.tabs button[aria-pressed=true]{background:var(--gold);color:var(--ink)}
  .how summary{padding:2px 0;font-size:13px;width:max-content}.how p{margin:6px 0 4px}.chips.seas{margin-top:6px;gap:5px}.chips.seas .chip{padding:5px 10px;font-size:12.5px}
  .kinds{gap:6px}.recent{display:flex;align-items:center;gap:10px;min-width:0}.recent small{color:var(--dim);font-size:12px;flex:none;width:44px;line-height:1.25}.recent .strip{display:flex;gap:7px;overflow-x:auto;min-width:0;padding:2px;overscroll-behavior-x:contain;scrollbar-width:none}.rtile{width:52px;height:52px;border-radius:9px;overflow:hidden;flex:none;padding:0}.rtile img{width:100%;height:100%;object-fit:contain;display:block}
  .menu h2{margin:8px 13px 2px;font-size:11px}.menu button::after{content:attr(data-hint);display:block;font-weight:400;font-size:12px;color:var(--soft);line-height:1.3}
  .newbar.red{background:#3b2522;color:#ffd9d3}.sheet>.btn{text-align:left;white-space:normal}.sheet>.btn[data-hint]::after{content:attr(data-hint);display:block;font-weight:400;font-size:12.5px;color:var(--soft)}
  .tools{grid-template-columns:1fr 1fr 40px}.tools input{grid-column:1/3}.tools [data-view]{display:grid;place-items:center;padding:0}.tools select:nth-of-type(2){grid-column:2/-1}
  .list.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-content:start;gap:5px;padding:7px}.grid .row{flex-direction:column;align-items:stretch;gap:0;padding:0 0 5px;border:0;border-radius:8px;position:relative;background:var(--card);text-align:center}.grid .row[aria-current=true]{box-shadow:0 0 0 2px var(--gold)}
  .grid .thumb{width:100%;height:auto;aspect-ratio:1;border-radius:8px 8px 0 0}.grid .num{position:absolute;left:3px;top:3px;z-index:1;width:auto;background:#000b;border-radius:5px;padding:0 5px;font-size:11px;color:#e3e6ec}.grid .rn{flex:none;padding:3px 4px 0}.grid .rn b{font-size:11px}.grid .rn>span{display:none}.grid .rn .warn{display:block;font-size:10px}.grid .none{grid-column:1/-1}
  .fitn{display:grid;gap:7px}.fitn textarea{width:100%;box-sizing:border-box;background:var(--btn);color:var(--text);border:1px solid var(--line);border-radius:9px;padding:10px;font:inherit;font-size:16px;resize:vertical}
  .thumb{position:relative}.ex{display:grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#d3261a;color:#fff;font-weight:900;font-size:14px;line-height:1;flex:none;box-shadow:0 0 0 2px var(--bg)}.thumb .ex{position:absolute;right:1px;top:1px;width:17px;height:17px;font-size:12px;box-shadow:0 0 0 1.5px var(--bg)}
  .todo{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:12px;padding:9px 12px;border-radius:10px;background:#3b2522;color:#ffd9d3;max-width:980px}
  .wtile{position:relative;display:flex;flex-direction:column;min-width:0}.wtile>.tile{flex:1 1 auto}.wtile>.ex{position:absolute;right:-7px;top:-7px;width:36px;height:36px;font-size:21px;z-index:1;padding:0}
  .walk>.mh{display:block}.wtop{display:flex;align-items:center;gap:8px}.wcard{display:flex;align-items:center;gap:12px;margin-top:8px}.wcard .wi{flex:1;min-width:0;display:grid;gap:6px}.wcard small{color:var(--soft);font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wcard .vpic{width:62px;height:62px}.wgo{display:flex;gap:7px;flex:none}
  .walk>.wseas{flex:none;margin-bottom:10px}.walk>.wstyle{flex:none;min-width:0}.wstyle summary{cursor:pointer;margin-bottom:8px}.wpick{margin-top:16px;min-width:0}.wstyle summary b{color:var(--gold)}.wbody{min-width:0}.wbody>h2{margin:6px 0 10px}.wbody>.pick{margin-bottom:18px}.pick.wide{grid-template-columns:repeat(auto-fill,minmax(148px,1fr))}
  .pick.wide .pic{height:128px}.now{position:absolute;right:5px;bottom:5px;width:52px;height:52px;border-radius:9px;border:2px solid #fff;overflow:hidden;box-shadow:0 2px 8px #000a}.now.no{display:grid;place-items:center;background:#12141ae0;color:#aeb6c4;font-size:11px;font-weight:700;border-color:#69718080}.pick.wide .tl{min-height:0;flex:1}
  .use{margin-top:5px;text-align:center}.use.on{background:#24452f;color:#c9f2d6}.use.got{padding:8px 13px;line-height:20px;color:#8fd3a5;font-weight:700}.why{color:#e9d489}
  .minis{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:5px}.minis i{display:block;aspect-ratio:1;border-radius:4px;background:var(--btn);overflow:hidden}.minis img{width:100%;height:100%;object-fit:contain;display:block}.minis em{grid-column:1/-1;color:var(--dim);font-size:11px;font-style:normal}
  .walk .dp{height:min(30vh,240px)}.walk .duel{margin-top:4px}.walk .dc{text-align:center}.wdo{justify-content:center;margin:14px 0}
  .none{padding:34px 16px;text-align:center;color:var(--dim)}

  .ed{overflow:auto;overscroll-behavior:contain;contain:layout paint}
  .head{position:sticky;top:0;z-index:2;background:var(--bg);display:flex;gap:9px;align-items:center;padding:12px 22px}
  .head .num{width:auto;font-size:15px}.head input[type=text]{flex:0 1 420px;font-size:17px;font-weight:700}
  .edbody{display:grid;grid-template-columns:minmax(0,1fr);gap:0 28px;padding:2px 22px 50px}
  .acts{margin-top:10px}
  .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:10px;max-width:980px}
  .tile{display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;border-radius:10px;background:var(--card);border:2px solid var(--line);text-align:left;overflow:hidden;min-width:0}
  .tile.match{border-color:#5fd08a}.tile.gone{border-color:#9c4a42}
  .pic{height:92px;flex:none;position:relative;display:grid;grid-template:100%/100%;place-items:center;color:#868e9d;font-size:26px}
  .pic>*{min-width:0;min-height:0}.pic img{width:100%;height:100%;object-fit:contain;display:block}.pic>span:not([class]){text-align:center}
  .tl{display:block;padding:6px 8px 7px;font-size:12px;line-height:1.3;min-height:46px}.tl small{display:block;color:var(--dim);font-size:10.5px;text-transform:uppercase;letter-spacing:.04em}
  .rn .swp{display:flex;align-items:center;gap:5px;color:#9fc7ea;margin-top:2px}.rn .swp span{font-size:12.5px;color:inherit;flex:1;min-width:0}.rn .swp.on{color:var(--gold)}.swp .ic{width:14px;height:14px;flex:none;display:block}.edsw{margin-top:14px;padding:2px 14px 4px;border:1px solid var(--line);border-radius:12px;max-width:980px}.edsw h2{margin:10px 0 2px}.edsw .ver:last-child{border-bottom:0}
  .sb{display:block;margin-top:3px;color:var(--dim);font-size:11px;line-height:1.3;overflow-wrap:anywhere}
  .nm{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere}
  .rate,.badge,.new{position:absolute;font-size:11px;font-weight:800;border-radius:5px;padding:1px 6px;background:#000c;color:var(--gold);line-height:1.5}
  .rate{bottom:5px;left:5px}.badge{top:5px;right:5px}.new{top:5px;left:5px;background:var(--gold);color:var(--ink);font-size:10px}
  .hero{display:none}
  .hpic,.rimg,.dp{display:grid;grid-template:100%/100%;place-items:center;overflow:hidden;border-radius:14px;width:100%}
  .hpic img,.rimg img,.dp img{width:100%;height:100%;min-width:0;min-height:0;object-fit:contain;display:block;-webkit-user-drag:none}
  .hinfo{display:grid;gap:7px;justify-items:start}.hinfo b{font-size:18px}.hinfo small{color:var(--dim);font-size:13px}.hinfo small:empty{display:none}
  .start{max-width:640px;margin:34px auto;padding:0 20px}.start h2{font-size:18px;color:#fff;text-transform:none;letter-spacing:0}.start li{margin:8px 0;color:#ced3dd}.start p{color:var(--soft);margin-top:10px}

  .srow{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap}
  .stars{display:flex;gap:2px;touch-action:none;user-select:none;-webkit-user-select:none;cursor:pointer;width:max-content}
  .stars:focus-visible{outline-offset:4px;border-radius:6px}
  .star{position:relative;font-size:46px;line-height:1;width:1em;height:1em;color:#414856}.star i{display:block;width:1em;text-align:center;font-style:normal}
  .star .f{position:absolute;left:0;top:0;height:100%;overflow:hidden;color:var(--gold)}
  .slabel{font-weight:800;font-size:17px;color:var(--gold);min-width:5em}.hero .star{font-size:34px}.hero .slabel{font-size:14px}

  .modal{position:fixed;inset:0;background:#000b;display:grid;grid-template-rows:minmax(0,1fr);place-items:center;z-index:2147483647;padding:20px;color:var(--text);font-size:14px;line-height:1.45}
  .box{background:var(--panel);border-radius:14px;padding:0 20px 20px;width:min(1040px,100%);max-height:100%;display:flex;flex-direction:column;gap:11px;box-shadow:0 24px 70px #000b;outline:0;overflow:auto;overscroll-behavior:contain}
  .box.small{width:min(540px,100%)}.box.ratebox{width:min(900px,100%)}.box>*{flex:none}.box p{color:var(--soft)}.box h2{margin:14px 0 0}
  .mh{position:sticky;top:0;z-index:3;background:var(--panel);display:flex;align-items:center;gap:8px;padding:14px 0 10px}.mh h3{flex:1;min-width:0;font-size:18px;line-height:1.3}
  .pick{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));grid-auto-rows:max-content;gap:10px}
  .ghead{grid-column:1/-1;font-weight:800;color:var(--gold);margin:8px 0 0;font-size:15px}
  .filters{display:flex;gap:8px}.find{flex:1 1 200px}.findbtn{display:none}.finding .findbtn .ic:first-child,.filters:not(.finding) .findbtn .ic:last-child{display:none}.foot{border-top:1px solid var(--line);padding-top:12px;justify-content:space-between}
  .rcard{display:grid;grid-template-columns:minmax(240px,340px) minmax(0,1fr);gap:24px;align-items:start}
  .rimg{height:400px;position:relative;cursor:zoom-in}
  .rname{font-size:23px;font-weight:800;line-height:1.25;color:var(--text)!important}.rsub{margin:3px 0 0;color:var(--dim)!important}.rsub.hot{color:var(--gold)!important}.rcard .srow{margin:10px 0 4px}
  .rcard h2{margin:18px 0 8px}.rcard .extra,.rcard .step{margin-top:14px}.keys{color:var(--dim)!important;font-size:12.5px;margin-top:14px}
  .parts{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:9px 14px;margin:10px 0 14px}.partsbox{margin:10px 0}.partsbox summary{cursor:pointer;font-weight:600}
  .stiles{display:flex;flex-wrap:wrap;gap:9px}.stiles.strip{flex-wrap:nowrap;overflow-x:auto;padding-bottom:6px;overscroll-behavior-x:contain}.sgroup .stile{display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch}.strip .stile{flex:none}.sgroup{margin:0 0 14px}.sgroup h2{margin-top:0}.sgroup .stile .sn{white-space:normal;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.3}.sech{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:20px 0 10px}.sech h2{margin:0}.tile.sel{border-color:var(--gold)}
  .colh{display:flex;align-items:center;gap:10px;margin:0 0 8px;min-height:40px}.colh h2{margin:0}.colh span{flex:1;color:var(--gold);font-weight:700;font-size:13.5px}
  .sws{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;max-width:350px;padding:3px}.sw{aspect-ratio:1;min-width:0;padding:0;border-radius:9px;border:1px solid #fff5}.sw[aria-pressed=true]{outline:3px solid var(--gold);outline-offset:1px}
  .pts{display:grid;grid-template-columns:repeat(auto-fill,minmax(78px,1fr));gap:7px;max-width:640px}.pt{display:flex;flex-direction:column;justify-content:flex-start;align-items:stretch;min-width:0;padding:0 0 5px;border-radius:10px;border:2px solid var(--line);background:var(--card);overflow:hidden;text-align:center}.pt i{display:block;height:36px}.pt span{display:block;padding:4px 3px 0;font-size:11.5px;line-height:1.25}.pt[aria-pressed=true]{border-color:var(--gold)}
  .pts.strip{display:flex;overflow-x:auto;max-width:none;padding:4px 3px 8px;overscroll-behavior-x:contain}.sws.strip{grid-template-columns:repeat(7,36px);width:max-content;max-width:100%;max-height:318px;overflow:hidden auto;padding:4px 10px 4px 4px}.strip .pt{flex:none;width:82px}
  .dots{position:absolute;right:5px;bottom:5px;display:flex;gap:3px}.dots i{width:17px;height:17px;border-radius:50%;border:2px solid #fff;box-shadow:0 0 0 1px #0008}
  .sp b{display:grid;place-items:center;height:100%;font-size:26px;color:var(--soft)}.stile{width:96px;border-radius:10px;background:var(--card);border:2px solid var(--line);text-align:left;overflow:hidden}.stile[aria-pressed=true]{border-color:var(--gold)}
  .stile span{display:block}.stile .sp{height:68px;background:var(--btn)}.stile .sp img{width:100%;height:100%;object-fit:contain}
  .stile .sn{padding:4px 7px 0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.stile .sr{padding:0 7px 5px;font-size:11.5px;color:var(--gold)}
  .viewer{position:fixed;inset:0;z-index:2147483647;background:rgba(8,9,12,.95);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;cursor:zoom-out}
  .viewer img{max-width:100%;max-height:calc(100% - 40px);width:min(100%,900px);object-fit:contain;min-height:0}.viewer p{color:var(--soft);margin-top:10px;font-size:13.5px}

  .dq{font-size:19px;font-weight:700;color:var(--text)!important;text-align:center;margin-bottom:10px}
  .duel{display:grid;grid-template-columns:1fr 1fr;gap:14px;max-width:820px;margin:0 auto}
  .dc{display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;min-width:0}.dc b{font-size:15px;line-height:1.3;overflow-wrap:anywhere}.dc small{color:var(--dim)}.dc select{max-width:100%}
  .dp{height:min(50vh,420px);outline:3px solid transparent;transition:outline-color .1s,transform .1s}button.dp:active{outline-color:var(--gold);transform:scale(.985)}
  .dz{color:var(--soft);font-size:13px;padding:4px 10px;text-decoration:underline}.dzs{display:flex;justify-content:center}.rt>p{margin-bottom:13px}
  .bar{height:6px;border-radius:3px;background:var(--btn);overflow:hidden;margin:14px auto 8px;max-width:820px}.bar i{display:block;height:100%;background:var(--gold)}
  .pool,.sug{display:flex;flex-wrap:wrap;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid var(--line)}.sug{flex-wrap:nowrap;gap:11px}
  .pool .st,.sug .st{flex:1 1 170px;min-width:0;display:flex;flex-direction:column}.pool b,.sug b{font-size:15px}.pool small,.sug small{color:var(--dim);font-size:12.5px}
  .shuf{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px}.shuf .find{width:100%}.shufcard{display:flex;flex-direction:column;align-items:flex-start;gap:9px;background:var(--card);border-radius:12px;padding:16px;align-self:start}.shufcard b{font-size:17px}.shufcard p{margin:0}.thumb .ic,.shufcard .ic{color:var(--gold)}.thumb .ic{display:block;margin:20%;width:60%;height:60%}.box p+.pick{margin-top:9px}.shufp{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .sets{display:flex;flex-wrap:wrap;gap:8px}.btn[data-swap]{white-space:normal;text-align:left;max-width:100%}
  .ver{display:flex;align-items:center;gap:9px;padding:9px 0;border-bottom:1px solid var(--line)}.ver .st{flex:1 1 0;min-width:0;display:flex;flex-direction:column;gap:1px}.ver b{font-size:14.5px}.ver small{color:var(--dim);font-size:12.5px}.arr{color:var(--soft);flex:none}.vbtn{display:flex;gap:6px;flex:none}
  .vpic{width:52px;height:52px;border-radius:9px;overflow:hidden;flex:none;padding:0}.vpic img{width:100%;height:100%;object-fit:cover;display:block}.vtags{display:flex;gap:7px;flex-wrap:wrap;font-size:12.5px}.vtags i{font-style:normal}
  .vhead{display:flex;gap:13px;align-items:center;margin-bottom:12px}.vhead .vpic{width:84px;height:84px}.vhead p{margin:3px 0 0}.vhead b{font-size:17px}
  .vlist{margin:7px 0 10px;padding:0;list-style:none;line-height:1.6;max-height:34vh;overflow:auto}.tile.off .pic{opacity:.35}.box .find.wide{width:100%;flex:none;margin-bottom:10px}details summary{cursor:pointer;padding:11px 0;color:var(--soft)}
  .stat{display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px}.stat div{background:var(--card);border-radius:10px;padding:9px 12px;font-size:12.5px;color:var(--soft)}.stat b{display:block;color:#fff;font-size:17px}
  .only-ph{display:none}.nav{display:none}

  @media(hover:hover){
    .btn:hover:not(:disabled){background:var(--btn2)}.btn.main:hover:not(:disabled){background:#ffe27a}.chip:hover{filter:brightness(1.18)}.menu button:hover:not(:disabled){background:#363c49}
    .row:hover:not([aria-current=true]){background:#1d2028}.tile:hover:not(:disabled),.stile:hover{border-color:var(--gold)}button.dp:hover{outline-color:var(--gold)}
    .list,.ed,.box,textarea{scrollbar-width:thin;scrollbar-color:#454c5a transparent}
  }
  @media(min-width:1240px){
    .edbody{grid-template-columns:minmax(0,1fr) clamp(260px,23vw,380px)}
    .hero{display:block;position:sticky;top:64px;align-self:start}.hpic{height:min(54vh,480px);margin-bottom:12px;cursor:zoom-in}
  }
  @media(max-width:1330px) and (min-width:761px){.when{display:none}}
  @media(max-width:1180px) and (min-width:761px){.nums{display:none}.cols{grid-template-columns:290px minmax(0,1fr)}}

  @media(max-width:760px){
    .launch{right:12px;bottom:calc(env(safe-area-inset-bottom,0px) + 96px);font-size:16px;padding:14px 18px}
    input:not([type=checkbox]):not([type=radio]),select,textarea{font-size:16px!important}
    .btn{padding:11px 14px;font-size:15px}.btn.x{padding:11px}.chip{padding:9px 13px;font-size:14px;border-radius:19px}
    input[type=checkbox],input[type=radio]{width:21px;height:21px}
    .kinds{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;overscroll-behavior-x:contain;margin:0 -2px;padding:2px}.kinds .chip{flex:none}.chips.one{gap:6px}.chips.one .chip{flex:1 1 auto;padding:9px 6px;font-size:13px;text-align:center}
    .top{padding:8px 8px 8px 14px;gap:6px}.who{display:block}h1{font-size:17px}.nums{display:block;font-size:12.5px;line-height:1.35}.when{display:none}
    .btn.sync{font-size:12.5px;padding:8px 10px}
    .bars{padding:8px 10px 0;gap:6px}.bars .newbar{flex:1 1 100%;padding:5px 5px 5px 12px;font-size:13.5px}.newbar .btn{padding:8px 11px;font-size:13.5px}.pool .btn{padding:9px 11px;font-size:13.5px}
    .nav{display:grid;grid-template-columns:repeat(5,1fr);border-top:1px solid var(--line);background:#191c22;padding-bottom:env(safe-area-inset-bottom,0px)}
    .tab{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:56px;width:100%;font-size:11.5px;font-weight:600;color:var(--soft)}.tab .ic{width:23px;height:23px}
    .tab[aria-current=page]{color:var(--gold)}.tab:disabled{opacity:.4}.tab:active{background:#262a33}
    .shade{background:#0007}.menu{top:auto;bottom:calc(100% + 8px);right:8px;min-width:220px}.menu button{padding:6px 14px;font-size:15.5px}
    .toast{bottom:calc(env(safe-area-inset-bottom,0px) + 70px);width:calc(100vw - 20px)}

    .hide-ph{display:none}.cols{display:block}.side,.ed{position:absolute;inset:0;border:0}
    .tools{padding:9px 10px}.row{padding:9px 14px;gap:12px}.thumb{width:50px;height:50px}.rn b{font-size:15.5px}.rn span{font-size:13px}
    .row[aria-current=true]{background:none;box-shadow:none}.row:active{background:#262a33}
    .ed{background:var(--bg);transform:translateX(100%);visibility:hidden;transition:transform .2s ease-out,visibility 0s .2s}
    .editing .ed{transform:none;visibility:visible;transition:transform .2s ease-out}
    .oned .top,.oned .bars{display:none}.only-ph{display:block}.head{padding:8px 8px;gap:7px}
    .head{flex-wrap:wrap;border-bottom:1px solid var(--line)}.head input[type=text]{min-width:0;width:0}.jump{display:flex;flex:1 1 100%;gap:5px}.jump button{flex:1 1 auto;min-height:36px;padding:7px 3px;border-radius:8px;background:var(--btn);font-size:13px;font-weight:600;color:#ced3dd}.jump button:active{background:var(--btn2)}
    .secs{gap:16px}.sec .tiles{grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}.sec[data-sec*=Car] .tiles,.sec[data-sec*=SUV] .tiles,.sec[data-sec=Instruments] .tiles{grid-template-columns:repeat(5,minmax(0,1fr))}.ewheel{max-width:400px;margin:0 auto}.wc .nm{font-size:10px}.ehub b{font-size:24px}.ehub .hubpic{width:84px;height:84px}
    .lnk{font-size:13.5px;padding:8px 0}.sec .sech{min-height:34px;margin-bottom:5px}.sec .tl{font-size:11px;padding:4px 5px 5px;min-height:40px}.sec .tl small{font-size:9.5px}.sec .sb{font-size:10px}.sec .rate,.sec .badge{font-size:10px;padding:0 5px}.sec .tile{border-width:1.5px}
    .sheet>.btn{padding:9px 15px}.recent small{font-size:12.5px}.tools{grid-template-columns:1fr 1fr 46px}.menu{max-height:calc(100dvh - 76px);overflow:auto;width:min(310px,calc(100vw - 16px))}.chips.seas .chip{padding:8px 10px;font-size:13px}.tabs button{padding:11px 4px;font-size:14px}.head input[type=text]{flex:1 1 0;padding:9px 10px}
    .edbody{display:flex;flex-direction:column;padding:12px 10px 26px}.acts{margin-top:0}
    .shufcard{order:-1;margin-bottom:14px}.hero{order:-1;display:grid;grid-template-columns:96px minmax(0,1fr);gap:14px;align-items:center;margin-bottom:10px}.hpic{height:112px}.hinfo b{font-size:19px;line-height:1.2}.hinfo .star{font-size:min(38px,9.2vw)}.hinfo .slabel{display:none}.hinfo .btn{padding:8px 13px}
    .walk>.mh{padding-bottom:9px}.wcard{flex-wrap:wrap;gap:8px 10px;margin-top:4px}.wcard .vpic{width:54px;height:54px}.wcard .wi{flex:1 1 150px}.wgo{flex:1 1 100%}.wgo .btn{flex:1}.walk .dp{height:min(25vh,200px)}.hinfo .btn{white-space:normal;text-align:left}.pick.wide,.box .pick.wide{grid-template-columns:repeat(2,minmax(0,1fr))}
    .tiles{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.pick{grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.acts .btn{flex:1 1 auto}

    .modal{padding:0;place-items:stretch}
    .box,.box.small,.box.ratebox{width:100%;max-height:none;height:100%;border-radius:0;padding:0 14px calc(env(safe-area-inset-bottom,0px) + 22px)}
    .mh{padding:8px 0;margin:0 -14px;padding-inline:14px 8px;border-bottom:1px solid var(--line)}.mh h3{font-size:17px}
    .box .row2>select{flex:1 1 40%}.box .row2>input[type=search]{flex:1 1 100%}
    .filters{display:grid;grid-template-columns:.78fr 1.1fr 1.02fr 44px;gap:5px}.find::-webkit-search-cancel-button{display:none}.filters.finding{grid-template-columns:minmax(0,1fr) 44px}.filters:not(.finding) .find,.finding select{display:none}.findbtn{display:grid;place-items:center}.filters select{padding-inline:5px;font-size:13.5px!important}
    .rcard{grid-template-columns:minmax(0,1fr);gap:10px}.rimg{height:min(32vh,280px)}.rname{font-size:21px}.rcard .srow{margin:8px 0 2px}.rcard h2{margin:14px 0 7px}
    .star{font-size:clamp(50px,15.4vw,62px)}.stars{gap:clamp(3px,1.4vw,7px)}.slabel{font-size:18px;min-width:6em}
    .step{position:sticky;bottom:calc(-22px - env(safe-area-inset-bottom,0px));background:var(--panel);margin-inline:-14px;padding:10px 14px;border-top:1px solid var(--line)}.step .btn{flex:1 1 auto}
    .keys{display:none}
    .dq{font-size:18px;margin-bottom:8px}.duel{gap:8px}.dp{height:min(35vh,270px)}.dz{padding:9px 14px}.dz+.dz,.dz:has(+.dz){padding:9px 7px}
    .sug{gap:9px}.sug .btn{padding:9px 10px;font-size:13.5px}.stat{grid-template-columns:repeat(2,1fr)}
  }
  @media(max-width:359px){h1{font-size:14.5px}.btn.sync{font-size:11.5px;padding:8px 7px}.mh .nums{display:none}.mh h3{font-size:16px}}
  @media(pointer:coarse) and (min-width:761px){.lnk{padding:10px 0}.btn,select{min-height:40px}.btn.x{min-width:40px;display:grid;place-items:center}.chip{padding:8px 14px;border-radius:18px;min-height:36px}.dz{padding:9px 14px}}
  @media(max-height:520px){.modal{padding:0 8px}.box{border-radius:0}.dp{height:max(96px,calc(100vh - 262px))}.dq{margin-bottom:5px;font-size:16px}.mh{padding:5px 0}.duel~.row2{margin-top:5px!important}.top{padding-block:5px}.newbar{display:none}.rimg{height:230px}}
  @media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}`;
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
  const mount = h('div'), modalMount = h('div'), toastMount = h('div');
  root.append(mount, modalMount, toastMount);
  function attach() { if (!host.isConnected) (document.body || document.documentElement).append(host); }

  let pending = null, listOrder = 'slot';
  let open = false, sel = Math.max(0, Math.min(SLOTS - 1, +get('lo.at', 0) || 0)), shownRows = [], q = '', filter = 'all', notice = null, busy = false;
  function status(t, bad, act) { notice = { t, bad, act }; if (open) render(); }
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
    if (catalog) seedFits();
    render(); inView();
    (window.requestIdleCallback || setTimeout)(() => { if (open && catalog) matchFacts(); });   // ready before you open the first picker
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
  const QUIET = new Set(['music', 'loadingscreen', 'spray', 'emoji', 'toy']);   // these come and go without a word
  const newIds = () => Object.keys(data.fresh).filter(id => data.fresh[id] && ownedSet.has(id) && item(id) && !QUIET.has(item(id).k));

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
    let due = false;
    new MutationObserver(() => { if (!due) { due = true; setTimeout(() => { due = false; check(); }, 200); } }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-url', 'disabled'] });
  }

  // ---------- The main screen ----------
  // The screen is built once. After that each part (top, list, loadout) is redrawn only when what it shows changed.
  const mq = window.matchMedia('(max-width:760px)');
  const phone = () => mq.matches;
  const ICONS = {
    list: 'M4 6h16M4 12h16M4 18h16', grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z', undo: 'M8 5L3.5 9.5 8 14M4 9.5h10a5.5 5.5 0 0 1 0 11h-3', star: 'M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.6 9.7l5.8-.8z', compare: 'M4 5h6v14H4zM14 5h6v14h-6z',
    find: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.3 15.3L20 20', swap: 'M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4', shuffle: 'M3 7h4l10 10h4M18 14l3 3-3 3M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3', season: 'M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9', more: 'M4.6 12h.8M11.6 12h.8M18.6 12h.8', close: 'M6 6l12 12M18 6L6 18', back: 'M15 5l-7 7 7 7', next: 'M9 5l7 7-7 7'
  };
  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p); return s;
  }
  let shell = null, editing = false, menuOpen = false, pageOverflow = null;
  function openLoadout(i) { sel = i; editing = true; put('lo.at', i); render(); inView(); }
  // Keeps the open loadout in sight in the list.
  function inView() { const e = shell && shell.side.lastChild.querySelector('.row[aria-current=true]'), l = e && e.parentNode; if (!e || !l.clientHeight) return; const a = e.getBoundingClientRect(), b = l.getBoundingClientRect(); if (a.top < b.top || a.bottom > b.bottom) l.scrollTop += a.top - b.top - (b.height - a.height) / 2; }
  // The one before or after, going by what the list shows right now.
  function stepTo(d) { const k = shownRows.indexOf(sel), i = k < 0 ? sel + d : shownRows[k + d]; return i >= 0 && i < SLOTS ? i : -1; }
  const typing = () => { const a = root.activeElement; return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  document.addEventListener('keydown', e => {
    if (!open || !shell || modalMount.firstChild || root.querySelector('.viewer') || typing() || e.altKey) return;
    const mod = e.ctrlKey || e.metaKey, arrow = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'z') { if (undoLog.length) undoLast(); }
    else if (!mod && e.key === '/') { const i = shell.side.querySelector('.tools input'); if (i) i.focus(); }
    else if (!mod && arrow && !(root.activeElement && root.activeElement.closest('.stars'))) { const i = stepTo(arrow); if (i >= 0) openLoadout(i); }
    else return;
    e.preventDefault(); e.stopPropagation();
  }, true);
  // On a phone, swipe sideways in a loadout for the one before or after it.
  function swipes(el) {
    let t0 = null;
    el.addEventListener('touchstart', e => { const t = e.touches[0]; t0 = phone() && e.touches.length === 1 && t.clientX > 24 && t.clientX < innerWidth - 24 && !e.target.closest('.stars,.strip,.jump,input') ? { x: t.clientX, y: t.clientY, at: Date.now() } : null; }, { passive: true });
    el.addEventListener('touchend', e => { const t = e.changedTouches[0]; if (!t0 || !t) return; const x = t.clientX - t0.x, y = t.clientY - t0.y; if (Date.now() - t0.at < 700 && Math.abs(x) > 70 && Math.abs(x) > 2.2 * Math.abs(y)) { const i = stepTo(x < 0 ? 1 : -1); if (i >= 0) openLoadout(i); } t0 = null; }, { passive: true });
  }
  mq.addEventListener('change', () => { if (open) { menuOpen = false; render(); } });

  function render() {
    if (open) ggWork();
    // The page behind shouldn't scroll while the organizer covers it.
    const de = document.documentElement;
    if (open && pageOverflow === null) { pageOverflow = de.style.overflow; de.style.overflow = 'hidden'; }
    if (!open && pageOverflow !== null) { de.style.overflow = pageOverflow; pageOverflow = null; }
    if (!open) {
      const n = newIds().length;
      shell = null; editing = menuOpen = false;
      mount.replaceChildren(h('button', { className: 'launch', onclick: openApp }, 'Loadout organizer' + (n ? ' \u2022 ' + n + ' new' : '')));
      renderToast();
      return;
    }
    if (!shell) {
      shell = { top: h('div', {}), side: h('div', { className: 'side' }, h('div', { className: 'tools' }), h('div', { className: 'list' })), ed: h('div', { className: 'ed' }), nav: h('div', { className: 'nav' }), rows: new Map(), sig: {} };
      shell.cols = h('div', { className: 'cols' }, shell.side, shell.ed);
      shell.app = h('div', { className: 'app' }, shell.top, shell.cols, shell.nav);
      mount.replaceChildren(shell.app); swipes(shell.ed);
    }
    renderTop();
    if (!owned || !ownedSet.size) { shell.cols.replaceChildren(startScreen()); shell.cols.className = 'cols one'; renderToast(); return; }
    if (shell.side.parentNode !== shell.cols) shell.cols.replaceChildren(shell.side, shell.ed);
    shell.cols.className = 'cols' + (editing ? ' editing' : '');
    renderSide(); renderEd(); renderToast();
  }

  function startScreen() {
    return h('div', { className: 'start' },
      h('h2', {}, 'First, load your locker'),
      h('ol', {},
        h('li', {}, 'On fortnite.gg/locker, press Get new items' + (phone() ? ' (under More)' : '') + '. It runs Fortnite.gg Companion\'s import, and the organizer picks up the result by itself.'),
        h('li', {}, 'Or run generator_fixed.py. The page it opens is read automatically.'),
        h('li', {}, 'Or press Update locker and paste a locker link you saved.')),
      h('p', {}, 'Each time you import again, your locker here updates. Your loadouts stay as they are.'),
      h('p', {}, 'Already set up on another device? Press the Sync button above and paste your token, and your locker comes over from there.'));
  }

  function renderTop() {
    const outfits = catalog ? ownedOf(['outfit']) : [], used = new Set(data.loadouts.flatMap(l => [l.items.outfit, homeId(l)])), ph = phone();
    const unused = outfits.filter(o => !used.has(o.i.toLowerCase())).length, filled = data.loadouts.filter((l, i) => l.items.outfit || isShuffle(i)).length, off = busy || !outfits.length;
    const act = f => () => { menuOpen = false; renderTop(); f(); };
    const menu = [['', 'Undo last change', undoLast, busy || !undoLog.length, true, undoLog.length ? 'The ' + undoName(undoLog[undoLog.length - 1]) : 'Nothing to undo yet'],
      ['Your locker', 'Get new items', getNew, busy, ph, 'Reads your locker again'], ['Your locker', 'Update locker', lockerModal, busy, true, 'Counts, settings and other ways to update'], ['Your locker', 'Unused outfits', unusedModal, off, true, 'Skins that aren\'t in a loadout'],
      ['Loadouts', 'Try an item on loadouts', () => tryPick(), off, true, 'Pick any item and see who it suits better'], ['Loadouts', 'Match items to skins', matchAllModal, off, true, 'Ideas for many loadouts at once'], ['Loadouts', 'Auto-fill empty', autoFillModal, off, true, 'Puts unused skins in empty loadouts'], ['Loadouts', 'Shuffle loadout', shuffleModal, off, true, 'One slot for your favorites'],
      ['Saved', 'Saved loadouts', () => savedItems(), off, true, 'Items kept for skins that aren\'t in use'], ['Saved', 'Backup', backupModal, busy, true, 'Save everything to a file']].filter(x => x[4]);
    const more = h('div', { className: 'more' },
      h('button', { className: ph ? 'tab' : 'btn', 'data-more': '1', 'aria-expanded': String(menuOpen), onclick: () => { menuOpen = !menuOpen; if (menuOpen && notice && !notice.bad) { notice = null; renderToast(); } renderTop(); } }, ph && icon('more'), 'More'),
      menuOpen && [h('div', { className: 'shade', onclick: () => { menuOpen = false; renderTop(); } }), h('div', { className: 'menu', role: 'menu' }, menu.map(([g, t, f, dis, , hint], i) => [g && (!i || menu[i - 1][0] !== g) && h('h2', {}, g), h('button', { role: 'menuitem', disabled: dis, 'data-hint': hint, onclick: act(f) }, t)]))]);
    const main = [['Rate skins', () => rateModal('outfit'), busy, 'star'], ['Compare', compareModal, off, 'compare'], ['Seasonal', () => seasonalModal(), off, 'season']];
    const n = newIds().length, marks = data.loadouts.filter(hasTodo).length, banner = outfits.length > 0 && seasonBanner();
    shell.top.replaceChildren(...[
      h('div', { className: 'top' },
        h('div', { className: 'who' }, h('h1', {}, 'Loadout organizer'),
          h('span', { className: 'nums' }, h('b', {}, filled + ' / ' + SLOTS), ph ? ' set, ' : ' loadouts set, ', h('b', {}, String(unused)), !ph && [' of ', h('b', {}, String(outfits.length)), ' outfits'], ' unused', owned && h('span', { className: 'when' }, ', locker read ' + ago(owned.updated)))),
        !ph && h('button', { className: 'btn main', disabled: busy, onclick: getNew }, 'Get new items'),
        !ph && main.map(([t, f, dis]) => h('button', { className: 'btn', disabled: dis, onclick: f }, t)),
        !ph && more,
        h('button', { className: 'btn sync' + (syncState.err ? ' warnb' : ''), onclick: syncModal }, syncLabel()),
        h('button', { className: 'btn x', 'aria-label': 'Close the organizer', title: 'Close', onclick: () => { open = false; render(); } }, icon('close'))),
      h('div', { className: 'bars' }, banner, outfits.length > 0 && !banner && versionBanner(),
      n > 0 && h('div', { className: 'note newbar' }, h('span', {}, n + ' new cosmetic' + (n === 1 ? '' : 's')),
        h('button', { className: 'btn', onclick: newModal }, 'See what\'s new')),
      marks > 0 && filter !== 'todo' && h('div', { className: 'note newbar red', 'data-marksbar': '1' }, h('span', {}, many(marks, 'loadout has', 'loadouts have') + ' something to add in Fortnite'), h('button', { className: 'btn', onclick: () => showOnly('todo') }, 'Show ' + (marks === 1 ? 'it' : 'them'))))].filter(Boolean));
    shell.app.classList.toggle('oned', !!editing);
    shell.nav.replaceChildren(...(ph ? [h('button', { className: 'tab', 'aria-current': 'page', onclick: () => { editing = false; menuOpen = false; render(); } }, icon('list'), 'Loadouts'),
      ...main.map(([t, f, dis, ic]) => h('button', { className: 'tab', disabled: dis, onclick: f }, icon(ic), t)), more] : []));
  }

  // Left (or the first phone screen): the 200 loadouts
  function showOnly(f) { filter = f; q = ''; shell.sig.tools = ''; const i = shell.side.querySelector('.tools input'); if (i) i.value = ''; editing = false; render(); }
  function renderSide() {
    const tools = shell.side.firstChild, list = shell.side.lastChild, grid = get('lo.view', '') === 'grid', tsig = [filter, listOrder, !!data.seasonal, grid].join(); list.className = 'list' + (grid ? ' grid' : '');
    if (shell.sig.tools !== tsig) {
      shell.sig.tools = tsig;
      const old = tools.querySelector('input'), search = old || h('input', { type: 'search', placeholder: 'Search loadouts, tags, items', 'aria-label': 'Search loadouts', value: q, 'data-f': 'q', enterKeyHint: 'search', oninput: e => { q = e.target.value; renderSide(); shell.side.lastChild.scrollTop = 0; } });
      const rest = [h('button', { className: 'btn x', 'data-view': '1', 'aria-label': grid ? 'Show as a list' : 'Show as a grid', title: grid ? 'Show as a list' : 'Show as a grid', onclick: () => { put('lo.view', grid ? 'list' : 'grid'); renderSide(); inView(); } }, icon(grid ? 'list' : 'grid')), h('select', { 'aria-label': 'Show', onchange: e => { filter = e.target.value; renderTop(); renderSide(); } },
          [['all', 'All 200'], ['set', 'Set up'], ['empty', 'Empty'], ['problem', 'Needs attention'], ['swaps', 'Has a swap'], ['todo', 'Has a ! (add in Fortnite)'], ...(data.seasonal ? [['seasonal', 'Seasonal slots']] : []), ...SEASONS.map(t => ['season:' + t, t])].map(([v, t]) => h('option', { value: v, selected: filter === v }, t))),
        h('select', { 'aria-label': 'Order', onchange: e => { listOrder = e.target.value; renderSide(); } },
          [['slot', 'Slot order'], ['rating', 'Best rated first']].map(([v, t]) => h('option', { value: v, selected: listOrder === v }, t))),
        listOrder === 'rating' && h('button', { className: 'btn wide', onclick: reorderModal }, 'Make this the slot order')].filter(Boolean);
      if (old) { while (old.nextSibling) old.nextSibling.remove(); tools.append(...rest); } else tools.replaceChildren(search, ...rest);
    }
    const qq = q.toLowerCase();
    const rows = data.loadouts.map((l, i) => ({ l, i })).filter(({ l, i }) => {
      if (filter === 'empty' && (l.items.outfit || isShuffle(i))) return false;
      if (filter === 'set' && !l.items.outfit && !isShuffle(i)) return false;
      if (filter === 'problem' && !problems(l).length) return false;
      if (filter === 'swaps' && !swapNote(l, i)) return false;
      if (filter === 'todo' && !hasTodo(l)) return false;
      if (filter === 'seasonal' && !isSeasonal(i)) return false;
      if (filter.startsWith('season:') && !(l.tags || []).includes(filter.slice(7))) return false;
      if (!qq) return true;
      const hay = [label(l, i), ...(l.tags || []), ...Object.values(l.items).map(id => (item(id) || {}).n || '')].join(' ').toLowerCase();
      return hay.includes(qq) || String(i + 1) === qq;
    });
    if (listOrder === 'rating') { const s = new Map(rows.map(r => [r.i, outfitScore(r.l)])); rows.sort((a, b) => s.get(b.i) - s.get(a.i) || a.i - b.i); }
    shownRows = rows.map(x => x.i); const els = rows.map(({ l, i }) => row(l, i));
    if (!els.length) els.push(h('p', { className: 'none' }, 'No loadouts match.'));
    if (els.length !== list.children.length || els.some((e, k) => list.children[k] !== e)) {
      const at = list.scrollTop; list.replaceChildren(...els); list.scrollTop = at;
    }
  }
  // What a loadout's swap line says: who is in for whom now, or who will swap in and when.
  function swapNote(l, i) {
    if (!l.items.outfit || i < slotFrom()) return '';
    const w = wasOf(l), nm = (k, like) => { const L = lookOf(k); return L.id !== like.split('|')[0] ? shortName(k) : L.st ? L.st.n : 'default style'; };
    if (w) return w.season + ' swap is in. Regular: ' + nm(w.look, wears(l));
    const reg = homeLook(l), on = swapsOn(reg); if (!on.length || !madeIt(reg)) return '';
    return on.map(x => x.seasons.join(', ') + ': ' + nm(x.key, reg)).join('; ');
  }
  function row(l, i) {
    const o = item(l.items.outfit), pr = problems(l), n = Object.keys(l.items).length, sc = outfitScore(l), seas = isSeasonal(i), shuf = isShuffle(i) && !o;
    const st = o && l.styles && l.styles.outfit ? styleById(l.items.outfit, l.styles.outfit) : null, pic = st && st.img ? st.img : o && o.img;
    const title = o || l.name || shuf ? label(l, i) : seas ? 'Empty ' + data.seasonal.season + ' slot' : 'Empty';
    const sub = pr.length ? pr[0] : [shuf ? 'Skins without a loadout' : '', sc > 0.5 ? '\u2605' + starText(sc - 0.5) : '', n ? n + (n === 1 ? ' item' : ' items') : '', (l.tags || []).join(', ')].filter(Boolean).join(' \u00b7 ');
    const swp = pr.length ? '' : swapNote(l, i), sig = [title, sub, swp, pic, pr.length, i === sel, seas && data.seasonal.season, !!o, shuf, todoOf(l).length].join('|'), had = shell.rows.get(i);
    if (had && had.sig === sig) return had.el;
    const el = h('button', { className: 'row' + (o || shuf ? '' : ' empty'), 'aria-current': String(i === sel), onclick: () => openLoadout(i) },
      h('span', { className: 'num', css: seas ? 'color:' + SEASON_COLOR[data.seasonal.season] : '', title: seas ? 'Seasonal slot: ' + setName(data.seasonal) : '' }, '#' + (i + 1)),
      h('span', { className: 'thumb' }, had && had.pic === pic && had.img ? had.img : shuf ? icon('shuffle') : o && img(pic === o.img ? o : Object.assign({}, o, { img: pic })), hasTodo(l) && h('span', { className: 'ex', title: many(todoOf(l).length, 'new item', 'new items') + ' to add in Fortnite', role: 'img', 'aria-label': many(todoOf(l).length, 'new item', 'new items') + ' to add in Fortnite' }, '!')),
      h('span', { className: 'rn' }, h('b', {}, title), h('span', { className: pr.length ? 'warn' : '' }, sub), swp && h('span', { className: 'swp' + (wasOf(l) ? ' on' : '') }, icon('swap'), h('span', {}, swp))));
    shell.rows.set(i, { sig, el, pic, img: el.querySelector('img') });
    return el;
  }

  // Right (or the second phone screen): the selected loadout
  // Every slot of a loadout, with sections side by side where they fit. skip leaves the outfit out.
  function slotGrid(make, extra, skip) {
    return h('div', { className: 'secs' }, SECTIONS.map(([sec, ls]) => { const list = skip ? ls.filter(([k]) => k !== 'outfit') : ls, x = extra ? extra(sec, list).filter(Boolean) : NONE;
      const cells = list.map(([key]) => { const e = make(key), n = /^suv/.test(key) && e.querySelector('.tl small'); if (n) n.textContent = n.textContent.replace(/^SUV /, ''); return e; });
      return h('section', { className: 'sec', 'data-sec': sec }, h('div', { className: 'sech' }, h('h2', {}, sec), x), sec === 'Emotes' ? emoteWheel(cells) : h('div', { className: 'tiles' }, cells)); }));
  }
  // The eight pieces of the wheel, as in Fortnite: 1 at the top, then clockwise. Worked out once, in parts of the wheel's width.
  const WEDGES = (() => {
    const R = .5, r = .285, gap = .008, c = .024, pad = d => Math.asin(gap / d), pt = (d, a) => [.5 + d * Math.sin(a), .5 - d * Math.cos(a)];
    const arc = (d, a, b) => Array.from({ length: 13 }, (_, i) => pt(d, a + (b - a) * i / 12)), bend = (p, q, s) => [1, 2, 3, 4].map(i => { const t = i / 5; return [0, 1].map(z => (1 - t) * (1 - t) * p[z] + 2 * t * (1 - t) * q[z] + t * t * s[z]); });
    return [0, 1, 2, 3, 4, 5, 6, 7].map(n => {
      const a = (n - .5) * Math.PI / 4, b = (n + .5) * Math.PI / 4, side = (d, s) => pt(d, s ? b - pad(d) : a + pad(d)), out = arc(R, a + pad(R) + c / R, b - pad(R) - c / R), inn = arc(r, b - pad(r) - c / r, a + pad(r) + c / r);
      const ps = [...out, ...bend(out[12], side(R, 1), side(R - c, 1)), side(R - c, 1), side(r + c, 1), ...bend(side(r + c, 1), side(r, 1), inn[0]), ...inn, ...bend(inn[12], side(r, 0), side(r + c, 0)), side(r + c, 0), side(R - c, 0), ...bend(side(R - c, 0), side(R, 0), out[0])];
      const xs = ps.map(p => p[0]), ys = ps.map(p => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, t = Math.max(...ys) - y, pc = v => (v * 100).toFixed(2) + '%', mix = (1 + Math.sin(n * Math.PI / 4)) / 2, hue = (p, q) => Math.round(p + (q - p) * mix);
      return 'left:' + pc(x) + ';top:' + pc(y) + ';width:' + pc(w) + ';height:' + pc(t) + (n % 2 ? ';--s:' + ({ 1: 11, 3: -13, 5: 13, 7: -11 })[n] + '%;--w:62%;--b:' + (n === 3 || n === 5 ? '15%' : '0') : n % 4 ? ';--p:84%' : '') + ';--c:rgb(' + [hue(66, 40), hue(88, 106), hue(178, 208)] + ');--clip:polygon(' + ps.map(p => pc((p[0] - x) / w) + ' ' + pc((p[1] - y) / t)).join(',') + ')';
    });
  })();
  // hub goes in the middle. Without one, the middle says what you're pointing at.
  function emoteWheel(cells, hub) {
    const full = cells.filter(e => !/^(Empty|Choose )/.test((e.querySelector('.tile') || e).title)).length, num = h('b', {}), what = h('span', {}), rest = () => { num.textContent = full + ' / 8'; what.textContent = 'emotes'; }; rest();
    const on = n => () => { const e = cells[n].querySelector('.tile') || cells[n]; num.textContent = n + 1; what.textContent = e.querySelector('.nm').textContent.trim() || 'Empty'; };
    return h('div', { className: 'ewheel', role: 'group', 'aria-label': 'Emote wheel', onmouseleave: rest, onfocusout: rest }, cells.map((e, n) => h('div', { className: 'wc', css: WEDGES[n], onmouseenter: on(n), onfocusin: on(n) }, e, h('i', { className: 'wno', 'aria-hidden': 'true' }, n + 1))), h('div', { className: 'ehub' }, hub || [num, what]));
  }
  // Slots you could still fill. Music and loading screens stay on shuffle, and a decal needs its car.
  function emptySlots(l) {
    return Object.keys(SLOT).filter(k => !l.items[k] && !['outfit', 'music', 'loading'].includes(k) && (/decal$/.test(k) ? !!l.items[k === 'decal' ? 'body' : 'suvbody'] && ownedOf(['decal']).some(x => carsOf(x.i.toLowerCase()).includes(l.items[k === 'decal' ? 'body' : 'suvbody'])) : ownedOf(SLOT[k].kinds).length > 0));
  }
  // One empty slot after another: pick something and the next one opens.
  function gapsModal(at) {
    const passed = new Set(), here = () => data.loadouts[at], who = here().items.outfit; let n = 0;
    const next = () => {
      const l = here(), ks = l.items.outfit === who ? emptySlots(l).filter(k => !passed.has(k)) : [], k = ks[0];
      if (!k) { closeModal(); status(n ? 'That was the last empty slot of #' + (at + 1) + '.' : 'Nothing was added to #' + (at + 1) + '.'); return; }
      pickModal(k, k === 'wrap1' && !WRAPS.some(w => l.items[w]), { at, here, put: () => { n++; save(); }, name: '#' + (at + 1), back: next, left: ks.length, skip: () => { for (const z of k === 'wrap1' && !WRAPS.some(w => here().items[w]) ? WRAPS : [k]) passed.add(z); next(); } });
    };
    next();
  }
  function renderEd() {
    const l = data.loadouts[sel], u = usage(), ed = shell.ed, oid = l.items.outfit, o = item(oid);
    const ph = phone(), sig = JSON.stringify([ph, stepTo(-1), stepTo(1), sel, l.tags, l.items, l.styles, todoOf(l), data.loadouts.filter(hasTodo).length, Object.values(l.items).map(id => [(u[id] || []).length, ownedSet.has(id), score(id)]), useStyles(), !!catalog, data.seasonal && isSeasonal(sel), oid && rating(wears(l)), oid && swapText(wears(l)), isShuffle(sel), swapNote(l, sel), Object.keys(data.gear).filter(k => /^[~^@]/.test(k)).join(), oid && fitOn(l, sel), oid && fitOn(l, sel) && fitText(fitOn(l, sel), homeId(l))]);
    const nameBox = ed.querySelector('[data-f=name]');
    if (shell.sig.ed === sig && shell.sig.l === l) { if (nameBox && root.activeElement !== nameBox && nameBox.value !== l.name) nameBox.value = l.name; return; }
    const moved = shell.sig.sel !== sel, at = ed.scrollTop;
    shell.sig.ed = sig; shell.sig.sel = sel; shell.sig.l = l;   // a sync or an Undo can put a new copy in this slot
    const step = d => h('button', { className: 'btn x', 'aria-label': d < 0 ? 'Previous loadout' : 'Next loadout', title: d < 0 ? 'Previous' : 'Next', disabled: stepTo(d) < 0, onclick: () => { const i = stepTo(d); if (i >= 0) openLoadout(i); } }, icon(d < 0 ? 'back' : 'next'));
    const key = o && ((l.styles && l.styles.outfit && styleById(oid, l.styles.outfit) && l.styles.outfit) || oid), L = o && lookOf(key);
    const worn = wasOf(l), leave = () => { closeModal(); render(); }, skinBtns = L ? [h('button', { className: 'btn', 'data-hint': 'A few quick questions work out its rating', onclick: () => quizModal([key], {}) }, 'Compare it'),
      !isShuffle(sel) && h('button', { className: 'btn', 'data-replace': '1', 'data-hint': 'Your best skins without a loadout take it on, one by one', onclick: () => replaceModal(sel, leave) }, 'Find a replacement'),
      h('button', { className: 'btn', 'data-swap': '1', 'data-hint': 'Takes over a regular slot while its season is on', onclick: () => swapModal(worn ? worn.look : key, leave) }, worn ? 'Standing in for ' + shortName(worn.look) : swapText(key)),
      sel >= slotFrom() && !fitOn(l, sel) && h('button', { className: 'btn', 'data-fit': '1', 'data-hint': 'Same skin and slot, with its own items for each season', onclick: () => fitModal(homeId(l), leave) }, 'New look each season')].filter(Boolean) : [];
    const tags = () => h('div', { className: 'chips one', role: 'group', 'aria-label': 'Season tags' }, SEASONS.map(t => seasonChip(() => { const c = data.loadouts[sel]; return c.tags || (c.tags = []); }, t, () => { save(); render(); if (ph) more(); })),
      (l.tags || []).filter(t => !SEASONS.includes(t)).map(t => h('button', { className: 'chip', title: 'Remove this old tag', onclick: () => { l.tags = l.tags.filter(x => x !== t); save(); render(); if (ph) more(); } }, t + ' \u00d7')));
    const bare = !Object.keys(l.items).length, others = [h('button', { className: 'btn', 'data-copyto': '1', disabled: Object.keys(l.items).length < 2, 'data-hint': 'Its emotes, cars or anything else, in as many as you like', onclick: () => emotesModal(sel, '') }, 'Copy items to others'), h('button', { className: 'btn', 'data-hint': 'Put this whole loadout in another slot', onclick: () => moveModal(sel) }, 'Move or copy'), h('button', { className: 'btn', disabled: bare && !l.name, 'data-hint': 'Empty this slot', onclick: () => clearModal(sel) }, 'Clear')];
    // On a phone everything but the two main buttons is one tap away instead of above your items.
    function more() { renderEd.more(); }
    renderEd.more = () => { const c = data.loadouts[sel]; modal('small sheet', h('h3', {}, '#' + (sel + 1) + ' ' + label(c, sel)), h('h2', {}, 'Season tags'), renderEd.tags(), h('h2', {}, 'This loadout'), renderEd.others(), renderEd.skin().length > 0 && [h('h2', {}, 'This skin'), renderEd.skin()], undoLog.length > 0 && [h('h2', {}, 'Oops'), h('button', { className: 'btn', onclick: () => { closeModal(); undoLast(); } }, 'Undo the ' + undoName(undoLog[undoLog.length - 1]))]); };
    renderEd.tags = tags; renderEd.others = () => others; renderEd.skin = () => skinBtns;
    const gaps = oid || isShuffle(sel) ? emptySlots(l).length : 0, hero = L && h('div', { className: 'hero' },
      h('button', { className: 'hpic', 'aria-label': 'See ' + L.name + ' larger', css: 'background:' + tint(o), onclick: e => viewer(e.currentTarget.querySelector('img').src, L.name) }, keepPic('hero', L)),
      h('div', { className: 'hinfo' }, h('b', {}, o.n), h('small', {}, [L.st && L.st.n + ' style', o.s && o.s + ' set', o.sr].filter(Boolean).join(' \u00b7 ')),
        starInput(rating(key), n => { data.ratings[key] = n; save(); render(); }),
        !ph && h('div', { className: 'row2' }, skinBtns)));
    const shufCard = !oid && isShuffle(sel) && h('div', { className: 'shufcard' }, icon('shuffle'), h('b', {}, SHUFFLE), h('p', {}, 'This loadout gives skins without their own a chance to show up. You can still pick the other items here.'), h('button', { className: 'btn main', onclick: shuffleModal }, 'Which skins to favorite'));
    ed.replaceChildren(
      h('div', { className: 'head' },
        h('button', { className: 'btn x only-ph', 'data-back': '1', 'aria-label': 'Back to all loadouts', onclick: () => { editing = false; render(); } }, icon('list')),
        h('span', { className: 'num' }, '#' + (sel + 1)),
        h('input', { type: 'text', placeholder: label(Object.assign({}, l, { name: '' }), sel), 'aria-label': 'Loadout name', value: l.name, 'data-f': 'name', oninput: e => { l.name = e.target.value; save(); renderSide(); } }),
        step(-1), step(1),
        ph && h('div', { className: 'jump', role: 'group', 'aria-label': 'Jump to' }, [['Character', 'Skin'], ['Emotes', 'Emotes'], ['Wraps', 'Wraps'], ['Sports Car', 'Cars'], ['Instruments', 'Instruments']].map(([to, t]) => h('button', { onclick: () => { const e = ed.querySelector('[data-sec="' + to + '"]'), top = to === 'Character' ? 0 : ed.scrollTop + e.getBoundingClientRect().top - ed.getBoundingClientRect().top - 112; ed.scrollTo({ top, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' }); } }, t)))),
      h('div', { className: 'edbody' },
        h('div', { className: 'edmain' },
          !ph && tags(),
          h('div', { className: 'row2 acts' },
            h('button', { className: 'btn main', 'data-suggest': '1', disabled: !oid, onclick: () => suggestModal(sel) }, 'Suggest items'),
            gaps > 0 && h('button', { className: 'btn', 'data-fillgaps': '1', title: 'Goes through the empty slots one after another', onclick: () => gapsModal(sel) }, 'Fill ' + gaps + ' empty'),
            ph ? h('button', { className: 'btn', 'data-edmore': '1', onclick: () => more() }, 'More') : others),
          todoBar(l),
          edFit(l),
          edSwaps(l),
          slotGrid(key => todoTile(l, key, tile(l, key, u)), (sec, list) => {
            const any = list.some(([k]) => l.items[k]), quiet = (t, attr, title, go) => h('button', Object.assign({ className: 'lnk', title, onclick: go }, attr), t);
            const unlike = list[0][0] === 'suvbody' && Object.keys(TWIN).some(k => l.items[k] && (l.items[k] !== l.items[TWIN[k]] || ((l.styles || {})[k] || '') !== ((l.styles || {})[TWIN[k]] || '')));
            return [sec === 'Wraps' && quiet('One for all 7', { 'data-wrapall': '1' }, 'Put one wrap on all 7 slots', () => pickModal('wrap1', true)),
              unlike && quiet('Same as sports car', { 'data-same': '1' }, 'Wheels, trail and boost from the sports car', () => { for (const k in TWIN) if (l.items[k]) { l.items[TWIN[k]] = l.items[k]; setStyle(l, TWIN[k], l.styles && l.styles[k]); } save(); render(); }),
              any && sec !== 'Sidekick' && sec !== 'Character' && quiet('Copy to others', sec === 'Emotes' ? { 'data-emotes': '1' } : { 'data-copy': sec }, 'Put these in other loadouts too', () => emotesModal(sel, sec))];
          })),
        hero || shufCard || ''));
    ed.scrollTop = moved ? 0 : at;
  }

  // In an open loadout: what still has to be added in Fortnite.
  function todoBar(l) {
    const ks = todoOf(l); if (!ks.length) return null;
    const at = sel, more = data.loadouts.map((x, i) => i).filter(i => i !== at && hasTodo(data.loadouts[i])), next = more.find(i => i > at) ?? more[0];
    const wipe = () => { const was = clone(data.loadouts[at].todo); clearTodo(data.loadouts[at]); save(); render(); status('Cleared the ! on #' + (at + 1) + '.', false, ['Undo', () => { data.loadouts[at].todo = was; save(); }]); };
    return h('div', { className: 'todo', 'data-todo': '1' }, h('span', { className: 'ex', 'aria-hidden': 'true' }, '!'), h('span', { className: 'grow' }, many(ks.length, 'new item', 'new items') + ' to add in Fortnite. Tap a ! to clear it.'),
      h('button', { className: 'btn', 'data-cleartodo': '1', onclick: wipe }, 'Clear all'), next !== undefined && h('button', { className: 'btn', 'data-nexttodo': '1', onclick: () => openLoadout(next) }, 'Next loadout with a !'));
  }
  // In an open loadout: which season's look a skin has on, when that changes by season.
  function edFit(l) {
    const on = catalog && l.items.outfit && fitOn(l, sel); if (!on) return null;
    const id = homeId(l), text = fitText(on, id);
    return h('div', { className: 'edsw', 'data-edfit': '1' }, h('div', { className: 'ver' }, h('span', { className: 'st' }, h('b', { css: 'color:' + SEASON_COLOR[on] }, on + ' look'), h('small', { css: 'white-space:pre-wrap' }, text || 'Write down how you set it up, so you can make it again next year.')), h('span', { className: 'vbtn' }, h('button', { className: 'btn', onclick: () => fitModal(id, () => { closeModal(); render(); }) }, 'Seasonal looks'))));
  }
  // In an open loadout: the regular skin and what swaps with it, side by side.
  function edSwaps(l) {
    if (!catalog || !l.items.outfit || sel < slotFrom()) return null;
    const w = wasOf(l), reg = homeLook(l), list = madeIt(reg) ? swapsOn(reg) : [], open = k => swapModal(k, () => { closeModal(); render(); });
    if (!w && !list.length) return null;
    const line = (k, text, more) => [h('div', { className: 'ver' }, lookPic(reg), h('span', { className: 'arr', 'aria-hidden': 'true' }, '\u2192'), lookPic(k), h('span', { className: 'st' }, h('b', {}, shortName(k)), h('small', {}, text), tagDots(k)), h('span', { className: 'vbtn' }, h('button', { className: 'btn', onclick: () => open(k) }, 'Edit'))), more ];
    const saved = allSaved(), see = (id, t) => { const x = saved.find(y => y.id === id); return x && h('div', { className: 'row2', css: 'margin:4px 0 12px' }, h('button', { className: 'btn', 'data-items': id, onclick: () => savedOne(x, null) }, t)); };
    return h('div', { className: 'edsw', 'data-edswaps': '1' }, h('h2', {}, 'Seasonal swap'),
      w && line(wears(l), 'In now for ' + w.season + '. ' + shortName(reg) + ' comes back when you change season.', [h('p', { css: 'margin:4px 0 8px' }, 'Each keeps its own items, so what you change here stays with ' + shortName(wears(l)) + '.'), see('^' + reg, 'See ' + shortName(reg) + '\'s items')]),
      list.filter(x => !w || x.key !== wears(l)).map(x => line(x.key, 'Takes over from ' + shortName(reg) + ' in ' + x.seasons.join(' and ') + (hasGear(data.gear['~' + x.key]) ? ', with its own items' : ''), see('~' + x.key, 'See ' + shortName(x.key) + '\'s items'))));
  }

  // Short messages float above everything, so a full-screen dialog can't hide them.
  let shown = null, toastTimer = 0;
  function renderToast() {
    if (notice === shown) return;
    shown = notice; clearTimeout(toastTimer);
    if (!notice) { toastMount.replaceChildren(); return; }
    const gone = () => { notice = shown = null; toastMount.replaceChildren(); };
    toastMount.replaceChildren(h('div', { className: 'note toast' + (notice.bad ? ' bad' : '') + (notice.act ? ' act' : ''), role: 'status', title: 'Dismiss', onclick: gone }, notice.act ? h('span', { css: 'flex:1 1 170px' }, notice.t) : notice.t, notice.act && h('button', { className: 'btn', css: 'flex:none', onclick: e => { e.stopPropagation(); const go = notice.act[1]; gone(); go(); render(); } }, notice.act[0])));
    if (!notice.bad && !/\.\.\.$|^Approve/.test(notice.t)) toastTimer = setTimeout(gone, notice.act ? 10000 : 6000);
  }

  const tint = x => 'linear-gradient(160deg,' + (RARITY[x && x.r] || '#4a5261') + ',#1a1c22)';
  // One cosmetic in a grid. o: { onclick, small, cls, title, badge, isNew, key, rate, disabled }
  function skinTile(x, o) {
    const id = x && x.i.toLowerCase(), st = x && o.key && o.key !== id ? styleById(id, o.key) : null, dots = st ? st.dots || (st.css ? [st.css] : NONE) : NONE;
    return h('button', { className: 'tile' + (o.cls ? ' ' + o.cls : ''), title: o.title || (x ? x.n : 'Empty'), disabled: o.disabled, onclick: o.onclick },
      h('span', { className: 'pic', css: x ? 'background:' + tint(x) : '' }, img(st && st.img ? Object.assign({}, x, { img: st.img }) : x), o.isNew && h('span', { className: 'new' }, 'NEW'), o.badge && h('span', { className: 'badge' }, o.badge), x && o.rate !== false && starBadge(id, st && st.key), dots.length > 0 && h('span', { className: 'dots' }, dots.map(c => h('i', { css: 'background:' + c })))),
      h('span', { className: 'tl' }, o.small && h('small', {}, o.small), h('span', { className: 'nm' }, o.name || (x ? x.n : '')), o.sub && h('span', { className: 'sb' }, o.sub)));
  }
  // Long grids add tiles as you scroll, so opening one with hundreds of items is quick.
  const CHUNK = 60; let lazy = [];
  function fillGrid(grid, list, make) {
    let n = 0; const add = () => { grid.append(...list.slice(n, n + CHUNK).map(make)); n += CHUNK; };
    grid.replaceChildren(); grid.scrollTop = 0; grid.dataset.total = list.length; add();
    lazy = lazy.filter(z => z.grid !== grid);   // ones no longer on screen go at the next scroll; one not on screen yet has to stay
    if (n < list.length) lazy.push({ grid, near: () => { const e = grid.lastElementChild; return e && e.getBoundingClientRect().top < innerHeight + 700; }, more: () => { add(); return n < list.length; } });
  }
  modalMount.addEventListener('scroll', () => { lazy = lazy.filter(z => { let go = z.grid.isConnected; while (go && z.near()) if (!z.more()) return false; return go; }); }, { capture: true, passive: true });
  // Big pictures that stay on screen between redraws are reused, so they don't flash.
  const kept = new Map();
  function keepPic(where, L) {
    const k = where + ' ' + L.key; let p = kept.get(k);
    if (!p) { p = fullPic(L); kept.set(k, p); if (kept.size > 24) kept.delete(kept.keys().next().value); }
    return p;
  }
  const preload = key => { const L = lookOf(key); if (L.x && L.x.img) keepPic('duel', L); };

  function problems(l) {
    const p = [];
    for (const [k, id] of Object.entries(l.items)) {
      if (!item(id)) p.push(slotName(k) + ' is no longer in the catalog');
      else if (!ownedSet.has(id)) p.push((item(id).n) + ' is not in your locker');
    }
    return p;
  }

  const gearText = id => { const g = id && isGear(id) ? listedGroups(id) : NONE; return g.length > 1 ? 'Has styles' : g.length ? g[0].list.length + 1 + ' styles' : ''; };
  function tile(l, key, u) {
    const s = SLOT[key], id = l.items[key], it = item(id);
    const st = id && l.styles && l.styles[key] ? styleById(id, l.styles[key]) : null;
    if (key === 'outfit' && !id && isShuffle(sel)) return skinTile(null, { small: s.label, name: SHUFFLE, title: SHUFFLE, onclick: shuffleModal });
    const others = id && u[id] ? u[id].filter(i => i !== sel) : [];
    return skinTile(it, { small: s.label, key: st && st.key, cls: id && !ownedSet.has(id) ? 'gone' : '', badge: others.length > 0 && '\u00d7' + (others.length + 1), name: it ? it.n + (st ? ' (' + st.n + ')' : '') : '\u00a0', sub: gearText(id), onclick: () => pickModal(key),
      title: it ? it.n + (others.length ? ' (also in #' + others.map(i => i + 1).join(', #') + ')' : '') : 'Choose ' + s.label });
  }

  function todoTile(l, key, el) {
    if (!todoOf(l).includes(key)) return el;
    const at = sel, id = l.todo[key], n = item(id) ? item(id).n : slotName(key);
    return h('div', { className: 'wtile' }, el, h('button', { className: 'ex', 'data-ex': key, 'aria-label': 'Clear the ! on ' + n, title: 'Added it in Fortnite? Tap to clear', onclick: () => { clearTodo(data.loadouts[at], key); save(); render(); status(n + ' is marked as added.', false, ['Undo', () => { const c = data.loadouts[at]; if (c.items[key] === id) { markTodo(c, key, id); save(); } }]); } }, '!'));
  }

  // ---------- Set matching and auto-fill ----------
  function fillFromSet(l) {
    const o = item(homeId(l));   // the regular skin's set, even while a swap stands in for it
    if (!o || !o.s) return 0;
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
    const outs = sortOutfits(added.map(item).filter(x => x && x.k === 'outfit' && !u[x.i.toLowerCase()] && !isOut(x.i.toLowerCase())), 'newest');
    for (const o of outs) {
      const l = data.loadouts[nextEmpty(true)];
      if (!l) break;
      setOutfit(l, o.i.toLowerCase()); gearUp(l); res.outfits++;
    }
    // A new back bling, pickaxe and so on joins loadouts whose outfit is from the same set, in an empty slot only.
    const extras = added.map(item).filter(x => x && x.s && x.k !== 'outfit');
    data.loadouts.forEach(l => {
      const o = item(homeId(l)); if (!o || !o.s) return;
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
    if (how === 'rating') { const rk = rankOrder(''), at = x => { const n = rk.get(x.i.toLowerCase()); return n === undefined ? 1e6 : n; }, m = new Map(list.map(x => [x, score(x.i.toLowerCase())])); return list.sort((a, b) => m.get(b) - m.get(a) || at(a) - at(b) || (a.a < b.a ? 1 : a.a > b.a ? -1 : 0)); }
    if (how === 'newest') return list.sort((a, b) => a.a < b.a ? 1 : a.a > b.a ? -1 : 0);
    if (how === 'oldest') return list.sort((a, b) => a.a.localeCompare(b.a));
    if (how === 'rarity') return list.sort((a, b) => (rank[b.r] || 0) - (rank[a.r] || 0) || a.n.localeCompare(b.n));
    if (how === 'set') return list.sort((a, b) => (a.s || '\uffff').localeCompare(b.s || '\uffff') || a.n.localeCompare(b.n));
    return list.sort((a, b) => a.n.localeCompare(b.n));
  }

  // ---------- What goes with a skin ----------
  // Every item gets points for each thing it shares with the skin: set, names, series, theme and colors. Your ratings and
  // how often you already use it count too. Colors are read once from the pictures and kept on this device.
  const THEMES = {
    ice: /\b(ic(e|y|icle)s?|frost\w*|frozen|freez\w*|snow\w*|glaci\w*|arctic|polar|blizzard|cryo\w*|chill\w*|winter\w*)\b/, fire: /\b(fire\w*|flam\w+|inferno|burn\w*|embers?|magma|lava|molten|blaz\w+|phoenix|volcan\w*|scorch\w*|ignit\w*|heat\w*)\b/,
    space: /\b(space\w*|astro\w*|cosm\w+|galax\w+|galactic|nebula|lunar|moon\w*|orbit\w*|alien\w*|ufo|planet\w*|celestial|stellar|interstellar|comet|meteor\w*|asteroid)\b/, robot: /\b(mech\w*|robot\w*|cyber\w*|android|drone|machine\w*|\w*bot|circuit\w*|hologra\w*|laser\w*|automat\w*)\b/,
    cat: /\b(cats?|kitt\w+|meow\w*|feline|paws?|purr\w*|lynx|tiger|panther|leopard|lion)\b/, dog: /\b(dogs?|dogg\w*|wolf|wolves|werewol\w+|hounds?|pups?|puppy|howl\w*|canine|fox\w*)\b/, bear: /\b(bears?|pandas?|cuddl\w+|teddy)\b/, bunny: /\b(bunn\w+|rabbits?|hops?|carrots?)\b/,
    bird: /\b(birds?|raven\w*|crow|eagle\w*|owl|feather\w*|chicken|cluck\w*|duck|quack\w*|talons?|beak)\b/, dragon: /\b(dragon\w*|drakes?|wyrm|wyvern)\b/, dino: /\b(dino\w*|rex|raptors?|jurassic|fossil)\b/, bug: /\b(bugs?|insect\w*|spider\w*|webs?|arachn\w*|bees?|butterfl\w+|moth|scorpion)\b/,
    skull: /\b(skull\w*|skelet\w*|bones?|undead|grave\w*|reaper|zombie\w*|crypt\w*|ghoul\w*|death\w*)\b/, spooky: /\b(halloween|ghost\w*|haunt\w*|witch\w*|pumpkin\w*|vampir\w*|bats?|spook\w*|curs\w+|coffin|fright\w*|jack-?o\w*)\b/, xmas: /\b(christmas|santa\w*|holidays?|gingerbread|jingl\w*|merry|elf|elves|nutcracker|ornaments?|winterfest|yule\w*|reindeer|mistletoe|candy cane\w*|krampus|sleigh)\b/,
    candy: /\b(cand\w+|sweets?|sugar\w*|cupcake|lollipop|choco\w*|donuts?|cakes?|gumm\w+|bubble ?gum|sprinkl\w*)\b/, food: /\b(pizza|burgers?|tacos?|bananas?|peely|fries|chef|noodles?|tomato\w*|cook\w*|sushi|waffle|pickles?|fishsticks?)\b/, ocean: /\b(sharks?|fish\w*|seas?|ocean\w*|aqua\w*|tidal|wav(e|es)|coral|scuba|submar\w*|mermaid|octop\w*|tentacle\w*|deep sea|kraken)\b/, pirate: /\b(pirate\w*|plunder\w*|anchors?|buccaneer|swashbuckl\w*|treasure|cutlass)\b/,
    knight: /\b(knight\w*|medieval|castle|valor|crusad\w*|chivalr\w*|paladin|excalibur)\b/, royal: /\b(royal\w*|kings?|queens?|crowns?|throne|regal|emperor|empress|princess|prince)\b/, ninja: /\b(ninja\w*|samurai|shinobi|katana|kunai|ronin|shogun|oni|shuriken)\b/, army: /\b(tactical|soldiers?|recon|commando\w*|military|troopers?|camo\w*|operative|battalion|combat|sergeant|munitions?|special forces)\b/,
    gold: /\b(gold\w*|midas|gild\w*|24k|bling|luxur\w*|diamonds?)\b/, nature: /\b(leaf\w*|leaves|flowers?|floral|vines?|forest|bloom\w*|petals?|garden\w*|nature|roots?|woods?|wooden|bamboo|moss\w*|autumn|harvest|jungle)\b/, west: /\b(cowboys?|western|sheriff|cactus|outlaws?|saddle|rodeo|desert|wild west|lasso)\b/, egypt: /\b(pharaoh\w*|mumm\w+|sphinx|tombs?|ankh|scarab|pyramid\w*|oasis)\b/,
    music: /\b(guitar\w*|djs?|music\w*|bands?|beats?|punk\w*|disco\w*|concert|boombox|headphones|drums?|bass|rockstar|rock and roll|vinyl|k-?pop|idol)\b/, sport: /\b(soccer|football|basketball|goals?|athlet\w*|gym|trophy|stadium|referee|hockey|baseball|dunk\w*|ski\w*|surf\w*|skate\w*|snowboard\w*|touchdown)\b/, race: /\b(rac(e|er|ing|eway)|speedway|driver|turbo|motor\w*|engine|exhaust|drift\w*|pit stop)\b/, magic: /\b(magic\w*|wizard\w*|spell\w*|arcane|mystic\w*|runes?|runic|sorcer\w*|enchant\w*|potion|occult|alchem\w*)\b/,
    holy: /\b(angel\w*|heaven\w*|halo|seraph\w*|divine|ascen\w*|valkyrie)\b/, demon: /\b(demon\w*|devil\w*|hell\w*|infernal|horns?|horned|diabolic\w*)\b/, neon: /\b(neon\w*|glow\w*|synth\w*|retro\w*|arcade|pixel\w*|vapor\w*|8-?bit)\b/, toy: /\b(toons?|toony|cartoon\w*|toys?|plush\w*|balloons?|doodle\w*|sketch\w*|puppets?)\b/, storm: /\b(lightning|thunder\w*|electr\w*|volt\w*|shock\w*|tempest)\b/,
    gem: /\b(crystal\w*|gems?|prism\w*|shard\w*|geode|amethyst|ruby|sapphire|emerald)\b/, dark: /\b(shadow\w*|midnight|void\w*|noir|eclipse|darkness|nightmare\w*|obsidian)\b/, love: /\b(hearts?|loves?|lovely|valentine\w*|cupid|crush|romance)\b/, crime: /\b(heist\w*|vault\w*|gang\w*|mob|cash|bank|robber\w*|spy|spies|undercover|secret agent)\b/, school: /\b(school|varsity|student|class(room)?|homework|anime|manga)\b/, steam: /\b(steampunk|gears?|cogs?|clockwork|brass)\b/, slime: /\b(slim(e|y)|slurp\w*|toxic|ooze|goo\w*|radioactive|biohazard|acid)\b/, hero: /\b(superhero\w*|heroic|capes?|vigilante|masked)\b/, veggie: /\b(guac\w*|avocado|melon|pineapple|strawberr\w*|berr(y|ies)|fruits?|lemon|citrus)\b/
  };
  const THEME_NAME = { ice: 'ice and snow', fire: 'fire', space: 'space', robot: 'robots', cat: 'cats', dog: 'wolves and dogs', bear: 'bears', bunny: 'bunnies', bird: 'birds', dragon: 'dragons', dino: 'dinosaurs', bug: 'bugs', skull: 'skulls', spooky: 'spooky', xmas: 'Christmas', candy: 'candy', food: 'food', ocean: 'ocean', pirate: 'pirates', knight: 'knights', royal: 'royal', ninja: 'ninjas', army: 'military', gold: 'gold', nature: 'nature', west: 'western', egypt: 'Egypt', music: 'music', sport: 'sports', race: 'racing', magic: 'magic', holy: 'angels', demon: 'demons', neon: 'neon', toy: 'cartoon', storm: 'lightning', gem: 'crystals', dark: 'shadows', love: 'hearts', crime: 'heists', school: 'school and anime', steam: 'steampunk', slime: 'slime', hero: 'heroes', veggie: 'fruit' };
  const themesIn = t => { const s = String(t).toLowerCase(); return Object.keys(THEMES).filter(k => THEMES[k].test(s)); };
  // Words that say little about what something looks like.
  const DULL = new Set('the and for with from your this that pack back bling wrap glider contrail pickaxe axes axe blade blades edge style skin outfit emote dance custom decal wheels trail boost team squad crew elite super ultra mega original classic special edition fortnite battle royale number part duo'.split(' '));
  const wordsOf = x => (x.n + ' ' + x.s).toLowerCase().replace(/['\u2019]s\b/g, '').split(/[^a-z0-9\u00c0-\uffff]+/).filter(w => w.length > 3 && !DULL.has(w) && !/^\d+$/.test(w));
  let facts = null;
  // How rare each word and theme is in the whole catalog, so a shared rare one counts for more.
  function matchFacts() {
    if (facts && facts.of === catalog) return facts;
    const words = new Map(), themes = new Map(), info = new Map(); let n = 0;
    for (const k in catalog) {
      const x = catalog[k]; if (x.k === 'banner' || x.j) continue; n++;
      const w = [...new Set(wordsOf(x))], h = x.h || themesIn(x.n + ' ' + x.s); info.set(k, { w, h });
      for (const y of w) words.set(y, (words.get(y) || 0) + 1);
      for (const y of h) themes.set(y, (themes.get(y) || 0) + 1);
    }
    const top = Math.log(Math.max(n, 2)), weight = m => { const o = {}; for (const [k, c] of m) o[k] = Math.log(n / c) / top; return o; };
    return facts = { of: catalog, words, info, theme: weight(themes) };
  }

  // ---- Colors ----
  const lab = (r, g, b) => {
    const f = v => { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }, R = f(r), G = f(g), B = f(b);
    const l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B), m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B), s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B);
    return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s];
  };
  // The main colors of a picture: up to 6 groups of [lightness, a, b, share]. On skins, plain skin tones count for less.
  function paletteOf(px, person) {
    const bins = new Map();
    for (let i = 0; i < px.length; i += 4) {
      if (px[i + 3] < 140) continue;
      const k = (px[i] >> 4) << 8 | (px[i + 1] >> 4) << 4 | px[i + 2] >> 4, b = bins.get(k) || [0, 0, 0, 0]; b[0] += px[i]; b[1] += px[i + 1]; b[2] += px[i + 2]; b[3]++; bins.set(k, b);
    }
    let list = [...bins.values()].map(b => { const c = lab(b[0] / b[3], b[1] / b[3], b[2] / b[3]), ch = Math.hypot(c[1], c[2]), hue = Math.atan2(c[2], c[1]) * 57.3; return [c[0], c[1], c[2], person && ch > .035 && ch < .125 && hue > 25 && hue < 78 && c[0] > .42 ? b[3] * .25 : b[3]]; });
    const out = [];
    while (list.length && out.length < 6) {
      const vivid = c => c[3] * (1 + 6 * Math.hypot(c[1], c[2])), top = list.reduce((a, c) => vivid(c) > vivid(a) ? c : a), near = [], far = [];
      for (const c of list) (Math.hypot((c[0] - top[0]) * .6, c[1] - top[1], c[2] - top[2]) < .085 ? near : far).push(c);
      const w = near.reduce((n, c) => n + c[3], 0); out.push([0, 1, 2].map(i => near.reduce((n, c) => n + c[i] * c[3], 0) / w).concat(w)); list = far;
    }
    const all = out.reduce((n, c) => n + c[3], 0) || 1;
    return out.map(c => [c[0], c[1], c[2], c[3] / all]).filter(c => c[3] > .025);
  }
  const packPal = p => p.map(c => [c[0] * 1000, c[1] * 1000 + 500, c[2] * 1000 + 500, c[3] * 1000].map(v => Math.max(0, Math.min(1295, Math.round(v))).toString(36).padStart(2, '0')).join('')).join('');
  const openPal = t => { const o = []; for (let i = 0; i + 8 <= t.length; i += 8) { const v = [0, 2, 4, 6].map(j => parseInt(t.substr(i + j, 2), 36)); o.push([v[0] / 1000, (v[1] - 500) / 1000, (v[2] - 500) / 1000, v[3] / 1000]); } return o; };
  let palText = get('lo.colors', null) || {}, noPal = new Set(), pals = new Map(), colorsFail = false;
  const picOf = key => { const id = key.split('|')[0], x = item(id), st = key !== id && styleById(id, key); return st && st.img || x && x.img || ''; };
  function colorsOf(key) { let p = pals.get(key); if (!p && palText[key]) { p = openPal(palText[key]); pals.set(key, p); } return p || null; }
  const needColors = keys => [...new Set(keys)].filter(k => palText[k] == null && !noPal.has(k) && picOf(k));
  function picBytes(url) {
    return new Promise((yes, no) => gmXhr({ method: 'GET', url, timeout: 30000, anonymous: true, responseType: 'arraybuffer', onload: r => r.status === 200 && r.response && typeof r.response !== 'string' ? yes(r.response) : no(new Error('no picture')), onerror: () => no(new Error('network')), ontimeout: () => no(new Error('timeout')) }));
  }
  const crossPic = url => new Promise((yes, no) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => yes(i); i.onerror = () => no(new Error('blocked')); i.src = url; });
  let brush = null, viaPage = false;
  async function readColors(key) {
    const url = picOf(key); let pic = null;
    let raw = null; if (!viaPage) try { raw = await picBytes(url); } catch (e) { if (e.message !== 'no picture') throw e; }
    if (raw) pic = await createImageBitmap(new Blob([raw]));
    else { pic = await crossPic(url); viaPage = true; }   // some script managers can't hand over pictures; the page can
    if (!brush) { const c = document.createElement('canvas'); c.width = c.height = 48; brush = c.getContext('2d', { willReadFrequently: true }); }
    brush.clearRect(0, 0, 48, 48); brush.drawImage(pic, 0, 0, 48, 48); if (pic.close) pic.close();
    const x = item(key.split('|')[0]); return packPal(paletteOf(brush.getImageData(0, 0, 48, 48).data, x && x.k === 'outfit'));
  }
  // Reads the colors still missing, a few pictures at a time. step(done, total) runs as it goes; stop() ends it early.
  async function fetchColors(keys, step, stop) {
    const todo = needColors(keys), total = todo.length; let done = 0, bad = 0, good = 0; if (!total || colorsFail) return;
    const keep = () => { try { put('lo.colors', palText); } catch (e) { /* no room: keep them for now only */ } };
    const run = async () => {
      while (todo.length && !(stop && stop()) && !(bad >= 12 && !good)) {
        const k = todo.shift(); try { palText[k] = await readColors(k); good++; } catch (e) { noPal.add(k); bad++; }
        done++; if (good && good % 150 === 0) keep(); if (step) step(done, total);
      }
    };
    await Promise.all(Array.from({ length: 6 }, run));
    if (good) keep(); if (!good && bad >= 12) colorsFail = true;
  }
  const loud = c => c[3] * (.3 + Math.min(1, Math.hypot(c[1], c[2]) / .14)) * (c[0] < .16 ? .5 : 1);
  // 0 to 1: how well two sets of colors go together. Strong colors count more than grays.
  function colorFit(p, q) {
    const side = (a, b) => { let s = 0, w = 0; for (const c of a) { let d = 9; for (const e of b) d = Math.min(d, Math.hypot((c[0] - e[0]) * .55, c[1] - e[1], c[2] - e[2]) + (e[3] < .06 ? .03 : 0)); const l = loud(c); s += l * Math.exp(-(d * d) / .0072); w += l; } return w ? s / w : 0; };
    return .6 * side(q, p) + .4 * side(p, q);
  }

  // ---- Points ----
  const PLAIN_SERIES = /icon|gaming|creator|legends/i, NO_COLOR = new Set(['emote', 'emoji', 'spray', 'toy', 'music', 'loadingscreen', 'banner']);
  // How well an item goes with a skin's look. u: usage(). Returns { pts, why }.
  function matchOf(look, id, u) {
    const f = matchFacts(), oid = look.split('|')[0], o = item(oid), x = item(id), a = f.info.get(oid), b = f.info.get(id); if (x && x.j) { const r = score(id); return { pts: r ? (r - 5) * .045 : 0, why: r >= 9 ? 'You rate it highly' : '' }; } if (!o || !x || !a || !b) return { pts: 0, why: '' };
    let pts = 0, why = '', best = .16; const add = (n, t) => { pts += n; if (t && n > best) { best = n; why = t; } };
    if (o.s && x.s === o.s) add(1.4, 'Same set');
    else { const w = a.w.find(y => (f.words.get(y) || 0) <= 14 && b.w.includes(y)); if (w) add(.75, 'Goes with ' + w[0].toUpperCase() + w.slice(1)); }
    if (o.sr && x.sr === o.sr) add(PLAIN_SERIES.test(o.sr) ? .06 : .34, o.sr.replace(/ series$/i, '').replace(/^./, c => c.toUpperCase()) + ' too');
    const both = a.h.filter(y => b.h.includes(y)).sort((y, z) => f.theme[z] - f.theme[y]);
    if (both.length) add(Math.min(.8, .62 * f.theme[both[0]] + .2 * (both.length - 1)), 'Theme: ' + THEME_NAME[both[0]]);
    if (!NO_COLOR.has(x.k)) { const p = colorsOf(look), q = colorsOf(id); if (p && q) { const c = colorFit(p, q); add(c * .95, c > .42 ? 'Colors match' : ''); } }
    if (o.a && x.a && o.a.slice(0, 10) === x.a.slice(0, 10)) add(.1, '');
    // Christmas and Halloween things only belong on skins like that.
    for (const h of ['xmas', 'spooky']) if (b.h.includes(h) && !a.h.includes(h) && !(o.s && o.s === x.s)) pts -= h === 'xmas' ? .45 : .2;
    const r = score(id); if (r) add((r - 5) * .045, r >= 9 ? 'You rate it highly' : '');
    const n = u && u[id] ? u[id].length : 0;
    if (NO_COLOR.has(x.k)) { if (n) add(Math.min(.15, .02 * n), n > 4 ? 'One you use a lot' : ''); } else pts -= Math.min(.42, .07 * n);   // spread the visible items around
    return { pts, why };
  }
  const PARTS = [['gear', 'Back bling, pickaxe, glider, contrail, aura', ['backpack', 'pickaxe', 'glider', 'contrail', 'aura'], true], ['emotes', 'Emotes', [1, 2, 3, 4, 5, 6, 7, 8].map(n => 'emote' + n), true], ['wraps', 'Wraps (one for all 7)', [1, 2, 3, 4, 5, 6, 7].map(n => 'wrap' + n), true],
    ['car', 'Sports Car', ['body', 'decal', 'wheels', 'trail', 'boost'], true], ['suv', 'SUV / Truck', ['suvbody', 'suvdecal', 'suvwheels', 'suvtrail', 'suvboost'], true], ['inst', 'Instruments', ['guitar', 'bass', 'drums', 'mic', 'keytar'], true], ['side', 'Sidekick', ['sidekick'], true], ['kicks', 'Kicks (not every skin can wear them)', ['kicks'], false], ['banner', 'Banner icon', ['banner'], false]];
  const slotKinds = key => key.startsWith('emote') ? ['emote'] : SLOT[key].kinds;   // sprays and emojis stay your own pick
  // The best items for one slot, best first.
  function rankFor(look, key, u, bodyId) {
    let list = ownedOf(slotKinds(key));
    if (key === 'body' || key === 'suvbody') list = list.filter(x => bodyFits(x.i.toLowerCase(), key));
    if (key === 'decal' || key === 'suvdecal') list = bodyId ? list.filter(x => carsOf(x.i.toLowerCase()).includes(bodyId)) : [];
    return list.map(x => { const id = x.i.toLowerCase(), m = matchOf(look, id, u); return { id, pts: m.pts, why: m.why }; }).filter(m => { const r = score(m.id); return !r || r > 2; }).sort((a, b) => b.pts - a.pts || (item(b.id).a || '').localeCompare(item(a.id).a || ''));
  }
  const TWIN_OF = { suvwheels: 'wheels', suvtrail: 'trail', suvboost: 'boost' };
  // Suggestions for a loadout: slot -> { id, why, list }. With empty, slots that already have something are left alone.
  function suggestFor(l, slots, empty, u) {
    const look = wears(l), out = {}; if (!look) return out;
    const has = k => out[k] ? out[k].id : l.items[k], taken = new Set(Object.entries(l.items).filter(([k]) => empty || !slots.includes(k)).map(([, v]) => v)), cache = {};
    for (const key of slots) {
      if (empty && l.items[key]) continue;
      if (/^wrap/.test(key)) {   // one wrap everywhere
        const one = Object.keys(out).find(k => /^wrap/.test(k)), mine = empty && slots.map(k => /^wrap/.test(k) && l.items[k]).find(Boolean);
        if (mine) { out[key] = { id: mine, why: 'Like your other wraps', list: [] }; continue; }
        if (one) { out[key] = out[one]; continue; }
      }
      const twin = TWIN_OF[key]; if (twin && has(twin)) { out[key] = { id: has(twin), why: 'Same as the sports car', list: out[twin] ? out[twin].list : [] }; continue; }
      const kind = slotKinds(key).join(), body = key === 'decal' ? has('body') : key === 'suvdecal' ? has('suvbody') : '', ck = kind + body + (kind === 'body' ? key : '');
      const list = cache[ck] || (cache[ck] = rankFor(look, key, u, body)), top = list.find(m => !taken.has(m.id));
      if (top) { taken.add(top.id); out[key] = { id: top.id, why: top.why, list }; }
    }
    return out;
  }
  function useSuggestions(l, picks, only, mine) {
    let n = 0;
    for (const key in picks) { if (only && !only.has(key)) continue; const id = picks[key].id; if (l.items[key] === id) continue; assignItem(l, key, id); if (mine) doneNew(id); n++; }
    dropDecal(l, 'body'); dropDecal(l, 'suvbody'); return n;
  }
  // Every picture the suggestions need for these looks and slots.
  const colorKeys = (looks, slots) => [...looks, ...ownedOf([...new Set(slots.flatMap(slotKinds))]).filter(x => !NO_COLOR.has(x.k)).map(x => x.i.toLowerCase())];

  // ---------- Cars ----------
  // Fortnite doesn't publish which bodies are SUVs or which decals fit, so this goes by names.
  // A body you've put in an SUV / Truck slot anywhere counts as one from then on.
  const SUV_NAME = /behemoth|cybertruck|\burus\b|cayenne|macan|\bjeep\b|wrangler|gladiator|cherokee|\bram\b|f-?[12]50|bronco|sierra|silverado|hummer|turtle van|hearse|pacifica|\bastro\b|patty wagon|recoil av|stampede|mystery machine|battle bus|\bsuv\b|\btruck\b|defender|\bg[- ]?(class|wag[oe]n)\b|\bg ?63\b|escalade|tahoe|land cruiser|4runner|tacoma|tundra|hilux|range rover|rivian|warthog/i;
  function inSuv(id) {
    if (data.loadouts.some(l => l.items.suvbody === id)) return true;
    const x = item(id); return !!x && (SUV_NAME.test(x.n) || /suv/i.test(x.i));
  }
  const bodyFits = (id, key) => key === 'suvbody' ? inSuv(id) : !inSuv(id) || data.loadouts.some(l => l.items.body === id);
  const plain = t => ' ' + String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9\u00c0-\uffff]+/g, ' ').trim() + ' ';
  const carStem = x => x.i.replace(/^(id_)?(car)?(body|skin)_?/i, '');   // CarBody_Endo, ID_Body_Sourdough, CarSkin_SourdoughAW, ID_Skin_Sourdough_Livery
  let carIndex = null;
  // The bodies a decal is for, as a list of ids. Empty when neither its internal name nor its description gives it away.
  function carsOf(id) {
    if (!carIndex || carIndex.of !== catalog) carIndex = { of: catalog, got: new Map(), cars: Object.entries(catalog).filter(([, x]) => x.k === 'body').map(([k, x]) => ({ id: k, stem: carStem(x).toLowerCase(), name: plain(x.n) })) };
    let r = carIndex.got.get(id); if (r) return r;
    const x = item(id), raw = x ? carStem(x) : '', stem = raw.toLowerCase(), f = x && x.f ? plain(x.f) : '', longest = (list, by) => { const n = Math.max(0, ...list.map(by)); return list.filter(c => by(c) === n); };
    const a = longest(carIndex.cars.filter(c => c.stem.length > 1 && stem.startsWith(c.stem) && !/^[a-z]/.test(raw.slice(c.stem.length))), c => c.stem.length), b = f ? longest(carIndex.cars.filter(c => c.name.length > 3 && f.includes(c.name)), c => c.name.length) : [];
    r = new Set([...a, ...b].map(c => c.id));
    const said = f.replace(/ custom (decal|style) $| decal $/, ' ');
    if (!r.size) longest(carIndex.cars.filter(c => c.stem.length > 3 && stem.startsWith(c.stem)), c => c.stem.length).forEach(c => r.add(c.id));
    if (!r.size && said.length > 5) carIndex.cars.filter(c => c.name.includes(said)).forEach(c => r.add(c.id));
    carIndex.got.set(id, r = [...r]); return r;
  }
  // A new body takes off a decal that's known to be for another car. Returns that decal's name.
  function dropDecal(l, key) {
    const d = key === 'body' ? 'decal' : key === 'suvbody' ? 'suvdecal' : '', id = d && l.items[d], cars = id ? carsOf(id) : NONE;
    if (!cars.length || cars.includes(l.items[key])) return '';
    removeItem(l, d); return item(id).n;
  }

  // ---------- Dialogs ----------
  const closeModal = () => { modalMount.replaceChildren(); lazy = []; duelKeys = null; };
  // Every dialog has the same top line: its title, its own buttons, and a close button that stays in view.
  function modal(cls, ...kids) {
    let head = kids[0];
    if (head.tagName === 'H3') { head = h('div', {}, head, h('button', { className: 'btn x', 'aria-label': 'Close', title: 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))); kids[0] = head; }
    head.className = 'mh';
    const box = h('div', { className: 'box ' + cls, role: 'dialog', 'aria-modal': 'true', tabindex: '-1', 'aria-label': head.querySelector('h3').textContent }, ...kids);
    modalMount.replaceChildren(h('div', { className: 'modal', onclick: e => { if (e.target === e.currentTarget) { closeModal(); render(); } } }, box));
    // On a computer you can type right away. On a phone that would pop up the keyboard.
    (!phone() && matchMedia('(hover:hover)').matches && box.querySelector('input[type=search]:not(.find),input[type=number],input[type=password]') || box).focus({ preventScroll: true });
  }
  document.addEventListener('keydown', e => {
    const big = e.key === 'Escape' && root.querySelector('.viewer'); if (big) { e.stopImmediatePropagation(); e.preventDefault(); big.remove(); return; }
    // Escape in the rating search clears it first
    const f = e.key === 'Escape' && modalMount.querySelector('.find'); if (f && f.value) { e.stopImmediatePropagation(); e.preventDefault(); f.value = ''; f.dispatchEvent(new Event('input')); const b = f.closest('.filters'); if (b) b.classList.remove('finding'); f.blur(); }
  }, true);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && modalMount.firstChild) { closeModal(); render(); } }, true);

  // Puts one loadout's emotes in as many others as you like. Empty loadouts stay empty, so auto-fill can still use them.
  // sec is the part to start with, or '' for everything but the skin.
  function emotesModal(from, sec) {
    const src = clone(data.loadouts[from]), parts = SECTIONS.map(([t, ls]) => [t, ls.map(x => x[0]).filter(k => k !== 'outfit')]).filter(([, ks]) => ks.some(k => src.items[k]));
    const picked = new Set(parts.map(p => p[0]).filter(t => sec === '' || t === (sec || 'Emotes'))); let ks, mine; const which = () => { ks = parts.filter(p => picked.has(p[0])).flatMap(p => p[1]); mine = ks.filter(k => src.items[k]); }; which();
    const can = data.loadouts.map((l, i) => i).filter(i => i !== from && (hasStuff(data.loadouts[i]) || isShuffle(i))), on = new Set();
    let q = '', keep = false; const none = SLOTS - 1 - can.length;
    const grid = h('div', { className: 'pick' }), go = h('button', { className: 'btn main', 'data-go': '1', onclick: apply });
    const say = () => { go.disabled = !on.size || !mine.length; go.textContent = 'Copy to ' + on.size; };
    const tileOf = i => { const l = data.loadouts[i], t = skinTile(item(l.items.outfit), { key: wears(l), small: '#' + (i + 1), name: label(l, i), cls: on.has(i) ? 'sel' : '', badge: on.has(i) && '✓', rate: false, onclick: () => { if (on.has(i)) on.delete(i); else on.add(i); t.replaceWith(tileOf(i)); say(); } }); t.setAttribute('aria-pressed', String(on.has(i))); return t; };
    const shown = () => can.filter(i => !q || ('#' + (i + 1) + ' ' + label(data.loadouts[i], i) + ' ' + (data.loadouts[i].tags || []).join(' ')).toLowerCase().includes(q));
    const draw = () => { fillGrid(grid, shown(), tileOf); say(); };
    const quick = (t, f) => h('button', { className: 'btn', onclick: () => { on.clear(); can.filter(f).forEach(i => on.add(i)); draw(); } }, t);
    function apply() {
      const before = new Map([...on].map(i => [i, clone(data.loadouts[i])])); let n = 0;
      for (const i of on) { const l = data.loadouts[i]; let hit = false; for (const k of mine) if (!(keep && l.items[k])) { const isNew = todoOf(src).includes(k) && l.items[k] !== src.items[k]; l.items[k] = src.items[k]; if (isNew) markTodo(l, k, l.items[k]); setStyle(l, k, src.styles && src.styles[k]); hit = true; } if (hit) { dropDecal(l, 'body'); dropDecal(l, 'suvbody'); n++; } }
      save(); render();
      modal('small', h('h3', {}, 'Done'), h('p', {}, n ? (only() ? 'The emotes' : 'The items') + ' from #' + (from + 1) + ' are in ' + many(n, 'loadout', 'loadouts') + ' now.' : 'Nothing changed. Those loadouts had nothing empty there.'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => { closeModal(); render(); } }, 'OK'),
          n > 0 && h('button', { className: 'btn', onclick: () => { for (const [i, l] of before) for (const k of [...ks, 'decal', 'suvdecal']) { const c = data.loadouts[i]; if (l.items[k]) c.items[k] = l.items[k]; else delete c.items[k]; setStyle(c, k, l.styles && l.styles[k]); } save(); closeModal(); status('Undone. Those loadouts have their old items back.'); render(); } }, 'Undo')));
    }
    const only = () => picked.size === 1 && picked.has('Emotes'), ttl = h('h3', {}), items = h('div', { className: 'stiles strip', css: 'margin-bottom:10px' });
    const shows = () => { which(); ttl.textContent = 'Copy ' + (only() ? 'emotes' : 'items') + ' from #' + (from + 1); items.replaceChildren(...mine.map(k => { const x = item(src.items[k]); return h('div', { className: 'stile', title: x ? x.n : '' }, h('span', { className: 'sp' }, x && x.img ? h('img', { src: x.img, alt: '' }) : ''), h('span', { className: 'sn' }, x ? x.n : src.items[k]), h('span', { className: 'sr' }, slotName(k))); })); say(); };
    const partChip = ([t]) => { const c = h('button', { className: 'chip', 'data-part': t, onclick: () => { if (picked.has(t)) picked.delete(t); else picked.add(t); paint(); shows(); } }, t === 'Character' ? 'Back bling and so on' : t), paint = () => { c.setAttribute('aria-pressed', String(picked.has(t))); c.style.background = picked.has(t) ? '#ffd84a' : ''; }; paint(); return c; };
    shows();
    modal('scroll', h('div', {}, ttl, go, h('button', { className: 'btn x', 'aria-label': 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
      h('div', { className: 'chips', role: 'group', 'aria-label': 'What to copy' }, parts.map(partChip)), items,
      h('div', { className: 'chips' }, [[false, 'Replace what they have'], [true, 'Only fill empty slots']].map(([v, t]) => { const c = h('button', { className: 'chip', 'data-keep': String(v), 'aria-pressed': String(v === keep), css: v === keep ? 'background:#ffd84a' : '', onclick: e => { keep = v; for (const y of c.parentNode.children) { const me = y === c; y.setAttribute('aria-pressed', String(me)); y.style.background = me ? '#ffd84a' : ''; } } }, t); return c; })),
      h('div', { className: 'row2' }, quick('All ' + can.length, () => true), data.seasonal && quick('Seasonal (1 to 15)', i => i < SEASONAL), data.seasonal && quick('The rest', i => i >= SEASONAL), quick('None', () => false),
        h('input', { type: 'search', className: 'find grow', placeholder: 'Search loadouts', 'aria-label': 'Search loadouts', oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } })),
      h('p', {}, ['Slots that are empty in #' + (from + 1) + ' are left alone.', none > 0 && many(none, 'empty loadout is', 'empty loadouts are') + ' skipped.'].filter(Boolean).join(' ')),
      grid);
    draw();
  }

  // Sets or clears (k = '') the style in one slot.
  function setStyle(l, key, k) { const t = TWIN[key], st = l.styles || {}; if (t && l.items[t] && l.items[t] === l.items[key] && (st[t] || '') === (st[key] || '')) setStyle(l, t, k); if (k) (l.styles || (l.styles = {}))[key] = k; else if (l.styles) delete l.styles[key]; if (key === 'outfit' && l.styles) delete l.styles.was; }
  // Pictures of every style of an item, a row for each choice it has. cur() is what's set now, on(k) saves a new one. Null if it has none.
  // Car items also get a way to say that the game shows other colors for them.
  function styleRows(id, cur, on, strip) {
    const it = item(id); if (!hasColors(it)) return styleList(id, cur, on, strip);
    const host = h('div', {}), car = it.k === 'body' || it.k === 'decal';
    const draw = open => {
      const pal = carPalette(id), set = v => { if (v === carPalette(id, false)) delete data.pal[id]; else data.pal[id] = v; save(); render(); draw(true); };
      const chip = (t, me, v) => h('button', { className: 'chip', 'data-pal': v, 'aria-pressed': String(me), css: me ? 'background:#ffd84a' : '', onclick: () => set(v) }, t), p = pal[1] || '';
      host.replaceChildren(styleList(id, cur, on, strip) || h('p', { css: 'margin:0 0 8px' }, it.n + ' has one fixed look.'),
        !open ? h('button', { className: 'btn', 'data-tune': '1', css: 'margin:0 0 12px', onclick: () => draw(true) }, 'Not the colors Fortnite shows?')
          : h('div', { className: 'sgroup', role: 'group', 'aria-label': 'Which colors ' + it.n + ' has' }, h('p', { css: 'margin:0 0 8px' }, 'Pick what Fortnite shows for ' + it.n + '. It\'s remembered for this one.'),
            h('div', { className: 'chips' }, car && [['s', 'Small grid (' + gridFor(it, 's').length + ')'], ['b', 'Big grid (' + gridFor(it, 'b').length + ')'], ['n', 'No grid']].map(([g, t]) => chip(t, pal[0] === g, g + p)), chip('Painted styles', !!p, pal[0] + (p ? '' : 'p')))));
    };
    draw(false); return host;
  }
  function styleList(id, cur, on, strip, multi) {
    const it = item(id), gear = multi || isGear(id), groups = gear ? groupsOf(id).map(g => Object.assign({}, g, { list: g.list.filter(x => !data.noStyle[x.key]) })).filter(g => g.list.length) : stylesOf(id).length ? [{ name: 'Style', first: 'Default', list: stylesOf(id) }] : [];
    if (!groups.length) return null;
    const box = h('div', {}), rows = groups.map(g => {
      const mine = () => { const w = styleKeys(cur()); return g.list.find(x => w.includes(x.key)) || null; };
      const pick = x => { const keep = gear ? groups.filter(o => o !== g).flatMap(o => o.list.filter(y => styleKeys(cur()).includes(y.key))) : []; on(groups.flatMap(o => o.list).filter(y => y === x || keep.includes(y)).map(y => y.key).join(JOIN)); draw(); };
      const make = (x, n, pic) => { const k = x ? x.key : id, b = h('button', { className: 'stile', title: n, onclick: () => pick(x) }, h('span', { className: 'sp' }, pic ? h('img', { src: pic, alt: '', loading: 'lazy' }) : /^(no\b|off$|without)/i.test(n) ? h('b', {}, '\u2715') : it.img ? h('img', { src: it.img, alt: '', loading: 'lazy' }) : ''), h('span', { className: 'sn' }, n), h('span', { className: 'sr' }, rating(k) && (x || !gear) ? '\u2605' + starText(rating(k)) : x ? '\u00a0' : 'Default')); b.x = x; return b; };
      if (g.col) {
        const say = h('span', {}), clear = h('button', { className: 'btn', 'data-nocolor': '1', onclick: () => pick(null) }, g.first), grid = g.col === 'grid';
        const sw = g.list.map(x => { const b = grid ? h('button', { className: 'sw', title: x.n, 'aria-label': x.n, css: 'background:' + x.css, onclick: () => pick(x) }) : h('button', { className: 'pt', title: x.n, onclick: () => pick(x) }, h('i', { css: 'background:' + x.css }), h('span', {}, x.n)); b.x = x; return b; });
        box.append(h('div', { className: 'sgroup' }, h('div', { className: 'colh' }, h('h2', {}, g.name), say, clear), h('div', { className: (grid ? 'sws' : 'pts') + (strip ? ' strip' : ''), role: 'group', 'aria-label': g.name }, sw)));
        return () => { const m = mine(); say.textContent = m ? m.n : g.first; clear.style.visibility = m ? '' : 'hidden'; for (const b of sw) b.setAttribute('aria-pressed', String(b.x === m)); };
      }
      const list = [make(null, g.first === 'Default' || !gear ? it.n : g.first, g.pic || it.img), ...g.list.map(x => make(x, x.n, x.sw || x.img))];
      box.append(h('div', { className: 'sgroup' }, groups.length > 1 && h('h2', {}, g.name), h('div', { className: 'stiles' + (strip ? ' strip' : ''), role: 'group', 'aria-label': g.name }, list)));
      return () => { const m = mine(); for (const b of list) b.setAttribute('aria-pressed', String(b.x === m)); };
    });
    const draw = () => rows.forEach(f => f());
    draw(); return box;
  }
  // Right after picking something with styles: which one? The item is already in the slot, so closing this is fine too.
  function styleStep(id, at, keys, back, o) {
    const here = o ? o.here : () => data.loadouts[at], one = () => groupsOf(id).length === 1, done = o ? () => { render(); o.back(); } : () => { closeModal(); render(); };
    const rows = styleRows(id, () => (here().styles || {})[keys[0]], k => { const c = here(); for (const z of keys) if (c.items[z] === id) setStyle(c, z, k); (o ? o.put : save)(); render(); if (one()) done(); });
    modal('scroll', h('div', {}, h('h3', {}, (listedGroups(id).length ? 'Which style of ' : 'Which color for ') + item(id).n + '?'), h('button', { className: 'btn', onclick: back }, 'Back'), h('button', { className: 'btn main', onclick: done }, 'Done')), colorsFor(id).length > 0 && h('p', { 'data-step': id }, 'Pick one you have unlocked.' + (ONE_WAY[item(id).k] ? ' Not all of these come in every color.' : '')), rows);
  }

  // A skin picked by hand gets its own items back in place of the ones in that slot, which stay saved with the skin they were on.
  function wearSaved(l, i, old) {
    const mine = JSON.stringify([sortObj(strip(l.items)), sortObj(strip(l.styles))]); if (!dress(l, '', true)) return;
    if (mine === JSON.stringify([sortObj(strip(l.items)), sortObj(strip(l.styles))])) return;
    const id = l.items.outfit;
    status(item(id).n + ' has the items it had before.', false, ['Keep the other items', () => {
      const c = data.loadouts[i]; if (c.items.outfit !== id) return;
      const st = {}; if (c.styles && c.styles.outfit) st.outfit = c.styles.outfit;
      c.items = Object.assign({ outfit: id }, strip(old.items)); c.styles = Object.assign(st, strip(old.styles)); c.name = old.name || ''; save();
    }]);
  }

  // ---------- Suggestions ----------
  const MODES = [[true, 'Only fill empty slots'], [false, 'Replace what\'s there']];
  function modeChips(empty, on) {
    const row = h('div', { className: 'chips', css: 'margin:12px 0', role: 'group', 'aria-label': 'What to change' });
    const draw = () => fill(row, MODES.map(([v, t]) => h('button', { className: 'chip', 'data-empty': String(v), 'aria-pressed': String(v === empty), css: v === empty ? 'background:#ffd84a' : '', onclick: () => { empty = v; draw(); on(v); } }, t)));
    draw(); return row;
  }
  // The parts you want suggestions for, remembered on this device.
  const partsOn = () => { const p = get('lo.matchParts', null) || {}; return new Set(PARTS.filter(([k, , , def]) => k in p ? p[k] : def).map(x => x[0])); };
  function partBoxes(on) {
    return h('div', { className: 'parts' }, PARTS.map(([k, t]) => h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: partsOn().has(k), 'data-part': k, onchange: e => { const p = get('lo.matchParts', null) || {}; p[k] = e.target.checked; put('lo.matchParts', p); on(); } }), t)));
  }
  const slotsOn = () => { const p = partsOn(); return PARTS.filter(x => p.has(x[0])).flatMap(x => x[2]); };
  const colorNote = (d, n) => 'Reading colors from the pictures: ' + d + ' of ' + n + '. This only happens once.';

  // One loadout: see every suggestion, change any of them, then use them.
  function suggestModal(i) {
    const l0 = data.loadouts[i], look = wears(l0), L = lookOf(look), body = h('div', {}), note = h('p', { 'data-colors': '1' }), go = h('button', { className: 'btn main', 'data-use': '1', onclick: use }), chosen = {}, off = new Set();
    let empty = slotsOn().some(k => !l0.items[k]), picks = {}, at = null;
    const wrapOf = k => /^wrap/.test(k) ? 'wrap1' : k;
    function plan() {
      const l = data.loadouts[i], slots = slotsOn(), tmp = clone(l);
      for (const k in chosen) if (slots.includes(k) && !(empty && l.items[k])) tmp.items[k] = chosen[k].id;   // a car you chose decides which decals fit
      const u = usage(); picks = suggestFor(tmp, slots.filter(k => !chosen[k]), empty, u);
      for (const k in picks) if (TWIN_OF[k] && chosen[TWIN_OF[k]]) picks[k] = { id: chosen[TWIN_OF[k]].id, why: 'Same as the sports car', list: chosen[TWIN_OF[k]].list };
      for (const k in chosen) if (slots.includes(k) && !(empty && l.items[k])) picks[k] = chosen[k];
      for (const k in picks) if (/^wrap/.test(k) && chosen.wrap1 && !(empty && l.items[k])) picks[k] = chosen.wrap1;
    }
    const live = () => Object.keys(picks).filter(k => !off.has(wrapOf(k)) && data.loadouts[i].items[k] !== picks[k].id);
    function draw() {
      at = null; plan(); const l = data.loadouts[i], secs = [];
      for (const [, list] of SECTIONS) {
        let ks = list.map(x => x[0]).filter(k => picks[k]); if (ks.length && /^wrap/.test(ks[0])) ks = [ks[0]];   // the wraps are all the same, so one tile
        if (!ks.length) continue;
        secs.push(h('h2', {}, SLOT[ks[0]].sec), h('div', { className: 'pick' }, ks.map(k => { const m = picks[k], x = item(m.id), same = l.items[k] === m.id, out = off.has(wrapOf(k)); return skinTile(x, { small: /^wrap/.test(k) ? 'Wraps' : slotName(k), sub: out ? 'Skipped' : same ? 'Already on' : m.why, cls: out ? 'off' : '', rate: false, onclick: () => choose(k) }); })));
      }
      fill(body, secs.length ? secs : h('p', {}, !slotsOn().length ? 'Pick at least one part above.' : empty ? 'Nothing is empty here. Choose "Replace what\'s there" to see other ideas.' : 'You don\'t own anything for these slots.'));
      const n = live().length; go.disabled = !n; go.textContent = n ? 'Use ' + many(n, 'item', 'items') : 'Nothing to change';
    }
    // The other good matches for one slot.
    function choose(k) {
      at = k; const m = picks[k], w = wrapOf(k), box = body.closest('.box'); let list = m.list && m.list.length ? m.list : rankFor(look, k, usage(), k === 'decal' ? (picks.body || {}).id || data.loadouts[i].items.body : k === 'suvdecal' ? (picks.suvbody || {}).id || data.loadouts[i].items.suvbody : '');
      const grid = h('div', { className: 'pick' });
      fill(body, h('div', { className: 'sech' }, h('h2', {}, /^wrap/.test(k) ? 'One wrap for all 7' : slotName(k)), h('div', { className: 'row2', css: 'margin:0' }, h('button', { className: 'btn', 'data-skip': '1', onclick: () => { if (off.has(w)) off.delete(w); else off.add(w); draw(); } }, off.has(w) ? 'Use this slot again' : 'Skip this slot'), h('button', { className: 'btn', onclick: draw }, 'Back'))), grid);
      fillGrid(grid, list, y => skinTile(item(y.id), { sub: y.why, cls: y.id === m.id ? 'sel' : '', rate: true, onclick: () => { chosen[w] = { id: y.id, why: y.why || 'Your pick', list }; off.delete(w); if (k === 'body') delete chosen.decal; if (k === 'suvbody') delete chosen.suvdecal; draw(); } }));
      if (box) box.scrollTop = 0;
    }
    function use() {
      const l = data.loadouts[i], before = clone(l), only = new Set(live()), n = useSuggestions(l, picks, only, true);
      save(); closeModal(); status(many(n, 'item', 'items') + ' added to #' + (i + 1) + '.', false, ['Undo', () => { data.loadouts[i] = before; save(); }]); render();
    }
    modal('scroll', h('div', {}, h('h3', {}, 'Suggestions for ' + L.name), go, h('button', { className: 'btn x', 'aria-label': 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
      modeChips(empty, v => { empty = v; draw(); }), h('details', { className: 'partsbox' }, h('summary', {}, 'What to suggest'), partBoxes(() => { draw(); colors(); })), note, body);
    function colors() {
      if (!needColors(colorKeys([look], slotsOn())).length) { note.textContent = colorsFail ? 'The pictures\' colors couldn\'t be read here, so this goes by set, series, theme and your ratings.' : 'Tap an item to see other good matches.'; return; }
      fetchColors(colorKeys([look], slotsOn()), (d, n) => { note.textContent = colorNote(d, n); }, () => !body.isConnected).then(() => { if (!body.isConnected) return; note.textContent = colorsFail ? 'The pictures\' colors couldn\'t be read here, so this goes by set, series, theme and your ratings.' : 'Tap an item to see other good matches.'; if (!at) draw(); });
    }
    draw(); colors();
  }

  // Every loadout at once, best rated skins first, so they get first pick.
  function matchAllModal() {
    let empty = true, which = 'all', running = false; const body = h('div', {}), go = h('button', { className: 'btn main', 'data-matchall': '1', onclick: run }), last = get('lo.beforeMatch', null);
    const targets = () => data.loadouts.map((l, i) => i).filter(i => data.loadouts[i].items.outfit && !isShuffle(i) && (which === 'all' || (which === 'season') === (i < SEASONAL)));
    const say = () => { const n = targets().filter(i => slotsOn().some(k => !empty || !data.loadouts[i].items[k])).length; go.disabled = !n || !slotsOn().length; go.textContent = n ? (empty ? 'Fill ' : 'Redo ') + many(n, 'loadout', 'loadouts') : 'Nothing to do'; };
    function setup() {
      fill(body, h('p', {}, 'Picks the best matching items you own for each skin, by set, series, theme, colors and your ratings. It spreads items around so the same few don\'t show up everywhere. Music and loading screens are left alone.'),
        modeChips(empty, v => { empty = v; warn.style.display = v ? 'none' : ''; say(); }), warn,
        data.seasonal && h('div', { className: 'row2' }, 'Loadouts:', h('select', { 'aria-label': 'Loadouts', onchange: e => { which = e.target.value; say(); } }, [['all', 'All of them'], ['season', 'Seasonal (1 to 15)'], ['rest', 'The rest']].map(([v, t]) => h('option', { value: v }, t)))),
        partBoxes(say), h('div', { className: 'row2' }, go, h('button', { className: 'btn', onclick: closeModal }, 'Cancel'), last && last.loadouts && h('button', { className: 'btn', 'data-undolast': '1', onclick: () => undo(last) }, 'Put loadouts back to ' + new Date(last.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))));
      say();
    }
    const warn = h('p', { css: 'color:#ffcf8a;display:none' }, 'This changes items you picked yourself in the parts below. You can undo it afterwards.');
    function undo(b) { data.loadouts = b.loadouts.map(clone); save(); gmDel('lo.beforeMatch'); closeModal(); status('Your loadouts are back to how they were.'); render(); }
    async function run() {
      if (running) return; running = true; const msg = h('p', { css: 'font-size:16px;color:#eceef2' }, 'Getting ready...'), slots = slotsOn(), ids = targets();
      fill(body, msg, h('p', {}, 'Keep this open until it\'s done.'));
      await fetchColors(colorKeys(ids.map(i => wears(data.loadouts[i])), slots), (d, n) => { msg.textContent = colorNote(d, n); }, () => !body.isConnected);
      if (!body.isConnected) return;
      const before = { at: Date.now(), loadouts: clone(data.loadouts) }, made = new Map(), was = usage(), u = {};
      // Items being replaced don't count as used. Emotes keep their count: there it shows what you like.
      for (const k in was) { const x = item(k); if (empty || !x || NO_COLOR.has(x.k)) u[k] = [...was[k]]; }
      ids.sort((a, b) => score2(wears(data.loadouts[b])) - score2(wears(data.loadouts[a])) || a - b);
      for (let j = 0; j < ids.length; j++) {
        const i = ids[j], picks = suggestFor(data.loadouts[i], slots, empty, u); made.set(i, picks);
        for (const id of new Set(Object.values(picks).map(p => p.id))) { const x = item(id); if (!NO_COLOR.has(x.k)) (u[id] = u[id] || []).push(i); }
        if (j % 4 === 3) { msg.textContent = 'Matching ' + (j + 1) + ' of ' + ids.length + '...'; await new Promise(r => setTimeout(r)); if (!body.isConnected) return; }
      }
      let n = 0, items = 0; for (const [i, picks] of made) { const c = useSuggestions(data.loadouts[i], picks); if (c) n++; items += c; }
      save(); if (n) try { put('lo.beforeMatch', before); } catch (e) { /* too big to keep past this screen */ }
      render(); fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, n ? many(items, 'item', 'items') + ' placed in ' + many(n, 'loadout', 'loadouts') + '.' : 'Everything already had its best match.'), colorsFail && h('p', {}, 'The pictures\' colors couldn\'t be read here, so this went by set, series, theme and your ratings.'),
        n > 0 && h('p', {}, 'Open any loadout and tap Suggest items to see why something was picked, or to swap it for another good match.'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => { closeModal(); render(); } }, 'Done'), n > 0 && h('button', { className: 'btn', 'data-undo': '1', onclick: () => undo(before) }, 'Undo')));
    }
    const score2 = k => rating(k) || rating(k.split('|')[0]);
    modal('small', h('h3', {}, 'Match items to skins'), body); setup();
  }

  // o is set when this isn't for the open loadout but for one season's version of a skin (see fitSpot).
  // For a style Fortnite has and this list doesn't.
  function mineModal(id, back) {
    const x = item(id), own = data.mine[id] || [], inp = h('input', { type: 'text', maxLength: 40, placeholder: 'Its name in Fortnite', 'aria-label': 'Name of the style' });
    const set = a => { if (a.length) data.mine[id] = a; else delete data.mine[id]; save(); render(); mineModal(id, back); };
    const add = () => { const n = inp.value.replace(/[&|]+/g, ' ').replace(/\s+/g, ' ').trim(); if (n && !own.some(y => y.toLowerCase() === n.toLowerCase())) set([...own, n]); };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    modal('small', h('div', {}, h('h3', {}, 'Styles of ' + x.n), h('button', { className: 'btn', onclick: back }, own.length ? 'Done' : 'Back')),
      h('p', {}, 'Type the name of a style this list doesn\'t have. You can then pick it for ' + x.n + ' in any loadout.'),
      h('div', { className: 'row2' }, inp, h('button', { className: 'btn main', 'data-addmine': '1', onclick: add }, 'Add')),
      own.map(n => h('div', { className: 'ver' }, h('span', { className: 'st' }, h('b', {}, n)), h('span', { className: 'vbtn' }, h('button', { className: 'btn', onclick: () => set(own.filter(y => y !== n)) }, 'Delete')))));
  }
  function pickModal(key, all7, o) {
    const s = SLOT[key], at = o ? o.at : sel, here = o ? o.here : () => data.loadouts[at], commit = o ? o.put : save, leave = o ? () => { render(); o.back(); } : () => { closeModal(); render(); }, l = here(), u = usage(), outfit = item(l.items.outfit);   // here(): a sync can replace it while this is open
    let pq = '', hide = key === 'outfit', order = 'best', season = '', songs = '';
    const isWrap = s.sec === 'Wraps', keys = () => all7 ? SECTIONS.find(x => x[0] === 'Wraps')[1].map(x => x[0]) : [key]; all7 = isWrap && !!all7;
    const grid = h('div', { className: 'pick' }), info = h('p', {});
    const owns = ownedOf(s.kinds), fresh = new Set(newIds());
    // Only what fits this car, unless you ask for everything.
    const carId = key === 'decal' ? l.items.body : key === 'suvdecal' ? l.items.suvbody : '', car = carId && item(carId), isBody = s.kinds[0] === 'body';
    const fit = car ? owns.filter(x => carsOf(x.i.toLowerCase()).includes(carId)) : isBody ? owns.filter(x => bodyFits(x.i.toLowerCase(), key)) : null;
    let all = fit || owns; const look = key === 'outfit' ? '' : wears(l);
    function draw() {
      const qq = pq.toLowerCase();
      let list = all.filter(x => (!qq || (x.n + ' ' + x.s + ' ' + x.sr + ' ' + (x.by || '')).toLowerCase().includes(qq)) && (!songs || (songs === 'jam') === !!x.j) && seasonMatch(x.i.toLowerCase(), season) && !(hide && (u[x.i.toLowerCase()] || []).some(i => i !== at)));
      const setOf = outfit && outfit.s;
      const isNew = x => fresh.has(x.i.toLowerCase()) ? 1 : 0;
      const pts = new Map(list.map(x => [x, score(x.i.toLowerCase())])), rt = x => pts.get(x), fits = look && order === 'best' ? new Map(list.map(x => [x, matchOf(look, x.i.toLowerCase(), u)])) : null;
      if (order === 'newest') list.sort((a, b) => b.a.localeCompare(a.a));
      else if (order === 'name') list.sort((a, b) => a.n.localeCompare(b.n));
      else if (order === 'unrated') list = list.filter(x => !rating(x.i.toLowerCase())).sort((a, b) => b.a.localeCompare(a.a));
      else if (fits) list.sort((a, b) => fits.get(b).pts - fits.get(a).pts || b.a.localeCompare(a.a));
      else list.sort((a, b) => ((setOf && b.s === setOf) - (setOf && a.s === setOf)) || (isNew(b) - isNew(a)) || (rt(b) - rt(a)) || b.a.localeCompare(a.a));
      info.textContent = (list.length === owns.length ? '' : list.length + ' of ') + owns.length + ' owned.' + (car && all === fit ? fit.length ? ' These fit the ' + car.n + '.' : ' You don\'t own a decal for the ' + car.n + '.' : s.kinds[0] === 'decal' && !car ? ' Pick a car body first to see only the ones that fit.' : fits && !isBody ? ' Best matches for ' + outfit.n + ' first.' : '');
      fillGrid(grid, list, x => {
        const id = x.i.toLowerCase(), used = (u[id] || []).filter(i => i !== at);
        return skinTile(x, { cls: setOf && x.s === setOf && key !== 'outfit' ? 'match' : '', isNew: fresh.has(id), badge: used.length > 0 && 'in ' + used.length, sub: key === 'outfit' ? !used.length && id !== homeId(here()) && savedGear(id, here()) ? 'Has saved items' : '' : [x.by, fits && fits.get(x).why, gearText(id)].filter(Boolean).join(' \u00b7 '),
          title: x.n + (x.s ? ' (' + x.s + ' set)' : '') + (used.length ? ', in #' + used.map(i => i + 1).join(', #') : ''), onclick: () => take(x) });
      });
    }
    function take(x) {
      const id = x.i.toLowerCase(), used = (u[id] || []).filter(i => i !== at);
      if (key !== 'outfit') { const rec = get('lo.recent', {}), kd = s.kinds[0]; rec[kd] = [id, ...(rec[kd] || []).filter(y => y !== id)].slice(0, 12); put('lo.recent', rec); }
      const ks = keys(), old = key === 'outfit' && clone(here()); for (const z of ks) assignItem(here(), z, id, season); doneNew(id); if (old && (homeId(old) !== id || wasOf(old))) wearSaved(here(), at, old); const off = dropDecal(here(), key); if (off) status('The ' + off + ' decal is for another car, so it was taken off.'); if (key === 'outfit') { setOut(id, false); const more = !season && used.length && Object.keys(data.extra).find(k => k.split('|')[0] === id && isOwn(k) && !slotsWith(k).length); if (more) setLook(here(), more); }   // already used, but a variant still wants its own slot
          commit(); leave(); const step = () => styleStep(id, at, ks, () => pickModal(key, all7, o), o), ask = () => { if (here().items[key] === id && (o ? modalMount.querySelector('[data-fititems]') : !(modalMount && modalMount.childNodes.length))) step(); }; if (asksStyle(id)) step(); if (ggWaiting(id)) ggWork({ id, then: () => { if (listedGroups(id).length) { render(); if (modalMount.querySelector('[data-step="' + id + '"]')) { if (o) o.back(); else closeModal(); } ask(); } } });
    }
    const lately = key === 'outfit' ? [] : (get('lo.recent', {})[s.kinds[0]] || []).filter(id => id !== l.items[key] && all.some(x => x.i.toLowerCase() === id));
    const recent = lately.length > 0 && h('div', { className: 'recent' }, h('small', {}, 'Used lately'), h('div', { className: 'strip' }, lately.map(id => h('button', { className: 'rtile', title: item(id).n, 'aria-label': item(id).n, css: 'background:' + tint(item(id)), onclick: () => take(item(id)) }, img(item(id))))));
    const now = l.items[key], strip = now && styleRows(now, () => (here().styles || {})[key], k => { const c = here(); for (const z of keys()) if (c.items[z] === now) setStyle(c, z, k); commit(); render(); }, true);
    const title = h('h3', {}), drop = h('button', { className: 'btn', onclick: () => { for (const z of keys()) removeItem(here(), z); commit(); leave(); } });
    const say = () => { title.textContent = 'Choose ' + (all7 ? 'one wrap for all 7 slots' : s.label) + ' for ' + (o ? o.name : '#' + (at + 1)) + (o && o.left ? ' (' + o.left + ' left)' : ''); drop.textContent = all7 ? 'Remove all 7' : 'Remove'; drop.style.display = keys().some(z => here().items[z]) ? '' : 'none'; };
    say();
    modal('', o ? h('div', {}, title, h('button', { className: 'btn', 'data-pickback': '1', onclick: o.skip || o.back }, o.skip ? 'Skip' : 'Back'), o.skip && h('button', { className: 'btn x', 'aria-label': 'Stop filling', title: 'Stop', onclick: () => { closeModal(); render(); } }, icon('close'))) : title, strip && [h('p', { css: 'margin:0 0 6px' }, 'Style for ' + item(now).n), strip],
      isWrap && h('label', { className: 'ck', css: 'margin-bottom:8px' }, h('input', { type: 'checkbox', checked: all7, 'data-all7': '1', onchange: e => { all7 = e.target.checked; say(); } }), 'Put it on all 7 wrap slots'),
      h('div', { className: 'row2' },
        h('input', { type: 'search', placeholder: key === 'music' ? 'Search by song or artist' : 'Search by name, set or series', 'aria-label': 'Search', className: 'grow', oninput: e => { pq = e.target.value; draw(); } }),
        h('select', { 'aria-label': 'Sort', onchange: e => { order = e.target.value; draw(); } },
          [['best', key === 'outfit' ? 'Best rated' : 'Best match'], ['newest', 'Newest'], ['name', 'A to Z'], ...(key === 'outfit' || key === 'backpack' ? [['unrated', 'Not rated yet']] : [])].map(([v, t]) => h('option', { value: v }, t))),
        owns.some(x => x.j) && owns.some(x => !x.j) && h('select', { 'aria-label': 'Kind of music', onchange: e => { songs = e.target.value; draw(); } }, [['', 'All music'], ['pack', 'Lobby music'], ['jam', 'Jam Tracks']].map(([v, t]) => h('option', { value: v }, t))),
        (key === 'outfit' || owns.some(x => tagsOf(x.i.toLowerCase()).length)) && seasonSelect(season, v => { season = v; draw(); }),
        h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: hide, onchange: e => { hide = e.target.checked; draw(); } }), 'Hide used ones'),
        fit && fit.length < owns.length && h('label', { className: 'ck' }, h('input', { type: 'checkbox', 'data-every': '1', onchange: e => { all = e.target.checked ? owns : fit; draw(); } }), isBody ? 'Show every body' : 'Show every decal'),
        drop, now && isGear(now) && !QUIET.has(item(now).k) && h('button', { className: 'lnk', 'data-tryon': '1', onclick: () => tryModal([now], { back: () => pickModal(key, all7, o) }) }, 'Try it on other loadouts'), now && isGear(now) && h('button', { className: 'lnk', 'data-mine': '1', onclick: () => mineModal(now, () => pickModal(key, all7, o)) }, 'Missing a style?')),
      recent, info, grid);
    draw();
    if (look && !NO_COLOR.has(s.kinds[0])) { const need = [look, ...all.map(x => x.i.toLowerCase())]; if (needColors(need).length) fetchColors(need, null, () => !grid.isConnected).then(() => { const box = grid.isConnected && grid.closest('.box'); if (box && box.scrollTop < 60 && order === 'best') draw(); }); }   // better order once the colors are in, unless you're already browsing
    for (const x of strip ? strip.querySelectorAll('[aria-pressed=true]') : []) { const w = x.parentNode; if (w.scrollWidth > w.clientWidth) w.scrollLeft = x.offsetLeft - w.offsetLeft - 60; if (w.scrollHeight > w.clientHeight && w.classList.contains('sws')) w.scrollTop = x.offsetTop - w.offsetTop - 130; }   // the style it wears now is in view
  }

  // ---------- Saved loadouts ----------
  // Every saved set of items that isn't in use right now: [{ id, look, g, what, kind, del }], newest first.
  function allSaved() {
    const out = [], worn = new Set(), good = look => !!item(look.split('|')[0]);
    data.loadouts.forEach((l, i) => { const w = wasOf(l); if (!w) return; worn.add(wears(l)); const g = data.gear['^' + w.look]; if (hasGear(g) && good(w.look) && !sharedHome(l, w.look)) out.push({ id: '^' + w.look, look: w.look, g, kind: 'swap', what: 'Comes back to #' + (i + 1) + ' after ' + w.season }); });
    for (const k in data.gear) if (k[0] === '~') { const look = k.slice(1), g = data.gear[k]; if (worn.has(look) || !hasGear(g) || !good(look)) continue;
      const r = regularOf(look), t = lookTags(look); out.push({ id: k, look, g, kind: 'swap', del: true, what: r ? (t.length ? t.join(' and ') + ' swap' : 'Swap') + ' for ' + regName(r) : 'Used to be a swap' }); }
    for (const k in data.gear) if (k[0] === '@') { const id = k.slice(k.indexOf('>') + 1), s = SEASONS.find(t => fitKey(t, id) === k); if (!s || !data.tailor[id] || data.tailor[id] === s || !item(id) || !hasGear(data.gear[k])) continue; out.push({ id: k, look: id, g: data.gear[k], kind: 'swap', del: true, what: s + ' look' }); }
    for (const [id, list] of gearIndex()) {
      if (!item(id)) continue; const any = list.find(y => !isOwn(y.look)), seen = new Set();
      for (const y of [any, ...list.filter(z => isOwn(z.look))]) { if (!y || seen.has(y.look)) continue; seen.add(y.look); if (ownGear(y.look) !== y.g) continue;
        out.push({ id: y.look, look: y.look, g: y.g, kind: y.set ? 'season' : 'out', del: !y.set, what: y.set ? 'From ' + setName(y.set) : 'Not in a loadout' }); }
    }
    return out.sort((a, b) => (b.g.at || 0) - (a.g.at || 0) || shortName(a.look).localeCompare(shortName(b.look)));
  }
  let savedQ = '', savedKind = '';
  function savedItems(top) {
    const all = allSaved(), grid = h('div', { className: 'pick' }), info = h('p', {}), kinds = [['', 'All of them'], ['swap', 'Swaps and who they replace'], ['season', 'Past seasons'], ['out', 'Not in a loadout']].filter(([v]) => !v || all.some(x => x.kind === v));
    if (!kinds.some(x => x[0] === savedKind)) savedKind = '';
    const text = x => [shortName(x.look), item(x.look.split('|')[0]).n, x.what, x.g.name, ...Object.values(x.g.items).map(id => (item(id) || {}).n)].join(' ').toLowerCase(), texts = new Map(all.map(x => [x, text(x)]));
    const draw = () => {
      const list = all.filter(x => (!savedKind || x.kind === savedKind) && savedQ.split(/\s+/).every(w => texts.get(x).includes(w)));
      info.textContent = !all.length ? 'Nothing here yet. When a skin with items leaves your loadouts, or a seasonal swap comes in, its items are saved here by themselves. They go back on when the skin does.' : many(list.length, 'saved loadout', 'saved loadouts') + ' not in use right now. Items are saved by themselves, and go back on when the skin does.';
      fillGrid(grid, list, x => { const L = lookOf(x.look), n = Object.keys(x.g.items).length; return skinTile(L.x, { key: x.look, name: x.g.name || shortName(x.look), small: many(n, 'item', 'items'), sub: x.what, rate: false, onclick: () => { const at = grid.closest('.box').scrollTop; savedOne(x, () => savedItems(at)); } }); });
    };
    modal('scroll', h('div', {}, h('h3', {}, 'Saved loadouts'), h('button', { className: 'btn x', 'aria-label': 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))), info,
      all.length > 0 && h('div', { className: 'row2' }, h('input', { type: 'search', placeholder: 'Search skins and items', 'aria-label': 'Search saved loadouts', className: 'grow', value: savedQ, oninput: e => { savedQ = e.target.value.trim().toLowerCase(); draw(); } }),
        kinds.length > 2 && h('select', { 'aria-label': 'Show', onchange: e => { savedKind = e.target.value; draw(); } }, kinds.map(([v, t]) => h('option', { value: v, selected: v === savedKind }, t)))), grid);
    draw(); if (top) { const b = grid.closest('.box'); for (let i = 0; i < 40 && b.scrollHeight - b.clientHeight < top; i++) { const was = b.scrollHeight; b.scrollTop = b.scrollHeight; b.dispatchEvent(new Event('scroll')); if (b.scrollHeight === was) break; } b.scrollTop = top; }
  }
  // One of them, laid out like an open loadout. Tap an item to see it larger.
  function savedOne(x, back) {
    const L = lookOf(x.look), secs = SECTIONS.map(([sec, list]) => { const ks = list.map(y => y[0]).filter(k => x.g.items[k]); if (!ks.length) return null;
      return [h('h2', {}, sec), h('div', { className: 'pick' }, ks.map(k => { const id = x.g.items[k], it = item(id), st = it && x.g.styles && x.g.styles[k] && styleById(id, x.g.styles[k]);
        return skinTile(it || null, { key: st && st.key, small: slotName(k), name: it ? it.n + (st ? ' (' + st.n + ')' : '') : 'No longer in the catalog', cls: it && ownedSet.has(id) ? '' : 'gone', rate: false, onclick: () => { if (it) viewer(st && st.img ? st.img : it.img, it.n); } }); }))]; });
    const del = () => { const g = data.gear[x.id]; delete data.gear[x.id]; gearSeen = null; save(); if (back) back(); else { closeModal(); render(); } status('The saved items for ' + shortName(x.look) + ' are gone.', false, ['Undo', () => { data.gear[x.id] = g; gearSeen = null; save(); if (back) back(); }]); };
    modal('scroll', h('div', {}, h('h3', {}, x.g.name || shortName(x.look)), back ? h('button', { className: 'btn', onclick: back }, 'Back') : h('button', { className: 'btn main', onclick: () => { closeModal(); render(); } }, 'Done')),
      h('div', { className: 'vhead' }, lookPic(x.look), h('div', {}, h('b', {}, shortName(x.look)), h('p', {}, x.what + ' \u00b7 ' + many(Object.keys(x.g.items).length, 'item', 'items')))),
      (x.kind !== 'swap' || x.del) && h('div', { className: 'row2' }, x.kind !== 'swap' && ownedSet.has(L.id) && h('button', { className: 'btn main', 'data-place': '1', onclick: () => placeModal(x.look, () => savedOne(x, back)) }, 'Put it in a loadout'), x.del && h('button', { className: 'btn', 'data-forget': '1', onclick: del }, 'Delete these items')), secs);
  }

  function unusedModal() {
    const u = usage();
    let how = 'rating', season = '', text = '';
    const grid = h('div', { className: 'pick' }), info = h('p', {});
    function draw() {
      const all = [...ownedOf(['outfit']).filter(o => !u[o.i.toLowerCase()] && seasonMatch(o.i.toLowerCase(), season)), ...(season && season !== 'none' ? [] : spareLooks())], list = sortOutfits(text ? searchList(all, text) : all, how);
      info.textContent = list.length + ' owned outfits' + (season ? ' (' + (season === 'none' ? 'no season yet' : season) + ')' : '') + ' are not in any loadout. Pick one to put it in the next empty slot.';
      fillGrid(grid, list, o => skinTile(o, { key: o.look, name: o.look ? shortName(o.look) : '', sub: savedGear(o.look || o.i.toLowerCase()) ? 'Has saved items' : '', onclick: () => {
        const i = nextEmpty(false);
        if (i < 0) { placeModal(o.look || lookKey(o.i.toLowerCase()), unusedModal); return; }
        if (o.look) setLook(data.loadouts[i], o.look); else setOutfit(data.loadouts[i], o.i.toLowerCase(), season); dress(data.loadouts[i]); setOut(o.i.toLowerCase(), false); doneNew(o.i.toLowerCase()); save(); closeModal(); openLoadout(i);
      } }));
    }
    modal('', h('h3', {}, 'Unused outfits'),
      h('div', { className: 'row2' }, h('input', { type: 'search', placeholder: 'Search by name, set or style', 'aria-label': 'Search unused outfits', className: 'grow', oninput: e => { text = e.target.value.trim(); draw(); } }), h('select', { 'aria-label': 'Sort', onchange: e => { how = e.target.value; draw(); } },
        [['rating', 'Highest rated first'], ['newest', 'Newest first'], ['oldest', 'Oldest first'], ['rarity', 'Rarity'], ['set', 'By set'], ['name', 'A to Z']].map(([v, t]) => h('option', { value: v }, t))),
        seasonSelect(season, v => { season = v; draw(); })), info, grid);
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
  function starInput(cur, commit, extra) {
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
    return h('div', { className: 'srow' }, wrap, label, extra);
  }
  function outfitScore(l) {
    if (!l.items.outfit) return 0;
    const st = l.styles && l.styles.outfit;
    return (st && rating(st) ? rating(st) : rating(l.items.outfit) || score(l.items.outfit)) + 0.5;
  }
  function seasonChip(list, t, after) {
    const get = typeof list === 'function' ? list : () => list, on = get().includes(t);   // looked up again on the tap: a sync can replace the list
    return h('button', { className: 'chip', 'aria-pressed': String(on), css: on ? 'background:' + SEASON_COLOR[t] : '',
      onclick: () => { const list = get(), i = list.indexOf(t); if (i >= 0) list.splice(i, 1); else list.push(t); after(); } }, t);
  }

  function viewer(src, name) {
    const v = h('div', { className: 'viewer', role: 'dialog', 'aria-label': name, onclick: () => v.remove() },
      h('img', { src, alt: name }), h('p', {}, name + '  \u00b7  tap anywhere to close'));
    root.append(v);
  }

  // ---------- Comparing skins (the maths) ----------
  // Every answer is kept in data.duels as "a~b" -> '1' (a won), '2' (b won) or '0' (about the same).
  // A leading 'k' means you chose to keep the ratings anyway, so the answer no longer counts against them.
  const pairKey = (a, b) => a < b ? a + '~' + b : b + '~' + a;
  const expit = z => 1 / (1 + Math.exp(-z));
  const STEEP = 1.1;            // how sharply half a star of difference shows up in answers
  const DRIFT = 0.8;            // how far (in points) your star rating usually is from your answers
  function duelList(duels) {
    return Object.entries(duels).map(([k, v]) => {
      const i = k.indexOf('~'), r = v.replace('k', '');
      return { k, a: k.slice(0, i), b: k.slice(i + 1), y: r === '1' ? 1 : r === '2' ? 0 : 0.5, kept: v[0] === 'k' };
    });
  }
  // How wrong an answer makes the ratings look: 0 if they agree, else the gap in points.
  function upset(d, rate) {
    const ra = rate(d.a), rb = rate(d.b); if (d.kept || !ra || !rb) return 0;
    if (d.y === 0.5) return Math.abs(ra - rb) >= 4 ? Math.abs(ra - rb) - 2 : 0;
    const gap = d.y === 1 ? rb - ra : ra - rb;
    return gap > 0 ? gap : 0;
  }
  // Best guess of each skin's points from its rating and every answer together.
  function estimate(list, rate) {
    const s = {}, by = {};
    for (const d of list) {
      if (d.kept || !rate(d.a) || !rate(d.b)) continue;
      s[d.a] = rate(d.a); s[d.b] = rate(d.b);
      (by[d.a] || (by[d.a] = [])).push([d.b, d.y]); (by[d.b] || (by[d.b] = [])).push([d.a, 1 - d.y]);
    }
    for (let t = 0; t < 40; t++) for (const k in s) {
      const off = s[k] - rate(k), w = 1 / (DRIFT * DRIFT * (1 + off * off / 2));   // big moves get easier once the answers insist
      let g = -off * w, c = w;
      for (const [o, y] of by[k]) { const p = expit(STEEP * (s[k] - s[o])); g += STEEP * (y - p); c += STEEP * STEEP * p * (1 - p); }
      s[k] = Math.max(0.5, Math.min(10.5, s[k] + g / c));
    }
    return s;
  }
  // The next pair for the big check: skins that look off get follow-up questions, otherwise the least checked skin.
  function nextPair(keys, duels, rate, last, rnd) {
    const list = duelList(duels), n = {}, off = {}, met = new Set(list.map(d => d.k));
    for (const d of list) { n[d.a] = (n[d.a] || 0) + 1; n[d.b] = (n[d.b] || 0) + 1; if (upset(d, rate) >= 2) { off[d.a] = 1; off[d.b] = 1; } }
    const est = estimate(list, rate), cnt = k => n[k] || 0, seen = k => last.includes(k) ? 1 : 0;
    const best = (pool, cost) => { let b = null, c = Infinity; for (const k of pool) { const v = cost(k); if (v < c) { c = v; b = k; } } return b; };
    const suspects = keys.filter(k => off[k] && cnt(k) < 6 && Math.abs((est[k] || rate(k)) - rate(k)) > 0.35);
    if (suspects.length && rnd() < 0.75) {
      const x = best(suspects, k => 3 * seen(k) - 1.5 * Math.abs(est[k] - rate(k)) + 0.5 * rnd());
      const y = best(keys.filter(k => k !== x && !met.has(pairKey(x, k))), k => Math.abs(rate(k) - est[x]) + (off[k] ? 2 : 0) + 3 * seen(k) + rnd());
      if (y) return [x, y];
    }
    const order = keys.map(k => [k, cnt(k) + 3 * seen(k) + rnd()]).sort((a, b) => a[1] - b[1]).slice(0, 25);
    for (const [x] of order) {
      const y = best(keys.filter(k => k !== x && !met.has(pairKey(x, k))), k => cnt(k) + (rate(k) === rate(x) ? 6 : 0.7 * Math.abs(Math.abs(rate(k) - rate(x)) - 2)) + 3 * seen(k) + rnd());
      if (y) return [x, y];
    }
    return null;
  }
  // Rating changes worth looking at: at least 4 answers, two of which disagree with the rating in that direction,
  // and a best guess at least a star half and a bit away. Closer calls are only counted as unsure.
  function suggestions(duels, rate) {
    const list = duelList(duels), est = estimate(list, rate), n = {}, down = {}, up = {};
    for (const d of list) {
      if (d.kept) continue;
      n[d.a] = (n[d.a] || 0) + 1; n[d.b] = (n[d.b] || 0) + 1;
      if (!upset(d, rate)) continue;
      const hi = rate(d.a) > rate(d.b) ? d.a : d.b, lo = hi === d.a ? d.b : d.a;
      (down[hi] || (down[hi] = [])).push(lo); (up[lo] || (up[lo] = [])).push(hi);
    }
    const out = []; let unsure = 0;
    for (const k in est) {
      const from = rate(k), to = Math.max(1, Math.min(10, Math.round(est[k]))), why = to < from ? down[k] : up[k];
      if (to === from || !why) continue;
      if (n[k] < 4 || why.length < 2 || Math.abs(est[k] - from) < 1.3) { if (Math.abs(est[k] - from) >= 1) unsure++; continue; }
      out.push({ key: k, from, to, why, n: n[k] });
    }
    return { list: out.sort((a, b) => Math.abs(b.to - b.from) - Math.abs(a.to - a.from) || b.n - a.n), unsure };
  }
  // One-skin quiz. asked = [{ r: opponent's points, y: 1 better, 0 worse, 0.5 same }]
  const QUIZ_MIN = 5, QUIZ_MAX = 9;
  function belief(asked) {
    let p = Array(10).fill(0.1);
    for (const { r, y } of asked) {
      p = p.map((v, i) => { const d = i + 1 - r; return v * (y === 0.5 ? Math.exp(-d * d / 4.5) : y ? expit(STEEP * d) : expit(-STEEP * d)); });
      const t = p.reduce((a, b) => a + b, 0); p = p.map(v => v / t);
    }
    const mean = p.reduce((a, v, i) => a + v * (i + 1), 0), sd = Math.sqrt(p.reduce((a, v, i) => a + v * (i + 1 - mean) ** 2, 0));
    return { p, mean, sd, points: Math.max(1, Math.min(10, p[9] > 0.5 ? 10 : p[0] > 0.5 ? 1 : Math.round(mean))) };
  }
  const quizDone = asked => asked.length >= QUIZ_MAX || (asked.length >= QUIZ_MIN && belief(asked).sd < 0.95);
  // The most useful opponent is the one you are most likely to be torn about.
  function nextOpponent(pool, asked, rate, rnd) {
    const { p } = belief(asked), used = {};
    asked.forEach(a => { used[a.r] = (used[a.r] || 0) + 1; });
    let b = null, c = Infinity;
    for (const k of pool) {
      const win = p.reduce((a, v, i) => a + v * expit(STEEP * (i + 1 - rate(k))), 0), v = Math.abs(win - 0.5) + 0.03 * (used[rate(k)] || 0) + 0.02 * rnd();
      if (v < c) { c = v; b = k; }
    }
    return b;
  }

  // ---------- Seasonal slots ----------
  // Slots 1 to 15 hold one season at a time. When the season changes, that set is saved under
  // its season and year, so you can look at it or use it again the next year.
  const SEASONAL = 15;
  // Each season's first month, 1 to 12: Winter January, Spring March, Summer April, Fall September, Christmas November.
  const STARTS = [[11, 'Christmas'], [9, 'Fall'], [4, 'Summer'], [3, 'Spring'], [1, 'Winter']];
  const seasonNow = () => { const d = new Date(), m = d.getMonth() + 1; return { season: STARTS.find(x => m >= x[0])[1], year: m < STARTS[3][0] ? d.getFullYear() - 1 : d.getFullYear() }; };
  const setKey = x => x.season + ' ' + x.year;
  // How a set is called: 'Spring 2027', but 'Winter 26-27'.
  const setName = x => String(typeof x === 'string' ? x : setKey(x)).replace(/^(.*Winter) (\d{4})\b/, (m, w, y) => w + ' ' + y.slice(2) + '-' + String(+y + 1).slice(2));
  // The year a season gets when you pick it: the one it's in now, or else this year's.
  const yearOf = t => { const now = seasonNow(); return t === now.season ? now.year : new Date().getFullYear(); };
  const isSeasonal = i => !!data.seasonal && i < SEASONAL;
  const hasStuff = l => !!l && (!!l.name || Object.keys(l.items || {}).length > 0);
  const clone = x => JSON.parse(JSON.stringify(x));
  const nextEmpty = noName => data.loadouts.findIndex((x, i) => !isReserved(i) && !x.items.outfit && !(noName && x.name));
  function archiveCurrent() {
    const set = data.loadouts.slice(0, SEASONAL);
    if (set.some(hasStuff)) data.archive[setKey(data.seasonal)] = { season: data.seasonal.season, year: data.seasonal.year, saved: Date.now(), loadouts: clone(set) };
  }
  // Fills empty seasonal slots with the best rated skins tagged for the season.
  function seasonPicks(s, ok) {
    const rk = rankOrder(s, true), at = k => rk.has(k) ? rk.get(k) : 1e6;
    return ownedOf(['outfit']).flatMap(o => { const id = o.i.toLowerCase(), fit = looksOf(id).filter(k => lookTags(k).includes(s)); if (!fit.length || data.out[id] || standsIn(id, s)) return [];
      const best = fit.reduce((a, k) => rating(a) >= rating(k) ? a : k); return [best, ...fit.filter(k => k !== best && data.extra[k])].map(k => ({ k, a: o.a })); })
      // Where it already is: this look, or another one of the same skin for this season. Its everyday look in a slot doesn't count.
      .filter(({ k }) => { const is = sameLook(k); return ok(data.loadouts.map((l, i) => i).filter(i => { const l = data.loadouts[i]; return l.items.outfit && [homeLook(l), wears(l)].some(x => x === k || is(x) && lookTags(x).includes(s)); })); })
      .sort((a, b) => at(a.k) - at(b.k) || rating(b.k) - rating(a.k) || b.a.localeCompare(a.a));
  }
  function fillSeason(skipUsed) {
    const s = data.seasonal.season, list = seasonPicks(s, used => !used.some(i => i < SEASONAL) && !(skipUsed && used.length));
    let n = 0;
    for (let i = 0; i < SEASONAL && n < list.length; i++) {
      const l = data.loadouts[i]; if (l.items.outfit) continue;
      setLook(l, list[n++].k, s); gearUp(l);
      if (!(l.tags || []).includes(s)) (l.tags || (l.tags = [])).push(s);
    }
    return n;
  }
  // Clears slots 1 to 15 for the season without losing anything: loadouts already tagged for it stay, the
  // others move to empty slots, and what doesn't fit is saved in a list (lowest rated first). dry = only count.
  function setAside(season, dry) {
    const ls = dry ? clone(data.loadouts) : data.loadouts, res = { stay: 0, moved: 0, saved: [] };
    const worth = l => outfitScore(l) > 0.5 ? outfitScore(l) : 5.5;   // unrated counts as average
    const out = [];
    for (let i = 0; i < SEASONAL; i++) {
      if (!hasStuff(ls[i])) { if (!dry) ls[i] = blank(); continue; }
      if ((ls[i].tags || []).includes(season)) { res.stay++; continue; }
      out.push(ls[i]); ls[i] = blank();
    }
    out.sort((a, b) => worth(b) - worth(a));
    for (const l of out) {
      let j = ls.findIndex((x, i) => i >= SEASONAL && !isShuffle(i) && !hasStuff(x));
      if (j < 0) {
        j = isShuffle(SEASONAL) ? SEASONAL + 1 : SEASONAL; for (let i = SEASONAL; i < SLOTS; i++) if (!isShuffle(i) && worth(ls[i]) < worth(ls[j])) j = i;
        if (worth(ls[j]) >= worth(l)) { res.saved.push(l); continue; }
        res.saved.push(ls[j]);
      }
      ls[j] = l; res.moved++;
    }
    return res;
  }
  function startSeasonal(season, year) {
    const res = setAside(season, false);
    data.seasonal = { season, year, skip: '' };
    if (res.saved.length) keepAside(res.saved);
    save(); return res;
  }
  // from: a saved set's name to start from, 'fill' for the best rated tagged skins, or 'empty'.
  function switchSeason(season, year, from, skipUsed) {
    archiveCurrent(); adoptFits();
    const src = data.archive[from] && clone(data.archive[from].loadouts);
    data.seasonal = { season, year, skip: setKey(seasonNow()) };
    for (let i = 0; i < SEASONAL; i++) data.loadouts[i] = src && src[i] ? src[i] : blank();
    // Last season's swaps come out, slots 1 to 15 fill up, then this season's swaps go in.
    data.loadouts.forEach((l, i) => { const w = i >= SEASONAL && wasOf(l); if (w) applyVersions([{ i, to: w.look, back: true }]); });
    lastFits = fitPlan(); applyVersions(lastFits);
    const n = from === 'fill' ? fillSeason(skipUsed) : 0;
    standing = null; applyVersions(versionPlan());
    save(); return n;
  }
  const savedSets = () => Object.keys(data.archive).filter(k => !data.seasonal || k !== setKey(data.seasonal)).sort((a, b) => data.archive[b].saved - data.archive[a].saved);
  const setText = (name, ls) => name + '\n' + ls.map((l, i) => hasStuff(l) ? '#' + (i + 1) + ' ' + label(l, i) + '\n   ' + Object.entries(l.items).map(([k, id]) => { const st = l.styles && l.styles[k] ? styleById(id, l.styles[k]) : null; return slotName(k) + ': ' + ((item(id) || {}).n || id) + (st ? ' (' + st.n + ')' : ''); }).join(' | ') : null).filter(Boolean).join('\n');

  function setTiles(ls, click, emptyToo) {
    return h('div', { className: 'pick' }, ls.map((l, i) => skinTile(item(l.items.outfit), { small: '#' + (i + 1), key: l.styles && l.styles.outfit, name: item(l.items.outfit) ? '' : l.name || 'Empty', disabled: !emptyToo && !hasStuff(l), onclick: () => click(l, i) })));
  }
  // The three season screens, one tap apart.
  const seasonTabs = now => h('div', { className: 'tabs', role: 'group', 'aria-label': 'Seasonal' }, [['slots', 'Slots 1 to 15', () => seasonalModal()], ['swaps', 'Swaps', () => versionsModal()], ['looks', 'Seasonal looks', () => looksModal()]].map(([k, t, go]) => h('button', { 'data-tab': k, 'aria-pressed': String(k === now), onclick: () => { if (k !== now) go(); } }, t)));
  const how = (...t) => h('details', { className: 'how' }, h('summary', {}, 'How this works'), t.map(x => h('p', {}, x)));
  const shut = () => h('button', { className: 'btn x', 'aria-label': 'Close', title: 'Close', onclick: () => { closeModal(); render(); } }, icon('close'));
  function looksModal() {
    const fits = Object.keys(data.tailor).filter(id => data.tailor[id] && item(id) && ownedSet.has(id)).sort((a, b) => item(a).n.localeCompare(item(b).n));
    modal('scroll', h('div', {}, h('h3', {}, 'Seasonal'), h('button', { className: 'btn', 'data-addfit': '1', onclick: () => pickLook('Which skin?', 'Pick a skin you dress up differently for each season. It keeps its slot, and its look and items change.', null, false, k => fitModal(k.split('|')[0], () => looksModal()), () => looksModal()) }, 'Add a skin'), shut()),
      seasonTabs('looks'), how('These skins keep their slot all year, with a look and items of their own for each season. When you change the season, this season\'s are saved and the next ones go in.', 'At Christmas, a skin without a Christmas look keeps its Winter one.'),
      fits.length ? fits.map(id => { const i = fitSlot(id), ready = SEASONS.filter(t => t === data.tailor[id] || fitHas(t, id)); return h('div', { className: 'ver', 'data-fitrow': id }, lookPic(id), h('span', { className: 'st' }, h('b', {}, item(id).n), h('small', {}, i < 0 ? 'Not in a loadout' : 'Slot #' + (i + 1)),
        h('span', { className: 'chips seas' }, SEASONS.map(t => h('button', { className: 'chip', 'data-s': t, title: t + (t === data.tailor[id] ? ': on now' : ready.includes(t) ? ': ready' : ': not set up yet'), css: t === data.tailor[id] ? 'background:' + SEASON_COLOR[t] + ';color:#14161b' : ready.includes(t) ? 'color:' + SEASON_COLOR[t] : 'opacity:.72', onclick: () => fitModal(id, () => looksModal(), t) }, t + (ready.includes(t) ? ' \u2713' : '')))))); }) : h('p', {}, 'None yet. This is for skins you can customize yourself, like Alias or Caper.'));
  }
  function seasonalModal(note) {
    const now = seasonNow();
    if (!data.seasonal) {
      let season = now.season; const info = h('p', {});
      const show = () => {
        const r = setAside(season, true);
        info.textContent = r.stay + r.moved + r.saved.length === 0 ? 'Slots 1 to 15 are empty, so nothing has to move.'
          : [r.stay ? r.stay + ' already tagged ' + season + ' stay where they are.' : '', r.moved ? r.moved + (r.moved === 1 ? ' loadout moves' : ' loadouts move') + ' out of slots 1 to 15 into slots 16 to 200.' : '', r.saved.length ? r.saved.length + ' with the lowest ratings don\'t fit and are saved in a list you can put back from.' : ''].filter(Boolean).join(' ');
      };
      modal('small', h('h3', {}, 'Seasonal slots'),
        h('p', {}, 'Slots 1 to 15 are set aside for one season at a time. When the season changes, the set is saved with its year, so you can look back at it or use it again next year.'),
        h('div', { className: 'row2' }, 'Start with', h('select', { 'aria-label': 'Season to start with', onchange: e => { season = e.target.value; show(); } }, SEASONS.map(t => h('option', { value: t, selected: t === season }, setName({ season: t, year: yearOf(t) }))))),
        info,
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => { const r = startSeasonal(season, yearOf(season)); sel = 0; render(); seasonalModal(); status(setName(data.seasonal) + ' now has slots 1 to 15.' + (r.moved ? ' ' + r.moved + ' loadouts moved to other slots.' : '')); } }, 'Set aside slots 1 to 15'),
          h('button', { className: 'btn', onclick: () => versionsModal() }, 'Swaps'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
      show(); return;
    }
    const cur = data.seasonal, ls = data.loadouts.slice(0, SEASONAL), empty = ls.filter(l => !l.items.outfit).length;
    const twice = ls.map((l, i) => i).filter(i => ls[i].items.outfit && standsIn(ls[i].items.outfit, cur.season));
    let skip = true, sets = savedSets();
    const tagged = ownedOf(['outfit']).filter(o => seasonMatch(o.i.toLowerCase(), cur.season)).length;
    modal('scroll', h('div', { className: 'row2' }, h('h3', {}, 'Slots 1 to 15: ' + setName(cur)), h('button', { className: 'btn', onclick: () => switchModal() }, 'Change season'), shut()),
      seasonTabs('slots'),
      h('p', {}, 'You have ' + tagged + (tagged === 1 ? ' skin' : ' skins') + ' tagged ' + cur.season + '. ' + (tagged ? 'Tap a slot to open it.' : 'Tag some in Rate skins to fill these for you, or tap a slot to choose one yourself.')),
      twice.length > 0 && h('div', { className: 'note newbar', css: 'margin:0 0 12px', 'data-twice': '1' }, h('span', { css: 'flex:1 1 220px' }, twice.map(i => '#' + (i + 1) + ' ' + label(ls[i], i)).join(', ') + (twice.length === 1 ? ' is a swap that already comes' : ' are swaps that already come') + ' in outside these 15.'),
        h('button', { className: 'btn main', onclick: () => { const before = clone(data.loadouts); twice.forEach(i => { data.loadouts[i] = blank(); }); const n = fillSeason(true); save(); render(); seasonalModal(h('div', { className: 'note newbar', css: 'margin:0 0 12px' }, h('span', { css: 'flex:1 1 220px' }, many(twice.length, 'slot', 'slots') + ' freed up' + (n ? ', and ' + n + ' filled with your next best ' + cur.season + ' skins.' : '. No other ' + cur.season + ' skins to add.')), h('button', { className: 'btn', onclick: () => { data.loadouts = before; save(); render(); seasonalModal(); } }, 'Undo'))); } }, 'Replace ' + (twice.length === 1 ? 'it' : 'them'))),
      note, setTiles(ls, (l, i) => { closeModal(); openLoadout(i); }, true),
      h('div', { className: 'row2' },
        empty > 0 && h('button', { className: 'btn main', disabled: !tagged, onclick: () => { const n = fillSeason(skip); save(); render(); seasonalModal(); status(n ? n + ' slots filled with your best rated ' + cur.season + ' skins.' : 'No more ' + cur.season + ' skins to add. Tag more in Rate skins.'); } }, 'Fill ' + empty + ' empty with best ' + cur.season + ' skins'),
        ''),
      empty > 0 && h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: true, onchange: e => { skip = e.target.checked; } }), 'Skip skins that are already in slots 16 to 200'),
      h('h2', {}, 'Saved sets'),
      sets.length ? h('div', { className: 'sets' }, sets.map(k => h('button', { className: 'btn', onclick: () => savedModal(k) }, setName(k) + '  \u00b7  ' + data.archive[k].loadouts.filter(hasStuff).length))) : h('p', {}, 'None yet. ' + setName(cur) + ' is saved here when you change season.'));
  }
  function switchModal(preset) {
    const now = seasonNow(), cur = data.seasonal;
    let season = preset || (now.season !== cur.season ? now.season : SEASONS[(SEASONS.indexOf(cur.season) + 1) % SEASONS.length]), year = yearOf(season), from = 'fill', skip = true;
    const box = h('div', {});
    function draw() {
      const target = season + ' ' + year, same = savedSets().filter(k => data.archive[k].season === season);
      from = data.archive[target] ? target : same[0] || 'fill';
      const opts = [...same.map(k => [k, k === target ? 'Go back to ' + setName(k) + ' as you left it' : 'Start from ' + setName(k)]), ['fill', 'Fill with my best rated ' + season + ' skins'], ['empty', 'Start with 15 empty slots']];
      box.replaceChildren(
        h('div', { className: 'row2' }, 'Season', h('select', { 'aria-label': 'New season', onchange: e => { season = e.target.value; year = yearOf(season); draw(); } }, SEASONS.map(t => h('option', { value: t, selected: t === season }, t))),
          h('select', { 'aria-label': 'Year', onchange: e => { year = +e.target.value; draw(); } }, [-1, 0, 1].map(n => yearOf(season) + n).map(y => h('option', { value: y, selected: y === year }, setName({ season, year: y }).slice(season.length + 1))))),
        target === setKey(cur) ? h('p', {}, setName(target) + ' is already in slots 1 to 15.') : h('div', {}, opts.map(([v, t]) => h('label', { className: 'ck', css: 'padding:6px 0' }, h('input', { type: 'radio', name: 'from', checked: v === from, onchange: () => { from = v; } }), t))),
        h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: skip, onchange: e => { skip = e.target.checked; } }), 'When filling, skip skins that are already in slots 16 to 200'),
        h('div', { className: 'row2', css: 'margin-top:12px' }, h('button', { className: 'btn main', disabled: target === setKey(cur), onclick: () => {
          const old = setKey(cur), was = clone(data.loadouts); switchSeason(season, year, from, skip); sel = 0; render(); const diff = data.loadouts.map((l, i) => ({ i, from: wears(was[i]), to: wears(l), gear: otherItems(l, gearOf(was[i])) })).filter(x => x.i >= SEASONAL && x.from !== x.to && x.from && x.to).concat(lastFits).sort((a, b) => a.i - b.i);
          seasonalModal(diff.length > 0 && h('div', { className: 'note', css: 'margin:0 0 12px', 'data-diff': '1' }, h('b', {}, many(diff.length, 'other loadout', 'other loadouts') + (lastFits.length ? ' changed' : ' swapped') + '. Make the same changes in Fortnite:'), h('ul', { className: 'vlist' }, diff.map(planLine))));
          status(setName(old) + ' is saved, and ' + setName(target) + ' is in slots 1 to 15.' + (diff.length ? ' ' + many(diff.length, 'other loadout', 'other loadouts') + (lastFits.length ? ' changed.' : ' swapped.') : ''));
        } }, 'Save ' + setName(cur) + ' and switch'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
    }
    modal('small', h('h3', {}, 'Change season'), box); draw();
  }
  function savedModal(k) {
    const a = data.archive[k]; if (!a) return;
    let sure = false;
    const del = h('button', { className: 'btn', onclick: () => { if (!sure) { sure = true; del.textContent = 'Tap again to delete ' + setName(k); return; } delete data.archive[k]; save(); seasonalModal(); } }, 'Delete');
    const msg = h('p', {}, 'Tap a loadout to copy it into the next empty slot after 15.');
    modal('scroll', h('h3', {}, setName(k)), msg,
      setTiles(a.loadouts, l => {
        const i = nextEmpty(true);
        if (i < 0) { msg.textContent = 'Slots 16 to 200 are all full. Clear one first.'; return; }
        data.loadouts[i] = clone(l); save(); render(); msg.textContent = label(l, i) + ' is now in slot #' + (i + 1) + '.';
      }),
      h('div', { className: 'row2' },
        h('button', { className: 'btn', onclick: async e => { try { await navigator.clipboard.writeText(setText(setName(k), a.loadouts)); e.target.textContent = 'Copied'; } catch (x) { e.target.textContent = 'Could not copy'; } } }, 'Copy as a list'),
        del, h('button', { className: 'btn', onclick: () => seasonalModal() }, 'Back')));
  }
  function seasonBanner() {
    if (!data.seasonal) return null;
    const now = seasonNow(), k = setKey(now);
    if (k === setKey(data.seasonal) || data.seasonal.skip === k) return null;
    const last = savedSets().find(x => data.archive[x].season === now.season);
    return h('div', { className: 'note newbar' }, h('span', {}, 'It\'s ' + now.season + ' now, and slots 1 to 15 still hold ' + setName(data.seasonal) + '.' + (last ? ' You have ' + setName(last) + ' saved.' : '')),
      h('button', { className: 'btn', onclick: () => switchModal(now.season) }, 'Change to ' + now.season),
      h('button', { className: 'btn', onclick: () => { data.seasonal.skip = k; save(); render(); } }, 'Not now'));
  }

  // ---------- Shuffle loadout ----------
  // One slot (not 1 to 15) is set in Fortnite to shuffle your favorites. The organizer keeps it out of everything else,
  // and works out which skins to favorite: the ones that don't have a loadout. data.favs: the ones you've ticked off.
  const isShuffle = i => !!data.shuffle && data.shuffle.slot === i;
  const isReserved = i => isSeasonal(i) || isShuffle(i);
  const SHUFFLE = 'Shuffle favorites';
  function keepAside(ls) { const t = new Date(), k = 'Moved out ' + [t.getFullYear(), t.getMonth() + 1, t.getDate()].map(n => String(n).padStart(2, '0')).join('-'), had = data.archive[k]; data.archive[k] = { season: '', year: 0, saved: Date.now(), loadouts: [...(had ? had.loadouts : []), ...clone(ls)] }; }
  // What was in the slot moves to an empty one, or takes the place of your lowest rated loadout if it's better. Returns what happened.
  function takeSlot(slot, dry) {
    const ls = data.loadouts, l = ls[slot], worth = x => outfitScore(x) > 0.5 ? outfitScore(x) : 5.5, res = { l, to: -1, out: null };
    if (!hasStuff(l)) return res;
    const free = i => i !== slot && !isSeasonal(i) && !isShuffle(i);
    let j = ls.findIndex((x, i) => free(i) && !hasStuff(x));
    if (j < 0) { for (let i = 0; i < SLOTS; i++) if (free(i) && (j < 0 || worth(ls[i]) < worth(ls[j]))) j = i; if (worth(ls[j]) >= worth(l)) { res.out = l; j = -1; } else res.out = ls[j]; }
    res.to = j;
    if (!dry) { if (res.out) keepAside([res.out]); if (j >= 0) ls[j] = l; ls[slot] = blank(); }
    return res;
  }
  // Skins with no loadout of their own, going by the choices on the screen.
  function shuffleSkins() {
    const s = data.shuffle || { min: 0, who: '' }, u = usage(), now = seasonOn(), swaps = new Set(versionList().filter(v => !v.key.includes('|') && hasHome(v.regular)).map(v => v.key));   // whole skins that swap in; a style that does leaves its skin free
    return ownedOf(['outfit']).filter(x => {
      const id = x.i.toLowerCase(), t = tagsOf(id); if (u[id] || swaps.has(id) || score(id) < s.min) return false;
      return !t.length || s.who === 'all' || (s.who === 'now' && t.includes(now));
    });
  }
  function shuffleModal() {
    if (!data.shuffle) {
      let slot = SLOTS - 1; const info = h('p', {}), lab = i => '#' + (i + 1) + '  ' + (hasStuff(data.loadouts[i]) ? label(data.loadouts[i], i) : 'Empty');
      const show = () => { const r = takeSlot(slot, true); info.textContent = !hasStuff(r.l) ? 'That slot is empty, so nothing has to move.' : r.to < 0 ? label(r.l, slot) + ' is there now. It\'s your lowest rated, so it goes in the saved sets and can still turn up in the shuffle.'
        : label(r.l, slot) + ' moves to slot #' + (r.to + 1) + (r.out ? ', replacing ' + label(r.out, r.to) + ', your lowest rated. That one goes in the saved sets and can still turn up in the shuffle.' : ', which is empty.'); };
      modal('small', h('h3', {}, 'Shuffle loadout'),
        h('p', {}, 'Set one loadout aside to shuffle your Fortnite favorites, so skins without their own loadout still get a chance. You\'ll get a list of which ones to favorite.'),
        h('div', { className: 'row2' }, 'Slot', h('select', { 'aria-label': 'Shuffle slot', onchange: e => { slot = +e.target.value; show(); } }, data.loadouts.map((l, i) => i).filter(i => i >= SEASONAL).reverse().map(i => h('option', { value: i, selected: i === slot }, lab(i))))), info,
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => { takeSlot(slot); data.shuffle = { slot, min: 0, who: '' }; save(); sel = slot; render(); shuffleModal(); } }, 'Set it aside'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
      show(); return;
    }
    const s = data.shuffle; let q = '', how = 'name', sure = false;
    const body = h('div', {}), set = (k, v) => { if (data.shuffle) data.shuffle[k] = v; save(); renderSide(); draw(); };
    // Tapping ticks a skin off in place, so the list doesn't jump around under your finger.
    function grid(list, on, count) {
      const g = h('div', { className: 'pick' }), say = () => { count.textContent = String(list.filter(x => !!data.favs[x.i.toLowerCase()] !== on).length); };
      const make = x => { const id = x.i.toLowerCase(), done = !!data.favs[id] === on; const t = skinTile(x, { cls: done ? 'off' : '', small: done ? (on ? '\u2713 Favorited' : '\u2713 Removed') : '', onclick: () => { if (data.favs[id]) delete data.favs[id]; else data.favs[id] = 1; save(); t.replaceWith(make(x)); say(); } }); return t; };
      fillGrid(g, list, make); say(); return g;
    }
    function draw() {
      const all = shuffleSkins(), want = new Set(all.map(x => x.i.toLowerCase())), find = x => !q || (x.n + ' ' + x.s).toLowerCase().includes(q);
      const add = sortOutfits(all.filter(x => !data.favs[x.i.toLowerCase()]), how), done = sortOutfits(all.filter(x => data.favs[x.i.toLowerCase()]), how), off = Object.keys(data.favs).filter(id => !want.has(id) && ownedSet.has(id)).map(item).filter(Boolean);
      const open = data.loadouts.filter((l, i) => !isReserved(i) && !l.items.outfit).length, c1 = h('span', {}), c2 = h('span', {});
      const allBtn = h('button', { className: 'btn', onclick: () => { if (!sure) { sure = true; allBtn.textContent = 'Tap again: all ' + add.length + ' are favorited'; return; } sure = false; for (const x of add) data.favs[x.i.toLowerCase()] = 1; save(); draw(); } }, 'I\'ve done them all');
      fill(body, open > 0 && h('p', { css: 'color:#ffd84a' }, many(open, 'loadout is', 'loadouts are') + ' still empty. Fill ' + (open === 1 ? 'it' : 'them') + ' first, or skins that end up with a loadout will be on this list.'),
        off.length > 0 && [h('h2', {}, 'Take off favorites \u00b7 ', c2), h('p', {}, 'These have a loadout now or don\'t fit your choices above.'), grid(off, false, c2)],
        h('h2', { css: off.length ? 'margin-top:20px' : '' }, 'Favorite these \u00b7 ', c1),
        add.length ? [h('p', {}, 'Mark them as favorites in Fortnite, and tap each one here to keep your place.'), grid(add.filter(find), true, c1), h('div', { className: 'row2', css: 'margin-top:12px' }, allBtn)] : h('p', {}, all.length ? 'All done. Every skin in the shuffle is favorited.' : 'No skins fit. Change the choices above.'),
        done.length > 0 && h('details', {}, h('summary', {}, 'Already favorited \u00b7 ' + done.length), grid(done.filter(find), false, h('span', {}))));
      if (!add.length) c1.textContent = '0';
    }
    const stop = h('button', { className: 'btn', onclick: () => { if (!stop.sure) { stop.sure = true; stop.textContent = 'Tap again to make #' + (s.slot + 1) + ' a normal slot'; return; } data.shuffle = null; save(); closeModal(); render(); } }, 'Stop using a shuffle slot');
    modal('scroll', h('div', {}, h('h3', {}, 'Shuffle: slot #' + (s.slot + 1)), h('button', { className: 'btn x', 'aria-label': 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
      h('p', {}, 'In Fortnite, set the outfit in loadout ' + (s.slot + 1) + ' to shuffle your favorites. Skins with their own loadout, and swaps, are left out.'),
      h('div', { className: 'shuf' }, h('select', { 'aria-label': 'Which skins', onchange: e => set('who', e.target.value) }, [['', 'Everyday skins'], ['now', 'Everyday and ' + seasonOn()], ['all', 'Every season too']].map(([v, t]) => h('option', { value: v, selected: v === s.who }, t))),
        h('select', { 'aria-label': 'Rating', onchange: e => set('min', +e.target.value) }, [[0, 'Any rating'], [1, 'Rated only'], [3, '1.5 stars and up'], [4, '2 stars and up'], [5, '2.5 stars and up'], [6, '3 stars and up'], [7, '3.5 stars and up']].map(([v, t]) => h('option', { value: v, selected: v === s.min }, t))),
        h('select', { 'aria-label': 'Order', onchange: e => { how = e.target.value; draw(); } }, [['name', 'A to Z'], ['rating', 'Best rated first'], ['newest', 'Newest first'], ['rarity', 'Rarity'], ['set', 'By set']].map(([v, t]) => h('option', { value: v }, t))),
        h('input', { type: 'search', className: 'find', placeholder: 'Search skins', 'aria-label': 'Search skins', oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } })),
      body, h('div', { className: 'row2 foot' }, stop));
    draw();
  }

  // ---------- Seasonal versions ----------
  // A swap (a style, or a whole other skin) takes over a regular look's slot while its season is on, and changes back
  // afterwards. A seasonal style of an everyday skin replaces any style of that skin until you choose something else.
  const slotFrom = () => data.seasonal ? SEASONAL : 0;
  const seasonOn = () => data.seasonal ? data.seasonal.season : seasonNow().season;
  // What a look replaces: { id, look, set }. No look means any style of that skin; set means you chose it yourself.
  function regularOf(key) {
    const id = key.split('|')[0], s = data.swaps[key];
    if (s !== undefined) { const to = s.split('|')[0], look = s === to ? null : s === to + '|' ? to : s; return s && ownedSet.has(to) && look !== key ? { id: to, look, set: true } : null; }
    return key !== id && ownTags(key).length && tagsOf(id, key).length && !tagsOf(id).length ? { id, look: null } : null;
  }
  // What a loadout goes back to after the season, while it wears a seasonal version. Kept next to the styles as
  // "season>regular look>version", and ignored if the outfit was changed since.
  const wears = l => (l.styles && l.styles.outfit) || l.items.outfit || '';
  function wasOf(l) { const w = l.styles && l.styles.was; if (!w) return null; const [season, look, version] = String(w).split('>'); return look && version === wears(l) ? { season, look, id: look.split('|')[0] } : null; }
  const homeId = l => { const w = wasOf(l); return w ? w.id : l.items.outfit; };
  const homeLook = l => { const w = wasOf(l); return w ? w.look : wears(l); };
  const slotOf = r => data.loadouts.findIndex((l, i) => i >= slotFrom() && homeId(l) === r.id && (r.look ? homeLook(l) === r.look : !isOwn(homeLook(l))));
  // Did this regular look make your 184? Your finished ranking decides. A skin that wasn't in that ranking counts if it has a slot.
  const sameLook = look => isOwn(look) ? k => k === look : k => k.split('|')[0] === look.split('|')[0] && !isOwn(k);
  function madeIt(look) {
    const c = data.ranks['Everyday cut'], is = sameLook(look);
    if (c && c.keys.some(is)) return !isOut(look);
    if (c && c.rest.some(is)) return false;
    return data.loadouts.some((l, i) => i >= slotFrom() && l.items.outfit && is(homeLook(l)));
  }
  // Worked out once per redraw, because every skin in a list asks.
  function cache() { if (!standing) { standing = {}; queueMicrotask(() => { standing = null; }); } return standing; }
  // Every regular look that has a place outside slots 1 to 15.
  function homes() {
    const m = cache(); if (m.homes) return m.homes;
    const c = data.ranks['Everyday cut'], out = new Set(c ? c.keys.filter(k => !isOut(k)) : []);
    data.loadouts.forEach((l, i) => { if (i >= slotFrom() && l.items.outfit && !out.has(homeLook(l)) && madeIt(homeLook(l))) out.add(homeLook(l)); });
    return m.homes = [...out];
  }
  const hasHome = r => homes().some(k => r.look ? k === r.look : k.split('|')[0] === r.id && !isOwn(k));
  // A seasonal look competes for slots 1 to 15 like any other, unless it's the one that swaps in for a regular look that made
  // your 184. If two look the part for the same regular skin, only the one that really swaps in is taken.
  function standsIn(key, season) {
    const m = cache(), at = 'in ' + season;
    if (!m[at]) {
      const list = versionList().filter(v => lookTags(v.key).includes(season)), ids = m[at] = new Set();
      for (const k of homes()) { const v = swapFor(k.split('|')[0], k, list); if (v) ids.add(v.split('|')[0]); }
      data.loadouts.forEach((l, i) => { const k = homeLook(l); if (i >= slotFrom() && k && list.some(v => v.key === k)) ids.add(k.split('|')[0]); });   // a swap you gave a slot of its own out there
    }
    return m[at].has(key.split('|')[0]);
  }
  // The swaps a loadout's regular look has: [{ key, seasons }]
  function swapsOn(look) {
    const m = cache(); if (!m.byId) { m.byId = new Map(); for (const v of versionList()) { if (!m.byId.has(v.regular.id)) m.byId.set(v.regular.id, []); m.byId.get(v.regular.id).push(v); } }
    const id = look.split('|')[0], list = m.byId.get(id), out = new Map(); if (!list) return [];
    for (const t of SEASONS) { const k = swapIn(id, look, t, list); if (k && k !== look) out.set(k, [...(out.get(k) || []), t]); }
    return [...out].map(([key, seasons]) => ({ key, seasons }));
  }
  // Every look you marked as a swap: [{ key, regular }]. Some may still need a season before they swap in.
  function swapLooks() {
    const out = [], seen = new Set();
    for (const k of [...Object.keys(data.seasons), ...Object.keys(data.swaps)]) {
      const id = k.split('|')[0]; if (seen.has(k) || !ownedSet.has(id) || !item(id) || item(id).k !== 'outfit' || (k !== id && !styleById(id, k))) continue; seen.add(k);
      const r = regularOf(k); if (r && item(r.id)) out.push({ key: k, regular: r });
    }
    return out;
  }
  const versionList = () => swapLooks().filter(v => lookTags(v.key).length);
  // The swap for a regular look in a season. One chosen for that exact style wins, then one you chose, then the best rated.
  function swapFor(id, look, list) {
    const worth = v => (v.regular.look ? 1000 : 0) + (v.regular.set ? 100 : 0) + rating(v.key);
    return list.filter(v => v.regular.id === id && (v.regular.look ? v.regular.look === look : !isOwn(look))).sort((a, b) => worth(b) - worth(a)).map(v => v.key)[0];
  }
  // What swaps in for a regular look in a season. At Christmas, a look without a Christmas swap gets its Winter one.
  const BACKUP = { Christmas: 'Winter' };
  function swapIn(id, look, season, list) {
    const of = t => swapFor(id, look, list.filter(v => lookTags(v.key).includes(t)));
    return of(season) || (BACKUP[season] && of(BACKUP[season])) || undefined;
  }
  // The slots that don't match the season yet: [{ i, from, to, back }]
  // Only for regular looks that made your 184: the others' seasonal looks compete for slots 1 to 15 instead.
  function versionPlan() {
    const season = seasonOn(), list = versionList(), byId = new Map(), out = [];
    for (const v of list) { if (!byId.has(v.regular.id)) byId.set(v.regular.id, []); byId.get(v.regular.id).push(v); }
    for (let i = slotFrom(); i < SLOTS; i++) {
      const l = data.loadouts[i]; if (!l.items.outfit) continue;
      const w = wasOf(l), mine = byId.get(homeId(l)), to = mine && madeIt(homeLook(l)) ? swapIn(homeId(l), homeLook(l), season, mine) : undefined, now = wears(l);
      if (to && to !== now) out.push({ i, from: now, to, look: w ? w.look : now }); else if (!to && w) out.push({ i, from: now, to: w.look, back: true });
    }
    // A regular skin that comes back gets this season's look after that. Every other look goes on before a swap comes in.
    const back = out.filter(p => p.back); return [...back, ...fitPlan(new Set(back.map(p => p.i))), ...out.filter(p => !p.back)];
  }
  // ---------- Skins whose look changes by season ----------
  // For skins you can dress up yourself, like Alias: one loadout, with its own look and items for each season.
  let lastFits = [];
  const fitKey = (season, id) => '@' + season.toLowerCase() + '>' + id, fitOf = (season, id) => data.fit[fitKey(season, id).slice(1)] || null;
  const fitHas = (season, id) => !!data.gear[fitKey(season, id)] || !!fitOf(season, id);
  const fitSlot = id => data.loadouts.findIndex((l, i) => i >= slotFrom() && !isShuffle(i) && homeId(l) === id);
  // The season a loadout's skin is dressed for, or '' if its look doesn't change.
  const fitOn = (l, i) => { const id = homeId(l), s = id && data.tailor[id]; return s && SEASONS.includes(s) && i === fitSlot(id) ? s : ''; };
  // At Christmas, a skin without a Christmas look keeps or gets its Winter one, the same as swaps.
  function fitTarget(id, season) { const cur = data.tailor[id], has = s => s === cur || fitHas(s, id), b = BACKUP[season]; return !has(season) && b && has(b) ? b : season; }
  // Marked before it had a loadout: what it wears now is this season's look.
  function adoptFits() { let n = 0; for (const id in data.tailor) if (data.tailor[id] === '1' && fitSlot(id) >= 0) { data.tailor[id] = seasonOn(); n++; } return n; }
  function fitPlan(back) {
    const out = [], season = seasonOn();
    for (const id in data.tailor) {
      const cur = data.tailor[id]; if (!SEASONS.includes(cur) || !item(id)) continue;
      const i = fitSlot(id), to = fitTarget(id, season); if (i < 0 || to === cur || wasOf(data.loadouts[i]) && !(back && back.has(i))) continue;
      const l = data.loadouts[i], g = data.gear[fitKey(to, id)]; out.push({ i, id, from: homeLook(l), to: homeLook(l), fit: to, first: !fitHas(to, id), own: !!g && otherItems(wasOf(l) && data.gear['^' + homeLook(l)] ? data.gear['^' + homeLook(l)] : l, g) });
    }
    return out.sort((a, b) => a.i - b.i);
  }
  function applyFit(p) {
    const l = data.loadouts[p.i], cur = data.tailor[p.id]; if (homeId(l) !== p.id || wasOf(l)) return; const g = clone(data.gear[fitKey(p.fit, p.id)] || null);
    if (SEASONS.includes(cur)) data.gear[fitKey(cur, p.id)] = gearOf(l, Date.now());
    if (g) { const st = l.styles || {}, top = {}; for (const k of ['outfit', 'was']) if (st[k]) top[k] = st[k]; l.items = Object.assign({ outfit: l.items.outfit }, g.items); l.styles = Object.assign(top, g.styles); l.name = g.name || ''; }
    data.tailor[p.id] = p.fit; gearSeen = null;
  }
  // How a skin looks in a season, in words: the styles you picked, then your note.
  function fitText(season, id) {
    const f = fitOf(season, id); if (!f) return '';
    const picks = f.look ? listedGroups(id).map(g => { const x = g.list.find(y => f.look.split(JOIN).includes(y.key)); return x && g.name + ': ' + x.n; }).filter(Boolean).join(', ') : '';
    return [picks, f.note].filter(Boolean).join('\n');
  }
  // Where one season's items are: in the loadout itself while that look is on, or saved for later.
  // A season without items of its own shows what the skin has on now, since that is what it will start with.
  function fitSpot(id, s) {
    const i = fitSlot(id), l = i >= 0 ? data.loadouts[i] : null, on = s === data.tailor[id];
    if (on && l && !wasOf(l)) return { at: i, here: () => data.loadouts[i], put: save };
    const g = !on ? fitKey(s, id) : l ? '^' + homeLook(l) : id; let w = null, src;
    return { at: i, here: () => { const now = data.gear[g]; if (!w || now !== src) { src = now; const b = now || l && wasOf(l) && data.gear['^' + homeLook(l)] || (l ? gearOf(l, 0) : data.gear[id]) || { items: {} }; w = { name: b.name || '', tags: [], items: Object.assign({ outfit: id }, b.items), styles: Object.assign({}, b.styles) }; } return w; },
      put: () => { src = data.gear[g] = gearOf(w, Date.now()); gearSeen = null; save(); } };
  }
  function fitModal(id, back, season, top) {
    const x = item(id), i = fitSlot(id), on = data.tailor[id], again = s => fitModal(id, back, s), marked = !!on;
    const mark = () => { data.tailor[id] = '1'; adoptFits(); save(); render(); again(); };
    const head = h('div', { className: 'vhead' }, lookPic(i >= 0 ? homeLook(data.loadouts[i]) : id), h('div', {}, h('b', {}, x.n), h('p', {}, i >= 0 ? 'In slot #' + (i + 1) : 'Not in a loadout right now')));
    if (!marked) {
      modal('small', h('div', {}, h('h3', {}, 'Seasonal looks'), h('button', { className: 'btn', onclick: back }, 'Back')), head,
        h('p', {}, 'For a skin you dress up yourself. It keeps its slot all year, with a look and items of its own for each season. When the season changes, this season\'s are saved and the next ones go in.'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', 'data-fiton': '1', onclick: mark }, 'Change ' + x.n + ' by season')));
      return;
    }
    const cur = SEASONS.includes(on) ? on : '', now = seasonOn(), s = season || cur || now, f = fitOf(s, id) || { look: '', note: '' }, k = fitKey(s, id), g = data.gear[k], l = i >= 0 ? data.loadouts[i] : null, stands = fitTarget(id, s) !== s;
    const put1 = y => { data.fit[k.slice(1)] = Object.assign({ look: '', note: '' }, fitOf(s, id), y); save(); };
    const spot = fitSpot(id, s), w = spot.here();
    // Every slot, filled or not. Tapping one picks an item for this season only.
    const slotTile = z => { const it = item(w.items[z]), st = it && w.styles && w.styles[z] ? styleById(w.items[z], w.styles[z]) : null;
      return skinTile(it, { key: st && st.key, small: slotName(z), name: it ? it.n + (st ? ' (' + st.n + ')' : '') : w.items[z] ? 'No longer in the catalog' : '\u00a0', rate: false, title: it ? it.n : 'Choose ' + slotName(z),
        onclick: () => { const y = modalMount.querySelector('.box').scrollTop; pickModal(z, false, Object.assign({}, spot, { name: x.n + ', ' + s, back: () => fitModal(id, back, s, y) })); } }); };
    const items = h('div', { 'data-fititems': s }, slotGrid(slotTile, null, true));
    const picks = listedGroups(id).length > 0 && h('div', {}, h('h2', {}, 'Styles'), styleList(id, () => (fitOf(s, id) || {}).look || '', v => put1({ look: v }), true, true));
    const own = () => { const b = BACKUP[s], from = cur === b ? gearOf(fitSpot(id, b).here(), Date.now()) : data.gear[fitKey(b, id)]; if (from && !data.gear[k]) { data.gear[k] = Object.assign(clone(from), { at: Date.now() }); gearSeen = null; } put1({}); if (s === now) { applyVersions(fitPlan()); save(); } render(); again(s); };
    const stop = h('button', { className: 'btn', 'data-fitoff': '1', onclick: () => { const was = on; data.tailor[id] = ''; save(); render(); back(); status(x.n + ' keeps the look it has now all year.', false, ['Undo', () => { data.tailor[id] = was; save(); }]); } }, 'Stop changing it by season');
    modal('scroll', h('div', {}, h('h3', {}, 'Seasonal looks'), h('button', { className: 'btn main', onclick: () => { render(); back(); } }, 'Done')), head,
      h('div', { className: 'chips one', role: 'group', 'aria-label': 'Season' }, SEASONS.map(t => h('button', { className: 'chip', 'data-fs': t, 'aria-pressed': String(t === s), css: t === s ? 'background:' + SEASON_COLOR[t] : '', onclick: () => again(t) }, t + (t === cur ? ' \u2713' : '')))),
      h('p', { 'data-fitsay': '1' }, s === cur ? 'On now.' + (s !== now && fitTarget(id, now) === s ? ' It stays for ' + now + ' too, until you give ' + now + ' its own.' : '') : stands ? 'Same as ' + BACKUP[s] + ', until you give ' + s + ' its own look.' : g ? 'Goes back on when ' + s + ' starts.' : 'Not set up yet, so ' + s + ' will start with what ' + x.n + ' has on now. Change anything below to get it ready ahead of time.'),
      stands ? h('div', { className: 'row2' }, h('button', { className: 'btn main', 'data-fitown': '1', onclick: own }, 'Give ' + s + ' its own look'))
        : [h('label', { className: 'fitn' }, h('b', {}, 'How you set it up for ' + s), h('textarea', { rows: 4, 'data-fitnote': '1', placeholder: 'Colors, sprays, helmet and so on, so you can make it again next year', value: f.note, oninput: e => put1({ note: e.target.value.slice(0, 1500) }) })), picks,
          items],
      h('div', { className: 'row2', css: 'margin-top:14px' }, stop));
    if (top) modalMount.querySelector('.box').scrollTop = top;
  }
  // The skins you said you dress up by season. Marked once; turning one off sticks.
  const DRESS_UP = /^(the )?mandalorian$|^alias$|^caper$|^striped slinger$|^wonder ons?e?sie$/i;
  function seedFits() { let n = adoptFits(); for (const x of ownedOf(['outfit'])) { const id = x.i.toLowerCase(); if (DRESS_UP.test(x.n.trim()) && data.tailor[id] === undefined) { data.tailor[id] = '1'; n++; } } if (n) { adoptFits(); save(); } }
  function applyVersions(plan) {
    for (const p of plan) {
      if (p.fit) { applyFit(p); continue; }
      const l = data.loadouts[p.i], id = p.to.split('|')[0], w = wasOf(l), now = gearOf(l, Date.now()), next = clone(nextGear(l, p));
      if (!sharedHome(l, homeLook(l))) { if (w) keepSwap(wears(l), w.look, now); else data.gear['^' + p.look] = clone(now); gearSeen = null; }
      if (next) { l.items = Object.assign({}, next.items); l.styles = Object.assign({}, next.styles); l.name = next.name || ''; }
      const st = l.styles || (l.styles = {});
      l.items.outfit = id; if (p.to !== id) st.outfit = p.to; else delete st.outfit;
      if (p.back) delete st.was; else st.was = seasonOn() + '>' + p.look + '>' + p.to;
    }
    return plan.length;
  }
  // Pairs that look like versions by name: "Winterfest Bushranger" and "Bushranger".
  const words = n => String(n).toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter(w => w && w !== 'the' && w !== 'of');
  function versionGuesses() {
    const outs = ownedOf(['outfit']), plain = outs.filter(x => !tagsOf(x.i.toLowerCase()).length).map(x => ({ id: x.i.toLowerCase(), w: words(x.n) })).filter(x => x.w.join('').length > 3), out = [];
    for (const x of outs) {
      const id = x.i.toLowerCase(); if (!tagsOf(id).length || data.swaps[id] !== undefined) continue;
      const w = words(x.n), hit = plain.filter(p => p.w.length < w.length && p.w.every(z => w.includes(z))).sort((a, b) => b.w.length - a.w.length)[0];
      if (hit) out.push({ key: id, regular: hit.id });
    }
    return out;
  }
  const lookPic = key => { const L = lookOf(key); return h('button', { className: 'vpic', 'aria-label': 'See ' + L.name + ' larger', css: 'background:' + tint(L.x), onclick: () => viewer(L.st && L.st.img ? L.st.img : L.x.img.replace(/\/smallicon\.png$/, '/featured.png'), L.name) }, img(L.st && L.st.img ? Object.assign({}, L.x, { img: L.st.img }) : L.x)); };
  // "Violet Board Jules" already says who it is, so it doesn't need "Jules (...)" around it.
  const shortName = key => { const L = lookOf(key); return L.st && L.st.n.toLowerCase().includes(L.x.n.toLowerCase()) ? L.st.n : L.name; };
  const regName = r => !item(r.id) ? r.id : r.look && r.look !== r.id ? shortName(r.look) : item(r.id).n + (stylesOf(r.id).length ? r.look ? ' (default style)' : ' (any style)' : '');
  const tagDots = key => h('span', { className: 'vtags' }, lookTags(key).map(t => h('i', { css: 'color:' + SEASON_COLOR[t] }, t)));

  function versionsModal(note) {
    const season = seasonOn(), plan = versionPlan(), list = versionList(), guess = versionGuesses(), off = Object.keys(data.swaps).filter(k => data.swaps[k] === '' && ownedSet.has(k.split('|')[0]) && lookTags(k).length);
    const rank = v => (lookTags(v.key).includes(season) ? 0 : 2) + (slotOf(v.regular) >= 0 ? 0 : 1);
    list.sort((a, b) => rank(a) - rank(b) || shortName(a.key).localeCompare(shortName(b.key)));
    const set = (k, r) => { if (r === undefined) delete data.swaps[k]; else data.swaps[k] = r; save(); versionsModal(); };
    const edit = v => h('button', { className: 'btn', onclick: () => swapModal(v.key, () => versionsModal()) }, 'Edit');
    const row = (v, what, ...btns) => h('div', { className: 'ver' }, lookPic(v.regular.look || v.regular.id || v.regular), h('span', { className: 'arr', 'aria-hidden': 'true' }, '\u2192'), lookPic(v.key),
      h('span', { className: 'st' }, h('b', {}, shortName(v.key)), h('small', {}, what), tagDots(v.key)), h('span', { className: 'vbtn' }, btns));
    const where = v => { const r = v.regular, i = slotOf(r), n = regName(r), other = r.look ? slotOf({ id: r.id }) : -1, dupe = data.seasonal ? data.loadouts.findIndex((l, j) => j < SEASONAL && wears(l) === v.key) : -1;
      return 'Replaces ' + n + (!hasHome(r) && (i >= 0 || other < 0) ? (i >= 0 || data.ranks[CUT] ? ', which didn\'t make your ' + regularSlots() + '. So this competes for slots 1 to 15' : ', which has no slot. So this competes for slots 1 to 15') : i >= 0 ? ' in slot #' + (i + 1) : other >= 0 ? ', but slot #' + (other + 1) + ' has ' + shortName(homeLook(data.loadouts[other])) + (homeLook(data.loadouts[other]) === r.id ? ' in its default style' : '') : ', which made your list but isn\'t in a slot yet') + (i >= 0 && dupe >= 0 ? '. Also in slot #' + (dupe + 1) + ', which you can free up' : ''); };
    modal('scroll', h('div', {}, h('h3', {}, 'Seasonal'), h('button', { className: 'btn', onclick: pickVersion }, 'Add a swap'), shut()),
      seasonTabs('swaps'), how('A swap takes over a regular skin\'s slot while its season is on, then changes back. If that regular skin didn\'t make your ' + regularSlots() + ', the swap competes for slots 1 to 15 instead. Without a Christmas swap, a skin gets its Winter one at Christmas. Each version keeps its own items.'),
      note, plan.length > 0 && h('div', { className: 'note', css: 'margin:0 0 12px' }, h('b', {}, many(plan.length, 'slot', 'slots') + ' to change for ' + season),
        h('ul', { className: 'vlist' }, plan.map(planLine)), h('button', { className: 'btn main', onclick: () => { const lines = plan.map(planLine), before = clone(data.loadouts), dressed = clone(data.tailor); applyVersions(plan); save(); render();
          versionsModal(h('div', { className: 'note', css: 'margin:0 0 12px' }, h('b', {}, 'Done. Make the same changes in Fortnite:'), h('ul', { className: 'vlist' }, lines), h('button', { className: 'btn', onclick: () => { data.loadouts = before; data.tailor = dressed; save(); render(); versionsModal(); } }, 'Undo'))); } }, 'Change ' + (plan.length === 1 ? 'it' : 'them'))),
      guess.length > 0 && [h('h2', {}, 'Are these versions of the same skin?'), guess.map(v => row(v, 'Swap in for ' + item(v.regular).n + '?', h('button', { className: 'btn main', onclick: () => set(v.key, v.regular) }, 'Yes'), h('button', { className: 'btn', onclick: () => set(v.key, '') }, 'No')))],
      h('div', { className: 'row2', css: 'justify-content:space-between' }, h('h2', {}, 'Swapping in'), list.length > 0 && h('button', { className: 'btn', onclick: () => rateModal('outfit', '', 'swaps') }, 'See them in a grid')),
      list.length ? list.map(v => row(v, where(v), edit(v))) : h('p', {}, 'None yet. Give a style its own season in Rate skins and it shows up here, or tap Add a swap for two separate skins.'),
      off.length > 0 && h('details', {}, h('summary', {}, 'Not swapping \u00b7 ' + off.length), off.map(k => h('div', { className: 'ver' }, lookPic(k), h('span', { className: 'st' }, h('b', {}, shortName(k)), tagDots(k)), h('span', { className: 'vbtn' }, h('button', { className: 'btn', onclick: () => set(k) }, 'Reset'))))));
  }
  const otherItems = (l, g) => !!g && JSON.stringify([sortObj(strip(l.items)), sortObj(strip(l.styles))]) !== JSON.stringify([sortObj(g.items), sortObj(g.styles)]);
  const planLine = p => p.fit ? h('li', { css: 'white-space:pre-wrap' }, '#' + (p.i + 1) + ' ' + item(p.id).n + ': ' + (p.first ? 'set up its ' + p.fit + ' look' : p.fit + ' look' + (p.own ? ', with its own items' : '')) + (fitText(p.fit, p.id) ? '\n' + fitText(p.fit, p.id) : '')) : h('li', {}, '#' + (p.i + 1) + ' ' + shortName(p.from) + ' \u2192 ' + shortName(p.to) + ((p.gear === undefined ? otherItems(data.loadouts[p.i], nextGear(data.loadouts[p.i], p)) : p.gear) ? ', with its own items' : ''));
  // One look's swaps: what it replaces, and what replaces it.
  function swapModal(key, back) {
    const L = lookOf(key), name = shortName(key), again = () => swapModal(key, back), list = data.seasons[key] || (data.seasons[key] = []), reg = regularOf(key), tags = lookTags(key);
    const mine = versionList().filter(v => v.key !== key && v.regular.id === L.id && (key === L.id || !v.regular.look || v.regular.look === key)), slot = reg ? slotOf(reg) : -1;
    const seasons = t => t.length > 1 ? t.slice(0, -1).join(', ') + ' and ' + t[t.length - 1] : t[0];
    const choose = () => pickLook('What does it replace?', 'Pick what ' + name + ' takes over from.', key, true, to => { data.swaps[key] = to; save(); again(); }, again);
    const drop = k => { delete data.swaps[k]; if (regularOf(k)) data.swaps[k] = ''; save(); again(); };
    const row = (k, title, what, dots, ...btns) => h('div', { className: 'ver' }, lookPic(k), h('span', { className: 'st' }, h('b', {}, title), h('small', {}, what), dots && tagDots(k)), h('span', { className: 'vbtn' }, btns));
    modal('scroll small', h('div', {}, h('h3', {}, 'Swap'), h('button', { className: 'btn main', onclick: back }, 'Done')),
      h('div', { className: 'vhead' }, lookPic(key), h('div', {}, h('b', {}, name), h('p', {}, 'As a swap, it takes over another look\'s slot while its season is on. Then the regular one comes back.'))),
      h('h2', {}, 'What it replaces'),
      reg ? row(reg.look || reg.id, regName(reg), slot >= 0 ? 'In slot #' + (slot + 1) + (hasHome(reg) ? '' : ', but it didn\'t make your ' + regularSlots()) : hasHome(reg) ? 'Made your list, but not in a slot yet' : 'Not in your slots right now', false, h('button', { className: 'btn', onclick: choose }, 'Change'), h('button', { className: 'btn', onclick: () => drop(key) }, 'Remove'))
        : h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: choose }, 'Choose what it replaces')),
      h('h2', {}, 'When'), h('div', { className: 'chips one' }, SEASONS.map(t => seasonChip(() => data.seasons[key] || (data.seasons[key] = []), t, () => { save(); again(); }))),
      reg && h('p', {}, tags.length ? 'Swaps in for ' + seasons(tags) + '.' + (tags.includes('Winter') && !tags.includes('Christmas') ? ' Also at Christmas, if ' + regName(reg) + ' has no Christmas swap.' : '') : list.length ? 'All five seasons counts as everyday, so it never swaps in. Turn at least one off.' : 'Pick at least one season to turn this on.'),
      h('h2', { css: 'margin-top:20px' }, 'What replaces ' + name),
      mine.length ? mine.map(v => row(v.key, shortName(v.key), 'Replaces ' + regName(v.regular), true, h('button', { className: 'btn', onclick: () => swapModal(v.key, again) }, 'Edit'))) : h('p', {}, 'Nothing yet.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn', onclick: () => pickLook('What replaces it?', 'Pick what takes over from ' + name + ' during a season.', key, false, k => { data.swaps[k] = key; save(); if (lookTags(k).length) again(); else swapModal(k, again); }, again) }, 'Add a swap')));
  }
  // Pick any look you own. The other styles of the skin you came from are on top, then every other skin; one with styles asks which.
  // any: also offer "any style". It gives back a skin's id for any style, 'id|' for its default look, or a style key.
  function pickLook(title, hint, from, any, done, back) {
    let q = ''; const me = from && from.split('|')[0], grid = h('div', { className: 'pick' }), w = me ? words(item(me).n) : [], near = new Map(), outs = ownedOf(['outfit']).filter(x => x.i.toLowerCase() !== me);
    for (const x of outs) near.set(x, words(x.n).filter(z => w.includes(z)).length);
    outs.sort((a, b) => near.get(b) - near.get(a) || a.n.localeCompare(b.n));
    const stars = k => rating(k) ? '\u2605' + starText(rating(k)) : 'Not rated';
    const tiles = id => { const x = item(id), t = (k, name, small, v) => skinTile(x, { key: k, name, small, rate: false, onclick: () => done(v) });
      return h('div', { className: 'pick' }, any && t(id, id === me ? 'Any other style' : 'Any style', 'Whichever', id), id !== from && t(id, 'Default', stars(id), any ? id + '|' : id), stylesOf(id).filter(y => y.key !== from).map(y => t(y.key, y.n, stars(y.key), y.key))); };
    function styles(id) { modal('scroll', h('div', {}, h('h3', {}, 'Which style of ' + item(id).n + '?'), h('button', { className: 'btn', onclick: show }, 'Back')), tiles(id)); }
    const draw = () => { const list = outs.filter(x => !q || (x.n + ' ' + x.s).toLowerCase().includes(q)); if (list.length) fillGrid(grid, list, x => { const id = x.i.toLowerCase(), n = stylesOf(id).length; return skinTile(x, { small: n ? many(n + 1, 'style', 'styles') : lookTags(id).join(', '), onclick: () => n ? styles(id) : done(id) }); }); else fill(grid, h('p', {}, 'Nothing you own matches.')); };
    function show() {
      const own = me && stylesOf(me).length > 0;
      modal('scroll', h('div', {}, h('h3', {}, title), h('button', { className: 'btn', onclick: back }, 'Back')), h('p', {}, hint),
        own && [h('h2', {}, 'Another style of ' + item(me).n), tiles(me), h('h2', { css: 'margin-top:20px' }, 'A different skin')],
        h('input', { type: 'search', placeholder: 'Search skins', 'aria-label': 'Search skins', className: 'find wide', value: q, oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } }), grid);
      draw();
    }
    show();
  }
  const pickVersion = () => pickLook('Pick the swap', 'The seasonal look. Next you choose what it replaces.', null, false, k => swapModal(k, () => versionsModal()), () => versionsModal());
  // What the Swap button on a look says.
  function swapText(key) { const r = regularOf(key), id = key.split('|')[0], n = r ? 0 : versionList().filter(v => v.regular.id === id && (key === id || !v.regular.look || v.regular.look === key)).length; return r ? 'Replaces ' + regName(r) : n ? 'Has ' + many(n, 'swap', 'swaps') : 'Make it a swap'; }
  let versionsLater = '';
  function versionBanner() {
    if (!catalog || !ownedSet.size) return null;
    const plan = versionPlan(), sig = seasonOn() + plan.map(p => p.i + p.to).join(); if (!plan.length || versionsLater === sig) return null;
    const back = plan.filter(p => p.back).length, n = plan.length - back;
    return h('div', { className: 'note newbar', 'data-versions': '1' }, h('span', {}, [n && many(n, 'loadout has', 'loadouts have') + ' a ' + seasonOn() + ' swap ready.', back && many(back, 'loadout goes', 'loadouts go') + ' back to the regular skin.'].filter(Boolean).join(' ')),
      h('button', { className: 'btn', onclick: () => versionsModal() }, 'See them'), h('button', { className: 'btn', onclick: () => { versionsLater = sig; render(); } }, 'Not now'));
  }

  // ---------- Which skins are seasonal ----------
  // Makes one look an everyday one. A style of a seasonal skin gets all five seasons, which also means "everyday".
  function setEveryday(key) { const id = key.split('|')[0]; if (key !== id && tagsOf(id).length) data.seasons[key] = SEASONS.slice(); else delete data.seasons[key]; }
  function tagsModal(back) {
    const had = {}; let f = '', q = ''; const grid = h('div', { className: 'pick' }), info = h('p', {});
    for (const k in data.seasons) { const id = k.split('|')[0], x = ownedSet.has(id) && item(id); if (x && x.k === 'outfit' && (k === id || styleById(id, k)) && lookTags(k).length) had[k] = data.seasons[k].slice(); }
    const keys = Object.keys(had).sort((a, b) => had[b].length - had[a].length || lookOf(a).name.localeCompare(lookOf(b).name));
    const year = ownedOf(['outfit']).filter(x => ownTags(x.i.toLowerCase()).length === SEASONS.length).length;
    function say() { const n = keys.filter(k => !lookTags(k).length).length; info.textContent = n ? many(n, 'skin is', 'skins are') + ' everyday now. Tap again to undo.' : 'Tap a skin that should be everyday. Skins with the most seasons are first.'; }
    const make = k => { const L = lookOf(k), on = lookTags(k).length > 0; const t = skinTile(L.x, { key: k, name: L.name, small: on ? had[k].join(', ') : 'Everyday', cls: on ? '' : 'off', onclick: () => { if (lookTags(k).length) setEveryday(k); else data.seasons[k] = had[k].slice(); save(); t.replaceWith(make(k)); say(); } }); return t; };
    const draw = () => fillGrid(grid, keys.filter(k => (!f || had[k].includes(f)) && (!q || lookOf(k).name.toLowerCase().includes(q))), make);
    modal('scroll', h('div', {}, h('h3', {}, 'Seasonal skins'), h('button', { className: 'btn', onclick: () => { render(); back(); } }, 'Done')),
      h('p', {}, 'These ' + keys.length + ' are kept out of the everyday quiz and ranking.' + (year ? ' ' + many(year, 'skin', 'skins') + ' tagged with all five seasons already ' + (year === 1 ? 'counts' : 'count') + ' as everyday.' : '')), info,
      h('div', { className: 'row2' }, h('input', { type: 'search', placeholder: 'Search skins', 'aria-label': 'Search skins', className: 'find', oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } }),
        h('select', { 'aria-label': 'Season', onchange: e => { f = e.target.value; draw(); } }, [['', 'Any season'], ...SEASONS.map(t => [t, t])].map(([v, t]) => h('option', { value: v }, t)))), grid);
    say(); draw();
  }

  // ---------- Comparing skins (the screens) ----------
  // Swaps what's inside an element, skipping the parts that don't apply.
  const fill = (el, ...kids) => el.replaceChildren(...kids.flat(Infinity).filter(x => x != null && x !== false && x !== ''));
  const lookOf = key => { const id = key.split('|')[0], x = item(id), st = key === id ? null : styleById(id, key); return { key, id, x, st, name: x ? x.n + (st ? ' (' + st.n + ')' : '') : id }; };
  const lookKey = id => bestStyle(id) || id;
  // Skins are only compared within their own pool: one for each season, and '' for everyday skins with no season.
  // It goes by look, so a skin can be everyday while its snowy style is in the Winter pool.
  const lookTags = key => { const id = key.split('|')[0]; return tagsOf(id, key === id ? null : key); };
  const inPool = (key, pool) => pool ? lookTags(key).includes(pool) && !standsIn(key, pool) : !lookTags(key).length;
  const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);
  const poolName = (pool, cap) => pool || (cap ? 'Everyday' : 'everyday');
  function poolLooks(kind, pool) {
    return ownedOf([kind]).flatMap(x => { const fit = looksOf(x.i.toLowerCase()).filter(k => rating(k) && inPool(k, pool)), best = fit.reduce((a, k) => a && rating(a) >= rating(k) ? a : k, null);
      return best ? [best, ...fit.filter(k => k !== best && data.extra[k])] : []; });   // the highest rated version, and variants you marked
  }
  // Answers where both skins are in the pool. Ones given before a skin was tagged are left out.
  const poolDuels = pool => Object.fromEntries(Object.entries(data.duels).filter(([k]) => { const i = k.indexOf('~'); return inPool(k.slice(0, i), pool) && inPool(k.slice(i + 1), pool); }));
  function poolStats(pool) {
    const looks = poolLooks('outfit', pool), duels = poolDuels(pool), list = duelList(duels), met = new Set(list.flatMap(d => [d.a, d.b])), have = new Set(looks);
    const asked = list.filter(d => have.has(d.a) && have.has(d.b)).length;
    return { looks, duels, answers: list.length, done: looks.filter(k => met.has(k)).length, left: looks.length * (looks.length - 1) / 2 - asked, need: Math.max(0, POOL_MIN - looks.length), sug: suggestions(duels, rating) };
  }
  const POOL_MIN = 5;     // rated skins a pool needs for the big check
  const QUIZ_POOL = 3;    // opponents a one-skin quiz needs
  // Marks one look as seasonal (or not) from inside a quiz.
  const seasonPick = (key, on) => h('select', { 'aria-label': 'Season for ' + lookOf(key).name, onchange: e => { if (e.target.value) data.seasons[key] = [e.target.value]; else setEveryday(key); save(); on(); } },
    [['', 'Not seasonal'], ...SEASONS.map(t => [t, t])].map(([v, t]) => h('option', { value: v, selected: v === (lookTags(key)[0] || '') }, t)));
  function answer(a, b, y) { data.duels[pairKey(a, b)] = y === 0.5 ? '0' : (y === 1) === (a < b) ? '1' : '2'; }
  function fullPic(L) {
    const x = L.x, src = L.st && L.st.img ? L.st.img : x.img.replace(/\/smallicon\.png$/, '/featured.png'), pic = h('img', { src, alt: '', draggable: false });
    pic.addEventListener('error', () => { const icon = x.img.replace(/\/smallicon\.png$/, '/icon.png'); if (/featured\.png$/.test(pic.src) && icon !== x.img) pic.src = icon; else if (pic.src !== x.img) pic.src = x.img; });
    return pic;
  }
  // Two skins side by side. Ratings stay hidden, so they can't sway you.
  function duel(ask, a, b, pick, undo, extra, retag, leave) {
    const side = (k, y) => { const L = lookOf(k), pic = L.x && L.x.img ? keepPic('duel', L) : h('span', {}, L.name);
      return h('div', { className: 'dc' }, h('button', { className: 'dp', 'aria-label': L.name, css: 'background:' + tint(L.x), onclick: () => pick(y) }, pic),
        h('b', {}, L.name), h('div', { className: 'dzs' }, h('button', { className: 'dz', onclick: () => viewer(pic.src, L.name) }, 'See larger'), leave && h('button', { className: 'dz', title: 'Keep ' + L.name + ' out of your slots', onclick: () => leave(k) }, 'Leave out')), retag && seasonPick(k, retag)); };
    return h('div', {}, h('p', { className: 'dq' }, ask), h('div', { className: 'duel' }, side(a, 1), side(b, 0)),
      h('div', { className: 'row2', css: 'justify-content:center;margin-top:10px' }, h('button', { className: 'btn', onclick: () => pick(0.5) }, 'About the same'), undo && h('button', { className: 'btn', onclick: undo }, 'Undo'), extra));
  }
  // Left and right arrows pick a side, down means about the same.
  let duelKeys = null;
  document.addEventListener('keydown', e => {
    if (!duelKeys || !modalMount.querySelector('.duel') || root.querySelector('.viewer')) return;
    const y = { ArrowLeft: 1, ArrowRight: 0, ArrowDown: 0.5 }[e.key]; if (y == null) return;
    e.preventDefault(); e.stopPropagation(); duelKeys(y);
  }, true);

  function compareModal() {
    let cq = ''; const grid = h('div', { className: 'pick' }), fresh = new Set(newIds());
    const pools = ['', ...SEASONS.filter(t => ownedOf(['outfit']).some(o => seasonMatch(o.i.toLowerCase(), t)))].map(pool => [pool, poolStats(pool)]);
    const rank = new Map(ownedOf(['outfit']).map(x => { const id = x.i.toLowerCase(); return [x, (fresh.has(id) ? 0 : 2) + (score(id) ? 1 : 0)]; }));
    const all = sortOutfits([...rank.keys()], 'newest').sort((a, b) => rank.get(a) - rank.get(b));
    const draw = () => fillGrid(grid, all.filter(x => !cq || (x.n + ' ' + x.s).toLowerCase().includes(cq)), x => { const id = x.i.toLowerCase();
      return skinTile(x, { isNew: fresh.has(id), onclick: () => quizModal([score(id) ? lookKey(id) : id], { place: true, back: compareModal }) }); });
    modal('scroll', h('h3', {}, 'Compare skins'),
      h('h2', {}, 'Check my ratings'),
      how('Pick the better of two skins, over and over. Your ratings stay hidden, and at the end you see which ones don\'t match your picks. Each season is checked on its own and kept out of the everyday check. Full ranking goes further and puts a group in order.'),
      h('div', { className: 'pools' }, pools.map(([pool, st]) => h('div', { className: 'pool', 'data-pool': pool || 'Everyday' },
        h('span', { className: 'st' }, h('b', { css: pool ? 'color:' + SEASON_COLOR[pool] : '' }, poolName(pool, true) + ' skins'),
          h('small', {}, st.need ? 'Rate ' + st.need + ' more ' + poolName(pool) + (st.need === 1 ? ' skin' : ' skins') + ' to check these' : st.done + ' of ' + st.looks.length + ' rated skins compared')),
        h('button', { className: 'btn' + (pool ? '' : ' main'), disabled: st.need > 0 || !st.left, onclick: () => checkModal(50, pool) }, !st.left && !st.need ? 'All asked' : 'Start ' + (st.need ? 50 : Math.min(50, st.left)) + ' questions'),
        st.left > 100 && !st.need && st.looks.length > 60 && h('button', { className: 'btn', onclick: () => checkModal(150, pool) }, Math.min(150, st.left) + ' questions'),
        st.looks.length > 2 && h('button', { className: 'btn', onclick: () => rankMenu(pool) }, 'Full ranking'),
        st.answers > 0 && h('button', { className: 'btn', onclick: () => resultsModal(pool) }, 'See results' + (st.sug.list.length ? ' (' + st.sug.list.length + ')' : ''))))),
      pools.length === 1 && h('p', {}, 'Seasons show up here once you tag skins for them in Rate skins.'),
      h('h2', {}, 'Rate one skin'),
      h('p', {}, 'Choose a skin. About 5 to 9 questions against skins from the same season (or everyday ones) work out its rating, then you can add it to your 200.'),
      h('input', { type: 'search', placeholder: 'Search skins', 'aria-label': 'Search skins', css: 'width:100%', oninput: e => { cq = e.target.value.toLowerCase(); draw(); } }), grid);
    draw();
  }

  // ---------- Full ranking (the maths) ----------
  // Works out the next question from scratch each time, using every answer so far. Nothing else has to be
  // saved, so you can stop whenever you like, on any device, and answers from the other quizzes count too.
  function beatsMap(duels) {
    const m = new Map(), put = (w, l) => { let s = m.get(w); if (!s) m.set(w, s = new Set()); s.add(l); };
    for (const d of duelList(duels)) if (!d.kept) { if (d.y === 1) put(d.a, d.b); else if (d.y === 0) put(d.b, d.a); }
    return m;
  }
  // 1: a is better, -1: b is better, 0: about the same, null: not known yet.
  // "a beat x, and x beat b" also counts, unless your answers say the opposite somewhere.
  function verdict(duels, beats, a, b) {
    const v = duels[pairKey(a, b)];
    if (v !== undefined) { const r = v.replace('k', ''); return r === '0' ? 0 : (r === '1') === (a < b) ? 1 : -1; }
    const via = (x, y) => { const s = beats.get(x); if (s) for (const z of s) { const t = beats.get(z); if (t && t.has(y)) return true; } return false; };
    const ab = via(a, b), ba = via(b, a);
    return ab === ba ? null : ab ? 1 : -1;
  }
  // goal: { type: 'all' }, { type: 'top', n } (the best n, in order) or { type: 'cut', n } (which n make it, in no exact order)
  // seen: how many answers each one already has. judge(a, b) returns 1, 0, -1 or null. Returns { ask: [a, b] } or { done: [keys, best first] }.
  function rankStep(keys, goal, rate, judge, seen, known = judge) {
    const start = keys.slice().sort((a, b) => rate(b) - rate(a) || (a < b ? -1 : 1)), place = new Map(start.map((k, i) => [k, i]));
    const ASK = {};
    const better = (a, b) => { const v = judge(a, b); if (v === null) { ASK.pair = [a, b]; throw ASK; } return v === 0 ? place.get(a) < place.get(b) : v > 0; };
    const near = n => { const r = rate(start[Math.min(n, start.length) - 1]); return k => rate(k) - r; };
    try {
      if (goal.type === 'cut' && goal.n >= start.length) return { done: start };   // everyone fits
      if (goal.type === 'cut') {
        // Skins more than a star from the cut line are clearly in or out. The rest are split around the line until it's settled.
        const d = near(goal.n), sure = start.filter(k => d(k) > 2); let pool = start.filter(k => Math.abs(d(k)) <= 2), need = goal.n - sure.length;
        while (need > 0 && need < pool.length) {
          // Skins just added to a settled list: split around one that most of the others were already compared with.
          let old = null, most = pool.length * 0.6;
          if (seen && pool.length > 6) for (const k of pool.slice().sort((a, b) => (seen.get(b) || 0) - (seen.get(a) || 0)).slice(0, 8)) {
            let n = 0, up = 0; for (const o of pool) if (o !== k) { const v = known(o, k); if (v !== null) { n++; if (v > 0) up++; } }
            const worth = n - Math.abs(up - need) * 0.5; if (n > pool.length * 0.6 && worth > most) { most = worth; old = k; }
          }
          // Split around a skin that is probably close to the line: the middle one of a few from about there.
          const at = i => pool[Math.max(0, Math.min(pool.length - 1, i))], w = pool.length >> 5;
          const few = old ? [old] : pool.length > 24 ? [...new Set([-2, -1, 0, 1, 2].map(i => at(need - 1 + i * Math.max(1, w))))] : [pool[need - 1]], line = [];
          for (const k of few) { let i = 0; while (i < line.length && !better(k, line[i])) i++; line.splice(i, 0, k); }
          const p = line[line.length >> 1], up = [], down = [];
          for (const k of pool) if (k !== p) (better(k, p) ? up : down).push(k);
          if (up.length >= need) { pool = up; if (up.length === need) break; }
          else { sure.push(...up, p); need -= up.length + 1; pool = down; }
        }
        if (need > 0) sure.push(...pool.slice(0, need));
        return { done: sure.sort((a, b) => place.get(a) - place.get(b)) };
      }
      const max = goal.type === 'top' ? goal.n : Infinity, d = max < start.length ? near(max) : null, out = [], count = {};
      for (const x of start) {
        if (d && d(x) < -2) break;
        if (out.length >= max && !better(x, out[out.length - 1])) continue;
        // Its stars say where to start looking, then it's a halving search from there.
        let lo = 0, hi = out.length >= max ? out.length - 1 : out.length, g = Math.max(1, (count[rate(x)] || 0) >> 1), pos = hi - g;
        while (pos >= 0 && lo < hi) { if (better(x, out[pos])) { hi = pos; g *= 2; pos = hi - g; } else { lo = pos + 1; break; } }
        while (lo < hi) { const m = (lo + hi) >> 1; if (better(x, out[m])) hi = m; else lo = m + 1; }
        out.splice(lo, 0, x); count[rate(x)] = (count[rate(x)] || 0) + 1;
        if (out.length > max) out.pop();
      }
      return { done: out };
    } catch (e) { if (e !== ASK) throw e; return { ask: ASK.pair }; }
  }
  // About how many questions are left: plays the rest through with made-up answers based on your stars.
  function rankLeft(keys, goal, rate, judge, counts) {
    let n = 0; const feel = new Map(), hash = k => { let x = 7; for (let i = 0; i < k.length; i++) x = (x * 31 + k.charCodeAt(i)) >>> 0; x ^= x >>> 13; x = Math.imul(x, 0x5bd1e995) >>> 0; return (x ^ x >>> 15) >>> 0; };
    for (const k of keys) { const x = hash(k); feel.set(k, rate(k) + ((x & 1023) + (x >>> 10 & 1023) + (x >>> 20 & 1023) - 1535) / 1024 * 1.4 + k.length * 1e-7); }
    const seen = new Set();
    rankStep(keys, goal, rate, (a, b) => { const v = judge(a, b); if (v !== null) return v; const k = pairKey(a, b); if (!seen.has(k)) { seen.add(k); n++; } return feel.get(a) > feel.get(b) ? 1 : -1; }, counts, judge);
    return n;
  }

  // ---------- Variants with a slot of their own ----------
  // A skin competes with its highest rated version only. A variant you mark here competes as well, next to that one.
  const looksOf = id => [id, ...stylesOf(id).map(x => x.key)];
  // The version that stands for the skin: the highest rated one with the same kind of season as this look.
  function mainFor(key) {
    const t = lookTags(key), peers = looksOf(key.split('|')[0]).filter(k => { const u = lookTags(k); return t.length ? u.some(x => t.includes(x)) : !u.length; });
    return peers.reduce((a, k) => a !== null && rating(a) >= rating(k) ? a : k, null);
  }
  const isOwn = key => !!data.extra[key] && mainFor(key) !== key;
  // Where a look is: its own slot for a marked variant, and any slot of the skin that isn't one of those for the rest.
  const slotHas = (l, key) => isOwn(key) ? homeLook(l) === key || wears(l) === key : [homeId(l), l.items.outfit].includes(key.split('|')[0]) && !isOwn(homeLook(l));
  const slotsWith = key => data.loadouts.map((l, i) => i).filter(i => slotHas(data.loadouts[i], key));
  function setLook(l, key, season) { const id = key.split('|')[0]; setOutfit(l, id, season); if (key !== id) (l.styles || (l.styles = {})).outfit = key; else if (l.styles) delete l.styles.outfit; }
  // Marked variants with no slot yet, as list entries that also carry the look.
  const spareLooks = () => Object.keys(data.extra).filter(k => { const id = k.split('|')[0], x = ownedSet.has(id) && item(id); return x && x.k === 'outfit' && (k === id || styleById(id, k)) && !isOut(k) && !lookTags(k).length && isOwn(k) && !slotsWith(k).length; }).map(k => Object.assign(Object.create(item(k.split('|')[0])), { look: k }));
  // In a quiz, "Leave out" on such a variant only takes its extra slot away. On anything else it's the whole skin.
  function dropLook(key) { if (isOwn(key)) { delete data.extra[key]; return () => { data.extra[key] = 1; }; } const id = key.split('|')[0]; setOut(id, true); return () => setOut(id, false); }

  // ---------- Skins you leave out ----------
  // Ones you like but don't want in a slot, say because they look too much like another one. They keep their rating
  // and can still turn up in the shuffle loadout, but rankings, filling and auto-fill skip them.
  const isOut = key => !!data.out[key.split('|')[0]];
  const setOut = (id, on) => { if (on) data.out[id] = 1; else delete data.out[id]; };
  const rankLooks = pool => poolLooks('outfit', pool).filter(k => !isOut(k));
  function leaveModal(pool, back) {
    let q = '', how = 'rating'; const grid = h('div', { className: 'pick' }), info = h('p', {}), all = poolLooks('outfit', pool), cut = data.ranks[(pool || 'Everyday') + (pool ? ' top' : ' cut')], inn = new Set(cut ? cut.keys : []), byId = new Map(all.map(k => [k.split('|')[0], k]).reverse());
    function say() {
      const out = all.filter(isOut), held = out.filter(k => data.loadouts.some((l, i) => !isShuffle(i) && homeId(l) === k.split('|')[0])).length;
      info.textContent = (out.length ? many(out.length, 'skin', 'skins') + ' left out.' : 'Nothing is left out yet.') + (held ? ' ' + many(held, 'one still has', 'still have') + ' a loadout. Finish the ranking, then tap Put them in my slots to replace ' + (held === 1 ? 'it' : 'them') + '.' : '');
    }
    const make = x => { const id = x.i.toLowerCase(), k = byId.get(id), out = isOut(id), t = skinTile(x, { key: k, name: shortName(k), cls: out ? 'off' : '', small: out ? 'Left out' : inn.has(k) ? 'Made the list' : '', onclick: () => { setOut(id, !isOut(id)); save(); t.replaceWith(make(x)); say(); } }); return t; };
    const draw = () => { const list = sortOutfits([...byId.keys()].map(item), how).filter(x => !q || (x.n + ' ' + x.s).toLowerCase().includes(q)); list.sort((a, b) => isOut(b.i.toLowerCase()) - isOut(a.i.toLowerCase())); if (list.length) fillGrid(grid, list, make); else fill(grid, h('p', {}, 'No rated ' + poolName(pool) + ' skin matches.')); };
    modal('scroll', h('div', {}, h('h3', {}, 'Leave skins out'), h('button', { className: 'btn main', onclick: () => { render(); back(); } }, 'Done')),
      h('p', {}, 'Tap a skin you don\'t want in a slot, like one that looks too much like another. It keeps its rating and can still turn up in the shuffle loadout. Tap again to bring it back.'), info,
      h('div', { className: 'shuf' }, h('input', { type: 'search', className: 'find', placeholder: 'Search skins', 'aria-label': 'Search skins', oninput: e => { q = e.target.value.trim().toLowerCase(); draw(); } }),
        h('select', { 'aria-label': 'Order', onchange: e => { how = e.target.value; draw(); } }, [['rating', 'Best rated first'], ['name', 'A to Z'], ['set', 'By set'], ['newest', 'Newest first']].map(([v, t]) => h('option', { value: v }, t)))), grid);
    say(); draw();
  }

  // ---------- Full ranking (the screens) ----------
  // A finished ranking is saved, so it survives rating changes and only new skins need questions later.
  const rankId = (pool, goal) => (pool || 'Everyday') + ' ' + goal.type;
  const regularSlots = () => SLOTS - (data.seasonal ? SEASONAL : 0) - (data.shuffle ? 1 : 0);
  function rankGoals(pool, n) {
    const cut = regularSlots(), g = [];
    if (!pool && n > cut) g.push({ type: 'cut', n: cut, t: 'Who makes my ' + cut + ' slots', d: 'Sorts out who is in and who is out. Skins that are clearly in or out are skipped.' });
    const top = pool ? SEASONAL : 50;
    if (n > top + 2) g.push({ type: 'top', n: top, t: 'My top ' + top + ', in order', d: pool ? 'Enough to fill slots 1 to 15 for ' + pool + '.' : 'Exact order at the top, nothing below it.' });
    g.push({ type: 'all', t: 'Everything, in order', d: 'All ' + n + ' from best to worst.' });
    return g;
  }
  function rankNow(pool, goal, keys, count) {
    const have = data.ranks[rankId(pool, goal)], duels = poolDuels(pool), beats = beatsMap(duels), known = [];
    const same = have && have.n === (goal.n || 0) ? have : null;
    if (same) { const all = new Set([...have.keys, ...have.rest]), now = new Set(keys), done = have.keys.filter(k => now.has(k)); if (keys.every(k => all.has(k)) && done.length === Math.min(goal.n || Infinity, keys.length)) return { done, at: have.at }; }
    for (const t of ['all', 'top']) { const r = data.ranks[rankId(pool, { type: t })]; if (r) known.push(new Map(r.keys.map((k, i) => [k, i]))); }
    // A finished list also says that everyone on it beats everyone who isn't, so only new skins need questions.
    const inn = have && new Set(have.keys), out = have && new Set(have.rest), seen = new Map();
    for (const k in duels) { const i = k.indexOf('~'); for (const z of [k.slice(0, i), k.slice(i + 1)]) seen.set(z, (seen.get(z) || 0) + 1); }
    const judge = (a, b) => {
      if (duels[pairKey(a, b)] === undefined) {
        for (const m of known) if (m.has(a) && m.has(b)) return m.get(a) < m.get(b) ? 1 : -1;
        if (have) { if (inn.has(a) && out.has(b)) return 1; if (inn.has(b) && out.has(a)) return -1; }
      }
      return verdict(duels, beats, a, b);
    };
    return count ? rankLeft(keys, goal, rating, judge, seen) : rankStep(keys, goal, rating, judge, seen);
  }
  // The finished order for a pool, if there is one: used when filling slots.
  function rankOrder(pool, byLook) {
    for (const t of ['all', 'top']) { const r = data.ranks[rankId(pool, { type: t })]; if (r) return new Map(r.keys.map((k, i) => [byLook ? k : k.split('|')[0], i]).reverse()); }   // reversed, so a skin's best place counts
    return new Map();
  }
  const mins = n => n * 3 < 90 ? 'a minute' : n * 3 < 3300 ? Math.round(n * 3 / 60) + ' min' : (n * 3 / 3600).toFixed(1).replace('.0', '') + ' hr';

  function rankMenu(pool, note) {
    const looks = poolLooks('outfit', pool), keys = looks.filter(k => !isOut(k)), gone = looks.length - keys.length, name = poolName(pool), answers = Object.keys(poolDuels(pool)).length;
    const left = ownedOf(['outfit']).filter(x => { const id = x.i.toLowerCase(); return [id, ...stylesOf(id).map(y => y.key)].some(k => inPool(k, pool)); }).length - new Set(looks.map(k => k.split('|')[0])).size, extra = keys.length - new Set(keys.map(k => k.split('|')[0])).size;
    let sure = false;
    const again = h('button', { className: 'btn', onclick: () => {
      if (!sure) { sure = true; again.textContent = 'Tap again to forget ' + many(answers, 'answer', 'answers'); return; }
      const before = { duels: clone(data.duels), ranks: clone(data.ranks) };
      for (const k in poolDuels(pool)) delete data.duels[k];
      for (const k in data.ranks) if (k.startsWith((pool || 'Everyday') + ' ')) delete data.ranks[k];
      save(); rankMenu(pool, h('div', { className: 'note newbar', css: 'margin:0 0 12px', 'data-redo': '1' }, h('span', { css: 'flex:1 1 200px' }, 'Ready to redo. ' + many(answers, 'answer', 'answers') + ' forgotten.'), h('button', { className: 'btn', onclick: () => { Object.assign(data, clone(before)); save(); rankMenu(pool); } }, 'Undo')));
    } }, 'Start over');
    const seasonal = ownedOf(['outfit']).filter(x => lookTags(x.i.toLowerCase()).length).length, stand = pool ? versionList().filter(v => lookTags(v.key).includes(pool) && standsIn(v.key, pool)).length : 0;
    modal('scroll small', h('div', {}, h('h3', {}, 'Rank my ' + name + ' skins'), h('button', { className: 'btn', onclick: compareModal }, 'Back')),
      h('p', {}, many(keys.length, 'rated skin', 'rated skins') + ' in this ranking' + (extra ? ', including ' + many(extra, 'variant that gets its own slot', 'variants that get their own slots') : '') + '.' + (left > 0 ? ' ' + many(left, 'unrated one is', 'unrated ones are') + ' left out.' : '') + ' Pick how far to go. Every answer is saved, so stop whenever you like, and answers count toward the other choices too.' + (useStyles() ? ' Each skin is in here once, as its highest rated ' + (pool || 'non-seasonal') + ' version, unless you gave a variant its own slot.' : '')),
      note, answers > 0 && h('div', { className: 'pool', 'data-again': '1' }, h('span', { className: 'st' }, h('b', {}, 'Redo it from scratch'), h('small', {}, 'Forgets the ' + many(answers, 'answer', 'answers') + ' and finished lists for these skins. Your stars, season tags and slots stay.')), again),
      h('div', {}, rankGoals(pool, keys.length).map(goal => {
        const s = rankNow(pool, goal, keys), n = s.done ? 0 : Math.max(1, rankNow(pool, goal, keys, true));
        return h('div', { className: 'pool', 'data-goal': goal.type }, h('span', { className: 'st' }, h('b', {}, goal.t), h('small', {}, goal.d), h('small', { css: 'color:var(--gold)' }, s.done ? 'Done' : 'About ' + n + (n === 1 ? ' question' : ' questions') + (answers ? ' left' : '') + ', ' + mins(n))),
          h('button', { className: 'btn main', onclick: () => s.done ? rankResult(pool, goal) : rankRun(pool, goal) }, s.done ? 'See it' : answers ? 'Continue' : 'Start'));
      })),
      seasonal > 0 && !(pool && !stand) && h('p', {}, pool ? many(stand, 'swap comes', 'swaps come') + ' in through ' + (stand === 1 ? 'its' : 'their') + ' regular skin\'s slot, so ' + (stand === 1 ? 'it isn\'t' : 'they aren\'t') + ' ranked here.' : 'Someone missing? ' + many(seasonal, 'skin is', 'skins are') + ' marked seasonal and left out.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn', 'data-leave': '1', onclick: () => leaveModal(pool, () => rankMenu(pool)) }, 'Leave skins out' + (gone ? ' \u00b7 ' + gone : '')), seasonal > 0 && h('button', { className: 'btn', onclick: () => tagsModal(() => rankMenu(pool)) }, 'Check seasonal skins'), stand > 0 && h('button', { className: 'btn', onclick: () => versionsModal() }, 'Swaps')));
  }

  function rankRun(pool, goal) {
    let keys = rankLooks(pool), pair = null, left = 0; const body = h('div', {}), hist = [];
    const stop = () => { duelKeys = null; rankMenu(pool); };
    const retag = () => { keys = rankLooks(pool); step(); };
    // Too much like another one: it leaves the ranking, and Undo brings it back.
    const leave = k => { const own = isOwn(k); hist.push({ out: dropLook(k), pair }); save(); status(shortName(k) + (own ? ' no longer gets a slot of its own.' : ' is left out of your slots.') + ' Undo brings it back.'); retag(); };
    const count = h('p', { css: 'text-align:center' }), bar = h('i', {});
    modal('scroll', h('div', {}, h('h3', {}, (pool || 'Everyday') + ': ' + (goal.type === 'cut' ? 'who makes it' : goal.type === 'top' ? 'top ' + goal.n : 'full order')), h('button', { className: 'btn', onclick: stop }, 'Stop for now')), body);
    function pick(y) { hist.push(pair); answer(pair[0], pair[1], y); save(); step(); }
    function undo() { const p = hist.pop(); if (p.out) { p.out(); save(); keys = rankLooks(pool); pair = p.pair; show(); return; } delete data.duels[pairKey(p[0], p[1])]; save(); pair = p; show(); }
    function tell() { count.textContent = 'About ' + left + ' left, ' + mins(left) + '. Every answer is saved.'; bar.style.width = 100 * hist.length / (hist.length + left) + '%'; }
    function show() {
      duelKeys = pick; if (left > 1 && hist.length) left--; else left = Math.max(1, rankNow(pool, goal, keys, true));
      tell(); fill(body, duel('Which do you like better?', pair[0], pair[1], pick, hist.length > 0 && undo, null, retag, leave), h('div', { className: 'bar' }, bar), count);
      const mine = pair;
      setTimeout(() => {
        if (pair !== mine || !body.isConnected) return;
        if (hist.length % 5 === 0) { left = Math.max(1, rankNow(pool, goal, keys, true)); tell(); }
        // Fetch the pictures for whichever question comes next, either way you answer.
        for (const y of [1, 0]) { const k = pairKey(mine[0], mine[1]); answer(mine[0], mine[1], y); const s = rankNow(pool, goal, keys); delete data.duels[k]; if (s.ask) s.ask.forEach(preload); }
      }, 60);
    }
    function step() {
      const s = rankNow(pool, goal, keys);
      if (s.ask) { const p = s.ask, last = pair; pair = last && (last[0] === p[1] || last[1] === p[0]) ? [p[1], p[0]] : p; show(); return; }   // a skin that stays keeps its side
      duelKeys = null;
      const inn = new Set(s.done); data.ranks[rankId(pool, goal)] = { n: goal.n || 0, keys: s.done, rest: keys.filter(k => !inn.has(k)), at: Date.now() };
      save(); rankResult(pool, goal, true);
    }
    step();
  }

  function rankResult(pool, goal, fresh) {
    const looks = poolLooks('outfit', pool), keys = looks.filter(k => !isOut(k)), gone = looks.filter(isOut), order = rankNow(pool, goal, keys).done; if (!order) { rankMenu(pool); return; }
    const kept = data.ranks[rankId(pool, goal)];   // leaving skins out can settle a new list without a question
    if (!kept || kept.keys.join() !== order.join()) { const inn = new Set(order); data.ranks[rankId(pool, goal)] = { n: goal.n || 0, keys: order, rest: keys.filter(k => !inn.has(k)), at: Date.now() }; save(); }
    const inn = new Set(order), rest = keys.filter(k => !inn.has(k)).sort((a, b) => rating(b) - rating(a)), acts = h('div', {}), grid = h('div', { className: 'pick' });
    const title = goal.type === 'cut' ? 'Your ' + order.length + ' everyday skins' : (goal.type === 'top' ? 'Top ' + order.length : 'Full order') + ': ' + (pool || 'Everyday');
    const tileFor = x => x.head ? h('div', { className: 'ghead' }, x.head) : skinTile(lookOf(x.k).x, { key: x.k, small: x.i ? '#' + x.i : '', sub: pool ? '' : [...new Set(swapsOn(x.k).flatMap(v => v.seasons))].map(t => '\u21c4 ' + t).join('  '), onclick: () => { if (goal.type === 'cut') { retestModal(x.k, () => rankResult(pool, goal)); return; } const L = lookOf(x.k); viewer(L.st && L.st.img ? L.st.img : L.x.img.replace(/\/smallicon\.png$/, '/featured.png'), L.name); } });
    function undoable(text, before) {
      fill(acts, h('div', { className: 'note', css: 'display:flex;gap:10px;align-items:center;flex-wrap:wrap' }, h('span', { css: 'flex:1 1 200px' }, text), h('button', { className: 'btn', onclick: () => { Object.assign(data, clone(before)); save(); render(); draw(); } }, 'Undo')));
      save(); render(); drawGrid();
    }
    // Stars: the same number of each rating as before, handed out in the new order.
    const stars = order.map(rating).sort((a, b) => b - a), moves = goal.type === 'all' ? order.filter((k, i) => rating(k) !== stars[i]).length : 0;
    // Slots: which loadouts would change
    const season = pool && data.seasonal && data.seasonal.season === pool, from = season ? 0 : data.seasonal ? SEASONAL : 0, to = season ? SEASONAL : SLOTS;
    const wanted = (season || !pool) && goal.type !== 'top' || season ? order.slice(0, season ? SEASONAL : regularSlots()) : [];
    // Skins that already have a slot keep it. If that slot shows another version than the one on the list, only the version changes.
    function slotPlan() {
      const need = new Set(wanted), left = [], style = [], open = [];
      for (let i = from; i < to; i++) { if (isShuffle(i)) continue; const k = homeLook(data.loadouts[i]); if (k && need.has(k)) need.delete(k); else left.push(i); }
      for (const i of left) { const id = homeId(data.loadouts[i]), k = id && !isOwn(homeLook(data.loadouts[i])) && [...need].find(x => x.split('|')[0] === id && !isOwn(x)); if (k) { need.delete(k); style.push({ i, k }); } else open.push(i); }
      open.sort((a, b) => !!data.loadouts[a].items.outfit - !!data.loadouts[b].items.outfit || a - b);
      const add = wanted.filter(k => need.has(k)).slice(0, open.length), use = open.slice(0, add.length).sort((a, b) => a - b);
      return { add, use, style, out: use.filter(i => data.loadouts[i].items.outfit).length };
    }
    function restyle({ i, k }) {
      const l = data.loadouts[i], w = wasOf(l), st = l.styles || (l.styles = {});
      if (w && data.gear['^' + w.look]) data.gear['^' + k] = clone(data.gear['^' + w.look]);
      if (w) st.was = w.season + '>' + k + '>' + wears(l); else if (k.includes('|')) st.outfit = k; else delete st.outfit;
    }
    function draw() {
      const plan = wanted.length ? slotPlan() : { add: [], style: [] }, todo = plan.add.length + plan.style.length;
      fill(acts,
        fresh && h('p', { css: 'color:#c5f0d3;margin:0 0 10px' }, 'Done! This is saved, and only new skins will need questions from now on.'),
        h('div', { className: 'row2' },
          todo > 0 && h('button', { className: 'btn main', onclick: () => confirmSlots(plan) }, 'Put them in my slots'),
          moves > 0 && h('button', { className: 'btn' + (todo ? '' : ' main'), onclick: () => confirmStars() }, 'Match my stars to this order')),
        goal.type === 'cut' && rest.length > 0 && h('p', { className: 'shufp' }, 'The ' + rest.length + ' who didn\'t make it can still show up in a shuffle loadout. ', h('button', { className: 'btn', onclick: shuffleModal }, data.shuffle ? 'Open shuffle' : 'Set one up')),
        wanted.length > 0 && !todo && h('p', {}, 'These are already in slots ' + (from + 1) + ' to ' + to + '.'),
        pool && !season && h('p', {}, 'This order is used the next time you fill slots 1 to 15 for ' + pool + '.'));
      drawGrid();
    }
    function drawGrid() {
      const list = [...(goal.type === 'cut' ? [{ head: 'In \u00b7 ' + order.length }] : []), ...order.map((k, i) => ({ k, i: goal.type === 'cut' ? 0 : i + 1 })), ...(rest.length ? [{ head: (goal.type === 'cut' ? 'Out' : 'Below the top ' + order.length) + ' \u00b7 ' + rest.length }, ...rest.map(k => ({ k }))] : []), ...(gone.length ? [{ head: 'Left out by you \u00b7 ' + gone.length }, ...gone.map(k => ({ k }))] : [])];
      fillGrid(grid, list, tileFor);
    }
    const ask = (text, yes, go) => fill(acts, h('div', { className: 'note newbar', css: 'margin:0' }, h('span', { css: 'flex:1 1 220px' }, text), h('button', { className: 'btn main', onclick: go }, yes), h('button', { className: 'btn', onclick: draw }, 'Cancel')));
    const gearNote = ks => { const g = ks.filter(k => savedGear(k)).length; return g ? (g === ks.length ? (g === 1 ? 'It gets' : 'They get') : g + (g === 1 ? ' gets' : ' get')) + ' back the items ' + (g === 1 ? 'it' : 'they') + ' had before.' + (g < ks.length ? ' The rest start with items from their own set.' : '') : 'New ones start with items from their own set.'; };
    function confirmSlots(plan) {
      const n = plan.style.length, sw = many(n, 'loadout changes', 'loadouts change') + ' to the highest rated version of ' + (n === 1 ? 'its' : 'their') + ' skin, with everything else kept.';
      ask(plan.add.length ? many(plan.add.length, 'skin goes', 'skins go') + ' into slots ' + (from + 1) + ' to ' + to + (plan.out ? ', replacing ' + plan.out + (plan.out === 1 ? ' loadout that isn\'t' : ' loadouts that aren\'t') + ' on this list' : '') + '. ' + gearNote(plan.add) + (n ? ' ' + sw : '') : sw, 'Do it', () => {
        const before = { loadouts: clone(data.loadouts) };
        plan.style.forEach(restyle);
        plan.add.forEach((k, j) => { const l = data.loadouts[plan.use[j]] = blank(), id = k.split('|')[0]; setOutfit(l, id, pool); l.tags = [...lookTags(k)]; if (k !== id) (l.styles || (l.styles = {})).outfit = k; else if (l.styles) delete l.styles.outfit; gearUp(l); });
        undoable(many(plan.add.length + n, 'loadout', 'loadouts') + ' changed. Update the same slots in Fortnite to match.', before);
      });
    }
    function confirmStars() {
      ask(many(moves, 'rating changes', 'ratings change') + ' so a higher place never has fewer stars. You keep the same number of 5-star skins, 4.5-star skins and so on.', 'Change them', () => {
        const before = { ratings: clone(data.ratings) };
        order.forEach((k, i) => { data.ratings[k] = stars[i]; });
        undoable(many(moves, 'rating', 'ratings') + ' changed to match your order.', before);
      });
    }
    modal('scroll', h('div', {}, h('h3', {}, title), h('button', { className: 'btn', onclick: () => rankMenu(pool) }, 'Back'), h('button', { className: 'btn x', 'aria-label': 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
      goal.type === 'cut' && h('p', {}, 'Who is in is settled. Inside each group they\'re only sorted by stars. Tap a skin to retest it.'), acts, h('div', { className: 'row2', css: 'margin-bottom:10px' }, h('button', { className: 'btn', 'data-leave': '1', onclick: () => leaveModal(pool, () => rankResult(pool, goal)) }, 'Leave some out')), grid);
    draw();
  }

  // ---------- Retest one skin ----------
  // Checks one skin against the ones right at the cutoff. If it isn't in, beating anyone who is earns it that place.
  // If it is in, it keeps its place unless someone who isn't beats it.
  const CUT = 'Everyday cut', RETEST = 8;
  function cutPlace(key) {   // null: no finished list, or this look isn't part of it
    const r = data.ranks[CUT]; if (!r) return null; const id = key.split('|')[0], at = isOwn(key) ? k => k === key : k => k.split('|')[0] === id && !isOwn(k), a = r.keys.find(at), b = r.rest.find(at);
    return a ? { key: a, inn: true } : b ? { key: b, inn: false } : null;
  }
  function retestModal(look, back) {
    const id = look.split('|')[0], place = cutPlace(look), n = data.ranks[CUT] ? data.ranks[CUT].keys.length : 0, L = place && lookOf(place.key), name = place && shortName(place.key), body = h('div', { className: 'rt' });
    const done = () => { duelKeys = null; back(); };
    modal('scroll', h('div', {}, h('h3', {}, 'Your ' + (n || regularSlots())), h('button', { className: 'btn', onclick: done }, 'Back')), body);
    if (!place || isOut(id)) {
      fill(body, h('p', {}, isOut(id) ? item(id).n + ' is one you left out of your slots, so it isn\'t in the running.' : !n ? 'Finish \u201cWho makes my ' + regularSlots() + ' slots\u201d first. Then you can retest any skin on it.' : item(id).n + ' isn\'t in the finished ranking. Only rated everyday skins are.'),
        h('div', { className: 'row2' }, isOut(id) ? h('button', { className: 'btn main', onclick: () => { setOut(id, false); save(); if (cutPlace(look)) retestModal(look, back); else rankMenu(''); } }, 'Bring it back') : h('button', { className: 'btn main', onclick: () => rankMenu('') }, 'Go to the ranking')));
      return;
    }
    const net = {}; for (const d of duelList(data.duels)) { const w = d.y - 0.5; net[d.a] = (net[d.a] || 0) + w; net[d.b] = (net[d.b] || 0) - w; }
    const weak = (a, b) => rating(a) - rating(b) || (net[a] || 0) - (net[b] || 0), ok = k => !isOut(k) && ownedSet.has(k.split('|')[0]) && inPool(k, '');
    const foes = place.inn ? data.ranks[CUT].rest.filter(ok).sort((a, b) => weak(b, a)) : data.ranks[CUT].keys.filter(ok).sort(weak), line = foes.slice(0, RETEST);
    function intro() {
      duelKeys = null;
      fill(body, h('div', { className: 'vhead' }, lookPic(place.key), h('div', {}, h('b', {}, name), h('p', {}, place.inn ? 'In your ' + n + '.' : 'Not in your ' + n + '.'))),
        h('p', {}, place.inn ? 'Compare it with the best skins that didn\'t make it. If one of them wins, it can take this place.' : 'Compare it with the skins that only just made it. If it beats one, it can take that place.'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', disabled: !line.length, onclick: () => ask(0, []) }, 'Retest \u00b7 up to ' + many(line.length, 'question', 'questions')),
          h('button', { className: 'btn', onclick: () => { dropLook(place.key); save(); done(); } }, 'Leave it out')));
    }
    function ask(i, was) {
      if (i >= line.length) { result(null, was); return; }
      const foe = line[i], pk = pairKey(place.key, foe);
      const pick = y => { const old = data.duels[pk]; answer(place.key, foe, y); save(); const log = [...was, [pk, old]]; if (place.inn ? y === 0 : y === 1) result(foe, log); else ask(i + 1, log); };
      const undo = was.length > 0 && (() => { const [k, old] = was[was.length - 1]; if (old === undefined) delete data.duels[k]; else data.duels[k] = old; save(); ask(i - 1, was.slice(0, -1)); });
      duelKeys = pick; if (line[i + 1]) preload(line[i + 1]);
      fill(body, duel('Which do you like better?', place.key, foe, pick, undo), h('p', { css: 'text-align:center' }, 'Question ' + (i + 1) + ' of up to ' + line.length));
    }
    function result(foe, log) {
      duelKeys = null;
      const again = h('button', { className: 'btn', onclick: () => ask(0, []) }, 'Test again');
      if (!foe) { fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, name + (place.inn ? ' keeps its place in your ' : ' stays out of your ') + n + '.'), h('p', {}, place.inn ? 'None of the best skins outside the list beat it.' : 'It didn\'t beat any of the skins that only just made it.'), h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: done }, 'Done'), again)); return; }
      const up = place.inn ? foe : place.key, down = place.inn ? place.key : foe, U = lookOf(up), D = lookOf(down);
      fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, shortName(up) + ' beat ' + shortName(down) + '. Give it that place in your ' + n + '?'),
        h('div', { className: 'duel' }, [[D, 'Goes out'], [U, 'Comes in']].map(([k, t]) => h('div', { className: 'dc' }, h('div', { className: 'dp', css: 'background:' + tint(k.x) }, fullPic(k)), h('b', {}, k.name), h('small', {}, t)))),
        h('div', { className: 'row2', css: 'margin-top:10px' }, h('button', { className: 'btn main', onclick: () => trade(up, down, log) }, 'Trade places'), h('button', { className: 'btn', onclick: done }, 'Keep it as it was'), again));
    }
    function trade(up, down, log) {
      const before = { duels: clone(data.duels), ranks: clone(data.ranks), loadouts: clone(data.loadouts) }, r = data.ranks[CUT], fresh = new Set(log.map(x => x[0]));
      r.keys = r.keys.map(k => k === down ? up : k); r.rest = r.rest.map(k => k === up ? down : k); r.at = Date.now();
      // You changed your mind about this skin, so its older answers go, and any exact order has to place it again.
      for (const k in data.duels) if (!fresh.has(k) && k.split('~').includes(place.key)) delete data.duels[k];
      for (const t of ['all', 'top']) { const o = data.ranks['Everyday ' + t]; if (o) { o.keys = o.keys.filter(k => k !== place.key); o.rest = o.rest.filter(k => k !== place.key); } }
      save(); render();
      const slot = data.loadouts.findIndex((l, i) => i >= slotFrom() && !isShuffle(i) && slotHas(l, down)), has = slotsWith(up).length > 0;
      const undo = h('button', { className: 'btn', onclick: () => { Object.assign(data, clone(before)); save(); render(); retestModal(look, back); } }, 'Undo');
      const show = (text, ...btns) => fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, text), h('div', { className: 'row2' }, btns, undo));
      if (slot < 0 || has) { show(shortName(up) + ' is in your ' + n + ' now, and ' + shortName(down) + ' is out.', h('button', { className: 'btn main', onclick: done }, 'Done')); return; }
      show(shortName(up) + ' is in your ' + n + ' now. ' + shortName(down) + ' still has slot #' + (slot + 1) + '.', h('button', { className: 'btn main', onclick: () => {
        const l = data.loadouts[slot] = blank(), uid = up.split('|')[0]; setOutfit(l, uid); l.tags = []; if (up !== uid) (l.styles || (l.styles = {})).outfit = up; else if (l.styles) delete l.styles.outfit; const back1 = savedGear(up, l); gearUp(l); save(); render();
        show(shortName(up) + ' is in slot #' + (slot + 1) + (back1 ? ', with the items it had before' : ', with items from its own set') + '. Change loadout ' + (slot + 1) + ' in Fortnite to match.', h('button', { className: 'btn main', onclick: done }, 'Done'));
      } }, 'Put it in slot #' + (slot + 1)), h('button', { className: 'btn', onclick: done }, 'Not now'));
    }
    intro();
  }

  // Is there anything better for this slot? Its skin meets the best ones that have no loadout, and whoever wins stays on.
  const ROUND = 20;
  function challengers(i) {
    const s = i < slotFrom() ? data.seasonal.season : '', free = k => !isOut(k) && !slotsWith(k).length, home = homeLook(data.loadouts[i]).split('|')[0];
    const net = {}; for (const d of duelList(data.duels)) { const w = d.y - 0.5; net[d.a] = (net[d.a] || 0) + w; net[d.b] = (net[d.b] || 0) - w; }
    const good = s ? seasonPicks(s, used => !used.length).map(x => x.k).filter(k => rating(k)) : poolLooks('outfit', '').filter(free).sort((a, b) => rating(b) - rating(a) || (net[b] || 0) - (net[a] || 0));
    const raw = (s ? seasonPicks(s, used => !used.length).map(x => x.k).filter(k => !rating(k)) : ownedOf(['outfit']).sort(byOut).map(x => x.i.toLowerCase()).filter(id => !score(id) && inPool(id, '') && free(id)));
    // Every fifth one is a skin you haven't rated, newest first.
    const out = []; while (good.length || raw.length) { out.push(...good.splice(0, good.length && raw.length ? 4 : ROUND)); out.push(...raw.splice(0, good.length || out.length % 5 === 4 ? 1 : ROUND)); }
    return out.filter(k => k.split('|')[0] !== home || isOwn(k));
  }
  function replaceModal(i, back) {
    const home = homeLook(data.loadouts[i]), name = shortName(home), all = challengers(i), body = h('div', { className: 'rt' }), season = i < slotFrom() ? data.seasonal.season : '', what = season || 'everyday';
    let champ = home, at = 0, goal = Math.min(ROUND, all.length), n = 0, line = []; const log = [], fresh = new Set();
    const done = () => { duelKeys = null; back(); };
    modal('scroll', h('div', {}, h('h3', {}, 'Replace ' + name + '?'), h('button', { className: 'btn', onclick: done }, 'Close')), body);
    function intro() {
      fill(body, h('div', { className: 'vhead' }, lookPic(home), h('div', {}, h('b', {}, name), h('p', {}, 'In slot #' + (i + 1) + (season ? ', for ' + season : '')))),
        all.length ? [h('p', {}, 'It goes up against the best ' + what + ' skins you have without a loadout. Pick the one you\'d rather have in this slot, and the winner stays on. Some you haven\'t rated yet are mixed in.'),
          h('div', { className: 'row2' }, h('button', { className: 'btn main', 'data-go': '1', onclick: ask }, 'Start \u00b7 up to ' + many(goal, 'question', 'questions')))]
          : h('p', {}, 'Every ' + what + ' skin you own already has a loadout, or is one you left out.'));
    }
    // Moves on, without asking again about two challengers you already compared.
    function ask() {
      while (at < goal && champ !== home) { const v = data.duels[pairKey(champ, all[at])]; if (!v || v[0] === 'k') break; const a = v === '0' ? 1 : (v === '1') === (champ < all[at]) ? 1 : 0; if (!a) { line = [all[at], ...line]; champ = all[at]; } at++; }
      if (at >= goal) { result(); return; }
      const foe = all[at], pk = pairKey(champ, foe);
      const pick = y => { log.push({ champ, at, line, pk, old: data.duels[pk], n }); answer(champ, foe, y); fresh.add(pk); save(); n++; if (y === 0) { line = [foe, ...line]; champ = foe; } at++; ask(); };
      duelKeys = pick; if (all[at + 1]) preload(all[at + 1]);
      fill(body, duel('Which would you rather have in slot #' + (i + 1) + '?', champ, foe, pick, log.length > 0 && undo, n > 0 && h('button', { className: 'btn', 'data-stop': '1', onclick: result }, 'Stop here')), h('p', { css: 'text-align:center' }, 'Question ' + (n + 1) + ' of up to ' + (n + goal - at)));
    }
    function undo() {
      const x = log.pop(); if (x.old === undefined) delete data.duels[x.pk]; else data.duels[x.pk] = x.old; if (!log.some(y => y.pk === x.pk)) fresh.delete(x.pk);
      champ = x.champ; at = x.at; line = x.line; n = x.n; save(); ask();
    }
    function result() {
      duelKeys = null; const left = all.length - Math.max(at, goal), more = at < goal ? h('button', { className: 'btn', 'data-round': '1', onclick: ask }, 'Keep going') : left > 0 && h('button', { className: 'btn', 'data-round': '1', onclick: () => { goal = Math.min(all.length, goal + ROUND); ask(); } }, 'Try ' + Math.min(ROUND, left) + ' more'), back1 = log.length > 0 && h('button', { className: 'btn', onclick: undo }, 'Undo last answer');
      if (champ === home) { fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, name + ' keeps slot #' + (i + 1) + '.'), h('p', {}, 'You preferred it to all ' + at + ' you compared it with.'), h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: done }, 'Done'), more, back1)); return; }
      choose(champ, more, back1);
    }
    function choose(up, more, back1) {
      const U = lookOf(up), D = lookOf(home), l = data.loadouts[i], had = !!savedGear(up, l); let clean = true;
      fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, (up === champ ? shortName(up) + ' came out on top. ' : '') + 'Give it slot #' + (i + 1) + '?'),
        h('div', { className: 'duel' }, [[D, 'Goes out'], [U, 'Comes in']].map(([k, t]) => h('div', { className: 'dc' }, h('div', { className: 'dp', css: 'background:' + tint(k.x) }, k.x ? fullPic(k) : ''), h('b', {}, k.name), h('small', {}, t + (rating(k.key) ? ' \u00b7 \u2605' + starText(rating(k.key)) : ''))))),
        h('label', { className: 'ck', css: 'margin:10px 0' }, h('input', { type: 'checkbox', checked: true, onchange: e => { clean = e.target.checked; } }), (had ? 'Give it back the items it had before' : 'Start with items from its own set') + ' (off keeps the items ' + name + ' has)'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', 'data-put': '1', onclick: () => put1(up, clean, had) }, 'Replace ' + name), h('button', { className: 'btn', onclick: done }, 'Keep ' + name), more, back1),
        line.length > 1 && [h('h2', {}, 'You also picked these over it'), h('div', { className: 'pick' }, line.filter(k => k !== up).map(k => skinTile(lookOf(k).x, { key: k, name: shortName(k), onclick: () => { choose(k, more, back1); body.closest('.box').scrollTop = 0; } })))]);
    }
    function put1(up, clean, had) {
      const before = { duels: clone(data.duels), ranks: clone(data.ranks), loadouts: clone(data.loadouts), fresh: clone(data.fresh) }, old = data.loadouts[i], id = up.split('|')[0], r = data.ranks[CUT];
      const a = !season && cutPlace(home), b = a && cutPlace(up);
      if (a && a.inn) { r.keys = b && !b.inn ? r.keys.map(k => k === a.key ? b.key : k) : r.keys.filter(k => k !== a.key); r.rest = [...r.rest.filter(k => !b || k !== b.key), a.key]; r.at = Date.now(); }
      // You changed your mind about this skin, so what you answered about it before today no longer counts.
      for (const k in data.duels) if (!fresh.has(k) && k.split('~').includes(home)) delete data.duels[k];
      if (!season) for (const t of ['all', 'top']) { const o = data.ranks['Everyday ' + t]; if (o) { o.keys = o.keys.filter(k => k !== home); o.rest = o.rest.filter(k => k !== home); } }
      const g = wasOf(old) ? data.gear['^' + home] || gearOf(old, 0) : gearOf(old, 0), l = data.loadouts[i] = blank(); setLook(l, up, season || undefined);
      if (clean) gearUp(l); else { l.items = Object.assign({ outfit: id }, g.items); l.styles = Object.assign({}, l.styles, g.styles); }
      l.tags = season ? [season] : [...lookTags(up)]; if (data.fresh[id]) data.fresh[id] = 0; standing = null; save(); render();
      fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, shortName(up) + ' is in slot #' + (i + 1) + (clean ? had ? ', with the items it had before' : '' : ', with the items ' + name + ' had') + '. Change loadout ' + (i + 1) + ' in Fortnite to match.'), h('p', {}, 'The items ' + name + ' had are saved, so it gets them back if you ever put it in again.'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: done }, 'Done'), h('button', { className: 'btn', 'data-back1': '1', onclick: () => { Object.assign(data, clone(before)); standing = null; save(); render(); result(); } }, 'Undo')));
      body.closest('.box').scrollTop = 0;
    }
    intro();
  }

  // One skin against others until its rating is clear. queue: looks to do in a row.
  function quizModal(queue, opt) {
    const key = queue[0], L = lookOf(key), kind = L.x ? L.x.k : 'outfit', body = h('div', {});
    const leave = () => { duelKeys = null; if (opt.back) opt.back(); else { closeModal(); render(); } };
    const next = () => { if (queue.length > 1) quizModal(queue.slice(1), opt); else leave(); };
    const tags = lookTags(key), group = tags.length ? tags.join(' and ') : 'everyday';
    const pool = [...new Set((tags.length ? tags : ['']).flatMap(t => poolLooks(kind, t)))].filter(k => k.split('|')[0] !== L.id), asked = [], before = {}; let opp = null;
    const against = () => h('div', { className: 'row2', css: 'justify-content:center;margin-top:8px' }, 'Comparing with your ' + group + ' skins.', tags.length < 2 && ['Is this one seasonal?', seasonPick(key, () => quizModal(queue, opt))]);
    modal('scroll', h('div', { className: 'row2' }, h('h3', {}, 'Rate ' + L.name + ' by comparing'), h('button', { className: 'btn', onclick: leave }, 'Stop')), body);
    if (pool.length < QUIZ_POOL) {
      duelKeys = null;
      fill(body, h('p', {}, 'You have ' + (pool.length || 'no') + ' other rated ' + group + (pool.length === 1 ? ' skin' : ' skins') + '. Rate at least ' + QUIZ_POOL + ' with stars first, so there is something to compare with.'), against(),
        queue.length > 1 && h('div', { className: 'row2', css: 'justify-content:center' }, h('button', { className: 'btn', onclick: next }, 'Next skin')));
      return;
    }
    function pick(y) {
      const pk = pairKey(key, opp); before[pk] = data.duels[pk];
      answer(key, opp, y); asked.push({ k: opp, r: rating(opp), y }); save(); step();
    }
    function undo() {
      const a = asked.pop(), pk = pairKey(key, a.k);
      if (before[pk] === undefined) delete data.duels[pk]; else data.duels[pk] = before[pk];
      save(); opp = a.k; show();
    }
    function show() {
      duelKeys = pick;
      fill(body, duel('Which do you like better?', key, opp, pick, asked.length > 0 && undo), h('p', { css: 'text-align:center' }, 'Question ' + (asked.length + 1) + (pool.length < QUIZ_MIN ? ' of ' + pool.length : ', usually 5 to 9')), asked.length ? '' : against());
    }
    function step() {
      opp = quizDone(asked) ? null : nextOpponent(pool.filter(k => !asked.some(a => a.k === k)), asked, rating, Math.random);
      if (opp) show(); else result();
    }
    function result() {
      duelKeys = null;
      let n = belief(asked).points; const old = rating(key);
      const names = y => asked.filter(a => a.y === y).sort((a, b) => y ? b.r - a.r : a.r - b.r).slice(0, 2).map(a => lookOf(a.k).name + ' (\u2605' + starText(a.r) + ')').join(' and ');
      const won = names(1), lost = names(0), stars = h('div', {}), inIt = slotsWith(key).length > 0;
      const drawStars = () => stars.replaceChildren(starInput(n, v => { n = v; drawStars(); }));
      drawStars();
      const keep = () => { data.ratings[key] = n; save(); render(); };
      const add = kind === 'outfit' && !inIt;
      fill(body, h('div', { className: 'rcard' }, h('div', { className: 'rimg', css: 'background:' + tint(L.x) }, fullPic(L)),
        h('div', {}, h('p', { className: 'rname' }, L.name), h('p', { className: 'rsub' }, 'From your answers' + (old ? '. It was \u2605' + starText(old) + ' before' : '')), stars,
          won && h('p', { css: 'margin:0 0 6px' }, 'You put it above ' + won + '.'), lost && h('p', { css: 'margin:0 0 6px' }, 'You put it below ' + lost + '.'),
          h('p', { css: 'margin:0 0 10px' }, (asked.length < QUIZ_MIN ? 'With only ' + asked.length + ' ' + group + ' skins to compare with, this is a rough guess. ' : '') + 'Slide the stars if that looks wrong.'),
          h('div', { className: 'row2' }, add && h('button', { className: 'btn' + (opt.place ? ' main' : ''), onclick: () => { keep(); placeModal(key, next); } }, 'Save and add to my 200'),
            h('button', { className: 'btn' + (add && opt.place ? '' : ' main'), onclick: () => { keep(); next(); } }, 'Save rating' + (queue.length > 1 ? ', next skin' : '')),
            h('button', { className: 'btn', onclick: undo }, 'Undo last answer')))));
    }
    step();
  }

  // Puts a skin in the 200: an empty slot if there is one, or in place of a skin you choose.
  function placeModal(key, after) {
    const L = lookOf(key), id = L.id, tags = lookTags(key), body = h('div', {});
    // A skin for the season now in slots 1 to 15 goes there. Anything else goes in the other slots.
    const now = data.seasonal && tags.includes(data.seasonal.season), spot = i => !isShuffle(i) && (!data.seasonal || (i < SEASONAL) === !!now);
    const alike = k => tags.length ? tags.some(t => inPool(k, t)) : inPool(k, '');
    let fresh = true;
    const finish = () => { duelKeys = null; after(); };
    modal('scroll', h('h3', {}, 'Add ' + L.name + ' to your 200'), body);
    function put1(i) {
      const old = clone(data.loadouts[i]), was = item(homeId(old)), wasOut = isOut(id); let got = false; setOut(id, false);   // you're adding it yourself, so it's no longer left out
      if (fresh || !was) { data.loadouts[i] = blank(); setOutfit(data.loadouts[i], id); got = !!savedGear(key, data.loadouts[i]); gearUp(data.loadouts[i], key); }
      else { data.loadouts[i].name = ''; setOutfit(data.loadouts[i], id); }
      const l = data.loadouts[i]; l.tags = [...tags];
      if (L.st) (l.styles || (l.styles = {})).outfit = key; else if (l.styles) delete l.styles.outfit;
      doneNew(id); save(); sel = i; render(); duelKeys = null;
      fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, L.name + ' is in slot #' + (i + 1) + (was ? ', replacing ' + was.n : '') + (got ? ', with the items it had before' : '') + '. Change loadout ' + (i + 1) + ' in Fortnite to match.'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: finish }, 'Done'), h('button', { className: 'btn', onclick: () => { data.loadouts[i] = old; setOut(id, wasOut); save(); render(); choose(); } }, 'Undo')));
    }
    function confirm(i) {
      duelKeys = null;
      const l = data.loadouts[i], o = lookOf(homeLook(l));
      fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, 'Replace ' + o.name + ' in slot #' + (i + 1) + '?'),
        h('div', { className: 'duel' }, [[o, 'Goes out'], [L, 'Comes in']].map(([k, t]) => h('div', { className: 'dc' }, h('div', { className: 'dp', css: 'background:' + tint(k.x) }, k.x ? fullPic(k) : ''), h('b', {}, k.name), h('small', {}, t + (rating(k.key) ? '  \u00b7  \u2605' + starText(rating(k.key)) : ''))))),
        h('label', { className: 'ck', css: 'margin:10px 0' }, h('input', { type: 'checkbox', checked: fresh, onchange: e => { fresh = e.target.checked; } }), (savedGear(key, l) ? 'Give ' + L.name + ' back the items it had before' : 'Start the slot fresh with items from the new skin\'s set') + ' (off keeps the old back bling, pickaxe and so on)'),
        h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => put1(i) }, 'Replace'), h('button', { className: 'btn', onclick: choose }, 'Pick another')));
    }
    const slotLook = i => homeLook(data.loadouts[i]);   // the regular skin, even while a swap stands in for it
    function knockout(slots) {
      // The skin you'd give up stays in for the next question, so the last one standing is the weakest.
      let weak = slots[0], q1 = slots.slice(1), n = 1; const total = q1.length;
      const ask = () => {
        if (!q1.length) { confirm(weak); return; }
        const other = q1[0];
        const pick = y => { answer(slotLook(weak), slotLook(other), y); save(); if (y === 1) weak = other; q1 = q1.slice(1); n++; ask(); };
        duelKeys = pick;
        fill(body, duel('Which would you rather keep?', slotLook(weak), slotLook(other), pick, null, h('button', { className: 'btn', onclick: choose }, 'Back to the list')), h('p', { css: 'text-align:center' }, 'Question ' + n + ' of ' + total));
      };
      ask();
    }
    function choose() {
      duelKeys = null;
      const slots = data.loadouts.map((l, i) => i).filter(i => spot(i) && item(data.loadouts[i].items.outfit)), e = data.loadouts.findIndex((l, i) => spot(i) && !l.items.outfit);
      const byRating = ls => ls.filter(i => rating(slotLook(i))).sort((a, b) => rating(slotLook(a)) - rating(slotLook(b)) || b - a);
      const same = slots.filter(i => alike(slotLook(i))), group = tags.length ? tags.join(' or ') : 'everyday', mixed = !byRating(same).length;
      const rated = byRating(mixed ? slots : same), low = rated.slice(0, 12), mine = rating(L.key), later = tags.length > 0 && data.seasonal && !now;
      const beaten = !mixed && low.length > 0 && mine > 0 && mine < rating(slotLook(low[0]));
      const seen = new Set(), five = mixed ? [] : low.filter(i => !seen.has(slotLook(i)) && seen.add(slotLook(i))).slice(0, 5);
      fill(body, 
        later && h('p', { css: 'color:#ffd84a' }, 'This is a ' + group + ' skin, and slots 1 to 15 hold ' + setName(data.seasonal) + '. You can leave it out for now and add it when you change season.'),
        e >= 0 ? h('div', { className: 'row2' }, h('button', { className: 'btn' + (later ? '' : ' main'), onclick: () => { fresh = true; put1(e); } }, 'Put it in empty slot #' + (e + 1)), low.length > 0 && 'or replace one of these:')
          : h('p', {}, now ? 'Your ' + data.seasonal.season + ' slots, 1 to 15, are full, so one has to go.' : 'All your slots are full, so one has to go.' + (data.seasonal ? ' Seasonal slots 1 to 15 are left out.' : '')),
        beaten && h('p', { css: 'color:#ffd84a' }, 'You rated it below every rated ' + group + ' skin here, so you may want to leave it out.'),
        low.length > 0 && h('p', {}, (mixed ? 'None of these are rated ' + group + ' skins, so here are the lowest rated ones. Tap' : 'Your lowest rated ' + group + ' skins. Tap the one to replace') + (five.length > 2 ? ', or answer a few questions to decide.' : '.')),
        five.length > 2 && h('div', { className: 'row2', css: 'margin-bottom:10px' }, h('button', { className: 'btn' + (e < 0 && !later ? ' main' : ''), onclick: () => knockout(five) }, 'Help me choose')),
        h('div', { className: 'pick' }, low.map(i => { const k = lookOf(slotLook(i)); return skinTile(k.x, { small: '#' + (i + 1), key: k.key, title: k.name, onclick: () => confirm(i) }); })),
        !mixed && same.length < slots.length && h('p', {}, many(slots.length - same.length, tags.length ? 'skin from another group' : 'seasonal skin', tags.length ? 'skins from other groups' : 'seasonal skins') + ' left off this list.'),
        (mixed ? slots : same).length > rated.length && h('p', {}, many((mixed ? slots : same).length - rated.length, 'unrated skin', 'unrated skins') + ' left off this list.'),
        h('div', { className: 'row2', css: 'margin-top:12px' }, h('button', { className: 'btn' + (later ? ' main' : ''), onclick: finish }, later ? 'Leave it out for now' : 'Leave it out')));
    }
    choose();
  }

  // The big check: many quick pairs, then a list of ratings that don't match your picks.
  function checkModal(total, pool) {
    const body = h('div', {}), hist = []; let looks = poolLooks('outfit', pool), pair = null, last = [], ahead = null;
    total = Math.min(total, poolStats(pool).left);
    const stop = () => { duelKeys = null; resultsModal(pool); };
    // An everyday skin that turns out to be seasonal leaves this check on the spot.
    const retag = pool ? null : () => { looks = poolLooks('outfit', pool); ahead = null; step(); };
    modal('scroll', h('div', { className: 'row2' }, h('h3', {}, poolName(pool, true) + ' check'), h('button', { className: 'btn', onclick: stop }, 'Stop and see results')), body);
    function pick(y) { hist.push({ pair, last }); answer(pair[0], pair[1], y); save(); last = pair; step(); }
    function undo() { const x = hist.pop(); delete data.duels[pairKey(x.pair[0], x.pair[1])]; save(); pair = x.pair; last = x.last; show(); }
    // While you look at one pair, the next one is chosen and its pictures are fetched, so there's no wait between questions.
    function lookAhead() {
      const k = pairKey(pair[0], pair[1]), had = data.duels[k];
      data.duels[k] = had || '0'; ahead = nextPair(looks, poolDuels(pool), rating, pair, Math.random);
      if (!had) delete data.duels[k];
      if (ahead) ahead.forEach(preload);
    }
    function show() {
      duelKeys = pick; setTimeout(() => { if (body.isConnected) lookAhead(); }, 60);
      fill(body, duel('Which do you like better?', pair[0], pair[1], pick, hist.length > 0 && undo, null, retag),
        h('div', { className: 'bar' }, h('i', { css: 'width:' + (100 * hist.length / total) + '%' })), h('p', { css: 'text-align:center' }, 'Question ' + (hist.length + 1) + ' of ' + total + '. Every answer is saved, so you can stop any time.' + (pool ? '' : ' If a skin is seasonal, pick its season to move it to that quiz.')));
    }
    function step() {
      const early = ahead && !(pairKey(ahead[0], ahead[1]) in data.duels) && ahead; ahead = null;
      const p = hist.length >= total ? null : early || nextPair(looks, poolDuels(pool), rating, last, Math.random);
      if (!p) { stop(); return; }
      pair = Math.random() < 0.5 ? p : [p[1], p[0]]; show();
    }
    step();
  }
  function resultsModal(pool) {
    const { looks, done, duels, answers: n, left, need, sug: res } = poolStats(pool), on = new Set(res.list.map(x => x.key));
    const go = h('button', { className: 'btn main', onclick: () => {
      for (const x of res.list) if (on.has(x.key)) data.ratings[x.key] = x.to;
      const k = on.size; save(); render(); resultsModal(pool); status(k + (k === 1 ? ' rating' : ' ratings') + ' changed.');
    } });
    const label2 = () => { go.textContent = 'Change ' + on.size + (on.size === 1 ? ' rating' : ' ratings'); go.disabled = !on.size; };
    label2();
    // Keeping a rating marks the answers against it, so it isn't brought up again.
    const keep = x => { for (const d of duelList(duels)) if ((d.a === x.key || d.b === x.key) && upset(d, rating)) data.duels[d.k] = 'k' + data.duels[d.k]; save(); resultsModal(pool); };
    modal('scroll', h('div', { className: 'row2' }, h('h3', {}, poolName(pool, true) + ' results'), h('button', { className: 'btn', onclick: compareModal }, 'Back'), h('button', { className: 'btn x', 'aria-label': 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
      h('p', {}, n + (n === 1 ? ' answer' : ' answers') + ' so far, covering ' + done + ' of ' + looks.length + ' rated ' + poolName(pool) + ' skins.' + (res.unsure ? ' ' + res.unsure + ' more look a little off, but need more questions to be sure.' : '')),
      res.list.length ? h('p', {}, 'These don\'t match your picks. Untick any you want to leave alone.') : h('p', { css: 'color:#c5f0d3' }, 'No ratings clearly disagree with your picks' + (done < looks.length ? ' so far.' : '.')),
      h('div', { className: 'sugs' }, res.list.map(x => { const L = lookOf(x.key), names = [...new Set(x.why)].map(k => lookOf(k).name + ' (\u2605' + starText(rating(k)) + ')');
        return h('div', { className: 'sug' }, h('input', { type: 'checkbox', checked: true, 'aria-label': 'Change ' + L.name, onchange: e => { if (e.target.checked) on.add(x.key); else on.delete(x.key); label2(); } }),
          h('span', { className: 'thumb' }, L.x && img(L.st && L.st.img ? Object.assign({}, L.x, { img: L.st.img }) : L.x)),
          h('span', { className: 'st' }, h('b', {}, L.name), h('span', { css: 'color:#ffd84a;font-weight:700' }, '\u2605' + starText(x.from) + ' \u2192 \u2605' + starText(x.to)),
            h('small', {}, (x.to < x.from ? 'You picked ' + names.slice(0, 2).join(' and ') + ' over it' : 'You picked it over ' + names.slice(0, 2).join(' and ')) + (names.length > 2 ? ', and ' + (names.length - 2) + ' more' : ''))),
          h('button', { className: 'btn', onclick: () => keep(x) }, 'Keep \u2605' + starText(x.from))); })),
      h('div', { className: 'row2', css: 'margin-top:12px' }, res.list.length > 0 && go, h('button', { className: 'btn' + (res.list.length ? '' : ' main'), disabled: need > 0 || !left, onclick: () => checkModal(50, pool) }, left ? 'Ask ' + Math.min(50, left) + ' more' : 'Every pair asked')));
  }

  // Says which version of a skin competes for a slot, and why.
  function whichText(key) {
    const main = mainFor(key), t = lookTags(key), group = t.length ? t.join(' and ') : 'non-seasonal';
    return main === key ? 'This is the version that competes for a slot, because it\'s your highest rated ' + group + ' one.'
      : isOwn(key) ? 'This one competes for a slot of its own, next to ' + shortName(main) + '.' : 'Only ' + shortName(main) + ' competes for a slot, because it\'s rated higher or the same.';
  }
  const RATE_KINDS = [['outfit', 'Outfits'], ['backpack', 'Back blings'], ['pickaxe', 'Pickaxes'], ['glider', 'Gliders'], ['emote', 'Emotes'], ['wrap', 'Wraps'], ['body', 'Cars']];
  // What a search looks through: name, set, series and style names.
  const findText = x => [x.n, x.s, x.sr, ...stylesOf(x.i.toLowerCase()).map(y => y.n)].join(' ').toLowerCase();
  const shortTags = id => [...new Set([id, ...stylesOf(id).map(y => y.key)].flatMap(ownTags))].map(t => t.slice(0, 3)).join(' ');
  function searchList(list, text) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean), at = x => { const n = x.n.toLowerCase(); return n.startsWith(words[0]) ? 0 : n.includes(words[0]) ? 1 : 2; };
    return list.filter(x => { const t = findText(x); return words.every(w => t.includes(w)); }).sort((a, b) => at(a) - at(b) || a.n.localeCompare(b.n));
  }

  function rateModal(kind, startFind, startShow) {
    let finding = '', deck = null;   // finding: the search text. deck: where you were before searching
    let show = startShow || 'unrated', season = '', list = [], idx = 0, active = null, view = 'card', confirmReset = false, trail = [];   // active: a style key, or null for the default look
    const body = h('div', {}), prog = h('span', { className: 'nums' });
    // Searching looks at everything of this kind, whatever the filters say. Clearing it puts the deck back as it was.
    function search(text) {
      const was = finding; finding = text.trim(); confirmReset = false; active = null;
      if (!finding) { if (was) { if (deck) { ({ list, idx, trail, view } = deck); deck = null; if (show === 'unrated') list = list.filter((x, i) => i < idx || !rating(x.i.toLowerCase())); draw(); } else rebuild(); } return; }
      if (!was) deck = { list, idx, trail, view };
      list = searchList(ownedOf([kind]), finding); idx = 0; trail = []; view = list.length === 1 ? 'card' : 'grid'; draw();
    }
    function openFind(on) { bar.classList.toggle('finding', on); if (on) box.focus(); else { box.value = ''; search(''); } }
    // The Swaps filter: every swap look, by season, best rated first. In card view each skin opens on its swap look.
    const swapsShown = () => swapLooks().filter(v => { const t = lookTags(v.key); return !season || (season === 'none' ? !t.length : t.includes(season)); }).sort((a, b) => rating(b.key) - rating(a.key) || shortName(a.key).localeCompare(shortName(b.key)));
    const swapSkins = () => [...new Set(swapsShown().map(v => item(v.key.split('|')[0])))];
    const firstLook = x => { const v = show === 'swaps' && !finding && x && swapsShown().find(y => y.key.split('|')[0] === x.i.toLowerCase()); return v && v.key.includes('|') ? v.key : null; };
    function rebuild() {
      if (finding) { finding = box.value = ''; deck = null; view = 'card'; bar.classList.remove('finding'); }
      list = sortOutfits(ownedOf([kind]), 'newest').filter(x => {
        const id = x.i.toLowerCase();
        if (show === 'swaps') return false;   // they have their own list, below
        if (!seasonMatch(id, season)) return false;
        if (show === 'all') return true;
        if (show === 'unrated') return !rating(id);
        if (show === 'rated') return score(id) > 0;
        return score(id) >= +show;
      });
      if (show === 'swaps') list = swapSkins();
      else if (show === 'unrated') { const sk = x => data.skipped[x.i.toLowerCase()] || 0; list.sort((a, b) => sk(a) - sk(b)); }   // skipped ones last, the latest skip at the very end
      else if (show !== 'all') list = sortOutfits(list, 'rating');
      idx = 0; active = firstLook(list[0]); trail = []; draw();
    }
    // Moving on from an unrated skin sends it to the back of the deck. Back undoes that, so a slip is easy to fix.
    function go(d) {
      if (finding) return;
      const x = list[idx]; active = null;
      if (d > 0) {
        if (!x) return;
        const id = x.i.toLowerCase(), skip = show === 'unrated' && !rating(id);
        if (skip) { trail.push({ x, was: data.skipped[id] }); data.skipped[id] = Date.now(); list.splice(idx, 1); list.push(x); save(); }
        else { trail.push(null); idx++; }
      } else {
        const t = trail.pop();
        if (t) {
          const id = t.x.i.toLowerCase(); if (t.was) data.skipped[id] = t.was; else delete data.skipped[id];
          list.splice(list.lastIndexOf(t.x), 1); list.splice(idx, 0, t.x); save();
        } else idx = Math.max(0, idx - 1);
      }
      active = firstLook(list[idx]); draw();
    }
    function rate(n) {
      const x = list[idx]; if (!x) return;
      if (active) { data.ratings[active] = n; save(); draw(); return; }   // a style: stay on this skin
      data.ratings[x.i.toLowerCase()] = n; delete data.skipped[x.i.toLowerCase()]; save(); if (finding) draw(); else go(1);
    }
    function noStyle() {
      if (!active) return;
      data.noStyle[active] = true; delete data.ratings[active]; delete data.extra[active];
      data.loadouts.forEach(l => { if (l.styles) for (const k in l.styles) if (l.styles[k] === active) delete l.styles[k]; });
      active = null; save(); draw();
    }
    function resetAll() {
      data.ratings = {}; data.duels = {}; data.ranks = {}; data.skipped = {}; save(); confirmReset = false; view = 'card'; show = 'unrated';
      const sel2 = modalMount.querySelector('select[aria-label=Show]'); if (sel2) sel2.value = 'unrated';
      rebuild(); status('All ratings were reset. Season tags and hidden styles were kept.');
    }
    function drawGrid() {
      if (finding) {
        const grid = h('div', { className: 'pick' });
        fill(body, h('p', { css: 'margin:0 0 9px' }, list.length ? list.length + ' found. Pick one to rate or tag it.' : 'Nothing you own matches \u201c' + finding + '\u201d.'), grid);
        fillGrid(grid, list, x => skinTile(x, { small: shortTags(x.i.toLowerCase()), onclick: () => { view = 'card'; idx = list.indexOf(x); active = null; box.blur(); draw(); modalMount.querySelector('.box').scrollTop = 0; } }));
        return;
      }
      if (show === 'swaps') {
        const all = swapsShown(), groups = new Map(), cards = [], grid = h('div', { className: 'pick' }); list = swapSkins();
        const order = v => { const t = lookTags(v.key); return t.length ? Math.min(...t.map(x => SEASONS.indexOf(x))) * 10 + t.length : 99; };
        for (const v of all.slice().sort((a, b) => order(a) - order(b))) { const t = SEASONS.filter(x => lookTags(v.key).includes(x)), n = t.join(', ') || 'Needs a season'; if (!groups.has(n)) groups.set(n, []); groups.get(n).push(v); }
        for (const [n, vs] of groups) cards.push({ head: n + '  \u00b7  ' + vs.length }, ...vs);
        fill(body, all.length ? grid : h('p', { className: 'none' }, season ? 'No swaps here. Try another season.' : 'No swaps yet. Open a skin and tap Make it a swap.'));
        fillGrid(grid, cards, v => v.head ? h('div', { className: 'ghead' }, v.head) : skinTile(lookOf(v.key).x, { key: v.key, name: shortName(v.key), sub: 'Replaces ' + regName(v.regular), onclick: () => { const x = lookOf(v.key).x; view = 'card'; idx = list.indexOf(x); trail = []; active = v.key.includes('|') ? v.key : null; draw(); modalMount.querySelector('.box').scrollTop = 0; } }));
        return;
      }
      const pts = new Map(list.map(x => [x, Math.round(score(x.i.toLowerCase()))])), flatList = [];
      for (let n = 10; n >= 0; n--) { const g = list.filter(x => pts.get(x) === n); if (g.length) flatList.push({ head: (n ? '\u2605 ' + starText(n) : 'Not rated') + '  \u00b7  ' + g.length }, ...g); }
      const grid = h('div', { className: 'pick' });
      fill(body, flatList.length ? grid : h('p', { className: 'none' }, 'Nothing here. Try another filter.'));
      fillGrid(grid, flatList, x => x.head ? h('div', { className: 'ghead' }, x.head) : skinTile(x, { onclick: () => { view = 'card'; idx = list.indexOf(x); trail = []; active = null; draw(); } }));
    }
    function draw() {
      const all = ownedOf([kind]), done = all.filter(x => rating(x.i.toLowerCase())).length, total = Object.keys(data.ratings).length;
      prog.replaceChildren(h('b', {}, done + ' / ' + all.length), ' rated');
      viewBtn.textContent = view === 'grid' ? 'Card view' : 'Grid view';
      resetBtn.disabled = !total; viewBtn.style.display = finding ? 'none' : '';
      if (confirmReset) {
        body.replaceChildren(h('div', { className: 'note bad', css: 'margin:10px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap' },
          'Reset all ' + total + ' ratings? This clears every skin and style rating and your comparison answers. Your season tags, hidden styles and loadouts stay as they are.',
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
      const pic = keepPic('rate', lookOf(target));
      if (list[idx + 1]) keepPic('rate', lookOf(list[idx + 1].i.toLowerCase()));   // fetch the next picture early
      const styleTile = (key, name, imgSrc) => h('button', { className: 'stile', 'aria-pressed': String((active || null) === key), title: 'Rate the ' + name + ' look',
        onclick: () => { active = key; draw(); } },
        h('span', { className: 'sp' }, imgSrc ? h('img', { src: imgSrc, alt: '', loading: 'lazy' }) : ''), h('span', { className: 'sn' }, name), h('span', { className: 'sr' }, (rating(key || id) ? '\u2605' + starText(rating(key || id)) : 'not rated') + (ownTags(key || id).length ? ' \u00b7 ' + ownTags(key || id).map(t => t.slice(0, 3)).join(' ') : '') + (kind === 'outfit' && data.extra[key || id] ? ' \u00b7 own slot' : '')));
      body.replaceChildren(h('div', { className: 'rcard' },
        h('button', { className: 'rimg', 'aria-label': 'See ' + x.n + ' larger', css: 'background:' + tint(x), onclick: () => viewer(pic.src, st ? x.n + ' (' + st.n + ')' : x.n) }, x.img ? pic : x.n),
        h('div', {},
          h('p', { className: 'rname' }, x.n),
          h('p', { className: 'rsub' }, [x.r.charAt(0).toUpperCase() + x.r.slice(1), x.s ? x.s + ' set' : '', x.sr].filter(Boolean).join(' \u00b7 ') + (finding ? '' : ' \u00b7 ' + (show === 'unrated' ? list.slice(idx).filter(y => !rating(y.i.toLowerCase())).length + ' left' + (data.skipped[id] ? ' \u00b7 skipped before' : '') : (idx + 1) + ' of ' + list.length))),
          styles.length > 0 && h('p', { className: 'rsub' + (st ? ' hot' : '') }, st ? 'Rating the ' + st.n + ' style' : 'Rating the skin'),
          starInput(cur, n => rate(n), h('button', { className: 'btn', onclick: () => quizModal([target], { back: aside() }) }, 'Not sure? Compare it')),
          h('h2', {}, st ? 'Seasons for the ' + st.n + ' style' : 'Seasons for this skin'),
          inherited.length > 0 && h('p', { css: 'margin:0 0 4px;color:#8a909c;font-size:12.5px' }, 'Untagged, so it counts as ' + inherited.join(', ') + ' like the skin. Tag it to give it its own seasons.'),
          h('div', { className: 'chips one' }, SEASONS.map(t => seasonChip(() => data.seasons[target] || (data.seasons[target] = []), t, () => { save(); draw(); }))),
          seasons.length === SEASONS.length && h('p', { className: 'rsub', 'data-all5': '1' }, 'All five seasons counts as everyday.'),
          styles.length > 0 && [h('h2', {}, 'Styles (optional)'),
            h('div', { className: 'stiles' }, styleTile(null, 'Default', x.img), ...styles.map(y => styleTile(y.key, y.n, y.img)))],
          kind === 'outfit' && styles.length > 0 && cur > 0 && h('p', { className: 'rsub', 'data-which': '1' }, whichText(target)),
          (st || cur > 0 || kind === 'outfit') && h('div', { className: 'row2 extra' }, kind === 'outfit' && h('button', { className: 'btn', 'data-swap': '1', onclick: () => swapModal(target, aside()) }, swapText(target)), kind === 'outfit' && cutPlace(target) && !isOut(id) && !lookTags(target).length && h('button', { className: 'btn', 'data-retest': '1', onclick: () => retestModal(target, aside()) }, (cutPlace(target).inn ? 'In' : 'Not in') + ' your ' + data.ranks[CUT].keys.length + ' \u00b7 retest'), kind === 'outfit' && h('button', { className: 'btn', 'data-out': '1', 'aria-pressed': String(isOut(id)), onclick: () => { setOut(id, !isOut(id)); save(); draw(); } }, isOut(id) ? 'Left out of my slots \u00b7 bring back' : 'Leave out of my slots'), kind === 'outfit' && styles.length > 0 && (data.extra[target] || cur > 0 && mainFor(target) !== target) && h('button', { className: 'btn', 'data-own': '1', 'aria-pressed': String(!!data.extra[target]), onclick: () => { if (data.extra[target]) delete data.extra[target]; else data.extra[target] = 1; save(); draw(); } }, data.extra[target] ? 'Gets its own slot \u00b7 undo' : 'Give it its own slot too'), st && h('button', { className: 'btn', onclick: noStyle }, 'I don\'t have this style'),
            cur > 0 && h('button', { className: 'btn', onclick: () => { delete data.ratings[target]; save(); draw(); } }, 'Clear rating')),
          h('div', { className: 'row2 step' },
            !finding && [h('button', { className: 'btn', disabled: idx === 0 && !trail.length, onclick: () => go(-1) }, '\u2190 Back'),
              h('button', { className: 'btn', onclick: () => go(1) }, active ? 'Next skin \u2192' : 'Skip \u2192')],
            finding && list.length > 1 && h('button', { className: 'btn', onclick: () => { view = 'grid'; active = null; draw(); } }, '\u2190 All ' + list.length + ' results'),
            finding && h('button', { className: 'btn', onclick: () => openFind(true) }, 'Search again')),
          h('p', { className: 'keys' }, 'Slide across the stars; each half star counts. Keys: 1 to 9 and 0 set half stars, left and right change skins, W, C, P, S, F toggle seasons, and / searches.'))));
    }
    // Another screen opens on top; the function this returns brings this one back just as it was.
    function aside() {
      const keep = [...modalMount.childNodes], here = modalRedraw, at = modalMount.querySelector('.box').scrollTop;
      return () => { modalMount.replaceChildren(...keep); document.addEventListener('keydown', onKey, true); modalRedraw = here; draw(); modalMount.querySelector('.box').scrollTop = at; };
    }
    const onKey = ev => {
      if (!modalMount.contains(body)) { document.removeEventListener('keydown', onKey, true); return; }
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
      const tgt = ev.composedPath()[0] || ev.target;
      if (/^(SELECT|TEXTAREA)$/.test(tgt.tagName) || (tgt.tagName === 'INPUT' && !/^(checkbox|radio|button)$/.test(tgt.type))) return;
      const k = ev.key.toLowerCase(), x = list[idx];
      if (k === '/') { openFind(true); ev.preventDefault(); return; }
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
    const box = h('input', { type: 'search', className: 'find', placeholder: 'Search by name, set or style', 'aria-label': 'Search to rate', enterKeyHint: 'search', onfocus: () => box.select(), oninput: () => search(box.value),
      onkeydown: e => { if (e.key === 'Enter') box.blur(); } });
    const bar = h('div', { className: 'filters' },
        h('select', { 'aria-label': 'What to rate', onchange: ev => { kind = ev.target.value; if (show === 'swaps' && kind !== 'outfit') { show = 'rated'; bar.querySelector('select[aria-label=Show]').value = show; } const t = finding; rebuild(); if (t) { box.value = t; search(t); } } }, RATE_KINDS.map(([v, t]) => h('option', { value: v, selected: v === kind }, t))),
        h('select', { 'aria-label': 'Show', onchange: ev => { show = ev.target.value; if (show === 'swaps') { view = 'grid'; kind = 'outfit'; bar.querySelector('select').value = kind; } rebuild(); } },
          [['unrated', 'Not rated yet'], ['rated', 'Rated'], ['all', 'All'], ['8', '4 stars and up'], ['5', '2.5 stars and up'], ['swaps', 'Swaps']].map(([v, t]) => h('option', { value: v, selected: v === show }, t))),
        seasonSelect(season, v => { season = v; rebuild(); }),
        box, h('button', { className: 'btn x findbtn', 'aria-label': 'Search', onclick: () => openFind(!bar.classList.contains('finding')) }, icon('find'), icon('close')));
    modal('scroll ratebox', h('div', {}, h('h3', {}, 'Rate skins'), prog, viewBtn, h('button', { className: 'btn main', onclick: () => { closeModal(); render(); } }, 'Done')),
      bar,
      body,
      h('div', { className: 'row2 foot' },
        h('label', { className: 'ck', title: 'Show a style row on skins that have styles' }, h('input', { type: 'checkbox', checked: useStyles(), onchange: ev => { setUseStyles(ev.target.checked); active = null; draw(); } }), 'Styles'),
        resetBtn));
    if (show === 'swaps') view = 'grid';
    rebuild();
    if (startFind) { bar.classList.add('finding'); box.value = startFind; search(startFind); }
  }

  function reorderModal() {
    modal('small', h('h3', {}, data.seasonal ? 'Reorder slots 16 to 200 by rating?' : 'Reorder all 200 slots by rating?'),
      h('p', {}, 'Loadouts move so your highest rated outfits get the lowest slot numbers, with empty slots at the end. Nothing inside a loadout changes. Your slot numbers in Fortnite will no longer match until you redo them there, so download a backup first if you want a way back.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn main', onclick: () => {
        const from = data.seasonal ? SEASONAL : 0;
        const at = data.loadouts.map((l, i) => i).filter(i => i >= from && !isShuffle(i)), order = at.map(i => ({ l: data.loadouts[i], i })).sort((a, b) => outfitScore(b.l) - outfitScore(a.l) || a.i - b.i);
        at.forEach((i, n) => { data.loadouts[i] = order[n].l; }); save(); sel = 0; listOrder = 'slot'; closeModal(); status('Slots reordered by rating.'); render();
      } }, 'Reorder'), h('button', { className: 'btn', onclick: closeModal }, 'Cancel')));
  }

  // ---------- New cosmetics, one at a time ----------
  // Everything new, until you've used it somewhere or skipped it.
  function newModal() {
    const u = usage(), list = newIds().map(item).sort(newOrder), ids = list.map(x => x.i.toLowerCase());
    const clearAll = () => { for (const id of ids) data.fresh[id] = 0; save(); closeModal(); render(); status(many(ids.length, 'cosmetic', 'cosmetics') + ' cleared.', false, ['Undo', () => { for (const id of ids) data.fresh[id] = 1; save(); }]); };
    modal('', h('h3', {}, 'New cosmetics'),
      h('p', {}, !list.length ? 'Nothing new right now.' : 'Go through them one by one to see which loadouts each could go in. An item stays on this list until you use it somewhere or skip it.'),
      list.length > 0 && h('div', { className: 'row2' }, h('button', { className: 'btn main', 'data-walk': '1', onclick: () => tryModal(ids) }, 'Go through ' + (ids.length === 1 ? 'it' : 'all ' + ids.length)),
        list.some(x => x.k === 'outfit') && h('button', { className: 'btn', onclick: () => quizModal(list.filter(x => x.k === 'outfit').map(x => x.i.toLowerCase()), { place: true, back: newModal }) }, 'Rate new skins by comparing'),
        h('button', { className: 'btn', 'data-clearnew': '1', onclick: clearAll }, 'Clear all')),
      h('div', { className: 'pick' }, list.map(x => { const id = x.i.toLowerCase(), used = u[id] || []; return skinTile(x, { small: kindName(x), badge: used.length > 0 && 'in ' + used.length, onclick: () => tryModal([id, ...ids.filter(y => y !== id)]) }); })));
  }
  const KIND_ORDER = ['outfit', 'backpack', 'pickaxe', 'glider', 'shoe', 'contrail', 'aura', 'sidekick', 'emote', 'wrap', 'body', 'decal', 'wheel', 'trail', 'boost', 'bass', 'guitar', 'drum', 'keytar', 'mic', 'banner'];
  const newOrder = (a, b) => KIND_ORDER.indexOf(a.k) - KIND_ORDER.indexOf(b.k) || a.n.localeCompare(b.n);
  const kindName = x => (SECTIONS.flatMap(([, ls]) => ls).find(([, , kinds]) => kinds.includes(x.k)) || [, x.k])[1].replace(/ 1$/, '');
  const EMOTES = [1, 2, 3, 4, 5, 6, 7, 8].map(n => 'emote' + n), WRAPS = [1, 2, 3, 4, 5, 6, 7].map(n => 'wrap' + n);

  // The sets of items a cosmetic could go in. i is the loadout. Without a season: everything in use right now, as it's worn.
  // With one: slots 1 to 15 and the swaps and looks for that season. g is set when that version isn't worn right now, so its
  // items wait in data.gear: '~look' for a swap, '@winter>id' for a skin whose look changes by season, and just the look for
  // a skin that would go in slots 1 to 15 (up). a is the saved set it's in, like 'Christmas 2026'.
  const setFor = s => savedSets().find(k => data.archive[k].season === s);
  function tryTargets(season) {
    const out = [], seen = new Set(), now = seasonOn(), set = season && season !== now && setFor(season);
    if (season && season !== now && slotFrom()) {
      if (set) (data.archive[set].loadouts || []).forEach((l, i) => { if (l && l.items && l.items.outfit && item(l.items.outfit)) out.push({ i, a: set, look: wears(l), note: setName(set) }); });
      else seasonPicks(season, used => !used.some(i => i >= SEASONAL)).slice(0, SEASONAL).forEach(({ k }, i) => { const at = data.loadouts.findIndex(l => l.items.outfit && homeLook(l) === k); out.push(at >= 0 ? { i: at, look: wears(data.loadouts[at]), note: 'in use now' } : { i, g: k, up: season, look: k, note: 'likely for ' + season }); });
    }
    data.loadouts.forEach((l, i) => {
      if (!l.items.outfit || isShuffle(i)) return;
      const w = wasOf(l), on = fitOn(l, i), reg = homeLook(l), id = homeId(l);
      if (!season) { out.push({ i, look: wears(l), note: i < slotFrom() ? now : w ? w.season + ' swap' : on ? on + ' look' : '' }); return; }
      if (i < slotFrom()) { if (season === now) out.push({ i, look: wears(l), note: now }); return; }
      if (w && season === now) { seen.add(wears(l)); out.push({ i, look: wears(l), note: w.season + ' swap, in now' }); }
      if (on) { const to = fitTarget(id, season); if (to === on) { if (!w) out.push({ i, look: reg, note: on + ' look, on now' }); } else if (data.gear[fitKey(to, id)]) out.push({ i, g: fitKey(to, id), look: reg, note: to + ' look' }); }
      if (!sharedHome(l, reg) && madeIt(reg)) for (const v of swapsOn(reg)) if (v.seasons.includes(season) && !seen.has(v.key)) { seen.add(v.key); out.push(v.key === wears(l) ? { i, look: v.key, note: 'swap, in now' } : { i, g: '~' + v.key, look: v.key, note: lookTags(v.key).join(', ') + ' swap' }); }
    });
    return out;
  }
  // What such a set holds now, in the shape of a loadout.
  function tryRead(t) {
    if (t.a) return data.archive[t.a].loadouts[t.i];
    if (t.up) { const c = blank(), g = data.gear[t.g]; setLook(c, t.look, t.up); if (g) { c.items = Object.assign({ outfit: c.items.outfit }, g.items); c.styles = Object.assign({}, c.styles, g.styles); } else gearUp(c); return c; }   // what it would start with
    const l = data.loadouts[t.i]; if (!t.g) return l;
    const g = data.gear[t.g] || nextGear(l, { to: t.look, look: homeLook(l) }) || data.gear['^' + homeLook(l)] || gearOf(l, 0);
    return { name: g.name || '', tags: [], items: Object.assign({ outfit: t.look.split('|')[0] }, g.items), styles: Object.assign({}, g.styles) };
  }
  const tryStill = t => { if (t.a) { const x = data.archive[t.a] && data.archive[t.a].loadouts[t.i]; return !!x && !!x.items && wears(x) === t.look; } if (t.up) return !data.loadouts.some(x => homeLook(x) === t.look); const l = data.loadouts[t.i]; return !!l.items.outfit && (t.g ? t.g[0] === '@' ? homeLook(l) === t.look && !!data.gear[t.g] : (t.g[0] === '^' ? homeLook(l) === t.look && wears(l) !== t.look : wears(l) !== t.look) : wears(l) === t.look); };
  // Changes one of them. Returns a way back that only touches what this changed.
  function tryWrite(t, slots, id, style) {
    const was = clone(tryRead(t)), had = t.g && data.gear[t.g] ? clone(data.gear[t.g]) : null, l = t.a ? tryRead(t) : t.g ? clone(was) : data.loadouts[t.i];
    for (const k of slots) { assignItem(l, k, id); if (style !== undefined) setStyle(l, k, style); }
    const off = slots.map(k => dropDecal(l, k)).filter(Boolean)[0] || '';
    const diff = Object.keys(SLOT).filter(k => was.items[k] !== l.items[k] || ((was.styles || {})[k] || '') !== ((l.styles || {})[k] || ''));
    if (t.g) { data.gear[t.g] = gearOf(l, Date.now()); gearSeen = null; } else if (t.a) gearSeen = null; else for (const k of diff) if (l.items[k] === id) markTodo(l, k, id);
    save();
    const undo = () => {
      if (t.a) { if (tryStill(t)) { data.archive[t.a].loadouts[t.i] = was; gearSeen = null; save(); } return; }
      if (t.g) { if (had) data.gear[t.g] = had; else delete data.gear[t.g]; gearSeen = null; save(); return; }
      const c = data.loadouts[t.i], old = was.todo || {};
      for (const k of diff) {
        if (c.items[k] && c.items[k] !== id) continue;   // changed again since
        if (was.items[k]) c.items[k] = was.items[k]; else delete c.items[k];
        const s = (was.styles || {})[k]; if (s) (c.styles || (c.styles = {}))[k] = s; else if (c.styles) delete c.styles[k];
        if (old[k]) markTodo(c, k, old[k]); else clearTodo(c, k);
      }
      save();
    };
    return { undo, off };
  }

  // The walk itself: one new item at the top, and every loadout it could go in below it.
  let trySeason = false, tryWhich = '';   // false for what's in use now, or the season you picked. Kept while the page is open
  // Any item you own can go through the same screen. What you were looking at is kept while the page is open.
  const TRY_KINDS = { backpack: 'Back blings', pickaxe: 'Pickaxes', glider: 'Gliders', shoe: 'Kicks', contrail: 'Contrails', aura: 'Auras', sidekick: 'Sidekicks', emote: 'Emotes', wrap: 'Wraps', body: 'Cars', decal: 'Decals', wheel: 'Wheels', trail: 'Trails', boost: 'Boosts', bass: 'Basses', guitar: 'Guitars', drum: 'Drums', keytar: 'Keytars', mic: 'Microphones', banner: 'Banner icons' };
  const tryView = { k: 'all', q: '', sort: 'got', only: false, top: 0 };
  // When you got it, if the organizer saw it arrive. For everything you had before that, when it came out.
  const gotAt = x => { const id = x.i.toLowerCase(), t = data.got[id] || data.fresh[id] !== undefined && data.mt['u:' + id]; return t ? new Date(+t).toISOString() : String(x.a || ''); };
  const byOut = (a, b) => String(b.a || '').localeCompare(String(a.a || '')) || (b.b || 0) - (a.b || 0);
  function tryPick() {
    const v = tryView, u = usage(), kinds = Object.keys(TRY_KINDS).filter(k => ownedOf([k]).length); if (v.k !== 'all' && !kinds.includes(v.k)) v.k = 'all';
    const uses = x => new Set(u[x.i.toLowerCase()] || []).size, grid = h('div', { className: 'pick' }), info = h('p', {}), chips = h('div', { className: 'chips kinds', role: 'group', 'aria-label': 'What kind' });
    const draw = () => {
      fill(chips, ['all', ...kinds].map(k => h('button', { className: 'chip', 'data-kind': k, 'aria-pressed': String(v.k === k), css: v.k === k ? 'background:#ffd84a' : '', onclick: () => { v.k = k; draw(); box().scrollTop = 0; } }, TRY_KINDS[k] || 'All')));
      const q = v.q.trim().toLowerCase(), every = ownedOf(kinds).filter(x => (!q || (x.n + ' ' + x.s).toLowerCase().includes(q)) && (!v.only || !uses(x))), list = v.k === 'all' ? every : every.filter(x => x.k === v.k);
      const at = new Map(v.sort === 'got' ? list.map(x => [x, gotAt(x)]) : []); list.sort((a, b) => (v.sort === 'got' ? at.get(b).localeCompare(at.get(a)) || byOut(a, b) : v.sort === 'new' ? byOut(a, b) : v.sort === 'least' ? uses(a) - uses(b) || byOut(a, b) : 0) || a.n.localeCompare(b.n));
      const ids = list.map(x => x.i.toLowerCase());
      fill(info, list.length ? 'Tap one to see which loadouts it suits better than what they have.' : 'Nothing here' + (q ? ' matches "' + v.q.trim() + '". ' : '. '), !list.length && every.length > 0 && h('button', { className: 'lnk', 'data-every': '1', onclick: () => { v.k = 'all'; draw(); } }, 'Show ' + many(every.length, 'match', 'matches') + ' in other categories'));
      fillGrid(grid, list, x => { const id = x.i.toLowerCase(), n = uses(x); return skinTile(x, { small: [v.k === 'all' && kindName(x), n ? 'in ' + n : v.k !== 'all' && 'not used'].filter(Boolean).join(' - '), isNew: !!data.fresh[id], onclick: () => { v.top = box().scrollTop; tryModal(ids.slice(ids.indexOf(id)), { back: tryPick, browse: true }); } }); });
    };
    const box = () => grid.closest('.box') || { scrollTop: 0 }, top = v.top; v.top = 0;
    modal('', h('div', {}, h('h3', {}, 'Try an item on your loadouts'), h('button', { className: 'btn x', 'aria-label': 'Close', title: 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
      chips, h('div', { className: 'row2' }, h('input', { type: 'search', className: 'find', placeholder: 'Search by name or set', 'aria-label': 'Search items', value: v.q, oninput: e => { v.q = e.target.value; draw(); } }),
        h('select', { 'aria-label': 'Order', onchange: e => { v.sort = e.target.value; draw(); } }, [['got', 'Latest acquired'], ['new', 'Release date'], ['least', 'Least used'], ['name', 'A to Z']].map(([k, t]) => h('option', { value: k, selected: v.sort === k }, t))),
        h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: v.only, onchange: e => { v.only = e.target.checked; draw(); } }), 'Not used yet')), info, grid);
    draw(); const on = chips.querySelector('[aria-pressed=true]'); if (on) chips.scrollLeft = on.offsetLeft - chips.offsetLeft - 20;
    if (top) { const b = box(), z = lazy.find(y => y.grid === grid); while (z && b.scrollHeight < top + b.clientHeight && z.more()); b.scrollTop = top; }
  }
  // o is set when this isn't the walk through new cosmetics: { back, browse }. Nothing is skipped or cleared then.
  function tryModal(queue, o) {
    let left = queue.filter(id => item(id)), later = [], count = 0; const total = left.length, placed = new Set();
    next();
    function next() { if (left.length) one(left[0]); else if (o) o.back(); else end(); }
    function end() {
      const marks = data.loadouts.filter(hasTodo).length;
      modal('small', h('h3', {}, later.length ? 'That\'s the end for now' : 'That\'s all of them'),
        h('p', {}, placed.size ? many(placed.size, 'loadout has', 'loadouts have') + ' something new.' : 'Nothing was added this time.'),
        marks > 0 && h('p', {}, many(marks, 'loadout has', 'loadouts have') + ' a ! on it, for things you still need to add in Fortnite.'),
        h('div', { className: 'row2' }, later.length > 0 && h('button', { className: 'btn main', 'data-again': '1', onclick: () => tryModal(later) }, 'Go through the ' + later.length + ' you left for later'),
          marks > 0 && h('button', { className: 'btn' + (later.length ? '' : ' main'), 'data-marks': '1', onclick: () => { closeModal(); showOnly('todo'); } }, 'Show loadouts with a !'),
          h('button', { className: 'btn', onclick: () => { closeModal(); render(); } }, 'Done')));
    }
    function one(id) {
      const x = item(id), kind = x.k, emote = kind === 'emote', wrap = kind === 'wrap', suv = kind === 'body' ? inSuv(id) : false, cars = kind === 'decal' ? carsOf(id) : NONE;
      const done = new Map(), body = h('div', { className: 'wbody' }), detail = h('div', { className: 'wbody' }), msg = h('p', { css: 'margin:0' }), skip = h('button', { className: 'btn', 'data-next': '1', onclick: forward });
      let style, order = null, cells = new Map(), at = 0, busyColors = false; const wasNew = !!data.fresh[id];
      const step = total - left.length + 1;
      function forward() {
        left.shift(); const kept = done.size > 0 || isUsed();
        if (!o && data.fresh[id]) { data.fresh[id] = 0; save(); if (!kept) status(x.n + ' skipped.', false, ['Undo', () => { data.fresh[id] = 1; save(); if (modalMount.querySelector('.walk')) { left.unshift(id); one(id); } }]); }
        render(); next();
      }
      const isUsed = () => data.loadouts.some(l => Object.values(l.items).includes(id));
      const say = () => { const n = done.size; if (o) { skip.textContent = 'Next item'; return; } skip.textContent = n || isUsed() ? 'Next' : 'Skip'; skip.className = 'btn' + (n || isUsed() ? ' main' : ''); };
      const slotsIn = l => emote ? EMOTES : wrap ? WRAPS : kind === 'body' ? [suv ? 'suvbody' : 'body'] : kind === 'decal' ? [['body', 'decal'], ['suvbody', 'suvdecal']].filter(([b]) => l.items[b] && cars.includes(l.items[b])).map(y => y[1]) : [Object.keys(SLOT).find(k => SLOT[k].kinds.includes(kind))];
      const seenIn = l => slotsIn(l).some(k => l.items[k] === id);
      const key = t => (t.a || t.g || '') + ':' + t.i;
      const picked = () => style === undefined ? bestStyle(id) || '' : style, styleIn = l => (l.styles || {})[slotsIn(l)[0]] || '', styleName = k => { const s = k && styleById(id, k); return s ? s.n : 'Default'; }, looksLike = k => { const s = k && styleById(id, k); return s && s.img ? Object.assign({}, x, { img: s.img }) : x; };
      // The loadout has this item, but in another style than the one picked above.
      const otherStyle = l => style !== undefined && slotsIn(l).length === 1 && seenIn(l) && styleIn(l) !== style;
      const apply = (t, slots) => {
        if (!tryStill(t)) { status('That loadout changed, so the list was refreshed.'); order = null; list(); return false; }
        const before = done.get(key(t)), r = tryWrite(t, slots, id, style); done.set(key(t), before ? { undo: () => { r.undo(); before.undo(); } } : r); placed.add(key(t)); doneNew(id); say();
        status('Added to ' + (t.up || t.a ? shortName(t.look) : '#' + (t.i + 1)) + (t.a ? ', in your saved ' + setName(t.a) + ' set' : t.up ? ', for ' + t.up : t.g ? t.g[0] === '@' ? ', for its ' + t.note : ', for when ' + shortName(t.look) + ' is in' : '') + '.' + (r.off ? ' The ' + r.off + ' decal is for another car, so it was taken off.' : ''), false, ['Undo', () => { back1(t); }]);
        return true;
      };
      const back1 = t => {
        const r = done.get(key(t)); if (!r) return; r.undo(); done.delete(key(t)); placed.delete(key(t)); if (wasNew && !done.size && (o || !isUsed())) { data.fresh[id] = 1; save(); }
        const c = cells.get(key(t)); if (c && c.el.isConnected) { const e = cell(t, c.why); c.el.replaceWith(e); } say(); render();
      };
      // One skin in the grid, with what it has now in the corner.
      function cell(t, why) {
        const l = tryRead(t), L = lookOf(t.look), slots = slotsIn(l), on = seenIn(l), mine = done.has(key(t)), cur = slots.length === 1 ? item(l.items[slots[0]]) : null, st = cur && l.styles && l.styles[slots[0]] ? styleById(l.items[slots[0]], l.styles[slots[0]]) : null;
        const minis = slots.length > 1 ? (wrap ? [...new Set(slots.map(k => l.items[k]).filter(Boolean))] : slots.map(k => l.items[k] || '')) : null, full = minis ? minis.filter(Boolean).length : 0;
        const tileEl = skinTile(L.x, { key: t.look, small: (t.up ? '' : '#' + (t.i + 1) + (t.note ? ' \u00b7 ' : '')) + (t.note || ''), name: shortName(t.look), rate: false, cls: on ? 'match' : '', title: shortName(t.look) + ' in #' + (t.i + 1), onclick: () => open(t, why) });
        tileEl.firstChild.append(slots.length === 1 ? h('span', { className: 'now' + (cur ? '' : ' no'), css: cur ? 'background:' + tint(cur) : '' }, cur ? img(st && st.img ? Object.assign({}, cur, { img: st.img }) : cur) : 'Empty') : '');
        const tl = tileEl.lastChild;
        if (minis) tl.append(h('span', { className: 'minis' + (wrap ? ' w' : '') }, full ? minis.map(m => h('i', {}, m && item(m) ? img(item(m)) : '')) : h('em', {}, wrap ? 'No wraps yet' : 'No emotes yet')));
        else tl.append(h('span', { className: 'sb' }, on ? (mine ? 'Has it now' : otherStyle(l) ? 'Has it in ' + styleName(styleIn(l)) : 'Already has it') : cur ? 'Has ' + cur.n + (st ? ' (' + st.n + ')' : '') : 'Has none'));
        if (why && !on) tl.append(h('span', { className: 'sb why' }, why));
        const quick = on ? mine ? h('button', { className: 'btn use on', 'data-unuse': '1', onclick: () => back1(t) }, 'Undo') : otherStyle(l) ? h('button', { className: 'btn use', 'data-restyle': '1', onclick: () => { if (apply(t, slots)) { const c = cells.get(key(t)); c.el.replaceWith(cell(t, why)); render(); } } }, 'Change style') : h('span', { className: 'use got' }, 'On') :
          h('button', { className: 'btn use', 'data-use': '1', 'aria-label': (emote ? 'Add to ' : 'Use on ') + shortName(t.look), onclick: () => { if (emote || slots.length > 1 && !(wrap && full < 2)) { open(t, why); return; } if (apply(t, slots)) { const c = cells.get(key(t)); c.el.replaceWith(cell(t, why)); render(); } } }, emote ? 'Add' : 'Use');
        const el = h('div', { className: 'wtile' }, tileEl, quick); cells.set(key(t), { el, why }); return el;
      }
      // Suggested first, best reason first. Then the others by slot. Loadouts that got it by themselves come before both.
      function sortOut() {
        const all = tryTargets(trySeason).filter(t => slotsIn(tryRead(t)).length), have = [], good = [], rest = [];
        for (const t of all) {
          const l = tryRead(t), slots = slotsIn(l); if (slots.some(k => l.items[k] === id)) { have.push(t); continue; }
          const m = matchOf(t.look, id, null), cur = emote ? null : l.items[slots[0]], c = cur ? Math.max(0, matchOf(t.look, cur, null).pts) : 0;
          if (m.pts > .24 && m.why && (!cur || m.pts > c + .08)) good.push({ t, why: m.why + (cur || emote ? '' : ', and the slot is empty'), v: m.pts - c * .6 }); else rest.push(t);
        }
        good.sort((a, b) => b.v - a.v || a.t.i - b.t.i); rest.push(...good.splice(24).map(g => g.t)); rest.sort((a, b) => a.i - b.i);
        return { have, good, rest, all };
      }
      function list() {
        if (!order) order = sortOut(); cells = new Map(); at = 0;
        const { have, good, rest, all } = order, what = trySeason || '', your = what ? what + ' loadouts' : 'loadouts', part = (title, name, ls, make) => { if (!ls.length) return null; const g = h('div', { className: 'pick wide', 'data-part': name }, ls.map(y => { try { return make(y); } catch (e) { const t = y.t || y; return h('div', { className: 'wtile' }, h('span', { className: 'sb' }, '#' + (t.i + 1) + ' could not be shown.')); } })); g.dataset.total = ls.length; return [h('h2', {}, title + ' (' + ls.length + ')'), g]; };
        if (!all.length) fill(body, h('p', {}, kind === 'decal' ? cars.length ? 'This decal is for the ' + cars.map(c => item(c).n).slice(0, 3).join(' or ') + ', and no ' + (what ? what + ' ' : '') + 'loadout has that car. Put the car in a loadout first' + (o ? '.' : ', or keep this for later.') : 'I can\'t tell which car this decal is for. You can still pick it by hand in a loadout.' : what ? 'Nothing for ' + what + ' yet. Skins show up here once they\'re tagged ' + what + ', or are a swap or have a look for it.' : 'You have no loadouts yet.'));
        else fill(body, h('p', { 'data-count': '1' }, kind === 'decal' ? 'This decal only fits the ' + cars.map(c => item(c).n).slice(0, 3).join(' or ') + ', so only ' + (what ? what + ' ' : '') + 'loadouts with that car are here: ' + all.length + '.' : what ? many(all.length, what + ' loadout', what + ' loadouts') + '.' : 'All ' + all.length + ' loadouts in use.'), !o && part('Already in', 'have', have, t => cell(t, '')), good.length ? part(o ? 'It could suit these better' : 'Suggested', 'good', good, g => cell(g.t, g.why)) : h('p', { 'data-nogood': '1' }, busyColors ? 'Looking for good matches...' : 'Nothing stands out as a clear match, so here are all of them.'), part(good.length || have.length ? 'Your other ' + your : 'Your ' + your, 'rest', rest, t => cell(t, '')), o && part('Already in', 'have', have, t => cell(t, '')));
        show(false);
      }
      function show(one) { if (styles) { styles.style.display = one ? 'none' : ''; if (!one) drawStyles(); } which.style.display = one || !trySeason ? 'none' : ''; body.style.display = one ? 'none' : ''; detail.style.display = one ? '' : 'none'; if (!one) detail.replaceChildren(); }
      const goBack = t => { const box = body.closest('.box'); show(false); const c = cells.get(key(t)); if (c && c.el.isConnected) c.el.replaceWith(cell(t, c.why)); if (box) box.scrollTop = at; };
      // One loadout: what it has now, the new item, and everything else it wears.
      function open(t, why) {
        if (!tryStill(t)) { status('That loadout changed, so the list was refreshed.'); order = null; list(); return; }
        if (notice && notice.act) { notice = null; render(); }   // it would cover the buttons on a phone; a used tile has its own Undo
        const box = body.closest('.box'); at = box.scrollTop;
        const l = tryRead(t), slots = slotsIn(l), L = lookOf(t.look), use = ks => { if (apply(t, ks)) { goBack(t); render(); } }, stop = h('button', { className: 'btn', 'data-keep': '1', onclick: () => goBack(t) }, 'Keep it as it is'), small = (k, o) => { const it = item(l.items[k]), s = it && l.styles && l.styles[k] ? styleById(l.items[k], l.styles[k]) : null; return skinTile(it, Object.assign({ key: s && s.key, small: slotName(k), name: it ? it.n + (s ? ' (' + s.n + ')' : '') : 'Empty', rate: false }, o)); };
        const others = SECTIONS.flatMap(([, ls]) => ls.map(y => y[0])).filter(k => k !== 'outfit' && l.items[k] && !slots.includes(k) && !(/^wrap/.test(k) && k !== 'wrap1'));
        const head = h('div', { className: 'vhead' }, lookPic(t.look), h('div', {}, h('b', {}, shortName(t.look)), h('p', {}, (t.up ? '' : '#' + (t.i + 1) + (t.note ? ' \u00b7 ' : '')) + (t.note || '') + (why ? ' \u00b7 ' + why : ''))));
        let main;
        if (emote) main = [h('h2', {}, 'Which emote should it replace?'), emoteWheel(EMOTES.map((k, n) => { const it = item(l.items[k]), e = skinTile(it, { small: 'Emote ' + (n + 1), name: it ? it.n : 'Empty', rate: false, cls: 'wslot' + (l.items[k] === id ? ' on' : ''), onclick: () => use([k]) }); e.dataset.slot = k; return e; }), h('span', { className: 'hubpic', css: 'background:' + tint(x) }, img(x))), h('div', { className: 'row2' }, stop)];
        else if (slots.length > 1) main = [h('h2', {}, wrap ? 'Where should it go?' : 'Which car?'), h('div', { className: 'row2', css: 'margin-bottom:10px' }, h('button', { className: 'btn main', 'data-all': '1', onclick: () => use(slots) }, wrap ? 'On all 7' : 'Both'), stop), h('p', {}, 'Or tap just one to replace it.'), h('div', { className: 'pick' }, slots.map(k => small(k, { onclick: () => use([k]) })))];
        else {
          const k = slots[0], cur = item(l.items[k]), on = l.items[k] === id, was = cur && l.styles && l.styles[k] ? styleById(l.items[k], l.styles[k]) : null, duel = h('div', { className: 'duel' }), does = h('div', { className: 'row2 wdo' });
          const side = (it, s, pic, t2) => h('div', { className: 'dc' }, h('div', { className: 'dp', css: it ? 'background:' + tint(it) : '' }, it ? img(pic) : h('span', {}, 'Empty')), h('b', {}, it ? it.n + (s ? ' (' + s + ')' : '') : 'Nothing'), h('small', {}, t2));
          const draw = () => {
            const want = on && style === undefined ? styleIn(l) : picked(), same = on && want === styleIn(l);
            fill(duel, side(cur, was && was.n, was && was.img ? Object.assign({}, cur, { img: was.img }) : cur, 'Now'), side(x, want && styleName(want), looksLike(want), o ? 'Instead' : 'New'));
            fill(does, same ? h('span', {}, 'It\'s already on.') : h('button', { className: 'btn main', 'data-useit': '1', onclick: () => use([k]) }, on ? 'Use this style' : 'Use it'), stop);
          };
          draw(); main = [duel, does, looks && h('div', { className: 'wpick' }, h('h2', {}, 'Style'), styleRows(id, () => on && style === undefined ? styleIn(l) : picked(), k2 => { style = k2 || ''; seePic(); draw(); }, true))];
        }
        if (slots.length > 1 && looks) main.push(h('div', { className: 'wpick' }, h('h2', {}, 'Style'), styleRows(id, picked, k2 => { style = k2 || ''; seePic(); }, true)));
        fill(detail, head, main, others.length > 0 && [h('h2', {}, 'The rest of this loadout'), h('div', { className: 'pick' }, others.map(k => small(k, { onclick: () => { const it = item(l.items[k]); if (it) viewer(it.img, it.n); } })))]);
        show(true); box.scrollTop = 0;
      }
      // A new skin needs a slot of its own.
      function outfit() {
        const at = data.loadouts.map((l, i) => i).filter(i => homeId(data.loadouts[i]) === id || data.loadouts[i].items.outfit === id), e = nextEmpty(true), again = () => { if (at.length || isUsed()) { doneNew(id); placed.add(':' + id); } one(id); };
        fill(body, h('p', { css: 'font-size:16px;color:#eceef2' }, at.length ? x.n + ' is in ' + at.map(i => '#' + (i + 1)).join(', ') + '.' : 'This is a new skin, so it needs a loadout of its own.'),
          h('div', { className: 'row2' }, !at.length && e >= 0 && h('button', { className: 'btn main', 'data-empty': '1', onclick: () => { const l = data.loadouts[e], out = isOut(id); setOutfit(l, id); setOut(id, false); gearUp(l); data.fresh[id] = 0; placed.add(':' + id); save(); one(id); render();
              status(x.n + ' is in #' + (e + 1) + ' now.', false, ['Undo', () => { if (data.loadouts[e].items.outfit === id) data.loadouts[e] = blank(); setOut(id, out); data.fresh[id] = 1; placed.delete(':' + id); save(); if (body.isConnected || modalMount.querySelector('.walk') && left[0] === id) one(id); }]); } }, 'Put it in empty slot #' + (e + 1)),
            !at.length && h('button', { className: 'btn' + (e >= 0 ? '' : ' main'), 'data-place': '1', onclick: () => placeModal(lookKey(id), again) }, 'Choose a slot'),
            h('button', { className: 'btn', 'data-rate': '1', onclick: () => quizModal([score(id) ? lookKey(id) : id], { place: true, back: again }) }, 'Rate it by comparing')));
      }
      const go = v => { if (trySeason === v) return; trySeason = v; if (v) tryWhich = v; redo(); }, seasonBtn = (v, t) => h('button', { className: 'chip', 'data-season': String(v), 'aria-pressed': String(!!trySeason === v), css: !!trySeason === v ? 'background:#ffd84a' : '', onclick: () => { if (!!trySeason !== v) go(v && (tryWhich || seasonOn())); } }, t);
      const chips = h('div', { className: 'chips', role: 'group', 'aria-label': 'Which loadouts' }), which = h('div', { className: 'chips one wseas', role: 'group', 'aria-label': 'Season' }), redo = () => {
        fill(chips, seasonBtn(false, 'In use now'), seasonBtn(true, 'By season')); which.style.display = trySeason ? '' : 'none';
        fill(which, SEASONS.map(t => h('button', { className: 'chip', 'data-ws': t, 'aria-pressed': String(t === trySeason), css: t === trySeason ? 'background:' + SEASON_COLOR[t] : '', onclick: () => go(t) }, t))); order = null; list(); colors(); body.closest('.box').scrollTop = 0; };
      const looks = listedGroups(id).length || colorsFor(id).length, tags = [kindName(x), x.s && x.s + ' set', !x.s && x.sr].filter(Boolean).join(' \u00b7 ');
      const vpic = h('button', { className: 'vpic', 'aria-label': 'See ' + x.n + ' larger', css: 'background:' + tint(x), onclick: () => viewer(looksLike(picked()).img, x.n) }), seePic = () => vpic.replaceChildren(img(looksLike(kind === 'outfit' ? '' : picked()))); seePic();
      const styles = kind !== 'outfit' && looks ? h('details', { className: 'wstyle', open: true }, h('summary', {}, 'Style to use: ', h('b', {}, styleName(picked()))), h('div', {})) : null;
      function drawStyles() {
        styles.querySelector('summary b').textContent = styleName(picked());
        styles.lastChild.replaceChildren(styleRows(id, picked, k => { style = k || ''; styles.querySelector('summary b').textContent = styleName(style); seePic(); for (const t of (order ? order.all : [])) { const c = cells.get(key(t)); if (c && seenIn(tryRead(t)) && c.el.isConnected) c.el.replaceWith(cell(t, c.why)); } }, true) || '');
      }
      const n0 = new Set(usage()[id] || []).size;
      modal('scroll walk', h('div', {},
        h('div', { className: 'wtop' }, h('h3', {}, (o ? '' : 'New: ') + x.n), h('button', { className: 'btn x', 'aria-label': 'Close', title: 'Close', onclick: () => { closeModal(); render(); } }, icon('close'))),
        h('div', { className: 'wcard' }, vpic, h('div', { className: 'wi' }, h('small', {}, o ? [tags, n0 ? 'in ' + many(n0, 'loadout', 'loadouts') : 'not used yet'].join(' \u00b7 ') : (total > 1 ? step + ' of ' + total + ' \u00b7 ' : '') + tags), kind !== 'outfit' && chips),
          h('div', { className: 'wgo' }, o ? h('button', { className: 'btn', 'data-tryback': '1', onclick: () => { render(); o.back(); } }, o.browse ? 'All items' : 'Back') : left.length + later.length > 1 && h('button', { className: 'btn', 'data-later': '1', onclick: () => { later.push(left.shift()); next(); } }, 'Later'), (!o || left.length > 1) && skip))), which, styles, msg, body, detail);
      msg.remove(); say(); detail.style.display = 'none';
      if (kind === 'outfit') outfit(); else redo();
      // The order gets better once the pictures' colors are in. It isn't changed under your finger.
      function colors() {
        if (NO_COLOR.has(kind)) return;
        const season = trySeason, need = [id, ...tryTargets(season).flatMap(t => { const l = tryRead(t), s = slotsIn(l); return [t.look, ...(s.length === 1 && l.items[s[0]] ? [l.items[s[0]]] : [])]; })]; if (!needColors(need).length || colorsFail) return;
        const box = body.closest('.box'); busyColors = true; const p = body.querySelector('[data-nogood]'); if (p) p.textContent = 'Looking for good matches...';
        fetchColors(need, null, () => !body.isConnected).then(() => { if (!body.isConnected || season !== trySeason) return; busyColors = false; if (box.scrollTop < 60 && !done.size && detail.style.display === 'none') { order = null; list(); } else { const p2 = body.querySelector('[data-nogood]'); if (p2) p2.textContent = 'Here are all of them.'; } });
      }
    }
  }

  function autoFillModal() {
    const empty = data.loadouts.filter((l, i) => !isReserved(i) && !l.items.outfit).length;
    const u = usage(), unused = ownedOf(['outfit']).filter(o => !u[o.i.toLowerCase()] && !isOut(o.i.toLowerCase())).length + spareLooks().length;
    const n = Math.min(empty, unused);
    let how = 'rating', withSet = true;
    modal('small', h('h3', {}, n ? 'Auto-fill ' + n + ' empty loadouts' : 'Nothing to auto-fill'),
      h('p', {}, !empty ? 'Every loadout already has an outfit.' : 'Each empty loadout gets one of your unused outfits. Loadouts you already set up are not touched.' + (data.seasonal ? ' Seasonal slots 1 to 15 are left alone.' : '')),
      n > 0 && h('div', { className: 'row2' }, 'Order:', h('select', { 'aria-label': 'Order', onchange: e => { how = e.target.value; } },
        [['rating', 'Highest rated first'], ['newest', 'Newest outfits first'], ['oldest', 'Oldest first'], ['rarity', 'Rarity'], ['set', 'Grouped by set'], ['name', 'A to Z']].map(([v, t]) => h('option', { value: v }, t)))),
      n > 0 && h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: true, onchange: e => { withSet = e.target.checked; } }), 'Also add matching back bling, pickaxe, glider and more from each outfit\'s set'),
      h('div', { className: 'row2' }, n > 0 && h('button', { className: 'btn main', onclick: () => {
        const list = sortOutfits([...ownedOf(['outfit']).filter(o => !u[o.i.toLowerCase()] && !isOut(o.i.toLowerCase())), ...spareLooks()], how);
        let k = 0;
        data.loadouts.forEach((l, i) => { if (!isReserved(i) && !l.items.outfit && k < list.length) { const x = list[k++]; if (x.look) setLook(l, x.look); else setOutfit(l, x.i.toLowerCase()); if (!dress(l) && withSet) fillFromSet(l); } });
        save(); closeModal(); status(k + ' loadouts filled. Use Backup first next time if you want a way back.'); render();
      } }, 'Fill ' + n), h('button', { className: 'btn', onclick: closeModal }, n ? 'Cancel' : 'OK')));
  }

  function moveModal(i) {
    const to = h('input', { type: 'number', min: 1, max: SLOTS, value: i + 2 > SLOTS ? 1 : i + 2, 'aria-label': 'Slot number', css: 'width:90px' });
    const act = (mode) => {
      const j = parseInt(to.value, 10) - 1;
      if (!(j >= 0 && j < SLOTS) || j === i) return;
      const a = data.loadouts[i];
      if (isShuffle(i) || isShuffle(j)) {
        if (mode !== 'swap') { status('Slot #' + (data.shuffle.slot + 1) + ' is your shuffle loadout. Swap it instead, or change it under More, Shuffle loadout.', true); return; }
        if ((isShuffle(i) ? j : i) < SEASONAL) { status('The shuffle loadout can\'t go in slots 1 to 15.', true); return; }
        data.shuffle.slot = isShuffle(i) ? j : i;
      }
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
    const kinds = catalog ? [['Outfits', ['outfit']], ['Back blings', ['backpack']], ['Pickaxes', ['pickaxe']], ['Gliders', ['glider']], ['Emotes and more', ['emote', 'emoji', 'spray', 'toy']], ['Wraps', ['wrap']], ['Music', ['music']], ['Car parts', ['body', 'decal', 'wheel', 'trail', 'boost']], ['Instruments', ['guitar', 'bass', 'drum', 'mic', 'keytar', 'aura']]] : [];
    modal('small scroll', h('h3', {}, 'Your locker'),
      o ? h('p', {}, 'Last read ' + new Date(o.updated).toLocaleString() + '.') : h('p', {}, 'No locker loaded yet.'),
      kinds.length > 0 && o && h('div', { className: 'stat' }, kinds.map(([t, k]) => h('div', {}, h('b', {}, String(ownedOf(k).length)), t))),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: get('lo.autoAdd', true), onchange: e => put('lo.autoAdd', e.target.checked) }),
        'When new cosmetics come in, put new outfits in empty loadouts and add new set items to loadouts with that outfit'),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: useStyles(), onchange: e => { setUseStyles(e.target.checked); render(); } }),
        'Use skin styles: rate each style of a skin separately and wear it in a loadout'),
      h('label', { className: 'ck' }, h('input', { type: 'checkbox', checked: get('lo.autoCheck', true), onchange: e => put('lo.autoCheck', e.target.checked) }),
        'If the Companion is still signed in to Epic and this locker is over ' + STALE_HOURS + ' hours old, refresh it by itself when I open fortnite.gg/locker'),
      h('p', {}, 'Quickest update: bookmark fortnite.gg/locker#get-new. Opening that bookmark starts the whole update, so all you do is approve the Epic sign-in.'),
      h('div', { className: 'row2' }, h('button', { className: 'btn', onclick: async e => { try { await navigator.clipboard.writeText('https://fortnite.gg/locker#get-new'); e.target.textContent = 'Copied'; } catch (x) { e.target.textContent = 'fortnite.gg/locker#get-new'; } } }, 'Copy bookmark link')),
      h('p', {}, 'Get new items runs Fortnite.gg Companion\'s import for you. You can also paste a locker link here:'),
      ta,
      h('div', { className: 'row2' },
        h('button', { className: 'btn main', onclick: async () => { const p = lockerParam(ta.value); if (!p) { status('That is not a fortnite.gg locker link with items in it.', true); closeModal(); return; } closeModal(); await doImport(p); } }, 'Read link'),
        h('button', { className: 'btn', onclick: async () => { closeModal(); busy = true; try { await loadCatalog(true); status('Catalog reloaded.'); } catch (e) { status('Catalog reload failed (' + e.message + ').', true); } busy = false; render(); } }, 'Reload catalog')));
  }

  function backupModal() {
    const text = (data.seasonal ? 'Slots 1 to 15: ' + setName(data.seasonal) + '\n' : '') + data.loadouts.map((l, i) => {
      const parts = Object.entries(l.items).map(([k, id]) => { const st = l.styles && l.styles[k] ? styleById(id, l.styles[k]) : null; return slotName(k) + ': ' + ((item(id) || {}).n || id) + (st ? ' (' + st.n + ')' : ''); });
      return parts.length || l.name ? '#' + (i + 1) + ' ' + label(l, i) + ((l.tags || []).length ? ' [' + l.tags.join(', ') + ']' : '') + '\n   ' + parts.join(' | ') : null;
    }).filter(Boolean).join('\n');
    const file = h('input', { type: 'file', accept: '.json,application/json', css: 'display:none' });
    file.addEventListener('change', async () => {
      try {
        const j = JSON.parse(await file.files[0].text());
        if (!j || !Array.isArray(j.loadouts)) throw new Error('not a loadout backup');
        const ls = j.loadouts.slice(0, SLOTS).map(x => ({ name: String(x.name || ''), tags: Array.isArray(x.tags) ? x.tags.map(String) : [], items: Object.fromEntries(Object.entries(x.items || {}).filter(([k]) => SLOT[k]).map(([k, v]) => [k, String(v).toLowerCase()])), styles: Object.fromEntries(Object.entries(x.styles || {}).filter(([k]) => SLOT[k] || k === 'was').map(([k, v]) => [k, k === 'was' ? String(v) : String(v).toLowerCase()])), ...(x.todo && typeof x.todo === 'object' ? { todo: Object.fromEntries(Object.entries(x.todo).filter(([k]) => SLOT[k]).map(([k, v]) => [k, String(v).toLowerCase()])) } : {}) }));
        while (ls.length < SLOTS) ls.push(blank());
        data.loadouts = ls;
        if (j.ratings && typeof j.ratings === 'object') data.ratings = Object.fromEntries(Object.entries(j.ratings).filter(([, v]) => v >= 1 && v <= 10).map(([k, v]) => [k.toLowerCase(), Math.round(v)]));
        if (j.noStyle && typeof j.noStyle === 'object') data.noStyle = Object.fromEntries(Object.keys(j.noStyle).map(k => [k.toLowerCase(), true]));
        if (j.seasons && typeof j.seasons === 'object') data.seasons = Object.fromEntries(Object.entries(j.seasons).map(([k, v]) => [k.toLowerCase(), (Array.isArray(v) ? v : []).filter(t => SEASONS.includes(t))]));
        const flatKeys = (o, t) => { if (o && typeof o === 'object') for (const k in o) applyFlat(t + ':' + k, t === 'a' ? JSON.stringify([o[k].season, o[k].year, o[k].saved, o[k].loadouts]) : String(o[k])); };
        if (j.duels) data.duels = {}; flatKeys(j.duels, 'd');
        if (j.skipped) data.skipped = {}; flatKeys(j.skipped, 'k');
        if (j.shuffle !== undefined) applyFlat('h:shuffle', j.shuffle ? JSON.stringify([j.shuffle.slot, j.shuffle.min, j.shuffle.who]) : null);
        if (j.out && typeof j.out === 'object') { data.out = {}; for (const k in j.out) data.out[k.toLowerCase()] = 1; }
        if (j.extra && typeof j.extra === 'object') { data.extra = {}; for (const k in j.extra) data.extra[k.toLowerCase()] = 1; }
        if (j.favs && typeof j.favs === 'object') { data.favs = {}; for (const k in j.favs) data.favs[k.toLowerCase()] = 1; }
        if (j.swaps) { data.swaps = {}; for (const k in j.swaps) applyFlat('w:' + k, j.swaps[k] || '-'); }
        if (j.ranks) { data.ranks = {}; for (const k in j.ranks) applyFlat('o:' + k, JSON.stringify([j.ranks[k].n, j.ranks[k].keys, j.ranks[k].rest, j.ranks[k].at])); }
        if (j.archive) data.archive = {}; flatKeys(j.archive, 'a');
        if (j.fresh && typeof j.fresh === 'object') { data.fresh = {}; for (const k in j.fresh) applyFlat('u:' + k.toLowerCase(), j.fresh[k] ? '1' : '0'); }
        if (j.got && typeof j.got === 'object') { data.got = {}; for (const k in j.got) applyFlat('c:' + k.toLowerCase(), j.got[k]); }
        if (j.tailor && typeof j.tailor === 'object') { data.tailor = {}; for (const k in j.tailor) applyFlat('t:' + k.toLowerCase(), j.tailor[k] || '-'); }
        if (j.mine && typeof j.mine === 'object') { data.mine = {}; for (const k in j.mine) applyFlat('b:' + k.toLowerCase(), JSON.stringify(j.mine[k])); }
        if (j.fit && typeof j.fit === 'object') { data.fit = {}; for (const k in j.fit) if (j.fit[k]) applyFlat('i:' + k.toLowerCase(), JSON.stringify([j.fit[k].look, j.fit[k].note])); }
        if (j.pal && typeof j.pal === 'object') { data.pal = {}; for (const k in j.pal) applyFlat('p:' + k.toLowerCase(), String(j.pal[k])); }
        if (j.gear && typeof j.gear === 'object') { data.gear = {}; for (const k in j.gear) if (j.gear[k]) applyFlat('m:' + k.toLowerCase(), JSON.stringify([j.gear[k].at, j.gear[k].name, j.gear[k].items, j.gear[k].styles])); }
        if (j.version >= 3) applyFlat('g:seasonal', j.seasonal ? JSON.stringify([j.seasonal.season, j.seasonal.year, j.seasonal.skip || '']) : null);
        save(); closeModal(); status('Backup restored.'); render();
      } catch (e) { closeModal(); status('That file could not be restored (' + e.message + ').', true); }
    });
    modal('', h('h3', {}, 'Backup and printout'),
      h('p', {}, 'Download a backup file to keep your plan safe or move it to another browser. The text below is a readable list to follow while you set loadouts up in Fortnite.'),
      h('textarea', { readOnly: true, value: text || 'No loadouts set up yet.', 'aria-label': 'Loadout list' }),
      h('div', { className: 'row2' },
        h('button', { className: 'btn main', onclick: () => {
          const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify({ version: 3, exported: new Date().toISOString(), loadouts: data.loadouts, ratings: data.ratings, seasons: data.seasons, noStyle: data.noStyle, pal: data.pal, fresh: data.fresh, got: data.got, tailor: data.tailor, fit: data.fit, mine: data.mine, duels: data.duels, skipped: data.skipped, ranks: data.ranks, swaps: data.swaps, shuffle: data.shuffle, favs: data.favs, out: data.out, extra: data.extra, gear: data.gear, archive: data.archive, seasonal: data.seasonal }, null, 1)], { type: 'application/json' })), download: 'fortnite-loadouts.json' });
          root.append(a); a.click(); a.remove();
        } }, 'Download backup'),
        h('button', { className: 'btn', onclick: () => file.click() }, 'Restore from file'), file,
        h('button', { className: 'btn', onclick: async e => { try { await navigator.clipboard.writeText(text); e.target.textContent = 'Copied'; } catch (x) { root.querySelector('textarea').select(); } } }, 'Copy list')));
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

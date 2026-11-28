/* 自転車ナビ 本体(自分用 Android アプリ)。優先度:① 現在地の追従 → ② ルート案内。通信は最小限に */
{
'use strict';
/* Android ネイティブ機能(ブラウザで開いた場合は従来の Web 機能で動く) */
const CAP = window.Capacitor;
const NATIVE = !!(CAP && CAP.isNativePlatform && CAP.isNativePlatform());
const plug = (n) => {
  if (!NATIVE) return null;
  try { return CAP.registerPlugin(n); } catch (e) { window.__showErr && __showErr('プラグイン ' + n + ' を読めません:' + e.message); return null; }
};
const BG = plug('BackgroundGeolocation');
const TTS = plug('TextToSpeech');
const Awake = plug('KeepAwake');
const AppP = plug('App');
const BrowserP = plug('Browser');
const FS = plug('Filesystem');
const ShareP = plug('Share');
const LN = plug('LocalNotifications');
const AppLauncher = plug('AppLauncher');
const ShareIn = plug('ShareIn');
const REPO = 'beretta93rtf2nd-lgtm/bike-navi';
const C = window.NavCore;
const SC = window.ShareCore;
const RC = window.RecordCore;
const $ = (id) => document.getElementById(id);
const ls = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

const OSRM = 'https://routing.openstreetmap.de/routed-bike/route/v1/bike/';
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
// ジャンル検索のサーバー(公開サーバーは混雑・停止があるため、順番に試す)
const OVERPASS_URLS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
];
const STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const MAP_CACHE = 'bikenav-map-v1';
const MAX_MAP_ENTRIES = 8000;
const ZOOM_BY_BAND = [17.5, 16.5, 15.5];   // 〜10km/h, 10〜20km/h, 20km/h〜
const ZOOM_EDGES = [10, 20];

/* ジャンル検索の定義(OpenStreetMap のタグ) */
const FOOD_ANY = 'nwr["amenity"~"^(restaurant|fast_food)$"]';
function food(cu, nm) {
  const q = [FOOD_ANY + '["cuisine"~"(^|;)(' + cu + ')($|;)",i]'];
  if (nm) q.push(FOOD_ANY + '["name"~"' + nm + '",i]');
  return q;
}
const GENRES = [
  { label: 'コンビニ', q: ['nwr["shop"="convenience"]'], nq: 'convenience store', gq: 'コンビニ' },
  { label: '飲食店', sub: [
    { label: 'すべて', q: [FOOD_ANY], nq: 'restaurant', gq: '飲食店' },
    { label: 'ラーメン', q: food('ramen', 'ラーメン|らーめん|拉麺|中華そば'), nq: 'ラーメン' },
    { label: 'カレー', q: food('curry|indian|nepalese', 'カレー|curry'), nq: 'カレー' },
    { label: '中華', q: food('chinese|dumpling', '中華|餃子'), nq: '中華' },
    { label: '和食', q: food('japanese|sushi|soba|udon|tempura|tonkatsu|teishoku|donburi|okonomiyaki|unagi|kaiseki', '食堂|定食|和食|とんかつ|天ぷら|丼'), nq: '食堂' },
    { label: 'そば・うどん', q: food('soba|udon', 'そば|蕎麦|うどん'), nq: 'そば', gq: 'そば うどん' },
    { label: '寿司', q: food('sushi', '寿司|鮨|すし'), nq: '寿司' },
    { label: '焼肉', q: food('yakiniku|barbecue|korean_barbecue', '焼肉|焼き肉'), nq: '焼肉' },
    { label: '洋食', q: food('western|italian|pizza|french|steak_house|pasta|yoshoku', '洋食|イタリア|パスタ|ピザ|ステーキ|ハンバーグ'), nq: '洋食' },
    { label: 'ファストフード', q: ['nwr["amenity"="fast_food"]'], nq: 'fast food' },
  ] },
  { label: 'トイレ', q: ['nwr["amenity"="toilets"]'], nq: 'toilets', gq: '公衆トイレ' },
  { label: '駐輪場', q: ['nwr["amenity"="bicycle_parking"]'], nq: 'bicycle parking' },
  { label: '自転車店', q: ['nwr["shop"="bicycle"]'], nq: 'bicycle shop' },
  { label: '駅', q: ['nwr["railway"="station"]'], nq: 'railway station' },
];

const S = {
  tracking: false, watchId: null, pos: null, acc: 50, last: null, heading: null, speed: 0,
  follow: true, headingUp: ls.get('headingUp', true), autoZoom: ls.get('autoZoom', true),
  dest: null, raw: null, route: null, nav: false, hint: 0,
  offCount: 0, lastReroute: 0, rerouting: false, spoken: {},
  voice: ls.get('voice', true), demo: null, wake: null, pick: null, sheet: 'idle',
  awakeNav: ls.get('awakeNav', true), update: null, resumeTracking: false,
};
const rec = new RC.Recorder();

/* ---------- 共通 ---------- */
function toast(msg, ms) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, ms || 3500);
}
function hhmm(d) { return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
function mins(sec) { const m = Math.max(1, Math.round(sec / 60)); return m < 60 ? m + '分' : Math.floor(m / 60) + '時間' + (m % 60) + '分'; }
function fmtBytes(b) { return b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB'; }
function km(m) { return (m / 1000).toFixed(2); }
function kmh(v) { return (v * 3.6).toFixed(1); }
function dateLabel(t) {
  const d = new Date(t);
  return (d.getMonth() + 1) + '/' + d.getDate() + '(' + '日月火水木金土'[d.getDay()] + ') ' + hhmm(d);
}

/* ---------- 端末内の保存(IndexedDB) ---------- */
const DB = {
  open() {
    if (!this.p) this.p = new Promise((res, rej) => {
      const r = indexedDB.open('bikenav', 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('tracks', { keyPath: 'id' }); r.result.createObjectStore('kv'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this.p;
  },
  async run(store, mode, fn) {
    const db = await this.open();
    return new Promise((res, rej) => {
      const t = db.transaction(store, mode); const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req ? req.result : undefined); t.onerror = () => rej(t.error);
    });
  },
  all() { return this.run('tracks', 'readonly', (s) => s.getAll()); },
  get(id) { return this.run('tracks', 'readonly', (s) => s.get(id)); },
  put(t) { return this.run('tracks', 'readwrite', (s) => s.put(t)); },
  del(id) { return this.run('tracks', 'readwrite', (s) => s.delete(id)); },
  kvGet(k) { return this.run('kv', 'readonly', (s) => s.get(k)); },
  kvSet(k, v) { return this.run('kv', 'readwrite', (s) => s.put(v, k)); },
  kvDel(k) { return this.run('kv', 'readwrite', (s) => s.delete(k)); },
};

/* ---------- 通信量の記録(sw.js から通知を受ける) ---------- */
const today = new Date().toISOString().slice(0, 10);
let stats = ls.get('stats', null);
if (!stats || stats.day !== today) stats = { day: today, net: 0, hits: 0, api: 0 };
function addStat(k, v) { stats[k] += v; ls.set('stats', stats); renderStats(); }
function renderStats() {
  $('dataChip').textContent = fmtBytes(stats.net);
  $('stNet').textContent = fmtBytes(stats.net);
  $('stHits').textContent = stats.hits + '件';
  $('stApi').textContent = stats.api + '回';
}
renderStats();

/* 検索・ルートなどの問い合わせ。Android では本体の通信機能を使い、アプリ名を名乗る
   (Nominatim などは利用規約で「どのアプリからか」が分かることを求めている) */
const NativeHttp = NATIVE && window.capacitorExports ? window.capacitorExports.CapacitorHttp : null;
const UA = 'BikeNavi/1.0 (personal bicycle navigation app; https://github.com/' + REPO + ')';
async function apiJson(url, opt) {
  opt = opt || {};
  const headers = Object.assign({ Accept: 'application/json' }, opt.headers || {});
  if (NativeHttp) {
    const r = await NativeHttp.request({
      url: String(url), method: opt.method || 'GET', headers: Object.assign({ 'User-Agent': UA }, headers),
      data: opt.data, responseType: 'json', connectTimeout: opt.connectTimeout || 15000, readTimeout: opt.readTimeout || 30000,
    });
    let d = r.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e) {} }
    try { addStat('net', JSON.stringify(d).length); } catch (e) {}
    if (!(r.status >= 200 && r.status < 300)) throw new Error('HTTP ' + r.status);
    if (typeof d !== 'object' || d === null) throw new Error('応答の形式が不正');
    return d;
  }
  const res = await netFetch(url, { method: opt.method || 'GET', headers: headers, body: opt.data });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

/* 通信はすべてここを通して受信量を数える */
async function netFetch(url, opt) {
  const res = await fetch(url, opt);
  try { const b = await res.clone().arrayBuffer(); addStat('net', b.byteLength); } catch (e) {}
  return res;
}

/* 地図データの端末内キャッシュ(一度取得したら再利用して通信しない) */
let cachePromise = null;
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(null), ms))]);
function openCache() {
  if (!('caches' in window)) return Promise.resolve(null);
  if (!cachePromise) cachePromise = withTimeout(caches.open(MAP_CACHE).catch(() => null), 3000);
  return cachePromise;
}
let puts = 0;
async function trimCache(c) {
  if (++puts % 200) return;
  const keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_MAP_ENTRIES; i++) await c.delete(keys[i]);
}
async function cachedGet(url) {
  const c = await openCache();
  if (c) {
    const hit = await withTimeout(c.match(url).catch(() => null), 3000);
    if (hit) { addStat('hits', 1); return hit.arrayBuffer(); }
  }
  const res = await fetch(url);
  if (!res.ok && res.status !== 204) throw new Error('HTTP ' + res.status);
  const buf = await res.arrayBuffer();
  addStat('net', buf.byteLength);
  if (c && res.ok) c.put(url, new Response(buf.slice(0), { headers: { 'content-type': res.headers.get('content-type') || '' } })).then(() => trimCache(c)).catch(() => {});
  return buf;
}
// 地図スタイル等:24時間以内に取得済みなら通信しない。通信できない時は保存分を使う
async function metaGet(url) {
  const c = await openCache();
  const ts = ls.get('meta:' + url, 0);
  const hit = c ? await withTimeout(c.match(url).catch(() => null), 3000) : null;
  if (hit && Date.now() - ts < 86400000) { addStat('hits', 1); return hit.json(); }
  try {
    const res = await fetch(url); if (!res.ok) throw new Error('HTTP ' + res.status);
    const buf = await res.arrayBuffer(); addStat('net', buf.byteLength);
    if (c) { await c.put(url, new Response(buf.slice(0), { headers: { 'content-type': 'application/json' } })); ls.set('meta:' + url, Date.now()); }
    return JSON.parse(new TextDecoder().decode(buf));
  } catch (e) {
    if (hit) return hit.json();
    throw e;
  }
}

/* ---------- 音声案内 ---------- */
function speak(text) {
  if (!S.voice) return;
  if (TTS) { TTS.stop().catch(() => {}).then(() => TTS.speak({ text: text, lang: 'ja-JP', rate: 1.0, volume: 1.0, category: 'playback' })).catch(() => {}); return; }
  if (!('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP'; u.rate = 1.05;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (e) {}
}
function unlockVoice() { // ブラウザではタップ操作の中で一度鳴らす必要がある
  if (TTS) return;
  try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch (e) {}
}

/* ---------- 画面消灯の防止 ---------- */
async function keepAwake(on) {
  if (Awake) { try { if (on) await Awake.keepAwake(); else await Awake.allowSleep(); } catch (e) {} return; }
  try {
    if (on && 'wakeLock' in navigator && !S.wake) {
      S.wake = await navigator.wakeLock.request('screen');
      S.wake.addEventListener('release', () => { S.wake = null; });
    } else if (!on && S.wake) { await S.wake.release(); S.wake = null; }
  } catch (e) {}
}
// 画面を常時オンにする条件:Android では「案内中」だけ(記録は画面を消しても続く)
function wantAwake() { return NATIVE ? (S.nav && S.awakeNav) : (S.tracking || S.demo || rec.state !== 'idle'); }
function applyAwake() { keepAwake(wantAwake()); }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && wantAwake()) keepAwake(true);
  if (document.visibilityState === 'hidden') saveDraft();
});
window.addEventListener('pagehide', () => saveDraft());

/* ---------- 地図 ---------- */
if (!window.maplibregl) {
  $('fatal').hidden = false;
} else {
  // cache:// で始まる地図データは端末内キャッシュを経由して読む
  maplibregl.addProtocol('cache', async (params) => {
    const buf = await cachedGet(params.url.replace(/^cache:\/\//, 'https://'));
    if (params.type === 'json') return { data: JSON.parse(new TextDecoder().decode(buf)) };
    if (params.type === 'string') return { data: new TextDecoder().decode(buf) };
    return { data: buf };
  });
  const pre = (u) => u.replace(/^https:\/\//, 'cache://');
  async function buildStyle() {
    const st = await metaGet(STYLE);
    for (const id in st.sources) {
      const s = st.sources[id];
      if (s.url && /^https:/.test(s.url)) {
        const tj = await metaGet(s.url);
        delete s.url; s.tiles = tj.tiles.map(pre);
        for (const k of ['minzoom', 'maxzoom', 'attribution', 'bounds']) if (tj[k] != null && s[k] == null) s[k] = tj[k];
      } else if (s.tiles) s.tiles = s.tiles.map(pre);
    }
    if (st.glyphs) st.glyphs = pre(st.glyphs);
    if (typeof st.sprite === 'string') st.sprite = pre(st.sprite);
    else if (Array.isArray(st.sprite)) st.sprite = st.sprite.map((x) => Object.assign({}, x, { url: pre(x.url) }));
    return st;
  }
  const view = ls.get('view', { c: [139.7671, 35.6812], z: 15 });
  let map;
  try { map = new maplibregl.Map({
    container: 'map', style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e8ecef' } }] }, center: view.c, zoom: view.z,
    maxPitch: 0, attributionControl: { compact: true },
    localIdeographFontFamily: '"Hiragino Sans","Noto Sans JP",sans-serif', // 日本語の文字データを通信しない
    fadeDuration: 0,
  }); } catch (e) {
    $('fatal').hidden = false;
    $('fatal').querySelector('p:last-child').textContent = '地図の表示機能を開始できませんでした(' + e.message + ')。アプリを開き直しても直らない場合はお知らせください。';
    throw e;
  }
  if (map.touchPitch) map.touchPitch.disable();
  let mapErrShown = 0;
  map.on('error', (e) => {
    const m = (e && e.error && e.error.message) || 'unknown';
    window.__errs && window.__errs.push('map: ' + m.slice(0, 200));
    if (!mapErrShown++ && !/AbortError|aborted/i.test(m)) toast('地図の読み込みで問題が発生:' + m.slice(0, 80), 5000);
  });

  const meEl = document.createElement('div');
  meEl.className = 'me';
  meEl.innerHTML = '<svg viewBox="0 0 44 44"><path id="cone" d="M22 1 L31 17 L13 17 Z" fill="#1257d6" opacity=".9"/>' +
    '<circle cx="22" cy="22" r="10" fill="#1257d6" stroke="#fff" stroke-width="4"/></svg>';
  const me = new maplibregl.Marker({ element: meEl, rotationAlignment: 'map', pitchAlignment: 'map' });
  let meAdded = false;
  let destMarker = null;
  const EMPTY = { type: 'FeatureCollection', features: [] };
  const line = (coords) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: coords } });
  const setData = (id, d) => { const s = map.getSource(id); if (s) s.setData(d); };

  function circle(lng, lat, r) {
    const pts = [], kx = 1 / (111320 * Math.cos(lat * Math.PI / 180)), ky = 1 / 110540;
    for (let i = 0; i <= 32; i++) { const a = i / 32 * 2 * Math.PI; pts.push([lng + Math.cos(a) * r * kx, lat + Math.sin(a) * r * ky]); }
    return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [pts] } };
  }

  buildStyle().then((st) => map.setStyle(st, { diff: false })).catch((e) => {
    window.__errs && window.__errs.push('style: ' + e.message);
    toast('地図の保存機能を使わずに表示します(' + e.message + ')', 4000);
    map.setStyle(STYLE, { diff: false });
  });
  let layersReady = false;
  map.on('style.load', () => {
    if (!map.getStyle().sources || !Object.keys(map.getStyle().sources).length) return; // 仮の背景だけの時
    if (layersReady && map.getSource('route')) return;
    layersReady = true;
    const lineLayout = { 'line-join': 'round', 'line-cap': 'round' };
    map.addSource('acc', { type: 'geojson', data: EMPTY });
    map.addLayer({ id: 'acc', type: 'fill', source: 'acc', paint: { 'fill-color': '#1257d6', 'fill-opacity': 0.12 } });
    map.addSource('track', { type: 'geojson', data: EMPTY }); // 保存した記録の表示
    map.addLayer({ id: 'track', type: 'line', source: 'track', layout: lineLayout, paint: { 'line-color': '#e0281c', 'line-width': 5, 'line-opacity': 0.85 } });
    map.addSource('route', { type: 'geojson', data: EMPTY });
    map.addLayer({ id: 'route-case', type: 'line', source: 'route', layout: lineLayout, paint: { 'line-color': '#ffffff', 'line-width': 11 } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: lineLayout, paint: { 'line-color': '#1257d6', 'line-width': 6 } });
    map.addSource('live', { type: 'geojson', data: EMPTY }); // 記録中の軌跡
    map.addLayer({ id: 'live', type: 'line', source: 'live', layout: lineLayout, paint: { 'line-color': '#e0281c', 'line-width': 4, 'line-dasharray': [1, 1.5] } });
    const saved = ls.get('route', null); // 保存済みルートを復元(再取得しない=通信なし)
    if (saved && saved.raw && saved.dest) { setRoute(saved.raw, saved.dest, false); setSheet('preview'); }
    restoreDraft();
    if (meAdded && S.pos) setData('acc', EMPTY);
  });

  /* ユーザーが地図を動かしたら追従を一時停止、指でズームしたら自動ズームを20秒止める */
  let zoomHoldUntil = 0;
  const breakFollow = (e) => { if (e.originalEvent && S.follow) { S.follow = false; renderLocate(); } };
  map.on('dragstart', breakFollow);
  map.on('rotatestart', breakFollow);
  map.on('zoomstart', (e) => { if (e.originalEvent) zoomHoldUntil = Date.now() + 20000; });
  map.on('moveend', () => { const c = map.getCenter(); ls.set('view', { c: [c.lng, c.lat], z: map.getZoom() }); });

  /* 長押し(スマホ)/右クリック(PC)で行き先 */
  let lpTimer = null;
  map.on('touchstart', (e) => {
    clearTimeout(lpTimer);
    if (!e.originalEvent.touches || e.originalEvent.touches.length !== 1 || S.nav) return;
    const ll = e.lngLat; lpTimer = setTimeout(() => askPick(ll), 600);
  });
  ['touchend', 'touchmove', 'dragstart', 'zoomstart'].forEach((ev) => map.on(ev, () => clearTimeout(lpTimer)));
  map.on('contextmenu', (e) => { if (!S.nav) askPick(e.lngLat); });
  let pickMarker = null;
  function askPick(ll, name, note) {
    S.pick = { lng: ll.lng, lat: ll.lat, name: name || '指定した地点' };
    const lines = [];
    if (name) lines.push(name);
    if (S.pos) lines.push('現在地から直線で ' + C.fmtDist(C.dist(S.pos, [ll.lng, ll.lat])));
    if (note) lines.push(note);
    $('pickInfo').textContent = lines.join('\n');
    if (!pickMarker) pickMarker = new maplibregl.Marker({ color: '#ff8a00' });
    pickMarker.setLngLat([ll.lng, ll.lat]).addTo(map);
    if (navigator.vibrate) navigator.vibrate(30);
    closeSearch(); setSheet('pick');
  }
  function clearPick() { S.pick = null; if (pickMarker) pickMarker.remove(); }
  $('pickGo').onclick = () => { const p = S.pick; clearPick(); if (p) setDest(p); };
  $('pickNo').onclick = () => { clearPick(); setSheet('idle'); };

  /* ---------- ① 現在地の追従 ---------- */
  const ICON_LOC = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><circle cx="12" cy="12" r="7"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/></svg>';
  const ICON_HEAD = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2 L20 21 L12 16.5 L4 21 Z"/></svg>';
  const ICON_NORTH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 3 L18 20 L12 16 L6 20 Z"/></svg>';
  function renderLocate() {
    const b = $('btnLocate');
    if (!S.tracking || !S.follow) {
      b.innerHTML = ICON_LOC; b.classList.remove('on');
      b.setAttribute('aria-label', S.tracking ? '現在地に戻る' : '現在地を表示'); return;
    }
    b.classList.add('on');
    b.innerHTML = S.headingUp ? ICON_HEAD : ICON_NORTH;
    b.setAttribute('aria-label', S.headingUp ? '進行方向が上(タップで北が上)' : '北が上(タップで進行方向が上)');
  }
  $('btnLocate').onclick = () => {
    if (!S.tracking) { startTracking(); return; }
    if (!S.follow) { S.follow = true; if (S.pos) camera(true); }
    else { S.headingUp = !S.headingUp; ls.set('headingUp', S.headingUp); camera(true); toast(S.headingUp ? '進行方向を上に表示' : '北を上に表示', 1500); }
    renderLocate();
  };

  async function startTracking() {
    if (NATIVE && BG) {
      if (S.watchId != null || S.starting) return;
      S.starting = true;
      try {
        if (LN) { const p = await LN.checkPermissions(); if (p.display !== 'granted') await LN.requestPermissions(); }
      } catch (e) {}
      try {
        S.watchId = await BG.addWatcher({
          backgroundTitle: '自転車ナビ', backgroundMessage: '位置情報を使用中(タップでアプリに戻る)',
          requestPermissions: true, stale: false, distanceFilter: 0,
        }, (loc, err) => {
          if (err) {
            if (err.code === 'NOT_AUTHORIZED') {
              stopTracking();
              dialog('位置情報が許可されていません', 'このアプリの設定で、位置情報を「アプリの使用中のみ許可」にし、「正確な位置情報を使用」をオンにしてください。',
                [['設定を開く', 'pri', () => BG.openSettings()], ['閉じる', '', null]]);
            }
            return;
          }
          if (!loc || S.demo) return;
          onFix({ lng: loc.longitude, lat: loc.latitude, acc: loc.accuracy || 50, speed: loc.speed, heading: loc.bearing, t: loc.time || Date.now() });
        });
        S.tracking = true; S.follow = true; renderLocate(); renderMeter();
        toast('現在地を探しています…', 2000);
      } catch (e) { toast('位置情報を開始できませんでした:' + (e.message || e)); }
      S.starting = false;
      return;
    }
    if (!('geolocation' in navigator)) { toast('この端末は位置情報に対応していません'); return; }
    if (!window.isSecureContext) { toast('位置情報は https のページでのみ使えます'); return; }
    if (S.watchId != null) return;
    S.watchId = navigator.geolocation.watchPosition(onGeo, onGeoErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
    S.tracking = true; S.follow = true; renderLocate(); renderMeter(); applyAwake();
    toast('現在地を探しています…', 2000);
  }
  function stopTracking() {
    if (S.watchId == null) return;
    if (NATIVE && BG) BG.removeWatcher({ id: S.watchId }).catch(() => {});
    else navigator.geolocation.clearWatch(S.watchId);
    S.watchId = null; S.tracking = false; renderLocate(); renderMeter();
  }
  function onGeoErr(err) {
    if (err.code === 1) {
      toast('位置情報が許可されていません。設定 → プライバシー → 位置情報サービス で Safari(または Chrome)を「使用中のみ・正確な位置情報オン」にしてください', 8000);
      stopTracking();
    } else if (err.code === 3) {
      toast('GPSの電波を探しています。空の見える場所へ移動してください', 3000);
    }
  }
  function onGeo(pos) {
    if (S.demo) return; // デモ走行中は実際のGPSを使わない
    const c = pos.coords;
    onFix({ lng: c.longitude, lat: c.latitude, acc: c.accuracy || 50, speed: c.speed, heading: c.heading, t: pos.timestamp || Date.now() });
  }

  function onFix(f) {
    const p = [f.lng, f.lat];
    let h = null;
    if (f.heading != null && !isNaN(f.heading) && (f.speed || 0) > 1.2) h = f.heading;
    else if (S.last && C.dist(S.last.p, p) > 6 && f.acc < 40) h = C.bearing(S.last.p, p);
    if (h != null) S.heading = S.heading == null ? h : C.lerpAngle(S.heading, h, 0.6);
    let v = f.speed;
    if ((v == null || isNaN(v)) && S.last) { const dt = (f.t - S.last.t) / 1000; v = dt > 0 ? C.dist(S.last.p, p) / dt : 0; }
    v = Math.max(0, v || 0);
    if (v > 20) v = S.speed; // 時速72km超はGPSの飛びとみなして無視
    S.speed = S.speed ? S.speed * 0.4 + v * 0.6 : v;
    if (!S.last || C.dist(S.last.p, p) > 2 || f.t - S.last.t > 5000) S.last = { p: p, t: f.t };
    S.pos = p; S.acc = f.acc;

    me.setLngLat(p);
    if (!meAdded) { me.addTo(map); meAdded = true; camera(true, 16); }
    me.setRotation(S.heading || 0);
    $('cone').style.display = S.heading == null ? 'none' : '';
    setData('acc', f.acc > 8 ? circle(f.lng, f.lat, f.acc) : EMPTY);

    if (rec.add(f)) { setData('live', line(rec.points.filter((q) => q[3] === rec.seg).map((q) => [q[0], q[1]]))); maybeSaveDraft(); }
    renderMeter();
    if (S.follow) camera(false);
    if (S.route) progress(f);
  }

  /* 速度に応じた自動ズーム(境目の前後1.5km/hは切り替えず、3秒続いたら切り替える=地図の揺れ防止) */
  const Z = { band: null, cand: null, since: 0 };
  function autoZoom() {
    if (!S.autoZoom || Date.now() < zoomHoldUntil || !S.pos) return null;
    const k = S.speed * 3.6;
    let b = Z.band == null ? (k < ZOOM_EDGES[0] ? 0 : k < ZOOM_EDGES[1] ? 1 : 2) : Z.band;
    while (b < 2 && k >= ZOOM_EDGES[b] + 1.5) b++;
    while (b > 0 && k < ZOOM_EDGES[b - 1] - 1.5) b--;
    if (Z.band == null) Z.band = b;
    else if (b !== Z.band) {
      if (Z.cand !== b) { Z.cand = b; Z.since = Date.now(); }
      else if (Date.now() - Z.since >= 3000) { Z.band = b; Z.cand = null; }
    } else Z.cand = null;
    return ZOOM_BY_BAND[Z.band];
  }

  function camera(jump, zoom) {
    if (!S.pos) return;
    const h = window.innerHeight;
    const opt = {
      center: S.pos,
      bearing: S.headingUp ? (S.heading != null ? S.heading : map.getBearing()) : 0,
      offset: [0, S.nav ? Math.round(h * 0.18) : 0],
      duration: jump ? 600 : 950, easing: (t) => t, essential: true,
    };
    const az = autoZoom();
    if (az != null) opt.zoom = az; else if (zoom) opt.zoom = zoom;
    map.easeTo(opt);
  }

  /* ---------- 検索(必要な時だけ表示) ---------- */
  function openSearch() { $('top').hidden = false; renderGenres(); }
  function closeSearch() { $('top').hidden = true; $('results').hidden = true; }
  $('btnSearch').onclick = () => { if ($('top').hidden) openSearch(); else closeSearch(); };
  $('closeSearch').onclick = closeSearch;

  let activeGenre = null;
  function chip(label, on, fn) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = label;
    if (on) b.classList.add('on'); b.onclick = fn; return b;
  }
  function renderGenres() {
    const g = $('genres'); g.textContent = '';
    GENRES.forEach((gen) => g.appendChild(chip(gen.label, activeGenre === gen, () => {
      activeGenre = gen; renderGenres();
      if (gen.sub) { renderSub(gen); } else { $('subgenres').hidden = true; genreViaGoogle(gen.label, gen); }
    })));
  }
  let activeSub = null;
  function renderSub(gen) {
    const s = $('subgenres'); s.hidden = false; s.textContent = '';
    gen.sub.forEach((sub) => s.appendChild(chip(sub.label, activeSub === sub, () => {
      activeSub = sub; renderSub(gen); genreViaGoogle(sub.label === 'すべて' ? '飲食店' : sub.label, sub);
    })));
  }

  function origin() { return S.pos || [map.getCenter().lng, map.getCenter().lat]; }

  function showResults(items, emptyMsg, note) {
    const box = $('results'); box.hidden = false; box.textContent = '';
    if (note) { const n = document.createElement('div'); n.className = 'msg'; n.style.fontSize = '13px'; n.textContent = note; box.appendChild(n); }
    if (!items.length) { const d = document.createElement('div'); d.className = 'msg'; d.textContent = emptyMsg; box.appendChild(d); return; }
    const o = origin();
    items.forEach((it) => { it.d = C.dist(o, [it.lng, it.lat]); });
    items.sort((a, b) => a.d - b.d); // 近い順
    for (const it of items.slice(0, 20)) {
      const b = document.createElement('button'); b.type = 'button';
      const nm = document.createElement('span'); nm.className = 'nm';
      const t = document.createElement('b'); t.textContent = it.name;
      const s = document.createElement('small'); s.textContent = it.sub || '';
      nm.append(t, s);
      const k = document.createElement('span'); k.className = 'km'; k.textContent = C.fmtDist(it.d);
      b.append(nm, k);
      b.onclick = () => { closeSearch(); setDest({ lng: it.lng, lat: it.lat, name: it.name }); };
      box.appendChild(b);
    }
  }
  function busy(msg) { const box = $('results'); box.hidden = false; box.textContent = ''; const d = document.createElement('div'); d.className = 'msg'; d.textContent = msg; box.appendChild(d); }

  // 名前・住所で検索(検索ボタンを押した時だけ通信)
  $('search').addEventListener('submit', async (e) => {
    e.preventDefault();
    const q = $('q').value.trim(); if (!q) return;
    $('q').blur(); activeGenre = null; activeSub = null; renderGenres(); $('subgenres').hidden = true;
    const o = origin();
    const u = new URL(NOMINATIM);
    u.search = new URLSearchParams({ q: q, format: 'jsonv2', limit: '20', countrycodes: 'jp', 'accept-language': 'ja',
      viewbox: [o[0] - 0.3, o[1] + 0.25, o[0] + 0.3, o[1] - 0.25].join(',') });
    busy('検索中…');
    try {
      addStat('api', 1);
      const list = await apiJson(u.toString());
      showResults(list.map((it) => ({
        lng: +it.lon, lat: +it.lat, name: it.name || it.display_name.split(',')[0],
        sub: it.display_name.split(',').slice(1, 4).join(',').trim(),
      })), '見つかりませんでした。別の言い方で試してください');
    } catch (err) { busy('検索できませんでした(' + err.message + ')。通信状況を確認してください'); window.__errs && window.__errs.push('search: ' + err.message); }
  });

  /* ---------- ジャンル検索:Googleマップで探して「共有」で戻ってくる ---------- */
  function gmapsUrl(q) {
    const o = origin();
    if (NATIVE) return 'geo:' + o[1].toFixed(6) + ',' + o[0].toFixed(6) + '?q=' + encodeURIComponent(q);
    return 'https://www.google.com/maps/search/' + encodeURIComponent(q) + '/@' + o[1].toFixed(6) + ',' + o[0].toFixed(6) + ',15z';
  }
  async function openGoogleMaps(q) {
    if (AppLauncher) {
      try { await AppLauncher.openUrl({ url: gmapsUrl(q) }); return true; } catch (e) {}
      try { await AppLauncher.openUrl({ url: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q) }); return true; } catch (e) {}
      toast('Googleマップを開けませんでした'); return false;
    }
    window.open(gmapsUrl(q), '_blank'); return true;
  }
  function genreViaGoogle(label, def) {
    const q = def.gq || label;
    const box = $('results'); box.hidden = false; box.textContent = '';
    const card = document.createElement('div'); card.className = 'gcard';
    const t = document.createElement('p');
    t.textContent = 'Googleマップで「' + q + '」を開きます。お店を選んだら「共有」→「自転車ナビで案内」を押すと、ここに戻って行き先に設定できます。';
    const row = document.createElement('div'); row.className = 'row';
    const b1 = document.createElement('button'); b1.className = 'pri'; b1.textContent = 'Googleマップを開く'; b1.onclick = () => openGoogleMaps(q);
    const b2 = document.createElement('button'); b2.textContent = 'アプリ内で検索(予備)'; b2.onclick = () => genreSearch(label, def.q, def.nq);
    row.append(b1, b2); card.append(t, row); box.appendChild(card);
    openGoogleMaps(q);
  }

  /* ---------- 共有された場所を行き先にする ---------- */
  const BROWSER_UA = 'Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36';
  // 短縮リンクの転送先 URL(HEAD なのでページ本体は読まない=通信が少ない)
  async function resolveFinalUrl(url) {
    if (!NativeHttp) return url;
    try {
      const r = await NativeHttp.request({ url: url, method: 'HEAD', headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'ja' }, connectTimeout: 8000, readTimeout: 10000 });
      return (r && r.url) ? String(r.url) : url;
    } catch (e) { window.__errs && window.__errs.push('share-head: ' + e.message); return url; }
  }
  // 転送先ページの中身(座標が URL に無い時だけ、1回読む)
  async function fetchPage(url) {
    if (!NativeHttp) return { url: url, html: '' };
    const r = await NativeHttp.request({ url: url, method: 'GET', responseType: 'text', headers: { 'User-Agent': BROWSER_UA, 'Accept-Language': 'ja' }, connectTimeout: 8000, readTimeout: 15000 });
    const html = typeof r.data === 'string' ? r.data : '';
    addStat('net', html.length);
    return { url: r.url ? String(r.url) : url, html: html };
  }
  async function geocodeAddress(addr) { // 国土地理院の住所検索(日本の住所に強い)
    addStat('api', 1);
    const j = await apiJson('https://msearch.gsi.go.jp/address-search/AddressSearch?q=' + encodeURIComponent(addr));
    if (Array.isArray(j) && j.length && j[0].geometry) { const c = j[0].geometry.coordinates; return { lng: +c[0], lat: +c[1] }; }
    return null;
  }
  async function searchNameNear(name) {
    const o = origin();
    const u = new URL(NOMINATIM);
    u.search = new URLSearchParams({ q: name, format: 'jsonv2', limit: '1', countrycodes: 'jp', bounded: '1', viewbox: [o[0] - 0.1, o[1] + 0.08, o[0] + 0.1, o[1] - 0.08].join(',') });
    addStat('api', 1);
    const l = await apiJson(u.toString());
    return l.length ? { lng: +l[0].lon, lat: +l[0].lat } : null;
  }
  async function handleShared(text, subject) {
    if (S.nav) { toast('案内中は行き先を変えられません。案内を終了してから、もう一度共有してください', 5000); return; }
    closeSearch();
    const info = SC.parse(text, subject);
    let c = info.coords, how = '', fin = '';
    toast('共有された場所を読み取っています…', 3000);
    const absorb = (url) => { // 転送先 URL から店名・住所を補う
      const q = SC.queryFromUrl(url), pl = SC.placeFromUrl(url);
      if (!info.address) info.address = (q && SC.addressFrom(q)) || pl.address;
      if (info.name === '共有された場所') info.name = pl.name || (q ? q.split(/,\s*/)[0] : '') || info.name;
    };
    try {
      if (!c && info.url && /^https?:/.test(info.url)) {
        fin = await resolveFinalUrl(info.url);
        c = SC.coordsFromUrl(fin);
        absorb(fin);
        if (!c && info.address) { // 住所が分かれば先に住所検索(ページを読むより通信が少ない)
          try {
            c = await geocodeAddress(info.address);
            if (c) { how = '住所から位置を求めました(数十m程度ずれることがあります)'; if (info.name === '共有された場所') info.name = info.address; }
          } catch (e) { window.__errs && window.__errs.push('gsi: ' + e.message); }
        }
        if (!c) { // URL に座標が無い:ページの中身から探す
          const pg = await fetchPage(fin);
          if (pg.url) { fin = pg.url; if (!c) c = SC.coordsFromUrl(fin); absorb(fin); }
          if (!c) c = SC.coordsFromHtml(pg.html);
          if (info.name === '共有された場所') info.name = SC.titleFromHtml(pg.html) || info.name;
          if (c && !how) how = '共有リンクのページから位置を読み取りました。ピンの位置を確かめてください';
        }
      }
      if (!c && info.address) { c = await geocodeAddress(info.address); if (c) how = '住所から位置を求めました(数十m程度ずれることがあります)'; }
      if (!c && info.name && info.name !== '共有された場所') { c = await searchNameNear(info.name); if (c) how = '店名から位置を求めました。地図で場所を確かめてください'; }
    } catch (e) { window.__errs && window.__errs.push('share: ' + e.message); }
    if (!c) {
      window.__errs && window.__errs.push('share-fail: ' + String(text).slice(0, 80) + ' -> ' + String(fin).slice(0, 160));
      dialog('場所を読み取れませんでした', '共有された内容から位置が分かりませんでした。お手数ですが、地図を長押しして行き先を決めてください。\n\n受け取った内容:' + String(text).slice(0, 160) +
        (fin && fin !== info.url ? '\n転送先:' + String(fin).slice(0, 200) : '') + (info.name !== '共有された場所' ? '\n店名:' + info.name : ''), [['閉じる', '', null]]);
      return;
    }
    S.follow = false; renderLocate();
    map.jumpTo({ center: [c.lng, c.lat], zoom: 17, bearing: 0 });
    askPick({ lng: c.lng, lat: c.lat }, info.name, how);
  }
  async function checkShared() {
    if (!ShareIn) return;
    try { const r = await ShareIn.getPending(); if (r && r.text) handleShared(r.text, r.subject); } catch (e) {}
  }

  // Overpass:前回つながったサーバーから順に試す
  async function overpass(body) {
    if (Date.now() < ls.get('ovpDownUntil', 0)) throw new Error('ジャンル検索のサーバーが停止中');
    const start = ls.get('ovpIdx', 0) % OVERPASS_URLS.length;
    const errs = [];
    for (let k = 0; k < OVERPASS_URLS.length; k++) {
      const i = (start + k) % OVERPASS_URLS.length, url = OVERPASS_URLS[i];
      try {
        const j = await apiJson(url, { method: 'POST', data: 'data=' + encodeURIComponent(body), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, connectTimeout: 8000, readTimeout: 25000 });
        if (!j || !Array.isArray(j.elements)) throw new Error('応答の形式が不正');
        ls.set('ovpIdx', i);
        return j;
      } catch (e) {
        errs.push(new URL(url).hostname + ': ' + String(e.message).slice(0, 60));
        if (k + 1 < OVERPASS_URLS.length) busy('別のサーバーで検索しています…(' + (k + 2) + '/' + OVERPASS_URLS.length + ')');
      }
    }
    ls.set('ovpDownUntil', Date.now() + 5 * 60000); // 全滅なら5分間は予備の方法をすぐ使う
    window.__errs && window.__errs.push('overpass: ' + errs.join(' / '));
    throw new Error('ジャンル検索のサーバーにつながりません');
  }
  // 予備:Nominatim で周辺(約3km四方)を検索
  async function genreFallback(label, nq, o) {
    const u = new URL(NOMINATIM);
    u.search = new URLSearchParams({ q: nq, format: 'jsonv2', limit: '40', countrycodes: 'jp', 'accept-language': 'ja', bounded: '1',
      viewbox: [o[0] - 0.035, o[1] + 0.028, o[0] + 0.035, o[1] - 0.028].join(',') });
    addStat('api', 1);
    const list = await apiJson(u.toString());
    return list.map((it) => ({ lng: +it.lon, lat: +it.lat, name: it.name || it.display_name.split(',')[0], sub: label + ' ・ ' + it.display_name.split(',').slice(1, 3).join(',').trim() }));
  }

  // ジャンルで周辺検索(まず半径1km、少なければ3kmに広げる=通信量を抑える)
  async function genreSearch(label, parts, nq) {
    const o = origin();
    busy(label + 'を周辺で検索中…');
    try {
      let items = [];
      for (const r of [1000, 3000]) {
        const body = '[out:json][timeout:20];(' + parts.map((p) => p + '(around:' + r + ',' + o[1].toFixed(5) + ',' + o[0].toFixed(5) + ');').join('') + ');out tags center;';
        addStat('api', 1);
        const j = await overpass(body);
        const seen = new Set();
        items = (j.elements || []).map((el) => {
          const tg = el.tags || {}, lat = el.lat != null ? el.lat : el.center && el.center.lat, lng = el.lon != null ? el.lon : el.center && el.center.lon;
          if (lat == null || seen.has(el.type + el.id)) return null;
          seen.add(el.type + el.id);
          const brand = tg['brand:ja'] || tg.brand || '';
          return { lng: lng, lat: lat, name: tg['name:ja'] || tg.name || brand || label + '(名称なし)', sub: [label, tg['addr:city'], tg['addr:quarter'] || tg['addr:neighbourhood']].filter(Boolean).join(' ・ ') };
        }).filter(Boolean);
        if (items.length >= 5) break;
      }
      showResults(items, '半径3km以内に見つかりませんでした');
    } catch (err) {
      if (nq) {
        try {
          busy('ジャンル検索のサーバーが混雑しているため、予備の方法で検索しています…');
          const items = await genreFallback(label, nq, o);
          showResults(items, '周辺に見つかりませんでした', '※ジャンル検索のサーバーが混雑中のため、予備の方法で検索しました(件数が少ないことがあります)');
          return;
        } catch (e2) { window.__errs && window.__errs.push('genre-fallback: ' + e2.message); }
      }
      busy('検索できませんでした(' + err.message + ')。少し待って再度お試しください');
    }
  }
  map.on('click', () => { $('results').hidden = true; });

  /* 最近の行き先(再検索の通信を省く) */
  function renderRecents() {
    const box = $('recents'); box.textContent = '';
    for (const d of ls.get('recents', [])) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = d.name;
      b.onclick = () => setDest(d); box.appendChild(b);
    }
  }
  function addRecent(d) {
    const list = ls.get('recents', []).filter((x) => C.dist([x.lng, x.lat], [d.lng, d.lat]) > 30);
    list.unshift({ name: d.name, lng: d.lng, lat: d.lat });
    ls.set('recents', list.slice(0, 6));
  }

  /* ---------- ② ルート案内 ---------- */
  async function fetchRoute(from, to) {
    const url = OSRM + from[0].toFixed(6) + ',' + from[1].toFixed(6) + ';' + to[0].toFixed(6) + ',' + to[1].toFixed(6) +
      '?overview=full&geometries=polyline&steps=true&alternatives=false';
    addStat('api', 1);
    const j = await apiJson(url);
    if (j.code !== 'Ok' || !j.routes || !j.routes.length) throw new Error(j.code || 'NoRoute');
    const r = j.routes[0];
    return {
      geometry: r.geometry, distance: r.distance, duration: r.duration,
      legs: r.legs.map((l) => ({ steps: l.steps.map((s) => ({ name: s.name, maneuver: { location: s.maneuver.location, type: s.maneuver.type, modifier: s.maneuver.modifier, exit: s.maneuver.exit } })) })),
    };
  }

  async function setDest(d) {
    const from = origin();
    if (!S.pos) toast('現在地が未取得のため、地図の中心から検索します', 2500);
    else toast('ルートを検索しています…', 1500);
    try {
      const raw = await fetchRoute(from, [d.lng, d.lat]);
      setRoute(raw, d, true); addRecent(d); setSheet('preview');
    } catch (err) { toast('ルートが見つかりませんでした(' + err.message + ')'); }
  }

  function setRoute(raw, dest, fit) {
    S.raw = raw; S.dest = dest; S.route = C.buildRoute(raw); S.hint = 0; S.offCount = 0; S.spoken = {};
    ls.set('route', { raw: raw, dest: dest });
    setData('route', line(S.route.coords));
    if (!destMarker) destMarker = new maplibregl.Marker({ color: '#d93a1e' });
    destMarker.setLngLat([dest.lng, dest.lat]).addTo(map);
    $('pvName').textContent = dest.name;
    $('pvDist').textContent = C.fmtDist(S.route.total);
    $('pvTime').textContent = mins(S.route.duration);
    if (fit) fitCoords(S.route.coords);
  }
  function fitCoords(coords) {
    const b = new maplibregl.LngLatBounds(); coords.forEach((c) => b.extend(c));
    S.follow = false; renderLocate();
    map.fitBounds(b, { padding: { top: 120, bottom: 240, left: 40, right: 90 }, bearing: 0, duration: 700, maxZoom: 17 });
  }
  function clearRoute() {
    S.route = null; S.raw = null; S.dest = null; ls.del('route');
    setData('route', EMPTY); if (destMarker) destMarker.remove();
  }

  function progress(f) {
    const r = S.route;
    const pr = C.project(r, S.pos, S.hint);
    S.hint = pr.idx;
    if (f.acc <= 60 && pr.off > Math.max(35, f.acc * 1.2)) S.offCount++; else S.offCount = 0;
    if (!S.nav) return;
    const remain = Math.max(0, r.total - pr.s);
    const up = C.upcoming(r, pr.s);
    $('bDist').textContent = C.fmtDist(up.dist);
    $('bText').textContent = C.text(up.step);
    $('bName').textContent = up.step.name || '';
    drawArrow(C.angle(up.step));
    $('nRemain').textContent = C.fmtDist(remain);
    $('nEta').textContent = hhmm(new Date(Date.now() + remain / Math.max(2, r.distance / r.duration) * 1000));
    const k = up.index, prevAt = k > 0 ? r.steps[k - 1].at : 0;
    if (up.step.type !== 'arrive') {
      if (up.dist <= 300 && up.dist > 120 && !S.spoken[k + 'f'] && up.step.at - prevAt > 200) {
        S.spoken[k + 'f'] = 1;
        speak(C.voiceDist(up.dist) + '先、' + C.text(up.step) + 'です' + (up.step.name ? '。' + up.step.name + 'に入ります' : ''));
      }
      if (up.dist <= 120) S.spoken[k + 'f'] = 1;
      if (up.dist <= 60 && !S.spoken[k + 'n']) { S.spoken[k + 'n'] = 1; speak('まもなく、' + C.text(up.step) + 'です'); }
    }
    if (remain < 25) { arrive(); return; }
    if (S.offCount >= 3 && !S.rerouting && Date.now() - S.lastReroute > 20000 && !S.demo) reroute();
  }
  async function reroute() {
    S.rerouting = true; S.lastReroute = Date.now();
    speak('ルートを再検索します');
    try { setRoute(await fetchRoute(S.pos, [S.dest.lng, S.dest.lat]), S.dest, false); }
    catch (e) { toast('再検索できませんでした。表示中のルートで案内を続けます'); }
    S.rerouting = false;
  }
  function drawArrow(a) {
    const svg = $('bArrow');
    if (a == null) { svg.innerHTML = '<circle cx="50" cy="50" r="22" fill="none" stroke="#fff" stroke-width="10"/><circle cx="50" cy="50" r="8" fill="#fff"/>'; return; }
    const r = a * Math.PI / 180, ex = 50 + 34 * Math.sin(r), ey = 46 - 34 * Math.cos(r);
    const hx = Math.sin(r), hy = -Math.cos(r), px = -hy, py = hx;
    const tip = [ex + hx * 10, ey + hy * 10], l = [ex + px * 13, ey + py * 13], rr = [ex - px * 13, ey - py * 13];
    const path = Math.abs(a) === 180 ? 'M38 92 V36 a14 14 0 0 1 28 0 V60' : 'M50 94 V50 L' + ex.toFixed(1) + ' ' + ey.toFixed(1);
    const head = Math.abs(a) === 180 ? '66,74 54,58 78,58' : [tip, l, rr].map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    svg.innerHTML = '<path d="' + path + '" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"/><polygon points="' + head + '" fill="#fff"/>';
  }
  function startNav() {
    if (!S.route) return;
    unlockVoice(); closeSearch();
    S.nav = true; S.follow = true; S.spoken = {}; S.offCount = 0;
    if (!S.tracking && !S.demo) startTracking();
    setSheet('nav'); renderLocate(); applyAwake();
    speak('案内を開始します');
    if (S.pos) { camera(true, 17); progress({ acc: S.acc }); }
  }
  function stopNav(msg) {
    S.nav = false; stopDemo(); clearRoute(); setSheet('idle'); applyAwake();
    if (msg) toast(msg);
    if (S.pos) { S.follow = true; camera(true, 16); }
    renderLocate(); renderMeter();
  }
  function arrive() { speak('目的地に到着しました。おつかれさまでした'); stopNav('目的地に到着しました'); }

  /* デモ走行(室内での確認用。速度を時速4〜29kmで変化させるので自動ズームも確認できる) */
  function startDemo() {
    if (!S.route) return;
    let s = 0;
    S.demo = setInterval(() => {
      const v = 4.5 + 3.5 * Math.sin(s / 150);
      s += v;
      const q = C.pointAt(S.route, s);
      onFix({ lng: q.p[0], lat: q.p[1], acc: 5, speed: v, heading: q.bearing, t: Date.now() });
      if (s > S.route.total + 10) stopDemo();
    }, 1000);
    startNav();
  }
  function stopDemo() { if (S.demo) { clearInterval(S.demo); S.demo = null; } }

  /* ---------- 速度メーターと走行記録 ---------- */
  function renderMeter() {
    $('meter').hidden = !(S.tracking || S.demo || rec.state !== 'idle');
    $('mSpeed').textContent = Math.round(S.speed * 3.6);
    const st = rec.stats(Date.now());
    $('mRec').hidden = rec.state === 'idle';
    $('mState').textContent = rec.state === 'paused' ? 'Ⅱ 一時停止中' : '● 記録中';
    $('mState').classList.toggle('p', rec.state === 'paused');
    $('mDist').textContent = km(st.dist) + ' km';
    $('mTime').textContent = RC.fmtDur(st.moving);
    $('btnRec').classList.toggle('live', rec.state !== 'idle');
    if (!$('mdRec').hidden) renderRecPanel(false);
  }
  setInterval(() => { if (rec.state !== 'idle') renderMeter(); }, 1000);

  function renderRecPanel(withList) {
    const st = rec.stats(Date.now());
    $('rDist').textContent = km(st.dist);
    $('rTime').textContent = RC.fmtDur(st.moving);
    $('rAvg').textContent = kmh(st.avg);
    $('rMore').textContent = rec.state === 'idle' ? '記録を開始すると、距離・走行時間(停止中を除く)・平均/最高速度を測ります。' :
      '最高 ' + kmh(st.max) + ' km/h ・ 開始から ' + RC.fmtDur(st.elapsed) + ' ・ 記録点 ' + rec.points.length;
    $('recIdle').hidden = rec.state !== 'idle';
    $('recLive').hidden = rec.state === 'idle';
    $('recDiscardRow').hidden = rec.state === 'idle';
    $('recPause').textContent = rec.state === 'paused' ? '再開' : '一時停止';
    if (withList) renderTrackList();
  }
  $('btnRec').onclick = () => { renderRecPanel(true); $('mdRec').hidden = false; };
  $('recStart').onclick = () => {
    rec.start(Date.now()); setData('live', EMPTY);
    if (!S.tracking && !S.demo) startTracking();
    applyAwake(); saveDraft(); renderMeter(); renderRecPanel(false);
    $('mdRec').hidden = true; toast('記録を開始しました', 1500);
  };
  $('recPause').onclick = () => {
    if (rec.state === 'rec') { rec.pause(); toast('一時停止しました', 1500); } else { rec.resume(); toast('記録を再開しました', 1500); }
    saveDraft(); renderMeter(); renderRecPanel(false);
  };
  $('recStop').onclick = async () => {
    const tr = rec.toTrack(Date.now());
    if (tr.points.length < 2) { toast('記録が短すぎるため保存しませんでした'); }
    else {
      try {
        await DB.put(tr);
        if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); // 端末に消されにくくする
        toast('保存しました:' + km(tr.dist) + ' km / ' + RC.fmtDur(tr.moving));
      } catch (e) { toast('保存できませんでした:' + e.message); return; }
    }
    rec.reset(); setData('live', EMPTY); DB.kvDel('draft').catch(() => {});
    renderMeter(); renderRecPanel(true); applyAwake();
  };
  let discardArmed = 0;
  $('recDiscard').onclick = () => {
    if (Date.now() - discardArmed > 3000) { discardArmed = Date.now(); $('recDiscard').textContent = 'もう一度押すと破棄します'; setTimeout(() => { $('recDiscard').textContent = '保存せずに破棄'; }, 3000); return; }
    rec.reset(); setData('live', EMPTY); DB.kvDel('draft').catch(() => {});
    $('recDiscard').textContent = '保存せずに破棄'; renderMeter(); renderRecPanel(false); toast('記録を破棄しました');
  };

  /* 記録中のデータを定期的に端末へ退避(アプリが閉じても続きから再開できる) */
  let lastDraft = 0;
  function maybeSaveDraft() { if (Date.now() - lastDraft > 10000) saveDraft(); }
  function saveDraft() {
    if (rec.state === 'idle') return;
    lastDraft = Date.now();
    DB.kvSet('draft', JSON.parse(JSON.stringify(rec))).catch(() => {});
  }
  async function restoreDraft() {
    try {
      const d = await DB.kvGet('draft');
      if (!d || d.state === 'idle' || !d.startAt) return;
      Object.assign(rec, d); rec.pause();
      const lastSeg = rec.points.length ? rec.points[rec.points.length - 1][3] : -1;
      setData('live', line(rec.points.filter((q) => q[3] === lastSeg).map((q) => [q[0], q[1]])));
      renderMeter(); toast('前回の記録を一時停止の状態で復元しました。記録ボタンから再開できます', 5000);
    } catch (e) {}
  }

  /* 保存した記録の一覧 */
  async function renderTrackList() {
    const box = $('trackList'); box.textContent = '';
    let list = [];
    try { list = await DB.all(); } catch (e) { box.textContent = '記録を読み込めませんでした'; return; }
    if (!list.length) { const p = document.createElement('p'); p.className = 'empty'; p.textContent = 'まだ記録はありません'; box.appendChild(p); return; }
    list.sort((a, b) => b.start - a.start);
    for (const t of list) {
      const el = document.createElement('div'); el.className = 'trk';
      const p = document.createElement('p');
      const b = document.createElement('b'); b.textContent = dateLabel(t.start);
      const s = document.createElement('small');
      s.textContent = km(t.dist) + ' km ・ ' + RC.fmtDur(t.moving) + ' ・ 平均 ' + kmh(t.avg) + ' km/h ・ 最高 ' + kmh(t.max) + ' km/h';
      p.append(b, s);
      const row = document.createElement('div'); row.className = 'row';
      const bShow = document.createElement('button'); bShow.textContent = '地図に表示'; bShow.className = 'pri';
      bShow.onclick = () => showTrack(t);
      const bGpx = document.createElement('button'); bGpx.textContent = 'GPXで書き出し';
      bGpx.onclick = () => exportGPX(t);
      const bDel = document.createElement('button'); bDel.textContent = '削除';
      let armed = 0;
      bDel.onclick = async () => {
        if (Date.now() - armed > 3000) { armed = Date.now(); bDel.textContent = 'もう一度で削除'; bDel.className = 'warn'; setTimeout(() => { bDel.textContent = '削除'; bDel.className = ''; }, 3000); return; }
        await DB.del(t.id).catch(() => {}); renderTrackList(); toast('削除しました', 1500);
      };
      row.append(bShow, bGpx, bDel);
      el.append(p, row); box.appendChild(el);
    }
  }
  function showTrack(t) {
    const coords = t.points.map((q) => [q[0], q[1]]);
    setData('track', { type: 'FeatureCollection', features: splitSegs(t.points).map(line) });
    $('trackLabel').textContent = dateLabel(t.start) + ' ・ ' + km(t.dist) + ' km';
    $('trackBar').hidden = false; $('mdRec').hidden = true;
    fitCoords(coords); setSheet(S.sheet);
  }
  function splitSegs(points) {
    const segs = [];
    for (const q of points) { if (!segs.length || segs[segs.length - 1].seg !== q[3]) segs.push({ seg: q[3], c: [] }); segs[segs.length - 1].c.push([q[0], q[1]]); }
    return segs.filter((s) => s.c.length > 1).map((s) => s.c);
  }
  $('trackClose').onclick = () => { setData('track', EMPTY); $('trackBar').hidden = true; setSheet(S.sheet); };

  async function exportGPX(t) {
    const d = new Date(t.start);
    const pad = (n) => String(n).padStart(2, '0');
    const fname = 'ride-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + '.gpx';
    const xml = RC.toGPX(t, '自転車 ' + dateLabel(t.start));
    if (NATIVE) {
      try {
        const w = await FS.writeFile({ path: fname, data: xml, directory: 'CACHE', encoding: 'utf8' });
        await ShareP.share({ title: fname, files: [w.uri], dialogTitle: 'GPXを保存・共有' });
      } catch (e) { if (!/cancel/i.test(String(e && e.message))) toast('書き出せませんでした:' + (e.message || e)); }
      return;
    }
    const blob = new Blob([xml], { type: 'application/gpx+xml' });
    try {
      const file = new File([blob], fname, { type: 'application/gpx+xml' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: fname }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = fname;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(fname + ' を書き出しました', 2500);
  }

  /* ---------- 下部パネル ---------- */
  function setSheet(name) {
    S.sheet = name;
    document.querySelectorAll('#sheet [data-s]').forEach((el) => { el.hidden = el.dataset.s !== name; });
    $('banner').hidden = name !== 'nav';
    $('btnSearch').hidden = name === 'nav';
    if (name === 'nav') closeSearch();
    if (name === 'idle') renderRecents();
    requestAnimationFrame(() => document.documentElement.style.setProperty('--sheet', $('sheet').offsetHeight + 'px'));
  }
  $('go').onclick = startNav;
  $('demo').onclick = startDemo;
  $('cancel').onclick = () => { clearRoute(); setSheet('idle'); };
  $('stop').onclick = () => stopNav();

  /* ---------- 設定と通信量 ---------- */
  function renderToggles() {
    for (const [id, on] of [['tgVoice', S.voice], ['tgZoom', S.autoZoom], ['tgAwake', S.awakeNav]]) { $(id).textContent = on ? 'オン' : 'オフ'; $(id).className = on ? 'pri' : ''; }
  }
  $('tgVoice').onclick = () => { S.voice = !S.voice; ls.set('voice', S.voice); renderToggles(); if (S.voice) { unlockVoice(); speak('音声案内オン'); } else if ('speechSynthesis' in window) speechSynthesis.cancel(); };
  $('tgZoom').onclick = () => { S.autoZoom = !S.autoZoom; ls.set('autoZoom', S.autoZoom); Z.band = null; renderToggles(); };
  $('tgAwake').onclick = () => { S.awakeNav = !S.awakeNav; ls.set('awakeNav', S.awakeNav); renderToggles(); applyAwake(); };

  async function getTileTemplate() {
    const srcs = map.getStyle().sources;
    for (const id in srcs) {
      const s = srcs[id];
      if (s.type === 'vector' && s.tiles && s.tiles[0]) return s.tiles[0].replace(/^cache:\/\//, 'https://');
    }
    throw new Error('地図の読み込みが終わってから、もう一度お試しください');
  }
  function routeTiles() {
    const set = new Set();
    const add = (z, pad) => C.tilesForRoute(S.route.coords, z, pad).forEach((t) => set.add(t));
    add(14, 400); add(13, 800); add(12, 1500); add(10, 4000); // 自動ズームの縮小時に使う範囲も含める
    return [...set];
  }
  $('dataChip').onclick = () => {
    renderStats(); renderToggles();
    const d = $('diag');
    if (d) d.textContent = (window.__errs && window.__errs.length) ? window.__errs.slice(-8).join('\n') : 'エラーはありません';
    if (!S.route) $('preInfo').textContent = '先にルートを決めると、その周辺の地図を保存できます。';
    else { const n = routeTiles().length; $('preInfo').textContent = 'ルート周辺の地図:約' + n + '枚(目安 ' + fmtBytes(n * 30 * 1024) + ')。Wi-Fi接続中に保存すると、走行中の通信を減らせます。'; }
    $('mdSet').hidden = false;
  };
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => { if (e.target === m || e.target.hasAttribute('data-close')) m.hidden = true; });
  });
  $('btnPre').onclick = async () => {
    if (!S.route) { toast('先に行き先を決めてください'); return; }
    if (!(await openCache())) { toast('この端末では地図を保存できません'); return; }
    const btn = $('btnPre'); btn.disabled = true;
    try {
      const tpl = await getTileTemplate();
      const urls = routeTiles().map((t) => { const [z, x, y] = t.split('/'); return tpl.replace('{z}', z).replace('{x}', x).replace('{y}', y); });
      const cache = await openCache();
      let done = 0, got = 0, i = 0;
      const worker = async () => {
        while (i < urls.length) {
          const u = urls[i++];
          try {
            if (!(await cache.match(u))) { await cachedGet(u); got++; }
          } catch (e) {}
          done++; btn.textContent = '保存中 ' + done + '/' + urls.length;
        }
      };
      await Promise.all([worker(), worker(), worker(), worker()]);
      toast('保存しました(新規 ' + got + '枚・保存済み ' + (urls.length - got) + '枚)');
    } catch (e) { toast('保存できませんでした:' + e.message); }
    btn.disabled = false; btn.textContent = 'ルート周辺の地図を保存';
  };
  $('btnClear').onclick = async () => {
    try { await caches.delete(MAP_CACHE); cachePromise = null; Object.keys(localStorage).filter((k) => k.startsWith('meta:')).forEach((k) => ls.del(k)); toast('保存した地図を削除しました'); } catch (e) {}
  };

  /* ---------- 汎用ダイアログ ---------- */
  function dialog(title, body, buttons) {
    $('msgTitle').textContent = title; $('msgBody').textContent = body;
    const row = $('msgBtns'); row.textContent = '';
    for (const [label, cls, fn] of buttons) {
      const b = document.createElement('button'); b.textContent = label; if (cls) b.className = cls;
      b.onclick = () => { $('mdMsg').hidden = true; if (fn) fn(); };
      row.appendChild(b);
    }
    $('mdMsg').hidden = false;
  }

  /* ---------- アプリの更新確認(GitHub のリリースを見る。6時間に1回まで) ---------- */
  let curBuild = 0;
  async function checkUpdate(manual) {
    if (!NATIVE) { if (manual) toast('ブラウザ版では使えません'); return; }
    if (!manual && Date.now() - ls.get('updChk', 0) < 6 * 3600000) { renderUpdate(); return; }
    ls.set('updChk', Date.now());
    try {
      const j = await apiJson('https://api.github.com/repos/' + REPO + '/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
      const n = parseInt(String(j.tag_name || '').replace(/\D/g, ''), 10) || 0;
      const apk = (j.assets || []).find((a) => /\.apk$/i.test(a.name));
      S.update = n > curBuild && apk ? { n: n, url: apk.browser_download_url } : null;
      ls.set('update', S.update);
      renderUpdate();
      if (manual) toast(S.update ? '新しい版(ビルド' + n + ')があります' : '最新版です(ビルド' + curBuild + ')');
    } catch (e) { if (manual) toast('更新を確認できませんでした'); }
  }
  function renderUpdate() {
    if (!S.update) S.update = ls.get('update', null);
    if (S.update && S.update.n <= curBuild) S.update = null;
    $('verInfo').textContent = 'このアプリ:ビルド ' + (curBuild || '-') + (S.update ? ' → 新しい版:ビルド ' + S.update.n : '');
    $('btnUpdGo').hidden = !S.update;
    $('updBar').hidden = !S.update;
    if (S.update) $('updText').textContent = '新しい版(ビルド' + S.update.n + ')があります';
  }
  function goUpdate() {
    if (!S.update) return;
    dialog('新しい版に更新', 'ブラウザでアプリのファイルをダウンロードします。ダウンロードが終わったら通知(または画面下の表示)をタップし、「更新」を押してください。走行記録はそのまま引き継がれます。',
      [['ダウンロード', 'pri', () => BrowserP.open({ url: S.update.url })], ['あとで', '', null]]);
  }
  $('btnUpd').onclick = () => checkUpdate(true);
  $('btnUpdGo').onclick = goUpdate;
  $('updGo').onclick = goUpdate;

  /* ---------- 起動 ---------- */
  renderLocate(); renderToggles(); renderMeter(); setSheet('idle');
  window.addEventListener('resize', () => document.documentElement.style.setProperty('--sheet', $('sheet').offsetHeight + 'px'));
  if (NATIVE && AppP) {
    startTracking(); // アプリを開いたらすぐ現在地の追従を始める(優先度①)
    if (ShareIn) {
      Promise.resolve(ShareIn.addListener('shared', () => checkShared())).catch(() => {});
      map.once('idle', () => checkShared());
      setTimeout(checkShared, 4000);
    }
    AppP.getInfo().then((i) => { curBuild = parseInt(i.build, 10) || 0; renderUpdate(); checkUpdate(false); }).catch(() => {});
    // 案内も記録もしていない時は、アプリを閉じたら位置情報を止めて電池を節約
    Promise.resolve(AppP.addListener('appStateChange', (st) => {
      if (!st.isActive) {
        saveDraft();
        if (!S.nav && rec.state === 'idle' && S.tracking) { S.resumeTracking = true; stopTracking(); }
      } else {
        if (S.resumeTracking) { S.resumeTracking = false; startTracking(); }
        applyAwake(); checkUpdate(false);
      }
    })).catch(() => {});
    // Android の戻るボタン:開いている画面を順に閉じ、最後はアプリを背面へ
    Promise.resolve(AppP.addListener('backButton', () => {
      const open = [...document.querySelectorAll('.modal')].find((m) => !m.hidden);
      if (open) { open.hidden = true; return; }
      if (!$('top').hidden) { closeSearch(); return; }
      if (S.sheet === 'pick') { clearPick(); setSheet('idle'); return; }
      AppP.minimizeApp();
    })).catch(() => {});
  } else {
    if (NATIVE) startTracking();
    try {
      navigator.permissions.query({ name: 'geolocation' }).then((p) => { if (p.state === 'granted') startTracking(); }).catch(() => {});
    } catch (e) {}
  }
}
}

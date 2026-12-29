/* =====================================================================
   보석 십자수 — 반짝이는 보석으로 그리는 그림
   숫자를 누르면 이어진 같은 번호에 보석이 땅땅땅 박힌다.
   빌드 없음, 로그인 없음. localStorage + IndexedDB 에 도안별 진행을 저장.
   ===================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------ 상수 */
  var CELL = 64;                    // 오프스크린 보드 1칸 픽셀
  var MAX_ZOOM = 2.4;
  var FIT_MARGIN = 0.97;
  var MIN_CELL_PX = 26;             // 처음 열 때 한 칸 최소 크기
  var LS_PROGRESS = 'gs.progress.v1';
  var LS_SETTINGS = 'gs.settings.v1';
  var LS_BACKUP = 'gs.progress.v1.bak';
  var LS_LEGACY = 'gs.progress.v1.legacy';
  var IDB_NAME = 'gem-stitch';
  var IDB_STORE = 'mirror';
  var IDB_KEY = 'progress.v1';
  var HINT_MAX = 3;
  var HINT_REGEN_MS = 90 * 1000;

  var SHEET = '#fbf9ff';            // 심볼 차트(아직 보석을 안 박은 바탕)
  var GRID_RGB = '124,106,178';
  var CELL_EMPTY = '#ffffff';
  var CELL_ACTIVE = '#e9e0ff';      // 지금 박을 칸 — 보석 색과 상관없이 늘 같은 대비
  var CELL_ACTIVE_EDGE = '#7c4dff';
  var NUM_IDLE = '#645c7d';         // 놓을 차례가 아닌 숫자
  var NUM_ACTIVE = '#150f2b';       // 지금 놓을 숫자 — 또렷한 검정
  var NUM_FONT = '"Pretendard","Pretendard Variable","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';

  /* ------------------------------------------------------------ 도우미 */
  function $(s, r) { return (r || document).querySelector(s); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeOutBack(t) { var c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); }
  function easeInOutSine(t) { return -(Math.cos(Math.PI * t) - 1) / 2; }
  function now() { return performance.now(); }

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function toHex(c) {
    var o = '#', i, v;
    for (i = 0; i < 3; i++) {
      v = Math.round(clamp(c[i], 0, 255)).toString(16);
      o += v.length < 2 ? '0' + v : v;
    }
    return o;
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function shade(hex, amt) {
    var c = hexToRgb(hex), f = function (t) {
      return Math.round(amt >= 0 ? t + (255 - t) * amt : t * (1 + amt));
    };
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }
  function luminance(hex) {
    var c = hexToRgb(hex);
    return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255;
  }
  /* 보석 색을 흰색 쪽으로 t 만큼 섞은 hex */
  function softHex(hex, t) {
    var c = hexToRgb(hex);
    return toHex([lerp(c[0], 255, t), lerp(c[1], 255, t), lerp(c[2], 255, t)]);
  }
  /* 보석 색을 어둡게(검정 쪽으로) t 만큼 섞은 hex */
  function darkHex(hex, t) {
    var c = hexToRgb(hex);
    return toHex([c[0] * (1 - t), c[1] * (1 - t), c[2] * (1 - t)]);
  }
  /* 보석은 원색보다 한 톤 맑게 — 색을 살짝 진하게(채도) 올린다 */
  function jewelHex(hex) {
    var c = hexToRgb(hex), L = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
    return toHex([lerp(L, c[0], 1.08), lerp(L, c[1], 1.08), lerp(L, c[2], 1.08)]);
  }

  /* 박힌 보석마다 자리가 다른 미세 반짝임 — 칸 번호로 정해지는 고정 난수 */
  function gemHash(n) {
    var x = Math.imul((n | 0) + 1, 2654435761) >>> 0;
    x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0;
    x ^= x >>> 13;
    return (x >>> 0) / 4294967296;
  }

  /* 네 갈래 별 반짝임 — 진짜 보석 위에 맺히는 빛 */
  function starGlint(c, x, y, R, alpha) {
    var r = Math.max(0.6, R * 0.11);
    c.save();
    c.translate(x, y);
    c.beginPath();
    c.moveTo(0, -R);
    c.quadraticCurveTo(r, -r, R, 0);
    c.quadraticCurveTo(r, r, 0, R);
    c.quadraticCurveTo(-r, r, -R, 0);
    c.quadraticCurveTo(-r, -r, 0, -R);
    c.closePath();
    var g = c.createRadialGradient(0, 0, 0, 0, 0, R);
    g.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
    g.addColorStop(0.42, 'rgba(255,252,255,' + (alpha * 0.45) + ')');
    g.addColorStop(1, 'rgba(255,240,255,0)');
    c.fillStyle = g;
    c.fill();
    c.restore();
  }

  /* 보석 안쪽에서 타오르는 불꽃빛 — 색의 반대편을 살짝 섞어 밝게 */
  function fireHex(hex) {
    var c = hexToRgb(hex);
    return toHex([lerp(255, 255 - c[0], 0.28), lerp(255, 255 - c[1], 0.28), lerp(255, 255 - c[2], 0.28)]);
  }
  /* 두 색을 t 비율로 섞은 hex */
  function mixHex(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return toHex([lerp(A[0], B[0], t), lerp(A[1], B[1], t), lerp(A[2], B[2], t)]);
  }
  function rgbToHsl(r, g, b) {
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var h = 0, s = 0, l = (max + min) / 2, d = max - min;
    if (d > 0.0001) {
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToHex(h, s, l) {
    var r, g, b;
    function hue(t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    if (s <= 0) { r = g = b = l; }
    else {
      var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
      var p = 2 * l - q;
      r = hue(h + 1 / 3); g = hue(h); b = hue(h - 1 / 3);
    }
    return toHex([r * 255, g * 255, b * 255]);
  }
  /* 보석 등급으로 올린 색 — 채도를 높이고, 어두운 색은 검은 돌이 아니라
     연기 어린 보석이 되도록 밝기를 들어 올린다 */
  function jewelGrade(hex) {
    var c = hexToRgb(hex), hsl = rgbToHsl(c[0] / 255, c[1] / 255, c[2] / 255);
    var h = hsl[0], s = clamp(hsl[1] * 1.24 + 0.10, 0, 1), l = hsl[2];
    if (l < 0.34) l = 0.28 + l * 0.45;
    else if (l < 0.70) l = l + 0.06;
    else l = Math.min(0.90, l + 0.02);
    return hslToHex(h, s, l);
  }

  /* ------------------------------------------------------------ 저장소 */
  var S = {
    progress: {},
    settings: { sound: true, hints: HINT_MAX, hintTs: Date.now() }
  };

  function b64enc(u8) {
    var s = '', i, CH = 0x8000;
    for (i = 0; i < u8.length; i += CH) {
      s += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + CH, u8.length)));
    }
    return btoa(s);
  }
  function b64dec(str) {
    var raw = atob(str), out = new Uint8Array(raw.length), i;
    for (i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function loadStore() {
    try {
      var p = JSON.parse(localStorage.getItem(LS_PROGRESS) || '{}');
      if (p && typeof p === 'object') S.progress = p;
    } catch (e) { S.progress = {}; }
    try {
      var st = JSON.parse(localStorage.getItem(LS_SETTINGS) || '{}');
      if (st && typeof st === 'object') {
        if (typeof st.sound === 'boolean') S.settings.sound = st.sound;
        if (typeof st.hints === 'number') S.settings.hints = clamp(st.hints, 0, HINT_MAX);
        if (typeof st.hintTs === 'number') S.settings.hintTs = st.hintTs;
      }
    } catch (e) { /* 기본값 */ }
    regenerateHints();
  }
  function saveSettings() {
    try { localStorage.setItem(LS_SETTINGS, JSON.stringify(S.settings)); } catch (e) { }
  }

  /* --------------------------------------------- 저장 강화 (사본 두 벌) */
  var persistTries = 0;
  function askPersist(force) {
    try {
      if (!navigator.storage) return;
      if (!force && persistTries >= 1) return;
      persistTries++;
      if (!navigator.storage.persist) return;
      var done = navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false);
      done.then(function (granted) {
        if (granted) { persistTries = 9; return; }
        try { navigator.storage.persist(); } catch (e) { }
      }).catch(function () { });
    } catch (e) { }
  }

  var idbPromise = null;
  function openMirror() {
    if (idbPromise) return idbPromise;
    idbPromise = new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('no-idb')); return; }
      var req;
      try { req = indexedDB.open(IDB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('idb-error')); };
      req.onblocked = function () { reject(new Error('idb-blocked')); };
    });
    return idbPromise;
  }
  function mirrorWrite(json) {
    return openMirror().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(IDB_STORE, 'readwrite'); } catch (e) { reject(e); return; }
        tx.objectStore(IDB_STORE).put(json, IDB_KEY);
        tx.oncomplete = function () { resolve(true); };
        tx.onerror = function () { reject(tx.error); };
        tx.onabort = function () { reject(tx.error); };
      });
    }).catch(function () { return false; });
  }
  function mirrorRead() {
    return openMirror().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, rq;
        try {
          tx = db.transaction(IDB_STORE, 'readonly');
          rq = tx.objectStore(IDB_STORE).get(IDB_KEY);
        } catch (e) { reject(e); return; }
        rq.onsuccess = function () { resolve(rq.result || null); };
        rq.onerror = function () { reject(rq.error); };
      });
    }).catch(function () { return null; });
  }

  var mirrorTimer = null, mirrorPending = null;
  function mirrorSoon(json) {
    mirrorPending = json;
    if (mirrorTimer) return;
    mirrorTimer = setTimeout(function () {
      mirrorTimer = null;
      var body = mirrorPending;
      mirrorPending = null;
      if (body) mirrorWrite(body);
    }, 900);
  }
  function mirrorNow() {
    if (mirrorTimer) { clearTimeout(mirrorTimer); mirrorTimer = null; }
    if (mirrorPending) { mirrorWrite(mirrorPending); mirrorPending = null; }
  }

  function mergeEntries(dst, src) {
    if (!src || typeof src !== 'object') return false;
    var changed = false;
    for (var id in src) {
      if (!Object.prototype.hasOwnProperty.call(src, id)) continue;
      var b = src[id];
      if (!b || typeof b !== 'object' || typeof b.bits !== 'string') continue;
      var a = dst[id];
      if (!a) { dst[id] = b; changed = true; continue; }
      if ((b.ts || 0) > (a.ts || 0)) { dst[id] = b; changed = true; }
    }
    return changed;
  }

  function restoreMirror() {
    var changed = false;
    try { changed = mergeEntries(S.progress, JSON.parse(localStorage.getItem(LS_BACKUP) || 'null')); }
    catch (e) { /* 사본 없음 */ }
    mirrorRead().then(function (raw) {
      var obj = null;
      try { obj = raw ? JSON.parse(raw) : null; } catch (e) { obj = null; }
      if (mergeEntries(S.progress, obj)) changed = true;
      if (!changed) return;
      flushProgress(true);
      if (!G) renderGallery();
    });
  }

  function saveProgress(force) {
    if (!G || !G.p) return;
    var entry = {
      bits: b64enc(G.stitched),
      ts: Date.now(),
      done: G.completed ? 1 : 0,
      sig: G.p.sig || '',
      w: G.p.w,
      h: G.p.h
    };
    S.progress[G.p.id] = entry;
    if (force) flushProgress();
    else scheduleFlush();
  }
  var flushTimer = null;
  function scheduleFlush() {
    if (flushTimer) return;
    flushTimer = setTimeout(function () { flushTimer = null; flushProgress(); }, 350);
  }
  function flushProgress(quiet) {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    var json;
    try { json = JSON.stringify(S.progress); } catch (e) { return; }
    try { localStorage.setItem(LS_PROGRESS, json); } catch (e) { }
    try { localStorage.setItem(LS_BACKUP, json); } catch (e) { }
    if (quiet) mirrorWrite(json);
    else mirrorSoon(json);
  }

  var archivedIds = {};
  function archiveEntry(p, e) {
    if (archivedIds[p.id]) return;
    archivedIds[p.id] = true;
    try {
      var arch = JSON.parse(localStorage.getItem(LS_LEGACY) || '{}');
      if (!arch || typeof arch !== 'object') arch = {};
      arch[p.id] = { bits: e.bits, ts: e.ts || 0, sig: e.sig || '' };
      localStorage.setItem(LS_LEGACY, JSON.stringify(arch));
    } catch (err) { }
  }

  /* 도안이 새로 그려져 칸 수가 바뀌었을 때 — 박은 칸을 비율 좌표로 옮겨 준다 */
  function remapEntry(p, e) {
    var ow = e.w, oh = e.h;
    if (!ow || !oh || !e.bits) return null;
    var old;
    try { old = b64dec(e.bits); } catch (err) { return null; }
    if (old.length !== ow * oh) return null;
    var rw = p.w / ow, rh = p.h / oh;
    if (rw < 0.5 || rw > 2 || rh < 0.5 || rh > 2) return null;
    if (Math.abs(rw - rh) > 0.15) return null;
    var out = new Uint8Array(p.w * p.h), any = false;
    for (var y = 0; y < p.h; y++) {
      var sy = Math.min(oh - 1, Math.floor(y * oh / p.h));
      for (var x = 0; x < p.w; x++) {
        var sx = Math.min(ow - 1, Math.floor(x * ow / p.w));
        if (old[sy * ow + sx]) { out[y * p.w + x] = 1; any = true; }
      }
    }
    return any ? { bits: out, ts: e.ts || 0, done: false } : null;
  }

  function entryFor(p) {
    var e = S.progress[p.id];
    if (!e) return null;
    var bits = null;
    try { bits = b64dec(e.bits); } catch (err) { bits = null; }
    if (!bits) return null;
    if (p.sig && e.sig !== p.sig) {
      archiveEntry(p, e);
      var moved = remapEntry(p, e);
      if (moved) return moved;
      return null;
    }
    if (bits.length !== p.w * p.h) {
      var remapped = remapEntry(p, e);
      if (remapped) return remapped;
      return null;
    }
    return { bits: bits, ts: e.ts || 0, done: !!e.done };
  }

  /* ------------------------------------------------------------ 상태 */
  var G = null;         // 현재 도안 상태
  var view = { zoom: 1, panX: 0, panY: 0, w: 0, h: 0 };

  /* ------------------------------------------------------------ DOM */
  var el = {};
  function cacheDom() {
    el.gallery = $('#gallery');
    el.game = $('#game');
    el.grid = $('#patternGrid');
    el.stage = $('#stage');
    el.board = $('#board');
    el.fx = $('#fx');
    el.tray = $('#tray');
    el.toast = $('#toast');
    el.progressFill = $('#progressFill');
    el.progressPct = $('#progressPct');
    el.progressCount = $('#progressCount');
    el.hintBadge = $('#hintBadge');
    el.winOverlay = $('#winOverlay');
    el.winName = $('#winName');
    el.winStats = $('#winStats');
    el.confirm = $('#confirmOverlay');
    el.resumeCard = $('#resumeCard');
    el.resumeName = $('#resumeName');
    el.resumePct = $('#resumePct');
    el.statDone = $('#statDone');
    el.statStitch = $('#statStitch');
    el.statColors = $('#statColors');
  }

  /* ------------------------------------------------------------ 캔버스 준비 */
  var board = { ctx: null, dpr: 1, cssW: 0, cssH: 0 };
  var layers = { sheet: null, gems: null, sctx: null, gctx: null, shadow: null };
  var sheetPattern = null;
  var SHADOW_PAD = 30;
  var stars = [];

  function makeSheetPattern() {
    var t = document.createElement('canvas');
    t.width = t.height = 16;
    var tc = t.getContext('2d');
    tc.fillStyle = SHEET;
    tc.fillRect(0, 0, 16, 16);
    tc.fillStyle = 'rgba(150,128,210,.07)';
    tc.fillRect(3, 3, 2, 2);
    tc.fillRect(11, 11, 2, 2);
    tc.fillStyle = 'rgba(255,255,255,.8)';
    tc.fillRect(11, 3, 2, 2);
    tc.fillRect(3, 11, 2, 2);
    sheetPattern = t;
    // 배경 별 — 화면 위에 은은하게 (보석 공방의 밤)
    stars = [];
    for (var i = 0; i < 34; i++) {
      stars.push({
        x: (Math.sin(i * 12.9898) * 43758.5453) % 1,
        y: (Math.sin(i * 78.233 + 4.1) * 12345.6789) % 1,
        r: 0.5 + ((i * 37) % 10) / 9,
        a: 0.10 + ((i * 53) % 17) / 90
      });
      stars[i].x = Math.abs(stars[i].x);
      stars[i].y = Math.abs(stars[i].y);
    }
  }

  function sizeBoard() {
    var r = el.stage.getBoundingClientRect();
    board.cssW = Math.max(1, Math.round(r.width));
    board.cssH = Math.max(1, Math.round(r.height));
    board.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    el.board.width = Math.round(board.cssW * board.dpr);
    el.board.height = Math.round(board.cssH * board.dpr);
    el.board.style.width = board.cssW + 'px';
    el.board.style.height = board.cssH + 'px';
    board.ctx = el.board.getContext('2d');
    resizeFx();
  }

  function resizeFx() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    fx.dpr = dpr;
    el.fx.width = Math.round(window.innerWidth * dpr);
    el.fx.height = Math.round(window.innerHeight * dpr);
    el.fx.style.width = window.innerWidth + 'px';
    el.fx.style.height = window.innerHeight + 'px';
    fx.ctx = el.fx.getContext('2d');
  }

  /* ------------------------------------------------------------ 레이어 그리기 */
  function buildLayers() {
    cellAnimToken++;
    if (cellAnimRAF) cancelAnimationFrame(cellAnimRAF);
    cellAnimRAF = 0;
    cellAnims.length = 0;

    var w = G.w * CELL, h = G.h * CELL;
    layers.sheet = document.createElement('canvas');
    layers.sheet.width = w; layers.sheet.height = h;
    layers.sctx = layers.sheet.getContext('2d');

    layers.gems = document.createElement('canvas');
    layers.gems.width = w; layers.gems.height = h;
    layers.gctx = layers.gems.getContext('2d');

    buildGridPath();
    drawSheetLayer();
    buildShadowLayer();
    drawAllGems();
  }

  function buildShadowLayer() {
    var w = G.w * CELL, h = G.h * CELL;
    var c = document.createElement('canvas');
    c.width = w + SHADOW_PAD * 2;
    c.height = h + SHADOW_PAD * 2;
    var s = c.getContext('2d');
    s.save();
    s.shadowColor = 'rgba(4,2,16,.62)';
    s.shadowBlur = 22;
    s.shadowOffsetY = 9;
    s.shadowOffsetX = -4000;
    s.drawImage(layers.sheet, 4000 + SHADOW_PAD, SHADOW_PAD);
    s.restore();
    layers.shadow = c;
  }

  function buildGridPath() {
    var p = new Path2D();
    for (var y = 0; y < G.h; y++) {
      for (var x = 0; x < G.w; x++) {
        var idx = y * G.w + x;
        if (!G.grid[idx]) continue;
        if (x + 1 < G.w && G.grid[idx + 1]) {
          p.moveTo((x + 1) * CELL, y * CELL);
          p.lineTo((x + 1) * CELL, (y + 1) * CELL);
        }
        if (y + 1 < G.h && G.grid[idx + G.w]) {
          p.moveTo(x * CELL, (y + 1) * CELL);
          p.lineTo((x + 1) * CELL, (y + 1) * CELL);
        }
      }
    }
    G.gridPath = p;
  }

  /* 심볼 차트 — 빈 칸에는 차트 종이를 깔고, 칸마다 보석 색을 아주 옅게 비춰
     도안을 열었을 때 그림 전체가 파스텔로 먼저 보이게 한다. 도안 모양대로 오린다. */
  function drawSheetLayer() {
    var f = layers.sctx, w = G.w * CELL, h = G.h * CELL, i, x, y, c, hex, lum;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, w, h);
    // 다 박은 작품은 바탕을 담백한 회보라로 — 보석 사이 틈이 보석을 돋보이게
    var done = !!(G && G.completed);
    f.fillStyle = done ? '#e7e3f4' : f.createPattern(sheetPattern, 'repeat');
    for (i = 0; i < G.grid.length; i++) {
      if (!G.grid[i]) continue;
      x = (i % G.w) * CELL; y = ((i / G.w) | 0) * CELL;
      f.fillRect(x, y, CELL, CELL);
    }
    // 칸마다 보석 색을 옅게 — 멀리서 보면 완성 그림이 파스텔로 보인다
    // (다 박은 뒤에는 보석이 주인공이 되도록 바탕색을 한결 담백하게)
    var tint = (G && G.completed) ? 0.35 : 1;
    for (i = 0; i < G.grid.length; i++) {
      c = G.grid[i];
      if (!c) continue;
      hex = G.palette[c - 1].hex;
      lum = luminance(hex);
      f.fillStyle = rgba(hex, (lum > 0.9 ? 0.12 : (lum > 0.6 ? 0.15 : 0.19)) * tint);
      f.fillRect((i % G.w) * CELL, ((i / G.w) | 0) * CELL, CELL, CELL);
    }
    // 차트의 미세한 결을 다시 살짝 올린다
    f.globalAlpha = 0.18 * tint;
    f.fillStyle = f.createPattern(sheetPattern, 'repeat');
    for (i = 0; i < G.grid.length; i++) {
      if (!G.grid[i]) continue;
      f.fillRect((i % G.w) * CELL, ((i / G.w) | 0) * CELL, CELL, CELL);
    }
    f.globalAlpha = 1;

    // 오린 종이의 가장자리 — 빈 칸과 맞닿은 변에만 테를 두른다
    f.strokeStyle = 'rgba(' + GRID_RGB + ',.42)';
    f.lineWidth = 2.4;
    f.beginPath();
    for (y = 0; y < G.h; y++) {
      for (x = 0; x < G.w; x++) {
        i = y * G.w + x;
        if (!G.grid[i]) continue;
        if (y === 0 || !G.grid[i - G.w]) { f.moveTo(x * CELL, y * CELL); f.lineTo((x + 1) * CELL, y * CELL); }
        if (y === G.h - 1 || !G.grid[i + G.w]) { f.moveTo(x * CELL, (y + 1) * CELL); f.lineTo((x + 1) * CELL, (y + 1) * CELL); }
        if (x === 0 || !G.grid[i - 1]) { f.moveTo(x * CELL, y * CELL); f.lineTo(x * CELL, (y + 1) * CELL); }
        if (x === G.w - 1 || !G.grid[i + 1]) { f.moveTo((x + 1) * CELL, y * CELL); f.lineTo((x + 1) * CELL, (y + 1) * CELL); }
      }
    }
    f.stroke();
    f.strokeStyle = 'rgba(255,255,255,.7)';
    f.lineWidth = 0.9;
    f.stroke();
  }

  /* 칸 바탕·격자·숫자 — 화면 해상도로 그려 어떤 배율에서도 또렷하다 */
  function drawGuides(g) {
    if (!G || G.completed) return;
    var z = view.zoom, cellPx = CELL * z;
    if (cellPx < 5) return;

    var x0 = Math.max(0, Math.floor((-view.panX) / cellPx) - 1);
    var y0 = Math.max(0, Math.floor((-view.panY) / cellPx) - 1);
    var x1 = Math.min(G.w - 1, Math.ceil((board.cssW - view.panX) / cellPx) + 1);
    var y1 = Math.min(G.h - 1, Math.ceil((board.cssH - view.panY) / cellPx) + 1);
    if (x1 < x0 || y1 < y0) return;

    var x, y, idx, c, hair = 1 / z;
    g.save();

    // 1) 확대해서 볼 때는 종이를 살짝 덮어 숫자를 또렷하게 (멀리서는 그림이 보이게)
    if (cellPx >= 16) {
      g.fillStyle = 'rgba(255,253,255,.30)';
      for (y = y0; y <= y1; y++) {
        for (x = x0; x <= x1; x++) {
          idx = y * G.w + x;
          c = G.grid[idx];
          if (!c || G.stitched[idx] || c === G.sel) continue;
          g.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }
    }

    // 2) 칸 경계 — 도안 안쪽에만 가는 격자
    g.strokeStyle = 'rgba(' + GRID_RGB + ',.16)';
    g.lineWidth = hair;
    if (G.gridPath) g.stroke(G.gridPath);

    // 3) 지금 박을 칸 — 한눈에 구분되는 하이라이트
    g.fillStyle = CELL_ACTIVE;
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        idx = y * G.w + x;
        if (G.grid[idx] !== G.sel || G.stitched[idx]) continue;
        g.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }
    var inset = hair * 1.5;
    // 바깥 번짐
    g.strokeStyle = 'rgba(150,110,255,.30)';
    g.lineWidth = Math.max(hair, 4 / z);
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        idx = y * G.w + x;
        if (G.grid[idx] !== G.sel || G.stitched[idx]) continue;
        g.strokeRect(x * CELL + inset, y * CELL + inset, CELL - inset * 2, CELL - inset * 2);
      }
    }
    // 또렷한 테
    g.strokeStyle = CELL_ACTIVE_EDGE;
    g.lineWidth = Math.max(hair, 2 / z);
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        idx = y * G.w + x;
        if (G.grid[idx] !== G.sel || G.stitched[idx]) continue;
        g.strokeRect(x * CELL + inset, y * CELL + inset, CELL - inset * 2, CELL - inset * 2);
      }
    }

    // 4) 숫자
    if (cellPx >= 7) {
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      for (y = y0; y <= y1; y++) {
        for (x = x0; x <= x1; x++) {
          idx = y * G.w + x;
          c = G.grid[idx];
          if (!c || G.stitched[idx]) continue;
          var num = String(c);
          var active = (c === G.sel);
          g.font = (active ? '800 ' : '600 ') +
            Math.round(CELL * (num.length > 1 ? 0.44 : 0.52)) + 'px ' + NUM_FONT;
          g.fillStyle = active ? NUM_ACTIVE : NUM_IDLE;
          g.fillText(num, x * CELL + CELL / 2, y * CELL + CELL / 2 + CELL * 0.015);
        }
      }
    }
    g.restore();
  }

  function drawAllGems() {
    var s = layers.gctx;
    if (!s) return;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.clearRect(0, 0, layers.gems.width, layers.gems.height);
    for (var idx = 0; idx < G.grid.length; idx++) {
      if (G.stitched[idx] && G.grid[idx]) drawGemCell(idx);
    }
  }

  function drawGemCell(idx) {
    var x = idx % G.w, y = (idx / G.w) | 0;
    layers.gctx.drawImage(gemSprite(G.palette[G.grid[idx] - 1].hex, idx & 3),
      x * CELL - GEM_PAD, y * CELL - GEM_PAD);
  }

  /* 같은 색·같은 반짝임 결의 보석은 한 번만 그려 두고 찍어 쓴다 —
     다 박은 도안을 다시 열 때 수백 개를 다시 그리지 않게 */
  var GEM_PAD = 5;
  var gemSprites = {};
  function gemSprite(hex, v) {
    var key = hex + '|' + v;
    var cv = gemSprites[key];
    if (cv) return cv;
    if (gemSpriteN > 160) { gemSprites = {}; gemSpriteN = 0; }
    cv = document.createElement('canvas');
    cv.width = CELL + GEM_PAD * 2;
    cv.height = CELL + GEM_PAD * 2;
    paintGem(cv.getContext('2d'), GEM_PAD, GEM_PAD, hex, v * 977 + 13);
    gemSprites[key] = cv;
    gemSpriteN++;
    return cv;
  }
  var gemSpriteN = 0;

  /* ------------------------------------------------------------ 보석 그림(무료 템플릿)
     보석 그림은 무료(CC0) 보석 템플릿이다 —
     'diamond' by belier (openclipart.org/detail/183273) 를 OpenGameArt 의
     'CC0 Gem Icons'(AntumDeluge, opengameart.org/content/cc0-gem-icons) 에서 받은 그대로.
     assets/gems/gem-cut.svg 가 원본 벡터, gem-cut.png 는 그 원본을 512px 로 구운 그림이다.
     화면에서는 이 그림의 결정면 명암만 남기고 색만 도안 색으로 다시 칠해 박는다 —
     즉 보석의 면·광택은 사람이 그린 진짜 보석 그림이고, 색이 도안을 따른다. */
  var GEM_ART = {
    gem: { src: 'assets/gems/gem-cut.png', img: null, ok: false, bad: false, lo: 0.10, hi: 0.95 }
  };
  function loadGemArt() {
    for (var k in GEM_ART) (function (art) {
      var im = new Image();
      im.decoding = 'async';
      im.onload = function () {
        art.img = im; art.ok = true;
        measureGemArt(art);
        gemTints = {}; gemTintN = 0; gemSprites = {}; gemSpriteN = 0; thumbGemSprites = {}; thumbGemCount = 0;
        if (G && layers.gctx) drawAllGems();
        refreshGemChips();
      };
      im.onerror = function () { art.bad = true; };
      im.src = art.src;
    })(GEM_ART[k]);
  }
  /* 원본 그림의 명암 범위(2%·98.5% 지점) — 색을 다시 칠할 때 면 밝기의 기준 */
  function measureGemArt(art) {
    var N = 96, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    var c = cv.getContext('2d');
    c.drawImage(art.img, 0, 0, N, N);
    var d;
    try { d = c.getImageData(0, 0, N, N).data; } catch (e) { return; }
    var ls = [];
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 120) continue;
      ls.push((0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255);
    }
    if (!ls.length) return;
    ls.sort(function (a, b) { return a - b; });
    art.lo = ls[Math.floor(ls.length * 0.02)];
    art.hi = ls[Math.floor(ls.length * 0.985)];
  }
  /* h,s,l(0~1) → [r,g,b](0~255) */
  function hslRgb(h, s, l) {
    function hue(t) {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    }
    if (s <= 0) return [l * 255, l * 255, l * 255];
    var q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    var p = 2 * l - q;
    return [hue(h + 1 / 3) * 255, hue(h) * 255, hue(h - 1 / 3) * 255];
  }

  var GEM_PX = CELL + GEM_PAD * 2;
  var gemTints = {};
  var gemTintN = 0;
  /* 도안 색으로 다시 칠한 보석 그림 (칸 크기로 한 번만 만들어 캐시).
     도안을 여러 개 오가도 메모리가 쌓이지 않게 220색을 넘으면 비운다. */
  function gemPaint(hex) {
    var cv = gemTints[hex];
    if (cv) return cv;
    if (gemTintN > 220) { gemTints = {}; gemTintN = 0; gemSprites = {}; gemSpriteN = 0; }
    cv = document.createElement('canvas');
    cv.width = cv.height = GEM_PX;
    gemTints[hex] = cv;
    var art = GEM_ART.gem;
    if (!art.ok) return cv;
    var c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    var iw = art.img.naturalWidth || 1, ih = art.img.naturalHeight || 1;
    var bw = GEM_PX, bh = GEM_PX * (ih / iw);      // 칸보다 넓게 — 옆 칸 보석과 맞물린다
    c.drawImage(art.img, 0, (GEM_PX - bh) / 2, bw, bh);
    var id, d;
    try { id = c.getImageData(0, 0, GEM_PX, GEM_PX); } catch (e) { return cv; }
    d = id.data;
    var tc = hexToRgb(hex), th = rgbToHsl(tc[0] / 255, tc[1] / 255, tc[2] / 255);
    var HT = th[0], PS = th[1], PL = th[2];
    var clear = PL > 0.86 && PS < 0.16;            // 흰 다이아몬드 — 색을 거의 넣지 않는다
    var ST = clear ? 0.10 : clamp(PS * 1.45 + 0.25, 0.25, 0.98);   // 맑고 진한 보석빛
    var base = clear ? 0.44 : 0.06 + 0.40 * PL;    // 도안 색의 밝기 차이는 남긴다
    var span = clear ? 0.50 : 0.34 + 0.30 * PL;   // 어두운 색은 윗면도 조금 어둡게
    var LO = art.lo, HI = art.hi;
    for (var i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) { d[i + 3] = 0; continue; }
      var L0 = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      var n = clamp((L0 - LO) / (HI - LO), 0, 1);  // 원본 면의 밝기를 0~1 톤으로
      var L = Math.min(0.94, base + span * Math.pow(n, 0.92));
      var hw = clamp((n - 0.78) / 0.22, 0, 1);
      var S = clamp(ST * (1 - 0.45 * hw * hw), 0.04, 1);
      var o = hslRgb(HT, S, L);
      // 가장 밝게 날아간 면은 흰 스펙큘러로 살린다
      var w = clamp((n - 0.95) / 0.05, 0, 1) * 0.9;
      d[i] = o[0] + (255 - o[0]) * w;
      d[i + 1] = o[1] + (255 - o[1]) * w;
      d[i + 2] = o[2] + (255 - o[2]) * w;
    }
    c.putImageData(id, 0, 0);
    gemTintN++;
    return cv;
  }

  /* 한 칸의 보석 — 무료 보석 그림(브릴리언트 컷)을 도안 색으로 다시 칠해 박는다.
     그림을 아직 못 받았으면 예전처럼 손으로 그린 보석(paintGemDrawn)으로 대신한다. */
  function paintGem(c, px, py, hex, seed) {
    if (!GEM_ART.gem.ok) return paintGemDrawn(c, px, py, hex, seed);
    var S = CELL, cx = px + S / 2, cy = py + S / 2;
    var lum = luminance(hex);
    var clear = lum > 0.88;
    var base = jewelHex(hex);

    // 1) 판에 눌린 그림자 · 보석 뒤로 번지는 빛
    c.beginPath();
    c.ellipse(cx + S * 0.010, cy + S * 0.055, S * 0.40, S * 0.30, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(6,2,16,.26)';
    c.fill();
    var halo = c.createRadialGradient(cx, cy, S * 0.22, cx, cy, S * 0.52);
    halo.addColorStop(0, rgba(softHex(base, 0.30), clear ? 0.06 : 0.16));
    halo.addColorStop(1, rgba(base, 0));
    c.beginPath();
    c.arc(cx, cy, S * 0.52, 0, Math.PI * 2);
    c.fillStyle = halo;
    c.fill();

    // 2) 보석 그림 — 칸보다 살짝 넓게 그려 옆 칸 보석과 맞물린다
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(gemPaint(hex), cx - GEM_PX / 2, cy - GEM_PX / 2);

    // 3) 박힌 보석 위 별 반짝임 — 칸마다 자리가 달라 밋밋하지 않다
    var h = gemHash(seed);
    if (h < 0.46) starGlint(c, cx - S * 0.15, cy - S * 0.16, S * 0.17, 0.85);
    else if (h > 0.78) starGlint(c, cx + S * 0.16, cy + S * 0.15, S * 0.13, 0.65);
  }

  /* 한 칸의 보석 — 위에서 빛을 받은 라운드 브릴리언트 컷.
     채도 높은 보석 몸통 위에 여덟 결정면과 테두리의 작은 면을 저마다 다른
     밝기로 얹고, 가운데 테이블은 작게 빛난다. 어두운 색도 검은 돌이 아니라
     연기 어린 루비·사파이어처럼 속이 타오르고, 테두리는 두꺼운 돌 테 대신
     얇고 밝은 베벨이다. (무료 보석 그림을 못 받았을 때의 대비책) */
  function paintGemDrawn(c, px, py, hex, seed) {
    var S = CELL, cx = px + S / 2, cy = py + S / 2;
    var lum = luminance(hex);
    var clear = lum > 0.88;                  // 흰 다이아몬드
    var base = clear ? '#f4f2ff' : jewelGrade(hex);
    var deep = clear ? '#b9b2d8' : darkHex(base, 0.38);
    var r = S * 0.502;
    var r2 = r * 0.44;
    var a0 = Math.PI / 8;
    var LIGHT = Math.PI * 1.25;              // 왼쪽 위에서 비추는 빛
    var k;

    function ring(rad) {
      c.beginPath();
      for (var n = 0; n < 8; n++) {
        var an = a0 + n * Math.PI / 4;
        var x = cx + Math.cos(an) * rad, y = cy + Math.sin(an) * rad;
        if (n === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.closePath();
    }
    function P(rad, i) {
      var an = a0 + i * Math.PI / 4;
      return [cx + Math.cos(an) * rad, cy + Math.sin(an) * rad];
    }
    function quad(p1, p2, p3, p4) {
      c.beginPath();
      c.moveTo(p1[0], p1[1]); c.lineTo(p2[0], p2[1]);
      c.lineTo(p3[0], p3[1]); c.lineTo(p4[0], p4[1]);
      c.closePath();
    }

    // 1) 판에 눌린 그림자 · 보석 뒤로 번지는 빛
    c.beginPath();
    c.ellipse(cx + S * 0.006, cy + S * 0.040, r * 0.99, r * 0.95, 0, 0, Math.PI * 2);
    c.fillStyle = 'rgba(6,2,16,.22)';
    c.fill();
    var halo = c.createRadialGradient(cx, cy, r * 0.72, cx, cy, r);
    halo.addColorStop(0, rgba(softHex(base, 0.20), clear ? 0.10 : 0.24));
    halo.addColorStop(1, rgba(base, 0));
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fillStyle = halo;
    c.fill();

    // 2) 몸통 — 왼쪽 위에서 오른쪽 아래로 기우는 채도 높은 보석빛
    ring(r);
    var bg = c.createRadialGradient(cx - r * 0.25, cy - r * 0.30, r * 0.06, cx, cy, r * 1.02);
    bg.addColorStop(0, softHex(base, clear ? 0.20 : 0.34));
    bg.addColorStop(0.34, softHex(base, clear ? 0.08 : 0.12));
    bg.addColorStop(0.72, base);
    bg.addColorStop(1, deep);
    c.fillStyle = bg;
    c.fill();

    c.save();
    c.clip();

    // 3) 여덟 결정면 — 빛 받는 면은 희게, 반대 면은 깊게
    for (k = 0; k < 8; k++) {
      var f = (Math.cos(a0 + (k + 0.5) * Math.PI / 4 - LIGHT) + 1) / 2;
      c.fillStyle = f >= 0.5
        ? 'rgba(255,255,255,' + (0.03 + 0.28 * (f - 0.5) * 2).toFixed(3) + ')'
        : 'rgba(11,4,24,' + (0.03 + 0.24 * (0.5 - f) * 2).toFixed(3) + ')';
      quad(P(r, k), P(r, k + 1), P(r2, k + 1), P(r2, k));
      c.fill();
    }

    // 오른쪽 아래 면에 맺히는 굴절광 — 보석 안쪽에서 밝게 번진다
    var fire = clear ? '#eef8ff' : fireHex(base);
    for (k = 0; k < 8; k++) {
      var d = (Math.cos(a0 + (k + 0.5) * Math.PI / 4 - Math.PI * 0.25) + 1) / 2;
      if (d < 0.66) continue;
      quad(P(r * 0.97, k), P(r * 0.97, k + 1), P(r2, k + 1), P(r2, k));
      c.fillStyle = rgba(fire, 0.10 + 0.22 * (d - 0.66) / 0.34);
      c.fill();
    }

    // 테두리의 작은 면 — 빛이 부서지는 크라운
    for (k = 0; k < 16; k++) {
      var e0 = a0 + k * Math.PI / 8, e1 = e0 + Math.PI / 8, rr = r * 0.90;
      var lt = (Math.cos((e0 + e1) / 2 - LIGHT) + 1) / 2;
      c.beginPath();
      c.moveTo(cx + Math.cos(e0) * rr, cy + Math.sin(e0) * rr);
      c.lineTo(cx + Math.cos(e0) * r, cy + Math.sin(e0) * r);
      c.lineTo(cx + Math.cos(e1) * r, cy + Math.sin(e1) * r);
      c.lineTo(cx + Math.cos(e1) * rr, cy + Math.sin(e1) * rr);
      c.closePath();
      c.fillStyle = (k % 2)
        ? 'rgba(255,255,255,' + (0.05 + 0.22 * lt).toFixed(3) + ')'
        : 'rgba(12,4,28,' + (0.05 + 0.12 * (1 - lt)).toFixed(3) + ')';
      c.fill();
    }

    // 4) 보석 안쪽 심 — 테이블 뒤에서 은은하게 타오르는 빛
    var core = c.createRadialGradient(cx - r * 0.22, cy - r * 0.26, r * 0.02, cx - r * 0.15, cy - r * 0.18, r * 0.60);
    core.addColorStop(0, rgba(clear ? '#ffffff' : mixHex(base, '#ffffff', 0.62), 0.40));
    core.addColorStop(0.42, rgba(softHex(base, 0.50), 0.12));
    core.addColorStop(1, rgba(base, 0));
    c.fillStyle = core;
    c.fill();
    c.restore();

    // 5) 테이블 — 가운데 작은 팔각 면, 그 안에 유리 같은 반사
    ring(r2);
    var tg = c.createLinearGradient(cx - r2, cy - r2, cx + r2, cy + r2);
    tg.addColorStop(0, softHex(base, clear ? 0.30 : 0.32));
    tg.addColorStop(0.5, softHex(base, clear ? 0.16 : 0.10));
    tg.addColorStop(1, mixHex(base, deep, 0.35));
    c.fillStyle = tg;
    c.fill();
    c.beginPath();
    for (k = 0; k < 8; k++) {
      var ta = a0 + k * Math.PI / 4;
      var tx = cx + Math.cos(ta) * r2 * 0.52, ty = cy + Math.sin(ta) * r2 * 0.52;
      if (k === 0) c.moveTo(tx, ty); else c.lineTo(tx, ty);
    }
    c.closePath();
    var ig = c.createLinearGradient(cx - r2 * 0.5, cy - r2 * 0.5, cx + r2 * 0.5, cy + r2 * 0.5);
    ig.addColorStop(0, 'rgba(255,255,255,.58)');
    ig.addColorStop(0.60, 'rgba(255,255,255,.10)');
    ig.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = ig;
    c.fill();
    c.strokeStyle = 'rgba(255,255,255,.40)';
    c.lineWidth = Math.max(0.6, S * 0.011);
    c.stroke();

    // 6) 스타 컷 — 테이블 꼭짓점에서 girdle 로 뻗는 결정면 선
    c.strokeStyle = 'rgba(255,255,255,.22)';
    c.lineWidth = Math.max(0.5, S * 0.008);
    c.beginPath();
    for (k = 0; k < 8; k++) {
      var A = P(r2, k), B = P(r, k);
      c.moveTo(A[0], A[1]);
      c.lineTo(B[0], B[1]);
    }
    c.stroke();

    // 7) 베벨 — 굵은 검은 테 대신 얇고 밝은 보석 테
    ring(r * 0.90);
    c.lineWidth = Math.max(0.6, S * 0.008);
    c.strokeStyle = rgba(darkHex(base, 0.60), 0.30);
    c.stroke();
    ring(r);
    c.lineWidth = Math.max(0.8, S * 0.010);
    c.strokeStyle = clear ? 'rgba(136,126,168,.55)' : rgba(darkHex(base, 0.60), 0.50);
    c.stroke();
    ring(r * 0.962);
    c.lineWidth = Math.max(0.7, S * 0.014);
    c.strokeStyle = clear ? 'rgba(255,255,255,.95)' : rgba(softHex(base, 0.75), 0.85);
    c.stroke();

    // 8) 왼쪽 위의 또렷한 스펙큘러 — 면처럼 각진 마름모
    c.save();
    c.translate(cx - r * 0.42, cy - r * 0.48);
    c.rotate(-0.50);
    c.beginPath();
    c.moveTo(-S * 0.115, 0);
    c.lineTo(-S * 0.010, -S * 0.036);
    c.lineTo(S * 0.105, 0);
    c.lineTo(-S * 0.010, S * 0.036);
    c.closePath();
    c.fillStyle = 'rgba(255,255,255,.94)';
    c.fill();
    c.restore();

    // 박힌 보석 위 미세 별 반짝임 — 칸마다 자리가 달라 밋밋하지 않다
    var h = gemHash(seed);
    if (h < 0.34) starGlint(c, cx - r * 0.30, cy - r * 0.40, S * 0.13, 0.85);
    else if (h > 0.84) starGlint(c, cx + r * 0.30, cy + r * 0.42, S * 0.10, 0.60);

    // 오른쪽 아래 작은 반사
    c.beginPath();
    c.arc(cx + r * 0.30, cy + r * 0.42, Math.max(0.6, S * 0.018), 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,.50)';
    c.fill();
  }

  function composite() {
    var ctx = board.ctx;
    if (!ctx || !G) return;
    var dpr = board.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, board.cssW, board.cssH);

    // 스테이지 — 보석 공방의 밤
    var g = ctx.createLinearGradient(0, 0, 0, board.cssH);
    g.addColorStop(0, '#241b48');
    g.addColorStop(0.55, '#1b1338');
    g.addColorStop(1, '#150f2c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, board.cssW, board.cssH);

    var glow = ctx.createRadialGradient(board.cssW * 0.5, board.cssH * 0.12, 10,
      board.cssW * 0.5, board.cssH * 0.12, board.cssH * 0.72);
    glow.addColorStop(0, 'rgba(139,92,246,.20)');
    glow.addColorStop(0.55, 'rgba(139,92,246,.06)');
    glow.addColorStop(1, 'rgba(139,92,246,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, board.cssW, board.cssH);

    if (stars.length) {
      for (var si = 0; si < stars.length; si++) {
        var st = stars[si];
        ctx.fillStyle = 'rgba(226,214,255,' + st.a + ')';
        ctx.fillRect(st.x * board.cssW, st.y * board.cssH, st.r, st.r);
      }
    }

    var bw = G.w * CELL * view.zoom, bh = G.h * CELL * view.zoom;

    if (layers.shadow) {
      var padX2 = SHADOW_PAD * view.zoom;
      ctx.drawImage(layers.shadow, view.panX - padX2, view.panY - padX2,
        bw + padX2 * 2, bh + padX2 * 2);
    }

    // 다 박은 작품 — 보석들이 함께 빛을 내듯 은은한 광휘를 둘렀다 대비
    if (G.completed) {
      var hcx = view.panX + bw / 2, hcy = view.panY + bh / 2;
      var halo = ctx.createRadialGradient(hcx, hcy, Math.min(bw, bh) * 0.10, hcx, hcy, Math.max(bw, bh) * 0.70);
      halo.addColorStop(0, 'rgba(255,250,240,.22)');
      halo.addColorStop(0.52, 'rgba(214,196,255,.10)');
      halo.addColorStop(1, 'rgba(180,160,255,0)');
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, board.cssW, board.cssH);
    }

    ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom,
      Math.round(dpr * view.panX), Math.round(dpr * view.panY));
    ctx.drawImage(layers.sheet, 0, 0);
    drawGuides(ctx);
    ctx.drawImage(layers.gems, 0, 0);
    drawCellAnims(ctx);
    drawPreview(ctx);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* 도안을 열면 완성 그림을 먼저 보여 준다 — 잠시 뒤 숫자 차트로 사라진다 */
  var previewRAF = 0;
  function previewAlpha() {
    if (!G || !G.previewOn) return 0;
    var t = now() - G.previewT0;
    if (t < 950) return 1;
    if (t >= 1620) return 0;
    return 1 - (t - 950) / 670;
  }
  function startPreview() {
    if (previewRAF) cancelAnimationFrame(previewRAF);
    function step() {
      previewRAF = 0;
      if (!G || !G.previewOn) return;
      composite();
      if (previewAlpha() > 0) previewRAF = requestAnimationFrame(step);
      else { G.previewOn = false; composite(); }
    }
    previewRAF = requestAnimationFrame(step);
  }
  function cancelPreview() {
    if (!G || !G.previewOn) return;
    G.previewOn = false;
    if (previewRAF) { cancelAnimationFrame(previewRAF); previewRAF = 0; }
    composite();
  }
  function drawPreview(ctx) {
    if (!G || !G.previewOn) return;
    var a = previewAlpha();
    if (a <= 0) { G.previewOn = false; return; }
    var t = thumbCache[G.p.id];
    if (!t || !t.ready || !t.img.naturalWidth) return;
    ctx.save();
    ctx.globalAlpha = a;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(t.img, 0, 0, t.img.naturalWidth, t.img.naturalHeight,
      0, 0, G.w * CELL, G.h * CELL);
    ctx.restore();
  }

  /* ------------------------------------------------------------ 보기 조작 */
  function fitZoom() {
    if (!G) return 1;
    var vw = board.cssW, vh = board.cssH;
    return Math.min(vw / (G.w * CELL), vh / (G.h * CELL)) * FIT_MARGIN;
  }
  function clampView() {
    if (!G) return;
    var vw = board.cssW, vh = board.cssH;
    var bw = G.w * CELL * view.zoom, bh = G.h * CELL * view.zoom;
    var padX = Math.min(46, vw * 0.12), padY = Math.min(46, vh * 0.12);
    if (bw <= vw) view.panX = (vw - bw) / 2;
    else view.panX = clamp(view.panX, vw - bw - padX, padX);
    if (bh <= vh) view.panY = (vh - bh) / 2;
    else view.panY = clamp(view.panY, vh - bh - padY, padY);
    view.zoom = clamp(view.zoom, fitZoom(), MAX_ZOOM);
  }
  function zoomAt(nz, sx, sy) {
    if (!G) return;
    nz = clamp(nz, fitZoom(), MAX_ZOOM);
    var wx = (sx - view.panX) / view.zoom;
    var wy = (sy - view.panY) / view.zoom;
    view.zoom = nz;
    view.panX = sx - wx * nz;
    view.panY = sy - wy * nz;
    clampView();
    composite();
  }
  function centerOnCell(idx, targetCellPx, animate) {
    if (!G) return;
    var x = idx % G.w, y = (idx / G.w) | 0;
    var z = targetCellPx ? clamp(targetCellPx / CELL, fitZoom(), MAX_ZOOM) : view.zoom;
    var cx = (x + 0.5) * CELL * z, cy = (y + 0.5) * CELL * z;
    var tx = board.cssW / 2 - cx, ty = board.cssH / 2 - cy;
    if (!animate) {
      view.zoom = z; view.panX = tx; view.panY = ty; clampView(); composite(); return;
    }
    animateView({ zoom: z, panX: tx, panY: ty }, 380);
  }
  var viewAnim = null;
  function animateView(to, dur, done) {
    if (!G) return;
    var from = { zoom: view.zoom, panX: view.panX, panY: view.panY };
    var t0 = now();
    if (viewAnim) cancelAnimationFrame(viewAnim);
    (function step() {
      if (!G) { viewAnim = null; return; }
      var t = clamp((now() - t0) / dur, 0, 1);
      var e = easeOut(t);
      view.zoom = lerp(from.zoom, to.zoom, e);
      view.panX = lerp(from.panX, to.panX, e);
      view.panY = lerp(from.panY, to.panY, e);
      clampView();
      composite();
      if (t < 1) viewAnim = requestAnimationFrame(step);
      else { viewAnim = null; if (done) done(); }
    })();
  }

  /* ------------------------------------------------------------ 판정 */
  function stagePos(clientX, clientY) {
    var r = el.board.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  }
  function cellAt(sx, sy) {
    if (!G) return -1;
    var bx = (sx - view.panX) / (CELL * view.zoom);
    var by = (sy - view.panY) / (CELL * view.zoom);
    var x = Math.floor(bx), y = Math.floor(by);
    if (x < 0 || y < 0 || x >= G.w || y >= G.h) return -1;
    var idx = y * G.w + x;
    return G.grid[idx] ? idx : -1;
  }
  function cellScreenPos(idx) {
    var x = idx % G.w, y = (idx / G.w) | 0;
    var r = el.board.getBoundingClientRect();
    return {
      x: r.left + (x + 0.5) * CELL * view.zoom + view.panX,
      y: r.top + (y + 0.5) * CELL * view.zoom + view.panY
    };
  }

  /* ------------------------------------------------------------ 소리
     보석이 박히는 '틱!' — 유리·수정이 부딪히는 맑은 소리.
     사인 두 겹 + 낮은 몸통 + 아주 짧은 공기 소리. 날카롭거나 총성 같지 않게
     높은 대역은 로우패스로 자르고, 여러 개가 한꺼번에 울리지 않게 밀도를 제한한다. */
  var audio = { ctx: null, out: null, bus: null, white: null };

  function makeNoise(ac, sec) {
    var len = Math.max(1, Math.floor(ac.sampleRate * sec));
    var buf = ac.createBuffer(1, len, ac.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function ensureAudio() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return audio.ctx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    var ac;
    try { ac = new AC(); } catch (e) { return null; }

    var out = ac.createGain();
    out.gain.value = 0.9;
    if (ac.createDynamicsCompressor) {
      var comp = ac.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 22;
      comp.ratio.value = 2.6;
      comp.attack.value = 0.006;
      comp.release.value = 0.25;
      out.connect(comp);
      comp.connect(ac.destination);
    } else {
      out.connect(ac.destination);
    }

    audio.ctx = ac;
    audio.out = out;
    audio.white = makeNoise(ac, 0.6);
    audio.bus = ac.createGain();
    audio.bus.gain.value = S.settings.sound ? 1.0 : 0;
    audio.bus.connect(out);

    if (ac.state === 'suspended') ac.resume();
    try {
      var b = ac.createBuffer(1, 1, ac.sampleRate);
      var s = ac.createBufferSource();
      s.buffer = b; s.connect(out); s.start(0);
    } catch (e) { }
    return ac;
  }

  function applySoundGain() {
    if (!audio.ctx || !audio.bus) return;
    var t = audio.ctx.currentTime;
    var target = S.settings.sound ? 1.0 : 0;
    if (audio.bus.gain.setTargetAtTime) audio.bus.gain.setTargetAtTime(target, t, 0.04);
    else audio.bus.gain.value = target;
  }

  /* 보석 하나가 박히는 소리 */
  function sfxTick(t, freq, gain, decay) {
    var ac = audio.ctx;
    if (!ac || !audio.bus) return;
    freq = freq || 1400;
    gain = gain == null ? 0.05 : gain;
    decay = decay == null ? 0.12 : decay;

    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 6200;
    lp.Q.value = 0.5;
    lp.connect(audio.bus);

    var g = ac.createGain();
    g.gain.setValueAtTime(0.00001, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.00001, t + 0.006 + decay);
    g.connect(lp);

    // 맑은 수정 — 기본음 + 두 배음
    var o1 = ac.createOscillator();
    o1.type = 'sine';
    o1.frequency.setValueAtTime(freq, t);
    o1.connect(g);
    var o2 = ac.createOscillator();
    o2.type = 'sine';
    o2.frequency.setValueAtTime(freq * 2.02, t);
    var g2 = ac.createGain();
    g2.gain.value = 0.22;
    o2.connect(g2); g2.connect(g);

    // 낮은 몸통 — '땅' 하는 손맛
    var o3 = ac.createOscillator();
    o3.type = 'triangle';
    o3.frequency.setValueAtTime(freq * 0.15, t);
    o3.frequency.exponentialRampToValueAtTime(freq * 0.10, t + decay * 0.7);
    var g3 = ac.createGain();
    g3.gain.value = 0.55;
    o3.connect(g3); g3.connect(g);

    // 아주 짧은 공기 — 유리 부딪힘의 질감
    if (audio.white) {
      var src = ac.createBufferSource();
      src.buffer = audio.white;
      var hp = ac.createBiquadFilter();
      hp.type = 'highpass'; hp.frequency.value = 2600; hp.Q.value = 0.7;
      var ng = ac.createGain();
      ng.gain.setValueAtTime(0.00001, t);
      ng.gain.linearRampToValueAtTime(gain * 0.32, t + 0.003);
      ng.gain.exponentialRampToValueAtTime(0.00001, t + 0.038);
      src.connect(hp); hp.connect(ng); ng.connect(lp);
      src.start(t, Math.random() * 0.4);
      src.stop(t + 0.05);
    }

    var stop = t + 0.02 + decay;
    o1.start(t); o1.stop(stop);
    o2.start(t); o2.stop(stop);
    o3.start(t); o3.stop(stop);
  }

  function playTap() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    sfxTick(ac.currentTime + 0.012, 1568, 0.055, 0.12);
  }

  function playPop() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    var t = ac.currentTime + 0.01;
    sfxTick(t, 880, 0.04, 0.09);
    sfxTick(t + 0.055, 1174.7, 0.032, 0.12);
  }

  function playChime() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    var t = ac.currentTime + 0.03;
    var notes = [1046.5, 1318.5, 1568, 2093, 2637];
    for (var i = 0; i < notes.length; i++) {
      sfxTick(t + 0.05 + i * 0.085, notes[i], 0.042, 0.5);
    }
    var src = ac.createBufferSource();
    src.buffer = audio.white;
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 5200; bp.Q.value = 0.7;
    var g = ac.createGain();
    g.gain.setValueAtTime(0.00001, t);
    g.gain.linearRampToValueAtTime(0.02, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.00001, t + 1.1);
    src.connect(bp); bp.connect(g); g.connect(audio.bus);
    src.start(t, 0); src.stop(t + 1.2);
  }

  /* ------------------------------------------------------------ 효과 */
  var fx = {
    ctx: null, dpr: 1, running: false, lastT: 0,
    flashes: [], twinkles: [], confetti: [], pulses: [], lastWave: null
  };

  function startFx() {
    if (fx.running) return;
    fx.running = true;
    requestAnimationFrame(fxTick);
  }
  function clearFx() {
    fx.flashes.length = 0;
    fx.twinkles.length = 0;
    fx.pulses.length = 0;
  }

  /* 박히는 순간의 다이아몬드 섬광 + 별 반짝임 */
  var FLASH_MS = 300;
  function flashGem(idx, color) {
    if (!G || idx < 0) return;
    if (fx.flashes.length > 220) fx.flashes.shift();
    var pos = cellScreenPos(idx);
    fx.flashes.push({
      x: pos.x, y: pos.y, s: CELL * view.zoom, t0: now(),
      hex: G.palette[color - 1] ? G.palette[color - 1].hex : '#ffffff'
    });
    startFx();
  }

  function drawFlash(ctx, f, t) {
    var p = clamp((t - f.t0) / FLASH_MS, 0, 1);
    if (p >= 1) return;
    var a = Math.pow(1 - p, 1.5);
    var s = f.s * (0.75 + 0.45 * easeOut(p));
    var cx = f.x, cy = f.y;

    var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.85);
    rg.addColorStop(0, 'rgba(255,255,255,' + (0.62 * a) + ')');
    rg.addColorStop(0.35, 'rgba(255,252,255,' + (0.26 * a) + ')');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = rg;
    ctx.fill();

    // 별 모양 광선
    var glint = clamp(1 - p * 2.2, 0, 1);
    if (glint > 0) {
      var R = s * 0.62 * (0.55 + 0.45 * easeOut(p));
      var r = R * 0.16;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, -R);
      ctx.quadraticCurveTo(r * 0.5, -r * 0.5, R, 0);
      ctx.quadraticCurveTo(r * 0.5, r * 0.5, 0, R);
      ctx.quadraticCurveTo(-r * 0.5, r * 0.5, -R, 0);
      ctx.quadraticCurveTo(-r * 0.5, -r * 0.5, 0, -R);
      ctx.closePath();
      ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * glint) + ')';
      ctx.fill();
      ctx.restore();
    }

    // 커지는 다이아몬드 테
    var d = s * (0.24 + 0.5 * easeOut(p));
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.strokeStyle = rgba(softHex(f.hex, 0.55), 0.55 * a);
    ctx.lineWidth = Math.max(1, s * 0.045);
    ctx.strokeRect(-d * 0.5, -d * 0.5, d, d);
    ctx.restore();
  }

  /* 은은한 주기적 반짝임 — 박힌 보석 위로 별이 아른거린다.
     다 박은 작품은 더 자주·더 크게 반짝여 완성한 보석 모자이크가 살아 있게. */
  var twinkleTimer = null;
  function pushTwinkle(lively) {
    if (!G || !G.stitchedList.length) return false;
    var r = el.board.getBoundingClientRect();
    for (var tries = 0; tries < 14; tries++) {
      var idx = G.stitchedList[(Math.random() * G.stitchedList.length) | 0];
      var pos = cellScreenPos(idx);
      if (pos.x > r.left + 6 && pos.x < r.right - 6 && pos.y > r.top + 6 && pos.y < r.bottom - 6) {
        var c = G.grid[idx];
        fx.twinkles.push({
          x: pos.x, y: pos.y, s: CELL * view.zoom,
          t0: now() + (lively ? Math.random() * 160 : 0),
          life: lively ? (950 + Math.random() * 620) : (760 + Math.random() * 520),
          hex: c ? G.palette[c - 1].hex : '#ffffff'
        });
        startFx();
        return true;
      }
    }
    return false;
  }
  function scheduleTwinkle() {
    if (twinkleTimer) return;
    var done = !!(G && G.completed);
    twinkleTimer = setTimeout(function () {
      twinkleTimer = null;
      if (!G || !el.game || el.game.classList.contains('hidden')) return;
      if (document.visibilityState === 'visible' && G.stitchedList.length) {
        pushTwinkle(done);
        if (done) pushTwinkle(true);
      }
      scheduleTwinkle();
    }, done ? (140 + Math.random() * 210) : (300 + Math.random() * 360));
  }
  function stopTwinkle() {
    if (twinkleTimer) { clearTimeout(twinkleTimer); twinkleTimer = null; }
  }

  /* 완성한 순간 — 작품 전체에 별빛이 잇달아 터진다 */
  function sparkleShower() {
    if (!G || !G.stitchedList.length) return;
    var r = el.board.getBoundingClientRect();
    for (var i = 0; i < 30; i++) {
      var idx = G.stitchedList[(Math.random() * G.stitchedList.length) | 0];
      var pos = cellScreenPos(idx);
      if (pos.x < r.left || pos.x > r.right || pos.y < r.top || pos.y > r.bottom) continue;
      var c = G.grid[idx];
      fx.twinkles.push({
        x: pos.x, y: pos.y, s: CELL * view.zoom,
        t0: now() + 300 + i * 52 + Math.random() * 80,
        life: 1050 + Math.random() * 750,
        hex: c ? G.palette[c - 1].hex : '#ffffff'
      });
    }
    startFx();
  }

  function drawTwinkle(ctx, tw, t) {
    var p = clamp((t - tw.t0) / tw.life, 0, 1);
    if (p >= 1 || p <= 0) return;
    var a = Math.sin(Math.PI * p);
    var R = tw.s * 0.34 * (0.7 + 0.45 * Math.sin(Math.PI * p));
    var r = R * 0.14;
    ctx.save();
    ctx.translate(tw.x, tw.y);
    ctx.beginPath();
    ctx.moveTo(0, -R);
    ctx.quadraticCurveTo(r, -r, R, 0);
    ctx.quadraticCurveTo(r, r, 0, R);
    ctx.quadraticCurveTo(-r, r, -R, 0);
    ctx.quadraticCurveTo(-r, -r, 0, -R);
    ctx.closePath();
    var tint = tw.hex ? softHex(tw.hex, 0.58) : '#ece4ff';
    var rg = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
    rg.addColorStop(0, 'rgba(255,255,255,' + (0.95 * a) + ')');
    rg.addColorStop(0.38, rgba(tint, 0.62 * a));
    rg.addColorStop(1, rgba(tint, 0));
    ctx.fillStyle = rg;
    ctx.fill();
    ctx.restore();
  }

  function pulseAt(x, y, hex) {
    fx.pulses.push({ x: x, y: y, t0: now(), dur: 3600, color: hex });
    startFx();
  }

  function confettiBurst(colors, n) {
    var W = window.innerWidth;
    for (var i = 0; i < (n || 120); i++) {
      fx.confetti.push({
        x: W / 2 + (Math.random() - 0.5) * W * 0.6,
        y: -20 - Math.random() * window.innerHeight * 0.2,
        vx: (Math.random() - 0.5) * 260,
        vy: 120 + Math.random() * 220,
        w: 4 + Math.random() * 7, h: 7 + Math.random() * 9,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 12,
        color: colors[(Math.random() * colors.length) | 0],
        t0: now(), life: 2600 + Math.random() * 1400
      });
    }
    startFx();
  }

  /* 박힌 보석 위를 느리게 훑고 지나가는 빛 —
     가만히 보고 있어도 보석들이 살아 반짝인다. (한 바퀴 7.6초) */
  var sheenBlob = null, SHEEN_MS = 7600;
  function sheenSprite() {
    if (sheenBlob) return sheenBlob;
    var N = 64, cv = document.createElement('canvas');
    cv.width = cv.height = N;
    var c = cv.getContext('2d');
    var g = c.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
    g.addColorStop(0, 'rgba(255,255,255,.9)');
    g.addColorStop(0.42, 'rgba(255,248,236,.30)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, N, N);
    sheenBlob = cv;
    return cv;
  }
  function drawSheen(ctx, t) {
    if (!G || !G.stitchedList.length) return;
    var cellPx = CELL * view.zoom;
    if (cellPx < 7) return;
    var r = el.board.getBoundingClientRect();
    var diag = G.w + G.h;
    var phase = fx.sheenForce != null ? fx.sheenForce : (t % SHEEN_MS) / SHEEN_MS;
    var at = -0.22 + phase * 1.44;          // 대각선을 따라 훑는 위치
    var band = 0.10;
    var blob = sheenSprite();
    var s = cellPx * 1.15;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < G.stitchedList.length; i++) {
      var idx = G.stitchedList[i];
      var x = idx % G.w, y = (idx / G.w) | 0;
      var k = 1 - Math.abs((x + y + 1) / diag - at) / band;
      if (k <= 0) continue;
      var px = r.left + (x + 0.5) * cellPx + view.panX;
      var py = r.top + (y + 0.5) * cellPx + view.panY;
      if (px < r.left - 60 || px > r.right + 60 || py < r.top - 60 || py > r.bottom + 60) continue;
      ctx.globalAlpha = 0.22 * k * k;
      ctx.drawImage(blob, px - s / 2, py - s / 2, s, s);
    }
    ctx.restore();
  }

  function fxTick() {
    var ctx = fx.ctx;
    if (!ctx) { fx.running = false; return; }
    var dpr = fx.dpr, t = now();

    // 반짝임만 남았을 때는 30fps 로 그린다 (폰 발열·배터리)
    var busy = fx.flashes.length || fx.pulses.length || fx.confetti.length;
    var sheenOn = !!G && !!el.game && !el.game.classList.contains('hidden') &&
      G.stitchedList.length > 0 && document.visibilityState === 'visible';
    var gap = busy ? 0 : (sheenOn ? 32 : 30);
    if (!busy && !sheenOn && t - (fx.lastDrawT || 0) < 30) {
      requestAnimationFrame(fxTick);
      return;
    }
    if (gap && t - (fx.lastDrawT || 0) < gap) {
      requestAnimationFrame(fxTick);
      return;
    }
    fx.lastDrawT = t;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    var alive = 0, i;

    for (i = fx.flashes.length - 1; i >= 0; i--) {
      var f = fx.flashes[i];
      if (t - f.t0 >= FLASH_MS) { fx.flashes.splice(i, 1); continue; }
      alive++;
      drawFlash(ctx, f, t);
    }

    for (i = fx.twinkles.length - 1; i >= 0; i--) {
      var tw = fx.twinkles[i];
      if (t - tw.t0 >= tw.life) { fx.twinkles.splice(i, 1); continue; }
      alive++;
      drawTwinkle(ctx, tw, t);
    }

    for (i = fx.pulses.length - 1; i >= 0; i--) {
      var pu = fx.pulses[i];
      var pt = (t - pu.t0) / pu.dur;
      if (pt >= 1) { fx.pulses.splice(i, 1); continue; }
      alive++;
      var cellPx = CELL * view.zoom;
      var flash = 0.30 * (1 - pt);
      ctx.globalAlpha = flash;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(pu.x - cellPx / 2, pu.y - cellPx / 2, cellPx, cellPx);
      ctx.globalAlpha = 1;
      for (var b = 0; b < 4; b++) {
        var local = (pt * 4 - b);
        if (local < 0 || local > 1) continue;
        var rad = cellPx * (0.42 + local * 1.25);
        ctx.beginPath();
        ctx.arc(pu.x, pu.y, rad, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.75 * (1 - local)) + ')';
        ctx.lineWidth = 6 * (1 - local) + 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(pu.x, pu.y, rad, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(167,139,250,' + (0.9 * (1 - local)) + ')';
        ctx.lineWidth = 3 * (1 - local) + 1.2;
        ctx.stroke();
      }
    }

    for (i = fx.confetti.length - 1; i >= 0; i--) {
      var cf = fx.confetti[i];
      var ct = (t - cf.t0) / 1000;
      if (ct > 4.2) { fx.confetti.splice(i, 1); continue; }
      alive++;
      var cx2 = cf.x + cf.vx * ct;
      var cy2 = cf.y + cf.vy * ct + 420 * ct * ct;
      if (cy2 > window.innerHeight + 40) { fx.confetti.splice(i, 1); continue; }
      ctx.save();
      ctx.translate(cx2, cy2);
      ctx.rotate(cf.rot + cf.vr * ct);
      ctx.globalAlpha = clamp(1.15 - ct / 4.2, 0, 1);
      ctx.fillStyle = cf.color;
      ctx.beginPath();
      ctx.moveTo(0, -cf.h / 2);
      ctx.lineTo(cf.w / 2, 0);
      ctx.lineTo(0, cf.h / 2);
      ctx.lineTo(-cf.w / 2, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    if (sheenOn) drawSheen(ctx, t);

    if (alive > 0 || sheenOn) requestAnimationFrame(fxTick);
    else {
      fx.running = false;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  /* ------------------------------------------------------------ 토스트 */
  var toastTimer = null;
  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 1900);
  }

  /* ------------------------------------------------------------ 친구에게 공유 */
  var SHARE_URL = 'https://play.hancum.com/games/gem-stitch/';
  var shareToastTimer = null;
  function showShareToast(msg, ms) {
    var n = $('#shareToast');
    if (!n) return;
    n.textContent = msg;
    n.classList.add('show');
    if (shareToastTimer) clearTimeout(shareToastTimer);
    shareToastTimer = setTimeout(function () { n.classList.remove('show'); }, ms || 2200);
  }
  function copyShareUrl(url) {
    function done() { showShareToast('링크가 복사되었어요!'); }
    function manual() {
      try {
        var ta = document.createElement('textarea');
        ta.value = url;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, url.length);
        var ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) done();
        else showShareToast(url, 4200);
      } catch (e) {
        showShareToast(url, 4200);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, manual);
    } else {
      manual();
    }
  }
  /* 친구에게 공유하기 — 폰에서는 공유 시트, 안 되면 링크 복사 */
  function shareGame(extra) {
    var text = extra || '숫자대로 톡톡, 반짝이는 보석을 박아 그림을 완성해요. 도안 66종! 함께 해 봐요 💎';
    if (navigator.share) {
      navigator.share({
        title: '💎 보석 십자수 — 반짝이는 보석으로 그리는 그림',
        text: text,
        url: SHARE_URL
      }).then(function () { }, function (err) {
        // 사용자가 공유를 취소한 경우에는 복사하지 않는다
        if (!err || err.name !== 'AbortError') copyShareUrl(SHARE_URL);
      });
      return;
    }
    copyShareUrl(SHARE_URL);
  }

  var noteTimer = null;
  function galleryNote(msg, ms) {
    var n = $('#galleryToast');
    if (!n) return;
    n.textContent = msg;
    n.classList.add('show');
    if (noteTimer) clearTimeout(noteTimer);
    noteTimer = setTimeout(function () { n.classList.remove('show'); }, ms || 2000);
  }

  /* ------------------------------------------------------------ 목록 화면 */
  function fmtInt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  var galleryTheme = '전체';
  var gallerySize = '전체';
  var SIZE_LABEL = { s: '작음', m: '보통', l: '큼' };
  var DATA_V = '20261213c';

  function ncolOf(p) { return p.colors ? p.colors.length : (p.ncol || 0); }
  function sizeOf(p) {
    if (p.size) return p.size;
    var m = Math.max(p.w, p.h);
    return m >= 38 ? 'l' : (m >= 28 ? 'm' : 's');
  }

  /* ------------------------------------------------------------ 난이도
     박아야 할 보석 수가 일차 기준이고, 색이 많을수록 실을 자주 바꿔야 하니
     색 하나를 보석 20개만큼으로 조금 얹는다. (보석 213개·9색 = 393 → 가장 쉬움,
     보석 2116개·27색 = 2656 → 가장 어려움) 그 점수로 쉬움/보통/어려움을 나눈다. */
  var DIFF_TIERS = [
    { key: 'easy', label: '쉬움', max: 700 },
    { key: 'normal', label: '보통', max: 1400 },
    { key: 'hard', label: '어려움', max: Infinity }
  ];
  var galleryDiff = '전체';

  function diffScore(p) { return (p.total || 0) + 20 * ncolOf(p); }
  function tierOf(p) {
    var s = diffScore(p);
    for (var i = 0; i < DIFF_TIERS.length; i++) if (s <= DIFF_TIERS[i].max) return DIFF_TIERS[i];
    return DIFF_TIERS[DIFF_TIERS.length - 1];
  }
  /* 도안 목록 자체를 쉬운 것 → 어려운 것 순으로 세워 둔다.
     그래야 '전체'도, 주제 탭도, 완성 후 '다음 도안'도 같은 순서를 따른다. */
  function sortByDifficulty() {
    PATTERNS.sort(function (a, b) {
      return (diffScore(a) - diffScore(b)) || (a.total - b.total) || (a.name < b.name ? -1 : 1);
    });
  }

  function ensurePattern(p) {
    if (p.grid) return Promise.resolve(p);
    if (p._loading) return p._loading;
    p._loading = fetch('data/' + p.id + '.json?v=' + DATA_V, { cache: 'force-cache' }).then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (d) {
      p.grid = d.grid;
      p.colors = d.colors;
      p.w = d.w; p.h = d.h; p.total = d.total;
      if (d.sig) p.sig = d.sig;
      p._loading = null;
      return p;
    }).catch(function (err) {
      p._loading = null;
      throw err;
    });
    return p._loading;
  }

  /* 탭 순서는 난이도 정렬과 따로 고정한다. (정렬을 바꿔도 탭이 흔들리지 않게) */
  var THEME_ORDER = ['보석·보물', '꽃·식물', '동물', '디저트', '풍경·자연', '우주·판타지', '사물', '탈것·건물'];
  function themeList() {
    var out = [];
    THEME_ORDER.forEach(function (t) {
      for (var i = 0; i < PATTERNS.length; i++) if (PATTERNS[i].theme === t) { out.push(t); break; }
    });
    PATTERNS.forEach(function (p) { if (p.theme && out.indexOf(p.theme) < 0) out.push(p.theme); });
    return out;
  }

  function buildThemeBar() {
    var bar = $('#themeBar');
    if (!bar) return;
    var themes = ['전체'].concat(themeList());
    bar.innerHTML = '';
    themes.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'theme-btn';
      b.textContent = t;
      b.setAttribute('aria-pressed', t === galleryTheme ? 'true' : 'false');
      b.addEventListener('click', function () {
        if (galleryTheme === t) return;
        galleryTheme = t;
        var nodes = bar.querySelectorAll('.theme-btn');
        for (var i = 0; i < nodes.length; i++) {
          nodes[i].setAttribute('aria-pressed', nodes[i].textContent === t ? 'true' : 'false');
        }
        renderGallery();
        playPop();
      });
      bar.appendChild(b);
    });
    var active = bar.querySelector('.theme-btn[aria-pressed="true"]');
    if (active && active.scrollIntoView) {
      active.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  function buildSizeBar() {
    var bar = $('#themeBar');
    if (!bar) return;
    var old = $('#sizeBar');
    if (old) old.parentNode.removeChild(old);
    var row = document.createElement('nav');
    row.className = 'theme-bar size-bar';
    row.id = 'sizeBar';
    row.setAttribute('aria-label', '도안 크기');
    ['전체', '작음', '보통', '큼'].forEach(function (s) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'theme-btn size-btn';
      b.textContent = s === '전체' ? '크기 전체' : s;
      b.setAttribute('aria-pressed', s === gallerySize ? 'true' : 'false');
      b.addEventListener('click', function () {
        if (gallerySize === s) return;
        gallerySize = s;
        var nodes = row.querySelectorAll('.size-btn');
        for (var i = 0; i < nodes.length; i++) {
          nodes[i].setAttribute('aria-pressed',
            (nodes[i].textContent === s || (s === '전체' && nodes[i].textContent === '크기 전체')) ? 'true' : 'false');
        }
        renderGallery();
        playPop();
      });
      row.appendChild(b);
    });
    bar.parentNode.insertBefore(row, bar.nextSibling);
  }

  function buildDiffBar() {
    var bar = $('#themeBar');
    if (!bar) return;
    var old = $('#diffBar');
    if (old) old.parentNode.removeChild(old);
    var row = document.createElement('nav');
    row.className = 'theme-bar diff-bar';
    row.id = 'diffBar';
    row.setAttribute('aria-label', '도안 난이도');
    var opts = [{ v: '전체', t: '난이도 전체', c: 'all' }];
    DIFF_TIERS.forEach(function (t) { opts.push({ v: t.label, t: t.label, c: t.key }); });
    opts.forEach(function (o) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'theme-btn size-btn diff-btn ' + o.c;
      b.textContent = o.t;
      b.setAttribute('aria-pressed', o.v === galleryDiff ? 'true' : 'false');
      b.addEventListener('click', function () {
        if (galleryDiff === o.v) return;
        galleryDiff = o.v;
        var nodes = row.querySelectorAll('.diff-btn');
        for (var i = 0; i < nodes.length; i++) {
          nodes[i].setAttribute('aria-pressed', nodes[i].textContent === o.t ? 'true' : 'false');
        }
        renderGallery();
        playPop();
      });
      row.appendChild(b);
    });
    var anchor = $('#sizeBar') || bar;
    anchor.parentNode.insertBefore(row, anchor.nextSibling);
  }

  var PAGE = 60;
  var galleryList = [];
  var galleryShown = 0;
  var cardObserver = null;

  function cardDraw(card, p, entry) {
    var canvas = card.querySelector('canvas');
    if (canvas && !card._drawn) {
      card._drawn = true;
      drawThumb(canvas, p, entry);
    }
  }

  function watchCards(nodes) {
    if (!('IntersectionObserver' in window)) {
      nodes.forEach(function (c) { cardDraw(c, c._p, c._e); });
      return;
    }
    if (!cardObserver) {
      cardObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (en.isIntersecting) {
            var c = en.target;
            cardDraw(c, c._p, c._e);
            if (c._p && c._pct > 0 && !c._p.grid) {
              ensurePattern(c._p).then(function () {
                c._drawn = false;
                cardDraw(c, c._p, c._e);
              }).catch(function () { });
            }
          }
        });
      }, { root: null, rootMargin: '420px 0px' });
    }
    nodes.forEach(function (c) { cardObserver.observe(c); });
  }

  function cardOf(p, ctx) {
    var e = entryFor(p);
    var done = 0;
    if (e) { for (var i = 0; i < e.bits.length; i++) if (e.bits[i]) done++; }
    var pct = Math.round(done / (p.total || 1) * 100);
    if (done > 0 && pct < 1) pct = 1;
    if (e && e.done) pct = 100;

    var badge;
    if (pct >= 100) badge = '<span class="card-badge done">완성</span>';
    else if (pct > 0) badge = '<span class="card-badge soft">' + pct + '%</span>';
    else badge = '';
    var tier = tierOf(p);

    var card = document.createElement('button');
    card.className = 'card';
    card.type = 'button';
    card.setAttribute('data-id', p.id);
    card.setAttribute('aria-label', p.name + ' — ' + p.w + '×' + p.h + ' 보석 ' + p.total + '개 · 난이도 ' + tier.label);
    card.innerHTML =
      '<div class="card-thumb"><canvas></canvas>' + badge +
      '<span class="card-diff ' + tier.key + '">' + tier.label + '</span>' +
      '<span class="card-theme">' + (p.theme || '') + '</span>' +
      '</div>' +
      '<div class="card-title">' + p.emoji + ' ' + p.name + '</div>' +
      '<div class="card-meta"><span>' + p.w + '×' + p.h + '</span><i class="dot"></i>' +
      '<span>' + ncolOf(p) + '색</span><i class="dot"></i>' +
      '<span>' + (SIZE_LABEL[sizeOf(p)] || '보통') + '</span></div>' +
      '<div class="card-bar"><i class="' + (pct >= 100 ? 'done' : '') + '" style="width:' + pct + '%"></i></div>';
    card._p = p; card._e = e; card._pct = pct;
    card.addEventListener('click', function () { openPattern(p); });
    return card;
  }

  function appendCards(ctx) {
    void ctx;
    var frag = document.createDocumentFragment();
    var made = [];
    var end = Math.min(galleryList.length, galleryShown + PAGE);
    for (; galleryShown < end; galleryShown++) {
      var c = cardOf(galleryList[galleryShown], ctx);
      frag.appendChild(c);
      made.push(c);
    }
    var more = $('#galleryMore');
    if (more) more.parentNode.removeChild(more);
    el.grid.appendChild(frag);
    watchCards(made);
    if (galleryShown < galleryList.length) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'galleryMore';
      btn.className = 'gallery-more';
      btn.textContent = '도안 더 보기 (' + (galleryList.length - galleryShown) + '개)';
      btn.addEventListener('click', function () { appendCards(ctx); });
      el.grid.appendChild(btn);
    }
  }

  function renderGallery() {
    if (!el.grid) return;
    el.grid.innerHTML = '';
    thumbCards = {};
    if (cardObserver) { cardObserver.disconnect(); cardObserver = null; }
    galleryShown = 0;
    var totalDone = 0, totalStitch = 0, remaining = 0, best = null;

    var list = PATTERNS.slice();   /* 이미 쉬운 것 → 어려운 것 순 */
    var themeOk = function (p) { return galleryTheme === '전체' || p.theme === galleryTheme; };
    var sizeOk = function (p) { return gallerySize === '전체' || SIZE_LABEL[sizeOf(p)] === gallerySize; };
    var diffOk = function (p) { return galleryDiff === '전체' || tierOf(p).label === galleryDiff; };

    list.forEach(function (p) {
      var e = entryFor(p);
      var done = 0;
      if (e) { for (var i = 0; i < e.bits.length; i++) if (e.bits[i]) done++; }
      var pct = Math.round(done / (p.total || 1) * 100);
      if (done > 0 && pct < 1) pct = 1;
      if (e && e.done) pct = 100;
      totalStitch += done;
      if (pct >= 100) totalDone++;
      else {
        remaining++;
        if (pct > 0 && (!best || pct > best.pct)) best = { p: p, pct: pct };
      }
    });

    galleryList = list.filter(function (p) { return themeOk(p) && sizeOk(p) && diffOk(p); });

    var count = $('#gridCount');
    if (count) {
      count.textContent = '도안 ' + galleryList.length + '개' +
        (galleryTheme === '전체' ? '' : ' · ' + galleryTheme) +
        (gallerySize === '전체' ? '' : ' · ' + gallerySize) +
        (galleryDiff === '전체' ? '' : ' · 난이도 ' + galleryDiff) +
        ' · 쉬운 순';
    }

    el.statDone.textContent = totalDone;
    el.statStitch.textContent = fmtInt(totalStitch);
    el.statColors.textContent = remaining;

    if (best) {
      el.resumeCard.classList.remove('hidden');
      el.resumeName.textContent = best.p.emoji + ' ' + best.p.name;
      el.resumePct.textContent = best.pct + '% 완성';
      $('#resumeBtn').onclick = function () { openPattern(best.p); };
    } else {
      el.resumeCard.classList.add('hidden');
    }

    appendCards({});
    el.gallery.scrollTop = 0;
  }

  /* 도안 카드 미리보기 — 은은한 보석 모자이크 위에, 이미 박은 칸만 또렷한 보석 색으로.
     아직 안 박은 칸은 차트처럼 흐리게 남아 진행이 한눈에 보인다. */
  var THUMB_SIZE = 512;
  var thumbCache = {};
  var thumbOrder = [];
  var THUMB_CACHE_MAX = 90;
  var thumbCards = {};

  function thumbMeta(p) {
    var t = thumbCache[p.id];
    if (t) return t;
    thumbOrder.push(p.id);
    if (thumbOrder.length > THUMB_CACHE_MAX) {
      var oldId = thumbOrder.shift();
      if (oldId && thumbCache[oldId] && !(thumbCards[oldId] && thumbCards[oldId].canvas && thumbCards[oldId].canvas.isConnected)) {
        try { thumbCache[oldId].img.src = ''; } catch (e) { }
        delete thumbCache[oldId];
      }
    }
    t = thumbCache[p.id] = { img: null, ready: false, failed: false };
    if (!p.thumb) { t.failed = true; return t; }
    var img = new Image();
    t.img = img;
    img.onload = function () {
      t.ready = true;
      var card = thumbCards[p.id];
      if (card && card.canvas && card.canvas.isConnected) drawThumb(card.canvas, card.p, card.entry);
    };
    img.onerror = function () { t.failed = true; };
    img.src = p.thumb;
    return t;
  }

  function cellNum(grid, i) {
    var c = grid.charCodeAt(i);
    return c >= 48 && c <= 57 ? c - 48 : (c >= 97 && c <= 122 ? c - 87 : 0);
  }

  function drawThumb(canvas, p, entry) {
    var size = THUMB_SIZE;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);
    var cellPx = Math.min(size / p.w, size / p.h) * 0.98;
    var ox = Math.floor((size - cellPx * p.w) / 2), oy = Math.floor((size - cellPx * p.h) / 2);

    thumbCards[p.id] = { canvas: canvas, p: p, entry: entry };

    var t = thumbMeta(p);
    var any = false;
    if (entry) { for (var b = 0; b < entry.bits.length; b++) if (entry.bits[b]) { any = true; break; } }

    if (t.ready) {
      ctx.globalAlpha = any ? 0.46 : 1;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(t.img, 0, 0, t.img.naturalWidth, t.img.naturalHeight,
        ox, oy, cellPx * p.w, cellPx * p.h);
      ctx.globalAlpha = 1;
    }

    if (!p.grid) return;

    // 박은 칸 — 판에 박은 보석과 같은 결의 작은 보석을 얹는다
    for (var i = 0; i < p.grid.length; i++) {
      var num = cellNum(p.grid, i);
      if (!num) continue;
      if (!(entry && entry.bits[i])) continue;
      var px = ox + (i % p.w) * cellPx, py = oy + ((i / p.w) | 0) * cellPx;
      var hex = p.colors[num - 1].hex;
      var spr = thumbGemSprite(hex);
      var pad = cellPx * (GEM_PAD / CELL);
      ctx.drawImage(spr, px - pad, py - pad, cellPx + pad * 2, cellPx + pad * 2);
    }
  }

  /* 카드 썸네일용 보석 스프라이트 — 색마다 한 번만 그려 캐시 */
  var thumbGemSprites = {};
  var thumbGemCount = 0;
  function thumbGemSprite(hex) {
    var s = thumbGemSprites[hex];
    if (s) return s;
    if (thumbGemCount > 180) { thumbGemSprites = {}; thumbGemCount = 0; }
    var cv = document.createElement('canvas');
    cv.width = cv.height = GEM_PX;
    paintGem(cv.getContext('2d'), GEM_PAD, GEM_PAD, hex, 0);
    thumbGemSprites[hex] = cv;
    thumbGemCount++;
    return cv;
  }

  /* ------------------------------------------------------------ 도안 열기 */
  function openPattern(p) {
    if (!p.grid) {
      galleryNote('도안을 준비하고 있어요…', 900);
      ensurePattern(p).then(function () {
        openPatternNow(p);
      }).catch(function () {
        galleryNote('도안을 불러오지 못했어요. 잠시 후 다시 눌러 주세요.');
      });
      return;
    }
    openPatternNow(p);
  }

  function openPatternNow(p) {
    cancelFillWave();
    cancelIntro();
    clearFx();
    var entry = entryFor(p);
    var w = p.w, h = p.h;
    var grid = new Uint8Array(w * h);
    var counts = new Array(p.colors.length + 1).fill(0);
    for (var i = 0; i < p.grid.length; i++) {
      var code = p.grid.charCodeAt(i);
      var num = code >= 48 && code <= 57 ? code - 48 : (code >= 97 && code <= 122 ? code - 87 : 0);
      grid[i] = num;
      if (num) counts[num]++;
    }

    G = {
      p: p,
      w: w, h: h,
      grid: grid,
      palette: p.colors.map(function (c, idx) { return { hex: c.hex, name: c.name, n: idx + 1 }; }),
      total: 0,
      left: counts.slice(),
      stitched: new Uint8Array(w * h),
      stitchedList: [],
      stitchedCount: 0,
      sel: 1,
      completed: false,
      handMode: false,
      winShown: false,
      doneColors: {},
      pendingNext: 0,
      pendingFrom: 0,
      previewOn: false,
      previewT0: 0
    };
    G.total = counts.reduce(function (a, b) { return a + b; }, 0);

    if (entry) {
      G.stitched.set(entry.bits);
      for (var j = 0; j < entry.bits.length; j++) {
        if (entry.bits[j] && grid[j]) {
          G.stitchedCount++;
          G.left[grid[j]]--;
          G.stitchedList.push(j);
        }
      }
    }

    el.gallery.classList.add('hidden');
    el.game.classList.remove('hidden');
    el.winOverlay.classList.add('hidden');
    el.confirm.classList.add('hidden');

    G.sel = pickStartColor();

    startFx();
    buildTray();
    sizeBoard();
    buildLayers();
    resetView();
    updateProgressUI();
    updateHintBadge();
    scheduleTwinkle();

    G.completed = (G.stitchedCount >= G.total);
    if (!G.completed) {
      thumbMeta(p);                 // 완성 그림 미리보기 (카드에서 이미 받아 둔 그림)
      G.previewOn = true;
      G.previewT0 = now();
      startPreview();
    }
    if (G.completed) {
      G.winShown = true;
      drawSheetLayer();
      view.zoom = fitZoom();
      clampView();
      composite();
      el.winName.textContent = p.emoji + ' ' + p.name;
      el.winStats.textContent = p.total + '개의 보석을 모두 박았어요';
      setWinChallenge();
      setTimeout(function () { el.winOverlay.classList.remove('hidden'); }, 260);
    }
    window.scrollTo(0, 0);
    scrollTrayToActive();
  }

  function pickStartColor() {
    for (var n = 1; n <= G.palette.length; n++) {
      if (G.left[n] > 0) return n;
    }
    return 1;
  }

  var introTimer = 0;
  function cancelIntro() {
    if (introTimer) { clearTimeout(introTimer); introTimer = 0; }
  }

  function resetView() {
    if (!G) return;
    var fit = fitZoom();
    // 폰은 숫자가 읽히게 26px까지 당겨서 시작하고, 넓은 화면은 그림 전체를 먼저 보여 준다
    var z = board.cssW >= 700
      ? fit
      : Math.min(Math.max(fit, MIN_CELL_PX / CELL), MAX_ZOOM);
    view.zoom = fit;
    view.panX = 0; view.panY = 0;
    clampView();
    var target = firstUnstitchedOf(G.sel);
    var tx = view.panX, ty = view.panY;
    if (target >= 0) {
      var x = target % G.w, y = (target / G.w) | 0;
      tx = board.cssW / 2 - (x + 0.5) * CELL * z;
      ty = board.cssH / 2 - (y + 0.5) * CELL * z;
    }
    composite();
    cancelIntro();
    if (z > fit * 1.02) {
      introTimer = setTimeout(function () {
        introTimer = 0;
        if (!G || !G.p) return;
        animateView({ zoom: z, panX: tx, panY: ty }, 640);
      }, 1480);
    }
  }

  function firstUnstitchedOf(n) {
    if (!G) return -1;
    for (var i = 0; i < G.grid.length; i++) {
      if (G.grid[i] === n && !G.stitched[i]) return i;
    }
    return -1;
  }

  /* ------------------------------------------------------------ 보석 팔레트 */
  /* 팔레트의 보석 — 판에 박히는 보석과 같은 결의 작은 브릴리언트 컷 */
  function gemChipSvg(hex, n) {
    var lum = luminance(hex);
    var clear = lum > 0.88;
    var base = clear ? '#f4f2ff' : jewelGrade(hex);
    var deep = clear ? '#b9b2d8' : darkHex(base, 0.38);
    var id = 'gg' + n;
    var C = 20, R = 17.2, R2 = R * 0.44;
    function poly(rad) {
      var a0 = Math.PI / 8, pts = [];
      for (var i = 0; i < 8; i++) {
        var a = a0 + i * Math.PI / 4;
        pts.push((C + Math.cos(a) * rad).toFixed(2) + ' ' + (C + Math.sin(a) * rad).toFixed(2));
      }
      return pts.join(' ');
    }
    var lines = '';
    for (var k = 0; k < 8; k++) {
      var ka = Math.PI / 8 + k * Math.PI / 4;
      lines += '<line x1="' + (C + Math.cos(ka) * R2).toFixed(2) + '" y1="' + (C + Math.sin(ka) * R2).toFixed(2) +
        '" x2="' + (C + Math.cos(ka) * R).toFixed(2) + '" y2="' + (C + Math.sin(ka) * R).toFixed(2) + '"/>';
    }
    return '<svg class="gem-art" viewBox="0 0 40 40" aria-hidden="true">' +
      '<defs>' +
      '<radialGradient id="' + id + '" cx="32%" cy="24%" r="86%">' +
      '<stop offset="0" stop-color="' + softHex(base, clear ? 0.20 : 0.34) + '"/>' +
      '<stop offset="0.34" stop-color="' + softHex(base, clear ? 0.08 : 0.12) + '"/>' +
      '<stop offset="0.72" stop-color="' + base + '"/>' +
      '<stop offset="1" stop-color="' + deep + '"/>' +
      '</radialGradient>' +
      '<linearGradient id="' + id + 't" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="' + softHex(base, clear ? 0.30 : 0.32) + '"/>' +
      '<stop offset="0.55" stop-color="' + softHex(base, clear ? 0.16 : 0.10) + '"/>' +
      '<stop offset="1" stop-color="' + mixHex(base, deep, 0.35) + '"/>' +
      '</linearGradient>' +
      '<linearGradient id="' + id + 'r" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="#ffffff" stop-opacity=".62"/>' +
      '<stop offset=".6" stop-color="#ffffff" stop-opacity=".06"/>' +
      '<stop offset="1" stop-color="#ffffff" stop-opacity="0"/>' +
      '</linearGradient>' +
      '</defs>' +
      '<ellipse cx="20" cy="34.6" rx="10.6" ry="2.6" fill="rgba(6,2,18,.34)"/>' +
      '<polygon class="gem-stone" points="' + poly(R) + '" fill="url(#' + id + ')"/>' +
      '<polygon points="' + poly(R2) + '" fill="url(#' + id + 't)"/>' +
      '<polygon points="' + poly(R2 * 0.52) + '" fill="url(#' + id + 'r)" stroke="rgba(255,255,255,.42)" stroke-width="0.6"/>' +
      '<g stroke="rgba(255,255,255,.26)" stroke-width="0.55">' + lines + '</g>' +
      '<polygon points="' + poly(R * 0.962) + '" fill="none" stroke="' + (clear ? 'rgba(255,255,255,.95)' : rgba(softHex(base, 0.75), 0.85)) + '" stroke-width="1.0"/>' +
      '<polygon points="' + poly(R) + '" fill="none" stroke="' + (clear ? 'rgba(136,126,168,.55)' : rgba(darkHex(base, 0.6), 0.5)) + '" stroke-width="0.7"/>' +
      '<polygon points="12.6 8.1 14.3 10.6 12.6 13.1 10.9 10.6" fill="rgba(255,255,255,.95)"/>' +
      '<path d="M7.6 13.6 l.55 1.52 1.52.55 -1.52.55 -.55 1.52 -.55 -1.52 -1.52 -.55 1.52 -.55 z" fill="rgba(255,255,255,.82)"/>' +
      '<circle cx="24.6" cy="26.2" r="0.9" fill="rgba(255,255,255,.5)"/>' +
      '</svg>';
  }

  /* 팔레트 칩의 보석 — 판에 박히는 것과 같은 그림을 40px 칸에 꽉 차게 */
  function gemChipImg(hex) {
    if (!GEM_ART.gem.ok) return null;
    var C = 84, cv = document.createElement('canvas');
    cv.width = cv.height = C;
    var c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    var k = C / CELL;
    c.drawImage(gemPaint(hex), -GEM_PAD * k, -GEM_PAD * k, GEM_PX * k, GEM_PX * k);
    return cv.toDataURL('image/png');
  }
  function refreshGemChips() {
    if (G && G.palette && el.tray) buildTray();
  }

  function ringSvg(hex) {
    var C = (2 * Math.PI * 14.5).toFixed(1);
    return '<svg class="ring" viewBox="0 0 36 31" aria-hidden="true">' +
      '<circle cx="18" cy="15.5" r="14.5" fill="none" stroke="rgba(190,170,255,.18)" stroke-width="2.2"/>' +
      '<circle class="ring-fill" cx="18" cy="15.5" r="14.5" fill="none" stroke="' + softHex(jewelHex(hex), 0.25) + '" stroke-width="2.2"' +
      ' stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '"' +
      ' transform="rotate(-90 18 15.5)"/></svg>';
  }

  function buildTray() {
    el.tray.innerHTML = '';
    G.palette.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'gem-chip';
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.setAttribute('data-n', String(c.n));
      b.setAttribute('aria-label', c.n + '번 ' + c.name + ' 보석');
      var chipArt = gemChipImg(c.hex);
      b.innerHTML = (chipArt
        ? '<img class="gem-art" alt="" aria-hidden="true" src="' + chipArt + '">'
        : gemChipSvg(c.hex, c.n)) +
        '<div class="gem-num"><span>' + c.n + '</span>' + ringSvg(c.hex) + '</div>';
      b.addEventListener('click', function () {
        selectColor(c.n, true);
      });
      el.tray.appendChild(b);
    });
    updateTrayStates();
  }

  function updateTrayStates() {
    var nodes = el.tray.children;
    for (var i = 0; i < nodes.length; i++) {
      var b = nodes[i];
      var n = parseInt(b.getAttribute('data-n'), 10);
      var active = n === G.sel;
      b.classList.toggle('is-active', active);
      b.classList.toggle('is-done', G.left[n] <= 0);
      b.setAttribute('aria-selected', active ? 'true' : 'false');
      var ring = b.querySelector('.ring-fill');
      if (ring) {
        var total = countOfColor(n), left = G.left[n];
        var p = total ? (total - left) / total : 0;
        var C = 2 * Math.PI * 14.5;
        ring.style.strokeDashoffset = String(C * (1 - p));
      }
    }
  }
  function countOfColor(n) {
    if (!G._counts) {
      G._counts = new Array(G.palette.length + 1).fill(0);
      for (var i = 0; i < G.grid.length; i++) if (G.grid[i]) G._counts[G.grid[i]]++;
    }
    return G._counts[n] || 0;
  }
  function scrollTrayToActive() {
    var node = el.tray.querySelector('.gem-chip[data-n="' + G.sel + '"]');
    if (node && node.scrollIntoView) {
      node.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  function selectColor(n, byUser) {
    if (!G || n === G.sel) {
      if (byUser && G && G.left[n] <= 0) toast(n + '번 보석은 이미 다 채웠어요');
      return;
    }
    if (byUser && G.left[n] <= 0) {
      toast(n + '번 보석은 이미 다 채웠어요');
      return;
    }
    G.sel = n;
    G.pendingNext = 0;
    G.pendingFrom = 0;
    updateTrayStates();
    composite();
    if (byUser) playPop();
    scrollTrayToActive();
  }

  /* ------------------------------------------------------------ 진행 */
  function updateProgressUI() {
    if (!G) return;
    var pct = G.total ? Math.floor(G.stitchedCount / G.total * 100) : 0;
    if (G.stitchedCount > 0 && pct < 1) pct = 1;
    if (G.stitchedCount < G.total && pct >= 100) pct = 99;
    el.progressFill.style.width = pct + '%';
    el.progressPct.textContent = pct + '%';
    el.progressCount.textContent = G.stitchedCount + ' / ' + G.total;
    updateTrayStates();
  }

  /* ------------------------------------------------------------기
     박히는 순간의 보석은 레이어에 바로 굽지 않고, 190ms 동안 크게 나타났다가
     제자리에 톡 하고 내려앉는다. */
  var CELL_ANIM_MS = 190;
  var cellAnims = [];
  var cellAnimRAF = 0;
  var cellAnimToken = 0;

  function queueCellAnim(idx) {
    cellAnims.push({ idx: idx, t0: now() });
    if (cellAnims.length > 320) { flushCellAnims(); return; }
    if (cellAnimRAF) return;
    var token = cellAnimToken;
    function step() {
      cellAnimRAF = 0;
      if (token !== cellAnimToken || !G) return;
      var t = now(), i;
      for (i = cellAnims.length - 1; i >= 0; i--) {
        if (t - cellAnims[i].t0 >= CELL_ANIM_MS) {
          drawGemCell(cellAnims[i].idx);
          cellAnims.splice(i, 1);
        }
      }
      composite();
      if (cellAnims.length) cellAnimRAF = requestAnimationFrame(step);
    }
    cellAnimRAF = requestAnimationFrame(step);
  }

  function flushCellAnims() {
    if (cellAnimRAF) cancelAnimationFrame(cellAnimRAF);
    cellAnimRAF = 0;
    for (var i = 0; i < cellAnims.length; i++) {
      if (G && G.grid[cellAnims[i].idx]) drawGemCell(cellAnims[i].idx);
    }
    cellAnims.length = 0;
  }

  function drawCellAnims(g) {
    if (!cellAnims.length || !G) return;
    var t = now();
    for (var i = 0; i < cellAnims.length; i++) {
      var a = cellAnims[i];
      var c = G.grid[a.idx];
      if (!c || !G.stitched[a.idx]) continue;
      var p = clamp((t - a.t0) / CELL_ANIM_MS, 0, 1);
      var e = easeOut(p);
      var sc = 1 + 0.34 * (1 - e);
      var alpha = p < 0.28 ? 0.25 + 0.75 * (p / 0.28) : 1;
      var x = (a.idx % G.w) * CELL, y = ((a.idx / G.w) | 0) * CELL;
      g.save();
      g.globalAlpha = alpha;
      g.translate(x + CELL / 2, y + CELL / 2);
      g.scale(sc, sc);
      paintGem(g, -CELL / 2, -CELL / 2, G.palette[c - 1].hex, a.idx);
      g.restore();
    }
  }

  function commitCell(idx, color) {
    if (!G || G.completed) return 0;
    if (G.stitched[idx]) return 0;
    var c = G.grid[idx];
    if (!c || c !== color) return 0;

    G.stitched[idx] = 1;
    G.stitchedCount++;
    G.left[c]--;
    G.stitchedList.push(idx);
    queueCellAnim(idx);
    return c;
  }

  var lastUiAt = 0, lastStitchSound = 0;

  function landGem(idx, color, isFirst) {
    if (!G || G.completed) return;
    if (G.left[color] <= 0) return;          // 이 색은 이미 다 채워졌다
    var c = commitCell(idx, color);
    if (!c) return;

    flashGem(idx, c);
    if (isFirst && navigator.vibrate) { try { navigator.vibrate(10); } catch (e) { } }

    var t = now();
    if (t - lastUiAt > 70 || G.left[c] <= 0) {
      lastUiAt = t;
      updateProgressUI();
      saveProgress(false);
    }

    if (G.left[c] <= 0) {
      if (!G.doneColors[c]) { G.doneColors[c] = 1; onColorComplete(c); }
    } else if (G.stitchedCount >= G.total) {
      onComplete();
    }
    composite();
  }

  function stitchCell(idx, isFirst) {
    if (!G || G.completed) return;
    var c = G.grid[idx];
    if (!c || c !== G.sel || G.stitched[idx]) return;

    var t = now();
    var at = clamp(Math.max(0, stitchQueueAt - t), 0, 110);
    stitchQueueAt = t + at + 9;

    var token = fillWaveToken;
    fillTimers.push(setTimeout(function () {
      if (token !== fillWaveToken || !G || G.completed) return;
      if (now() - lastStitchSound > 55) { lastStitchSound = now(); playTap(); }
      landGem(idx, c, isFirst);
    }, at));
  }

  /* ------------------------------------------------ 보석 박는 대기열
     손가락이 지나간 칸을 차례대로(9ms 간격) 박는다. 이어서 문지를 때
     줄줄이 따라 박히도록 타이머로 조금씩 늦춰 놓는다. */
  var fillTimers = [];
  var fillWaveToken = 0;
  var stitchQueueAt = 0;

  function cancelFillWave() {
    fillWaveToken++;
    for (var i = 0; i < fillTimers.length; i++) clearTimeout(fillTimers[i]);
    fillTimers.length = 0;
    stitchQueueAt = 0;
    lastUiAt = 0;
  }

  function connectedCells(start, color) {
    var w = G.w, h = G.h, grid = G.grid, st = G.stitched;
    var total = w * h;
    var seen = new Uint8Array(total);
    var depth = new Int32Array(total);
    var queue = new Int32Array(total);
    var order = [];
    var qh = 0, qt = 0, maxDepth = 0;

    queue[qt++] = start;
    seen[start] = 1;

    while (qh < qt) {
      var idx = queue[qh++];
      order.push(idx);
      var d = depth[idx];
      if (d > maxDepth) maxDepth = d;
      var x = idx % w, y = (idx / w) | 0;
      for (var dy = -1; dy <= 1; dy++) {
        var ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          var nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          var ni = ny * w + nx;
          if (seen[ni] || st[ni] || grid[ni] !== color) continue;
          seen[ni] = 1;
          depth[ni] = d + 1;
          queue[qt++] = ni;
        }
      }
    }
    return { cells: order, depth: depth, maxDepth: maxDepth };
  }

  /* 한 칸에 보석 하나 — 누른 그 칸만 땅! 박는다.
     (예전처럼 이어진 같은 번호를 한꺼번에 채우지 않는다) */
  var lastTapSfx = 0;
  function tapSound(force) {
    if (!S.settings.sound) return;
    var t = now();
    if (!force && t - lastTapSfx < 45) return;
    lastTapSfx = t;
    playTap();
  }

  function placeOneGem(idx) {
    if (!G || G.completed) return 0;
    var c = G.grid[idx];
    if (!c || c !== G.sel || G.stitched[idx]) return 0;
    tapSound(true);
    landGem(idx, c, true);
    return 1;
  }

  // 손가락이 빠르게 지나가도 사이 칸을 놓치지 않게 채운다
  function stitchLine(from, to) {
    var x0 = from % G.w, y0 = (from / G.w) | 0;
    var x1 = to % G.w, y1 = (to / G.w) | 0;
    var dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
    var sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    var err = dx - dy, guard = 0;
    var x = x0, y = y0;
    while (guard++ < 256) {
      var idx = y * G.w + x;
      if (idx !== from && G.grid[idx] === G.sel && !G.stitched[idx]) stitchCell(idx, false);
      if (x === x1 && y === y1) break;
      var e2 = 2 * err;
      if (e2 > -dy) { err -= dy; x += sx; }
      if (e2 < dx) { err += dx; y += sy; }
    }
  }

  /* 다음 색으로 넘어간다 — 보석을 문지르는 중이면 손을 뗄 때까지 미룬다 */
  function switchColorTo(next, from) {
    if (!G || G.completed || G.left[next] <= 0) return false;
    if (from != null && G.sel !== from) return false;   // 그사이 다른 색을 골랐다
    G.sel = next;
    G.pendingNext = 0;
    G.pendingFrom = 0;
    updateTrayStates();
    composite();
    scrollTrayToActive();
    var t = firstUnstitchedOf(next);
    if (t >= 0) {
      var pos = cellScreenPos(t);
      var r = el.board.getBoundingClientRect();
      var lx = pos.x - r.left, ly = pos.y - r.top;
      if (lx < 0 || ly < 0 || lx > board.cssW || ly > board.cssH) centerOnCell(t, 30, true);
    }
    return true;
  }

  function onColorComplete(c) {
    if (!G || G.left[c] > 0) return;
    var next = -1;
    for (var n = c + 1; n <= G.palette.length; n++) if (G.left[n] > 0) { next = n; break; }
    if (next < 0) {
      for (var m = 1; m < c; m++) if (G.left[m] > 0) { next = m; break; }
    }
    updateTrayStates();
    if (G.stitchedCount >= G.total) { onComplete(); return; }
    if (next > 0) {
      toast('🎉 ' + c + '번 완성!  → ' + next + '번 보석');
      playChime();
      if (mode === 'paint') { G.pendingNext = next; G.pendingFrom = c; return; }
      setTimeout(function () {
        switchColorTo(next);
      }, 420);
    } else {
      toast('🎉 ' + c + '번 보석 완성!');
      playChime();
    }
  }

  /* 완성 화면의 도전장 문구 — 작품 이름과 박은 보석 수를 담는다 */
  function setWinChallenge() {
    var b = document.getElementById('btnWinShare');
    if (!b || !G || !G.p) return;
    b.setAttribute('data-challenge-text',
      '보석 십자수 ' + G.p.name + ' 작품에 보석 ' + G.total + '개를 모두 박았어요! 반짝이는 완성작 볼래?');
  }

  function onComplete() {
    if (!G || G.completed) return;
    cancelIntro();
    if (viewAnim) { cancelAnimationFrame(viewAnim); viewAnim = null; }
    G.completed = true;
    G.winShown = true;
    saveProgress(true);

    // 🏆 랭킹 (ranking.js) — gem-stitch
    try {
      if (window.PlayRanking) {
        PlayRanking.result('gem-stitch', (function () { var n = 0; for (var k in S.progress) if (S.progress[k] && S.progress[k].done) n++; return n; })(), { into: document.querySelector('#winOverlay .win-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

    // 안내선과 숫자를 지워 순수한 작품만 남긴다
    drawSheetLayer();
    var z = fitZoom();
    view.zoom = z;
    clampView();
    composite();

    var colors = G.palette.map(function (c) { return c.hex; });
    colors = colors.concat(['#f0abfc', '#e9d5ff', '#5eead4', '#fcd34d']);

    el.winName.textContent = G.p.emoji + ' ' + G.p.name;
    el.winStats.textContent = G.total + '개의 보석을 모두 박았어요 · ' + G.palette.length + '색';
    setWinChallenge();
    setTimeout(function () {
      confettiBurst(colors, 130);
      playChime();
      sparkleShower();
      el.winOverlay.classList.remove('hidden');
      renderGallery();
    }, 420);
  }

  /* ------------------------------------------------------------ 힌트 */
  function regenerateHints() {
    var t = Date.now();
    if (!(typeof S.settings.hintTs === 'number') || !isFinite(S.settings.hintTs)) {
      S.settings.hintTs = t;
    }
    if (S.settings.hints >= HINT_MAX) { S.settings.hintTs = t; return; }
    var guard = 0;
    while (S.settings.hints < HINT_MAX && t - S.settings.hintTs >= HINT_REGEN_MS && guard++ < 10) {
      S.settings.hints++;
      S.settings.hintTs += HINT_REGEN_MS;
    }
    if (S.settings.hints >= HINT_MAX) S.settings.hintTs = t;
    saveSettings();
  }
  function updateHintBadge() {
    regenerateHints();
    el.hintBadge.textContent = S.settings.hints;
    el.hintBadge.classList.toggle('empty', S.settings.hints <= 0);
  }
  function useHint(silent) {
    if (!G) return;
    regenerateHints();
    if (S.settings.hints <= 0) {
      updateHintBadge();
      var wait = Math.max(0, HINT_REGEN_MS - (Date.now() - S.settings.hintTs));
      toast('힌트가 없어요 · ' + Math.ceil(wait / 1000) + '초 뒤에 충전돼요');
      return;
    }
    var target = -1, bestD = Infinity;
    for (var i = 0; i < G.grid.length; i++) {
      if (G.grid[i] !== G.sel || G.stitched[i]) continue;
      var x = i % G.w, y = (i / G.w) | 0;
      var sx = (x + 0.5) * CELL * view.zoom + view.panX;
      var sy = (y + 0.5) * CELL * view.zoom + view.panY;
      var d = Math.pow(sx - board.cssW / 2, 2) + Math.pow(sy - board.cssH / 2, 2);
      if (d < bestD) { bestD = d; target = i; }
    }
    if (target < 0) {
      toast(G.sel + '번 보석은 다 채웠어요. 다른 보석을 골라 보세요');
      return;
    }
    if (!silent) {
      if (S.settings.hints >= HINT_MAX) S.settings.hintTs = Date.now();
      S.settings.hints = Math.max(0, S.settings.hints - 1);
      saveSettings();
    }
    updateHintBadge();
    var wantZ = Math.max(view.zoom, 34 / CELL);
    wantZ = clamp(wantZ, fitZoom(), MAX_ZOOM);
    var x2 = target % G.w, y2 = (target / G.w) | 0;
    animateView({
      zoom: wantZ,
      panX: board.cssW / 2 - (x2 + 0.5) * CELL * wantZ,
      panY: board.cssH / 2 - (y2 + 0.5) * CELL * wantZ
    }, 400, function () {
      var pos = cellScreenPos(target);
      pulseAt(pos.x, pos.y, G.palette[G.sel - 1].hex);
    });
  }

  /* ------------------------------------------------------------ 포인터 */
  var pointers = new Map();
  var mode = null;
  var lastCell = -1;
  var panStart = null;
  var pinch = null;

  function onDown(e) {
    if (!G) return;
    cancelIntro();
    cancelPreview();
    if (viewAnim) { cancelAnimationFrame(viewAnim); viewAnim = null; }
    ensureAudio();
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    el.board.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      pinch = {
        dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
        zoom: view.zoom,
        mx: (pts[0].x + pts[1].x) / 2,
        my: (pts[0].y + pts[1].y) / 2,
        panX: view.panX, panY: view.panY
      };
      mode = 'pinch';
      return;
    }

    var sp = stagePos(e.clientX, e.clientY);
    var cell = cellAt(sp.x, sp.y);
    var canPaint = !G.handMode && cell >= 0 && G.grid[cell] === G.sel && !G.stitched[cell];

    if (canPaint) {
      // 누른 그 칸 하나만 — 땅!
      mode = 'paint';
      lastCell = cell;
      stitchQueueAt = 0;
      tapSound(true);
      landGem(cell, G.grid[cell], true);
    } else {
      mode = 'pan';
      panStart = { x: e.clientX, y: e.clientY, px: view.panX, py: view.panY };
    }
  }

  function onMove(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (mode === 'pinch' && pointers.size >= 2) {
      var pts = Array.from(pointers.values());
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.dist > 0) {
        var target = clamp(pinch.zoom * (d / pinch.dist), fitZoom(), MAX_ZOOM);
        var r = el.board.getBoundingClientRect();
        var mx = (pts[0].x + pts[1].x) / 2 - r.left;
        var my = (pts[0].y + pts[1].y) / 2 - r.top;
        var wx = (pinch.mx - r.left - pinch.panX) / pinch.zoom;
        var wy = (pinch.my - r.top - pinch.panY) / pinch.zoom;
        view.zoom = target;
        view.panX = mx - wx * target;
        view.panY = my - wy * target;
        clampView();
        composite();
      }
      return;
    }

    if (mode === 'paint') {
      var sp = stagePos(e.clientX, e.clientY);
      var cell = cellAt(sp.x, sp.y);
      if (cell < 0) { lastCell = -1; return; }   // 도안 밖으로 나가면 선을 잇지 않는다
      if (cell !== lastCell) {
        if (lastCell >= 0) stitchLine(lastCell, cell);
        else stitchCell(cell, false);
        lastCell = cell;
      }
      return;
    }

    if (mode === 'pan' && panStart) {
      view.panX = panStart.px + (e.clientX - panStart.x);
      view.panY = panStart.py + (e.clientY - panStart.y);
      clampView();
      composite();
    }
  }

  function onUp(e) {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      var wasPaint = mode === 'paint';
      mode = null;
      panStart = null;
      pinch = null;
      lastCell = -1;
      // 문지르던 중 색이 완성됐으면 이제 다음 색으로
      if (wasPaint && G && G.pendingNext) {
        switchColorTo(G.pendingNext, G.pendingFrom);
      }
    } else if (pointers.size === 1) {
      var p = Array.from(pointers.values())[0];
      mode = 'pan';
      panStart = { x: p.x, y: p.y, px: view.panX, py: view.panY };
      pinch = null;
    }
  }

  /* ------------------------------------------------------------ 이벤트 연결 */
  function bindEvents() {
    el.board.addEventListener('pointerdown', onDown);
    el.board.addEventListener('pointermove', onMove);
    el.board.addEventListener('pointerup', onUp);
    el.board.addEventListener('pointercancel', onUp);
    el.board.addEventListener('lostpointercapture', onUp);

    el.board.addEventListener('wheel', function (e) {
      if (!G) return;
      e.preventDefault();
      var sp = stagePos(e.clientX, e.clientY);
      var f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0016));
      zoomAt(view.zoom * f, sp.x, sp.y);
    }, { passive: false });

    el.board.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    $('#btnBack').addEventListener('click', backToGallery);
    $('#btnZoomIn').addEventListener('click', function () {
      zoomAt(view.zoom * 1.28, board.cssW / 2, board.cssH / 2);
    });
    $('#btnZoomOut').addEventListener('click', function () {
      zoomAt(view.zoom / 1.28, board.cssW / 2, board.cssH / 2);
    });
    $('#btnFit').addEventListener('click', function () {
      animateView({ zoom: fitZoom(), panX: 0, panY: 0 }, 320);
    });
    $('#btnHand').addEventListener('click', function (ev) {
      if (!G) return;
      G.handMode = !G.handMode;
      ev.currentTarget.setAttribute('aria-pressed', G.handMode ? 'true' : 'false');
      ev.currentTarget.classList.toggle('on', G.handMode);
      toast(G.handMode ? '이동 모드 · 끌어서 옮겨 보세요' : '보석 놓기 모드');
    });
    $('#btnSound').addEventListener('click', function (ev) {
      S.settings.sound = !S.settings.sound;
      saveSettings();
      ev.currentTarget.textContent = S.settings.sound ? '🔊' : '🔇';
      ev.currentTarget.setAttribute('aria-pressed', S.settings.sound ? 'true' : 'false');
      applySoundGain();
      if (S.settings.sound) playPop();
    });
    $('#btnSound').textContent = S.settings.sound ? '🔊' : '🔇';
    $('#btnSound').setAttribute('aria-pressed', S.settings.sound ? 'true' : 'false');

    $('#btnHint').addEventListener('click', function () { useHint(false); });
    $('#btnReset').addEventListener('click', function () {
      if (!G) return;
      el.confirm.classList.remove('hidden');
    });
    $('#btnConfirmNo').addEventListener('click', function () {
      el.confirm.classList.add('hidden');
    });
    $('#btnConfirmYes').addEventListener('click', function () {
      el.confirm.classList.add('hidden');
      resetCurrent();
    });

    $('#btnShare').addEventListener('click', function () { shareGame(); });
    // #btnWinShare 는 invite.js 의 data-challenge 도전장 공유가 처리한다

    $('#btnWinGallery').addEventListener('click', function () {
      el.winOverlay.classList.add('hidden');
      backToGallery();
    });
    $('#btnNext').addEventListener('click', function () {
      el.winOverlay.classList.add('hidden');
      nextPattern();
    });

    function relayout() {
      if (!G || el.game.classList.contains('hidden')) return;
      var centerX = board.cssW / 2, centerY = board.cssH / 2;
      var wx = (centerX - view.panX) / view.zoom, wy = (centerY - view.panY) / view.zoom;
      sizeBoard();
      view.panX = board.cssW / 2 - wx * view.zoom;
      view.panY = board.cssH / 2 - wy * view.zoom;
      clampView();
      composite();
    }

    window.addEventListener('resize', relayout);
    window.addEventListener('orientationchange', function () {
      setTimeout(relayout, 260);
    });
    window.addEventListener('pageshow', relayout);
    window.addEventListener('focus', relayout);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', relayout);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { flushProgress(); saveSettings(); mirrorNow(); stopTwinkle(); }
      else { scheduleTwinkle(); applySoundGain(); }
    });
    window.addEventListener('pagehide', function () { flushProgress(); mirrorNow(); });

    setInterval(function () {
      if (!el.game || el.game.classList.contains('hidden')) return;
      var before = S.settings.hints;
      regenerateHints();
      if (S.settings.hints !== before) updateHintBadge();
    }, 5000);

    // 화면 회전·주소창 변화 뒤 캔버스 변환이 어긋나지 않게 한 번 더 그린다
    setInterval(function () {
      if (!G || el.game.classList.contains('hidden')) return;
      if (el.board.width !== Math.round(board.cssW * board.dpr) ||
        el.board.height !== Math.round(board.cssH * board.dpr)) {
        relayout();
      }
    }, 1200);

    if (window.ResizeObserver) {
      var ro = new ResizeObserver(relayout);
      ro.observe(el.stage);
    }
  }

  /* ------------------------------------------------------------ 화면 이동 */
  function backToGallery() {
    cancelIntro();
    cancelPreview();
    cancelFillWave();
    cellAnimToken++;
    if (cellAnimRAF) { cancelAnimationFrame(cellAnimRAF); cellAnimRAF = 0; }
    cellAnims.length = 0;
    clearFx();
    stopTwinkle();
    if (G) { saveProgress(true); }
    flushProgress();
    el.game.classList.add('hidden');
    el.gallery.classList.remove('hidden');
    renderGallery();
    G = null;
  }

  function nextPattern() {
    if (!G) return;
    var cur = PATTERNS.findIndex(function (p) { return p.id === G.p.id; });
    var pool = PATTERNS.filter(function (p) { return p.theme === G.p.theme; });
    var pools = [pool, PATTERNS];
    for (var pi = 0; pi < pools.length; pi++) {
      var arr = pools[pi];
      var at = arr.findIndex(function (p) { return p.id === G.p.id; });
      if (at < 0) at = cur;
      for (var k = 1; k <= arr.length; k++) {
        var p = arr[(at + k) % arr.length];
        var e = entryFor(p);
        var done = false;
        if (e) {
          done = true;
          for (var i = 0; i < e.bits.length; i++) if (!e.bits[i]) { done = false; break; }
        }
        if (!done) { openPattern(p); return; }
      }
    }
    backToGallery();
  }

  function resetCurrent() {
    if (!G) return;
    cancelPreview();
    cancelFillWave();
    G.stitched = new Uint8Array(G.w * G.h);
    G.stitchedList.length = 0;
    G.stitchedCount = 0;
    G.left = new Array(G.palette.length + 1).fill(0);
    for (var i = 0; i < G.grid.length; i++) if (G.grid[i]) G.left[G.grid[i]]++;
    G.completed = false;
    G.winShown = false;
    G.doneColors = {};
    G.sel = pickStartColor();
    delete S.progress[G.p.id];
    flushProgress();
    buildLayers();
    updateProgressUI();
    resetView();
    toast('처음부터 다시 시작해요');
  }

  /* ------------------------------------------------------------ 시작 */
  function init() {
    cacheDom();
    loadGemArt();
    loadStore();
    restoreMirror();
    askPersist();
    makeSheetPattern();
    sortByDifficulty();
    bindEvents();
    buildThemeBar();
    buildSizeBar();
    buildDiffBar();
    renderGallery();
    flushProgress(true);
    document.addEventListener('pointerdown', function once() {
      document.removeEventListener('pointerdown', once);
      ensureAudio();
      askPersist(true);
    }, { once: true });
    window.addEventListener('resize', function () {
      if (!G && el.gallery) renderGallery();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  /* 자동 점검용 (주소에 ?debug 가 있을 때만 열린다) */
  if (/[?&]debug\b/.test(location.search)) {
    window.__gs = {
      state: function () {
        return G ? {
          id: G.p.id, sel: G.sel, stitched: G.stitchedCount, total: G.total,
          left: G.left.slice(), completed: G.completed, zoom: view.zoom,
          panX: view.panX, panY: view.panY,
          hints: S.settings.hints, sound: S.settings.sound,
          audio: audio.ctx ? audio.ctx.state : 'none',
          twinkles: fx.twinkles.length, flashes: fx.flashes.length
        } : null;
      },
      patterns: function () { return PATTERNS.map(function (p) { return p.id; }); },
      themes: function () { return PATTERNS.map(function (p) { return p.theme; }).filter(function (v, i, a) { return a.indexOf(v) === i; }); },
      setTheme: function (t) { galleryTheme = t; renderGallery(); return galleryTheme; },
      setDiff: function (d) { galleryDiff = d; renderGallery(); return galleryDiff; },
      difficulty: function () {
        return PATTERNS.map(function (p) {
          return { id: p.id, total: p.total, ncol: ncolOf(p), score: diffScore(p), tier: tierOf(p).label };
        });
      },
      open: function (id) {
        var p = PATTERNS.filter(function (q) { return q.id === id; })[0];
        if (p) openPattern(p);
        return !!p;
      },
      tap: function (idx) { return placeOneGem(idx); },
      cellInfo: function (idx) {
        if (!G || idx < 0 || idx >= G.grid.length) return null;
        return { c: G.grid[idx], s: G.stitched[idx], x: idx % G.w, y: (idx / G.w) | 0 };
      },
      focus: function (idx, px) {
        if (!G) return null;
        centerOnCell(idx, px || 110, false);
        return cellScreenPos(idx);
      },
      selectedCells: function () {
        if (!G) return [];
        var out = [];
        for (var i = 0; i < G.grid.length; i++) if (G.grid[i] === G.sel && !G.stitched[i]) out.push(i);
        return out;
      },
      hit: function (x, y) {
        if (!G) return null;
        var sp = stagePos(x, y), idx = cellAt(sp.x, sp.y);
        return { idx: idx, color: idx >= 0 ? G.grid[idx] : 0, stitched: idx >= 0 ? G.stitched[idx] : 0, sel: G.sel };
      },
      fillColor: function (n) {
        if (!G) return 0;
        var count = 0;
        for (var i = 0; i < G.grid.length; i++) {
          if (G.grid[i] === n && !G.stitched[i]) { G.stitched[i] = 1; G.stitchedList.push(i); G.stitchedCount++; G.left[n]--; count++; }
        }
        drawAllGems();
        drawSheetLayer();
        composite();
        updateProgressUI();
        return count;
      },
      fillAll: function () {
        for (var n = 1; n <= G.palette.length; n++) { this.fillColor(n); }
        onComplete();
        return G.stitchedCount;
      },
      finish: function () { if (!G.completed) onComplete(); },
      back: function () { backToGallery(); },
      lastWave: function () { return fx.lastWave; },
      fxInfo: function () {
        return {
          flashes: fx.flashes.length, twinkles: fx.twinkles.length,
          pulses: fx.pulses.length, running: fx.running,
          dpr: fx.dpr, lastWave: fx.lastWave || null
        };
      },
      hint: function () { useHint(false); },
      sheen: function (p) { fx.sheenForce = (p == null ? null : p); return true; },
      gemArt: function () {
        return {
          ok: GEM_ART.gem.ok, bad: GEM_ART.gem.bad,
          src: GEM_ART.gem.src,
          w: GEM_ART.gem.img ? GEM_ART.gem.img.naturalWidth : 0,
          lo: GEM_ART.gem.lo, hi: GEM_ART.gem.hi,
          tints: Object.keys(gemTints).length, sprites: gemSpriteN
        };
      },
      clusters: function () {
        if (!G) return [];
        var out = [], seen = new Uint8Array(G.grid.length), i, k, f;
        for (i = 0; i < G.grid.length; i++) {
          if (seen[i] || G.grid[i] !== G.sel || G.stitched[i]) continue;
          f = connectedCells(i, G.sel);
          for (k = 0; k < f.cells.length; k++) seen[f.cells[k]] = 1;
          out.push({ start: i, size: f.cells.length });
        }
        out.sort(function (a, b) { return b.size - a.size; });
        return out;
      },
      cellPoint: function (idx) {
        if (!G || idx < 0 || idx >= G.grid.length) return null;
        var p = cellScreenPos(idx);
        var r = el.board.getBoundingClientRect();
        return { x: Math.round(p.x), y: Math.round(p.y), lx: Math.round(p.x - r.left), ly: Math.round(p.y - r.top) };
      },
      unstitchedPoint: function (n) {
        if (!G) return null;
        var idx = firstUnstitchedOf(n);
        return idx < 0 ? null : this.cellPoint(idx);
      },
      addHints: function (n) { S.settings.hints = Math.min(HINT_MAX, S.settings.hints + (n || HINT_MAX)); saveSettings(); updateHintBadge(); return S.settings.hints; },
      storage: function () {
        return {
          ls: Object.keys(S.progress),
          bak: (function () { try { return Object.keys(JSON.parse(localStorage.getItem(LS_BACKUP) || '{}')); } catch (e) { return []; } })(),
          legacy: (function () { try { return Object.keys(JSON.parse(localStorage.getItem(LS_LEGACY) || '{}')); } catch (e) { return []; } })(),
          persistAsked: persistTries
        };
      },
      mirrorRead: function () { return mirrorRead(); },
      mirrorWriteNow: function () { flushProgress(true); mirrorNow(); return true; }
    };
  }
})();

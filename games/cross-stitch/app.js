/* =====================================================================
   십자수 — 숫자로 놓는 한 땀
   자바스크립트 한 덩어리, 빌드 없음. localStorage 에 도안별 진행을 저장.
   ===================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------ 상수 */
  var CELL = 64;                 // 오프스크린 보드 1칸 픽셀
  var MAX_ZOOM = 2.4;
  var FIT_MARGIN = 0.97;
  var MIN_CELL_PX = 26;          // 처음 열 때 한 칸 최소 크기
  var LS_PROGRESS = 'cs.progress.v3';
  var LS_SETTINGS = 'cs.settings.v3';
  var LS_BACKUP = 'cs.progress.v3.bak';      // localStorage 사본 (한쪽이 지워져도 살아남게)
  var LS_LEGACY = 'cs.progress.v3.legacy';   // 도안이 바뀌었을 때의 옛 기록 보관함
  var IDB_NAME = 'cross-stitch';
  var IDB_STORE = 'mirror';
  var IDB_KEY = 'progress.v3';
  var HINT_MAX = 3;
  var HINT_REGEN_MS = 90 * 1000;
  var FABRIC = '#fbf7ee';          // 아이다 천 — 아주 밝은 아이보리
  var GRID_RGB = '120,95,70';
  // 아직 놓지 않은 칸 / 지금 놓을 칸 — 실 색과 상관없이 늘 같은 대비
  var CELL_EMPTY = '#ffffff';
  var CELL_ACTIVE = '#ced9e9';      // 슬레이트 블루그레이 하이라이트
  var CELL_ACTIVE_EDGE = '#6d7a92';
  var NUM_IDLE = '#8e867b';         // 놓을 차례가 아닌 숫자 — 흐린 회색
  var NUM_ACTIVE = '#101318';       // 지금 놓을 숫자 — 또렷한 검정
  var NUM_FONT = '"Pretendard","Pretendard Variable","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif';

  /* ------------------------------------------------------------ 도우미 */
  function $(s, r) { return (r || document).querySelector(s); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutSine(t) { return -(Math.cos(Math.PI * t) - 1) / 2; }
  function now() { return performance.now(); }

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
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
  function mix(hexA, hexB, t) {
    var a = hexToRgb(hexA), b = hexToRgb(hexB);
    return 'rgb(' + Math.round(lerp(a[0], b[0], t)) + ',' + Math.round(lerp(a[1], b[1], t)) + ',' +
      Math.round(lerp(a[2], b[2], t)) + ')';
  }
  /* 실 색을 흰색 쪽으로 t 만큼 섞은 hex — 진한 원색을 한 톤 연한 파스텔로 낮춘다.
     (rgba()·shade() 가 hex 문자열을 받으므로 mix() 의 rgb() 대신 hex 로 돌려준다) */
  function softHex(hex, t) {
    var c = hexToRgb(hex), o = '#', i, v;
    for (i = 0; i < 3; i++) {
      v = Math.round(lerp(c[i], 255, t)).toString(16);
      o += v.length < 2 ? '0' + v : v;
    }
    return o;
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

  /* --------------------------------------------- 저장 강화 (사본 두 벌)
     브라우저는 저장 공간이 모자라면 사이트 데이터를 지울 수 있다.
     ① navigator.storage.persist() 로 '지우지 마세요'를 요청하고
     ② localStorage 원본 + localStorage 사본 + IndexedDB 사본 세 곳에 남긴다.
     시작할 때 세 곳을 비교해 더 최신 기록을 되살린다. */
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

  /* 사본끼리 시각(ts)을 견줘 더 최신 기록만 받아들인다 */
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
      // 갤러리를 보고 있었다면 되살린 기록으로 카드를 다시 그린다
      if (!G) renderGallery();
    });
  }

  function saveProgress(force) {
    if (!G.p) return;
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

  /* 도안이 새로 그려져 칸 수가 바뀌었을 때 — 놓은 칸을 비율 좌표로 옮겨 준다.
     (원래 자리·모양이 크게 달라지면 옮기지 않고 옛 기록만 보관한다) */
  function remapEntry(p, e) {
    var ow = e.w, oh = e.h;
    if (!ow || !oh || !e.bits) return null;
    var old;
    try { old = b64dec(e.bits); } catch (err) { return null; }
    if (old.length !== ow * oh) return null;
    var rw = p.w / ow, rh = p.h / oh;
    if (rw < 0.5 || rw > 2 || rh < 0.5 || rh > 2) return null;
    if (Math.abs(rw - rh) > 0.15) return null;      // 가로·세로가 따로 늘었다면 옮기지 않는다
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
      // 도안이 바뀌었을 때: 옛 기록을 보관해 두고, 가능하면 비율로 옮겨 이어 간다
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
  function stitchedCountOf(p) {
    var e = entryFor(p);
    if (!e) return 0;
    var n = 0;
    for (var i = 0; i < e.bits.length; i++) if (e.bits[i]) n++;
    return n;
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
    el.tabBar = $('#tabBar');
  }

  /* ------------------------------------------------------------ 캔버스 준비 */
  var board = { ctx: null, dpr: 1, cssW: 0, cssH: 0 };
  var layers = { fabric: null, stitch: null, fctx: null, sctx: null, shadow: null };
  var fabPattern = null;
  var SHADOW_PAD = 26;

  function makePatterns() {
    var t = document.createElement('canvas');
    t.width = t.height = 16;
    var tc = t.getContext('2d');
    tc.fillStyle = FABRIC;
    tc.fillRect(0, 0, 16, 16);
    tc.fillStyle = 'rgba(190,172,148,.16)';
    tc.fillRect(3, 3, 2, 2);
    tc.fillRect(11, 11, 2, 2);
    tc.fillStyle = 'rgba(255,255,255,.72)';
    tc.fillRect(11, 3, 2, 2);
    tc.fillRect(3, 11, 2, 2);
    fabPattern = t;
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
    cellAnimToken++;                    // 진행 중인 한 땀 애니메이션은 버린다
    if (cellAnimRAF) cancelAnimationFrame(cellAnimRAF);
    cellAnimRAF = 0;
    cellAnims.length = 0;

    var w = G.w * CELL, h = G.h * CELL;
    layers.fabric = document.createElement('canvas');
    layers.fabric.width = w; layers.fabric.height = h;
    layers.fctx = layers.fabric.getContext('2d');

    layers.stitch = document.createElement('canvas');
    layers.stitch.width = w; layers.stitch.height = h;
    layers.sctx = layers.stitch.getContext('2d');

    buildGridPath();
    drawFabricLayer();
    buildShadowLayer();
    drawAllStitches();
  }

  /* 천 그림자를 도안마다 한 번만 만들어 둔다 — 매 프레임 흐림(shadowBlur)을 돌리면
     화면을 움직일 떄 프레임이 떨어진다. */
  function buildShadowLayer() {
    var w = G.w * CELL, h = G.h * CELL;
    var c = document.createElement('canvas');
    c.width = w + SHADOW_PAD * 2;
    c.height = h + SHADOW_PAD * 2;
    var s = c.getContext('2d');
    s.save();
    s.shadowColor = 'rgba(74,54,34,.34)';
    s.shadowBlur = 16;
    s.shadowOffsetY = 5;
    s.shadowOffsetX = -4000;                 // 그림자만 남기고 천은 캔버스 밖으로
    s.drawImage(layers.fabric, 4000 + SHADOW_PAD, SHADOW_PAD);
    s.restore();
    layers.shadow = c;
  }

  /* 도안 안쪽 칸 사이의 격자선만 담은 경로 — 빈 칸(0) 쪽으로는 선이 나가지 않아
     그림의 테두리가 네모로 보이지 않는다. 배율이 바뀌어도 다시 만들 필요가 없다. */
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

  /* 천도 도안 모양대로 오린다 — 빈 칸에는 천이 없다 (그림 모양 도안) */
  function drawFabricLayer() {
    var f = layers.fctx, w = G.w * CELL, h = G.h * CELL, i, x, y;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, w, h);
    f.fillStyle = f.createPattern(fabPattern, 'repeat');
    for (i = 0; i < G.grid.length; i++) {
      if (!G.grid[i]) continue;
      x = (i % G.w) * CELL; y = ((i / G.w) | 0) * CELL;
      f.fillRect(x, y, CELL, CELL);
    }

    // 오린 천의 가장자리 — 빈 칸과 맞닿은 변에만 실밥을 두른다
    f.strokeStyle = 'rgba(' + GRID_RGB + ',.34)';
    f.lineWidth = 2.2;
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
    f.strokeStyle = 'rgba(255,255,255,.5)';
    f.lineWidth = 0.9;
    f.stroke();
  }

  /* 칸 바탕·격자·숫자 — 오프스크린 천 레이어에 굽지 않고 화면 해상도로 그린다.
     실이 놓인 칸 위에는 덮이고, 어떤 배율에서도 숫자가 또렷하게 남는다. */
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

    // 1) 아직 놓지 않은 칸 — 또렷한 흰 바탕
    g.fillStyle = CELL_EMPTY;
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        idx = y * G.w + x;
        c = G.grid[idx];
        if (!c || G.stitched[idx] || c === G.sel) continue;
        g.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }

    // 2) 칸 경계 — 도안 안쪽에만 눈에 거슬리지 않는 가는 격자
    g.strokeStyle = 'rgba(' + GRID_RGB + ',.13)';
    g.lineWidth = hair;
    if (G.gridPath) g.stroke(G.gridPath);

    // 3) 지금 놓을 칸 — 실 색이 무엇이든 한눈에 구분되는 하이라이트
    g.fillStyle = CELL_ACTIVE;
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        idx = y * G.w + x;
        if (G.grid[idx] !== G.sel || G.stitched[idx]) continue;
        g.fillRect(x * CELL, y * CELL, CELL, CELL);
      }
    }
    g.strokeStyle = CELL_ACTIVE_EDGE;
    g.lineWidth = Math.max(hair, 2 / z);
    for (y = y0; y <= y1; y++) {
      for (x = x0; x <= x1; x++) {
        idx = y * G.w + x;
        if (G.grid[idx] !== G.sel || G.stitched[idx]) continue;
        var inset = hair * 1.5;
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

  function drawAllStitches() {
    var s = layers.sctx;
    s.setTransform(1, 0, 0, 1, 0, 0);
    s.clearRect(0, 0, layers.stitch.width, layers.stitch.height);
    for (var idx = 0; idx < G.grid.length; idx++) {
      if (G.stitched[idx] && G.grid[idx]) drawStitchCell(idx);
    }
  }

  function drawStitchCell(idx) {
    var x = idx % G.w, y = (idx / G.w) | 0;
    paintStitch(layers.sctx, x * CELL, y * CELL, G.palette[G.grid[idx] - 1].hex);
  }

  // 한 칸의 십자수를 그린다 (레이어에도, 놓는 순간의 애니메이션에도 같은 그림)
  function paintStitch(s, px, py, hex) {
    var p = CELL * 0.09;
    var lum = luminance(hex);
    // 놓인 실도 한 톤 연하게 — 진한 원색은 14%, 이미 밝은 색은 6% 만 흰색을 섞는다
    var thread = softHex(hex, lum > 0.7 ? 0.06 : 0.14);

    // 실이 깔린 바탕 (칸 모서리엔 천이 비치는 결) — 예전의 -0.12 그림자는 살짝 덜 눌러 준다
    s.fillStyle = shade(thread, -0.07);
    s.fillRect(px, py, CELL, CELL);

    s.lineCap = 'round';

    // 흰 실·연한 실은 천·바탕과 비슷해 사라져 보인다 — 누른 테를 먼저 깐다
    if (lum > 0.84) {
      s.strokeStyle = 'rgba(122,104,80,.20)';
      s.lineWidth = CELL * 0.03;
      s.strokeRect(px + CELL * 0.02, py + CELL * 0.02, CELL * 0.96, CELL * 0.96);
      s.strokeStyle = 'rgba(122,104,80,.30)';
      s.lineWidth = CELL * 0.245;
      s.beginPath();
      s.moveTo(px + p, py + p);
      s.lineTo(px + CELL - p, py + CELL - p);
      s.moveTo(px + CELL - p, py + p);
      s.lineTo(px + p, py + CELL - p);
      s.stroke();
    }

    // 두 갈래 실
    s.strokeStyle = thread;
    s.lineWidth = CELL * 0.205;
    s.beginPath();
    s.moveTo(px + p, py + p);
    s.lineTo(px + CELL - p, py + CELL - p);
    s.moveTo(px + CELL - p, py + p);
    s.lineTo(px + p, py + CELL - p);
    s.stroke();

    // 윗면 광택
    if (lum < 0.9) {
      s.strokeStyle = shade(thread, 0.16);
      s.lineWidth = CELL * 0.075;
      s.beginPath();
      s.moveTo(px + p * 1.5, py + p * 2.0);
      s.lineTo(px + CELL * 0.60, py + CELL - p * 1.5);
      s.moveTo(px + CELL - p * 1.5, py + p * 2.0);
      s.lineTo(px + CELL * 0.40, py + CELL - p * 1.5);
      s.stroke();
    }

    // 네 모서리의 아이다 구멍
    s.fillStyle = 'rgba(90,68,48,.20)';
    var d = CELL * 0.072;
    s.fillRect(px - d / 2, py - d / 2, d, d);
    s.fillRect(px + CELL - d / 2, py - d / 2, d, d);
    s.fillRect(px - d / 2, py + CELL - d / 2, d, d);
    s.fillRect(px + CELL - d / 2, py + CELL - d / 2, d, d);
  }

  function composite() {
    var ctx = board.ctx;
    if (!ctx) return;
    var dpr = board.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, board.cssW, board.cssH);

    // 스테이지 배경
    var g = ctx.createLinearGradient(0, 0, 0, board.cssH);
    g.addColorStop(0, '#e2d5bd');
    g.addColorStop(1, '#d8c8ac');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, board.cssW, board.cssH);

    var bw = G.w * CELL * view.zoom, bh = G.h * CELL * view.zoom;

    // 천 그림자 — 오린 천 모양을 그대로 따라간다 (미리 구워 둔 그림자)
    if (layers.shadow) {
      var padX2 = SHADOW_PAD * view.zoom;
      ctx.drawImage(layers.shadow, view.panX - padX2, view.panY - padX2,
        bw + padX2 * 2, bh + padX2 * 2);
    }

    ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom,
      Math.round(dpr * view.panX), Math.round(dpr * view.panY));
    ctx.drawImage(layers.fabric, 0, 0);
    drawGuides(ctx);          // 칸 바탕·격자·숫자 (놓인 실 아래로 깔린다)
    ctx.drawImage(layers.stitch, 0, 0);
    drawCellAnims(ctx);       // 방금 놓은 한 땀 — 부드럽게 자리잡는 애니메이션
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ------------------------------------------------------------ 보기 조작 */
  function fitZoom() {
    if (!G) return 1;
    var vw = board.cssW, vh = board.cssH;
    return Math.min(vw / (G.w * CELL), vh / (G.h * CELL)) * FIT_MARGIN;
  }
  function clampView() {
    if (!G) return;                      // 도안을 닫은 뒤 남은 애니메이션은 조용히 끝난다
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
    var bx = (sx - view.panX) / (CELL * view.zoom);
    var by = (sy - view.panY) / (CELL * view.zoom);
    var x = Math.floor(bx), y = Math.floor(by);
    if (x < 0 || y < 0 || x >= G.w || y >= G.h) return -1;
    var idx = y * G.w + x;
    // 도안 바깥 빈 칸은 천이 아니다 — 누르면 그냥 화면이 움직인다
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
     1번 '감기는 촤르륵'(samples.html) 그대로 — 날카로운 클릭·비프음 없이
     천을 스치는 백색 소음과 감기는 리듬만 남긴다. 3kHz 위는 거의 남기지 않고
     모든 어택을 10ms 이상으로 늘려 '딱딱' 소리와 귀에 꽂히는 소음을 없앴다. */
  var MIX = {
    band: 650, q: 0.60, lp: 2400, trem: 13, depth: 0.22, bed: 0.175, attack: 0.12, low: 0.006,
    sw: { f: 620, f2: 900, q: 0.70, lp: 2400, gain: 0.052, attack: 0.022, decay: 0.110 },
    acc: { f: 430, q: 0.80, gain: 0.075, attack: 0.022, decay: 0.200 }
  };

  var audio = { ctx: null, out: null, bus: null, white: null, pink: null };

  function makeNoise(ac, kind, sec) {
    var len = Math.max(1, Math.floor(ac.sampleRate * sec));
    var buf = ac.createBuffer(1, len, ac.sampleRate);
    var d = buf.getChannelData(0);
    var i, w;
    if (kind === 'pink') {
      var b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (i = 0; i < len; i++) {
        w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
        b6 = w * 0.115926;
      }
    } else {
      for (i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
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
      comp.threshold.value = -16;
      comp.knee.value = 20;
      comp.ratio.value = 3;
      comp.attack.value = 0.004;
      comp.release.value = 0.24;
      out.connect(comp);
      comp.connect(ac.destination);
    } else {
      out.connect(ac.destination);
    }

    audio.ctx = ac;
    audio.out = out;
    audio.white = makeNoise(ac, 'white', 1.2);
    audio.pink = makeNoise(ac, 'pink', 3.0);
    audio.bus = ac.createGain();
    audio.bus.gain.value = S.settings.sound ? 3.0 : 0;
    audio.bus.connect(out);

    if (ac.state === 'suspended') ac.resume();
    // iOS 잠금 해제용 무음 한 알
    try {
      var b = ac.createBuffer(1, 1, ac.sampleRate);
      var s = ac.createBufferSource();
      s.buffer = b; s.connect(out); s.start(0);
    } catch (e) { }
    return ac;
  }

  // 소리를 끄면 이미 울리던 감기는 소리도 함께 잦아든다
  function applySoundGain() {
    if (!audio.ctx || !audio.bus) return;
    var t = audio.ctx.currentTime;
    var target = S.settings.sound ? 3.0 : 0;
    if (audio.bus.gain.setTargetAtTime) audio.bus.gain.setTargetAtTime(target, t, 0.04);
    else audio.bus.gain.value = target;
  }

  /* 천이 스치는 부드러운 소리 — 낮은 대역만 남기고 어택을 길게 */
  function sfxSwish(t, o) {
    var ac = audio.ctx;
    var src = ac.createBufferSource(); src.buffer = audio.pink;
    var hp = ac.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 210; hp.Q.value = 0.7;
    var hp2 = ac.createBiquadFilter();
    hp2.type = 'highpass'; hp2.frequency.value = 170; hp2.Q.value = 0.7;
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.value = o.q == null ? 0.7 : o.q;
    var a = o.attack == null ? 0.02 : o.attack;
    var d = o.decay == null ? 0.12 : o.decay;
    bp.frequency.setValueAtTime(o.f, t);
    if (o.f2) bp.frequency.linearRampToValueAtTime(o.f2, t + a + d * 0.6);
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = o.lp || 2400; lp.Q.value = 0.4;
    var g = ac.createGain();
    g.gain.setValueAtTime(0.00001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.00001, t + a + d);
    src.connect(hp); hp.connect(hp2); hp2.connect(bp); bp.connect(lp); lp.connect(g); g.connect(audio.bus);
    src.start(t, Math.random() * 1.8);
    src.stop(t + a + d + 0.05);
  }

  /* 둥근 저음 한 알 — 바늘/실이 천에 닿는 쿠션 */
  function sfxTone(t, o) {
    var ac = audio.ctx;
    var g = ac.createGain();
    var a = o.attack == null ? 0.012 : o.attack;
    var d = o.decay == null ? 0.18 : o.decay;
    g.gain.setValueAtTime(0.00001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + a);
    g.gain.exponentialRampToValueAtTime(0.00001, t + a + d);
    var oscs = [];
    function mk(mult, amp) {
      var osc = ac.createOscillator();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime((o.freq || 200) * mult, t);
      var node = g;
      if (amp !== 1) { node = ac.createGain(); node.gain.value = amp; node.connect(g); }
      osc.connect(node);
      oscs.push(osc);
    }
    mk(1, 1);
    if (o.harm) o.harm.forEach(function (h) { mk(h[0], h[1]); });
    g.connect(audio.bus);
    oscs.forEach(function (osc) { osc.start(t); osc.stop(t + a + d + 0.03); });
  }

  /* 실이 풀려 나오는 바닥 소리 — 감기는 리듬(트레몰로)을 얹은 노이즈 */
  function sfxBed(t, dur) {
    var ac = audio.ctx, m = MIX;
    dur = Math.max(0.4, dur);
    var src = ac.createBufferSource(); src.buffer = audio.pink; src.loop = true;
    var hp = ac.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 210; hp.Q.value = 0.7;
    var hp2 = ac.createBiquadFilter();
    hp2.type = 'highpass'; hp2.frequency.value = 170; hp2.Q.value = 0.7;
    var bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = m.band; bp.Q.value = m.q;
    var lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = m.lp; lp.Q.value = 0.4;
    var g = ac.createGain();
    g.gain.setValueAtTime(0.00001, t);
    g.gain.linearRampToValueAtTime(m.bed, t + m.attack);
    g.gain.setValueAtTime(m.bed, t + Math.max(m.attack + 0.05, dur - 0.5));
    g.gain.linearRampToValueAtTime(0.00001, t + dur);
    src.connect(hp); hp.connect(hp2); hp2.connect(bp); bp.connect(lp); lp.connect(g); g.connect(audio.bus);

    var lfo = ac.createOscillator();
    lfo.type = 'sine'; lfo.frequency.value = m.trem;
    var lg = ac.createGain(); lg.gain.value = m.bed * m.depth;
    lfo.connect(lg); lg.connect(g.gain);

    // 낮은 온기
    var src2 = ac.createBufferSource(); src2.buffer = audio.white; src2.loop = true;
    var lp2 = ac.createBiquadFilter();
    lp2.type = 'lowpass'; lp2.frequency.value = 175; lp2.Q.value = 0.6;
    var g2 = ac.createGain();
    g2.gain.setValueAtTime(0.00001, t);
    g2.gain.linearRampToValueAtTime(m.low, t + Math.min(dur * 0.5, 0.45));
    g2.gain.setValueAtTime(m.low, t + Math.max(0.5, dur - 0.45));
    g2.gain.linearRampToValueAtTime(0.00001, t + dur);
    src2.connect(lp2); lp2.connect(g2); g2.connect(audio.bus);

    src.start(t, Math.random() * 0.8); src.stop(t + dur + 0.06);
    src2.start(t, 0); src2.stop(t + dur + 0.06);
    lfo.start(t); lfo.stop(t + dur + 0.06);
  }

  function sfxLanding(t) {
    sfxTone(t, { freq: 224, type: 'sine', gain: 0.075, attack: 0.016, decay: 0.22 });
    sfxSwish(t, {
      f: MIX.acc.f, q: MIX.acc.q, lp: MIX.lp, gain: MIX.acc.gain * 0.8,
      attack: 0.03, decay: MIX.acc.decay
    });
  }

  function sfxStitch(t, k, soft) {
    var m = MIX;
    var f = m.sw.f * (1 + (k % 7) * 0.018);
    // 물결 소리는 길게 번지는 동안 깔리므로 조금 더 부드럽고 길게 (기관단총처럼 들리면 안 된다)
    sfxSwish(t, {
      f: f, f2: m.sw.f2, q: m.sw.q, lp: m.sw.lp,
      gain: m.sw.gain * (soft ? 0.66 : 1),
      attack: soft ? Math.max(m.sw.attack, 0.04) : m.sw.attack,
      decay: soft ? Math.max(m.sw.decay, 0.16) : m.sw.decay
    });
    if (k % 6 === 0) sfxTone(t, { freq: 212, gain: soft ? 0.022 : 0.034, attack: soft ? 0.03 : 0.018, decay: 0.2 });
  }

  /* 실이 다시 실타래로 감겨 들어가는 소리 */
  function sfxReel(t) {
    sfxSwish(t, { f: 820, f2: 400, q: 0.6, lp: 1500, gain: 0.05, attack: 0.07, decay: 0.40 });
  }

  /* 빈 천을 눌렀을 때 */
  function sfxCloth(t) {
    sfxSwish(t, { f: 520, q: 0.6, lp: 1100, gain: 0.05, attack: 0.018, decay: 0.09 });
  }

  /* 한 번 누를 때의 전체 소리.
     at = 실이 첫 칸에 닿는 시각(AudioContext 시간) · dur = 물결이 번지는 전체 시간(초) */
  function playWave(at, dur) {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    dur = Math.max(0.1, dur || 0.2);
    // 긴 물결은 끝에 숨을 조금 길게, 짧은 물결은 여운을 짧게 — 1칸 탭이 0.7초짜리 소리로 남지 않게
    sfxBed(at, dur + clamp(dur * 0.06, 0.13, 0.45));
    sfxLanding(at);
    // 칸이 채워지는 결을 따라 잔잔한 쓸림을 얹는다 — 물결이 느려져도 소리가 뜯여지지 않고
    // 하나로 이어진다 (촘촘한 연타 금지). 긴 물결은 횟수를 늘리지 않고 간격만 늘린다.
    var gap = clamp(dur / 34, 0.062, 0.17);   // 긴 물결에서도 잔잔하게 — 횟수는 34~40번, 간격만 늘어난다
    var count = Math.max(2, Math.round(dur / gap));
    for (var i = 0; i < count; i++) {
      var tick = at + (i / count) * dur * 0.98 + (Math.random() - 0.5) * 0.012;
      sfxStitch(tick, i, true);
    }
    sfxReel(at + dur + 0.06);
  }

  var stitchTick = 0;
  /* 끌어서 놓을 때의 한 땀 — 짧은 천 스침 한 번 */
  function playStitch() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    sfxStitch(ac.currentTime + 0.012, stitchTick++);
  }

  function playChime() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    var t = ac.currentTime + 0.02;
    sfxReel(t);
    var notes = [392.0, 493.88, 587.33];
    for (var i = 0; i < notes.length; i++) {
      sfxTone(t + 0.10 + i * 0.13, { freq: notes[i], gain: 0.055, attack: 0.05, decay: 0.55 });
    }
  }

  function playPop() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac || !audio.bus) return;
    var t = ac.currentTime + 0.01;
    sfxSwish(t, { f: 600, f2: 760, q: 0.7, lp: 2200, gain: 0.04, attack: 0.03, decay: 0.13 });
    sfxTone(t, { freq: 214, gain: 0.04, attack: 0.02, decay: 0.22 });
  }

  /* ------------------------------------------------------------ 효과 */
  var fx = { ctx: null, dpr: 1, running: false, pulls: [], confetti: [], pulses: [], sparkles: [], lastWave: null };

  function startFx() {
    if (fx.running) return;
    fx.running = true;
    requestAnimationFrame(fxTick);
  }

  // 화면을 옮길 때 남아 있던 실 가닥은 지운다
  function clearThreads() {
    fx.pulls.length = 0;
    fx.sparkles.length = 0;
  }

  /* 한 칸이 다 놓인 자리에 남는 반짝임 — '짜라랑'.
     실끝이 그 칸을 떠나 다음 칸으로 넘어가는 동안, 놓인 X 위에 또렷한 흰 X 와 부드러운 흰 빛이
     번졌다가 0.3초에 걸쳐 잦아든다. 실이 지나간 자리에 3~6칸짜리 반짝이는 꼬리가 남는다. */
  var SPARKLE_MS = 300;
  function sparkleCell(idx) {
    if (!G || idx < 0) return;
    if (fx.sparkles.length > 160) fx.sparkles.shift();
    var pos = cellScreenPos(idx);
    fx.sparkles.push({ x: pos.x, y: pos.y, s: CELL * view.zoom, t0: now() });
    startFx();
  }

  function drawSparkle(ctx, sp, t) {
    var p = clamp((t - sp.t0) / SPARKLE_MS, 0, 1);
    if (p >= 1) return;
    var a = Math.pow(1 - p, 1.35);                 // 서서히 잦아든다 (처음이 가장 밝다)
    var s = sp.s * (0.82 + 0.42 * easeOut(p));     // 살짝 번지며 사라진다
    var cx = sp.x, cy = sp.y, h = s * 0.34;

    // ① 칸을 덮는 부드러운 흰 빛
    var rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, s * 0.82);
    rg.addColorStop(0, 'rgba(255,255,255,' + (0.52 * a) + ')');
    rg.addColorStop(0.42, 'rgba(255,253,246,' + (0.20 * a) + ')');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.82, 0, Math.PI * 2);
    ctx.fillStyle = rg;
    ctx.fill();

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    // ② 놓인 한 땀과 같은 기울기의 또렷한 흰 X
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.96 * a) + ')';
    ctx.lineWidth = Math.max(1.3, s * 0.12);
    ctx.beginPath();
    ctx.moveTo(cx - h, cy - h); ctx.lineTo(cx + h, cy + h);
    ctx.moveTo(cx + h, cy - h); ctx.lineTo(cx - h, cy + h);
    ctx.stroke();
    // ③ X 가운데의 작은 빛무리 + 짧은 십자 광선 (앞쪽에서만 또렷하다)
    var glint = clamp(1 - p * 2.6, 0, 1);
    if (glint > 0) {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.10 * (0.7 + glint * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * glint) + ')';
      ctx.fill();
      var ray = s * 0.46 * (0.6 + 0.4 * easeOut(p));
      ctx.strokeStyle = 'rgba(255,255,255,' + (0.55 * glint) + ')';
      ctx.lineWidth = Math.max(1, s * 0.05);
      ctx.beginPath();
      ctx.moveTo(cx - ray, cy); ctx.lineTo(cx + ray, cy);
      ctx.moveTo(cx, cy - ray); ctx.lineTo(cx, cy + ray);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* 아래 실타래에서 실이 스르륵 딸려 올라오는 효과.
     쏘아 보내는 궤적이나 반짝임 대신, 여유 있게 늘어진 실 가닥이 천천히 뽑혀 나와
     한 땀에 닿으면 천으로 스며들듯 사그라진다. */
  var THREAD_ABSORB = 84;  // 물결이 끝난 뒤 실꼬리가 마지막 한 땀 속으로 따라 들어가는 시간 (죽은 꼬리 없이 0.1초 안)
  var THREAD_IDLE = 140;   // 손을 멈추고 이만큼 지나면 실꼬리가 한 땀 속으로 들어간다
  var THREAD_IDLE_OWNED = 900; // 물결이 도는 동안 쓰는 실은 이만큼 손이 없으면 주인을 놓아 준다 (물결이 4초까지 길어져도 안전하게, 실제로는 p.ownerUntil 이 먼저다)
  /* 한두 칸짜리 탭은 '톡' 하고 끝난다 — 실이 거의 머물지 않고 바로 한 땀 속으로 스며든다.
     (비행 34 + 머물기 10 + 흡수 40 = 0.084초. 프레임 한두 장(16~34ms)이 붙는 몫을 빼고 잡아 실측 1칸 ~0.12초.) */
  var THREAD_HOLD_SMALL = 10;   // 한두 칸: 마지막 칸에 닿은 뒤 머무는 시간
  var THREAD_ABSORB_SMALL = 40; // 한두 칸: 실꼬리가 사라지는 시간
  var THREAD_FLY_SMALL = 34;    // 한두 칸: 실타래→첫 칸 비행 시간 상한 (멀어도 34ms)
  /* 1칸 = 34 + 10 + 40 = 84ms 에 프레임 몫을 더해 실측 ~0.12초. */
  /* 물결(3칸~)의 꼬리 — 마지막 칸에 닿은 뒤 머물기 12ms + 흡수 72ms = 0.084초만 두고 곧바로 사라진다.
     (2026-12-12 4차: 참고 영상에는 칸이 다 놓인 뒤 아무 일 없이 남는 시간이 없다) */
  var THREAD_HOLD_WAVE = 12;    // 3칸~: 마지막 칸에 닿은 뒤 머무는 시간
  var THREAD_ABSORB_WAVE = 72;  // 3칸~: 실꼬리가 사라지는 시간
  var THREAD_FLY_MIN = 66; // 실타래→첫 칸 비행 시간 (가까울 때)
  var THREAD_FLY_MAX = 90; // (멀 때) — 큰 덩어리도 첫 칸까지는 금방 닿는다
  var THREAD_FLY_RATE = 0.16; // 1px 당 ms
  var MAX_STRANDS_PER_COLOR = 5; // 한 실타래에서 동시에 나오는 가닥 수 상한 (지금은 한 물결 = 한 가닥)
  function flyMsFor(dist) { return clamp(dist * THREAD_FLY_RATE, THREAD_FLY_MIN, THREAD_FLY_MAX); }

  /* 물결이 번지는 속도 — 참고 영상 실측(2026-12-12 4차): 실 한 가닥이 한 칸에 50ms,
     첫 칸까지 66~90ms(한두 칸은 34ms), 마지막 칸 뒤 0.084초면 끝.
     즉 1칸 0.12초 · 4칸 0.30초 · 15칸 0.87초 · 30칸 1.62초 · 65칸 3.37초.
     80칸을 넘으면 걸음만 부드럽게 줄여 전체가 3.8초(SWEEP_CAP_MS)를 넘지 않게 한다 (168칸 22ms/칸).
     값은 '탭한 순간 → 실이 마지막 칸 속으로 다 사라질 때까지'다. */
  var THREAD_STEP_MS = 50;    // 칸과 칸 사이 (1초에 20칸)
  var THREAD_STEP_MIN = 16;   // 한 프레임보다 짧은 걸음은 의미가 없다
  var SWEEP_CAP_MS = 3800;    // 아주 큰 덩어리도 3.8초를 넘기지 않는다
  function fillSweepMs(n) {
    n = clamp(Math.round(n || 1), 1, 4000);
    var small = n <= 2;
    var fly = small ? THREAD_FLY_SMALL : THREAD_FLY_MIN;   // 첫 칸까지의 비행(가까운 값)으로 잡는다
    var tail = small ? THREAD_HOLD_SMALL + THREAD_ABSORB_SMALL : THREAD_HOLD_WAVE + THREAD_ABSORB_WAVE;
    return Math.round(Math.min(SWEEP_CAP_MS, fly + (n - 1) * THREAD_STEP_MS + tail));
  }

  function newThread(ax, ay, target, hex, t) {
    return {
      ax: ax, ay: ay,
      anchorAt: t,
      tipX: ax, tipY: ay,
      tx: target.x, ty: target.y,
      vel: 0,
      phase: 'fly',
      flyT0: t,
      flyDur: flyMsFor(Math.hypot(target.x - ax, target.y - ay)),
      flyFromX: ax, flyFromY: ay,
      travelMs: 45,
      absorbAt: 0,
      absorb: 0,
      hex: hex,
      t0: t,
      lastTargetAt: t,
      colorIdx: 0,
      sway: Math.random() * Math.PI * 2,
      side: Math.random() < 0.5 ? -1 : 1,
      bowScale: 1,
      widthScale: 1,
      owner: 0,          // 이 가닥을 몰고 가는 물결(탭) — 물결마다 자기 가닥을 갖는다
      ownerUntil: 0,     // 이 물결이 끝날 때까지는 주인을 놓지 않는다 (긴 물결 안전선)
      land: null,        // 이 가닥이 지금 맡아 걷고 있는 칸 { idx, at, st }
      busy: false,       // 아직 자기 큐를 걷는 중 — 다른 물결이 빼앗지 않는다
      fromX: ax, fromY: ay,  // 실끝이 미끄러져 오는 구간의 시작점
      segT0: t,
      segMs: 0
    };
  }

  function spoolAnchor(colorIdx) {
    var srcEl = el.tray.querySelector('.spool[data-n="' + colorIdx + '"] .spool-art');
    var r = srcEl ? srcEl.getBoundingClientRect() : null;
    if (!r || !r.width) return { x: window.innerWidth / 2, y: window.innerHeight - 30 };
    return { x: r.left + r.width / 2, y: r.top + r.height * SPOOL_MOUTH_Y };
  }

  /* 한 색의 실은 실타래에서 한 가닥만 나오게 한다.
     다만 넓은 무늬를 한 번에 채울 때는 두세 가닥이 함께 나와 부챗살처럼 퍼지며
     물결의 서로 다른 앞머리를 따라간다 (2~3가닥).
     같은 색의 가닥들은 모두 한 실타래에서 나온다. */
  function threadsOf(hex) {
    var out = [];
    for (var i = 0; i < fx.pulls.length; i++) {
      if (fx.pulls[i].hex === hex && fx.pulls[i].phase !== 'absorb') out.push(fx.pulls[i]);
    }
    return out;
  }

  /* 실타래에서 1~3가닥을 뽑아 각각 targets[i] 로 보낸다.
     이미 나와 있는 가닥은 끝만 옮기고, 남는 가닥은 감아 넣는다.
     물결(waveId)마다 제 가닥을 갖는다 — 다른 손가락이 누른 물결의 실을 빼앗지 않으므로
     여러 곳을 연달아 눌러도 실들이 각자 자기 앞머리를 따라간다. */
  function strandDist(p, target) { return target ? Math.hypot(p.tipX - target.x, p.tipY - target.y) : 0; }

  function pullThreads(colorIdx, count, targets, waveId) {
    if (!G || !G.palette[colorIdx - 1]) return [];
    count = Math.max(1, Math.min(3, count || 1));
    var t = now();
    var hex = G.palette[colorIdx - 1].hex;
    var a = spoolAnchor(colorIdx);
    var live = threadsOf(hex);
    var group = [], i, p;
    var seed = (targets && targets[0]) || { x: a.x, y: a.y - 40 };
    waveId = waveId || 0;

    function take(q) {
      if (q.phase === 'absorb') { q.phase = 'draw'; q.absorb = 0; q.absorbAt = 0; }
      q.idleMs = 0; q.absorbMs = 0;          // 물결마다 자기 홀드·흡수 시간을 다시 받는다
      q.ax = a.x; q.ay = a.y; q.anchorAt = t;
      q.owner = waveId;
      q.busy = true;
      q.land = null;
      q.fromX = q.tipX; q.fromY = q.tipY;
      group.push(q);
    }

    // ① 이 물결이 쓰던 가닥은 그대로 이어 쓴다 (끝만 옮긴다)
    for (i = 0; i < live.length && group.length < count; i++) {
      p = live[i];
      if (p.owner === waveId) { p.busy = true; p.land = null; take(p); }
    }
    // ② 주인 없는 가닥 — 가까이 있으면 이어서 쓴다
    for (i = 0; i < live.length && group.length < count; i++) {
      p = live[i];
      if (group.indexOf(p) >= 0 || p.owner || p.busy || p.land) continue;
      if (p.phase === 'absorb' && t - p.absorbAt >= (p.absorbMs || THREAD_ABSORB) * 0.5) continue;
      if (strandDist(p, seed) > (waveId ? 190 : 1e9)) continue;
      take(p);
    }
    // ③ 모자라면 새로 뽑는다. 상한을 넘기면 거의 다 끝난 물결의 가닥만 넘겨받고, 아니면 적은 수로 간다.
    while (group.length < count) {
      var others = 0;
      for (i = 0; i < fx.pulls.length; i++) {
        if (fx.pulls[i].hex === hex && fx.pulls[i].phase !== 'absorb') others++;
      }
      if (others < MAX_STRANDS_PER_COLOR) {
        var tg = (targets && (targets[group.length] || targets[0])) || { x: a.x, y: a.y - 40 };
        var th = newThread(a.x, a.y, tg, hex, t);
        th.colorIdx = colorIdx;
        th.owner = waveId;
        fx.pulls.push(th);
        group.push(th);
        flySpool(colorIdx);
        startFx();
        continue;
      }
      var victim = null;
      for (i = 0; i < live.length; i++) {
        p = live[i];
        if (group.indexOf(p) >= 0 || !p.owner) continue;
        if (p.busy || p.land) continue;                    // 아직 자기 칸을 걷는 중인 가닥은 빼앗지 않는다
        if ((p.remain || 0) > 6) continue;                    // 거의 다 끝난 물결의 가닥만
        if (!victim || (p.remain || 0) < (victim.remain || 0)) victim = p;
      }
      if (victim) { take(victim); continue; }
      break;
    }

    for (i = 0; i < group.length; i++) {
      group[i].widthScale = count > 1 ? 0.88 : 1;
      group[i].side = i % 2 ? -1 : 1;          // 좌우로 번갈아 휘어 부챗살이 된다
      group[i].bowScale = 1 + i * 0.55;
    }

    for (i = 0; i < group.length; i++) {
      var tt = targets && (targets[i] || targets[0]);
      if (tt) moveThreadTip(group[i], tt.x, tt.y, t, i === 0);
      else group[i].lastTargetAt = t;
    }
    return group;
  }

  function pullThread(idx, colorIdx) {
    return pullThreads(colorIdx, 1, [cellScreenPos(idx)])[0] || null;
  }

  /* 물결이 끝나면 실타래로 되감지 않는다.
     실타래 쪽 실끝이 마지막 한 땀 속으로 따라 들어가듯 빨려들며 사라진다 (날린 실은 그대로 한 땀에 스며든다). */
  function absorbThread(p, delay) {
    if (!p || p.phase === 'absorb') return;
    p.phase = 'absorb';
    p.owner = 0;
    p.land = null;
    p.busy = false;
    p.absorbAt = now() + Math.max(0, delay || 0);
    p.absorb = 0;
    p.vel = 0;
    startFx();
  }

  // 실을 날려 보낼 때 실타래가 살짝 흔들린다
  function flySpool(colorIdx) {
    if (!colorIdx || !el.tray) return;
    var node = el.tray.querySelector('.spool[data-n="' + colorIdx + '"] .spool-art');
    if (!node) return;
    node.classList.remove('flying');
    void node.offsetWidth;                 // 애니메이션 다시 시작
    node.classList.add('flying');
    setTimeout(function () { if (node.isConnected) node.classList.remove('flying'); }, 380);
  }

  // 이어진 칸이 물결처럼 번질 때, 실끝이 그 물결을 따라 미끄러지듯 움직인다
  function moveThreadTip(p, tx, ty, t, force, segMs) {
    var dist = Math.hypot(tx - p.tipX, ty - p.tipY);
    if (!force && dist < 2) return;
    p.fromX = p.tipX; p.fromY = p.tipY;
    p.tx = tx; p.ty = ty;
    p.lastTargetAt = t;
    p.segT0 = t;
    p.segMs = segMs || clamp(dist * 0.3, 26, 90);   // 실끝이 이 칸까지 지나가는 시간
    p.travelMs = p.segMs;
    if (p.phase === 'absorb') { p.phase = 'draw'; p.absorb = 0; p.absorbAt = 0; }
    else if (p.phase !== 'fly') p.phase = 'draw';
    startFx();
  }

  function pulseAt(x, y, hex) {
    fx.pulses.push({ x: x, y: y, t0: now(), dur: 3600, color: hex });
    startFx();
  }
  function confettiBurst(colors, n) {
    var W = window.innerWidth;
    for (var i = 0; i < (n || 120); i++) {
      fx.confetti.push({
        x: W / 2 + (Math.random() - 0.5) * W * 0.5,
        y: -20 - Math.random() * window.innerHeight * 0.2,
        vx: (Math.random() - 0.5) * 260,
        vy: 120 + Math.random() * 220,
        w: 5 + Math.random() * 7, h: 8 + Math.random() * 9,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 12,
        color: colors[(Math.random() * colors.length) | 0],
        t0: now(), life: 2600 + Math.random() * 1400
      });
    }
    startFx();
  }

  /* 실 가닥 하나를 그린다.
     실타래 구멍에서 위로 빠져나와 한 땀 아래로 휘어 오르는 곡선 —
     곧은 사선이 아니라 실이 딸려 나오며 늘어지는 결이 보이게 하고,
     끝은 가늘게 사그라들며 천에 스며든다. */
  function drawThreadStrand(ctx, p, t) {
    var ax = p.ax, ay = p.ay, bx = p.tipX, by = p.tipY;
    var dx = bx - ax, dy = by - ay;
    var len = Math.hypot(dx, dy);
    if (len < 1.2) return;

    var nx = -dy / len, ny = dx / len;
    // 실타래 위로 뽑혀 올라오는 높이 — 가까운 칸에도 짧게 고개를 든다
    var lift = clamp((ay - by) * 0.58, 14, 150);
    // 미세하게 흔들리는 늘어짐 (가닥마다 조금씩 다르게 휘어 부챗살이 된다)
    var bow = p.side * Math.min(34, len * 0.075) * (p.bowScale || 1)
            + Math.sin((t - p.t0) / 520 + p.sway) * Math.min(8, len * 0.022);
    var c1x = ax + dx * 0.10 + nx * bow * 0.6;
    var c1y = ay - lift;
    var c2x = bx - dx * 0.20 + nx * bow;
    var c2y = by + clamp((ay - by) * 0.20, 0, 60);

    var u0 = 0, alpha = 1, sink = 0, base = 1;
    if (p.phase === 'absorb') {
      sink = clamp(p.absorb || 0, 0, 1);
      u0 = easeInOutSine(sink) * 0.95;   // 실타래 쪽 끝부터 한 땀 속으로 빨려 들어간다
      alpha = sink < 0.5 ? 1 : Math.max(0, 1 - (sink - 0.5) / 0.5);
      base = 1 - sink;
    }

    var N = 28, k;
    var pts = [], lw = [];
    var w0 = 4.9 * (p.widthScale || 1) * (p.phase === 'absorb' ? (1 - 0.25 * clamp(p.absorb || 0, 0, 1)) : 1);
    for (k = 0; k <= N; k++) {
      var u = u0 + (1 - u0) * (k / N);
      var v = 1 - u;
      var x = v * v * v * ax + 3 * v * v * u * c1x + 3 * v * u * u * c2x + u * u * u * bx;
      var y = v * v * v * ay + 3 * v * v * u * c1y + 3 * v * u * u * c2y + u * u * u * by;
      var dvx = 3 * v * v * (c1x - ax) + 6 * v * u * (c2x - c1x) + 3 * u * u * (bx - c2x);
      var dvy = 3 * v * v * (c1y - ay) + 6 * v * u * (c2y - c1y) + 3 * u * u * (by - c2y);
      var tl = Math.hypot(dvx, dvy) || 1;
      pts.push({ x: x, y: y, nx: -dvy / tl, ny: dvx / tl });
      lw.push(w0 * (1 - 0.70 * Math.pow(k / N, 1.25)) + 0.8);   // 실끝으로 갈수록 가늘게
    }

    function strokePath(width, color, a) {
      ctx.save();
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (var m = 1; m <= N; m++) ctx.lineTo(pts[m].x, pts[m].y);
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 실 가닥 본체 색 — 원래 실 색에 흰색을 28% 섞어 한 톤 연하게(파스텔) 보이게 한다.
    // 바탕 그림자·테도 회갈색을 옅게 두어 가닥이 무겁게 눌리지 않는다.
    var tipHex = softHex(p.hex, 0.28);
    var lum = luminance(p.hex);

    // 번지는 테 — 숫자가 빽빽한 천 위에서도 가닥이 떠 보이게
    strokePath(w0 * 2.5 + 2, lum > 0.82 ? 'rgba(126,108,84,.18)' : rgba(tipHex, 0.26), alpha * 0.26);
    // 바탕에 눌린 그림자 테
    strokePath(w0 + 2.6, 'rgba(108,90,70,.15)', alpha * 0.42);

    // 실 가닥 본체
    ctx.save();
    ctx.globalAlpha = alpha;
    var grad = ctx.createLinearGradient(pts[0].x, pts[0].y, pts[N].x, pts[N].y);
    grad.addColorStop(0, rgba(tipHex, 0.98));
    grad.addColorStop(0.55, rgba(tipHex, 0.97));
    grad.addColorStop(0.86, rgba(softHex(p.hex, 0.36), 0.9));
    grad.addColorStop(1, rgba(softHex(p.hex, 0.46), 0.5));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(pts[0].x + pts[0].nx * lw[0] / 2, pts[0].y + pts[0].ny * lw[0] / 2);
    for (k = 1; k <= N; k++) ctx.lineTo(pts[k].x + pts[k].nx * lw[k] / 2, pts[k].y + pts[k].ny * lw[k] / 2);
    for (k = N; k >= 0; k--) ctx.lineTo(pts[k].x - pts[k].nx * lw[k] / 2, pts[k].y - pts[k].ny * lw[k] / 2);
    ctx.closePath();
    ctx.fill();
    // 밝은 실도 천에 묻히지 않게 가장자리를 살짝만 눌러 준다 (예전의 진한 테는 뺐다)
    ctx.globalAlpha = alpha * (lum > 0.82 ? 0.62 : (lum > 0.6 ? 0.34 : 0.22));
    ctx.strokeStyle = lum > 0.82 ? '#a89c86' : shade(tipHex, -0.22);
    ctx.lineWidth = lum > 0.82 ? 1.1 : 0.85;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();

    // 실의 결 — 은은한 하이라이트 (흰 실에는 그리지 않는다)
    if (lum < 0.86) {
      ctx.save();
      ctx.globalAlpha = alpha * 0.44;
      ctx.beginPath();
      ctx.moveTo(pts[1].x, pts[1].y);
      for (k = 2; k <= N - 1; k++) ctx.lineTo(pts[k].x, pts[k].y);
      ctx.strokeStyle = 'rgba(255,255,255,.62)';
      ctx.lineWidth = 1.1;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 실타래 구멍에 걸린 실고리 — 실이 어디서 나오는지 한눈에 보이게
    if (base > 0.01) {
      ctx.save();
      ctx.globalAlpha = alpha * base;
      ctx.beginPath();
      ctx.ellipse(ax, ay + 1, 3.6, 2.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = rgba(tipHex, 0.94);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,100,78,.24)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }

    // 실끝 — 작고 둥글게. 흰 점이 번쩍이지 않는다
    var nub = 2.6 * (1 - sink * 0.9);
    if (nub > 0.3) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(bx, by, nub, 0, Math.PI * 2);
      ctx.fillStyle = rgba(tipHex, 0.96);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(bx - 0.4, by - 0.4, nub * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.6)';
      ctx.fill();
      ctx.restore();
    }
  }

  function fxTick() {
    var ctx = fx.ctx;
    if (!ctx) { fx.running = false; return; }
    var dpr = fx.dpr, t = now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    var alive = 0;
    var dt = clamp(t - (fx.lastT || t), 8, 48);
    fx.lastT = t;

    // 방금 놓인 칸 위의 반짝임 — 실 가닥 아래에 깔리게 먼저 그린다 (실끝은 늘 또렷하게)
    for (var sp2 = fx.sparkles.length - 1; sp2 >= 0; sp2--) {
      var spr = fx.sparkles[sp2];
      if (t - spr.t0 >= SPARKLE_MS) { fx.sparkles.splice(sp2, 1); continue; }
      alive++;
      drawSparkle(ctx, spr, t);
    }

    // 실타래에서 딸려 올라오는 실 가닥
    for (var i = fx.pulls.length - 1; i >= 0; i--) {
      var p = fx.pulls[i];
      alive++;
      // 트레이가 스크롤되어 실타래가 움직이면 실의 시작점도 함께 따라간다
      if (p.phase !== 'absorb' && t - (p.anchorAt || 0) > 150) {
        var sp = spoolAnchor(p.colorIdx);
        p.ax = sp.x; p.ay = sp.y; p.anchorAt = t;
      }
      if (p.phase === 'absorb') {
        // 물결이 끝난 뒤 — 실타래 쪽 실끝이 마지막 한 땀 속으로 따라 들어가며 사라진다
        var ak = (t - p.absorbAt) / (p.absorbMs || THREAD_ABSORB);
        if (ak >= 1) { fx.pulls.splice(i, 1); continue; }
        if (ak > 0) p.absorb = ak;
      } else if (p.phase === 'fly') {
        // 실타래에서 맡은 첫 칸으로 날아간다 — 실끝이 닿은 뒤에야 그 칸이 채워진다
        var fr = clamp((t - p.flyT0) / p.flyDur, 0, 1);
        var fe = easeOut(fr);
        p.tipX = lerp(p.flyFromX, p.tx, fe);
        p.tipY = lerp(p.flyFromY, p.ty, fe);
        if (fr >= 1) { p.phase = 'draw'; p.vel = 0; p.tipX = p.tx; p.tipY = p.ty; }
      } else if (p.phase === 'draw') {
        // 실끝은 이전 칸에서 다음 칸으로 미끄러지듯 이어진다 — 끊겼다 붙지 않고 스르르 따라간다
        var seg = p.segMs || 0;
        var u = seg > 0 ? (t - (p.segT0 || 0)) / seg : 1;
        if (u < 1) {
          var ee = easeInOutSine(clamp(u, 0, 1));
          p.tipX = (p.fromX == null ? p.tipX : p.fromX) + (p.tx - (p.fromX == null ? p.tipX : p.fromX)) * ee;
          p.tipY = (p.fromY == null ? p.tipY : p.fromY) + (p.ty - (p.fromY == null ? p.tipY : p.fromY)) * ee;
        } else {
          p.tipX = p.tx; p.tipY = p.ty;
        }
        // 물결이 도는 동안(주인이 있는 동안)에는 손이 멈춰도 실을 유지한다.
        // 물결이 끝나면 잠시 뒤 실타래 쪽 실끝이 마지막 한 땀 속으로 빨려들며 사라진다 (되감지 않는다).
        if (p.owner) {
          // 물결이 도는 동안에는 주인을 놓지 않는다 — 7초짜리 긴 물결이 중간에 실을 잃으면 안 된다.
          // 물결이 죽어도(탭 취소·전환) ownerUntil + THREAD_IDLE_OWNED 뒤에는 안전하게 놓는다.
          var ownLimit = Math.max(p.lastTargetAt + THREAD_IDLE_OWNED, p.ownerUntil || 0);
          if (t > ownLimit) p.owner = 0;
        } else if (t - p.lastTargetAt > (p.idleMs || THREAD_IDLE)) {
          absorbThread(p, 0);
        }
      }
      // 실끝이 맡은 칸에 닿은 바로 그 프레임에서 그 칸을 놓는다 — 실이 없는 칸이 채워지지 않는다
      if (p.land && t >= p.land.at) {
        var L = p.land;
        p.land = null;
        if (L && L.land) L.land(L);
      }
      drawThreadStrand(ctx, p, t);
    }

    // 힌트 펄스
    for (var m = fx.pulses.length - 1; m >= 0; m--) {
      var pu = fx.pulses[m];
      var pt = (t - pu.t0) / pu.dur;
      if (pt >= 1) { fx.pulses.splice(m, 1); continue; }
      alive++;
      var cellPx = CELL * view.zoom;
      // 칸 자체를 살짝 밝게
      var flash = 0.32 * (1 - pt);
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
        ctx.strokeStyle = 'rgba(194,69,63,' + (0.9 * (1 - local)) + ')';
        ctx.lineWidth = 3 * (1 - local) + 1.2;
        ctx.stroke();
      }
    }

    // 색종이
    for (var c = fx.confetti.length - 1; c >= 0; c--) {
      var cf = fx.confetti[c];
      var ct = (t - cf.t0) / 1000;
      if (ct > 4.2) { fx.confetti.splice(c, 1); continue; }
      alive++;
      var cx2 = cf.x + cf.vx * ct;
      var cy2 = cf.y + cf.vy * ct + 420 * ct * ct;
      if (cy2 > window.innerHeight + 40) { fx.confetti.splice(c, 1); continue; }
      ctx.save();
      ctx.translate(cx2, cy2);
      ctx.rotate(cf.rot + cf.vr * ct);
      ctx.globalAlpha = clamp(1.15 - ct / 4.2, 0, 1);
      ctx.fillStyle = cf.color;
      ctx.fillRect(-cf.w / 2, -cf.h / 2, cf.w, cf.h);
      ctx.restore();
    }

    if (alive > 0) requestAnimationFrame(fxTick);
    else { fx.running = false; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); }
  }

  /* ------------------------------------------------------------ 토스트 */
  var toastTimer = null;
  function toast(msg, ms) {
    el.toast.textContent = msg;
    el.toast.classList.add('show');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('show'); }, ms || 1900);
  }

  /* 목록 화면 안내 — 잠긴 도안을 눌렀을 때 (게임 화면 토스트는 숨겨져 있다) */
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
  var gallerySize = '전체';            // '전체' | '작음' | '보통' | '큼'
  var galleryTab = 'library';          // 'library' | 'daily'

  function isDaily(p) { return p.tab === 'daily'; }

  /* 라이브러리 도안은 목록 정보만 먼저 받고, 격자·팔레트는 도안을 열 때
     data/{id}.json 에서 불러온다 (300개 도안을 폰에서도 가볍게). */
  function ncolOf(p) { return p.colors ? p.colors.length : (p.ncol || 0); }
  function sizeOf(p) {
    if (p.size) return p.size;
    var m = Math.max(p.w, p.h);
    return m >= 38 ? 'l' : (m >= 28 ? 'm' : 's');
  }
  var SIZE_LABEL = { s: '작음', m: '보통', l: '큼' };
  var DATA_V = '20261212r';            // 도안 파일이 바뀌면 이 값을 올린다 (캐시 무효화)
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

  function buildGridCount() {
    if (document.getElementById('gridCount')) return;
    var grid = $('#patternGrid');
    if (!grid || !grid.parentNode) return;
    var d = document.createElement('p');
    d.id = 'gridCount';
    d.className = 'grid-count';
    grid.parentNode.insertBefore(d, grid);
  }
  /* 일일 도안은 그날이 되면 저절로 열린다.
     · 12월: 1일 ~ 오늘까지 열림 (오늘 이후는 '12월 N일 예정')
     · 그 밖의 달: 12월이 지난 뒤에도 도안이 영영 잠기지 않게 모두 열어 둔다 */
  function isDayUnlocked(p) {
    if (!isDaily(p)) return true;
    var now = new Date();
    if (now.getMonth() === 11) return p.day <= now.getDate();
    return true;
  }
  function dailyLabel(p) {
    var now = new Date();
    if (now.getMonth() === 11 && p.day > now.getDate()) return '12월 ' + p.day + '일 예정';
    return '12월 ' + p.day + '일';
  }
  function patternsOfTab() {
    return PATTERNS.filter(function (p) { return isDaily(p) === (galleryTab === 'daily'); });
  }
  function todayDate() { return new Date().getDate(); }
  function isDecember() { return new Date().getMonth() === 11; }
  function todaysPattern() {
    if (!isDecember()) return null;
    var d = todayDate();
    var list = PATTERNS.filter(isDaily);
    return list.filter(function (p) { return p.day === d; })[0] || null;
  }
  function fmtDate(d) {
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getDay()];
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + wd + '요일';
  }

  function buildThemeBar() {
    var bar = $('#themeBar');
    if (!bar) return;
    var themes = ['전체'];
    PATTERNS.forEach(function (p) {
      if (isDaily(p)) return;                    // 일일 도안은 자기 탭에서 보여 준다
      if (p.theme && themes.indexOf(p.theme) < 0) themes.push(p.theme);
    });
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

  /* 도안 크기 거르개 — 주제 줄 바로 아래 한 줄 */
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

  /* 일일 탭 머리말 — 오늘 날짜와 오늘의 도안 */
  function renderDailyHead() {
    var t = todaysPattern();
    var dateEl = $('#dailyDate');
    if (dateEl) dateEl.textContent = isDecember() ? fmtDate(new Date()) : '12월의 일일 도안';
    var countEl = $('#dailyRowCount');
    if (countEl) countEl.textContent = PATTERNS.filter(isDaily).length + '개';
    var btn = $('#dailyTodayBtn');
    var daily = PATTERNS.filter(isDaily);
    var fresh = 0;
    daily.forEach(function (p) {
      if (!isDayUnlocked(p)) return;          // 아직 안 열린 날은 배지에 세지 않는다
      var e = entryFor(p);
      var any = false;
      if (e) { for (var i = 0; i < e.bits.length; i++) if (e.bits[i]) { any = true; break; } }
      if (!any) fresh++;
    });
    var nb = $('#tabDailyNew');
    if (nb) {
      nb.textContent = String(fresh);
      nb.classList.toggle('hidden', fresh === 0);
    }
    if (!btn) return;
    if (!t) { btn.classList.add('hidden'); return; }
    btn.classList.remove('hidden');
    $('#dailyTodayEmoji').textContent = t.emoji;
    $('#dailyTodayName').textContent = t.name;
    btn.onclick = function () { openPattern(t); };
  }

  function setGalleryTab(tab) {
    if (galleryTab === tab) return;
    galleryTab = tab;
    var daily = tab === 'daily';
    var libBtn = $('#tabLibrary'), dayBtn = $('#tabDaily');
    if (libBtn) { libBtn.setAttribute('aria-pressed', daily ? 'false' : 'true'); libBtn.setAttribute('aria-selected', daily ? 'false' : 'true'); }
    if (dayBtn) { dayBtn.setAttribute('aria-pressed', daily ? 'true' : 'false'); dayBtn.setAttribute('aria-selected', daily ? 'true' : 'false'); }
    var head = $('#dailyHead'), bar = $('#themeBar'), stats = $('#stats');
    var sizeBar = $('#sizeBar');
    if (head) head.classList.toggle('hidden', !daily);
    if (bar) bar.classList.toggle('hidden', daily);
    if (sizeBar) sizeBar.classList.toggle('hidden', daily);
    if (stats) stats.classList.toggle('hidden', daily);
    if (daily) renderDailyHead();
    renderGallery();
    el.gallery.scrollTop = 0;
    playPop();
  }

  var PAGE = 60;                        // 한 번에 그리는 카드 수
  var galleryList = [];
  var galleryShown = 0;
  var cardObserver = null;

  function cardDraw(card, p, entry) {
    var canvas = card.querySelector('canvas');
    if (canvas && !card._drawn) {
      card._drawn = true;
      drawThumb(canvas, p, entry, false);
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
              }).catch(function () {});
            }
          }
        });
      }, { root: null, rootMargin: '420px 0px' });
    }
    nodes.forEach(function (c) { cardObserver.observe(c); });
  }

  function cardOf(p, ctx) {
    var dailyTab = ctx.dailyTab, today = ctx.today;
    var unlocked = ctx.unlockedFor(p);
    var e = unlocked ? entryFor(p) : null;
    var done = ctx.doneOf(p, e);
    var pct = ctx.pctOf(p, done);
    var badge;
    if (pct >= 100) badge = '<span class="card-badge done">완성</span>';
    else if (dailyTab && !unlocked) badge = '<span class="card-badge soon">' + dailyLabel(p) + '</span>';
    else if (dailyTab && today && p.id === today.id) badge = '<span class="card-badge today">오늘 · ' + dailyLabel(p) + '</span>';
    else if (dailyTab) badge = '<span class="card-badge date">' + dailyLabel(p) + '</span>';
    else if (pct > 0) badge = '<span class="card-badge soft">' + pct + '%</span>';
    else badge = '';

    var card = document.createElement('button');
    card.className = 'card' +
      (dailyTab && today && p.id === today.id ? ' is-today' : '') +
      (unlocked ? '' : ' is-locked');
    card.type = 'button';
    card.setAttribute('data-id', p.id);
    if (!unlocked) {
      card.setAttribute('data-locked', '1');
      card.setAttribute('aria-label', p.name + ' — ' + dailyLabel(p) + '에 열려요');
    }
    card.innerHTML =
      '<div class="card-thumb"><canvas></canvas>' + badge +
      '<span class="card-theme">' + (p.theme || '') + '</span>' +
      '</div>' +
      '<div class="card-title">' + p.emoji + ' ' + p.name + '</div>' +
      '<div class="card-meta"><span>' + p.w + '×' + p.h + '</span><i class="dot"></i>' +
      '<span>' + ncolOf(p) + '색</span><i class="dot"></i>' +
      '<span>' + (SIZE_LABEL[sizeOf(p)] || p.difficulty) + '</span></div>' +
      '<div class="card-bar"><i class="' + (pct >= 100 ? 'done' : '') + '" style="width:' + pct + '%"></i></div>';
    card._p = p; card._e = e; card._pct = pct;
    card.addEventListener('click', function () {
      if (!unlocked) { galleryNote('🔒 12월 ' + p.day + '일에 열리는 도안이에요'); return; }
      openPattern(p);
    });
    return card;
  }

  function appendCards(ctx) {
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
    if (el.grid) el.grid.innerHTML = '';
    thumbCards = {};
    if (cardObserver) { cardObserver.disconnect(); cardObserver = null; }
    galleryShown = 0;
    var totalDone = 0, totalStitch = 0, remaining = 0, best = null;
    var dailyTab = galleryTab === 'daily';
    var today = dailyTab ? todaysPattern() : null;

    function doneOf(p, e) {
      var d = 0;
      if (e) { for (var i = 0; i < e.bits.length; i++) if (e.bits[i]) d++; }
      return d;
    }
    function pctOf(p, done) {
      var pct = Math.round(done / (p.total || 1) * 100);
      if (done > 0 && pct < 1) pct = 1;
      return pct;
    }

    var list = PATTERNS.slice();
    if (dailyTab) list.sort(function (a, b) { return a.day - b.day; });
    var themeOk = function (p) { return dailyTab || galleryTheme === '전체' || p.theme === galleryTheme; };
    var sizeOk = function (p) { return dailyTab || gallerySize === '전체' || SIZE_LABEL[sizeOf(p)] === gallerySize; };

    list.forEach(function (p) {
      if (isDaily(p) !== dailyTab) return;
      var unlocked = isDayUnlocked(p);
      var e = unlocked ? entryFor(p) : null;
      var done = doneOf(p, e);
      var pct = pctOf(p, done);
      if (unlocked) totalStitch += done;
      if (pct >= 100) totalDone++;
      else {
        remaining++;
        if (pct > 0 && (!best || pct > best.pct)) best = { p: p, pct: pct };
      }
    });

    galleryList = list.filter(function (p) { return isDaily(p) === dailyTab && themeOk(p) && sizeOk(p); });

    var count = $('#gridCount');
    if (count) {
      count.textContent = (dailyTab ? '12월 일일 도안 ' : '도안 ') + galleryList.length + '개' +
        (dailyTab ? '' : (galleryTheme === '전체' ? '' : ' · ' + galleryTheme));
    }

    el.statDone.textContent = totalDone;
    el.statStitch.textContent = fmtInt(totalStitch);
    el.statColors.textContent = remaining;

    if (best && !dailyTab) {
      el.resumeCard.classList.remove('hidden');
      el.resumeName.textContent = best.p.emoji + ' ' + best.p.name;
      el.resumePct.textContent = best.pct + '% 완성';
      $('#resumeBtn').onclick = function () { openPattern(best.p); };
    } else {
      el.resumeCard.classList.add('hidden');
    }

    appendCards({ dailyTab: dailyTab, today: today, unlockedFor: isDayUnlocked, doneOf: doneOf, pctOf: pctOf });
    el.gallery.scrollTop = 0;
  }

  /* 도안 카드 미리보기 — 아직 놓지 않은 칸은 흑백 스케치, 놓은 칸은 실 색으로 채워진다.
     처음에는 흑백 스케치, 다 채우면 원래 그림.
     흑백 스케치는 도안 격자와 같은 좌표로 그린 고해상도 그림(art/thumb/*.png)을
     칸보다 섬세하게 보여 줘서, 40칸짜리 도안도 무슨 그림인지 한눈에 알아본다. */
  var THUMB_SIZE = 288;                     // 카드 미리보기 해상도 (300개를 폰에서도 가볍게)
  var THUMB_WASH = 0.62;      // 스케치 위에 실 색을 덮는 정도 (남은 결이 비쳐 실물 십자수처럼 보인다)
  var thumbCache = {};        // id -> { img, ready, failed, base }
  var thumbOrder = [];        // 오래 쓴 스케치부터 버린다 (300개 카드 메모리 지키기)
  var THUMB_CACHE_MAX = 120;
  var thumbCards = {};        // id -> { canvas, p, entry, fullColor } (지금 화면의 카드)

  function thumbMeta(p) {
    var t = thumbCache[p.id];
    if (t) return t;
    thumbOrder.push(p.id);
    if (thumbOrder.length > THUMB_CACHE_MAX) {
      var oldId = thumbOrder.shift();
      if (oldId && thumbCache[oldId] && !(thumbCards[oldId] && thumbCards[oldId].canvas && thumbCards[oldId].canvas.isConnected)) {
        try { thumbCache[oldId].img.src = ''; } catch (e) {}
        delete thumbCache[oldId];
      }
    }
    t = thumbCache[p.id] = { img: null, ready: false, failed: false, base: null };
    if (!p.thumb) { t.failed = true; return t; }
    var img = new Image();
    t.img = img;
    img.onload = function () {
      t.ready = true;
      var card = thumbCards[p.id];
      if (card && card.canvas && card.canvas.isConnected) {
        drawThumb(card.canvas, card.p, card.entry, card.fullColor);
      }
    };
    img.onerror = function () { t.failed = true; };
    img.src = p.thumb;
    return t;
  }

  /* 흑백 스케치를 카드 크기에 맞춰 미리 한 장 그려 둔다 (카드마다 다시 그리지 않게) */
  function thumbBase(p, ox, oy, cellPx) {
    var t = thumbMeta(p);
    if (!t.ready) return null;
    if (t.base && t.base.ox === ox && t.base.oy === oy && t.base.cellPx === cellPx) return t.base.canvas;
    var c = document.createElement('canvas');
    c.width = c.height = THUMB_SIZE;
    var g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(t.img, 0, 0, t.img.naturalWidth, t.img.naturalHeight,
      ox, oy, cellPx * p.w, cellPx * p.h);
    t.base = { canvas: c, ox: ox, oy: oy, cellPx: cellPx };
    return c;
  }

  /* 스케치 그림이 없거나 아직 안 왔을 때 — 도안 칸을 밝고 또렷한 회색으로 급히 그린다 */
  function paintGridSketch(ctx, p, entry, ox, oy, cellPx, step) {
    var lmin = 1, lmax = 0, i, num, lv;
    for (i = 0; i < p.grid.length; i++) {
      num = cellNum(p.grid, i);
      if (!num) continue;
      lv = luminance(p.colors[num - 1].hex);
      if (lv < lmin) lmin = lv;
      if (lv > lmax) lmax = lv;
    }
    var lspan = Math.max(0.18, lmax - lmin);
    for (i = 0; i < p.grid.length; i++) {
      num = cellNum(p.grid, i);
      if (!num) continue;
      if (entry && entry.bits[i]) continue;         // 놓은 칸은 실 색이 덮는다
      var t = clamp((luminance(p.colors[num - 1].hex) - lmin) / lspan, 0, 1);
      var v = Math.round(72 + 180 * Math.pow(t, 0.78));
      ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + 1) + ')';
      ctx.fillRect(ox + (i % p.w) * cellPx, oy + ((i / p.w) | 0) * cellPx,
        Math.ceil(cellPx), Math.ceil(cellPx));
    }
  }

  function cellNum(grid, i) {
    var c = grid.charCodeAt(i);
    return c >= 48 && c <= 57 ? c - 48 : (c >= 97 && c <= 122 ? c - 87 : 0);
  }

  function drawThumb(canvas, p, entry, fullColor) {
    var size = THUMB_SIZE;
    if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, size, size);      // 도안 바깥은 카드 바탕이 비친다 (그림 모양)
    ctx.imageSmoothingEnabled = false;    // 픽셀을 또렷하게 (뭉개진 회색 금지)
    var cellPx = Math.min(size / p.w, size / p.h) * 0.98;
    var ox = Math.floor((size - cellPx * p.w) / 2), oy = Math.floor((size - cellPx * p.h) / 2);
    var step = cellPx / 7;

    var base = null;
    if (!fullColor) {
      thumbCards[p.id] = { canvas: canvas, p: p, entry: entry, fullColor: fullColor };
      base = p.thumb ? thumbBase(p, ox, oy, cellPx) : null;
      if (base) ctx.drawImage(base, 0, 0);
      else if (p.grid) paintGridSketch(ctx, p, entry, ox, oy, cellPx, step);
    }
    if (!p.grid) return;                   // 격자가 아직 없으면 스케치만 (열 때 받아 온다)

    if (!entry && !fullColor) return;      // 아직 아무것도 안 놓았으면 흑백 스케치 그대로

    for (var i = 0; i < p.grid.length; i++) {
      var num = cellNum(p.grid, i);
      if (!num) continue;
      if (!(fullColor || (entry && entry.bits[i]))) continue;
      var px = ox + (i % p.w) * cellPx, py = oy + ((i / p.w) | 0) * cellPx;
      var w = Math.ceil(cellPx), h = Math.ceil(cellPx);
      ctx.fillStyle = p.colors[num - 1].hex;
      // 스케치 위에 놓은 칸을 실 색으로 살짝 비춰 칠한다 — 칸 안의 결이 남아 완성작이 실물처럼 보인다
      ctx.globalAlpha = (base && !fullColor) ? THUMB_WASH : 1;
      ctx.fillRect(px, py, w, h);
      ctx.globalAlpha = 1;
      // 실이 놓인 결
      ctx.strokeStyle = 'rgba(255,255,255,.20)';
      ctx.lineWidth = step * 1.1;
      ctx.beginPath();
      ctx.moveTo(px + step, py + step);
      ctx.lineTo(px + cellPx - step, py + cellPx - step);
      ctx.stroke();
    }
  }

  /* ------------------------------------------------------------ 도안 열기 */
  function openPattern(p) {
    if (!isDayUnlocked(p)) {                 // 아직 날짜가 안 된 일일 도안은 열리지 않는다
      galleryNote('🔒 12월 ' + p.day + '일에 열리는 도안이에요');
      return;
    }
    if (!p.grid) {                           // 격자는 필요할 때 받아 온다
      galleryNote('도안을 준비하고 있어요…');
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
    clearThreads();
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
      stitchedCount: 0,
      sel: 1,
      completed: false,
      handMode: false,
      winShown: false,
      doneColors: {}
    };
    G.total = counts.reduce(function (a, b) { return a + b; }, 0);

    if (entry) {
      G.stitched.set(entry.bits);
      for (var j = 0; j < entry.bits.length; j++) {
        if (entry.bits[j] && grid[j]) { G.stitchedCount++; G.left[grid[j]]--; }
      }
    }

    el.gallery.classList.add('hidden');
    if (el.tabBar) el.tabBar.classList.add('hidden');
    el.game.classList.remove('hidden');
    el.winOverlay.classList.add('hidden');
    el.confirm.classList.add('hidden');

    // 첫 실: 아직 남은 가장 작은 번호 (없으면 1)
    G.sel = pickStartColor();

    buildTray();
    sizeBoard();
    buildLayers();
    resetView();
    updateProgressUI();
    updateHintBadge();

    G.completed = (G.stitchedCount >= G.total);
    if (G.completed) {
      G.winShown = true;
      drawFabricLayer();
      view.zoom = fitZoom();
      clampView();
      composite();
      el.winName.textContent = p.emoji + ' ' + p.name;
      el.winStats.textContent = p.total + '개의 한 땀을 모두 놓았어요';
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
    var fit = fitZoom();
    var z = Math.min(Math.max(fit, MIN_CELL_PX / CELL), MAX_ZOOM);
    // 처음엔 도안 전체(그림 모양)를 보여 주고, 잠시 뒤 첫 실로 시선을 옮긴다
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
      }, 560);
    }
  }

  function firstUnstitchedOf(n) {
    for (var i = 0; i < G.grid.length; i++) {
      if (G.grid[i] === n && !G.stitched[i]) return i;
    }
    return -1;
  }

  /* ------------------------------------------------------------ 실타래
     부드럽고 둥근 나무 보빈. 위아래 나무 원판 사이에 실이 감겨 있고,
     실뭉치는 왼쪽 하이라이트 → 오른쪽 그늘의 원통 명함과 가닥 이음매로 입체감을 준다. */
  var SPOOL_MOUTH_Y = 6.6 / 56;      // 실이 빠져나오는 구멍의 세로 위치 (viewBox 비율)
  var SP_T = 11.4, SP_B = 40.0;      // 실뭉치 위·아래
  var SP_BANDS = 7;                  // 감긴 실 가닥 수
  var SP_HB = (SP_B - SP_T) / SP_BANDS;
  var SP_HW = 10.55;                 // 기본 반폭
  var SP_DIP = 1.2;                  // 위·아래 모서리가 앞으로 살짝 내려앉는 정도

  function spHalfW(y) {
    var u = (y - SP_T) / (SP_B - SP_T);
    return SP_HW - 0.55 + 0.55 * Math.sin(Math.PI * u);
  }
  function spScallop(y) {
    var k = (y - SP_T) / SP_HB, f = k - Math.floor(k);
    return -0.16 * Math.pow(Math.cos(Math.PI * f), 4) + 0.07 * Math.pow(Math.sin(Math.PI * f), 2);
  }
  // 점 목록 → 매끄러운 베지어 (Catmull-Rom)
  function spSmooth(pts, closed) {
    var n = pts.length, d, i, p0, p1, p2, p3;
    var f = function (v) { return Math.round(v * 100) / 100; };
    d = 'M' + f(pts[0][0]) + ' ' + f(pts[0][1]);
    var last = closed ? n : n - 1;
    for (i = 0; i < last; i++) {
      p0 = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
      p1 = pts[i % n];
      p2 = pts[(i + 1) % n];
      p3 = pts[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];
      d += 'C' + f(p1[0] + (p2[0] - p0[0]) / 6) + ' ' + f(p1[1] + (p2[1] - p0[1]) / 6) +
        ' ' + f(p2[0] - (p3[0] - p1[0]) / 6) + ' ' + f(p2[1] - (p3[1] - p1[1]) / 6) +
        ' ' + f(p2[0]) + ' ' + f(p2[1]);
    }
    return d + (closed ? 'Z' : '');
  }
  function spSeamPts(i) {
    var y = SP_T + i * SP_HB, out = [], s, u;
    for (s = 0; s <= 8; s++) {
      u = s / 8;
      out.push([20 + (u * 2 - 1) * (spHalfW(y) + spScallop(y)), y + 0.95 * Math.sin(Math.PI * u)]);
    }
    return out;
  }
  var SPOOL_BODY = (function () {
    var pts = [], i, s, u, y;
    for (s = 0; s <= 6; s++) {
      u = s / 6;
      pts.push([20 + (u * 2 - 1) * (spHalfW(SP_T) + spScallop(SP_T)), SP_T + SP_DIP * Math.sin(Math.PI * u)]);
    }
    for (i = 1; i <= SP_BANDS * 2; i++) {
      y = SP_T + i * SP_HB / 2;
      pts.push([20 + spHalfW(y) + spScallop(y), y]);
    }
    for (s = 6; s >= 0; s--) {
      u = s / 6;
      pts.push([20 + (u * 2 - 1) * (spHalfW(SP_B) + spScallop(SP_B)), SP_B + SP_DIP * Math.sin(Math.PI * u)]);
    }
    for (i = SP_BANDS * 2 - 1; i >= 1; i--) {
      y = SP_T + i * SP_HB / 2;
      pts.push([20 - spHalfW(y) - spScallop(y), y]);
    }
    return spSmooth(pts, true);
  })();

  function spoolSvg(hex, n) {
    var u = 'sp' + (n || 1) + '-';
    var lum = luminance(hex);
    var light = lum > 0.86;
    // 실 색을 흰색 쪽으로 24% 섞어 한 톤 연하게 — 보빈이 무겁게 보이지 않게
    var base = softHex(hex, light ? 0.06 : 0.24);
    // 부드러운 색감 — 그늘을 얕게 두어 실타래가 은은하고 따뜻하게 보이게 한다
    var d = light ? 0.34 : (lum > 0.68 ? 0.20 : 0.15);
    var sh = function (t) { return light ? mix(base, '#9c8466', t) : shade(base, -t); };
    var hi = function (t) { return mix(base, light ? '#fffdf6' : '#ffffff', t); };

    var threadGrad =
      '<stop offset="0" stop-color="' + sh(d * 1.15) + '"/>' +
      '<stop offset=".06" stop-color="' + sh(d * 0.46) + '"/>' +
      '<stop offset=".14" stop-color="' + hi(0.24) + '"/>' +
      '<stop offset=".28" stop-color="' + hi(0.38) + '"/>' +
      '<stop offset=".46" stop-color="' + hi(0.12) + '"/>' +
      '<stop offset=".64" stop-color="' + base + '"/>' +
      '<stop offset=".80" stop-color="' + sh(d * 0.62) + '"/>' +
      '<stop offset=".92" stop-color="' + sh(d * 1.0) + '"/>' +
      '<stop offset=".965" stop-color="' + sh(d * 0.42) + '"/>' +
      '<stop offset="1" stop-color="' + sh(d * 0.95) + '"/>';

    var seams = '', i;
    for (i = 1; i < SP_BANDS; i++) {
      var gp = spSmooth(spSeamPts(i), false);
      seams += '<path d="' + gp + '" fill="none" stroke="' + sh(d * 1.05) +
        '" stroke-opacity=".16" stroke-width="1.35" stroke-linecap="round" filter="url(#' + u + 'soft)"/>';
      seams += '<path d="' + gp + '" fill="none" stroke="url(#' + u + 'shine)"' +
        ' stroke-width="1.05" stroke-linecap="round" transform="translate(0 -1.5)" filter="url(#' + u + 'soft)"/>';
    }

    return '<svg class="spool-art" viewBox="0 0 40 56" aria-hidden="true">' +
      '<defs>' +
        '<linearGradient id="' + u + 'thread" x1="9.1" y1="0" x2="30.9" y2="0" gradientUnits="userSpaceOnUse">' +
          threadGrad + '</linearGradient>' +
        '<linearGradient id="' + u + 'shine" x1="9.1" y1="0" x2="30.9" y2="0" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#fff" stop-opacity="0"/>' +
          '<stop offset=".15" stop-color="#fff" stop-opacity=".4"/>' +
          '<stop offset=".38" stop-color="#fff" stop-opacity=".18"/>' +
          '<stop offset=".62" stop-color="#fff" stop-opacity="0"/>' +
        '</linearGradient>' +
        '<linearGradient id="' + u + 'wood" x1="9.5" y1="3" x2="30.5" y2="12" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#fdf3e2"/>' +
          '<stop offset=".3" stop-color="#fae9cf"/>' +
          '<stop offset=".68" stop-color="#f3dcbe"/>' +
          '<stop offset="1" stop-color="#e9cda9"/>' +
        '</linearGradient>' +
        '<radialGradient id="' + u + 'sheen" cx="16" cy="5.2" r="11" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#fffdf4" stop-opacity=".45"/>' +
          '<stop offset=".5" stop-color="#fffdf4" stop-opacity=".1"/>' +
          '<stop offset="1" stop-color="#fffdf4" stop-opacity="0"/>' +
        '</radialGradient>' +
        '<linearGradient id="' + u + 'woodside" x1="0" y1="7.6" x2="0" y2="12.8" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#f7e6cd"/>' +
          '<stop offset=".45" stop-color="#efd9b9"/>' +
          '<stop offset="1" stop-color="#e2c5a2"/>' +
        '</linearGradient>' +
        '<linearGradient id="' + u + 'hole" x1="0" y1="5" x2="0" y2="8.4" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#c8a57e"/>' +
          '<stop offset=".5" stop-color="#dcbe99"/>' +
          '<stop offset="1" stop-color="#efd7b4"/>' +
        '</linearGradient>' +
        '<radialGradient id="' + u + 'cast" cx="20" cy="49" r="13" gradientUnits="userSpaceOnUse">' +
          '<stop offset="0" stop-color="#7c5c3d" stop-opacity=".12"/>' +
          '<stop offset=".5" stop-color="#7c5c3d" stop-opacity=".05"/>' +
          '<stop offset="1" stop-color="#7c5c3d" stop-opacity="0"/>' +
        '</radialGradient>' +
        '<filter id="' + u + 'soft" filterUnits="userSpaceOnUse" x="0" y="0" width="40" height="56">' +
          '<feGaussianBlur stdDeviation=".34"/>' +
        '</filter>' +
        '<filter id="' + u + 'soft2" filterUnits="userSpaceOnUse" x="0" y="0" width="40" height="56">' +
          '<feGaussianBlur stdDeviation=".8"/>' +
        '</filter>' +
        '<clipPath id="' + u + 'clip"><path d="' + SPOOL_BODY + '"/></clipPath>' +
      '</defs>' +

      '<ellipse cx="20" cy="49" rx="13" ry="3.1" fill="url(#' + u + 'cast)"/>' +

      // 아래 나무 원판
      '<ellipse cx="20" cy="44.7" rx="12.9" ry="5" fill="url(#' + u + 'woodside)"/>' +
      '<ellipse cx="20" cy="43" rx="12.9" ry="5" fill="url(#' + u + 'wood)"/>' +
      '<ellipse cx="20" cy="43" rx="12.9" ry="5" fill="url(#' + u + 'sheen)"/>' +
      '<ellipse cx="20" cy="43" rx="12.65" ry="4.85" fill="none" stroke="#cba87d" stroke-opacity=".28" stroke-width=".45"/>' +

      // 감긴 실뭉치
      '<path d="' + SPOOL_BODY + '" fill="url(#' + u + 'thread)"/>' +
      '<g clip-path="url(#' + u + 'clip)">' +
        seams +
        '<ellipse cx="15.6" cy="25.7" rx="2.4" ry="13.5" fill="#fff" opacity="' + (light ? '.18' : '.10') +
          '" filter="url(#' + u + 'soft2)"/>' +
        '<ellipse cx="20" cy="10.6" rx="10.6" ry="2.2" fill="#4a3623" opacity=".08" filter="url(#' + u + 'soft2)"/>' +
        '<ellipse cx="20" cy="41" rx="10.6" ry="2.4" fill="#4a3623" opacity=".07" filter="url(#' + u + 'soft2)"/>' +
      '</g>' +
      '<path d="' + SPOOL_BODY + '" fill="none" stroke="' + sh(d * 0.75) + '" stroke-opacity=".18" stroke-width=".45"/>' +

      // 위 나무 원판
      '<ellipse cx="20" cy="9.3" rx="12.9" ry="5" fill="url(#' + u + 'woodside)"/>' +
      '<ellipse cx="20" cy="7.4" rx="12.9" ry="5" fill="url(#' + u + 'wood)"/>' +
      '<ellipse cx="20" cy="7.4" rx="12.9" ry="5" fill="url(#' + u + 'sheen)"/>' +
      '<ellipse cx="20" cy="7.4" rx="12.65" ry="4.85" fill="none" stroke="#cba87d" stroke-opacity=".28" stroke-width=".45"/>' +
      '<path d="M11.2 8.6C15.2 10.8 24.8 10.8 28.8 8.6" fill="none" stroke="#d3b287" stroke-opacity=".18" stroke-width=".6"/>' +
      '<ellipse cx="20" cy="6.6" rx="4.2" ry="1.55" fill="url(#' + u + 'hole)"/>' +
      '<ellipse cx="20" cy="6.45" rx="4.2" ry="1.45" fill="none" stroke="#bfa07c" stroke-opacity=".3" stroke-width=".45"/>' +
      '<path d="M16.2 7.1C17.2 8 22.8 8 23.8 7.1" fill="none" stroke="#ffe9c6" stroke-opacity=".36" stroke-width=".5"/>' +
      '</svg>';
  }
  function ringSvg() {
    var C = (2 * Math.PI * 14.5).toFixed(1);
    return '<svg class="ring" viewBox="0 0 36 32" aria-hidden="true">' +
      '<circle cx="18" cy="16" r="14.5" fill="none" stroke="rgba(120,95,70,.18)" stroke-width="2.6"/>' +
      '<circle class="ring-fill" cx="18" cy="16" r="14.5" fill="none" stroke="#c2453f" stroke-width="2.6"' +
      ' stroke-linecap="round" stroke-dasharray="' + C + '" stroke-dashoffset="' + C + '"' +
      ' transform="rotate(-90 18 16)"/></svg>';
  }

  function buildTray() {
    el.tray.innerHTML = '';
    G.palette.forEach(function (c) {
      var b = document.createElement('button');
      b.className = 'spool';
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.setAttribute('data-n', String(c.n));
      b.setAttribute('aria-label', c.n + '번 ' + c.name + ' 실');
      b.innerHTML = spoolSvg(c.hex, c.n) +
        '<div class="spool-num"><span>' + c.n + '</span>' + ringSvg() + '</div>';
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
        // style 로 넣어야 CSS 트랜지션이 부드럽게 따라간다
        ring.style.strokeDashoffset = String(C * (1 - p));
      }
      b.querySelector('.ring').style.display = active ? '' : 'none';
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
    var node = el.tray.querySelector('.spool[data-n="' + G.sel + '"]');
    if (node && node.scrollIntoView) {
      node.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }

  function selectColor(n, byUser) {
    if (!G || n === G.sel) {
      if (byUser && G && G.left[n] <= 0) toast(n + '번 실은 이미 다 채웠어요');
      return;
    }
    if (byUser && G.left[n] <= 0) {
      toast(n + '번 실은 이미 다 채웠어요');
      return;
    }
    G.sel = n;
    updateTrayStates();
    drawFabricLayer();
    composite();
    if (byUser) playPop();
    scrollTrayToActive();
  }

  /* ------------------------------------------------------------ 진행 */
  function updateProgressUI() {
    var pct = G.total ? Math.floor(G.stitchedCount / G.total * 100) : 0;
    if (G.stitchedCount > 0 && pct < 1) pct = 1;
    if (G.stitchedCount < G.total && pct >= 100) pct = 99;
    el.progressFill.style.width = pct + '%';
    el.progressPct.textContent = pct + '%';
    el.progressCount.textContent = G.stitchedCount + ' / ' + G.total;
    updateTrayStates();
  }

  /* ------------------------------------------------------------ 놓기 */
  var lastShotAt = 0;

  /* 방금 놓은 한 땀은 천 레이어에 바로 굽지 않고,
     170ms 동안 살짝 크게 떠 있다가 제자리에 사그라들며 박힌다. */
  var CELL_ANIM_MS = 170;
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
          drawStitchCell(cellAnims[i].idx);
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
      if (G && G.grid[cellAnims[i].idx]) drawStitchCell(cellAnims[i].idx);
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
      var sc = 1 + 0.30 * (1 - e);          // 크게 떠 있다가 제자리로
      var alpha = p < 0.45 ? 0.15 + 0.85 * (p / 0.45) : 1;
      var x = (a.idx % G.w) * CELL, y = ((a.idx / G.w) | 0) * CELL;
      g.save();
      g.globalAlpha = alpha;
      g.translate(x + CELL / 2, y + CELL / 2);
      g.scale(sc, sc);
      paintStitch(g, -CELL / 2, -CELL / 2, G.palette[c - 1].hex);
      g.restore();
    }
  }

  // 한 칸의 상태만 반영한다. 화면 갱신·소리·저장은 부르는 쪽에서 묶어서 처리.
  function commitCell(idx, color) {
    if (!G || G.completed) return 0;
    if (G.stitched[idx]) return 0;
    var c = G.grid[idx];
    if (!c || c !== color) return 0;

    G.stitched[idx] = 1;
    G.stitchedCount++;
    G.left[c]--;
    queueCellAnim(idx);
    if (FILL_AUDIT) auditFill(idx, c);
    return c;
  }

  /* 자동 점검(?debug) — 칸이 놓이는 바로 그 순간, 같은 색 실끝이 그 칸 위에 있는지 잰다.
     '실이 가지 않은 칸이 채워지는' 오류를 눈이 아니라 숫자로 확인하려고 둔다. */
  var FILL_AUDIT = /[?&]debug\b/.test(location.search);
  var fillAudit = [];
  function auditFill(idx, color) {
    if (fillAudit.length >= 3000) return;
    var pos = cellScreenPos(idx), hex = G.palette[color - 1].hex, best = -1, near = null;
    for (var i = 0; i < fx.pulls.length; i++) {
      var p = fx.pulls[i];
      if (p.hex !== hex) continue;
      var d = Math.hypot(p.tipX - pos.x, p.tipY - pos.y);
      if (best < 0 || d < best) { best = d; near = p; }
    }
    fillAudit.push({
      idx: idx, d: best < 0 ? -1 : Math.round(best * 10) / 10,
      phase: near ? near.phase : 'none', t: Math.round(now())
    });
  }

  /* 실을 그 칸으로 먼저 날려 보내고, 실끝이 닿는 순간에야 그 칸의 한 땀이 놓인다.
     누르자마자 칸이 채워져 있으면 실타래가 오는 장면을 볼 수 없다. */
  var stitchQueueAt = 0;

  function landStitch(idx, color, isFirst) {
    if (!G || G.completed) return;
    var c = commitCell(idx, color);
    if (!c) return;

    playStitch();
    if (navigator.vibrate) { try { navigator.vibrate(isFirst ? 8 : 4); } catch (e) { } }
    updateProgressUI();
    saveProgress(false);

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

    var p = pullThread(idx, c);
    var wait = 45;
    if (p) {
      wait = p.phase === 'fly'
        ? Math.max(10, p.flyT0 + p.flyDur - now())
        : Math.max(20, p.travelMs || 45);
    }
    // 실이 지나간 순서대로 놓이게 하되, 손가락보다 너무 뒤지지 않게 상한을 둔다
    var t = now();
    var at = clamp(Math.max(wait, stitchQueueAt - t), 0, 90);
    stitchQueueAt = t + at + 1;

    var token = fillWaveToken;
    fillTimers.push(setTimeout(function () {
      if (token !== fillWaveToken || !G || G.completed) return;
      landStitch(idx, c, isFirst);
    }, at));
  }

  /* ------------------------------------------------ 이어진 같은 번호 채우기
     숫자를 누르면 그 칸에서 8방향으로 이어진, 같은 번호의 빈 칸을 모두 찾아
     물결처럼 차례로 놓는다. (대각선 라인·외곽선도 끊기지 않게) */
  var fillTimers = [];
  var fillWaveToken = 0;
  var waveSeq = 0;          // 물결마다 부여하는 소유 번호 (동시에 여러 곳을 눌러도 실이 섞이지 않게)

  function cancelFillWave() {
    fillWaveToken++;
    for (var i = 0; i < fillTimers.length; i++) clearTimeout(fillTimers[i]);
    fillTimers.length = 0;
    stitchQueueAt = 0;
    // 도중에 멈춰도 날아가던 실은 한 땀 속으로 사라진다
    for (var j = 0; j < fx.pulls.length; j++) {
      fx.pulls[j].owner = 0;
      fx.pulls[j].land = null;
      fx.pulls[j].busy = false;
      if (fx.pulls[j].phase === 'draw' || fx.pulls[j].phase === 'fly') absorbThread(fx.pulls[j], 0);
    }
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

  /* 덩어리 채우기 계획 — 누른 칸(startIdx)에서 시작하는 걸음과, 덩어리 크기에 맞춘 1~3가닥의 구역.

     · 걸음(nearWalk): 지금 선 칸에서 가장 가까운(바로 옆 먼저) 아직 안 간 칸으로 옮겨 간다.
       줄을 가로질러 튀지 않고 손가락 밑에서부터 물결이 번지듯 퍼진다.
     · 구역: 누른 칸에서 8방향 BFS 를 돌려 '첫 걸음'이 같은 칸끼리 가지로 묶는다.
       가지가 가닥 수보다 많으면 작은 가지를 가장 가까운 가지에 붙이고, 가지가 큰 순서로
       가닥 몫을 나눠(물 채우기) 그 몫만큼 깊이 순서로 자른다. 그래도 한 구역이 덩어리의
       절반을 넘으면(한 줄기가 대부분) 깊이 띠(누른 칸에서 퍼지는 고리)로 나눈다.
     · 첫 가닥은 누른 칸에서, 나머지 가닥은 자기 구역에서 누른 칸에 가장 가까운 칸에서 시작해
       모두 누른 칸에서 부챗살처럼 퍼진다.
     · 칸 i 는 실끝이 i 에 닿은 그 순간에만 놓이므로, 순서가 곧 '1 → 2 → 3 → …' 이다. */
  function nearWalk(seed, pool, w) {
    var out = [seed], used = Object.create(null), n = pool.length, left = 0, i;
    used[seed] = 1;
    for (i = 0; i < n; i++) if (!used[pool[i]]) left++;
    var cur = seed;
    while (left > 0) {
      var cx = cur % w, cy = (cur / w) | 0, best = -1, bestD = Infinity, idx, dx, dy, d;
      for (i = 0; i < n; i++) {
        idx = pool[i];
        if (used[idx]) continue;
        dx = Math.abs((idx % w) - cx); dy = Math.abs(((idx / w) | 0) - cy);
        d = (dx > dy ? dx : dy) * 8 + dx + dy;      // 바로 옆(모서리 1)부터, 그다음 가까운 순
        if (d < bestD) { bestD = d; best = idx; }
      }
      if (best < 0) break;
      used[best] = 1; out.push(best); cur = best; left--;
    }
    return out;
  }

  /* 덩어리 크기별 가닥 수: 1~29칸 1가닥 · 30~79칸 2가닥 · 80칸~ 3가닥 */
  function strandsForCount(n) { return n >= 80 ? 3 : (n >= 30 ? 2 : 1); }

  function planClusterWaves(cells, w, startIdx) {
    var n = cells.length, i;
    if (n <= 1) return [[startIdx]];
    var k = strandsForCount(n), h = G.h;

    // ① 누른 칸에서 BFS — 깊이와 '첫 걸음(가지)'을 기록한다
    var member = Object.create(null);
    for (i = 0; i < n; i++) member[cells[i]] = 1;
    var depth = Object.create(null), branch = Object.create(null), seen = Object.create(null);
    var order = [startIdx], groups = Object.create(null), gkeys = [], qh;
    seen[startIdx] = 1; depth[startIdx] = 0;
    for (qh = 0; qh < order.length; qh++) {
      var idx = order[qh], x = idx % w, y = (idx / w) | 0;
      for (var dy = -1; dy <= 1; dy++) {
        var ny = y + dy;
        if (ny < 0 || ny >= h) continue;
        for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          var nx = x + dx;
          if (nx < 0 || nx >= w) continue;
          var ni = ny * w + nx;
          if (seen[ni] || !member[ni]) continue;
          seen[ni] = 1;
          depth[ni] = depth[idx] + 1;
          var b = depth[idx] === 0 ? ni : branch[idx];
          branch[ni] = b;
          if (!groups[b]) { groups[b] = []; gkeys.push(b); }
          groups[b].push(ni);
          order.push(ni);
        }
      }
    }

    var list = [];
    for (i = 0; i < gkeys.length; i++) list.push({ b: gkeys[i], cells: groups[gkeys[i]] });

    var target = Math.max(1, n / k);

    // ② 가지를 가닥 수에 맞춰 나뉜다 — 너무 작은 가지는 가까운 가지에 붙이고,
    //    큰 가지는 깊이 순서(누른 칸에서 가까운 순)로 잘라 가닥마다 비슷한 양을 맡긴다
    while (list.length > k) {
      list.sort(function (a, b2) { return a.cells.length - b2.cells.length; });
      var small = list.shift();
      var sx = small.cells[0] % w, sy = (small.cells[0] / w) | 0, tgtI = 0, tgtD = Infinity;
      for (i = 0; i < list.length; i++) {
        var ex = list[i].cells[0] % w, ey = (list[i].cells[0] / w) | 0;
        var d2 = Math.abs(ex - sx) + Math.abs(ey - sy);
        if (d2 < tgtD) { tgtD = d2; tgtI = i; }
      }
      list[tgtI].cells = list[tgtI].cells.concat(small.cells);
    }

    var wedge = splitWedges(list, k);
    var wedgeMax = 0;
    for (i = 0; i < wedge.length; i++) if (wedge[i].length > wedgeMax) wedgeMax = wedge[i].length;

    /* 가지(부챗살)가 고르지 않으면(한 줄기가 덩어리의 대부분) 깊이 띠로 나뉜다 —
       누른 칸에서 바깥으로 퍼지는 고리 모양이라 어느 가닥도 길게 내려오지 않는다. */
    var mode = 'sector', work;
    if (wedgeMax > target * 1.45) {
      mode = 'band';
      work = [];
      var prev = 0;
      for (i = 0; i < k; i++) {
        var end = Math.round(n * (i + 1) / k);
        if (end <= prev) continue;
        work.push(order.slice(prev, end));
        prev = end;
      }
    } else {
      work = wedge;
      work.sort(function (a, b2) { return b2.length - a.length; });
    }

    // 첫 가닥은 항상 누른 칸이 든 구역(누른 칸에 가장 가까운 칸을 가진 구역)이 맡는다
    var nearG = 0, nearD = Infinity, md, gi2, gj;
    for (gi2 = 0; gi2 < work.length; gi2++) {
      md = Infinity;
      for (gj = 0; gj < work[gi2].length; gj++) if (depth[work[gi2][gj]] < md) md = depth[work[gi2][gj]];
      if (md < nearD) { nearD = md; nearG = gi2; }
    }
    if (nearG > 0) { var swap = work[0]; work[0] = work[nearG]; work[nearG] = swap; }

    // ③ 첫 가닥은 누른 칸에서 시작, 나머지는 자기 구역에서 누른 칸에 가장 가까운 칸에서 시작
    var queues = [];
    for (i = 0; i < work.length; i++) {
      var gc = work[i], entry = gc[0], j;
      for (j = 1; j < gc.length; j++) if (depth[gc[j]] < depth[entry]) entry = gc[j];
      var pool = gc.slice();
      if (i === 0) pool.push(startIdx);
      queues.push(nearWalk(i === 0 ? startIdx : entry, pool, w));
    }
    queues.mode = mode;
    return queues;
  }

  /* 가지마다 가닥을 몇 개 줄지 물 채우기로 정하고(합 = k), 그 몫만큼 깊이 순서로 자른다.
     누른 칸이 있는 가지는 첫 가닥이 맡는다. */
  function splitWedges(list, k) {
    var shares = [], sum = 0, i, j;
    for (i = 0; i < list.length; i++) { shares.push(1); sum++; }
    while (sum < k) {
      var bi = 0, bv = -1;
      for (i = 0; i < list.length; i++) {
        var v = list[i].cells.length / shares[i];
        if (v > bv) { bv = v; bi = i; }
      }
      shares[bi]++; sum++;
    }
    var out = [];
    for (i = 0; i < list.length; i++) {
      var cells = list[i].cells, cnt = shares[i], len = cells.length, prev = 0;
      if (cnt <= 1) { out.push(cells); continue; }
      cnt = Math.min(cnt, len);
      for (j = 0; j < cnt; j++) {
        var end = Math.round(len * (j + 1) / cnt);
        if (end <= prev) continue;
        out.push(cells.slice(prev, end));
        prev = end;
      }
    }
    return out;
  }

  /* 누른 칸에서 이어진 같은 번호 칸을, 실끝이 지나간 자리에서만 한 칸씩 놓는다.
     · 첫 칸은 언제나 손가락으로 누른 그 칸(startIdx)이다 — 위 줄로 건너뛰지 않는다
     · 1~29칸은 1가닥, 30~79칸은 2가닥, 80칸~은 3가닥이 누른 칸에서 부챗살처럼 퍼진다
     · 칸은 실끝이 그 칸에 닿은 그 프레임에만 놓인다 — 실이 없는 칸은 절대 채워지지 않는다
     · 칸이 놓이는 순간 그 칸에 흰 X 반짝임이 번지고 0.3초에 걸쳐 잦아든다 ('짜라랑')
     · 마지막 칸에 닿은 가닥은 그 칸 속으로 스러진다 (뒤로 당기지 않는다) */
  function fillWave(startIdx) {
    if (!G || G.completed) return 0;
    var color = G.grid[startIdx];
    if (!color || color !== G.sel || G.stitched[startIdx]) return 0;

    var found = connectedCells(startIdx, color);
    if (!found.cells.length) return 0;

    var w = G.w;
    var queues = planClusterWaves(found.cells, w, startIdx);
    var nCells = found.cells.length;
    var tapT = now();
    /* 꼬리 — 한두 칸은 톡(12 + 45ms), 3칸부터는 짧게(16 + 84ms). 칸이 다 놓인 뒤 비는 시간을 두지 않는다. */
    var small = nCells <= 2;
    var holdMs = small ? THREAD_HOLD_SMALL : THREAD_HOLD_WAVE;
    var absorbMs = small ? THREAD_ABSORB_SMALL : THREAD_ABSORB_WAVE;
    var token = fillWaveToken;
    var waveId = ++waveSeq;
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { } }

    /* 가닥은 덩어리 크기만큼(1~3) — 모두 누른 칸(과 그 옆 칸)으로 날아가 그 칸에서 구역별로 퍼진다.
       어느 가닥이든 자기 큐의 첫 칸은 누른 칸이거나 누른 칸 바로 옆이므로, 실이 없는 칸은 채워지지 않는다. */
    var targets = [], qi0;
    for (qi0 = 0; qi0 < queues.length; qi0++) targets.push(cellScreenPos(queues[qi0][0]));
    var strands = pullThreads(color, queues.length, targets, waveId);
    if (!strands.length) {
      // 한 색에 가닥이 너무 많이 나와 있으면 하나는 그 상한을 넘겨서라도 뽑는다
      // (실이 없는 칸이 채워지는 일은 없어야 한다)
      var a0 = spoolAnchor(color), t0 = now();
      var th0 = newThread(a0.x, a0.y, targets[0], G.palette[color - 1].hex, t0);
      th0.colorIdx = color;
      th0.owner = waveId;
      fx.pulls.push(th0);
      flySpool(color);
      startFx();
      strands = [th0];
    }
    // 가닥을 다 못 뽑았으면(같은 색 가닥 상한) 남은 구역을 마지막 가닥이 이어서 걷는다
    if (strands.length < queues.length) {
      var keepN = Math.max(1, strands.length), merged = queues.slice(0, keepN);
      for (qi0 = keepN; qi0 < queues.length; qi0++) merged[keepN - 1] = merged[keepN - 1].concat(queues[qi0]);
      queues = merged;
    }

    // 가닥이 자기 첫 칸에 닿는 시각 — 새로 뽑은 가닥은 날아가는 시간, 이어 쓰는 가닥은 미끄러지는 시간
    function arriveAt(p) {
      if (p.phase === 'fly') return (p.flyT0 || tapT) + (p.flyDur || 0);
      if (p.phase === 'draw') return (p.segT0 || tapT) + (p.segMs || 0);
      return tapT;
    }

    // 한두 칸은 실타래가 멀어도 48ms 안에 첫 칸에 닿아야 '톡' 소리가 난다
    if (small) {
      for (var sf = 0; sf < strands.length; sf++) {
        var ps = strands[sf];
        if (ps && ps.phase === 'fly') {
          ps.flyT0 = tapT;
          ps.flyDur = Math.min(ps.flyDur || THREAD_FLY_SMALL, THREAD_FLY_SMALL);
        }
      }
    }

    var sts = [], flyMs = 0, maxLen = 0, i;
    for (i = 0; i < strands.length; i++) {
      var p0 = strands[i], q0 = queues[i];
      if (!p0 || !q0 || !q0.length) continue;
      var st = { p: p0, q: q0, qi: 0, i: i, wf: 0, t0: arriveAt(p0), done: false, n: 0 };
      p0.busy = true;
      p0.land = null;
      sts.push(st);
      if (q0.length > maxLen) maxLen = q0.length;
    }
    if (!sts.length) return 0;

    /* 누른 칸이 가장 먼저 놓이게 — 첫 가닥 도착보다 한 프레임 뒤에 나머지 가닥이 닿는다.
       (첫 가닥의 실끝이 누른 칸을 놓고, 그 칸에서 부챗살이 갈라지는 장면) */
    var t0First = sts[0].t0;
    for (i = 1; i < sts.length; i++) {
      var want = Math.max(sts[i].t0, t0First + 16);
      if (want > sts[i].t0 && sts[i].p && sts[i].p.phase === 'fly') {
        sts[i].p.flyDur = Math.max(1, want - (sts[i].p.flyT0 || tapT));
      }
      sts[i].t0 = want;
    }
    for (i = 0; i < sts.length; i++) if (sts[i].t0 - tapT > flyMs) flyMs = sts[i].t0 - tapT;

    // 전체 시간은 '가장 긴 가닥이 걷는 칸 수' 기준 — 여러 가닥이 나눠 걷는 만큼 짧아진다
    var totalMs = fillSweepMs(maxLen);

    /* 시간 배분 — 탭한 순간부터 '실이 마지막 칸 속으로 다 사라질 때까지'가 fillSweepMs(칸수).
       한 칸에 50ms(초당 20칸)가 기준이고, 큰 덩어리는 이 값을 줄여 전체를 3.9초 안에 담는다. */
    var AIR = holdMs + absorbMs;               // 마지막 칸에 닿은 뒤 실이 사라지기까지
    var steps = Math.max(0, maxLen - 1);
    var stepMs = steps > 0 ? clamp((totalMs - flyMs - AIR) / steps, THREAD_STEP_MIN, THREAD_STEP_MS) : 0;   // 하한 16ms = 한 프레임
    var lastLandAt = tapT + flyMs;
    for (i = 0; i < sts.length; i++) {
      var la = sts[i].t0 + (sts[i].q.length - 1) * stepMs;
      if (la > lastLandAt) lastLandAt = la;
    }
    var absorbStartAt = Math.max(tapT + totalMs - absorbMs, lastLandAt + holdMs + 10);
    var ownerLimitAt = absorbStartAt + absorbMs + 1000;
    for (i = 0; i < sts.length; i++) {
      sts[i].p.ownerUntil = ownerLimitAt;
      sts[i].p.remain = sts[i].q.length;
      sts[i].p.idleMs = holdMs;            // 이 물결의 홀드
      sts[i].p.absorbMs = absorbMs;        // 이 물결의 흡수
    }

    // 감기는 소리 — 물결이 번지는 길이에 맞춰 함께 예약한다 (실이 첫 칸에 닿은 뒤부터)
    // 1~2칸은 0.10초짜리 짧은 소리, 큰 덩어리도 3.9초 안.
    var durSec = clamp((totalMs - flyMs) / 1000, 0.10, 4.0);
    var ac = S.settings.sound ? ensureAudio() : null;
    if (ac) {
      playWave(ac.currentTime + 0.03 + flyMs / 1000, durSec);
    }

    var ended = false, lastUiAt = 0;

    function endWave() {
      if (ended) return;
      ended = true;
      for (var s1 = 0; s1 < sts.length; s1++) {
        var q1 = sts[s1].p;
        if (!q1) continue;
        q1.busy = false;
        q1.land = null;
        if (q1.owner === waveId) {
          q1.owner = 0;
          q1.lastTargetAt = absorbStartAt - (q1.idleMs || holdMs);   // 이 시각에 마지막 칸 속으로 들어간다
        }
      }
      updateProgressUI();
      saveProgress(false);
      if (G && G.left[color] <= 0 && !G.doneColors[color]) { G.doneColors[color] = 1; onColorComplete(color); }
    }

    function checkEnd() {
      if (ended) return;
      for (var k2 = 0; k2 < sts.length; k2++) if (!sts[k2].done) return;
      endWave();
    }

    /* 실끝이 그 칸에 닿은 순간 — 이때만 칸이 놓인다.
       놓인 그 칸에는 곷바로 흰 X 반짝임이 번진다 (실이 다음 칸으로 넘어가며 '짜라랑'). */
    function landWaveCell(L) {
      if (ended || token !== fillWaveToken || !L || !L.st) return;
      var st = L.st;
      if (st.done) return;
      /* 첫 가닥이 누른 칸을 놓기 전에는 다른 가닥의 첫 칸을 놓지 않는다 —
         프레임이 밀려 두 가닥이 같은 프레임에 닿아도 누른 칸이 언제나 먼저다. */
      if (st.qi === 0 && st.i > 0 && !G.stitched[startIdx] && st.wf < 24) {
        st.wf++;
        st.p.land = { at: now() + 8, idx: L.idx, st: st, land: landWaveCell };
        return;
      }
      if (st.p && st.p.land === L) st.p.land = null;
      if (commitCell(L.idx, color)) {
        st.n++;
        sparkleCell(L.idx);
      }
      st.qi++;
      st.p.remain = st.q.length - st.qi;
      var t = now();
      if (t - lastUiAt > 70 || st.qi >= st.q.length) {
        lastUiAt = t;
        updateProgressUI();
        saveProgress(false);
      }
      if (G && G.left[color] <= 0) {          // 이 색이 다 놓였으면 남은 걸음은 접는다
        for (var s2 = 0; s2 < sts.length; s2++) {
          sts[s2].done = true;
          sts[s2].p.land = null;
        }
        endWave();
        return;
      }
      if (st.qi < st.q.length) goNext(st);
      else {
        st.done = true;
        st.p.busy = false;
        // 자기 구역을 다 놓은 가닥은 그 마지막 한 땀 속으로 스러진다 (다른 가닥은 계속 걷는다)
        st.p.owner = 0;
        st.p.lastTargetAt = now();
        checkEnd();
      }
    }

    /* 이 가닥이 맡은 다음 칸으로 실끝을 미끄러뜨리고, 도착하는 시각에 landing 을 건다 */
    function goNext(st) {
      if (ended || token !== fillWaveToken) return;
      var p = st.p;
      if (st.qi >= st.q.length) { st.done = true; p.busy = false; checkEnd(); return; }
      var arrive;
      if (st.qi === 0) {
        arrive = st.t0;                       // pullThreads 가 이미 첫 칸으로 겨눠 두었다
      } else {
        var at = st.t0 + st.qi * stepMs;
        if (at < now() + 16) at = now() + 16;
        var pos = cellScreenPos(st.q[st.qi]);
        moveThreadTip(p, pos.x, pos.y, now(), false, clamp(at - now(), 16, 600));
        arrive = (p.segT0 || now()) + (p.segMs || 0);
      }
      p.land = { at: arrive, idx: st.q[st.qi], st: st, land: landWaveCell };
      // 화면이 멈춰(rAF 정지) 있어도 칸을 놓치지 않게 안전 타이머를 함께 건다
      // (제 차례의 landing 일 때만 — 다음 걸음의 타이머가 앞 칸을 당기면 안 된다)
      var mine = p.land;
      fillTimers.push(setTimeout(function () {
        if (p.land === mine) { p.land = null; landWaveCell(mine); }
      }, Math.max(0, arrive - now()) + 60));
    }

    fx.lastWave = {
      n: nCells, strands: sts.length, len: maxLen, order: queues.mode || 'tap',
      groups: (function () { var g = []; for (var gi = 0; gi < sts.length; gi++) g.push(sts[gi].q.length); return g; })(),
      startIdx: startIdx,
      stepMs: Math.round(stepMs), fly: Math.round(flyMs),
      last: Math.round(lastLandAt - tapT), total: totalMs,
      absorb: Math.round(absorbStartAt - tapT),
      hold: holdMs, sink: absorbMs, sound: Math.round(durSec * 1000),
      first: startIdx
    };

    for (i = 0; i < sts.length; i++) goNext(sts[i]);
    return nCells;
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
      toast('🎉 ' + c + '번 실 완성!  ' + next + '번 실로 넘어가요');
      playChime();
      setTimeout(function () {
        if (!G || G.completed) return;
        if (G.left[next] <= 0) return;
        G.sel = next;
        updateTrayStates();
        drawFabricLayer();
        composite();
        scrollTrayToActive();
        // 새 실의 첫 칸이 화면 밖이면 살짝 보여 준다
        var t = firstUnstitchedOf(next);
        if (t >= 0) {
          var pos = cellScreenPos(t);
          var r = el.board.getBoundingClientRect();
          var lx = pos.x - r.left, ly = pos.y - r.top;
          if (lx < 0 || ly < 0 || lx > board.cssW || ly > board.cssH) centerOnCell(t, 30, true);
        }
      }, 420);
    } else {
      toast('🎉 ' + c + '번 실 완성!');
      playChime();
    }
  }

  /* 완성 화면의 도전장 문구 — 작품 이름과 놓은 한 땀 수를 담는다 */
  function setWinChallenge() {
    var b = document.getElementById('btnWinChallenge');
    if (!b || !G || !G.p) return;
    b.setAttribute('data-challenge-text',
      '숫자 십자수 ' + G.p.name + ' 도안, ' + G.total + '칸을 한 땀 한 땀 다 완성했어요! 너도 완성해 볼래?');
  }

  function onComplete() {
    if (G.completed) return;
    cancelIntro();
    if (viewAnim) { cancelAnimationFrame(viewAnim); viewAnim = null; }
    G.completed = true;
    G.winShown = true;
    saveProgress(true);

    // 🏆 랭킹 (ranking.js) — cross-stitch
    try {
      if (window.PlayRanking) {
        PlayRanking.result('cross-stitch', (function () { var n = 0; for (var k in S.progress) if (S.progress[k] && S.progress[k].done) n++; return n; })(), { into: document.querySelector('#winOverlay .win-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

    // 안내선과 숫자를 지워 순수한 작품만 남긴다
    drawFabricLayer();
    var z = fitZoom();
    view.zoom = z;
    clampView();
    composite();

    var colors = G.palette.map(function (c) { return c.hex; });
    colors = colors.concat(['#ffd873', '#fff6cc', '#c2453f']);

    // 남아 있는 실은 모두 마지막 한 땀 속으로 사라진다
    for (var i = 0; i < fx.pulls.length; i++) absorbThread(fx.pulls[i], 0);

    el.winName.textContent = G.p.emoji + ' ' + G.p.name;
    el.winStats.textContent = G.total + '개의 한 땀을 모두 놓았어요';
    setWinChallenge();
    setTimeout(function () {
      confettiBurst(colors, 130);
      playChime();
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
    // 현재 실에서 가장 가까운(화면 중앙 기준) 빈 칸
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
      toast(G.sel + '번 실은 다 채웠어요. 다른 실을 골라 보세요');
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
    var canStitch = !G.handMode && cell >= 0 && G.grid[cell] === G.sel && !G.stitched[cell];

    if (canStitch) {
      mode = 'stitch';
      lastCell = cell;
      fillWave(cell);
    } else {
      if (!G.handMode && cell >= 0 && G.stitched[cell]) {
        // 이미 놓은 칸을 눌렀다면 그냥 이동
      }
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

    if (mode === 'stitch') {
      var sp = stagePos(e.clientX, e.clientY);
      var cell = cellAt(sp.x, sp.y);
      if (cell >= 0 && cell !== lastCell) {
        if (lastCell >= 0) stitchLine(lastCell, cell);
        else if (G.grid[cell] === G.sel && !G.stitched[cell]) stitchCell(cell, false);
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
      // 놓은 실은 fxTick 의 유휴 시간(THREAD_IDLE)이 지나면 마지막 한 땀 속으로 스스로 사라진다
      mode = null;
      panStart = null;
      pinch = null;
      lastCell = -1;
    } else if (pointers.size === 1) {
      var p = Array.from(pointers.values())[0];
      mode = 'pan';
      panStart = { x: p.x, y: p.y, px: view.panX, py: view.panY };
      pinch = null;
    }
  }

  /* ------------------------------------------------------------ 이벤트 연결 */
  /* 하단 탭 (라이브러리 · 일일) */
  function bindTabs() {
    var lib = $('#tabLibrary'), day = $('#tabDaily');
    if (lib) lib.addEventListener('click', function () { setGalleryTab('library'); });
    if (day) day.addEventListener('click', function () { setGalleryTab('daily'); });
  }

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
      G.handMode = !G.handMode;
      ev.currentTarget.setAttribute('aria-pressed', G.handMode ? 'true' : 'false');
      ev.currentTarget.classList.toggle('on', G.handMode);
      toast(G.handMode ? '이동 모드 · 끌어서 옮겨 보세요' : '바느질 모드');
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

    $('#btnWinGallery').addEventListener('click', function () {
      el.winOverlay.classList.add('hidden');
      backToGallery();
    });
    $('#btnNext').addEventListener('click', function () {
      el.winOverlay.classList.add('hidden');
      nextPattern();
    });

    window.addEventListener('resize', function () {
      if (!G || el.game.classList.contains('hidden')) return;
      var centerX = board.cssW / 2, centerY = board.cssH / 2;
      var wx = (centerX - view.panX) / view.zoom, wy = (centerY - view.panY) / view.zoom;
      sizeBoard();
      view.panX = board.cssW / 2 - wx * view.zoom;
      view.panY = board.cssH / 2 - wy * view.zoom;
      clampView();
      composite();
    });
    window.addEventListener('orientationchange', function () {
      setTimeout(function () { window.dispatchEvent(new Event('resize')); }, 260);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) { flushProgress(); saveSettings(); mirrorNow(); }
    });
    window.addEventListener('pagehide', function () { flushProgress(); mirrorNow(); });

    // 힌트 충전 타이머
    setInterval(function () {
      if (el.game.classList.contains('hidden')) return;
      var before = S.settings.hints;
      regenerateHints();
      if (S.settings.hints !== before) updateHintBadge();
    }, 5000);

    if (window.ResizeObserver) {
      var ro = new ResizeObserver(function () {
        if (!G || el.game.classList.contains('hidden')) return;
        var centerX = board.cssW / 2, centerY = board.cssH / 2;
        var wx = centerX - view.panX, wy = centerY - view.panY;
        sizeBoard();
        view.panX = board.cssW / 2 - wx;
        view.panY = board.cssH / 2 - wy;
        clampView();
        composite();
      });
      ro.observe(el.stage);
    }
  }

  /* ------------------------------------------------------------ 화면 이동 */
  function backToGallery() {
    cancelIntro();
    cancelFillWave();
    clearThreads();
    if (G) { saveProgress(true); }
    flushProgress();
    el.game.classList.add('hidden');
    el.gallery.classList.remove('hidden');
    if (el.tabBar) el.tabBar.classList.remove('hidden');
    renderDailyHead();          // 완성/진행이 바뀌어도 탭 배지 숫자가 맞게
    renderGallery();
    G = null;
  }

  function nextPattern() {
    if (!G) return;
    // 같은 탭 안에서만 다음 도안으로 넘어간다 (둘러보던 흐름 유지)
    var pool = PATTERNS.filter(function (p) { return isDaily(p) === isDaily(G.p) && isDayUnlocked(p); });
    var cur = pool.findIndex(function (p) { return p.id === G.p.id; });
    for (var k = 1; k <= pool.length; k++) {
      var p = pool[(cur + k) % pool.length];
      var e = entryFor(p);
      var done = false;
      if (e) {
        done = true;
        for (var i = 0; i < e.bits.length; i++) if (!e.bits[i]) { done = false; break; }
      }
      if (!done) { openPattern(p); return; }
    }
    backToGallery();
  }

  function resetCurrent() {
    if (!G) return;
    cancelFillWave();
    G.stitched = new Uint8Array(G.w * G.h);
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
    updateTrayStates();
    resetView();
    toast('처음부터 다시 시작해요');
  }

  /* ------------------------------------------------------------ 시작 */
  function init() {
    cacheDom();
    loadStore();
    restoreMirror();          // 사본(IndexedDB·localStorage 백업)에서 더 최신 기록이 있으면 되살린다
    askPersist();             // 브라우저에 "이 사이트 기록은 지우지 마세요" 요청
    makePatterns();
    bindEvents();
    bindTabs();
    buildThemeBar();
    buildSizeBar();
    buildGridCount();
    renderDailyHead();
    renderGallery();
    flushProgress(true);      // 첫 화면부터 사본(IndexedDB)을 원본과 맞춰 둔다
    // 자정을 넘겨 날짜가 바뀌면 일일 도안 잠금을 다시 계산한다 (화면으로 돌아올 때)
    var lastDayKey = new Date().toDateString();
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      var k = new Date().toDateString();
      if (k === lastDayKey) return;
      lastDayKey = k;
      if (G) return;                      // 게임 중이면 목록으로 나올 때 갱신된다
      renderDailyHead();
      renderGallery();
    });
    // 첫 화면에서 오디오 준비·저장 권한 재요청(첫 제스처)
    document.addEventListener('pointerdown', function once() {
      document.removeEventListener('pointerdown', once);
      ensureAudio();
      askPersist(true);
    }, { once: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();

  // 자동 점검용 (주소에 ?debug 가 있을 때만 열린다)
  if (/[?&]debug\b/.test(location.search)) {
    window.__cs = {
      state: function () {
        return G ? {
          id: G.p.id, sel: G.sel, stitched: G.stitchedCount, total: G.total,
          left: G.left.slice(), completed: G.completed, zoom: view.zoom,
          hints: S.settings.hints, sound: S.settings.sound,
          audio: audio.ctx ? audio.ctx.state : 'none'
        } : null;
      },
      setTab: function (t) { setGalleryTab(t); },
      galleryTab: function () { return galleryTab; },
      patterns: function () { return PATTERNS.map(function (p) { return p.id; }); },
      dailyPatterns: function () { return PATTERNS.filter(function (p) { return p.tab === 'daily'; }).map(function (p) { return { id: p.id, name: p.name, day: p.day }; }); },
      open: function (id) { var p = PATTERNS.filter(function (q) { return q.id === id; })[0]; if (p) openPattern(p); },
      fillColor: function (n) {
        if (!G) return 0;
        var count = 0;
        for (var i = 0; i < G.grid.length; i++) {
          if (G.grid[i] === n && !G.stitched[i]) { G.stitched[i] = 1; G.stitchedCount++; G.left[n]--; count++; }
        }
        drawAllStitches();
        drawFabricLayer();
        composite();
        return count;
      },
      fillAll: function () {
        for (var n = 1; n <= G.palette.length; n++) { this.fillColor(n); }
        onComplete();
        return G.stitchedCount;
      },
      finish: function () { if (!G.completed) onComplete(); },
      back: function () { backToGallery(); },
      fxInfo: function () {
        return {
          pulses: fx.pulses.length, pulls: fx.pulls.length,
          running: fx.running, hasCtx: !!fx.ctx, dpr: fx.dpr,
          threads: fx.pulls.map(function (p) {
            return {
              phase: p.phase, hex: p.hex, absorb: p.absorb || 0, flyDur: p.flyDur || 0,
              owner: p.owner || 0, segMs: Math.round(p.segMs || 0),
              age: Math.round(performance.now() - p.lastTargetAt),
              ax: Math.round(p.ax), ay: Math.round(p.ay),
              tipX: Math.round(p.tipX), tipY: Math.round(p.tipY),
              tx: Math.round(p.tx), ty: Math.round(p.ty)
            };
          }),
          lastWave: fx.lastWave || null,
          sparkles: fx.sparkles.length,
          lastPulse: fx.pulses.length ? fx.pulses[0] : null
        };
      },
      hint: function () { useHint(false); },
      audit: function () { return fillAudit; },
      auditClear: function () { fillAudit.length = 0; return true; },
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
        return { x: Math.round(p.x), y: Math.round(p.y) };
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

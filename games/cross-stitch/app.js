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
  function saveProgress(force) {
    if (!G.p) return;
    var entry = {
      bits: b64enc(G.stitched),
      ts: Date.now(),
      done: G.completed ? 1 : 0,
      sig: G.p.sig || ''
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
  function flushProgress() {
    if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
    try { localStorage.setItem(LS_PROGRESS, JSON.stringify(S.progress)); } catch (e) { }
  }
  function entryFor(p) {
    var e = S.progress[p.id];
    if (!e) return null;
    // 도안이 바뀌었으면(색·크기) 예전 진행은 버린다
    if (p.sig && e.sig !== p.sig) return null;
    var bits = null;
    try { bits = b64dec(e.bits); } catch (err) { bits = null; }
    if (!bits || bits.length !== p.w * p.h) return null;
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
  }

  /* ------------------------------------------------------------ 캔버스 준비 */
  var board = { ctx: null, dpr: 1, cssW: 0, cssH: 0 };
  var layers = { fabric: null, stitch: null, fctx: null, sctx: null };
  var fabPattern = null;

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

    drawFabricLayer();
    drawAllStitches();
  }

  function drawFabricLayer() {
    var f = layers.fctx, w = G.w * CELL, h = G.h * CELL;
    f.setTransform(1, 0, 0, 1, 0, 0);
    f.clearRect(0, 0, w, h);
    f.fillStyle = f.createPattern(fabPattern, 'repeat');
    f.fillRect(0, 0, w, h);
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

    // 2) 칸 경계 — 눈에 거슬리지 않는 가는 격자
    g.beginPath();
    for (x = x0; x <= x1 + 1; x++) { g.moveTo(x * CELL, y0 * CELL); g.lineTo(x * CELL, (y1 + 1) * CELL); }
    for (y = y0; y <= y1 + 1; y++) { g.moveTo(x0 * CELL, y * CELL); g.lineTo((x1 + 1) * CELL, y * CELL); }
    g.strokeStyle = 'rgba(' + GRID_RGB + ',.13)';
    g.lineWidth = hair;
    g.stroke();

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
    if (cellPx >= 10) {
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

    // 실이 깔린 바탕 (칸 모서리엔 천이 비치는 어두운 결)
    s.fillStyle = shade(hex, -0.12);
    s.fillRect(px, py, CELL, CELL);

    // 두 갈래 실
    s.lineCap = 'round';
    s.strokeStyle = hex;
    s.lineWidth = CELL * 0.205;
    s.beginPath();
    s.moveTo(px + p, py + p);
    s.lineTo(px + CELL - p, py + CELL - p);
    s.moveTo(px + CELL - p, py + p);
    s.lineTo(px + p, py + CELL - p);
    s.stroke();

    // 윗면 광택
    s.strokeStyle = shade(hex, 0.20);
    s.lineWidth = CELL * 0.075;
    s.beginPath();
    s.moveTo(px + p * 1.5, py + p * 2.0);
    s.lineTo(px + CELL * 0.60, py + CELL - p * 1.5);
    s.moveTo(px + CELL - p * 1.5, py + p * 2.0);
    s.lineTo(px + CELL * 0.40, py + CELL - p * 1.5);
    s.stroke();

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

    // 천 그림자
    ctx.save();
    ctx.shadowColor = 'rgba(80,58,38,.22)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 4;
    ctx.fillStyle = FABRIC;
    ctx.fillRect(view.panX, view.panY, bw, bh);
    ctx.restore();

    ctx.setTransform(dpr * view.zoom, 0, 0, dpr * view.zoom, dpr * view.panX, dpr * view.panY);
    ctx.drawImage(layers.fabric, 0, 0);
    drawGuides(ctx);          // 칸 바탕·격자·숫자 (놓인 실 아래로 깔린다)
    ctx.drawImage(layers.stitch, 0, 0);
    drawCellAnims(ctx);       // 방금 놓은 한 땀 — 부드럽게 자리잡는 애니메이션

    // 가장자리 실밥
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = 'rgba(' + GRID_RGB + ',.35)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(view.panX + 0.75, view.panY + 0.75, bw - 1.5, bh - 1.5);
  }

  /* ------------------------------------------------------------ 보기 조작 */
  function fitZoom() {
    var vw = board.cssW, vh = board.cssH;
    return Math.min(vw / (G.w * CELL), vh / (G.h * CELL)) * FIT_MARGIN;
  }
  function clampView() {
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
    return y * G.w + x;
  }
  function cellScreenPos(idx) {
    var x = idx % G.w, y = (idx / G.w) | 0;
    var r = el.board.getBoundingClientRect();
    return {
      x: r.left + (x + 0.5) * CELL * view.zoom + view.panX,
      y: r.top + (y + 0.5) * CELL * view.zoom + view.panY
    };
  }

  /* ------------------------------------------------------------ 소리 */
  var audio = { ctx: null, master: null, noise: null };
  function ensureAudio() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return audio.ctx;
    }
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    audio.ctx = new AC();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = 0.55;
    audio.master.connect(audio.ctx.destination);
    // 짧은 천 소리용 노이즈 버퍼
    var len = Math.floor(audio.ctx.sampleRate * 0.08);
    var buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    audio.noise = buf;
    return audio.ctx;
  }
  function playStitch(progress) {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac) return;
    var t = ac.currentTime;
    var step = Math.min(14, Math.floor(progress * 16));
    var f0 = 560 + step * 26 + Math.random() * 40;

    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(f0 * 1.5, t);
    o.frequency.exponentialRampToValueAtTime(f0, t + 0.03);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.085, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    o.connect(g); g.connect(audio.master);
    o.start(t); o.stop(t + 0.1);

    var nsrc = ac.createBufferSource(), bp = ac.createBiquadFilter(), ng = ac.createGain();
    nsrc.buffer = audio.noise;
    bp.type = 'bandpass'; bp.frequency.value = 2400 + Math.random() * 900; bp.Q.value = 0.9;
    ng.gain.setValueAtTime(0.06, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    nsrc.connect(bp); bp.connect(ng); ng.connect(audio.master);
    nsrc.start(t); nsrc.stop(t + 0.08);
  }
  function playChime() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac) return;
    var notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach(function (f, i) {
      var t = ac.currentTime + i * 0.09;
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      o.connect(g); g.connect(audio.master);
      o.start(t); o.stop(t + 0.55);
    });
  }
  function playPop() {
    if (!S.settings.sound) return;
    var ac = ensureAudio();
    if (!ac) return;
    var t = ac.currentTime;
    var o = ac.createOscillator(), g = ac.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(880, t);
    o.frequency.exponentialRampToValueAtTime(1320, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g); g.connect(audio.master);
    o.start(t); o.stop(t + 0.18);
  }

  /* ------------------------------------------------------------ 효과 */
  var fx = { ctx: null, dpr: 1, running: false, shots: [], sparks: [], confetti: [], pulses: [] };

  function startFx() {
    if (fx.running) return;
    fx.running = true;
    requestAnimationFrame(fxTick);
  }
  function shootThread(idx, colorIdx) {
    var t = now();
    if (t - (shootThread.last || 0) < 45) return;
    shootThread.last = t;
    var target = cellScreenPos(idx);
    var srcEl = el.tray.querySelector('.spool[data-n="' + colorIdx + '"] .spool-art');
    var srect = srcEl ? srcEl.getBoundingClientRect() : { left: window.innerWidth / 2, top: window.innerHeight - 40, width: 0, height: 0 };
    fx.shots.push({
      x0: srect.left + srect.width / 2,
      y0: srect.top + 8,
      x1: target.x,
      y1: target.y,
      t0: t,
      dur: 200,
      color: G.palette[colorIdx - 1].hex
    });
    if (fx.shots.length > 8) fx.shots.shift();
    startFx();
  }
  function sparklesAt(x, y, hex, n) {
    for (var i = 0; i < (n || 6); i++) {
      var a = Math.random() * Math.PI * 2, sp = 40 + Math.random() * 110;
      fx.sparks.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 18,
        t0: now(), life: 340 + Math.random() * 220, color: hex,
        r: 1.5 + Math.random() * 2.2, rot: Math.random() * Math.PI
      });
    }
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

  function fxTick() {
    var ctx = fx.ctx;
    if (!ctx) { fx.running = false; return; }
    var dpr = fx.dpr, t = now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    var alive = 0;

    // 실 궤적
    for (var i = fx.shots.length - 1; i >= 0; i--) {
      var s = fx.shots[i];
      var p = (t - s.t0) / s.dur;
      if (p >= 1) {
        fx.shots.splice(i, 1);
        sparklesAt(s.x1, s.y1, s.color, 6);
        continue;
      }
      alive++;
      var e = easeOut(clamp(p, 0, 1));
      var mx = (s.x0 + s.x1) / 2, my = (s.y0 + s.y1) / 2 + Math.min(70, Math.abs(s.y1 - s.y0) * 0.18);
      var cx = lerp(lerp(s.x0, mx, e), lerp(mx, s.x1, e), e);
      var cy = lerp(lerp(s.y0, my, e), lerp(my, s.y1, e), e);
      ctx.beginPath();
      ctx.moveTo(s.x0, s.y0);
      for (var k = 1; k <= 12; k++) {
        var q = e * k / 12;
        var qx = lerp(lerp(s.x0, mx, q), lerp(mx, s.x1, q), q);
        var qy = lerp(lerp(s.y0, my, q), lerp(my, s.y1, q), q);
        ctx.lineTo(qx, qy);
      }
      ctx.strokeStyle = rgba(s.color, 0.85);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.45)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx, cy, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = s.color;
      ctx.fill();
    }

    // 반짝임
    for (var j = fx.sparks.length - 1; j >= 0; j--) {
      var sp = fx.sparks[j];
      var lt = (t - sp.t0) / sp.life;
      if (lt >= 1) { fx.sparks.splice(j, 1); continue; }
      alive++;
      var x = sp.x + sp.vx * lt * 0.5, y = sp.y + sp.vy * lt * 0.5 + 60 * lt * lt;
      var a = 1 - lt;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(sp.rot + lt * 2);
      ctx.globalAlpha = a;
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = sp.r * 0.7;
      ctx.lineCap = 'round';
      var r = sp.r * (1 + lt);
      ctx.beginPath();
      ctx.moveTo(-r, 0); ctx.lineTo(r, 0);
      ctx.moveTo(0, -r); ctx.lineTo(0, r);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.lineWidth = sp.r * 0.35;
      ctx.stroke();
      ctx.restore();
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

  /* ------------------------------------------------------------ 목록 화면 */
  function fmtInt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  var galleryTheme = '전체';

  function buildThemeBar() {
    var bar = $('#themeBar');
    if (!bar) return;
    var themes = ['전체'];
    PATTERNS.forEach(function (p) {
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

  function renderGallery() {
    el.grid.innerHTML = '';
    var totalDone = 0, totalStitch = 0, remaining = 0, best = null;

    PATTERNS.forEach(function (p) {
      var e = entryFor(p);
      var done = 0;
      if (e) { for (var i = 0; i < e.bits.length; i++) if (e.bits[i]) done++; }
      var pct = Math.round(done / p.total * 100);
      if (done > 0 && pct < 1) pct = 1;
      totalStitch += done;
      if (pct >= 100) totalDone++;
      else {
        remaining++;
        if (pct > 0 && (!best || pct > best.pct)) best = { p: p, pct: pct };
      }

      if (galleryTheme !== '전체' && p.theme !== galleryTheme) return;

      var card = document.createElement('button');
      card.className = 'card';
      card.type = 'button';
      card.setAttribute('data-id', p.id);
      card.innerHTML =
        '<div class="card-thumb"><canvas></canvas>' +
        (pct >= 100 ? '<span class="card-badge done">완성</span>'
          : (pct > 0 ? '<span class="card-badge soft">' + pct + '%</span>'
            : '<span class="card-badge">NEW</span>')) +
        '<span class="card-theme">' + (p.theme || '') + '</span>' +
        '</div>' +
        '<div class="card-title">' + p.emoji + ' ' + p.name + '</div>' +
        '<div class="card-meta"><span>' + p.w + '×' + p.h + '</span><i class="dot"></i>' +
        '<span>' + p.colors.length + '색</span><i class="dot"></i><span>' + p.difficulty + '</span></div>' +
        '<div class="card-bar"><i class="' + (pct >= 100 ? 'done' : '') + '" style="width:' + pct + '%"></i></div>';
      card.addEventListener('click', function () { openPattern(p); });
      el.grid.appendChild(card);
      drawThumb(card.querySelector('canvas'), p, e);
    });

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
  }

  /* 도안 카드 미리보기 — 아직 놓지 않은 칸은 흑백, 놓은 칸은 실 색으로 채워진다.
     처음에는 흑백 스케치, 다 채우면 원래 그림. */
  function drawThumb(canvas, p, entry) {
    var size = 320;
    canvas.width = size; canvas.height = size;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f2f6fd';
    ctx.fillRect(0, 0, size, size);
    var cellPx = Math.min(size / p.w, size / p.h);
    var ox = (size - cellPx * p.w) / 2, oy = (size - cellPx * p.h) / 2;
    var step = cellPx / 7;

    // 도안마다 밝기 범위를 맞춰 흑백 스케치가 멍들지 않게
    var lmin = 1, lmax = 0, i, code, num;
    for (i = 0; i < p.grid.length; i++) {
      code = p.grid.charCodeAt(i);
      num = code >= 48 && code <= 57 ? code - 48 : (code >= 97 && code <= 122 ? code - 87 : 0);
      if (!num) continue;
      var lv = luminance(p.colors[num - 1].hex);
      if (lv < lmin) lmin = lv;
      if (lv > lmax) lmax = lv;
    }
    var lspan = Math.max(0.18, lmax - lmin);

    for (i = 0; i < p.grid.length; i++) {
      code = p.grid.charCodeAt(i);
      num = code >= 48 && code <= 57 ? code - 48 : (code >= 97 && code <= 122 ? code - 87 : 0);
      if (!num) continue;
      var px = ox + (i % p.w) * cellPx, py = oy + ((i / p.w) | 0) * cellPx;
      var w = Math.ceil(cellPx), h = Math.ceil(cellPx);
      var hex = p.colors[num - 1].hex;
      var stitched = entry && entry.bits[i];

      if (stitched) {
        ctx.fillStyle = hex;
        ctx.fillRect(px, py, w, h);
        // 실이 놓인 결
        ctx.strokeStyle = 'rgba(255,255,255,.20)';
        ctx.lineWidth = step * 1.1;
        ctx.beginPath();
        ctx.moveTo(px + step, py + step);
        ctx.lineTo(px + cellPx - step, py + cellPx - step);
        ctx.stroke();
      } else {
        // 흑백 스케치 — 실 색의 밝기만 남긴다
        var g = Math.round(66 + 170 * clamp((luminance(hex) - lmin) / lspan, 0, 1));
        ctx.fillStyle = 'rgb(' + g + ',' + g + ',' + (g + 1) + ')';
        ctx.fillRect(px, py, w, h);
      }
    }
  }

  /* ------------------------------------------------------------ 도안 열기 */
  function openPattern(p) {
    cancelFillWave();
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

  function resetView() {
    var z = Math.max(fitZoom(), Math.min(MIN_CELL_PX / CELL, MAX_ZOOM));
    z = Math.min(z, MAX_ZOOM);
    view.zoom = z;
    view.panX = 0; view.panY = 0;
    clampView();
    // 현재 실의 첫 칸(혹은 도안 가운데)으로 시선 이동
    var target = firstUnstitchedOf(G.sel);
    if (target >= 0) {
      var x = target % G.w, y = (target / G.w) | 0;
      view.panX = board.cssW / 2 - (x + 0.5) * CELL * z;
      view.panY = board.cssH / 2 - (y + 0.5) * CELL * z;
    }
    clampView();
    composite();
  }

  function firstUnstitchedOf(n) {
    for (var i = 0; i < G.grid.length; i++) {
      if (G.grid[i] === n && !G.stitched[i]) return i;
    }
    return -1;
  }

  /* ------------------------------------------------------------ 실타래 */
  function spoolSvg(hex) {
    var lines = [16, 22, 28, 34, 40].map(function (y) {
      return '<rect x="10" y="' + y + '" width="20" height="1.6" fill="#000" opacity=".09"/>';
    }).join('');
    return '<svg class="spool-art" viewBox="0 0 40 56" aria-hidden="true">' +
      '<rect x="6" y="1" width="28" height="8" rx="3.5" fill="#e3b982"/>' +
      '<rect x="6" y="6" width="28" height="5" rx="2.5" fill="#c08d50" opacity=".55"/>' +
      '<rect x="9.5" y="8" width="21" height="40" rx="5.5" fill="' + hex + '"/>' +
      '<rect x="12" y="11" width="4.5" height="34" rx="2.2" fill="#fff" opacity=".22"/>' +
      '<rect x="26" y="11" width="2.5" height="34" rx="1.2" fill="#000" opacity=".10"/>' +
      lines +
      '<rect x="6" y="47" width="28" height="8" rx="3.5" fill="#e3b982"/>' +
      '<rect x="6" y="47" width="28" height="3" rx="1.5" fill="#fff" opacity=".28"/>' +
      '<rect x="6" y="52" width="28" height="3" rx="1.5" fill="#c08d50" opacity=".45"/>' +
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
      b.innerHTML = spoolSvg(c.hex) +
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
    return c;
  }

  function stitchCell(idx, isFirst) {
    if (!G || G.completed) return;
    var c = commitCell(idx, G.sel);
    if (!c) return;

    playStitch(G.total ? G.stitchedCount / G.total : 0);
    if (navigator.vibrate) { try { navigator.vibrate(isFirst ? 8 : 4); } catch (e) { } }
    shootThread(idx, c);
    updateProgressUI();
    saveProgress(false);

    if (G.left[c] <= 0) {
      if (!G.doneColors[c]) { G.doneColors[c] = 1; onColorComplete(c); }
    } else if (G.stitchedCount >= G.total) {
      onComplete();
    }
    composite();
  }

  /* ------------------------------------------------ 이어진 같은 번호 채우기
     숫자를 누르면 그 칸에서 8방향으로 이어진, 같은 번호의 빈 칸을 모두 찾아
     물결처럼 차례로 놓는다. (대각선 라인·외곽선도 끊기지 않게) */
  var fillTimers = [];
  var fillWaveToken = 0;

  function cancelFillWave() {
    fillWaveToken++;
    for (var i = 0; i < fillTimers.length; i++) clearTimeout(fillTimers[i]);
    fillTimers.length = 0;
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

  function fillWave(startIdx) {
    if (!G || G.completed) return 0;
    var color = G.grid[startIdx];
    if (!color || color !== G.sel || G.stitched[startIdx]) return 0;

    var found = connectedCells(startIdx, color);
    var cells = found.cells;
    if (!cells.length) return 0;

    var maxDepth = found.maxDepth;
    var steps = Math.min(maxDepth + 1, 24);
    var group = Math.max(1, Math.ceil((maxDepth + 1) / steps));
    var stepMs = Math.min(30, Math.max(14, Math.round(480 / steps)));
    var buckets = [];

    for (var i = 0; i < cells.length; i++) {
      var k = Math.floor(found.depth[cells[i]] / group);
      if (!buckets[k]) buckets[k] = [];
      buckets[k].push(cells[i]);
    }

    var token = fillWaveToken;
    if (navigator.vibrate) { try { navigator.vibrate(12); } catch (e) { } }

    function runStep(k) {
      if (token !== fillWaveToken || !G || G.completed) return;
      var list = buckets[k];
      if (list) {
        for (var j = 0; j < list.length; j++) commitCell(list[j], color);
        if (k % 2 === 0) playStitch(G.total ? G.stitchedCount / G.total : 0);
        shootThread(list[0], color);
        updateProgressUI();
        composite();
      }

      // 이 색의 마지막 칸까지 다 놓았으면 여기서 마무리
      if (G.left[color] <= 0) {
        saveProgress(false);
        if (!G.doneColors[color]) { G.doneColors[color] = 1; onColorComplete(color); }
        return;
      }
      if (k + 1 < steps) {
        fillTimers.push(setTimeout(function () { runStep(k + 1); }, stepMs));
      } else {
        saveProgress(false);
      }
    }

    runStep(0);
    return cells.length;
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

  function onComplete() {
    if (G.completed) return;
    G.completed = true;
    G.winShown = true;
    saveProgress(true);

    // 안내선과 숫자를 지워 순수한 작품만 남긴다
    drawFabricLayer();
    var z = fitZoom();
    view.zoom = z;
    clampView();
    composite();

    var colors = G.palette.map(function (c) { return c.hex; });
    colors = colors.concat(['#ffd873', '#fff6cc', '#c2453f']);

    el.winName.textContent = G.p.emoji + ' ' + G.p.name;
    el.winStats.textContent = G.total + '개의 한 땀을 모두 놓았어요';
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
      if (document.hidden) { flushProgress(); saveSettings(); }
    });
    window.addEventListener('pagehide', function () { flushProgress(); });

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
    cancelFillWave();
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
    for (var k = 1; k <= PATTERNS.length; k++) {
      var p = PATTERNS[(cur + k) % PATTERNS.length];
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
    makePatterns();
    bindEvents();
    buildThemeBar();
    renderGallery();
    // 첫 화면에서 오디오 준비(첫 제스처)
    document.addEventListener('pointerdown', function once() {
      document.removeEventListener('pointerdown', once);
      ensureAudio();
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
          hints: S.settings.hints
        } : null;
      },
      patterns: function () { return PATTERNS.map(function (p) { return p.id; }); },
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
        return { pulses: fx.pulses.length, shots: fx.shots.length, sparks: fx.sparks.length,
                 running: fx.running, hasCtx: !!fx.ctx, dpr: fx.dpr,
                 lastPulse: fx.pulses.length ? fx.pulses[0] : null };
      },
      hint: function () { useHint(false); },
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
      addHints: function (n) { S.settings.hints = Math.min(HINT_MAX, S.settings.hints + (n || HINT_MAX)); saveSettings(); updateHintBadge(); return S.settings.hints; }
    };
  }
})();

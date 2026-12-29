/* =====================================================================
   ARROW PUZZLE — 게임 (app.js)
   ---------------------------------------------------------------------
   판은 gen.js 가 만들고, 여기서는 그리기·만지기·저장만 한다.
   좌표계: 판 한 칸 = 1 단위. 화면에는 (cellBase × zoom) 배로 그린다.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var cv, ctx, wrap;
  var elHudStage, elHudChapter, elHudLeft, elHudMiss, elHudMissWrap;
  var elTip, elFit, elToast, elLive, elPill, elPraise, elModeBtn, elModeName, elModeDot;
  var btnList, btnHint, btnUndo, btnRestart, btnSound, btnFit, hintCount;
  var sheet, sheetScrim, sheetList, chapterStrip, clearCount, btnCloseSheet, sheetTotal;
  var clearScrim, clearStage, clearStars, clearRecord, clearShape, clearEyebrow;
  var btnNext, btnClearAgain, btnClearList;

  var W = 0, H = 0, dpr = 1, cellBase = 24, paper = null;

  var HINT_MAX = 3;              /* 스테이지마다 쓸 수 있는 힌트 횟수 */
  /* 판이 바뀌면(난이도 개편) 예전에 저장한 '판 도중' 기록은 버린다 — 화살표 자리가 달라졌으므로 */
  var BOARD_SIG = 'ap400-20261214c';
  var DATA_V = '20261214e';      /* 미리 빚은 판 파일 캐시 무효화 */
  var DATA_LOADING = {};         /* 모드별 판 파일 로딩 상태 */

  var S = {
    mode: 'easy',
    n: 1,
    stage: null,
    occ: null,
    alive: [],
    tracks: [],
    removed: [],          // 되돌리기 스택 (id)
    anims: {},            // id -> {t0, dur, travel}
    nudges: {},           // id -> {t0, dur}
    parts: [],
    hint: { id: -1, until: 0 },
    hintsLeft: HINT_MAX,
    mistakes: 0,
    taps: 0,
    combo: 1,
    comboAt: 0,
    cleared: false,
    clearAt: 0,
    zoom: 1,
    panX: 0, panY: 0,
    pointers: {},
    pinch: null,
    drag: null,
    muted: false,
    firstTouch: false,
    sheetOpen: 0
  };

  var dirty = true;
  var lastT = 0;

  /* ---------------------------------------------------------- 작은 도구 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowMs() { return performance.now(); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function flashPill(text, tone) {
    if (!elPill) return;
    elPill.textContent = text;
    elPill.classList.toggle('go', tone === 'go');
    elPill.classList.add('show');
    clearTimeout(flashPill._t);
    flashPill._t = setTimeout(function () { elPill.classList.remove('show'); }, 1250);
  }

  function toast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { elToast.classList.remove('show'); }, 1900);
  }
  function announce(msg) { elLive.textContent = msg; }

  /* ---------------------------------------------------------- 화살표 길 (단위 좌표) */
  function buildTrack(arrow, w, h) {
    var c = arrow.cells, n = c.length, i;
    var P = [];
    for (i = 0; i < n; i++) P.push({ x: c[i][0] + 0.5, y: c[i][1] + 0.5 });

    var R = 0.22;
    var poly = [P[0]];
    for (i = 1; i < n - 1; i++) {
      var p0 = P[i - 1], p1 = P[i], p2 = P[i + 1];
      var l1 = Math.hypot(p1.x - p0.x, p1.y - p0.y) || 1;
      var l2 = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      var v1x = (p1.x - p0.x) / l1, v1y = (p1.y - p0.y) / l1;
      var v2x = (p2.x - p1.x) / l2, v2y = (p2.y - p1.y) / l2;
      var r = Math.min(R, l1 / 2, l2 / 2);
      var ax = p1.x - v1x * r, ay = p1.y - v1y * r;
      var bx = p1.x + v2x * r, by = p1.y + v2y * r;
      poly.push({ x: ax, y: ay });
      for (var t = 1; t <= 6; t++) {
        var tt = t / 6, u = 1 - tt;
        poly.push({
          x: u * u * ax + 2 * u * tt * p1.x + tt * tt * bx,
          y: u * u * ay + 2 * u * tt * p1.y + tt * tt * by
        });
      }
    }
    poly.push(P[n - 1]);

    var coreLen = 0;
    for (i = 1; i < poly.length; i++) {
      coreLen += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y);
    }

    var head = P[n - 1], d = arrow.dir;
    var ext = Math.max(w, h) + 2;   /* 머리가 판 밖으로 다 나갈 만큼만 */
    poly.push({ x: head.x + d[0] * ext, y: head.y + d[1] * ext });

    /* 촘촘한 점 + 누적 길이 */
    var step = 0.07;
    var pts = [poly[0]], cum = [0], acc = 0;
    for (i = 1; i < poly.length; i++) {
      var a = poly[i - 1], b = poly[i];
      var seg = Math.hypot(b.x - a.x, b.y - a.y);
      var k = Math.max(1, Math.ceil(seg / step));
      for (var j = 1; j <= k; j++) {
        var tt2 = j / k;
        pts.push({ x: lerp(a.x, b.x, tt2), y: lerp(a.y, b.y, tt2) });
        acc += seg / k;
        cum.push(acc);
      }
    }
    return { pts: pts, cum: cum, len: acc, coreLen: coreLen, head: head, dir: d };
  }

  function sampleAt(tr, s) {
    var cum = tr.cum;
    if (s <= 0) return { x: tr.pts[0].x, y: tr.pts[0].y };
    if (s >= tr.len) { var last = tr.pts[tr.pts.length - 1]; return { x: last.x, y: last.y }; }
    var lo = 0, hi = cum.length - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] < s) lo = mid + 1; else hi = mid;
    }
    var i = lo;
    var seg = cum[i] - cum[i - 1] || 1;
    var t = (s - cum[i - 1]) / seg;
    return { x: lerp(tr.pts[i - 1].x, tr.pts[i].x, t), y: lerp(tr.pts[i - 1].y, tr.pts[i].y, t) };
  }

  function subPoints(tr, s, len) {
    var out = [];
    var a = Math.max(0, s), b = Math.min(tr.len, s + len);
    if (b - a < 0.02) return out;
    out.push(sampleAt(tr, a));
    var cum = tr.cum, lo = 0, hi = cum.length - 1;
    while (lo < hi) {
      var mid = (lo + hi) >> 1;
      if (cum[mid] < a) lo = mid + 1; else hi = mid;
    }
    for (var i = lo; i < tr.pts.length && cum[i] < b; i++) out.push(tr.pts[i]);
    out.push(sampleAt(tr, b));
    return out;
  }

  /* ---------------------------------------------------------- 카메라 */
  function view() {
    var k = cellBase * S.zoom;
    return {
      k: k,
      x: W / 2 - (S.stage.w * k) / 2 + S.panX,
      y: H / 2 - (S.stage.h * k) / 2 + S.panY
    };
  }
  function toUnits(px, py) {
    var v = view();
    return { x: (px - v.x) / v.k, y: (py - v.y) / v.k };
  }
  function clampPan() {
    var v = view();
    var mx = Math.max(0, (S.stage.w * v.k - W) / 2) + 40;
    var my = Math.max(0, (S.stage.h * v.k - H) / 2) + 40;
    S.panX = clamp(S.panX, -mx, mx);
    S.panY = clamp(S.panY, -my, my);
  }

  /* ---------------------------------------------------------- 크기·종이 */
  function resize() {
    var r = wrap.getBoundingClientRect();
    W = Math.max(80, r.width);
    H = Math.max(80, r.height);
    dpr = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    makePaper();
    if (S.stage) fitBoard();
    dirty = true;
  }

  function fitBoard() {
    var pad = 12;
    var availW = W - pad * 2;
    var availH = H - pad * 2 - 26;
    var c = Math.min(availW / S.stage.w, availH / S.stage.h);
    cellBase = Math.max(8, Math.floor(c * 2) / 2);
    S.zoom = 1; S.panX = 0; S.panY = 0;
    if (btnFit) btnFit.hidden = true;
  }

  function makePaper() {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * dpr));
    c.height = Math.max(1, Math.round(H * dpr));
    var g = c.getContext('2d');
    g.scale(dpr, dpr);
    /* 참고 영상과 같은 평평한 아이보리 종이 — 무늬 없이 아주 옅은 빛 번짐만 */
    g.fillStyle = PAPER;
    g.fillRect(0, 0, W, H);
    var grad = g.createRadialGradient(W / 2, H * 0.40, 10, W / 2, H * 0.52, Math.max(W, H) * 0.85);
    grad.addColorStop(0, 'rgba(255,255,255,.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    paper = c;
  }

  /* ---------------------------------------------------------- 판 그리기 */
  function drawBoard() {
    var st = S.stage;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 판 바탕은 종이 그대로 — 테두리 없이 점 격자와 화살표만 떠 있게 */
    /* 격자 점 — 칸 중심마다 옅은 회색 점 하나 (판 모양 안쪽에만) */
    var w = st.w, h = st.h, mask = st.mask;
    ctx.fillStyle = DOT;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        ctx.beginPath();
        ctx.arc(x + 0.5, y + 0.5, DOT_R, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function strokePath(pts, width, color, dash) {
    if (pts.length < 2) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }

  /* ---------------------------------------------------------- 색 · 굵기 (참고 영상 기준) */
  var PAPER = '#FAF8F2';       /* 아이보리 종이 */
  var DOT = '#D5D2CA';         /* 격자 점 */
  var INK = '#1E2B2F';         /* 가만히 있는 화살표 — 짙은 차콜 */
  var GO = '#27B56C';          /* 빠져나갈 때 — 에메랄드 */
  var BAD = '#E5484D';         /* 가로막힐 때 — 산호 */
  var HINT = '#6C5CE7';        /* 힌트 — 라벤더 */
  var GOLD = '#D9A441';        /* 꽃가루 · 별 */

  var RIBBON = 0.19;           /* 몸통 두께 (칸 대비) — 영상 실측 0.165~0.18 */
  var HEAD_W = 0.255;          /* 화살촉 반폭 */
  var HEAD_L = 0.40;           /* 화살촉 길이 */
  var DOT_R = 0.085;           /* 격자 점 반지름 */

  function hex2rgb(h) {
    var v = parseInt(h.slice(1), 16);
    return [v >> 16 & 255, v >> 8 & 255, v & 255];
  }
  function mixHex(a, b, t) {
    var A = hex2rgb(a), B = hex2rgb(b);
    return 'rgb(' + Math.round(lerp(A[0], B[0], t)) + ',' +
      Math.round(lerp(A[1], B[1], t)) + ',' +
      Math.round(lerp(A[2], B[2], t)) + ')';
  }
  function rgbaHex(hex, a) {
    var c = hex2rgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function drawHead(p, dx, dy, color, scale) {
    var s = scale || 1;
    var nx = -dy, ny = dx;
    var hw = HEAD_W * s, hl = HEAD_L * s;
    var tipX = p.x + dx * hl, tipY = p.y + dy * hl;
    var ax = p.x + nx * hw, ay = p.y + ny * hw;
    var bx = p.x - nx * hw, by = p.y - ny * hw;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.03 * s;
    ctx.strokeStyle = color;
    ctx.stroke();
  }

  function drawArrow(id, s, alpha) {
    var tr = S.tracks[id];
    var pts = subPoints(tr, s, tr.coreLen);
    if (pts.length < 2) return;
    var t = nowMs();
    var a0 = alpha === undefined ? 1 : alpha;
    var body = INK;

    ctx.globalAlpha = a0;

    /* 빠져나가는 중 — 에메랄드로 물들어 미끄러진다 */
    if (S.anims[id]) {
      body = GO;
      strokePath(pts, RIBBON + 0.20, rgbaHex(GO, 0.16));
    }

    /* 가로막힘 — 산호빛으로 짧게 번쩍였다가 차콜로 돌아온다 */
    var nd = S.nudges[id];
    if (nd && t < nd.t0 + nd.dur) {
      var k = clamp((t - nd.t0) / nd.dur, 0, 1);
      body = mixHex(BAD, INK, easeOut(k));
      if (k < 0.55) strokePath(pts, RIBBON + 0.16, rgbaHex(BAD, 0.16 * (1 - k / 0.55)));
    }

    /* 힌트 — 라벤더 빛이 천천히 숨쉰다 (빠져나가는 중에는 초록이 우선) */
    var hp = 0;
    if (!S.anims[id] && S.hint.id === id && t < S.hint.until) {
      hp = 0.5 + 0.5 * Math.sin((t - (S.hint.until - 2600)) / 230);
      strokePath(pts, RIBBON + 0.36 + hp * 0.10, rgbaHex(HINT, 0.08 + 0.08 * hp));
      strokePath(pts, RIBBON + 0.15, rgbaHex(HINT, 0.10 + 0.13 * hp));
      body = mixHex(INK, HINT, 0.14 + 0.22 * hp);
    }

    strokePath(pts, RIBBON, body);

    var end = pts[pts.length - 1];
    var prev = pts[Math.max(0, pts.length - 3)];
    var dx = end.x - prev.x, dy = end.y - prev.y;
    var dl = Math.hypot(dx, dy) || 1;
    var ux = dx / dl, uy = dy / dl;

    /* 힌트·빠져나감 빛은 화살촉까지 함께 번진다 */
    if (hp > 0) drawHead(end, ux, uy, rgbaHex(HINT, 0.09 + 0.08 * hp), 1.34);
    if (S.anims[id]) drawHead(end, ux, uy, rgbaHex(GO, 0.2), 1.30);

    drawHead(end, ux, uy, body);
    ctx.globalAlpha = 1;
  }

  function drawArrows() {
    var t = nowMs();
    for (var i = 0; i < S.stage.arrows.length; i++) {
      var id = i;
      var an = S.anims[id];

      if (an) {
        var p = clamp((t - an.t0) / an.dur, 0, 1);
        var s = easeInOut(p) * an.travel;
        var alpha = p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1;
        drawArrow(id, s, alpha);
        continue;
      }
      if (!S.alive[id]) continue;

      var nd = S.nudges[id];
      if (nd && t < nd.t0 + nd.dur) {
        var k = (t - nd.t0) / nd.dur;
        var off = Math.sin(Math.PI * Math.min(1, k * 1.6)) * 0.14 * (1 - k);
        ctx.save();
        ctx.translate(S.stage.arrows[id].dir[0] * off, S.stage.arrows[id].dir[1] * off);
        drawArrow(id, 0);
        ctx.restore();
      } else {
        drawArrow(id, 0);
      }
    }
  }

  function drawFx() {
    var t = nowMs();
    for (var i = S.parts.length - 1; i >= 0; i--) {
      var p = S.parts[i];
      var life = (t - p.t0) / p.dur;
      if (life >= 1) { S.parts.splice(i, 1); continue; }
      var x = p.x + p.vx * life * p.dur * 0.001;
      var y = p.y + p.vy * life * p.dur * 0.001 + 0.5 * life * life * 0.9;
      ctx.globalAlpha = (1 - life) * 0.75;
      ctx.beginPath();
      ctx.arc(x, y, p.r * (1 - life * 0.4), 0, Math.PI * 2);
      ctx.fillStyle = p.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  function paint() {
    if (!paper) makePaper();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.drawImage(paper || cv, 0, 0);
    if (!S.stage) return;
    var v = view();
    ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * v.x, dpr * v.y);
    drawBoard();
    drawArrows();
    drawFx();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ---------------------------------------------------------- 상태 */
  function isAlive(id) { return S.alive[id]; }

  function resetState() {
    var st = S.stage, i;
    S.occ = st.occ.slice();
    S.alive = [];
    S.removed = [];
    S.anims = {};
    S.nudges = {};
    S.parts = [];
    S.hint = { id: -1, until: 0 };
    S.hintsLeft = HINT_MAX;
    refreshHintButton();
    S.mistakes = 0;
    S.taps = 0;
    S.combo = 1;
    S.comboAt = 0;
    if (elPill) elPill.classList.remove('show');
    if (fxCtx) { flakes.length = 0; fxCtx.clearRect(0, 0, window.innerWidth, window.innerHeight); fxDirty = false; }
    S.cleared = false;
    S.clearAt = 0;
    for (i = 0; i < st.arrows.length; i++) S.alive[i] = true;
    S.tracks = [];
    for (i = 0; i < st.arrows.length; i++) S.tracks[i] = buildTrack(st.arrows[i], st.w, st.h);
    updateHud();
    dirty = true;
  }

  function applyRemoved(list) {
    for (var i = 0; i < list.length; i++) {
      var id = list[i];
      if (!S.alive[id]) continue;
      var cells = S.stage.arrows[id].cells;
      for (var c = 0; c < cells.length; c++) S.occ[cells[c][1] * S.stage.w + cells[c][0]] = -1;
      S.alive[id] = false;
      S.removed.push(id);
    }
    updateHud();
    dirty = true;
  }

  function remaining() {
    var n = 0;
    for (var i = 0; i < S.alive.length; i++) if (S.alive[i]) n++;
    return n;
  }

  function updateHud() {
    var mode = APGen.MODES[APGen.modeIndex(S.mode)];
    elHudStage.textContent = S.n;
    elHudChapter.textContent = S.stage ? ((APGen.SHAPE_NAME[S.stage.shape] || '') + ' 모양') : '';
    if (elModeName) elModeName.textContent = mode.name;
    if (elModeBtn) {
      elModeBtn.dataset.mode = mode.id;
      elModeBtn.setAttribute('aria-label', mode.name + ' 모드 · 스테이지 ' + S.n + ' / ' + APGen.TOTAL + ' — 탭하여 모드 바꾸기');
    }
    if (elModeDot) elModeDot.style.background = mode.accent;
    elHudLeft.textContent = remaining();
    elHudMiss.textContent = S.mistakes;
    elHudMissWrap.classList.toggle('zero', S.mistakes === 0);
    btnUndo.disabled = S.removed.length === 0;
  }

  /* ---------------------------------------------------------- 판 열기
     판은 모드별 파일(js/stages-이지.js …)에 미리 빚어 두었다. 그 모드를 처음 열 때
     파일을 한 번 받아 두면, 그 뒤로는 스테이지를 넘길 때마다 1ms 남짓에 뜬다. */
  var DATA_TRIED = {};

  function hasModeData(mode) {
    return !!(window.AP_STAGES && window.AP_STAGES[mode] && window.AP_STAGES[mode].length);
  }

  function ensureModeData(mode, cb) {
    if (DATA_LOADING[mode]) { DATA_LOADING[mode].push(cb); return; }
    DATA_LOADING[mode] = [cb];
    var sc = document.createElement('script');
    sc.src = 'js/stages-' + mode + '.js?v=' + DATA_V;
    sc.async = true;
    sc.onload = sc.onerror = function () {
      var list = DATA_LOADING[mode] || [];
      DATA_LOADING[mode] = null;
      for (var i = 0; i < list.length; i++) list[i]();
    };
    document.head.appendChild(sc);
  }

  function loadStage(n, keepRemoved, mode) {
    var mi = APGen.modeIndex(mode || S.mode);
    var wantMode = APGen.MODES[mi].id;
    n = clamp(n, 1, APGen.TOTAL);

    if (!hasModeData(wantMode) && !DATA_TRIED[wantMode]) {
      DATA_TRIED[wantMode] = true;
      elTip.classList.remove('gone');
      elTip.textContent = '판을 준비하는 중…';
      ensureModeData(wantMode, function () { loadStage(n, keepRemoved, wantMode); });
      return;
    }

    S.mode = wantMode;
    S.n = n;
    S.stage = APGen.generate(S.mode, S.n);
    resetState();
    if (keepRemoved && keepRemoved.board !== BOARD_SIG) keepRemoved = null;   /* 예전 판의 기록 */
    if (keepRemoved && keepRemoved.mode === S.mode && keepRemoved.n === S.n && keepRemoved.removed && keepRemoved.removed.length) {
      applyRemoved(keepRemoved.removed);
      S.mistakes = keepRemoved.mistakes || 0;
      S.taps = keepRemoved.taps || 0;
      updateHud();
    }
    /* 판 도중 저장본이면 남은 힌트 횟수도 그대로 이어진다 */
    if (keepRemoved && keepRemoved.mode === S.mode && keepRemoved.n === S.n && typeof keepRemoved.hintsLeft === 'number') {
      S.hintsLeft = clamp(keepRemoved.hintsLeft, 0, HINT_MAX);
      refreshHintButton();
    }
    fitBoard();
    elTip.classList.toggle('gone', S.removed.length > 0);
    elTip.textContent = S.removed.length ? '' : '화살표를 눌러 앞길이 트인 것부터 빼내세요';
    saveProgress();
    dirty = true;
  }

  function saveProgress() {
    var s = APStore.get();
    var m = APStore.mode(S.mode);
    m.current = S.n;
    m.unlocked = Math.max(m.unlocked || 1, S.n);
    s.mode = S.mode;
    s.inProgress = { mode: S.mode, n: S.n, removed: S.removed.slice(), mistakes: S.mistakes,
                     taps: S.taps, hintsLeft: S.hintsLeft, board: BOARD_SIG };
    APStore.save(s);
  }

  /* ---------------------------------------------------------- 조작 */
  /* 누른 자리에서 가장 가까운 화살표를 넉넉히 잡는다 (390px 화면에서 32칸 판은
     한 칸이 11px 남짓이라, 손가락이 조금 빗나가도 화살표를 놓치지 않게 20px까지
     봐 준다). 비슷한 거리에 열린 화살표와 막힌 화살표가 함께 있으면 열린 쪽을
     고른다 — 빽빽한 판에서 이웃 화살표가 반 칸 안에 있어서, 겨우 몇 px 빗나간
     손가락이 엉뚱한 막힌 화살표를 찍는 일을 막는다. (어느 화살표가 열렸는지는
     화면에 드러나지 않으므로, 이 선택이 답을 알려 주는 것은 아니다.) */
  function pickArrow(u) {
    var v = view();
    var tol = clamp(20 / v.k, 0.62, 1.35);
    var tol2 = tol * tol;
    var near = [];
    var bestAny = -1, bestAnyD = 1e9;
    for (var id = 0; id < S.stage.arrows.length; id++) {
      if (!S.alive[id] || S.anims[id]) continue;
      var pts = S.tracks[id].pts;
      var core = S.tracks[id].coreLen;
      var cum = S.tracks[id].cum;
      var d2 = 1e9;
      for (var i = 0; i < pts.length; i += 2) {
        if (cum[i] > core) break;
        var dx = pts[i].x - u.x, dy = pts[i].y - u.y;
        var d = dx * dx + dy * dy;
        if (d < d2) d2 = d;
      }
      if (d2 > tol2) continue;
      near.push([id, d2]);
      if (d2 < bestAnyD) { bestAnyD = d2; bestAny = id; }
    }
    if (bestAny < 0) return -1;

    var tie = Math.pow(Math.sqrt(bestAnyD) + 0.75, 2);   /* 한 칸 안쪽이면 같은 자리로 본다 */
    var bestFree = -1, bestFreeD = 1e9;
    for (var k = 0; k < near.length; k++) {
      if (near[k][1] > tie) continue;
      if (!isFree(near[k][0])) continue;
      if (near[k][1] < bestFreeD) { bestFreeD = near[k][1]; bestFree = near[k][0]; }
    }
    return bestFree >= 0 ? bestFree : bestAny;
  }

  function isFree(id) {
    return APGen.freeInBoard(S.stage, id, S.occ);
  }

  function tapAt(px, py) {
    if (!S.stage || S.cleared) return;
    var u = toUnits(px, py);
    var id = pickArrow(u);
    if (id < 0) return;

    S.taps++;
    APGSfxUnlock();

    if (isFree(id)) {
      removeArrow(id);
    } else {
      blockArrow(id);
    }
  }

  var APGSfxUnlock = function () { if (window.APSfx) APSfx.unlock(); };

  function removeArrow(id) {
    var a = S.stage.arrows[id];
    for (var c = 0; c < a.cells.length; c++) {
      S.occ[a.cells[c][1] * S.stage.w + a.cells[c][0]] = -1;
    }
    S.alive[id] = false;
    S.removed.push(id);

    var tr = S.tracks[id];
    S.anims[id] = {
      t0: nowMs(),
      dur: Math.min(1400, 300 + tr.len * 42),
      travel: tr.len
    };

    /* 스르르 — 초록 반짝이가 꼬리를 남긴다 */
    var head = tr.head;
    var sparks = [GO, '#6FD3A0', '#B7EBCE'];
    for (var i = 0; i < 7; i++) {
      S.parts.push({
        x: head.x + (Math.random() - 0.5) * 0.5,
        y: head.y + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 0.9 + a.dir[0] * 0.5,
        vy: (Math.random() - 0.5) * 0.9 + a.dir[1] * 0.5,
        r: 0.05 + Math.random() * 0.05,
        t0: nowMs(),
        dur: 520 + Math.random() * 260,
        color: sparks[i % sparks.length]
      });
    }

    if (window.APSfx) APSfx.slide(S.removed.length);
    if (!S.firstTouch) {
      S.firstTouch = true;
      elTip.classList.add('gone');
    }
    updateHud();
    saveProgress();
    dirty = true;

    /* 콤보 · 진행 마이크로 알약 */
    var total = S.stage.arrows.length;
    var done = total - remaining();
    var tn = nowMs();
    S.combo = (tn - S.comboAt < 1700) ? S.combo + 1 : 1;
    S.comboAt = tn;
    if (done === Math.ceil(total / 2)) {
      flashPill('50% 완료!');
    } else if (done === Math.ceil(total * 0.75)) {
      flashPill('거의 다 왔어요!');
    } else if (S.combo === 3) {
      flashPill('좋아요! ×3', 'go');
    } else if (S.combo === 4) {
      flashPill('멋져요! ×4', 'go');
    } else if (S.combo === 5) {
      flashPill('최고예요! ×5', 'go');
    }

    if (remaining() === 0) {
      S.cleared = true;
      S.clearAt = nowMs() + 520;
    }
    announce('화살표가 빠져나갔습니다. ' + remaining() + '개 남았습니다.');
  }

  function blockArrow(id) {
    S.mistakes++;
    S.nudges[id] = { t0: nowMs(), dur: 420 };
    if (window.APSfx) APSfx.bump();
    if (S.mistakes === 1) toast('앞길이 막혀 있어요. 다른 화살표부터 빼 보세요.');
    updateHud();
    saveProgress();
    dirty = true;
    announce('앞길이 막혀 있습니다.');
  }

  function undo() {
    if (!S.removed.length) return;
    var id = S.removed.pop();
    var a = S.stage.arrows[id];
    for (var c = 0; c < a.cells.length; c++) {
      S.occ[a.cells[c][1] * S.stage.w + a.cells[c][0]] = id;
    }
    S.alive[id] = true;
    delete S.anims[id];
    delete S.nudges[id];
    if (window.APSfx) APSfx.tick();
    updateHud();
    saveProgress();
    dirty = true;
    announce('마지막 화살표를 되돌렸습니다.');
  }

  function restart() {
    loadStage(S.n);
    if (window.APSfx) APSfx.tick();
    toast('이 판을 처음부터 다시 시작합니다.');
    announce('스테이지 ' + S.n + ' 다시 시작');
  }

  /* 힌트는 스테이지마다 3번. 같은 화살표를 다시 짚어 주는 것은 횟수를 쓰지 않는다. */
  function useHint() {
    if (S.cleared || S.hintsLeft <= 0) return;
    var pick = -1;
    for (var id = 0; id < S.stage.arrows.length; id++) {
      if (S.alive[id] && isFree(id)) { pick = id; break; }
    }
    if (pick < 0) return;
    var now = nowMs();
    var again = (S.hint.id === pick && now < S.hint.until);
    S.hint = { id: pick, until: now + 2600 };
    if (!again) {
      S.hintsLeft--;
      saveProgress();
      refreshHintButton();
    }
    if (window.APSfx) APSfx.hint();
    if (again) toast('같은 화살표예요');
    else if (S.hintsLeft > 0) toast('지금 빠져나갈 수 있는 화살표예요 · 힌트 ' + S.hintsLeft + '번 남았어요');
    else toast('힌트를 다 썼어요 (3번)');
    dirty = true;
  }

  function refreshHintButton() {
    if (!btnHint) return;
    var out = S.hintsLeft <= 0;
    if (hintCount) hintCount.textContent = S.hintsLeft;
    btnHint.disabled = out;
    btnHint.classList.toggle('out', out);
    btnHint.setAttribute('aria-label', out ? '힌트를 모두 썼습니다'
      : '힌트 — 이 판에서 ' + S.hintsLeft + '번 더 쓸 수 있어요');
  }

  /* ---------------------------------------------------------- 스테이지 완료 */
  function starsFor(mistakes) {
    if (mistakes === 0) return 3;
    if (mistakes <= 2) return 2;
    return 1;
  }

  function modeAt(i) { return APGen.MODES[Math.max(0, Math.min(APGen.MODES.length - 1, i))]; }
  function modeOf() { return modeAt(APGen.modeIndex(S.mode)); }
  function isModeEnd() { return S.n >= APGen.TOTAL; }
  function nextMode() {
    var i = APGen.modeIndex(S.mode) + 1;
    return i < APGen.MODES.length ? APGen.MODES[i] : null;
  }

  function showClear() {
    var st = S.stage;
    var stars = starsFor(S.mistakes);
    var s = APStore.get();
    var m = APStore.mode(S.mode);
    var prev = m.cleared[String(S.n)];
    var bestStars = Math.max(stars, prev ? (prev.stars || 0) : 0);
    m.cleared[String(S.n)] = { stars: bestStars, taps: S.taps, mistakes: S.mistakes };
    m.unlocked = Math.max(m.unlocked || 1, Math.min(APGen.TOTAL, S.n + 1));
    m.current = Math.min(APGen.TOTAL, S.n + 1);
    s.mode = S.mode;
    s.plays = (s.plays || 0) + 1;
    s.inProgress = { mode: S.mode, n: m.current, removed: [], mistakes: 0, taps: 0,
                     hintsLeft: HINT_MAX, board: BOARD_SIG };
    APStore.save(s);

    // 🏆 랭킹 (ranking.js) — arrow-puzzle
    try {
      if (window.PlayRanking) {
        PlayRanking.result('arrow-puzzle', APStore.totalCleared(), { into: clearScrim.querySelector('.clear-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

    var nm = nextMode();
    clearStage.textContent = S.n;
    clearEyebrow.textContent = isModeEnd() ? (nm ? 'MODE CLEAR' : 'ALL CLEAR') : 'STAGE CLEAR';
    clearStars.innerHTML = [0, 1, 2].map(function (i) {
      return '<i class="' + (i < stars ? 'on' : '') + '"></i>';
    }).join('');
    clearRecord.textContent = '화살표 ' + st.arrows.length + '개 · 부딪힘 ' + S.mistakes + '번';
    clearShape.textContent = modeOf().name + ' · ' + (APGen.SHAPE_NAME[st.shape] || '') + ' 모양';
    var chBtn = clearScrim.querySelector('[data-challenge]');
    if (chBtn) {
      chBtn.setAttribute('data-challenge-text',
        '화살표 퍼즐 ' + modeOf().name + ' ' + S.n + '번 스테이지 · 별 ' + stars + '개 클리어! 화살표 ' +
        st.arrows.length + '개 · 부딪힘 ' + S.mistakes + '번. 내 기록 이길 수 있어?');
    }
    btnNext.textContent = isModeEnd() ? (nm ? nm.name + ' 시작' : '처음부터') : '다음 스테이지';
    clearPraise();
    clearScrim.hidden = false;
    confettiBurst(96);
    if (window.APSfx) APSfx.clear();
    announce(modeOf().name + ' 스테이지 ' + S.n + ' 완료. 별 ' + stars + '개.');
  }

  function clearPraise() {
    if (!elPraise) return;
    var stars = starsFor(S.mistakes);
    var nm = nextMode();
    elPraise.textContent = isModeEnd()
      ? (nm ? modeOf().name + ' 모드 완료! 다음은 ' + nm.name + ' 모드예요.'
            : '네 모드 모든 판을 다 뺐어요!')
      : (stars === 3 ? '깔끔해요!' : (stars === 2 ? '멋져요!' : '좋아요!'));
  }

  function closeClear() { clearScrim.hidden = true; }

  function goNext() {
    closeClear();
    if (!isModeEnd()) { loadStage(S.n + 1, null, S.mode); return; }
    var nm = nextMode();
    if (nm) loadStage(1, null, nm.id);
    else loadStage(1, null, APGen.MODES[0].id);
  }

  /* 모드 바꾸기 — 그 모드에서 마지막에 보던 스테이지로 (처음이면 1) */
  function switchMode(modeId) {
    if (modeId === S.mode) return;
    var m = APStore.mode(modeId);
    loadStage(m.current || 1, null, modeId);
    var md = APGen.MODES[APGen.modeIndex(modeId)];
    toast(md.name + ' 모드 · 스테이지 ' + (m.current || 1));
  }

  /* ---------------------------------------------------------- 목록 시트 */
  var sheetMode = 0;

  function buildSheet() {
    if (chapterStrip.childElementCount) return;
    chapterStrip.innerHTML = '';
    APGen.MODES.forEach(function (m, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chapter-btn';
      b.dataset.mode = m.id;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.innerHTML = '<i class="mode-dot" style="background:' + m.accent + '"></i>' +
        '<span class="mode-name">' + m.name + '</span><small>1–' + APGen.TOTAL + '</small>';
      b.addEventListener('click', function () { selectMode(i); });
      chapterStrip.appendChild(b);
    });
    sheetList.innerHTML = '';
    APGen.MODES.forEach(function (m, i) {
      var g = document.createElement('div');
      g.className = 'stage-grid';
      g.dataset.mode = m.id;
      g.hidden = i !== 0;
      sheetList.appendChild(g);
    });
  }

  function selectMode(i) {
    sheetMode = i;
    var btns = chapterStrip.querySelectorAll('.chapter-btn');
    for (var k = 0; k < btns.length; k++) btns[k].setAttribute('aria-selected', k === i ? 'true' : 'false');
    var grids = sheetList.querySelectorAll('.stage-grid');
    for (var g = 0; g < grids.length; g++) grids[g].hidden = g !== i;
    fillGrid(i);
    sheetList.scrollTop = 0;
    var mode = APGen.MODES[i];
    clearCount.textContent = APStore.clearedCount(mode.id);
    if (sheetTotal) sheetTotal.textContent = '/ ' + APGen.TOTAL;
  }

  function fillGrid(i) {
    var mode = APGen.MODES[i];
    var g = sheetList.querySelectorAll('.stage-grid')[i];
    if (!g) return;
    g.innerHTML = '';
    var unlocked = APStore.mode(mode.id).unlocked || 1;
    for (var n = 1; n <= APGen.TOTAL; n++) {
      (function (n) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'stage-btn';
        var stars = APStore.stars(mode.id, n);
        var locked = n > unlocked;
        if (locked) b.classList.add('locked');
        else if (stars) b.classList.add('cleared');
        if (n === S.n && mode.id === S.mode) b.classList.add('current');
        b.innerHTML = '<span>' + n + '</span>' +
          '<span class="dots"><i class="' + (stars > 0 ? '' : 'off') + '"></i><i class="' + (stars > 1 ? '' : 'off') + '"></i><i class="' + (stars > 2 ? '' : 'off') + '"></i></span>';
        b.setAttribute('aria-label', mode.name + ' 스테이지 ' + n + (locked ? ' (잠김)' : '') + (stars ? ', 별 ' + stars + '개' : ''));
        if (!locked) {
          b.addEventListener('click', function () {
            closeSheet();
            if (mode.id !== S.mode) loadStage(n, null, mode.id);
            else loadStage(n);
          });
        }
        g.appendChild(b);
      })(n);
    }
  }

  function fillSheet() {
    buildSheet();
    var cur = APGen.modeIndex(S.mode);
    selectMode(cur);
    var activeGrid = sheetList.querySelectorAll('.stage-grid')[cur];
    clearCount.textContent = APStore.clearedCount(S.mode);
    if (sheetTotal) sheetTotal.textContent = '/ ' + APGen.TOTAL;
    return activeGrid;
  }

  function openSheet() {
    var activeGrid = fillSheet();
    var curBtn = activeGrid && activeGrid.querySelector('.current');
    sheetScrim.hidden = false;
    sheet.hidden = false;
    S.sheetOpen = 1;
    if (curBtn) setTimeout(function () { curBtn.scrollIntoView({ block: 'center' }); }, 30);
  }

  function closeSheet() {
    sheetScrim.hidden = true;
    sheet.hidden = true;
    S.sheetOpen = 0;
  }

  /* ---------------------------------------------------------- 입력 */
  function localPoint(e) {
    var r = cv.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function onDown(e) {
    try { if (cv.setPointerCapture) cv.setPointerCapture(e.pointerId); } catch (err) {}
    var p = localPoint(e);
    S.pointers[e.pointerId] = p;
    APGSfxUnlock();
    var ids = Object.keys(S.pointers);
    if (ids.length === 2) {
      var a = S.pointers[ids[0]], b = S.pointers[ids[1]];
      S.pinch = {
        d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
        z0: S.zoom,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2,
        panX: S.panX,
        panY: S.panY
      };
      S.drag = null;
    } else {
      S.drag = { x: p.x, y: p.y, moved: 0, id: e.pointerId };
    }
  }

  function onMove(e) {
    if (!S.pointers[e.pointerId]) return;
    var p = localPoint(e);
    S.pointers[e.pointerId] = p;

    if (S.pinch && Object.keys(S.pointers).length >= 2) {
      var ids = Object.keys(S.pointers);
      var a = S.pointers[ids[0]], b = S.pointers[ids[1]];
      var d = Math.hypot(a.x - b.x, a.y - b.y);
      var z = clamp(S.pinch.z0 * (d / S.pinch.d0), 1, 3.4);
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      applyZoom(z, mx, my, S.pinch.mx, S.pinch.my);
      dirty = true;
      return;
    }

    if (S.drag && S.drag.id === e.pointerId) {
      var dx = p.x - S.drag.x, dy = p.y - S.drag.y;
      S.drag.moved = Math.max(S.drag.moved, Math.hypot(dx, dy));
      if (S.zoom > 1.01 && S.drag.moved > 6) {
        S.panX += dx; S.panY += dy;
        S.drag.x = p.x; S.drag.y = p.y;
        clampPan();
        dirty = true;
      }
    }
  }

  function applyZoom(z, mx, my, fromX, fromY) {
    var oldV = view();
    var ux = (fromX - oldV.x) / oldV.k;
    var uy = (fromY - oldV.y) / oldV.k;
    S.zoom = z;
    var k = cellBase * S.zoom;
    S.panX = mx - ux * k - (W / 2 - (S.stage.w * k) / 2);
    S.panY = my - uy * k - (H / 2 - (S.stage.h * k) / 2);
    clampPan();
    if (btnFit) btnFit.hidden = S.zoom < 1.02;
  }

  function onUp(e) {
    var p = S.pointers[e.pointerId];
    delete S.pointers[e.pointerId];
    if (Object.keys(S.pointers).length < 2) S.pinch = null;
    if (!p) return;
    if (S.drag && S.drag.id === e.pointerId) {
      var drag = S.drag;
      S.drag = null;
      if (drag.moved < 8) tapAt(p.x, p.y);
    }
  }

  function onCancel(e) {
    delete S.pointers[e.pointerId];
    if (Object.keys(S.pointers).length < 2) S.pinch = null;
    S.drag = null;
  }

  /* ---------------------------------------------------------- 축하 꽃가루 */
  var fxCv = null, fxCtx = null, flakes = [], fxLast = 0, fxDirty = false;
  var CONF_COLORS = [GO, '#6FD3A0', INK, GOLD, '#F1EDE1'];

  function sizeFx() {
    if (!fxCv) return;
    var d = Math.min(2.5, window.devicePixelRatio || 1);
    var w = window.innerWidth, h = window.innerHeight;
    fxCv.width = Math.round(w * d);
    fxCv.height = Math.round(h * d);
    fxCv.style.width = w + 'px';
    fxCv.style.height = h + 'px';
    fxCtx.setTransform(d, 0, 0, d, 0, 0);
  }

  function starShape(g, r) {
    g.beginPath();
    for (var i = 0; i < 8; i++) {
      var a = (Math.PI / 4) * i - Math.PI / 2;
      var rr = i % 2 ? r * 0.38 : r;
      var px = Math.cos(a) * rr, py = Math.sin(a) * rr;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
    }
    g.closePath();
    g.fill();
  }

  function confettiBurst(n) {
    if (!fxCtx) return;
    var w = window.innerWidth, h = window.innerHeight;
    for (var i = 0; i < n; i++) {
      var fromTop = Math.random() < 0.72;
      var shape = Math.random();
      flakes.push({
        x: fromTop ? w * (0.14 + Math.random() * 0.72) : w * 0.5 + (Math.random() - 0.5) * w * 0.26,
        y: fromTop ? -18 - Math.random() * 46 : h * 0.56 + (Math.random() - 0.5) * h * 0.16,
        vx: (Math.random() - 0.5) * (fromTop ? 90 : 560),
        vy: fromTop ? 110 + Math.random() * 210 : -440 - Math.random() * 300,
        g: fromTop ? 240 : 900,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 11,
        w: 5 + Math.random() * 5,
        h: 3 + Math.random() * 4,
        shape: shape < 0.2 ? 'star' : (shape < 0.5 ? 'dot' : 'rect'),
        color: CONF_COLORS[(Math.random() * CONF_COLORS.length) | 0],
        born: nowMs(),
        life: 1500 + Math.random() * 1500,
        sway: 1.1 + Math.random() * 2,
        phase: Math.random() * Math.PI * 2
      });
    }
    dirty = true;
  }

  function fxStep(t) {
    if (!fxCtx) return false;
    var w = window.innerWidth, h = window.innerHeight;
    if (!flakes.length) {
      if (fxDirty) { fxCtx.clearRect(0, 0, w, h); fxDirty = false; }
      return false;
    }
    var dt = Math.min(0.05, Math.max(0, (t - (fxLast || t)) / 1000));
    fxLast = t;
    fxCtx.clearRect(0, 0, w, h);
    for (var i = flakes.length - 1; i >= 0; i--) {
      var f = flakes[i];
      var age = t - f.born;
      if (age > f.life || f.y > h + 60) { flakes.splice(i, 1); continue; }
      f.vy += f.g * dt;
      f.vx *= (1 - 0.85 * dt);
      f.x += f.vx * dt + Math.sin(age / 620 * f.sway + f.phase) * 0.55;
      f.y += f.vy * dt;
      f.rot += f.vr * dt;
      var a = age > f.life - 420 ? Math.max(0, (f.life - age) / 420) : 1;
      fxCtx.save();
      fxCtx.globalAlpha = a;
      fxCtx.translate(f.x, f.y);
      fxCtx.rotate(f.rot);
      fxCtx.fillStyle = f.color;
      if (f.shape === 'rect') fxCtx.fillRect(-f.w / 2, -f.h / 2, f.w, f.h);
      else if (f.shape === 'dot') { fxCtx.beginPath(); fxCtx.arc(0, 0, f.w * 0.34, 0, Math.PI * 2); fxCtx.fill(); }
      else starShape(fxCtx, f.w * 0.66);
      fxCtx.restore();
    }
    fxDirty = true;
    if (!flakes.length) { fxCtx.clearRect(0, 0, w, h); fxDirty = false; }
    return true;
  }

  /* ---------------------------------------------------------- 반복 그리기 */
  function busy() {
    var t = nowMs();
    if (S.cleared && S.clearAt && t >= S.clearAt) {
      S.clearAt = 0;
      showClear();
    }
    if (S.parts.length) return true;
    if (!S.stage) return false;
    for (var id in S.anims) if (S.anims[id]) return true;
    for (var id2 in S.nudges) {
      if (S.nudges[id2] && t < S.nudges[id2].t0 + S.nudges[id2].dur + 60) return true;
      if (S.nudges[id2]) delete S.nudges[id2];
    }
    if (S.hint.id >= 0 && t < S.hint.until) return true;
    if (S.hint.id >= 0) { S.hint.id = -1; dirty = true; }
    if (S.cleared && S.clearAt) return true;
    return false;
  }

  function loop() {
    var t = nowMs();
    var need = dirty || busy();
    if (need) {
      paint();
      dirty = false;
    }
    if (fxStep(t)) need = true;
    requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------- 시작 */
  function bind() {
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onCancel);
    cv.addEventListener('pointerleave', onCancel);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    btnList.addEventListener('click', openSheet);
    if (elModeBtn) elModeBtn.addEventListener('click', openSheet);
    btnCloseSheet.addEventListener('click', closeSheet);
    sheetScrim.addEventListener('click', closeSheet);
    btnHint.addEventListener('click', useHint);
    btnUndo.addEventListener('click', undo);
    btnRestart.addEventListener('click', restart);
    btnSound.addEventListener('click', function () {
      S.muted = !S.muted;
      APStore.saveSettings({ muted: S.muted });
      if (window.APSfx) { APSfx.setMuted(S.muted); APSfx.unlock(); APSfx.tick(); }
      btnSound.classList.toggle('muted', S.muted);
      btnSound.setAttribute('aria-pressed', S.muted ? 'false' : 'true');
      toast(S.muted ? '소리를 껐어요' : '소리를 켰어요');
    });
    btnFit.addEventListener('click', function () {
      S.zoom = 1; S.panX = 0; S.panY = 0;
      btnFit.hidden = true;
      dirty = true;
    });
    btnNext.addEventListener('click', goNext);
    btnClearAgain.addEventListener('click', function () { closeClear(); restart(); });
    btnClearList.addEventListener('click', function () { closeClear(); openSheet(); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) APStore.flush();
    });
    window.addEventListener('pagehide', function () { APStore.flush(); });
    window.addEventListener('resize', function () { resize(); sizeFx(); });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!clearScrim.hidden) closeClear();
        else if (S.sheetOpen) closeSheet();
      }
    });
  }

  function boot() {
    cv = $('board');
    ctx = cv.getContext('2d');
    wrap = $('stageWrap');
    elHudStage = $('hudStage'); elHudChapter = $('hudChapter');
    elHudLeft = $('hudLeft'); elHudMiss = $('hudMiss'); elHudMissWrap = $('hudMissWrap');
    elTip = $('boardTip'); elFit = $('btnFit'); elToast = $('toast'); elLive = $('live');
    btnList = $('btnList'); btnHint = $('btnHint'); btnUndo = $('btnUndo');
    hintCount = $('hintCount');
    btnRestart = $('btnRestart'); btnSound = $('btnSound'); btnFit = $('btnFit');
    sheet = $('stageSheet'); sheetScrim = $('sheetScrim'); sheetList = $('stageList');
    chapterStrip = $('chapterStrip'); clearCount = $('clearCount'); btnCloseSheet = $('btnCloseSheet');
    clearScrim = $('clearScrim'); clearStage = $('clearStage'); clearStars = $('clearStars');
    clearRecord = $('clearRecord'); clearShape = $('clearShape'); clearEyebrow = $('clearEyebrow');
    btnNext = $('btnNext'); btnClearAgain = $('btnClearAgain'); btnClearList = $('btnClearList');
    elPill = $('microPill'); elPraise = $('clearPraise');
    elModeBtn = $('btnMode'); elModeName = $('modeName'); elModeDot = $('modeDot');
    sheetTotal = $('sheetTotal');
    fxCv = $('fxConfetti');
    if (fxCv) fxCtx = fxCv.getContext('2d');
    sizeFx();

    bind();

    APStore.init().then(function (save) {
      var settings = APStore.settings();
      S.muted = !!settings.muted;
      if (window.APSfx) APSfx.setMuted(S.muted);
      btnSound.classList.toggle('muted', S.muted);
      btnSound.setAttribute('aria-pressed', S.muted ? 'false' : 'true');

      var keep = save.inProgress || null;
      var modeId = (keep && keep.mode) || save.mode || 'easy';
      var mi = APGen.modeIndex(modeId);
      var n = APStore.mode(APGen.MODES[mi].id).current || 1;
      resize();
      loadStage(n, keep, APGen.MODES[mi].id);
      requestAnimationFrame(loop);
      /* 다른 모드 판 파일은 잠잠할 때 미리 받아 둔다 (모드 바꿀 때 바로 뜨도록) */
      setTimeout(function () {
        APGen.MODES.forEach(function (m) {
          if (!hasModeData(m.id) && !DATA_TRIED[m.id]) ensureModeData(m.id, function () {});
        });
      }, 1400);
    });
  }

  /* 검증용 (개발 도구에서만 쓴다) */
  window.APDebug = {
    state: function () {
      return {
        n: S.n, w: S.stage.w, h: S.stage.h, shape: S.stage.shape,
        arrows: S.stage.arrows.length, alive: S.alive.slice(),
        remaining: remaining(), mistakes: S.mistakes, taps: S.taps,
        cleared: S.cleared, zoom: S.zoom, hintsLeft: S.hintsLeft
      };
    },
    screenPoint: function (x, y) {
      var v = view();
      var r = cv.getBoundingClientRect();
      return { x: r.left + v.x + x * v.k, y: r.top + v.y + y * v.k };
    },
    headOf: function (id) {
      var a = S.stage.arrows[id];
      var c = a.cells[a.cells.length - 1];
      return this.screenPoint(c[0] + 0.5, c[1] + 0.5);
    },
    bodyOf: function (id) {
      var a = S.stage.arrows[id];
      var c = a.cells[0];
      return this.screenPoint(c[0] + 0.5, c[1] + 0.5);
    },
    freeList: function () {
      var out = [];
      for (var i = 0; i < S.stage.arrows.length; i++) {
        if (S.alive[i] && isFree(i)) out.push(i);
      }
      return out;
    },
    blockedList: function () {
      var out = [];
      for (var i = 0; i < S.stage.arrows.length; i++) {
        if (S.alive[i] && !isFree(i)) out.push(i);
      }
      return out;
    },
    stage: function () { return S.stage; },
    load: function (n, mode) { loadStage(n, null, mode); },
    mode: function () { return S.mode; },
    switchMode: function (id) { switchMode(id); },
    hasData: function (id) { return hasModeData(id); },
    modeProgress: function (id) { return APStore.mode(id); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

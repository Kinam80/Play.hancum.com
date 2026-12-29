/* =====================================================================
   TANGLE UNTIE — 꼬인 실 풀기 · 화면 (app.js)
   ---------------------------------------------------------------------
   판: 실크림 리넨 보드에 나무 구멍(peg)이 도형 모양으로 박혀 있고, 그 구멍
   사이를 굵고 윤기 나는 파스텔 실이 잇는다. 실끝을 잡아 빈 구멍으로 옮기면
   (다른 실끝이 있는 구멍으로 끌어다 놓으면 둘이 자리를 맞바꾼다) 교차가
   줄어들고, 교차가 0이 되면 판이 풀린다.

   손맛
     · 실끝을 집으면 살짝 들리고 '스르륵', 구멍에 들어가면 나무 '톡'
     · 옮겨 가는 동안 실은 늘어지듯 따라오고, 도착할 때 살짝 튕겨 앉는다
     · 내가 옮겨서 교차가 0이 된 실은 반짝이며 가운데로 오므라들어 사라지고 그 두 구멍이 빈다
     · 같은 수로 같이 풀린 다른 실은 판에 반짝이며 남아, 톡 눌러 직접 마저 풀게 한다
     · 실이 다 사라지면 판이 빈 채로 CLEAR
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var cv, ctx, wrap, stageWrap;
  var elHudStage, elHudChapter, elHudCross, elHudMoves, elHudCrossWrap, elTip, elToast, elLive, elPill;
  var elModeBtn, elModeName, elModeDot;
  var btnList, btnHint, btnUndo, btnRestart, btnSound, hintCount, undoCount;
  var sheet, sheetScrim, sheetList, chapterStrip, clearCount, btnCloseSheet, sheetTotal;
  var clearScrim, clearStage, clearStars, clearRecord, clearShape, clearEyebrow, elPraise;
  var btnNext, btnClearAgain, btnClearList;

  var W = 0, H = 0, dpr = 1, k = 1;
  var px = 0, py = 0, pw = 0, ph = 0;   /* 나무 쟁반(판) 사각형 */
  var gx = 0, gy = 0;                    /* 판 좌표 → 화면 좌표 */
  var paper = null;
  var BOARD_SIG = 'tu400-20261214a';
  var DATA_V = '20261214c';      /* 판 데이터는 그대로라 그대로 둔다 (필요할 때만 올린다) */
  var DATA_LOADING = {};
  var DATA_TRIED = {};

  var HINT_MAX = 3, UNDO_MAX = 3;
  var LEAVE_MS = 280;        /* 풀린 실이 사라지는 시간 */
  var CASCADE_GAP = 300;     /* 한 실이 사라진 뒤, 그 실 때문에 새로 풀린 실을 확인하는 간격 */
  var TAU = Math.PI * 2;

  var S = {
    mode: 'easy', n: 1, stage: null,
    ends: [], bows: [],
    polys: [], total: 0, pts: [], ropeCross: [],
    moves: 0, sel: -1, drag: null, anim: null,
    undo: [], undoLeft: UNDO_MAX, hintsLeft: HINT_MAX,
    cleared: false, clearAt: 0, clearShown: false, flash: 0,
    parts: [], hint: null, muted: false,
    moved: [],                       /* 이번 수에서 직접 옮긴 실 번호 (거둘 실을 고를 때만 쓴다) */
    leaving: [], cascade: null, leaveMs: LEAVE_MS,
    ropeW: 26, par: 6, sheetOpen: false, sheetMode: 0,
    lastSfx: 0
  };

  var dirty = true;
  var hintSeq = 0;

  /* ---------------------------------------------------------- 작은 도구 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowMs() { return performance.now(); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeBack(t) {
    var c1 = 2.0, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function hex2rgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function shade(hex, amt) {
    var c = hex2rgb(hex), i, out = '#';
    for (i = 0; i < 3; i++) {
      var v = amt >= 0 ? c[i] + (255 - c[i]) * amt : c[i] * (1 + amt);
      var s = Math.round(clamp(v, 0, 255)).toString(16);
      out += s.length < 2 ? '0' + s : s;
    }
    return out;
  }
  function rgba(hex, a) {
    var c = hex2rgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function toast(msg) {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { elToast.classList.remove('show'); }, 1900);
  }
  function announce(msg) { if (elLive) elLive.textContent = msg; }
  function flashPill(text, tone) {
    if (!elPill) return;
    elPill.textContent = text;
    elPill.classList.toggle('go', tone === 'go');
    elPill.classList.add('show');
    clearTimeout(flashPill._t);
    flashPill._t = setTimeout(function () { elPill.classList.remove('show'); }, 1500);
  }

  /* ---------------------------------------------------------- 판 크기
     판은 세로로 긴 나무 쟁반이다. 구멍(실끝)이 놓인 사각형만 재서 그 사각형이
     쟁반 안에 꽉 차도록 맞춘다 — 판마다 구멍 자리가 달라도 크기가 들쭉날쭉하지 않다. */
  function layout() {
    if (!wrap) return;
    var r = wrap.getBoundingClientRect();
    if (r.width < 40 || r.height < 40) return;
    W = Math.max(200, Math.round(r.width));
    H = Math.max(200, Math.round(r.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    var padX = clamp(W * 0.024, 6, 14);
    var padY = clamp(H * 0.014, 4, 12);
    pw = W - padX * 2;
    ph = Math.min(H - padY * 2, pw * 1.15);
    ph = Math.max(ph, pw * 0.9);
    px = (W - pw) / 2;
    py = (H - ph) / 2 - 2;

    cv.width = Math.round(W * dpr);
    cv.height = Math.round(H * dpr);
    makePaper();
    fitBoard();
    dirty = true;
  }

  /* 구멍들이 놓인 사각형을 쟁반 가운데에 맞춘다 */
  var MARGIN_U = 38;          /* 실 두께·교차 표시가 삐져나갈 여유 (판 좌표) */
  function fitBoard() {
    if (!S.stage) { k = (pw - 24) / 1000; gx = px + 12; gy = py + 12; return; }
    var pegs = S.stage.pegs, i;
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (i = 0; i < pegs.length; i++) {
      if (pegs[i].x < minX) minX = pegs[i].x;
      if (pegs[i].x > maxX) maxX = pegs[i].x;
      if (pegs[i].y < minY) minY = pegs[i].y;
      if (pegs[i].y > maxY) maxY = pegs[i].y;
    }
    var spanX = (maxX - minX) + MARGIN_U * 2;
    var spanY = (maxY - minY) + MARGIN_U * 2;
    var inset = 10;
    k = Math.min((pw - inset * 2) / spanX, (ph - inset * 2) / spanY);
    gx = px + pw / 2 - (minX + maxX) / 2 * k;
    gy = py + ph / 2 - (minY + maxY) / 2 * k;
    dirty = true;
  }

  function roundRect(g, x, y, w, h, r) {
    g.beginPath();
    g.moveTo(x + r, y);
    g.arcTo(x + w, y, x + w, y + h, r);
    g.arcTo(x + w, y + h, x, y + h, r);
    g.arcTo(x, y + h, x, y, r);
    g.arcTo(x, y, x + w, y, r);
    g.closePath();
  }

  /* 보드 바탕은 한 번만 그려 둔다 (매 프레임 그리면 폰이 뜨거워진다) */
  function makePaper() {
    paper = document.createElement('canvas');
    paper.width = Math.round(W * dpr);
    paper.height = Math.round(H * dpr);
    var g = paper.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    var rad = Math.min(pw, ph) * 0.05;

    /* 나무 테두리 */
    g.save();
    g.shadowColor = 'rgba(126,92,54,.24)';
    g.shadowBlur = 18;
    g.shadowOffsetY = 6;
    roundRect(g, px, py, pw, ph, rad);
    var wood = g.createLinearGradient(px, py, px + pw, py + ph);
    wood.addColorStop(0, '#F0E4CE');
    wood.addColorStop(0.4, '#E8D8BB');
    wood.addColorStop(0.72, '#EFE1C9');
    wood.addColorStop(1, '#DBC6A6');
    g.fillStyle = wood;
    g.fill();
    g.restore();

    /* 나뭇결 */
    g.save();
    roundRect(g, px, py, pw, ph, rad);
    g.clip();
    for (var i = 0; i < 30; i++) {
      var yy = py + ph * (i / 30) + Math.sin(i * 2.3) * 3;
      g.beginPath();
      g.moveTo(px, yy);
      g.bezierCurveTo(px + pw * 0.3, yy + 4, px + pw * 0.7, yy - 4, px + pw, yy + 1);
      g.strokeStyle = 'rgba(150,112,66,' + (0.05 + (i % 3) * 0.012) + ')';
      g.lineWidth = 1.1;
      g.stroke();
    }
    g.restore();

    /* 리넨 천 */
    var inset = Math.min(pw, ph) * 0.032;
    var ix = px + inset, iy = py + inset, iw = pw - inset * 2, ih = ph - inset * 2;
    var irad = rad * 0.8;
    g.save();
    roundRect(g, ix, iy, iw, ih, irad);
    var cloth = g.createLinearGradient(ix, iy, ix + iw * 0.4, iy + ih);
    cloth.addColorStop(0, '#FCF8F1');
    cloth.addColorStop(0.5, '#F8F2E7');
    cloth.addColorStop(1, '#F1E9DA');
    g.fillStyle = cloth;
    g.fill();
    g.clip();

    /* 실 한 올 한 올 — 아주 옅은 결 */
    for (var f = 0; f < 1100; f++) {
      var fx = ix + Math.random() * iw;
      var fy = iy + Math.random() * ih;
      var l = 2 + Math.random() * 6;
      g.strokeStyle = 'rgba(168,146,112,' + (0.018 + Math.random() * 0.03) + ')';
      g.lineWidth = 0.8;
      g.beginPath();
      if (Math.random() < 0.5) { g.moveTo(fx, fy); g.lineTo(fx + l, fy); }
      else { g.moveTo(fx, fy); g.lineTo(fx, fy + l); }
      g.stroke();
    }

    /* 천이 살짝 들어앉은 안쪽 그늘 */
    g.shadowColor = 'rgba(120,88,52,.22)';
    g.shadowBlur = 20;
    g.shadowOffsetY = 3;
    g.lineWidth = 12;
    g.strokeStyle = 'rgba(255,255,255,.001)';
    roundRect(g, ix + 5, iy + 5, iw - 10, ih - 10, irad);
    g.stroke();

    var vig = g.createRadialGradient(ix + iw / 2, iy + ih * 0.42, iw * 0.22,
                                     ix + iw / 2, iy + ih / 2, iw * 0.8);
    vig.addColorStop(0, 'rgba(255,255,255,0)');
    vig.addColorStop(1, 'rgba(158,130,92,.12)');
    g.fillStyle = vig;
    g.fillRect(ix, iy, iw, ih);
    g.restore();
  }

  /* ---------------------------------------------------------- 실 좌표 */
  function pegAt(i) { return S.stage.pegs[i]; }

  /* 실끝 자리가 -1 이면 이미 풀려서 사라진 실이다 */
  function ropeLive(i) { return S.ends[2 * i] >= 0 && S.ends[2 * i + 1] >= 0; }
  function liveRopes() {
    var n = S.ends.length >> 1, c = 0;
    for (var i = 0; i < n; i++) if (ropeLive(i)) c++;
    return c;
  }
  function clearedRopes() {
    var n = S.ends.length >> 1, out = [];
    for (var i = 0; i < n; i++) if (S.ends[2 * i] < 0) out.push(i);
    return out;
  }
  function vanishing() { return !!(S.cascade || S.leaving.length); }

  /* 교차 0인 살아 있는 실 하나 (반짝이며 거두기를 기다리는 실) — 없으면 -1 */
  function freeRopeAt() {
    var n = S.ends.length >> 1;
    for (var i = 0; i < n; i++) if (ropeLive(i) && S.ropeCross[i] === 0) return i;
    return -1;
  }

  function posOf(slot) {
    if (S.drag && S.drag.slot === slot) return S.drag.pt;
    if (S.anim && S.anim.map[slot]) {
      var it = S.anim.map[slot];
      var t = clamp((nowMs() - S.anim.t0) / S.anim.dur, 0, 1);
      var e = easeBack(t);
      var a = pegAt(it.from), b = pegAt(it.to);
      return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e };
    }
    return pegAt(S.ends[slot]);
  }

  function polyOf(i) {
    return TUGen.ropePts(posOf(2 * i), posOf(2 * i + 1), S.bows[i] || 0);
  }

  function compute(quiet) {
    if (!S.stage) return;
    var n = S.ends.length >> 1, i;
    S.polys = new Array(n);
    for (i = 0; i < n; i++) S.polys[i] = ropeLive(i) ? polyOf(i) : null;
    var res = TUGen.countPolys(S.polys, true);
    S.total = res.total;
    S.pts = res.pts;
    S.ropeCross = res.per;
    updateHud();
    dirty = true;
  }

  function updateHud() {
    if (!S.stage) return;
    var mode = TUGen.MODES[TUGen.modeIndex(S.mode)];
    elHudStage.textContent = S.n;
    elHudChapter.textContent = TUGen.SHAPE_NAME[S.stage.shape] || '';
    elHudCross.textContent = S.total;
    if (elHudCrossWrap) elHudCrossWrap.classList.toggle('zero', S.total === 0);
    elHudMoves.textContent = S.moves;
    if (elModeName) elModeName.textContent = mode.name;
    if (elModeBtn) {
      elModeBtn.dataset.mode = mode.id;
      elModeBtn.setAttribute('aria-label', mode.name + ' 모드 · 스테이지 ' + S.n + ' / ' + TUGen.TOTAL + ' — 탭하여 모드 바꾸기');
    }
    if (elModeDot) elModeDot.style.background = mode.accent;
    btnUndo.disabled = S.undo.length === 0 || S.undoLeft <= 0;
    btnHint.disabled = S.hintsLeft <= 0 || S.cleared || vanishing();
    if (hintCount) hintCount.textContent = S.hintsLeft;
    if (undoCount) undoCount.textContent = S.undoLeft;
    btnHint.classList.toggle('out', S.hintsLeft <= 0);
    btnUndo.classList.toggle('out', S.undoLeft <= 0);
  }

  /* ---------------------------------------------------------- 그리기 */
  function toUnit(sx, sy) { return { x: (sx - gx) / k, y: (sy - gy) / k }; }

  var holeGrad = null, holeWall = null;

  function buildPegGradients() {
    var r = 15;
    /* 구멍 — 위쪽(빛이 드는 반대편)은 어둡고, 아래쪽 안쪽 벽은 빛을 받아 밝다 */
    holeGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.36, r * 0.15, r * 0.1, r * 0.12, r * 1.05);
    holeGrad.addColorStop(0, '#4a3927');
    holeGrad.addColorStop(0.6, '#5b4632');
    holeGrad.addColorStop(1, '#6a5440');
    holeWall = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 1.6);
    holeWall.addColorStop(0, 'rgba(88,66,44,.16)');
    holeWall.addColorStop(1, 'rgba(88,66,44,0)');
  }

  function drawRope(g, i, opts) {
    var pts = S.polys[i];
    if (!pts) return;
    var hex = TUGen.ROPE_INK[i % TUGen.ROPE_INK.length];
    var free = S.ropeCross[i] === 0;
    var w = S.ropeW * (free ? 1.02 : 1);
    var dim = opts && opts.dim ? 0.55 : 1;

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';

    /* 그림자 — 실이 천 위에 살짝 떠 보이게 */
    g.save();
    g.translate(0, w * 0.26);
    g.strokeStyle = 'rgba(104,78,48,' + (0.16 * dim) + ')';
    g.lineWidth = w * 1.02;
    pathPts(g, pts);
    g.stroke();
    g.restore();

    /* 실 몸통 — 바깥은 조금 진하게, 안쪽은 밝게 (둥근 실 느낌) */
    g.strokeStyle = shade(hex, free ? -0.05 : -0.14);
    g.globalAlpha = dim;
    g.lineWidth = w;
    pathPts(g, pts);
    g.stroke();

    g.strokeStyle = shade(hex, free ? 0.16 : 0.05);
    g.lineWidth = w * 0.66;
    pathPts(g, pts);
    g.stroke();

    /* 꼬임 — 실이 꼬여 있는 결 */
    var total = pts.length;
    var step = Math.max(2, Math.round(w * 0.94));
    var tphase = (nowMs() / 9000) % 1;
    g.strokeStyle = rgba(shade(hex, -0.32), 0.30 * dim);
    g.lineWidth = w * 0.19;
    g.beginPath();
    for (var q = 0, acc = 0; q < total - 1; q++) {
      var a = pts[q], b = pts[q + 1];
      var seg = Math.hypot(b.x - a.x, b.y - a.y);
      acc += seg;
      if (seg < 0.001) continue;
      var nx = -(b.y - a.y) / seg, ny = (b.x - a.x) / seg;
      var tx = (b.x - a.x) / seg, ty = (b.y - a.y) / seg;
      while (acc >= step) {
        acc -= step;
        var cx = a.x + (b.x - a.x) * (1 - acc / seg);
        var cy = a.y + (b.y - a.y) * (1 - acc / seg);
        var hw = w * 0.44, sl = w * 0.30;
        g.moveTo(cx + nx * hw + tx * sl, cy + ny * hw + ty * sl);
        g.lineTo(cx - nx * hw - tx * sl, cy - ny * hw - ty * sl);
      }
    }
    g.stroke();

    /* 윤기 — 가운데를 따라가는 밝은 선 */
    g.strokeStyle = 'rgba(255,255,255,' + (free ? 0.42 : 0.26) + ')';
    g.lineWidth = w * 0.18;
    pathPts(g, pts);
    g.stroke();

    if (free) {
      /* 다 풀린 실은 아주 옅은 빛을 두르고, 톡 누르면 거둘 수 있게 은은하게 반짝인다 */
      var gl = 0.72 + 0.28 * Math.sin(nowMs() / 430 + i * 1.3);
      g.strokeStyle = rgba(shade(hex, 0.35), 0.16 + 0.14 * gl);
      g.lineWidth = w * 1.5;
      pathPts(g, pts);
      g.stroke();
      g.strokeStyle = rgba(shade(hex, 0.2), 0.38 + 0.24 * gl);
      g.lineWidth = w * 0.9;
      pathPts(g, pts);
      g.stroke();
      /* 실 위를 흘러가는 작은 반짝임 셋 */
      var last = pts.length - 1;
      for (var tw = 0; tw < 3; tw++) {
        var u = (nowMs() / 2600 + tw / 3 + i * 0.11) % 1;
        var pp = pts[Math.round(u * last)];
        var lift = 0.45 + 0.55 * Math.sin(nowMs() / 300 + tw * 2.1);
        g.beginPath();
        g.arc(pp.x, pp.y, 2.1 + 1.7 * lift, 0, TAU);
        g.fillStyle = 'rgba(255,255,255,' + (0.30 + 0.5 * lift) + ')';
        g.fill();
      }
    }

    g.globalAlpha = 1;
    g.restore();
  }

  function pathPts(g, pts) {
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) g.lineTo(pts[i].x, pts[i].y);
  }

  /* 곡선의 a~b 토막만 — 사라지는 실이 가운데로 오므라들 때 */
  function pathRange(g, pts, a, b) {
    g.beginPath();
    g.moveTo(pts[a].x, pts[a].y);
    for (var q = a + 1; q <= b; q++) g.lineTo(pts[q].x, pts[q].y);
  }

  function drawCrossMarks(g, t) {
    if (!S.pts || !S.pts.length) return;
    /* 교차가 아주 많으면 표시를 조금 작게 — 판이 빨간 점으로 덮이지 않게 */
    var n = S.pts.length;
    var s = n > 55 ? 0.66 : (n > 36 ? 0.78 : (n > 20 ? 0.9 : 1));
    var halo = 27 * s, mid = 17 * s, ring = 9.4 * s, core = 4.4 * s;
    for (var i = 0; i < n; i++) {
      var p = S.pts[i];
      var pulse = 0.7 + 0.3 * Math.sin(t / 620 + i * 1.7);
      g.beginPath(); g.arc(p.x, p.y, halo, 0, TAU);
      g.fillStyle = 'rgba(228,104,92,' + (0.09 * pulse) + ')';
      g.fill();
      g.beginPath(); g.arc(p.x, p.y, mid, 0, TAU);
      g.fillStyle = 'rgba(228,104,92,' + (0.15 * pulse) + ')';
      g.fill();
      g.beginPath(); g.arc(p.x, p.y, ring, 0, TAU);
      g.fillStyle = 'rgba(226,88,78,' + (0.30 * pulse) + ')';
      g.fill();
      g.beginPath(); g.arc(p.x, p.y, ring, 0, TAU);
      g.strokeStyle = 'rgba(214,74,64,' + (0.34 * pulse) + ')';
      g.lineWidth = 1.6 * s;
      g.stroke();
      g.beginPath(); g.arc(p.x, p.y, core, 0, TAU);
      g.fillStyle = 'rgba(236,110,98,' + (0.75 * pulse) + ')';
      g.fill();
      g.beginPath(); g.arc(p.x - 0.8 * s, p.y - 0.9 * s, 1.7 * s, 0, TAU);
      g.fillStyle = 'rgba(255,244,238,' + (0.95 * pulse) + ')';
      g.fill();
    }
  }

  function drawPeg(g, idx, opts) {
    var p = S.stage.pegs[idx];
    var occupied = S.ends.indexOf(idx) >= 0;
    var r = 15;

    g.save();
    g.translate(p.x, p.y);

    /* 구멍 둘레의 옅은 그늘 — 천이 살짝 눌린 느낌 */
    g.beginPath(); g.arc(0, 0, r * 1.75, 0, TAU);
    g.fillStyle = holeWall;
    g.fill();

    /* 구멍 */
    g.beginPath(); g.arc(0, 0, r, 0, TAU);
    g.fillStyle = holeGrad;
    g.fill();

    /* 구멍 위쪽 안쪽 벽의 그늘 — 파인 느낌의 핵심 */
    g.beginPath();
    g.arc(0, 0, r * 0.92, Math.PI * 1.16, Math.PI * 1.86);
    g.strokeStyle = 'rgba(38,26,16,.5)';
    g.lineWidth = r * 0.26;
    g.stroke();

    /* 구멍 아래 바깥 테에 맺히는 빛 */
    g.beginPath();
    g.arc(0, 0, r * 1.05, Math.PI * 0.12, Math.PI * 0.88);
    g.strokeStyle = 'rgba(255,251,240,.55)';
    g.lineWidth = 1.3;
    g.stroke();

    /* 테두리 — 위는 어둡고 아래는 밝게 */
    g.beginPath();
    g.arc(0, 0, r, Math.PI * 0.95, Math.PI * 2.05);
    g.strokeStyle = 'rgba(70,50,32,.55)';
    g.lineWidth = 1.6;
    g.stroke();

    if (opts && opts.ring) {
      g.beginPath(); g.arc(0, 0, r * 2.0, 0, TAU);
      g.strokeStyle = opts.ring;
      g.lineWidth = 3.6;
      g.stroke();
      g.beginPath(); g.arc(0, 0, r * 2.0, 0, TAU);
      g.strokeStyle = rgba('#ffffff', 0.5);
      g.lineWidth = 1.2;
      g.stroke();
    }
    g.restore();
  }

  function drawParts(g) {
    for (var i = 0; i < S.parts.length; i++) {
      var p = S.parts[i];
      var a = clamp(p.life / p.max, 0, 1);
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.globalAlpha = a;
      if (p.kind === 'star') {
        var r = p.size * (0.6 + 0.4 * a);
        g.fillStyle = p.hex;
        g.beginPath();
        g.moveTo(0, -r * 1.9);
        g.quadraticCurveTo(r * 0.3, -r * 0.3, r * 1.9, 0);
        g.quadraticCurveTo(r * 0.3, r * 0.3, 0, r * 1.9);
        g.quadraticCurveTo(-r * 0.3, r * 0.3, -r * 1.9, 0);
        g.quadraticCurveTo(-r * 0.3, -r * 0.3, 0, -r * 1.9);
        g.fill();
      } else {
        g.beginPath();
        g.arc(0, 0, p.size * a, 0, TAU);
        g.fillStyle = p.hex;
        g.fill();
      }
      g.restore();
    }
    g.globalAlpha = 1;
  }

  function paint(t) {
    if (!S.stage) {
      if (ctx) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
      }
      return;
    }
    var g = ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (paper) g.drawImage(paper, 0, 0, W, H);

    g.save();
    var cInset = Math.min(pw, ph) * 0.032 - 1;
    roundRect(g, px + cInset, py + cInset, pw - cInset * 2, ph - cInset * 2, Math.min(pw, ph) * 0.04);
    g.clip();
    g.translate(gx, gy);
    g.scale(k, k);

    var i, n = S.ends.length >> 1;
    var dragging = !!(S.drag && S.drag.active);

    /* 실 — 겹칠 때 위아래가 보이도록 순서대로 */
    for (i = 0; i < n; i++) {
      if (!S.polys[i]) continue;
      if (dragging && S.drag.slot >> 1 === i) continue;
      drawRope(g, i, { dim: 1 });
    }

    /* 풀려서 사라지는 중인 실 — 오므라들며 밝아졌다 사라진다 */
    for (i = 0; i < S.leaving.length; i++) {
      var lv = S.leaving[i];
      drawVanish(g, lv, clamp((t - lv.t0) / lv.dur, 0, 1));
    }

    if (!dragging) drawCrossMarks(g, t);

    /* 구멍 — 실이 구멍 속으로 들어가는 것처럼 구멍을 나중에 그린다 */
    for (i = 0; i < S.stage.pegs.length; i++) drawPeg(g, i, null);

    /* 고른 실끝 · 끌어다 놓을 자리 */
    var selHex = null;
    if (S.sel >= 0 && S.stage) {
      selHex = TUGen.ROPE_INK[(S.sel >> 1) % TUGen.ROPE_INK.length];
      drawPeg(g, S.ends[S.sel], { ring: selHex });
    }
    if (S.hint) {
      var pulse = 0.6 + 0.4 * Math.sin((nowMs() - S.hint.t0) / 180);
      g.globalAlpha = pulse;
      if (S.hint.rope != null) {
        /* 반짝이는 실을 거두라고 알린다 — 그 실의 두 구멍에 고리를 둔다 */
        var hr = S.hint.rope, hx = TUGen.ROPE_INK[hr % TUGen.ROPE_INK.length];
        for (var hq = 0; hq < 2; hq++) {
          var hpp = S.stage.pegs[S.ends[2 * hr + hq]];
          if (!hpp) continue;
          g.save();
          g.translate(hpp.x, hpp.y);
          for (var rr = 0; rr < 2; rr++) {
            g.beginPath(); g.arc(0, 0, 30 + rr * 10, 0, TAU);
            g.strokeStyle = rr ? 'rgba(124,99,232,.35)' : '#7C63E8';
            g.lineWidth = rr ? 2 : 3.4;
            g.stroke();
          }
          g.beginPath(); g.arc(0, 0, 13, 0, TAU);
          g.strokeStyle = rgba(shade(hx, 0.2), 0.85);
          g.lineWidth = 3;
          g.stroke();
          g.restore();
        }
        g.globalAlpha = 1;
      } else {
        var hp = S.hint.to;
        g.save();
        g.translate(S.stage.pegs[hp].x, S.stage.pegs[hp].y);
        g.beginPath(); g.arc(0, 0, 30, 0, TAU);
        g.strokeStyle = '#7C63E8';
        g.lineWidth = 3.4;
        g.stroke();
        g.beginPath(); g.arc(0, 0, 40, 0, TAU);
        g.strokeStyle = 'rgba(124,99,232,.35)';
        g.lineWidth = 2;
        g.stroke();
        g.restore();
        g.globalAlpha = 1;
      }
    }
    if (S.drag && S.drag.active) {
      if (S.drag.peg >= 0) {
        var target = S.drag.peg;
        var isSwap = S.ends.indexOf(target) >= 0;
        g.save();
        g.translate(S.stage.pegs[target].x, S.stage.pegs[target].y);
        g.setLineDash([7, 6]);
        g.beginPath(); g.arc(0, 0, 26, 0, TAU);
        g.strokeStyle = isSwap ? '#D98A3C' : selHex;
        g.lineWidth = 3.2;
        g.stroke();
        g.setLineDash([]);
        if (isSwap) {
          g.beginPath(); g.arc(0, 0, 34, 0, TAU);
          g.strokeStyle = 'rgba(217,138,60,.35)';
          g.lineWidth = 2;
          g.stroke();
        }
        g.restore();
      }
      /* 손가락에 집힌 실끝 */
      var dp = S.drag.pt;
      g.save();
      g.translate(dp.x, dp.y);
      g.beginPath(); g.arc(0, 4, 17, 0, TAU);
      g.fillStyle = 'rgba(104,78,48,.18)';
      g.fill();
      g.beginPath(); g.arc(0, 0, 15, 0, TAU);
      g.fillStyle = shade(selHex, -0.05);
      g.fill();
      g.beginPath(); g.arc(-3, -4, 7, 0, TAU);
      g.fillStyle = shade(selHex, 0.28);
      g.fill();
      g.restore();
    }

    /* 집어 든 실은 맨 위에 다시 그린다 */
    if (dragging) drawRope(g, S.drag.slot >> 1, { dim: 1 });

    drawParts(g);

    /* 완성 순간의 빛무리 — 판 전체가 환해진다 */
    if (S.cleared && S.flash > 0) {
      g.globalAlpha = S.flash * 0.55;
      var fg = g.createRadialGradient(500, 500, 40, 500, 500, 640);
      fg.addColorStop(0, 'rgba(255,255,255,.95)');
      fg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fg;
      g.fillRect(0, 0, 1100, 1100);
      g.globalAlpha = 1;
    }
    g.restore();
  }

  /* ---------------------------------------------------------- 빛 · 반짝임 */
  function spawnVanish(pts, ink) {
    if (!pts || pts.length < 3) return;
    var hex = shade(ink, 0.25);
    for (var s = 0; s < 4; s++) {
      var at = pts[Math.round((s + 0.5) / 4 * (pts.length - 1))];
      for (var q = 0; q < 5; q++) {
        var a = Math.random() * TAU;
        var sp = 14 + Math.random() * 46;
        S.parts.push({
          x: at.x, y: at.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 14,
          life: 340 + Math.random() * 320, max: 660, rot: Math.random() * TAU,
          size: 4 + Math.random() * 6, hex: q % 3 === 0 ? '#FFFFFF' : hex,
          kind: q % 2 ? 'star' : 'dot'
        });
      }
    }
  }

  function burstSparkles() {
    if (!S.stage) return;
    var pegs = S.stage.pegs;
    for (var q = 0; q < 30; q++) {
      var from = pegs[Math.floor(Math.random() * pegs.length)];
      var a = Math.random() * TAU;
      var sp = 26 + Math.random() * 70;
      S.parts.push({
        x: from.x, y: from.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 22,
        life: 420 + Math.random() * 420, max: 860, rot: Math.random() * TAU,
        size: 5 + Math.random() * 7, hex: q % 4 === 0 ? '#FFFFFF' : TUGen.ROPE_INK[q % TUGen.ROPE_INK.length],
        kind: q % 2 ? 'star' : 'dot'
      });
    }
  }

  /* 풀려서 사라지는 실 — 양 끝이 가운데로 오므라들며 밝아졌다 사라진다 */
  function drawVanish(g, lv, p) {
    var pts = lv.pts;
    if (!pts || pts.length < 3) return;
    var last = pts.length - 1;
    var cut = Math.round(p * last * 0.5);
    var a = cut, b = last - cut;
    if (b - a < 1) return;
    var w = S.ropeW * (1 - 0.35 * p);
    var alpha = Math.min(1, (1 - p) * 1.9);      /* 앞쪽은 진하게, 마지막에 스러진다 */
    var hex = lv.ink;

    g.save();
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.translate(0, -9 * p);            /* 살짝 떠오르며 */

    g.globalAlpha = alpha * 0.3;
    g.strokeStyle = shade(hex, -0.18);
    g.lineWidth = w * 1.14;
    pathRange(g, pts, a, b);
    g.stroke();

    g.globalAlpha = alpha;
    g.strokeStyle = shade(hex, 0.1);
    g.lineWidth = w;
    pathRange(g, pts, a, b);
    g.stroke();

    /* 사라지기 직전의 하얀 빛 */
    if (p < 0.5) {
      g.globalAlpha = (1 - p / 0.5) * 0.85;
      g.strokeStyle = '#FFFFFF';
      g.lineWidth = w * 0.6;
      pathRange(g, pts, a, b);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
  }

  function stepParts(dt) {
    if (!S.parts.length) return false;
    for (var i = S.parts.length - 1; i >= 0; i--) {
      var p = S.parts[i];
      p.life -= dt;
      p.x += p.vx * dt * 0.001;
      p.y += p.vy * dt * 0.001;
      p.vy += 26 * dt * 0.001;
      p.vx *= 0.985;
      p.rot += dt * 0.0016;
      if (p.life <= 0) S.parts.splice(i, 1);
    }
    return true;
  }

  /* ---------------------------------------------------------- 판 열기 */
  function hasModeData(mode) {
    return !!(window.TU_STAGES && window.TU_STAGES[mode] && window.TU_STAGES[mode].length);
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

  function sameEnds(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    var x = a.slice().sort(), y = b.slice().sort();
    for (var i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
    return true;
  }

  /* 저장된 실끝이 이 판의 구멍을 쓰는지 — 사라진 실(-1)이 섞여 있어도 된다 */
  function endsFit(stageEnds, keep) {
    if (!keep || keep.length !== stageEnds.length) return false;
    var pool = {}, used = {}, i, v;
    for (i = 0; i < stageEnds.length; i++) pool[stageEnds[i]] = 1;
    for (i = 0; i < keep.length; i++) {
      v = keep[i];
      if (typeof v !== 'number' || v < -1 || v >= 1000) return false;
      if (v < 0) continue;                    /* 풀려서 사라진 실 */
      if (!pool[v] || used[v]) return false;
      used[v] = 1;
    }
    return true;
  }

  function loadStage(n, keep, mode) {
    var want = mode || S.mode;
    n = clamp(n, 1, TUGen.TOTAL);

    if (!hasModeData(want) && !DATA_TRIED[want]) {
      DATA_TRIED[want] = true;
      elTip.classList.remove('gone');
      elTip.textContent = '판을 준비하는 중…';
      ensureModeData(want, function () { loadStage(n, keep, want); });
      return;
    }

    var st = TUGen.getStage(want, n);
    if (!st) {
      elTip.classList.remove('gone');
      elTip.textContent = '판을 불러오지 못했어요 — 잠시 뒤 다시 열어 주세요';
      return;
    }

    S.mode = want;
    S.n = n;
    S.stage = st;
    S.ends = st.ends.slice();
    S.bows = st.bows;
    S.sel = -1;
    S.drag = null;
    S.anim = null;
    S.undo = [];
    S.undoLeft = UNDO_MAX;
    S.hintsLeft = HINT_MAX;
    S.moves = 0;
    S.cleared = false;
    S.clearAt = 0;
    S.clearShown = false;
    S.flash = 0;
    S.hint = null;
    S.parts.length = 0;
    S.moved = [];
    S.leaving.length = 0;
    S.cascade = null;
    S.swapHinted = false;
    S.ropeW = clamp(900 / st.pegs.length * 0.92, 19, 27);
    fitBoard();

    var wrong = 0;
    for (var i = 0; i < st.target.length; i++) if (st.ends[i] !== st.target[i]) wrong++;
    S.par = Math.max(3, wrong);

    if (keep && keep.board === BOARD_SIG && keep.mode === S.mode && keep.n === S.n &&
        endsFit(st.ends, keep.ends)) {
      S.ends = keep.ends.slice();
      S.moves = keep.moves || 0;
      S.hintsLeft = clamp(typeof keep.hintsLeft === 'number' ? keep.hintsLeft : HINT_MAX, 0, HINT_MAX);
      S.undoLeft = clamp(typeof keep.undoLeft === 'number' ? keep.undoLeft : UNDO_MAX, 0, UNDO_MAX);
    }

    S.ropeCross = [];
    S.polys = [];
    compute(true);

    if (!buildPegGradients.done) { buildPegGradients(); buildPegGradients.done = true; }
    /* 시작부터 교차 0인 실은 여기서는 사라지지 않는다 — 반짝이며 알려만 준다 */
    var freeNow = 0;
    for (var fi = 0; fi < S.ends.length >> 1; fi++) {
      if (ropeLive(fi) && S.ropeCross[fi] === 0) freeNow++;
    }
    elTip.textContent = freeNow
      ? '반짝이는 실은 이미 풀린 실이에요 — 톡 누르면 사라져요'
      : '실끝을 잡아 빈 구멍으로 옮기세요';
    elTip.classList.toggle('gone', S.moves > 0);
    closeClear();
    saveProgress();
    dirty = true;
  }

  function saveProgress() {
    if (!S.stage) return;
    var s = TUStore.get();
    var m = TUStore.mode(S.mode);
    m.current = S.n;
    m.unlocked = Math.max(m.unlocked || 1, S.n);
    s.mode = S.mode;
    s.inProgress = {
      mode: S.mode, n: S.n, ends: S.ends.slice(), moves: S.moves,
      cleared: clearedRopes(),
      hintsLeft: S.hintsLeft, undoLeft: S.undoLeft, board: BOARD_SIG
    };
    TUStore.save(s);
  }

  /* ---------------------------------------------------------- 한 수 */
  function snapshot() {
    S.undo.push({ ends: S.ends.slice(), moves: S.moves });
    if (S.undo.length > 40) S.undo.shift();
  }

  function startAnim(items) {
    var map = {}, i;
    for (i = 0; i < items.length; i++) map[items[i].slot] = items[i];
    S.anim = { t0: nowMs(), dur: 250, map: map, items: items, done: false };
  }

  function applyMove(slot, toPeg, swapSlot, opts) {
    if (!S.stage || S.cleared) return false;
    if (vanishing()) return false;                 /* 실이 사라지는 동안은 새 수를 받지 않는다 */
    if (slot < 0 || slot >= S.ends.length || S.ends[slot] < 0) return false;
    var fromPeg = S.ends[slot];
    if (toPeg === fromPeg) return false;
    if (toPeg < 0 || toPeg >= S.stage.pegs.length) return false;
    if (swapSlot >= 0 && (swapSlot >> 1) === (slot >> 1)) return false;   /* 같은 실의 반대쪽 끝과는 맞바꾸지 않는다 */

    /* 이미 풀린 실은 옮기지 않고 거둔다 — 마지막 한 가닥을 직접 마무리하는 길 */
    if (S.ropeCross[slot >> 1] === 0) return collectFreeRope(slot >> 1);
    /* 반짝이는 실의 구멍으로 맞바꾸기는 막는다 — 먼저 톡 눌러 거둬야 그 구멍이 빈다 */
    if (swapSlot >= 0 && S.ropeCross[swapSlot >> 1] === 0) {
      toast('반짝이는 실은 톡 눌러 먼저 거둬 주세요');
      return false;
    }

    snapshot();
    var items = [{ slot: slot, from: fromPeg, to: toPeg }];
    S.moved = [slot >> 1];                    /* 거둘 실은 끈 실부터 (맞바꾸기면 두 번째 실은 남긴다) */
    if (swapSlot >= 0) {
      items.push({ slot: swapSlot, from: S.ends[swapSlot], to: fromPeg });
      S.ends[swapSlot] = fromPeg;
      S.moved.push(swapSlot >> 1);
    }
    S.ends[slot] = toPeg;
    S.moves++;
    S.sel = -1;
    S.drag = null;
    S.hint = null;
    S.anim = null;
    startAnim(items);
    if (window.TUSfx) TUSfx.lift();
    elTip.classList.add('gone');
    updateHud();
    dirty = true;
    return true;
  }

  function finishAnim() {
    if (!S.anim) return;
    S.anim = null;
    compute();
    if (window.TUSfx) TUSfx.tok(S.total === 0);
    settle();
  }

  /* ---------------------------------------------------------- 풀린 실은 사라진다
     한 수가 끝나면 **그 수에서 직접 옮긴 실이 교차 0이 되었을 때만** 그 실 한
     가닥을 반짝이며 거둔다. 같이 0교차가 된 다른 실은 판에 반짝이며 남겨 둔다 —
     마지막 두 가닥이 서로 엇갈려 있을 때 한 가닥을 풀면 둘이 한꺼번에 사라져
     판이 훅 끝나 버리던 문제를 고친 것이라, 마지막 한 가닥은 플레이어가 직접
     톡 눌러 마무리한다(collectFreeRope). 직접 옮긴 실이 아직 엉켜 있으면 이번
     수에는 아무것도 거두지 않는다. 맞바꾸기로 두 실이 함께 풀려도 거두는 것은
     끈 실(옮긴 쪽) 한 가닥뿐이다. 처음 판을 열 때는 거두지 않는다 — 판에 처음
     부터 0교차인 실이 섞여 있는 판이 있어(400판 중 102판), 첫 수 전에 저절로
     사라지면 판이 제멋대로 줄어 보인다. */
  function settle() {
    if (!S.stage || S.cleared) return;
    compute();
    var pick = -1, i, moved = S.moved;
    for (i = 0; i < moved.length; i++) {
      var r = moved[i];
      if (ropeLive(r) && S.ropeCross[r] === 0) { pick = r; break; }   /* 한 수에 한 가닥만 */
    }
    S.moved = [];

    if (pick >= 0) {
      beginLeave(pick);
      if (window.TUSfx) TUSfx.vanish(1);
      /* 마지막 한 가닥이 반짝이며 남았다면, 다음에 할 일을 알려 준다 */
      var lastFree = liveRopes() === 1 && S.ropeCross[freeRopeAt()] === 0;
      flashPill(lastFree ? '✨ 마지막 한 가닥 — 톡 눌러 마저 풀어 보세요'
                         : '✨ 실 한 가닥이 풀려 사라졌어요', 'go');
      announce(lastFree ? '마지막 한 가닥이 풀려 반짝이고 있습니다. 눌러서 마무리하세요.'
                        : '실 한 가닥이 풀려 사라졌습니다. 남은 실 ' + liveRopes() + '가닥.');
      S.cascade = { at: nowMs() + CASCADE_GAP };
      updateHud();
      saveProgress();
      dirty = true;
      if (liveRopes() === 0) winNow();
      return;
    }

    S.cascade = null;
    if (liveRopes() === 0) { winNow(); return; }
    /* 직접 옮긴 실은 아직 엉켰는데 다른 실이 풀렸다 — 그 실은 판에 남겨 반짝이게 두고,
       마지막 한 가닥이면 눌러서 마무리하라고 알린다 */
    if (moved.length && liveRopes() === 1 && S.ropeCross[freeRopeAt()] === 0) {
      flashPill('✨ 마지막 한 가닥 — 톡 눌러 마저 풀어 보세요', 'go');
      announce('마지막 한 가닥이 풀려 반짝이고 있습니다. 눌러서 마무리하세요.');
    }
    updateHud();
    saveProgress();
  }

  /* 이미 풀린(교차 0) 실을 손으로 거둔다 — 그 실끝을 톡 누르거나 그 실을 옮기면
     바로 반짝이며 사라지고, 그것이 마지막 한 가닥이면 CLEAR 로 이어진다. */
  function collectFreeRope(i) {
    if (!S.stage || S.cleared || vanishing()) return false;
    if (!(i >= 0) || !ropeLive(i) || S.ropeCross[i] !== 0) return false;
    snapshot();
    S.sel = -1;
    S.drag = null;
    S.anim = null;
    S.hint = null;
    S.moved = [];
    beginLeave(i);
    S.cascade = null;
    if (window.TUSfx) TUSfx.vanish(1);
    flashPill('✨ 실 한 가닥을 풀어 냈어요', 'go');
    compute();
    updateHud();
    saveProgress();
    dirty = true;
    announce('실 한 가닥을 풀었습니다. 남은 실 ' + liveRopes() + '가닥.');
    if (liveRopes() === 0) winNow();
    return true;
  }

  /* 실 하나를 보드에서 거둔다 — 곡선은 사라지는 그림을 위해 붙들어 둔다 */
  function beginLeave(i) {
    if (!ropeLive(i)) return;
    var pts = S.polys[i];
    var ink = TUGen.ROPE_INK[i % TUGen.ROPE_INK.length];
    S.ends[2 * i] = -1;
    S.ends[2 * i + 1] = -1;
    S.polys[i] = null;
    S.leaving.push({ i: i, pts: pts, ink: ink, t0: nowMs(), dur: S.leaveMs });
    spawnVanish(pts, ink);
  }

  function winNow() {
    if (S.cleared) return;
    S.cleared = true;
    var end = nowMs(), i;
    for (i = 0; i < S.leaving.length; i++) end = Math.max(end, S.leaving[i].t0 + S.leaving[i].dur);
    S.clearAt = Math.max(nowMs() + 620, end + 140);
    S.flash = 0.95;
    burstSparkles();
    if (window.TUSfx) TUSfx.clear();
    announce('모든 실을 풀었습니다.');
    updateHud();
    saveProgress();
    dirty = true;
  }

  /* 연쇄 사라짐을 기다리지 않고 끝까지 진행 (검증용) */
  function flushCascade() {
    var guard = 0;
    while (guard++ < 40) {
      compute();
      var n = S.ends.length >> 1, freed = [], i;
      for (i = 0; i < n; i++) if (ropeLive(i) && S.ropeCross[i] === 0) freed.push(i);
      if (!freed.length) break;
      for (i = 0; i < freed.length; i++) {
        var pts = S.polys[freed[i]];
        S.ends[2 * freed[i]] = -1;
        S.ends[2 * freed[i] + 1] = -1;
        if (pts) spawnVanish(pts, TUGen.ROPE_INK[freed[i] % TUGen.ROPE_INK.length]);
      }
    }
    S.leaving.length = 0;
    S.cascade = null;
    compute();
    if (liveRopes() === 0) winNow();
    else { updateHud(); saveProgress(); }
    dirty = true;
    return { live: liveRopes(), total: S.total, moves: S.moves, cleared: S.cleared };
  }

  /* 제자리(0교차 배치)에서 이 실끝이 가야 할 구멍 */
  function hintMove() {
    if (!S.stage || S.cleared || S.hintsLeft <= 0) return null;
    return TUGen.hintFor(S.stage.pegs, S.ends, S.stage.target, S.bows);
  }

  function doHint() {
    if (!S.stage || S.cleared || vanishing()) return;
    if (S.hintsLeft <= 0) { toast('힌트를 다 썼어요 (3번)'); return; }
    var h = hintMove();
    var free = freeRopeAt();
    /* 남은 실이 모두 풀려 있거나, 옮길 자리를 찾지 못했거나, 찾은 수가 반짝이는 실을
       건드리는 수라면 — 반짝이는 실을 거두는 것이 이 판에서 할 일이다 */
    var touchesFree = !!h && (S.ropeCross[h.slot >> 1] === 0 ||
                              (h.swapSlot >= 0 && S.ropeCross[h.swapSlot >> 1] === 0));
    if (free >= 0 && (S.total === 0 || !h || touchesFree)) {
      S.hintsLeft--;
      updateHud();
      if (window.TUSfx) TUSfx.hint();
      S.hint = { rope: free, t0: nowMs() };
      var ftoken = ++hintSeq;
      setTimeout(function () {
        if (ftoken !== hintSeq || !S.stage || S.cleared || vanishing()) return;
        S.hint = null;
        if (collectFreeRope(free)) toast('풀린 실을 거뒀어요 · 힌트 ' + S.hintsLeft + '번 남았어요');
      }, 620);
      dirty = true;
      return;
    }
    if (!h) { toast('이미 다 풀렸어요'); return; }
    S.hintsLeft--;
    updateHud();
    if (window.TUSfx) TUSfx.hint();
    S.hint = { to: h.to, t0: nowMs() };
    var token = ++hintSeq;
    setTimeout(function () {
      if (token !== hintSeq || !S.stage || S.cleared || vanishing()) return;
      var h2 = hintMove();
      if (!h2) return;
      S.hint = null;
      applyMove(h2.slot, h2.to, h2.swapSlot);
      toast('실끝을 제자리로 옮겼어요 · 힌트 ' + S.hintsLeft + '번 남았어요');
      saveProgress();
    }, 620);
    dirty = true;
  }

  function undo() {
    if (!S.undo.length || S.undoLeft <= 0 || S.cleared) return;
    var snap = S.undo.pop();
    S.ends = snap.ends;
    S.moves = snap.moves;
    S.undoLeft--;
    S.sel = -1;
    S.drag = null;
    S.anim = null;
    S.hint = null;
    S.moved = [];
    S.leaving.length = 0;
    S.cascade = null;
    S.parts.length = 0;
    if (window.TUSfx) TUSfx.soft();
    compute(true);
    updateHud();
    saveProgress();
    dirty = true;
    announce('한 수 되돌렸습니다.');
  }

  function restart() {
    if (!S.stage) return;
    var st = S.stage;
    S.ends = st.ends.slice();
    S.undo = [];
    S.undoLeft = UNDO_MAX;
    S.hintsLeft = HINT_MAX;
    S.moves = 0;
    S.sel = -1;
    S.drag = null;
    S.anim = null;
    S.hint = null;
    S.moved = [];
    S.leaving.length = 0;
    S.cascade = null;
    S.parts.length = 0;
    S.cleared = false;
    S.clearAt = 0;
    S.flash = 0;
    if (window.TUSfx) TUSfx.soft();
    compute(true);
    updateHud();
    saveProgress();
    toast('이 판을 처음부터 다시 시작합니다.');
    dirty = true;
  }

  /* ---------------------------------------------------------- 완료 카드 */
  function starsFor(moves) {
    if (moves <= S.par) return 3;
    if (moves <= Math.round(S.par * 1.6)) return 2;
    return 1;
  }

  function nextMode() {
    var i = TUGen.modeIndex(S.mode) + 1;
    return i < TUGen.MODES.length ? TUGen.MODES[i] : null;
  }
  function isModeEnd() { return S.n >= TUGen.TOTAL; }

  function showClear() {
    if (S.clearShown) return;
    S.clearShown = true;
    var stars = starsFor(S.moves);
    var s = TUStore.get();
    var m = TUStore.mode(S.mode);
    var prev = m.cleared[String(S.n)];
    var best = Math.max(stars, prev ? (prev.stars || 0) : 0);
    m.cleared[String(S.n)] = { stars: best, moves: S.moves };
    m.unlocked = Math.max(m.unlocked || 1, Math.min(TUGen.TOTAL, S.n + 1));
    m.current = Math.min(TUGen.TOTAL, S.n + 1);
    s.mode = S.mode;
    s.plays = (s.plays || 0) + 1;
    s.inProgress = {
      mode: S.mode, n: m.current, ends: [], moves: 0, cleared: [],
      hintsLeft: HINT_MAX, undoLeft: UNDO_MAX, board: BOARD_SIG
    };
    TUStore.save(s);

    // 🏆 랭킹 (ranking.js) — tangle-untie
    try {
      if (window.PlayRanking) {
        PlayRanking.result('tangle-untie', TUStore.totalCleared(), { into: clearScrim.querySelector('.clear-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

    var nm = nextMode();
    clearStage.textContent = S.n;
    clearEyebrow.textContent = isModeEnd() ? (nm ? 'MODE CLEAR' : 'ALL CLEAR') : 'STAGE CLEAR';
    clearStars.innerHTML = [0, 1, 2].map(function (i) {
      return '<i class="' + (i < stars ? 'on' : '') + '"></i>';
    }).join('');
    clearRecord.textContent = '실 ' + (S.ends.length >> 1) + '가닥 · ' + S.moves + '번 만에';
    clearShape.textContent = TUGen.MODES[TUGen.modeIndex(S.mode)].name + ' · ' +
      (TUGen.SHAPE_NAME[S.stage.shape] || '') + ' 모양';
    var chBtn = clearScrim.querySelector('[data-challenge]');
    if (chBtn) {
      chBtn.setAttribute('data-challenge-text',
        '꼬인 실 풀기 ' + TUGen.MODES[TUGen.modeIndex(S.mode)].name + ' ' + S.n + '번 스테이지 · 별 ' + stars +
        '개 클리어! 실 ' + (S.ends.length >> 1) + '가닥을 ' + S.moves + '번 만에 풀었어요. 내 기록 이길 수 있어?');
    }
    elPraise.textContent = isModeEnd()
      ? (nm ? TUGen.MODES[TUGen.modeIndex(S.mode)].name + ' 모드 완료! 다음은 ' + nm.name + ' 모드예요.'
            : '네 모드 모든 판을 다 풀었어요!')
      : (stars === 3 ? '깔끔하게 다 풀었어요!' : (stars === 2 ? '잘 풀었어요!' : '풀었어요!'));
    btnNext.textContent = isModeEnd() ? (nm ? nm.name + ' 시작' : '처음부터') : '다음 스테이지';
    clearScrim.hidden = false;
    announce('스테이지 ' + S.n + ' 완료. 별 ' + stars + '개.');
    dirty = true;
  }

  function closeClear() {
    if (clearScrim) clearScrim.hidden = true;
    S.clearShown = false;
  }

  function goNext() {
    closeClear();
    if (!isModeEnd()) { loadStage(S.n + 1, null, S.mode); return; }
    var nm = nextMode();
    if (nm) loadStage(1, null, nm.id);
    else loadStage(1, null, TUGen.MODES[0].id);
  }

  /* ---------------------------------------------------------- 목록 시트 */
  function buildSheet() {
    if (chapterStrip.childElementCount) return;
    chapterStrip.innerHTML = '';
    TUGen.MODES.forEach(function (m, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chapter-btn';
      b.dataset.mode = m.id;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.innerHTML = '<i class="mode-dot" style="background:' + m.accent + '"></i>' +
        '<span class="mode-name">' + m.name + '</span><small>1–' + TUGen.TOTAL + '</small>';
      b.addEventListener('click', function () { selectMode(i); });
      chapterStrip.appendChild(b);
    });
    sheetList.innerHTML = '';
    TUGen.MODES.forEach(function (m, i) {
      var g = document.createElement('div');
      g.className = 'stage-grid';
      g.dataset.mode = m.id;
      g.hidden = i !== 0;
      sheetList.appendChild(g);
    });
  }

  function selectMode(i) {
    S.sheetMode = i;
    var btns = chapterStrip.querySelectorAll('.chapter-btn');
    for (var k2 = 0; k2 < btns.length; k2++) btns[k2].setAttribute('aria-selected', k2 === i ? 'true' : 'false');
    var grids = sheetList.querySelectorAll('.stage-grid');
    for (var g = 0; g < grids.length; g++) grids[g].hidden = g !== i;
    fillGrid(i);
    sheetList.scrollTop = 0;
    var mode = TUGen.MODES[i];
    clearCount.textContent = TUStore.clearedCount(mode.id);
    if (sheetTotal) sheetTotal.textContent = '/ ' + TUGen.TOTAL;
  }

  function fillGrid(i) {
    var mode = TUGen.MODES[i];
    var g = sheetList.querySelectorAll('.stage-grid')[i];
    if (!g) return;
    g.innerHTML = '';
    var unlocked = TUStore.mode(mode.id).unlocked || 1;
    for (var n = 1; n <= TUGen.TOTAL; n++) {
      (function (n) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'stage-btn';
        var stars = TUStore.stars(mode.id, n);
        var locked = n > unlocked;
        if (locked) b.classList.add('locked');
        else if (stars) b.classList.add('cleared');
        if (n === S.n && mode.id === S.mode) b.classList.add('current');
        b.innerHTML = '<span>' + n + '</span>' +
          '<span class="dots"><i class="' + (stars > 0 ? '' : 'off') + '"></i>' +
          '<i class="' + (stars > 1 ? '' : 'off') + '"></i>' +
          '<i class="' + (stars > 2 ? '' : 'off') + '"></i></span>';
        b.setAttribute('aria-label', mode.name + ' 스테이지 ' + n + (locked ? ' (잠김)' : '') +
          (stars ? ', 별 ' + stars + '개' : ''));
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

  function openSheet() {
    if (!S.stage) return;
    buildSheet();
    S.sheetOpen = true;
    sheet.hidden = false;
    sheetScrim.hidden = false;
    selectMode(TUGen.modeIndex(S.mode));
    announce('스테이지 목록을 열었습니다.');
  }

  function closeSheet() {
    S.sheetOpen = false;
    sheet.hidden = true;
    sheetScrim.hidden = true;
  }

  /* ---------------------------------------------------------- 입력 */
  function localPoint(e) {
    var r = cv.getBoundingClientRect();
    return toUnit(e.clientX - r.left, e.clientY - r.top);
  }

  function pegNear(pt, tol) {
    var best = -1, bd = tol * tol;
    for (var i = 0; i < S.stage.pegs.length; i++) {
      var p = S.stage.pegs[i];
      var d = (p.x - pt.x) * (p.x - pt.x) + (p.y - pt.y) * (p.y - pt.y);
      if (d <= bd) { bd = d; best = i; }
    }
    return best;
  }

  function slotAtPeg(peg) {
    for (var i = 0; i < S.ends.length; i++) if (S.ends[i] === peg) return i;
    return -1;
  }

  function onDown(e) {
    if (!S.stage || S.cleared || vanishing()) return;
    if (e.button != null && e.button !== 0) return;
    if (window.TUSfx) TUSfx.unlock();
    var p = localPoint(e);
    var peg = pegNear(p, 46);

    if (peg >= 0) {
      var slot = slotAtPeg(peg);
      /* 반짝이는(이미 풀린) 실은 한 번 톡 누르면 바로 거둔다 — 마지막 한 가닥이면 이것으로 CLEAR */
      if (slot >= 0 && S.ropeCross[slot >> 1] === 0) {
        if (window.TUSfx) TUSfx.lift();
        collectFreeRope(slot >> 1);
        e.preventDefault();
        return;
      }
      /* 다른 실끝을 골라 둔 채 다른 구멍을 누르면 옮기기 / 맞바꾸기 */
      if (S.sel >= 0 && S.sel !== slot) {
        applyMove(S.sel, peg, slot >= 0 ? slot : -1);
        saveProgress();
        e.preventDefault();
        return;
      }
      /* 실끝을 잡아 끌기 시작 */
      if (slot >= 0) {
        S.sel = slot;
        S.drag = { slot: slot, active: false, peg: -1, pt: p, start: p, moved: false };
        if (cv.setPointerCapture) { try { cv.setPointerCapture(e.pointerId); } catch (err) {} }
        if (window.TUSfx) TUSfx.lift();
        dirty = true;
        e.preventDefault();
        return;
      }
      toast('실끝을 먼저 눌러 주세요');
      return;
    }
    S.sel = -1;
    dirty = true;
  }

  function onMove(e) {
    if (!S.drag || !S.stage) return;
    var p = localPoint(e);
    var dx = (p.x - S.drag.start.x), dy = (p.y - S.drag.start.y);
    if (!S.drag.moved && Math.hypot(dx, dy) * k > 7) {
      S.drag.moved = true;
      S.drag.active = true;
    }
    if (!S.drag.active) return;
    S.drag.pt = p;
    var peg = pegNear(p, 58);
    S.drag.peg = (peg >= 0 && peg !== S.ends[S.drag.slot]) ? peg : -1;
    if (S.drag.peg >= 0 && slotAtPeg(S.drag.peg) >= 0 && !S.swapHinted) {
      S.swapHinted = true;
      flashPill('여기 놓으면 두 실끝이 자리를 맞바꿔요');
    }
    dirty = true;
    e.preventDefault();
  }

  function onUp(e) {
    if (!S.drag || !S.stage) return;
    var d = S.drag;
    if (d.active) {
      var target = d.peg;
      if (target < 0) target = pegNear(d.pt, 74);
      if (target >= 0 && target !== S.ends[d.slot]) {
        var other = slotAtPeg(target);
        var laid = applyMove(d.slot, target, other >= 0 ? other : -1);
        if (!laid) { S.sel = d.slot; S.drag = null; dirty = true; }   /* 놓을 곳이 아니면 제자리로 */
        saveProgress();
      } else if (target >= 0) {
        S.drag = null;
        dirty = true;
      } else {
        S.sel = d.slot;      /* 놓칠 뻔했으면 골라 둔 채로 */
        S.drag = null;
        dirty = true;
      }
    } else {
      S.drag = null;          /* 그냥 콕 눌렀다 — 골라 둔다 */
      dirty = true;
    }
  }

  function onCancel() {
    if (!S.drag) return;
    S.sel = S.drag.slot;
    S.drag = null;
    dirty = true;
  }

  /* ---------------------------------------------------------- 반복 */
  function busy(t) {
    if (S.cleared && S.clearAt && t >= S.clearAt) {
      S.clearAt = 0;
      showClear();
    }
    if (S.cleared && S.flash > 0) {
      S.flash = Math.max(0, S.flash - 0.03);
      return true;
    }
    if (S.cascade && t >= S.cascade.at) {
      S.cascade = null;
      settle();
      return true;
    }
    if (S.leaving.length) return true;
    if (S.anim) return true;
    if (S.hint) return true;
    /* 반짝이는 실이 있으면 은은한 빛이 흐르도록 조금씩 다시 그린다 (약 18fps — 배터리 배려) */
    if (freeRopeAt() >= 0) {
      if (t - lastGlowT >= 55) { lastGlowT = t; return true; }
    }
    return false;
  }

  var lastT = 0, lastGlowT = 0;

  function loop(t) {
    var dt = lastT ? Math.min(50, t - lastT) : 16;
    lastT = t;
    var need = dirty || busy(t) || stepParts(dt);
    if (S.anim) {
      if (t - S.anim.t0 >= S.anim.dur) finishAnim();
      else need = true;
    }
    if (S.leaving.length) {
      for (var i = S.leaving.length - 1; i >= 0; i--) {
        if (t - S.leaving[i].t0 >= S.leaving[i].dur) S.leaving.splice(i, 1);
      }
      if (!S.leaving.length) updateHud();     /* 사라짐이 끝나면 힌트 버튼을 다시 연다 */
      need = true;
    }
    if (need) {
      paint(t);
      dirty = false;
    }
    requestAnimationFrame(loop);
  }

  /* ---------------------------------------------------------- 시작 */
  function bind() {
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', onCancel);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    btnList.addEventListener('click', openSheet);
    if (elModeBtn) elModeBtn.addEventListener('click', openSheet);
    btnCloseSheet.addEventListener('click', closeSheet);
    sheetScrim.addEventListener('click', closeSheet);
    btnHint.addEventListener('click', doHint);
    btnUndo.addEventListener('click', undo);
    btnRestart.addEventListener('click', restart);
    btnSound.addEventListener('click', function () {
      S.muted = !S.muted;
      TUStore.saveSettings({ muted: S.muted });
      if (window.TUSfx) { TUSfx.setMuted(S.muted); TUSfx.unlock(); }
      btnSound.classList.toggle('muted', S.muted);
      btnSound.setAttribute('aria-pressed', S.muted ? 'false' : 'true');
      toast(S.muted ? '소리를 껐어요' : '소리를 켰어요');
    });
    btnNext.addEventListener('click', goNext);
    btnClearAgain.addEventListener('click', function () { closeClear(); restart(); });
    btnClearList.addEventListener('click', function () { closeClear(); openSheet(); });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) TUStore.flush();
      else { layout(); }
    });
    window.addEventListener('pagehide', function () { TUStore.flush(); });
    window.addEventListener('resize', function () { layout(); });
    window.addEventListener('pageshow', function () { layout(); });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', function () { layout(); });
    }

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!clearScrim.hidden) closeClear();
        else if (S.sheetOpen) closeSheet();
      }
      if (e.key === 'z' && !e.metaKey && !e.ctrlKey) undo();
      if (e.key === 'h') doHint();
    });
  }

  function boot() {
    cv = $('board');
    ctx = cv.getContext('2d');
    wrap = $('stageWrap');
    stageWrap = wrap;
    elHudStage = $('hudStage'); elHudChapter = $('hudChapter');
    elHudCross = $('hudCross'); elHudMoves = $('hudMoves');
    elHudCrossWrap = $('hudCrossWrap');
    elTip = $('boardTip'); elToast = $('toast'); elLive = $('live'); elPill = $('microPill');
    elModeBtn = $('btnMode'); elModeName = $('modeName'); elModeDot = $('modeDot');
    btnList = $('btnList'); btnHint = $('btnHint'); btnUndo = $('btnUndo');
    btnRestart = $('btnRestart'); btnSound = $('btnSound');
    hintCount = $('hintCount'); undoCount = $('undoCount');
    sheet = $('stageSheet'); sheetScrim = $('sheetScrim'); sheetList = $('stageList');
    chapterStrip = $('chapterStrip'); clearCount = $('clearCount'); btnCloseSheet = $('btnCloseSheet');
    sheetTotal = $('sheetTotal');
    clearScrim = $('clearScrim'); clearStage = $('clearStage'); clearStars = $('clearStars');
    clearRecord = $('clearRecord'); clearShape = $('clearShape'); clearEyebrow = $('clearEyebrow');
    elPraise = $('clearPraise');
    btnNext = $('btnNext'); btnClearAgain = $('btnClearAgain'); btnClearList = $('btnClearList');

    bind();
    buildPegGradients();
    buildPegGradients.done = true;

    layout();
    requestAnimationFrame(loop);
    setTimeout(layout, 80);
    setTimeout(layout, 360);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout).catch(function () {});

    TUStore.init().then(function (save) {
      var settings = TUStore.settings();
      S.muted = !!settings.muted;
      if (window.TUSfx) TUSfx.setMuted(S.muted);
      btnSound.classList.toggle('muted', S.muted);
      btnSound.setAttribute('aria-pressed', S.muted ? 'false' : 'true');

      var keep = save.inProgress || null;
      var modeId = (keep && keep.mode) || save.mode || 'easy';
      var mi = TUGen.modeIndex(modeId);
      var n = TUStore.mode(TUGen.MODES[mi].id).current || 1;
      loadStage(n, keep, TUGen.MODES[mi].id);

      /* 다른 모드 판 파일은 잠잠할 때 미리 받아 둔다 */
      setTimeout(function () {
        TUGen.MODES.forEach(function (m) {
          if (!hasModeData(m.id) && !DATA_TRIED[m.id]) ensureModeData(m.id, function () {});
        });
      }, 1600);
    });
  }

  /* ---------------------------------------------------------- 검증용 */
  window.TUDebug = {
    state: function () {
      return {
        mode: S.mode, n: S.n, ropes: S.ends.length >> 1, pegs: S.stage ? S.stage.pegs.length : 0,
        shape: S.stage ? S.stage.shape : '', total: S.total, moves: S.moves,
        hintsLeft: S.hintsLeft, undoLeft: S.undoLeft, undoDepth: S.undo.length,
        cleared: S.cleared, aimed: S.stage ? S.stage.crossings : 0,
        par: S.par, ropeCross: S.ropeCross.slice(),
        live: liveRopes(), gone: clearedRopes(), leaving: S.leaving.length,
        cascade: !!S.cascade, moved: S.moved.slice(), free: freeRopeAt(),
        solvedByTarget: S.stage ? (function () {
          return TUGen.countCross(S.stage.target, S.stage.pegs, S.stage.bows).total;
        })() : null
      };
    },
    geom: function () {
      var r = cv.getBoundingClientRect();
      return { W: W, H: H, dpr: dpr, panel: [Math.round(px), Math.round(py), Math.round(pw), Math.round(ph)],
               gx: Math.round(gx), gy: Math.round(gy), k: k,
               cssW: Math.round(r.width), cssH: Math.round(r.height),
               stageW: Math.round(wrap.getBoundingClientRect().width),
               stageH: Math.round(wrap.getBoundingClientRect().height),
               paper: paper ? [paper.width, paper.height] : null,
               canvas: [cv.width, cv.height] };
    },
    pegScreen: function (i) {
      var r = cv.getBoundingClientRect();
      var p = S.stage.pegs[i];
      return { x: r.left + gx + p.x * k, y: r.top + gy + p.y * k };
    },
    ends: function () { return S.ends.slice(); },
    target: function () { return S.stage.target.slice(); },
    pegsAll: function () { return S.stage ? S.stage.pegs.slice() : []; },
    bows: function () { return S.bows.slice(); },
    look: function (ends) {
      if (!S.stage) return null;
      var r = TUGen.countCross(ends, S.stage.pegs, S.bows);
      return { total: r.total, per: r.per };
    },
    load: function (n, mode) { loadStage(n, null, mode); },
    switchMode: function (id) { loadStage(TUStore.mode(id).current || 1, null, id); },
    hasData: function (id) { return hasModeData(id); },
    hintMove: function () { return hintMove(); },
    hint: function () { doHint(); },
    undo: function () { undo(); },
    restart: function () { restart(); },
    moveSlot: function (slot, toPeg) {
      var other = -1;
      for (var i = 0; i < S.ends.length; i++) if (S.ends[i] === toPeg) other = i;
      return applyMove(slot, toPeg, other);
    },
    solveAll: function (limit) {
      var n = 0, lim = limit || 60;
      while (n < lim) {
        var h = hintMove();
        if (!h) break;
        if (h.swapSlot >= 0) S.ends[h.swapSlot] = S.ends[h.slot];
        S.ends[h.slot] = h.to;
        compute(true);
        n++;
        if (S.total === 0) break;
      }
      flushCascade();
      updateHud();
      dirty = true;
      return { steps: n, total: S.total, live: liveRopes(), cleared: S.cleared };
    },
    settle: function () { settle(); },
    collect: function (i) { return collectFreeRope(i); },
    flush: function () { return flushCascade(); },
    /* 사라지는 그림을 화면에 담아 보려고 검사에서만 느리게 */
    setLeaveMs: function (ms) { S.leaveMs = Math.max(60, Math.min(4000, ms | 0 || LEAVE_MS)); },
    finish: function () { if (S.anim) { S.anim.t0 = nowMs() - S.anim.dur - 1; finishAnim(); } },
    autoSolve: function (limit) {
      var n = 0, lim = limit || 70;
      while (n < lim) {
        if (S.cleared) break;
        var h = hintMove();
        if (!h) break;
        applyMove(h.slot, h.to, h.swapSlot);
        n++;
        if (S.anim) { S.anim.t0 = nowMs() - S.anim.dur - 1; finishAnim(); }
        if (vanishing()) flushCascade();
        if (liveRopes() === 0) break;
      }
      return { steps: n, total: S.total, cleared: S.cleared, moves: S.moves, live: liveRopes() };
    },
    sheet: function () { return { open: S.sheetOpen, mode: S.sheetMode }; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

/* =====================================================================
   ARROW PUZZLE — 난이도 기준 샘플 (samples.js)
   ---------------------------------------------------------------------
   본 게임(app.js)과 같은 그리기·만지기를 쓰되, 저장 없이 네 개의 기준 판만
   보여 준다. 판은 js/samples-data.js 에 미리 빚어 둔 것을 그대로 그린다.
   · 화살표를 누르면 머리 앞길이 트였는지 본다 (본 게임과 같은 규칙)
   · 힌트는 판마다 3번, 되돌리기·다시하기 있음
   · 20칸이 넘는 판은 화살표가 작으므로, 누른 자리에서 가장 가까운 화살표를
     넉넉히(약 22px) 잡아 준다. 두 손가락으로 확대·이동도 된다.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var BOARDS = (window.AP_SAMPLES || []).slice();
  var HINT_MAX = 3;

  var cv, ctx, wrap, paper;
  var W = 0, H = 0, dpr = 1, cellBase = 24;
  var elTabs, elCardName, elCardEn, elCardRatio, elStatArrows, elStatOpen, elStatDepth, elStatGrid;
  var elBarFill, elBarOpen, elBarBlocked, elTip, elToast, elLive, elPill, elFit, elZoomNote;
  var btnHint, btnUndo, btnRestart, btnSound, hintCount;
  var clearScrim, clearTitle, clearRecord, clearShape, clearEyebrow, clearPraise;
  var btnClearAgain, btnClearNext;

  var S = {
    idx: 0,
    board: null,        /* 화면에 올린 판 (w·h·mask·arrows) */
    stats: null,        /* 화살표·처음 열림·막힘 깊이 */
    occ: null,
    alive: [],
    tracks: [],
    removed: [],
    anims: {},
    nudges: {},
    parts: [],
    hint: { id: -1, until: 0 },
    hintsLeft: HINT_MAX,
    mistakes: 0,
    cleared: false,
    clearAt: 0,
    zoom: 1, panX: 0, panY: 0,
    pointers: {},
    pinch: null,
    drag: null,
    muted: false,
    zoomNoteGone: false,
    firstTap: false
  };

  var dirty = true;

  /* ---------------------------------------------------------- 작은 도구 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowMs() { return performance.now(); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }

  function toast(msg) {
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { elToast.classList.remove('show'); }, 2000);
  }
  function announce(msg) { if (elLive) elLive.textContent = msg; }

  function flashPill(text, tone) {
    if (!elPill) return;
    elPill.textContent = text;
    elPill.classList.toggle('go', tone === 'go');
    elPill.classList.add('show');
    clearTimeout(flashPill._t);
    flashPill._t = setTimeout(function () { elPill.classList.remove('show'); }, 1250);
  }

  /* ---------------------------------------------------------- 판 읽기 */
  function toBoard(d) {
    var w = d.w, h = d.h, i;
    var mask = new Uint8Array(w * h);
    for (var y = 0; y < h; y++) {
      var row = d.mask[y] || '';
      for (var x = 0; x < w; x++) if (row.charAt(x) === '1') mask[y * w + x] = 1;
    }
    var arrows = [];
    for (i = 0; i < d.arrows.length; i++) {
      arrows.push({ id: i, cells: d.arrows[i].c, dir: d.arrows[i].d, ray: null, rayKey: null });
    }
    return { w: w, h: h, mask: mask, arrows: arrows, shape: d.shape, shapeName: d.shapeName };
  }

  function rayOf(st, arrow) {
    var out = [];
    var head = arrow.cells[arrow.cells.length - 1];
    var x = head[0] + arrow.dir[0], y = head[1] + arrow.dir[1];
    while (x >= 0 && y >= 0 && x < st.w && y < st.h) {
      out.push([x, y]);
      x += arrow.dir[0]; y += arrow.dir[1];
    }
    return out;
  }

  function keyOf(x, y) { return x + ',' + y; }

  function freeIn(st, id, occ) {
    var a = st.arrows[id];
    var head = a.cells[a.cells.length - 1];
    var x = head[0] + a.dir[0], y = head[1] + a.dir[1];
    while (x >= 0 && y >= 0 && x < st.w && y < st.h) {
      var v = occ[y * st.w + x];
      if (v >= 0 && v !== id) return false;
      x += a.dir[0]; y += a.dir[1];
    }
    return true;
  }

  /* 화면에 보여 줄 값은 언제나 판에서 직접 센다 (카드의 숫자 = 실제 판) */
  function measure(st) {
    var i, occ = new Int16Array(st.w * st.h).fill(-1);
    for (i = 0; i < st.arrows.length; i++) {
      st.arrows[i].ray = rayOf(st, st.arrows[i]);
      var key = {};
      for (var r = 0; r < st.arrows[i].ray.length; r++) {
        key[keyOf(st.arrows[i].ray[r][0], st.arrows[i].ray[r][1])] = 1;
      }
      st.arrows[i].rayKey = key;
      var cells = st.arrows[i].cells;
      for (var c = 0; c < cells.length; c++) occ[cells[c][1] * st.w + cells[c][0]] = i;
    }
    var free = 0;
    for (i = 0; i < st.arrows.length; i++) if (freeIn(st, i, occ)) free++;

    var n = st.arrows.length;
    var dep = new Array(n);
    for (i = 0; i < n; i++) dep[i] = 0;
    for (i = n - 1; i >= 0; i--) {
      var a = st.arrows[i], max = 0;
      for (var j = i + 1; j < n; j++) {
        var b = st.arrows[j];
        for (var c2 = 0; c2 < b.cells.length; c2++) {
          if (a.rayKey[keyOf(b.cells[c2][0], b.cells[c2][1])]) {
            if (dep[j] + 1 > max) max = dep[j] + 1;
            break;
          }
        }
      }
      dep[i] = max;
    }
    var depth = 0;
    for (i = 0; i < n; i++) if (dep[i] > depth) depth = dep[i];
    depth = n ? depth + 1 : 0;

    return { arrows: n, free: free, depth: depth, occ: occ };
  }

  /* ---------------------------------------------------------- 화살표 길 */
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
    var ext = Math.max(w, h) + 2;
    poly.push({ x: head.x + d[0] * ext, y: head.y + d[1] * ext });

    var step = 0.07;
    var pts = [poly[0]], cum = [0], acc = 0;
    for (i = 1; i < poly.length; i++) {
      var a = poly[i - 1], b = poly[i];
      var seg = Math.hypot(b.x - a.x, b.y - a.y);
      var k = Math.max(1, Math.ceil(seg / step));
      for (var j = 1; j <= k; j++) {
        var t2 = j / k;
        pts.push({ x: lerp(a.x, b.x, t2), y: lerp(a.y, b.y, t2) });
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
      x: W / 2 - (S.board.w * k) / 2 + S.panX,
      y: H / 2 - (S.board.h * k) / 2 + S.panY
    };
  }
  function toUnits(px, py) {
    var v = view();
    return { x: (px - v.x) / v.k, y: (py - v.y) / v.k };
  }
  function clampPan() {
    var v = view();
    var mx = Math.max(0, (S.board.w * v.k - W) / 2) + 46;
    var my = Math.max(0, (S.board.h * v.k - H) / 2) + 46;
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
    if (S.board) fitBoard();
    dirty = true;
  }

  function fitBoard() {
    var padX = 14, padY = 12;
    var availW = W - padX * 2;
    var availH = H - padY * 2 - 18;
    var c = Math.min(availW / S.board.w, availH / S.board.h);
    cellBase = Math.max(7, Math.floor(c * 2) / 2);
    S.zoom = 1; S.panX = 0; S.panY = 0;
    if (elFit) elFit.hidden = true;
  }

  var PAPER = '#FAF8F2';
  var DOT = '#D5D2CA';
  var INK = '#1E2B2F';
  var GO = '#27B56C';
  var BAD = '#E5484D';
  var HINT = '#6C5CE7';
  var GOLD = '#D9A441';
  var RIBBON = 0.19;
  var HEAD_W = 0.255;
  var HEAD_L = 0.40;
  var DOT_R = 0.085;

  function makePaper() {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(W * dpr));
    c.height = Math.max(1, Math.round(H * dpr));
    var g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, W, H);
    var grad = g.createRadialGradient(W / 2, H * 0.40, 10, W / 2, H * 0.52, Math.max(W, H) * 0.85);
    grad.addColorStop(0, 'rgba(255,255,255,.5)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    paper = c;
  }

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

  function drawBoard() {
    var st = S.board;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.fillStyle = DOT;
    for (var y = 0; y < st.h; y++) {
      for (var x = 0; x < st.w; x++) {
        if (!st.mask[y * st.w + x]) continue;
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

    if (S.anims[id]) {
      body = GO;
      strokePath(pts, RIBBON + 0.20, rgbaHex(GO, 0.16));
    }

    var nd = S.nudges[id];
    if (nd && t < nd.t0 + nd.dur) {
      var k = clamp((t - nd.t0) / nd.dur, 0, 1);
      body = mixHex(BAD, INK, easeOut(k));
      if (k < 0.55) strokePath(pts, RIBBON + 0.16, rgbaHex(BAD, 0.16 * (1 - k / 0.55)));
    }

    var hp = 0;
    if (!S.anims[id] && S.hint.id === id && t < S.hint.until) {
      hp = 0.5 + 0.5 * Math.sin((t - (S.hint.until - 2600)) / 230);
      strokePath(pts, RIBBON + 0.40 + hp * 0.10, rgbaHex(HINT, 0.09 + 0.08 * hp));
      strokePath(pts, RIBBON + 0.16, rgbaHex(HINT, 0.11 + 0.13 * hp));
      body = mixHex(INK, HINT, 0.14 + 0.22 * hp);
    }

    strokePath(pts, RIBBON, body);

    var end = pts[pts.length - 1];
    var prev = pts[Math.max(0, pts.length - 3)];
    var dx = end.x - prev.x, dy = end.y - prev.y;
    var dl = Math.hypot(dx, dy) || 1;
    var ux = dx / dl, uy = dy / dl;

    if (hp > 0) drawHead(end, ux, uy, rgbaHex(HINT, 0.09 + 0.08 * hp), 1.34);
    if (S.anims[id]) drawHead(end, ux, uy, rgbaHex(GO, 0.2), 1.30);

    drawHead(end, ux, uy, body);
    ctx.globalAlpha = 1;
  }

  function drawArrows() {
    var t = nowMs();
    for (var i = 0; i < S.board.arrows.length; i++) {
      var an = S.anims[i];
      if (an) {
        var p = clamp((t - an.t0) / an.dur, 0, 1);
        var s = easeInOut(p) * an.travel;
        var alpha = p > 0.86 ? 1 - (p - 0.86) / 0.14 : 1;
        drawArrow(i, s, alpha);
        continue;
      }
      if (!S.alive[i]) continue;

      var nd = S.nudges[i];
      if (nd && t < nd.t0 + nd.dur) {
        var k = (t - nd.t0) / nd.dur;
        var off = Math.sin(Math.PI * Math.min(1, k * 1.6)) * 0.14 * (1 - k);
        ctx.save();
        ctx.translate(S.board.arrows[i].dir[0] * off, S.board.arrows[i].dir[1] * off);
        drawArrow(i, 0);
        ctx.restore();
      } else {
        drawArrow(i, 0);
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
    if (!S.board) return;
    var v = view();
    ctx.setTransform(dpr * v.k, 0, 0, dpr * v.k, dpr * v.x, dpr * v.y);
    drawBoard();
    drawArrows();
    drawFx();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
  }

  /* ---------------------------------------------------------- 판 상태 */
  function remaining() {
    var n = 0;
    for (var i = 0; i < S.alive.length; i++) if (S.alive[i]) n++;
    return n;
  }

  function isFree(id) { return freeIn(S.board, id, S.occ); }

  function updateHud() {
    var left = remaining();
    var el = $('smpLeft');
    if (el) el.textContent = left;
    var elMiss = $('smpMiss');
    if (elMiss) elMiss.textContent = S.mistakes;
    var wrapMiss = $('smpMissWrap');
    if (wrapMiss) wrapMiss.classList.toggle('zero', S.mistakes === 0);
    if (btnUndo) btnUndo.disabled = S.removed.length === 0;
    var elDone = $('smpDone');
    if (elDone) elDone.textContent = S.board.arrows.length - left;
  }

  function resetBoard() {
    var st = S.board, i;
    var m = measure(st);
    S.stats = m;
    S.occ = m.occ;
    S.alive = [];
    S.removed = [];
    S.anims = {};
    S.nudges = {};
    S.parts = [];
    S.hint = { id: -1, until: 0 };
    S.hintsLeft = HINT_MAX;
    S.mistakes = 0;
    S.cleared = false;
    S.clearAt = 0;
    S.firstTap = false;
    for (i = 0; i < st.arrows.length; i++) S.alive[i] = true;
    S.tracks = [];
    for (i = 0; i < st.arrows.length; i++) S.tracks[i] = buildTrack(st.arrows[i], st.w, st.h);
    refreshHintButton();
    updateHud();
    if (elPill) elPill.classList.remove('show');
    if (elTip) {
      elTip.classList.remove('gone');
      elTip.textContent = st.w >= 20
        ? '화살표를 눌러 빼내세요 · 두 손가락으로 확대'
        : '화살표를 눌러 앞길이 트인 것부터 빼내세요';
    }
    dirty = true;
  }

  /* ---------------------------------------------------------- 판 열기 */
  function loadBoard(i) {
    if (!BOARDS.length) return;
    S.idx = clamp(i, 0, BOARDS.length - 1);
    var d = BOARDS[S.idx];
    S.board = toBoard(d);
    closeClear();
    resetBoard();
    fitBoard();
    paintCard(d);
    updateTabs();
    if (elZoomNote) {
      var wide = S.board.w >= 20;
      elZoomNote.hidden = false;
      elZoomNote.classList.toggle('gone', !wide);
      S.zoomNoteGone = !wide;
    }
    announce(d.label + ' 판을 열었습니다. 화살표 ' + S.stats.arrows + '개, 처음 열린 화살표 ' + S.stats.free + '개.');
    dirty = true;
  }

  /* ---------------------------------------------------------- 카드·탭 */
  function pct(a, b) { return Math.round((a / b) * 1000) / 10; }

  function paintCard(d) {
    var st = S.stats;
    if (elCardName) elCardName.textContent = d.label;
    if (elCardEn) elCardEn.textContent = d.en;
    if (elCardRatio) elCardRatio.innerHTML = '처음 열림 <b>' + pct(st.free, st.arrows) + '%</b>';
    if (elStatArrows) elStatArrows.textContent = st.arrows;
    if (elStatOpen) elStatOpen.innerHTML = st.free + ' <small>/ ' + st.arrows + '</small>';
    if (elStatDepth) elStatDepth.textContent = st.depth;
    if (elStatGrid) elStatGrid.textContent = S.board.w + '×' + S.board.h;
    if (elBarFill) elBarFill.style.width = Math.max(2.5, pct(st.free, st.arrows)) + '%';
    if (elBarOpen) elBarOpen.innerHTML = '열림 <b>' + st.free + '</b>';
    if (elBarBlocked) elBarBlocked.innerHTML = '막힘 <b>' + (st.arrows - st.free) + '</b>';
    var card = $('smpCard');
    if (card) card.style.setProperty('--tab-color', d.color);
  }

  function updateTabs() {
    if (!elTabs) return;
    var btns = elTabs.querySelectorAll('.smp-tab');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-selected', i === S.idx ? 'true' : 'false');
      btns[i].tabIndex = i === S.idx ? 0 : -1;
    }
  }

  function buildTabs() {
    elTabs.innerHTML = '';
    BOARDS.forEach(function (d, i) {
      /* 탭에는 그 판을 실제로 재 본 값(화살표 수·처음 열린 수)을 적는다 */
      var m = measure(toBoard(d));
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'smp-tab';
      b.setAttribute('role', 'tab');
      b.style.setProperty('--tab-color', d.color);
      b.innerHTML = '<span class="smp-tab-name"><i class="smp-dot"></i>' + d.label.replace(' 시작', '') + '</span>' +
        '<span class="smp-tab-num">' + m.arrows + '개 · ' + m.free + '열림</span>';
      b.addEventListener('click', function () { loadBoard(i); });
      elTabs.appendChild(b);
    });
    elTabs.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      var next = clamp(S.idx + (e.key === 'ArrowRight' ? 1 : -1), 0, BOARDS.length - 1);
      loadBoard(next);
      var btn = elTabs.querySelectorAll('.smp-tab')[next];
      if (btn) btn.focus();
    });
  }

  /* ---------------------------------------------------------- 조작 */
  /* 누른 자리에서 가장 가까운 화살표를 넉넉히 잡는다 (390px 화면에서 27칸 판은
     한 칸이 13px 남짓이라, 손가락이 조금 빗나가도 화살표를 놓치지 않게).
     비슷한 거리에 열린 화살표와 막힌 화살표가 함께 있으면 열린 쪽을 고른다 —
     격자가 빽빽할수록 이웃 화살표가 반 칸 안에 있어서, 겨우 8px 빗나간 손가락이
     엉뚱한 막힌 화살표를 찍는 일을 막는다. (어느 화살표가 열렸는지는 화면에
     드러나지 않으므로, 이 선택이 답을 알려 주는 것은 아니다.) */
  function pickArrow(u) {
    var v = view();
    var tol = clamp(20 / v.k, 0.62, 1.35);
    var tol2 = tol * tol;
    var near = [];
    var bestAny = -1, bestAnyD = 1e9;
    for (var id = 0; id < S.board.arrows.length; id++) {
      if (!S.alive[id] || S.anims[id]) continue;
      var tr = S.tracks[id];
      var d2 = 1e9;
      for (var i = 0; i < tr.pts.length; i += 2) {
        if (tr.cum[i] > tr.coreLen) break;
        var dx = tr.pts[i].x - u.x, dy = tr.pts[i].y - u.y;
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

  function tapAt(px, py) {
    if (!S.board || S.cleared) return;
    var u = toUnits(px, py);
    var id = pickArrow(u);
    if (id < 0) return;
    if (window.APSfx) APSfx.unlock();
    if (isFree(id)) removeArrow(id);
    else blockArrow(id);
  }

  function removeArrow(id) {
    var a = S.board.arrows[id];
    for (var c = 0; c < a.cells.length; c++) {
      S.occ[a.cells[c][1] * S.board.w + a.cells[c][0]] = -1;
    }
    S.alive[id] = false;
    S.removed.push(id);

    var tr = S.tracks[id];
    S.anims[id] = { t0: nowMs(), dur: Math.min(1500, 320 + tr.len * 42), travel: tr.len };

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
    if (!S.firstTap) {
      S.firstTap = true;
      if (elTip) elTip.classList.add('gone');
      if (elZoomNote && !S.zoomNoteGone) {
        elZoomNote.classList.add('gone');
        S.zoomNoteGone = true;
      }
    }
    updateHud();
    dirty = true;

    var total = S.board.arrows.length;
    var done = total - remaining();
    if (done === Math.ceil(total / 2)) flashPill('50% 완료!');
    else if (done === Math.ceil(total * 0.75)) flashPill('거의 다 왔어요!');
    else if (S.removed.length === 3) flashPill('좋아요! ×3', 'go');

    if (remaining() === 0) {
      S.cleared = true;
      S.clearAt = nowMs() + 480;
    }
    announce('화살표가 빠져나갔습니다. ' + remaining() + '개 남았습니다.');
  }

  function blockArrow(id) {
    S.mistakes++;
    S.nudges[id] = { t0: nowMs(), dur: 420 };
    if (window.APSfx) APSfx.bump();
    if (S.mistakes === 1) toast('앞길이 막혀 있어요. 다른 화살표부터 빼 보세요.');
    updateHud();
    dirty = true;
    announce('앞길이 막혀 있습니다.');
  }

  function undo() {
    if (!S.removed.length) return;
    var id = S.removed.pop();
    var a = S.board.arrows[id];
    for (var c = 0; c < a.cells.length; c++) {
      S.occ[a.cells[c][1] * S.board.w + a.cells[c][0]] = id;
    }
    S.alive[id] = true;
    delete S.anims[id];
    delete S.nudges[id];
    if (window.APSfx) APSfx.tick();
    updateHud();
    dirty = true;
    announce('마지막 화살표를 되돌렸습니다.');
  }

  function restart() {
    closeClear();
    resetBoard();
    if (window.APSfx) APSfx.tick();
    toast('이 판을 처음부터 다시 시작합니다');
    announce('판을 다시 시작했습니다.');
  }

  function useHint() {
    if (S.cleared || S.hintsLeft <= 0) return;
    var pick = -1;
    for (var id = 0; id < S.board.arrows.length; id++) {
      if (S.alive[id] && isFree(id)) { pick = id; break; }
    }
    if (pick < 0) return;
    var now = nowMs();
    var again = (S.hint.id === pick && now < S.hint.until);
    S.hint = { id: pick, until: now + 2600 };
    if (!again) {
      S.hintsLeft--;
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

  /* ---------------------------------------------------------- 완료 카드 */
  function starsFor(mistakes) {
    if (mistakes === 0) return 3;
    if (mistakes <= 2) return 2;
    return 1;
  }

  function showClear() {
    var stars = starsFor(S.mistakes);
    var d = BOARDS[S.idx];
    clearEyebrow.textContent = 'SAMPLE CLEAR';
    clearTitle.innerHTML = '<b>' + d.label.replace(' 시작', '') + '</b> 완료';
    clearPraise.textContent = stars === 3 ? '깔끔해요!' : (stars === 2 ? '멋져요!' : '좋아요!');
    var starsEl = $('smpStars');
    if (starsEl) {
      starsEl.innerHTML = [0, 1, 2].map(function (i) {
        return '<i class="' + (i < stars ? 'on' : '') + '"></i>';
      }).join('');
    }
    clearRecord.textContent = '화살표 ' + S.board.arrows.length + '개 · 부딪힘 ' + S.mistakes + '번';
    clearShape.textContent = d.shapeName + ' 모양 · ' + S.board.w + '×' + S.board.h;
    if (btnClearNext) {
      btnClearNext.textContent = S.idx < BOARDS.length - 1
        ? '다음 단계 — ' + BOARDS[S.idx + 1].label.replace(' 시작', '')
        : '이지부터 다시';
    }
    clearScrim.hidden = false;
    if (window.APSfx && window.APSfx.clear) APSfx.clear();
    announce(d.label + ' 판을 다 풀었습니다.');
  }

  function closeClear() {
    if (clearScrim) clearScrim.hidden = true;
    S.clearAt = 0;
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
    if (window.APSfx) APSfx.unlock();
    var ids = Object.keys(S.pointers);
    if (ids.length === 2) {
      var a = S.pointers[ids[0]], b = S.pointers[ids[1]];
      S.pinch = {
        d0: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)),
        z0: S.zoom,
        mx: (a.x + b.x) / 2,
        my: (a.y + b.y) / 2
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
      var z = clamp(S.pinch.z0 * (d / S.pinch.d0), 1, 3.6);
      var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      applyZoom(z, mx, my, S.pinch.mx, S.pinch.my);
      if (elZoomNote && !S.zoomNoteGone) {
        elZoomNote.classList.add('gone');
        S.zoomNoteGone = true;
      }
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
    S.panX = mx - ux * k - (W / 2 - (S.board.w * k) / 2);
    S.panY = my - uy * k - (H / 2 - (S.board.h * k) / 2);
    clampPan();
    if (elFit) elFit.hidden = S.zoom < 1.02;
  }

  function onUp(e) {
    var p = S.pointers[e.pointerId];
    delete S.pointers[e.pointerId];
    if (Object.keys(S.pointers).length < 2) S.pinch = null;
    if (!p) return;
    if (S.drag && S.drag.id === e.pointerId) {
      var drag = S.drag;
      S.drag = null;
      if (drag.moved < 9) tapAt(p.x, p.y);
    }
  }

  function onCancel(e) {
    delete S.pointers[e.pointerId];
    if (Object.keys(S.pointers).length < 2) S.pinch = null;
    S.drag = null;
  }

  /* ---------------------------------------------------------- 반복 그리기 */
  function busy() {
    var t = nowMs();
    if (S.cleared && S.clearAt && t >= S.clearAt) {
      S.clearAt = 0;
      showClear();
    }
    if (S.parts.length) return true;
    if (!S.board) return false;
    for (var id in S.anims) if (S.anims[id]) {
      if (t >= S.anims[id].t0 + S.anims[id].dur) delete S.anims[id];
      else return true;
    }
    for (var id2 in S.nudges) {
      if (S.nudges[id2] && t < S.nudges[id2].t0 + S.nudges[id2].dur + 60) return true;
      if (S.nudges[id2]) { delete S.nudges[id2]; dirty = true; }
    }
    if (S.hint.id >= 0 && t < S.hint.until) return true;
    if (S.hint.id >= 0) { S.hint.id = -1; dirty = true; }
    if (S.cleared && S.clearAt) return true;
    return false;
  }

  function loop() {
    if (dirty || busy()) {
      paint();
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
    cv.addEventListener('pointerleave', onCancel);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    if (btnHint) btnHint.addEventListener('click', useHint);
    if (btnUndo) btnUndo.addEventListener('click', undo);
    if (btnRestart) btnRestart.addEventListener('click', restart);
    if (btnSound) {
      btnSound.addEventListener('click', function () {
        S.muted = !S.muted;
        if (window.APSfx) { APSfx.setMuted(S.muted); APSfx.unlock(); APSfx.tick(); }
        btnSound.classList.toggle('muted', S.muted);
        btnSound.setAttribute('aria-pressed', S.muted ? 'false' : 'true');
        toast(S.muted ? '소리를 껐어요' : '소리를 켰어요');
      });
    }
    if (elFit) {
      elFit.addEventListener('click', function () {
        S.zoom = 1; S.panX = 0; S.panY = 0;
        elFit.hidden = true;
        dirty = true;
      });
    }
    if (btnClearAgain) btnClearAgain.addEventListener('click', restart);
    if (btnClearNext) {
      btnClearNext.addEventListener('click', function () {
        closeClear();
        loadBoard(S.idx < BOARDS.length - 1 ? S.idx + 1 : 0);
      });
    }
    window.addEventListener('resize', function () { resize(); });
    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && clearScrim && !clearScrim.hidden) closeClear();
    });
  }

  function boot() {
    cv = $('board');
    ctx = cv.getContext('2d');
    wrap = $('stageWrap');
    elTabs = $('smpTabs');
    elCardName = $('smpCardName');
    elCardEn = $('smpCardEn');
    elCardRatio = $('smpCardRatio');
    elStatArrows = $('smpStatArrows');
    elStatOpen = $('smpStatOpen');
    elStatDepth = $('smpStatDepth');
    elStatGrid = $('smpStatGrid');
    elBarFill = $('smpBarFill');
    elBarOpen = $('smpBarOpen');
    elBarBlocked = $('smpBarBlocked');
    elTip = $('boardTip');
    elToast = $('toast');
    elLive = $('live');
    elPill = $('microPill');
    elFit = $('btnFit');
    elZoomNote = $('smpZoomNote');
    btnHint = $('btnHint');
    btnUndo = $('btnUndo');
    btnRestart = $('btnRestart');
    btnSound = $('btnSound');
    hintCount = $('hintCount');
    clearScrim = $('clearScrim');
    clearTitle = $('clearTitle');
    clearRecord = $('clearRecord');
    clearShape = $('clearShape');
    clearEyebrow = $('clearEyebrow');
    clearPraise = $('clearPraise');
    btnClearAgain = $('btnClearAgain');
    btnClearNext = $('btnClearNext');

    if (!BOARDS.length) {
      if (elTip) elTip.textContent = '샘플 판을 불러오지 못했어요';
      return;
    }

    buildTabs();
    bind();
    resize();
    loadBoard(0);
    requestAnimationFrame(loop);
  }

  /* 검사용 (개발 도구에서만) */
  window.APSampleDebug = {
    state: function () {
      return {
        idx: S.idx, key: BOARDS[S.idx] && BOARDS[S.idx].key,
        w: S.board.w, h: S.board.h, arrows: S.board.arrows.length,
        remaining: remaining(), mistakes: S.mistakes, cleared: S.cleared,
        hintsLeft: S.hintsLeft, zoom: S.zoom, stats: S.stats
      };
    },
    freeList: function () {
      var out = [];
      for (var i = 0; i < S.board.arrows.length; i++) if (S.alive[i] && isFree(i)) out.push(i);
      return out;
    },
    blockedList: function () {
      var out = [];
      for (var i = 0; i < S.board.arrows.length; i++) if (S.alive[i] && !isFree(i)) out.push(i);
      return out;
    },
    screenPoint: function (x, y) {
      var v = view();
      var r = cv.getBoundingClientRect();
      return { x: r.left + v.x + x * v.k, y: r.top + v.y + y * v.k };
    },
    bodyOf: function (id) {
      var a = S.board.arrows[id];
      var c = a.cells[0];
      return this.screenPoint(c[0] + 0.5, c[1] + 0.5);
    },
    headOf: function (id) {
      var a = S.board.arrows[id];
      var c = a.cells[a.cells.length - 1];
      return this.screenPoint(c[0] + 0.5, c[1] + 0.5);
    },
    tap: function (id) {
      var p = this.bodyOf(id);
      tapAt(p.x - cv.getBoundingClientRect().left, p.y - cv.getBoundingClientRect().top);
    },
    load: function (i) { loadBoard(i); },
    board: function () { return S.board; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

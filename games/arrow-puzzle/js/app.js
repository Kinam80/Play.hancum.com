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
  var elTip, elFit, elToast, elLive;
  var btnList, btnHint, btnUndo, btnRestart, btnSound, btnFit, btnShare, btnClearShare;
  var sheet, sheetScrim, sheetList, chapterStrip, clearCount, btnCloseSheet;
  var clearScrim, clearStage, clearStars, clearRecord, clearShape, clearEyebrow;
  var btnNext, btnClearAgain, btnClearList;

  var W = 0, H = 0, dpr = 1, cellBase = 24, paper = null;

  var S = {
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
    mistakes: 0,
    taps: 0,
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

  var SHARE_URL = 'https://play.hancum.com/games/arrow-puzzle/';
  var SHARE_TITLE = '화살표 퍼즐 — 꼬불꼬불 화살표를 빼내는 힐링 퍼즐';
  var SHARE_TEXT = '판에 얽힌 화살표를 눌러 스르르 빼내는 퍼즐, 한 판 해 볼래?';

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
    }
    return legacyCopy(text);
  }
  function legacyCopy(text) {
    return new Promise(function (res) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch (e) {}
      res();
    });
  }

  function shareGame() {
    if (window.APSfx) { APSfx.unlock(); APSfx.tick(); }
    var data = { title: SHARE_TITLE, text: SHARE_TEXT, url: SHARE_URL };
    if (navigator.share) {
      navigator.share(data).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        copyText(SHARE_URL).then(function () { toast('링크가 복사되었어요!'); });
      });
      return;
    }
    copyText(SHARE_URL).then(function () { toast('링크가 복사되었어요!'); });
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

    var R = 0.40;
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
    var ext = 3.4 * (w + h);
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
    var grad = g.createRadialGradient(W / 2, H * 0.18, 10, W / 2, H * 0.3, Math.max(W, H) * 0.95);
    grad.addColorStop(0, '#fbf6ea');
    grad.addColorStop(1, '#f0e7d6');
    g.fillStyle = grad;
    g.fillRect(0, 0, W, H);
    /* 아주 옅은 점 결 */
    g.fillStyle = 'rgba(150,124,88,.045)';
    for (var y = 6; y < H; y += 11) {
      for (var x = (y % 22 ? 0 : 5); x < W; x += 11) {
        g.beginPath();
        g.arc(x, y, 0.65, 0, Math.PI * 2);
        g.fill();
      }
    }
    paper = c;
  }

  /* ---------------------------------------------------------- 판 그리기 */
  /* 판 실루엣: 칸 테두리를 이어 붙인 뒤 모서리를 다듬어(Chaikin) 부드러운 곡선으로 */
  var boundaryCache = { key: '', loops: null };

  function boundaryLoops(st) {
    var key = st.n + ':' + st.w + 'x' + st.h;
    if (boundaryCache.key === key) return boundaryCache.loops;
    var w = st.w, h = st.h, mask = st.mask, x, y;
    var next = {};
    function add(x0, y0, x1, y1) {
      var k = x0 + ',' + y0;
      (next[k] = next[k] || []).push([x1, y1]);
    }
    for (y = 0; y < h; y++) {
      for (x = 0; x < w; x++) {
        if (!mask[y * w + x]) continue;
        if (y === 0 || !mask[(y - 1) * w + x]) add(x + 1, y, x, y);
        if (x === w - 1 || !mask[y * w + x + 1]) add(x + 1, y + 1, x + 1, y);
        if (y === h - 1 || !mask[(y + 1) * w + x]) add(x, y + 1, x + 1, y + 1);
        if (x === 0 || !mask[y * w + x - 1]) add(x, y, x, y + 1);
      }
    }
    var loops = [];
    var startKeys = Object.keys(next);
    for (var si = 0; si < startKeys.length; si++) {
      while (next[startKeys[si]] && next[startKeys[si]].length) {
        var loop = [];
        var cur = startKeys[si];
        var guard = 0;
        while (guard++ < 4000) {
          var list = next[cur];
          if (!list || !list.length) break;
          var e = list.pop();
          var parts = cur.split(',');
          loop.push([Number(parts[0]), Number(parts[1])]);
          cur = e[0] + ',' + e[1];
          if (cur === startKeys[si]) break;
        }
        if (loop.length > 2) loops.push(loop);
      }
    }
    /* 모서리 다듬기 + 칸을 덮도록 살짝 바깥으로 */
    for (var i = 0; i < loops.length; i++) loops[i] = inflate(chaikin(chaikin(loops[i])), 0.19);
    boundaryCache = { key: key, loops: loops };
    return loops;
  }

  /* 닫힌 점선을 바깥(오른쪽) 법선 방향으로 살짝 밀어 낸다 */
  function inflate(pts, d) {
    var out = [], n = pts.length;
    for (var i = 0; i < n; i++) {
      var a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
      var tx = b[0] - a[0], ty = b[1] - a[1];
      var l = Math.hypot(tx, ty) || 1;
      out.push([pts[i][0] + (ty / l) * d, pts[i][1] - (tx / l) * d]);
    }
    return out;
  }

  function chaikin(pts) {
    var out = [];
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      out.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    return out;
  }

  function boundaryPath(st) {
    var loops = boundaryLoops(st);
    var path = new Path2D();
    for (var i = 0; i < loops.length; i++) {
      var lp = loops[i];
      path.moveTo(lp[0][0], lp[0][1]);
      for (var j = 1; j < lp.length; j++) path.lineTo(lp[j][0], lp[j][1]);
      path.closePath();
    }
    return path;
  }

  function drawBoard() {
    var st = S.stage, w = st.w, h = st.h, x, y;
    var mask = st.mask;
    if (!st._bpath) st._bpath = boundaryPath(st);
    var path = st._bpath;

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    /* 그림자 */
    ctx.save();
    ctx.translate(0.06, 0.12);
    ctx.strokeStyle = 'rgba(150,116,78,.11)';
    ctx.lineWidth = 0.52;
    ctx.stroke(path);
    ctx.restore();

    /* 테두리 */
    ctx.strokeStyle = 'rgba(197,169,134,.45)';
    ctx.lineWidth = 0.54;
    ctx.stroke(path);

    /* 바탕 — 칸 네모 대신 다듬은 곡선으로만 채워 가장자리를 매끈하게 */
    ctx.fillStyle = '#fffdf8';
    ctx.fill(path, 'evenodd');
    ctx.strokeStyle = '#fffdf8';
    ctx.lineWidth = 0.40;
    ctx.stroke(path);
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

  function drawHead(p, dx, dy, pal, scale) {
    var s = 0.44 * (scale || 1);
    var nx = -dy, ny = dx;
    var tipX = p.x + dx * s * 1.06, tipY = p.y + dy * s * 1.06;
    var bx = p.x - dx * s * 0.52, by = p.y - dy * s * 0.52;
    var ax = bx + nx * s * 0.90, ay = by + ny * s * 0.90;
    var cx2 = bx - nx * s * 0.90, cy2 = by - ny * s * 0.90;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(ax, ay);
    ctx.quadraticCurveTo(bx + dx * s * 0.06, by + dy * s * 0.06, cx2, cy2);
    ctx.closePath();
    ctx.fillStyle = pal.base;
    ctx.fill();
    ctx.lineWidth = 0.042;
    ctx.strokeStyle = pal.deep;
    ctx.stroke();
  }

  var RIBBON = 0.31;

  function drawArrow(id, s, alpha) {
    var tr = S.tracks[id];
    var pal = APGen.PALETTE[S.stage.arrows[id].color % APGen.PALETTE.length];
    var pts = subPoints(tr, s, tr.coreLen);
    if (pts.length < 2) return;
    var t = nowMs();

    ctx.globalAlpha = alpha === undefined ? 1 : alpha;

    /* 부드러운 그림자 */
    ctx.save();
    ctx.translate(0.035, 0.075);
    strokePath(pts, RIBBON + 0.035, 'rgba(146,116,82,.16)');
    ctx.restore();

    /* 힌트 빛 */
    if (S.hint.id === id && t < S.hint.until) {
      var pulse = 0.5 + 0.5 * Math.sin((t - (S.hint.until - 2600)) / 220);
      strokePath(pts, RIBBON + 0.46 + pulse * 0.16, 'rgba(232,176,94,' + (0.20 + pulse * 0.20) + ')');
      strokePath(pts, RIBBON + 0.20 + pulse * 0.06, 'rgba(255,240,205,' + (0.35 + pulse * 0.30) + ')');
    }

    /* 몸통 */
    strokePath(pts, RIBBON, pal.base);

    /* 가운데 결 */
    strokePath(pts, RIBBON * 0.34, pal.soft);

    /* 가로막힘 반짝 */
    var nd = S.nudges[id];
    if (nd && t < nd.t0 + nd.dur) {
      var k = (t - nd.t0) / nd.dur;
      ctx.globalAlpha = (alpha === undefined ? 1 : alpha) * (1 - k) * 0.85;
      strokePath(pts, RIBBON + 0.06, '#fff6ee');
      ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    }

    var end = pts[pts.length - 1];
    var prev = pts[Math.max(0, pts.length - 3)];
    var dx = end.x - prev.x, dy = end.y - prev.y;
    var dl = Math.hypot(dx, dy) || 1;
    drawHead(end, dx / dl, dy / dl, pal, 1);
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
    S.mistakes = 0;
    S.taps = 0;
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
    elHudStage.textContent = S.n;
    elHudChapter.textContent = (S.stage && S.stage.tierName ? S.stage.tierName : '') + ' · ' + (S.stage ? (APGen.SHAPE_NAME[S.stage.shape] || '') : '');
    elHudLeft.textContent = remaining();
    elHudMiss.textContent = S.mistakes;
    elHudMissWrap.classList.toggle('zero', S.mistakes === 0);
    btnUndo.disabled = S.removed.length === 0;
  }

  /* ---------------------------------------------------------- 판 열기 */
  function loadStage(n, keepRemoved) {
    S.n = clamp(n, 1, APGen.TOTAL);
    S.stage = APGen.generate(S.n);
    resetState();
    if (keepRemoved && keepRemoved.n === S.n && keepRemoved.removed && keepRemoved.removed.length) {
      applyRemoved(keepRemoved.removed);
      S.mistakes = keepRemoved.mistakes || 0;
      S.taps = keepRemoved.taps || 0;
      updateHud();
    }
    fitBoard();
    elTip.classList.toggle('gone', S.removed.length > 0);
    elTip.textContent = S.removed.length ? '' : '화살표를 눌러 앞길이 트인 것부터 빼내세요';
    saveProgress();
    dirty = true;
  }

  function saveProgress() {
    var s = APStore.get();
    s.current = S.n;
    s.unlocked = Math.max(s.unlocked || 1, S.n);
    s.inProgress = { n: S.n, removed: S.removed.slice(), mistakes: S.mistakes, taps: S.taps };
    APStore.save(s);
  }

  /* ---------------------------------------------------------- 조작 */
  function pickArrow(u) {
    var best = -1, bestD = 1e9;
    for (var id = 0; id < S.stage.arrows.length; id++) {
      if (!S.alive[id] || S.anims[id]) continue;
      var pts = S.tracks[id].pts;
      var core = S.tracks[id].coreLen;
      var cum = S.tracks[id].cum;
      for (var i = 0; i < pts.length; i += 2) {
        if (cum[i] > core) break;
        var dx = pts[i].x - u.x, dy = pts[i].y - u.y;
        var d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = id; }
      }
    }
    return bestD <= 0.36 ? best : -1;   /* 0.6 칸 안쪽 */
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
      dur: 380 + Math.min(240, tr.coreLen * 14),
      travel: tr.len - tr.coreLen * 0.2
    };

    /* 스르르 — 작은 반짝이 */
    var head = tr.head;
    var pal = APGen.PALETTE[a.color % APGen.PALETTE.length];
    for (var i = 0; i < 7; i++) {
      S.parts.push({
        x: head.x + (Math.random() - 0.5) * 0.5,
        y: head.y + (Math.random() - 0.5) * 0.5,
        vx: (Math.random() - 0.5) * 0.9 + a.dir[0] * 0.5,
        vy: (Math.random() - 0.5) * 0.9 + a.dir[1] * 0.5,
        r: 0.05 + Math.random() * 0.05,
        t0: nowMs(),
        dur: 520 + Math.random() * 260,
        color: i % 2 ? pal.soft : pal.base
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

  function useHint() {
    if (S.cleared) return;
    var pick = -1;
    for (var id = 0; id < S.stage.arrows.length; id++) {
      if (S.alive[id] && isFree(id)) { pick = id; break; }
    }
    if (pick < 0) return;
    S.hint = { id: pick, until: nowMs() + 2600 };
    if (window.APSfx) APSfx.hint();
    toast('지금 빠져나갈 수 있는 화살표예요');
    dirty = true;
  }

  /* ---------------------------------------------------------- 스테이지 완료 */
  function starsFor(mistakes) {
    if (mistakes === 0) return 3;
    if (mistakes <= 2) return 2;
    return 1;
  }

  function showClear() {
    var st = S.stage;
    var stars = starsFor(S.mistakes);
    var s = APStore.get();
    var prev = s.cleared[String(S.n)];
    var bestStars = Math.max(stars, prev ? (prev.stars || 0) : 0);
    s.cleared[String(S.n)] = { stars: bestStars, taps: S.taps, mistakes: S.mistakes };
    s.unlocked = Math.max(s.unlocked || 1, Math.min(APGen.TOTAL, S.n + 1));
    s.current = Math.min(APGen.TOTAL, S.n + 1);
    s.plays = (s.plays || 0) + 1;
    s.inProgress = { n: s.current, removed: [], mistakes: 0, taps: 0 };
    APStore.save(s);

    clearStage.textContent = S.n;
    clearEyebrow.textContent = S.n >= APGen.TOTAL ? 'ALL CLEAR' : 'STAGE CLEAR';
    clearStars.innerHTML = [0, 1, 2].map(function (i) {
      return '<i class="' + (i < stars ? 'on' : '') + '"></i>';
    }).join('');
    clearRecord.textContent = '화살표 ' + st.arrows.length + '개 · 부딪힘 ' + S.mistakes + '번';
    clearShape.textContent = (st.tierName || '') + ' · ' + (APGen.SHAPE_NAME[st.shape] || '') + ' 모양';
    btnNext.textContent = S.n >= APGen.TOTAL ? '처음부터' : '다음 스테이지';
    clearScrim.hidden = false;
    if (window.APSfx) APSfx.clear();
    announce('스테이지 ' + S.n + ' 완료. 별 ' + stars + '개.');
  }

  function closeClear() { clearScrim.hidden = true; }

  function goNext() {
    closeClear();
    if (S.n >= APGen.TOTAL) loadStage(1);
    else loadStage(S.n + 1);
  }

  /* ---------------------------------------------------------- 목록 시트 */
  function buildSheet() {
    if (chapterStrip.childElementCount) return;
    chapterStrip.innerHTML = '';
    APGen.TIERS.forEach(function (t, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chapter-btn';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      b.innerHTML = t.name + '<small>' + t.from + '–' + t.to + '</small>';
      b.addEventListener('click', function () { selectChapter(i); });
      chapterStrip.appendChild(b);
    });
    sheetList.innerHTML = '';
    APGen.TIERS.forEach(function (t, i) {
      var g = document.createElement('div');
      g.className = 'stage-grid';
      g.dataset.chapter = i;
      g.hidden = i !== 0;
      sheetList.appendChild(g);
    });
  }

  function selectChapter(i) {
    var btns = chapterStrip.querySelectorAll('.chapter-btn');
    for (var k = 0; k < btns.length; k++) btns[k].setAttribute('aria-selected', k === i ? 'true' : 'false');
    var grids = sheetList.querySelectorAll('.stage-grid');
    for (var g = 0; g < grids.length; g++) grids[g].hidden = Number(grids[g].dataset.chapter) !== i;
    sheetList.scrollTop = 0;
  }

  function fillSheet() {
    buildSheet();
    var save = APStore.get();
    var unlocked = save.unlocked || 1;
    var grids = sheetList.querySelectorAll('.stage-grid');
    APGen.TIERS.forEach(function (t, i) {
      var g = grids[i];
      g.innerHTML = '';
      for (var n = t.from; n <= t.to; n++) {
        (function (n) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'stage-btn';
          var stars = APStore.stars(n);
          var locked = n > unlocked;
          if (locked) b.classList.add('locked');
          else if (stars) b.classList.add('cleared');
          if (n === S.n) b.classList.add('current');
          b.innerHTML = '<span>' + n + '</span>' +
            '<span class="dots"><i class="' + (stars > 0 ? '' : 'off') + '"></i><i class="' + (stars > 1 ? '' : 'off') + '"></i><i class="' + (stars > 2 ? '' : 'off') + '"></i></span>';
          b.setAttribute('aria-label', '스테이지 ' + n + (locked ? ' (잠김)' : '') + (stars ? ', 별 ' + stars + '개' : ''));
          if (!locked) {
            b.addEventListener('click', function () {
              closeSheet();
              loadStage(n);
            });
          }
          g.appendChild(b);
        })(n);
      }
    });
    clearCount.textContent = APStore.clearedCount();
  }

  function openSheet() {
    fillSheet();
    var cur = APGen.TIERS.findIndex(function (t) { return S.n >= t.from && S.n <= t.to; });
    selectChapter(Math.max(0, cur));
    var activeGrid = sheetList.querySelectorAll('.stage-grid')[Math.max(0, cur)];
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
    btnShare.addEventListener('click', shareGame);
    btnClearShare.addEventListener('click', shareGame);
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
    window.addEventListener('resize', function () { resize(); });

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
    btnRestart = $('btnRestart'); btnSound = $('btnSound'); btnFit = $('btnFit');
    btnShare = $('btnShare'); btnClearShare = $('btnClearShare');
    sheet = $('stageSheet'); sheetScrim = $('sheetScrim'); sheetList = $('stageList');
    chapterStrip = $('chapterStrip'); clearCount = $('clearCount'); btnCloseSheet = $('btnCloseSheet');
    clearScrim = $('clearScrim'); clearStage = $('clearStage'); clearStars = $('clearStars');
    clearRecord = $('clearRecord'); clearShape = $('clearShape'); clearEyebrow = $('clearEyebrow');
    btnNext = $('btnNext'); btnClearAgain = $('btnClearAgain'); btnClearList = $('btnClearList');

    bind();

    APStore.init().then(function (save) {
      var settings = APStore.settings();
      S.muted = !!settings.muted;
      if (window.APSfx) APSfx.setMuted(S.muted);
      btnSound.classList.toggle('muted', S.muted);
      btnSound.setAttribute('aria-pressed', S.muted ? 'false' : 'true');

      var n = save.current || 1;
      var keep = save.inProgress || null;
      resize();
      loadStage(n, keep);
      requestAnimationFrame(loop);
      /* 미리 다음 판을 만들어 둔다 (넘어갈 때 즉시 뜨도록) */
      setTimeout(function () {
        if (S.n < APGen.TOTAL) APGen.generate(S.n + 1);
      }, 900);
    });
  }

  /* 검증용 (개발 도구에서만 쓴다) */
  window.APDebug = {
    state: function () {
      return {
        n: S.n, w: S.stage.w, h: S.stage.h, shape: S.stage.shape,
        arrows: S.stage.arrows.length, alive: S.alive.slice(),
        remaining: remaining(), mistakes: S.mistakes, taps: S.taps,
        cleared: S.cleared, zoom: S.zoom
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
    load: function (n) { loadStage(n); }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

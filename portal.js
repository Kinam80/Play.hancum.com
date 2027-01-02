/* =====================================================================
   Play.hancum — 게임 포털 스크립트
   games.js 의 GAMES 목록을 읽어 카드를 그리고, 필터와 진행 배지를 다룹니다.
   ===================================================================== */
(function () {
  'use strict';

  var FONT = "'Pretendard','Pretendard Variable','Apple SD Gothic Neo','Noto Sans KR',system-ui,sans-serif";
  var FABRIC = '#f2e9d9';

  var grid, filtersBox, chipsBox, emptyState, countEl;
  var cardEls = [];
  var activeCat = '전체';
  var firstRender = true;

  /* 주소에 ?dev=1 을 붙인 점검 화면에서만 버전 배지(#verBadge)를 보여 준다 — 평소 방문자에게는 숨김 */
  try {
    if (/[?&]dev=1(?:&|#|$)/.test(String(location.search || ''))) document.documentElement.classList.add('is-dev');
  } catch (e) {}

  /* ------------------------------------------------------------ 도우미 */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function mix(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    return 'rgb(' + Math.round(A[0] + (B[0] - A[0]) * t) + ',' +
      Math.round(A[1] + (B[1] - A[1]) * t) + ',' +
      Math.round(A[2] + (B[2] - A[2]) * t) + ')';
  }
  function shade(hex, amt) {
    var c = hexToRgb(hex);
    var f = function (v) { return Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)); };
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* ------------------------------------------------------------ 저장된 진행 */
  function readProgress(game) {
    var out = { done: 0, active: 0, stitches: 0, pct: 0 };
    if (!game || !game.progress) return out;
    var raw;
    try {
      raw = JSON.parse(localStorage.getItem(game.progress.key) || '{}');
    } catch (e) { return out; }
    if (!raw || typeof raw !== 'object') return out;

    Object.keys(raw).forEach(function (id) {
      var e = raw[id];
      if (!e || typeof e.bits !== 'string') return;
      var buf;
      try { buf = atob(e.bits); } catch (err) { return; }
      var n = 0;
      for (var i = 0; i < buf.length; i++) if (buf.charCodeAt(i)) n++;
      out.stitches += n;
      if (e.done) out.done++;
      else if (n > 0) out.active++;
    });

    var total = game.progress.totalStitches;
    if (total) out.pct = clamp(Math.round(out.stitches / total * 100), 0, 100);
    return out;
  }

  function readRuneQuick() {
    try {
      var q = JSON.parse(localStorage.getItem('rb.quick.v1') || 'null');
      if (!q || typeof q !== 'object') return null;
      return q;
    } catch (e) { return null; }
  }

  function runeBadge() {
    var q = readRuneQuick();
    if (!q || !q.cleared) return '';
    return '스테이지 ' + (q.unlockedStage || 1) + ' · ★' + (q.stars || 0);
  }

  function readMergeQuick() {
    try {
      var raw = JSON.parse(localStorage.getItem('mk.save.v2') || 'null');
      if (!raw || typeof raw !== 'object') return null;
      return { level: raw.level || 1, gold: raw.gold || 0, quest: (raw.questIdx || 0) };
    } catch (e) { return null; }
  }

  function mergeBadge() {
    var m = readMergeQuick();
    if (!m) return '';
    return '왕국 Lv.' + m.level;
  }

  function readWaterQuick() {
    try {
      var raw = JSON.parse(localStorage.getItem('ws.save.v1') || 'null');
      if (!raw || typeof raw !== 'object') return null;
      return {
        unlocked: raw.unlocked || 1,
        cleared: Object.keys(raw.cleared || {}).length
      };
    } catch (e) { return null; }
  }

  function waterBadge() {
    var w = readWaterQuick();
    if (!w || !w.cleared) return '';
    return '스테이지 ' + w.unlocked + ' · ★' + w.cleared;
  }

  function statusBadge(p) {
    if (p.active && p.done) return '완성 ' + p.done + ' · 진행 중 ' + p.active;
    if (p.done) return '완성 ' + p.done + '개';
    if (p.active) return '진행 중 · ' + p.active + '개 도안';
    return '';
  }

  /* ------------------------------------------------------------ 대문 순서 · 신작 · 오늘의 한 판 */
  // 한국 시간(KST)으로 오늘이 며칠째인지 — 날짜마다 같은 게임이 나오게 하는 씨앗
  function kstDayNumber() {
    return Math.floor((Date.now() + 9 * 3600 * 1000) / 86400000);
  }

  // 게임 목록 순서: games.js FEATURED 에 적힌 게임이 그 순서대로 먼저, 나머지는 등록순 그대로.
  function orderedLive() {
    var feat = (typeof FEATURED !== 'undefined' && FEATURED) ? FEATURED : [];
    var live = GAMES.filter(function (g) { return g.status === 'live'; });
    var head = [], tail = [];
    live.forEach(function (g) {
      if (feat.indexOf(g.id) >= 0) head.push(g); else tail.push(g);
    });
    head.sort(function (a, b) { return feat.indexOf(a.id) - feat.indexOf(b.id); });
    return head.concat(tail);
  }

  // 등록 7일 안(한국 날짜 기준)이면 신작 — 카드에 NEW 배지
  function isNewGame(g) {
    if (!g || !g.released) return false;
    var p = String(g.released).split('-');
    if (p.length !== 3) return false;
    var rel = Math.round(Date.UTC(+p[0], +p[1] - 1, +p[2]) / 86400000);
    var diff = kstDayNumber() - rel;
    return diff >= 0 && diff < 7;
  }

  /* ------------------------------------------------------------ 캔버스: 천 */
  function paintFabric(ctx, W, H, base) {
    ctx.fillStyle = base || FABRIC;
    ctx.fillRect(0, 0, W, H);

    var weave = Math.max(3, Math.min(W, H) / 46);
    var x, y;
    ctx.fillStyle = 'rgba(255,255,255,.42)';
    for (y = 0; y < H; y += weave * 2) {
      for (x = 0; x < W; x += weave * 2) ctx.fillRect(x, y, weave, weave);
    }
    ctx.fillStyle = 'rgba(198,178,148,.15)';
    for (y = 0; y < H; y += weave * 2) {
      for (x = 0; x < W; x += weave * 2) ctx.fillRect(x + weave, y + weave, weave, weave);
    }

    var g = ctx.createRadialGradient(W * 0.5, H * 0.4, Math.min(W, H) * 0.08, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    g.addColorStop(0, 'rgba(255,255,255,.34)');
    g.addColorStop(1, 'rgba(143,112,78,.16)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  /* ------------------------------------------------------------ 캔버스: 십자수 미리보기 */
  function makeLayer(W, H, dpr) {
    var layer = document.createElement('canvas');
    layer.width = Math.max(1, Math.round(W * dpr));
    layer.height = Math.max(1, Math.round(H * dpr));
    var lc = layer.getContext('2d');
    lc.setTransform(dpr, 0, 0, dpr, 0, 0);
    paintFabric(lc, W, H);
    return layer;
  }

  function stitchX(ctx, px, py, cell, hex, p) {
    var inset = cell * 0.17;
    var x0 = px + inset, y0 = py + inset;
    var x1 = px + cell - inset, y1 = py + cell - inset;
    var cx = px + cell / 2, cy = py + cell / 2;

    ctx.globalAlpha = p;

    roundRect(ctx, px + cell * 0.07, py + cell * 0.07, cell * 0.86, cell * 0.86, cell * 0.1);
    ctx.fillStyle = mix(hex, FABRIC, 0.12);
    ctx.fill();

    var ax0 = cx + (x0 - cx) * p, ay0 = cy + (y0 - cy) * p;
    var ax1 = cx + (x1 - cx) * p, ay1 = cy + (y1 - cy) * p;

    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, cell * 0.33);
    ctx.strokeStyle = shade(hex, -0.09);
    ctx.beginPath();
    ctx.moveTo(ax0, ay0);
    ctx.lineTo(ax1, ay1);
    ctx.stroke();

    ctx.lineWidth = Math.max(1, cell * 0.29);
    ctx.strokeStyle = hex;
    ctx.beginPath();
    ctx.moveTo(cx + (x1 - cx) * p, cy + (y0 - cy) * p);
    ctx.lineTo(cx + (x0 - cx) * p, cy + (y1 - cy) * p);
    ctx.stroke();

    ctx.globalAlpha = 1;
  }

  function paintStitchThumb(canvas, spec, animate) {
    if (!canvas || !spec || !spec.grid) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var layer = makeLayer(W, H, dpr);

    var pad = Math.min(W, H) * 0.055;
    var cell = Math.min((W - pad * 2) / spec.w, (H - pad * 2) / spec.h);
    var ox = (W - cell * spec.w) / 2;
    var oy = (H - cell * spec.h) / 2;
    var cells = [];
    var maxDelay = 0;
    for (var i = 0; i < spec.grid.length; i++) {
      var code = spec.grid.charCodeAt(i);
      var num = code >= 48 && code <= 57 ? code - 48 : (code >= 97 && code <= 122 ? code - 87 : 0);
      if (!num || !spec.colors[num - 1]) continue;
      var gx = i % spec.w, gy = (i / spec.w) | 0;
      var delay = (gx + gy) * 14;
      if (delay > maxDelay) maxDelay = delay;
      cells.push({ x: gx, y: gy, num: num, delay: delay });
    }

    function frame(t) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(layer, 0, 0);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        var px = ox + c.x * cell, py = oy + c.y * cell;
        var hex = spec.colors[c.num - 1];
        var p = clamp((t - c.delay) / 260, 0, 1);
        if (p > 0) stitchX(ctx, px, py, cell, hex, p);
      }
    }

    if (!animate) { frame(1e9); return; }

    var start = 0;
    var total = maxDelay + 320;
    function tick(ts) {
      if (!start) start = ts;
      var t = ts - start;
      frame(t);
      if (t < total) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 캔버스: 룬브레이크 */
  var RUNE_DEFS = {
    flame:     { c: '#ef5a45', l: '#ff9a7a', d: '#9c2418' },
    water:     { c: '#3f8fe0', l: '#8ccbff', d: '#1a4f96' },
    life:      { c: '#45b56a', l: '#8fe8ab', d: '#1b683c' },
    lightning: { c: '#f0b53c', l: '#ffe08c', d: '#a26a10' },
    magic:     { c: '#9a6ce8', l: '#cfadff', d: '#54279c' },
    moon:      { c: '#c3cfe2', l: '#ffffff', d: '#6f7e9a' }
  };
  var RUNE_LAYOUT = [
    { t: 'magic',     x: .09, y: .15, s: .29, layer: 0 },
    { t: 'moon',      x: .40, y: .07, s: .29, layer: 0 },
    { t: 'water',     x: .13, y: .45, s: .30, layer: 0 },
    { t: 'life',      x: .63, y: .30, s: .28, layer: 1 },
    { t: 'lightning', x: .30, y: .36, s: .34, layer: 1 },
    { t: 'flame',     x: .42, y: .53, s: .38, layer: 2 }
  ];

  function runeEmblem(ctx, type, cx, cy, r) {
    ctx.save();
    ctx.translate(cx - r, cy - r);
    ctx.scale((r * 2) / 24, (r * 2) / 24);
    ctx.fillStyle = '#fffaf0';
    ctx.strokeStyle = 'rgba(0,0,0,.28)';
    ctx.lineWidth = 1.7;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    switch (type) {
      case 'flame':
        ctx.moveTo(12.4, 2.4);
        ctx.bezierCurveTo(12.6, 5.8, 15.1, 7.1, 16.5, 9.4);
        ctx.bezierCurveTo(18.2, 12.2, 18.2, 15.6, 16.2, 17.9);
        ctx.bezierCurveTo(14.4, 20, 11.2, 20.6, 8.7, 19.4);
        ctx.bezierCurveTo(5.8, 18, 4.5, 14.8, 5.5, 11.9);
        ctx.bezierCurveTo(6.3, 9.8, 7.9, 8.6, 9.4, 7.2);
        ctx.bezierCurveTo(10.9, 5.7, 12.1, 4.4, 12.4, 2.4);
        ctx.closePath();
        ctx.fill();
        break;
      case 'water':
        ctx.strokeStyle = '#fffaf0';
        ctx.beginPath();
        ctx.moveTo(3, 9.2);
        ctx.bezierCurveTo(5.4, 5.6, 8.1, 5.6, 10.5, 9.2);
        ctx.bezierCurveTo(12.9, 12.8, 15.6, 12.8, 18, 9.2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(3, 14.6);
        ctx.bezierCurveTo(5.4, 11, 8.1, 11, 10.5, 14.6);
        ctx.bezierCurveTo(12.9, 18.2, 15.6, 18.2, 18, 14.6);
        ctx.stroke();
        break;
      case 'life':
        ctx.moveTo(19.2, 3.4);
        ctx.bezierCurveTo(20.2, 10.4, 15.9, 17.2, 9.6, 18.6);
        ctx.bezierCurveTo(6.8, 19.2, 4.4, 17.5, 4.3, 14.9);
        ctx.bezierCurveTo(4.2, 11.6, 6.7, 9.4, 9.4, 8.1);
        ctx.bezierCurveTo(12.8, 6.5, 16.4, 5.8, 19.2, 3.4);
        ctx.closePath();
        ctx.fill();
        break;
      case 'lightning':
        ctx.moveTo(13.4, 2.6);
        ctx.lineTo(5.6, 13.1);
        ctx.lineTo(10.6, 13.1);
        ctx.lineTo(9.4, 21.2);
        ctx.lineTo(17.8, 10.2);
        ctx.lineTo(12.6, 10.2);
        ctx.closePath();
        ctx.fill();
        break;
      case 'magic':
        ctx.moveTo(12, 2.4);
        ctx.quadraticCurveTo(13.6, 9.2, 21.4, 12);
        ctx.quadraticCurveTo(13.6, 14.8, 12, 21.6);
        ctx.quadraticCurveTo(10.4, 14.8, 2.6, 12);
        ctx.quadraticCurveTo(10.4, 9.2, 12, 2.4);
        ctx.closePath();
        ctx.fill();
        break;
      case 'moon':
        ctx.moveTo(14.6, 3.1);
        ctx.bezierCurveTo(9.2, 4.4, 5.6, 8.6, 5.6, 13.1);
        ctx.bezierCurveTo(5.6, 17.6, 9.2, 20.4, 14.6, 20.9);
        ctx.bezierCurveTo(10.4, 18.6, 8.6, 15.8, 8.6, 12);
        ctx.bezierCurveTo(8.6, 8.2, 10.4, 5.4, 14.6, 3.1);
        ctx.closePath();
        ctx.fill();
        break;
    }
    ctx.restore();
  }

  function paintRuneTile(ctx, type, x, y, s, opts) {
    opts = opts || {};
    var def = RUNE_DEFS[type] || RUNE_DEFS.magic;
    var pad = s * 0.045;
    var size = s - pad * 2;
    var r = size * 0.26;

    ctx.save();
    if (opts.layer > 0) {
      ctx.shadowColor = 'rgba(0,0,0,.55)';
      ctx.shadowBlur = s * (0.10 + opts.layer * 0.03);
      ctx.shadowOffsetY = s * 0.045;
    }
    var g = ctx.createLinearGradient(x, y, x + size * 0.4, y + size);
    g.addColorStop(0, def.l);
    g.addColorStop(0.45, def.c);
    g.addColorStop(1, def.d);
    roundRect(ctx, x + pad, y + pad, size, size, r);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = Math.max(1, s * 0.028);
    ctx.strokeStyle = 'rgba(255,255,255,.30)';
    ctx.stroke();

    // embossed inner face
    var inset = size * 0.14;
    roundRect(ctx, x + pad + inset, y + pad + inset, size - inset * 2, size - inset * 2, r * 0.7);
    ctx.fillStyle = 'rgba(10,8,22,.18)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.16)';
    ctx.lineWidth = Math.max(0.8, s * 0.014);
    ctx.stroke();

    var cx = x + pad + size / 2, cy = y + pad + size / 2;
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,.28)';
    ctx.shadowBlur = s * 0.06;
    runeEmblem(ctx, type, cx, cy, size * 0.30);
    ctx.restore();

    if (opts.dim) {
      roundRect(ctx, x + pad, y + pad, size, size, r);
      ctx.fillStyle = 'rgba(9,7,18,.46)';
      ctx.fill();
    }
  }

  function paintRunebreakThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    function frame(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      var bg = ctx.createRadialGradient(W * 0.5, H * 0.36, Math.min(W, H) * 0.05, W * 0.5, H * 0.52, Math.max(W, H) * 0.78);
      bg.addColorStop(0, '#2e2552');
      bg.addColorStop(0.5, '#1b1531');
      bg.addColorStop(1, '#0c0a16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 유적 아치 실루엣
      ctx.save();
      ctx.strokeStyle = 'rgba(232,180,81,.13)';
      ctx.lineWidth = Math.max(1, W / 160);
      ctx.beginPath();
      ctx.moveTo(W * 0.14, H * 0.92);
      ctx.lineTo(W * 0.14, H * 0.36);
      ctx.quadraticCurveTo(W * 0.5, H * 0.06, W * 0.86, H * 0.36);
      ctx.lineTo(W * 0.86, H * 0.92);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(W * 0.24, H * 0.92);
      ctx.lineTo(W * 0.24, H * 0.42);
      ctx.quadraticCurveTo(W * 0.5, H * 0.19, W * 0.76, H * 0.42);
      ctx.stroke();
      ctx.restore();

      // 룬 원
      var cx = W * 0.5, cy = H * 0.5, rad = Math.min(W, H) * 0.44;
      ctx.save();
      ctx.strokeStyle = 'rgba(232,180,81,.30)';
      ctx.lineWidth = Math.max(1, W / 190);
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, Math.PI * 2); ctx.stroke();
      ctx.strokeStyle = 'rgba(232,180,81,.16)';
      ctx.setLineDash([2, 7]);
      ctx.beginPath(); ctx.arc(cx, cy, rad * 0.86, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      for (var k = 0; k < 8; k++) {
        var a = (k / 8) * Math.PI * 2 + Math.PI / 8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * rad * 0.93, cy + Math.sin(a) * rad * 0.93);
        ctx.lineTo(cx + Math.cos(a) * rad * 1.0, cy + Math.sin(a) * rad * 1.0);
        ctx.strokeStyle = 'rgba(232,180,81,.42)';
        ctx.stroke();
      }
      ctx.restore();

      // 가운데 빛무리
      var glow = ctx.createRadialGradient(W * 0.55, H * 0.6, 0, W * 0.55, H * 0.6, W * 0.42);
      glow.addColorStop(0, 'rgba(255,214,140,.18)');
      glow.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      var ordered = RUNE_LAYOUT.slice().sort(function (a, b) { return a.layer - b.layer; });
      for (var i = 0; i < ordered.length; i++) {
        var q = ordered[i];
        var delay = i * 90 + q.layer * 60;
        var p = t == null ? 1 : clamp((t - delay) / 520, 0, 1);
        if (p <= 0) continue;
        var s = W * q.s;
        var x = W * q.x;
        var y = H * q.y + (1 - p) * 10;
        ctx.save();
        ctx.globalAlpha = p;
        paintRuneTile(ctx, q.t, x, y, s, { layer: q.layer, dim: q.layer === 0 && false });
        ctx.restore();
      }

      // 반짝임
      var spark = 0.5 + 0.5 * Math.sin((t || 0) / 620);
      ctx.save();
      ctx.globalAlpha = 0.25 + spark * 0.45;
      ctx.fillStyle = '#ffe6ac';
      var sx = W * 0.79, sy = H * 0.20;
      ctx.beginPath();
      ctx.moveTo(sx, sy - H * 0.035);
      ctx.quadraticCurveTo(sx + W * 0.008, sy - H * 0.008, sx + W * 0.035, sy);
      ctx.quadraticCurveTo(sx + W * 0.008, sy + H * 0.008, sx, sy + H * 0.035);
      ctx.quadraticCurveTo(sx - W * 0.008, sy + H * 0.008, sx - W * 0.035, sy);
      ctx.quadraticCurveTo(sx - W * 0.008, sy - H * 0.008, sx, sy - H * 0.035);
      ctx.fill();
      ctx.restore();

      // 비네트
      var vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,.42)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    if (!animate) { frame(null); return; }
    var start = 0;
    function tick(ts) {
      if (!start) start = ts;
      var t = ts - start;
      frame(t);
      if (t < 1400) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 캔버스: 머지 킹덤 */
  function paintMergeThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var ITEMS = ['wood', 'wheat', 'stone', 'coin', 'bread', 'gem', 'log', 'crystal'];
    var cols = 4, rows = 2;
    var ox = W * 0.50;
    var cell = Math.max(18, Math.min((W - ox - W * 0.055) / cols, H * 0.27));
    var bw = cols * cell, bh = rows * cell;
    var oy = H * 0.50;

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 양피지
      var bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f6e8cc');
      bg.addColorStop(0.55, '#ecd9b4');
      bg.addColorStop(1, '#dcc199');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 능선
      ctx.save();
      ctx.fillStyle = 'rgba(120,150,96,.20)';
      ctx.beginPath();
      ctx.moveTo(0, H * 0.64);
      ctx.quadraticCurveTo(W * 0.22, H * 0.48, W * 0.46, H * 0.62);
      ctx.quadraticCurveTo(W * 0.70, H * 0.76, W, H * 0.58);
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath();
      ctx.fill();
      ctx.restore();

      // 해
      var sun = ctx.createRadialGradient(W * 0.83, H * 0.15, 0, W * 0.83, H * 0.15, W * 0.17);
      sun.addColorStop(0, 'rgba(255,244,196,.95)');
      sun.addColorStop(1, 'rgba(255,224,140,0)');
      ctx.fillStyle = sun;
      ctx.beginPath(); ctx.arc(W * 0.83, H * 0.15, W * 0.17, 0, Math.PI * 2); ctx.fill();

      // 성
      var cx = W * 0.235, cy = H * 0.50, s = Math.min(W * 0.38, H * 0.30);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = '#b9c6d1';
      ctx.fillRect(-s * 0.62, -s * 0.05, s * 1.24, s * 0.52);
      ctx.fillStyle = '#a3b1bd';
      for (var i = 0; i < 5; i++) ctx.fillRect(-s * 0.62 + i * s * 0.26, -s * 0.17, s * 0.16, s * 0.13);
      ctx.fillStyle = '#cdd8e1';
      ctx.fillRect(-s * 0.20, -s * 0.52, s * 0.40, s * 0.50);
      ctx.fillStyle = '#c2453f';
      ctx.beginPath();
      ctx.moveTo(-s * 0.26, -s * 0.52); ctx.lineTo(0, -s * 0.80); ctx.lineTo(s * 0.26, -s * 0.52);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6b4a2a';
      ctx.beginPath();
      ctx.moveTo(-s * 0.10, s * 0.47); ctx.lineTo(-s * 0.10, s * 0.16);
      ctx.quadraticCurveTo(0, s * 0.02, s * 0.10, s * 0.16);
      ctx.lineTo(s * 0.10, s * 0.47); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = Math.max(1, s * 0.03);
      ctx.beginPath(); ctx.moveTo(0, -s * 0.78); ctx.lineTo(0, -s * 0.98); ctx.stroke();
      ctx.fillStyle = '#e8b451';
      ctx.beginPath(); ctx.moveTo(0, -s * 0.98); ctx.lineTo(s * 0.24, -s * 0.88); ctx.lineTo(0, -s * 0.80);
      ctx.closePath(); ctx.fill();
      ctx.restore();

      // 머지 보드 판
      var pad = cell * 0.14;
      var plate = ctx.createLinearGradient(ox, oy, ox, oy + bh);
      plate.addColorStop(0, '#e6cba2');
      plate.addColorStop(1, '#c9a678');
      ctx.fillStyle = plate;
      roundRect(ctx, ox - pad, oy - pad, bw + pad * 2, bh + pad * 2, cell * 0.28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(92,62,32,.45)';
      ctx.lineWidth = Math.max(1, cell * 0.045);
      ctx.stroke();

      // 아이템 타일
      for (var k = 0; k < cols * rows; k++) {
        var col = k % cols, row = Math.floor(k / cols);
        var x = ox + col * cell + cell * 0.06;
        var y = oy + row * cell + cell * 0.06;
        var sz = cell * 0.88;
        var p = (t == null) ? 1 : clamp((t - (k * 80 + 90)) / 420, 0, 1);
        if (p <= 0) continue;
        var sc = 0.62 + 0.38 * easeOutBack(p);
        ctx.save();
        ctx.globalAlpha = Math.min(1, p * 1.8);
        ctx.translate(x + sz / 2, y + sz / 2);
        ctx.scale(sc, sc);
        paintMergeTile(ctx, ITEMS[k % ITEMS.length], -sz / 2, -sz / 2, sz);
        ctx.restore();
      }

      // 반짝임
      var tw = 0.5 + 0.5 * Math.sin((t || 0) / 520);
      ctx.save();
      ctx.globalAlpha = 0.3 + tw * 0.5;
      ctx.fillStyle = '#fff8dc';
      star4(ctx, ox + bw * 0.78, oy - cell * 0.02, cell * 0.17);
      star4(ctx, ox - cell * 0.05, oy + bh * 0.55, cell * 0.10);
      ctx.restore();

      // 비네트
      var vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(60,40,18,.30)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    if (!animate) { render(null); return; }
    var start = 0;
    function tick(ts) {
      if (!start) start = ts;
      var t = ts - start;
      render(t);
      if (t < 1400) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  function easeOutBack(p) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function star4(ctx, x, y, r) {
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.18, y - r * 0.18, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.18, y + r * 0.18, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.18, y + r * 0.18, x - r, y);
    ctx.quadraticCurveTo(x - r * 0.18, y - r * 0.18, x, y - r);
    ctx.fill();
  }

  var MERGE_TINT = {
    wood: ['#fbf0dc', '#d3a068'], wheat: ['#fff7de', '#e0b452'],
    stone: ['#f2f7fa', '#b6c4d0'], coin: ['#fff6d8', '#e3b93f'],
    bread: ['#fbeed6', '#c9873f'], gem: ['#f3edff', '#a98ae0'],
    log: ['#fbf0dc', '#b07b46'], crystal: ['#eef6ff', '#6fa8dc']
  };

  function paintMergeTile(ctx, kind, x, y, size) {
    var tone = MERGE_TINT[kind] || MERGE_TINT.wood;
    var r = size * 0.24, pad = size * 0.04;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = '#3a2410';
    roundRect(ctx, x + pad, y + pad * 2, size - pad * 2, size - pad * 2, r);
    ctx.fill();
    ctx.restore();
    var g = ctx.createLinearGradient(x, y, x, y + size);
    g.addColorStop(0, tone[0]);
    g.addColorStop(1, tone[1]);
    roundRect(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, r);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(86,56,26,.45)';
    ctx.lineWidth = Math.max(1, size * 0.03);
    ctx.stroke();

    var cx = x + size / 2, cy = y + size / 2, s = size * 0.34;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    if (kind === 'wood' || kind === 'log') {
      roundRect(ctx, -0.62, -0.24, 1.14, 0.48, 0.2);
      ctx.fillStyle = '#b07b46'; ctx.fill();
      ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = 0.08; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0.54, 0, 0.16, 0.24, 0, 0, 6.3);
      ctx.fillStyle = '#efd3a6'; ctx.fill();
      ctx.strokeStyle = '#a97640'; ctx.lineWidth = 0.06; ctx.stroke();
    } else if (kind === 'wheat') {
      for (var i = -1; i <= 1; i++) {
        ctx.strokeStyle = '#c8a047'; ctx.lineWidth = 0.10; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(i * 0.28, 0.5); ctx.lineTo(i * 0.28, -0.3); ctx.stroke();
        ctx.fillStyle = '#f0cd6e';
        for (var k = 0; k < 3; k++) {
          ctx.beginPath(); ctx.ellipse(i * 0.28 - 0.11, -0.22 + k * 0.18, 0.09, 0.06, -0.5, 0, 6.3); ctx.fill();
          ctx.beginPath(); ctx.ellipse(i * 0.28 + 0.11, -0.22 + k * 0.18, 0.09, 0.06, 0.5, 0, 6.3); ctx.fill();
        }
      }
    } else if (kind === 'stone') {
      ctx.beginPath();
      ctx.moveTo(-0.5, 0.3); ctx.lineTo(-0.42, -0.14); ctx.lineTo(-0.06, -0.42);
      ctx.lineTo(0.34, -0.28); ctx.lineTo(0.5, 0.14); ctx.lineTo(0.24, 0.42);
      ctx.lineTo(-0.24, 0.42); ctx.closePath();
      ctx.fillStyle = '#c3cfd9'; ctx.fill();
      ctx.strokeStyle = '#6b7884'; ctx.lineWidth = 0.07; ctx.stroke();
    } else if (kind === 'coin') {
      ctx.beginPath(); ctx.ellipse(0, 0.04, 0.46, 0.44, 0, 0, 6.3);
      ctx.fillStyle = '#e8be45'; ctx.fill();
      ctx.strokeStyle = '#a8831d'; ctx.lineWidth = 0.07; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(0, 0.04, 0.28, 0.26, 0, 0, 6.3);
      ctx.strokeStyle = '#b58f24'; ctx.lineWidth = 0.05; ctx.stroke();
    } else if (kind === 'bread') {
      ctx.beginPath(); ctx.ellipse(0, 0.04, 0.52, 0.4, 0, 0, 6.3);
      ctx.fillStyle = '#c9873f'; ctx.fill();
      ctx.strokeStyle = '#7d4a19'; ctx.lineWidth = 0.07; ctx.stroke();
      ctx.strokeStyle = '#f2d7a8'; ctx.lineWidth = 0.08;
      ctx.beginPath(); ctx.moveTo(-0.22, -0.2); ctx.quadraticCurveTo(-0.1, 0, -0.16, 0.2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0.1, -0.24); ctx.quadraticCurveTo(0.18, 0, 0.12, 0.2); ctx.stroke();
    } else if (kind === 'gem' || kind === 'crystal') {
      ctx.beginPath();
      ctx.moveTo(0, -0.5); ctx.lineTo(0.34, -0.08); ctx.lineTo(0.2, 0.46);
      ctx.lineTo(-0.2, 0.46); ctx.lineTo(-0.34, -0.08); ctx.closePath();
      ctx.fillStyle = kind === 'gem' ? '#a98ae0' : '#6fa8dc'; ctx.fill();
      ctx.strokeStyle = kind === 'gem' ? '#5b4489' : '#2f6485'; ctx.lineWidth = 0.07; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath();
      ctx.moveTo(0, -0.42); ctx.lineTo(0.12, -0.06); ctx.lineTo(-0.04, 0.28); ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // 단계 배지
    var br = size * 0.16;
    ctx.beginPath(); ctx.arc(x + size - pad - br, y + size - pad - br, br, 0, 6.3);
    ctx.fillStyle = '#f6efdd';
    ctx.fill();
    ctx.strokeStyle = 'rgba(92,62,32,.35)';
    ctx.lineWidth = Math.max(1, size * 0.018);
    ctx.stroke();
    ctx.fillStyle = '#5a4023';
    ctx.font = '700 ' + (br * 1.2).toFixed(1) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(1 + (kind.length % 3)), x + size - pad - br, y + size - pad - br + br * 0.06);
  }

  /* ------------------------------------------------------------ 캔버스: 준비 중 */
  /* 물감 병 5개 — 카드 썸네일 */
  function paintWaterThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var PAL = ['#e8564f', '#f2903c', '#f0c645', '#a8cf52', '#2ab3a3',
               '#49c3e8', '#4a7bdc', '#a06ad6', '#ef7aa8'];
    var LAYERS = [
      [0, 4, 7, 1],
      [2, 0, 5, 8],
      [],
      [3, 6, 1, 2],
      [7, 5, 4, 0]
    ];
    var CORKED = 4;

    function bottle(x, y, w, h, layers, cork, t) {
      var neckH = h * 0.16, lipH = h * 0.05, r = w * 0.26;
      var bx = x, by = y + neckH, bw = w, bh = h - neckH;
      var nx = x + (w - w * 0.5) / 2;

      // 그림자
      ctx.save();
      ctx.translate(x + w / 2, y + h + 2);
      ctx.scale(1, 0.22);
      var sh = ctx.createRadialGradient(0, 0, 1, 0, 0, w * 0.55);
      sh.addColorStop(0, 'rgba(56,66,84,.18)');
      sh.addColorStop(1, 'rgba(56,66,84,0)');
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.arc(0, 0, w * 0.55, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      // 유리 몸통
      function glassPath() {
        ctx.beginPath();
        ctx.moveTo(nx, y + lipH);
        ctx.lineTo(nx, by - 7);
        ctx.bezierCurveTo(nx, by - 1, bx, by, bx, by + r);
        ctx.lineTo(bx, y + h - r);
        ctx.quadraticCurveTo(bx, y + h, bx + r, y + h);
        ctx.lineTo(bx + bw - r, y + h);
        ctx.quadraticCurveTo(bx + bw, y + h, bx + bw, y + h - r);
        ctx.lineTo(bx + bw, by + r);
        ctx.bezierCurveTo(bx + bw, by, nx + w * 0.5, by - 1, nx + w * 0.5, by - 7);
        ctx.lineTo(nx + w * 0.5, y + lipH);
        ctx.closePath();
      }
      glassPath();
      var g = ctx.createLinearGradient(x, 0, x + w, 0);
      g.addColorStop(0, 'rgba(255,255,255,.62)');
      g.addColorStop(.5, 'rgba(232,244,250,.28)');
      g.addColorStop(1, 'rgba(255,255,255,.45)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(88,114,140,.34)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 물감
      var inn = { x: x + 2.4, y: by + 1, w: w - 4.8, h: bh - 3.4 };
      if (layers.length) {
        ctx.save();
        roundRect(ctx, inn.x, inn.y, inn.w, inn.h, r - 1.5);
        ctx.clip();
        var uh = inn.h / 4;
        for (var i = 0; i < layers.length; i++) {
          var ly = inn.y + inn.h - (i + 1) * uh;
          ctx.fillStyle = PAL[layers[i] % PAL.length];
          ctx.fillRect(inn.x, ly - 0.5, inn.w, uh + 1);
          if (i < layers.length - 1) {
            ctx.fillStyle = 'rgba(30,36,50,.06)';
            ctx.fillRect(inn.x, ly - 0.5, inn.w, 1);
          }
        }
        // 표면 물결
        var surfY = inn.y + inn.h - layers.length * uh;
        ctx.beginPath();
        ctx.moveTo(inn.x, surfY);
        for (var s = 0; s <= 8; s++) {
          var px = inn.x + inn.w * s / 8;
          ctx.lineTo(px, surfY + Math.sin((t || 0) / 320 + s * 0.8) * 0.9);
        }
        ctx.lineTo(inn.x + inn.w, inn.y + inn.h);
        ctx.lineTo(inn.x, inn.y + inn.h);
        ctx.closePath();
        var sg = ctx.createLinearGradient(0, surfY, 0, surfY + uh * 0.55);
        sg.addColorStop(0, 'rgba(255,255,255,.42)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fill();
        ctx.restore();
      } else {
        ctx.save();
        roundRect(ctx, inn.x, inn.y, inn.w, inn.h, r - 1.5);
        ctx.clip();
        var eg = ctx.createLinearGradient(0, inn.y, 0, inn.y + inn.h);
        eg.addColorStop(0, 'rgba(150,175,196,.14)');
        eg.addColorStop(.6, 'rgba(196,214,228,.05)');
        eg.addColorStop(1, 'rgba(120,148,170,.2)');
        ctx.fillStyle = eg;
        ctx.fillRect(inn.x, inn.y, inn.w, inn.h);
        ctx.restore();
      }

      // 유리 하이라이트
      var hg = ctx.createLinearGradient(x + w * 0.16, 0, x + w * 0.3, 0);
      hg.addColorStop(0, 'rgba(255,255,255,0)');
      hg.addColorStop(.5, 'rgba(255,255,255,.55)');
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(x + w * 0.14, by + 3, w * 0.18, bh - 10);

      // 입구
      roundRect(ctx, x + (w - (w * 0.5 + 7)) / 2, y, w * 0.5 + 7, lipH + 2.5, 2.6);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(88,114,140,.36)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 코르크
      if (cork) {
        var cw = w * 0.5, ch = lipH + 4;
        roundRect(ctx, x + (w - cw) / 2, y - 1, cw, ch, 2);
        ctx.fillStyle = '#d3ac79';
        ctx.fill();
        ctx.strokeStyle = 'rgba(120,88,52,.5)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x + w / 2, y + 1, w * 0.12, 0, Math.PI * 2);
        ctx.fillStyle = PAL[layers[0] % PAL.length];
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.8)';
        ctx.stroke();
      }
    }

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      var bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, '#f8f3e8');
      bg.addColorStop(.58, '#f1eee4');
      bg.addColorStop(1, '#e3eff3');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 옅은 물방울
      ctx.save();
      ctx.globalAlpha = .5;
      var dl = ctx.createRadialGradient(W * 0.09, H * 0.2, 1, W * 0.09, H * 0.2, W * 0.1);
      dl.addColorStop(0, 'rgba(140,200,226,.35)');
      dl.addColorStop(1, 'rgba(140,200,226,0)');
      ctx.fillStyle = dl;
      ctx.beginPath(); ctx.arc(W * 0.09, H * 0.2, W * 0.1, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      var n = LAYERS.length;
      var bw = Math.min(W * 0.115, H * 0.26);
      var bh = bw * 2.5;
      var gap = (W - bw * n) / (n + 1);
      var y = (H - bh) / 2 + H * 0.045;
      for (var i = 0; i < n; i++) {
        var x = gap + i * (bw + gap);
        var bob = Math.sin((t || 0) / 700 + i) * 1.2;
        bottle(x, y + bob, bw, bh, LAYERS[i], i === CORKED, (t || 0) + i * 300);
      }
    }

    if (!animate) { render(0); return; }
    var start = 0;
    function tick(ts) {
      if (!start) start = ts;
      var t = ts - start;
      render(t);
      if (t < 1600) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

/* =====================================================================
   수박 합치기 — 포털 카드 썸네일/배지 (portal.js 에 붙여 넣는 조각)
   ===================================================================== */
  function watermelonBadge() {
    var best = 0, biggest = 0;
    try {
      best = parseInt(localStorage.getItem('wm.best.v1') || '0', 10) || 0;
      var raw = JSON.parse(localStorage.getItem('wm.save.v2') || localStorage.getItem('wm.save.v1') || 'null');
      if (raw && typeof raw === 'object') biggest = raw.biggest || 0;
    } catch (e) { return ''; }
    if (biggest >= 11) return '🍉 수박 완성';
    if (best > 0) return '최고 ' + fmt(best) + '점';
    return '';
  }

  function paintWatermelonThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var TAU = Math.PI * 2;

    function ball(x, y, r, c, hole) {
      var g = ctx.createRadialGradient(x - r * 0.34, y - r * 0.42, r * 0.05, x, y, r * 1.08);
      g.addColorStop(0, c.light);
      g.addColorStop(0.3, c.base);
      g.addColorStop(0.74, c.base);
      g.addColorStop(0.94, c.dark);
      g.addColorStop(1, c.edge);
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = g;
      ctx.fill();
    }

    function shine(x, y, r, k) {
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.clip();
      ctx.save();
      ctx.translate(x - r * 0.32, y - r * 0.44);
      ctx.rotate(-0.42);
      ctx.scale(1, 0.64);
      var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.54);
      hg.addColorStop(0, 'rgba(255,255,255,' + (0.62 * (k || 1)) + ')');
      hg.addColorStop(0.45, 'rgba(255,255,255,.18)');
      hg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.beginPath(); ctx.arc(0, 0, r * 0.54, 0, TAU);
      ctx.fillStyle = hg; ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(x - r * 0.36, y - r * 0.46, r * 0.115, r * 0.078, -0.5, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.9)';
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.strokeStyle = 'rgba(40,16,8,.38)';
      ctx.lineWidth = Math.max(1, r * 0.035);
      ctx.stroke();
    }

    function leaf(x, y, len, wid, ang, col) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      var g = ctx.createLinearGradient(0, 0, len, 0);
      g.addColorStop(0, col || '#3E9E4C');
      g.addColorStop(1, '#8BD98C');
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
      ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,70,30,.35)';
      ctx.lineWidth = Math.max(0.6, len * 0.03);
      ctx.stroke();
      ctx.restore();
    }

    function stem(x, y, len, w, col, bend) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (bend == null ? len * 0.2 : bend), y - len * 0.55, x + len * 0.06, y - len);
      ctx.strokeStyle = col || '#6B4A2A';
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    /* ---- 카드 그림도 게임과 같은 '완전한 원' 과일 ---- */
    function clipBall(x, y, r) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.clip();
    }

    function watermelon(x, y, r) {
      ball(x, y, r, { light: '#63D286', base: '#1F9E44', dark: '#0A5F28', edge: '#06471C' });
      ctx.save();
      clipBall(x, y, r);
      var bs = [-0.8, -0.52, -0.24, 0.05, 0.34, 0.63, 0.9];
      for (var i = 0; i < bs.length; i++) {
        var bx = x + bs[i] * r;
        ctx.beginPath();
        ctx.moveTo(bx - r * 0.05, y - r * 1.05);
        ctx.bezierCurveTo(bx + r * 0.14, y - r * 0.5, bx - r * 0.12, y, bx + r * 0.06, y + r * 0.5);
        ctx.bezierCurveTo(bx + r * 0.16, y + r * 0.8, bx - r * 0.02, y + r * 0.95, bx, y + r * 1.05);
        ctx.strokeStyle = 'rgba(6,58,24,.92)';
        ctx.lineWidth = r * (0.1 + (i % 2 ? 0.04 : 0.05));
        ctx.lineCap = 'round';
        ctx.stroke();
      }
      var vg = ctx.createRadialGradient(x, y, r * 0.55, x, y, r);
      vg.addColorStop(0, 'rgba(0,40,12,0)');
      vg.addColorStop(1, 'rgba(0,40,12,.42)');
      ctx.fillStyle = vg;
      ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
      // 꼭지 — 원 안쪽
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.58, r * 0.13, r * 0.08, 0, 0, TAU);
      ctx.fillStyle = 'rgba(30,60,22,.45)';
      ctx.fill();
      stem(x, y - r * 0.56, r * 0.26, Math.max(1, r * 0.055), '#6E5A2A', r * 0.08);
      ctx.restore();
      shine(x, y, r);
    }

    function melon(x, y, r) {
      ball(x, y, r, { light: '#93EBAF', base: '#2FAA57', dark: '#116B36', edge: '#0A5228' });
      ctx.save();
      clipBall(x, y, r);
      ctx.strokeStyle = 'rgba(236,255,214,.6)';
      ctx.lineWidth = r * 0.022;
      for (var k = 0; k < 8; k++) {
        var y0 = y - r + (k / 8) * r * 2;
        ctx.beginPath();
        ctx.moveTo(x - r, y0);
        ctx.bezierCurveTo(x - r * 0.4, y0 + r * 0.2, x + r * 0.4, y0 - r * 0.2, x + r, y0 + r * 0.06);
        ctx.stroke();
      }
      for (var k2 = 0; k2 < 6; k2++) {
        var x0 = x - r + ((k2 + 0.5) / 6) * r * 2;
        ctx.beginPath();
        ctx.moveTo(x0, y - r);
        ctx.bezierCurveTo(x0 + r * 0.16, y - r * 0.4, x0 - r * 0.16, y + r * 0.4, x0, y + r);
        ctx.strokeStyle = 'rgba(236,255,214,.38)';
        ctx.lineWidth = r * 0.016;
        ctx.stroke();
      }
      leaf(x + r * 0.05, y - r * 0.70, r * 0.24, r * 0.09, -0.42, '#2E8C46');
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.58, r * 0.11, r * 0.07, 0, 0, TAU);
      ctx.fillStyle = 'rgba(20,70,40,.45)';
      ctx.fill();
      stem(x, y - r * 0.56, r * 0.22, Math.max(1, r * 0.05), '#6B5A2A', r * 0.10);
      ctx.restore();
      shine(x, y, r);
    }

    function peach(x, y, r) {
      ball(x, y, r, { light: '#FFC7B2', base: '#FF7387', dark: '#CE3F5B', edge: '#A82E47' });
      ctx.save();
      clipBall(x, y, r);
      var bg = ctx.createRadialGradient(x + r * 0.3, y + r * 0.18, r * 0.04, x + r * 0.36, y + r * 0.3, r * 0.9);
      bg.addColorStop(0, 'rgba(255,64,104,.5)');
      bg.addColorStop(1, 'rgba(255,120,140,0)');
      ctx.fillStyle = bg;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.beginPath();
      ctx.moveTo(x + r * 0.15, y - r * 0.9);
      ctx.bezierCurveTo(x, y - r * 0.3, x + r * 0.28, y + r * 0.2, x + r * 0.02, y + r * 0.94);
      ctx.strokeStyle = 'rgba(190,50,72,.32)';
      ctx.lineWidth = r * 0.07;
      ctx.stroke();
      leaf(x - r * 0.04, y - r * 0.66, r * 0.24, r * 0.09, -2.42, '#46AA58');
      stem(x, y - r * 0.56, r * 0.16, Math.max(1, r * 0.04), '#6E4A2A');
      ctx.restore();
      shine(x, y, r, 0.9);
    }

    function apple(x, y, r) {
      ball(x, y, r, { light: '#FF7C6C', base: '#DA1A2C', dark: '#970B1B', edge: '#770614' });
      ctx.save();
      clipBall(x, y, r);
      for (var i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(x - r * 0.22 + i * r * 0.24, y - r * 0.7);
        ctx.quadraticCurveTo(x - r * 0.34 + i * r * 0.3, y, x - r * 0.2 + i * r * 0.26, y + r * 0.6);
        ctx.strokeStyle = 'rgba(255,255,255,.2)';
        ctx.lineWidth = r * 0.08;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.58, r * 0.13, r * 0.08, 0, 0, TAU);
      ctx.fillStyle = 'rgba(70,16,10,.45)';
      ctx.fill();
      stem(x, y - r * 0.56, r * 0.26, Math.max(1, r * 0.05), '#6B4526', r * 0.05);
      leaf(x + r * 0.06, y - r * 0.72, r * 0.24, r * 0.09, -0.52, '#3E9E4C');
      ctx.restore();
      shine(x, y, r);
    }

    function tangerine(x, y, r) {
      ball(x, y, r, { light: '#FFC246', base: '#FF7A00', dark: '#C25300', edge: '#9C4000' });
      ctx.save();
      clipBall(x, y, r);
      var rr = 0;
      for (var i = 0; i < 40; i++) {
        rr = (rr * 9301 + 49297) % 233280;
        var px = x - r + (rr / 233280) * r * 2;
        rr = (rr * 9301 + 49297) % 233280;
        var py = y - r + (rr / 233280) * r * 2;
        if (Math.hypot(px - x, py - y) > r * 0.95) continue;
        ctx.beginPath();
        ctx.arc(px, py, r * 0.02, 0, TAU);
        ctx.fillStyle = 'rgba(150,54,0,.22)';
        ctx.fill();
      }
      leaf(x + r * 0.04, y - r * 0.70, r * 0.26, r * 0.10, -0.45, '#2F8F4E');
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.58, r * 0.11, r * 0.07, 0, 0, TAU);
      ctx.fillStyle = 'rgba(90,50,20,.4)';
      ctx.fill();
      stem(x, y - r * 0.56, r * 0.22, Math.max(1, r * 0.05), '#6F6A2A');
      ctx.restore();
      shine(x, y, r);
    }

    function strawberry(x, y, r) {
      ball(x, y, r, { light: '#FF7783', base: '#DF1B31', dark: '#940D1D', edge: '#720813' });
      ctx.save();
      clipBall(x, y, r);
      for (var row = 0; row < 4; row++) {
        var n = [2, 3, 4, 3][row];
        var w = [0.26, 0.44, 0.56, 0.4][row];
        for (var j = 0; j < n; j++) {
          var sx = x + (n === 1 ? 0 : (-w + (2 * w) * j / (n - 1))) * r;
          var sy = y + ([-0.5, -0.18, 0.16, 0.5][row]) * r;
          ctx.beginPath();
          ctx.ellipse(sx, sy, r * 0.045, r * 0.068, 0.18, 0, TAU);
          ctx.fillStyle = '#FFE9A6';
          ctx.fill();
        }
      }
      for (var k = 0; k < 5; k++) {
        var ang = -Math.PI / 2 + (k - 2) * 0.46;
        leaf(x + Math.cos(ang + Math.PI / 2) * r * 0.05, y - r * 0.60 + Math.sin(ang + Math.PI / 2) * r * 0.04,
          r * 0.30, r * 0.10, ang + Math.PI / 2, '#2F9647');
      }
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.6, r * 0.1, r * 0.06, 0, 0, TAU);
      ctx.fillStyle = 'rgba(30,70,30,.4)';
      ctx.fill();
      stem(x, y - r * 0.62, r * 0.2, Math.max(1, r * 0.045), '#4C8A38');
      ctx.restore();
      shine(x, y, r);
    }

    /* 귀여운 표정 — 게임 속 과일 캐릭터와 같은 얼굴 */
    function kface(x, y, r, eyeKind) {
      var ex = r * 0.30;
      var ink = '#3A2016';
      var i, px;

      // 발그레한 볼
      for (i = 0; i < 2; i++) {
        px = x + (i ? 1 : -1) * ex * 1.55;
        var bg = ctx.createRadialGradient(px, y + r * 0.22, 0, px, y + r * 0.22, r * 0.18);
        bg.addColorStop(0, 'rgba(255,124,138,.40)');
        bg.addColorStop(1, 'rgba(255,96,116,0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.ellipse(px, y + r * 0.22, r * 0.18, r * 0.12, 0, 0, TAU);
        ctx.fill();
      }

      if (eyeKind === 'happy') {
        for (i = 0; i < 2; i++) {
          px = x + (i ? 1 : -1) * ex;
          ctx.beginPath();
          ctx.arc(px, y + r * 0.03, r * 0.13, Math.PI * 1.10, Math.PI * 1.90);
          ctx.strokeStyle = ink;
          ctx.lineWidth = Math.max(1, r * 0.06);
          ctx.lineCap = 'round';
          ctx.stroke();
        }
      } else {
        for (i = 0; i < 2; i++) {
          px = x + (i ? 1 : -1) * ex;
          ctx.beginPath();
          ctx.ellipse(px, y, r * 0.125, r * 0.155, 0, 0, TAU);
          ctx.fillStyle = ink;
          ctx.fill();
          ctx.beginPath();
          ctx.ellipse(px - r * 0.038, y - r * 0.055, r * 0.05, r * 0.058, -0.25, 0, TAU);
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
        }
      }

      // 입
      ctx.beginPath();
      ctx.moveTo(x - r * 0.11, y + r * 0.26);
      ctx.quadraticCurveTo(x, y + r * 0.42, x + r * 0.11, y + r * 0.26);
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(1, r * 0.055);
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    function cherry(x, y, r) {
      ball(x, y, r, { light: '#FF7383', base: '#DD0A28', dark: '#8A061A', edge: '#640412' });
      ctx.save();
      clipBall(x, y, r);
      ctx.beginPath();
      ctx.moveTo(x + r * 0.06, y + r * 0.1);
      ctx.quadraticCurveTo(x + r * 0.16, y + r * 0.6, x + r * 0.04, y + r * 0.98);
      ctx.strokeStyle = 'rgba(90,10,26,.3)';
      ctx.lineWidth = r * 0.06;
      ctx.stroke();
      // 두 갈래 꼭지 — 원 안쪽
      ctx.beginPath();
      ctx.ellipse(x, y - r * 0.50, r * 0.12, r * 0.075, 0, 0, TAU);
      ctx.fillStyle = 'rgba(60,8,18,.42)';
      ctx.fill();
      stem(x - r * 0.02, y - r * 0.48, r * 0.32, Math.max(1, r * 0.05), '#5E3A20', -r * 0.14);
      stem(x - r * 0.02, y - r * 0.48, r * 0.28, Math.max(1, r * 0.045), '#71492A', r * 0.16);
      leaf(x + r * 0.06, y - r * 0.66, r * 0.22, r * 0.075, -0.68, '#3E9E4C');
      ctx.restore();
      shine(x, y, r);
    }

    function grape(x, y, r) {
      ball(x, y, r, { light: '#B984EC', base: '#6C24B4', dark: '#3A0E66', edge: '#28074E' });
      ctx.save();
      clipBall(x, y, r);
      var rr = r * 0.30;
      for (var i = 0; i < 9; i++) {
        var a = -Math.PI / 2 + Math.PI / 9 + i * (Math.PI * 2 / 9);
        var px = x + Math.cos(a) * r * 0.54, py = y + Math.sin(a) * r * 0.54;
        var g = ctx.createRadialGradient(px - rr * 0.4, py - rr * 0.45, rr * 0.08, px, py, rr * 1.15);
        g.addColorStop(0, '#C79BF0');
        g.addColorStop(0.3, '#8C46D6');
        g.addColorStop(0.72, '#6C24B4');
        g.addColorStop(1, '#28074E');
        ctx.beginPath();
        ctx.arc(px, py, rr, 0, TAU);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(36,10,64,.4)';
        ctx.lineWidth = r * 0.022;
        ctx.stroke();
      }
      var g2 = ctx.createRadialGradient(x - rr * 0.8, y - rr * 0.9, rr * 0.1, x, y + r * 0.02, rr * 1.5);
      g2.addColorStop(0, '#C79BF0');
      g2.addColorStop(0.3, '#8C46D6');
      g2.addColorStop(0.72, '#6C24B4');
      g2.addColorStop(1, '#28074E');
      ctx.beginPath();
      ctx.arc(x, y + r * 0.02, r * 0.40, 0, TAU);
      ctx.fillStyle = g2;
      ctx.fill();
      ctx.strokeStyle = 'rgba(36,10,64,.4)';
      ctx.lineWidth = r * 0.02;
      ctx.stroke();
      stem(x, y - r * 0.56, r * 0.30, Math.max(1, r * 0.05), '#6A4526');
      leaf(x - r * 0.02, y - r * 0.64, r * 0.24, r * 0.09, -1.05, '#389346');
      ctx.restore();
      shine(x, y, r);
    }

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      // 배경
      var bg = ctx.createLinearGradient(0, 0, W * 0.4, H);
      bg.addColorStop(0, '#fdf7e9');
      bg.addColorStop(0.55, '#f8efdc');
      bg.addColorStop(1, '#f0e3c9');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var glow = ctx.createRadialGradient(W * 0.28, H * 0.2, 2, W * 0.28, H * 0.2, W * 0.62);
      glow.addColorStop(0, 'rgba(255,255,255,.75)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 나무 상자
      var pad = W * 0.055;
      var crate = Math.max(3, W * 0.028);
      roundRect(ctx, pad, pad, W - pad * 2, H - pad * 2, W * 0.05);
      var wg = ctx.createLinearGradient(0, 0, W, H);
      wg.addColorStop(0, '#E3B686');
      wg.addColorStop(0.5, '#D19C61');
      wg.addColorStop(1, '#B57C45');
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,74,32,.25)';
      ctx.lineWidth = 1;
      ctx.stroke();

      var ix = pad + crate, iy = pad + crate, iw = W - (pad + crate) * 2, ih = H - (pad + crate) * 2;
      roundRect(ctx, ix, iy, iw, ih, W * 0.035);
      var ig = ctx.createLinearGradient(0, iy, 0, iy + ih);
      ig.addColorStop(0, '#F9EED8');
      ig.addColorStop(0.3, '#FFFAF0');
      ig.addColorStop(1, '#F6E8CE');
      ctx.fillStyle = ig;
      ctx.fill();

      ctx.save();
      roundRect(ctx, ix, iy, iw, ih, W * 0.035);
      ctx.clip();
      var sh = ctx.createLinearGradient(0, iy, 0, iy + ih * 0.22);
      sh.addColorStop(0, 'rgba(124,84,44,.24)');
      sh.addColorStop(1, 'rgba(124,84,44,0)');
      ctx.fillStyle = sh;
      ctx.fillRect(ix, iy, iw, ih * 0.22);
      ctx.restore();

      // 떨어뜨리는 자리 (점선)
      var dropX = W * 0.62;
      var dropY = H * 0.16;
      ctx.save();
      ctx.setLineDash([4, 7]);
      ctx.strokeStyle = 'rgba(150,104,56,.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(dropX, dropY + W * 0.055);
      ctx.lineTo(dropX, H * 0.62);
      ctx.stroke();
      ctx.restore();

      // 과일 더미 (뒤 → 앞) — 상자 안쪽만
      var bob = Math.sin((t || 0) / 700) * 2;
      ctx.save();
      roundRect(ctx, ix, iy, iw, ih, W * 0.035);
      ctx.clip();
      melon(W * 0.28, H * 0.685, W * 0.125);
      kface(W * 0.28, H * 0.685 - W * 0.006, W * 0.125, 'happy');
      peach(W * 0.47, H * 0.73, W * 0.105);
      kface(W * 0.47, H * 0.73 - W * 0.004, W * 0.105);
      watermelon(W * 0.665, H * 0.73, W * 0.175);
      kface(W * 0.665, H * 0.73 + W * 0.004, W * 0.175);
      tangerine(W * 0.215, H * 0.805, W * 0.077);
      kface(W * 0.215, H * 0.805 - W * 0.003, W * 0.077, 'happy');
      apple(W * 0.37, H * 0.825, W * 0.095);
      kface(W * 0.37, H * 0.825, W * 0.095);
      grape(W * 0.795, H * 0.818, W * 0.072);
      strawberry(W * 0.13, H * 0.852, W * 0.062);
      kface(W * 0.13, H * 0.848, W * 0.058);
      cherry(W * 0.53, H * 0.862, W * 0.05);
      ctx.restore();

      // 떨어지는 체리
      cherry(dropX, dropY + bob, W * 0.055);
      kface(dropX, dropY + bob - W * 0.004, W * 0.052);

      // 반짝
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      var spark = [[0.76, 0.2, 0.012], [0.83, 0.32, 0.008], [0.2, 0.3, 0.009], [0.9, 0.6, 0.007]];
      for (var i = 0; i < spark.length; i++) {
        var sx = W * spark[i][0], sy = H * spark[i][1], sr = W * spark[i][2];
        ctx.beginPath();
        ctx.moveTo(sx,   sy - sr * 2.4);
        ctx.quadraticCurveTo(sx + sr * 0.4, sy - sr * 0.4, sx + sr * 2.4, sy);
        ctx.quadraticCurveTo(sx + sr * 0.4, sy + sr * 0.4, sx, sy + sr * 2.4);
        ctx.quadraticCurveTo(sx - sr * 0.4, sy + sr * 0.4, sx - sr * 2.4, sy);
        ctx.quadraticCurveTo(sx - sr * 0.4, sy - sr * 0.4, sx, sy - sr * 2.4);
        ctx.fill();
      }
      ctx.restore();
    }

    if (!animate) { render(0); return; }
    var start = 0;
    function tick(ts) {
      if (!start) start = ts;
      var t = ts - start;
      render(t);
      if (t < 1800) window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 캔버스: 꼬인 실 풀기 */
  function tangleBadge() {
    try {
      var raw = JSON.parse(localStorage.getItem('tu.save.v1') || 'null');
      if (!raw || typeof raw !== 'object' || !raw.modes) return '';
      var n = 0;
      ['easy', 'normal', 'hard', 'hell'].forEach(function (m) {
        if (raw.modes[m] && raw.modes[m].cleared) n += Object.keys(raw.modes[m].cleared).length;
      });
      if (n >= 1) return '🧶 ' + n + '판 풀었어요';
    } catch (e) { return ''; }
    return '';
  }

  var TT_YARN = ['#E4786E', '#5FBE9B', '#6FA9E0', '#E5B45A', '#A98BE0'];

  /* 카드 썸네일 — 나무 쟁반 위 리넨 천에 구멍 여덟, 실 네 가닥.
     한 가닥이 빈 구멍으로 옮겨 가며 교차가 사라지는 장면을 돌린다. */
  function paintTangleThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var box = Math.min(W, H);
    var cx = W / 2, cy = H / 2;
    var R = box * 0.325;
    var pegs = [];
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5;
      pegs.push({ x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R });
    }

    /* 실 네 가닥 — 하늘색 실의 한쪽 끝만 옆 빈 구멍(8번)으로 옮겼다 되돌린다.
       옮기는 길이 짧아서 실이 판을 가로지르지 않는다. */
    var ropes = [
      { a: 0, b: 5, hex: TT_YARN[0] },
      { a: 2, b: 6, hex: TT_YARN[1] },
      { a: 1, b: 7, hex: TT_YARN[2], move: 8 },
      { a: 4, b: 9, hex: TT_YARN[3] }
    ];

    function ropePath(ax, ay, bx, by, bow) {
      var mx = (ax + bx) / 2, my = (ay + by) / 2;
      var dx = bx - ax, dy = by - ay;
      var len = Math.hypot(dx, dy) || 1;
      var ox = -dy / len * len * bow, oy = dx / len * len * bow;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.quadraticCurveTo(mx + ox, my + oy, bx, by);
    }

    function drawYarn(ax, ay, bx, by, hex, bow, lw) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.save();
      ctx.translate(0, lw * 0.26);
      ctx.strokeStyle = 'rgba(104,78,48,.16)';
      ctx.lineWidth = lw * 1.02;
      ropePath(ax, ay, bx, by, bow);
      ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = shade(hex, -0.14);
      ctx.lineWidth = lw;
      ropePath(ax, ay, bx, by, bow);
      ctx.stroke();
      ctx.strokeStyle = shade(hex, 0.07);
      ctx.lineWidth = lw * 0.62;
      ropePath(ax, ay, bx, by, bow);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.lineWidth = lw * 0.16;
      ropePath(ax, ay, bx, by, bow);
      ctx.stroke();
    }

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      /* 나무 쟁반 + 리넨 */
      roundRect(ctx, W * 0.06, H * 0.08, W * 0.88, H * 0.84, box * 0.07);
      var wood = ctx.createLinearGradient(W * 0.06, H * 0.08, W * 0.94, H * 0.92);
      wood.addColorStop(0, '#F0E4CE');
      wood.addColorStop(0.55, '#E7D6B9');
      wood.addColorStop(1, '#DCC8A9');
      ctx.fillStyle = wood;
      ctx.fill();

      roundRect(ctx, W * 0.115, H * 0.13, W * 0.77, H * 0.74, box * 0.05);
      var cloth = ctx.createLinearGradient(W * 0.115, H * 0.13, W * 0.6, H * 0.9);
      cloth.addColorStop(0, '#FCF8F1');
      cloth.addColorStop(1, '#F2EADC');
      ctx.fillStyle = cloth;
      ctx.fill();

      /* 실 끝이 옮겨 가는 정도 (0 → 1 → 0) */
      var phase = animate ? (t % 3800) / 3800 : 0;
      var mv = phase < 0.26 ? phase / 0.26 : (phase < 0.6 ? 1 : (phase < 0.86 ? (0.86 - phase) / 0.26 : 0));
      mv = mv < 0 ? 0 : (mv > 1 ? 1 : mv);
      var e = mv * mv * (3 - 2 * mv);

      var lw = Math.max(3, box * 0.046);
      var sway = { x: pegs[7].x + (pegs[8].x - pegs[7].x) * e,
                   y: pegs[7].y + (pegs[8].y - pegs[7].y) * e };

      for (var r = ropes.length - 1; r >= 0; r--) {
        var rope = ropes[r];
        var A = pegs[rope.a];
        var B = rope.move ? sway : pegs[rope.b];
        drawYarn(A.x, A.y, B.x, B.y, rope.hex, r % 2 ? -0.045 : 0.045, lw);
      }

      /* 교차 표시 — 가운데 한 점 (실 위에 또렷하게) */
      var pulse = 0.65 + 0.35 * Math.sin(t / 520);
      var dotR = box * 0.030;
      ctx.beginPath(); ctx.arc(cx, cy, dotR * 2.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(226,92,84,' + (0.10 * pulse) + ')'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(226,88,78,' + (0.34 * pulse) + ')'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx, cy, dotR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(214,74,64,' + (0.45 * pulse) + ')';
      ctx.lineWidth = Math.max(1.2, box * 0.006); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, dotR * 0.45, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(238,116,102,' + (0.85 * pulse) + ')'; ctx.fill();
      ctx.beginPath(); ctx.arc(cx - 1, cy - 1, dotR * 0.17, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,246,240,' + (0.95 * pulse) + ')'; ctx.fill();

      /* 구멍 */
      for (var p2 = 0; p2 < pegs.length; p2++) {
        var g = pegs[p2];
        ctx.beginPath(); ctx.arc(g.x, g.y, box * 0.034, 0, Math.PI * 2);
        ctx.fillStyle = '#5d4732'; ctx.fill();
        ctx.beginPath(); ctx.arc(g.x, g.y, box * 0.034, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,251,241,.7)'; ctx.lineWidth = 1.4; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(sway.x, sway.y, box * 0.044, 0, Math.PI * 2);
      ctx.strokeStyle = TT_YARN[2]; ctx.lineWidth = Math.max(1.6, box * 0.012); ctx.stroke();
    }

    if (!animate) { render(0); return; }
    function tick(ts) {
      render(ts);
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 캔버스: 화살표 퍼즐 */
  function arrowBadge() {
    try {
      var raw = JSON.parse(localStorage.getItem('ap.save.v1') || 'null');
      if (!raw || typeof raw !== 'object' || !raw.cleared) return '';
      var n = Object.keys(raw.cleared).length;
      if (n >= 1) return '➡️ ' + n + '판 클리어';
    } catch (e) { return ''; }
    return '';
  }

  var AP_INK = '#1E2B2F';      /* 가만히 있는 화살표 — 게임과 같은 짙은 차콜 */
  var AP_GO = '#27B56C';       /* 빠져나가는 화살표 — 에메랄드 */
  var AP_DOT = '#D5D2CA';      /* 격자 점 */
  var AP_PAPER = '#FAF8F2';    /* 아이보리 종이 */

  var AP_ARROWS = [
    { cells: [[0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]], dir: [1, 0], fly: true },
    { cells: [[1, 3], [1, 4], [1, 5]], dir: [0, 1] },
    { cells: [[3, 2], [3, 3], [3, 4], [3, 5]], dir: [0, 1] },
    { cells: [[5, 3], [5, 4], [5, 5]], dir: [0, 1] },
    { cells: [[0, 6], [1, 6], [2, 6]], dir: [1, 0] }
  ];

  /* 카드 썸네일도 게임 화면과 같은 결 — 아이보리 종이 + 도트 격자 + 슬림 차콜 화살표 */
  function paintArrowThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var N = 8;
    var c = Math.min(W, H) * 0.104;
    var ox = W / 2 - (N * c) / 2;
    var oy = H / 2 - (N * c) / 2;

    function pts(cells) {
      var p = [], i;
      for (i = 0; i < cells.length; i++) {
        p.push({ x: ox + (cells[i][0] + 0.5) * c, y: oy + (cells[i][1] + 0.5) * c });
      }
      /* 모서리 다듬기 */
      var out = [p[0]];
      for (i = 1; i < p.length - 1; i++) {
        var a = p[i - 1], b = p[i], d = p[i + 1];
        var l1 = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        var l2 = Math.hypot(d.x - b.x, d.y - b.y) || 1;
        var rr = Math.min(c * 0.22, l1 / 2, l2 / 2);
        var ax = b.x - (b.x - a.x) / l1 * rr, ay = b.y - (b.y - a.y) / l1 * rr;
        var dx2 = b.x + (d.x - b.x) / l2 * rr, dy2 = b.y + (d.y - b.y) / l2 * rr;
        out.push({ x: ax, y: ay });
        for (var t = 1; t <= 4; t++) {
          var u = t / 4, v = 1 - u;
          out.push({ x: v * v * ax + 2 * v * u * b.x + u * u * dx2, y: v * v * ay + 2 * v * u * b.y + u * u * dy2 });
        }
      }
      out.push(p[p.length - 1]);
      return out;
    }

    function drawArrow(spec, shift, alpha, color) {
      var p = pts(spec.cells);
      var w = c * 0.19;
      ctx.globalAlpha = alpha;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.save();
      ctx.translate(spec.dir[0] * shift, spec.dir[1] * shift);
      ctx.beginPath();
      ctx.moveTo(p[0].x, p[0].y);
      for (var i = 1; i < p.length; i++) ctx.lineTo(p[i].x, p[i].y);
      ctx.lineWidth = w;
      ctx.strokeStyle = color;
      ctx.stroke();

      /* 화살촉 — 납작한 삼각형 */
      var end = p[p.length - 1];
      var dx = spec.dir[0], dy = spec.dir[1];
      var nx = -dy, ny = dx;
      var hw = c * 0.255, hl = c * 0.40;
      ctx.beginPath();
      ctx.moveTo(end.x + dx * hl, end.y + dy * hl);
      ctx.lineTo(end.x + nx * hw, end.y + ny * hw);
      ctx.lineTo(end.x - nx * hw, end.y - ny * hw);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = c * 0.03;
      ctx.strokeStyle = color;
      ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    }

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      ctx.fillStyle = AP_PAPER;
      ctx.fillRect(0, 0, W, H);
      var glow = ctx.createRadialGradient(W / 2, H * 0.42, 8, W / 2, H * 0.5, Math.max(W, H) * 0.8);
      glow.addColorStop(0, 'rgba(255,255,255,.55)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      /* 도트 격자 */
      ctx.fillStyle = AP_DOT;
      for (var gy = 0; gy < N; gy++) {
        for (var gx = 0; gx < N; gx++) {
          ctx.beginPath();
          ctx.arc(ox + (gx + 0.5) * c, oy + (gy + 0.5) * c, c * 0.085, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (var i = AP_ARROWS.length - 1; i >= 1; i--) drawArrow(AP_ARROWS[i], 0, 1, AP_INK);

      var fly = AP_ARROWS[0];
      var p = Math.min(1, t / 1500);
      var e = 1 - Math.pow(1 - p, 3);
      var shift = e * c * 3.6;
      var alpha = p > 0.72 ? 1 - (p - 0.72) / 0.28 : 1;
      if (animate) drawArrow(fly, shift, Math.max(0, alpha), AP_GO);
      else drawArrow(fly, 0, 1, AP_INK);
    }

    if (!animate) { render(0); return; }
    render(0);
    window.requestAnimationFrame(function (ts) {
      var start = ts;
      function tick(t2) {
        var t = t2 - start;
        render(t > 2200 ? 0 : (t % 2200));
        window.requestAnimationFrame(tick);
      }
      window.requestAnimationFrame(tick);
    });
  }

  /* ------------------------------------------------------------ 캔버스: 보석 십자수 */
  function easeOutBack(t) {
    var c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function paintGemThumb(canvas, spec, animate) {
    if (!canvas || !spec || !spec.grid) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var cell = Math.min(W * 0.78 / spec.w, H * 0.84 / spec.h);
    var ox = (W - cell * spec.w) / 2, oy = (H - cell * spec.h) / 2;
    var mx = spec.w / 2, my = spec.h / 2;

    var cells = [], maxDelay = 0;
    for (var i = 0; i < spec.grid.length; i++) {
      var code = spec.grid.charCodeAt(i);
      var num = code >= 48 && code <= 57 ? code - 48 : (code >= 97 && code <= 122 ? code - 87 : 0);
      if (!num || !spec.colors[num - 1]) continue;
      var gx = i % spec.w, gy = (i / spec.w) | 0;
      var dist = Math.hypot(gx - mx, gy - my);
      var delay = 130 + dist * 32;
      if (delay > maxDelay) maxDelay = delay;
      cells.push({ x: gx, y: gy, hex: spec.colors[num - 1], delay: delay });
    }

    function star(x, y, R, a) {
      var r = R * 0.15;
      ctx.save();
      ctx.translate(x, y);
      ctx.beginPath();
      ctx.moveTo(0, -R);
      ctx.quadraticCurveTo(r, -r, R, 0);
      ctx.quadraticCurveTo(r, r, 0, R);
      ctx.quadraticCurveTo(-r, r, -R, 0);
      ctx.quadraticCurveTo(-r, -r, 0, -R);
      ctx.closePath();
      var g = ctx.createRadialGradient(0, 0, 0, 0, 0, R);
      g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      g.addColorStop(0.4, 'rgba(236,228,255,' + (a * 0.55) + ')');
      g.addColorStop(1, 'rgba(220,205,255,0)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.restore();
    }

    function tint(col, a) {
      var c = (typeof col === 'string' && col.indexOf('rgb') === 0)
        ? col.match(/[\d.]+/g).map(Number)
        : hexToRgb(col);
      return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
    }

    /* 판 위에 박히는 보석 — 안쪽이 환하게 타오르는 브릴리언트 컷 */
    function gem(px, py, s, hex, sc, alpha) {
      var cx = px + s / 2, cy = py + s / 2;
      var r = s * 0.47 * sc;
      if (r <= 0.2) return;
      var rgb = hexToRgb(hex);
      var lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;

      // 흰 스파클 칸은 보석 대신 작은 별로 (반짝이는 포인트)
      if (String(hex).toLowerCase() === '#ffffff') {
        star(cx, cy, s * 0.42, 0.95 * alpha);
        return;
      }

      ctx.beginPath();
      for (var k = 0; k < 8; k++) {
        var a = Math.PI / 8 + k * Math.PI / 4;
        var x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
      var g = ctx.createRadialGradient(cx - r * 0.30, cy - r * 0.34, Math.max(0.2, r * 0.05), cx, cy, r * 1.05);
      g.addColorStop(0, mix(hex, '#ffffff', lum < 0.32 ? 0.80 : 0.62));
      g.addColorStop(0.32, mix(hex, '#ffffff', lum < 0.32 ? 0.44 : 0.26));
      g.addColorStop(0.72, shade(hex, 0.10));
      g.addColorStop(1, shade(hex, lum < 0.32 ? -0.18 : -0.34));
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g;
      ctx.fill();

      // 여덟 면의 명암 · 가운데 테이블 · 굴절광 — 작은 크기에서도 보석으로 읽히게
      if (s > 5 && sc > 0.45) {
        ctx.save();
        ctx.clip();
        for (var f = 0; f < 8; f++) {
          var a1 = Math.PI / 8 + f * Math.PI / 4, a2 = a1 + Math.PI / 4;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
          ctx.lineTo(cx + Math.cos(a2) * r, cy + Math.sin(a2) * r);
          ctx.closePath();
          ctx.fillStyle = (f % 2) ? 'rgba(255,255,255,.17)' : 'rgba(10,4,28,.15)';
          ctx.fill();
        }
        // 오른쪽 아래에서 타오르는 불꽃
        var fire = mix(hex, '#ffffff', 0.86);
        var fg = ctx.createRadialGradient(cx + r * 0.40, cy + r * 0.44, r * 0.04, cx + r * 0.40, cy + r * 0.44, r * 0.95);
        fg.addColorStop(0, tint(fire, 0.55));
        fg.addColorStop(0.45, tint(fire, 0.20));
        fg.addColorStop(1, tint(fire, 0));
        ctx.fillStyle = fg;
        ctx.fill();
        // 테이블
        var r2 = r * 0.56;
        ctx.beginPath();
        for (var t2 = 0; t2 < 8; t2++) {
          var ta = Math.PI / 8 + t2 * Math.PI / 4;
          var tx = cx + Math.cos(ta) * r2, ty = cy + Math.sin(ta) * r2;
          if (t2 === 0) ctx.moveTo(tx, ty); else ctx.lineTo(tx, ty);
        }
        ctx.closePath();
        var tg = ctx.createRadialGradient(cx - r * 0.16, cy - r * 0.20, r * 0.03, cx, cy, r2);
        tg.addColorStop(0, 'rgba(255,255,255,.58)');
        tg.addColorStop(0.45, mix(hex, '#ffffff', lum < 0.32 ? 0.60 : 0.40));
        tg.addColorStop(1, tint(mix(hex, '#ffffff', 0.20), 0.10));
        ctx.globalAlpha = alpha * 0.92;
        ctx.fillStyle = tg;
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.restore();
      }

      // 얇고 밝은 베벨 — 검은 돌 테가 아니라 빛을 받은 보석 테
      ctx.strokeStyle = tint(mix(hex, '#ffffff', 0.70), 0.72 * alpha);
      ctx.lineWidth = Math.max(0.6, s * 0.020);
      ctx.stroke();

      if (s > 6 && sc > 0.5) {
        ctx.beginPath();
        ctx.ellipse(cx - r * 0.27, cy - r * 0.33, r * 0.29, r * 0.11, -0.65, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.90)';
        ctx.fill();
        // 별 반짝임 하나
        star(cx - r * 0.10, cy - r * 0.46, r * 0.30, 0.75 * alpha);
      }
      ctx.globalAlpha = 1;
    }

    var sparkles = [[0.2, 0.22, 1.05], [0.79, 0.18, 0.85], [0.85, 0.62, 0.95], [0.28, 0.8, 0.8], [0.58, 0.44, 0.9], [0.44, 0.12, 0.7]];

    function frame(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      var bg = ctx.createLinearGradient(0, 0, W * 0.4, H);
      bg.addColorStop(0, '#261c48');
      bg.addColorStop(0.55, '#1a1334');
      bg.addColorStop(1, '#110b22');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var glow = ctx.createRadialGradient(W * 0.5, H * 0.32, 2, W * 0.5, H * 0.32, Math.max(W, H) * 0.62);
      glow.addColorStop(0, 'rgba(139,92,246,.36)');
      glow.addColorStop(0.5, 'rgba(139,92,246,.10)');
      glow.addColorStop(1, 'rgba(139,92,246,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      for (var b = 0; b < 9; b++) {
        var bx = ((b * 37 + 11) % 100) / 100 * W;
        var by = ((b * 61 + 7) % 100) / 100 * H;
        ctx.beginPath();
        ctx.arc(bx, by, (b % 4) * 0.55 + 0.7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(220,205,255,.20)';
        ctx.fill();
      }

      ctx.save();
      ctx.shadowColor = 'rgba(4,2,14,.6)';
      ctx.shadowBlur = 16;
      ctx.shadowOffsetY = 7;
      ctx.fillStyle = 'rgba(10,6,24,.5)';
      roundRect(ctx, ox - 4, oy - 4, cell * spec.w + 8, cell * spec.h + 8, 12);
      ctx.fill();
      ctx.restore();

      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        var p = clamp((t - c.delay) / 250, 0, 1);
        if (p <= 0) continue;
        var e = easeOutBack(clamp(p, 0, 1));
        var sc = 0.32 + 0.68 * clamp(e, 0, 1.15);
        if (p < 0.5) {
          var cx = ox + (c.x + 0.5) * cell, cy = oy + (c.y + 0.5) * cell;
          ctx.beginPath();
          ctx.arc(cx, cy, cell * (0.55 + p * 0.7), 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,255,255,' + ((1 - p / 0.5) * 0.66) + ')';
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
        gem(ox + c.x * cell, oy + c.y * cell, cell, c.hex, sc, Math.min(1, p * 2.4));
      }

      for (var s2 = 0; s2 < sparkles.length; s2++) {
        var ph = (t / 900 + s2 * 0.37) * Math.PI * 2;
        var a2 = 0.18 + 0.62 * Math.abs(Math.sin(ph));
        star(sparkles[s2][0] * W, sparkles[s2][1] * H,
          cell * sparkles[s2][2] * (0.72 + 0.28 * Math.abs(Math.sin(ph))), a2);
      }
    }

    if (!animate) { frame(1e9); return; }
    var start = 0;
    var total = Math.max(maxDelay + 420, 1700);
    function tick(ts) {
      if (!start) start = ts;
      var t = ts - start;
      frame(t);
      if (t < total) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  function paintSoonThumb(canvas) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    paintFabric(ctx, W, H, '#f3ecdf');

    var step = Math.max(10, Math.min(W, H) / 7.5);
    var ox = (W - step * 6) / 2, oy = (H - step * 6) / 2;

    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(1, step * 0.16);
    for (var gy = 0; gy < 6; gy++) {
      for (var gx = 0; gx < 6; gx++) {
        if ((gx + gy) % 2) continue;
        var x = ox + gx * step + step * 0.5;
        var y = oy + gy * step + step * 0.5;
        var r = step * 0.3;
        ctx.strokeStyle = 'rgba(140,116,88,' + (0.10 + 0.04 * ((gx + gy) % 3)) + ')';
        ctx.beginPath();
        ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r);
        ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r);
        ctx.stroke();
      }
    }

    var cx = W / 2, cy = H / 2;
    var rad = Math.min(W, H) * 0.17;
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(150,125,96,.38)';
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = 'rgba(120,96,72,.40)';
    ctx.font = '800 ' + (Math.min(W, H) * 0.19).toFixed(1) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy + Math.min(W, H) * 0.012);
  }

  /* ------------------------------------------------------------ 캔버스: 주차장 탈출 */
  function carOutBadge() {
    /* 저장 v2 — 네 모드(쉬움·노멀·하드·헬)의 깬 판을 다 더한다 */
    try {
      var raw = JSON.parse(localStorage.getItem('co.save.v2') || 'null');
      if (!raw || typeof raw !== 'object' || !raw.modes) return '';
      var n = 0;
      for (var id in raw.modes) {
        if (!Object.prototype.hasOwnProperty.call(raw.modes, id)) continue;
        var m = raw.modes[id];
        if (m && m.cleared) n += Object.keys(m.cleared).length;
      }
      if (n >= 1) return '🚗 ' + n + '판 클리어';
    } catch (e) { return ''; }
    return '';
  }

  var CO_TINTS = ['#5FC9B0', '#FF9C7D', '#6FB2EA', '#FFD35C', '#AB8FE6', '#F47F9C', '#93CF6B'];

  /* 카드 썸네일 — 파스텔 아스팔트 주차장. 아래층 한 대가 빈 통로를 지나 위로 빠져나갔다가,
     다음 판처럼 제자리에 다시 들어온다. 차는 자기 앞면(흰 화살촉)으로만 간다. */
  function paintCarOutThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var box = Math.min(W, H);
    var colsN = 4, rowsN = 5;                 /* 4칸 × 5칸 — 위 두 줄 · 차로 · 아래 두 줄 */
    var lx = W * 0.075, ly = H * 0.085;
    var lw = W * 0.85, lh = H * 0.83;
    var cw = lw / colsN, ch = lh / rowsN;
    var carW = cw * 0.70, carL = ch * 1.72;

    /* 차 한 대 — x,y 는 차체 왼쪽 위, front 는 'up' | 'down' */
    function drawCar(x, y, w, h, color, front, alpha) {
      var rr = Math.min(w, h) * 0.26;
      if (alpha !== 1) ctx.globalAlpha = alpha;

      roundRect(ctx, x, y + Math.max(1, w * 0.07), w, h, rr);
      ctx.fillStyle = 'rgba(38,52,68,.12)';
      ctx.fill();

      roundRect(ctx, x, y, w, h, rr);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = Math.max(1, w * 0.030);
      ctx.strokeStyle = shade(color, -0.44);
      ctx.stroke();

      /* 차체 위쪽 밝은 빛 · 아래쪽 그늘 */
      ctx.save();
      roundRect(ctx, x, y, w, h, rr);
      ctx.clip();
      var side = ctx.createLinearGradient(x, y, x + w, y + h * 0.15);
      side.addColorStop(0, 'rgba(255,255,255,.34)');
      side.addColorStop(0.5, 'rgba(255,255,255,.06)');
      side.addColorStop(1, 'rgba(28,42,58,.09)');
      ctx.fillStyle = side;
      ctx.fillRect(x, y, w, h);

      /* 지붕 */
      var roofH = h * 0.44, roofY = y + (h - roofH) / 2;
      roundRect(ctx, x + w * 0.07, roofY, w * 0.86, roofH, rr * 0.7);
      ctx.fillStyle = shade(color, -0.12);
      ctx.fill();

      /* 앞뒤 유리 */
      var glassH = h * 0.085;
      ctx.fillStyle = '#cfe6f6';
      roundRect(ctx, x + w * 0.11, roofY - glassH * 1.25, w * 0.78, glassH, glassH * 0.5);
      ctx.fill();
      ctx.fillStyle = '#b9d8ee';
      roundRect(ctx, x + w * 0.11, roofY + roofH + glassH * 0.25, w * 0.78, glassH, glassH * 0.5);
      ctx.fill();
      ctx.restore();

      /* 바퀴 */
      ctx.fillStyle = '#2c3743';
      var wh = h * 0.13, ww = w * 0.13;
      [0.26, 0.74].forEach(function (t) {
        roundRect(ctx, x - ww * 0.45, y + h * t - wh / 2, ww, wh, wh * 0.42);
        ctx.fill();
        roundRect(ctx, x + w - ww * 0.55, y + h * t - wh / 2, ww, wh, wh * 0.42);
        ctx.fill();
      });

      /* 헤드라이트 — 앞면 */
      var hy = front === 'up' ? y + h * 0.035 : y + h * 0.965 - h * 0.075;
      ctx.fillStyle = '#fff7d2';
      [0.20, 0.80].forEach(function (t) {
        roundRect(ctx, x + w * t - w * 0.13, hy, w * 0.26, h * 0.045, h * 0.02);
        ctx.fill();
      });

      /* 앞면 화살촉 */
      var ax = x + w / 2;
      var ay = front === 'up' ? y + h * 0.175 : y + h * 0.825;
      var as = w * 0.20;
      ctx.strokeStyle = 'rgba(255,255,255,.95)';
      ctx.lineWidth = Math.max(1.6, w * 0.085);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      if (front === 'up') {
        ctx.moveTo(ax - as, ay + as * 0.8);
        ctx.lineTo(ax, ay - as * 0.5);
        ctx.lineTo(ax + as, ay + as * 0.8);
      } else {
        ctx.moveTo(ax - as, ay - as * 0.8);
        ctx.lineTo(ax, ay + as * 0.5);
        ctx.lineTo(ax + as, ay - as * 0.8);
      }
      ctx.stroke();

      ctx.globalAlpha = 1;
    }

    /* 주차 칸 — c: 열, upper: 위층이면 true */
    function stall(c, upper) {
      return {
        x: lx + cw * c + (cw - carW) / 2,
        y: ly + (upper ? ch * 0.10 : ch * 3.18)
      };
    }

    var parked = [
      { c: 0, upper: true, color: CO_TINTS[4], front: 'down' },
      { c: 1, upper: true, color: CO_TINTS[2], front: 'down' },
      { c: 3, upper: true, color: CO_TINTS[3], front: 'down' },
      { c: 0, upper: false, color: CO_TINTS[1], front: 'up' },
      { c: 1, upper: false, color: CO_TINTS[6], front: 'up' },
      { c: 3, upper: false, color: CO_TINTS[5], front: 'up' }
    ];

    /* 통로(3열)로 빠져나가는 차 */
    var runner = { x: lx + cw * 2 + (cw - carW) / 2, y0: ly + ch * 3.18 };
    var runDist = runner.y0 - (ly - carL - ch * 0.25);

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      /* 바깥 바닥 */
      ctx.fillStyle = '#eef3fa';
      ctx.fillRect(0, 0, W, H);

      /* 아스팔트 — 파스텔 회청 */
      roundRect(ctx, lx, ly, lw, lh, box * 0.06);
      var asph = ctx.createLinearGradient(lx, ly, lx + lw * 0.4, ly + lh);
      asph.addColorStop(0, '#e7eef8');
      asph.addColorStop(0.55, '#d6dfec');
      asph.addColorStop(1, '#c7d2e2');
      ctx.fillStyle = asph;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.75)';
      ctx.lineWidth = Math.max(1.4, box * 0.011);
      ctx.stroke();

      /* 칸 구분선 — 위·아래 주차 줄 */
      ctx.strokeStyle = 'rgba(255,255,255,.80)';
      ctx.lineWidth = Math.max(1.2, box * 0.008);
      ctx.lineCap = 'round';
      [1, 2, 3].forEach(function (c) {
        var gx = lx + cw * c;
        ctx.beginPath();
        ctx.moveTo(gx, ly + ch * 0.10);
        ctx.lineTo(gx, ly + ch * 0.10 + carL * 1.06);
        ctx.moveTo(gx, ly + ch * 3.18);
        ctx.lineTo(gx, ly + ch * 3.18 + carL * 1.06);
        ctx.stroke();
      });

      /* 가운데 차로 — 점선 */
      ctx.setLineDash([box * 0.045, box * 0.036]);
      ctx.strokeStyle = 'rgba(255,255,255,.66)';
      ctx.lineWidth = Math.max(1.2, box * 0.009);
      ctx.beginPath();
      ctx.moveTo(lx + cw * 0.08, ly + ch * 2.5);
      ctx.lineTo(lx + lw - cw * 0.08, ly + ch * 2.5);
      ctx.stroke();
      ctx.setLineDash([]);

      /* 빠져나가는 차의 정도 */
      var period = 5400;
      var ph = animate ? ((t % period) / period) : 0;
      var e = 0, alpha = 1, arrow = 0;
      if (ph < 0.12) {
        e = 0;
      } else if (ph < 0.54) {
        var u = (ph - 0.12) / 0.42;
        e = u * u * (3 - 2 * u);
      } else if (ph < 0.74) {
        e = 1;
        arrow = 1 - Math.abs((ph - 0.64) / 0.10);
      } else if (ph < 0.86) {
        e = 0;
        alpha = (ph - 0.74) / 0.12;            /* 다음 차가 들어온다 */
      }

      /* 통로 끝 출구 표시 */
      if (arrow > 0) {
        var ax2 = lx + cw * 2.5, ay2 = ly + ch * 2.0;
        ctx.globalAlpha = 0.30 + 0.45 * Math.max(0, arrow);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2, box * 0.018);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(ax2 - box * 0.055, ay2 + box * 0.02);
        ctx.lineTo(ax2, ay2 - box * 0.045);
        ctx.lineTo(ax2 + box * 0.055, ay2 + box * 0.02);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      for (var i = 0; i < parked.length; i++) {
        var c1 = parked[i];
        var s1 = stall(c1.c, c1.upper);
        drawCar(s1.x, s1.y, carW, carL, c1.color, c1.front, 1);
      }

      drawCar(runner.x, runner.y0 - runDist * e, carW, carL, CO_TINTS[0], 'up', alpha);
    }

    if (!animate) { render(0); return; }
    function tick(ts) {
      render(ts);
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 캔버스: 나사 풀기 */
  function screwJamBadge() {
    /* 저장 v2 — 네 모드(쉬움·노멀·하드·헬)의 깬 판을 다 더한다 */
    try {
      var raw = JSON.parse(localStorage.getItem('sj.save.v2') || 'null');
      if (!raw || typeof raw !== 'object' || !raw.modes) return '';
      var n = 0;
      for (var id in raw.modes) {
        if (!Object.prototype.hasOwnProperty.call(raw.modes, id)) continue;
        var m = raw.modes[id];
        if (m && m.cleared && m.cleared.length) n += m.cleared.length;
      }
      if (n >= 1) return '🔩 ' + n + '판 완료';
    } catch (e) { return ''; }
    return '';
  }

  var SJ_TINTS = ['#C9E2F6', '#CDEBD9', '#FBDBC6'];
  var SJ_SCREWS = ['#E2554B', '#3D7BD3', '#E3A81F', '#43A263', '#8A5FD4', '#DE6595'];

  /* 카드 썸네일 — 크림 판 위에 겹친 반투명 아크릴 판 세 장과 색 나사.
     맨 위 판의 나사 하나가 돌아 빠져나가 구멍이 남았다가 다시 잠긴다. */
  function paintScrewJamThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var box = Math.min(W, H);
    var TAU = Math.PI * 2;
    var screwR = box * 0.038;

    /* 판 세 장 — 아래(넓음) → 위(좁음) */
    var plates = [
      { x: W * 0.10, y: H * 0.47, w: W * 0.80, h: H * 0.29, tint: SJ_TINTS[2] },
      { x: W * 0.16, y: H * 0.31, w: W * 0.66, h: H * 0.23, tint: SJ_TINTS[1] },
      { x: W * 0.24, y: H * 0.15, w: W * 0.50, h: H * 0.20, tint: SJ_TINTS[0] }
    ];

    /* 판마다 다른 자리에 박힌 나사 (판 번호, 판 안 비율 x·y, 색) */
    var screws = [
      { p: 0, ax: 0.05, ay: 0.16, ci: 0 },
      { p: 0, ax: 0.93, ay: 0.80, ci: 4 },
      { p: 1, ax: 0.93, ay: 0.18, ci: 3 },
      { p: 1, ax: 0.10, ay: 0.86, ci: 2 },
      { p: 2, ax: 0.10, ay: 0.14, ci: 1 },
      { p: 2, ax: 0.91, ay: 0.16, ci: 0 },
      { p: 2, ax: 0.80, ay: 0.88, ci: 3 }
    ];

    function plate(p, alpha) {
      var r = Math.min(p.w, p.h) * 0.16;
      if (alpha !== 1) ctx.globalAlpha = alpha;

      /* 그림자 — 흐림 없이 여러 겹 */
      for (var k = 4; k >= 1; k--) {
        roundRect(ctx, p.x, p.y + box * 0.007 * k, p.w, p.h, r);
        ctx.fillStyle = 'rgba(74,58,40,' + (0.030 * k) + ')';
        ctx.fill();
      }

      roundRect(ctx, p.x, p.y, p.w, p.h, r);
      ctx.fillStyle = p.tint;
      ctx.fill();

      ctx.save();
      roundRect(ctx, p.x, p.y, p.w, p.h, r);
      ctx.clip();
      var g = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
      g.addColorStop(0, 'rgba(255,255,255,.64)');
      g.addColorStop(0.40, 'rgba(255,255,255,.16)');
      g.addColorStop(0.74, 'rgba(255,255,255,.02)');
      g.addColorStop(1, 'rgba(86,68,48,.14)');
      ctx.fillStyle = g;
      ctx.fillRect(p.x, p.y, p.w, p.h);

      var sh = ctx.createLinearGradient(p.x, p.y + p.h, p.x + p.w, p.y);
      sh.addColorStop(0, 'rgba(255,255,255,0)');
      sh.addColorStop(0.46, 'rgba(255,255,255,0)');
      sh.addColorStop(0.52, 'rgba(255,255,255,.36)');
      sh.addColorStop(0.58, 'rgba(255,255,255,0)');
      ctx.fillStyle = sh;
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.restore();

      /* 유리 두께 — 안쪽 흰 테 + 바깥 색 테 */
      roundRect(ctx, p.x + box * 0.006, p.y + box * 0.006, p.w - box * 0.012, p.h - box * 0.012, r);
      ctx.strokeStyle = 'rgba(255,255,255,.64)';
      ctx.lineWidth = Math.max(1, box * 0.008);
      ctx.stroke();
      roundRect(ctx, p.x, p.y, p.w, p.h, r);
      ctx.strokeStyle = shade(p.tint, -0.22);
      ctx.lineWidth = Math.max(1, box * 0.006);
      ctx.stroke();

      ctx.globalAlpha = 1;
    }

    function hole(x, y, alpha) {
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, screwR * 1.10, 0, TAU);
      ctx.fillStyle = 'rgba(84,68,50,.17)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, y, screwR * 1.10, 0, TAU);
      ctx.strokeStyle = 'rgba(255,255,255,.72)';
      ctx.lineWidth = Math.max(1, box * 0.007);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    function screwHead(x, y, color, turn, alpha) {
      var r = screwR;
      ctx.globalAlpha = alpha;

      var g = ctx.createRadialGradient(x - r * 0.36, y - r * 0.42, r * 0.16, x, y, r);
      g.addColorStop(0, shade(color, 0.34));
      g.addColorStop(0.62, color);
      g.addColorStop(1, shade(color, -0.30));
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.lineWidth = Math.max(1, r * 0.16);
      ctx.strokeStyle = shade(color, -0.44);
      ctx.stroke();

      /* 십자 홈 */
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(turn);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(38,30,22,.42)';
      ctx.lineWidth = Math.max(1, r * 0.30);
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, 0); ctx.lineTo(r * 0.58, 0);
      ctx.moveTo(0, -r * 0.58); ctx.lineTo(0, r * 0.58);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,.62)';
      ctx.lineWidth = Math.max(1, r * 0.11);
      ctx.beginPath();
      ctx.moveTo(-r * 0.58, -r * 0.11); ctx.lineTo(r * 0.58, -r * 0.11);
      ctx.stroke();
      ctx.restore();

      /* 반사광 */
      ctx.beginPath();
      ctx.arc(x - r * 0.32, y - r * 0.36, r * 0.28, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.62)';
      ctx.fill();

      ctx.globalAlpha = 1;
    }

    function render(t) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      /* 크림 판 + 은은한 점 격자 */
      var bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#fffdf9');
      bg.addColorStop(1, '#f7f0e2');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(120,100,76,.12)';
      var step = box * 0.088;
      for (var yy = step * 0.6; yy < H; yy += step) {
        for (var xx = step * 0.6; xx < W; xx += step) {
          ctx.beginPath();
          ctx.arc(xx, yy, Math.max(0.7, box * 0.0045), 0, TAU);
          ctx.fill();
        }
      }

      /* 위에서 아래로 판 세 장 */
      for (var pi = 0; pi < plates.length; pi++) plate(plates[pi], 0.94);

      /* 빠져나가는 나사 하나 (맨 위 판 오른쪽 위) — period 안에서 돌아 빠지고 다시 잠긴다 */
      var period = 4600;
      var ph = animate ? ((t % period) / period) : 0;
      var pull = 0, spin = 0, gone = 0;
      if (ph < 0.16) {
        pull = 0;
      } else if (ph < 0.46) {
        var v = (ph - 0.16) / 0.30;
        pull = v * v * (3 - 2 * v);
        spin = v * 2.4;
      } else if (ph < 0.78) {
        pull = 1; spin = 2.4; gone = 1;
      } else {
        var w2 = (ph - 0.78) / 0.22;
        pull = 1 - w2 * w2 * (3 - 2 * w2);
        spin = (1 - w2) * 2.4;
      }
      /* pull: 나사가 풀려 떠오르는 정도(gone 이면 사라짐) */

      for (var si = 0; si < screws.length; si++) {
        var sc = screws[si];
        var pl = plates[sc.p];
        var sx = pl.x + pl.w * sc.ax;
        var sy = pl.y + pl.h * sc.ay;
        var isRunner = (sc.p === 2 && sc.ax === 0.91 && sc.ay === 0.16);

        hole(sx, sy, sc.p === 2 ? 1 : 0.75);

        if (isRunner) {
          if (gone) continue;                       /* 빠져나가 구멍만 남는다 */
          var lift = pull * box * 0.075;
          screwHead(sx + lift * 0.52, sy - lift * 0.85,
                    SJ_SCREWS[sc.ci], spin, 1 - pull * 0.35);
        } else {
          screwHead(sx, sy, SJ_SCREWS[sc.ci], 0, 1);
        }
      }
    }

    if (!animate) { render(0); return; }
    function tick(ts) {
      render(ts);
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 카드 만들기 */
  function tagsHtml(categories) {
    if (!categories || !categories.length) return '';
    return '<div class="tags">' + categories.map(function (c) {
      return '<span>' + esc(c) + '</span>';
    }).join('') + '</div>';
  }

  /* ------------------------------------------------------------ 치매예방 한판 맞고 썸네일 */
  function matgoBadge() {
    try {
      var r = JSON.parse(localStorage.getItem('matgo.records.v1') || 'null');
      if (r && r.rounds > 0) return '🧠 오늘 ' + r.rounds + '판';
    } catch (e) { return ''; }
    return '';
  }

  function paintMatgoThumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var TAU = Math.PI * 2;
    var cards = [
      { month: 1, rot: -0.22, x: W * 0.29, y: H * 0.53, tint: '#eef6e6', accent: '#2e7d32', band: '#d32f2f', label: '홍단' },
      { month: 3, rot: 0, x: W * 0.50, y: H * 0.47, tint: '#fff0f5', accent: '#e91e63', band: '#c9922e', label: '광' },
      { month: 8, rot: 0.22, x: W * 0.71, y: H * 0.53, tint: '#eef2f8', accent: '#37474f', band: '#1565c0', label: '열끗' }
    ];
    function draw(t) {
      ctx.clearRect(0, 0, W, H);
      var g = ctx.createRadialGradient(W / 2, H * 0.42, 8, W / 2, H / 2, Math.max(W, H) * 0.72);
      g.addColorStop(0, '#2d7a59');
      g.addColorStop(0.72, '#1b523c');
      g.addColorStop(1, '#123b2c');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 0.45;
      ctx.strokeStyle = '#e8c77a';
      ctx.lineWidth = 1.2;
      roundRect(ctx, W * 0.07, H * 0.08, W * 0.86, H * 0.84, Math.min(W, H) * 0.08);
      ctx.stroke();
      ctx.globalAlpha = 1;
      var sway = animate ? Math.sin((t || 0) / 800) : 0;
      cards.forEach(function (c, i) {
        var cw = Math.min(W, H) * 0.34;
        var ch = cw * 1.5;
        ctx.save();
        ctx.translate(c.x, c.y + Math.sin((t || 0) / 950 + i * 0.7) * (animate ? H * 0.012 : 0));
        ctx.rotate(c.rot + sway * 0.03 * (i - 1));
        ctx.fillStyle = 'rgba(10,25,15,.38)';
        roundRect(ctx, -cw / 2 + 2, -ch / 2 + 5, cw, ch, cw * 0.09);
        ctx.fill();
        roundRect(ctx, -cw / 2, -ch / 2, cw, ch, cw * 0.09);
        ctx.fillStyle = c.tint;
        ctx.fill();
        ctx.strokeStyle = '#8a6a44';
        ctx.lineWidth = Math.max(1.5, cw * 0.035);
        ctx.stroke();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = c.accent;
        var k, a;
        for (k = 0; k < 5; k++) {
          a = (k / 5) * TAU - Math.PI / 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * cw * 0.17, ch * 0.02 + Math.sin(a) * cw * 0.17, cw * 0.13, 0, TAU);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = c.accent;
        ctx.beginPath();
        ctx.arc(-cw * 0.26, -ch * 0.30, cw * 0.14, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '900 ' + Math.round(cw * 0.21) + 'px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(c.month), -cw * 0.26, -ch * 0.30 + 1);
        ctx.fillStyle = c.band;
        roundRect(ctx, -cw * 0.28, ch * 0.27, cw * 0.56, cw * 0.21, cw * 0.1);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.font = '900 ' + Math.round(cw * 0.135) + 'px sans-serif';
        ctx.fillText(c.label, 0, ch * 0.27 + cw * 0.11);
        ctx.restore();
      });
      [0.15, 0.32, 0.7, 0.86].forEach(function (p, i) {
        var tw = animate ? 0.5 + 0.5 * Math.sin(((t || 0) / 520) + i * 1.7) : 0.7;
        ctx.globalAlpha = 0.22 + tw * 0.6;
        ctx.fillStyle = '#ffe08a';
        ctx.beginPath();
        ctx.arc(W * p, H * (i % 2 ? 0.19 : 0.82), Math.max(1.4, Math.min(W, H) * 0.011), 0, TAU);
        ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    if (!animate) { draw(0); return; }
    function tick(ts) {
      draw(ts);
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 404번 막차 썸네일 */
  function bus404Badge() {
    try {
      var b = JSON.parse(localStorage.getItem('bus404.best.v1') || 'null');
      if (b && b.grade) return '🚌 ' + b.grade + '등급';
    } catch (e) { return ''; }
    return '';
  }

  /* 카드 썸네일 — 안개 낀 국도 404호선, 노란 헤드라이트를 켠 심야버스.
     앞유리 위 404 행선판, 창 안쪽 붉은 두 눈, 흐르는 안개와 빗줄기,
     이따금 번개가 국도를 스친다. */
  function paintBus404Thumb(canvas, animate) {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var TAU = Math.PI * 2;
    var box = Math.min(W, H);

    function rnd(n) { var s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
    function fog(cx, cy, rx, ry, a) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(rx, ry);
      var fg = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      fg.addColorStop(0, 'rgba(176,208,212,' + a + ')');
      fg.addColorStop(1, 'rgba(176,208,212,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    function draw(t) {
      t = t || 0;
      var i, x, y, a;
      var hor = H * 0.60;

      /* 밤하늘 */
      var sky = ctx.createLinearGradient(0, 0, 0, H);
      sky.addColorStop(0, '#050a10');
      sky.addColorStop(0.52, '#0a1720');
      sky.addColorStop(0.74, '#11262b');
      sky.addColorStop(1, '#0a1318');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      /* 먼 산등성이 */
      ctx.fillStyle = '#071016';
      ctx.beginPath();
      ctx.moveTo(0, hor + H * 0.04);
      for (i = 0; i <= 12; i++) {
        x = W * i / 12;
        y = hor - box * (0.03 + 0.075 * rnd(i + 3));
        ctx.lineTo(x, y);
      }
      ctx.lineTo(W, hor + H * 0.04);
      ctx.closePath();
      ctx.fill();

      /* 국도 가로등 두 개 */
      [[0.10, 1], [0.90, 0.72]].forEach(function (L, idx) {
        var lx = W * L[0];
        var top = H * 0.25;
        var armX = lx + W * (L[0] < 0.5 ? 0.055 : -0.055);
        ctx.strokeStyle = '#0a1419';
        ctx.lineWidth = Math.max(1.2, box * 0.014);
        ctx.beginPath();
        ctx.moveTo(lx, hor + H * 0.05);
        ctx.lineTo(lx, top);
        ctx.lineTo(armX, top);
        ctx.stroke();
        var flick = 0.82 + 0.18 * Math.sin(t / 420 + idx * 2.4);
        var lg = ctx.createRadialGradient(armX, top + H * 0.015, 0, armX, top + H * 0.015, box * 0.20);
        lg.addColorStop(0, 'rgba(255,206,120,' + (0.52 * L[1] * flick).toFixed(3) + ')');
        lg.addColorStop(1, 'rgba(255,206,120,0)');
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.arc(armX, top + H * 0.015, box * 0.20, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffe0a0';
        ctx.beginPath(); ctx.arc(armX, top + H * 0.015, box * 0.022, 0, TAU); ctx.fill();
      });

      /* 안개 낀 국도 */
      ctx.beginPath();
      ctx.moveTo(W * 0.44, hor);
      ctx.lineTo(W * 0.56, hor);
      ctx.lineTo(W * 1.10, H);
      ctx.lineTo(-W * 0.10, H);
      ctx.closePath();
      var rd = ctx.createLinearGradient(0, hor, 0, H);
      rd.addColorStop(0, '#1a2c33');
      rd.addColorStop(0.5, '#101c22');
      rd.addColorStop(1, '#080d11');
      ctx.fillStyle = rd;
      ctx.fill();
      ctx.fillStyle = 'rgba(232,214,158,.34)';
      for (i = 0; i < 4; i++) {
        var p = 0.16 + i * 0.22;
        var dw = W * 0.012 + W * 0.055 * p;
        ctx.fillRect(W / 2 - dw / 2, hor + (H - hor) * p, dw, H * 0.014 + H * 0.04 * p);
      }

      fog(W * 0.30, hor, W * 0.46, H * 0.09, 0.15);
      fog(W * 0.78, hor + H * 0.03, W * 0.42, H * 0.075, 0.12);

      /* 버스 그림자와 바퀴 */
      var x0 = W * 0.21, x1 = W * 0.79, y0 = H * 0.30, y1 = H * 0.80;
      var bw = x1 - x0, bh = y1 - y0;
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.beginPath();
      ctx.ellipse(W / 2, H * 0.855, W * 0.34, H * 0.04, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#05090c';
      roundRect(ctx, W * 0.255, H * 0.785, W * 0.12, box * 0.075, box * 0.028); ctx.fill();
      roundRect(ctx, W * 0.625, H * 0.785, W * 0.12, box * 0.075, box * 0.028); ctx.fill();

      /* 사이드미러 (귀) */
      [-1, 1].forEach(function (s) {
        var mw = box * 0.075, mh = box * 0.09;
        var mx = s < 0 ? x0 - box * 0.055 : x1 - box * 0.02;
        ctx.fillStyle = '#263a45';
        roundRect(ctx, mx, H * 0.43, mw, mh, box * 0.022);
        ctx.fill();
        ctx.lineWidth = Math.max(1, box * 0.012);
        ctx.strokeStyle = '#0a1218';
        ctx.stroke();
      });

      /* 차체 */
      roundRect(ctx, x0, y0, bw, bh, box * 0.085);
      var bg = ctx.createLinearGradient(0, y0, 0, y1);
      bg.addColorStop(0, '#3b4f5a');
      bg.addColorStop(0.45, '#22333e');
      bg.addColorStop(1, '#15222b');
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, box * 0.018);
      ctx.strokeStyle = '#0b141a';
      ctx.stroke();

      /* 404 행선판 */
      var sw = W * 0.34, sh = H * 0.072;
      roundRect(ctx, W / 2 - sw / 2, H * 0.327, sw, sh, box * 0.025);
      ctx.fillStyle = '#081015';
      ctx.fill();
      ctx.lineWidth = Math.max(1, box * 0.008);
      ctx.strokeStyle = '#21323c';
      ctx.stroke();
      ctx.save();
      ctx.font = '900 ' + Math.round(box * 0.082) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.shadowColor = 'rgba(255,150,50,.85)';
      ctx.shadowBlur = box * 0.07;
      ctx.fillStyle = '#ffc063';
      ctx.fillText('404', W / 2, H * 0.327 + sh * 0.54);
      ctx.restore();

      /* 앞유리 */
      var wx = W * 0.25, wy = H * 0.43, ww = W * 0.50, wh = H * 0.118;
      roundRect(ctx, wx, wy, ww, wh, box * 0.035);
      var wg = ctx.createLinearGradient(0, wy, 0, wy + wh);
      wg.addColorStop(0, '#0f2a33');
      wg.addColorStop(1, '#1c474b');
      ctx.fillStyle = wg;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.06)';
      ctx.beginPath();
      ctx.moveTo(wx + ww * 0.16, wy);
      ctx.lineTo(wx + ww * 0.34, wy);
      ctx.lineTo(wx + ww * 0.06, wy + wh);
      ctx.lineTo(wx - ww * 0.12, wy + wh);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      roundRect(ctx, wx, wy, ww, wh, box * 0.035);
      ctx.lineWidth = Math.max(1, box * 0.013);
      ctx.strokeStyle = '#0a1319';
      ctx.stroke();

      /* 창 안쪽 붉은 두 눈 */
      var eyeA = 0.72 + 0.28 * Math.sin(t / 260);
      ctx.save();
      ctx.shadowColor = 'rgba(255,60,40,.9)';
      ctx.shadowBlur = box * 0.05;
      ctx.fillStyle = 'rgba(255,74,60,' + (0.65 + 0.35 * eyeA).toFixed(3) + ')';
      ctx.beginPath(); ctx.arc(W * 0.615, H * 0.492, box * 0.012, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(W * 0.653, H * 0.492, box * 0.012, 0, TAU); ctx.fill();
      ctx.restore();

      /* 룸미러 */
      var mw2 = box * 0.10, mh2 = box * 0.032;
      roundRect(ctx, W / 2 - mw2 / 2, wy + box * 0.012, mw2, mh2, mh2 * 0.4);
      ctx.fillStyle = '#0b141a';
      ctx.fill();
      ctx.lineWidth = Math.max(1, box * 0.006);
      ctx.strokeStyle = '#2a3a44';
      ctx.stroke();

      /* 노란 띠 */
      ctx.fillStyle = 'rgba(255,185,84,.85)';
      ctx.fillRect(x0 + W * 0.032, H * 0.567, bw - W * 0.064, box * 0.014);

      /* 그릴 */
      var gw = W * 0.26, gh = box * 0.036;
      roundRect(ctx, W / 2 - gw / 2, H * 0.598, gw, gh, gh * 0.4);
      ctx.fillStyle = '#0b141a';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(W / 2 - gw * 0.38, H * 0.598 + gh * 0.5);
      ctx.lineTo(W / 2 + gw * 0.38, H * 0.598 + gh * 0.5);
      ctx.stroke();

      /* 헤드라이트 불빛과 빛줄기 */
      [-1, 1].forEach(function (s, idx) {
        var cx = W / 2 + s * W * 0.20;
        var cy = H * 0.695;
        var fl = 0.86 + 0.14 * Math.sin(t / 360 + idx * 1.7);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(cx - s * box * 0.028, cy + box * 0.02);
        ctx.lineTo(cx + s * W * 0.30, H);
        ctx.lineTo(cx + s * W * 0.04, H);
        ctx.closePath();
        var bm = ctx.createLinearGradient(0, cy, 0, H);
        bm.addColorStop(0, 'rgba(255,220,140,' + (0.24 * fl).toFixed(3) + ')');
        bm.addColorStop(1, 'rgba(255,220,140,0)');
        ctx.fillStyle = bm;
        ctx.fill();
        ctx.restore();
        var hg = ctx.createRadialGradient(cx, cy, 0, cx, cy, box * 0.175);
        hg.addColorStop(0, 'rgba(255,214,130,' + (0.55 * fl).toFixed(3) + ')');
        hg.addColorStop(1, 'rgba(255,214,130,0)');
        ctx.fillStyle = hg;
        ctx.beginPath(); ctx.arc(cx, cy, box * 0.175, 0, TAU); ctx.fill();
        ctx.fillStyle = '#fff3cc';
        ctx.beginPath(); ctx.arc(cx, cy, box * 0.036, 0, TAU); ctx.fill();
        ctx.lineWidth = Math.max(1, box * 0.01);
        ctx.strokeStyle = '#b9782a';
        ctx.stroke();
      });

      /* 범퍼 */
      roundRect(ctx, x0, H * 0.748, bw, box * 0.058, box * 0.03);
      ctx.fillStyle = '#0c161d';
      ctx.fill();
      ctx.lineWidth = Math.max(1, box * 0.01);
      ctx.strokeStyle = '#070d11';
      ctx.stroke();
      [-1, 1].forEach(function (s) {
        var ix = s < 0 ? x0 + W * 0.028 : x1 - W * 0.028 - box * 0.06;
        roundRect(ctx, ix, H * 0.768, box * 0.06, box * 0.022, box * 0.011);
        ctx.fillStyle = '#ffb554';
        ctx.fill();
      });

      /* 앞을 스치는 안개 */
      var f1 = (t / 26000) % 1;
      fog(W * (0.05 + 0.95 * f1), H * 0.61, W * 0.44, H * 0.085, 0.15);
      var f2 = (t / 34000 + 0.5) % 1;
      fog(W * (1.05 - 0.95 * f2), H * 0.72, W * 0.46, H * 0.08, 0.12);
      var f3 = (t / 45000 + 0.25) % 1;
      fog(W * (0.0 + 1.0 * f3), H * 0.82, W * 0.5, H * 0.07, 0.10);

      /* 빗줄기 */
      ctx.strokeStyle = 'rgba(186,214,224,.26)';
      ctx.lineWidth = Math.max(1, box * 0.008);
      ctx.lineCap = 'round';
      for (i = 0; i < 28; i++) {
        var sp = 0.55 + rnd(i + 11) * 0.7;
        var rx = rnd(i + 5) * (W * 1.1) - W * 0.05;
        var ry = ((t * 0.00042 * sp + rnd(i + 23)) % 1) * (H + box * 0.14) - box * 0.06;
        var len = box * (0.07 + 0.05 * rnd(i + 31));
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.lineTo(rx - len * 0.28, ry + len);
        ctx.stroke();
      }

      /* 이따금 번개 */
      var lt = ((t / 1000) + 3.1) % 7.4;
      if (lt < 0.16) {
        a = lt < 0.05 ? 0.20 : lt < 0.09 ? 0.05 : lt < 0.12 ? 0.16 : 0.04;
        ctx.fillStyle = 'rgba(190,220,240,' + a + ')';
        ctx.fillRect(0, 0, W, H);
      }

      /* 어두운 모서리 */
      var vg = ctx.createRadialGradient(W / 2, H * 0.5, box * 0.28, W / 2, H * 0.5, box * 0.78);
      vg.addColorStop(0, 'rgba(2,4,7,0)');
      vg.addColorStop(1, 'rgba(2,4,7,.55)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);
    }

    if (!animate) { draw(0); return; }
    function tick(ts) {
      draw(ts);
      window.requestAnimationFrame(tick);
    }
    window.requestAnimationFrame(tick);
  }

  /* ------------------------------------------------------------ 2026-12-28 신규 8종 썸네일 */
  function thumbCtx(canvas) {
    if (!canvas) return null;
    var rect = canvas.getBoundingClientRect();
    var W = Math.max(2, Math.round(rect.width));
    var H = Math.max(2, Math.round(rect.height));
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, W: W, H: H };
  }

  function thumbText(ctx, txt, x, y, size, color, weight) {
    ctx.fillStyle = color;
    ctx.font = (weight || 900) + ' ' + Math.round(size) + 'px ' + FONT;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, x, y);
  }

  function woodBg(ctx, W, H, top, bottom) {
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bottom);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = 0.11;
    ctx.strokeStyle = '#6d451c';
    for (var i = 0; i < 5; i++) {
      ctx.lineWidth = Math.max(1, W * 0.01);
      ctx.beginPath();
      ctx.moveTo(0, H * (0.1 + i * 0.2));
      ctx.bezierCurveTo(W * 0.3, H * (0.05 + i * 0.2), W * 0.66, H * (0.16 + i * 0.2), W, H * (0.09 + i * 0.2));
      ctx.stroke();
    }
    ctx.restore();
  }

  var THUMB_IMGS = {};
  function thumbImg(src, onload) {
    var im = THUMB_IMGS[src];
    if (!im) {
      im = new Image();
      THUMB_IMGS[src] = im;
      im.onload = onload || null;
      im.src = src;
    }
    return (im.complete && im.naturalWidth) ? im : null;
  }

  /* ♟️ 체스 — 원목 체커보드 위 흰 기물과 검은 기물 */
  function paintChessThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    ctx.fillStyle = '#f3e4c8';
    ctx.fillRect(0, 0, W, H);
    var pad = W * 0.07, size = W - pad * 2, n = 6, cell = size / n;
    ctx.save();
    ctx.shadowColor = 'rgba(70,45,18,.35)';
    ctx.shadowBlur = W * 0.05;
    ctx.shadowOffsetY = W * 0.028;
    roundRect(ctx, pad, pad, size, size, W * 0.035);
    ctx.fillStyle = '#8a5a2c';
    ctx.fill();
    ctx.restore();
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        ctx.fillStyle = ((r + c) % 2 === 0) ? '#f9edd6' : '#b5794a';
        ctx.fillRect(pad + c * cell, pad + r * cell, cell + 0.6, cell + 0.6);
      }
    }
    roundRect(ctx, pad + cell * 0.16, pad + cell * 0.16, size - cell * 0.32, size - cell * 0.32, W * 0.02);
    ctx.strokeStyle = 'rgba(104,64,26,.7)';
    ctx.lineWidth = Math.max(1, W * 0.012);
    ctx.stroke();

    function pieceShadow(cx, cy, s) {
      ctx.save();
      ctx.fillStyle = 'rgba(50,28,10,.25)';
      ctx.beginPath();
      ctx.ellipse(cx + s * 0.05, cy + s * 0.42, s * 0.38, s * 0.11, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }
    function pawn(cx, cy, s, fill, line) {
      pieceShadow(cx, cy, s);
      ctx.fillStyle = fill;
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(1, s * 0.07);
      roundRect(ctx, cx - s * 0.38, cy + s * 0.24, s * 0.76, s * 0.17, s * 0.08);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.24, cy + s * 0.26);
      ctx.quadraticCurveTo(cx - s * 0.1, cy + s * 0.06, cx - s * 0.12, cy - s * 0.04);
      ctx.lineTo(cx + s * 0.12, cy - s * 0.04);
      ctx.quadraticCurveTo(cx + s * 0.1, cy + s * 0.06, cx + s * 0.24, cy + s * 0.26);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      roundRect(ctx, cx - s * 0.18, cy - s * 0.11, s * 0.36, s * 0.1, s * 0.05);
      ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy - s * 0.27, s * 0.17, 0, TAU);
      ctx.fill(); ctx.stroke();
    }
    function rook(cx, cy, s, fill, line) {
      pieceShadow(cx, cy, s);
      ctx.fillStyle = fill;
      ctx.strokeStyle = line;
      ctx.lineWidth = Math.max(1, s * 0.07);
      roundRect(ctx, cx - s * 0.36, cy + s * 0.24, s * 0.72, s * 0.17, s * 0.08);
      ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.25, cy + s * 0.26);
      ctx.lineTo(cx - s * 0.2, cy - s * 0.08);
      ctx.lineTo(cx + s * 0.2, cy - s * 0.08);
      ctx.lineTo(cx + s * 0.25, cy + s * 0.26);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.28, cy - s * 0.08);
      ctx.lineTo(cx - s * 0.28, cy - s * 0.32);
      ctx.lineTo(cx - s * 0.16, cy - s * 0.32);
      ctx.lineTo(cx - s * 0.16, cy - s * 0.2);
      ctx.lineTo(cx - s * 0.06, cy - s * 0.2);
      ctx.lineTo(cx - s * 0.06, cy - s * 0.32);
      ctx.lineTo(cx + s * 0.06, cy - s * 0.32);
      ctx.lineTo(cx + s * 0.06, cy - s * 0.2);
      ctx.lineTo(cx + s * 0.16, cy - s * 0.2);
      ctx.lineTo(cx + s * 0.16, cy - s * 0.32);
      ctx.lineTo(cx + s * 0.28, cy - s * 0.32);
      ctx.lineTo(cx + s * 0.28, cy - s * 0.08);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    var s = cell * 0.94;
    var WHITE = '#fffaf0', BLACK = '#3a2619', LINE = '#6d4a2a';
    rook(pad + cell * 1.15, pad + cell * 4.55, s, WHITE, LINE);
    pawn(pad + cell * 2.65, pad + cell * 3.45, s * 0.95, WHITE, LINE);
    pawn(pad + cell * 3.65, pad + cell * 2.45, s * 0.95, BLACK, '#1d120a');
    rook(pad + cell * 4.85, pad + cell * 1.45, s, BLACK, '#1d120a');
  }

  /* 將 장기 — 원목 9×10 판과 팔각 초·한 알 */
  function paintJanggiThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    woodBg(ctx, W, H, '#f5e6cc', '#d7a968');
    var pad = W * 0.11, bw = W - pad * 2, bh = H - pad * 2;
    var cols = 8, rows = 9, cw = bw / cols, ch = bh / rows;
    ctx.strokeStyle = 'rgba(94,62,28,.62)';
    ctx.lineWidth = Math.max(1, W * 0.009);
    for (var i = 0; i <= cols; i++) {
      ctx.beginPath();
      ctx.moveTo(pad + i * cw, pad);
      ctx.lineTo(pad + i * cw, pad + bh);
      ctx.stroke();
    }
    for (var j = 0; j <= rows; j++) {
      ctx.beginPath();
      ctx.moveTo(pad, pad + j * ch);
      ctx.lineTo(pad + bw, pad + j * ch);
      ctx.stroke();
    }
    // 궁성 대각선 (위·아래)
    ctx.beginPath();
    ctx.moveTo(pad + 3 * cw, pad); ctx.lineTo(pad + 5 * cw, pad + 2 * ch);
    ctx.moveTo(pad + 5 * cw, pad); ctx.lineTo(pad + 3 * cw, pad + 2 * ch);
    ctx.moveTo(pad + 3 * cw, pad + 7 * ch); ctx.lineTo(pad + 5 * cw, pad + 9 * ch);
    ctx.moveTo(pad + 5 * cw, pad + 7 * ch); ctx.lineTo(pad + 3 * cw, pad + 9 * ch);
    ctx.stroke();

    function oct(cx, cy, rad) {
      ctx.beginPath();
      for (var k = 0; k < 8; k++) {
        var a = Math.PI / 8 + k * Math.PI / 4;
        var x = cx + Math.cos(a) * rad, y = cy + Math.sin(a) * rad;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
    function piece(c, r, label, color) {
      var cx = pad + c * cw, cy = pad + r * ch, rad = Math.min(cw, ch) * 0.46;
      ctx.save();
      ctx.shadowColor = 'rgba(60,35,10,.4)';
      ctx.shadowBlur = W * 0.025;
      ctx.shadowOffsetY = W * 0.015;
      oct(cx, cy, rad);
      ctx.fillStyle = '#fbf0d8';
      ctx.fill();
      ctx.restore();
      oct(cx, cy, rad);
      ctx.strokeStyle = color;
      ctx.lineWidth = Math.max(1.4, rad * 0.18);
      ctx.stroke();
      oct(cx, cy, rad * 0.72);
      ctx.strokeStyle = 'rgba(120,80,40,.35)';
      ctx.lineWidth = Math.max(0.8, rad * 0.06);
      ctx.stroke();
      ctx.save();
      ctx.font = '900 ' + Math.round(rad * 1.02) + 'px ' + FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(label, cx, cy + rad * 0.04);
      ctx.restore();
    }
    var BLUE = '#1d4f9c', RED = '#b3261e';
    piece(1, 1, '包', BLUE);
    piece(6, 2, '車', RED);
    piece(2, 5, '馬', BLUE);
    piece(7, 6, '炮', RED);
    piece(4, 1, '楚', BLUE);
    piece(4, 8, '漢', RED);
  }

  /* ⚫ 오목 — 15×15 원목 판, 다섯 알 금빛 승리 라인 */
  function paintOmokThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    woodBg(ctx, W, H, '#f2e2c6', '#d3a260');
    var pad = W * 0.12, size = W - pad * 2, n = 8, cell = size / n;
    ctx.strokeStyle = 'rgba(88,56,22,.58)';
    ctx.lineWidth = Math.max(0.8, W * 0.008);
    for (var i = 0; i <= n; i++) {
      ctx.beginPath(); ctx.moveTo(pad + i * cell, pad); ctx.lineTo(pad + i * cell, pad + size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, pad + i * cell); ctx.lineTo(pad + size, pad + i * cell); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(80,50,18,.7)';
    [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]].forEach(function (p) {
      ctx.beginPath(); ctx.arc(pad + p[0] * cell, pad + p[1] * cell, Math.max(1, W * 0.018), 0, TAU); ctx.fill();
    });
    function pt(c, r) { return [pad + c * cell, pad + r * cell]; }
    var win = [[1, 6], [2, 5], [3, 4], [4, 3], [5, 2]];
    var whites = [[3, 6], [4, 5], [5, 4], [2, 4], [6, 3]];
    var rad = cell * 0.44;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,196,64,.9)';
    ctx.lineWidth = rad * 0.85;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(255,190,50,.85)';
    ctx.shadowBlur = W * 0.06;
    var a = pt(win[0][0], win[0][1]), b = pt(win[4][0], win[4][1]);
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    ctx.restore();
    function stone(c, r, black) {
      var p = pt(c, r);
      ctx.save();
      ctx.shadowColor = 'rgba(40,22,5,.45)';
      ctx.shadowBlur = W * 0.025;
      ctx.shadowOffsetY = W * 0.018;
      ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, TAU);
      var gr = ctx.createRadialGradient(p[0] - rad * 0.35, p[1] - rad * 0.4, rad * 0.1, p[0], p[1], rad);
      if (black) { gr.addColorStop(0, '#6b6b6b'); gr.addColorStop(0.5, '#262626'); gr.addColorStop(1, '#070707'); }
      else { gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.65, '#f4f1e8'); gr.addColorStop(1, '#c9c3b4'); }
      ctx.fillStyle = gr;
      ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.arc(p[0], p[1], rad, 0, TAU);
      ctx.strokeStyle = black ? 'rgba(255,205,90,.9)' : 'rgba(120,90,40,.45)';
      ctx.lineWidth = Math.max(1, W * 0.011);
      ctx.stroke();
    }
    whites.forEach(function (p) { stone(p[0], p[1], false); });
    win.forEach(function (p) { stone(p[0], p[1], true); });
  }

  /* 🍢 골목 분식 푸드트럭 — 무료 GPU 일러스트(배경·음식) */
  function paintBunsikThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    var base = './games/bunsik-tycoon/assets/';
    function again() { paintBunsikThumb(canvas); }
    var bg = thumbImg(base + 'bg_truck.webp', again);
    if (bg) {
      var s = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
      var sw = W / s, sh = H / s;
      ctx.drawImage(bg, (bg.naturalWidth - sw) / 2, (bg.naturalHeight - sh) * 0.42, sw, sh, 0, 0, W, H);
    } else {
      var fb = ctx.createLinearGradient(0, 0, 0, H);
      fb.addColorStop(0, '#5a2d1c'); fb.addColorStop(0.55, '#c97a3c'); fb.addColorStop(1, '#ffe2b0');
      ctx.fillStyle = fb; ctx.fillRect(0, 0, W, H);
    }
    var vg = ctx.createLinearGradient(0, H * 0.38, 0, H);
    vg.addColorStop(0, 'rgba(50,20,8,0)');
    vg.addColorStop(1, 'rgba(46,18,6,.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    var tk = thumbImg(base + 'food_tteok.webp', again);
    if (tk) {
      var tw = W * 0.56, th = tw * tk.naturalHeight / tk.naturalWidth;
      ctx.save();
      ctx.shadowColor = 'rgba(35,12,3,.55)'; ctx.shadowBlur = W * 0.045; ctx.shadowOffsetY = W * 0.022;
      ctx.drawImage(tk, W * 0.015, H - th - H * 0.015, tw, th);
      ctx.restore();
    }
    var gb = thumbImg(base + 'food_gimbap.webp', again);
    if (gb) {
      var gw = W * 0.44, gh = gw * gb.naturalHeight / gb.naturalWidth;
      ctx.save();
      ctx.shadowColor = 'rgba(35,12,3,.55)'; ctx.shadowBlur = W * 0.045; ctx.shadowOffsetY = W * 0.022;
      ctx.drawImage(gb, W - gw - W * 0.02, H - gh - H * 0.055, gw, gh);
      ctx.restore();
    }
  }

  /* 🧩 스도쿠 — 크림 종이 9×9 격자와 숫자 */
  function paintSudokuThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fbf4e6'); bg.addColorStop(1, '#f0e0c2');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var pad = W * 0.105, size = W - pad * 2, cell = size / 9;
    ctx.save();
    ctx.shadowColor = 'rgba(110,78,40,.25)'; ctx.shadowBlur = W * 0.04; ctx.shadowOffsetY = W * 0.02;
    roundRect(ctx, pad, pad, size, size, W * 0.03);
    ctx.fillStyle = '#fffdf7'; ctx.fill();
    ctx.restore();
    // 선택 칸 강조
    ctx.fillStyle = 'rgba(63,124,70,.16)';
    ctx.fillRect(pad + cell * 4, pad + cell * 4, cell, cell);
    ctx.fillStyle = 'rgba(181,103,47,.18)';
    ctx.fillRect(pad + cell * 3, pad + cell * 3, cell, cell);
    // 얇은 선
    ctx.strokeStyle = 'rgba(138,106,69,.32)';
    ctx.lineWidth = Math.max(0.6, W * 0.006);
    for (var i = 1; i < 9; i++) {
      if (i % 3 === 0) continue;
      ctx.beginPath(); ctx.moveTo(pad + i * cell, pad); ctx.lineTo(pad + i * cell, pad + size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, pad + i * cell); ctx.lineTo(pad + size, pad + i * cell); ctx.stroke();
    }
    // 굵은 3×3 경계
    ctx.strokeStyle = '#8a6a45';
    ctx.lineWidth = Math.max(1.1, W * 0.015);
    for (var k = 3; k < 9; k += 3) {
      ctx.beginPath(); ctx.moveTo(pad + k * cell, pad); ctx.lineTo(pad + k * cell, pad + size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(pad, pad + k * cell); ctx.lineTo(pad + size, pad + k * cell); ctx.stroke();
    }
    roundRect(ctx, pad, pad, size, size, W * 0.03);
    ctx.strokeStyle = '#7d5c38';
    ctx.lineWidth = Math.max(1.4, W * 0.02);
    ctx.stroke();
    var nums = [
      [0, 0, '5', '#2f6f5e'], [0, 2, '3', '#2b2016'], [0, 5, '7', '#2b2016'],
      [1, 1, '7', '#2b2016'], [1, 4, '9', '#b5672f'], [1, 7, '1', '#2f6f5e'],
      [2, 3, '8', '#2b2016'], [2, 6, '2', '#2b2016'],
      [3, 0, '6', '#2b2016'], [3, 4, '3', '#2f6f5e'], [3, 8, '4', '#2b2016'],
      [4, 5, '5', '#b5672f'],
      [5, 0, '9', '#2b2016'], [5, 3, '6', '#2b2016'], [5, 7, '8', '#2f6f5e'],
      [6, 2, '5', '#2b2016'], [6, 6, '1', '#2b2016'],
      [7, 1, '4', '#2b2016'], [7, 3, '7', '#2f6f5e'], [7, 7, '6', '#2b2016'],
      [8, 5, '2', '#2b2016'], [8, 8, '3', '#b5672f']
    ];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 ' + Math.round(cell * 0.68) + 'px ' + FONT;
    nums.forEach(function (it) {
      ctx.fillStyle = it[3];
      ctx.fillText(it[2], pad + (it[0] + 0.5) * cell, pad + (it[1] + 0.5) * cell + 0.5);
    });
  }

  /* 💣 지뢰찾기 — 세이지 클레이 타일과 깃발·숫자 */
  function paintMinesweeperThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#e4f0e8'); bg.addColorStop(1, '#bcd4c7');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var pad = W * 0.1, gap = W * 0.022, n = 4;
    var cell = (W - pad * 2 - gap * (n - 1)) / n;
    var map = [
      ['c', 'f', 'o1', 'o2'],
      ['o1', 'o2', 'f', 'o1'],
      ['oB', 'o1', 'f', 'c'],
      ['c', 'o1', 'o1', 'oB']
    ];
    var numColor = { '1': '#3c5d8c', '2': '#2f7d4f', '3': '#c0392b' };
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        var x = pad + c * (cell + gap), y = pad + r * (cell + gap);
        var v = map[r][c];
        var closed = v === 'c' || v === 'f';
        ctx.save();
        if (closed) {
          ctx.shadowColor = 'rgba(45,75,60,.35)';
          ctx.shadowBlur = cell * 0.12;
          ctx.shadowOffsetY = cell * 0.08;
          roundRect(ctx, x, y, cell, cell, cell * 0.24);
          var cg = ctx.createLinearGradient(x, y, x, y + cell);
          cg.addColorStop(0, '#c6dccf'); cg.addColorStop(1, '#8db3a1');
          ctx.fillStyle = cg; ctx.fill();
          ctx.restore();
          roundRect(ctx, x + cell * 0.09, y + cell * 0.08, cell * 0.82, cell * 0.16, cell * 0.1);
          ctx.fillStyle = 'rgba(255,255,255,.45)'; ctx.fill();
          if (v === 'f') {
            ctx.strokeStyle = '#4a3a2a';
            ctx.lineWidth = Math.max(1, cell * 0.1);
            ctx.lineCap = 'round';
            ctx.beginPath(); ctx.moveTo(x + cell * 0.36, y + cell * 0.18); ctx.lineTo(x + cell * 0.36, y + cell * 0.8); ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(x + cell * 0.4, y + cell * 0.22); ctx.lineTo(x + cell * 0.72, y + cell * 0.36); ctx.lineTo(x + cell * 0.4, y + cell * 0.5);
            ctx.closePath(); ctx.fillStyle = '#e24b3a'; ctx.fill();
            ctx.beginPath(); ctx.moveTo(x + cell * 0.24, y + cell * 0.82); ctx.lineTo(x + cell * 0.52, y + cell * 0.82); ctx.stroke();
          }
        } else {
          roundRect(ctx, x, y, cell, cell, cell * 0.22);
          ctx.fillStyle = '#f8f1e3'; ctx.fill();
          ctx.strokeStyle = 'rgba(160,135,100,.35)'; ctx.lineWidth = Math.max(0.8, cell * 0.045); ctx.stroke();
          var d = v.replace('o', '');
          if (d && d !== 'B') {
            ctx.fillStyle = numColor[d] || '#2b2016';
            ctx.font = '900 ' + Math.round(cell * 0.62) + 'px ' + FONT;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillText(d, x + cell * 0.5, y + cell * 0.54);
          }
        }
      }
    }
  }

  /* 🀄 1인 마작 짝맞추기 — 초록 융단 위 입체 마작패 세 장 */
  function paintMahjongThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createRadialGradient(W * 0.5, H * 0.42, W * 0.08, W * 0.5, H * 0.55, W * 0.75);
    bg.addColorStop(0, '#2f8a70'); bg.addColorStop(0.7, '#1b6b59'); bg.addColorStop(1, '#0f4638');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    roundRect(ctx, W * 0.06, W * 0.06, W * 0.88, W * 0.88, W * 0.06);
    ctx.strokeStyle = 'rgba(232,199,122,.55)';
    ctx.lineWidth = Math.max(1, W * 0.012);
    ctx.stroke();

    function tile(cx, cy, w, rot, kind) {
      var h = w * 1.32, r = w * 0.14, dep = w * 0.085;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      // 그림자
      ctx.save();
      ctx.shadowColor = 'rgba(0,22,14,.55)'; ctx.shadowBlur = W * 0.05; ctx.shadowOffsetY = W * 0.03;
      roundRect(ctx, -w / 2 + dep * 0.4, -h / 2 + dep, w, h, r);
      ctx.fillStyle = '#0f5545'; ctx.fill();
      ctx.restore();
      // 두께(옆면)
      roundRect(ctx, -w / 2 + dep, -h / 2 + dep, w, h, r);
      var sg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      sg.addColorStop(0, '#fdf8e8'); sg.addColorStop(1, '#c9c2a6');
      ctx.fillStyle = sg; ctx.fill();
      // 앞면
      roundRect(ctx, -w / 2, -h / 2, w, h, r);
      var fg = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
      fg.addColorStop(0, '#fffef8'); fg.addColorStop(1, '#f3ecd8');
      ctx.fillStyle = fg; ctx.fill();
      ctx.strokeStyle = '#c9b88c'; ctx.lineWidth = Math.max(1, w * 0.04); ctx.stroke();
      if (kind === 'circle') {
        ctx.beginPath(); ctx.arc(0, 0, w * 0.27, 0, TAU); ctx.fillStyle = '#c62828'; ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, w * 0.17, 0, TAU); ctx.fillStyle = '#fffdf5'; ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, w * 0.085, 0, TAU); ctx.fillStyle = '#c62828'; ctx.fill();
      } else if (kind === 'bamboo') {
        ctx.strokeStyle = '#15803d';
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, w * 0.075);
        [-0.17, 0, 0.17].forEach(function (dx) {
          ctx.beginPath(); ctx.moveTo(dx * w, -h * 0.24); ctx.lineTo(dx * w, h * 0.24); ctx.stroke();
        });
        ctx.fillStyle = '#15803d';
        [-0.17, 0, 0.17].forEach(function (dx) {
          ctx.beginPath(); ctx.arc(dx * w, 0, w * 0.035, 0, TAU); ctx.fill();
        });
      } else {
        ctx.save();
        ctx.font = '900 ' + Math.round(w * 0.56) + 'px ' + FONT;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = '#c62828';
        ctx.fillText('中', 0, w * 0.03);
        ctx.restore();
      }
      ctx.restore();
    }
    tile(W * 0.56, H * 0.37, W * 0.34, 0.02, 'circle');
    tile(W * 0.32, H * 0.63, W * 0.35, -0.13, 'bamboo');
    tile(W * 0.69, H * 0.62, W * 0.35, 0.11, 'chung');
  }

  /* 🧠 색깔·글자 엇박자 — 크림·연보라 화면에 파란 "빨강" 글자와 색 버튼 */
  function paintColorStroopThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    ctx.fillStyle = '#fff6e8'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#f3eeff'; ctx.fillRect(0, H * 0.56, W, H * 0.44);
    ctx.beginPath(); ctx.moveTo(0, H * 0.56); ctx.lineTo(W, H * 0.56);
    ctx.strokeStyle = '#7b3fe4'; ctx.lineWidth = Math.max(2, W * 0.035); ctx.stroke();
    ctx.save();
    ctx.font = '900 ' + Math.round(W * 0.26) + 'px ' + FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1D63FF';
    ctx.fillText('빨강', W * 0.5, H * 0.29);
    ctx.restore();
    var cols = ['#EF233C', '#1D63FF', '#10B956', '#FFD400'];
    for (var i = 0; i < 4; i++) {
      var cx = W * (0.19 + i * 0.207), cy = H * 0.74, rad = W * 0.07;
      ctx.save();
      ctx.shadowColor = 'rgba(60,40,20,.28)'; ctx.shadowBlur = W * 0.025; ctx.shadowOffsetY = W * 0.015;
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU); ctx.fillStyle = cols[i]; ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.arc(cx, cy, rad, 0, TAU);
      ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(1.5, W * 0.018); ctx.stroke();
    }
  }

  /* 🎫 골목 제기왕 — 크림 바탕에 제기와 신발, 점선 궤적 (방문 배지가 덮는 아래 18%는 비운다) */
  function paintJegiThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fdf7e6'); bg.addColorStop(1, '#f0d9ae');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 점선 궤적
    ctx.save();
    ctx.strokeStyle = 'rgba(47,107,79,.55)';
    ctx.lineWidth = Math.max(1.2, W * 0.022);
    ctx.lineCap = 'round';
    ctx.setLineDash([W * 0.02, W * 0.055]);
    ctx.beginPath();
    ctx.moveTo(W * 0.40, H * 0.60);
    ctx.quadraticCurveTo(W * 0.15, H * 0.42, W * 0.25, H * 0.16);
    ctx.stroke();
    ctx.restore();
    // 신발 (아래)
    ctx.save();
    ctx.shadowColor = 'rgba(80,50,15,.25)'; ctx.shadowBlur = W * 0.03; ctx.shadowOffsetY = W * 0.015;
    roundRect(ctx, W * 0.24, H * 0.69, W * 0.56, H * 0.075, W * 0.045);
    ctx.fillStyle = '#fff8e6'; ctx.fill();
    ctx.restore();
    roundRect(ctx, W * 0.24, H * 0.69, W * 0.56, H * 0.075, W * 0.045);
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.2, W * 0.026); ctx.stroke();
    roundRect(ctx, W * 0.23, H * 0.745, W * 0.58, H * 0.045, W * 0.022);
    ctx.fillStyle = '#2a2118'; ctx.fill();
    // 제기 깃 (세 갈래)
    var cx = W * 0.54, cy = H * 0.40, uw = Math.max(1.6, W * 0.062);
    [[0.30, 0.07, '#D2452F'], [0.54, 0.02, '#E2A93B'], [0.78, 0.07, '#2F6B4F']].forEach(function (f) {
      ctx.strokeStyle = '#2a2118'; ctx.lineWidth = uw;
      ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(W * f[0], H * f[1]); ctx.stroke();
      ctx.strokeStyle = f[2]; ctx.lineWidth = uw * 0.52;
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(W * f[0], H * f[1]); ctx.stroke();
    });
    // 제기 동전
    ctx.beginPath(); ctx.arc(cx, cy + H * 0.05, W * 0.11, 0, TAU);
    var cg = ctx.createRadialGradient(cx - W * 0.04, cy + H * 0.01, W * 0.02, cx, cy + H * 0.05, W * 0.125);
    cg.addColorStop(0, '#ffe08a'); cg.addColorStop(1, '#d99b22');
    ctx.fillStyle = cg; ctx.fill();
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.4, W * 0.03); ctx.stroke();
    ctx.fillStyle = '#2a2118';
    roundRect(ctx, cx - W * 0.032, cy + H * 0.018, W * 0.064, W * 0.064, W * 0.012); ctx.fill();
  }

  /* 🔢 2048 — 입체 크림 타일 2 · 8 · 32 · 2048 */
  function paint2048Thumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fbf4e4'); bg.addColorStop(1, '#eeddc0');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var gap = W * 0.038;
    var cell = W * 0.35;
    var x0 = (W - (cell * 2 + gap)) / 2;
    var y0 = H * 0.045;
    var tiles = [
      ['2', '#f2dfb8', '#7b6548'], ['8', '#f6b88a', '#6b3410'],
      ['32', '#ef7f62', '#ffffff'], ['2048', '#e3a52c', '#54380c']
    ];
    for (var i = 0; i < 4; i++) {
      var x = x0 + (i % 2) * (cell + gap), y = y0 + Math.floor(i / 2) * (cell + gap);
      ctx.save();
      ctx.shadowColor = 'rgba(120,80,30,.22)'; ctx.shadowBlur = W * 0.03; ctx.shadowOffsetY = W * 0.015;
      roundRect(ctx, x, y, cell, cell, cell * 0.22);
      ctx.fillStyle = tiles[i][1]; ctx.fill();
      ctx.restore();
      roundRect(ctx, x, y, cell, cell, cell * 0.22);
      ctx.strokeStyle = 'rgba(120,80,30,.18)'; ctx.lineWidth = Math.max(0.8, W * 0.012); ctx.stroke();
      var label = tiles[i][0];
      var fs = cell * (label.length >= 4 ? 0.34 : (label.length === 2 ? 0.46 : 0.56));
      thumbText(ctx, label, x + cell / 2, y + cell / 2 + cell * 0.03, fs, tiles[i][2], 900);
    }
  }

  /* 🔤 한글 워들 — 자모 6칸 타일과 실시간 두 글자 */
  function paintWordleThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#fbf8ec'); bg.addColorStop(1, '#e9e2c8');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var jamo = ['ㅎ', 'ㅏ', 'ㄱ', 'ㅅ', 'ㅐ', 'ㅇ'];
    var col = ['#43a36b', '#43a36b', '#e8b13c', '#43a36b', '#43a36b', '#9a9d8c'];
    var pad = W * 0.075, gap = W * 0.025;
    var tw = (W - pad * 2 - gap * 5) / 6, th = tw * 1.32;
    var y = H * 0.13;
    for (var i = 0; i < 6; i++) {
      var x = pad + i * (tw + gap);
      ctx.save();
      ctx.shadowColor = 'rgba(70,60,30,.22)'; ctx.shadowBlur = W * 0.022; ctx.shadowOffsetY = W * 0.012;
      roundRect(ctx, x, y, tw, th, tw * 0.22);
      ctx.fillStyle = col[i]; ctx.fill();
      ctx.restore();
      thumbText(ctx, jamo[i], x + tw / 2, y + th / 2 + th * 0.03, tw * 0.58, '#ffffff', 900);
    }
    // 아래: 완성된 두 글자 낱말
    var wy = H * 0.46;
    ctx.save();
    ctx.shadowColor = 'rgba(70,60,30,.18)'; ctx.shadowBlur = W * 0.03; ctx.shadowOffsetY = W * 0.012;
    roundRect(ctx, W * 0.22, wy, W * 0.56, H * 0.19, W * 0.07);
    ctx.fillStyle = '#fffdf5'; ctx.fill();
    ctx.restore();
    roundRect(ctx, W * 0.22, wy, W * 0.56, H * 0.19, W * 0.07);
    ctx.strokeStyle = '#cbbf9c'; ctx.lineWidth = Math.max(1, W * 0.016); ctx.stroke();
    thumbText(ctx, '학생', W * 0.5, wy + H * 0.10, W * 0.14, '#2b2016', 900);
  }

  /* 📚 초성퀴즈 — ㄱ·ㅂ 초성 타일 두 장과 낱말 카드 */
  function paintChosungThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H;
    var bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#f7faff'); bg.addColorStop(1, '#dce8fa');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    function tile(cx, cy, size, fill, ink, ch) {
      ctx.save();
      ctx.shadowColor = 'rgba(40,60,110,.28)'; ctx.shadowBlur = W * 0.035; ctx.shadowOffsetY = W * 0.018;
      roundRect(ctx, cx - size / 2, cy - size / 2, size, size, size * 0.24);
      ctx.fillStyle = fill; ctx.fill();
      ctx.restore();
      roundRect(ctx, cx - size / 2, cy - size / 2, size, size, size * 0.24);
      ctx.strokeStyle = 'rgba(255,255,255,.65)'; ctx.lineWidth = Math.max(1, W * 0.016); ctx.stroke();
      thumbText(ctx, ch, cx, cy + size * 0.03, size * 0.58, ink, 900);
    }
    tile(W * 0.32, H * 0.23, W * 0.33, '#5b8def', '#ffffff', 'ㄱ');
    tile(W * 0.68, H * 0.23, W * 0.33, '#f4a259', '#ffffff', 'ㅂ');
    // 화살표
    ctx.strokeStyle = '#6b7c99'; ctx.lineWidth = Math.max(1.5, W * 0.03); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(W * 0.42, H * 0.49); ctx.lineTo(W * 0.58, H * 0.49);
    ctx.moveTo(W * 0.52, H * 0.445); ctx.lineTo(W * 0.58, H * 0.49); ctx.lineTo(W * 0.52, H * 0.535); ctx.stroke();
    // 낱말 카드
    ctx.save();
    ctx.shadowColor = 'rgba(40,60,110,.18)'; ctx.shadowBlur = W * 0.03; ctx.shadowOffsetY = W * 0.012;
    roundRect(ctx, W * 0.22, H * 0.60, W * 0.56, H * 0.17, W * 0.07);
    ctx.fillStyle = '#fffdf8'; ctx.fill();
    ctx.restore();
    roundRect(ctx, W * 0.22, H * 0.60, W * 0.56, H * 0.17, W * 0.07);
    ctx.strokeStyle = '#b9cbe8'; ctx.lineWidth = Math.max(1, W * 0.016); ctx.stroke();
    thumbText(ctx, '김밥', W * 0.5, H * 0.685, W * 0.125, '#1f3355', 900);
  }

  /* ⚡ 반응속도 테스트 — 신호등 세 불빛과 184ms */
  function paintReactionThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#f2f6ff'); bg.addColorStop(1, '#d5e1f8');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 신호등 판
    ctx.save();
    ctx.shadowColor = 'rgba(20,35,70,.35)'; ctx.shadowBlur = W * 0.04; ctx.shadowOffsetY = W * 0.02;
    roundRect(ctx, W * 0.31, H * 0.045, W * 0.38, H * 0.53, W * 0.10);
    ctx.fillStyle = '#263650'; ctx.fill();
    ctx.restore();
    var lights = [['#f2b705', false], ['#e2533f', false], ['#30c06a', true]];
    for (var i = 0; i < 3; i++) {
      var cy = H * (0.14 + i * 0.155), r = W * 0.090;
      ctx.save();
      if (lights[i][1]) { ctx.shadowColor = 'rgba(48,192,106,.95)'; ctx.shadowBlur = W * 0.14; }
      ctx.beginPath(); ctx.arc(W * 0.5, cy, r, 0, TAU);
      ctx.fillStyle = lights[i][0]; ctx.fill();
      ctx.restore();
      if (lights[i][1]) {
        ctx.beginPath(); ctx.arc(W * 0.5, cy, r * 0.45, 0, TAU);
        ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fill();
      }
    }
    // 184ms 알약
    ctx.save();
    ctx.shadowColor = 'rgba(20,35,70,.22)'; ctx.shadowBlur = W * 0.03; ctx.shadowOffsetY = W * 0.014;
    roundRect(ctx, W * 0.18, H * 0.615, W * 0.64, H * 0.17, H * 0.085);
    ctx.fillStyle = '#fffdf8'; ctx.fill();
    ctx.restore();
    roundRect(ctx, W * 0.18, H * 0.615, W * 0.64, H * 0.17, H * 0.085);
    ctx.strokeStyle = '#a9c1ea'; ctx.lineWidth = Math.max(1, W * 0.016); ctx.stroke();
    thumbText(ctx, '184ms', W * 0.5, H * 0.70, W * 0.135, '#1d3a6e', 900);
  }

  /* ⚾ 숫자 야구 — 야구공과 4·7·2 판정 타일 */
  function paintNumberBaseballThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#f7f4e9'); bg.addColorStop(1, '#cfe0c6');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 야구공
    var bx = W * 0.5, by = H * 0.27, br = W * 0.19;
    ctx.save();
    ctx.shadowColor = 'rgba(40,60,35,.3)'; ctx.shadowBlur = W * 0.04; ctx.shadowOffsetY = W * 0.02;
    ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU);
    var bg2 = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
    bg2.addColorStop(0, '#ffffff'); bg2.addColorStop(1, '#f1e9d6');
    ctx.fillStyle = bg2; ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.arc(bx, by, br, 0, TAU);
    ctx.strokeStyle = '#c8b88f'; ctx.lineWidth = Math.max(1, W * 0.016); ctx.stroke();
    ctx.save();
    ctx.strokeStyle = '#d8392b'; ctx.lineWidth = Math.max(1.3, W * 0.024); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(bx - br * 1.02, by, br * 0.95, -0.62, 0.62); ctx.stroke();
    ctx.beginPath(); ctx.arc(bx + br * 1.02, by, br * 0.95, Math.PI - 0.62, Math.PI + 0.62); ctx.stroke();
    ctx.restore();
    // 판정 타일 4 · 7 · 2
    var digits = [['4', '#3fb36f', '#ffffff'], ['7', '#ffe27a', '#6a4a00'], ['2', '#cfd6d1', '#67736c']];
    var tw = W * 0.185, gap = W * 0.045;
    var totalW = tw * 3 + gap * 2;
    var x0 = (W - totalW) / 2, ty = H * 0.54;
    for (var i = 0; i < 3; i++) {
      var x = x0 + i * (tw + gap);
      ctx.save();
      ctx.shadowColor = 'rgba(40,60,35,.25)'; ctx.shadowBlur = W * 0.028; ctx.shadowOffsetY = W * 0.014;
      roundRect(ctx, x, ty, tw, tw, tw * 0.24);
      ctx.fillStyle = digits[i][1]; ctx.fill();
      ctx.restore();
      roundRect(ctx, x, ty, tw, tw, tw * 0.24);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(0.8, W * 0.012); ctx.stroke();
      thumbText(ctx, digits[i][0], x + tw / 2, ty + tw / 2 + tw * 0.04, tw * 0.62, digits[i][2], 900);
    }
  }

  /* 🧱 벽돌깨기 도파민형 — 어두운 남색 바탕에 네온 벽돌과 공·패들 */
  function paintBrickBlastThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d1230'); bg.addColorStop(1, '#232c63');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    var rows = [
      ['#ff5d8f', '#38bdf8', '#ffd93d'],
      ['#38bdf8', '#ffd93d', '#34d399'],
      ['#ffd93d', '#8b5cf6', '#ff5d8f']
    ];
    var pad = W * 0.075, gap = W * 0.03;
    var bw = (W - pad * 2 - gap * 2) / 3, bh = H * 0.10;
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        if (r === 2 && c === 1) continue; // 깨진 자리
        var x = pad + c * (bw + gap), y = H * 0.065 + r * (bh + gap);
        ctx.save();
        ctx.shadowColor = rows[r][c]; ctx.shadowBlur = W * 0.05;
        roundRect(ctx, x, y, bw, bh, bh * 0.28);
        ctx.fillStyle = rows[r][c]; ctx.fill();
        ctx.restore();
        roundRect(ctx, x + bw * 0.1, y + bh * 0.16, bw * 0.8, bh * 0.22, bh * 0.11);
        ctx.fillStyle = 'rgba(255,255,255,.35)'; ctx.fill();
      }
    }
    // 공 + 궤적
    var bx = W * 0.58, by = H * 0.53;
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.lineWidth = Math.max(1.2, W * 0.022); ctx.lineCap = 'round';
    ctx.setLineDash([W * 0.015, W * 0.04]);
    ctx.beginPath(); ctx.moveTo(W * 0.28, H * 0.70); ctx.lineTo(bx, by); ctx.stroke();
    ctx.restore();
    ctx.save();
    ctx.shadowColor = 'rgba(255,255,255,.9)'; ctx.shadowBlur = W * 0.10;
    ctx.beginPath(); ctx.arc(bx, by, W * 0.062, 0, TAU);
    ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.restore();
    // 패들
    ctx.save();
    ctx.shadowColor = 'rgba(139,233,253,.8)'; ctx.shadowBlur = W * 0.06;
    roundRect(ctx, W * 0.22, H * 0.645, W * 0.56, H * 0.07, H * 0.035);
    var pg = ctx.createLinearGradient(0, H * 0.645, 0, H * 0.715);
    pg.addColorStop(0, '#c8f6ff'); pg.addColorStop(1, '#54c7e8');
    ctx.fillStyle = pg; ctx.fill();
    ctx.restore();
  }

  /* 🏹 한 발 투호 — 한지 마당 위 세 항아리(1·2·3점)와 궤적·화살 */
  function paintTuhoThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fbf4e2'); bg.addColorStop(0.55, '#f1e3c6'); bg.addColorStop(1, '#d8c39c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 담장 띠
    ctx.fillStyle = 'rgba(47,107,79,.16)'; ctx.fillRect(0, H * 0.40, W, H * 0.035);
    ctx.fillStyle = 'rgba(46,33,24,.22)'; ctx.fillRect(0, H * 0.435, W, Math.max(1, W * 0.012));
    // 궤적 점선
    ctx.save();
    ctx.fillStyle = 'rgba(47,107,79,.85)';
    for (var i = 0; i < 9; i++) {
      var t = i / 8;
      var px = W * (0.10 + t * 0.52);
      var py = H * (0.86 - Math.sin(t * Math.PI * 0.62) * 0.40 - t * 0.08);
      ctx.beginPath(); ctx.arc(px, py, Math.max(1.2, W * (i === 8 ? 0.026 : 0.014)), 0, TAU); ctx.fill();
    }
    ctx.restore();
    // 항아리 그리기 (뒤 → 앞)
    function jar(cx, rimY, k, dots, ears) {
      var rx = W * 0.088 * k, ry = rx * 0.32, h = rx * 2.5, belly = rx * 1.52, foot = rx * 1.02;
      ctx.save();
      ctx.fillStyle = 'rgba(42,33,24,.18)';
      ctx.beginPath(); ctx.ellipse(cx, rimY + h + W * 0.012, belly, W * 0.022, 0, 0, TAU); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - rx, rimY);
      ctx.bezierCurveTo(cx - belly * 1.08, rimY + h * 0.4, cx - belly * 0.9, rimY + h * 0.82, cx - foot, rimY + h);
      ctx.lineTo(cx + foot, rimY + h);
      ctx.bezierCurveTo(cx + belly * 0.9, rimY + h * 0.82, cx + belly * 1.08, rimY + h * 0.4, cx + rx, rimY);
      ctx.closePath();
      var jg = ctx.createLinearGradient(cx - belly, 0, cx + belly, 0);
      jg.addColorStop(0, '#5c3320'); jg.addColorStop(0.45, '#a6653a'); jg.addColorStop(1, '#4f2a17');
      ctx.fillStyle = jg; ctx.fill();
      ctx.lineJoin = 'round'; ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.4, W * 0.024 * k); ctx.stroke();
      // 점 문양
      for (var d = 0; d < dots; d++) {
        var ox = cx + (d - (dots - 1) / 2) * rx * 0.5;
        ctx.beginPath(); ctx.arc(ox, rimY + h * 0.56, Math.max(1.1, rx * 0.16), 0, TAU);
        ctx.fillStyle = '#fff8e6'; ctx.fill();
        ctx.lineWidth = Math.max(0.8, rx * 0.06); ctx.strokeStyle = '#2a2118'; ctx.stroke();
      }
      // 입구
      ctx.beginPath(); ctx.ellipse(cx, rimY, rx * 1.12, ry * 1.22, 0, 0, TAU);
      ctx.fillStyle = '#c98a4b'; ctx.fill();
      ctx.lineWidth = Math.max(1, W * 0.016 * k); ctx.strokeStyle = '#2a2118'; ctx.stroke();
      ctx.beginPath(); ctx.ellipse(cx, rimY, rx * 0.82, ry * 0.82, 0, 0, TAU);
      ctx.fillStyle = '#2a1810'; ctx.fill();
      // 귀 고리
      if (ears) {
        [-1, 1].forEach(function (sd) {
          var ex = cx + sd * rx * 1.42, ey = rimY + h * 0.16, ro = rx * 0.52, ri = rx * 0.32;
          ctx.beginPath(); ctx.arc(ex, ey, ro, 0, TAU); ctx.fillStyle = '#c98a4b'; ctx.fill();
          ctx.lineWidth = Math.max(1, W * 0.018 * k); ctx.strokeStyle = '#2a2118'; ctx.stroke();
          ctx.beginPath(); ctx.arc(ex, ey, ri, 0, TAU); ctx.fillStyle = '#2a1810'; ctx.fill();
        });
      }
      ctx.restore();
    }
    jar(W * 0.70, H * 0.34, 0.78, 3, true);
    jar(W * 0.47, H * 0.50, 0.96, 2, false);
    jar(W * 0.27, H * 0.64, 1.15, 1, false);
    // 날아가는 화살
    ctx.save();
    ctx.translate(W * 0.80, H * 0.17);
    ctx.rotate(0.66);
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.8, W * 0.045); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-W * 0.28, 0); ctx.lineTo(-W * 0.05, 0); ctx.stroke();
    ctx.strokeStyle = '#e2a93b'; ctx.lineWidth = Math.max(0.8, W * 0.016);
    ctx.beginPath(); ctx.moveTo(-W * 0.27, 0); ctx.lineTo(-W * 0.06, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-W * 0.04, 0); ctx.lineTo(-W * 0.11, -W * 0.045); ctx.lineTo(-W * 0.11, W * 0.045); ctx.closePath();
    ctx.fillStyle = '#c98a4b'; ctx.fill(); ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(0.8, W * 0.014); ctx.lineJoin = 'round'; ctx.stroke();
    [[0, '#D2452F'], [W * 0.05, '#2F6B4F'], [W * 0.10, '#E2A93B']].forEach(function (f) {
      ctx.strokeStyle = f[1]; ctx.lineWidth = Math.max(1.6, W * 0.032); ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-W * 0.27 + f[0], 0); ctx.lineTo(-W * 0.33 + f[0], -W * 0.075); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-W * 0.27 + f[0], 0); ctx.lineTo(-W * 0.33 + f[0], W * 0.075); ctx.stroke();
    });
    ctx.restore();
  }

  /* 🕹️ 문방구 뽑기방 — 크림·청록 간판 아래 유리 진열장, 집게와 다섯 상품 */
  function paintPpopgiThumb(canvas) {
    var g = thumbCtx(canvas);
    if (!g) return;
    var ctx = g.ctx, W = g.W, H = g.H, TAU = Math.PI * 2;
    var bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#fff8e6'); bg.addColorStop(0.6, '#f6e7c4'); bg.addColorStop(1, '#e8cf9c');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    // 간판
    var sx = W * 0.08, sw = W * 0.84, sy = H * 0.06, sh = H * 0.14;
    ctx.fillStyle = '#2f8f83'; roundRect(ctx, sx, sy, sw, sh, W * 0.025); ctx.fill();
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.2, W * 0.014); ctx.stroke();
    ctx.fillStyle = '#fff8e6'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 ' + Math.max(7, Math.round(W * 0.085)) + 'px sans-serif';
    ctx.fillText('문방구 뽑기방', W / 2, sy + sh * 0.54, sw * 0.86);
    for (var i = 0; i < 6; i++) {
      ctx.beginPath(); ctx.arc(sx + sw * (0.1 + i * 0.16), sy + sh * 0.14, Math.max(1.2, W * 0.012), 0, TAU);
      ctx.fillStyle = i % 2 ? '#ffe27a' : '#fff1b8'; ctx.fill();
    }
    // 유리 진열장
    var gx = W * 0.1, gy = H * 0.23, gw = W * 0.8, gh = H * 0.62;
    var gl = ctx.createLinearGradient(0, gy, 0, gy + gh);
    gl.addColorStop(0, '#eaf6f4'); gl.addColorStop(1, '#c3e2dd');
    ctx.fillStyle = gl; roundRect(ctx, gx, gy, gw, gh, W * 0.03); ctx.fill();
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.6, W * 0.018); ctx.stroke();
    // 기둥
    ctx.fillStyle = '#e2a93b';
    roundRect(ctx, gx - W * 0.035, gy - H * 0.03, W * 0.035, gh + H * 0.06, 2); ctx.fill(); ctx.stroke();
    roundRect(ctx, gx + gw, gy - H * 0.03, W * 0.035, gh + H * 0.06, 2); ctx.fill(); ctx.stroke();
    // 반사
    ctx.save(); roundRect(ctx, gx, gy, gw, gh, W * 0.03); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.beginPath(); ctx.moveTo(gx + gw * 0.16, gy); ctx.lineTo(gx + gw * 0.3, gy); ctx.lineTo(gx + gw * 0.06, gy + gh); ctx.lineTo(gx - gw * 0.08, gy + gh); ctx.closePath(); ctx.fill();
    ctx.restore();
    // 레일 + 집게
    var rail = gy + H * 0.05;
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.6, W * 0.02); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(gx + W * 0.04, rail); ctx.lineTo(gx + gw - W * 0.04, rail); ctx.stroke();
    var cx = gx + gw * 0.52, cy = gy + H * 0.26;
    ctx.fillStyle = '#e2a93b'; roundRect(ctx, cx - W * 0.055, rail - H * 0.015, W * 0.11, H * 0.055, W * 0.015); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, rail + H * 0.04); ctx.lineTo(cx, cy); ctx.stroke();
    var span = W * 0.085, fl = H * 0.1;
    ctx.beginPath(); ctx.moveTo(cx - W * 0.02, cy + H * 0.015); ctx.quadraticCurveTo(cx - span, cy + fl * 0.5, cx - span, cy + fl); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + W * 0.02, cy + H * 0.015); ctx.quadraticCurveTo(cx + span, cy + fl * 0.5, cx + span, cy + fl); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy + H * 0.015); ctx.lineTo(cx, cy + fl + 2); ctx.stroke();
    // 잡힌 인형 (곰)
    var pr = W * 0.1;
    ctx.beginPath(); ctx.arc(cx, cy + pr * 0.35, pr, 0, TAU); ctx.fillStyle = '#c98a4b'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx - pr * 0.62, cy - pr * 0.28, pr * 0.36, 0, TAU); ctx.fillStyle = '#b9793f'; ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx + pr * 0.62, cy - pr * 0.28, pr * 0.36, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx, cy + pr * 0.62, pr * 0.36, pr * 0.27, 0, 0, TAU); ctx.fillStyle = '#f2ddb8'; ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2a2118';
    ctx.beginPath(); ctx.arc(cx - pr * 0.3, cy + pr * 0.2, pr * 0.11, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + pr * 0.3, cy + pr * 0.2, pr * 0.11, 0, TAU); ctx.fill();
    // 바닥 상품 + 출구
    var floor = gy + gh;
    ctx.fillStyle = '#3a2a20'; roundRect(ctx, gx + W * 0.03, floor - H * 0.1, W * 0.13, H * 0.1, W * 0.02); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#c9a15e'; ctx.fillRect(gx + W * 0.02, floor - H * 0.02, gw - W * 0.04, Math.max(2, H * 0.022));
    ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.6, W * 0.018);
    ctx.beginPath(); ctx.moveTo(gx + W * 0.01, floor); ctx.lineTo(gx + gw - W * 0.01, floor); ctx.stroke();
    // 작은 상품 3종 (딱지·지우개·로봇)
    var items = [['#d2452f', '.66'], ['#fffdf5', '.78'], ['#9fc7c1', '.9']];
    for (var k = 0; k < items.length; k++) {
      var ix = gx + gw * parseFloat(items[k][1]), ir = W * 0.062, iy = floor - ir;
      ctx.beginPath(); ctx.arc(ix, iy, ir, 0, TAU); ctx.fillStyle = items[k][0]; ctx.fill(); ctx.strokeStyle = '#2a2118'; ctx.lineWidth = Math.max(1.4, W * 0.016); ctx.stroke();
      if (k === 2) { ctx.fillStyle = '#2a2118'; ctx.fillRect(ix - ir * 0.42, iy - ir * 0.3, ir * 0.3, ir * 0.28); ctx.fillRect(ix + ir * 0.12, iy - ir * 0.3, ir * 0.3, ir * 0.28); }
      if (k === 1) { ctx.fillStyle = '#2f8f83'; ctx.fillRect(ix - ir * 0.6, iy - ir * 0.16, ir * 1.2, ir * 0.3); }
      if (k === 0) { ctx.fillStyle = '#e2a93b'; ctx.fillRect(ix - ir * 0.3, iy - ir * 0.42, ir * 0.62, ir * 0.62); ctx.strokeRect(ix - ir * 0.3, iy - ir * 0.42, ir * 0.62, ir * 0.62); }
    }
  }

  function tileBadge(game, p) {
    return (game.preview && game.preview.kind === 'runebreak') ? runeBadge()
      : (game.preview && game.preview.kind === 'merge-kingdom') ? mergeBadge()
      : (game.preview && game.preview.kind === 'water-sort') ? waterBadge()
      : (game.preview && game.preview.kind === 'watermelon') ? watermelonBadge()
      : (game.preview && game.preview.kind === 'arrow-puzzle') ? arrowBadge()
      : (game.preview && game.preview.kind === 'tangle-untie') ? tangleBadge()
      : (game.preview && game.preview.kind === 'car-out') ? carOutBadge()
      : (game.preview && game.preview.kind === 'screw-jam') ? screwJamBadge()
      : (game.preview && game.preview.kind === 'matgo') ? matgoBadge()
      : (game.preview && game.preview.kind === 'bus-404') ? bus404Badge()
      : statusBadge(p);
  }

  /* 플레이스토어형 아이콘 타일 — 둥근 정사각 미리보기 + 짧은 이름 + 작은 진행/접속 뱃지 */
  function gameTile(game) {
    var p = readProgress(game);
    var badge = tileBadge(game, p);
    // 진행 배지가 없고 신작이면 왼쪽 위에 NEW
    var badgeHtml = badge
      ? '<span class="tile-badge" title="' + esc(badge) + '"><i class="pulse" aria-hidden="true"></i>' + esc(badge) + '</span>'
      : (isNewGame(game) ? '<span class="tile-badge is-new" title="새로 나온 게임">NEW</span>' : '');
    var a = document.createElement('a');
    a.className = 'game-tile';
    a.href = game.href;
    a.setAttribute('data-id', game.id);
    a.title = game.title + (game.meta && game.meta.length ? ' · ' + game.meta.join(' · ') : '');

    // 게임별 누적 접속 수 (visits.js 가 읽어 옵니다 · 값이 오면 아이콘 위에 작게 나타납니다)
    // 0이면 '접속 0회' 대신 '첫 도전' 배지로 바뀝니다(paintVisits).
    var visits =
      '<p class="card-visits" data-visits="' + esc(game.id) + '" aria-label="누적 접속 수">' +
        '<svg class="cv-eye" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.2 12S6 5.6 12 5.6 21.8 12 21.8 12 18 18.4 12 18.4 2.2 12 2.2 12Z"/><circle cx="12" cy="12" r="2.7"/></svg>' +
        '<span class="cv-k">접속</span>' +
        '<b class="cv-n">—</b>' +
        '<span class="cv-u">회</span>' +
        '<b class="cv-first">첫 도전</b>' +
      '</p>';

    a.innerHTML =
      '<div class="tile-icon">' +
        '<canvas role="img" aria-label="' + esc(game.title) + ' 미리보기"></canvas>' +
        badgeHtml +
        visits +
      '</div>' +
      '<span class="tile-name">' + esc(game.title) + '</span>';

    return { el: a, game: game, canvas: a.querySelector('canvas'), kind: 'stitch' };
  }

  function soonTile(game) {
    var d = document.createElement('div');
    d.className = 'game-tile soon';
    d.setAttribute('data-id', game.id);
    d.innerHTML =
      '<div class="tile-icon">' +
        '<canvas role="img" aria-label="준비 중인 게임 자리"></canvas>' +
        '<span class="tile-badge soon">준비 중</span>' +
      '</div>' +
      '<span class="tile-name">' + esc(game.title) + '</span>';
    return { el: d, game: game, canvas: d.querySelector('canvas'), kind: 'soon' };
  }

  /* 게임별 소개 (그리드 아래 접기 영역) */
  function renderGuide() {
    var guide = $('#gameGuide');
    if (!guide || typeof GAMES === 'undefined') return;
    guide.innerHTML = orderedLive().map(function (g) {
      return '<div class="guide-item">' +
        '<h3><span aria-hidden="true">' + esc(g.emoji || '') + '</span>' + esc(g.title) +
          (g.subtitle ? '<small>' + esc(g.subtitle) + '</small>' : '') + '</h3>' +
        '<p>' + esc(g.desc || '') + '</p>' +
      '</div>';
    }).join('');
  }

  /* ------------------------------------------------------------ 필터 */
  // 분류 탭 6개 — 390px에서도 잘리지 않게 '아케이드'까지 한 줄에(아주 좁으면 줄바꿈)
  var CATS = ['전체', '퍼즐', '두뇌', '보드·카드', '아케이드', '힐링'];
  function buildFilters() {
    filtersBox.innerHTML = '';
    CATS.forEach(function (c) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'filter-btn';
      b.textContent = c;
      b.setAttribute('aria-pressed', c === activeCat ? 'true' : 'false');
      b.addEventListener('click', function () { applyFilter(c); });
      filtersBox.appendChild(b);
    });
  }

  function applyFilter(cat, silent) {
    activeCat = cat;
    var btns = filtersBox.querySelectorAll('.filter-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute('aria-pressed', btns[i].textContent === cat ? 'true' : 'false');
    }

    var shownLive = 0;
    cardEls.forEach(function (item) {
      var g = item.game;
      var show = g.status === 'live'
        ? (cat === '전체' || g.categories.indexOf(cat) >= 0)
        : (cat === '전체');
      item.el.hidden = !show;
      if (show && g.status === 'live') shownLive++;
      if (show) item.el.classList.add('in');
      if (show && !silent && !firstRender) {
        item.el.classList.remove('entering');
        void item.el.offsetWidth;
        item.el.classList.add('entering');
      }
    });

    if (emptyState) emptyState.hidden = shownLive > 0 || cat === '전체';
  }

  /* ------------------------------------------------------------ 히어로 칩 */
  function renderChips() {
    if (!chipsBox) return;
    var live = GAMES.filter(function (g) { return g.status === 'live'; });
    var total = { done: 0, active: 0, stitches: 0, pct: 0 };

    var gemGems = 0;
    live.forEach(function (g) {
      var p = readProgress(g);
      total.done += p.done;
      total.active += p.active;
      if (g.progress && g.progress.unit === 'gem') gemGems += p.stitches;
      else total.stitches += p.stitches;
    });

    var html = '';
    if (total.stitches > 0) {
      var head = total.active
        ? '진행 중 · ' + total.active + '개 도안'
        : '완성 ' + total.done + '개';
      html += '<span class="chip accent">🧵 ' + esc(head) + '</span>';
      html += '<span class="chip">놓은 한 땀 <b>' + fmt(total.stitches) + '</b></span>';
      if (total.done) html += '<span class="chip">완성한 도안 <b>' + total.done + '</b></span>';
      html += '<span class="chip">진행 자동 저장</span>';
    } else {
      html += '<span class="chip">설치 없이 바로</span>';
      html += '<span class="chip">진행 자동 저장</span>';
      html += '<span class="chip">모바일 OK</span>';
    }
    if (gemGems > 0) {
      html += '<span class="chip accent">💎 박은 보석 <b>' + fmt(gemGems) + '</b></span>';
    }
    var rq = readRuneQuick();
    if (rq && rq.cleared) {
      html += '<span class="chip accent">🪨 룬브레이크 ' + rq.cleared + '스테이지 클리어</span>';
    }
    var wmBest = 0;
    try { wmBest = parseInt(localStorage.getItem('wm.best.v1') || '0', 10) || 0; } catch (e) { wmBest = 0; }
    if (wmBest > 0) {
      html += '<span class="chip accent">🍉 수박 합치기 최고 ' + fmt(wmBest) + '점</span>';
    }
    chipsBox.innerHTML = html;
  }

  /* ------------------------------------------------------------ 게임별 누적 접속 수 */
  var visitMap = {};        // { slug: 숫자 } 마지막으로 받아 온 값
  var visitAt = 0;          // 마지막으로 받아 온 시각
  var visitPending = false;
  var visitRetryTimer = null;
  var visitRetries = 0;     // 연속으로 못 받은 값을 다시 부르는 횟수 (최대 2번)
  var VISIT_FRESH = 20000;  // 이 시간 안에 받아 왔으면 다시 부르지 않는다

  function paintVisits() {
    if (!grid) return;
    var nodes = grid.querySelectorAll('.card-visits');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      var slug = node.getAttribute('data-visits');
      var num = node.querySelector('.cv-n');
      if (!num || !slug) continue;
      if (!Object.prototype.hasOwnProperty.call(visitMap, slug)) continue;  // 아직 모르면 '—' 그대로
      var v = visitMap[slug];
      if (v === null || v === undefined) {
        num.textContent = '—';
        node.classList.remove('is-live', 'is-zero');
        continue;
      }
      if (v === 0) {
        // '접속 0회' 대신 '첫 도전' — 아직 아무도 안 열어 본 게임에 도전 동기를 준다
        num.textContent = '';
        node.classList.add('is-live', 'is-zero');
        node.setAttribute('aria-label', '아직 접속 기록이 없어요 — 첫 도전');
        continue;
      }
      node.classList.remove('is-zero');
      num.textContent = fmt(v);
      node.classList.add('is-live');
      node.setAttribute('aria-label', '누적 접속 ' + fmt(v) + '회');
    }
  }

  function refreshVisits() {
    if (!window.PHVisit || typeof PHVisit.readCounts !== 'function') return;
    if (visitPending || typeof GAMES === 'undefined') return;
    var slugs = GAMES.filter(function (g) { return g.status === 'live'; })
      .map(function (g) { return g.id; });
    visitPending = true;
    PHVisit.readCounts(slugs).then(function (map) {
      visitPending = false;
      visitAt = Date.now();
      Object.keys(map).forEach(function (k) {
        // 실패(null)면 지난 값을 그대로 둔다 — 잠깐 '—' 로 깜빡이지 않게
        if (map[k] !== null || !Object.prototype.hasOwnProperty.call(visitMap, k)) visitMap[k] = map[k];
      });
      paintVisits();

      // 레이트 리밋·일시 장애로 못 받은 게 있으면 4초 뒤 한 번 더 (무한 반복하지 않게 두 번까지)
      var missing = slugs.filter(function (s) {
        return map[s] === null && !Object.prototype.hasOwnProperty.call(visitMap, s);
      });
      if (!missing.length) { visitRetries = 0; return; }
      if (visitRetries >= 2 || visitRetryTimer) return;
      visitRetries++;
      visitRetryTimer = setTimeout(function () {
        visitRetryTimer = null;
        visitAt = 0;              // 신선도 검사를 건너뛰고 바로 다시 읽는다
        refreshVisits();
      }, 4000);
    }, function () { visitPending = false; });
  }

  /* ------------------------------------------------------------ 전체 그리기 */
  function paintCard(item, animate) {
    if (!item.canvas) return;
    if (item.kind === 'stitch') {
      if (item.game.preview && item.game.preview.kind === 'runebreak') paintRunebreakThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'merge-kingdom') paintMergeThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'water-sort') paintWaterThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'watermelon') paintWatermelonThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'gem-stitch') paintGemThumb(item.canvas, item.game.preview, animate);
      else if (item.game.preview && item.game.preview.kind === 'arrow-puzzle') paintArrowThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'tangle-untie') paintTangleThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'car-out') paintCarOutThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'screw-jam') paintScrewJamThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'matgo') paintMatgoThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'bus-404') paintBus404Thumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'chess') paintChessThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'janggi') paintJanggiThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'omok') paintOmokThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'bunsik-tycoon') paintBunsikThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'sudoku') paintSudokuThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'minesweeper') paintMinesweeperThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'mahjong-solitaire') paintMahjongThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'color-stroop') paintColorStroopThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'jegi') paintJegiThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'game-2048') paint2048Thumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'k-wordle') paintWordleThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'chosung-quiz') paintChosungThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'reaction-test') paintReactionThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'number-baseball') paintNumberBaseballThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'brick-blast') paintBrickBlastThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'tuho') paintTuhoThumb(item.canvas);
      else if (item.game.preview && item.game.preview.kind === 'ppopgi') paintPpopgiThumb(item.canvas);
      else paintStitchThumb(item.canvas, item.game.preview, animate);
    } else {
      paintSoonThumb(item.canvas);
    }
  }

  /* ------------------------------------------------------------ 오늘의 한 판 (히어로 카드) */
  // games.js FEATURED(인기 8종 + 신작)를 날짜마다 한 바퀴씩 돌아가며 고른다. 같은 날이면 누가 봐도 같은 게임.
  function renderToday() {
    var card = $('#todayCard');
    if (!card || typeof GAMES === 'undefined') return;
    var all = orderedLive();
    if (!all.length) return;
    var feat = (typeof FEATURED !== 'undefined' && FEATURED) ? FEATURED : [];
    var pool = all.filter(function (g) { return feat.indexOf(g.id) >= 0; });
    if (!pool.length) pool = all;
    var g = pool[kstDayNumber() % pool.length];

    var nameEl = $('#todayName'), hookEl = $('#todayHook'), newEl = $('#todayNew');
    if (nameEl) nameEl.textContent = g.title;
    if (hookEl) hookEl.textContent = g.hook || (g.meta && g.meta.length ? g.meta.join(' · ') : g.title);
    if (newEl) newEl.hidden = !isNewGame(g);
    card.href = g.href + (g.href.indexOf('?') >= 0 ? '&' : '?') + 'utm_source=portal&utm_medium=hero&utm_campaign=today-pick';
    card.setAttribute('data-today', g.id);
    card.title = '오늘의 한 판 · ' + g.title;
    var cv = $('#todayThumb');
    if (cv) paintCard({ canvas: cv, game: g, kind: 'stitch' }, false);
  }

  function render(animate) {
    if (!grid) return;

    grid.innerHTML = '';
    cardEls = [];

    orderedLive().forEach(function (g) {
      var item = g.status === 'live' ? gameTile(g) : soonTile(g);
      grid.appendChild(item.el);
      cardEls.push(item);
      paintCard(item, firstRender && item.kind === 'stitch');
    });

    var liveCount = GAMES.filter(function (g) { return g.status === 'live'; }).length;
    if (countEl) countEl.textContent = liveCount + '개 플레이 가능';
    var heroCount = $('#heroCount');
    if (heroCount) heroCount.textContent = String(liveCount);

    renderChips();
    applyFilter(activeCat, true);
    paintVisits();

    if (firstRender) {
      cardEls.forEach(function (item) {
        item.el.classList.add('will-reveal');
      });
      observeReveal();
      setTimeout(revealAll, 1500);
      firstRender = false;
    } else {
      cardEls.forEach(function (item) { item.el.classList.remove('will-reveal'); });
    }
  }

  /* ------------------------------------------------------------ 등장 효과 */
  function revealAll() {
    var nodes = grid.querySelectorAll('.will-reveal');
    for (var i = 0; i < nodes.length; i++) nodes[i].classList.add('in');
  }

  function observeReveal() {
    var nodes = grid.querySelectorAll('.will-reveal');
    if (!nodes.length) return;
    if (!('IntersectionObserver' in window) ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      for (var i = 0; i < nodes.length; i++) nodes[i].classList.add('in');
      return;
    }
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        en.target.classList.add('in');
        io.unobserve(en.target);
      });
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.08 });
    for (var k = 0; k < nodes.length; k++) io.observe(nodes[k]);
  }

  /* ------------------------------------------------------------ 시작 */
  function init() {
    grid = $('#gameGrid');
    filtersBox = $('#filters');
    chipsBox = $('#heroChips');
    emptyState = $('#emptyState');
    countEl = $('#gameCount');
    if (!grid || typeof GAMES === 'undefined') return;

    buildFilters();
    renderGuide();
    renderToday();
    render(true);

    // 게임별 누적 접속 수는 카드가 그려진 뒤에 읽어 온다(첫 그림을 막지 않게)
    setTimeout(refreshVisits, 80);

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        renderToday();
        GAMES.forEach(function (g) {
          var item = cardEls.filter(function (it) { return it.game.id === g.id; })[0];
          if (item && !item.el.hidden) paintCard(item, false);
        });
      }, 180);
    });

    // 게임에서 돌아오거나 다른 탭에서 기록이 바뀌면 카드를 새로 읽는다
    window.addEventListener('storage', function (e) {
      if (!e.key || e.key === 'cs.progress.v2' || e.key === 'rb.quick.v1') render(false);
    });
    window.addEventListener('pageshow', function (e) {
      if (!e.persisted) return;
      render(false);
      if (Date.now() - visitAt > VISIT_FRESH) refreshVisits();
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      render(false);
      // 게임을 하고 돌아오면 숫자가 늘었을 수 있으니 조금 지났으면 다시 읽는다
      if (Date.now() - visitAt > VISIT_FRESH) refreshVisits();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

/* =====================================================================
   방문자 수 — 오늘 · 누적
   ---------------------------------------------------------------------
   · 집계는 무료 카운터 API(Abacus)를 씁니다. 서버가 없어도 동작하고,
     CORS(access-control-allow-origin: *)를 열어 두어 정적 페이지에서 바로 부를 수 있습니다.
   · '오늘'은 한국 시간(UTC+9) 자정에 새 키(day-YYYY-MM-DD)로 시작하므로 저절로 초기화됩니다.
   · 같은 브라우저에서 하루에 한 번만 +1 하고, 새로고침은 읽기(get)만 하므로 숫자가 늘지 않습니다.
   · 자동화·테스트 브라우저(Playwright, 헤드리스 크롬 등)는 절대 +1 하지 않고 읽기(get)만 하며,
     localStorage 기록도 남기지 않습니다. 주소에 ?notrack=1 · ?qa=1 을 붙여도 마찬가지입니다.
   · 아직 한 번도 센 적 없는 키는 Abacus 가 404 로 답하는데, 그때는 0명으로 봅니다.
   · 실패하면 조용히 '—' 로 두고 페이지는 그대로 씁니다.
   ===================================================================== */
(function () {
  var API = 'https://abacus.jasoncameron.dev';
  var NS = 'play-hancum';              // 이 사이트 전용 네임스페이스 (다른 사이트와 충돌 방지)
  var K_TOTAL = 'total';
  var F_TOTAL = 'ph.visit.total.v1';   // 마지막으로 누적을 센 날짜
  var F_DAY = 'ph.visit.day.v1';       // 마지막으로 오늘을 센 날짜
  var TIMEOUT = 7000;

  var elToday = null, elTotal = null, pill = null;

  // 테스트·자동화 브라우저인지 판별한다. 참이면 방문자 수를 절대 올리지 않는다.
  var isAutomated = (function () {
    try { if (navigator.webdriver === true) return true; } catch (e) {}
    try {
      // 주소에 ?notrack=1 이나 ?qa=1 을 붙인 점검용 방문
      if (/[?&](?:notrack|qa)=1(?:&|#|$)/.test(String(location.search || ''))) return true;
    } catch (e) {}
    try {
      var ua = String(navigator.userAgent || '');
      if (/headlesschrome|headless|phantomjs|puppeteer|playwright|selenium|webdriver/i.test(ua)) return true;
    } catch (e) {}
    return false;
  })();

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  // 한국 시간 기준 오늘 (한국은 서머타임이 없어 UTC+9 고정)
  function kstToday() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function write(key, val) {
    try {
      if (val) localStorage.setItem(key, val);
      else localStorage.removeItem(key);
    } catch (e) { /* 저장이 막힌 브라우저는 그냥 넘어간다 */ }
  }

  function fmtNum(n) {
    try { return Number(n).toLocaleString('ko-KR'); }
    catch (e) { return String(n); }
  }

  // 짧은 타임아웃을 건 JSON 요청. 실패하면 reject. missingIsZero 면 404(아직 한 번도 안 센 키)를 0 으로 본다.
  function request(path, missingIsZero) {
    if (typeof fetch !== 'function') return Promise.reject(new Error('no fetch'));
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = null;

    var opts = { cache: 'no-store', credentials: 'omit', mode: 'cors' };
    if (ctrl) opts.signal = ctrl.signal;

    var req = fetch(API + path, opts).then(function (res) {
      // Abacus 는 아직 한 번도 센 적 없는 키를 404 {"error":"Key not found"} 로 돌려준다 → 0명
      if (res.status === 404) {
        if (missingIsZero) return 0;
        throw new Error('http 404');
      }
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (data) {
      if (typeof data === 'number') return data;
      var v = data && data.value;
      if (typeof v !== 'number' || !isFinite(v)) throw new Error('bad payload');
      return v;
    });

    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('timeout'));
      }, TIMEOUT);
    });

    return Promise.race([req, timeout]).then(function (v) {
      clearTimeout(timer);
      return v;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  // 오늘 처음이면 +1(hit), 이미 셌으면 읽기만(get). 자동화 브라우저는 언제나 읽기만 한다.
  function step(key, flagKey, today) {
    var counted = isAutomated || read(flagKey) === today;
    // 같은 순간에 열린 다른 탭이 또 세지 않도록 미리 표시해 두고, 실패하면 되돌린다
    // (자동화 브라우저는 방문 기록 자체를 남기지 않는다)
    if (!isAutomated && !counted) write(flagKey, today);

    var path = '/' + (counted ? 'get' : 'hit') + '/' + NS + '/' + key;
    return request(path, counted).catch(function (err) {
      if (!isAutomated && !counted) write(flagKey, '');
      // 서버가 응답은 했지만 거절한 경우(429·5xx)만 숫자를 한 번 더 읽어 본다
      if (String((err && err.message) || '').indexOf('http ') === 0) {
        return request('/get/' + NS + '/' + key, true);
      }
      return null;   // 연결 자체가 안 되면 조용히 '—' 로 둔다
    });
  }

  function paint(day, total) {
    if (elToday) elToday.textContent = (day === null || day === undefined) ? '—' : fmtNum(day);
    if (elTotal) elTotal.textContent = (total === null || total === undefined) ? '—' : fmtNum(total);
    if (pill && day !== null && total !== null) pill.classList.add('is-live');
  }

  function start() {
    elToday = document.getElementById('visitToday');
    elTotal = document.getElementById('visitTotal');
    pill = document.getElementById('visitorStats');
    if (!elToday || !elTotal) return;

    var today = kstToday();

    var dayP = step('day-' + today, F_DAY, today).then(null, function () { return null; });
    var totalP = step(K_TOTAL, F_TOTAL, today).then(null, function () { return null; });

    Promise.all([dayP, totalP]).then(function (vals) {
      paint(vals[0], vals[1]);
    }, function () {
      paint(null, null);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();

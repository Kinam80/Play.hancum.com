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

  /* ------------------------------------------------------------ 카드 만들기 */
  function tagsHtml(categories) {
    if (!categories || !categories.length) return '';
    return '<div class="tags">' + categories.map(function (c) {
      return '<span>' + esc(c) + '</span>';
    }).join('') + '</div>';
  }

  function featuredCard(game) {
    var p = readProgress(game);
    var badge = (game.preview && game.preview.kind === 'runebreak') ? runeBadge()
      : (game.preview && game.preview.kind === 'merge-kingdom') ? mergeBadge()
      : (game.preview && game.preview.kind === 'water-sort') ? waterBadge()
      : statusBadge(p);
    var a = document.createElement('a');
    a.className = 'game-card featured';
    a.href = game.href;
    a.setAttribute('data-id', game.id);

    var saved = '';
    if (p.stitches > 0) {
      saved =
        '<div class="saved">' +
          '<span class="saved-bar" aria-hidden="true"><i style="width:' + Math.max(5, p.pct) + '%"></i></span>' +
          '<span class="saved-label">전체 ' + Math.max(1, p.pct) + '% 진행 · 이어서 할 수 있어요</span>' +
        '</div>';
    }

    a.innerHTML =
      '<div class="thumb">' +
        '<canvas role="img" aria-label="' + esc(game.title) + ' 도안 미리보기"></canvas>' +
        (badge ? '<span class="badge live"><i class="pulse"></i>' + esc(badge) + '</span>' : '') +
        '<span class="thumb-tag">' + esc(game.meta[0] || '') + '</span>' +
      '</div>' +
      '<div class="body">' +
        tagsHtml(game.categories) +
        '<h3 class="card-title"><span class="emoji" aria-hidden="true">' + esc(game.emoji) + '</span>' + esc(game.title) + '</h3>' +
        '<p class="card-sub">' + esc(game.subtitle) + '</p>' +
        '<p class="card-desc">' + esc(game.desc) + '</p>' +
        '<ul class="meta">' + game.meta.map(function (m) { return '<li>' + esc(m) + '</li>'; }).join('') + '</ul>' +
        saved +
        '<span class="play-btn">' + esc(game.cta) +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h13"/><path d="m12 5 7 7-7 7"/></svg>' +
        '</span>' +
      '</div>';

    return { el: a, game: game, canvas: a.querySelector('canvas'), kind: 'stitch' };
  }

  function soonCard(game) {
    var d = document.createElement('div');
    d.className = 'game-card soon';
    d.setAttribute('data-id', game.id);
    d.innerHTML =
      '<div class="thumb">' +
        '<canvas role="img" aria-label="준비 중인 게임 자리"></canvas>' +
        '<span class="badge soon">준비 중</span>' +
      '</div>' +
      '<div class="body">' +
        tagsHtml(game.categories) +
        '<h3 class="card-title">' + esc(game.title) + '</h3>' +
        '<p class="card-desc">' + esc(game.desc) + '</p>' +
        '<p class="soon-line"><span class="soon-dot" aria-hidden="true"></span>COMING SOON</p>' +
      '</div>';
    return { el: d, game: game, canvas: d.querySelector('canvas'), kind: 'soon' };
  }

  /* ------------------------------------------------------------ 필터 */
  function buildFilters() {
    var cats = ['전체'];
    GAMES.forEach(function (g) {
      if (g.status !== 'live') return;
      g.categories.forEach(function (c) {
        if (cats.indexOf(c) < 0) cats.push(c);
      });
    });

    filtersBox.innerHTML = '';
    cats.forEach(function (c) {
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

    live.forEach(function (g) {
      var p = readProgress(g);
      total.done += p.done;
      total.active += p.active;
      total.stitches += p.stitches;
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
    var rq = readRuneQuick();
    if (rq && rq.cleared) {
      html += '<span class="chip accent">🪨 룬브레이크 ' + rq.cleared + '스테이지 클리어</span>';
    }
    chipsBox.innerHTML = html;
  }

  /* ------------------------------------------------------------ 전체 그리기 */
  function paintCard(item, animate) {
    if (!item.canvas) return;
    if (item.kind === 'stitch') {
      if (item.game.preview && item.game.preview.kind === 'runebreak') paintRunebreakThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'merge-kingdom') paintMergeThumb(item.canvas, animate);
      else if (item.game.preview && item.game.preview.kind === 'water-sort') paintWaterThumb(item.canvas, animate);
      else paintStitchThumb(item.canvas, item.game.preview, animate);
    } else {
      paintSoonThumb(item.canvas);
    }
  }

  function render(animate) {
    if (!grid) return;

    grid.innerHTML = '';
    cardEls = [];

    GAMES.forEach(function (g) {
      var item = g.status === 'live' ? featuredCard(g) : soonCard(g);
      grid.appendChild(item.el);
      cardEls.push(item);
      paintCard(item, firstRender && item.kind === 'stitch');
    });

    var liveCount = GAMES.filter(function (g) { return g.status === 'live'; }).length;
    if (countEl) countEl.textContent = liveCount + '개 플레이 가능';

    renderChips();
    applyFilter(activeCat, true);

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
    render(true);

    var resizeTimer = null;
    window.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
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
      if (e.persisted) render(false);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) render(false);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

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

  /* ------------------------------------------------------------ 캔버스: 준비 중 */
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
    var badge = (game.preview && game.preview.kind === 'runebreak') ? runeBadge() : statusBadge(p);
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

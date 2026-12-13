/* =====================================================================
   COLOR WATER SORT — 그림 (Canvas)
   ---------------------------------------------------------------------
   유리병, 물감 층, 물결 표면, 방울, 코르크 마개를 벡터로 그린다.
   병 모양은 layout() 이 만든 기하(g)를 그대로 쓴다.
   ===================================================================== */
(function (global) {
  'use strict';

  /* 13가지 물감 — 서로 확실히 구분되는 색 */
  var COLORS = [
    '#e8564f', /* 0 산호 */
    '#f2903c', /* 1 주황 */
    '#f0c645', /* 2 노랑 */
    '#a8cf52', /* 3 연두 */
    '#47ab63', /* 4 초록 */
    '#2ab3a3', /* 5 청록 */
    '#49c3e8', /* 6 하늘 */
    '#4a7bdc', /* 7 파랑 */
    '#6a63d6', /* 8 남색 */
    '#a06ad6', /* 9 보라 */
    '#ef7aa8', /* 10 분홍 */
    '#9c6b4a', /* 11 갈색 */
    '#7f8a99'  /* 12 회색 */
  ];

  function hexToRgb(h) {
    h = h.replace('#', '');
    if (h.length === 3) h = h.split('').map(function (c) { return c + c; }).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }

  function mix(a, b, t) {
    var A = hexToRgb(a), B = hexToRgb(b);
    var r = Math.round(A[0] + (B[0] - A[0]) * t);
    var g = Math.round(A[1] + (B[1] - A[1]) * t);
    var bl = Math.round(A[2] + (B[2] - A[2]) * t);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
  }

  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function light(i, t) { return mix(COLORS[i % COLORS.length], '#ffffff', t); }
  function dark(i, t) { return mix(COLORS[i % COLORS.length], '#20242e', t); }

  function traceRoundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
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

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    traceRoundRect(ctx, x, y, w, h, r);
  }

  /* ---------------------------------------------------------------- 병 모양 */
  function traceSilhouette(ctx, g) {
    var x = g.x, w = g.w, y = g.y, h = g.h;
    var nx = x + (w - g.neckW) / 2;
    var by = y + g.neckH;
    var r = g.r;
    var top = y + g.lipH;
    var shoulder = Math.min(g.neckH * 0.9, 13);
    ctx.moveTo(nx, top);
    ctx.lineTo(nx, by - shoulder);
    ctx.bezierCurveTo(nx, by - 1, x, by, x, by + r);
    ctx.lineTo(x, y + h - r);
    ctx.quadraticCurveTo(x, y + h, x + r, y + h);
    ctx.lineTo(x + w - r, y + h);
    ctx.quadraticCurveTo(x + w, y + h, x + w, y + h - r);
    ctx.lineTo(x + w, by + r);
    ctx.bezierCurveTo(x + w, by, nx + g.neckW, by - 1, nx + g.neckW, by - shoulder);
    ctx.lineTo(nx + g.neckW, top);
  }

  function silhouette(ctx, g) {
    ctx.beginPath();
    traceSilhouette(ctx, g);
    ctx.closePath();
  }

  /* 입구 테(목보다 조금 넓은 띠)의 외곽선 */
  function lipGeom(g) {
    var lipW = g.neckW + 8;
    return { x: g.x + (g.w - lipW) / 2, y: g.y, w: lipW, h: g.lipH + 3, r: 3.2 };
  }

  /* 병 전체(유리 몸통 + 입구 테)의 겉테두리 한 경로 — 목과 입구 테가 겹치는 곳에
     가로줄이 생기지 않도록 두 모양을 합친 하나의 윤곽으로 긋는다 */
  function contourPath(ctx, g) {
    var x = g.x, w = g.w, y = g.y, h = g.h;
    var nx = x + (w - g.neckW) / 2;
    var by = y + g.neckH;
    var r = g.r;
    var shoulder = Math.min(g.neckH * 0.9, 13);
    var lp = lipGeom(g);
    var lb = lp.y + lp.h;              // 입구 테 아래 끝
    var rr = Math.max(0, Math.min(lp.r, lp.h / 2));
    ctx.beginPath();
    // 입구 테 위기 (왼쪽 위 → 오른쪽 위)
    ctx.moveTo(lp.x + rr, lp.y);
    ctx.lineTo(lp.x + lp.w - rr, lp.y);
    ctx.quadraticCurveTo(lp.x + lp.w, lp.y, lp.x + lp.w, lp.y + rr);
    ctx.lineTo(lp.x + lp.w, lb - rr);
    ctx.quadraticCurveTo(lp.x + lp.w, lb, lp.x + lp.w - rr, lb);
    // 입구 테 아래 → 목 오른쪽
    ctx.lineTo(nx + g.neckW, lb);
    ctx.lineTo(nx + g.neckW, by - shoulder);
    ctx.bezierCurveTo(nx + g.neckW, by - 1, x + w, by, x + w, by + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, by + r);
    ctx.bezierCurveTo(x, by, nx, by - 1, nx, by - shoulder);
    ctx.lineTo(nx, lb);
    // 목 왼쪽 → 입구 테 아래 끝 → 왼쪽 위
    ctx.lineTo(lp.x + rr, lb);
    ctx.quadraticCurveTo(lp.x, lb, lp.x, lb - rr);
    ctx.lineTo(lp.x, lp.y + rr);
    ctx.quadraticCurveTo(lp.x, lp.y, lp.x + rr, lp.y);
    ctx.closePath();
  }

  function glassFill(ctx, g) {
    var grad = ctx.createLinearGradient(g.x, 0, g.x + g.w, 0);
    grad.addColorStop(0, 'rgba(255,255,255,.24)');
    grad.addColorStop(.18, 'rgba(255,255,255,.07)');
    grad.addColorStop(.52, 'rgba(219,237,247,.03)');
    grad.addColorStop(.82, 'rgba(255,255,255,.1)');
    grad.addColorStop(1, 'rgba(186,212,229,.2)');
    return grad;
  }

  function innerRect(g) {
    var t = Math.max(2.2, g.w * 0.052);
    return {
      x: g.x + t,
      y: g.y + g.neckH + 1.2,
      w: g.w - t * 2,
      h: g.h - g.neckH - t - 2.4,
      r: Math.max(2, g.r - t)
    };
  }

  function drawLiquid(ctx, g, units, opt) {
    var inn = innerRect(g);
    var unitH = inn.h / 4;
    var level = opt.level == null ? units.length : opt.level;
    if (level <= 0.001) return;
    var topY = inn.y + inn.h - level * unitH;
    var surfaceColor = opt.extra && opt.extra.amount > 0.001 ? opt.extra.color
      : (units.length ? units[units.length - 1] : (opt.extra ? opt.extra.color : 0));

    ctx.save();
    roundRect(ctx, inn.x, inn.y, inn.w, inn.h, inn.r);
    ctx.clip();

    // 바닥부터 한 칸씩
    for (var i = 0; i < units.length; i++) {
      var y0 = inn.y + inn.h - (i + 1) * unitH;
      var col = COLORS[units[i] % COLORS.length];
      ctx.fillStyle = col;
      ctx.fillRect(inn.x - 1, y0 - 0.6, inn.w + 2, unitH + 1.2);
      // 색 안쪽 음영 (아래를 살짝 어둡게)
      var sh = ctx.createLinearGradient(0, y0, 0, y0 + unitH);
      sh.addColorStop(0, 'rgba(255,255,255,.11)');
      sh.addColorStop(.55, 'rgba(255,255,255,0)');
      sh.addColorStop(1, 'rgba(20,24,34,.08)');
      ctx.fillStyle = sh;
      ctx.fillRect(inn.x - 1, y0 - 0.6, inn.w + 2, unitH + 1.2);
      if (i > 0) {
        ctx.fillStyle = 'rgba(30,36,50,.07)';
        ctx.fillRect(inn.x - 1, y0 - 0.5, inn.w + 2, 1);
      }
    }
    // 붓고 있는 중간 색 — 바닥부터 덧칠하지 않고, 기존 물감 꼭대기 위에 부은 만큼만 얹는다
    if (opt.extra && opt.extra.amount > 0.001) {
      var baseTop = inn.y + inn.h - Math.min(4, units.length) * unitH;
      var ey = inn.y + inn.h - Math.min(4, units.length + opt.extra.amount) * unitH;
      if (baseTop - ey > 0.4) {
        ctx.fillStyle = COLORS[opt.extra.color % COLORS.length];
        ctx.fillRect(inn.x - 1, ey, inn.w + 2, baseTop - ey + 0.6);
        var eg = ctx.createLinearGradient(0, ey, 0, Math.min(baseTop, ey + unitH));
        eg.addColorStop(0, 'rgba(255,255,255,.2)');
        eg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = eg;
        ctx.fillRect(inn.x - 1, ey, inn.w + 2, Math.min(unitH, baseTop - ey));
      }
    }

    // 표면 물결
    var t = opt.t || 0;
    var amp = opt.wave == null ? 1.1 : opt.wave;
    var phase = (opt.seed || 0) * 1.7;
    ctx.beginPath();
    ctx.moveTo(inn.x, topY);
    var steps = 14;
    for (var s = 0; s <= steps; s++) {
      var px = inn.x + (inn.w * s) / steps;
      var py = topY + Math.sin(phase + t * 2.1 + s * 0.7) * amp;
      ctx.lineTo(px, py);
    }
    ctx.lineTo(inn.x + inn.w, inn.y + inn.h);
    ctx.lineTo(inn.x, inn.y + inn.h);
    ctx.closePath();
    ctx.fillStyle = rgba('#ffffff', 0.001);
    // 표면을 살짝 밝게
    var surf = COLORS[surfaceColor % COLORS.length];
    ctx.fillStyle = rgba('#ffffff', 0.001);
    ctx.save();
    ctx.clip();
    var lg = ctx.createLinearGradient(0, topY, 0, topY + Math.max(7, unitH * .5));
    lg.addColorStop(0, rgba(light(surfaceColor, .42), .95));
    lg.addColorStop(1, rgba(light(surfaceColor, .1), 0));
    ctx.fillStyle = lg;
    ctx.fillRect(inn.x, topY - 2, inn.w, unitH);
    ctx.restore();

    // 표면 라인
    ctx.beginPath();
    for (var s2 = 0; s2 <= steps; s2++) {
      var px2 = inn.x + (inn.w * s2) / steps;
      var py2 = topY + Math.sin(phase + t * 2.1 + s2 * 0.7) * amp;
      if (s2 === 0) ctx.moveTo(px2, py2); else ctx.lineTo(px2, py2);
    }
    ctx.strokeStyle = rgba('#ffffff', .5);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    // 물속 방울
    var count = 3;
    for (var b = 0; b < count; b++) {
      var seed = (opt.seed || 0) * 13 + b * 71;
      var speed = 0.10 + ((seed % 7) / 42);
      var prog = ((t * speed + (seed % 100) / 100) % 1);
      var bx = inn.x + inn.w * (0.2 + 0.6 * (((seed * 37) % 100) / 100)) +
         Math.sin(t * 1.4 + b) * 1.2;
      var by = inn.y + inn.h - prog * (inn.h - 8) - 4;
      if (by > topY + 3) {
        ctx.beginPath();
        ctx.arc(bx, by, 1.1 + (b % 2) * 0.7, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,.34)';
        ctx.fill();
      }
    }

    // 유리 두께 안쪽 그늘
    var vg = ctx.createLinearGradient(inn.x, 0, inn.x + inn.w, 0);
    vg.addColorStop(0, 'rgba(255,255,255,.12)');
    vg.addColorStop(.14, 'rgba(255,255,255,0)');
    vg.addColorStop(.86, 'rgba(20,30,45,.05)');
    vg.addColorStop(1, 'rgba(20,30,45,.2)');
    ctx.fillStyle = vg;
    ctx.fillRect(inn.x, inn.y, inn.w, inn.h);

    ctx.restore();
  }

  function drawCork(ctx, g, color, p) {
    var cx = g.x + g.w / 2;
    var lipY = g.y + 1;
    var cw = g.w * 0.54;
    var ch = Math.max(9, g.h * 0.05);
    ctx.save();
    ctx.globalAlpha = Math.min(1, p * 1.6);
    var dy = (1 - p) * -8;
    // 코르크
    roundRect(ctx, cx - cw / 2, lipY + dy, cw, ch, 2.6);
    var cg = ctx.createLinearGradient(cx, lipY + dy, cx, lipY + ch + dy);
    cg.addColorStop(0, '#e6c79a');
    cg.addColorStop(.5, '#d3ac79');
    cg.addColorStop(1, '#b98e5e');
    ctx.fillStyle = cg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(120,88,52,.5)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - cw * .3, lipY + ch * .45 + dy);
    ctx.lineTo(cx + cw * .3, lipY + ch * .45 + dy);
    ctx.strokeStyle = 'rgba(120,88,52,.28)';
    ctx.stroke();
    // 밀랍 봉인
    var r = Math.max(4.4, g.w * 0.13);
    var sx = cx, sy = lipY + ch * 0.15 + dy;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fillStyle = COLORS[color % COLORS.length];
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.lineWidth = 1;
    ctx.stroke();
    // 봉인 별
    ctx.beginPath();
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI / 2 + i * Math.PI / 5;
      var rad = i % 2 === 0 ? r * 0.5 : r * 0.22;
      var px = sx + Math.cos(ang) * rad, py = sy + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fill();
    ctx.restore();
  }

  function drawBottle(ctx, g, units, opt) {
    opt = opt || {};
    var t = opt.t || 0;
    var sel = !!opt.selected;
    var cork = opt.cork == null ? 0 : opt.cork;
    var lift = opt.lift || 0;
    var scale = opt.scale == null ? 1 : opt.scale;
    var rot = opt.rot || 0;

    ctx.save();
    if (opt.alpha != null) ctx.globalAlpha = opt.alpha;
    if (rot || scale !== 1 || lift) {
      var cx = g.x + g.w / 2, cy = g.y + g.h / 2;
      ctx.translate(cx, cy - lift);
      ctx.rotate(rot);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);
    }

    // 선택 halo — 선택이 풀려도 부드럽게 사라지도록 진행값(glow)을 곱한다
    var glow = opt.selGlow == null ? (sel ? 1 : 0) : opt.selGlow;
    if (sel && glow <= 0.002) glow = 0.002;
    if (glow > 0.002) {
      var pulse = 0.55 + Math.sin(t * 3.4) * 0.12;
      var gr = ctx.createRadialGradient(g.x + g.w / 2, g.y + g.h * .55, g.w * .2,
        g.x + g.w / 2, g.y + g.h * .55, g.w * 1.15);
      gr.addColorStop(0, 'rgba(255,198,92,' + (0.26 * pulse * glow) + ')');
      gr.addColorStop(.6, 'rgba(255,208,120,' + (0.11 * pulse * glow) + ')');
      gr.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.ellipse(g.x + g.w / 2, g.y + g.h * .55, g.w * 1.2, g.h * .62, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 유리 몸통
    silhouette(ctx, g);
    ctx.fillStyle = glassFill(ctx, g);
    ctx.fill();
    ctx.strokeStyle = 'rgba(88,114,140,.34)';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // 물감
    drawLiquid(ctx, g, units, opt);

    // 빈 병: 안쪽 그늘과 바닥 두께
    var lv = opt.level == null ? units.length : opt.level;
    if (lv < 0.03) {
      var innE = innerRect(g);
      ctx.save();
      roundRect(ctx, innE.x, innE.y, innE.w, innE.h, innE.r);
      ctx.clip();
      var eg2 = ctx.createLinearGradient(0, innE.y, 0, innE.y + innE.h);
      eg2.addColorStop(0, 'rgba(150,175,196,.10)');
      eg2.addColorStop(.35, 'rgba(196,214,228,.03)');
      eg2.addColorStop(.86, 'rgba(160,186,206,.10)');
      eg2.addColorStop(1, 'rgba(110,140,166,.22)');
      ctx.fillStyle = eg2;
      ctx.fillRect(innE.x, innE.y, innE.w, innE.h);
      ctx.restore();
    }

    // 유리 하이라이트 (물감 위에)
    var inn = innerRect(g);
    ctx.save();
    silhouette(ctx, g);
    ctx.clip();
    var hg = ctx.createLinearGradient(g.x + g.w * .12, 0, g.x + g.w * .26, 0);
    hg.addColorStop(0, 'rgba(255,255,255,0)');
    hg.addColorStop(.45, 'rgba(255,255,255,.34)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = hg;
    ctx.fillRect(g.x + g.w * .1, g.y + g.neckH + 4, g.w * .18, g.h - g.neckH - 14);

    var rg = ctx.createLinearGradient(g.x + g.w * .8, 0, g.x + g.w, 0);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(1, 'rgba(255,255,255,.28)');
    ctx.fillStyle = rg;
    ctx.fillRect(g.x + g.w * .78, g.y + g.neckH + 5, g.w * .2, g.h - g.neckH - 16);

    // 유리 두께 (좌우)
    var egL = ctx.createLinearGradient(g.x, 0, g.x + g.w * .11, 0);
    egL.addColorStop(0, 'rgba(126,156,178,.22)');
    egL.addColorStop(1, 'rgba(126,156,178,0)');
    ctx.fillStyle = egL;
    ctx.fillRect(g.x, g.y + g.neckH, g.w * .11, g.h - g.neckH);
    var egR = ctx.createLinearGradient(g.x + g.w, 0, g.x + g.w * .9, 0);
    egR.addColorStop(0, 'rgba(110,140,164,.26)');
    egR.addColorStop(1, 'rgba(110,140,164,0)');
    ctx.fillStyle = egR;
    ctx.fillRect(g.x + g.w * .89, g.y + g.neckH, g.w * .11, g.h - g.neckH);

    // 목 안쪽 그늘
    var ng = ctx.createLinearGradient(0, g.y, 0, g.y + g.neckH);
    ng.addColorStop(0, 'rgba(120,140,160,.16)');
    ng.addColorStop(1, 'rgba(120,140,160,0)');
    ctx.fillStyle = ng;
    ctx.fillRect(g.x, g.y, g.w, g.neckH);
    ctx.restore();

    // 유리 바닥 두께
    silhouette(ctx, g);
    ctx.save();
    ctx.clip();
    var bgd = ctx.createLinearGradient(0, g.y + g.h - 7, 0, g.y + g.h);
    bgd.addColorStop(0, 'rgba(255,255,255,0)');
    bgd.addColorStop(.65, 'rgba(255,255,255,.18)');
    bgd.addColorStop(1, 'rgba(255,255,255,.36)');
    ctx.fillStyle = bgd;
    ctx.fillRect(g.x, g.y + g.h - 7, g.w, 7);
    ctx.restore();

    // 입구 테두리 (목보다 조금 넓은 테)
    var lipW = g.neckW + 8;
    var lipX = g.x + (g.w - lipW) / 2;
    roundRect(ctx, lipX, g.y, lipW, g.lipH + 3, 3.2);
    var lg = ctx.createLinearGradient(lipX, 0, lipX + lipW, 0);
    lg.addColorStop(0, 'rgba(255,255,255,.95)');
    lg.addColorStop(.5, 'rgba(236,245,250,.82)');
    lg.addColorStop(1, 'rgba(206,224,234,.9)');
    ctx.fillStyle = lg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(96,122,146,.38)';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    // 입구 구멍
    ctx.beginPath();
    ctx.ellipse(g.x + g.w / 2, g.y + g.lipH * .5, g.neckW * .4, Math.max(1.4, g.lipH * .3), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(104,126,146,.26)';
    ctx.fill();

    // 완성: 코르크 봉인 + 반짝임
    if (cork > 0) {
      drawCork(ctx, g, units.length ? units[0] : 0, cork);
      if (cork < 1) {
        var sweep = cork;
        ctx.save();
        silhouette(ctx, g);
        ctx.clip();
        ctx.globalAlpha = (1 - sweep) * 0.75;
        var bx = g.x - g.w + sweep * g.w * 2.2;
        var bg = ctx.createLinearGradient(bx, g.y, bx + g.w * .5, g.y + g.h);
        bg.addColorStop(0, 'rgba(255,255,255,0)');
        bg.addColorStop(.5, 'rgba(255,255,255,.85)');
        bg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = bg;
        ctx.fillRect(bx, g.y, g.w * .5, g.h);
        ctx.restore();
      }
    }

    // 선택 표시 — 병 겉테두리를 따라 또렷한 금빛 테 + 바깥 번짐
    if (glow > 0.002) drawSelectedOutline(ctx, g, glow, t);

    // 거절 흔들림
    if (opt.shake) {
      ctx.save();
      silhouette(ctx, g);
      ctx.strokeStyle = 'rgba(232,86,79,' + (0.55 * opt.shake) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  /* 선택한 병의 겉테두리 — 또렷한 금빛 테(2.8px) + 안쪽 크림빛 실선 + 바깥 번짐 */
  function drawSelectedOutline(ctx, g, p, t) {
    var pulse = 0.9 + Math.sin((t || 0) * 3.4) * 0.1;
    var a = Math.max(0, Math.min(1, p)) * pulse;
    if (a <= 0.002) return;
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // 바깥 번짐 — 넓고 옅게 겹쳐 빛이 번지는 느낌
    var glow = [[13, 0.055], [9, 0.095], [6, 0.16], [4.2, 0.26]];
    for (var i = 0; i < glow.length; i++) {
      contourPath(ctx, g);
      ctx.lineWidth = glow[i][0];
      ctx.strokeStyle = 'rgba(255,196,72,' + (glow[i][1] * a) + ')';
      ctx.stroke();
    }
    // 또렷한 금빛 테
    contourPath(ctx, g);
    ctx.lineWidth = 2.8;
    ctx.strokeStyle = 'rgba(255,186,44,' + (0.96 * a) + ')';
    ctx.stroke();
    // 테 안쪽의 밝은 크림빛 실선 — 어두운 물감 위에서도 테가 살아 있다
    contourPath(ctx, g);
    ctx.lineWidth = 1.15;
    ctx.strokeStyle = 'rgba(255,250,232,' + (0.92 * a) + ')';
    ctx.stroke();
    ctx.restore();
  }

  /* 떠오른 병 아래 바닥 그림자 — 병이 높이 뜰수록 넓고 옅게 번진다 */
  function drawLiftShadow(ctx, g, lift) {
    var k = Math.max(0, Math.min(1, (lift || 0) / 16));
    if (k <= 0.001) return;
    var w = g.w * (0.86 + 0.34 * k);
    var h = Math.max(3.4, g.w * (0.14 + 0.085 * k));
    var cy = g.y + g.h + 4.5;
    ctx.save();
    ctx.translate(g.x + g.w / 2, cy);
    ctx.scale(1, h / (w / 2));
    var gr = ctx.createRadialGradient(0, 0, 0.5, 0, 0, w / 2);
    gr.addColorStop(0, 'rgba(48,58,78,' + (0.21 - 0.055 * k) + ')');
    gr.addColorStop(.55, 'rgba(48,58,78,' + (0.10 - 0.03 * k) + ')');
    gr.addColorStop(1, 'rgba(48,58,78,0)');
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.restore();
  }

  function drawShadow(ctx, g, lift, scale) {
    var k = scale == null ? 1 : scale;
    lift = lift || 0;
    var w = g.w * 0.88 * k * (1 - Math.min(.35, lift / 120));
    var h = Math.max(3, g.w * 0.17 * k * (1 - Math.min(.5, lift / 90)));
    var cy = g.y + g.h + 3.5;
    ctx.save();
    ctx.translate(g.x + g.w / 2, cy);
    ctx.scale(1, h / (w / 2));
    var gr = ctx.createRadialGradient(0, 0, 0.5, 0, 0, w / 2);
    gr.addColorStop(0, 'rgba(56,66,84,' + (0.17 - Math.min(.09, lift / 900)) + ')');
    gr.addColorStop(1, 'rgba(56,66,84,0)');
    ctx.beginPath();
    ctx.arc(0, 0, w / 2, 0, Math.PI * 2);
    ctx.fillStyle = gr;
    ctx.fill();
    ctx.restore();
  }

  /* 병 입구 좌표 (붓기 애니메이션용) */
  function mouth(g) {
    return { x: g.x + g.w / 2, y: g.y + g.lipH * 0.5 };
  }

  function drawStream(ctx, from, to, color, t, width) {
    var c = COLORS[color % COLORS.length];
    var mx = (from.x + to.x) / 2 + Math.sin((t || 0) * 6) * 1.2;
    var my = Math.min(from.y, to.y) - 3;
    var w = width || 4;
    ctx.save();
    ctx.lineCap = 'round';
    // 물기 있는 바깥 번짐
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.quadraticCurveTo(mx, my, to.x, to.y);
    ctx.strokeStyle = rgba(c, .22);
    ctx.lineWidth = w + 3.2;
    ctx.stroke();
    // 본줄기
    ctx.strokeStyle = rgba(c, .94);
    ctx.lineWidth = w;
    ctx.stroke();
    // 흐르는 하이라이트
    ctx.setLineDash([9, 14]);
    ctx.lineDashOffset = -((t || 0) * 46) % 23;
    ctx.strokeStyle = 'rgba(255,255,255,.38)';
    ctx.lineWidth = Math.max(1, w * 0.3);
    ctx.stroke();
    ctx.setLineDash([]);
    // 물방울
    for (var i = 1; i <= 3; i++) {
      var k = (i / 4 + ((t || 0) * 0.55) % 0.25) % 1;
      var bx = (1 - k) * (1 - k) * from.x + 2 * (1 - k) * k * mx + k * k * to.x;
      var by = (1 - k) * (1 - k) * from.y + 2 * (1 - k) * k * my + k * k * to.y;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(0.8, w * 0.16), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fill();
    }
    ctx.restore();
  }

  global.WSArt = {
    COLORS: COLORS,
    mix: mix,
    rgba: rgba,
    light: light,
    dark: dark,
    roundRect: roundRect,
    silhouette: silhouette,
    innerRect: innerRect,
    drawBottle: drawBottle,
    drawShadow: drawShadow,
    drawLiftShadow: drawLiftShadow,
    drawSelectedOutline: drawSelectedOutline,
    drawStream: drawStream,
    mouth: mouth
  };
})(window);

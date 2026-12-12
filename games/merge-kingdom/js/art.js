/* =====================================================================
   MERGE KINGDOM — 그림 (Canvas 2D)
   ---------------------------------------------------------------
   아이템 36종(6계보 × 6단계)과 생산기·건물·지도 풍경을 모두 벡터로
   그린다. 외부 이미지 파일이 없어 로딩이 없고 어떤 화면 밀도에서도
   또렷하다.
   ===================================================================== */
(function (global) {
  'use strict';

  var D = global.MK.Data;

  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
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

  function poly(ctx, pts, close) {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
    if (close !== false) ctx.closePath();
  }

  function circ(ctx, x, y, r) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
  }

  function ell(ctx, x, y, rx, ry, rot) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
  }

  function vgrad(ctx, y0, y1, stops) {
    var g = ctx.createLinearGradient(0, y0, 0, y1);
    for (var i = 0; i < stops.length; i++) g.addColorStop(stops[i][0], stops[i][1]);
    return g;
  }

  function fill(ctx, style) { ctx.fillStyle = style; ctx.fill(); }
  function stroke(ctx, style, w) {
    ctx.strokeStyle = style;
    ctx.lineWidth = w == null ? 0.03 : w;
    ctx.stroke();
  }

  function lighten(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * amt);
    g = Math.round(g + (255 - g) * amt);
    b = Math.round(b + (255 - b) * amt);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  function darken(hex, amt) {
    var n = parseInt(hex.slice(1), 16);
    var r = Math.round(((n >> 16) & 255) * (1 - amt));
    var g = Math.round(((n >> 8) & 255) * (1 - amt));
    var b = Math.round((n & 255) * (1 - amt));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }

  /* 반짝임 — 네 갈래 별 */
  function sparkle(ctx, x, y, r, color, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha == null ? 0.9 : alpha;
    ctx.fillStyle = color || '#fff8d8';
    ctx.beginPath();
    ctx.moveTo(x, y - r);
    ctx.quadraticCurveTo(x + r * 0.16, y - r * 0.16, x + r, y);
    ctx.quadraticCurveTo(x + r * 0.16, y + r * 0.16, x, y + r);
    ctx.quadraticCurveTo(x - r * 0.16, y + r * 0.16, x - r, y);
    ctx.quadraticCurveTo(x - r * 0.16, y - r * 0.16, x, y - r);
    ctx.fill();
    ctx.restore();
  }

  /* ==================================================================
     아이템 글리프 — 좌표계는 중심 0, 크기 약 2×2 (반지름 1)
     ================================================================== */

  var GLYPH = {};

  /* ---------------------------------------------------------- 목재 */
  GLYPH.wood_01 = function (ctx, c) {           // 통나무
    ctx.save();
    ctx.translate(-0.06, 0.04);
    ctx.rotate(-0.10);
    rr(ctx, -0.62, -0.24, 1.16, 0.48, 0.20);
    fill(ctx, vgrad(ctx, -0.24, 0.24, [[0, '#d9a86c'], [0.55, '#b07b46'], [1, '#8a5a2e']]));
    // 나무껍질 결
    ctx.save();
    ctx.globalAlpha = 0.30;
    ctx.strokeStyle = '#5f3a1b';
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.moveTo(-0.40, -0.10); ctx.quadraticCurveTo(-0.1, -0.04, 0.28, -0.12);
    ctx.moveTo(-0.36, 0.10); ctx.quadraticCurveTo(0.0, 0.16, 0.30, 0.07);
    ctx.stroke();
    ctx.restore();
    // 잘린 단면
    ell(ctx, 0.55, 0.0, 0.16, 0.24);
    fill(ctx, vgrad(ctx, -0.24, 0.24, [[0, '#f0d3a8'], [1, '#d3a976']]));
    ctx.strokeStyle = '#a97640'; ctx.lineWidth = 0.02; ctx.stroke();
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = '#b9884d'; ctx.lineWidth = 0.022;
    for (var i = 1; i <= 2; i++) {
      ell(ctx, 0.55, 0.0, 0.16 * i / 3, 0.24 * i / 3);
      ctx.stroke();
    }
    ctx.restore();
    ell(ctx, -0.58, 0.0, 0.13, 0.22);
    fill(ctx, '#7d4f27');
    ctx.restore();
  };

  GLYPH.wood_02 = function (ctx, c) {           // 장작
    function log(x, y, rot, len) {
      ctx.save();
      ctx.translate(x, y); ctx.rotate(rot);
      rr(ctx, -len / 2, -0.11, len, 0.22, 0.10);
      fill(ctx, vgrad(ctx, -0.11, 0.11, [[0, '#cf9a60'], [1, '#8c5c2e']]));
      ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = '#5b3a1c'; ctx.lineWidth = 0.02;
      ctx.beginPath(); ctx.moveTo(-len / 2 + 0.08, -0.03); ctx.lineTo(len / 2 - 0.1, -0.05); ctx.stroke();
      ctx.restore();
      ell(ctx, len / 2 - 0.02, 0, 0.07, 0.11);
      fill(ctx, '#f0d3a8');
      ctx.restore();
    }
    log(-0.06, 0.34, 0.06, 0.86);
    log(-0.10, 0.06, -0.10, 0.94);
    log(0.02, -0.22, 0.14, 0.80);
    ctx.save(); ctx.globalAlpha = 0.45; ctx.strokeStyle = '#6d8a3f'; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.moveTo(-0.34, -0.36); ctx.quadraticCurveTo(-0.1, -0.5, 0.10, -0.40); ctx.stroke();
    ctx.restore();
  };

  GLYPH.wood_03 = function (ctx, c) {           // 목재 묶음
    var xs = [-0.45, -0.15, 0.15, 0.45];
    for (var i = 0; i < xs.length; i++) {
      var h = i === 1 || i === 2 ? 1.0 : 0.88;
      rr(ctx, xs[i] - 0.12, -h * 0.5, 0.24, h, 0.06);
      fill(ctx, vgrad(ctx, -h * 0.5, h * 0.5, [[0, i % 2 ? '#e6ba85' : '#d8a56c'], [1, i % 2 ? '#ab7742' : '#9a6834']]));
      ctx.strokeStyle = 'rgba(84,52,22,.45)'; ctx.lineWidth = 0.02; ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.55; ctx.strokeStyle = '#f7e2c0'; ctx.lineWidth = 0.02;
      ctx.beginPath(); ctx.moveTo(xs[i] - 0.03, -h * 0.42); ctx.lineTo(xs[i] - 0.03, h * 0.40); ctx.stroke();
      ctx.restore();
      // 나뭇결
      ctx.save(); ctx.globalAlpha = 0.25; ctx.strokeStyle = '#6d441f'; ctx.lineWidth = 0.014;
      ctx.beginPath(); ctx.moveTo(xs[i] + 0.04, -h * 0.36); ctx.lineTo(xs[i] + 0.04, h * 0.34); ctx.stroke();
      ctx.restore();
    }
    // 밧줄 두 줄
    for (var k = 0; k < 2; k++) {
      var y = -0.18 + k * 0.34;
      rr(ctx, -0.58, y, 1.16, 0.13, 0.06);
      fill(ctx, vgrad(ctx, y, y + 0.13, [[0, '#efd39a'], [1, '#b99150']]));
      ctx.strokeStyle = '#8a6a38'; ctx.lineWidth = 0.016; ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.55; ctx.strokeStyle = '#8a6a38'; ctx.lineWidth = 0.014;
      for (var t = 0; t < 6; t++) {
        var x = -0.5 + t * 0.19;
        ctx.beginPath(); ctx.moveTo(x, y + 0.02); ctx.lineTo(x + 0.07, y + 0.11); ctx.stroke();
      }
      ctx.restore();
    }
  };

  GLYPH.wood_04 = function (ctx, c) {           // 제재목
    function board(y, h, tone) {
      rr(ctx, -0.62, y, 1.24, h, 0.05);
      fill(ctx, vgrad(ctx, y, y + h, [[0, tone[0]], [1, tone[1]]]));
      ctx.strokeStyle = 'rgba(86,52,22,.4)'; ctx.lineWidth = 0.018; ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.35; ctx.strokeStyle = '#f6e0bb'; ctx.lineWidth = 0.016;
      ctx.beginPath(); ctx.moveTo(-0.5, y + h * 0.35); ctx.lineTo(0.5, y + h * 0.32); ctx.stroke();
      ctx.restore();
      // 나뭇결
      ctx.save(); ctx.globalAlpha = 0.2; ctx.strokeStyle = '#6d441f'; ctx.lineWidth = 0.014;
      ctx.beginPath(); ctx.moveTo(-0.46, y + h * 0.7); ctx.quadraticCurveTo(0, y + h * 0.6, 0.44, y + h * 0.72); ctx.stroke();
      ctx.restore();
    }
    board(0.06, 0.36, ['#e6bd8a', '#c09059']);
    board(-0.34, 0.36, ['#f0cfa2', '#cfa16b']);
  };

  GLYPH.wood_05 = function (ctx, c) {           // 고급 목재
    function beam(y, h, tone) {
      rr(ctx, -0.58, y, 1.16, h, 0.05);
      fill(ctx, vgrad(ctx, y, y + h, [[0, tone[0]], [1, tone[1]]]));
      ctx.strokeStyle = 'rgba(66,38,12,.55)'; ctx.lineWidth = 0.02; ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = '#fff1d2';
      rr(ctx, -0.50, y + h * 0.16, 1.0, h * 0.16, 0.03); ctx.fill();
      ctx.restore();
      ctx.save(); ctx.globalAlpha = 0.3; ctx.strokeStyle = '#7d4f22'; ctx.lineWidth = 0.016;
      ctx.beginPath(); ctx.moveTo(-0.46, y + h * 0.72); ctx.quadraticCurveTo(0, y + h * 0.6, 0.46, y + h * 0.74); ctx.stroke();
      ctx.restore();
    }
    beam(0.08, 0.34, ['#f7dfb6', '#cd9c60']);
    beam(-0.30, 0.34, ['#ffe9c6', '#d9ac74']);
    // 금장 테두리
    ctx.strokeStyle = '#e6b64f'; ctx.lineWidth = 0.055; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    [[-0.52, -0.26, 1], [0.52, -0.26, -1], [-0.52, 0.38, 1], [0.52, 0.38, -1]].forEach(function (p) {
      var yy = p[1] < 0 ? p[1] : p[1] - 0.14;
      ctx.beginPath();
      ctx.moveTo(p[0], yy + 0.14);
      ctx.lineTo(p[0], yy);
      ctx.lineTo(p[0] + 0.16 * p[2], yy);
      ctx.stroke();
    });
    // 보석 상감
    ctx.save();
    ctx.fillStyle = '#7ad0e0';
    poly(ctx, [[0, -0.06], [0.07, 0.02], [0, 0.10], [-0.07, 0.02]]); ctx.fill();
    ctx.strokeStyle = '#2f7c8c'; ctx.lineWidth = 0.014; ctx.stroke();
    ctx.restore();
    sparkle(ctx, 0.38, -0.40, 0.11, '#fff8dc', 0.9);
  };

  GLYPH.wood_06 = function (ctx, c) {           // 마법의 목재
    ctx.save();
    ctx.globalAlpha = 0.5;
    var g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.95);
    g.addColorStop(0, 'rgba(150,255,190,.55)');
    g.addColorStop(1, 'rgba(120,255,180,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 0.95); ctx.fill();
    ctx.restore();
    rr(ctx, -0.62, -0.26, 1.24, 0.52, 0.08);
    fill(ctx, vgrad(ctx, -0.26, 0.26, [[0, '#8fd6a6'], [0.45, '#4f9d74'], [1, '#2f6b4e']]));
    ctx.strokeStyle = '#1f4c37'; ctx.lineWidth = 0.022; ctx.stroke();
    // 룬 문양
    ctx.save();
    ctx.strokeStyle = '#dcffe8'; ctx.lineWidth = 0.035; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.22, -0.10); ctx.lineTo(-0.08, 0.10); ctx.lineTo(0.06, -0.10); ctx.lineTo(0.20, 0.10);
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.beginPath(); ctx.moveTo(-0.30, 0.0); ctx.lineTo(0.30, 0.0); ctx.stroke();
    ctx.restore();
    // 잎 장식
    ctx.save();
    ctx.fillStyle = '#b8f2c9';
    ell(ctx, -0.44, -0.30, 0.11, 0.05, -0.6); ctx.fill();
    ell(ctx, 0.46, 0.30, 0.11, 0.05, -0.6); ctx.fill();
    ctx.restore();
    sparkle(ctx, 0.5, -0.34, 0.13, '#eaffef', 0.9);
    sparkle(ctx, -0.48, 0.34, 0.09, '#eaffef', 0.7);
  };

  /* ---------------------------------------------------------- 석재 */
  GLYPH.stone_01 = function (ctx, c) {          // 자갈
    [[-0.30, 0.26, 0.30, 0.22, '#b7c4d0'], [0.28, 0.30, 0.26, 0.19, '#93a2b0']].forEach(function (p) {
      ell(ctx, p[0], p[1], p[2], p[3]);
      fill(ctx, vgrad(ctx, p[1] - p[3], p[1] + p[3], [[0, lighten(p[4], 0.35)], [1, p[4]]]));
      ctx.strokeStyle = '#4f5f6d'; ctx.lineWidth = 0.03; ctx.stroke();
    });
    poly(ctx, [[-0.22, 0.04], [0.04, -0.10], [0.30, 0.02], [0.20, 0.26], [-0.16, 0.24]]);
    fill(ctx, vgrad(ctx, -0.10, 0.26, [[0, '#fbfdfe'], [0.4, '#ccd8e2'], [1, '#8d9cac']]));
    ctx.strokeStyle = '#4f5f6d'; ctx.lineWidth = 0.035; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.8; ctx.fillStyle = '#ffffff';
    poly(ctx, [[-0.14, 0.0], [0.0, -0.06], [0.10, 0.0], [-0.02, 0.06]]); ctx.fill();
    ctx.restore();
  };

  GLYPH.stone_02 = function (ctx, c) {          // 돌
    poly(ctx, [[-0.52, 0.30], [-0.44, -0.10], [-0.16, -0.40], [0.26, -0.36], [0.52, -0.04], [0.44, 0.32], [0.04, 0.44], [-0.24, 0.44]]);
    fill(ctx, vgrad(ctx, -0.4, 0.44, [[0, '#dde5ec'], [0.5, '#adb9c4'], [1, '#7d8b98']]));
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.025; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.55; ctx.strokeStyle = '#6e7c88'; ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(-0.16, -0.36); ctx.lineTo(-0.02, -0.02); ctx.lineTo(0.34, 0.06);
    ctx.moveTo(-0.02, -0.02); ctx.lineTo(-0.20, 0.36);
    ctx.stroke(); ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.6; ctx.fillStyle = '#f2f7fa';
    poly(ctx, [[-0.34, 0.06], [-0.28, -0.20], [-0.02, -0.30], [-0.06, -0.06]]); ctx.fill(); ctx.restore();
  };

  GLYPH.stone_03 = function (ctx, c) {          // 석재
    // 윗면
    poly(ctx, [[-0.56, -0.12], [0.24, -0.32], [0.56, -0.02], [-0.26, 0.18]]);
    fill(ctx, '#eef3f7');
    ctx.strokeStyle = '#7e8b97'; ctx.lineWidth = 0.02; ctx.stroke();
    // 앞면
    poly(ctx, [[-0.56, -0.12], [-0.26, 0.18], [-0.26, 0.44], [-0.56, 0.16]]);
    fill(ctx, '#a9b6c1'); ctx.stroke();
    // 옆면
    poly(ctx, [[-0.26, 0.18], [0.56, -0.02], [0.56, 0.24], [-0.26, 0.44]]);
    fill(ctx, '#8b98a4'); ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = '#65727e'; ctx.lineWidth = 0.018;
    ctx.beginPath(); ctx.moveTo(-0.14, -0.02); ctx.lineTo(0.34, -0.14); ctx.stroke();
    ctx.restore();
  };

  GLYPH.stone_04 = function (ctx, c) {          // 벽돌
    function brick(x, y, w, h, tone) {
      rr(ctx, x, y, w, h, 0.045);
      fill(ctx, vgrad(ctx, y, y + h, [[0, tone[0]], [0.55, tone[1]], [1, tone[2]]]));
      ctx.strokeStyle = 'rgba(110,62,44,.6)'; ctx.lineWidth = 0.02; ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#ffe6d8';
      rr(ctx, x + 0.05, y + h * 0.14, w - 0.10, h * 0.16, 0.02); ctx.fill();
      ctx.restore();
      ctx.save(); ctx.globalAlpha = 0.35; ctx.fillStyle = '#6d3a28';
      for (var i = 0; i < 3; i++) {
        circ(ctx, x + 0.10 + i * 0.16, y + h * 0.65, 0.016); ctx.fill();
      }
      ctx.restore();
    }
    brick(-0.56, 0.06, 0.52, 0.34, ['#e8b79f', '#cd9070', '#a8674b']);
    brick(0.04, 0.06, 0.52, 0.34, ['#e2b09a', '#c4886a', '#a26246']);
    brick(-0.26, -0.32, 0.52, 0.34, ['#f0c8b2', '#d49a7c', '#aa6b4f']);
  };

  GLYPH.stone_05 = function (ctx, c) {          // 대리석
    // 윗면
    poly(ctx, [[-0.56, -0.14], [0.46, -0.30], [0.58, 0.04], [-0.44, 0.20]]);
    fill(ctx, vgrad(ctx, -0.30, 0.20, [[0, '#ffffff'], [0.6, '#eef2f6'], [1, '#dbe2e9']]));
    ctx.strokeStyle = '#aab5bf'; ctx.lineWidth = 0.022; ctx.stroke();
    // 앞면 (두께)
    poly(ctx, [[-0.56, -0.14], [-0.44, 0.20], [-0.44, 0.40], [-0.56, 0.06]]);
    fill(ctx, '#b9c4ce'); ctx.strokeStyle = '#8b97a2'; ctx.lineWidth = 0.02; ctx.stroke();
    poly(ctx, [[-0.44, 0.20], [0.58, 0.04], [0.58, 0.24], [-0.44, 0.40]]);
    fill(ctx, '#a4b0bb'); ctx.strokeStyle = '#7d8994'; ctx.lineWidth = 0.02; ctx.stroke();
    // 결
    ctx.save();
    ctx.globalAlpha = 0.45; ctx.strokeStyle = '#9aa6b2'; ctx.lineWidth = 0.022;
    ctx.beginPath();
    ctx.moveTo(-0.48, 0.10); ctx.quadraticCurveTo(-0.18, -0.08, 0.02, -0.02);
    ctx.quadraticCurveTo(0.24, 0.04, 0.50, -0.14);
    ctx.moveTo(-0.24, -0.20); ctx.quadraticCurveTo(-0.06, -0.06, -0.16, 0.14);
    ctx.stroke(); ctx.restore();
    // 광택
    ctx.save(); ctx.globalAlpha = 0.9; ctx.fillStyle = '#ffffff';
    poly(ctx, [[-0.42, 0.06], [-0.16, -0.16], [0.06, -0.20], [-0.20, 0.06]]); ctx.fill();
    ctx.restore();
    sparkle(ctx, 0.42, -0.18, 0.10, '#ffffff', 0.9);
  };

  GLYPH.stone_06 = function (ctx, c) {          // 마법석
    ctx.save();
    var g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.95);
    g.addColorStop(0, 'rgba(120,220,255,.55)');
    g.addColorStop(1, 'rgba(90,190,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 0.95); ctx.fill();
    ctx.restore();
    poly(ctx, [[-0.46, -0.30], [0.0, -0.48], [0.46, -0.30], [0.46, 0.26], [0.0, 0.46], [-0.46, 0.26]]);
    fill(ctx, vgrad(ctx, -0.48, 0.46, [[0, '#d8f5ff'], [0.45, '#6dc6f2'], [1, '#2e6fa8']]));
    ctx.strokeStyle = '#1d4d78'; ctx.lineWidth = 0.025; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.6; ctx.strokeStyle = '#eafaff'; ctx.lineWidth = 0.022;
    ctx.beginPath();
    ctx.moveTo(0, -0.44); ctx.lineTo(0, 0.42);
    ctx.moveTo(-0.42, -0.26); ctx.lineTo(0, 0.06); ctx.lineTo(0.42, -0.26);
    ctx.stroke(); ctx.restore();
    sparkle(ctx, -0.22, -0.20, 0.10, '#ffffff', 0.9);
  };

  /* ---------------------------------------------------------- 광물 */
  GLYPH.mineral_01 = function (ctx, c) {        // 철광석
    poly(ctx, [[-0.52, 0.26], [-0.42, -0.14], [-0.10, -0.42], [0.30, -0.32], [0.52, 0.02], [0.38, 0.38], [-0.10, 0.44], [-0.36, 0.40]]);
    fill(ctx, vgrad(ctx, -0.42, 0.44, [[0, '#a08b7e'], [0.5, '#7d6759'], [1, '#594639']]));
    ctx.strokeStyle = '#46342a'; ctx.lineWidth = 0.025; ctx.stroke();
    ctx.save();
    ctx.fillStyle = '#e08340';
    [[-0.22, 0.06], [0.12, -0.14], [0.24, 0.18], [-0.04, 0.28]].forEach(function (p, i) {
      poly(ctx, [[p[0], p[1] - 0.07], [p[0] + 0.08, p[1]], [p[0], p[1] + 0.07], [p[0] - 0.08, p[1]]]);
      ctx.globalAlpha = 0.85 - i * 0.1; ctx.fill();
    });
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.4; ctx.fillStyle = '#d9c6b8';
    poly(ctx, [[-0.38, -0.10], [-0.28, -0.30], [-0.06, -0.36], [-0.14, -0.12]]); ctx.fill(); ctx.restore();
  };

  GLYPH.mineral_02 = function (ctx, c) {        // 구리괴
    ingot(ctx, ['#f0b07a', '#c9773f', '#93502a'], 0.86, true);
  };
  GLYPH.mineral_03 = function (ctx, c) {        // 철괴
    ingot(ctx, ['#cfd8e0', '#93a1ad', '#61707d'], 0.94, true);
  };
  GLYPH.mineral_04 = function (ctx, c) {        // 강철
    ctx.save(); ctx.translate(-0.10, 0.12); ctx.rotate(-0.42);
    ingot(ctx, ['#eef5fa', '#aebdc9', '#6d7d8a'], 0.98, false);
    ctx.restore();
    ctx.save(); ctx.translate(0.12, -0.06); ctx.rotate(0.38);
    ingot(ctx, ['#f6fbff', '#bccbd7', '#788895'], 0.92, true);
    ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.85; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.035; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.40, -0.28); ctx.lineTo(-0.24, -0.20); ctx.stroke();
    ctx.restore();
    sparkle(ctx, 0.40, -0.30, 0.12, '#ffffff', 0.85);
  };

  GLYPH.mineral_05 = function (ctx, c) {        // 금괴
    ingot(ctx, ['#ffe9a3', '#e8be45', '#a8831d'], 0.98, true);
    sparkle(ctx, -0.32, -0.22, 0.12, '#fffdf0', 0.9);
  };
  GLYPH.mineral_06 = function (ctx, c) {        // 마력 금속
    ctx.save();
    var g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.95);
    g.addColorStop(0, 'rgba(190,150,255,.5)');
    g.addColorStop(1, 'rgba(180,140,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 0.95); ctx.fill();
    ctx.restore();
    ingot(ctx, ['#e9d8ff', '#a888dd', '#6c52a8'], 1.0, true);
    ctx.save();
    ctx.strokeStyle = '#f4ecff'; ctx.lineWidth = 0.032; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.16, -0.08); ctx.lineTo(-0.06, 0.10); ctx.lineTo(0.06, -0.08); ctx.lineTo(0.16, 0.10);
    ctx.stroke(); ctx.restore();
  };

  function ingot(ctx, tone, scale, shadow) {
    ctx.save();
    ctx.scale(scale, scale);
    poly(ctx, [[-0.46, -0.10], [0.46, -0.10], [0.58, 0.24], [-0.58, 0.24]]);
    fill(ctx, vgrad(ctx, -0.10, 0.24, [[0, tone[0]], [0.5, tone[1]], [1, tone[2]]]));
    ctx.strokeStyle = darken(tone[2], 0.3); ctx.lineWidth = 0.022; ctx.stroke();
    poly(ctx, [[-0.46, -0.10], [0.46, -0.10], [0.38, -0.20], [-0.38, -0.20]]);
    fill(ctx, lighten(tone[0], 0.2));
    ctx.strokeStyle = darken(tone[2], 0.25); ctx.lineWidth = 0.02; ctx.stroke();
    if (shadow) {
      ctx.save(); ctx.globalAlpha = 0.45; ctx.fillStyle = '#ffffff';
      rr(ctx, -0.34, -0.06, 0.30, 0.05, 0.02); ctx.fill(); ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------------------------------------------------- 식량 */
  GLYPH.food_01 = function (ctx, c) {           // 밀
    for (var i = -1; i <= 1; i++) {
      ctx.save();
      ctx.translate(i * 0.28, 0.06);
      ctx.rotate(i * 0.24);
      ctx.strokeStyle = '#b98f37'; ctx.lineWidth = 0.055; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(0, 0.56); ctx.lineTo(0, -0.26); ctx.stroke();
      ctx.fillStyle = i === 0 ? '#f5d478' : '#e6bd5c';
      ctx.strokeStyle = '#a9822c'; ctx.lineWidth = 0.018;
      for (var k = 0; k < 4; k++) {
        var y = -0.24 + k * 0.155;
        ell(ctx, -0.115, y, 0.105, 0.068, -0.55); ctx.fill(); ctx.stroke();
        ell(ctx, 0.115, y, 0.105, 0.068, 0.55); ctx.fill(); ctx.stroke();
      }
      ell(ctx, 0, -0.38, 0.082, 0.12); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    ctx.save(); ctx.globalAlpha = 0.55; ctx.strokeStyle = '#8fae4f'; ctx.lineWidth = 0.055;
    ctx.beginPath(); ctx.moveTo(-0.36, 0.50); ctx.quadraticCurveTo(0, 0.34, 0.36, 0.52); ctx.stroke();
    ctx.restore();
  };

  GLYPH.food_02 = function (ctx, c) {           // 곡물
    // 자루
    poly(ctx, [[-0.34, -0.26], [0.34, -0.26], [0.48, 0.14], [0.34, 0.46], [-0.34, 0.46], [-0.48, 0.14]]);
    fill(ctx, vgrad(ctx, -0.26, 0.46, [[0, '#e8d6b2'], [0.5, '#d6bd90'], [1, '#b99b6b']]));
    ctx.strokeStyle = '#94794c'; ctx.lineWidth = 0.022; ctx.stroke();
    // 묶은 목
    rr(ctx, -0.32, -0.36, 0.64, 0.14, 0.05);
    fill(ctx, '#c9ac78');
    ctx.strokeStyle = '#8d7141'; ctx.lineWidth = 0.018; ctx.stroke();
    // 곡물 알갱이
    ctx.fillStyle = '#f2d071';
    for (var i = 0; i < 6; i++) {
      var x = -0.24 + (i % 3) * 0.24, y = -0.48 - Math.floor(i / 3) * 0.12;
      ell(ctx, x, y, 0.07, 0.045, 0.4); ctx.fill();
    }
    ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = '#fdf3dc'; ctx.lineWidth = 0.02;
    ctx.beginPath(); ctx.moveTo(-0.10, -0.10); ctx.lineTo(-0.18, 0.36); ctx.stroke(); ctx.restore();
  };

  GLYPH.food_03 = function (ctx, c) {           // 밀가루
    // 사발
    ctx.beginPath();
    ctx.moveTo(-0.52, 0.02);
    ctx.quadraticCurveTo(-0.46, 0.44, 0, 0.46);
    ctx.quadraticCurveTo(0.46, 0.44, 0.52, 0.02);
    ctx.closePath();
    fill(ctx, vgrad(ctx, 0.02, 0.46, [[0, '#c99a63'], [1, '#95652f']]));
    ctx.strokeStyle = '#6f4a20'; ctx.lineWidth = 0.022; ctx.stroke();
    ell(ctx, 0, 0.02, 0.52, 0.14);
    fill(ctx, '#f7f0e2');
    // 밀가루 더미
    ctx.beginPath();
    ctx.moveTo(-0.40, 0.02);
    ctx.quadraticCurveTo(-0.26, -0.36, 0, -0.38);
    ctx.quadraticCurveTo(0.26, -0.36, 0.40, 0.02);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.38, 0.02, [[0, '#ffffff'], [1, '#efe6d6']]));
    ctx.strokeStyle = '#ddd0ba'; ctx.lineWidth = 0.016; ctx.stroke();
    // 나무 국자
    ctx.save(); ctx.rotate(-0.5);
    rr(ctx, 0.20, -0.44, 0.09, 0.44, 0.04);
    fill(ctx, '#c08d55');
    ctx.restore();
    sparkle(ctx, -0.20, -0.20, 0.08, '#ffffff', 0.8);
  };

  GLYPH.food_04 = function (ctx, c) {           // 빵
    ell(ctx, 0, 0.04, 0.54, 0.42);
    fill(ctx, vgrad(ctx, -0.38, 0.46, [[0, '#e8b268'], [0.5, '#c9873f'], [1, '#9d5f24']]));
    ctx.strokeStyle = '#7d4a19'; ctx.lineWidth = 0.025; ctx.stroke();
    ctx.save();
    ctx.strokeStyle = '#f6dca8'; ctx.lineWidth = 0.045; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-0.26, -0.20); ctx.quadraticCurveTo(-0.14, -0.02, -0.20, 0.18);
    ctx.moveTo(0.02, -0.26); ctx.quadraticCurveTo(0.12, -0.06, 0.06, 0.16);
    ctx.moveTo(0.28, -0.18); ctx.quadraticCurveTo(0.36, 0.0, 0.30, 0.16);
    ctx.stroke(); ctx.restore();
    ctx.save(); ctx.globalAlpha = 0.5; ctx.fillStyle = '#f9e6c2';
    ell(ctx, -0.22, -0.16, 0.16, 0.07, -0.3); ctx.fill(); ctx.restore();
  };

  GLYPH.food_05 = function (ctx, c) {           // 연회 음식
    // 접시
    ell(ctx, 0, 0.36, 0.62, 0.16);
    fill(ctx, vgrad(ctx, 0.20, 0.52, [[0, '#f7fafc'], [1, '#c8d2dc']]));
    ctx.strokeStyle = '#94a1ad'; ctx.lineWidth = 0.018; ctx.stroke();
    ell(ctx, 0, 0.34, 0.44, 0.09);
    ctx.strokeStyle = 'rgba(148,161,173,.6)'; ctx.lineWidth = 0.012; ctx.stroke();
    // 고기 다리
    ctx.save();
    ctx.translate(-0.06, 0.02); ctx.rotate(-0.28);
    ell(ctx, 0, 0, 0.34, 0.24);
    fill(ctx, vgrad(ctx, -0.24, 0.24, [[0, '#e0a468'], [0.5, '#bb7436'], [1, '#8d4f22']]));
    ctx.strokeStyle = '#733d18'; ctx.lineWidth = 0.022; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = '#f6cf9e';
    ell(ctx, -0.10, -0.08, 0.15, 0.07, -0.3); ctx.fill(); ctx.restore();
    // 뼈
    ctx.rotate(0.5);
    rr(ctx, 0.24, -0.05, 0.30, 0.11, 0.05);
    fill(ctx, '#f8efd8');
    ctx.strokeStyle = '#cdbb98'; ctx.lineWidth = 0.016; ctx.stroke();
    circ(ctx, 0.56, 0.0, 0.075); fill(ctx, '#fdf7e6');
    ctx.strokeStyle = '#cdbb98'; ctx.lineWidth = 0.016; ctx.stroke();
    ctx.restore();
    // 채소
    ctx.fillStyle = '#7fb35a';
    ell(ctx, -0.40, 0.26, 0.10, 0.055, 0.5); ctx.fill();
    ell(ctx, 0.34, 0.22, 0.09, 0.05, -0.4); ctx.fill();
    ctx.fillStyle = '#c94f43';
    circ(ctx, 0.20, 0.30, 0.055); ctx.fill();
    circ(ctx, -0.24, 0.32, 0.045); ctx.fill();
    // 김
    ctx.save(); ctx.globalAlpha = 0.5; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.03; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.22, -0.30); ctx.quadraticCurveTo(-0.32, -0.44, -0.20, -0.56); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.06, -0.34); ctx.quadraticCurveTo(-0.02, -0.48, 0.08, -0.60); ctx.stroke();
    ctx.restore();
  };

  GLYPH.food_06 = function (ctx, c) {           // 왕실 만찬
    // 잔
    poly(ctx, [[-0.20, -0.24], [0.20, -0.24], [0.14, 0.10], [-0.14, 0.10]]);
    fill(ctx, vgrad(ctx, -0.24, 0.1, [[0, '#f8d97a'], [0.5, '#d8a63c'], [1, '#a8781c']]));
    ctx.strokeStyle = '#8c6014'; ctx.lineWidth = 0.018; ctx.stroke();
    rr(ctx, -0.04, 0.10, 0.08, 0.20, 0.02); fill(ctx, '#c69a34');
    ell(ctx, 0, 0.32, 0.20, 0.06); fill(ctx, '#d8a63c');
    // 포도주
    ell(ctx, 0, -0.24, 0.20, 0.05); fill(ctx, '#8e2f38');
    // 왕관
    ctx.save(); ctx.translate(0.30, -0.26); ctx.scale(0.5, 0.5);
    poly(ctx, [[-0.6, 0.3], [-0.6, -0.2], [-0.3, 0.02], [0, -0.4], [0.3, 0.02], [0.6, -0.2], [0.6, 0.3]]);
    fill(ctx, vgrad(ctx, -0.4, 0.3, [[0, '#ffe9a0'], [1, '#c99a24']]));
    ctx.strokeStyle = '#8f6a12'; ctx.lineWidth = 0.08; ctx.stroke();
    ctx.restore();
    sparkle(ctx, -0.36, -0.34, 0.12, '#fff6cc', 0.9);
    sparkle(ctx, 0.12, -0.50, 0.08, '#fff6cc', 0.7);
  };

  /* ---------------------------------------------------------- 마법 */
  GLYPH.magic_01 = function (ctx, c) {          // 마력 가루
    ctx.save();
    var g = ctx.createRadialGradient(0, 0.1, 0.05, 0, 0.1, 0.85);
    g.addColorStop(0, 'rgba(205,175,255,.6)');
    g.addColorStop(1, 'rgba(180,150,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0.1, 0.85); ctx.fill();
    ctx.restore();
    // 가루 더미
    ctx.beginPath();
    ctx.moveTo(-0.52, 0.36);
    ctx.quadraticCurveTo(-0.42, -0.06, -0.10, -0.14);
    ctx.quadraticCurveTo(0.14, -0.22, 0.30, 0.02);
    ctx.quadraticCurveTo(0.42, 0.18, 0.52, 0.36);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.22, 0.36, [[0, '#e2d2ff'], [0.45, '#ab8ce0'], [1, '#73589f']]));
    ctx.strokeStyle = '#5b4489'; ctx.lineWidth = 0.02; ctx.stroke();
    // 흩날리는 가루
    ctx.save();
    [[-0.30, 0.04, 0.045], [-0.14, -0.08, 0.05], [0.10, -0.12, 0.045],
     [0.30, 0.06, 0.04], [0.02, 0.20, 0.05], [-0.06, 0.30, 0.035]].forEach(function (p, i) {
      ctx.globalAlpha = 0.55 + (i % 3) * 0.15;
      ctx.fillStyle = i % 2 ? '#f4ecff' : '#cbb2f7';
      circ(ctx, p[0], p[1], p[2]); ctx.fill();
    });
    ctx.restore();
    sparkle(ctx, 0.38, -0.32, 0.13, '#f6efff', 0.95);
    sparkle(ctx, -0.38, -0.42, 0.08, '#f6efff', 0.7);
    sparkle(ctx, -0.10, -0.34, 0.06, '#f6efff', 0.6);
  };

  GLYPH.magic_02 = function (ctx, c) {          // 마력 조각
    ctx.save();
    var g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 0.9);
    g.addColorStop(0, 'rgba(180,150,255,.5)');
    g.addColorStop(1, 'rgba(180,150,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 0.9); ctx.fill();
    ctx.restore();
    poly(ctx, [[-0.10, -0.54], [0.38, -0.14], [0.16, 0.46], [-0.30, 0.30], [-0.36, -0.16]]);
    fill(ctx, vgrad(ctx, -0.54, 0.46, [[0, '#f0e6ff'], [0.5, '#b294e8'], [1, '#7a5fb8']]));
    ctx.strokeStyle = '#5b4489'; ctx.lineWidth = 0.022; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#ffffff';
    poly(ctx, [[-0.08, -0.48], [0.06, -0.16], [-0.18, 0.02], [-0.26, -0.16]]); ctx.fill(); ctx.restore();
    sparkle(ctx, 0.34, 0.32, 0.09, '#f6efff', 0.8);
  };

  GLYPH.magic_03 = function (ctx, c) {          // 마력 결정
    ctx.save();
    var g = ctx.createRadialGradient(0, 0.1, 0.1, 0, 0.1, 0.9);
    g.addColorStop(0, 'rgba(170,140,255,.6)');
    g.addColorStop(1, 'rgba(170,140,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0.1, 0.9); ctx.fill();
    ctx.restore();
    crystal(ctx, -0.22, 0.10, 0.26, 0.60, -0.18, '#7f63d6', '#cdb9ff');
    crystal(ctx, 0.24, 0.16, 0.22, 0.46, 0.20, '#6b50c0', '#c2adf7');
    crystal(ctx, 0.02, -0.02, 0.30, 0.86, 0.0, '#8f72e0', '#e3d7ff');
    sparkle(ctx, -0.30, -0.42, 0.10, '#f4ecff', 0.9);
  };

  function crystal(ctx, x, y, w, h, rot, deep, pale) {
    ctx.save();
    ctx.translate(x, y); ctx.rotate(rot);
    poly(ctx, [[0, -h / 2], [w, -h * 0.12], [w * 0.62, h / 2], [-w * 0.62, h / 2], [-w, -h * 0.12]]);
    fill(ctx, vgrad(ctx, -h / 2, h / 2, [[0, pale], [0.45, deep], [1, darken(deep, 0.35)]]));
    ctx.strokeStyle = darken(deep, 0.45); ctx.lineWidth = 0.02; ctx.stroke();
    ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#ffffff';
    poly(ctx, [[0, -h / 2], [w * 0.34, -h * 0.10], [0, h * 0.4], [-w * 0.12, -h * 0.05]]);
    ctx.globalAlpha = 0.35; ctx.fill(); ctx.restore();
    ctx.restore();
  }

  GLYPH.magic_04 = function (ctx, c) {          // 마법 수정
    ctx.save();
    var g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
    g.addColorStop(0, 'rgba(150,210,255,.6)');
    g.addColorStop(1, 'rgba(150,210,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 1.0); ctx.fill();
    ctx.restore();
    crystal(ctx, -0.28, 0.16, 0.22, 0.44, -0.24, '#4f8fce', '#bfe6ff');
    crystal(ctx, 0.28, 0.18, 0.20, 0.38, 0.26, '#4179b8', '#b3dcff');
    crystal(ctx, 0, -0.04, 0.34, 1.0, 0, '#5aa6e0', '#e6f7ff');
    sparkle(ctx, 0.42, -0.34, 0.12, '#ffffff', 0.9);
    sparkle(ctx, -0.44, -0.16, 0.08, '#ffffff', 0.7);
  };

  GLYPH.magic_05 = function (ctx, c) {          // 고대 정수
    // 유리병
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-0.20, -0.40); ctx.lineTo(0.20, -0.40);
    ctx.lineTo(0.20, -0.18); ctx.quadraticCurveTo(0.44, -0.02, 0.44, 0.22);
    ctx.quadraticCurveTo(0.44, 0.48, 0, 0.48);
    ctx.quadraticCurveTo(-0.44, 0.48, -0.44, 0.22);
    ctx.quadraticCurveTo(-0.44, -0.02, -0.20, -0.18);
    ctx.closePath();
    fill(ctx, 'rgba(220,240,255,.35)');
    ctx.strokeStyle = '#8fb8d8'; ctx.lineWidth = 0.025; ctx.stroke();
    ctx.restore();
    // 코르크
    rr(ctx, -0.14, -0.52, 0.28, 0.14, 0.04); fill(ctx, '#b98a52');
    // 빛나는 정수
    ctx.save();
    var g = ctx.createRadialGradient(0, 0.16, 0.02, 0, 0.16, 0.38);
    g.addColorStop(0, 'rgba(255,255,255,.95)');
    g.addColorStop(0.45, 'rgba(150,225,255,.85)');
    g.addColorStop(1, 'rgba(90,170,255,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0.16, 0.38); ctx.fill();
    ctx.restore();
    circ(ctx, 0, 0.16, 0.13); fill(ctx, '#eafaff');
    sparkle(ctx, 0.12, -0.06, 0.09, '#ffffff', 0.9);
  };

  GLYPH.magic_06 = function (ctx, c) {          // 신성한 핵
    ctx.save();
    var g = ctx.createRadialGradient(0, 0, 0.05, 0, 0, 1.15);
    g.addColorStop(0, 'rgba(255,250,220,.95)');
    g.addColorStop(0.3, 'rgba(255,225,150,.55)');
    g.addColorStop(1, 'rgba(255,215,120,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 1.15); ctx.fill();
    ctx.restore();
    // 후광 고리
    ctx.save();
    ctx.strokeStyle = 'rgba(255,245,200,.85)'; ctx.lineWidth = 0.055;
    ell(ctx, 0, 0, 0.62, 0.24, -0.35); ctx.stroke();
    ctx.globalAlpha = 0.6; ctx.lineWidth = 0.03;
    ell(ctx, 0, 0, 0.78, 0.32, 0.4); ctx.stroke();
    ctx.restore();
    // 핵
    var g2 = ctx.createRadialGradient(-0.08, -0.10, 0.02, 0, 0, 0.46);
    g2.addColorStop(0, '#ffffff');
    g2.addColorStop(0.5, '#ffe9a6');
    g2.addColorStop(1, '#e0a83c');
    circ(ctx, 0, 0, 0.40); fill(ctx, g2);
    ctx.strokeStyle = 'rgba(180,130,40,.6)'; ctx.lineWidth = 0.02; ctx.stroke();
    // 빛살
    ctx.save();
    ctx.strokeStyle = 'rgba(255,248,210,.8)'; ctx.lineWidth = 0.045; ctx.lineCap = 'round';
    for (var i = 0; i < 8; i++) {
      var a = i * Math.PI / 4 + 0.2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 0.54, Math.sin(a) * 0.54);
      ctx.lineTo(Math.cos(a) * (i % 2 ? 0.70 : 0.84), Math.sin(a) * (i % 2 ? 0.70 : 0.84));
      ctx.stroke();
    }
    ctx.restore();
    sparkle(ctx, 0.46, -0.46, 0.14, '#ffffff', 0.95);
    sparkle(ctx, -0.50, 0.34, 0.10, '#ffffff', 0.8);
  };

  /* ---------------------------------------------------------- 보물 */
  GLYPH.treasure_01 = function (ctx, c) {       // 동전
    coin(ctx, 0, 0.06, 0.48, ['#f6dfa0', '#d9ae4a', '#a67c20'], 'star');
  };
  GLYPH.treasure_02 = function (ctx, c) {       // 은화
    coin(ctx, 0, 0.04, 0.50, ['#f4f8fb', '#c8d3dc', '#8e9ba7'], 'crescent');
  };
  GLYPH.treasure_03 = function (ctx, c) {       // 금화
    coin(ctx, -0.14, 0.22, 0.36, ['#e8cf8c', '#c69a3c', '#8f6a17'], 'star');
    coin(ctx, 0.16, 0.14, 0.36, ['#f0d894', '#cfa246', '#96701b'], 'star');
    coin(ctx, 0.0, -0.14, 0.42, ['#fff0b8', '#e5bb56', '#a98222'], 'star');
  };
  function coin(ctx, x, y, r, tone, mark) {
    ctx.save();
    ctx.translate(x, y);
    ell(ctx, 0, r * 0.14, r, r * 0.94);
    fill(ctx, vgrad(ctx, -r, r, [[0, tone[0]], [0.5, tone[1]], [1, tone[2]]]));
    ctx.strokeStyle = darken(tone[2], 0.25); ctx.lineWidth = r * 0.06; ctx.stroke();
    ell(ctx, 0, 0.02, r * 0.78, r * 0.72);
    ctx.strokeStyle = lighten(tone[0], 0.25); ctx.lineWidth = r * 0.05; ctx.stroke();
    if (mark === 'star') {
      ctx.fillStyle = darken(tone[2], 0.1);
      star(ctx, 0, 0.02, r * 0.46, r * 0.20, 5);
      ctx.fill();
    } else {
      ctx.strokeStyle = darken(tone[2], 0.05); ctx.lineWidth = r * 0.10;
      ctx.beginPath(); ctx.arc(0, 0.02, r * 0.34, 0.5, 4.2); ctx.stroke();
    }
    ctx.restore();
  }
  function star(ctx, x, y, R, r, n) {
    ctx.beginPath();
    for (var i = 0; i < n * 2; i++) {
      var a = (i * Math.PI) / n - Math.PI / 2;
      var rad = i % 2 ? r : R;
      var px = x + Math.cos(a) * rad, py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  GLYPH.treasure_04 = function (ctx, c) {       // 보석 주머니
    // 주머니
    ctx.beginPath();
    ctx.moveTo(-0.20, -0.10);
    ctx.quadraticCurveTo(-0.56, 0.14, -0.44, 0.38);
    ctx.quadraticCurveTo(0, 0.56, 0.44, 0.38);
    ctx.quadraticCurveTo(0.56, 0.14, 0.20, -0.10);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.10, 0.5, [[0, '#c9a06a'], [0.5, '#a67c45'], [1, '#7d5827']]));
    ctx.strokeStyle = '#6b4a1f'; ctx.lineWidth = 0.02; ctx.stroke();
    // 목 끈
    rr(ctx, -0.22, -0.20, 0.44, 0.12, 0.05); fill(ctx, '#d9b679');
    ctx.strokeStyle = '#8a6a35'; ctx.lineWidth = 0.016; ctx.stroke();
    // 쏟아지는 보석
    gem(ctx, -0.26, -0.26, 0.13, '#e05b64');
    gem(ctx, 0.02, -0.34, 0.15, '#5bb4e0');
    gem(ctx, 0.26, -0.22, 0.12, '#7fd06a');
    sparkle(ctx, 0.30, -0.40, 0.09, '#fff8d0', 0.9);
  };
  function gem(ctx, x, y, r, color) {
    ctx.save();
    ctx.translate(x, y);
    poly(ctx, [[0, -r], [r, -r * 0.2], [r * 0.55, r], [-r * 0.55, r], [-r, -r * 0.2]]);
    fill(ctx, vgrad(ctx, -r, r, [[0, lighten(color, 0.5)], [0.5, color], [1, darken(color, 0.35)]]));
    ctx.strokeStyle = darken(color, 0.5); ctx.lineWidth = r * 0.12; ctx.stroke();
    ctx.globalAlpha = 0.75; ctx.fillStyle = '#ffffff';
    poly(ctx, [[0, -r], [r * 0.5, -r * 0.1], [0, r * 0.2], [-r * 0.2, -r * 0.1]]);
    ctx.fill();
    ctx.restore();
  }

  GLYPH.treasure_05 = function (ctx, c) {       // 보물 상자
    // 몸통
    rr(ctx, -0.54, -0.02, 1.08, 0.46, 0.06);
    fill(ctx, vgrad(ctx, -0.02, 0.44, [[0, '#b2793f'], [1, '#7d4f22']]));
    ctx.strokeStyle = '#5c3814'; ctx.lineWidth = 0.022; ctx.stroke();
    // 뚜껑
    ctx.beginPath();
    ctx.moveTo(-0.54, -0.02);
    ctx.quadraticCurveTo(-0.54, -0.44, 0, -0.44);
    ctx.quadraticCurveTo(0.54, -0.44, 0.54, -0.02);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.44, -0.02, [[0, '#d3a06a'], [1, '#a2703c']]));
    ctx.strokeStyle = '#5c3814'; ctx.lineWidth = 0.022; ctx.stroke();
    // 쇠장식
    ctx.fillStyle = '#d9b356';
    rr(ctx, -0.10, -0.46, 0.20, 0.90, 0.03); ctx.fill();
    ctx.strokeStyle = '#8f6a12'; ctx.lineWidth = 0.014; ctx.stroke();
    ctx.fillStyle = '#efd07a';
    rr(ctx, -0.52, -0.26, 0.10, 0.14, 0.03); ctx.fill();
    rr(ctx, 0.42, -0.26, 0.10, 0.14, 0.03); ctx.fill();
    // 자물쇠
    rr(ctx, -0.10, 0.06, 0.20, 0.18, 0.04); fill(ctx, '#f0d488');
    ctx.strokeStyle = '#8f6a12'; ctx.lineWidth = 0.018; ctx.stroke();
    ctx.fillStyle = '#6b4a10';
    circ(ctx, 0, 0.14, 0.03); ctx.fill();
    sparkle(ctx, 0.30, -0.36, 0.10, '#fff3c0', 0.85);
  };

  GLYPH.treasure_06 = function (ctx, c) {       // 왕실 유물
    ctx.save();
    var g = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.0);
    g.addColorStop(0, 'rgba(255,240,180,.55)');
    g.addColorStop(1, 'rgba(255,230,150,0)');
    ctx.fillStyle = g; circ(ctx, 0, 0, 1.0); ctx.fill();
    ctx.restore();
    // 왕관
    ctx.beginPath();
    ctx.moveTo(-0.52, 0.30);
    ctx.lineTo(-0.52, -0.12);
    ctx.lineTo(-0.26, 0.10);
    ctx.lineTo(0, -0.34);
    ctx.lineTo(0.26, 0.10);
    ctx.lineTo(0.52, -0.12);
    ctx.lineTo(0.52, 0.30);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.34, 0.30, [[0, '#fff2bb'], [0.45, '#ecc75a'], [1, '#b78f22']]));
    ctx.strokeStyle = '#8a6810'; ctx.lineWidth = 0.022; ctx.stroke();
    // 보석
    gem(ctx, 0, 0.06, 0.10, '#c94f6e');
    gem(ctx, -0.30, 0.10, 0.07, '#5ba9e0');
    gem(ctx, 0.30, 0.10, 0.07, '#63c76a');
    // 띠
    rr(ctx, -0.52, 0.24, 1.04, 0.10, 0.03); fill(ctx, '#f6e3a0');
    ctx.strokeStyle = '#a98222'; ctx.lineWidth = 0.014; ctx.stroke();
    sparkle(ctx, -0.40, -0.24, 0.10, '#fffbe0', 0.9);
    sparkle(ctx, 0.44, 0.34, 0.08, '#fffbe0', 0.7);
  };

  /* ==================================================================
     아이템 타일 — 테두리·그림자·단계 배지
     ================================================================== */
  var CHAIN_BG = {
    wood: ['#fdf2df', '#e2bd90'],
    stone: ['#f4f8fb', '#c4d0da'],
    mineral: ['#fbf0e4', '#d8bba0'],
    food: ['#fff6dc', '#ebcf94'],
    magic: ['#f4efff', '#cbb8ef'],
    treasure: ['#fffaea', '#edd394']
  };

  function drawTile(ctx, id, x, y, size, opt) {
    opt = opt || {};
    var it = D.ITEMS[id];
    if (!it) return;
    var c = D.CHAINS[it.chain];
    var r = size * 0.22;
    var pad = size * 0.035;
    ctx.save();
    // 그림자
    if (opt.shadow !== false) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = '#2c1a0c';
      rr(ctx, x + pad, y + pad * 1.9, size - pad * 2, size - pad * 2, r);
      ctx.fill();
      ctx.restore();
    }
    // 타일 바탕
    var bg = CHAIN_BG[it.chain] || ['#fff', '#eee'];
    var g = ctx.createLinearGradient(x, y, x, y + size);
    g.addColorStop(0, bg[0]);
    g.addColorStop(0.55, bg[0]);
    g.addColorStop(1, bg[1]);
    rr(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, r);
    ctx.fillStyle = g;
    ctx.fill();
    // 계보 색 띠 (위쪽) + 은은한 안쪽 광
    ctx.save();
    rr(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, r);
    ctx.clip();
    var tg = ctx.createLinearGradient(x, y + size * 0.30, x, y + size);
    tg.addColorStop(0, c.tint);
    tg.addColorStop(1, c.deep);
    ctx.globalAlpha = 0.13;
    ctx.fillStyle = tg;
    ctx.fillRect(x + pad, y + size * 0.30, size - pad * 2, size);
    var topG = ctx.createLinearGradient(x, y, x, y + size * 0.30);
    topG.addColorStop(0, c.tint);
    topG.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 0.34;
    ctx.fillStyle = topG;
    ctx.fillRect(x + pad, y + pad, size - pad * 2, size * 0.30);
    ctx.restore();
    // 테두리
    rr(ctx, x + pad, y + pad, size - pad * 2, size - pad * 2, r);
    ctx.strokeStyle = opt.selected ? '#ffd766' : 'rgba(86,56,26,.42)';
    ctx.lineWidth = Math.max(1, size * (opt.selected ? 0.055 : 0.028));
    ctx.stroke();
    if (opt.selected) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.shadowColor = '#ffcf4d';
      ctx.shadowBlur = size * 0.22;
      ctx.strokeStyle = '#ffcf4d';
      ctx.stroke();
      ctx.restore();
    }
    // 단계별 금장
    if (it.tier >= 5) {
      rr(ctx, x + pad * 2.2, y + pad * 2.2, size - pad * 4.4, size - pad * 4.4, r * 0.8);
      ctx.strokeStyle = 'rgba(214,168,72,' + (it.tier === 6 ? 0.9 : 0.55) + ')';
      ctx.lineWidth = Math.max(1, size * 0.018);
      ctx.stroke();
    }
    // 그림
    var cx = x + size / 2, cy = y + size / 2 + size * 0.012;
    var gs = size * 0.395;
    ctx.save();
    ctx.translate(cx, cy);
    if (opt.bob) ctx.translate(0, Math.sin(opt.bob) * size * 0.02);
    ctx.scale(gs, gs);
    if (it.tier === 6 && opt.glow !== false) {
      ctx.shadowColor = 'rgba(255,230,150,.9)';
      ctx.shadowBlur = 14;
    }
    var fn = GLYPH[id];
    if (fn) fn(ctx, c);
    ctx.restore();
    // 단계 배지
    var br = size * 0.145;
    var bx = x + size - pad - br * 0.92;
    var by = y + size - pad - br * 0.92;
    circ(ctx, bx, by, br);
    var bg2 = ctx.createLinearGradient(bx, by - br, bx, by + br);
    if (it.tier >= 5) { bg2.addColorStop(0, '#ffe9a0'); bg2.addColorStop(1, '#c99a24'); }
    else if (it.tier >= 3) { bg2.addColorStop(0, '#f6efdd'); bg2.addColorStop(1, '#ddc9a2'); }
    else { bg2.addColorStop(0, '#fdfaf2'); bg2.addColorStop(1, '#e6dcc6'); }
    ctx.fillStyle = bg2; ctx.fill();
    ctx.strokeStyle = it.tier >= 5 ? '#8f6a12' : 'rgba(92,62,32,.35)';
    ctx.lineWidth = Math.max(1, size * 0.016); ctx.stroke();
    ctx.fillStyle = it.tier >= 5 ? '#4a3405' : '#5a4023';
    ctx.font = '700 ' + (br * 1.25).toFixed(1) + 'px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(it.tier), bx, by + br * 0.06);
    ctx.restore();
  }

  /* ==================================================================
     생산기 · 건물 그림
     ================================================================== */
  var ICON = {};

  ICON.farm = function (ctx) {
    // 헛간
    poly(ctx, [[-0.46, 0.10], [0, -0.44], [0.46, 0.10]]);
    fill(ctx, vgrad(ctx, -0.44, 0.1, [[0, '#d06a4c'], [1, '#a2462f']]));
    ctx.strokeStyle = '#7d3222'; ctx.lineWidth = 0.03; ctx.stroke();
    rr(ctx, -0.36, 0.10, 0.72, 0.40, 0.03);
    fill(ctx, vgrad(ctx, 0.1, 0.5, [[0, '#f0dcc0'], [1, '#d9bf9c']]));
    ctx.strokeStyle = '#9c7a52'; ctx.lineWidth = 0.025; ctx.stroke();
    // 문
    rr(ctx, -0.13, 0.16, 0.26, 0.34, 0.02); fill(ctx, '#8a4e2c');
    ctx.strokeStyle = '#5f3418'; ctx.lineWidth = 0.018; ctx.stroke();
    ctx.strokeStyle = '#f2e2c8'; ctx.lineWidth = 0.02;
    ctx.beginPath(); ctx.moveTo(0, 0.16); ctx.lineTo(0, 0.50); ctx.stroke();
  };

  ICON.sawmill = function (ctx) {
    // 통나무 받침
    rr(ctx, -0.50, 0.16, 1.0, 0.18, 0.06); fill(ctx, '#a8763f');
    ctx.strokeStyle = '#744c22'; ctx.lineWidth = 0.02; ctx.stroke();
    // 톱니바퀴 톱
    circ(ctx, 0, -0.10, 0.30);
    fill(ctx, vgrad(ctx, -0.40, 0.20, [[0, '#e4eaf0'], [1, '#98a5b1']]));
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.022; ctx.stroke();
    ctx.save(); ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.035;
    for (var i = 0; i < 8; i++) {
      var a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 0.30, -0.10 + Math.sin(a) * 0.30);
      ctx.lineTo(Math.cos(a) * 0.40, -0.10 + Math.sin(a) * 0.40);
      ctx.stroke();
    }
    ctx.restore();
    circ(ctx, 0, -0.10, 0.07); fill(ctx, '#6b7884');
    // 나무 조각
    ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#f0dcb8';
    ell(ctx, 0.34, 0.36, 0.08, 0.04, 0.4); ctx.fill();
    ell(ctx, -0.36, 0.38, 0.06, 0.03, -0.3); ctx.fill();
    ctx.restore();
  };

  ICON.quarry = function (ctx) {
    poly(ctx, [[-0.50, 0.44], [-0.38, 0.06], [-0.06, -0.10], [0.30, 0.02], [0.50, 0.44]]);
    fill(ctx, vgrad(ctx, -0.10, 0.44, [[0, '#cfd8e0'], [1, '#8b98a4']]));
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.022; ctx.stroke();
    // 곡괭이
    ctx.save(); ctx.rotate(-0.35);
    rr(ctx, -0.04, -0.52, 0.08, 0.66, 0.03); fill(ctx, '#b07b46');
    ctx.strokeStyle = '#7a4f24'; ctx.lineWidth = 0.018; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.30, -0.48); ctx.quadraticCurveTo(0, -0.62, 0.30, -0.48);
    ctx.strokeStyle = '#aab6c1'; ctx.lineWidth = 0.09; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  };

  ICON.mine = function (ctx) {
    // 갱 입구
    ctx.beginPath();
    ctx.moveTo(-0.44, 0.44); ctx.lineTo(-0.44, -0.02);
    ctx.quadraticCurveTo(0, -0.48, 0.44, -0.02);
    ctx.lineTo(0.44, 0.44);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.48, 0.44, [[0, '#8d7a68'], [1, '#5f4d3e']]));
    ctx.strokeStyle = '#443528'; ctx.lineWidth = 0.025; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-0.24, 0.44); ctx.lineTo(-0.24, 0.04);
    ctx.quadraticCurveTo(0, -0.24, 0.24, 0.04);
    ctx.lineTo(0.24, 0.44);
    fill(ctx, '#241a12');
    // 지지대
    ctx.strokeStyle = '#c2985f'; ctx.lineWidth = 0.06;
    ctx.beginPath(); ctx.moveTo(-0.34, 0.44); ctx.lineTo(-0.34, 0.0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.34, 0.44); ctx.lineTo(0.34, 0.0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-0.40, 0.02); ctx.lineTo(0.40, 0.02); ctx.stroke();
    // 수레
    ctx.save(); ctx.translate(0.0, 0.30);
    rr(ctx, -0.18, -0.02, 0.36, 0.20, 0.03); fill(ctx, '#9aa5b1');
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.018; ctx.stroke();
    circ(ctx, -0.10, 0.20, 0.06); fill(ctx, '#5f6c78');
    circ(ctx, 0.10, 0.20, 0.06); fill(ctx, '#5f6c78');
    ctx.restore();
  };

  ICON.tower = function (ctx) {
    // 탑 몸통
    ctx.beginPath();
    ctx.moveTo(-0.22, 0.46); ctx.lineTo(-0.26, -0.24);
    ctx.lineTo(-0.14, -0.36); ctx.lineTo(-0.02, -0.26);
    ctx.lineTo(0.10, -0.40); ctx.lineTo(0.24, -0.24);
    ctx.lineTo(0.22, 0.46);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.40, 0.46, [[0, '#b6a6d8'], [0.5, '#8b78b8'], [1, '#5e4f88']]));
    ctx.strokeStyle = '#4a3a70'; ctx.lineWidth = 0.022; ctx.stroke();
    // 창
    ctx.fillStyle = '#ffe9a0';
    ctx.beginPath(); ctx.ellipse(0, 0.02, 0.06, 0.09, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0.28, 0.05, 0.07, 0, 0, Math.PI * 2); ctx.fill();
    // 지붕
    poly(ctx, [[-0.12, -0.42], [0, -0.62], [0.12, -0.42]]);
    fill(ctx, '#5e4f88');
    sparkle(ctx, 0, -0.10, 0.16, '#e8dcff', 0.8);
  };

  ICON.vault = function (ctx) {
    rr(ctx, -0.46, -0.36, 0.92, 0.76, 0.06);
    fill(ctx, vgrad(ctx, -0.36, 0.40, [[0, '#c6a366'], [0.5, '#9a7840'], [1, '#6d5228']]));
    ctx.strokeStyle = '#513c1a'; ctx.lineWidth = 0.025; ctx.stroke();
    circ(ctx, 0, 0.0, 0.26);
    fill(ctx, vgrad(ctx, -0.26, 0.26, [[0, '#f0dcae'], [1, '#b08f52']]));
    ctx.strokeStyle = '#513c1a'; ctx.lineWidth = 0.022; ctx.stroke();
    ctx.strokeStyle = '#6d5228'; ctx.lineWidth = 0.045;
    for (var i = 0; i < 4; i++) {
      var a = i * Math.PI / 2 + 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 0.10, Math.sin(a) * 0.10);
      ctx.lineTo(Math.cos(a) * 0.22, Math.sin(a) * 0.22);
      ctx.stroke();
    }
    ctx.fillStyle = '#8f6a12';
    for (var k = 0; k < 4; k++) {
      circ(ctx, -0.36 + k * 0.24, -0.30, 0.028); ctx.fill();
      circ(ctx, -0.36 + k * 0.24, 0.34, 0.028); ctx.fill();
    }
  };

  ICON.spring = function (ctx) {
    ell(ctx, 0, 0.20, 0.46, 0.20);
    fill(ctx, vgrad(ctx, 0.0, 0.40, [[0, '#8fd8ea'], [1, '#3d86ad']]));
    ctx.strokeStyle = '#2c6485'; ctx.lineWidth = 0.022; ctx.stroke();
    // 물줄기
    ctx.save(); ctx.strokeStyle = '#bfeef8'; ctx.lineWidth = 0.06; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0.14); ctx.quadraticCurveTo(-0.06, -0.20, 0.02, -0.52); ctx.stroke();
    ctx.restore();
    // 잎
    ctx.fillStyle = '#6fae57';
    ell(ctx, -0.36, -0.06, 0.16, 0.07, -0.5); ctx.fill();
    ell(ctx, 0.34, -0.02, 0.14, 0.06, 0.5); ctx.fill();
    sparkle(ctx, 0.16, -0.36, 0.08, '#eafcff', 0.8);
  };

  ICON.vein = function (ctx) {
    poly(ctx, [[-0.52, 0.44], [-0.24, -0.30], [0.04, -0.52], [0.34, -0.20], [0.52, 0.44]]);
    fill(ctx, vgrad(ctx, -0.52, 0.44, [[0, '#c8d3dc'], [0.45, '#8fa1b0'], [1, '#5a6a78']]));
    ctx.strokeStyle = '#45525e'; ctx.lineWidth = 0.024; ctx.stroke();
    ctx.save(); ctx.strokeStyle = '#e8f2f8'; ctx.lineWidth = 0.035; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-0.10, -0.40); ctx.lineTo(0.02, -0.08); ctx.lineTo(-0.16, 0.18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.16, -0.24); ctx.lineTo(0.28, 0.06); ctx.stroke();
    ctx.restore();
    sparkle(ctx, 0.0, -0.30, 0.10, '#ffffff', 0.9);
  };

  ICON.crystal = function (ctx) {
    crystal(ctx, -0.24, 0.14, 0.22, 0.56, -0.25, '#6f8fdc', '#c8dcff');
    crystal(ctx, 0.24, 0.18, 0.20, 0.44, 0.28, '#5a76c8', '#b9ceff');
    crystal(ctx, 0.0, -0.02, 0.28, 0.82, 0, '#7c9ce8', '#e0ebff');
  };

  ICON.frost = function (ctx) {
    ctx.save();
    ctx.strokeStyle = '#cbe9ff'; ctx.lineWidth = 0.05; ctx.lineCap = 'round';
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * 0.44, Math.sin(a) * 0.44);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 0.24, Math.sin(a) * 0.24);
      ctx.lineTo(Math.cos(a + 0.6) * 0.36, Math.sin(a + 0.6) * 0.36);
      ctx.moveTo(Math.cos(a) * 0.24, Math.sin(a) * 0.24);
      ctx.lineTo(Math.cos(a - 0.6) * 0.36, Math.sin(a - 0.6) * 0.36);
      ctx.stroke();
    }
    ctx.restore();
    circ(ctx, 0, 0, 0.11); fill(ctx, '#ffffff');
  };

  ICON.altar = function (ctx) {
    // 제단
    rr(ctx, -0.34, 0.20, 0.68, 0.20, 0.04); fill(ctx, '#dfe6ee');
    ctx.strokeStyle = '#9aa7b3'; ctx.lineWidth = 0.02; ctx.stroke();
    rr(ctx, -0.26, 0.02, 0.52, 0.18, 0.03); fill(ctx, '#eef3f8');
    ctx.strokeStyle = '#9aa7b3'; ctx.lineWidth = 0.018; ctx.stroke();
    // 빛기둥
    ctx.save();
    var g = ctx.createLinearGradient(0, -0.56, 0, 0.06);
    g.addColorStop(0, 'rgba(255,244,200,0)');
    g.addColorStop(1, 'rgba(255,236,160,.85)');
    ctx.fillStyle = g;
    poly(ctx, [[-0.20, 0.02], [0.20, 0.02], [0.10, -0.56], [-0.10, -0.56]]);
    ctx.fill();
    ctx.restore();
    circ(ctx, 0, -0.10, 0.10); fill(ctx, '#fffbe0');
    sparkle(ctx, 0, -0.44, 0.14, '#fff9d8', 0.95);
  };

  /* 건물 전용 */
  ICON.keep = function (ctx) {
    rr(ctx, -0.46, -0.10, 0.92, 0.56, 0.03);
    fill(ctx, vgrad(ctx, -0.10, 0.46, [[0, '#d5dde5'], [1, '#93a2ae']]));
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.022; ctx.stroke();
    // 성가퀴
    for (var i = 0; i < 5; i++) {
      rr(ctx, -0.46 + i * 0.20, -0.22, 0.13, 0.14, 0.01);
      fill(ctx, '#c3ced8'); ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.016; ctx.stroke();
    }
    // 중앙 탑
    rr(ctx, -0.14, -0.44, 0.28, 0.36, 0.02);
    fill(ctx, vgrad(ctx, -0.44, -0.08, [[0, '#e0e8ef'], [1, '#a9b6c1']]));
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.02; ctx.stroke();
    poly(ctx, [[-0.20, -0.44], [0, -0.64], [0.20, -0.44]]);
    fill(ctx, '#c2453f');
    ctx.strokeStyle = '#8f2d2a'; ctx.lineWidth = 0.018; ctx.stroke();
    // 깃발
    ctx.strokeStyle = '#5c4326'; ctx.lineWidth = 0.02;
    ctx.beginPath(); ctx.moveTo(0, -0.62); ctx.lineTo(0, -0.76); ctx.stroke();
    poly(ctx, [[0, -0.76], [0.16, -0.70], [0, -0.64]]); fill(ctx, '#e8b451');
    // 문
    ctx.beginPath();
    ctx.moveTo(-0.09, 0.46); ctx.lineTo(-0.09, 0.18);
    ctx.quadraticCurveTo(0, 0.04, 0.09, 0.18);
    ctx.lineTo(0.09, 0.46);
    fill(ctx, '#6b4a2a');
  };

  ICON.house = function (ctx) {
    rr(ctx, -0.34, 0.02, 0.68, 0.44, 0.03);
    fill(ctx, vgrad(ctx, 0.02, 0.46, [[0, '#f2e2c6'], [1, '#d9c0a0']]));
    ctx.strokeStyle = '#9c7a52'; ctx.lineWidth = 0.022; ctx.stroke();
    poly(ctx, [[-0.44, 0.04], [0, -0.38], [0.44, 0.04]]);
    fill(ctx, vgrad(ctx, -0.38, 0.04, [[0, '#c2604a'], [1, '#94412f']]));
    ctx.strokeStyle = '#7d3222'; ctx.lineWidth = 0.022; ctx.stroke();
    rr(ctx, -0.08, 0.18, 0.16, 0.28, 0.02); fill(ctx, '#8a5b34');
    ctx.strokeStyle = '#5f3a18'; ctx.lineWidth = 0.016; ctx.stroke();
    // 창
    rr(ctx, 0.16, 0.10, 0.12, 0.12, 0.02); fill(ctx, '#ffe9a0');
    ctx.strokeStyle = '#8a6a35'; ctx.lineWidth = 0.016; ctx.stroke();
    // 굴뚝
    rr(ctx, 0.16, -0.34, 0.10, 0.18, 0.01); fill(ctx, '#b0885c');
    ctx.strokeStyle = '#7d5a33'; ctx.lineWidth = 0.014; ctx.stroke();
  };

  ICON.wall = function (ctx) {
    for (var row = 0; row < 3; row++) {
      for (var col = 0; col < 3; col++) {
        var x = -0.48 + col * 0.32 + (row % 2 ? 0.14 : 0);
        var y = 0.34 - row * 0.22;
        rr(ctx, x, y - 0.18, 0.30, 0.20, 0.02);
        fill(ctx, vgrad(ctx, y - 0.18, y + 0.02, [[0, '#c8d2db'], [1, '#93a2ae']]));
        ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.014; ctx.stroke();
      }
    }
    // 깃발
    ctx.strokeStyle = '#6b4a2a'; ctx.lineWidth = 0.025;
    ctx.beginPath(); ctx.moveTo(-0.34, 0.36); ctx.lineTo(-0.34, -0.10); ctx.stroke();
    poly(ctx, [[-0.34, -0.10], [-0.06, -0.02], [-0.34, 0.06]]); fill(ctx, '#c2453f');
  };

  ICON.smithy = function (ctx) {
    rr(ctx, -0.40, 0.04, 0.80, 0.42, 0.03);
    fill(ctx, vgrad(ctx, 0.04, 0.46, [[0, '#a88b6a'], [1, '#7a6046']]));
    ctx.strokeStyle = '#5b452f'; ctx.lineWidth = 0.022; ctx.stroke();
    poly(ctx, [[-0.48, 0.06], [0, -0.34], [0.48, 0.06]]);
    fill(ctx, '#6a5443');
    ctx.strokeStyle = '#4a382a'; ctx.lineWidth = 0.02; ctx.stroke();
    // 모루
    poly(ctx, [[-0.26, 0.34], [-0.18, 0.16], [0.18, 0.16], [0.26, 0.34]]);
    fill(ctx, '#5a6672');
    ctx.strokeStyle = '#39424c'; ctx.lineWidth = 0.018; ctx.stroke();
    // 불꽃
    ctx.save();
    var g = ctx.createRadialGradient(0.16, 0.00, 0.02, 0.16, 0.00, 0.24);
    g.addColorStop(0, 'rgba(255,220,120,.95)');
    g.addColorStop(1, 'rgba(255,140,40,0)');
    ctx.fillStyle = g; circ(ctx, 0.16, 0, 0.24); ctx.fill();
    ctx.restore();
  };

  ICON.market = function (ctx) {
    // 차양
    for (var i = 0; i < 4; i++) {
      poly(ctx, [[-0.48 + i * 0.24, -0.10], [-0.24 + i * 0.24, -0.10], [-0.24 + i * 0.24, 0.04], [-0.48 + i * 0.24, 0.04]]);
      fill(ctx, i % 2 ? '#f2e2c6' : '#c2604a');
    }
    ctx.strokeStyle = '#8f2d2a'; ctx.lineWidth = 0.016; ctx.stroke();
    // 카운터
    rr(ctx, -0.46, 0.16, 0.92, 0.28, 0.02);
    fill(ctx, vgrad(ctx, 0.16, 0.44, [[0, '#c2985f'], [1, '#8f6a3c']]));
    ctx.strokeStyle = '#6b4a28'; ctx.lineWidth = 0.018; ctx.stroke();
    // 기둥
    ctx.strokeStyle = '#8f6a3c'; ctx.lineWidth = 0.05;
    ctx.beginPath(); ctx.moveTo(-0.42, -0.10); ctx.lineTo(-0.42, 0.44); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0.42, -0.10); ctx.lineTo(0.42, 0.44); ctx.stroke();
    // 과일
    ctx.fillStyle = '#d4674a'; circ(ctx, -0.16, 0.10, 0.06); ctx.fill();
    ctx.fillStyle = '#e0b13c'; circ(ctx, 0.02, 0.10, 0.06); ctx.fill();
    ctx.fillStyle = '#7fb35a'; circ(ctx, 0.20, 0.10, 0.06); ctx.fill();
  };

  ICON.warehouse = function (ctx) {
    rr(ctx, -0.46, -0.06, 0.92, 0.52, 0.03);
    fill(ctx, vgrad(ctx, -0.06, 0.46, [[0, '#c9a06a'], [1, '#96703f']]));
    ctx.strokeStyle = '#6b4a24'; ctx.lineWidth = 0.022; ctx.stroke();
    poly(ctx, [[-0.52, -0.04], [0, -0.42], [0.52, -0.04]]);
    fill(ctx, '#8a6440');
    ctx.strokeStyle = '#5f4326'; ctx.lineWidth = 0.02; ctx.stroke();
    // 짐칸
    rr(ctx, -0.24, 0.10, 0.48, 0.36, 0.02);
    fill(ctx, '#6b4a28');
    ctx.strokeStyle = '#4a3218'; ctx.lineWidth = 0.016; ctx.stroke();
    ctx.strokeStyle = '#c2985f'; ctx.lineWidth = 0.02;
    ctx.beginPath();
    ctx.moveTo(-0.24, 0.10); ctx.lineTo(0.24, 0.46);
    ctx.moveTo(0.24, 0.10); ctx.lineTo(-0.24, 0.46);
    ctx.stroke();
  };

  ICON.lab = function (ctx) {
    // 둥근 지붕
    ctx.beginPath();
    ctx.moveTo(-0.36, 0.10);
    ctx.quadraticCurveTo(0, -0.56, 0.36, 0.10);
    ctx.closePath();
    fill(ctx, vgrad(ctx, -0.56, 0.1, [[0, '#b8a6d8'], [1, '#7f6aae']]));
    ctx.strokeStyle = '#5e4f88'; ctx.lineWidth = 0.022; ctx.stroke();
    rr(ctx, -0.42, 0.10, 0.84, 0.36, 0.03);
    fill(ctx, '#e8e2f4');
    ctx.strokeStyle = '#9a8cc0'; ctx.lineWidth = 0.02; ctx.stroke();
    // 플라스크
    poly(ctx, [[-0.06, -0.06], [0.06, -0.06], [0.12, 0.22], [-0.12, 0.22]]);
    fill(ctx, '#8fd8c8');
    ctx.strokeStyle = '#4f9d8c'; ctx.lineWidth = 0.016; ctx.stroke();
    ctx.fillStyle = '#c9a4f0';
    circ(ctx, 0.24, 0.24, 0.07); ctx.fill();
    ctx.fillStyle = '#f0c14b';
    circ(ctx, -0.26, 0.26, 0.06); ctx.fill();
    sparkle(ctx, 0.16, -0.36, 0.09, '#f0e6ff', 0.85);
  };

  function drawIcon(ctx, art, x, y, size, opt) {
    var fn = ICON[art];
    if (!fn) return;
    ctx.save();
    ctx.translate(x + size / 2, y + size / 2);
    ctx.scale(size / 1.4, size / 1.4);
    if (opt && opt.glow) {
      ctx.shadowColor = 'rgba(255,220,140,.8)';
      ctx.shadowBlur = 10;
    }
    fn(ctx);
    ctx.restore();
  }

  /* ==================================================================
     지도 풍경
     ================================================================== */
  function drawMap(ctx, W, H, state, t) {
    // 양피지 바탕
    var g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#f4e6c9');
    g.addColorStop(0.5, '#ecd9b4');
    g.addColorStop(1, '#e0c79c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 종이 결
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#8a6a3c';
    for (var i = 0; i < 26; i++) {
      var yy = (i / 26) * H;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.bezierCurveTo(W * 0.3, yy + 6, W * 0.7, yy - 6, W, yy + 2);
      ctx.stroke();
    }
    ctx.restore();

    // 바다/여백
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.strokeStyle = '#2f6e8f';
    ctx.lineWidth = 1;
    for (var k = 0; k < 7; k++) {
      var x = 8 + k * 3;
      ctx.beginPath();
      ctx.moveTo(x, H * 0.12); ctx.lineTo(x + 14, H * 0.12); ctx.stroke();
    }
    ctx.restore();

    var nodes = mapNodes(W, H);
    var unlocked = (state && state.regions) || ['meadow'];
    nodes.forEach(function (nd) { nd.open = unlocked.indexOf(nd.id) >= 0; });
    // 길
    ctx.save();
    ctx.strokeStyle = 'rgba(120,88,48,.45)';
    ctx.lineWidth = Math.max(2, W * 0.008);
    ctx.setLineDash([W * 0.018, W * 0.016]);
    for (var n = 0; n < nodes.length - 1; n++) {
      ctx.beginPath();
      ctx.moveTo(nodes[n].x, nodes[n].y);
      var mx = (nodes[n].x + nodes[n + 1].x) / 2;
      var my = (nodes[n].y + nodes[n + 1].y) / 2 - H * 0.06;
      ctx.quadraticCurveTo(mx, my, nodes[n + 1].x, nodes[n + 1].y);
      ctx.stroke();
    }
    ctx.restore();

    // 지역
    nodes.forEach(function (nd, idx) {
      drawRegionNode(ctx, nd, idx, W, H, t);
    });
  }

  function mapNodes(W, H) {
    return [
      { id: 'meadow', x: W * 0.26, y: H * 0.66 },
      { id: 'forest', x: W * 0.64, y: H * 0.56 },
      { id: 'mountain', x: W * 0.30, y: H * 0.32 },
      { id: 'valley', x: W * 0.70, y: H * 0.28 },
      { id: 'ice', x: W * 0.40, y: H * 0.10 },
      { id: 'sky', x: W * 0.80, y: H * 0.08 }
    ];
  }

  function drawRegionNode(ctx, nd, idx, W, H, t) {
    var r = Math.max(26, W * 0.085);
    var open = nd.open;
    ctx.save();
    ctx.translate(nd.x, nd.y);
    // 받침 그림자
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#4a3218';
    ell(ctx, 0, r * 0.72, r * 0.95, r * 0.30);
    ctx.fill();
    ctx.restore();

    // 지역 바닥
    circ(ctx, 0, 0, r);
    if (open) {
      fill(ctx, vgrad(ctx, -r, r, [[0, '#a8d48a'], [1, '#6fa34e']]));
      ctx.strokeStyle = '#4e7a34'; ctx.lineWidth = Math.max(1.5, r * 0.05); ctx.stroke();
    } else {
      fill(ctx, vgrad(ctx, -r, r, [[0, '#c9bda6'], [1, '#9c8f79']]));
      ctx.strokeStyle = '#7d725e'; ctx.lineWidth = Math.max(1.5, r * 0.05); ctx.stroke();
      ctx.save(); ctx.globalAlpha = 0.35;
      ctx.fillStyle = '#f3ead8';
      ell(ctx, 0, 0, r * 0.9, r * 0.9); ctx.fill();
      ctx.restore();
    }
    // 지역 그림
    ctx.save();
    ctx.scale(r / 0.9, r / 0.9);
    if (nd.id === 'meadow') { ICON.keep(ctx); }
    else if (nd.id === 'forest') { tree(ctx, -0.30, 0.10, 0.5); tree(ctx, 0.24, 0.02, 0.62); }
    else if (nd.id === 'mountain') { mountain(ctx); }
    else if (nd.id === 'valley') { crystal(ctx, -0.22, 0.10, 0.22, 0.6, -0.2, '#6f8fdc', '#c8dcff'); crystal(ctx, 0.2, 0.06, 0.26, 0.8, 0.16, '#7c9ce8', '#e0ebff'); }
    else if (nd.id === 'ice') { ICON.frost(ctx); }
    else { ICON.altar(ctx); }
    ctx.restore();

    // 잠김 자물쇠
    if (!open) {
      ctx.save();
      var lr = r * 0.30;
      ctx.translate(r * 0.66, r * 0.66);
      ctx.fillStyle = 'rgba(58,42,24,.92)';
      circ(ctx, 0, 0, lr); ctx.fill();
      ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = lr * 0.16; ctx.stroke();
      ctx.fillStyle = '#e8dcc4';
      rr(ctx, -lr * 0.44, -lr * 0.06, lr * 0.88, lr * 0.62, lr * 0.14); ctx.fill();
      ctx.strokeStyle = '#e8dcc4'; ctx.lineWidth = lr * 0.2;
      ctx.beginPath(); ctx.arc(0, -lr * 0.10, lr * 0.3, Math.PI, 0); ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // 이름표
    var name = D.REGIONS[idx] ? D.REGIONS[idx].name : '';
    ctx.save();
    ctx.font = '700 ' + Math.max(9, W * 0.030).toFixed(1) + 'px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    var tw = ctx.measureText(name).width + W * 0.035;
    var ty = nd.y + r * 1.06;
    rr(ctx, nd.x - tw / 2, ty - W * 0.022, tw, W * 0.044, W * 0.022);
    ctx.fillStyle = open ? 'rgba(60,90,44,.82)' : 'rgba(74,64,48,.72)';
    ctx.fill();
    ctx.fillStyle = '#fdf6e4';
    ctx.fillText(name, nd.x, ty);
    ctx.restore();
  }

  function tree(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y); ctx.scale(s, s);
    ctx.fillStyle = '#7a5a34';
    rr(ctx, -0.05, 0.0, 0.10, 0.36, 0.03); ctx.fill();
    ctx.fillStyle = '#4f8a3c';
    circ(ctx, 0, -0.12, 0.26); ctx.fill();
    ctx.fillStyle = '#63a34a';
    circ(ctx, -0.10, -0.20, 0.18); ctx.fill();
    circ(ctx, 0.12, -0.16, 0.16); ctx.fill();
    ctx.restore();
  }

  function mountain(ctx) {
    poly(ctx, [[-0.54, 0.36], [-0.18, -0.34], [0.10, 0.10], [0.30, -0.16], [0.56, 0.36]]);
    fill(ctx, vgrad(ctx, -0.34, 0.36, [[0, '#dbe3ea'], [1, '#8d9aa6']]));
    ctx.strokeStyle = '#5f6c78'; ctx.lineWidth = 0.03; ctx.stroke();
    poly(ctx, [[-0.18, -0.34], [-0.06, -0.12], [-0.30, -0.12]]);
    fill(ctx, '#ffffff');
    poly(ctx, [[0.30, -0.16], [0.40, 0.02], [0.20, 0.02]]);
    fill(ctx, '#ffffff');
  }

  global.MK = global.MK || {};
  global.MK.Art = {
    drawTile: drawTile,
    drawIcon: drawIcon,
    drawMap: drawMap,
    mapNodes: mapNodes,
    rr: rr, poly: poly, circ: circ, ell: ell,
    vgrad: vgrad, sparkle: sparkle, lighten: lighten, darken: darken,
    GLYPH: GLYPH, ICON: ICON
  };
})(window);

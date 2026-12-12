/* =====================================================================
   수박 합치기 — 과일 그림
   ---------------------------------------------------------------------
   11단계 과일을 캔버스 벡터로 그려 두고(고해상도 오프스크린 스프라이트)
   게임에서는 확대/축소만 해서 쓴다. 색은 진하고 광택이 살아 있게,
   줄기·잎·씨앗·그물무늬까지 과일마다 다르게 그려 한눈에 구분되게 했다.
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};

  /* ---------------------------------------------------------- 기본 정보 */
  var LIST = [
    null,
    { name: '체리',     en: 'Cherry',     r: 18.0 },
    { name: '딸기',     en: 'Strawberry', r: 23.0 },
    { name: '포도',     en: 'Grape',      r: 29.0 },
    { name: '귤',       en: 'Tangerine',  r: 36.0 },
    { name: '감',       en: 'Persimmon',  r: 43.0 },
    { name: '사과',     en: 'Apple',      r: 52.0 },
    { name: '배',       en: 'Pear',       r: 60.0 },
    { name: '복숭아',   en: 'Peach',      r: 68.0 },
    { name: '파인애플', en: 'Pineapple',  r: 78.0 },
    { name: '멜론',     en: 'Melon',      r: 89.0 },
    { name: '수박',     en: 'Watermelon', r: 101.0 }
  ];

  var C = {
    1:  { light: '#FF7383', base: '#DD0A28', dark: '#8A061A', edge: '#640412' },
    2:  { light: '#FF7783', base: '#DF1B31', dark: '#940D1D', edge: '#720813' },
    3:  { light: '#B77BEF', base: '#6C24B4', dark: '#360C64', edge: '#28074E' },
    4:  { light: '#FFC246', base: '#FF7A00', dark: '#C25300', edge: '#9C4000' },
    5:  { light: '#FFA23F', base: '#EE580F', dark: '#A83502', edge: '#852600' },
    6:  { light: '#FF6E5E', base: '#DA1A2C', dark: '#970B1B', edge: '#770614' },
    7:  { light: '#EAF56B', base: '#BFD02F', dark: '#7F9018', edge: '#667414' },
    8:  { light: '#FFC4AE', base: '#FF7387', dark: '#CE3F5B', edge: '#A82E47' },
    9:  { light: '#FFDF62', base: '#F2AE05', dark: '#B87300', edge: '#955C00' },
    10: { light: '#8FEBA9', base: '#2FAA57', dark: '#14713A', edge: '#0C562B' },
    11: { light: '#57CE7A', base: '#1E9B42', dark: '#085C24', edge: '#05461B' }
  };

  /* ---------------------------------------------------------- 작은 도구 */
  function rnd(seed) {
    var s = seed * 9301 + 49297;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  function bodyPath(ctx, R) {
    ctx.beginPath();
    ctx.arc(0, 0, R, 0, Math.PI * 2);
  }

  function sphere(ctx, R, c, shift) {
    var sx = shift ? shift[0] : 0, sy = shift ? shift[1] : 0;
    var g = ctx.createRadialGradient(
      -R * 0.34, -R * 0.42, R * 0.05,
      sx, sy, R * 1.08
    );
    g.addColorStop(0, c.light);
    g.addColorStop(0.30, c.base);
    g.addColorStop(0.72, c.base);
    g.addColorStop(0.93, c.dark);
    g.addColorStop(1, c.edge);
    bodyPath(ctx, R);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* 아래쪽 반사광 + 윗면 광택 */
  function shine(ctx, R, strength) {
    var s = strength == null ? 1 : strength;

    ctx.save();
    bodyPath(ctx, R);
    ctx.clip();

    // 바닥 반사광
    var bg = ctx.createRadialGradient(R * 0.16, R * 0.78, R * 0.04, R * 0.1, R * 0.72, R * 0.78);
    bg.addColorStop(0, 'rgba(255,255,255,' + (0.20 * s) + ')');
    bg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(R * 0.1, R * 0.72, R * 0.78, 0, Math.PI * 2);
    ctx.fill();

    // 오른쪽 가장자리 어둠
    var eg = ctx.createLinearGradient(R * 0.2, 0, R, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(30,10,4,' + (0.22 * s) + ')');
    ctx.fillStyle = eg;
    ctx.fillRect(R * 0.2, -R, R, R * 2);

    // 윗면 큰 광택
    ctx.save();
    ctx.translate(-R * 0.32, -R * 0.44);
    ctx.rotate(-0.42);
    ctx.scale(1, 0.66);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.54);
    hg.addColorStop(0, 'rgba(255,255,255,' + (0.62 * s) + ')');
    hg.addColorStop(0.42, 'rgba(255,255,255,' + (0.20 * s) + ')');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.restore();

    // 또렷한 점 광택
    ctx.beginPath();
    ctx.ellipse(-R * 0.36, -R * 0.46, R * 0.115, R * 0.078, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.9 * s) + ')';
    ctx.fill();

    ctx.restore();
  }

  function outline(ctx, R, c, w) {
    bodyPath(ctx, R);
    ctx.strokeStyle = 'rgba(40,16,8,' + (w ? 0.44 : 0.38) + ')';
    ctx.lineWidth = R * (w || 0.036);
    ctx.stroke();
  }

  /* 줄기 */
  function stem(ctx, R, x, y, len, w, color, curve) {
    var c1 = color || '#6B4A2A';
    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = c1;
    ctx.lineWidth = R * (w || 0.055);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + (curve ? curve[0] : R * 0.06), y - len * 0.55, x + (curve ? curve[1] : R * 0.02), y - len);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255,255,255,.28)';
    ctx.lineWidth = R * (w || 0.055) * 0.34;
    ctx.beginPath();
    ctx.moveTo(x - R * 0.012, y - R * 0.01);
    ctx.quadraticCurveTo(x + (curve ? curve[0] : R * 0.06) - R * 0.014, y - len * 0.55, x + (curve ? curve[1] : R * 0.02) - R * 0.01, y - len * 0.95);
    ctx.stroke();
    ctx.restore();
  }

  /* 잎 (타원 + 잎맥) */
  function leaf(ctx, R, x, y, len, wid, ang, color) {
    var col = color || '#3E9E4C';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    var g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, col);
    g.addColorStop(0.55, '#57B863');
    g.addColorStop(1, '#8BD98C');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,70,30,.35)';
    ctx.lineWidth = R * 0.014;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(len * 0.06, 0);
    ctx.quadraticCurveTo(len * 0.5, wid * 0.12, len * 0.94, 0);
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.lineWidth = R * 0.016;
    ctx.stroke();
    ctx.restore();
  }

  /* 꼭지 부분 그늘 */
  function topDimple(ctx, R, x, y, w) {
    ctx.beginPath();
    ctx.ellipse(x, y, R * (w || 0.1), R * (w || 0.1) * 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,18,8,.30)';
    ctx.fill();
  }

  /* ---------------------------------------------------------- 1 체리 */
  function cherry(ctx, R, c) {
    // 두 갈래 줄기 (체리의 상징)
    stem(ctx, R, R * 0.04, -R * 0.88, R * 0.64, 0.062, '#5E3A20', [-R * 0.16, -R * 0.12]);
    stem(ctx, R, R * 0.04, -R * 0.88, R * 0.56, 0.052, '#6E4627', [R * 0.30, R * 0.42]);
    leaf(ctx, R, R * 0.18, -R * 1.38, R * 0.62, R * 0.19, -0.52);
    leaf(ctx, R, -R * 0.02, -R * 1.26, R * 0.44, R * 0.14, -2.45, '#4EAA5C');

    sphere(ctx, R, c);
    // 살짝 갈라진 홈
    ctx.save();
    bodyPath(ctx, R); ctx.clip();
    ctx.beginPath();
    ctx.moveTo(R * 0.06, R * 0.1);
    ctx.quadraticCurveTo(R * 0.16, R * 0.6, R * 0.04, R * 0.98);
    ctx.strokeStyle = 'rgba(90,10,26,.30)';
    ctx.lineWidth = R * 0.06;
    ctx.stroke();
    ctx.restore();

    shine(ctx, R);
    outline(ctx, R, c);
    topDimple(ctx, R, 0, -R * 0.9, 0.09);
  }

  /* ---------------------------------------------------------- 2 딸기 */
  function strawberry(ctx, R, c) {
    var body = new Path2D();
    body.moveTo(-R * 0.98, -R * 0.10);
    body.bezierCurveTo(-R * 1.0, R * 0.44, -R * 0.52, R * 0.96, 0, R * 1.0);
    body.bezierCurveTo(R * 0.52, R * 0.96, R * 1.0, R * 0.44, R * 0.98, -R * 0.10);
    body.bezierCurveTo(R * 0.94, -R * 0.78, R * 0.52, -R * 0.94, 0, -R * 0.94);
    body.bezierCurveTo(-R * 0.52, -R * 0.94, -R * 0.94, -R * 0.78, -R * 0.98, -R * 0.10);
    body.closePath();

    var g = ctx.createRadialGradient(-R * 0.3, -R * 0.42, R * 0.05, 0, R * 0.1, R * 1.1);
    g.addColorStop(0, c.light);
    g.addColorStop(0.34, c.base);
    g.addColorStop(0.86, c.dark);
    g.addColorStop(1, c.edge);
    ctx.fillStyle = g;
    ctx.fill(body);

    // 씨앗
    ctx.save();
    ctx.clip(body);
    var rows = [
      { y: -0.52, n: 3, w: 0.44 },
      { y: -0.20, n: 4, w: 0.60 },
      { y: 0.14, n: 4, w: 0.62 },
      { y: 0.46, n: 3, w: 0.48 },
      { y: 0.72, n: 2, w: 0.26 }
    ];
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      for (var j = 0; j < row.n; j++) {
        var x = (row.n === 1 ? 0 : (-row.w + (2 * row.w) * j / (row.n - 1))) * R;
        var y = row.y * R + (j % 2 ? R * 0.02 : 0);
        ctx.beginPath();
        ctx.ellipse(x, y, R * 0.045, R * 0.068, 0.18, 0, Math.PI * 2);
        ctx.fillStyle = '#FFE9A6';
        ctx.fill();
        ctx.strokeStyle = 'rgba(140,20,36,.55)';
        ctx.lineWidth = R * 0.012;
        ctx.stroke();
      }
    }
    // 오른쪽 그늘
    var eg = ctx.createLinearGradient(R * 0.25, 0, R, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(70,6,18,.30)');
    ctx.fillStyle = eg;
    ctx.fillRect(R * 0.25, -R, R, R * 2);

    // 윗면 광택
    ctx.save();
    ctx.translate(-R * 0.34, -R * 0.44);
    ctx.rotate(-0.4);
    ctx.scale(1, 0.62);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.5);
    hg.addColorStop(0, 'rgba(255,255,255,.82)');
    hg.addColorStop(0.5, 'rgba(255,255,255,.28)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath(); ctx.arc(0, 0, R * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = hg; ctx.fill();
    ctx.restore();
    ctx.restore();

    ctx.lineWidth = R * 0.036;
    ctx.strokeStyle = 'rgba(40,10,14,.42)';
    ctx.stroke(body);

    // 꽃받침
    for (var k = 0; k < 5; k++) {
      var ang = -Math.PI / 2 + (k - 2) * 0.52;
      leaf(ctx, R, Math.cos(ang + Math.PI / 2) * R * 0.06, -R * 0.88 + Math.sin(ang + Math.PI / 2) * R * 0.02,
        R * 0.42, R * 0.14, ang + Math.PI / 2, '#2F9647');
    }
    stem(ctx, R, 0, -R * 0.92, R * 0.22, 0.05, '#4C8A38');
    topDimple(ctx, R, 0, -R * 0.9, 0.07);
  }

  /* ---------------------------------------------------------- 3 포도 */
  function grape(ctx, R, c) {
    leaf(ctx, R, -R * 0.1, -R * 0.82, R * 0.5, R * 0.2, -0.9, '#389346');
    stem(ctx, R, 0, -R * 0.88, R * 0.3, 0.05, '#6A4526');

    var pts = [
      [-0.38, -0.42], [0.02, -0.50], [0.40, -0.40],
      [-0.58, -0.06], [-0.18, -0.10], [0.22, -0.10], [0.60, -0.04],
      [-0.40, 0.30], [0.00, 0.28], [0.40, 0.30],
      [-0.20, 0.62], [0.20, 0.62],
      [0.00, 0.84]
    ];
    var rr = R * 0.33;
    for (var i = 0; i < pts.length; i++) {
      var x = pts[i][0] * R, y = pts[i][1] * R;
      var g = ctx.createRadialGradient(x - rr * 0.4, y - rr * 0.45, rr * 0.08, x, y, rr * 1.15);
      g.addColorStop(0, '#C79BF0');
      g.addColorStop(0.30, '#8C46D6');
      g.addColorStop(0.72, c.base);
      g.addColorStop(1, c.edge);
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(36,10,64,.40)';
      ctx.lineWidth = R * 0.022;
      ctx.stroke();

      ctx.beginPath();
      ctx.ellipse(x - rr * 0.34, y - rr * 0.42, rr * 0.22, rr * 0.14, -0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.55)';
      ctx.fill();
    }
    // 송이 전체 밝은 테두리
    ctx.beginPath();
    ctx.arc(0, R * 0.1, R * 0.98, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,.12)';
    ctx.lineWidth = R * 0.03;
    ctx.stroke();
  }

  /* ---------------------------------------------------------- 4 귤 */
  function tangerine(ctx, R, c) {
    sphere(ctx, R, c);

    ctx.save();
    bodyPath(ctx, R); ctx.clip();
    var rand = rnd(41);
    for (var i = 0; i < 120; i++) {
      var a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R * 0.94;
      var x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      ctx.beginPath();
      ctx.arc(x, y, R * (0.012 + rand() * 0.016), 0, Math.PI * 2);
      ctx.fillStyle = rand() > 0.4 ? 'rgba(150,54,0,.22)' : 'rgba(255,214,130,.30)';
      ctx.fill();
    }
    // 꼭지에서 퍼지는 껍질 결
    for (var s2 = 0; s2 < 9; s2++) {
      var ang = (s2 / 9) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * R * 0.06, -R * 0.9 + Math.sin(ang) * R * 0.05);
      ctx.quadraticCurveTo(Math.cos(ang) * R * 0.45, -R * 0.9 + Math.sin(ang) * R * 0.55 + R * 0.55,
        Math.cos(ang) * R * 0.9, R * Math.sin(ang) * 0.9 + R * 0.1);
      ctx.strokeStyle = 'rgba(160,66,0,.13)';
      ctx.lineWidth = R * 0.02;
      ctx.stroke();
    }
    ctx.restore();

    shine(ctx, R, 1.05);
    outline(ctx, R, c);

    stem(ctx, R, 0, -R * 0.9, R * 0.15, 0.05, '#6F6A2A');
    leaf(ctx, R, R * 0.05, -R * 0.92, R * 0.56, R * 0.19, -0.38, '#2F8F4E');
    topDimple(ctx, R, 0, -R * 0.9, 0.07);
  }

  /* ---------------------------------------------------------- 5 감 */
  function persimmon(ctx, R, c) {
    sphere(ctx, R, c);

    ctx.save();
    bodyPath(ctx, R); ctx.clip();
    // 살짝 세로 결
    for (var i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(i * R * 0.3, -R * 0.6);
      ctx.quadraticCurveTo(i * R * 0.36, 0, i * R * 0.26, R * 0.8);
      ctx.strokeStyle = 'rgba(255,200,140,.13)';
      ctx.lineWidth = R * 0.05;
      ctx.stroke();
    }
    ctx.restore();

    shine(ctx, R, 0.95);
    outline(ctx, R, c);

    // 꽃받침 네 장 (꼭대기에 납작하게 붙은 모양)
    ctx.save();
    ctx.translate(0, -R * 0.66);
    for (var k = 0; k < 4; k++) {
      ctx.save();
      ctx.rotate(k * Math.PI * 0.5 + 0.1);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(R * 0.22, -R * 0.26, R * 0.56, -R * 0.02);
      ctx.quadraticCurveTo(R * 0.22, R * 0.14, 0, R * 0.05);
      ctx.closePath();
      var gl = ctx.createLinearGradient(0, 0, R * 0.56, 0);
      gl.addColorStop(0, '#66722F');
      gl.addColorStop(1, '#96A34A');
      ctx.fillStyle = gl;
      ctx.fill();
      ctx.strokeStyle = 'rgba(46,46,14,.42)';
      ctx.lineWidth = R * 0.012;
      ctx.stroke();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.ellipse(0, 0, R * 0.14, R * 0.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#59632A';
    ctx.fill();
    ctx.restore();
    stem(ctx, R, 0, -R * 0.7, R * 0.2, 0.05, '#4E5924');
  }

  /* ---------------------------------------------------------- 6 사과 */
  function apple(ctx, R, c) {
    var body = new Path2D();
    body.moveTo(0, -R * 0.80);
    body.bezierCurveTo(-R * 0.34, -R * 1.00, -R * 1.00, -R * 0.84, -R * 0.99, -R * 0.04);
    body.bezierCurveTo(-R * 0.97, R * 0.70, -R * 0.50, R * 1.00, 0, R * 1.00);
    body.bezierCurveTo(R * 0.50, R * 1.00, R * 0.97, R * 0.70, R * 0.99, -R * 0.04);
    body.bezierCurveTo(R * 1.00, -R * 0.84, R * 0.34, -R * 1.00, 0, -R * 0.80);
    body.closePath();

    var g = ctx.createRadialGradient(-R * 0.36, -R * 0.44, R * 0.05, 0, R * 0.1, R * 1.06);
    g.addColorStop(0, c.light);
    g.addColorStop(0.26, '#F04A42');
    g.addColorStop(0.62, c.base);
    g.addColorStop(0.9, c.dark);
    g.addColorStop(1, c.edge);
    ctx.fillStyle = g;
    ctx.fill(body);

    ctx.save();
    ctx.clip(body);
    // 노란 살결
    var yg = ctx.createRadialGradient(R * 0.34, R * 0.42, R * 0.05, R * 0.3, R * 0.4, R * 0.7);
    yg.addColorStop(0, 'rgba(255,190,80,.34)');
    yg.addColorStop(1, 'rgba(255,190,80,0)');
    ctx.fillStyle = yg;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    // 세로 줄무늬 광택
    for (var i = -1; i <= 1; i++) {
      ctx.beginPath();
      ctx.moveTo(-R * 0.22 + i * R * 0.24, -R * 0.7);
      ctx.quadraticCurveTo(-R * 0.34 + i * R * 0.3, 0, -R * 0.2 + i * R * 0.26, R * 0.6);
      ctx.strokeStyle = 'rgba(255,255,255,.18)';
      ctx.lineWidth = R * 0.07;
      ctx.stroke();
    }

    // 광택
    ctx.save();
    ctx.translate(-R * 0.38, -R * 0.36);
    ctx.rotate(-0.45);
    ctx.scale(1, 0.7);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.46);
    hg.addColorStop(0, 'rgba(255,255,255,.88)');
    hg.addColorStop(0.55, 'rgba(255,255,255,.24)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath(); ctx.arc(0, 0, R * 0.46, 0, Math.PI * 2);
    ctx.fillStyle = hg; ctx.fill();
    ctx.restore();
    ctx.restore();

    ctx.lineWidth = R * 0.034;
    ctx.strokeStyle = 'rgba(50,10,14,.40)';
    ctx.stroke(body);

    // 꼭지 + 잎
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.84, R * 0.16, R * 0.09, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(70,16,10,.55)';
    ctx.fill();
    ctx.restore();
    stem(ctx, R, 0, -R * 0.84, R * 0.28, 0.05, '#6B4526', [R * 0.04, R * 0.1]);
    leaf(ctx, R, R * 0.06, -R * 1.0, R * 0.46, R * 0.15, -0.5);
  }

  /* ---------------------------------------------------------- 7 배 */
  function pear(ctx, R, c) {
    var body = new Path2D();
    body.moveTo(0, -R * 1.0);
    body.bezierCurveTo(-R * 0.30, -R * 0.98, -R * 0.40, -R * 0.62, -R * 0.50, -R * 0.26);
    body.bezierCurveTo(-R * 0.64, R * 0.16, -R * 0.98, R * 0.40, -R * 0.98, R * 0.62);
    body.bezierCurveTo(-R * 0.98, R * 0.94, -R * 0.55, R * 1.02, 0, R * 1.02);
    body.bezierCurveTo(R * 0.55, R * 1.02, R * 0.98, R * 0.94, R * 0.98, R * 0.62);
    body.bezierCurveTo(R * 0.98, R * 0.40, R * 0.64, R * 0.16, R * 0.50, -R * 0.26);
    body.bezierCurveTo(R * 0.40, -R * 0.62, R * 0.30, -R * 0.98, 0, -R * 1.0);
    body.closePath();

    var g = ctx.createRadialGradient(-R * 0.34, -R * 0.30, R * 0.04, 0, R * 0.12, R * 1.06);
    g.addColorStop(0, '#F6FA9E');
    g.addColorStop(0.26, c.light);
    g.addColorStop(0.62, c.base);
    g.addColorStop(0.9, c.dark);
    g.addColorStop(1, c.edge);
    ctx.fillStyle = g;
    ctx.fill(body);

    ctx.save();
    ctx.clip(body);
    var rand = rnd(83);
    for (var i = 0; i < 80; i++) {
      var a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R;
      var x = Math.cos(a) * rad, y = Math.sin(a) * rad * 1.0;
      ctx.beginPath();
      ctx.arc(x, y, R * (0.01 + rand() * 0.012), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(110,124,20,.30)';
      ctx.fill();
    }
    var hg = ctx.createRadialGradient(-R * 0.34, -R * 0.2, 0, -R * 0.3, -R * 0.2, R * 0.55);
    hg.addColorStop(0, 'rgba(255,255,255,.72)');
    hg.addColorStop(0.5, 'rgba(255,255,255,.18)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.ellipse(-R * 0.3, -R * 0.28, R * 0.26, R * 0.4, -0.3, 0, Math.PI * 2);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.restore();

    ctx.lineWidth = R * 0.034;
    ctx.strokeStyle = 'rgba(48,54,10,.42)';
    ctx.stroke(body);

    stem(ctx, R, 0, -R * 0.98, R * 0.26, 0.048, '#6B4726', [R * 0.02, R * 0.06]);
    leaf(ctx, R, R * 0.05, -R * 1.16, R * 0.4, R * 0.12, -0.55);
    topDimple(ctx, R, 0, -R * 0.96, 0.06);
  }

  /* ---------------------------------------------------------- 8 복숭아 */
  function peach(ctx, R, c) {
    sphere(ctx, R, c);

    ctx.save();
    bodyPath(ctx, R); ctx.clip();

    // 붉은 볼
    var bg = ctx.createRadialGradient(R * 0.3, R * 0.18, R * 0.04, R * 0.36, R * 0.3, R * 0.9);
    bg.addColorStop(0, 'rgba(255,64,104,.55)');
    bg.addColorStop(0.6, 'rgba(255,90,120,.22)');
    bg.addColorStop(1, 'rgba(255,120,140,0)');
    ctx.fillStyle = bg;
    ctx.fillRect(-R, -R, R * 2, R * 2);

    // 골
    ctx.beginPath();
    ctx.moveTo(R * 0.16, -R * 0.92);
    ctx.bezierCurveTo(R * 0.02, -R * 0.3, R * 0.3, R * 0.2, R * 0.02, R * 0.96);
    ctx.strokeStyle = 'rgba(190,50,72,.34)';
    ctx.lineWidth = R * 0.075;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,210,190,.30)';
    ctx.lineWidth = R * 0.026;
    ctx.stroke();

    // 솜털
    var rand = rnd(127);
    for (var i = 0; i < 70; i++) {
      var a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R * 0.95;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * rad, Math.sin(a) * rad, R * 0.008, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,.5)';
      ctx.fill();
    }
    ctx.restore();

    shine(ctx, R, 0.9);
    outline(ctx, R, c);

    topDimple(ctx, R, 0, -R * 0.88, 0.07);
    leaf(ctx, R, -R * 0.02, -R * 0.96, R * 0.48, R * 0.16, -2.45);
    stem(ctx, R, 0, -R * 0.9, R * 0.14, 0.045, '#6E4A2A');
  }

  /* ---------------------------------------------------------- 9 파인애플 */
  function pineapple(ctx, R, c) {
    // 왕관
    var crowns = [
      [0, -1.46, 0], [-0.22, -1.42, -0.36], [0.21, -1.42, 0.34],
      [-0.42, -1.28, -0.68], [0.40, -1.28, 0.66],
      [-0.11, -1.32, -0.10], [0.09, -1.32, 0.10]
    ];
    for (var i = 0; i < crowns.length; i++) {
      var cr = crowns[i];
      ctx.save();
      ctx.translate(cr[0] * R, -R * 0.76);
      ctx.rotate(cr[2]);
      var g = ctx.createLinearGradient(0, 0, 0, -R * 0.7);
      g.addColorStop(0, '#26752F');
      g.addColorStop(0.55, '#3FA548');
      g.addColorStop(1, '#7FD255');
      ctx.beginPath();
      ctx.moveTo(-R * 0.13, 0);
      ctx.quadraticCurveTo(-R * 0.06, (cr[1] + 0.76) * R * 0.5, 0, (cr[1] + 0.76) * R);
      ctx.quadraticCurveTo(R * 0.07, (cr[1] + 0.76) * R * 0.5, R * 0.13, 0);
      ctx.closePath();
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(18,64,26,.4)';
      ctx.lineWidth = R * 0.016;
      ctx.stroke();
      ctx.restore();
    }

    // 몸통
    var path = new Path2D();
    path.ellipse(0, R * 0.04, R * 0.9, R * 0.96, 0, 0, Math.PI * 2);
    var g2 = ctx.createRadialGradient(-R * 0.32, -R * 0.38, R * 0.05, 0, R * 0.06, R * 1.02);
    g2.addColorStop(0, '#FFE884');
    g2.addColorStop(0.28, '#FFD24A');
    g2.addColorStop(0.64, c.base);
    g2.addColorStop(0.9, c.dark);
    g2.addColorStop(1, c.edge);
    ctx.fillStyle = g2;
    ctx.fill(path);

    ctx.save();
    ctx.clip(path);

    // 마름모 무늬
    var step = R * 0.31;
    ctx.lineWidth = R * 0.045;
    for (var s = -3; s <= 3; s++) {
      ctx.beginPath();
      ctx.moveTo(-R * 1.1, s * step - R * 1.1);
      ctx.lineTo(R * 1.1, s * step + R * 1.1);
      ctx.strokeStyle = 'rgba(160,96,0,.42)';
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-R * 1.1, s * step + R * 1.1);
      ctx.lineTo(R * 1.1, s * step - R * 1.1);
      ctx.strokeStyle = 'rgba(120,72,0,.34)';
      ctx.stroke();
    }
    // 마름모 꼭짓점 반짝
    for (var ix = -3; ix <= 3; ix++) {
      for (var iy = -3; iy <= 3; iy++) {
        var px = (ix + (iy % 2 ? 0.5 : 0)) * step;
        var py = iy * step * 0.82;
        if (px * px / (R * 0.9) + py * py / (R * 0.96) > R * 0.95) continue;
        ctx.beginPath();
        ctx.arc(px, py, R * 0.045, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,238,150,.75)';
        ctx.fill();
      }
    }

    // 광택
    ctx.save();
    ctx.translate(-R * 0.34, -R * 0.4);
    ctx.rotate(-0.4);
    ctx.scale(1, 0.66);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.48);
    hg.addColorStop(0, 'rgba(255,255,255,.8)');
    hg.addColorStop(0.5, 'rgba(255,255,255,.24)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath(); ctx.arc(0, 0, R * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = hg; ctx.fill();
    ctx.restore();
    ctx.restore();

    ctx.lineWidth = R * 0.032;
    ctx.strokeStyle = 'rgba(70,44,0,.42)';
    ctx.stroke(path);
  }

  /* ---------------------------------------------------------- 10 멜론 */
  function melon(ctx, R, c) {
    sphere(ctx, R, c);

    ctx.save();
    bodyPath(ctx, R); ctx.clip();

    // 세로 결
    for (var i = -3; i <= 3; i++) {
      ctx.beginPath();
      ctx.moveTo(i * R * 0.24, -R);
      ctx.quadraticCurveTo(i * R * 0.30, 0, i * R * 0.22, R);
      ctx.strokeStyle = 'rgba(20,110,50,.16)';
      ctx.lineWidth = R * 0.09;
      ctx.stroke();
    }

    // 그물 무늬 (성기고 또렷하게)
    ctx.strokeStyle = 'rgba(233,255,208,.62)';
    ctx.lineWidth = R * 0.019;
    ctx.lineCap = 'round';
    var rand = rnd(311);
    for (var k = 0; k < 13; k++) {
      var y0 = -R + (k / 13) * R * 2;
      var amp = R * (0.16 + rand() * 0.12);
      ctx.beginPath();
      ctx.moveTo(-R, y0);
      var sgn = k % 2 ? 1 : -1;
      ctx.bezierCurveTo(-R * 0.4, y0 + amp * sgn, R * 0.4, y0 - amp * sgn, R, y0 + amp * 0.3 * sgn);
      ctx.stroke();
    }
    for (var k2 = 0; k2 < 9; k2++) {
      var x0 = -R + ((k2 + 0.5) / 9) * R * 2;
      ctx.beginPath();
      ctx.moveTo(x0, -R);
      ctx.bezierCurveTo(x0 + R * 0.18, -R * 0.4, x0 - R * 0.18, R * 0.4, x0 + R * 0.05, R);
      ctx.strokeStyle = 'rgba(233,255,208,.38)';
      ctx.lineWidth = R * 0.014;
      ctx.stroke();
    }
    ctx.restore();

    shine(ctx, R, 1.0);
    outline(ctx, R, c);

    // 꼭지
    ctx.beginPath();
    ctx.ellipse(0, -R * 0.92, R * 0.12, R * 0.07, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,90,40,.55)';
    ctx.fill();
    stem(ctx, R, 0, -R * 0.92, R * 0.2, 0.055, '#6B5A2A', [R * 0.1, R * 0.16]);
    leaf(ctx, R, R * 0.04, -R * 1.02, R * 0.42, R * 0.15, -0.4, '#2E8C46');
  }

  /* ---------------------------------------------------------- 11 수박 */
  function watermelon(ctx, R, c) {
    sphere(ctx, R, c);

    ctx.save();
    bodyPath(ctx, R); ctx.clip();

    // 굵은 검은 줄무늬
    var bands = [-0.86, -0.60, -0.33, -0.07, 0.20, 0.47, 0.73, 0.95];
    for (var i = 0; i < bands.length; i++) {
      var bx = bands[i] * R;
      ctx.beginPath();
      ctx.moveTo(bx - R * 0.06, -R * 1.05);
      ctx.bezierCurveTo(bx + R * 0.16, -R * 0.55, bx - R * 0.14, -R * 0.1, bx + R * 0.08, R * 0.35);
      ctx.bezierCurveTo(bx + R * 0.2, R * 0.7, bx - R * 0.06, R * 0.9, bx - R * 0.02, R * 1.06);

      // 줄무늬 폭: 가운데가 넓고 끝이 좁게
      ctx.save();
      ctx.strokeStyle = 'rgba(8,64,28,.92)';
      ctx.lineWidth = R * (0.10 + (i % 2 ? 0.035 : 0.05));
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }

    // 줄무늬 위 은은한 밝은 선
    for (var j = 0; j < bands.length; j++) {
      var lx = bands[j] * R + R * 0.04;
      ctx.beginPath();
      ctx.moveTo(lx, -R * 0.95);
      ctx.quadraticCurveTo(lx + R * 0.08, 0, lx - R * 0.02, R * 0.95);
      ctx.strokeStyle = 'rgba(120,220,140,.20)';
      ctx.lineWidth = R * 0.03;
      ctx.stroke();
    }

    // 진한 테두리 음영
    var vg = ctx.createRadialGradient(0, 0, R * 0.55, 0, 0, R * 1.02);
    vg.addColorStop(0, 'rgba(0,40,12,0)');
    vg.addColorStop(1, 'rgba(0,40,12,.45)');
    ctx.fillStyle = vg;
    ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.restore();

    // 과즙 광택
    ctx.save();
    bodyPath(ctx, R); ctx.clip();
    ctx.translate(-R * 0.34, -R * 0.42);
    ctx.rotate(-0.42);
    ctx.scale(1, 0.62);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.5);
    hg.addColorStop(0, 'rgba(255,255,255,.78)');
    hg.addColorStop(0.45, 'rgba(255,255,255,.24)');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath(); ctx.arc(0, 0, R * 0.5, 0, Math.PI * 2);
    ctx.fillStyle = hg; ctx.fill();
    ctx.restore();
    ctx.beginPath();
    ctx.ellipse(-R * 0.36, -R * 0.46, R * 0.1, R * 0.062, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.fill();

    outline(ctx, R, c, 0.04);

    // 꼬인 줄기
    ctx.beginPath();
    ctx.moveTo(0, -R * 0.94);
    ctx.bezierCurveTo(R * 0.16, -R * 1.06, R * 0.1, -R * 1.2, -R * 0.02, -R * 1.16);
    ctx.strokeStyle = '#6E5A2A';
    ctx.lineWidth = R * 0.045;
    ctx.lineCap = 'round';
    ctx.stroke();
    topDimple(ctx, R, 0, -R * 0.9, 0.08);
  }

  var PAINTERS = {
    1: cherry, 2: strawberry, 3: grape, 4: tangerine, 5: persimmon,
    6: apple, 7: pear, 8: peach, 9: pineapple, 10: melon, 11: watermelon
  };

  /* ---------------------------------------------------------- 스프라이트 */
  var PAD = 1.42;          // 스프라이트 여백(잎·줄기까지)
  var SPRITE_R = 92;       // 스프라이트 안에서 과일 반지름
  var SPRITE_SCALE = 3;    // 고해상도
  var cache = {};

  function makeSprite(tier) {
    var S = SPRITE_R * PAD * 2;
    var cv = document.createElement('canvas');
    cv.width = Math.round(S * SPRITE_SCALE);
    cv.height = Math.round(S * SPRITE_SCALE);
    var ctx = cv.getContext('2d');
    ctx.scale(SPRITE_SCALE, SPRITE_SCALE);
    ctx.translate(S / 2, S / 2);
    var c = C[tier];
    try {
      PAINTERS[tier](ctx, SPRITE_R, c);
    } catch (e) {
      // 그리기 실패 시 최소한 동그란 과일이라도
      sphere(ctx, SPRITE_R, c);
      outline(ctx, SPRITE_R, c);
    }
    return cv;
  }

  WM.FRUITS = LIST;
  WM.FRUIT_PAD = PAD;
  WM.MAX_TIER = 11;

  WM.sprite = function (tier) {
    if (!cache[tier]) cache[tier] = makeSprite(tier);
    return cache[tier];
  };

  /** (x,y)에 반지름 r로 과일 그리기. rot 은 라디안. */
  WM.drawSprite = function (ctx, tier, x, y, r, rot) {
    var sp = WM.sprite(tier);
    var size = r * PAD * 2;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    ctx.drawImage(sp, -size / 2, -size / 2, size, size);
    ctx.restore();
  };

  /** 아이콘용: 주어진 캔버스에 한 과일만 꽉 차게 */
  WM.drawIcon = function (canvas, tier, pad) {
    if (!canvas) return;
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = canvas.clientWidth || canvas.width || 24;
    var h = canvas.clientHeight || canvas.height || 24;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    var r = Math.min(w, h) * (pad || 0.37);
    WM.drawSprite(ctx, tier, w / 2, h / 2, r, 0);
  };

  WM.warmSprites = function () {
    for (var t = 1; t <= 11; t++) WM.sprite(t);
  };
})(window);

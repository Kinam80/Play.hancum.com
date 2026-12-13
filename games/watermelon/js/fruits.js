/* =====================================================================
   수박 합치기 — 과일 그림
   ---------------------------------------------------------------------
   11단계 과일을 캔버스 벡터로 그려 두고(고해상도 오프스크린 스프라이트)
   게임에서는 확대/축소만 해서 쓴다.
   · 단계별 크기는 체리 13 → 수박 82. 위쪽 과일일수록 조금 더 아담하게
   · 실루엣은 모두 물리 반지름 r 과 똑같은 '완전한 원' — 꼭지·잎도 원 안쪽에만
   · 하나같이 귀여운 과일 캐릭터: 반짝이는 눈 · 발그레한 볼 · 표정
   · 진하고 선명한 색 + 갈색 계열 테두리 + 유리알 광택
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};

  /* ---------------------------------------------------------- 기본 정보 */
  var LIST = [
    null,
    { name: '체리',     en: 'Cherry',     r: 13.0 },
    { name: '딸기',     en: 'Strawberry', r: 17.0 },
    { name: '포도',     en: 'Grape',      r: 21.0 },
    { name: '귤',       en: 'Tangerine',  r: 26.0 },
    { name: '감',       en: 'Persimmon',  r: 31.0 },
    { name: '사과',     en: 'Apple',      r: 38.0 },
    { name: '배',       en: 'Pear',       r: 45.0 },
    { name: '복숭아',   en: 'Peach',      r: 52.0 },
    { name: '파인애플', en: 'Pineapple',  r: 60.0 },
    { name: '멜론',     en: 'Melon',      r: 70.0 },
    { name: '수박',     en: 'Watermelon', r: 82.0 }
  ];

  var C = {
    1:  { light: '#FF6B7A', base: '#E8112F', dark: '#99051A', edge: '#7A0412' },
    2:  { light: '#FF7E86', base: '#E51E36', dark: '#A60B1E', edge: '#83080F' },
    3:  { light: '#C08CF5', base: '#7B28C9', dark: '#400E75', edge: '#2C0A57' },
    4:  { light: '#FFD24E', base: '#FF8A0A', dark: '#D95F00', edge: '#A94700' },
    5:  { light: '#FFB04A', base: '#F2600C', dark: '#B53C00', edge: '#8E2D00' },
    6:  { light: '#FF7462', base: '#E01B2C', dark: '#A00C1B', edge: '#7C0812' },
    7:  { light: '#F4F97F', base: '#C3D62E', dark: '#87961A', edge: '#6B7811' },
    8:  { light: '#FFC9B4', base: '#FF7C8E', dark: '#D94965', edge: '#B03650' },
    9:  { light: '#FFE262', base: '#F5AE06', dark: '#BE7800', edge: '#985E00' },
    10: { light: '#A2F3B8', base: '#33B45C', dark: '#15763C', edge: '#0C5C2C' },
    11: { light: '#6EDC8C', base: '#22A94A', dark: '#0A6327', edge: '#06481C' }
  };

  var INK = 'rgba(74,42,26,';        // 갈색 계열 테두리·표정
  var FACE = '#3A2016';              // 눈·입 색
  var MOUTH_IN = '#7E2433';          // 벌린 입 안쪽

  /* ---------------------------------------------------------- 작은 도구 */
  function rnd(seed) {
    var s = seed * 9301 + 49297;
    return function () {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };
  }

  function circlePath(R) {
    var p = new Path2D();
    p.arc(0, 0, R, 0, Math.PI * 2);
    return p;
  }

  /* 몸통 채우기: 왼쪽 위에서 빛이 드는 유리알 느낌 */
  function fillBody(ctx, path, c, opt) {
    opt = opt || {};
    var R = opt.R || 100;
    var g = ctx.createRadialGradient(-R * 0.34, -R * 0.44, R * 0.04, 0, R * 0.06, R * (opt.reach || 1.06));
    g.addColorStop(0, opt.hot || c.light);
    g.addColorStop(0.32, c.base);
    g.addColorStop(0.74, c.base);
    g.addColorStop(0.92, c.dark);
    g.addColorStop(1, c.edge);
    ctx.fillStyle = g;
    ctx.fill(path);
  }

  /* 윗면 광택 + 바닥 반사광 + 또렷한 점 광택 */
  function gloss(ctx, path, R, strength) {
    var s = strength == null ? 1 : strength;
    ctx.save();
    ctx.clip(path);

    // 바닥 반사광
    var bg = ctx.createRadialGradient(R * 0.14, R * 0.80, R * 0.04, R * 0.08, R * 0.74, R * 0.72);
    bg.addColorStop(0, 'rgba(255,255,255,' + (0.20 * s) + ')');
    bg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(R * 0.08, R * 0.72, R * 0.74, 0, Math.PI * 2);
    ctx.fill();

    // 오른쪽 가장자리 그늘
    var eg = ctx.createLinearGradient(R * 0.24, 0, R, 0);
    eg.addColorStop(0, 'rgba(0,0,0,0)');
    eg.addColorStop(1, 'rgba(24,8,4,' + (0.24 * s) + ')');
    ctx.fillStyle = eg;
    ctx.fillRect(R * 0.24, -R * 1.2, R, R * 2.4);

    // 윗면 큰 광택
    ctx.save();
    ctx.translate(-R * 0.33, -R * 0.46);
    ctx.rotate(-0.42);
    ctx.scale(1, 0.64);
    var hg = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.52);
    hg.addColorStop(0, 'rgba(255,255,255,' + (0.60 * s) + ')');
    hg.addColorStop(0.45, 'rgba(255,255,255,' + (0.18 * s) + ')');
    hg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.beginPath();
    ctx.arc(0, 0, R * 0.54, 0, Math.PI * 2);
    ctx.fillStyle = hg;
    ctx.fill();
    ctx.restore();

    // 점 광택
    ctx.beginPath();
    ctx.ellipse(-R * 0.36, -R * 0.48, R * 0.105, R * 0.072, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,' + (0.92 * s) + ')';
    ctx.fill();
    ctx.restore();
  }

  function outline(ctx, path, R, k) {
    ctx.lineWidth = Math.max(0.55, R * (k || 0.042));
    ctx.strokeStyle = INK + '0.62)';
    ctx.stroke(path);
    // 안쪽 밝은 테 (캐릭터 느낌)
    ctx.lineWidth = Math.max(0.4, R * 0.022);
    ctx.strokeStyle = 'rgba(255,255,255,.20)';
    ctx.stroke(path);
  }

  /* 줄기 — 밑동은 두껍고 끝은 가는 붓털 모양 (원 안쪽에만 그린다) */
  function stem(ctx, R, x, y, len, w, color, curve) {
    var c1 = color || '#6B4A2A';
    var lw = Math.max(0.7, R * (w || 0.055));
    var cx = curve ? curve[0] : R * 0.06;
    var tx = curve ? curve[1] : R * 0.02;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(x - lw * 0.95, y + lw * 0.18);
    ctx.quadraticCurveTo(x + cx - lw * 0.78, y - len * 0.55, x + tx - lw * 0.34, y - len);
    ctx.quadraticCurveTo(x + tx, y - len - lw * 0.30, x + tx + lw * 0.34, y - len);
    ctx.quadraticCurveTo(x + cx + lw * 0.78, y - len * 0.55, x + lw * 0.95, y + lw * 0.18);
    ctx.closePath();
    ctx.fillStyle = c1;
    ctx.fill();
    ctx.strokeStyle = 'rgba(48,26,12,.30)';
    ctx.lineWidth = Math.max(0.3, lw * 0.16);
    ctx.stroke();

    // 윗면 빛
    ctx.beginPath();
    ctx.moveTo(x - lw * 0.34, y - lw * 0.05);
    ctx.quadraticCurveTo(x + cx - lw * 0.28, y - len * 0.55, x + tx - lw * 0.12, y - len * 0.92);
    ctx.strokeStyle = 'rgba(255,255,255,.34)';
    ctx.lineWidth = Math.max(0.35, lw * 0.32);
    ctx.stroke();
    ctx.restore();
  }

  /* 잎 (타원 + 잎맥) */
  function leaf(ctx, R, x, y, len, wid, ang, color) {
    var col = color || '#39A64F';
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ang);
    var g = ctx.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, col);
    g.addColorStop(0.55, '#5AC266');
    g.addColorStop(1, '#9BE59A');

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(len * 0.5, -wid, len, 0);
    ctx.quadraticCurveTo(len * 0.5, wid, 0, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = INK + '0.34)';
    ctx.lineWidth = Math.max(0.4, R * 0.015);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(len * 0.06, 0);
    ctx.quadraticCurveTo(len * 0.5, wid * 0.12, len * 0.94, 0);
    ctx.strokeStyle = 'rgba(255,255,255,.50)';
    ctx.lineWidth = Math.max(0.35, R * 0.016);
    ctx.stroke();
    ctx.restore();
  }

  /* 꼭지 부분 그늘 */
  function dimple(ctx, R, x, y, w) {
    ctx.beginPath();
    ctx.ellipse(x, y, R * (w || 0.1), R * (w || 0.1) * 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(60,18,8,.28)';
    ctx.fill();
  }

  /* ---------------------------------------------------------- 얼굴 */
  /* s: 얼굴이 붙는 공의 반지름. opt.y 는 눈 높이(공 반지름 기준) */
  function eyeOpen(ctx, x, y, s) {
    var rx = s * 0.125, ry = s * 0.158;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = FACE;
    ctx.fill();
    // 반짝이는 눈망울
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.30, y - ry * 0.36, rx * 0.46, ry * 0.40, -0.25, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + rx * 0.30, y + ry * 0.38, rx * 0.18, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.fill();
  }

  function eyeHappy(ctx, x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y + s * 0.03, s * 0.135, Math.PI * 1.10, Math.PI * 1.90);
    ctx.strokeStyle = FACE;
    ctx.lineWidth = Math.max(0.9, s * 0.062);
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  function blush(ctx, s, ex, y, k) {
    var a = (k == null ? 1 : k);
    for (var i = 0; i < 2; i++) {
      var cx = (i ? 1 : -1) * ex * 1.58;
      var g = ctx.createRadialGradient(cx, y, 0, cx, y, s * 0.175);
      g.addColorStop(0, 'rgba(255,124,138,' + (0.42 * a) + ')');
      g.addColorStop(0.6, 'rgba(255,96,116,' + (0.18 * a) + ')');
      g.addColorStop(1, 'rgba(255,96,116,0)');
      ctx.beginPath();
      ctx.ellipse(cx, y, s * 0.175, s * 0.115, 0, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }
  }

  function mouth(ctx, s, x, y, kind) {
    var lw = Math.max(0.85, s * 0.055);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (kind === 'open' || kind === 'grin') {
      var w = s * (kind === 'grin' ? 0.155 : 0.135);
      var d = s * (kind === 'grin' ? 0.235 : 0.195);
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.quadraticCurveTo(x - w * 0.55, y + d * 0.95, x, y + d);
      ctx.quadraticCurveTo(x + w * 0.55, y + d * 0.95, x + w, y);
      ctx.quadraticCurveTo(x, y - s * 0.045, x - w, y);
      ctx.closePath();
      ctx.fillStyle = MOUTH_IN;
      ctx.fill();
      ctx.strokeStyle = FACE;
      ctx.lineWidth = Math.max(0.6, s * 0.028);
      ctx.stroke();
      // 혀
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x - w, y);
      ctx.quadraticCurveTo(x - w * 0.55, y + d * 0.95, x, y + d);
      ctx.quadraticCurveTo(x + w * 0.55, y + d * 0.95, x + w, y);
      ctx.quadraticCurveTo(x, y - s * 0.045, x - w, y);
      ctx.closePath();
      ctx.clip();
      ctx.beginPath();
      ctx.ellipse(x, y + d * 0.92, w * 0.52, d * 0.42, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#FF8FA0';
      ctx.fill();
      ctx.restore();
    } else if (kind === 'cat') {
      ctx.strokeStyle = FACE;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(x - s * 0.072, y, s * 0.072, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + s * 0.072, y, s * 0.072, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();
    } else if (kind === 'o') {
      ctx.beginPath();
      ctx.ellipse(x, y + s * 0.03, s * 0.058, s * 0.072, 0, 0, Math.PI * 2);
      ctx.fillStyle = MOUTH_IN;
      ctx.fill();
      ctx.strokeStyle = FACE;
      ctx.lineWidth = Math.max(0.5, s * 0.022);
      ctx.stroke();
    } else {
      ctx.strokeStyle = FACE;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(x - s * 0.115, y - s * 0.005);
      ctx.quadraticCurveTo(x, y + s * 0.155, x + s * 0.115, y - s * 0.005);
      ctx.stroke();
    }
  }

  /* 표정 한 벌 */
  function face(ctx, s, o) {
    o = o || {};
    var ex = s * (o.ex || 0.295);
    var ey = s * (o.ey == null ? 0.0 : o.ey);
    var my = ey + s * (o.my == null ? 0.30 : o.my);
    var eye = o.eye || 'open';

    if (o.blush !== false) blush(ctx, s, ex, ey + s * 0.215, o.blushK);

    if (eye === 'happy') {
      eyeHappy(ctx, -ex, ey, s);
      eyeHappy(ctx, ex, ey, s);
    } else if (eye === 'wink') {
      eyeOpen(ctx, -ex, ey, s);
      eyeHappy(ctx, ex, ey, s);
    } else if (eye === 'sleepy') {
      // 반쯤 감은 눈 (눈꺼풀 선)
      ctx.strokeStyle = FACE;
      ctx.lineWidth = Math.max(0.8, s * 0.055);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-ex - s * 0.125, ey - s * 0.06);
      ctx.quadraticCurveTo(-ex, ey + s * 0.075, -ex + s * 0.125, ey - s * 0.06);
      ctx.moveTo(ex - s * 0.125, ey - s * 0.06);
      ctx.quadraticCurveTo(ex, ey + s * 0.075, ex + s * 0.125, ey - s * 0.06);
      ctx.stroke();
    } else {
      eyeOpen(ctx, -ex, ey, s);
      eyeOpen(ctx, ex, ey, s);
    }

    mouth(ctx, s, 0, my, o.mouth || 'smile');
  }

  /* ---------------------------------------------------------- 공통: 동그란 몸통 */
  /* 모든 과일은 물리 반지름 R 과 '똑같은' 완전한 원 실루엣을 가진다.
     꼭지·잎·무늬는 하나도 빠짐없이 이 원 안쪽(clip)에만 그린다.
     그래서 원 밖으로 삐죽 나오는 픽셀은 0 — 합칠 때 걸리적거리지 않는다. */
  var SHELL = 0.974;   // 몸통 원은 테두리 두께만큼 살짝 안쪽 — 테두리 바깥선이 정확히 r

  function paintFruit(ctx, R, c, opt, skin, top) {
    opt = opt || {};
    var body = circlePath(R * SHELL);

    fillBody(ctx, body, c, { R: R, hot: opt.hot });

    if (skin) {                    // 껍질 무늬
      ctx.save();
      ctx.clip(body);
      skin(ctx, R);
      ctx.restore();
    }

    gloss(ctx, body, R, opt.gloss);

    if (top) {                     // 꼭지·잎 — 광택 위에 또렷하게, 역시 원 안쪽
      ctx.save();
      ctx.clip(body);
      top(ctx, R);
      ctx.restore();
    }

    outline(ctx, body, R, opt.line);
    face(ctx, R, opt.face || {});
  }

  /* ---------------------------------------------------------- 1 체리 */
  function cherry(ctx, R) {
    paintFruit(ctx, R, C[1], { gloss: 1.0, face: { ey: 0.04, my: 0.30, mouth: 'smile' } },
      function (ctx, R) {
        // 살짝 갈라진 홈
        ctx.beginPath();
        ctx.moveTo(R * 0.70, -R * 0.10);
        ctx.quadraticCurveTo(R * 0.84, R * 0.24, R * 0.60, R * 0.58);
        ctx.strokeStyle = 'rgba(96,6,20,.26)';
        ctx.lineWidth = R * 0.07;
        ctx.lineCap = 'round';
        ctx.stroke();
      },
      function (ctx, R) {
        // 두 갈래 꼭지 — 원 안쪽 위에 낮게 눕힌다
        dimple(ctx, R, 0, -R * 0.50, 0.08);
        stem(ctx, R, -R * 0.03, -R * 0.48, R * 0.32, 0.05, '#5E3A20', [-R * 0.14, -R * 0.16]);
        stem(ctx, R, -R * 0.03, -R * 0.48, R * 0.30, 0.044, '#71492A', [R * 0.16, R * 0.26]);
        leaf(ctx, R, R * 0.06, -R * 0.66, R * 0.22, R * 0.075, -0.68, '#3E9E4C');
      });
  }

  /* ---------------------------------------------------------- 2 딸기 */
  function strawberry(ctx, R) {
    paintFruit(ctx, R, C[2], { gloss: 0.9, face: { ey: 0.10, my: 0.30, mouth: 'open' } },
      function (ctx, R) {
        // 씨앗 — 원 안쪽에 고르게
        var rows = [
          { y: -0.62, n: 2, w: 0.24 },
          { y: -0.38, n: 3, w: 0.44 },
          { y: -0.10, n: 4, w: 0.58 },
          { y: 0.20, n: 3, w: 0.52 },
          { y: 0.48, n: 2, w: 0.32 },
          { y: 0.70, n: 1, w: 0 }
        ];
        for (var i = 0; i < rows.length; i++) {
          var row = rows[i];
          for (var j = 0; j < row.n; j++) {
            var x = (row.n === 1 ? 0 : (-row.w + (2 * row.w) * j / (row.n - 1))) * R;
            var y = row.y * R + (j % 2 ? R * 0.03 : 0);
            ctx.beginPath();
            ctx.ellipse(x, y, R * 0.045, R * 0.066, 0.18, 0, Math.PI * 2);
            ctx.fillStyle = '#FFEDB0';
            ctx.fill();
            ctx.strokeStyle = 'rgba(130,16,32,.42)';
            ctx.lineWidth = Math.max(0.35, R * 0.012);
            ctx.stroke();
          }
        }
      },
      function (ctx, R) {
        // 꽃받침 다섯 장 — 꼭지 아래로 짧게
        for (var k = 0; k < 5; k++) {
          var ang = -Math.PI / 2 + (k - 2) * 0.46;
          leaf(ctx, R, Math.cos(ang + Math.PI / 2) * R * 0.05, -R * 0.60 + Math.sin(ang + Math.PI / 2) * R * 0.04,
            R * 0.30, R * 0.10, ang + Math.PI / 2, '#2F9647');
        }
        dimple(ctx, R, 0, -R * 0.60, 0.07);
        stem(ctx, R, 0, -R * 0.62, R * 0.20, 0.045, '#4C8A38');
      });
  }

  /* ---------------------------------------------------------- 3 포도 */
  function grapeBall(ctx, x, y, r, c) {
    var g = ctx.createRadialGradient(x - r * 0.40, y - r * 0.45, r * 0.06, x, y, r * 1.14);
    g.addColorStop(0, '#CDA2FA');
    g.addColorStop(0.30, '#8C46D6');
    g.addColorStop(0.72, c.base);
    g.addColorStop(1, c.edge);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = INK + '0.40)';
    ctx.lineWidth = Math.max(0.5, r * 0.05);
    ctx.stroke();
    // 반짝
    ctx.beginPath();
    ctx.ellipse(x - r * 0.36, y - r * 0.42, r * 0.24, r * 0.15, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.62)';
    ctx.fill();
  }

  function grape(ctx, R) {
    paintFruit(ctx, R, C[3], { gloss: 0.8, face: { ey: 0.0, my: 0.30, mouth: 'smile', ex: 0.30 } },
      function (ctx, R) {
        // 송이 질감 — 알 하나하나가 모두 0.86R 안쪽에만 놓인다
        for (var i = 0; i < 9; i++) {
          var a = -Math.PI / 2 + Math.PI / 9 + i * (Math.PI * 2 / 9);
          grapeBall(ctx, Math.cos(a) * R * 0.54, Math.sin(a) * R * 0.54, R * 0.30, C[3]);
        }
        grapeBall(ctx, 0, R * 0.02, R * 0.40, C[3]);
      },
      function (ctx, R) {
        dimple(ctx, R, 0, -R * 0.56, 0.06);
        stem(ctx, R, 0, -R * 0.56, R * 0.30, 0.05, '#6A4526');
        leaf(ctx, R, -R * 0.02, -R * 0.64, R * 0.24, R * 0.09, -1.05, '#389346');
      });
  }

  /* ---------------------------------------------------------- 4 귤 */
  function tangerine(ctx, R) {
    paintFruit(ctx, R, C[4], { hot: '#FFDC72', gloss: 1.05, face: { ey: 0.0, my: 0.31, eye: 'happy', mouth: 'smile' } },
      function (ctx, R) {
        var rand = rnd(41);
        for (var i = 0; i < 130; i++) {
          var a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R * 0.97;
          var x = Math.cos(a) * rad, y = Math.sin(a) * rad;
          ctx.beginPath();
          ctx.arc(x, y, R * (0.010 + rand() * 0.016), 0, Math.PI * 2);
          ctx.fillStyle = rand() > 0.42 ? 'rgba(150,54,0,.18)' : 'rgba(255,226,150,.26)';
          ctx.fill();
        }
        // 껍질 결
        for (var s2 = 0; s2 < 10; s2++) {
          var ang = (s2 / 10) * Math.PI * 2 + 0.2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * R * 0.10, -R * 0.62 + Math.sin(ang) * R * 0.08);
          ctx.quadraticCurveTo(Math.cos(ang) * R * 0.55, -R * 0.62 + Math.sin(ang) * R * 0.62 + R * 0.5,
            Math.cos(ang) * R * 1.05, Math.sin(ang) * R * 1.0 + R * 0.10);
          ctx.strokeStyle = 'rgba(160,66,0,.10)';
          ctx.lineWidth = R * 0.022;
          ctx.stroke();
        }
      },
      function (ctx, R) {
        leaf(ctx, R, R * 0.04, -R * 0.70, R * 0.26, R * 0.095, -0.45, '#2F8F4E');
        dimple(ctx, R, 0, -R * 0.60, 0.07);
        stem(ctx, R, 0, -R * 0.62, R * 0.22, 0.05, '#6F6A2A');
      });
  }

  /* ---------------------------------------------------------- 5 감 */
  function persimmon(ctx, R) {
    paintFruit(ctx, R, C[5], { hot: '#FFC46A', gloss: 0.95, face: { ey: 0.06, my: 0.30, mouth: 'smile' } },
      function (ctx, R) {
        for (var i = -2; i <= 2; i++) {
          ctx.beginPath();
          ctx.moveTo(i * R * 0.30, -R * 0.70);
          ctx.quadraticCurveTo(i * R * 0.36, 0, i * R * 0.26, R * 0.86);
          ctx.strokeStyle = 'rgba(255,206,150,.14)';
          ctx.lineWidth = R * 0.05;
          ctx.stroke();
        }
      },
      function (ctx, R) {
        // 꽃받침 네 장 — 원 안쪽 위
        ctx.save();
        ctx.translate(0, -R * 0.56);
        for (var k = 0; k < 4; k++) {
          ctx.save();
          ctx.rotate(k * Math.PI * 0.5 + Math.PI * 0.25 + 0.08);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.quadraticCurveTo(R * 0.16, -R * 0.15, R * 0.30, -R * 0.02);
          ctx.quadraticCurveTo(R * 0.16, R * 0.10, 0, R * 0.04);
          ctx.closePath();
          var gl = ctx.createLinearGradient(0, 0, R * 0.30, 0);
          gl.addColorStop(0, '#66722F');
          gl.addColorStop(1, '#9EAC4C');
          ctx.fillStyle = gl;
          ctx.fill();
          ctx.strokeStyle = 'rgba(46,46,14,.4)';
          ctx.lineWidth = Math.max(0.4, R * 0.012);
          ctx.stroke();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.ellipse(0, 0, R * 0.12, R * 0.085, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#59632A';
        ctx.fill();
        ctx.restore();
        stem(ctx, R, 0, -R * 0.60, R * 0.18, 0.045, '#4E5924');
      });
  }

  /* ---------------------------------------------------------- 6 사과 */
  function apple(ctx, R) {
    paintFruit(ctx, R, C[6], { hot: '#FF8C72', gloss: 1.0, face: { ey: 0.04, my: 0.30, mouth: 'open' } },
      function (ctx, R) {
        // 아랫배 노란 기운
        var yg = ctx.createRadialGradient(R * 0.30, R * 0.44, R * 0.04, R * 0.28, R * 0.42, R * 0.72);
        yg.addColorStop(0, 'rgba(255,196,90,.32)');
        yg.addColorStop(1, 'rgba(255,196,90,0)');
        ctx.fillStyle = yg;
        ctx.fillRect(-R, -R, R * 2, R * 2);
        // 세로 결
        for (var i = -1; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(-R * 0.20 + i * R * 0.22, -R * 0.76);
          ctx.quadraticCurveTo(-R * 0.32 + i * R * 0.28, 0, -R * 0.18 + i * R * 0.24, R * 0.74);
          ctx.strokeStyle = 'rgba(255,255,255,.16)';
          ctx.lineWidth = R * 0.07;
          ctx.stroke();
        }
      },
      function (ctx, R) {
        dimple(ctx, R, 0, -R * 0.58, 0.08);
        stem(ctx, R, 0, -R * 0.58, R * 0.30, 0.05, '#6B4526', [R * 0.05, R * 0.12]);
        leaf(ctx, R, R * 0.06, -R * 0.72, R * 0.24, R * 0.09, -0.52, '#3E9E4C');
      });
  }

  /* ---------------------------------------------------------- 7 배 */
  function pear(ctx, R) {
    paintFruit(ctx, R, C[7], { hot: '#FAFCA8', gloss: 0.9, face: { ey: 0.20, my: 0.26, eye: 'happy', mouth: 'cat' } },
      function (ctx, R) {
        // 주근깨
        var rand = rnd(83);
        for (var i = 0; i < 80; i++) {
          var a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R * 0.95;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rad, Math.sin(a) * rad, R * (0.009 + rand() * 0.011), 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(120,132,24,.26)';
          ctx.fill();
        }
      },
      function (ctx, R) {
        dimple(ctx, R, 0, -R * 0.56, 0.08);
        stem(ctx, R, 0, -R * 0.54, R * 0.28, 0.05, '#6B4726', [R * 0.03, R * 0.08]);
        leaf(ctx, R, -R * 0.02, -R * 0.70, R * 0.26, R * 0.10, -2.35, '#48A85A');
      });
  }

  /* ---------------------------------------------------------- 8 복숭아 */
  function peach(ctx, R) {
    paintFruit(ctx, R, C[8], { hot: '#FFE0CF', gloss: 0.9, face: { ey: 0.04, my: 0.31, eye: 'wink', mouth: 'smile', blushK: 1.15 } },
      function (ctx, R) {
        // 붉은 볼
        var bg = ctx.createRadialGradient(R * 0.28, R * 0.22, R * 0.04, R * 0.34, R * 0.30, R * 0.92);
        bg.addColorStop(0, 'rgba(255,52,96,.50)');
        bg.addColorStop(0.6, 'rgba(255,90,120,.20)');
        bg.addColorStop(1, 'rgba(255,120,140,0)');
        ctx.fillStyle = bg;
        ctx.fillRect(-R, -R, R * 2, R * 2);

        // 골
        ctx.beginPath();
        ctx.moveTo(R * 0.86, -R * 0.40);
        ctx.bezierCurveTo(R * 0.70, 0, R * 0.90, R * 0.24, R * 0.74, R * 0.62);
        ctx.strokeStyle = 'rgba(190,50,72,.26)';
        ctx.lineWidth = R * 0.055;
        ctx.lineCap = 'round';
        ctx.stroke();

        // 솜털
        var rand = rnd(127);
        for (var i = 0; i < 70; i++) {
          var a = rand() * Math.PI * 2, rad = Math.sqrt(rand()) * R * 0.95;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * rad, Math.sin(a) * rad, R * 0.008, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255,255,255,.45)';
          ctx.fill();
        }
      },
      function (ctx, R) {
        dimple(ctx, R, 0, -R * 0.56, 0.06);
        stem(ctx, R, 0, -R * 0.56, R * 0.16, 0.04, '#6E4A2A');
        leaf(ctx, R, -R * 0.04, -R * 0.66, R * 0.24, R * 0.09, -2.42, '#46AA58');
      });
  }

  /* ---------------------------------------------------------- 9 파인애플 */
  /* 왕관 잎 한 장 — 끝이 원 밖으로 나가지 않게 안쪽으로만 뻗는다 */
  function crownLeaf(ctx, R, by, ang, len, dark) {
    ctx.save();
    ctx.translate(0, by);
    ctx.rotate(ang);
    var g = ctx.createLinearGradient(0, 0, 0, -len);
    if (dark) {
      g.addColorStop(0, '#14491F');
      g.addColorStop(0.55, dark);
      g.addColorStop(1, '#54B44E');
    } else {
      g.addColorStop(0, '#1F6E2C');
      g.addColorStop(0.5, '#3FA84A');
      g.addColorStop(1, '#8FE05B');
    }
    ctx.beginPath();
    ctx.moveTo(-R * 0.075, 0);
    ctx.quadraticCurveTo(-R * 0.035, -len * 0.55, 0, -len);
    ctx.quadraticCurveTo(R * 0.038, -len * 0.55, R * 0.075, 0);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = INK + '0.34)';
    ctx.lineWidth = Math.max(0.4, R * 0.014);
    ctx.stroke();
    // 잎맥
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.12);
    ctx.lineTo(0, -len * 0.9);
    ctx.strokeStyle = 'rgba(240,255,220,.42)';
    ctx.lineWidth = Math.max(0.35, R * 0.014);
    ctx.stroke();
    ctx.restore();
  }

  function pineapple(ctx, R) {
    paintFruit(ctx, R, C[9], { hot: '#FFEE9A', gloss: 0.9, face: { ey: 0.20, my: 0.26, mouth: 'grin' } },
      function (ctx, R) {
        // 다이아몬드 껍질 — 원 안쪽
        var step = R * 0.30;
        ctx.lineWidth = R * 0.042;
        for (var s = -4; s <= 4; s++) {
          ctx.beginPath();
          ctx.moveTo(-R * 1.2, s * step - R * 1.2);
          ctx.lineTo(R * 1.2, s * step + R * 1.2);
          ctx.strokeStyle = 'rgba(168,100,0,.34)';
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(-R * 1.2, s * step + R * 1.2);
          ctx.lineTo(R * 1.2, s * step - R * 1.2);
          ctx.strokeStyle = 'rgba(126,74,0,.26)';
          ctx.stroke();
        }
        // 껍질 눈
        for (var ix = -3; ix <= 3; ix++) {
          for (var iy = -3; iy <= 3; iy++) {
            var px = (ix + (iy % 2 ? 0.5 : 0)) * step;
            var py = R * 0.34 + iy * step * 0.86;
            if (px * px + py * py > (R * 0.88) * (R * 0.88)) continue;
            ctx.beginPath();
            ctx.arc(px, py, R * 0.036, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,242,164,.62)';
            ctx.fill();
          }
        }
      },
      function (ctx, R) {
        // 왕관 — 위쪽 원 안에서 부채처럼 펼친다(잎 끝은 0.9R 안쪽)
        var by = -R * 0.40;
        var back = [0.21, -0.21, 0.61, -0.61, 0.98, -0.98];
        var backL = [0.34, 0.34, 0.40, 0.40, 0.44, 0.44];
        for (var j = 0; j < back.length; j++) {
          crownLeaf(ctx, R, by, back[j], R * backL[j], '#1B5E28');
        }
        var angs = [0, 0.42, -0.42, 0.80, -0.80, 1.16, -1.16];
        var lens = [0.36, 0.44, 0.44, 0.52, 0.52, 0.58, 0.58];
        for (var i = 0; i < angs.length; i++) {
          crownLeaf(ctx, R, by, angs[i], R * lens[i]);
        }
        // 왕관 밑동
        ctx.beginPath();
        ctx.ellipse(0, by, R * 0.22, R * 0.10, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#2C8B3A';
        ctx.fill();
      });
  }

  /* ---------------------------------------------------------- 10 멜론 */
  function melon(ctx, R) {
    paintFruit(ctx, R, C[10], { hot: '#B9F8C9', gloss: 1.0, face: { ey: 0.02, my: 0.31, mouth: 'open' } },
      function (ctx, R) {
        for (var i = -3; i <= 3; i++) {
          ctx.beginPath();
          ctx.moveTo(i * R * 0.24, -R);
          ctx.quadraticCurveTo(i * R * 0.30, 0, i * R * 0.22, R);
          ctx.strokeStyle = 'rgba(16,110,50,.12)';
          ctx.lineWidth = R * 0.09;
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(240,255,222,.68)';
        ctx.lineWidth = Math.max(0.45, R * 0.019);
        ctx.lineCap = 'round';
        var rand = rnd(311);
        for (var k = 0; k < 13; k++) {
          var y0 = -R + (k / 13) * R * 2;
          var amp = R * (0.16 + rand() * 0.12);
          var sgn = k % 2 ? 1 : -1;
          ctx.beginPath();
          ctx.moveTo(-R, y0);
          ctx.bezierCurveTo(-R * 0.4, y0 + amp * sgn, R * 0.4, y0 - amp * sgn, R, y0 + amp * 0.3 * sgn);
          ctx.stroke();
        }
        for (var k2 = 0; k2 < 9; k2++) {
          var x0 = -R + ((k2 + 0.5) / 9) * R * 2;
          ctx.beginPath();
          ctx.moveTo(x0, -R);
          ctx.bezierCurveTo(x0 + R * 0.18, -R * 0.4, x0 - R * 0.18, R * 0.4, x0 + R * 0.05, R);
          ctx.strokeStyle = 'rgba(240,255,222,.42)';
          ctx.lineWidth = Math.max(0.4, R * 0.014);
          ctx.stroke();
        }
      },
      function (ctx, R) {
        leaf(ctx, R, R * 0.05, -R * 0.70, R * 0.24, R * 0.09, -0.42, '#2E8C46');
        dimple(ctx, R, 0, -R * 0.58, 0.075);
        stem(ctx, R, 0, -R * 0.56, R * 0.22, 0.055, '#6B5A2A', [R * 0.05, R * 0.10]);
      });
  }

  /* ---------------------------------------------------------- 11 수박 */
  function watermelon(ctx, R) {
    paintFruit(ctx, R, C[11], { hot: '#8AEAA4', gloss: 0.95, line: 0.045, face: { ey: 0.02, my: 0.30, mouth: 'grin', blush: false } },
      function (ctx, R) {
        var bands = [-0.86, -0.60, -0.33, -0.07, 0.20, 0.47, 0.73, 0.95];
        for (var i = 0; i < bands.length; i++) {
          var bx = bands[i] * R;
          ctx.beginPath();
          ctx.moveTo(bx - R * 0.06, -R * 1.05);
          ctx.bezierCurveTo(bx + R * 0.16, -R * 0.55, bx - R * 0.14, -R * 0.1, bx + R * 0.08, R * 0.35);
          ctx.bezierCurveTo(bx + R * 0.2, R * 0.7, bx - R * 0.06, R * 0.9, bx - R * 0.02, R * 1.06);
          ctx.strokeStyle = 'rgba(6,60,26,.90)';
          ctx.lineWidth = R * (0.10 + (i % 2 ? 0.035 : 0.05));
          ctx.lineCap = 'round';
          ctx.stroke();
        }
        for (var j = 0; j < bands.length; j++) {
          var lx = bands[j] * R + R * 0.04;
          ctx.beginPath();
          ctx.moveTo(lx, -R * 0.95);
          ctx.quadraticCurveTo(lx + R * 0.08, 0, lx - R * 0.02, R * 0.95);
          ctx.strokeStyle = 'rgba(150,240,170,.18)';
          ctx.lineWidth = R * 0.03;
          ctx.stroke();
        }

        var vg = ctx.createRadialGradient(0, 0, R * 0.55, 0, 0, R * 1.02);
        vg.addColorStop(0, 'rgba(0,40,12,0)');
        vg.addColorStop(1, 'rgba(0,40,12,.42)');
        ctx.fillStyle = vg;
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.fill();
      },
      function (ctx, R) {
        // 낮게 앉은 꼭지 — 원 안쪽에서만
        dimple(ctx, R, 0, -R * 0.58, 0.085);
        stem(ctx, R, 0, -R * 0.56, R * 0.26, 0.06, '#6E5A2A', [R * 0.06, R * 0.14]);
      });
  }

  var PAINTERS = {
    1: cherry, 2: strawberry, 3: grape, 4: tangerine, 5: persimmon,
    6: apple, 7: pear, 8: peach, 9: pineapple, 10: melon, 11: watermelon
  };

  /* ---------------------------------------------------------- 스프라이트 */
  var PAD = 1.56;          // 스프라이트 여백(회전·확대해도 테두리가 뭉개지지 않게 넉넉히)
  var PX_CAP = 900;        // 스프라이트 최대 변(px)
  var DPR_CAP = 2.6;       // 화면 배율 상한
  var cache = {};

  function makeSprite(tier) {
    var info = LIST[tier];
    var r = info.r;
    var S = r * PAD * 2;                       // 게임 안에서 쓰이는 크기(월드 단위)
    var px = Math.max(72, Math.min(PX_CAP, Math.round(S * DPR_CAP)));
    var scale = px / S;

    var cv = document.createElement('canvas');
    cv.width = px;
    cv.height = px;
    var ctx = cv.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(S / 2, S / 2);

    try {
      PAINTERS[tier](ctx, r, C[tier]);
    } catch (e) {
      // 그리기 실패 시 최소한 귀여운 동그란 과일이라도
      var p = circlePath(r);
      fillBody(ctx, p, C[tier], { R: r });
      gloss(ctx, p, r);
      outline(ctx, p, r);
      face(ctx, r, {});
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
    var r = Math.min(w, h) * (pad || 0.38);
    WM.drawSprite(ctx, tier, w / 2, h / 2, r, 0);
  };

  WM.warmSprites = function () {
    for (var t = 1; t <= 11; t++) WM.sprite(t);
  };
})(window);

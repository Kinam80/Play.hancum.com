/* =====================================================================
   SPOT THE DIFFERENCE — 그림 공방 (art.js)
   ---------------------------------------------------------------------
   · 6가지 테마(공원 소풍 · 아늑한 카페 · 바다 항구 · 밤하늘 캠핑 ·
     도서관 · 화실)를 모드별 두 가지 밀도(깔끔한 판 / 빽빽한 판)로 그린다.
   · 장면은 '아이템' 목록과 '차이(diff)' 목록으로 만든다.
     아이템은 draw(state) 함수 하나로 그리고, 차이는 그 아이템의 state만
     바꾼다(색 · 크기 · 각도 · 위치 · 숨김 · 무늬 …).
   · 좌표계는 viewBox 0 0 400 300 (390px 폰에서 1단위 ≈ 0.94px).
   ===================================================================== */
(function (global) {
  'use strict';

  function r1(v) { return Math.round(v * 10) / 10; }
  function gid(id) { return '%P%' + id; }

  /* ---------- SVG 조각 도우미 ---------- */
  function c(x, y, r, fill, ex) { return '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r) + '" fill="' + fill + '"' + (ex ? ' ' + ex : '') + '/>'; }
  function e(x, y, rx, ry, fill, ex) { return '<ellipse cx="' + r1(x) + '" cy="' + r1(y) + '" rx="' + r1(rx) + '" ry="' + r1(ry) + '" fill="' + fill + '"' + (ex ? ' ' + ex : '') + '/>'; }
  function rc(x, y, w, h, rx, fill, ex) { return '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" rx="' + r1(rx) + '" fill="' + fill + '"' + (ex ? ' ' + ex : '') + '/>'; }
  function p(d, fill, ex) { return '<path d="' + d + '" fill="' + fill + '"' + (ex ? ' ' + ex : '') + '/>'; }
  function l(d, stroke, w, ex) { return '<path d="' + d + '" fill="none" stroke="' + stroke + '" stroke-width="' + (w || 1.5) + '" stroke-linecap="round" stroke-linejoin="round"' + (ex ? ' ' + ex : '') + '/>'; }
  function g(tr, inner) { return '<g' + (tr ? ' transform="' + tr + '"' : '') + '>' + inner + '</g>'; }

  /* st: {sc, rot, flip, dx, dy, ...} */
  function place(x, y, st, inner, baseSc) {
    st = st || {};
    var sc = (baseSc === undefined ? 1 : baseSc) * (st.sc === undefined ? 1 : st.sc);
    var rot = st.rot || 0;
    var fx = (st.flip ? -1 : 1) * sc;
    var dx = st.dx || 0, dy = st.dy || 0;
    return '<g transform="translate(' + r1(x + dx) + ' ' + r1(y + dy) + ') rotate(' + r1(rot) + ') scale(' + (Math.round(fx * 1000) / 1000) + ' ' + (Math.round(sc * 1000) / 1000) + ')">' + inner + '</g>';
  }

  function starPts(r, innerRatio, n) {
    n = n || 5; innerRatio = innerRatio || 0.46;
    var pts = [];
    for (var i = 0; i < n * 2; i++) {
      var a = -Math.PI / 2 + i * Math.PI / n;
      var rr = (i % 2 === 0) ? r : r * innerRatio;
      pts.push(r1(Math.cos(a) * rr) + ' ' + r1(Math.sin(a) * rr));
    }
    return 'M' + pts.join(' L') + ' Z';
  }

  /* =====================================================================
     공용 그림들
     ===================================================================== */

  function drawCloud(x, y, st, col, shade) {
    col = col || '#ffffff'; shade = shade || '#dcecfb';
    var inner =
      e(0, 8, 44, 16, shade) +
      c(-24, 2, 17, col) + c(-2, -10, 22, col) + c(22, -2, 19, col) + c(40, 8, 12, col) +
      rc(-42, 0, 94, 22, 11, col) +
      e(-10, -16, 14, 6, '#ffffff', 'opacity=".85"') +
      l('M -34 19 Q 0 26 40 19', shade, 3, 'opacity=".75"');
    return place(x, y, st, inner);
  }

  function drawSun(x, y, st, o) {
    o = o || {};
    var r = o.r || 24, P = o.P || {};
    var col = st.c1 || P.sun, col2 = st.c2 || P.sun2;
    var rays = '';
    var n = st.rays || 12;
    for (var i = 0; i < n; i++) {
      var a = i * Math.PI * 2 / n + 0.2;
      rays += '<line x1="' + r1(Math.cos(a) * r * 1.32) + '" y1="' + r1(Math.sin(a) * r * 1.32) + '" x2="' + r1(Math.cos(a) * r * 1.56) + '" y2="' + r1(Math.sin(a) * r * 1.56) + '" stroke="' + col2 + '" stroke-width="' + r1(r * 0.13) + '" stroke-linecap="round" opacity=".75"/>';
    }
    var inner =
      c(0, 0, r * 1.85, 'url(#' + gid('glow') + ')') +
      rays +
      c(0, 0, r, col) +
      c(0, 0, r, 'url(#' + gid('sunShade') + ')') +
      c(-r * 0.34, -r * 0.36, r * 0.34, '#ffffff', 'opacity=".28"') +
      c(-r * 0.32, -r * 0.06, r * 0.085, '#7a4a21') + c(r * 0.32, -r * 0.06, r * 0.085, '#7a4a21') +
      l('M ' + r1(-r * 0.22) + ' ' + r1(r * 0.24) + ' Q 0 ' + r1(r * 0.42) + ' ' + r1(r * 0.22) + ' ' + r1(r * 0.24), '#7a4a21', Math.max(1.4, r * 0.07)) +
      c(-r * 0.52, r * 0.16, r * 0.12, '#ff9d8a', 'opacity=".55"') + c(r * 0.52, r * 0.16, r * 0.12, '#ff9d8a', 'opacity=".55"');
    return place(x, y, st, inner);
  }

  function drawMoon(x, y, st, o) {
    o = o || {};
    var r = o.r || 22, P = o.P || {};
    var col = st.c1 || P.moon || '#fff0b8';
    var cr = st.crater || P.moonCrater || '#e8d18a';
    var inner =
      c(0, 0, r * 1.9, 'url(#' + gid('moonGlow') + ')') +
      c(0, 0, r, col) +
      c(-r * 0.3, -r * 0.24, r * 0.2, cr, 'opacity=".75"') +
      c(r * 0.28, r * 0.3, r * 0.15, cr, 'opacity=".65"') +
      c(r * 0.34, -r * 0.32, r * 0.1, cr, 'opacity=".55"') +
      c(-r * 0.24, r * 0.36, r * 0.08, cr, 'opacity=".5"') +
      l('M ' + r1(-r * 0.3) + ' ' + r1(r * 0.02) + ' q ' + r1(r * 0.1) + ' ' + r1(r * 0.12) + ' ' + r1(r * 0.2) + ' 0', '#8a6a2a', Math.max(1.3, r * 0.06)) +
      l('M ' + r1(r * 0.12) + ' ' + r1(r * 0.02) + ' q ' + r1(r * 0.1) + ' ' + r1(r * 0.12) + ' ' + r1(r * 0.2) + ' 0', '#8a6a2a', Math.max(1.3, r * 0.06));
    return place(x, y, st, inner);
  }

  function drawStar(x, y, st, o) {
    o = o || {};
    var r = o.r || 5, col = st.c1 || o.col, glow = o.glow;
    var inner = '';
    if (glow) inner += c(0, 0, r * 1.7, 'url(#' + gid('starGlow') + ')');
    inner += p(starPts(r, 0.44, 5), col || '#ffe08a', 'stroke="' + (col || '#ffe08a') + '" stroke-width="' + r1(r * 0.22) + '" stroke-linejoin="round"');
    if (r >= 5) inner += c(-r * 0.15, -r * 0.15, r * 0.22, '#ffffff', 'opacity=".65"');
    return place(x, y, st, inner);
  }

  function drawBird(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, col = st.c1 || o.col || '#5a6a86';
    var inner = l('M -14 0 Q -8 -9 -2 -2 Q 4 -7 11 -5', col, 2.3) + c(-2, 0.2, 1.9, col) + l('M 11 -5 L 15 -6.5 L 12.5 -2.5', col, 1.8);
    return place(x, y, st, inner, s);
  }

  function drawButterfly(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, c1 = st.c1 || o.c1 || '#ff9f6e', c2 = st.c2 || o.c2 || '#ffd0a8';
    var inner =
      e(-7, -3, 7, 9, c1) + e(7, -3, 7, 9, c1) +
      e(-5, 6, 5, 6, c2) + e(5, 6, 5, 6, c2) +
      e(-7, -4, 3, 4, '#ffffff', 'opacity=".35"') + e(7, -4, 3, 4, '#ffffff', 'opacity=".35"') +
      c(-7.5, -3, 2.2, '#5a4030') + c(7.5, -3, 2.2, '#5a4030') +
      e(0, 2, 2.2, 9, '#5a4030') +
      l('M -1 -7 Q -5 -13 -8 -12 M 1 -7 Q 5 -13 8 -12', '#5a4030', 1.3);
    return place(x, y, st, inner, s);
  }

  function drawFlower(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, petal = st.c1 || o.petal || '#ff9dc0', center = o.center || '#ffd166';
    var stem = o.stem || '#4fa65a';
    var inner =
      l('M 0 0 Q -3 -12 1 -24', stem, 2.4) +
      p('M 0 -10 Q -11 -15 -12 -6 Q -4 -4 0 -10 Z', stem) +
      p('M 1 -15 Q 11 -22 12 -12 Q 5 -9 1 -15 Z', stem);
    var n = 5;
    for (var i = 0; i < n; i++) {
      var a = i * Math.PI * 2 / n - Math.PI / 2;
      inner += c(1 + Math.cos(a) * 7, -27 + Math.sin(a) * 7, 5.4, petal);
    }
    inner += c(1, -27, 3.6, center) + c(0, -28, 1.2, '#ffffff', 'opacity=".5"');
    return place(x, y, st, inner, s);
  }

  function drawTuft(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, col = st.c1 || o.col || '#4ea35a';
    return place(x, y, st, l('M -7 0 Q -7 -6 -10 -9 M 0 0 Q 0 -8 1 -12 M 7 0 Q 7 -5 11 -8', col, 2.2), s);
  }

  function drawRoundTree(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, P = o.P;
    var main = st.c1 || P.leaf, dark = st.c2 || P.leafDark, light = st.c3 || P.leafLight;
    var trunk = P.trunk, trunkD = P.trunkDark;
    var inner =
      e(0, 0, 38, 9, '#2f7a3f', 'opacity=".18"') +
      p('M -9 0 L -6 -50 Q 0 -56 6 -50 L 9 0 Z', trunk) +
      p('M -8 0 L -6 -50 L -1 -52 L -2 0 Z', '#ffffff', 'opacity=".12"') +
      l('M 0 -34 L -15 -52 M 0 -30 L 14 -46', trunkD, 4) +
      c(-24, -68, 27, dark) + c(24, -70, 29, dark) + c(0, -62, 30, dark) +
      c(-22, -78, 28, main) + c(22, -80, 30, main) + c(0, -98, 32, main) + c(0, -72, 30, main) +
      c(-16, -94, 16, light, 'opacity=".85"') + c(14, -102, 13, light, 'opacity=".7"') + c(24, -80, 12, light, 'opacity=".45"') +
      c(-30, -66, 8, light, 'opacity=".4"') + c(-2, -56, 9, light, 'opacity=".3"');
    return place(x, y, st, inner, s);
  }

  function drawPine(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, P = o.P;
    var main = st.c1 || P.pine || '#2e6b5e', dark = st.c2 || P.pineDark || '#1f5048', light = st.c3 || P.pineLight || '#3f8a76';
    var inner =
      e(0, 0, 26, 7, '#0d2a2a', 'opacity=".28"') +
      rc(-5, -30, 10, 32, 3, P.trunk || '#6b4a36') +
      p('M 0 -122 L 30 -76 L 16 -78 L 38 -42 L 20 -45 L 44 -8 L -44 -8 L -20 -45 L -38 -42 L -16 -78 L -30 -76 Z', dark) +
      p('M 0 -122 L 26 -82 L 8 -86 L 26 -52 L 6 -56 L 28 -14 L -8 -14 Z', main) +
      p('M 0 -116 L 8 -100 L -3 -98 Z', light, 'opacity=".8"');
    return place(x, y, st, inner, s);
  }

  function drawBush(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, P = o.P;
    var main = st.c1 || P.bush || '#5fbf63', dark = st.c2 || P.bushDark || '#46a252', light = P.bushLight || '#86d884';
    var petals = st.c3 || '#ffd166';
    var inner =
      e(0, 14, 34, 7, '#2f7a3f', 'opacity=".16"') +
      c(-20, 2, 16, dark) + c(0, -6, 20, dark) + c(22, 2, 17, dark) +
      rc(-34, 4, 70, 16, 8, main) +
      c(-20, -1, 15, main) + c(0, -9, 19, main) + c(22, 1, 16, main) +
      c(-12, -7, 8, light, 'opacity=".6"') + c(10, -14, 6, light, 'opacity=".55"') +
      c(-14, 2, 3, petals) + c(8, -4, 3, petals) + c(22, 4, 2.6, petals) + c(-2, 8, 2.4, '#ffffff', 'opacity=".8"');
    return place(x, y, st, inner, s);
  }

  /* 작은 원두/열매가 달린 나무(가을) */
  function drawAutumnTree(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, P = o.P;
    var main = st.c1 || P.leafAutumn || '#f2a14a', dark = st.c2 || st.c2 || '#d97b2f', light = st.c3 || '#ffc56e';
    var inner =
      e(0, 0, 38, 9, '#5a3a1e', 'opacity=".18"') +
      p('M -9 0 L -6 -50 Q 0 -56 6 -50 L 9 0 Z', P.trunk) +
      l('M 0 -34 L -15 -52 M 0 -30 L 14 -46', P.trunkDark, 4) +
      c(-24, -68, 27, dark) + c(24, -70, 29, dark) + c(0, -62, 30, dark) +
      c(-22, -78, 28, main) + c(22, -80, 30, main) + c(0, -98, 32, main) + c(0, -72, 30, main) +
      c(-16, -94, 16, light, 'opacity=".85"') + c(14, -102, 13, light, 'opacity=".7"');
    return place(x, y, st, inner, s);
  }

  function drawMapleLeaf(x, y, st, o) {
    o = o || {};
    var s = o.s || 1, col = st.c1 || o.col || '#e8843c';
    var inner =
      p('M 0 -13 L 4 -6 L 11 -9 L 8 -2 L 14 2 L 6 5 L 5 12 L 0 8 L -5 12 L -6 5 L -14 2 L -8 -2 L -11 -9 L -4 -6 Z', col) +
      l('M 0 8 L 0 15', '#a85a28', 1.6) +
      l('M 0 4 L 0 -8 M 0 2 L -7 0 M 0 2 L 7 0', '#a85a28', 1, 'opacity=".55"');
    return place(x, y, st, inner, s);
  }

  /* =====================================================================
     1. 공원 소풍 — 쉬움(깔끔) / 하드(가을 소풍, 빽빽)
     ===================================================================== */

  function picnicDefsEasy() {
    return '' +
      '<linearGradient id="%P%sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset=".7" stop-color="#cdeeff"/><stop offset="1" stop-color="#effaff"/></linearGradient>' +
      '<radialGradient id="%P%glow"><stop offset="0" stop-color="#fff3b0" stop-opacity=".85"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%sunShade" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#ffe38a"/><stop offset=".55" stop-color="#ffd166"/><stop offset="1" stop-color="#ffb347"/></radialGradient>' +
      '<radialGradient id="%P%starGlow"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".7"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="%P%lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9cdc8b"/><stop offset="1" stop-color="#72c369"/></linearGradient>' +
      '<pattern id="%P%mat0" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#fff4e3"/><rect width="12" height="12" fill="#ef6a6a"/><rect x="12" y="12" width="12" height="12" fill="#ef6a6a"/></pattern>' +
      '<pattern id="%P%mat1" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#eff5ff"/><rect width="12" height="12" fill="#5b8def"/><rect x="12" y="12" width="12" height="12" fill="#5b8def"/></pattern>';
  }

  function lawnTexture(seed, dark, n, y0, y1) {
    var out = '';
    for (var i = 0; i < (n || 30); i++) {
      var x = 8 + ((i * 97 + seed * 37) % 384);
      var y = y0 + ((i * 53 + seed * 23) % (y1 - y0));
      out += '<path d="M' + r1(x) + ' ' + r1(y) + ' q -3 -6 -5 -8 M' + r1(x) + ' ' + r1(y) + ' q 0 -8 1 -10 M' + r1(x) + ' ' + r1(y) + ' q 4 -5 7 -6" stroke="' + dark + '" stroke-width="1.5" fill="none" stroke-linecap="round" opacity=".32"/>';
    }
    return out;
  }

  function picnicBg(P) {
    return '' +
      '<rect width="400" height="300" fill="' + P.sky0 + '"/>' +
      '<rect width="400" height="192" fill="url(#' + gid('sky') + ')"/>' +
      p('M 0 170 Q 58 132 126 158 Q 190 122 258 152 Q 328 128 400 150 L 400 205 L 0 205 Z', P.hillFar) +
      p('M 0 188 Q 100 158 206 180 Q 310 162 400 178 L 400 300 L 0 300 Z', P.hillNear) +
      p('M 0 222 Q 120 196 232 218 Q 330 202 400 214 L 400 300 L 0 300 Z', 'url(#' + gid('lawn') + ')') +
      lawnTexture(3, P.grassDark, 26, 226, 292);
  }

  function blanketItem(st, P) {
    var fill = st.pat === 1 ? 'url(#' + gid('mat1') + ')' : 'url(#' + gid('mat0') + ')';
    var edge = st.pat === 1 ? '#3f6fd6' : '#d95353';
    var inner =
      e(0, 6, 104, 34, '#2f7a3f', 'opacity=".16"') +
      // fringes
      (function () { var s = ''; for (var i = -4; i <= 4; i++) { s += l('M ' + (i * 22) + ' -30 L ' + (i * 22) + ' -36', '#ffffff', 2.4, 'opacity=".85"'); s += l('M ' + (i * 22) + ' 30 L ' + (i * 22) + ' 36', '#ffffff', 2.4, 'opacity=".85"'); } return s; })() +
      rc(-100, -31, 200, 62, 10, fill, 'stroke="' + edge + '" stroke-width="2.5"') +
      rc(-95, -26, 190, 52, 7, 'none', 'stroke="#ffffff" stroke-width="3" opacity=".5"') +
      rc(-98, -29, 196, 16, 8, '#ffffff', 'opacity=".12"');
    return place(0, 0, st, inner);
  }

  function basketItem(st) {
    var body = st.c1 || '#c98a4b', dark = st.c2 || '#a8703a';
    var inner =
      e(0, 24, 30, 7, '#2f7a3f', 'opacity=".16"') +
      // handle
      l('M -22 -6 Q -20 -46 0 -46 Q 20 -46 22 -6', dark, 4.5) +
      // baguette
      '<g transform="rotate(-24 -8 -12)">' + rc(-16, -34, 12, 36, 6, '#f0c179') + l('M -12 -28 L -8 -25 M -12 -20 L -8 -17 M -12 -12 L -8 -9', '#c9913f', 1.8) + '</g>' +
      // napkin cloth
      p('M -24 -8 Q -10 -22 10 -14 Q 22 -10 26 -4 L 20 4 L -20 4 Z', '#ef6a6a') +
      p('M -16 -8 Q -4 -16 8 -11', '#ffffff', 'opacity=".35"') +
      // body
      p('M -28 -6 L 28 -6 L 22 24 Q 0 32 -22 24 Z', body) +
      l('M -26 4 L 26 4 M -24 14 L 24 14', dark, 1.8, 'opacity=".6"') +
      [[-20, -2], [-8, -2], [4, -2], [16, -2]].map(function (q) { return l('M ' + q[0] + ' ' + q[1] + ' L ' + (q[0] + 2) + ' 20', dark, 1.5, 'opacity=".45"'); }).join('') +
      rc(-30, -10, 60, 10, 5, body) +
      rc(-26, -8, 52, 4, 2, '#ffffff', 'opacity=".22"');
    return place(0, 0, st, inner);
  }

  function sandwichPlateItem(st) {
    var inner =
      // plate
      e(0, 8, 30, 11, '#2f7a3f', 'opacity=".14"') +
      e(0, 4, 29, 11, '#ffffff') + e(0, 2, 22, 7, '#f2f6fb') +
      // sandwich 1
      '<g transform="translate(-12 -2) rotate(-10)">' +
      p('M -15 8 L 0 -14 L 15 8 Z', '#f2c57c') +
      p('M -13 4 L 13 4', '#7cc96f', 'stroke="#7cc96f" stroke-width="3.5"') +
      p('M -12 1 L 12 1', '#ff8a7a', 'stroke="#ff8a7a" stroke-width="2.6"') +
      p('M -14 0 L 0 -18 L 14 0 Z', '#f7d590', 'opacity=".96"') +
      l('M -8 -4 L -2 -10', '#ffffff', 1.6, 'opacity=".6"') +
      '</g>' +
      // sandwich 2
      '<g transform="translate(10 2) rotate(8)">' +
      p('M -13 8 L 0 -11 L 13 8 Z', '#f2c57c') +
      p('M -11 4 L 11 4', '#7cc96f', 'stroke="#7cc96f" stroke-width="3.2"') +
      p('M -10 1 L 10 1', '#ffd166', 'stroke="#ffd166" stroke-width="2.6"') +
      p('M -12 0 L 0 -15 L 12 0 Z', '#f7d590', 'opacity=".96"') +
      '</g>';
    return place(0, 0, st, inner);
  }

  function cupItem(st) {
    var cup = st.c1 || '#ffffff', band = st.c2 || '#ff9f5a';
    var inner =
      e(0, 14, 14, 4, '#2f7a3f', 'opacity=".16"') +
      l('M 4 -12 L 9 -28', '#ff7b7b', 3) +
      p('M -11 -8 L 11 -8 L 8 14 Q 0 18 -8 14 Z', cup) +
      p('M -10 0 L 10 0 L 9 7 Q 0 10 -9 7 Z', band) +
      rc(-12, -12, 24, 5, 2.5, '#ffe3c4') +
      l('M -5 -5 L -4 9', '#ffffff', 2, 'opacity=".6"');
    return place(0, 0, st, inner);
  }

  function appleItem(st, P) {
    var col = st.c1 || '#e85b5b';
    var inner =
      e(0, 8, 9, 3, '#2f7a3f', 'opacity=".18"') +
      c(0, 0, 9.5, col) +
      c(-3.2, -3.4, 2.8, '#ffffff', 'opacity=".35"') +
      l('M 0 -8 Q 1 -13 3 -15', '#7a5230', 2) +
      p('M 3 -14 Q 11 -20 12 -12 Q 7 -11 3 -14 Z', '#5fbf63') +
      (st.leafHidden ? '' : '');
    return place(0, 0, st, inner);
  }

  function ballItem(st) {
    var col = st.c1 || '#ff8a5c', col2 = st.c2 || '#ffffff';
    var inner =
      e(0, 12, 14, 4, '#2f7a3f', 'opacity=".18"') +
      c(0, 0, 14, col) +
      p('M -13 -4 Q 0 -12 13 -4 Q 0 2 -13 -4 Z', col2, 'opacity=".9"') +
      p('M -10 9 Q 0 3 10 9 Q 0 15 -10 9 Z', col2, 'opacity=".9"') +
      c(-5, -6, 3, '#ffffff', 'opacity=".4"');
    return place(0, 0, st, inner);
  }

  function catItem(st, P) {
    var body = st.c1 || P.cat || '#f5a24a', dark = st.c2 || P.catDark || '#df8a38', cream = P.catCream || '#fff1dc';
    var inner =
      e(0, 25, 20, 5, '#2f7a3f', 'opacity=".16"') +
      l('M 12 14 Q 32 18 30 -2 Q 29 -12 22 -9', dark, 6.5) +
      e(0, 8, 16, 17, body) +
      e(0, 11, 9.5, 12, cream) +
      (st.spot ? c(9, 6, 5, st.spot) + c(10.5, 8.5, 2.2, st.spot) + c(7.4, 4.2, 1.6, '#ffffff', 'opacity=".35"') : '') +
      e(-7, 24, 6, 4, cream) + e(7, 24, 6, 4, cream) +
      c(0, -13, 13.5, body) +
      p('M -12 -21 L -11 -36 L -2 -26 Z', body) +
      p('M 12 -21 L 11 -36 L 2 -26 Z', body) +
      p('M -10.4 -23 L -10.4 -32 L -4 -26 Z', '#ffc2b5') +
      p('M 10.4 -23 L 10.4 -32 L 4 -26 Z', '#ffc2b5') +
      l('M -4 -27 L -3 -22 M 1 -28 L 1 -22 M 5 -27 L 4 -22', dark, 2) +
      l('M -7.5 -13 q 3 -3.4 6 0 M 1.5 -13 q 3 -3.4 6 0', '#4a3528', 2.2) +
      p('M -2.4 -10 L 2.4 -10 L 0 -7.6 Z', '#f07a7a') +
      l('M 0 -7.6 q -3 3 -5.5 0 M 0 -7.6 q 3 3 5.5 0', '#4a3528', 1.5) +
      l('M -8.5 -9 L -16 -10.5 M -8.5 -6.5 L -16 -4.5 M 8.5 -9 L 16 -10.5 M 8.5 -6.5 L 16 -4.5', '#4a3528', 1.1, 'opacity=".65"') +
      c(-10, -9.5, 2.4, '#ff9d8a', 'opacity=".55"') + c(10, -9.5, 2.4, '#ff9d8a', 'opacity=".55"');
    return place(0, 0, st, inner);
  }

  function kiteItem(st, P) {
    var c1 = st.c1 || P.kite1 || '#ff6b6b', c2 = st.c2 || P.kite2 || '#ffd166', c3 = st.c3 || P.kite3 || '#5ec8e5', c4 = st.c4 || P.kite4 || '#7b68ee';
    var tail = st.tail === 0 ? '' :
      l('M 0 26 Q 20 46 4 62 Q -9 76 8 90', '#8a6a4a', 1.5, 'opacity=".75"') +
      p('M 14 44 l -6 -5 l -2 8 Z', c4) + p('M 14 44 l 7 -4 l 1 8 Z', c4) +
      p('M -2 68 l -6 -5 l -1 8 Z', c2) + p('M -2 68 l 7 -5 l 2 8 Z', c2) +
      p('M 8 88 l -6 -4 l 0 8 Z', c3) + p('M 8 88 l 7 -3 l 1 7 Z', c3);
    var inner =
      // string to the tree side (off toward bottom-left)
      l('M 0 24 Q 70 112 210 178', '#8a6a4a', 1.3, 'opacity=".7"') +
      tail +
      p('M 0 -28 L 24 0 L 0 -28 Z', c1) + p('M 0 -28 L -24 0 L 0 -28 Z', c2) +
      p('M 24 0 L 0 28 L 24 0 Z', c3) + p('M -24 0 L 0 28 L -24 0 Z', c1) +
      p('M 0 -28 L 24 0 L 0 28 L -24 0 Z', 'none', 'stroke="#ffffff" stroke-width="2" opacity=".75"') +
      l('M -24 0 L 24 0 M 0 -28 L 0 28', '#ffffff', 1.6, 'opacity=".7"') +
      c(-5, -7, 4, '#ffffff', 'opacity=".28"');
    return inner;
  }

  function buildPicnicEasy() {
    var P = {
      sky0: '#eaf8ff', hillFar: '#c8edb8', hillNear: '#a6e094', grassDark: '#4ea35a',
      leaf: '#57b85a', leafDark: '#3f9e4f', leafLight: '#83d685',
      trunk: '#9a6a44', trunkDark: '#7d5232',
      bush: '#5fbf63', bushDark: '#46a252', bushLight: '#86d884',
      sun: '#ffd166', sun2: '#ffb347',
      cat: '#f5a24a', catDark: '#df8a38', catCream: '#fff1dc',
      kite1: '#ff6b6b', kite2: '#ffd166', kite3: '#5ec8e5', kite4: '#7b68ee'
    };
    var B = new Builder();
    B.defs(picnicDefsEasy());
    B.bg(picnicBg(P));

    /* --- 하늘 --- */
    B.item('cloudL', 70, 54, 2, function (st) { return drawCloud(70, 52, st, '#ffffff', '#d9ecfb'); });
    B.item('cloudR', 226, 40, 2, function (st) { return drawCloud(226, 36, st, '#ffffff', '#d9ecfb'); }, { sc: 0.82 });
    B.item('sun', 332, 50, 2, function (st) { return drawSun(332, 50, st, { r: 25, P: P }); });
    B.item('kite', 286, 96, 3, function (st) { return place(286, 96, Object.assign({ rot: 6 }, st), kiteItem(st, P)); });
    B.item('bird1', 148, 78, 3, function (st) { return drawBird(148, 78, st, { s: 0.95, col: '#5a6a86' }); });
    B.item('bird2', 168, 66, 3, function (st) { return drawBird(168, 66, st, { s: 0.7, col: '#5a6a86' }); });

    /* --- 풀밭 --- */
    B.item('treeBig', 68, 236, 4, function (st) { return drawRoundTree(68, 236, st, { P: P }); });
    B.item('bushR', 352, 232, 4, function (st) { return drawBush(352, 232, st, { P: P }); }, { sc: 0.92 });
    B.item('tuftL', 34, 250, 3, function (st) { return drawTuft(34, 250, st, { col: '#4ea35a' }); });
    B.item('tuftM', 250, 292, 3, function (st) { return drawTuft(250, 292, st, { col: '#4ea35a' }); });

    /* --- 소풍 --- */
    B.item('mat', 200, 250, 5, function (st) { return place(200, 250, st, blanketItem(st, P)); });
    B.item('basket', 276, 228, 6, function (st) { return place(276, 228, st, basketItem(st)); });
    B.item('cat', 150, 228, 7, function (st) { return place(150, 228, st, catItem(st, P)); });
    B.item('plate', 212, 258, 7, function (st) { return place(212, 258, st, sandwichPlateItem(st)); }, { sc: 0.92 });
    B.item('cup', 246, 254, 7, function (st) { return place(246, 254, st, cupItem(st)); });
    B.item('apple', 186, 266, 7, function (st) { return place(186, 266, st, appleItem(st, P)); });
    B.item('ball', 336, 262, 7, function (st) { return place(336, 262, st, ballItem(st)); });

    /* --- 꽃 --- */
    B.item('flowerA', 32, 286, 6, function (st) { return drawFlower(32, 286, st, { s: 1.0, petal: '#ff9dc0', center: '#ffd166' }); });
    B.item('flowerB', 102, 292, 6, function (st) { return drawFlower(102, 292, st, { s: 0.85, petal: '#ffd166', center: '#ff9f5a' }); });
    B.item('flowerC', 372, 282, 6, function (st) { return drawFlower(372, 282, st, { s: 0.9, petal: '#c5a3ff', center: '#ffd166' }); });
    B.item('flowerD', 306, 292, 6, function (st) { return drawFlower(306, 292, st, { s: 0.75, petal: '#ff9dc0', center: '#ffd166' }); });

    /* --- 차이 3개 (한눈에 보이는 큼직한 차이) --- */
    B.diff({ id: 'matColor', tier: 1, kind: 'recolor', item: 'mat', state: { pat: 1 }, x: 200, y: 250, r: 74,
      desc: '피크닉 매트 색 (빨강 체크 → 파랑 체크)', from: '#ef6a6a', to: '#5b8def' });
    B.diff({ id: 'catGone', tier: 1, kind: 'hide', item: 'cat', state: { hidden: true }, x: 150, y: 226, r: 30,
      desc: '매트 위 고양이 있음/없음' });
    B.diff({ id: 'kiteGone', tier: 1, kind: 'hide', item: 'kite', state: { hidden: true }, x: 286, y: 98, r: 36,
      desc: '하늘의 연 있음/없음' });
    return B.scene('공원 소풍', '화창한 봄날, 매트 위 고양이와 함께');
  }

  /* Builder */
  function Builder() { this.items = []; this.diffs = []; this._bg = ''; this._defs = ''; this._title = ''; this._sub = ''; }
  Builder.prototype.defs = function (s) { this._defs = s; return this; };
  Builder.prototype.bg = function (s) { this._bg = s; return this; };
  Builder.prototype.bgAdd = function (s) { this._bg += s; return this; };
  Builder.prototype.item = function (id, x, y, z, draw, base) { this.items.push({ id: id, z: z, draw: draw, base: base || {} }); return this; };
  Builder.prototype.diff = function (d) { if (!d.tier) d.tier = 3; this.diffs.push(d); return this; };
  Builder.prototype.scene = function (title, sub) {
    return { title: title, sub: sub || '', defs: this._defs, bg: this._bg, items: this.items, diffs: this.diffs };
  };

  /* =====================================================================
     무대 만들기 · 그리기
     ===================================================================== */

  function renderInner(scene, activeDiffIds, prefix) {
    var mods = {};
    (activeDiffIds || []).forEach(function (d) {
      var def = null;
      for (var i = 0; i < scene.diffs.length; i++) if (scene.diffs[i].id === d) { def = scene.diffs[i]; break; }
      if (def) {
        if (!mods[def.item]) mods[def.item] = {};
        for (var k in def.state) mods[def.item][k] = def.state[k];
      }
    });
    return renderWithMods(scene, mods, prefix);
  }

  function renderWithMods(scene, mods, prefix) {
    var sorted = scene.items.slice().sort(function (a, b) { return a.z - b.z || 0; });
    var body = '';
    sorted.forEach(function (it) {
      var st = {};
      var k;
      for (k in it.base) st[k] = it.base[k];
      if (mods[it.id]) for (k in mods[it.id]) st[k] = mods[it.id][k];
      if (st.hidden) return;
      body += it.draw(st);
    });
    var full = '<defs>' + scene.defs + '</defs>' + scene.bg + body;
    return full.split('%P%').join(prefix);
  }

  /* =====================================================================
     2. 아늑한 카페 — 쉬움(깔끔) / 하드(디저트 카페, 빽빽)
     ===================================================================== */
  function cafeDefs() {
    return '' +
      '<linearGradient id="%P%wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7ea"/><stop offset="1" stop-color="#f6e2c9"/></linearGradient>' +
      '<linearGradient id="%P%floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dba97a"/><stop offset="1" stop-color="#bf8958"/></linearGradient>' +
      '<linearGradient id="%P%winSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset="1" stop-color="#e8f8ff"/></linearGradient>' +
      '<radialGradient id="%P%glow"><stop offset="0" stop-color="#fff0b0" stop-opacity=".8"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%sunShade" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#ffe38a"/><stop offset=".55" stop-color="#ffd166"/><stop offset="1" stop-color="#ffb347"/></radialGradient>' +
      '<clipPath id="%P%winClip"><rect x="276" y="52" width="78" height="114" rx="8"/></clipPath>';
  }

  function cafeBg(P) {
    var s = '' +
      rc(0, 0, 400, 300, 0, 'url(#' + gid('wall') + ')') +
      // wallpaper stripes
      (function () { var o = ''; for (var x = 6; x < 400; x += 28) o += rc(x, 0, 12, 176, 0, '#f4dcc0', 'opacity=".35"'); return o; })() +
      // wainscot
      rc(0, 176, 400, 58, 0, '#a9c9a3') +
      rc(0, 174, 400, 5, 0, '#8db289') +
      (function () { var o = ''; for (var x = 14; x < 400; x += 34) o += rc(x, 182, 2.5, 48, 1, '#8db289', 'opacity=".55"'); return o; })() +
      // floor
      rc(0, 232, 400, 68, 0, 'url(#' + gid('floor') + ')') +
      rc(0, 230, 400, 5, 0, '#8a5f3c', 'opacity=".55"') +
      (function () {
        var o = ''; var y;
        for (y = 246; y < 300; y += 17) o += rc(0, y, 400, 1.6, 0, '#a8744a', 'opacity=".5"');
        for (var i = 0; i < 9; i++) { var xx = 20 + i * 46; o += rc(xx, 232, 1.6, 12, 0, '#a8744a', 'opacity=".4"'); o += rc(xx + 16, 246, 1.6, 17, 0, '#a8744a', 'opacity=".4"'); o += rc(xx - 8, 263, 1.6, 17, 0, '#a8744a', 'opacity=".4"'); o += rc(xx + 20, 280, 1.6, 17, 0, '#a8744a', 'opacity=".4"'); }
        return o;
      })() +
      // window glass + far view
      '<g clip-path="url(#' + gid('winClip') + ')">' +
      rc(276, 52, 78, 114, 0, 'url(#' + gid('winSky') + ')') +
      p('M 276 142 Q 298 128 318 140 Q 338 126 354 138 L 354 168 L 276 168 Z', P.winHill || '#b5e3a8') +
      p('M 276 152 Q 304 142 330 150 Q 344 146 354 148 L 354 168 L 276 168 Z', P.winHill2 || '#93d488') +
      '</g>' +
      // window frame
      rc(276, 52, 78, 114, 8, 'none', 'stroke="#fffaf2" stroke-width="8"') +
      rc(276, 52, 78, 114, 8, 'none', 'stroke="#e2cfb4" stroke-width="1.5"') +
      rc(312.5, 56, 5, 106, 0, '#fffaf2') + rc(280, 106.5, 70, 5, 0, '#fffaf2') +
      rc(264, 164, 102, 11, 5, '#fffaf2') + rc(264, 172, 102, 4, 2, '#d9c3a4') +
      // curtain rod
      rc(260, 45, 110, 4.5, 2.2, '#b98252') + c(258, 47.2, 4, '#b98252') + c(372, 47.2, 4, '#b98252');
    return s;
  }

  function drawLamp(x, y, st, o) {
    o = o || {};
    var col = st.c1 || o.c1 || '#7fd0c0', dark = o.dark || '#5db3a3', top = o.top === undefined ? 56 : o.top;
    var inner =
      l('M 0 ' + (-top) + ' L 0 -12', '#7a6a5a', 2.4) +
      c(0, 3, 34, 'url(#' + gid('glow') + ')') +
      p('M -24 14 L -13 -15 Q 0 -19 13 -15 L 24 14 Z', col) +
      p('M -13 -15 Q 0 -19 13 -15 L 11 -6 Q 0 -10 -11 -6 Z', '#ffffff', 'opacity=".3"') +
      e(0, 14, 24, 5, dark) +
      c(0, 18, 5.5, '#fff4b8') +
      c(-2, 17, 2, '#ffffff', 'opacity=".8"');
    return place(x, y, st, inner);
  }

  function drawJar(x, y, st, o) {
    o = o || {};
    var fill = o.fill || '#f2b94b', lid = st.c1 || o.lid || '#e8b84f';
    var inner =
      e(0, 17, 11, 3, '#8a5f3c', 'opacity=".16"') +
      rc(-11, -9, 22, 26, 6, '#fdf6ea', 'stroke="#e6d5be" stroke-width="1.4"') +
      rc(-8.5, o.fillY === undefined ? 0 : o.fillY, 17, o.fillH === undefined ? 15 : o.fillH, 3, fill) +
      rc(-7, 1, 14, 8, 2.5, '#fffdf8', 'opacity=".92"') +
      l('M -5 3 L 5 3 M -5 7 L 2 7', '#c9b28f', 1.4) +
      rc(-11.5, -15, 23, 7, 3, lid) +
      rc(-9.5, -18, 19, 4, 2, lid, 'opacity=".85"') +
      l('M 6 -6 L 6 11', '#ffffff', 2, 'opacity=".5"');
    return place(x, y, st, inner);
  }

  function drawShelfPlant(x, y, st, o) {
    o = o || {};
    var leaf = st.c1 || '#63b96a', pot = o.pot || '#e5986a';
    var inner =
      e(0, 19, 12, 3, '#8a5f3c', 'opacity=".15"') +
      p('M -11 4 L 11 4 L 8 19 Q 0 22 -8 19 Z', pot) +
      rc(-12, 1, 24, 6, 3, pot) +
      l('M 0 2 Q -2 -12 -10 -20 M 0 2 Q 2 -14 9 -24 M 0 2 Q 0 -16 1 -28', '#4fa65a', 2.2) +
      e(-10, -20, 7, 4.5, leaf, 'transform="rotate(-28 -10 -20)"') +
      e(9, -24, 7, 4.5, leaf, 'transform="rotate(26 9 -24)"') +
      e(1, -28, 7, 4.8, leaf) +
      e(-1, -6, 6, 4, leaf, 'transform="rotate(-18 -1 -6)"');
    return place(x, y, st, inner);
  }

  function drawCurtain(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#f3a6a6', dark = o.dark || '#e08e8e';
    var inner =
      p('M -13 0 L 13 0 Q 15 30 5 46 Q 3 56 11 78 L 11 88 L -11 88 L -11 78 Q -3 56 -5 46 Q -15 30 -13 0 Z', col) +
      l('M -5 2 Q -6 28 0 46 M 5 2 Q 6 28 1 46 M -6 60 Q -5 74 -7 86 M 6 60 Q 5 74 7 86', dark, 1.6, 'opacity=".7"') +
      rc(-8, 48, 16, 6, 3, '#fff3d6') +
      p('M -8 51 L -17 46 L -15 56 Z', '#fff3d6') + p('M 8 51 L 17 46 L 15 56 Z', '#fff3d6');
    return place(x, y, st, inner);
  }

  function drawRug(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#ef8b7e', light = o.light || '#ffe9d6', dark = o.dark || '#d97266';
    var inner =
      e(0, 0, 142, 28, '#7a4f32', 'opacity=".13"') +
      (function () { var s = ''; for (var i = -8; i <= 8; i++) { s += l('M ' + (i * 17) + ' -27 L ' + (i * 18) + ' -33', light, 2.2); s += l('M ' + (i * 17) + ' 27 L ' + (i * 18) + ' 33', light, 2.2); } return s; })() +
      e(0, 0, 140, 27, col) +
      e(0, 0, 118, 21, light, 'opacity=".85"') +
      e(0, 0, 104, 17, col) +
      e(0, 0, 78, 11, light, 'opacity=".8"') +
      e(0, 0, 60, 7, dark, 'opacity=".65"');
    return place(x, y, st, inner);
  }

  function drawTable(x, y, st, o) {
    o = o || {};
    var wood = '#d6a065', woodD = '#b5814a', woodL = '#e8bd8b';
    var inner =
      e(0, 54, 98, 13, '#7a4f32', 'opacity=".18"') +
      rc(-74, 2, 15, 58, 5, woodD) + rc(59, 2, 15, 58, 5, woodD) +
      l('M -64 38 L 64 38', woodD, 6) +
      rc(-102, -14, 204, 20, 10, woodD) +
      e(0, -14, 102, 24, wood) +
      e(0, -16, 94, 19, woodL, 'opacity=".55"') +
      e(0, -19, 66, 10, '#ffffff', 'opacity=".16"');
    return place(x, y, st, inner);
  }

  function drawMug(x, y, st, o) {
    o = o || {};
    var mug = st.c1 || '#fffaf2', band = st.c2 || '#ef8a7a', drink = '#c98a5a';
    var steam = st.steam === 0 ? '' :
      l('M -5 -20 Q -10 -28 -4 -36 M 5 -20 Q 1 -30 7 -38', '#b9a898', 3, 'opacity=".65"');
    var inner =
      e(0, 13, 21, 6, '#8a5f3c', 'opacity=".16"') +
      e(0, 10, 20, 6, '#ffffff') +
      l('M 13 -3 Q 24 -4 22 4 Q 20 10 11 8', mug, 4.5) +
      p('M -14 -9 L 14 -9 L 12 9 Q 0 14 -12 9 Z', mug) +
      p('M -13 -2 L 13 -2 L 12 5 Q 0 9 -12 5 Z', band) +
      e(0, -9, 14, 4.5, '#f2ead9') + e(0, -8.5, 11.5, 3.2, drink) +
      l('M -8 -6 L -7 8', '#ffffff', 2, 'opacity=".55"') +
      steam;
    return place(x, y, st, inner);
  }

  function drawCake(x, y, st, o) {
    o = o || {};
    var n = st.berries === undefined ? 3 : st.berries;
    var berries = '';
    for (var i = 0; i < n; i++) {
      var bx = n === 1 ? 0 : -11 + i * (22 / (n - 1));
      berries += c(bx, -15, 4.6, '#e8525f') + c(bx - 1.4, -16.6, 1.5, '#ffffff', 'opacity=".5"') + p('M ' + bx + ' -19 l -3 -2.5 l 3 -1 l 3 1 Z', '#5fbf63');
    }
    var inner =
      e(0, 13, 30, 8, '#8a5f3c', 'opacity=".15"') +
      e(0, 9, 27, 7.5, '#ffffff') + e(0, 8, 21, 5, '#f2ede4') +
      rc(-18, -10, 36, 20, 5, '#fff6e6') +
      rc(-18, -1, 36, 6, 0, '#ffb7c5') +
      rc(-18, 5, 36, 5, 0, '#f2c57c') +
      p('M -18 -8 Q -14 -13 -9 -9 Q -4 -14 1 -9 Q 6 -14 11 -9 Q 15 -13 18 -8 L 18 -5 L -18 -5 Z', '#fffaf4') +
      berries +
      l('M 12 -8 L 12 8', '#ffffff', 2, 'opacity=".4"');
    return place(x, y, st, inner);
  }

  function drawBook(x, y, st, o) {
    o = o || {};
    var cover = st.c1 || '#5ab5c9';
    var inner =
      e(0, 8, 26, 5, '#8a5f3c', 'opacity=".14"') +
      '<g transform="rotate(-5)">' +
      rc(-25, -3, 50, 11, 3, '#fff8ea') +
      rc(-25, -9, 50, 11, 3, cover) +
      rc(-21, -7, 38, 2.4, 1, '#ffffff', 'opacity=".28"') +
      rc(14, -9, 5, 11, 1.5, '#ffffff', 'opacity=".75"') +
      '</g>';
    return place(x, y, st, inner);
  }

  function drawVase(x, y, st, o) {
    o = o || {};
    var v = o.v || '#f3d7b5', f1 = '#ff9dc0', f2 = '#ffd166';
    var inner =
      l('M 0 -8 Q -2 -22 -9 -32 M 0 -8 Q 2 -22 8 -34 M 0 -8 Q 0 -20 0 -36', '#4fa65a', 2.2) +
      c(-9, -33, 5, f1) + c(8, -35, 5, f1) + c(0, -37, 5, f2) +
      c(-9, -33, 1.8, '#fff3b0') + c(8, -35, 1.8, '#fff3b0') + c(0, -37, 1.8, '#ff9f5a') +
      p('M -8 -10 L 8 -10 Q 13 -2 8 10 Q 0 14 -8 10 Q -13 -2 -8 -10 Z', v) +
      l('M -5 -4 Q -7 2 -5 8', '#ffffff', 2, 'opacity=".45"');
    return place(x, y, st, inner);
  }

  function drawFloorPlant(x, y, st, o) {
    o = o || {};
    var leaf = st.c1 || '#4fae62', leaf2 = '#3d9452', pot = o.pot || '#d98b62', off = st.leafOff;
    var leaves = [
      { lx: -4, ly: -6, a: -34, rx: 9, ry: 19 },
      { lx: 4, ly: -8, a: 30, rx: 9, ry: 20 },
      { lx: -2, ly: -14, a: -12, rx: 9, ry: 21 },
      { lx: 6, ly: -2, a: 62, rx: 8, ry: 16 },
      { lx: -8, ly: 0, a: -66, rx: 8, ry: 16 }
    ];
    var lv = '';
    leaves.forEach(function (q, i) {
      if (off === i) return;
      lv += l('M 0 0 Q ' + (q.lx * 0.5) + ' ' + (q.ly - 4) + ' ' + q.lx + ' ' + q.ly, '#3d9452', 2.4) +
        '<g transform="translate(' + q.lx + ' ' + q.ly + ') rotate(' + q.a + ')">' +
        e(0, -17, q.rx, q.ry, i % 2 ? leaf2 : leaf) +
        l('M 0 -2 L 0 -32', '#2f7a45', 1.4, 'opacity=".5"') +
        e(-3, -20, 2.5, 7, '#ffffff', 'opacity=".18"') +
        '</g>';
    });
    var inner =
      e(0, 32, 22, 5, '#7a4f32', 'opacity=".18"') +
      lv +
      p('M -19 0 L 19 0 L 14 32 Q 0 38 -14 32 Z', pot) +
      rc(-22, -5, 44, 9, 4.5, pot) +
      rc(-19, -4, 38, 3, 1.5, '#ffffff', 'opacity=".25"') +
      e(0, -1, 16, 3.5, '#7a4f32');
    return place(x, y, st, inner);
  }

  function drawCatSleep(x, y, st, o) {
    o = o || {};
    var body = st.c1 || '#f5a24a', dark = st.c2 || '#df8a38', cream = '#fff1dc';
    var tail = st.tail || dark;
    var inner =
      e(0, 17, 36, 7, '#7a4f32', 'opacity=".16"') +
      l('M 24 12 Q 40 16 34 2 Q 30 -5 24 2', tail, 7) +
      e(0, 4, 31, 17, body) +
      e(-2, 11, 20, 8, cream, 'opacity=".95"') +
      l('M 2 -10 q 8 4 16 1 M 8 -13 q 6 3 12 1', dark, 2.2) +
      c(-25, 2, 14, body) +
      p('M -36 -7 L -35 -22 L -26 -12 Z', body) + p('M -22 -9 L -16 -21 L -14 -8 Z', body) +
      p('M -34 -9 L -34 -18 L -28 -12 Z', '#ffc2b5') + p('M -22 -11 L -18 -18 L -17 -9 Z', '#ffc2b5') +
      l('M -32 0 q 3 3 6 0 M -24 0 q 3 3 6 0', '#4a3528', 2) +
      p('M -27 4 L -23 4 L -25 6.4 Z', '#f07a7a') +
      l('M -25 6.4 q -2.5 2.4 -4.5 0 M -25 6.4 q 2.5 2.4 4.5 0', '#4a3528', 1.3) +
      l('M -30 3 L -37 1 M -30 6 L -37 7 M -20 3 L -13 1', '#4a3528', 1.1, 'opacity=".65"') +
      (st.whiskerOff === 1 ? '' : l('M -20 6 L -13 7', '#4a3528', 1.1, 'opacity=".65"')) +
      e(-14, 18, 6, 3.4, cream) + e(2, 19, 6, 3.4, cream) +
      l('M 12 -2 q 5 3 5 9 M 4 -4 q 5 4 5 10', dark, 2.2, 'opacity=".8"');
    return place(x, y, st, inner);
  }

  /* ---------- 쉬움: 아늑한 카페 ---------- */
  function buildCafeEasy() {
    var P = { winHill: '#b5e3a8', winHill2: '#93d488' };
    var B = new Builder();
    B.defs(cafeDefs());
    B.bg(cafeBg(P));

    // 커튼
    B.item('curtainL', 277, 50, 6, function (st) { return drawCurtain(277, 50, st, {}); });
    B.item('curtainR', 353, 50, 6, function (st) { return drawCurtain(353, 50, Object.assign({ flip: true }, st), {}); });
    // 창밖
    B.item('winCloud', 302, 80, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawCloud(302, 78, st, '#ffffff', '#d9ecfb') + '</g>'; }, { sc: 0.56 });
    B.item('winSun', 337, 68, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawSun(337, 68, st, { r: 9, P: { sun: '#ffd166', sun2: '#ffb347' } }) + '</g>'; });

    // 선반
    B.bgAdd(rc(20, 96, 192, 10, 5, '#b98252') + p('M 34 106 L 46 106 L 34 122 Z', '#a8744a') + p('M 198 106 L 186 106 L 198 122 Z', '#a8744a') + rc(20, 96, 192, 3, 1.5, '#ffffff', 'opacity=".22"'));
    B.item('jar1', 48, 80, 7, function (st) { return drawJar(48, 80, st, { fill: '#f2b94b', lid: '#e8b84f' }); });
    B.item('jar2', 82, 80, 7, function (st) { return drawJar(82, 80, st, { fill: '#e8789a', lid: '#e8b84f' }); });
    B.item('jar3', 116, 80, 7, function (st) { return drawJar(116, 80, st, { fill: '#8fd6b4', lid: '#e8b84f' }); });
    B.item('shelfPlant', 162, 78, 7, function (st) { return drawShelfPlant(162, 78, st, { pot: '#e5986a' }); });

    // 조명
    B.item('lamp1', 128, 56, 8, function (st) { return drawLamp(128, 56, st, { c1: '#5fc7b5', dark: '#46ad9c', top: 56 }); });
    B.item('lamp2', 234, 46, 8, function (st) { return drawLamp(234, 46, st, { c1: '#f3b3a0', dark: '#dd9380', top: 46 }); });

    // 바닥
    B.item('rug', 196, 270, 9, function (st) { return drawRug(196, 270, st, { light: '#ffe9d6', dark: '#c95d52' }); });
    B.item('plant', 36, 258, 10, function (st) { return drawFloorPlant(36, 258, st, { pot: '#d98b62' }); });
    B.item('cat', 338, 264, 11, function (st) { return drawCatSleep(338, 264, st, {}); });

    // 테이블
    B.item('table', 196, 232, 12, function (st) { return drawTable(196, 232, st, {}); });
    B.item('mug', 158, 203, 14, function (st) { return drawMug(158, 203, st, { c1: '#fffaf2', c2: '#ef8a7a' }); });
    B.item('cake', 224, 205, 14, function (st) { return drawCake(224, 205, st, {}); });
    B.item('book', 114, 207, 14, function (st) { return drawBook(114, 207, st, { c1: '#5ab5c9' }); });
    B.item('vase', 270, 200, 14, function (st) { return drawVase(270, 200, st, {}); });

    /* --- 차이 3개 (큼직한 차이) --- */
    B.diff({ id: 'rugColor', tier: 1, kind: 'recolor', item: 'rug', state: { c1: '#6f9fe8' }, x: 196, y: 272, r: 76,
      desc: '바닥 러그 색 (산호빛 빨강 → 파랑)', from: '#ef8b7e', to: '#6f9fe8' });
    B.diff({ id: 'lampColor', tier: 1, kind: 'recolor', item: 'lamp1', state: { c1: '#ff86a6' }, x: 128, y: 58, r: 28,
      desc: '천장 조명 갓 색 (민트 → 분홍)', from: '#5fc7b5', to: '#ff86a6' });
    B.diff({ id: 'catGone', tier: 1, kind: 'hide', item: 'cat', state: { hidden: true }, x: 338, y: 264, r: 36,
      desc: '바닥에서 자고 있는 고양이 있음/없음' });
    return B.scene('아늑한 카페', '창가에 앉아 커피 한 잔, 고양이는 꿈나라');
  }

  /* ---------- 하드: 디저트 카페 (빽빽한 판) ---------- */
  function drawBunting(x0, y0, x1, y1, cx, cy, n, cols, st) {
    var inner = '';
    var i;
    for (i = 0; i < n; i++) {
      var t = (i + 0.5) / n;
      var mt = 1 - t;
      var px = mt * mt * x0 + 2 * mt * t * cx + t * t * x1;
      var py = mt * mt * y0 + 2 * mt * t * cy + t * t * y1;
      var col = i === st.altIdx ? st.alt : cols[i % cols.length];
      inner += p('M ' + r1(px - 9) + ' ' + r1(py) + ' L ' + r1(px + 9) + ' ' + r1(py) + ' L ' + r1(px) + ' ' + r1(py + 19) + ' Z', col) +
        l('M ' + r1(px - 6) + ' ' + r1(py + 3) + ' L ' + r1(px + 6) + ' ' + r1(py + 3), '#ffffff', 1.6, 'opacity=".35"');
    }
    return l('M ' + x0 + ' ' + y0 + ' Q ' + cx + ' ' + cy + ' ' + x1 + ' ' + y1, '#b58a5a', 2.4) + inner;
  }

  function drawJarLidOnly() { return ''; }

  function drawClock(x, y, st, o) {
    o = o || {};
    var min = st.min === undefined ? 10 : st.min;
    var hour = st.hour === undefined ? 10 : st.hour;
    var ma = min * 6 * Math.PI / 180;
    var ha = (hour % 12 + min / 60) * 30 * Math.PI / 180;
    var mx = Math.sin(ma) * 9.5, my = -Math.cos(ma) * 9.5;
    var hx = Math.sin(ha) * 6.2, hy = -Math.cos(ha) * 6.2;
    var ticks = '';
    for (var i = 0; i < 12; i++) {
      var a = i * Math.PI / 6;
      ticks += l('M ' + r1(Math.sin(a) * 11.5) + ' ' + r1(-Math.cos(a) * 11.5) + ' L ' + r1(Math.sin(a) * 13.2) + ' ' + r1(-Math.cos(a) * 13.2), '#b58a5a', 1.4);
    }
    var inner =
      c(1.5, 2, 17, '#7a4f32', 'opacity=".15"') +
      c(0, 0, 17, '#b98252') + c(0, 0, 14, '#fffaf0') +
      ticks +
      l('M 0 0 L ' + r1(hx) + ' ' + r1(hy), '#5a4332', 2.8) +
      l('M 0 0 L ' + r1(mx) + ' ' + r1(my), '#5a4332', 2.1) +
      c(0, 0, 1.8, '#e2695b');
    return place(x, y, st, inner);
  }

  function drawBooksRow(x, y, st, o) {
    o = o || {};
    var cols = ['#e8788a', '#f2b94b', '#6fc3a8', '#7b9fe0', '#c79be8', '#f0956a', '#5fbac9', '#e8c96a', '#8fd07a'];
    var hs = [32, 27, 35, 29, 31, 26, 34, 28, 33];
    var altIdx = st.altIdx === undefined ? -1 : st.altIdx;
    var inner = '';
    for (var i = 0; i < cols.length; i++) {
      var bx = i * 17, h = hs[i];
      var col = i === altIdx ? st.alt : cols[i];
      inner += rc(bx, -h, 13, h, 2.5, col) +
        rc(bx, -h + 5, 13, 3, 0, '#ffffff', 'opacity=".55"') +
        rc(bx, -h, 13, h, 2.5, 'none', 'stroke="#000000" stroke-opacity=".1" stroke-width="1"') +
        rc(bx + 2.5, -8, 8, 2.5, 1, '#ffffff', 'opacity=".5"');
    }
    return place(x, y, st, inner);
  }

  function drawCupcakePlate(x, y, st, o) {
    o = o || {};
    var n = st.berries === undefined ? 3 : st.berries;
    var inner = e(0, 12, 34, 8, '#8a5f3c', 'opacity=".15"') + e(0, 8, 32, 8, '#ffffff') + e(0, 7, 25, 5.5, '#f2ede4');
    var xs = [-18, 0, 18];
    var tops = ['#ffb3c1', '#ffe08a', '#c5a3ff'];
    for (var k = 0; k < 3; k++) {
      var cx = xs[k];
      // wrapper stripes
      var wrap = p('M ' + (cx - 9) + ' 2 L ' + (cx + 9) + ' 2 L ' + (cx + 7) + ' 11 Q ' + cx + ' 13 ' + (cx - 7) + ' 11 Z', '#f6d38b');
      var stripes = l('M ' + (cx - 5) + ' 3 L ' + (cx - 4) + ' 11 M ' + cx + ' 3 L ' + cx + ' 12 M ' + (cx + 5) + ' 3 L ' + (cx + 4) + ' 11', '#dba85a', 1.5);
      var frost = c(cx, -3, 10, tops[k]) + c(cx - 3, -6, 4, '#ffffff', 'opacity=".45"');
      var berry = '';
      if (k === 1) {
        if (n >= 3) berry += c(cx - 5, -11, 3.2, '#e8525f');
        if (n >= 2) berry += c(cx + 5, -11, 3.2, '#e8525f');
        if (n >= 1) berry += c(cx, -15, 3.4, '#e8525f');
      } else {
        berry += c(cx, -12, 3.4, '#e8525f');
      }
      inner += wrap + stripes + frost + berry;
    }
    return place(x, y, st, inner);
  }

  function drawMacarons(x, y, st, o) {
    o = o || {};
    var miss = st.miss === 1;
    var cols = ['#ffb3c1', '#a8dfb8', '#ffe08a', '#c5b3ff', '#ffc49b'];
    var inner = e(0, 10, 34, 8, '#8a5f3c', 'opacity=".14"') + e(0, 7, 32, 8, '#ffffff');
    var pos = [[-19, 2, -8], [-8, -2, 6], [4, 1, -4], [15, -2, 10], [-2, 8, 0]];
    for (var i = 0; i < 5; i++) {
      if (miss && i === 3) continue;
      var q = pos[i];
      inner += '<g transform="translate(' + q[0] + ' ' + q[1] + ') rotate(' + q[2] + ')">' +
        rc(-8, -3, 16, 5, 2.5, cols[i]) + rc(-9, 1, 18, 4.5, 2.2, cols[i]) +
        rc(-9, 0, 18, 2.2, 1, '#fff8ee') +
        rc(-6, -2, 6, 1.6, 0.8, '#ffffff', 'opacity=".4"') +
        '</g>';
    }
    return place(x, y, st, inner);
  }

  function drawPhotoFrame(x, y, st, o) {
    o = o || {};
    var inner =
      rc(-17, -19, 34, 38, 4, '#b98252') +
      rc(-13, -15, 26, 30, 2, '#fff6e6') +
      rc(-11, -13, 20, 26, 1.5, '#bfe6f7') +
      p('M -11 -3 L -4 -11 L 2 -5 L 6 -9 L 9 -4 L 9 -1 L -11 -1 Z', '#8fd07a') +
      c(3, -8, 3, '#ffd166') +
      l('M -17 19 L -17 24 L 17 24 L 17 19', '#b98252', 4);
    return place(x, y, st, inner);
  }

  function drawTeapot(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#8fd6c1', dark = '#5fb3a0';
    var inner =
      e(0, 15, 18, 4, '#8a5f3c', 'opacity=".15"') +
      l('M 12 -2 Q 24 -4 22 6 Q 20 11 11 9', dark, 4) +
      p('M -10 2 Q -24 0 -25 -10 L -20 -11 Q -18 -3 -9 -3 Z', col) +
      e(0, 2, 15, 13, col) + e(0, 0, 12, 9, '#ffffff', 'opacity=".2"') +
      e(0, -9, 11, 3.5, dark) + c(0, -13, 4, dark) + c(0, -13.5, 2.4, '#ffffff', 'opacity=".4"') +
      l('M -8 -2 Q -10 4 -7 9', '#ffffff', 2, 'opacity=".4"');
    return place(x, y, st, inner);
  }

  function drawCupStack(x, y, st, o) {
    o = o || {};
    var cols = ['#fffaf2', '#f7d8c4', '#e8f0ff'];
    var inner = e(0, 12, 15, 4, '#8a5f3c', 'opacity=".14"');
    for (var i = 0; i < 3; i++) {
      var yy = 4 - i * 8;
      inner += p('M -12 ' + yy + ' L 12 ' + yy + ' L 10 ' + (yy + 10) + ' Q 0 ' + (yy + 13) + ' -10 ' + (yy + 10) + ' Z', cols[i]) +
        l('M 12 ' + (yy + 2) + ' Q 18 ' + (yy + 3) + ' 16 ' + (yy + 7), cols[i], 2.6);
    }
    return place(x, y, st, inner);
  }

  function buildCafeHard() {
    var P = { winHill: '#b5e3a8', winHill2: '#93d488' };
    var B = new Builder();
    B.defs(cafeDefs());
    B.bg(cafeBg(P));

    // 축하 깃발
    var bcols = ['#f7c46c', '#f59a7a', '#8fd6c1', '#f3a6c2', '#9fc0f2', '#f6b04d'];
    B.item('bunting', 0, 0, 2, function (st) { return drawBunting(-12, 8, 412, 8, 200, 52, 11, bcols, st); });

    // 커튼 · 창
    B.item('curtainL', 286, 50, 6, function (st) { return drawCurtain(286, 50, st, {}); }, { sc: 0.82 });
    B.item('curtainR', 352, 50, 6, function (st) { return drawCurtain(352, 50, Object.assign({ flip: true }, st), {}); }, { sc: 0.82 });
    B.item('winCloud', 300, 76, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawCloud(300, 76, st, '#ffffff', '#d9ecfb') + '</g>'; }, { sc: 0.5 });
    B.item('winSun', 341, 68, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawSun(341, 68, st, { r: 8, P: { sun: '#ffd166', sun2: '#ffb347' } }) + '</g>'; });
    B.item('sillPlant1', 294, 152, 8, function (st) { return drawShelfPlant(294, 150, st, { pot: '#e5986a' }); }, { sc: 0.8 });
    B.item('sillPlant2', 336, 150, 8, function (st) { return drawShelfPlant(336, 150, st, { pot: '#8fbfe8' }); }, { sc: 0.7 });

    // 선반 두 단
    B.bgAdd(rc(12, 96, 222, 9, 4.5, '#b98252') + p('M 24 105 L 34 105 L 24 118 Z', '#a8744a') + p('M 222 105 L 212 105 L 222 118 Z', '#a8744a') +
      rc(12, 150, 222, 9, 4.5, '#b98252') + p('M 24 159 L 34 159 L 24 172 Z', '#a8744a') + p('M 222 159 L 212 159 L 222 172 Z', '#a8744a') +
      rc(12, 96, 222, 3, 1.5, '#ffffff', 'opacity=".22"') + rc(12, 150, 222, 3, 1.5, '#ffffff', 'opacity=".22"'));

    // 윗선반: 단지 5 · 화분 · 주전자 · 컵 3개
    B.item('jar1', 30, 80, 7, function (st) { return drawJar(30, 80, st, { fill: '#f2b94b', lid: '#e8b84f' }); });
    B.item('jar2', 58, 80, 7, function (st) { return drawJar(58, 80, st, { fill: '#e8789a', lid: '#e8b84f' }); });
    B.item('jar3', 86, 80, 7, function (st) { return drawJar(86, 80, st, { fill: '#8fd6b4', lid: '#e8b84f' }); });
    B.item('jar4', 114, 80, 7, function (st) { return drawJar(114, 80, st, { fill: '#b98a5a', lid: '#e8b84f' }); });
    B.item('jar5', 142, 80, 7, function (st) { return drawJar(142, 80, st, { fill: '#f7d66a', lid: '#e8b84f', fillY: 2, fillH: 13 }); });
    B.item('shelfPlant', 170, 80, 7, function (st) { return drawShelfPlant(170, 78, st, { pot: '#e5986a' }); }, { sc: 0.82 });
    B.item('teapot', 197, 86, 7, function (st) { return drawTeapot(198, 86, st, {}); }, { sc: 0.8 });
    B.item('cupStack', 228, 86, 7, function (st) { return drawCupStack(228, 86, st, {}); });

    // 아랫선반: 책 9권 · 액자 · 작은 화병 · 책 두 권
    B.item('booksRow', 26, 150, 7, function (st) { return drawBooksRow(26, 150, st, {}); });
    B.item('photoFrame', 192, 131, 7, function (st) { return drawPhotoFrame(192, 131, st, {}); });
    B.item('shelfVase', 218, 144, 7, function (st) { return drawVase(218, 146, st, {}); }, { sc: 0.72 });
    B.item('bookStack', 236, 147, 7, function (st) { return drawBook(236, 146, st, { c1: '#e0899a' }); }, { sc: 0.55 });

    // 시계 (선반 옆 벽)
    B.item('clock', 259, 116, 6, function (st) { return drawClock(259, 116, st, {}); });

    // 조명 4개
    B.item('lamp1', 44, 52, 8, function (st) { return drawLamp(44, 52, st, { c1: '#5fc7b5', dark: '#46ad9c', top: 52 }); });
    B.item('lamp2', 112, 44, 8, function (st) { return drawLamp(112, 44, st, { c1: '#f3b3a0', dark: '#dd9380', top: 44 }); });
    B.item('lamp3', 178, 50, 8, function (st) { return drawLamp(178, 50, st, { c1: '#f5cf7a', dark: '#deb462', top: 50 }); });
    B.item('lamp4', 240, 42, 8, function (st) { return drawLamp(240, 42, st, { c1: '#9fb8f0', dark: '#83a0dd', top: 42 }); }, { sc: 0.9 });

    // 바닥: 러그 · 화분 둘 · 고양이 · 걸상
    B.item('rug', 196, 270, 9, function (st) { return drawRug(196, 270, st, { light: '#ffe9d6', dark: '#c95d52' }); });
    B.item('plantL', 34, 256, 10, function (st) { return drawFloorPlant(34, 256, st, { pot: '#d98b62' }); });
    B.item('plantR', 378, 250, 10, function (st) { return drawFloorPlant(378, 250, st, { pot: '#8fbfe8' }); }, { sc: 0.86 });
    B.item('cat', 338, 266, 11, function (st) { return drawCatSleep(338, 266, st, {}); });

    // 테이블 + 디저트
    B.item('table', 192, 232, 12, function (st) { return drawTable(192, 232, st, {}); });
    B.item('mug', 114, 203, 14, function (st) { return drawMug(114, 203, st, { c1: '#fffaf2', c2: '#ef8a7a' }); });
    B.item('cake', 154, 206, 14, function (st) { return drawCake(154, 206, st, {}); }, { sc: 0.86 });
    B.item('cupcakes', 204, 208, 14, function (st) { return drawCupcakePlate(204, 208, st, {}); }, { sc: 0.9 });
    B.item('macarons', 252, 210, 14, function (st) { return drawMacarons(252, 210, st, {}); }, { sc: 0.82 });
    B.item('vase', 282, 198, 14, function (st) { return drawVase(282, 198, st, {}); }, { sc: 0.85 });

    /* --- 차이 7개: 한눈에 튀지 않는 디테일 --- */
    B.diff({ id: 'buntingFlag', tier: 3, kind: 'recolor', item: 'bunting', state: { altIdx: 5, alt: '#f08fa2' }, x: 218, y: 40, r: 13,
      desc: '천장 깃발 하나의 색 (주황 → 분홍)', from: '#f6b04d', to: '#f08fa2' });
    B.diff({ id: 'jarLid', tier: 3, kind: 'recolor', item: 'jar3', state: { c1: '#d1904a' }, x: 86, y: 65, r: 14,
      desc: '민트빛 단지(셋째)의 뚜껑 색 (금색 → 구리빛)', from: '#e8b84f', to: '#d1904a' });
    B.diff({ id: 'cupcakeBerry', tier: 3, kind: 'count', item: 'cupcakes', state: { berries: 1 }, x: 204, y: 194, r: 15,
      desc: '가운데 컵케이크 위 딸기 개수 (3개 → 1개)' });
    B.diff({ id: 'clockHand', tier: 3, kind: 'angle', item: 'clock', state: { min: 15 }, x: 259, y: 116, r: 19,
      desc: '벽시계 분침의 각도 (10시 10분 → 10시 15분)' });
    B.diff({ id: 'bookSpine', tier: 3, kind: 'recolor', item: 'booksRow', state: { altIdx: 4, alt: '#98a8ec' }, x: 96, y: 135, r: 10,
      desc: '아랫선반 다섯째 책의 책등 색 (연보라 → 연하늘보라)', from: '#c79be8', to: '#98a8ec' });
    B.diff({ id: 'plantLeaf', tier: 3, kind: 'hide', item: 'plantL', state: { leafOff: 2 }, x: 33, y: 205, r: 16,
      desc: '왼쪽 화분 몬스테라의 가운데 잎 하나 없음' });
    B.diff({ id: 'winCloud', tier: 3, kind: 'scale', item: 'winCloud', state: { sc: 0.4 }, x: 302, y: 82, r: 22,
      desc: '창밖 구름의 크기 (20% 작아짐)', from: 'sc 0.50', to: 'sc 0.40' });
    return B.scene('디저트 카페', '진열 가득한 디저트 카페');
  }

  /* =====================================================================
     3. 바다 항구 — 쉬움(깔끔) / 하드(붐비는 항구, 빽빽)
     ===================================================================== */
  function harborDefs() {
    return '' +
      '<linearGradient id="%P%sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#86ceff"/><stop offset=".72" stop-color="#cdefff"/><stop offset="1" stop-color="#eefaff"/></linearGradient>' +
      '<linearGradient id="%P%sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#69c4e8"/><stop offset=".55" stop-color="#4aa9d8"/><stop offset="1" stop-color="#3b8fc8"/></linearGradient>' +
      '<linearGradient id="%P%deck" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dcae7c"/><stop offset="1" stop-color="#b98556"/></linearGradient>' +
      '<radialGradient id="%P%glow"><stop offset="0" stop-color="#fff3b0" stop-opacity=".85"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%sunShade" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#ffe38a"/><stop offset=".55" stop-color="#ffd166"/><stop offset="1" stop-color="#ffb347"/></radialGradient>' +
      '<radialGradient id="%P%starGlow"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".7"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>';
  }

  function harborBg() {
    var s = '' +
      rc(0, 0, 400, 300, 0, '#eefaff') +
      rc(0, 0, 400, 170, 0, 'url(#' + gid('sky') + ')') +
      // 먼 섬
      p('M 322 156 Q 350 140 378 152 Q 390 146 400 152 L 400 162 L 322 162 Z', '#8ec4b8', 'opacity=".75"') +
      p('M 0 158 Q 22 148 46 156 L 46 162 L 0 162 Z', '#8ec4b8', 'opacity=".6"') +
      // 바다
      rc(0, 156, 400, 88, 0, 'url(#' + gid('sea') + ')') +
      rc(0, 156, 400, 3, 0, '#a9e2f5', 'opacity=".7"') +
      // 물결
      (function () {
        var o = '';
        for (var i = 0; i < 16; i++) {
          var x = 12 + ((i * 71) % 370), y = 168 + ((i * 29) % 58);
          o += l('M ' + x + ' ' + y + ' q 6 -3 12 0 M ' + (x + 9) + ' ' + (y + 6) + ' q 5 -2.5 10 0', '#ffffff', 2, 'opacity=".28"');
        }
        return o;
      })() +
      // 부두
      rc(0, 234, 400, 66, 0, 'url(#' + gid('deck') + ')') +
      rc(0, 232, 400, 6, 0, '#8f6038') +
      rc(0, 238, 400, 3, 0, '#ffffff', 'opacity=".2"') +
      (function () {
        var o = '';
        [254, 272, 290].forEach(function (y) { o += rc(0, y, 400, 1.8, 0, '#a8744a', 'opacity=".55"'); });
        for (var i = 0; i < 10; i++) {
          var x = 14 + i * 44;
          o += rc(x, 238, 1.8, 16, 0, '#a8744a', 'opacity=".45"') + rc(x + 22, 254, 1.8, 18, 0, '#a8744a', 'opacity=".45"') + rc(x - 8, 272, 1.8, 18, 0, '#a8744a', 'opacity=".45"') + rc(x + 16, 290, 1.8, 10, 0, '#a8744a', 'opacity=".45"');
        }
        return o;
      })();
    return s;
  }

  function drawLighthouse(x, y, st, o) {
    o = o || {};
    var stripe = st.c1 || '#e85d5d';
    var lampOn = st.lampDark !== 1;
    var inner =
      // 바위 섬
      e(0, 2, 40, 10, '#6f9a8f') + e(-24, 0, 20, 8, '#86b3a6') + e(22, 1, 24, 9, '#7aa79a') +
      e(0, 4, 30, 6, '#ffffff', 'opacity=".14"') +
      // 탑 몸통
      p('M -15 0 L -10 -78 L 10 -78 L 15 0 Z', '#fffaf2') +
      p('M -13.7 -12 L -12.3 -30 L 12.3 -30 L 13.7 -12 Z', stripe) +
      p('M -11.6 -48 L -10.7 -64 L 10.7 -64 L 11.6 -48 Z', stripe) +
      p('M -15 0 L -10 -78 L -6 -78 L -9 0 Z', '#000000', 'opacity=".06"') +
      // 문
      p('M -5 0 L -5 -10 Q 0 -15 5 -10 L 5 0 Z', '#8a5f44') + c(2.5, -5, 1.1, '#ffd166') +
      // 발코니
      rc(-15, -85, 30, 7, 3, '#7a6a5e') +
      l('M -13 -85 L -13 -78 M 13 -85 L 13 -78 M -6 -85 L -6 -78 M 0 -85 L 0 -78 M 6 -85 L 6 -78', '#5a4a40', 1.5) +
      // 등탑
      rc(-9, -99, 18, 14, 2, lampOn ? '#ffe58a' : '#7f93b5') +
      rc(-9, -99, 18, 14, 2, 'none', 'stroke="#7a6a5e" stroke-width="2.5"') +
      l('M -3 -99 L -3 -85 M 3 -99 L 3 -85', '#7a6a5e', 1.5) +
      (lampOn ? c(0, -92, 9, 'url(#' + gid('glow') + ')') : '') +
      // 지붕 + 깃대
      p('M -12 -99 L 0 -114 L 12 -99 Z', '#3f7a8a') +
      l('M 0 -114 L 0 -122', '#7a6a5e', 2.2) +
      c(0, -122, 2, '#ffd166');
    return place(x, y, st, inner);
  }

  function drawSailboat(x, y, st, o) {
    o = o || {};
    var sail = st.c1 || '#ff7a6b', jib = st.c2 || '#fff4e0';
    var inner =
      e(0, 17, 42, 5, '#ffffff', 'opacity=".22"') +
      // 돛
      p('M 2 -80 Q 32 -54 42 -12 L 2 -12 Z', sail) +
      p('M 2 -80 Q 26 -56 32 -14 L 2 -14 Z', '#ffffff', 'opacity=".18"') +
      l('M 2 -74 Q 24 -50 30 -16 M 2 -48 Q 18 -36 22 -16', '#ffffff', 1.6, 'opacity=".35"') +
      p('M -3 -72 Q -28 -46 -36 -12 L -3 -12 Z', jib) +
      p('M -3 -72 Q -22 -46 -27 -14 L -3 -14 Z', '#000000', 'opacity=".06"') +
      // 돛대 + 깃발
      l('M 0 -86 L 0 -10', '#8a6a4a', 3.6) +
      p('M 0 -86 L 15 -81 L 0 -76 Z', '#ffd166') +
      // 배
      p('M -46 -10 L 46 -10 L 36 12 Q 0 17 -36 12 Z', '#9a6a44') +
      p('M -46 -10 L 46 -10 L 44 -4 L -44 -4 Z', '#fffaf2') +
      l('M -34 4 Q 0 10 34 4', '#7a5232', 2.4) +
      c(-24, 2, 2.2, '#fffaf2') + c(24, 2, 2.2, '#fffaf2');
    return place(x, y, st, inner);
  }

  function drawFishingBoat(x, y, st, o) {
    o = o || {};
    var hullC = st.hull || '#e8695a', cabin = st.cabin || '#fffaf2', flagFlip = st.flagFlip;
    var flag = '<g' + (flagFlip ? ' transform="scale(-1 1)"' : '') + '>' + p('M 0 -104 L 16 -99 L 0 -94 Z', '#ffd166') + '</g>';
    var net = st.net || '#5faa8a';
    var inner =
      e(0, 19, 56, 6, '#ffffff', 'opacity=".22"') +
      // 돛대 + 깃발
      l('M -8 -86 L -8 -18', '#8a6a4a', 3.4) +
      flag +
      // 선실
      rc(-24, -46, 44, 30, 5, cabin) +
      rc(-20, -42, 36, 16, 3, '#bfe6f7') +
      l('M -2 -42 L -2 -26 M -20 -34 L 16 -34', '#fffaf2', 2.2) +
      rc(-26, -50, 48, 7, 3, '#d9534a') +
      c(12, -56, 3, '#7a6a5e') + l('M 12 -56 L 12 -66', '#7a6a5e', 2.2) +
      // 낚싯대
      l('M 18 -44 Q 40 -66 56 -74', '#8a6a4a', 2) +
      // 그물 더미
      e(26, -18, 14, 8, net) + l('M 16 -18 Q 26 -26 36 -18 M 18 -14 Q 26 -20 34 -14', '#3d8a6a', 1.4, 'opacity=".7"') +
      // 선체
      p('M -58 -16 L 58 -16 L 46 14 Q 0 20 -46 14 Z', hullC) +
      p('M -58 -16 L 58 -16 L 56 -9 L -56 -9 Z', '#fffaf2') +
      rc(-52, 2, 104, 5, 0, '#ffffff', 'opacity=".12"') +
      c(-34, -2, 3.2, '#fffaf2') + c(-20, -2, 3.2, '#fffaf2') + c(-34, -2, 1.4, '#3f7a8a') + c(-20, -2, 1.4, '#3f7a8a') +
      // 매다는 부표
      l('M 40 -14 L 40 -2', '#8a6a4a', 1.6) + c(40, 2, 4.5, '#ff9a5c') + c(40, 2, 4.5, 'none', 'stroke="#fffaf2" stroke-width="1.6"');
    return place(x, y, st, inner);
  }

  function drawRowboat(x, y, st, o) {
    o = o || {};
    var col = '#e8b06a';
    var inner =
      e(0, 7, 30, 4, '#ffffff', 'opacity=".2"') +
      p('M -30 -4 L 30 -4 L 22 8 Q 0 11 -22 8 Z', col) +
      p('M -30 -4 L 30 -4 L 28 0 L -28 0 Z', '#f6d39a') +
      l('M -8 -4 L -14 -16 M 8 -4 L 14 -16', '#a8744a', 2.6) +
      e(0, -4, 26, 4, '#a8744a', 'opacity=".35"');
    return place(x, y, st, inner);
  }

  function drawBuoy(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#f0764f';
    var inner =
      e(0, 10, 11, 3.2, '#ffffff', 'opacity=".25"') +
      e(0, 10, 9, 2.4, '#2f7fae', 'opacity=".5"') +
      c(0, 0, 9.5, col) +
      rc(-9.5, -2.2, 19, 4.6, 2, '#fff4e0') +
      c(0, -10, 3, '#7a6a5e') + c(0, -13, 2, '#ffd166');
    return place(x, y, st, inner);
  }

  function drawLifeRing(x, y, st, o) {
    o = o || {};
    var red = '#ef6a5e', white = '#fff8ee';
    var inner =
      '<mask id="' + gid('ringMask') + '"><circle cx="0" cy="0" r="19" fill="#fff"/><circle cx="0" cy="0" r="9.5" fill="#000"/></mask>' +
      '<g mask="url(#' + gid('ringMask') + ')">' +
      c(0, 0, 19, red) +
      '<g transform="rotate(45)">' + rc(-19, -4.5, 38, 9, 0, white) + '</g>' +
      '<g transform="rotate(-45)">' + rc(-19, -4.5, 38, 9, 0, white) + '</g>' +
      '</g>' +
      c(0, 0, 19, 'none', 'stroke="#c94f45" stroke-width="1.6" opacity=".5"') +
      l('M -6 -21 Q 0 -26 6 -21', '#c9a06a', 2.4);
    return place(x, y, st, inner);
  }

  function drawCrate(x, y, st, o) {
    o = o || {};
    var label = st.c1 || '#fff4e0';
    var inner =
      e(0, 17, 27, 5, '#7a4f32', 'opacity=".18"') +
      // 생선 꼬리
      p('M -6 -18 Q 0 -34 8 -22 Q 2 -24 -6 -18 Z', '#9fc7e0') +
      p('M 10 -18 Q 18 -30 20 -18 Q 16 -21 10 -18 Z', '#cfe3f2') +
      rc(-23, -18, 46, 32, 4, '#c98a4b') +
      l('M -23 -8 L 23 -8 M -23 4 L 23 4', '#a8703a', 1.8, 'opacity=".7"') +
      l('M -21 -16 L 21 12 M 21 -16 L -21 12', '#b5783e', 3, 'opacity=".55"') +
      rc(-24, -21, 48, 7, 3, '#b5783e') +
      rc(-9, -6, 18, 13, 2.5, label) +
      l('M -4 -2 L 4 -2 M -4 2 L 1 2', '#b9a58a', 1.4);
    return place(x, y, st, inner);
  }

  function drawRackFish(x, y, st, o) {
    o = o || {};
    var miss = st.missIdx === undefined ? -1 : st.missIdx;
    var inner =
      e(0, 0, 54, 5, '#7a4f32', 'opacity=".18"') +
      rc(-50, -40, 7, 40, 2, '#a8744a') + rc(43, -40, 7, 40, 2, '#a8744a') +
      rc(-54, -44, 108, 6, 3, '#b98252') +
      l('M -54 -42 Q -30 -38 54 -42', '#ffffff', 2, 'opacity=".18"');
    for (var i = 0; i < 5; i++) {
      if (i === miss) continue;
      var fx = -36 + i * 18;
      inner += l('M ' + fx + ' -39 L ' + fx + ' -30', '#8a6a4a', 1.4) +
        e(fx, -20, 6.5, 11.5, i % 2 ? '#8fc0dd' : '#a9d2e8') +
        p('M ' + (fx - 5) + ' -30 Q ' + (fx + 5) + ' -30 ' + fx + ' -36 Q ' + (fx - 5) + ' -30 ' + (fx - 8) + ' -29 Z', '#6fa8c9') +
        p('M ' + (fx - 4) + ' -9 L ' + fx + ' -2 L ' + (fx + 4) + ' -9 Z', '#6fa8c9') +
        c(fx - 2, -27, 1.2, '#3a4a5a') +
        l('M ' + (fx - 2) + ' -22 Q ' + fx + ' -18 ' + (fx + 2) + ' -22', '#3a4a5a', 1, 'opacity=".5"');
    }
    return place(x, y, st, inner);
  }

  function drawGullStand(x, y, st, o) {
    o = o || {};
    var inner =
      e(0, 15, 12, 3, '#7a4f32', 'opacity=".18"') +
      l('M -3 6 L -3 15 M 3 6 L 3 15 M -3 15 L -6 16 M 3 15 L 6 16', '#e8a04a', 2) +
      e(0, 0, 11, 9.5, '#ffffff') +
      e(4, -1, 6, 5.5, '#cfd8e2', 'transform="rotate(14 4 -1)"') +
      c(-7, -10, 6.5, '#ffffff') +
      p('M -12 -10 L -19 -7.5 L -12 -5 Z', '#ffb347') +
      c(-8.5, -11.5, 1.2, '#3a4a5a') +
      p('M 5 2 Q 11 0 10 6', '#cfd8e2');
    return place(x, y, st, inner);
  }

  function drawCrab(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#f0745c';
    var inner =
      e(0, 6, 15, 4, '#7a4f32', 'opacity=".16"') +
      l('M -11 1 L -19 -4 L -22 1 M -10 4 L -18 4 M -8 7 L -14 11 M 11 1 L 19 -4 L 22 1 M 10 4 L 18 4 M 8 7 L 14 11', col, 2.4) +
      e(0, 2, 13, 9, col) +
      e(-2, 0, 8, 4, '#ffffff', 'opacity=".22"') +
      p('M -13 -2 Q -18 -10 -12 -12 Q -8 -8 -9 -2 Z', col) + p('M 13 -2 Q 18 -10 12 -12 Q 8 -8 9 -2 Z', col) +
      l('M -5 -6 L -5 -10 M 5 -6 L 5 -10', col, 2) +
      c(-5, -11, 2.2, '#fffaf2') + c(5, -11, 2.2, '#fffaf2') +
      c(-5, -11, 1, '#3a4a5a') + c(5, -11, 1, '#3a4a5a') +
      l('M -3 2 q 3 3 6 0', '#7a3a2a', 1.4);
    return place(x, y, st, inner);
  }

  function drawStarfish(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#f58a6a';
    var inner =
      e(0, 8, 14, 3.5, '#7a4f32', 'opacity=".16"') +
      p(starPts(13, 0.46, 5), col, 'stroke="' + col + '" stroke-width="3.5" stroke-linejoin="round"') +
      p(starPts(6, 0.46, 5), '#ffd0a8', 'opacity=".7"') +
      c(-4, -2, 1.4, '#fff4e0') + c(4, 1, 1.2, '#fff4e0') + c(-1, 5, 1.2, '#fff4e0');
    return place(x, y, st, inner);
  }

  function drawShell(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#ffd6c4';
    var inner =
      e(0, 6, 12, 3, '#7a4f32', 'opacity=".16"') +
      p('M -13 4 Q -15 -12 0 -14 Q 15 -12 13 4 Q 7 8 0 6 Q -7 8 -13 4 Z', col) +
      l('M 0 -13 L 0 5 M 0 -13 L -7 5 M 0 -13 L 7 5 M 0 -13 L -12 2 M 0 -13 L 12 2', '#e8a48c', 1.4, 'opacity=".75"') +
      p('M -13 4 Q -7 8 0 6 Q 7 8 13 4', 'none', 'stroke="#e8a48c" stroke-width="2"');
    return place(x, y, st, inner);
  }

  function drawBarrel(x, y, st, o) {
    o = o || {};
    var col = '#b98252';
    var inner =
      e(0, 17, 17, 4, '#7a4f32', 'opacity=".18"') +
      p('M -14 -16 Q -18 0 -14 16 L 14 16 Q 18 0 14 -16 Z', col) +
      e(0, -16, 14, 4.5, '#dba878') +
      l('M -16 -8 Q 0 -5 16 -8 M -16 7 Q 0 10 16 7', '#7a5232', 2.4) +
      l('M -9 -14 L -10 14', '#ffffff', 2, 'opacity=".2"');
    return place(x, y, st, inner);
  }

  function drawLampPost(x, y, st, o) {
    o = o || {};
    var inner =
      e(0, 68, 14, 4, '#7a4f32', 'opacity=".2"') +
      rc(-4, -40, 8, 108, 3, '#8a6a4a') +
      rc(-12, 30, 24, 8, 3, '#7a5a3e') +
      l('M 0 -38 L 16 -38', '#8a6a4a', 4) +
      l('M 16 -38 L 16 -28', '#8a6a4a', 2) +
      rc(6, -28, 20, 22, 4, '#ffe58a', 'stroke="#7a6a5e" stroke-width="2.5"') +
      p('M 4 -28 L 16 -36 L 28 -28 Z', '#3f7a8a') +
      c(16, -18, 16, 'url(#' + gid('glow') + ')');
    return place(x, y, st, inner);
  }

  /* ---------- 쉬움: 평화로운 항구 ---------- */
  function buildHarborEasy() {
    var P = { sun: '#ffd166', sun2: '#ffb347' };
    var B = new Builder();
    B.defs(harborDefs());
    B.bg(harborBg());
    // 부두 기둥
    B.bgAdd(rc(338, 222, 10, 66, 3, '#8a6a4a') + rc(334, 218, 18, 7, 3, '#a07a54') + e(343, 288, 16, 4, '#7a4f32', 'opacity=".25"'));

    // 하늘
    B.item('sun', 334, 50, 2, function (st) { return drawSun(334, 50, st, { r: 24, P: P }); });
    B.item('cloudL', 84, 52, 2, function (st) { return drawCloud(84, 50, st, '#ffffff', '#d9ecfb'); });
    B.item('cloudR', 238, 38, 2, function (st) { return drawCloud(238, 38, st, '#ffffff', '#d9ecfb'); }, { sc: 0.84 });
    B.item('gull1', 152, 78, 3, function (st) { return drawBird(152, 78, st, { s: 0.95, col: '#5a6a86' }); });
    B.item('gull2', 174, 64, 3, function (st) { return drawBird(174, 64, st, { s: 0.7, col: '#5a6a86' }); });

    // 바다 위
    B.item('lighthouse', 62, 185, 5, function (st) { return drawLighthouse(62, 185, st, {}); });
    B.item('sailboat', 218, 202, 6, function (st) { return drawSailboat(218, 202, st, {}); });
    B.item('buoy', 306, 208, 5, function (st) { return drawBuoy(306, 208, st, {}); }, { sc: 0.9 });

    // 부두 위
    B.item('lifeRing', 343, 246, 8, function (st) { return drawLifeRing(343, 246, st, {}); });
    B.item('crate', 86, 266, 9, function (st) { return drawCrate(86, 266, st, {}); });
    B.item('gullStand', 372, 262, 9, function (st) { return drawGullStand(372, 262, st, {}); }, { sc: 0.95 });
    B.item('crab', 150, 282, 9, function (st) { return drawCrab(150, 282, st, {}); }, { sc: 0.9 });
    B.item('starfish', 238, 279, 9, function (st) { return drawStarfish(238, 279, st, {}); });
    B.item('shell', 284, 277, 9, function (st) { return drawShell(284, 277, st, {}); });

    /* --- 차이 3개 (큼직한 차이) --- */
    B.diff({ id: 'sailColor', tier: 1, kind: 'recolor', item: 'sailboat', state: { c1: '#4f8fe8' }, x: 238, y: 158, r: 36,
      desc: '돛배의 큰 돛 색 (산호빛 빨강 → 파랑)', from: '#ff7a6b', to: '#4f8fe8' });
    B.diff({ id: 'lighthouseStripe', tier: 1, kind: 'recolor', item: 'lighthouse', state: { c1: '#4f8fe8' }, x: 62, y: 142, r: 30,
      desc: '등대의 줄무늬 색 (빨강 → 파랑)', from: '#e85d5d', to: '#4f8fe8' });
    B.diff({ id: 'lifeRingGone', tier: 1, kind: 'hide', item: 'lifeRing', state: { hidden: true }, x: 343, y: 246, r: 27,
      desc: '부두 기둥에 걸린 구명튜브 있음/없음' });
    return B.scene('평화로운 항구', '잔잔한 바다에 돛배 한 척');
  }

  /* ---------- 하드: 붐비는 항구 (빽빽한 판) ---------- */
  function buildHarborHard() {
    var P = { sun: '#ffd166', sun2: '#ffb347' };
    var B = new Builder();
    B.defs(harborDefs());
    B.bg(harborBg());
    // 부두 기둥·등대 기둥은 아이템
    B.bgAdd(rc(356, 236, 8, 54, 3, '#8a6a4a') + rc(352, 232, 16, 7, 3, '#a07a54'));

    // 하늘: 해 · 구름 4 · 갈매기 5
    B.item('sun', 352, 44, 2, function (st) { return drawSun(352, 44, st, { r: 21, P: P }); });
    B.item('cloud1', 46, 40, 2, function (st) { return drawCloud(46, 40, st, '#ffffff', '#d9ecfb'); }, { sc: 0.82 });
    B.item('cloud2', 148, 30, 2, function (st) { return drawCloud(148, 30, st, '#ffffff', '#d9ecfb'); }, { sc: 0.62 });
    B.item('cloud3', 258, 46, 2, function (st) { return drawCloud(258, 46, st, '#ffffff', '#d9ecfb'); }, { sc: 0.7 });
    B.item('cloud4', 378, 92, 2, function (st) { return drawCloud(378, 92, st, '#ffffff', '#d9ecfb'); }, { sc: 0.46 });
    B.item('gullA', 92, 70, 3, function (st) { return drawBird(92, 70, st, { s: 0.85, col: '#5a6a86' }); });
    B.item('gullB', 188, 66, 3, function (st) { return drawBird(188, 66, st, { s: 1.0, col: '#5a6a86' }); });
    B.item('gullC', 286, 62, 3, function (st) { return drawBird(286, 62, st, { s: 0.8, col: '#5a6a86' }); });
    B.item('gullD', 322, 82, 3, function (st) { return drawBird(322, 82, st, { s: 0.62, col: '#5a6a86' }); });
    B.item('gullE', 122, 54, 3, function (st) { return drawBird(122, 54, st, { s: 0.6, col: '#5a6a86' }); });

    // 바다: 등대 · 돛배 · 어선 · 작은 배 · 부표
    B.item('lighthouse', 46, 184, 5, function (st) { return drawLighthouse(46, 184, st, {}); }, { sc: 0.82 });
    B.item('sailboat', 122, 202, 6, function (st) { return drawSailboat(122, 202, st, {}); }, { sc: 0.72 });
    B.item('fishingBoat', 250, 202, 6, function (st) { return drawFishingBoat(250, 202, st, {}); });
    B.item('rowboat', 384, 218, 5, function (st) { return drawRowboat(384, 218, st, {}); }, { sc: 0.62 });
    B.item('buoy', 300, 220, 5, function (st) { return drawBuoy(300, 220, st, {}); }, { sc: 0.85 });
    B.item('buoy2', 190, 218, 5, function (st) { return drawBuoy(190, 218, st, {}); }, { sc: 0.7 });

    // 부두: 생선 건조대 · 상자 · 통 · 등대 기둥 · 구명튜브 · 갈매기 · 고양이 · 게 · 불가사리 · 조개
    B.item('lampPost', 332, 228, 8, function (st) { return drawLampPost(332, 228, st, {}); }, { sc: 0.9 });
    B.item('rackFish', 100, 264, 9, function (st) { return drawRackFish(100, 264, st, {}); });
    B.item('crate1', 30, 272, 9, function (st) { return drawCrate(30, 272, st, {}); });
    B.item('crate2', 74, 270, 9, function (st) { return drawCrate(74, 270, st, {}); });
    B.item('crateTop', 36, 246, 8, function (st) { return drawCrate(36, 246, st, {}); }, { sc: 0.82 });
    B.item('barrel1', 168, 266, 9, function (st) { return drawBarrel(168, 266, st, {}); });
    B.item('barrel2', 196, 270, 9, function (st) { return drawBarrel(196, 270, st, {}); }, { sc: 0.82 });
    B.item('lifeRing', 336, 258, 10, function (st) { return drawLifeRing(336, 258, st, {}); }, { sc: 0.82 });
    B.item('cat', 36, 228, 11, function (st) { return place(36, 228, st, catItem(st, { cat: '#f5a24a', catDark: '#df8a38', catCream: '#fff1dc' })); }, { sc: 0.62 });
    B.item('gullStand', 362, 254, 10, function (st) { return drawGullStand(362, 254, st, {}); }, { sc: 0.8 });
    B.item('crab1', 228, 282, 10, function (st) { return drawCrab(228, 282, st, {}); }, { sc: 0.8 });
    B.item('crab2', 290, 286, 10, function (st) { return drawCrab(290, 286, st, {}); }, { sc: 0.68 });
    B.item('starfish', 148, 284, 10, function (st) { return drawStarfish(148, 284, st, {}); }, { sc: 0.86 });
    B.item('shell1', 204, 288, 10, function (st) { return drawShell(204, 288, st, {}); }, { sc: 0.8 });
    B.item('shell2', 320, 290, 10, function (st) { return drawShell(320, 290, st, {}); }, { sc: 0.7 });

    /* --- 차이 7개: 미세 디테일 --- */
    B.diff({ id: 'gullFlip', tier: 3, kind: 'flip', item: 'gullB', state: { flip: true }, x: 188, y: 66, r: 16,
      desc: '하늘 갈매기 한 마리의 방향 (왼쪽 → 오른쪽)' });
    B.diff({ id: 'hangingFish', tier: 3, kind: 'count', item: 'rackFish', state: { missIdx: 2 }, x: 100, y: 245, r: 14,
      desc: '생선 건조대에 걸린 생선 개수 (5마리 → 4마리)' });
    B.diff({ id: 'buoyColor', tier: 3, kind: 'recolor', item: 'buoy', state: { c1: '#e0688a' }, x: 300, y: 220, r: 14,
      desc: '떠 있는 부표의 색 (주황 → 분홍)', from: '#f0764f', to: '#e0688a' });
    B.diff({ id: 'boatFlagFlip', tier: 3, kind: 'flip', item: 'fishingBoat', state: { flagFlip: true }, x: 250, y: 101, r: 14,
      desc: '어선 돛대 깃발의 방향 (오른쪽 → 왼쪽)' });
    B.diff({ id: 'lighthouseLamp', tier: 3, kind: 'recolor', item: 'lighthouse', state: { lampDark: 1 }, x: 46, y: 110, r: 12,
      desc: '등대 등탑 불빛 (켜짐 → 꺼짐)', from: '#ffe58a', to: '#7f93b5' });
    B.diff({ id: 'crateLabel', tier: 3, kind: 'recolor', item: 'crate2', state: { c1: '#cfe3f2' }, x: 74, y: 264, r: 13,
      desc: '어물 상자 라벨의 색 (크림 → 연파랑)', from: '#fff4e0', to: '#cfe3f2' });
    B.diff({ id: 'cloudScale', tier: 3, kind: 'scale', item: 'cloud2', state: { sc: 0.5 }, x: 148, y: 28, r: 24,
      desc: '하늘 작은 구름의 크기 (20% 작아짐)', from: 'sc 0.62', to: 'sc 0.50' });
    return B.scene('붐비는 항구', '어물전 가득한 항구');
  }

  /* ---------- 하드: 가을 소풍 (빽빽한 판) ---------- */
  function picnicDefsAutumn() {
    return '' +
      '<linearGradient id="%P%sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffc98f"/><stop offset=".55" stop-color="#ffe7c4"/><stop offset="1" stop-color="#fff8ec"/></linearGradient>' +
      '<radialGradient id="%P%glow"><stop offset="0" stop-color="#fff3b0" stop-opacity=".85"/><stop offset="1" stop-color="#fff3b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%sunShade" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#ffe38a"/><stop offset=".55" stop-color="#ffd166"/><stop offset="1" stop-color="#ffb347"/></radialGradient>' +
      '<radialGradient id="%P%starGlow"><stop offset="0" stop-color="#ffe9a0" stop-opacity=".7"/><stop offset="1" stop-color="#ffe9a0" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="%P%lawn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c6cf7e"/><stop offset="1" stop-color="#a5b862"/></linearGradient>' +
      '<pattern id="%P%mat0" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="24" fill="#fff1dc"/><rect width="12" height="12" fill="#e8674f"/><rect x="12" y="12" width="12" height="12" fill="#e8674f"/></pattern>';
  }

  function picnicBgAutumn() {
    var s = '' +
      rc(0, 0, 400, 300, 0, '#fff8ec') +
      rc(0, 0, 400, 192, 0, 'url(#' + gid('sky') + ')') +
      // 먼 산 (가을)
      p('M 0 168 Q 58 130 126 156 Q 190 122 258 150 Q 328 126 400 148 L 400 205 L 0 205 Z', '#ecd9a2') +
      p('M 0 186 Q 100 158 206 178 Q 310 160 400 176 L 400 300 L 0 300 Z', '#d3cf88') +
      p('M 0 220 Q 120 196 232 216 Q 330 202 400 212 L 400 300 L 0 300 Z', 'url(#' + gid('lawn') + ')') +
      lawnTexture(7, '#83994a', 34, 226, 296);
    // 흩어진 낙엽
    var lc = ['#e8843c', '#d95d45', '#f2c14e', '#c96a3a'];
    for (var i = 0; i < 22; i++) {
      var x = 10 + ((i * 83 + 17) % 380), y = 232 + ((i * 41 + 9) % 62);
      var rot = (i * 47) % 360;
      s += '<g transform="translate(' + x + ' ' + y + ') rotate(' + rot + ')">' + p('M 0 -4 Q 4 -1 0 4 Q -4 -1 0 -4 Z', lc[i % 4], 'opacity=".55"') + '</g>';
    }
    return s;
  }

  function cupItem2(st) {
    var cup = st.c1 || '#fffaf2', band = st.c2 || '#ff9f5a';
    var straw = st.straw === 0 ? '' : l('M 4 -12 L 9 -28', '#ff7b7b', 3);
    var inner =
      e(0, 14, 14, 4, '#5a3a1e', 'opacity=".18"') +
      straw +
      p('M -11 -8 L 11 -8 L 8 14 Q 0 18 -8 14 Z', cup) +
      p('M -10 0 L 10 0 L 9 7 Q 0 10 -9 7 Z', band) +
      rc(-12, -12, 24, 5, 2.5, '#ffe3c4') +
      l('M -5 -5 L -4 9', '#ffffff', 2, 'opacity=".6"');
    return place(0, 0, st, inner);
  }

  function drawApplePile(x, y, st, o) {
    o = o || {};
    var miss = st.miss === undefined ? -1 : st.miss;
    var pos = [[-17, 0, '#e85b5b'], [0, -5, '#f2b94b'], [16, 0, '#e85b5b'], [-9, 11, '#ef7a5c'], [8, 11, '#e85b5b']];
    var inner = '';
    pos.forEach(function (q, i) {
      if (i === miss) return;
      var col = i === 2 && st.c2 ? st.c2 : q[2];
      inner += c(q[0], q[1], 7, col) + c(q[0] - 2.2, q[1] - 2.2, 2, '#ffffff', 'opacity=".35"') +
        l('M ' + q[0] + ' ' + (q[1] - 6) + ' q 1 -4 2 -5', '#7a5230', 1.6) +
        p('M ' + (q[0] + 2) + ' ' + (q[1] - 10) + ' q 6 -4 6 2 q -4 2 -6 -2 Z', '#5fbf63');
    });
    return place(x, y, st, inner);
  }

  function drawPuppy(x, y, st, o) {
    o = o || {};
    var body = '#f2c078', ear = '#d9964f', cream = '#fff1dc', band = st.c1 || '#ef6a6a';
    var inner =
      e(0, 26, 21, 5, '#5a3a1e', 'opacity=".16"') +
      // 꼬리
      l('M 13 12 Q 30 8 26 -5', ear, 7) +
      // 몸통
      e(0, 10, 15, 16, body) +
      e(0, 12, 8.5, 11, cream) +
      e(-6, 24, 5.5, 4, cream) + e(6, 24, 5.5, 4, cream) +
      // 밴드라나 (목수건)
      p('M -11 0 L 11 0 L 0 13 Z', band) +
      c(-9, 0, 2, band) + c(9, 0, 2, band) +
      c(0, 4, 1.8, '#ffffff', 'opacity=".55"') +
      // 머리
      c(0, -8, 13, body) +
      e(-14, -8, 5.5, 11, ear, 'transform="rotate(-14 -14 -8)"') +
      e(14, -8, 5.5, 11, ear, 'transform="rotate(14 14 -8)"') +
      e(0, -4.5, 6.5, 5, cream) +
      e(0, -6.5, 2.7, 2.1, '#4a3528') +
      l('M 0 -4.5 L 0 -2.5 M 0 -2.5 q -3 2.6 -5 0.2 M 0 -2.5 q 3 2.6 5 0.2', '#4a3528', 1.4) +
      p('M -2 -1 Q 0 4 2 -1 Z', '#ff8f9a') +
      c(-5, -11, 1.9, '#4a3528') + c(5, -11, 1.9, '#4a3528') +
      c(-4.4, -11.7, 0.6, '#ffffff') + c(5.6, -11.7, 0.6, '#ffffff') +
      l('M -6 -14.5 q 2 -1.4 4 0 M 2 -14.5 q 2 -1.4 4 0', '#b07a3c', 1.3);
    return place(x, y, st, inner);
  }

  function drawPumpkin(x, y, st, o) {
    o = o || {};
    var col = '#f08a3c', dark = '#d96f2a';
    var inner =
      e(0, 14, 20, 4, '#5a3a1e', 'opacity=".16"') +
      e(0, 0, 19, 13, col) + e(-9, 0, 9, 12, col) + e(9, 0, 9, 12, col) +
      l('M -6 -12 Q -9 0 -6 12 M 6 -12 Q 9 0 6 12', dark, 1.8, 'opacity=".55"') +
      rc(-3, -19, 6, 8, 2, '#6f8a3a') +
      l('M 2 -15 Q 9 -20 12 -14 Q 7 -12 2 -15 Z', '#6f8a3a', 2.4) +
      e(-7, -5, 4, 2.5, '#ffffff', 'opacity=".25"');
    return place(x, y, st, inner);
  }

  function buildPicnicHard() {
    var P = {
      sky0: '#fff8ec', hillFar: '#ecd9a2', hillNear: '#d3cf88', grassDark: '#83994a',
      leaf: '#f0a24a', leafDark: '#d97e30', leafLight: '#ffc570',
      leafAutumn: '#f2a14a', trunk: '#8f6038', trunkDark: '#724a2a',
      bush: '#c0b85c', bushDark: '#a39d48', bushLight: '#d9d27a',
      sun: '#ffc45c', sun2: '#ff9f43',
      cat: '#f5a24a', catDark: '#df8a38', catCream: '#fff1dc'
    };
    var B = new Builder();
    B.defs(picnicDefsAutumn());
    B.bg(picnicBgAutumn());

    /* 하늘 */
    B.item('sun', 340, 46, 2, function (st) { return drawSun(340, 46, st, { r: 22, P: P }); });
    B.item('cloud1', 56, 48, 2, function (st) { return drawCloud(56, 46, st, '#fffdf8', '#f7dfc4'); }, { sc: 0.88 });
    B.item('cloud2', 162, 28, 2, function (st) { return drawCloud(162, 28, st, '#fffdf8', '#f7dfc4'); }, { sc: 0.6 });
    B.item('cloud3', 270, 52, 2, function (st) { return drawCloud(270, 52, st, '#fffdf8', '#f7dfc4'); }, { sc: 0.72 });
    B.item('birdA', 122, 72, 3, function (st) { return drawBird(122, 72, st, { s: 0.82, col: '#7a5a4a' }); });
    B.item('birdB', 140, 60, 3, function (st) { return drawBird(140, 60, st, { s: 0.55, col: '#7a5a4a' }); });
    B.item('birdC', 208, 58, 3, function (st) { return drawBird(208, 58, st, { s: 0.6, col: '#7a5a4a' }); });
    B.item('kite', 306, 98, 3, function (st) { return place(306, 98, Object.assign({ rot: 8 }, st), kiteItem(st, { kite1: '#e8843c', kite2: '#f2c14e', kite3: '#d95d45', kite4: '#8f6ad9' })); }, { sc: 0.78 });
    var bcols = ['#f2b04a', '#e8843c', '#d95d45', '#f5d36a', '#c9683a', '#f0a05a'];
    B.item('bunting', 0, 0, 2, function (st) { return drawBunting(-12, 8, 412, 8, 200, 46, 14, bcols, st); });

    /* 나무 · 풀 */
    B.item('treeBig', 72, 238, 4, function (st) { return drawAutumnTree(72, 238, st, { s: 1.06, P: P }); });
    B.item('treeR', 356, 236, 4, function (st) { return drawRoundTree(356, 236, st, { s: 0.86, P: P }); }, { c1: '#f7c948', c2: '#e0a63a', c3: '#ffe28a' });
    B.item('bushL', 34, 246, 4, function (st) { return drawBush(34, 246, st, { s: 0.8, P: P }); });
    B.item('bushR', 322, 250, 4, function (st) { return drawBush(322, 250, st, { s: 0.8, P: P }); });
    B.item('tuftA', 56, 268, 3, function (st) { return drawTuft(56, 268, st, { col: '#7f9448' }); });
    B.item('tuftB', 116, 288, 3, function (st) { return drawTuft(116, 288, st, { col: '#7f9448' }); });
    B.item('tuftC', 292, 290, 3, function (st) { return drawTuft(292, 290, st, { col: '#7f9448' }); });
    // 나무에 달린 사과 4개
    B.item('treeAppleA', 50, 150, 5, function (st) { return place(50, 150, st, c(0, 0, 4.5, '#e2564e') + c(-1.5, -1.5, 1.4, '#ffffff', 'opacity=".4"') + l('M 0 -4 L 1 -6', '#6b4a2a', 1.2)); });
    B.item('treeAppleB', 92, 134, 5, function (st) { return place(92, 134, st, c(0, 0, 4.5, '#e2564e') + c(-1.5, -1.5, 1.4, '#ffffff', 'opacity=".4"') + l('M 0 -4 L 1 -6', '#6b4a2a', 1.2)); });
    B.item('treeAppleC', 70, 112, 5, function (st) { return place(70, 112, st, c(0, 0, 4.5, '#e2564e') + c(-1.5, -1.5, 1.4, '#ffffff', 'opacity=".4"') + l('M 0 -4 L 1 -6', '#6b4a2a', 1.2)); });
    B.item('treeAppleD', 98, 160, 5, function (st) { return place(98, 160, st, c(0, 0, 4.5, '#e2564e') + c(-1.5, -1.5, 1.4, '#ffffff', 'opacity=".4"') + l('M 0 -4 L 1 -6', '#6b4a2a', 1.2)); });

    /* 공중에 떠는 낙엽 */
    B.item('leaf1', 130, 122, 6, function (st) { return drawMapleLeaf(130, 122, Object.assign({ rot: -24 }, st), { s: 0.9, col: '#e8843c' }); });
    B.item('leaf2', 296, 186, 6, function (st) { return drawMapleLeaf(296, 186, Object.assign({ rot: 28 }, st), { s: 1.0, col: '#d95d45' }); });
    B.item('leaf3', 232, 146, 6, function (st) { return drawMapleLeaf(232, 146, Object.assign({ rot: 12 }, st), { s: 0.8, col: '#f2c14e' }); });
    B.item('leaf4', 16, 190, 6, function (st) { return drawMapleLeaf(16, 190, Object.assign({ rot: 46 }, st), { s: 0.8, col: '#c96a3a' }); });

    /* 소풍 자리 */
    B.item('mat', 200, 250, 5, function (st) { return place(200, 250, st, blanketItem(st, P)); }, { sc: 1.02 });
    B.item('basket', 282, 226, 6, function (st) { return place(282, 226, st, basketItem(st)); }, { sc: 1.0 });
    B.item('cat', 148, 228, 7, function (st) { return place(148, 228, st, catItem(st, P)); });
    B.item('plate', 198, 258, 7, function (st) { return place(198, 258, st, sandwichPlateItem(st)); }, { sc: 0.88 });
    B.item('cup', 238, 250, 7, function (st) { return place(238, 250, st, cupItem2(st)); });
    B.item('apple', 178, 266, 7, function (st) { return place(178, 266, st, appleItem(st, P)); });
    B.item('applePile', 262, 258, 7, function (st) { return drawApplePile(262, 258, st, {}); });
    B.item('ball', 316, 274, 7, function (st) { return place(316, 274, st, ballItem(st), 0.85); });
    B.item('puppy', 354, 242, 8, function (st) { return drawPuppy(354, 242, st, {}); }, { sc: 0.86 });
    B.item('pumpkin', 26, 280, 8, function (st) { return drawPumpkin(26, 280, st, {}); }, { sc: 0.8 });

    /* 꽃 (가을 국화) */
    B.item('flowerA', 110, 292, 6, function (st) { return drawFlower(110, 292, st, { s: 0.85, petal: '#ffb347', center: '#e8843c' }); });
    B.item('flowerB', 374, 276, 6, function (st) { return drawFlower(374, 276, st, { s: 0.9, petal: '#f5d36a', center: '#d97e30' }); });
    B.item('flowerC', 342, 290, 6, function (st) { return drawFlower(342, 290, st, { s: 0.75, petal: '#ff9d7a', center: '#f2c14e' }); });

    /* --- 차이 7개: 미세 디테일 (한눈에 안 튀는 것만) --- */
    B.diff({ id: 'buntingFlag', tier: 3, kind: 'recolor', item: 'bunting', state: { altIdx: 8, alt: '#e8849a' }, x: 245, y: 30, r: 12,
      desc: '하늘 깃발 하나의 색 (주황 → 분홍)', from: '#e8843c', to: '#e8849a' });
    B.diff({ id: 'appleCount', tier: 3, kind: 'count', item: 'applePile', state: { miss: 4 }, x: 270, y: 270, r: 12,
      desc: '매트 위 사과 더미의 개수 (5개 → 4개)' });
    B.diff({ id: 'cupStraw', tier: 3, kind: 'hide', item: 'cup', state: { straw: 0 }, x: 239, y: 230, r: 14,
      desc: '음료 컵의 빨대 있음/없음' });
    B.diff({ id: 'dogBandana', tier: 3, kind: 'recolor', item: 'puppy', state: { c1: '#f093a0' }, x: 354, y: 251, r: 14,
      desc: '강아지 목수건 색 (빨강 → 연분홍)', from: '#ef6a6a', to: '#f093a0' });
    B.diff({ id: 'treeApple', tier: 3, kind: 'hide', item: 'treeAppleD', state: { hidden: true }, x: 98, y: 160, r: 11,
      desc: '큰 나무에 달린 사과 하나 없음 (4개 → 3개)' });
    B.diff({ id: 'leafRotate', tier: 3, kind: 'angle', item: 'leaf2', state: { rot: 50 }, x: 296, y: 186, r: 15,
      desc: '떨어지는 단풍잎 하나의 각도 (22° 더 기울어짐)', from: 'rot 28°', to: 'rot 50°' });
    B.diff({ id: 'cloudScale', tier: 3, kind: 'scale', item: 'cloud2', state: { sc: 0.48 }, x: 162, y: 28, r: 21,
      desc: '하늘 작은 구름의 크기 (20% 작아짐)', from: 'sc 0.60', to: 'sc 0.48' });
    return B.scene('가을 소풍', '단풍 물든 공원 소풍');
  }

  /* =====================================================================
     4. 밤하늘 캠핑 — 노멀(중간 밀도) / 헬(별 쏟아지는 빽빽한 판)
     ===================================================================== */
  function campDefs() {
    return '' +
      '<linearGradient id="%P%nsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1840"/><stop offset=".55" stop-color="#22336a"/><stop offset="1" stop-color="#4d4d8f"/></linearGradient>' +
      '<linearGradient id="%P%nground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#234a44"/><stop offset="1" stop-color="#132c2a"/></linearGradient>' +
      '<radialGradient id="%P%moonGlow"><stop offset="0" stop-color="#fff3c0" stop-opacity=".55"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%starGlow"><stop offset="0" stop-color="#fff2b0" stop-opacity=".8"/><stop offset="1" stop-color="#fff2b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%fireGlow"><stop offset="0" stop-color="#ffb34d" stop-opacity=".65"/><stop offset=".55" stop-color="#ff8a3a" stop-opacity=".22"/><stop offset="1" stop-color="#ff8a3a" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%tentG"><stop offset="0" stop-color="#ffd27a"/><stop offset=".55" stop-color="#f08a4b"/><stop offset="1" stop-color="#5a2a3a"/></radialGradient>' +
      '<radialGradient id="%P%flyGlow"><stop offset="0" stop-color="#e9ff8a" stop-opacity=".95"/><stop offset=".4" stop-color="#d4ff6a" stop-opacity=".45"/><stop offset="1" stop-color="#d4ff6a" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%lampGlow"><stop offset="0" stop-color="#ffe58a" stop-opacity=".85"/><stop offset="1" stop-color="#ffe58a" stop-opacity="0"/></radialGradient>';
  }

  function campBg(nStars, seed) {
    var s = '' +
      rc(0, 0, 400, 300, 0, '#0f1840') +
      rc(0, 0, 400, 205, 0, 'url(#' + gid('nsky') + ')') +
      // 은하수 띠 (아주 옅게)
      p('M -20 130 Q 120 70 250 60 Q 340 52 420 20 L 420 82 Q 330 108 240 112 Q 120 122 -20 190 Z', '#8fa6e8', 'opacity=".12"') +
      p('M -20 140 Q 120 82 250 72 Q 340 64 420 34 L 420 70 Q 330 94 240 98 Q 120 108 -20 168 Z', '#c2d0ff', 'opacity=".08"') +
      // 먼 산
      p('M 0 186 Q 40 150 88 176 Q 128 140 176 172 Q 230 132 290 170 Q 340 148 400 178 L 400 215 L 0 215 Z', '#1c2f5e') +
      p('M 0 200 Q 70 172 140 194 Q 220 168 300 192 Q 350 180 400 194 L 400 230 L 0 230 Z', '#152550') +
      // 땅
      p('M 0 214 Q 100 198 200 210 Q 300 198 400 208 L 400 300 L 0 300 Z', 'url(#' + gid('nground') + ')') +
      // 어두운 풀결
      (function () {
        var o = '';
        for (var i = 0; i < 28; i++) {
          var x = 8 + ((i * 89 + 13) % 384), y = 222 + ((i * 43 + 7) % 74);
          o += l('M ' + x + ' ' + y + ' q -3 -6 -5 -8 M ' + x + ' ' + y + ' q 0 -8 1.5 -11 M ' + x + ' ' + y + ' q 4 -5 7 -6', '#2f6a5a', 1.6, 'opacity=".45"');
        }
        return o;
      })();
    return s;
  }

  function makeStars(n, seed, yMax) {
    var out = [];
    var s = seed || 12345;
    var tries = 0;
    while (out.length < n && tries < 900) {
      tries++;
      s = (s * 9301 + 49297) % 233280; var a = s / 233280;
      s = (s * 9301 + 49297) % 233280; var b = s / 233280;
      s = (s * 9301 + 49297) % 233280; var c = s / 233280;
      var x = 8 + a * 384, y = 10 + b * ((yMax || 150) - 10);
      if (Math.hypot(x - 330, y - 46) < 34) continue;     // 달 자리
      if (y < 34) continue;                                // 깃발줄 자리
      var ok = true;
      for (var i = 0; i < out.length; i++) if (Math.hypot(out[i].x - x, out[i].y - y) < 16) { ok = false; break; }
      if (!ok) continue;
      out.push({ x: r1(x), y: r1(y), r: r1(2.2 + c * 2.6), glow: c > 0.72, col: c > 0.5 ? '#fff2b0' : '#e6efff' });
    }
    return out;
  }

  function drawTent(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#f08a4b', dark = st.c2 || '#cf6d34', stripe = st.stripe || '#ffe1bd';
    var flag = '<g' + (st.flagFlip ? ' transform="scale(-1 1)"' : '') + '>' + p('M 0 -104 L 20 -99 L 0 -94 Z', '#ffd166') + '</g>';
    var inner =
      e(0, 4, 74, 12, '#000000', 'opacity=".28"') +
      p('M -66 0 Q -36 -50 0 -88 Q 36 -50 66 0 Z', dark) +
      p('M -58 0 Q -32 -48 0 -86 Q 32 -48 58 0 Z', col) +
      p('M -40 0 Q -26 -38 0 -86 Q -14 -40 -18 0 Z', stripe, 'opacity=".85"') +
      p('M 40 0 Q 26 -38 0 -86 Q 14 -40 18 0 Z', stripe, 'opacity=".85"') +
      p('M -22 0 Q -10 -32 0 -56 Q 10 -32 22 0 Z', '#2a2240') +
      p('M -15 0 Q -6 -25 0 -42 Q 6 -25 15 0 Z', 'url(#' + gid('tentG') + ')') +
      l('M -22 0 Q -10 -32 0 -56 M 22 0 Q 10 -32 0 -56', '#ffe1bd', 2, 'opacity=".8"') +
      e(0, -56, 5.5, 7, '#cf6d34') +
      l('M -56 -2 L -74 4 M 56 -2 L 74 4', '#d9c9a8', 1.6) +
      l('M 0 -86 L 0 -104', '#8a6a4a', 2.4) +
      flag +
      l('M -52 -10 Q -40 -40 -10 -70', '#ffffff', 2, 'opacity=".12"');
    return place(x, y, st, inner);
  }

  function drawDomeTent(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#4fae9c', dark = '#348c7c';
    var inner =
      e(0, 2, 32, 7, '#000000', 'opacity=".28"') +
      p('M -30 0 Q -30 -34 0 -36 Q 30 -34 30 0 Z', col) +
      p('M -30 0 Q -30 -34 0 -36 Q -8 -22 -8 0 Z', dark, 'opacity=".7"') +
      l('M 0 -36 Q 0 -18 0 0 M -16 -30 Q -16 -12 -16 0 M 16 -30 Q 16 -12 16 0', '#d9f2ea', 1.4, 'opacity=".6"') +
      p('M -10 0 Q -10 -16 0 -20 Q 10 -16 10 0 Z', '#1f3a48') +
      p('M -7 0 Q -7 -12 0 -15 Q 7 -12 7 0 Z', 'url(#' + gid('tentG') + ')') +
      l('M -28 -2 L -38 2 M 28 -2 L 38 2', '#d9c9a8', 1.4);
    return place(x, y, st, inner);
  }

  function drawCampfire(x, y, st, o) {
    o = o || {};
    var logRot = st.logRot === undefined ? 30 : st.logRot;
    var inner =
      c(0, -16, 66, 'url(#' + gid('fireGlow') + ')') +
      e(0, 9, 42, 12, '#1a2a2a') +
      // 돌
      e(-32, 8, 9, 5.5, '#7a8a8a') + e(-17, 13, 9, 5, '#8a9a9a') + e(0, 15, 10, 5.5, '#7a8a8a') +
      e(17, 13, 9, 5, '#8a9a9a') + e(32, 8, 9, 5.5, '#7a8a8a') + e(40, 1, 7, 4.5, '#6f8080') + e(-40, 1, 7, 4.5, '#6f8080') +
      // 뒤 통나무
      '<g transform="rotate(-30)">' + rc(-34, -5, 68, 10, 5, '#7a5232') + l('M -22 -2 L 22 -2', '#5a3a22', 1.6, 'opacity=".6"') + '</g>' +
      // 불꽃
      p('M 0 -48 Q 19 -28 13 -6 Q 6 4 0 4 Q -15 4 -17 -12 Q -17 -28 0 -48 Z', '#ff8a3a') +
      p('M 0 -35 Q 11 -21 8 -6 Q 3 2 0 2 Q -10 2 -11 -11 Q -11 -22 0 -35 Z', '#ffd166') +
      p('M 0 -22 Q 5 -12 3 -4 Q -3 0 -5 -6 Q -5 -15 0 -22 Z', '#fff3b0') +
      // 기울어진 통나무 (차이 대상)
      '<g transform="rotate(' + logRot + ')">' + rc(-34, -5, 68, 10, 5, '#6b4628') + l('M -22 -2 L 22 -2', '#4d3018', 1.6, 'opacity=".6"') + e(-34, 0, 4.5, 5, '#8a5a36') + '</g>' +
      // 앞 통나무
      '<g transform="rotate(7)">' + rc(-34, -2, 68, 9, 4.5, '#8a5a36') + e(-34, 2.5, 4.2, 4.4, '#c98a5a') + l('M -20 2 L 20 2', '#5a3a22', 1.5, 'opacity=".5"') + '</g>' +
      // 불똥
      c(-10, -54, 2, '#ffb347', 'opacity=".85"') + c(8, -62, 1.6, '#ffcf7a', 'opacity=".8"') + c(16, -48, 1.4, '#ffb347', 'opacity=".7"');
    return place(x, y, st, inner);
  }

  function drawLantern(x, y, st, o) {
    o = o || {};
    var glass = st.glass || '#ffe58a', frame = '#6b5a4a';
    var inner = c(0, 2, 34, 'url(#' + gid('lampGlow') + ')');
    if (st.square) {
      inner +=
        l('M -7 -14 Q 0 -24 7 -14', frame, 2.2) +
        rc(-11, -12, 22, 26, 6, glass, 'stroke="' + frame + '" stroke-width="2.6"') +
        l('M -11 -12 L 11 14 M 11 -12 L -11 14', frame, 1.6, 'opacity=".8"') +
        rc(-13, -15, 26, 5, 2.5, frame) + rc(-13, 13, 26, 5, 2.5, frame) +
        c(0, 1, 6, '#fff8d6', 'opacity=".7"');
    } else {
      inner +=
        l('M -7 -13 Q 0 -23 7 -13', frame, 2.2) +
        e(0, 1, 11, 13, glass, 'stroke="' + frame + '" stroke-width="2.6"') +
        l('M -5 -11 Q -6 1 -4 12 M 5 -11 Q 6 1 4 12', frame, 1.5, 'opacity=".75"') +
        rc(-9, -16, 18, 5, 2.5, frame) + rc(-9, 12, 18, 5, 2.5, frame) +
        c(0, 1, 5, '#fff8d6', 'opacity=".7"');
    }
    return place(x, y, st, inner);
  }

  function drawFirefly(x, y, st, o) {
    var inner = c(0, 0, 13, 'url(#' + gid('flyGlow') + ')') + c(0, 0, 2.4, '#f6ffb0') + c(-0.7, -0.7, 1, '#ffffff', 'opacity=".8"');
    return place(x, y, st, inner);
  }

  function drawOwl(x, y, st, o) {
    o = o || {};
    var look = st.look === undefined ? -1 : st.look;
    var body = '#b98a5a', dark = '#8f6540', cream = '#f2dfbf';
    var inner =
      l('M -18 18 L 18 18', '#6b4a2a', 3.2) +
      e(0, 4, 13, 15, body) +
      e(0, 6, 8, 10, cream) +
      l('M -5 2 L -3 8 M 0 1 L 0 8 M 5 2 L 3 8', '#c9a878', 1.3, 'opacity=".7"') +
      p('M -12 -8 L -14 -18 L -5 -13 Z', body) + p('M 12 -8 L 14 -18 L 5 -13 Z', body) +
      c(0, -8, 11, body) +
      c(-4.5, -9, 5, '#fffaf0') + c(4.5, -9, 5, '#fffaf0') +
      c(-4.5 + look * 1.7, -9, 2.4, '#3a2a20') + c(4.5 + look * 1.7, -9, 2.4, '#3a2a20') +
      c(-5 + look * 1.7, -9.8, 0.8, '#ffffff') + c(4 + look * 1.7, -9.8, 0.8, '#ffffff') +
      p('M -2.5 -4 L 2.5 -4 L 0 -1 Z', '#f0a04a') +
      e(-10, 6, 4, 9, dark, 'transform="rotate(16 -10 6)"') + e(10, 6, 4, 9, dark, 'transform="rotate(-16 10 6)"') +
      l('M -5 19 L -5 22 M -2 19 L -2 22 M 5 19 L 5 22 M 2 19 L 2 22', '#f0a04a', 1.6);
    return place(x, y, st, inner);
  }

  function drawGuitar(x, y, st, o) {
    o = o || {};
    var wood = '#d9964f', dark = '#8f5a2c', neck = '#7a5232';
    var inner =
      e(0, 40, 24, 5, '#000000', 'opacity=".25"') +
      '<g transform="rotate(18)">' +
      e(0, 22, 16, 17, wood) + e(0, 2, 13, 14, wood) +
      c(0, 6, 5, '#3a2a20') + c(0, 6, 3.6, '#5a4030') +
      rc(-3, -40, 6, 44, 2, neck) +
      rc(-6, -52, 12, 14, 3, dark) +
      c(-7, -48, 1.8, '#fff4e0') + c(7, -48, 1.8, '#fff4e0') + c(-7, -42, 1.8, '#fff4e0') + c(7, -42, 1.8, '#fff4e0') +
      l('M -1.6 -40 L -1.6 8 M 1.6 -40 L 1.6 8', '#fff4e0', 1, 'opacity=".8"') +
      rc(-7, 16, 14, 4, 2, dark) +
      '</g>';
    return place(x, y, st, inner);
  }

  function drawBackpack(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#c9744a', dark = st.c2 || '#a85a36';
    var inner =
      e(0, 20, 20, 4, '#000000', 'opacity=".25"') +
      l('M -10 -14 Q -16 0 -12 10 M 10 -14 Q 16 0 12 10', dark, 4) +
      rc(-15, -14, 30, 34, 9, col) +
      rc(-11, -20, 22, 10, 5, dark) +
      rc(-11, 2, 22, 13, 5, dark) + l('M -9 6 L 9 6', '#ffd166', 2.2) +
      l('M -12 -6 Q 0 -10 12 -6', '#ffffff', 2, 'opacity=".25"');
    return place(x, y, st, inner);
  }

  function drawCooler(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#5b8fd9', lid = '#f4f7fb';
    var inner =
      e(0, 16, 24, 5, '#000000', 'opacity=".25"') +
      l('M -10 -14 Q -8 -22 0 -22 Q 8 -22 10 -14', '#d9dde3', 3.5) +
      rc(-21, -12, 42, 26, 5, col) +
      rc(-22, -17, 44, 8, 4, lid) +
      rc(-22, -1, 44, 3.5, 1.5, '#ffffff', 'opacity=".25"') +
      rc(-3, -12, 6, 8, 2, '#e8edf3') +
      l('M -16 -6 Q -18 2 -15 10', '#ffffff', 2, 'opacity=".25"');
    return place(x, y, st, inner);
  }

  function drawMushroom(x, y, st, o) {
    o = o || {};
    var cap = st.cap || '#e2564e', dot = st.dot || '#fff4e0';
    var inner =
      e(0, 6, 9, 3, '#000000', 'opacity=".22"') +
      rc(-4, -2, 8, 10, 3, '#f2e2c8') +
      p('M -13 0 Q -13 -14 0 -14 Q 13 -14 13 0 Q 0 4 -13 0 Z', cap) +
      c(-6, -6, 2.2, dot) + c(3, -9, 1.8, dot) + c(6, -3, 1.8, dot);
    return place(x, y, st, inner);
  }

  function drawRock(x, y, st, o) {
    o = o || {};
    var col = st.c1 || '#5a6a72';
    var inner =
      e(0, 5, 12, 3, '#000000', 'opacity=".22"') +
      p('M -12 4 Q -13 -4 -5 -8 Q 4 -11 10 -4 Q 14 2 8 5 Q 0 8 -12 4 Z', col) +
      p('M -6 -5 Q 0 -8 5 -5', '#ffffff', 'opacity=".18" stroke="#ffffff" stroke-width="2"');
    return place(x, y, st, inner);
  }

  function drawLogSeat(x, y, st, o) {
    o = o || {};
    var inner =
      e(0, 14, 34, 6, '#000000', 'opacity=".25"') +
      rc(-34, -6, 68, 18, 9, '#8a5a36') +
      e(-34, 3, 7, 9, '#c98a5a') + e(-34, 3, 3.5, 4.5, '#a86a3c') +
      l('M -22 -2 L 24 -2 M -20 4 L 26 4', '#6b4426', 1.5, 'opacity=".55"');
    return place(x, y, st, inner);
  }

  /* ---------- 노멀: 밤하늘 캠핑 ---------- */
  function buildCampNormal() {
    var B = new Builder();
    B.defs(campDefs());
    B.bg(campBg());
    var stars = makeStars(9, 4242, 140);
    stars.forEach(function (q, i) {
      B.item('star' + i, q.x, q.y, 1, function (st) { return drawStar(q.x, q.y, st, { r: q.r, col: q.col, glow: q.glow }); });
    });

    B.item('moon', 330, 46, 2, function (st) { return drawMoon(330, 46, st, { r: 20, P: { moon: '#fff0b8', moonCrater: '#e8d18a' } }); });
    B.item('pine1', 34, 228, 4, function (st) { return drawPine(34, 228, st, { s: 0.95, P: { trunk: '#3a2a22', pine: '#1f5a52', pineDark: '#16443e', pineLight: '#2a6e62' } }); });
    B.item('pine2', 372, 230, 4, function (st) { return drawPine(372, 230, st, { s: 0.9, P: { trunk: '#3a2a22', pine: '#1f5a52', pineDark: '#16443e', pineLight: '#2a6e62' } }); });
    B.item('pine3', 88, 222, 3, function (st) { return drawPine(88, 222, st, { s: 0.6, P: { trunk: '#3a2a22', pine: '#1c524b', pineDark: '#143e38', pineLight: '#27665c' } }); });
    B.item('pine4', 302, 224, 3, function (st) { return drawPine(302, 224, st, { s: 0.62, P: { trunk: '#3a2a22', pine: '#1c524b', pineDark: '#143e38', pineLight: '#27665c' } }); });

    B.item('tent', 150, 234, 6, function (st) { return drawTent(150, 234, st, {}); });
    B.item('campfire', 262, 264, 7, function (st) { return drawCampfire(262, 264, st, {}); });
    B.item('lantern', 216, 240, 8, function (st) { return drawLantern(216, 240, st, {}); }, { sc: 0.9 });
    B.item('backpack', 72, 250, 7, function (st) { return drawBackpack(72, 250, st, {}); }, { sc: 0.85 });
    B.item('cooler', 108, 274, 7, function (st) { return drawCooler(108, 274, st, {}); }, { sc: 0.85 });
    B.item('log', 336, 270, 8, function (st) { return drawLogSeat(336, 270, st, {}); }, { sc: 0.9 });
    B.item('guitar', 360, 244, 8, function (st) { return drawGuitar(360, 244, st, {}); }, { sc: 0.8 });
    B.item('owl', 322, 248, 9, function (st) { return drawOwl(322, 248, st, {}); }, { sc: 0.72 });
    B.item('mug', 292, 274, 8, function (st) { return drawMug(292, 274, st, { c1: '#fff4e0', c2: '#5b8fd9' }); }, { sc: 0.7 });
    // 반딧불 3마리
    B.item('firefly1', 232, 222, 9, function (st) { return drawFirefly(232, 222, st, {}); });
    B.item('firefly2', 290, 230, 9, function (st) { return drawFirefly(290, 230, st, {}); }, { sc: 0.85 });
    B.item('firefly3', 304, 208, 9, function (st) { return drawFirefly(304, 208, st, {}); }, { sc: 1.05 });

    /* --- 차이 5개: 색 · 방향 · 개수 · 모양 --- */
    B.diff({ id: 'tentColor', tier: 2, kind: 'recolor', item: 'tent', state: { c1: '#5bb8c9', c2: '#3f96a8', stripe: '#d9f2f5' }, x: 150, y: 192, r: 52,
      desc: '텐트 천 색 (주황 → 청록)', from: '#f08a4b', to: '#5bb8c9' });
    B.diff({ id: 'tentFlagFlip', tier: 2, kind: 'flip', item: 'tent', state: { flagFlip: true }, x: 159, y: 135, r: 15,
      desc: '텐트 꼭대기 깃발의 방향 (오른쪽 → 왼쪽)' });
    B.diff({ id: 'fireflyGone', tier: 2, kind: 'count', item: 'firefly3', state: { hidden: true }, x: 304, y: 208, r: 14,
      desc: '반딧불 개수 (3마리 → 2마리)' });
    B.diff({ id: 'coolerColor', tier: 2, kind: 'recolor', item: 'cooler', state: { c1: '#ef7a6a' }, x: 108, y: 274, r: 21,
      desc: '아이스박스 색 (파랑 → 산호빛 빨강)', from: '#5b8fd9', to: '#ef7a6a' });
    B.diff({ id: 'lanternShape', tier: 2, kind: 'shape', item: 'lantern', state: { square: 1 }, x: 216, y: 238, r: 17,
      desc: '랜턴 모양 (둥근 랜턴 → 네모 랜턴)' });
    return B.scene('밤하늘 캠핑', '모닥불 곁에서 별을 보는 밤');
  }

  /* ---------- 헬: 별 쏟아지는 캠핑 (빽빽한 판) ---------- */
  function buildCampHell() {
    var B = new Builder();
    B.defs(campDefs());
    B.bg(campBg());
    B.bgAdd(
      // 밤 구름 두 조각
      e(116, 86, 30, 10, '#33487f', 'opacity=".55"') + e(104, 80, 16, 9, '#33487f', 'opacity=".55"') + e(126, 78, 18, 10, '#3a4f8a', 'opacity=".5"') +
      e(232, 104, 26, 8, '#33487f', 'opacity=".5"') + e(222, 99, 14, 7, '#3a4f8a', 'opacity=".45"') + e(240, 97, 15, 8, '#33487f', 'opacity=".5"') +
      // 먼 능선 소나무 숲 실루엣
      (function () {
        var o = '';
        var xs = [96, 110, 126, 142, 164, 188, 206, 226, 248, 268, 286, 302];
        for (var i = 0; i < xs.length; i++) {
          var x = xs[i], h = 14 + ((i * 7) % 11), w = 7 + (i % 3);
          o += '<path d="M ' + x + ' ' + (220 - h) + ' L ' + (x + w) + ' 220 L ' + (x - w) + ' 220 Z" fill="#13254e" opacity=".9"/>';
        }
        return o;
      })()
    );
    var stars = makeStars(30, 9173, 152);
    var targetStar = stars[17];
    stars.forEach(function (q, i) {
      B.item('star' + i, q.x, q.y, 1, function (st) { return drawStar(q.x, q.y, st, { r: q.r, col: q.col, glow: q.glow }); });
    });
    // 별똥별 하나 (장식)
    B.item('shooting', 98, 34, 2, function (st) { return l('M 92 30 L 118 16', '#ffffff', 1.6, 'opacity=".7"') + c(92, 30, 2, '#ffffff'); });

    B.item('moon', 330, 46, 2, function (st) { return drawMoon(330, 46, st, { r: 21, P: { moon: '#fff0b8', moonCrater: '#e8d18a' } }); });
    var bcols = ['#e8a04a', '#d9724f', '#6fb8a8', '#e88aa0', '#8fa8e0', '#e8c45a'];
    B.item('bunting', 0, 0, 3, function (st) { return drawBunting(-12, 8, 412, 12, 200, 36, 16, bcols, st); });

    /* 숲 */
    B.item('pine1', 26, 230, 4, function (st) { return drawPine(26, 230, st, { s: 0.95, P: { trunk: '#3a2a22', pine: '#1f5a52', pineDark: '#16443e', pineLight: '#2a6e62' } }); });
    B.item('pine2', 384, 232, 4, function (st) { return drawPine(384, 232, st, { s: 0.92, P: { trunk: '#3a2a22', pine: '#1f5a52', pineDark: '#16443e', pineLight: '#2a6e62' } }); });
    B.item('pine3', 64, 224, 3, function (st) { return drawPine(64, 224, st, { s: 0.56, P: { trunk: '#3a2a22', pine: '#1c524b', pineDark: '#143e38', pineLight: '#27665c' } }); });
    B.item('pine4', 360, 228, 3, function (st) { return drawPine(360, 228, st, { s: 0.58, P: { trunk: '#3a2a22', pine: '#1c524b', pineDark: '#143e38', pineLight: '#27665c' } }); });
    B.item('pine5', 44, 226, 3, function (st) { return drawPine(44, 226, st, { s: 0.42, P: { trunk: '#3a2a22', pine: '#184a44', pineDark: '#123832', pineLight: '#235c54' } }); });

    /* 텐트 2개 + 별똥별 */
    B.item('tent', 132, 228, 6, function (st) { return drawTent(132, 228, st, {}); }, { sc: 1.04 });
    B.item('dome', 312, 246, 6, function (st) { return drawDomeTent(312, 246, st, {}); }, { sc: 0.82 });

    /* 모닥불 · 랜턴 · 소품 */
    B.item('campfire', 214, 264, 9, function (st) { return drawCampfire(214, 264, st, {}); }, { sc: 0.95 });
    B.item('logSeatL', 86, 274, 8, function (st) { return drawLogSeat(86, 274, st, {}); }, { sc: 0.8 });
    B.item('lantern1', 176, 246, 9, function (st) { return drawLantern(176, 246, st, {}); }, { sc: 0.85 });
    B.item('lantern2', 352, 262, 9, function (st) { return drawLantern(352, 262, st, {}); }, { sc: 0.8 });
    B.item('backpack', 40, 248, 8, function (st) { return drawBackpack(40, 248, st, {}); }, { sc: 0.78 });
    B.item('cooler', 72, 256, 8, function (st) { return drawCooler(72, 256, st, {}); }, { sc: 0.72 });
    B.item('guitar', 370, 236, 8, function (st) { return drawGuitar(370, 236, st, {}); }, { sc: 0.72 });
    B.item('owl', 104, 260, 10, function (st) { return drawOwl(104, 260, st, {}); }, { sc: 0.68 });
    B.item('rock2', 184, 260, 9, function (st) { return drawRock(184, 260, st, {}); }, { sc: 0.85 });
    B.item('mug', 250, 276, 8, function (st) { return drawMug(250, 276, st, { c1: '#fff4e0', c2: '#e88a6a' }); }, { sc: 0.66 });
    B.item('marshStick', 282, 252, 9, function (st) {
      var inner = l('M 24 26 L -20 -16', '#b98a5a', 2.6) +
        rc(-24, -22, 16, 9, 4.5, '#fffaf0', 'transform="rotate(-42 -16 -17)"') +
        rc(-16, -31, 16, 9, 4.5, '#fff4e0', 'transform="rotate(-42 -8 -26)"') +
        rc(-6, -38, 15, 8.5, 4.2, '#fffaf0', 'transform="rotate(-42 2 -34)" opacity=".95"');
      return place(282, 252, st, inner);
    });

    /* 반딧불 8마리 */
    var flies = [[160, 210], [188, 192], [232, 198], [246, 224], [284, 232], [300, 210], [112, 210], [330, 218]];
    flies.forEach(function (q, i) {
      B.item('fly' + i, q[0], q[1], 10, function (st) { return drawFirefly(q[0], q[1], st, {}); }, { sc: i % 2 ? 0.8 : 1 });
    });

    /* 바닥 소품: 버섯 4 · 돌 5 · 통나무 */
    B.item('mush1', 46, 286, 9, function (st) { return drawMushroom(46, 286, st, {}); }, { sc: 0.8 });
    B.item('mush2', 58, 278, 9, function (st) { return drawMushroom(58, 278, st, { dot: st.dot || '#fff4e0' }); }, { sc: 0.7 });
    B.item('mush3', 276, 288, 9, function (st) { return drawMushroom(276, 288, st, {}); }, { sc: 0.68 });
    B.item('mush4', 338, 290, 9, function (st) { return drawMushroom(338, 290, st, { cap: '#d97a4a' }); }, { sc: 0.62 });
    B.item('rockA', 134, 286, 9, function (st) { return drawRock(134, 286, st, {}); }, { sc: 0.8 });
    B.item('rockB', 240, 286, 9, function (st) { return drawRock(240, 286, st, {}); }, { sc: 0.9 });
    B.item('rockC', 326, 282, 9, function (st) { return drawRock(326, 282, st, {}); }, { sc: 0.7 });
    B.item('rockD', 390, 288, 9, function (st) { return drawRock(390, 288, st, {}); }, { sc: 0.85 });
    B.item('rockE', 158, 282, 9, function (st) { return drawRock(158, 282, st, {}); }, { sc: 0.6 });
    B.item('tuftA', 122, 292, 3, function (st) { return l('M 118 292 q -3 -6 -5 -8 M 122 292 q 0 -8 1.5 -11 M 122 292 q 4 -5 7 -6', '#2f6a5a', 1.8, 'opacity=".7"'); });
    B.item('tuftB', 302, 292, 3, function (st) { return l('M 298 292 q -3 -6 -5 -8 M 302 292 q 0 -8 1.5 -11 M 302 292 q 4 -5 7 -6', '#2f6a5a', 1.8, 'opacity=".7"'); });

    /* --- 차이 10개: 미세 디테일만 --- */
    B.diff({ id: 'starMissing', tier: 4, kind: 'count', item: 'star17', state: { hidden: true }, x: targetStar.x, y: targetStar.y, r: 12,
      desc: '별 30개 중 하나가 사라짐 (30 → 29개)' });
    B.diff({ id: 'moonScale', tier: 4, kind: 'scale', item: 'moon', state: { sc: 0.9 }, x: 330, y: 46, r: 25,
      desc: '달의 크기 (10% 작아짐)', from: 'r 21', to: 'r 18.9' });
    B.diff({ id: 'buntingFlag', tier: 4, kind: 'recolor', item: 'bunting', state: { altIdx: 4, alt: '#b39ae0' }, x: 107, y: 22, r: 11,
      desc: '깃발 하나의 색 (하늘파랑 → 연보라)', from: '#8fa8e0', to: '#b39ae0' });
    B.diff({ id: 'fireLogRot', tier: 4, kind: 'angle', item: 'campfire', state: { logRot: 46 }, x: 242, y: 278, r: 15,
      desc: '모닥불에 기운 통나무의 각도 (16° 더 기울어짐)', from: 'rot 30°', to: 'rot 46°' });
    B.diff({ id: 'lanternGlow', tier: 4, kind: 'recolor', item: 'lantern1', state: { glass: '#ffb85c' }, x: 176, y: 244, r: 14,
      desc: '랜턴 유리 빛깔 (연노랑 → 주황빛 호박색)', from: '#ffe58a', to: '#ffb85c' });
    B.diff({ id: 'owlPupil', tier: 4, kind: 'detail', item: 'owl', state: { look: 1 }, x: 104, y: 254, r: 13,
      desc: '올빼미 눈동자의 시선 (왼쪽 → 오른쪽)' });
    B.diff({ id: 'tentStripe', tier: 4, kind: 'recolor', item: 'tent', state: { stripe: '#ffd08a' }, x: 147, y: 190, r: 22,
      desc: '텐트 세로 줄무늬의 색 (크림 → 연주황)', from: '#ffe1bd', to: '#ffd08a' });
    B.diff({ id: 'mushroomDot', tier: 4, kind: 'recolor', item: 'mush2', state: { dot: '#ffc2d2' }, x: 57, y: 273, r: 11,
      desc: '작은 버섯 점박이의 색 (크림 → 연분홍)', from: '#fff4e0', to: '#ffc2d2' });
    B.diff({ id: 'fireflyCount', tier: 4, kind: 'count', item: 'fly4', state: { hidden: true }, x: 284, y: 232, r: 13,
      desc: '반딧불 개수 (8마리 → 7마리)' });
    B.diff({ id: 'rockShift', tier: 4, kind: 'move', item: 'rockB', state: { dx: 9 }, x: 245, y: 284, r: 14,
      desc: '작은 바윗돌 하나가 오른쪽으로 9칸(≈8px) 이동' });
    return B.scene('별 쏟아지는 캠핑', '별이 쏟아지는 밤, 고요한 캠핑장');
  }

  /* =====================================================================
     5. 도서관 — 노멀(중간 밀도) / 헬(고서점 미로, 빽빽한 판)
     ===================================================================== */
  function libraryDefs(win, night) {
    return '' +
      '<linearGradient id="%P%wall" x1="0" y1="0" x2="0" y2="1">' +
      (night ? '<stop offset="0" stop-color="#3f6258"/><stop offset="1" stop-color="#2a4640"/>' : '<stop offset="0" stop-color="#fff7ea"/><stop offset="1" stop-color="#f5e3c8"/>') +
      '</linearGradient>' +
      '<linearGradient id="%P%floor" x1="0" y1="0" x2="0" y2="1">' +
      (night ? '<stop offset="0" stop-color="#8a5a3c"/><stop offset="1" stop-color="#5a3a24"/>' : '<stop offset="0" stop-color="#d6a373"/><stop offset="1" stop-color="#b8824f"/>') +
      '</linearGradient>' +
      '<linearGradient id="%P%winSky" x1="0" y1="0" x2="0" y2="1">' +
      (night ? '<stop offset="0" stop-color="#1f2a5a"/><stop offset=".62" stop-color="#5a4a8a"/><stop offset="1" stop-color="#f0987a"/>' : '<stop offset="0" stop-color="#8fd3ff"/><stop offset="1" stop-color="#e8f8ff"/>') +
      '</linearGradient>' +
      '<radialGradient id="%P%glow"><stop offset="0" stop-color="#fff0b0" stop-opacity=".85"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%sunShade" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#ffe38a"/><stop offset=".55" stop-color="#ffd166"/><stop offset="1" stop-color="#ffb347"/></radialGradient>' +
      '<radialGradient id="%P%moonGlow"><stop offset="0" stop-color="#fff3c0" stop-opacity=".65"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%starGlow"><stop offset="0" stop-color="#fff2b0" stop-opacity=".8"/><stop offset="1" stop-color="#fff2b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%candleGlow"><stop offset="0" stop-color="#ffd27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>' +
      '<clipPath id="%P%winClip"><rect x="' + win.x + '" y="' + win.y + '" width="' + win.w + '" height="' + win.h + '" rx="8"/></clipPath>';
  }

  function windowUnit(win, frame, hill1, hill2, night) {
    var x = win.x, y = win.y, w = win.w, h = win.h;
    var mx = x + w / 2, my = y + h * 0.52;
    var s =
      '<g clip-path="url(#' + gid('winClip') + ')">' +
      rc(x, y, w, h, 0, 'url(#' + gid('winSky') + ')') +
      p('M ' + x + ' ' + (y + h - 26) + ' Q ' + (x + w * 0.3) + ' ' + (y + h - 42) + ' ' + (x + w * 0.55) + ' ' + (y + h - 28) + ' Q ' + (x + w * 0.8) + ' ' + (y + h - 38) + ' ' + (x + w) + ' ' + (y + h - 28) + ' L ' + (x + w) + ' ' + (y + h) + ' L ' + x + ' ' + (y + h) + ' Z', hill1) +
      p('M ' + x + ' ' + (y + h - 14) + ' Q ' + (x + w * 0.35) + ' ' + (y + h - 24) + ' ' + (x + w * 0.62) + ' ' + (y + h - 14) + ' Q ' + (x + w * 0.85) + ' ' + (y + h - 20) + ' ' + (x + w) + ' ' + (y + h - 14) + ' L ' + (x + w) + ' ' + (y + h) + ' L ' + x + ' ' + (y + h) + ' Z', hill2) +
      '</g>' +
      rc(x, y, w, h, 8, 'none', 'stroke="' + frame + '" stroke-width="7"') +
      rc(x, y, w, h, 8, 'none', 'stroke="#000000" stroke-opacity=".12" stroke-width="1.2"') +
      rc(mx - 2.5, y + 3, 5, h - 6, 0, frame) + rc(x + 3, my - 2.5, w - 6, 5, 0, frame) +
      rc(x - 9, y + h - 3, w + 18, 9, 4, frame) + rc(x - 9, y + h + 4, w + 18, 3.5, 1.7, 'rgba(0,0,0,.22)');
    return s;
  }

  function drawBookRow(x, y, specs, st) {
    var s = '';
    var cur = 0;
    for (var i = 0; i < specs.length; i++) {
      var b = specs[i];
      var w = b.w, h = b.h;
      var cx = cur + w / 2;
      if (st.missIdx !== i) {
        var col = (st.altIdx === i) ? st.alt : b.col;
        var band = (st.bandIdx === i) ? st.bandAlt : (b.band || '#f2d488');
        var rot = (b.lean || 0) + ((st.tiltIdx === i) ? st.tilt : 0);
        var inner = rc(-w / 2, -h, w, h, 2.5, col) +
          rc(-w / 2 + 1, -h + 3, w - 2, 5, 1.2, band, 'opacity=".92"') +
          rc(-w / 2 + 2.5, -h + 13, w - 5, 9, 1.5, '#fff6e0', 'opacity=".78"') +
          l('M ' + (-w / 2 + 4) + ' ' + (-h + 17) + ' L ' + (w / 2 - 4) + ' ' + (-h + 17), '#a8947a', 1.4) +
          rc(-w / 2, -5, w, 5, 1.2, '#000000', 'opacity=".14"') +
          rc(-w / 2 + 1.3, -h + 1.5, 2, h - 3, 1, '#ffffff', 'opacity=".22"') +
          rc(-w / 2, -h, w, h, 2.5, 'none', 'stroke="#000000" stroke-opacity=".12" stroke-width="1"');
        if (b.bm && st.bmOff !== i) inner += p('M -2 ' + (-h) + ' L 2 ' + (-h) + ' L 2 ' + (-h + 14) + ' L 0 ' + (-h + 10) + ' L -2 ' + (-h + 14) + ' Z', b.bm);
        if (b.dot) inner += c(0, -h / 2 + 2, 2, b.dot);
        s += '<g transform="translate(' + r1(x + cx) + ' ' + y + ') rotate(' + rot + ')">' + inner + '</g>';
      }
      cur += w + 2;
    }
    return s;
  }

  function bookPos(specs, x0, idx) {
    var cx = x0;
    for (var i = 0; i < idx; i++) cx += specs[i].w + 2;
    return cx + specs[idx].w / 2;
  }

  function makeBookSpecs(n, seed, hMin, hMax, cols, opt) {
    opt = opt || {};
    var out = [], s = seed || 17;
    for (var i = 0; i < n; i++) {
      s = (s * 9301 + 49297) % 233280; var a = s / 233280;
      s = (s * 9301 + 49297) % 233280; var b = s / 233280;
      out.push({
        w: Math.round(15 + a * 6),
        h: Math.round(hMin + b * (hMax - hMin)),
        col: cols[Math.floor(a * cols.length) % cols.length],
        band: opt.band || '#f2d488',
        bm: (opt.bm && i === opt.bm.at) ? opt.bm.col : null,
        dot: (!opt.bm && b > 0.8) ? '#fff4e0' : null
      });
    }
    return out;
  }

  function drawArmchair(x, y, st, o) {
    o = o || {};
    var chair = st.c1 || '#d9a24a', dark = st.c2 || '#bf8836', cushion = st.cushion || '#ef8a6a', cushionD = o.cdn || '#d97258';
    var inner =
      e(0, 2, 60, 10, '#5a3a1e', 'opacity=".2"') +
      rc(-46, -12, 10, 14, 3, '#7a5232') + rc(36, -12, 10, 14, 3, '#7a5232') +
      rc(-50, -84, 100, 62, 26, chair) +
      rc(-42, -76, 84, 46, 20, dark, 'opacity=".38"') +
      c(-24, -58, 2.6, '#a8742c') + c(0, -62, 2.6, '#a8742c') + c(24, -58, 2.6, '#a8742c') +
      rc(-54, -46, 18, 42, 9, chair) + rc(36, -46, 18, 42, 9, chair) +
      rc(-48, -42, 12, 34, 6, dark, 'opacity=".3"') + rc(36, -42, 12, 34, 6, dark, 'opacity=".3"') +
      rc(-48, -30, 96, 24, 10, dark) +
      rc(-40, -42, 80, 22, 10, cushion) +
      rc(-34, -38, 68, 6, 3, '#ffffff', 'opacity=".25"') +
      rc(-52, -14, 104, 14, 6, chair) +
      l('M -44 -8 L 44 -8', dark, 2.4, 'opacity=".55"');
    return place(x, y, st, inner);
  }

  function drawFloorLamp(x, y, st, o) {
    o = o || {};
    var shade = st.c1 || '#f5d27a', dark = o.dark || '#d9b25a';
    var inner =
      e(0, 1, 24, 6, '#5a3a1e', 'opacity=".22"') +
      e(0, -1, 17, 4.5, '#8a6a4a') +
      l('M 0 -4 L 0 -94', '#8a6a4a', 3.4) +
      c(0, -88, 44, 'url(#' + gid('glow') + ')') +
      p('M -25 -88 L -14 -116 Q 0 -120 14 -116 L 25 -88 Z', shade) +
      p('M -14 -116 Q 0 -120 14 -116 L 12 -107 Q 0 -111 -12 -107 Z', '#ffffff', 'opacity=".28"') +
      e(0, -88, 25, 5, dark) +
      c(0, -84, 5, '#fff4b8') +
      l('M 8 -86 L 8 -76', '#d9b25a', 1.4) + c(8, -75, 1.8, '#d9b25a');
    return place(x, y, st, inner);
  }

  function drawGlobe(x, y, st, o) {
    o = o || {};
    var sea = st.c1 || '#5fb5c9', land = '#8fd07a';
    var inner =
      c(0, 0, 12.5, sea) +
      p('M -9 -5 Q -4 -9 1 -6 Q 6 -8 8 -2 Q 5 2 1 1 Q -3 5 -8 2 Z', land) +
      p('M -4 4 Q 0 5 3 8 Q 0 11 -3 8 Z', land) +
      p('M -8 -2 Q -12 -8 -10 -12', 'none', 'stroke="#b07a4a" stroke-width="2"') +
      l('M 9 -10 Q 15 0 8 10', '#b07a4a', 2) +
      l('M 0 12 L 0 16', '#b07a4a', 3) + e(0, 17, 9, 3, '#b07a4a') +
      e(-4, -5, 3.5, 2.2, '#ffffff', 'opacity=".3"');
    return place(x, y, st, inner);
  }

  function drawFrameSmall(x, y, st, o) {
    o = o || {};
    var night = st.shape === 1;
    var art = night
      ? rc(-12, -15, 24, 30, 2, '#2a3766') + p('M 2 -8 A 6 6 0 1 0 1 4 A 4.5 4.5 0 1 1 2 -8 Z', '#ffe58a') +
        c(-6, -8, 1.2, '#ffffff') + c(7, -10, 1, '#ffffff') + c(-5, 8, 1, '#ffffff') + p('M -12 12 L 0 6 L 12 12 L 12 15 L -12 15 Z', '#3f6a6a')
      : rc(-12, -15, 24, 30, 2, '#bfe6f7') + c(3, -7, 4, '#ffd166') + p('M -12 4 L -3 -4 L 2 1 L 5 -3 L 12 4 L 12 15 L -12 15 Z', '#8fd07a') + p('M -12 9 L 0 6 L 12 9 L 12 15 L -12 15 Z', '#6fc06a');
    var inner =
      c(1, 2, 20, '#000000', 'opacity=".14"') +
      rc(-17, -19, 34, 38, 4, '#b98252') +
      rc(-14, -16, 28, 32, 2, '#fff6e6') +
      art +
      rc(-17, -19, 34, 38, 4, 'none', 'stroke="#8f6038" stroke-width="1.5"');
    return place(x, y, st, inner);
  }

  function drawLadder(x, y, st, o) {
    o = o || {};
    var wood = '#c98a52', dark = '#a8703c', rungOff = st.rungOff === undefined ? -1 : st.rungOff;
    var inner = '';
    // 사다리: 아래 (0,0) → 위 (26,-166)
    var n = o.rungs || 6;
    inner += l('M 0 0 L 28 -166', wood, 5) + l('M 26 0 L 54 -166', wood, 5);
    inner += l('M 0 0 L 28 -166', dark, 1.2, 'opacity=".5"') + l('M 26 0 L 54 -166', dark, 1.2, 'opacity=".5"');
    for (var i = 0; i < n; i++) {
      if (i === rungOff) continue;
      var t = 0.12 + i * (0.78 / (n - 1));
      var lx = 28 * t, ly = -166 * t;
      inner += rc(lx - 1, ly - 2.6, 28, 5.2, 2, wood) + rc(lx - 1, ly - 2.6, 28, 2, 1, '#ffffff', 'opacity=".22"');
    }
    return place(x, y, st, inner);
  }

  function drawSideTableSmall(x, y, st, o) {
    o = o || {};
    var wood = o.wood || '#c98a52', dark = o.dark || '#a8703c';
    var inner =
      e(0, 1, 50, 9, '#5a3a1e', 'opacity=".2"') +
      rc(-44, -42, 10, 44, 4, dark) + rc(34, -42, 10, 44, 4, dark) +
      rc(-8, -30, 16, 30, 4, dark) +
      e(0, -46, 60, 16, wood) +
      e(0, -48, 54, 12, '#e2b27a', 'opacity=".6"') +
      rc(-60, -50, 120, 10, 5, dark);
    return place(x, y, st, inner);
  }

  function drawCandles(x, y, st, o) {
    o = o || {};
    var sc = st.flameScale || 1;      // 가운데 촛불에만 적용
    var hts = [16, 24, 14];
    var xs = [-12, 0, 11];
    var inner = e(0, 8, 18, 4, '#000000', 'opacity=".2"');
    for (var i = 0; i < 3; i++) {
      var cx = xs[i], h = hts[i];
      var fs = (i === 1) ? sc : 1;
      inner += rc(cx - 4.5, -h + 8, 9, h, 2.5, '#fff3dc') +
        l('M ' + cx + ' ' + (-h + 8) + ' L ' + cx + ' ' + (-h + 5), '#7a6a5a', 1.4) +
        c(cx, -h + 2, 12 * fs, 'url(#' + gid('candleGlow') + ')') +
        '<g transform="translate(' + cx + ' ' + (-h) + ') scale(' + fs + ')">' +
        p('M 0 -9 Q 5 -3 3 1 Q 0 3 -3 1 Q -5 -3 0 -9 Z', '#ffb347') +
        p('M 0 -5 Q 2 -2 1.5 0.5 Q 0 1.5 -1.5 0.5 Q -2 -2 0 -5 Z', '#fff3b0') +
        '</g>';
    }
    return place(x, y, st, inner);
  }

  function drawRugPattern(x, y, st, o) {
    o = o || {};
    var base = '#a8453a', gold = '#f2c46a', cream = '#ffe9c8';
    var altIdx = st.altIdx === undefined ? -1 : st.altIdx;
    var inner =
      e(0, 0, 150, 24, '#2a1a10', 'opacity=".22"') +
      e(0, 0, 148, 22, base) +
      e(0, 0, 136, 17, 'none', 'stroke="' + gold + '" stroke-width="2.4" opacity=".85"') +
      e(0, 0, 122, 13, '#8f3a32');
    for (var i = 0; i < 7; i++) {
      var dx = -90 + i * 30;
      var col = i === altIdx ? st.alt : (i % 2 ? cream : gold);
      inner += p('M ' + dx + ' -8 L ' + (dx + 11) + ' 0 L ' + dx + ' 8 L ' + (dx - 11) + ' 0 Z', col, 'opacity=".92"');
    }
    inner += e(0, 0, 148, 22, 'none', 'stroke="#000000" stroke-opacity=".18" stroke-width="1.5"');
    return place(x, y, st, inner);
  }

  function drawPlantTall(x, y, st, o) {
    o = o || {};
    var leaf = '#4fae62', leafD = '#3a8f52', pot = '#b8704a', off = st.leafOff;
    var leaves = [
      { lx: -12, ly: -34, a: -34, rx: 7.5, ry: 17 },
      { lx: 12, ly: -44, a: 32, rx: 7.5, ry: 18 },
      { lx: -10, ly: -60, a: -26, rx: 7, ry: 17 },
      { lx: 12, ly: -74, a: 28, rx: 7, ry: 16 },
      { lx: -2, ly: -92, a: -6, rx: 7, ry: 16 }
    ];
    var lv = '';
    leaves.forEach(function (q, i) {
      if (off === i) return;
      lv += l('M 0 -6 Q ' + q.lx * 0.6 + ' ' + (q.ly * 0.5) + ' ' + q.lx + ' ' + q.ly, '#3a8f52', 2.2) +
        '<g transform="translate(' + q.lx + ' ' + q.ly + ') rotate(' + q.a + ')">' +
        e(0, -15, q.rx, q.ry, i % 2 ? leafD : leaf) +
        l('M 0 -2 L 0 -28', '#2f7a45', 1.3, 'opacity=".5"') +
        e(-2.4, -18, 2, 6, '#ffffff', 'opacity=".18"') + '</g>';
    });
    var inner =
      e(0, 17, 18, 4, '#000000', 'opacity=".25"') +
      lv +
      p('M -15 -8 L 15 -8 L 11 18 Q 0 22 -11 18 Z', pot) +
      rc(-18, -12, 36, 8, 4, pot) + rc(-15, -11, 30, 2.6, 1.3, '#ffffff', 'opacity=".25"') +
      e(0, -9, 13, 3, '#6b4a32');
    return place(x, y, st, inner);
  }

  /* ---------- 노멀: 도서관 ---------- */
  function buildLibraryNormal() {
    var win = { x: 280, y: 46, w: 72, h: 96 };
    var B = new Builder();
    B.defs(libraryDefs(win, false));
    // 배경: 벽 · 몰딩 · 마루
    B.bg(
      rc(0, 0, 400, 300, 0, 'url(#' + gid('wall') + ')') +
      rc(0, 0, 400, 236, 0, 'url(#' + gid('wall') + ')') +
      // 벽지 세로 줄무늬
      (function () { var o = ''; for (var x = 8; x < 400; x += 34) o += rc(x, 0, 14, 228, 0, '#f0dcc0', 'opacity=".35"'); return o; })() +
      // 마루
      rc(0, 236, 400, 64, 0, 'url(#' + gid('floor') + ')') +
      rc(0, 230, 400, 7, 0, '#a06a3c') +
      rc(0, 237, 400, 2.5, 0, '#ffffff', 'opacity=".2"') +
      (function () {
        var o = '';
        [254, 272, 290].forEach(function (y) { o += rc(0, y, 400, 1.6, 0, '#8f6038', 'opacity=".5"'); });
        for (var i = 0; i < 9; i++) { var x = 18 + i * 48; o += rc(x, 237, 1.6, 17, 0, '#8f6038', 'opacity=".4"') + rc(x + 24, 254, 1.6, 18, 0, '#8f6038', 'opacity=".4"') + rc(x - 8, 272, 1.6, 18, 0, '#8f6038', 'opacity=".4"') + rc(x + 20, 290, 1.6, 10, 0, '#8f6038', 'opacity=".4"'); }
        return o;
      })() +
      windowUnit(win, '#fffaf2', '#bfe6b0', '#93d488', false)
    );
    // 창 커튼
    B.item('curtainL', 284, 44, 6, function (st) { return drawCurtain(284, 44, st, {}); }, { sc: 0.76 });
    B.item('curtainR', 348, 44, 6, function (st) { return drawCurtain(348, 44, Object.assign({ flip: true }, st), {}); }, { sc: 0.76 });
    B.item('winCloud', 300, 72, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawCloud(300, 74, st, '#ffffff', '#d9ecfb') + '</g>'; }, { sc: 0.42 });
    B.item('winSun', 334, 64, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawSun(334, 64, st, { r: 8, P: { sun: '#ffd166', sun2: '#ffb347' } }) + '</g>'; });

    // 책장 구조 (배경)
    B.bgAdd(
      rc(16, 38, 236, 192, 6, '#a8703c') +
      rc(24, 46, 220, 176, 3, '#7a5232') +
      rc(24, 46, 220, 176, 3, 'none', 'stroke="#5f3d22" stroke-width="2" opacity=".5"') +
      rc(16, 38, 236, 7, 3, '#c98a52') +
      rc(24, 100, 220, 6, 2, '#b07a4a') + rc(24, 156, 220, 6, 2, '#b07a4a') + rc(24, 212, 220, 6, 2, '#b07a4a') +
      rc(24, 100, 220, 2, 0, '#ffffff', 'opacity=".2"') + rc(24, 156, 220, 2, 0, '#ffffff', 'opacity=".2"') + rc(24, 212, 220, 2, 0, '#ffffff', 'opacity=".2"') +
      rc(222, 46, 22, 176, 2, '#8a5d3b', 'opacity=".6"')
    );

    var cols = ['#c96a5a', '#e8a94a', '#6fae8f', '#5f8fc9', '#9b7ac9', '#d97a9a', '#7a9a5a', '#c98a4a'];
    var row1 = makeBookSpecs(6, 11, 28, 33, cols, {});
    var row2 = makeBookSpecs(7, 23, 26, 32, cols, {});
    var row3 = makeBookSpecs(6, 37, 28, 32, cols, {});
    B.item('books1', 32, 100, 7, function (st) { return drawBookRow(32, 100, row1, st); });
    B.item('books2', 32, 156, 7, function (st) { return drawBookRow(32, 156, row2, st); });
    B.item('books3', 32, 212, 7, function (st) { return drawBookRow(32, 212, row3, st); });

    B.item('globe', 50, 25, 8, function (st) { return drawGlobe(50, 25, st, {}); }, { sc: 0.92 });
    B.item('shelfPlant', 226, 24, 8, function (st) { return drawShelfPlant(226, 24, st, { pot: '#e5986a' }); }, { sc: 0.72 });
    B.item('ladder', 216, 218, 9, function (st) { return drawLadder(216, 218, st, { rungs: 5 }); }, { sc: 0.82 });
    B.item('frame', 263, 86, 8, function (st) { return drawFrameSmall(263, 86, st, {}); }, { sc: 0.86 });

    // 바닥: 러그 · 팔걸이 의자 · 고양이 · 협탁 · 스탠드
    B.item('rug', 186, 276, 9, function (st) { return drawRug(186, 276, st, { light: '#ffe9d6', dark: '#c95d52' }); }, { sc: 0.92 });
    B.item('armchair', 112, 262, 11, function (st) { return drawArmchair(112, 262, st, {}); });
    B.item('cat', 246, 276, 11, function (st) { return drawCatSleep(246, 276, st, {}); }, { sc: 0.8 });
    B.item('table', 300, 284, 10, function (st) { return drawSideTableSmall(300, 284, st, {}); }, { sc: 0.84 });
    B.item('cup', 290, 228, 12, function (st) { return drawMug(290, 228, st, { c1: '#fffaf2', c2: '#ef8a7a' }); }, { sc: 0.64 });
    B.item('bookStack', 318, 228, 12, function (st) { return place(318, 228, st, drawBook(0, 0, st, { c1: '#7a9fe0' }), 0.55) + place(319, 220, {}, drawBook(0, 0, {}, { c1: '#e0899a' }), 0.52); });
    B.item('floorLamp', 372, 262, 12, function (st) { return drawFloorLamp(372, 262, st, {}); });

    /* --- 차이 5개: 색 · 개수 · 모양 · 방향 --- */
    B.diff({ id: 'cushionColor', tier: 2, kind: 'recolor', item: 'armchair', state: { cushion: '#5bb8b0' }, x: 112, y: 234, r: 26,
      desc: '팔걸이 의자 방석 색 (산호빛 빨강 → 청록)', from: '#ef8a6a', to: '#5bb8b0' });
    B.diff({ id: 'lampShadeColor', tier: 2, kind: 'recolor', item: 'floorLamp', state: { c1: '#f39ab0' }, x: 372, y: 162, r: 25,
      desc: '스탠드 갓 색 (노랑 → 분홍)', from: '#f5d27a', to: '#f39ab0' });
    B.diff({ id: 'bookMissing', tier: 2, kind: 'count', item: 'books2', state: { missIdx: 3 }, x: bookPos(row2, 32, 3), y: 142, r: 13,
      desc: '둘째 칸 책 개수 (7권 → 6권)' });
    B.diff({ id: 'frameShape', tier: 2, kind: 'shape', item: 'frame', state: { shape: 1 }, x: 263, y: 86, r: 18,
      desc: '벽에 건 액자 그림 (해 → 달)' });
    B.diff({ id: 'catFlip', tier: 2, kind: 'flip', item: 'cat', state: { flip: true }, x: 246, y: 276, r: 22,
      desc: '자고 있는 고양이의 방향 (왼쪽 → 오른쪽)' });
    return B.scene('도서관', '햇살 드는 작은 도서관');
  }

  /* ---------- 헬: 고서점 미로 (빽빽한 판) ---------- */
  function buildLibraryHell() {
    var win = { x: 286, y: 46, w: 68, h: 98 };
    var B = new Builder();
    B.defs(libraryDefs(win, true));
    B.bg(
      rc(0, 0, 400, 300, 0, 'url(#' + gid('wall') + ')') +
      // 벽지 무늬 (작은 다이아 도트)
      (function () {
        var o = '';
        for (var i = 0; i < 60; i++) {
          var x = 14 + (i % 10) * 42 + ((Math.floor(i / 10) % 2) * 21), y = 14 + Math.floor(i / 10) * 52;
          if (x < 262) continue;
          if (x > 274 && x < 366 && y > 38) continue;
          o += '<g transform="translate(' + x + ' ' + y + ') rotate(45)">' + rc(-2.5, -2.5, 5, 5, 1, '#5a8074', 'opacity=".45"') + '</g>';
        }
        return o;
      })() +
      // 마루
      rc(0, 262, 400, 38, 0, 'url(#' + gid('floor') + ')') +
      rc(0, 258, 400, 6, 0, '#3a2414') +
      rc(0, 264, 400, 2.2, 0, '#ffffff', 'opacity=".12"') +
      (function () {
        var o = '';
        [274, 288].forEach(function (y) { o += rc(0, y, 400, 1.4, 0, '#3a2414', 'opacity=".5"'); });
        for (var i = 0; i < 9; i++) { var x = 20 + i * 46; o += rc(x, 264, 1.4, 10, 0, '#3a2414', 'opacity=".4"') + rc(x + 20, 274, 1.4, 14, 0, '#3a2414', 'opacity=".4"'); }
        return o;
      })() +
      windowUnit(win, '#8a6a4a', '#3f4a7a', '#2a335c', true)
    );
    // 커튼 (버건디)
    B.item('curtainL', 290, 44, 6, function (st) { return drawCurtain(290, 44, st, { c1: '#8f3a4a', dark: '#6a2a3a' }); }, { sc: 0.72 });
    B.item('curtainR', 354, 44, 6, function (st) { return drawCurtain(354, 44, Object.assign({ flip: true }, st), { c1: '#8f3a4a', dark: '#6a2a3a' }); }, { sc: 0.72 });
    B.item('winMoon', 304, 74, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawMoon(304, 74, st, { r: 9, P: { moon: '#fff0b8', moonCrater: '#e8d18a' } }) + '</g>'; });
    B.item('winCloud', 334, 92, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawCloud(334, 92, st, '#c9c2e8', '#8f88b8') + '</g>'; }, { sc: 0.36 });

    // 큰 책장 (4단)
    B.bgAdd(
      rc(10, 38, 250, 224, 6, '#7a5232') +
      rc(18, 46, 234, 208, 3, '#4a3020') +
      rc(10, 38, 250, 7, 3, '#a8703c') +
      rc(18, 90, 234, 6, 2, '#8f6038') + rc(18, 144, 234, 6, 2, '#8f6038') + rc(18, 198, 234, 6, 2, '#8f6038') + rc(18, 252, 234, 5, 2, '#8f6038') +
      rc(18, 90, 234, 2, 0, '#ffffff', 'opacity=".16"') + rc(18, 144, 234, 2, 0, '#ffffff', 'opacity=".16"') + rc(18, 198, 234, 2, 0, '#ffffff', 'opacity=".16"') + rc(18, 252, 234, 2, 0, '#ffffff', 'opacity=".16"')
    );

    var cols = ['#8f4a3a', '#a87a3a', '#3f6f5a', '#3a5f8a', '#6a4a7a', '#8a4a5a', '#6a7a3a', '#7a5a3a', '#4a6a6a', '#9a6a4a'];
    var r1 = makeBookSpecs(10, 101, 28, 34, cols, { band: '#e8c45a' });
    var r2 = makeBookSpecs(10, 202, 27, 33, cols, { band: '#e8c45a' });
    var r3 = makeBookSpecs(10, 303, 28, 34, cols, { band: '#e8c45a', bm: { at: 2, col: '#e8525f' } });
    var r4 = makeBookSpecs(10, 404, 27, 33, cols, { band: '#e8c45a' });
    B.item('row1', 26, 90, 7, function (st) { return drawBookRow(26, 90, r1, st); });
    B.item('row2', 26, 144, 7, function (st) { return drawBookRow(26, 144, r2, st); });
    B.item('row3', 26, 198, 7, function (st) { return drawBookRow(26, 198, r3, st); });
    B.item('row4', 26, 252, 7, function (st) { return drawBookRow(26, 252, r4, st); });

    B.item('globe', 44, 26, 8, function (st) { return drawGlobe(44, 26, st, {}); }, { sc: 0.9 });
    B.item('ladder', 206, 256, 9, function (st) { return drawLadder(206, 256, st, { rungs: 6 }); }, { sc: 1.0 });

    // 천장등 3개 (황동)
    B.item('lamp1', 76, 30, 9, function (st) { return drawLamp(76, 30, st, { c1: '#d9a84a', dark: '#b8872e', top: 30 }); }, { sc: 0.8 });
    B.item('lamp2', 160, 36, 9, function (st) { return drawLamp(160, 36, st, { c1: '#d9a84a', dark: '#b8872e', top: 36 }); }, { sc: 0.75 });
    B.item('lamp3', 244, 30, 9, function (st) { return drawLamp(244, 30, st, { c1: '#d9a84a', dark: '#b8872e', top: 30 }); }, { sc: 0.8 });

    // 시계
    B.item('clock', 318, 182, 9, function (st) { return drawClock(318, 182, st, {}); }, { sc: 0.95 });

    // 바닥: 무늬 러그 · 고양이 · 책 더미 · 큰 화분
    B.item('rug', 172, 284, 9, function (st) { return drawRugPattern(172, 284, st, {}); });
    B.item('cat', 238, 284, 11, function (st) { return drawCatSleep(238, 284, st, {}); }, { sc: 0.66 });
    B.item('stackA', 30, 280, 10, function (st) {
      return place(38, 280, st, drawBook(0, 0, st, { c1: '#5f8f8a' }), 0.78) +
        place(41, 272, {}, drawBook(0, 0, {}, { c1: '#b87a4a' }), 0.72) +
        place(37, 264, {}, drawBook(0, 0, {}, { c1: '#8a5a7a' }), 0.66);
    });
    B.item('plant', 372, 262, 10, function (st) { return drawPlantTall(372, 262, st, {}); }, { sc: 0.92 });

    // 협탁 + 촛불 · 찻잔 · 책
    B.item('table', 314, 284, 10, function (st) { return drawSideTableSmall(314, 284, st, { wood: '#a8703c', dark: '#7a4a2a' }); }, { sc: 0.86 });
    B.item('candles', 296, 228, 12, function (st) { return drawCandles(296, 228, st, {}); });
    B.item('cup', 324, 232, 12, function (st) { return drawMug(324, 232, st, { c1: '#fffaf2', c2: '#8f3a4a' }); }, { sc: 0.6 });
    B.item('bookStack', 344, 230, 12, function (st) { return place(344, 230, st, drawBook(0, 0, st, { c1: '#a8703c' }), 0.52) + place(345, 223, {}, drawBook(0, 0, {}, { c1: '#6a8a5a' }), 0.48); });

    /* --- 차이 10개: 미세 디테일만 --- */
    B.diff({ id: 'bookTilt', tier: 4, kind: 'angle', item: 'row2', state: { tiltIdx: 4, tilt: 10 }, x: bookPos(r2, 26, 4), y: 122, r: 13,
      desc: '둘째 칸 다섯째 책이 10° 기울어짐', from: '0°', to: '10°' });
    B.diff({ id: 'bookBandColor', tier: 4, kind: 'recolor', item: 'row1', state: { bandIdx: 6, bandAlt: '#c98a3a' }, x: bookPos(r1, 26, 6), y: 62, r: 12,
      desc: '첫째 칸 일곱째 책 띠의 색 (금색 → 구릿빛)', from: '#e8c45a', to: '#c98a3a' });
    B.diff({ id: 'bookmarkMissing', tier: 4, kind: 'hide', item: 'row3', state: { bmOff: 2 }, x: bookPos(r3, 26, 2), y: 172, r: 12,
      desc: '셋째 칸 셋째 책의 빨간 책갈피 끈 없음' });
    B.diff({ id: 'clockHand', tier: 4, kind: 'angle', item: 'clock', state: { min: 14 }, x: 318, y: 182, r: 18,
      desc: '벽시계 분침의 각도 (10시 10분 → 10시 14분)', from: '10분', to: '14분' });
    B.diff({ id: 'candleFlame', tier: 4, kind: 'scale', item: 'candles', state: { flameScale: 0.62 }, x: 296, y: 200, r: 13,
      desc: '가운데 촛불의 크기 (38% 작아짐)', from: 'scale 1.0', to: 'scale 0.62' });
    B.diff({ id: 'catTail', tier: 4, kind: 'recolor', item: 'cat', state: { tail: '#f7c27a' }, x: 258, y: 288, r: 12,
      desc: '잠든 고양이 꼬리 색 (진한 주황 → 연한 살구빛)', from: '#df8a38', to: '#f7c27a' });
    B.diff({ id: 'plantLeaf', tier: 4, kind: 'hide', item: 'plant', state: { leafOff: 1 }, x: 383, y: 218, r: 13,
      desc: '큰 화분의 오른쪽 잎 하나 없음' });
    B.diff({ id: 'rugDiamond', tier: 4, kind: 'recolor', item: 'rug', state: { altIdx: 3, alt: '#f09a4a' }, x: 172, y: 284, r: 13,
      desc: '러그 가운데 마름모의 색 (금색 → 주황)', from: '#f2c46a', to: '#f09a4a' });
    B.diff({ id: 'ladderRung', tier: 4, kind: 'hide', item: 'ladder', state: { rungOff: 3 }, x: 238, y: 156, r: 13,
      desc: '사다리 발판 하나 없음 (6개 → 5개)' });
    B.diff({ id: 'windowCloud', tier: 4, kind: 'scale', item: 'winCloud', state: { sc: 0.3 }, x: 334, y: 92, r: 18,
      desc: '창밖 구름의 크기 (17% 작아짐)', from: 'sc 0.36', to: 'sc 0.30' });
    return B.scene('고서점 미로', '4단 책장이 가득 찬 고서점');
  }

  /* =====================================================================
     6. 화실 — 노멀(중간 밀도) / 헬(물감 범벅 화실, 빽빽한 판)
     ===================================================================== */
  function studioDefs(win) {
    return '' +
      '<linearGradient id="%P%wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fdf6ec"/><stop offset="1" stop-color="#f3e4d2"/></linearGradient>' +
      '<linearGradient id="%P%floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e0bb92"/><stop offset="1" stop-color="#c1946a"/></linearGradient>' +
      '<linearGradient id="%P%winSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd3ff"/><stop offset="1" stop-color="#e8f8ff"/></linearGradient>' +
      '<linearGradient id="%P%csky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fd9ff"/><stop offset="1" stop-color="#eaf8ff"/></linearGradient>' +
      '<radialGradient id="%P%glow"><stop offset="0" stop-color="#fff0b0" stop-opacity=".85"/><stop offset="1" stop-color="#fff0b0" stop-opacity="0"/></radialGradient>' +
      '<radialGradient id="%P%sunShade" cx=".36" cy=".3" r=".85"><stop offset="0" stop-color="#ffe38a"/><stop offset=".55" stop-color="#ffd166"/><stop offset="1" stop-color="#ffb347"/></radialGradient>' +
      '<radialGradient id="%P%candleGlow"><stop offset="0" stop-color="#ffd27a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd27a" stop-opacity="0"/></radialGradient>' +
      '<clipPath id="%P%winClip"><rect x="' + win.x + '" y="' + win.y + '" width="' + win.w + '" height="' + win.h + '" rx="8"/></clipPath>';
  }

  function studioBg(win, messy) {
    var s = '' +
      rc(0, 0, 400, 300, 0, 'url(#' + gid('wall') + ')') +
      rc(0, 0, 400, 240, 0, 'url(#' + gid('wall') + ')') +
      // 벽지: 아주 옅은 물방울 무늬
      (function () {
        var o = '';
        for (var i = 0; i < 70; i++) {
          var x = 10 + (i % 10) * 42 + ((Math.floor(i / 10) % 2) * 21), y = 12 + Math.floor(i / 10) * 40;
          o += c(x, y, 2.4, '#ead9c4', 'opacity=".55"');
        }
        return o;
      })() +
      // 마루
      rc(0, 240, 400, 60, 0, 'url(#' + gid('floor') + ')') +
      rc(0, 234, 400, 7, 0, '#b98756') +
      rc(0, 242, 400, 2.4, 0, '#ffffff', 'opacity=".22"') +
      (function () {
        var o = '';
        [258, 276, 292].forEach(function (y) { o += rc(0, y, 400, 1.6, 0, '#9f7044', 'opacity=".45"'); });
        for (var i = 0; i < 9; i++) { var x = 16 + i * 47; o += rc(x, 241, 1.5, 17, 0, '#9f7044', 'opacity=".35"') + rc(x + 22, 258, 1.5, 18, 0, '#9f7044', 'opacity=".35"') + rc(x - 6, 276, 1.5, 16, 0, '#9f7044', 'opacity=".35"') + rc(x + 18, 292, 1.5, 8, 0, '#9f7044', 'opacity=".35"'); }
        return o;
      })() +
      windowUnit(win, '#fffaf2', messy ? '#cfe3a8' : '#bfe6b0', messy ? '#b0d38a' : '#93d488', false);
    if (messy) {
      // 바닥 여기저기 옅은 물감 자국
      var stains = [[90, 262, '#e86a8a'], [332, 262, '#6f9fe8'], [150, 280, '#f2b94b'], [368, 284, '#7fc97a'], [250, 266, '#c58fe8']];
      stains.forEach(function (q) { s += e(q[0], q[1], 16, 5, q[2], 'opacity=".16"'); });
    }
    return s;
  }

  function drawEasel(x, y, st, o) {
    o = o || {};
    var wood = '#c98a52', dark = '#a8703c';
    var inner =
      e(0, 2, 58, 9, '#5a3a1e', 'opacity=".2"') +
      l('M 0 -150 L 14 -4', dark, 6.5) +
      l('M 0 -158 L -48 0', wood, 7.5) + l('M 0 -158 L 48 0', wood, 7.5) +
      l('M -1.5 -156 L -46 0', '#ffffff', 1.8, 'opacity=".2"') + l('M 2 -156 L 47 0', '#ffffff', 1.8, 'opacity=".2"') +
      rc(-15, -166, 30, 11, 4, dark) + rc(-13, -164, 26, 3.5, 1.7, '#ffffff', 'opacity=".22"') +
      l('M -34 -50 L 34 -50', dark, 5) +
      c(0, -166, 3.4, '#8f6038');
    return place(x, y, st, inner);
  }

  function drawCanvas(x, y, st, o) {
    o = o || {};
    var hill = st.hill || '#8fd07a', hill2 = o.hill2 || '#6fc06a';
    var bf = st.birdFlip ? -1 : 1;
    var sun = st.sunHidden ? '' :
      c(24, -20, 15, '#fff0b0', 'opacity=".35"') + c(24, -20, 8.5, '#ffd166') + c(22, -22, 2.5, '#ffffff', 'opacity=".5"');
    var inner =
      // 캔버스 판 + 그림
      rc(-52, -40, 104, 78, 3, '#fffaf0') +
      rc(-48, -36, 96, 70, 2, 'url(#' + gid('csky') + ')') +
      // 구름
      c(-24, -22, 7, '#ffffff') + c(-16, -24, 8.5, '#ffffff') + c(-9, -21, 6, '#ffffff') + rc(-31, -21, 29, 8, 4, '#ffffff') +
      sun +
      // 새 (작게)
      '<g transform="translate(' + (6 * bf) + ' -19) scale(' + bf + ' 1)">' + l('M -10 0 q 4 -5 8 0 q 4 -5 8 0', '#5a6a86', 1.8) + '</g>' +
      '<g transform="translate(' + (3 * bf) + ' -27) scale(' + bf + ' 1)">' + l('M -6 0 q 3 -4 6 0 q 3 -4 6 0', '#5a6a86', 1.5) + '</g>' +
      // 언덕
      p('M -48 10 Q -24 -2 0 10 Q 24 20 48 4 L 48 34 L -48 34 Z', hill) +
      p('M -48 22 Q -14 10 16 22 Q 34 28 48 20 L 48 34 L -48 34 Z', hill2) +
      // 작은 나무
      l('M -30 28 L -30 14', '#9a6a44', 3.2) + c(-30, 8, 9, '#4fa65a') + c(-33, 5, 4, '#7fd47f', 'opacity=".8"') +
      // 캔버스 테
      rc(-52, -40, 104, 78, 3, 'none', 'stroke="#e0d2bb" stroke-width="2.4"') +
      rc(-44, -30, 30, 7, 3.5, '#ffffff', 'opacity=".18"') +
      // 이젤 받침대
      rc(-60, 37, 120, 9, 4, '#b98252') + rc(-60, 37, 120, 3, 1.5, '#ffffff', 'opacity=".22"') +
      e(0, 37, 60, 3, '#8f6038', 'opacity=".4"');
    return place(x, y, st, inner);
  }

  function drawPalette(x, y, st, o) {
    o = o || {};
    var blobs = [
      [-25, -8, 5.2, '#ef6a6a'], [-12, -14, 4.6, '#f2b94b'], [2, -15, 5, '#4fb8b0'], [16, -12, 4.8, '#6f9fe8'],
      [27, -4, 4.2, '#c58fe8'], [-28, 6, 4.4, '#7fc97a'], [-8, 6, 6.2, '#ff9f5a'], [8, 7, 4.8, '#ffd0e0'], [22, 9, 3.8, '#f2d488']
    ];
    if (o.many) {
      blobs.push([-17, -2, 3.2, '#e85b8a'], [5, -6, 3.4, '#5fb5e8'], [15, 3, 3, '#8fd07a'], [-2, 12, 3, '#ffe08a']);
    }
    var idx = st.blobIdx === undefined ? -1 : st.blobIdx;
    var inner =
      e(0, 3, 34, 20, '#5a3a1e', 'opacity=".16"') +
      e(0, 0, 38, 24, '#e8b97a') +
      e(-6, -8, 24, 10, '#ffffff', 'opacity=".18"') +
      e(0, 0, 38, 24, 'none', 'stroke="#c9914f" stroke-width="2"') +
      e(24, 8, 7, 5, '#c9914f') + e(24, 8, 5, 3.2, '#d9b488');
    blobs.forEach(function (b, i) {
      var col = i === idx ? st.blobAlt : b[3];
      inner += c(b[0], b[1], b[2], col) + c(b[0] - b[2] * 0.3, b[1] - b[2] * 0.3, b[2] * 0.32, '#ffffff', 'opacity=".45"');
    });
    return place(x, y, st, inner);
  }

  function drawBrushJar(x, y, st, o) {
    o = o || {};
    var jar = st.c1 || '#8fd6d0';
    var brushes = o.brushes || [
      { ex: -13, len: 62, tip: '#ef6a6a' }, { ex: -6, len: 74, tip: '#6f9fe8' }, { ex: 1, len: 68, tip: '#f2b94b' },
      { ex: 8, len: 78, tip: '#7fc97a' }, { ex: 14, len: 60, tip: '#c58fe8' }
    ];
    var rotIdx = st.brushIdx === undefined ? -1 : st.brushIdx;
    var inner = e(0, 3, 19, 4, '#5a3a1e', 'opacity=".18"');
    brushes.forEach(function (b, i) {
      var extra = i === rotIdx ? st.brushRot : 0;
      inner += '<g transform="rotate(' + extra + ' 0 -28)">' +
        l('M ' + r1(b.ex * 0.25) + ' -10 L ' + b.ex + ' ' + (-b.len), '#d9b488', 3.2) +
        rc(b.ex - 3.2, -b.len + 2, 6.4, 4.5, 1.6, '#cfc7bb') +
        e(b.ex, -b.len - 2.5, 3.4, 6.5, b.tip) +
        e(b.ex - 1, -b.len - 4, 1.2, 2.4, '#ffffff', 'opacity=".35"') +
        '</g>';
    });
    inner +=
      rc(-15, -30, 30, 31, 6, jar, 'opacity=".86"') +
      rc(-15, -30, 30, 31, 6, 'none', 'stroke="#ffffff" stroke-width="2" opacity=".55"') +
      rc(-16, -33, 32, 7, 3.5, '#e8edf0') +
      rc(-16, -33, 32, 2.6, 1.3, '#ffffff', 'opacity=".7"') +
      l('M -10 -24 L -10 -4', '#ffffff', 2.4, 'opacity=".45"') +
      rc(-7, -20, 14, 10, 2.5, '#fffaf0', 'opacity=".75"');
    return place(x, y, st, inner);
  }

  function drawStool(x, y, st, o) {
    o = o || {};
    var wood = o.wood || '#c98a52', dark = o.dark || '#a8703c';
    var inner =
      e(0, 2, 36, 7, '#5a3a1e', 'opacity=".2"') +
      rc(-28, -36, 9, 36, 3, dark) + rc(19, -36, 9, 36, 3, dark) +
      rc(-22, -14, 44, 6, 3, dark) +
      rc(-36, -46, 72, 13, 6, wood) +
      rc(-34, -45, 68, 4, 2, '#ffffff', 'opacity=".25"') +
      rc(-36, -36, 72, 4, 2, '#000000', 'opacity=".15"');
    return place(x, y, st, inner);
  }

  function drawFrameHills(x, y, st, o) {
    o = o || {};
    var w = o.w || 54, h = o.h || 44, wood = o.wood || '#b98252';
    var hill = o.hill || '#8fd07a', hill2 = o.hill2 || '#6fc06a';
    var iw = w - 14, ih = h - 14;
    var inner =
      rc(-w / 2 + 2, -h / 2 + 3, w, h, 5, '#000000', 'opacity=".14"') +
      rc(-w / 2, -h / 2, w, h, 4, wood) +
      rc(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, 2, '#fff6e6') +
      rc(-iw / 2, -ih / 2, iw, ih, 1.5, o.sky || '#bfe6f7') +
      c(iw * 0.26, -ih * 0.22, ih * 0.15, '#ffd166') +
      p('M ' + (-iw / 2) + ' ' + (ih * 0.06) + ' Q ' + (-iw * 0.16) + ' ' + (-ih * 0.16) + ' 0 ' + (ih * 0.06) + ' Q ' + (iw * 0.2) + ' ' + (ih * 0.2) + ' ' + (iw / 2) + ' ' + (ih * 0.02) + ' L ' + (iw / 2) + ' ' + (ih / 2) + ' L ' + (-iw / 2) + ' ' + (ih / 2) + ' Z', hill) +
      p('M ' + (-iw / 2) + ' ' + (ih * 0.24) + ' Q ' + (-iw * 0.1) + ' ' + (ih * 0.1) + ' ' + (iw * 0.2) + ' ' + (ih * 0.28) + ' L ' + (iw / 2) + ' ' + (ih * 0.22) + ' L ' + (iw / 2) + ' ' + (ih / 2) + ' L ' + (-iw / 2) + ' ' + (ih / 2) + ' Z', hill2);
    return place(x, y, st, inner);
  }

  function drawFrameFlower(x, y, st, o) {
    o = o || {};
    var w = o.w || 36, h = o.h || 44, wood = o.wood || '#d98a8a';
    var iw = w - 14, ih = h - 14;
    var art;
    if (st.shape === 1) {
      // 꽃 → 사과(동그란 열매) 모양 변화
      art = p('M ' + (-iw / 2) + ' ' + (ih * 0.42) + ' Q 0 ' + (ih * 0.34) + ' ' + (iw / 2) + ' ' + (ih * 0.42) + ' L ' + (iw / 2) + ' ' + (ih / 2) + ' L ' + (-iw / 2) + ' ' + (ih / 2) + ' Z', '#d9c2a0') +
        c(0, ih * 0.08, ih * 0.24, '#ef5f5f') + c(-ih * 0.08, ih * 0.0, ih * 0.07, '#ffffff', 'opacity=".4"') +
        l('M 0 ' + (ih * -0.14) + ' L 0 ' + (ih * -0.04), '#7a5230', 2) + p('M 0 ' + (ih * -0.14) + ' Q ' + (ih * 0.2) + ' ' + (ih * -0.24) + ' ' + (ih * 0.16) + ' ' + (ih * -0.06) + ' Z', '#5fbf63');
    } else {
      art = l('M 0 ' + (ih * 0.44) + ' L 0 ' + (ih * 0.02), '#4fa65a', 2.6) +
        p('M 0 ' + (ih * 0.22) + ' Q ' + (-ih * 0.28) + ' ' + (ih * 0.14) + ' ' + (-ih * 0.26) + ' ' + (ih * 0.32) + ' Q ' + (-ih * 0.1) + ' ' + (ih * 0.32) + ' 0 ' + (ih * 0.22) + ' Z', '#63b96a') +
        p('M 0 ' + (ih * 0.22) + ' Q ' + (ih * 0.28) + ' ' + (ih * 0.12) + ' ' + (ih * 0.26) + ' ' + (ih * 0.32) + ' Q ' + (ih * 0.1) + ' ' + (ih * 0.32) + ' 0 ' + (ih * 0.22) + ' Z', '#63b96a') +
        c(0, ih * -0.04, ih * 0.12, '#ff8fb0') + c(-ih * 0.14, ih * 0.02, ih * 0.1, '#ff8fb0') + c(ih * 0.14, ih * 0.02, ih * 0.1, '#ff8fb0') +
        c(0, ih * 0.04, ih * 0.08, '#ff8fb0') + c(ih * 0.02, -ih * 0.07, ih * 0.07, '#ff8fb0') +
        c(0, 0, ih * 0.08, '#ffd166');
    }
    var inner =
      rc(-w / 2 + 2, -h / 2 + 3, w, h, 5, '#000000', 'opacity=".14"') +
      rc(-w / 2, -h / 2, w, h, 4, wood) +
      rc(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, 2, '#fff6e6') +
      rc(-iw / 2, -ih / 2, iw, ih, 1.5, '#fff3e0') + art;
    return place(x, y, st, inner);
  }

  function drawFrameNight(x, y, st, o) {
    o = o || {};
    var w = o.w || 40, h = o.h || 36, wood = o.wood || '#8a6a9a';
    var iw = w - 14, ih = h - 14;
    var inner =
      rc(-w / 2 + 2, -h / 2 + 3, w, h, 5, '#000000', 'opacity=".14"') +
      rc(-w / 2, -h / 2, w, h, 4, wood) +
      rc(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, 2, '#fff6e6') +
      rc(-iw / 2, -ih / 2, iw, ih, 1.5, '#2a3766') +
      p('M ' + (iw * 0.2) + ' ' + (-ih * 0.2) + ' A ' + (ih * 0.18) + ' ' + (ih * 0.18) + ' 0 1 0 ' + (iw * 0.16) + ' ' + (ih * 0.16) + ' A ' + (ih * 0.14) + ' ' + (ih * 0.14) + ' 0 1 1 ' + (iw * 0.2) + ' ' + (-ih * 0.2) + ' Z', '#ffe58a') +
      c(-iw * 0.24, -ih * 0.2, 1.6, '#ffffff') + c(iw * 0.02, -ih * 0.32, 1.3, '#ffffff') + c(-iw * 0.1, ih * 0.04, 1.2, '#ffffff') +
      p('M ' + (-iw / 2) + ' ' + (ih * 0.3) + ' L ' + (-iw * 0.1) + ' ' + (ih * 0.1) + ' L ' + (iw * 0.14) + ' ' + (ih * 0.3) + ' L ' + (iw / 2) + ' ' + (ih * 0.14) + ' L ' + (iw / 2) + ' ' + (ih / 2) + ' L ' + (-iw / 2) + ' ' + (ih / 2) + ' Z', '#3f6a6a');
    return place(x, y, st, inner);
  }

  function drawFrameAbstract(x, y, st, o) {
    o = o || {};
    var w = o.w || 34, h = o.h || 38, wood = o.wood || '#c99a6a';
    var iw = w - 14, ih = h - 14;
    var inner =
      rc(-w / 2 + 2, -h / 2 + 3, w, h, 5, '#000000', 'opacity=".14"') +
      rc(-w / 2, -h / 2, w, h, 4, wood) +
      rc(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, 2, '#fff6e6') +
      rc(-iw / 2, -ih / 2, iw, ih, 1.5, '#fff3e0') +
      c(-iw * 0.14, -ih * 0.14, ih * 0.2, '#ef8a6a') +
      p('M ' + (iw * 0.06) + ' ' + (ih * 0.32) + ' L ' + (iw * 0.28) + ' ' + (-ih * 0.1) + ' L ' + (iw * 0.44) + ' ' + (ih * 0.32) + ' Z', '#6f9fe8') +
      rc(-iw * 0.42, ih * 0.12, iw * 0.36, ih * 0.28, 2, '#f2b94b');
    return place(x, y, st, inner);
  }

  function drawTube(x, y, st, o) {
    o = o || {};
    var body = o.body || '#ef6a6a', cap = st.cap || o.cap || '#fff4e0', rot = o.rot || 0;
    var inner =
      '<g transform="rotate(' + rot + ')">' +
      rc(-17, -5.5, 31, 11, 4, body) +
      rc(-15, -3.6, 13, 7.2, 2, '#fffaf0', 'opacity=".88"') +
      rc(13, -4.6, 7, 9.2, 2.6, cap) +
      l('M -12 0 L 2 0', '#b9a58a', 1.2, 'opacity=".5"') +
      l('M -16 -3 L 11 -3', '#ffffff', 1.4, 'opacity=".3"') +
      '</g>';
    return place(x, y, st, inner);
  }

  function drawSplat(x, y, st, o) {
    o = o || {};
    var col = o.col || '#e86a8a';
    var inner =
      e(0, 2, 11, 4, '#5a3a1e', 'opacity=".12"') +
      c(0, 0, 9, col) + c(-11, 3, 4, col) + c(10, -4, 3.6, col) + c(6, 8, 3, col) + c(-5, -10, 2.6, col) +
      c(-3, -6, 3.4, '#ffffff', 'opacity=".3"');
    return place(x, y, st, inner, o.s || 1);
  }

  function drawRolls(x, y, st, o) {
    o = o || {};
    var tw = st.twine || '#c98a4a';
    var rolls = [{ rx: -11, w: 14, h: 46, tw: false }, { rx: 2, w: 16, h: 58, tw: true }, { rx: 13, w: 12, h: 36, tw: false }];
    var inner = e(0, 3, 26, 6, '#5a3a1e', 'opacity=".2"');
    rolls.forEach(function (q) {
      inner += rc(q.rx - q.w / 2, -q.h, q.w, q.h, 3, '#fbf1df') +
        rc(q.rx - q.w / 2, -q.h, q.w, q.h, 3, 'none', 'stroke="#d9c9b0" stroke-width="1.4"') +
        e(q.rx, -q.h, q.w / 2, 3.2, '#fffaf0') +
        e(q.rx, -q.h, q.w / 2 - 2.6, 2, 'none', 'stroke="#d9c9b0" stroke-width="1.2"') +
        c(q.rx, -q.h, 1.4, '#c9b8a0') +
        l('M ' + (q.rx - q.w / 2 + 2.4) + ' ' + (-q.h + 6) + ' L ' + (q.rx - q.w / 2 + 2.4) + ' -4', '#ffffff', 1.8, 'opacity=".55"');
      if (q.tw) inner += rc(q.rx - q.w / 2 - 0.8, -q.h * 0.58, q.w + 1.6, 5.5, 1.8, tw) + rc(q.rx - q.w / 2 + 0.5, -q.h * 0.58 + 1.2, q.w - 1, 1.6, 0.8, '#ffffff', 'opacity=".3"');
    });
    return place(x, y, st, inner);
  }

  /* ---------- 노멀: 화실 ---------- */
  function buildStudioNormal() {
    var win = { x: 24, y: 40, w: 94, h: 108 };
    var B = new Builder();
    B.defs(studioDefs(win));
    B.bg(studioBg(win, false));

    // 창 커튼 · 창밖
    B.item('curtainL', 30, 38, 6, function (st) { return drawCurtain(30, 38, st, {}); }, { sc: 0.72 });
    B.item('curtainR', 112, 38, 6, function (st) { return drawCurtain(112, 38, Object.assign({ flip: true }, st), {}); }, { sc: 0.72 });
    B.item('winCloud', 68, 74, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawCloud(68, 78, st, '#ffffff', '#d9ecfb') + '</g>'; }, { sc: 0.52 });
    B.item('winSun', 98, 62, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawSun(98, 62, st, { r: 9, P: { sun: '#ffd166', sun2: '#ffb347' } }) + '</g>'; });

    // 오른쪽 벽 선반 + 단지
    B.bgAdd(rc(260, 46, 132, 8, 4, '#b98252') + p('M 272 54 L 282 54 L 272 66 Z', '#a8744a') + p('M 380 54 L 370 54 L 380 66 Z', '#a8744a') + rc(260, 46, 132, 2.6, 1.3, '#ffffff', 'opacity=".22"'));
    B.item('shelfJar1', 278, 32, 7, function (st) { return drawJar(278, 32, st, { fill: '#ef6a6a', lid: '#e8b84f' }); }, { sc: 0.86 });
    B.item('shelfJar2', 302, 32, 7, function (st) { return drawJar(302, 32, st, { fill: '#f2b94b', lid: '#e8b84f' }); }, { sc: 0.86 });
    B.item('shelfJar3', 326, 32, 7, function (st) { return drawJar(326, 32, st, { fill: '#6f9fe8', lid: '#e8b84f' }); }, { sc: 0.86 });
    B.item('shelfPlant', 362, 32, 7, function (st) { return drawShelfPlant(362, 32, st, { pot: '#e5986a' }); }, { sc: 0.84 });
    B.item('shelfCup', 388, 34, 7, function (st) { return drawCupStack(388, 36, st, {}); }, { sc: 0.55 });

    // 벽 액자
    B.item('frame1', 312, 104, 8, function (st) { return drawFrameHills(312, 104, st, { w: 56, h: 44, wood: '#b98252' }); });
    B.item('frame2', 370, 112, 8, function (st) { return drawFrameFlower(370, 112, st, { w: 36, h: 44, wood: '#d98a8a' }); });

    // 이젤 + 캔버스
    B.item('easel', 186, 272, 10, function (st) { return drawEasel(186, 272, st, {}); });
    B.item('canvas', 186, 168, 11, function (st) { return drawCanvas(186, 168, st, {}); });

    // 걸상 + 팔레트
    B.item('stool', 292, 272, 9, function (st) { return drawStool(292, 272, st, {}); }, { sc: 0.88 });
    B.item('palette', 292, 237, 12, function (st) { return drawPalette(292, 237, st, {}); }, { sc: 0.8 });

    // 화분 · 고양이 · 붓통 · 물감 튜브
    B.item('plant', 380, 266, 9, function (st) { return drawFloorPlant(380, 266, st, { pot: '#d98b62' }); }, { sc: 0.82 });
    B.item('cat', 114, 274, 9, function (st) { return place(114, 274, st, catItem(st, { cat: '#f7ede0', catDark: '#dccbb8', catCream: '#ffffff', leaf: '#63b96a' }), 0.76); });
    B.item('brushJar', 54, 276, 9, function (st) { return drawBrushJar(54, 276, st, {}); }, { sc: 0.92 });
    B.item('tube1', 244, 282, 9, function (st) { return drawTube(244, 282, st, { body: '#ef6a6a', cap: '#fff4e0', rot: -10 }); }, { sc: 0.86 });
    B.item('tube2', 260, 289, 9, function (st) { return drawTube(260, 289, st, { body: '#6f9fe8', cap: '#fff4e0', rot: 8 }); }, { sc: 0.86 });
    B.item('tube3', 230, 293, 9, function (st) { return drawTube(230, 293, st, { body: '#7fc97a', cap: '#fff4e0', rot: 16 }); }, { sc: 0.8 });

    /* --- 차이 5개: 색 · 개수 · 모양 변화 --- */
    B.diff({ id: 'canvasSun', tier: 2, kind: 'hide', item: 'canvas', state: { sunHidden: true }, x: 210, y: 148, r: 16,
      desc: '캔버스 그림 속 해 있음/없음' });
    B.diff({ id: 'canvasHill', tier: 2, kind: 'recolor', item: 'canvas', state: { hill: '#b58fe0' }, x: 162, y: 182, r: 24,
      desc: '캔버스 그림 뒷산 색 (연두 → 연보라)', from: '#8fd07a', to: '#b58fe0' });
    B.diff({ id: 'paletteBlob', tier: 2, kind: 'recolor', item: 'palette', state: { blobIdx: 6, blobAlt: '#4fb8b0' }, x: 286, y: 242, r: 14,
      desc: '팔레트의 큰 물감 덩어리 색 (주황 → 청록)', from: '#ff9f5a', to: '#4fb8b0' });
    B.diff({ id: 'frame2Shape', tier: 2, kind: 'shape', item: 'frame2', state: { shape: 1 }, x: 370, y: 112, r: 19,
      desc: '작은 액자 그림 (꽃 → 빨간 열매)' });
    B.diff({ id: 'brushJarColor', tier: 2, kind: 'recolor', item: 'brushJar', state: { c1: '#f39ab8' }, x: 54, y: 262, r: 18,
      desc: '붓통 유리 색 (청록 → 분홍)', from: '#8fd6d0', to: '#f39ab8' });
    return B.scene('화실', '햇살 드는 작업실');
  }

  /* ---------- 헬: 물감 범벅 화실 (빽빽한 판) ---------- */
  function buildStudioHell() {
    var win = { x: 20, y: 38, w: 92, h: 106 };
    var B = new Builder();
    B.defs(studioDefs(win));
    B.bg(studioBg(win, true));

    B.item('curtainL', 26, 36, 6, function (st) { return drawCurtain(26, 36, st, {}); }, { sc: 0.7 });
    B.item('curtainR', 108, 36, 6, function (st) { return drawCurtain(108, 36, Object.assign({ flip: true }, st), {}); }, { sc: 0.7 });
    B.item('winCloud', 58, 70, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawCloud(58, 72, st, '#ffffff', '#d9ecfb') + '</g>'; }, { sc: 0.5 });
    B.item('winSun', 96, 58, 4, function (st) { return '<g clip-path="url(#' + gid('winClip') + ')">' + drawSun(96, 58, st, { r: 8, P: { sun: '#ffd166', sun2: '#ffb347' } }) + '</g>'; });

    // 천장 조명 2개
    B.item('lamp1', 136, 30, 8, function (st) { return drawLamp(136, 30, st, { c1: '#f3b3a0', dark: '#dd9380', top: 30 }); }, { sc: 0.8 });
    B.item('lamp2', 200, 26, 8, function (st) { return drawLamp(200, 26, st, { c1: '#9fc8f0', dark: '#83aadd', top: 26 }); }, { sc: 0.78 });

    // 오른쪽 벽 선반: 단지 5 · 화분 · 붓 컵
    B.bgAdd(rc(252, 46, 142, 8, 4, '#b98252') + p('M 264 54 L 274 54 L 264 66 Z', '#a8744a') + p('M 384 54 L 374 54 L 384 66 Z', '#a8744a') + rc(252, 46, 142, 2.6, 1.3, '#ffffff', 'opacity=".22"'));
    var jarCols = ['#ef6a6a', '#f2b94b', '#6f9fe8', '#7fc97a', '#c58fe8'];
    jarCols.forEach(function (col, i) {
      var jx = 268 + i * 22;
      B.item('sJar' + i, jx, 32, 7, function (st) { return drawJar(jx, 32, st, { fill: col, lid: st.lid || '#e8b84f' }); }, { sc: 0.78 });
    });
    B.item('sPlant', 382, 32, 7, function (st) { return drawShelfPlant(382, 32, st, { pot: '#e5986a' }); }, { sc: 0.78 });

    // 액자 3개
    B.item('frameA', 284, 98, 8, function (st) { return drawFrameHills(284, 98, st, { w: 50, h: 40, wood: '#b98252', hill: st.hill || '#8fd07a' }); });
    B.item('frameB', 338, 88, 8, function (st) { return drawFrameNight(338, 88, st, { w: 36, h: 34, wood: '#8a6a9a' }); });
    B.item('frameC', 377, 112, 8, function (st) { return drawFrameAbstract(377, 112, st, { w: 34, h: 40, wood: '#c99a6a' }); });

    // 이젤 + 캔버스
    B.item('easel', 172, 276, 10, function (st) { return drawEasel(172, 276, st, {}); }, { sc: 1.0 });
    B.item('canvas', 172, 172, 11, function (st) { return drawCanvas(172, 172, st, {}); }, { sc: 0.98 });

    // 걸상 + 팔레트(물감 13개)
    B.item('stool', 300, 274, 9, function (st) { return drawStool(300, 274, st, {}); }, { sc: 0.92 });
    B.item('palette', 300, 238, 12, function (st) { return drawPalette(300, 238, st, { many: true }); }, { sc: 0.94 });

    // 붓통(붓 8자루) · 큰 화분 · 캔버스 롤 · 고양이(물감 자국)
    B.item('brushJar', 246, 278, 9, function (st) {
      return drawBrushJar(246, 278, st, { brushes: [
        { ex: -16, len: 60, tip: '#ef6a6a' }, { ex: -10, len: 72, tip: '#6f9fe8' }, { ex: -4, len: 66, tip: '#f2b94b' },
        { ex: 2, len: 78, tip: '#7fc97a' }, { ex: 8, len: 62, tip: '#c58fe8' }, { ex: 13, len: 70, tip: '#ff9f5a' },
        { ex: 18, len: 58, tip: '#4fb8b0' }, { ex: -19, len: 52, tip: '#ffd0e0' }
      ] });
    }, { sc: 0.96 });
    B.item('plant', 380, 264, 9, function (st) { return drawFloorPlant(380, 264, st, { pot: '#8fbfe8' }); }, { sc: 0.86 });
    B.item('rolls', 36, 278, 9, function (st) { return drawRolls(36, 278, st, {}); });
    B.item('cat', 100, 282, 10, function (st) { return place(100, 282, st, catItem(st, { cat: '#f7ede0', catDark: '#dccbb8', catCream: '#ffffff', leaf: '#63b96a' }), 0.8); }, { spot: '#6f9fe8' });

    // 바닥 물감 튜브 5개
    var tubes = [
      [230, 286, -8, '#ef6a6a', '#fff4e0'], [246, 291, 10, '#6f9fe8', '#fff4e0'], [262, 285, -18, '#7fc97a', '#fff4e0'],
      [276, 291, 6, '#f2b94b', '#fff4e0'], [218, 292, 14, '#c58fe8', '#fff4e0']
    ];
    tubes.forEach(function (q, i) {
      B.item('tube' + i, q[0], q[1], 9, function (st) { return drawTube(q[0], q[1], st, { body: q[3], cap: st.cap || q[4], rot: q[2] }); }, { sc: 0.8 });
    });

    // 바닥 물감 자국 6개
    var splats = [[58, 293, '#e86a8a', 0.8], [148, 292, '#6f9fe8', 0.7], [300, 293, '#f2b94b', 0.86], [352, 292, '#7fc97a', 0.7], [390, 286, '#c58fe8', 0.62], [196, 294, '#f08a5a', 0.64]];
    splats.forEach(function (q, i) {
      B.item('splat' + i, q[0], q[1], 9, function (st) { return drawSplat(q[0], q[1], st, { col: q[2], s: q[3] }); });
    });

    /* --- 차이 10개: 미세 디테일만 --- */
    B.diff({ id: 'paletteBlobHue', tier: 4, kind: 'recolor', item: 'palette', state: { blobIdx: 3, blobAlt: '#918fe8' }, x: 320, y: 227, r: 12,
      desc: '팔레트 물감 한 점의 색조 (하늘파랑 → 보랏빛 파랑)', from: '#6f9fe8', to: '#918fe8' });
    B.diff({ id: 'brushAngle', tier: 4, kind: 'angle', item: 'brushJar', state: { brushIdx: 2, brushRot: 15 }, x: 243, y: 213, r: 13,
      desc: '붓 한 자루의 기울기 (15° 더 기울어짐)', from: '0°', to: '15°' });
    B.diff({ id: 'tubeCapColor', tier: 4, kind: 'recolor', item: 'tube2', state: { cap: '#f7a8a8' }, x: 282, y: 288, r: 12,
      desc: '물감 튜브 뚜껑 색 (크림 → 연분홍)', from: '#fff4e0', to: '#f7a8a8' });
    B.diff({ id: 'frameDetailColor', tier: 4, kind: 'recolor', item: 'frameA', state: { hill: '#bcc96a' }, x: 282, y: 104, r: 16,
      desc: '액자 속 뒷산 색 (연두 → 올리브빛 노랑)', from: '#8fd07a', to: '#bcc96a' });
    B.diff({ id: 'splatMissing', tier: 4, kind: 'hide', item: 'splat5', state: { hidden: true }, x: 196, y: 293, r: 12,
      desc: '바닥의 작은 물감 자국 하나 없음 (6곳 → 5곳)' });
    B.diff({ id: 'plantLeaf', tier: 4, kind: 'hide', item: 'plant', state: { leafOff: 2 }, x: 372, y: 216, r: 13,
      desc: '오른쪽 화분의 잎 하나 없음' });
    B.diff({ id: 'catSpotColor', tier: 4, kind: 'recolor', item: 'cat', state: { spot: '#a184e0' }, x: 106, y: 286, r: 12,
      desc: '고양이 몸에 묻은 물감 자국의 색 (파랑 → 보라)', from: '#6f9fe8', to: '#a184e0' });
    B.diff({ id: 'jarLidColor', tier: 4, kind: 'recolor', item: 'sJar2', state: { lid: '#c98a3a' }, x: 312, y: 20, r: 11,
      desc: '선반 셋째 단지 뚜껑 색 (금색 → 구릿빛)', from: '#e8b84f', to: '#c98a3a' });
    B.diff({ id: 'canvasTwine', tier: 4, kind: 'recolor', item: 'rolls', state: { twine: '#e2b675' }, x: 38, y: 246, r: 13,
      desc: '캔버스 롤을 묶은 끈의 색 (갈색 → 연한 황갈색)', from: '#c98a4a', to: '#e2b675' });
    B.diff({ id: 'windowCloud', tier: 4, kind: 'scale', item: 'winCloud', state: { sc: 0.42 }, x: 58, y: 70, r: 16,
      desc: '창밖 구름의 크기 (16% 작아짐)', from: 'sc 0.50', to: 'sc 0.42' });
    return B.scene('물감 범벅 화실', '붓과 물감이 어지러운 작업실');
  }

  /* ---------- 스테이지 목록 ---------- */
  var STAGE_FNS = {
    picnicEasy: buildPicnicEasy,
    cafeEasy: buildCafeEasy,
    harborEasy: buildHarborEasy,
    picnicHard: buildPicnicHard,
    cafeHard: buildCafeHard,
    harborHard: buildHarborHard,
    campNormal: buildCampNormal,
    campHell: buildCampHell,
    libraryNormal: buildLibraryNormal,
    libraryHell: buildLibraryHell,
    studioNormal: buildStudioNormal,
    studioHell: buildStudioHell
  };

  var STAGES = {
    easy: [
      { key: 'picnic', title: '공원 소풍', icon: '🧺', make: 'picnicEasy', count: 3, chances: 5, hints: 3 },
      { key: 'cafe', title: '아늑한 카페', icon: '☕', make: 'cafeEasy', count: 3, chances: 5, hints: 3 },
      { key: 'harbor', title: '평화로운 항구', icon: '⛵', make: 'harborEasy', count: 3, chances: 5, hints: 3 }
    ],
    normal: [
      { key: 'camp', title: '밤하늘 캠핑', icon: '🏕️', make: 'campNormal', count: 5, chances: 4, hints: 3 },
      { key: 'library', title: '도서관', icon: '📚', make: 'libraryNormal', count: 5, chances: 4, hints: 3 },
      { key: 'studio', title: '화실', icon: '🎨', make: 'studioNormal', count: 5, chances: 4, hints: 3 }
    ],
    hard: [
      { key: 'picnic', title: '가을 소풍', icon: '🍂', make: 'picnicHard', count: 7, chances: 3, hints: 2 },
      { key: 'cafe', title: '디저트 카페', icon: '🍰', make: 'cafeHard', count: 7, chances: 3, hints: 2 },
      { key: 'harbor', title: '붐비는 항구', icon: '🐟', make: 'harborHard', count: 7, chances: 3, hints: 2 }
    ],
    hell: [
      { key: 'camp', title: '별 쏟아지는 캠핑', icon: '✨', make: 'campHell', count: 10, chances: 2, hints: 1 },
      { key: 'library', title: '고서점 미로', icon: '🕯️', make: 'libraryHell', count: 10, chances: 2, hints: 1 },
      { key: 'studio', title: '물감 범벅 화실', icon: '🖌️', make: 'studioHell', count: 10, chances: 2, hints: 1 }
    ]
  };

  var MODES = [
    { id: 'easy', name: '쉬움', dot: '#4caf7d' },
    { id: 'normal', name: '노멀', dot: '#e8b33a' },
    { id: 'hard', name: '하드', dot: '#ef7d45' },
    { id: 'hell', name: '헬', dot: '#d94b5f' }
  ];

  var cache = {};
  function buildStage(mode, idx) {
    var key = mode + ':' + idx;
    if (cache[key]) return cache[key];
    var meta = STAGES[mode][idx];
    var fn = STAGE_FNS[meta.make];
    if (!fn) throw new Error('아직 없는 스테이지: ' + meta.make);
    var scene = fn();
    scene.meta = meta;
    scene.mode = mode;
    scene.idx = idx;
    cache[key] = scene;
    return scene;
  }

  global.SDArt = {
    STAGES: STAGES,
    MODES: MODES,
    buildStage: buildStage,
    renderInner: renderInner,
    starPts: starPts
  };
})(window);

/* =====================================================================
   CAR OUT — 주차장 탈출 · 화면과 놀이 (app.js)
   ---------------------------------------------------------------------
   · 차를 톡 누르면 차가 바라보는 쪽으로 달려 나간다.
     앞길이 주차장 밖까지 비어 있으면 그대로 도로로 탈출,
     다른 차나 기둥이 있으면 부딪혀 튕기고 제자리로 돌아온다.
   · 네 모드(쉬움·노멀·하드·헬)에 각 100스테이지. 모드마다 1판은 처음부터
     열려 있고, 앞 판을 깨면 그 모드의 다음 판이 열린다(모드끼리는 따로 센다).
   · 모든 차를 빼면 스테이지 클리어. 부딪힌 횟수로 별점(0번 3별).
   · 힌트·되돌리기 3번, 목숨·시간 제한 없음 (포털 공통 방침).
   ===================================================================== */
(function (global) {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var cv, ctx, wrap;
  var elStage, elTotal, elLeft, elBump, elBumpWrap, elModeBtn, elModeName, elModeDot, elNote, elTip, elToast, elLive, elPill;
  var btnList, btnHint, btnUndo, btnRestart, btnSound, elHintCount, elUndoCount;
  var sheetScrim, sheet, elStageList, elClearCount, elSheetTotal, elSheetTabs, elClearEyebrow, btnCloseSheet;
  var clearScrim, elClearStars, elClearPraise, elClearRecord, btnNext, btnClearAgain, btnClearList;

  var W = 0, H = 0, dpr = 1;
  var cell = 0, ox = 0, oy = 0, gw = 0, gh = 0;
  var ROAD_U = 0.82;               /* 주차장 둘레 도로 폭(칸) */
  var HINT_MAX = 3, UNDO_MAX = 3;
  var TAU = Math.PI * 2;
  var ANGLE = { right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2 };

  var SPR = { shadow: null, asphalt: null };

  var S = {
    mode: 'easy',
    n: 1,
    stage: null,
    cars: [],
    left: 0,
    bumps: 0,
    hints: HINT_MAX,
    undo: UNDO_MAX,
    history: [],
    hint: null,
    phase: 'play',
    fx: [],
    clearedAt: 0
  };

  var dirty = true, rafId = 0;

  /* ------------------------------------------------- 모드별 판 데이터
     판은 모드마다 파일이 따로 있다(js/stages-<모드>.js, 100판씩).
     처음에는 지금 모드 파일만 받고, 모드를 바꿀 때 그 파일을 받아 온다. */
  var DATA_V = '20261225a';
  var DATA_LOADING = {};

  function total() { return (global.CarOutGen && CarOutGen.TOTAL) || 100; }
  function modeList() { return (global.CarOutGen && CarOutGen.MODES) || [{ id: 'easy', name: '쉬움', dot: '#4fae7c' }]; }
  function modeOf(id) { return (global.CarOutGen && CarOutGen.modeOf(id)) || { id: id, name: '쉬움', dot: '#4fae7c' }; }
  function modeIndex(id) {
    var list = modeList();
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return 0;
  }
  function nextMode(id) {
    var list = modeList(), i = modeIndex(id) + 1;
    return i < list.length ? list[i] : null;
  }
  function stagesFor(mode) {
    var st = global.CO_STAGES && global.CO_STAGES[mode];
    return (st && st.length) ? st : null;
  }
  function metaFor(mode, n) {
    var m = global.CO_META && global.CO_META[mode];
    return (m && m[n - 1]) || {};
  }
  function ensureModeData(mode, cb) {
    if (stagesFor(mode)) { cb(); return; }
    if (DATA_LOADING[mode]) { DATA_LOADING[mode].push(cb); return; }
    DATA_LOADING[mode] = [cb];
    var sc = document.createElement('script');
    sc.src = 'js/stages-' + mode + '.js?v=' + DATA_V;
    sc.async = true;
    sc.onload = function () {
      var list = DATA_LOADING[mode] || [];
      DATA_LOADING[mode] = null;
      if (!stagesFor(mode)) { toast('판을 불러오지 못했어요'); return; }
      for (var i = 0; i < list.length; i++) list[i]();
    };
    sc.onerror = function () { DATA_LOADING[mode] = null; toast('판을 불러오지 못했어요'); };
    document.head.appendChild(sc);
  }

  /* ------------------------------------------------------------ 도우미 */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function nowMs() { return performance.now(); }
  function easeOut(t) { return 1 - Math.pow(1 - t, 3); }
  function easeIn(t) { return t * t; }
  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }

  function hex2rgb(h) {
    h = (h || '#888888').replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  function shade(hex, amt) {
    var c = hex2rgb(hex);
    var f = function (v) { return Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt)); };
    return 'rgb(' + f(c[0]) + ',' + f(c[1]) + ',' + f(c[2]) + ')';
  }
  function rgba(hex, a) {
    var c = hex2rgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  function toast(msg) {
    if (!elToast) return;
    elToast.textContent = msg;
    elToast.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { elToast.classList.remove('show'); }, 1900);
  }
  function announce(msg) { if (elLive) elLive.textContent = msg; }
  function flashPill(text, tone) {
    if (!elPill) return;
    elPill.textContent = text;
    elPill.className = 'micro-pill show' + (tone === 'go' ? ' go' : '');
    clearTimeout(flashPill._t);
    flashPill._t = setTimeout(function () { elPill.className = 'micro-pill'; }, 1500);
  }
  function haptic(ms) {
    try { if (global.navigator && navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
  }

  /* ------------------------------------------------------------- 판 배치 */
  function layout() {
    if (!wrap || !S.stage) return;
    var rect = wrap.getBoundingClientRect();
    W = Math.max(1, Math.round(rect.width));
    H = Math.max(1, Math.round(rect.height));
    dpr = Math.min(global.devicePixelRatio || 1, 3);
    var bw = Math.round(W * dpr), bh = Math.round(H * dpr);
    if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fit();
    buildSprites();
    dirty = true;
  }

  function fit() {
    gw = S.stage.w; gh = S.stage.h;
    var padX = 10, padTop = 8, padBottom = 26;
    var availW = Math.max(40, W - padX * 2);
    var availH = Math.max(60, H - padTop - padBottom);
    var cw = availW / (gw + ROAD_U * 2);
    var ch = availH / (gh + ROAD_U * 2);
    cell = Math.min(cw, ch, 76);
    ox = (W - gw * cell) / 2;
    oy = padTop + (availH - gh * cell) / 2;
  }

  function px(c) { return ox + (c + 0.5) * cell; }
  function py(r) { return oy + (r + 0.5) * cell; }

  /* ------------------------------------------------------- 미리 구운 그림 */
  function buildSprites() {
    /* 차 밑 그림자 */
    var s = Math.max(24, Math.round(cell * 2));
    var sc = document.createElement('canvas');
    sc.width = s; sc.height = s;
    var g2 = sc.getContext('2d');
    var grd = g2.createRadialGradient(s / 2, s / 2, s * 0.06, s / 2, s / 2, s * 0.5);
    grd.addColorStop(0, 'rgba(38,52,70,.34)');
    grd.addColorStop(0.55, 'rgba(38,52,70,.18)');
    grd.addColorStop(1, 'rgba(38,52,70,0)');
    g2.fillStyle = grd;
    g2.fillRect(0, 0, s, s);
    SPR.shadow = sc;

    /* 아스팔트 자갈 결 */
    var t = 72;
    var ac = document.createElement('canvas');
    ac.width = t; ac.height = t;
    var a2 = ac.getContext('2d');
    var rnd = global.CarOutGen ? CarOutGen.mulberry32(42) : Math.random;
    for (var i = 0; i < 220; i++) {
      var x = rnd() * t, y = rnd() * t, rr = 0.4 + rnd() * 1.1;
      var dark = rnd() > 0.45;
      a2.fillStyle = dark ? 'rgba(84,102,124,' + (0.05 + rnd() * 0.12) + ')'
                          : 'rgba(255,255,255,' + (0.05 + rnd() * 0.14) + ')';
      a2.beginPath(); a2.arc(x, y, rr, 0, TAU); a2.fill();
    }
    SPR.asphalt = ac;
  }

  /* ------------------------------------------------------------- 그리기 */
  function roundRect(g, x, y, w, h, r) {
    var rr = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    g.beginPath();
    g.moveTo(x + rr, y);
    g.lineTo(x + w - rr, y);
    g.arcTo(x + w, y, x + w, y + rr, rr);
    g.lineTo(x + w, y + h - rr);
    g.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    g.lineTo(x + rr, y + h);
    g.arcTo(x, y + h, x, y + h - rr, rr);
    g.lineTo(x, y + rr);
    g.arcTo(x, y, x + rr, y, rr);
    g.closePath();
  }

  function paintRoad() {
    /* 파스텔 아스팔트 */
    var g = ctx.createLinearGradient(0, 0, W * 0.25, H);
    g.addColorStop(0, '#bdc9d9');
    g.addColorStop(0.5, '#b4c1d2');
    g.addColorStop(1, '#a9b7c9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    if (SPR.asphalt) {
      var pat = ctx.createPattern(SPR.asphalt, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalAlpha = 0.85;
        ctx.fillStyle = pat;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
    }

    var dw = gw * cell, dh = gh * cell;

    /* 연석 — 주차장을 두른 밝은 테 */
    var curb = ROAD_U * cell * 0.17;
    ctx.save();
    roundRect(ctx, ox - curb, oy - curb, dw + curb * 2, dh + curb * 2, Math.min(cell * 0.62, 26));
    ctx.lineWidth = Math.max(2, cell * 0.065);
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.stroke();
    ctx.restore();

    /* 도로 가운데 점선 */
    var m = ROAD_U * cell * 0.68;
    var x0 = ox - m, y0 = oy - m, x1 = ox + dw + m, y1 = oy + dh + m;
    if (x0 > 2 && y0 > 2 && x1 < W - 2 && y1 < H - 2) {
      ctx.save();
      ctx.beginPath();
      roundRect(ctx, x0, y0, x1 - x0, y1 - y0, Math.min(cell * 0.5, 20));
      ctx.setLineDash([cell * 0.34, cell * 0.28]);
      ctx.lineWidth = Math.max(1.6, cell * 0.05);
      ctx.strokeStyle = 'rgba(255,255,255,.52)';
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    }
  }

  function paintDeck() {
    var dw = gw * cell, dh = gh * cell;
    var rad = Math.min(cell * 0.3, 16);

    ctx.save();
    ctx.shadowColor = 'rgba(28,42,58,.22)';
    ctx.shadowBlur = Math.max(7, cell * 0.4);
    ctx.shadowOffsetY = Math.max(3, cell * 0.09);
    var g = ctx.createLinearGradient(ox, oy, ox + dw * 0.2, oy + dh);
    g.addColorStop(0, '#eef2f8');
    g.addColorStop(0.55, '#e4eaf3');
    g.addColorStop(1, '#d8e0ec');
    ctx.fillStyle = g;
    roundRect(ctx, ox, oy, dw, dh, rad);
    ctx.fill();
    ctx.restore();

    /* 주차 칸 선 — 차가 앉지 않은 자리가 '빈 칸'으로 보이게 */
    ctx.save();
    roundRect(ctx, ox, oy, dw, dh, rad);
    ctx.clip();
    ctx.strokeStyle = 'rgba(255,255,255,.92)';
    ctx.lineWidth = Math.max(1.2, cell * 0.045);
    var i;
    for (i = 1; i < gw; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + i * cell, oy + cell * 0.07);
      ctx.lineTo(ox + i * cell, oy + dh - cell * 0.07);
      ctx.stroke();
    }
    for (i = 1; i < gh; i++) {
      ctx.beginPath();
      ctx.moveTo(ox + cell * 0.07, oy + i * cell);
      ctx.lineTo(ox + dw - cell * 0.07, oy + i * cell);
      ctx.stroke();
    }
    ctx.restore();

    /* 테두리 */
    ctx.save();
    roundRect(ctx, ox + 0.5, oy + 0.5, dw - 1, dh - 1, rad);
    ctx.lineWidth = Math.max(1.6, cell * 0.05);
    ctx.strokeStyle = 'rgba(255,255,255,.8)';
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(110,130,158,.22)';
    ctx.stroke();
    ctx.restore();
  }

  function paintPillars() {
    var ps = S.stage.pillars || [];
    for (var i = 0; i < ps.length; i++) {
      var r = ps[i][0], c = ps[i][1];
      var s2 = cell * 0.84;
      var x = px(c) - s2 / 2, y = py(r) - s2 / 2;
      var rad = s2 * 0.24;

      /* 바닥 그림자 */
      ctx.save();
      ctx.fillStyle = 'rgba(40,56,76,.18)';
      roundRect(ctx, x + s2 * 0.05, y + s2 * 0.12, s2, s2, rad);
      ctx.fill();
      ctx.restore();

      /* 기둥 몸통 */
      var g = ctx.createLinearGradient(x, y, x + s2, y + s2);
      g.addColorStop(0, '#f7f9fd');
      g.addColorStop(0.45, '#dde4ee');
      g.addColorStop(1, '#b6c2d3');
      ctx.fillStyle = g;
      roundRect(ctx, x, y, s2, s2, rad);
      ctx.fill();
      ctx.lineWidth = Math.max(1.4, s2 * 0.055);
      ctx.strokeStyle = 'rgba(84,104,132,.5)';
      ctx.stroke();

      /* 윗면 */
      ctx.save();
      roundRect(ctx, x + s2 * 0.13, y + s2 * 0.13, s2 * 0.74, s2 * 0.74, rad * 0.6);
      ctx.fillStyle = 'rgba(255,255,255,.62)';
      ctx.fill();
      ctx.restore();

      /* 위험 표시 띠 (아래 모서리) */
      ctx.save();
      roundRect(ctx, x, y, s2, s2, rad);
      ctx.clip();
      ctx.strokeStyle = 'rgba(226,168,66,.85)';
      ctx.lineWidth = Math.max(2.2, s2 * 0.1);
      for (var k = -2; k < 6; k++) {
        ctx.beginPath();
        ctx.moveTo(x + k * s2 * 0.28, y + s2);
        ctx.lineTo(x + k * s2 * 0.28 + s2 * 0.26, y + s2 * 0.80);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------------- 차 */
  function carCells(car) {
    var d = CarOutGen.DIRS[car.dir], out = [], i;
    for (i = 0; i < car.len; i++) out.push([car.r + d.dr * i, car.c + d.dc * i]);
    return out;
  }

  function carCenter(car) {
    var d = CarOutGen.DIRS[car.dir];
    return {
      x: px(car.c + d.dc * (car.len - 1) / 2),
      y: py(car.r + d.dr * (car.len - 1) / 2)
    };
  }

  function paintCars(t) {
    var i, car;
    for (i = 0; i < S.cars.length; i++) {
      car = S.cars[i];
      if (car.state !== 'parked') continue;
      drawCar(car, t);
    }
    for (i = 0; i < S.cars.length; i++) {
      car = S.cars[i];
      if (car.state !== 'leaving') continue;
      drawCar(car, t);
    }
  }

  function drawCar(car, t) {
    var ctr = carCenter(car);
    var L = car.len * cell - cell * 0.14;
    var Wd = cell * 0.90;
    var offPx = 0, alpha = 1, tilt = 0;

    if (car.state === 'leaving' && car.leave) {
      var lv = car.leave;
      var el = t - lv.t0;
      if (el < 0) { offPx = 0; }
      else if (el < lv.windup) {
        offPx = -cell * 0.05 * Math.sin(Math.PI * (el / lv.windup));
      } else {
        var p = clamp((el - lv.windup) / lv.dur, 0, 1);
        offPx = easeIn(p) * lv.dist * cell;
      }
      var pastDeck = Math.max(0, offPx / cell - lv.pathLen - 0.15);
      alpha = 1 - clamp(pastDeck / 1.15, 0, 1);
    } else if (car.bump && car.bump.t0) {
      var bp = clamp((t - car.bump.t0) / car.bump.dur, 0, 1);
      if (bp < 0.3) offPx = easeOut(bp / 0.3) * cell * 0.17;
      else offPx = cell * 0.17 * (1 - easeInOut((bp - 0.3) / 0.7));
      tilt = Math.sin(bp * Math.PI * 6) * (1 - bp) * 0.014;
      if (bp >= 1) { car.bump = null; }
    }

    ctx.save();
    ctx.globalAlpha = alpha;

    /* 그림자 — 화면 기준으로 살짝 아래·오른쪽 */
    if (SPR.shadow) {
      ctx.save();
      ctx.translate(ctr.x + cell * 0.04, ctr.y + cell * 0.09);
      ctx.rotate(ANGLE[car.dir]);
      ctx.translate(offPx, 0);   /* 그림자도 차와 같은 앞면 방향으로 */
      ctx.drawImage(SPR.shadow, -L * 0.56, -Wd * 0.66, L * 1.12, Wd * 1.32);
      ctx.restore();
    }

    ctx.translate(ctr.x, ctr.y);
    ctx.rotate(ANGLE[car.dir] + tilt);
    ctx.translate(offPx, 0);   /* 로컬 +X = 차 앞면(헤드라이트·화살촉) 방향 */

    drawBody(L, Wd, car, t);

    /* 부딪힘 빨간 기운 */
    if (car.flash && t < car.flash) {
      var fa = (car.flash - t) / 320;
      ctx.save();
      roundRect(ctx, -L / 2, -Wd / 2, L, Wd, Math.min(Wd * 0.26, cell * 0.27));
      ctx.fillStyle = 'rgba(224,86,74,' + (0.34 * fa) + ')';
      ctx.fill();
      ctx.lineWidth = Math.max(1.6, cell * 0.05);
      ctx.strokeStyle = 'rgba(206,62,54,' + (0.85 * fa) + ')';
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    /* 힌트 반짝임 */
    if (S.hint && S.hint.id === car.id && t < S.hint.until) {
      var ph = (Math.sin(t / 260) + 1) / 2;
      ctx.save();
      ctx.translate(ctr.x, ctr.y);
      ctx.rotate(ANGLE[car.dir]);
      roundRect(ctx, -L / 2 - 3, -Wd / 2 - 3, L + 6, Wd + 6, cell * 0.3);
      ctx.lineWidth = 2.4 + ph * 1.6;
      ctx.strokeStyle = 'rgba(240,176,74,' + (0.5 + ph * 0.45) + ')';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,240,200,' + (0.55 + ph * 0.4) + ')';
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawBody(L, Wd, car, t) {
    var hl = L / 2, hw = Wd / 2;
    var base = car.color;
    var kind = car.kind || 'sedan';
    var i;
    var U = cell;                         /* 크기 단위 */
    var line = Math.max(1.6, U * 0.036);  /* 차 테두리 */
    var bodyR = Math.min(hw * 0.30, U * 0.145);

    /* 바퀴 — 차체 밖으로 조금 */
    var ww = U * 0.17, wh = U * 0.085;
    var ax = hl - U * 0.30;
    ctx.fillStyle = '#2c3743';
    for (i = 0; i < 4; i++) {
      var wx = (i < 2 ? -ax : ax) - ww / 2;
      var wy = (i % 2 === 0 ? -1 : 1) * (hw + wh * 0.10) - wh / 2;
      roundRect(ctx, wx, wy, ww, wh, wh * 0.4);
      ctx.fill();
    }

    /* 차체 */
    ctx.fillStyle = base;
    roundRect(ctx, -hl, -hw, L, Wd, bodyR);
    ctx.fill();

    /* 아래쪽 그늘 띠 (평면 음영) */
    ctx.save();
    roundRect(ctx, -hl, -hw, L, Wd, bodyR);
    ctx.clip();
    ctx.fillStyle = 'rgba(28,42,58,.07)';
    ctx.fillRect(-hl, hw * 0.5, L, hw * 0.5);
    ctx.fillStyle = 'rgba(255,255,255,.24)';
    ctx.fillRect(-hl, -hw, L, hw * 0.2);
    ctx.restore();

    /* 테두리 */
    ctx.lineWidth = line;
    ctx.strokeStyle = shade(base, -0.52);
    roundRect(ctx, -hl, -hw, L, Wd, bodyR);
    ctx.stroke();

    /* 유리 */
    function glass(x0, x1, w0, w1, light) {
      ctx.beginPath();
      ctx.moveTo(x0, -w0);
      ctx.lineTo(x1, -w1);
      ctx.lineTo(x1, w1);
      ctx.lineTo(x0, w0);
      ctx.closePath();
      var gg = ctx.createLinearGradient(x0, -w0, x0, w0);
      if (light) {
        gg.addColorStop(0, '#e4f2fc');
        gg.addColorStop(0.45, '#b9d8ee');
        gg.addColorStop(1, '#8fb4d1');
      } else {
        gg.addColorStop(0, '#cfe4f4');
        gg.addColorStop(1, '#a3c2da');
      }
      ctx.fillStyle = gg;
      ctx.fill();
      ctx.lineWidth = Math.max(1, U * 0.02);
      ctx.strokeStyle = 'rgba(52,78,104,.42)';
      ctx.stroke();
      /* 빛 한 줄 */
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.lineWidth = Math.max(1, U * 0.022);
      var dx = (x1 - x0);
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(x0 + dx * 0.2, -w0 * 0.5);
      ctx.lineTo(x0 + dx * 0.7, -w0 * 0.5);
      ctx.stroke();
      ctx.restore();
    }

    /* 지붕 — 단단한 한 덩어리. 유리는 지붕 바깥(보닛·트렁크 쪽)에 붙인다. */
    function roof(a, b, h) {
      var r = Math.min(h * 0.34, U * 0.12);
      ctx.fillStyle = shade(base, -0.16);
      roundRect(ctx, a, -h, b - a, h * 2, r);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, U * 0.024);
      ctx.strokeStyle = shade(base, -0.45);
      ctx.stroke();
      /* 지붕 가로 결 */
      ctx.strokeStyle = 'rgba(255,255,255,.16)';
      ctx.lineWidth = Math.max(1, U * 0.022);
      ctx.beginPath();
      ctx.moveTo(a + U * 0.06, -h * 0.62);
      ctx.lineTo(b - U * 0.06, -h * 0.62);
      ctx.moveTo(a + U * 0.06, h * 0.62);
      ctx.lineTo(b - U * 0.06, h * 0.62);
      ctx.stroke();
    }

    /* 지붕 앞뒤에 붙는 유리 — 지붕 밖으로 */
    function panes(a, b, h) {
      var fw = Math.min(U * 0.24, (b - a) * 0.5);
      glass(b, b + fw, h * 0.98, h * 0.82, true);
      var rw = Math.min(U * 0.13, (b - a) * 0.3);
      glass(a - rw, a, h * 0.86, h * 0.98, false);
    }

    var cabA, cabB, ch2;

    if (kind === 'truck') {
      /* 짐칸 */
      var boxX = -hl + U * 0.03, boxW = L * 0.55;
      ctx.fillStyle = shade(base, 0.52);
      roundRect(ctx, boxX, -hw * 0.9, boxW, Wd * 0.9, U * 0.09);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, U * 0.024);
      ctx.strokeStyle = shade(base, -0.34);
      ctx.stroke();
      ctx.strokeStyle = shade(base, 0.16);
      ctx.lineWidth = Math.max(1, U * 0.022);
      for (i = 1; i <= 3; i++) {
        var lx = boxX + (boxW / 4) * i;
        ctx.beginPath();
        ctx.moveTo(lx, -hw * 0.8);
        ctx.lineTo(lx, hw * 0.8);
        ctx.stroke();
      }
      /* 운전석 */
      cabA = hl * 0.02;
      cabB = hl * 0.86;
      ch2 = hw * 0.84;
      ctx.fillStyle = shade(base, -0.12);
      roundRect(ctx, cabA, -ch2, cabB - cabA, ch2 * 2, U * 0.1);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, U * 0.024);
      ctx.strokeStyle = shade(base, -0.44);
      ctx.stroke();
      glass(cabB - U * 0.22, cabB - U * 0.04, ch2 * 0.74, ch2 * 0.9, true);
    } else if (kind === 'bus') {
      cabA = -hl * 0.9;
      cabB = hl * 0.82;
      ch2 = hw * 0.86;
      ctx.fillStyle = shade(base, -0.06);
      roundRect(ctx, cabA, -ch2, cabB - cabA, ch2 * 2, U * 0.11);
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, U * 0.024);
      ctx.strokeStyle = shade(base, -0.44);
      ctx.stroke();
      /* 옆 창문 */
      var winW = (cabB - cabA) / 5.3;
      for (i = 0; i < 4; i++) {
        var wx2 = cabA + winW * (0.45 + i * 1.16);
        ctx.fillStyle = '#a9c9e1';
        roundRect(ctx, wx2, -ch2 * 0.78, winW * 0.82, ch2 * 0.36, U * 0.035);
        ctx.fill();
        roundRect(ctx, wx2, ch2 * 0.42, winW * 0.82, ch2 * 0.36, U * 0.035);
        ctx.fill();
      }
      glass(cabB - U * 0.2, cabB - U * 0.03, ch2 * 0.64, ch2 * 0.82, true);
    } else {
      if (kind === 'suv') { cabA = -hl * 0.52; cabB = hl * 0.16; ch2 = hw * 0.68; }
      else if (kind === 'van') { cabA = -hl * 0.58; cabB = hl * 0.14; ch2 = hw * 0.70; }
      else { cabA = -hl * 0.36; cabB = hl * 0.14; ch2 = hw * 0.64; }
      roof(cabA, cabB, ch2);
      panes(cabA, cabB, ch2);
      /* 사이드 미러 — 지붕 앞 모서리의 작은 귀 */
      ctx.fillStyle = shade(base, -0.3);
      for (i = 0; i < 2; i++) {
        var my = (i === 0 ? -1 : 1) * (hw * 0.92);
        roundRect(ctx, cabB - U * 0.02, my - U * 0.045, U * 0.085, U * 0.09, U * 0.03);
        ctx.fill();
      }
    }

    /* 범퍼 — 앞뒤 어두운 띠 */
    ctx.fillStyle = shade(base, -0.42);
    roundRect(ctx, hl - U * 0.075, -hw * 0.72, U * 0.05, hw * 1.44, U * 0.02);
    ctx.fill();
    roundRect(ctx, -hl + U * 0.025, -hw * 0.72, U * 0.05, hw * 1.44, U * 0.02);
    ctx.fill();

    /* 헤드라이트 — 작은 칸(25px)에서도 점처럼 뭉개지지 않게 최소 크기를 준다 */
    var hx = hl - U * 0.085;
    var hy = hw * 0.56;
    var lw = Math.max(2.5, U * 0.105), lh = Math.max(4.2, U * 0.2);
    for (i = 0; i < 2; i++) {
      var ly = (i === 0 ? -1 : 1) * hy - lh / 2;
      ctx.fillStyle = '#fff7d2';
      roundRect(ctx, hx - lw, ly, lw, lh, lh * 0.38);
      ctx.fill();
      ctx.strokeStyle = 'rgba(126,102,50,.55)';
      ctx.lineWidth = Math.max(1, U * 0.02);
      ctx.stroke();
    }

    /* 꼬리등 */
    ctx.fillStyle = '#d9544c';
    for (i = 0; i < 2; i++) {
      var ty2 = (i === 0 ? -1 : 1) * hy - lh * 0.28;
      roundRect(ctx, -hl + U * 0.085, ty2, U * 0.05, lh * 0.56, U * 0.02);
      ctx.fill();
    }

    /* 나아가는 방향 화살촉 — 작은 칸에서도 또렷하게: 최소 크기를 주고,
       밝은 차체 위에서도 보이게 뒤에 어두운 테를 한 번 깔아 준다. */
    var arrowX = (kind === 'truck' || kind === 'bus') ? hl * 0.46 : hl * 0.58;
    var as = Math.max(4.0, U * 0.165);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(arrowX - as * 0.62, -as * 0.82);
    ctx.lineTo(arrowX + as * 0.62, 0);
    ctx.lineTo(arrowX - as * 0.62, as * 0.82);
    ctx.lineWidth = Math.max(2.5, U * 0.085) + Math.max(1.8, U * 0.05);
    ctx.strokeStyle = 'rgba(26,38,56,.42)';
    ctx.stroke();
    ctx.lineWidth = Math.max(2.5, U * 0.085);
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }

  /* ------------------------------------------------------------- 효과 */
  function paintFx(t) {
    var i, f;
    for (i = S.fx.length - 1; i >= 0; i--) {
      f = S.fx[i];
      var p = (t - f.t0) / f.dur;
      if (p >= 1) { S.fx.splice(i, 1); continue; }
      if (f.kind === 'dust') {
        var a = (1 - p) * 0.5;
        var r = f.r * (0.5 + p * 1.5);
        var g = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
        g.addColorStop(0, 'rgba(255,255,255,' + a + ')');
        g.addColorStop(0.6, 'rgba(226,235,245,' + a * 0.6 + ')');
        g.addColorStop(1, 'rgba(226,235,245,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x + f.dx * p * cell, f.y + f.dy * p * cell, r, 0, TAU);
        ctx.fill();
      } else if (f.kind === 'ring') {
        var rr = cell * (0.16 + p * 0.62);
        ctx.save();
        ctx.lineWidth = Math.max(2, cell * 0.075) * (1 - p * 0.6);
        ctx.strokeStyle = 'rgba(224,86,74,' + (0.85 * (1 - p)) + ')';
        ctx.beginPath();
        ctx.arc(f.x, f.y, rr, 0, TAU);
        ctx.stroke();
        ctx.restore();
      } else if (f.kind === 'spark') {
        var sp = easeOut(p);
        var len = cell * 0.26 * (1 - p) + 2;
        ctx.save();
        ctx.strokeStyle = 'rgba(232,110,96,' + (0.85 * (1 - p)) + ')';
        ctx.lineWidth = Math.max(1.4, cell * 0.045);
        ctx.lineCap = 'round';
        for (var k = 0; k < f.dirs.length; k++) {
          var ang = f.dirs[k];
          var d0 = cell * (0.14 + sp * 0.26);
          ctx.beginPath();
          ctx.moveTo(f.x + Math.cos(ang) * d0, f.y + Math.sin(ang) * d0);
          ctx.lineTo(f.x + Math.cos(ang) * (d0 + len), f.y + Math.sin(ang) * (d0 + len));
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  function spawnDust(x, y, dx, dy, n) {
    for (var i = 0; i < n; i++) {
      S.fx.push({
        kind: 'dust', x: x + (Math.random() - 0.5) * cell * 0.3, y: y + (Math.random() - 0.5) * cell * 0.3,
        dx: dx * (0.3 + Math.random() * 0.7), dy: dy * (0.3 + Math.random() * 0.7),
        r: cell * (0.18 + Math.random() * 0.16), t0: nowMs() + i * 40, dur: 520 + Math.random() * 180
      });
    }
  }

  /* ------------------------------------------------------------- 그리기 루프 */
  function needsFrame(t) {
    var i;
    for (i = 0; i < S.cars.length; i++) {
      if (S.cars[i].state === 'leaving') return true;
      if (S.cars[i].bump) return true;
      if (S.cars[i].flash && t < S.cars[i].flash) return true;
    }
    if (S.fx.length) return true;
    if (S.hint && t < S.hint.until) return true;
    return false;
  }

  function loop() {
    rafId = requestAnimationFrame(loop);
    if (!S.stage) return;
    var t = nowMs();
    stepCars(t);
    if (dirty || needsFrame(t)) {
      dirty = false;
      draw(t);
    }
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    paintRoad();
    paintDeck();
    paintPillars();
    paintCars(t);
    paintFx(t);
  }

  /* ------------------------------------------------------------- 상태 */
  function gridMap() {
    var map = {}, i, j, cs;
    for (i = 0; i < (S.stage.pillars || []).length; i++) {
      map[S.stage.pillars[i][0] * gw + S.stage.pillars[i][1]] = 'pillar';
    }
    for (i = 0; i < S.cars.length; i++) {
      if (S.cars[i].state !== 'parked') continue;
      cs = carCells(S.cars[i]);
      for (j = 0; j < cs.length; j++) map[cs[j][0] * gw + cs[j][1]] = S.cars[i];
    }
    return map;
  }

  function pathCells(car) {
    return CarOutGen.pathOf(car, gw, gh);
  }

  function pathClear(car, map) {
    var p = pathCells(car);
    map = map || gridMap();
    for (var i = 0; i < p.length; i++) if (map[p[i][0] * gw + p[i][1]]) return false;
    return true;
  }

  function firstBlocker(car, map) {
    var p = pathCells(car);
    map = map || gridMap();
    for (var i = 0; i < p.length; i++) {
      var hit = map[p[i][0] * gw + p[i][1]];
      if (hit) return hit;
    }
    return null;
  }

  function freeCars() {
    var map = gridMap(), out = [];
    for (var i = 0; i < S.cars.length; i++) {
      if (S.cars[i].state !== 'parked') continue;
      if (pathClear(S.cars[i], map)) out.push(S.cars[i]);
    }
    return out;
  }

  /* ------------------------------------------------------------- 놀이 */
  function carAt(pxIn, pyIn) {
    var c = Math.floor((pxIn - ox) / cell);
    var r = Math.floor((pyIn - oy) / cell);
    var i, j, cs, best = null, bestD = 1e9;
    if (r >= 0 && c >= 0 && r < gh && c < gw) {
      for (i = 0; i < S.cars.length; i++) {
        if (S.cars[i].state !== 'parked') continue;
        cs = carCells(S.cars[i]);
        for (j = 0; j < cs.length; j++) if (cs[j][0] === r && cs[j][1] === c) return S.cars[i];
      }
    }
    /* 칸 경계를 살짝 빗나간 손가락 — 가까운 차 */
    for (i = 0; i < S.cars.length; i++) {
      if (S.cars[i].state !== 'parked') continue;
      cs = carCells(S.cars[i]);
      for (j = 0; j < cs.length; j++) {
        var dx = pxIn - px(cs[j][1]), dy = pyIn - py(cs[j][0]);
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < cell * 0.62 && d < bestD) { bestD = d; best = S.cars[i]; }
      }
    }
    return best;
  }

  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var rect = cv.getBoundingClientRect();
    var x = (e.clientX != null ? e.clientX : 0) - rect.left;
    var y = (e.clientY != null ? e.clientY : 0) - rect.top;
    if (global.COSfx) { COSfx.unlock(); }
    e.preventDefault();
    tapAt(x, y);
  }

  function tapAt(x, y) {
    if (S.phase !== 'play') return;
    var car = carAt(x, y);
    if (!car) return;
    if (car.leave && car.state === 'leaving') return;

    var map = gridMap();
    if (pathClear(car, map)) exitCar(car);
    else bumpCar(car, map);
    dirty = true;
  }

  function exitCar(car) {
    var p = pathCells(car);
    car.state = 'leaving';
    car.bump = null;
    car.leave = {
      t0: nowMs() + 70,
      windup: 120,
      dur: 190 + 42 * (p.length + car.len + 1.4),
      dist: p.length + car.len + 1.6,
      pathLen: p.length
    };
    S.left--;
    S.history.push(car.id);
    S.hint = null;
    updateHud();

    var d = CarOutGen.DIRS[car.dir];
    var head = CarOutGen.headOf(car);
    var ex = px(head[1]) + d.dc * cell * 0.5;
    var ey = py(head[0]) + d.dr * cell * 0.5;
    spawnDust(ex, ey, d.dc, d.dr, 3);

    if (global.COSfx) { COSfx.honk(false); setTimeout(function () { COSfx.engine(); }, 60); }
    haptic(10);
    if (elTip && !elTip.classList.contains('gone')) {
      setTimeout(function () { elTip.classList.add('gone'); }, 900);
    }
    announce('한 대 탈출 — ' + S.left + '대 남았어요');
    if (S.left === 0) flashPill('주차장이 비었어요!', 'go');
  }

  function bumpCar(car, map) {
    var hit = firstBlocker(car, map);
    var d = CarOutGen.DIRS[car.dir];
    var head = CarOutGen.headOf(car);
    var cx = px(head[1]) + d.dc * cell * 0.52;
    var cy = py(head[0]) + d.dr * cell * 0.52;

    car.bump = { t0: nowMs(), dur: 460 };
    car.flash = nowMs() + 300;
    if (hit && hit !== 'pillar') hit.flash = nowMs() + 320;

    S.bumps++;
    updateHud();
    elBumpWrap.classList.remove('pop');
    void elBumpWrap.offsetWidth;
    elBumpWrap.classList.add('pop');

    var dirs = [];
    for (var i = 0; i < 6; i++) dirs.push(Math.PI * 2 * i / 6 + 0.4);
    S.fx.push({ kind: 'ring', x: cx, y: cy, t0: nowMs(), dur: 420 });
    S.fx.push({ kind: 'spark', x: cx, y: cy, dirs: dirs, t0: nowMs(), dur: 380 });

    if (global.COSfx) COSfx.bump();
    haptic(hit === 'pillar' ? 22 : 16);
    announce('부딪혔어요 — 앞이 막혀 있어요');
    dirty = true;
  }

  function stepCars(t) {
    for (var i = 0; i < S.cars.length; i++) {
      var car = S.cars[i];
      if (car.state !== 'leaving' || !car.leave) continue;
      var lv = car.leave;
      if (t >= lv.t0 + lv.windup + lv.dur) {
        car.state = 'out';
        car.leave = null;
        if (S.left === 0 && S.phase === 'play') {
          S.phase = 'clear';
          S.clearedAt = t;
          setTimeout(showClear, 460);
        }
      }
    }
  }

  /* ------------------------------------------------------------- HUD */
  function updateHud() {
    if (elStage) elStage.textContent = String(S.n);
    if (elLeft) elLeft.textContent = String(S.left);
    if (elBump) elBump.textContent = String(S.bumps);
    if (elBumpWrap) elBumpWrap.classList.toggle('on', S.bumps > 0);
    if (elHintCount) elHintCount.textContent = String(S.hints);
    if (elUndoCount) elUndoCount.textContent = String(S.undo);
    if (btnHint) btnHint.disabled = S.hints <= 0;
    if (btnUndo) btnUndo.disabled = S.undo <= 0 || !S.history.length;
    var meta = metaFor(S.mode, S.n);
    var md = modeOf(S.mode);
    if (elModeName) elModeName.textContent = md.name;
    if (elModeDot) elModeDot.style.background = md.dot;
    if (elModeBtn) {
      elModeBtn.dataset.mode = S.mode;
      elModeBtn.setAttribute('aria-label', md.name + ' 모드 · 스테이지 ' + S.n + ' / ' + total() + ' — 탭하여 모드 바꾸기');
    }
    if (elNote) elNote.textContent = meta.note || '주차장';
  }

  /* ------------------------------------------------------------- 스테이지 */
  function loadStage(n, mode) {
    var want = mode || S.mode;
    var list = stagesFor(want);
    if (!list) { ensureModeData(want, function () { loadStage(n, want); }); return; }
    var t = total();
    n = Math.max(1, Math.min(t, Math.floor(Number(n) || 1)));
    var data = list[n - 1] || list[0];
    if (!data) { toast('판을 불러오지 못했어요'); return; }
    S.mode = want;
    S.n = n;
    S.stage = CarOutGen.decodeStage(data);
    S.cars = S.stage.cars.map(function (c, i) {
      return {
        id: i, r: c.r, c: c.c, len: c.len, dir: c.dir, kind: c.kind, color: c.color,
        state: 'parked', leave: null, bump: null, flash: 0
      };
    });
    S.left = S.cars.length;
    S.bumps = 0;
    S.hints = HINT_MAX;
    S.undo = UNDO_MAX;
    S.history = [];
    S.hint = null;
    S.phase = 'play';
    S.fx.length = 0;

    layout();
    updateHud();
    hideClear();
    elTip.textContent = n <= 2 ? '차를 톡 누르면 바라보는 쪽으로 달려 나가요'
                               : '앞이 트인 차부터 하나씩 빼 보세요';
    elTip.classList.remove('gone');
    dirty = true;

    var save = COStore.get();
    var m = COStore.mode(S.mode);
    m.current = n;
    if (m.unlocked < n) m.unlocked = n;
    save.mode = S.mode;
    save.plays = (save.plays || 0) + 1;
    COStore.save(save);

    renderSheet();
  }

  function restart() {
    if (global.COSfx) COSfx.soft();
    loadStage(S.n);
  }

  /* ------------------------------------------------------------- 도구 */
  function doHint() {
    if (S.hints <= 0 || S.phase !== 'play') return;
    var list = freeCars();
    if (!list.length) { toast('지금은 나갈 수 있는 차가 없어요'); return; }
    /* 가장 오래 막혀 있던(사슬이 긴) 차를 알려 준다 */
    var pickIdx = 0;
    if (S.n % 2 === 0 && list.length > 1) pickIdx = list.length - 1;
    var car = list[pickIdx];
    S.hint = { id: car.id, until: nowMs() + 2800 };
    S.hints--;
    updateHud();
    if (global.COSfx) COSfx.hint();
    flashPill('이 차가 나갈 수 있어요');
    announce('힌트 — 반짝이는 차를 눌러 보세요');
    dirty = true;
  }

  function doUndo() {
    if (S.undo <= 0 || !S.history.length || S.phase !== 'play') return;
    var id = S.history.pop();
    var car = null, i;
    for (i = 0; i < S.cars.length; i++) if (S.cars[i].id === id) { car = S.cars[i]; break; }
    if (!car) { S.history.length = 0; updateHud(); return; }
    car.state = 'parked';
    car.leave = null;
    car.bump = null;
    S.left++;
    S.undo--;
    updateHud();
    if (global.COSfx) COSfx.soft();
    toast('방금 나간 차를 다시 불러왔어요');
    dirty = true;
  }

  function toggleSound() {
    var muted = !COSfx.isMuted();
    COSfx.setMuted(muted);
    COStore.saveSettings({ muted: muted });
    btnSound.classList.toggle('muted', muted);
    btnSound.setAttribute('aria-pressed', String(!muted));
  }

  /* ------------------------------------------------------------- 클리어 */
  function showClear() {
    var stars = S.bumps === 0 ? 3 : (S.bumps <= 2 ? 2 : 1);
    var save = COStore.get();
    var m = COStore.mode(S.mode);
    var prev = m.cleared[String(S.n)];
    if (!prev || prev.stars < stars) m.cleared[String(S.n)] = { stars: stars, bumps: S.bumps };
    m.unlocked = Math.min(total(), Math.max(m.unlocked, S.n + 1));
    m.current = Math.min(total(), S.n + 1);
    save.mode = S.mode;
    COStore.save(save);

    // 🏆 랭킹 (ranking.js) — car-out
    try {
      if (window.PlayRanking) {
        PlayRanking.result('car-out', COStore.totalCleared(), { into: clearScrim.querySelector('.clear-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

    elClearStars.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      var s = document.createElement('i');
      if (i < stars) s.className = 'on';
      elClearStars.appendChild(s);
    }
    var md = modeOf(S.mode);
    var nm = nextMode(S.mode);
    var modeEnd = S.n >= total();
    if (modeEnd) {
      elClearPraise.textContent = nm ? (md.name + ' 모드 100판을 다 비웠어요! 다음은 ' + nm.name + ' 모드예요.')
                                     : '네 모드 400판을 모두 비웠어요. 최고예요!';
    } else {
      elClearPraise.textContent = S.bumps === 0 ? '한 대도 안 부딪히고 다 빼냈어요!'
        : (S.bumps <= 2 ? '거의 완벽했어요' : '끝까지 비웠어요');
    }
    if (elClearEyebrow) elClearEyebrow.textContent = modeEnd ? (nm ? 'MODE CLEAR' : 'ALL CLEAR') : 'PARKING CLEAR';
    elClearRecord.textContent = md.name + ' ' + S.n + '판 · 부딪힘 ' + S.bumps + '번 · 차 ' + S.stage.cars.length + '대 모두 탈출';
    var chBtn = clearScrim.querySelector('[data-challenge]');
    if (chBtn) {
      chBtn.setAttribute('data-challenge-text',
        '주차장 탈출 ' + md.name + ' ' + S.n + '판 · 별 ' + stars + '개 클리어! 차 ' + S.stage.cars.length +
        '대 모두 탈출, 부딪힘 ' + S.bumps + '번. 내 기록 이길 수 있어?');
    }
    btnNext.textContent = modeEnd ? (nm ? nm.name + ' 모드로' : '처음 판부터') : '다음 스테이지';
    clearScrim.hidden = false;
    renderSheet();
    if (global.COSfx) COSfx.clear();
    announce(md.name + ' 스테이지 ' + S.n + ' 완료');
  }

  function hideClear() { if (clearScrim) clearScrim.hidden = true; }

  /* ------------------------------------------------------------- 목록 시트
     위쪽에 네 모드 탭, 아래에 그 모드의 1~100판. 모드마다 1판은 처음부터
     열려 있고, 앞 판을 깨면 그 모드의 다음 판이 열린다. */
  var sheetMode = 'easy';

  function buildSheetTabs() {
    if (!elSheetTabs || elSheetTabs.childElementCount) return;
    var list = modeList();
    elSheetTabs.innerHTML = '';
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chapter-btn';
      b.dataset.mode = m.id;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', 'false');
      b.innerHTML = '<i class="mode-dot" style="background:' + m.dot + '"></i>' +
        '<span class="mode-name">' + m.name + '</span>';
      elSheetTabs.appendChild(b);
    }
  }

  function selectSheetMode(id) {
    sheetMode = id;
    renderSheet();
    if (elStageList) elStageList.scrollTop = 0;
    /* 아직 그 모드 파일을 안 받았으면 받아서 차 수·잠금을 채운다 */
    ensureModeData(id, function () {
      if (sheetMode === id) renderSheet();
    });
  }

  function renderSheet() {
    if (!elStageList) return;
    buildSheetTabs();
    if (modeIndex(sheetMode) < 0 || !modeOf(sheetMode)) sheetMode = S.mode;
    var m = COStore.mode(sheetMode);
    var md = modeOf(sheetMode);
    var html = '';
    for (var n = 1; n <= total(); n++) {
      var meta = metaFor(sheetMode, n);
      var done = !!m.cleared[String(n)];
      var locked = n > m.unlocked;
      var cls = 'stage-btn' + (done ? ' cleared' : '') + (locked ? ' locked' : '') +
        (n === S.n && sheetMode === S.mode ? ' current' : '');
      html += '<button class="' + cls + '" data-stage="' + n + '" data-mode="' + sheetMode + '" type="button"' +
        (locked ? ' disabled' : '') +
        ' aria-label="' + md.name + ' ' + n + '판' + (locked ? ' (잠김)' : (done ? ' (클리어)' : '')) + '">' +
        '<span class="n">' + n + '</span>' +
        '<span class="c">' + (meta.cars || 0) + '대</span>' +
        (done ? '<span class="check" aria-hidden="true">✓</span>' : '') +
        '</button>';
    }
    elStageList.innerHTML = '<div class="stage-grid">' + html + '</div>';
    if (elClearCount) elClearCount.textContent = String(COStore.clearedCount(sheetMode));
    if (elSheetTotal) elSheetTotal.textContent = '/ ' + total();
    if (elSheetTabs) {
      var btns = elSheetTabs.querySelectorAll('.chapter-btn');
      for (var i = 0; i < btns.length; i++) {
        btns[i].setAttribute('aria-selected', btns[i].dataset.mode === sheetMode ? 'true' : 'false');
      }
    }
  }

  function openSheet() {
    sheetMode = S.mode;
    renderSheet();
    sheetScrim.hidden = false;
    sheet.hidden = false;
    var cur = elStageList && elStageList.querySelector('.current');
    if (cur) setTimeout(function () { cur.scrollIntoView({ block: 'center' }); }, 30);
  }
  function closeSheet() {
    sheetScrim.hidden = true;
    sheet.hidden = true;
  }

  /* ------------------------------------------------------------- 시작 */
  function bind() {
    cv.addEventListener('pointerdown', onPointerDown);
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    btnList.addEventListener('click', openSheet);
    if (elModeBtn) elModeBtn.addEventListener('click', openSheet);
    btnCloseSheet.addEventListener('click', closeSheet);
    sheetScrim.addEventListener('click', closeSheet);

    btnHint.addEventListener('click', doHint);
    btnUndo.addEventListener('click', doUndo);
    btnRestart.addEventListener('click', restart);
    btnSound.addEventListener('click', toggleSound);

    if (elSheetTabs) {
      elSheetTabs.addEventListener('click', function (e) {
        var tab = e.target.closest('[data-mode]');
        if (!tab) return;
        if (global.COSfx) COSfx.soft();
        selectSheetMode(tab.getAttribute('data-mode'));
      });
    }

    elStageList.addEventListener('click', function (e) {
      var b = e.target.closest('[data-stage]');
      if (!b || b.disabled) return;
      var n = parseInt(b.getAttribute('data-stage'), 10);
      var mode = b.getAttribute('data-mode') || S.mode;
      if (!isFinite(n)) return;
      closeSheet();
      if (n === S.n && mode === S.mode && S.phase === 'play') return;
      if (global.COSfx) COSfx.soft();
      loadStage(n, mode);
    });

    btnClearAgain.addEventListener('click', function () { hideClear(); loadStage(S.n); });
    btnClearList.addEventListener('click', function () { hideClear(); openSheet(); });
    btnNext.addEventListener('click', function () {
      hideClear();
      if (S.n >= total()) {
        var nm = nextMode(S.mode);
        loadStage(1, nm ? nm.id : modeList()[0].id);
      } else {
        loadStage(S.n + 1);
      }
    });

    global.addEventListener('resize', function () { layout(); });
    global.addEventListener('orientationchange', function () {
      setTimeout(layout, 180);
      setTimeout(layout, 520);
    });
    global.addEventListener('pageshow', function () { layout(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') { layout(); dirty = true; }
      else COStore.flush();
    });
    global.addEventListener('pagehide', function () { COStore.flush(); });

    /* 캔버스가 찌그러지지 않게 가끔 스스로 확인 (안드로이드 복귀 대비) */
    var lastW = 0, lastH = 0, lastDpr = 0;
    setInterval(function () {
      var r = wrap.getBoundingClientRect();
      var d = Math.min(global.devicePixelRatio || 1, 3);
      if (Math.abs(r.width - lastW) > 1 || Math.abs(r.height - lastH) > 1 || d !== lastDpr) {
        lastW = r.width; lastH = r.height; lastDpr = d;
        layout();
      }
    }, 700);
  }

  function boot() {
    cv = $('board');
    wrap = $('stageWrap');
    ctx = cv.getContext('2d');

    elStage = $('hudStage'); elTotal = $('hudTotal');
    elLeft = $('hudLeft'); elBump = $('hudBump'); elBumpWrap = $('hudBumpWrap');
    elModeBtn = $('btnMode'); elModeName = $('modeName'); elModeDot = $('modeDot'); elNote = $('hudNote');
    elTip = $('boardTip'); elToast = $('toast'); elLive = $('live'); elPill = $('microPill');
    btnList = $('btnList'); btnHint = $('btnHint'); btnUndo = $('btnUndo');
    btnRestart = $('btnRestart'); btnSound = $('btnSound');
    elHintCount = $('hintCount'); elUndoCount = $('undoCount');
    sheetScrim = $('sheetScrim'); sheet = $('stageSheet'); elStageList = $('stageList');
    elClearCount = $('clearCount'); elSheetTotal = $('sheetTotal'); elSheetTabs = $('modeStrip');
    elClearEyebrow = $('clearEyebrow'); btnCloseSheet = $('btnCloseSheet');
    clearScrim = $('clearScrim'); elClearStars = $('clearStars');
    elClearPraise = $('clearPraise'); elClearRecord = $('clearRecord');
    btnNext = $('btnNext'); btnClearAgain = $('btnClearAgain'); btnClearList = $('btnClearList');

    var st = COStore.settings();
    COSfx.setMuted(!!st.muted);
    btnSound.classList.toggle('muted', !!st.muted);
    btnSound.setAttribute('aria-pressed', String(!st.muted));

    COStore.init().then(function (save) {
      bind();
      var modeId = modeOf(save.mode || 'easy').id;
      loadStage(COStore.mode(modeId).current || 1, modeId);
      layout();
      rafId = requestAnimationFrame(loop);
    }).catch(function () {
      bind();
      loadStage(1, 'easy');
      layout();
      rafId = requestAnimationFrame(loop);
    });

    /* QA·디버그용 */
    global.CODebug = {
      state: function () {
        return {
          n: S.n, left: S.left, bumps: S.bumps, hints: S.hints, undo: S.undo,
          phase: S.phase, cars: S.cars.length, w: gw, h: gh, cell: cell,
          scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth
        };
      },
      free: function () {
        return freeCars().map(function (c) { return c.id; });
      },
      cars: function () {
        return S.cars.map(function (c) {
          return { id: c.id, r: c.r, c: c.c, len: c.len, dir: c.dir, state: c.state };
        });
      },
      center: function (id) {
        var car = null;
        for (var i = 0; i < S.cars.length; i++) if (S.cars[i].id === id) car = S.cars[i];
        if (!car) return null;
        var ctr = carCenter(car);
        var rect = cv.getBoundingClientRect();
        return { x: rect.left + ctr.x, y: rect.top + ctr.y };
      },
      cellCenter: function (r, c) {
        var rect = cv.getBoundingClientRect();
        return { x: rect.left + px(c), y: rect.top + py(r) };
      },
      tap: function (id) {
        var p = global.CODebug.center(id);
        if (!p) return false;
        tapAt(p.x - cv.getBoundingClientRect().left, p.y - cv.getBoundingClientRect().top);
        return true;
      },
      load: function (n, mode) { loadStage(n, mode); },
      mode: function () { return S.mode; },
      modeProgress: function (id) { return COStore.mode(id); },
      modes: function () { return modeList().map(function (m) { return m.id + ':' + m.name; }); },
      restart: restart,
      hint: doHint,
      undo: doUndo,
      stage: function () { return S.stage; }
    };
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);

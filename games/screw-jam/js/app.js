/* =====================================================================
   SCREW JAM — 나사 풀기 퍼즐 · 게임 화면 (app.js)
   ---------------------------------------------------------------------
   규칙 (tools/sj_rules.py 와 같은 규칙)
     · 상자 2개가 열리고 한 상자에 3칸. 나사를 누르면 같은 색 상자로,
       없으면 아래 임시 구멍(5칸)으로.
     · 상자가 3칸 차면 닫히고 다음 상자가 열린다. 그때 임시 구멍에 있던
       같은 색 나사가 저절로 올라간다.
     · 한 판을 잡은 나사가 모두 빠지면 판이 아래로 떨어져 사라진다.
     · 임시 구멍이 꽉 찼는데 열린 상자에 넣을 나사가 없으면 실패.

   그리기
     · #board — 판(아크릴)과 나사. 판마다 미리 구워 둔 스프라이트를 그린다.
     · #fx   — 상자로/임시 구멍으로 날아가는 나사, 드릴 부스러기, 반짝임.
   ===================================================================== */
(function () {
  'use strict';

  var D = null;              // 지금 모드의 판 데이터 (js/stages-<모드>.js)
  var MODES = [
    { id: 'easy', name: '쉬움', accent: '#3FA96B' },
    { id: 'normal', name: '노멀', accent: '#D9A21B' },
    { id: 'hard', name: '하드', accent: '#E07A2E' },
    { id: 'hell', name: '헬', accent: '#D2453C' }
  ];
  var TOTAL = 100;
  var DATA_V = '20261215f';
  var DATA = window.SJ_STAGES || {};
  var DATA_LOADING = {};
  var BOX_SLOTS = 3;
  var ACTIVE_BOXES = 2;
  var TEMP_SLOTS = 5;
  var PAD = 27;            // 판이 칸 바깥으로 삐져나오는 여백 (sj_rules.PAD)
  var COVER_INSET = 10;    // 이만큼 안쪽이어야 '가린다'
  var TAU = Math.PI * 2;

  var SAVE_KEY = 'sj.save.v2';
  var SAVE_OLD = 'sj.save.v1';
  var SOUND_KEY = 'sj.sound.v1';

  /* 판 색 — 층마다 다른 파스텔 아크릴 */
  var PLATE_TINTS = ['#d3e8f7', '#d6efe0', '#fbe0cf', '#e5ddf8', '#f8eecb'];

  var ui = {
    board: null, ctx: null, fx: null, fctx: null,
    dpr: 1, cssW: 0, cssH: 0, sc: 1, ox: 0, oy: 0,
    raf: 0, dirty: true, lastT: 0
  };

  var S = null;
  var el = {};
  var toastTimer = 0;
  var tipTimer = 0;

  /* ================================================================ 준비 */

  function $(id) { return document.getElementById(id); }

  function boot() {
    el.app = $('app');
    el.stageWrap = $('stageWrap');
    el.board = $('board');
    el.fx = $('fx');
    el.boxEls = [$('box0'), $('box1')];
    el.boxNext = $('boxNext');
    el.tempHoles = $('tempHoles');
    el.holeEls = Array.prototype.slice.call(el.tempHoles.querySelectorAll('.hole'));
    el.toast = $('toast');
    el.live = $('live');

    ui.board = el.board;
    ui.ctx = el.board.getContext('2d');
    ui.fx = el.fx;
    ui.fctx = el.fx.getContext('2d');

    bindUI();
    try { if (localStorage.getItem(SOUND_KEY) === '0') SJSfx.setMuted(true); } catch (e) {}

    var save = loadSave();
    var mi = modeIndex(save.mode);
    var modeId = MODES[mi].id;
    var m = save.modes[modeId];
    layout();
    ensureModeData(modeId, function () {
      startStage(modeId, Math.min(m.current || 1, TOTAL), true);
      /* 다른 모드 판 파일은 잠잠할 때 미리 받아 둔다 (모드 바꿀 때 바로 뜨도록) */
      setTimeout(function () {
        MODES.forEach(function (mm) {
          if (!hasModeData(mm.id)) ensureModeData(mm.id, function () {});
        });
      }, 1500);
    });

    window.addEventListener('resize', layout);
    window.addEventListener('orientationchange', function () { setTimeout(layout, 120); });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', layout);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) layout(); });
    window.addEventListener('pageshow', layout);
  }

  /* ---------------------------------------------------------------- 모드 */
  function modeIndex(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return i;
    return 0;
  }

  function modeInfo(id) { return MODES[modeIndex(id)]; }

  function hasModeData(id) {
    return !!(DATA[id] && DATA[id].stages && DATA[id].stages.length);
  }

  function ensureModeData(id, cb) {
    if (hasModeData(id)) { cb(); return; }
    if (DATA_LOADING[id]) { DATA_LOADING[id].push(cb); return; }
    DATA_LOADING[id] = [cb];
    var sc = document.createElement('script');
    sc.src = 'js/stages-' + id + '.js?v=' + DATA_V;
    sc.async = true;
    sc.onload = sc.onerror = function () {
      var list = DATA_LOADING[id] || [];
      DATA_LOADING[id] = null;
      for (var i = 0; i < list.length; i++) list[i]();
    };
    document.head.appendChild(sc);
  }

  function blankMode() {
    return { unlocked: 1, current: 1, cleared: [] };
  }

  function loadSave() {
    var out = { v: 2, mode: 'easy', modes: {}, legacy: null, plays: 0 };
    MODES.forEach(function (m) { out.modes[m.id] = blankMode(); });
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && typeof s === 'object' && s.modes) {
          MODES.forEach(function (m) {
            var src = s.modes[m.id];
            if (!src) return;
            var dst = out.modes[m.id];
            dst.unlocked = Math.max(1, Math.min(TOTAL, src.unlocked || 1));
            dst.current = Math.max(1, Math.min(TOTAL, src.current || 1));
            if (Array.isArray(src.cleared)) {
              dst.cleared = src.cleared.filter(function (n) { return n >= 1 && n <= TOTAL; });
            }
          });
          if (s.mode && modeIndex(s.mode) >= 0) out.mode = s.mode;
          out.plays = s.plays || 0;
          return out;
        }
      }
      /* 예전 저장(8스테이지)은 모양이 달라 이어 쓰지 않는다 — 보관만 해 둔다 */
      var old = localStorage.getItem(SAVE_OLD);
      if (old) out.legacy = JSON.parse(old);
    } catch (e) {}
    return out;
  }

  function saveSave(s) {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(s)); } catch (e) {}
  }

  /* ================================================================ 스테이지 */

  function startStage(modeId, n, first) {
    modeId = MODES[modeIndex(modeId)].id;
    if (!hasModeData(modeId)) {
      ensureModeData(modeId, function () { startStage(modeId, n, first); });
      return;
    }
    D = DATA[modeId];
    n = Math.max(1, Math.min(D.stages.length, n || 1));
    var idx = n - 1;
    var st = D.stages[idx];
    S = {
      mode: modeId,
      idx: idx,
      data: st,
      plates: st.plates.map(function (p, i) {
        var pl = {
          i: i, layer: p.layer, shape: p.shape,
          parts: p.parts || null, circle: p.circle || null,
          bbox: plateBBox(p), fallen: false, fall: null, sprite: null
        };
        return pl;
      }),
      screws: st.screws.map(function (a, i) {
        return { i: i, x: cellX(a[0]), y: cellX(a[1]), color: a[2], plate: a[3], taken: false, cover: [] };
      }),
      boxes: st.queue.map(function (c) { return { color: c, filled: 0, landed: 0 }; }),
      temp: [null, null, null, null, null],
      moves: 0,
      autoMoved: 0,
      status: 'play',
      undoLeft: 3,
      undoStack: [],
      flyers: [],
      sparks: [],
      shards: [],
      t0: performance.now()
    };
    /* 이 나사를 가릴 수 있는 위층 판 */
    S.screws.forEach(function (sc) {
      var lay = S.plates[sc.plate].layer;
      S.plates.forEach(function (pl) {
        if (pl.layer > lay && plateContains(pl, sc.x, sc.y, COVER_INSET)) sc.cover.push(pl.i);
      });
    });
    S.plates.forEach(function (pl) { pl.sprite = null; });
    el.tip = $('stageTip');
    if (el.tip) {
      el.tip.textContent = st.tip || '';
      el.tip.classList.remove('is-gone');
      clearTimeout(tipTimer);
      tipTimer = setTimeout(function () { el.tip.classList.add('is-gone'); }, 5200);
    }
    hideOverlays();
    ui.cssW = -1;          /* 판 구성이 바뀌었으니 배율을 다시 잰다 */
    layout();
    syncAll();
    /* 하던 곳을 기억한다 — 모드와 스테이지 번호만 (해금은 클리어로만 열린다) */
    var sv = loadSave();
    sv.mode = modeId;
    sv.modes[modeId].current = n;
    saveSave(sv);
    if (!first) announce('스테이지 ' + st.n + ' 시작');
  }

  function restartStage() {
    startStage(S.mode, S.data.n);
  }

  /* ================================================================ 기하 */

  function cellX(v) { return D.origin + D.cell * v; }

  function partRect(part) {
    return {
      x0: cellX(part[0]) - PAD, y0: cellX(part[1]) - PAD,
      x1: cellX(part[2]) + PAD, y1: cellX(part[3]) + PAD
    };
  }

  function plateBBox(p) {
    if (p.circle) {
      var cx = cellX(p.circle[0]), cy = cellX(p.circle[1]), r = p.circle[2];
      return { x: cx - r, y: cy - r, w: r * 2, h: r * 2 };
    }
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    p.parts.forEach(function (part) {
      var r = partRect(part);
      x0 = Math.min(x0, r.x0); y0 = Math.min(y0, r.y0);
      x1 = Math.max(x1, r.x1); y1 = Math.max(y1, r.y1);
    });
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }

  function plateContains(pl, x, y, inset) {
    inset = inset == null ? COVER_INSET : inset;
    if (pl.circle) {
      var cx = cellX(pl.circle[0]), cy = cellX(pl.circle[1]), r = pl.circle[2] - inset;
      var dx = x - cx, dy = y - cy;
      return dx * dx + dy * dy <= r * r;
    }
    for (var k = 0; k < pl.parts.length; k++) {
      var r = partRect(pl.parts[k]);
      if (x >= r.x0 + inset && x <= r.x1 - inset && y >= r.y0 + inset && y <= r.y1 - inset) return true;
    }
    return false;
  }

  /* 판 전체를 감싸는 장면 사각형 — 스테이지마다 화면에 꽉 차게 맞춘다 */
  function sceneBounds() {
    if (!S || !D) return { x: 0, y: 0, w: 410, h: 410 };
    var x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    S.plates.forEach(function (pl) {
      x0 = Math.min(x0, pl.bbox.x); y0 = Math.min(y0, pl.bbox.y);
      x1 = Math.max(x1, pl.bbox.x + pl.bbox.w); y1 = Math.max(y1, pl.bbox.y + pl.bbox.h);
    });
    var mx = 16, mt = 14, mb = 30;
    return { x: x0 - mx, y: y0 - mt, w: (x1 - x0) + mx * 2, h: (y1 - y0) + mt + mb };
  }

  /* ================================================================ 레이아웃 */

  function layout() {
    var r = el.stageWrap.getBoundingClientRect();
    var w = Math.max(120, Math.round(r.width));
    var h = Math.max(120, Math.round(r.height));
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    if (w === ui.cssW && h === ui.cssH && dpr === ui.dpr && ui.ctx) { requestRender(); return; }
    ui.cssW = w; ui.cssH = h; ui.dpr = dpr;
    var b = sceneBounds();
    ui.scene = b;
    ui.sc = Math.min(w / b.w, h / b.h);
    /* 판이 적은 스테이지에서 나사가 너무 커지지 않게 상한을 둔다 */
    ui.sc = Math.min(ui.sc, (w / (D ? D.board : 410)) * 1.34);
    ui.ox = (w - b.w * ui.sc) / 2 - b.x * ui.sc;
    ui.oy = (h - b.h * ui.sc) / 2 - b.y * ui.sc;

    [el.board, el.fx].forEach(function (cv) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
      cv.style.width = w + 'px';
      cv.style.height = h + 'px';
    });
    /* #fx 는 화면 전체 — 판 좌표가 아니라 화면 좌표로 그린다 */
    el.fx.width = Math.round(window.innerWidth * dpr);
    el.fx.height = Math.round(window.innerHeight * dpr);
    el.fx.style.width = window.innerWidth + 'px';
    el.fx.style.height = window.innerHeight + 'px';

    if (S) {
      S.plates.forEach(function (pl) { pl.sprite = null; });
    }
    requestRender();
  }

  /* ================================================================ 판 그림 */

  function roundRectPath(g, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r);
    g.lineTo(x, y + r);
    g.quadraticCurveTo(x, y, x + r, y);
    g.closePath();
  }

  function platePath(pl) {
    var p = new Path2D();
    if (pl.circle) {
      p.arc(cellX(pl.circle[0]), cellX(pl.circle[1]), pl.circle[2], 0, TAU);
    } else {
      pl.parts.forEach(function (part) {
        var r = partRect(part);
        roundRectPath(p, r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0, 15);
      });
    }
    return p;
  }

  function tintOf(layer) { return PLATE_TINTS[layer % PLATE_TINTS.length]; }

  function hexToRgb(h) {
    h = h.replace('#', '');
    return [parseInt(h.substr(0, 2), 16), parseInt(h.substr(2, 2), 16), parseInt(h.substr(4, 2), 16)];
  }
  function rgba(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }
  function mixWhite(hex, t) {
    var c = hexToRgb(hex);
    return 'rgb(' + Math.round(c[0] + (255 - c[0]) * t) + ',' +
      Math.round(c[1] + (255 - c[1]) * t) + ',' + Math.round(c[2] + (255 - c[2]) * t) + ')';
  }
  function shade(hex, t) {
    var c = hexToRgb(hex);
    var f = t < 0 ? 0 : 255, k = Math.abs(t);
    return 'rgb(' + Math.round(c[0] + (f - c[0]) * k) + ',' +
      Math.round(c[1] + (f - c[1]) * k) + ',' + Math.round(c[2] + (f - c[2]) * k) + ')';
  }

  /* 판 하나를 미리 그려 둔다 — 그림자·아크릴 결·나사 구멍까지 */
  function buildPlateSprite(pl) {
    var bb = pl.bbox;
    var pad = 22;
    var ss = ui.dpr * ui.sc;
    var w = bb.w + pad * 2, h = bb.h + pad * 2;
    var cv = document.createElement('canvas');
    cv.width = Math.max(2, Math.ceil(w * ss));
    cv.height = Math.max(2, Math.ceil(h * ss));
    var g = cv.getContext('2d');
    g.scale(ss, ss);
    g.translate(pad - bb.x, pad - bb.y);

    var path = platePath(pl);
    var tint = tintOf(pl.layer);

    /* 바닥 그림자 */
    g.save();
    g.shadowColor = 'rgba(74, 58, 40, .26)';
    g.shadowBlur = 14 * ss / ss + 6;
    g.shadowOffsetY = 5;
    g.fillStyle = rgba(tint, .92);
    g.fill(path);
    g.restore();

    g.save();
    g.clip(path);

    /* 아크릴 결 — 위는 밝고 아래는 살짝 가라앉는다 */
    var grd = g.createLinearGradient(0, bb.y, 0, bb.y + bb.h);
    grd.addColorStop(0, 'rgba(255,255,255,.72)');
    grd.addColorStop(.38, 'rgba(255,255,255,.20)');
    grd.addColorStop(.72, 'rgba(255,255,255,.02)');
    grd.addColorStop(1, 'rgba(86,68,48,.13)');
    g.fillStyle = grd;
    g.fillRect(bb.x - 4, bb.y - 4, bb.w + 8, bb.h + 8);

    /* 비스듬한 빛 한 줄 */
    var sheen = g.createLinearGradient(bb.x, bb.y + bb.h, bb.x + bb.w, bb.y);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(.46, 'rgba(255,255,255,0)');
    sheen.addColorStop(.52, 'rgba(255,255,255,.34)');
    sheen.addColorStop(.58, 'rgba(255,255,255,0)');
    g.fillStyle = sheen;
    g.fillRect(bb.x - 4, bb.y - 4, bb.w + 8, bb.h + 8);

    /* 나사 구멍 — 나사가 빠지면 이 자리가 보인다 */
    S.screws.forEach(function (sc) {
      if (sc.plate !== pl.i) return;
      g.beginPath();
      g.arc(sc.x, sc.y, 16.4, 0, TAU);
      g.fillStyle = 'rgba(84, 68, 50, .17)';
      g.fill();
      g.lineWidth = 2.6;
      g.strokeStyle = 'rgba(255, 255, 255, .72)';
      g.stroke();
      g.beginPath();
      g.arc(sc.x, sc.y - 1.2, 15.4, Math.PI * 1.06, Math.PI * 1.86);
      g.lineWidth = 2.2;
      g.strokeStyle = 'rgba(76, 60, 44, .13)';
      g.stroke();
    });

    /* 가장자리 — 안쪽으로 한 겹 밝은 테 (유리 두께 느낌) */
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(255,255,255,.34)';
    g.stroke(path);
    g.restore();

    return { cv: cv, w: w, h: h, pad: pad };
  }

  /* ================================================================ 그리기 */

  function requestRender() {
    ui.dirty = true;
    if (!ui.raf) ui.raf = requestAnimationFrame(frame);
  }

  function frame(now) {
    ui.raf = 0;
    var dt = Math.min(0.05, (now - (ui.lastT || now)) / 1000);
    ui.lastT = now;
    var busy = stepAnimations(dt, now);
    drawBoard(now);
    drawFx(now);
    if (busy || ui.dirty) {
      ui.dirty = false;
      ui.raf = requestAnimationFrame(frame);
    }
  }

  function drawBoard(now) {
    if (!S) return;
    var g = ui.ctx;
    g.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    g.clearRect(0, 0, ui.cssW, ui.cssH);
    g.save();
    g.translate(ui.ox, ui.oy);
    g.scale(ui.sc, ui.sc);

    /* 판 바탕 */
    var bx = ui.scene || { x: 0, y: 0, w: D.board, h: D.board };
    var bg = g.createLinearGradient(0, bx.y, 0, bx.y + bx.h);
    bg.addColorStop(0, '#fffdf9');
    bg.addColorStop(1, '#f7f0e2');
    g.beginPath();
    roundRectPath(g, bx.x, bx.y, bx.w, bx.h, 24);
    g.fillStyle = bg;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = 'rgba(120, 100, 76, .13)';
    g.stroke();

    /* 은은한 점 격자 */
    g.fillStyle = 'rgba(120, 100, 76, .11)';
    for (var yy = bx.y + 26; yy < bx.y + bx.h - 12; yy += 42) {
      for (var xx = bx.x + 26; xx < bx.x + bx.w - 12; xx += 42) {
        g.beginPath();
        g.arc(xx, yy, 1.05, 0, TAU);
        g.fill();
      }
    }

    var maxLayer = 0;
    S.plates.forEach(function (pl) { maxLayer = Math.max(maxLayer, pl.layer); });

    for (var L = 0; L <= maxLayer; L++) {
      S.plates.forEach(function (pl) {
        if (pl.layer !== L) return;
        if (pl.fallen) return;
        if (!pl.sprite) pl.sprite = buildPlateSprite(pl);
        var sp = pl.sprite;
        var fallY = pl.fall ? pl.fall.y : 0;
        var rot = pl.fall ? pl.fall.rot : 0;
        var alpha = 1;
        if (pl.fall) {
          var p = Math.min(1, fallY / ((ui.scene ? ui.scene.h : D.board) * 0.8));
          alpha = p < 0.55 ? 1 : Math.max(0, 1 - (p - 0.55) / 0.45);
        }
        g.save();
        g.globalAlpha = alpha;
        var cxp = pl.bbox.x + pl.bbox.w / 2, cyp = pl.bbox.y + pl.bbox.h / 2;
        g.translate(cxp, cyp + fallY);
        if (rot) g.rotate(rot);
        g.translate(-cxp, -cyp);
        g.drawImage(sp.cv, pl.bbox.x - sp.pad, pl.bbox.y - sp.pad, sp.w, sp.h);
        g.restore();
      });

      /* 이 층 나사 — 위층 판에 자연히 가려진다 */
      S.screws.forEach(function (sc) {
        if (sc.taken) return;
        if (S.plates[sc.plate].layer !== L) return;
        drawScrew(g, sc.x, sc.y, D.colors[sc.color], 13.4, 0, 1);
      });
    }

    g.restore();
  }

  /* 나사 하나 — 머리(색) + 금속 테 + 십자 홈 */
  function drawScrew(g, x, y, color, r, rot, alpha) {
    g.save();
    g.globalAlpha = alpha == null ? 1 : alpha;
    if (rot) { g.translate(x, y); g.rotate(rot); g.translate(-x, -y); }

    /* 바닥 그림자 */
    g.beginPath();
    g.arc(x, y + 1.6, r + 1.4, 0, TAU);
    g.fillStyle = 'rgba(64, 50, 36, .18)';
    g.fill();

    /* 금속 테 */
    var rim = g.createLinearGradient(x - r, y - r, x + r, y + r);
    rim.addColorStop(0, 'rgba(255,255,255,.95)');
    rim.addColorStop(.5, 'rgba(196,186,172,.95)');
    rim.addColorStop(1, 'rgba(144,130,112,.95)');
    g.beginPath();
    g.arc(x, y, r + 2.1, 0, TAU);
    g.fillStyle = rim;
    g.fill();

    /* 머리 */
    var head = g.createRadialGradient(x - r * .34, y - r * .42, r * .12, x, y, r * 1.02);
    head.addColorStop(0, mixWhite(color, .52));
    head.addColorStop(.52, color);
    head.addColorStop(1, shade(color, -.24));
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fillStyle = head;
    g.fill();

    /* 십자 홈 */
    var w = r * .26, l = r * 1.22;
    g.beginPath();
    roundRectPath(g, x - l / 2, y - w / 2, l, w, w / 2);
    roundRectPath(g, x - w / 2, y - l / 2, w, l, w / 2);
    g.fillStyle = 'rgba(38, 28, 18, .30)';
    g.fill();
    g.beginPath();
    roundRectPath(g, x - l / 2 + .8, y - w / 2 - .9, l, w, w / 2);
    g.fillStyle = 'rgba(255,255,255,.22)';
    g.fill();

    /* 반사광 */
    g.beginPath();
    g.ellipse(x - r * .33, y - r * .44, r * .30, r * .18, -0.55, 0, TAU);
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.fill();

    g.restore();
  }

  /* ================================================================ 애니메이션 */

  function stepAnimations(dt, now) {
    if (!S) return false;
    var busy = false;

    /* 판 낙하 */
    S.plates.forEach(function (pl) {
      if (!pl.fall) return;
      busy = true;
      pl.fall.vy += 2500 * dt;
      pl.fall.y += pl.fall.vy * dt;
      pl.fall.rot += pl.fall.vr * dt;
      if (pl.fall.y > (ui.scene ? ui.scene.h : D.board) * 1.1) {
        pl.fall = null;
        pl.fallen = true;
      }
    });

    /* 나사 비행 */
    for (var i = S.flyers.length - 1; i >= 0; i--) {
      var f = S.flyers[i];
      f.t += dt * 1000 / f.dur;
      if (f.t >= 1) {
        S.flyers.splice(i, 1);
        if (f.onLand) f.onLand();
        busy = true;
        continue;
      }
      busy = true;
    }

    /* 반짝임 */
    for (var j = S.sparks.length - 1; j >= 0; j--) {
      S.sparks[j].t += dt * 1000 / S.sparks[j].dur;
      if (S.sparks[j].t >= 1) S.sparks.splice(j, 1);
      else busy = true;
    }

    /* 드릴 부스러기 */
    for (var k = S.shards.length - 1; k >= 0; k--) {
      var sh = S.shards[k];
      sh.t += dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.vy += 900 * dt;
      if (sh.t > sh.dur) S.shards.splice(k, 1);
      else busy = true;
    }

    return busy;
  }

  function drawFx(now) {
    if (!S) return;
    var g = ui.fctx;
    g.setTransform(ui.dpr, 0, 0, ui.dpr, 0, 0);
    g.clearRect(0, 0, window.innerWidth, window.innerHeight);

    /* 부스러기 */
    S.shards.forEach(function (sh) {
      var a = 1 - sh.t / sh.dur;
      g.globalAlpha = Math.max(0, a);
      g.beginPath();
      g.arc(sh.x, sh.y, sh.r, 0, TAU);
      g.fillStyle = sh.color;
      g.fill();
    });
    g.globalAlpha = 1;

    /* 날아가는 나사 */
    S.flyers.forEach(function (f) {
      var p = f.t < 0.5 ? 2 * f.t * f.t : 1 - Math.pow(-2 * f.t + 2, 2) / 2;
      var cx = (f.x0 + f.x1) / 2;
      var cy = Math.min(f.y0, f.y1) - Math.abs(f.x1 - f.x0) * 0.16 - 42;
      var x = (1 - p) * (1 - p) * f.x0 + 2 * (1 - p) * p * cx + p * p * f.x1;
      var y = (1 - p) * (1 - p) * f.y0 + 2 * (1 - p) * p * cy + p * p * f.y1;
      var r = 13.4 * (ui.sc || 1) * (1 - 0.34 * p);
      drawScrew(g, x, y, f.color, r, p * 1.4, 1);
      /* 궤적 반짝임 */
      g.globalAlpha = (1 - p) * 0.5;
      g.beginPath();
      g.arc(x, y, r * 2.1, 0, TAU);
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.fill();
      g.globalAlpha = 1;
    });

    /* 반짝임 링 */
    S.sparks.forEach(function (s) {
      var p = s.t;
      g.globalAlpha = Math.max(0, 1 - p);
      g.beginPath();
      g.arc(s.x, s.y, 6 + p * 22, 0, TAU);
      g.lineWidth = 2.4 * (1 - p);
      g.strokeStyle = s.color;
      g.stroke();
      g.beginPath();
      g.arc(s.x, s.y, 6 + p * 22, 0, TAU);
      g.lineWidth = 1;
      g.strokeStyle = 'rgba(255,255,255,.9)';
      g.stroke();
    });
    g.globalAlpha = 1;
  }

  /* ================================================================ 좌표 변환 */

  function toScreen(x, y) {
    var r = el.board.getBoundingClientRect();
    return {
      x: r.left + ui.ox + x * ui.sc,
      y: r.top + ui.oy + y * ui.sc
    };
  }

  function socketEl(box, slot) {
    var open = openBoxes();
    var ci = open.indexOf(box);
    if (ci < 0) ci = 0;
    var sockets = el.boxEls[ci].querySelectorAll('.socket');
    return sockets[Math.min(slot, sockets.length - 1)];
  }

  function holeRect(slot) {
    return el.holeEls[slot].getBoundingClientRect();
  }

  /* ================================================================ 규칙 */

  function openBoxes() {
    var out = [];
    for (var i = 0; i < S.boxes.length; i++) {
      if (S.boxes[i].filled < BOX_SLOTS) out.push(S.boxes[i]);
    }
    return out.slice(0, ACTIVE_BOXES);
  }

  function pickBox(color) {
    var open = openBoxes();
    for (var i = 0; i < open.length; i++) {
      if (open[i].color === color && open[i].filled < BOX_SLOTS) return open[i];
    }
    return null;
  }

  function freeTemp() {
    for (var i = 0; i < S.temp.length; i++) if (!S.temp[i]) return i;
    return -1;
  }

  function tempIndexOf(color) {
    for (var i = 0; i < S.temp.length; i++) if (S.temp[i] && S.temp[i].color === color) return i;
    return -1;
  }

  function isVisible(sc) {
    if (sc.taken) return false;
    /* 떨어지기 시작한 판은 이미 비켜 간 것으로 본다 — 손이 기다리지 않게 */
    for (var i = 0; i < sc.cover.length; i++) {
      var pl = S.plates[sc.cover[i]];
      if (!pl.fallen && !pl.fall) return false;
    }
    return true;
  }

  function visibleScrews() {
    return S.screws.filter(function (sc) { return isVisible(sc); });
  }

  function deadlocked() {
    if (freeTemp() >= 0) return false;
    var vis = visibleScrews();
    for (var i = 0; i < vis.length; i++) if (pickBox(vis[i].color)) return false;
    return true;
  }

  function done() {
    return S.screws.every(function (sc) { return sc.taken; });
  }

  /* ================================================================ 누르기 */

  function tapScrew(sc) {
    if (!S || S.status !== 'play') return false;
    if (!sc || sc.taken || !isVisible(sc)) return false;

    var box = pickBox(sc.color);
    var slot = -1;
    if (!box) {
      slot = freeTemp();
      if (slot < 0) {
        SJSfx.block();
        toast('임시 구멍이 꽉 찼어요 — 같은 색 상자가 열려야 해요');
        nudge(sc);
        checkFail();
        return false;
      }
    }

    pushUndo();
    var from = toScreen(sc.x, sc.y);
    sc.taken = true;
    S.moves++;

    if (box) {
      var cardIndex = openBoxes().indexOf(box);
      var sockEl = socketEl(box, box.filled);
      var rect = sockEl.getBoundingClientRect();
      var slotIndex = box.filled;
      box.filled++;
      SJSfx.drill();
      strike(sc, from);
      flyTo(from, rect, D.colors[sc.color], function () {
        SJSfx.seat();
        box.landed = Math.max(box.landed, slotIndex + 1);
        syncBoxes();
        popEl(sockEl);
      });
      if (box.filled >= BOX_SLOTS) closeBox(box, cardIndex);
    } else {
      var hrect = holeRect(slot);
      S.temp[slot] = { color: sc.color, arrived: false };
      SJSfx.drill();
      strike(sc, from);
      flyTo(from, hrect, D.colors[sc.color], function () {
        SJSfx.park();
        if (S.temp[slot]) S.temp[slot].arrived = true;
        syncTemp();
        popHole(slot);
      });
    }

    if (el.tip) el.tip.classList.add('is-gone');

    maybeFall(sc.plate);
    autoMove();
    syncAll();
    checkEnd();
    return true;
  }

  function maybeFall(plateIdx) {
    var pl = S.plates[plateIdx];
    if (!pl || pl.fallen || pl.fall) return;
    var mine = S.screws.filter(function (sc) { return sc.plate === plateIdx; });
    if (!mine.length) return;
    if (!mine.every(function (sc) { return sc.taken; })) return;
    pl.fall = { y: 0, vy: 70, rot: 0, vr: (Math.random() < 0.5 ? -1 : 1) * (0.22 + Math.random() * 0.2) };
    SJSfx.fall();
    /* 아래로 흩어지는 먼지 */
    var bb = pl.bbox;
    for (var i = 0; i < 8; i++) {
      S.shards.push({
        x: bb.x + bb.w * Math.random(), y: bb.y + bb.h * 0.7,
        vx: (Math.random() - 0.5) * 80, vy: 60 + Math.random() * 90,
        r: 1.6 + Math.random() * 2.2, dur: 0.5 + Math.random() * 0.3, t: 0,
        color: 'rgba(180, 160, 132, .55)'
      });
    }
  }

  function closeBox(box, cardIndex) {
    /* 닫힌 상자 자리를 잠깐 덮는 유령 카드 — 세 칸이 다 찬 모습으로 떠오르며 사라진다 */
    var ci = cardIndex;
    if (ci == null || ci < 0) {
      var open = openBoxes();
      ci = open.indexOf(box);
    }
    if (ci < 0) return;
    var card = el.boxEls[ci];
    var r = card.getBoundingClientRect();
    var ghost = document.createElement('div');
    ghost.className = 'box box-ghost';
    ghost.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width +
      'px;height:' + r.height + 'px;z-index:45;pointer-events:none;--c:' + D.colors[box.color] + ';';
    ghost.innerHTML = '<div class="box-head"><i class="box-dot"></i><b class="box-name">' +
      (D.colorNames[box.color] || '') + '</b></div><div class="box-slots">' +
      '<span class="socket on"></span><span class="socket on"></span><span class="socket on"></span></div>';
    document.body.appendChild(ghost);
    requestAnimationFrame(function () {
      ghost.style.transition = 'transform .32s ease, opacity .32s ease';
      ghost.style.transform = 'translateY(-16px) scale(.9)';
      ghost.style.opacity = '0';
    });
    setTimeout(function () { if (ghost.parentNode) ghost.remove(); }, 420);
    announce('상자 하나를 가득 채웠어요');
  }

  function autoMove() {
    var guard = 0;
    while (guard++ < 40) {
      var open = openBoxes();
      var did = false;
      for (var i = 0; i < open.length; i++) {
        var b = open[i];
        if (b.filled >= BOX_SLOTS) continue;
        var ti = tempIndexOf(b.color);
        if (ti < 0) continue;
        var cardIndex = open.indexOf(b);
        var sockEl = socketEl(b, b.filled);
        var hrect = holeRect(ti);
        S.temp[ti] = null;
        b.filled++;
        S.autoMoved++;
        var autoSlot = b.filled - 1;
        var autoBox = b;
        SJSfx.lift();
        (function (box, sockEl, fromRect, aBox, aSlot) {
          flyTo({ x: fromRect.left + fromRect.width / 2, y: fromRect.top + fromRect.height / 2 },
            sockEl.getBoundingClientRect(), D.colors[box.color], function () {
              SJSfx.seat();
              aBox.landed = Math.max(aBox.landed, aSlot + 1);
              syncBoxes();
              popEl(sockEl);
            });
          S.sparks.push({
            x: fromRect.left + fromRect.width / 2, y: fromRect.top + fromRect.height / 2,
            t: 0, dur: 320, color: D.colors[box.color]
          });
        })(b, sockEl, hrect, autoBox, autoSlot);
        if (b.filled >= BOX_SLOTS) closeBox(b, cardIndex);
        did = true;
        break;
      }
      if (!did) break;
    }
  }

  function flyTo(from, rect, color, onLand) {
    var to = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    var dist = Math.hypot(to.x - from.x, to.y - from.y);
    S.flyers.push({
      x0: from.x, y0: from.y, x1: to.x, y1: to.y,
      color: color, t: 0, dur: Math.max(170, Math.min(330, 150 + dist * 0.22)),
      onLand: onLand
    });
    requestRender();
  }

  function strike(sc, from) {
    for (var i = 0; i < 5; i++) {
      var a = Math.random() * TAU;
      S.shards.push({
        x: from.x, y: from.y,
        vx: Math.cos(a) * (40 + Math.random() * 90),
        vy: Math.sin(a) * (30 + Math.random() * 80) - 30,
        r: 1 + Math.random() * 1.8, dur: 0.32 + Math.random() * 0.2, t: 0,
        color: 'rgba(198, 182, 158, .75)'
      });
    }
    S.sparks.push({ x: from.x, y: from.y, t: 0, dur: 300, color: D.colors[sc.color] });
    requestRender();
  }

  function nudge(sc) {
    var p = toScreen(sc.x, sc.y);
    S.sparks.push({ x: p.x, y: p.y, t: 0, dur: 260, color: 'rgba(217, 97, 90, .9)' });
    requestRender();
  }

  function popEl(node) {
    if (!node) return;
    node.classList.remove('just');
    void node.offsetWidth;
    node.classList.add('just');
  }

  function popHole(slot) {
    var h = el.holeEls[slot];
    if (!h) return;
    h.classList.remove('just');
    void h.offsetWidth;
    h.classList.add('just');
  }

  /* ================================================================ 끝 */

  function checkEnd() {
    if (S.status !== 'play') return;
    if (done()) {
      S.status = 'win';
      setTimeout(showClear, 460);
      return;
    }
    checkFail();
  }

  function checkFail() {
    if (S.status !== 'play') return;
    if (!deadlocked()) return;
    S.status = 'fail';
    SJSfx.fail();
    setTimeout(showFail, 320);
  }

  /* ================================================================ 되돌리기 */

  function pushUndo() {
    S.undoStack.push({
      boxes: S.boxes.map(function (b) { return b.filled; }),
      temp: S.temp.map(function (t) { return t ? t.color : null; }),
      taken: S.screws.map(function (sc) { return sc.taken; }),
      fallen: S.plates.map(function (p) { return p.fallen; }),
      moves: S.moves
    });
    if (S.undoStack.length > 60) S.undoStack.shift();
  }

  function undo() {
    if (!S || S.status === 'win') return;
    if (!S.undoStack.length) {
      toast(S.undoLeft > 0 ? '되돌릴 수가 없어요' : '되돌리기를 다 썼어요');
      return;
    }
    if (S.undoLeft <= 0) {
      toast('되돌리기를 다 썼어요');
      return;
    }
    var snap = S.undoStack.pop();
    S.undoLeft--;
    S.boxes.forEach(function (b, i) { b.filled = snap.boxes[i]; b.landed = snap.boxes[i]; });
    S.temp = snap.temp.map(function (c) { return c == null ? null : { color: c, arrived: true }; });
    S.screws.forEach(function (sc, i) { sc.taken = snap.taken[i]; });
    S.plates.forEach(function (p, i) {
      var wasFallen = snap.fallen[i];
      if (p.fallen && !wasFallen) { p.fallen = false; p.sprite = null; }
      p.fall = null;
    });
    S.moves = snap.moves;
    S.flyers.length = 0;
    S.sparks.length = 0;
    S.shards.length = 0;
    S.status = 'play';
    hideOverlays();
    syncAll();
    announce('한 수 되돌렸어요');
  }

  /* ================================================================ 화면 맞추기 */

  function syncAll() {
    if (!S) return;
    syncHud();
    syncBoxes();
    syncTemp();
    syncTools();
    requestRender();
  }

  function syncHud() {
    var mi = modeIndex(S.mode);
    var md = MODES[mi];
    $('hudStage').textContent = S.data.n;
    $('hudTotal').textContent = '/ ' + D.stages.length;
    $('hudName').textContent = S.data.title;
    var mb = $('btnMode');
    if (mb) {
      mb.dataset.mode = md.id;
      mb.setAttribute('aria-label', md.name + ' 모드 · 스테이지 ' + S.data.n + ' / ' + D.stages.length + ' — 탭하여 모드 바꾸기');
      $('modeName').textContent = md.name;
      $('modeDot').style.background = md.accent;
    }
    $('hudMoves').textContent = S.moves;
  }

  function syncBoxes() {
    var open = openBoxes();
    for (var i = 0; i < 2; i++) {
      var card = el.boxEls[i];
      var b = open[i];
      if (!b) {
        card.style.visibility = 'hidden';
        continue;
      }
      card.style.visibility = 'visible';
      var color = D.colors[b.color];
      if (card.dataset.color !== String(b.color)) {
        card.dataset.color = String(b.color);
        card.classList.remove('is-new');
        void card.offsetWidth;
        card.classList.add('is-new');
      }
      card.style.setProperty('--c', color);
      card.querySelector('.box-name').textContent = D.colorNames[b.color] || '';
      var sockets = card.querySelectorAll('.socket');
      for (var j = 0; j < BOX_SLOTS; j++) {
        var s = sockets[j];
        var on = j < b.landed;
        var pending = !on && j < b.filled;
        if (on !== s.classList.contains('on')) s.classList.toggle('on', on);
        if (pending !== s.classList.contains('pending')) s.classList.toggle('pending', pending);
        if (on || pending) s.style.setProperty('--c', color);
      }
      card.classList.toggle('is-full', b.filled >= BOX_SLOTS);
    }

    /* 다음 상자 미리보기 */
    var shown = open.length;
    var next = null;
    for (var k = 0; k < S.boxes.length; k++) {
      if (S.boxes[k].filled < BOX_SLOTS && open.indexOf(S.boxes[k]) < 0) { next = S.boxes[k]; break; }
    }
    el.boxNext.classList.toggle('is-empty', !next);
    el.boxNext.style.setProperty('--c', next ? D.colors[next.color] : 'rgba(0,0,0,.12)');
    el.boxNext.querySelector('.next-screw').style.opacity = next ? '1' : '.25';
    el.boxNext.setAttribute('aria-label', next ? '다음 상자 ' + (D.colorNames[next.color] || '') : '다음 상자 없음');
  }

  function syncTemp() {
    var n = 0;
    for (var i = 0; i < S.temp.length; i++) {
      var h = el.holeEls[i];
      if (!h) continue;
      var t = S.temp[i];
      if (t) n++;
      var on = !!(t && t.arrived !== false);
      var pending = !!(t && t.arrived === false);
      if (h.dataset.on !== (on ? '1' : '0')) {
        h.dataset.on = on ? '1' : '0';
        h.classList.toggle('on', on);
      }
      h.classList.toggle('pending', pending);
      if (t) h.style.setProperty('--c', D.colors[t.color]);
    }
    $('tempCount').textContent = n + ' / ' + TEMP_SLOTS;
    el.holeEls.forEach(function (h) { h.classList.toggle('full', n >= TEMP_SLOTS); });
  }

  function syncTools() {
    var btn = $('btnUndo');
    $('undoCount').textContent = S.undoLeft;
    btn.classList.toggle('empty', S.undoLeft <= 0 || !S.undoStack.length);
    btn.disabled = S.undoLeft <= 0 || !S.undoStack.length;
    $('btnSound').setAttribute('aria-pressed', SJSfx.isMuted() ? 'false' : 'true');
  }

  /* ================================================================ 오버레이 */

  function showClear() {
    if (!S || S.status !== 'win') return;
    var save = loadSave();
    var m = save.modes[S.mode];
    if (m.cleared.indexOf(S.data.n) < 0) m.cleared.push(S.data.n);
    m.cleared.sort(function (a, b) { return a - b; });
    m.unlocked = Math.max(m.unlocked, Math.min(D.stages.length, S.data.n + 1));
    m.current = Math.min(D.stages.length, S.data.n + 1);
    save.mode = S.mode;
    save.plays = (save.plays || 0) + 1;
    saveSave(save);
    // 🏆 랭킹 (ranking.js) — 네 모드를 합친 클리어 스테이지 수
    try {
      if (window.PlayRanking) {
        var prCleared = 0;
        MODES.forEach(function (m) { var mm = save.modes[m.id]; if (mm && mm.cleared) prCleared += mm.cleared.length; });
        PlayRanking.result('screw-jam', prCleared, { into: document.querySelector('#clearScrim .clear-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

    var modeEnd = S.data.n >= D.stages.length;
    var nextM = modeEnd && MODES[modeIndex(S.mode) + 1] ? MODES[modeIndex(S.mode) + 1] : null;

    $('clearStage').textContent = S.data.n;
    if ($('clearEyebrow')) {
      $('clearEyebrow').textContent = modeEnd ? (nextM ? 'MODE CLEAR' : 'ALL CLEAR') : 'STAGE CLEAR';
    }
    var stars = S.undoLeft >= 3 ? 3 : (S.undoLeft === 2 ? 2 : 1);
    $('clearStars').textContent = '★★★'.slice(0, stars) + '☆☆☆'.slice(0, 3 - stars);
    $('clearPraise').textContent = modeEnd
      ? (nextM ? modeInfo(S.mode).name + ' 모드 완료! 다음은 ' + nextM.name + ' 모드예요.'
               : '네 모드 모든 판을 다 풀었어요!')
      : (stars === 3 ? '한 번도 되돌리지 않고 끝냈어요!' :
         (stars === 2 ? '깔끔하게 풀었어요' : '끝까지 풀었어요'));
    $('clearRecord').textContent = modeInfo(S.mode).name + ' 스테이지 ' + S.data.n + ' · 나사 ' +
      S.moves + '개 · 남은 되돌리기 ' + S.undoLeft + '번';
    var chBtn = $('clearScrim').querySelector('[data-challenge]');
    if (chBtn) {
      chBtn.setAttribute('data-challenge-text',
        '나사 풀기 ' + modeInfo(S.mode).name + ' ' + S.data.n + '번 스테이지 · 별 ' + stars +
        '개 클리어! 나사 ' + S.moves + '개 풀기 · 남은 되돌리기 ' + S.undoLeft + '번. 내 기록 이길 수 있어?');
    }
    $('btnNext').textContent = modeEnd ? (nextM ? nextM.name + ' 시작' : '처음부터 다시') : '다음 스테이지';
    $('clearScrim').hidden = false;
    SJSfx.win();
    announce(modeInfo(S.mode).name + ' 스테이지 ' + S.data.n + ' 완료');
  }

  function showFail() {
    if (!S || S.status !== 'fail') return;
    $('btnFailUndo').disabled = S.undoLeft <= 0 || !S.undoStack.length;
    $('failScrim').hidden = false;
  }

  function hideOverlays() {
    $('clearScrim').hidden = true;
    $('failScrim').hidden = true;
  }

  /* ================================================================ 스테이지 목록 */

  function buildSheetTabs() {
    var strip = $('modeStrip');
    if (!strip || strip.childElementCount) return;
    MODES.forEach(function (m) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'mode-tab';
      b.dataset.mode = m.id;
      b.setAttribute('role', 'tab');
      b.innerHTML = '<i class="mode-dot" style="background:' + m.accent + '"></i>' +
        '<span class="mode-name">' + m.name + '</span><small>1–' + TOTAL + '</small>';
      b.addEventListener('click', function () { selectSheetMode(m.id); });
      strip.appendChild(b);
    });
  }

  function selectSheetMode(modeId) {
    var strip = $('modeStrip');
    var tabs = strip.querySelectorAll('.mode-tab');
    for (var k = 0; k < tabs.length; k++) {
      tabs[k].setAttribute('aria-selected', tabs[k].dataset.mode === modeId ? 'true' : 'false');
    }
    var grids = $('stageList').querySelectorAll('.stage-grid');
    for (var g = 0; g < grids.length; g++) {
      grids[g].hidden = grids[g].dataset.mode !== modeId;
    }
    fillGrid(modeId);
    var save = loadSave();
    $('clearCount').textContent = save.modes[modeId].cleared.length;
    var cur = $('stageList').querySelector('[data-mode="' + modeId + '"] .stage-card.is-now');
    if (cur && cur.scrollIntoView) setTimeout(function () { cur.scrollIntoView({ block: 'center' }); }, 30);
  }

  function fillGrid(modeId) {
    var grid = $('stageList').querySelector('.stage-grid[data-mode="' + modeId + '"]');
    if (!grid || grid.childElementCount) return;
    var save = loadSave();
    var m = save.modes[modeId];
    for (var n = 1; n <= TOTAL; n++) {
      (function (n) {
        var unlocked = n <= m.unlocked;
        var cleared = m.cleared.indexOf(n) >= 0;
        var b = document.createElement('button');
        b.className = 'stage-card' + (cleared ? ' is-cleared' : '') +
          (n === S.data.n && modeId === S.mode ? ' is-now' : '') +
          (unlocked ? '' : ' is-locked');
        b.setAttribute('aria-label', modeInfo(modeId).name + ' 스테이지 ' + n + (unlocked ? '' : ' (잠김)'));
        b.innerHTML = '<b>' + n + '</b><span>' + (unlocked ? (cleared ? '완료' : '열림') : '잠김') + '</span>';
        if (unlocked) {
          b.addEventListener('click', function () {
            closeSheet();
            startStage(modeId, n);
          });
        } else {
          b.addEventListener('click', function () { toast('앞 스테이지를 먼저 풀어 주세요'); });
        }
        grid.appendChild(b);
      })(n);
    }
  }

  function openSheet() {
    buildSheetTabs();
    var list = $('stageList');
    if (!list.querySelector('.stage-grid')) {
      MODES.forEach(function (m) {
        var g = document.createElement('div');
        g.className = 'stage-grid';
        g.dataset.mode = m.id;
        g.hidden = true;
        list.appendChild(g);
      });
    }
    var save = loadSave();
    $('clearCount').textContent = save.modes[S.mode].cleared.length;
    $('sheetTotal').textContent = '/ ' + TOTAL;
    selectSheetMode(S.mode);
    $('sheetScrim').hidden = false;
    $('stageSheet').hidden = false;
  }

  function closeSheet() {
    $('sheetScrim').hidden = true;
    $('stageSheet').hidden = true;
  }

  /* ================================================================ 작은 도구 */

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.toast.classList.remove('is-on'); }, 2400);
  }

  function announce(msg) {
    if (el.live) el.live.textContent = msg;
  }

  /* ================================================================ 입력 */

  function bindUI() {
    el.board.addEventListener('pointerdown', onPointerDown);

    $('btnList').addEventListener('click', openSheet);
    if ($('btnMode')) $('btnMode').addEventListener('click', openSheet);
    $('btnCloseSheet').addEventListener('click', closeSheet);
    $('sheetScrim').addEventListener('click', closeSheet);
    $('btnUndo').addEventListener('click', function () { undo(); });
    $('btnRestart').addEventListener('click', function () {
      restartStage();
      toast('판을 처음부터 다시 시작해요');
    });
    $('btnSound').addEventListener('click', toggleSound);

    $('btnNext').addEventListener('click', function () {
      hideOverlays();
      if (S.data.n < D.stages.length) {
        startStage(S.mode, S.data.n + 1);
        return;
      }
      var nxt = MODES[modeIndex(S.mode) + 1];
      if (nxt) startStage(nxt.id, 1);
      else startStage(MODES[0].id, 1);
    });
    $('btnClearAgain').addEventListener('click', function () { hideOverlays(); restartStage(); });
    $('btnClearList').addEventListener('click', function () { hideOverlays(); openSheet(); });
    $('btnFailRetry').addEventListener('click', function () { hideOverlays(); restartStage(); });
    $('btnFailUndo').addEventListener('click', function () { hideOverlays(); undo(); });
    $('btnFailList').addEventListener('click', function () { hideOverlays(); openSheet(); });

    window.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeSheet(); hideOverlays(); }
      if ((e.key === 'z' || e.key === 'Z') && (e.metaKey || e.ctrlKey)) { e.preventDefault(); undo(); }
      if (e.key === 'r' || e.key === 'R') restartStage();
    });
  }

  function toggleSound() {
    var muted = !SJSfx.isMuted();
    SJSfx.setMuted(muted);
    try { localStorage.setItem(SOUND_KEY, muted ? '0' : '1'); } catch (e) {}
    $('btnSound').setAttribute('aria-pressed', muted ? 'false' : 'true');
    if (!muted) SJSfx.seat();
  }

  function onPointerDown(e) {
    if (!S) return;
    SJSfx.unlock();
    if (S.status !== 'play') return;
    var sc = hitTest(e.clientX, e.clientY);
    if (sc) {
      e.preventDefault();
      tapScrew(sc);
    }
  }

  function hitTest(cx, cy) {
    var r = el.board.getBoundingClientRect();
    var x = (cx - r.left - ui.ox) / ui.sc;
    var y = (cy - r.top - ui.oy) / ui.sc;
    var best = null, bestD = 1e9, bestLayer = -1;
    S.screws.forEach(function (sc) {
      if (!isVisible(sc)) return;
      var d = Math.hypot(sc.x - x, sc.y - y);
      if (d > 27) return;
      var lay = S.plates[sc.plate].layer;
      if (best === null || lay > bestLayer || (lay === bestLayer && d < bestD)) {
        best = sc; bestLayer = lay; bestD = d;
      }
    });
    return best;
  }

  /* ================================================================ 검사용 */

  window.__sj = {
    state: function () {
      if (!S) return null;
      return {
        mode: S.mode, stage: S.data.n, idx: S.idx, status: S.status, moves: S.moves,
        temp: S.temp.map(function (t) { return t ? t.color : null; }),
        boxes: S.boxes.map(function (b) { return { color: b.color, filled: b.filled, landed: b.landed }; }),
        taken: S.screws.map(function (sc) { return sc.taken; }),
        fallen: S.plates.map(function (p) { return p.fallen; }),
        flyers: S.flyers.length, undoLeft: S.undoLeft, undoDepth: S.undoStack.length, autoMoved: S.autoMoved,
        scrollWidth: document.documentElement.scrollWidth
      };
    },
    visible: function () {
      return visibleScrews().map(function (sc) {
        return { id: sc.i, color: sc.color, x: sc.x, y: sc.y, plate: sc.plate };
      });
    },
    pos: function (id) {
      var sc = S.screws[id];
      if (!sc) return null;
      var p = toScreen(sc.x, sc.y);
      return { x: p.x, y: p.y, r: 13.4 * ui.sc };
    },
    solution: function () { return S.data.solution.slice(); },
    go: function (n, mode) { startStage(mode || S.mode, n); },
    mode: function () { return S.mode; },
    modes: function () { return MODES.map(function (m) { return m.id; }); },
    hasData: function (id) { return hasModeData(id); },
    progress: function () { return loadSave().modes; },
    undo: undo,
    restart: restartStage,
    openSheet: openSheet,
    openBoxes: function () { return openBoxes().map(function (b) { return { color: b.color, filled: b.filled }; }); },
    hit: function (id) { return tapScrew(S.screws[id]); },
    view: function () {
      return { sc: ui.sc, ox: ui.ox, oy: ui.oy, scene: ui.scene, cssW: ui.cssW, cssH: ui.cssH,
               plates: S.plates.map(function (p) { return { bbox: p.bbox, layer: p.layer }; }) };
    },
    step: function (ms) {
      var t = 0;
      while (t < ms) { stepAnimations(1 / 60, performance.now()); t += 16.7; }
      requestRender();
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();

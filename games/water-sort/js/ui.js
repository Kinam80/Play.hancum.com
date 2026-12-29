/* =====================================================================
   COLOR WATER SORT — 화면과 조작
   ---------------------------------------------------------------------
   · 병 배치(layout) · 붓기 애니메이션 · 완성/클리어 연출
   · 스테이지 목록 · 저장/복구
   ===================================================================== */
(function (global) {
  'use strict';

  var E = global.WSEngine;
  var ART = global.WSArt;
  var AUD = global.WSAudio;
  var STORE = global.WSStore;

  var CHAPTERS = [
    { name: '이슬', en: 'DEW' },
    { name: '봄비', en: 'SPRING RAIN' },
    { name: '여울', en: 'SHALLOWS' },
    { name: '물빛', en: 'AQUA' },
    { name: '파도', en: 'WAVES' },
    { name: '바다', en: 'SEA' },
    { name: '깊은 물', en: 'DEEP' },
    { name: '오로라', en: 'AURORA' },
    { name: '은하', en: 'GALAXY' },
    { name: '프리즘', en: 'PRISM' }
  ];
  var TOTAL = 300;
  var MAX_ADD = 2;
  var UNDO_MAX = 3;   // 스테이지마다 되돌리기는 3번까지
  var SEL_LIFT = 16;    // 선택한 병이 떠오르는 높이(px)
  var SEL_RISE = 0.15;  // 떠오르는 데 걸리는 시간(초)
  var SEL_FALL = 0.19;  // 내려앉는 데 걸리는 시간(초)
  var STAGES_META = global.WS_STAGES || {};

  var W = 0, H = 0, dpr = 1;
  var canvas, ctx, wrap;

  var S = {
    stage: null,
    bottles: [],
    history: [],
    moves: 0,
    added: 0,
    undoLeft: 3,
    maxAdd: 2,
    selected: -1,
    selP: {},
    unlocked: 1,
    cleared: {},
    muted: false,
    running: false,
    locked: false,
    ready: false,
    time: 0,
    geom: [],
    anim: null,
    particles: [],
    ripples: [],
    corks: {},
    shakes: {},
    hintUntil: 0,
    praiseUntil: 0,
    clearAt: 0,
    clearShown: false
  };

  /* ============================== 작은 도구 ============================== */

  function $(sel) { return document.querySelector(sel); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function easeOut(p) { return 1 - Math.pow(1 - p, 3); }
  function easeInOut(p) { return p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2; }
  function now() { return performance.now(); }

  function chapterOf(n) { return Math.floor((n - 1) / 30); }

  function chapterColors(ch) {
    var stages = STAGES_META.stages || [];
    var a = stages[ch * 30], b = stages[ch * 30 + 29];
    if (!a || !b) return '';
    return a.c === b.c ? (a.c + '색') : (a.c + '–' + b.c + '색');
  }

  /* 스테이지 난이도 구간 — 색 수와 '+빈 병' 횟수가 바뀌는 지점 */
  function bandOf(n) {
    var bands = STAGES_META.bands || [];
    for (var i = 0; i < bands.length; i++) {
      if (n >= bands[i].from && n <= bands[i].to) return i;
    }
    return -1;
  }

  function stageAdd(data) {
    return (data && typeof data.add === 'number') ? data.add : MAX_ADD;
  }

  function bandToast(data) {
    return '난이도 상승 · ' + data.colors + '색' +
      (data.add > 0 ? ' · 빈 병 추가 ' + data.add + '회' : ' · 빈 병 추가 없음');
  }

  function toast(msg) {
    var el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.classList.remove('show'); }, 1800);
  }

  function live(msg) {
    var el = $('#live');
    if (el) el.textContent = msg;
  }

  function praise(msg) {
    var el = $('#praise');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('show');
    void el.offsetWidth;
    el.classList.add('show');
    S.praiseUntil = now() + 1250;
  }

  /* ============================== 시작 ============================== */

  function init() {
    canvas = $('#board');
    wrap = $('#boardWrap');
    ctx = canvas.getContext('2d');

    S.muted = STORE.settings().muted;
    AUD.setMuted(S.muted);
    syncSound();

    bindUI();
    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('orientationchange', function () { setTimeout(resize, 220); });

    STORE.init().then(function (save) {
      applySave(save);
      startStage(restoredStage(), true);
      S.ready = true;
      var boot = $('#boot');
      if (boot) {
        boot.classList.add('gone');
        setTimeout(function () { boot.remove(); }, 420);
      }
      S.running = true;
      requestAnimationFrame(loop);
    });
  }

  function applySave(save) {
    if (save) {
      S.unlocked = clamp(save.unlocked || 1, 1, TOTAL);
      S.cleared = save.cleared || {};
      S.current = save.current || null;
      // 판 만드는 방식이 바뀌면(서명이 다르면) 하던 판만 버리고 스테이지 번호는 지킨다
      if (S.current && save.sig !== STAGES_META.sig) {
        S.current = { stage: S.current.stage };
      }
    } else {
      S.unlocked = 1;
      S.cleared = {};
      S.current = null;
    }
  }

  function restoredStage() {
    var cur = S.current;
    if (cur && cur.stage >= 1 && cur.stage <= TOTAL) {
      if (cur.stage <= S.unlocked) return cur.stage;
    }
    return null;
  }

  /* ============================== 스테이지 ============================== */

  function startStage(n, restore) {
    var data = E.stageData(n) || E.stageData(1);
    if (!data) return;
    var prevBand = S.stage ? bandOf(S.stage.n) : -1;
    S.stage = data;
    S.maxAdd = stageAdd(data);
    S.selected = -1;
    S.selP = {};
    S.anim = null;
    S.hintUntil = 0;
    S.particles.length = 0;
    S.ripples.length = 0;
    S.corks = {};
    S.shakes = {};
    S.locked = false;
    S.clearAt = 0;
    S.clearShown = false;

    var cur = S.current;
    var canRestore = restore && cur && cur.stage === data.n &&
      Array.isArray(cur.bottles) && cur.bottles.length >= data.bottles.length;

    if (canRestore && validBottles(cur.bottles, data)) {
      S.bottles = cur.bottles.map(function (b) { return b.slice(); });
      S.moves = Math.max(0, cur.moves | 0);
      S.added = Math.max(0, Math.min(S.maxAdd, (S.bottles.length - data.bottles.length)));
      S.history = Array.isArray(cur.history) ? cur.history.slice(-80).map(function (h) {
        return { bottles: h.bottles.map(function (b) { return b.slice(); }), moves: h.moves | 0 };
      }) : [];
      // 되돌리기 남은 횟수도 같이 되살린다 (예전 저장에는 없으니 3번부터)
      S.undoLeft = (typeof cur.undoLeft === 'number')
        ? clamp(cur.undoLeft | 0, 0, UNDO_MAX) : UNDO_MAX;
    } else {
      S.bottles = E.clone(data.bottles);
      S.moves = 0;
      S.added = 0;
      S.history = [];
      S.undoLeft = UNDO_MAX;
    }

    S.corks = {};
    for (var i = 0; i < S.bottles.length; i++) {
      if (E.isComplete(S.bottles[i])) S.corks[i] = 1;
    }
    // 이미 다 정리된 판을 불러왔으면 클리어 카드를 다시 띄우지 않는다
    S.clearShown = E.isClear(S.bottles);

    updateHud();
    layout();
    $('#stageHint').hidden = true;
    if (data.n <= 3) {
      S.hintUntil = now() + 5200;
      showHint(data.n === 1
        ? '색이 든 병을 누르고, 같은 색 병을 누르면 부어져요'
        : '되돌리기는 스테이지마다 3번까지 · +빈 병은 두 번까지');
    }
    // 색 수나 빈 병 보너스가 바뀌는 지점에서 난이도가 올랐음을 알린다
    if (!restore && data.n > 1 && bandOf(data.n) !== prevBand) {
      setTimeout(function () { toast(bandToast(data)); }, 420);
    }
    saveCurrent();
    closePanel();
    hideClear();
    live('스테이지 ' + data.n + ' 시작');
  }

  function validBottles(bottles, data) {
    if (!Array.isArray(bottles)) return false;
    var totals = {};
    var colors = {};
    for (var i = 0; i < data.bottles.length; i++) {
      var b = bottles[i];
      if (!Array.isArray(b) || b.length > E.CAP) return false;
      for (var k = 0; k < b.length; k++) {
        if (typeof b[k] !== 'number' || b[k] < 0 || b[k] > 13) return false;
        totals[b[k]] = (totals[b[k]] || 0) + 1;
      }
    }
    for (var j = 0; j < data.bottles.length; j++) {
      for (var m = 0; m < data.bottles[j].length; m++) {
        colors[data.bottles[j][m]] = true;
      }
    }
    var empty = 0;
    for (var c in colors) {
      if (totals[c] !== E.CAP) return false;
    }
    for (var t in totals) {
      if (!colors[t]) return false;
    }
    return true;
  }

  function updateHud() {
    $('#stageNum').textContent = S.stage.n;
    $('#chapterName').textContent = (chapterOf(S.stage.n) + 1) + '장 · ' + CHAPTERS[chapterOf(S.stage.n)].name +
      ' · ' + S.stage.colors + '색';
    $('#moveCount').textContent = S.moves;
    var left = Math.max(0, S.maxAdd - S.added);
    $('#addCount').textContent = left;
    var addBtn = $('#btnAdd');
    addBtn.disabled = left <= 0;
    addBtn.classList.toggle('empty-add', left <= 0);

    var undoBtn = $('#btnUndo');
    var undoLeft = Math.max(0, S.undoLeft | 0);
    var undoBadge = $('#undoCount');
    if (undoBadge) undoBadge.textContent = undoLeft;
    undoBtn.disabled = undoLeft <= 0 || !S.history.length || S.locked;
    undoBtn.classList.toggle('empty-undo', undoLeft <= 0);
    undoBtn.setAttribute('aria-label', undoLeft > 0
      ? '되돌리기 · 이 스테이지에서 ' + undoLeft + '번 남음'
      : '되돌리기 · 이 스테이지 몫을 다 썼어요');
  }

  function saveCurrent() {
    if (!S.stage) return;
    STORE.save({
      sig: STAGES_META.sig || '',
      unlocked: S.unlocked,
      cleared: S.cleared,
      current: {
        stage: S.stage.n,
        bottles: S.bottles,
        moves: S.moves,
        added: S.added,
        undoLeft: S.undoLeft,
        history: S.history.slice(-60)
      }
    });
  }

  /* ============================== 배치 ============================== */

  function resize() {
    var rect = wrap.getBoundingClientRect();
    dpr = Math.min(2.6, global.devicePixelRatio || 1);
    W = Math.max(1, Math.round(rect.width));
    H = Math.max(1, Math.round(rect.height));
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    layout();
  }

  function layout() {
    var n = S.bottles.length;
    if (!n) { S.geom = []; return; }
    var cols = 3;
    if (n > 6) {
      var bestCols = null;
      for (var cc = 3; cc <= 5; cc++) {
        var rr = Math.ceil(n / cc);
        var last = n - (rr - 1) * cc;
        var score = rr * 100 + (cc - last) * 12 - cc;
        if (!bestCols || score < bestCols.score) bestCols = { cc: cc, score: score };
      }
      cols = bestCols.cc;
    }
    var rows = Math.ceil(n / cols);
    var padX = 14, padTop = 26, padBottom = 18;
    var gapX = cols >= 5 ? 8 : 12;
    var gapY = Math.max(16, Math.min(30, H * 0.035));
    var bw = Math.min(70, (W - padX * 2 - gapX * (cols - 1)) / cols);
    var bh = bw * 2.45;
    var maxH = (H - padTop - padBottom - gapY * (rows - 1)) / rows;
    if (bh > maxH) {
      bh = maxH;
      bw = Math.min(bw, bh / 2.45);
    }
    var totalH = rows * bh + gapY * (rows - 1);
    var startY = Math.max(padTop, (H - totalH) / 2 + 4);
    var list = [];
    for (var r = 0; r < rows; r++) {
      var count = Math.min(cols, n - r * cols);
      if (count <= 0) break;
      var rowW = count * bw + gapX * (count - 1);
      var sx = (W - rowW) / 2;
      for (var c = 0; c < count; c++) {
        var x = sx + c * (bw + gapX);
        var y = startY + r * (bh + gapY);
        list.push({
          x: x, y: y, w: bw, h: bh,
          neckW: bw * 0.5,
          neckH: bh * 0.15,
          lipH: Math.max(6, bh * 0.04),
          r: Math.min(bw * 0.26, bh * 0.1),
          cx: x + bw / 2,
          cy: y + bh / 2
        });
      }
    }
    S.geom = list;
  }

  /* ============================== 입력 ============================== */

  function bindUI() {
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    $('#btnUndo').addEventListener('click', undo);
    $('#btnAdd').addEventListener('click', addBottle);
    $('#btnRestart').addEventListener('click', function () {
      if (S.locked) return;
      restartStage();
      AUD.soft();
      toast('스테이지를 처음부터 다시 시작했어요');
    });
    $('#btnSound').addEventListener('click', toggleSound);

    $('#btnHome').addEventListener('click', openPanel);
    $('#btnStages').addEventListener('click', openPanel);
    $('#btnClosePanel').addEventListener('click', closePanel);
    $('#panelScrim').addEventListener('click', closePanel);

    $('#btnNext').addEventListener('click', function () {
      hideClear();
      if (S.stage.n < TOTAL) {
        S.unlocked = Math.max(S.unlocked, Math.min(TOTAL, S.stage.n + 1));
        startStage(S.stage.n + 1, false);
      } else {
        openPanel();
      }
    });
    $('#btnClearAgain').addEventListener('click', function () {
      hideClear();
      restartStage();
    });
    $('#btnClearList').addEventListener('click', function () {
      hideClear();
      openPanel();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        AUD.suspend();
        STORE.flush();
        saveCurrent();
      } else {
        AUD.resume();
      }
    });
    window.addEventListener('pagehide', function () {
      STORE.flush();
      saveCurrent();
    });
  }

  function pointerPos(e) {
    var rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function hitBottle(p) {
    for (var i = S.geom.length - 1; i >= 0; i--) {
      var g = S.geom[i];
      // 떠오른 병(위로 SEL_LIFT 만큼)도 그대로 짧을 수 있게 위쪽 여유를 둔다
      if (p.x >= g.x - 7 && p.x <= g.x + g.w + 7 && p.y >= g.y - 24 && p.y <= g.y + g.h + 12) return i;
    }
    return -1;
  }

  function onPointerDown(e) {
    if (e.button != null && e.button > 0) return;
    e.preventDefault();
    AUD.unlock();
    if (S.locked || S.anim) return;
    var p = pointerPos(e);
    var i = hitBottle(p);
    if (i < 0) {
      if (S.selected >= 0) { S.selected = -1; }
      return;
    }
    if (S.selected < 0) {
      if (!S.bottles[i].length) { AUD.deny(); return; }
      if (E.isComplete(S.bottles[i])) { AUD.tap(); return; }
      S.selected = i;
      AUD.tap();
      live('병 ' + (i + 1) + ' 선택');
      return;
    }
    if (S.selected === i) {
      S.selected = -1;
      AUD.soft();
      return;
    }
    var count = E.canPour(S.bottles, S.selected, i);
    if (count > 0) {
      startPour(S.selected, i, count);
    } else {
      // 못 붓는 병을 누르면 그 병으로 선택을 옮긴다
      AUD.deny();
      shake(i);
      if (S.bottles[i].length && !E.isComplete(S.bottles[i])) {
        S.selected = i;
      }
    }
  }

  function shake(i) {
    S.shakes[i] = now();
  }

  /* ============================== 선택 표시 ============================== */

  /* 선택한 병을 천천히 떠오르게 하고, 선택을 풀면 천천히 내려앉힌다.
     selP[i] 는 0(제자리)~1(다 올라옴) 진행값으로 프레임마다 갱신된다. */
  function stepSelection(dt) {
    if (S.selected >= 0 && S.selP[S.selected] == null) S.selP[S.selected] = 0;
    for (var key in S.selP) {
      var i = +key;
      var p = S.selP[i];
      var up = (S.selected === i);
      if (up) p = Math.min(1, p + dt / SEL_RISE);
      else p = Math.max(0, p - dt / SEL_FALL);
      if (!up && p <= 0) delete S.selP[i];
      else S.selP[i] = p;
    }
  }

  /* 0→1 을 부드럽게 (시작과 끝이 둔하지 않게) */
  function selEase(i) {
    var p = S.selP[i] || 0;
    if (p <= 0) return 0;
    if (p >= 1) return 1;
    return p * p * (3 - 2 * p);
  }

  /* 병이 실제로 떠오른 높이 — 캔버스 위끝을 넘지 않게 제한하고, 다 뜨면 아주 작게 숨쉬다 */
  function selLift(i) {
    var e = selEase(i);
    if (e <= 0) return 0;
    var g = S.geom[i];
    var room = g ? Math.max(0, g.y - 6) : SEL_LIFT;
    var base = Math.min(SEL_LIFT, room);
    var bob = e >= 1 ? Math.sin((S.time || 0) * 3.2) * 1.2 : 0;
    return (base + bob) * e;
  }

  /* ============================== 붓기 ============================== */

  function startPour(from, to, count) {
    var color = S.bottles[from][S.bottles[from].length - 1];
    var dstLen = S.bottles[to].length;
    var preDst = S.bottles[to].slice();
    var preSrc = S.bottles[from].slice();

    // 되돌리기용으로 지금 상태를 남긴다
    S.history.push({
      bottles: S.bottles.map(function (b) { return b.slice(); }),
      moves: S.moves
    });
    if (S.history.length > 80) S.history.shift();

    var res = E.pour(S.bottles, from, to, count);
    S.bottles = res.bottles;
    S.moves += 1;
    S.selected = -1;

    var gS = S.geom[from], gT = S.geom[to];
    var dir = gS.cx <= gT.cx ? 1 : -1;
    var rot = dir * 0.72; // 약 41도만 기울여 붓는다
    var L = gS.h / 2 - gS.lipH * 0.6;
    var offX = Math.sin(rot) * L;
    var offY = -Math.cos(rot) * L;
    // 기울인 병의 입구가 대상 병 입구 바로 위에 오도록 중심을 옮긴다
    var mouthX = gT.cx;
    var mouthY = gT.y - Math.max(16, gT.lipH * 1.8);
    var tx = (mouthX - offX) - gS.cx;
    var ty = (mouthY - offY) - gS.cy;
    // 화면 밖으로 나가지 않게
    var minX = 6, maxX = W - 6, minY = 6, maxY = H - 6;
    var halfW = (Math.abs(Math.cos(rot)) * gS.w + Math.abs(Math.sin(rot)) * gS.h) / 2;
    var halfH = (Math.abs(Math.sin(rot)) * gS.w + Math.abs(Math.cos(rot)) * gS.h) / 2;
    tx = clamp(tx, minX + halfW - gS.x - gS.w / 2, maxX - halfW - gS.x - gS.w / 2);
    ty = clamp(ty, minY + halfH - gS.y - gS.h / 2, maxY - halfH - gS.y - gS.h / 2);

    var pourDur = 300 + count * 95;
    S.anim = {
      from: from, to: to, count: count, color: color,
      preDst: preDst, preSrc: preSrc,
      dstLen: dstLen,
      rot: rot, tx: tx, ty: ty,
      lift0: selLift(from),
      t0: now(),
      moveDur: 260, pourDur: pourDur, backDur: 230,
      splashAt: 0,
      committed: true
    };
    S.locked = true;
    updateHud();
    AUD.pour(count);
    saveCurrent();
    live('병 ' + (from + 1) + '에서 ' + (to + 1) + '로 ' + count + '칸 부었습니다');
  }

  function updateAnim(t) {
    var a = S.anim;
    if (!a) return;
    var el = t - a.t0;
    if (el < a.moveDur) {
      var p = easeOut(el / a.moveDur);
      a.mx = a.tx * p;
      // 떠 있던 병이 제자리에서 시작해 붓는 자리로 날아가도록 시작 높이를 이어 준다
      a.my = a.ty * p - Math.sin(p * Math.PI) * 12 - (a.lift0 || 0) * (1 - p);
      a.rotNow = a.rot * p;
      a.poured = 0;
      a.phase = 'move';
    } else if (el < a.moveDur + a.pourDur) {
      var q = (el - a.moveDur) / a.pourDur;
      a.mx = a.tx; a.my = a.ty; a.rotNow = a.rot;
      a.poured = a.count * Math.min(1, q * 1.06);
      a.phase = 'pour';
      // 표면 잔물결
      if (q < 0.92 && t - a.splashAt > 70) {
        a.splashAt = t;
        spawnSplash(a.to, a.color);
      }
    } else if (el < a.moveDur + a.pourDur + a.backDur) {
      var r = easeInOut((el - a.moveDur - a.pourDur) / a.backDur);
      a.poured = a.count;
      a.mx = a.tx * (1 - r);
      a.my = a.ty * (1 - r);
      a.rotNow = a.rot * (1 - r);
      a.phase = 'back';
    } else {
      var to = a.to;
      S.anim = null;
      S.locked = false;
      finishPour(to);
      layout();
      updateHud();
      return;
    }
    // 붓는 병이 부드럽게 이어지도록
    a.srcLevel = a.preSrc.length - a.poured;
    a.dstExtra = a.poured;
    updateHud();
  }

  function finishPour(to) {
    var res = { completed: [], cleared: E.isClear(S.bottles) };
    if (E.isComplete(S.bottles[to])) res.completed.push(to);
    if (res.completed.length) {
      var i = res.completed[0];
      S.corks[i] = 0.001;
      S.corkT = now();
      AUD.cork();
      setTimeout(function () { AUD.complete(); }, 120);
      var g = S.geom[i];
      spawnSparkles(g.cx, g.y + g.h * 0.4, S.bottles[i][0], 16);
      praise(praiseWord());
    }
    if (res.cleared) {
      // 코르크가 박히는 걸 잠깐 보여 준 뒤 클리어 카드를 띄운다.
      // 실제로 띄우는 일은 loop() 가 맡는다 (타이머가 밀려도 반드시 뜨도록).
      S.clearAt = now() + 460;
    }
    saveCurrent();
  }

  function praiseWord() {
    var words = ['한 병 완성!', '색이 모였어요', '깔끔해요', '좋아요!', '한 병 더!'];
    return words[Math.floor(Math.random() * words.length)];
  }

  /* ============================== 연출 ============================== */

  function spawnSplash(to, color) {
    var g = S.geom[to];
    if (!g) return;
    var inn = ART.innerRect(g);
    var lvl = shownLevel(to);
    var y = inn.y + inn.h - Math.min(4, lvl) * (inn.h / 4) + 2;
    for (var i = 0; i < 4; i++) {
      S.particles.push({
        x: g.cx + (Math.random() - 0.5) * g.w * 0.4,
        y: y,
        vx: (Math.random() - 0.5) * 42,
        vy: -30 - Math.random() * 55,
        g: 210,
        life: 0.35 + Math.random() * 0.25,
        age: 0,
        r: 1 + Math.random() * 1.6,
        color: color,
        kind: 'drop'
      });
    }
    S.ripples.push({ i: to, t0: now(), color: color });
    if (S.ripples.length > 8) S.ripples.shift();
  }

  function spawnSparkles(x, y, color, n) {
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * Math.PI * 2;
      var sp = 60 + Math.random() * 130;
      S.particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp - 40,
        g: 120,
        life: 0.65 + Math.random() * 0.5,
        age: 0,
        r: 1.4 + Math.random() * 2.2,
        color: Math.random() < 0.35 ? -1 : color,
        kind: 'spark'
      });
    }
  }

  function stepParticles(dt) {
    for (var i = S.particles.length - 1; i >= 0; i--) {
      var p = S.particles[i];
      p.age += dt;
      if (p.age >= p.life) { S.particles.splice(i, 1); continue; }
      p.vy += p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    var t = now();
    S.ripples = S.ripples.filter(function (r) { return t - r.t0 < 650; });
    for (var k in S.corks) {
      if (S.corks[k] < 1) S.corks[k] = Math.min(1, S.corks[k] + dt * 3.2);
    }
  }

  function drawParticles() {
    for (var i = 0; i < S.particles.length; i++) {
      var p = S.particles[i];
      var lifeLeft = 1 - p.age / p.life;
      ctx.globalAlpha = Math.max(0, lifeLeft);
      if (p.kind === 'spark') {
        ctx.beginPath();
        var r = p.r * (0.6 + lifeLeft * 0.7);
        ctx.moveTo(p.x, p.y - r * 1.8);
        ctx.quadraticCurveTo(p.x, p.y, p.x + r * 1.8, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y + r * 1.8);
        ctx.quadraticCurveTo(p.x, p.y, p.x - r * 1.8, p.y);
        ctx.quadraticCurveTo(p.x, p.y, p.x, p.y - r * 1.8);
        ctx.fillStyle = p.color < 0 ? 'rgba(255,255,255,.95)' : ART.light(p.color, 0.35);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = ART.rgba(ART.COLORS[p.color % 12], .9);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  function drawBackground() {
    // 배경은 CSS(.app)가 그리고, 캔버스는 물방울과 선반 그림자만 얹는다

    // 아주 옅은 물방울 무늬
    ctx.save();
    ctx.globalAlpha = .05;
    ctx.fillStyle = '#4a7bdc';
    [[W * 0.09, H * 0.13, 24], [W * 0.94, H * 0.09, 13], [W * 0.9, H * 0.9, 20]].forEach(function (d) {
      ctx.beginPath();
      ctx.arc(d[0], d[1], d[2], 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.restore();

  }

  /* 병에 지금 보이는 물감 높이(칸) — 붓는 중이면 붓는 만큼만 */
  function shownLevel(i) {
    var a = S.anim;
    if (a && a.to === i) {
      return a.preDst.length + clamp(a.poured || 0, 0, a.count);
    }
    return S.bottles[i] ? S.bottles[i].length : 0;
  }

  function drawBottles(t) {
    var anim = S.anim;

    // 그림자
    for (var i = 0; i < S.geom.length; i++) {
      if (anim && i === anim.from) continue;
      var lift = selLift(i);
      if (lift > 0.4) ART.drawLiftShadow(ctx, S.geom[i], lift);
      ART.drawShadow(ctx, S.geom[i], lift);
    }

    // 일반 병
    for (var j = 0; j < S.geom.length; j++) {
      if (anim && j === anim.from) continue;
      drawOne(j, t, anim);
    }

    // 붓고 있는 병은 맨 위에
    if (anim) {
      var gi = S.geom[anim.from];
      var a = anim;
      var poured = a.poured || 0;
      var base = a.preSrc.slice(0, Math.max(0, a.preSrc.length - a.count));
      var g = gi;
      ART.drawShadow(ctx, g, 18);
      ctx.save();
      var cx = g.cx + (a.mx || 0), cy = g.cy + (a.my || 0);
      ctx.translate(cx, cy);
      ctx.rotate(a.rotNow || 0);
      ctx.translate(-g.cx, -g.cy);
      var left = Math.max(0, a.count - poured);
      ART.drawBottle(ctx, g, base, {
        t: t,
        seed: anim.from,
        scale: 0.94,
        level: base.length + left,
        extra: left > 0.0005 ? { color: anim.color, amount: left } : null,
        wave: 1.6
      });
      ctx.restore();

      if (a.phase === 'pour' || (a.phase === 'move' && poured > 0)) {
        // 병 입구 위치
        var lipY = g.lipH * 0.5;
        var lx = 0, ly = -(g.h / 2) + lipY;
        var mxx = lx * Math.cos(a.rotNow) - ly * Math.sin(a.rotNow) + cx;
        var myy = lx * Math.sin(a.rotNow) + ly * Math.cos(a.rotNow) + cy;
        var gt = S.geom[anim.to];
        var inn = ART.innerRect(gt);
        var tgtLevel = Math.min(4, a.preDst.length + poured);
        var surfaceY = inn.y + inn.h - tgtLevel * (inn.h / 4);
        ART.drawStream(ctx, { x: mxx, y: myy + 2 }, { x: gt.cx + (a.mx ? 0 : 0), y: surfaceY }, anim.color, t, 3 + Math.min(1.4, a.count * 0.2));
      }
    }

    // 잔물결
    var tn = now();
    for (var r = 0; r < S.ripples.length; r++) {
      var rp = S.ripples[r];
      var gg = S.geom[rp.i];
      if (!gg) continue;
      var k = (tn - rp.t0) / 650;
      if (k >= 1) continue;
      var inn2 = ART.innerRect(gg);
      var lvl = Math.min(4, shownLevel(rp.i));
      var y = inn2.y + inn2.h - lvl * (inn2.h / 4);
      ctx.save();
      ctx.globalAlpha = (1 - k) * .5;
      ctx.beginPath();
      ctx.ellipse(gg.cx, y, inn2.w * 0.18 + k * inn2.w * 0.3, 2 + k * 3, 0, 0, Math.PI * 2);
      ctx.strokeStyle = ART.light(rp.color, 0.5);
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawOne(i, t, anim) {
    var g = S.geom[i];
    var units = S.bottles[i];
    var opt = { t: t, seed: i, cork: S.corks[i] || 0 };
    var glow = selEase(i);
    if (glow > 0.002) {
      // 테두리는 선택이 풀려도 같이 부드럽게 사라진다
      opt.selected = S.selected === i;
      opt.selGlow = glow;
      opt.lift = selLift(i);
    }
    if (S.shakes[i] && now() - S.shakes[i] < 320) {
      var k = 1 - (now() - S.shakes[i]) / 320;
      opt.shake = k;
    }
    if (anim && i === anim.to) {
      // 붓는 동안에는 붓기 전 물감(preDst)만 그리고, 부은 만큼만 위에 얹는다.
      // (이미 부은 뒤의 units 를 그대로 쓰면 poured 가 두 번 세어져 넘친다)
      var base = anim.preDst;
      var poured = clamp(anim.poured || 0, 0, anim.count);
      opt.level = base.length + poured;
      opt.extra = poured > 0.0005 ? { color: anim.color, amount: poured } : null;
      opt.wave = 2.2;
      ART.drawBottle(ctx, g, base, opt);
      return;
    }
    ART.drawBottle(ctx, g, units, opt);
  }

  /* ============================== 루프 ============================== */

  function loop(ts) {
    if (!S.running) return;
    requestAnimationFrame(loop);
    var t = ts / 1000;
    var dt = Math.min(0.05, Math.max(0, t - (S.time || t)));
    S.time = t;
    if (!S.ready) return;

    if (S.anim) updateAnim(now());
    stepSelection(dt);
    stepParticles(dt);
    checkStageClear();

    ctx.clearRect(0, 0, W, H);
    drawBackground();
    drawBottles(t);
    drawParticles();

    // 안내 문구
    var hint = $('#stageHint');
    if (hint) {
      if (S.hintUntil && now() < S.hintUntil) {
        hint.hidden = false;
      } else if (!hint.hidden && S.hintUntil) {
        hint.hidden = true;
      }
    }
  }

  /* ============================== 도구 ============================== */

  function undo() {
    if (S.locked) return;
    // 한 스테이지에 3번까지만 — 다 쓰면 버튼이 잠긴다
    if (S.undoLeft <= 0) {
      toast('되돌리기는 스테이지마다 ' + UNDO_MAX + '번까지 쓸 수 있어요');
      AUD.deny();
      return;
    }
    if (!S.history.length) return;
    var h = S.history.pop();
    S.undoLeft -= 1;
    S.bottles = h.bottles.map(function (b) { return b.slice(); });
    S.moves = h.moves;
    S.selected = -1;
    S.corks = {};
    for (var i = 0; i < S.bottles.length; i++) if (E.isComplete(S.bottles[i])) S.corks[i] = 1;
    if (S.clearShown && !E.isClear(S.bottles)) S.clearShown = false;
    updateHud();
    saveCurrent();
    AUD.soft();
    live('한 수 되돌렸습니다 · 되돌리기 ' + S.undoLeft + '번 남음');
  }

  function addBottle() {
    if (S.locked) return;
    if (S.maxAdd - S.added <= 0) {
      toast(S.maxAdd === 0
        ? '이 스테이지에서는 빈 병을 더 놓을 수 없어요'
        : '이 스테이지에서는 빈 병을 ' + S.maxAdd + '번까지 놓을 수 있어요');
      AUD.deny();
      return;
    }
    // 되돌리기 기록에도 같이 늘려 둔다
    S.history.forEach(function (h) { h.bottles.push([]); });
    S.bottles.push([]);
    S.added += 1;
    S.selected = -1;
    updateHud();
    layout();
    saveCurrent();
    AUD.add();
    toast('빈 병을 하나 놓았어요 · ' + (S.maxAdd - S.added) + '번 남음');
    live('빈 병 추가');
  }

  function restartStage() {
    S.bottles = E.clone(S.stage.bottles);
    S.moves = 0;
    S.added = 0;
    S.history = [];
    S.undoLeft = UNDO_MAX;
    S.selected = -1;
    S.selP = {};
    S.corks = {};
    S.shakes = {};
    S.particles.length = 0;
    S.ripples.length = 0;
    S.locked = false;
    S.anim = null;
    S.clearAt = 0;
    S.clearShown = false;
    layout();
    updateHud();
    saveCurrent();
    live('스테이지 다시 시작');
  }

  function toggleSound() {
    S.muted = !S.muted;
    AUD.setMuted(S.muted);
    STORE.saveSettings({ muted: S.muted });
    syncSound();
    if (!S.muted) { AUD.unlock(); AUD.tap(); }
    toast(S.muted ? '소리를 껐어요' : '소리를 켰어요');
  }

  function syncSound() {
    var b = $('#btnSound');
    if (!b) return;
    b.classList.toggle('muted', S.muted);
    b.setAttribute('aria-pressed', S.muted ? 'false' : 'true');
  }

  function showHint(text) {
    var el = $('#stageHint');
    if (!el) return;
    el.textContent = text;
    el.hidden = false;
  }

  /* ============================== 클리어 ============================== */

  /* 판이 정리되면 클리어 카드를 예약하고, 때가 되면 띄운다.
     붓기 연출이 밀리거나 예외가 나도 카드는 반드시 뜨도록 매 프레임 확인한다. */
  function checkStageClear() {
    if (!S.stage || S.clearShown) return;
    if (S.anim) return;
    if (!S.clearAt) {
      if (E.isClear(S.bottles)) S.clearAt = now() + 460;
      return;
    }
    if (now() < S.clearAt) return;
    S.clearAt = 0;
    if (E.isClear(S.bottles)) onStageClear();
  }

  function onStageClear() {
    if (!S.stage || S.clearShown) return;
    S.clearShown = true;
    S.clearAt = 0;

    var n = S.stage.n;
    var st = E.stars(S.moves, S.stage.par);
    var prev = S.cleared[n];
    var bestStars = prev ? Math.max(prev.s || 0, st) : st;

    S.cleared[n] = {
      m: Math.min(prev ? prev.m : 9999, S.moves),
      s: bestStars,
      at: Date.now()
    };
    if (n < TOTAL) S.unlocked = Math.max(S.unlocked, n + 1);
    saveCurrent();

    // 카드는 먼저 띄운다. 아래 연출에서 무슨 일이 있어도 화면은 남는다.
    var scrim = $('#clearScrim');
    if (scrim) scrim.hidden = false;

    try {
      AUD.clear();
      live('스테이지 ' + n + ' 완료');
      $('#clearEyebrow').textContent = n >= TOTAL ? 'ALL CLEAR' : 'STAGE CLEAR';
      setClearTitle(n);
      $('#clearRecord').textContent = '이동 ' + S.moves + ' · 기준 ' + S.stage.par;
      $('#clearBest').textContent = (prev && prev.m <= S.moves)
        ? ('최고 기록 ' + prev.m + '수')
        : (prev ? ('이전 기록 ' + prev.m + '수를 넘었어요!') : '첫 클리어!');
      renderClearStars(st);
      $('#btnNext').textContent = n >= TOTAL ? '목록' : '다음 스테이지';
      var chBtn = document.querySelector('#clearScrim .clear-challenge');
      if (chBtn) {
        chBtn.setAttribute('data-challenge-text',
          '컬러 워터 소트 스테이지 ' + n + ' · 별 ' + st + '개 클리어! 이동 ' + S.moves +
          '번(기준 ' + S.stage.par + '번), 내 기록 이길 수 있어?');
      }
      makeConfetti();
    } catch (e) { /* 연출이 실패해도 클리어 화면은 그대로 둔다 */ }

    // 🏆 랭킹 (ranking.js) — water-sort
    try {
      if (window.PlayRanking) {
        PlayRanking.result('water-sort', Object.keys(S.cleared).length, { into: '#clearScrim .clear-card' });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  /* 제목은 매번 새로 만든다. innerHTML 로 통째로 갈아 끼우면
     안에 있던 #clearStage 가 사라져 다음 클리어부터 예외가 난다. */
  function setClearTitle(n) {
    var title = $('#clearTitle');
    if (!title) return;
    title.textContent = '';
    if (n >= TOTAL) {
      title.textContent = '모든 스테이지를 마쳤어요';
      return;
    }
    title.appendChild(document.createTextNode('스테이지 '));
    var b = document.createElement('b');
    b.id = 'clearStage';
    b.textContent = n;
    title.appendChild(b);
    title.appendChild(document.createTextNode(' 완료'));
  }

  function renderClearStars(st) {
    var stars = $('#clearStars');
    if (!stars) return;
    stars.innerHTML = '';
    for (var i = 0; i < 3; i++) {
      var s = document.createElement('i');
      if (i < st) s.className = 'on';
      stars.appendChild(s);
    }
  }

  function makeConfetti() {
    var box = $('#clearSparkles');
    box.innerHTML = '';
    var colors = ['#f2c84b', '#2fb3a5', '#4a7bdc', '#ef7aa8', '#a8cf52', '#f2903c'];
    for (var i = 0; i < 26; i++) {
      var el = document.createElement('i');
      el.style.left = (6 + Math.random() * 88) + '%';
      el.style.top = (12 + Math.random() * 34) + '%';
      el.style.setProperty('--x', ((Math.random() - 0.5) * 130).toFixed(0) + 'px');
      el.style.setProperty('--y', (-30 - Math.random() * 80).toFixed(0) + 'px');
      el.style.setProperty('--d', (Math.random() * 0.5).toFixed(2) + 's');
      el.style.setProperty('--c', colors[i % colors.length]);
      el.style.width = el.style.height = (4 + Math.random() * 6).toFixed(1) + 'px';
      box.appendChild(el);
    }
  }

  function hideClear() {
    $('#clearScrim').hidden = true;
  }

  /* ============================== 스테이지 목록 ============================== */

  function scrollToBlock(block) {
    var sc = $('#stageList');
    var top = block.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;
    sc.scrollTop = Math.max(0, top - 4);
  }

  function openPanel() {
    renderChapterStrip();
    renderStageList();
    $('#panelScrim').hidden = false;
    $('#stagePanel').hidden = false;
    var cur = S.stage ? S.stage.n : 1;
    var block = document.querySelector('.chapter-block[data-ch="' + chapterOf(cur) + '"]');
    if (block) {
      setTimeout(function () {
        scrollToBlock(block);
      }, 40);
    }
  }

  function closePanel() {
    $('#panelScrim').hidden = true;
    $('#stagePanel').hidden = true;
  }

  function clearedIn(ch) {
    var c = 0;
    for (var i = ch * 30 + 1; i <= ch * 30 + 30; i++) if (S.cleared[i]) c++;
    return c;
  }

  function renderChapterStrip() {
    var strip = $('#chapterStrip');
    strip.innerHTML = '';
    var curCh = S.stage ? chapterOf(S.stage.n) : 0;
    CHAPTERS.forEach(function (ch, idx) {
      var b = document.createElement('button');
      b.className = 'chap' + (idx === curCh ? ' active' : '') + (clearedIn(idx) >= 30 ? ' done' : '');
      b.textContent = (idx + 1) + '장 ' + ch.name;
      b.setAttribute('role', 'tab');
      b.addEventListener('click', function () {
        var block = document.querySelector('.chapter-block[data-ch="' + idx + '"]');
        if (block) {
          scrollToBlock(block);
          Array.prototype.forEach.call(strip.children, function (c) { c.classList.remove('active'); });
          b.classList.add('active');
        }
      });
      strip.appendChild(b);
    });
    var total = Object.keys(S.cleared).length;
    $('#clearCount').textContent = total;
  }

  function renderStageList() {
    var box = $('#stageList');
    box.innerHTML = '';
    var cur = S.stage ? S.stage.n : 0;
    for (var ch = 0; ch < 10; ch++) {
      var block = document.createElement('section');
      block.className = 'chapter-block';
      block.dataset.ch = ch;
      var h = document.createElement('h3');
      h.innerHTML = (ch + 1) + '장 · ' + CHAPTERS[ch].name +
        ' <span>' + (ch * 30 + 1) + '–' + (ch * 30 + 30) + ' · ' + clearedIn(ch) + '/30 · ' +
        chapterColors(ch) + '</span>';
      block.appendChild(h);

      var grid = document.createElement('div');
      grid.className = 'stage-grid';
      for (var i = ch * 30 + 1; i <= ch * 30 + 30; i++) {
        (function (n) {
          var cell = document.createElement('button');
          var locked = n > S.unlocked;
          var rec = S.cleared[n];
          cell.className = 'stage-cell' + (locked ? ' locked' : '') + (rec ? ' cleared' : '') + (n === cur ? ' current' : '');
          cell.setAttribute('aria-label', '스테이지 ' + n + (locked ? ' 잠김' : rec ? ' 완료' : ''));
          if (locked) {
            cell.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/></svg>';
          } else {
            var stars = '';
            if (rec) {
              stars = '<span class="stars">';
              for (var s = 0; s < 3; s++) stars += '<i class="' + (s < (rec.s || 1) ? 'on' : '') + '"></i>';
              stars += '</span>';
            }
            cell.innerHTML = '<span>' + n + '</span>' + (stars || '<span class="stars"></span>');
            cell.addEventListener('click', function () {
              if (S.locked && S.anim) return;
              startStage(n, n === (S.current && S.current.stage));
            });
          }
          grid.appendChild(cell);
        })(i);
      }
      block.appendChild(grid);
      box.appendChild(block);
    }
  }

  /* ============================== 공개 ============================== */

  global.WSGame = {
    init: init,
    startStage: startStage,
    state: S,
    _pour: function (a, b) { startPour(a, b, E.canPour(S.bottles, a, b)); },
    _layout: layout,
    _save: saveCurrent,
    _selLift: selLift,
    _selEase: selEase
  };
})(window);

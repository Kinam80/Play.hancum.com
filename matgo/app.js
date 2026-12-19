/* =====================================================================
   치매예방 한판 맞고 — 화면 앱 (홈 · AI 대전 · 친구 초대 1:1 · 점수판)
   ---------------------------------------------------------------------
   · AI 대전: engine.js + ai.js 로 이 기기에서 바로 진행
   · 친구 초대 1:1: https://api.hancum.com/api/matgo/* 방 API 와 1.2초 폴링
   · 언제나 같은 view(마스킹된 상태) 모양으로 그려서 두 모드가 똑같이 동작합니다
   ===================================================================== */
(function () {
  'use strict';

  var Cards = window.MatgoCards;
  var Engine = window.MatgoEngine;
  var AI = window.MatgoAI;

  var API_BASE = 'https://api.hancum.com';
  var INVITE_BASE = 'https://play.hancum.com/matgo/';
  var POLL_MS = 1200;

  var STORE = {
    points: 'matgo.points.v1',
    records: 'matgo.records.v1',
    sound: 'matgo.sound.v1',
    big: 'matgo.bigmonth.v1',
    level: 'matgo.level.v1'
  };

  var LEVEL_NAMES = { easy: '초급', medium: '중급', hard: '고수' };
  var LEVEL_DESC = {
    easy: '초급: 천천히, 편하게! AI가 실수도 많이 해요.',
    medium: '중급: 제법 셉니다. 먹을 패는 놓치지 않아요.',
    hard: '고수: 족보와 배수까지 계산하는 진짜 상대!'
  };
  var PILE_LABELS = { gwang: '광', yeolkkeut: '열끗', tti: '띠', pi: '피' };
  var PILE_ORDER = ['gwang', 'yeolkkeut', 'tti', 'pi'];

  function $(id) { return document.getElementById(id); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  function safeGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function safeSet(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* 사생활 모드 등 */ } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /* ------------------------------------------------------------ 상태 */
  var app = {
    screen: 'home',
    aiLevel: 'easy',
    sound: true,
    bigMonth: false,
    points: 1000,
    records: null,
    mode: null, // 'ai' | 'online'
    localState: null,
    view: null,
    lastSeq: 0,
    pendingCard: null,
    recentCards: null,
    recentTimer: null,
    log: [],
    tableMessage: '',
    room: { code: null, token: null, playerId: null },
    pollTimer: null,
    pollFails: 0,
    aiTimer: null,
    actionBusy: false,
    gen: 0,
    countedKey: null,
    resultFor: null,
    prevScores: { me: null, opp: null },
    soundCtx: null,
    toastTimer: null
  };

  /* ------------------------------------------------------------ 저장소 */
  function defaultRecords() {
    return { todayDate: todayStr(), rounds: 0, wins: 0, streak: 0, bestStreak: 0, bestScore: 0, totalRounds: 0, totalWins: 0 };
  }
  function loadRecords() {
    var r = defaultRecords();
    try {
      var raw = safeGet(STORE.records);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          for (var k in r) if (parsed[k] !== undefined && typeof parsed[k] === typeof r[k]) r[k] = parsed[k];
        }
      }
    } catch (e) { /* 기본값 */ }
    if (r.todayDate !== todayStr()) {
      r.todayDate = todayStr();
      r.rounds = 0;
      r.wins = 0;
    }
    return r;
  }
  function saveRecords() { safeSet(STORE.records, JSON.stringify(app.records)); }
  function loadPoints() {
    var raw = parseInt(safeGet(STORE.points), 10);
    return isFinite(raw) && raw >= 0 ? raw : 1000;
  }
  function savePoints() { safeSet(STORE.points, String(app.points)); }
  function refillPoints() {
    app.points = 1000;
    savePoints();
    renderPoints();
    if (app.view) renderScorePanel(app.view);
    toast('🪙 무료로 1000점을 채웠어요!');
  }
  function renderPoints() {
    $('homePoints').textContent = String(app.points);
    var pill = $('homePointsPill');
    if (app.points <= 0) {
      pill.classList.add('is-empty');
      pill.title = '눌러서 무료로 1000점 충전';
      $('homePoints').textContent = '0 · 충전';
    } else {
      pill.classList.remove('is-empty');
      pill.title = '무료 가상 점수';
    }
  }
  function renderRecords() {
    var r = app.records;
    $('recRounds').textContent = String(r.rounds);
    $('recWinRate').textContent = r.rounds > 0 ? Math.round((r.wins / r.rounds) * 100) + '%' : '—';
    $('recBest').textContent = String(r.bestScore);
    $('recStreak').textContent = String(r.bestStreak);
  }
  function recordOutcome(me, winner, finalPoints, isNaegari) {
    var r = app.records;
    if (r.todayDate !== todayStr()) {
      r.todayDate = todayStr();
      r.rounds = 0;
      r.wins = 0;
    }
    r.rounds += 1;
    r.totalRounds += 1;
    if (!isNaegari) {
      if (winner === me) {
        r.wins += 1;
        r.totalWins += 1;
        r.streak += 1;
        if (r.streak > r.bestStreak) r.bestStreak = r.streak;
        if (finalPoints > r.bestScore) r.bestScore = finalPoints;
        app.points += finalPoints;
      } else {
        r.streak = 0;
        app.points = Math.max(0, app.points - finalPoints);
      }
      savePoints();
    }
    saveRecords();
    renderRecords();
    renderPoints();
  }

  /* ------------------------------------------------------------ 소리 */
  function audioCtx() {
    if (!app.sound) return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!app.soundCtx) app.soundCtx = new AC();
      if (app.soundCtx.state === 'suspended') app.soundCtx.resume();
      return app.soundCtx;
    } catch (e) { return null; }
  }
  function tone(freq, dur, type, gain, delay, slideTo) {
    var ctx = audioCtx();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain || 0.06, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g); g.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + dur + 0.03);
    } catch (e) { /* 소리 실패는 조용히 */ }
  }
  function noise(dur, gain, delay) {
    var ctx = audioCtx();
    if (!ctx) return;
    try {
      var t0 = ctx.currentTime + (delay || 0);
      var len = Math.max(1, Math.floor(ctx.sampleRate * dur));
      var buf = ctx.createBuffer(1, len, ctx.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var g = ctx.createGain();
      g.gain.setValueAtTime(gain || 0.1, t0);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(g); g.connect(ctx.destination);
      src.start(t0);
    } catch (e) { /* 조용히 */ }
  }
  var Sfx = {
    tap: function () { tone(620, 0.05, 'triangle', 0.045); },
    card: function () { noise(0.07, 0.12); tone(240, 0.07, 'sine', 0.05, 0, 160); },
    match: function () { tone(660, 0.09, 'sine', 0.06); tone(880, 0.13, 'sine', 0.06, 0.08); },
    special: function () { [660, 880, 1100, 1320].forEach(function (f, i) { tone(f, 0.1, 'triangle', 0.055, i * 0.07); }); },
    bbuck: function () { tone(170, 0.28, 'sawtooth', 0.06); tone(120, 0.3, 'square', 0.035, 0.05); },
    bonus: function () { [880, 1174, 1568].forEach(function (f, i) { tone(f, 0.12, 'sine', 0.05, i * 0.06); }); },
    shake: function () { noise(0.16, 0.08); tone(300, 0.16, 'triangle', 0.05, 0, 520); },
    bomb: function () { noise(0.25, 0.18); tone(95, 0.38, 'sawtooth', 0.09, 0, 45); tone(700, 0.25, 'triangle', 0.05, 0.05, 180); },
    go: function () { [523, 659, 784].forEach(function (f, i) { tone(f, 0.16, 'triangle', 0.07, i * 0.1); }); },
    stop: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.2, 'triangle', 0.075, i * 0.11); }); },
    win: function () { [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.24, 'sine', 0.07, i * 0.12); }); },
    lose: function () { [440, 392, 330, 262].forEach(function (f, i) { tone(f, 0.24, 'sine', 0.055, i * 0.14); }); },
    error: function () { tone(210, 0.14, 'square', 0.045); }
  };
  function syncSoundUI() {
    var on = app.sound;
    $('toggleSound').checked = on;
    var ico = on ? '🔊' : '🔇';
    $('btnSoundHome').textContent = ico;
    $('btnSoundGame').textContent = ico;
    $('btnSoundHome').setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    $('btnSoundGame').setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
  }
  function toggleSound() {
    app.sound = !app.sound;
    safeSet(STORE.sound, app.sound ? '1' : '0');
    syncSoundUI();
    if (app.sound) { Sfx.tap(); toast('🔊 소리를 켰어요'); } else toast('🔇 소리를 껐어요');
  }
  function syncBigMonthUI() {
    $('toggleBigMonth').checked = app.bigMonth;
    $('app').classList.toggle('big-month', app.bigMonth);
  }
  function toggleBigMonth(checked) {
    app.bigMonth = !!checked;
    safeSet(STORE.big, app.bigMonth ? '1' : '0');
    syncBigMonthUI();
    toast(app.bigMonth ? '🔢 월 숫자를 크게 보여 드려요' : '월 숫자를 보통 크기로 되돌렸어요');
  }

  /* ------------------------------------------------------------ 토스트 */
  function toast(msg, ms) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.remove('is-hidden');
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(function () { el.classList.add('is-hidden'); }, ms || 2200);
  }

  /* ------------------------------------------------------------ 화면 전환 */
  function showScreen(name) {
    app.screen = name;
    $('screenHome').classList.toggle('is-hidden', name !== 'home');
    $('screenGame').classList.toggle('is-hidden', name !== 'game');
    document.body.classList.toggle('in-game', name === 'game');
    if (name !== 'game') window.scrollTo(0, 0);
  }

  /* ------------------------------------------------------------ 카드 HTML */
  function cardHtml(id, extraClass, attrs) {
    var c = Cards.CARD_MAP[id];
    if (!c) return '';
    return '<div class="card ' + (extraClass || '') + '" data-card="' + id + '" role="img" aria-label="' + c.name + '"' + (attrs || '') + '>' + Cards.cardSvg(id) + '</div>';
  }
  function backHtml() {
    return '<div class="card is-back" aria-hidden="true">' + Cards.cardBackSvg() + '</div>';
  }

  // 50장 그림 미리 받아 두기 — 판이 열리자마자 카드가 빈칸 없이 바로 보이게
  var preloaded = {};
  function preloadCards() {
    if (typeof Image === 'undefined' || !Cards.CARD_ART) return;
    Cards.CARDS.forEach(function (c) {
      var art = Cards.CARD_ART[c.id];
      if (!art || preloaded[c.id]) return;
      var im = new Image();
      im.src = art.file;
      preloaded[c.id] = im;
    });
  }

  function renderCaptured(el, captured) {
    var html = '';
    var groups = [];
    PILE_ORDER.forEach(function (group) {
      var ids = (captured && captured[group]) || [];
      if (ids.length) groups.push([group, ids]);
    });
    // 한 줄에 다 보이도록: 폰에서는 종류가 4가지면 미니 패를 2장씩만 줄여 보여 줍니다
    var vw = window.innerWidth || 390;
    var maxShow = vw >= 900 ? 10 : (groups.length >= 4 ? 2 : (vw >= 360 ? 3 : 2));
    groups.forEach(function (pair) {
      var group = pair[0], ids = pair[1];
      var shown = ids.slice(0, maxShow).map(function (id) { return cardHtml(id, 'mini'); }).join('');
      var more = ids.length > maxShow ? '<span class="pile-more">+' + (ids.length - maxShow) + '</span>' : '';
      html += '<div class="pile"><span class="pile-k">' + PILE_LABELS[group] + ' ' + ids.length + '</span><span class="pile-cards">' + shown + more + '</span></div>';
    });
    if (!groups.length) html = '<span class="pile-empty">아직 먹은 패가 없어요</span>';
    el.innerHTML = html;
  }

  /* ------------------------------------------------------------ 한 화면 고정: 바닥 패를 남은 칸에 맞게 줄여 배치 */
  function fitFloor() {
    var el = $('floor');
    if (!el) return;
    var cards = el.querySelectorAll('.card');
    if (!cards.length) {
      el.style.removeProperty('--fw');
      el.style.removeProperty('--cols');
      return;
    }
    var cs = window.getComputedStyle(el);
    var padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
    var padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0;
    var gap = parseFloat(cs.columnGap) || 5;
    var rowGap = parseFloat(cs.rowGap) || gap;
    var W = el.clientWidth - padL - padR;
    var H = el.clientHeight - padT - padB;
    if (W <= 0 || H <= 0) return;
    var n = cards.length;
    var RATIO = 168.2 / 103.2;
    var vw = window.innerWidth || 390;
    var maxW = vw >= 900 ? 112 : (vw >= 600 ? 92 : 82);
    var best = null;
    for (var c = 1; c <= n; c++) {
      var rows = Math.ceil(n / c);
      var wW = (W - (c - 1) * gap) / c;
      var wH = (H - (rows - 1) * rowGap) / (rows * RATIO);
      var w = Math.min(wW, wH, maxW);
      var rem = n % c || c;
      var score = w + (rem === c ? 2 : 0) + (rem >= c - 1 ? 0.4 : 0) - rows * 0.01;
      if (!best || score > best.score) best = { c: c, w: w, score: score };
    }
    var cw = Math.max(22, Math.floor(best.w * 10) / 10);
    el.style.setProperty('--cols', String(best.c));
    el.style.setProperty('--fw', cw + 'px');
  }

  /* ------------------------------------------------------------ 이벤트 처리 */
  function processEvents(view, previousSeq) {
    var events = (view.events || []).filter(function (ev) { return ev.seq > previousSeq; }).sort(function (a, b) { return a.seq - b.seq; });
    if (!events.length) return;
    var recent = app.recentCards ? new Set(app.recentCards) : new Set();
    events.forEach(function (ev) {
      var msg = ev.message || '';
      if (ev.type === 'round_start') {
        var dealerName = (view.names && view.names[ev.dealer]) || (ev.dealer === view.you ? '나' : '상대');
        msg = '🎴 ' + ev.round + '판 시작! ' + (ev.dealer === view.you ? '내가' : dealerName + ' 님이') + ' 선(先)입니다.'
          + (ev.bonus_taken && ev.bonus_taken.length ? ' 바닥 보너스 패는 선이 가져갔어요.' : '');
        if (ev.chongtong && ev.message) msg = ev.message;
        Sfx.card();
      }
      if (msg) {
        app.tableMessage = msg;
        app.log.unshift(msg);
        if (app.log.length > 14) app.log.length = 14;
      }
      var ids = [];
      if (ev.card) ids.push(ev.card);
      (ev.captured || []).forEach(function (x) { ids.push(x); });
      (ev.cards || []).forEach(function (x) { ids.push(x); });
      (ev.returned || []).forEach(function (x) { ids.push(x); });
      ids.forEach(function (x) { recent.add(x); });

      // 효과음
      if (ev.type === 'shake') Sfx.shake();
      else if (ev.type === 'bomb') Sfx.bomb();
      else if (ev.type === 'go') Sfx.go();
      else if (ev.type === 'stop') Sfx.stop();
      else if (ev.type === 'gujin') Sfx.tap();
      else if (ev.type === 'play' || ev.type === 'draw') {
        var r = ev.result;
        if (r === 'jjok' || r === 'ddadak' || r === 'bbuck_eat') Sfx.special();
        else if (r === 'bbuck') Sfx.bbuck();
        else if (r === 'bonus') Sfx.bonus();
        else if (r === 'match') Sfx.match();
        else if (r === 'floor' || r === 'empty') Sfx.card();
        else Sfx.card();
      }
    });
    app.recentCards = Array.from(recent);
    clearTimeout(app.recentTimer);
    app.recentTimer = setTimeout(function () {
      app.recentCards = null;
      if (app.screen === 'game' && app.view) { renderGame(); }
    }, 900);
  }

  /* ------------------------------------------------------------ 게임 렌더 */
  function namesOf(view) {
    var you = view.you, other = 1 - you;
    return {
      you: you, other: other,
      myName: (view.names && view.names[you]) || '나',
      oppName: (view.names && view.names[other]) || '상대'
    };
  }

  function canPlayNow(view) {
    return !!(view && view.phase === 'turn' && view.turn === view.you && view.legal && view.legal.can_play && !app.actionBusy);
  }

  function renderGame() {
    var view = app.view;
    if (!view) return;
    var nm = namesOf(view);
    var myScore = view.scores[String(nm.you)] || { total: 0, display_total: 0, lines: [] };
    var oppScore = view.scores[String(nm.other)] || { total: 0, display_total: 0, lines: [] };

    // 상단 배지
    if (app.mode === 'ai') {
      $('modeBadge').textContent = '🤖 AI · ' + (LEVEL_NAMES[app.aiLevel] || '초급');
      $('roomBadge').classList.add('is-hidden');
    } else {
      $('modeBadge').textContent = '👥 1:1 대전';
      $('roomBadge').textContent = '방 ' + (view.room_code || app.room.code || '');
      $('roomBadge').classList.remove('is-hidden');
    }
    $('roundBadge').textContent = view.round + '판';

    // 점수 (변하면 톡 튀는 애니메이션)
    $('myScoreTop').textContent = String(myScore.display_total);
    $('oppScoreTop').textContent = String(oppScore.display_total);
    var myPill = $('myScore'), oppPill = $('oppScore');
    myPill.textContent = myScore.display_total + '점';
    oppPill.textContent = oppScore.display_total + '점';
    if (app.prevScores.me !== null && app.prevScores.me !== myScore.display_total) {
      myPill.classList.remove('pop'); void myPill.offsetWidth; myPill.classList.add('pop');
    }
    if (app.prevScores.opp !== null && app.prevScores.opp !== oppScore.display_total) {
      oppPill.classList.remove('pop'); void oppPill.offsetWidth; oppPill.classList.add('pop');
    }
    app.prevScores.me = myScore.display_total;
    app.prevScores.opp = oppScore.display_total;

    // 이름 · 아바타 · 선 · 차례
    $('myName').textContent = nm.myName;
    $('oppName').textContent = nm.oppName;
    $('oppAvatar').textContent = app.mode === 'ai' ? '🤖' : '🧑';
    $('myAvatar').textContent = '🙋';
    $('myDealer').classList.toggle('is-hidden', view.dealer !== nm.you);
    $('oppDealer').classList.toggle('is-hidden', view.dealer !== nm.other);
    var isMyTurn = view.turn === nm.you;
    $('myTurnBadge').classList.toggle('is-on', isMyTurn && (view.phase === 'turn' || view.phase === 'go_stop'));
    $('oppTurnBadge').classList.toggle('is-on', !isMyTurn && (view.phase === 'turn' || view.phase === 'go_stop'));

    // 차례 안내
    $('deckCount').textContent = String(view.deck_count);
    var turnChip = $('turnInfo');
    turnChip.classList.remove('is-wait');
    if (view.phase === 'waiting') {
      turnChip.textContent = '상대 입장 대기';
      turnChip.classList.add('is-wait');
    } else if (view.phase === 'round_over') {
      turnChip.textContent = '판이 끝났어요';
    } else if (view.phase === 'go_stop') {
      if (isMyTurn) turnChip.textContent = '고 또는 스톱을 고르세요!';
      else { turnChip.textContent = '상대가 고/스톱 고르는 중…'; turnChip.classList.add('is-wait'); }
    } else if (isMyTurn) {
      turnChip.textContent = '내 차례 — 패를 내세요';
    } else {
      turnChip.textContent = '상대 차례를 기다리는 중…';
      turnChip.classList.add('is-wait');
    }

    // 바닥
    var floorEl = $('floor');
    var playable = canPlayNow(view);
    if (app.pendingCard) {
      var pMonth = Cards.CARD_MAP[app.pendingCard].month;
      var matchIds = view.floor.filter(function (id) { return Cards.CARD_MAP[id].month === pMonth; });
      floorEl.innerHTML = view.floor.map(function (id) {
        var cls = 'floor-card';
        if (matchIds.indexOf(id) >= 0) cls += ' is-matchable';
        else cls += ' is-dim';
        if (app.recentCards && app.recentCards.indexOf(id) >= 0) cls += ' is-recent';
        return cardHtml(id, cls, matchIds.indexOf(id) >= 0 ? ' tabindex="0" role="button" data-floor="' + id + '"' : '');
      }).join('') || '<span class="floor-empty">바닥이 비어 있어요</span>';
      floorEl.querySelectorAll('.is-matchable').forEach(function (el) {
        el.addEventListener('click', function () { onFloorCardClick(el.getAttribute('data-floor')); });
        el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFloorCardClick(el.getAttribute('data-floor')); } });
      });
    } else {
      floorEl.innerHTML = view.floor.map(function (id) {
        var cls = 'floor-card';
        if (app.recentCards && app.recentCards.indexOf(id) >= 0) cls += ' is-recent';
        return cardHtml(id, cls);
      }).join('') || '<span class="floor-empty">바닥이 비어 있어요</span>';
    }

    // 상대 손패(뒤집힌 패 수만큼)
    var backs = '';
    for (var i = 0; i < view.opponent_hand_count; i++) backs += backHtml();
    $('oppHand').innerHTML = backs || '<span class="pile-empty">손에 패가 없어요</span>';

    // 먹은 패
    renderCaptured($('oppCaptured'), view.captured[String(nm.other)]);
    renderCaptured($('myCaptured'), view.captured[String(nm.you)]);

    // 내 손패
    var handEl = $('hand');
    var sortedHand = view.hand.slice().sort(function (a, b) {
      var ca = Cards.CARD_MAP[a], cb = Cards.CARD_MAP[b];
      if (ca.month !== cb.month) return ca.month - cb.month;
      return a < b ? -1 : (a > b ? 1 : 0);
    });
    handEl.innerHTML = sortedHand.map(function (id) {
      var cls = '';
      if (app.pendingCard === id) cls += ' is-selected';
      if (!playable) cls += ' is-disabled';
      else {
        var m = Cards.CARD_MAP[id].month;
        if (m && view.floor.some(function (fid) { return Cards.CARD_MAP[fid].month === m; })) cls += ' is-playable-hint';
      }
      if (app.recentCards && app.recentCards.indexOf(id) >= 0) cls += ' is-recent';
      return cardHtml(id, cls, ' data-hand="' + id + '" role="button" tabindex="' + (playable ? '0' : '-1') + '" aria-disabled="' + (playable ? 'false' : 'true') + '"');
    }).join('');
    handEl.querySelectorAll('.card').forEach(function (el) {
      var id = el.getAttribute('data-hand');
      el.addEventListener('click', function () { onHandCardClick(id); });
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onHandCardClick(id); }
      });
    });

    // 추가 버튼(흔들기·폭탄)
    var extra = $('extraActions');
    var legal = view.legal || {};
    var extraHtml = '';
    if (playable) {
      (legal.shake_months || []).forEach(function (m) {
        extraHtml += '<button type="button" class="btn shake-btn" data-shake="' + m + '">🌀 ' + m + '월 흔들기 (×2)</button>';
      });
      (legal.bomb_months || []).forEach(function (m) {
        extraHtml += '<button type="button" class="btn bomb-btn" data-bomb="' + m + '">💥 ' + m + '월 폭탄!</button>';
      });
    }
    extra.innerHTML = extraHtml;
    extra.querySelectorAll('[data-shake]').forEach(function (btn) {
      btn.addEventListener('click', function () { doAction({ type: 'shake', month: Number(btn.getAttribute('data-shake')) }); });
    });
    extra.querySelectorAll('[data-bomb]').forEach(function (btn) {
      btn.addEventListener('click', function () { doAction({ type: 'bomb', month: Number(btn.getAttribute('data-bomb')) }); });
    });

    // 고 / 스톱
    var gs = $('goStopBar');
    var showGS = view.phase === 'go_stop' && isMyTurn && (legal.can_stop || legal.can_go);
    gs.classList.toggle('is-hidden', !showGS);
    $('btnStop').disabled = !legal.can_stop;
    $('btnGo').classList.toggle('is-hidden', !legal.can_go);

    // 힌트 문구
    var hint = $('handHint');
    if (view.phase === 'round_over') hint.textContent = '판이 끝났어요. 결과를 확인해 주세요.';
    else if (app.pendingCard) hint.textContent = '바닥에서 맞출 패를 골라 주세요. (취소: 내 패를 다시 누르기)';
    else if (view.phase === 'go_stop' && isMyTurn) hint.textContent = '7점을 넘었어요! 더 갈까요(고), 멈출까요(스톱)?';
    else if (playable) hint.textContent = '내 차례예요. 낼 패를 콕 눌러 주세요.';
    else if (isMyTurn && app.actionBusy) hint.textContent = '보내는 중…';
    else hint.textContent = '상대 차례를 기다리는 중이에요.';

    // 안내 메시지
    var msgEl = $('tableMessage');
    var msg = app.tableMessage || '큰 글씨로 편하게 즐겨 보세요.';
    msgEl.textContent = msg;
    var bigMsg = /쪽!|따닥!|뻑|폭탄|고!|스톱|쓰리뻑|나가리|흔들기|보너스 패/.test(msg);
    msgEl.classList.toggle('is-big', bigMsg);

    // 이벤트 로그
    var logEl = $('eventLog');
    logEl.innerHTML = app.log.slice(0, 10).map(function (t) { return '<li>' + escapeHtml(t) + '</li>'; }).join('');

    renderScorePanel(view);
    renderLiveCalc(view);
    fitFloor();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; });
  }

  function scoreLinesHtml(score) {
    var lines = (score && score.lines) || [];
    if (!lines.length) return '<li class="empty">아직 점수가 없어요</li>';
    return lines.map(function (l) { return '<li><span>' + escapeHtml(l.label) + '</span><b>+' + l.points + '점</b></li>'; }).join('');
  }

  function renderScorePanel(view) {
    var nm = namesOf(view);
    var myScore = view.scores[String(nm.you)];
    var oppScore = view.scores[String(nm.other)];
    $('scNameMe').textContent = (nm.myName === '나' || nm.myName === '나') ? '나' : nm.myName + ' (나)';
    $('scNameOpp').textContent = nm.oppName;
    $('scTotalMe').textContent = myScore.display_total + '점';
    $('scTotalOpp').textContent = oppScore.display_total + '점';
    $('scLinesMe').innerHTML = scoreLinesHtml(myScore);
    $('scLinesOpp').innerHTML = scoreLinesHtml(oppScore);

    var goMe = $('scGoMe'), goOpp = $('scGoOpp');
    if (myScore.go_count > 0) {
      goMe.classList.remove('is-hidden');
      goMe.textContent = '🔥 ' + myScore.go_count + '고 진행 중 — 원점수 ' + myScore.total + '점 + 고 보너스 ' + myScore.go_count + '점';
    } else goMe.classList.add('is-hidden');
    if (oppScore.go_count > 0) {
      goOpp.classList.remove('is-hidden');
      goOpp.textContent = '🔥 ' + oppScore.go_count + '고 진행 중 — 원점수 ' + oppScore.total + '점 + 고 보너스 ' + oppScore.go_count + '점';
    } else goOpp.classList.add('is-hidden');

    var gujinEl = $('gujinToggle');
    if (myScore.has_gujin) {
      gujinEl.classList.remove('is-hidden');
      var pref = (view.gujin_pref && view.gujin_pref[String(nm.you)]) || 'auto';
      var canGujin = !!(view.legal && view.legal.can_gujin);
      gujinEl.querySelectorAll('button').forEach(function (b) {
        b.classList.toggle('is-on', b.getAttribute('data-pref') === pref);
        b.disabled = !canGujin;
      });
      var opts = myScore.gujin_options || {};
      if (opts.yeolkkeut_total !== undefined) {
        gujinEl.title = '열끗으로: ' + opts.yeolkkeut_total + '점 / 쌍피로: ' + opts.pi_total + '점';
      }
    } else {
      gujinEl.classList.add('is-hidden');
    }

    // 점수가 0이면 충전 안내 버튼
    renderPoints();
  }

  function renderLiveCalc(view) {
    var body = $('liveCalcBody');
    if (!body || !view) return;
    var nm = namesOf(view);
    var myScore = view.scores[String(nm.you)];
    var oppScore = view.scores[String(nm.other)];
    function cardHtml2(name, score) {
      var lines = (score.lines || []).map(function (l) { return '<div class="lc-line"><span>' + escapeHtml(l.label) + '</span><b>+' + l.points + '점</b></div>'; }).join('');
      return '<div class="lc-card"><div class="lc-head"><span>' + escapeHtml(name) + '</span><span>' + score.display_total + '점</span></div>'
        + (lines || '<div class="lc-empty">아직 점수가 없어요</div>')
        + (score.go_count ? '<div class="lc-note">고 ' + score.go_count + '번 (+' + score.go_count + '점) 포함</div>' : '')
        + '</div>';
    }
    body.innerHTML = cardHtml2(nm.myName + ' (나)', myScore) + cardHtml2(nm.oppName, oppScore)
      + '<p class="lc-note">지금은 원점수 + 고 보너스만 보여 드려요. 스톱하면 피박·광박·고박·멍박·흔들기 배수가 붙어요.</p>';
  }

  /* ------------------------------------------------------------ 게임 진입 · 보기 적용 */
  function resetGameUi() {
    app.pendingCard = null;
    app.recentCards = null;
    app.log = [];
    app.tableMessage = '';
    app.countedKey = null;
    app.resultFor = null;
    app.prevScores = { me: null, opp: null };
    $('resultModal').classList.add('is-hidden');
    $('board').classList.remove('show-score');
    $('sheetBackdrop').classList.add('is-hidden');
  }

  function applyView(view, opts) {
    opts = opts || {};
    if (!view) return;
    var prevSeq = app.mode === app.viewMode && app.lastSeq ? app.lastSeq : 0;
    // 새 판이 시작되면(리매치) 결과 모달·로그 정리
    if (view.phase === 'turn' && (view.round !== (app.view && app.view.round) || (app.view && app.view.phase === 'round_over'))) {
      $('resultModal').classList.add('is-hidden');
      app.resultFor = null;
      app.countedKey = null;
      app.pendingCard = null;
      app.log = [];
      app.tableMessage = '';
      app.prevScores = { me: null, opp: null };
      prevSeq = app.lastSeq;
    }
    app.view = view;
    app.viewMode = app.mode;
    processEvents(view, prevSeq);
    app.lastSeq = view.seq;
    if (app.screen !== 'game') showScreen('game');
    renderPoints();
    renderGame();
    if (view.phase === 'round_over' && view.result) {
      handleRoundOver(view);
    }
    if (app.mode === 'ai') scheduleAI();
  }

  /* ------------------------------------------------------------ 결과 처리 */
  function handleRoundOver(view) {
    var result = view.result;
    var me = view.you;
    var key = view.round + '|' + result.reason + '|' + result.winner + '|' + result.final_points + '|' + result.base;
    if (app.countedKey === key) {
      renderResult(view);
      return;
    }
    app.countedKey = key;
    var isNaegari = result.winner === null || result.winner === undefined;
    recordOutcome(me, result.winner, result.final_points || 0, isNaegari);
    if (!isNaegari) {
      if (result.winner === me) Sfx.win(); else Sfx.lose();
    } else {
      Sfx.stop();
    }
    renderResult(view);
  }

  function renderResult(view) {
    var result = view.result;
    var nm = namesOf(view);
    var me = nm.you;
    var isNaegari = result.winner === null || result.winner === undefined;
    var won = !isNaegari && result.winner === me;
    $('resultEmoji').textContent = isNaegari ? '🤝' : (won ? '🎉' : '😢');
    $('resultTitle').textContent = isNaegari ? '나가리 (무효)' : (won ? '이겼어요!' : '아쉽게 졌어요');
    $('resultSub').textContent = (result.label || '') + (isNaegari ? ' — 아무도 7점을 넘지 못했어요.' : ' — ' + (won ? '한 판 잘 치셨어요!' : '다음 판에 꼭 이겨요!'));
    $('resultScore').textContent = isNaegari ? '무효' : (result.final_points + '점');

    var winnerScore = result.score || (result.winner === 0 || result.winner === 1 ? view.scores[String(result.winner)] : null);
    var loserScore = result.opponent_score || (result.winner === 0 || result.winner === 1 ? view.scores[String(1 - result.winner)] : null);
    var bd = '';
    if (!isNaegari && winnerScore) {
      bd += '<div class="rb-row rb-title"><span>' + escapeHtml(result.winner === me ? '내 족보' : '상대 족보') + '</span><span>' + winnerScore.total + '점</span></div>';
      (winnerScore.lines || []).forEach(function (l) {
        bd += '<div class="rb-row"><span>· ' + escapeHtml(l.label) + '</span><b>+' + l.points + '</b></div>';
      });
      if (result.go_bonus > 0) bd += '<div class="rb-row"><span>· 고 보너스 (' + result.go_count + '고)</span><b>+' + result.go_bonus + '</b></div>';
      bd += '<div class="rb-row rb-title"><span>합계</span><span>' + result.score_with_go + '점</span></div>';
    }
    if (loserScore) {
      bd += '<div class="rb-row rb-title"><span>' + escapeHtml(result.winner === me ? '상대 족보' : '내 족보') + '</span><span>' + loserScore.total + '점</span></div>';
      if ((loserScore.lines || []).length) {
        loserScore.lines.forEach(function (l) {
          bd += '<div class="rb-row"><span>· ' + escapeHtml(l.label) + '</span><b>+' + l.points + '</b></div>';
        });
      } else {
        bd += '<div class="rb-row"><span>· 아직 족보 없음</span><b>0</b></div>';
      }
    }
    if (isNaegari) {
      bd += '<div class="rb-row"><span>내 점수</span><b>' + view.scores[String(me)].display_total + '점</b></div>';
      bd += '<div class="rb-row"><span>상대 점수</span><b>' + view.scores[String(nm.other)].display_total + '점</b></div>';
    }
    $('resultBreakdown').innerHTML = bd;

    var mult = $('resultMult');
    if (!isNaegari && result.multipliers && result.multipliers.length) {
      mult.innerHTML = result.multipliers.map(function (m) {
        return '<li>' + escapeHtml(m.name) + (m.detail ? ' (' + escapeHtml(m.detail) + ')' : '') + ' ×' + m.factor + '</li>';
      }).join('') + (result.multiplier_total > 1 ? '<li>모두 곱하면 ×' + result.multiplier_total + '</li>' : '');
    } else if (isNaegari) {
      mult.innerHTML = '';
    } else {
      mult.innerHTML = '<li>배수 없음 ×1</li>';
    }

    var ptsEl = $('resultPoints');
    if (isNaegari) {
      ptsEl.textContent = '점수 변화 없음 · 내 가상 점수 ' + app.points + '점';
      ptsEl.classList.remove('is-minus');
    } else if (won) {
      ptsEl.textContent = '+' + result.final_points + '점 획득! · 내 가상 점수 ' + app.points + '점';
      ptsEl.classList.remove('is-minus');
    } else {
      ptsEl.textContent = '-' + result.final_points + '점 · 내 가상 점수 ' + app.points + '점';
      ptsEl.classList.add('is-minus');
    }
    if (app.points <= 0) {
      ptsEl.innerHTML += '<div style="margin-top:8px"><button type="button" class="btn accent" data-refill="1">🪙 무료로 1000점 충전하기</button></div>';
    }

    var btnRematch = $('btnRematch');
    var waitEl = $('resultWait');
    var requested = view.rematch && view.rematch[String(me)];
    var oppRequested = view.rematch && view.rematch[String(nm.other)];
    if (app.mode === 'online') {
      btnRematch.disabled = !!requested;
      btnRematch.textContent = requested ? '⏳ 상대를 기다리는 중…' : '🔄 한 판 더!';
      if (requested) {
        waitEl.innerHTML = '<span class="spinner" aria-hidden="true"></span> 상대가 재대전을 누르길 기다리는 중…';
        waitEl.classList.remove('is-hidden');
      } else if (oppRequested) {
        waitEl.innerHTML = '🎉 상대가 한 판 더를 기다리고 있어요! 위 버튼을 눌러 주세요.';
        waitEl.classList.remove('is-hidden');
      } else {
        waitEl.classList.add('is-hidden');
      }
    } else {
      btnRematch.disabled = false;
      btnRematch.textContent = '🔄 한 판 더!';
      waitEl.classList.add('is-hidden');
    }
    $('resultModal').classList.remove('is-hidden');
  }

  /* ------------------------------------------------------------ 게임 액션 */
  function onHandCardClick(cardId) {
    var view = app.view;
    if (!view || !canPlayNow(view)) {
      if (view && view.phase === 'go_stop' && view.turn === view.you) toast('고 또는 스톱을 먼저 골라 주세요!');
      return;
    }
    if (app.pendingCard === cardId) {
      app.pendingCard = null;
      Sfx.tap();
      renderGame();
      return;
    }
    var month = Cards.CARD_MAP[cardId].month;
    var matches = view.floor.filter(function (fid) { return Cards.CARD_MAP[fid].month === month; });
    if (matches.length >= 2) {
      app.pendingCard = cardId;
      app.tableMessage = '바닥에서 맞출 패를 골라 주세요!';
      Sfx.tap();
      renderGame();
      return;
    }
    app.pendingCard = null;
    doAction({ type: 'play', card: cardId, floor_choice: matches.length === 1 ? matches[0] : undefined });
  }
  function onFloorCardClick(floorId) {
    if (!app.pendingCard) return;
    var cardMonth = Cards.CARD_MAP[app.pendingCard].month;
    if (Cards.CARD_MAP[floorId].month !== cardMonth) return;
    var card = app.pendingCard;
    app.pendingCard = null;
    doAction({ type: 'play', card: card, floor_choice: floorId });
  }

  function doAction(action) {
    if (!app.view) return;
    if (app.mode === 'ai') localAction(action);
    else sendOnlineAction(action);
  }

  /* ------------------------------------------------------------ AI 대전 */
  function startAIMode() {
    preloadCards();
    endOnlineSession();
    app.gen += 1;
    app.mode = 'ai';
    app.actionBusy = false;
    app.lastSeq = 0;
    resetGameUi();
    var names = { 0: '나', 1: 'AI (' + (LEVEL_NAMES[app.aiLevel] || '초급') + ')' };
    var seed = (Date.now() % 1000000007);
    app.localState = Engine.createLocalState(names, seed);
    app.localState.names = names;
    app.lastSeq = 0;
    showScreen('game');
    var view = Engine.maskState(app.localState, 0);
    app.view = null;
    app.viewMode = null;
    app.lastSeq = 0;
    applyView(view);
  }

  function syncLocalView() {
    var view = Engine.maskState(app.localState, 0);
    applyView(view);
  }

  function localAction(action) {
    if (!app.localState) return;
    try {
      Engine.applyAction(app.localState, 0, action);
    } catch (err) {
      Sfx.error();
      toast(err && err.message ? err.message : '할 수 없는 동작이에요.');
      return;
    }
    app.pendingCard = null;
    syncLocalView();
  }

  function scheduleAI() {
    clearTimeout(app.aiTimer);
    if (app.mode !== 'ai' || !app.localState) return;
    var st = app.localState;
    if (st.phase !== 'turn' && st.phase !== 'go_stop') return;
    if (Number(st.turn) !== 1) return;
    var gen = app.gen;
    var delay = app.aiLevel === 'easy' ? 900 : (app.aiLevel === 'medium' ? 780 : 680);
    delay += Math.floor(Math.random() * 260);
    app.aiTimer = setTimeout(function () {
      if (gen !== app.gen || app.mode !== 'ai' || !app.localState) return;
      if (app.screen !== 'game') return;
      var state = app.localState;
      if ((state.phase !== 'turn' && state.phase !== 'go_stop') || Number(state.turn) !== 1) return;
      var rng = Math.random;
      var action = AI.chooseAction(state, 1, app.aiLevel, rng);
      if (!action) return;
      try {
        Engine.applyAction(state, 1, action);
      } catch (err) {
        // 혹시 모를 예외 — 합법적인 첫 수로 대체
        var legal = Engine.legalMoves(state, 1);
        if (state.phase === 'go_stop') action = { type: 'stop' };
        else if (legal.bomb_months && legal.bomb_months.length) action = { type: 'bomb', month: legal.bomb_months[0] };
        else if (state.hands[1].length) action = { type: 'play', card: state.hands[1][0] };
        else return;
        try { Engine.applyAction(state, 1, action); } catch (e2) { return; }
      }
      syncLocalView();
    }, delay);
  }

  /* ------------------------------------------------------------ 온라인 1:1 */
  function tokenKey(code) { return 'matgo.token.' + code; }
  function saveToken(code, token) { try { sessionStorage.setItem(tokenKey(code), token); } catch (e) { /* */ } }
  function loadToken(code) { try { return sessionStorage.getItem(tokenKey(code)) || ''; } catch (e) { return ''; } }

  function apiFetch(path, options, timeoutMs) {
    options = options || {};
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = null;
    if (ctrl) timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 9000);
    var headers = Object.assign({ 'Content-Type': 'application/json' }, options.headers || {});
    if (app.room.token) headers['X-Matgo-Token'] = app.room.token;
    return fetch(API_BASE + path, Object.assign({}, options, { headers: headers, signal: ctrl ? ctrl.signal : undefined }))
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (body) {
          return { ok: res.ok, status: res.status, body: body };
        });
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function endOnlineSession() {
    clearTimeout(app.pollTimer);
    app.pollTimer = null;
    clearTimeout(app.aiTimer);
    app.aiTimer = null;
    app.room = { code: null, token: null, playerId: null };
    app.pollFails = 0;
  }

  function createRoom() {
    var name = ($('inputName').value || '').trim();
    var btn = $('btnCreateRoom');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '방 만드는 중…';
    Sfx.tap();
    apiFetch('/api/matgo/rooms', { method: 'POST', body: JSON.stringify({ name: name }) })
      .then(function (res) {
        if (!res.ok || !res.body.ok) throw new Error((res.body && res.body.detail) || '방을 만들지 못했어요.');
        var data = res.body;
        endOnlineSession();
        app.mode = 'online';
        app.gen += 1;
        app.room = { code: data.room_code, token: data.player_token, playerId: 0 };
        saveToken(data.room_code, data.player_token);
        app.lastSeq = 0;
        resetGameUi();
        openRoomModal(data.room_code);
        startPolling();
      })
      .catch(function (err) {
        Sfx.error();
        toast((err && err.message) || '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = '방 만들기 (4자리 코드)';
      });
  }

  function joinRoom(codeInput) {
    var code = String(codeInput || '').replace(/[^0-9]/g, '').slice(0, 4);
    if (!/^\d{4}$/.test(code)) {
      Sfx.error();
      toast('4자리 숫자 방 코드를 입력해 주세요.');
      $('inputRoomCode').focus();
      return;
    }
    var name = ($('inputName').value || '').trim();
    var stored = loadToken(code);
    var btn = $('btnJoinRoom');
    if (btn.disabled) return;
    btn.disabled = true;
    btn.textContent = '입장 중…';
    Sfx.tap();
    endOnlineSession();
    app.mode = 'online';
    app.gen += 1;
    app.room = { code: code, token: stored || null, playerId: null };
    var payload = { name: name };
    if (stored) payload.token = stored;
    apiFetch('/api/matgo/rooms/' + code + '/join', { method: 'POST', body: JSON.stringify(payload) }, 9000)
      .then(function (res) {
        if (res.ok && res.body && res.body.ok) {
          return res.body;
        }
        // 이미 두 명이 찼는데 내가 이 방의 플레이어라면(새로고침 복귀) 상태를 다시 받아옵니다.
        if (res.status === 409 && stored) {
          return apiFetch('/api/matgo/rooms/' + code, { method: 'GET' }, 9000).then(function (r2) {
            if (r2.ok && r2.body && r2.body.ok) return r2.body;
            throw new Error((res.body && res.body.detail) || '방에 들어가지 못했어요.');
          });
        }
        throw new Error((res.body && res.body.detail) || '방에 들어가지 못했어요.');
      })
      .then(function (data) {
        app.room = { code: code, token: data.player_token || stored, playerId: data.player_id };
        if (data.player_token) saveToken(code, data.player_token);
        app.lastSeq = 0;
        resetGameUi();
        $('roomModal').classList.add('is-hidden');
        applyView(data.state);
        startPolling();
      })
      .catch(function (err) {
        Sfx.error();
        toast((err && err.message) || '방에 들어가지 못했어요. 코드를 확인해 주세요.', 2600);
        if (app.screen !== 'game') { app.mode = null; app.room = { code: null, token: null, playerId: null }; }
      })
      .finally(function () {
        btn.disabled = false;
        btn.textContent = '입장';
      });
  }

  function openRoomModal(code) {
    var link = INVITE_BASE + '?room=' + code;
    $('roomCodeBig').textContent = code;
    $('roomInviteLink').textContent = link;
    $('roomModal').classList.remove('is-hidden');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }).catch(function () { return fallbackCopy(text); });
    }
    return Promise.resolve(fallbackCopy(text));
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) { return false; }
  }

  function startPolling() {
    clearTimeout(app.pollTimer);
    var gen = app.gen;
    function tick() {
      if (gen !== app.gen || app.mode !== 'online' || !app.room.code) return;
      var code = app.room.code;
      apiFetch('/api/matgo/rooms/' + code + '?token=' + encodeURIComponent(app.room.token || ''), { method: 'GET' }, 8000)
        .then(function (res) {
          if (gen !== app.gen) return;
          app.pollFails = 0;
          if (res.status === 404) {
            toast('방이 정리되었어요. 새 방을 만들어 주세요.', 2600);
            exitToHome();
            return;
          }
          if (res.status === 401) {
            toast('방 정보를 확인할 수 없어요. 다시 입장해 주세요.', 2600);
            exitToHome();
            return;
          }
          if (res.ok && res.body && res.body.ok) {
            var state = res.body.state;
            if (state.phase === 'waiting') {
              // 아직 상대 입장 대기 — 대기 화면 유지
              if (app.screen !== 'home') showScreen('home');
              if ($('roomModal').classList.contains('is-hidden')) openRoomModal(code);
            } else {
              $('roomModal').classList.add('is-hidden');
              // 내가 방금 보낸 액션의 응답보다 오래된 폴링 응답이면 무시
              if (!app.view || state.seq >= app.view.seq) applyView(state);
            }
          }
        })
        .catch(function () {
          if (gen !== app.gen) return;
          app.pollFails += 1;
          if (app.pollFails === 3) toast('연결이 잠시 불안정해요. 다시 연결하는 중…');
        })
        .finally(function () {
          if (gen !== app.gen || app.mode !== 'online' || !app.room.code) return;
          app.pollTimer = setTimeout(tick, POLL_MS);
        });
    }
    app.pollTimer = setTimeout(tick, 350);
  }

  function sendOnlineAction(action) {
    if (app.actionBusy || app.mode !== 'online' || !app.room.code) return;
    app.actionBusy = true;
    var gen = app.gen;
    var payload = Object.assign({ token: app.room.token }, action);
    // 즉시 버튼 잠금 표시
    renderGame();
    apiFetch('/api/matgo/rooms/' + app.room.code + '/action', { method: 'POST', body: JSON.stringify(payload) }, 9000)
      .then(function (res) {
        if (gen !== app.gen) return;
        if (res.ok && res.body && res.body.ok) {
          app.pendingCard = null;
          applyView(res.body.state);
        } else {
          Sfx.error();
          toast((res.body && res.body.detail) || '동작을 보내지 못했어요.');
          // 최신 상태로 다시 맞춥니다
          apiFetch('/api/matgo/rooms/' + app.room.code + '?token=' + encodeURIComponent(app.room.token || ''), { method: 'GET' }, 8000)
            .then(function (r2) { if (r2.ok && r2.body && r2.body.ok) applyView(r2.body.state); });
        }
      })
      .catch(function () {
        if (gen !== app.gen) return;
        Sfx.error();
        toast('연결이 끊겼어요. 잠시 후 다시 시도해 주세요.');
      })
      .finally(function () {
        if (gen !== app.gen) return;
        app.actionBusy = false;
        renderGame();
      });
  }

  /* ------------------------------------------------------------ 나가기 */
  function exitToHome() {
    app.gen += 1;
    endOnlineSession();
    clearTimeout(app.aiTimer);
    app.mode = null;
    app.localState = null;
    app.view = null;
    app.lastSeq = 0;
    app.actionBusy = false;
    $('roomModal').classList.add('is-hidden');
    $('resultModal').classList.add('is-hidden');
    $('rulesModal').classList.add('is-hidden');
    $('board').classList.remove('show-score');
    $('sheetBackdrop').classList.add('is-hidden');
    showScreen('home');
    renderPoints();
    renderRecords();
  }

  /* ------------------------------------------------------------ 규칙 모달 */
  function openRules() {
    $('rulesModal').classList.remove('is-hidden');
    if (app.view) renderLiveCalc(app.view);
  }
  function closeRules() { $('rulesModal').classList.add('is-hidden'); }

  /* ------------------------------------------------------------ 초기화 */
  function bindEvents() {
    // 설정 복원
    app.sound = safeGet(STORE.sound) !== '0';
    app.bigMonth = safeGet(STORE.big) === '1';
    var savedLevel = safeGet(STORE.level);
    if (savedLevel && LEVEL_NAMES[savedLevel]) app.aiLevel = savedLevel;
    app.points = loadPoints();
    app.records = loadRecords();

    syncSoundUI();
    syncBigMonthUI();
    renderPoints();
    renderRecords();

    // 홈 히어로 카드 장식
    $('heroCard1').innerHTML = Cards.cardSvg('hw01_gwang');
    $('heroCard2').innerHTML = Cards.cardSvg('hw03_hongdan');
    $('heroCard3').innerHTML = Cards.cardSvg('hw08_yeol');

    // AI 난이도
    function syncLevelUI() {
      document.querySelectorAll('#aiLevels .seg-btn').forEach(function (b) {
        var on = b.getAttribute('data-level') === app.aiLevel;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
      });
      $('aiLevelDesc').textContent = LEVEL_DESC[app.aiLevel];
      safeSet(STORE.level, app.aiLevel);
    }
    $('aiLevels').addEventListener('click', function (e) {
      var b = e.target.closest('.seg-btn');
      if (!b) return;
      app.aiLevel = b.getAttribute('data-level');
      Sfx.tap();
      syncLevelUI();
    });
    syncLevelUI();

    $('btnStartAI').addEventListener('click', function () { Sfx.tap(); startAIMode(); });
    $('btnCreateRoom').addEventListener('click', createRoom);
    $('btnJoinRoom').addEventListener('click', function () { joinRoom($('inputRoomCode').value); });
    $('inputRoomCode').addEventListener('keydown', function (e) { if (e.key === 'Enter') joinRoom($('inputRoomCode').value); });
    $('inputRoomCode').addEventListener('input', function () {
      var v = $('inputRoomCode').value.replace(/[^0-9]/g, '').slice(0, 4);
      if (v !== $('inputRoomCode').value) $('inputRoomCode').value = v;
    });
    $('homePointsPill').addEventListener('click', function () {
      if (app.points <= 0) refillPoints();
      else toast('무료 가상 점수 ' + app.points + '점을 갖고 있어요!');
    });
    $('homePointsPill').style.cursor = 'pointer';

    // 소리 · 큰 숫자
    $('btnSoundHome').addEventListener('click', toggleSound);
    $('btnSoundGame').addEventListener('click', toggleSound);
    $('toggleSound').addEventListener('change', function () { if (this.checked !== app.sound) toggleSound(); });
    $('toggleBigMonth').addEventListener('change', function () { toggleBigMonth(this.checked); });

    // 기록 지우기
    $('btnResetRecords').addEventListener('click', function () {
      app.records = defaultRecords();
      saveRecords();
      renderRecords();
      toast('🧠 오늘의 기록을 지웠어요.');
    });

    // 규칙 모달
    $('btnOpenRules').addEventListener('click', function () { Sfx.tap(); openRules(); });
    $('btnOpenRules2').addEventListener('click', openRules);
    $('btnShowRules').addEventListener('click', openRules);
    $('btnCloseRules').addEventListener('click', closeRules);
    $('rulesModal').addEventListener('click', function (e) { if (e.target === $('rulesModal')) closeRules(); });

    // 점수판 시트(모바일)
    function closeSheet() {
      $('board').classList.remove('show-score');
      $('sheetBackdrop').classList.add('is-hidden');
    }
    $('btnToggleScore').addEventListener('click', function () {
      var open = !$('board').classList.contains('show-score');
      $('board').classList.toggle('show-score', open);
      $('sheetBackdrop').classList.toggle('is-hidden', !open);
      Sfx.tap();
    });
    $('btnCloseScore').addEventListener('click', closeSheet);
    $('sheetBackdrop').addEventListener('click', closeSheet);

    // 게임 버튼들
    $('btnGo').addEventListener('click', function () { doAction({ type: 'go' }); });
    $('btnStop').addEventListener('click', function () { doAction({ type: 'stop' }); });
    $('btnExitGame').addEventListener('click', exitToHome);
    $('btnGiveUp').addEventListener('click', exitToHome);

    $('gujinSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || b.disabled) return;
      doAction({ type: 'gujin', pref: b.getAttribute('data-pref') });
    });

    // 결과 모달
    $('btnRematch').addEventListener('click', function () {
      if (!app.view) return;
      Sfx.tap();
      if (app.mode === 'ai') {
        Engine.applyAction(app.localState, 0, { type: 'rematch' });
        Engine.applyAction(app.localState, 1, { type: 'rematch' });
        syncLocalView();
      } else {
        sendOnlineAction({ type: 'rematch' });
      }
    });
    $('btnResultHome').addEventListener('click', exitToHome);
    $('resultModal').addEventListener('click', function (e) {
      var refill = e.target.closest('[data-refill]');
      if (refill) { refillPoints(); renderResult(app.view); }
    });

    // 방 대기 모달
    $('btnCopyInvite').addEventListener('click', function () {
      var link = INVITE_BASE + '?room=' + app.room.code;
      copyText(link).then(function (ok) { toast(ok ? '📋 초대 링크를 복사했어요!' : '링크: ' + link, 2400); });
    });
    $('btnShareInvite').addEventListener('click', function () {
      var link = INVITE_BASE + '?room=' + app.room.code;
      if (navigator.share) {
        navigator.share({ title: '치매예방 한판 맞고 — 같이 한 판!', text: '방 코드 ' + app.room.code + ' 로 같이 맞고 한 판 쳐요!', url: link })
          .catch(function () { /* 취소 */ });
      } else {
        copyText(link).then(function (ok) { toast(ok ? '📋 초대 링크를 복사했어요! 공유해 보세요.' : '링크: ' + link, 2400); });
      }
    });
    $('btnCancelRoom').addEventListener('click', function () { exitToHome(); toast('방을 나왔어요.'); });

    // 화면 크기가 바뀌면(회전·주소창 접힘) 바닥 패 크기를 다시 맞춥니다
    window.addEventListener('resize', function () {
      if (app.screen === 'game') fitFloor();
    });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () {
      if (app.screen === 'game') fitFloor();
    });

    // 키보드
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('rulesModal').classList.contains('is-hidden')) closeRules();
        else if ($('board').classList.contains('show-score')) closeSheet();
      }
    });

    // 첫 사용자 동작에서 오디오 깨우기
    document.addEventListener('pointerdown', function unlock() {
      audioCtx();
      document.removeEventListener('pointerdown', unlock);
    }, { once: true });

    // 초대 링크(?room=XXXX)로 들어오면 바로 입장
    try {
      var params = new URLSearchParams(window.location.search);
      var room = (params.get('room') || '').replace(/[^0-9]/g, '').slice(0, 4);
      if (room.length === 4) {
        $('inputRoomCode').value = room;
        setTimeout(function () { joinRoom(room); }, 80);
      }
    } catch (e) { /* */ }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindEvents);
  else bindEvents();

  // 첫 화면이 뜨고 잠시 뒤 카드 그림 50장을 미리 받아 둡니다(다음 그림·먹은 패 미리보기까지 빈칸 없이).
  function schedulePreload() { setTimeout(preloadCards, 300); }
  if (document.readyState === 'complete') schedulePreload();
  else window.addEventListener('load', schedulePreload);
})();

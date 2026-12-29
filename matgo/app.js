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
  var Plan = window.MatgoPlan;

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
    viewMode: null,
    localState: null,
    view: null,
    lastSeq: 0,
    pendingView: null,
    disp: null,            // 연출 중 화면에 보여 줄 바닥/먹은 패/더미 스냅샷
    anim: { active: false, token: 0, stage: null, label: '' },
    slotEls: null,
    deckPileEl: null,
    floorMode: null,
    goStopPending: false,
    resultTimer: null,
    bannerTimer: null,
    _gsKey: null,
    sfxCount: 0,
    lastSfx: null,
    soundsReady: false,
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

  /* ------------------------------------------------------------ 소리 (CC0 실제 카드·징글·음악 에셋)
     Kenney Casino Audio · Impact Sounds · Music Jingles, Fupi Win Jingle, Rafael Krux 'Ukulele Song'(FreePD)
     (모두 CC0)을 잘라·섞어 matgo/sounds/ 에 담았다.
     첫 터치에서 AudioContext 잠금을 풀고, 미리 받아 둔 AudioBuffer로 지연 없이 바로 울린다. */
  var SOUND_FILES = {
    slap1: 'sounds/slap1.mp3', slap2: 'sounds/slap2.mp3', slap3: 'sounds/slap3.mp3',
    draw1: 'sounds/draw1.mp3', draw2: 'sounds/draw2.mp3', draw3: 'sounds/draw3.mp3',
    sweep1: 'sounds/sweep1.mp3', sweep2: 'sounds/sweep2.mp3',
    fan: 'sounds/fan.mp3', shuffle: 'sounds/shuffle.mp3',
    buck: 'sounds/buck.mp3', bomb: 'sounds/bomb.mp3',
    go: 'sounds/go.mp3', stop: 'sounds/stop.mp3', win: 'sounds/win.mp3', lose: 'sounds/lose.mp3',
    special: 'sounds/special.mp3', bonus: 'sounds/bonus.mp3', prompt: 'sounds/prompt.mp3',
    bgm: 'sounds/bgm.mp3'
  };
  var soundBuffers = {};
  var soundLoadPromise = null;

  function audioCtx() {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try {
      if (!app.soundCtx) app.soundCtx = new AC();
      if (app.soundCtx.state === 'suspended') { try { app.soundCtx.resume(); } catch (e0) { /* */ } }
      return app.soundCtx;
    } catch (e) { return null; }
  }
  function loadSounds() {
    var ctx = audioCtx();
    if (!ctx || soundLoadPromise) return soundLoadPromise;
    soundLoadPromise = Promise.all(Object.keys(SOUND_FILES).map(function (name) {
      return fetch(SOUND_FILES[name]).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (buf) {
        if (!buf) return;
        return new Promise(function (resolve) {
          var done = false;
          function ok(b) { if (done || !b) return; done = true; soundBuffers[name] = b; resolve(); }
          function bad() { if (done) return; done = true; resolve(); }
          try {
            var p = ctx.decodeAudioData(buf, ok, bad);
            if (p && typeof p.then === 'function') p.then(ok, bad);
          } catch (e) { bad(); }
        });
      }).catch(function () { /* 실패한 소리는 합성음으로 대체 */ });
    })).then(function () { app.soundsReady = true; syncBgm(0); });
    return soundLoadPromise;
  }
  function unlockAudio() {
    var ctx = audioCtx();
    if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) { /* */ } }
    loadSounds();
    return ctx;
  }
  function playBuf(name, opts) {
    if (!app.sound) return false;
    var ctx = audioCtx();
    if (!ctx) return false;
    var buf = soundBuffers[name];
    if (!buf) return false;
    try {
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e0) { /* */ } }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      if (opts && opts.rate) src.playbackRate.value = opts.rate;
      var g = ctx.createGain();
      g.gain.value = (opts && opts.gain !== undefined) ? opts.gain : 0.95;
      src.connect(g); g.connect(ctx.destination);
      src.start(0);
      app.sfxCount = (app.sfxCount || 0) + 1;
      app.lastSfx = name;
      return true;
    } catch (e) { return false; }
  }
  function pickSound(list) { return list[Math.floor(Math.random() * list.length)]; }

  /* ------------------------------------------------------------ 배경음악 (BGM)
     판이 진행되는 동안(차례·고/스톱 선택)에만 은은하게 깔리는 루프.
     카드 치는 소리("탁!", "착!")를 가리지 않도록 낮은 볼륨으로 재생하고,
     판이 끝나거나 홈으로 나가거나 소리를 끄면 부드럽게 멈춘다. */
  var BGM_GAIN = 0.24;
  var bgmSource = null, bgmGain = null;
  function wantBgm() {
    return !!(app.sound && app.screen === 'game' && app.view && (app.view.phase === 'turn' || app.view.phase === 'go_stop'));
  }
  function startBgm() {
    if (bgmSource) return true;
    if (!app.sound) return false;
    var ctx = audioCtx();
    var buf = soundBuffers.bgm;
    if (!ctx || !buf) return false;
    try {
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e0) { /* */ } }
      var src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      var g = ctx.createGain();
      var t0 = ctx.currentTime;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(BGM_GAIN, t0 + 0.9);
      src.connect(g); g.connect(ctx.destination);
      src.start(0);
      bgmSource = src; bgmGain = g;
      app.bgmPlaying = true;
      app.bgmStarts = (app.bgmStarts || 0) + 1;
      return true;
    } catch (e) { return false; }
  }
  function stopBgm(fadeSec) {
    var src = bgmSource, g = bgmGain;
    bgmSource = null; bgmGain = null; app.bgmPlaying = false;
    if (!src) return;
    var ctx = app.soundCtx;
    try {
      if (fadeSec > 0 && ctx && g) {
        var t = ctx.currentTime;
        try { g.gain.cancelScheduledValues(t); } catch (e1) { /* */ }
        var cur = Math.max(0.0001, g.gain.value);
        g.gain.setValueAtTime(cur, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + fadeSec);
        setTimeout(function () { try { src.stop(); } catch (e2) { /* */ } try { src.disconnect(); g.disconnect(); } catch (e3) { /* */ } }, fadeSec * 1000 + 80);
      } else {
        try { src.stop(); } catch (e2) { /* */ }
        try { src.disconnect(); if (g) g.disconnect(); } catch (e3) { /* */ }
      }
    } catch (e) { /* 소리 실패는 조용히 */ }
  }
  function syncBgm(fadeSec) {
    if (wantBgm()) {
      if (!bgmSource) startBgm();
    } else if (bgmSource) {
      stopBgm(fadeSec === undefined ? 0.25 : fadeSec);
    }
  }

  /* 합성음 — 실제 효과음이 아직 안 받아졌거나 없는 경우의 안전망, 그리고 UI 틱 */
  function tone(freq, dur, type, gain, delay, slideTo) {
    if (!app.sound) return;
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
    if (!app.sound) return;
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
    /* 탁! — 실제 카드가 나무탁자에 내려앉는 소리 */
    slap: function () { if (!playBuf(pickSound(['slap1', 'slap2', 'slap3']), { rate: 0.96 + Math.random() * 0.08, gain: 0.95 })) { noise(0.07, 0.12); tone(240, 0.07, 'sine', 0.05, 0, 160); } },
    /* 착! — 더미에서 카드가 뒤집혀 나오는 소리 */
    flip: function () { if (!playBuf(pickSound(['draw1', 'draw2', 'draw3']), { rate: 0.97 + Math.random() * 0.08, gain: 0.85 })) { noise(0.05, 0.07); } },
    /* 쓰윽 — 먹은 패를 쓸어 담는 소리 */
    sweep: function () { if (!playBuf(pickSound(['sweep1', 'sweep2']), { gain: 0.9 })) { noise(0.22, 0.09); tone(300, 0.16, 'triangle', 0.04, 0, 520); } },
    fan: function () { if (!playBuf('fan', { gain: 0.8 })) { noise(0.15, 0.08); } },
    shuffle: function () { if (!playBuf('shuffle', { gain: 0.85 })) { noise(0.3, 0.06); } },
    buck: function () { if (!playBuf('buck', { gain: 1 })) { tone(170, 0.28, 'sawtooth', 0.06); } },
    bomb: function () { if (!playBuf('bomb', { gain: 1 })) { noise(0.25, 0.18); tone(95, 0.38, 'sawtooth', 0.09, 0, 45); } },
    /* 고! — 부드러운 스틸드럼 상승 3음(D-E-F#-G), 날카로운 타격음 대신 낮춘 볼륨으로 */
    go: function () { if (!playBuf('go', { gain: 0.62 })) { [523, 659, 784].forEach(function (f, i) { tone(f, 0.16, 'triangle', 0.07, i * 0.1); }); } },
    stop: function () { if (!playBuf('stop', { gain: 1 })) { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.2, 'triangle', 0.075, i * 0.11); }); } },
    /* 승리 — 따뜻한 그랜드피아노 팡파르(Win Jingle), 패배 — 부드러운 피치카토 하강음 */
    win: function () { if (!playBuf('win', { gain: 0.92 })) { [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, 0.24, 'sine', 0.07, i * 0.12); }); } },
    lose: function () { if (!playBuf('lose', { gain: 0.55 })) { [440, 392, 330, 262].forEach(function (f, i) { tone(f, 0.24, 'sine', 0.055, i * 0.14); }); } },
    special: function () { if (!playBuf('special', { gain: 0.95 })) { [660, 880, 1100, 1320].forEach(function (f, i) { tone(f, 0.1, 'triangle', 0.055, i * 0.07); }); } },
    bonus: function () { if (!playBuf('bonus', { gain: 0.95 })) { [880, 1174, 1568].forEach(function (f, i) { tone(f, 0.12, 'sine', 0.05, i * 0.06); }); } },
    prompt: function () { if (!playBuf('prompt', { gain: 0.9 })) { tone(660, 0.1, 'triangle', 0.05); } },
    shake: function () { if (!playBuf('fan', { gain: 0.8, rate: 0.92 })) { noise(0.16, 0.08); tone(300, 0.16, 'triangle', 0.05, 0, 520); } },
    /* 예전 이름 호환 */
    card: function () { Sfx.slap(); },
    match: function () { Sfx.slap(); },
    bbuck: function () { Sfx.buck(); },
    tap: function () { tone(620, 0.05, 'triangle', 0.045); },
    error: function () { tone(210, 0.14, 'square', 0.045); }
  };
  function playSfxList(list, skip) {
    (list || []).forEach(function (name) {
      if (skip && skip.indexOf(name) >= 0) return;
      if (Sfx[name]) Sfx[name]();
    });
  }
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
    syncBgm(0.2);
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
    syncBgm(0.25);
  }

  /* ------------------------------------------------------------ 카드 HTML
     · 패 그림은 <img> 그림으로 그립니다(인라인 SVG 아님). 삼성 인터넷·크롬 강제 다크 모드는 인라인 SVG를
       글자처럼 뒤집지만 <img> 그림은 그대로 두어, 어느 폰에서도 패가 새하얗고 선명하게 보입니다.
     · 월 숫자·족보 칩 보조 표시도 작은 그림 한 장(데이터 URI)으로 얹습니다. */
  function cardArtHtml(id) {
    var art = Cards.CARD_ART[id];
    if (!art) return '';
    return '<img class="card-img" src="' + art.file + '" alt="" draggable="false">'
      + '<img class="card-ov" src="' + Cards.cardOverlayUri(id) + '" alt="" draggable="false">';
  }
  function cardHtml(id, extraClass, attrs) {
    var c = Cards.CARD_MAP[id];
    if (!c) return '';
    return '<div class="card ' + (extraClass || '') + '" data-card="' + id + '" role="img" aria-label="' + c.name + '"' + (attrs || '') + '>' + cardArtHtml(id) + '</div>';
  }
  function backHtml() {
    return '<div class="card is-back" aria-hidden="true"><img class="card-img" src="' + Cards.cardBackUri() + '" alt="" draggable="false"></div>';
  }

  // 50장 그림 미리 받아 두기 — 판이 열리자마자 카드가 빈칸 없이 바로 보이게
  var preloaded = {};
  function preloadCards() {
    if (typeof Image === 'undefined' || !Cards.CARD_ART) return;
    if (!preloaded.__back) { var bk = new Image(); bk.src = Cards.cardBackUri(); preloaded.__back = bk; }
    Cards.CARDS.forEach(function (c) {
      var art = Cards.CARD_ART[c.id];
      if (!art) return;
      if (!preloaded[c.id]) { var im = new Image(); im.src = art.file; preloaded[c.id] = im; }
      if (!preloaded['ov_' + c.id]) { var ov = new Image(); ov.src = Cards.cardOverlayUri(c.id); preloaded['ov_' + c.id] = ov; }
    });
  }

  function renderCaptured(el, captured, opts) {
    if (!el) return;
    opts = opts || {};
    var html = '';
    var groups = [];
    PILE_ORDER.forEach(function (group) {
      var ids = (captured && captured[group]) || [];
      if (ids.length) groups.push([group, ids]);
    });
    // 한 줄에 다 보이도록: 폰에서 먹은 패는 종류마다 작은 그림 1~3장 + 남은 수(+n)로 보여 줍니다
    var vw = window.innerWidth || 390;
    var compact = !!opts.compact;
    var maxShow = compact ? 0 : (vw >= 900 ? 8 : (groups.length >= 4 ? (vw >= 380 ? 2 : 1) : (vw >= 360 ? 3 : 2)));
    groups.forEach(function (pair) {
      var group = pair[0], ids = pair[1];
      var shown = maxShow > 0 ? ids.slice(0, maxShow).map(function (id) { return cardHtml(id, 'mini'); }).join('') : '';
      var more = maxShow > 0 && ids.length > maxShow ? '<span class="pile-more">+' + (ids.length - maxShow) + '</span>' : '';
      html += '<div class="pile" data-group="' + group + '"><span class="pile-k">' + PILE_LABELS[group] + ' ' + ids.length + '</span>' + (shown ? '<span class="pile-cards">' + shown + more + '</span>' : '') + '</div>';
    });
    if (!groups.length) html = '<span class="pile-empty">' + (opts.emptyShort ? '아직 없어요' : '아직 먹은 패가 없어요') + '</span>';
    if (el._capSig !== html) { el._capSig = html; el.innerHTML = html; }
    el.classList.toggle('is-compact', compact);
  }

  /* ------------------------------------------------------------ 고정 슬롯 바닥판
     · 1~12월 = 12개 고정 슬롯(달마다 제자리) + 맨 오른쪽 고정 더미(패 뒷면 스택)
     · 카드 크기는 "바닥판의 크기"로만 정한다 — 패가 늘고 줄어도 크기·자리가 바뀌지 않는다 */
  var FLOOR_CARD_RATIO = 168.2 / 103.2;

  function buildFloorDom() {
    var grid = $('floorGrid');
    if (!grid) return;
    var html = '';
    for (var m = 1; m <= 12; m++) html += '<div class="slot" data-month="' + m + '" data-count="0"><span class="slot-ghost" aria-hidden="true">' + m + '</span></div>';
    html += '<div class="deck-pile" id="deckPile" aria-hidden="true">'
      + '<i class="deck-layer"></i><i class="deck-layer"></i><i class="deck-layer"></i><i class="deck-layer"></i>'
      + '<div class="deck-top" id="deckTop"><img class="card-img" src="' + Cards.cardBackUri() + '" alt="" draggable="false"></div>'
      + '<span class="deck-count" id="deckPileCount">0</span></div>';
    grid.innerHTML = html;
    app.slotEls = {};
    grid.querySelectorAll('.slot').forEach(function (s) { app.slotEls[s.getAttribute('data-month')] = s; });
    app.deckPileEl = $('deckPile');
    app.floorMode = null;
  }

  function layoutFloor() {
    var el = $('floor');
    if (!el || !app.slotEls) return;
    var vw = window.innerWidth || 390;
    var innerW = el.clientWidth - 8;   // 좌우 padding 4px*2 (clientWidth 는 border 제외)
    var innerH = el.clientHeight - 8;
    if (innerW < 40 || innerH < 40) return;
    var cg = vw >= 900 ? 8 : 4;
    var rg = vw >= 900 ? 8 : 4;
    var maxFw = vw >= 900 ? 132 : (vw >= 600 ? 96 : 78);
    var ratio = FLOOR_CARD_RATIO;
    var best = null;
    [{ cols: 6, rows: 2 }, { cols: 4, rows: 3 }].forEach(function (c) {
      // 열 = 12개월 cols개 + 더미 1열
      var fwW = (innerW - c.cols * cg) / (c.cols + 1);
      var fwH = (innerH - (c.rows - 1) * rg - 2) / (c.rows * ratio);
      var fw = Math.min(fwW, fwH, maxFw);
      if (!best || fw > best.fw) best = { cols: c.cols, rows: c.rows, fw: fw };
    });
    if (!best || !(best.fw > 16)) return;
    var fw = Math.floor(best.fw * 10) / 10;
    var fh = Math.floor(fw * ratio * 10) / 10;
    el.style.setProperty('--fw', fw + 'px');
    el.style.setProperty('--fh', fh + 'px');
    el.style.setProperty('--cols', String(best.cols + 1));
    el.style.setProperty('--rows', String(best.rows));
    el.style.setProperty('--cg', cg + 'px');
    el.style.setProperty('--rg', rg + 'px');
    var key = best.cols + 'x' + best.rows + ':' + fw;
    if (app.floorMode !== key) {
      app.floorMode = key;
      for (var m = 1; m <= 12; m++) {
        var slot = app.slotEls[m];
        if (!slot) continue;
        slot.style.gridColumn = String(((m - 1) % best.cols) + 1);
        slot.style.gridRow = String(Math.floor((m - 1) / best.cols) + 1);
      }
      if (app.deckPileEl) {
        app.deckPileEl.style.gridColumn = String(best.cols + 1);
        app.deckPileEl.style.gridRow = '1 / span ' + best.rows;
      }
    }
    // 손패가 5장 이하가 되어도 두 줄 자리를 그대로 비워 둔다 — 판 도중 손패가 줄어 바닥판이 출렁이지 않도록
    var handEl = $('hand');
    if (handEl) {
      var hcs = window.getComputedStyle(handEl);
      if (hcs.flexWrap === 'nowrap') {
        handEl.style.minHeight = '';
      } else {
        var hgap = parseFloat(hcs.columnGap) || 4;
        var hpad = parseFloat(hcs.paddingTop) || 0;
        var hw = handEl.clientWidth;
        if (hw > 40) {
          var cardW = (hw - 4 * hgap) / 5;
          var need = Math.ceil(2 * cardW * ratio + hgap + hpad);
          var cur = handEl.style.minHeight;
          if (cur !== need + 'px') handEl.style.minHeight = need + 'px';
        }
      }
    }
  }

  function renderFloor(floorIds, pendingMonthOverride) {
    if (!app.slotEls) return;
    var disp = app.disp || {};
    var hidden = disp.hiddenFloor || null;
    var pairTop = disp.pairTop || null;
    var landed = disp.landed || null;
    var pendingMonth = pendingMonthOverride !== undefined ? Number(pendingMonthOverride || 0)
      : (app.pendingCard ? Cards.CARD_MAP[app.pendingCard].month : 0);
    var byMonth = Plan.groupFloorByMonth(floorIds || []);
    for (var m = 1; m <= 12; m++) {
      var slot = app.slotEls[m];
      var ids = byMonth[m - 1];
      var hideAny = 0, pairAny = 0, landedAny = 0;
      for (var k = 0; k < ids.length; k++) {
        if (hidden && hidden[ids[k]]) hideAny = 1;
        if (pairTop === ids[k]) pairAny = 1;
        if (landed === ids[k]) landedAny = 1;
      }
      var sig = ids.join(',') + '|' + (pendingMonth ? (pendingMonth === m ? 2 : 3) : 0) + '|' + hideAny + pairAny + landedAny;
      if (slot._sig === sig) continue;
      slot._sig = sig;
      var html = '';
      for (var i = 0; i < ids.length; i++) {
        var id = ids[i];
        var cls = 'floor-card';
        var attrs = ' style="--i:' + i + '"';
        if (pendingMonth) {
          var isMatch = Cards.CARD_MAP[id].month === pendingMonth;
          cls += isMatch ? ' is-matchable' : ' is-dim';
          if (isMatch) attrs += ' tabindex="0" role="button" data-floor="' + id + '"';
        }
        if (hidden && hidden[id]) cls += ' is-flying';
        if (pairTop === id) cls += ' is-pair-top';
        if (landed === id) cls += ' is-landed';
        html += cardHtml(id, cls, attrs);
      }
      html += '<span class="slot-ghost" aria-hidden="true">' + m + '</span>';
      slot.innerHTML = html;
      slot.setAttribute('data-count', String(ids.length));
      if (pendingMonth === m) {
        slot.querySelectorAll('.is-matchable').forEach(function (el) {
          el.addEventListener('click', function () { onFloorCardClick(el.getAttribute('data-floor')); });
          el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFloorCardClick(el.getAttribute('data-floor')); } });
        });
      }
    }
  }

  function slotHit(month) {
    var slot = app.slotEls && app.slotEls[month];
    if (!slot) return;
    slot.classList.remove('is-hit');
    void slot.offsetWidth;
    slot.classList.add('is-hit');
    setTimeout(function () { slot.classList.remove('is-hit'); }, 380);
  }

  function capPop(el) {
    if (!el) return;
    el.classList.remove('cap-pop');
    void el.offsetWidth;
    el.classList.add('cap-pop');
    setTimeout(function () { el.classList.remove('cap-pop'); }, 320);
  }

  /* ------------------------------------------------------------ 화면 가운데 큰 배너 (고!·스톱!·쪽!…) */
  function showFxBanner(text, kind, ms) {
    var el = $('fxBanner');
    if (!el) return;
    var span = $('fxBannerText');
    if (span) span.textContent = text;
    el.className = 'fx-banner' + (kind ? ' fx-' + kind : '') + (String(text).length > 13 ? ' is-long' : '');
    void el.offsetWidth;
    el.classList.add('is-show');
    el.classList.remove('is-hidden');
    clearTimeout(app.bannerTimer);
    app.bannerTimer = setTimeout(function () {
      el.classList.remove('is-show');
      el.classList.add('is-hidden');
    }, ms || 950);
  }

  /* ------------------------------------------------------------ 이벤트 메시지 · 즉시 효과(연출 없이 지나가는 이벤트) */
  function eventMessage(view, ev) {
    if (ev.type === 'round_start') {
      var dealerName = (view.names && view.names[ev.dealer]) || (ev.dealer === view.you ? '나' : '상대');
      var msg = '🎴 ' + ev.round + '판 시작! ' + (ev.dealer === view.you ? '내가' : dealerName + ' 님이') + ' 선(先)입니다.'
        + (ev.bonus_taken && ev.bonus_taken.length ? ' 바닥 보너스 패는 선이 가져갔어요.' : '');
      if (ev.chongtong && ev.message) msg = ev.message;
      return msg;
    }
    return ev.message || '';
  }

  function instantEventFx(ev, view) {
    var t = ev.type;
    if (t === 'round_start') Sfx.shuffle();
    else if (t === 'shake') {
      Sfx.shake();
      showFxBanner('🌀 ' + (ev.month || '') + '월 흔들기!', 'go', 820);
    } else if (t === 'gujin') Sfx.tap();
    else if (t === 'go') {
      Sfx.go();
      var isMe = Number(ev.player) === Number(view.you);
      var n = Number(ev.go_count) || 1;
      var other = 1 - view.you;
      var oname = app.mode === 'ai' ? 'AI' : ((view.names && view.names[other]) || '상대');
      showFxBanner(isMe ? ('🔥 ' + n + '고!!') : ('🔥 ' + oname + '가 ' + n + '고! 를 외쳤습니다!'), 'go', 1150);
    }
    // round_over 소리·배너는 handleRoundOver 에서 한 번만
  }

  function processSimpleEvents(view, previousSeq) {
    var events = (view.events || []).filter(function (ev) { return ev.seq > previousSeq; }).sort(function (a, b) { return a.seq - b.seq; });
    events.forEach(function (ev) {
      var msg = eventMessage(view, ev);
      if (msg) {
        app.tableMessage = msg;
        app.log.unshift(msg);
        if (app.log.length > 14) app.log.length = 14;
      }
      instantEventFx(ev, view);
    });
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
    return !!(view && view.phase === 'turn' && view.turn === view.you && view.legal && view.legal.can_play && !app.actionBusy && !app.anim.active && !app.pendingView);
  }

  /* 연출 중에는 바닥·먹은 패 스냅샷 기준으로 점수를 다시 계산한다(쓸어 담는 순간 점수가 오른다) */
  function displayScores(view, captured) {
    try {
      var out = {};
      ['0', '1'].forEach(function (p) {
        var base = (view.scores && view.scores[p]) || {};
        var pref = (view.gujin_pref && view.gujin_pref[p]) || 'auto';
        var s = Engine.scoreCaptured(captured[p], pref);
        s.go_count = base.go_count || 0;
        s.go_threshold = base.go_threshold || 0;
        s.display_total = Number(s.total) + Number(s.go_count);
        out[p] = s;
      });
      return out;
    } catch (e) { return view.scores; }
  }

  /* 고/스톱 선택 카드 — 바닥판 위 중앙에 뜨는 큰 오버레이 */
  function renderGoStopOverlay(view, show, myScore, oppScore, nm, legal) {
    var ov = $('goStopOverlay');
    if (!ov) return;
    ov.classList.toggle('is-hidden', !show);
    if (!show) return;
    $('gsScore').textContent = myScore.display_total + '점';
    var linesHtml = '';
    (myScore.lines || []).forEach(function (l) {
      linesHtml += '<span class="gs-chip">' + escapeHtml(l.label) + ' +' + l.points + '</span>';
    });
    if (myScore.go_count > 0) linesHtml += '<span class="gs-chip gs-bonus">🔥 고 보너스 +' + myScore.go_count + '</span>';
    if (!linesHtml) linesHtml = '<span class="gs-chip">점수 ' + myScore.total + '점</span>';
    var linesEl = $('gsLines');
    if (linesEl._sig !== linesHtml) { linesEl._sig = linesHtml; linesEl.innerHTML = linesHtml; }
    var goN = myScore.go_count || 0;
    var nextGo = goN + 1;
    var goTxt = '🔥 고! → ' + nextGo + '고 (' + (myScore.total + nextGo) + '점' + (nextGo >= 3 ? ' ×' + Math.pow(2, nextGo - 2) : '') + ')';
    $('gsGoInfo').textContent = legal.can_go ? goTxt : '';
    $('gsOpp').textContent = nm.oppName + ' ' + oppScore.display_total + '점' + (oppScore.go_count > 0 ? ' (' + oppScore.go_count + '고)' : '');
    $('gsNote').textContent = '✋ 스톱하면 지금 ' + myScore.display_total + '점으로 승리! (배수 적용)'
      + (legal.can_go ? ' · 고를 외치면 상대에게 차례가 넘어가요.' : '');
    $('btnGoBig').classList.toggle('is-hidden', !legal.can_go);
    var btns = $('gsBtns');
    if (btns) btns.classList.toggle('is-single', !legal.can_go);
    $('btnStopBig').disabled = !legal.can_stop;
    var key = view.round + '|' + view.seq + '|gs' + (legal.can_go ? 'g' : '') + (legal.can_stop ? 's' : '');
    if (app._gsKey !== key) { app._gsKey = key; Sfx.prompt(); }
  }

  /* ------------------------------------------------------------ 가져갈 패 고르기 (바닥에 같은 월 2장)
     · 손패로 맞출 때(app.pendingCard)와 더미에서 뒤집은 패로 맞출 때(view.pending_choice) 모두
       큰 선택 창에서 두 장을 나란히 보여 주고, 1장을 직접 눌러 고르게 합니다.
     · 두 장이 같은 슬롯에 겹쳐 있어 뒤의 1장이 가려지던 문제를 없애기 위해, 선택 창에서는
       두 장을 겹치지 않게 나란히 크게 보여 주고 무엇인지(광·열끗·띠·피) 글자로도 알려 줍니다. */
  function cardKindTag(c) {
    if (!c) return '';
    if (c.kind === 'gwang') return c.rain ? '광 · 비광' : '광';
    if (c.kind === 'yeolkkeut') return c.bird ? '열끗 · 고도리' : '열끗';
    if (c.kind === 'gujin') return '국진 · 열끗/쌍피';
    if (c.kind === 'tti') {
      if (c.band === 'hongdan') return '띠 · 홍단';
      if (c.band === 'cheongdan') return '띠 · 청단';
      if (c.band === 'chodan') return '띠 · 초단';
      return '띠 · 비띠';
    }
    if (c.kind === 'pi') return c.ssang ? '쌍피 (피 2장)' : '피 1장';
    if (c.kind === 'bonus') return '보너스 · 피 ' + (c.pe_value || 0) + '장';
    return '';
  }

  function pickerState(view) {
    if (!view || app.anim.active || app.pendingView || app.actionBusy) return null;
    if (view.phase === 'round_over' || view.phase === 'waiting') return null;
    if (app.pendingCard) {
      var m = Cards.CARD_MAP[app.pendingCard] ? Cards.CARD_MAP[app.pendingCard].month : 0;
      var opts = (view.floor || []).filter(function (fid) { return Cards.CARD_MAP[fid] && Cards.CARD_MAP[fid].month === m; });
      if (opts.length >= 2) return { options: opts.slice(), month: m, drawn: null, fromHand: app.pendingCard };
      return null;
    }
    var pc = view.pending_choice;
    if (view.phase === 'choose' && pc && Number(pc.player) === Number(view.you) && (pc.options || []).length >= 2) {
      return { options: pc.options.slice(), month: Number(pc.month) || 0, drawn: pc.card || null, fromHand: null };
    }
    return null;
  }

  function renderPickOverlay(view) {
    var ov = $('pickOverlay');
    if (!ov) return;
    var ctx = pickerState(view);
    ov.classList.toggle('is-hidden', !ctx);
    if (!ctx) {
      ov.classList.remove('is-pending');
      return;
    }
    ov.classList.add('is-pending');
    $('pickSub').textContent = ctx.options.length + '장 중 1장을 누르세요';
    var drawnEl = $('pickDrawn');
    if (ctx.drawn) {
      drawnEl.classList.remove('is-hidden');
      var dc = Cards.CARD_MAP[ctx.drawn];
      $('pickDrawnName').textContent = dc ? dc.name : '';
      var dBox = $('pickDrawnCard');
      if (dBox._sig !== ctx.drawn) { dBox._sig = ctx.drawn; dBox.innerHTML = cardHtml(ctx.drawn, 'pick-drawn-img'); }
      $('pickNote').textContent = '뒤집은 패와 함께, 고른 패 1장만 가져와요.';
    } else {
      drawnEl.classList.add('is-hidden');
      $('pickNote').textContent = '고른 패 1장만 내 패와 함께 가져와요. (취소: 내 패를 다시 누르기)';
    }
    var sig = ctx.options.join(',') + '|' + (ctx.drawn || '') + '|' + (ctx.fromHand || '');
    var box = $('pickOptions');
    if (box._sig === sig) return;
    box._sig = sig;
    box.innerHTML = ctx.options.map(function (id) {
      var c = Cards.CARD_MAP[id];
      return '<button type="button" class="pick-opt" data-pick="' + id + '" aria-label="' + escapeHtml(c.name + ' 가져가기') + '">'
        + '<span class="pick-opt-card">' + cardHtml(id, 'pick-card') + '</span>'
        + '<span class="pick-opt-name">' + escapeHtml(c.name) + '</span>'
        + '<span class="pick-opt-tag">' + escapeHtml(cardKindTag(c)) + '</span>'
        + '</button>';
    }).join('');
    box.querySelectorAll('.pick-opt').forEach(function (btn) {
      btn.addEventListener('click', function () { onPickOption(btn.getAttribute('data-pick')); });
    });
  }

  function renderGame() {
    var view = app.view;
    if (!view) return;
    syncBgm();
    var disp = app.disp;
    var nm = namesOf(view);
    var scores = (disp && disp.captured) ? displayScores(view, disp.captured) : view.scores;
    var myScore = scores[String(nm.you)] || { total: 0, display_total: 0, lines: [] };
    var oppScore = scores[String(nm.other)] || { total: 0, display_total: 0, lines: [] };
    var captured = disp ? disp.captured : view.captured;
    var floorIds = disp ? disp.floor : view.floor;
    var deckCount = disp ? disp.deck : view.deck_count;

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
    $('deckCount').textContent = String(deckCount);
    if ($('deckPileCount')) $('deckPileCount').textContent = String(deckCount);
    if (app.deckPileEl) app.deckPileEl.classList.toggle('is-empty', deckCount <= 0);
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
    } else if (view.phase === 'choose') {
      if (isMyTurn) turnChip.textContent = '가져갈 패를 고르세요!';
      else { turnChip.textContent = '상대가 패를 고르는 중…'; turnChip.classList.add('is-wait'); }
    } else if (isMyTurn) {
      turnChip.textContent = '내 차례 — 패를 내세요';
    } else {
      turnChip.textContent = '상대 차례를 기다리는 중…';
      turnChip.classList.add('is-wait');
    }
    if (disp && disp.turnText) {
      turnChip.textContent = disp.turnText;
      turnChip.classList.toggle('is-wait', !!disp.turnWait);
    }

    // 바닥 — 고정 슬롯 12칸 + 오른쪽 고정 더미
    layoutFloor();
    var pendingMonth = 0;
    if (app.pendingCard) pendingMonth = Cards.CARD_MAP[app.pendingCard].month;
    else if (view.phase === 'choose' && view.pending_choice) pendingMonth = Number(view.pending_choice.month) || 0;
    renderFloor(floorIds, pendingMonth);
    var playable = canPlayNow(view);

    // 상대 손패(뒤집힌 패 수만큼) — 부채처럼 살짝 겹쳐 놓고 “10장” 숫자를 크게 함께 보여 줍니다
    var backs = '';
    for (var i = 0; i < view.opponent_hand_count; i++) backs += backHtml();
    var oppHandHtml = backs ? (backs + '<span class="opp-hand-n">' + view.opponent_hand_count + '장</span>') : '<span class="pile-empty">손에 패가 없어요</span>';
    var oppHandEl = $('oppHand');
    if (oppHandEl._sig !== oppHandHtml) { oppHandEl._sig = oppHandHtml; oppHandEl.innerHTML = oppHandHtml; }

    // 상대가 방금 낸 패 — 가장 마지막에 낸 패가 상대의 것이면 그 패를 상대 영역에 또렷이 보여 줍니다
    var oppLastId = lastOppPlayedCard(view);
    var oppLastEl = $('oppLast');
    if (oppLastEl) {
      var oppLastHtml = oppLastId ? ('<span class="opp-last-k">방금 낸 패</span>' + cardHtml(oppLastId, 'last-card')) : '';
      if (oppLastEl._sig !== oppLastHtml) { oppLastEl._sig = oppLastHtml; oppLastEl.innerHTML = oppLastHtml; }
      oppLastEl.classList.toggle('is-hidden', !oppLastId);
    }

    // 먹은 패 — 상대 것도 폰에서 종류별 작은 패 그림과 함께 보여 줍니다
    renderCaptured($('oppCaptured'), captured[String(nm.other)], { emptyShort: true });
    renderCaptured($('myCaptured'), captured[String(nm.you)]);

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
        if (m && floorIds.some(function (fid) { return Cards.CARD_MAP[fid].month === m; })) cls += ' is-playable-hint';
      }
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
    if (extra._sig !== extraHtml) {
      extra._sig = extraHtml;
      extra.innerHTML = extraHtml;
      extra.querySelectorAll('[data-shake]').forEach(function (btn) {
        btn.addEventListener('click', function () { doAction({ type: 'shake', month: Number(btn.getAttribute('data-shake')) }); });
      });
      extra.querySelectorAll('[data-bomb]').forEach(function (btn) {
        btn.addEventListener('click', function () { doAction({ type: 'bomb', month: Number(btn.getAttribute('data-bomb')) }); });
      });
    }

    // 고 / 스톱 — 바닥판 위 중앙의 큰 선택 카드
    var showGS = view.phase === 'go_stop' && isMyTurn && (legal.can_stop || legal.can_go)
      && !app.anim.active && !app.pendingView && !app.actionBusy && !app.goStopPending;
    renderGoStopOverlay(view, showGS, myScore, oppScore, nm, legal);

    // 어느 패를 가져갈지 고르는 큰 선택 창(바닥에 같은 월 2장이 있을 때 — 손패든 뒤집은 패든)
    renderPickOverlay(view);

    // 힌트 문구
    var hint = $('handHint');
    if (view.phase === 'round_over') hint.textContent = '판이 끝났어요. 결과를 확인해 주세요.';
    else if (app.anim.active) hint.textContent = app.anim.label ? (app.anim.label + ' — 잠시만요…') : '패를 옮기는 중이에요…';
    else if (app.pendingCard) hint.textContent = '선택창에서 가져갈 패 1장을 눌러 주세요. (취소: 내 패를 다시 누르기)';
    else if (view.phase === 'choose') hint.textContent = isMyTurn ? '선택창에서 가져갈 패 1장을 눌러 주세요.' : '상대가 가져갈 패를 고르는 중이에요.';
    else if (view.phase === 'go_stop' && isMyTurn) hint.textContent = '7점을 넘었어요! 고 또는 스톱을 골라 주세요.';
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

    renderScorePanel(view, scores);
    renderLiveCalc(view, scores);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]; });
  }

  /* 상대가 방금 낸 패 — 이벤트 기록의 마지막 '패 내기'가 상대 차례면 그 패. 내가 패를 내면 사라집니다 */
  function lastOppPlayedCard(view) {
    var evs = (view && view.events) || [];
    for (var i = evs.length - 1; i >= 0; i--) {
      var ev = evs[i];
      if (!ev) continue;
      if (ev.type === 'play') {
        if (Number(ev.player) !== Number(view.you) && ev.card && Cards.CARD_MAP[ev.card]) return ev.card;
        return null;
      }
      if (ev.type === 'bomb' || ev.type === 'go' || ev.type === 'stop') return null;
    }
    return null;
  }

  function scoreLinesHtml(score) {
    var lines = (score && score.lines) || [];
    if (!lines.length) return '<li class="empty">아직 점수가 없어요</li>';
    return lines.map(function (l) { return '<li><span>' + escapeHtml(l.label) + '</span><b>+' + l.points + '점</b></li>'; }).join('');
  }

  function renderScorePanel(view, scores) {
    scores = scores || view.scores;
    var nm = namesOf(view);
    var myScore = scores[String(nm.you)] || { total: 0, display_total: 0, lines: [] };
    var oppScore = scores[String(nm.other)] || { total: 0, display_total: 0, lines: [] };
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

  function renderLiveCalc(view, scores) {
    var body = $('liveCalcBody');
    if (!body || !view) return;
    scores = scores || view.scores;
    var nm = namesOf(view);
    var myScore = scores[String(nm.you)] || { total: 0, display_total: 0, lines: [] };
    var oppScore = scores[String(nm.other)] || { total: 0, display_total: 0, lines: [] };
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
    app._gsKey = null;
    $('resultModal').classList.add('is-hidden');
    $('board').classList.remove('show-score');
    $('sheetBackdrop').classList.add('is-hidden');
  }

  function resetAnim() {
    app.anim.active = false;
    app.anim.token += 1;
    app.anim.stage = null;
    app.anim.label = '';
    app.disp = null;
    app.pendingView = null;
    app.goStopPending = false;
    clearTimeout(app.resultTimer); app.resultTimer = null;
    clearTimeout(app.bannerTimer); app.bannerTimer = null;
    var fl = $('flyLayer');
    if (fl) fl.innerHTML = '';
  }

  /* 새 상태가 오면 → (연출 중이면 최신 것만 대기) → runView */
  function applyView(view, opts) {
    if (!view) return;
    if (app.anim.active) {
      if (!app.pendingView || view.seq >= app.pendingView.seq) app.pendingView = view;
      return;
    }
    runView(view, opts);
  }

  function flushPendingViews() {
    if (app.anim.active) return;
    var pv = app.pendingView;
    app.pendingView = null;
    if (!pv) return;
    if (pv.seq > app.lastSeq) runView(pv);
    else { app.view = pv; renderGame(); }
  }

  function runView(view) {
    if (!view) return;
    var prev = app.view;
    var prevSeq = app.lastSeq || 0;
    if (app.viewMode !== app.mode) { prev = null; prevSeq = 0; app.lastSeq = 0; }
    var newRound = !prev || view.round !== prev.round || (prev.phase === 'round_over' && view.phase !== 'round_over');
    if (newRound) {
      $('resultModal').classList.add('is-hidden');
      clearTimeout(app.resultTimer); app.resultTimer = null;
      app.countedKey = null;
      app.pendingCard = null;
      app.log = [];
      app.tableMessage = '';
      app.prevScores = { me: null, opp: null };
      app._gsKey = null;
    }
    var events = (view.events || []).filter(function (ev) { return ev.seq > prevSeq; }).sort(function (a, b) { return a.seq - b.seq; });
    if (newRound || !events.length) {
      finishInstantView(view, prevSeq);
      return;
    }
    var gap = events[0].seq !== prevSeq + 1;
    var actions = 0;
    events.forEach(function (ev) { if (ev.type === 'play' || ev.type === 'bomb' || ev.type === 'choose') actions += 1; });
    if (gap || actions === 0 || actions > 2) {
      // 밀린 이벤트·카드 없는 이벤트(흔들기·고·스톱 등) 또는 따라잡기 — 연출 없이 바로 반영
      finishInstantView(view, prevSeq);
      return;
    }
    runAnimatedView(view, prev, events);
  }

  function finishInstantView(view, prevSeq) {
    app.anim.active = false;
    app.disp = null;
    app.view = view;
    app.viewMode = app.mode;
    if (app.screen !== 'game') showScreen('game');
    layoutFloor();
    processSimpleEvents(view, prevSeq);
    app.lastSeq = view.seq;
    app.pendingCard = null;
    app.goStopPending = false;
    renderPoints();
    renderGame();
    if (view.phase === 'round_over' && view.result) handleRoundOver(view);
    if (app.mode === 'ai') scheduleAI();
    flushPendingViews();
  }

  /* ------------------------------------------------------------ 한 턴 연출 재생 (탁 → 착 → 탁 → 쓰윽) */
  function sleep(ms) { return new Promise(function (res) { setTimeout(res, Math.max(0, ms || 0)); }); }
  function plainRect(r) {
    if (!r || !(r.width > 0) || !(r.height > 0)) return null;
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  }
  function rectOf(el) { return el ? plainRect(el.getBoundingClientRect()) : null; }
  function shrinkRect(r, s) {
    if (!r) return null;
    var w = Math.max(18, r.width * s), h = Math.max(20, r.height * s);
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    return { left: cx - w / 2, top: cy - h / 2, width: w, height: h };
  }

  function snapshotAnimRects() {
    var hand = {};
    var handEl = $('hand');
    if (handEl) handEl.querySelectorAll('.card').forEach(function (c) {
      var id = c.getAttribute('data-hand');
      var r = id ? plainRect(c.getBoundingClientRect()) : null;
      if (id && r) hand[id] = r;
    });
    return {
      hand: hand,
      deck: rectOf($('deckPile')),
      opp: rectOf($('oppHand')) || rectOf($('oppZone')),
      myCap: rectOf($('myCaptured')),
      oppCap: rectOf($('oppCaptured'))
    };
  }

  function makeFlyClone(cardId, from, opts) {
    var layer = $('flyLayer');
    var floorEl = $('floor');
    if (!layer || !floorEl || !from) return null;
    var fr = floorEl.getBoundingClientRect();
    var ox = fr.left + floorEl.clientLeft;
    var oy = fr.top + floorEl.clientTop;
    var el = document.createElement('div');
    el.className = 'fly-card';
    el.style.left = (from.left - ox) + 'px';
    el.style.top = (from.top - oy) + 'px';
    el.style.width = from.width + 'px';
    el.style.height = from.height + 'px';
    el.innerHTML = '<div class="fly-inner"><div class="fly-face fly-front">' + cardArtHtml(cardId) + '</div><div class="fly-face fly-back"><img class="card-img" src="' + Cards.cardBackUri() + '" alt="" draggable="false"></div></div>';
    var inner = el.querySelector('.fly-inner');
    if (opts && opts.flip) inner.style.transform = 'rotateY(180deg)';
    layer.appendChild(el);
    return { el: el, inner: inner };
  }

  function flyTo(clone, to, opts) {
    opts = opts || {};
    if (!clone || !to) return Promise.resolve();
    var from = clone.el.getBoundingClientRect();
    var dx = to.left - from.left;
    var dy = to.top - from.top;
    var sx = to.width / Math.max(1, from.width);
    var sy = to.height / Math.max(1, from.height);
    var dur = Math.max(40, opts.duration || 150);
    var rot0 = opts.rot0 || 0;
    var arc = opts.arc || 0;
    var midS = (1 + (sx + sy) / 2) / 2;
    var kf = arc ? [
      { transform: 'translate(0px, 0px) rotate(' + rot0 + 'deg) scale(1, 1)' },
      { transform: 'translate(' + (dx * 0.55).toFixed(1) + 'px, ' + (dy * 0.55 - arc).toFixed(1) + 'px) rotate(' + (rot0 * 0.35).toFixed(2) + 'deg) scale(' + midS.toFixed(3) + ', ' + midS.toFixed(3) + ')', offset: 0.55 },
      { transform: 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) rotate(0deg) scale(' + sx.toFixed(3) + ', ' + sy.toFixed(3) + ')' }
    ] : [
      { transform: 'translate(0px, 0px) rotate(' + rot0 + 'deg) scale(1, 1)' },
      { transform: 'translate(' + dx.toFixed(1) + 'px, ' + dy.toFixed(1) + 'px) rotate(0deg) scale(' + sx.toFixed(3) + ', ' + sy.toFixed(3) + ')' }
    ];
    var anim = null;
    try { anim = clone.el.animate(kf, { duration: dur, easing: opts.easing || 'cubic-bezier(.35,.05,.4,1)', fill: 'forwards' }); } catch (e) { anim = null; }
    if (clone.inner && opts.flip) {
      try {
        clone.inner.animate([{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(0deg)' }], { duration: Math.max(90, dur * 0.8), easing: 'ease-out', fill: 'forwards' });
      } catch (e2) { clone.inner.style.transform = 'rotateY(0deg)'; }
    }
    if (anim && anim.finished && anim.finished.then) return anim.finished.catch(function () {});
    return sleep(dur);
  }

  function setStageDebug(stage, label, player) {
    app.anim.stage = stage;
    app.anim.label = label || '';
    if (app.disp && player !== undefined && player !== null) {
      var mine = Number(player) === Number(app.view.you);
      app.disp.turnText = mine ? '내가 패를 내는 중…' : '상대가 패를 내는 중…';
      app.disp.turnWait = !mine;
    }
  }

  function applyStageMessage(stage) {
    if (!stage || !stage.message) return;
    app.tableMessage = stage.message;
    app.log.unshift(stage.message);
    if (app.log.length > 14) app.log.length = 14;
  }

  async function runPlaceStage(stage, prev, rects) {
    app.disp.floor = stage.state.floor;
    app.disp.captured = stage.state.captured;
    app.disp.deck = stage.state.deck;
    app.disp.pairTop = stage.pairTop || null;
    app.disp.landed = null;
    var hidden = {}; hidden[stage.card] = true;
    app.disp.hiddenFloor = hidden;
    setStageDebug(stage.flip ? 'draw-fly' : 'play-fly', stage.label, stage.player);
    applyStageMessage(stage);
    renderGame();
    var cardEl = document.querySelector('#floor [data-card="' + stage.card + '"]');
    var target = cardEl ? plainRect(cardEl.getBoundingClientRect()) : null;
    if (!target) { app.disp.hiddenFloor = null; renderGame(); await sleep(stage.wait || 0); return; }
    var fromRect;
    if (stage.from === 'deck') fromRect = rects.deck || rectOf($('deckPile')) || target;
    else if (stage.from === 'hand') fromRect = rects.hand[stage.card] || target;
    else fromRect = rects.opp || target;
    if (stage.from === 'deck') Sfx.flip();
    var clone = makeFlyClone(stage.card, fromRect, { flip: !!stage.flip });
    if (clone) {
      await flyTo(clone, target, {
        duration: stage.flip ? Plan.TIMING.DRAW_FLY : Plan.TIMING.PLAY_FLY,
        flip: !!stage.flip,
        arc: stage.flip ? 7 : 16,
        rot0: stage.flip ? 0 : (stage.from === 'hand' ? 8 : -6),
        easing: stage.flip ? 'cubic-bezier(.25,.55,.4,1)' : 'cubic-bezier(.45,.02,.5,1)'
      });
      clone.el.remove();
    }
    app.disp.hiddenFloor = null;
    app.disp.landed = stage.card;
    setStageDebug(stage.flip ? 'draw-land' : 'play-land', stage.label, stage.player);
    renderGame();
    slotHit(stage.month);
    Sfx.slap();
    playSfxList(stage.sfx, ['slap']);
    if (stage.result === 'bbuck') showFxBanner('뻑!', 'special', 780);
    else if (stage.result === 'jjok') showFxBanner('쪽!', 'special', 780);
    else if (stage.result === 'ddadak') showFxBanner('따닥!', 'special', 780);
    else if (stage.result === 'bbuck_eat') showFxBanner('뻑 먹기!', 'special', 780);
    await sleep(stage.wait || 0);
    app.disp.landed = null;
    renderGame();
  }

  async function runBonusStage(stage, prev, rects) {
    app.disp.floor = stage.state.floor;
    app.disp.captured = prev.captured;
    app.disp.deck = stage.state.deck;
    app.disp.pairTop = null;
    app.disp.landed = null;
    app.disp.hiddenFloor = null;
    setStageDebug('bonus-fly', stage.label, stage.player);
    applyStageMessage(stage);
    renderGame();
    var fromRect;
    if (stage.from === 'deck') fromRect = rects.deck || rectOf($('deckPile'));
    else if (stage.from === 'hand') fromRect = rects.hand[stage.card] || rects.myCap;
    else fromRect = rects.opp || rects.oppCap;
    var destEl = stage.player === app.view.you ? $('myCaptured') : $('oppCaptured');
    var target = shrinkRect(rectOf(destEl) || rectOf($('floor')), 0.42);
    if (stage.from === 'deck') Sfx.flip();
    var clone = makeFlyClone(stage.card, fromRect, { flip: stage.from === 'deck' });
    if (clone && target) {
      await flyTo(clone, target, { duration: Plan.TIMING.BONUS_FLY, flip: stage.from === 'deck', arc: 8 });
      clone.el.remove();
    }
    app.disp.captured = stage.state.captured;
    setStageDebug('bonus-land', stage.label, stage.player);
    renderGame();
    Sfx.bonus();
    capPop(destEl);
    var pe = Cards.CARD_MAP[stage.card] ? Cards.CARD_MAP[stage.card].pe_value : 0;
    showFxBanner('보너스! +' + pe + '피', 'special', 800);
    await sleep(stage.wait || 0);
  }

  async function runBombStage(stage, prev, rects) {
    app.disp.floor = stage.state.floor;
    app.disp.captured = prev.captured;
    app.disp.deck = stage.state.deck;
    app.disp.pairTop = null;
    app.disp.landed = null;
    var hidden = {};
    (stage.addCards || []).forEach(function (id) { hidden[id] = true; });
    app.disp.hiddenFloor = hidden;
    setStageDebug('bomb-fly', stage.label, stage.player);
    applyStageMessage(stage);
    renderGame();
    Sfx.fan();
    var jobs = [];
    for (var i = 0; i < stage.addCards.length; i++) {
      var id = stage.addCards[i];
      var cel = document.querySelector('#floor [data-card="' + id + '"]');
      var target = cel ? plainRect(cel.getBoundingClientRect()) : null;
      var from = rects.hand[id] || rects.opp || target;
      if (!target) continue;
      var clone = makeFlyClone(id, from, { flip: false });
      if (!clone) continue;
      jobs.push(flyOneBomb(clone, target, i));
      await sleep(Plan.TIMING.BOMB_STAGGER);
    }
    await Promise.all(jobs);
    app.disp.hiddenFloor = null;
    setStageDebug('bomb-land', stage.label, stage.player);
    renderGame();
    slotHit(stage.month);
    Sfx.bomb();
    showFxBanner('💥 폭탄!', 'go', 900);
    await sleep(stage.wait || 0);
  }
  function flyOneBomb(clone, target, i) {
    return flyTo(clone, target, { duration: Plan.TIMING.BOMB_FLY, rot0: (i % 2 ? -5 : 6), arc: 10, easing: 'cubic-bezier(.45,.02,.5,1)' }).then(function () {
      clone.el.remove();
      Sfx.slap();
    });
  }

  async function runCaptureStage(stage, prev) {
    var sources = [];
    (stage.cards || []).forEach(function (id) {
      var el = document.querySelector('#floor [data-card="' + id + '"]');
      var r = el ? plainRect(el.getBoundingClientRect()) : null;
      if (r) sources.push({ id: id, r: r });
    });
    app.disp.floor = stage.state.floor;
    app.disp.captured = prev.captured;
    app.disp.deck = stage.state.deck;
    app.disp.pairTop = null;
    app.disp.landed = null;
    app.disp.hiddenFloor = null;
    setStageDebug('sweep', stage.label || '쓰윽', stage.player);
    if (stage.message) applyStageMessage(stage);
    if (stage.banner) showFxBanner(stage.banner, 'special', 820);
    renderGame();
    var destEl = stage.player === app.view.you ? $('myCaptured') : $('oppCaptured');
    var target = shrinkRect(rectOf(destEl) || rectOf($('floor')), 0.34);
    if (sources.length) Sfx.sweep();
    var jobs = [];
    sources.forEach(function (s, i) {
      var clone = makeFlyClone(s.id, s.r, { flip: false });
      if (!clone || !target) return;
      jobs.push(flyTo(clone, target, { duration: Plan.TIMING.SWEEP_FLY, easing: 'cubic-bezier(.45,.05,.55,1)', rot0: (i % 2 ? -5 : 5) }).then(function () { clone.el.remove(); }));
    });
    if (jobs.length) await Promise.all(jobs);
    app.disp.captured = stage.state.captured;
    setStageDebug('sweep-done', stage.label || '쓰윽', stage.player);
    renderGame();
    if (destEl) capPop(destEl);
    await sleep(stage.wait || 0);
  }

  async function runEventStage(stage, view) {
    setStageDebug('event-' + (stage.evType || ''), stage.label || '', stage.player !== undefined ? stage.player : null);
    if (stage.message) applyStageMessage(stage);
    playSfxList(stage.sfx);
    if (stage.evType === 'go') {
      var isMe = Number(stage.player) === Number(view.you);
      var n = stage.goCount || 1;
      var other = 1 - view.you;
      var oname = app.mode === 'ai' ? 'AI' : ((view.names && view.names[other]) || '상대');
      showFxBanner(isMe ? ('🔥 ' + n + '고!!') : ('🔥 ' + oname + '가 ' + n + '고! 를 외쳤습니다!'), 'go', 1150);
    } else if (stage.evType === 'shake') {
      showFxBanner('🌀 ' + (stage.month || '') + '월 흔들기!', 'go', 820);
    } else if (stage.evType === 'go_stop_prompt' || stage.evType === 'turn') {
      if (app.disp) { app.disp.turnText = null; }
    }
    if (stage.wait) await sleep(stage.wait);
  }

  async function runAnimatedView(view, prev, events) {
    var plan;
    try { plan = Plan.buildPlan(prev, view, events); } catch (err) { plan = null; }
    if (!plan || !plan.stages.length) { finishInstantView(view, (app.lastSeq || 0)); return; }
    var gen = app.gen;
    app.anim.active = true;
    app.anim.token += 1;
    var token = app.anim.token;
    app.view = view;
    app.viewMode = app.mode;
    app.goStopPending = false;
    if (app.screen !== 'game') showScreen('game');
    layoutFloor();
    var rects = snapshotAnimRects();
    app.disp = {
      floor: plan.pre.floor, captured: plan.pre.captured, deck: plan.pre.deck,
      hiddenFloor: null, pairTop: null, landed: null, turnText: '패를 옮기는 중…', turnWait: false
    };
    setStageDebug('start', '');
    renderGame();
    var display = plan.pre;
    try {
      for (var i = 0; i < plan.stages.length; i++) {
        if (gen !== app.gen || token !== app.anim.token) return;
        var st = plan.stages[i];
        if (st.kind === 'place') await runPlaceStage(st, display, rects);
        else if (st.kind === 'bonus') await runBonusStage(st, display, rects);
        else if (st.kind === 'bomb') await runBombStage(st, display, rects);
        else if (st.kind === 'capture') await runCaptureStage(st, display);
        else await runEventStage(st, view);
        display = st.state;
      }
    } catch (err) {
      /* 연출 중 예외가 나도 판은 계속 진행 */
    }
    if (gen !== app.gen || token !== app.anim.token) return;
    app.anim.active = false;
    app.disp = null;
    app.anim.stage = null;
    app.anim.label = '';
    app.lastSeq = view.seq;
    app.pendingCard = null;
    var fl = $('flyLayer');
    if (fl) fl.innerHTML = '';
    renderPoints();
    renderGame();
    if (view.phase === 'round_over' && view.result) handleRoundOver(view);
    if (app.mode === 'ai') scheduleAI();
    flushPendingViews();
  }

  /* ------------------------------------------------------------ 결과 처리 */
  function handleRoundOver(view) {
    var result = view.result;
    if (!result) return;
    var me = view.you;
    var key = view.round + '|' + result.reason + '|' + result.winner + '|' + result.final_points + '|' + result.base;
    if (app.countedKey === key) {
      if (app.resultTimer) return;
      if (!$('resultModal').classList.contains('is-hidden')) return;
      renderResult(view);
      return;
    }
    app.countedKey = key;
    app.resultFor = key;
    var isNaegari = result.winner === null || result.winner === undefined;
    recordOutcome(me, result.winner, result.final_points || 0, isNaegari);
    var nm = namesOf(view);
    var won = !isNaegari && result.winner === me;
    var delay = 0;
    if (result.reason === 'stop') {
      delay = 900;
      if (won) showFxBanner('✋ 스톱! 승리!', 'win', 1300);
      else showFxBanner('✋ ' + (app.mode === 'ai' ? 'AI' : (nm.oppName || '상대')) + ' 스톱!', 'stop', 1200);
      Sfx.stop();
      setTimeout(function () {
        if (app.view && app.view.phase === 'round_over' && app.view.result && app.view.result.reason === 'stop') {
          if (won) Sfx.win(); else Sfx.lose();
        }
      }, 330);
    } else if (result.reason === 'three_bbuck') {
      showFxBanner('💥 쓰리뻑!', 'win', 1100);
      Sfx.win();
    } else if (isNaegari) {
      Sfx.lose();
    } else {
      if (won) Sfx.win(); else Sfx.lose();
    }
    clearTimeout(app.resultTimer);
    app.resultTimer = null;
    if (delay > 0) {
      app.resultTimer = setTimeout(function () {
        app.resultTimer = null;
        if (app.view && app.view.phase === 'round_over') renderResult(app.view);
      }, delay);
    } else {
      renderResult(view);
    }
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

    // 🏆 랭킹 (ranking.js) — matgo
    try {
      if (window.PlayRanking && won) {
        PlayRanking.result('matgo', app.records.bestScore || result.final_points, { into: document.querySelector('#resultModal .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }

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
    // 결과 화면 도전장 문구 — 이 판의 실제 점수 기록을 담는다
    var chText;
    if (isNaegari) chText = '치매예방 한판 맞고 나가리! 한 판 이길 수 있어?';
    else if (won) chText = '치매예방 한판 맞고 ' + result.final_points + '점으로 이겼어요! 내 기록 이길 수 있어?';
    else chText = '치매예방 한판 맞고 ' + result.final_points + '점 차로 아쉽게 졌어요! 너라면 이길 수 있어?';
    var chBtn = $('btnResultChallenge');
    if (chBtn) chBtn.setAttribute('data-challenge-text', chText);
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
    if (matches.length === 2) {
      // 바닥에 같은 월 2장 → 어느 것을 가져갈지 선택 창을 띄운다
      app.pendingCard = cardId;
      app.tableMessage = '어느 패를 가져갈까요? 2장 중 1장을 누르세요!';
      Sfx.tap();
      renderGame();
      return;
    }
    // 0장·1장 → 바로 내기, 3장(뻑) → 고르지 않고 4장 모두 가져가므로 바로 내기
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
  /* 선택 창(두 장 중 1장)에서 고른 패 — 손패로 맞출 때와 뒤집은 패로 맞출 때 모두 여기로 들어옵니다 */
  function onPickOption(floorId) {
    var view = app.view;
    if (!view || app.anim.active) return;
    if (app.pendingCard) { onFloorCardClick(floorId); return; }
    if (view.phase === 'choose' && view.pending_choice) {
      if (Number(view.pending_choice.player) !== Number(view.you)) return;
      if ((view.pending_choice.options || []).indexOf(floorId) < 0) return;
      Sfx.tap();
      doAction({ type: 'choose', card: floorId });
    }
  }

  function doAction(action) {
    if (!app.view || app.anim.active) return;
    if (action.type === 'go' || action.type === 'stop') app.goStopPending = true;
    if (app.mode === 'ai') localAction(action);
    else sendOnlineAction(action);
  }

  /* ------------------------------------------------------------ AI 대전 */
  function startAIMode() {
    preloadCards();
    endOnlineSession();
    app.gen += 1;
    resetAnim();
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
      app.goStopPending = false;
      Sfx.error();
      toast(err && err.message ? err.message : '할 수 없는 동작이에요.');
      renderGame();
      return;
    }
    app.pendingCard = null;
    syncLocalView();
  }

  function scheduleAI() {
    clearTimeout(app.aiTimer);
    if (app.mode !== 'ai' || !app.localState) return;
    if (app.anim.active || app.pendingView) return;
    var st = app.localState;
    if (st.phase !== 'turn' && st.phase !== 'go_stop' && st.phase !== 'choose') return;
    if (Number(st.turn) !== 1) return;
    var gen = app.gen;
    var delay = app.aiLevel === 'easy' ? 900 : (app.aiLevel === 'medium' ? 780 : 680);
    delay += Math.floor(Math.random() * 260);
    app.aiTimer = setTimeout(function () {
      if (gen !== app.gen || app.mode !== 'ai' || !app.localState) return;
      if (app.screen !== 'game') return;
      var state = app.localState;
      if ((state.phase !== 'turn' && state.phase !== 'go_stop' && state.phase !== 'choose') || Number(state.turn) !== 1) return;
      var rng = Math.random;
      var action = AI.chooseAction(state, 1, app.aiLevel, rng);
      if (!action) return;
      try {
        Engine.applyAction(state, 1, action);
      } catch (err) {
        // 혹시 모를 예외 — 합법적인 첫 수로 대체
        var legal = Engine.legalMoves(state, 1);
        if (state.phase === 'choose') action = { type: 'choose', card: (state.pending_choice && state.pending_choice.options[0]) || '' };
        else if (state.phase === 'go_stop') action = { type: 'stop' };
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
        resetAnim();
        app.lastSeq = 0;
        app.view = null; app.viewMode = null;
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
    resetAnim();
    app.lastSeq = 0; app.view = null; app.viewMode = null;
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
    app.actionBusy = true; app.goStopPending = true;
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
          app.goStopPending = false;
          Sfx.error();
          toast((res.body && res.body.detail) || '동작을 보내지 못했어요.');
          // 최신 상태로 다시 맞춥니다
          apiFetch('/api/matgo/rooms/' + app.room.code + '?token=' + encodeURIComponent(app.room.token || ''), { method: 'GET' }, 8000)
            .then(function (r2) { if (r2.ok && r2.body && r2.body.ok) applyView(r2.body.state); else renderGame(); });
        }
      })
      .catch(function () {
        if (gen !== app.gen) return;
        app.goStopPending = false;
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
    resetAnim();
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

    // 고정 슬롯 바닥판(1~12월 12칸 + 더미) 만들고, CC0 효과음을 미리 받아 둡니다
    buildFloorDom();
    loadSounds();

    // 홈 히어로 카드 장식
    $('heroCard1').innerHTML = cardArtHtml('hw01_gwang');
    $('heroCard2').innerHTML = cardArtHtml('hw03_hongdan');
    $('heroCard3').innerHTML = cardArtHtml('hw08_yeol');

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

    // 게임 버튼들 — 고/스톱 선택 카드의 큰 버튼
    $('btnGoBig').addEventListener('click', function () {
      unlockAudio();
      if (app.anim.active || app.actionBusy) return;
      Sfx.go();
      doAction({ type: 'go' });
      renderGame();
    });
    $('btnStopBig').addEventListener('click', function () {
      unlockAudio();
      if (app.anim.active || app.actionBusy) return;
      doAction({ type: 'stop' });
      renderGame();
    });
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

    // 화면 크기가 바뀌면(회전·주소창 접힘) 고정 바닥판 크기만 다시 맞춘다(칸 수는 그대로)
    window.addEventListener('resize', function () {
      if (app.screen === 'game') { layoutFloor(); renderGame(); }
    });
    if (window.visualViewport) window.visualViewport.addEventListener('resize', function () {
      if (app.screen === 'game') layoutFloor();
    });
    if (typeof ResizeObserver !== 'undefined' && $('floor')) {
      try {
        var lastFloorBox = '';
        new ResizeObserver(function () {
          if (app.screen !== 'game') return;
          var f = $('floor');
          var box = f.clientWidth + 'x' + f.clientHeight;
          if (box === lastFloorBox) return;
          lastFloorBox = box;
          layoutFloor();
          if (app.view) renderGame();
        }).observe($('floor'));
      } catch (e) { /* */ }
    }

    // 키보드
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (!$('rulesModal').classList.contains('is-hidden')) closeRules();
        else if ($('board').classList.contains('show-score')) closeSheet();
      }
    });

    // 첫 사용자 동작에서 오디오 잠금 해제(iOS·모바일) + 효과음 미리 받기
    document.addEventListener('pointerdown', function () {
      unlockAudio();
    }, { passive: true });

    // 검증용 디버그 훅(테스트에서 연출 단계·효과음을 확인)
    window.__matgoDebug = {
      stage: function () { return app.anim.stage; },
      label: function () { return app.anim.label; },
      animating: function () { return !!app.anim.active; },
      busy: function () { return !!(app.anim.active || app.pendingView || app.actionBusy); },
      lastSfx: function () { return app.lastSfx; },
      sfxCount: function () { return app.sfxCount || 0; },
      soundsLoaded: function () { return Object.keys(soundBuffers).length; },
      soundFiles: function () { return Object.keys(SOUND_FILES).length; },
      bgmPlaying: function () { return !!bgmSource; },
      bgmGain: function () { return bgmGain ? bgmGain.gain.value : 0; },
      bgmLoaded: function () { return !!soundBuffers.bgm; },
      bgmStarts: function () { return app.bgmStarts || 0; },
      floorMode: function () { return app.floorMode; },
      slotIds: function () { return Object.keys(app.slotEls || {}).length; },
      goStopShown: function () { return $('goStopOverlay') && !$('goStopOverlay').classList.contains('is-hidden'); },
      bannerText: function () { return ($('fxBanner') && !$('fxBanner').classList.contains('is-hidden')) ? $('fxBannerText').textContent : ''; },
      state: function () { return app.view ? { phase: app.view.phase, turn: app.view.turn, you: app.view.you, round: app.view.round, seq: app.view.seq } : null; },
      /* 검증용: 바닥·먹은 패·선택 대기 상태를 그대로 읽는다 */
      floorIds: function () { return app.view ? (app.view.floor || []).slice() : []; },
      captured: function () { return app.view ? JSON.parse(JSON.stringify(app.view.captured || {})) : null; },
      pendingChoice: function () { return app.view && app.view.pending_choice ? JSON.parse(JSON.stringify(app.view.pending_choice)) : null; },
      pendingCard: function () { return app.pendingCard || null; },
      pickerShown: function () { return !!($('pickOverlay') && !$('pickOverlay').classList.contains('is-hidden')); },
      pickerOptions: function () { return [...document.querySelectorAll('#pickOptions .pick-opt')].map(function (b) { return b.getAttribute('data-pick'); }); },
      scores: function () {
        if (!app.view) return null;
        var you = app.view.you;
        var me = app.view.scores[String(you)] || {};
        var op = app.view.scores[String(1 - you)] || {};
        return { me: me.display_total, opp: op.display_total, myTotal: me.total, myLines: (me.lines || []).map(function (l) { return l.label + ' +' + l.points; }), goCount: me.go_count || 0 };
      },
      /* 검증용: 로컬 AI 대전의 먹은 패를 바꿔 고/스톱 상황을 만든다 */
      rig: function (capturedByPlayer) {
        if (app.mode !== 'ai' || !app.localState) return false;
        try {
          ['0', '1'].forEach(function (p) {
            var c = capturedByPlayer && capturedByPlayer[p];
            if (!c) return;
            ['gwang', 'yeolkkeut', 'tti', 'pi'].forEach(function (k) {
              if (c[k]) app.localState.captured[Number(p)][k] = c[k].slice();
            });
          });
          syncLocalView();
          return true;
        } catch (e) { return false; }
      }
    };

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
  function schedulePreload() { preloadCards(); }
  if (document.readyState === 'complete') schedulePreload();
  else window.addEventListener('load', schedulePreload);
})();

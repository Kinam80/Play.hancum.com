/* =====================================================================
   체스 (/games/chess/) — 화면 · 캔버스 원목 판 · 벡터 말 · Web Audio 소리
   규칙은 js/engine.js (window.ChessEngine)
   ===================================================================== */
(function () {
  'use strict';

  var E = window.ChessEngine;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- localStorage ---------------- */
  var KEY_MUTE = 'cb.chess.mute.v1';
  var KEY_DIFF = 'cb.chess.diff.v1';
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } }

  /* ---------------- Web Audio 합성음 ---------------- */
  var audioCtx = null, muted = lsGet(KEY_MUTE, '0') === '1';
  function getAC() {
    if (!audioCtx) {
      try { var AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); } catch (e) { audioCtx = null; }
    }
    return audioCtx;
  }
  function tone(freq, toFreq, dur, type, vol, delay) {
    if (muted) return;
    try {
      var ac = getAC(); if (!ac) return;
      if (ac.state === 'suspended') ac.resume();
      var t0 = ac.currentTime + (delay || 0);
      var o = ac.createOscillator(), g = ac.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (toFreq && toFreq !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, toFreq), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.1), t0 + Math.min(0.02, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) { /* 소리 실패는 게임을 막지 않는다 */ }
  }
  function knock(vol, pitch, delay) {
    if (muted) return;
    try {
      var ac = getAC(); if (!ac) return;
      if (ac.state === 'suspended') ac.resume();
      var t0 = ac.currentTime + (delay || 0);
      var dur = 0.07;
      var buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
      var data = buf.getChannelData(0);
      for (var i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 2.2);
      var src = ac.createBufferSource(); src.buffer = buf;
      var flt = ac.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = pitch || 1100; flt.Q.value = 0.8;
      var g = ac.createGain(); g.gain.setValueAtTime(vol || 0.16, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(ac.destination);
      src.start(t0);
    } catch (e) {}
  }
  var SFX = {
    select: function () { tone(920, 780, 0.045, 'triangle', 0.05, 0); },
    move: function () { knock(0.17, 1000, 0); tone(185, 120, 0.085, 'sine', 0.13, 0); },
    capture: function () { knock(0.24, 800, 0); knock(0.16, 1400, 0.05); tone(150, 85, 0.12, 'sine', 0.16, 0); },
    castle: function () { knock(0.16, 1000, 0); knock(0.16, 1100, 0.085); },
    check: function () { tone(660, 660, 0.1, 'triangle', 0.1, 0); tone(880, 880, 0.14, 'triangle', 0.1, 0.11); },
    promo: function () { tone(784, 784, 0.09, 'triangle', 0.09, 0); tone(988, 988, 0.09, 'triangle', 0.09, 0.08); tone(1318, 1318, 0.16, 'triangle', 0.1, 0.16); },
    undo: function () { tone(520, 380, 0.09, 'sine', 0.07, 0); },
    win: function () { [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, f, 0.18, 'triangle', 0.1, i * 0.1); }); },
    lose: function () { [440, 370, 294, 220].forEach(function (f, i) { tone(f, f, 0.22, 'sine', 0.09, i * 0.14); }); },
    draw: function () { tone(440, 440, 0.16, 'sine', 0.08, 0); tone(440, 440, 0.22, 'sine', 0.08, 0.18); }
  };

  /* ---------------- 체스 말 벡터 도형 (viewBox 0 0 100 100) ---------------- */
  var PIECES = {
    p: {
      paths: [
        'M50 20a12 12 0 1 0 0.01 0Z',
        'M38 42h24a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h-24a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3z',
        'M39 51h22c1 9 3 16 6 22l4 9h-42l4-9c3-6 5-13 6-22z',
        'M27 82h46a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-46a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'
      ], lines: []
    },
    r: {
      paths: [
        'M26 14h12v9h7v-9h10v9h7v-9h12v22h-48z',
        'M32 36h36l-4 8v24l6 14h-40l6-14v-24z',
        'M25 82h50a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-50a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'
      ], lines: ['M33 58h34', 'M37 44h26']
    },
    n: {
      paths: [
        'M33 82 C31 70 34 58 42 48 C40 40 42 30 48 22 L54 12 L60 22 C72 22 84 28 87 38 C89 44 85 48 80 48 C75 48 68 47 64 50 C60 54 61 64 66 72 C68 76 70 79 72 82 Z',
        'M25 82h50a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-50a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'
      ], lines: ['M52 26 C46 38 47 50 54 60'], eye: 'M69 32a2.6 2.6 0 1 1 -0.01 0Z'
    },
    b: {
      paths: [
        'M50 8a5 5 0 1 0 0.01 0Z',
        'M50 16 C63 22 69 38 62 52 L38 52 C31 38 37 22 50 16Z',
        'M37 51h26a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3h-26a3 3 0 0 1-3-3v-2a3 3 0 0 1 3-3z',
        'M40 59h20c1 8 3 13 6 17l4 6h-40l4-6c3-4 5-9 6-17z',
        'M26 82h48a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-48a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'
      ], lines: ['M58 28 L42 45']
    },
    q: {
      paths: [
        'M24 46 L18 20 L31 33 L37 15 L45 31 L50 12 L55 31 L63 15 L69 33 L82 20 L76 46 Z',
        'M17 17a4 4 0 1 0 0.01 0Z',
        'M37 11a4 4 0 1 0 0.01 0Z',
        'M50 9a4.5 4.5 0 1 0 0.01 0Z',
        'M63 11a4 4 0 1 0 0.01 0Z',
        'M83 17a4 4 0 1 0 0.01 0Z',
        'M25 45h50a3 3 0 0 1 3 3v4a3 3 0 0 1-3 3h-50a3 3 0 0 1-3-3v-4a3 3 0 0 1 3-3z',
        'M30 55h40c-1 9-4 16-7 21l-4 6h-18l-4-6c-3-5-6-12-7-21z',
        'M24 82h52a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-52a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'
      ], lines: ['M32 50h36']
    },
    k: {
      paths: [
        'M45 4h10v7h7v8h-7v7h-10v-7h-7v-8h7z',
        'M27 49 C27 37 37 27 50 27 C63 27 73 37 73 49 Z',
        'M26 49h48a3 3 0 0 1 3 3v3a3 3 0 0 1-3 3h-48a3 3 0 0 1-3-3v-3a3 3 0 0 1 3-3z',
        'M31 58h38c-1 8-4 15-7 19l-4 5h-16l-4-5c-3-4-6-11-7-19z',
        'M24 82h52a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-52a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4z'
      ], lines: []
    }
  };

  var ICON_CACHE = {};
  function pieceIconSvg(pieceChar, size) {
    var key = pieceChar + '_' + (size || 16);
    if (ICON_CACHE[key]) return ICON_CACHE[key];
    var white = pieceChar === pieceChar.toUpperCase();
    var def = PIECES[pieceChar.toLowerCase()];
    var fill = white ? '#f7edd8' : '#3a3029';
    var stroke = white ? '#4a3621' : '#0a0705';
    var lineCol = white ? 'rgba(74,54,33,.6)' : 'rgba(255,255,255,.32)';
    var svg = '<svg viewBox="0 0 100 100" width="' + (size || 16) + '" height="' + (size || 16) + '" aria-hidden="true">';
    def.paths.forEach(function (d) { svg += '<path d="' + d + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="3" stroke-linejoin="round"/>'; });
    def.lines.forEach(function (d) { svg += '<path d="' + d + '" fill="none" stroke="' + lineCol + '" stroke-width="2.6" stroke-linecap="round"/>'; });
    if (def.eye) svg += '<path d="' + def.eye + '" fill="' + lineCol + '"/>';
    svg += '</svg>';
    ICON_CACHE[key] = svg;
    return svg;
  }

  function drawPiece(ctx, pieceChar, cx, cy, size) {
    var white = pieceChar === pieceChar.toUpperCase();
    var def = PIECES[pieceChar.toLowerCase()];
    ctx.save();
    ctx.translate(cx - size / 2, cy - size / 2);
    ctx.scale(size / 100, size / 100);
    var g = ctx.createLinearGradient(22, 8, 74, 96);
    if (white) { g.addColorStop(0, '#fffef8'); g.addColorStop(0.55, '#f4e7cd'); g.addColorStop(1, '#cbb38a'); }
    else { g.addColorStop(0, '#6e6053'); g.addColorStop(0.5, '#3a3029'); g.addColorStop(1, '#120d09'); }
    ctx.fillStyle = g;
    ctx.strokeStyle = white ? '#4a3621' : '#090604';
    ctx.lineWidth = 2.8; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(38,22,6,.45)';
    ctx.shadowBlur = 5; ctx.shadowOffsetY = 4; ctx.shadowOffsetX = 1.5;
    for (var i = 0; i < def.paths.length; i++) {
      var p = new Path2D(def.paths[i]);
      ctx.fill(p); ctx.stroke(p);
    }
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.shadowOffsetX = 0;
    ctx.strokeStyle = white ? 'rgba(74,54,33,.55)' : 'rgba(255,255,255,.3)';
    ctx.lineWidth = 2.4; ctx.lineCap = 'round';
    for (var j = 0; j < def.lines.length; j++) ctx.stroke(new Path2D(def.lines[j]));
    if (def.eye) { ctx.fillStyle = white ? 'rgba(74,54,33,.75)' : 'rgba(255,255,255,.55)'; ctx.fill(new Path2D(def.eye)); }
    ctx.restore();
  }

  /* ---------------- 상태 ---------------- */
  var game = {
    screen: 'home',
    mode: 'ai',      /* 'ai' | '2p' */
    diff: lsGet(KEY_DIFF, 'normal'),
    state: E.initialState(),
    history: [],     /* [{ state, lastMove }] — 무르기용 스냅샷 */
    lastMove: null,  /* {from,to} */
    selected: -1,
    legalFrom: [],   /* 선택한 말의 합법수 */
    status: null,
    over: false,
    thinking: false,
    aiTimer: null,
    pendingPromo: null,
    plyCount: 0
  };
  if (['easy', 'normal', 'hard'].indexOf(game.diff) < 0) game.diff = 'normal';

  var view = { S: 0, dpr: 1, f: 0, cell: 0 };

  var el = {};
  ['app', 'screenHome', 'screenPlay', 'btnMuteHome', 'btnMutePlay', 'btnAiEasy', 'btnAiNormal', 'btnAiHard', 'btnTwoPlayer',
   'btnHome', 'btnHome2', 'modePill', 'avTop', 'avBottom', 'nameTop', 'nameBottom', 'capTop', 'capBottom', 'advTop', 'advBottom',
   'panelTop', 'panelBottom', 'boardWrap', 'board', 'statusBar', 'statusText', 'btnUndo', 'btnNewGame', 'promoOverlay', 'promoRow',
   'btnPromoCancel', 'resultOverlay', 'resEmoji', 'resTitle', 'resSub', 'resDetail', 'btnRematch', 'btnResultHome', 'resHomeLink', 'toast'
  ].forEach(function (id) { el[id] = $(id); });
  var canvas = el.board, ctx = canvas.getContext('2d');

  /* ---------------- 화면 전환 ---------------- */
  function showScreen(name) {
    game.screen = name;
    el.app.setAttribute('data-screen', name);
    el.screenHome.hidden = name !== 'home';
    el.screenPlay.hidden = name !== 'play';
    if (name === 'play') { requestAnimationFrame(layoutBoard); }
  }

  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { el.toast.hidden = true; }, 1600);
  }

  /* ---------------- 시작 / 새 판 ---------------- */
  function startGame(mode, diff) {
    clearTimeout(game.aiTimer); game.aiTimer = null;
    game.mode = mode;
    if (diff) game.diff = diff;
    lsSet(KEY_DIFF, game.diff);
    game.state = E.initialState();
    game.history = [];
    game.lastMove = null;
    game.selected = -1;
    game.legalFrom = [];
    game.over = false;
    game.thinking = false;
    game.pendingPromo = null;
    game.plyCount = 0;
    el.promoOverlay.hidden = true;
    el.resultOverlay.hidden = true;
    game.status = E.getGameStatus(game.state);
    showScreen('play');
    layoutBoard();
    renderAll();
  }

  function backHome() {
    clearTimeout(game.aiTimer); game.aiTimer = null;
    game.thinking = false;
    el.resultOverlay.hidden = true;
    el.promoOverlay.hidden = true;
    showScreen('home');
  }

  /* ---------------- 수 두기 ---------------- */
  function snapshot() {
    return { state: E.cloneState(game.state), lastMove: game.lastMove ? { from: game.lastMove.from, to: game.lastMove.to } : null, plyCount: game.plyCount };
  }

  function doMove(move) {
    game.history.push(snapshot());
    var wasCastle = !!move.castle;
    var wasCapture = !!(move.captured || move.ep);
    var wasPromo = !!move.promo;
    var wasCheck;
    game.state = E.applyMove(game.state, move);
    game.lastMove = { from: move.from, to: move.to };
    game.plyCount++;
    game.selected = -1;
    game.legalFrom = [];
    game.status = E.getGameStatus(game.state);
    wasCheck = game.status.check && !game.status.over;
    if (wasPromo) SFX.promo();
    else if (wasCastle) SFX.castle();
    else if (wasCapture) SFX.capture();
    else SFX.move();
    if (wasCheck) setTimeout(SFX.check, 120);
    afterMove();
  }

  function afterMove() {
    renderAll();
    if (game.status.over) {
      game.over = true;
      clearTimeout(game.aiTimer); game.aiTimer = null;
      game.thinking = false;
      renderAll();
      setTimeout(function () { if (game.over) { showResult(); playOutcomeSound(); } }, 420);
      return;
    }
    if (game.mode === 'ai' && game.state.turn === 'b') {
      game.thinking = true;
      renderAll();
      game.aiTimer = setTimeout(aiTurn, 240);
    }
  }

  function aiTurn() {
    game.aiTimer = null;
    if (!game.thinking || game.over) return;
    var mv = E.chooseMove(game.state, game.diff);
    game.thinking = false;
    if (!mv) { game.over = true; renderAll(); return; }
    var wasCapture = !!(mv.captured || mv.ep);
    var wasCastle = !!mv.castle;
    game.history.push(snapshot());
    game.state = E.applyMove(game.state, mv);
    game.lastMove = { from: mv.from, to: mv.to };
    game.plyCount++;
    game.status = E.getGameStatus(game.state);
    if (mv.promo) SFX.promo();
    else if (wasCastle) SFX.castle();
    else if (wasCapture) SFX.capture();
    else SFX.move();
    if (game.status.check && !game.status.over) setTimeout(SFX.check, 120);
    afterMove();
  }

  function handleSquare(sq) {
    if (game.over || game.thinking || game.pendingPromo) return;
    if (game.mode === 'ai' && game.state.turn !== 'w') return;
    var st = game.state;
    var piece = st.board[sq];
    /* 1) 선택한 말이 있고 그 칸으로 갈 수 있으면 이동 */
    if (game.selected >= 0) {
      var movesTo = game.legalFrom.filter(function (m) { return m.to === sq; });
      if (movesTo.length) {
        if (movesTo[0].promo) {
          game.pendingPromo = { from: game.selected, to: sq };
          el.promoOverlay.hidden = false;
          return;
        }
        doMove(movesTo[0]);
        return;
      }
    }
    /* 2) 내 말을 고르기 */
    if (piece && E.colorOf(piece) === st.turn) {
      if (game.selected === sq) { game.selected = -1; game.legalFrom = []; renderAll(); return; }
      var all = E.legalMoves(st);
      game.selected = sq;
      game.legalFrom = all.filter(function (m) { return m.from === sq; });
      if (game.legalFrom.length === 0) toast('이 말은 지금 움직일 수 없어요');
      SFX.select();
      renderAll();
      return;
    }
    if (game.selected >= 0) { game.selected = -1; game.legalFrom = []; renderAll(); }
  }

  function choosePromo(promo) {
    if (!game.pendingPromo) return;
    var pp = game.pendingPromo;
    game.pendingPromo = null;
    el.promoOverlay.hidden = true;
    var list = E.legalMoves(game.state).filter(function (m) { return m.from === pp.from && m.to === pp.to && m.promo === promo; });
    if (list.length) doMove(list[0]);
  }

  /* ---------------- 무르기 ---------------- */
  function undo() {
    if (game.pendingPromo) { game.pendingPromo = null; el.promoOverlay.hidden = true; return; }
    if (game.over && !el.resultOverlay.hidden) { /* 결과 창이 떠 있으면 먼저 닫지 않고 무시 */ return; }
    if (!game.history.length) return;
    if (game.thinking || game.aiTimer) { clearTimeout(game.aiTimer); game.aiTimer = null; game.thinking = false; }
    var count = 1;
    if (game.mode === 'ai') count = (game.state.turn === 'w') ? Math.min(2, game.history.length) : 1;
    for (var i = 0; i < count; i++) {
      var snap = game.history.pop();
      if (!snap) break;
      game.state = snap.state;
      game.lastMove = snap.lastMove;
      game.plyCount = snap.plyCount;
    }
    game.selected = -1;
    game.legalFrom = [];
    game.over = false;
    game.thinking = false;
    game.status = E.getGameStatus(game.state);
    el.resultOverlay.hidden = true;
    SFX.undo();
    renderAll();
  }

  /* ---------------- 결과 모달 ---------------- */
  var REASON_TEXT = {
    checkmate: '체크메이트 — 킹이 피할 곳도, 막을 곳도 없어요',
    stalemate: '스테일메이트 — 움직일 수 있는 수가 없어 무승부예요',
    insufficient: '기물 부족 — 서로 이길 수 있는 기물이 모자라 무승부예요',
    fifty: '50수 규칙 — 오랫동안 잡기와 폰 이동이 없어 무승부예요'
  };
  function resultInfo() {
    var st = game.status, result = st.result;
    var title, emoji, sub;
    if (result === 'draw') {
      emoji = '🤝'; title = '무승부'; sub = REASON_TEXT[st.reason] || '무승부로 끝났어요';
    } else if (game.mode === 'ai') {
      var win = result === 'w';
      emoji = win ? '👑' : '🥲'; title = win ? '승리!' : '패배';
      sub = win ? '체크메이트 — AI의 킹을 외통으로 몰았어요!' : '체크메이트 — 아쉬워요, 다시 도전해요';
    } else {
      emoji = '👑';
      title = result === 'w' ? '흰색 승리!' : '검은색 승리!';
      sub = '체크메이트 — 멋진 한 판이었어요';
    }
    var modeTxt = game.mode === 'ai' ? ('AI 대전 · ' + diffLabel(game.diff)) : '둘이 하기';
    var detail = modeTxt + ' · 총 ' + game.plyCount + '수';
    return { emoji: emoji, title: title, sub: sub, detail: detail };
  }
  function showResult() {
    var info = resultInfo();
    el.resEmoji.textContent = info.emoji;
    el.resTitle.textContent = info.title;
    el.resSub.textContent = info.sub;
    el.resDetail.textContent = info.detail;
    el.resultOverlay.hidden = false;

    // 🏆 랭킹 (ranking.js) — AI 대전 승리 수 (한 판에 한 번만 오른다)
    try {
      if (window.PlayRanking && game.mode === 'ai' && game.status.result === 'w') {
        var prWins = PlayRanking.bump('chess', game);
        PlayRanking.result('chess', prWins, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }
  function playOutcomeSound() {
    var r = game.status.result;
    if (r === 'draw') SFX.draw();
    else if (game.mode === 'ai') (r === 'w' ? SFX.win : SFX.lose)();
    else SFX.win();
  }

  function diffLabel(d) { return d === 'easy' ? '쉬움' : (d === 'hard' ? '어려움' : '보통'); }

  /* ---------------- 패널 · 상태 표시 ---------------- */
  var INIT_COUNT = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  var CAP_ORDER = ['q', 'r', 'b', 'n', 'p'];
  var CAP_VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  function capturedList(board, colorMissing) {
    /* colorMissing: 'w' → 사라진 흰색 말(검은색이 잡음) */
    var cur = { p: 0, n: 0, b: 0, r: 0, q: 0 };
    for (var i = 0; i < 64; i++) {
      var p = board[i]; if (!p) continue;
      var white = p === p.toUpperCase();
      if ((colorMissing === 'w' && white) || (colorMissing === 'b' && !white)) {
        var t = p.toLowerCase(); if (t !== 'k' && cur[t] !== undefined) cur[t]++;
      }
    }
    var out = [], score = 0;
    for (var k = 0; k < CAP_ORDER.length; k++) {
      var type = CAP_ORDER[k];
      var n = INIT_COUNT[type] - cur[type];
      if (n > 0) { out.push({ type: type, n: n }); score += n * CAP_VALUE[type]; }
    }
    return { list: out, score: score };
  }
  /* 색이 있는 잡힌 말 아이콘: 흰색 말이 잡혔으면 흰 아이콘, 검은 말이면 검은 아이콘 */
  function renderCaptured(elCap, list, whitePiece) {
    if (!list.length) { elCap.innerHTML = '<span class="cap-none">잡힌 말 없음</span>'; return; }
    var html = '', total = 0;
    for (var i = 0; i < list.length; i++) {
      for (var k = 0; k < list[i].n && total < 12; k++) {
        var ch = whitePiece ? list[i].type.toUpperCase() : list[i].type;
        html += pieceIconSvg(ch, 15);
        total++;
      }
    }
    if (total >= 12) html += '<span class="cap-none">+</span>';
    elCap.innerHTML = html;
  }

  function renderPanels() {
    var b = game.state.board;
    var whiteCap = capturedList(b, 'b'); /* 흰색이 잡은 검은 말 */
    var blackCap = capturedList(b, 'w'); /* 검은색이 잡은 흰 말 */
    var diff = whiteCap.score - blackCap.score;
    var topIsBlack = true; /* 화면 위 = 검은색(후수) */
    if (game.mode === 'ai') {
      el.avTop.textContent = '🤖'; el.nameTop.textContent = 'AI · ' + diffLabel(game.diff);
      el.avBottom.textContent = '🤍'; el.nameBottom.textContent = '나 · 흰색';
      el.modePill.textContent = 'AI · ' + diffLabel(game.diff);
    } else {
      el.avTop.textContent = '⚫'; el.nameTop.textContent = '플레이어 2 · 검은색';
      el.avBottom.textContent = '⚪'; el.nameBottom.textContent = '플레이어 1 · 흰색';
      el.modePill.textContent = '둘이 하기';
    }
    /* 위 패널 = 검은색이 잡은 흰 말(흰색 아이콘), 아래 패널 = 흰색이 잡은 검은 말(검은 아이콘) */
    renderCaptured(el.capTop, blackCap.list, true);
    renderCaptured(el.capBottom, whiteCap.list, false);
    el.advTop.textContent = diff < 0 ? '+' + (-diff) : '';
    el.advBottom.textContent = diff > 0 ? '+' + diff : '';
    el.panelTop.classList.toggle('is-turn', !game.over && game.state.turn === 'b');
    el.panelBottom.classList.toggle('is-turn', !game.over && game.state.turn === 'w');
    void topIsBlack;
  }

  function renderStatus() {
    var st = game.status, bar = el.statusBar, txt = el.statusText;
    if (game.over && st) {
      bar.setAttribute('data-tone', 'over');
      if (st.result === 'draw') txt.textContent = '무승부 — ' + (st.reason === 'stalemate' ? '스테일메이트' : (st.reason === 'insufficient' ? '기물 부족' : '50수 규칙'));
      else if (game.mode === 'ai') txt.textContent = st.result === 'w' ? '승리! 체크메이트' : '패배 — 체크메이트';
      else txt.textContent = (st.result === 'w' ? '흰색' : '검은색') + ' 승리 — 체크메이트';
      return;
    }
    if (game.thinking) { bar.setAttribute('data-tone', 'ai'); txt.textContent = 'AI가 수를 생각하고 있어요…'; return; }
    if (st && st.check) {
      bar.setAttribute('data-tone', 'check');
      if (game.mode === 'ai') txt.textContent = game.state.turn === 'w' ? '체크! 킹을 지켜야 해요' : '체크! AI의 킹이 몰렸어요';
      else txt.textContent = (game.state.turn === 'w' ? '흰색' : '검은색') + ' 체크! 킹을 지켜야 해요';
      return;
    }
    bar.setAttribute('data-tone', 'turn');
    var who = game.state.turn === 'w' ? '흰색' : '검은색';
    if (game.selected >= 0) txt.textContent = '갈 칸을 누르세요 — 점(이동) · 고리(잡기)';
    else if (game.mode === 'ai') txt.textContent = game.state.turn === 'w' ? '내 차례 — 흰색 말을 고르세요' : 'AI 차례';
    else txt.textContent = who + ' 차례 — 말을 고르세요';
  }

  function renderAll() {
    renderPanels();
    renderStatus();
    el.btnUndo.disabled = game.history.length === 0 && !game.pendingPromo;
    draw();
  }

  /* ---------------- 캔버스 레이아웃 · 그리기 ---------------- */
  function layoutBoard() {
    if (game.screen !== 'play') return;
    var wrap = el.boardWrap;
    var bw = wrap.clientWidth - 6, bh = wrap.clientHeight - 6;
    if (bw <= 0 || bh <= 0) return;
    var S = Math.max(180, Math.floor(Math.min(bw, bh, 560)));
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    view.S = S; view.dpr = dpr;
    view.f = Math.round(S * 0.052);
    view.cell = (S - view.f * 2) / 8;
    canvas.style.width = S + 'px'; canvas.style.height = S + 'px';
    canvas.width = Math.round(S * dpr); canvas.height = Math.round(S * dpr);
    draw();
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function draw() {
    if (!view.S) return;
    var S = view.S, f = view.f, cell = view.cell;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);

    /* 바깥 나무 프레임 */
    var frameGrad = ctx.createLinearGradient(0, 0, S, S);
    frameGrad.addColorStop(0, '#7a5330'); frameGrad.addColorStop(0.5, '#5e3d20'); frameGrad.addColorStop(1, '#3f2813');
    ctx.fillStyle = frameGrad;
    roundRect(ctx, 0, 0, S, S, S * 0.035); ctx.fill();
    /* 나뭇결 */
    ctx.save(); roundRect(ctx, 0, 0, S, S, S * 0.035); ctx.clip();
    ctx.strokeStyle = 'rgba(30,16,4,.16)';
    for (var g = 0; g < 9; g++) {
      ctx.lineWidth = S * (0.0015 + (g % 3) * 0.0008);
      ctx.beginPath();
      var gy = (g + 0.5) * S / 9;
      ctx.moveTo(0, gy);
      ctx.bezierCurveTo(S * 0.3, gy - S * 0.02, S * 0.65, gy + S * 0.025, S, gy - S * 0.008);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,214,150,.28)'; ctx.lineWidth = 1.5;
    roundRect(ctx, 1.5, 1.5, S - 3, S - 3, S * 0.033); ctx.stroke();

    /* 8×8 칸 */
    var grid = cell * 8;
    for (var r = 0; r < 8; r++) {
      for (var c = 0; c < 8; c++) {
        var x = f + c * cell, y = f + r * cell;
        var light = (r + c) % 2 === 0;
        var sg = ctx.createLinearGradient(x, y, x + cell, y + cell);
        if (light) { sg.addColorStop(0, '#f6e6c6'); sg.addColorStop(1, '#e6d0a6'); }
        else { sg.addColorStop(0, '#b98356'); sg.addColorStop(1, '#9d6b41'); }
        ctx.fillStyle = sg;
        ctx.fillRect(x, y, cell + 0.5, cell + 0.5);
        /* 칸 안쪽 미세한 베벨 */
        ctx.fillStyle = light ? 'rgba(255,255,255,.16)' : 'rgba(255,225,180,.08)';
        ctx.fillRect(x, y, cell + 0.5, cell * 0.06);
        ctx.fillStyle = 'rgba(60,30,8,.08)';
        ctx.fillRect(x, y + cell * 0.94, cell + 0.5, cell * 0.06);
      }
    }
    /* 판 테두리 */
    ctx.strokeStyle = 'rgba(52,28,8,.55)'; ctx.lineWidth = Math.max(1.5, S * 0.006);
    ctx.strokeRect(f, f, grid, grid);
    /* 좌표 (a-h, 1-8) */
    ctx.fillStyle = 'rgba(255,232,190,.82)';
    ctx.font = '700 ' + Math.round(f * 0.62) + 'px Georgia, "Noto Serif KR", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < 8; i++) {
      ctx.fillText('abcdefgh'[i], f + (i + 0.5) * cell, S - f * 0.5 + 0.5);
      ctx.fillText(String(8 - i), f * 0.5, f + (i + 0.5) * cell + 1);
    }

    var st = game.state;
    /* 직전 수 하이라이트 */
    if (game.lastMove) {
      [game.lastMove.from, game.lastMove.to].forEach(function (sq) {
        var c = sq & 7, r = sq >> 3;
        ctx.fillStyle = 'rgba(255,200,60,.42)';
        ctx.fillRect(f + c * cell, f + r * cell, cell + 0.5, cell + 0.5);
        ctx.strokeStyle = 'rgba(255,170,30,.85)'; ctx.lineWidth = Math.max(1.5, cell * 0.035);
        ctx.strokeRect(f + c * cell + 1.5, f + r * cell + 1.5, cell - 3, cell - 3);
      });
    }
    /* 체크 표시 */
    if (game.status && game.status.check) {
      var k = E.findKing(st.board, st.turn);
      if (k >= 0) {
        var kc = k & 7, kr = k >> 3;
        var cx = f + (kc + 0.5) * cell, cy = f + (kr + 0.5) * cell;
        var rg = ctx.createRadialGradient(cx, cy, cell * 0.1, cx, cy, cell * 0.78);
        rg.addColorStop(0, 'rgba(225,50,35,.78)'); rg.addColorStop(1, 'rgba(225,50,35,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(f + kc * cell, f + kr * cell, cell + 0.5, cell + 0.5);
      }
    }
    /* 선택한 칸 */
    if (game.selected >= 0) {
      var sc = game.selected & 7, sr = game.selected >> 3;
      var sx = f + sc * cell, sy = f + sr * cell;
      ctx.fillStyle = 'rgba(255,214,90,.42)';
      ctx.fillRect(sx, sy, cell + 0.5, cell + 0.5);
      ctx.strokeStyle = '#ffd257'; ctx.lineWidth = Math.max(2.5, cell * 0.07);
      ctx.strokeRect(sx + 2.5, sy + 2.5, cell - 5, cell - 5);
    }
    /* 합법수 표시 */
    if (game.selected >= 0 && game.legalFrom.length) {
      var seen = {};
      game.legalFrom.forEach(function (m) {
        if (seen[m.to]) return; seen[m.to] = 1;
        var tc = m.to & 7, tr = m.to >> 3;
        var tx = f + (tc + 0.5) * cell, ty = f + (tr + 0.5) * cell;
        var isCap = !!st.board[m.to] || m.ep;
        if (isCap) {
          ctx.beginPath(); ctx.arc(tx, ty, cell * 0.455, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(205,52,36,.16)'; ctx.fill();
          ctx.strokeStyle = 'rgba(205,52,36,.95)'; ctx.lineWidth = Math.max(3, cell * 0.085); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(tx, ty, cell * 0.17, 0, Math.PI * 2);
          var dg = ctx.createRadialGradient(tx - cell * 0.05, ty - cell * 0.06, cell * 0.02, tx, ty, cell * 0.19);
          dg.addColorStop(0, '#ffe58a'); dg.addColorStop(0.7, '#ffc940'); dg.addColorStop(1, '#e2a41f');
          ctx.fillStyle = dg; ctx.fill();
          ctx.strokeStyle = 'rgba(74,42,10,.9)'; ctx.lineWidth = Math.max(1.4, cell * 0.038); ctx.stroke();
        }
      });
    }
    /* 말 */
    var psize = cell * 0.97;
    for (var sq = 0; sq < 64; sq++) {
      var p = st.board[sq];
      if (!p) continue;
      var pc = sq & 7, pr = sq >> 3;
      drawPiece(ctx, p, f + (pc + 0.5) * cell, f + (pr + 0.5) * cell, psize);
    }
  }

  /* ---------------- 포인터 ---------------- */
  function squareFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var x = (ev.clientX - rect.left) * (view.S / rect.width);
    var y = (ev.clientY - rect.top) * (view.S / rect.height);
    var c = Math.floor((x - view.f) / view.cell);
    var r = Math.floor((y - view.f) / view.cell);
    if (c < 0 || c > 7 || r < 0 || r > 7) return -1;
    return r * 8 + c;
  }
  canvas.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    if (game.screen !== 'play') return;
    var sq = squareFromEvent(ev);
    if (sq >= 0) handleSquare(sq);
  }, { passive: false });

  /* ---------------- 음소거 ---------------- */
  function renderMute() {
    var icon = muted ? '🔇' : '🔊';
    el.btnMuteHome.textContent = icon; el.btnMutePlay.textContent = icon;
    el.btnMuteHome.setAttribute('aria-pressed', muted ? 'false' : 'true');
    el.btnMutePlay.setAttribute('aria-pressed', muted ? 'false' : 'true');
  }
  function toggleMute() {
    muted = !muted;
    lsSet(KEY_MUTE, muted ? '1' : '0');
    renderMute();
    if (!muted) SFX.select();
    toast(muted ? '소리를 껐어요' : '소리를 켰어요');
  }

  /* ---------------- 이벤트 연결 ---------------- */
  el.btnMuteHome.addEventListener('click', toggleMute);
  el.btnMutePlay.addEventListener('click', toggleMute);
  el.btnAiEasy.addEventListener('click', function () { startGame('ai', 'easy'); });
  el.btnAiNormal.addEventListener('click', function () { startGame('ai', 'normal'); });
  el.btnAiHard.addEventListener('click', function () { startGame('ai', 'hard'); });
  el.btnTwoPlayer.addEventListener('click', function () { startGame('2p'); });
  el.btnHome.addEventListener('click', backHome);
  el.btnHome2.addEventListener('click', backHome);
  el.btnUndo.addEventListener('click', undo);
  el.btnNewGame.addEventListener('click', function () { startGame(game.mode, game.diff); });
  el.btnPromoCancel.addEventListener('click', function () { game.pendingPromo = null; el.promoOverlay.hidden = true; });
  el.promoRow.addEventListener('click', function (ev) {
    var btn = ev.target.closest('[data-promo]');
    if (btn) choosePromo(btn.getAttribute('data-promo'));
  });
  el.btnRematch.addEventListener('click', function () { startGame(game.mode, game.diff); });
  el.btnResultHome.addEventListener('click', backHome);
  /* 승급 아이콘 채우기 */
  Array.prototype.forEach.call(el.promoRow.querySelectorAll('.promo-ico'), function (span) {
    span.innerHTML = pieceIconSvg(span.getAttribute('data-piece'), 42);
  });

  window.addEventListener('resize', function () { layoutBoard(); });
  window.addEventListener('orientationchange', function () { setTimeout(layoutBoard, 120); });
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) layoutBoard();
  });
  if (window.ResizeObserver) {
    try { new ResizeObserver(function () { if (game.screen === 'play') layoutBoard(); }).observe(el.boardWrap); } catch (e) {}
  }
  window.addEventListener('keydown', function (ev) {
    if (game.screen !== 'play') return;
    if (ev.key === 'z' || ev.key === 'Z') undo();
  });

  /* ---------------- QA · 디버그 훅 ---------------- */
  window.__chess = {
    info: function () {
      return {
        screen: game.screen, mode: game.mode, diff: game.diff, turn: game.state.turn, over: game.over,
        thinking: game.thinking, selected: game.selected, historyLen: game.history.length, ply: game.plyCount,
        check: !!(game.status && game.status.check), result: game.status ? game.status.result : null,
        reason: game.status ? game.status.reason : null, muted: muted
      };
    },
    state: function () { return E.cloneState(game.state); },
    legal: function () { return E.legalMoves(game.state).map(function (m) { return { from: m.from, to: m.to, uci: E.moveToUci(m), promo: m.promo || '' }; }); },
    center: function (sq) {
      var c = sq & 7, r = sq >> 3;
      return { x: view.f + (c + 0.5) * view.cell, y: view.f + (r + 0.5) * view.cell, S: view.S };
    },
    startGame: startGame, undo: undo, backHome: backHome, handleSquare: handleSquare, choosePromo: choosePromo,
    pieceIconSvg: pieceIconSvg
  };

  /* ---------------- 초기화 ---------------- */
  renderMute();
  (function fillHomeDeco() {
    var deco = $('homeDeco');
    if (!deco) return;
    var row = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
    deco.innerHTML = row.map(function (ch, i) { return pieceIconSvg(i < 4 ? ch.toUpperCase() : ch.toLowerCase(), 30); }).join('');
  })();
  game.status = E.getGameStatus(game.state);
  showScreen('home');

})();

/* =====================================================================
   장기 (/games/janggi/) — 화면 · 캔버스 원목 장기판 · 팔각 한자 장기알 · 소리
   규칙은 js/engine.js (window.JanggiEngine)
   ===================================================================== */
(function () {
  'use strict';

  var E = window.JanggiEngine;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- localStorage ---------------- */
  var K_MUTE = 'cb.janggi.mute.v1', K_DIFF = 'cb.janggi.diff.v1', K_CHARIM = 'cb.janggi.charim.v1', K_HANGUL = 'cb.janggi.hangul.v1';
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  /* ---------------- Web Audio 합성음 ---------------- */
  var audioCtx = null, muted = lsGet(K_MUTE, '0') === '1';
  function getAC() {
    if (!audioCtx) { try { var AC = window.AudioContext || window.webkitAudioContext; if (AC) audioCtx = new AC(); } catch (e) { audioCtx = null; } }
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
    } catch (e) {}
  }
  function clack(vol, cutoff, delay) {
    if (muted) return;
    try {
      var ac = getAC(); if (!ac) return;
      if (ac.state === 'suspended') ac.resume();
      var t0 = ac.currentTime + (delay || 0);
      var dur = 0.06;
      var buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.6);
      var src = ac.createBufferSource(); src.buffer = buf;
      var flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = cutoff || 1500; flt.Q.value = 1.4;
      var g = ac.createGain(); g.gain.setValueAtTime(vol || 0.2, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(ac.destination);
      src.start(t0);
    } catch (e) {}
  }
  var SFX = {
    select: function () { tone(760, 640, 0.04, 'triangle', 0.05, 0); },
    move: function () { clack(0.22, 1500, 0); tone(360, 250, 0.07, 'sine', 0.13, 0); },
    capture: function () { clack(0.3, 1100, 0); clack(0.2, 2000, 0.05); tone(260, 150, 0.12, 'sine', 0.16, 0); },
    check: function () { tone(523, 523, 0.12, 'triangle', 0.11, 0); tone(784, 784, 0.18, 'triangle', 0.11, 0.13); },
    pass: function () { tone(300, 220, 0.1, 'sine', 0.07, 0); },
    undo: function () { tone(500, 360, 0.09, 'sine', 0.07, 0); },
    win: function () { [523, 659, 784, 1046, 1318].forEach(function (f, i) { tone(f, f, 0.18, 'triangle', 0.1, i * 0.1); }); },
    lose: function () { [440, 370, 294, 220].forEach(function (f, i) { tone(f, f, 0.22, 'sine', 0.09, i * 0.14); }); },
    draw: function () { tone(440, 440, 0.16, 'sine', 0.08, 0); tone(440, 440, 0.22, 'sine', 0.08, 0.18); }
  };

  /* ---------------- 상태 ---------------- */
  var game = {
    screen: 'home',
    mode: 'ai',
    diff: lsGet(K_DIFF, 'normal'),
    charim: lsGet(K_CHARIM, 'an'),
    hangul: lsGet(K_HANGUL, '1') !== '0',
    state: E.initialState('an'),
    history: [],
    selected: -1,
    legalFrom: [],
    status: null,
    over: false,
    thinking: false,
    aiTimer: null,
    plyCount: 0
  };
  if (['easy', 'normal', 'hard'].indexOf(game.diff) < 0) game.diff = 'normal';
  if (!E.CHARIM[game.charim]) game.charim = 'an';

  var view = { W: 0, H: 0, dpr: 1, cell: 0, mx: 0, my: 0 };

  var el = {};
  ['app', 'screenHome', 'screenPlay', 'btnMuteHome', 'btnMutePlay', 'charimGrid', 'optHangulHome', 'btnAiEasy', 'btnAiNormal', 'btnAiHard',
   'btnTwoPlayer', 'btnHome', 'btnHome2', 'btnHangul', 'modePill', 'avTop', 'avBottom', 'nameTop', 'nameBottom', 'scoreTop', 'scoreBottom',
   'panelTop', 'panelBottom', 'boardWrap', 'board', 'statusBar', 'statusText', 'btnUndo', 'btnPass', 'btnNewGame',
   'resultOverlay', 'resEmoji', 'resTitle', 'resSub', 'resDetail', 'btnRematch', 'btnResultHome', 'resHomeLink', 'toast'
  ].forEach(function (id) { el[id] = $(id); });
  var canvas = el.board, ctx = canvas.getContext('2d');

  function showScreen(name) {
    game.screen = name;
    el.app.setAttribute('data-screen', name);
    el.screenHome.hidden = name !== 'home';
    el.screenPlay.hidden = name !== 'play';
    if (name === 'play') requestAnimationFrame(layoutBoard);
  }
  function toast(msg) {
    el.toast.textContent = msg; el.toast.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.toast.hidden = true; }, 1600);
  }
  function diffLabel(d) { return d === 'easy' ? '쉬움' : (d === 'hard' ? '어려움' : '보통'); }

  /* ---------------- 시작 / 홈 ---------------- */
  function syncHomeUI() {
    Array.prototype.forEach.call(el.charimGrid.querySelectorAll('[data-charim]'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-charim') === game.charim);
    });
    el.optHangulHome.setAttribute('aria-pressed', game.hangul ? 'true' : 'false');
    el.btnHangul.setAttribute('aria-pressed', game.hangul ? 'true' : 'false');
    el.btnHangul.textContent = game.hangul ? '한글 ON' : '한글 OFF';
  }
  function setCharim(id) {
    if (!E.CHARIM[id]) return;
    game.charim = id; lsSet(K_CHARIM, id); syncHomeUI();
    if (!muted) SFX.select();
  }
  function toggleHangul() {
    game.hangul = !game.hangul; lsSet(K_HANGUL, game.hangul ? '1' : '0');
    syncHomeUI(); draw();
    toast(game.hangul ? '한글 보조 표기를 켰어요' : '한글 보조 표기를 껐어요');
  }

  function startGame(mode, diff) {
    clearTimeout(game.aiTimer); game.aiTimer = null;
    game.mode = mode;
    if (diff) game.diff = diff;
    lsSet(K_DIFF, game.diff);
    game.state = E.initialState(game.charim);
    game.history = [];
    game.selected = -1; game.legalFrom = [];
    game.over = false; game.thinking = false;
    game.plyCount = 0;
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
    showScreen('home');
  }

  /* ---------------- 수 두기 ---------------- */
  function snapshot() {
    return { state: E.cloneState(game.state), plyCount: game.plyCount };
  }
  function applyPlayerMove(m) {
    game.history.push(snapshot());
    var cap = !!m.captured;
    game.state = E.applyMove(game.state, m);
    game.plyCount++;
    game.selected = -1; game.legalFrom = [];
    game.status = E.getGameStatus(game.state);
    if (cap) SFX.capture(); else SFX.move();
    if (game.status.check && !game.status.over) setTimeout(SFX.check, 130);
    afterMove();
  }
  function afterMove() {
    renderAll();
    if (game.status.over) {
      game.over = true; clearTimeout(game.aiTimer); game.aiTimer = null; game.thinking = false;
      renderAll();
      setTimeout(function () { if (game.over) { showResult(); playOutcomeSound(); } }, 420);
      return;
    }
    if (game.mode === 'ai' && game.state.turn === E.HAN) {
      game.thinking = true; renderAll();
      game.aiTimer = setTimeout(aiTurn, 220);
    }
  }
  function aiTurn() {
    game.aiTimer = null;
    if (!game.thinking || game.over) return;
    var mv = E.chooseMove(game.state, game.diff);
    game.thinking = false;
    if (!mv) { doPass(); return; }
    game.history.push(snapshot());
    var cap = !!mv.captured;
    game.state = E.applyMove(game.state, mv);
    game.plyCount++;
    game.status = E.getGameStatus(game.state);
    if (cap) SFX.capture(); else SFX.move();
    if (game.status.check && !game.status.over) setTimeout(SFX.check, 130);
    afterMove();
  }
  function handleCell(r, c) {
    if (game.over || game.thinking) return;
    if (game.mode === 'ai' && game.state.turn !== E.CHO) return;
    if (!E.inBoard(r, c)) return;
    var sq = E.idx(r, c), st = game.state, piece = st.board[sq];
    if (game.selected >= 0) {
      var mv = null;
      for (var i = 0; i < game.legalFrom.length; i++) if (game.legalFrom[i].to === sq) { mv = game.legalFrom[i]; break; }
      if (mv) { applyPlayerMove(mv); return; }
    }
    if (piece && E.colorOf(piece) === st.turn) {
      if (game.selected === sq) { game.selected = -1; game.legalFrom = []; renderAll(); return; }
      var all = E.legalMoves(st);
      game.selected = sq;
      game.legalFrom = all.filter(function (m) { return m.from === sq; });
      if (!game.legalFrom.length) toast('이 말은 지금 갈 곳이 없어요');
      SFX.select();
      renderAll();
      return;
    }
    if (game.selected >= 0) { game.selected = -1; game.legalFrom = []; renderAll(); }
  }

  function canPassNow() {
    if (game.over || game.thinking) return false;
    if (game.mode === 'ai' && game.state.turn !== E.CHO) return false;
    return E.canPass(game.state, game.state.turn);
  }
  function doPass(fromAI) {
    if (!E.canPass(game.state, game.state.turn)) { if (!fromAI) toast('장군을 받는 중에는 쉴 수 없어요'); return; }
    game.history.push(snapshot());
    game.state = E.applyPass(game.state);
    game.plyCount++;
    game.selected = -1; game.legalFrom = [];
    game.status = E.getGameStatus(game.state);
    SFX.pass();
    if (!fromAI && game.state.turn === E.HAN && game.mode === '2p') toast('한수 쉼 — 상대에게 차례를 넘겨요');
    afterMove();
  }

  function undo() {
    if (game.over && !el.resultOverlay.hidden) return;
    if (!game.history.length) return;
    if (game.thinking || game.aiTimer) { clearTimeout(game.aiTimer); game.aiTimer = null; game.thinking = false; }
    var count = 1;
    if (game.mode === 'ai') count = (game.state.turn === E.CHO) ? Math.min(2, game.history.length) : 1;
    for (var i = 0; i < count; i++) {
      var snap = game.history.pop(); if (!snap) break;
      game.state = snap.state; game.plyCount = snap.plyCount;
    }
    game.selected = -1; game.legalFrom = [];
    game.over = false; game.thinking = false;
    game.status = E.getGameStatus(game.state);
    el.resultOverlay.hidden = true;
    SFX.undo();
    renderAll();
  }

  /* ---------------- 결과 ---------------- */
  function fmtScore(n) { return (Math.round(n * 10) / 10).toString(); }
  function resultInfo() {
    var st = game.status, sc = st.score || E.score(game.state);
    var title, emoji, sub;
    var choWin = st.result === E.CHO, hanWin = st.result === E.HAN;
    if (st.result === 'draw') {
      emoji = '🤝'; title = '무승부'; sub = '점수까지 같아 무승부예요';
    } else if (st.reason === 'checkmate') {
      emoji = '👑';
      if (game.mode === 'ai') { title = choWin ? '승리!' : '패배'; sub = choWin ? '외통 — 한(漢)의 궁을 꼼짝 못 하게 몰았어요!' : '외통 — 내 궁이 막혔어요. 다시 도전해요'; }
      else { title = (choWin ? '초(楚)' : '한(漢)') + ' 승리!'; sub = '외통 — 상대 궁을 피할 곳 없이 몰았어요'; }
    } else {
      /* 점수 판정 (연속 한수 쉼 · 50수 무포획) */
      emoji = '🧮';
      if (game.mode === 'ai') { title = choWin ? '점수승!' : '점수패'; sub = '점수 판정 — 초 ' + fmtScore(sc.cho) + '점 · 한 ' + fmtScore(sc.han) + '점'; }
      else { title = (choWin ? '초(楚)' : (hanWin ? '한(漢)' : '무승부')) + (st.result === 'draw' ? '' : ' 점수승!'); sub = '점수 판정 — 초 ' + fmtScore(sc.cho) + '점 · 한 ' + fmtScore(sc.han) + '점'; }
    }
    var modeTxt = game.mode === 'ai' ? ('AI 대전 · ' + diffLabel(game.diff)) : '둘이 하기';
    var detail = modeTxt + ' · ' + (E.CHARIM[game.state.charim] ? E.CHARIM[game.state.charim].name : '') + ' · 총 ' + game.plyCount + '수';
    return { emoji: emoji, title: title, sub: sub, detail: detail };
  }
  function showResult() {
    var info = resultInfo();
    el.resEmoji.textContent = info.emoji; el.resTitle.textContent = info.title;
    el.resSub.textContent = info.sub; el.resDetail.textContent = info.detail;
    el.resultOverlay.hidden = false;

    // 🏆 랭킹 (ranking.js) — AI 대전 승리 수 (한 판에 한 번만 오른다)
    try {
      if (window.PlayRanking && game.mode === 'ai' && game.status.result === E.CHO) {
        var prWins = PlayRanking.bump('janggi', game);
        PlayRanking.result('janggi', prWins, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }
  function playOutcomeSound() {
    var r = game.status.result;
    if (r === 'draw') SFX.draw();
    else if (game.mode === 'ai') (r === E.CHO ? SFX.win : SFX.lose)();
    else SFX.win();
  }

  /* ---------------- 패널 · 상태 ---------------- */
  function renderPanels() {
    var sc = (game.status && game.status.score) ? game.status.score : E.score(game.state);
    if (game.mode === 'ai') {
      el.avTop.textContent = '🤖'; el.nameTop.textContent = 'AI · ' + diffLabel(game.diff) + ' · 한(漢)';
      el.avBottom.textContent = '🔵'; el.nameBottom.textContent = '나 · 초(楚)';
      el.modePill.textContent = 'AI · ' + diffLabel(game.diff);
    } else {
      el.avTop.textContent = '🔴'; el.nameTop.textContent = '플레이어 2 · 한(漢)';
      el.avBottom.textContent = '🔵'; el.nameBottom.textContent = '플레이어 1 · 초(楚)';
      el.modePill.textContent = '둘이 하기';
    }
    el.scoreTop.textContent = '漢 ' + fmtScore(sc.han) + '점';
    el.scoreBottom.textContent = '楚 ' + fmtScore(sc.cho) + '점';
    el.panelTop.classList.toggle('is-turn', !game.over && game.state.turn === E.HAN);
    el.panelBottom.classList.toggle('is-turn', !game.over && game.state.turn === E.CHO);
  }
  function renderStatus() {
    var st = game.status, bar = el.statusBar, txt = el.statusText;
    if (game.over && st) {
      bar.setAttribute('data-tone', 'over');
      if (st.reason === 'checkmate') txt.textContent = (st.result === E.CHO ? '초(楚)' : '한(漢)') + ' 승리 — 외통!';
      else txt.textContent = '점수 판정 — 초 ' + fmtScore(st.score.cho) + ' : 한 ' + fmtScore(st.score.han);
      return;
    }
    if (game.thinking) { bar.setAttribute('data-tone', 'ai'); txt.textContent = 'AI가 장기를 읽고 있어요…'; return; }
    if (st && st.check) {
      bar.setAttribute('data-tone', 'check');
      if (game.mode === 'ai') txt.textContent = game.state.turn === E.CHO ? '장군! 궁을 지켜야 해요' : '장군! AI의 궁이 몰렸어요';
      else txt.textContent = (game.state.turn === E.CHO ? '초(楚)' : '한(漢)') + ' 장군! 궁을 지켜야 해요';
      return;
    }
    bar.setAttribute('data-tone', 'turn');
    if (game.selected >= 0) txt.textContent = '갈 곳을 누르세요 — 점(이동) · 고리(잡기)';
    else if (game.mode === 'ai') txt.textContent = game.state.turn === E.CHO ? '내 차례 — 초(楚) 말을 고르세요' : '한(漢) 차례';
    else txt.textContent = (game.state.turn === E.CHO ? '초(楚)' : '한(漢)') + ' 차례 — 말을 고르세요';
  }
  function renderAll() {
    renderPanels(); renderStatus();
    el.btnUndo.disabled = game.history.length === 0;
    el.btnPass.disabled = !canPassNow();
    draw();
  }

  /* ---------------- 캔버스 ---------------- */
  function layoutBoard() {
    if (game.screen !== 'play') return;
    var wrap = el.boardWrap;
    var bw = wrap.clientWidth - 4, bh = wrap.clientHeight - 4;
    if (bw <= 0 || bh <= 0) return;
    var cell = Math.min(bw / 9.5, bh / 10.9, 56);
    cell = Math.max(22, cell);
    var W = Math.round(cell * 9.5), H = Math.round(cell * 10.9);
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    view.cell = (W - 0) / 9.5; view.W = W; view.H = H; view.dpr = dpr;
    view.mx = (W - view.cell * 8) / 2; view.my = (H - view.cell * 9) / 2;
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    draw();
  }
  function px(c) { return view.mx + c * view.cell; }
  function py(r) { return view.my + r * view.cell; }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }
  function octPath(c, cx, cy, r) {
    c.beginPath();
    for (var k = 0; k < 8; k++) {
      var a = Math.PI / 8 + k * Math.PI / 4;
      var x = cx + r * Math.cos(a), y = cy + r * Math.sin(a);
      if (k === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  }

  var PIECE_R = { k: 0.47, r: 0.44, c: 0.44, h: 0.41, e: 0.41, a: 0.385, p: 0.385 };

  /* 진영 색 — 정통 고대비 진파랑(초 楚) · 진한 붉은색(한 漢), 눈이 편하도록 바탕은 밝은 상아색 */
  var SIDE_COLOR = {
    cho: { ink: '#0D47A1', ring: '#1565C0', glare: 'rgba(13,71,161,.10)' },
    han: { ink: '#B71C1C', ring: '#C62828', glare: 'rgba(183,28,28,.10)' }
  };

  function drawPiece(piece, cx, cy, cell) {
    var col = E.colorOf(piece);
    var t = piece.toLowerCase();
    var r = cell * (PIECE_R[t] || 0.4);
    var sc = col === E.CHO ? SIDE_COLOR.cho : SIDE_COLOR.han;
    ctx.save();
    /* 그림자 — 판 위에 또렷하게 떠 보이도록 선명하게 */
    ctx.beginPath();
    ctx.ellipse(cx + r * 0.07, cy + r * 0.17, r * 1.0, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(35,18,2,.46)';
    ctx.filter = 'blur(1.6px)';
    ctx.fill();
    ctx.filter = 'none';
    /* 팔각 밝은 상아색 몸체 */
    octPath(ctx, cx, cy, r);
    var g = ctx.createRadialGradient(cx - r * 0.34, cy - r * 0.42, r * 0.08, cx, cy, r * 1.05);
    g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.5, '#FFF9EA'); g.addColorStop(1, '#F2E0BC');
    ctx.fillStyle = g; ctx.fill();
    /* 짙은 외곽선 */
    ctx.strokeStyle = '#3E2723'; ctx.lineWidth = Math.max(1.7, r * 0.10); ctx.lineJoin = 'round'; ctx.stroke();
    /* 안쪽 밝은 테 */
    octPath(ctx, cx, cy, r * 0.87);
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(0.9, r * 0.045); ctx.stroke();
    /* 진영 색 팔각 링 */
    octPath(ctx, cx, cy, r * 0.79);
    ctx.strokeStyle = sc.ring; ctx.lineWidth = Math.max(1.8, r * 0.105); ctx.stroke();
    /* 한자 — 굵은 획(900) + 같은 색 테두리 보강으로 또렷하게 */
    var hanja = E.PIECE_HANJA[col][t];
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.fillStyle = sc.ink; ctx.strokeStyle = sc.ink;
    if (game.hangul) {
      ctx.font = '900 ' + (r * 0.86).toFixed(1) + 'px "Noto Serif CJK KR", "Noto Serif KR", "Nanum Myeongjo", "Batang", serif';
      ctx.lineWidth = Math.max(0.7, r * 0.03);
      ctx.strokeText(hanja, cx, cy - r * 0.15);
      ctx.fillText(hanja, cx, cy - r * 0.15);
      /* 한글 보조 표기 */
      var ko = t === 'k' ? '궁' : E.PIECE_NAME_KO[t];
      ctx.font = '900 ' + (r * 0.38).toFixed(1) + 'px "Pretendard", "Noto Sans KR", "Malgun Gothic", sans-serif';
      ctx.lineWidth = Math.max(0.5, r * 0.025);
      ctx.strokeText(ko, cx, cy + r * 0.60);
      ctx.fillText(ko, cx, cy + r * 0.60);
    } else {
      ctx.font = '900 ' + (r * 1.06).toFixed(1) + 'px "Noto Serif CJK KR", "Noto Serif KR", "Nanum Myeongjo", "Batang", serif';
      ctx.lineWidth = Math.max(0.8, r * 0.032);
      ctx.strokeText(hanja, cx, cy + r * 0.03);
      ctx.fillText(hanja, cx, cy + r * 0.03);
    }
    /* 살짝 광택 */
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.34, cy - r * 0.42, r * 0.3, r * 0.14, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,.42)'; ctx.fill();
    ctx.restore();
  }

  function draw() {
    if (!view.W) return;
    var cell = view.cell, W = view.W, H = view.H;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    /* 바깥 나무 프레임 */
    var fg = ctx.createLinearGradient(0, 0, W, H);
    fg.addColorStop(0, '#7b5430'); fg.addColorStop(0.5, '#5d3d20'); fg.addColorStop(1, '#3e2712');
    ctx.fillStyle = fg;
    roundRect(ctx, 0, 0, W, H, cell * 0.28); ctx.fill();
    ctx.save(); roundRect(ctx, 0, 0, W, H, cell * 0.28); ctx.clip();
    ctx.strokeStyle = 'rgba(26,14,4,.16)';
    for (var g = 0; g < 12; g++) {
      ctx.lineWidth = 1 + (g % 3) * 0.3;
      var gy = (g + 0.5) * H / 12;
      ctx.beginPath(); ctx.moveTo(0, gy);
      ctx.bezierCurveTo(W * 0.28, gy - H * 0.014, W * 0.66, gy + H * 0.016, W, gy - H * 0.006);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,214,150,.26)'; ctx.lineWidth = 1.5;
    roundRect(ctx, 1.5, 1.5, W - 3, H - 3, cell * 0.27); ctx.stroke();

    /* 판면 (밝은 원목) */
    var inset = cell * 0.34;
    var bg = ctx.createLinearGradient(0, inset, 0, H - inset);
    bg.addColorStop(0, '#FBE9C8'); bg.addColorStop(0.5, '#F5DDB2'); bg.addColorStop(1, '#E9C891');
    roundRect(ctx, inset, inset, W - inset * 2, H - inset * 2, cell * 0.14);
    ctx.fillStyle = bg; ctx.fill();
    ctx.save(); roundRect(ctx, inset, inset, W - inset * 2, H - inset * 2, cell * 0.14); ctx.clip();
    /* 나뭇결 (세로) */
    ctx.strokeStyle = 'rgba(120,80,30,.08)'; ctx.lineWidth = 1;
    for (var k = 0; k < 22; k++) {
      var gx = (k + 0.5) * W / 22;
      ctx.beginPath(); ctx.moveTo(gx, inset);
      ctx.bezierCurveTo(gx + cell * 0.1, H * 0.3, gx - cell * 0.1, H * 0.7, gx + cell * 0.04, H - inset);
      ctx.stroke();
    }
    ctx.restore();

    /* 격자 · 궁성 대각선 — 진한 갈색(#4E342E)으로 교차점·궁성을 또렷하게 */
    var line = '#4E342E';
    ctx.strokeStyle = line; ctx.lineCap = 'round';
    ctx.globalAlpha = 1;
    ctx.lineWidth = Math.max(1.8, cell * 0.048);
    var x0 = px(0), x8 = px(8), y0 = py(0), y9 = py(9);
    /* 바깥 테 두 줄 */
    var o = cell * 0.1;
    ctx.strokeRect(x0 - o, y0 - o, x8 - x0 + o * 2, y9 - y0 + o * 2);
    ctx.lineWidth = Math.max(1.4, cell * 0.038);
    for (var r = 0; r <= 9; r++) { ctx.beginPath(); ctx.moveTo(x0, py(r)); ctx.lineTo(x8, py(r)); ctx.stroke(); }
    for (var c = 0; c <= 8; c++) { ctx.beginPath(); ctx.moveTo(px(c), y0); ctx.lineTo(px(c), y9); ctx.stroke(); }
    /* 궁성 X자 (위·아래) */
    function xline(pts) { ctx.beginPath(); ctx.moveTo(px(pts[0][0]), py(pts[0][1])); ctx.lineTo(px(pts[1][0]), py(pts[1][1])); ctx.stroke(); }
    xline([[3, 0], [5, 2]]); xline([[5, 0], [3, 2]]);
    xline([[3, 7], [5, 9]]); xline([[5, 7], [3, 9]]);
    ctx.globalAlpha = 1;

    var st = game.state, lm = st.lastMove;
    /* 직전 수 표시 — 금색 빛 + 도착 칸 금색 고리 */
    if (lm && !lm.pass && lm.from >= 0) {
      [lm.from, lm.to].forEach(function (i, k) {
        var rr = E.rowOf(i), cc = E.colOf(i);
        var cx = px(cc), cy = py(rr);
        var gr = ctx.createRadialGradient(cx, cy, cell * 0.1, cx, cy, cell * 0.66);
        gr.addColorStop(0, k === 1 ? 'rgba(255,193,7,.82)' : 'rgba(255,213,79,.55)');
        gr.addColorStop(1, 'rgba(255,206,90,0)');
        ctx.fillStyle = gr;
        ctx.beginPath(); ctx.arc(cx, cy, cell * 0.66, 0, Math.PI * 2); ctx.fill();
        if (k === 1) {
          ctx.beginPath(); ctx.arc(cx, cy, cell * 0.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#5D4000'; ctx.lineWidth = Math.max(4.0, cell * 0.115); ctx.stroke();
          ctx.beginPath(); ctx.arc(cx, cy, cell * 0.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#FFC107'; ctx.lineWidth = Math.max(2.2, cell * 0.062); ctx.stroke();
        }
      });
    }
    /* 장군 표시 */
    if (game.status && game.status.check) {
      var ksq = E.findKing(st.board, st.turn);
      if (ksq >= 0) {
        var kr = E.rowOf(ksq), kc = E.colOf(ksq);
        var kx = px(kc), ky = py(kr);
        var pulse = 0.55 + 0.25 * Math.sin(Date.now() / 220);
        var rg = ctx.createRadialGradient(kx, ky, cell * 0.1, kx, ky, cell * 0.75);
        rg.addColorStop(0, 'rgba(220,44,30,' + pulse + ')'); rg.addColorStop(1, 'rgba(220,44,30,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(kx, ky, cell * 0.75, 0, Math.PI * 2); ctx.fill();
      }
    }
    /* 선택한 말 — 어두운 테 + 금색 이중 고리 */
    if (game.selected >= 0) {
      var sr = E.rowOf(game.selected), sc2 = E.colOf(game.selected);
      var sx = px(sc2), sy = py(sr);
      ctx.beginPath(); ctx.arc(sx, sy, cell * 0.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,214,64,.30)'; ctx.fill();
      ctx.strokeStyle = '#5D4000'; ctx.lineWidth = Math.max(4.2, cell * 0.125); ctx.stroke();
      ctx.beginPath(); ctx.arc(sx, sy, cell * 0.5, 0, Math.PI * 2);
      ctx.strokeStyle = '#FFD21F'; ctx.lineWidth = Math.max(2.4, cell * 0.072); ctx.stroke();
    }
    /* 합법수 점(이동 · 황록) · 잡기 고리(황록 링) — 말 색(빨강/파랑)과 겹치지 않게 */
    if (game.selected >= 0 && game.legalFrom.length) {
      game.legalFrom.forEach(function (m) {
        var tc = E.colOf(m.to), tr = E.rowOf(m.to);
        var tx = px(tc), ty = py(tr);
        if (m.captured) {
          ctx.beginPath(); ctx.arc(tx, ty, cell * 0.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#1B3D0A'; ctx.lineWidth = Math.max(4.2, cell * 0.12); ctx.stroke();
          ctx.beginPath(); ctx.arc(tx, ty, cell * 0.5, 0, Math.PI * 2);
          ctx.strokeStyle = '#C6FF00'; ctx.lineWidth = Math.max(2.4, cell * 0.072); ctx.stroke();
        } else {
          ctx.beginPath(); ctx.arc(tx, ty, cell * 0.14, 0, Math.PI * 2);
          ctx.fillStyle = '#C6FF00'; ctx.fill();
          ctx.strokeStyle = '#1B3D0A'; ctx.lineWidth = Math.max(1.8, cell * 0.05); ctx.stroke();
        }
      });
    }
    /* 장기알 */
    for (var i = 0; i < E.N; i++) {
      var p = st.board[i]; if (!p) continue;
      drawPiece(p, px(E.colOf(i)), py(E.rowOf(i)), cell);
    }
    /* 판 위 표시: 한수 쉼 직전 안내 */
    if (st.passStreak === 1 && !game.over) {
      ctx.fillStyle = 'rgba(80,50,20,.78)';
      ctx.font = '800 ' + (cell * 0.32).toFixed(1) + 'px "Pretendard", "Noto Sans KR", sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('한수 쉼', px(4), py(4.5));
    }
  }

  /* 체크 표시 펄스 다시 그리기 (체크 중일 때만) */
  setInterval(function () {
    if (game.screen === 'play' && !game.over && game.status && game.status.check) draw();
  }, 90);

  function cellFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var x = (ev.clientX - rect.left) * (view.W / rect.width);
    var y = (ev.clientY - rect.top) * (view.H / rect.height);
    var c = Math.round((x - view.mx) / view.cell);
    var r = Math.round((y - view.my) / view.cell);
    if (!E.inBoard(r, c)) return null;
    var dx = x - px(c), dy = y - py(r);
    if (dx * dx + dy * dy > (view.cell * 0.66) * (view.cell * 0.66)) return null;
    return { r: r, c: c };
  }
  canvas.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    if (game.screen !== 'play') return;
    var pt = cellFromEvent(ev);
    if (pt) handleCell(pt.r, pt.c);
  }, { passive: false });

  /* ---------------- 음소거 ---------------- */
  function renderMute() {
    var icon = muted ? '🔇' : '🔊';
    el.btnMuteHome.textContent = icon; el.btnMutePlay.textContent = icon;
    el.btnMuteHome.setAttribute('aria-pressed', muted ? 'false' : 'true');
    el.btnMutePlay.setAttribute('aria-pressed', muted ? 'false' : 'true');
  }
  function toggleMute() {
    muted = !muted; lsSet(K_MUTE, muted ? '1' : '0');
    renderMute(); if (!muted) SFX.select();
    toast(muted ? '소리를 껐어요' : '소리를 켰어요');
  }

  /* ---------------- 이벤트 ---------------- */
  el.btnMuteHome.addEventListener('click', toggleMute);
  el.btnMutePlay.addEventListener('click', toggleMute);
  el.charimGrid.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-charim]'); if (b) setCharim(b.getAttribute('data-charim'));
  });
  el.optHangulHome.addEventListener('click', toggleHangul);
  el.btnHangul.addEventListener('click', toggleHangul);
  el.btnAiEasy.addEventListener('click', function () { startGame('ai', 'easy'); });
  el.btnAiNormal.addEventListener('click', function () { startGame('ai', 'normal'); });
  el.btnAiHard.addEventListener('click', function () { startGame('ai', 'hard'); });
  el.btnTwoPlayer.addEventListener('click', function () { startGame('2p'); });
  el.btnHome.addEventListener('click', backHome);
  el.btnHome2.addEventListener('click', backHome);
  el.btnUndo.addEventListener('click', undo);
  el.btnPass.addEventListener('click', function () { doPass(false); });
  el.btnNewGame.addEventListener('click', function () { startGame(game.mode, game.diff); });
  el.btnRematch.addEventListener('click', function () { startGame(game.mode, game.diff); });
  el.btnResultHome.addEventListener('click', backHome);

  window.addEventListener('resize', layoutBoard);
  window.addEventListener('orientationchange', function () { setTimeout(layoutBoard, 120); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) layoutBoard(); });
  if (window.ResizeObserver) {
    try { new ResizeObserver(function () { if (game.screen === 'play') layoutBoard(); }).observe(el.boardWrap); } catch (e) {}
  }
  window.addEventListener('keydown', function (ev) {
    if (game.screen !== 'play') return;
    if (ev.key === 'z' || ev.key === 'Z') undo();
    else if (ev.key === 'p' || ev.key === 'P') { if (canPassNow()) doPass(false); }
  });

  /* ---------------- QA 훅 ---------------- */
  window.__janggi = {
    info: function () {
      return {
        screen: game.screen, mode: game.mode, diff: game.diff, charim: game.charim, hangul: game.hangul,
        turn: game.state.turn, over: game.over, thinking: game.thinking, selected: game.selected,
        historyLen: game.history.length, ply: game.plyCount, check: !!(game.status && game.status.check),
        result: game.status ? game.status.result : null, reason: game.status ? game.status.reason : null,
        score: game.status ? game.status.score : null, passStreak: game.state.passStreak, muted: muted
      };
    },
    state: function () { return E.cloneState(game.state); },
    legal: function () {
      return E.legalMoves(game.state).map(function (m) {
        return { from: m.from, to: m.to, fr: E.rowOf(m.from), fc: E.colOf(m.from), tr: E.rowOf(m.to), tc: E.colOf(m.to), piece: m.piece, captured: m.captured || 0 };
      });
    },
    center: function (r, c) { return { x: px(c), y: py(r), W: view.W, H: view.H, cell: view.cell }; },
    startGame: startGame, setCharim: setCharim, toggleHangul: toggleHangul, doPass: function () { doPass(false); },
    canPassNow: canPassNow, undo: undo, backHome: backHome, handleCell: handleCell
  };

  /* ---------------- 초기화 ---------------- */
  renderMute();
  syncHomeUI();
  game.status = E.getGameStatus(game.state);
  showScreen('home');

})();

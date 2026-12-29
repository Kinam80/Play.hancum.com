/* =====================================================================
   오목 (/games/omok/) — 화면 · 캔버스 15×15 원목판 · 입체 바둑돌 · 소리
   규칙은 js/engine.js (window.OmokEngine)
   ===================================================================== */
(function () {
  'use strict';

  var E = window.OmokEngine;
  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- localStorage ---------------- */
  var K_MUTE = 'cb.omok.mute.v1', K_DIFF = 'cb.omok.diff.v1', K_RULE = 'cb.omok.rule.v1', K_PLACE = 'cb.omok.place.v1';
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
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol || 0.1), t0 + Math.min(0.015, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(ac.destination);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) {}
  }
  function pebble(vol, cutoff, delay, q) {
    if (muted) return;
    try {
      var ac = getAC(); if (!ac) return;
      if (ac.state === 'suspended') ac.resume();
      var t0 = ac.currentTime + (delay || 0);
      var dur = 0.045;
      var buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2.4);
      var src = ac.createBufferSource(); src.buffer = buf;
      var flt = ac.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = cutoff || 2200; flt.Q.value = q || 2.2;
      var g = ac.createGain(); g.gain.setValueAtTime(vol || 0.2, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt); flt.connect(g); g.connect(ac.destination);
      src.start(t0);
    } catch (e) {}
  }
  var SFX = {
    preview: function () { tone(1080, 900, 0.03, 'triangle', 0.045, 0); },
    place: function () { pebble(0.3, 2400, 0, 2.6); tone(620, 380, 0.045, 'sine', 0.1, 0); },
    forbid: function () { tone(190, 120, 0.16, 'sawtooth', 0.07, 0); tone(160, 100, 0.16, 'sawtooth', 0.06, 0.09); },
    undo: function () { tone(500, 360, 0.08, 'sine', 0.07, 0); },
    win: function () { [523, 659, 784, 1046, 1318, 1568].forEach(function (f, i) { tone(f, f, 0.2, 'triangle', 0.1, i * 0.095); }); },
    lose: function () { [440, 370, 294, 220].forEach(function (f, i) { tone(f, f, 0.22, 'sine', 0.09, i * 0.14); }); },
    draw: function () { tone(440, 440, 0.16, 'sine', 0.08, 0); tone(440, 440, 0.22, 'sine', 0.08, 0.18); }
  };

  /* ---------------- 상태 ---------------- */
  var game = {
    screen: 'home',
    mode: 'ai',
    diff: lsGet(K_DIFF, 'normal'),
    rule: lsGet(K_RULE, 'free') === 'renju' ? 'renju' : 'free',
    place: lsGet(K_PLACE, 'tap') === 'confirm' ? 'confirm' : 'tap',
    state: E.initialState('free'),
    history: [],
    status: { over: false, winner: 0, winLine: null, draw: false },
    over: false,
    thinking: false,
    aiTimer: null,
    pending: null,     /* 두 번 탭 미리보기 {r,c} */
    warnUntil: 0, warnText: '',
    forbidden: [],     /* 현재 금수 목록 */
    plyCount: 0,
    winAt: 0
  };
  if (['easy', 'normal', 'hard'].indexOf(game.diff) < 0) game.diff = 'normal';

  var view = { S: 0, dpr: 1, pad: 0, cell: 0 };

  var el = {};
  ['app', 'screenHome', 'screenPlay', 'btnMuteHome', 'btnMutePlay', 'segRule', 'segPlace', 'btnAiEasy', 'btnAiNormal', 'btnAiHard',
   'btnTwoPlayer', 'btnHome', 'btnHome2', 'modePill', 'diffPill', 'nameTop', 'nameBottom', 'countTop', 'countBottom',
   'panelTop', 'panelBottom', 'boardWrap', 'board', 'statusBar', 'statusText', 'btnUndo', 'btnNewGame',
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
    clearTimeout(toast._t); toast._t = setTimeout(function () { el.toast.hidden = true; }, 1800);
  }
  function diffLabel(d) { return d === 'easy' ? '쉬움' : (d === 'hard' ? '어려움' : '보통'); }
  function ruleLabel(r) { return r === 'renju' ? '렌주룰' : '자유룰'; }

  /* ---------------- 홈 설정 ---------------- */
  function syncHomeUI() {
    Array.prototype.forEach.call(el.segRule.querySelectorAll('[data-rule]'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-rule') === game.rule);
    });
    Array.prototype.forEach.call(el.segPlace.querySelectorAll('[data-place]'), function (b) {
      b.classList.toggle('is-on', b.getAttribute('data-place') === game.place);
    });
  }
  function setRule(r) { game.rule = r === 'renju' ? 'renju' : 'free'; lsSet(K_RULE, game.rule); syncHomeUI(); if (!muted) SFX.preview(); }
  function setPlace(p) { game.place = p === 'tap' ? 'tap' : 'confirm'; lsSet(K_PLACE, game.place); syncHomeUI(); if (!muted) SFX.preview(); }

  /* ---------------- 시작 / 홈 ---------------- */
  function refreshDerived() {
    game.status = E.getStatus(game.state);
    game.forbidden = E.listForbidden(game.state);
  }
  function startGame(mode, diff) {
    clearTimeout(game.aiTimer); game.aiTimer = null;
    game.mode = mode;
    if (diff) game.diff = diff;
    lsSet(K_DIFF, game.diff);
    game.state = E.initialState(game.rule);
    game.history = [];
    game.over = false; game.thinking = false;
    game.pending = null; game.plyCount = 0; game.warnUntil = 0; game.winAt = 0;
    el.resultOverlay.hidden = true;
    refreshDerived();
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

  /* ---------------- 착수 ---------------- */
  function snapshot() {
    return { state: E.cloneState(game.state), plyCount: game.plyCount };
  }
  function doPlace(r, c) {
    game.history.push(snapshot());
    game.state = E.applyMove(game.state, r, c);
    game.plyCount++;
    game.pending = null;
    refreshDerived();
    SFX.place();
    afterMove();
  }
  function tryPlace(r, c) {
    var chk = E.checkMove(game.state, r, c);
    if (chk.ok) { doPlace(r, c); return; }
    if (chk.error === 'forbidden') {
      game.pending = null;
      game.warnUntil = Date.now() + 1600;
      game.warnText = '금수입니다 — ' + chk.label;
      SFX.forbid();
      toast('금수! ' + chk.label + ' 자리에는 흑을 놓을 수 없어요');
      renderAll();
    }
  }
  function handlePoint(r, c) {
    if (game.over || game.thinking) return;
    if (game.mode === 'ai' && game.state.turn !== E.BLACK) return;
    if (!E.inBoard(r, c) || game.state.board[E.idx(r, c)] !== 0) return;
    if (game.place === 'confirm') {
      if (game.pending && game.pending.r === r && game.pending.c === c) { tryPlace(r, c); return; }
      game.pending = { r: r, c: c };
      SFX.preview();
      renderAll();
      return;
    }
    tryPlace(r, c);
  }
  function afterMove() {
    renderAll();
    if (game.status.over) {
      game.over = true; clearTimeout(game.aiTimer); game.aiTimer = null; game.thinking = false;
      game.winAt = Date.now();
      renderAll();
      setTimeout(function () { if (game.over) { showResult(); playOutcomeSound(); } }, 520);
      return;
    }
    if (game.mode === 'ai' && game.state.turn === E.WHITE) {
      game.thinking = true; renderAll();
      game.aiTimer = setTimeout(aiTurn, 240);
    }
  }
  function aiTurn() {
    game.aiTimer = null;
    if (!game.thinking || game.over) return;
    var mv = E.chooseMove(game.state, game.diff);
    game.thinking = false;
    if (!mv) { game.over = true; renderAll(); return; }
    doPlace(mv.r, mv.c);
  }

  function undo() {
    if (game.over && !el.resultOverlay.hidden) return;
    if (!game.history.length) return;
    if (game.thinking || game.aiTimer) { clearTimeout(game.aiTimer); game.aiTimer = null; game.thinking = false; }
    var count = 1;
    if (game.mode === 'ai') count = (game.state.turn === E.BLACK) ? Math.min(2, game.history.length) : 1;
    for (var i = 0; i < count; i++) {
      var snap = game.history.pop(); if (!snap) break;
      game.state = snap.state; game.plyCount = snap.plyCount;
    }
    game.pending = null; game.over = false; game.thinking = false; game.warnUntil = 0;
    refreshDerived();
    el.resultOverlay.hidden = true;
    SFX.undo();
    renderAll();
  }

  /* ---------------- 결과 ---------------- */
  function resultInfo() {
    var w = game.status.winner, draw = game.status.draw;
    var title, emoji, sub;
    if (draw) { emoji = '🤝'; title = '무승부'; sub = '판이 가득 찼어요 — 정말 치열했네요!'; }
    else if (game.mode === 'ai') {
      var win = w === E.BLACK;
      emoji = win ? '🏆' : '🥲'; title = win ? '승리!' : '패배';
      sub = win ? '흑 5목 완성 — AI를 이겼어요!' : '백이 먼저 5목을 이었어요 — 다시 도전!';
    } else {
      emoji = '🏆'; title = (w === E.BLACK ? '흑' : '백') + ' 승리!'; sub = (w === E.BLACK ? '흑' : '백') + ' 5목 완성 — 멋진 한 판이었어요';
    }
    var modeTxt = game.mode === 'ai' ? ('AI 대전 · ' + diffLabel(game.diff)) : '둘이 하기';
    return { emoji: emoji, title: title, sub: sub, detail: modeTxt + ' · ' + ruleLabel(game.state.rule) + ' · 총 ' + game.plyCount + '수' };
  }
  function showResult() {
    var info = resultInfo();
    el.resEmoji.textContent = info.emoji; el.resTitle.textContent = info.title;
    el.resSub.textContent = info.sub; el.resDetail.textContent = info.detail;
    el.resultOverlay.hidden = false;

    // 🏆 랭킹 (ranking.js) — AI 대전 승리 수 (한 판에 한 번만 오른다)
    try {
      if (window.PlayRanking && game.mode === 'ai' && !game.status.draw && game.status.winner === E.BLACK) {
        var prWins = PlayRanking.bump('omok', game);
        PlayRanking.result('omok', prWins, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }
  function playOutcomeSound() {
    if (game.status.draw) { SFX.draw(); return; }
    if (game.mode === 'ai') { if (game.status.winner === E.BLACK) SFX.win(); else SFX.lose(); }
    else SFX.win();
  }

  /* ---------------- 패널 · 상태 ---------------- */
  function countStones(board, p) {
    var n = 0;
    for (var i = 0; i < E.N; i++) if (board[i] === p) n++;
    return n;
  }
  function renderPanels() {
    var b = game.state.board;
    if (game.mode === 'ai') {
      el.nameTop.textContent = 'AI · ' + diffLabel(game.diff) + ' · 백';
      el.nameBottom.textContent = '나 · 흑';
      el.diffPill.textContent = 'AI · ' + diffLabel(game.diff);
    } else {
      el.nameTop.textContent = '플레이어 2 · 백';
      el.nameBottom.textContent = '플레이어 1 · 흑';
      el.diffPill.textContent = '둘이 하기';
    }
    el.modePill.textContent = ruleLabel(game.state.rule);
    el.countTop.textContent = countStones(b, E.WHITE) + '알';
    el.countBottom.textContent = countStones(b, E.BLACK) + '알';
    el.panelTop.classList.toggle('is-turn', !game.over && game.state.turn === E.WHITE);
    el.panelBottom.classList.toggle('is-turn', !game.over && game.state.turn === E.BLACK);
  }
  function renderStatus() {
    var bar = el.statusBar, txt = el.statusText;
    if (game.over) {
      bar.setAttribute('data-tone', 'over');
      if (game.status.draw) txt.textContent = '무승부 — 판이 가득 찼어요';
      else txt.textContent = (game.status.winner === E.BLACK ? '흑' : '백') + ' 승리 — 5목 완성!';
      return;
    }
    if (Date.now() < game.warnUntil) { bar.setAttribute('data-tone', 'warn'); txt.textContent = game.warnText; return; }
    if (game.thinking) { bar.setAttribute('data-tone', 'ai'); txt.textContent = 'AI가 다음 수를 고민하고 있어요…'; return; }
    bar.setAttribute('data-tone', 'turn');
    if (game.pending) { txt.textContent = '한 번 더 누르면 여기에 놓아요 (다른 곳을 누르면 옮겨요)'; return; }
    var who = game.state.turn === E.BLACK ? '흑' : '백';
    var renjuNote = (game.state.rule === 'renju' && game.state.turn === E.BLACK) ? ' · ⊘는 금수' : '';
    if (game.mode === 'ai') txt.textContent = game.state.turn === E.BLACK ? ('내 차례 — 흑을 놓으세요' + renjuNote) : '백 차례';
    else txt.textContent = who + ' 차례 — 교차점을 누르세요' + renjuNote;
  }
  function renderAll() {
    renderPanels(); renderStatus();
    el.btnUndo.disabled = game.history.length === 0;
    draw();
  }

  /* ---------------- 캔버스 ---------------- */
  function layoutBoard() {
    if (game.screen !== 'play') return;
    var wrap = el.boardWrap;
    var bw = wrap.clientWidth - 4, bh = wrap.clientHeight - 4;
    if (bw <= 0 || bh <= 0) return;
    var S = Math.max(200, Math.floor(Math.min(bw, bh, 560)));
    var dpr = Math.min(window.devicePixelRatio || 1, 3);
    view.S = S; view.dpr = dpr;
    view.pad = Math.round(S * 0.064);
    view.cell = (S - view.pad * 2) / 14;
    canvas.style.width = S + 'px'; canvas.style.height = S + 'px';
    canvas.width = Math.round(S * dpr); canvas.height = Math.round(S * dpr);
    draw();
  }
  function px(c) { return view.pad + c * view.cell; }
  function py(r) { return view.pad + r * view.cell; }
  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function drawStone(cx, cy, r, player, alpha) {
    ctx.save();
    if (alpha !== undefined) ctx.globalAlpha = alpha;
    /* 그림자 */
    ctx.beginPath(); ctx.ellipse(cx + r * 0.14, cy + r * 0.2, r * 0.95, r * 0.86, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(36,20,4,.36)';
    ctx.filter = 'blur(1.6px)'; ctx.fill(); ctx.filter = 'none';
    /* 돌 */
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
    var g;
    if (player === E.BLACK) {
      g = ctx.createRadialGradient(cx - r * 0.36, cy - r * 0.4, r * 0.08, cx, cy, r * 1.1);
      g.addColorStop(0, '#8e8e8e'); g.addColorStop(0.3, '#3c3c3c'); g.addColorStop(0.74, '#151515'); g.addColorStop(1, '#040404');
    } else {
      g = ctx.createRadialGradient(cx - r * 0.36, cy - r * 0.4, r * 0.08, cx, cy, r * 1.12);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#f5f0e5'); g.addColorStop(0.86, '#ded6c5'); g.addColorStop(1, '#b6ab95');
    }
    ctx.fillStyle = g; ctx.fill();
    if (player === E.WHITE) { ctx.strokeStyle = 'rgba(110,94,68,.6)'; ctx.lineWidth = Math.max(1, r * 0.07); ctx.stroke(); }
    /* 광택 */
    ctx.beginPath(); ctx.ellipse(cx - r * 0.36, cy - r * 0.4, r * 0.27, r * 0.15, -0.7, 0, Math.PI * 2);
    ctx.fillStyle = player === E.BLACK ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.85)'; ctx.fill();
    ctx.restore();
  }

  var STAR = [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]];

  function draw() {
    if (!view.S) return;
    var S = view.S, cell = view.cell;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.clearRect(0, 0, S, S);

    /* 나무 판 */
    var bg = ctx.createLinearGradient(0, 0, S, S);
    bg.addColorStop(0, '#f0cf96'); bg.addColorStop(0.5, '#e4bd80'); bg.addColorStop(1, '#cfa161');
    ctx.fillStyle = bg;
    roundRect(ctx, 0, 0, S, S, S * 0.032); ctx.fill();
    ctx.save(); roundRect(ctx, 0, 0, S, S, S * 0.032); ctx.clip();
    /* 세로 결 */
    ctx.strokeStyle = 'rgba(120,76,28,.1)';
    for (var k = 0; k < 30; k++) {
      ctx.lineWidth = 1 + (k % 3) * 0.35;
      var gx = (k + 0.5) * S / 30;
      ctx.beginPath(); ctx.moveTo(gx, 0);
      ctx.bezierCurveTo(gx + S * 0.012, S * 0.3, gx - S * 0.012, S * 0.68, gx + S * 0.006, S);
      ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(90,52,18,.35)'; ctx.lineWidth = Math.max(1.5, S * 0.006);
    roundRect(ctx, 1.5, 1.5, S - 3, S - 3, S * 0.03); ctx.stroke();

    /* 격자선 */
    var x0 = px(0), x14 = px(14), y0 = py(0), y14 = py(14);
    ctx.strokeStyle = 'rgba(52,32,12,.86)';
    ctx.lineWidth = Math.max(1, S * 0.0032);
    for (var i = 0; i <= 14; i++) {
      ctx.beginPath(); ctx.moveTo(x0, py(i)); ctx.lineTo(x14, py(i)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px(i), y0); ctx.lineTo(px(i), y14); ctx.stroke();
    }
    /* 바깥 테 */
    ctx.lineWidth = Math.max(1.8, S * 0.0055);
    ctx.strokeRect(x0, y0, x14 - x0, y14 - y0);
    /* 화점 5개 */
    ctx.fillStyle = 'rgba(52,32,12,.92)';
    for (var s = 0; s < STAR.length; s++) {
      ctx.beginPath(); ctx.arc(px(STAR[s][1]), py(STAR[s][0]), cell * 0.125, 0, Math.PI * 2); ctx.fill();
    }
    /* 좌표 */
    ctx.fillStyle = 'rgba(70,42,14,.72)';
    ctx.font = '800 ' + (cell * 0.4).toFixed(1) + 'px Georgia, "Noto Serif KR", serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var c = 0; c < 15; c++) ctx.fillText('ABCDEFGHIJKLMNO'[c], px(c), S - view.pad * 0.42);
    for (var r = 0; r < 15; r++) ctx.fillText(String(r + 1), view.pad * 0.42, py(r) + 0.5);

    var st = game.state;
    /* 금수 표시 (렌주 흑 차례) */
    if (!game.over && st.rule === 'renju' && st.turn === E.BLACK && game.forbidden.length) {
      for (var f = 0; f < game.forbidden.length; f++) {
        var fp = game.forbidden[f];
        var fx = px(fp.c), fy = py(fp.r), fr = cell * 0.3;
        ctx.save();
        ctx.strokeStyle = 'rgba(205,44,30,.9)'; ctx.lineWidth = Math.max(1.6, cell * 0.075); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.arc(fx, fy, fr, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(fx - fr * 0.62, fy + fr * 0.62); ctx.lineTo(fx + fr * 0.62, fy - fr * 0.62); ctx.stroke();
        ctx.restore();
      }
    }
    /* 돌 */
    var sr = cell * 0.445;
    for (var idx = 0; idx < E.N; idx++) {
      var p = st.board[idx]; if (!p) continue;
      drawStone(px(E.colOf(idx)), py(E.rowOf(idx)), sr, p);
    }
    /* 직전 수 빨간 점 */
    if (st.lastMove >= 0) {
      var lr = E.rowOf(st.lastMove), lc = E.colOf(st.lastMove);
      var lx = px(lc), ly = py(lr);
      ctx.beginPath(); ctx.arc(lx, ly, sr * 0.3, 0, Math.PI * 2);
      ctx.fillStyle = '#e53424'; ctx.fill();
      ctx.strokeStyle = 'rgba(255,245,230,.92)'; ctx.lineWidth = Math.max(1.2, sr * 0.08); ctx.stroke();
    }
    /* 두 번 탭 미리보기 (반투명 커서) */
    if (game.pending && !game.over) {
      var qx = px(game.pending.c), qy = py(game.pending.r);
      drawStone(qx, qy, sr, st.turn, 0.55);
      ctx.beginPath(); ctx.arc(qx, qy, sr * 1.18, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd257'; ctx.lineWidth = Math.max(2, cell * 0.07); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,230,.9)'; ctx.lineWidth = Math.max(1, cell * 0.025);
      ctx.beginPath(); ctx.moveTo(qx - sr * 1.45, qy); ctx.lineTo(qx + sr * 1.45, qy); ctx.moveTo(qx, qy - sr * 1.45); ctx.lineTo(qx, qy + sr * 1.45); ctx.stroke();
    }
    /* 5목 금빛 라인 */
    if (game.status.over && game.status.winLine && game.status.winLine.length) {
      var wl = game.status.winLine;
      var a = wl[0], b = wl[wl.length - 1];
      var ax = px(E.colOf(a)), ay = py(E.rowOf(a)), bx = px(E.colOf(b)), by = py(E.rowOf(b));
      var dx = bx - ax, dy = by - ay, len = Math.sqrt(dx * dx + dy * dy) || 1;
      var ux = dx / len, uy = dy / len;
      var ex = cell * 0.5;
      var pulse = 0.78 + 0.22 * Math.sin((Date.now() - game.winAt) / 170);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = 'rgba(255,190,30,.95)'; ctx.shadowBlur = cell * 0.9;
      ctx.strokeStyle = 'rgba(255,198,42,' + (0.9 * pulse).toFixed(3) + ')';
      ctx.lineWidth = cell * 0.34;
      ctx.beginPath(); ctx.moveTo(ax - ux * ex, ay - uy * ex); ctx.lineTo(bx + ux * ex, by + uy * ex); ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(255,252,226,.95)'; ctx.lineWidth = cell * 0.075;
      ctx.beginPath(); ctx.moveTo(ax - ux * ex, ay - uy * ex); ctx.lineTo(bx + ux * ex, by + uy * ex); ctx.stroke();
      for (var w = 0; w < wl.length; w++) {
        var wx = px(E.colOf(wl[w])), wy = py(E.rowOf(wl[w]));
        ctx.beginPath(); ctx.arc(wx, wy, sr * 1.1, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(255,214,70,' + pulse.toFixed(3) + ')'; ctx.lineWidth = Math.max(2, cell * 0.085); ctx.stroke();
      }
      ctx.restore();
    }
  }

  /* 5목 금빛 라인 반짝임 · 금수 경고 만료 갱신 */
  setInterval(function () {
    if (game.screen !== 'play') return;
    if (game.over && game.status.winLine) draw();
    else if (game.warnUntil && Date.now() > game.warnUntil) { game.warnUntil = 0; renderStatus(); }
  }, 90);

  function pointFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var x = (ev.clientX - rect.left) * (view.S / rect.width);
    var y = (ev.clientY - rect.top) * (view.S / rect.height);
    var c = Math.round((x - view.pad) / view.cell);
    var r = Math.round((y - view.pad) / view.cell);
    if (r < 0 || r > 14 || c < 0 || c > 14) return null;
    var dx = x - px(c), dy = y - py(r);
    if (dx * dx + dy * dy > (view.cell * 0.64) * (view.cell * 0.64)) return null;
    return { r: r, c: c };
  }
  canvas.addEventListener('pointerdown', function (ev) {
    ev.preventDefault();
    if (game.screen !== 'play') return;
    var pt = pointFromEvent(ev);
    if (!pt) { if (game.pending) { game.pending = null; renderAll(); } return; }
    handlePoint(pt.r, pt.c);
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
    renderMute(); if (!muted) SFX.preview();
    toast(muted ? '소리를 껐어요' : '소리를 켰어요');
  }

  /* ---------------- 이벤트 ---------------- */
  el.btnMuteHome.addEventListener('click', toggleMute);
  el.btnMutePlay.addEventListener('click', toggleMute);
  el.segRule.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-rule]'); if (b) setRule(b.getAttribute('data-rule'));
  });
  el.segPlace.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-place]'); if (b) setPlace(b.getAttribute('data-place'));
  });
  el.btnAiEasy.addEventListener('click', function () { startGame('ai', 'easy'); });
  el.btnAiNormal.addEventListener('click', function () { startGame('ai', 'normal'); });
  el.btnAiHard.addEventListener('click', function () { startGame('ai', 'hard'); });
  el.btnTwoPlayer.addEventListener('click', function () { startGame('2p'); });
  el.btnHome.addEventListener('click', backHome);
  el.btnHome2.addEventListener('click', backHome);
  el.btnUndo.addEventListener('click', undo);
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
  });

  /* ---------------- QA 훅 ---------------- */
  window.__omok = {
    info: function () {
      return {
        screen: game.screen, mode: game.mode, diff: game.diff, rule: game.rule, place: game.place,
        turn: game.state.turn, over: game.over, thinking: game.thinking, pending: game.pending,
        historyLen: game.history.length, ply: game.plyCount, winner: game.status.winner,
        draw: game.status.draw, winLine: game.status.winLine, forbiddenCount: game.forbidden.length, muted: muted
      };
    },
    state: function () { return E.cloneState(game.state); },
    forbidden: function () { return game.forbidden.map(function (f) { return { r: f.r, c: f.c, type: f.type, label: f.label }; }); },
    center: function (r, c) { return { x: px(c), y: py(r), S: view.S, cell: view.cell }; },
    startGame: startGame, setRule: setRule, setPlace: setPlace, handlePoint: handlePoint, undo: undo, backHome: backHome
  };

  /* ---------------- 초기화 ---------------- */
  renderMute();
  syncHomeUI();
  /* 홈 장식 돌 */
  (function () {
    var deco = $('homeDeco');
    if (!deco) return;
    var html = '';
    for (var i = 0; i < 9; i++) html += '<span class="deco-stone ' + (i % 2 ? 'ds-w' : 'ds-b') + '"></span>';
    deco.innerHTML = html;
  })();
  refreshDerived();
  showScreen('home');

})();

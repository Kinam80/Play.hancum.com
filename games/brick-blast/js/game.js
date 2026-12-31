/* =====================================================================
   벽돌깨기 도파민형 (/games/brick-blast/) — 캔버스 렌더 · 입력 · 사운드 · 결과
   ---------------------------------------------------------------------
   · 논리 무대 360×600(엔진) → 캔버스 720×1200 (2× DPR) 위에 그린다
   · 입력: 캔버스 아무 곳이나 드래그 → 패들 좌우 이동 / 탭 → 공 발사
     패들은 바닥에서 58px 위(PADDLE_Y=542)라 손가락에 가리지 않는다
   · 사운드: Web Audio 합성음 (콤보가 오를수록 타격음 피치 상승 · 펜타토닉)
   ===================================================================== */
(function () {
  'use strict';

  var BB = window.BBEngine;
  var STORE_KEY = 'ph.brickblast.v1';
  var SHARE_URL = 'https://play.hancum.com/games/brick-blast/';

  function $(id) { return document.getElementById(id); }

  var app = $('app');
  var screenHome = $('screenHome'), screenPlay = $('screenPlay');
  var resultOverlay = $('resultOverlay');
  var modePill = $('modePill');
  var hudScore = $('hudScore'), hudStage = $('hudStage'), hudCombo = $('hudCombo'), hudComboBox = $('hudComboBox');
  var hudLives = $('hudLives'), hudLivesBox = $('hudLivesBox');
  var btnQuit = $('btnQuit');
  var canvas = $('game'), ctx = canvas.getContext('2d');
  var chipRow = $('chipRow');
  var toastEl = $('toast');
  var resEmoji = $('resEmoji'), resTitle = $('resTitle'), resSub = $('resSub'), resScore = $('resScore'), resStars = $('resStars');
  var resStat1 = $('resStat1'), resStat2 = $('resStat2'), resStat3 = $('resStat3'), resStat4 = $('resStat4'), resNote = $('resNote');
  var btnShare = $('btnShare'), btnRetry = $('btnRetry'), btnHome = $('btnHome');
  var bestEasy = $('bestEasy'), bestNormal = $('bestNormal'), bestHard = $('bestHard'), bestEndless = $('bestEndless');
  var chips = chipRow ? Array.prototype.slice.call(chipRow.querySelectorAll('.chip')) : [];

  ctx.setTransform(2, 0, 0, 2, 0, 0);   // 720×1200 캔버스 → 논리 360×600

  /* ------------------------------------------------------------ 저장 */
  function defaultStore() { return { best: { easy: 0, normal: 0, hard: 0, endless: 0 }, muted: false, plays: 0 }; }
  function loadStore() {
    var d = defaultStore();
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && typeof s === 'object') {
        if (s.best) for (var k in d.best) if (typeof s.best[k] === 'number') d.best[k] = s.best[k];
        d.muted = !!s.muted;
        d.plays = s.plays || 0;
      }
    } catch (e) {}
    return d;
  }
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(G.store)); } catch (e) {} }

  var G = {
    screen: 'home', mode: null, st: null,
    last: 0, dragging: false, pointerId: null,
    keys: { left: false, right: false },
    auto: false, timeScale: 1,
    clearHandled: false, finished: false, overlay: false, endTimer: 0,
    banner: null, lastPop: 0,
    store: loadStore(), lastResult: null
  };

  /* ------------------------------------------------------------ 사운드 (Web Audio 합성) */
  var AudioFX = (function () {
    var ctxA = null;
    function ac() {
      if (!ctxA) {
        var C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        try { ctxA = new C(); } catch (e) { return null; }
      }
      if (ctxA.state === 'suspended') { try { ctxA.resume(); } catch (e) {} }
      return ctxA;
    }
    function tone(freq, at, dur, type, vol, slideTo) {
      if (G.store.muted) return;
      var c = ac(); if (!c) return;
      var t0 = c.currentTime + (at || 0);
      var o = c.createOscillator(), g = c.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.1, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    function noise(dur, vol) {
      if (G.store.muted) return;
      var c = ac(); if (!c) return;
      var n = Math.floor(c.sampleRate * dur);
      var buf = c.createBuffer(1, n, c.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
      var src = c.createBufferSource(); src.buffer = buf;
      var f = c.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(1200, c.currentTime);
      f.frequency.exponentialRampToValueAtTime(90, c.currentTime + dur);
      var g = c.createGain();
      g.gain.setValueAtTime(vol, c.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
      src.connect(f); f.connect(g); g.connect(c.destination);
      src.start();
    }
    var PENTA = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26];
    function pitch(combo) {
      var c = Math.max(1, Math.min(BB.MAX_COMBO, combo || 1));
      return 330 * Math.pow(2, PENTA[c - 1] / 12);
    }
    function seq(notes, step, dur, type, vol) {
      for (var i = 0; i < notes.length; i++) tone(notes[i], i * step, dur, type || 'triangle', vol || 0.12);
    }
    return {
      paddle: function (combo) { tone(150 + Math.min(60, (combo || 0) * 4), 0, 0.06, 'square', 0.06, 100); },
      wall: function () { tone(240, 0, 0.03, 'triangle', 0.035); },
      hit: function (combo) { tone(pitch(combo) * 0.75, 0, 0.045, 'triangle', 0.08); },
      brick: function (combo) { var f = pitch(combo); tone(f, 0, 0.07, 'triangle', 0.12); tone(f * 2, 0, 0.035, 'square', 0.035); },
      capsule: function () { seq([523, 659, 784, 1047], 0.055, 0.1, 'triangle', 0.11); },
      bomb: function () { noise(0.35, 0.32); tone(120, 0, 0.34, 'sine', 0.16, 38); },
      shield: function () { tone(440, 0, 0.1, 'sine', 0.1, 880); },
      lifeLost: function () { tone(320, 0, 0.22, 'sawtooth', 0.07, 90); tone(150, 0.16, 0.24, 'square', 0.05); },
      launch: function () { tone(300, 0, 0.1, 'triangle', 0.08, 720); },
      clear: function () { seq([523, 659, 784, 1047], 0.08, 0.16, 'triangle', 0.12); },
      win: function () { seq([523, 659, 784, 1047, 1319, 1568, 2093], 0.085, 0.2, 'triangle', 0.13); },
      gameover: function () { seq([392, 330, 262, 196], 0.13, 0.26, 'triangle', 0.11); }
    };
  })();

  /* ------------------------------------------------------------ 공통 UI */
  var toastTimer = null;
  function toast(msg, ms) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 1600);
  }
  function showScreen(name) {
    G.screen = name;
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    if (name === 'home') refreshHome();
  }
  function updateMuteButtons() {
    var m = !!G.store.muted;
    ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
      var b = $(id); if (!b) return;
      b.textContent = m ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', m ? 'false' : 'true');
    });
  }
  function fmtScore(n) { return Number(n || 0).toLocaleString('ko-KR'); }
  function refreshHome() {
    var names = { easy: bestEasy, normal: bestNormal, hard: bestHard, endless: bestEndless };
    for (var k in names) {
      var v = G.store.best[k] || 0;
      names[k].textContent = v > 0 ? '최고 ' + fmtScore(v) + '점' : '아직 기록 없음';
    }
  }

  /* ------------------------------------------------------------ 게임 시작 / 종료 */
  function startMode(key) {
    var def = BB.MODES[key]; if (!def) return;
    if (G.endTimer) { clearTimeout(G.endTimer); G.endTimer = 0; }
    G.mode = key;
    G.st = BB.createGame(key);
    G.finished = false; G.clearHandled = false; G.overlay = false;
    G.auto = false; G.timeScale = 1; G.banner = null;
    G.dragging = false; G.pointerId = null; G.keys.left = false; G.keys.right = false;
    G.lastResult = null;
    G.last = performance.now();
    resultOverlay.hidden = true;
    modePill.textContent = def.name;
    showScreen('play');
    fitStage();
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    updateHud();
    render();
  }

  function quitToHome() {
    if (G.endTimer) { clearTimeout(G.endTimer); G.endTimer = 0; }
    G.overlay = false; resultOverlay.hidden = true;
    G.st = null; G.banner = null; G.dragging = false;
    showScreen('home');
  }

  function handleStatus() {
    var st = G.st; if (!st) return;
    if (st.status === 'clear' || st.status === 'win') {
      if (!G.clearHandled) {
        G.clearHandled = true;
        if (st.status === 'win') {
          G.banner = { text: 'ALL CLEAR!', sub: st.def.stages + '스테이지 완주!', t: 2.6, big: true };
          AudioFX.win();
          G.endTimer = setTimeout(function () {
            if (G.st === st && st.status === 'win' && !G.overlay) finishRun();
          }, 1250);
        } else {
          G.banner = { text: 'STAGE ' + st.stage + ' CLEAR!', sub: '다음 스테이지…', t: 1.35 };
          AudioFX.clear();
          G.endTimer = setTimeout(function () {
            if (G.st === st && st.status === 'clear') {
              BB.advanceStage(st);
              G.clearHandled = false; G.banner = null;
              updateHud();
            }
          }, 1300);
        }
      }
    } else if (st.status === 'over') {
      if (!G.clearHandled) {
        G.clearHandled = true;
        AudioFX.gameover();
        G.endTimer = setTimeout(function () {
          if (G.st === st && st.status === 'over' && !G.overlay) finishRun();
        }, 520);
      }
    }
  }

  function titleFor(mode, st, stars) {
    if (st.status === 'win') return { emoji: '🏆', title: 'ALL CLEAR!' };
    if (stars >= 2) return { emoji: '🔥', title: '아깝다 한 판 더!' };
    if (stars === 1) return { emoji: '💥', title: '좋은 감각이야!' };
    return { emoji: '💫', title: '다음엔 더 멀리!' };
  }

  function finishRun() {
    var st = G.st; if (!st || G.overlay) return;
    G.overlay = true; G.finished = true;
    var stars = BB.starsFor(G.mode, st);
    var t = titleFor(G.mode, st, stars);
    var res = {
      mode: G.mode, modeName: st.def.name, status: st.status, stage: st.stage,
      stagesCleared: st.stagesCleared, score: st.score, maxCombo: st.maxCombo,
      broken: st.broken, maxBalls: st.maxBalls, stars: stars
    };
    G.lastResult = res;
    var newBest = false;
    if (st.score > (G.store.best[G.mode] || 0)) { G.store.best[G.mode] = st.score; newBest = true; }
    G.store.plays = (G.store.plays || 0) + 1;
    saveStore();

    resEmoji.textContent = t.emoji;
    resTitle.textContent = t.title;
    if (G.mode === 'endless') resSub.textContent = st.def.name + ' · ' + st.stage + '스테이지까지!';
    else if (st.status === 'win') resSub.textContent = st.def.name + ' · ' + st.def.stages + '스테이지 완주';
    else resSub.textContent = st.def.name + ' · ' + st.stage + '스테이지에서 멈춤';
    resScore.textContent = fmtScore(st.score);
    var starTxt = stars >= 3 ? '★★★' : (stars === 2 ? '★★☆' : (stars === 1 ? '★☆☆' : '☆☆☆'));
    resStars.textContent = starTxt;
    resStat1.textContent = st.def.stages > 0 ? (st.stagesCleared + '/' + st.def.stages) : (st.stagesCleared + '스테이지');
    resStat2.textContent = st.broken + '개';
    resStat3.textContent = '×' + st.maxCombo;
    resStat4.textContent = st.maxBalls + '개';
    resNote.textContent = newBest ? '🎉 최고 점수 경신!' : ('최고 점수 ' + fmtScore(G.store.best[G.mode]) + '점');
    resultOverlay.hidden = false;
    updateHud();

    // 🏆 랭킹 (ranking.js) — brick-blast · 한 판 점수
    try {
      if (window.PlayRanking && st.score > 0) {
        PlayRanking.result('brick-blast', st.score, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function fallbackCopy(txt) {
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }
  function copyShare() {
    if (!G.lastResult) return;
    var txt = BB.buildShareText(G.lastResult);
    function done() { toast('공유 문구를 복사했어요!'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { fallbackCopy(txt); done(); });
    } else { fallbackCopy(txt); done(); }
  }

  /* ------------------------------------------------------------ HUD */
  function setTxt(el, v) { if (el && el.textContent !== v) el.textContent = v; }
  function updateHud() {
    var st = G.st; if (!st) return;
    var def = st.def;
    setTxt(hudScore, fmtScore(st.score));
    setTxt(hudStage, def.stages > 0 ? (st.stage + '/' + def.stages) : String(st.stage));
    setTxt(hudCombo, '×' + Math.max(1, st.combo));
    hudComboBox.classList.toggle('hot', st.combo >= 5);
    var hearts = '';
    for (var i = 0; i < def.lives; i++) hearts += i < st.lives ? '❤' : '♡';
    setTxt(hudLives, hearts);
    hudLivesBox.classList.toggle('danger', st.lives === 1);
    if (chips.length >= 6) {
      chips[2].classList.toggle('on', st.fireTimer > 0);
      chips[3].classList.toggle('on', st.wideTimer > 0);
      chips[4].classList.toggle('on', st.shieldTimer > 0);
    }
  }
  function comboPop() {
    var now = performance.now();
    if (now - G.lastPop < 90) return;
    G.lastPop = now;
    hudComboBox.classList.remove('pop');
    void hudComboBox.offsetWidth;
    hudComboBox.classList.add('pop');
  }

  /* 캔버스를 3:5 비율로 남은 공간에 맞춘다 (390×844 → 370×616 · 데스크톱 1280×800 → 397×661) */
  function fitStage() {
    if (G.screen !== 'play') return;
    var bar = screenPlay.querySelector('.portal-bar');
    var hud = screenPlay.querySelector('.hud');
    var row = document.getElementById('chipRow');
    var other = (bar ? bar.offsetHeight : 0) + (hud ? hud.offsetHeight : 0) + (row ? row.offsetHeight : 0) + 24;
    var maxW = screenPlay.clientWidth - 20;
    var maxH = screenPlay.clientHeight - other;
    if (maxW <= 0 || maxH <= 0) return;
    var w = Math.max(180, Math.min(maxW, maxH * 360 / 600));
    var h = w * 600 / 360;
    stageWrap.style.width = Math.floor(w) + 'px';
    stageWrap.style.height = Math.floor(h) + 'px';
  }

  /* ------------------------------------------------------------ 이벤트 → 사운드·토스트 */
  function capsuleMsg(kind) {
    switch (kind) {
      case 'plus3': return '🟢 공 +3! 공이 셋 늘었어요';
      case 'times3': return '🟣 공 ×3! 세 배로 불었어요';
      case 'fire': return '🔥 파이어볼! 9초 동안 벽돌을 뚫고 지나가요';
      case 'wide': return '↔ 넓은 패들! 12초 동안 커져요';
      case 'shield': return '🛡 하단 방패! 12초 동안 바닥을 막아 줘요';
      case 'bomb': return '💣 폭탄! 주변을 싹 쓸어 버렸어요';
    }
    return '';
  }
  function handleEvents(evs) {
    for (var i = 0; i < evs.length; i++) {
      var e = evs[i];
      if (e.type === 'paddle') AudioFX.paddle(e.combo);
      else if (e.type === 'wall') AudioFX.wall();
      else if (e.type === 'hit') AudioFX.hit(e.combo);
      else if (e.type === 'brick') { AudioFX.brick(e.combo); if (e.combo >= 3) comboPop(); }
      else if (e.type === 'capsule') { AudioFX.capsule(e.kind); toast(capsuleMsg(e.kind), 1500); }
      else if (e.type === 'bomb') AudioFX.bomb();
      else if (e.type === 'shield') AudioFX.shield();
      else if (e.type === 'lifeLost') AudioFX.lifeLost();
      else if (e.type === 'launch') AudioFX.launch();
      else if (e.type === 'clear') AudioFX.clear();
    }
  }

  /* ------------------------------------------------------------ 오토파일럿 (QA 전용 훅) */
  function predictX(b) {
    if (b.vy <= 0) return b.x;
    var t = (BB.PADDLE_Y - b.y) / b.vy;
    var x = b.x + b.vx * t;
    var lo = BB.WALL + b.r, hi = BB.W - BB.WALL - b.r, span = hi - lo;
    var m = (x - lo) % (2 * span);
    if (m < 0) m += 2 * span;
    if (m > span) m = 2 * span - m;
    return lo + m;
  }
  function autoPilot() {
    var st = G.st; if (!st) return;
    if (st.status === 'aim') { if (BB.launch(st)) AudioFX.launch(); return; }
    var target = null, bestY = -1, i, b;
    for (i = 0; i < st.balls.length; i++) {
      b = st.balls[i];
      if (b.attached || b.vy <= 0) continue;
      if (b.y > bestY) { bestY = b.y; target = b; }
    }
    if (!target) {
      for (i = 0; i < st.balls.length; i++) { b = st.balls[i]; if (!b.attached && b.y > bestY) { bestY = b.y; target = b; } }
    }
    if (target) {
      var tx = predictX(target);
      BB.movePaddle(st, st.paddle.x + (tx - st.paddle.x) * 0.4);
    }
  }

  /* ------------------------------------------------------------ 입력 */
  function canvasX(clientX) {
    var r = canvas.getBoundingClientRect();
    return (clientX - r.left) / r.width * BB.W;
  }
  function onDown(e) {
    if (!G.st || G.overlay || G.screen !== 'play') return;
    if (e.preventDefault) e.preventDefault();
    G.dragging = true;
    G.pointerId = (e.pointerId != null ? e.pointerId : null);
    try { if (canvas.setPointerCapture && e.pointerId != null) canvas.setPointerCapture(e.pointerId); } catch (err) {}
    BB.movePaddle(G.st, canvasX(e.clientX));
    if (G.st.status === 'aim') { if (BB.launch(G.st)) AudioFX.launch(); }
  }
  function onMove(e) {
    if (!G.st || G.overlay || G.screen !== 'play') return;
    if (G.dragging && (G.pointerId == null || e.pointerId === G.pointerId)) {
      BB.movePaddle(G.st, canvasX(e.clientX));
    } else if (e.pointerType === 'mouse' && !G.dragging) {
      BB.movePaddle(G.st, canvasX(e.clientX));
    }
  }
  function onUp() { G.dragging = false; G.pointerId = null; }
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);
  canvas.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { G.dragging = false; G.pointerId = null; } });
  canvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  document.addEventListener('keydown', function (e) {
    if (G.screen !== 'play' || G.overlay) return;
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') { G.keys.left = true; e.preventDefault(); }
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') { G.keys.right = true; e.preventDefault(); }
    else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (G.st && G.st.status === 'aim') { if (BB.launch(G.st)) AudioFX.launch(); }
    }
  });
  document.addEventListener('keyup', function (e) {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') G.keys.left = false;
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') G.keys.right = false;
  });

  /* ============================================================ 렌더 */
  function roundRectPath(x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function brickColors(br) {
    if (br.boss) return { light: '#ff9ab4', base: '#ff3b6b', dark: '#a30f3a', edge: '#ffd0dc' };
    if (br.mult) return { light: '#fff3a8', base: '#ffd23f', dark: '#b8860b', edge: '#fff7cc' };
    if (br.maxHp >= 3) return { light: '#cfc4ff', base: '#7c5cff', dark: '#4326b8', edge: '#e6dfff' };
    if (br.maxHp === 2) return { light: '#ffb3b3', base: '#ff5b5b', dark: '#a21c1c', edge: '#ffd6d6' };
    var pal = [
      ['#ffb3c9', '#ff5d8f', '#b81f55'],
      ['#ffd0a1', '#ff9f43', '#b85f0b'],
      ['#ffef9e', '#ffd93d', '#b38f00'],
      ['#a8f0cd', '#3ddc97', '#128a55'],
      ['#a6e8ff', '#38bdf8', '#0b6f9e'],
      ['#d3c5ff', '#a78bfa', '#5b3fc4']
    ];
    var p = pal[(br.row + br.col + (br.col < 0 ? 3 : 0)) % pal.length];
    return { light: p[0], base: p[1], dark: p[2], edge: 'rgba(255,255,255,0.45)' };
  }

  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, BB.H);
    g.addColorStop(0, '#161d47'); g.addColorStop(0.55, '#0e1333'); g.addColorStop(1, '#090c24');
    ctx.fillStyle = g; ctx.fillRect(0, 0, BB.W, BB.H);
    ctx.fillStyle = 'rgba(120, 140, 255, 0.12)';
    for (var y = 26; y < BB.H; y += 32) {
      for (var x = 26; x < BB.W; x += 32) {
        ctx.beginPath(); ctx.arc(x, y, 1.1, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 벽 프레임 (좌우·천장)
    var wg = ctx.createLinearGradient(0, 0, BB.WALL, 0);
    wg.addColorStop(0, '#3a4ab8'); wg.addColorStop(1, '#1f2a6e');
    ctx.fillStyle = wg;
    ctx.fillRect(0, 0, BB.WALL, BB.H);
    ctx.fillRect(BB.W - BB.WALL, 0, BB.WALL, BB.H);
    ctx.fillRect(0, 0, BB.W, BB.TOP);
    ctx.strokeStyle = 'rgba(130, 150, 255, 0.55)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(BB.WALL + 0.5, BB.TOP); ctx.lineTo(BB.WALL + 0.5, BB.H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(BB.W - BB.WALL - 0.5, BB.TOP); ctx.lineTo(BB.W - BB.WALL - 0.5, BB.H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(BB.WALL, BB.TOP + 0.5); ctx.lineTo(BB.W - BB.WALL, BB.TOP + 0.5); ctx.stroke();
  }

  function drawShield(st) {
    if (st.shieldTimer <= 0) return;
    ctx.save();
    var a = 0.55 + 0.3 * Math.sin(st.time * 10);
    ctx.strokeStyle = 'rgba(52, 211, 153, ' + a.toFixed(2) + ')';
    ctx.lineWidth = 3; ctx.setLineDash([10, 6]);
    ctx.beginPath(); ctx.moveTo(BB.WALL + 5, BB.SHIELD_Y); ctx.lineTo(BB.W - BB.WALL - 5, BB.SHIELD_Y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(52, 211, 153, 0.16)';
    ctx.fillRect(BB.WALL + 5, BB.SHIELD_Y - 2, BB.W - 2 * BB.WALL - 10, 10);
    ctx.restore();
  }

  function drawBricks(st) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < st.bricks.length; i++) {
      var br = st.bricks[i];
      if (!br.alive) continue;
      var col = brickColors(br), r = br.boss ? 8 : 5;
      var grad = ctx.createLinearGradient(0, br.y, 0, br.y + br.h);
      grad.addColorStop(0, col.light); grad.addColorStop(0.48, col.base); grad.addColorStop(1, col.dark);
      roundRectPath(br.x, br.y, br.w, br.h, r);
      ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = col.edge; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      roundRectPath(br.x + 3, br.y + 2, br.w - 6, br.h * 0.3, 3); ctx.fill();

      if (br.boss) {
        ctx.fillStyle = '#fff'; ctx.font = '900 13px system-ui, sans-serif';
        ctx.fillText('BOSS', br.x + br.w / 2, br.y + 11);
        var bw = br.w - 16, bx = br.x + 8, by = br.y + br.h - 9;
        ctx.fillStyle = 'rgba(0,0,0,0.38)'; roundRectPath(bx, by, bw, 4, 2); ctx.fill();
        ctx.fillStyle = '#ffe066'; roundRectPath(bx, by, Math.max(2, bw * Math.max(0, br.hp / br.maxHp)), 4, 2); ctx.fill();
      } else {
        if (br.mult) { ctx.fillStyle = '#5b4400'; ctx.font = '900 10px system-ui, sans-serif'; ctx.fillText('×2', br.x + br.w - 11, br.y + br.h / 2 + 0.5); }
        if (br.capsule) { ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.beginPath(); ctx.arc(br.x + br.w - 8, br.y + 6.5, 2.6, 0, Math.PI * 2); ctx.fill(); }
        if (br.maxHp >= 2) {
          ctx.fillStyle = 'rgba(255,255,255,0.95)'; ctx.font = '900 11px system-ui, sans-serif';
          ctx.fillText(String(br.hp), br.x + br.w / 2, br.y + br.h / 2 + 0.5);
          if (br.hp < br.maxHp) {
            ctx.strokeStyle = 'rgba(20,10,40,0.55)'; ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(br.x + 8, br.y + 3); ctx.lineTo(br.x + 14, br.y + br.h / 2); ctx.lineTo(br.x + 9, br.y + br.h - 3); ctx.stroke();
          }
        }
        if (br.move) { ctx.fillStyle = 'rgba(255,255,255,0.7)'; ctx.font = '800 9px system-ui, sans-serif'; ctx.fillText('↔', br.x + 7, br.y + br.h / 2 + 0.5); }
      }
      if (br.hitFlash > 0.02) {
        ctx.fillStyle = 'rgba(255,255,255,' + (br.hitFlash * 0.5).toFixed(2) + ')';
        roundRectPath(br.x, br.y, br.w, br.h, r); ctx.fill();
      }
    }
  }

  function drawCapsules(st) {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (var i = 0; i < st.capsules.length; i++) {
      var c = st.capsules[i], def = BB.CAPSULES[c.kind];
      var x = c.x - c.w / 2, y = c.y - c.h / 2;
      ctx.save();
      ctx.shadowColor = def.color; ctx.shadowBlur = 10;
      ctx.fillStyle = def.color;
      roundRectPath(x, y, c.w, c.h, c.h / 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      roundRectPath(x + 3, y + 2, c.w - 6, 5, 2.5); ctx.fill();
      ctx.fillStyle = '#14162e'; ctx.font = '900 11px system-ui, sans-serif';
      ctx.fillText(def.icon, c.x, c.y + 1);
    }
  }

  function drawPaddle(st) {
    var p = st.paddle, x = p.x - p.w / 2;
    ctx.save();
    if (st.wideTimer > 0) { ctx.shadowColor = '#38bdf8'; ctx.shadowBlur = 14; }
    var g = ctx.createLinearGradient(0, p.y, 0, p.y + p.h);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#8be9fd'); g.addColorStop(1, '#2196c9');
    ctx.fillStyle = g;
    roundRectPath(x, p.y, p.w, p.h, p.h / 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.restore();
  }

  function drawAimGuide(st) {
    if (st.status !== 'aim') return;
    var pts = BB.aimPath(st);
    if (pts.length < 2) return;
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.62)';
    for (var s = 0; s < pts.length - 1; s++) {
      var a = pts[s], b2 = pts[s + 1];
      var dx = b2.x - a.x, dy = b2.y - a.y, len = Math.sqrt(dx * dx + dy * dy);
      if (len < 1) continue;
      var step = 11, n = Math.floor(len / step);
      for (var k = 1; k <= n; k++) {
        var t = (k * step) / len;
        ctx.beginPath(); ctx.arc(a.x + dx * t, a.y + dy * t, 1.7, 0, Math.PI * 2); ctx.fill();
      }
    }
    var last = pts[pts.length - 1];
    ctx.strokeStyle = 'rgba(255,224,102,0.85)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(last.x, last.y, 5, 0, Math.PI * 2); ctx.stroke();
    var pulse = 0.6 + 0.4 * Math.sin(st.time * 5);
    ctx.globalAlpha = Math.max(0.25, pulse);
    ctx.fillStyle = '#ffe066'; ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('탭해서 발사!', 180, BB.PADDLE_Y - 62);
    ctx.restore();
  }

  function drawBalls(st) {
    var fire = st.fireTimer > 0;
    var glow = st.balls.length <= 48;
    for (var i = 0; i < st.balls.length; i++) {
      var b = st.balls[i];
      ctx.save();
      if (glow) { ctx.shadowColor = fire ? '#ff8c1a' : '#7dd3fc'; ctx.shadowBlur = fire ? 14 : 8; }
      ctx.fillStyle = fire ? '#ff9a3d' : '#eaf8ff';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = fire ? '#ffe08a' : '#ffffff';
      ctx.beginPath(); ctx.arc(b.x - b.r * 0.25, b.y - b.r * 0.25, b.r * 0.42, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawParticles(st) {
    var p = st.particles;
    for (var i = 0; i < p.length; i++) {
      var q = p[i];
      var a = Math.max(0, q.life / q.maxLife);
      ctx.globalAlpha = Math.min(1, a * 1.4);
      ctx.fillStyle = q.color;
      ctx.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size);
    }
    ctx.globalAlpha = 1;
  }

  function drawPowerTimers(st) {
    var items = [];
    if (st.fireTimer > 0) items.push(['#fb923c', '🔥 ' + Math.ceil(st.fireTimer) + 's']);
    if (st.wideTimer > 0) items.push(['#38bdf8', '↔ ' + Math.ceil(st.wideTimer) + 's']);
    if (st.shieldTimer > 0) items.push(['#34d399', '🛡 ' + Math.ceil(st.shieldTimer) + 's']);
    if (!items.length) return;
    ctx.save();
    ctx.font = '900 10px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    var x = 14;
    for (var i = 0; i < items.length; i++) {
      ctx.fillStyle = items[i][0];
      roundRectPath(x, 14, 54, 18, 9); ctx.fill();
      ctx.fillStyle = '#14162e';
      ctx.fillText(items[i][1], x + 27, 23.5);
      x += 60;
    }
    ctx.restore();
  }

  function drawBanner() {
    var b = G.banner; if (!b) return;
    var a = Math.min(1, Math.max(0, b.t / 0.28));
    ctx.save();
    ctx.globalAlpha = 0.92 * a;
    ctx.fillStyle = 'rgba(8,10,30,0.8)';
    roundRectPath(18, 228, 324, 112, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(140,150,255,0.65)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe066'; ctx.font = '900 ' + (b.big ? 34 : 27) + 'px system-ui, sans-serif';
    ctx.fillText(b.text, 180, 268);
    ctx.fillStyle = '#cdd6ff'; ctx.font = '800 13px system-ui, sans-serif';
    ctx.fillText(b.sub || '', 180, 308);
    ctx.restore();
  }

  function render() {
    var st = G.st;
    if (!st) return;
    ctx.save();
    if (st.shake > 0.15) ctx.translate((Math.random() - 0.5) * st.shake, (Math.random() - 0.5) * st.shake);
    drawBackground();
    drawShield(st);
    drawBricks(st);
    drawCapsules(st);
    drawPaddle(st);
    drawAimGuide(st);
    drawBalls(st);
    drawParticles(st);
    drawPowerTimers(st);
    drawBanner();
    ctx.restore();
  }

  /* ------------------------------------------------------------ 메인 루프 */
  function frame(now) {
    requestAnimationFrame(frame);
    if (G.screen !== 'play' || !G.st) { G.last = now; return; }
    if (G.overlay) { G.last = now; return; }
    var dtReal = (now - G.last) / 1000;
    G.last = now;
    if (!(dtReal > 0)) dtReal = 0;
    if (dtReal > 0.05) dtReal = 0.05;
    var st = G.st;
    if (!document.hidden) {
      var dt = dtReal * G.timeScale;
      if (G.keys.left !== G.keys.right) BB.movePaddle(st, st.paddle.x + (G.keys.right ? 1 : -1) * 440 * dtReal);
      if (G.auto) autoPilot();
      var evs = BB.stepWorld(st, dt);
      handleEvents(evs);
      if (G.banner) { G.banner.t -= dtReal; if (G.banner.t <= 0) G.banner = null; }
    }
    handleStatus();
    render();
    updateHud();
  }

  /* ------------------------------------------------------------ 이벤트 연결 */
  Array.prototype.forEach.call(document.querySelectorAll('.mode-btn'), function (b) {
    b.addEventListener('click', function () { startMode(b.dataset.mode); });
  });
  btnQuit.addEventListener('click', quitToHome);
  btnHome.addEventListener('click', quitToHome);
  btnRetry.addEventListener('click', function () { startMode(G.mode); });
  btnShare.addEventListener('click', copyShare);
  ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
    var b = $(id); if (!b) return;
    b.addEventListener('click', function () {
      G.store.muted = !G.store.muted; saveStore();
      updateMuteButtons();
      if (!G.store.muted) AudioFX.paddle(0);
    });
  });
  window.addEventListener('resize', function () { fitStage(); if (G.st) render(); });
  window.addEventListener('orientationchange', function () { setTimeout(fitStage, 120); });

  /* ------------------------------------------------------------ QA 훅 */
  window.__bb = {
    info: function () {
      var st = G.st;
      var base = { screen: G.screen, mode: G.mode, overlay: !resultOverlay.hidden, finished: G.finished, auto: G.auto, timeScale: G.timeScale };
      if (!st) return base;
      var alive = 0, boss = null, movingX = [], maxBrickHp = 0, i;
      for (i = 0; i < st.bricks.length; i++) {
        var b = st.bricks[i]; if (!b.alive) continue;
        alive++;
        if (b.boss) boss = { hp: b.hp, maxHp: b.maxHp, x: b.x, y: b.y, w: b.w, h: b.h };
        if (b.move) movingX.push(Math.round(b.x * 10) / 10);
        if (b.maxHp > maxBrickHp) maxBrickHp = b.maxHp;
      }
      var att = 0; for (i = 0; i < st.balls.length; i++) if (st.balls[i].attached) att++;
      return Object.assign(base, {
        status: st.status, score: st.score, stage: st.stage, stages: st.def.stages, lives: st.lives,
        combo: st.combo, maxCombo: st.maxCombo, comboTimer: st.comboTimer,
        balls: st.balls.length, attached: att, maxBalls: st.maxBalls, shots: st.shots,
        bricksAlive: alive, totalBricks: st.totalBricks, broken: st.broken, stagesCleared: st.stagesCleared,
        capsules: st.capsules.map(function (c) { return c.kind; }),
        fireTimer: st.fireTimer, wideTimer: st.wideTimer, shieldTimer: st.shieldTimer,
        paddle: { x: st.paddle.x, w: st.paddle.w, baseW: st.paddle.baseW, y: st.paddle.y },
        boss: boss, movingX: movingX, maxBrickHp: maxBrickHp, shake: st.shake, time: st.time,
        hud: { score: hudScore.textContent, stage: hudStage.textContent, combo: hudCombo.textContent, lives: hudLives.textContent },
        toast: toastEl.hidden ? '' : toastEl.textContent,
        res: G.overlay ? {
          emoji: resEmoji.textContent, title: resTitle.textContent, sub: resSub.textContent,
          score: resScore.textContent, stars: resStars.textContent,
          s1: resStat1.textContent, s2: resStat2.textContent, s3: resStat3.textContent, s4: resStat4.textContent, note: resNote.textContent
        } : null,
        store: JSON.parse(JSON.stringify(G.store))
      });
    },
    newGame: function (mode) { startMode(mode || G.mode || 'easy'); },
    launch: function () { if (G.st && G.st.status === 'aim') { if (BB.launch(G.st)) AudioFX.launch(); } return G.st ? G.st.status : null; },
    movePaddle: function (x) { if (G.st) BB.movePaddle(G.st, x); return G.st ? G.st.paddle.x : null; },
    spawnCapsule: function (kind, x, y) {
      if (!G.st) return null;
      var cx = x != null ? x : G.st.paddle.x;
      var cy = y != null ? y : BB.PADDLE_Y - 48;
      var c = BB.spawnCapsule(G.st, kind, cx, cy);
      return c ? c.kind : null;
    },
    addBalls: function (n) { return G.st ? BB.addBalls(G.st, n, G.st.paddle.x, 300) : 0; },
    triple: function () { return G.st ? BB.tripleBalls(G.st) : 0; },
    clearBricks: function (leave) {
      var st = G.st; if (!st) return 0;
      var alive = [], i;
      for (i = 0; i < st.bricks.length; i++) if (st.bricks[i].alive) alive.push(st.bricks[i]);
      var keep = leave || 0, killed = 0;
      for (i = 0; i < alive.length - keep; i++) { BB.hurtBrick(st, alive[i], 9999, null); killed++; }
      return killed;
    },
    auto: function (on) { G.auto = !!on; return G.auto; },
    timeScale: function (k) { G.timeScale = Math.max(0.1, Math.min(6, +k || 1)); return G.timeScale; },
    shareText: function () { return G.lastResult ? BB.buildShareText(G.lastResult) : ''; }
  };

  /* ------------------------------------------------------------ 초기화 */
  updateMuteButtons();
  refreshHome();
  requestAnimationFrame(frame);
})();

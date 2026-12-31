/* =====================================================================
   숫자 야구 (/games/number-baseball/) — 화면 · 입력 · 메모 · 후보 수 · 사운드 · 결과
   ---------------------------------------------------------------------
   · 4모드: 3자리(9회) · 4자리(10회) · 오늘의 숫자(날짜 고정 4자리) · 타임어택 120초
   · 입력: 슬롯 탭(자리 선택) · 채운 칸 두 번 탭(자리 바꾸기 무장) → 바꿀 칸 탭(교체)
   · 숫자 메모 토글: ? → ○ 가능 → ✕ 제외 → ● 확정 (판정·후보 수와 완전히 독립)
   · 남은 후보 수: evaluateGuess 와 같은 로직(NBEngine.countCandidates) · HUD 버튼으로 표시/숨김
   ===================================================================== */
(function () {
  'use strict';

  var NB = window.NBEngine;
  var STORE_KEY = 'ph.nb.v1';
  var SHARE_URL = 'https://play.hancum.com/games/number-baseball/';

  function $(id) { return document.getElementById(id); }

  var app = $('app');
  var screenHome = $('screenHome'), screenPlay = $('screenPlay');
  var resultOverlay = $('resultOverlay');
  var modePill = $('modePill');
  var hudLeftLbl = $('hudLeftLbl'), hudLeft = $('hudLeft'), hudTryLbl = $('hudTryLbl'), hudTry = $('hudTry');
  var btnCand = $('btnCand'), hudCand = $('hudCand');
  var btnMemo = $('btnMemo'), memoOnOff = $('memoOnOff'), toolHint = $('toolHint'), playFoot = $('playFoot');
  var historyEl = $('history'), inputSlots = $('inputSlots'), keypad = $('keypad');
  var btnBack = $('btnBack'), btnEnter = $('btnEnter');
  var toastEl = $('toast');
  var resEmoji = $('resEmoji'), resTitle = $('resTitle'), resSub = $('resSub');
  var resAnswerLabel = $('resAnswerLabel'), resAnswer = $('resAnswer'), resStars = $('resStars');
  var resStatLbl1 = $('resStatLbl1'), resStat1 = $('resStat1'), resStatLbl2 = $('resStatLbl2'), resStat2 = $('resStat2');
  var resStat3 = $('resStat3'), resNote = $('resNote');
  var btnShare = $('btnShare'), btnRetry = $('btnRetry'), btnHome = $('btnHome');
  var bestThree = $('bestThree'), bestFour = $('bestFour'), bestDaily = $('bestDaily'), bestTimed = $('bestTimed');

  /* ------------------------------------------------------------ 저장 */
  function defaultStore() {
    return { best: { three: 0, four: 0 }, daily: { date: '', tries: 0 }, timed: 0, muted: false, candOn: true };
  }
  function loadStore() {
    var d = defaultStore();
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && typeof s === 'object') {
        if (s.best) {
          if (typeof s.best.three === 'number') d.best.three = s.best.three;
          if (typeof s.best.four === 'number') d.best.four = s.best.four;
        }
        if (s.daily && typeof s.daily === 'object') {
          d.daily.date = typeof s.daily.date === 'string' ? s.daily.date : '';
          d.daily.tries = typeof s.daily.tries === 'number' ? s.daily.tries : 0;
        }
        if (typeof s.timed === 'number') d.timed = s.timed;
        d.muted = !!s.muted;
        if (typeof s.candOn === 'boolean') d.candOn = s.candOn;
      }
    } catch (e) {}
    return d;
  }
  function saveStore() { try { localStorage.setItem(STORE_KEY, JSON.stringify(S.store)); } catch (e) {} }

  var S = {
    screen: 'home', mode: null, def: null, digits: 3, maxTries: 9, timed: false,
    secret: '', slots: [null, null, null], active: 0, swapArmed: -1, lastTap: null,
    history: [], tries: 0, totalTries: 0, solvedCount: 0,
    status: 'playing', locked: false, overlay: false,
    memoOn: false, memo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], candOn: true, candidates: 720,
    deadline: 0, timerId: 0, lastTickSec: -1,
    lastResult: null,
    store: loadStore()
  };
  S.candOn = S.store.candOn !== false;

  /* ------------------------------------------------------------ 사운드 (Web Audio 합성) */
  var AudioFX = (function () {
    var ctx = null;
    function ac() {
      if (!ctx) {
        var C = window.AudioContext || window.webkitAudioContext;
        if (!C) return null;
        try { ctx = new C(); } catch (e) { return null; }
      }
      if (ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    function tone(freq, at, dur, type, vol, slideTo) {
      if (S.store.muted) return;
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
    function seq(notes, type, vol) {
      for (var i = 0; i < notes.length; i++) tone(notes[i], i * 0.085, 0.15, type || 'triangle', vol || 0.12);
    }
    return {
      tap: function () { tone(520, 0, 0.05, 'triangle', 0.08, 640); },
      del: function () { tone(320, 0, 0.06, 'triangle', 0.08, 220); },
      swap: function () { tone(660, 0, 0.05, 'triangle', 0.09); tone(880, 0.05, 0.07, 'triangle', 0.09); },
      memo: function (n) { tone([420, 600, 380, 760][n] || 520, 0, 0.045, 'square', 0.045); },
      strike: function () { tone(988, 0, 0.09, 'triangle', 0.15); tone(1319, 0.07, 0.16, 'sine', 0.12); },
      ball: function () { tone(659, 0, 0.09, 'triangle', 0.13); tone(784, 0.07, 0.12, 'sine', 0.1); },
      out: function () { tone(196, 0, 0.18, 'sawtooth', 0.07, 150); tone(150, 0.12, 0.2, 'square', 0.05); },
      boardClear: function () { seq([659, 784, 988, 1319], 'triangle', 0.12); },
      win: function () { seq([523, 659, 784, 1047, 1319, 1568], 'triangle', 0.13); },
      fail: function () { seq([440, 392, 330, 262], 'triangle', 0.11); },
      timeUp: function () { tone(330, 0, 0.2, 'square', 0.08); tone(262, 0.18, 0.34, 'square', 0.08); },
      tick: function () { tone(1175, 0, 0.04, 'square', 0.05); }
    };
  })();

  /* ------------------------------------------------------------ 공통 UI */
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 1800);
  }
  function showScreen(name) {
    S.screen = name;
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    if (name === 'home') { stopTimer(); refreshHome(); }
  }
  function updateMuteButtons() {
    var m = !!S.store.muted;
    ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
      var b = $(id); if (!b) return;
      b.textContent = m ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', m ? 'false' : 'true');
    });
  }
  function refreshHome() {
    bestThree.textContent = S.store.best.three ? '최고 ' + S.store.best.three + '회' : '아직 기록 없음';
    bestFour.textContent = S.store.best.four ? '최고 ' + S.store.best.four + '회' : '아직 기록 없음';
    var today = NB.kstDateStr(Date.now());
    bestDaily.textContent = (S.store.daily.date === today && S.store.daily.tries > 0) ? '오늘 ' + S.store.daily.tries + '회 ✓' : '오늘의 도전 대기';
    bestTimed.textContent = S.store.timed ? '최고 ' + S.store.timed + '판' : '아직 기록 없음';
  }

  /* ------------------------------------------------------------ 게임 시작 · 새 판 */
  function buildSlots() {
    inputSlots.innerHTML = '';
    for (var i = 0; i < S.digits; i++) {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'slot empty'; b.dataset.i = String(i);
      b.setAttribute('aria-label', (i + 1) + '번째 자리');
      b.addEventListener('click', onSlotClick);
      inputSlots.appendChild(b);
    }
  }

  function startMode(key) {
    var def = NB.MODES[key]; if (!def) return;
    S.mode = key; S.def = def; S.digits = def.digits; S.maxTries = def.tries;
    S.timed = def.timed > 0;
    S.solvedCount = 0; S.totalTries = 0;
    S.overlay = false; S.locked = false;
    resultOverlay.hidden = true;
    modePill.textContent = def.name;
    if (S.timed) {
      S.lastTickSec = -1;
      S.deadline = performance.now() + def.timed * 1000;
      startTimer();
    } else stopTimer();
    buildSlots();
    newBoard();
    showScreen('play');
    S.screen = 'play';
    app.setAttribute('data-screen', 'play');
    screenHome.hidden = true; screenPlay.hidden = false;
    try { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); } catch (e) {}
    renderAll();
  }

  function newBoard() {
    if (S.def.daily) S.secret = NB.dailySecret(NB.kstDateStr(Date.now()), S.digits);
    else S.secret = NB.randomSecret(S.digits);
    S.history = [];
    S.tries = 0;
    S.slots = new Array(S.digits).fill(null);
    S.active = 0; S.swapArmed = -1; S.lastTap = null;
    S.memo = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    S.status = 'playing'; S.locked = false;
    recomputeCandidates();
    renderAll();
  }

  function recomputeCandidates() {
    S.candidates = NB.countCandidates(S.history, S.digits);
  }

  /* ------------------------------------------------------------ 입력 */
  function nextEmpty(from) {
    for (var k = 1; k <= S.digits; k++) {
      var i = (from + k) % S.digits;
      if (S.slots[i] == null) return i;
    }
    return -1;
  }

  function typeDigit(d) {
    if (S.overlay || S.status !== 'playing' || S.locked) return;
    if (S.memoOn) {
      S.memo[d] = (S.memo[d] + 1) % 4;
      AudioFX.memo(S.memo[d]);
      renderKeys();
      return;
    }
    if (S.slots.indexOf(d) !== -1) { toast('이미 넣은 숫자예요'); AudioFX.del(); return; }
    if (S.swapArmed >= 0) S.swapArmed = -1;
    S.lastTap = null;
    var wasFull = S.slots.indexOf(null) === -1;
    S.slots[S.active] = d;
    var nxt = nextEmpty(S.active);
    if (nxt >= 0) S.active = nxt;
    else if (wasFull) S.active = (S.active + 1) % S.digits;
    AudioFX.tap();
    renderAll();
  }

  function backspace() {
    if (S.overlay || S.status !== 'playing' || S.locked) return;
    S.lastTap = null;
    if (S.swapArmed >= 0) { S.swapArmed = -1; renderAll(); return; }
    if (S.slots[S.active] != null) {
      S.slots[S.active] = null;
    } else {
      for (var k = 1; k <= S.digits; k++) {
        var i = (S.active - k + S.digits * 2) % S.digits;
        if (S.slots[i] != null) { S.slots[i] = null; S.active = i; break; }
      }
    }
    AudioFX.del();
    renderAll();
  }

  function onSlotClick(e) {
    if (S.overlay || S.status !== 'playing' || S.locked) return;
    var i = +e.currentTarget.dataset.i;
    if (S.swapArmed >= 0) {
      if (i === S.swapArmed) { S.swapArmed = -1; renderAll(); return; }
      var a = S.swapArmed, t = S.slots[a];
      S.slots[a] = S.slots[i]; S.slots[i] = t;
      S.swapArmed = -1; S.lastTap = null;
      S.active = (S.slots[a] == null) ? a : i;
      AudioFX.swap();
      toast('자리를 바꿨어요');
      renderAll();
      return;
    }
    // 채운 칸을 짧은 간격으로 두 번 탭 → 자리 교체 무장
    if (S.slots[i] != null && S.lastTap && S.lastTap.i === i && (performance.now() - S.lastTap.t) < 900) {
      S.swapArmed = i; S.lastTap = null; S.active = i;
      AudioFX.tap();
      renderAll();
      return;
    }
    S.active = i;
    S.lastTap = (S.slots[i] != null) ? { i: i, t: performance.now() } : null;
    AudioFX.tap(); renderAll();
  }

  function submit() {
    if (S.overlay || S.status !== 'playing' || S.locked) return;
    if (S.memoOn) { toast('메모 모드를 끄고 판정하세요'); return; }
    if (S.slots.indexOf(null) !== -1) { toast('모든 자리를 채워 주세요'); AudioFX.del(); return; }
    var guess = S.slots.join('');
    var v = NB.validateGuess(guess, S.digits);
    if (!v.ok) { toast('0~9 중복 없는 숫자를 넣어 주세요'); return; }
    var r = NB.evaluateGuess(S.secret, guess);
    S.history.push({ guess: guess, strikes: r.strikes, balls: r.balls, outs: r.outs, out: r.out, no: S.tries + 1 });
    S.tries++; S.totalTries++;
    S.lastTap = null;
    recomputeCandidates();

    if (r.strikes === S.digits) {
      if (S.timed) {
        S.solvedCount++;
        S.locked = true;
        AudioFX.boardClear();
        renderAll();
        toast('정답! ' + guess + ' · ' + S.solvedCount + '판째!');
        setTimeout(function () {
          if (S.timed && S.status === 'playing' && !S.overlay) { S.locked = false; newBoard(); }
        }, 750);
        return;
      }
      S.status = 'won';
      AudioFX.win();
      S.slots = new Array(S.digits).fill(null); S.active = 0; S.swapArmed = -1;
      renderAll();
      setTimeout(function () { if (S.status === 'won' && !S.overlay) finishGame('won'); }, 450);
      return;
    }

    if (!S.timed && S.tries >= S.maxTries) {
      S.status = 'lost';
      AudioFX.fail();
      S.slots = new Array(S.digits).fill(null); S.active = 0; S.swapArmed = -1;
      renderAll();
      setTimeout(function () { if (S.status === 'lost' && !S.overlay) finishGame('lost'); }, 450);
      return;
    }

    if (r.strikes > 0) AudioFX.strike();
    else if (r.balls > 0) AudioFX.ball();
    else AudioFX.out();

    S.slots = new Array(S.digits).fill(null);
    S.active = 0; S.swapArmed = -1;
    renderAll();
  }

  /* ------------------------------------------------------------ 타이머 (타임어택) */
  function startTimer() { stopTimer(); S.timerId = setInterval(timerTick, 100); }
  function stopTimer() { if (S.timerId) { clearInterval(S.timerId); S.timerId = 0; } }
  function timerTick() {
    if (!S.timed || S.overlay || S.status !== 'playing') return;
    if (document.hidden) return;
    var left = S.deadline - performance.now();
    renderHud();
    var sec = Math.max(0, Math.ceil(left / 1000));
    if (sec !== S.lastTickSec) {
      if (S.lastTickSec >= 0 && sec <= 10 && sec > 0) AudioFX.tick();
      S.lastTickSec = sec;
    }
    if (left <= 0) finishGame('timeup');
  }
  var hiddenAt = 0;
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) { hiddenAt = performance.now(); }
    else if (S.timed && hiddenAt && !S.overlay && S.status === 'playing') {
      S.deadline += performance.now() - hiddenAt; hiddenAt = 0; renderHud();
    }
  });

  /* ------------------------------------------------------------ 결과 */
  function finishGame(status) {
    stopTimer();
    S.locked = true; S.overlay = true; S.status = status;
    var stars = (status === 'lost') ? 0 : NB.starsFor(S.mode, S.tries, S.maxTries, S.solvedCount);
    var t = NB.titleFor(S.mode, status, stars, S.solvedCount);
    var rec = {
      mode: S.mode, modeName: S.def.name, date: NB.kstDateStr(Date.now()),
      secret: S.secret, tries: S.tries, maxTries: S.maxTries, stars: stars, status: status,
      history: S.history.slice(), solvedCount: S.solvedCount, totalTries: S.totalTries
    };
    S.lastResult = rec;

    var newBest = false;
    if (S.mode === 'three' || S.mode === 'four') {
      if (status === 'won' && (S.store.best[S.mode] === 0 || S.tries < S.store.best[S.mode])) { S.store.best[S.mode] = S.tries; newBest = true; }
    } else if (S.mode === 'daily') {
      if (S.store.daily.date !== rec.date) S.store.daily = { date: rec.date, tries: 0 };
      if (status === 'won' && (S.store.daily.tries === 0 || S.tries < S.store.daily.tries)) { S.store.daily.tries = S.tries; newBest = true; }
    } else if (S.mode === 'timed') {
      if (S.solvedCount > S.store.timed) { S.store.timed = S.solvedCount; newBest = true; }
    }
    saveStore();
    renderResult(rec, t, stars, newBest);
    resultOverlay.hidden = false;
    if (status === 'won') AudioFX.win(); else if (status === 'timeup') AudioFX.timeUp(); else AudioFX.fail();

    // 🏆 랭킹 (ranking.js) — number-baseball · 정답을 맞힌 판 수(누적)
    prSubmit(rec, S.mode === 'timed' ? (S.solvedCount || 0) : (status === 'won' ? 1 : 0));
  }

  /* 누적 정답 수 — 같은 결과 객체로는 한 번만 오른다 */
  function prSubmit(rec, wins) {
    try {
      if (!window.PlayRanking || !(wins > 0)) return;
      if (rec.__prSolved == null) {
        var total = 0;
        for (var i = 0; i < wins; i++) total = PlayRanking.bump('number-baseball');
        rec.__prSolved = total;
      }
      PlayRanking.result('number-baseball', rec.__prSolved, { into: document.querySelector('#resultOverlay .result-card') });
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function renderResult(rec, t, stars, newBest) {
    resEmoji.textContent = t.emoji;
    resTitle.textContent = t.title;
    resSub.textContent = S.def.name + (S.mode === 'daily' ? ' · ' + rec.date : '');
    resStars.textContent = NB.starText(stars);
    resStat3.textContent = NB.starText(stars);

    if (S.mode === 'timed') {
      resAnswerLabel.textContent = '맞힌 판 수';
      resAnswer.innerHTML = '<span class="ra-big">' + S.solvedCount + '</span><span class="ra-unit">판</span>';
      resStatLbl1.textContent = '총 시도';
      resStat1.textContent = S.totalTries + '번';
      resStatLbl2.textContent = '최고 기록';
      resStat2.textContent = S.store.timed + '판';
      resNote.textContent = newBest ? '🎉 최고 기록 경신!' : '120초 동안 판마다 새 숫자가 나와요';
    } else {
      resAnswerLabel.textContent = '정답';
      resAnswer.innerHTML = String(rec.secret).split('').map(function (c) { return '<span class="ra-tile">' + c + '</span>'; }).join('');
      resStatLbl1.textContent = '시도 횟수';
      resStat1.textContent = S.tries + '번';
      if (rec.status === 'won') {
        resStatLbl2.textContent = '남은 기회';
        resStat2.textContent = (S.maxTries - S.tries) + '회';
        if (S.mode === 'daily') resNote.textContent = newBest ? '🎉 오늘의 최고 기록! 내일 새 숫자가 나와요' : '모두 같은 오늘의 숫자 · 내일 새 숫자!';
        else resNote.textContent = newBest ? '🎉 최고 기록! 최소 ' + S.tries + '회' : '최고 기록 ' + S.store.best[S.mode] + '회 · 도전 성공!';
      } else {
        resStatLbl2.textContent = '남은 기회';
        resStat2.textContent = '0회';
        resNote.textContent = S.mode === 'daily' ? '오늘의 숫자는 ' + rec.secret + ' 이었어요 · 내일 다시!' : '다음엔 더 빨리 추리해 봐요!';
      }
    }
  }

  function fallbackCopy(txt) {
    var ta = document.createElement('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
  }
  function copyShare() {
    if (!S.lastResult) return;
    var txt = NB.buildShareText(S.lastResult);
    function done() { toast('공유 문구를 복사했어요!'); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(txt).then(done, function () { fallbackCopy(txt); done(); });
    } else { fallbackCopy(txt); done(); }
  }

  /* ------------------------------------------------------------ 렌더 */
  function renderAll() { renderHud(); renderSlots(); renderHistory(); renderKeys(); renderFoot(); }

  function renderHud() {
    if (S.timed) {
      var left = S.overlay ? 0 : Math.max(0, S.deadline - performance.now());
      hudLeftLbl.textContent = '남은 시간';
      hudLeft.textContent = NB.fmtClock(left / 1000);
      hudLeft.parentNode.classList.toggle('warn', left <= 15000);
      hudTryLbl.textContent = '맞힌 판';
      hudTry.textContent = S.solvedCount;
    } else {
      var remain = Math.max(0, S.maxTries - S.tries);
      hudLeftLbl.textContent = '남은 기회';
      hudLeft.textContent = remain;
      hudLeft.parentNode.classList.toggle('warn', remain <= Math.max(1, Math.ceil(S.maxTries / 3)) && S.status === 'playing');
      hudTryLbl.textContent = '시도';
      hudTry.textContent = S.tries;
    }
    hudCand.textContent = S.candOn ? S.candidates : '숨김';
    btnCand.classList.toggle('off', !S.candOn);
    btnCand.setAttribute('aria-pressed', S.candOn ? 'true' : 'false');
  }

  function renderSlots() {
    var kids = inputSlots.children;
    var full = S.slots.indexOf(null) === -1;
    for (var i = 0; i < kids.length; i++) {
      var el = kids[i], v = S.slots[i];
      el.textContent = v == null ? '' : String(v);
      var cls = 'slot' + (v == null ? ' empty' : ' filled');
      if (i === S.active && !S.overlay) cls += ' active';
      if (S.swapArmed === i) cls += ' armed';
      if (full && S.status === 'playing' && !S.memoOn) cls += ' ready-glow';
      el.className = cls;
      el.setAttribute('aria-label', (i + 1) + '번째 자리: ' + (v == null ? '비어 있음' : v));
    }
  }

  function renderHistory() {
    if (!S.history.length) {
      historyEl.innerHTML = '<div class="hist-empty">아직 기록이 없어요.<br><b>숫자를 넣고 ENTER</b> 로 판정!</div>';
      return;
    }
    var html = '';
    for (var k = S.history.length - 1; k >= 0; k--) {
      var h = S.history[k];
      html += '<div class="hrow" data-no="' + h.no + '">';
      html += '<span class="hno">' + h.no + '</span><span class="hdigits">';
      for (var i = 0; i < h.guess.length; i++) {
        var c = NB.classifyDigit(S.secret, h.guess, i);
        html += '<i class="hd ' + c + '">' + h.guess[i] + '</i>';
      }
      html += '</span><span class="hbadges">';
      if (h.out) html += '<span class="badge out">OUT</span>';
      else {
        if (h.strikes > 0) html += '<span class="badge s">S ' + h.strikes + '</span>';
        if (h.balls > 0) html += '<span class="badge b">B ' + h.balls + '</span>';
      }
      html += '</span></div>';
    }
    historyEl.innerHTML = html;
    historyEl.scrollTop = 0;
  }

  function renderKeys() {
    var keys = keypad.querySelectorAll('.key[data-d]');
    var full = S.slots.indexOf(null) === -1;
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i], d = +k.dataset.d;
      var used = S.slots.indexOf(d) !== -1;
      k.classList.toggle('used', used && !S.memoOn);
      k.classList.toggle('memo-mode', S.memoOn);
      k.classList.toggle('m1', S.memoOn && S.memo[d] === 1);
      k.classList.toggle('m2', S.memoOn && S.memo[d] === 2);
      k.classList.toggle('m3', S.memoOn && S.memo[d] === 3);
      if (S.memoOn) k.setAttribute('aria-label', d + ' 메모 ' + ['없음', '가능', '제외', '확정'][S.memo[d]]);
      else k.setAttribute('aria-label', d + (used ? ' (이미 넣음)' : ''));
      k.setAttribute('aria-disabled', (used && !S.memoOn) ? 'true' : 'false');
    }
    btnEnter.classList.toggle('dim', !(full && !S.memoOn && S.status === 'playing'));
    btnMemo.classList.toggle('on', S.memoOn);
    btnMemo.setAttribute('aria-pressed', S.memoOn ? 'true' : 'false');
    memoOnOff.textContent = S.memoOn ? 'ON' : 'OFF';
  }

  function renderFoot() {
    toolHint.textContent = S.memoOn ? '숫자를 탭해 ? → ○ → ✕ → ●' : (S.swapArmed >= 0 ? '바꿀 칸을 탭하세요!' : '채운 칸 두 번 탭 → 자리 바꾸기');
    if (S.memoOn) {
      playFoot.classList.add('memo-on');
      playFoot.innerHTML = '메모: <b>? → ○ 가능 → ✕ 제외 → ● 확정</b> · 판정과 무관해요';
    } else if (S.timed) {
      playFoot.classList.remove('memo-on');
      playFoot.innerHTML = '정답을 맞히면 바로 새 숫자! · 총 시도 <b>' + S.totalTries + '</b>회';
    } else {
      playFoot.classList.remove('memo-on');
      playFoot.innerHTML = '키패드로 숫자를 넣고 <b>ENTER</b>로 판정!';
    }
  }

  /* ------------------------------------------------------------ 이벤트 연결 */
  Array.prototype.forEach.call(document.querySelectorAll('.mode-btn'), function (b) {
    b.addEventListener('click', function () { startMode(b.dataset.mode); });
  });
  keypad.addEventListener('click', function (e) {
    var k = e.target.closest ? e.target.closest('.key[data-d]') : null;
    if (k) typeDigit(+k.dataset.d);
  });
  btnBack.addEventListener('click', backspace);
  btnEnter.addEventListener('click', submit);
  btnMemo.addEventListener('click', function () {
    S.memoOn = !S.memoOn;
    if (S.memoOn) S.swapArmed = -1;
    AudioFX.tap();
    renderAll();
    toast(S.memoOn ? '숫자 메모 ON — 숫자를 탭해 ○ ✕ ● 를 표시' : '숫자 메모 OFF');
  });
  btnCand.addEventListener('click', function () {
    S.candOn = !S.candOn;
    S.store.candOn = S.candOn; saveStore();
    AudioFX.tap();
    renderHud();
    toast(S.candOn ? '남은 후보 수를 표시해요' : '남은 후보 수를 숨겼어요');
  });
  btnQuit.addEventListener('click', function () {
    resultOverlay.hidden = true; S.overlay = false;
    showScreen('home');
  });
  btnHome.addEventListener('click', function () {
    resultOverlay.hidden = true; S.overlay = false;
    stopTimer();
    showScreen('home');
  });
  btnRetry.addEventListener('click', function () {
    resultOverlay.hidden = true;
    startMode(S.mode);
  });
  btnShare.addEventListener('click', copyShare);
  ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
    var b = $(id); if (!b) return;
    b.addEventListener('click', function () {
      S.store.muted = !S.store.muted; saveStore();
      updateMuteButtons();
      if (!S.store.muted) AudioFX.tap();
    });
  });
  document.addEventListener('keydown', function (e) {
    if (S.screen !== 'play' || S.overlay) return;
    if (e.key >= '0' && e.key <= '9') { e.preventDefault(); typeDigit(+e.key); }
    else if (e.key === 'Backspace') { e.preventDefault(); backspace(); }
    else if (e.key === 'Enter') { e.preventDefault(); submit(); }
    else if (e.key === 'ArrowLeft') { S.active = (S.active - 1 + S.digits) % S.digits; renderAll(); }
    else if (e.key === 'ArrowRight') { S.active = (S.active + 1) % S.digits; renderAll(); }
  });

  /* ------------------------------------------------------------ QA 훅 */
  window.__nb = {
    info: function () {
      return {
        screen: S.screen, mode: S.mode, digits: S.digits, maxTries: S.maxTries, secret: S.secret,
        slots: S.slots.slice(), active: S.active, swapArmed: S.swapArmed, tries: S.tries,
        history: S.history.map(function (h) { return { guess: h.guess, strikes: h.strikes, balls: h.balls, out: h.out }; }),
        status: S.status, memoOn: S.memoOn, memo: S.memo.slice(), candOn: S.candOn, candidates: S.candidates,
        solvedCount: S.solvedCount, totalTries: S.totalTries, timed: S.timed, locked: S.locked,
        timeLeft: S.timed ? Math.max(0, Math.round(S.deadline - performance.now())) : null,
        overlay: !resultOverlay.hidden,
        hud: { leftLbl: hudLeftLbl.textContent, left: hudLeft.textContent, tryLbl: hudTryLbl.textContent, tryN: hudTry.textContent, cand: hudCand.textContent },
        foot: playFoot.textContent,
        histCount: historyEl.querySelectorAll('.hrow').length,
        histFirst: historyEl.querySelector('.hrow') ? historyEl.querySelector('.hrow').textContent : '',
        res: S.overlay ? {
          emoji: resEmoji.textContent, title: resTitle.textContent, sub: resSub.textContent,
          answer: resAnswer.textContent, stars: resStars.textContent,
          stat1: resStat1.textContent, stat2: resStat2.textContent, stat3: resStat3.textContent, note: resNote.textContent
        } : null,
        store: JSON.parse(JSON.stringify(S.store))
      };
    },
    setTimeLeft: function (ms) { if (S.timed) { S.deadline = performance.now() + ms; renderHud(); } },
    shareText: function () { return S.lastResult ? NB.buildShareText(S.lastResult) : ''; }
  };

  /* ------------------------------------------------------------ 초기화 */
  updateMuteButtons();
  refreshHome();
  renderHud();
})();

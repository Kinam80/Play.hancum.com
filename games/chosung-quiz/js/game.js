/* =====================================================================
   초성퀴즈 (/games/chosung-quiz/) — 화면 · 진행 · 사운드
   ===================================================================== */
(function () {
  'use strict';

  var E = window.ChosungEngine;
  var W = window.ChosungWords;
  var POOL = E.buildPool(W.RAW);
  var CATS = W.CATS;
  var STORE_KEY = 'ph.chosung.quiz.v1';
  var SHARE_URL = 'https://play.hancum.com/games/chosung-quiz/';

  function $(id) { return document.getElementById(id); }

  var app = $('app');
  var screenHome = $('screenHome'), screenPlay = $('screenPlay');
  var resultOverlay = $('resultOverlay');
  var modePill = $('modePill');
  var hudProg = $('hudProg'), hudScore = $('hudScore'), hudHits = $('hudHits');
  var progDots = $('progDots');
  var catChip = $('catChip'), timeChip = $('timeChip'), timeLeft = $('timeLeft');
  var timerBar = $('timerBar'), timerFill = $('timerFill');
  var hintBox = $('hintBox'), hintText = $('hintText'), hintFirst = $('hintFirst');
  var tiles = $('tiles'), tilesSub = $('tilesSub');
  var feedback = $('feedback');
  var answerForm = $('answerForm'), answerInput = $('answerInput'), btnSubmit = $('btnSubmit');
  var quizCard = $('quizCard');
  var btnHint1 = $('btnHint1'), btnHint2 = $('btnHint2'), btnPass = $('btnPass');
  var playFoot = $('playFoot');
  var toastEl = $('toast');

  /* ------------------------------------------------------------ 저장 */
  function defaultStore() {
    return {
      best: { daily: 0, easy: 0, normal: 0, hard: 0 },
      daily: { lastDate: '', streak: 0 },
      dailyDone: { date: '', score: 0, correct: 0, total: 5 },
      muted: false,
      plays: 0
    };
  }
  function loadStore() {
    var d = defaultStore();
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (s && typeof s === 'object') {
        if (s.best) for (var k in d.best) if (typeof s.best[k] === 'number') d.best[k] = s.best[k];
        if (s.daily && typeof s.daily === 'object') { d.daily.lastDate = s.daily.lastDate || ''; d.daily.streak = s.daily.streak || 0; }
        if (s.dailyDone && typeof s.dailyDone === 'object') d.dailyDone = Object.assign(d.dailyDone, s.dailyDone);
        d.muted = !!s.muted;
        d.plays = s.plays || 0;
      }
    } catch (e) {}
    return d;
  }
  function saveStore() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(S.store)); } catch (e) {}
  }

  var S = {
    screen: 'home', mode: null, questions: [], idx: 0, score: 0, hits: 0,
    results: [], hintsUsed: 0, hint1: false, hint2: false, session: 0,
    locked: false, timerId: null, timerEnd: 0, tickSec: -1,
    answered: false, sound: !!(window.AudioContext || window.webkitAudioContext),
    store: loadStore(), lastDailyStreak: 0, lastDailyNew: false
  };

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
      g.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t0); o.stop(t0 + dur + 0.03);
    }
    return {
      correct: function () { // 딩동댕
        tone(784, 0, 0.14, 'triangle', 0.16);
        tone(988, 0.09, 0.14, 'triangle', 0.15);
        tone(1319, 0.19, 0.30, 'sine', 0.14);
      },
      wrong: function () { // 땡
        tone(220, 0, 0.16, 'square', 0.07, 170);
        tone(155, 0.11, 0.22, 'sawtooth', 0.07, 120);
      },
      pass: function () {
        tone(523, 0, 0.13, 'triangle', 0.10, 392);
        tone(392, 0.11, 0.22, 'triangle', 0.09, 294);
      },
      tick: function () { tone(1150, 0, 0.035, 'square', 0.035); },
      win: function () { // 승리 팡파르
        var notes = [523, 659, 784, 1047, 1319];
        for (var i = 0; i < notes.length; i++) tone(notes[i], i * 0.11, i === notes.length - 1 ? 0.42 : 0.18, 'triangle', 0.15);
        tone(1568, 0.55, 0.5, 'sine', 0.10);
      },
      lose: function () {
        tone(392, 0, 0.18, 'triangle', 0.10);
        tone(330, 0.16, 0.18, 'triangle', 0.10);
        tone(262, 0.32, 0.34, 'triangle', 0.10, 196);
      }
    };
  })();

  /* ------------------------------------------------------------ 화면 전환 · 토스트 */
  var toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, 1900);
  }
  function showScreen(name) {
    S.screen = name;
    app.setAttribute('data-screen', name);
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    if (name === 'home') refreshHome();
  }
  function updateMuteButtons() {
    var m = !!S.store.muted;
    ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
      var b = $(id); if (!b) return;
      b.textContent = m ? '🔇' : '🔊';
      b.setAttribute('aria-pressed', m ? 'false' : 'true');
    });
    playFoot.setAttribute('data-muted', m ? '1' : '0');
  }

  /* ------------------------------------------------------------ 홈 */
  function kstDateLabel(dateStr) {
    var p = dateStr.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
    var wd = ['일', '월', '화', '수', '목', '금', '토'][d.getUTCDay()];
    return (+p[1]) + '월 ' + (+p[2]) + '일 (' + wd + ')';
  }
  function refreshHome() {
    var today = E.kstDateStr();
    $('dailyDate').textContent = kstDateLabel(today) + ' · 매일 새 문제';
    var bd = $('bestDaily');
    if (S.store.dailyDone.date === today) {
      bd.textContent = '오늘 완료 · ' + S.store.dailyDone.score + '점 (' + S.store.dailyDone.correct + '/' + S.store.dailyDone.total + ')';
    } else {
      var es = E.effectiveStreak(S.store.daily, today);
      bd.textContent = es > 0 ? '🔥 연속 ' + es + '일 · 오늘 도전!' : '매일 같은 5문제';
    }
    ['easy', 'normal', 'hard'].forEach(function (m) {
      var el = $('best' + m.charAt(0).toUpperCase() + m.slice(1));
      if (!el) return;
      el.textContent = S.store.best[m] > 0 ? '최고 ' + S.store.best[m] + '점' : '아직 기록 없음';
    });
    $('poolCount').textContent = POOL.length;
    updateMuteButtons();
  }

  /* ------------------------------------------------------------ 모드 시작 */
  function startMode(mode) {
    if (!E.MODES[mode]) return;
    var cfg = E.MODES[mode];
    var qs = mode === 'daily' ? E.pickDaily(POOL, E.kstDateStr()) : E.pickRandom(POOL, mode, cfg.count);
    S.mode = mode;
    S.questions = qs;
    S.session++;
    S.idx = 0; S.score = 0; S.hits = 0; S.results = [];
    S.lastDailyStreak = 0; S.lastDailyNew = false;
    resultOverlay.hidden = true;
    modePill.textContent = cfg.name;
    showScreen('play');
    renderQuestion();
  }

  /* ------------------------------------------------------------ 문제 그리기 */
  function setTileVars(n) {
    var map = {
      2: ['112px', '122px', '64px', '12px'],
      3: ['96px', '104px', '56px', '10px'],
      4: ['76px', '84px', '44px', '8px'],
      5: ['60px', '68px', '34px', '8px']
    };
    var v = map[n] || map[5];
    tiles.style.setProperty('--tile-w', v[0]);
    tiles.style.setProperty('--tile-h', v[1]);
    tiles.style.setProperty('--tile-f', v[2]);
    tiles.style.setProperty('--tile-gap', v[3]);
  }

  function buildTiles(q) {
    tiles.innerHTML = '';
    tiles.classList.toggle('is-words', !!q.spaced);
    if (q.spaced) {
      tiles.style.removeProperty('--tile-w'); tiles.style.removeProperty('--tile-h');
      tiles.style.removeProperty('--tile-f'); tiles.style.removeProperty('--tile-gap');
      q.groups.forEach(function (g) {
        var wrap = document.createElement('div');
        wrap.className = 'tile-group';
        for (var i = 0; i < g.s.length; i++) {
          var t = document.createElement('span');
          t.className = 'tile';
          t.textContent = g.s[i];
          wrap.appendChild(t);
        }
        tiles.appendChild(wrap);
      });
    } else {
      setTileVars(q.length);
      for (var i = 0; i < q.chosung.length; i++) {
        var t2 = document.createElement('span');
        t2.className = 'tile';
        t2.textContent = q.chosung[i];
        tiles.appendChild(t2);
      }
    }
    tilesSub.textContent = q.spaced
      ? '낱말 ' + q.groups.length + '개 · 띄어쓰기 없이 입력해도 돼요'
      : q.length + '글자 · 초성 ' + q.length + '개';
  }

  function buildDots() {
    progDots.innerHTML = '';
    for (var i = 0; i < S.questions.length; i++) {
      var d = document.createElement('span');
      d.className = 'pdot';
      if (i < S.results.length) d.className += S.results[i].ok ? ' done' : ' miss';
      else if (i === S.idx) d.className += ' cur';
      progDots.appendChild(d);
    }
  }

  function renderQuestion() {
    stopTimer();
    S.locked = false; S.answered = false;
    S.hint1 = false; S.hint2 = false; S.hintsUsed = 0;
    var q = S.questions[S.idx], cfg = E.MODES[S.mode];
    hudProg.textContent = (S.idx + 1) + '/' + S.questions.length;
    hudScore.textContent = S.score;
    hudHits.textContent = S.hits;
    buildDots();

    if (cfg.showCat) {
      var cat = CATS[q.c] || { emoji: '🏷️' };
      catChip.textContent = cat.emoji + ' ' + q.c;
      catChip.classList.remove('is-hidden');
    } else {
      catChip.textContent = '❓ 카테고리 숨김';
      catChip.classList.add('is-hidden');
    }

    hintBox.hidden = true; hintText.textContent = ''; hintFirst.hidden = true; hintFirst.textContent = '';
    buildTiles(q);

    feedback.textContent = cfg.time > 0 ? '시간 안에 정답을 입력해 보세요!' : '정답을 입력해 보세요';
    feedback.className = 'feedback';
    quizCard.classList.remove('shake', 'correctFlash');

    answerInput.value = '';
    answerInput.disabled = false;
    btnSubmit.disabled = false;
    btnHint1.disabled = false; btnHint2.disabled = false; btnPass.disabled = false;

    if (cfg.time > 0) {
      timeChip.hidden = false; timerBar.hidden = false;
      timeChip.classList.remove('is-low'); timerBar.classList.remove('is-low');
      timeLeft.textContent = cfg.time.toFixed(1);
      timerFill.style.width = '100%';
      startTimer(cfg.time);
    } else {
      timeChip.hidden = true; timerBar.hidden = true;
      timeChip.classList.remove('is-low'); timerBar.classList.remove('is-low');
    }

    try {
      if (window.matchMedia && window.matchMedia('(pointer: fine)').matches) answerInput.focus({ preventScroll: true });
    } catch (e) {}
  }

  /* ------------------------------------------------------------ 타이머 */
  function startTimer(sec) {
    S.timerEnd = performance.now() + sec * 1000;
    S.tickSec = -1;
    S.timerId = setInterval(tickTimer, 100);
  }
  function stopTimer() {
    if (S.timerId) { clearInterval(S.timerId); S.timerId = null; }
  }
  function tickTimer() {
    if (!S.timerId || S.locked) return;
    var total = E.MODES[S.mode].time * 1000;
    var rem = Math.max(0, S.timerEnd - performance.now());
    timeLeft.textContent = (rem / 1000).toFixed(1);
    timerFill.style.width = Math.max(0, Math.min(100, rem / total * 100)).toFixed(1) + '%';
    var low = rem <= 5000;
    timeChip.classList.toggle('is-low', low);
    timerBar.classList.toggle('is-low', low);
    var secLeft = Math.ceil(rem / 1000);
    if (low && rem > 0 && secLeft !== S.tickSec) { S.tickSec = secLeft; AudioFX.tick(); }
    if (rem <= 0) { stopTimer(); timeUp(); }
  }

  /* ------------------------------------------------------------ 타일 공개 */
  function revealAll(word) {
    var letters = E.stripWord(word), k = 0;
    var list = tiles.querySelectorAll('.tile');
    for (var i = 0; i < list.length; i++) {
      list[i].textContent = letters[k++] || '';
      list[i].classList.add('revealed');
    }
  }
  function revealFirst(word) {
    var letters = E.stripWord(word);
    var first = tiles.querySelector('.tile');
    if (first && letters) { first.textContent = letters[0]; first.classList.add('revealed'); }
  }

  /* ------------------------------------------------------------ 입력 판정 */
  function onSubmit(ev) {
    if (ev) ev.preventDefault();
    if (S.locked || S.answered || S.screen !== 'play') return;
    var q = S.questions[S.idx];
    var res = E.judge(answerInput.value, q, S.mode, POOL);
    if (res.ok) onCorrect(res, q);
    else onWrong(res);
  }

  function onWrong(res) {
    AudioFX.wrong();
    feedback.textContent = res.msg;
    feedback.className = 'feedback bad';
    quizCard.classList.remove('shake');
    void quizCard.offsetWidth;
    quizCard.classList.add('shake');
    try { answerInput.focus({ preventScroll: true }); } catch (e) {}
    try { answerInput.select(); } catch (e) {}
  }

  function onCorrect(res, q) {
    S.locked = true; S.answered = true; stopTimer();
    AudioFX.correct();
    var pts = E.scoreQuestion(E.MODES[S.mode].base, S.hintsUsed);
    S.score += pts; S.hits++;
    revealAll(q.w);
    var others = res.alternates || [];
    var msg;
    if (res.alt) msg = '정답! ' + res.word + ' (대표 정답 ' + res.primary + ') +' + pts + '점';
    else if (others.length) msg = '정답! ' + q.w + ' +' + pts + '점 · 다른 정답: ' + others.slice(0, 3).join(', ');
    else msg = '정답! ' + q.w + ' +' + pts + '점';
    feedback.textContent = msg;
    feedback.className = 'feedback ok';
    quizCard.classList.remove('correctFlash');
    void quizCard.offsetWidth;
    quizCard.classList.add('correctFlash');
    S.results.push({ w: q.w, c: q.c, ok: true, alt: !!res.alt, used: res.word, score: pts, passed: false, timeout: false });
    hudScore.textContent = S.score; hudHits.textContent = S.hits;
    lockControls();
    var sess = S.session;
    setTimeout(function () { if (sess === S.session) nextQuestion(); }, 1000);
  }

  function lockControls() {
    answerInput.disabled = true; btnSubmit.disabled = true;
    btnHint1.disabled = true; btnHint2.disabled = true; btnPass.disabled = true;
  }

  function onPass() {
    if (S.locked || S.answered) return;
    S.locked = true; S.answered = true; stopTimer();
    AudioFX.pass();
    var q = S.questions[S.idx];
    revealAll(q.w);
    var acc = E.acceptFor(q, S.mode, POOL);
    var others = acc.alternates;
    feedback.textContent = '패스! 정답은 ' + q.w + (q.spaced ? '' : '') + (others.length ? ' · 다른 정답: ' + others.slice(0, 3).join(', ') : '');
    feedback.className = 'feedback bad';
    S.results.push({ w: q.w, c: q.c, ok: false, alt: false, used: null, score: 0, passed: true, timeout: false });
    lockControls();
    updateDotsNow();
    var sess2 = S.session;
    setTimeout(function () { if (sess2 === S.session) nextQuestion(); }, 1400);
  }

  function timeUp() {
    if (S.locked || S.answered) return;
    S.locked = true; S.answered = true;
    AudioFX.wrong();
    var q = S.questions[S.idx];
    revealAll(q.w);
    var acc = E.acceptFor(q, S.mode, POOL);
    feedback.textContent = '시간 초과! 정답은 ' + q.w + (acc.alternates.length ? ' · 다른 정답: ' + acc.alternates.slice(0, 3).join(', ') : '');
    feedback.className = 'feedback bad';
    timeLeft.textContent = '0.0';
    timerFill.style.width = '0%';
    S.results.push({ w: q.w, c: q.c, ok: false, alt: false, used: null, score: 0, passed: false, timeout: true });
    lockControls();
    updateDotsNow();
    var sess3 = S.session;
    setTimeout(function () { if (sess3 === S.session) nextQuestion(); }, 1500);
  }

  function updateDotsNow() {
    var dots = progDots.querySelectorAll('.pdot');
    for (var i = 0; i < dots.length; i++) {
      dots[i].className = 'pdot' + (i < S.results.length ? (S.results[i].ok ? ' done' : ' miss') : (i === S.idx ? ' cur' : ''));
    }
  }

  function nextQuestion() {
    if (S.screen !== 'play' || resultOverlay.hidden === false) return;
    S.idx++;
    if (S.idx >= S.questions.length) { finish(); return; }
    renderQuestion();
  }

  /* ------------------------------------------------------------ 힌트 */
  function useHint1() {
    if (S.locked || S.answered || S.hint1) return;
    S.hint1 = true; S.hintsUsed++;
    btnHint1.disabled = true;
    var q = S.questions[S.idx], cfg = E.MODES[S.mode];
    var txt = '';
    if (!cfg.showCat) {
      var cat = CATS[q.c] || { emoji: '🏷️' };
      catChip.textContent = cat.emoji + ' ' + q.c;
      catChip.classList.remove('is-hidden');
      txt = '카테고리: ' + cat.emoji + ' ' + q.c + ' · ';
    }
    hintText.textContent = txt + '힌트: ' + q.h;
    hintFirst.hidden = true;
    hintBox.hidden = false;
    if (!S.hint2) feedback.textContent = '힌트 1 사용 (-25점)';
    feedback.className = 'feedback';
  }

  function useHint2() {
    if (S.locked || S.answered || S.hint2) return;
    S.hint2 = true; S.hintsUsed++;
    btnHint2.disabled = true;
    var q = S.questions[S.idx];
    revealFirst(q.w);
    var first = E.stripWord(q.w).charAt(0);
    hintFirst.textContent = '첫 글자: ' + first + ' ' + '＿'.repeat(Math.max(0, q.length - 1)).split('').join(' ');
    hintFirst.hidden = false;
    hintBox.hidden = false;
    if (!S.hint1 && !hintText.textContent) hintText.textContent = '첫 글자를 알려 줬어요';
    if (!S.hint1) feedback.textContent = '첫 글자 공개 (-25점)';
    feedback.className = 'feedback';
  }

  /* ------------------------------------------------------------ 결과 */
  function shareText(rate) {
    var cfg = E.MODES[S.mode];
    if (S.mode === 'daily') {
      var st = S.lastDailyStreak;
      return '📚 초성퀴즈 오늘의 5문제 (' + E.kstDateStr() + ')\n' +
        '점수 ' + S.score + '점 · 정답 ' + S.hits + '/' + S.questions.length + ' (' + rate + '%)' +
        (st > 0 ? ' · 🔥 연속 ' + st + '일' : '') + '\n' + SHARE_URL;
    }
    return '📚 초성퀴즈 [' + cfg.name + '] ' + S.score + '점 · 정답 ' + S.hits + '/' + S.questions.length + ' (' + rate + '%)\n' +
      '초성만 보고 낱말 맞히기! ' + SHARE_URL;
  }

  function finish() {
    stopTimer();
    var total = S.questions.length, hits = S.hits;
    var rate = total ? Math.round(hits / total * 100) : 0;
    var mode = S.mode, cfg = E.MODES[mode], today = E.kstDateStr();
    var prevBest = S.store.best[mode] || 0;
    var newBest = S.score > prevBest;
    if (newBest) S.store.best[mode] = S.score;
    S.store.plays = (S.store.plays || 0) + 1;

    var streakTxt = '';
    if (mode === 'daily') {
      var before = S.store.dailyDone.date === today ? E.effectiveStreak(S.store.daily, today) : 0;
      var already = S.store.dailyDone.date === today;
      if (already) {
        S.lastDailyStreak = E.effectiveStreak(S.store.daily, today);
        S.lastDailyNew = false;
        if (S.score > (S.store.dailyDone.score || 0)) {
          S.store.dailyDone.score = S.score; S.store.dailyDone.correct = hits; S.store.dailyDone.total = total;
        }
        streakTxt = '오늘 이미 도전했어요 · 🔥 연속 ' + S.lastDailyStreak + '일 유지 중';
      } else {
        var ns = E.updateDailyStreak(S.store.daily, today);
        S.store.daily = { lastDate: ns.lastDate, streak: ns.streak };
        S.lastDailyStreak = ns.streak; S.lastDailyNew = true;
        S.store.dailyDone = { date: today, score: S.score, correct: hits, total: total };
        streakTxt = ns.streak > 1 ? '🔥 연속 ' + ns.streak + '일 달성! (어제에 이어 ' + ns.streak + '일째)' : '🔥 연속 1일 시작! 내일 또 이어 가요';
      }
    }
    saveStore();

    var emoji = '💪', title = '다음엔 더 잘할 수 있어요!';
    if (rate === 100) { emoji = '🏆'; title = '만점! 완벽해요'; }
    else if (rate >= 80) { emoji = '🎉'; title = '훌륭해요!'; }
    else if (rate >= 50) { emoji = '😊'; title = '잘했어요!'; }

    $('resEmoji').textContent = emoji;
    $('resTitle').textContent = title;
    $('resSub').textContent = cfg.icon + ' ' + cfg.name + ' · ' + (hits >= 5 ? '정답이 훅훅!' : (hits > 0 ? '한 문제씩 쌓여요' : '힌트를 써 보세요'));
    $('resScore').textContent = S.score;
    $('resCorrect').textContent = hits + '/' + total;
    $('resRate').textContent = rate + '%';
    $('resBest').textContent = S.store.best[mode] + (newBest ? ' 신기록!' : '');
    var rs = $('resStreak');
    if (streakTxt) { rs.textContent = streakTxt; rs.hidden = false; } else { rs.hidden = true; }

    var rl = $('reviewList');
    rl.innerHTML = '';
    S.results.forEach(function (r) {
      var chip = document.createElement('span');
      if (r.ok && r.alt) { chip.className = 'rv-chip alt'; chip.textContent = r.used + ' ✓ (대표 ' + r.w + ')'; }
      else if (r.ok) { chip.className = 'rv-chip'; chip.textContent = r.w + ' ✓'; }
      else { chip.className = 'rv-chip miss'; chip.textContent = r.w + (r.passed ? ' 패스' : ' 시간초과'); }
      rl.appendChild(chip);
    });

    $('btnRetry').textContent = mode === 'daily' ? '한 번 더 풀기' : '다시 하기';
    resultOverlay.hidden = false;
    if (rate >= 50) AudioFX.win(); else AudioFX.lose();

    // 🏆 랭킹 (ranking.js) — chosung-quiz · 한 판 점수
    try {
      if (window.PlayRanking && S.score > 0) {
        PlayRanking.result('chosung-quiz', S.score, { into: document.querySelector('#resultOverlay .result-card') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
  }

  function copyShare() {
    var rate = S.questions.length ? Math.round(S.hits / S.questions.length * 100) : 0;
    var txt = shareText(rate);
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
        document.body.appendChild(ta); ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        toast(ok ? '도전장 문구를 복사했어요' : '복사하지 못했어요');
      } catch (e) { toast('복사하지 못했어요'); }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { toast('도전장 문구를 복사했어요'); }, fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }

  /* ------------------------------------------------------------ 이벤트 */
  document.querySelectorAll('.mode-btn').forEach(function (b) {
    b.addEventListener('click', function () { startMode(b.getAttribute('data-mode')); });
  });
  answerForm.addEventListener('submit', onSubmit);
  btnHint1.addEventListener('click', useHint1);
  btnHint2.addEventListener('click', useHint2);
  btnPass.addEventListener('click', onPass);
  $('btnQuit').addEventListener('click', function () { S.session++; stopTimer(); resultOverlay.hidden = true; showScreen('home'); });
  $('btnShare').addEventListener('click', copyShare);
  $('btnRetry').addEventListener('click', function () { resultOverlay.hidden = true; startMode(S.mode); });
  $('btnHome').addEventListener('click', function () { resultOverlay.hidden = true; showScreen('home'); });
  ['btnMuteHome', 'btnMutePlay'].forEach(function (id) {
    $(id).addEventListener('click', function () {
      S.store.muted = !S.store.muted;
      saveStore(); updateMuteButtons();
      if (!S.store.muted) AudioFX.tick();
    });
  });
  refreshHome();

  /* QA · 단위 점검용 훅 */
  window.__cq = {
    engine: E, pool: POOL, cats: CATS,
    startMode: startMode,
    submit: function () { onSubmit(); },
    info: function () {
      var q = S.questions[S.idx];
      return {
        screen: S.screen, mode: S.mode, idx: S.idx, total: S.questions.length,
        score: S.score, hits: S.hits, locked: S.locked, answered: S.answered,
        answer: q ? q.w : null, chosung: q ? q.chosung : null, category: q ? q.c : null,
        leading: q ? q.groups.length : 0,
        hintsUsed: S.hintsUsed, hint1: S.hint1, hint2: S.hint2,
        timerRunning: !!S.timerId, overlay: !resultOverlay.hidden,
        results: S.results.slice(), best: Object.assign({}, S.store.best),
        store: JSON.parse(JSON.stringify(S.store))
      };
    }
  };
})();

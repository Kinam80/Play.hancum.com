/* =====================================================================
   색깔·글자 엇박자 — 두뇌 깨우는 색깔 스트룹 훈련 (game.js)
   ---------------------------------------------------------------------
   · 화면 가운데 큰 글자의 '실제 색깔'과 '글자 뜻'이 서로 엇갈린다.
   · 위 규칙 배지가 '색깔'(먹남색)이면 글자의 색깔을,
     '뜻'(보라)이면 글자가 말하는 색을 아래 2×2 색깔 버튼에서 누른다.
   · 모드 3가지
       ① 연습(쉬움)   : 시간 제한 없음 · 10문제 · 규칙은 늘 '색깔'
       ② 실전(보통)   : 45초 · 문제마다 25% 확률로 '뜻' ↔ '색깔' 전환
       ③ 두뇌 도전(빠름): 60초 · 엇갈림 100% · 15초 뒤부터 규칙 전환 잦음
                        · 연속 정답 콤보 보너스(3연속 +1, 5연속 +2, 8연속 +3)
   · 소리: Web Audio API 합성음(정답 맑은 차임 · 오답 낮은 톡 · 10초 미만
     째깍 · 완료 팡파르 · 규칙 전환 알림). 음소거는 이 기기에 저장.
   · 기록: localStorage 'cs.save.v1' — 모드별 최고 기록 + 소리 설정.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  /* ------------------------------ 색 4가지 ------------------------------ */
  var COLORS = [
    { key: 'red',    name: '빨강', hex: '#DC2626' },
    { key: 'blue',   name: '파랑', hex: '#2563EB' },
    { key: 'green',  name: '초록', hex: '#16A34A' },
    { key: 'yellow', name: '노랑', hex: '#CA8A04' }
  ];
  var BY_KEY = {};
  COLORS.forEach(function (c) { BY_KEY[c.key] = c; });
  var KEYS = COLORS.map(function (c) { return c.key; });

  /* ------------------------------ 모드 3가지 ------------------------------ */
  var MODES = {
    practice: {
      key: 'practice', name: '연습', tag: '쉬움', emoji: '🌱',
      ink: '#15803d', soft: '#dcfce7', line: '#bbf7d0',
      timeMs: 0, total: 10, switchRate: 0, switchAfterMs: 0, mismatchRate: 0.8, combo: false,
      desc: '시간 제한 없음 · 10문제'
    },
    normal: {
      key: 'normal', name: '실전', tag: '보통', emoji: '⏱️',
      ink: '#b45309', soft: '#fef3c7', line: '#fde68a',
      timeMs: 45000, total: 0, switchRate: 0.25, switchAfterMs: 0, mismatchRate: 0.75, combo: false,
      desc: '45초 · 가끔 ‘뜻’으로 바뀜'
    },
    hard: {
      key: 'hard', name: '두뇌 도전', tag: '빠름', emoji: '🔥',
      ink: '#be123c', soft: '#ffe4e6', line: '#fecdd3',
      timeMs: 60000, total: 0, switchRate: 0.35, switchAfterMs: 15000, mismatchRate: 1, combo: true,
      desc: '60초 · 100% 엇갈림 · 콤보 점수'
    }
  };
  var MODE_KEYS = ['practice', 'normal', 'hard'];

  var SAVE_KEY = 'cs.save.v1';

  /* ------------------------------ 상태 ------------------------------ */
  var state = {
    screen: 'home',
    mode: 'practice',
    phase: 'idle',        // idle | countdown | ask | feedback | end
    paused: false,
    rule: 'color',        // color = 글자의 색깔 | meaning = 글자의 뜻
    word: null, ink: null, answer: null,
    qNo: 0,
    answered: 0, correct: 0, wrong: 0,
    combo: 0, maxCombo: 0, bonus: 0, score: 0, lastBonus: 0,
    timeLeft: 0, tickAt: 0, qShownAt: 0, lastTickSec: -1,
    rtSum: 0, rtCount: 0, lastRt: 0,
    bag: [], lastAnswer: null, lastWord: null, lastInk: null,
    congruentPlan: [],
    firstSwitchDone: false,
    locked: true,
    save: { sound: true, best: {}, plays: 0 },
    result: null,
    timers: [],
    hudCache: {}
  };

  /* =====================================================================
     저장 (localStorage)
     ===================================================================== */
  function loadSave() {
    try {
      var raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      var o = JSON.parse(raw);
      if (!o || typeof o !== 'object') return;
      state.save = {
        sound: o.sound !== false,
        best: (o.best && typeof o.best === 'object') ? o.best : {},
        plays: o.plays | 0
      };
    } catch (e) { /* 저장을 못 읽어도 게임은 그대로 돌아간다 */ }
  }
  function persist() {
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state.save)); } catch (e) {}
  }

  /* =====================================================================
     소리 — Web Audio API 합성음 (오디오 파일 0개)
     ===================================================================== */
  var AC = null;
  function ensureAudio() {
    if (!state.save.sound) return null;
    try {
      if (!AC) {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return null;
        AC = new Ctor();
      }
      if (AC.state === 'suspended' && AC.resume) AC.resume();
    } catch (e) { AC = null; }
    return AC;
  }
  function tone(freq, when, dur, type, vol, freqEnd) {
    if (!AC || !state.save.sound) return;
    try {
      var t0 = AC.currentTime + (when || 0);
      var o = AC.createOscillator();
      var g = AC.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t0);
      if (freqEnd) o.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t0 + dur);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(vol || 0.11, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.connect(g); g.connect(AC.destination);
      o.start(t0); o.stop(t0 + dur + 0.04);
    } catch (e) {}
  }
  function sfxCorrect() {
    tone(1318.5, 0, 0.13, 'sine', 0.11);
    tone(1568.0, 0.07, 0.17, 'sine', 0.11);
    tone(2093.0, 0.13, 0.2, 'triangle', 0.05);
  }
  function sfxWrong() {
    tone(220, 0, 0.16, 'sine', 0.13, 130);
    tone(180, 0.09, 0.2, 'triangle', 0.06, 110);
  }
  function sfxTick() { tone(1040, 0, 0.045, 'triangle', 0.065); }
  function sfxSwitch() { tone(660, 0, 0.11, 'sine', 0.1); tone(990, 0.1, 0.16, 'sine', 0.1); }
  function sfxCount(go) { tone(go ? 880 : 620, 0, go ? 0.22 : 0.09, 'sine', 0.09); }
  function sfxFanfare() {
    var notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach(function (f, i) { tone(f, i * 0.11, 0.32, i === 4 ? 'triangle' : 'sine', 0.11); });
    tone(1568, 0.58, 0.5, 'sine', 0.07);
  }

  /* =====================================================================
     타이머 관리
     ===================================================================== */
  function schedule(fn, ms) {
    var id = setTimeout(function () {
      var i = state.timers.indexOf(id);
      if (i >= 0) state.timers.splice(i, 1);
      fn();
    }, ms);
    state.timers.push(id);
    return id;
  }
  function clearTimers() {
    state.timers.forEach(function (id) { clearTimeout(id); });
    state.timers = [];
  }

  /* =====================================================================
     화면 전환
     ===================================================================== */
  function showScreen(name) {
    state.screen = name;
    $('screenHome').hidden = name !== 'home';
    $('screenPlay').hidden = name !== 'play';
    $('screenResult').hidden = name !== 'result';
    if (name === 'home') renderModeList();
  }

  /* =====================================================================
     홈 — 모드 카드
     ===================================================================== */
  function bestLine(key) {
    var b = state.save.best[key];
    if (!b) return '아직 기록이 없어요 — 첫 도전!';
    if (key === 'hard') return '최고 점수 ' + b.score + '점 · 최고 ' + (b.maxCombo || 0) + '연속 · 정확도 ' + b.acc + '%';
    if (key === 'practice') return '최고 ' + b.correct + ' / ' + MODES.practice.total + '개 · 정확도 ' + b.acc + '%';
    return '최고 정답 ' + b.correct + '개 · 정확도 ' + b.acc + '%';
  }

  function renderModeList() {
    var host = $('modeList');
    var html = '';
    MODE_KEYS.forEach(function (k) {
      var M = MODES[k];
      html += '<button class="mode-card" type="button" data-mode="' + k + '"'
        + ' style="--mc-ink:' + M.ink + ';--mc-soft:' + M.soft + ';--mc-line:' + M.line + '"'
        + ' aria-label="' + M.name + ' 모드 시작 — ' + M.desc + '">'
        + '<span class="mode-emoji" aria-hidden="true">' + M.emoji + '</span>'
        + '<span class="mode-info">'
        +   '<span class="mode-name-row"><span class="mode-name">' + M.name + '</span><span class="mode-tag">' + M.tag + '</span></span>'
        +   '<span class="mode-desc">' + M.desc + '</span>'
        +   '<span class="mode-best">' + bestLine(k) + '</span>'
        + '</span>'
        + '<span class="mode-go" aria-hidden="true">▶</span>'
        + '</button>';
    });
    host.innerHTML = html;
    Array.prototype.forEach.call(host.querySelectorAll('.mode-card'), function (btn) {
      btn.addEventListener('click', function () {
        ensureAudio();
        startRound(btn.getAttribute('data-mode'));
      });
    });
  }

  /* =====================================================================
     라운드 시작
     ===================================================================== */
  function resetRoundState(M) {
    clearTimers();
    state.phase = 'countdown';
    state.paused = false;
    state.rule = 'color';
    state.word = null; state.ink = null; state.answer = null;
    state.qNo = 0;
    state.answered = 0; state.correct = 0; state.wrong = 0;
    state.combo = 0; state.maxCombo = 0; state.bonus = 0; state.score = 0; state.lastBonus = 0;
    state.timeLeft = M.timeMs || 0;
    state.tickAt = performance.now();
    state.qShownAt = 0;
    state.lastTickSec = -1;
    state.rtSum = 0; state.rtCount = 0; state.lastRt = 0;
    state.bag = [];
    state.lastAnswer = null; state.lastWord = null; state.lastInk = null;
    state.firstSwitchDone = false;
    state.locked = true;
    state.result = null;
    state.hudCache = {};
    // 연습 모드: 10문제 중 2문제는 글자와 색이 같은(일치) 문제로 정확히 섞는다
    state.congruentPlan = [];
    if (M.key === 'practice') {
      var total = M.total;
      var congruentN = Math.round(total * (1 - M.mismatchRate));
      // 첫 문제는 반드시 엇갈린 문제(글자≠색) — 눈으로 바로 스트룹 효과를 느끼게
      state.congruentPlan.push(false);
      for (var i = 1; i < total; i++) state.congruentPlan.push(i <= congruentN);
      for (var j = state.congruentPlan.length - 1; j > 1; j--) {
        var r = 1 + Math.floor(Math.random() * j);
        var t = state.congruentPlan[j]; state.congruentPlan[j] = state.congruentPlan[r]; state.congruentPlan[r] = t;
      }
    }
    // 화면 초기화
    $('wordEl').textContent = '';
    $('wordEl').style.color = '';
    $('wordEl').removeAttribute('data-word');
    $('wordEl').removeAttribute('data-ink');
    $('wordEl').removeAttribute('data-rule');
    $('wordEl').removeAttribute('data-answer');
    $('wordCard').classList.remove('ok', 'bad');
    $('feedback').hidden = true;
    $('switchToast').hidden = true;
    $('pauseOverlay').hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.color-btn'), function (b) {
      b.classList.remove('answer-hint', 'pressed');
    });
    renderRule(false);
    updatePlayHud(true);
  }

  function startRound(modeKey) {
    var M = MODES[modeKey];
    if (!M) return;
    ensureAudio();
    state.mode = modeKey;
    showScreen('play');
    resetRoundState(M);

    if (M.timeMs) {
      // 3 · 2 · 1 · 시작! 짧은 준비
      var cd = $('countDown');
      var seq = ['3', '2', '1', '시작!'];
      var i = 0;
      cd.hidden = false;
      cd.textContent = seq[0];
      cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop');
      sfxCount(false);
      var step = function () {
        i++;
        if (i < seq.length) {
          cd.textContent = seq[i];
          cd.classList.remove('pop'); void cd.offsetWidth; cd.classList.add('pop');
          sfxCount(i === seq.length - 1);
          schedule(step, i === seq.length - 1 ? 480 : 620);
        } else {
          cd.hidden = true;
          nextQuestion();
        }
      };
      schedule(step, 620);
    } else {
      nextQuestion();
    }
  }

  /* =====================================================================
     문제 만들기
     ===================================================================== */
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function drawAnswer() {
    if (!state.bag.length) state.bag = shuffle(KEYS.slice());
    var k = state.bag.pop();
    if (k === state.lastAnswer && state.bag.length) {
      var k2 = state.bag.pop();
      state.bag.push(k);
      k = k2;
    }
    state.lastAnswer = k;
    return k;
  }
  function otherColor(exclude, avoid) {
    var pool = KEYS.filter(function (k) { return k !== exclude; });
    if (avoid && avoid !== exclude) {
      var p2 = pool.filter(function (k) { return k !== avoid; });
      if (p2.length) pool = p2;
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function makeQuestion(M) {
    // 1) 규칙 정하기
    var rule = state.rule;
    var switched = false;
    if (state.qNo > 0 && M.switchRate > 0) {
      var elapsed = M.timeMs ? (M.timeMs - state.timeLeft) : 0;
      if (elapsed >= (M.switchAfterMs || 0)) {
        var forceFirst = M.switchAfterMs > 0 && !state.firstSwitchDone;
        if (forceFirst || Math.random() < M.switchRate) {
          rule = state.rule === 'color' ? 'meaning' : 'color';
          switched = true;
        }
      }
    }
    if (rule === 'meaning') state.firstSwitchDone = true;

    // 2) 정답 색(균형 있게) → 글자·잉크 배치
    var answerKey = drawAnswer();
    var wordKey, inkKey;
    if (rule === 'color') {
      inkKey = answerKey;
      var congruent;
      if (M.key === 'practice') congruent = !!state.congruentPlan[state.qNo];
      else congruent = Math.random() >= M.mismatchRate;   // hard는 mismatchRate 1 → 절대 일치 없음
      wordKey = congruent ? inkKey : otherColor(inkKey, state.lastWord);
    } else {
      wordKey = answerKey;
      inkKey = otherColor(answerKey, state.lastInk);
    }
    state.lastWord = wordKey;
    state.lastInk = inkKey;
    state.rule = rule;

    return { rule: rule, word: wordKey, ink: inkKey, answer: answerKey, switched: switched };
  }

  function nextQuestion() {
    var M = MODES[state.mode];
    if (state.phase === 'end') return;
    if (M.timeMs && state.timeLeft <= 0) { finishRound(); return; }
    if (!M.timeMs && state.answered >= M.total) { finishRound(); return; }

    var q = makeQuestion(M);
    state.qNo = state.answered + 1;
    state.word = q.word; state.ink = q.ink; state.answer = q.answer;

    // 글자 그리기
    var w = $('wordEl');
    w.textContent = BY_KEY[q.word].name;
    w.style.color = BY_KEY[q.ink].hex;
    w.dataset.word = q.word;
    w.dataset.ink = q.ink;
    w.dataset.rule = q.rule;
    w.dataset.answer = q.answer;
    w.classList.remove('pop'); void w.offsetWidth; w.classList.add('pop');

    // 이전 피드백 지우기
    $('wordCard').classList.remove('ok', 'bad');
    $('feedback').hidden = true;
    Array.prototype.forEach.call(document.querySelectorAll('.color-btn'), function (b) {
      b.classList.remove('answer-hint', 'pressed');
    });

    renderRule(q.switched);
    if (q.switched) sfxSwitch();

    state.phase = 'ask';
    state.locked = false;
    var now = performance.now();
    state.qShownAt = now;
    state.tickAt = now;
    if (M.timeMs && state.timeLeft <= 10000 && Math.ceil(state.timeLeft / 1000) !== state.lastTickSec) {
      state.lastTickSec = Math.ceil(state.timeLeft / 1000);
    }
    updatePlayHud(true);
  }

  /* =====================================================================
     규칙 배지
     ===================================================================== */
  function renderRule(switched) {
    var badge = $('ruleBadge'), txt = $('ruleText'), tag = $('rbTag'), toastEl = $('switchToast');
    badge.dataset.rule = state.rule;
    if (state.rule === 'color') {
      txt.innerHTML = '<span class="rb-ico" aria-hidden="true">👁️</span><span>글자의 <b>색깔</b>을 누르세요</span>';
    } else {
      txt.innerHTML = '<span class="rb-ico" aria-hidden="true">💬</span><span>글자의 <b>뜻</b>을 누르세요</span>';
    }
    tag.textContent = '지금 규칙';
    badge.classList.remove('flash');
    toastEl.hidden = true;
    if (switched) {
      void badge.offsetWidth;
      badge.classList.add('flash');
      tag.textContent = '규칙이 바뀌었어요!';
      toastEl.hidden = false;
      toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
      var myQ = state.qNo;
      schedule(function () {
        if (state.qNo === myQ && state.phase === 'ask') {
          badge.classList.remove('flash');
          tag.textContent = '지금 규칙';
          toastEl.hidden = true;
        }
      }, 1650);
    }
  }

  /* =====================================================================
     HUD 갱신
     ===================================================================== */
  function updatePlayHud(force) {
    var M = MODES[state.mode];
    var hm = $('hudMain'), hs = $('hudSub'), fill = $('hudBarFill'), mid = $('hudMid');
    var sp = $('scorePill'), cp = $('comboPill');
    var c = state.hudCache;

    if (M.timeMs) {
      var sec = Math.max(0, Math.ceil(state.timeLeft / 1000));
      if (force || c.sec !== sec || c.mode !== state.mode) {
        c.sec = sec; c.mode = state.mode;
        hm.innerHTML = sec + '<small>초</small>';
      }
      if (force) hs.textContent = M.name + ' · 남은 시간';
      fill.style.width = Math.max(0, Math.min(100, state.timeLeft / M.timeMs * 100)) + '%';
      var warn = state.timeLeft <= 10000;
      fill.classList.toggle('warn', warn);
      mid.classList.toggle('warn', warn);
      sp.hidden = !(state.phase === 'ask' || state.phase === 'feedback');
      var spTxt = M.combo ? ('점수 ' + state.score + '점') : ('✅ 맞힘 ' + state.correct);
      if (force || c.sp !== spTxt) { c.sp = spTxt; sp.textContent = spTxt; }
    } else {
      var no = (state.phase === 'ask' || state.phase === 'feedback') ? Math.max(1, state.qNo) : 1;
      if (force || c.qno !== no || c.mode !== state.mode) {
        c.qno = no; c.mode = state.mode;
        hm.innerHTML = no + '<small> / ' + M.total + '</small>';
      }
      if (force) hs.textContent = M.name + ' · 문제';
      fill.style.width = Math.min(100, (state.answered / M.total * 100)) + '%';
      fill.classList.remove('warn');
      mid.classList.remove('warn');
      sp.hidden = true;
    }

    if (M.combo && state.combo >= 2 && state.phase !== 'end') {
      cp.hidden = false;
      var ct = '🔥 ' + state.combo + '연속!';
      if (cp.textContent !== ct) {
        cp.textContent = ct;
        cp.classList.remove('bump'); void cp.offsetWidth; cp.classList.add('bump');
      }
      cp.classList.toggle('hot', state.combo >= 5);
    } else {
      cp.hidden = true;
    }
  }

  /* =====================================================================
     정답/오답 처리
     ===================================================================== */
  function btnFor(key) {
    return document.querySelector('.color-btn[data-color="' + key + '"]');
  }

  function showFeedback(ok, pickedKey) {
    var M = MODES[state.mode];
    var fb = $('feedback'), card = $('wordCard');
    card.classList.remove('ok', 'bad'); void card.offsetWidth;
    card.classList.add(ok ? 'ok' : 'bad');
    fb.hidden = false;
    fb.classList.remove('ok', 'bad');
    fb.classList.add(ok ? 'ok' : 'bad');
    if (ok) {
      var t = '정답! 👍';
      if (M.combo && state.combo >= 2) t += '  🔥 ' + state.combo + '연속!';
      if (M.combo && state.lastBonus > 0) t += '  +' + (1 + state.lastBonus) + '점';
      fb.textContent = t;
    } else {
      var ans = BY_KEY[state.answer];
      fb.textContent = state.rule === 'meaning'
        ? '아쉬워요! 뜻은 "' + ans.name + '"이에요'
        : '아쉬워요! 이 글자는 "' + ans.name + '"색이에요';
      var hb = btnFor(state.answer);
      if (hb) hb.classList.add('answer-hint');
    }
    var pb = btnFor(pickedKey);
    if (pb) {
      pb.classList.add('pressed');
      schedule(function () { pb.classList.remove('pressed'); }, 170);
    }
  }

  function onAnswer(key) {
    if (state.screen !== 'play' || state.phase !== 'ask' || state.locked || state.paused) return;
    var M = MODES[state.mode];
    if (!BY_KEY[key]) return;

    state.locked = true;
    var now = performance.now();
    if (M.timeMs) state.timeLeft = Math.max(0, state.timeLeft - (now - state.tickAt));
    var rt = Math.max(0, now - state.qShownAt);
    state.rtSum += rt; state.rtCount++; state.lastRt = Math.round(rt);
    state.answered++;
    state.phase = 'feedback';

    var ok = key === state.answer;
    var wait = ok ? 430 : 1250;
    if (ok) {
      state.correct++;
      state.combo++;
      if (state.combo > state.maxCombo) state.maxCombo = state.combo;
      var bonus = 0;
      if (M.combo) {
        if (state.combo >= 8) bonus = 3;
        else if (state.combo >= 5) bonus = 2;
        else if (state.combo >= 3) bonus = 1;
        state.bonus += bonus;
      }
      state.lastBonus = bonus;
      state.score = state.correct + state.bonus;
      sfxCorrect();
    } else {
      state.wrong++;
      state.combo = 0;
      state.lastBonus = 0;
      state.score = state.correct + state.bonus;
      sfxWrong();
    }
    showFeedback(ok, key);
    updatePlayHud(true);
    schedule(function () { if (state.phase === 'feedback') nextQuestion(); }, wait);
  }

  /* =====================================================================
     시간 흐름 (요청 프레임 루프)
     ===================================================================== */
  var lastFrame = performance.now();
  function loop() {
    var now = performance.now();
    lastFrame = now;
    if (state.screen === 'play' && state.phase === 'ask' && !state.paused) {
      var M = MODES[state.mode];
      if (M.timeMs) {
        state.timeLeft = Math.max(0, state.timeLeft - (now - state.tickAt));
        state.tickAt = now;
        var sec = Math.ceil(state.timeLeft / 1000);
        if (state.timeLeft <= 10000 && sec !== state.lastTickSec) {
          state.lastTickSec = sec;
          if (sec > 0) sfxTick();
        }
        updatePlayHud(false);
        if (state.timeLeft <= 0) {
          finishRound();
          requestAnimationFrame(loop);
          return;
        }
      }
    }
    requestAnimationFrame(loop);
  }

  /* =====================================================================
     잠시 쉬기 · 그만하기
     ===================================================================== */
  function pauseGame() {
    if (state.screen !== 'play' || state.paused) return;
    if (state.phase !== 'ask') return;
    var M = MODES[state.mode];
    if (M.timeMs) state.timeLeft = Math.max(0, state.timeLeft - (performance.now() - state.tickAt));
    state.paused = true;
    state.locked = true;
    $('pauseOverlay').hidden = false;
  }
  function resumeGame() {
    if (!state.paused) return;
    state.paused = false;
    $('pauseOverlay').hidden = true;
    if (state.phase === 'ask') {
      state.tickAt = performance.now();
      state.qShownAt = performance.now();   // 쉬는 동안의 시간은 반응속도에 넣지 않는다
      state.locked = false;
    }
  }
  function quitToHome() {
    clearTimers();
    state.paused = false;
    state.phase = 'idle';
    state.locked = true;
    $('pauseOverlay').hidden = true;
    showScreen('home');
  }

  /* =====================================================================
     결과 계산과 저장
     ===================================================================== */
  function brainAgeOf(acc, avgMs) {
    var age = 30 + (100 - acc) * 0.45 + Math.max(0, avgMs / 1000 - 2.5) * 3;
    return Math.max(28, Math.min(68, Math.round(age)));
  }
  function cheerOf(acc) {
    if (acc >= 90) return { emoji: '🌟', title: '어메이징! 빛나는 기억력!', cheer: '글자와 색깔이 헷갈려도 척척! 두뇌가 반짝반짝 젊어졌어요.' };
    if (acc >= 75) return { emoji: '🎉', title: '참 잘했어요!', cheer: '집중력이 아주 좋아요. 오늘 두뇌를 든든하게 깨웠어요.' };
    if (acc >= 55) return { emoji: '👍', title: '잘하고 계세요!', cheer: '한 문제 한 문제가 두뇌에 좋은 운동이에요. 내일 한 번 더 해 볼까요?' };
    return { emoji: '🌱', title: '첫걸음부터 멋져요!', cheer: '오늘도 두뇌를 깨운 것만으로 충분해요. 천천히 하면 더 좋아져요.' };
  }

  function isBetter(modeKey, res, prev) {
    if (!prev) return true;
    var M = MODES[modeKey];
    if (M.combo) {
      if (res.score !== prev.score) return res.score > prev.score;
      return res.correct > (prev.correct || 0);
    }
    if (res.correct !== prev.correct) return res.correct > (prev.correct || 0);
    if (res.acc !== prev.acc) return res.acc > (prev.acc || 0);
    if (prev.avgMs) return res.avgMs < prev.avgMs;
    return true;
  }

  function finishRound() {
    if (state.phase === 'end' || state.screen !== 'play') return;
    state.phase = 'end';
    state.locked = true;
    clearTimers();
    var M = MODES[state.mode];
    var acc = state.answered ? Math.round(state.correct / state.answered * 100) : 0;
    var avgMs = state.rtCount ? Math.round(state.rtSum / state.rtCount) : 0;
    var res = {
      mode: state.mode,
      answered: state.answered,
      correct: state.correct,
      wrong: state.wrong,
      acc: acc,
      avgMs: avgMs,
      score: state.score,
      bonus: state.bonus,
      maxCombo: state.maxCombo,
      brainAge: brainAgeOf(acc, avgMs)
    };
    var prev = state.save.best[state.mode] || null;
    res.prevBest = prev;
    res.isNewBest = isBetter(state.mode, res, prev);
    if (res.isNewBest) {
      state.save.best[state.mode] = {
        score: res.score, correct: res.correct, answered: res.answered, acc: res.acc,
        avgMs: res.avgMs, maxCombo: res.maxCombo, date: Date.now()
      };
    }
    state.save.plays = (state.save.plays || 0) + 1;
    persist();
    res.best = state.save.best[state.mode];
    state.result = res;
    sfxFanfare();
    schedule(function () { showResult(res); }, 620);
  }

  /* =====================================================================
     결과 화면
     ===================================================================== */
  function statCard(label, valueHtml, note, highlight) {
    return '<div class="stat' + (highlight ? ' highlight' : '') + '">'
      + '<div class="s-label">' + label + '</div>'
      + '<div class="s-value">' + valueHtml + '</div>'
      + (note ? '<div class="s-note">' + note + '</div>' : '')
      + '</div>';
  }

  function showResult(r) {
    var M = MODES[r.mode];
    var ch = cheerOf(r.acc);
    $('resEmoji').textContent = ch.emoji;
    $('resTitle').textContent = ch.title;
    $('resMode').textContent = M.name + ' · ' + (M.timeMs ? (M.timeMs / 1000) + '초' : M.total + '문제');
    $('brainAgeNum').textContent = r.brainAge + '세';
    $('resCheer').textContent = ch.cheer;
    $('newRecord').hidden = !r.isNewBest;

    var sec = (r.avgMs / 1000).toFixed(1);
    var html = '';
    if (M.combo) {
      html += statCard('점수', r.score + '<small>점</small>', r.bonus > 0 ? '콤보 보너스 +' + r.bonus + '점' : '연속 정답으로 보너스!', true);
      html += statCard('맞힌 개수', r.correct + '<small>개</small>', '문제 ' + r.answered + '개 중');
      html += statCard('정확도', r.acc + '<small>%</small>', '');
      html += statCard('평균 반응', sec + '<small>초</small>', '');
      html += statCard('최고 연속', r.maxCombo + '<small>연속</small>', '');
      html += statCard('최고 기록', r.best.score + '<small>점</small>', r.isNewBest ? '🏆 새 기록!' : '이 모드 최고', r.isNewBest);
    } else if (r.mode === 'practice') {
      html += statCard('맞힌 개수', r.correct + '<small>개</small>', '문제 ' + r.answered + '개 중', true);
      html += statCard('정확도', r.acc + '<small>%</small>', '');
      html += statCard('평균 반응', sec + '<small>초</small>', '');
      html += statCard('최고 기록', r.best.correct + '<small> / ' + M.total + '개</small>', r.isNewBest ? '🏆 새 기록!' : '이 모드 최고', r.isNewBest);
    } else {
      html += statCard('맞힌 개수', r.correct + '<small>개</small>', '문제 ' + r.answered + '개 중', true);
      html += statCard('정확도', r.acc + '<small>%</small>', '');
      html += statCard('평균 반응', sec + '<small>초</small>', '');
      html += statCard('최고 기록', r.best.correct + '<small>개</small>', r.isNewBest ? '🏆 새 기록!' : '이 모드 최고', r.isNewBest);
    }
    $('stats').innerHTML = html;
    showScreen('result');
  }

  /* =====================================================================
     공유 (클립보드 텍스트)
     ===================================================================== */
  function shareText(r) {
    var M = MODES[r.mode];
    var lines = [];
    lines.push('🧠 색깔·글자 엇박자 — ' + M.name + '(' + M.tag + ')');
    var first = (M.combo ? ('점수 ' + r.score + '점 (정답 ' + r.correct + '개)') : ('정답 ' + r.correct + '개'));
    lines.push(first + ' · 정확도 ' + r.acc + '% · 평균 반응 ' + (r.avgMs / 1000).toFixed(1) + '초');
    if (M.combo) lines.push('최고 ' + r.maxCombo + '연속 · 두뇌 나이 ' + r.brainAge + '세');
    else lines.push('두뇌 나이 ' + r.brainAge + '세');
    lines.push('나도 도전해 볼래? https://play.hancum.com/games/color-stroop/');
    return lines.join('\n');
  }
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    t.classList.remove('show'); void t.offsetWidth; t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.hidden = true; }, 2600);
  }
  function legacyCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      toast(ok ? '기록을 복사했어요!\n가족·친구에게 붙여 보내세요' : '공유 문구를 만들지 못했어요. 화면을 찍어 보내 주세요');
    } catch (e) {
      toast('공유 문구를 만들지 못했어요. 화면을 찍어 보내 주세요');
    }
  }
  function copyShare() {
    if (!state.result) return;
    var text = shareText(state.result);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('기록을 복사했어요!\n가족·친구에게 붙여 보내세요');
      }, function () { legacyCopy(text); });
    } else {
      legacyCopy(text);
    }
  }

  /* =====================================================================
     소리 켜기/끄기
     ===================================================================== */
  function renderMute() {
    var on = !!state.save.sound;
    ['btnMuteHome', 'btnMutePlay', 'btnMuteResult'].forEach(function (id) {
      var b = $(id);
      if (!b) return;
      b.textContent = on ? '🔊' : '🔇';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? '소리 끄기' : '소리 켜기');
    });
  }
  function toggleMute() {
    state.save.sound = !state.save.sound;
    persist();
    renderMute();
    if (state.save.sound) { ensureAudio(); sfxTick(); }
  }

  /* =====================================================================
     이벤트 연결
     ===================================================================== */
  function bind() {
    $('btnMuteHome').addEventListener('click', toggleMute);
    $('btnMutePlay').addEventListener('click', toggleMute);
    $('btnMuteResult').addEventListener('click', toggleMute);

    $('btnPause').addEventListener('click', pauseGame);
    $('btnResume').addEventListener('click', resumeGame);
    $('btnQuit').addEventListener('click', quitToHome);

    Array.prototype.forEach.call(document.querySelectorAll('.color-btn'), function (b) {
      b.addEventListener('click', function () { onAnswer(b.getAttribute('data-color')); });
    });

    $('btnRetry').addEventListener('click', function () {
      ensureAudio();
      startRound(state.result ? state.result.mode : state.mode);
    });
    $('btnOtherMode').addEventListener('click', function () { showScreen('home'); });
    $('btnResultHome').addEventListener('click', function () { showScreen('home'); });
    $('btnShare').addEventListener('click', copyShare);

    // 더블탭 확대 방지
    document.addEventListener('dblclick', function (e) { e.preventDefault(); }, { passive: false });
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); });

    // 다른 앱으로 갔다 오면 시간이 흐르지 않도록 자동으로 잠시 쉬기
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && state.screen === 'play' && state.phase === 'ask' && !state.paused) pauseGame();
    });
  }

  /* =====================================================================
     검증용 훅
     ===================================================================== */
  window.__CS = {
    state: function () {
      var M = MODES[state.mode];
      return {
        screen: state.screen, mode: state.mode, phase: state.phase, paused: state.paused,
        rule: state.rule, word: state.word, ink: state.ink, answer: state.answer,
        qNo: state.qNo, answered: state.answered, correct: state.correct, wrong: state.wrong,
        combo: state.combo, maxCombo: state.maxCombo, bonus: state.bonus, score: state.score,
        timeLeft: Math.round(state.timeLeft),
        elapsed: M && M.timeMs ? Math.round(M.timeMs - state.timeLeft) : 0,
        lastRt: state.lastRt || null,
        result: state.result,
        save: state.save,
        audio: !!AC,
        audioState: AC ? AC.state : null
      };
    },
    modes: MODES,
    colors: COLORS
  };

  /* =====================================================================
     시작
     ===================================================================== */
  loadSave();
  renderMute();
  bind();
  renderModeList();
  requestAnimationFrame(loop);
})();

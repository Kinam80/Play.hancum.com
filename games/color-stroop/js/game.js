/* =====================================================================
   색깔·글자 엇박자 v2 — 두뇌 깨우는 색깔 스트룹 훈련 (game.js)
   ---------------------------------------------------------------------
   · 화면 가운데 큰 글자의 '실제 색깔'과 '글자 뜻'이 100% 엇갈린다(전 모드).
   · 위 규칙 배지가 '색깔'(짙은 남색)이면 글자의 색깔을,
     '뜻'(보라)이면 글자가 말하는 색을 아래 2×2 색깔 버튼에서 누른다.
     → 규칙이 '뜻'일 때는 화면 전체가 연보라 테마 + 굵은 보라 카드 테두리 +
       '💬 뜻! — 글자를 읽으세요' 알약, '색깔'일 때는 크림 테마 + 남색 배지.
   · 모드 3가지 (v2 난이도 상향)
       ① 연습(쉬움)    : 시간 없음 · 12문제 · 100% 엇갈림
                        · 9~12번은 '뜻'↔'색깔' 전환 맛보기 (C→M→M→C)
       ② 실전(보통)    : 45초 · 100% 엇갈림 · 문제당 3.5초 게이지(초과 = 자동 오답)
                        · 규칙 전환 2~3문제마다, 첫 전환은 3~4문제 안에 반드시
       ③ 두뇌 도전(빠름): 60초 · 100% 엇갈림 · 문제당 2.5초 게이지
                        · 첫 전환 3문제 이내 → 이후 1~2문제마다 전환(전환 확률 0.57 + 2문제 넘기면 강제)
                        · 2문제마다 또는 규칙 전환 시마다 4색 버튼 자리 섞임(바운스 애니메이션)
                        · 오답·시간 초과 시 남은 시간 -2초 (빨간 플래시 + 흔들림)
                        · 연속 정답 콤보 보너스(3연속 +1, 5연속 +2, 8연속 +3)
   · 소리: Web Audio API 합성음(정답 맑은 차임 · 오답 낮은 톡 · 시간 초과 ·
     규칙 전환 2음 징글(뜻=올라가는 징글, 색깔=내려가는 징글) · 버튼 섞임 ·
     10초 미만 째깍 · 완료 팡파르). 음소거는 이 기기에 저장.
   · 기록: localStorage 'cs.save.v2' — 모드별 최고 기록 + 소리 설정.
   ===================================================================== */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  /* ------------------------------ 색 4가지 ------------------------------ */
  /* hex = 문제 글자 잉크색(흰 카드 위에서 쨍하게), 노랑은 외곽선과 함께 쓴다 */
  var COLORS = [
    { key: 'red',    name: '빨강', hex: '#EF233C' },
    { key: 'blue',   name: '파랑', hex: '#1D63FF' },
    { key: 'green',  name: '초록', hex: '#10B956' },
    { key: 'yellow', name: '노랑', hex: '#FFE000' }
  ];
  var BY_KEY = {};
  COLORS.forEach(function (c) { BY_KEY[c.key] = c; });
  var KEYS = COLORS.map(function (c) { return c.key; });
  var DEFAULT_ORDER = ['red', 'blue', 'green', 'yellow'];

  /* ------------------------------ 모드 3가지 ------------------------------ */
  var MODES = {
    practice: {
      key: 'practice', name: '연습', tag: '쉬움', emoji: '🌱',
      ink: '#15803d', soft: '#dcfce7', line: '#bbf7d0',
      timeMs: 0, total: 12, qLimitMs: 0, mismatchRate: 1,
      combo: false, shufflePad: false, switchMode: 'plan', penaltyMs: 0,
      desc: '시간 없음 · 12문제 · 100% 엇갈림',
      tip: '9~12번 ‘뜻’ 규칙 전환 맛보기'
    },
    normal: {
      key: 'normal', name: '실전', tag: '보통', emoji: '⏱️',
      ink: '#b45309', soft: '#fef3c7', line: '#fde68a',
      timeMs: 45000, total: 0, qLimitMs: 3500, mismatchRate: 1,
      combo: false, shufflePad: false, switchMode: 'normal', penaltyMs: 0,
      desc: '45초 · 문제당 3.5초 · 100% 엇갈림',
      tip: '2~3문제마다 ‘뜻’ ↔ ‘색깔’ 전환'
    },
    hard: {
      key: 'hard', name: '두뇌 도전', tag: '빠름', emoji: '🔥',
      ink: '#be123c', soft: '#ffe4e6', line: '#fecdd3',
      timeMs: 60000, total: 0, qLimitMs: 2500, mismatchRate: 1,
      combo: true, shufflePad: true, switchMode: 'hard', penaltyMs: 2000, switchRate: 0.57,
      desc: '60초 · 문제당 2.5초 · 100% 엇갈림',
      tip: '1~2문제마다 전환 · 버튼 자리 섞임 · 오답 -2초'
    }
  };
  var MODE_KEYS = ['practice', 'normal', 'hard'];
  /* 연습 모드 규칙 계획: 1~9번 색깔, 10~11번 뜻, 12번 색깔 (후반 4문제에 뜻↔색깔 전환 맛보기) */
  var PRACTICE_RULE_PLAN = ['color', 'color', 'color', 'color', 'color', 'color', 'color', 'color', 'color',
    'meaning', 'meaning', 'color'];

  var SAVE_KEY = 'cs.save.v2';

  /* ------------------------------ 상태 ------------------------------ */
  var state = {
    screen: 'home',
    mode: 'practice',
    phase: 'idle',        // idle | countdown | ask | feedback | end
    paused: false,
    rule: 'color',        // color = 글자의 색깔 | meaning = 글자의 뜻
    word: null, ink: null, answer: null,
    qNo: 0,
    answered: 0, correct: 0, wrong: 0, timeouts: 0,
    combo: 0, maxCombo: 0, bonus: 0, score: 0, lastBonus: 0,
    timeLeft: 0, tickAt: 0, qShownAt: 0, lastTickSec: -1,
    qLeftMs: 0,
    rtSum: 0, rtCount: 0, lastRt: 0,
    bag: [], lastAnswer: null, lastWord: null, lastInk: null,
    locked: true,
    save: { sound: true, best: {}, plays: 0 },
    result: null,
    timers: [],
    hudCache: {},
    // v2 규칙 전환 · 버튼 섞임 기록
    switchPlanQ: 0, firstSwitchQ: 0, lastSwitchQ: 0, switchCount: 0, switchLog: [],
    padOrder: DEFAULT_ORDER.slice(), lastShuffleQ: 0, shuffleLog: [],
    penaltyTotal: 0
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
  function sfxTimeout() {
    tone(300, 0, 0.16, 'square', 0.06, 180);
    tone(200, 0.15, 0.24, 'triangle', 0.09, 110);
  }
  function sfxTick() { tone(1040, 0, 0.045, 'triangle', 0.065); }
  /* 규칙 전환 2음 징글 — 뜻(보라)=낮은음→높은음(올라감), 색깔(남색)=높은음→낮은음(내려감) */
  function sfxSwitch(toRule) {
    if (toRule === 'meaning') {
      tone(523.25, 0, 0.3, 'triangle', 0.15);
      tone(783.99, 0.15, 0.46, 'triangle', 0.16);
      tone(1567.98, 0.15, 0.34, 'sine', 0.05);
    } else {
      tone(783.99, 0, 0.28, 'triangle', 0.15);
      tone(587.33, 0.15, 0.46, 'triangle', 0.16);
      tone(1174.66, 0.15, 0.3, 'sine', 0.05);
    }
  }
  /* 버튼 자리 섞임 — 짧은 두 번의 톡톡 */
  function sfxShuffle() { tone(880, 0, 0.05, 'triangle', 0.05); tone(660, 0.06, 0.06, 'triangle', 0.05); }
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
    if (name === 'home') { setTheme('color'); renderModeList(); }
  }
  function setTheme(rule) {
    $('app').dataset.rule = rule;
    document.body.dataset.rule = rule;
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
        + '<span class="mode-head">'
        +   '<span class="mode-emoji" aria-hidden="true">' + M.emoji + '</span>'
        +   '<span class="mode-name-row"><span class="mode-name">' + M.name + '</span><span class="mode-tag">' + M.tag + '</span></span>'
        +   '<span class="mode-go" aria-hidden="true">▶</span>'
        + '</span>'
        + '<span class="mode-desc">' + M.desc + '</span>'
        + '<span class="mode-tip">' + M.tip + '</span>'
        + '<span class="mode-best">' + bestLine(k) + '</span>'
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
     버튼 위치(2×2) — 두뇌 도전에서 섞는다
     ===================================================================== */
  function applyPadOrder(order, animate) {
    var pad = $('pad');
    var btns = {};
    Array.prototype.forEach.call(pad.querySelectorAll('.color-btn'), function (b) { btns[b.dataset.color] = b; });
    var first = {};
    if (animate) {
      Array.prototype.forEach.call(pad.querySelectorAll('.color-btn'), function (b) {
        first[b.dataset.color] = b.getBoundingClientRect();
      });
    }
    order.forEach(function (k) { if (btns[k]) pad.appendChild(btns[k]); });
    if (animate) {
      order.forEach(function (k) {
        var b = btns[k]; var f = first[k];
        if (!b || !f) return;
        var l = b.getBoundingClientRect();
        var dx = f.left - l.left, dy = f.top - l.top;
        if ((dx || dy) && b.animate) {
          try {
            b.animate([
              { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.86)' },
              { transform: 'translate(0px,0px) scale(1.06)', offset: 0.62 },
              { transform: 'translate(0px,0px) scale(1)' }
            ], { duration: 380, easing: 'cubic-bezier(.3,1.5,.5,1)' });
          } catch (e) {}
        }
      });
      pad.classList.remove('shuffling'); void pad.offsetWidth; pad.classList.add('shuffling');
      schedule(function () { pad.classList.remove('shuffling'); }, 430);
    }
  }
  function shufflePad(qn) {
    var cur = state.padOrder.slice();
    var next = cur.slice();
    for (var tries = 0; tries < 16; tries++) {
      shuffle(next);
      var diff = 0;
      for (var i = 0; i < 4; i++) if (next[i] !== cur[i]) diff++;
      if (diff >= 3) break;
    }
    state.padOrder = next.slice();
    state.lastShuffleQ = qn;
    state.shuffleLog.push({ qNo: qn, order: next.slice() });
    applyPadOrder(next, true);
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
    state.answered = 0; state.correct = 0; state.wrong = 0; state.timeouts = 0;
    state.combo = 0; state.maxCombo = 0; state.bonus = 0; state.score = 0; state.lastBonus = 0;
    state.timeLeft = M.timeMs || 0;
    state.tickAt = performance.now();
    state.qShownAt = 0;
    state.qLeftMs = 0;
    state.lastTickSec = -1;
    state.rtSum = 0; state.rtCount = 0; state.lastRt = 0;
    state.bag = [];
    state.lastAnswer = null; state.lastWord = null; state.lastInk = null;
    state.switchPlanQ = 0; state.firstSwitchQ = 0; state.lastSwitchQ = 0;
    state.switchCount = 0; state.switchLog = [];
    state.padOrder = DEFAULT_ORDER.slice();
    state.lastShuffleQ = 0; state.shuffleLog = [];
    state.penaltyTotal = 0;
    state.locked = true;
    state.result = null;
    state.hudCache = {};

    // 화면 초기화
    setTheme('color');
    $('wordEl').textContent = '';
    $('wordEl').style.color = '';
    $('wordEl').removeAttribute('data-word');
    $('wordEl').removeAttribute('data-ink');
    $('wordEl').removeAttribute('data-rule');
    $('wordEl').removeAttribute('data-answer');
    var card = $('wordCard');
    card.classList.remove('ok', 'bad', 'penalty', 'flip', 'flip-color', 'flip-meaning');
    $('feedback').hidden = true;
    $('pauseOverlay').hidden = true;
    $('ruleStamp').hidden = true;
    $('meaningMark').hidden = true;
    $('redFlash').classList.remove('show');
    $('ringFlash').classList.remove('show', 'meaning', 'color');
    $('timePenalty').hidden = true;
    $('qTimer').hidden = true;
    $('pad').classList.remove('shuffling');
    applyPadOrder(DEFAULT_ORDER, false);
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

  /* 규칙 정하기 (qn = 이번 문제 번호, 1부터) */
  function decideRule(M, qn) {
    if (M.switchMode === 'plan') {
      var r = PRACTICE_RULE_PLAN[qn - 1] || 'color';
      return { rule: r, switched: qn > 1 && r !== state.rule };
    }
    if (qn === 1) return { rule: 'color', switched: false };

    if (M.switchMode === 'normal') {
      // 첫 전환은 3~4문제 안에 반드시, 그 뒤 2~3문제마다 (약 40%)
      if (!state.switchPlanQ) state.switchPlanQ = 3 + (Math.random() < 0.5 ? 0 : 1);
      if (qn >= state.switchPlanQ) {
        var nr = state.rule === 'color' ? 'meaning' : 'color';
        state.switchPlanQ = qn + (Math.random() < 0.5 ? 2 : 3);
        return { rule: nr, switched: true };
      }
      return { rule: state.rule, switched: false };
    }

    if (M.switchMode === 'hard') {
      // 첫 전환 2~3문제째, 이후 1문제 뒤 확률 0.57로 전환 · 2문제를 넘기면 강제 전환
      if (!state.switchPlanQ) state.switchPlanQ = 2 + (Math.random() < 0.5 ? 0 : 1);
      var doSwitch = false;
      if (state.switchCount === 0) {
        doSwitch = qn >= state.switchPlanQ;
      } else {
        var gap = qn - state.lastSwitchQ;
        if (gap >= 2) doSwitch = true;
        else if (gap === 1 && Math.random() < M.switchRate) doSwitch = true;
      }
      if (doSwitch) return { rule: state.rule === 'color' ? 'meaning' : 'color', switched: true };
      return { rule: state.rule, switched: false };
    }
    return { rule: 'color', switched: false };
  }

  function makeQuestion(M, qn) {
    var dr = decideRule(M, qn);
    var rule = dr.rule;
    var answerKey = drawAnswer();
    var wordKey, inkKey;
    if (rule === 'color') {
      inkKey = answerKey;
      wordKey = otherColor(inkKey, state.lastWord);       // 전 모드 100% 엇갈림 (글자≠색)
    } else {
      wordKey = answerKey;
      inkKey = otherColor(answerKey, state.lastInk);      // 뜻 규칙도 100% 엇갈림
    }
    state.lastWord = wordKey;
    state.lastInk = inkKey;
    var prevRule = state.rule;
    state.rule = rule;
    if (dr.switched) {
      state.switchCount++;
      if (state.switchCount === 1) state.firstSwitchQ = qn;
      state.lastSwitchQ = qn;
      state.switchLog.push({ qNo: qn, from: prevRule, to: rule });
    }
    return { rule: rule, word: wordKey, ink: inkKey, answer: answerKey, switched: dr.switched };
  }

  function nextQuestion() {
    var M = MODES[state.mode];
    if (state.phase === 'end') return;
    if (M.timeMs && state.timeLeft <= 0) { finishRound(); return; }
    if (!M.timeMs && state.answered >= M.total) { finishRound(); return; }

    var qn = state.answered + 1;
    var q = makeQuestion(M, qn);
    state.qNo = qn;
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

    // 문제별 제한시간 게이지 초기화
    state.qLeftMs = M.qLimitMs || 0;
    $('qTimer').hidden = !M.qLimitMs;
    updateQTimer(true);

    // 두뇌 도전: 2문제마다 또는 규칙이 바뀔 때마다 버튼 자리 섞기
    if (M.shufflePad && (q.switched || (qn - state.lastShuffleQ >= 2))) {
      shufflePad(qn);
      if (!q.switched) sfxShuffle();
    }

    // 이전 피드백 지우기
    var card = $('wordCard');
    card.classList.remove('ok', 'bad', 'penalty');
    $('feedback').hidden = true;
    $('timePenalty').hidden = true;
    $('redFlash').classList.remove('show');
    Array.prototype.forEach.call(document.querySelectorAll('.color-btn'), function (b) {
      b.classList.remove('answer-hint', 'pressed');
    });

    renderRule(q.switched);
    if (q.switched) sfxSwitch(q.rule);

    state.phase = 'ask';
    state.locked = false;
    state.qShownAt = performance.now();
    updatePlayHud(true);
  }

  /* =====================================================================
     규칙 배지 · 테마 · 전환 연출
     ===================================================================== */
  function renderRule(switched) {
    var badge = $('ruleBadge'), tag = $('rbTag'), ico = $('rbIco'), wordEl = $('rbWord'), sub = $('rbSub');
    var isMeaning = state.rule === 'meaning';
    badge.dataset.rule = state.rule;
    setTheme(state.rule);
    ico.textContent = isMeaning ? '💬' : '🎨';
    wordEl.textContent = isMeaning ? '뜻!' : '색깔!';
    sub.innerHTML = isMeaning ? '글자가 <b>말하는 색</b>을 누르세요' : '글자의 <b>색깔</b>을 누르세요';
    tag.textContent = '지금 규칙';

    var mark = $('meaningMark');
    mark.hidden = !isMeaning;

    var card = $('wordCard');
    var stamp = $('ruleStamp');
    var ring = $('ringFlash');
    badge.classList.remove('flash');
    card.classList.remove('flip', 'flip-color', 'flip-meaning');
    ring.classList.remove('show', 'meaning', 'color');
    stamp.hidden = true;

    if (switched) {
      void badge.offsetWidth;
      badge.classList.add('flash');
      tag.textContent = '규칙이 바뀌었어요!';
      // 큰 도장 배지 쾅!
      stamp.textContent = isMeaning ? '💬 뜻!' : '🎨 색깔!';
      stamp.className = 'rule-stamp pop ' + (isMeaning ? 'meaning' : 'color');
      stamp.hidden = false;
      mark.hidden = true;
      // 카드 3D 플립 + 굵은 컬러 링 플래시
      card.classList.add('flip', isMeaning ? 'flip-meaning' : 'flip-color');
      ring.classList.add('show', isMeaning ? 'meaning' : 'color');
      var myQ = state.qNo;
      schedule(function () {
        if (state.qNo !== myQ) return;
        stamp.hidden = true;
        if (state.phase !== 'end') {
          badge.classList.remove('flash');
          tag.textContent = '지금 규칙';
          $('meaningMark').hidden = state.rule !== 'meaning';
        }
      }, 580);
    }
  }

  /* =====================================================================
     문제별 제한시간 게이지
     ===================================================================== */
  function updateQTimer(force) {
    var M = MODES[state.mode];
    var el = $('qTimer');
    if (!M.qLimitMs) { el.hidden = true; return; }
    var frac = Math.max(0, Math.min(1, state.qLeftMs / M.qLimitMs));
    $('qTimerFill').style.transform = 'scaleX(' + frac.toFixed(4) + ')';
    var lvl = frac > 0.55 ? 'high' : (frac > 0.28 ? 'mid' : 'low');
    if (force || el.dataset.level !== lvl) el.dataset.level = lvl;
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
     정답/오답/시간 초과 처리
     ===================================================================== */
  function btnFor(key) {
    return document.querySelector('.color-btn[data-color="' + key + '"]');
  }

  function showFeedback(ok, pickedKey) {
    var M = MODES[state.mode];
    var fb = $('feedback'), card = $('wordCard');
    card.classList.remove('ok', 'bad', 'penalty'); void card.offsetWidth;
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

  /* 두뇌 도전 전용: 남은 시간 -2초 (빨간 플래시 + 흔들림) */
  function applyPenalty(ms) {
    state.timeLeft = Math.max(0, state.timeLeft - ms);
    state.penaltyTotal += ms;
    var card = $('wordCard');
    card.classList.add('penalty');
    var tp = $('timePenalty');
    tp.textContent = '⏱ -' + Math.round(ms / 1000) + '초!';
    tp.hidden = false;
    tp.classList.remove('show'); void tp.offsetWidth; tp.classList.add('show');
    var rf = $('redFlash');
    rf.classList.remove('show'); void rf.offsetWidth; rf.classList.add('show');
    updatePlayHud(true);
  }

  function onAnswer(key) {
    if (state.screen !== 'play' || state.phase !== 'ask' || state.locked || state.paused) return;
    var M = MODES[state.mode];
    if (!BY_KEY[key]) return;

    state.locked = true;
    var now = performance.now();
    var rt = Math.max(0, now - state.qShownAt);
    state.rtSum += rt; state.rtCount++; state.lastRt = Math.round(rt);
    state.answered++;
    state.phase = 'feedback';

    var ok = key === state.answer;
    var wait = ok ? 420 : (M.timeMs ? 750 : 1250);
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
    if (!ok && M.penaltyMs) applyPenalty(M.penaltyMs);
    updatePlayHud(true);
    schedule(function () { if (state.phase === 'feedback') nextQuestion(); }, wait);
  }

  /* 문제별 제한시간 초과 → 자동 오답 처리 후 다음 문제 */
  function timeoutQuestion() {
    if (state.phase !== 'ask' || state.locked) return;
    var M = MODES[state.mode];
    state.locked = true;
    state.timeouts++;
    state.answered++;
    state.wrong++;
    state.combo = 0;
    state.lastBonus = 0;
    state.score = state.correct + state.bonus;
    state.phase = 'feedback';
    sfxTimeout();

    var fb = $('feedback'), card = $('wordCard');
    card.classList.remove('ok', 'bad', 'penalty'); void card.offsetWidth;
    card.classList.add('bad');
    fb.hidden = false;
    fb.classList.remove('ok'); fb.classList.add('bad');
    var ans = BY_KEY[state.answer];
    fb.textContent = '시간 초과! ' + (state.rule === 'meaning'
      ? '뜻은 "' + ans.name + '"이에요'
      : '이 글자는 "' + ans.name + '"색이에요');
    var hb = btnFor(state.answer);
    if (hb) hb.classList.add('answer-hint');
    if (M.penaltyMs) applyPenalty(M.penaltyMs);
    updatePlayHud(true);
    schedule(function () { if (state.phase === 'feedback') nextQuestion(); }, 1000);
  }

  /* =====================================================================
     시간 흐름 (요청 프레임 루프)
     — 전체 시간은 문제 풀이·피드백 동안 계속 흐르고(쉬는 동안만 멈춤),
       문제별 제한시간은 '묻는 중'에만 흐른다.
     ===================================================================== */
  var lastFrame = performance.now();
  function loop() {
    var now = performance.now();
    var dt = now - lastFrame;
    lastFrame = now;
    if (state.screen === 'play' && !state.paused &&
        state.phase !== 'end' && state.phase !== 'idle' && state.phase !== 'countdown') {
      var M = MODES[state.mode];
      if (M.timeMs) {
        state.timeLeft = Math.max(0, state.timeLeft - dt);
        var sec = Math.ceil(state.timeLeft / 1000);
        if (state.timeLeft <= 10000 && sec !== state.lastTickSec) {
          state.lastTickSec = sec;
          if (sec > 0) sfxTick();
        }
        updatePlayHud(false);
        if (state.timeLeft <= 0 && state.phase === 'ask') {
          finishRound();
          requestAnimationFrame(loop);
          return;
        }
      }
      if (state.phase === 'ask' && M.qLimitMs) {
        state.qLeftMs = Math.max(0, state.qLeftMs - dt);
        updateQTimer(false);
        if (state.qLeftMs <= 0) timeoutQuestion();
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
    state.paused = true;
    state.locked = true;
    $('pauseOverlay').hidden = false;
  }
  function resumeGame() {
    if (!state.paused) return;
    state.paused = false;
    $('pauseOverlay').hidden = true;
    if (state.phase === 'ask') {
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
    $('pad').classList.remove('shuffling');
    setTheme('color');   // 결과 화면은 항상 크림 테마로 돌아온다
    var M = MODES[state.mode];
    var acc = state.answered ? Math.round(state.correct / state.answered * 100) : 0;
    var avgMs = state.rtCount ? Math.round(state.rtSum / state.rtCount) : 0;
    var res = {
      mode: state.mode,
      answered: state.answered,
      correct: state.correct,
      wrong: state.wrong,
      timeouts: state.timeouts,
      acc: acc,
      avgMs: avgMs,
      score: state.score,
      bonus: state.bonus,
      maxCombo: state.maxCombo,
      brainAge: brainAgeOf(acc, avgMs),
      switches: state.switchCount,
      shuffles: state.shuffleLog.length,
      penaltyMs: state.penaltyTotal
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
      var note1 = r.bonus > 0 ? '콤보 보너스 +' + r.bonus + '점' : '연속 정답으로 보너스!';
      if (r.penaltyMs > 0) note1 = (r.bonus > 0 ? '보너스 +' + r.bonus + '점 · ' : '') + '오답 벌점 -' + Math.round(r.penaltyMs / 1000) + '초';
      html += statCard('점수', r.score + '<small>점</small>', note1, true);
      html += statCard('맞힌 개수', r.correct + '<small>개</small>', '문제 ' + r.answered + '개 중' + (r.timeouts > 0 ? ' · 시간 초과 ' + r.timeouts : ''));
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
      html += statCard('맞힌 개수', r.correct + '<small>개</small>', '문제 ' + r.answered + '개 중' + (r.timeouts > 0 ? ' · 시간 초과 ' + r.timeouts : ''), true);
      html += statCard('정확도', r.acc + '<small>%</small>', '');
      html += statCard('평균 반응', sec + '<small>초</small>', '');
      html += statCard('최고 기록', r.best.correct + '<small>개</small>', r.isNewBest ? '🏆 새 기록!' : '이 모드 최고', r.isNewBest);
    }
    $('stats').innerHTML = html;
    showScreen('result');

    // 🏆 랭킹 (ranking.js) — color-stroop
    try {
      if (window.PlayRanking && r.mode !== 'practice' && r.score > 0) {
        PlayRanking.result('color-stroop', r.score, { before: document.querySelector('#screenResult .res-actions') });
      }
    } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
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
        timeouts: state.timeouts,
        combo: state.combo, maxCombo: state.maxCombo, bonus: state.bonus, score: state.score,
        timeLeft: Math.round(state.timeLeft),
        elapsed: M && M.timeMs ? Math.round(M.timeMs - state.timeLeft) : 0,
        qLeftMs: Math.round(state.qLeftMs), qLimitMs: M ? M.qLimitMs : 0,
        lastRt: state.lastRt || null,
        switchCount: state.switchCount, firstSwitchQ: state.firstSwitchQ, lastSwitchQ: state.lastSwitchQ,
        switchLog: state.switchLog.map(function (s) { return { qNo: s.qNo, from: s.from, to: s.to }; }),
        padOrder: state.padOrder.slice(),
        shuffleLog: state.shuffleLog.map(function (s) { return { qNo: s.qNo, order: s.order.slice() }; }),
        penaltyTotal: state.penaltyTotal,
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
  setTheme('color');
  renderModeList();
  requestAnimationFrame(loop);
})();

/* =====================================================================
   반응속도 테스트 (/games/reaction-test/) — 규칙 엔진 (순수 로직 · DOM 없음)
   ---------------------------------------------------------------------
   · 대기 시간: crypto.getRandomValues 기반 무작위 1500~4500ms
   · 판정 경계: 100ms 미만 = 부정 출발 · 100~2000ms = 유효 · 2000ms 초과 = 제외·재시도
   · Human Benchmark 공개 평균 284ms / 중앙값 273ms 비교
   · 5등급: 번개(<200) · 빠름(200~249) · 평균(250~299) · 보통(300~349) · 여유(350+)
   ===================================================================== */
(function (root) {
  'use strict';

  var HB_AVG = 284, HB_MEDIAN = 273;
  var WAIT_MIN = 1500, WAIT_MAX = 4500;
  var FALSE_MIN = 100;     // 이 값 "미만"은 부정 출발
  var SLOW_MAX = 2000;     // 이 값 "초과"는 이탈 → 평균 제외·재시도
  var GO_TIMEOUT = 2500;   // 초록불 뒤 이 시간까지 입력이 없으면 놓침 → 재시도
  var TRAP_HOLD = 1200;    // 함정 신호를 참아야 하는 시간

  var MODES = {
    basic:     { key: 'basic',     name: '기본 5회',    icon: '🎯', rounds: 5,  traps: false, sub: '5회 측정 → 평균·중앙값·최고·편차' },
    speed:     { key: 'speed',     name: '스피드 3회',  icon: '⚡', rounds: 3,  traps: false, sub: '짧게 3회 · 릴스·모임 내기용' },
    endurance: { key: 'endurance', name: '지구력 10회', icon: '🔥', rounds: 10, traps: false, sub: '10회 집중력 · 회차별 변동 확인' },
    traffic:   { key: 'traffic',   name: '신호등 3색',  icon: '🚦', rounds: 5,  traps: true,  sub: '초록불만 탭! 노랑·파랑 함정은 1.2초 참기' }
  };

  var GRADES = [
    { key: 'lightning', icon: '⚡', name: '번개', desc: '<200ms',      max: 200,       color: '#2f9a63', soft: '#e2f5ea' },
    { key: 'fast',      icon: '🚀', name: '빠름', desc: '200~249ms',   max: 250,       color: '#2f6fd6', soft: '#e4edff' },
    { key: 'avg',       icon: '😊', name: '평균', desc: '250~299ms',   max: 300,       color: '#b07a16', soft: '#fdf1d6' },
    { key: 'slow',      icon: '🐢', name: '보통', desc: '300~349ms',   max: 350,       color: '#c9681a', soft: '#ffeeda' },
    { key: 'cozy',      icon: '☕', name: '여유', desc: '350ms+',      max: Infinity,  color: '#8a5a4a', soft: '#f6e7e1' }
  ];

  var TRAP_COLORS = { yellow: { name: '노랑불', icon: '🟡' }, blue: { name: '파랑불', icon: '🔵' } };

  /* ------------------------------------------------------------ 난수 */
  function defaultRandUint() {
    try {
      if (root.crypto && root.crypto.getRandomValues) {
        var a = new Uint32Array(1);
        root.crypto.getRandomValues(a);
        return a[0];
      }
    } catch (e) {}
    return Math.floor(Math.random() * 4294967296);
  }

  /* crypto 난수(uint32) → 1500~4500ms (양 끝 포함) */
  function waitMs(randUint) {
    var u = typeof randUint === 'function' ? randUint() : defaultRandUint();
    if (typeof u !== 'number' || !isFinite(u)) u = 0;
    u = Math.max(0, Math.min(4294967295, Math.floor(u)));
    var span = WAIT_MAX - WAIT_MIN + 1; // 3001
    var v = WAIT_MIN + Math.floor((u / 4294967296) * span);
    return Math.max(WAIT_MIN, Math.min(WAIT_MAX, v));
  }

  /* 시험용: 0~1 실수 → 1500~4500ms */
  function waitMsFromUnit(r) {
    r = Math.max(0, Math.min(0.999999999, Number(r) || 0));
    return Math.max(WAIT_MIN, Math.min(WAIT_MAX, Math.round(WAIT_MIN + r * (WAIT_MAX - WAIT_MIN))));
  }

  /* ------------------------------------------------------------ 판정 */
  /* 'false' | 'valid' | 'slow' | 'invalid' */
  function classify(ms) {
    if (typeof ms !== 'number' || !isFinite(ms)) return 'invalid';
    if (ms < FALSE_MIN) return 'false';   // 색이 바뀐 뒤 100ms 미만(또는 변경 전) 예측 입력
    if (ms > SLOW_MAX) return 'slow';     // 2000ms 초과 이탈
    return 'valid';
  }

  function isAccepted(ms) { return classify(ms) === 'valid'; }

  /* 함정 신호 판정: tappedAtMs = null(안 누름) 또는 누른 시각(신호 표시 후 경과 ms) */
  function trapResult(tappedAtMs) {
    if (tappedAtMs == null) return { ok: true, why: 'held', msg: '잘 참았어요! 함정 신호를 넘겼어요' };
    if (tappedAtMs < TRAP_HOLD) return { ok: false, why: 'tapped', msg: '함정 신호에 눌렀어요!' };
    return { ok: true, why: 'late', msg: '함정 신호를 넘겼어요' };
  }

  /* ------------------------------------------------------------ 통계 */
  function stats(list) {
    var a = [], i;
    if (list && list.length) {
      for (i = 0; i < list.length; i++) {
        if (typeof list[i] === 'number' && isFinite(list[i])) a.push(list[i]);
      }
    }
    a.sort(function (x, y) { return x - y; });
    var n = a.length;
    if (!n) return { n: 0, mean: null, median: null, best: null, worst: null, stdev: null, spread: null, sorted: [] };
    var sum = 0;
    for (i = 0; i < n; i++) sum += a[i];
    var mean = sum / n;
    var median = n % 2 === 1 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2;
    var v = 0;
    for (i = 0; i < n; i++) v += (a[i] - mean) * (a[i] - mean);
    var stdev = Math.sqrt(v / n);
    return { n: n, mean: mean, median: median, best: a[0], worst: a[n - 1], stdev: stdev, spread: a[n - 1] - a[0], sorted: a };
  }

  function grade(ms) {
    if (typeof ms !== 'number' || !isFinite(ms)) return null;
    for (var i = 0; i < GRADES.length; i++) {
      if (ms < GRADES[i].max) return GRADES[i];
    }
    return GRADES[GRADES.length - 1];
  }

  function compare(ms) {
    if (typeof ms !== 'number' || !isFinite(ms)) return null;
    return {
      avgDiff: ms - HB_AVG,
      medianDiff: ms - HB_MEDIAN,
      fasterThanAvg: ms < HB_AVG,
      fasterThanMedian: ms < HB_MEDIAN,
      absAvgDiff: Math.abs(ms - HB_AVG),
      absMedianDiff: Math.abs(ms - HB_MEDIAN)
    };
  }

  function compareText(ms) {
    var c = compare(ms);
    if (!c) return '';
    if (c.avgDiff < 0) return 'Human Benchmark 평균 284ms보다 ' + Math.round(c.absAvgDiff) + 'ms 빨라요!';
    if (c.avgDiff === 0) return 'Human Benchmark 평균 284ms와 똑같아요!';
    return 'Human Benchmark 평균 284ms보다 ' + Math.round(c.absAvgDiff) + 'ms 느려요';
  }

  /* ------------------------------------------------------------ 신호등 3색 순서 */
  /* rounds(기본 5) 중 60%는 초록불, 나머지는 노랑/파랑 함정. 순서는 무작위로 섞는다. */
  function buildTrafficSequence(randInt, rounds) {
    var rnd = randInt || function (n) { return defaultRandUint() % n; };
    var n = rounds || MODES.traffic.rounds;
    var greens = Math.max(1, Math.round(n * 0.6));
    var seq = [], i;
    for (i = 0; i < greens; i++) seq.push('green');
    for (i = 0; i < n - greens; i++) seq.push(rnd(100) < 55 ? 'yellow' : 'blue');
    for (i = seq.length - 1; i > 0; i--) {
      var j = rnd(i + 1);
      var t = seq[i]; seq[i] = seq[j]; seq[j] = t;
    }
    return seq;
  }

  function countSeq(seq) {
    var c = { green: 0, yellow: 0, blue: 0, traps: 0 };
    for (var i = 0; i < seq.length; i++) {
      if (seq[i] === 'green') c.green++;
      else { c.traps++; if (seq[i] === 'yellow') c.yellow++; else if (seq[i] === 'blue') c.blue++; }
    }
    return c;
  }

  /* ------------------------------------------------------------ 표시 도우미 */
  function fmtMs(ms) { return ms == null ? '—' : Math.round(ms) + 'ms'; }
  function round1(x) { return x == null ? null : Math.round(x * 10) / 10; }

  /* Asia/Seoul 기준 날짜 문자열 YYYY-MM-DD (결과 카드 파일 이름·표시용) */
  function kstDateStr(now) {
    var ms = (now == null ? Date.now() : now) + 9 * 3600 * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  /* 도전장 문구 (결과 화면 · 공유용) */
  function buildShareText(res) {
    var lines = [];
    if (res.mode === 'traffic') {
      lines.push('🚦 반응속도 테스트 [신호등 3색]');
      if (res.avg != null) lines.push('초록불 평균 ' + Math.round(res.avg) + 'ms · 중앙값 ' + Math.round(res.median) + 'ms · 최고 ' + Math.round(res.best) + 'ms');
      lines.push('함정 신호 성공 ' + res.trapOk + '/' + res.trapTotal + (res.grade ? ' · 등급 ' + res.grade.icon + ' ' + res.grade.name : ''));
    } else {
      lines.push('⚡ 반응속도 테스트 [' + res.modeName + ']');
      lines.push('평균 ' + Math.round(res.avg) + 'ms · 중앙값 ' + Math.round(res.median) + 'ms · 최고 ' + Math.round(res.best) + 'ms');
      if (res.grade) lines.push('등급 ' + res.grade.icon + ' ' + res.grade.name + ' (Human Benchmark 평균 284ms)');
    }
    lines.push('너는 몇 ms 나와? https://play.hancum.com/games/reaction-test/');
    return lines.join('\n');
  }

  root.ReactionEngine = {
    HB_AVG: HB_AVG, HB_MEDIAN: HB_MEDIAN,
    WAIT_MIN: WAIT_MIN, WAIT_MAX: WAIT_MAX,
    FALSE_MIN: FALSE_MIN, SLOW_MAX: SLOW_MAX, GO_TIMEOUT: GO_TIMEOUT, TRAP_HOLD: TRAP_HOLD,
    MODES: MODES, GRADES: GRADES, TRAP_COLORS: TRAP_COLORS,
    waitMs: waitMs, waitMsFromUnit: waitMsFromUnit,
    classify: classify, isAccepted: isAccepted, trapResult: trapResult,
    stats: stats, grade: grade, compare: compare, compareText: compareText,
    buildTrafficSequence: buildTrafficSequence, countSeq: countSeq,
    fmtMs: fmtMs, round1: round1, kstDateStr: kstDateStr, buildShareText: buildShareText
  };
})(typeof window !== 'undefined' ? window : this);

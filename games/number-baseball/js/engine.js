/* =====================================================================
   숫자 야구 (/games/number-baseball/) — 규칙 엔진 (순수 로직 · DOM 없음)
   ---------------------------------------------------------------------
   · 비밀 숫자: 0~9 중복 없는 자리수(맨 앞자리 0 허용) — 3자리 720가지 · 4자리 5,040가지
   · 판정: S(스트라이크) = 숫자와 자리가 모두 맞음 · B(볼) = 숫자는 있으나 자리가 틀림 · OUT = 하나도 없음
   · 남은 후보 수: evaluateGuess 와 완전히 같은 로직으로 전체 순열에서 걸러 낸 개수
   · 오늘의 숫자: KST 날짜(YYYY-MM-DD) 문자열을 시드로 고정 → 모두에게 같은 4자리
   ===================================================================== */
(function (root) {
  'use strict';

  var DIGITS_ALL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

  var MODES = {
    three: { key: 'three', name: '3자리', icon: '⚾', digits: 3, tries: 9, timed: 0, daily: false, sub: '0~9 중복 없음 · 9회 도전' },
    four: { key: 'four', name: '4자리', icon: '🎯', digits: 4, tries: 10, timed: 0, daily: false, sub: '4자리 · 10회 안에 정답' },
    daily: { key: 'daily', name: '오늘의 숫자', icon: '📅', digits: 4, tries: 10, timed: 0, daily: true, sub: '날짜 고정 4자리 · 다 같은 문제' },
    timed: { key: 'timed', name: '타임어택 120초', icon: '⏱️', digits: 3, tries: 0, timed: 120, daily: false, sub: '120초 동안 판마다 새 숫자' }
  };

  /* ------------------------------------------------------------ 판정 */
  /* classifyDigit(secret, guess, index) -> 's' | 'b' | 'o' */
  function classifyDigit(secret, guess, i) {
    if (guess[i] === secret[i]) return 's';
    return secret.indexOf(guess[i]) >= 0 ? 'b' : 'o';
  }

  /* evaluateGuess(secret, guess) -> { strikes, balls, outs, out } */
  function evaluateGuess(secret, guess) {
    var s = String(secret), g = String(guess);
    if (s.length !== g.length) return null;
    var strikes = 0, balls = 0, i, mark = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (i = 0; i < s.length; i++) {
      if (g[i] === s[i]) strikes++;
      else mark[+s[i]] = 1;
    }
    for (i = 0; i < g.length; i++) {
      if (g[i] !== s[i] && mark[+g[i]]) { balls++; mark[+g[i]] = 0; }
    }
    return { strikes: strikes, balls: balls, outs: s.length - strikes - balls, out: strikes === 0 && balls === 0 };
  }

  /* validateGuess(guess, digits) -> { ok, reason: '' | 'empty' | 'len' | 'bad' | 'dup' } */
  function validateGuess(guess, digits) {
    var s = guess == null ? '' : String(guess);
    if (!s.length) return { ok: false, reason: 'empty' };
    if (s.length !== digits) return { ok: false, reason: 'len' };
    var seen = {}, i;
    for (i = 0; i < s.length; i++) {
      if (s[i] < '0' || s[i] > '9') return { ok: false, reason: 'bad' };
      if (seen[s[i]]) return { ok: false, reason: 'dup' };
      seen[s[i]] = 1;
    }
    return { ok: true, reason: '' };
  }

  /* ------------------------------------------------------------ 후보 전체 */
  var candCache = {};
  function allCandidates(digits) {
    if (candCache[digits]) return candCache[digits];
    var out = [], cur = [], used = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    (function rec() {
      if (cur.length === digits) { out.push(cur.join('')); return; }
      for (var d = 0; d < 10; d++) {
        if (used[d]) continue;
        used[d] = 1; cur.push(d); rec(); cur.pop(); used[d] = 0;
      }
    })();
    candCache[digits] = out;
    return out;
  }

  function filterCandidates(cands, guess, strikes, balls) {
    var out = [], i, e;
    for (i = 0; i < cands.length; i++) {
      e = evaluateGuess(cands[i], guess);
      if (e.strikes === strikes && e.balls === balls) out.push(cands[i]);
    }
    return out;
  }

  /* history: [{ guess, strikes, balls }] (오래된 순) → 남은 후보 문자열 배열 */
  function remainingCandidates(history, digits) {
    var cands = allCandidates(digits), i, h;
    if (history && history.length) {
      for (i = 0; i < history.length; i++) {
        h = history[i];
        cands = filterCandidates(cands, h.guess, h.strikes, h.balls);
      }
    }
    return cands;
  }

  function countCandidates(history, digits) {
    return remainingCandidates(history, digits).length;
  }

  /* ------------------------------------------------------------ 난수·시드 */
  function seedFromString(str) {
    var h = 1779033703 ^ str.length, i;
    for (i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededInt(seedFn) {
    return function (n) { return Math.floor(seedFn() * n); };
  }

  function defaultRandInt(n) {
    try {
      if (root.crypto && root.crypto.getRandomValues) {
        var limit = Math.floor(4294967296 / n) * n;
        var a = new Uint32Array(1), v;
        do { root.crypto.getRandomValues(a); v = a[0]; } while (v >= limit);
        return v % n;
      }
    } catch (e) {}
    return Math.floor(Math.random() * n);
  }

  /* Fisher-Yates 로 0~9 를 섞어 앞 digits 자리 사용 → 중복 없음 보장 */
  function randomSecret(digits, randInt) {
    var rnd = randInt || defaultRandInt;
    var arr = DIGITS_ALL.slice(), i, j, t;
    for (i = arr.length - 1; i > 0; i--) {
      j = rnd(i + 1);
      t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr.slice(0, digits).join('');
  }

  /* KST(UTC+9) 날짜 YYYY-MM-DD */
  function kstDateStr(nowMs) {
    var ms = (nowMs == null ? Date.now() : nowMs) + 9 * 3600 * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  /* 날짜 문자열 시드 → 모두 같은 4자리 */
  function dailySecret(dateStr, digits) {
    var n = digits || 4;
    var rng = mulberry32(seedFromString('number-baseball:' + String(dateStr)));
    var arr = DIGITS_ALL.slice(), i, j, t;
    for (i = arr.length - 1; i > 0; i--) {
      j = Math.floor(rng() * (i + 1));
      t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr.slice(0, n).join('');
  }

  function newSecret(modeKey, opts) {
    opts = opts || {};
    var def = MODES[modeKey] || MODES.three;
    if (def.daily) return dailySecret(kstDateStr(opts.now), def.digits);
    return randomSecret(def.digits, opts.randInt);
  }

  /* ------------------------------------------------------------ 별점·등급 */
  function starsFor(modeKey, tries, maxTries, solvedCount) {
    if (modeKey === 'timed') {
      var n = solvedCount || 0;
      if (n >= 6) return 3;
      if (n >= 3) return 2;
      if (n >= 1) return 1;
      return 0;
    }
    if (!tries || tries < 1 || tries > maxTries) return 0;
    if (tries <= Math.ceil(maxTries / 3)) return 3;
    if (tries <= Math.ceil(maxTries * 2 / 3)) return 2;
    return 1;
  }

  function titleFor(modeKey, status, stars, solvedCount) {
    if (modeKey === 'timed') {
      if (status !== 'timeup' && status !== 'won') return { title: '아쉬워요!', emoji: '😵' };
      if (stars === 3) return { title: '전설의 야구왕!', emoji: '🏆' };
      if (stars === 2) return { title: '추리 고수!', emoji: '⚡' };
      if (stars === 1) return { title: '워밍업 완료!', emoji: '⚾' };
      return { title: '아쉬워요!', emoji: '😵' };
    }
    if (status !== 'won') return { title: '아쉬워요!', emoji: '😵' };
    if (stars === 3) return { title: '천재 추리왕!', emoji: '🏆' };
    if (stars === 2) return { title: '실력파!', emoji: '⚡' };
    return { title: '해냈어요!', emoji: '🎉' };
  }

  /* ------------------------------------------------------------ 공유 */
  function starText(stars) {
    if (stars >= 3) return '★★★';
    if (stars === 2) return '★★☆';
    if (stars === 1) return '★☆☆';
    return '☆☆☆';
  }

  function shareEmojiRow(secret, guess) {
    var row = '', i, c;
    for (i = 0; i < guess.length; i++) {
      c = classifyDigit(secret, guess, i);
      row += c === 's' ? '🟩' : (c === 'b' ? '🟨' : '⬜');
    }
    return row;
  }

  /* res: { mode, modeName, date, secret, tries, maxTries, stars, status, history, solvedCount, totalTries } */
  function buildShareText(res) {
    var L = [], i, st = starText(res.stars || 0);
    if (res.mode === 'timed') {
      L.push('⏱️ 숫자 야구 [타임어택 120초]');
      L.push('120초 동안 ' + (res.solvedCount || 0) + '판 정답 · 시도 ' + (res.totalTries || 0) + '번 · ' + st);
    } else if (res.mode === 'daily') {
      L.push('📅 숫자 야구 [오늘의 숫자 ' + res.date + ']');
      if (res.status === 'won') L.push(res.tries + '회 만에 정답! · ' + st);
      else L.push(res.maxTries + '회 안에 못 맞혔어요 😵 · ' + st);
      if (res.history && res.status === 'won') {
        for (i = 0; i < res.history.length; i++) L.push(shareEmojiRow(res.secret, res.history[i].guess));
      }
    } else {
      L.push('⚾ 숫자 야구 [' + res.modeName + ']');
      if (res.status === 'won') L.push(res.tries + '회 만에 정답! · ' + st);
      else L.push(res.maxTries + '회 안에 못 맞혔어요 😵 정답은 ' + res.secret + ' · ' + st);
      if (res.history) {
        for (i = 0; i < res.history.length; i++) L.push(shareEmojiRow(res.secret, res.history[i].guess));
      }
    }
    L.push('너도 도전 → https://play.hancum.com/games/number-baseball/');
    return L.join('\n');
  }

  /* 초 → M:SS */
  function fmtClock(sec) {
    var s = Math.max(0, Math.ceil(sec));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  root.NBEngine = {
    DIGITS_ALL: DIGITS_ALL,
    MODES: MODES,
    classifyDigit: classifyDigit,
    evaluateGuess: evaluateGuess,
    validateGuess: validateGuess,
    allCandidates: allCandidates,
    filterCandidates: filterCandidates,
    remainingCandidates: remainingCandidates,
    countCandidates: countCandidates,
    seedFromString: seedFromString,
    mulberry32: mulberry32,
    seededInt: seededInt,
    defaultRandInt: defaultRandInt,
    randomSecret: randomSecret,
    kstDateStr: kstDateStr,
    dailySecret: dailySecret,
    newSecret: newSecret,
    starsFor: starsFor,
    titleFor: titleFor,
    starText: starText,
    shareEmojiRow: shareEmojiRow,
    buildShareText: buildShareText,
    fmtClock: fmtClock
  };
})(typeof window !== 'undefined' ? window : this);

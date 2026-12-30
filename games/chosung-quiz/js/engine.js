/* =====================================================================
   초성퀴즈 (/games/chosung-quiz/) — 규칙 엔진 (순수 로직 · DOM 없음)
   ---------------------------------------------------------------------
   · 한글 초성 추출: 유니코드 한글 음절 영역(0xAC00~0xD7A3) 공식
       index = Math.floor((code - 0xAC00) / 588)  → 19개 자음(쌍자음 포함)
   · 입력 판정: NFC 정규화 → 한글 음절만 남김(띄어쓰기·특수문자 무시)
     → 글자 수 → 초성 → 동일 초성·글자 수 정답 목록 순으로 판정
   · 오늘의 5문제: Asia/Seoul(UTC+9) YYYY-MM-DD 문자열 시드로 모두 같은 문제
   ===================================================================== */
(function (root) {
  'use strict';

  var CHOSUNG = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  var SBASE = 0xAC00, SEND = 0xD7A3, TCOUNT = 28, NCOUNT = 21;

  var MODES = {
    daily:  { key: 'daily',  name: '오늘의 5문제', icon: '📅', count: 5,  time: 0,  showCat: true,  base: 100, sub: '매일 자정 새 문제 · 모두 같은 5문제' },
    easy:   { key: 'easy',   name: '쉬움',        icon: '🌱', count: 10, time: 0,  showCat: true,  base: 100, sub: '친숙한 2~3글자 · 카테고리 공개 · 시간 제한 없음' },
    normal: { key: 'normal', name: '보통',        icon: '⏱️', count: 10, time: 30, showCat: true,  base: 100, sub: '전 카테고리 · 문제당 30초 · 100점' },
    hard:   { key: 'hard',   name: '어려움',      icon: '🔥', count: 10, time: 20, showCat: false, base: 100, sub: '속담·사자성어 포함 · 20초 · 카테고리 숨김' }
  };

  var EASY_CATS = ['음식', '동물', '과일·채소', '물건'];
  var NORMAL_CATS = ['음식', '동물', '과일·채소', '물건', '장소', '직업', '스포츠'];
  var HARD_CATS = NORMAL_CATS.concat(['속담', '사자성어']);
  var SPECIAL_CATS = ['속담', '사자성어'];
  var HINT_PENALTY = 25;

  /* ------------------------------------------------------------ 한글 처리 */
  function nfc(s) { return String(s == null ? '' : s).normalize('NFC'); }

  function isSyllable(code) { return code >= SBASE && code <= SEND; }

  function chosungIndex(ch) {
    var code = ch.charCodeAt(0);
    if (!isSyllable(code)) return -1;
    return Math.floor((code - SBASE) / (NCOUNT * TCOUNT)); // /588
  }

  function chosungOfChar(ch) {
    var i = chosungIndex(ch);
    return i < 0 ? '' : CHOSUNG[i];
  }

  /* 입력에서 한글 음절만 남긴다 — 띄어쓰기·특수문자·숫자·영문 무시 */
  function stripWord(s) {
    var t = nfc(s), out = '';
    for (var i = 0; i < t.length; i++) {
      if (isSyllable(t.charCodeAt(i))) out += t[i];
    }
    return out;
  }

  /* 낱자(ㄱㅂ 같은 자모)만 입력했는지 */
  function hasJamoOnly(s) {
    var t = nfc(s);
    return /[\u3131-\u318E\u1100-\u11FF\uA960-\uA97F\uD7B0-\uD7FF]/.test(t);
  }

  /* 단어 → { chosung:'ㄱㅂ', length:2, groups:[{s:'ㄱㅂ', n:2}], spaced:false } */
  function pattern(word) {
    var w = nfc(word);
    var parts = w.split(/\s+/).filter(Boolean);
    var groups = [], all = '', letters = 0;
    for (var i = 0; i < parts.length; i++) {
      var g = '', n = 0;
      for (var j = 0; j < parts[i].length; j++) {
        var c = chosungOfChar(parts[i][j]);
        if (!c) continue;
        g += c; n++;
      }
      if (n) { groups.push({ s: g, n: n }); all += g; letters += n; }
    }
    return { chosung: all, length: letters, groups: groups, spaced: parts.length > 1 };
  }

  /* 원본 RAW [[단어, 카테고리, 힌트], ...] → 단어 객체 배열 */
  function buildPool(raw) {
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var r = raw[i];
      if (!r || typeof r[0] !== 'string') continue;
      var w = nfc(r[0]).trim();
      var p = pattern(w);
      if (p.length < 2 || p.chosung.length !== p.length) continue;
      out.push({ id: i, w: w, c: r[1], h: r[2] || '', chosung: p.chosung, length: p.length, groups: p.groups, spaced: p.spaced });
    }
    return out;
  }

  function poolForMode(pool, mode) {
    if (mode === 'easy') {
      return pool.filter(function (x) { return EASY_CATS.indexOf(x.c) >= 0 && x.length >= 2 && x.length <= 3; });
    }
    if (mode === 'normal') {
      return pool.filter(function (x) { return NORMAL_CATS.indexOf(x.c) >= 0; });
    }
    if (mode === 'hard' || mode === 'daily') return pool.slice();
    return [];
  }

  /* ------------------------------------------------------------ 난수 · 날짜 */
  function hashStr(str) {
    var h = 2166136261 >>> 0;
    for (var i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function seededShuffle(arr, rand) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function cryptoRandInt(max) {
    if (max <= 0) return 0;
    try {
      if (root.crypto && root.crypto.getRandomValues) {
        var a = new Uint32Array(1);
        root.crypto.getRandomValues(a);
        return a[0] % max;
      }
    } catch (e) {}
    return Math.floor(Math.random() * max);
  }

  /* Asia/Seoul 기준 날짜 문자열 YYYY-MM-DD */
  function kstDateStr(now) {
    var ms = (now == null ? Date.now() : now) + 9 * 3600 * 1000;
    return new Date(ms).toISOString().slice(0, 10);
  }

  function dayDiff(a, b) {
    var pa = Date.parse(a + 'T00:00:00Z'), pb = Date.parse(b + 'T00:00:00Z');
    if (isNaN(pa) || isNaN(pb)) return NaN;
    return Math.round((pb - pa) / 86400000);
  }

  /* 오늘의 5문제: 날짜 시드 → 모두에게 같은 5문제 (초성·글자 수 패턴 중복 없음,
     카테고리 되도록 골고루, 속담·사자성어는 최대 1문제) */
  function pickDaily(pool, dateStr) {
    var rand = mulberry32(hashStr('chosung-daily-v1|' + dateStr));
    var idx = pool.map(function (_, i) { return i; });
    idx = seededShuffle(idx, rand);
    var chosen = [], usedPat = {}, catCount = {}, special = 0;
    for (var pass = 0; pass < 3 && chosen.length < MODES.daily.count; pass++) {
      for (var k = 0; k < idx.length && chosen.length < MODES.daily.count; k++) {
        var w = pool[idx[k]];
        if (chosen.indexOf(w) >= 0) continue;
        var pk = w.chosung + '|' + w.length;
        if (usedPat[pk]) continue;
        var isSp = SPECIAL_CATS.indexOf(w.c) >= 0;
        var cn = catCount[w.c] || 0;
        if (pass === 0 && (cn >= 1 || isSp)) continue;
        if (pass === 1 && (cn >= 2 || (isSp && special >= 1))) continue;
        if (pass === 2 && isSp && special >= 1) continue;
        chosen.push(w); usedPat[pk] = 1; catCount[w.c] = cn + 1; if (isSp) special++;
      }
    }
    return chosen;
  }

  /* 일반 모드 무작위 출제: 같은 초성·글자 수 패턴은 한 판에 한 번만 */
  function pickRandom(pool, mode, count, rng) {
    var rnd = rng || function (n) { return cryptoRandInt(n); };
    var cands = poolForMode(pool, mode), out = [], used = {}, guard = 0;
    var want = count || MODES[mode].count;
    while (out.length < want && guard++ < 4000) {
      var w = cands[rnd(cands.length)];
      var pk = w.chosung + '|' + w.length;
      if (used[pk]) continue;
      used[pk] = 1; out.push(w);
    }
    return out;
  }

  /* ------------------------------------------------------------ 정답 판정 */
  /* 같은 초성·같은 글자 수 정답 인정 범위
     - easy·normal·daily: 카테고리가 보이므로 같은 카테고리 안
     - hard: 카테고리 숨김 → 전체 풀 */
  function acceptFor(q, mode, pool) {
    var scope = mode === 'hard' ? pool : pool.filter(function (x) { return x.c === q.c; });
    var alt = [], seen = {};
    for (var i = 0; i < scope.length; i++) {
      var x = scope[i];
      if (x.chosung !== q.chosung || x.length !== q.length) continue;
      if (x.w === q.w || seen[x.w]) continue;
      seen[x.w] = 1; alt.push(x.w);
    }
    return { primary: q.w, alternates: alt };
  }

  function judge(input, q, mode, pool) {
    var raw = String(input == null ? '' : input);
    var stripped = stripWord(raw);
    if (!stripped) {
      if (hasJamoOnly(raw)) return { ok: false, reason: 'jamo', msg: '완성된 한글 단어로 입력해 주세요 (예: 김밥)' };
      return { ok: false, reason: 'empty', msg: '한글 단어를 입력해 주세요' };
    }
    if (stripped.length !== q.length) return { ok: false, reason: 'length', msg: '글자 수가 달라요' };
    var cs = pattern(stripped).chosung;
    if (cs !== q.chosung) return { ok: false, reason: 'chosung', msg: '초성이 달라요' };
    var acc = acceptFor(q, mode, pool);
    var prim = stripWord(acc.primary);
    var hit = stripped === prim;
    var altHit = false;
    for (var i = 0; i < acc.alternates.length; i++) {
      if (stripWord(acc.alternates[i]) === stripped) { hit = true; altHit = stripped !== prim; break; }
    }
    if (hit) {
      return { ok: true, reason: 'correct', word: stripped, primary: acc.primary, alt: altHit, alternates: acc.alternates, msg: '정답!' };
    }
    return { ok: false, reason: 'again', msg: '다시 생각해 보세요' };
  }

  /* ------------------------------------------------------------ 점수 · 스트릭 */
  function scoreQuestion(base, hintsUsed) {
    return Math.max(0, (base || 100) - HINT_PENALTY * Math.max(0, hintsUsed | 0));
  }

  /* prev {lastDate, streak} + 오늘 날짜 → 새 스트릭 상태 */
  function updateDailyStreak(prev, dateStr) {
    if (!prev || !prev.lastDate) return { lastDate: dateStr, streak: 1, sameDay: false, gap: null, isNew: true };
    if (prev.lastDate === dateStr) return { lastDate: dateStr, streak: Math.max(1, prev.streak || 1), sameDay: true, gap: 0, isNew: false };
    var g = dayDiff(prev.lastDate, dateStr);
    if (g === 1) return { lastDate: dateStr, streak: (prev.streak || 0) + 1, sameDay: false, gap: 1, isNew: true };
    return { lastDate: dateStr, streak: 1, sameDay: false, gap: g, isNew: true };
  }

  /* 화면에 보여 줄 "지금 살아 있는 연속 일수" (오늘 안 했어도 어제 했으면 유지) */
  function effectiveStreak(prev, dateStr) {
    if (!prev || !prev.lastDate) return 0;
    if (prev.lastDate === dateStr) return Math.max(1, prev.streak || 1);
    var g = dayDiff(prev.lastDate, dateStr);
    if (g === 1) return Math.max(1, prev.streak || 1);
    return 0;
  }

  root.ChosungEngine = {
    CHOSUNG: CHOSUNG,
    MODES: MODES,
    EASY_CATS: EASY_CATS,
    NORMAL_CATS: NORMAL_CATS,
    HARD_CATS: HARD_CATS,
    SPECIAL_CATS: SPECIAL_CATS,
    HINT_PENALTY: HINT_PENALTY,
    nfc: nfc,
    chosungIndex: chosungIndex,
    chosungOfChar: chosungOfChar,
    stripWord: stripWord,
    hasJamoOnly: hasJamoOnly,
    pattern: pattern,
    buildPool: buildPool,
    poolForMode: poolForMode,
    hashStr: hashStr,
    mulberry32: mulberry32,
    seededShuffle: seededShuffle,
    kstDateStr: kstDateStr,
    dayDiff: dayDiff,
    pickDaily: pickDaily,
    pickRandom: pickRandom,
    acceptFor: acceptFor,
    judge: judge,
    scoreQuestion: scoreQuestion,
    updateDailyStreak: updateDailyStreak,
    effectiveStreak: effectiveStreak
  };
})(typeof window !== 'undefined' ? window : this);

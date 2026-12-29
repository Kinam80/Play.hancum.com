/* =====================================================================
   한글 워들 규칙 엔진 (/games/k-wordle/js/engine.js) — window.KWordle
   꼬들 규칙 오리지널 구현: 두 글자 한국어 명사를 자모 6칸으로 풀어 6번의 기회
   - 자모 분해(두벌식 키 기준): 겹모음·겹받침은 두 칸으로, 쌍자음(ㄲㄸㅃㅆㅉ)과
     ㅐ·ㅔ·ㅒ·ㅖ는 한 칸 그대로
   - 중복 자모 2단계 판정: 위치 맞춤(초록) 먼저 → 남은 개수만큼 왼쪽부터 노랑 → 나머지 회색
   - 조합 미리보기: 입력 자모 6칸을 두 글자 한글로 조합 (예: ㅎㅏㄱㅅㅐㅇ → 학생)
   ===================================================================== */
(function (global) {
  'use strict';

  var W = {};

  W.CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  W.JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
  W.JONG = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

  /* 겹모음 → 두 자모, 겹받침 → 두 자모 */
  W.MEDIAL_SPLIT = { 'ㅘ': ['ㅗ', 'ㅏ'], 'ㅙ': ['ㅗ', 'ㅐ'], 'ㅚ': ['ㅗ', 'ㅣ'], 'ㅝ': ['ㅜ', 'ㅓ'], 'ㅞ': ['ㅜ', 'ㅔ'], 'ㅟ': ['ㅜ', 'ㅣ'], 'ㅢ': ['ㅡ', 'ㅣ'] };
  W.FINAL_SPLIT = { 'ㄳ': ['ㄱ', 'ㅅ'], 'ㄵ': ['ㄴ', 'ㅈ'], 'ㄶ': ['ㄴ', 'ㅎ'], 'ㄺ': ['ㄹ', 'ㄱ'], 'ㄻ': ['ㄹ', 'ㅁ'], 'ㄼ': ['ㄹ', 'ㅂ'], 'ㄽ': ['ㄹ', 'ㅅ'], 'ㄾ': ['ㄹ', 'ㅌ'], 'ㄿ': ['ㄹ', 'ㅍ'], 'ㅀ': ['ㄹ', 'ㅎ'], 'ㅄ': ['ㅂ', 'ㅅ'] };
  W.MEDIAL_JOIN = { 'ㅗㅏ': 'ㅘ', 'ㅗㅐ': 'ㅙ', 'ㅗㅣ': 'ㅚ', 'ㅜㅓ': 'ㅝ', 'ㅜㅔ': 'ㅞ', 'ㅜㅣ': 'ㅟ', 'ㅡㅣ': 'ㅢ' };
  W.FINAL_JOIN = { 'ㄱㅅ': 'ㄳ', 'ㄴㅈ': 'ㄵ', 'ㄴㅎ': 'ㄶ', 'ㄹㄱ': 'ㄺ', 'ㄹㅁ': 'ㄻ', 'ㄹㅂ': 'ㄼ', 'ㄹㅅ': 'ㄽ', 'ㄹㅌ': 'ㄾ', 'ㄹㅍ': 'ㄿ', 'ㄹㅎ': 'ㅀ', 'ㅂㅅ': 'ㅄ' };

  W.POOL = (typeof window !== 'undefined' && window.KWordleWords) ? window.KWordleWords : [];

  /* ------------------------------------------------------------ 자모 분해 */
  W.decomposeSyllable = function (ch) {
    var code = ch.charCodeAt(0) - 0xAC00;
    if (code < 0 || code > 11171) return [ch];
    var cho = W.CHO[Math.floor(code / 588)];
    var jung = W.JUNG[Math.floor((code % 588) / 28)];
    var jong = W.JONG[code % 28];
    var out = [cho];
    var ms = W.MEDIAL_SPLIT[jung];
    if (ms) out.push(ms[0], ms[1]); else out.push(jung);
    if (jong) {
      var fs = W.FINAL_SPLIT[jong];
      if (fs) out.push(fs[0], fs[1]); else out.push(jong);
    }
    return out;
  };

  W.decompose = function (word) {
    var out = [];
    for (var i = 0; i < word.length; i++) out = out.concat(W.decomposeSyllable(word.charAt(i)));
    return out;
  };

  /* ------------------------------------------------------------ 자모 조합 (미리보기) */
  function joinSyllable(part) {
    if (!part || part.length < 2 || part.length > 4) return null;
    var ci = W.CHO.indexOf(part[0]);
    if (ci < 0) return null;
    var pos = 1;
    var vi = W.JUNG.indexOf(part[pos]);
    if (vi < 0) return null;
    pos++;
    if (pos < part.length) {
      var comp = W.MEDIAL_JOIN[part[pos - 1] + part[pos]];
      if (comp) { vi = W.JUNG.indexOf(comp); pos++; }
    }
    var jong = 0;
    if (pos < part.length) {
      var fi = W.JONG.indexOf(part[pos]);
      if (fi <= 0) return null;
      pos++;
      jong = fi;
      if (pos < part.length) {
        var fcomp = W.FINAL_JOIN[W.JONG[fi] + part[pos]];
        if (!fcomp) return null;
        jong = W.JONG.indexOf(fcomp);
        pos++;
      }
    }
    if (pos !== part.length) return null;
    return String.fromCharCode(0xAC00 + (ci * 21 + vi) * 28 + jong);
  }

  /* 6칸 자모를 두 글자 한글로 조합. 2+4 · 3+3 · 4+2 중 정확한 한 가지 파싱만 인정.
     파싱이 안 되면 앞에서부터 가능한 만큼 이어 붙이고 남은 자모는 그대로 표시. */
  W.compose = function (jamos) {
    jamos = jamos || [];
    if (!jamos.length) return '';
    if (jamos.length === 6) {
      var found = null, count = 0;
      for (var s = 2; s <= 4; s++) {
        var a = joinSyllable(jamos.slice(0, s));
        var b = joinSyllable(jamos.slice(s, 6));
        if (a && b) { found = a + b; count++; }
      }
      if (count === 1) return found;
    }
    var out = '', i = 0;
    while (i < jamos.length) {
      var matched = null;
      for (var len = Math.min(4, jamos.length - i); len >= 2; len--) {
        var syl = joinSyllable(jamos.slice(i, i + len));
        if (syl) { matched = syl; i += len; break; }
      }
      if (matched) out += matched;
      else { out += jamos[i]; i += 1; }
    }
    return out;
  };

  /* ------------------------------------------------------------ 중복 자모 2단계 판정 */
  W.judge = function (answer, guess) {
    var n = answer.length;
    var res = new Array(n);
    var pool = {};
    var i;
    for (i = 0; i < n; i++) {
      if (guess[i] === answer[i]) res[i] = 'correct';
      else { res[i] = 'absent'; pool[answer[i]] = (pool[answer[i]] || 0) + 1; }
    }
    for (i = 0; i < n; i++) {
      if (res[i] === 'correct') continue;
      var j = guess[i];
      if (pool[j] > 0) { res[i] = 'present'; pool[j] -= 1; }
    }
    return res;
  };
  W.isWin = function (result) {
    for (var i = 0; i < result.length; i++) if (result[i] !== 'correct') return false;
    return true;
  };

  /* 키보드 색: 초록 > 노랑 > 회색 우선순위 */
  W.keyboardStatus = function (guesses, results) {
    var rank = { absent: 1, present: 2, correct: 3 };
    var map = {};
    for (var g = 0; g < guesses.length; g++) {
      for (var i = 0; i < guesses[g].length; i++) {
        var j = guesses[g][i], st = results[g][i];
        if (!map[j] || rank[st] > rank[map[j]]) map[j] = st;
      }
    }
    return map;
  };

  /* 어려움(추측 규칙): 이전 줄의 초록은 같은 자리, 노랑은 다음 줄에 반드시 포함 */
  W.hardModeOk = function (prevGuesses, prevResults, guess) {
    for (var g = 0; g < prevResults.length; g++) {
      var r = prevResults[g], gj = prevGuesses[g], i;
      for (i = 0; i < r.length; i++) {
        if (r[i] === 'correct' && guess[i] !== gj[i]) return { ok: false, why: 'pos', i: i, jamo: gj[i] };
      }
      var need = {};
      for (i = 0; i < r.length; i++) if (r[i] === 'present') need[gj[i]] = (need[gj[i]] || 0) + 1;
      for (var j in need) {
        var cnt = 0;
        for (i = 0; i < guess.length; i++) if (guess[i] === j) cnt++;
        if (cnt < need[j]) return { ok: false, why: 'need', jamo: j };
      }
    }
    return { ok: true };
  };

  /* ------------------------------------------------------------ 힌트 (쉬움 모드) — 초성·모음 힌트 */
  W.hintFor = function (word) {
    var parts = [];
    for (var i = 0; i < word.length; i++) {
      var j = W.decomposeSyllable(word.charAt(i));
      parts.push(j[0] + j[1] + '?');
    }
    return parts.join(' · ');
  };

  /* ------------------------------------------------------------ 날짜 시드 (KST) */
  W.kstDateStr = function (d) {
    d = d || new Date();
    var t = new Date(d.getTime() + 9 * 3600 * 1000);
    var y = t.getUTCFullYear();
    var m = ('0' + (t.getUTCMonth() + 1)).slice(-2);
    var dd = ('0' + t.getUTCDate()).slice(-2);
    return y + '-' + m + '-' + dd;
  };
  W.hashSeed = function (str) {
    var h = 1779033703 ^ str.length;
    for (var i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  };
  W.dailyIndex = function (dateStr, len) {
    len = len || W.POOL.length;
    return W.hashSeed('ph-kwordle-daily:' + (dateStr || W.kstDateStr())) % len;
  };
  W.dailyWord = function (dateStr) {
    return W.POOL[W.dailyIndex(dateStr)];
  };

  /* ------------------------------------------------------------ 공유 텍스트 */
  W.EMOJI = {
    normal: { correct: '🟩', present: '🟨', absent: '⬜' },
    contrast: { correct: '🟦', present: '🟧', absent: '⬜' }
  };

  W.shareText = function (opts) {
    var set = opts.contrast ? W.EMOJI.contrast : W.EMOJI.normal;
    var rows = opts.results.map(function (r) {
      return r.map(function (st) { return set[st]; }).join('');
    });
    var head = '🔤 한글 워들 · ' + opts.modeLabel + (opts.date ? ' (' + opts.date + ')' : '');
    var stat = opts.won ? ((opts.tries) + '/6 성공!') : '6/6 아쉽게 실패';
    return head + '\n' + stat + '\n' + rows.join('\n') + '\n👉 https://play.hancum.com/games/k-wordle/';
  };

  global.KWordle = W;
})(typeof window !== 'undefined' ? window : this);

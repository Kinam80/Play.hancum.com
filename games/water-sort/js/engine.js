/* =====================================================================
   COLOR WATER SORT — 규칙
   ---------------------------------------------------------------------
   병 하나에 물감 4칸. 같은 색은 위에서부터 한 덩어리씩 붓는다.
   빈 병이거나 맨 위 색이 같은 병에만 부을 수 있다.
   ===================================================================== */
(function (global) {
  'use strict';

  var CAP = 4;

  function stageData(n) {
    var data = global.WS_STAGES;
    if (!data || !data.stages || !data.stages[n - 1]) return null;
    var s = data.stages[n - 1];
    var bottles = s.b.map(function (str) {
      var arr = [];
      for (var i = 0; i < str.length; i++) arr.push(str.charCodeAt(i) - 97);
      return arr;
    });
    return {
      n: s.n,
      colors: s.c,
      empties: s.e,
      add: (typeof s.a === 'number' ? s.a : 2),
      par: s.p,
      bottles: bottles
    };
  }

  function clone(bottles) {
    return bottles.map(function (b) { return b.slice(); });
  }

  function topRun(b) {
    if (!b.length) return 0;
    var c = b[b.length - 1];
    var n = 1;
    while (n < b.length && b[b.length - 1 - n] === c) n++;
    return n;
  }

  function isComplete(b) {
    if (b.length !== CAP) return false;
    for (var i = 1; i < b.length; i++) if (b[i] !== b[0]) return false;
    return true;
  }

  function isClear(bottles) {
    for (var i = 0; i < bottles.length; i++) {
      var b = bottles[i];
      if (!b.length) continue;
      if (!isComplete(b)) return false;
    }
    return true;
  }

  /* 옮길 수 있으면 붓는 양(1~4), 아니면 0 */
  function canPour(bottles, i, j) {
    if (i === j) return 0;
    var src = bottles[i], dst = bottles[j];
    if (!src || !dst) return 0;
    if (!src.length) return 0;
    if (isComplete(src)) return 0;
    if (dst.length >= CAP) return 0;
    var c = src[src.length - 1];
    if (dst.length && dst[dst.length - 1] !== c) return 0;
    return Math.min(topRun(src), CAP - dst.length);
  }

  function pour(bottles, i, j, count) {
    var next = clone(bottles);
    var src = next[i], dst = next[j];
    var n = count || canPour(bottles, i, j);
    for (var k = 0; k < n; k++) dst.push(src.pop());
    var newlyComplete = [];
    if (isComplete(dst)) newlyComplete.push(j);
    return { bottles: next, count: n, completed: newlyComplete, cleared: isClear(next) };
  }

  function completedBottles(bottles) {
    var out = [];
    for (var i = 0; i < bottles.length; i++) if (isComplete(bottles[i])) out.push(i);
    return out;
  }

  function stars(moves, par) {
    if (moves <= par) return 3;
    if (moves <= par + Math.max(4, Math.round(par * 0.45))) return 2;
    return 1;
  }

  global.WSEngine = {
    CAP: CAP,
    stageData: stageData,
    clone: clone,
    topRun: topRun,
    isComplete: isComplete,
    isClear: isClear,
    canPour: canPour,
    pour: pour,
    completedBottles: completedBottles,
    stars: stars
  };
})(window);

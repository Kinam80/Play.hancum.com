/* =====================================================================
   ARROW PUZZLE — 판 만들기 (gen.js)
   ---------------------------------------------------------------------
   · 스테이지 번호 하나로 언제나 같은 판이 나온다. (씨앗 = 번호)
   · 판은 "거꾸로 놓기"로 만든다.
       - 지금 놓는 화살표의 머리 앞길은 이미 놓인 화살표에게 막히면 안 된다.
       - 반대로, 지금 놓는 화살표가 이미 놓인 화살표의 앞길을 막는 것은 환영.
     이렇게 놓으면 놓인 역순으로 하나씩 빼면 언제나 전부 빠진다.
     → 어떤 판도 100% 풀 수 있다. (빼기는 남을 막지 않으므로 막다른 골목도 없다.)
   · 판 모양은 15×15 손그림 실루엣을 칸 수에 맞춰 다시 샘플링해 쓴다.
   ===================================================================== */
(function (root) {
  'use strict';

  var TOTAL = 100;            /* 모드 하나에 들어 있는 스테이지 수 (이지·노멀·하드·헬 각 100) */

  /* ---------------------------------------------------------- 난수 */
  function makeRng(seed) {
    var t = seed >>> 0;
    return function () {
      t = (t + 0x6D2B79F5) >>> 0;
      var r = Math.imul(t ^ (t >>> 15), 1 | t);
      r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
      return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
    };
  }
  function ri(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }

  /* ---------------------------------------------------------- 모양 그림 (15×15) */
  var ART = {
    square: [
      '.....................',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '.....................'
    ],
    round: [
      '..........#..........',
      '......#########......',
      '....#############....',
      '...###############...',
      '..#################..',
      '..#################..',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '#####################',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '..#################..',
      '..#################..',
      '...###############...',
      '....#############....',
      '......#########......',
      '..........#..........'
    ],
    diamond: [
      '..........#..........',
      '.........###.........',
      '........#####........',
      '.......#######.......',
      '......#########......',
      '.....###########.....',
      '....#############....',
      '...###############...',
      '..#################..',
      '.###################.',
      '#####################',
      '.###################.',
      '..#################..',
      '...###############...',
      '....#############....',
      '.....###########.....',
      '......#########......',
      '.......#######.......',
      '........#####........',
      '.........###.........',
      '..........#..........'
    ],
    hexagon: [
      '.....###########.....',
      '.....###########.....',
      '....#############....',
      '....#############....',
      '...###############...',
      '...###############...',
      '..#################..',
      '..#################..',
      '.###################.',
      '.###################.',
      '#####################',
      '.###################.',
      '.###################.',
      '..#################..',
      '..#################..',
      '...###############...',
      '...###############...',
      '....#############....',
      '....#############....',
      '.....###########.....',
      '.....###########.....'
    ],
    heart: [
      '.....................',
      '....#####...#####....',
      '...#######.#######...',
      '..#################..',
      '..#################..',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '..#################..',
      '..#################..',
      '..#################..',
      '...###############...',
      '...###############...',
      '....#############....',
      '....#############....',
      '.....###########.....',
      '......#########......',
      '.......#######.......',
      '.........###.........',
      '..........#..........'
    ],
    star: [
      '.....................',
      '..........#..........',
      '.........###.........',
      '.........###.........',
      '.........###.........',
      '........#####........',
      '........#####........',
      '.###################.',
      '.###################.',
      '..#################..',
      '...###############...',
      '.....###########.....',
      '......#########......',
      '.....###########.....',
      '.....###########.....',
      '.....###########.....',
      '.....#####.#####.....',
      '.....###.....###.....',
      '....##.........##....',
      '.....................',
      '.....................'
    ],
    star6: [
      '..........#..........',
      '..........#..........',
      '.........###.........',
      '.........###.........',
      '........#####........',
      '..#################..',
      '..#################..',
      '...###############...',
      '...###############...',
      '....#############....',
      '.....###########.....',
      '....#############....',
      '...###############...',
      '...###############...',
      '..#################..',
      '..#################..',
      '........#####........',
      '.........###.........',
      '.........###.........',
      '..........#..........',
      '..........#..........'
    ],
    tree: [
      '..........#..........',
      '.........###.........',
      '........#####........',
      '.......#######.......',
      '......#########......',
      '.....###########.....',
      '.....###########.....',
      '....#############....',
      '....#############....',
      '....#############....',
      '...###############...',
      '..#################..',
      '....#############....',
      '...###############...',
      '..#################..',
      '.###################.',
      '.........###.........',
      '.........###.........',
      '.........###.........',
      '........#####........',
      '........#####........'
    ],
    house: [
      '..........#..........',
      '.........###.........',
      '........#####........',
      '......#########......',
      '.....###########.....',
      '....#############....',
      '...###############...',
      '.###################.',
      '.###################.',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '.....................'
    ],
    cat: [
      '.....................',
      '...##...........##...',
      '...###.........###...',
      '...####.......####...',
      '...#####.....#####...',
      '...######...######...',
      '...###############...',
      '...###############...',
      '...###############...',
      '....#############....',
      '...###############...',
      '...###############...',
      '...###############...',
      '...###############...',
      '...###############...',
      '...###############...',
      '....#############....',
      '.....###########.....',
      '......#########......',
      '........#####........',
      '.....................'
    ],
    rabbit: [
      '.......##...##.......',
      '.......###.###.......',
      '.......###.###.......',
      '.......###.###.......',
      '.......###.###.......',
      '.......###.###.......',
      '.......#######.......',
      '.......#######.......',
      '......#########......',
      '......#########......',
      '.....###########.....',
      '......#########......',
      '......#########......',
      '......#########......',
      '.....###########.....',
      '.....###########.....',
      '.....###########.....',
      '.....###########.....',
      '.....###########.....',
      '......#########......',
      '........#####........'
    ],
    butterfly: [
      '.....................',
      '.....................',
      '...######...######...',
      '..########.########..',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '..#################..',
      '...###############...',
      '.........###.........',
      '.........###.........',
      '.....##..###..##.....',
      '...###############...',
      '...###############...',
      '..#################..',
      '..#################..',
      '...#######.#######...',
      '....#####...#####....',
      '.....................',
      '.....................'
    ],
    flower: [
      '.....................',
      '.........###.........',
      '........#####........',
      '.......#######.......',
      '.......#######.......',
      '........#####........',
      '........#####........',
      '...##....###....##...',
      '..#####..###..#####..',
      '.###################.',
      '.###################.',
      '.###################.',
      '..#####..###..#####..',
      '...##....###....##...',
      '........#####........',
      '........#####........',
      '.......#######.......',
      '.......#######.......',
      '........#####........',
      '.........###.........',
      '.....................'
    ],
    cloud: [
      '.....................',
      '.....................',
      '.....................',
      '.....................',
      '.....................',
      '........##...........',
      '......#########......',
      '.....###########.....',
      '....#############....',
      '....#############....',
      '...###############...',
      '..#################..',
      '.###################.',
      '.###################.',
      '..#################..',
      '..#################..',
      '...###############...',
      '........#####........',
      '.....................',
      '.....................',
      '.....................'
    ],
    crown: [
      '........#####........',
      '.#####..#####..#####.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.######.#####.######.',
      '.###################.',
      '#####################',
      '#####################',
      '#####################',
      '#####################',
      '#####################',
      '#####################',
      '#####################',
      '#####################',
      '#####################',
      '.....................'
    ],
    moon: [
      '.....................',
      '.......######........',
      '.....#####...........',
      '....#####............',
      '...#####.............',
      '..#####..............',
      '..#####..............',
      '.######..............',
      '.#####...............',
      '.#####...............',
      '.#####...............',
      '.######..............',
      '.######..............',
      '.#######.............',
      '..######.............',
      '..########...........',
      '...########..........',
      '....#############....',
      '.....###########.....',
      '.......#######.......',
      '.....................'
    ],
    mushroom: [
      '.....................',
      '.....................',
      '.......#######.......',
      '.....###########.....',
      '...###############...',
      '..#################..',
      '..#################..',
      '.###################.',
      '.###################.',
      '.###################.',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '........#####........',
      '.........###.........'
    ],
    leaf: [
      '.....................',
      '.....................',
      '.....................',
      '.....................',
      '.....................',
      '...........####......',
      '..........#####......',
      '.........######......',
      '........#######......',
      '........#######......',
      '.......#######.......',
      '......#######........',
      '......#######........',
      '......######.........',
      '......#####..........',
      '......####...........',
      '.....................',
      '.....................',
      '.....................',
      '.....................',
      '.....................'
    ],
    apple: [
      '..........#..........',
      '..........##.........',
      '..........#######....',
      '..........#######....',
      '..........######.....',
      '..........##.........',
      '........#####........',
      '.....###########.....',
      '....#############....',
      '...###############...',
      '...###############...',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '..#################..',
      '...###############...',
      '....#############....',
      '.....###########.....',
      '......#########......',
      '.....................'
    ],
    fish: [
      '.....................',
      '.....................',
      '.....................',
      '.....................',
      '....................#',
      '......#####.......###',
      '....#########....####',
      '...###########..#####',
      '..###################',
      '..###################',
      '.####################',
      '..###################',
      '..###################',
      '...###########..#####',
      '....#########....####',
      '......#####.......###',
      '....................#',
      '.....................',
      '.....................',
      '.....................',
      '.....................'
    ]
  };

  var SHAPE_NAME = {
    square: '네모', round: '동그라미', diamond: '다이아', hexagon: '육각형',
    heart: '하트', tree: '나무', house: '집', star: '별', star6: '별',
    cat: '고양이', rabbit: '토끼', butterfly: '나비', apple: '사과',
    fish: '물고기', flower: '꽃', cloud: '구름', crown: '왕관',
    moon: '달', mushroom: '버섯', leaf: '잎사귀'
  };

  /* 15×15 손그림을 원하는 칸 수로 다시 샘플링 (면적 평균) */
  function maskOf(name, w, h) {
    var art = ART[name] || ART.square;
    var SH = art.length, SW = art[0].length;
    var mask = new Uint8Array(w * h);
    var list = [];
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var u0 = x * SW / w, u1 = (x + 1) * SW / w;
        var v0 = y * SH / h, v1 = (y + 1) * SH / h;
        var cover = 0;
        for (var sy = Math.floor(v0); sy < Math.ceil(v1); sy++) {
          for (var sx = Math.floor(u0); sx < Math.ceil(u1); sx++) {
            if (sy < 0 || sx < 0 || sy >= SH || sx >= SW) continue;
            if (art[sy].charAt(sx) !== '#') continue;
            var ow = Math.min(u1, sx + 1) - Math.max(u0, sx);
            var oh = Math.min(v1, sy + 1) - Math.max(v0, sy);
            if (ow > 0 && oh > 0) cover += ow * oh;
          }
        }
        if (cover / ((u1 - u0) * (v1 - v0)) >= 0.40) {
          mask[y * w + x] = 1;
          list.push([x, y]);
        }
      }
    }
    /* 가장 큰 덩어리만 남긴다 (점 하나가 떨어져 나간 칸 정리) */
    var seen = new Uint8Array(w * h);
    var best = null;
    for (var i = 0; i < list.length; i++) {
      var sx0 = list[i][0], sy0 = list[i][1], idx = sy0 * w + sx0;
      if (seen[idx]) continue;
      var q = [idx], comp = [];
      seen[idx] = 1;
      while (q.length) {
        var cur = q.pop();
        comp.push(cur);
        var cx = cur % w, cy = (cur - cx) / w;
        var nb = [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]];
        for (var n = 0; n < 4; n++) {
          var nx = nb[n][0], ny = nb[n][1];
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          var ni = ny * w + nx;
          if (mask[ni] && !seen[ni]) { seen[ni] = 1; q.push(ni); }
        }
      }
      if (!best || comp.length > best.length) best = comp;
    }
    var clean = new Uint8Array(w * h);
    var cleanList = [];
    if (best) {
      for (var b = 0; b < best.length; b++) {
        clean[best[b]] = 1;
        var bx = best[b] % w, by = (best[b] - bx) / w;
        cleanList.push([bx, by]);
      }
    }
    /* 한 칸짜리 꼬랑지는 잘라 낸다 (실루엣이 뾰족하게 튀지 않도록) */
    for (var pass = 0; pass < 2; pass++) {
      var drop = [];
      for (var ci = 0; ci < cleanList.length; ci++) {
        var px = cleanList[ci][0], py = cleanList[ci][1];
        var nb2 = 0;
        if (px > 0 && clean[py * w + px - 1]) nb2++;
        if (px < w - 1 && clean[py * w + px + 1]) nb2++;
        if (py > 0 && clean[(py - 1) * w + px]) nb2++;
        if (py < h - 1 && clean[(py + 1) * w + px]) nb2++;
        if (nb2 <= 1) drop.push(ci);
      }
      if (!drop.length || drop.length === cleanList.length) break;
      for (var di = drop.length - 1; di >= 0; di--) {
        var dp = cleanList[drop[di]];
        clean[dp[1] * w + dp[0]] = 0;
        cleanList.splice(drop[di], 1);
      }
    }
    return { mask: clean, list: cleanList };
  }

  /* ---------------------------------------------------------- 화살표 뼈대 */
  var DIRS = [[1, 0], [0, -1], [-1, 0], [0, 1]];   /* → ↑ ← ↓ */
  function turn(d, s) { return (d + (s > 0 ? 1 : 3)) % 4; }
  function keyOf(x, y) { return x + ',' + y; }

  function buildPath(rng, kind, x0, y0, d0, tier) {
    var cells = [[x0, y0]];
    var x = x0, y = y0, d = d0;
    var segMin = tier.seg[0], segMax = tier.seg[1];
    function step(n) {
      for (var i = 0; i < n; i++) {
        x += DIRS[d][0]; y += DIRS[d][1];
        cells.push([x, y]);
      }
    }
    if (kind === 'straight') {
      step(ri(rng, segMin - 1, segMax - 1));
    } else if (kind === 'L') {
      step(ri(rng, 1, Math.max(1, segMin - 1)));
      d = turn(d, rng() < 0.5 ? 1 : -1);
      step(ri(rng, 1, Math.max(2, segMax - 2)));
    } else if (kind === 'S') {
      step(ri(rng, 1, 2));
      d = turn(d, rng() < 0.5 ? 1 : -1);
      step(ri(rng, 1, 2));
      d = turn(d, rng() < 0.5 ? 1 : -1);
      step(ri(rng, 1, Math.max(1, segMax - 3)));
    } else if (kind === 'U') {
      var s = rng() < 0.5 ? 1 : -1;
      step(ri(rng, 1, 2));
      d = turn(d, s);
      step(ri(rng, 2, 3));
      d = turn(d, s);
      step(ri(rng, 1, Math.max(1, segMax - 5)));
    } else if (kind === 'stair') {
      var side = rng() < 0.5 ? 1 : -1;
      var n = ri(rng, 2, 4);
      for (var k = 0; k < n; k++) {
        step(1);
        d = turn(d, side);
        step(ri(rng, 1, 2));
        if (rng() < 0.55) d = turn(d, -side);
      }
    }
    return { cells: cells, dir: DIRS[d] };
  }

  function rayCells(cells, dir, w, h) {
    var head = cells[cells.length - 1];
    var out = [];
    var x = head[0] + dir[0], y = head[1] + dir[1];
    while (x >= 0 && y >= 0 && x < w && y < h) {
      out.push([x, y]);
      x += dir[0]; y += dir[1];
    }
    return out;
  }

  function freeInBoard(stage, arrowId, occ) {
    var a = stage.arrows[arrowId];
    var head = a.cells[a.cells.length - 1];
    var x = head[0] + a.dir[0], y = head[1] + a.dir[1];
    while (x >= 0 && y >= 0 && x < stage.w && y < stage.h) {
      var v = occ[y * stage.w + x];
      if (v >= 0 && v !== arrowId) return false;
      x += a.dir[0]; y += a.dir[1];
    }
    return true;
  }

  /* ---------------------------------------------------------- (옛) 240스테이지 난이도
     2026-12-14 에 모드별 1~100스테이지(위 MODES)로 바뀌었다. 아래 TIERS·CURVE·buildStage 는
     모드 개편 전의 한 줄짜리 240스테이지 사슬 빌더로, 이제 게임 화면은 쓰지 않는다
     (buildBenchmark 의 plain 경로와 옛 판을 다시 빚어 볼 때만 남겨 둔다).
     ------------------------------------------------------------------ */
  var TIERS = [
    {
      from: 1, to: 40, name: '노멀',
      shapes: ['square', 'round', 'diamond', 'hexagon', 'house', 'tree', 'heart', 'star', 'apple'],
      seg: [2, 4], maxLen: 6,
      kinds: { straight: 4, L: 7, S: 3, U: 1, stair: 2 }
    },
    {
      from: 41, to: 120, name: '하드',
      shapes: ['heart', 'star', 'cat', 'crown', 'moon', 'apple', 'round', 'hexagon', 'butterfly'],
      seg: [2, 4], maxLen: 5,
      kinds: { straight: 3, L: 7, S: 4, U: 1, stair: 2 }
    },
    {
      from: 121, to: 240, name: '헬',
      shapes: ['crown', 'square', 'hexagon', 'round', 'house', 'butterfly', 'heart', 'cat', 'apple', 'rabbit', 'mushroom', 'fish'],
      seg: [1, 3], maxLen: 3,
      kinds: { straight: 2, L: 7, S: 4, U: 1, stair: 2 }
    }
  ];

  /* 목표 곡선 (스테이지 → 값), 구간 사이는 선형 보간 */
  var CURVE = {
    arrows: [[1, 12], [40, 18], [41, 19], [120, 24], [121, 25], [240, 30]],
    free:   [[1, 3], [120, 3], [121, 2], [240, 2]],
    depth:  [[1, 5], [20, 7], [40, 8], [60, 10], [80, 11], [120, 13], [121, 15], [240, 19]],
    bent:   [[1, 0.55], [40, 0.65], [41, 0.70], [120, 0.82], [121, 0.85], [240, 0.90]],
    size:   [[1, 11], [40, 12], [41, 12], [120, 14], [121, 16], [240, 19]]
  };

  function curveAt(list, n) {
    if (n <= list[0][0]) return list[0][1];
    for (var i = 1; i < list.length; i++) {
      if (n <= list[i][0]) {
        var a = list[i - 1], b = list[i];
        var t = (n - a[0]) / Math.max(1, b[0] - a[0]);
        return a[1] + (b[1] - a[1]) * t;
      }
    }
    return list[list.length - 1][1];
  }

  function targetsFor(n) {
    var arrows = Math.round(curveAt(CURVE.arrows, n));
    var free = Math.max(1, Math.round(curveAt(CURVE.free, n)));
    if (free > arrows - 2) free = Math.max(1, arrows - 2);
    return {
      arrows: arrows,
      free: free,
      freeRatio: free / arrows,
      depth: Math.max(2, Math.round(curveAt(CURVE.depth, n))),
      bent: curveAt(CURVE.bent, n),
      size: Math.round(curveAt(CURVE.size, n))
    };
  }

  function tierOf(n) {
    for (var i = 0; i < TIERS.length; i++) if (n <= TIERS[i].to) return i;
    return TIERS.length - 1;
  }

  /* ---------------------------------------------------------- 화살표 한 개
     놓는 순서의 역순으로 빼면 언제나 전부 빠진다(예전과 같은 방식).
     앞 화살표의 '앞길'을 몸으로 가로지르면 그 화살표를 막는다.
     막힌 화살표는 다음 화살표가 또 막고… 이렇게 사슬이 만들어진다.
     사슬 하나에는 끝(가장 나중에 놓인 화살표) 하나만 열려 있으므로
       · 사슬 수 = 시작할 때 열린 화살표 수
       · 가장 긴 사슬 길이 = 사슬 깊이
     → 목표한 난이도를 정확히 만들 수 있다. */
  function checkPlacement(p, st) {
    var w = st.w, h = st.h, occ = st.occ, arrows = st.arrows;
    var cells = p.cells;
    if (cells.length < 2) return null;

    var selfSet = {};
    for (var i = 0; i < cells.length; i++) {
      var cx = cells[i][0], cy = cells[i][1];
      if (cx < 0 || cy < 0 || cx >= w || cy >= h) return null;
      var idx = cy * w + cx;
      if (!st.mask[idx] || occ[idx] >= 0) return null;
      var k = keyOf(cx, cy);
      if (selfSet[k]) return null;
      selfSet[k] = 1;
    }

    /* 머리 앞길: 내 몸에도, 이미 놓인 화살표에도 닿으면 안 된다 */
    var ray = rayCells(cells, p.dir, w, h);
    for (var r = 0; r < ray.length; r++) {
      var kx = ray[r][0], ky = ray[r][1];
      if (selfSet[keyOf(kx, ky)]) return null;
      if (occ[ky * w + kx] >= 0) return null;
    }

    /* 이미 놓인 화살표를 가로막는 수 */
    var blocks = [], maxBD = 0;
    for (var ai = 0; ai < arrows.length; ai++) {
      var aray = arrows[ai].ray;
      for (var q = 0; q < aray.length; q++) {
        if (selfSet[keyOf(aray[q][0], aray[q][1])]) {
          blocks.push(ai);
          if (arrows[ai].depth > maxBD) maxBD = arrows[ai].depth;
          break;
        }
      }
    }
    return {
      cells: cells, dir: p.dir, blocks: blocks, maxBlockedDepth: maxBD,
      newDepth: maxBD + 1,
      rayLen: ray.length,
      bent: !straightPath(cells)
    };
  }

  function straightPath(cells) {
    if (cells.length < 3) return true;
    var dx = cells[1][0] - cells[0][0], dy = cells[1][1] - cells[0][1];
    for (var i = 2; i < cells.length; i++) {
      if (cells[i][0] - cells[i - 1][0] !== dx || cells[i][1] - cells[i - 1][1] !== dy) return false;
    }
    return true;
  }

  function placeArrow(st, cand) {
    var w = st.w, id = st.arrows.length;
    for (var c = 0; c < cand.cells.length; c++) {
      st.occ[cand.cells[c][1] * w + cand.cells[c][0]] = id;
    }
    var a = {
      id: id, cells: cand.cells, dir: cand.dir,
      ray: rayCells(cand.cells, cand.dir, w, st.h),
      blocks: cand.blocks.slice(), depth: cand.newDepth, bent: cand.bent
    };
    st.arrows.push(a);
    st.freeSet[id] = true;
    st.freeCount++;
    if (cand.bent) st.bentCount++;
    for (var b = 0; b < cand.blocks.length; b++) {
      var bi = cand.blocks[b];
      if (st.freeSet[bi]) { st.freeSet[bi] = false; st.freeCount--; }
    }
    if (cand.newDepth > st.depthMax) st.depthMax = cand.newDepth;
  }

  /* 사슬 길이 배분: 사슬 수 = 목표 열린 화살표 수, 합 = 목표 화살표 수 */
  function planChains(ctx) {
    var k = ctx.free, total = ctx.arrows, cap = ctx.depth;
    var lens = [];
    if (k < 1) k = 1;
    var first = Math.min(cap, Math.max(1, total - (k - 1)));
    lens.push(first);
    var rest = total - first;
    for (var i = 1; i < k; i++) {
      var left = k - i;
      var maxHere = Math.min(cap, rest - (left - 1));
      var v = Math.max(1, Math.min(maxHere, Math.round(rest / left)));
      lens.push(v);
      rest -= v;
    }
    while (rest > 0) { lens[lens.length - 1] += 1; rest--; }
    return lens;
  }

  var ALL_KINDS = ['straight', 'L', 'S', 'U', 'stair'];

  /* 다른 사슬 가까이에 놓으면 그 사슬의 끝까지 막혀 버린다 → 살짝 비켜 놓는다 */
  function blocksOtherFree(cand, st, ownId) {
    for (var b = 0; b < cand.blocks.length; b++) {
      var bi = cand.blocks[b];
      if (bi !== ownId && st.freeSet[bi]) return true;
    }
    return false;
  }

  function crossBlocks(cand, st, ownId) {
    var n = 0;
    for (var b = 0; b < cand.blocks.length; b++) {
      if (cand.blocks[b] !== ownId) n++;
    }
    return n;
  }

  function nearCells(st, cell, dist) {
    var w = st.w, h = st.h, x = cell[0], y = cell[1];
    for (var dy = -dist; dy <= dist; dy++) {
      for (var dx = -dist; dx <= dist; dx++) {
        if (!dx && !dy) continue;
        var nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (st.occ[ny * w + nx] >= 0) return true;
      }
    }
    return false;
  }

  function openness(st, x, y, r) {
    var w = st.w, h = st.h, n = 0;
    for (var dy = -r; dy <= r; dy++) {
      for (var dx = -r; dx <= r; dx++) {
        var nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        if (st.mask[ny * w + nx] && st.occ[ny * w + nx] < 0) n++;
      }
    }
    return n;
  }

  /* 사슬의 첫 화살표: 넓은 빈자리에서, 다음 고리를 걸 수 있게 앞길이 긴 자리 */
  function rootCandidate(rng, st, needRay) {
    var w = st.w, best = null, bestScore = -1e9;
    for (var t = 0; t < 140; t++) {
      var c = st.mk.list[Math.floor(rng() * st.mk.list.length)];
      if (st.occ[c[1] * w + c[0]] >= 0) continue;
      if (nearCells(st, c, 1) && rng() < 0.85) continue;
      var d = Math.floor(rng() * 4);
      var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
      var p = buildPath(rng, kind, c[0], c[1], d, st.tier);
      var cand = checkPlacement(p, st);
      if (!cand || cand.cells.length > st.tier.maxLen) continue;
      if (cand.blocks.length) continue;            /* 사슬의 첫 화살표는 아무것도 막지 않는다 */
      if (needRay && cand.rayLen < 3) continue;
      var sc = Math.min(cand.rayLen, 8) * 1.1 + cand.cells.length * 0.18 + rng() * 1.6
             - crossBlocks(cand, st, -1) * 4;
      if (sc > bestScore) { bestScore = sc; best = cand; }
    }
    if (best) return best;
    /* 표본으로 못 찾으면 판 전체를 훑는다 */
    for (var y = 0; y < st.h; y++) {
      for (var x = 0; x < w; x++) {
        if (!st.mask[y * w + x] || st.occ[y * w + x] >= 0) continue;
        for (var dd = 0; dd < 4; dd++) {
          for (var kk = 0; kk < ALL_KINDS.length; kk++) {
            var p2 = buildPath(rng, ALL_KINDS[kk], x, y, dd, st.tier);
            var c2 = checkPlacement(p2, st);
            if (!c2 || c2.cells.length > st.tier.maxLen || c2.blocks.length) continue;
            if (needRay && c2.rayLen < 3) continue;
            var s2 = Math.min(c2.rayLen, 8) * 1.1 + c2.cells.length * 0.18 + rng() * 1.6;
            if (s2 > bestScore) { bestScore = s2; best = c2; }
          }
        }
      }
    }
    return best;
  }

  /* 사슬의 다음 고리: 앞 화살표의 앞길 위에서 시작해 그 길을 가로지른다 */
  function linkCandidate(rng, st, prevId, needRay, exactOne, loose) {
    var prev = st.arrows[prevId];
    var ray = prev.ray;
    if (!ray.length) return null;
    var w = st.w, best = null, bestScore = -1e9;
    for (var t = 0; t < 34; t++) {
      var cell = ray[Math.floor(rng() * ray.length)];
      if (st.occ[cell[1] * w + cell[0]] >= 0) continue;
      var d0 = Math.floor(rng() * 4);
      for (var k = 0; k < 4; k++) {
        var d = (d0 + k) % 4;
        var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
        var p = buildPath(rng, kind, cell[0], cell[1], d, st.tier);
        var cand = checkPlacement(p, st);
        if (!cand || cand.cells.length > st.tier.maxLen) continue;
        if (cand.blocks.indexOf(prevId) < 0) continue;
        if (exactOne && cand.blocks.length !== 1) continue;
        if (cand.maxBlockedDepth !== prev.depth) continue;
        if (!loose && blocksOtherFree(cand, st, prevId)) continue;
        if (needRay && cand.rayLen < 2) continue;
        var sc = Math.min(cand.rayLen, 8) * 0.95 + openness(st, cell[0], cell[1], 2) * 0.22
               - cand.cells.length * 0.10 - crossBlocks(cand, st, prevId) * 2.4 + rng() * 1.2;
        if (sc > bestScore) { bestScore = sc; best = cand; }
      }
    }
    if (best) return best;
    for (var q = 0; q < ray.length; q++) {
      var cell2 = ray[q];
      if (st.occ[cell2[1] * w + cell2[0]] >= 0) continue;
      for (var dd2 = 0; dd2 < 4; dd2++) {
        for (var kk2 = 0; kk2 < ALL_KINDS.length; kk2++) {
          var p3 = buildPath(rng, ALL_KINDS[kk2], cell2[0], cell2[1], dd2, st.tier);
          var c3 = checkPlacement(p3, st);
          if (!c3 || c3.cells.length > st.tier.maxLen) continue;
          if (c3.blocks.indexOf(prevId) < 0) continue;
          if (exactOne && c3.blocks.length !== 1) continue;
          if (c3.maxBlockedDepth !== prev.depth) continue;
          if (!loose && blocksOtherFree(c3, st, prevId)) continue;
          if (needRay && c3.rayLen < 2) continue;
          var s3 = Math.min(c3.rayLen, 8) * 0.9 + c3.cells.length * 0.22 - crossBlocks(c3, st, prevId) * 2.2;
          if (s3 > bestScore) { bestScore = s3; best = c3; }
        }
      }
    }
    return best;
  }

  /* 빈자리에 화살표 하나 (열린 화살표 수를 늘려야 할 때) */
  function loneCandidate(rng, st, needOpen, minRay) {
    var w = st.w, best = null, bestScore = -1e9;
    for (var t = 0; t < 120; t++) {
      var c = st.mk.list[Math.floor(rng() * st.mk.list.length)];
      if (st.occ[c[1] * w + c[0]] >= 0) continue;
      var d = Math.floor(rng() * 4);
      var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
      var p = buildPath(rng, kind, c[0], c[1], d, st.tier);
      var cand = checkPlacement(p, st);
      if (!cand || cand.cells.length > st.tier.maxLen) continue;
      if (needOpen && cand.blocks.length) continue;      /* 다른 화살표를 막지 않아야 열린다 */
      var sc = Math.min(cand.rayLen, 8) * 0.5 + cand.cells.length * 0.2 + rng() * 1.2
             - crossBlocks(cand, st, -1) * 2.5;
      if (sc > bestScore) { bestScore = sc; best = cand; }
    }
    if (best) return best;
    for (var y = 0; y < st.h; y++) {
      for (var x = 0; x < w; x++) {
        if (!st.mask[y * w + x] || st.occ[y * w + x] >= 0) continue;
        for (var dd = 0; dd < 4; dd++) {
          for (var kk = 0; kk < ALL_KINDS.length; kk++) {
            var p2 = buildPath(rng, ALL_KINDS[kk], x, y, dd, st.tier);
            var c2 = checkPlacement(p2, st);
            if (!c2 || c2.cells.length > st.tier.maxLen) continue;
            if (needOpen && c2.blocks.length) continue;
            if (minRay && c2.rayLen < minRay) continue;
            var s2 = Math.min(c2.rayLen, 8) * 0.5 + c2.cells.length * 0.2;
            if (s2 > bestScore) { bestScore = s2; best = c2; }
          }
        }
      }
    }
    return best;
  }

  function keepCandidate(rng, st, ctx) {
    var w = st.w, best = null, bestScore = -1e9;
    var pool = [];
    for (var i = 0; i < st.arrows.length; i++) {
      if (st.freeSet[i] && st.arrows[i].ray.length) pool.push(i);
    }
    if (!pool.length) return null;
    for (var t = 0; t < 40; t++) {
      var ai = pool[Math.floor(rng() * pool.length)];
      var a = st.arrows[ai];
      var cell = a.ray[Math.floor(rng() * a.ray.length)];
      if (st.occ[cell[1] * w + cell[0]] >= 0) continue;
      var d0 = Math.floor(rng() * 4);
      for (var k = 0; k < 4; k++) {
        var d = (d0 + k) % 4;
        var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
        var p = buildPath(rng, kind, cell[0], cell[1], d, st.tier);
        var cand = checkPlacement(p, st);
        if (!cand || cand.cells.length > st.tier.maxLen + 2) continue;
        var bf2 = 0;
        for (var bi2 = 0; bi2 < cand.blocks.length; bi2++) if (st.freeSet[cand.blocks[bi2]]) bf2++;
        if (bf2 !== 1) continue;
        if (cand.newDepth > ctx.depth + 1) continue;
        var sc = Math.min(cand.rayLen, 8) * 0.7 + cand.cells.length * 0.2 + rng() * 1.2;
        if (cand.bent && st.bentCount < ctx.bent * ctx.arrows) sc += 0.4;
        if (sc > bestScore) { bestScore = sc; best = cand; }
      }
    }
    if (best) return best;
    for (var y = 0; y < st.h; y++) {
      for (var x = 0; x < w; x++) {
        if (!st.mask[y * w + x] || st.occ[y * w + x] >= 0) continue;
        for (var dd = 0; dd < 4; dd++) {
          for (var kk = 0; kk < ALL_KINDS.length; kk++) {
            var p2 = buildPath(rng, ALL_KINDS[kk], x, y, dd, st.tier);
            var c2 = checkPlacement(p2, st);
            if (!c2 || c2.cells.length > st.tier.maxLen + 2) continue;
            var bf3 = 0;
            for (var bi3 = 0; bi3 < c2.blocks.length; bi3++) if (st.freeSet[c2.blocks[bi3]]) bf3++;
            if (bf3 !== 1) continue;
            if (c2.newDepth > ctx.depth) continue;
            var s2 = Math.min(c2.rayLen, 8) * 0.7 + c2.cells.length * 0.2;
            if (s2 > bestScore) { bestScore = s2; best = c2; }
          }
        }
      }
    }
    return best;
  }

  /* 가장 깊은 사슬의 끝을 물어 사슬을 한 칸 더 늘린다 (열린 수는 그대로) */
  function deepenCandidate(rng, st) {
    var w = st.w, best = null, bestScore = -1e9;
    var deepest = -1, dd = -1;
    for (var i = 0; i < st.arrows.length; i++) {
      if (!st.freeSet[i] || !st.arrows[i].ray.length) continue;
      if (st.arrows[i].depth > dd) { dd = st.arrows[i].depth; deepest = i; }
    }
    if (deepest < 0) return null;
    var ray = st.arrows[deepest].ray;
    for (var t = 0; t < 30; t++) {
      var cell = ray[Math.floor(rng() * ray.length)];
      if (st.occ[cell[1] * w + cell[0]] >= 0) continue;
      var d0 = Math.floor(rng() * 4);
      for (var k = 0; k < 4; k++) {
        var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
        var p = buildPath(rng, kind, cell[0], cell[1], (d0 + k) % 4, st.tier);
        var cand = checkPlacement(p, st);
        if (!cand || cand.cells.length > st.tier.maxLen) continue;
        if (cand.blocks.indexOf(deepest) < 0) continue;
        if (blocksOtherFree(cand, st, deepest)) continue;
        var sc = Math.min(cand.rayLen, 8) * 0.5 - cand.cells.length * 0.1 + rng();
        if (sc > bestScore) { bestScore = sc; best = cand; }
      }
    }
    return best;
  }

  /* 열린 화살표를 한 번에 둘 이상 막아 열린 수를 줄인다 */
  function reduceCandidate(rng, st, ctx) {
    var w = st.w, best = null, bestScore = -1e9;
    var pool = [];
    for (var i = 0; i < st.arrows.length; i++) {
      if (st.freeSet[i] && st.arrows[i].ray.length) pool.push(i);
    }
    if (pool.length < 2) return null;
    for (var t = 0; t < 46; t++) {
      var a = st.arrows[pool[Math.floor(rng() * pool.length)]];
      var cell = a.ray[Math.floor(rng() * a.ray.length)];
      if (st.occ[cell[1] * w + cell[0]] >= 0) continue;
      var d0 = Math.floor(rng() * 4);
      for (var k = 0; k < 4; k++) {
        var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
        var p = buildPath(rng, kind, cell[0], cell[1], (d0 + k) % 4, st.tier);
        var cand = checkPlacement(p, st);
        if (!cand || cand.cells.length > st.tier.maxLen) continue;
        var bf = 0;
        for (var b = 0; b < cand.blocks.length; b++) if (st.freeSet[cand.blocks[b]]) bf++;
        if (bf < 2) continue;
        if (cand.newDepth > ctx.depth + 1) continue;
        var sc = -cand.cells.length * 0.1 + openness(st, cell[0], cell[1], 2) * 0.15 + rng();
        if (sc > bestScore) { bestScore = sc; best = cand; }
      }
    }
    return best;
  }

  function unplaceLast(st) {
    if (!st.arrows.length) return;
    var a = st.arrows.pop();
    for (var c = 0; c < a.cells.length; c++) st.occ[a.cells[c][1] * st.w + a.cells[c][0]] = -1;
    st.freeSet.pop();
    st.freeCount--;
    if (a.bent) st.bentCount--;
  }

  /* 빈자리에 긴 앞길을 가진 화살표를 하나 놓고, 그것을 바로 막는 화살표를 하나 더 놓는다
     → 화살표는 2개 늘고 열린 수는 그대로 */
  function pairFill(rng, st, ctx) {
    var lone = loneCandidate(rng, st, true, 4);
    if (!lone) return false;
    placeArrow(st, lone);
    var keep = keepCandidate(rng, st, ctx);
    if (!keep) { unplaceLast(st); return false; }
    placeArrow(st, keep);
    return true;
  }

  /* forcedCtx·forcedTier 를 주면 스테이지 곡선 대신 그 목표로 판을 만든다 (난이도 기준 판). */
  function buildStage(n, attempt, forcedCtx, forcedTier) {
    var ti = tierOf(n);
    var tier = forcedTier || TIERS[ti];
    var ctx = forcedCtx || targetsFor(n);
    var rng = makeRng(n * 7919 + attempt * 104729 + 17);

    var w = ctx.size, h = ctx.size;
    var shapeName = tier.shapes[(n + Math.floor(attempt / 3)) % tier.shapes.length];
    var mk = maskOf(shapeName, w, h);
    /* 화살표가 들어갈 자리가 모자라면 판이 넉넉한 모양으로 바꾼다 */
    if (mk.list.length < ctx.arrows * 6.6) {
      var alt = ['crown', 'square', 'hexagon', 'round', 'house'];
      for (var ai2 = 0; ai2 < alt.length; ai2++) {
        var m2 = maskOf(alt[ai2], w, h);
        if (m2.list.length > mk.list.length) { shapeName = alt[ai2]; mk = m2; }
      }
    }

    var occ = new Int16Array(w * h); occ.fill(-1);
    var kinds = [];
    Object.keys(tier.kinds).forEach(function (k) {
      for (var i = 0; i < tier.kinds[k]; i++) kinds.push(k);
    });

    var st = {
      n: n, w: w, h: h, shape: shapeName, mask: mk.mask, mk: mk, occ: occ, arrows: [], tier: tier,
      kindNames: kinds, freeSet: [], freeCount: 0, depthMax: 0, bentCount: 0
    };

    /* 1) 사슬의 첫 화살표(뿌리)를 먼저 모두 놓는다 → 열린 화살표 수가 정확히 목표가 된다 */
    var lens = planChains(ctx);
    var chains = [];
    for (var ci = 0; ci < lens.length; ci++) {
      var root = rootCandidate(rng, st, lens[ci] > 1);
      if (!root) { chains.push(null); continue; }
      placeArrow(st, root);
      chains.push({ tip: st.arrows.length - 1, got: 1 });
    }

    /* 2) 사슬을 늘린다 — 한 고리는 앞 고리만 막으므로 열린 수는 그대로 */
    /*    가장 긴 사슬부터 채워 깊이를 확보하고, 막히면 그 사슬은 접는다 */
    for (var ci2 = 0; ci2 < chains.length; ci2++) {
      var ch = chains[ci2];
      if (!ch) continue;
      for (var k3 = 1; k3 < lens[ci2]; k3++) {
        if (st.arrows.length >= ctx.arrows) break;
        var link = linkCandidate(rng, st, ch.tip, k3 < lens[ci2] - 1);
        if (!link) break;
        placeArrow(st, link);
        ch.tip = st.arrows.length - 1;
        ch.got++;
      }
    }

    /* 2) 사슬이 목표 깊이에 못 미쳤으면 가장 깊은 끝을 계속 물어 늘린다 */
    var guard = 0;
    while (st.depthMax < ctx.depth && st.arrows.length < ctx.arrows && guard++ < 20) {
      var d2 = deepenCandidate(rng, st);
      if (!d2) break;
      placeArrow(st, d2);
    }

    /* 3) 나머지 자리를 채운다 — 열린 화살표 수는 목표에 맞춘다 */
    guard = 0;
    while (st.arrows.length < ctx.arrows && guard++ < 60) {
      var c2 = null;
      if (st.freeCount > ctx.free) {
        c2 = reduceCandidate(rng, st, ctx) || keepCandidate(rng, st, ctx);
      } else if (st.freeCount < ctx.free) {
        c2 = loneCandidate(rng, st, true) || keepCandidate(rng, st, ctx);
      } else {
        c2 = keepCandidate(rng, st, ctx);
        if (!c2) {
          if (st.arrows.length + 2 <= ctx.arrows && pairFill(rng, st, ctx)) continue;
        }
      }
      if (!c2) break;
      placeArrow(st, c2);
    }

    /* 3) 열린 화살표가 목표보다 많으면 한 번에 둘 이상 막는 자리를 찾는다 */
    guard = 0;
    while (st.freeCount > ctx.free && guard++ < 8) {
      var c4 = reduceCandidate(rng, st, ctx);
      if (!c4) break;
      placeArrow(st, c4);
    }

    return st;
  }

  /* ---------------------------------------------------------- 색 */
  var PALETTE = [
    { base: '#E68E77', soft: '#F7CDBF', deep: '#C9745F' },  /* 산호 */
    { base: '#87B694', soft: '#C8E3D2', deep: '#6A977A' },  /* 세이지 */
    { base: '#86AEDC', soft: '#C9DCF2', deep: '#688CBB' },  /* 하늘 */
    { base: '#AC9BD8', soft: '#D9D0EF', deep: '#8A78BC' },  /* 라벤더 */
    { base: '#DFBE68', soft: '#F4E3AF', deep: '#BE9D48' },  /* 버터 */
    { base: '#EEA183', soft: '#F8D2BE', deep: '#CB8264' },  /* 복숭아 */
    { base: '#D294A4', soft: '#EFCCD8', deep: '#B07586' },  /* 더스티로즈 */
    { base: '#84C7B9', soft: '#C6E8E1', deep: '#65A697' },  /* 민트 */
    { base: '#95A2C9', soft: '#D2D9EC', deep: '#7784AD' }   /* 남회색 */
  ];

  function assignColors(stage, rng) {
    var w = stage.w;
    for (var i = 0; i < stage.arrows.length; i++) {
      var a = stage.arrows[i];
      var used = {};
      for (var c = 0; c < a.cells.length; c++) {
        var x = a.cells[c][0], y = a.cells[c][1];
        for (var dy = -1; dy <= 1; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            var nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= stage.h) continue;
            var v = stage.occ[ny * w + nx];
            if (v >= 0 && v !== i && stage.arrows[v] && typeof stage.arrows[v].color === 'number') {
              used[stage.arrows[v].color] = 1;
            }
          }
        }
      }
      var options = [];
      for (var p = 0; p < PALETTE.length; p++) if (!used[p]) options.push(p);
      if (!options.length) options = [0, 1, 2];
      a.color = options[Math.floor(rng() * options.length) % options.length];
    }
  }

  /* ---------------------------------------------------------- 통계 · 검사 */
  function metrics(stage) {
    var free = 0;
    for (var i = 0; i < stage.arrows.length; i++) if (freeInBoard(stage, i, stage.occ)) free++;
    var n = stage.arrows.length;
    return { arrows: n, free: free, freeRatio: n ? free / n : 0, depth: depthOf(stage) };
  }

  /* 막는 화살표는 언제나 나중에 놓인 것 → 사이클 없음. 가장 긴 사슬 길이를 잰다. */
  function depthOf(stage) {
    var n = stage.arrows.length;
    var dep = new Array(n).fill(0);
    for (var i = n - 1; i >= 0; i--) {
      var a = stage.arrows[i];
      var max = 0;
      for (var j = i + 1; j < n; j++) {
        var b = stage.arrows[j];
        for (var c = 0; c < b.cells.length; c++) {
          if (a.rayKey && a.rayKey[keyOf(b.cells[c][0], b.cells[c][1])]) {
            if (dep[j] + 1 > max) max = dep[j] + 1;
            break;
          }
        }
      }
      dep[i] = max;
    }
    var m = 0;
    for (var k = 0; k < n; k++) if (dep[k] > m) m = dep[k];
    return n ? m + 1 : 0;   /* 사슬에 든 화살표 수 (첫 화살표 = 1) */
  }

  function solvable(stage) {
    var occ = stage.occ.slice();
    var left = stage.arrows.length;
    var guard = 0;
    while (left > 0 && guard++ < 3000) {
      var moved = false;
      for (var i = 0; i < stage.arrows.length; i++) {
        var c0 = stage.arrows[i].cells[0];
        if (occ[c0[1] * stage.w + c0[0]] < 0) continue;
        if (freeInBoard(stage, i, occ)) {
          var cells = stage.arrows[i].cells;
          for (var c = 0; c < cells.length; c++) occ[cells[c][1] * stage.w + cells[c][0]] = -1;
          left--; moved = true;
          break;
        }
      }
      if (!moved) return false;
    }
    return left === 0;
  }

  /* ---------------------------------------------------------- 스테이지 공개 */
  var cache = {};

  function attachRayKeys(st) {
    for (var i = 0; i < st.arrows.length; i++) {
      var key = {};
      for (var r = 0; r < st.arrows[i].ray.length; r++) {
        key[keyOf(st.arrows[i].ray[r][0], st.arrows[i].ray[r][1])] = 1;
      }
      st.arrows[i].rayKey = key;
    }
  }

  function stageError(m, bentRatio, ctx) {
    var err = Math.abs(m.free - ctx.free) * 2.6
            + Math.abs(m.arrows - ctx.arrows) * 1.7
            + Math.abs(m.depth - ctx.depth) * 0.9
            + Math.abs(bentRatio - ctx.bent) * 0.7;
    if (m.free > ctx.free) err += 2.0;                 /* 목표보다 쉬우면 크게 감점 */
    return err;
  }

  /* ---------------------------------------------------------- 네 가지 모드
     불보라님이 정한 기준(2026-12-14 확정): 모드마다 1~100 스테이지, 시작 난이도는
     이지 40 · 노멀 60 · 하드 80 · 헬 100 화살표.
       · 화살표 수는 1 → 100 스테이지 동안 한 번도 줄지 않고 조금씩 는다.
       · 처음 열린 화살표 수는 모드마다 고정 — 화살표가 늘수록 열린 비율이 떨어져
         같은 판에서도 점점 빽빽해진다.
       · 막힘 깊이 목표는 화살표 수 ÷ 열린 수 근처로 잡는다(빌더가 그 근처로 빚는다).
     판 크기는 휴대폰 390px에서 읽히는 상한인 32×32까지만 쓴다.
     ------------------------------------------------------------------ */
  var MODES = [
    {
      id: 'easy', name: '이지', en: 'Easy', emoji: '🟢', accent: '#3FA96B',
      arrows: [40, 56], size: [24, 30], free: 6, freeRatio: 0.13, depth: [8, 11], hardCap: 8,
      maxLen: 6, minLen: 4, bodyCap: 24, kinds: { straight: 1, L: 6, S: 5, U: 1, stair: 3 },
      shapes: ['heart', 'round', 'square', 'house', 'hexagon', 'crown', 'apple', 'diamond']
    },
    {
      id: 'normal', name: '노멀', en: 'Normal', emoji: '🟡', accent: '#D9A441',
      arrows: [60, 74], size: [28, 36], free: 6, freeRatio: 0.075, depth: [11, 15], hardCap: 8,
      maxLen: 6, minLen: 4, bodyCap: 24, kinds: { straight: 1, L: 6, S: 5, U: 1, stair: 3 },
      shapes: ['round', 'crown', 'hexagon', 'heart', 'house', 'square', 'apple']
    },
    {
      id: 'hard', name: '하드', en: 'Hard', emoji: '🟠', accent: '#E08A3C',
      arrows: [80, 94], size: [33, 38], free: 8, freeRatio: 0.085, depth: [13, 17], hardCap: 10,
      maxLen: 6, minLen: 4, bodyCap: 24, kinds: { straight: 1, L: 6, S: 5, U: 1, stair: 3 },
      shapes: ['hexagon', 'crown', 'square', 'round', 'house', 'heart']
    },
    {
      id: 'hell', name: '헬', en: 'Hell', emoji: '🔴', accent: '#D4483F',
      arrows: [100, 102], size: [38, 40], free: 8, freeRatio: 0.08, depth: [14, 18], hardCap: 10,
      maxLen: 6, minLen: 4, bodyCap: 24, kinds: { straight: 1, L: 6, S: 5, U: 1, stair: 3 },
      shapes: ['crown', 'square', 'hexagon', 'round', 'house', 'heart']
    }
  ];

  function modeIndex(id) {
    if (typeof id === 'number') return Math.max(0, Math.min(MODES.length - 1, id | 0));
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return i;
    return 0;
  }

  /* 모드·스테이지 번호 → 그 판의 목표(빌더와 미리 빚기가 같은 값을 쓴다) */
  function specFor(mode, n) {
    var mi = modeIndex(mode), m = MODES[mi];
    n = Math.max(1, Math.min(TOTAL, n | 0));
    var t = (n - 1) / Math.max(1, TOTAL - 1);
    function at(pair) { return Math.round(pair[0] + (pair[1] - pair[0]) * t); }
    var arrows = at(m.arrows), depthT = at(m.depth);
    return {
      mode: m.id, mi: mi, n: n,
      arrows: arrows, free: m.free, freeMaxRatio: m.freeRatio, hardCap: m.hardCap,
      depth: depthT + 22, depthTarget: depthT,
      size: at(m.size), seed: 5000 + mi * 1000 + n * 131, attempt: 0,
      shapes: [m.shapes[(n - 1) % m.shapes.length]],
      maxLen: m.maxLen, minLen: m.minLen, bodyCap: m.bodyCap, kinds: m.kinds
    };
  }

  /* ---------------------------------------------------------- 미리 빚은 판 읽기
     판은 빌드할 때 한 번 빚어(js/stages-*.js) 두고, 화면에서는 글자만 풀어
     그린다. 화살표 하나는 글자 4~6개로 적는다.
       [걸음 수][머리 x][머리 y][방향][뒤로 걷는 방향 …]  (62진 글자 — 판이 36칸을 넘어도 된다)
     ------------------------------------------------------------------ */
  var B64 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
  function b64(c) { return B64.indexOf(c); }
  function n64(v) { return B64.charAt(v); }

  /* 화살표의 불변식 — 화살촉이 향하는 쪽(a.dir)은 언제나 마지막 한 걸음의 방향과 같다.
     이 규칙이 깨지면 화면에는 빈 곳을 가리키는 화살표가 그려지고, 눌렀을 때 a.dir 쪽으로
     나가려다 막힌다. 그래서 판을 적거나 풀 때마다 여기서 확인한다. */
  function headDir(a) {
    var c = a.cells;
    if (!c || c.length < 2) return null;
    var h = c[c.length - 1], k = c[c.length - 2];
    return [h[0] - k[0], h[1] - k[1]];
  }
  function dirOk(a) {
    var d = headDir(a);
    return !!d && !!a.dir && a.dir[0] === d[0] && a.dir[1] === d[1];
  }

  /* 한 판의 모든 화살표가 불변식을 지키는지 — 어긋난 화살표의 번호를 돌려준다 */
  function checkStage(st) {
    var bad = [];
    for (var i = 0; i < st.arrows.length; i++) if (!dirOk(st.arrows[i])) bad.push(i);
    return bad;
  }

  function encodeStage(st) {
    var out = st.w + '/' + st.shape + '/';
    var bad = checkStage(st);
    if (bad.length) throw new Error('arrow dir ≠ 머리-목 방향: ' + bad.slice(0, 6).join(',') + ' (판을 다시 빚어야 한다)');
    for (var i = 0; i < st.arrows.length; i++) {
      var a = st.arrows[i], c = a.cells, head = c[c.length - 1];
      var part = n64(c.length - 1) + n64(head[0]) + n64(head[1]) + n64(dirIndex(a.dir));
      for (var k = c.length - 2; k >= 0; k--) {
        part += n64(dirIndex([c[k][0] - c[k + 1][0], c[k][1] - c[k + 1][1]]));
      }
      out += part;
    }
    return out;
  }

  function dirIndex(d) {
    for (var i = 0; i < BDIR.length; i++) if (BDIR[i][0] === d[0] && BDIR[i][1] === d[1]) return i;
    return -1;
  }

  /* 한 스테이지 기록 "격자/모양/글자" → 판 한 개 */
  function decodeStage(rec, spec) {
    var a1 = rec.indexOf('/'), a2 = rec.indexOf('/', a1 + 1);
    var w = parseInt(rec.slice(0, a1), 10), h = w;
    var shape = rec.slice(a1 + 1, a2), body = rec.slice(a2 + 1);
    var mk = maskOf(shape, w, h);
    var occ = new Int16Array(w * h); occ.fill(-1);
    var arrows = [], p = 0;
    while (p + 3 < body.length) {
      var steps = b64(body.charAt(p)), hx = b64(body.charAt(p + 1)),
          hy = b64(body.charAt(p + 2)), di = b64(body.charAt(p + 3));
      p += 4;
      var cells = [[hx, hy]];
      for (var s = 0; s < steps; s++) {
        var d = BDIR[b64(body.charAt(p))]; p++;
        var prev = cells[0];
        cells.unshift([prev[0] + d[0], prev[1] + d[1]]);
      }
      var id = arrows.length;
      for (var c = 0; c < cells.length; c++) occ[cells[c][1] * w + cells[c][0]] = id;
      /* 방향은 적힌 글자(dir 문자)를 그대로 쓰지 않고 마지막 한 걸음에서 다시 잰다 —
         셀 순서와 방향이 어긋난 옛 판이 다시 생겨도 화살촉과 나가는 길이 갈라지지 않게. */
      var hd = headDir({ cells: cells });
      if (hd[0] !== BDIR[di][0] || hd[1] !== BDIR[di][1]) {
        root.AP_BAD_DIR = (root.AP_BAD_DIR || 0) + 1;
        if (root.console && console.warn) console.warn('arrow-puzzle: 적힌 방향과 머리-목 방향이 다름', id, hd, BDIR[di]);
      }
      arrows.push({
        id: id, cells: cells, dir: hd,
        ray: rayCells(cells, hd, w, h), blocks: [], depth: 0, bent: !straightPath(cells)
      });
    }
    var st = {
      n: spec.n, mode: spec.mode, w: w, h: h, shape: shape, mask: mk.mask, mk: mk,
      occ: occ, arrows: arrows, tier: { seg: [1, 3], maxLen: spec.maxLen, kinds: spec.kinds, shapes: spec.shapes },
      kindNames: [], freeSet: [], freeCount: 0, depthMax: 0, bentCount: 0
    };
    hydrate(st);
    return st;
  }

  /* 글자에서 푼 판에 렌더·조작에 필요한 값을 채운다 */
  function hydrate(st) {
    attachRayKeys(st);
    refreshFree(st);
    st.depthMax = depthOf(st);
    st.bentCount = 0;
    for (var i = 0; i < st.arrows.length; i++) if (st.arrows[i].bent) st.bentCount++;
    st.stats = metrics(st);
    return st;
  }

  function stageRecord(mode, n) {
    var all = (typeof window !== 'undefined' && window.AP_STAGES) ? window.AP_STAGES : root.AP_STAGES;
    var list = all && all[MODES[modeIndex(mode)].id];
    return (list && list[n - 1]) || null;
  }

  function generate(mode, n) {
    /* 예전 호출 generate(n) 도 받아 준다 */
    if (typeof mode === 'number' && n === undefined) { n = mode; mode = 0; }
    var mi = modeIndex(mode);
    n = Math.max(1, Math.min(TOTAL, n | 0));
    var key = mi + ':' + n;
    if (cache[key]) return cache[key];

    var spec = specFor(mi, n);
    var rec = stageRecord(mi, n);
    var st;
    if (rec) {
      st = decodeStage(rec, spec);
    } else {
      /* 미리 빚은 판이 없으면(개발 중) 그 자리에서 빚는다 — 느리지만 같은 판이 나온다 */
      st = pickBenchmark(spec, 1);
      st.n = n; st.mode = spec.mode; st.tierName = MODES[mi].name;
      assignColors(st, makeRng(((spec.seed * 131 + 5) >>> 0)));
    }
    st.n = n;
    st.mode = spec.mode;
    st.tierName = MODES[mi].name;
    st.stats = metrics(st);
    if (rec) assignColors(st, makeRng(((mi + 1) * 7919 + n * 131 + 11) >>> 0));
    cache[key] = st;
    return st;
  }

  /* ==================================================================
     난이도 기준(benchmark) 판 — 스테이지 번호 대신 목표를 직접 준다
     ------------------------------------------------------------------
     spec = { arrows, free, depth, size, bent, seg, maxLen, kinds, shapes, seed }
     · arrows : 화살표 수        · free   : 처음부터 빠져나갈 수 있는 수
     · depth  : 가장 긴 사숨 깊이  · size   : 판 한 변의 칸 수
     samples.html 의 네 기준 판과 4모드 400스테이지(js/stages-*.js)를 미리 빚을 때
     쓰는 길이다. 빚는 도구는 tools/bake-stages.py. (게임 실행 중에는 쓰지 않는다)
     ================================================================== */
  var BENCH_KINDS = { straight: 2, L: 7, S: 4, U: 1, stair: 2 };
  var BENCH_SHAPES = ['square', 'round', 'hexagon', 'crown', 'diamond', 'heart', 'star', 'house'];

  function benchCtx(spec) {
    var arrows = Math.max(4, spec.arrows | 0);
    var free = Math.max(1, Math.min(arrows - 1, spec.free | 0));
    var ratio = spec.freeMaxRatio === undefined ? 0.12 : spec.freeMaxRatio;
    return {
      arrows: arrows, free: free, freeRatio: free / arrows,
      freeMax: Math.max(free, Math.min(arrows - 1, Math.round(arrows * ratio))),
      hardCap: Math.max(1, spec.hardCap === undefined ? Math.round(arrows * 0.25) : (spec.hardCap | 0)),
      depth: Math.max(2, spec.depth | 0),
      bent: spec.bent === undefined ? 0.72 : spec.bent,
      wCells: spec.wCells === undefined ? 0.42 : spec.wCells,
      size: Math.max(9, spec.size | 0)
    };
  }

  function benchTier(spec) {
    return {
      seg: spec.seg || [1, 3],
      maxLen: spec.maxLen || 3,
      minLen: spec.minLen || 2,
      bodyCap: spec.bodyCap || 48,
      kinds: spec.kinds || BENCH_KINDS,
      shapes: spec.shapes || BENCH_SHAPES
    };
  }

  /* 기준 판 하나를 빚는다.
       spec.plain = true  → 예전 사슬 빌더(buildStage)로 빚는다 (비교용)
       그 밖에는 빽빽한 채우기(buildDenseBoard)로 목표 개수를 정확히 맞춘다 */
  function buildBenchmark(spec, attempt) {
    attempt = attempt | 0;
    var seed = spec.seed === undefined ? 7001 : (spec.seed | 0);
    var ctx = benchCtx(spec);
    var tier = benchTier(spec);
    var rng = makeRng(((seed * 7919 + attempt * 104729 + 17) >>> 0));

    if (!spec.plain) return buildDenseBoard(spec, attempt, ctx, tier, rng);

    /* 사슬을 하나씩 끝까지 빌드하는 예전 방식 — 지금은 비교용으로만 남겨 둔다
       (기준 판 네 개는 위의 빽빽한 채우기로 빚는다). */
    var sp = buildStage(seed, attempt, ctx, tier);
    repairFree(rng, sp, ctx);
    trimToFree(sp, ctx);
    attachRayKeys(sp);
    sp.attempt = attempt; sp.stats = metrics(sp);
    sp.bentRatio = sp.arrows.length ? sp.bentCount / sp.arrows.length : 0;
    sp.ok = solvable(sp); sp.n = 0; sp.target = ctx; sp.seed = seed; sp.deficit = 0;
    if (sp.ok) assignColors(sp, makeRng(((seed * 131 + attempt * 17 + 5) >>> 0)));
    return sp;
  }

  /* ==================================================================
     빽빽한 기준 판 — 40·60·80·100개를 정확히 채우는 방식
     ------------------------------------------------------------------
     화살표는 앞길(머리에서 판 끝까지)이 지금 비어 있는 자리에만 놓을 수 있고,
     나중에 놓인 화살표가 앞서 놓인 화살표의 앞길을 가로지르면 그 화살표를 막는다.
     그래서 놓은 순서의 역순으로 빼면 언제나 전부 빠진다(판이 반드시 풀린다).
       · 처음 놓는 화살표 F개 = 처음 열린 화살표 F개 = 사슬 F개
       · 새 화살표가 '열린 화살표 하나만' 막으면 열린 수는 그대로이고 그 사슬만
         한 칸 깊어진다 → 열린 수를 흔들지 않고 목표 개수까지 채울 수 있다
       · 매번 판 전체를 훑어 그런 자리를 모두 찾는다(무작위 표본이 아니라).
         사슬 하나를 끝까지 늘리는 대신 가장 얕은 사슬부터 고르게 늘리므로
         화살표가 많아도 사슬이 판을 나눠 쓰고, 깊이는 화살표 수 / 사슬 수에
         저절로 맞는다 (100개·사슬 4개 → 깊이 25).
     ================================================================== */
  var BDIR = [[1, 0], [0, -1], [-1, 0], [0, 1]];

  /* 머리(hx,hy)에서 dir 쪽으로 나가는 화살표의 몸통 후보를 모두 만든다.
     마지막 한 걸음의 방향이 곧 화살표가 향하는 방향이므로, 몸통은 머리에서
     뒤로 걸어 만든다(곧게 이어 가거나 왼쪽·오른쪽으로 꺾는다). */
  function collectBodies(st, hx, hy, d, maxLen, out, minLen, cap) {
    var w = st.w, h = st.h, mask = st.mask, occ = st.occ;
    var cells = [[hx, hy]], seen = {};
    var lo = minLen === undefined ? 2 : minLen;
    var lim = cap === undefined ? 1e9 : cap;
    seen[hy * w + hx] = 1;
    /* 첫 자식 순서를 섞어, 몸통이 늘 곧게 뻗는 쪽으로만 나오지 않게 한다 */
    var pick = [0, 1, 2];
    if (rng01(st) < 0.5) { pick = [1, 0, 2]; }
    if (rng01(st) < 0.5) { pick = [pick[0], pick[2], pick[1]]; }

    function walkBack(prevDir, turned) {
      var n = cells.length;
      if (n >= lo) {
        /* cells 는 머리부터 뒤로 걸어 모은 순서(머리가 0번)다. 그런데 판을 그리고 빼는
           쪽(rayCells·freeInBoard·buildTrack·drawHead)과 글자로 적는 encodeStage 는 모두
           '마지막 칸이 머리'라고 읽는다. 순서를 뒤집지 않고 넘기면 화살촉은 몸통의 반대쪽
           끝을 향해 그려지는데 a.dir 은 머리 쪽을 가리켜, 빈 곳을 가리키는 화살표가 막히는
           판이 된다(2026-12-14 불보라님 신고). 그래서 여기서 뒤집어 머리를 마지막 칸으로 둔다. */
        var rev = cells.slice();
        rev.reverse();
        out.push({ cells: rev, dir: BDIR[d], turns: turned });
        if (out.length >= lim) return true;
      }
      if (n >= maxLen) return false;
      var cur = cells[n - 1];
      for (var pi = 0; pi < 3; pi++) {
        var t = pick[pi];
        if (n === 1 && t > 0) continue;       /* 첫 걸음은 반드시 마지막 걸음의 반대쪽 */
        var nd = t === 0 ? prevDir : turn(prevDir, t === 1 ? 1 : -1);
        var nx = cur[0] - BDIR[nd][0], ny = cur[1] - BDIR[nd][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        var idx = ny * w + nx;
        if (!mask[idx] || occ[idx] >= 0 || seen[idx]) continue;
        seen[idx] = 1;
        cells.push([nx, ny]);
        var stop = walkBack(nd, turned + (t === 0 ? 0 : 1));
        cells.pop();
        seen[idx] = 0;
        if (stop) return true;
      }
      return false;
    }
    walkBack(d, 0);
  }

  /* 몸통 후보 하나를 실제로 놓을 수 있는지 보고, 놓았을 때의 값을 잰다 */
  function evalDenseBody(st, cells, d, rayMap, turns) {
    var w = st.w, h = st.h, occ = st.occ;
    var i, head = cells[cells.length - 1];

    /* 앞길이 비어 있어야 한다 (이미 놓인 화살표도, 내 몸도 지나면 안 된다) */
    var own = {};
    for (i = 0; i < cells.length; i++) own[cells[i][1] * w + cells[i][0]] = 1;
    var x = head[0] + d[0], y = head[1] + d[1], rayLen = 0;
    while (x >= 0 && y >= 0 && x < w && y < h) {
      if (occ[y * w + x] >= 0 || own[y * w + x]) return null;
      rayLen++;
      x += d[0]; y += d[1];
    }

    /* 내 몸이 가로지르는 앞길의 주인 = 내가 막는 화살표 */
    var blocks = [], hit = {};
    for (i = 0; i < cells.length; i++) {
      var lst = rayMap[cells[i][1] * w + cells[i][0]];
      if (!lst) continue;
      for (var q = 0; q < lst.length; q++) {
        var id = lst[q];
        if (!hit[id]) { hit[id] = 1; blocks.push(id); }
      }
    }
    var maxBD = 0, freeBlocks = 0;
    for (i = 0; i < blocks.length; i++) {
      var a = st.arrows[blocks[i]];
      if (a.depth > maxBD) maxBD = a.depth;
      if (st.freeSet[blocks[i]]) freeBlocks++;
    }
    /* 앞길 중 판(모양) 안쪽으로 이어지는 빈 칸 수 — 다음 고리를 놓을 수 있는 자리다.
       모양 밖으로 빠져나가는 앞길은 길어도 아무도 막을 수 없어 사슬이 거기서 끊긴다. */
    var maskRun = 0;
    x = head[0] + d[0]; y = head[1] + d[1];
    while (x >= 0 && y >= 0 && x < w && y < h && st.mask[y * w + x] && st.occ[y * w + x] < 0) {
      maskRun++;
      x += d[0]; y += d[1];
    }
    return {
      cells: cells, dir: d, blocks: blocks, freeBlocks: freeBlocks,
      maxBlockedDepth: maxBD, newDepth: maxBD + 1, rayLen: rayLen, maskRun: maskRun,
      turns: turns === undefined ? 0 : turns,
      bent: !straightPath(cells)
    };
  }

  /* 판 전체에서 지금 놓을 수 있는 화살표 자리를 모두 모은다 */
  function denseCandidates(st) {
    var w = st.w, h = st.h, mask = st.mask, occ = st.occ;
    var rayMap = {}, i, r;
    buildNearMap(st);
    for (i = 0; i < st.arrows.length; i++) {
      var ray = st.arrows[i].ray;
      for (r = 0; r < ray.length; r++) {
        var k = ray[r][1] * w + ray[r][0];
        (rayMap[k] || (rayMap[k] = [])).push(i);
      }
    }
    var out = [], bodies = [];
    for (var y = 0; y < h; y++) {
      for (var x0 = 0; x0 < w; x0++) {
        if (!mask[y * w + x0] || occ[y * w + x0] >= 0) continue;
        for (var d = 0; d < 4; d++) {
          /* 앞길이 막혀 있으면 이 방향은 아예 아니다 (몸통을 만들기 전에 거른다) */
          var cx = x0 + BDIR[d][0], cy = y + BDIR[d][1], clear = true;
          while (cx >= 0 && cy >= 0 && cx < w && cy < h) {
            if (occ[cy * w + cx] >= 0) { clear = false; break; }
            cx += BDIR[d][0]; cy += BDIR[d][1];
          }
          if (!clear) continue;
          bodies.length = 0;
          collectBodies(st, x0, y, d, st.tier.maxLen, bodies, st.tier.minLen, st.tier.bodyCap);
          for (var b = 0; b < bodies.length; b++) {
            var cand = evalDenseBody(st, bodies[b].cells, bodies[b].dir, rayMap, bodies[b].turns);
            if (cand) out.push(cand);
          }
        }
      }
    }
    return out;
  }

  /* 다른 화살표와 얼마나 떨어져 있는지 (0~12) — 판에 고르게 퍼뜨리는 데 쓴다.
     판이 바뀔 때마다 한 번씩 만드는 '가까운 화살표까지의 거리' 지도(st.near)를 읽는다. */
  function denseSpread(st, cells) {
    if (!st.near) buildNearMap(st);
    var best = 12;
    for (var c = 0; c < cells.length; c++) {
      var v = st.near[cells[c][1] * st.w + cells[c][0]];
      if (v < best) best = v;
      if (best <= 1) break;
    }
    return best;
  }

  /* 빈 칸마다 '가장 가까운 화살표 칸까지의 거리' (8방향 = 체비쇼프, 12에서 자름) */
  function buildNearMap(st) {
    var w = st.w, h = st.h, near = new Int16Array(w * h);
    var q = [], i, n = w * h;
    for (i = 0; i < n; i++) {
      if (st.occ[i] >= 0) { near[i] = 0; q.push(i); } else near[i] = 99;
    }
    var head = 0;
    while (head < q.length) {
      var cur = q[head++], cx = cur % w, cy = (cur - cx) / w, d = near[cur];
      if (d >= 12) continue;
      for (var dy = -1; dy <= 1; dy++) {
        for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          var nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          var ni = ny * w + nx;
          if (near[ni] <= d + 1) continue;
          near[ni] = d + 1;
          q.push(ni);
        }
      }
    }
    st.near = near;
    return near;
  }

  /* 사슬의 첫 화살표 — 아무것도 막지 않고(열린 화살표), 다음 고리를 걸 앞길이 판
     안쪽으로 길게 이어지고, 이미 놓은 화살표와 떨어진 자리 */
  function placeDenseRoots(st, ctx, rng) {
    var guard = 0;
    while (st.arrows.length < ctx.free && guard++ < ctx.free + 6) {
      var cands = denseCandidates(st);
      var best = null, bestSc = -1e9;
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i];
        if (c.blocks.length) continue;         /* 아무것도 막지 않아야 스스로 열린 화살표다 */
        if (c.maskRun < 3) continue;            /* 다음 고리를 걸 앞길이 모양 안쪽으로 이어져야 한다 */
        var sc = Math.min(c.maskRun, 9) * 1.4 + denseSpread(st, c.cells) * 0.8
               + Math.min(c.rayLen, 9) * 0.15 + c.cells.length * 0.5
               + Math.min(c.turns, 3) * 0.4 + rng() * 0.9;
        if (sc > bestSc) { bestSc = sc; best = c; }
      }
      if (!best) break;
      placeArrow(st, best);
    }
  }

  /* 열린 화살표 하나만 막는 자리 중에서, 가장 얕은 사슬을 늘리는 자리를 고른다
     → 사슬이 고르게 자라고, 열린 화살표 수는 처음 값 그대로 유지된다. */
  function pickDenseLink(st, cands, ctx) {
    /* 열린 화살표가 목표보다 많으면, 열린 둘 이상을 한몸으로 막는 자리를 먼저 쓴다
       → 사슬 둘이 하나로 합쳐져 열린 수가 줄고 사슬이 깊어진다. */
    if (st.freeCount > ctx.free) {
      var mg = collectMerges(st, cands, ctx);
      if (mg) return mg;
    }
    /* 아직 채울 것이 남아 있으면, 다음 고리를 또 걸 수 있는 자리(앞길이 모양 안쪽으로
       이어지는 자리)를 먼저 찾고, 없으면 느슨하게 다시 고른다. */
    var strict = st.arrows.length + 1 < ctx.arrows;
    var pick = collectLinks(st, cands, ctx, strict);
    if (!pick && strict) pick = collectLinks(st, cands, ctx, false);
    if (!pick) pick = collectReset(st, cands, ctx);
    return pick;
  }

  /* 사슬 끝이 모둑 막혔을 때 — 열린 화살표 둘을 한 번에 막아 줄이거나,
     아무것도 막지 않는 화살표를 놓아 새 사슬을 시작한다(열린 수 +1).
     둘 다 판이 풀리는 구조는 그대로다(막는 쪽은 언제나 나중에 놓인 화살표). */
  function collectReset(st, cands, ctx) {
    var hardCap = ctx.hardCap || Math.round(ctx.arrows * 0.25);
    for (var rule = 0; rule < 4; rule++) {
      var best = null, bestSc = -1e9, i;
      for (i = 0; i < cands.length; i++) {
        var c = cands[i];
        if (c.newDepth > ctx.depth) continue;
        if (!resetRule(st, ctx, rule, c, hardCap)) continue;
        var sc = Math.min(c.maskRun, 20) * 2.0 + denseSpread(st, c.cells) * 0.6
               - c.freeBlocks * 0.4 + c.cells.length * 0.4 + rng01(st) * 0.8;
        if (sc > bestSc) { bestSc = sc; best = c; }
      }
      if (best) return best;
    }
    return null;
  }

  /* 열린 수를 줄이는 자리(둘 이상 막기)부터, 예산 안에서 새 사슬을 여는 자리 순서.
     예산을 넘어도 화살표 수를 맞추는 것이 먼저다(마지막 수단은 상한을 넘긴다). */
  function resetRule(st, ctx, rule, c, hardCap) {
    if (rule === 0) return st.freeCount > ctx.free && c.freeBlocks >= 2;
    if (rule === 1) return st.freeCount < ctx.freeMax && c.freeBlocks === 0;
    if (rule === 2) return st.freeCount < hardCap && c.freeBlocks === 0;
    return c.freeBlocks >= 2;
  }

  function collectLinks(st, cands, ctx, strict) {
    var byTip = {}, i, b;
    var wMask = ctx.wMask === undefined ? 1.2 : ctx.wMask;
    var wSpread = ctx.wSpread === undefined ? 0.5 : ctx.wSpread;
    var wBent = ctx.wBent === undefined ? 0.5 : ctx.wBent;
    var wCells = ctx.wCells === undefined ? 0.42 : ctx.wCells;
    for (i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c.freeBlocks !== 1) continue;
      if (c.newDepth > ctx.depth) continue;
      if (strict && c.maskRun < ctx.minRun) continue;
      var tip = -1;
      for (b = 0; b < c.blocks.length; b++) if (st.freeSet[c.blocks[b]]) { tip = c.blocks[b]; break; }
      if (tip < 0) continue;
      var sc = Math.min(c.maskRun, 20) * wMask + denseSpread(st, c.cells) * wSpread
             + Math.min(c.rayLen, 8) * 0.1 + (c.bent ? wBent : 0)
             + c.cells.length * wCells + Math.min(c.turns, 3) * 0.42 + rng01(st) * 0.8;
      if (!byTip[tip] || sc > byTip[tip].sc) byTip[tip] = { cand: c, sc: sc };
    }
    var best = null, bestDepth = 1e9, bestSc = -1e9;
    for (var id in byTip) {
      var dep = st.arrows[+id].depth;
      if (ctx.pickMode === 1) {
        if (byTip[id].sc > bestSc) { bestSc = byTip[id].sc; best = byTip[id].cand; }
      } else if (dep < bestDepth || (dep === bestDepth && byTip[id].sc > bestSc)) {
        bestDepth = dep; bestSc = byTip[id].sc; best = byTip[id].cand;
      }
    }
    return best;
  }

  /* 자리 고르기에 쓰는 작은 난수 (판마다 고정) */
  function rng01(st) {
    st._rs = (st._rs === undefined ? 1 : st._rs);
    st._rs = (st._rs * 1103515245 + 12345) & 0x7fffffff;
    return st._rs / 0x7fffffff;
  }

  function buildDenseBoard(spec, attempt, ctx, tier, rng) {
    var seed = spec.seed === undefined ? 7001 : (spec.seed | 0);
    var st = denseState(ctx, tier, seed, attempt);

    placeDenseRoots(st, ctx, rng);

    var guard = 0;
    while (st.arrows.length < ctx.arrows && guard++ < ctx.arrows * 4) {
      if (!denseStep(st, ctx)) break;
    }

    attachRayKeys(st);
    st.attempt = attempt;
    st.stats = metrics(st);
    st.bentRatio = st.arrows.length ? st.bentCount / st.arrows.length : 0;
    st.ok = solvable(st);
    st.exact = st.stats.arrows === ctx.arrows && st.stats.free <= ctx.freeMax && st.ok;
    st.n = 0;
    st.target = ctx;
    st.seed = seed;
    if (st.ok) assignColors(st, makeRng(((seed * 131 + attempt * 17 + 5) >>> 0)));
    return st;
  }

  /* 판에 화살표가 고르게 퍼졌는지 — 4칸짜리 구역마다 '채운 칸 비율'의 표준편차 (0에 가까울수록 고름) */
  function evenness(st) {
    var block = 4, bw = Math.ceil(st.w / block), bh = Math.ceil(st.h / block);
    var use = [], fill = [], i, x, y;
    for (i = 0; i < bw * bh; i++) { use.push(0); fill.push(0); }
    for (y = 0; y < st.h; y++) {
      for (x = 0; x < st.w; x++) {
        var b = Math.floor(y / block) * bw + Math.floor(x / block);
        if (st.mask[y * st.w + x]) use[b]++;
        if (st.occ[y * st.w + x] >= 0) fill[b]++;
      }
    }
    var vals = [], sum = 0;
    for (i = 0; i < use.length; i++) {
      if (use[i] < 6) continue;                 /* 모양이 거의 없는 구역은 건너뛴다 */
      var r = fill[i] / use[i];
      vals.push(r); sum += r;
    }
    if (vals.length < 2) return 0;
    var mean = sum / vals.length, v = 0;
    for (i = 0; i < vals.length; i++) v += (vals[i] - mean) * (vals[i] - mean);
    return Math.sqrt(v / vals.length);
  }

  /* 같은 목표로 여러 번 빚어 그중 목표에 가장 가까운 판을 고른다.
     화살표 수가 목표와 다르면 크게 깎고, 열린 수·막힘 깊이가 목표에서 멀수록 조금씩 깎는데,
     판에 화살표가 고르게 퍼진 정도도 함께 본다(한쪽에 몰리고 한쪽이 텅 빈 판은 깎인다). */
  function pickBenchmark(spec, tries) {
    var best = null, bestErr = 1e9;
    var wantDepth = spec.depthTarget === undefined ? (spec.depth | 0) : (spec.depthTarget | 0);
    for (var a = 0; a < (tries || 1); a++) {
      var st = buildBenchmark(spec, a);
      var m = st.stats;
      var err = Math.abs(m.arrows - (spec.arrows | 0)) * 8
              + Math.abs(m.free - (spec.free | 0)) * 2.0
              + Math.abs(m.depth - wantDepth) * 0.5
              + evenness(st) * 3.0
              + (st.exact ? 0 : 3)
              + (m.free > (spec.free | 0) ? 1.5 : 0);
      if (err < bestErr) { bestErr = err; best = st; }
    }
    best.pickErr = bestErr;
    return best;
  }

  /* 빈 판 — 크기·모양·목표만 맞춘 상태 (기준 판 빌더의 출발점) */
  function denseState(ctx, tier, seed, attempt) {
    var w = ctx.size, h = ctx.size;
    var shapes = tier.shapes;
    var shapeName = shapes[((seed + attempt) % shapes.length + shapes.length) % shapes.length];
    var mk = maskOf(shapeName, w, h);
    /* 화살표 하나가 5~6칸이라 판이 넉넉해야 한다.
       같은 모양을 몇 칸씩 키워 가며 '화살표 수 × 10.2칸' 이상 되는 판을 찾는다
       (셉이 얇은 모양(사과·다이아)에서 화살표가 모자라 앞 스테이지보다 적어지는 일을 막는다). */
    var needCells = Math.round(ctx.arrows * 10.2);
    var grown = 0;
    while (mk.list.length < needCells && grown < 6) {
      w += 1; h += 1; grown += 1;
      mk = maskOf(shapeName, w, h);
    }
    /* 그래도 자리가 모자라면 판이 넉넉한 모양으로 바꾼다 */
    if (mk.list.length < ctx.arrows * 5) {
      var alt = ['square', 'round', 'hexagon', 'crown', 'house', 'diamond', 'heart', 'star'];
      for (var ai = 0; ai < alt.length; ai++) {
        var m2 = maskOf(alt[ai], w, h);
        if (m2.list.length > mk.list.length) { shapeName = alt[ai]; mk = m2; }
      }
    }
    var occ = new Int16Array(w * h); occ.fill(-1);
    var kinds = [];
    Object.keys(tier.kinds).forEach(function (k) {
      for (var i = 0; i < tier.kinds[k]; i++) kinds.push(k);
    });
    return {
      n: 0, w: w, h: h, shape: shapeName, mask: mk.mask, mk: mk, occ: occ, arrows: [], tier: tier,
      kindNames: kinds, freeSet: [], freeCount: 0, depthMax: 0, bentCount: 0
    };
  }

  /* 화살표 한 개 더 — 놓았으면 true */
  function denseStep(st, ctx) {
    var cands = denseCandidates(st);
    /* 채우기만 할 때(모양 보기용): 열린 수를 따지지 않고 가장 좋은 자리를 쓴다 */
    if (ctx.fillAny) {
      var best = null, bestSc = -1e9;
      for (var i = 0; i < cands.length; i++) {
        var c = cands[i];
        if (c.newDepth > ctx.depth) continue;
        var sc = Math.min(c.maskRun, 20) * 2.0 + denseSpread(st, c.cells) * 0.5
               + (c.freeBlocks === 1 ? 2.0 : 0) - Math.max(0, c.freeBlocks - 1) * 3.0
               + (c.bent ? 0.4 : 0) + rng01(st) * 0.8;
        if (sc > bestSc) { bestSc = sc; best = c; }
      }
      if (!best) return false;
      placeArrow(st, best);
      return true;
    }
    var cand = pickDenseLink(st, cands, ctx);
    if (!cand) return false;
    placeArrow(st, cand);
    return true;
  }

  /* ------------------------------------------------------------------
     기준 판은 화살표가 60~80개로 빽빽하다. buildStage 의 채우기(열린 화살표의
     앞길에서만 다음 고리를 찾는다)로는 자리가 모자라므로, 빈 칸 전체를 훑어
     '지금 무엇을 막는지'로 자리를 고르는 채우기를 따로 둔다.
       mode 1 : 열린 화살표 하나만 막는다 → 열린 수 그대로
       mode 0 : 아무것도 막지 않는다   → 열린 수 +1 (다음 고리를 걸 긴 길을 만든다)
       mode 2 : 열린 화살표 둘 이상을 막는다 → 열린 수 -2 이상
     ------------------------------------------------------------------ */
  function packCandidate(rng, st, ctx, mode, tries) {
    var w = st.w, list = st.mk.list;
    var best = null, bestScore = -1e9;
    var limit = tries || 260;
    for (var t = 0; t < limit; t++) {
      var c = list[Math.floor(rng() * list.length)];
      if (st.occ[c[1] * w + c[0]] >= 0) continue;
      var d = Math.floor(rng() * 4);
      var kind = st.kindNames[Math.floor(rng() * st.kindNames.length)];
      var p = buildPath(rng, kind, c[0], c[1], d, st.tier);
      var cand = checkPlacement(p, st);
      if (!cand || cand.cells.length > st.tier.maxLen) continue;
      var bf = 0, i;
      for (i = 0; i < cand.blocks.length; i++) if (st.freeSet[cand.blocks[i]]) bf++;
      if (mode === 1 && bf !== 1) continue;
      if (mode === 0 && bf !== 0) continue;
      if (mode === 2 && bf < 2) continue;
      if (cand.newDepth > ctx.depth) continue;
      var sc = Math.min(cand.rayLen, 7) * 0.45 + cand.cells.length * 0.12 + rng() * 1.0;
      if (bf === mode) sc += 0.35;
      if (sc > bestScore) { bestScore = sc; best = cand; }
    }
    return best;
  }

  /* 열린 화살표 둘 이상을 한몸으로 막는 자리 — 사슬을 합친다 (열린 수 -2 이상) */
  function collectMerges(st, cands, ctx) {
    var best = null, bestSc = -1e9;
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i];
      if (c.freeBlocks < 2) continue;
      if (c.newDepth > ctx.depth) continue;
      var sc = c.freeBlocks * 2.2 + Math.min(c.maskRun, 18) * 0.5
             + c.cells.length * 0.3 + Math.min(c.turns, 3) * 0.3
             + denseSpread(st, c.cells) * 0.2 + rng01(st) * 0.7;
      if (sc > bestSc) { bestSc = sc; best = c; }
    }
    return best;
  }

  /* 열린 화살표 둘의 앞길이 만나는 칸에 화살표를 놓아 열린 수를 한 번에 줄인다.
     서로 다른 방향의 두 앞길은 한 칸에서 만나므로, 그 칸을 몸으로 덮으면 둘 다 막힌다. */
  function crossCandidate(rng, st, ctx) {
    var w = st.w, map = {}, i, r;
    var freeIds = [];
    for (i = 0; i < st.arrows.length; i++) {
      if (st.freeSet[i] && st.arrows[i].ray.length) freeIds.push(i);
    }
    if (freeIds.length < 2) return null;
    for (i = 0; i < freeIds.length; i++) {
      var ray = st.arrows[freeIds[i]].ray;
      for (r = 0; r < ray.length; r++) {
        var key = keyOf(ray[r][0], ray[r][1]);
        if (!map[key]) map[key] = [];
        map[key].push(freeIds[i]);
      }
    }
    var best = null, bestScore = -1e9;
    for (var k in map) {
      if (map[k].length < 2) continue;
      var parts = k.split(','), cx = +parts[0], cy = +parts[1];
      if (st.occ[cy * w + cx] >= 0) continue;
      for (var d = 0; d < 4; d++) {
        for (var ki = 0; ki < ALL_KINDS.length; ki++) {
          var p = buildPath(rng, ALL_KINDS[ki], cx, cy, d, st.tier);
          var cand = checkPlacement(p, st);
          if (!cand || cand.cells.length > st.tier.maxLen) continue;
          var bf = 0, b;
          for (b = 0; b < cand.blocks.length; b++) if (st.freeSet[cand.blocks[b]]) bf++;
          if (bf < 2) continue;
          if (cand.newDepth > ctx.depth) continue;
          var sc = bf * 2 + Math.min(cand.rayLen, 6) * 0.4 + rng() * 0.6;
          if (sc > bestScore) { bestScore = sc; best = cand; }
        }
      }
    }
    return best;
  }

  /* ---------------------------------------------------------- 남는 화살표 정리
     화살표를 빼도 판은 언제나 풀 수 있다(빼기는 남을 막지 않는다). 그래서 열린
     화살표가 목표보다 많으면, 빼도 다른 화살표를 열지 않는 열린 화살표 하나를
     덜어 내면 열린 수가 정확히 하나 줄어든다. */
  function refreshFree(st) {
    st.freeSet = [];
    st.freeCount = 0;
    for (var i = 0; i < st.arrows.length; i++) {
      var f = freeInBoard(st, i, st.occ);
      st.freeSet[i] = f;
      if (f) st.freeCount++;
    }
    return st;
  }

  function dropArrow(st, id) {
    st.arrows.splice(id, 1);
    st.occ.fill(-1);
    var i, k;
    for (i = 0; i < st.arrows.length; i++) {
      var c = st.arrows[i].cells;
      for (k = 0; k < c.length; k++) st.occ[c[k][1] * st.w + c[k][0]] = i;
    }
    st.bentCount = 0;
    for (i = 0; i < st.arrows.length; i++) if (st.arrows[i].bent) st.bentCount++;
    return st;
  }

  function freeCountWithout(st, id) {
    var w = st.w, occ2 = st.occ.slice(), i;
    var cells = st.arrows[id].cells;
    for (i = 0; i < cells.length; i++) occ2[cells[i][1] * w + cells[i][0]] = -1;
    var n = 0, total = 0;
    for (i = 0; i < st.arrows.length; i++) {
      if (i === id) continue;
      total++;
      if (freeInBoard(st, i, occ2)) n++;
    }
    return { free: n, left: total };
  }

  function trimToFree(st, ctx) {
    var guard = 0;
    while (guard++ < 24) {
      refreshFree(st);
      if (st.freeCount <= ctx.free) break;
      var best = -1, bestFree = 1e9;
      for (var i = 0; i < st.arrows.length; i++) {
        if (!st.freeSet[i]) continue;
        var r = freeCountWithout(st, i);
        if (r.free < bestFree) { bestFree = r.free; best = i; }
      }
      if (best < 0) break;
      dropArrow(st, best);
    }
    refreshFree(st);
    return st;
  }

  /* 열린 화살표가 목표보다 많으면 한 번에 둘 이상 막아 줄인다 */
  function repairFree(rng, st, ctx) {
    var guard = 0;
    while (st.freeCount > ctx.free && guard++ < 140) {
      var c = crossCandidate(rng, st, ctx) || packCandidate(rng, st, ctx, 2) || reduceCandidate(rng, st, ctx);
      if (!c) break;
      placeArrow(st, c);
    }
    return st;
  }

  /* 사슬 깊이가 목표에 모자라면 가장 깊은 끝을 계속 물어 늘린다 */
  function deepenTo(rng, st, ctx) {
    var guard = 0;
    while (st.depthMax < ctx.depth && st.arrows.length < ctx.arrows && guard++ < 40) {
      var c = deepenCandidate(rng, st);
      if (!c) break;
      placeArrow(st, c);
    }
    return st;
  }

  var API = {
    TOTAL: TOTAL,
    MODES: MODES,
    modeIndex: modeIndex,
    specFor: specFor,
    encodeStage: encodeStage,
    decodeStage: decodeStage,
    headDir: headDir,
    dirOk: dirOk,
    checkStage: checkStage,
    hydrate: hydrate,
    PALETTE: PALETTE,
    ART: ART,
    SHAPE_NAME: SHAPE_NAME,
    TIERS: TIERS,
    CURVE: CURVE,
    tierOf: tierOf,
    targetsFor: targetsFor,
    maskOf: maskOf,
    generate: generate,
    buildBenchmark: buildBenchmark,
    pickBenchmark: pickBenchmark,
    buildDenseBoard: buildDenseBoard,
    denseState: denseState,
    denseStep: denseStep,
    denseCandidates: denseCandidates,
    pickDenseLink: pickDenseLink,
    placeDenseRoots: placeDenseRoots,
    crossCandidate: crossCandidate,
    trimToFree: trimToFree,
    benchCtx: benchCtx,
    freeInBoard: freeInBoard,
    solvable: solvable,
    metrics: metrics,
    makeRng: makeRng,
    keyOf: keyOf,
    clearCache: function () { cache = {}; }
  };

  root.APGen = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);

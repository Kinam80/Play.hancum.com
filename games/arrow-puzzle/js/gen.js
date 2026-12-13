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

  var TOTAL = 240;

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
      '.....................',
      '...######...######...',
      '..#################..',
      '.###################.',
      '.###################.',
      '.###################.',
      '.###################.',
      '..#################..',
      '...###############...',
      '....#############....',
      '...###############...',
      '...###############...',
      '..#################..',
      '...###############...',
      '...######.#.######...',
      '.....###.....###.....',
      '.....................',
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

  /* ---------------------------------------------------------- 난이도 단계 */
  var TIERS = [
    {
      from: 1, to: 40, name: '첫걸음', size: 9,
      shapes: ['square', 'round', 'diamond', 'hexagon', 'house', 'tree', 'heart', 'star', 'apple'],
      fill: 0.55, seg: [3, 4],
      kinds: { straight: 7, L: 4, S: 1, U: 0, stair: 0 },
      blockBias: 0.5, freeMin: 0.50, minArrows: 6
    },
    {
      from: 41, to: 100, name: '한 걸음 더', size: 11,
      shapes: ['heart', 'star', 'cat', 'house', 'tree', 'crown', 'moon', 'apple', 'round', 'hexagon'],
      fill: 0.64, seg: [3, 5],
      kinds: { straight: 4, L: 5, S: 3, U: 1, stair: 1 },
      blockBias: 0.9, freeMin: 0.36, minArrows: 9
    },
    {
      from: 101, to: 170, name: '꼬불꼬불', size: 13,
      shapes: ['butterfly', 'rabbit', 'flower', 'cloud', 'crown', 'heart', 'star', 'apple', 'fish'],
      fill: 0.80, seg: [3, 6],
      kinds: { straight: 2, L: 5, S: 5, U: 2, stair: 3 },
      blockBias: 1.3, freeMin: 0.26, minArrows: 11
    },
    {
      from: 171, to: 240, name: '실타래', size: 15,
      shapes: ['butterfly', 'mushroom', 'leaf', 'moon', 'cat', 'rabbit', 'heart', 'crown', 'star6', 'apple', 'flower', 'cloud'],
      fill: 0.86, seg: [3, 6],
      kinds: { straight: 1, L: 4, S: 6, U: 3, stair: 4 },
      blockBias: 1.25, freeMin: 0.20, minArrows: 13
    }
  ];

  function tierOf(n) {
    for (var i = 0; i < TIERS.length; i++) if (n <= TIERS[i].to) return i;
    return TIERS.length - 1;
  }

  /* ---------------------------------------------------------- 한 판 만들기 */
  function tryCandidate(rng, st) {
    /* st: {w,h,mask,mk,occ,arrows,tier} */
    var w = st.w, h = st.h, mk = st.mk, occ = st.occ, arrows = st.arrows, tier = st.tier;
    var start = null;

    /* 절반은 "가로막는 자리"를 노려 본다 — 얽힘이 생겨야 어려워진다 */
    if (arrows.length && rng() < 0.55) {
      for (var t = 0; t < 10; t++) {
        var a = arrows[Math.floor(rng() * arrows.length)];
        if (!a.ray.length) continue;
        var rc = a.ray[Math.floor(rng() * a.ray.length)];
        var ri2 = rc[1] * w + rc[0];
        if (occ[ri2] >= 0 || !st.mask[ri2]) continue;
        start = rc;
        break;
      }
    }
    if (!start) {
      start = mk.list[Math.floor(rng() * mk.list.length)];
      if (occ[start[1] * w + start[0]] >= 0) return null;
    }

    var kindNames = st.kindNames;
    var kind = kindNames[Math.floor(rng() * kindNames.length)];
    var p = buildPath(rng, kind, start[0], start[1], Math.floor(rng() * 4), tier);
    return checkPlacement(p, st);
  }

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

    /* 이미 놓인 화살표를 가로막는 수 — 많을수록 얽히고 어려워진다 */
    var blocks = 0;
    for (var ai = 0; ai < arrows.length; ai++) {
      var aray = arrows[ai].ray;
      for (var q = 0; q < aray.length; q++) {
        if (selfSet[keyOf(aray[q][0], aray[q][1])]) { blocks++; break; }
      }
    }
    return { cells: cells, dir: p.dir, blocks: blocks };
  }

  var ALL_KINDS = ['straight', 'L', 'S', 'U', 'stair'];

  function scoreOf(cand, rng, tier) {
    return rng() * 0.8 + cand.cells.length * 0.05 + cand.blocks * 0.5 * tier.blockBias;
  }

  function buildStage(n, attempt) {
    var ti = tierOf(n);
    var tier = TIERS[ti];
    var rng = makeRng(n * 7919 + attempt * 104729 + 17);

    var w = tier.size, h = tier.size;
    var shapeName = tier.shapes[(n + Math.floor(attempt / 4)) % tier.shapes.length];
    var mk = maskOf(shapeName, w, h);
    if (mk.list.length < w * h * 0.16) { shapeName = 'round'; mk = maskOf(shapeName, w, h); }

    var occ = new Int16Array(w * h); occ.fill(-1);
    var arrows = [];
    var targetCells = Math.round(mk.list.length * tier.fill);

    var kindNames = [];
    Object.keys(tier.kinds).forEach(function (k) {
      for (var i = 0; i < tier.kinds[k]; i++) kindNames.push(k);
    });

    var st = { w: w, h: h, mask: mk.mask, mk: mk, occ: occ, arrows: arrows, tier: tier, kindNames: kindNames };

    var filled = 0, stall = 0, ex = 0;
    while (filled < targetCells && stall < 14) {
      var best = null, bestScore = -1e9;
      var tries = stall >= 4 ? 90 : 26;
      for (var t = 0; t < tries; t++) {
        var cand = tryCandidate(rng, st);
        if (!cand) continue;
        var sc = scoreOf(cand, rng, tier);
        if (sc > bestScore) { bestScore = sc; best = cand; }
      }
      if (!best && stall >= 7 && ex < 2) { best = exhaustive(rng, st, tier); ex++; }
      if (!best) { stall++; continue; }
      stall = 0;
      var id = arrows.length;
      for (var c2 = 0; c2 < best.cells.length; c2++) {
        occ[best.cells[c2][1] * w + best.cells[c2][0]] = id;
      }
      arrows.push({
        id: id, cells: best.cells, dir: best.dir,
        ray: rayCells(best.cells, best.dir, w, h),
        blocks: best.blocks
      });
      filled += best.cells.length;
    }

    return { n: n, w: w, h: h, shape: shapeName, tier: ti, mask: mk.mask, arrows: arrows, occ: occ };
  }

  /* 빈 칸을 모두 훑어 놓을 수 있는 자리를 찾는다 (판이 빽빽해졌을 때) */
  function exhaustive(rng, st, tier) {
    var w = st.w, h = st.h, mask = st.mask, occ = st.occ;
    var best = null, bestScore = -1e9;
    var dirs = [0, 1, 2, 3];
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        if (!mask[y * w + x] || occ[y * w + x] >= 0) continue;
        for (var di = 0; di < 4; di++) {
          for (var ki = 0; ki < ALL_KINDS.length; ki++) {
            var p = buildPath(rng, ALL_KINDS[ki], x, y, dirs[di], tier);
            var cand = checkPlacement(p, st);
            if (!cand) continue;
            var sc = cand.cells.length * 0.12 + cand.blocks * 0.5 * tier.blockBias + rng() * 0.3;
            if (sc > bestScore) { bestScore = sc; best = cand; }
          }
        }
      }
    }
    return best;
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
    return m;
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

  function generate(n) {
    n = Math.max(1, Math.min(TOTAL, n | 0));
    if (cache[n]) return cache[n];

    var tier = TIERS[tierOf(n)];
    var best = null, bestScore = -1e9;
    for (var attempt = 0; attempt < 7; attempt++) {
      var st = buildStage(n, attempt);
      if (st.arrows.length < 4) continue;
      if (!solvable(st)) continue;
      for (var i = 0; i < st.arrows.length; i++) {
        var key = {};
        for (var r = 0; r < st.arrows[i].ray.length; r++) {
          key[keyOf(st.arrows[i].ray[r][0], st.arrows[i].ray[r][1])] = 1;
        }
        st.arrows[i].rayKey = key;
      }
      var m = metrics(st);
      st.stats = m;
      if (m.free < 1) continue;
      var score = (tier.freeMin - m.freeRatio) * 3 + Math.min(st.arrows.length, 30) * 0.06
                + Math.min(m.depth, 8) * 0.12;
      if (st.arrows.length < (tier.minArrows || 6)) score -= 3;
      if (score > bestScore) { bestScore = score; best = st; }
      if (m.freeRatio <= tier.freeMin + 0.06 && st.arrows.length >= (tier.minArrows || 6)) break;
    }
    if (!best) {
      best = buildStage(n, 999);
      for (var j = 0; j < best.arrows.length; j++) {
        var key2 = {};
        for (var r2 = 0; r2 < best.arrows[j].ray.length; r2++) {
          key2[keyOf(best.arrows[j].ray[r2][0], best.arrows[j].ray[r2][1])] = 1;
        }
        best.arrows[j].rayKey = key2;
      }
      best.stats = metrics(best);
    }
    assignColors(best, makeRng(n * 31 + 7));
    best.tierName = TIERS[best.tier].name;
    cache[n] = best;
    return best;
  }

  var API = {
    TOTAL: TOTAL,
    PALETTE: PALETTE,
    ART: ART,
    SHAPE_NAME: SHAPE_NAME,
    TIERS: TIERS,
    tierOf: tierOf,
    maskOf: maskOf,
    generate: generate,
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

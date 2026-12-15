/* =====================================================================
   CAR OUT — 주차장 탈출 · 판 빚기 (gen.js)
   ---------------------------------------------------------------------
   판은 '거꾸로 놓기'로 빚는다. 차를 하나씩 놓는데, 놓는 순간 그 차의
   앞길(머리에서 주차장 밖까지)은 비어 있어야 한다. 나중에 놓인 차가
   먼저 놓인 차의 앞길에 앉으면 그 차를 막는다.

   그래서 어떤 판이든 **놓인 역순으로 빼면 반드시 다 빠진다**
   (마지막에 놓인 차는 아무도 막지 않으므로 바로 나갈 수 있고, 그 차를
   빼면 그 다음에 놓인 차의 앞길이 다시 비기 때문). 빚은 판은 언제나
   100% 풀린다 — tools/verify-stages.py 가 따로 한 번 더 확인한다.

   사슬:  처음 몇 대는 아무것도 막지 않게 놓아 '사슬의 끝'(열린 차)을 만들고,
          그 뒤로는 지금 열려 있는 차 하나를 막는 자리에만 놓아 사슬을
          깊게 자라게 한다. 열려 있는 차의 수 = 처음에 바로 나갈 수 있는
          차의 수 = 판의 난이도.

   2026-12-15 2차 — 자동차 대수 대폭 상향(15·25·35·45~50대)
     · BANDS 의 차 수를 쉬움 15~20 · 노멀 25~30 · 하드 35~40 · 헬 45~50 으로 올리고
       격자·기둥·깊이를 그에 맞춰 다시 잡았다(빈 칸 비율 40~46%).
     · 새 사슬을 '예산' 안에서만 열게 했다(NEW: need <= 남은 자리). 예전 규칙으로는
       35대 위 판이 30대 근처에서 멈춰 목표 대수에 닿지 않았다.
     · 두 사슬을 한 번에 막는 수(합치기)를 목표보다 열려 있을 때 가장 값지게 본다.
     · buildBest 의 깊이 가중치를 올려(5/겹) 목표 깊이 근처로 모이게 했다.

   2026-12-15 — 네 모드 400판으로 넓히면서 바꾼 것
     · 목표를 (차 수 · 처음 열린 차 수 · 사슬 깊이 · 격자)로 적고, 목표에
       가장 가까운 판을 여러 번 빚어 골라 쓴다(buildBest).
     · 사슬을 '가장 깊은 끝'에서 이어 자라게 한다(focus). 예전에는 얕은
       끝부터 고르게 길러 깊이가 차 수 ÷ 열린 수 근처에서 멈췄는데,
       이제는 한 사슬을 끝까지 밀어 깊이가 목표까지 올라간다.
     · 열린 차는 목표 수까지만 연다 — 새 사슬을 여는 자리는 목표에 못
       미쳤을 때만 쓴다. 그래서 '열린 차 2대'인 헬 판도 실제로 2대다.
   ===================================================================== */
(function (global) {
  'use strict';

  var DIRS = {
    up: { dr: -1, dc: 0, ax: 'v' },
    down: { dr: 1, dc: 0, ax: 'v' },
    left: { dr: 0, dc: -1, ax: 'h' },
    right: { dr: 0, dc: 1, ax: 'h' }
  };
  var DIR_LIST = ['up', 'down', 'left', 'right'];

  /* 차 색 — 파스텔 아스팔트 위에 또렷하게 보이는 열 가지 */
  var COLORS = [
    '#5fc9b0', '#ff9c7d', '#6fb2ea', '#ffd35c', '#ab8fe6',
    '#f47f9c', '#93cf6b', '#e8bd83', '#55c0d3', '#e08262'
  ];

  var KINDS = ['sedan', 'suv', 'van', 'truck', 'bus'];

  /* ---------------------------------------------------------------- 난수 */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------ 기하 */
  function cellList(car) {
    var d = DIRS[car.dir], out = [], i;
    for (i = 0; i < car.len; i++) out.push([car.r + d.dr * i, car.c + d.dc * i]);
    return out;
  }

  function headOf(car) {
    var d = DIRS[car.dir];
    return [car.r + d.dr * (car.len - 1), car.c + d.dc * (car.len - 1)];
  }

  /* 머리 바로 앞부터 주차장 밖까지 (머리 칸은 넣지 않는다) */
  function pathOf(car, w, h) {
    var d = DIRS[car.dir], hr = headOf(car), out = [];
    var r = hr[0] + d.dr, c = hr[1] + d.dc;
    while (r >= 0 && r < h && c >= 0 && c < w) {
      out.push([r, c]);
      r += d.dr; c += d.dc;
    }
    return out;
  }

  function bbox(car) {
    var cs = cellList(car), r0 = 99, c0 = 99, r1 = -1, c1 = -1;
    for (var i = 0; i < cs.length; i++) {
      r0 = Math.min(r0, cs[i][0]); c0 = Math.min(c0, cs[i][1]);
      r1 = Math.max(r1, cs[i][0]); c1 = Math.max(c1, cs[i][1]);
    }
    return { r0: r0, c0: c0, r1: r1, c1: c1 };
  }

  function makeGrid(w, h) {
    var g = [], r, c;
    for (r = 0; r < h; r++) {
      var row = [];
      for (c = 0; c < w; c++) row.push(0);
      g.push(row);
    }
    return g;
  }

  /* ------------------------------------------------- 빚은 판의 성적표 */
  /* 벗겨 보기: 지금 앞길이 빈 차를 하나씩 빼 나간다. 하나도 못 빼는데
     차가 남아 있으면 그 판은 못 푸는 판이다. */
  function analyze(stage) {
    var w = stage.w, h = stage.h, cars = stage.cars;
    var grid = makeGrid(w, h), i, j, k;
    for (i = 0; i < (stage.pillars || []).length; i++) {
      var p = stage.pillars[i];
      grid[p[0]][p[1]] = -1;
    }
    for (i = 0; i < cars.length; i++) {
      var cs = cellList(cars[i]);
      for (j = 0; j < cs.length; j++) grid[cs[j][0]][cs[j][1]] = i + 1;
    }

    function pathClear(car) {
      var p = pathOf(car, w, h);
      for (var q = 0; q < p.length; q++) if (grid[p[q][0]][p[q][1]]) return false;
      return true;
    }

    var alive = cars.map(function () { return true; });
    var order = [], freeAtStart = [], guard = 0;
    for (i = 0; i < cars.length; i++) if (pathClear(cars[i])) freeAtStart.push(i);

    while (order.length < cars.length && guard++ < 5000) {
      var picked = -1;
      for (i = 0; i < cars.length; i++) {
        if (!alive[i]) continue;
        if (pathClear(cars[i])) { picked = i; break; }
      }
      if (picked < 0) break;
      var cc = cellList(cars[picked]);
      for (k = 0; k < cc.length; k++) grid[cc[k][0]][cc[k][1]] = 0;
      alive[picked] = false;
      order.push(picked);
    }

    /* 막힘 깊이 — 이 차를 막고 있는 차들 중 가장 깊은 것 + 1 */
    var depth = new Array(cars.length);
    var blockers = [];
    for (i = 0; i < cars.length; i++) {
      var set = {};
      var p2 = pathOf(cars[i], w, h);
      for (j = 0; j < p2.length; j++) {
        var key = p2[j][0] * w + p2[j][1];
        for (k = 0; k < cars.length; k++) {
          if (k === i) continue;
          var ck = cellList(cars[k]);
          for (var m = 0; m < ck.length; m++) {
            if (ck[m][0] * w + ck[m][1] === key) set[k] = true;
          }
        }
      }
      blockers.push(set);
    }
    function dOf(i2, seen) {
      if (depth[i2] != null) return depth[i2];
      if (seen[i2]) return 0;
      seen[i2] = true;
      var mx = 0, any = false;
      for (var kk in blockers[i2]) { any = true; mx = Math.max(mx, dOf(+kk, seen)); }
      depth[i2] = any ? mx + 1 : 0;
      return depth[i2];
    }
    var maxDepth = 0;
    for (i = 0; i < cars.length; i++) maxDepth = Math.max(maxDepth, dOf(i, {}));

    return {
      cars: cars.length,
      pillars: (stage.pillars || []).length,
      free: freeAtStart.length,
      freeList: freeAtStart,
      depth: maxDepth,
      solved: order.length === cars.length,
      order: order
    };
  }

  /* ------------------------------------------------------------- 빚기 */
  function buildOne(spec) {
    var w = spec.w, h = spec.h;
    var rng = mulberry32(spec.seed);
    var grid = makeGrid(w, h);
    var pillars = [], cars = [];
    var pathOwners = {};            /* 'r*w+c' → 그 칸을 앞길로 쓰는 차 번호들 */
    var freeDepth = {};             /* 지금 앞길이 빈 차 → 지금까지 쌓인 깊이 */
    var lenMin = spec.lenMin || 2, lenMax = spec.lenMax || 3;
    var len3 = spec.len3 || 0;      /* 3칸 차에 주는 가산점(음수면 2칸 차를 더 고른다) */
    var freeTarget = spec.free || 3;
    var focus = spec.focus == null ? 1 : spec.focus;
    var i, k;

    /* 기둥 — 차가 놓이기 전에 자리를 잡아 둔다. 기둥은 영영 안 움직이므로
       앞길 검사에서 그냥 '막힌 칸'으로 취급된다. */
    for (i = 0; i < (spec.pillars || 0); i++) {
      var tries = 0, placed = false;
      while (tries++ < 90 && !placed) {
        var r = Math.floor(rng() * h), c = Math.floor(rng() * w);
        if (grid[r][c]) continue;
        /* 가장자리에 붙은 기둥은 답답해 보이므로 안쪽에만 */
        if (r === 0 || c === 0 || r === h - 1 || c === w - 1) continue;
        grid[r][c] = -1; pillars.push([r, c]); placed = true;
      }
    }

    function keyOf(rr, cc) { return rr * w + cc; }

    function candidates() {
      var out = [];
      for (var di = 0; di < DIR_LIST.length; di++) {
        var dir = DIR_LIST[di], d = DIRS[dir];
        for (var len = lenMin; len <= lenMax; len++) {
          for (var rr = 0; rr < h; rr++) {
            for (var cc = 0; cc < w; cc++) {
              /* 몸통 */
              var body = [], ok = true;
              for (k = 0; k < len; k++) {
                var br = rr + d.dr * k, bc = cc + d.dc * k;
                if (br < 0 || br >= h || bc < 0 || bc >= w) { ok = false; break; }
                if (grid[br][bc]) { ok = false; break; }
                body.push([br, bc]);
              }
              if (!ok) continue;
              /* 앞길 */
              var hr = rr + d.dr * (len - 1), hc = cc + d.dc * (len - 1);
              var pr = hr + d.dr, pc = hc + d.dc, path = [], clear = true;
              while (pr >= 0 && pr < h && pc >= 0 && pc < w) {
                if (grid[pr][pc]) { clear = false; break; }
                path.push([pr, pc]);
                pr += d.dr; pc += d.dc;
              }
              if (!clear) continue;
              /* 앞길이 0인 자리(머리가 가장자리에서 바깥을 봄)에 놓으면 그 차는
                 영영 막을 수 없어 처음부터 '열린 차'가 된다. 사슬을 재울 수 있게
                 앞길이 최소 한 칸은 남는 자리에만 놓는다. */
              if (!path.length) continue;
              /* 이 차를 놓으면 누가 막히나 */
              var blocks = {}, list = [];
              for (k = 0; k < body.length; k++) {
                var own = pathOwners[keyOf(body[k][0], body[k][1])];
                if (!own) continue;
                for (var oi = 0; oi < own.length; oi++) {
                  if (!blocks[own[oi]]) { blocks[own[oi]] = true; list.push(own[oi]); }
                }
              }
              out.push({ r: rr, c: cc, len: len, dir: dir, body: body, path: path, blocks: list });
            }
          }
        }
      }
      return out;
    }

    var guard = 0;
    while (cars.length < spec.cars && guard++ < spec.cars * 16) {
      var pool = candidates();
      if (!pool.length) break;
      var openNow = Object.keys(freeDepth).length;
      var best = null, bestScore = -1e9;

      for (var ci = 0; ci < pool.length; ci++) {
        var cd = pool[ci];
        var nb = 0, nDep = -1, j;
        for (j = 0; j < cd.blocks.length; j++) {
          var dv = freeDepth[cd.blocks[j]];
          if (dv != null) { nb++; nDep = Math.max(nDep, dv); }
        }
        var sc;
        if (nb === 1) {
          /* 사슬을 한 칸 깊게 — 가장 깊은 끝에서 이어 자란다 */
          var dep = nDep;
          sc = focus ? 70 + dep * 7 : 100 - dep * 6;
          sc += Math.min(cd.path.length, 6) * 3;
          sc += (cd.len === 3 ? len3 : -len3 * 0.5);
          if (cd.blocks.length > 1) sc -= focus ? 8 : 25;
        } else if (nb >= 2) {
          /* 두 사슬을 하나로 — 열린 수를 줄인다. 목표보다 열려 있으면
             이것이 가장 값진 수다(열린 수를 실제로 되돌린다). */
          sc = (openNow > freeTarget) ? 220 + nb * 8 : 5;
          sc += Math.min(cd.path.length, 4) * 2;
        } else {
          /* 새 사슬 — 예산 안에서만 연다. 남은 자리(R)로 지금 열린 수를
             목표까지 다시 줄일 수 있어야 한다(합치기 한 번에 하나씩). */
          var R = spec.cars - cars.length - 1;
          var need = (openNow + 1) - freeTarget;
          if (need > R) continue;
          sc = (openNow >= freeTarget)
            ? 30 + Math.min(cd.path.length, 3) * 2
            : 95 + Math.min(cd.path.length, 5) * 6;
          sc += (cd.len === 3 ? len3 : -len3 * 0.5);
        }
        sc += rng() * 10;
        if (sc > bestScore) { bestScore = sc; best = cd; }
      }
      if (!best) break;

      /* 놓기 */
      var id = cars.length;
      cars.push({ r: best.r, c: best.c, len: best.len, dir: best.dir });
      for (i = 0; i < best.body.length; i++) grid[best.body[i][0]][best.body[i][1]] = id + 1;
      for (i = 0; i < best.path.length; i++) {
        var kk = keyOf(best.path[i][0], best.path[i][1]);
        (pathOwners[kk] || (pathOwners[kk] = [])).push(id);
      }
      var dep2 = 0;
      for (i = 0; i < best.blocks.length; i++) {
        if (freeDepth[best.blocks[i]] != null) dep2 = Math.max(dep2, freeDepth[best.blocks[i]] + 1);
        delete freeDepth[best.blocks[i]];
      }
      freeDepth[id] = dep2;
    }

    /* 색·차종 — 이웃한 차와 같은 색이 붙지 않게 */
    for (i = 0; i < cars.length; i++) {
      var nbcol = {}, cells2 = cellList(cars[i]);
      for (var j2 = 0; j2 < cells2.length; j2++) {
        for (var dj = 0; dj < 4; dj++) {
          var dd = DIRS[DIR_LIST[dj]];
          var nr = cells2[j2][0] + dd.dr, nc = cells2[j2][1] + dd.dc;
          if (nr < 0 || nr >= h || nc < 0 || nc >= w) continue;
          for (var j3 = 0; j3 < cars.length; j3++) {
            if (j3 === i) continue;
            var cs3 = cellList(cars[j3]);
            for (var m3 = 0; m3 < cs3.length; m3++) {
              if (cs3[m3][0] === nr && cs3[m3][1] === nc) nbcol[cars[j3].color] = true;
            }
          }
        }
      }
      var tcol = 0, col = COLORS[Math.floor(rng() * COLORS.length)];
      while (tcol++ < 20 && nbcol[col]) col = COLORS[Math.floor(rng() * COLORS.length)];
      cars[i].color = col;
      var roll = rng();
      cars[i].kind = cars[i].len === 3
        ? (roll < 0.42 ? 'bus' : (roll < 0.8 ? 'truck' : 'van'))
        : (roll < 0.52 ? 'sedan' : (roll < 0.82 ? 'suv' : 'van'));
    }

    return { w: w, h: h, cars: cars, pillars: pillars };
  }

  /* --------------------------------------------------- 네 모드 · 100판씩
     포털 공통 난이도 계단(notes/play-hancum-difficulty-template.md)을 이
     게임의 축(차 수 · 처음 열린 차 수 · 사슬 깊이 · 격자)으로 옮긴 표다.
     한 줄이 곧 'n0~n1 판'이고, 차 수와 깊이는 그 구간 안에서 조금씩 오른다.
     실측으로 채울 수 있는 양을 확인하고 적은 값이라, 400판 모두 목표대로
     빚어진다(tools/bake-stages.py 가 스스로 검사한다). */
  var MODES = [
    { id: 'easy',   name: '쉬움', dot: '#4fae7c', accent: '#4FAE7C' },
    { id: 'normal', name: '노멀', dot: '#e0a23c', accent: '#E0A23C' },
    { id: 'hard',   name: '하드', dot: '#e0703c', accent: '#E0703C' },
    { id: 'hell',   name: '헬',   dot: '#d6455a', accent: '#D6455A' }
  ];
  var TOTAL = 100;

  var BANDS = {
    /* 쉬움 — 차 15~20대. 빈 칸이 조금씩 줄고 사슬은 4~7겹. */
    easy: [
      { n0: 1,  n1: 25,  w: 7,  h: 10, cars: [15, 15], free: 5, pillars: 0, depth: [4, 4], lenMax: 3, len3: -4 },
      { n0: 26, n1: 50,  w: 7,  h: 10, cars: [16, 16], free: 5, pillars: 0, depth: [4, 5], lenMax: 3, len3: -4 },
      { n0: 51, n1: 75,  w: 8,  h: 10, cars: [18, 18], free: 5, pillars: 1, depth: [5, 6], lenMax: 3, len3: -4 },
      { n0: 76, n1: 100, w: 9,  h: 10, cars: [20, 20], free: 5, pillars: 1, depth: [6, 7], lenMax: 3, len3: -4 }
    ],
    /* 노멀 — 차 25~30대. 기둥 둘, 사슬 7~11겹. */
    normal: [
      { n0: 1,  n1: 25,  w: 9,  h: 12, cars: [25, 25], free: 5, pillars: 2, depth: [7, 8],   lenMax: 3, len3: -6 },
      { n0: 26, n1: 50,  w: 10, h: 11, cars: [26, 26], free: 5, pillars: 2, depth: [8, 9],   lenMax: 3, len3: -6 },
      { n0: 51, n1: 75,  w: 10, h: 12, cars: [28, 28], free: 5, pillars: 2, depth: [9, 10],  lenMax: 3, len3: -6 },
      { n0: 76, n1: 100, w: 11, h: 12, cars: [30, 30], free: 5, pillars: 2, depth: [10, 11], lenMax: 3, len3: -6 }
    ],
    /* 하드 — 차 35~40대. 기둥 둘~셋, 사슬 11~15겹. 차는 모두 두 칸짜리. */
    hard: [
      { n0: 1,  n1: 25,  w: 11, h: 14, cars: [35, 35], free: 5, pillars: 2, depth: [11, 12], lenMax: 2, len3: 0 },
      { n0: 26, n1: 50,  w: 11, h: 15, cars: [36, 36], free: 5, pillars: 2, depth: [12, 13], lenMax: 2, len3: 0 },
      { n0: 51, n1: 75,  w: 12, h: 15, cars: [38, 38], free: 5, pillars: 3, depth: [13, 14], lenMax: 2, len3: 0 },
      { n0: 76, n1: 100, w: 12, h: 16, cars: [40, 40], free: 5, pillars: 3, depth: [14, 15], lenMax: 2, len3: 0 }
    ],
    /* 헬 — 차 45~50대. 열린 차는 다섯, 사슬 15~21겹. 더 빽빽하면 생성기가 멈춘다. */
    hell: [
      { n0: 1,  n1: 25,  w: 13, h: 17, cars: [45, 45], free: 5, pillars: 3, depth: [15, 16], lenMax: 2, len3: 0 },
      { n0: 26, n1: 50,  w: 13, h: 17, cars: [46, 46], free: 5, pillars: 3, depth: [16, 17], lenMax: 2, len3: 0 },
      { n0: 51, n1: 75,  w: 13, h: 19, cars: [48, 48], free: 5, pillars: 4, depth: [17, 18], lenMax: 2, len3: 0 },
      { n0: 76, n1: 100, w: 13, h: 19, cars: [50, 50], free: 5, pillars: 4, depth: [18, 20], lenMax: 2, len3: 0 }
    ]
  };

  function modeIndex(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return i;
    return 0;
  }
  function modeOf(id) { return MODES[modeIndex(id)]; }

  function lerp(a, b, t) { return a + (b - a) * t; }

  function specFor(mode, n) {
    var id = modeOf(mode).id;
    var bands = BANDS[id], band = bands[bands.length - 1], i;
    for (i = 0; i < bands.length; i++) {
      if (n >= bands[i].n0 && n <= bands[i].n1) { band = bands[i]; break; }
    }
    var span = Math.max(1, band.n1 - band.n0);
    var t = Math.max(0, Math.min(1, (n - band.n0) / span));
    var mi = modeIndex(id);
    return {
      mode: id, n: n,
      w: band.w, h: band.h,
      cars: Math.round(lerp(band.cars[0], band.cars[1], t)),
      free: band.free,
      pillars: band.pillars,
      depth: Math.round(lerp(band.depth[0], band.depth[1], t)),
      lenMin: 2, lenMax: band.lenMax, len3: band.len3,
      focus: 1,
      /* 씨앗 — 모드·판마다 겹치지 않게 */
      seed: ((mi * 100000) + n * 7919 + 20261215) >>> 0
    };
  }

  /* 목표에 가장 가까운 판 하나를 고른다 */
  function buildBest(spec, tries) {
    var best = null, bestScore = -1e9, t;
    tries = tries || 24;
    for (t = 0; t < tries; t++) {
      var s = buildOne({
        w: spec.w, h: spec.h, cars: spec.cars, free: spec.free,
        pillars: spec.pillars, lenMin: spec.lenMin || 2, lenMax: spec.lenMax || 3,
        len3: spec.len3 || 0, focus: spec.focus,
        seed: (spec.seed + t * 7919) >>> 0
      });
      if (s.cars.length < spec.cars) continue;
      var a = analyze(s);
      if (!a.solved) continue;
      var score = 0;
      score -= Math.abs(a.cars - spec.cars) * 40;
      score -= Math.abs(a.free - spec.free) * 12;
      score -= Math.abs(a.depth - spec.depth) * 5;
      if (a.depth < spec.depth) score -= (spec.depth - a.depth) * 2;
      if (a.free < 2) score -= 20;
      if (!best || score > bestScore) { best = { stage: s, stats: a }; bestScore = score; }
    }
    return best;
  }

  /* 개발용 — 판 데이터 파일이 없을 때 그 자리에서 빚는다 */
  function generate(mode, n) {
    var spec = specFor(mode, n);
    var best = buildBest(spec, 8);
    return best ? best.stage : null;
  }

  /* ---------------------------------------------------- 글자로 줄이기
     판 데이터는 stages-<모드>.js 에 들어가므로 짧게 적는다.
       cars: [r, c, len, 방향(0=위 1=아래 2=왼 3=오), 차종, 색]
       pillars: [[r,c], …]                                                     */
  function encodeStage(stage) {
    return {
      w: stage.w,
      h: stage.h,
      c: stage.cars.map(function (car) {
        return [car.r, car.c, car.len, DIR_LIST.indexOf(car.dir),
                Math.max(0, KINDS.indexOf(car.kind)), Math.max(0, COLORS.indexOf(car.color))];
      }),
      p: (stage.pillars || []).map(function (p) { return [p[0], p[1]]; })
    };
  }

  function decodeStage(enc) {
    return {
      w: enc.w,
      h: enc.h,
      cars: enc.c.map(function (a) {
        return { r: a[0], c: a[1], len: a[2], dir: DIR_LIST[a[3] % 4],
                 kind: KINDS[a[4] % KINDS.length], color: COLORS[a[5] % COLORS.length] };
      }),
      pillars: (enc.p || []).map(function (p) { return [p[0], p[1]]; })
    };
  }

  global.CarOutGen = {
    DIRS: DIRS,
    DIR_LIST: DIR_LIST,
    COLORS: COLORS,
    KINDS: KINDS,
    MODES: MODES,
    TOTAL: TOTAL,
    BANDS: BANDS,
    cellList: cellList,
    headOf: headOf,
    pathOf: pathOf,
    bbox: bbox,
    analyze: analyze,
    buildOne: buildOne,
    buildBest: buildBest,
    specFor: specFor,
    generate: generate,
    modeIndex: modeIndex,
    modeOf: modeOf,
    encodeStage: encodeStage,
    decodeStage: decodeStage,
    mulberry32: mulberry32
  };
})(window);

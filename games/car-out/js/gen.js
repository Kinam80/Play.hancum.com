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

   2026-12-15 4차 — 같은 방향 연속 배치(줄줄이·나란히) 금지 + 네 모드 한 단계 더 꼬기
     · "한 방향으로 차가 2대 이상 연속으로 붙어 있는 판이 스테이지마다 있다"는 지적.
       놓을 자리를 고를 때 **같은 축(가로·세로) 차와 몸통이 맞닿는 자리를 아예 막는다**.
       맞닿음은 앞뒤로 이어 붙는 것(한 행에 0000 / 한 열에 0000)과 옆줄로 나란히
       붙는 것(0000 위아래) 둘 다 센다. 새 차가 같은 축 차와 한 대도 맞닿지 않게만
       놓으므로, 어떤 판도 같은 방향 연속 배치가 **2대를 넘지 않는다**(구조적 보장).
     · 그 자리가 없어 판을 다 못 채울 때만 '한 대와만 맞닿는' 자리를 허용한다.
       이때도 맞닿는 그 차가 이미 다른 차와 맞닿아 있으면 막으므로, **3대 연속은
       어떤 판에도 나오지 않는다**. 허용한 횟수는 buildBest 가 세어 감점한다.
     · 줄줄이·나란히가 막히면 얽힘은 자연히 90° 교차로 몰린다. 그래서 90° 교차
       가중치를 올리고(TANGLE.cross), 네 모드 모두 처음 열린 차를 한 대씩 줄였다
       (쉬움 4→3, 노멀 3→2, 하드·헬 2). 사슬 깊이 목표도 모드마다 1~2겹 올렸다.

   2026-12-15 3차 — 교차 얽힘(90° 인터락) 강화
     · 판이 쉽게 느껴지던 두 가지를 고쳤다.
       1) 같은 방향 차가 나란히 서고 바깥을 향해 있어 겉부터 톡톡 누르면 빠졌다
          → 놓을 자리를 고를 때 **막으려는 차와 수직(90°)으로 교차하는 자리**에
            큰 점수를 주고, 같은 방향으로 옆에 붙는 자리에는 감점을 준다.
            사슬이 이어질 때마다 축이 번갈아 서므로 사슬이 지그재그로 얽힌다.
       2) 처음 열린 차가 5~6대라 시작부터 줄줄이 빠졌다
          → 목표 열린 차 수를 쉬움 3~4 · 노멀 3 · 하드 2~3 · 헬 2~3 으로 낮췄다.
     · 머리가 바깥 테두리가 아니라 판 안쪽을 향하는 자리(앞길이 긴 자리)를
       좋아한다. 앞길이 길면 뒤에 놓이는 차가 막을 기회가 많아 사슬이 깊어진다.
     · analyze() 가 90° 막힘 비율·나란한 막힘 비율·옆에 붙은 같은 방향 차를
       함께 세고, buildBest 가 그중 가장 얽힌 판을 고른다.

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

  /* 얽힘 점수 — 놓을 자리를 고를 때 더하는 값. 크면 그만큼 더 얽힌다. */
  var TANGLE = {
    cross: 36,     /* 막으려는 차와 90° 로 교차하는 자리 (클수록 지그재그 사슬) */
    parallel: 22,  /* 같은 방향으로 막는 자리 (나란히 줄 서는 판) */
    beside: 26,    /* 같은 방향 차 옆에 나란히 붙는 자리 */
    touch: 150,    /* 같은 방향 차와 맞닿는 자리 — 연속 배치라 함부로 쓰지 않는다 */
    inward: 18,    /* 머리가 판 안쪽을 향하는 자리(앞길 3칸 이상) */
    shortPath: 34, /* 머리가 테두리 바로 앞을 보는 자리(앞길 1칸) */
    multi: 20,     /* 한 자리로 두 대 이상을 동시에 막는 자리 */
    look: 46,      /* 이 차를 놓은 뒤 사슬을 이어 갈 수 있는가 (아래 설명) */
    lookMore: 9,   /* 이어 갈 자리가 여러 곳이면 그만큼 더 */
    dead: 58,      /* 놓고 나면 사슬을 이을 데가 없는 자리 */
    weight: 8      /* buildBest 가 판을 고를 때 90° 막힘 비율에 주는 무게 */
  };

  /* ------------------------------------------------------------------
     사슬이 막다른 골목에 들지 않게 하는 계산.

     차는 놓는 순간 '머리에서 주차장 밖까지'가 비어 있어야 한다. 그래서
     지금 사슬 끝(열린 차)의 앞길을 가로지르는 차를 놓으려면, 그 차가 선
     줄(가로 혹은 세로)이 테두리까지 통째로 비어 있어야 한다. 판이 차오를수록
     그런 빈 줄이 사라져 사슬이 끊긴다.

     그래서 놓기 전에 미리 센다 — 이 차를 놓으면 그 차의 앞길 칸들 중
     몇 칸이 '수직으로 테두리까지 뚫린 칸'인가(look). 하나도 없으면 그 차는
     사슬의 마지막 차가 되고, 그만큼 열린 차가 하나 늘어난다.
     ------------------------------------------------------------------ */
  function rayTables(grid, w, h) {
    var up = [], dn = [], lf = [], rt = [], r, c, run;
    for (r = 0; r < h; r++) {
      up.push(new Array(w)); dn.push(new Array(w));
      lf.push(new Array(w)); rt.push(new Array(w));
    }
    for (c = 0; c < w; c++) {
      run = true;
      for (r = 0; r < h; r++) { up[r][c] = run; if (grid[r][c]) run = false; }
      run = true;
      for (r = h - 1; r >= 0; r--) { dn[r][c] = run; if (grid[r][c]) run = false; }
    }
    for (r = 0; r < h; r++) {
      run = true;
      for (c = 0; c < w; c++) { lf[r][c] = run; if (grid[r][c]) run = false; }
      run = true;
      for (c = w - 1; c >= 0; c--) { rt[r][c] = run; if (grid[r][c]) run = false; }
    }
    return { up: up, dn: dn, lf: lf, rt: rt };
  }

  /* 이 차를 놓은 뒤, 그 차의 앞길을 수직으로 가로지를 수 있는 칸이 몇 개인가 */
  function crossLook(R, path, ax, w, h) {
    var n = 0;
    for (var i = 0; i < path.length; i++) {
      var r = path[i][0], c = path[i][1];
      if (ax === 'h') {
        if ((r > 0 && R.up[r][c]) || (r < h - 1 && R.dn[r][c])) n++;
      } else {
        if ((c > 0 && R.lf[r][c]) || (c < w - 1 && R.rt[r][c])) n++;
      }
    }
    return n;
  }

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

  /* 이웃 칸 넷 */
  var N4 = [[-1, 0], [1, 0], [0, -1], [0, 1]];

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

    /* 같은 축 차끼리 맞닿은 정도 — 이 함수는 '줄줄이'(앞뒤로 이어 붙기)와
       '나란히'(바로 옆줄)를 함께 본다. 맞닿은 덩어리 중 가장 큰 것이
       '같은 방향 연속 배치 최대 길이'다. */
    var adjMax = 0, adjPairs = 0, adjCars = 0;
    (function () {
      var nb = [], cnt = new Array(cars.length), i2, j2, k2;
      for (i2 = 0; i2 < cars.length; i2++) nb.push({});
      for (i2 = 0; i2 < cars.length; i2++) {
        var cl = cellList(cars[i2]), ax = DIRS[cars[i2].dir].ax;
        for (j2 = 0; j2 < cl.length; j2++) {
          for (k2 = 0; k2 < 4; k2++) {
            var nr = cl[j2][0] + N4[k2][0], nc = cl[j2][1] + N4[k2][1];
            if (nr < 0 || nr >= h || nc < 0 || nc >= w) continue;
            var gv = grid[nr][nc];
            if (gv <= 0 || gv === i2 + 1) continue;
            var o = gv - 1;
            if (DIRS[cars[o].dir].ax !== ax) continue;
            if (!nb[i2][o]) { nb[i2][o] = true; nb[o][i2] = true; adjPairs++; }
          }
        }
      }
      for (i2 = 0; i2 < cars.length; i2++) cnt[i2] = Object.keys(nb[i2]).length;
      adjCars = cnt.filter(function (v) { return v > 0; }).length;
      var seen = {};
      for (i2 = 0; i2 < cars.length; i2++) {
        if (seen[i2]) continue;
        var stack = [i2], size = 0;
        seen[i2] = true;
        while (stack.length) {
          var v = stack.pop();
          size++;
          for (var o2 in nb[v]) if (!seen[+o2]) { seen[+o2] = true; stack.push(+o2); }
        }
        if (size > adjMax) adjMax = size;
      }
    })();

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
    var pairs = 0, crossPairs = 0, crossBlocked = 0;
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
    /* 얽힘 성적 — 90° 로 막는가, 같은 방향으로 막는가 */
    var axOf = function (idx) { return DIRS[cars[idx].dir].ax; };
    for (i = 0; i < cars.length; i++) {
      var anyCross = false;
      for (var bk in blockers[i]) {
        pairs++;
        if (axOf(+bk) !== axOf(i)) { crossPairs++; anyCross = true; }
      }
      if (anyCross) crossBlocked++;
    }
    /* 옆에 나란히 붙은 같은 방향 차 */
    var besideCnt = 0;
    for (i = 0; i < cars.length; i++) {
      var hit = false, cl = cellList(cars[i]);
      for (j = 0; j < cl.length && !hit; j++) {
        for (k = 0; k < 4; k++) {
          var nr = cl[j][0] + N4[k][0], nc = cl[j][1] + N4[k][1];
          if (nr < 0 || nr >= h || nc < 0 || nc >= w) continue;
          for (var q = 0; q < cars.length; q++) {
            if (q === i || axOf(q) !== axOf(i)) continue;
            var side = DIRS[cars[i].dir].ax === 'v' ? (nc !== cl[j][1]) : (nr !== cl[j][0]);
            if (!side) continue;
            var cq = cellList(cars[q]), onIt = false;
            for (var m2 = 0; m2 < cq.length; m2++) if (cq[m2][0] === nr && cq[m2][1] === nc) onIt = true;
            if (onIt) { hit = true; break; }
          }
          if (hit) break;
        }
      }
      if (hit) besideCnt++;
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

    /* 줄줄이 — 같은 줄에서 앞뒤로 맞닿은 같은 축 차가 이어지는 최대 수
       나란히 — 바로 옆 줄에서 범위가 겹치며 맞닿은 같은 축 차가 이어지는 최대 수
       (맞닿은 차끼리만 잇는다. 두 줄 건너 이어진 것처럼 보이는 것은 세지 않는다.) */
    var lineMax = 0, stackMax = 0;
    (function () {
      var n = cars.length, q1, q2, k1;
      var e2eN = [], sideN = [];
      for (q1 = 0; q1 < n; q1++) { e2eN.push({}); sideN.push({}); }
      for (q1 = 0; q1 < n; q1++) {
        var a1 = bbox(cars[q1]), ax1 = DIRS[cars[q1].dir].ax;
        for (q2 = q1 + 1; q2 < n; q2++) {
          if (DIRS[cars[q2].dir].ax !== ax1) continue;
          var b1 = bbox(cars[q2]);
          if (ax1 === 'h') {
            if (a1.r0 === b1.r0 && (a1.c1 + 1 === b1.c0 || b1.c1 + 1 === a1.c0)) {
              e2eN[q1][q2] = true; e2eN[q2][q1] = true;
            }
            if (Math.abs(a1.r0 - b1.r0) === 1 && a1.c1 >= b1.c0 && b1.c1 >= a1.c0) {
              sideN[q1][q2] = true; sideN[q2][q1] = true;
            }
          } else {
            if (a1.c0 === b1.c0 && (a1.r1 + 1 === b1.r0 || b1.r1 + 1 === a1.r0)) {
              e2eN[q1][q2] = true; e2eN[q2][q1] = true;
            }
            if (Math.abs(a1.c0 - b1.c0) === 1 && a1.r1 >= b1.r0 && b1.r1 >= a1.r0) {
              sideN[q1][q2] = true; sideN[q2][q1] = true;
            }
          }
        }
      }
      function biggest(adj) {
        var seen = {}, best = 0, st2, sz, v, o3;
        for (var s2 = 0; s2 < n; s2++) {
          if (seen[s2]) continue;
          seen[s2] = true; st2 = [s2]; sz = 0;
          while (st2.length) {
            v = st2.pop(); sz++;
            for (o3 in adj[v]) if (!seen[+o3]) { seen[+o3] = true; st2.push(+o3); }
          }
          if (sz > best) best = sz;
        }
        return best;
      }
      lineMax = biggest(e2eN);
      stackMax = biggest(sideN);
    })();

    return {
      cars: cars.length,
      pillars: (stage.pillars || []).length,
      free: freeAtStart.length,
      freeList: freeAtStart,
      depth: maxDepth,
      solved: order.length === cars.length,
      order: order,
      pairs: pairs,
      cross: crossPairs,
      crossRatio: pairs ? crossPairs / pairs : 0,
      crossBlocked: crossBlocked,
      crossBlockedRatio: cars.length ? crossBlocked / cars.length : 0,
      beside: besideCnt,
      besideRatio: cars.length ? besideCnt / cars.length : 0,
      adjMax: adjMax,
      adjPairs: adjPairs,
      adjRatio: cars.length ? adjCars / cars.length : 0,
      lineMax: lineMax,
      stackMax: stackMax,
      perCar: cars.length ? pairs / cars.length : 0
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
    var deg = {};                    /* 차마다 같은 축으로 맞닿은 차들 */
    var pairSteps = 0;              /* 연속 배치를 피할 수 없어 맞닿게 놓은 횟수 */
    var triSteps = 0;               /* ㄱ자(같은 줄 2대 + 옆 1대)로 놓은 횟수 */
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
              /* 같은 축 차와 맞닿는 자리 — 앞뒤로 이어 붙든(줄줄이) 옆줄로
                 나란히 붙든(나란히) 같은 방향 연속 배치다. touch 에 모아 두고
                 고를 때 아예 막는다(아래 choose 의 연속 배치 규칙). */
              var besideSet = {}, besideCnt = 0, touchSet = {}, touch = [], touchSide = {};
              for (k = 0; k < body.length; k++) {
                for (var bd = 0; bd < 4; bd++) {
                  var nr2 = body[k][0] + N4[bd][0], nc2 = body[k][1] + N4[bd][1];
                  if (nr2 < 0 || nr2 >= h || nc2 < 0 || nc2 >= w) continue;
                  var gv = grid[nr2][nc2];
                  if (gv <= 0) continue;
                  var oid = gv - 1;
                  if (DIRS[cars[oid].dir].ax !== DIRS[dir].ax) continue;
                  var sideOff = DIRS[dir].ax === 'v' ? (nc2 !== body[k][1]) : (nr2 !== body[k][0]);
                  if (!touchSet[oid]) { touchSet[oid] = true; touch.push(oid); touchSide[oid] = sideOff; }
                  else if (sideOff) touchSide[oid] = true;
                  if (sideOff && !besideSet[oid]) { besideSet[oid] = true; besideCnt++; }
                }
              }
              out.push({ r: rr, c: cc, len: len, dir: dir, ax: DIRS[dir].ax,
                         body: body, path: path, blocks: list, beside: besideCnt,
                         touch: touch, touchSide: touchSide });
            }
          }
        }
      }
      return out;
    }

    var T = spec.tangle || TANGLE;
    var guard = 0;
    var relax = 1;
    while (cars.length < spec.cars && guard++ < spec.cars * 16) {
      /* 판이 차오를수록 '안쪽을 향하기'·'나란히 붙지 않기'는 조금씩 풀어 준다.
         마지막 몇 대는 빈 자리가 거의 없어서, 그대로 밀면 판을 다 못 채운다.
         90° 교차는 끝까지 그대로 본다(그게 이 판의 성질이다). */
      relax = 1 - (spec.relax == null ? 0.55 : spec.relax) * (cars.length / spec.cars);
      var pool = candidates();
      if (!pool.length) break;
      var rays = rayTables(grid, w, h);
      for (var pk = 0; pk < pool.length; pk++) {
        pool[pk].look = crossLook(rays, pool[pk].path, pool[pk].ax, w, h);
      }
      var openNow = Object.keys(freeDepth).length;

      /* 점수로 하나 고르기 — 넘겨받은 후보들 중에서만 */
      function choose(list) {
      var best = null, bestScore = -1e9;
      for (var ci = 0; ci < list.length; ci++) {
        var cd = list[ci];
        var nb = 0, nDep = -1, j;
        for (j = 0; j < cd.blocks.length; j++) {
          var dv = freeDepth[cd.blocks[j]];
          if (dv != null) { nb++; nDep = Math.max(nDep, dv); }
        }

        /* ---- 얽힘 점수: 이 자리가 얼마나 꼬여 있는가 ----
           · 막으려는 차와 90° 로 교차하면 사슬이 축을 바꾸며 지그재그로 자란다
           · 같은 방향(평행)으로 막거나 옆에 붙으면 나란히 줄 선 판이 된다
           · 앞길이 길면 머리가 판 안쪽을 향해 뒤에 놓일 차가 막을 기회가 많다 */
        var crossN = 0, parN = 0;
        for (j = 0; j < cd.blocks.length; j++) {
          if (DIRS[cars[cd.blocks[j]].dir].ax === cd.ax) parN++; else crossN++;
        }
        var pl = cd.path.length;
        var tb = crossN * T.cross - parN * T.parallel - cd.beside * T.beside;
        if (pl >= 3) tb += (T.inward + Math.min(pl - 3, 3) * 3) * relax;
        else if (pl <= 1) tb -= T.shortPath * relax;
        if (cd.blocks.length >= 2) tb += T.multi;
        /* 놓고 나서도 사슬을 이어 갈 수 있는 자리인가 */
        if (cd.look) tb += T.look + Math.min(cd.look - 1, 4) * T.lookMore;
        else tb -= T.dead;

        var sc;
        if (nb === 1) {
          /* 사슬을 한 칸 깊게 — 가장 깊은 끝에서 이어 자란다.
             깊이 가산에는 상한을 둔다(depCap). 상한이 없으면 사슬이 깊어진 뒤로는
             어떤 자리도 '사슬 잇기'의 점수를 이기지 못해, 두 사슬을 합쳐
             열린 차를 줄이는 수(220)를 아예 고르지 않는다. */
          var dep = Math.min(nDep, spec.depCap == null ? 12 : spec.depCap);
          sc = focus ? 70 + dep * 7 : 100 - dep * 6;
          sc += Math.min(cd.path.length, 6) * 3;
          sc += (cd.len === 3 ? len3 : -len3 * 0.5);
          if (cd.blocks.length > 1) sc -= focus ? 8 : 25;
        } else if (nb >= 2) {
          /* 두 사슬을 하나로 — 열린 차를 실제로 줄이는 유일한 수다.
             목표보다 열려 있으면 사슬 잇기보다 훨씬 비싸게 친다. */
          sc = (openNow > freeTarget) ? 420 + nb * 12 : 5;
          sc += Math.min(cd.path.length, 4) * 2;
        } else {
          /* 새 사슬 — 목표보다 열린 차가 많아지지 않게 연다. 남은 자리(R)로
             지금 열린 수를 목표까지 다시 줄일 수 있어야 한다(합치기 한 번에 하나씩).
             빈 자리가 거의 없어 사슬을 이을 데가 없을 때만 slack 만큼 넘긴다. */
          var R = spec.cars - cars.length - 1;
          var need = (openNow + 1) - freeTarget;
          if (need > R) continue;
          var slack = spec.slack == null ? 2 : spec.slack;
          if (openNow >= freeTarget + slack) continue;
          sc = (openNow >= freeTarget)
            ? 30 + Math.min(cd.path.length, 3) * 2
            : 95 + Math.min(cd.path.length, 5) * 6;
          sc += (cd.len === 3 ? len3 : -len3 * 0.5);
        }
        sc += tb;
        sc -= cd.touch.length * T.touch;
        sc += rng() * 10;
        if (sc > bestScore) { bestScore = sc; best = cd; }
      }
        return best;
      }

      /* 연속 배치 규칙 — 같은 방향 차와 맞닿는 자리를 먼저 막는다.
         1) 맞닿지 않는 자리 (기본)
         2) 한 대와만 맞닿는 자리 (= 2대 연속 · 짝)
         3) 두 대와 맞닿되 그 두 대끼리 안 맞닿는 자리 (= ㄱ자. 같은 줄 3대도,
            나란히 3대도 아니다)
         그 밖(같은 줄에 3대 · 나란히 3대)은 아예 쓰지 않는다. */
      var strict = [], loose = [], tri = [];
      function degN(i3) {
        var o3 = deg[i3], n3 = 0, k3;
        if (o3) for (k3 in o3) if (o3[k3]) n3++;
        return n3;
      }
      for (var pi = 0; pi < pool.length; pi++) {
        var cd2 = pool[pi], tc = cd2.touch;
        if (!tc.length) { strict.push(cd2); continue; }
        if (tc.length === 1 && degN(tc[0]) === 0) { loose.push(cd2); continue; }
        if (tc.length !== 2) continue;
        var a0 = tc[0], a1 = tc[1];
        if (degN(a0) || degN(a1)) continue;                       /* 이미 짝 → 4대가 된다 */
        if (deg[a0] && deg[a0][a1]) continue;                     /* 두 대가 맞닿음 = 3대 */
        var side0 = cd2.touchSide[a0], side1 = cd2.touchSide[a1];
        if (side0 === side1) continue;      /* 둘 다 옆(나란히 3대) 또는 둘 다 앞뒤(같은 줄 3대) */
        var sameLine = cd2.ax === 'h'
          ? (cars[a0].r === cars[a1].r && cars[a0].r === cd2.r)
          : (cars[a0].c === cars[a1].c && cars[a0].c === cd2.c);
        if (sameLine) continue;                                   /* 같은 줄 3대 */
        tri.push(cd2);
      }
      var best = choose(strict);
      if (!best && loose.length) { best = choose(loose); pairSteps++; }
      if (!best && tri.length) { best = choose(tri); triSteps++; }
      if (!best) break;

      /* 놓기 */
      var id = cars.length;
      cars.push({ r: best.r, c: best.c, len: best.len, dir: best.dir });
      for (i = 0; i < best.body.length; i++) grid[best.body[i][0]][best.body[i][1]] = id + 1;
      for (i = 0; i < best.path.length; i++) {
        var kk = keyOf(best.path[i][0], best.path[i][1]);
        (pathOwners[kk] || (pathOwners[kk] = [])).push(id);
      }
      /* 같은 축 맞닿음 — 3대 연속을 막는 근거 */
      deg[id] = {};
      for (i = 0; i < best.touch.length; i++) {
        deg[id][best.touch[i]] = true;
        (deg[best.touch[i]] || (deg[best.touch[i]] = {}))[id] = true;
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

    return { w: w, h: h, cars: cars, pillars: pillars, pairs: pairSteps, tri: triSteps };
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
    /* 쉬움 — 차 15~20대 · 열린 차 3→2대. 빈 칸이 조금씩 줄고 사슬은 5~10겹. */
    easy: [
      { n0: 1,  n1: 25,  w: 7,  h: 10, cars: [15, 15], free: 3, pillars: 0, depth: [5, 5],  lenMax: 3, len3: -4 },
      { n0: 26, n1: 50,  w: 7,  h: 10, cars: [16, 16], free: 3, pillars: 0, depth: [7, 7],  lenMax: 3, len3: -4 },
      { n0: 51, n1: 75,  w: 8,  h: 10, cars: [18, 18], free: 3, pillars: 1, depth: [8, 8],  lenMax: 3, len3: -4 },
      { n0: 76, n1: 100, w: 9,  h: 10, cars: [20, 20], free: 2, pillars: 1, depth: [10, 10], lenMax: 3, len3: -4 }
    ],
    /* 노멀 — 차 25~30대 · 열린 차 3→2대. 기둥 둘, 사슬 10~16겹. */
    normal: [
      { n0: 1,  n1: 25,  w: 10, h: 13, cars: [25, 25], free: 3, pillars: 2, depth: [10, 10], lenMax: 3, len3: -6 },
      { n0: 26, n1: 50,  w: 10, h: 14, cars: [26, 26], free: 2, pillars: 2, depth: [12, 12], lenMax: 3, len3: -6 },
      { n0: 51, n1: 75,  w: 11, h: 14, cars: [28, 28], free: 2, pillars: 2, depth: [14, 14], lenMax: 3, len3: -6 },
      { n0: 76, n1: 100, w: 11, h: 15, cars: [30, 30], free: 2, pillars: 2, depth: [16, 16], lenMax: 3, len3: -6 }
    ],
    /* 하드 — 차 35~40대 · 열린 차 2대(실제 4대까지). 기둥 둘~셋, 사슬 18~24겹. 차는 두 칸짜리. */
    hard: [
      { n0: 1,  n1: 25,  w: 12, h: 16, cars: [35, 35], free: 2, pillars: 2, depth: [16, 16], lenMax: 2, len3: 0 },
      { n0: 26, n1: 50,  w: 12, h: 17, cars: [36, 36], free: 2, pillars: 2, depth: [18, 18], lenMax: 2, len3: 0 },
      { n0: 51, n1: 75,  w: 13, h: 17, cars: [38, 38], free: 2, pillars: 3, depth: [20, 20], lenMax: 2, len3: 0 },
      { n0: 76, n1: 100, w: 13, h: 19, cars: [40, 40], free: 2, pillars: 3, depth: [22, 22], lenMax: 2, len3: 0 }
    ],
    /* 헬 — 차 45~50대 · 열린 차 2대(실제 4대까지). 사슬 22~28겹. 더 빽빽하면 생성기가 막다른 골목에 든다. */
    hell: [
      { n0: 1,  n1: 25,  w: 14, h: 20, cars: [45, 45], free: 2, pillars: 3, depth: [24, 24], lenMax: 2, len3: 0 },
      { n0: 26, n1: 50,  w: 14, h: 21, cars: [46, 46], free: 2, pillars: 2, depth: [27, 27], lenMax: 2, len3: 0 },
      { n0: 51, n1: 75,  w: 14, h: 22, cars: [48, 48], free: 2, pillars: 3, depth: [30, 30], lenMax: 2, len3: 0 },
      { n0: 76, n1: 100, w: 14, h: 23, cars: [50, 50], free: 2, pillars: 3, depth: [34, 34], lenMax: 2, len3: 0 }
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

  /* 씨앗 섞기 — 씨앗 a 와 번호 b 로 서로 독립적인 씨앗을 만든다.
     2026-12-25: 예전에는 시도마다 spec.seed + t*7919, 판마다 spec.seed = … + n*7919
     처럼 '더하기'만 했다. 그래서 n+1 판의 씨앗들이 n 판의 씨앗들과 98% 겹쳐
     (n+1 판의 t번째 = n 판의 t+1번째), 이웃한 판이 같은 후보 풀에서 같은 최고점
     판을 골라 1~15번이 똑같은 배치가 됐다. 이제는 (씨앗, 번호)를 해시해 섞는다. */
  function seedMix(a, b) {
    var h = (a ^ Math.imul((b | 0) + 1, 0x9E3779B1)) >>> 0;
    h = Math.imul(h ^ (h >>> 16), 0x85EBCA6B) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 0xC2B2AE35) >>> 0;
    return (h ^ (h >>> 16)) >>> 0;
  }

  /* 목표에 가장 가까운 판 하나를 고른다 */
  function buildBest(spec, tries) {
    var best = null, bestScore = -1e9, t;
    tries = tries || 24;
    for (t = 0; t < tries; t++) {
      var s = buildOne(Object.assign({}, spec, { seed: seedMix(spec.seed, t) }));
      if (s.cars.length < spec.cars) continue;
      var a = analyze(s);
      if (!a.solved) continue;
      var score = 0;
      score -= Math.abs(a.cars - spec.cars) * 40;
      score -= Math.abs(a.free - spec.free) * 12;
      score -= Math.abs(a.depth - spec.depth) * 60;
      if (a.depth < spec.depth) score -= (spec.depth - a.depth) * 10;
      if (a.free < 2) score -= 20;
      /* 같은 목표를 채운 판이 여럿이면 그중 가장 얽힌 판을 쓴다 */
      var T2 = spec.tangle || TANGLE;
      score += a.crossRatio * (T2.weight * 50);      /* 90° 막힘 비율 */
      score += a.crossBlockedRatio * 160;            /* 수직으로 막힌 차의 비율 */
      score -= a.besideRatio * 90;                   /* 옆에 붙은 같은 방향 차 */
      score += Math.min(a.perCar, 3) * 10;           /* 차당 막는 차 */
      /* 같은 방향 연속 배치 — 2대도 없는 판을 고르고, 3대는 아예 쓰지 않는다 */
      score -= a.adjPairs * 200;
      score -= (s.pairs || 0) * 60;
      score -= (s.tri || 0) * 500;
      score += a.adjMax <= 1 ? 80 : (a.adjMax === 2 ? -420 : -1200);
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
    seedMix: seedMix,
    generate: generate,
    modeIndex: modeIndex,
    modeOf: modeOf,
    encodeStage: encodeStage,
    decodeStage: decodeStage,
    mulberry32: mulberry32
  };
})(window);

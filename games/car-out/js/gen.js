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
    var g = [], r;
    for (r = 0; r < h; r++) {
      var row = [];
      for (var c = 0; c < w; c++) row.push(0);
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
    var byId = cars.length;
    /* 지금 판(grid) 기준으로 막는 관계를 모은다 */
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
    function dOf(i, seen) {
      if (depth[i] != null) return depth[i];
      if (seen[i]) return 0;
      seen[i] = true;
      var mx = 0, any = false;
      for (var k in blockers[i]) { any = true; mx = Math.max(mx, dOf(+k, seen)); }
      depth[i] = any ? mx + 1 : 0;
      return depth[i];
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
      order: order,
      byId: byId
    };
  }

  /* ------------------------------------------------------------- 빚기 */
  function buildOne(spec) {
    var w = spec.w, h = spec.h;
    var rng = mulberry32(spec.seed);
    var grid = makeGrid(w, h);
    var pillars = [];
    var cars = [];
    var pathOwners = {};            /* 'r*w+c' → 그 칸을 앞길로 쓰는 차 번호들 */
    var freeSet = {};               /* 지금 앞길이 빈 차 */
    var depthOf = [];
    var chain = [];                 /* 사슬 번호 → 지금 열려 있는 끝 차 번호 */
    var lenMin = spec.lenMin || 2, lenMax = spec.lenMax || 3;
    var i, r, c, l;

    /* 기둥 — 차가 놓이기 전에 자리를 잡아 둔다. 기둥은 영영 안 움직이므로
       앞길 검사에서 그냥 '막힌 칸'으로 취급된다. */
    for (i = 0; i < (spec.pillars || 0); i++) {
      var tries = 0, placed = false;
      while (tries++ < 60 && !placed) {
        r = Math.floor(rng() * h); c = Math.floor(rng() * w);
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
              var body = [], ok = true, k;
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

    function minFreeDepth() {
      var m = 1e9;
      for (var id in freeSet) if (freeSet[id]) m = Math.min(m, depthOf[+id] || 0);
      return m === 1e9 ? 0 : m;
    }

    for (var step = 0; step < spec.cars; step++) {
      var pool = candidates(), ci;
      var wantRoot = step < spec.chains;

      /* 후보마다 '무엇을 막는지'와 '제 앞길이 얼마나 남았는지'를 붙인다 */
      for (ci = 0; ci < pool.length; ci++) {
        var cd0 = pool[ci];
        cd0.freeBlocks = 0; cd0.fbId = -1;
        for (var bj = 0; bj < cd0.blocks.length; bj++) {
          if (freeSet[cd0.blocks[bj]]) { cd0.freeBlocks++; cd0.fbId = cd0.blocks[bj]; }
        }
      }

      var picks = [], total = 0;
      if (wantRoot) {
        /* 사슬의 끝 — 아무도 막지 않는 차로 사슬을 연다 */
        for (ci = 0; ci < pool.length; ci++) {
          var cr = pool[ci];
          if (cr.blocks.length !== 0) continue;
          var wr = cr.path.length >= 2 ? 1.2 : (cr.path.length === 1 ? 1 : 0.5);
          if (cr.len === 3) wr *= (w >= 7 ? 0.95 : 0.7);
          picks.push({ cd: cr, w: wr }); total += wr;
        }
      } else {
        /* 지금 열려 있는 차들 — 얕은 것부터 고르게 자라게 */
        var tips = [];
        for (var tid in freeSet) {
          if (!freeSet[tid]) continue;
          var tcar = cars[+tid];
          if (!tcar) continue;
          if (pathOf(tcar, w, h).length < 1) continue;   /* 가장자리에 붙어 영영 못 막는 끝 */
          tips.push(+tid);
        }
        tips.sort(function (a, b) { return (depthOf[a] || 0) - (depthOf[b] || 0); });

        for (var ti = 0; ti < tips.length && !picks.length; ti++) {
          var tip = tips[ti];
          for (ci = 0; ci < pool.length; ci++) {
            var ct = pool[ci];
            if (ct.fbId !== tip) continue;
            /* 이 차를 놓으면 그 끝을 막는다. 자기 앞길이 길수록 사슬이 더 자란다. */
            var wt = (ct.freeBlocks === 1 ? 1 : 0.4) * (ct.blocks.length === 1 ? 1 : 0.45);
            wt *= ct.path.length >= 3 ? 1.5 : (ct.path.length === 2 ? 1.2 : (ct.path.length === 1 ? 0.75 : 0.3));
            if (ct.len === 3) wt *= (w >= 7 ? 0.95 : 0.7);
            picks.push({ cd: ct, w: wt }); total += wt;
          }
        }

        /* 막을 끝이 없으면 이미 막힌 차만 막아 열린 수를 늘리지 않는다 */
        if (!picks.length) {
          for (ci = 0; ci < pool.length; ci++) {
            var cb = pool[ci];
            if (!cb.blocks.length || cb.freeBlocks) continue;
            var wb = 0.6 * (cb.path.length >= 2 ? 1 : 0.4);
            picks.push({ cd: cb, w: wb }); total += wb;
          }
        }
        /* 그래도 없으면 새 사슬 (열린 차 +1) */
        if (!picks.length) {
          for (ci = 0; ci < pool.length; ci++) {
            var cn = pool[ci];
            if (cn.blocks.length) continue;
            var wn = cn.path.length >= 2 ? 0.5 : 0.2;
            picks.push({ cd: cn, w: wn }); total += wn;
          }
        }
      }
      if (!picks.length) break;

      var roll = rng() * total, chosen = picks[picks.length - 1];
      for (ci = 0; ci < picks.length; ci++) {
        roll -= picks[ci].w;
        if (roll <= 0) { chosen = picks[ci]; break; }
      }
      var pick = chosen.cd;

      /* 놓기 */
      var id = cars.length;
      var car = { r: pick.r, c: pick.c, len: pick.len, dir: pick.dir };
      cars.push(car);
      for (i = 0; i < pick.body.length; i++) grid[pick.body[i][0]][pick.body[i][1]] = id + 1;
      for (i = 0; i < pick.path.length; i++) {
        var kk = keyOf(pick.path[i][0], pick.path[i][1]);
        (pathOwners[kk] || (pathOwners[kk] = [])).push(id);
      }
      var dep = 0;
      for (i = 0; i < pick.blocks.length; i++) dep = Math.max(dep, (depthOf[pick.blocks[i]] || 0) + 1);
      depthOf[id] = dep;
      freeSet[id] = true;
      for (i = 0; i < pick.blocks.length; i++) delete freeSet[pick.blocks[i]];
    }

    /* 색·차종 — 이웃한 차와 같은 색이 붙지 않게 */
    var used = {};
    for (i = 0; i < cars.length; i++) {
      var nb = {};
      var cells = cellList(cars[i]);
      for (var j = 0; j < cells.length; j++) {
        for (var di2 = 0; di2 < 4; di2++) {
          var dd = DIRS[DIR_LIST[di2]];
          var nr = cells[j][0] + dd.dr, nc = cells[j][1] + dd.dc;
          if (nr < 0 || nr >= h || nc < 0 || nc >= w) continue;
          for (var j2 = 0; j2 < cars.length; j2++) {
            if (j2 === i) continue;
            var cs2 = cellList(cars[j2]);
            for (var m2 = 0; m2 < cs2.length; m2++) {
              if (cs2[m2][0] === nr && cs2[m2][1] === nc) nb[cars[j2].color] = true;
            }
          }
        }
      }
      var tries2 = 0, pickCol = COLORS[Math.floor(rng() * COLORS.length)];
      while (tries2++ < 20 && nb[pickCol]) pickCol = COLORS[Math.floor(rng() * COLORS.length)];
      cars[i].color = pickCol;
      used[pickCol] = true;
      cars[i].kind = pickKind(cars[i], rng);
    }

    var stage = { w: w, h: h, cars: cars, pillars: pillars };
    return stage;
  }

  function pickKind(car, rng) {
    var roll = rng();
    if (car.len === 3) return roll < 0.42 ? 'bus' : (roll < 0.8 ? 'truck' : 'van');
    return roll < 0.52 ? 'sedan' : (roll < 0.82 ? 'suv' : 'van');
  }

  /* --------------------------------------------------- 스테이지 설계표
     8판 맛보기: 쉬움 2 · 노멀 2 · 하드 2 · 헬 2 (포털 확정 난이도 계단의
     앞부분만 잘라 온 느낌). 손이 익으면 빽빽한 판에서 스캔하는 재미. */
  var TIERS = [
    { id: 'easy', name: '쉬움', dot: '#4fae7c' },
    { id: 'normal', name: '노멀', dot: '#e0a23c' },
    { id: 'hard', name: '하드', dot: '#e0703c' },
    { id: 'hell', name: '헬', dot: '#d6455a' }
  ];

  var SPECS = [
    { n: 1, tier: 'easy', w: 4, h: 5, cars: 7, chains: 3, lenMin: 2, lenMax: 2, pillars: 0, seed: 20261215, note: '네 칸짜리 작은 주차장' },
    { n: 2, tier: 'easy', w: 5, h: 5, cars: 9, chains: 3, lenMin: 2, lenMax: 2, pillars: 0, seed: 20261217, note: '한 줄 더 늘어난 주차장' },
    { n: 3, tier: 'normal', w: 5, h: 6, cars: 11, chains: 3, lenMin: 2, lenMax: 3, pillars: 1, seed: 20261221, note: '기둥 하나, 긴 차 등장' },
    { n: 4, tier: 'normal', w: 6, h: 6, cars: 13, chains: 3, lenMin: 2, lenMax: 3, pillars: 1, seed: 20261225, note: '사슬이 다섯 겹' },
    { n: 5, tier: 'hard', w: 6, h: 7, cars: 14, chains: 3, lenMin: 2, lenMax: 3, pillars: 2, seed: 20261231, note: '빽빽해진 주차장' },
    { n: 6, tier: 'hard', w: 6, h: 8, cars: 15, chains: 2, lenMin: 2, lenMax: 3, pillars: 2, seed: 20270101, note: '열린 차가 둘뿐' },
    { n: 7, tier: 'hell', w: 7, h: 9, cars: 17, chains: 2, lenMin: 2, lenMax: 3, pillars: 2, seed: 20270107, note: '가장 넓고 빽빽한 판' },
    { n: 8, tier: 'hell', w: 7, h: 9, cars: 18, chains: 2, lenMin: 2, lenMax: 3, pillars: 3, seed: 20270111, note: '마지막 — 사슬이 아홉 겹' }
  ];

  function specFor(n) {
    for (var i = 0; i < SPECS.length; i++) if (SPECS[i].n === n) return SPECS[i];
    return SPECS[SPECS.length - 1];
  }

  function tierOf(id) {
    for (var i = 0; i < TIERS.length; i++) if (TIERS[i].id === id) return TIERS[i];
    return TIERS[0];
  }

  /* 목표에 가장 가까운 판 하나를 고른다 (차 수 → 열린 수 → 깊이 순) */
  function buildBest(spec, tries) {
    var best = null, bestScore = -1e9, t;
    tries = tries || 90;
    for (t = 0; t < tries; t++) {
      var s = buildOne({ w: spec.w, h: spec.h, cars: spec.cars, chains: spec.chains, lenMin: spec.lenMin, lenMax: spec.lenMax, pillars: spec.pillars, seed: (spec.seed + t * 7919) >>> 0 });
      var a = analyze(s);
      var score = 0;
      score -= Math.abs(a.cars - spec.cars) * 6;
      score -= Math.abs(a.free - spec.chains) * 5;
      score += Math.min(a.depth, 14) * 0.8;
      if (a.cars < spec.cars) score -= 3;
      if (a.free < 2) score -= 8;
      if (!best || score > bestScore) { best = { stage: s, stats: a }; bestScore = score; }
    }
    return best;
  }

  /* ---------------------------------------------------- 글자로 줄이기
     판 데이터는 stages.js 에 들어가므로 짧게 적는다.
       cars: [r, c, len, 방향(0=위 1=아래 2=왼 3=오), 차종, 색]
       pillars: [[r,c], …]                                                     */
  var KINDS = ['sedan', 'suv', 'van', 'truck', 'bus'];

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
    TIERS: TIERS,
    SPECS: SPECS,
    cellList: cellList,
    headOf: headOf,
    pathOf: pathOf,
    bbox: bbox,
    analyze: analyze,
    buildOne: buildOne,
    buildBest: buildBest,
    specFor: specFor,
    tierOf: tierOf,
    encodeStage: encodeStage,
    decodeStage: decodeStage,
    mulberry32: mulberry32
  };
})(window);

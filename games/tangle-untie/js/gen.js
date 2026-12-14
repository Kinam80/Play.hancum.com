/* =====================================================================
   TANGLE UNTIE — 꼬인 실 풀기 · 판 만들기 (gen.js)
   ---------------------------------------------------------------------
   판의 규칙
     · 구멍(peg) 하나에는 실끝 하나만 들어간다.
     · 실(rope) 하나는 구멍 두 개를 잇는다.
     · 실끝을 잡아 빈 구멍으로 옮기거나, 다른 실끝이 있는 구멍으로 끌어다
       놓으면 두 실끝이 자리를 맞바꾼다.
     · 두 실이 서로 가로지르면 '교차' 하나. 교차가 0이 되면 판이 풀린다.

   100% 풀리는 판을 만드는 방법 (거꾸로 놓기)
     ① 구멍을 도형(동그라미·네모·육각형·격자·두 겹 고리 …) 모양으로 놓는다.
     ② 그 구멍들 위에서 서로 가로지르지 않는 짝짓기(0교차 배치)를 먼저 만든다.
        - 볼록한 도형(원·다각형)은 둘레 순서대로 '괄호 짝짓기'를 하면 절대
          가로지르지 않는다(비껴가는 두 현은 둘레 순서가 엇갈릴 수 없다).
        - 격자·두 겹 고리는 가까운 짝부터 놓되 이미 놓은 실과 가로지르거나
          다른 구멍 위를 지나면 버린다.
     ③ 그 0교차 배치의 실끝 자리를 무작위로 섞어 교차를 만든다.
        실끝끼리 자리를 맞바꾸는 것만으로도 어떤 배치에서든 ③의 배치로
        돌아갈 수 있으므로(맞바꾸기 = 대칭군 전체를 움직인다) 판은 반드시 풀린다.
     ④ 교차 수가 그 단계의 목표 범위에 들 때까지 맞바꾸기를 오르내리며 고른다.
     ⑤ 실은 곡선(2차 베지어)으로 그리므로, 교차 계산도 '화면에 그리는 바로 그
        곡선'을 16토막으로 나눠 잰다. 그래서 보이는 교차와 숫자가 어긋나지 않는다.

   판 데이터는 미리 빚어 js/stages-<모드>.js 에 넣는다(실시간 생성 금지 —
   폰에서 스테이지가 뜨지 않는다). 빚는 일은 tools/bake-stages.py.
   ===================================================================== */
(function (global) {
  'use strict';

  var TOTAL = 100;          /* 모드마다 100스테이지 */
  var U = 1000;             /* 판 좌표 — 한 변 1000 짜리 정사각형 */
  var SAMPLES = 16;         /* 실 곡선을 몇 토막으로 재는지 (그리기와 교차 계산이 같은 값) */
  var BOW_UNIT = 0.019;     /* 활 모양 저장 단위 */

  var MODES = [
    { id: 'easy', name: '이지', accent: '#3FA96B', en: 'Easy' },
    { id: 'normal', name: '노멀', accent: '#DFA53A', en: 'Normal' },
    { id: 'hard', name: '하드', accent: '#E07A3C', en: 'Hard' },
    { id: 'hell', name: '헬', accent: '#CD4740', en: 'Hell' }
  ];

  var SHAPE_NAME = {
    ring: '동그라미', square: '네모', diamond: '다이아',
    hex: '육각형', oct: '팔각형', grid: '격자', dbl: '두 겹 고리'
  };

  /* 둘레 순서대로 짝지으면 절대 가로지르지 않는 도형 */
  var CONVEX = { ring: 1, square: 1, diamond: 1, hex: 1, oct: 1 };

  /* 실 색 — 파스텔 실타래 8색 (실 하나가 한 색) */
  var ROPE_INK = [
    '#E4786E', '#5FBE9B', '#6FA9E0', '#E5B45A', '#A98BE0',
    '#4FB3A6', '#E08CAF', '#9BBB5E', '#E9A063', '#7C8BD8'
  ];

  /* ------------------------------------------------------------ 난이도
     네 모드 × 100스테이지. 실 수와 교차 수는 모드 안에서 1→100으로 조금씩
     올라가고, 구멍(빈자리)은 뒤로 갈수록 줄어든다. */
  function specFor(mode, n) {
    var t = (n - 1) / (TOTAL - 1);              /* 0 … 1 */
    var spec = {
      mode: mode, n: n, seed: 0,
      ropes: 5, holes: 6,
      crossMin: 7, crossMax: 13,
      shapes: ['ring']
    };
    if (mode === 'normal') {
      spec.ropes = 8 + Math.round(2 * t);
      spec.holes = 4 - Math.round(1 * t);
      spec.crossMin = 16 + Math.round(10 * t);
      spec.crossMax = 20 + Math.round(6 * t);
      spec.shapes = ['ring', 'hex', 'square', 'grid', 'dbl'];
    } else if (mode === 'hard') {
      spec.ropes = 11 + Math.round(3 * t);
      spec.holes = 3 - Math.round(1 * t);
      spec.crossMin = 30 + Math.round(18 * t);
      spec.crossMax = 36 + Math.round(12 * t);
      spec.shapes = ['hex', 'grid', 'dbl', 'oct', 'ring'];
    } else if (mode === 'hell') {
      spec.ropes = 15 + Math.round(4 * t);
      spec.holes = 2 - Math.round(1 * t);
      spec.crossMin = 55 + Math.round(30 * t);
      spec.crossMax = 62 + Math.round(23 * t);
      spec.shapes = ['dbl', 'grid', 'hex', 'dbl', 'ring'];
    } else {
      spec.ropes = 5 + Math.round(2 * t);
      spec.holes = 6 - Math.round(1 * t);
      spec.crossMin = 7 + Math.round(6 * t);
      spec.crossMax = 9 + Math.round(4 * t);
      spec.shapes = ['ring', 'square', 'diamond', 'oct', 'ring', 'hex'];
    }
    spec.shape = spec.shapes[(n - 1) % spec.shapes.length];
    spec.pegs = spec.ropes * 2 + spec.holes;
    spec.crossGoal = Math.round((spec.crossMin + spec.crossMax) / 2);
    spec.seed = modeSeed(mode) + n * 7919;
    return spec;
  }

  function modeSeed(mode) {
    return { easy: 110000, normal: 220000, hard: 330000, hell: 440000 }[mode] || 1000;
  }

  function modeIndex(id) {
    for (var i = 0; i < MODES.length; i++) if (MODES[i].id === id) return i;
    return 0;
  }

  /* ------------------------------------------------------------ 난수 */
  function rngOf(seed) {
    var a = (seed >>> 0) || 0x9e3779b9;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------ 구멍 놓기 */
  function snap(p) { return { x: Math.round(p.x), y: Math.round(p.y) }; }

  function circlePts(k, radius, phase) {
    var out = [];
    for (var i = 0; i < k; i++) {
      var a = phase + i * Math.PI * 2 / k;
      out.push(snap({ x: 500 + Math.cos(a) * radius, y: 500 + Math.sin(a) * radius }));
    }
    return out;
  }

  function regularPts(sides, radius, rot) {
    var v = [];
    for (var i = 0; i < sides; i++) {
      var a = rot + i * Math.PI * 2 / sides;
      v.push({ x: 500 + Math.cos(a) * radius, y: 500 + Math.sin(a) * radius });
    }
    return v;
  }

  /* 닫힌 다각형 둘레에 k개를 같은 간격으로 (모서리에서 살짝 비껴) */
  function perimeterPts(k, verts) {
    var segs = [], total = 0, i;
    for (i = 0; i < verts.length; i++) {
      var a = verts[i], b = verts[(i + 1) % verts.length];
      var len = Math.hypot(b.x - a.x, b.y - a.y);
      segs.push({ a: a, b: b, len: len, at: total });
      total += len;
    }
    var out = [], step = total / k;
    for (i = 0; i < k; i++) {
      var s = step * (i + 0.5);
      var j = 0;
      while (j < segs.length - 1 && s > segs[j].at + segs[j].len) j++;
      var sg = segs[j];
      var u = sg.len ? (s - sg.at) / sg.len : 0;
      out.push(snap({ x: sg.a.x + (sg.b.x - sg.a.x) * u, y: sg.a.y + (sg.b.y - sg.a.y) * u }));
    }
    return out;
  }

  function squareVerts(half, cut) {
    return [
      { x: 500 - half + cut, y: 500 - half },
      { x: 500 + half - cut, y: 500 - half },
      { x: 500 + half, y: 500 - half + cut },
      { x: 500 + half, y: 500 + half - cut },
      { x: 500 + half - cut, y: 500 + half },
      { x: 500 - half + cut, y: 500 + half },
      { x: 500 - half, y: 500 + half - cut },
      { x: 500 - half, y: 500 - half + cut }
    ];
  }

  /* 격자 — 가운데부터 채우고 남는 칸은 모서리에서 뺀다 */
  function gridPegs(count) {
    var cols = Math.max(2, Math.round(Math.sqrt(count * 1.28)));
    var rows = Math.max(2, Math.ceil(count / cols));
    cols = Math.max(2, Math.ceil(count / rows));
    var cells = [], r, c;
    for (r = 0; r < rows; r++) {
      for (c = 0; c < cols; c++) {
        cells.push({ r: r, c: c, d: Math.hypot(r - (rows - 1) / 2, c - (cols - 1) / 2) });
      }
    }
    cells.sort(function (a, b) {
      return (a.d - b.d) || (Math.abs(a.r - (rows - 1) / 2) - Math.abs(b.r - (rows - 1) / 2)) || (a.c - b.c);
    });
    var use = cells.slice(0, count);
    var spanX = 786, spanY = 786;
    var dx = cols > 1 ? spanX / (cols - 1) : 0;
    var dy = rows > 1 ? spanY / (rows - 1) : 0;
    var out = [];
    for (var i = 0; i < use.length; i++) {
      out.push(snap({ x: 500 - spanX / 2 + use[i].c * dx, y: 500 - spanY / 2 + use[i].r * dy }));
    }
    return out;
  }

  /* 두 겹 고리 — 바깥 고리와 안쪽 고리. 실이 많아도 구멍 사이가 넉넉하다 */
  function dblPegs(count) {
    var outer = Math.ceil(count * 0.62);
    var inner = count - outer;
    var out = circlePts(outer, 428, -Math.PI / 2);
    if (inner > 0) {
      var off = (Math.PI * 2 / inner) / 2;
      out = out.concat(circlePts(inner, 212, -Math.PI / 2 + off));
    }
    return out;
  }

  function makePegs(shape, count) {
    if (shape === 'ring') {
      var radius = Math.min(440, Math.max(392, 74 * count / (Math.PI * 2)));
      return circlePts(count, radius, -Math.PI / 2);
    }
    if (shape === 'diamond') return perimeterPts(count, regularPts(4, count > 24 ? 440 : 428, -Math.PI / 2));
    if (shape === 'hex') return perimeterPts(count, regularPts(6, count > 28 ? 436 : 424, -Math.PI / 2));
    if (shape === 'oct') return perimeterPts(count, regularPts(8, 420, -Math.PI / 2 + Math.PI / 8));
    if (shape === 'square') return perimeterPts(count, squareVerts(398, 104));
    if (shape === 'grid') return gridPegs(count);
    if (shape === 'dbl') return dblPegs(count);
    return circlePts(count, 400, -Math.PI / 2);
  }

  function minPegGap(pegs) {
    var m = 1e9;
    for (var i = 0; i < pegs.length; i++) {
      for (var j = i + 1; j < pegs.length; j++) {
        var d = Math.hypot(pegs[i].x - pegs[j].x, pegs[i].y - pegs[j].y);
        if (d < m) m = d;
      }
    }
    return m;
  }

  /* ------------------------------------------------------------ 기하 */
  function ropePts(a, b, bow) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var len = Math.hypot(dx, dy) || 1;
    var nx = -dy / len, ny = dx / len;
    var o = bow * len;
    var mx = (a.x + b.x) / 2 + nx * o, my = (a.y + b.y) / 2 + ny * o;
    var out = [];
    for (var i = 0; i <= SAMPLES; i++) {
      var t = i / SAMPLES, u = 1 - t;
      out.push({
        x: u * u * a.x + 2 * u * t * mx + t * t * b.x,
        y: u * u * a.y + 2 * u * t * my + t * t * b.y
      });
    }
    return out;
  }

  function segHit(ax, ay, bx, by, cx, cy, dx, dy) {
    if (Math.max(ax, bx) < Math.min(cx, dx) || Math.max(cx, dx) < Math.min(ax, bx)) return false;
    if (Math.max(ay, by) < Math.min(cy, dy) || Math.max(cy, dy) < Math.min(ay, by)) return false;
    var d1 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
    var d2 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
    if ((d1 > 0) === (d2 > 0)) return false;
    var d3 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    var d4 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
    return (d3 > 0) !== (d4 > 0);
  }

  /* 두 실(곡선)이 몇 번 가로지르는지 */
  function pairCross(p, q) {
    var n = 0;
    for (var i = 0; i < SAMPLES; i++) {
      for (var j = 0; j < SAMPLES; j++) {
        if (segHit(p[i].x, p[i].y, p[i + 1].x, p[i + 1].y,
                   q[j].x, q[j].y, q[j + 1].x, q[j + 1].y)) n++;
      }
    }
    return n;
  }

  /* 교차 지점(그리기용) — 두 실이 만나는 자리 */
  function pairCrossPts(p, q, out) {
    for (var i = 0; i < SAMPLES; i++) {
      for (var j = 0; j < SAMPLES; j++) {
        if (segHit(p[i].x, p[i].y, p[i + 1].x, p[i + 1].y,
                   q[j].x, q[j].y, q[j + 1].x, q[j + 1].y)) {
          out.push({ x: (p[i].x + q[j].x + p[i + 1].x + q[j + 1].x) / 4,
                     y: (p[i].y + q[j].y + p[i + 1].y + q[j + 1].y) / 4 });
        }
      }
    }
    return out;
  }

  /* 풀려서 사라진 실(실끝 자리 -1)은 곡선을 만들지 않고 null 로 둔다 */
  function polysFor(ends, pegs, bows) {
    var n = ends.length >> 1, out = [];
    for (var i = 0; i < n; i++) {
      if (ends[2 * i] < 0 || ends[2 * i + 1] < 0) { out.push(null); continue; }
      out.push(ropePts(pegs[ends[2 * i]], pegs[ends[2 * i + 1]], bows[i] || 0));
    }
    return out;
  }

  /* 판 전체의 교차 수 (+ 교차 지점 + 실마다 걸린 교차 수) */
  function countCross(ends, pegs, bows, wantPts) {
    return countPolys(polysFor(ends, pegs, bows), wantPts);
  }

  function countPolys(polys, wantPts) {
    var n = polys.length, total = 0, per = [], pts = wantPts ? [] : null, i, j;
    for (i = 0; i < n; i++) per.push(0);
    for (i = 0; i < n; i++) {
      if (!polys[i]) continue;
      for (j = i + 1; j < n; j++) {
        if (!polys[j]) continue;
        var c = pairCross(polys[i], polys[j]);
        if (c) {
          total += c;
          per[i] += c; per[j] += c;
          if (pts) pairCrossPts(polys[i], polys[j], pts);
        }
      }
    }
    return { total: total, per: per, pts: pts || [] };
  }

  /* ------------------------------------------------------------ 0교차 배치
     둘레 순서대로 짝지으면 가로지르지 않는다 (볼록한 도형 전용) */
  function ncMatch(order, rand) {
    var out = [];
    function rec(lo, hi) {
      var len = hi - lo + 1;
      if (len <= 0) return;
      if (len === 2) { out.push([order[lo], order[lo + 1]]); return; }
      var opts = len / 2;
      var pick = lo + 1 + 2 * Math.floor(rand() * opts);
      out.push([order[lo], order[pick]]);
      rec(lo + 1, pick - 1);
      rec(pick + 1, hi);
    }
    rec(0, order.length - 1);
    return out;
  }

  function orderByAngle(pegs) {
    var cx = 0, cy = 0, i;
    for (i = 0; i < pegs.length; i++) { cx += pegs[i].x; cy += pegs[i].y; }
    cx /= pegs.length; cy /= pegs.length;
    var arr = [];
    for (i = 0; i < pegs.length; i++) {
      arr.push({ i: i, a: Math.atan2(pegs[i].y - cy, pegs[i].x - cx) });
    }
    arr.sort(function (p, q) { return p.a - q.a; });
    var out = [];
    for (i = 0; i < arr.length; i++) out.push(arr[i].i);
    return out;
  }

  /* 점에서 선분까지 거리 (선분 밖이면 끝점까지) */
  function pointSegDist(p, a, b) {
    var vx = b.x - a.x, vy = b.y - a.y;
    var wx = p.x - a.x, wy = p.y - a.y;
    var L = vx * vx + vy * vy;
    var t = L ? (wx * vx + wy * vy) / L : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
  }

  /* 가까운 짝부터 놓되, 이미 놓은 실과 가로지르거나 다른 구멍 위를 지나면 버린다 */
  function greedyMatch(pegs, rand, want) {
    var cand = [], i, j;
    for (i = 0; i < pegs.length; i++) {
      for (j = i + 1; j < pegs.length; j++) {
        var d = Math.hypot(pegs[i].x - pegs[j].x, pegs[i].y - pegs[j].y);
        cand.push({ i: i, j: j, k: d * (0.84 + 0.32 * rand()) });
      }
    }
    cand.sort(function (a, b) { return a.k - b.k; });
    var used = {}, chosen = [];
    for (var c = 0; c < cand.length; c++) {
      var e = cand[c];
      if (used[e.i] || used[e.j]) continue;
      var bad = false, q;
      for (q = 0; q < chosen.length; q++) {
        if (segHit(pegs[e.i].x, pegs[e.i].y, pegs[e.j].x, pegs[e.j].y,
                   pegs[chosen[q][0]].x, pegs[chosen[q][0]].y,
                   pegs[chosen[q][1]].x, pegs[chosen[q][1]].y)) { bad = true; break; }
      }
      if (bad) continue;
      for (q = 0; q < pegs.length; q++) {
        if (q === e.i || q === e.j) continue;
        if (pointSegDist(pegs[q], pegs[e.i], pegs[e.j]) < 54) { bad = true; break; }
      }
      if (bad) continue;
      used[e.i] = used[e.j] = 1;
      chosen.push([e.i, e.j]);
      if (chosen.length >= want) break;
    }
    return chosen.length >= want ? chosen : null;
  }

  function makeBows(n, rand) {
    var out = [];
    for (var i = 0; i < n; i++) {
      var s = rand() < 0.5 ? -1 : 1;
      var v = s * (0.036 + rand() * 0.03);
      out.push(Math.round(v / BOW_UNIT) * BOW_UNIT);   /* 저장 단위로 미리 맞춘다 */
    }
    return out;
  }

  /* 구멍 여럿 중 실이 들어갈 자리(2×실 수)만 고른다 — 빈 구멍이 둘레에 고루 퍼지게 */
  function pickSubset(pegs, want, rand) {
    var order = orderByAngle(pegs), P = order.length;
    var holes = P - want, drop = {}, keep = [], i;
    if (holes <= 0) return order.slice(0, want);
    var start = Math.floor(rand() * P);
    for (var h = 0; h < holes; h++) {
      var idx = (start + Math.round(h * P / holes)) % P;
      while (drop[idx]) idx = (idx + 1) % P;
      drop[idx] = 1;
    }
    for (i = 0; i < P; i++) if (!drop[i]) keep.push(order[i]);
    return keep;
  }

  /* 0교차 배치 하나 — 실끝 자리(target)까지 */
  function buildPlanar(spec, rand) {
    var pegs = makePegs(spec.shape, spec.pegs);
    if (minPegGap(pegs) < 54) return null;

    var pairs;
    if (CONVEX[spec.shape]) pairs = ncMatch(pickSubset(pegs, spec.ropes * 2, rand), rand);
    else pairs = greedyMatch(pegs, rand, spec.ropes);
    if (!pairs || pairs.length !== spec.ropes) return null;

    var target = [], i;
    for (i = 0; i < pairs.length; i++) { target.push(pairs[i][0], pairs[i][1]); }

    /* 실이 휘는 만큼(활) 실제로도 가로지르지 않는지 확인. 안 되면 활을 줄이고, 그래도 안 되면 곧게 */
    var bows = makeBows(spec.ropes, rand);
    var tries = [bows, bows.map(function (v) { return Math.round(v * 0.5 / BOW_UNIT) * BOW_UNIT; }),
                 bows.map(function () { return 0; })];
    for (i = 0; i < tries.length; i++) {
      if (countCross(target, pegs, tries[i]).total === 0) {
        return { pegs: pegs, target: target, bows: tries[i] };
      }
    }
    return null;
  }

  /* ------------------------------------------------------------ 교차 수 맞추기
     실끝 두 개를 맞바꾸는 것(플레이어가 하는 바로 그 동작)만으로 교차 수를
     목표 범위까지 끌어올린다. 실 두 가닥만 다시 재면 되므로 빠르다. */
  function Board(pegs, bows, ends) {
    var n = ends.length >> 1, i, j;
    this.pegs = pegs; this.bows = bows; this.ends = ends.slice();
    this.polys = polysFor(this.ends, pegs, bows);
    this.mat = [];
    this.total = 0;
    for (i = 0; i < n; i++) this.mat.push(new Uint16Array(n));
    for (i = 0; i < n; i++) {
      for (j = i + 1; j < n; j++) {
        var c = pairCross(this.polys[i], this.polys[j]);
        this.mat[i][j] = this.mat[j][i] = c;
        this.total += c;
      }
    }
  }

  Board.prototype.curveOfRope = function (i, ends) {
    return ropePts(this.pegs[ends[2 * i]], this.pegs[ends[2 * i + 1]], this.bows[i] || 0);
  };

  /* u·v 자리를 맞바꿨을 때 늘어나는 교차 수 (판은 그대로 둔다) */
  Board.prototype.swapDelta = function (u, v) {
    var n = this.ends.length >> 1;
    var i = u >> 1, j = v >> 1;
    if (i === j) return -1e9;
    var ends = this.ends.slice();
    var t = ends[u]; ends[u] = ends[v]; ends[v] = t;
    var pi = this.curveOfRope(i, ends), pj = this.curveOfRope(j, ends);
    var before = 0, after = 0, k, c;
    for (k = 0; k < n; k++) {
      if (k === i || k === j) continue;
      before += this.mat[i][k] + this.mat[j][k];
      after += pairCross(pi, this.polys[k]) + pairCross(pj, this.polys[k]);
    }
    before += this.mat[i][j];
    after += pairCross(pi, pj);
    return after - before;
  };

  Board.prototype.applySwap = function (u, v) {
    var n = this.ends.length >> 1;
    var i = u >> 1, j = v >> 1;
    if (i === j) return;
    var t = this.ends[u]; this.ends[u] = this.ends[v]; this.ends[v] = t;
    this.polys[i] = this.curveOfRope(i, this.ends);
    this.polys[j] = this.curveOfRope(j, this.ends);
    var k, c;
    for (k = 0; k < n; k++) {
      if (k === i || k === j) continue;
      var a = pairCross(this.polys[i], this.polys[k]);
      var b = pairCross(this.polys[j], this.polys[k]);
      this.total += (a - this.mat[i][k]) + (b - this.mat[j][k]);
      this.mat[i][k] = this.mat[k][i] = a;
      this.mat[j][k] = this.mat[k][j] = b;
    }
    var cij = pairCross(this.polys[i], this.polys[j]);
    this.total += cij - this.mat[i][j];
    this.mat[i][j] = this.mat[j][i] = cij;
  };

  function shuffled(list, rand) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var k = Math.floor(rand() * (i + 1));
      var t = a[i]; a[i] = a[k]; a[k] = t;
    }
    return a;
  }

  /* 곧은 현으로 잰 교차 수 — 다음 한 수를 고르는 데만 쓰는 빠른 어림값.
     실제 교차 수는 Board 가 곡선으로 정확히 다시 센다. */
  function chordCross(ends, pegs) {
    var n = ends.length >> 1, total = 0, i, j;
    for (i = 0; i < n; i++) {
      var a = pegs[ends[2 * i]], b = pegs[ends[2 * i + 1]];
      for (j = i + 1; j < n; j++) {
        if (segHit(a.x, a.y, b.x, b.y, pegs[ends[2 * j]].x, pegs[ends[2 * j]].y,
                   pegs[ends[2 * j + 1]].x, pegs[ends[2 * j + 1]].y)) total++;
      }
    }
    return total;
  }

  /* 목표 교차 범위로 끌어올리기 */
  function aimCross(plan, spec, rand) {
    var min = spec.crossMin, max = spec.crossMax;
    var best = null, bestScore = 1e9;
    var restarts = 14, steps = 60;
    for (var r = 0; r < restarts; r++) {
      var b = new Board(plan.pegs, plan.bows, shuffled(plan.target, rand));
      var misses = 0;
      for (var s = 0; s < steps; s++) {
        if (b.total >= min && b.total <= max) break;
        var dir = b.total < min ? 1 : -1;
        var bestU = -1, bestV = -1, bestD = 0, bestProxy = 1e9;
        var n2 = b.ends.length, c;
        for (c = 0; c < 110; c++) {
          var u = Math.floor(rand() * n2);
          var v = Math.floor(rand() * n2);
          if (u === v || (u >> 1) === (v >> 1)) continue;
          var t = b.ends[u]; b.ends[u] = b.ends[v]; b.ends[v] = t;
          var proxy = chordCross(b.ends, b.pegs);
          t = b.ends[u]; b.ends[u] = b.ends[v]; b.ends[v] = t;
          var d = (proxy - b.total) * dir;
          if (d > bestD || (d === bestD && proxy < bestProxy)) {
            bestD = d; bestProxy = proxy; bestU = u; bestV = v;
          }
        }
        if (bestU < 0) break;                       /* 더 나아질 데가 없다 */
        var prev = b.total;
        b.applySwap(bestU, bestV);
        if ((b.total - prev) * dir <= 0) {
          if (++misses > 10) break;
        } else misses = 0;
      }
      var score = b.total < min ? (min - b.total) * 3 : (b.total > max ? (b.total - max) * 3 : 0);
      score += Math.abs(b.total - spec.crossGoal) * 0.1;
      if (score < bestScore) { bestScore = score; best = { ends: b.ends.slice(), total: b.total }; }
      if (b.total >= min && b.total <= max && r > 3) break;
    }
    return best;
  }

  /* ------------------------------------------------------------ 판 하나 빚기 */
  function build(spec, attempt) {
    var rand = rngOf(spec.seed + attempt * 1013);
    var plan = null;
    for (var k = 0; k < 26 && !plan; k++) {
      plan = buildPlanar(spec, rand);
    }
    if (!plan) return { ok: false, why: 'planar' };

    var aimed = aimCross(plan, spec, rand);
    if (!aimed) return { ok: false, why: 'aim' };
    if (aimed.total <= 0) return { ok: false, why: 'solved' };

    var stage = {
      n: spec.n, mode: spec.mode, shape: spec.shape,
      pegs: plan.pegs, bows: plan.bows,
      target: plan.target, ends: aimed.ends,
      crossings: aimed.total
    };
    return {
      ok: true, stage: stage,
      stats: {
        ropes: spec.ropes, pegs: spec.pegs, shape: spec.shape,
        crossings: aimed.total, gaps: plan.pegs.length - spec.ropes * 2,
        gapMin: Math.round(minPegGap(plan.pegs))
      }
    };
  }

  /* ------------------------------------------------------------ 글자로 줄이기 */
  function encode(st) {
    var pegs = [], i;
    for (i = 0; i < st.pegs.length; i++) pegs.push(st.pegs[i].x, st.pegs[i].y);
    var bows = '';
    for (i = 0; i < st.bows.length; i++) {
      var code = Math.round(st.bows[i] / BOW_UNIT) + 5;
      bows += String(Math.max(0, Math.min(9, code)));
    }
    return { n: st.n, c: st.crossings, s: st.shape, p: pegs.join(','),
             e: st.ends.join(','), t: st.target.join(','), b: bows };
  }

  function decode(rec) {
    if (!rec) return null;
    if (rec.__st) return rec.__st;
    var nums = rec.p.split(','), pegs = [], i;
    for (i = 0; i < nums.length; i += 2) pegs.push({ x: +nums[i], y: +nums[i + 1] });
    var ends = rec.e.split(',').map(Number);
    var target = rec.t ? rec.t.split(',').map(Number) : null;
    var bows = [];
    for (i = 0; i < rec.b.length; i++) bows.push((rec.b.charCodeAt(i) - 48 - 5) * BOW_UNIT);
    var st = {
      n: rec.n, shape: rec.s, pegs: pegs, ends: ends, target: target,
      bows: bows, crossings: rec.c
    };
    rec.__st = st;
    return st;
  }

  function getStage(mode, n) {
    var list = global.TU_STAGES && global.TU_STAGES[mode];
    if (!list) return null;
    return decode(list[(n | 0) - 1]);
  }

  /* 남은 실만으로 0교차 배치에 닿는지 — 사라진 실(=-1)이 섞인 ends 검사용 */
  function remaining(ends) {
    var n = ends.length >> 1, out = [];
    for (var i = 0; i < n; i++) if (ends[2 * i] >= 0 && ends[2 * i + 1] >= 0) out.push(i);
    return out;
  }

  /* 0교차 배치로 돌아갈 수 있는지(= 반드시 풀린다) */
  function solvable(st) {
    if (!st || !st.target) return false;
    return countCross(st.target, st.pegs, st.bows).total === 0;
  }

  /* ------------------------------------------------------------ 힌트
     '이 실끝은 이 구멍이 제자리' — 0교차 배치에서의 자기 자리로 한 수 옮긴다.
     제자리에 다른 실끝이 있으면 둘을 맞바꾼다. 늘 제자리에 하나가 더 가까워진다. */
  function hintFor(pegs, ends, target, bows) {
    if (!target) return null;
    var base = countCross(ends, pegs, bows).total;
    var best = null, bestScore = -1e9;
    for (var k = 0; k < ends.length; k++) {
      if (ends[k] < 0 || target[k] < 0) continue;   /* 풀려 사라진 실은 건너뛴다 */
      if (ends[k] === target[k]) continue;
      var dest = target[k];
      var occ = -1;
      for (var m = 0; m < ends.length; m++) if (ends[m] === dest) { occ = m; break; }
      if (occ === (k ^ 1)) continue;              /* 같은 실의 반대쪽 끝과는 맞바꿀 수 없다 */
      var test = ends.slice();
      if (occ >= 0) test[occ] = ends[k];
      test[k] = dest;
      var total = countCross(test, pegs, bows).total;
      var score = (base - total) * 12 + (occ < 0 ? 6 : 0) + (total === 0 ? 40 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = { slot: k, to: dest, swapSlot: occ, guess: { total: total } };
      }
    }
    return best;
  }

  global.TUGen = {
    MODES: MODES, TOTAL: TOTAL, SHAPE_NAME: SHAPE_NAME, ROPE_INK: ROPE_INK,
    SAMPLES: SAMPLES, U: U,
    modeIndex: modeIndex,
    specFor: specFor,
    build: build,
    encode: encode,
    decode: decode,
    getStage: getStage,
    solvable: solvable,
    ropePts: ropePts,
    polysFor: polysFor,
    countCross: countCross,
    countPolys: countPolys,
    hintFor: hintFor,
    remaining: remaining,
    minPegGap: minPegGap,
    rngOf: rngOf,
    Board: Board
  };
})(typeof window !== 'undefined' ? window : globalThis);

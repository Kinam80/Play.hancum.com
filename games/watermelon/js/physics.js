/* =====================================================================
   수박 합치기 — 물리
   ---------------------------------------------------------------------
   원(circle)끼리만 다루는 가벼운 2D 솔버.
   · 1/120초 고정 보폭으로 잘게 나눠 적분 → 빠른 낙하에도 관통 없음
   · 위치 보정 + 속도 임펄스(반발·마찰)를 여러 번 반복 → 겹침이 남지 않음
   · 속도 상한을 최소 반지름에 맞춰 두어 한 보폭 이동이 지름보다 작다
   · 굴러가는 느낌을 위해 수평 속도에 맞춰 회전
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};

  var GRAV = 1650;
  var FIXED = 1 / 120;
  var MAX_SPEED = 1000;
  var REST = 0.06;
  var FRICTION = 0.20;
  var ITER = 8;

  var P = {
    bodies: [],
    world: { w: 360, h: 560, wall: 10, top: 0, floor: 10 },
    onMerge: null,     // function(a, b, newTier)
    onLand: null,      // function(body, speed)
    gravity: GRAV,
    maxTier: 11
  };

  var seq = 0;

  function radiusOf(tier) {
    var f = WM.FRUITS[tier];
    return f ? f.r : 20;
  }

  P.setWorld = function (w, h, scale) {
    var oldW = P.world.w, oldH = P.world.h;
    P.world.w = w;
    P.world.h = h;
    P.world.scale = scale || 1;
    // 판 크기가 바뀌면 공도 같은 비율로 옮겨 준다
    if (oldW !== w || oldH !== h) {
      var sx = w / oldW, sy = h / oldH;
      for (var i = 0; i < P.bodies.length; i++) {
        var b = P.bodies[i];
        b.x *= sx; b.y *= sy;
        if (b.y > h - b.r) b.y = h - b.r;
        if (b.x < b.r) b.x = b.r;
        if (b.x > w - b.r) b.x = w - b.r;
      }
    }
  };

  P.add = function (tier, x, y, vx, vy) {
    var r = radiusOf(tier);
    var b = {
      id: ++seq,
      tier: tier,
      x: x, y: y,
      vx: vx || 0, vy: vy || 0,
      r: r,
      m: r * r,
      rot: 0,
      age: 0,
      dead: false,
      merge: null,
      grounded: false
    };
    P.bodies.push(b);
    return b;
  };

  P.remove = function (body) {
    for (var i = 0; i < P.bodies.length; i++) {
      if (P.bodies[i] === body) { P.bodies.splice(i, 1); return; }
    }
  };

  P.clear = function () {
    P.bodies.length = 0;
  };

  P.topMost = function () {
    var best = null;
    for (var i = 0; i < P.bodies.length; i++) {
      var b = P.bodies[i];
      if (b.dead) continue;
      if (!best || b.y - b.r < best.y - best.r) best = b;
    }
    return best;
  };

  /* ------------------------------------------------------------ 충돌 */
  function resolvePair(a, b) {
    var dx = b.x - a.x;
    var dy = b.y - a.y;
    var rr = a.r + b.r;
    var d2 = dx * dx + dy * dy;
    if (d2 >= rr * rr) return;
    if (d2 < 0.0001) {
      // 완전히 겹쳤을 때: 살짝 밀어낸다
      dx = (Math.random() - 0.5) * 0.6;
      dy = -0.5;
      d2 = dx * dx + dy * dy;
    }

    var d = Math.sqrt(d2);
    var nx = dx / d, ny = dy / d;
    var pen = rr - d;

    // 같은 과일이면 합치기 예약
    if (a.tier === b.tier && a.tier < P.maxTier && !a.dead && !b.dead &&
        !a.merge && !b.merge && a.age > 0.05 && b.age > 0.05) {
      a.merge = b;
      b.merge = a;
    } else if (a.tier === b.tier && a.tier === P.maxTier && !a.dead && !b.dead &&
        !a.merge && !b.merge && a.age > 0.05 && b.age > 0.05) {
      // 수박 + 수박 = 큰 보너스와 함께 사라짐
      a.merge = b;
      b.merge = a;
    }

    var im1 = 1 / a.m, im2 = 1 / b.m;
    var ims = im1 + im2;
    if (ims <= 0) return;

    // 겹침 보정
    var corr = pen * 0.9;
    a.x -= nx * corr * (im1 / ims);
    a.y -= ny * corr * (im1 / ims);
    b.x += nx * corr * (im2 / ims);
    b.y += ny * corr * (im2 / ims);

    var rvx = b.vx - a.vx;
    var rvy = b.vy - a.vy;
    var vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      var j = -(1 + REST) * vn / ims;
      a.vx -= j * nx * im1;
      a.vy -= j * ny * im1;
      b.vx += j * nx * im2;
      b.vy += j * ny * im2;

      // 접선 마찰
      var tx = -ny, ty = nx;
      var vt = rvx * tx + rvy * ty;
      var jt = -vt * FRICTION / ims;
      a.vx -= jt * tx * im1;
      a.vy -= jt * ty * im1;
      b.vx += jt * tx * im2;
      b.vy += jt * ty * im2;
    }

    // 아래에 있는 공은 지지된 것으로 본다 (위에 얹힌 공도 같이)
    if (ny < -0.25) a.grounded = true;
    if (ny > 0.25) b.grounded = true;
    if (Math.abs(ny) > 0.7) { a.grounded = true; b.grounded = true; }
  }

  function collide() {
    var list = P.bodies;
    for (var it = 0; it < ITER; it++) {
      for (var i = 0; i < list.length; i++) {
        var a = list[i];
        for (var j = i + 1; j < list.length; j++) {
          resolvePair(a, list[j]);
        }
      }
    }
  }

  function walls(h) {
    var w = P.world.w, wall = P.world.wall, floor = P.world.h - P.world.floor;
    for (var i = 0; i < P.bodies.length; i++) {
      var b = P.bodies[i];
      if (b.x - b.r < wall) {
        b.x = wall + b.r;
        if (b.vx < 0) b.vx = -b.vx * 0.18;
        b.grounded = true;
      } else if (b.x + b.r > w - wall) {
        b.x = w - wall - b.r;
        if (b.vx > 0) b.vx = -b.vx * 0.18;
        b.grounded = true;
      }
      if (b.y + b.r > floor) {
        b.y = floor - b.r;
        if (b.vy > 0) {
          if (b.vy > 90 && P.onLand) P.onLand(b, b.vy);
          b.vy = -b.vy * 0.12;
          if (Math.abs(b.vy) < 26) b.vy = 0;
        }
        b.grounded = true;
        b.vx *= 0.94;
      }
      if (b.y - b.r < -400) { // 혹시 위로 튀어나가면 되돌린다
        b.y = b.r;
        b.vy = 0;
      }
    }
  }

  /* ------------------------------------------------------------ 합치기 */
  function applyMerges() {
    var list = P.bodies;
    var merges = [];
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (b.merge && b.merge.merge === b && !b.dead && !b.merge.dead && b.id < b.merge.id) {
        merges.push([b, b.merge]);
      }
    }
    if (!merges.length) return;

    for (var k = 0; k < merges.length; k++) {
      var a = merges[k][0], c = merges[k][1];
      a.dead = true;
      c.dead = true;
      var nt = a.tier + 1;

      if (a.tier === P.maxTier) {
        if (P.onMerge) P.onMerge(a, c, P.maxTier + 1);
        continue;
      }

      var mx = (a.x * a.m + c.x * c.m) / (a.m + c.m);
      var my = (a.y * a.m + c.y * c.m) / (a.m + c.m);
      var nb = P.add(nt, mx, my, (a.vx + c.vx) * 0.25, (a.vy + c.vy) * 0.25 - 30);
      nb.justMerged = 0.16;
      if (P.onMerge) P.onMerge(a, c, nt, nb, mx, my);
    }

    // 죽은 공 정리
    var alive = [];
    for (var m = 0; m < list.length; m++) {
      if (!list[m].dead) alive.push(list[m]);
    }
    P.bodies = alive;
  }

  /* ------------------------------------------------------------ 적분 */
  function integrate(h) {
    var list = P.bodies;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      b.age += h;
      b.merge = null;
      b.grounded = false;

      b.vy += P.gravity * h;

      // 속도 상한 (관통 방지)
      var sp2 = b.vx * b.vx + b.vy * b.vy;
      if (sp2 > MAX_SPEED * MAX_SPEED) {
        var s = MAX_SPEED / Math.sqrt(sp2);
        b.vx *= s;
        b.vy *= s;
      }

      b.x += b.vx * h;
      b.y += b.vy * h;

      // 공기 저항
      b.vx *= 0.9992;
      b.vy *= 0.9992;
    }
  }

  function settle(h) {
    var list = P.bodies;
    for (var i = 0; i < list.length; i++) {
      var b = list[i];
      if (b.grounded) {
        if (Math.abs(b.vx) < 9) b.vx *= 0.82;
        if (Math.abs(b.vy) < 45) b.vy *= 0.45;
      }
      if (b.justMerged) b.justMerged = Math.max(0, b.justMerged - h);
      // 굴러가는 회전
      b.rot -= (b.vx / b.r) * h * 0.85;
    }
  }

  P.step = function (dt) {
    if (!(dt > 0)) return;
    dt = Math.min(dt, 0.05);
    var steps = Math.max(1, Math.min(6, Math.round(dt / FIXED)));
    var h = dt / steps;
    for (var s = 0; s < steps; s++) {
      integrate(h);
      collide();
      walls(h);
      settle(h);
    }
    applyMerges();

    // 월드 밖으로 나간 공 보정
    var w = P.world.w, wall = P.world.wall, floor = P.world.h - P.world.floor;
    for (var i = 0; i < P.bodies.length; i++) {
      var b = P.bodies[i];
      if (b.x < wall + b.r) b.x = wall + b.r;
      if (b.x > w - wall - b.r) b.x = w - wall - b.r;
      if (b.y + b.r > floor) b.y = floor - b.r;
    }
  };

  /** 저장용으로 공 목록을 가볍게 뽑는다 */
  P.snapshot = function () {
    var out = [];
    for (var i = 0; i < P.bodies.length; i++) {
      var b = P.bodies[i];
      if (b.dead) continue;
      out.push({
        t: b.tier,
        x: Math.round(b.x * 10) / 10,
        y: Math.round(b.y * 10) / 10,
        vx: 0,
        vy: 0,
        r: Math.round(b.rot * 100) / 100
      });
    }
    return out;
  };

  P.load = function (arr) {
    P.clear();
    if (!arr || !arr.length) return;
    for (var i = 0; i < arr.length; i++) {
      var d = arr[i];
      var tier = Math.max(1, Math.min(11, d.t | 0));
      var r = radiusOf(tier);
      var x = Math.max(r + P.world.wall, Math.min(P.world.w - P.world.wall - r, +d.x || 0));
      var y = Math.max(r, Math.min(P.world.h - P.world.floor - r, +d.y || 0));
      var b = P.add(tier, x, y, 0, 0);
      b.rot = +d.r || 0;
    }
  };

  P.maxSpeed = MAX_SPEED;
  WM.physics = P;
})(window);

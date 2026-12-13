/* =====================================================================
   수박 합치기 — 게임 규칙
   ---------------------------------------------------------------------
   점수·콤보·다음 과일·위험선·게임 오버·저장을 맡는다.
   화면 그리기는 ui.js, 공 움직임은 physics.js.
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};

  var POINTS = { 2: 1, 3: 3, 4: 6, 5: 10, 6: 15, 7: 21, 8: 28, 9: 36, 10: 45, 11: 55, 12: 120 };
  var DANGER_Y = 126;      // 이 선 위에 과일이 머물면 위험
  var DANGER_LIMIT = 2.5;  // 초
  var DROP_Y = 58;
  var COOLDOWN = 0.3;
  var COMBO_WINDOW = 1.15;

  var G = {
    score: 0,
    best: 0,
    biggest: 1,
    current: 1,
    next: 1,
    aimX: 180,
    cooldown: 0,
    over: false,
    paused: false,
    started: false,
    drops: 0,
    combo: 0,
    comboT: 0,
    danger: 0,
    dangerAlpha: 0,
    newRecord: false,
    time: 0,
    dirty: false,
    lastSave: 0,

    onScore: null,
    onMerge: null,      // (tier, x, y, points, combo)
    onOver: null,
    onNext: null,
    onDanger: null
  };

  G.DANGER_Y = DANGER_Y;
  G.DROP_Y = DROP_Y;

  /* ------------------------------------------------------------ 과일 뽑기 */
  var bag = [];
  var SPAWN_POOL = [1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 5];   // 1~5단계만, 작은 과일일수록 자주
  function pickTier() {
    if (!bag.length) {
      var pool = SPAWN_POOL.slice(0);
      for (var i = 0; i < pool.length; i++) bag.push(pool[i]);
      for (var j = bag.length - 1; j > 0; j--) {
        var k = Math.floor(Math.random() * (j + 1));
        var t = bag[j]; bag[j] = bag[k]; bag[k] = t;
      }
    }
    var v = bag.pop();
    if (G.drops < 2 && v > 3) v = 1 + Math.floor(Math.random() * 3);
    return v;
  }

  G.radiusOf = function (tier) {
    return WM.FRUITS[tier] ? WM.FRUITS[tier].r : 20;
  };

  G.aimRange = function () {
    var P = WM.physics;
    var r = G.radiusOf(G.current);
    return [P.world.wall + r + 1, P.world.w - P.world.wall - r - 1];
  };

  G.clampAim = function (x) {
    var range = G.aimRange();
    if (x < range[0]) x = range[0];
    if (x > range[1]) x = range[1];
    return x;
  };

  /* ------------------------------------------------------------ 시작/초기화 */
  G.reset = function (opts) {
    WM.physics.clear();
    G.best = Math.max(G.best, WM.store.best || 0);
    G.startBest = G.best;
    G.score = 0;
    G.biggest = 1;
    G.current = pickTier();
    G.next = pickTier();
    G.aimX = WM.physics.world.w / 2;
    G.cooldown = 0;
    G.over = false;
    G.started = true;
    G.drops = 0;
    G.combo = 0;
    G.comboT = 0;
    G.danger = 0;
    G.dangerAlpha = 0;
    G.newRecord = false;
    G.time = 0;
    G.dirty = true;
    if (!opts || !opts.silent) {
      if (G.onNext) G.onNext(G.current, G.next);
      if (G.onScore) G.onScore(G.score, G.best);
    }
    G.save(true);
  };

  /** 저장된 판을 그대로 이어서 */
  G.restore = function (data) {
    WM.physics.clear();
    G.best = Math.max(G.best, WM.store.best || 0, +(data.best || 0));
    G.startBest = G.best;
    G.score = Math.max(0, +(data.score || 0));
    G.biggest = Math.max(1, Math.min(11, +(data.biggest || 1)));
    G.current = Math.max(1, Math.min(5, +(data.current || 1)));
    G.next = Math.max(1, Math.min(5, +(data.next || 1)));
    G.aimX = WM.physics.world.w / 2;
    G.cooldown = 0;
    G.over = false;
    G.started = true;
    G.drops = 3;
    G.combo = 0;
    G.comboT = 0;
    G.danger = 0;
    G.dangerAlpha = 0;
    G.time = 0;

    if (data.bodies && data.bodies.length) {
      WM.physics.load(data.bodies);
      for (var i = 0; i < WM.physics.bodies.length; i++) {
        var b = WM.physics.bodies[i];
        if (b.tier > G.biggest) G.biggest = b.tier;
      }
    }
    if (G.onNext) G.onNext(G.current, G.next);
    if (G.onScore) G.onScore(G.score, G.best);
  };

  /* ------------------------------------------------------------ 떨어뜨리기 */
  G.canDrop = function () {
    return !G.over && !G.paused && G.cooldown <= 0;
  };

  G.drop = function () {
    if (!G.canDrop()) return false;
    var tier = G.current;
    var r = G.radiusOf(tier);
    var x = G.clampAim(G.aimX);
    var P = WM.physics;
    var y = Math.max(DROP_Y, P.world.wall + r + 2);

    var body = P.add(tier, x, y, 0, 210);
    body.rot = (Math.random() - 0.5) * 0.3;

    G.drops++;
    G.cooldown = COOLDOWN;
    G.current = G.next;
    G.next = pickTier();
    G.aimX = G.clampAim(G.aimX);
    G.dirty = true;

    if (G.onNext) G.onNext(G.current, G.next);
    return true;
  };

  /* ------------------------------------------------------------ 합치기 결과 */
  WM.physics.onMerge = function (a, b, newTier, nb, mx, my) {
    var combo;
    if (G.comboT > 0) combo = G.combo + 1;
    else combo = 1;
    G.combo = combo;
    G.comboT = COMBO_WINDOW;

    var base = POINTS[newTier] || 10;
    var mult = Math.min(5, combo);
    var gained = Math.round(base * mult);

    G.score += gained;
    if (G.score > G.best) {
      G.best = G.score;
      WM.store.best = G.best;
    }

    if (newTier <= 11 && newTier > G.biggest) G.biggest = newTier;
    if (newTier > 11) G.biggest = 11;

    G.dirty = true;
    if (G.onMerge) G.onMerge(newTier, mx, my, gained, combo, nb);
    if (G.onScore) G.onScore(G.score, G.best);
  };

  WM.physics.onLand = function (body, speed) {
    if (G.onLand) G.onLand(body, speed);
  };

  /* ------------------------------------------------------------ 매 프레임 */
  G.update = function (dt) {
    if (G.paused || G.over) return;
    G.time += dt;
    if (G.cooldown > 0) G.cooldown -= dt;
    if (G.comboT > 0) {
      G.comboT -= dt;
      if (G.comboT <= 0 && G.combo) G.combo = 0;
    }

    // 위험선
    var P = WM.physics;
    var above = false;
    for (var i = 0; i < P.bodies.length; i++) {
      var b = P.bodies[i];
      if (b.dead) continue;
      if (b.age < 1.0) continue;
      if (b.vy < -120) continue;
      if (b.y - b.r < G.DANGER_Y) { above = true; break; }
    }

    if (above && G.drops > 1) {
      G.danger += dt;
    } else {
      G.danger = Math.max(0, G.danger - dt * 1.2);
    }

    var target = G.danger > 0.2 ? Math.min(1, 0.35 + G.danger / DANGER_LIMIT * 0.65) : 0;
    G.dangerAlpha += (target - G.dangerAlpha) * Math.min(1, dt * 8);

    if (G.danger >= DANGER_LIMIT) {
      G.end();
      return;
    }

    // 주기 저장
    G.lastSave += dt;
    if (G.dirty && G.lastSave > 1.2) {
      G.lastSave = 0;
      G.save();
    }
  };

  G.end = function () {
    if (G.over) return;
    G.over = true;
    if (G.score > G.best) {
      G.best = G.score;
      WM.store.best = G.best;
    }
    G.newRecord = G.score > 0 && G.score > (G.startBest || 0);
    try { WM.store.clear(); } catch (e) { /* ignore */ }
    if (G.onOver) G.onOver({
      score: G.score,
      best: G.best,
      biggest: G.biggest,
      newRecord: G.newRecord
    });
  };

  G.pause = function () {
    G.paused = true;
    if (G.started && !G.over) G.save();
  };

  G.resume = function () {
    G.paused = false;
  };

  /* ------------------------------------------------------------ 저장 */
  G.save = function (force) {
    if (G.over) return;
    if (!force && !G.dirty) return;
    G.dirty = false;
    WM.store.save({
      v: (WM.store.saveVersion || 3),
      score: G.score,
      best: G.best,
      biggest: G.biggest,
      current: G.current,
      next: G.next,
      bodies: WM.physics.snapshot(),
      at: Date.now()
    });
  };

  G.serializable = function () {
    return {
      score: G.score,
      best: G.best,
      biggest: G.biggest,
      current: G.current,
      next: G.next,
      bodies: WM.physics.snapshot()
    };
  };

  G.pointsFor = function (tier) { return POINTS[tier] || 0; };

  WM.game = G;
})(window);

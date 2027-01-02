/* =====================================================================
   문방구 뽑기방 — 규칙 엔진 (물리·박자·그립·점수·등급·시드·진열)
   외부 라이브러리 0 · 의존성 0 · window.PpopgiEngine 으로 노출
   ===================================================================== */
(function (root) {
  'use strict';

  var CONST = {
    COINS: 5,
    PITY_FAILS: 3,
    GRIP_CAP: 1.0,
    J_LIFT: 0.08,
    J_TRAVEL: 0.06,
    BEAT_TIMES: [0.28, 0.66, 1.04],
    PERFECT_WIN_SEC: 0.09,
    GOOD_WIN_SEC: 0.18,
    PERFECT_GAIN: 0.08,
    GOOD_GAIN: 0.04,
    NOISE_MIN: 0.85,
    NOISE_MAX: 1.15,
    V_MOVE: 640,
    V_DOWN: 520,
    V_UP: 500,
    V_TRAVEL: 240,
    CLOSE_SEC: 0.22,
    DROP_SEC: 0.35,
    RESOLVE_HIT_SEC: 0.85,
    RESOLVE_MISS_SEC: 0.75,
    COUNTDOWN_LABELS: ['3', '2', '1', '뽑아!'],
    COUNTDOWN_TIMES: [0.55, 0.55, 0.55, 0.35],
    RETRY_COUNTDOWN_SEC: 0.45,
    FIXED_DT: 1 / 120,
    MAX_SUBSTEPS: 6,
    FRAME_DT_CLAMP: 0.05,
    FLOOR_Y: 628,
    MISS_DESCEND_Y: 608,
    CLAW_MIN_X: 52,
    CLAW_MAX_X: 352,
    CHUTE_X: 52,
    CUP_REST_Y: 204,
    RAIL_Y: 176,
    PIT_LEFT: 92,
    PIT_GAP: 7,
    PIT_RIGHT: 372,
    MAX_SCORE: 150
  };
  CONST.BEAT_TIMES = CONST.BEAT_TIMES.slice();
  CONST.COUNTDOWN_LABELS = CONST.COUNTDOWN_LABELS.slice();
  CONST.COUNTDOWN_TIMES = CONST.COUNTDOWN_TIMES.slice();
  CONST.BEAT_TIMES_FREEZE = Object.freeze(CONST.BEAT_TIMES.slice());

  /* 상품 5종 (판정 반지름 r · 점수 · 미끄러짐/초 · cy = 628 − r) */
  var PRIZES = [
    { id: 'marbles', name: '구슬 한 줌', short: '구슬', pts: 10, r: 20, cy: 608, slipRatePerSec: 0.36 },
    { id: 'ttakji', name: '딱지 봉지', short: '딱지', pts: 20, r: 22, cy: 606, slipRatePerSec: 0.38 },
    { id: 'eraser', name: '지우개', short: '지우개', pts: 30, r: 24, cy: 604, slipRatePerSec: 0.40 },
    { id: 'plush', name: '봉제 곰인형', short: '곰인형', pts: 40, r: 28, cy: 600, slipRatePerSec: 0.42 },
    { id: 'robot', name: '태엽 로봇', short: '로봇', pts: 50, r: 32, cy: 596, slipRatePerSec: 0.44 }
  ];
  var PRIZE_BY_ID = {};
  for (var pi = 0; pi < PRIZES.length; pi++) PRIZE_BY_ID[PRIZES[pi].id] = PRIZES[pi];

  var GRADES = [
    { caught: 0, id: 'window_shopper', name: '구경만 했다', meme: '동전만 넣고 나왔다' },
    { caught: 1, id: 'rookie', name: '뽑기 새내기', meme: '하나 건졌으니 본전이다' },
    { caught: 2, id: 'regular', name: '문방구 단골', meme: '문방구 주인도 얼굴을 안다' },
    { caught: 3, id: 'master', name: '뽑기 달인', meme: '옆자리 아이가 구경한다' },
    { caught: 4, id: 'expert', name: '인형뽑기 고수', meme: '집게가 내 말을 듣는다' },
    { caught: 5, id: 'prodigy', name: '인형뽑기 신동', meme: '진열장을 통째로 비웠다' }
  ];

  var MODES = {
    basic: { key: 'b', id: 'basic', label: '한 판', short: '한 판', name: '한 판', sub: '동전 5개 · 자유 진열', icon: '🕹️', coins: 5 },
    daily: { key: 'd', id: 'daily', label: '오늘의 뽑기방', short: '오늘의 뽑기방', name: '오늘의 뽑기방', sub: '모두 같은 진열', icon: '📅', coins: 5 }
  };
  var MODE_LIST = [MODES.basic, MODES.daily];
  var URL_MODE = { b: 'basic', d: 'daily' };
  var MODE_URL = { basic: 'b', daily: 'd' };

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  /* ---------- 씨앗 난수 (mulberry32) ---------- */
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function round4(x) { return Math.round(x * 10000) / 10000; }

  /* 진열 순서: Fisher–Yates(mulberry32(seed ^ 0x51ED270B)) */
  function layoutOrder(seed) {
    var rng = mulberry32(((seed >>> 0) ^ 0x51ED270B) >>> 0);
    var arr = ['marbles', 'ttakji', 'eraser', 'plush', 'robot'];
    for (var i = 4; i >= 1; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }
  /* 시도(동전)별 미끄러짐 잡음 5개: 0.85 + 0.30 × mulberry32(seed ^ 0x9E3779B9) */
  function noiseSequence(seed) {
    var rng = mulberry32(((seed >>> 0) ^ 0x9E3779B9) >>> 0);
    var out = [];
    for (var i = 0; i < CONST.COINS; i++) out.push(round4(CONST.NOISE_MIN + (CONST.NOISE_MAX - CONST.NOISE_MIN) * rng()));
    return out;
  }
  /* 진열 위치: cursor 92부터 왼쪽 → 오른쪽, cx = cursor + r, cy = 628 − r, 간격 7 */
  function layoutPositions(seed) {
    var order = layoutOrder(seed);
    var cursor = CONST.PIT_LEFT;
    var out = [];
    for (var i = 0; i < order.length; i++) {
      var p = PRIZE_BY_ID[order[i]];
      out.push({
        id: p.id, name: p.name, short: p.short, pts: p.pts, r: p.r,
        slipRatePerSec: p.slipRatePerSec,
        cx: cursor + p.r, cy: CONST.FLOOR_Y - p.r
      });
      cursor += 2 * p.r + CONST.PIT_GAP;
    }
    return out;
  }

  /* ---------- 한국 시간 ---------- */
  function kstParts(ts) {
    var d = ts instanceof Date ? ts : new Date(ts || Date.now());
    var k = new Date(d.getTime() + 9 * 3600 * 1000);
    return {
      y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, day: k.getUTCDate(), dow: k.getUTCDay(),
      hh: k.getUTCHours(), mm: k.getUTCMinutes()
    };
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function kstDateStr(ts) {
    var p = kstParts(ts);
    return p.y + '-' + pad2(p.m) + '-' + pad2(p.day);
  }
  function kstSeed(ts) {
    var p = kstParts(ts);
    return p.y * 10000 + p.m * 100 + p.day;
  }
  function dayBefore(dateStr) {
    var parts = String(dateStr || '').split('-');
    var d = new Date(Date.UTC(+parts[0], (+parts[1]) - 1, +parts[2]));
    d.setUTCDate(d.getUTCDate() - 1);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }
  function randomSeed() {
    try {
      if (root.crypto && root.crypto.getRandomValues) {
        return (root.crypto.getRandomValues(new Uint32Array(1))[0] >>> 0);
      }
    } catch (e) { /* ignore */ }
    return ((Date.now() ^ (Math.random() * 4294967296)) >>> 0);
  }

  /* ---------- 운반 타이밍 ---------- */
  function carryTimes(prize, xClose) {
    var p = typeof prize === 'string' ? PRIZE_BY_ID[prize] : prize;
    var TL = (p.cy - CONST.CUP_REST_Y) / CONST.V_UP;
    var TT = Math.abs(xClose - CONST.CHUTE_X) / CONST.V_TRAVEL;
    return { TL: TL, TT: TT, T: TL + TT };
  }

  /* 잡힘 직후(닫힘 끝 t=0)의 캐리 상태 · dxOverride 를 주면 그 수평 오프셋 사용 */
  function makeCarry(prize, xClose, strong, noise, dxOverride) {
    var ct = carryTimes(prize, xClose);
    var dx;
    if (dxOverride != null) dx = dxOverride;
    else if (prize.cx != null) dx = xClose - prize.cx;
    else dx = 0;
    var adx = Math.abs(dx);
    var q = adx > prize.r ? 0 : Math.max(0, 1 - adx / prize.r);
    var k = strong ? 0 : prize.slipRatePerSec * (noise == null ? 1 : noise);
    return {
      prizeId: prize.id, r: prize.r, cy: prize.cy, xClose: xClose, dx: dx, q: q,
      strong: !!strong, k: k, TL: ct.TL, TT: ct.TT, T: ct.T,
      t: 0, g0: q, grip: q,
      tapsUsed: [false, false, false], tapLog: [], tSlip: -1
    };
  }
  /* 빈 집게(헛집기) 복귀: 컵 608 → 204 상승 + x → 52 이동 */
  function makeEmptyCarry(xLock) {
    var TL = (CONST.MISS_DESCEND_Y - CONST.CUP_REST_Y) / CONST.V_UP;
    var TT = Math.abs(xLock - CONST.CHUTE_X) / CONST.V_TRAVEL;
    return { empty: true, xLock: xLock, TL: TL, TT: TT, T: TL + TT, t: 0, grip: 0, tapsUsed: [true, true, true], tapLog: [] };
  }

  /* 고정 스텝 1회: grip 감소·충격·판정 */
  function stepCarry(c, dt) {
    var prev = c.t;
    c.t += dt;
    if (!c.strong) {
      if (prev === 0) c.grip -= CONST.J_LIFT;
      if (prev < c.TL && c.t >= c.TL) c.grip -= CONST.J_TRAVEL;
      c.grip -= c.k * dt;
    }
    if (c.grip <= 0) { c.grip = 0; c.tSlip = c.t; return 'slip'; }
    if (c.t >= c.T) return 'arrived';
    return 'carry';
  }

  /* 박자 탭 1회 판정: 가장 가까운 '아직 안 친 유효 박자'와의 차이 Δ */
  function tapCarry(c, tTap) {
    if (!c || c.empty) return { result: 'miss', beatIndex: -1, delta: null, gain: 0 };
    var best = -1, bestD = 9;
    for (var i = 0; i < CONST.BEAT_TIMES.length; i++) {
      if (c.tapsUsed[i]) continue;
      var bt = CONST.BEAT_TIMES[i];
      if (bt > c.T - 0.02) continue;            /* 이 캐리에 없는 박자 */
      var d = Math.abs(tTap - bt);
      if (d < bestD) { bestD = d; best = i; }
    }
    if (best < 0 || bestD > CONST.GOOD_WIN_SEC + 1e-9) {
      return { result: 'miss', beatIndex: best, delta: best < 0 ? null : bestD, gain: 0 };
    }
    c.tapsUsed[best] = true;
    var gain, result;
    if (bestD <= CONST.PERFECT_WIN_SEC + 1e-9) { gain = CONST.PERFECT_GAIN; result = 'perfect'; }
    else { gain = CONST.GOOD_GAIN; result = 'good'; }
    c.grip = Math.min(CONST.GRIP_CAP, c.grip + gain);
    var rec = { result: result, beatIndex: best, delta: tTap - CONST.BEAT_TIMES[best], gain: gain, t: tTap };
    c.tapLog.push(rec);
    return rec;
  }

  /* ---------- 한 판(run) ---------- */
  function createRun(opts) {
    opts = opts || {};
    var mode = MODES[opts.mode] ? opts.mode : 'basic';
    var seed = (opts.seed == null ? randomSeed() : (opts.seed >>> 0));
    var prizes = layoutPositions(seed);
    for (var i = 0; i < prizes.length; i++) prizes[i].alive = true;
    return {
      mode: mode, seed: seed, target: opts.target == null ? null : opts.target,
      coinsTotal: CONST.COINS, coinsUsed: 0, coinsLeft: CONST.COINS,
      score: 0, caught: 0, caughtIds: [], caughtPrizes: [],
      slipCount: 0, whiffCount: 0, missStreak: 0,
      bestPrizeId: null, bestPrizePts: 0,
      noises: noiseSequence(seed),
      prizes: prizes, aliveCount: prizes.length,
      phase: 'READY', attempt: null, lastAttempt: null, done: false,
      startedAt: Date.now()
    };
  }
  function alivePrizes(run) {
    var out = [];
    for (var i = 0; i < run.prizes.length; i++) if (run.prizes[i].alive) out.push(run.prizes[i]);
    return out;
  }
  function strongNext(run) { return !!run && run.missStreak >= CONST.PITY_FAILS; }

  /* READY에서 [집기]: 동전 1개 사용, x 고정, target 판정 */
  function beginGrab(run, xLock) {
    if (!run || run.phase !== 'READY' || run.done || run.coinsLeft <= 0) return null;
    xLock = clamp(xLock, CONST.CLAW_MIN_X, CONST.CLAW_MAX_X);
    var target = null;
    for (var i = 0; i < run.prizes.length; i++) {
      var p = run.prizes[i];
      if (p.alive && Math.abs(xLock - p.cx) <= p.r) { target = p; break; }
    }
    var strong = run.missStreak >= CONST.PITY_FAILS;
    var dx = target ? xLock - target.cx : null;
    var q = target ? Math.max(0, 1 - Math.abs(dx) / target.r) : 0;
    var att = {
      index: run.coinsUsed, xLock: xLock, strong: strong, target: target,
      descTargetY: target ? target.cy : CONST.MISS_DESCEND_Y,
      dx: dx, q: q, carry: null, empty: !target,
      descendDone: false, closeT: 0, resolved: null
    };
    run.coinsUsed++;
    run.coinsLeft = CONST.COINS - run.coinsUsed;
    run.attempt = att;
    run.phase = 'DESCEND';
    return att;
  }

  /* CLOSE 끝(t=0): dx·q 계산 후 CARRY 시작 */
  function closeGrab(run) {
    var a = run && run.attempt;
    if (!a) return null;
    if (!a.target) {
      a.empty = true;
      a.carry = makeEmptyCarry(a.xLock);
      a.q = 0;
    } else {
      a.carry = makeCarry(a.target, a.xLock, a.strong, run.noises[a.index]);
      a.q = a.carry.q;
    }
    run.phase = 'CARRY';
    return a;
  }

  /* CARRY 고정 스텝(1/120초) 1회 */
  function stepRun(run, dt) {
    var a = run && run.attempt;
    if (!a || !a.carry) return null;
    if (a.empty) {
      a.carry.t += dt;
      if (a.carry.t >= a.carry.T) return { type: 'arrived', empty: true };
      return null;
    }
    var r = stepCarry(a.carry, dt);
    if (r === 'slip') return { type: 'slip' };
    if (r === 'arrived') return { type: 'arrived' };
    return null;
  }

  /* CARRY 중 [꽉!] */
  function tapRun(run, tTap) {
    var a = run && run.attempt;
    if (!a || !a.carry || a.empty) return null;
    return tapCarry(a.carry, tTap);
  }

  /* 시도 정산: 'catch' | 'slip' | 'whiff' */
  function finishAttempt(run, result) {
    var a = run && run.attempt;
    if (!a) return null;
    var out = { result: result, prize: null, pts: 0, strong: a.strong, index: a.index, missStreakBefore: run.missStreak };
    a.resolved = result;
    if (result === 'catch' && a.target && a.target.alive) {
      var p = a.target;
      p.alive = false;
      run.aliveCount--;
      run.score += p.pts;
      run.caught++;
      run.caughtIds.push(p.id);
      run.caughtPrizes.push(p.id);
      if (p.pts > run.bestPrizePts) { run.bestPrizePts = p.pts; run.bestPrizeId = p.id; }
      run.missStreak = 0;
      out.prize = { id: p.id, name: p.name, short: p.short, pts: p.pts };
      out.pts = p.pts;
    } else {
      if (result === 'slip') run.slipCount++;
      else if (result === 'whiff') run.whiffCount++;
      if (a.strong) run.missStreak = 0;       /* 힘센 집게는 결과와 무관하게 1회용 */
      else run.missStreak++;
    }
    run.lastAttempt = {
      index: a.index, xLock: a.xLock, strong: a.strong, targetId: a.target ? a.target.id : null,
      dx: a.dx, q: a.q, result: result, pts: out.pts, grip: a.carry ? a.carry.grip : 0,
      T: a.carry ? a.carry.T : 0
    };
    run.attempt = null;
    run.phase = (run.coinsLeft > 0 && run.aliveCount > 0) ? 'NEXT' : 'DONE';
    if (run.phase === 'DONE') run.done = true;
    return out;
  }

  function shouldContinue(run) {
    return !!run && run.coinsLeft > 0 && run.aliveCount > 0;
  }

  function gradeOfCount(count) {
    var c = Math.max(0, Math.min(5, Math.floor(count || 0)));
    var g = GRADES[c];
    return { caught: g.caught, id: g.id, name: g.name, label: g.name, meme: g.meme };
  }

  function finish(run) {
    var g = gradeOfCount(run.caught);
    return {
      mode: run.mode, seed: run.seed, target: run.target,
      score: run.score, caught: run.caught, caughtIds: run.caughtIds.slice(),
      bestPrizeId: run.bestPrizeId, bestPrizePts: run.bestPrizePts,
      slipCount: run.slipCount, whiffCount: run.whiffCount, misses: run.slipCount + run.whiffCount,
      coinsUsed: run.coinsUsed, grade: g, at: Date.now()
    };
  }

  /* ---------- 검산용: 해석적 생존 판정(이벤트 순서대로) ---------- */
  function analyticSurvives(g0, TL, T, k, gains, strong) {
    if (strong) return g0 > 0;
    var grip = g0 - CONST.J_LIFT;
    if (grip <= 0) return false;
    var evs = [{ t: TL, kind: 'travel' }];
    for (var i = 0; i < CONST.BEAT_TIMES.length; i++) {
      if (CONST.BEAT_TIMES[i] < T - 0.02) evs.push({ t: CONST.BEAT_TIMES[i], kind: 'beat', i: i });
    }
    evs.sort(function (a, b) { return a.t - b.t; });
    var t = 0;
    for (var e = 0; e < evs.length; e++) {
      var ev = evs[e];
      grip -= k * (ev.t - t); t = ev.t;
      if (grip <= 0) return false;
      if (ev.kind === 'travel') grip -= CONST.J_TRAVEL;
      else grip = Math.min(CONST.GRIP_CAP, grip + (gains[ev.i] || 0));
      if (grip <= 0) return false;
    }
    grip -= k * (T - t);
    return grip > 0;
  }

  /* 성공 창(px): |dx| ≤ 창 이면 성공. taps = 앞에서부터 맞힌 PERFECT 수(0~3) 또는 [g1,g2,g3] */
  function successWindow(prizeId, xClose, noise, taps, opts) {
    opts = opts || {};
    var p = typeof prizeId === 'string' ? PRIZE_BY_ID[prizeId] : prizeId;
    var gains;
    if (typeof taps === 'number') {
      gains = [0, 0, 0];
      for (var i = 0; i < taps && i < 3; i++) gains[i] = CONST.PERFECT_GAIN;
    } else {
      gains = [0, 0, 0];
      for (var j = 0; j < 3; j++) gains[j] = (taps && taps[j]) || 0;
    }
    if (opts.strong) return p.r - 0.0001 < 0 ? 0 : p.r;
    var k = p.slipRatePerSec * (noise == null ? 1 : noise);
    var TL = (p.cy - CONST.CUP_REST_Y) / CONST.V_UP;
    var T = TL + Math.abs(xClose - CONST.CHUTE_X) / CONST.V_TRAVEL;
    var lo = 0, hi = p.r;
    for (var it = 0; it < 70; it++) {
      var mid = (lo + hi) / 2;
      if (analyticSurvives(1 - mid / p.r, TL, T, k, gains, false)) lo = mid; else hi = mid;
    }
    return Math.round(lo * 10) / 10;
  }

  /* 운반 시뮬레이션(고정 스텝 1/120): taps = 탭 시각 배열(절대 t, 예: [0.28,0.66,1.04]) */
  function simulateCarry(o) {
    o = o || {};
    var p = typeof o.prizeId === 'string' ? PRIZE_BY_ID[o.prizeId] : (o.prizeId || PRIZE_BY_ID.robot);
    var xClose = o.xClose == null ? (o.cx != null ? o.cx : CONST.CHUTE_X + 1) : o.xClose;
    var dx = o.dx == null ? (o.cx != null ? xClose - o.cx : 0) : o.dx;
    var c = makeCarry(p, xClose, !!o.strong, o.noise == null ? 1 : o.noise, dx);
    c.xClose = xClose;
    var taps = (o.taps || []).slice().sort(function (a, b) { return a - b; });
    var log = [];
    var status = 'carry';
    var guard = 0;
    while (status === 'carry' && guard++ < 4000) {
      var nextT = c.t + CONST.FIXED_DT;
      while (taps.length && taps[0] <= nextT + 1e-9) {
        var tt = taps.shift();
        log.push(tapCarry(c, tt));
      }
      status = stepCarry(c, CONST.FIXED_DT);
    }
    return {
      success: status === 'arrived', result: status === 'arrived' ? 'catch' : 'slip',
      grip: c.grip, t: c.t, T: c.T, TL: c.TL, TT: c.TT, q: c.q, log: log
    };
  }

  function prizeById(id) { return PRIZE_BY_ID[id] || null; }
  function validBeatCount(T) {
    var n = 0;
    for (var i = 0; i < CONST.BEAT_TIMES.length; i++) if (CONST.BEAT_TIMES[i] < T - 0.02) n++;
    return n;
  }

  root.PpopgiEngine = {
    CONST: CONST, PRIZES: PRIZES, GRADES: GRADES, MODES: MODES, MODE_LIST: MODE_LIST,
    URL_MODE: URL_MODE, MODE_URL: MODE_URL,
    mulberry32: mulberry32, round4: round4, clamp: clamp,
    layoutOrder: layoutOrder, noiseSequence: noiseSequence, layoutPositions: layoutPositions,
    kstParts: kstParts, kstDateStr: kstDateStr, kstSeed: kstSeed, dayBefore: dayBefore, randomSeed: randomSeed,
    carryTimes: carryTimes, makeCarry: makeCarry, makeEmptyCarry: makeEmptyCarry,
    stepCarry: stepCarry, tapCarry: tapCarry,
    createRun: createRun, alivePrizes: alivePrizes, strongNext: strongNext,
    beginGrab: beginGrab, closeGrab: closeGrab, stepRun: stepRun, tapRun: tapRun,
    finishAttempt: finishAttempt, shouldContinue: shouldContinue,
    gradeOfCount: gradeOfCount, finish: finish,
    successWindow: successWindow, simulateCarry: simulateCarry,
    prizeById: prizeById, validBeatCount: validBeatCount
  };
})(typeof window !== 'undefined' ? window : globalThis);

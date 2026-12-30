/* =====================================================================
   골목 제기왕 (/games/jegi/) — 규칙·물리·점수 엔진 (DOM 없음)
   · 1게임-스펙(game-spec.json)의 물리·상태·점수·등급·시드 값을 그대로 구현
   · window.JegiEngine 으로 내보내고, Playwright 단위 테스트에서 그대로 실행한다
   ===================================================================== */
(function (root) {
  'use strict';

  /* ---------- 논리 화면 · 좌표 ---------- */
  var W = 390, H = 844;
  var FOOT_X = 195;
  var KICK_LINE_Y = 750;
  var GROUND_Y = 806;
  var SHUTTLE_R = 18;
  var MISS_Y = GROUND_Y - SHUTTLE_R;      /* 788 — 제기 중심이 이 아래로 내려가면 놓침 */
  var KICK_X_MIN = FOOT_X - 54;           /* 141 */
  var KICK_X_MAX = FOOT_X + 54;           /* 249 */
  var PERFECT_X_MIN = FOOT_X - 18;        /* 177 */
  var PERFECT_X_MAX = FOOT_X + 18;        /* 213 */
  var KICK_Y_MIN = 560, KICK_Y_MAX = 800;
  var WALL_MARGIN = 18;
  var WALL_X_MIN = WALL_MARGIN + SHUTTLE_R;         /* 36 */
  var WALL_X_MAX = W - WALL_MARGIN - SHUTTLE_R;     /* 354 */

  /* ---------- 물리 ---------- */
  var GRAVITY_BASE = 1250;                /* g = GRAVITY_BASE × speedMul² */
  var KICK_VY_BASE = 810;                 /* vy = −KICK_VY_BASE × speedMul */
  var STUN_SEC = 0.30;                    /* 헛발 스턴 */
  var RESPAWN_SEC = 0.70;                 /* 놓침 뒤 리스폰 지연 */
  var WIND_MAX = 55;
  var WIND_EVERY = 8;
  var WIND_FIRST5_CLAMP = 15;
  var KICK_VX_RAND = 60;
  var PERFECT_VX_SCALE = 0.4;
  var PERFECT_WIND_SCALE = 0.5;
  var SERVE_START_Y = 150;
  var SERVE_RESPAWN_Y = 170;
  var SERVE_LAND_SPREAD = 48;             /* 서브가 발 위(±48px)에 떨어지도록 착지 보정 */
  var DT_CLAMP = 1 / 30;
  var RAW_DT_CAP = 0.25;

  /* ---------- 점수 ---------- */
  var BASE_SEC = 60;
  var PRACTICE_KICKS = 3;
  var ZERO_MISS_BONUS = 100;
  var KICK_BASE = 10;
  var PERFECT_BONUS = 5;
  var MAX_KICK_SCORE = 30;

  /* ---------- 모드 ---------- */
  var MODES = {
    basic: {
      id: 'basic', urlKey: 'b', label: '한 판 60초', short: '한 판',
      durationSec: BASE_SEC, maxMiss: 3, zeroMissBonus: ZERO_MISS_BONUS,
      timerVisible: true, bestKey: 'best.basic', rankKey: 'rank.basic'
    },
    challenge: {
      id: 'challenge', urlKey: 'c', label: '헐랭이', short: '헐랭이',
      durationSec: null, maxMiss: 1, zeroMissBonus: 0,
      timerVisible: false, bestKey: 'best.challenge', rankKey: 'rank.challenge'
    },
    daily: {
      id: 'daily', urlKey: 'd', label: '오늘의 제기', short: '오늘의 제기',
      durationSec: BASE_SEC, maxMiss: 3, zeroMissBonus: ZERO_MISS_BONUS,
      timerVisible: true, bestKey: 'best.daily', rankKey: 'rank.daily'
    }
  };
  var MODE_LIST = [MODES.basic, MODES.challenge, MODES.daily];
  var URL_MODE = { b: 'basic', c: 'challenge', d: 'daily' };
  var MODE_URL = { basic: 'b', challenge: 'c', daily: 'd' };

  /* ---------- 등급 ---------- */
  var GRADES = [
    { min: 0, max: 199, id: 'left_me', label: '제기가 나를 떠났다', meme: '제기가 나를 떠났다… 발만 나갔다' },
    { min: 200, max: 449, id: 'onlooker', label: '문방구 구경꾼', meme: '문방구 앞에서 구경만 했다' },
    { min: 450, max: 799, id: 'alley_kid', label: '골목 제기 소년', meme: '오늘 골목은 내 거' },
    { min: 800, max: 1199, id: 'master', label: '제기 명인', meme: '제기 하나는 자신 있다' },
    { min: 1200, max: 1999, id: 'heollaengi', label: '헐랭이', meme: '발 안 내리고 계속 찬다' },
    { min: 2000, max: null, id: 'king', label: '골목 제기왕', meme: '이 골목 제기왕은 나다' }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ---------- 시드 PRNG (mulberry32) ---------- */
  function mulberry32(a) {
    a = a >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function randomSeed() {
    try {
      if (root.crypto && root.crypto.getRandomValues) {
        var a = new Uint32Array(1);
        root.crypto.getRandomValues(a);
        return a[0] % 100000000;
      }
    } catch (e) { /* ignore */ }
    return Math.floor(Math.random() * 100000000);
  }

  /* ---------- 날짜 (Asia/Seoul) ---------- */
  function kstParts(date) {
    var d = date ? new Date(date) : new Date();
    var k = new Date(d.getTime() + 9 * 3600 * 1000);
    return { y: k.getUTCFullYear(), m: k.getUTCMonth() + 1, day: k.getUTCDate(), dow: k.getUTCDay() };
  }
  function pad2(n) { return n < 10 ? '0' + n : '' + n; }
  function kstDateStr(date) {
    var p = kstParts(date);
    return p.y + '-' + pad2(p.m) + '-' + pad2(p.day);
  }
  function kstSeed(date) {
    var p = kstParts(date);
    return p.y * 10000 + p.m * 100 + p.day;
  }
  function dayBefore(dateStr) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
    if (!m) return '';
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]) - 24 * 3600 * 1000;
    var d = new Date(t);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  /* ---------- 점수식 ---------- */
  function speedMul(combo) {
    var c = Math.max(0, Math.floor(combo || 0));
    return Math.min(1 + 0.05 * Math.floor(c / 5), 1.8);
  }
  function comboMult(combo) {
    var c = Math.max(0, Math.floor(combo || 0));
    return 1 + 0.25 * Math.min(Math.floor(c / 5), 4);
  }
  function kickScore(comboAfterIncrement, perfect) {
    return Math.round((KICK_BASE + (perfect ? PERFECT_BONUS : 0)) * comboMult(comboAfterIncrement));
  }
  function airtime(combo) {
    /* 체공시간 = 2·v/g = 1.296 / speedMul */
    return (2 * KICK_VY_BASE / GRAVITY_BASE) / speedMul(combo);
  }
  function apexHeight() {
    /* 정점 높이 = v²/(2g) = 262.44px — 콤보와 무관하게 일정 */
    return (KICK_VY_BASE * KICK_VY_BASE) / (2 * GRAVITY_BASE);
  }
  function grade(score) {
    var s = Math.max(0, Math.floor(score || 0));
    for (var i = 0; i < GRADES.length; i++) {
      var g = GRADES[i];
      if (s >= g.min && (g.max === null || s <= g.max)) return g;
    }
    return GRADES[GRADES.length - 1];
  }

  /* ---------- 판정 ---------- */
  function classifyTap(sh) {
    if (!sh || !sh.active) return 'whiff';
    if (!(sh.vy > 0)) return 'whiff';                 /* 내려오는 중(vy>0)만 */
    var dx = Math.abs(sh.x - FOOT_X);
    if (sh.y >= KICK_Y_MIN && sh.y <= KICK_Y_MAX && dx <= 54) {
      return dx <= 18 ? 'perfect' : 'normal';
    }
    return 'whiff';
  }

  /* ---------- 공중에서 발 위(KICK_LINE_Y)로 내려올 때의 x ---------- */
  function landXFor(x0, y0, vy0, vx, g) {
    var a = 0.5 * g, b = vy0, c = y0 - KICK_LINE_Y;
    var disc = b * b - 4 * a * c;
    if (disc < 0) return null;
    var t = (-b + Math.sqrt(disc)) / (2 * a);
    if (!(t > 0) || !isFinite(t)) return null;
    var x = clamp(x0, WALL_X_MIN, WALL_X_MAX);
    var v = vx, rem = t, guard = 0;
    while (rem > 1e-6 && guard++ < 12) {
      if (v === 0) { break; }
      var dist = v > 0 ? (WALL_X_MAX - x) : (x - WALL_X_MIN);
      if (dist < 0) dist = 0;
      var tw = dist / Math.abs(v);
      if (tw >= rem) { x += v * rem; rem = 0; break; }
      x = v > 0 ? WALL_X_MAX : WALL_X_MIN;
      rem -= tw;
      v = -v;
    }
    if (rem > 1e-6) x += v * rem;
    return { x: clamp(x, WALL_X_MIN, WALL_X_MAX), t: t };
  }

  /* 킥 방향 보정: 바람·랜덤으로 발 위(±54px)를 벗어나 영영 닿지 못하는 일이 없도록,
     착지 예상 x가 Kick Zone을 벗어나면 존 안쪽 경계로만 살짝 밀어 준다(공정성 보정). */
  function ensureReachable(x0, y0, vy0, vx, g) {
    var res = landXFor(x0, y0, vy0, vx, g);
    if (!res) return vx;
    var LO = KICK_X_MIN + 4, HI = KICK_X_MAX - 4; /* 145 .. 245 */
    if (res.x >= LO && res.x <= HI) return vx;
    var aim = clamp(res.x, LO, HI);
    return (aim - x0) / res.t;
  }

  /* ---------- 바람 (시드 전용 스트림 → 같은 시드 = 같은 바람 순서) ---------- */
  function drawWind(run) {
    var r = run.windRng();
    var w = (r * 2 - 1) * WIND_MAX;
    if (run.kicks < 5) w = clamp(w, -WIND_FIRST5_CLAMP, WIND_FIRST5_CLAMP);
    run.windIndex++;
    return w;
  }

  /* ---------- 서브 ---------- */
  function serve(run, startY) {
    var sm = speedMul(run.combo);
    var g = GRAVITY_BASE * sm * sm;
    var tFall = Math.sqrt(2 * Math.max(1, (KICK_LINE_Y - startY)) / g);
    var landX = FOOT_X + (run.rng() * 2 - 1) * SERVE_LAND_SPREAD;
    var spawnX = clamp(landX - run.wind * tFall, WALL_X_MIN, WALL_X_MAX);
    var sh = run.shuttle;
    sh.x = spawnX; sh.y = startY; sh.vx = run.wind; sh.vy = 0; sh.active = true;
    run.events.push({ type: 'serve', startY: startY, x: spawnX });
  }

  /* ---------- 판 만들기 ---------- */
  function createRun(opts) {
    opts = opts || {};
    var mode = MODES[opts.mode] ? opts.mode : 'basic';
    var cfg = MODES[mode];
    var seed = (typeof opts.seed === 'number' && isFinite(opts.seed)) ? (Math.floor(opts.seed) >>> 0) : randomSeed();
    var practice = !!opts.practice;
    var run = {
      mode: mode, cfg: cfg, seed: seed, practice: practice,
      rng: mulberry32(seed),
      windRng: mulberry32((seed ^ 0x9E3779B9) >>> 0),
      wind: 0, windIndex: 0,
      score: 0, kicks: 0, combo: 0, maxCombo: 0, perfects: 0, misses: 0, whiffs: 0,
      practiceKicks: 0, practiceTarget: practice ? PRACTICE_KICKS : 0,
      elapsed: 0, remaining: cfg.durationSec == null ? null : cfg.durationSec,
      stun: 0, respawn: 0, over: false, endReason: '',
      shuttle: { x: FOOT_X, y: -100, vx: 0, vy: 0, active: false },
      target: (typeof opts.target === 'number' && isFinite(opts.target)) ? opts.target : null,
      lastKick: null,
      events: []
    };
    run.wind = drawWind(run);
    serve(run, SERVE_START_Y);
    return run;
  }

  function drainEvents(run) {
    if (!run || !run.events || !run.events.length) return [];
    return run.events.splice(0, run.events.length);
  }

  /* ---------- 시간 진행 ---------- */
  function step(run, rawDt) {
    if (!run || run.over) return run;
    var raw = (typeof rawDt === 'number' && isFinite(rawDt) && rawDt > 0) ? rawDt : 0;
    if (raw > RAW_DT_CAP) raw = RAW_DT_CAP;
    var dt = Math.min(raw, DT_CLAMP);

    /* 타이머: 실경과 시간 누적 (basic/daily 60초, challenge 경과 표시) */
    if (!run.practice) {
      run.elapsed += raw;
      if (run.cfg.durationSec != null) {
        run.remaining = run.cfg.durationSec - run.elapsed;
        if (run.remaining <= 0) {
          run.remaining = 0;
          run.elapsed = run.cfg.durationSec;
          run.over = true;
          run.endReason = 'timeup';
          run.events.push({ type: 'over', reason: 'timeup' });
          return run;
        }
      }
    }

    if (run.stun > 0) run.stun = Math.max(0, run.stun - dt);

    if (run.respawn > 0) {
      run.respawn -= dt;
      if (run.respawn <= 0) {
        run.respawn = 0;
        if (!run.over) serve(run, SERVE_RESPAWN_Y);
      }
    }

    var sh = run.shuttle;
    if (sh.active) {
      var sm = speedMul(run.combo);
      var g = GRAVITY_BASE * sm * sm;
      /* 속도 베를레 적분: 정점 높이가 콤보와 무관하게 유지된다 */
      sh.y += sh.vy * dt + 0.5 * g * dt * dt;
      sh.vy += g * dt;
      sh.x += sh.vx * dt;
      if (sh.x < WALL_X_MIN) { sh.x = WALL_X_MIN + (WALL_X_MIN - sh.x); sh.vx = Math.abs(sh.vx); }
      else if (sh.x > WALL_X_MAX) { sh.x = WALL_X_MAX - (sh.x - WALL_X_MAX); sh.vx = -Math.abs(sh.vx); }
      sh.x = clamp(sh.x, WALL_X_MIN, WALL_X_MAX);

      if (sh.vy > 0 && sh.y >= MISS_Y) {
        sh.y = MISS_Y;
        sh.active = false;
        run.combo = 0;
        if (run.practice) {
          run.respawn = 0.45;
          run.events.push({ type: 'miss', practice: true, x: sh.x });
        } else {
          run.misses++;
          run.events.push({ type: 'miss', x: sh.x, misses: run.misses });
          if (run.misses >= run.cfg.maxMiss) {
            run.over = true;
            run.endReason = 'miss';
            run.events.push({ type: 'over', reason: 'miss' });
            return run;
          }
          run.respawn = RESPAWN_SEC;
        }
      }
    }
    return run;
  }

  /* ---------- 킥 물리 ---------- */
  function kickShuttle(run, perfect, comboForSpeed) {
    var sh = run.shuttle;
    var sm = speedMul(comboForSpeed);
    var g = GRAVITY_BASE * sm * sm;
    var r = (run.rng() * 2 - 1) * KICK_VX_RAND;
    var vx = perfect
      ? (run.wind * PERFECT_WIND_SCALE + r * PERFECT_VX_SCALE)
      : (run.wind + r);
    sh.vy = -KICK_VY_BASE * sm;
    sh.vx = ensureReachable(sh.x, sh.y, sh.vy, vx, g);
  }

  /* ---------- 탭 판정 ---------- */
  function tap(run) {
    if (!run || run.over) return { kind: 'ignored' };

    if (run.stun > 0) {
      /* 스턴 중 입력은 헛발(연타 방지) — 콤보는 이미 0 */
      run.whiffs++;
      run.events.push({ type: 'whiff', stunned: true });
      return { kind: 'whiff', stunned: true };
    }
    if (run.respawn > 0 || !run.shuttle.active) {
      run.whiffs++;
      run.combo = 0;
      run.stun = STUN_SEC;
      run.events.push({ type: 'whiff', stunned: false });
      return { kind: 'whiff', stunned: false };
    }

    var sh = run.shuttle;
    var kind = classifyTap(sh);
    if (kind === 'whiff') {
      run.whiffs++;
      run.combo = 0;
      run.stun = STUN_SEC;
      run.events.push({ type: 'whiff', x: sh.x, y: sh.y });
      return { kind: 'whiff' };
    }

    var perfect = kind === 'perfect';

    if (run.practice) {
      run.practiceKicks++;
      kickShuttle(run, perfect, 0);
      var pdone = run.practiceKicks >= run.practiceTarget;
      run.events.push({ type: 'kick', kind: kind, perfect: perfect, practice: true, practiceKicks: run.practiceKicks, gain: 0, combo: 0, x: sh.x, y: sh.y });
      if (pdone) {
        sh.active = false;
        run.events.push({ type: 'practiceDone' });
      }
      return { kind: kind, practice: true, practiceKicks: run.practiceKicks, done: pdone };
    }

    run.kicks++;
    run.combo++;
    if (run.combo > run.maxCombo) run.maxCombo = run.combo;
    if (perfect) run.perfects++;
    var gain = kickScore(run.combo, perfect);
    run.score += gain;

    if (run.kicks % WIND_EVERY === 0) {
      run.wind = drawWind(run);
      run.events.push({ type: 'wind', wind: run.wind, kicks: run.kicks });
    }

    kickShuttle(run, perfect, run.combo);
    run.lastKick = { kind: kind, gain: gain, combo: run.combo, perfect: perfect };
    run.events.push({ type: 'kick', kind: kind, perfect: perfect, gain: gain, combo: run.combo, x: sh.x, y: sh.y, score: run.score, practice: false });
    return { kind: kind, perfect: perfect, gain: gain, combo: run.combo, score: run.score };
  }

  /* ---------- 끝 · 결과 ---------- */
  function finish(run) {
    var bonus = 0;
    if (!run.practice && run.cfg.zeroMissBonus > 0 && run.misses === 0) bonus = run.cfg.zeroMissBonus;
    var finalScore = run.score + bonus;
    var g = grade(finalScore);
    return {
      mode: run.mode, seed: run.seed, score: finalScore, kickScore: run.score, bonus: bonus,
      kicks: run.kicks, maxCombo: run.maxCombo, perfects: run.perfects,
      misses: run.misses, whiffs: run.whiffs,
      durationSec: Math.round(run.elapsed * 10) / 10,
      endReason: run.endReason || 'timeup',
      grade: g, at: Date.now()
    };
  }

  root.JegiEngine = {
    W: W, H: H, FOOT_X: FOOT_X, KICK_LINE_Y: KICK_LINE_Y, GROUND_Y: GROUND_Y,
    SHUTTLE_R: SHUTTLE_R, MISS_Y: MISS_Y,
    KICK_X_MIN: KICK_X_MIN, KICK_X_MAX: KICK_X_MAX,
    PERFECT_X_MIN: PERFECT_X_MIN, PERFECT_X_MAX: PERFECT_X_MAX,
    KICK_Y_MIN: KICK_Y_MIN, KICK_Y_MAX: KICK_Y_MAX,
    WALL_MARGIN: WALL_MARGIN, WALL_X_MIN: WALL_X_MIN, WALL_X_MAX: WALL_X_MAX,
    GRAVITY_BASE: GRAVITY_BASE, KICK_VY_BASE: KICK_VY_BASE,
    STUN_SEC: STUN_SEC, RESPAWN_SEC: RESPAWN_SEC,
    WIND_MAX: WIND_MAX, WIND_EVERY: WIND_EVERY, WIND_FIRST5_CLAMP: WIND_FIRST5_CLAMP,
    KICK_VX_RAND: KICK_VX_RAND, PERFECT_VX_SCALE: PERFECT_VX_SCALE, PERFECT_WIND_SCALE: PERFECT_WIND_SCALE,
    SERVE_START_Y: SERVE_START_Y, SERVE_RESPAWN_Y: SERVE_RESPAWN_Y, SERVE_LAND_SPREAD: SERVE_LAND_SPREAD,
    DT_CLAMP: DT_CLAMP, BASE_SEC: BASE_SEC, PRACTICE_KICKS: PRACTICE_KICKS,
    ZERO_MISS_BONUS: ZERO_MISS_BONUS, KICK_BASE: KICK_BASE, PERFECT_BONUS: PERFECT_BONUS, MAX_KICK_SCORE: MAX_KICK_SCORE,
    MODES: MODES, MODE_LIST: MODE_LIST, URL_MODE: URL_MODE, MODE_URL: MODE_URL, GRADES: GRADES,
    mulberry32: mulberry32, randomSeed: randomSeed,
    kstParts: kstParts, kstDateStr: kstDateStr, kstSeed: kstSeed, dayBefore: dayBefore, pad2: pad2,
    speedMul: speedMul, comboMult: comboMult, kickScore: kickScore, airtime: airtime, apexHeight: apexHeight, grade: grade,
    clamp: clamp, classifyTap: classifyTap, landXFor: landXFor, ensureReachable: ensureReachable,
    createRun: createRun, drainEvents: drainEvents, step: step, tap: tap, finish: finish
  };
})(typeof window !== 'undefined' ? window : globalThis);

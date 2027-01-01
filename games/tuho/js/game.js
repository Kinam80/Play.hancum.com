/* =====================================================================
   한 발 투호 (/games/tuho/) — 규칙·물리·점수 엔진 (DOM 없음)
   · 기획서(tuho-game-spec.json v1.0)의 물리·판정·점수·등급·시드 값을 그대로 구현
   · window.TuhoEngine 으로 내보내고, 단위 테스트·QA 에서 그대로 실행한다
   ===================================================================== */
(function (root) {
  'use strict';

  /* ---------- 논리 화면 · 좌표 ---------- */
  var W = 390, H = 844;
  var LAUNCH = { x: 40, y: 716 };
  var GROUND_STRIKE_Y = 700;
  var OUT_X_MIN = 4, OUT_X_MAX = 386;
  var ARROW_R = 3;
  var RIM_W = 5;

  /* ---------- 물리 상수 ---------- */
  var GRAVITY = 1400;                    /* px/s² */
  var V_MIN = 460, V_MAX = 1150;         /* v0 = 460 + 690·power */
  var PULL_DEAD = 14, PULL_MAX = 150;    /* power = clamp((L−14)/136, 0, 1) */
  var ELEV_MIN = 40, ELEV_MAX = 85;      /* 도(°) */
  var WIND_UNIT = 24;                    /* 바람 1단계 = 24 px/s² */
  var PREVIEW_SEC = 0.45, PREVIEW_STEP = 0.03, PREVIEW_DOTS = 15;
  var FIXED_DT = 1 / 120;
  var MAX_SUBSTEPS = 6;
  var FRAME_DT_CLAMP = 0.05;
  var FLIGHT_MAX_SEC = 4.0;
  var RESOLVE_HIT_SEC = 0.65, RESOLVE_MISS_SEC = 0.55;
  var COUNTDOWN = { labels: ['3', '2', '1', '쏘아!'], times: [0.55, 0.55, 0.55, 0.35], retryLabel: '쏘아!', retrySec: 0.45 };

  /* ---------- 반사 상수 ---------- */
  var BOUNCE = {
    rim: { vyAbs: 0.40, vyBase: 120, vxMul: 0.55, vxPush: 90, wobble: 0.25 },
    earRim: { vyAbs: 0.35, vyBase: 100, vxMul: 0.55, vxPush: 80, wobble: 0.20 },
    body: { vyMul: 0.50, vxMul: -0.35, vxPush: 30, wobble: 0.20 }
  };

  /* ---------- 항아리 3개 · 귀 고리 2개 ---------- */
  var JARS = [
    { id: 'near', name: '가까운 항아리', pts: 1, cx: 150, rimY: 610, rx: 24, ry: 8, height: 84, baseY: 694, belly: 44, foot: 22.9, dots: 1 },
    { id: 'mid', name: '가운데 항아리', pts: 2, cx: 228, rimY: 566, rx: 20, ry: 7, height: 72, baseY: 638, belly: 36, foot: 18.7, dots: 2 },
    { id: 'far', name: '먼 항아리', pts: 3, cx: 304, rimY: 524, rx: 16, ry: 6, height: 60, baseY: 584, belly: 29, foot: 15.1, dots: 3 }
  ];
  var EARS = [
    { id: 'earL', jar: 'far', cx: 271, cy: 542, rIn: 8, rOut: 13 },
    { id: 'earR', jar: 'far', cx: 337, cy: 542, rIn: 8, rOut: 13 }
  ];
  var EAR_Y = 542;

  function jarById(id) {
    for (var i = 0; i < JARS.length; i++) if (JARS[i].id === id) return JARS[i];
    return null;
  }
  function earById(id) {
    for (var i = 0; i < EARS.length; i++) if (EARS[i].id === id) return EARS[i];
    return null;
  }

  /* ---------- 모드 ---------- */
  var MODES = {
    basic: { id: 'basic', urlKey: 'b', key: 'b', label: '한 판', short: '한 판', tag: '한 판', icon: '🏹', arrows: 10, wind: 'standard', bestKey: 'best.b', rankKey: 'rank.b', ranked: true, desc: '10발 · 자유 바람' },
    daily: { id: 'daily', urlKey: 'd', key: 'd', label: '오늘의 투호', short: '오늘의 투호', tag: '오늘', icon: '📅', arrows: 10, wind: 'standard', bestKey: 'best.d', rankKey: 'rank.d', ranked: true, desc: '모두 같은 바람' },
    windday: { id: 'windday', urlKey: 'w', key: 'w', label: '바람의 날', short: '바람의 날', tag: '바람', icon: '🌪', arrows: 3, wind: 'strong', bestKey: 'best.w', rankKey: 'rank.w', ranked: true, desc: '3발 · 강풍 ±3단계' },
    practice: { id: 'practice', urlKey: 'p', key: 'p', label: '연습 무풍', short: '연습 무풍', tag: '연습', icon: '🌿', arrows: 10, wind: 'none', bestKey: 'best.p', rankKey: 'rank.p', ranked: false, desc: '10발 · 바람 없음' }
  };
  var MODE_LIST = [MODES.basic, MODES.daily, MODES.windday, MODES.practice];
  var URL_MODE = { b: 'basic', d: 'daily', w: 'windday', p: 'practice' };
  var MODE_URL = { basic: 'b', daily: 'd', windday: 'w', practice: 'p' };

  /* ---------- 등급 5단계 ---------- */
  var GRADES = [
    { min: 0, max: 5, id: 'dodged', label: '화살이 항아리를 피했다', meme: '화살이 나를 이겼다… 항아리만 봤다' },
    { min: 6, max: 11, id: 'beginner', label: '투호 입문', meme: '이제 항아리가 보인다' },
    { min: 12, max: 17, id: 'alley_king', label: '동네 투호왕', meme: '동네 어르신도 고개를 끄덕였다' },
    { min: 18, max: 24, id: 'court_master', label: '궁중 투호 명인', meme: '궁궐 잔치에 불러도 되겠다' },
    { min: 25, max: null, id: 'prodigy', label: '투호 신동', meme: '이 손은 화살을 부른다' }
  ];

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function sign(v) { return v >= 0 ? 1 : -1; }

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

  /* ---------- 바람 시퀀스 (시드만으로 결정 · 첫 발 0) ---------- */
  function windSequence(seed, mode) {
    var cfg = MODES[mode] || MODES.basic;
    var n = cfg.arrows;
    var out = [];
    var i;
    if (cfg.wind === 'none') {
      for (i = 0; i < n; i++) out.push(0);
      return out;
    }
    var rng = mulberry32(((seed >>> 0) ^ 0x9E3779B9) >>> 0);
    if (cfg.wind === 'strong') {
      /* 바람의 날: ±1..±3 (0 없음) */
      for (i = 0; i < n; i++) {
        var lv = Math.floor(rng() * 6) - 3;
        if (lv >= 0) lv += 1;
        out.push(lv);
      }
      return out;
    }
    out.push(0);
    for (i = 1; i < n; i++) out.push(Math.floor(rng() * 5) - 2);
    return out;
  }
  function windAccFor(level) { return (level || 0) * WIND_UNIT; }
  function windInfo(level) {
    var lv = clamp(Math.round(level || 0), -3, 3);
    var abs = Math.abs(lv);
    var dir = lv > 0 ? '→' : (lv < 0 ? '←' : '');
    var word = abs === 0 ? '무풍' : (abs === 1 ? '약풍' : '강풍');
    return {
      level: lv, abs: abs, dir: dir, word: word,
      text: abs === 0 ? '바람 무풍' : ('바람 ' + dir + ' ' + word),
      pips: abs === 0 ? 0 : (abs >= 2 ? 2 : 1),
      filled: abs === 0 ? 0 : (abs >= 2 ? 2 : 1)
    };
  }

  /* ---------- 조준 · 발사 ---------- */
  function v0For(power) { return V_MIN + (V_MAX - V_MIN) * clamp(power, 0, 1); }
  function powerFromPull(len) { return clamp((len - PULL_DEAD) / (PULL_MAX - PULL_DEAD), 0, 1); }
  function pullFromPower(power) { return PULL_DEAD + (PULL_MAX - PULL_DEAD) * clamp(power, 0, 1); }
  /* 드래그 벡터 F = P − P0 (화면 좌표, y 아래로 증가) → 고도각 φ(도)·힘·당김 길이 */
  function aimFromDrag(dx, dy) {
    var len = Math.sqrt(dx * dx + dy * dy);
    var phi = ELEV_MIN;
    if (len > 0.0001) phi = clamp(Math.atan2(dy, -dx) * 180 / Math.PI, ELEV_MIN, ELEV_MAX);
    return { len: len, pull: Math.min(len, PULL_MAX), power: powerFromPull(len), phi: phi };
  }
  function velocityFor(phiDeg, power) {
    var a = clamp(phiDeg, ELEV_MIN, ELEV_MAX) * Math.PI / 180;
    var v0 = v0For(power);
    return { v0: v0, vx: v0 * Math.cos(a), vy: -v0 * Math.sin(a) };
  }

  /* ---------- 항아리 몸통 반폭 w(y) ---------- */
  function halfWidth(jar, y) {
    var s = (y - jar.rimY) / jar.height;
    if (s < 0) s = 0; else if (s > 1) s = 1;
    if (s < 0.32) {
      var t = s / 0.32;
      return jar.rx + (jar.belly - jar.rx) * (1 - (1 - t) * (1 - t));
    }
    var t2 = (s - 0.32) / 0.68;
    var e = t2 < 0.5 ? 2 * t2 * t2 : 1 - Math.pow(-2 * t2 + 2, 2) / 2;
    return jar.belly + (jar.foot - jar.belly) * e;
  }

  /* ---------- 교차 판정 도우미 ---------- */
  function crossAtY(px, py, x, y, Y) {
    if (py < Y && y >= Y && y > py) {
      var f = (Y - py) / (y - py);
      return { crossed: true, xc: px + f * (x - px) };
    }
    return { crossed: false, xc: 0 };
  }
  /* 입술면(y=rimY) 하강 교차 x 판정: hit / rim / null */
  function judgeLip(jar, px, py, x, y) {
    var c = crossAtY(px, py, x, y, jar.rimY);
    if (!c.crossed) return { crossed: false, result: null, xc: 0, dx: 0 };
    var dx = c.xc - jar.cx, ad = Math.abs(dx);
    if (ad <= jar.rx) return { crossed: true, result: 'hit', xc: c.xc, dx: dx, ad: ad };
    if (ad <= jar.rx + RIM_W) return { crossed: true, result: 'rim', xc: c.xc, dx: dx, ad: ad };
    return { crossed: true, result: null, xc: c.xc, dx: dx, ad: ad };
  }
  /* 귀 고리면(y=542) 하강 교차 x 판정: ear / earrim / null */
  function judgeEar(ear, px, py, x, y) {
    var c = crossAtY(px, py, x, y, ear.cy);
    if (!c.crossed) return { crossed: false, result: null, xc: 0, dx: 0 };
    var dx = c.xc - ear.cx, ad = Math.abs(dx);
    if (ad <= ear.rIn) return { crossed: true, result: 'ear', xc: c.xc, dx: dx, ad: ad };
    if (ad <= ear.rOut) return { crossed: true, result: 'earrim', xc: c.xc, dx: dx, ad: ad };
    return { crossed: true, result: null, xc: c.xc, dx: dx, ad: ad };
  }

  /* ---------- 점수 · 등급 ---------- */
  function bonusForStreak(newStreak) {
    if (newStreak === 2) return 1;
    if (newStreak === 3) return 2;
    if (newStreak === 4) return 3;
    return 0;
  }
  /* basePoints = 항아리 기본점(귀는 먼 항아리 3) · 귀 보너스 +5 는 isEar 일 때만 */
  function scoreFor(prevStreak, basePoints, isEar) {
    var streak = Math.max(0, Math.floor(prevStreak || 0)) + 1;
    var base = typeof basePoints === 'number' ? basePoints : (isEar ? 3 : 1);
    var earBonus = isEar ? 5 : 0;
    var bonus = bonusForStreak(streak);
    return { streak: streak, base: base, earBonus: earBonus, bonus: bonus, gain: base + earBonus + bonus };
  }
  function hudNextHint(streak) {
    if (streak <= 0) return '연속 도전';
    if (streak === 1) return '다음 +1';
    if (streak === 2) return '다음 +2';
    if (streak === 3) return '다음 +3';
    return '최대 보너스 유지';
  }
  function grade(score) {
    var s = Math.max(0, Math.floor(score || 0));
    for (var i = 0; i < GRADES.length; i++) {
      var g = GRADES[i];
      if (s >= g.min && (g.max === null || s <= g.max)) return g;
    }
    return GRADES[GRADES.length - 1];
  }

  /* ---------- 궤적 예고선 (0.45초 · 15점) ---------- */
  function previewPoints(phiDeg, power, windLevel) {
    var v = velocityFor(phiDeg, power);
    var wa = windAccFor(windLevel);
    var pts = [];
    var prev = { x: LAUNCH.x, y: LAUNCH.y };
    for (var i = 1; i <= PREVIEW_DOTS; i++) {
      var t = i * PREVIEW_STEP;
      if (t > PREVIEW_SEC + 1e-9) break;
      var x = LAUNCH.x + v.vx * t + 0.5 * wa * t * t;
      var y = LAUNCH.y + v.vy * t + 0.5 * GRAVITY * t * t;
      var stop = null;
      if (y > prev.y) {
        for (var j = 0; j < JARS.length; j++) {
          var jar = JARS[j];
          if (prev.y < jar.rimY && y >= jar.rimY) {
            var f = (jar.rimY - prev.y) / (y - prev.y);
            var xc = prev.x + f * (x - prev.x);
            if (Math.abs(xc - jar.cx) <= jar.rx) {
              stop = { kind: 'hit', jar: jar.id, x: xc, y: jar.rimY };
              break;
            }
          }
        }
        if (!stop && y >= GROUND_STRIKE_Y) stop = { kind: 'ground', x: x, y: GROUND_STRIKE_Y };
      }
      if (stop) {
        pts.push({ x: stop.x, y: stop.y, t: t, stop: true, kind: stop.kind, jar: stop.jar || null });
        break;
      }
      pts.push({ x: x, y: y, t: t, stop: false });
      prev = { x: x, y: y };
    }
    return pts;
  }

  /* ---------- 판 만들기 ---------- */
  function createRun(opts) {
    opts = opts || {};
    var mode = MODES[opts.mode] ? opts.mode : 'basic';
    var cfg = MODES[mode];
    var seed = (typeof opts.seed === 'number' && isFinite(opts.seed)) ? (Math.floor(opts.seed) >>> 0) : randomSeed();
    var windSeq = windSequence(seed, mode);
    return {
      mode: mode, cfg: cfg, seed: seed,
      arrowsTotal: cfg.arrows, arrowIndex: 0,
      windSeq: windSeq, windLevel: windSeq[0], windAcc: windAccFor(windSeq[0]),
      score: 0, hits: 0, streak: 0, maxStreak: 0, ears: 0, farHits: 0, nearHits: 0, midHits: 0,
      misses: 0, bonusTotal: 0,
      phase: 'READY', shot: null, lastOutcome: null, outcomes: [],
      target: (typeof opts.target === 'number' && isFinite(opts.target)) ? opts.target : null
    };
  }

  /* ---------- 발사 ---------- */
  function beginShot(run, phiDeg, power) {
    if (!run || run.phase !== 'READY') return null;
    var ph = clamp(typeof phiDeg === 'number' && isFinite(phiDeg) ? phiDeg : 72, ELEV_MIN, ELEV_MAX);
    var pw = clamp(typeof power === 'number' && isFinite(power) ? power : 0.3, 0, 1);
    var v = velocityFor(ph, pw);
    var wl = run.windSeq[run.arrowIndex];
    if (typeof wl !== 'number') wl = 0;
    var shot = {
      x: LAUNCH.x, y: LAUNCH.y, px: LAUNCH.x, py: LAUNCH.y,
      vx: v.vx, vy: v.vy, windLevel: wl, windAcc: windAccFor(wl),
      phi: ph, power: pw, v0: v.v0, t: 0,
      rimHits: 0, bodyHits: 0, earRimHits: 0,
      events: [], trail: [{ x: LAUNCH.x, y: LAUNCH.y }], active: true
    };
    run.shot = shot;
    run.windLevel = wl;
    run.windAcc = windAccFor(wl);
    run.phase = 'FLYING';
    return shot;
  }

  function drainShotEvents(run) {
    if (!run || !run.shot || !run.shot.events || !run.shot.events.length) return [];
    return run.shot.events.splice(0, run.shot.events.length);
  }

  /* ---------- 판정 결과 정산 ---------- */
  function resolveOutcome(run, out) {
    var shot = run.shot;
    run.phase = 'RESOLVE';
    out.arrow = run.arrowIndex + 1;
    out.windLevel = shot ? shot.windLevel : run.windLevel;
    out.hit = (out.kind === 'hit' || out.kind === 'ear');
    if (out.hit) {
      var isEar = out.kind === 'ear';
      var jarPts = isEar ? 3 : out.pts;
      var sc = scoreFor(run.streak, jarPts, isEar);
      run.streak = sc.streak;
      if (run.streak > run.maxStreak) run.maxStreak = run.streak;
      run.score += sc.gain;
      run.bonusTotal += sc.bonus;
      run.hits += 1;
      out.base = sc.base;
      out.earBonus = sc.earBonus;
      out.bonus = sc.bonus;
      out.gain = sc.gain;
      out.streak = sc.streak;
      out.pts = sc.base + sc.earBonus;
      if (isEar) {
        run.ears += 1;
      } else if (out.jar === 'far') run.farHits += 1;
      else if (out.jar === 'mid') run.midHits += 1;
      else run.nearHits += 1;
    } else {
      out.gain = 0;
      out.bonus = 0;
      out.streak = 0;
      out.pts = 0;
      run.streak = 0;
      run.misses += 1;
    }
    if (shot) shot.active = false;
    run.lastOutcome = out;
    run.outcomes.push({
      arrow: out.arrow, kind: out.kind, jar: out.jar || null, ear: out.ear || null,
      reason: out.reason || null, pts: out.pts || 0, bonus: out.bonus || 0,
      gain: out.gain || 0, streak: out.streak || 0, windLevel: out.windLevel || 0
    });
    return out;
  }

  /* ---------- 고정 스텝 1/120초 비행 판정 (기획서 §6.4 · §6.9 순서 그대로) ---------- */
  function stepFlight(run, dt) {
    if (!run || run.phase !== 'FLYING' || !run.shot || !run.shot.active) return null;
    var s = run.shot;
    var h = dt || FIXED_DT;
    var px = s.x, py = s.y;
    /* 등가속도 정확 적분(속도 베를레): numpy 검산값(기준 해 중심 통과·비행시간 표)과 일치 */
    s.x += s.vx * h + 0.5 * s.windAcc * h * h;
    s.y += s.vy * h + 0.5 * GRAVITY * h * h;
    s.vx += s.windAcc * h;
    s.vy += GRAVITY * h;
    s.t += h;
    s.px = px; s.py = py;
    s.trail.push({ x: s.x, y: s.y });
    if (s.trail.length > 90) s.trail.shift();

    /* 1) 화면 밖 */
    if (s.x < OUT_X_MIN || s.x > OUT_X_MAX) {
      return resolveOutcome(run, { kind: 'miss', reason: 'out', x: s.x, y: s.y });
    }

    /* 2) 입술면 교차 (near → mid → far) */
    var j, jr, f, xc, dx, ad, sgn;
    for (j = 0; j < JARS.length; j++) {
      var jar = JARS[j];
      if (py < jar.rimY && s.y >= jar.rimY && s.y > py) {
        f = (jar.rimY - py) / (s.y - py);
        xc = px + f * (s.x - px);
        dx = xc - jar.cx; ad = Math.abs(dx);
        if (ad <= jar.rx) {
          return resolveOutcome(run, { kind: 'hit', jar: jar.id, pts: jar.pts, xc: xc, y: jar.rimY });
        }
        if (ad <= jar.rx + RIM_W) {
          sgn = dx >= 0 ? 1 : -1;
          s.vy = -Math.abs(s.vy) * BOUNCE.rim.vyAbs - BOUNCE.rim.vyBase;
          s.vx = s.vx * BOUNCE.rim.vxMul + sgn * BOUNCE.rim.vxPush;
          s.rimHits += 1;
          s.events.push({ type: 'rim', jar: jar.id, x: xc, y: jar.rimY });
        }
      }
    }

    /* 3) 귀 고리면 교차 (y = 542) */
    for (j = 0; j < EARS.length; j++) {
      var ear = EARS[j];
      if (py < ear.cy && s.y >= ear.cy && s.y > py) {
        f = (ear.cy - py) / (s.y - py);
        xc = px + f * (s.x - px);
        dx = xc - ear.cx; ad = Math.abs(dx);
        if (ad <= ear.rIn) {
          return resolveOutcome(run, { kind: 'ear', ear: ear.id, jar: 'far', pts: 8, xc: xc, y: ear.cy });
        }
        if (ad <= ear.rOut) {
          sgn = dx >= 0 ? 1 : -1;
          s.vy = -Math.abs(s.vy) * BOUNCE.earRim.vyAbs - BOUNCE.earRim.vyBase;
          s.vx = s.vx * BOUNCE.earRim.vxMul + sgn * BOUNCE.earRim.vxPush;
          s.earRimHits += 1;
          s.events.push({ type: 'earrim', ear: ear.id, x: xc, y: ear.cy });
        }
      }
    }

    /* 4) 몸통 옆면 */
    for (j = 0; j < JARS.length; j++) {
      var jb = JARS[j];
      var insideNow = s.y > jb.rimY && s.y < jb.baseY && Math.abs(s.x - jb.cx) < halfWidth(jb, s.y);
      var insidePrev = py > jb.rimY && py < jb.baseY && Math.abs(px - jb.cx) < halfWidth(jb, py);
      if (insideNow && !insidePrev) {
        var side = s.x >= jb.cx ? 1 : -1;
        s.vx = -s.vx * 0.35 + side * BOUNCE.body.vxPush;
        s.vy = s.vy * BOUNCE.body.vyMul;
        s.bodyHits += 1;
        s.events.push({ type: 'body', jar: jb.id, x: s.x, y: s.y });
      }
    }

    /* 5) 지면 */
    if (s.vy > 0 && s.y >= GROUND_STRIKE_Y) {
      return resolveOutcome(run, { kind: 'miss', reason: 'ground', x: s.x, y: GROUND_STRIKE_Y });
    }
    /* 6) 안전 종료 */
    if (s.t > FLIGHT_MAX_SEC) {
      return resolveOutcome(run, { kind: 'miss', reason: 'timeout', x: s.x, y: s.y });
    }
    return null;
  }

  /* ---------- 다음 화살 ---------- */
  function advanceArrow(run) {
    if (!run) return { finished: true };
    if (run.arrowIndex + 1 >= run.arrowsTotal) return { finished: true };
    run.arrowIndex += 1;
    run.shot = null;
    run.phase = 'READY';
    run.windLevel = run.windSeq[run.arrowIndex];
    run.windAcc = windAccFor(run.windLevel);
    return { finished: false, arrowIndex: run.arrowIndex, windLevel: run.windLevel };
  }

  /* ---------- 결과 ---------- */
  function finish(run) {
    var g = grade(run.score);
    return {
      mode: run.mode, seed: run.seed, score: run.score, hits: run.hits,
      arrowsTotal: run.arrowsTotal, maxStreak: run.maxStreak, ears: run.ears,
      farHits: run.farHits, nearHits: run.nearHits, midHits: run.midHits,
      misses: run.misses, bonusTotal: run.bonusTotal,
      windSeq: run.windSeq.slice(), outcomes: run.outcomes.slice(),
      grade: g, at: Date.now()
    };
  }

  /* ---------- 단발 시뮬레이션(테스트·검산용) — 같은 stepFlight 를 그대로 밟는다 ---------- */
  function simulateShot(opts) {
    opts = opts || {};
    var mode = opts.mode || 'practice';
    var seed = typeof opts.seed === 'number' ? opts.seed : 1;
    var run = createRun({ mode: mode, seed: seed });
    if (typeof opts.windLevel === 'number') {
      run.windSeq = run.windSeq.map(function () { return opts.windLevel; });
      run.windLevel = opts.windLevel;
      run.windAcc = windAccFor(opts.windLevel);
    }
    if (typeof opts.prevStreak === 'number') run.streak = opts.prevStreak;
    beginShot(run, opts.phi, opts.power);
    var guard = 0, out = null;
    while (run.phase === 'FLYING' && guard++ < 4000) out = stepFlight(run, FIXED_DT) || out;
    var shot = run.shot;
    var res = out || resolveOutcome(run, { kind: 'miss', reason: 'timeout', x: shot.x, y: shot.y });
    res.steps = guard;
    res.flightSec = Math.round(shot.t * 10000) / 10000;
    res.rimHits = shot.rimHits;
    res.bodyHits = shot.bodyHits;
    res.earRimHits = shot.earRimHits;
    res.events = shot.events.slice();
    res.scoreAfter = run.score;
    res.streakAfter = run.streak;
    res.landingX = Math.round(shot.x * 100) / 100;
    res.landingY = Math.round(shot.y * 100) / 100;
    return res;
  }

  var CONST = {
    W: W, H: H, LAUNCH: LAUNCH, GRAVITY: GRAVITY, V_MIN: V_MIN, V_MAX: V_MAX,
    PULL_DEAD: PULL_DEAD, PULL_MAX: PULL_MAX, ELEV_MIN: ELEV_MIN, ELEV_MAX: ELEV_MAX,
    WIND_UNIT: WIND_UNIT, PREVIEW_SEC: PREVIEW_SEC, PREVIEW_STEP: PREVIEW_STEP, PREVIEW_DOTS: PREVIEW_DOTS,
    FIXED_DT: FIXED_DT, MAX_SUBSTEPS: MAX_SUBSTEPS, FRAME_DT_CLAMP: FRAME_DT_CLAMP, FLIGHT_MAX_SEC: FLIGHT_MAX_SEC,
    RESOLVE_HIT_SEC: RESOLVE_HIT_SEC, RESOLVE_MISS_SEC: RESOLVE_MISS_SEC,
    GROUND_STRIKE_Y: GROUND_STRIKE_Y, OUT_X_MIN: OUT_X_MIN, OUT_X_MAX: OUT_X_MAX,
    ARROW_R: ARROW_R, RIM_W: RIM_W, EAR_Y: EAR_Y, COUNTDOWN: COUNTDOWN, BOUNCE: BOUNCE
  };

  root.TuhoEngine = {
    W: W, H: H, CONST: CONST,
    LAUNCH: LAUNCH, GRAVITY: GRAVITY, V_MIN: V_MIN, V_MAX: V_MAX,
    PULL_DEAD: PULL_DEAD, PULL_MAX: PULL_MAX, ELEV_MIN: ELEV_MIN, ELEV_MAX: ELEV_MAX,
    WIND_UNIT: WIND_UNIT, PREVIEW_SEC: PREVIEW_SEC, PREVIEW_STEP: PREVIEW_STEP, PREVIEW_DOTS: PREVIEW_DOTS,
    FIXED_DT: FIXED_DT, MAX_SUBSTEPS: MAX_SUBSTEPS, FRAME_DT_CLAMP: FRAME_DT_CLAMP,
    FLIGHT_MAX_SEC: FLIGHT_MAX_SEC, RESOLVE_HIT_SEC: RESOLVE_HIT_SEC, RESOLVE_MISS_SEC: RESOLVE_MISS_SEC,
    GROUND_STRIKE_Y: GROUND_STRIKE_Y, OUT_X_MIN: OUT_X_MIN, OUT_X_MAX: OUT_X_MAX,
    ARROW_R: ARROW_R, RIM_W: RIM_W, EAR_Y: EAR_Y, COUNTDOWN: COUNTDOWN, BOUNCE: BOUNCE,
    JARS: JARS, EARS: EARS, GRADES: GRADES, MODES: MODES, MODE_LIST: MODE_LIST,
    URL_MODE: URL_MODE, MODE_URL: MODE_URL,
    jarById: jarById, earById: earById, clamp: clamp,
    mulberry32: mulberry32, randomSeed: randomSeed,
    kstParts: kstParts, pad2: pad2, kstDateStr: kstDateStr, kstSeed: kstSeed, dayBefore: dayBefore,
    windSequence: windSequence, windAccFor: windAccFor, windInfo: windInfo,
    v0For: v0For, powerFromPull: powerFromPull, pullFromPower: pullFromPower,
    aimFromDrag: aimFromDrag, velocityFor: velocityFor, halfWidth: halfWidth,
    crossAtY: crossAtY, judgeLip: judgeLip, judgeEar: judgeEar,
    bonusForStreak: bonusForStreak, scoreFor: scoreFor, hudNextHint: hudNextHint, grade: grade,
    previewPoints: previewPoints,
    createRun: createRun, beginShot: beginShot, drainShotEvents: drainShotEvents,
    stepFlight: stepFlight, advanceArrow: advanceArrow, finish: finish, simulateShot: simulateShot
  };
})(typeof window !== 'undefined' ? window : globalThis);

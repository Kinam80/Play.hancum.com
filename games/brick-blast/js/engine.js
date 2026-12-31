/* =====================================================================
   벽돌깨기 도파민형 (/games/brick-blast/) — 물리·규칙 엔진 (DOM 없음)
   ---------------------------------------------------------------------
   · 논리 무대 360×600 — 렌더는 game.js 가 2배 캔버스에 그린다
   · 공 분열 캡슐 +3 / ×3 (최대 120공 성능 cap)
   · 파워업 캡슐 🔥 파이어볼(관통) · ↔ 넓은 패들 · 🛡 하단 방패 · 💣 폭탄
   · sub-stepped 충돌(한 서브스텝 ≤ 4px 이동 — 고속 뚫림 방지)
   · 입사각 클램프: |vy| ≥ speed × 0.24 (무한 수평 튕김 방지) · 패들 최대 65° 반사
   · 콤보 ×1~×12 (벽돌을 2.2초 안에 연달아 부수면 상승)
   ===================================================================== */
(function (root) {
  'use strict';

  /* ------------------------------------------------------------ 무대 상수 */
  var W = 360, H = 600;
  var WALL = 8, TOP = 8;
  var BALL_R = 5.5;
  var PADDLE_H = 12;
  var PADDLE_Y = H - 58;              // 패들 윗면 — 손가락에 가리지 않게 바닥에서 띄움
  var SHIELD_Y = H - 14;
  var MAX_BALLS = 120;
  var MAX_COMBO = 12;
  var COMBO_WINDOW = 2.2;
  var MAX_BOUNCE_ANGLE = 65 * Math.PI / 180;
  var MIN_VRATIO = 0.24;
  var COLS = 8;
  var CELL_W = (W - WALL * 2) / COLS;  // 43
  var BRICK_GAP = 4;
  var BRICK_W = CELL_W - BRICK_GAP;    // 39
  var BRICK_H = 20;
  var GRID_TOP = 56;
  var SUBSTEP_PX = 4;
  var MAX_SUBSTEPS = 64;
  var CAPSULE_W = 40, CAPSULE_H = 18, CAPSULE_VY = 105;
  var MAX_CAPSULES_ON_SCREEN = 4;
  var FIRE_TIME = 9, WIDE_TIME = 12, SHIELD_TIME = 12;
  var WIDE_MULT = 1.5;
  var BOMB_RADIUS = 88, BOMB_DAMAGE = 3;

  /* ------------------------------------------------------------ 모드 */
  var MODES = {
    easy: { key: 'easy', name: '쉬움', icon: '🧱', sub: '클래식 벽 · 기본 공 속도', stages: 5, speed: 235, speedStep: 12, paddleW: 78, lives: 3, dropRate: 0.09, layout: 'classic' },
    normal: { key: 'normal', name: '보통', icon: '🚇', sub: '터널·배수 벽 · 캡슐이 자주!', stages: 5, speed: 265, speedStep: 14, paddleW: 70, lives: 3, dropRate: 0.15, layout: 'tunnel' },
    hard: { key: 'hard', name: '하드', icon: '💀', sub: '다중 HP · 움직이는 벽', stages: 5, speed: 300, speedStep: 16, paddleW: 62, lives: 3, dropRate: 0.13, layout: 'hard' },
    endless: { key: 'endless', name: '무한 챌린지', icon: '♾️', sub: '스테이지마다 보스 벽 · 끝없이', stages: 0, speed: 265, speedStep: 0, paddleW: 68, lives: 3, dropRate: 0.14, layout: 'endless' }
  };

  /* ------------------------------------------------------------ 캡슐 (가중치 합 100) */
  var CAPSULES = {
    plus3: { key: 'plus3', icon: '+3', name: '공 +3', weight: 20, color: '#4ade80' },
    times3: { key: 'times3', icon: '×3', name: '공 ×3', weight: 13, color: '#a78bfa' },
    fire: { key: 'fire', icon: '🔥', name: '파이어볼', weight: 15, color: '#fb923c' },
    wide: { key: 'wide', icon: '↔', name: '넓은 패들', weight: 16, color: '#38bdf8' },
    shield: { key: 'shield', icon: '🛡', name: '하단 방패', weight: 16, color: '#34d399' },
    bomb: { key: 'bomb', icon: '💣', name: '폭탄', weight: 20, color: '#f87171' }
  };
  var CAPSULE_KEYS = ['plus3', 'times3', 'fire', 'wide', 'shield', 'bomb'];

  /* ------------------------------------------------------------ 벽 배치 (8열 고정)
     X = hp1 · D = hp2 · T = hp3 · G = 배수 벽(×2 점수, hp1) · C = 캡슐 벽(확정 드롭, hp1) · . = 빈칸   */
  var LAYOUTS = {
    classic: [
      ["XXXXXXXX", "XXXXXXXX", "XXXXXXXX", "XXXXXXXX", ".XXXXXX."],
      ["X.X.X.X.", ".X.X.X.X", "X.X.X.X.", ".X.X.X.X", "X.X.X.X."],
      ["XXXXXXXX", "X......X", "X.XXXX.X", "X......X", "XXXXXXXX"],
      ["..XXXX..", ".XXXXXX.", "XXXXXXXX", ".XXXXXX.", "..XXXX.."],
      ["X.XXXX.X", "XXXXXXXX", "X.XXXX.X", "XXXXXXXX", "X.XXXX.X"]
    ],
    tunnel: [
      ["XX.XX.XX", "XX.XX.XX", "CG.XX.GC", "XX.XX.XX", "XX.XX.XX"],
      ["CX.XXX.X", "XX.XXX.X", "XXX.XXXG", ".XXX.XXX", "GX.XXX.C"],
      ["XX.XXXXC", "XG.XXGX.", "CX.XXXX.", "XG.XXGX.", "XX.XXXX."],
      ["XXX..XXX", "XX....XX", "X.G..G.C", "XX....XX", "CXX..XXX"],
      ["GX.XX.XX", "CX.XX.XC", "XX.XX.XX", "GX.XXXX.", "XX.XX.XX"]
    ],
    hard: [
      ["T.T.T.T.", ".DDDDDD.", ".XXXXXX.", "DDDDDDDD", "X.X.X.X."],
      ["T.T.T.T.", ".DDDDDD.", "XXXXXXXX", ".DDDDDD.", "T.T.T.T."],
      ["D.D.D.D.", "DDDDDDDD", ".TTTTTT.", "X.X.X.X.", ".XXXXXX."],
      ["T.T.T.T.", ".XXXXXX.", "DD.DD.DD", ".XXXXXX.", "T.T.T.T."],
      ["T.T.T.T.", "DDDDDDDD", ".DDDDDD.", ".XXXXXX.", "X.X.X.X."]
    ]
  };
  var HARD_MOVE_ROWS = [[2], [1, 3], [2, 4], [1, 3], [2, 3]];

  /* ------------------------------------------------------------ 난수 */
  function seedFromString(str) {
    var h = 1779033703 ^ str.length, i;
    for (i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^ (h >>> 16)) >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------ 기본 도우미 */
  function speedFor(st) {
    var def = st.def || MODES[st.mode] || MODES.easy;
    if (def.stages > 0) return def.speed + (st.stage - 1) * def.speedStep;
    return def.speed + Math.min(90, (st.stage - 1) * 10);
  }
  function attachedBall(st) {
    for (var i = 0; i < st.balls.length; i++) if (st.balls[i].attached) return st.balls[i];
    return null;
  }
  function clampPaddle(st) {
    var p = st.paddle, half = p.w / 2;
    p.x = Math.max(WALL + half, Math.min(W - WALL - half, p.x));
    var ab = attachedBall(st);
    if (ab) { ab.x = p.x; ab.y = PADDLE_Y - ab.r; }
  }
  function movePaddle(st, cx) {
    if (!st) return;
    st.paddle.x = cx;
    clampPaddle(st);
  }
  function resetBall(st) {
    var sp = speedFor(st);
    st.balls = [{ x: st.paddle.x, y: PADDLE_Y - BALL_R, vx: 0, vy: -sp, r: BALL_R, speed: sp, attached: true }];
  }
  function launch(st) {
    if (!st || st.status !== 'aim') return false;
    var any = false;
    for (var i = 0; i < st.balls.length; i++) {
      var b = st.balls[i];
      if (b.attached) { b.attached = false; b.vx = 0; b.vy = -b.speed; any = true; }
    }
    if (any) { st.status = 'play'; st.shots++; st.events.push({ type: 'launch' }); }
    return any;
  }

  /* ------------------------------------------------------------ 입사각 클램프 */
  function clampAngle(b) {
    var sp = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    if (!sp) return b;
    if (Math.abs(sp - b.speed) > 1e-6) { b.vx *= b.speed / sp; b.vy *= b.speed / sp; }
    var minVy = b.speed * MIN_VRATIO;
    if (Math.abs(b.vy) < minVy) {
      var sign = b.vy >= 0 ? 1 : -1;
      b.vy = sign * minVy;
      var rem = b.speed * b.speed - b.vy * b.vy;
      var vx = Math.sqrt(Math.max(0, rem));
      b.vx = (b.vx < 0 ? -1 : 1) * vx;
    }
    return b;
  }

  /* ------------------------------------------------------------ 판 만들기 */
  function addBrick(st, col, row, hp, extra, gridTop) {
    var x = WALL + 2 + col * CELL_W;
    var y = (gridTop == null ? GRID_TOP : gridTop) + row * (BRICK_H + BRICK_GAP);
    var b = {
      x: x, baseX: x, y: y, w: BRICK_W, h: BRICK_H, hp: hp, maxHp: hp, alive: true,
      boss: false, capsule: false, mult: 0, move: null, moveAmp: 0, moveFreq: 0, phase: 0,
      col: col, row: row, hitFlash: 0, fireCD: 0
    };
    if (extra) for (var k in extra) b[k] = extra[k];
    st.bricks.push(b);
    return b;
  }

  function buildEndless(st) {
    var rng = st.rng, stage = st.stage, r, c;
    var bossHp = 8 + (stage - 1) * 4;
    var bossW = 150, bossH = 30;
    st.bricks.push({
      x: (W - bossW) / 2, baseX: (W - bossW) / 2, y: 44, w: bossW, h: bossH,
      hp: bossHp, maxHp: bossHp, alive: true, boss: true, capsule: false, mult: 0,
      move: null, moveAmp: 0, moveFreq: 0, phase: 0, col: -1, row: 0, hitFlash: 0, fireCD: 0
    });
    var rows = 4 + Math.min(3, Math.floor((stage - 1) / 2));
    var top = 100;
    for (r = 0; r < rows; r++) {
      for (c = 0; c < COLS; c++) {
        if (r > 0 && rng() < 0.22) continue;               // 구멍
        var hp = 1;
        if (rng() < 0.18 + Math.min(0.2, stage * 0.03)) hp = 2;
        if (stage >= 3 && rng() < 0.08) hp = 3;
        var br = addBrick(st, c, r, hp, null, top);
        if (rng() < 0.12) br.capsule = true;
      }
    }
  }

  function buildStage(st) {
    st.bricks = [];
    st.capsules = [];
    var def = st.def || MODES[st.mode];
    var stage = st.stage;
    if (st.mode === 'endless') {
      buildEndless(st);
    } else {
      var list = def.layout === 'hard' ? LAYOUTS.hard : (def.layout === 'tunnel' ? LAYOUTS.tunnel : LAYOUTS.classic);
      var rows = list[Math.min(stage - 1, list.length - 1)];
      var moveRows = def.layout === 'hard' ? HARD_MOVE_ROWS[Math.min(stage - 1, HARD_MOVE_ROWS.length - 1)] : [];
      for (var r = 0; r < rows.length; r++) {
        var line = rows[r];
        for (var c = 0; c < COLS; c++) {
          var ch = line[c];
          if (ch === '.') continue;
          var hp = ch === 'T' ? 3 : (ch === 'D' ? 2 : 1);
          var br = addBrick(st, c, r, hp, null);
          if (def.layout === 'tunnel') {
            if (ch === 'G') br.mult = 2;
            if (ch === 'C') br.capsule = true;
            if (ch === 'X' && (c + r * 3) % 11 === 0) br.capsule = true;
          }
          if (moveRows.indexOf(r) >= 0) {
            br.move = 'h';
            br.moveAmp = 14 + stage * 2;
            br.moveFreq = 1.0 + stage * 0.15;
            br.phase = r * 1.7;
          }
        }
      }
    }
    st.totalBricks = st.bricks.length;
    return st.bricks;
  }

  function createGame(modeKey, opts) {
    opts = opts || {};
    var mode = MODES[modeKey] ? modeKey : 'easy';
    var def = MODES[mode];
    var seed = opts.seed != null ? String(opts.seed) : ('bb:' + mode + ':' + Math.floor(Math.random() * 1e9));
    var rng = mulberry32(seedFromString(seed));
    var st = {
      mode: mode, def: def, seed: seed, rng: rng, W: W, H: H,
      stage: 1, score: 0, lives: def.lives,
      combo: 0, comboTimer: 0, maxCombo: 0,
      balls: [], bricks: [], capsules: [], particles: [],
      paddle: { x: W / 2, y: PADDLE_Y, w: def.paddleW, baseW: def.paddleW, h: PADDLE_H },
      fireTimer: 0, wideTimer: 0, shieldTimer: 0,
      broken: 0, maxBalls: 1, shots: 0, stagesCleared: 0, totalBricks: 0,
      status: 'aim', time: 0, shake: 0, events: []
    };
    buildStage(st);
    resetBall(st);
    return st;
  }

  /* ------------------------------------------------------------ 파티클 */
  function spawnBurst(st, x, y, n, color) {
    for (var i = 0; i < n; i++) {
      if (st.particles.length > 260) break;
      var a = st.rng() * Math.PI * 2, sp = 30 + st.rng() * 110;
      var life = 0.35 + st.rng() * 0.35;
      st.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 20, life: life, maxLife: life, size: 2 + st.rng() * 3.5, color: color });
    }
  }
  function updateParticles(st, dt) {
    var p = st.particles;
    for (var i = p.length - 1; i >= 0; i--) {
      var q = p[i];
      q.life -= dt;
      if (q.life <= 0) { p.splice(i, 1); continue; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 220 * dt; q.vx *= Math.max(0, 1 - 1.6 * dt);
    }
  }

  /* ------------------------------------------------------------ 캡슐 */
  function pickCapsuleKind(rng) {
    var total = 0, i;
    for (i = 0; i < CAPSULE_KEYS.length; i++) total += CAPSULES[CAPSULE_KEYS[i]].weight;
    var r = rng() * total;
    for (i = 0; i < CAPSULE_KEYS.length; i++) {
      r -= CAPSULES[CAPSULE_KEYS[i]].weight;
      if (r < 0) return CAPSULE_KEYS[i];
    }
    return CAPSULE_KEYS[CAPSULE_KEYS.length - 1];
  }
  function spawnCapsule(st, kind, x, y) {
    if (!CAPSULES[kind]) return null;
    var cx = Math.max(WALL + CAPSULE_W / 2 + 2, Math.min(W - WALL - CAPSULE_W / 2 - 2, x));
    var c = { x: cx, y: y, kind: kind, vy: CAPSULE_VY, w: CAPSULE_W, h: CAPSULE_H, originX: cx, originY: y, t: 0 };
    st.capsules.push(c);
    return c;
  }
  function maybeDropCapsule(st, br) {
    if (st.capsules.length >= MAX_CAPSULES_ON_SCREEN) return;
    var rng = st.rng;
    var drop = br.capsule || br.boss || (rng() < st.def.dropRate);
    if (!drop) return;
    spawnCapsule(st, pickCapsuleKind(rng), br.x + br.w / 2, br.y + br.h / 2);
  }

  function addBalls(st, n, x, y) {
    var src = null, i;
    for (i = 0; i < st.balls.length; i++) if (!st.balls[i].attached) { src = st.balls[i]; break; }
    if (!src) src = st.balls[0] || null;
    var speed = src ? src.speed : speedFor(st);
    var bx = (x != null) ? x : (src ? src.x : st.paddle.x);
    var by = (y != null) ? y : (src ? src.y : PADDLE_Y - 40);
    var added = 0;
    for (i = 0; i < n && st.balls.length < MAX_BALLS; i++) {
      var ang = -Math.PI / 2 + (i - (n - 1) / 2) * 0.42;
      st.balls.push({ x: bx, y: by, vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, r: BALL_R, speed: speed, attached: false });
      added++;
    }
    if (added && st.status === 'aim') st.status = 'play';
    return added;
  }

  function tripleBalls(st) {
    var list = st.balls.slice(), i, s;
    var signs = [-1, 1];
    for (i = 0; i < list.length; i++) {
      var b = list[i];
      if (b.attached) continue;
      for (s = 0; s < 2; s++) {
        if (st.balls.length >= MAX_BALLS) break;
        var a = Math.atan2(b.vy, b.vx) + signs[s] * 0.38;
        st.balls.push({ x: b.x, y: b.y, vx: Math.cos(a) * b.speed, vy: Math.sin(a) * b.speed, r: BALL_R, speed: b.speed, attached: false });
      }
    }
    return st.balls.length;
  }

  function explode(st, x, y) {
    st.shake = Math.max(st.shake, 10);
    st.events.push({ type: 'bomb', x: x, y: y, r: BOMB_RADIUS });
    for (var i = 0; i < st.bricks.length; i++) {
      var br = st.bricks[i];
      if (!br.alive) continue;
      var cx = Math.max(br.x, Math.min(x, br.x + br.w));
      var cy = Math.max(br.y, Math.min(y, br.y + br.h));
      if (Math.sqrt((cx - x) * (cx - x) + (cy - y) * (cy - y)) <= BOMB_RADIUS) {
        hurtBrick(st, br, br.boss ? BOMB_DAMAGE + 2 : BOMB_DAMAGE, null);
      }
    }
    for (var k = 0; k < 22; k++) {
      if (st.particles.length > 260) break;
      var a = st.rng() * Math.PI * 2, sp = 60 + st.rng() * 160;
      var life = 0.4 + st.rng() * 0.4;
      st.particles.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: life, maxLife: life, size: 3 + st.rng() * 4, color: k % 2 ? '#ffb347' : '#ff5c5c' });
    }
  }

  function collectCapsule(st, c) {
    st.events.push({ type: 'capsule', kind: c.kind, x: c.x, y: c.y });
    if (c.kind === 'plus3') addBalls(st, 3, c.x, Math.max(40, c.y - 40));
    else if (c.kind === 'times3') tripleBalls(st);
    else if (c.kind === 'fire') st.fireTimer = FIRE_TIME;
    else if (c.kind === 'wide') { st.wideTimer = WIDE_TIME; st.paddle.w = st.paddle.baseW * WIDE_MULT; clampPaddle(st); }
    else if (c.kind === 'shield') st.shieldTimer = SHIELD_TIME;
    else if (c.kind === 'bomb') explode(st, c.originX, c.originY);
  }

  function updateCapsules(st, dt) {
    var top = PADDLE_Y, pw = st.paddle.w, px = st.paddle.x;
    for (var i = st.capsules.length - 1; i >= 0; i--) {
      var c = st.capsules[i];
      c.y += c.vy * dt; c.t += dt;
      var cy0 = c.y - c.h / 2, cy1 = c.y + c.h / 2;
      if (cy1 >= top && cy0 <= top + PADDLE_H + 10 && Math.abs(c.x - px) <= pw / 2 + c.w / 2 - 3) {
        st.capsules.splice(i, 1);
        collectCapsule(st, c);
        continue;
      }
      if (cy0 > H) st.capsules.splice(i, 1);
    }
  }

  /* ------------------------------------------------------------ 벽돌 피해·콤보 */
  function hurtBrick(st, br, dmg, ball) {
    if (!br.alive) return;
    br.hp -= dmg;
    br.hitFlash = 1;
    if (br.hp <= 0) {
      br.alive = false;
      st.broken++;
      st.combo = Math.min(MAX_COMBO, st.combo + 1);
      st.comboTimer = COMBO_WINDOW;
      if (st.combo > st.maxCombo) st.maxCombo = st.combo;
      var mult = st.combo;
      var base = br.boss ? (300 * st.stage) : (10 * br.maxHp * (br.mult || 1));
      var gain = base * mult;
      st.score += gain;
      st.events.push({
        type: 'brick', x: br.x + br.w / 2, y: br.y + br.h / 2, w: br.w, h: br.h,
        gain: gain, combo: st.combo, boss: !!br.boss, mult: br.mult || 0, maxHp: br.maxHp
      });
      var col = br.boss ? '#ff6b8a' : (br.mult ? '#ffd43b' : (br.maxHp >= 3 ? '#a78bfa' : (br.maxHp === 2 ? '#ff8787' : '#7dd3fc')));
      spawnBurst(st, br.x + br.w / 2, br.y + br.h / 2, br.boss ? 26 : 10, col);
      if (br.boss) st.shake = Math.max(st.shake, 9);
      maybeDropCapsule(st, br);
      checkStageClear(st);
    } else {
      var hitGain = (br.boss ? 15 : 5) * Math.max(1, st.combo);
      st.score += hitGain;
      st.events.push({ type: 'hit', x: br.x + br.w / 2, y: br.y + br.h / 2, hp: br.hp, maxHp: br.maxHp, combo: st.combo, boss: !!br.boss, gain: hitGain });
      spawnBurst(st, br.x + br.w / 2, br.y + br.h / 2, 4, br.boss ? '#ffb3c4' : '#ffffff');
      if (br.boss) st.shake = Math.max(st.shake, 2.5);
    }
  }

  function checkStageClear(st) {
    for (var i = 0; i < st.bricks.length; i++) if (st.bricks[i].alive) return false;
    st.stagesCleared++;
    var finite = st.def.stages > 0;
    if (finite && st.stage >= st.def.stages) {
      st.status = 'win';
      st.events.push({ type: 'win', stage: st.stage, score: st.score });
    } else {
      st.status = 'clear';
      st.events.push({ type: 'clear', stage: st.stage, score: st.score });
    }
    return true;
  }

  /* ------------------------------------------------------------ 공 충돌 */
  function collidePaddle(st, b) {
    var p = st.paddle;
    if (b.vy <= 0) return false;
    var half = p.w / 2;
    if (b.y + b.r < PADDLE_Y || b.y - b.r > PADDLE_Y + PADDLE_H) return false;
    if (b.x < p.x - half - b.r || b.x > p.x + half + b.r) return false;
    b.y = PADDLE_Y - b.r;
    var off = (b.x - p.x) / half;
    off = Math.max(-1, Math.min(1, off));
    var ang = off * MAX_BOUNCE_ANGLE;
    b.vx = b.speed * Math.sin(ang);
    b.vy = -b.speed * Math.cos(ang);
    clampAngle(b);
    st.events.push({ type: 'paddle', x: b.x, combo: st.combo });
    return true;
  }

  function collideBricks(st, b) {
    for (var i = 0; i < st.bricks.length; i++) {
      var br = st.bricks[i];
      if (!br.alive) continue;
      if (b.x + b.r < br.x || b.x - b.r > br.x + br.w || b.y + b.r < br.y || b.y - b.r > br.y + br.h) continue;
      if (st.fireTimer > 0) {
        if (br.fireCD && st.time < br.fireCD) continue;   // 같은 통과에서 한 번만
        hurtBrick(st, br, 2, b);
        br.fireCD = st.time + 0.25;
        continue;                                         // 파이어볼: 반사 없이 관통
      }
      var ox = Math.min(b.x + b.r, br.x + br.w) - Math.max(b.x - b.r, br.x);
      var oy = Math.min(b.y + b.r, br.y + br.h) - Math.max(b.y - b.r, br.y);
      if (ox < oy) {
        if (b.x < br.x + br.w / 2) { b.vx = -Math.abs(b.vx); b.x = br.x - b.r; }
        else { b.vx = Math.abs(b.vx); b.x = br.x + br.w + b.r; }
      } else {
        if (b.y < br.y + br.h / 2) { b.vy = -Math.abs(b.vy); b.y = br.y - b.r; }
        else { b.vy = Math.abs(b.vy); b.y = br.y + br.h + b.r; }
      }
      clampAngle(b);
      hurtBrick(st, br, 1, b);
      return;
    }
  }

  function loseLife(st) {
    st.lives--;
    st.combo = 0; st.comboTimer = 0;
    st.fireTimer = 0; st.wideTimer = 0; st.shieldTimer = 0;
    st.paddle.w = st.paddle.baseW; clampPaddle(st);
    st.capsules = [];
    st.events.push({ type: 'lifeLost', lives: st.lives });
    if (st.lives <= 0) {
      st.status = 'over';
      st.events.push({ type: 'gameover', score: st.score, stage: st.stage, stagesCleared: st.stagesCleared });
    } else {
      resetBall(st);
      st.status = 'aim';
    }
  }

  function stepBalls(st, h) {
    for (var i = st.balls.length - 1; i >= 0; i--) {
      var b = st.balls[i];
      if (!b) continue;
      if (b.attached) continue;
      b.x += b.vx * h;
      b.y += b.vy * h;
      // 좌우·천장 벽
      if (b.x - b.r < WALL) { b.x = WALL + b.r; if (b.vx < 0) { b.vx = -b.vx; st.events.push({ type: 'wall' }); } }
      if (b.x + b.r > W - WALL) { b.x = W - WALL - b.r; if (b.vx > 0) { b.vx = -b.vx; st.events.push({ type: 'wall' }); } }
      if (b.y - b.r < TOP) { b.y = TOP + b.r; if (b.vy < 0) { b.vy = -b.vy; st.events.push({ type: 'wall' }); } }
      // 패들
      collidePaddle(st, b);
      // 벽돌
      collideBricks(st, b);
      // 하단 방패
      if (st.shieldTimer > 0 && b.vy > 0 && b.y + b.r >= SHIELD_Y) {
        b.y = SHIELD_Y - b.r;
        b.vy = -Math.abs(b.vy);
        st.events.push({ type: 'shield' });
      }
      // 바닥
      if (b.y - b.r > H) {
        st.balls.splice(i, 1);
        st.events.push({ type: 'ballLost' });
      }
    }
    if (st.status === 'play' && st.balls.length === 0) loseLife(st);
  }

  function updateMovingBricks(st) {
    for (var i = 0; i < st.bricks.length; i++) {
      var b = st.bricks[i];
      if (!b.alive || !b.move) continue;
      b.x = b.baseX + Math.sin(st.time * b.moveFreq + b.phase) * b.moveAmp;
    }
  }

  /* ------------------------------------------------------------ 월드 진행 */
  function stepWorld(st, dt) {
    st.events = [];
    if (st.status !== 'play' && st.status !== 'aim') return st.events;
    if (!(dt > 0)) return st.events;
    if (dt > 0.25) dt = 0.25;
    st.time += dt;
    if (st.shake > 0) st.shake = Math.max(0, st.shake - dt * 30);

    if (st.comboTimer > 0) {
      st.comboTimer -= dt;
      if (st.comboTimer <= 0) { st.comboTimer = 0; st.combo = 0; }
    }
    if (st.fireTimer > 0) st.fireTimer = Math.max(0, st.fireTimer - dt);
    if (st.shieldTimer > 0) st.shieldTimer = Math.max(0, st.shieldTimer - dt);
    if (st.wideTimer > 0) {
      st.wideTimer -= dt;
      if (st.wideTimer <= 0) { st.wideTimer = 0; st.paddle.w = st.paddle.baseW; clampPaddle(st); }
    }
    updateParticles(st, dt);
    updateMovingBricks(st);
    for (i = 0; i < st.bricks.length; i++) if (st.bricks[i].hitFlash > 0) st.bricks[i].hitFlash = Math.max(0, st.bricks[i].hitFlash - dt * 7);
    updateCapsules(st, dt);
    if (st.status !== 'play') return st.events;

    var maxSpeed = 0, i;
    for (i = 0; i < st.balls.length; i++) if (st.balls[i].speed > maxSpeed) maxSpeed = st.balls[i].speed;
    if (maxSpeed <= 0) return st.events;
    var steps = Math.max(1, Math.min(MAX_SUBSTEPS, Math.ceil(maxSpeed * dt / SUBSTEP_PX)));
    var h = dt / steps;
    for (var s = 0; s < steps; s++) {
      stepBalls(st, h);
      if (st.status !== 'play') break;
    }
    if (st.balls.length > st.maxBalls) st.maxBalls = st.balls.length;
    return st.events;
  }

  function advanceStage(st) {
    if (st.status !== 'clear') return false;
    st.stage++;
    st.combo = 0; st.comboTimer = 0;
    st.fireTimer = 0; st.wideTimer = 0; st.shieldTimer = 0;
    st.paddle.w = st.paddle.baseW; clampPaddle(st);
    st.capsules = [];
    buildStage(st);
    resetBall(st);
    st.status = 'aim';
    st.events = [{ type: 'stage', stage: st.stage }];
    return true;
  }

  /* ------------------------------------------------------------ 조준 가이드 (점선 경로) */
  function aimPath(st) {
    var b = attachedBall(st);
    if (!b) return [];
    var pts = [{ x: b.x, y: b.y }];
    var x = b.x, y = b.y, vx = 0, vy = -1;
    for (var step = 0; step < 600; step++) {
      x += vx * 3; y += vy * 3;
      var bounced = false;
      if (x - BALL_R < WALL) { x = WALL + BALL_R; vx = Math.abs(vx); bounced = true; }
      if (x + BALL_R > W - WALL) { x = W - WALL - BALL_R; vx = -Math.abs(vx); bounced = true; }
      if (y - BALL_R < TOP) { y = TOP + BALL_R; vy = Math.abs(vy); bounced = true; }
      if (bounced) pts.push({ x: x, y: y });
      var hit = false;
      for (var k = 0; k < st.bricks.length; k++) {
        var br = st.bricks[k];
        if (!br.alive) continue;
        if (x + BALL_R > br.x && x - BALL_R < br.x + br.w && y + BALL_R > br.y && y - BALL_R < br.y + br.h) { hit = true; break; }
      }
      if (hit) { pts.push({ x: x, y: y }); break; }
      if (y > H) break;
    }
    return pts;
  }

  /* ------------------------------------------------------------ 별점 · 공유 */
  function starsFor(modeKey, st) {
    if (st.status === 'win') return 3;
    var cleared = st.stagesCleared || 0;
    if (modeKey === 'endless') {
      if (cleared >= 5) return 3;
      if (cleared >= 2) return 2;
      if (cleared >= 1) return 1;
      return 0;
    }
    if (cleared >= 3) return 2;
    if (cleared >= 1) return 1;
    return 0;
  }

  function buildShareText(res) {
    var L = [];
    var star = res.stars >= 3 ? '★★★' : (res.stars === 2 ? '★★☆' : (res.stars === 1 ? '★☆☆' : '☆☆☆'));
    L.push('🧱 벽돌깨기 [' + res.modeName + ']');
    if (res.status === 'win') L.push(res.stagesCleared + '스테이지 ALL CLEAR! 🏆');
    else if (res.mode === 'endless') L.push(res.stagesCleared + '스테이지 클리어 · ' + res.stage + '스테이지까지!');
    else L.push(res.stagesCleared + '스테이지 클리어 · ' + res.stage + '스테이지에서 멈춤');
    L.push('점수 ' + String(res.score).replace(/\B(?=(\d{3})+(?!\d))/g, ',') + ' · 최대 콤보 ×' + res.maxCombo + ' · 벽돌 ' + res.broken + '개 · 최대 공 ' + res.maxBalls + '개 · ' + star);
    L.push('너도 도전 → https://play.hancum.com/games/brick-blast/');
    return L.join('\n');
  }

  root.BBEngine = {
    W: W, H: H, WALL: WALL, TOP: TOP, BALL_R: BALL_R, PADDLE_Y: PADDLE_Y, PADDLE_H: PADDLE_H, SHIELD_Y: SHIELD_Y,
    MAX_BALLS: MAX_BALLS, MAX_COMBO: MAX_COMBO, COMBO_WINDOW: COMBO_WINDOW, MAX_BOUNCE_ANGLE: MAX_BOUNCE_ANGLE,
    MIN_VRATIO: MIN_VRATIO, COLS: COLS, BRICK_W: BRICK_W, BRICK_H: BRICK_H, GRID_TOP: GRID_TOP,
    FIRE_TIME: FIRE_TIME, WIDE_TIME: WIDE_TIME, SHIELD_TIME: SHIELD_TIME, WIDE_MULT: WIDE_MULT,
    BOMB_RADIUS: BOMB_RADIUS, BOMB_DAMAGE: BOMB_DAMAGE, CAPSULE_W: CAPSULE_W, CAPSULE_H: CAPSULE_H, CAPSULE_VY: CAPSULE_VY,
    MODES: MODES, CAPSULES: CAPSULES, CAPSULE_KEYS: CAPSULE_KEYS, LAYOUTS: LAYOUTS, HARD_MOVE_ROWS: HARD_MOVE_ROWS,
    seedFromString: seedFromString, mulberry32: mulberry32,
    createGame: createGame, buildStage: buildStage, launch: launch, movePaddle: movePaddle, stepWorld: stepWorld,
    advanceStage: advanceStage, aimPath: aimPath, clampAngle: clampAngle, spawnCapsule: spawnCapsule,
    collectCapsule: collectCapsule, addBalls: addBalls, tripleBalls: tripleBalls, explode: explode, hurtBrick: hurtBrick,
    speedFor: speedFor, starsFor: starsFor, buildShareText: buildShareText, resetBall: resetBall,
    attachedBall: attachedBall, pickCapsuleKind: pickCapsuleKind
  };
})(typeof window !== 'undefined' ? window : this);

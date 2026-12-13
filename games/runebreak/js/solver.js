/* =====================================================================
   RUNEBREAK — 힌트용 솔버 (브라우저)
   verify_stages.py 와 같은 규칙을 옮긴 것. 지금 상태에서 클리어까지 가는
   한 수를 찾아 준다. (스테이지 검증의 최종 책임은 verify_stages.py)
   ===================================================================== */
(function (global) {
  'use strict';

  var BASE = ['flame', 'water', 'life', 'lightning', 'magic', 'moon',
              'sun', 'frost', 'ink', 'rose', 'earth', 'bone'];
  var NT = BASE.length;
  var SLOT_CAP = 7;

  function slotsOf(inv, wild) {
    var n = wild || 0;
    for (var i = 0; i < inv.length; i++) n += inv[i];
    return n;
  }
  var BOMB_SPAN = 2;

  function nowMs() {
    return (global.performance && global.performance.now) ? global.performance.now() : Date.now();
  }

  function build(state) {
    var n = state.tiles.length;
    var c = new Array(n), r = new Array(n), l = new Array(n);
    var keyColor = new Array(n), seal = new Array(n);
    var above = new Array(n), area = new Array(n);
    var chestNeed = new Array(n), pinNeed = new Array(n), swap = new Array(n);
    var type0 = new Array(n), base = new Uint8Array(n);
    var obstacles = [], hasTeleport = false, hasChest = false;
    var cidx = {};
    BASE.forEach(function (t, i) { cidx[t] = i; });

    state.tiles.forEach(function (t, i) {
      c[i] = t.c; r[i] = t.r; l[i] = t.l; type0[i] = t.type;
      keyColor[i] = t.keyColor; seal[i] = t.seal;
      chestNeed[i] = t.chestNeed || 0;
      pinNeed[i] = t.pinNeed || null;
      swap[i] = t.swap || null;
      if (t.type === 'chest' || t.type === 'pin') obstacles.push(i);
      if (t.type === 'chest') hasChest = true;
      if (t.type === 'teleport') hasTeleport = true;
      if (cidx[t.type] != null || t.type === 'rainbow') base[i] = 1;

      above[i] = [];
      for (var j = 0; j < n; j++) {
        var o = state.tiles[j];
        if (o.l > t.l && t.c < o.c + 2 && o.c < t.c + 2 && t.r < o.r + 2 && o.r < t.r + 2) above[i].push(j);
      }
      area[i] = [];
      if (t.type === 'bomb') {
        for (var k = 0; k < n; k++) {
          if (Math.abs(state.tiles[k].c - t.c) <= BOMB_SPAN && Math.abs(state.tiles[k].r - t.r) <= BOMB_SPAN) area[i].push(k);
        }
      }
    });

    return { n: n, c: c, r: r, l: l, type0: type0, keyColor: keyColor, seal: seal,
      above: above, area: area, chestNeed: chestNeed, pinNeed: pinNeed, swap: swap,
      base: base, obstacles: obstacles, hasTeleport: hasTeleport, hasChest: hasChest, cidx: cidx };
  }

  function keyOf(P, alive, inv, wild, unlocked, ice, mcnt, types) {
    var s = '';
    for (var i = 0; i < P.n; i++) s += alive[i];
    s += '|' + inv.join(',') + '|' + wild + '|' + unlocked;
    for (var k = 0; k < P.n; k++) s += ice[k];
    if (P.hasChest) s += '|' + mcnt;
    if (P.hasTeleport && types) s += '|' + types.join(',');
    return s;
  }

  function sweep(P, alive, mcnt) {
    for (var k = 0; k < P.obstacles.length; k++) {
      var i = P.obstacles[k];
      if (!alive[i]) continue;
      if (P.type0[i] === 'chest') {
        if (mcnt >= (P.chestNeed[i] || 3)) alive[i] = 0;
      } else {
        var need = P.pinNeed[i] || [];
        var all = true;
        for (var q = 0; q < need.length; q++) if (alive[need[q]]) { all = false; break; }
        if (all) alive[i] = 0;
      }
    }
    return alive;
  }

  function availableList(P, alive, unlocked, ice, types) {
    var out = [];
    for (var i = 0; i < P.n; i++) {
      if (!alive[i]) continue;
      var tp = types ? types[i] : P.type0[i];
      if (tp === 'chest' || tp === 'pin') continue;
      var blocked = false;
      for (var k = 0; k < P.above[i].length; k++) {
        if (alive[P.above[i][k]]) { blocked = true; break; }
      }
      if (blocked) continue;
      if (P.seal[i]) {
        var ci = P.cidx[P.seal[i]];
        if (ci == null || !(unlocked & (1 << ci))) continue;
      }
      if (ice[i] > 0) continue;
      out.push(i);
    }
    return out;
  }

  /** 인벤토리 매칭을 끝까지 처리한다. inv 는 제자리에서 바뀌고, wild 는 반환된다. */
  function resolveInv(inv, wild) {
    var chains = 0, guard = 0;
    while (guard++ < 24) {
      var k = -1;
      for (var t = 0; t < NT; t++) if (inv[t] >= 3) { k = t; break; }
      if (k >= 0) { inv[k] -= 3; chains++; continue; }
      if (wild >= 3) { wild -= 3; chains++; continue; }
      if (wild >= 1) {
        k = -1;
        for (var t2 = 0; t2 < NT; t2++) if (inv[t2] === 2) { k = t2; break; }
        if (k >= 0) { inv[k] = 0; wild -= 1; chains++; continue; }
      }
      if (wild >= 2) {
        k = -1;
        for (var t3 = 0; t3 < NT; t3++) if (inv[t3] === 1) { k = t3; break; }
        if (k >= 0) { inv[k] = 0; wild -= 2; chains++; continue; }
      }
      break;
    }
    return { wild: wild, chains: chains };
  }

  function won(P, alive) {
    for (var i = 0; i < P.n; i++) {
      if (alive[i] && P.base[i]) return false;
    }
    return true;
  }

  function apply(P, alive, inv, wild, unlocked, ice, mcnt, types, idx) {
    var a2 = alive.slice();
    var i2 = inv.slice();
    var w2 = wild;
    var u2 = unlocked;
    var ice2 = ice;
    var t2 = types;
    var tp = types ? types[idx] : P.type0[idx];
    var added = 0;
    a2[idx] = 0;

    if (tp === 'bomb') {
      var ar = P.area[idx];
      for (var i = 0; i < ar.length; i++) a2[ar[i]] = 0;
      return { alive: sweep(P, a2, mcnt), inv: i2, wild: w2, unlocked: u2, ice: ice2, mcnt: mcnt, types: t2, chains: 0, added: 0 };
    }
    if (tp === 'key') {
      var ci = P.cidx[P.keyColor[idx]];
      if (ci != null) u2 = u2 | (1 << ci);
      return { alive: sweep(P, a2, mcnt), inv: i2, wild: w2, unlocked: u2, ice: ice2, mcnt: mcnt, types: t2, chains: 0, added: 0 };
    }
    if (tp === 'teleport') {
      var pr = P.swap[idx];
      if (pr && alive[pr[0]] && alive[pr[1]]) {
        t2 = (types || P.type0).slice();
        var tmp = t2[pr[0]];
        t2[pr[0]] = t2[pr[1]];
        t2[pr[1]] = tmp;
      }
      return { alive: sweep(P, a2, mcnt), inv: i2, wild: w2, unlocked: u2, ice: ice2, mcnt: mcnt, types: t2, chains: 0, added: 0 };
    }
    if (tp === 'rainbow') {
      w2++; added = 1;
    } else {
      var bi = P.cidx[tp];
      if (bi == null) return null;
      i2[bi]++; added = 1;
    }

    var res = resolveInv(i2, w2);
    w2 = res.wild;
    var m2 = mcnt;
    if (res.chains) {
      ice2 = ice.slice();
      for (var j = 0; j < ice2.length; j++) if (ice2[j] > 0) ice2[j]--;
      m2 += res.chains;
    }
    return { alive: sweep(P, a2, m2), inv: i2, wild: w2, unlocked: u2, ice: ice2, mcnt: m2, types: t2, chains: res.chains, added: added };
  }

  function moveScore(P, alive, inv, wild, unlocked, ice, mcnt, types, idx) {
    var tp = types ? types[idx] : P.type0[idx], s = 0;
    if (P.cidx[tp] != null) {
      var cnt = inv[P.cidx[tp]];
      s = cnt === 2 ? 120 : (cnt === 1 ? 80 : 30);
    } else if (tp === 'rainbow') {
      s = (wild === 2 || inv.indexOf(2) >= 0) ? 110 : 65;
    } else if (tp === 'key') {
      var ci = P.cidx[P.keyColor[idx]];
      var need = false;
      if (ci != null && !(unlocked & (1 << ci))) {
        for (var j = 0; j < P.n; j++) {
          if (alive[j] && P.seal[j] === P.keyColor[idx]) { need = true; break; }
        }
      }
      s = need ? 95 : 20;
    } else if (tp === 'bomb') {
      s = 45;
    } else if (tp === 'teleport') {
      s = 35;
    }
    // 이 유물을 치우면 새로 열리는 유물 수
    var opened = 0;
    for (var m = 0; m < P.n; m++) {
      if (!alive[m] || m === idx) continue;
      var wasBlocked = false, stillBlocked = false;
      for (var k = 0; k < P.above[m].length; k++) {
        var up = P.above[m][k];
        if (!alive[up]) continue;
        wasBlocked = true;
        if (up !== idx) { stillBlocked = true; break; }
      }
      if (wasBlocked && !stillBlocked) opened++;
    }
    return s + opened * 3;
  }

  var Solver = {
    solve: function (state, opts) {
      opts = opts || {};
      var nodeLimit = opts.nodeLimit || 40000;
      var timeLimit = opts.timeLimit || 420;
      var t0 = nowMs();
      var P = build(state);
      var ice0 = new Int8Array(P.n);
      for (var i = 0; i < P.n; i++) ice0[i] = state.tiles[i].ice;

      var inv0 = new Array(NT), wild0 = 0;
      for (var q0 = 0; q0 < NT; q0++) inv0[q0] = 0;
      state.inv.forEach(function (it) {
        if (it.type === 'rainbow') wild0++;
        else if (P.cidx[it.type] != null) inv0[P.cidx[it.type]]++;
      });
      var unlocked0 = 0;
      BASE.forEach(function (t, idx) { if (state.unlocked[t]) unlocked0 |= 1 << idx; });

      var alive0 = new Uint8Array(P.n);
      for (var a = 0; a < P.n; a++) alive0[a] = state.tiles[a].alive ? 1 : 0;
      sweep(P, alive0, state.matchCount || 0);

      var types0 = P.hasTeleport ? P.type0.slice() : null;
      var mcnt0 = state.matchCount || 0;

      var nodes = 0, path = [], dead = Object.create(null), peak = 0;

      function dfs(alive, inv, wild, unlocked, ice, mcnt, types) {
        if (won(P, alive)) return true;
        var total = slotsOf(inv, wild);
        if (total >= SLOT_CAP) return false;
        nodes++;
        if (nodes > nodeLimit || (nowMs() - t0) > timeLimit) throw { timeout: true };

        var cands = availableList(P, alive, unlocked, ice, types);
        var scored = [];
        for (var c = 0; c < cands.length; c++) {
          scored.push({ idx: cands[c], s: moveScore(P, alive, inv, wild, unlocked, ice, mcnt, types, cands[c]) });
        }
        scored.sort(function (x, y) { return y.s - x.s; });

        for (var q = 0; q < scored.length; q++) {
          var idx = scored[q].idx;
          var r = apply(P, alive, inv, wild, unlocked, ice, mcnt, types, idx);
          if (!r) continue;
          if (!won(P, r.alive)) {
            var t2 = slotsOf(r.inv, r.wild);
            if (t2 >= SLOT_CAP) continue;
          }
          var key = keyOf(P, r.alive, r.inv, r.wild, r.unlocked, r.ice, r.mcnt, r.types);
          if (dead[key]) continue;

          path.push(idx);
          if (total + r.added > peak) peak = total + r.added;
          if (dfs(r.alive, r.inv, r.wild, r.unlocked, r.ice, r.mcnt, r.types)) return true;
          path.pop();
          dead[key] = 1;
        }
        return false;
      }

      var solved = false;
      try {
        solved = dfs(alive0, inv0, wild0, unlocked0, ice0, mcnt0, types0);
      } catch (e) {
        solved = false;
      }

      return {
        solved: solved,
        path: solved ? path.slice() : [],
        nodes: nodes,
        ms: Math.round(nowMs() - t0),
        peak: peak
      };
    },

    verifyStages: function (stages, Rules) {
      return stages.map(function (stage) {
        var st = Rules.createState(stage);
        var r = Solver.solve(st, { nodeLimit: 200000, timeLimit: 6000 });
        return { id: stage.id, solved: r.solved, moves: r.path.length, nodes: r.nodes };
      });
    }
  };

  global.RB = global.RB || {};
  global.RB.Solver = Solver;
})(window);

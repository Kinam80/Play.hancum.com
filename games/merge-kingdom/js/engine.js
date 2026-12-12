/* =====================================================================
   MERGE KINGDOM — 게임 규칙
   ---------------------------------------------------------------
   GDD 2.3 합성 규칙 / 2.5 생산기 / 2.9 경제 / 3.1 저장 요구사항
   상태 전이는 모두 이 파일을 지나고, 화면(ui.js)은 결과만 그린다.
   ===================================================================== */
(function (global) {
  'use strict';

  var D = global.MK.Data;
  var B = D.BALANCE;

  var E = {
    state: null,
    listeners: {},
    loaded: false
  };

  /* ---------------------------------------------------------- 이벤트 */
  E.on = function (name, fn) {
    (E.listeners[name] = E.listeners[name] || []).push(fn);
  };
  E.emit = function (name, payload) {
    (E.listeners[name] || []).forEach(function (fn) {
      try { fn(payload); } catch (e) { console.warn('[mk] listener', name, e); }
    });
  };

  /* ---------------------------------------------------------- 새 왕국 */
  function blankCounts() { return {}; }

  E.newState = function () {
    var s = {
      v: 2,
      createdAt: Date.now(),
      lastSavedAt: null,
      level: 1,
      xp: 0,
      gold: 120,
      gems: 1,
      energy: B.energyMax,
      energyTs: Date.now(),
      board: new Array(D.CELLS).fill(null),
      storage: [],
      producers: {},
      buildings: { keep: 1, farm: 1 },
      jobs: {},
      regions: ['meadow'],
      discovered: {},
      counts: blankCounts(),
      questIdx: 0,
      questBase: 0,
      stats: { merges: 0, produced: 0, bestTier: 1, built: 0, quests: 0 },
      lastQuestClaim: 0
    };
    // 시작 아이템을 보드 아래쪽에 흩어 놓는다.
    var cells = spawnOrder().slice(0, D.START_ITEMS.length).sort(function () { return 0.5 - Math.random(); });
    D.START_ITEMS.forEach(function (id, i) {
      var cell = cells[i];
      s.board[cell] = { id: id, born: Date.now() - 600 };
      s.discovered[id] = 1;
    });
    // 생산기는 가득 찬 상태에서 시작한다.
    D.PRODUCERS.forEach(function (p) {
      if (isProducerOpen(s, p.id)) s.producers[p.id] = { charges: p.max, at: Date.now() };
    });
    s.questBase = baseFor(s, 0);
    return s;
  };

  /* ---------------------------------------------------------- 도우미 */
  function isProducerOpen(s, pid) {
    var def = producerDef(pid);
    if (!def) return false;
    if (def.regionOnly) return s.regions.indexOf(def.region) >= 0;
    // 생산기는 그 건물이 세워져 있어야 돈다.
    var b = D.BUILDINGS.filter(function (x) { return x.producer === pid; })[0];
    if (!b) return true;
    return !!(s.buildings && s.buildings[b.id]);
  }

  function producerDef(pid) {
    return D.PRODUCERS.filter(function (p) { return p.id === pid; })[0];
  }

  E.isProducerOpen = isProducerOpen;
  E.producerDef = producerDef;

  /** 다음 충전까지 남은 시간(ms) */
  E.chargeLeft = function (pid) {
    var def = producerDef(pid);
    var p = E.state.producers[pid];
    if (!def || !p) return 0;
    if (p.charges >= def.max) return 0;
    var period = E.periodOf(pid) * 1000;
    return period - ((Date.now() - p.at) % period);
  };

  function spawnOrder() {
    var out = [];
    var colOrder = [3, 2, 4, 1, 5, 0, 6];
    for (var y = D.ROWS - 1; y >= 0; y--) {
      for (var i = 0; i < colOrder.length; i++) out.push(y * D.COLS + colOrder[i]);
    }
    return out;
  }

  E.spawnOrder = spawnOrder;

  E.freeCell = function () {
    var s = E.state, order = spawnOrder();
    for (var i = 0; i < order.length; i++) if (!s.board[order[i]]) return order[i];
    return -1;
  };

  function freeCells() {
    var s = E.state, out = [];
    for (var i = 0; i < s.board.length; i++) if (!s.board[i]) out.push(i);
    return out;
  }

  E.energy = function () {
    var s = E.state;
    var now = Date.now();
    if (s.energy >= B.energyMax) return s.energy;
    var gain = Math.floor((now - s.energyTs) / (B.energyRegenSec * 1000));
    if (gain <= 0) return s.energy;
    return Math.min(B.energyMax, s.energy + gain);
  };

  E.energyIn = function () {
    var s = E.state;
    if (s.energy >= B.energyMax) return 0;
    var rem = (B.energyRegenSec * 1000) - ((Date.now() - s.energyTs) % (B.energyRegenSec * 1000));
    return rem;
  };

  function settleEnergy() {
    var s = E.state;
    var now = Date.now();
    if (s.energy >= B.energyMax) { s.energyTs = now; return; }
    var gain = Math.floor((now - s.energyTs) / (B.energyRegenSec * 1000));
    if (gain > 0) {
      s.energy = Math.min(B.energyMax, s.energy + gain);
      s.energyTs += gain * B.energyRegenSec * 1000;
      if (s.energy >= B.energyMax) s.energyTs = now;
    }
  }

  /* ---------------------------------------------------------- 보너스 */
  var BONUS_MAP = {
    farm: 'food', sawmill: 'wood', quarry: 'stone',
    mine: 'mineral', smithy: 'mineral', tower: 'magic', market: 'treasure'
  };

  E.chainBonus = function (chain) {
    var s = E.state, b = 0;
    // 지역 보너스
    s.regions.forEach(function (r) {
      var def = D.REGIONS.filter(function (x) { return x.id === r; })[0];
      if (def) b += def.bonus;
    });
    // 건물 단계
    Object.keys(s.buildings).forEach(function (id) {
      if (BONUS_MAP[id] !== chain) return;
      b += 0.08 * (s.buildings[id] - 1);
    });
    // 본성
    if (s.buildings.keep) b += 0.04 * (s.buildings.keep - 1);
    // 주민
    var res = E.residents();
    var assigned = E.jobsAssigned();
    Object.keys(assigned).forEach(function (jid) {
      var job = D.JOBS.filter(function (j) { return j.id === jid; })[0];
      if (job && job.chain === chain) b += job.bonus * assigned[jid];
    });
    var total = D.JOBS.reduce(function (a, j) { return a + (assigned[j.id] || 0); }, 0);
    if (total > res) b *= 0.9;
    return Math.max(0, b);
  };

  E.periodOf = function (pid) {
    var def = producerDef(pid);
    if (!def) return 0;
    var chain = D.ITEMS[def.item].chain;
    var bonus = E.chainBonus(chain);
    return Math.max(6, def.period / (1 + bonus));
  };

  function accrue(p, def, now) {
    if (!p) return;
    if (p.charges >= def.max) { p.at = now; return; }
    var period = E.periodOf(def.id) * 1000;
    var steps = Math.floor((now - p.at) / period);
    if (steps <= 0) return;
    p.charges = Math.min(def.max, p.charges + steps);
    p.at = p.charges >= def.max ? now : p.at + steps * period;
  }

  E.accrueAll = function () {
    var s = E.state, now = Date.now();
    D.PRODUCERS.forEach(function (def) {
      if (!isProducerOpen(s, def.id)) return;
      if (!s.producers[def.id]) s.producers[def.id] = { charges: 0, at: now };
      accrue(s.producers[def.id], def, now);
    });
  };

  /* ---------------------------------------------------------- 생산 */
  E.produce = function (pid) {
    var s = E.state;
    var def = producerDef(pid);
    if (!def) return { ok: false, reason: 'none' };
    if (!isProducerOpen(s, pid)) return { ok: false, reason: 'locked', def: def };
    settleEnergy();
    E.accrueAll();
    var p = s.producers[pid];
    if (!p || p.charges <= 0) return { ok: false, reason: 'charge', def: def };
    if (s.energy < def.energy) return { ok: false, reason: 'energy', def: def };
    var cell = E.freeCell();
    if (cell < 0) return { ok: false, reason: 'full', def: def };

    p.charges -= 1;
    if (p.at > Date.now()) p.at = Date.now();
    s.energy -= def.energy;
    s.stats.produced++;

    // 보너스 생산 — 정해진 횟수마다 상위 단계 하나 더
    var got = [def.item];
    var made = s.stats.produced;
    if (def.bonus && made % def.bonus.every === 0) got.push(def.bonus.item);

    var placed = [];
    got.forEach(function (id, i) {
      var c = i === 0 ? cell : E.freeCell();
      if (c < 0) return;
      s.board[c] = { id: id, born: Date.now() };
      s.discovered[id] = 1;
      bump(s, 'produced:' + id);
      placed.push({ cell: c, id: id });
    });
    E.emit('change', { reason: 'produce' });
    E.emit('produce', { pid: pid, placed: placed, def: def });
    return { ok: true, placed: placed, def: def };
  };

  /* ---------------------------------------------------------- 합성 */
  function canMerge(a, b) {
    if (!a || !b) return false;
    if (a.id !== b.id) return false;
    var it = D.ITEMS[a.id];
    return !!(it && it.mergeTo);
  }

  function neighborThird(cell, id, exclude) {
    var s = E.state;
    var list = neighbors(cell).concat(neighbors(exclude));
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      if (c === exclude || c === cell) continue;
      var it = s.board[c];
      if (it && it.id === id) return c;
    }
    return -1;
  }

  function neighbors(cell) {
    if (cell < 0 || cell >= D.CELLS) return [];
    var x = cell % D.COLS, y = Math.floor(cell / D.COLS), n = [];
    if (x > 0) n.push(cell - 1);
    if (x < D.COLS - 1) n.push(cell + 1);
    if (y > 0) n.push(cell - D.COLS);
    if (y < D.ROWS - 1) n.push(cell + D.COLS);
    return n;
  }

  /* from 칸의 아이템을 to 칸으로 옮기거나 합친다. */
  E.moveOrMerge = function (from, to) {
    var s = E.state;
    if (from === to) return { ok: false, reason: 'same' };
    var a = s.board[from], b = s.board[to];
    if (!a) return { ok: false, reason: 'empty' };
    if (!b) {
      s.board[to] = a; s.board[from] = null;
      E.emit('change', { reason: 'move' });
      return { ok: true, kind: 'move' };
    }
    if (!canMerge(a, b)) {
      // 자리 바꾸기 — 합칠 수 없는 아이템끼리는 교환
      s.board[to] = a; s.board[from] = b;
      E.emit('change', { reason: 'swap' });
      return { ok: true, kind: 'swap' };
    }
    var it = D.ITEMS[a.id];
    var next = it.mergeTo;
    var third = neighborThird(to, it.id, from);
    var made = [];
    if (third >= 0) {
      // 3개 합성 → 상위 2개 (나란히)
      s.board[from] = null;
      s.board[to] = { id: next, born: Date.now() };
      s.board[third] = { id: next, born: Date.now() };
      made.push({ cell: to, id: next });
      made.push({ cell: third, id: next });
      s.stats.merges += 1;
      countMade(s, next, 2);
      awardMergeXP(s, next, 2);
      E.emit('change', { reason: 'merge' });
      E.emit('merge', { made: made, tier: D.ITEMS[next].tier, chain: D.ITEMS[next].chain, count: 3, cells: [from, to, third] });
      return { ok: true, kind: 'merge3', made: made };
    }
    s.board[from] = null;
    s.board[to] = { id: next, born: Date.now() };
    made.push({ cell: to, id: next });
    s.stats.merges += 1;
    countMade(s, next, 1);
    awardMergeXP(s, next, 1);
    E.emit('change', { reason: 'merge' });
    E.emit('merge', { made: made, tier: D.ITEMS[next].tier, chain: D.ITEMS[next].chain, count: 2, cells: [from, to] });
    return { ok: true, kind: 'merge2', made: made };
  };

  function countMade(s, id, n) {
    s.discovered[id] = 1;
    bump(s, 'made:' + id, n);
    var tier = D.ITEMS[id].tier;
    if (tier > s.stats.bestTier) s.stats.bestTier = tier;
  }

  function awardMergeXP(s, id, n) {
    var tier = D.ITEMS[id].tier;
    var lab = s.buildings.lab ? 1 + 0.1 * s.buildings.lab : 1;
    // 단계가 높을수록 많은 경험치 — 한 판을 오래 즐기도록 작게 잡았다.
    addXP(tier * n * lab);
  }

  function bump(s, key, n) {
    s.counts[key] = (s.counts[key] || 0) + (n || 1);
  }

  /* ---------------------------------------------------------- 판매·보관 */
  E.sell = function (cell) {
    var s = E.state;
    var it = s.board[cell];
    if (!it) return { ok: false };
    var def = D.ITEMS[it.id];
    var mult = s.buildings.market ? 1 + 0.1 * s.buildings.market : 1;
    var gold = Math.max(1, Math.round(def.sell * mult));
    s.gold += gold;
    s.board[cell] = null;
    E.emit('change', { reason: 'sell' });
    E.emit('sell', { gold: gold, id: it.id, cell: cell });
    return { ok: true, gold: gold };
  };

  E.storageCap = function () {
    var s = E.state;
    return B.storageBase + (s.buildings.warehouse ? B.storagePerLevel * s.buildings.warehouse : 0);
  };

  E.storeItem = function (cell) {
    var s = E.state;
    var it = s.board[cell];
    if (!it) return { ok: false };
    if (s.storage.length >= E.storageCap()) return { ok: false, reason: 'full' };
    s.storage.push(it.id);
    s.board[cell] = null;
    E.emit('change', { reason: 'store' });
    return { ok: true };
  };

  E.takeItem = function (idx, cell) {
    var s = E.state;
    if (idx < 0 || idx >= s.storage.length) return { ok: false };
    if (s.board[cell]) return { ok: false, reason: 'taken' };
    var id = s.storage.splice(idx, 1)[0];
    s.board[cell] = { id: id, born: Date.now() };
    E.emit('change', { reason: 'unstash' });
    return { ok: true, id: id };
  };

  E.sellStored = function (idx) {
    var s = E.state;
    if (idx < 0 || idx >= s.storage.length) return { ok: false };
    var id = s.storage[idx];
    var mult = s.buildings.market ? 1 + 0.1 * s.buildings.market : 1;
    var gold = Math.max(1, Math.round(D.ITEMS[id].sell * mult));
    s.gold += gold;
    s.storage.splice(idx, 1);
    E.emit('change', { reason: 'sell' });
    return { ok: true, gold: gold };
  };

  /* ---------------------------------------------------------- 건물 */
  E.buildingDef = function (id) {
    return D.BUILDINGS.filter(function (b) { return b.id === id; })[0];
  };

  E.buildCost = function (id, curLevel) {
    var b = E.buildingDef(id);
    if (!b) return null;
    var lv = curLevel || 0;
    if (lv === 0) {
      return { gold: b.gold, mats: (b.mats || []).map(function (m) { return { id: m.id, n: m.n }; }) };
    }
    var up = D.BUILDING_UP;
    var goldBase = b.gold > 0 ? b.gold : 90;
    var gold = Math.round(goldBase * Math.pow(up.goldMul, lv) * 0.75);
    var mats = (b.mats || []).map(function (m) {
      var it = D.ITEMS[m.id];
      var tier = Math.min(6, it.tier + Math.floor(up.matTierStep * lv));
      return { id: it.chain + '_0' + tier, n: m.n + lv };
    });
    if (!mats.length) mats = [{ id: 'wood_02', n: 2 + lv }, { id: 'stone_02', n: 1 + lv }];
    return { gold: gold, mats: mats };
  };

  E.ownedMats = function (mats) {
    var s = E.state, need = {}, have = {};
    mats.forEach(function (m) { need[m.id] = (need[m.id] || 0) + m.n; });
    s.board.forEach(function (it) { if (it && need[it.id]) have[it.id] = (have[it.id] || 0) + 1; });
    var out = {};
    Object.keys(need).forEach(function (id) {
      out[id] = { need: need[id], have: have[id] || 0, ok: (have[id] || 0) >= need[id] };
    });
    return out;
  };

  function consumeMats(mats) {
    var s = E.state, ok = true;
    var need = {};
    mats.forEach(function (m) { need[m.id] = (need[m.id] || 0) + m.n; });
    Object.keys(need).forEach(function (id) {
      var found = 0;
      for (var i = 0; i < s.board.length; i++) if (s.board[i] && s.board[i].id === id) found++;
      if (found < need[id]) ok = false;
    });
    if (!ok) return false;
    Object.keys(need).forEach(function (id) {
      var left = need[id];
      for (var i = s.board.length - 1; i >= 0 && left > 0; i--) {
        if (s.board[i] && s.board[i].id === id) { s.board[i] = null; left--; }
      }
    });
    return true;
  }

  E.canBuild = function (id) {
    var s = E.state, b = E.buildingDef(id);
    if (!b) return { ok: false, reason: 'none' };
    if (s.buildings[id]) return { ok: false, reason: 'built' };
    if (b.region && s.regions.indexOf(b.region) < 0) return { ok: false, reason: 'region' };
    if (s.level < b.req) return { ok: false, reason: 'level', req: b.req };
    var cost = E.buildCost(id, 0);
    if (s.gold < cost.gold) return { ok: false, reason: 'gold', cost: cost };
    var mats = E.ownedMats(cost.mats);
    var short = Object.keys(mats).filter(function (k) { return !mats[k].ok; });
    if (short.length) return { ok: false, reason: 'mats', cost: cost, mats: mats };
    return { ok: true, cost: cost };
  };

  E.build = function (id) {
    var chk = E.canBuild(id);
    if (!chk.ok) return chk;
    var s = E.state;
    var cost = chk.cost;
    if (!consumeMats(cost.mats)) return { ok: false, reason: 'mats' };
    s.gold -= cost.gold;
    s.buildings[id] = 1;
    s.stats.built++;
    bump(s, 'built:' + id);
    var b = E.buildingDef(id);
    addXP(b.xp || 40);
    if (b.producer && !s.producers[b.producer]) {
      var def = producerDef(b.producer);
      s.producers[b.producer] = { charges: def ? Math.min(2, def.max) : 1, at: Date.now() };
    }
    E.emit('change', { reason: 'build' });
    E.emit('build', { id: id, def: b });
    return { ok: true, def: b };
  };

  E.canUpgrade = function (id) {
    var s = E.state, b = E.buildingDef(id);
    if (!b) return { ok: false, reason: 'none' };
    var lv = s.buildings[id];
    if (!lv) return { ok: false, reason: 'unbuilt' };
    if (lv >= D.BUILDING_UP.max) return { ok: false, reason: 'max' };
    var cost = E.buildCost(id, lv);
    if (s.gold < cost.gold) return { ok: false, reason: 'gold', cost: cost };
    var mats = E.ownedMats(cost.mats);
    var short = Object.keys(mats).filter(function (k) { return !mats[k].ok; });
    if (short.length) return { ok: false, reason: 'mats', cost: cost, mats: mats };
    return { ok: true, cost: cost, level: lv };
  };

  E.upgrade = function (id) {
    var chk = E.canUpgrade(id);
    if (!chk.ok) return chk;
    var s = E.state;
    var cost = chk.cost;
    if (!consumeMats(cost.mats)) return { ok: false, reason: 'mats' };
    s.gold -= cost.gold;
    s.buildings[id] = (s.buildings[id] || 1) + 1;
    var b = E.buildingDef(id);
    addXP(Math.round((b.xp || 40) * D.BUILDING_UP.xpMul));
    E.emit('change', { reason: 'upgrade' });
    E.emit('build', { id: id, def: b, upgraded: true });
    return { ok: true, def: b, level: s.buildings[id] };
  };

  /* ---------------------------------------------------------- 주민 */
  E.residents = function () { return D.helper.residents(E.state); };
  E.jobsAssigned = function () {
    var s = E.state, out = {};
    D.JOBS.forEach(function (j) { out[j.id] = (s.jobs && s.jobs[j.id]) || 0; });
    return out;
  };
  E.jobsFree = function () {
    var a = E.jobsAssigned();
    var used = Object.keys(a).reduce(function (t, k) { return t + a[k]; }, 0);
    return Math.max(0, E.residents() - used);
  };
  E.assignJob = function (jid, delta) {
    var s = E.state;
    s.jobs = s.jobs || {};
    var cur = s.jobs[jid] || 0;
    if (delta > 0) {
      if (E.jobsFree() <= 0) return { ok: false, reason: 'free' };
    } else {
      if (cur <= 0) return { ok: false, reason: 'zero' };
    }
    s.jobs[jid] = Math.max(0, cur + delta);
    E.emit('change', { reason: 'jobs' });
    return { ok: true };
  };

  /* ---------------------------------------------------------- 지역 */
  E.canUnlockRegion = function (id) {
    var s = E.state;
    var def = D.REGIONS.filter(function (r) { return r.id === id; })[0];
    if (!def) return { ok: false, reason: 'none' };
    if (s.regions.indexOf(id) >= 0) return { ok: false, reason: 'already', def: def };
    if (s.level < def.req) return { ok: false, reason: 'level', def: def, req: def.req };
    if (id !== 'meadow' && !s.buildings.wall) return { ok: false, reason: 'wall', def: def };
    if (s.gold < def.gold) return { ok: false, reason: 'gold', def: def, cost: { gold: def.gold } };
    var mats = E.ownedMats(def.mats || []);
    var short = Object.keys(mats).filter(function (k) { return !mats[k].ok; });
    if (short.length) return { ok: false, reason: 'mats', def: def, mats: mats, cost: { gold: def.gold, mats: def.mats } };
    return { ok: true, def: def, cost: { gold: def.gold, mats: def.mats } };
  };

  E.unlockRegion = function (id) {
    var chk = E.canUnlockRegion(id);
    if (!chk.ok) return chk;
    var s = E.state;
    if (!consumeMats(chk.def.mats || [])) return { ok: false, reason: 'mats' };
    s.gold -= chk.def.gold;
    s.regions.push(id);
    if (chk.def.producer && !s.producers[chk.def.producer]) {
      var pdef = producerDef(chk.def.producer);
      s.producers[chk.def.producer] = { charges: pdef ? pdef.max : 1, at: Date.now() };
    }
    addXP(120);
    E.emit('change', { reason: 'region' });
    E.emit('region', { id: id, def: chk.def });
    return { ok: true, def: chk.def };
  };

  /* ---------------------------------------------------------- 레벨·경험치 */
  E.xpToNext = function () {
    var s = E.state;
    var next = D.XP_TABLE[Math.min(s.level, D.XP_TABLE.length - 1)];
    var cur = D.XP_TABLE[s.level - 1] || 0;
    return { cur: s.xp - cur, need: Math.max(1, next - cur), total: s.xp, levelStart: cur };
  };

  function addXP(n) {
    var s = E.state;
    if (!n) return;
    s.xp += n;
    var leveled = false;
    while (s.level < D.XP_TABLE.length - 1 && s.xp >= D.XP_TABLE[s.level]) {
      s.level++;
      leveled = true;
    }
    if (leveled) {
      E.emit('level', { level: s.level });
      E.emit('change.home');
    }
  }
  E.addXP = addXP;

  /* ---------------------------------------------------------- 퀘스트 */
  function questProg(s, idx) {
    var q = D.QUESTS[idx];
    if (!q) return 0;
    try { return q.prog(s) || 0; } catch (e) { return 0; }
  }
  E.questProg = questProg;

  E.quest = function () {
    var s = E.state;
    var idx = s.questIdx;
    var q = D.QUESTS[idx];
    if (!q) return { done: true, all: true, idx: idx };
    var raw = questProg(s, idx);
    // abs 퀘스트(레벨·주민·건물·지역)는 지금 상태 그대로, 누적 퀘스트는
    // 이 퀘스트를 받은 뒤의 증가분으로 센다.
    var cur = q.abs ? raw : Math.max(0, raw - (s.questBase || 0));
    return {
      idx: idx, def: q, cur: Math.min(cur, q.goal), raw: raw,
      goal: q.goal, ready: cur >= q.goal,
      total: D.QUESTS.length
    };
  };

  function baseFor(s, idx) {
    var q = D.QUESTS[idx];
    if (!q) return 0;
    var raw = questProg(s, idx);
    if (q.abs) return 0;
    // 이미 목표를 넘긴 상태로 퀘스트를 받아도 바로 깰 수 있게 기준선을 묶어 둔다.
    return Math.min(raw, Math.max(0, q.goal - 1));
  }

  E.claimQuest = function () {
    var qs = E.quest();
    if (qs.all || !qs.ready) return { ok: false, reason: 'notready' };
    var s = E.state, q = qs.def;
    var r = q.reward || {};
    if (r.gold) s.gold += r.gold;
    if (r.xp) addXP(r.xp);
    if (r.energy) { settleEnergy(); s.energy = Math.min(B.energyMax, s.energy + r.energy); }
    var placed = [];
    (r.items || []).forEach(function (m) {
      for (var i = 0; i < m.n; i++) {
        var cell = E.freeCell();
        if (cell < 0) { s.storage.push(m.id); s.discovered[m.id] = 1; continue; }
        s.board[cell] = { id: m.id, born: Date.now() };
        s.discovered[m.id] = 1;
        placed.push({ cell: cell, id: m.id });
      }
    });
    s.questIdx++;
    s.stats.quests++;
    s.lastQuestClaim = Date.now();
    s.questBase = baseFor(s, s.questIdx);
    E.emit('change', { reason: 'quest' });
    E.emit('quest', { def: q, reward: r, placed: placed });
    return { ok: true, def: q, reward: r, placed: placed };
  };

  /* ---------------------------------------------------------- 장터
     막힘 방지용 구제 창구. 기본 재료를 골드로 살 수 있다. (비싸게) */
  var SHOP = [
    { id: 'wood_01', price: 30 },
    { id: 'stone_01', price: 30 },
    { id: 'food_01', price: 25 },
    { id: 'mineral_01', price: 45 },
    { id: 'magic_01', price: 60 },
    { id: 'treasure_01', price: 35 }
  ];
  E.shopItems = SHOP;

  E.buy = function (id) {
    var s = E.state;
    var row = SHOP.filter(function (x) { return x.id === id; })[0];
    if (!row) return { ok: false, reason: 'none' };
    if (s.gold < row.price) return { ok: false, reason: 'gold' };
    var cell = E.freeCell();
    if (cell < 0) return { ok: false, reason: 'full' };
    s.gold -= row.price;
    s.board[cell] = { id: id, born: Date.now() };
    s.discovered[id] = 1;
    bump(s, 'produced:' + id);
    E.emit('change', { reason: 'buy' });
    return { ok: true, cell: cell, price: row.price };
  };

  /* ---------------------------------------------------------- 에너지 충전 */
  E.refillEnergy = function () {
    var s = E.state;
    settleEnergy();
    if (s.energy >= B.energyMax) return { ok: false, reason: 'full' };
    if (s.gems < B.energyRefillGem) return { ok: false, reason: 'gems' };
    s.gems -= B.energyRefillGem;
    s.energy = Math.min(B.energyMax, s.energy + B.energyRefillAmount);
    s.energyTs = Date.now();
    E.emit('change', { reason: 'energy' });
    return { ok: true };
  };

  /* ---------------------------------------------------------- 시간 흐름 */
  E.tick = function () {
    if (!E.state) return;
    var before = E.state.energy;
    settleEnergy();
    E.accrueAll();
    if (before !== E.state.energy) E.emit('energy');
  };

  /* ---------------------------------------------------------- 저장 */
  E.snapshot = function () {
    var s = E.state;
    var clean = JSON.parse(JSON.stringify({
      v: s.v, createdAt: s.createdAt, level: s.level, xp: s.xp,
      gold: s.gold, gems: s.gems, energy: s.energy, energyTs: s.energyTs,
      board: s.board, storage: s.storage, producers: s.producers,
      buildings: s.buildings, jobs: s.jobs, regions: s.regions,
      discovered: s.discovered, counts: s.counts,
      questIdx: s.questIdx, questBase: s.questBase, stats: s.stats
    }));
    clean.lastSavedAt = Date.now();
    return clean;
  };

  E.restore = function (raw) {
    if (!raw || typeof raw !== 'object') return false;
    var s = E.newState();
    // 저장본을 그대로 덮되, 빠진 필드는 새 왕국 기본값을 쓴다.
    ['v', 'createdAt', 'level', 'xp', 'gold', 'gems', 'energy', 'energyTs',
      'producers', 'buildings', 'jobs', 'regions', 'discovered', 'counts',
      'questIdx', 'questBase', 'stats'].forEach(function (k) {
      if (raw[k] !== undefined && raw[k] !== null) s[k] = raw[k];
    });
    if (Array.isArray(raw.board) && raw.board.length === D.CELLS) {
      s.board = raw.board.map(function (it) {
        if (!it || !D.ITEMS[it.id]) return null;
        return { id: it.id, born: it.born || Date.now() };
      });
    }
    if (Array.isArray(raw.storage)) {
      s.storage = raw.storage.filter(function (id) { return !!D.ITEMS[id]; }).slice(0, 200);
    }
    if (!Array.isArray(s.regions) || !s.regions.length) s.regions = ['meadow'];
    s.regions = s.regions.filter(function (r) { return D.REGIONS.some(function (x) { return x.id === r; }); });
    if (s.regions.indexOf('meadow') < 0) s.regions.unshift('meadow');
    s.buildings = s.buildings || {};
    if (!s.buildings.keep) s.buildings.keep = 1;
    s.level = Math.max(1, Math.min(D.XP_TABLE.length - 1, s.level | 0));
    s.xp = Math.max(0, s.xp | 0);
    s.questIdx = Math.max(0, Math.min(D.QUESTS.length, s.questIdx | 0));
    s.counts = s.counts || {};
    s.stats = s.stats || { merges: 0, produced: 0, bestTier: 1, built: 0, quests: 0 };
    E.state = s;
    E.accrueAll();
    settleEnergy();
    E.loaded = true;
    return true;
  };

  E.set = function (state) { E.state = state; E.loaded = true; };

  /* ---------------------------------------------------------- 디버그 */
  E.debug = {
    give: function (id, n) {
      var s = E.state;
      for (var i = 0; i < (n || 1); i++) {
        var c = E.freeCell();
        if (c < 0) break;
        s.board[c] = { id: id, born: Date.now() };
        s.discovered[id] = 1;
      }
      E.emit('change', { reason: 'debug' });
    },
    level: function (n) {
      var s = E.state;
      s.level = Math.max(1, Math.min(30, n));
      s.xp = Math.max(s.xp, D.XP_TABLE[s.level - 1] || 0);
      E.emit('change', { reason: 'debug' });
      E.emit('level', { level: s.level });
    },
    gold: function (n) { E.state.gold = n; E.emit('change', { reason: 'debug' }); },
    build: function (id) { E.state.buildings[id] = 1; E.emit('change', { reason: 'debug' }); }
  };

  global.MK.Engine = E;
})(window);

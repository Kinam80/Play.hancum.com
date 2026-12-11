/* =====================================================================
   RUNEBREAK — 규칙 엔진 (DOM 없음)
   게임 본체와 힌트가 같은 규칙을 쓰도록 순수 함수로 둔다.
   ===================================================================== */
(function (global) {
  'use strict';

  var BASE = ['flame', 'water', 'life', 'lightning', 'magic', 'moon'];
  var SLOT_CAP = 7;
  var BOMB_SPAN = 2; // 반칸 단위

  function overlap(a, b) {
    return a.c < b.c + 2 && b.c < a.c + 2 && a.r < b.r + 2 && b.r < a.r + 2;
  }

  function createState(stage) {
    var tiles = stage.tiles.map(function (t, i) {
      return {
        id: i,
        c: t.c,
        r: t.r,
        l: t.l || 0,
        type: t.t,
        keyColor: t.keyColor || null,
        seal: t.seal || null,
        sealOpen: false,
        ice: t.ice || 0,
        ice0: t.ice || 0,
        alive: true,
        above: [],
        area: null
      };
    });
    for (var i = 0; i < tiles.length; i++) {
      for (var j = 0; j < tiles.length; j++) {
        if (tiles[j].l > tiles[i].l && overlap(tiles[i], tiles[j])) tiles[i].above.push(j);
      }
      if (tiles[i].type === 'bomb') {
        var area = [];
        for (var k = 0; k < tiles.length; k++) {
          if (Math.abs(tiles[k].c - tiles[i].c) <= BOMB_SPAN &&
              Math.abs(tiles[k].r - tiles[i].r) <= BOMB_SPAN) area.push(k);
        }
        tiles[i].area = area;
      }
    }
    return {
      stageId: stage.id,
      tiles: tiles,
      inv: [],
      unlocked: {},
      uid: 1,
      score: 0,
      moves: 0,
      matchCount: 0,
      sealBreaks: 0,
      bombs: 0
    };
  }

  function isCovered(state, tile) {
    for (var i = 0; i < tile.above.length; i++) {
      if (state.tiles[tile.above[i]].alive) return true;
    }
    return false;
  }

  function isAvailable(state, tile) {
    if (!tile || !tile.alive) return false;
    if (isCovered(state, tile)) return false;
    if (tile.seal && !tile.sealOpen) return false;
    if (tile.ice > 0) return false;
    return true;
  }

  /** 폭발 도구의 목표: 덮이지 않았으면 봉인/얼음 위여도 된다. */
  function isTargetable(state, tile) {
    return !!tile && tile.alive && !isCovered(state, tile);
  }

  function countOf(state, type) {
    var n = 0;
    for (var i = 0; i < state.inv.length; i++) if (state.inv[i].type === type) n++;
    return n;
  }

  /** 같은 종류끼리 모이도록, 같은 타입의 마지막 뒤에 끼워 넣는다. */
  function insertItem(state, type) {
    var item = { type: type, uid: state.uid++ };
    var at = -1;
    for (var i = 0; i < state.inv.length; i++) {
      if (state.inv[i].type === type) at = i;
    }
    if (at >= 0) state.inv.splice(at + 1, 0, item);
    else state.inv.push(item);
    return item;
  }

  function removeItems(state, items) {
    var set = {};
    for (var i = 0; i < items.length; i++) set[items[i].uid] = true;
    state.inv = state.inv.filter(function (it) { return !set[it.uid]; });
  }

  function indicesOf(state, type, n) {
    var out = [];
    for (var i = 0; i < state.inv.length && out.length < n; i++) {
      if (state.inv[i].type === type) out.push(state.inv[i]);
    }
    return out;
  }

  function wildsOf(state, n) {
    return indicesOf(state, 'rainbow', n);
  }

  function meltIce(state) {
    var melted = [];
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      if (!t.alive || t.ice <= 0) continue;
      t.ice--;
      if (t.ice === 0) melted.push(t.id);
    }
    return melted;
  }

  /** 3개 매칭을 가능한 만큼 처리한다. */
  function resolveInventory(state) {
    var matches = [];
    var guard = 0;
    while (guard++ < 20) {
      var type = null;
      for (var i = 0; i < BASE.length; i++) {
        if (countOf(state, BASE[i]) >= 3) { type = BASE[i]; break; }
      }
      if (type) {
        var trio = indicesOf(state, type, 3);
        removeItems(state, trio);
        matches.push({ type: type, items: trio, wild: 0 });
        continue;
      }
      var wildCount = countOf(state, 'rainbow');
      if (wildCount >= 3) {
        var w3 = wildsOf(state, 3);
        removeItems(state, w3);
        matches.push({ type: 'rainbow', items: w3, wild: 3 });
        continue;
      }
      if (wildCount >= 1) {
        type = null;
        for (var j = 0; j < BASE.length; j++) {
          if (countOf(state, BASE[j]) >= 2) { type = BASE[j]; break; }
        }
        if (type) {
          var pair = indicesOf(state, type, 2);
          var w1 = wildsOf(state, 1);
          removeItems(state, pair.concat(w1));
          matches.push({ type: type, items: pair.concat(w1), wild: 1 });
          continue;
        }
      }
      if (wildCount >= 2) {
        type = null;
        for (var k = 0; k < BASE.length; k++) {
          if (countOf(state, BASE[k]) >= 1) { type = BASE[k]; break; }
        }
        if (type) {
          var one = indicesOf(state, type, 1);
          var w2 = wildsOf(state, 2);
          removeItems(state, one.concat(w2));
          matches.push({ type: type, items: one.concat(w2), wild: 2 });
          continue;
        }
      }
      break;
    }
    return matches;
  }

  /**
   * 유물 하나를 꺼낸다. (매칭 정리는 아직 하지 않는다 — 연출을 위해 분리)
   * @returns {{kind:string, matches:Array, bombRemoved:number[], sealBroken:number[], iceMelted:number[], item:object|null}}
   */
  function takeTile(state, tile) {
    var info = {
      kind: tile.type,
      matches: [],
      bombRemoved: [],
      sealBroken: [],
      iceMelted: [],
      item: null,
      sealColors: []
    };
    tile.alive = false;
    state.moves++;

    if (tile.type === 'bomb') {
      var area = tile.area || [];
      for (var i = 0; i < area.length; i++) {
        var t = state.tiles[area[i]];
        if (t.alive) {
          t.alive = false;
          info.bombRemoved.push(t.id);
        }
      }
      state.bombs++;
    } else if (tile.type === 'key') {
      state.unlocked[tile.keyColor] = true;
      for (var j = 0; j < state.tiles.length; j++) {
        var s = state.tiles[j];
        if (s.alive && s.seal === tile.keyColor && !s.sealOpen) {
          s.sealOpen = true;
          info.sealBroken.push(s.id);
          info.sealColors.push(tile.keyColor);
          state.sealBreaks++;
        }
      }
    } else if (tile.type === 'rainbow') {
      info.item = insertItem(state, 'rainbow');
    } else {
      info.item = insertItem(state, tile.type);
    }

    return info;
  }

  /** 인벤토리를 정리(3매칭)하고 얼음을 녹인다. */
  function settle(state) {
    var matches = resolveInventory(state);
    var iceMelted = [];
    if (matches.length) {
      iceMelted = meltIce(state);
      state.matchCount += matches.length;
    }
    return { matches: matches, iceMelted: iceMelted };
  }

  /** 편의용: 꺼내고 바로 정리까지 (솔버·테스트가 사용) */
  function applyPick(state, tile) {
    var info = takeTile(state, tile);
    var res = settle(state);
    info.matches = res.matches;
    info.iceMelted = res.iceMelted;
    return info;
  }

  function remaining(state) {
    var n = 0;
    for (var i = 0; i < state.tiles.length; i++) {
      var t = state.tiles[i];
      if (t.alive && (BASE.indexOf(t.type) >= 0 || t.type === 'rainbow')) n++;
    }
    return n;
  }

  function isWin(state) {
    return remaining(state) === 0;
  }

  function isFail(state) {
    return state.inv.length >= SLOT_CAP;
  }

  function clone(state) {
    var tiles = state.tiles.map(function (t) {
      return {
        id: t.id, c: t.c, r: t.r, l: t.l, type: t.type,
        keyColor: t.keyColor, seal: t.seal, sealOpen: t.sealOpen,
        ice: t.ice, ice0: t.ice0, alive: t.alive, above: t.above, area: t.area
      };
    });
    return {
      stageId: state.stageId,
      tiles: tiles,
      inv: state.inv.map(function (it) { return { type: it.type, uid: it.uid }; }),
      unlocked: Object.assign({}, state.unlocked),
      uid: state.uid,
      score: state.score,
      moves: state.moves,
      matchCount: state.matchCount,
      sealBreaks: state.sealBreaks,
      bombs: state.bombs
    };
  }

  global.RB = global.RB || {};
  global.RB.Rules = {
    BASE: BASE,
    SLOT_CAP: SLOT_CAP,
    createState: createState,
    isCovered: isCovered,
    isAvailable: isAvailable,
    isTargetable: isTargetable,
    countOf: countOf,
    takeTile: takeTile,
    settle: settle,
    applyPick: applyPick,
    resolveInventory: resolveInventory,
    remaining: remaining,
    isWin: isWin,
    isFail: isFail,
    clone: clone
  };
})(window);

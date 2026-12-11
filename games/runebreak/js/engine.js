/* =====================================================================
   RUNEBREAK — 게임 컨트롤러 (단일 상태 머신)
   ---------------------------------------------------------------
   READY → PLAYING ⇄ MOVING → MATCHING → RESOLVING → PLAYING
                                        ↘ WIN / FAIL
   어떤 애니메이션 중에도 입력은 PLAYING 일 때만 받는다.
   그래서 연타해도 유물이 복제되거나 보상이 두 번 지급되지 않는다.
   ===================================================================== */
(function (global) {
  'use strict';

  var Rules = global.RB.Rules;

  var STATE = {
    READY: 'READY',
    PLAYING: 'PLAYING',
    MOVING: 'MOVING',
    MATCHING: 'MATCHING',
    RESOLVING: 'RESOLVING',
    WIN: 'WIN',
    FAIL: 'FAIL',
    PAUSED: 'PAUSED'
  };

  var Engine = {
    STATE: STATE,
    state: STATE.READY,
    stage: null,
    rs: null,
    tools: { undo: 0, hint: 0, bomb: 0 },
    undoStack: [],
    hintTileId: null,
    pendingBomb: false,
    combo: 0,
    lastMatchAt: 0,
    score: 0,
    toolUse: { undo: 0, hint: 0, bomb: 0 },
    startedAt: 0,
    lastInfo: null,

    start: function (stage) {
      this.stage = stage;
      this.rs = Rules.createState(stage);
      this.tools = {
        undo: (stage.tools && stage.tools.undo) || 0,
        hint: (stage.tools && stage.tools.hint) || 0,
        bomb: (stage.tools && stage.tools.bomb) || 0
      };
      this.undoStack = [];
      this.hintTileId = null;
      this.pendingBomb = false;
      this.combo = 0;
      this.lastMatchAt = 0;
      this.score = 0;
      this.toolUse = { undo: 0, hint: 0, bomb: 0 };
      this.limit = stage.limit || 0;
      this.startedAt = Date.now();
      this.state = STATE.PLAYING;
    },

    lock: function (state) { this.state = state; },
    unlock: function () { this.state = STATE.PLAYING; },
    isPlaying: function () { return this.state === STATE.PLAYING; },

    tiles: function () { return this.rs ? this.rs.tiles : []; },
    tile: function (id) { return this.rs ? this.rs.tiles[id] : null; },

    availableTiles: function () {
      var self = this;
      return this.rs.tiles.filter(function (t) { return Rules.isAvailable(self.rs, t); });
    },

    remaining: function () { return Rules.remaining(this.rs); },

    /** 행동 제한이 있는 스테이지에서 남은 수 (없으면 null) */
    movesLeft: function () {
      if (!this.limit) return null;
      return Math.max(0, this.limit - this.rs.moves);
    },

    /* ------------------------------------------------------------ 되돌리기 */
    pushUndo: function () {
      var snap = {
        rs: Rules.clone(this.rs),
        score: this.score,
        combo: this.combo,
        lastMatchAt: this.lastMatchAt,
        tools: { undo: this.tools.undo, hint: this.tools.hint, bomb: this.tools.bomb },
        toolUse: { undo: this.toolUse.undo, hint: this.toolUse.hint, bomb: this.toolUse.bomb }
      };
      this.undoStack.push(snap);
      if (this.undoStack.length > 24) this.undoStack.shift();
    },

    canUndo: function () {
      return (this.state === STATE.PLAYING || this.state === STATE.FAIL) &&
        this.tools.undo > 0 && this.undoStack.length > 0;
    },

    doUndo: function () {
      if (!this.canUndo()) return false;
      var snap = this.undoStack.pop();
      this.rs = snap.rs;
      this.score = snap.score;
      this.combo = snap.combo;
      this.lastMatchAt = snap.lastMatchAt;
      this.tools = {
        undo: snap.tools.undo - 1,
        hint: snap.tools.hint,
        bomb: snap.tools.bomb
      };
      this.toolUse = { undo: snap.toolUse.undo + 1, hint: snap.toolUse.hint, bomb: snap.toolUse.bomb };
      this.hintTileId = null;
      this.pendingBomb = false;
      this.state = STATE.PLAYING;
      return true;
    },

    /* ------------------------------------------------------------ 점수 */
    applyScore: function (info) {
      var pts = 0;
      var now = (global.performance && performance.now) ? performance.now() : Date.now();
      if (info.matches && info.matches.length) {
        var streak = (this.lastMatchAt && now - this.lastMatchAt <= 4500) ? this.combo + 1 : 1;
        this.combo = streak;
        this.lastMatchAt = now;
        info.combo = streak;
        info.matches.forEach(function (m, i) {
          pts += 100 + (i > 0 ? 50 * i : 0);
        });
        if (streak >= 3) pts += 300;
        else if (streak === 2) pts += 150;
      }
      if (info.sealBroken && info.sealBroken.length) pts += 250 * info.sealBroken.length;
      if (info.bombRemoved && info.bombRemoved.length) pts += 40 * info.bombRemoved.length;
      this.score += pts;
      info.points = pts;
      return pts;
    },

    /* ------------------------------------------------------------ 선택 */
    pick: function (tileId) {
      var tile = this.tile(tileId);
      if (!tile || !Rules.isAvailable(this.rs, tile)) return null;
      this.pushUndo();
      var info = Rules.takeTile(this.rs, tile);
      this.hintTileId = null;
      this.pendingBomb = false;
      this.lastInfo = info;
      return info;
    },

    /** 꺼낸 뒤 3매칭·얼음·점수를 정리한다. 여러 개를 연달아 꺼냈으면 info 를 모아 넘긴다. */
    resolve: function (info) {
      var res = Rules.settle(this.rs);
      var target = info || this.lastInfo || {};
      target.matches = res.matches || [];
      target.iceMelted = res.iceMelted || [];
      this.applyScore(target);
      this.lastInfo = target;
      return res;
    },

    /* ------------------------------------------------------------ 도구 */
    armBomb: function () {
      if (this.state !== STATE.PLAYING || this.tools.bomb <= 0) return false;
      this.pendingBomb = !this.pendingBomb;
      return this.pendingBomb;
    },

    useBomb: function (tileId) {
      if (this.state !== STATE.PLAYING || this.tools.bomb <= 0) return null;
      var tile = this.tile(tileId);
      if (!tile || !Rules.isTargetable(this.rs, tile)) return null;
      this.pushUndo();
      this.tools.bomb--;
      this.toolUse.bomb++;
      this.pendingBomb = false;

      var info = { kind: 'toolbomb', matches: [], bombRemoved: [], sealBroken: [], iceMelted: [], item: null };
      this.lastInfo = info;
      tile.alive = false;
      for (var i = 0; i < this.rs.tiles.length; i++) {
        var t = this.rs.tiles[i];
        if (!t.alive) continue;
        if (Math.abs(t.c - tile.c) <= 2 && Math.abs(t.r - tile.r) <= 2) {
          t.alive = false;
          info.bombRemoved.push(t.id);
        }
      }
      this.rs.moves++;
      this.applyScore(info);
      this.lastInfo = info;
      return info;
    },

    hint: function () {
      if (this.state !== STATE.PLAYING || this.tools.hint <= 0) return null;
      var r = global.RB.Solver.solve(this.rs, { nodeLimit: 220000, timeLimit: 1400 });
      if (!r.solved || !r.path.length) return null;
      this.tools.hint--;
      this.toolUse.hint++;
      this.hintTileId = r.path[0];
      return r.path[0];
    },

    /* ------------------------------------------------------------ 승패 */
    isWin: function () { return Rules.isWin(this.rs); },
    isFail: function () {
      if (Rules.isFail(this.rs)) return true;
      // 행동 제한: 마지막 수로 클리어하지 못했으면 실패
      if (this.limit && this.rs.moves >= this.limit && !this.isWin()) return true;
      return false;
    },
    limitReached: function () {
      return !!(this.limit && this.rs.moves >= this.limit && !this.isWin());
    },

    stars: function () {
      var s = 1;
      if (this.score >= this.stage.star2) s = 2;
      if (s === 2 && this.toolUse.undo === 0 && this.toolUse.bomb === 0) s = 3;
      return s;
    },

    elapsed: function () { return Math.round((Date.now() - this.startedAt) / 1000); }
  };

  global.RB = global.RB || {};
  global.RB.Engine = Engine;
})(window);

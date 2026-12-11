/* =====================================================================
   RUNEBREAK — 화면/연출 (DOM + Canvas)
   ===================================================================== */
(function (global) {
  'use strict';

  var Rules = global.RB.Rules;
  var Engine = global.RB.Engine;
  var Audio = global.RB.Audio;
  var Relics = null;

  var STAR_PATH = 'M12 2.6l2.9 6.1 6.7.9-4.9 4.6 1.2 6.6L12 17.7 6.1 20.8l1.2-6.6L2.4 9.6l6.7-.9z';
  var SLOTS = 7;

  function $(sel) { return document.querySelector(sel); }
  function svgStar(on) {
    return '<svg viewBox="0 0 24 24" class="' + (on ? 'on' : '') + '" aria-hidden="true"><path d="' + STAR_PATH + '"/></svg>';
  }
  function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  var UI = {
    stages: [],
    progress: null,
    stage: null,
    dpr: 1,
    unit: 36,
    boardW: 360,
    boardH: 432,
    hintUntil: 0,
    slotEls: [],
    fxAnims: [],
    rafId: 0,
    toastTimer: 0,
    busy: false,
    fast: false,       // 테스트용: 연출 시간 단축
    lastStars: 0,

    /* ------------------------------------------------------------ 초기화 */
    init: function (stages, relics) {
      Relics = global.RB.Relics;
      this.stages = stages;
      this.stages.sort(function (a, b) { return a.id - b.id; });

      this.el = {
        screenSelect: $('#screenSelect'),
        screenGame: $('#screenGame'),
        stageGrid: $('#stageGrid'),
        summary: { cleared: $('#sumCleared'), stars: $('#sumStars'), left: $('#sumLeft') },
        coins: $('#coinValue'),
        soundSelect: $('#btnSoundSelect'),
        hud: {
          no: $('#hudStageNo'), name: $('#hudStageName'), obj: $('#hudObjective'),
          score: $('#hudScore'), pause: $('#btnPause'), back: $('#btnBack')
        },
        board: $('#board'),
        boardArea: $('#boardArea'),
        frame: $('#boardFrame'),
        slots: $('#slots'),
        tools: document.querySelectorAll('.tool-btn'),
        toolBomb: $('#toolBomb'),
        fx: $('#fx'),
        toast: $('#toast'),
        modal: $('#modal'),
        modalCard: $('#modalCard'),
        objPill: $('#objectivePill')
      };

      this.ctx = this.el.board.getContext('2d');
      this.fx = this.el.fx.getContext('2d');

      this.buildSlots();
      this.bind();

      var self = this;
      return global.RB.Store.load().then(function (p) {
        self.progress = p;
        Audio.setMuted(!p.settings.sound);
        document.body.classList.toggle('muted', !p.settings.sound);
        self.renderSelect();
        self.loop();
        self.resizeFx();
      });
    },

    buildSlots: function () {
      this.el.slots.innerHTML = '';
      this.slotEls = [];
      for (var i = 0; i < SLOTS; i++) {
        var d = document.createElement('div');
        d.className = 'slot empty';
        d.setAttribute('data-slot', i);
        var c = document.createElement('canvas');
        d.appendChild(c);
        this.el.slots.appendChild(d);
        this.slotEls.push(d);
      }
    },

    bind: function () {
      var self = this;

      global.addEventListener('resize', function () {
        if (!self.progress) return;
        self.layout();
        self.renderSelectStarsOnly();
      });
      global.addEventListener('orientationchange', function () {
        setTimeout(function () { if (self.progress) self.layout(); }, 220);
      });

      this.el.board.addEventListener('pointerdown', function (e) {
        e.preventDefault();
        Audio.init();
        self.onBoardPointer(e);
      });

      document.querySelectorAll('[data-tool]').forEach(function (btn) {
        btn.addEventListener('click', function () { self.onTool(btn.getAttribute('data-tool')); });
      });

      this.el.hud.pause.addEventListener('click', function () {
        Audio.init();
        if (Engine.state === Engine.STATE.PLAYING || Engine.state === Engine.STATE.MOVING) self.showPause();
      });
      this.el.hud.back.addEventListener('click', function () {
        if (Engine.state === Engine.STATE.WIN || Engine.state === Engine.STATE.FAIL) { self.closeStage(); return; }
        self.showPause();
      });

      this.el.soundSelect.addEventListener('click', function () { self.toggleSound(); });

      this.el.modal.addEventListener('click', function (e) {
        if (e.target === self.el.modal) return; // 실수로 닫히지 않게
      });

      this.el.modalCard.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-act]');
        if (!btn) return;
        var act = btn.getAttribute('data-act');
        Audio.play('tap');
        self.onModalAction(act);
      });

      window.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          if (!self.el.modal.hidden) { self.onModalAction('resume'); }
          else if (!self.el.screenGame.hidden) self.showPause();
        }
      });

      document.addEventListener('visibilitychange', function () {
        if (document.hidden) self.save();
      });
    },

    toggleSound: function () {
      var on = !this.progress.settings.sound;
      this.progress.settings.sound = on;
      Audio.setMuted(!on);
      document.body.classList.toggle('muted', !on);
      global.RB.Store.setSound(on);
      this.save();
      if (on) { Audio.init(); Audio.play('tap'); }
    },

    /* ------------------------------------------------------------ 스테이지 선택 */
    stageById: function (id) {
      for (var i = 0; i < this.stages.length; i++) if (this.stages[i].id === id) return this.stages[i];
      return null;
    },

    renderSelect: function () {
      var p = this.progress;
      if (!p || !this.el) return;
      var cleared = 0, stars = 0;
      for (var k in p.stageStars) if (Object.prototype.hasOwnProperty.call(p.stageStars, k)) {
        cleared++; stars += p.stageStars[k] || 0;
      }
      if (this.el.summary.cleared) this.el.summary.cleared.textContent = cleared;
      if (this.el.summary.stars) this.el.summary.stars.textContent = stars;
      if (this.el.summary.left) this.el.summary.left.textContent = Math.max(0, this.stages.length - cleared);
      this.el.coins.textContent = fmt(p.coins || 0);

      var html = '';
      var self = this;
      this.stages.forEach(function (st) {
        var locked = st.id > p.unlockedStage;
        var stStars = p.stageStars[st.id] || 0;
        var next = st.id === p.unlockedStage && !p.stageStars[st.id];
        var cls = 'stage-card' + (locked ? ' locked' : '') + (stStars ? ' done' : '') + (next ? ' next' : '');
        html += '<button type="button" class="' + cls + '" data-stage="' + st.id + '"' +
          (locked ? ' aria-disabled="true"' : '') + ' aria-label="스테이지 ' + st.id + ' ' + st.name + '">' +
          (next ? '<span class="badge-new">NEW</span>' : '') +
          (locked ? '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' : '') +
          '<span class="num">' + st.id + '</span>' +
          '<span class="stars">' + svgStar(stStars >= 1) + svgStar(stStars >= 2) + svgStar(stStars >= 3) + '</span>' +
          '<span class="mini-name">' + st.name + '</span>' +
          '</button>';
      });
      this.el.stageGrid.innerHTML = html;

      this.el.stageGrid.querySelectorAll('[data-stage]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = parseInt(btn.getAttribute('data-stage'), 10);
          if (id > self.progress.unlockedStage) {
            self.toast('이전 스테이지를 먼저 클리어하세요.');
            Audio.play('error');
            return;
          }
          Audio.init();
          self.openStage(id);
        });
      });
    },

    renderSelectStarsOnly: function () {
      if (!this.progress || !this.el || !this.el.screenGame.hidden) return;
      this.renderSelect();
    },

    /* ------------------------------------------------------------ 스테이지 시작 */
    openStage: function (id) {
      var stage = this.stageById(id);
      if (!stage) return;
      this.stage = stage;
      Engine.start(stage);
      this.busy = false;
      this.hintUntil = 0;
      clearTimeout(this._endTimer);
      this.el.modal.hidden = true;

      this.el.screenSelect.hidden = true;
      this.el.screenGame.hidden = false;

      this.progress.currentStage = id;
      this.save();

      this.el.hud.no.textContent = stage.id;
      this.el.hud.name.textContent = stage.name;
      this.renderTools();
      this.renderSlots();
      this.updateHud();
      this.layout();
      this.renderBoard();
      if (stage.tip) this.toast(stage.tip, 4600);
    },

    closeStage: function () {
      clearTimeout(this._endTimer);
      this.el.modal.hidden = true;
      this.el.screenGame.hidden = true;
      this.el.screenSelect.hidden = false;
      this.clearFx();
      this.renderSelect();
    },

    /* ------------------------------------------------------------ 레이아웃 */
    bounds: function () {
      var tiles = Engine.tiles();
      var minC = 99, maxC = -99, minR = 99, maxR = -99;
      for (var i = 0; i < tiles.length; i++) {
        var t = tiles[i];
        if (t.c < minC) minC = t.c;
        if (t.c + 2 > maxC) maxC = t.c + 2;
        if (t.r < minR) minR = t.r;
        if (t.r + 2 > maxR) maxR = t.r + 2;
      }
      if (minC > maxC) { minC = 0; maxC = 10; minR = 0; maxR = 12; }
      var pad = 0.45;
      return {
        minC: minC - pad, minR: minR - pad,
        cols: (maxC - minC) + pad * 2, rows: (maxR - minR) + pad * 2
      };
    },

    layout: function () {
      if (!this.el || !this.stage || this.el.screenGame.hidden) return;
      var area = this.el.boardArea.getBoundingClientRect();
      var availW = Math.max(200, area.width - 14);
      var availH = Math.max(240, area.height - 8);
      this.bnd = this.bounds();
      var unit = Math.min(availW / this.bnd.cols, availH / this.bnd.rows, 60);
      unit = Math.max(18, Math.floor(unit * 2) / 2);
      this.unit = unit;
      this.boardW = unit * this.bnd.cols;
      this.boardH = unit * this.bnd.rows;
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      var cv = this.el.board;
      cv.style.width = this.boardW + 'px';
      cv.style.height = this.boardH + 'px';
      cv.width = Math.round(this.boardW * this.dpr);
      cv.height = Math.round(this.boardH * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.renderBoard();
      this.renderSlots();
      this.resizeFx();
    },

    resizeFx: function () {
      var cv = this.el.fx;
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      cv.width = Math.round(global.innerWidth * this.dpr);
      cv.height = Math.round(global.innerHeight * this.dpr);
      cv.style.width = global.innerWidth + 'px';
      cv.style.height = global.innerHeight + 'px';
      this.fx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    },

    dur: function (ms) { return this.fast ? Math.max(24, Math.round(ms * 0.16)) : ms; },

    tileRect: function (t) {
      var b = this.bnd || { minC: 0, minR: 0 };
      return {
        x: (t.c - b.minC) * this.unit,
        y: (t.r - b.minR) * this.unit,
        s: this.unit * 2
      };
    },

    /* ------------------------------------------------------------ 보드 렌더 */
    renderBoard: function (t) {
      var ctx = this.ctx;
      var now = t || ((global.performance && performance.now()) ? performance.now() : Date.now());
      ctx.clearRect(0, 0, this.boardW, this.boardH);

      var tiles = Engine.tiles();
      var ordered = tiles.slice().sort(function (a, b) {
        if (a.l !== b.l) return a.l - b.l;
        if (a.r !== b.r) return a.r - b.r;
        return a.c - b.c;
      });

      // 보드 바닥의 은은한 룬 원
      var cx = this.boardW / 2, cy = this.boardH / 2;
      var rad = Math.min(this.boardW, this.boardH) * 0.46;
      var rg = ctx.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
      rg.addColorStop(0, 'rgba(120,96,190,.10)');
      rg.addColorStop(1, 'rgba(120,96,190,0)');
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, this.boardW, this.boardH);

      var self = this;
      var hintId = Engine.hintTileId;
      var hintActive = hintId != null && now < this.hintUntil;

      ordered.forEach(function (tile) {
        if (!tile.alive) return;
        var r = self.tileRect(tile);
        var covered = Rules.isCovered(Engine.rs, tile);
        var avail = Rules.isAvailable(Engine.rs, tile);
        var o = {
          layer: tile.l,
          dim: covered || (!avail && !covered),
          seal: !!(tile.seal && !tile.sealOpen),
          sealColor: tile.seal,
          ice: tile.ice,
          hint: hintActive && tile.id === hintId,
          t: now
        };
        global.RB.drawTile(ctx, tile.type, r.x, r.y, r.s, o);
      });
    },

    /* ------------------------------------------------------------ 슬롯 */
    renderSlots: function (list, matchedUids, popUid) {
      var inv = list || Engine.rs.inv;
      if (this.el.slots) this.el.slots.classList.toggle('danger', inv.length >= 6 && inv.length < 7);
      var dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      for (var i = 0; i < SLOTS; i++) {
        var slot = this.slotEls[i];
        var item = inv[i];
        var cv = slot.querySelector('canvas');
        if (!item) {
          slot.classList.add('empty');
          slot.classList.remove('matching');
          var cw = Math.round(cv.clientWidth || 40);
          cv.width = Math.round(cw * dpr);
          cv.height = Math.round(cw * dpr);
          var c = cv.getContext('2d');
          c.setTransform(1, 0, 0, 1, 0, 0);
          c.clearRect(0, 0, cv.width, cv.height);
          continue;
        }
        slot.classList.remove('empty');
        var w = cv.clientWidth || 40;
        var size = Math.round(w * dpr);
        if (cv.width !== size || cv.height !== size) {
          cv.width = size;
          cv.height = size;
        }
        var ctx = cv.getContext('2d');
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        global.RB.drawTile(ctx, item.type, 2, 2, w - 4, {});
        var isMatch = matchedUids && matchedUids[item.uid];
        slot.classList.toggle('matching', !!isMatch);
        if (popUid && item.uid === popUid) {
          slot.classList.remove('pop');
          void slot.offsetWidth;
          slot.classList.add('pop');
        }
      }
    },

    renderTools: function () {
      var self = this;
      this.el.tools.forEach(function (btn) {
        var kind = btn.getAttribute('data-tool');
        var n = Engine.tools[kind] || 0;
        var b = btn.querySelector('[data-count]');
        if (b) b.textContent = n;
        btn.disabled = n <= 0;
        if (kind === 'bomb') btn.classList.toggle('armed', Engine.pendingBomb);
      });
      if (this.el.toolBomb) {
        this.el.toolBomb.style.display = this.stage && this.stage.tools.bomb > 0 ? '' : 'none';
      }
    },

    updateHud: function () {
      this.el.hud.score.textContent = fmt(Engine.score);
      this.el.hud.obj.textContent = '남은 유물 ' + Engine.remaining();
    },

    /* ------------------------------------------------------------ 입력 */
    hitTest: function (clientX, clientY) {
      var rect = this.el.board.getBoundingClientRect();
      var x = (clientX - rect.left) * (this.boardW / rect.width);
      var y = (clientY - rect.top) * (this.boardH / rect.height);
      var tiles = Engine.tiles();
      var best = null;
      for (var i = 0; i < tiles.length; i++) {
        var t = tiles[i];
        if (!t.alive) continue;
        var r = this.tileRect(t);
        if (x >= r.x && x <= r.x + r.s && y >= r.y && y <= r.y + r.s) {
          if (!best || t.l > best.l || (t.l === best.l && i > best.id)) best = t;
        }
      }
      return best;
    },

    onBoardPointer: function (e) {
      if (this.el.screenGame.hidden) return;
      if (this.el.toast.classList.contains('show')) this.el.toast.classList.remove('show');
      if (Engine.state === Engine.STATE.MOVING || Engine.state === Engine.STATE.MATCHING || Engine.state === Engine.STATE.RESOLVING) return;

      var tile = this.hitTest(e.clientX, e.clientY);
      if (!tile) return;

      if (Engine.pendingBomb) {
        if (Engine.state !== Engine.STATE.PLAYING) return;
        if (!Rules.isTargetable(Engine.rs, tile)) { this.nudge(tile); Audio.play('error'); return; }
        this.doBomb(tile);
        return;
      }

      if (Engine.state !== Engine.STATE.PLAYING) return;
      if (!Rules.isAvailable(Engine.rs, tile)) {
        this.nudge(tile);
        Audio.play('error');
        return;
      }
      this.doPick(tile);
    },

    nudge: function (tile) {
      var r = this.tileRect(tile);
      var self = this;
      this.addFx(260, function (p, ctx) {
        var dx = Math.sin(p * Math.PI * 6) * (1 - p) * 6;
        ctx.save();
        ctx.globalAlpha = 0.35 * (1 - p);
        ctx.strokeStyle = 'rgba(226,86,74,.9)';
        ctx.lineWidth = 2;
        global.RB.roundRect(ctx, r.x + 2 + dx, r.y + 2, r.s - 4, r.s - 4, r.s * 0.22);
        ctx.stroke();
        ctx.restore();
      });
    },

    slotRect: function (index) {
      var el = this.slotEls[Math.max(0, Math.min(SLOTS - 1, index))];
      return el.getBoundingClientRect();
    },

    /* ------------------------------------------------------------ 유물 꺼내기 */
    doPick: function (tile) {
      var self = this;
      var from = this.tileRect(tile);
      var boardRect = this.el.board.getBoundingClientRect();
      var fromClient = {
        x: boardRect.left + from.x * (boardRect.width / this.boardW),
        y: boardRect.top + from.y * (boardRect.height / this.boardH),
        s: from.s * (boardRect.width / this.boardW)
      };

      Engine.lock(Engine.STATE.MOVING);
      var info = Engine.pick(tile.id);
      if (!info) { Engine.unlock(); return; }

      this.renderBoard();
      this.updateHud();
      Audio.play('pick');

      var targetIndex = info.item ? Engine.rs.inv.findIndex(function (it) { return it.uid === info.item.uid; }) : 2;
      var toRect = this.slotRect(targetIndex < 0 ? 3 : targetIndex);
      var toClient = { x: toRect.left + toRect.width / 2, y: toRect.top + toRect.height / 2, s: toRect.width };

      // 특수 유물은 제자리에서 터지는 연출
      if (info.kind === 'key') {
        this.fxRing(fromClient.x + fromClient.s / 2, fromClient.y + fromClient.s / 2, '#e8b451');
        this.fxBurst(fromClient.x + fromClient.s / 2, fromClient.y + fromClient.s / 2, '#ffe6ac', 14);
        Audio.play('seal');
        Engine.lock(Engine.STATE.RESOLVING);
        setTimeout(function () { self.afterPick(info); }, self.dur(260));
        return;
      }
      if (info.kind === 'bomb') {
        this.fxBurst(fromClient.x + fromClient.s / 2, fromClient.y + fromClient.s / 2, '#ff9b6a', 22);
        this.fxRing(fromClient.x + fromClient.s / 2, fromClient.y + fromClient.s / 2, '#ff7a4a', 1.6);
        Audio.play('bomb');
        var removed = info.bombRemoved || [];
        var self2 = this;
        removed.forEach(function (id) {
          var t2 = Engine.tile(id);
          if (!t2) return;
          var rr = self2.tileRect(t2);
          self2.fxBurst(boardRect.left + (rr.x + rr.s / 2) * (boardRect.width / self2.boardW),
            boardRect.top + (rr.y + rr.s / 2) * (boardRect.height / self2.boardH), '#ffb08a', 6);
        });
        Engine.lock(Engine.STATE.RESOLVING);
        setTimeout(function () { self.afterPick(info); }, self.dur(380));
        return;
      }

      this.flyRelic(tile.type, fromClient, toClient, this.dur(300), function () {
        self.renderSlots(null, null, info.item ? info.item.uid : 0);
        Audio.play('drop');
        self.afterPick(info);
      });
    },

    flyRelic: function (type, from, to, dur, done) {
      var self = this;
      this.addFx(dur, function (p, ctx) {
        var e = easeOutCubic(p);
        var x = from.x + (to.x - from.x) * e;
        var y = from.y + (to.y - from.y) * e - Math.sin(Math.PI * p) * 46;
        var s = from.s + (to.s - from.s) * e;
        ctx.save();
        ctx.globalAlpha = 1;
        global.RB.drawTile(ctx, type, x - s / 2, y - s / 2, s, { layer: 1 });
        ctx.restore();
      }, done);
    },

    afterPick: function (info) {
      var self = this;
      var beforeInv = Engine.rs.inv.slice();
      Engine.lock(Engine.STATE.MATCHING);

      if (info.kind === 'key') {
        Engine.resolve();
        var broke = (info.sealBroken || []).length;
        if (broke) {
          info.sealBroken.forEach(function (id) {
            var t = Engine.tile(id);
            if (!t) return;
            var br = self.el.board.getBoundingClientRect();
            var rr = self.tileRect(t);
            self.fxBurst(br.left + (rr.x + rr.s / 2) * (br.width / self.boardW),
              br.top + (rr.y + rr.s / 2) * (br.height / self.boardH), '#ffe6ac', 12);
          });
          this.toast('봉인 ' + broke + '개가 풀렸어요!');
        }
        this.renderBoard();
        this.renderTools();
        this.checkEnd(info);
        return;
      }
      if (info.kind === 'bomb') {
        Engine.resolve();
        this.renderBoard();
        this.renderTools();
        this.checkEnd(info);
        return;
      }

      var resolved = Engine.resolve();
      var matches = resolved.matches || [];
      if (!matches.length) {
        this.renderSlots();
        this.renderBoard();
        this.checkEnd(info);
        return;
      }

      var matchedUids = {};
      var matchedCount = 0;
      matches.forEach(function (m) {
        m.items.forEach(function (it) { matchedUids[it.uid] = true; matchedCount++; });
      });

      // 3개가 모인 모습을 잠깐 보여 준 뒤 터뜨린다
      this.renderSlots(beforeInv, matchedUids);
      var idxs = [];
      beforeInv.forEach(function (it, i) { if (matchedUids[it.uid]) idxs.push(i); });
      var totalPoints = info.points || 0;
      var self2 = this;
      idxs.forEach(function (i) {
        var r = self2.slotRect(i);
        self2.fxBurst(r.left + r.width / 2, r.top + r.height / 2, mColor(beforeInv[i].type), 12);
      });
      if (idxs.length) {
        var r0 = this.slotRect(idxs[Math.floor(idxs.length / 2)]);
        this.fxText(r0.left + r0.width / 2, r0.top - 6, '+' + totalPoints, '#ffe6ac');
        this.fxRing(r0.left + r0.width / 2, r0.top + r0.height / 2, '#ffe6ac', 1.4);
      }
      Audio.play(Engine.combo >= 3 ? 'combo' : 'match');
      if (Engine.combo >= 2) this.showCombo(Engine.combo);

      setTimeout(function () {
        self2.renderSlots();
        self2.renderBoard();
        self2.checkEnd(info);
      }, self2.dur(330));
    },

    doBomb: function (tile) {
      var self = this;
      var info = Engine.useBomb(tile.id);
      if (!info) return;
      Engine.lock(Engine.STATE.RESOLVING);
      var br = this.el.board.getBoundingClientRect();
      var rr = this.tileRect(tile);
      var cx = br.left + (rr.x + rr.s / 2) * (br.width / this.boardW);
      var cy = br.top + (rr.y + rr.s / 2) * (br.height / this.boardH);
      this.fxBurst(cx, cy, '#ff9b6a', 24);
      this.fxRing(cx, cy, '#ff7a4a', 1.8);
      Audio.play('bomb');
      (info.bombRemoved || []).forEach(function (id) {
        var t = Engine.tile(id);
        if (!t || !t.alive) return;
        var rect = self.tileRect(t);
        self.fxBurst(br.left + (rect.x + rect.s / 2) * (br.width / self.boardW),
          br.top + (rect.y + rect.s / 2) * (br.height / self.boardH), '#ffc09a', 5);
      });
      this.renderBoard();
      this.renderTools();
      setTimeout(function () { self.checkEnd(info); }, self.dur(280));
    },

    /* ------------------------------------------------------------ 도구 */
    onTool: function (kind) {
      if (this.busy) return;
      if (Engine.state === Engine.STATE.MOVING || Engine.state === Engine.STATE.MATCHING ||
          Engine.state === Engine.STATE.RESOLVING || Engine.state === Engine.STATE.WIN) return;
      Audio.init();
      if (kind === 'undo') {
        if (Engine.state === Engine.STATE.FAIL) {
          if (Engine.doUndo()) {
            this.el.modal.hidden = true;
            this.renderBoard(); this.renderSlots(); this.renderTools(); this.updateHud();
            Audio.play('pick');
            this.toast('한 수 되돌렸어요.');
          }
          return;
        }
        if (!Engine.canUndo()) { this.toast('되돌릴 수 있는 수가 없어요.'); Audio.play('error'); return; }
        Engine.doUndo();
        this.el.modal.hidden = true;
        this.renderBoard(); this.renderSlots(); this.renderTools(); this.updateHud();
        Audio.play('pick');
      } else if (kind === 'hint') {
        if (Engine.state !== Engine.STATE.PLAYING) return;
        if (Engine.tools.hint <= 0) { this.toast('힌트를 모두 썼어요.'); Audio.play('error'); return; }
        var self = this;
        this.toast('가장 좋은 수를 찾는 중…', 900);
        setTimeout(function () {
          var id = Engine.hint();
          if (id == null) { self.toast('지금은 힌트를 찾지 못했어요. 되돌리기를 써 보세요.'); Audio.play('error'); return; }
          self.hintUntil = ((global.performance && performance.now) ? performance.now() : Date.now()) + 2600;
          self.renderTools();
          self.renderBoard();
          Audio.play('tap');
          self.toast('빛나는 유물을 먼저 꺼내 보세요.');
        }, 60);
      } else if (kind === 'bomb') {
        if (Engine.state !== Engine.STATE.PLAYING) return;
        if (Engine.tools.bomb <= 0) { this.toast('폭발 도구를 모두 썼어요.'); Audio.play('error'); return; }
        var armed = Engine.pendingBomb;
        Engine.armBomb();
        this.renderTools();
        this.renderBoard();
        this.toast(Engine.pendingBomb ? '폭발시킬 유물을 선택하세요.' : '폭발을 취소했어요.', 1800);
        if (Engine.pendingBomb !== armed) Audio.play('tap');
      }
    },

    /* ------------------------------------------------------------ 종료 판정 */
    checkEnd: function (info) {
      var self = this;
      this.updateHud();
      this.renderTools();
      if (Engine.isWin()) {
        Engine.lock(Engine.STATE.WIN);
        this.renderBoard();
        this.fxWin();
        Audio.play('win');
        var stageRef = this.stage;
        clearTimeout(this._endTimer);
        this._endTimer = setTimeout(function () {
          if (Engine.state === Engine.STATE.WIN && Engine.stage === stageRef && !self.el.screenGame.hidden) self.finishWin();
        }, this.dur(760));
        return;
      }
      if (Engine.isFail()) {
        Engine.lock(Engine.STATE.FAIL);
        Audio.play('fail');
        clearTimeout(this._endTimer);
        this._endTimer = setTimeout(function () {
          if (Engine.state === Engine.STATE.FAIL) self.showFail();
        }, this.dur(320));
        return;
      }
      Engine.unlock();
      this.renderBoard();
    },

    finishWin: function () {
      var stage = this.stage;
      var stars = Engine.stars();
      var p = this.progress;
      var first = !p.stageStars[stage.id];
      var best = p.bestScores[stage.id] || 0;
      if (Engine.score > best) p.bestScores[stage.id] = Engine.score;
      if (!p.stageStars[stage.id] || p.stageStars[stage.id] < stars) p.stageStars[stage.id] = stars;
      var reward = first ? stage.reward : 6;
      p.coins = (p.coins || 0) + reward;
      p.unlockedStage = Math.max(p.unlockedStage, Math.min(this.stages.length, stage.id + 1));
      p.currentStage = Math.min(this.stages.length, stage.id + 1);
      this.save();
      this.showWin(stars, reward, first);
    },

    showWin: function (stars, reward, first) {
      var stage = this.stage;
      var scoreGoal = stage.star2;
      var scoreOk = Engine.score >= scoreGoal;
      var toolOk = Engine.toolUse.undo === 0 && Engine.toolUse.bomb === 0;
      var nextId = stage.id + 1;
      var hasNext = nextId <= this.stages.length;

      var rows =
        '<div class="result-line ' + 'achieved"><span>클리어</span><b>달성</b></div>' +
        '<div class="result-line ' + (scoreOk ? 'achieved' : 'missed') + '"><span>점수 목표 ' + fmt(scoreGoal) + '</span><b>' + (scoreOk ? '달성' : '미달') + '</b></div>' +
        '<div class="result-line ' + (toolOk ? 'achieved' : 'missed') + '"><span>도구 없이 클리어</span><b>' + (toolOk ? '달성' : '미달') + '</b></div>' +
        '<div class="result-line"><span>룬 조각</span><b>+' + reward + (first ? ' (첫 클리어)' : '') + '</b></div>';

      var html =
        '<h2>스테이지 클리어</h2>' +
        '<p class="sub">' + stage.id + '. ' + stage.name + '</p>' +
        '<div class="star-row">' + svgStar(stars >= 1) + svgStar(stars >= 2) + svgStar(stars >= 3) + '</div>' +
        '<div class="result-score"><b>' + fmt(Engine.score) + '</b><span>점</span></div>' +
        '<div class="result-lines">' + rows + '</div>' +
        '<div class="modal-actions">' +
        (hasNext ? '<button class="btn btn-primary" data-act="next">다음 스테이지 →</button>' : '<button class="btn btn-primary" data-act="list">스테이지 목록</button>') +
        '<div class="btn-row">' +
        '<button class="btn btn-ghost" data-act="retry">다시 하기</button>' +
        '<button class="btn btn-ghost" data-act="list">목록</button>' +
        '</div></div>';

      this.openModal(html);
      var self = this;
      setTimeout(function () { if (hasNext) { var b = self.el.modalCard.querySelector('[data-act="next"]'); if (b) b.focus(); } }, 320);
    },

    showFail: function () {
      var canUndo = Engine.tools.undo > 0 && Engine.undoStack.length > 0;
      var html =
        '<h2>슬롯이 가득 찼어요</h2>' +
        '<p class="sub">7칸이 모두 찼습니다. 되돌리기로 한 수 되돌리거나 다시 도전하세요.</p>' +
        '<div class="result-lines">' +
        '<div class="result-line"><span>점수</span><b>' + fmt(Engine.score) + '</b></div>' +
        '<div class="result-line"><span>남은 유물</span><b>' + Engine.remaining() + '개</b></div>' +
        '</div>' +
        '<div class="modal-actions">' +
        (canUndo ? '<button class="btn btn-primary" data-act="undo">되돌리기 (' + Engine.tools.undo + ')</button>' : '') +
        '<button class="btn ' + (canUndo ? 'btn-ghost' : 'btn-primary') + '" data-act="retry">다시 도전</button>' +
        '<button class="btn btn-ghost" data-act="list">스테이지 목록</button>' +
        '</div>' +
        '<p class="hint-text">힌트를 쓰면 다음 수를 알려 줘요. 도구는 스테이지마다 새로 채워집니다.</p>';
      this.openModal(html);
    },

    showPause: function () {
      if (this.el.screenGame.hidden) return;
      var wasPlaying = Engine.state === Engine.STATE.PLAYING;
      if (wasPlaying) Engine.lock(Engine.STATE.PAUSED);
      var sound = this.progress.settings.sound;
      var html =
        '<h2>잠시 쉬어가기</h2>' +
        '<p class="sub">' + this.stage.id + '. ' + this.stage.name + '</p>' +
        '<div class="result-lines">' +
        '<div class="result-line"><span>점수</span><b>' + fmt(Engine.score) + '</b></div>' +
        '<div class="result-line"><span>남은 유물</span><b>' + Engine.remaining() + '개</b></div>' +
        '<div class="result-line"><span>남은 슬롯</span><b>' + (7 - Engine.rs.inv.length) + '칸</b></div>' +
        '</div>' +
        '<div class="pause-list">' +
        '<button class="btn btn-primary" data-act="resume">계속하기</button>' +
        '<button class="btn btn-ghost" data-act="sound">소리 ' + (sound ? '끄기' : '켜기') + '</button>' +
        '<div class="btn-row">' +
        '<button class="btn btn-ghost" data-act="retry">다시 시작</button>' +
        '<button class="btn btn-ghost" data-act="list">스테이지 목록</button>' +
        '</div></div>';
      this.openModal(html);
    },

    onModalAction: function (act) {
      var self = this;
      if (act === 'next') {
        var id = this.stage.id + 1;
        this.el.modal.hidden = true;
        if (id <= this.stages.length) this.openStage(id);
        else this.closeStage();
      } else if (act === 'retry') {
        this.el.modal.hidden = true;
        this.openStage(this.stage.id);
      } else if (act === 'list') {
        this.closeStage();
      } else if (act === 'resume') {
        this.el.modal.hidden = true;
        if (Engine.state === Engine.STATE.PAUSED) Engine.unlock();
        this.renderTools();
      } else if (act === 'undo') {
        if (Engine.doUndo()) {
          this.el.modal.hidden = true;
          this.renderBoard(); this.renderSlots(); this.renderTools(); this.updateHud();
          Audio.play('pick');
        }
      } else if (act === 'sound') {
        this.toggleSound();
        this.showPause();
      }
    },

    openModal: function (html) {
      this.el.modalCard.innerHTML = html;
      this.el.modal.hidden = false;
    },

    /* ------------------------------------------------------------ 연출 */
    addFx: function (dur, draw, done) {
      var t0 = (global.performance && performance.now) ? performance.now() : Date.now();
      this.fxAnims.push({ t0: t0, dur: dur, draw: draw, done: done });
    },

    clearFx: function () {
      this.fxAnims.length = 0;
      this.fx.clearRect(0, 0, global.innerWidth, global.innerHeight);
    },

    loop: function () {
      var self = this;
      function frame() {
        var now = (global.performance && performance.now) ? performance.now() : Date.now();
        if (self.fxAnims.length) {
          var ctx = self.fx;
          ctx.clearRect(0, 0, global.innerWidth, global.innerHeight);
          var keep = [];
          for (var i = 0; i < self.fxAnims.length; i++) {
            var a = self.fxAnims[i];
            var p = Math.min(1, (now - a.t0) / a.dur);
            try { a.draw(p, ctx, now); } catch (e) {}
            if (p < 1) keep.push(a);
            else if (a.done) a.done();
          }
          self.fxAnims = keep;
        }
        var hintOn = Engine.hintTileId != null && now < self.hintUntil;
        if (hintOn && !self.el.screenGame.hidden) self.renderBoard(now);
        else if (!hintOn && self.wasHinting) { self.wasHinting = false; self.renderBoard(now); }
        if (hintOn) self.wasHinting = true;
        self.rafId = requestAnimationFrame(frame);
      }
      this.rafId = requestAnimationFrame(frame);
    },

    fxBurst: function (x, y, color, n) {
      n = n || 10;
      var parts = [];
      for (var i = 0; i < n; i++) {
        var ang = Math.random() * Math.PI * 2;
        var sp = 40 + Math.random() * 130;
        parts.push({ x: x, y: y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp - 40, r: 1.5 + Math.random() * 2.6, life: 0.45 + Math.random() * 0.35 });
      }
      this.addFx(760, function (p, ctx) {
        var t = p * 0.76;
        for (var i = 0; i < parts.length; i++) {
          var q = parts[i];
          var x2 = q.x + q.vx * t;
          var y2 = q.y + q.vy * t + 260 * t * t;
          var alpha = Math.max(0, 1 - t / q.life);
          if (alpha <= 0) continue;
          ctx.globalAlpha = alpha;
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x2, y2, q.r * (0.4 + alpha * 0.8), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      });
    },

    fxRing: function (x, y, color, scale) {
      scale = scale || 1;
      this.addFx(420, function (p, ctx) {
        ctx.save();
        ctx.globalAlpha = (1 - p) * 0.85;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5 * (1 - p) + 0.6;
        ctx.beginPath();
        ctx.arc(x, y, (10 + p * 46) * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      });
    },

    fxText: function (x, y, text, color) {
      this.addFx(720, function (p, ctx) {
        ctx.save();
        ctx.globalAlpha = p < 0.7 ? 1 : (1 - (p - 0.7) / 0.3);
        ctx.fillStyle = color || '#ffe6ac';
        ctx.font = '900 18px ' + getComputedStyle(document.body).fontFamily;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.shadowColor = 'rgba(0,0,0,.6)';
        ctx.shadowBlur = 6;
        ctx.fillText(text, x, y - p * 34);
        ctx.restore();
      });
    },

    fxWin: function () {
      var w = global.innerWidth, h = global.innerHeight;
      for (var i = 0; i < 5; i++) {
        (function (d) {
          setTimeout(function () {
            UI.fxBurst(w * (0.2 + Math.random() * 0.6), h * (0.25 + Math.random() * 0.35), ['#ffe6ac', '#e8b451', '#8fd6ff', '#a6f0c0'][i % 4], 16);
          }, d);
        })(i * 110);
      }
    },

    showCombo: function (n) {
      var el = this.el.objPill;
      el.textContent = '콤보 ×' + n + '  +' + (n >= 3 ? 300 : 150);
      el.hidden = false;
      el.style.opacity = '1';
      clearTimeout(this._comboTimer);
      var self = this;
      this._comboTimer = setTimeout(function () { el.hidden = true; }, 1100);
    },

    toast: function (msg, ms) {
      var el = this.el.toast;
      el.textContent = msg;
      el.classList.add('show');
      clearTimeout(this.toastTimer);
      this.toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 2400);
    },

    /* ------------------------------------------------------------ 저장 */
    save: function () {
      if (!this.progress) return;
      global.RB.Store.save(this.progress);
    }
  };

  function mColor(type) {
    var d = global.RB.Relics.def(type);
    return d ? d.light : '#ffe6ac';
  }

  global.RB.UI = UI;
})(window);

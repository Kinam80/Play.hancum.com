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
  var DL = 100;
  var DIFF_ORDER = ['easy', 'normal', 'hard'];
  var DIFF_META = {
    easy: { label: '이지', short: 'EASY' },
    normal: { label: '노말', short: 'NORMAL' },
    hard: { label: '하드', short: 'HARD' }
  };
  var CHAPTERS = [
    [1, 10, '입문 · 룬의 기초'],
    [11, 25, '봉인과 열쇠'],
    [26, 45, '얼음과 겹겹의 유적'],
    [46, 60, '복합 장애물'],
    [61, 80, '높은 탑 · 슬롯 압박'],
    [81, 100, '복합 봉인 · 최종 구간']
  ];

  function $(sel) { return document.querySelector(sel); }
  function svgStar(on) {
    return '<svg viewBox="0 0 24 24" class="' + (on ? 'on' : '') + '" aria-hidden="true"><path d="' + STAR_PATH + '"/></svg>';
  }
  function easeOutCubic(p) { return 1 - Math.pow(1 - p, 3); }
  function fmt(n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  var UI = {
    stages: [],
    groups: {},
    diff: 'easy',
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
    picks: [],         // 이번 차례에 꺼낸 유물들 (착지 순)
    pending: {},       // 아직 슬롯으로 날아가는 중인 유물 uid
    pendingCount: 0,
    _settleTok: 0,

    /* ------------------------------------------------------------ 초기화 */
    init: function (groups, relics) {
      Relics = global.RB.Relics;
      var self0 = this;
      this.groups = {};
      this.stages = [];
      DIFF_ORDER.forEach(function (d) {
        var arr = ((groups && groups[d]) || []).slice();
        arr.sort(function (a, b) { return (a.no || 0) - (b.no || 0); });
        arr.forEach(function (st) { st.difficulty = d; });
        self0.groups[d] = arr;
        self0.stages = self0.stages.concat(arr);
      });

      this.el = {
        screenSelect: $('#screenSelect'),
        screenGame: $('#screenGame'),
        diffTabs: $('#diffTabs'),
        stageChapters: $('#stageChapters'),
        summary: { cleared: $('#sumCleared'), stars: $('#sumStars'), left: $('#sumLeft') },
        coins: $('#coinValue'),
        soundSelect: $('#btnSoundSelect'),
        hud: {
          diff: $('#hudDiff'), no: $('#hudStageNo'), name: $('#hudStageName'),
          obj: $('#hudObjective'), score: $('#hudScore'), pause: $('#btnPause'), back: $('#btnBack')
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
        self.diff = DIFF_ORDER.indexOf(p.difficulty) >= 0 ? p.difficulty : 'easy';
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

      /* 전화·앱 전환에서 돌아올 때 Android Chrome 은 innerHeight / visualViewport 를
         잠시 뒤에야 확정한다. 그래서 한 번이 아니라 몇 번 더 잰다. */
      var onResize = function () {
        if (!self.progress) return;
        self.relayout();
        self.renderSelectStarsOnly();
      };
      global.addEventListener('resize', onResize);
      global.addEventListener('pageshow', onResize);
      global.addEventListener('focus', onResize);
      global.addEventListener('orientationchange', function () {
        setTimeout(onResize, 180);
        setTimeout(onResize, 520);
      });
      if (global.visualViewport) {
        var vvPending = false;
        var vvLayout = function () {
          if (vvPending) return;
          vvPending = true;
          requestAnimationFrame(function () { vvPending = false; if (self.progress) self.layout(); });
        };
        global.visualViewport.addEventListener('resize', vvLayout);
        global.visualViewport.addEventListener('scroll', vvLayout);
      }

      // 첫 터치(제스처)에서 오디오를 연다 — 모바일 정책상 제스처 없이는 소리가 나지 않는다.
      document.addEventListener('pointerdown', function () { Audio.init(); }, { passive: true });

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

      if (this.el.diffTabs) {
        this.el.diffTabs.addEventListener('click', function (e) {
          var b = e.target.closest('[data-diff]');
          if (!b || b.getAttribute('data-diff') === self.diff) return;
          Audio.init();
          self.setDiff(b.getAttribute('data-diff'));
        });
      }
      if (this.el.stageChapters) {
        this.el.stageChapters.addEventListener('click', function (e) {
          var btn = e.target.closest('[data-id]');
          if (!btn) return;
          var id = parseInt(btn.getAttribute('data-id'), 10);
          var st = self.stageById(id);
          if (!st) return;
          var dp = self.diffProgress(st.difficulty);
          if (st.no > dp.unlocked) {
            self.toast('이전 스테이지를 먼저 클리어하세요.');
            Audio.play('error');
            return;
          }
          Audio.init();
          self.openStageAt(st.difficulty, st.no);
        });
      }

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

      var onHide = function () {
        self.save();
        Audio.hide();
      };
      var onShow = function () {
        Audio.show();
        if (self.progress) self.relayout();
      };
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) onHide(); else onShow();
      });
      global.addEventListener('pagehide', onHide);
      global.addEventListener('pageshow', onShow);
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
    diffProgress: function (diff) {
      var d = diff || this.diff;
      if (!this.progress.diffs[d]) this.progress.diffs[d] = { unlocked: 1, stars: {}, best: {}, current: 1 };
      return this.progress.diffs[d];
    },

    diffCounts: function (diff) {
      var dp = this.diffProgress(diff);
      var cleared = 0, stars = 0;
      for (var k in dp.stars) {
        if (!Object.prototype.hasOwnProperty.call(dp.stars, k)) continue;
        cleared++;
        stars += dp.stars[k] || 0;
      }
      return { cleared: cleared, stars: stars };
    },

    stageById: function (id) {
      for (var i = 0; i < this.stages.length; i++) if (this.stages[i].id === id) return this.stages[i];
      return null;
    },

    stageAt: function (diff, no) {
      var arr = this.groups[diff] || [];
      return arr[no - 1] || null;
    },

    setDiff: function (diff, opts) {
      if (DIFF_ORDER.indexOf(diff) < 0) return;
      this.diff = diff;
      this.progress.difficulty = diff;
      this.renderSelect();
      if (!opts || opts.save !== false) this.save();
      Audio.play('tap');
    },

    renderSelect: function () {
      var p = this.progress;
      if (!p || !this.el) return;
      var cnt = this.diffCounts();
      if (this.el.summary.cleared) this.el.summary.cleared.textContent = cnt.cleared;
      if (this.el.summary.stars) this.el.summary.stars.textContent = cnt.stars;
      if (this.el.summary.left) this.el.summary.left.textContent = Math.max(0, DL - cnt.cleared);
      this.el.coins.textContent = fmt(p.coins || 0);
      // 목록을 다시 그려도 보던 위치를 잃지 않게
      var sc = this.el.screenSelect ? this.el.screenSelect.scrollTop : 0;
      this.renderTabs();
      this.renderChapters();
      if (this.el.screenSelect && sc) this.el.screenSelect.scrollTop = sc;
    },

    renderTabs: function () {
      var self = this;
      if (!this.el.diffTabs) return;
      var html = '';
      DIFF_ORDER.forEach(function (d) {
        var meta = DIFF_META[d];
        var c = self.diffCounts(d);
        html += '<button type="button" class="diff-tab ' + d + (self.diff === d ? ' active' : '') + '"' +
          ' data-diff="' + d + '" role="tab" aria-selected="' + (self.diff === d ? 'true' : 'false') + '">' +
          '<b>' + meta.label + '</b><span>' + c.cleared + '/100 · ★' + c.stars + '</span>' +
          '</button>';
      });
      this.el.diffTabs.innerHTML = html;
    },

    renderChapters: function () {
      var self = this;
      if (!this.el.stageChapters) return;
      var dp = this.diffProgress();
      var arr = this.groups[this.diff] || [];
      var html = '';
      CHAPTERS.forEach(function (ch) {
        var from = ch[0], to = ch[1], title = ch[2];
        var cards = '';
        for (var no = from; no <= to; no++) {
          var st = arr[no - 1];
          if (!st) break;
          var locked = no > dp.unlocked;
          var stStars = dp.stars[no] || 0;
          var next = no === dp.unlocked && !dp.stars[no];
          var cls = 'stage-card' + (locked ? ' locked' : '') + (stStars ? ' done' : '') + (next ? ' next' : '');
          cards += '<button type="button" class="' + cls + '" data-id="' + st.id + '" data-stage="' + no + '"' +
            ' data-diff="' + self.diff + '"' +
            (locked ? ' aria-disabled="true"' : '') +
            ' aria-label="' + DIFF_META[self.diff].label + ' 스테이지 ' + no + ' ' + st.name + '">' +
            (next ? '<span class="badge-new">NEW</span>' : '') +
            (locked ? '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' : '') +
            '<span class="num">' + no + '</span>' +
            '<span class="stars">' + svgStar(stStars >= 1) + svgStar(stStars >= 2) + svgStar(stStars >= 3) + '</span>' +
            '<span class="mini-name">' + st.name + '</span>' +
            '</button>';
        }
        html += '<section class="chapter">' +
          '<h3 class="chapter-head"><span>' + from + ' – ' + to + '</span>' + title + '</h3>' +
          '<div class="stage-grid">' + cards + '</div>' +
          '</section>';
      });
      this.el.stageChapters.innerHTML = html;
    },

    renderSelectStarsOnly: function () {
      if (!this.progress || !this.el || !this.el.screenGame.hidden) return;
      this.renderSelect();
    },

    /* ------------------------------------------------------------ 스테이지 시작 */
    openStage: function (id) {
      var st = this.stageById(id);
      if (!st) return;
      this.openStageAt(st.difficulty, st.no);
    },

    openStageAt: function (diff, no) {
      var stage = this.stageAt(diff, no);
      if (!stage) return;
      this.diff = diff;
      this.progress.difficulty = diff;
      this.stage = stage;
      Engine.start(stage);
      this.busy = false;
      this.hintUntil = 0;
      this.picks = [];
      this.pending = {};
      this.pendingCount = 0;
      this._settleTok = (this._settleTok || 0) + 1;
      clearTimeout(this._endTimer);
      this.el.modal.hidden = true;
      Audio.duck(false);

      this.el.screenSelect.hidden = true;
      this.el.screenGame.hidden = false;

      var dp = this.diffProgress(diff);
      dp.current = no;
      this.save();

      this.el.hud.diff.textContent = DIFF_META[diff].label;
      this.el.hud.diff.className = 'diff-chip ' + diff;
      this.el.hud.no.textContent = stage.no;
      this.el.hud.name.textContent = stage.name;
      this.renderTools();
      this.renderSlots();
      this.updateHud();
      this.layout();
      this.renderBoard();
      var self = this;
      setTimeout(function () { self.layout(); }, 60);
      if (stage.tip) this.toast(stage.tip, 4600);
    },

    closeStage: function () {
      clearTimeout(this._endTimer);
      this._settleTok = (this._settleTok || 0) + 1;
      this.picks = [];
      this.pending = {};
      this.pendingCount = 0;
      Audio.duck(false);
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
      if (!area || !isFinite(area.width) || !isFinite(area.height) || area.width < 80 || area.height < 60) {
        // 복귀 직후 레이아웃 상자가 잠깐 0 으로 보이는 경우가 있다 — 다음 프레임에 다시 잰다.
        if (!this._layoutRetry) {
          var self0 = this;
          this._layoutRetry = true;
          setTimeout(function () { self0._layoutRetry = false; self0.layout(); }, 64);
        }
        return;
      }
      // 보드 영역의 안쪽 폭(패딩 제외)을 넘지 않게 — 프레임 밖으로 4px 넘치던 문제
      var padX = 0;
      try {
        var cs = getComputedStyle(this.el.boardArea);
        padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      } catch (e) { padX = 20; }
      var availW = Math.max(200, area.width - padX - 2);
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
      var bw = Math.round(this.boardW * this.dpr);
      var bh = Math.round(this.boardH * this.dpr);
      if (cv.width !== bw) cv.width = bw;
      if (cv.height !== bh) cv.height = bh;
      // 비트맵을 갈아엎으면 변환이 초기화되므로 매번 다시 걸고, 새 크기 기준으로 지운다.
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      this.ctx.clearRect(0, 0, this.boardW, this.boardH);
      this.renderBoard();
      this.renderSlots();
      this.resizeFx();
      this._areaW = area.width;
      this._areaH = area.height;
      this._viewW = global.innerWidth;
      this._viewH = global.innerHeight;
    },

    /** 화면 회전·복귀처럼 값이 늦게 확정되는 경우를 위해 몇 번 더 잰다. */
    relayout: function () {
      var self = this;
      this.layout();
      clearTimeout(this._relayoutT1);
      clearTimeout(this._relayoutT2);
      this._relayoutT1 = setTimeout(function () { self.layout(); }, 150);
      this._relayoutT2 = setTimeout(function () { self.layout(); }, 460);
    },

    /** 0.7초마다 캔버스·뷰포트가 어긋나지 않았는지 살핀다 (복귀 후 찌그러짐 자가 복구). */
    watchLayout: function () {
      if (!this.el || !this.stage || this.el.screenGame.hidden || !this.bnd) return;
      var area = this.el.boardArea.getBoundingClientRect();
      var dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      var bad = false;
      if (Math.abs(dpr - this.dpr) > 0.01) bad = true;
      if (area.height > 60 && Math.abs(area.height - this._areaH) > 2) bad = true;
      if (Math.abs(area.width - this._areaW) > 2) bad = true;
      if (Math.abs(global.innerWidth - this._viewW) > 1 || Math.abs(global.innerHeight - this._viewH) > 1) bad = true;
      var bw = Math.round(this.boardW * this.dpr);
      if (this.el.board.width !== bw) bad = true;
      if (bad) this.layout();
    },

    resizeFx: function () {
      var cv = this.el.fx;
      this.dpr = Math.min(global.devicePixelRatio || 1, 2.5);
      this.fxW = global.innerWidth;
      this.fxH = global.innerHeight;
      cv.width = Math.round(this.fxW * this.dpr);
      cv.height = Math.round(this.fxH * this.dpr);
      cv.style.width = this.fxW + 'px';
      cv.style.height = this.fxH + 'px';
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
      // 화면 복귀 때 브라우저가 캔버스 상태를 초기화할 수 있으므로 매번 변환을 다시 건다.
      if (ctx.getTransform) {
        var m = ctx.getTransform();
        if (m.a !== this.dpr || m.d !== this.dpr || m.b !== 0 || m.c !== 0 || m.e !== 0 || m.f !== 0) {
          ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        }
      } else {
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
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
        var badge = null;
        if (tile.type === 'chest') {
          badge = Math.max(0, (tile.chestNeed || 3) - (Engine.rs.matchCount || 0));
        } else if (tile.type === 'pin') {
          var pn = 0;
          (tile.pinNeed || []).forEach(function (pid) {
            if (Engine.rs.tiles[pid] && Engine.rs.tiles[pid].alive) pn++;
          });
          badge = pn;
        }
        var o = {
          layer: tile.l,
          dim: covered || (!avail && !covered && tile.type !== 'chest' && tile.type !== 'pin'),
          seal: !!(tile.seal && !tile.sealOpen),
          sealColor: tile.seal,
          ice: tile.ice,
          badge: badge,
          hint: hintActive && tile.id === hintId,
          t: now
        };
        global.RB.drawTile(ctx, tile.type, r.x, r.y, r.s, o);
      });
    },

    /* ------------------------------------------------------------ 슬롯 */
    renderSlots: function (list, matchedUids, popUid) {
      var inv = list || Engine.rs.inv;
      if (!list && this.el.slots) {
        // 날아오는 중인 유물은 아직 슬롯에 그리지 않는다(착지할 때 팝).
        inv = inv.filter(function (it) { return !this.pending[it.uid]; }, this);
      }
      if (this.el.slots) this.el.slots.classList.toggle('danger', Engine.rs.inv.length >= 6 && Engine.rs.inv.length < 7);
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
      var left = Engine.movesLeft();
      this.el.hud.obj.textContent = '남은 유물 ' + Engine.remaining() +
        (left == null ? '' : ' · 남은 수 ' + left);
      this.el.hud.obj.classList.toggle('danger', left != null && left <= 3);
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
      var st = Engine.state;
      if (st === Engine.STATE.WIN || st === Engine.STATE.FAIL || st === Engine.STATE.PAUSED) return;

      // 같은 자리를 연달아 찍는 실수(더블 탭)는 한 번만 센다.
      var now = (global.performance && performance.now) ? performance.now() : Date.now();
      var last = this._lastTap;
      if (last && now - last.t < 110 && Math.abs(e.clientX - last.x) < 14 && Math.abs(e.clientY - last.y) < 14) return;
      this._lastTap = { t: now, x: e.clientX, y: e.clientY };

      var tile = this.hitTest(e.clientX, e.clientY);
      if (!tile) return;

      if (Engine.pendingBomb) {
        if (!Rules.isTargetable(Engine.rs, tile)) { this.nudge(tile); Audio.play('error'); return; }
        this.doBomb(tile);
        return;
      }

      if (!Rules.isAvailable(Engine.rs, tile)) {
        this.nudge(tile);
        Audio.play('error');
        return;
      }
      if (Engine.rs.inv.length >= SLOTS) { Audio.play('error'); return; }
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
    /* 연타(탁탁탁탁) 대응:
       · 앞 유물이 날아가는 중이어도 슬롯 자리가 있으면 다음 유물을 바로 집는다.
       · 모델(Engine)은 탭 즉시 갱신되므로 같은 유물이 두 번 집히지 않는다.
       · 착지한 유물로 3매칭이 완성되면(또는 모두 착지하면) 한 번에 정리한다. */
    doPick: function (tile) {
      var self = this;
      var from = this.tileRect(tile);
      var boardRect = this.el.board.getBoundingClientRect();
      var bScale = boardRect.width / this.boardW;
      var fromClient = {
        x: boardRect.left + from.x * bScale,
        y: boardRect.top + from.y * bScale,
        s: from.s * bScale
      };

      var info = Engine.pick(tile.id);
      if (!info) return;
      if (Engine.state === Engine.STATE.PLAYING) Engine.lock(Engine.STATE.MOVING);

      this.renderBoard();
      this.updateHud();
      Audio.play('pick');

      var cx = fromClient.x + fromClient.s / 2;
      var cy = fromClient.y + fromClient.s / 2;

      // 특수 유물은 제자리에서 터지는 연출
      if (info.kind === 'key') {
        this.fxRing(cx, cy, '#e8b451');
        this.fxBurst(cx, cy, '#ffe6ac', 14);
        Audio.play('seal');
        this.landPick(info);
        return;
      }
      if (info.kind === 'bomb') {
        this.fxBurst(cx, cy, '#ff9b6a', 22);
        this.fxRing(cx, cy, '#ff7a4a', 1.6);
        Audio.play('bomb');
        var brd = this.el.board.getBoundingClientRect();
        (info.bombRemoved || []).forEach(function (id) {
          var t2 = Engine.tile(id);
          if (!t2) return;
          var rr = self.tileRect(t2);
          self.fxBurst(brd.left + (rr.x + rr.s / 2) * (brd.width / self.boardW),
            brd.top + (rr.y + rr.s / 2) * (brd.height / self.boardH), '#ffb08a', 6);
        });
        this.landPick(info);
        return;
      }
      if (info.kind === 'teleport') {
        this.fxRing(cx, cy, '#cdbcff', 1.6);
        this.fxBurst(cx, cy, '#cdbcff', 18);
        Audio.play('seal');
        var brd2 = this.el.board.getBoundingClientRect();
        (info.swapped || []).forEach(function (id) {
          var t2 = Engine.tile(id);
          if (!t2) return;
          var rr = self.tileRect(t2);
          var px = brd2.left + (rr.x + rr.s / 2) * (brd2.width / self.boardW);
          var py = brd2.top + (rr.y + rr.s / 2) * (brd2.height / self.boardH);
          self.fxRing(px, py, '#cdbcff', 1.2);
          self.fxBurst(px, py, '#cdbcff', 10);
        });
        if ((info.swapped || []).length) this.toast('두 유물의 자리가 바뀌었어요!', 1700);
        this.renderBoard();
        this.landPick(info);
        return;
      }

      // 슬롯 자리를 미리 잡고 그 자리로 날린다.
      var uid = info.item.uid;
      var idx = Engine.rs.inv.findIndex(function (it) { return it.uid === uid; });
      var toRect = this.slotRect(idx < 0 ? 0 : idx);
      var toClient = { x: toRect.left + toRect.width / 2, y: toRect.top + toRect.height / 2, s: toRect.width };
      this.pending[uid] = true;
      this.pendingCount++;
      this.flyRelic(tile.type, fromClient, toClient, this.dur(250), function () {
        self.arrive(uid, info);
      });
    },

    flyRelic: function (type, from, to, dur, done) {
      this.addFx(dur, function (p, ctx) {
        var e = easeOutCubic(p);
        var x = from.x + (to.x - from.x) * e;
        var y = from.y + (to.y - from.y) * e - Math.sin(Math.PI * p) * 34;
        var s = from.s + (to.s - from.s) * e;
        ctx.save();
        ctx.globalAlpha = 1;
        global.RB.drawTile(ctx, type, x - s / 2, y - s / 2, s, { layer: 1 });
        ctx.restore();
      }, done);
    },

    /** 슬롯 착지 */
    arrive: function (uid, info) {
      delete this.pending[uid];
      this.pendingCount = Math.max(0, this.pendingCount - 1);
      var inInv = false;
      for (var i = 0; i < Engine.rs.inv.length; i++) {
        if (Engine.rs.inv[i].uid === uid) { inInv = true; break; }
      }
      if (inInv) {
        this.renderSlots(null, null, uid);
        Audio.play('drop');
      }
      this.landPick(info);
    },

    landPick: function (info) {
      this.picks.push(info);
      this.trySettle();
    },

    /** 착지한 유물 중 3개가 모였으면 기다리지 않고 정리한다. */
    hasLandedTrio: function () {
      var counts = {};
      var inv = Engine.rs.inv;
      for (var i = 0; i < inv.length; i++) {
        if (this.pending[inv[i].uid]) continue;
        var t = inv[i].type;
        counts[t] = (counts[t] || 0) + 1;
        if (counts[t] >= 3) return true;
      }
      return false;
    },

    trySettle: function () {
      if (!this.picks.length) return;
      if (this.pendingCount > 0 && !this.hasLandedTrio()) return;
      this.settlePicks();
    },

    settlePicks: function () {
      var self = this;
      var infos = this.picks;
      this.picks = [];
      if (!infos.length) { this.finishTurn({}); return; }

      Engine.lock(Engine.STATE.MATCHING);
      var info = { kind: 'turn', matches: [], bombRemoved: [], sealBroken: [], iceMelted: [], opened: [], item: null };
      infos.forEach(function (i) {
        info.sealBroken = info.sealBroken.concat(i.sealBroken || []);
        info.bombRemoved = info.bombRemoved.concat(i.bombRemoved || []);
        info.opened = (info.opened || []).concat(i.opened || []);
      });

      var beforeInv = Engine.rs.inv.slice();
      var res = Engine.resolve(info);
      var matches = res.matches || [];
      if (res.opened && res.opened.length) info.opened = (info.opened || []).concat(res.opened);

      if (info.sealBroken.length) {
        info.sealBroken.forEach(function (id) {
          var t = Engine.tile(id);
          if (!t) return;
          var br = self.el.board.getBoundingClientRect();
          var rr = self.tileRect(t);
          self.fxBurst(br.left + (rr.x + rr.s / 2) * (br.width / self.boardW),
            br.top + (rr.y + rr.s / 2) * (br.height / self.boardH), '#ffe6ac', 12);
        });
        this.toast('봉인 ' + info.sealBroken.length + '개가 풀렸어요!');
      }
      if (res.iceMelted && res.iceMelted.length) Audio.play('ice');
      if (info.opened && info.opened.length) {
        var brd3 = this.el.board.getBoundingClientRect();
        info.opened.forEach(function (id) {
          var t = Engine.tile(id);
          if (!t) return;
          var rr = self.tileRect(t);
          self.fxBurst(brd3.left + (rr.x + rr.s / 2) * (brd3.width / self.boardW),
            brd3.top + (rr.y + rr.s / 2) * (brd3.height / self.boardH), '#ffe6ac', 14);
        });
        Audio.play('seal');
        this.toast('봉인된 것이 열렸어요!', 1600);
      }

      var tok = ++this._settleTok;
      this.updateHud();   // 매치 점수를 연출과 동시에 HUD 에 반영

      if (!matches.length) {
        this.renderBoard();
        this.renderSlots();
        this.finishTurn(info);
        return;
      }

      var matchedUids = {};
      matches.forEach(function (m) {
        m.items.forEach(function (it) { matchedUids[it.uid] = true; });
      });

      // 3개가 모인 모습을 잠깐 보여 준 뒤 터뜨린다
      this.renderSlots(beforeInv, matchedUids);
      var idxs = [];
      beforeInv.forEach(function (it, i) { if (matchedUids[it.uid]) idxs.push(i); });
      var totalPoints = info.points || 0;
      idxs.forEach(function (i) {
        var r = self.slotRect(i);
        self.fxBurst(r.left + r.width / 2, r.top + r.height / 2, mColor(beforeInv[i].type), 12);
      });
      if (idxs.length) {
        var r0 = this.slotRect(idxs[Math.floor(idxs.length / 2)]);
        this.fxText(r0.left + r0.width / 2, r0.top - 6, '+' + totalPoints, '#ffe6ac');
        this.fxRing(r0.left + r0.width / 2, r0.top + r0.height / 2, '#ffe6ac', 1.4);
      }
      Audio.play(Engine.combo >= 3 ? 'combo' : 'match', { step: Engine.combo });
      if (Engine.combo >= 2) this.showCombo(Engine.combo);

      setTimeout(function () {
        if (tok !== self._settleTok) return; // 그사이 새 차례가 시작됐다
        self.renderSlots();
        self.renderBoard();
        self.finishTurn(info);
      }, self.dur(330));
    },

    /** 되돌리기·다시 시작 때 날아오던 유물과 연출을 정리한다. */
    cancelPending: function () {
      this.picks = [];
      this.pending = {};
      this.pendingCount = 0;
      this._settleTok = (this._settleTok || 0) + 1;
      clearTimeout(this._endTimer);
      this.fxAnims.length = 0;
      if (this.fx) this.fx.clearRect(0, 0, this.fxW || global.innerWidth, this.fxH || global.innerHeight);
    },

    finishTurn: function (info) {
      this.updateHud();
      this.renderTools();
      if (Engine.state === Engine.STATE.WIN || Engine.state === Engine.STATE.FAIL) return;
      if (this.pendingCount > 0) return; // 아직 날아오는 중 — 착지가 이어서 정리한다

      var self = this;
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
      if (Engine.state === Engine.STATE.WIN) return;
      if ((Engine.state === Engine.STATE.MOVING || Engine.state === Engine.STATE.MATCHING ||
           Engine.state === Engine.STATE.RESOLVING) && this.pendingCount > 0) return;
      Audio.init();
      if (kind === 'undo') {
        if (Engine.state === Engine.STATE.FAIL) {
          if (Engine.doUndo()) {
            this.cancelPending();
            this.el.modal.hidden = true;
            this.renderBoard(); this.renderSlots(); this.renderTools(); this.updateHud();
            Audio.play('pick');
            this.toast('한 수 되돌렸어요.');
          }
          return;
        }
        if (!Engine.canUndo()) { this.toast('되돌릴 수 있는 수가 없어요.'); Audio.play('error'); return; }
        Engine.doUndo();
        this.cancelPending();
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
      this.finishTurn(info || {});
    },

    finishWin: function () {
      var stage = this.stage;
      var stars = Engine.stars();
      var dp = this.diffProgress();
      var first = !dp.stars[stage.no];
      var best = dp.best[stage.no] || 0;
      if (Engine.score > best) dp.best[stage.no] = Engine.score;
      if (!dp.stars[stage.no] || dp.stars[stage.no] < stars) dp.stars[stage.no] = stars;
      var reward = first ? stage.reward : 6;
      this.progress.coins = (this.progress.coins || 0) + reward;
      dp.unlocked = Math.max(dp.unlocked, Math.min(DL, stage.no + 1));
      dp.current = Math.min(DL, stage.no + 1);
      this.save();
      this.showWin(stars, reward, first);
    },

    showWin: function (stars, reward, first) {
      var stage = this.stage;
      var scoreGoal = stage.star2;
      var scoreOk = Engine.score >= scoreGoal;
      var toolOk = Engine.toolUse.undo === 0 && Engine.toolUse.bomb === 0;
      var hasNext = stage.no < DL;
      var nextDiff = DIFF_ORDER[DIFF_ORDER.indexOf(this.diff) + 1];

      var rows =
        '<div class="result-line ' + 'achieved"><span>클리어</span><b>달성</b></div>' +
        '<div class="result-line ' + (scoreOk ? 'achieved' : 'missed') + '"><span>점수 목표 ' + fmt(scoreGoal) + '</span><b>' + (scoreOk ? '달성' : '미달') + '</b></div>' +
        '<div class="result-line ' + (toolOk ? 'achieved' : 'missed') + '"><span>도구 없이 클리어</span><b>' + (toolOk ? '달성' : '미달') + '</b></div>' +
        '<div class="result-line"><span>룬 조각</span><b>+' + reward + (first ? ' (첫 클리어)' : '') + '</b></div>';

      var primary;
      if (hasNext) primary = '<button class="btn btn-primary" data-act="next">다음 스테이지 →</button>';
      else if (nextDiff) primary = '<button class="btn btn-primary" data-act="nextdiff">' + DIFF_META[nextDiff].label + ' 시작 →</button>';
      else primary = '<button class="btn btn-primary" data-act="list">스테이지 목록</button>';

      var chText = '룬브레이크 ' + DIFF_META[this.diff].label + ' ' + stage.no + '번 스테이지 ' +
        stars + '별 · ' + fmt(Engine.score) + '점 클리어! 내 점수 이길 수 있어?';
      var html =
        '<h2>스테이지 클리어</h2>' +
        '<p class="sub">' + DIFF_META[this.diff].label + ' · ' + stage.no + '. ' + stage.name + '</p>' +
        '<div class="star-row">' + svgStar(stars >= 1) + svgStar(stars >= 2) + svgStar(stars >= 3) + '</div>' +
        '<div class="result-score"><b>' + fmt(Engine.score) + '</b><span>점</span></div>' +
        '<div class="result-lines">' + rows + '</div>' +
        '<button type="button" class="ph-challenge-btn" data-challenge="runebreak" data-challenge-text="' + chText + '">' +
        '<span class="ph-ch-ico" aria-hidden="true">📣</span><span class="ph-ch-label">내 기록 도전장 공유하기</span></button>' +
        '<div class="modal-actions">' + primary +
        '<div class="btn-row">' +
        '<button class="btn btn-ghost" data-act="retry">다시 하기</button>' +
        '<button class="btn btn-ghost" data-act="list">목록</button>' +
        '</div></div>';

      this.openModal(html);
      // 🏆 랭킹 (ranking.js) — 난이도 전체를 합친 클리어 스테이지 수
      try {
        if (window.PlayRanking) {
          var prCleared = 0, prDiffs = this.progress.diffs || {};
          for (var prK in prDiffs) if (prDiffs[prK] && prDiffs[prK].stars) prCleared += Object.keys(prDiffs[prK].stars).length;
          PlayRanking.result('runebreak', prCleared, { into: this.el.modalCard });
        }
      } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
      var self = this;
      setTimeout(function () { if (hasNext) { var b = self.el.modalCard.querySelector('[data-act="next"]'); if (b) b.focus(); } }, 320);
    },

    showFail: function () {
      var canUndo = Engine.tools.undo > 0 && Engine.undoStack.length > 0;
      var byLimit = Engine.limitReached();
      var html =
        '<h2>' + (byLimit ? '행동을 모두 썼어요' : '슬롯이 가득 찼어요') + '</h2>' +
        '<p class="sub">' + (byLimit
          ? '정해진 행동 수 안에 유물을 다 치우지 못했습니다. 되돌리기로 한 수 되돌리거나 다시 도전하세요.'
          : '7칸이 모두 찼습니다. 되돌리기로 한 수 되돌리거나 다시 도전하세요.') + '</p>' +
        '<div class="result-lines">' +
        '<div class="result-line"><span>점수</span><b>' + fmt(Engine.score) + '</b></div>' +
        '<div class="result-line"><span>남은 유루</span><b>' + Engine.remaining() + '개</b></div>' +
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
      Audio.duck(true);
      var sound = this.progress.settings.sound;
      var html =
        '<h2>잠시 쉬어가기</h2>' +
        '<p class="sub">' + DIFF_META[this.diff].label + ' · ' + this.stage.no + '. ' + this.stage.name + '</p>' +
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
        var no = this.stage.no + 1;
        this.el.modal.hidden = true;
        if (no <= DL) this.openStageAt(this.diff, no);
        else this.closeStage();
      } else if (act === 'nextdiff') {
        var next = DIFF_ORDER[DIFF_ORDER.indexOf(this.diff) + 1];
        this.el.modal.hidden = true;
        if (next) this.openStageAt(next, 1);
        else this.closeStage();
      } else if (act === 'retry') {
        this.el.modal.hidden = true;
        this.openStageAt(this.diff, this.stage.no);
      } else if (act === 'list') {
        this.closeStage();
      } else if (act === 'resume') {
        this.el.modal.hidden = true;
        if (Engine.state === Engine.STATE.PAUSED) Engine.unlock();
        Audio.duck(false);
        this.renderTools();
      } else if (act === 'undo') {
        if (Engine.doUndo()) {
          this.cancelPending();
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
        if (self.fxAnims.length || (self._wasDirty && !self.el.screenGame.hidden)) {
          var ctx = self.fx;
          if (ctx.getTransform) {
            var mm = ctx.getTransform();
            if (mm.a !== self.dpr || mm.d !== self.dpr) ctx.setTransform(self.dpr, 0, 0, self.dpr, 0, 0);
          }
          ctx.clearRect(0, 0, self.fxW || global.innerWidth, self.fxH || global.innerHeight);
          var keep = [];
          for (var i = 0; i < self.fxAnims.length; i++) {
            var a = self.fxAnims[i];
            var p = Math.min(1, (now - a.t0) / a.dur);
            try { a.draw(p, ctx, now); } catch (e) {}
            if (p < 1) keep.push(a);
            else if (a.done) a.done();
          }
          self.fxAnims = keep;
          self._wasDirty = true;
        } else if (self._wasDirty) {
          self.fx.clearRect(0, 0, self.fxW || global.innerWidth, self.fxH || global.innerHeight);
          self._wasDirty = false;
        }
        var hintOn = Engine.hintTileId != null && now < self.hintUntil;
        if (hintOn && !self.el.screenGame.hidden) self.renderBoard(now);
        else if (!hintOn && self.wasHinting) { self.wasHinting = false; self.renderBoard(now); }
        if (hintOn) self.wasHinting = true;
        if (now - (self._lastWatch || 0) > 700) {
          self._lastWatch = now;
          self.watchLayout();
        }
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

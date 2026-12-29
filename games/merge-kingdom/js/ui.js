/* =====================================================================
   MERGE KINGDOM — 화면
   ---------------------------------------------------------------
   하단 내비게이션 5개(왕국·지도·도감·퀘스트·설정)와 머지 보드.
   보드는 Canvas, 나머지 패널은 DOM. 입력은 Pointer 이벤트로 통일해
   터치와 마우스가 같게 동작한다.
   ===================================================================== */
(function (global) {
  'use strict';

  var D = global.MK.Data;
  var E = global.MK.Engine;
  var Art = global.MK.Art;
  var A = global.MK.Audio;
  var Store = global.MK.Store;

  var UI = {
    tab: 'kingdom',
    sel: -1,
    cell: 46,
    ox: 0, oy: 0, bw: 0, bh: 0,
    dpr: 1,
    drag: null,
    particles: [],
    floaters: [],
    pulses: {},
    mapNodes: [],
    lastSave: 0,
    dirty: false,
    hintShown: false,
    fade: null
  };

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  function fmt(n) {
    n = Math.round(n || 0);
    if (n >= 1000000) return (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1) + 'M';
    if (n >= 10000) return (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k';
    return String(n);
  }
  function mmss(ms) {
    ms = Math.max(0, ms);
    var s = Math.ceil(ms / 1000);
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ==================================================================
     시작
     ================================================================== */
  UI.boot = function () {
    var settings = Store.settings();
    UI.settings = settings;

    Store.load().then(function (save) {
      if (save) {
        E.restore(save);
      } else {
        E.set(E.newState());
      }
      UI.start();
    }).catch(function () {
      E.set(E.newState());
      UI.start();
    });
  };

  UI.start = function () {
    var boot = $('#boot');
    if (boot) {
      boot.classList.add('out');
      setTimeout(function () { boot.remove(); }, 420);
    }
    // 소리 설정 반영
    A.muted = !!UI.settings.muted;
    A.musicOn = UI.settings.music !== false;

    bindEvents();
    layout();
    renderAll();
    UI.loop();
    setInterval(UI.tickUI, 250);
    Store.persist();
    if (!E.state.stats.merges && !E.state.stats.produced) {
      setTimeout(function () { showHint(true); }, 700);
    }
    saveSoon(1400);
    if (!E.state.lastSaveNotice) { /* 첫 방문: 아무것도 하지 않음 */ }
  };

  /* ==================================================================
     레이아웃
     ================================================================== */
  function layout() {
    var wrap = $('#boardWrap');
    if (!wrap) return;
    var w = wrap.clientWidth, h = wrap.clientHeight;
    var pad = 14;
    var cell = Math.floor(Math.min((w - pad * 2) / D.COLS, (h - pad * 2) / D.ROWS));
    cell = Math.max(28, cell);
    UI.dpr = Math.min(global.devicePixelRatio || 1, 3);
    var cv = $('#board');
    UI.cell = cell;
    UI.bw = cell * D.COLS;
    UI.bh = cell * D.ROWS;
    UI.ox = Math.round((w - UI.bw) / 2);
    UI.oy = Math.round((h - UI.bh) / 2);
    cv.style.width = w + 'px';
    cv.style.height = h + 'px';
    cv.width = Math.round(w * UI.dpr);
    cv.height = Math.round(h * UI.dpr);
    UI.vw = w;
    UI.vh = h;
    UI.needsDraw = true;

    var map = $('#mapCanvas');
    if (map && map.parentNode) {
      var mw = map.parentNode.clientWidth;
      var mh = Math.max(210, Math.min(300, mw * 0.72));
      map.style.width = mw + 'px';
      map.style.height = mh + 'px';
      map.width = Math.round(mw * UI.dpr);
      map.height = Math.round(mh * UI.dpr);
      UI.mapW = mw; UI.mapH = mh;
    }
  }
  UI.layout = layout;

  function boardPos(cell) {
    return {
      x: UI.ox + (cell % D.COLS) * UI.cell + UI.cell / 2,
      y: UI.oy + Math.floor(cell / D.COLS) * UI.cell + UI.cell / 2
    };
  }

  function hitCell(px, py) {
    var x = Math.floor((px - UI.ox) / UI.cell);
    var y = Math.floor((py - UI.oy) / UI.cell);
    if (x < 0 || y < 0 || x >= D.COLS || y >= D.ROWS) return -1;
    return y * D.COLS + x;
  }

  /* ==================================================================
     보드 그리기
     ================================================================== */
  function drawBoard(t) {
    var cv = $('#board');
    if (!cv) return;
    var ctx = cv.getContext('2d');
    var W = UI.vw, H = UI.vh;
    ctx.setTransform(UI.dpr, 0, 0, UI.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 보드 판
    var pad = 7;
    var plateX = UI.ox - pad, plateY = UI.oy - pad;
    var plateW = UI.bw + pad * 2, plateH = UI.bh + pad * 2;
    ctx.save();
    ctx.shadowColor = 'rgba(40,24,10,.42)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    Art.rr(ctx, plateX, plateY, plateW, plateH, 18);
    var g = ctx.createLinearGradient(0, plateY, 0, plateY + plateH);
    g.addColorStop(0, '#e6cba2');
    g.addColorStop(0.45, '#d8b98c');
    g.addColorStop(1, '#c5a273');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
    // 이중 액자
    Art.rr(ctx, plateX, plateY, plateW, plateH, 18);
    ctx.strokeStyle = 'rgba(92,62,32,.55)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    Art.rr(ctx, plateX + 3, plateY + 3, plateW - 6, plateH - 6, 15);
    ctx.strokeStyle = 'rgba(255,244,214,.55)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 칸
    for (var y = 0; y < D.ROWS; y++) {
      for (var x = 0; x < D.COLS; x++) {
        var cx = UI.ox + x * UI.cell, cy = UI.oy + y * UI.cell;
        var inset = UI.cell * 0.045;
        Art.rr(ctx, cx + inset, cy + inset, UI.cell - inset * 2, UI.cell - inset * 2, UI.cell * 0.18);
        ctx.fillStyle = (x + y) % 2 ? 'rgba(255,251,240,.66)' : 'rgba(255,251,240,.48)';
        ctx.fill();
        // 움푹 들어간 느낌
        ctx.save();
        ctx.clip();
        var ig = ctx.createLinearGradient(0, cy, 0, cy + UI.cell);
        ig.addColorStop(0, 'rgba(120,88,48,.16)');
        ig.addColorStop(0.22, 'rgba(120,88,48,0)');
        ig.addColorStop(0.86, 'rgba(255,255,255,0)');
        ig.addColorStop(1, 'rgba(255,255,255,.30)');
        ctx.fillStyle = ig;
        ctx.fillRect(cx, cy, UI.cell, UI.cell);
        ctx.restore();
        ctx.strokeStyle = 'rgba(120,88,48,.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // 드롭 대상 강조
    if (UI.drag && UI.drag.active) {
      var tc = hitCell(UI.drag.x, UI.drag.y);
      if (tc >= 0 && tc !== UI.drag.from) {
        var ok = !E.state.board[tc] || (E.state.board[tc] && E.state.board[tc].id === UI.drag.id);
        var p = boardPos(tc);
        ctx.save();
        Art.rr(ctx, p.x - UI.cell / 2 + 2, p.y - UI.cell / 2 + 2, UI.cell - 4, UI.cell - 4, UI.cell * 0.2);
        ctx.fillStyle = ok ? 'rgba(255,214,102,.30)' : 'rgba(200,80,60,.18)';
        ctx.fill();
        ctx.strokeStyle = ok ? 'rgba(214,160,50,.95)' : 'rgba(180,70,50,.9)';
        ctx.lineWidth = 2.4;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 아이템
    var nowP = performance.now();
    var nowD = Date.now();
    for (var i = 0; i < D.CELLS; i++) {
      var it = E.state.board[i];
      if (!it) continue;
      if (UI.drag && UI.drag.active && UI.drag.from === i) continue;
      var p2 = boardPos(i);
      var size = UI.cell - 3;
      var age = nowD - (it.born || 0);
      var scale = 1;
      if (age >= 0 && age < 280) {
        var k = age / 280;
        // easeOutBack — 톡 튀어나오는 느낌
        scale = 0.55 + 0.45 * (1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2));
      }
      scale = Math.max(0.45, Math.min(1.16, scale));
      ctx.save();
      ctx.translate(p2.x, p2.y);
      ctx.scale(scale, scale);
      Art.drawTile(ctx, it.id, -size / 2, -size / 2, size, {
        selected: UI.sel === i,
        bob: UI.sel === i ? nowP / 420 : 0
      });
      ctx.restore();
    }

    // 선택 표시 링
    if (UI.sel >= 0 && !(UI.drag && UI.drag.active)) {
      var sp = boardPos(UI.sel);
      ctx.save();
      var pulse = 1 + Math.sin(nowP / 260) * 0.03;
      ctx.translate(sp.x, sp.y);
      ctx.scale(pulse, pulse);
      Art.rr(ctx, -UI.cell / 2 + 1, -UI.cell / 2 + 1, UI.cell - 2, UI.cell - 2, UI.cell * 0.22);
      ctx.strokeStyle = 'rgba(255,211,92,.95)';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.restore();
    }

    // 파티클
    drawParticles(ctx, t);

    // 드래그 중인 아이템
    if (UI.drag && UI.drag.active) {
      ctx.save();
      ctx.globalAlpha = 0.96;
      ctx.translate(UI.drag.x, UI.drag.y - UI.cell * 0.12);
      ctx.scale(1.08, 1.08);
      ctx.shadowColor = 'rgba(30,18,6,.45)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      Art.drawTile(ctx, UI.drag.id, -UI.cell / 2, -UI.cell / 2, UI.cell, { shadow: false });
      ctx.restore();
    }
  }

  function drawParticles(ctx, t) {
    var now = performance.now();
    // 링
    UI.particles = UI.particles.filter(function (p) {
      p.age += 16;
      return p.age < p.life;
    });
    UI.particles.forEach(function (p) {
      var k = p.age / p.life;
      ctx.save();
      if (p.type === 'spark') {
        var x = p.x + p.vx * p.age / 16;
        var y = p.y + p.vy * p.age / 16 + 0.5 * 0.02 * Math.pow(p.age / 16, 2);
        ctx.globalAlpha = (1 - k) * 0.95;
        ctx.fillStyle = p.color;
        var s = p.size * (1 - k * 0.55);
        ctx.beginPath();
        ctx.moveTo(x, y - s);
        ctx.quadraticCurveTo(x + s * 0.2, y - s * 0.2, x + s, y);
        ctx.quadraticCurveTo(x + s * 0.2, y + s * 0.2, x, y + s);
        ctx.quadraticCurveTo(x - s * 0.2, y + s * 0.2, x - s, y);
        ctx.quadraticCurveTo(x - s * 0.2, y - s * 0.2, x, y - s);
        ctx.fill();
      } else if (p.type === 'ring') {
        ctx.globalAlpha = (1 - k) * 0.55;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5 * (1 - k) + 0.5;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r0 + (p.r1 - p.r0) * k, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    });

    // 떠오르는 글자
    UI.floaters = UI.floaters.filter(function (f) {
      f.age += 16;
      return f.age < f.life;
    });
    UI.floaters.forEach(function (f) {
      var k = f.age / f.life;
      ctx.save();
      ctx.globalAlpha = 1 - Math.pow(k, 2.2);
      ctx.font = '800 ' + (UI.cell * 0.34).toFixed(1) + 'px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(48,30,12,.55)';
      ctx.strokeText(f.text, f.x, f.y - k * UI.cell * 0.9);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - k * UI.cell * 0.9);
      ctx.restore();
    });
  }

  function burst(cell, chain, tier) {
    var p = boardPos(cell);
    var c = D.CHAINS[chain] || { tint: '#f0c14b' };
    var n = tier >= 5 ? 26 : 16;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
      var sp = 0.6 + Math.random() * 2.4;
      UI.particles.push({
        type: 'spark', x: p.x, y: p.y,
        vx: Math.cos(a) * sp * 1.6, vy: Math.sin(a) * sp * 1.6 - 1.2,
        age: 0, life: 520 + Math.random() * 380,
        size: UI.cell * (0.06 + Math.random() * 0.08),
        color: Math.random() < 0.5 ? '#fff6d8' : c.pale
      });
    }
    UI.particles.push({
      type: 'ring', x: p.x, y: p.y, r0: UI.cell * 0.2, r1: UI.cell * 0.85,
      age: 0, life: 460, color: c.tint
    });
    if (tier >= 5) {
      UI.particles.push({
        type: 'ring', x: p.x, y: p.y, r0: UI.cell * 0.1, r1: UI.cell * 1.15,
        age: 0, life: 640, color: '#ffe9a8'
      });
    }
  }

  function floatText(cell, text, color) {
    var p = boardPos(cell);
    UI.floaters.push({ x: p.x, y: p.y - UI.cell * 0.2, text: text, color: color || '#fff6d8', age: 0, life: 900 });
  }

  UI.loop = function () {
    var raf = global.requestAnimationFrame;
    var last = 0;
    function step(ts) {
      if (UI.tab === 'kingdom') {
        // 움직임이 있을 때만 그린다 (60fps 유지 + 발열·배터리 절약)
        var busy = UI.drag || UI.sel >= 0 || UI.particles.length || UI.floaters.length || UI.needsDraw;
        var fresh = false;
        if (!busy) {
          var nowD = Date.now();
          for (var i = 0; i < D.CELLS; i++) {
            var it = E.state.board[i];
            if (it && nowD - (it.born || 0) < 420) { fresh = true; break; }
          }
        }
        if (busy || fresh || !last || ts - last > 1000) {
          drawBoard(0);
          UI.needsDraw = false;
          last = ts;
        }
      }
      raf(step);
    }
    raf(step);
  };

  /* ==================================================================
     입력
     ================================================================== */
  function bindEvents() {
    var cv = $('#board');

    cv.addEventListener('pointerdown', function (e) {
      A.init();
      var r = cv.getBoundingClientRect();
      var px = e.clientX - r.left, py = e.clientY - r.top;
      var cell = hitCell(px, py);
      if (cell < 0) { UI.sel = -1; renderSelBar(); return; }
      var it = E.state.board[cell];
      cv.setPointerCapture(e.pointerId);
      if (it) {
        UI.drag = {
          from: cell, id: it.id, x: px, y: py, sx: px, sy: py,
          active: false, moved: false, t0: performance.now()
        };
        UI.dragTimer = setTimeout(function () {
          if (UI.drag && !UI.drag.active) {
            UI.drag = null;
            openItemSheet(it.id);
          }
        }, 620);
      } else {
        UI.drag = { from: cell, id: null, x: px, y: py, sx: px, sy: py, active: false, empty: true };
      }
      e.preventDefault();
    });

    cv.addEventListener('pointermove', function (e) {
      if (!UI.drag) return;
      var r = cv.getBoundingClientRect();
      var px = e.clientX - r.left, py = e.clientY - r.top;
      UI.drag.x = px; UI.drag.y = py;
      var dx = px - UI.drag.sx, dy = py - UI.drag.sy;
      if (!UI.drag.active && Math.abs(dx) + Math.abs(dy) > 7 && UI.drag.id) {
        UI.drag.active = true;
        clearTimeout(UI.dragTimer);
        A.play('pick');
        if (navigator.vibrate) { try { navigator.vibrate(8); } catch (err) {} }
      }
      e.preventDefault();
    });

    function endDrag(e) {
      if (!UI.drag) return;
      clearTimeout(UI.dragTimer);
      var d = UI.drag;
      var r = cv.getBoundingClientRect();
      var px = (e.clientX || 0) - r.left, py = (e.clientY || 0) - r.top;
      UI.drag = null;
      if (d.active) {
        var to = hitCell(d.x, d.y);
        if (to >= 0) {
          var res = E.moveOrMerge(d.from, to);
          if (res.ok) {
            if (res.kind === 'merge2' || res.kind === 'merge3') {
              // 연출은 merge 이벤트가 맡는다
            } else if (res.kind === 'move') A.play('drop');
            else if (res.kind === 'swap') A.play('tap');
          }
        }
        return;
      }
      // 탭
      var cell = hitCell(px, py);
      if (cell < 0) { UI.sel = -1; renderSelBar(); return; }
      var it = E.state.board[cell];
      if (!it) {
        if (UI.sel >= 0) {
          var mv = E.moveOrMerge(UI.sel, cell);
          if (mv.ok && mv.kind === 'move') A.play('drop');
          UI.sel = -1;
          renderSelBar();
        }
        return;
      }
      if (UI.sel === cell) { UI.sel = -1; renderSelBar(); A.play('tap'); return; }
      if (UI.sel >= 0 && E.state.board[UI.sel] && E.state.board[UI.sel].id === it.id) {
        var mg = E.moveOrMerge(UI.sel, cell);
        UI.sel = -1;
        renderSelBar();
        if (!mg.ok) A.play('error');
        return;
      }
      UI.sel = cell;
      renderSelBar();
      A.play('tap');
    }

    cv.addEventListener('pointerup', endDrag);
    cv.addEventListener('pointercancel', function () { clearTimeout(UI.dragTimer); UI.drag = null; });

    // 내비게이션
    $$('.tabbar button').forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-tab');
        if (t === 'settings') { openSettings(); return; }
        showTab(t);
      });
    });

    $('#btnSettings').addEventListener('click', openSettings);
    $('#btnStorage').addEventListener('click', openStorageSheet);
    $('#btnShop').addEventListener('click', openShopSheet);
    $('#resEnergy').addEventListener('click', openEnergySheet);
    $('#resGold').addEventListener('click', openShopSheet);
    $('#resGem').addEventListener('click', openEnergySheet);

    // 생산기
    $('#prodStrip').addEventListener('click', function (e) {
      var b = e.target.closest('[data-pid]');
      if (!b) return;
      A.init();
      showHint(false);
      var res = E.produce(b.getAttribute('data-pid'));
      if (!res.ok) {
        if (res.reason === 'energy') {
          A.play('error');
          toast('에너지가 부족해요 · 생산에 ' + (res.def ? res.def.energy : 3) + ' 필요');
          if (E.state.gems > 0) setTimeout(openEnergySheet, 260);
        } else if (res.reason === 'charge') {
          A.play('error');
          toast('아직 생산 중이에요 · ' + mmss(E.chargeLeft(b.getAttribute('data-pid'))));
        } else if (res.reason === 'full') {
          A.play('error');
          toast('보드가 가득 찼어요 · 합치거나 판매하세요');
        } else {
          A.play('error');
        }
        return;
      }
      A.play('spawn');
      var last = res.placed[res.placed.length - 1];
      if (last) floatText(last.cell, D.ITEMS[last.id].name, '#fff3cf');
      renderDock();
      saveSoon();
    });

    // 퀘스트 받기
    $('#questLine').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act="claim"]');
      if (b) { claimQuest(); return; }
      if (e.target.closest('[data-act="quest-open"]')) showTab('quest');
    });

    // 선택 액션 바
    $('#selBar').addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]');
      if (!b) return;
      var act = b.getAttribute('data-act');
      if (act === 'sel-clear') { UI.sel = -1; renderSelBar(); }
      if (act === 'sel-store') {
        var r = E.storeItem(UI.sel);
        if (r.ok) { toast('보관함에 넣었어요'); A.play('drop'); UI.sel = -1; }
        else { toast('보관함이 가득 찼어요'); A.play('error'); }
        renderSelBar();
      }
      if (act === 'sel-sell') {
        var s = E.sell(UI.sel);
        if (s.ok) {
          var p = boardPos(UI.sel);
          floatText(UI.sel, '+' + s.gold + ' G', '#ffe9a0');
          A.play('coin');
          UI.sel = -1;
          renderHUD();
        }
        renderSelBar();
      }
      if (act === 'sel-info') {
        var id = E.state.board[UI.sel] && E.state.board[UI.sel].id;
        if (id) openItemSheet(id, true);
      }
    });

    // 지도
    $('#mapCanvas').addEventListener('click', function (e) {
      var r = this.getBoundingClientRect();
      var x = e.clientX - r.left, y = e.clientY - r.top;
      var hit = null;
      UI.mapNodes.forEach(function (n) {
        var d = Math.hypot(n.x - x, n.y - y);
        if (d < Math.max(30, UI.mapW * 0.105)) hit = n;
      });
      if (hit) openRegionSheet(hit.id);
    });

    $('#bldGrid').addEventListener('click', function (e) {
      var b = e.target.closest('[data-bld]');
      if (!b) return;
      openBuildSheet(b.getAttribute('data-bld'));
    });

    $('#btnJobs').addEventListener('click', openJobsSheet);

    // 도감 필터
    $('#dexFilters').addEventListener('click', function (e) {
      var b = e.target.closest('[data-chain]');
      if (!b) return;
      UI.dexChain = b.getAttribute('data-chain');
      renderDex();
    });

    $('#dexGrid').addEventListener('click', function (e) {
      var b = e.target.closest('[data-item]');
      if (!b) return;
      openItemSheet(b.getAttribute('data-item'));
    });

    // 시트 닫기
    $('#scrim').addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !$('#sheet').hidden) closeSheet();
    });
    $('#sheet').addEventListener('click', function (e) {
      if (e.target.closest('[data-close]')) { closeSheet(); return; }
      var act = e.target.closest('[data-act]');
      if (!act) return;
      handleSheetAction(act);
    });

    global.addEventListener('resize', function () { layout(); renderMap(); });
    global.addEventListener('orientationchange', function () {
      setTimeout(function () { layout(); renderMap(); }, 220);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        saveNow();
        A.hide();
      } else {
        A.show();
        E.tick();
        renderHUD(); renderDock();
      }
    });
    global.addEventListener('pagehide', saveNow);

    // 엔진 이벤트
    E.on('change', function (p) {
      UI.dirty = true;
      UI.needsDraw = true;
      renderHUD();
      if (p && p.reason === 'region') { renderMap(); renderDock(); }
      if (UI.tab === 'map') renderMapBuildings();
      if (UI.tab === 'dex') renderDex();
      if (UI.tab === 'quest') renderQuests();
      renderDock();
      saveSoon();
    });
    E.on('merge', function (p) {
      UI.needsDraw = true;
      p.made.forEach(function (m) {
        burst(m.cell, p.chain, p.tier);
        floatText(m.cell, D.ITEMS[m.id].name, '#fff3cf');
      });
      if (p.made[0]) burst(p.made[0].cell, p.chain, p.tier + 1);
      A.play('merge', { tier: p.tier });
      if (navigator.vibrate) { try { navigator.vibrate(p.count === 3 ? [12, 40, 18] : 14); } catch (e) {} }
      UI.sel = -1;
      renderSelBar();
    });
    E.on('level', function (p) {
      A.play('levelup');
      toast('왕국 레벨 ' + p.level + ' 달성!');
      renderMapBuildings();
      openLevelUpSheet(p);

      // 🏆 랭킹 (ranking.js) — merge-kingdom
      try {
        if (window.PlayRanking) {
          PlayRanking.result('merge-kingdom', p.level, { into: document.querySelector('#sheet .levelup-result') });
        }
      } catch (e) { /* 랭킹 실패는 게임을 막지 않는다 */ }
    });
    E.on('build', function (p) {
      A.play('build');
    });
    E.on('region', function () { A.play('region'); });
    E.on('quest', function (p) { A.play('quest'); });
    E.on('sell', function () { A.play('coin'); });
  }

  /* 왕국 레벨 달성 결과 시트 — 이번 기록을 도전장으로 바로 보낼 수 있다 */
  function openLevelUpSheet(p) {
    var s = E.state;
    if (!s) return;
    var chText = '머지 킹덤 왕국 레벨 ' + p.level + ' 달성! 골드 ' + fmt(s.gold) +
      ' · 합성 ' + s.stats.merges + '회 · 개방 지역 ' + s.regions.length +
      '곳. 내 왕국 이길 수 있어?';
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><span class="big-emoji">🏰</span></span>' +
        '<div><h3>왕국 레벨 ' + p.level + ' 달성!</h3><p>Merge Kingdom</p></div>' +
        '<button class="icon-close" data-close aria-label="닫기">✕</button>' +
      '</div>' +
      '<div class="levelup-result">' +
        '<p class="levelup-big"><b>' + p.level + '</b><span>왕국 레벨</span></p>' +
        '<div class="levelup-stats">' +
          '<div><b>' + fmt(s.gold) + '</b><span>골드</span></div>' +
          '<div><b>' + s.stats.merges + '회</b><span>합성</span></div>' +
          '<div><b>' + s.regions.length + '곳</b><span>개방 지역</span></div>' +
        '</div>' +
        '<button type="button" class="ph-challenge-btn" data-challenge="merge-kingdom" data-challenge-text="' + chText + '">' +
          '<span class="ph-ch-ico" aria-hidden="true">📣</span><span class="ph-ch-label">내 기록 도전장 공유하기</span>' +
        '</button>' +
      '</div>' +
      '<button class="primary" data-act="close-sheet">계속하기</button>';
    openSheet(html);
  }

  /* ==================================================================
     HUD
     ================================================================== */
  function renderHUD() {
    var s = E.state;
    if (!s) return;
    $('#lvlNum').textContent = s.level;
    var xp = E.xpToNext();
    var pct = Math.max(0, Math.min(100, (xp.cur / xp.need) * 100));
    $('#xpFill').style.width = pct.toFixed(1) + '%';
    $('#goldVal').textContent = fmt(s.gold);
    $('#energyVal').textContent = Math.floor(E.energy()) + '/' + D.BALANCE.energyMax;
    $('#gemVal').textContent = fmt(s.gems);
    var e = E.energy();
    var timerEl = $('#energyTimer');
    if (e >= D.BALANCE.energyMax) timerEl.textContent = '가득';
    else timerEl.textContent = mmss(E.energyIn());
    var fill = $('#energyFill');
    if (fill) fill.style.width = (e / D.BALANCE.energyMax * 100).toFixed(1) + '%';
  }

  /* ==================================================================
     생산기 · 퀘스트 (하단 독)
     ================================================================== */
  function renderDock() {
    var strip = $('#prodStrip');
    if (!strip) return;
    var s = E.state;
    var open = D.PRODUCERS.filter(function (p) { return E.isProducerOpen(s, p.id); });
    var html = open.map(function (p) {
      var st = s.producers[p.id] || { charges: 0, at: Date.now() };
      var energy = D.BALANCE.produceEnergy;
      var pips = '';
      for (var i = 0; i < p.max; i++) {
        pips += '<i class="' + (i < st.charges ? 'on' : '') + '"></i>';
      }
      return '' +
        '<button class="prod' + (st.charges > 0 ? '' : ' dry') + '" data-pid="' + p.id + '" aria-label="' + esc(p.name) + ' 생산">' +
          '<span class="prod-art"><canvas data-art="' + p.art + '" data-size="38"></canvas></span>' +
          '<span class="prod-name">' + esc(p.name) + '</span>' +
          '<span class="pips">' + pips + '</span>' +
          '<span class="prod-t" data-ptime="' + p.id + '">' + prodTimeText(p) + '</span>' +
          '<span class="prod-cost"><b>' + p.energy + '</b></span>' +
        '</button>';
    }).join('');
    strip.innerHTML = html;
    paintArts(strip);

    var sc = $('#storeCount');
    if (sc) sc.textContent = s.storage.length + '/' + E.storageCap();

    var q = E.quest();
    var line = $('#questLine');
    if (q.all) {
      line.innerHTML = '<div class="quest-done">모든 왕국 퀘스트를 마쳤어요! 🏆</div>';
    } else {
      var pct = Math.min(100, (q.cur / q.goal) * 100);
      var rew = rewardChips(q.def.reward);
      line.innerHTML = '' +
        '<button class="qmain" data-act="quest-open">' +
          '<span class="qtag">' + esc(q.def.type) + '</span>' +
          '<span class="qtext">' + esc(q.def.text) + '</span>' +
          '<span class="qprog">' + q.cur + '/' + q.goal + '</span>' +
          '<span class="qbar"><i style="width:' + pct + '%"></i></span>' +
        '</button>' +
        (q.ready
          ? '<button class="qclaim" data-act="claim">보상 받기</button>'
          : '<span class="qrew">' + rew + '</span>');
    }
    renderSelBar();
  }

  function rewardChips(r) {
    var out = [];
    if (r.gold) out.push('<i class="c-gold">' + fmt(r.gold) + '</i>');
    if (r.xp) out.push('<i class="c-xp">XP ' + fmt(r.xp) + '</i>');
    if (r.energy) out.push('<i class="c-en">+' + r.energy + '</i>');
    if (r.items) r.items.forEach(function (m) {
      out.push('<i class="c-item">' + esc(D.ITEMS[m.id].name) + '×' + m.n + '</i>');
    });
    return out.join('');
  }

  function prodTimeText(p) {
    var s = E.state;
    var st = s.producers[p.id];
    if (!st) return '';
    if (st.charges >= p.max) return '가득';
    var period = E.periodOf(p.id) * 1000;
    var left = period - ((Date.now() - st.at) % period);
    return mmss(left);
  }

  function renderSelBar() {
    var bar = $('#selBar');
    if (!bar) return;
    var it = UI.sel >= 0 ? E.state.board[UI.sel] : null;
    if (!it) { bar.hidden = true; bar.innerHTML = ''; return; }
    var def = D.ITEMS[it.id];
    var mult = E.state.buildings.market ? 1 + 0.1 * E.state.buildings.market : 1;
    var price = Math.max(1, Math.round(def.sell * mult));
    bar.hidden = false;
    bar.innerHTML = '' +
      '<div class="selname">' + esc(def.name) + ' <small>' + esc(D.CHAINS[def.chain].name) + ' ' + def.tier + '단계</small></div>' +
      '<div class="selacts">' +
        '<button data-act="sel-store">보관</button>' +
        '<button data-act="sel-sell">판매 <b>' + price + '</b></button>' +
        '<button data-act="sel-info">정보</button>' +
        '<button data-act="sel-clear" class="x">✕</button>' +
      '</div>';
  }

  /* 아이템 이름/정보에서 쓰는 그림 그리기 */
  function paintArts(root) {
    $$('canvas[data-art]', root).forEach(function (cv) {
      var size = parseInt(cv.getAttribute('data-size'), 10) || 40;
      var dpr = Math.min(global.devicePixelRatio || 1, 3);
      cv.width = Math.round(size * dpr);
      cv.height = Math.round(size * dpr);
      cv.style.width = size + 'px';
      cv.style.height = size + 'px';
      var ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      Art.drawIcon(ctx, cv.getAttribute('data-art'), 0, 0, size);
    });
    $$('canvas[data-item]', root).forEach(function (cv) {
      var size = parseInt(cv.getAttribute('data-size'), 10) || 44;
      var dpr = Math.min(global.devicePixelRatio || 1, 3);
      cv.width = Math.round(size * dpr);
      cv.height = Math.round(size * dpr);
      cv.style.width = size + 'px';
      cv.style.height = size + 'px';
      var ctx = cv.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      Art.drawTile(ctx, cv.getAttribute('data-item'), 0, 0, size);
    });
  }
  UI.paintArts = paintArts;

  /* ==================================================================
     탭 전환
     ================================================================== */
  function showTab(name) {
    UI.tab = name;
    $$('.screen').forEach(function (el) { el.hidden = el.getAttribute('data-screen') !== name; });
    $$('.tabbar button').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-tab') === name);
    });
    if (name === 'kingdom') { layout(); renderDock(); UI.needsDraw = true; }
    if (name === 'map') { layout(); renderMap(); renderMapBuildings(); }
    if (name === 'dex') renderDex();
    if (name === 'quest') renderQuests();
    A.play('page');
    saveSoon();
  }
  UI.showTab = showTab;

  /* ==================================================================
     지도
     ================================================================== */
  function renderMap() {
    var cv = $('#mapCanvas');
    if (!cv || !cv.parentNode) return;
    if (!UI.mapW) layout();
    var W = UI.mapW, H = UI.mapH;
    var ctx = cv.getContext('2d');
    ctx.setTransform(UI.dpr, 0, 0, UI.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    var nodes = Art.mapNodes(W, H);
    nodes.forEach(function (n) {
      n.open = E.state.regions.indexOf(n.id) >= 0;
    });
    UI.mapNodes = nodes;
    Art.drawMap(ctx, W, H, E.state, performance.now());
    // 잠긴 지역 위에 어둡게
    nodes.forEach(function (n) {
      if (n.open) return;
      var r = Math.max(26, W * 0.085);
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#3a2a18';
      ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });
  }

  function effectText(b, lv) {
    var s = E.state;
    if (!lv) return b.effect;
    if (b.id === 'keep') return '모든 생산 +' + (4 * (lv - 1)) + '%';
    if (b.id === 'house') return '주민 ' + E.residents() + '명';
    if (b.id === 'market') return '판매가 +' + (10 * lv) + '%';
    if (b.id === 'warehouse') return '보관함 ' + E.storageCap() + '칸';
    if (b.id === 'lab') return '합성 경험치 +' + Math.round(10 * lv) + '%';
    if (b.id === 'wall') return '지역 해금 조건';
    var BONUS_CHAIN = { farm: 'food', sawmill: 'wood', quarry: 'stone', mine: 'mineral',
      smithy: 'mineral', tower: 'magic' };
    var ck = BONUS_CHAIN[b.id];
    if (ck) return D.CHAINS[ck].name + ' 생산 +' + Math.round(E.chainBonus(ck) * 100) + '%';
    return b.effectPer;
  }

  function renderMapBuildings() {
    var grid = $('#bldGrid');
    if (!grid) return;
    var s = E.state;
    var built = Object.keys(s.buildings).length;
    $('#bldCount').textContent = built + '/' + D.BUILDINGS.length;
    $('#bldCount').setAttribute('data-built', built);
    var regionName = function (id) {
      var r = D.REGIONS.filter(function (x) { return x.id === id; })[0];
      return r ? r.name : '';
    };
    grid.innerHTML = D.BUILDINGS.map(function (b) {
      var lv = s.buildings[b.id] || 0;
      var open = s.regions.indexOf(b.region) >= 0;
      var locked = s.level < b.req;
      var cls = 'bcard' + (lv ? ' built' : '') + (!open || locked ? ' locked' : '');
      var sub = lv ? 'Lv.' + lv + ' · ' + effectText(b, lv) : (locked ? '왕국 Lv.' + b.req + ' 해금' : b.effect);
      return '' +
        '<button class="' + cls + '" data-bld="' + b.id + '">' +
          '<span class="bicon"><canvas data-art="' + b.art + '" data-size="46"></canvas></span>' +
          '<span class="bmeta"><b>' + esc(b.name) + '</b><small>' + esc(sub) + '</small></span>' +
          (lv ? '<span class="blv">' + lv + '</span>' : '') +
        '</button>';
    }).join('');
    paintArts(grid);
    var res = E.residents();
    $('#btnJobs').innerHTML = '<span>주민 배치</span><b>' + res + '명</b>';
  }

  /* ==================================================================
     도감
     ================================================================== */
  function renderDex() {
    var wrap = $('#dexGrid');
    if (!wrap) return;
    var s = E.state;
    var chain = UI.dexChain || 'all';
    var total = Object.keys(D.ITEMS).length;
    var found = Object.keys(s.discovered).filter(function (id) { return !!D.ITEMS[id]; }).length;
    $('#dexCount').textContent = found + '/' + total;

    var filters = [{ id: 'all', name: '전체' }].concat(D.CHAIN_LIST.map(function (c) {
      return { id: c, name: D.CHAINS[c].name };
    }));
    $('#dexFilters').innerHTML = filters.map(function (f) {
      return '<button data-chain="' + f.id + '" class="' + ((UI.dexChain || 'all') === f.id ? 'on' : '') + '">' + esc(f.name) + '</button>';
    }).join('');

    var chains = chain === 'all' ? D.CHAIN_LIST : [chain];
    var html = chains.map(function (ck) {
      var c = D.CHAINS[ck];
      var got = c.items.filter(function (id) { return s.discovered[id]; }).length;
      return '' +
        '<section class="dexsec">' +
          '<h3><i style="background:' + c.tint + '"></i>' + esc(c.name) + '<small>' + got + '/6</small></h3>' +
          '<div class="dexrow">' +
            c.items.map(function (id) {
              var it = D.ITEMS[id];
              var known = !!s.discovered[id];
              return '' +
                '<button class="dcell' + (known ? '' : ' unknown') + '" data-item="' + id + '">' +
                  (known
                    ? '<canvas data-item="' + id + '" data-size="52"></canvas>'
                    : '<span class="qmark">?</span>') +
                  '<span class="dname">' + (known ? esc(it.name) : '???') + '</span>' +
                '</button>';
            }).join('') +
          '</div>' +
        '</section>';
    }).join('');
    wrap.innerHTML = html;
    paintArts(wrap);
  }

  /* ==================================================================
     퀘스트 목록
     ================================================================== */
  function renderQuests() {
    var wrap = $('#questList');
    if (!wrap) return;
    var s = E.state;
    var cur = E.quest();
    var html = D.QUESTS.map(function (q, i) {
      var done = i < s.questIdx;
      var active = i === s.questIdx;
      var prog = done ? q.goal : active ? cur.cur : 0;
      var cls = done ? 'done' : active ? 'active' : 'future';
      return '' +
        '<li class="qitem ' + cls + '">' +
          '<span class="qno">' + (done ? '✓' : (i + 1)) + '</span>' +
          '<span class="qbody"><b>' + esc(q.text) + '</b>' +
            '<small>' + esc(q.type) + ' · ' + (done ? '완료' : prog + '/' + q.goal) + '</small>' +
            (active ? '<span class="qbar"><i style="width:' + Math.min(100, (prog / q.goal) * 100) + '%"></i></span>' : '') +
          '</span>' +
          '<span class="qrew2">' + rewardChips(q.reward) + '</span>' +
        '</li>';
    }).join('');
    wrap.innerHTML = html;
    var st = E.state.stats;
    $('#questStats').innerHTML =
      '<div><b>' + st.merges + '</b><span>합성</span></div>' +
      '<div><b>' + st.produced + '</b><span>생산</span></div>' +
      '<div><b>' + st.built + '</b><span>건설</span></div>' +
      '<div><b>' + s.stats.bestTier + '</b><span>최고 단계</span></div>';
  }

  /* ==================================================================
     시트(바텀시트)
     ================================================================== */
  function openSheet(html, opts) {
    opts = opts || {};
    var sheet = $('#sheet'), scrim = $('#scrim');
    sheet.innerHTML = '<div class="sheet-handle"></div>' + html;
    sheet.hidden = false;
    scrim.hidden = false;
    requestAnimationFrame(function () {
      sheet.classList.add('in');
      scrim.classList.add('in');
    });
    sheet.classList.toggle('tall', !!opts.tall);
    paintArts(sheet);
  }
  function closeSheet() {
    var sheet = $('#sheet'), scrim = $('#scrim');
    sheet.classList.remove('in');
    scrim.classList.remove('in');
    setTimeout(function () {
      sheet.hidden = true; scrim.hidden = true; sheet.innerHTML = '';
    }, 220);
  }
  UI.closeSheet = closeSheet;

  function costRow(cost, mats) {
    var s = E.state;
    var goldOk = s.gold >= cost.gold;
    var out = '<div class="costrow">' +
      '<span class="cost gold ' + (goldOk ? 'ok' : 'no') + '">' +
        '<i class="coin"></i>' + fmt(cost.gold) + '<small>/' + fmt(s.gold) + '</small></span>';
    (cost.mats || []).forEach(function (m) {
      var info = mats ? mats[m.id] : null;
      var have = info ? info.have : 0;
      var ok = have >= m.n;
      out += '<span class="cost mat ' + (ok ? 'ok' : 'no') + '">' +
        '<canvas data-item="' + m.id + '" data-size="22"></canvas>' +
        esc(D.ITEMS[m.id].name) + ' ' + (ok ? '×' + m.n : have + '/' + m.n) + '</span>';
    });
    out += '</div>';
    return out;
  }

  function openBuildSheet(id) {
    var b = E.buildingDef(id);
    if (!b) return;
    var s = E.state;
    var lv = s.buildings[id] || 0;
    var open = s.regions.indexOf(b.region) >= 0;
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><canvas data-art="' + b.art + '" data-size="62"></canvas></span>' +
        '<div><h3>' + esc(b.name) + (lv ? ' <span class="lvtag">Lv.' + lv + '</span>' : '') + '</h3>' +
        '<p>' + esc(b.effect) + '</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>';

    if (!open) {
      html += '<p class="note">' + esc(regionLabel(b.region)) + ' 지역을 먼저 개방해야 지을 수 있어요.</p>';
    } else if (!lv) {
      var cost = E.buildCost(id, 0);
      var mats = E.ownedMats(cost.mats);
      var chk = E.canBuild(id);
      html += '<p class="desc">' + esc(b.effect) + ' · 완공하면 <b>' + esc(b.effectPer) + '</b>' +
        (b.producer ? ' · <b>' + esc(producerName(b.producer)) + '</b> 생산기가 열립니다.' : '') + '</p>';
      if (s.level < b.req) {
        html += '<p class="note warn">왕국 Lv.' + b.req + ' 부터 지을 수 있어요 (현재 Lv.' + s.level + ')</p>';
      }
      html += costRow(cost, mats);
      html += '<button class="primary" data-act="do-build" data-id="' + id + '"' + (chk.ok ? '' : ' disabled') + '>' +
        (chk.ok ? '건설하기' : (chk.reason === 'gold' ? '골드가 부족해요' : chk.reason === 'mats' ? '재료가 부족해요' : '아직 지을 수 없어요')) +
        '</button>';
    } else {
      var up = E.canUpgrade(id);
      html += '<p class="desc">현재 Lv.' + lv + ' · <b>' + esc(effectText(b, lv)) + '</b>' +
        (lv >= 5 ? '' : ' <small>→ 다음 단계 ' + esc(b.effectPer) + '</small>') + '</p>';
      if (lv < D.BUILDING_UP.max) {
        var cost2 = up.cost || E.buildCost(id, lv);
        var mats2 = E.ownedMats(cost2.mats);
        html += costRow(cost2, mats2);
        html += '<button class="primary" data-act="do-upgrade" data-id="' + id + '"' + (up.ok ? '' : ' disabled') + '>' +
          (up.ok ? 'Lv.' + (lv + 1) + ' 업그레이드' : (up.reason === 'gold' ? '골드가 부족해요' : up.reason === 'mats' ? '재료가 부족해요' : '최대 단계예요')) +
          '</button>';
      } else {
        html += '<p class="note">최고 단계(Lv.5)예요. 이 건물은 더 올릴 수 없어요.</p>';
      }
    }
    openSheet(html);
  }

  function producerName(pid) {
    var p = D.PRODUCERS.filter(function (x) { return x.id === pid; })[0];
    return p ? p.name : pid;
  }
  function chainName(ck) { return D.CHAINS[ck].name; }

  function regionLabel(id) {
    var r = D.REGIONS.filter(function (x) { return x.id === id; })[0];
    return r ? r.name : id;
  }

  function openRegionSheet(id) {
    var def = D.REGIONS.filter(function (r) { return r.id === id; })[0];
    if (!def) return;
    var s = E.state;
    var unlocked = s.regions.indexOf(id) >= 0;
    var chk = E.canUnlockRegion(id);
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon big"><canvas data-art="' + def.art + '" data-size="62"></canvas></span>' +
        '<div><h3>' + esc(def.name) + '</h3><p>' + esc(def.theme) + ' · ' + esc(def.desc) + '</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>';
    if (unlocked) {
      html += '<p class="desc">이 지역은 이미 우리 왕국의 영토입니다. 생산 보너스 <b>+' +
        Math.round(def.bonus * 100) + '%</b>' + (def.producer ? ' · <b>' + esc(producerName(def.producer)) + '</b> 가동 중' : '') + '</p>';
      if (def.producer) {
        var pdef = D.PRODUCERS.filter(function (p) { return p.id === def.producer; })[0];
        html += '<p class="note">생산: ' + esc(D.ITEMS[pdef.item].name) + ' · ' + Math.round(pdef.period) + '초마다 1 · 최대 ' + pdef.max + '회</p>';
      }
    } else {
      html += '<p class="desc">생산 보너스 <b>+' + Math.round(def.bonus * 100) + '%</b>' +
        (def.producer ? ' · 개방하면 <b>' + esc(producerName(def.producer)) + '</b> 생산기가 열립니다.' : '') + '</p>';
      html += '<div class="reqrow">' +
        '<span class="' + (s.level >= def.req ? 'ok' : 'no') + '">왕국 Lv.' + def.req + '</span>' +
        '<span class="' + (id === 'meadow' || s.buildings.wall ? 'ok' : 'no') + '">성벽 완공</span>' +
        '</div>';
      html += costRow({ gold: def.gold, mats: def.mats }, E.ownedMats(def.mats || []));
      html += '<button class="primary" data-act="do-region" data-id="' + id + '"' + (chk.ok ? '' : ' disabled') + '>' +
        (chk.ok ? '개방하기' : chk.reason === 'level' ? '왕국 레벨이 부족해요' : chk.reason === 'wall' ? '성벽이 필요해요' : chk.reason === 'gold' ? '골드가 부족해요' : '재료가 부족해요') +
        '</button>';
    }
    openSheet(html);
  }

  function openItemSheet(id, fromBoard) {
    var it = D.ITEMS[id];
    if (!it) return;
    var c = D.CHAINS[it.chain];
    var s = E.state;
    var known = !!s.discovered[id];
    var uses = [];
    if (it.mergeTo) uses.push('같은 아이템 2개 → <b>' + esc(D.ITEMS[it.mergeTo].name) + '</b>');
    D.BUILDINGS.forEach(function (b) {
      (b.mats || []).forEach(function (m) { if (m.id === id) uses.push(esc(b.name) + ' 건설 재료'); });
    });
    if (!uses.length) uses.push('상위 단계의 재료로 쓰입니다');
    var mult = s.buildings.market ? 1 + 0.1 * s.buildings.market : 1;
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><canvas data-item="' + id + '" data-size="62"></canvas></span>' +
        '<div><h3>' + (known ? esc(it.name) : '???') + '</h3>' +
        '<p>' + esc(c.name) + ' · ' + it.tier + '단계' + (it.tier === 6 ? ' · 전설' : '') + '</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>' +
      '<p class="desc">' + (known ? esc(it.lore) : '아직 발견하지 못한 아이템이에요. 합성으로 만나 보세요.') + '</p>' +
      '<ul class="uselist">' + uses.map(function (u) { return '<li>' + u + '</li>'; }).join('') + '</ul>' +
      '<p class="note">판매가 ' + Math.round(it.sell * mult) + ' G</p>';
    if (fromBoard) {
      html += '<button class="primary" data-act="close-sheet">닫기</button>';
    }
    openSheet(html);
  }

  function openJobsSheet() {
    var s = E.state;
    var assigned = E.jobsAssigned();
    var free = E.jobsFree();
    var total = E.residents();
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><span class="big-emoji">👥</span></span>' +
        '<div><h3>주민 배치</h3><p>남은 주민 <b>' + free + '</b> / 전체 ' + total + '명</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>' +
      '<p class="desc">직업마다 해당 계보의 생산 속도가 빨라집니다. 주택을 올리면 주민이 늘어납니다.</p>' +
      '<ul class="joblist">' +
        D.JOBS.map(function (j) {
          return '<li>' +
            '<span class="jobname"><b>' + esc(j.name) + '</b><small>' + esc(chainName(j.chain)) + ' 생산 +' + Math.round(j.bonus * 100) + '%/명</small></span>' +
            '<span class="stepper">' +
              '<button data-act="job" data-id="' + j.id + '" data-d="-1">−</button>' +
              '<b>' + (assigned[j.id] || 0) + '</b>' +
              '<button data-act="job" data-id="' + j.id + '" data-d="1">+</button>' +
            '</span>' +
          '</li>';
        }).join('') +
      '</ul>';
    openSheet(html, { tall: true });
  }

  function openStorageSheet() {
    var s = E.state;
    var cap = E.storageCap();
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><span class="big-emoji">🧰</span></span>' +
        '<div><h3>보관함</h3><p>' + s.storage.length + ' / ' + cap + '칸 · 아이템을 눌러 보드로 꺼내세요</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>';
    if (!s.storage.length) {
      html += '<p class="note">보관함이 비어 있어요. 보드에서 아이템을 고르고 <b>보관</b>을 누르면 여기로 옮길 수 있습니다.</p>';
    } else {
      html += '<div class="storegrid">' + s.storage.map(function (id, i) {
        return '<button class="storecell" data-act="take-store" data-idx="' + i + '">' +
          '<canvas data-item="' + id + '" data-size="46"></canvas>' +
          '<span>' + esc(D.ITEMS[id].name) + '</span></button>';
      }).join('') + '</div>';
      html += '<p class="note">창고 건물을 올리면 보관 공간이 5칸씩 늘어납니다.</p>';
    }
    openSheet(html, { tall: true });
  }

  function openShopSheet() {
    var s = E.state;
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><span class="big-emoji">🏪</span></span>' +
        '<div><h3>왕국 장터</h3><p>기본 재료를 골드로 삽니다 · 보유 ' + fmt(s.gold) + ' G</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>' +
      '<p class="desc">재료가 말라 진행이 막혔을 때 쓰는 구제 창구예요. 생산기로 모으는 편이 훨씬 이득입니다.</p>' +
      '<div class="shopgrid">' +
      E.shopItems.map(function (row) {
        var it = D.ITEMS[row.id];
        var can = s.gold >= row.price;
        return '<button class="shopcell' + (can ? '' : ' off') + '" data-act="buy" data-id="' + row.id + '">' +
          '<canvas data-item="' + row.id + '" data-size="48"></canvas>' +
          '<span>' + esc(it.name) + '</span>' +
          '<b>' + row.price + ' G</b></button>';
      }).join('') + '</div>' +
      '<p class="note">같은 재료를 모아 위 단계로 올리면 건설 비용을 훨씬 싸게 채울 수 있어요.</p>';
    openSheet(html, { tall: true });
  }

  function openEnergySheet() {
    var s = E.state;
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><span class="big-emoji">⚡</span></span>' +
        '<div><h3>에너지 충전</h3><p>' + Math.floor(E.energy()) + ' / ' + D.BALANCE.energyMax + ' · 3분마다 1 회복</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>' +
      '<p class="desc">보석 ' + D.BALANCE.energyRefillGem + '개로 에너지 ' + D.BALANCE.energyRefillAmount + '을 채웁니다. 보석은 퀘스트 보상으로 모입니다.</p>' +
      '<button class="primary" data-act="do-refill"' + (s.gems >= D.BALANCE.energyRefillGem && E.energy() < D.BALANCE.energyMax ? '' : ' disabled') + '>' +
        '충전하기 <small>(보석 ' + D.BALANCE.energyRefillGem + ' · 보유 ' + s.gems + ')</small></button>' +
      '<p class="note">에너지가 없어도 3분마다 하나씩 저절로 회복됩니다. 결제나 광고는 없습니다.</p>';
    openSheet(html);
  }

  function openSettings() {
    var st = UI.settings;
    var s = E.state;
    var last = s.lastSavedAt ? new Date(s.lastSavedAt) : null;
    var html = '' +
      '<div class="sheet-head">' +
        '<span class="sheet-icon"><span class="big-emoji">⚙️</span></span>' +
        '<div><h3>설정</h3><p>Merge Kingdom</p></div>' +
        '<button class="icon-close" data-close>✕</button>' +
      '</div>' +
      '<ul class="setlist">' +
        '<li><span>효과음</span><button class="toggle ' + (st.muted ? '' : 'on') + '" data-act="toggle-sfx"><i></i></button></li>' +
        '<li><span>배경음</span><button class="toggle ' + (st.music ? 'on' : '') + '" data-act="toggle-music"><i></i></button></li>' +
      '</ul>' +
      '<h4 class="sethead">게임 방법</h4>' +
      '<ul class="helplist">' +
        '<li>생산기를 탭하면 에너지 3으로 자원 1개를 얻습니다.</li>' +
        '<li>같은 아이템 2개를 끌어다 놓으면 위 단계 1개가 됩니다.</li>' +
        '<li>같은 아이템이 나란히 3개 있으면 한 번에 합쳐 <b>2개</b>를 얻습니다.</li>' +
        '<li>아이템을 탭해 고르고 같은 아이템을 한 번 더 탭해도 합쳐집니다.</li>' +
        '<li>지도에서 건물을 세우면 생산기와 주민이 늘어납니다.</li>' +
      '</ul>' +
      '<div class="setinfo">' +
        '<p>왕국 Lv.' + s.level + ' · 골드 ' + fmt(s.gold) + ' · 합성 ' + s.stats.merges + '회</p>' +
        '<p>마지막 저장 ' + (last ? last.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '아직') + ' · 이 브라우저에만 저장됩니다</p>' +
      '</div>' +
      '<button class="ghost" data-act="ask-reset">왕국 새로 시작</button>' +
      '<p class="note">로그인 없이 브라우저에 자동 저장돼요. 저장 공간이 지워지지 않도록 허용을 요청합니다.</p>';
    openSheet(html, { tall: true });
  }

  function handleSheetAction(el) {
    var act = el.getAttribute('data-act');
    var id = el.getAttribute('data-id');
    if (act === 'buy') {
      var r = E.buy(id);
      if (r.ok) {
        A.play('coin');
        toast(D.ITEMS[id].name + ' 구입 · -' + r.price + ' G');
        openShopSheet();
      } else {
        A.play('error');
        toast(r.reason === 'gold' ? '골드가 부족해요' : '보드가 가득 찼어요');
      }
      return;
    }
    if (act === 'take-store') {
      var idx = parseInt(el.getAttribute('data-idx'), 10);
      var cell = E.freeCell();
      if (cell < 0) { A.play('error'); toast('보드가 가득 찼어요'); return; }
      var r = E.takeItem(idx, cell);
      if (r.ok) { A.play('drop'); closeSheet(); renderDock(); }
      return;
    }
    if (act === 'do-build') {
      var r = E.build(id);
      if (r.ok) {
        toast(r.def.name + ' 완공!');
        closeSheet();
        if (UI.tab === 'map') renderMapBuildings();
      } else {
        A.play('error');
        toast('지을 수 없어요');
      }
      return;
    }
    if (act === 'do-upgrade') {
      var u = E.upgrade(id);
      if (u.ok) {
        toast(u.def.name + ' Lv.' + u.level);
        closeSheet();
        if (UI.tab === 'map') renderMapBuildings();
      } else { A.play('error'); toast('업그레이드할 수 없어요'); }
      return;
    }
    if (act === 'do-region') {
      var rg = E.unlockRegion(id);
      if (rg.ok) {
        toast(rg.def.name + ' 개방!');
        closeSheet();
        renderMap(); renderMapBuildings();
      } else { A.play('error'); toast('아직 개방할 수 없어요'); }
      return;
    }
    if (act === 'do-refill') {
      var e = E.refillEnergy();
      if (e.ok) { A.play('energy'); toast('에너지 +' + D.BALANCE.energyRefillAmount); closeSheet(); renderHUD(); }
      else { A.play('error'); }
      return;
    }
    if (act === 'job') {
      E.assignJob(id, parseInt(el.getAttribute('data-d'), 10));
      openJobsSheet();
      return;
    }
    if (act === 'toggle-sfx') {
      UI.settings.muted = !UI.settings.muted;
      A.setMuted(UI.settings.muted);
      Store.saveSettings(UI.settings);
      openSettings();
      return;
    }
    if (act === 'toggle-music') {
      UI.settings.music = !UI.settings.music;
      A.setMusic(UI.settings.music);
      Store.saveSettings(UI.settings);
      openSettings();
      return;
    }
    if (act === 'ask-reset') {
      openSheet('' +
        '<div class="sheet-head"><div><h3>정말 새로 시작할까요?</h3><p>지금 왕국(레벨 ' + E.state.level + ')이 사라집니다.</p></div>' +
        '<button class="icon-close" data-close>✕</button></div>' +
        '<p class="desc">되돌릴 수 없어요. 저장된 진행이 모두 지워집니다.</p>' +
        '<button class="primary danger" data-act="do-reset">모두 지우고 새로 시작</button>' +
        '<button class="ghost" data-close>취소</button>');
      return;
    }
    if (act === 'do-reset') {
      Store.clear();
      E.set(E.newState());
      closeSheet();
      UI.sel = -1;
      renderAll();
      toast('새 왕국을 열었어요');
      saveNow();
      return;
    }
    if (act === 'close-sheet') { closeSheet(); return; }
  }

  /* ==================================================================
     토스트
     ================================================================== */
  var toastTimer = 0;
  function toast(msg) {
    var el = $('#toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, 1900);
  }
  UI.toast = toast;

  function showHint(on) {
    var el = $('#boardHint');
    if (!el) return;
    el.hidden = !on;
    if (on) {
      el.classList.add('show');
      setTimeout(function () { el.classList.remove('show'); }, 4200);
      setTimeout(function () { el.hidden = true; }, 4800);
    }
  }

  /* ==================================================================
     퀘스트 받기
     ================================================================== */
  function claimQuest() {
    var r = E.claimQuest();
    if (!r.ok) return;
    var rw = r.reward;
    var parts = [];
    if (rw.gold) parts.push('+' + rw.gold + ' G');
    if (rw.xp) parts.push('+' + rw.xp + ' XP');
    if (rw.energy) parts.push('+' + rw.energy + ' ⚡');
    toast('퀘스트 완료! ' + parts.join(' · '));
    (r.placed || []).forEach(function (p) {
      UI.particles.push({
        type: 'ring', x: boardPos(p.cell).x, y: boardPos(p.cell).y,
        r0: 4, r1: UI.cell * 0.7, age: 0, life: 520, color: '#ffe9a8'
      });
    });
    renderDock(); renderHUD();
    if (UI.tab === 'quest') renderQuests();
    if (UI.tab === 'map') renderMapBuildings();
  }

  /* ==================================================================
     자동 저장
     ================================================================== */
  var saveTimer = 0;
  function saveSoon(ms) {
    UI.dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, ms || 900);
  }
  function saveNow() {
    if (!E.state) return;
    var snap = E.snapshot();
    E.state.lastSavedAt = snap.lastSavedAt;
    Store.save(snap);
    UI.lastSave = Date.now();
    UI.dirty = false;
  }
  UI.saveNow = saveNow;

  function tickUI() {
    if (!E.state) return;
    E.tick();
    renderHUD();
    var s = E.state;
    D.PRODUCERS.forEach(function (p) {
      if (!E.isProducerOpen(s, p.id)) return;
      var el = $('[data-ptime="' + p.id + '"]');
      if (el) el.textContent = prodTimeText(p);
      var st = s.producers[p.id];
      if (st) {
        var card = el ? el.closest('.prod') : null;
        if (card) {
          card.classList.toggle('dry', st.charges <= 0);
          var pips = card.querySelectorAll('.pips i');
          for (var i = 0; i < pips.length; i++) pips[i].classList.toggle('on', i < st.charges);
        }
      }
    });
    // 퀘스트 진행 갱신
    var q = E.quest();
    var qel = $('#questLine');
    if (qel && !q.all) {
      var prog = qel.querySelector('.qprog');
      var bar = qel.querySelector('.qbar i');
      if (prog) prog.textContent = q.cur + '/' + q.goal;
      if (bar) bar.style.width = Math.min(100, (q.cur / q.goal) * 100) + '%';
      if (q.ready && !qel.querySelector('.qclaim')) renderDock();
    }
    // 주민 수가 바뀌었을 수 있으니 지도 탭일 때만 다시
    if (UI.tab === 'map' && Math.floor(Date.now() / 1000) % 5 === 0) renderMapBuildings();
    if (Date.now() - UI.lastSave > 12000 && UI.dirty) saveNow();
  }

  /* ==================================================================
     전체 렌더
     ================================================================== */
  function renderAll() {
    layout();
    renderHUD();
    renderDock();
    renderMap();
    renderMapBuildings();
    renderDex();
    renderQuests();
    showTab(UI.tab);
  }
  UI.renderAll = renderAll;

  global.MK.UI = UI;
})(window);

/* =====================================================================
   Play.hancum — 게임 페이지 '다음 게임' 추천 (공용)
   ---------------------------------------------------------------------
   게임 페이지에 아래 두 줄만 넣으면 됩니다.
     <link rel="stylesheet" href="../../next-games.css?v=20270102a">
     <script src="../../next-games.js?v=20270102a" data-next="watermelon" defer></script>
   (matgo 처럼 /matgo/ 아래 페이지는 ../next-games.js)

   · 머리말의 [🏆 랭킹] 버튼 옆에 [🎮 다음 게임] 버튼을 끼워 넣습니다.
     (그 게임이 [data-pr-open] 버튼을 안 쓰면 오른쪽 위에 떠 있는 버튼으로 대신합니다.)
   · 누르면 '같은 장르 2종 + 지금 인기 1종'을 큰 카드 3장으로 보여 줍니다.
     거기서 바로 다른 게임으로 갈 수 있고, '전체 게임 보러 가기'도 함께 있습니다.
   · 게임 화면(390×844 스크롤 0)은 그대로 두고, 덮개(고정 레이어)로만 뜹니다.
   · 게임 목록은 대문과 같은 games.js(GAMES · FEATURED)를 그대로 읽어 씁니다.
   ===================================================================== */
(function () {
  'use strict';

  var me = (function () {
    try {
      var s = document.currentScript;
      if (!s) return '';
      return String(s.getAttribute('data-next') || '').trim().toLowerCase();
    } catch (e) { return ''; }
  })();
  if (!me) return;
  if (window.PHNext && window.PHNext.from === me) return;

  var GAMES_SRC = '/games.js?v=20270102b';
  var TINT = ['#fde8d7', '#e4f1dd', '#e2eefb', '#fbe6ee', '#efe6fa', '#fdf0cd', '#dbf2ef'];
  var baseIW = window.innerWidth;   // 버튼을 넣기 전 화면 폭 — 버튼 때문에 화면이 가로로 밀리는지 재는 기준

  var sheet = null, lastFocus = null, loading = false, built = false, waiting = [];

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /* ------------------------------------------------------------ 게임 목록 불러오기 */
  function withGames(cb) {
    if (typeof GAMES !== 'undefined') { cb(); return; }
    waiting.push(cb);
    if (loading) return;
    loading = true;
    var s = document.createElement('script');
    s.src = GAMES_SRC;
    s.async = true;
    s.onload = function () {
      loading = false;
      var q = waiting; waiting = [];
      for (var i = 0; i < q.length; i++) { try { q[i](); } catch (e) { /* 추천 실패는 게임을 막지 않는다 */ } }
    };
    s.onerror = function () { loading = false; waiting = []; };
    (document.head || document.documentElement).appendChild(s);
  }

  function absHref(g) {
    var h = String((g && g.href) || '');
    if (/^https?:/i.test(h)) return h;
    return '/' + h.replace(/^\.\//, '').replace(/^\/+/, '');
  }

  function liveList() {
    return GAMES.filter(function (g) { return g.status === 'live'; });
  }

  /* 같은 장르 2종 + 인기 1종 (모자라면 다른 게임으로 채워 3종) */
  function buildRecs() {
    var all = liveList();
    var mine = null, i;
    for (i = 0; i < all.length; i++) if (all[i].id === me) { mine = all[i]; break; }
    if (!mine) return [];

    var feat = (typeof FEATURED !== 'undefined' && FEATURED) ? FEATURED : [];
    var ordered = all.filter(function (g) { return g.id !== me; });
    ordered.sort(function (a, b) {
      var ia = feat.indexOf(a.id), ib = feat.indexOf(b.id);
      if (ia < 0) ia = 999; if (ib < 0) ib = 999;
      return ia - ib;
    });

    var myCats = mine.categories || [];
    var primary = myCats[0] || '';
    var same = ordered.filter(function (g) {
      return (g.categories || []).some(function (c) { return myCats.indexOf(c) >= 0; });
    });
    same.sort(function (a, b) {
      var pa = ((a.categories || [])[0] === primary) ? 0 : 1;
      var pb = ((b.categories || [])[0] === primary) ? 0 : 1;
      return pa - pb;
    });

    function has(list, id) {
      for (var k = 0; k < list.length; k++) if (list[k].g.id === id) return true;
      return false;
    }

    var picks = [];
    for (i = 0; i < same.length && picks.length < 2; i++) picks.push({ g: same[i], tag: '비슷한 장르' });

    // 인기 1종 — FEATURED 맨 앞에서 아직 안 고른 게임
    for (i = 0; i < feat.length; i++) {
      if (feat[i] === me || has(picks, feat[i])) continue;
      var hot = null;
      for (var j = 0; j < all.length; j++) if (all[j].id === feat[i]) { hot = all[j]; break; }
      if (hot) { picks.push({ g: hot, tag: '지금 인기' }); break; }
    }

    // 3종이 안 되면 나머지에서 마저 채운다
    for (i = 0; i < ordered.length && picks.length < 3; i++) {
      if (has(picks, ordered[i].id)) continue;
      picks.push({ g: ordered[i], tag: '다음 한 판' });
    }
    return picks.slice(0, 3);
  }

  /* ------------------------------------------------------------ 덮개 만들기 */
  function ensureSheet() {
    if (sheet) return sheet;
    var el = document.createElement('div');
    el.className = 'ng-sheet';
    el.id = 'ngSheet';
    el.hidden = true;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-labelledby', 'ngTitle');
    el.innerHTML =
      '<div class="ng-back" data-ng-close></div>' +
      '<div class="ng-panel" role="document">' +
        '<div class="ng-top">' +
          '<div>' +
            '<p class="ng-kicker">다음 게임</p>' +
            '<h2 class="ng-title" id="ngTitle">이거 끝냈으면, 다음 한 판</h2>' +
          '</div>' +
          '<button type="button" class="ng-close" data-ng-close aria-label="닫기">✕</button>' +
        '</div>' +
        '<ul class="ng-list" id="ngList"></ul>' +
        '<a class="ng-all" href="/">전체 게임 보러 가기 <span aria-hidden="true">→</span></a>' +
        '<p class="ng-note">로그인 없이 바로 · 진행 자동 저장</p>' +
      '</div>';
    document.body.appendChild(el);
    el.addEventListener('click', function (ev) {
      var t = ev.target && ev.target.closest ? ev.target.closest('[data-ng-close]') : null;
      if (t) closeSheet();
    });
    document.addEventListener('keydown', function (ev) {
      if ((ev.key === 'Escape' || ev.key === 'Esc') && el && !el.hidden) closeSheet();
    });
    sheet = el;
    return el;
  }

  function fillSheet() {
    if (built) return;
    var el = ensureSheet();
    var list = el.querySelector('#ngList');
    var recs = buildRecs();
    var allA = el.querySelector('.ng-all');
    if (allA) allA.innerHTML = '전체 게임 ' + liveList().length + '종 보러 가기 <span aria-hidden="true">→</span>';
    if (!recs.length) {
      list.innerHTML = '<li class="ng-card"><span class="ng-body"><b class="ng-name">추천 게임을 준비하고 있어요</b></span></li>';
      return;
    }
    list.innerHTML = recs.map(function (r, i) {
      var g = r.g;
      var href = absHref(g) + '?utm_source=portal&utm_medium=next&utm_campaign=' + encodeURIComponent(me) + '-next';
      var isHot = r.tag === '지금 인기';
      return '<li>' +
        '<a class="ng-card" href="' + esc(href) + '" data-ng-to="' + esc(g.id) + '">' +
          '<span class="ng-thumb" style="background:' + TINT[i % TINT.length] + '" aria-hidden="true">' + esc(g.emoji || '🎮') + '</span>' +
          '<span class="ng-body">' +
            '<span class="ng-tag' + (isHot ? ' is-hot' : '') + '">' + esc(r.tag) + '</span>' +
            '<b class="ng-name">' + esc(g.title) + '</b>' +
            '<small class="ng-hook">' + esc(g.hook || '') + '</small>' +
          '</span>' +
          '<span class="ng-go">플레이 ▶</span>' +
        '</a>' +
      '</li>';
    }).join('');
    built = true;
  }

  /* ------------------------------------------------------------ 열기 · 닫기 */
  function openSheet(trigger) {
    lastFocus = trigger || null;
    var el = ensureSheet();
    if (!built) {
      var list = el.querySelector('#ngList');
      if (list && !list.firstChild) list.innerHTML = '<li class="ng-card"><span class="ng-body"><b class="ng-name">추천 게임을 불러오는 중…</b></span></li>';
    }
    el.hidden = false;
    document.documentElement.classList.add('ng-lock');
    if (!built) withGames(function () { fillSheet(); });
    var c = el.querySelector('.ng-close');
    if (c && c.focus) { try { c.focus({ preventScroll: true }); } catch (e) {} }
  }

  function closeSheet() {
    if (!sheet) return;
    sheet.hidden = true;
    document.documentElement.classList.remove('ng-lock');
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }

  /* ------------------------------------------------------------ 머리말 버튼 끼워 넣기 */
  // 이 줄(row)에 버튼을 끼워 넣은 탓에 줄이 넘치거나 다른 것이 화면 밖으로 밀렸는지
  function squeezed(row, t) {
    if (!row || !row.getBoundingClientRect) return false;
    try { if (row.clientWidth > 0 && row.scrollWidth > row.clientWidth + 1) return true; } catch (e) {}
    var kids;
    try { kids = row.children; } catch (e) { return false; }
    for (var i = 0; kids && i < kids.length; i++) {
      var k = kids[i];
      if (k === t) continue;
      var r = k.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > window.innerWidth + 0.5 || r.left < -0.5) return true;
    }
    return false;
  }

  function fit(t) {
    if (!t || !t.parentNode || t.classList.contains('is-compact')) return;
    if (squeezed(t.parentNode, t)) t.classList.add('is-compact');   // 좁은 머리말 — 글자를 빼고 아이콘만
  }

  // 화면이 뒤늦게 보일 때(플레이 화면으로 전환 등) 자리를 다시 재서: 빡빡하면 아이콘만, 그래도 안 되면 이 머리말에서는 뺀다
  function settle(t) {
    if (!t || !t.parentNode) return;
    var row = t.parentNode;
    if (!squeezed(row, t)) return;
    if (!t.classList.contains('is-compact')) {
      t.classList.add('is-compact');
      void document.documentElement.offsetWidth;
      if (!squeezed(row, t)) return;
    }
    row.removeChild(t);
    addInlineBlock();
  }

  function triggerButton(label) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'ng-btn';
    b.setAttribute('aria-haspopup', 'dialog');
    b.setAttribute('aria-label', '다음 게임 추천 보기');
    b.title = '다음 게임 추천';
    b.innerHTML = '<span class="ng-btn-ico" aria-hidden="true">🎮</span><span class="ng-btn-label">' + (label || '다음 게임') + '</span>';
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      fit(b);
      openSheet(b);
    });
    return b;
  }

  function buildTrigger() { return triggerButton('다음 게임'); }

  /* 머리말이 너무 빡빡한 게임(맞고) — 버튼을 머리말에서 빼고, 홈 본문 끝에 '다음 게임' 블록으로 둔다 */
  function addInlineBlock() {
    if (document.querySelector('.ng-inline')) return;
    // 스크롤이 없는 한 화면짜리 게임(390×844 스크롤 0)에는 본문 끝 블록이 화면을 밀어내므로 넣지 않는다
    try {
      if (!(document.documentElement.scrollHeight > window.innerHeight + 8)) return;
    } catch (e) {}
    var cands = ['#screenHome .home-main', '.home-main', '#screenHome', '.home-screen', '.home', 'main', '#app'];
    var host = null;
    for (var i = 0; i < cands.length; i++) {
      var el = document.querySelector(cands[i]);
      if (el && el.getClientRects().length) { host = el; break; }
    }
    if (!host) return;
    var box = document.createElement('div');
    box.className = 'ng-inline';
    box.appendChild(triggerButton('다음 게임 추천 보기'));
    host.appendChild(box);
  }

  function widened() {
    try {
      return window.innerWidth > baseIW + 1 || document.documentElement.scrollWidth > baseIW + 1;
    } catch (e) { return false; }
  }

  // 버튼을 넣은 뒤: ① 줄이 빡빡하면 아이콘만으로 줄이고 ② 그래도 넘치면 원인 버튼만 머리말에서 빼서 본문 끝으로 옮긴다
  function rescueOverflow() {
    var btns = [].slice.call(document.querySelectorAll('.ng-btn'));
    btns.forEach(function (t) {
      if (!t.parentNode || t.classList.contains('is-compact')) return;
      if (squeezed(t.parentNode, t) || widened()) t.classList.add('is-compact');
    });
    void document.documentElement.offsetWidth;
    var removed = 0;
    btns.forEach(function (t) {
      if (!t.parentNode) return;
      var row = t.parentNode;
      if (!widened() && !squeezed(row, t)) return;
      t.style.display = 'none'; void document.documentElement.offsetWidth;
      if (!widened() && !squeezed(row, t)) { row.removeChild(t); removed++; }
      else t.style.display = '';
    });
    if (removed) addInlineBlock();
  }

  function watchFit(t) {
    if (typeof ResizeObserver !== 'function' || !t.parentNode) return;
    try {
      var ro = new ResizeObserver(function () { settle(t); });
      ro.observe(t.parentNode);
    } catch (e) {}
  }

  function attachTriggers() {
    var anchors = document.querySelectorAll('[data-pr-open]');
    var placed = 0;
    for (var i = 0; i < anchors.length; i++) {
      var a = anchors[i];
      var par = a.parentNode;
      if (!par) continue;
      if (a.closest && a.closest('.pr-inline')) continue;        // 결과 카드 안 랭킹 줄은 건너뛴다
      if (par.querySelector && par.querySelector(':scope > .ng-btn')) continue;   // 이미 넣음
      var t = buildTrigger();
      par.insertBefore(t, a);
      fit(t);
      watchFit(t);
      placed++;
    }
    if (!placed) {                                                // 머리말에 랭킹 버튼이 없는 게임 — 떠 있는 버튼
      var fab = buildTrigger();
      fab.classList.add('ng-fab');
      document.body.appendChild(fab);
    }
  }

  function init() {
    try { attachTriggers(); } catch (e) {}
    function afterLayout() {
      try { rescueOverflow(); } catch (e) {}
    }
    window.requestAnimationFrame(function () { window.requestAnimationFrame(afterLayout); });
    window.addEventListener('load', function () { setTimeout(afterLayout, 60); });
    // 한가할 때 게임 목록을 미리 읽어 추천 링크 3개를 문서 안에 준비해 둔다
    var pre = function () {
      withGames(function () { try { fillSheet(); } catch (e) {} });
    };
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(pre, { timeout: 2500 });
    else setTimeout(pre, 1200);
  }

  window.PHNext = { from: me, buildRecs: buildRecs, open: openSheet, close: closeSheet };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

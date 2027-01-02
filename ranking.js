/* =====================================================================
   Play.hancum — 공용 랭킹 (ranking.js)
   ---------------------------------------------------------------------
   로그인 없이 닉네임만으로 오르는 게임별 명예의 전당.
   서버: https://api.hancum.com/api/arcade
     GET  /scores?game_id=<id>&limit=10   이름당 최고 점수 TOP 10
     POST /scores                         { game_id, player_name, score }
     GET  /health                         상태 확인

   붙이는 법 (모든 게임 공통, 두 줄 + 버튼 하나)
     1) <link rel="stylesheet" href="../../ranking.css?v=20270101r1">
     2) <script src="../../ranking.js?v=20270101r1" data-game="<slug>" defer></script>
     3) 머리말에 <button type="button" class="pr-btn" data-pr-open>…🏆 랭킹…</button>

   게임 결과가 나오면 한 줄:
     PlayRanking.result('watermelon', score, { into: '#overCard' })

   자동 반영 (2026-12-30)
     · 닉네임(localStorage['playRankingName'])이 이미 저장돼 있으면 result() 즉시
       사용자가 '등록'을 누르지 않아도 서버 랭킹에 자동 제출한다(신기록·순위·참가자 수 갱신).
     · 결과 칸은 빨간 '등록' 대신 '랭킹 자동 반영 · N위 · 보기'로 바뀐다.
       · 같은 닉네임으로 이미 낸 기록보다 낮은 기록 → 제출하지 않고 '내 최고 기록 유지'
       · 서버 연결 실패 → 조용히 '재시도' 버튼만 보여 준다
       · 5초 중복 방지 응답 → 5.6초 뒤 한 번 더 조용히 시도
     · 닉네임이 없는 신규 사용자에게만 최초 1회 '닉네임 + 랭킹 등록' 흐름을 보여 준다.
     · 랭킹 모달에서는 언제든 '변경'으로 닉네임을 바꿀 수 있다.

   기록의 종류(kind)
     · score  : 점수가 높을수록 좋다 (수박·404·맞고·분식·마작·엇박자)
     · count  : 누적 개수가 많을수록 좋다 (도안·스테이지·승리·왕국 레벨)
     · time   : 시간이 짧을수록 좋다. 값은 '걸린 초'.
                서버는 높은 점수부터 정렬하므로 점수로 뒤집어 올린다.
                score = Math.max(1, 100000000 - Math.round(seconds))
                보여 줄 때는 다시 MM:SS 로 되돌린다.
     · tries  : 정답까지 걸린 시도 수 — 적을수록 좋다(한글 워들).
                score = Math.max(1, 1000 - 시도수) · 보여 줄 때는 'N번'
     · ms     : 평균 반응속도(밀리초) — 빠를수록 좋다(반응속도 테스트).
                score = Math.max(1, 1000000 - ms) · 보여 줄 때는 'Nms'

   · 게임 플레이는 절대 막지 않는다 — 서버가 안 되면 내 기기 최고 기록만 보여 준다.
   · 닉네임은 localStorage['playRankingName'] 에 기억한다(최대 16자, 자유).
   · 게임 id 는 ^[a-z0-9][a-z0-9-]{0,39}$ — 반드시 play- 접두, 밑줄 금지.
   ===================================================================== */
(function () {
  'use strict';

  var API = 'https://api.hancum.com/api/arcade';
  var TIME_BASE = 100000000;
  var TRIES_BASE = 1000;
  var MS_BASE = 1000000;
  var LIMIT = 10;
  var MAX_NAME = 16;
  var LS_NAME = 'playRankingName';
  var LS_LOCAL = 'playRankingLocal';
  var LS_COUNT = 'playRankingCount';
  var LS_BEST = 'playRankingBest';       // 게임별 · 현재 닉네임의 서버 반영 최고 기록 캐시
  var DUP_RETRY_MS = 5600;               // 서버 5초 중복 방지 뒤 한 번 더 조용히
  var DUP_RETRY_MAX = 2;

  /* ------------------------------------------------------------ 29종 목록 */
  var GAMES = [
    { slug: 'cross-stitch', id: 'play-cross-stitch', emoji: '🧵', title: '숫자 십자수', short: '십자수', metric: '완성한 도안 수', kind: 'count', unit: '도안', href: '/games/cross-stitch/' },
    { slug: 'gem-stitch', id: 'play-gem-stitch', emoji: '💎', title: '보석 십자수', short: '보석', metric: '완성한 도안 수', kind: 'count', unit: '도안', href: '/games/gem-stitch/' },
    { slug: 'runebreak', id: 'play-runebreak', emoji: '🪨', title: '룬브레이크', short: '룬브레이크', metric: '클리어한 스테이지 수', kind: 'count', unit: '스테이지', href: '/games/runebreak/' },
    { slug: 'merge-kingdom', id: 'play-merge-kingdom', emoji: '🏰', title: '머지 킹덤', short: '머지', metric: '왕국 레벨', kind: 'count', prefix: 'Lv.', unit: '', href: '/games/merge-kingdom/' },
    { slug: 'water-sort', id: 'play-water-sort', emoji: '💧', title: '컬러 워터 소트', short: '워터소트', metric: '클리어한 스테이지 수', kind: 'count', unit: '스테이지', href: '/games/water-sort/' },
    { slug: 'watermelon', id: 'play-watermelon', emoji: '🍉', title: '수박 합치기', short: '수박', metric: '최고 점수', kind: 'score', unit: '점', href: '/games/watermelon/' },
    { slug: 'arrow-puzzle', id: 'play-arrow-puzzle', emoji: '➡️', title: '화살표 퍼즐', short: '화살표', metric: '클리어한 스테이지 수', kind: 'count', unit: '스테이지', href: '/games/arrow-puzzle/' },
    { slug: 'tangle-untie', id: 'play-tangle-untie', emoji: '🧶', title: '꼬인 실 풀기', short: '꼬인실', metric: '클리어한 스테이지 수', kind: 'count', unit: '스테이지', href: '/games/tangle-untie/' },
    { slug: 'car-out', id: 'play-car-out', emoji: '🚗', title: '주차장 탈출', short: '주차장', metric: '클리어한 스테이지 수', kind: 'count', unit: '스테이지', href: '/games/car-out/' },
    { slug: 'screw-jam', id: 'play-screw-jam', emoji: '🔩', title: '나사 풀기', short: '나사', metric: '클리어한 스테이지 수', kind: 'count', unit: '스테이지', href: '/games/screw-jam/' },
    { slug: 'matgo', id: 'play-matgo', emoji: '🎴', title: '치매예방 한판 맞고', short: '맞고', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/matgo/' },
    { slug: 'bus-404', id: 'play-bus-404', emoji: '🚌', title: '404번 막차', short: '404', metric: '한 번 운행 최고 점수', kind: 'score', unit: '점', href: '/games/bus-404/' },
    { slug: 'chess', id: 'play-chess', emoji: '♟️', title: '체스', short: '체스', metric: 'AI 대전 승리 수', kind: 'count', unit: '승', href: '/games/chess/' },
    { slug: 'janggi', id: 'play-janggi', emoji: '將', title: '장기', short: '장기', metric: 'AI 대전 승리 수', kind: 'count', unit: '승', href: '/games/janggi/' },
    { slug: 'omok', id: 'play-omok', emoji: '⚫', title: '오목', short: '오목', metric: 'AI 대전 승리 수', kind: 'count', unit: '승', href: '/games/omok/' },
    { slug: 'bunsik-tycoon', id: 'play-bunsik-tycoon', emoji: '🍢', title: '골목 분식 푸드트럭', short: '분식', metric: '누적 매출', kind: 'score', unit: '원', href: '/games/bunsik-tycoon/' },
    { slug: 'sudoku', id: 'play-sudoku', emoji: '🧩', title: '스도쿠', short: '스도쿠', metric: '최단 완성 시간', kind: 'time', unit: '', href: '/games/sudoku/' },
    { slug: 'minesweeper', id: 'play-minesweeper', emoji: '💣', title: '지뢰찾기', short: '지뢰', metric: '최단 완성 시간', kind: 'time', unit: '', href: '/games/minesweeper/' },
    { slug: 'mahjong-solitaire', id: 'play-mahjong-solitaire', emoji: '🀄', title: '1인 마작 짝맞추기', short: '마작', metric: '최고 점수', kind: 'score', unit: '점', href: '/games/mahjong-solitaire/' },
    { slug: 'color-stroop', id: 'play-color-stroop', emoji: '🧠', title: '색깔·글자 엇박자', short: '엇박자', metric: '최고 점수', kind: 'score', unit: '점', href: '/games/color-stroop/' },
    { slug: 'jegi', id: 'play-jegi', emoji: '🎫', title: '골목 제기왕', short: '제기', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/games/jegi/' },
    { slug: 'game-2048', id: 'play-game-2048', emoji: '🔢', title: '2048', short: '2048', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/games/game-2048/' },
    { slug: 'k-wordle', id: 'play-k-wordle', emoji: '🔤', title: '한글 워들', short: '워들', metric: '정답까지 걸린 시도', kind: 'tries', unit: '', href: '/games/k-wordle/' },
    { slug: 'chosung-quiz', id: 'play-chosung-quiz', emoji: '📚', title: '초성퀴즈', short: '초성', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/games/chosung-quiz/' },
    { slug: 'reaction-test', id: 'play-reaction-test', emoji: '⚡', title: '반응속도 테스트', short: '반응속도', metric: '평균 반응속도', kind: 'ms', unit: '', href: '/games/reaction-test/' },
    { slug: 'number-baseball', id: 'play-number-baseball', emoji: '⚾', title: '숫자 야구', short: '숫자야구', metric: '정답을 맞힌 판 수', kind: 'count', unit: '판', href: '/games/number-baseball/' },
    { slug: 'brick-blast', id: 'play-brick-blast', emoji: '🧱', title: '벽돌깨기', short: '벽돌', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/games/brick-blast/' },
    { slug: 'tuho', id: 'play-tuho', emoji: '🏹', title: '한 발 투호', short: '투호', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/games/tuho/' },
    { slug: 'ppopgi', id: 'play-ppopgi', emoji: '🕹️', title: '문방구 뽑기방', short: '뽑기방', metric: '한 판 최고 점수', kind: 'score', unit: '점', href: '/games/ppopgi/' }
  ];
  var BY_SLUG = {};
  for (var gi = 0; gi < GAMES.length; gi++) BY_SLUG[GAMES[gi].slug] = GAMES[gi];

  /* ------------------------------------------------------------ 작은 도구 */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function make(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function mmss(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + pad2(s);
  }
  function fmtNum(n) { return String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }
  function lsGet(key) { try { return localStorage.getItem(key); } catch (e) { return null; } }
  function lsSet(key, val) { try { localStorage.setItem(key, val); } catch (e) { /* 저장 못해도 게임은 계속 */ } }
  function lsJson(key) {
    try { var v = JSON.parse(localStorage.getItem(key) || 'null'); return v && typeof v === 'object' ? v : {}; }
    catch (e) { return {}; }
  }
  function closestWith(el, attr) {
    var t = el;
    while (t && t !== document) {
      if (t.getAttribute && t.getAttribute(attr) !== null) return t;
      t = t.parentNode;
    }
    return null;
  }
  function closestId(el, id) {
    var t = el;
    while (t && t !== document) {
      if (t.id === id) return t;
      t = t.parentNode;
    }
    return null;
  }
  function resolveNode(x) {
    if (!x) return null;
    if (typeof x === 'string') { try { return document.querySelector(x); } catch (e) { return null; } }
    return x && x.nodeType === 1 ? x : null;
  }

  /* ------------------------------------------------------------ 점수 변환 */
  function bySlug(slug) { return BY_SLUG[slug] || null; }

  /* 게임이 준 값 → 서버에 올리는 0~1,000,000,000 정수 점수 */
  function scoreFromRaw(g, raw) {
    var n = Number(raw);
    if (!isFinite(n)) n = 0;
    if (g.kind === 'time') {
      var sec = Math.max(0, Math.round(n));
      return Math.max(1, TIME_BASE - sec);
    }
    if (g.kind === 'tries') {
      var tr = Math.max(1, Math.round(n));
      return Math.max(1, TRIES_BASE - tr);
    }
    if (g.kind === 'ms') {
      var ms = Math.max(1, Math.round(n));
      return Math.max(1, MS_BASE - ms);
    }
    n = Math.round(n);
    if (n < 0) n = 0;
    if (n > 1000000000) n = 1000000000;
    return n;
  }
  /* 서버 점수 → 게임 원래 값 (시간 게임이면 걸린 초) */
  function rawFromScore(g, score) {
    if (g.kind === 'time') return TIME_BASE - score;
    if (g.kind === 'tries') return TRIES_BASE - score;
    if (g.kind === 'ms') return MS_BASE - score;
    return score;
  }
  /* 사람이 읽는 기록 문구 */
  function fmtVal(g, score) {
    if (score === null || score === undefined || !isFinite(Number(score))) return '—';
    var v = Math.round(Number(score));
    if (g.kind === 'time') {
      var sec = TIME_BASE - v;
      if (sec < 0) sec = 0;
      return mmss(sec);
    }
    if (g.kind === 'tries') {
      var tr = TRIES_BASE - v;
      if (tr < 0) tr = 0;
      return tr + '번';
    }
    if (g.kind === 'ms') {
      var ms = MS_BASE - v;
      if (ms < 0) ms = 0;
      return fmtNum(ms) + 'ms';
    }
    return (g.prefix || '') + fmtNum(v) + (g.unit || '');
  }

  /* ------------------------------------------------------------ 내 기기 기록 */
  function localBest(slug) {
    var m = lsJson(LS_LOCAL);
    var v = m[slug];
    return (typeof v === 'number' && isFinite(v)) ? v : null;
  }
  function recordLocal(slug, score) {
    var m = lsJson(LS_LOCAL);
    if (typeof m[slug] !== 'number' || score > m[slug]) {
      m[slug] = score;
      lsSet(LS_LOCAL, JSON.stringify(m));
    }
  }
  /* 누적 개수형(체스·장기·오목 승리 수) — 한 판에 한 번만 오르게 token 으로 잠근다 */
  function bump(slug, token) {
    if (token && typeof token === 'object' && token.__prBump !== undefined) return token.__prBump;
    var m = lsJson(LS_COUNT);
    var n = (typeof m[slug] === 'number' ? m[slug] : 0) + 1;
    m[slug] = n;
    lsSet(LS_COUNT, JSON.stringify(m));
    if (token && typeof token === 'object') token.__prBump = n;
    return n;
  }

  /* ------------------------------------------------------------ 닉네임 */
  function getName() {
    var v = lsGet(LS_NAME) || '';
    return cleanName(v);
  }
  function cleanName(v) {
    return String(v || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);
  }
  function setName(v) {
    var n = cleanName(v);
    lsSet(LS_NAME, n);
    return n;
  }

  /* ------------------------------------------------------------ 서버 반영 최고 기록 캐시
     { [slug]: { name, score, rank, total, at } } — 현재 닉네임과 같을 때만 쓴다 */
  function readBest(slug) {
    var name = getName();
    if (!name) return null;
    var b = lsJson(LS_BEST)[slug];
    if (!b || b.name !== name || typeof b.score !== 'number' || !isFinite(b.score)) return null;
    return b;
  }
  function writeBest(slug, name, score, rank, total) {
    if (!name || !(score > 0)) return;
    var m = lsJson(LS_BEST);
    var cur = m[slug];
    var same = !!(cur && cur.name === name && typeof cur.score === 'number' && isFinite(cur.score));
    if (!same || score >= cur.score) {
      m[slug] = {
        name: name,
        score: same ? Math.max(cur.score, score) : score,
        rank: rank || (same ? cur.rank : 0) || 0,
        total: total || (same ? cur.total : 0) || 0,
        at: Date.now()
      };
    } else if (rank) {
      cur.rank = rank; cur.total = total || cur.total; cur.at = Date.now();
    }
    lsSet(LS_BEST, JSON.stringify(m));
  }

  /* ------------------------------------------------------------ 상태 */
  var SCRIPT = document.currentScript;
  var PAGE_SLUG = null;
  if (SCRIPT) {
    var ds = SCRIPT.getAttribute('data-game');
    if (ds && BY_SLUG[ds]) PAGE_SLUG = ds;
  }
  var IS_GAME = !!PAGE_SLUG;

  var state = {
    modal: null,
    open: false,
    slug: null,
    loading: false,
    error: false,
    entries: [],
    total: 0,
    seq: 0,
    busy: false,
    editing: false,     // 랭킹 모달에서 닉네임 '변경' 중
    pending: null,      // { slug, raw, score, at }
    submitted: {},      // slug -> { score, raw, name, status, auto, rank, total, duplicate, pbScore, kept, err }
    subSeq: {},         // slug -> 마지막 제출 순번 (늦게 온 응답 무시)
    autoTimers: {},     // slug -> 중복 방지 재시도 타이머
    msg: { text: '', kind: '' }
  };

  /* ------------------------------------------------------------ 서버 */
  function fetchJson(url, opts) {
    opts = opts || {};
    var timer = null, ctl = null;
    if (typeof AbortController === 'function') {
      ctl = new AbortController();
      opts.signal = ctl.signal;
      timer = setTimeout(function () { try { ctl.abort(); } catch (e) { /* 무시 */ } }, 8000);
    }
    return fetch(url, opts).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (txt) {
        var body = null;
        try { body = txt ? JSON.parse(txt) : null; } catch (e) { body = null; }
        if (!res.ok) {
          var err = new Error('http ' + res.status);
          err.status = res.status;
          err.body = body;
          throw err;
        }
        return body || {};
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw err;
    });
  }

  function pickList(body) {
    if (!body) return [];
    if (Array.isArray(body.scores)) return body.scores;
    if (Array.isArray(body.top)) return body.top;
    if (Array.isArray(body)) return body;
    return [];
  }
  function normEntries(arr) {
    var out = [];
    for (var i = 0; i < arr.length; i++) {
      var e = arr[i];
      if (!e || typeof e !== 'object') continue;
      var name = e.player_name !== undefined ? e.player_name
        : (e.name !== undefined ? e.name : (e.nickname !== undefined ? e.nickname : e.player));
      var score = e.score !== undefined ? e.score
        : (e.best_score !== undefined ? e.best_score : e.best);
      if (name === undefined || name === null || score === undefined || score === null) continue;
      var sc = Number(score);
      if (!isFinite(sc)) continue;
      out.push({ name: String(name), score: sc, rank: Number(e.rank) || (i + 1) });
    }
    return out;
  }
  function findMe(list, name) {
    var low = String(name || '').toLowerCase();
    for (var i = 0; i < list.length; i++) {
      if (list[i].name.toLowerCase() === low) return list[i];
    }
    return null;
  }

  function loadScores(slug) {
    var g = bySlug(slug);
    if (!g) return;
    var seq = ++state.seq;
    state.loading = true;
    state.error = false;
    state.entries = [];
    state.total = 0;
    renderList();
    renderHead();
    fetchJson(API + '/scores?game_id=' + encodeURIComponent(g.id) + '&limit=' + LIMIT, { headers: { Accept: 'application/json' } })
      .then(function (body) {
        if (seq !== state.seq) return;
        state.loading = false;
        state.error = false;
        state.entries = normEntries(pickList(body));
        state.total = Number(body && body.total) || 0;
        renderList();
        renderHead();
      }, function () {
        if (seq !== state.seq) return;
        state.loading = false;
        state.error = true;
        state.entries = [];
        renderList();
        renderHead();
      });
  }

  /* ------------------------------------------------------------ 모달 뼈대 */
  var SKELETON =
    '<div class="pr-scrim" data-pr-close></div>' +
    '<section class="pr-sheet" role="dialog" aria-modal="true" aria-labelledby="prTitle" tabindex="-1">' +
      '<header class="pr-head">' +
        '<span class="pr-crest" aria-hidden="true">🏆</span>' +
        '<div class="pr-head-t">' +
          '<p class="pr-kicker">Play.hancum 랭킹</p>' +
          '<h2 id="prTitle">랭킹</h2>' +
          '<p class="pr-metric" id="prMetric"></p>' +
        '</div>' +
        '<button type="button" class="pr-x" data-pr-close aria-label="닫기">✕</button>' +
      '</header>' +
      '<div class="pr-tabs" id="prTabs" role="tablist" aria-label="게임 선택" hidden></div>' +
      '<div class="pr-submit" id="prSubmit">' +
        '<div class="pr-rec" id="prRec" hidden>' +
          '<span class="pr-rec-k" id="prRecK">이번 기록</span>' +
          '<b class="pr-rec-v" id="prRecV">—</b>' +
          '<span class="pr-rec-note" id="prRecNote"></span>' +
        '</div>' +
        '<div class="pr-name-row" id="prNameRow">' +
          '<label class="pr-name-k" for="prName">닉네임</label>' +
          '<div class="pr-name-box" id="prNameBox" hidden>' +
            '<b class="pr-nick" id="prNick"></b>' +
            '<button type="button" class="pr-nick-chg" id="prNickChg">변경</button>' +
          '</div>' +
          '<input class="pr-name" id="prName" type="text" maxlength="16" autocomplete="nickname" autocapitalize="off" spellcheck="false" placeholder="최대 16자 · 자유롭게 정하세요">' +
          '<button type="button" class="pr-cancel" id="prCancel" hidden>취소</button>' +
          '<button type="button" class="pr-go" id="prGo" hidden>랭킹 등록</button>' +
        '</div>' +
        '<p class="pr-msg" id="prMsg" role="status" aria-live="polite"></p>' +
      '</div>' +
      '<div class="pr-board" id="prBoard">' +
        '<div class="pr-board-head" aria-hidden="true"><span>순위</span><span>닉네임</span><span>기록</span></div>' +
        '<ol class="pr-list" id="prList" aria-live="polite"></ol>' +
        '<p class="pr-empty" id="prEmpty" hidden></p>' +
      '</div>' +
      '<footer class="pr-foot">' +
        '<span id="prFootNote">로그인 없이 닉네임만으로 올라가요 · 이름당 최고 기록 하나</span>' +
        '<a class="pr-foot-link" id="prFootLink" href="/#ranking" hidden>전체 게임 명예의 전당 →</a>' +
      '</footer>' +
    '</section>';

  function ensureModal() {
    if (state.modal) return state.modal;
    var m = make('div', 'pr-modal');
    m.id = 'prModal';
    m.hidden = true;
    m.innerHTML = SKELETON;
    document.body.appendChild(m);
    state.modal = m;

    /* 탭 (포털에서만 보인다) */
    var tabs = $('#prTabs', m);
    for (var i = 0; i < GAMES.length; i++) {
      var g = GAMES[i];
      var b = make('button', 'pr-tab');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('data-pr-tab', g.slug);
      b.setAttribute('aria-selected', 'false');
      b.appendChild(make('span', 'pr-tab-ico', g.emoji));
      b.appendChild(make('span', 'pr-tab-t', g.short));
      tabs.appendChild(b);
    }

    m.addEventListener('click', function (e) {
      var t = e.target;
      if (closestWith(t, 'data-pr-close')) { closeModal(); return; }
      var tab = closestWith(t, 'data-pr-tab');
      if (tab) { switchGame(tab.getAttribute('data-pr-tab')); return; }
      if (closestId(t, 'prNickChg')) { startEditName(); return; }
      if (closestId(t, 'prCancel')) { state.editing = false; state.msg = { text: '', kind: '' }; renderSubmit(); return; }
      if (closestId(t, 'prGo')) { doNameSubmit(); return; }
    });

    var nameInput = $('#prName', m);
    nameInput.addEventListener('input', function () {
      /* 입력 중에는 저장하지 않는다 — '등록/저장'을 눌러야 닉네임이 바뀐다 */
    });
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); doNameSubmit(); }
    });

    return m;
  }

  function startEditName() {
    var m = state.modal;
    if (!m) return;
    state.editing = true;
    state.msg = { text: '', kind: '' };
    var input = $('#prName', m);
    input.value = getName();
    renderSubmit();
    try { input.focus(); } catch (e) { /* 무시 */ }
  }

  function openModal(slug) {
    var m = ensureModal();
    var want = (slug && BY_SLUG[slug]) ? slug : (PAGE_SLUG || state.slug || GAMES[0].slug);
    state.open = true;
    state.editing = false;
    state.msg = { text: '', kind: '' };
    state.modal.setAttribute('data-pr-mode', IS_GAME ? 'game' : 'portal');
    if (IS_GAME) want = PAGE_SLUG;
    state.slug = want;
    var input = $('#prName', m);
    input.value = getName();
    var fn = $('#prFootNote', m), fl = $('#prFootLink', m);
    if (fn) fn.textContent = IS_GAME ? '로그인 없이 닉네임만으로 올라가요' : '로그인 없이 닉네임만으로 올라가요 · 이름당 최고 기록 하나';
    if (fl) { fl.hidden = !IS_GAME; fl.textContent = '전체 랭킹 →'; }
    m.hidden = false;
    document.documentElement.classList.add('pr-lock');
    renderModal();
    loadScores(want);
    var sheet = $('.pr-sheet', m);
    if (sheet) { try { sheet.focus({ preventScroll: true }); } catch (e) { sheet.focus(); } }
  }

  function closeModal() {
    if (!state.modal) return;
    state.modal.hidden = true;
    state.open = false;
    state.editing = false;
    state.msg = { text: '', kind: '' };
    document.documentElement.classList.remove('pr-lock');
    if (location.hash === '#ranking') {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 무시 */ }
    }
  }

  function switchGame(slug) {
    if (!slug || !BY_SLUG[slug] || slug === state.slug) return;
    state.slug = slug;
    state.editing = false;
    state.msg = { text: '', kind: '' };
    var m = state.modal;
    if (m) { var input = $('#prName', m); if (input) input.value = getName(); }
    renderModal();
    loadScores(slug);
  }

  /* ------------------------------------------------------------ 그리기 */
  function renderModal() {
    var m = state.modal;
    if (!m) return;
    var g = bySlug(state.slug) || GAMES[0];
    $('#prTitle', m).textContent = g.emoji + ' ' + g.title;
    renderHead();
    /* 탭 */
    var tabs = $('#prTabs', m);
    tabs.hidden = IS_GAME;
    if (!IS_GAME) {
      var bs = tabs.querySelectorAll('.pr-tab');
      for (var i = 0; i < bs.length; i++) {
        var on = bs[i].getAttribute('data-pr-tab') === state.slug;
        bs[i].classList.toggle('is-on', on);
        bs[i].setAttribute('aria-selected', on ? 'true' : 'false');
        if (on && bs[i].scrollIntoView) {
          try { bs[i].scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (e) { /* 무시 */ }
        }
      }
    }
    renderSubmit();
    renderList();
  }

  function renderHead() {
    var m = state.modal;
    if (!m) return;
    var g = bySlug(state.slug) || GAMES[0];
    var txt = g.metric;
    if (!state.loading && !state.error && state.total > 0) txt += ' · 참가자 ' + fmtNum(state.total) + '명';
    if (g.kind === 'time') txt += ' · 짧을수록 좋아요';
    else if (g.kind === 'tries') txt += ' · 적을수록 좋아요';
    else if (g.kind === 'ms') txt += ' · 빠를수록 좋아요';
    $('#prMetric', m).textContent = txt;
  }

  function myNameLower() { return getName().toLowerCase(); }

  function renderSubmit() {
    var m = state.modal;
    if (!m) return;
    var g = bySlug(state.slug) || GAMES[0];
    var p = state.pending && state.pending.slug === state.slug ? state.pending : null;
    var rec = $('#prRec', m), go = $('#prGo', m), msg = $('#prMsg', m);
    var box = $('#prNameBox', m), input = $('#prName', m), cancel = $('#prCancel', m);
    var name = getName();
    var editing = !name || state.editing;
    var sub = state.submitted[state.slug];
    var sp = (p && sub && sub.score === p.score && sub.name === name) ? sub : null;

    /* 닉네임 줄 — 저장된 닉네임이 있으면 [닉네임 · 변경], 없거나 변경 중이면 [입력 · 등록/저장] */
    box.hidden = editing;
    input.hidden = !editing;
    go.hidden = !editing;
    cancel.hidden = !(editing && !!name);
    if (!editing) {
      $('#prNick', m).textContent = name;
    } else {
      go.disabled = state.busy;
      go.textContent = state.busy ? '올리는 중…' : (state.editing ? '저장' : (p ? '랭킹 등록' : '저장'));
    }

    /* 이번 기록 줄 */
    if (p) {
      rec.hidden = false;
      $('#prRecK', m).textContent = '이번 기록';
      $('#prRecV', m).textContent = fmtVal(g, p.score);
      var note = g.metric;
      if (sp) {
        if (sp.status === 'sending') note = '자동 반영 중…';
        else if (sp.status === 'error') note = '반영 실패';
        else if (sp.kept) note = '내 최고 기록 유지';
        else if (sp.rank) note = '자동 반영 · ' + sp.rank + '위';
        else note = '자동 반영됨';
      } else if (name) {
        note = g.metric;
      }
      $('#prRecNote', m).textContent = note;
    } else {
      rec.hidden = true;
      $('#prRecK', m).textContent = '이번 기록';
      $('#prRecV', m).textContent = '—';
    }

    /* 안내 문구 */
    var text = state.msg.text || '';
    var kind = state.msg.kind || '';
    if (!text) {
      if (!name && p) {
        text = '닉네임을 정하면 다음 기록부터 자동으로 랭킹에 반영돼요.';
        kind = '';
      } else if (sp) {
        if (sp.status === 'sending') {
          text = sp.duplicate ? '잠시 뒤 자동으로 다시 반영할게요…' : '랭킹에 자동으로 반영하는 중…';
          kind = '';
        } else if (sp.status === 'error') {
          text = sp.err || '지금은 랭킹 서버에 연결할 수 없어요. 잠시 뒤 다시 시도해 주세요.';
          kind = 'warn';
        } else if (sp.kept) {
          text = '이미 더 높은 내 최고 기록(' + fmtVal(g, sp.pbScore) + ')이 있어요' + (sp.rank ? ' — ' + sp.rank + '위' : '') + '.';
          kind = 'ok';
        } else if (sp.duplicate) {
          text = sp.rank ? ('🎉 ' + sp.rank + '위에 자동 반영됐어요! 참가자 ' + fmtNum(sp.total) + '명')
            : '같은 기록이 이미 랭킹에 반영돼 있어요.';
          kind = 'ok';
        } else if (sp.rank) {
          text = '🎉 ' + sp.rank + '위에 자동 반영됐어요! 참가자 ' + fmtNum(sp.total) + '명';
          kind = 'ok';
        } else {
          text = '랭킹에 자동 반영됐어요!';
          kind = 'ok';
        }
      }
    }
    msg.textContent = text;
    msg.className = 'pr-msg' + (kind ? ' is-' + kind : '');
    msg.hidden = !text;
  }

  function renderList() {
    var m = state.modal;
    if (!m) return;
    var g = bySlug(state.slug) || GAMES[0];
    var list = $('#prList', m), empty = $('#prEmpty', m), board = $('#prBoard', m);
    list.innerHTML = '';
    var my = myNameLower();

    if (state.loading) {
      board.classList.add('is-empty');
      empty.hidden = false;
      empty.textContent = '랭킹을 불러오는 중…';
      return;
    }
    if (state.error) {
      board.classList.add('is-empty');
      empty.hidden = false;
      empty.textContent = '지금은 랭킹 서버에 연결할 수 없어요. 잠시 뒤 다시 열어 주세요.';
      var lb = localBest(state.slug);
      if (lb !== null) {
        var sp = make('span', 'pr-empty-local', '내 이 기기 최고 기록 · ' + fmtVal(g, lb));
        empty.appendChild(sp);
      }
      return;
    }
    if (!state.entries.length) {
      board.classList.add('is-empty');
      empty.hidden = false;
      empty.textContent = '아직 기록이 없어요. 첫 번째 주인공이 되어 보세요!';
      return;
    }
    board.classList.remove('is-empty');
    empty.hidden = true;

    for (var i = 0; i < state.entries.length; i++) {
      var r = state.entries[i];
      var rk = r.rank || (i + 1);
      var li = make('li', 'pr-row');
      if (rk >= 1 && rk <= 3) li.className += ' pr-top pr-top' + rk;
      if (my && r.name.toLowerCase() === my) li.className += ' is-me';
      var rank = make('span', 'pr-rank');
      rank.appendChild(make('i', 'pr-medal', String(rk)));
      var who = make('span', 'pr-who', r.name);
      var sc = make('b', 'pr-sc', fmtVal(g, r.score));
      li.appendChild(rank); li.appendChild(who); li.appendChild(sc);
      list.appendChild(li);
    }
  }

  /* ------------------------------------------------------------ 자동 반영 · 제출 */
  function refreshInlines() {
    var boxes = document.querySelectorAll('.pr-inline[data-pr-inline]');
    for (var i = 0; i < boxes.length; i++) paintInline(boxes[i]);
  }
  function refreshUI(slug) {
    refreshInlines();
    if (state.open && state.modal && state.slug === slug) renderModal();
  }

  /* 이미 저장된 닉네임이 있으면 등록 버튼 없이 바로 서버로 */
  function maybeAuto(p) {
    var g = bySlug(p.slug);
    var name = getName();
    if (!g || !name || !(p.score > 0)) return;
    var sub = state.submitted[p.slug];
    if (sub && sub.score === p.score && sub.name === name && sub.status !== 'error') return;   // 이미 보냄/보내는 중
    /* 같은 닉네임으로 이미 서버에 올라간 최고 기록보다 낮으면 제출 생략 — 순위만 새로 읽는다 */
    var best = readBest(p.slug);
    if (best && best.score >= p.score) {
      state.submitted[p.slug] = {
        score: p.score, raw: p.raw, name: name, status: 'done', auto: true, kept: true,
        rank: best.rank || 0, total: best.total || 0, duplicate: false,
        pbScore: best.score, err: '', at: Date.now(), attempt: 0
      };
      lookupRank(p.slug, name);
      refreshUI(p.slug);
      return;
    }
    sendScore(g, p, 0);
  }

  function sendScore(g, p, attempt) {
    var name = getName();
    if (!name) return;
    attempt = attempt || 0;
    if (state.autoTimers[g.slug]) { clearTimeout(state.autoTimers[g.slug]); state.autoTimers[g.slug] = null; }
    var seq = (state.subSeq[g.slug] = (state.subSeq[g.slug] || 0) + 1);
    var sub = state.submitted[g.slug] = {
      score: p.score, raw: p.raw, name: name, status: 'sending', auto: true, kept: false,
      rank: 0, total: state.total || 0, duplicate: false, pbScore: NaN, err: '',
      at: Date.now(), attempt: attempt
    };
    refreshUI(g.slug);

    fetchJson(API + '/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ game_id: g.id, player_name: name, score: p.score })
    }).then(function (res) {
      if (state.subSeq[g.slug] !== seq || state.submitted[g.slug] !== sub) return;
      if (res && res.ok === false) {
        sub.status = 'error';
        sub.err = '' + (res.detail || res.error || '기록을 올리지 못했어요. 잠시 뒤 다시 시도해 주세요.');
        refreshUI(g.slug);
        return;
      }
      var rank = Number(res && res.rank) || 0;
      var total = Number(res && res.total) || state.total || 0;
      var dup = !!(res && res.duplicate);
      if (total) state.total = total;
      var pb = res && res.personal_best;
      var pbScore = (typeof pb === 'number') ? pb
        : (pb && typeof pb === 'object' ? Number(pb.score !== undefined ? pb.score : pb.best) : NaN);
      var alreadyHave = isFinite(pbScore) && pbScore > p.score;

      /* 5초 중복 방지에 걸린 기록 → 잠시 뒤 한 번 더 조용히 시도 */
      if (dup && !alreadyHave && attempt < DUP_RETRY_MAX) {
        sub.duplicate = true;
        sub.status = 'sending';
        refreshUI(g.slug);
        state.autoTimers[g.slug] = setTimeout(function () {
          if (state.subSeq[g.slug] === seq && state.submitted[g.slug] === sub) sendScore(g, p, attempt + 1);
        }, DUP_RETRY_MS);
        return;
      }

      sub.status = 'done';
      sub.duplicate = dup;
      sub.rank = rank;
      sub.total = total;
      if (isFinite(pbScore) && pbScore > p.score) {
        sub.kept = true;
        sub.pbScore = pbScore;
        writeBest(g.slug, name, pbScore, rank, total);
      } else {
        sub.pbScore = isFinite(pbScore) ? Math.max(pbScore, p.score) : p.score;
        writeBest(g.slug, name, sub.pbScore, rank, total);
      }

      var top = null;
      if (res && Array.isArray(res.top)) top = res.top;
      else if (res && Array.isArray(res.scores)) top = res.scores;
      if (top && state.slug === g.slug) {
        state.entries = normEntries(top);
        state.loading = false;
        state.error = false;
      }
      refreshUI(g.slug);
      if (dup && !rank) lookupRank(g.slug, name);
    }, function () {
      if (state.subSeq[g.slug] !== seq || state.submitted[g.slug] !== sub) return;
      sub.status = 'error';
      sub.err = '';
      refreshUI(g.slug);
    });
  }

  /* 높은 기록이 이미 있을 때 — 순위만 서버에서 새로 읽어 온다(제출 없음) */
  function lookupRank(slug, name) {
    var g = bySlug(slug);
    if (!g) return;
    fetchJson(API + '/scores?game_id=' + encodeURIComponent(g.id) + '&limit=' + LIMIT, { headers: { Accept: 'application/json' } })
      .then(function (body) {
        var list = normEntries(pickList(body));
        var total = Number(body && body.total) || 0;
        var sub = state.submitted[slug];
        if (!sub || sub.name !== name || sub.status !== 'done') return;
        var me = findMe(list, name);
        if (me) {
          sub.rank = me.rank;
          sub.total = total || sub.total;
          if (me.score > (sub.pbScore || 0)) { sub.pbScore = me.score; sub.kept = sub.score < me.score; }
        }
        if (sub.rank) writeBest(slug, name, sub.pbScore || sub.score, sub.rank, total);
        if (state.open && state.slug === slug) {
          state.entries = list;
          state.loading = false;
          state.error = false;
          if (total) state.total = total;
        }
        refreshUI(slug);
      }, function () { /* 조용히 무시 — 캐시된 순위 유지 */ });
  }

  function retrySubmit(slug) {
    var g = bySlug(slug);
    if (!g) return;
    var p = state.pending && state.pending.slug === slug ? state.pending : null;
    if (!p) {
      var box = document.querySelector('.pr-inline[data-pr-inline][data-slug="' + slug + '"]');
      if (!box) return;
      var sc = Number(box.__prScore || box.getAttribute('data-score'));
      if (!(sc > 0)) return;
      p = { slug: slug, raw: rawFromScore(g, sc), score: sc, at: Date.now() };
      state.pending = p;
    }
    if (!getName()) { openModal(slug); return; }
    sendScore(g, p, 0);
  }

  /* ------------------------------------------------------------ 결과 칸 (게임 화면 안) */
  var INLINE_BEFORE = ['.clear-actions', '.over-actions', '.res-actions', '.result-actions', '.card-actions', '.modal-actions', '.win-actions'];

  function mountInline(g, score, opts) {
    opts = opts || {};
    var host = resolveNode(opts.into);
    var before = resolveNode(opts.before);
    if (!host && before) host = before.parentNode;
    if (!host) return;
    if (before && before.parentNode !== host) before = null;
    if (!before) {
      for (var i = 0; i < INLINE_BEFORE.length; i++) {
        var n = host.querySelector(INLINE_BEFORE[i]);
        if (n) { before = n; break; }
      }
    }

    var box = host.querySelector('.pr-inline[data-pr-inline]');
    if (!box) {
      box = make('div', 'pr-inline');
      box.setAttribute('data-pr-inline', '');
    }
    box.setAttribute('data-slug', g.slug);
    box.setAttribute('data-score', String(score));
    box.__prScore = score;
    box.innerHTML = '';

    var badge = make('span', 'pr-inline-badge', '🏆');
    badge.setAttribute('aria-hidden', 'true');
    var txt = make('span', 'pr-inline-txt');
    txt.appendChild(make('span', 'pr-inline-k', '랭킹'));
    txt.appendChild(make('b', 'pr-inline-v', fmtVal(g, score)));
    var btn = make('button', 'pr-inline-btn', '등록');
    btn.type = 'button';
    btn.setAttribute('data-pr-open', '');
    btn.setAttribute('aria-label', g.title + ' 랭킹에 ' + fmtVal(g, score) + ' 등록하기');

    box.appendChild(badge); box.appendChild(txt); box.appendChild(btn);
    if (!box.parentNode) {
      if (before) host.insertBefore(box, before);
      else host.appendChild(box);
    }
    paintInline(box);
  }

  function paintInline(box) {
    if (!box) return;
    var slug = box.getAttribute('data-slug');
    var g = bySlug(slug);
    if (!g) return;
    var btn = box.querySelector('.pr-inline-btn');
    var kEl = box.querySelector('.pr-inline-k');
    var vEl = box.querySelector('.pr-inline-v');
    if (!btn || !kEl || !vEl) return;

    var name = getName();
    var sub = state.submitted[slug];
    var mine = !!(sub && sub.score === box.__prScore && sub.name === name);

    box.classList.remove('is-done', 'is-sending', 'is-error', 'is-auto');
    btn.disabled = false;
    btn.removeAttribute('data-pr-retry');
    btn.setAttribute('data-pr-open', '');

    if (!name || !mine) {
      /* 아직 닉네임이 없거나 이 기록을 아직 보내지 않은 상태 — 최초 1회 등록 버튼 */
      kEl.textContent = '랭킹';
      vEl.textContent = fmtVal(g, box.__prScore);
      btn.textContent = '등록';
      btn.setAttribute('aria-label', g.title + ' 랭킹에 ' + fmtVal(g, box.__prScore) + ' 등록하기');
      return;
    }

    if (sub.status === 'sending') {
      box.classList.add('is-sending');
      kEl.textContent = '랭킹';
      vEl.textContent = fmtVal(g, box.__prScore);
      btn.disabled = true;
      btn.removeAttribute('data-pr-open');
      btn.textContent = '반영 중…';
      btn.setAttribute('aria-label', '랭킹에 자동 반영하는 중');
      return;
    }

    if (sub.status === 'error') {
      box.classList.add('is-error');
      kEl.textContent = '랭킹 반영 실패';
      vEl.textContent = fmtVal(g, box.__prScore);
      btn.removeAttribute('data-pr-open');
      btn.setAttribute('data-pr-retry', '');
      btn.textContent = '재시도';
      btn.setAttribute('aria-label', g.title + ' 랭킹에 다시 올리기');
      return;
    }

    /* status === 'done' — 자동 반영 완료: 빨간 등록 버튼 대신 'N위 · 보기' */
    box.classList.add('is-done', 'is-auto');
    if (sub.kept) {
      kEl.textContent = '랭킹 내 최고 기록';
      vEl.textContent = fmtVal(g, sub.pbScore || box.__prScore);
    } else {
      kEl.textContent = '랭킹 자동 반영';
      vEl.textContent = fmtVal(g, box.__prScore);
    }
    btn.textContent = sub.rank ? (sub.rank + '위 · 보기') : '보기';
    btn.setAttribute('aria-label', (name ? name + ' · ' : '') + (sub.rank ? sub.rank + '위 · ' : '') + g.title + ' 랭킹 보기');
  }

  /* ------------------------------------------------------------ 공개 함수 */
  /* 게임 결과가 나오면 부른다.
     result(slug, 값, {into: 카드, before: 버튼})  → 값: 점수 / 누적 개수 / 걸린 초 */
  function result(slug, raw, opts) {
    var g = bySlug(slug);
    if (!g) return null;
    opts = opts || {};
    var score = scoreFromRaw(g, raw);
    if (!(score > 0)) return null;                       // 0점은 올리지 않는다
    if (g.kind === 'time' && !(Number(raw) >= 0)) return null;
    if ((g.kind === 'tries' || g.kind === 'ms') && !(Number(raw) > 0)) return null;
    state.pending = { slug: slug, raw: raw, score: score, at: Date.now() };
    state.msg = { text: '', kind: '' };          // 새 판 결과 — 지난 안내는 지운다
    if (state.editing) state.editing = false;
    recordLocal(slug, score);
    if (opts.into || opts.before) mountInline(g, score, opts);
    if (getName()) maybeAuto(state.pending);      // 저장된 닉네임이 있으면 버튼 없이 자동 제출
    else refreshInlines();
    if (state.open && state.slug === slug) renderModal();
    return score;
  }

  /* 랭킹 모달의 닉네임 입력/변경 저장 — 저장된 닉네임이 없으면 최초 등록 흐름 */
  function doNameSubmit() {
    if (state.busy || !state.modal) return;
    var m = state.modal;
    var input = $('#prName', m);
    var prev = getName();
    var name = cleanName(input.value);
    input.value = name;
    if (!name) {
      state.msg = { text: '닉네임을 먼저 적어 주세요 (최대 16자).', kind: 'warn' };
      renderSubmit();
      try { input.focus(); } catch (e) { /* 무시 */ }
      return;
    }
    var changed = name !== prev;
    setName(name);
    state.editing = false;
    state.msg = { text: '', kind: '' };

    var p = state.pending && state.pending.slug === state.slug ? state.pending : null;
    var sent = false;
    if (p) {
      var sub = state.submitted[p.slug];
      var sameDone = sub && sub.score === p.score && sub.name === name && sub.status === 'done';
      if (!sameDone) { maybeAuto(p); sent = true; }
    }
    if (changed && !sent) {
      state.msg = {
        text: prev ? ('닉네임을 \'' + name + '\'(으)로 바꿨어요. 다음 기록부터 자동으로 반영돼요.')
                  : ('닉네임을 \'' + name + '\'(으)로 정했어요. 다음 기록부터 자동으로 반영돼요.'),
        kind: 'ok'
      };
    }
    refreshInlines();
    renderModal();
  }

  function open(slug) { openModal(slug); }

  function isPortal() { return !IS_GAME; }

  function init() {
    if (isPortal() && location.hash === '#ranking') {
      openModal(state.slug || GAMES[0].slug);
    }
  }

  /* [data-pr-retry] 재시도 버튼 · [data-pr-open] 버튼 (머리말·결과 칸 어디서든) → 모달 */
  document.addEventListener('click', function (e) {
    var t = e.target;
    var retry = closestWith(t, 'data-pr-retry');
    if (retry) {
      e.preventDefault();
      var box = closestWith(retry, 'data-pr-inline');
      retrySubmit(box ? box.getAttribute('data-slug') : (PAGE_SLUG || state.slug));
      return;
    }
    var btn = closestWith(t, 'data-pr-open');
    if (!btn) return;
    e.preventDefault();
    var bx = closestWith(btn, 'data-slug');
    var slug = null;
    if (bx && bx.getAttribute('data-pr-inline') !== null) slug = bx.getAttribute('data-slug');
    openModal(slug || PAGE_SLUG || null);
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && state.open) { e.preventDefault(); closeModal(); }
  });

  window.addEventListener('hashchange', function () {
    if (isPortal() && location.hash === '#ranking' && !state.open) openModal(state.slug || GAMES[0].slug);
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.PlayRanking = {
    GAMES: GAMES,
    API: API,
    TIME_BASE: TIME_BASE,
    MAX_NAME: MAX_NAME,
    bySlug: bySlug,
    scoreFromRaw: scoreFromRaw,
    rawFromScore: rawFromScore,
    fmtVal: fmtVal,
    result: result,
    bump: bump,
    open: open,
    retry: retrySubmit,
    submitPrompt: function (slug) { openModal(slug); },
    submit: function (slug, raw) {
      var g = bySlug(slug);
      if (!g) return;
      var score = scoreFromRaw(g, raw);
      state.pending = { slug: slug, raw: raw, score: score, at: Date.now() };
      recordLocal(slug, score);
      if (getName()) maybeAuto(state.pending);
      openModal(slug);
    },
    close: closeModal,
    _state: state
  };
})();

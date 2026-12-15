/* =====================================================================
   Play.hancum — 게임별 접속 수
   ---------------------------------------------------------------------
   · 게임 10종(cross-stitch, gem-stitch, runebreak, merge-kingdom, water-sort,
     watermelon, arrow-puzzle, tangle-untie, car-out, screw-jam) 각각의 접속 수를 무료 카운터
     API(Abacus)에 셉니다. 서버 없이 정적 페이지에서 바로 동작합니다.
   · 대문 방문자 수(portal.js)와 같은 네임스페이스(play-hancum)를 쓰고,
     키만 게임별로 나눕니다 — game-{slug}. 대문의 누적(total)·오늘(day-...)과
     섞이지 않습니다.
   · 게임 페이지에서는 이 파일을 아래처럼 넣으면 그 게임의 접속을 1 올립니다.
       <script src="../../visits.js?v=20261215a" data-game="cross-stitch" defer></script>
     data-game 이 없으면 주소(/games/<slug>/)에서 게임 이름을 알아냅니다.
   · 같은 브라우저에서 같은 날(한국 시간 자정 기준) 같은 게임을 새로고침하면
     다시 세지 않고 읽기(get)만 합니다 — localStorage 도장 ph.gvisit.<slug>.
   · 자동화·점검 접속(navigator.webdriver, 헤드리스, ?notrack=1, ?qa=1)은
     절대 세지 않습니다. 읽기(get)만 하고 도장도 남기지 않습니다.
   · 아직 한 번도 센 적 없는 게임의 키는 Abacus 가 404 로 답하는데 0회로 봅니다.
   · 실패하면 조용히 null 을 돌려주고 화면은 그대로 씁니다.
   ===================================================================== */
(function () {
  'use strict';

  var API = 'https://abacus.jasoncameron.dev';
  var NS = 'play-hancum';
  var KEY_PREFIX = 'game-';
  var FLAG_PREFIX = 'ph.gvisit.';      // 게임별 마지막으로 센 날짜
  var TIMEOUT = 9000;

  /* ------------------------------------------------------------ 자동화 판별 */
  // 테스트·자동화 브라우저인지. 참이면 접속 수를 절대 올리지 않는다.
  var isAutomated = (function () {
    try { if (navigator.webdriver === true) return true; } catch (e) {}
    try {
      if (/[?&](?:notrack|qa)=1(?:&|#|$)/.test(String(location.search || ''))) return true;
    } catch (e) {}
    try {
      var ua = String(navigator.userAgent || '');
      if (/headlesschrome|headless|phantomjs|puppeteer|playwright|selenium|webdriver/i.test(ua)) return true;
    } catch (e) {}
    return false;
  })();

  function pad(n) { return n < 10 ? '0' + n : '' + n; }

  // 한국 시간 기준 오늘 (서머타임이 없어 UTC+9 고정)
  function kstToday() {
    var d = new Date(Date.now() + 9 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  }

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function write(key, val) {
    try {
      if (val) localStorage.setItem(key, val);
      else localStorage.removeItem(key);
    } catch (e) { /* 저장이 막힌 브라우저는 그냥 넘어간다 */ }
  }

  function keyOf(slug) { return KEY_PREFIX + slug; }

  function delay(ms) {
    return new Promise(function (resolve) { setTimeout(resolve, ms); });
  }

  // 429(레이트 리밋)일 때 얼마나 쉬었다 다시 부를지 — 서버가 준 Retry-After(ms)를 먼저 믿는다
  function retryAfter(res) {
    var ms = 1500;
    try {
      var v = parseInt(res.headers.get('retry-after'), 10);
      if (isFinite(v) && v > 0) ms = Math.min(3000, Math.max(400, v));
    } catch (e) {}
    return ms;
  }

  // 짧은 타임아웃을 건 JSON 요청. 실패하면 reject. missingIsZero 면 404(아직 한 번도 안 센 키)를 0 으로 본다.
  // 레이트 리밋(429)에 걸리면 한 번만 쉬었다 다시 부른다 — 여러 탭·같은 IP의 다른 방문자가 겹칠 때
  // 카드 숫자가 '—' 로 남지 않게.
  function request(path, missingIsZero, triesLeft) {
    if (typeof triesLeft !== 'number') triesLeft = 1;
    if (typeof fetch !== 'function') return Promise.reject(new Error('no fetch'));
    var ctrl = (typeof AbortController === 'function') ? new AbortController() : null;
    var timer = null;

    var opts = { cache: 'no-store', credentials: 'omit', mode: 'cors' };
    if (ctrl) opts.signal = ctrl.signal;

    var req = fetch(API + path, opts).then(function (res) {
      if (res.status === 404) {
        if (missingIsZero) return 0;
        throw new Error('http 404');
      }
      if (res.status === 429 && triesLeft > 0) {
        return delay(retryAfter(res)).then(function () {
          return request(path, missingIsZero, triesLeft - 1);
        });
      }
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json();
    }).then(function (data) {
      if (typeof data === 'number') return data;
      var v = data && data.value;
      if (typeof v !== 'number' || !isFinite(v)) throw new Error('bad payload');
      return v;
    });

    var timeout = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('timeout'));
      }, TIMEOUT);
    });

    return Promise.race([req, timeout]).then(function (v) {
      clearTimeout(timer);
      return v;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  // 읽기만 — 접속 수를 올리지 않고 지금 값을 가져온다.
  function get(slug) {
    if (!slug) return Promise.resolve(null);
    return request('/get/' + NS + '/' + keyOf(slug), true).then(null, function () { return null; });
  }

  // 오늘 이 게임이 처음이면 +1(hit), 이미 셌으면 읽기만(get). 자동화 브라우저는 언제나 읽기만.
  function hit(slug) {
    if (!slug) return Promise.resolve(null);
    var flagKey = FLAG_PREFIX + slug;
    var today = kstToday();
    var counted = isAutomated || read(flagKey) === today;

    // 같은 순간에 열린 다른 탭이 또 세지 않도록 미리 도장을 찍고, 실패하면 되돌린다
    // (자동화 브라우저는 도장을 남기지 않는다)
    if (!isAutomated && !counted) write(flagKey, today);

    var path = '/' + (counted ? 'get' : 'hit') + '/' + NS + '/' + keyOf(slug);
    return request(path, counted).catch(function (err) {
      if (!isAutomated && !counted) write(flagKey, '');
      // 서버가 응답은 했지만 거절한 경우(429·5xx)만 숫자를 한 번 더 읽어 본다
      if (String((err && err.message) || '').indexOf('http ') === 0) {
        return request('/get/' + NS + '/' + keyOf(slug), true);
      }
      return null;   // 연결 자체가 안 되면 조용히 null
    }).then(null, function () { return null; });
  }

  // 여러 게임의 누적 접속 수를 한꺼번에 읽는다 → Promise<{ 'slug': 숫자 또는 null }>
  function readCounts(slugs) {
    var out = {};
    var list = (slugs || []).filter(function (s) { return !!s; });
    if (!list.length) return Promise.resolve(out);
    return new Promise(function (resolve) {
      var left = list.length;
      list.forEach(function (slug) {
        get(slug).then(function (v) {
          out[slug] = (typeof v === 'number' && isFinite(v)) ? v : null;
        }, function () {
          out[slug] = null;
        }).then(function () {
          left--;
          if (left === 0) resolve(out);
        });
      });
    });
  }

  /* ------------------------------------------------------------ 지금 페이지의 게임 이름 */
  // defer 스크립트는 실행 중에만 document.currentScript 가 있으므로 지금 붙잡아 둔다.
  var scriptSlug = (function () {
    try {
      var s = document.currentScript;
      if (!s) return '';
      var v = s.getAttribute('data-game');
      if (v) return String(v).trim().toLowerCase();
      var m = /\/games\/([a-z0-9-]+)\//.exec(String(s.src || ''));
      return m ? m[1] : '';
    } catch (e) { return ''; }
  })();

  function currentSlug() {
    if (scriptSlug) return scriptSlug;
    try {
      var m = /\/games\/([a-z0-9-]+)(?:\/|$)/.exec(String(location.pathname || ''));
      if (m) return m[1];
    } catch (e) {}
    return '';
  }

  window.PHVisit = {
    namespace: NS,
    isAutomated: isAutomated,
    today: kstToday,
    slug: currentSlug,
    keyOf: keyOf,
    get: get,
    hit: hit,
    readCounts: readCounts
  };

  /* ------------------------------------------------------------ 게임 페이지면 스스로 한 번 센다 */
  function autoTrack() {
    var slug = currentSlug();
    if (!slug) return;          // 대문 등 게임 페이지가 아니면 아무 것도 하지 않는다
    hit(slug);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', autoTrack);
  } else {
    autoTrack();
  }
})();

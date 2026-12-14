/* =====================================================================
   ARROW PUZZLE — 저장 (store.js)
   ---------------------------------------------------------------------
   · 즉시 저장: localStorage 'ap.save.v2' (+ 직전 정상본 'ap.save.bak')
   · 백업: IndexedDB 'arrow-puzzle' > 'save' > 'auto'
   · 설정(소리)은 'ap.settings.v1'
   저장 모양 (v2 — 모드마다 1~100 스테이지)
     { v:2, mode:'easy',
       modes: { easy: {unlocked:12, current:12, cleared:{"1":{stars:3,taps:9}}}, … },
       plays: 34, legacy: null }
   · 2026-12-14 이전의 240스테이지 저장(v1)은 모드가 없어졌으므로 그대로 두고
     (키 'ap.save.v1'), 새 저장은 네 모드 모두 1스테이지부터 시작한다. v1의 별·해금은
     'legacy'에 담아 두기만 하고 화면에는 쓰지 않는다 — 예전 판과 지금 판은 화살표
     배치가 완전히 달라, 예전 별을 새 판에 붙이면 안 깬 판이 깬 것으로 보인다.
   ===================================================================== */
(function (global) {
  'use strict';

  var LS = 'ap.save.v2';
  var LS_OLD = 'ap.save.v1';
  var LS_BAK = 'ap.save.bak';
  var LS_SET = 'ap.settings.v1';
  var DB = 'arrow-puzzle';
  var STORE = 'save';
  var KEY = 'auto';
  var SCHEMA = 2;
  var MODE_IDS = ['easy', 'normal', 'hard', 'hell'];
  var STAGES = 100;

  var S = { db: null, mem: null, idbTimer: 0 };

  function blankMode() {
    return { unlocked: 1, current: 1, cleared: {} };
  }

  function blank() {
    var modes = {};
    for (var i = 0; i < MODE_IDS.length; i++) modes[MODE_IDS[i]] = blankMode();
    return { v: SCHEMA, mode: 'easy', modes: modes, plays: 0, legacy: null };
  }

  function clampStage(n) {
    n = Math.floor(Number(n) || 1);
    return n < 1 ? 1 : (n > STAGES ? STAGES : n);
  }

  function isSave(o) {
    return o && typeof o === 'object' && o.v === SCHEMA && o.modes && typeof o.modes === 'object';
  }

  function isOld(o) {
    return o && typeof o === 'object' && o.v === 1 && o.cleared && typeof o.cleared === 'object';
  }

  function readLS(key) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeLS(key, obj) {
    try { global.localStorage.setItem(key, JSON.stringify(obj)); return true; }
    catch (e) { return false; }
  }

  function openDB() {
    return new Promise(function (res, rej) {
      if (!global.indexedDB) return rej(new Error('no idb'));
      var req;
      try { req = global.indexedDB.open(DB, 1); } catch (e) { return rej(e); }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { S.db = req.result; res(S.db); };
      req.onerror = function () { rej(req.error || new Error('idb open')); };
      setTimeout(function () { rej(new Error('idb timeout')); }, 1500);
    });
  }

  function idbPut(obj) {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      try {
        var tx = S.db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(obj, KEY);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      } catch (e) { rej(e); }
    });
  }

  function idbGet() {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      try {
        var tx = S.db.transaction(STORE, 'readonly');
        var rq = tx.objectStore(STORE).get(KEY);
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { rej(rq.error); };
      } catch (e) { rej(e); }
    });
  }

  function scheduleIdb(obj) {
    clearTimeout(S.idbTimer);
    S.idbTimer = setTimeout(function () {
      if (!S.db) return;
      idbPut(JSON.parse(JSON.stringify(obj))).catch(function () {});
    }, 700);
  }

  /* 저장본을 읽어 모양을 다듬는다 (없는 모드·범위 밖 번호를 걸러 낸다) */
  function clean(raw) {
    var out = blank();
    if (!raw || typeof raw !== 'object') return out;
    for (var i = 0; i < MODE_IDS.length; i++) {
      var id = MODE_IDS[i];
      var src = raw.modes && raw.modes[id];
      if (!src || typeof src !== 'object') continue;
      var m = out.modes[id];
      m.unlocked = clampStage(src.unlocked);
      m.current = clampStage(src.current || src.unlocked);
      if (src.cleared && typeof src.cleared === 'object') {
        for (var k in src.cleared) {
          if (!Object.prototype.hasOwnProperty.call(src.cleared, k)) continue;
          var n = parseInt(k, 10);
          if (!isFinite(n) || n < 1 || n > STAGES) continue;
          var v = src.cleared[k];
          m.cleared[String(n)] = { stars: Math.max(1, Math.min(3, (v && v.stars) | 0 || 1)),
                                   taps: (v && v.taps) | 0, mistakes: (v && v.mistakes) | 0 };
        }
      }
      /* 깬 스테이지가 있으면 그다음까지는 열려 있어야 한다 */
      for (var key in m.cleared) {
        var cn = parseInt(key, 10);
        if (cn + 1 > m.unlocked) m.unlocked = Math.min(STAGES, cn + 1);
      }
    }
    if (raw.mode && MODE_IDS.indexOf(raw.mode) >= 0) out.mode = raw.mode;
    out.plays = Number(raw.plays) || 0;
    out.legacy = raw.legacy || null;
    return out;
  }

  /* 2026-12-14 이전(240스테이지) 저장 → 모드 저장. 예전 기록은 legacy 에 담아 둔다 */
  function fromOld(raw) {
    var out = blank();
    out.plays = Number(raw.plays) || 0;
    out.legacy = {
      v: 1, unlocked: raw.unlocked || 1, current: raw.current || 1,
      cleared: raw.cleared || {}, note: '240스테이지 시절 기록 — 판이 완전히 달라 새 모드에는 붙이지 않는다'
    };
    return out;
  }

  var Store = {
    MODE_IDS: MODE_IDS,
    STAGES: STAGES,

    blank: blank,

    init: function () {
      try {
        if (global.navigator && navigator.storage && navigator.storage.persist) {
          navigator.storage.persisted().then(function (p) {
            if (!p) navigator.storage.persist().catch(function () {});
          }).catch(function () {});
        }
      } catch (e) {}
      return openDB().then(idbGet).catch(function () { return null; })
        .then(function (backup) {
          var ls = readLS(LS), bak = readLS(LS_BAK);
          if (isSave(ls)) S.mem = clean(ls);
          else if (isSave(bak)) S.mem = clean(bak);
          else if (isSave(backup)) S.mem = clean(backup);
          else {
            var old = readLS(LS_OLD);
            S.mem = isOld(old) ? fromOld(old) : blank();
            writeLS(LS, S.mem);
          }
          return S.mem;
        });
    },

    get: function () { return S.mem || blank(); },

    save: function (obj) {
      obj.v = SCHEMA;
      obj.updatedAt = Date.now();
      var prev = S.mem;
      S.mem = obj;
      if (prev) writeLS(LS_BAK, prev);
      writeLS(LS, obj);
      scheduleIdb(obj);
      return obj;
    },

    flush: function () {
      if (!S.mem) return;
      writeLS(LS, S.mem);
      if (S.db) idbPut(S.mem).catch(function () {});
    },

    settings: function () {
      var s = readLS(LS_SET);
      return { muted: !!(s && s.muted) };
    },

    saveSettings: function (s) {
      writeLS(LS_SET, { muted: !!s.muted });
    },

    clearAll: function () {
      try {
        localStorage.removeItem(LS);
        localStorage.removeItem(LS_BAK);
      } catch (e) {}
      S.mem = blank();
      writeLS(LS, S.mem);
      if (S.db) idbPut(S.mem).catch(function () {});
      return S.mem;
    },

    mode: function (id) {
      var s = Store.get();
      if (!s.modes[id]) {
        s.modes[id] = blankMode();
      }
      return s.modes[id];
    },

    stars: function (mode, n) {
      var c = Store.mode(mode).cleared[String(n)];
      return c ? (c.stars || 1) : 0;
    },

    clearedCount: function (mode) {
      return Object.keys(Store.mode(mode).cleared).length;
    },

    totalCleared: function () {
      var n = 0;
      for (var i = 0; i < MODE_IDS.length; i++) n += Store.clearedCount(MODE_IDS[i]);
      return n;
    }
  };

  global.APStore = Store;
})(window);

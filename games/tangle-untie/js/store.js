/* =====================================================================
   TANGLE UNTIE — 저장 (store.js)
   ---------------------------------------------------------------------
   · 즉시 저장: localStorage 'tu.save.v1' (+ 직전 정상본 'tu.save.bak')
   · 백업: IndexedDB 'tangle-untie' > 'save' > 'auto'
   · 설정(소리)은 'tu.settings.v1'
   저장 모양
     { v:1, mode:'easy',
       modes: { easy: {unlocked:12, current:12, cleared:{"1":{stars:3,moves:7}}}, … },
       plays: 34,
       inProgress: { mode, n, ends:[…], moves, hintsLeft, undoLeft, board:'…' } }
   판 도중 기록(ends)은 '어느 실끝이 어느 구멍에 있는지' 배열이다. 판이 바뀌면
   (board 서명이 다르면) 버린다 — 예전 판의 실끝 자리를 새 판에 붙이면 실이
   엉뚱한 구멍에 꽂힌 채로 열리기 때문이다.
   ===================================================================== */
(function (global) {
  'use strict';

  var LS = 'tu.save.v1';
  var LS_BAK = 'tu.save.bak';
  var LS_SET = 'tu.settings.v1';
  var DB = 'tangle-untie';
  var STORE = 'save';
  var KEY = 'auto';
  var SCHEMA = 1;
  var MODE_IDS = ['easy', 'normal', 'hard', 'hell'];
  var STAGES = 100;

  var S = { db: null, mem: null, idbTimer: 0 };

  function blankMode() { return { unlocked: 1, current: 1, cleared: {} }; }

  function blank() {
    var modes = {};
    for (var i = 0; i < MODE_IDS.length; i++) modes[MODE_IDS[i]] = blankMode();
    return { v: SCHEMA, mode: 'easy', modes: modes, plays: 0, inProgress: null };
  }

  function clampStage(n) {
    n = Math.floor(Number(n) || 1);
    return n < 1 ? 1 : (n > STAGES ? STAGES : n);
  }

  function isSave(o) {
    return o && typeof o === 'object' && o.v === SCHEMA && o.modes && typeof o.modes === 'object';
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
          m.cleared[String(n)] = {
            stars: Math.max(1, Math.min(3, (v && v.stars) | 0 || 1)),
            moves: (v && v.moves) | 0
          };
        }
      }
      for (var key in m.cleared) {
        var cn = parseInt(key, 10);
        if (cn + 1 > m.unlocked) m.unlocked = Math.min(STAGES, cn + 1);
      }
    }
    if (raw.mode && MODE_IDS.indexOf(raw.mode) >= 0) out.mode = raw.mode;
    out.plays = Number(raw.plays) || 0;
    out.inProgress = raw.inProgress && typeof raw.inProgress === 'object' ? raw.inProgress : null;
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
          else { S.mem = blank(); writeLS(LS, S.mem); }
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

    saveSettings: function (s) { writeLS(LS_SET, { muted: !!s.muted }); },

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
      if (!s.modes[id]) s.modes[id] = blankMode();
      return s.modes[id];
    },

    stars: function (mode, n) {
      var c = Store.mode(mode).cleared[String(n)];
      return c ? (c.stars || 1) : 0;
    },

    clearedCount: function (mode) { return Object.keys(Store.mode(mode).cleared).length; },

    totalCleared: function () {
      var n = 0;
      for (var i = 0; i < MODE_IDS.length; i++) n += Store.clearedCount(MODE_IDS[i]);
      return n;
    }
  };

  global.TUStore = Store;
})(window);

/* =====================================================================
   CAR OUT — 저장 (store.js)
   ---------------------------------------------------------------------
   · 즉시 저장: localStorage 'co.save.v1' (+ 직전 정상본 'co.save.bak')
   · 백업: IndexedDB 'car-out' > 'save' > 'auto'
   · 설정(소리)은 'co.settings.v1'

   저장 모양
     { v:1, current:3, unlocked:4,
       cleared: { "1": {stars:3, bumps:0}, … }, plays: 12 }
   ===================================================================== */
(function (global) {
  'use strict';

  var LS = 'co.save.v1';
  var LS_BAK = 'co.save.bak';
  var LS_SET = 'co.settings.v1';
  var DB = 'car-out';
  var STORE = 'save';
  var KEY = 'auto';
  var SCHEMA = 1;
  var STAGES = 8;

  var S = { db: null, mem: null, idbTimer: 0 };

  function blank() {
    return { v: SCHEMA, current: 1, unlocked: 1, cleared: {}, plays: 0 };
  }

  function clampStage(n) {
    n = Math.floor(Number(n) || 1);
    return n < 1 ? 1 : (n > STAGES ? STAGES : n);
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
    out.current = clampStage(raw.current);
    out.unlocked = Math.max(1, Math.min(STAGES, Math.floor(Number(raw.unlocked) || 1)));
    out.plays = Number(raw.plays) || 0;
    if (raw.cleared && typeof raw.cleared === 'object') {
      for (var k in raw.cleared) {
        if (!Object.prototype.hasOwnProperty.call(raw.cleared, k)) continue;
        var n = parseInt(k, 10);
        if (!isFinite(n) || n < 1 || n > STAGES) continue;
        var v = raw.cleared[k] || {};
        out.cleared[String(n)] = {
          stars: Math.max(1, Math.min(3, (v.stars | 0) || 1)),
          bumps: Math.max(0, (v.bumps | 0) || 0)
        };
      }
    }
    for (var key in out.cleared) {
      var cn = parseInt(key, 10);
      if (cn + 1 > out.unlocked) out.unlocked = Math.min(STAGES, cn + 1);
    }
    if (out.current > out.unlocked) out.current = out.unlocked;
    return out;
  }

  function isSave(o) {
    return o && typeof o === 'object' && o.v === SCHEMA;
  }

  var Store = {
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

    clear: function (n) {
      var s = Store.get();
      s.cleared[String(n)] = { stars: 1, bumps: 0 };
      Store.save(s);
    },

    stars: function (n) {
      var c = Store.get().cleared[String(n)];
      return c ? (c.stars || 1) : 0;
    },

    clearedCount: function () {
      return Object.keys(Store.get().cleared).length;
    },

    settings: function () {
      var s = readLS(LS_SET);
      return { muted: !!(s && s.muted) };
    },

    saveSettings: function (s) { writeLS(LS_SET, { muted: !!s.muted }); }
  };

  global.COStore = Store;
})(window);

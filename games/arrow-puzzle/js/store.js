/* =====================================================================
   ARROW PUZZLE — 저장 (store.js)
   ---------------------------------------------------------------------
   · 즉시 저장: localStorage 'ap.save.v1' (+ 직전 정상본 'ap.save.bak')
   · 백업: IndexedDB 'arrow-puzzle' > 'save' > 'auto'
   · 설정(소리)은 'ap.settings.v1'
   저장 모양
     { v:1, unlocked: 12, cleared: { "1": {stars:3, taps:9}, ... }, current: 12,
       plays: 34 }
   ===================================================================== */
(function (global) {
  'use strict';

  var LS = 'ap.save.v1';
  var LS_BAK = 'ap.save.bak';
  var LS_SET = 'ap.settings.v1';
  var DB = 'arrow-puzzle';
  var STORE = 'save';
  var KEY = 'auto';
  var SCHEMA = 1;

  var S = { db: null, mem: null, idbTimer: 0 };

  function isSave(o) {
    return o && typeof o === 'object' && o.v === SCHEMA &&
      typeof o.unlocked === 'number' && o.cleared && typeof o.cleared === 'object';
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

  var Store = {
    blank: function () {
      return { v: SCHEMA, unlocked: 1, cleared: {}, current: 1, plays: 0 };
    },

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
          S.mem = isSave(ls) ? ls : (isSave(bak) ? bak : (isSave(backup) ? backup : Store.blank()));
          return S.mem;
        });
    },

    get: function () { return S.mem || Store.blank(); },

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
      S.mem = Store.blank();
      writeLS(LS, S.mem);
      if (S.db) idbPut(S.mem).catch(function () {});
      return S.mem;
    },

    stars: function (n) {
      var c = Store.get().cleared[String(n)];
      return c ? (c.stars || 1) : 0;
    },

    clearedCount: function () {
      var c = Store.get().cleared;
      return Object.keys(c).length;
    }
  };

  global.APStore = Store;
})(window);

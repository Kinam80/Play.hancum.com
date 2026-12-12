/* =====================================================================
   COLOR WATER SORT — 저장
   ---------------------------------------------------------------------
   · 즉시 저장: localStorage 'ws.save.v1' (+ 직전 정상본 'ws.save.bak')
   · 백업: IndexedDB 'water-sort' > 'save' > 'auto'
   · navigator.storage.persist() 로 브라우저가 저장소를 비우지 않게 요청
   · 설정(소리)은 'ws.settings.v1'
   ===================================================================== */
(function (global) {
  'use strict';

  var LS = 'ws.save.v1';
  var LS_BAK = 'ws.save.bak';
  var LS_SET = 'ws.settings.v1';
  var DB = 'water-sort';
  var STORE = 'save';
  var KEY = 'auto';
  var SCHEMA = 1;

  var S = { db: null, mem: null, idbTimer: 0, lastIdb: 0 };

  function isSave(o) {
    return o && typeof o === 'object' && o.v === SCHEMA &&
      typeof o.unlocked === 'number' && o.cleared && typeof o.cleared === 'object';
  }

  function readLS(key) {
    try {
      var raw = global.localStorage.getItem(key);
      if (!raw) return null;
      return JSON.parse(raw);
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
      try { req = global.indexedDB.open(DB, 1); }
      catch (e) { return rej(e); }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () { S.db = req.result; res(S.db); };
      req.onerror = function () { rej(req.error || new Error('idb open')); };
      req.onblocked = function () { rej(new Error('idb blocked')); };
      setTimeout(function () { rej(new Error('idb timeout')); }, 1600);
    });
  }

  function idbPut(obj) {
    return new Promise(function (res, rej) {
      if (!S.db) return rej(new Error('no db'));
      try {
        var tx = S.db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(obj, KEY);
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error || new Error('idb put')); };
        tx.onabort = function () { rej(tx.error || new Error('idb abort')); };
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
        rq.onerror = function () { rej(rq.error || new Error('idb get')); };
      } catch (e) { rej(e); }
    });
  }

  function scheduleIdb(obj) {
    clearTimeout(S.idbTimer);
    S.idbTimer = setTimeout(function () {
      if (!S.db) return;
      idbPut(obj).then(function () { S.lastIdb = Date.now(); }).catch(function () {});
    }, 900);
  }

  var Store = {
    init: function () {
      try {
        if (global.navigator && navigator.storage && navigator.storage.persist) {
          navigator.storage.persisted().then(function (p) {
            if (!p) navigator.storage.persist().catch(function () {});
          }).catch(function () {});
        }
      } catch (e) {}
      return openDB().then(function () {
        return idbGet();
      }).catch(function () {
        return null;
      }).then(function (backup) {
        var ls = readLS(LS);
        var bak = readLS(LS_BAK);
        var pick = isSave(ls) ? ls : (isSave(bak) ? bak : (isSave(backup) ? backup : null));
        S.mem = pick;
        return pick;
      });
    },

    get: function () { return S.mem; },

    save: function (obj) {
      obj.v = SCHEMA;
      obj.updatedAt = Date.now();
      var prev = S.mem;
      S.mem = obj;
      // 직전 정상본을 남겨 둔다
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
        localStorage.removeItem(LS_SET);
      } catch (e) {}
      if (S.db) idbPut({ v: SCHEMA, unlocked: 1, cleared: {}, current: null }).catch(function () {});
      S.mem = null;
    }
  };

  global.WSStore = Store;
})(window);

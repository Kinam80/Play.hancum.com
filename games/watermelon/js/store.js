/* =====================================================================
   수박 합치기 — 저장
   ---------------------------------------------------------------------
   localStorage 에 즉시 쓰고, 같은 내용을 IndexedDB 에도 남긴다.
   localStorage 가 지워져도 IndexedDB 에서 되살릴 수 있게.
   브라우저에 저장 공간을 오래 쓰겠다고(storage.persist) 부탁한다.
   ===================================================================== */
(function (global) {
  'use strict';

  var WM = global.WM = global.WM || {};

  var LS_KEY = 'wm.save.v3';        // 과일 크기가 바뀌면 판은 새 키로 (최고 점수는 그대로)
  var LS_BEST = 'wm.best.v1';
  var LS_MUTE = 'wm.muted.v1';
  var SAVE_V = 3;
  var LEGACY_BOARD_KEYS = ['wm.save.v1', 'wm.save.v2'];
  var DB_NAME = 'wm.db';
  var DB_STORE = 'save';
  var IDB_KEY = 'board';

  var dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve) {
      var idb = global.indexedDB;
      if (!idb) { resolve(null); return; }
      var timer = setTimeout(function () { resolve(null); }, 2500);
      var req;
      try { req = idb.open(DB_NAME, 1); } catch (e) { clearTimeout(timer); resolve(null); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE);
      };
      req.onsuccess = function () { clearTimeout(timer); resolve(req.result); };
      req.onerror = function () { clearTimeout(timer); resolve(null); };
      req.onblocked = function () { clearTimeout(timer); resolve(null); };
    });
    return dbPromise;
  }

  function idbPut(value) {
    openDB().then(function (db) {
      if (!db) return;
      try {
        var tx = db.transaction(DB_STORE, 'readwrite');
        tx.objectStore(DB_STORE).put(value, IDB_KEY);
      } catch (e) { /* ignore */ }
    });
  }

  function idbGet() {
    return openDB().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(DB_STORE, 'readonly');
          var req = tx.objectStore(DB_STORE).get(IDB_KEY);
          req.onsuccess = function () { resolve(req.result || null); };
          req.onerror = function () { resolve(null); };
        } catch (e) { resolve(null); }
      });
    });
  }

  var S = {
    ready: false,
    memory: null,
    memoryAt: 0,

    init: function () {
      try {
        if (global.navigator && navigator.storage && navigator.storage.persist) {
          navigator.storage.persist().catch(function () {});
        }
      } catch (e) { /* ignore */ }

      try {
        var raw = global.localStorage.getItem(LS_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          S.memory = (parsed && parsed.v === SAVE_V) ? parsed : null;
        }
      } catch (e) { S.memory = null; }

      // 예전 판(과일 크기가 다른 시절)은 지운다. 최고 점수는 따로 남아 있다.
      for (var i = 0; i < LEGACY_BOARD_KEYS.length; i++) {
        try { global.localStorage.removeItem(LEGACY_BOARD_KEYS[i]); } catch (e2) { /* ignore */ }
      }

      try {
        S.muted = global.localStorage.getItem(LS_MUTE) === '1';
      } catch (e) { S.muted = false; }

      try {
        S._best = Math.max(0, parseInt(global.localStorage.getItem(LS_BEST) || '0', 10) || 0);
      } catch (e) { S._best = 0; }

      S.ready = true;
      return S.memory;
    },

    /** localStorage 가 비어 있으면 IndexedDB 사본을 가져온다 */
    recover: function () {
      if (S.memory) return Promise.resolve(S.memory);
      return idbGet().then(function (v) {
        if (v && typeof v === 'object' && v.v === SAVE_V) {
          S.memory = v;
          try { global.localStorage.setItem(LS_KEY, JSON.stringify(v)); } catch (e) { /* ignore */ }
          return v;
        }
        return null;
      });
    },

    save: function (state) {
      if (!state) return;
      S.memory = state;
      S.memoryAt = Date.now();
      var json;
      try { json = JSON.stringify(state); } catch (e) { return; }
      try { global.localStorage.setItem(LS_KEY, json); } catch (e) { /* ignore */ }
      idbPut(state);
    },

    /** 판만 지운다. 최고 점수는 남는다. */
    clear: function () {
      S.memory = null;
      try { global.localStorage.removeItem(LS_KEY); } catch (e) { /* ignore */ }
      idbPut(null);
    },

    get best() { return S._best || 0; },
    set best(v) {
      v = Math.max(0, Math.round(v) || 0);
      if (v <= (S._best || 0)) return;
      S._best = v;
      try { global.localStorage.setItem(LS_BEST, String(v)); } catch (e) { /* ignore */ }
    },

    get muted() { return !!S._muted; },
    set muted(v) {
      S._muted = !!v;
      try {
        if (v) global.localStorage.setItem(LS_MUTE, '1');
        else global.localStorage.removeItem(LS_MUTE);
      } catch (e) { /* ignore */ }
    }
  };

  S.saveVersion = SAVE_V;
  WM.store = S;
})(window);

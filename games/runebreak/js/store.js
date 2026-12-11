/* =====================================================================
   RUNEBREAK — 저장 (IndexedDB + localStorage fallback)
   ---------------------------------------------------------------
   * 원본 저장: IndexedDB 'runebreak' > 'save' > 'progress'
   * 설정/간단 플래그와 포털 배지: localStorage
   * schemaVersion 으로 확장·마이그레이션
   * 로그인 없음 — 모든 기록은 이 브라우저에만 남는다.
   ===================================================================== */
(function (global) {
  'use strict';

  var DB_NAME = 'runebreak';
  var DB_VERSION = 1;
  var STORE = 'save';
  var KEY = 'progress';
  var LS_SAVE = 'rb.save.v1';
  var LS_QUICK = 'rb.quick.v1';
  var LS_SETTINGS = 'rb.settings.v1';
  var SCHEMA = 1;

  function defaults() {
    return {
      gameId: 'runebreak',
      schemaVersion: SCHEMA,
      currentStage: 1,
      unlockedStage: 1,
      stageStars: {},
      bestScores: {},
      coins: 0,
      settings: { sound: true },
      lastSavedAt: null
    };
  }

  function migrate(raw) {
    var out = defaults();
    if (!raw || typeof raw !== 'object') return out;
    if (typeof raw.currentStage === 'number') out.currentStage = raw.currentStage;
    if (typeof raw.unlockedStage === 'number') out.unlockedStage = raw.unlockedStage;
    if (raw.stageStars && typeof raw.stageStars === 'object') out.stageStars = raw.stageStars;
    if (raw.bestScores && typeof raw.bestScores === 'object') out.bestScores = raw.bestScores;
    if (typeof raw.coins === 'number') out.coins = raw.coins;
    if (raw.settings && typeof raw.settings === 'object') {
      out.settings.sound = raw.settings.sound !== false;
    }
    out.lastSavedAt = raw.lastSavedAt || null;
    out.schemaVersion = SCHEMA;
    return out;
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) { reject(new Error('no-idb')); return; }
      var done = false;
      var timer = setTimeout(function () { if (!done) { done = true; reject(new Error('idb-timeout')); } }, 2500);
      var req;
      try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { clearTimeout(timer); reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      req.onsuccess = function () {
        if (done) { try { req.result.close(); } catch (e) {} return; }
        done = true; clearTimeout(timer); resolve(req.result);
      };
      req.onerror = function () {
        if (done) return;
        done = true; clearTimeout(timer); reject(req.error || new Error('idb-error'));
      };
      req.onblocked = function () {
        if (done) return;
        done = true; clearTimeout(timer); reject(new Error('idb-blocked'));
      };
    });
  }

  function readLS(key) {
    try {
      var raw = global.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  function writeLS(key, value) {
    try { global.localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  var Store = {
    defaults: defaults,
    migrate: migrate,
    LS_QUICK: LS_QUICK,

    load: function () {
      var self = this;
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx, req;
          try {
            tx = db.transaction(STORE, 'readonly');
            req = tx.objectStore(STORE).get(KEY);
          } catch (e) { db.close(); resolve(migrate(readLS(LS_SAVE))); return; }
          req.onsuccess = function () { db.close(); resolve(migrate(req.result || readLS(LS_SAVE))); };
          req.onerror = function () { db.close(); resolve(migrate(readLS(LS_SAVE))); };
        });
      }).catch(function () {
        return migrate(readLS(LS_SAVE));
      }).then(function (p) {
        // 설정은 localStorage 우선(빠른 토글)
        var s = readLS(LS_SETTINGS);
        if (s && typeof s.sound === 'boolean') p.settings.sound = s.sound;
        self.writeQuick(p);
        return p;
      });
    },

    save: function (progress) {
      progress.schemaVersion = SCHEMA;
      progress.gameId = 'runebreak';
      progress.lastSavedAt = new Date().toISOString();
      writeLS(LS_SAVE, progress);
      writeLS(LS_SETTINGS, progress.settings || { sound: true });
      this.writeQuick(progress);
      var data = JSON.parse(JSON.stringify(progress));
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx;
          try { tx = db.transaction(STORE, 'readwrite'); }
          catch (e) { db.close(); resolve(false); return; }
          tx.objectStore(STORE).put(data, KEY);
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { db.close(); resolve(false); };
          tx.onabort = function () { db.close(); resolve(false); };
        });
      }).catch(function () { return true; });
    },

    /* 포털 카드 배지용 요약 (localStorage) */
    writeQuick: function (p) {
      var stars = 0;
      for (var k in p.stageStars) if (Object.prototype.hasOwnProperty.call(p.stageStars, k)) stars += p.stageStars[k] || 0;
      writeLS(LS_QUICK, {
        gameId: 'runebreak',
        currentStage: p.currentStage,
        unlockedStage: p.unlockedStage,
        stars: stars,
        cleared: Object.keys(p.stageStars || {}).length,
        coins: p.coins,
        savedAt: new Date().toISOString()
      });
    },

    setSound: function (on) {
      var s = readLS(LS_SETTINGS) || {};
      s.sound = !!on;
      writeLS(LS_SETTINGS, s);
    },

    readQuick: function () { return readLS(LS_QUICK); },

    /* 브라우저에 "이 사이트 기록은 지우지 마세요" 요청 (거절·미지원이여도 그냥 넘어간다).
       IndexedDB 는 저장 공간이 모자라면 브라우저가 지울 수 있어서, 백업인 localStorage 와
       함께 살아남도록 저장 영구 보관을 한 번 청해 둔다. */
    askPersist: function () {
      try {
        var st = global.navigator && global.navigator.storage;
        if (!st || !st.persist) return;
        if (st.persisted) {
          st.persisted().then(function (ok) {
            if (!ok) { try { st.persist(); } catch (e) {} }
          }).catch(function () {});
        } else {
          st.persist();
        }
      } catch (e) {}
    },

    /** 테스트·복구용 */
    clear: function () {
      try { global.localStorage.removeItem(LS_SAVE); global.localStorage.removeItem(LS_QUICK); } catch (e) {}
      return openDB().then(function (db) {
        return new Promise(function (resolve) {
          var tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).delete(KEY);
          tx.oncomplete = function () { db.close(); resolve(true); };
          tx.onerror = function () { db.close(); resolve(false); };
        });
      }).catch(function () { return false; });
    }
  };

  global.RB = global.RB || {};
  global.RB.Store = Store;
})(window);

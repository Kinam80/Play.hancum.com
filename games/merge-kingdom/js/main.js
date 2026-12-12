/* =====================================================================
   MERGE KINGDOM — 시작
   ===================================================================== */
(function (global) {
  'use strict';

  function start() {
    var MK = global.MK;
    if (!MK || !MK.UI) return;

    // 첫 터치에서 오디오를 깨운다 (iOS/안드로이드 자동재생 정책)
    function wake() {
      MK.Audio.init();
      if (MK.Audio.ctx && MK.Audio.ctx.state === 'suspended') {
        MK.Audio.ctx.resume().catch(function () {});
      }
    }
    global.addEventListener('pointerdown', wake, { once: true, passive: true });
    global.addEventListener('keydown', wake, { once: true });

    MK.UI.boot();

    // 검증·디버그용 (사용자 화면에는 영향 없음)
    global.__mk = {
      engine: MK.Engine,
      ui: MK.UI,
      art: MK.Art,
      audio: MK.Audio,
      store: MK.Store,
      state: function () { return MK.Engine.state; },
      produce: function (id) { return MK.Engine.produce(id); },
      move: function (a, b) { return MK.Engine.moveOrMerge(a, b); },
      give: function (id, n) { MK.Engine.debug.give(id, n); },
      level: function (n) { MK.Engine.debug.level(n); },
      gold: function (n) { MK.Engine.debug.gold(n); },
      build: function (id) { MK.Engine.debug.build(id); },
      save: function () { MK.UI.saveNow(); },
      summary: function () {
        var s = MK.Engine.state;
        var counts = {};
        s.board.forEach(function (it) { if (it) counts[it.id] = (counts[it.id] || 0) + 1; });
        return {
          level: s.level, gold: s.gold, energy: MK.Engine.energy(),
          filled: s.board.filter(Boolean).length, empty: s.board.filter(function (x) { return !x; }).length,
          items: counts, buildings: s.buildings, quest: MK.Engine.quest().def ? MK.Engine.quest().def.id : null,
          questIdx: s.questIdx, regions: s.regions, storage: s.storage.length,
          merges: s.stats.merges, produced: s.stats.produced
        };
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})(window);

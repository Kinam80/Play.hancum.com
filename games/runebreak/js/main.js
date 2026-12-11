/* =====================================================================
   RUNEBREAK — 시작점
   스테이지/유물 JSON 을 읽어 게임을 띄운다. (로그인·서버 없음)
   ===================================================================== */
(function (global) {
  'use strict';

  function fail(message) {
    var app = document.getElementById('app');
    if (!app) return;
    app.innerHTML =
      '<main class="screen" style="align-items:center;justify-content:center;text-align:center;padding:28px">' +
      '<div style="max-width:340px">' +
      '<h1 style="font-size:22px;margin:0 0 10px;color:#ffe6ac">룬을 불러오지 못했어요</h1>' +
      '<p style="font-size:13px;line-height:1.7;color:#bcb0d4;margin:0 0 18px">' + message + '</p>' +
      '<button type="button" class="btn btn-primary" style="width:100%" onclick="location.reload()">다시 시도</button>' +
      '<p style="margin-top:18px"><a href="../../" style="color:#e8b451;font-size:12px">← 전체 게임으로</a></p>' +
      '</div></main>';
  }

  function boot() {
    if (!global.fetch) { fail('이 브라우저에서는 게임 데이터를 읽을 수 없습니다.'); return; }
    if (global.RB.Store && global.RB.Store.askPersist) global.RB.Store.askPersist();
    Promise.all([
      fetch('data/stages.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('stages ' + r.status);
        return r.json();
      }),
      fetch('data/relics.json', { cache: 'no-cache' }).then(function (r) {
        if (!r.ok) throw new Error('relics ' + r.status);
        return r.json();
      })
    ]).then(function (res) {
      var data = res[0];
      var relics = res[1];
      var groups = data && data.difficulties ? data.difficulties : null;
      if (!groups) {
        // 예전 형식(단일 stages 배열)도 읽는다
        groups = { easy: (data && data.stages) || [] };
      }
      if (!groups.easy || !groups.easy.length) throw new Error('empty stages');
      global.RB.Relics.load(relics);
      return global.RB.UI.init(groups, relics);
    }).then(function () {
      document.body.classList.add('ready');
    }).catch(function (err) {
      if (global.console && console.error) console.error('[runebreak] boot failed', err);
      fail('게임 데이터를 읽는 중 문제가 생겼습니다. 잠시 후 다시 시도해 주세요.');
    });
  }

  global.RB = global.RB || {};
  global.RB.debug = {
    verifyAll: function () {
      return global.RB.Solver.verifyStages(global.RB.UI.stages, global.RB.Rules);
    },
    state: function () {
      return {
        screen: global.RB.UI.el.screenGame.hidden ? 'select' : 'game',
        stage: global.RB.UI.stage && global.RB.UI.stage.id,
        engine: global.RB.Engine.state,
        score: global.RB.Engine.score,
        inv: global.RB.Engine.rs ? global.RB.Engine.rs.inv.length : 0,
        remaining: global.RB.Engine.rs ? global.RB.Engine.remaining() : 0
      };
    },
    open: function (id) { global.RB.UI.openStage(id); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window);

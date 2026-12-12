/* 수박 합치기 — 시작 */
(function () {
  'use strict';
  function go() {
    try {
      window.WM.ui.init();
    } catch (e) {
      var b = document.getElementById('boot');
      if (b) b.classList.add('done');
      // 화면이 비어 보이지 않도록 최소한의 안내
      var w = document.getElementById('boardWrap');
      if (w && !w.querySelector('.fatal')) {
        var p = document.createElement('p');
        p.className = 'fatal';
        p.textContent = '게임을 불러오지 못했어요. 잠시 뒤 새로고침해 주세요.';
        w.appendChild(p);
      }
      if (window.console) console.error(e);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', go);
  } else {
    go();
  }
})();

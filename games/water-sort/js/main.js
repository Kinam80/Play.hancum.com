/* COLOR WATER SORT — 시작 */
(function () {
  'use strict';
  function boot() {
    if (window.WSGame) window.WSGame.init();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

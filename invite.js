/* =====================================================================
   Play.hancum — 친구에게 초대하기
   ---------------------------------------------------------------------
   · <button data-invite="cross-stitch"> 처럼 게임 id만 적어 두면 됩니다.
   · 휴대폰에서는 navigator.share 로 카카오톡·메시지 같은 공유 시트를 띄우고,
     지원하지 않는 브라우저(데스크톱 등)에서는 링크를 복사한 뒤 토스트로 알립니다.
   · 공유를 취소(AbortError)한 경우에는 아무 것도 하지 않습니다.
   ===================================================================== */
(function () {
  'use strict';

  var ORIGIN = 'https://play.hancum.com';

  /* 게임별 초대 문구 — url 은 ORIGIN + path */
  var INVITES = {
    portal: {
      path: '/',
      title: 'Play.hancum — 로그인 없이 바로 즐기는 웹게임',
      text: '로그인 없이 바로 즐기는 무료 웹게임, 같이 해 봐요!'
    },
    'cross-stitch': {
      path: '/games/cross-stitch/',
      title: '십자수 — 숫자로 놓는 한 땀',
      text: '숫자를 따라 한 땀 한 땀 채우는 십자수, 도안 300개를 같이 완성해 봐요!'
    },
    'gem-stitch': {
      path: '/games/gem-stitch/',
      title: '보석 십자수 — 반짝이는 보석 다이아몬드 페인팅',
      text: '숫자대로 반짝이는 보석을 톡톡 박아 그림을 완성하는 보석 십자수, 같이 해 봐요!'
    },
    runebreak: {
      path: '/games/runebreak/',
      title: '룬브레이크 — 겹친 룬을 깨우는 퍼즐',
      text: '겹친 유물을 꺼내 같은 룬 3개를 맞추는 퍼즐, 300 스테이지에 같이 도전해 봐요!'
    },
    'merge-kingdom': {
      path: '/games/merge-kingdom/',
      title: '머지 킹덤 — 작은 마을에서 위대한 왕국으로',
      text: '나무·석재·식량을 합쳐 왕국을 키우는 머지 퍼즐, 같이 키워 봐요!'
    },
    'water-sort': {
      path: '/games/water-sort/',
      title: '컬러 워터 소트 — 색을 정리하는 물감 퍼즐',
      text: '병에 섞인 색을 같은 색끼리 모으는 힐링 퍼즐, 300 스테이지 같이 풀어 봐요!'
    },
    'arrow-puzzle': {
      path: '/games/arrow-puzzle/',
      title: '화살표 퍼즐 — 꼬불꼬불 화살표를 빼내는 퍼즐',
      text: '판에 얽힌 화살표를 눌러 스르르 빼내는 힐링 퍼즐, 이지·노멀·하드·헬 400 스테이지 같이 풀어 봐요!'
    },
    'tangle-untie': {
      path: '/games/tangle-untie/',
      title: '꼬인 실 풀기 — 얽힌 실을 톡톡 풀어 정리하는 퍼즐',
      text: '판에 얽힌 실끝을 빈 구멍으로 옮겨 교차를 하나씩 푸는 힐링 퍼즐, 이지·노멀·하드·헬 400 스테이지 같이 풀어 봐요!'
    },
    watermelon: {
      path: '/games/watermelon/',
      title: '수박 합치기 — 과일을 합쳐 수박 만들기',
      text: '체리부터 수박까지, 같은 과일을 끌어다 합치는 과일 퍼즐! 같이 해 봐요.'
    },
    'screw-jam': {
      path: '/games/screw-jam/',
      title: '나사 풀기 퍼즐 — 겹친 판을 나사로 풀어 떨어뜨리는 퍼즐',
      text: '가려지지 않은 나사를 톡 눌러 같은 색 상자에 담으면 판이 스르르 떨어지는 퍼즐, 쉬움·노멀·하드·헬 400 스테이지 같이 풀어 봐요!'
    },
    'car-out': {
      path: '/games/car-out/',
      title: '주차장 탈출 — 차를 톡 눌러 막힌 주차장을 비우는 퍼즐',
      text: '차가 바라보는 쪽 앞길이 트였으면 톡 눌러 빼내는 주차장 퍼즐! 네 모드에 400판이나 있어요, 같이 해 봐요.'
    },
    matgo: {
      path: '/matgo/',
      title: '치매예방 한판 맞고 — AI 맞고 · 친구 초대 1:1 화투',
      text: '큰 글씨, 큰 패로 즐기는 치매예방 두뇌 훈련 무료 화투, 한판 맞고! 같이 한 판 해 봐요.'
    },
    'bus-404': {
      path: '/games/bus-404/',
      title: '404번 막차 — 안개 낀 국도 심야버스 판별 게임',
      text: '새벽 국도 404호선, 정상 승객은 태우고 이상한 손님은 문을 닫아 막는 심야버스 판별 게임! 같이 한 대 해 봐요.'
    }
  };

  /* ------------------------------------------------------------ 토스트 */
  var toastEl = null;
  var toastTimer = 0;

  function ensureToast() {
    if (toastEl && toastEl.parentNode) return toastEl;
    toastEl = document.createElement('div');
    toastEl.className = 'ph-invite-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.innerHTML =
      '<span class="ph-invite-mark" aria-hidden="true">💌</span>' +
      '<span><span class="ph-invite-tt"></span><span class="ph-invite-sub"></span></span>';
    document.body.appendChild(toastEl);
    return toastEl;
  }

  function showToast(title, sub, icon) {
    var el = ensureToast();
    el.querySelector('.ph-invite-mark').textContent = icon || '💌';
    el.querySelector('.ph-invite-tt').textContent = title;
    var subEl = el.querySelector('.ph-invite-sub');
    subEl.textContent = sub || '';
    subEl.style.display = sub ? 'block' : 'none';
    /* 다시 띄울 때도 애니메이션이 이어지도록 한 프레임 쉬어 갑니다 */
    el.classList.remove('is-on');
    void el.offsetWidth;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-on'); }, 2800);
  }

  /* ------------------------------------------------------------ 복사 */
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;pointer-events:none';
    document.body.appendChild(ta);
    var ok = false;
    try {
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () { return true; },
        function () { return legacyCopy(text); }
      );
    }
    return Promise.resolve(legacyCopy(text));
  }

  function tellCopied(url) {
    copyText(url).then(function (ok) {
      if (ok) {
        showToast('초대 링크가 복사되었어요!', '친구에게 붙여넣어 보세요');
      } else {
        showToast('링크를 복사하지 못했어요', '주소창의 주소를 복사해 친구에게 보내 주세요');
      }
    });
  }

  /* ------------------------------------------------------------ 도전장 공유 */
  /* 결과·클리어 화면에서 부릅니다. text 에는 그 판의 실제 기록이 담긴 문구가 들어오고,
     뒤에 게임 주소를 붙여 navigator.share 로 보내거나 클립보드에 복사합니다. */
  function tellChallengeCopied(msg) {
    copyText(msg).then(function (ok) {
      if (ok) {
        showToast('도전장이 복사됐어요!', '친구에게 붙여넣어 도전해 보세요', '📣');
      } else {
        showToast('도전장을 복사하지 못했어요', '주소창의 주소를 복사해 친구에게 보내 주세요', '📣');
      }
    });
  }

  function challenge(key, text, btn) {
    var info = INVITES[key] || INVITES.portal;
    var url = ORIGIN + info.path;
    var base = String(text || info.text).replace(/\s+$/, '');
    var msg = base + ' 👉 ' + url;

    if (btn) {
      btn.classList.add('is-pressed');
      setTimeout(function () { btn.classList.remove('is-pressed'); }, 220);
    }

    if (navigator.share) {
      var data = { title: info.title, text: msg };
      var can = true;
      if (navigator.canShare) {
        try { can = navigator.canShare(data); } catch (e) { can = false; }
      }
      if (can) {
        try {
          navigator.share(data).then(null, function (err) {
            /* 사용자가 공유 시트를 닫은 경우는 조용히 넘어갑니다 */
            if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
            tellChallengeCopied(msg);
          });
          return;
        } catch (e) {
          /* 공유 호출 자체가 막힌 브라우저는 복사로 넘어갑니다 */
        }
      }
    }
    tellChallengeCopied(msg);
  }

  /* ------------------------------------------------------------ 공유 */
  function invite(key, btn) {
    var info = INVITES[key] || INVITES.portal;
    var url = ORIGIN + info.path;
    var data = { title: info.title, text: info.text, url: url };

    if (btn) {
      btn.classList.add('is-pressed');
      setTimeout(function () { btn.classList.remove('is-pressed'); }, 220);
    }

    if (navigator.share) {
      var can = true;
      if (navigator.canShare) {
        try { can = navigator.canShare(data); } catch (e) { can = false; }
      }
      if (can) {
        try {
          navigator.share(data).then(null, function (err) {
            /* 사용자가 공유 시트를 닫은 경우는 조용히 넘어갑니다 */
            if (err && (err.name === 'AbortError' || err.name === 'NotAllowedError')) return;
            tellCopied(url);
          });
          return;
        } catch (e) {
          /* 공유 호출 자체가 막힌 브라우저는 복사로 넘어갑니다 */
        }
      }
    }
    tellCopied(url);
  }

  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document) {
      if (t.getAttribute && t.hasAttribute && t.hasAttribute('data-challenge')) {
        e.preventDefault();
        challenge(t.getAttribute('data-challenge'), t.getAttribute('data-challenge-text') || '', t);
        return;
      }
      if (t.getAttribute && t.hasAttribute && t.hasAttribute('data-invite')) {
        e.preventDefault();
        invite(t.getAttribute('data-invite'), t);
        return;
      }
      t = t.parentNode;
    }
  });

  /* 테스트·다른 스크립트에서 부를 수 있게 열어 둡니다 */
  window.phInvite = invite;
  window.phChallenge = challenge;
})();

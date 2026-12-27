/* =====================================================================
   🍢 골목 분식집 타이쿤 — 게임 로직 (100% 오리지널 · 이미지 0장 · 합성음)
   · 1~5일차 성장 스테이지 → 5일차 ★1 클리어 시 무한 경영 모드(6일차~) 해금
   · 3일차부터 오늘의 이벤트, 6일차~ 매 영업일 랜덤 이벤트 5종
   · 조리대 4종 병렬 조리 · 황금 타이밍(3초, 팁 1.5배) · 부분 서빙 인내심 +25%
   · 동전 더미 탭 수거 → 다음 손님 입장 · 6초 콤보 +500원 · 업그레이드 4축 × Lv.5
   ===================================================================== */
(function () {
  'use strict';

  /* ============================================================
   * 1. 데이터 · 상수
   * ============================================================ */
  const SAVE_KEY = 'bunsik.save.v1';
  const GOLD_WINDOW = 3.0;       // 완성 직후 반짝 황금 타이밍(초)
  const GOLD_TIP_RATE = 0.125;   // 황금 서빙 시 판매 팁 1.5배(25% → 37.5%)가 되도록 더해 주는 차액
  const BASE_TIP_RATE = 0.25;    // 만족 팁 25%
  const COMBO_WINDOW = 6.0;      // 6초 내 다음 주문 완료
  const COMBO_BONUS = 500;       // 콤보 스텝당 +500원 (최대 5연속 누적 +2,500원)
  const MAX_COMBO = 5;
  const PARTIAL_HEAL = 0.25;     // 부분 서빙 시 인내심 +25%
  const MAX_LV = 5;
  const INF_GROWTH = 1.12;       // 무한 경영 목표 매출 증가 곡선 (완만한 +12%)
  const INF_TIME = 75;

  const MENUS = {
    tteok:  { id: 'tteok',  name: '떡볶이',   cook: 3.2, price: 4000, unlockDay: 1 },
    odeng:  { id: 'odeng',  name: '어묵탕',   cook: 2.0, price: 3000, unlockDay: 1 },
    kimbap: { id: 'kimbap', name: '김밥',     cook: 2.8, price: 4500, unlockDay: 2 },
    fry:    { id: 'fry',    name: '모듬튀김', cook: 4.0, price: 5000, unlockDay: 3 },
  };
  const MENU_IDS = ['tteok', 'odeng', 'kimbap', 'fry'];

  const CUSTOMERS = {
    student: { id: 'student', name: '동네 학생',       patience: 12.5, weight: 34, tipMult: 1.0  },
    worker:  { id: 'worker',  name: '바쁜 직장인',     patience: 9.0,  weight: 22, tipMult: 1.35 },
    grandma: { id: 'grandma', name: '단골 할머니',     patience: 17.0, weight: 18, tipMult: 1.0  },
    kid:     { id: 'kid',     name: '꼬마 손님',       patience: 14.0, weight: 20, tipMult: 1.0  },
    golden:  { id: 'golden',  name: '황금 단골 아저씨', patience: 12.0, weight: 6,  tipMult: 2.0  },
  };

  const EVENTS = {
    normal: {
      id: 'normal', icon: '🌤️', name: '평온한 평일',
      desc: '특별한 일 없이 평온한 장사 날이에요.',
      weight: {}, price: {}, golden: 1, tip: 1, patience: 1, cook: 1, arrival: 1, setAdd: 0, combo: 1,
    },
    rain: {
      id: 'rain', icon: '☔', name: '비 오는 날',
      desc: '어묵·떡볶이 주문이 몰려요! 두 메뉴는 판매가 ×1.3',
      weight: { tteok: 2.5, odeng: 2.5 }, price: { tteok: 1.3, odeng: 1.3 }, golden: 1, tip: 1, patience: 1, cook: 1, arrival: 1, setAdd: 0, combo: 1,
    },
    school: {
      id: 'school', icon: '🏫', name: '하교 러시',
      desc: '학생·꼬마 손님이 몰려오고 세트 주문이 늘어요! 콤보 보너스 ×1.5',
      weight: { student: 3, kid: 2 }, price: {}, golden: 1, tip: 1, patience: 1, cook: 1, arrival: 1, setAdd: 0.25, combo: 1.5,
    },
    tv: {
      id: 'tv', icon: '📺', name: '동네 맛집 방송',
      desc: '황금 단골 아저씨 등장 확률 ×2.5! 만족 팁도 ×1.5',
      weight: {}, price: {}, golden: 2.5, tip: 1.5, patience: 1, cook: 1, arrival: 1, setAdd: 0, combo: 1,
    },
    picnic: {
      id: 'picnic', icon: '🌸', name: '소풍 단체 손님',
      desc: '김밥 주문이 몰려요! 오늘은 손님 인내심 +20%',
      weight: { kimbap: 3 }, price: {}, golden: 1, tip: 1, patience: 1.2, cook: 1, arrival: 1, setAdd: 0, combo: 1,
    },
    fever: {
      id: 'fever', icon: '🔥', name: '황금 피버 타임',
      desc: '전 메뉴 조리 속도 +25%! 손님 입장도 부쩍 빨라져요',
      weight: {}, price: {}, golden: 1, tip: 1, patience: 1, cook: 0.8, arrival: 0.65, setAdd: 0, combo: 1,
    },
  };
  const INF_EVENTS = ['rain', 'school', 'tv', 'picnic', 'fever'];

  function tipPct(lv) { return Math.round(Math.max(0.25, 0.5 - 0.05 * lv) * 100); }
  const UPGRADES = [
    {
      id: 'speed', icon: '🔥', color: '#ffe3d2', name: '화구·조리 속도',
      costs: [18000, 38000, 68000, 140000, 260000],
      eff: function (lv) { return '조리 -' + (15 * lv) + '%'; },
      next: function (lv) { return '조리 -' + (15 * (lv + 1)) + '%'; },
    },
    {
      id: 'plates', icon: '🍽️', color: '#e2efff', name: '보온 대기 접시',
      costs: [22000, 46000, 80000, 155000, 290000],
      eff: function (lv) { return '대기 접시 ' + (1 + lv) + '개'; },
      next: function (lv) { return '대기 접시 ' + (2 + lv) + '개'; },
    },
    {
      id: 'price', icon: '💰', color: '#fff1c9', name: '양념·재료 업',
      costs: [20000, 42000, 75000, 145000, 270000],
      eff: function (lv) { return '판매가 +' + fmt(1000 * lv) + '원'; },
      next: function (lv) { return '판매가 +' + fmt(1000 * (lv + 1)) + '원'; },
    },
    {
      id: 'service', icon: '😊', color: '#e5f6e2', name: '친절 서비스',
      costs: [16000, 34000, 60000, 120000, 220000],
      eff: function (lv) { return '인내심 +' + (2.5 * lv) + '초·팁 ' + tipPct(lv) + '%'; },
      next: function (lv) { return '+' + (2.5 * (lv + 1)) + '초·팁 ' + tipPct(lv + 1) + '%'; },
      nextFull: function (lv) { return '인내심 +' + (2.5 * (lv + 1)) + '초·팁 ' + tipPct(lv + 1) + '%'; },
    },
  ];
  const UP_IDS = ['speed', 'plates', 'price', 'service'];

  // 1~5일차 성장 스테이지 (설계 기준서 표 그대로)
  const GROWTH_DAYS = {
    1: { time: 60, slots: 2, mix: [[1, 1.00]],             targets: [32000, 44000, 56000],   fixedEvent: 'normal', arrival: 5.5 },
    2: { time: 60, slots: 3, mix: [[1, 0.60], [2, 0.40]],  targets: [55000, 72000, 90000],   fixedEvent: 'normal', arrival: 5.0 },
    3: { time: 65, slots: 3, mix: [[1, 0.40], [2, 0.60]],  targets: [82000, 106000, 132000], fixedEvent: 'rain',   arrival: 4.8 },
    4: { time: 70, slots: 3, mix: [[2, 0.65], [3, 0.35]],  targets: [115000, 145000, 178000], fixedEvent: 'tv',    arrival: 4.8 },
    5: { time: 75, slots: 3, mix: [[2, 0.40], [3, 0.60]],  targets: [150000, 188000, 230000], fixedEvent: 'fever', arrival: 5.2 },
  };

  function targetsForDay(day) {
    if (day <= 5) return GROWTH_DAYS[day].targets.slice();
    let base = 150000;
    for (let d = 6; d <= day; d++) base = Math.round(base * INF_GROWTH / 1000) * 1000;
    return [base, Math.round(base * 1.25 / 1000) * 1000, Math.round(base * 1.53 / 1000) * 1000];
  }

  function dayConfig(day) {
    if (day <= 5) {
      const g = GROWTH_DAYS[day];
      return {
        day: day, time: g.time, slots: g.slots, mix: g.mix, targets: g.targets.slice(),
        arrival: g.arrival, menus: MENU_IDS.filter(function (m) { return MENUS[m].unlockDay <= day; }),
        fixedEvent: g.fixedEvent, infinite: false,
      };
    }
    return {
      day: day, time: INF_TIME, slots: 3, mix: [[2, 0.30], [3, 0.70]], targets: targetsForDay(day),
      arrival: Math.max(2.2, 3.8 - 0.06 * (day - 6)), menus: MENU_IDS.slice(),
      fixedEvent: null, infinite: true,
    };
  }

  /* ============================================================
   * 2. 유틸
   * ============================================================ */
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function won(n) { return '₩' + fmt(n); }
  function r10(x) { return Math.round(x / 10) * 10; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function starsFor(rev, targets) { return rev >= targets[2] ? 3 : rev >= targets[1] ? 2 : rev >= targets[0] ? 1 : 0; }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }

  /* ============================================================
   * 3. 저장 (localStorage bunsik.save.v1)
   * ============================================================ */
  function freshSave() {
    return {
      v: 1, day: 1, coins: 0,
      upgrades: { speed: 0, plates: 0, price: 0, service: 0 },
      best: {}, sound: true, infiniteUnlocked: false, maxDayReached: 1, totalEarned: 0,
    };
  }
  function loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return freshSave();
      const d = JSON.parse(raw);
      if (!d || d.v !== 1) return freshSave();
      const s = freshSave();
      s.day = clamp(parseInt(d.day, 10) || 1, 1, 9999);
      s.coins = Math.max(0, parseInt(d.coins, 10) || 0);
      if (d.upgrades && typeof d.upgrades === 'object') {
        for (const k of UP_IDS) s.upgrades[k] = clamp(parseInt(d.upgrades[k], 10) || 0, 0, MAX_LV);
      }
      if (d.best && typeof d.best === 'object') {
        for (const k of Object.keys(d.best)) {
          const dn = parseInt(k, 10);
          if (dn >= 1 && dn <= 999 && d.best[k] && typeof d.best[k] === 'object') {
            s.best[String(dn)] = {
              stars: clamp(parseInt(d.best[k].stars, 10) || 0, 0, 3),
              revenue: Math.max(0, parseInt(d.best[k].revenue, 10) || 0),
            };
          }
        }
      }
      s.sound = d.sound !== false;
      s.infiniteUnlocked = !!d.infiniteUnlocked;
      if (s.day >= 6) s.infiniteUnlocked = true;
      s.maxDayReached = Math.max(s.day, parseInt(d.maxDayReached, 10) || 1);
      s.totalEarned = Math.max(0, parseInt(d.totalEarned, 10) || 0);
      return s;
    } catch (e) { return freshSave(); }
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  /* ============================================================
   * 4. SVG 아트 (전부 이 파일에서 직접 그림 · 외부 이미지 0장)
   * ============================================================ */
  function signboardSvg() {
    return '' +
      '<svg viewBox="0 0 320 136" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      // 끈
      '<path d="M84 0 L88 22 M236 0 L232 22" stroke="#6b4426" stroke-width="4" stroke-linecap="round"/>' +
      // 차양 (빨강·크림 줄무늬)
      '<clipPath id="awnClip"><path d="M18 20 Q160 0 302 20 L296 44 Q160 26 24 44 Z"/></clipPath>' +
      '<path d="M18 20 Q160 0 302 20 L296 44 Q160 26 24 44 Z" fill="#e8452c"/>' +
      '<g clip-path="url(#awnClip)">' +
      '<rect x="52" y="0" width="30" height="60" fill="#fff5e6" transform="rotate(-5 67 30)"/>' +
      '<rect x="145" y="0" width="30" height="60" fill="#fff5e6"/>' +
      '<rect x="238" y="0" width="30" height="60" fill="#fff5e6" transform="rotate(5 253 30)"/>' +
      '</g>' +
      '<path d="M18 20 Q160 0 302 20 L296 44 Q160 26 24 44 Z" fill="none" stroke="#3a2416" stroke-width="4" stroke-linejoin="round"/>' +
      '<circle cx="160" cy="9" r="7" fill="#ffd23e" stroke="#3a2416" stroke-width="2.5"/>' +
      // 간판
      '<rect x="34" y="38" width="252" height="82" rx="16" fill="#fff3dc" stroke="#3a2416" stroke-width="5"/>' +
      '<rect x="42" y="46" width="236" height="66" rx="10" fill="none" stroke="#f0c48a" stroke-width="2.5" stroke-dasharray="7 5"/>' +
      '<text x="162" y="86" text-anchor="middle" font-size="34" font-weight="900" letter-spacing="-2" fill="#e8452c" font-family="Pretendard, \'Apple SD Gothic Neo\', \'Noto Sans KR\', sans-serif">골목 분식집</text>' +
      '<text x="162" y="103" text-anchor="middle" font-size="11" font-weight="800" letter-spacing="1.5" fill="#9a6a3a" font-family="Pretendard, \'Apple SD Gothic Neo\', \'Noto Sans KR\', sans-serif">떡볶이 · 어묵 · 김밥 · 튀김</text>' +
      // 왼쪽 떡볶이 냄비
      '<g transform="translate(50 54)">' +
      '<path d="M3 10 q-2 -5 1 -8 M10 9 q-2 -5 1 -8 M17 10 q-2 -5 1 -8" stroke="#d8b48c" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="10" cy="14" rx="11" ry="3.5" fill="#e8452c" stroke="#7a1f12" stroke-width="1.6"/>' +
      '<path d="M-1 14 h22 c-1 8 -5 12 -11 12 S0 22 -1 14z" fill="#fffaf2" stroke="#3a2416" stroke-width="2"/>' +
      '<rect x="3" y="11" width="7" height="4" rx="2" fill="#fff4e0" transform="rotate(-10 6 13)"/>' +
      '<rect x="10" y="11" width="7" height="4" rx="2" fill="#fff4e0" transform="rotate(9 13 13)"/>' +
      '</g>' +
      // 오른쪽 어묵 꼬치
      '<g transform="translate(252 52)">' +
      '<path d="M3 12 q-2 -5 1 -8 M19 12 q-2 -5 1 -8" stroke="#d8b48c" stroke-width="2.2" fill="none" stroke-linecap="round"/>' +
      '<line x1="11" y1="2" x2="11" y2="34" stroke="#a86f34" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M3 10 q8 -7 16 0 l1 13 q-9 5 -18 0z" fill="#f3c26b" stroke="#b77a20" stroke-width="1.8"/>' +
      '<path d="M6 18 q5 4 10 0" stroke="#d99a3f" stroke-width="1.6" fill="none"/>' +
      '</g>' +
      // 양쪽 등불
      '<g><line x1="16" y1="40" x2="16" y2="50" stroke="#6b4426" stroke-width="2.5"/><ellipse cx="16" cy="60" rx="8" ry="10" fill="#ffd76a" stroke="#3a2416" stroke-width="2.5"/><path d="M10 56 h12 M10 64 h12" stroke="#e8a53c" stroke-width="1.6"/></g>' +
      '<g><line x1="304" y1="40" x2="304" y2="50" stroke="#6b4426" stroke-width="2.5"/><ellipse cx="304" cy="60" rx="8" ry="10" fill="#ffd76a" stroke="#3a2416" stroke-width="2.5"/><path d="M298 56 h12 M298 64 h12" stroke="#e8a53c" stroke-width="1.6"/></g>' +
      '</svg>';
  }

  function menuSvg(menu) {
    if (menu === 'tteok') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
        '<path d="M20 13 q3 -4 0 -8 M32 12 q3 -4 0 -8 M44 13 q3 -4 0 -8" stroke="#d8c3a6" stroke-width="2.8" fill="none" stroke-linecap="round" opacity=".9"/>' +
        '<ellipse cx="32" cy="33" rx="23" ry="7.5" fill="#e8452c" stroke="#7a1f12" stroke-width="2.5"/>' +
        '<path d="M9 33 h46 c-1 15 -10 23 -23 23 S10 48 9 33z" fill="#fffaf2" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>' +
        '<rect x="17" y="27" width="13" height="8" rx="4" fill="#fff4e0" stroke="#b04a2a" stroke-width="1.6" transform="rotate(-12 23.5 31)"/>' +
        '<rect x="34" y="27" width="13" height="8" rx="4" fill="#fff4e0" stroke="#b04a2a" stroke-width="1.6" transform="rotate(10 40.5 31)"/>' +
        '<path d="M26 39 l9 -8 l9 8z" fill="#f6c26b" stroke="#b77a20" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<circle cx="19" cy="44" r="1.9" fill="#3f9c4f"/><circle cx="45" cy="45" r="1.9" fill="#3f9c4f"/><circle cx="32" cy="48" r="1.9" fill="#3f9c4f"/>' +
        '</svg>';
    }
    if (menu === 'odeng') {
      return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
        '<path d="M22 12 q3 -4 0 -8 M42 12 q3 -4 0 -8" stroke="#d8c3a6" stroke-width="2.8" fill="none" stroke-linecap="round" opacity=".9"/>' +
        '<line x1="27" y1="6" x2="28" y2="34" stroke="#a86f34" stroke-width="2.6" stroke-linecap="round"/>' +
        '<line x1="39" y1="6" x2="38" y2="34" stroke="#a86f34" stroke-width="2.6" stroke-linecap="round"/>' +
        '<path d="M20 15 q7 -7 14 0 l1 14 q-8 4 -16 0z" fill="#f3c26b" stroke="#b77a20" stroke-width="2" stroke-linejoin="round"/>' +
        '<path d="M32 15 q7 -7 14 0 l1 14 q-8 4 -16 0z" fill="#f6ce80" stroke="#b77a20" stroke-width="2" stroke-linejoin="round"/>' +
        '<ellipse cx="32" cy="33" rx="22" ry="6.5" fill="#f6e2b3" stroke="#b99354" stroke-width="2"/>' +
        '<path d="M10 33 h44 c-1 15 -10 23 -22 23 S11 48 10 33z" fill="#fffaf2" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>' +
        '<path d="M14 45 q18 8 36 0" stroke="#f2b6a0" stroke-width="2.2" fill="none"/>' +
        '<circle cx="22" cy="38" r="1.8" fill="#3f9c4f"/><circle cx="42" cy="39" r="1.8" fill="#3f9c4f"/>' +
        '</svg>';
    }
    if (menu === 'kimbap') {
      function slice(cx, cy, r, k) {
        const ri = r * 0.72, d = r * 0.3;
        return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="#243027"/>' +
          '<circle cx="' + cx + '" cy="' + cy + '" r="' + ri + '" fill="#fff8e8"/>' +
          '<circle cx="' + (cx - d) + '" cy="' + (cy - d * 0.6) + '" r="' + (r * 0.2) + '" fill="#f6c544"/>' +
          '<circle cx="' + (cx + d) + '" cy="' + (cy - d * 0.4) + '" r="' + (r * 0.2) + '" fill="#f08b3c"/>' +
          '<circle cx="' + cx + '" cy="' + (cy + d * 1.1) + '" r="' + (r * 0.2) + '" fill="#59b368"/>' +
          '<circle cx="' + (cx + d * 0.1) + '" cy="' + (cy - d * 1.25) + '" r="' + (r * 0.16) + '" fill="#f28b9b"/>' +
          '<circle cx="' + (cx + r * 0.35) + '" cy="' + (cy + r * 0.35) + '" r="1" fill="#3a2416" opacity=".6"/>' +
          '<circle cx="' + (cx - r * 0.3) + '" cy="' + (cy + r * 0.4) + '" r="1" fill="#3a2416" opacity=".6"/>' + (k ? '' : '');
      }
      return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
        slice(22, 38, 14) + slice(45, 27, 15) + slice(43, 49, 12) +
        '</svg>';
    }
    // fry
    return '<svg viewBox="0 0 64 64" aria-hidden="true">' +
      '<path d="M17 34 l9 -13 l7 5 l8 -9 l9 17z" fill="#fffaf0" stroke="#c9b08a" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M16 22 q10 -13 20 -5 q-3 10 -12 11 q-8 0 -8 -6z" fill="#f0a43c" stroke="#9a5a12" stroke-width="2.2"/>' +
      '<path d="M35 18 l7 -8 l4 5 l-6 7z" fill="#e8562c" stroke="#9a3212" stroke-width="1.6"/>' +
      '<circle cx="47" cy="20" r="6.5" fill="none" stroke="#f0b04a" stroke-width="4.6"/><circle cx="47" cy="20" r="6.5" fill="none" stroke="#9a5a12" stroke-width="1.2"/>' +
      '<rect x="22" y="31" width="9" height="14" rx="4.5" fill="#e8a23c" stroke="#9a5a12" stroke-width="2" transform="rotate(18 26 38)"/>' +
      '<path d="M11 34 l5 21 h32 l5 -21z" fill="#d99a52" stroke="#5a3220" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M18 36 l2 18 M26 36 l1 18 M38 36 l-1 18 M46 36 l-2 18" stroke="#8a5a2a" stroke-width="1.5" opacity=".65"/>' +
      '</svg>';
  }

  /* ---- 손님 캐릭터 5종 (표정: happy / wait / angry) ---- */
  function faceParts(mood, dy) {
    dy = dy || 0;
    const y = function (v) { return v + dy; };
    if (mood === 'happy') {
      return '<ellipse cx="40" cy="' + y(44) + '" rx="4.4" ry="5.2" fill="#fff"/><circle cx="40.6" cy="' + y(44.6) + '" r="3.1" fill="#2a1a10"/><circle cx="41.8" cy="' + y(43.2) + '" r="1.15" fill="#fff"/>' +
        '<ellipse cx="60" cy="' + y(44) + '" rx="4.4" ry="5.2" fill="#fff"/><circle cx="59.4" cy="' + y(44.6) + '" r="3.1" fill="#2a1a10"/><circle cx="58.2" cy="' + y(43.2) + '" r="1.15" fill="#fff"/>' +
        '<path d="M43 ' + y(54) + ' q7 8 14 0" fill="none" stroke="#3a2416" stroke-width="2.8" stroke-linecap="round"/>' +
        '<circle cx="32" cy="' + y(52) + '" r="4.4" fill="#ff8f8f" opacity=".55"/><circle cx="68" cy="' + y(52) + '" r="4.4" fill="#ff8f8f" opacity=".55"/>';
    }
    if (mood === 'wait') {
      return '<path d="M35 ' + y(35) + ' l9 3 M65 ' + y(35) + ' l-9 3" stroke="#3a2416" stroke-width="2.4" stroke-linecap="round"/>' +
        '<circle cx="40" cy="' + y(44) + '" r="3.2" fill="#2a1a10"/><circle cx="60" cy="' + y(44) + '" r="3.2" fill="#2a1a10"/>' +
        '<circle cx="41" cy="' + y(43) + '" r="1" fill="#fff"/><circle cx="61" cy="' + y(43) + '" r="1" fill="#fff"/>' +
        '<path d="M45 ' + y(55) + ' q5 -3 10 0" fill="none" stroke="#3a2416" stroke-width="2.6" stroke-linecap="round"/>';
    }
    // angry — 빨간 표정 + 땀 + 김
    return '<circle cx="50" cy="' + y(45) + '" r="24" fill="#ff4a3d" opacity=".26"/>' +
      '<path d="M34 ' + y(37) + ' l10 5 M66 ' + y(37) + ' l-10 5" stroke="#3a2416" stroke-width="3" stroke-linecap="round"/>' +
      '<circle cx="40" cy="' + y(45) + '" r="3.2" fill="#2a1a10"/><circle cx="60" cy="' + y(45) + '" r="3.2" fill="#2a1a10"/>' +
      '<circle cx="41" cy="' + y(44) + '" r="1" fill="#fff"/><circle cx="61" cy="' + y(44) + '" r="1" fill="#fff"/>' +
      '<path d="M44 ' + y(57) + ' q3 -4 6 0 q3 4 6 0" fill="none" stroke="#3a2416" stroke-width="2.6" stroke-linecap="round"/>' +
      '<path d="M77 ' + y(30) + ' q3.5 5.5 0 9 q-3.5 -3.5 0 -9z" fill="#6cc4ff" stroke="#2b8ad6" stroke-width="1.2"/>' +
      '<path d="M22 ' + y(28) + ' q-3.5 5.5 0 9 q3.5 -3.5 0 -9z" fill="#6cc4ff" stroke="#2b8ad6" stroke-width="1.2"/>' +
      '<path d="M74 ' + y(19) + ' q4 -4 8 0 M77 ' + y(12) + ' q4 -4 8 0" stroke="#b8a594" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/>';
  }

  function customerSvg(type, mood) {
    const F = faceParts(mood, type === 'kid' ? 5 : 0);
    if (type === 'student') {
      return '<svg viewBox="0 0 100 108" aria-hidden="true">' +
        '<path d="M22 108 q0 -26 10 -33 h36 q10 7 10 33z" fill="#2f3e6e" stroke="#1d2849" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M38 75 l12 14 l12 -14 q-6 -4 -12 -4 t-12 4z" fill="#fffaf2" stroke="#1d2849" stroke-width="2"/>' +
        '<path d="M50 82 l-3.5 9 l3.5 6 l3.5 -6z" fill="#e8452c"/>' +
        '<path d="M28 80 q-4 11 -2 24 M72 80 q4 11 2 24" stroke="#f6c343" stroke-width="4" fill="none" stroke-linecap="round"/>' +
        '<rect x="44" y="64" width="12" height="11" rx="4" fill="#f0c39c"/>' +
        '<circle cx="50" cy="44" r="26" fill="#ffe0bf" stroke="#3a2416" stroke-width="2.8"/>' +
        '<path d="M24 46 q-2 -26 26 -28 q28 2 26 28 q-6 -11 -14 -12 q-4 6 -12 4 q-8 -2 -12 -6 q-9 2 -14 14z" fill="#2a211d" stroke="#2a211d" stroke-width="2" stroke-linejoin="round"/>' +
        '<rect x="63" y="26" width="11" height="4.5" rx="2.2" fill="#ffd23e" transform="rotate(26 68 28)"/>' +
        F + '</svg>';
    }
    if (type === 'worker') {
      return '<svg viewBox="0 0 100 108" aria-hidden="true">' +
        '<path d="M24 108 q0 -24 9 -31 h34 q9 7 9 31z" fill="#f4f7fb" stroke="#3a2416" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M39 76 l11 13 l11 -13 q-5 -4 -11 -4 t-11 4z" fill="#dbe7f5" stroke="#3a2416" stroke-width="2"/>' +
        '<path d="M50 80 l-4 10 l4 12 l4 -12z" fill="#2c6cb5" stroke="#1a4a80" stroke-width="1.4"/>' +
        '<line x1="70" y1="77" x2="68" y2="88" stroke="#3a2416" stroke-width="1.6"/>' +
        '<rect x="61" y="88" width="13" height="15" rx="2.5" fill="#fff" stroke="#8fa6c0" stroke-width="1.8"/><rect x="64" y="92" width="7" height="2" fill="#2c6cb5"/><rect x="64" y="96" width="7" height="2" fill="#b8c8da"/>' +
        '<rect x="44" y="64" width="12" height="11" rx="4" fill="#f0c39c"/>' +
        '<circle cx="50" cy="44" r="26" fill="#ffe0bf" stroke="#3a2416" stroke-width="2.8"/>' +
        '<path d="M24 44 q0 -26 26 -28 q26 0 26 28 q-4 -13 -17 -15 q-11 9 -27 6 q-6 2 -8 9z" fill="#5b3a29" stroke="#3f281c" stroke-width="2" stroke-linejoin="round"/>' +
        '<circle cx="40" cy="44" r="7.5" fill="rgba(255,255,255,.35)" stroke="#3a2416" stroke-width="2.2"/>' +
        '<circle cx="60" cy="44" r="7.5" fill="rgba(255,255,255,.35)" stroke="#3a2416" stroke-width="2.2"/>' +
        '<path d="M47.5 44 h5 M32.5 43 l-6 1 M67.5 43 l6 1" stroke="#3a2416" stroke-width="2.2" stroke-linecap="round"/>' +
        F + '</svg>';
    }
    if (type === 'grandma') {
      return '<svg viewBox="0 0 100 108" aria-hidden="true">' +
        '<path d="M20 108 q0 -23 9 -30 h42 q9 7 9 30z" fill="#9a6cc8" stroke="#5a3a85" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<circle cx="32" cy="90" r="3.4" fill="#ffd6ec"/><circle cx="32" cy="90" r="1.2" fill="#ffb02e"/>' +
        '<circle cx="68" cy="92" r="3.4" fill="#ffd6ec"/><circle cx="68" cy="92" r="1.2" fill="#ffb02e"/>' +
        '<circle cx="42" cy="99" r="3" fill="#fff0b8"/><circle cx="42" cy="99" r="1.1" fill="#ff8f8f"/>' +
        '<circle cx="58" cy="98" r="3" fill="#fff0b8"/><circle cx="58" cy="98" r="1.1" fill="#ff8f8f"/>' +
        '<path d="M37 76 q13 10 26 0" fill="none" stroke="#fff" stroke-width="4" stroke-dasharray="0.5 5" stroke-linecap="round"/>' +
        '<rect x="44" y="64" width="12" height="11" rx="4" fill="#f0c39c"/>' +
        '<circle cx="50" cy="15" r="12" fill="#d5dae1" stroke="#8a94a3" stroke-width="2.6"/>' +
        '<path d="M41 22 q9 -7 18 0" fill="none" stroke="#e8a33c" stroke-width="3" stroke-linecap="round"/>' +
        '<circle cx="50" cy="44" r="26" fill="#ffe0bf" stroke="#3a2416" stroke-width="2.8"/>' +
        '<path d="M24 45 q-2 -21 12 -26 q14 -4 26 4 q9 6 7 22 q-6 -9 -13 -11 q-8 4 -20 0 q-8 2 -12 11z" fill="#d5dae1" stroke="#97a2b0" stroke-width="2" stroke-linejoin="round"/>' +
        F +
        '<path d="M35 56 q2 3 4 2 M65 56 q-2 3 -4 2" stroke="#c98f6b" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>' +
        '</svg>';
    }
    if (type === 'kid') {
      return '<svg viewBox="0 0 100 108" aria-hidden="true">' +
        '<path d="M29 108 q0 -19 8 -25 h26 q8 6 8 25z" fill="#ff9f43" stroke="#b35a12" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M38 86 l0 22 M62 86 l0 22" stroke="#b35a12" stroke-width="2.4"/><circle cx="38" cy="92" r="2" fill="#ffd23e"/><circle cx="62" cy="92" r="2" fill="#ffd23e"/>' +
        '<rect x="45" y="70" width="10" height="10" rx="4" fill="#f0c39c"/>' +
        '<circle cx="50" cy="49" r="27" fill="#ffe3c4" stroke="#3a2416" stroke-width="2.8"/>' +
        '<path d="M26 43 q-2 8 3 11 M74 43 q2 8 -3 11" stroke="#3a2416" stroke-width="3.2" fill="none" stroke-linecap="round"/>' +
        '<path d="M23 39 q0 -27 27 -27 q27 0 27 27z" fill="#ffd23e" stroke="#b98600" stroke-width="2.6" stroke-linejoin="round"/>' +
        '<path d="M19 39 h62 q4 0 4 4.5 q0 4.5 -5 4.5 h-60 q-5 0 -5 -4.5 q0 -4.5 4 -4.5z" fill="#ffe066" stroke="#b98600" stroke-width="2.6"/>' +
        '<circle cx="50" cy="24" r="6" fill="#e8452c" stroke="#8a1f10" stroke-width="2"/><circle cx="50" cy="24" r="2" fill="#ffe066"/>' +
        F + '</svg>';
    }
    // golden — 황금 단골 아저씨
    return '<svg viewBox="0 0 100 108" aria-hidden="true">' +
      '<path d="M12 20 l2.6 5.4 l5.4 2.6 l-5.4 2.6 l-2.6 5.4 l-2.6 -5.4 l-5.4 -2.6 l5.4 -2.6z" fill="#ffd23e" stroke="#b97800" stroke-width="1.2"/>' +
      '<path d="M88 34 l1.8 3.8 l3.8 1.8 l-3.8 1.8 l-1.8 3.8 l-1.8 -3.8 l-3.8 -1.8 l3.8 -1.8z" fill="#ffe680" stroke="#b97800" stroke-width="1"/>' +
      '<path d="M18 108 q0 -23 10 -31 h44 q10 8 10 31z" fill="#e9b949" stroke="#8a6400" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M38 76 l12 14 l12 -14 q-6 -4 -12 -4 t-12 4z" fill="#fff3c4" stroke="#8a6400" stroke-width="2"/>' +
      '<path d="M50 82 l-4 9 l4 9 l4 -9z" fill="#b8860b" stroke="#7a5500" stroke-width="1.2"/>' +
      '<path d="M36 79 q14 14 28 0" fill="none" stroke="#ffe066" stroke-width="3.6" stroke-dasharray="0.5 5" stroke-linecap="round"/>' +
      '<rect x="44" y="64" width="12" height="11" rx="4" fill="#f5c896"/>' +
      '<circle cx="50" cy="44" r="26" fill="#ffd9b3" stroke="#3a2416" stroke-width="2.8"/>' +
      '<path d="M24 46 q-3 -9 2 -14 M76 46 q3 -9 -2 -14" stroke="#c3c9d2" stroke-width="6" fill="none" stroke-linecap="round"/>' +
      '<path d="M29 34 q0 -24 21 -24 q21 0 21 24z" fill="#f4c430" stroke="#8a6400" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M25 34 q25 -7 50 0 q2 6 -5 7 q-20 -4 -40 0 q-7 -1 -5 -7z" fill="#f4c430" stroke="#8a6400" stroke-width="2.6"/>' +
      '<path d="M31 28 q19 -5 38 0" stroke="#7a4a00" stroke-width="4" fill="none"/>' +
      F +
      '<path d="M38 58 q6 -6 12 0 q6 -6 12 0" stroke="#6b4426" stroke-width="3.4" fill="none" stroke-linecap="round"/>' +
      '</svg>';
  }

  /* ---- 조리대 일러스트 (큰 그림) ---- */
  function stationArt(menu) {
    if (menu === 'tteok') {
      return '<svg viewBox="0 0 128 100" aria-hidden="true">' +
        '<g class="st-steam"><path d="M44 32 q-6 -9 0 -17 q6 -8 0 -13" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>' +
        '<g class="st-steam s2"><path d="M64 27 q-6 -9 0 -17 q6 -8 0 -13" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>' +
        '<g class="st-steam s3"><path d="M84 32 q-6 -9 0 -17 q6 -8 0 -13" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>' +
        '<rect x="8" y="56" width="18" height="10" rx="5" fill="#4a3a30" stroke="#3a2416" stroke-width="2.4"/>' +
        '<rect x="102" y="56" width="18" height="10" rx="5" fill="#4a3a30" stroke="#3a2416" stroke-width="2.4"/>' +
        '<rect x="20" y="82" width="88" height="12" rx="6" fill="#7a4a2a" stroke="#3a2416" stroke-width="2.6"/>' +
        '<g class="st-flame"><path d="M50 82 q-6 -11 7 -17 q-1 7 6 8 q-1 -7 6 -10 q7 11 -1 19z" fill="#ff9a2c" stroke="#d35400" stroke-width="1.8"/></g>' +
        '<g class="st-flame" style="animation-delay:.12s"><path d="M40 82 q-4 -8 4 -12 q0 6 5 6z" fill="#ffd23e" stroke="#e08a00" stroke-width="1.4"/><path d="M84 82 q4 -8 -4 -12 q0 6 -5 6z" fill="#ffd23e" stroke="#e08a00" stroke-width="1.4"/></g>' +
        '<path d="M22 46 h84 l-6 30 q-1 7 -9 7 h-54 q-8 0 -9 -7z" fill="#d3dce4" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>' +
        '<path d="M27 55 q37 11 74 0" stroke="#9aa8b5" stroke-width="2.4" fill="none"/>' +
        '<ellipse cx="64" cy="46" rx="42" ry="11" fill="#e8452c" stroke="#7a1f12" stroke-width="2.8"/>' +
        '<path d="M40 45 q6 -6 12 0 q6 6 12 0 q6 -6 12 0 q6 6 12 0" stroke="#ff9a7a" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".7"/>' +
        '<rect x="34" y="38" width="21" height="11" rx="5.5" fill="#fff4e0" stroke="#b04a2a" stroke-width="1.8" transform="rotate(-10 44.5 43.5)"/>' +
        '<rect x="62" y="37" width="21" height="11" rx="5.5" fill="#fff4e0" stroke="#b04a2a" stroke-width="1.8" transform="rotate(8 72.5 42.5)"/>' +
        '<path d="M53 52 l11 -10 l11 10z" fill="#f6c26b" stroke="#b77a20" stroke-width="1.8" stroke-linejoin="round"/>' +
        '<circle class="st-bubble" cx="52" cy="45" r="3.2" fill="#ffb09a"/><circle class="st-bubble b2" cx="80" cy="49" r="2.6" fill="#ffb09a"/><circle class="st-bubble b3" cx="66" cy="41" r="2.2" fill="#ffd9cc"/>' +
        '<circle cx="34" cy="52" r="2.6" fill="#3f9c4f"/><circle cx="94" cy="51" r="2.6" fill="#3f9c4f"/>' +
        '</svg>';
    }
    if (menu === 'odeng') {
      return '<svg viewBox="0 0 128 100" aria-hidden="true">' +
        '<g class="st-steam"><path d="M46 34 q-6 -9 0 -17 q6 -8 0 -13" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>' +
        '<g class="st-steam s3"><path d="M82 34 q-6 -9 0 -17 q6 -8 0 -13" stroke="#fff" stroke-width="4.5" fill="none" stroke-linecap="round"/></g>' +
        '<line x1="44" y1="14" x2="50" y2="62" stroke="#a86f34" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M33 26 q10 -11 21 0 l2 26 q-12 6 -25 0z" fill="#f3c26b" stroke="#b77a20" stroke-width="2.2" stroke-linejoin="round"/>' +
        '<line x1="84" y1="14" x2="78" y2="62" stroke="#a86f34" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M73 26 q10 -11 21 0 l2 26 q-12 6 -25 0z" fill="#f3c26b" stroke="#b77a20" stroke-width="2.2" stroke-linejoin="round"/>' +
        '<line x1="64" y1="8" x2="64" y2="62" stroke="#a86f34" stroke-width="3.4" stroke-linecap="round"/>' +
        '<path d="M53 22 q11 -9 22 0 l1 28 q-12 6 -24 0z" fill="#f6ce80" stroke="#b77a20" stroke-width="2.2" stroke-linejoin="round"/>' +
        '<rect x="8" y="60" width="16" height="9" rx="4.5" fill="#5a6b7a" stroke="#3a2416" stroke-width="2.4"/>' +
        '<rect x="104" y="60" width="16" height="9" rx="4.5" fill="#5a6b7a" stroke="#3a2416" stroke-width="2.4"/>' +
        '<path d="M20 54 h88 l-7 32 q-1 7 -9 7 h-56 q-8 0 -9 -7z" fill="#e3edf7" stroke="#3a2416" stroke-width="2.8" stroke-linejoin="round"/>' +
        '<ellipse cx="64" cy="54" rx="44" ry="10" fill="#f6e2b3" stroke="#3a2416" stroke-width="2.8"/>' +
        '<path d="M30 63 q34 10 68 0" stroke="#a9c7e6" stroke-width="3" fill="none"/>' +
        '<circle class="st-bubble" cx="42" cy="54" r="3" fill="#fff3d0" stroke="#d9b06a" stroke-width="1.2"/><circle class="st-bubble b2" cx="74" cy="56" r="2.6" fill="#fff3d0" stroke="#d9b06a" stroke-width="1.2"/><circle class="st-bubble b3" cx="96" cy="53" r="2.2" fill="#fff3d0" stroke="#d9b06a" stroke-width="1.2"/>' +
        '<circle cx="34" cy="59" r="2.6" fill="#3f9c4f"/><circle cx="60" cy="61" r="2.6" fill="#3f9c4f"/><circle cx="88" cy="60" r="2.6" fill="#3f9c4f"/>' +
        '</svg>';
    }
    if (menu === 'kimbap') {
      return '<svg viewBox="0 0 128 100" aria-hidden="true">' +
        '<rect x="8" y="72" width="112" height="17" rx="8.5" fill="#d99a5c" stroke="#7a4a22" stroke-width="2.8"/>' +
        '<rect x="13" y="73" width="102" height="5" rx="2.5" fill="#eab97e"/>' +
        '<g transform="rotate(-8 38 57)">' +
        '<rect x="16" y="40" width="44" height="32" rx="15" fill="#243027" stroke="#111" stroke-width="2.4"/>' +
        '<ellipse cx="58" cy="56" rx="8.5" ry="16" fill="#fff8e8" stroke="#243027" stroke-width="2.4"/>' +
        '<circle cx="58" cy="56" r="4.2" fill="#f6c544"/><circle cx="60.5" cy="51" r="2.6" fill="#f08b3c"/><circle cx="60.5" cy="60" r="2.6" fill="#59b368"/>' +
        '</g>' +
        '<circle cx="78" cy="66" r="13.5" fill="#243027"/><circle cx="78" cy="66" r="9.4" fill="#fff8e8"/><circle cx="74.5" cy="62.5" r="2.4" fill="#f6c544"/><circle cx="81" cy="63.5" r="2.4" fill="#f08b3c"/><circle cx="78" cy="70" r="2.4" fill="#59b368"/>' +
        '<circle cx="102" cy="66" r="12.5" fill="#243027"/><circle cx="102" cy="66" r="8.6" fill="#fff8e8"/><circle cx="99.5" cy="63" r="2.2" fill="#f6c544"/><circle cx="104.5" cy="64" r="2.2" fill="#f08b3c"/><circle cx="102" cy="69.5" r="2.2" fill="#59b368"/>' +
        '<g class="st-knife"><path d="M68 12 l32 11 l-3.5 9 l-32 -12z" fill="#dfe7ee" stroke="#3a2416" stroke-width="2.4" stroke-linejoin="round"/><rect x="96" y="25" width="22" height="10" rx="4.5" fill="#8a5a2a" stroke="#3a2416" stroke-width="2.4" transform="rotate(19 107 30)"/></g>' +
        '<circle cx="74" cy="36" r="1.8" fill="#f6e2b3"/><circle cx="88" cy="40" r="1.8" fill="#f6e2b3"/>' +
        '</svg>';
    }
    return '<svg viewBox="0 0 128 100" aria-hidden="true">' +
      '<path d="M84 54 q20 -26 30 -13" fill="none" stroke="#6b4a2c" stroke-width="5.5" stroke-linecap="round"/>' +
      '<rect x="14" y="52" width="100" height="40" rx="10" fill="#c9d2db" stroke="#3a2416" stroke-width="2.8"/>' +
      '<rect x="22" y="60" width="84" height="21" rx="7" fill="#f6c544" stroke="#b98600" stroke-width="2.2"/>' +
      '<circle class="st-sizzle st-bubble" cx="36" cy="69" r="3" fill="#fff6cf"/><circle class="st-bubble b2" cx="62" cy="65" r="3.4" fill="#fff6cf"/><circle class="st-bubble b3" cx="88" cy="71" r="2.8" fill="#fff6cf"/>' +
      '<path d="M20 57 l11 -18 l17 6 l14 -13 l21 15 l16 -7 l7 17z" fill="#fffaf0" stroke="#c9b08a" stroke-width="2" stroke-linejoin="round"/>' +
      '<path d="M26 34 q11 -15 24 -6 q-2 11 -13 13 q-9 0 -11 -7z" fill="#f0a43c" stroke="#9a5a12" stroke-width="2.4"/>' +
      '<path d="M47 28 l9 -9 l3.5 7 l-8 7z" fill="#e8562c" stroke="#9a3212" stroke-width="1.8"/>' +
      '<circle cx="70" cy="23" r="8.5" fill="none" stroke="#f0b04a" stroke-width="6"/><circle cx="70" cy="23" r="8.5" fill="none" stroke="#9a5a12" stroke-width="1.4"/>' +
      '<rect x="84" y="12" width="11" height="28" rx="5.5" fill="#e8a23c" stroke="#9a5a12" stroke-width="2.4" transform="rotate(22 89.5 26)"/>' +
      '<circle class="st-bubble" cx="30" cy="46" r="2.2" fill="#ffe9a8"/><circle class="st-bubble b3" cx="98" cy="48" r="2.2" fill="#ffe9a8"/>' +
      '</svg>';
  }

  function coinSvg() {
    return '<svg viewBox="0 0 64 56" class="coin-svg" aria-hidden="true">' +
      '<ellipse cx="32" cy="47" rx="24" ry="7" fill="#c98a00"/>' +
      '<rect x="8" y="36" width="48" height="10" rx="5" fill="#f0a800" stroke="#a56c00" stroke-width="2"/>' +
      '<ellipse cx="32" cy="36" rx="24" ry="8" fill="#ffd23e" stroke="#a56c00" stroke-width="2"/>' +
      '<rect x="13" y="26" width="38" height="9" rx="4.5" fill="#f0a800" stroke="#a56c00" stroke-width="2"/>' +
      '<ellipse cx="32" cy="26" rx="19" ry="7" fill="#ffe066" stroke="#a56c00" stroke-width="2"/>' +
      '<circle cx="49" cy="15" r="10" fill="#ffd23e" stroke="#a56c00" stroke-width="2"/>' +
      '<text x="49" y="19.5" text-anchor="middle" font-size="11.5" font-weight="900" fill="#8a5a00" font-family="Pretendard, sans-serif">₩</text>' +
      '<path d="M12 6 l2 4.2 l4.2 2 l-4.2 2 l-2 4.2 l-2 -4.2 l-4.2 -2 l4.2 -2z" fill="#fff3a8" stroke="#e0a000" stroke-width="1"/>' +
      '</svg>';
  }

  function starSvg(on, cls) {
    return '<svg viewBox="0 0 24 24" class="' + (cls || '') + '" aria-hidden="true">' +
      '<path d="M12 2.4 l2.9 6.1 l6.7 .8 l-4.9 4.5 l1.3 6.6 L12 17.2 L6 20.4 l1.3 -6.6 L2.4 9.3 l6.7 -.8z" fill="' + (on ? '#ffc21a' : '#ece0cd') + '" stroke="' + (on ? '#b97800' : '#d2c1a9') + '" stroke-width="1.6" stroke-linejoin="round"/>' +
      (on ? '<path d="M8.6 9.6 q1.6 -2.2 3.8 -1.7" stroke="#fff6c4" stroke-width="1.7" fill="none" stroke-linecap="round"/>' : '') +
      '</svg>';
  }

  /* ============================================================
   * 5. 효과음 — Web Audio API 합성음 (오디오 파일 0개)
   * ============================================================ */
  const Sfx = (function () {
    let ctx = null;
    function ac() {
      if (!save.sound) return null;
      if (!ctx) {
        try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; }
      }
      if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      return ctx;
    }
    function tone(freq, t0, dur, opt) {
      const c = ac(); if (!c) return;
      opt = opt || {};
      try {
        const o = c.createOscillator(); const g = c.createGain();
        o.type = opt.type || 'sine';
        const now = c.currentTime + (t0 || 0);
        o.frequency.setValueAtTime(freq, now);
        if (opt.to) o.frequency.exponentialRampToValueAtTime(Math.max(40, opt.to), now + dur);
        const v = opt.vol == null ? 0.12 : opt.vol;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(v, now + (opt.attack || 0.012));
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        o.connect(g); g.connect(c.destination);
        o.start(now); o.stop(now + dur + 0.04);
      } catch (e) {}
    }
    function noise(t0, dur, opt) {
      const c = ac(); if (!c) return;
      opt = opt || {};
      try {
        const len = Math.max(1, Math.floor(c.sampleRate * dur));
        const buf = c.createBuffer(1, len, c.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 1.3);
        const src = c.createBufferSource(); src.buffer = buf;
        const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = opt.freq || 3000; f.Q.value = opt.q || 0.8;
        const g = c.createGain(); g.gain.value = opt.vol == null ? 0.08 : opt.vol;
        const now = c.currentTime + (t0 || 0);
        src.connect(f); f.connect(g); g.connect(c.destination);
        src.start(now); src.stop(now + dur + 0.02);
      } catch (e) {}
    }
    return {
      ensure: function () { ac(); },
      tick: function () { tone(720, 0, 0.07, { type: 'triangle', vol: 0.07 }); },
      open: function () { tone(660, 0, 0.12, { type: 'sine', vol: 0.08 }); tone(880, 0.09, 0.16, { type: 'sine', vol: 0.08 }); },
      start: function () { tone(523, 0, 0.12, { type: 'triangle', vol: 0.1 }); tone(659, 0.1, 0.12, { type: 'triangle', vol: 0.1 }); tone(784, 0.2, 0.24, { type: 'triangle', vol: 0.11 }); },
      // 조리 시작 — 떡볶이 보글보글 / 어묵 보글 / 김밥 톡톡 / 튀김 치이익
      cookStart: function (menu) {
        if (menu === 'tteok') {
          [0, 0.13, 0.26, 0.4, 0.52].forEach(function (t, i) { tone(240 + (i % 2) * 45, t, 0.14, { type: 'sine', vol: 0.09, to: 170 }); });
        } else if (menu === 'odeng') {
          [0, 0.11, 0.22, 0.35].forEach(function (t, i) { tone(360 + (i % 2) * 55, t, 0.12, { type: 'sine', vol: 0.085, to: 280 }); });
        } else if (menu === 'kimbap') {
          tone(560, 0, 0.055, { type: 'square', vol: 0.055 }); tone(300, 0.09, 0.075, { type: 'square', vol: 0.065 });
          tone(560, 0.19, 0.055, { type: 'square', vol: 0.05 }); tone(300, 0.28, 0.075, { type: 'square', vol: 0.06 });
        } else {
          noise(0, 0.55, { freq: 4200, q: 0.6, vol: 0.085 }); noise(0.1, 0.38, { freq: 6500, q: 1.2, vol: 0.05 });
        }
      },
      goldenDing: function () { tone(1318.5, 0, 0.16, { type: 'sine', vol: 0.105 }); tone(1760, 0.1, 0.3, { type: 'sine', vol: 0.1 }); },
      goldServe: function () { [1568, 1976, 2349].forEach(function (f, i) { tone(f, i * 0.05, 0.16, { type: 'triangle', vol: 0.085 }); }); },
      serve: function () { tone(520, 0, 0.12, { type: 'sine', vol: 0.1, to: 880 }); tone(784, 0.05, 0.1, { type: 'sine', vol: 0.05, to: 1175 }); },
      heal: function () { tone(600, 0, 0.1, { type: 'sine', vol: 0.085, to: 920 }); },
      combo: function (n) { const base = 523 + Math.min(5, n) * 50; [0, 0.07, 0.14].forEach(function (t, i) { tone(base * (1 + i * 0.25), t, 0.14, { type: 'triangle', vol: 0.095 }); }); },
      coin: function () { [1568, 2093, 2637, 2093].forEach(function (f, i) { tone(f, i * 0.045, 0.13, { type: 'sine', vol: 0.08 }); }); },
      upgrade: function () { tone(1046, 0, 0.1, { type: 'triangle', vol: 0.1 }); tone(1568, 0.08, 0.24, { type: 'triangle', vol: 0.11 }); },
      deny: function () { tone(190, 0, 0.16, { type: 'square', vol: 0.05, to: 140 }); },
      closeBell: function () { tone(392, 0, 0.7, { type: 'sine', vol: 0.15, attack: 0.005 }); tone(196, 0.02, 0.9, { type: 'sine', vol: 0.09 }); tone(784, 0, 0.45, { type: 'sine', vol: 0.045 }); },
      win: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, i * 0.11, 0.28, { type: 'triangle', vol: 0.105 }); }); },
      fail: function () { tone(330, 0, 0.16, { type: 'triangle', vol: 0.07, to: 240 }); },
      result: function (cleared) {
        if (cleared) this.win();
        else { [392, 330, 262].forEach(function (f, i) { tone(f, i * 0.16, 0.26, { type: 'triangle', vol: 0.075 }); }); }
      },
    };
  })();

  /* ============================================================
   * 6. DOM 참조 · 상태
   * ============================================================ */
  const app = $('app');
  const screenHome = $('screenHome'), screenPlay = $('screenPlay'), screenShop = $('screenShop');
  const signboardEl = $('signboard'), saveCard = $('saveCard');
  const btnStart = $('btnStart'), btnReset = $('btnReset');
  const btnMuteHome = $('btnMuteHome'), btnMutePlay = $('btnMutePlay'), btnMuteShop = $('btnMuteShop');
  const hudDay = $('hudDay'), hudEvent = $('hudEvent'), hudEventIco = $('hudEventIco'), hudEventName = $('hudEventName');
  const hudTime = $('hudTime'), hudTimeBox = hudTime.parentElement, hudTimeBar = document.querySelector('.hud-timebar');
  const timeFill = $('timeFill');
  const goalFill = $('goalFill'), tick1 = $('tick1'), tick2 = $('tick2'), tick3 = $('tick3');
  const hudRev = $('hudRev'), hudCombo = $('hudCombo'), hudStar = $('hudStar');
  const slotsEl = $('slots'), stationsEl = $('stations'), fxLayer = $('fxLayer');
  const endFlash = $('endFlash'), endFlashIco = $('endFlashIco'), endFlashTxt = $('endFlashTxt');
  const btnPause = $('btnPause'), pauseOverlay = $('pauseOverlay'), btnResume = $('btnResume'), btnQuit = $('btnQuit');
  const introOverlay = $('introOverlay'), introDay = $('introDay'), introMode = $('introMode');
  const introEvent = $('introEvent'), ieIcon = $('ieIcon'), ieName = $('ieName'), ieDesc = $('ieDesc');
  const introGoals = $('introGoals'), introTip = $('introTip'), btnIntroStart = $('btnIntroStart');
  const shopDayPill = $('shopDayPill'), resultCard = $('resultCard'), resBanner = $('resBanner');
  const resStars = $('resStars'), resTitle = $('resTitle'), resRev = $('resRev'), resTargets = $('resTargets'), resStats = $('resStats');
  const walletEl = $('wallet'), upListEl = $('upList'), btnNextDay = $('btnNextDay'), btnShopHome = $('btnShopHome');
  const toastEl = $('toast');

  let save = loadSave();
  let phase = 'home';      // home | intro | play | shop
  let prepared = null;     // { day, cfg, evId, ev }
  let run = null;          // 진행 중인 하루
  let lastResult = null;
  let slotEls = [];
  let stationEls = [];
  let lastTs = 0;
  let toastTimer = 0;
  let resetArmed = 0;

  /* ============================================================
   * 7. 화면 전환 · 공용 UI
   * ============================================================ */
  function showScreen(name) {
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    screenShop.hidden = name !== 'shop';
    app.dataset.phase = name;
    document.body.dataset.phase = name;
  }
  function applySoundUi() {
    const on = !!save.sound;
    [btnMuteHome, btnMutePlay, btnMuteShop].forEach(function (b) {
      b.textContent = on ? '🔊' : '🔇';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function toggleSound() {
    save.sound = !save.sound; persist(); applySoundUi();
    if (save.sound) { Sfx.ensure(); Sfx.tick(); }
  }
  function toast(msg, ms) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 1500);
  }
  function centerOf(el) {
    const r = el.getBoundingClientRect(); const sr = fxLayer.getBoundingClientRect();
    return { x: r.left + r.width / 2 - sr.left, y: r.top + r.height / 2 - sr.top };
  }
  function fxAt(x, y, text, cls, dy) {
    const s = document.createElement('span');
    s.className = 'fx ' + (cls || 'plain');
    s.textContent = text;
    s.style.left = Math.round(x) + 'px';
    s.style.top = Math.round(y + (dy || 0)) + 'px';
    fxLayer.appendChild(s);
    setTimeout(function () { s.remove(); }, 1060);
  }
  function fxAtSlot(i, text, cls, dy) {
    if (!slotEls[i]) return;
    const p = centerOf(slotEls[i]);
    fxAt(p.x, p.y - 24, text, cls, dy);
  }
  function fxAtStation(i, text, cls) {
    if (!stationEls[i]) return;
    const p = centerOf(stationEls[i]);
    fxAt(p.x, p.y, text, cls);
  }
  function sparkles(x, y) {
    for (let k = 0; k < 6; k++) {
      const s = document.createElement('span');
      s.className = 'spark'; s.textContent = k % 2 ? '✦' : '✧';
      const a = (Math.PI * 2 * k) / 6 + Math.random() * 0.5;
      const d = 24 + Math.random() * 24;
      s.style.left = Math.round(x) + 'px'; s.style.top = Math.round(y) + 'px';
      s.style.setProperty('--dx', Math.round(Math.cos(a) * d) + 'px');
      s.style.setProperty('--dy', Math.round(Math.sin(a) * d - 8) + 'px');
      fxLayer.appendChild(s);
      setTimeout(function () { s.remove(); }, 820);
    }
  }
  function sparklesAtSlot(i) { if (!slotEls[i]) return; const p = centerOf(slotEls[i]); sparkles(p.x, p.y - 10); }
  function sparklesAtStation(i) { if (!stationEls[i]) return; const p = centerOf(stationEls[i]); sparkles(p.x, p.y - 6); }

  /* ============================================================
   * 8. 타이틀 화면
   * ============================================================ */
  function renderHome() {
    signboardEl.innerHTML = signboardSvg();
    const custStrip = $('custStrip');
    if (custStrip) {
      const cs = [['student', '동네 학생'], ['worker', '바쁜 직장인'], ['grandma', '단골 할머니'], ['kid', '꼬마 손님'], ['golden', '황금 아저씨']];
      custStrip.innerHTML = cs.map(function (x) {
        return '<div class="cs-card' + (x[0] === 'golden' ? ' gold' : '') + '">' + customerSvg(x[0], 'happy') + '<span class="cs-name">' + x[1] + '</span></div>';
      }).join('');
    }
    const stripEl = $('menuStrip');
    if (stripEl) {
      const tints = { tteok: '#ffe0d2', odeng: '#d9ecff', kimbap: '#dff3d7', fry: '#ffeec2' };
      stripEl.innerHTML = MENU_IDS.map(function (m) {
        const mu = MENUS[m];
        const locked = save.day < mu.unlockDay;
        return '<div class="ms-card' + (locked ? ' locked-ms' : '') + '" style="--tint:' + tints[m] + '">' +
          (locked ? '<span class="ms-lock">🔒</span>' : '') + menuSvg(m) +
          '<span class="ms-name">' + mu.name + '</span>' +
          '<span class="ms-meta">' + mu.cook.toFixed(1) + '초 · ' + fmt(mu.price) + '원</span>' +
          '</div>';
      }).join('');
    }
    const days = Object.keys(save.best);
    const totalStars = days.reduce(function (s, k) { return s + (save.best[k].stars || 0); }, 0);
    const hasProg = save.day > 1 || days.length > 0 || save.coins > 0 || save.infiniteUnlocked;
    if (!hasProg) {
      saveCard.innerHTML =
        '<div class="sc-left">' +
        '<div class="sc-title">🍢 첫 장사는 1일차부터!</div>' +
        '<div class="sc-sub">영업 끝나면 업그레이드! · 3일차부터 이벤트!</div>' +
        '</div>' +
        '<span class="sc-inf">5일차 뒤 무한 경영</span>';
      btnStart.textContent = '▶ 1일차 장사 시작';
      btnReset.hidden = true;
    } else {
      let cells = '';
      for (let d = 1; d <= 5; d++) {
        const b = save.best[String(d)];
        cells += '<span class="sc-star" title="' + d + '일차">' + starSvg(b && b.stars >= 1) + '<span>' + d + '일</span></span>';
      }
      let infBest = 0;
      days.forEach(function (k) { if (parseInt(k, 10) >= 6 && save.best[k].stars >= 1) infBest = Math.max(infBest, parseInt(k, 10)); });
      const title = save.day >= 6
        ? '♾️ 무한 경영 ' + save.day + '일차 도전 차례!'
        : (save.day === 1 ? '1일차 장사 차례!' : save.day + '일차 장사 차례!');
      const sub = '보유 ' + won(save.coins) + ' · 별 ★' + totalStars + '/15' + (infBest ? ' · ♾️ 최고 ' + infBest + '일차' : '');
      saveCard.innerHTML =
        '<div class="sc-left">' +
        '<div class="sc-title">' + title + '</div>' +
        '<div class="sc-sub">' + sub + '</div>' +
        '</div>' +
        '<div class="sc-stars">' + cells + '</div>';
      btnStart.textContent = save.day >= 6 ? '▶ ♾️ 무한 경영 ' + save.day + '일차 시작' : '▶ ' + save.day + '일차 장사 시작';
      btnReset.hidden = false;
      btnReset.textContent = '기록 지우고 처음부터';
      resetArmed = 0;
    }
  }
  function armResetOrWipe() {
    if (!resetArmed) {
      resetArmed = 1;
      btnReset.textContent = '⚠️ 정말 처음부터? 한 번 더 누르면 지워요';
      setTimeout(function () { if (resetArmed === 1) { resetArmed = 0; btnReset.textContent = '기록 지우고 처음부터'; } }, 2800);
      return;
    }
    resetArmed = 0;
    const snd = save.sound;
    save = freshSave(); save.sound = snd;
    persist(); renderHome();
    toast('기록을 지웠어요! 1일차부터 새로 시작!');
    Sfx.deny();
  }

  /* ============================================================
   * 9. 영업 준비 (오늘의 이벤트 카드)
   * ============================================================ */
  function prepareDay(day, forceEventId) {
    const cfg = dayConfig(day);
    let evId;
    if (forceEventId && EVENTS[forceEventId]) evId = forceEventId;
    else if (cfg.fixedEvent) evId = cfg.fixedEvent;
    else evId = INF_EVENTS[Math.floor(Math.random() * INF_EVENTS.length)];
    const ev = EVENTS[evId];
    prepared = { day: day, cfg: cfg, evId: evId, ev: ev };

    introDay.textContent = day + '일차';
    introDay.classList.toggle('inf', day >= 6);
    introMode.textContent = day >= 6
      ? '♾️ 무한 경영 — 목표 매출이 계속 올라가요'
      : (day === 5 ? '골목 맛집 도전! 마지막 성장 스테이지' : '골목 분식집 영업');
    introEvent.dataset.event = evId;
    ieIcon.textContent = ev.icon;
    ieName.textContent = ev.name;
    ieDesc.textContent = ev.desc;
    introGoals.innerHTML = cfg.targets.map(function (t, k) {
      return '<div class="ig-cell' + (k === 0 ? ' first' : '') + '"><i>★' + (k + 1) + (k === 0 ? ' 목표' : '') + '</i><b>' + won(t) + '</b></div>';
    }).join('');
    introTip.textContent = day === 1
      ? '✨ 반짝이는 3초 안에 탭하면 팁 1.5배! 2~3개 주문은 하나만 먼저 줘도 인내심 +25% 회복!'
      : '✨ 황금 3초 = 팁 1.5배 · 세트 주문은 하나씩 먼저 줘도 인내심 회복!';
    phase = 'intro';
    introOverlay.hidden = false;
    Sfx.open();
  }
  function startPrepared() {
    if (!prepared) return;
    introOverlay.hidden = true;
    beginDay(prepared);
  }

  /* ============================================================
   * 10. 하루 시작 · 슬롯/조리대 DOM
   * ============================================================ */
  function beginDay(p) {
    const cfg = p.cfg, ev = p.ev;
    run = {
      day: p.day, cfg: cfg, evId: p.evId, ev: ev,
      clock: 0, timeLeft: cfg.time, timeTotal: cfg.time,
      lv: { speed: save.upgrades.speed, plates: save.upgrades.plates, price: save.upgrades.price, service: save.upgrades.service },
      cookMult: (1 - 0.15 * save.upgrades.speed) * ev.cook,
      capacity: 1 + save.upgrades.plates,
      priceAdd: 1000 * save.upgrades.price,
      tipThreshold: Math.max(0.25, 0.5 - 0.05 * save.upgrades.service),
      arrival: cfg.arrival * ev.arrival,
      availMenus: cfg.menus,
      slots: [null, null, null],
      stations: MENU_IDS.map(function (m, idx) {
        return { menu: m, idx: idx, unlocked: cfg.menus.indexOf(m) >= 0, ready: [], cooking: false, cookStart: 0, cookDur: 0, cookEnd: 0, _txt: '' };
      }),
      arriveCd: 0.35,
      revenue: 0, combo: 1, comboBest: 1, lastCompleteAt: -99,
      stats: { served: 0, left: 0, golden: 0, partial: 0, goldTip: 0, tips: 0, comboBonus: 0 },
      paused: false, ending: false, done: false,
      priceOf: function (menu) {
        const base = MENUS[menu].price + this.priceAdd;
        return r10(base * (this.ev.price[menu] || 1));
      },
    };

    app.dataset.event = p.evId;
    hudDay.textContent = p.day;
    hudEventIco.textContent = ev.icon;
    hudEventName.textContent = ev.name;
    hudEvent.dataset.event = p.evId;
    fxLayer.innerHTML = '';
    endFlash.hidden = true;
    buildSlots();
    buildStations();

    // 목표 눈금 위치 (★1 / ★2 / ★3 = 100%)
    const tg = cfg.targets;
    tick1.style.left = Math.round(tg[0] / tg[2] * 100) + '%';
    tick2.style.left = Math.round(tg[1] / tg[2] * 100) + '%';
    tick3.style.left = '100%';

    showScreen('play');
    phase = 'play';
    lastTs = performance.now();
    renderPlay();
    Sfx.start();
  }

  function buildSlots() {
    slotsEl.innerHTML = '';
    slotEls = [];
    for (let i = 0; i < 3; i++) {
      const d = document.createElement('div');
      d.className = 'slot';
      d.dataset.slot = String(i);
      d.dataset.state = 'empty';
      slotsEl.appendChild(d);
      slotEls.push(d);
      renderSlot(i);
    }
  }

  function slotLocked(i) { return i >= run.cfg.slots; }

  function renderSlot(i) {
    const el = slotEls[i];
    if (!el) return;
    if (slotLocked(i)) {
      el.dataset.state = 'locked';
      el.innerHTML = '<div class="slot-lock"><b>🔒</b><small>' + (run.day + 1) + '일차 오픈</small></div>';
      return;
    }
    const c = run.slots[i];
    if (!c) {
      el.dataset.state = 'empty';
      el.innerHTML = '<div class="slot-empty">다음 손님…</div>';
      return;
    }
    if (c.state === 'waiting') {
      const mood = c.mood || 'happy';
      const moodKey = mood === 'happy' ? 'happy' : mood === 'wait' ? 'wait' : 'angry';
      const itemsHtml = c.items.map(function (it) {
        return '<span class="bubble-item' + (it.done ? ' served' : '') + '" data-menu="' + it.m + '">' + menuSvg(it.m) + '</span>';
      }).join('');
      el.dataset.state = 'waiting';
      el.innerHTML =
        '<div class="slot-card">' +
        '<div class="bubble' + (c.items.length >= 3 ? ' wide' : '') + '">' + itemsHtml + '</div>' +
        '<div class="cust-wrap"><div class="cust-box">' + customerSvg(c.type, mood) + '</div></div>' +
        '<div class="pat-row"><div class="pat-track"><div class="pat-fill" data-mood="' + moodKey + '"></div></div></div>' +
        '<div class="cust-tag' + (c.type === 'golden' ? ' golden' : '') + '">' + (c.type === 'golden' ? '⭐ ' : '') + CUSTOMERS[c.type].name + '</div>' +
        '</div>';
      const svg = el.querySelector('.cust-wrap svg');
      if (svg) svg.classList.add('cust-svg');
      if (c.type === 'golden' && svg) svg.classList.add('golden');
      if (mood === 'angry' && svg) svg.classList.add('mood-angry');
      c.el = {
        bubble: el.querySelector('.bubble'),
        pat: el.querySelector('.pat-fill'),
        custWrap: el.querySelector('.cust-wrap'),
      };
      return;
    }
    if (c.state === 'done') {
      el.dataset.state = 'done';
      el.innerHTML =
        '<div class="slot-card">' +
        '<div class="bubble"></div>' +
        '<div class="cust-wrap"><div class="cust-box">' + customerSvg(c.type, 'happy') + '</div></div>' +
        '<div class="pat-row"><div class="pat-track"><div class="pat-fill" data-mood="happy"></div></div></div>' +
        '<div class="cust-tag"></div>' +
        '</div>' +
        '<button class="coin-pile" type="button" aria-label="동전 수거 ' + won(c.coin) + '">' +
        '<span class="coin-spark">✦</span>' + coinSvg() +
        '<span class="coin-amt">' + won(c.coin) + '</span>' +
        '<span class="coin-tap">탭해서 수거!</span>' +
        '</button>';
      const svg = el.querySelector('.cust-wrap svg');
      if (svg) { svg.classList.add('cust-svg'); if (c.type === 'golden') svg.classList.add('golden'); }
      c.el = null;
      return;
    }
    // leaving
    el.dataset.state = 'leaving';
    el.innerHTML =
      '<div class="slot-card">' +
      '<div class="bubble"></div>' +
      '<div class="cust-wrap"><div class="cust-box">' + customerSvg(c.type, 'angry') + '</div></div>' +
      '<div class="pat-row"><div class="pat-track"><div class="pat-fill" data-mood="angry" style="width:0%"></div></div></div>' +
      '<div class="cust-tag">' + CUSTOMERS[c.type].name + '</div>' +
      '</div>';
    const svg = el.querySelector('.cust-wrap svg');
    if (svg) svg.classList.add('cust-svg');
    c.el = null;
  }

  function updateMood(c, i) {
    if (!c || !c.el) return;
    const ratio = c.patience / c.patienceMax;
    const mood = ratio > 0.5 ? 'happy' : ratio > 0.25 ? 'wait' : 'angry';
    if (mood === c.mood) return;
    c.mood = mood;
    const wrap = c.el.custWrap;
    if (wrap) {
      wrap.innerHTML = '<div class="cust-box">' + customerSvg(c.type, mood) + '</div>';
      const svg = wrap.querySelector('svg');
      if (svg) { svg.classList.add('cust-svg'); if (c.type === 'golden') svg.classList.add('golden'); if (mood === 'angry') svg.classList.add('mood-angry'); }
    }
    if (c.el.pat) c.el.pat.dataset.mood = mood === 'happy' ? 'happy' : mood === 'wait' ? 'wait' : 'angry';
  }

  function buildStations() {
    stationsEl.innerHTML = '';
    stationEls = [];
    run.stations.forEach(function (st, i) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'station';
      b.dataset.menu = st.menu;
      b.dataset.index = String(i);
      b.dataset.state = 'idle';
      b.setAttribute('aria-label', MENUS[st.menu].name + ' 조리대');
      b.innerHTML =
        '<div class="st-top"><span class="st-name">' + MENUS[st.menu].name + '</span><span class="st-price">' + won(run.priceOf(st.menu)) + '</span></div>' +
        '<span class="st-plates" hidden></span>' +
        '<span class="st-gold-badge">✨ 황금!</span>' +
        '<div class="st-art">' + stationArt(st.menu) + '</div>' +
        '<div class="st-bar"><div class="st-bar-fill"></div></div>' +
        '<div class="st-status"></div>';
      b.addEventListener('click', function () { onStationTap(i); });
      stationsEl.appendChild(b);
      stationEls.push(b);
      st._txt = '';
    });
  }

  /* ============================================================
   * 11. 주문 생성
   * ============================================================ */
  function pickCustomerType() {
    const list = [];
    let total = 0;
    Object.keys(CUSTOMERS).forEach(function (id) {
      if (id === 'golden' && run.day < 4) return;
      let w = CUSTOMERS[id].weight * (run.ev.weight[id] || 1);
      if (id === 'golden') w *= run.ev.golden;
      if (w > 0) { list.push([id, w]); total += w; }
    });
    let r = Math.random() * total;
    for (let k = 0; k < list.length; k++) {
      r -= list[k][1];
      if (r <= 0) return list[k][0];
    }
    return 'student';
  }

  function pickSize() {
    const mix = run.cfg.mix;
    let r = Math.random(); let acc = 0;
    for (let k = 0; k < mix.length; k++) {
      acc += mix[k][1];
      if (r <= acc) return mix[k][0];
    }
    return mix[mix.length - 1][0];
  }

  function pickMenu(ctype) {
    const pool = ctype === 'kid' ? ['tteok', 'odeng'] : run.availMenus;
    let total = 0; const ws = [];
    pool.forEach(function (m) { const w = run.ev.weight[m] || 1; ws.push(w); total += w; });
    let r = Math.random() * total;
    for (let k = 0; k < pool.length; k++) {
      r -= ws[k];
      if (r <= 0) return pool[k];
    }
    return pool[pool.length - 1];
  }

  function makeOrder(ctype) {
    const maxSize = Math.max.apply(null, run.cfg.mix.map(function (x) { return x[0]; }));
    let size = pickSize();
    if (maxSize > 1) {
      if (ctype === 'grandma' && Math.random() < 0.35) size = Math.min(3, size + 1);
      if (run.ev.setAdd > 0 && Math.random() < run.ev.setAdd) size = Math.min(3, size + 1);
    }
    if (ctype === 'kid') size = 1;
    const order = [];
    for (let k = 0; k < size; k++) order.push(pickMenu(ctype));
    if (size > 1 && order.every(function (m) { return m === order[0]; }) && run.availMenus.length > 1) {
      for (let t = 0; t < 4; t++) {
        const alt = pickMenu(ctype);
        if (alt !== order[0]) { order[order.length - 1] = alt; break; }
      }
    }
    return order;
  }

  function spawnCustomer(i) {
    const ctype = pickCustomerType();
    const cd = CUSTOMERS[ctype];
    const pMax = (cd.patience + 2.5 * run.lv.service) * run.ev.patience;
    const items = makeOrder(ctype).map(function (m) { return { m: m, done: false }; });
    const c = { type: ctype, items: items, patience: pMax, patienceMax: pMax, state: 'waiting', goldAcc: 0, mood: null, coin: 0, doneAt: 0, leaveAt: 0, el: null };
    run.slots[i] = c;
    renderSlot(i);
    updateMood(c, i);
    if (c.el && c.el.pat) c.el.pat.style.width = '100%';
  }

  /* ============================================================
   * 12. 게임 진행 (프레임마다)
   * ============================================================ */
  function advance(dt) {
    run.clock += dt;
    run.timeLeft -= dt;

    if (run.combo > 1 && run.clock - run.lastCompleteAt > COMBO_WINDOW) run.combo = 1;

    // 조리 완료
    for (let k = 0; k < run.stations.length; k++) {
      const st = run.stations[k];
      if (st.cooking && run.clock >= st.cookEnd) {
        st.cooking = false;
        st.ready.push({ at: st.cookEnd });
        Sfx.goldenDing();
        sparklesAtStation(k);
      }
    }

    // 손님 인내심 · 퇴장
    for (let i = 0; i < run.cfg.slots; i++) {
      const c = run.slots[i];
      if (!c) continue;
      if (c.state === 'waiting') {
        c.patience -= dt;
        if (c.patience <= 0) {
          c.patience = 0;
          c.state = 'leaving';
          c.leaveAt = run.clock + 0.7;
          run.stats.left++;
          if (run.combo > 1) run.combo = 1;
          renderSlot(i);
          fxAtSlot(i, '😤 나갔어요…', 'plain');
          Sfx.fail();
        } else {
          updateMood(c, i);
          if (c.el && c.el.pat) c.el.pat.style.width = Math.max(0, (c.patience / c.patienceMax) * 100).toFixed(1) + '%';
        }
      } else if (c.state === 'leaving' && run.clock >= c.leaveAt) {
        run.slots[i] = null;
        renderSlot(i);
        if (run.arriveCd < 0.3) run.arriveCd = 0.3;
      }
    }

    // 다음 손님 입장 (전체 입장 간격)
    run.arriveCd -= dt;
    if (run.arriveCd <= 0) {
      let free = -1;
      for (let i = 0; i < run.cfg.slots; i++) { if (!run.slots[i]) { free = i; break; } }
      if (free >= 0) {
        spawnCustomer(free);
        run.arriveCd = run.arrival * (0.88 + Math.random() * 0.24);
      } else {
        run.arriveCd = 0;
      }
    }

    if (run.timeLeft <= 0) {
      run.timeLeft = 0;
      endDay();
    }
  }

  function renderPlay() {
    if (!run) return;
    // HUD 시간
    const tl = Math.max(0, run.timeLeft);
    const secTxt = String(Math.ceil(tl));
    if (hudTime.textContent !== secTxt) hudTime.textContent = secTxt;
    const urgent = tl <= 10 && !run.ending;
    if (hudTimeBox.classList.contains('urgent') !== urgent) {
      hudTimeBox.classList.toggle('urgent', urgent);
      hudTimeBar.classList.toggle('urgent', urgent);
    }
    timeFill.style.width = Math.max(0, Math.min(100, tl / run.timeTotal * 100)).toFixed(1) + '%';

    // HUD 매출 · 목표
    const tg = run.cfg.targets;
    const revTxt = won(run.revenue);
    if (hudRev.textContent !== revTxt) hudRev.textContent = revTxt;
    const stars = starsFor(run.revenue, tg);
    const goalPct = Math.max(0, Math.min(100, run.revenue / tg[2] * 100));
    goalFill.style.width = goalPct.toFixed(1) + '%';
    tick1.classList.toggle('on', run.revenue >= tg[0]);
    tick2.classList.toggle('on', run.revenue >= tg[1]);
    tick3.classList.toggle('on', run.revenue >= tg[2]);
    const starTxt = stars >= 3 ? '★★★ 달성!' : '★' + stars + ' · 다음 ★' + (stars + 1) + ' ' + won(tg[stars]);
    if (hudStar.textContent !== starTxt) hudStar.textContent = starTxt;
    const comboOn = run.combo >= 2;
    if (hudCombo.hidden === comboOn) hudCombo.hidden = !comboOn;
    if (comboOn) {
      const cTxt = '🔥 콤보 x' + run.combo;
      if (hudCombo.textContent !== cTxt) hudCombo.textContent = cTxt;
    }

    // 조리대
    for (let i = 0; i < run.stations.length; i++) {
      const st = run.stations[i];
      const el = stationEls[i];
      if (!el) continue;
      let state, gold = false, rem = 0, prog = 0;
      if (!st.unlocked) state = 'locked';
      else if (st.ready.length > 0) { state = 'ready'; gold = (run.clock - st.ready[0].at) <= GOLD_WINDOW; }
      else if (st.cooking) { state = 'cooking'; rem = Math.max(0, st.cookEnd - run.clock); prog = 1 - rem / st.cookDur; }
      else state = 'idle';
      if (el.dataset.state !== state) el.dataset.state = state;
      const goldNow = state === 'ready' && gold;
      if (el.classList.contains('gold') !== goldNow) el.classList.toggle('gold', goldNow);

      let txt;
      if (state === 'locked') txt = '🔒 ' + MENUS[st.menu].unlockDay + '일차 해금';
      else if (state === 'cooking') txt = rem.toFixed(1) + '초 조리 중…';
      else if (state === 'ready') txt = (goldNow ? '✨ 황금! 탭 서빙' : '👆 탭해서 서빙!') + (st.ready.length > 1 ? ' ×' + st.ready.length : '');
      else txt = '눌러서 조리 시작';
      if (st._txt !== txt) { st._txt = txt; const sEl = el.querySelector('.st-status'); if (sEl) sEl.textContent = txt; }

      if (state === 'cooking') {
        const bar = el.querySelector('.st-bar-fill');
        if (bar) bar.style.width = Math.max(0, Math.min(100, prog * 100)).toFixed(1) + '%';
      }
      const plateEl = el.querySelector('.st-plates');
      const cap = run.capacity;
      if (cap > 1 && (st.ready.length > 0 || st.cooking)) {
        const pTxt = '접시 ' + st.ready.length + '/' + cap;
        if (plateEl.hidden) plateEl.hidden = false;
        if (plateEl.textContent !== pTxt) plateEl.textContent = pTxt;
      } else if (!plateEl.hidden) plateEl.hidden = true;
    }
  }

  /* ============================================================
   * 13. 조작 — 조리대 탭 · 동전 수거
   * ============================================================ */
  function onStationTap(i) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    Sfx.ensure();
    const st = run.stations[i];
    if (!st.unlocked) {
      toast(MENUS[st.menu].unlockDay + '일차에 해금되는 메뉴예요!');
      Sfx.deny();
      return;
    }
    if (st.ready.length > 0) {
      // 가장 인내심이 낮은(= 급한) 손님에게 서빙
      let target = -1, bestRatio = 9;
      for (let s = 0; s < run.cfg.slots; s++) {
        const c = run.slots[s];
        if (c && c.state === 'waiting' && c.items.some(function (it) { return !it.done && it.m === st.menu; })) {
          const ratio = c.patience / c.patienceMax;
          if (ratio < bestRatio) { bestRatio = ratio; target = s; }
        }
      }
      if (target >= 0) { serveItem(i, target); return; }
      if (st.ready.length < run.capacity && !st.cooking) { startCooking(i); return; }
      fxAtStation(i, '기다리는 손님이 없어요', 'plain');
      return;
    }
    if (st.cooking) return;
    startCooking(i);
  }

  function startCooking(i) {
    const st = run.stations[i];
    if (st.cooking || st.ready.length >= run.capacity) return;
    st.cooking = true;
    st.cookStart = run.clock;
    st.cookDur = MENUS[st.menu].cook * run.cookMult;
    st.cookEnd = run.clock + st.cookDur;
    Sfx.cookStart(st.menu);
    fxAtStation(i, '조리 시작!', 'plain');
  }

  function serveItem(si, slotIdx) {
    const st = run.stations[si];
    const c = run.slots[slotIdx];
    const item = st.ready.shift();
    const gold = (run.clock - item.at) <= GOLD_WINDOW;
    const menu = st.menu;
    const price = run.priceOf(menu);
    const it = c.items.find(function (x) { return !x.done && x.m === menu; });
    if (it) it.done = true;

    if (c.el && c.el.bubble) {
      const chip = c.el.bubble.querySelector('.bubble-item[data-menu="' + menu + '"]:not(.served)');
      if (chip) chip.classList.add('served');
    }

    if (gold) {
      const goldTip = r10(price * GOLD_TIP_RATE);
      c.goldAcc += goldTip;
      run.stats.golden++;
      run.stats.goldTip += goldTip;
      fxAtSlot(slotIdx, '✨ 황금! +' + won(goldTip), 'gold');
      sparklesAtSlot(slotIdx);
      Sfx.goldServe();
    } else {
      Sfx.serve();
    }

    const remaining = c.items.filter(function (x) { return !x.done; }).length;
    if (remaining > 0) {
      c.patience = Math.min(c.patienceMax, c.patience + PARTIAL_HEAL * c.patienceMax);
      run.stats.partial++;
      fxAtSlot(slotIdx, '+힘! 인내심 회복', 'heal', 26);
      Sfx.heal();
      updateMood(c, slotIdx);
      if (c.el && c.el.pat) c.el.pat.style.width = Math.max(0, (c.patience / c.patienceMax) * 100).toFixed(1) + '%';
    } else {
      completeOrder(slotIdx, gold);
    }
  }

  function completeOrder(slotIdx, lastGold) {
    const c = run.slots[slotIdx];
    const cd = CUSTOMERS[c.type];
    const total = c.items.reduce(function (s, it) { return s + run.priceOf(it.m); }, 0);
    const ratio = c.patience / c.patienceMax;
    let tip = 0;
    if (ratio >= run.tipThreshold) {
      tip = r10(total * BASE_TIP_RATE * cd.tipMult * run.ev.tip);
      run.stats.tips += tip;
    }
    if (run.clock - run.lastCompleteAt <= COMBO_WINDOW) run.combo = Math.min(MAX_COMBO, run.combo + 1);
    else run.combo = 1;
    run.lastCompleteAt = run.clock;
    run.comboBest = Math.max(run.comboBest, run.combo);

    let comboBonus = 0;
    if (run.combo >= 2) {
      comboBonus = r10(COMBO_BONUS * run.ev.combo * (run.combo === MAX_COMBO ? 2 : 1));
      run.stats.comboBonus += comboBonus;
      fxAtSlot(slotIdx, '🔥 콤보 x' + run.combo + ' +' + won(comboBonus), 'combo', 24);
      Sfx.combo(run.combo);
    }
    c.coin = total + tip + c.goldAcc + comboBonus;
    c.tip = tip; c.comboBonus = comboBonus; c.goldTip = c.goldAcc;
    c.goldAcc = 0;
    c.state = 'done';
    c.doneAt = run.clock;
    c.mood = 'happy';
    renderSlot(slotIdx);
    if (run.combo >= 2) sparklesAtSlot(slotIdx);
  }

  function onCoinTap(slotIdx) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    const c = run.slots[slotIdx];
    if (!c || c.state !== 'done') return;
    run.revenue += c.coin;
    run.stats.served++;
    fxAtSlot(slotIdx, '+' + won(c.coin), 'coin');
    Sfx.coin();
    run.slots[slotIdx] = null;
    renderSlot(slotIdx);
    if (run.arriveCd < 0.25) run.arriveCd = 0.25;
  }

  /* ============================================================
   * 14. 하루 끝 · 결과 · 상점
   * ============================================================ */
  function endDay() {
    if (!run || run.ending) return;
    run.ending = true;
    // 마감 시 남아 있던 동전 더미는 자동으로 챙겨요
    let auto = 0;
    for (let i = 0; i < run.cfg.slots; i++) {
      const c = run.slots[i];
      if (c && c.state === 'done') { auto += c.coin; run.stats.served++; }
    }
    run.revenue += auto;

    const stars = starsFor(run.revenue, run.cfg.targets);
    const cleared = stars >= 1;
    const key = String(run.day);
    const prev = save.best[key] || { stars: 0, revenue: 0 };
    const isNewBest = run.revenue > prev.revenue || stars > prev.stars;

    save.coins += run.revenue;
    save.totalEarned += run.revenue;
    save.best[key] = { stars: Math.max(prev.stars, stars), revenue: Math.max(prev.revenue, run.revenue) };
    const unlockedNow = (run.day === 5 && cleared && !save.infiniteUnlocked);
    if (unlockedNow) save.infiniteUnlocked = true;
    if (cleared) {
      save.day = run.day + 1;
      if (save.day >= 6) save.infiniteUnlocked = true;
      save.maxDayReached = Math.max(save.maxDayReached || 1, save.day);
    }
    persist();

    lastResult = {
      day: run.day, revenue: run.revenue, stars: stars, cleared: cleared,
      targets: run.cfg.targets.slice(), stats: Object.assign({}, run.stats),
      eventId: run.evId, isNewBest: isNewBest, unlockedNow: unlockedNow, infinite: run.cfg.infinite,
    };

    endFlashIco.textContent = cleared ? (run.day === 5 ? '🏆' : '🎉') : '🔔';
    endFlashTxt.textContent = cleared ? (run.day === 5 ? '골목 맛집 등극!' : '영업 성공!') : '영업 종료!';
    endFlash.hidden = false;
    Sfx.closeBell();
    setTimeout(function () { Sfx.result(cleared); }, 420);

    setTimeout(function () {
      endFlash.hidden = true;
      showShop(lastResult);
    }, 950);
  }

  function showShop(res) {
    phase = 'shop';
    showScreen('shop');
    app.dataset.event = res.eventId;

    // 별 3개
    let starsHtml = '';
    for (let k = 0; k < 3; k++) starsHtml += starSvg(k < res.stars, k < res.stars ? 'earned' : '');
    resStars.innerHTML = starsHtml;
    resultCard.dataset.stars = String(res.stars);

    // 제목
    let title;
    if (res.stars === 3) title = '🎉 완벽한 영업! ★★★';
    else if (res.stars === 2) title = '🎉 영업 성공! ★★';
    else if (res.stars === 1) title = '✅ 영업 성공! ★';
    else title = '😅 아쉬워요! 별 1개가 필요해요';
    if (res.cleared && res.day >= 6) title = '♾️ ' + res.day + '일차 돌파! ' + '★'.repeat(res.stars);
    resTitle.textContent = title;
    resRev.textContent = won(res.revenue);

    // 목표 3칸
    resTargets.innerHTML = res.targets.map(function (t, k) {
      return '<span class="' + (res.revenue >= t ? 'on' : '') + '">★' + (k + 1) + ' ' + fmt(t) + '</span>';
    }).join('');

    const st = res.stats;
    resStats.textContent = '손님 ' + st.served + '명 · 황금 서빙 ' + st.golden + '회 · 최고 콤보 x' + (run ? run.comboBest : 1) + ' · 받은 팁 ' + won(st.tips + st.goldTip);

    // 배너
    if (res.unlockedNow) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>🏆 골목 맛집 등극!</span><small>무한 경영 모드 해금 — 6일차부터 끝없이 도전해요!</small>';
    } else if (res.cleared && res.day >= 6) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>♾️ 무한 경영 ' + res.day + '일차 돌파!</span><small>다음은 ' + (res.day + 1) + '일차 — 목표 매출이 조금 더 높아져요</small>';
    } else if (!res.cleared) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>🔄 같은 날 다시 도전!</span><small>업그레이드는 그대로 남아 있어요</small>';
      resBanner.style.background = 'linear-gradient(90deg,#e6ddd2,#f5efe6 50%,#e6ddd2)';
      resBanner.style.color = '#5c4a3a';
      resBanner.style.borderColor = '#f2ebe2';
    } else {
      resBanner.hidden = true;
      resBanner.style.background = '';
      resBanner.style.color = '';
      resBanner.style.borderColor = '';
    }
    if (res.unlockedNow || (res.cleared && res.day >= 6)) { resBanner.style.background = ''; resBanner.style.color = ''; resBanner.style.borderColor = ''; }

    // 상점 헤더
    shopDayPill.textContent = res.day >= 6 ? '♾️ 무한 ' + res.day + '일차' : res.day + '일차 영업';
    shopDayPill.classList.toggle('inf', res.day >= 6);
    walletEl.textContent = won(save.coins);
    renderUpgrades('');

    // 다음 버튼
    if (res.cleared) {
      if (save.day === 6 && res.unlockedNow) btnNextDay.textContent = '▶ 6일차 · 무한 경영 시작!';
      else if (save.day >= 6) btnNextDay.textContent = '▶ ♾️ ' + save.day + '일차 영업 시작';
      else btnNextDay.textContent = '▶ ' + save.day + '일차 영업 시작';
    } else {
      btnNextDay.textContent = '🔄 ' + res.day + '일차 다시 도전';
    }
  }

  function renderUpgrades(justBoughtId) {
    let html = '';
    UPGRADES.forEach(function (up) {
      const lv = save.upgrades[up.id];
      const maxed = lv >= MAX_LV;
      const cost = maxed ? 0 : up.costs[lv];
      const afford = !maxed && save.coins >= cost;
      html +=
        '<div class="up-row' + (justBoughtId === up.id ? ' just' : '') + '" data-id="' + up.id + '" data-afford="' + (afford ? '1' : '0') + '">' +
        '<div class="up-ico" style="--c:' + up.color + '">' + up.icon + '</div>' +
        '<div class="up-mid">' +
        '<div class="up-name">' + up.name + '<span class="up-lv">Lv.' + lv + '/' + MAX_LV + '</span></div>' +
        '<div class="up-pips">' + [0, 1, 2, 3, 4].map(function (k) { return '<i class="' + (k < lv ? 'on' : '') + '"></i>'; }).join('') + '</div>' +
        '<div class="up-eff">' + (maxed ? '최고! ' + up.eff(lv) : '<b>다음</b> ' + (up.nextFull ? up.nextFull(lv) : up.next(lv))) + '</div>' +
        '</div>' +
        '<button class="up-buy' + (maxed ? ' maxed' : '') + '" type="button" data-buy="' + up.id + '"' + (!afford ? ' disabled' : '') + '>' +
        (maxed ? 'MAX' : '<small>업그레이드</small>' + won(cost)) +
        '</button>' +
        '</div>';
    });
    upListEl.innerHTML = html;
  }

  function buyUpgrade(id) {
    const up = UPGRADES.find(function (u) { return u.id === id; });
    if (!up) return;
    const lv = save.upgrades[id];
    if (lv >= MAX_LV) return;
    const cost = up.costs[lv];
    Sfx.ensure();
    if (save.coins < cost) { Sfx.deny(); toast('보유 금액이 부족해요!'); return; }
    save.coins -= cost;
    save.upgrades[id] = lv + 1;
    persist();
    Sfx.upgrade();
    walletEl.textContent = won(save.coins);
    renderUpgrades(id);
    toast(up.name + ' Lv.' + (lv + 1) + ' 달성! 다음 날부터 체감돼요');
  }

  /* ============================================================
   * 15. 일시정지 · 메인 루프 · 이벤트 연결
   * ============================================================ */
  function pauseGame() {
    if (!run || phase !== 'play' || run.paused || run.ending) return;
    run.paused = true;
    pauseOverlay.hidden = false;
    Sfx.tick();
  }
  function resumeGame() {
    if (!run) return;
    pauseOverlay.hidden = true;
    run.paused = false;
    lastTs = performance.now();
  }
  function quitToHome() {
    pauseOverlay.hidden = true;
    run = null;
    phase = 'home';
    showScreen('home');
    renderHome();
  }

  function loop(ts) {
    requestAnimationFrame(loop);
    if (phase !== 'play' || !run || run.paused || run.ending) { lastTs = ts; return; }
    let dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(dt > 0)) dt = 0;
    if (dt > 0.12) dt = 0.12;
    if (dt > 0) advance(dt);
    if (run && phase === 'play') renderPlay();
  }

  function bind() {
    btnMuteHome.addEventListener('click', toggleSound);
    btnMutePlay.addEventListener('click', toggleSound);
    btnMuteShop.addEventListener('click', toggleSound);

    btnStart.addEventListener('click', function () {
      Sfx.ensure(); Sfx.tick();
      prepareDay(save.day);
    });
    btnReset.addEventListener('click', armResetOrWipe);
    btnIntroStart.addEventListener('click', function () { Sfx.ensure(); startPrepared(); });

    btnPause.addEventListener('click', pauseGame);
    btnResume.addEventListener('click', resumeGame);
    btnQuit.addEventListener('click', quitToHome);

    // 동전 더미: 완료된 슬롯 아무 데나 탭하면 수거
    slotsEl.addEventListener('click', function (e) {
      const slotEl = e.target.closest ? e.target.closest('.slot') : null;
      if (!slotEl) return;
      const idx = parseInt(slotEl.dataset.slot, 10);
      if (slotEl.dataset.state === 'done') onCoinTap(idx);
    });

    // 상점 업그레이드 구매 (이벤트 위임)
    upListEl.addEventListener('click', function (e) {
      const btn = e.target.closest ? e.target.closest('.up-buy') : null;
      if (!btn || btn.disabled) return;
      buyUpgrade(btn.dataset.buy);
    });

    btnNextDay.addEventListener('click', function () {
      Sfx.ensure(); Sfx.tick();
      prepareDay(save.day);
    });
    btnShopHome.addEventListener('click', function () {
      phase = 'home';
      showScreen('home');
      renderHome();
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden && phase === 'play') pauseGame();
    });
    window.addEventListener('blur', function () {
      if (phase === 'play' && run && !run.paused && !run.ending) pauseGame();
    });
  }

  /* ============================================================
   * 16. QA · 디버그 훅
   * ============================================================ */
  window.__BT = {
    version: '20261227a',
    state: function () {
      const base = {
        phase: phase, day: save.day, coins: save.coins, sound: save.sound,
        upgrades: Object.assign({}, save.upgrades),
        best: JSON.parse(JSON.stringify(save.best)),
        infiniteUnlocked: save.infiniteUnlocked,
        prepared: prepared ? { day: prepared.day, eventId: prepared.evId, targets: prepared.cfg.targets.slice() } : null,
      };
      if (!run) return base;
      const stars = starsFor(run.revenue, run.cfg.targets);
      return Object.assign(base, {
        day: run.day, eventId: run.evId, eventName: run.ev.name, eventIcon: run.ev.icon,
        eventDesc: run.ev.desc,
        infinite: run.cfg.infinite,
        eventMods: {
          golden: run.ev.golden, tip: run.ev.tip, patience: run.ev.patience, cook: run.ev.cook,
          arrival: run.ev.arrival, setAdd: run.ev.setAdd, combo: run.ev.combo,
          weight: Object.assign({}, run.ev.weight), price: Object.assign({}, run.ev.price),
        },
        arrivalBase: run.cfg.arrival,
        timeLeft: +run.timeLeft.toFixed(2), timeTotal: run.timeTotal, clock: +run.clock.toFixed(2),
        revenue: run.revenue, stars: stars, targets: run.cfg.targets.slice(),
        combo: run.combo, comboBest: run.comboBest,
        comboTimer: run.combo > 1 ? +Math.max(0, COMBO_WINDOW - (run.clock - run.lastCompleteAt)).toFixed(2) : 0,
        capacity: run.capacity, cookMult: +run.cookMult.toFixed(3), priceAdd: run.priceAdd,
        tipThreshold: +run.tipThreshold.toFixed(3), arrival: +run.arrival.toFixed(2),
        upgradeLv: Object.assign({}, run.lv),
        paused: run.paused, ending: run.ending,
        stats: Object.assign({}, run.stats),
        slots: run.slots.map(function (c, i) {
          if (i >= run.cfg.slots) return { slot: i, state: 'locked' };
          if (!c) return { slot: i, state: 'empty' };
          return {
            slot: i, state: c.state, type: c.type, typeName: CUSTOMERS[c.type].name,
            patience: +c.patience.toFixed(2), patienceMax: +c.patienceMax.toFixed(2),
            ratio: +(c.patience / c.patienceMax).toFixed(3), mood: c.mood,
            order: c.items.map(function (x) { return x.m; }),
            left: c.items.filter(function (x) { return !x.done; }).map(function (x) { return x.m; }),
            served: c.items.filter(function (x) { return x.done; }).map(function (x) { return x.m; }),
            coin: c.coin, goldAcc: c.goldAcc, goldTip: c.goldTip || 0, tip: c.tip || 0, comboBonus: c.comboBonus || 0,
            isGoldCustomer: c.type === 'golden',
          };
        }),
        stations: run.stations.map(function (st, i) {
          const state = !st.unlocked ? 'locked' : st.ready.length > 0 ? 'ready' : st.cooking ? 'cooking' : 'idle';
          return {
            index: i, menu: st.menu, name: MENUS[st.menu].name, unlocked: st.unlocked, state: state,
            ready: st.ready.length,
            readyAges: st.ready.map(function (r) { return +(run.clock - r.at).toFixed(2); }),
            gold: st.ready.length > 0 && (run.clock - st.ready[0].at) <= GOLD_WINDOW,
            goldLeft: st.ready.length > 0 ? +Math.max(0, GOLD_WINDOW - (run.clock - st.ready[0].at)).toFixed(2) : 0,
            cooking: st.cooking,
            cookLeft: st.cooking ? +Math.max(0, st.cookEnd - run.clock).toFixed(2) : 0,
            cookDur: +st.cookDur.toFixed(2), cookMult: +run.cookMult.toFixed(3),
            capacity: run.capacity, price: run.priceOf(st.menu),
          };
        }),
      });
    },
    debug: {
      // 저장 상태 일부를 바꾸고 저장한다 (타이틀이면 바로 다시 그림)
      setSave: function (patch) {
        if (patch) {
          Object.keys(patch).forEach(function (k) { save[k] = patch[k]; });
          if (save.upgrades) for (const k of UP_IDS) save.upgrades[k] = clamp(parseInt(save.upgrades[k], 10) || 0, 0, MAX_LV);
        }
        persist();
        if (phase === 'home') renderHome();
      },
      resetSave: function () { save = freshSave(); persist(); if (phase === 'home') renderHome(); },
      // QA 전용: 원하는 일차(·이벤트)를 바로 영업 준비 카드로 연다
      prepare: function (day, evId) {
        if (phase === 'play') return false;
        if (phase === 'shop') { showScreen('home'); phase = 'home'; renderHome(); }
        prepareDay(day, evId || undefined);
        return true;
      },
      // QA 전용: 남은 시간을 줄여 하루를 빨리 마무리
      warp: function (sec) {
        if (!run || phase !== 'play' || run.ending) return false;
        run.timeLeft = Math.max(0.05, run.timeLeft - sec);
        return true;
      },
      // QA 전용: 슬롯에 원하는 손님을 바로 앉힌다
      spawn: function (slotIdx, type, order) {
        if (!run || phase !== 'play' || slotIdx < 0 || slotIdx >= run.cfg.slots) return false;
        const cd = CUSTOMERS[type] || CUSTOMERS.student;
        const pMax = (cd.patience + 2.5 * run.lv.service) * run.ev.patience;
        const items = (order || ['odeng', 'tteok']).map(function (m) { return { m: m, done: false }; });
        run.slots[slotIdx] = { type: cd.id, items: items, patience: pMax, patienceMax: pMax, state: 'waiting', goldAcc: 0, mood: null, coin: 0, doneAt: 0, leaveAt: 0, el: null };
        renderSlot(slotIdx);
        updateMood(run.slots[slotIdx], slotIdx);
        if (run.slots[slotIdx].el && run.slots[slotIdx].el.pat) run.slots[slotIdx].el.pat.style.width = '100%';
        return true;
      },
      // QA 전용: 조리대를 바로 완성 상태로 (age초 전에 완성된 것처럼)
      finish: function (stationIdx, age) {
        if (!run || phase !== 'play' || !run.stations[stationIdx]) return false;
        const st = run.stations[stationIdx];
        if (!st.unlocked) return false;
        st.cooking = false;
        st.ready.push({ at: run.clock - (age || 0) });
        return true;
      },
      addCoins: function (n) { save.coins = Math.max(0, save.coins + (parseInt(n, 10) || 0)); persist(); walletEl.textContent = won(save.coins); if (phase === 'shop') renderUpgrades(''); },
      // QA 전용: 실제 주문 생성기로 n개 뽑아 메뉴·주문 크기 분포를 확인
      sampleOrders: function (ctype, n) {
        if (!run || phase !== 'play') return null;
        n = n || 300;
        const menus = {}, sizes = {};
        for (let k = 0; k < n; k++) {
          const o = makeOrder(ctype || pickCustomerType());
          sizes[o.length] = (sizes[o.length] || 0) + 1;
          o.forEach(function (m) { menus[m] = (menus[m] || 0) + 1; });
        }
        return { menus: menus, sizes: sizes, n: n };
      },
      // QA 전용: 실제 손님 유형 추첨 분포
      sampleTypes: function (n) {
        if (!run || phase !== 'play') return null;
        n = n || 1000;
        const t = {};
        for (let k = 0; k < n; k++) { const x = pickCustomerType(); t[x] = (t[x] || 0) + 1; }
        return t;
      },
      // QA 전용: 손님 인내심을 비율로 설정 (예: 0.6)
      setPatience: function (slotIdx, ratio) {
        const c = run && run.slots[slotIdx];
        if (!c || c.state !== 'waiting') return false;
        c.patience = Math.max(0.01, Math.min(1, ratio)) * c.patienceMax;
        updateMood(c, slotIdx);
        return true;
      },
    },
  };

  /* ============================================================
   * 17. 시작
   * ============================================================ */
  bind();
  applySoundUi();
  renderHome();
  showScreen('home');
  requestAnimationFrame(loop);
})();

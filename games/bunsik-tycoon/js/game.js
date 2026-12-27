/* =====================================================================
   🍢 골목 분식 푸드트럭 v2 — 게임 로직 (100% 오리지널 · 무료 GPU 일러스트 + 합성음)
   · 3단 화면: ① 트럭 창문(손님·주문·인내심) ② 재료함·서빙 트레이 ③ 뒤쪽 조리기구 5종
   · 손맛: 재료 톡 → 조리 → 완성 톡(3초 황금) → 트레이 톡 → 손님 톡 서빙
   · 업그레이드: 조리기구 Lv.1~4(다구·속도·고급 외형·자동화) + 가게(간판·음악·친절·인테리어)
   · 1~5일차 성장 → 5일차 ★1 클리어 시 무한 경영(6일차~) + 오늘의 이벤트
   ===================================================================== */
(function () {
  'use strict';

  /* ============================================================
   * 1. 데이터 · 상수
   * ============================================================ */
  const SAVE_KEY = 'bunsik.save.v2';
  const GOLD_WINDOW = 3.0;     // 완성 직후 황금 타이밍(초)
  const GOLD_BONUS = 0.25;     // 황금 접시 서빙 보너스(음식값의 +25%)
  const COMBO_WINDOW = 6.0;    // 6초 내 다음 주문 완성 → 콤보 +1
  const COMBO_BONUS = 500;     // 콤보 스텝당 +500원
  const MAX_COMBO = 5;
  const BASE_TIP = 0.25;       // 만족 팁 25%
  const PARTIAL_HEAL = 0.15;   // 세트 부분 서빙 시 인내심 +15%
  const INF_GROWTH = 1.12;

  const MENUS = {
    tteok:  { id: 'tteok',  name: '떡볶이',   short: '떡',   emoji: '🍢', price: 4000, cook: 3.0, art: 'assets/food_tteok.webp',  unlockDay: 1 },
    eomuk:  { id: 'eomuk',  name: '어묵탕',   short: '어묵', emoji: '🍥', price: 3000, cook: 2.0, art: 'assets/food_eomuk.webp',  unlockDay: 1 },
    gimbap: { id: 'gimbap', name: '김밥',     short: '김밥', emoji: '🍙', price: 4500, cook: 2.6, art: 'assets/food_gimbap.webp', unlockDay: 2 },
    fry:    { id: 'fry',    name: '모듬튀김', short: '튀김', emoji: '🍤', price: 5000, cook: 3.6, art: 'assets/food_fried.webp',  unlockDay: 3 },
    drink:  { id: 'drink',  name: '시원 음료', short: '음료', emoji: '🥤', price: 2500, cook: 1.4, art: 'assets/food_drink.webp',  unlockDay: 4 },
  };
  const MENU_IDS = ['tteok', 'eomuk', 'gimbap', 'fry', 'drink'];

  const TOPPINGS = {
    cheese: { id: 'cheese', name: '치즈', emoji: '🧀', price: 800, for: ['tteok', 'gimbap', 'fry'] },
    egg:    { id: 'egg',    name: '계란', emoji: '🥚', price: 600, for: ['tteok', 'eomuk'] },
  };
  const TOP_IDS = ['cheese', 'egg'];

  // 조리기구 5종 — Lv.1~4 (Lv.2 스테인리스 · Lv.3 다구/황동 · Lv.4 골드 자동화)
  const STATIONS = [
    { id: 'tteok',  menu: 'tteok',  name: '떡볶이 솥',    art: 'assets/st_tteok_lv1.webp', artLv3: 'assets/st_tteok_lv3.webp', costs: [0, 16000, 42000, 98000],  autoFrom: 4 },
    { id: 'eomuk',  menu: 'eomuk',  name: '어묵 통',      art: 'assets/st_eomuk.webp',      costs: [0, 14000, 36000, 86000],  autoFrom: 4 },
    { id: 'gimbap', menu: 'gimbap', name: '김밥 도마',    art: 'assets/st_gimbap.webp',     costs: [0, 18000, 46000, 105000], autoFrom: 4 },
    { id: 'fry',    menu: 'fry',    name: '튀김기',       art: 'assets/st_fryer.webp',      costs: [0, 20000, 50000, 115000], autoFrom: 4 },
    { id: 'drink',  menu: 'drink',  name: '음료 디스펜서', art: 'assets/st_drink.webp',      costs: [0, 12000, 30000, 72000],  autoFrom: 3 },
  ];
  const ST_SPEED = [0, 1.0, 1.3, 1.55, 1.85];     // 레벨별 조리 속도 배율
  const ST_SLOTS = [0, 1, 1, 2, 3];                // 레벨별 동시 조리 구(槽) 수
  const ST_LVNAME = ['', '기본', '스테인리스', '황동·인덕션', '골드 자동'];

  // 가게 업그레이드 (손님 유지)
  const HOUSE = [
    { id: 'sign',     icon: '🪧', name: '간판·어닝',        max: 4, costs: [12000, 30000, 70000, 150000] },
    { id: 'music',    icon: '🎵', name: '골목 음악',        max: 4, costs: [10000, 26000, 60000, 130000] },
    { id: 'service',  icon: '😊', name: '친절 서비스',      max: 4, costs: [12000, 30000, 66000, 140000] },
    { id: 'interior', icon: '🪑', name: '대기 의자·인테리어', max: 3, costs: [18000, 42000, 90000] },
  ];
  const HOUSE_IDS = ['sign', 'music', 'service', 'interior'];

  const CUSTOMERS = {
    student: { id: 'student', name: '동네 학생', img: 'assets/cust_student.webp', patience: 12.5, weight: 36, tipMult: 1.0 },
    office:  { id: 'office',  name: '바쁜 직장인', img: 'assets/cust_office.webp',  patience: 9.0,  weight: 24, tipMult: 1.35 },
    grandma: { id: 'grandma', name: '단골 할머니', img: 'assets/cust_grandma.webp', patience: 16.5, weight: 20, tipMult: 1.0 },
    golden:  { id: 'golden',  name: '⭐ 황금 단골', img: 'assets/cust_office.webp', patience: 11.0, weight: 7, tipMult: 2.0, fromDay: 4 },
  };
  const CUST_IDS = ['student', 'office', 'grandma', 'golden'];

  const EVENTS = {
    normal: { id: 'normal', icon: '🌤️', name: '평온한 평일', desc: '특별한 일 없이 평온한 장사 날이에요.',
      price: {}, tip: 1, patience: 1, cook: 1, arrival: 1, combo: 1, custW: {}, menuW: {}, topAdd: 0, sizeAdd: 0 },
    rain:   { id: 'rain',   icon: '☔', name: '비 오는 날', desc: '어묵·떡볶이 주문이 몰려요! 두 메뉴는 판매가 ×1.3',
      price: { tteok: 1.3, eomuk: 1.3 }, tip: 1, patience: 1, cook: 1, arrival: 1, combo: 1, custW: {}, menuW: { tteok: 2.4, eomuk: 2.4 }, topAdd: 0, sizeAdd: 0 },
    school: { id: 'school', icon: '🏫', name: '하교 러시', desc: '학생 손님이 몰려오고 주문이 길어져요! 콤보 보너스 ×1.5',
      price: {}, tip: 1, patience: 1, cook: 1, arrival: 1, combo: 1.5, custW: { student: 3 }, menuW: { gimbap: 1.6, drink: 1.5 }, topAdd: 0.05, sizeAdd: 0.20 },
    tv:     { id: 'tv',     icon: '📺', name: '동네 맛집 방송', desc: '황금 단골 등장 확률 ×2.5! 만족 팁도 ×1.5',
      price: {}, tip: 1.5, patience: 1, cook: 1, arrival: 1, combo: 1, custW: { golden: 2.5 }, menuW: {}, topAdd: 0, sizeAdd: 0 },
    picnic: { id: 'picnic', icon: '🌸', name: '소풍 단체 손님', desc: '김밥 주문이 몰려요! 오늘은 손님 인내심 +20%',
      price: {}, tip: 1, patience: 1.2, cook: 1, arrival: 1, combo: 1, custW: {}, menuW: { gimbap: 3 }, topAdd: 0, sizeAdd: 0.1 },
    fever:  { id: 'fever',  icon: '🔥', name: '황금 피버 타임', desc: '전 메뉴 조리 속도 +25%! 손님 입장도 부쩍 빨라져요',
      price: {}, tip: 1, patience: 1, cook: 0.8, arrival: 0.65, combo: 1, custW: {}, menuW: {}, topAdd: 0, sizeAdd: 0 },
  };
  const INF_EVENTS = ['rain', 'school', 'tv', 'picnic', 'fever'];

  // 1~5일차 성장 스테이지
  const GROWTH_DAYS = {
    1: { time: 60, slots: 2, sizes: [[1, 1.00]],                     arrival: 4.6, targets: [34000, 46000, 58000],   fixed: 'normal', topRate: 0 },
    2: { time: 65, slots: 3, sizes: [[1, 0.75], [2, 0.25]],          arrival: 4.4, targets: [52000, 70000, 88000],   fixed: 'normal', topRate: 0 },
    3: { time: 70, slots: 3, sizes: [[1, 0.55], [2, 0.45]],          arrival: 4.2, targets: [78000, 102000, 126000], fixed: 'rain',   topRate: 0 },
    4: { time: 75, slots: 3, sizes: [[1, 0.30], [2, 0.55], [3, 0.15]], arrival: 4.0, targets: [105000, 135000, 168000], fixed: 'tv',  topRate: 0.25 },
    5: { time: 80, slots: 3, sizes: [[1, 0.10], [2, 0.50], [3, 0.40]], arrival: 3.8, targets: [135000, 172000, 210000], fixed: 'fever', topRate: 0.35 },
  };
  const INF_SIZE = [[2, 0.35], [3, 0.65]];

  /* ============================================================
   * 2. 유틸
   * ============================================================ */
  function $(id) { return document.getElementById(id); }
  function fmt(n) { return Math.round(n).toLocaleString('ko-KR'); }
  function won(n) { return '₩' + fmt(n); }
  function r10(x) { return Math.round(x / 10) * 10; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function starsFor(rev, targets) { return rev >= targets[2] ? 3 : rev >= targets[1] ? 2 : rev >= targets[0] ? 1 : 0; }
  function pickWeighted(pairs) {
    let sum = 0; for (let i = 0; i < pairs.length; i++) sum += pairs[i][1];
    let r = Math.random() * sum;
    for (let i = 0; i < pairs.length; i++) { r -= pairs[i][1]; if (r <= 0) return pairs[i][0]; }
    return pairs[pairs.length - 1][0];
  }
  function stationOf(menu) { for (let i = 0; i < STATIONS.length; i++) if (STATIONS[i].menu === menu) return i; return -1; }

  function targetsForDay(day) {
    if (day <= 5) return GROWTH_DAYS[day].targets.slice();
    let base = 135000;
    for (let d = 6; d <= day; d++) base = Math.round(base * INF_GROWTH / 1000) * 1000;
    return [base, Math.round(base * 1.25 / 1000) * 1000, Math.round(base * 1.53 / 1000) * 1000];
  }
  function dayConfig(day) {
    const menus = MENU_IDS.filter(function (m) { return MENUS[m].unlockDay <= day; });
    if (day <= 5) {
      const g = GROWTH_DAYS[day];
      return { day: day, time: g.time, slots: g.slots, sizes: g.sizes, targets: g.targets.slice(), arrival: g.arrival, menus: menus, fixedEvent: g.fixed, topRate: g.topRate, infinite: false, patienceScale: 1 };
    }
    return {
      day: day, time: 80, slots: 3, sizes: INF_SIZE, targets: targetsForDay(day),
      arrival: Math.max(2.4, 3.9 - 0.07 * (day - 6)), menus: menus, fixedEvent: null, topRate: 0.4, infinite: true,
      patienceScale: Math.max(0.82, 1 - 0.02 * (day - 5)),
    };
  }
  function tipRateFor(house) { return BASE_TIP + 0.04 * (house.service || 0) + 0.03 * (house.music || 0); }
  function patienceMultFor(house) { return 1 + 0.10 * (house.sign || 0) + 0.05 * (house.music || 0) + ((house.interior || 0) >= 3 ? 0.10 : 0); }
  function trayCountFor(house) { return 2 + ((house.interior || 0) >= 2 ? 1 : 0) + ((house.interior || 0) >= 3 ? 1 : 0); }

  /* ============================================================
   * 3. 저장
   * ============================================================ */
  function freshSave() {
    return {
      v: 2, day: 1, coins: 0, sound: true,
      st: { tteok: 1, eomuk: 1, gimbap: 1, fry: 1, drink: 1 },
      house: { sign: 0, music: 0, service: 0, interior: 0 },
      best: {}, infiniteUnlocked: false,
    };
  }
  function loadSave() {
    const base = freshSave();
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return base;
      const s = JSON.parse(raw);
      if (!s || s.v !== 2) return base;
      base.day = Math.max(1, parseInt(s.day, 10) || 1);
      base.coins = Math.max(0, Math.round(+s.coins || 0));
      base.sound = s.sound !== false;
      base.infiniteUnlocked = !!s.infiniteUnlocked;
      STATIONS.forEach(function (st) { base.st[st.id] = clamp(parseInt(s.st && s.st[st.id], 10) || 1, 1, 4); });
      HOUSE.forEach(function (h) { base.house[h.id] = clamp(parseInt(s.house && s.house[h.id], 10) || 0, 0, h.max); });
      if (s.best && typeof s.best === 'object') base.best = s.best;
      return base;
    } catch (e) { return base; }
  }
  function persist() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch (e) {} }

  /* ============================================================
   * 4. 효과음 (Web Audio 합성 · 오디오 파일 0개)
   * ============================================================ */
  const Sfx = (function () {
    let ctx = null;
    function ac() {
      if (!save.sound) return null;
      if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ctx = null; } }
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
      tap: function () { tone(760, 0, 0.06, { type: 'triangle', vol: 0.07, to: 980 }); },
      open: function () { tone(660, 0, 0.12, { type: 'sine', vol: 0.08 }); tone(880, 0.09, 0.16, { type: 'sine', vol: 0.08 }); },
      start: function () { tone(523, 0, 0.12, { type: 'triangle', vol: 0.1 }); tone(659, 0.1, 0.12, { type: 'triangle', vol: 0.1 }); tone(784, 0.2, 0.24, { type: 'triangle', vol: 0.11 }); },
      cookStart: function (menu) {
        if (menu === 'tteok') { [0, 0.13, 0.26, 0.4, 0.52].forEach(function (t, i) { tone(240 + (i % 2) * 45, t, 0.14, { type: 'sine', vol: 0.085, to: 170 }); }); }
        else if (menu === 'eomuk') { [0, 0.11, 0.22, 0.35].forEach(function (t, i) { tone(360 + (i % 2) * 55, t, 0.12, { type: 'sine', vol: 0.08, to: 280 }); }); }
        else if (menu === 'gimbap') { tone(560, 0, 0.055, { type: 'square', vol: 0.05 }); tone(300, 0.09, 0.075, { type: 'square', vol: 0.06 }); tone(560, 0.19, 0.055, { type: 'square', vol: 0.045 }); }
        else if (menu === 'fry') { noise(0, 0.5, { freq: 4200, q: 0.6, vol: 0.08 }); noise(0.1, 0.36, { freq: 6500, q: 1.2, vol: 0.045 }); }
        else { tone(880, 0, 0.09, { type: 'sine', vol: 0.075, to: 1320 }); noise(0.02, 0.2, { freq: 5200, q: 0.9, vol: 0.05 }); }
      },
      ding: function () { tone(1174.7, 0, 0.13, { type: 'sine', vol: 0.095 }); tone(1568, 0.08, 0.24, { type: 'sine', vol: 0.085 }); },
      plate: function () { tone(520, 0, 0.08, { type: 'triangle', vol: 0.085, to: 700 }); },
      goldServe: function () { [1568, 1976, 2349].forEach(function (f, i) { tone(f, i * 0.05, 0.16, { type: 'triangle', vol: 0.08 }); }); },
      serve: function () { tone(520, 0, 0.12, { type: 'sine', vol: 0.1, to: 880 }); tone(784, 0.05, 0.1, { type: 'sine', vol: 0.05, to: 1175 }); },
      top: function () { tone(700, 0, 0.07, { type: 'triangle', vol: 0.08 }); tone(1050, 0.06, 0.12, { type: 'triangle', vol: 0.08 }); },
      combo: function (n) { const base = 523 + Math.min(5, n) * 50; [0, 0.07, 0.14].forEach(function (t, i) { tone(base * (1 + i * 0.25), t, 0.14, { type: 'triangle', vol: 0.09 }); }); },
      coin: function () { [1568, 2093, 2637, 2093].forEach(function (f, i) { tone(f, i * 0.045, 0.13, { type: 'sine', vol: 0.075 }); }); },
      upgrade: function () { tone(1046, 0, 0.1, { type: 'triangle', vol: 0.1 }); tone(1568, 0.08, 0.24, { type: 'triangle', vol: 0.11 }); },
      deny: function () { tone(190, 0, 0.16, { type: 'square', vol: 0.05, to: 140 }); },
      closeBell: function () { tone(392, 0, 0.7, { type: 'sine', vol: 0.15, attack: 0.005 }); tone(196, 0.02, 0.9, { type: 'sine', vol: 0.09 }); tone(784, 0, 0.45, { type: 'sine', vol: 0.045 }); },
      win: function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, i * 0.11, 0.28, { type: 'triangle', vol: 0.105 }); }); },
      result: function (cleared) {
        if (cleared) this.win();
        else { [392, 330, 262].forEach(function (f, i) { tone(f, i * 0.16, 0.26, { type: 'triangle', vol: 0.075 }); }); }
      },
    };
  })();

  /* ============================================================
   * 5. DOM 참조 · 상태
   * ============================================================ */
  const app = $('app');
  const screenHome = $('screenHome'), screenPlay = $('screenPlay'), screenShop = $('screenShop');
  const saveCard = $('saveCard');
  const btnStart = $('btnStart'), btnReset = $('btnReset');
  const btnMuteHome = $('btnMuteHome'), btnMutePlay = $('btnMutePlay'), btnMuteShop = $('btnMuteShop');
  const hudDay = $('hudDay'), hudEvent = $('hudEvent'), hudEventIco = $('hudEventIco'), hudEventName = $('hudEventName');
  const hudTime = $('hudTime'), timeFill = $('timeFill'), hudTimeBar = document.querySelector('.hud-timebar');
  const goalFill = $('goalFill'), tick1 = $('tick1'), tick2 = $('tick2'), tick3 = $('tick3');
  const hudRev = $('hudRev'), hudCombo = $('hudCombo'), hudStar = $('hudStar');
  const custSlotsEl = $('custSlots'), ingChipsEl = $('ingChips'), topChipsEl = $('topChips'), traySlotsEl = $('traySlots');
  const stationsEl = $('stations'), fxLayer = $('fxLayer');
  const endFlash = $('endFlash'), endFlashIco = $('endFlashIco'), endFlashTxt = $('endFlashTxt');
  const btnPause = $('btnPause'), pauseOverlay = $('pauseOverlay'), btnResume = $('btnResume'), btnQuit = $('btnQuit');
  const introOverlay = $('introOverlay'), introDay = $('introDay'), introMode = $('introMode');
  const introEvent = $('introEvent'), ieIcon = $('ieIcon'), ieName = $('ieName'), ieDesc = $('ieDesc');
  const introGoals = $('introGoals'), introTip = $('introTip'), btnIntroStart = $('btnIntroStart');
  const shopDayPill = $('shopDayPill'), resultCard = $('resultCard'), resBanner = $('resBanner');
  const resStars = $('resStars'), resTitle = $('resTitle'), resRev = $('resRev'), resTargets = $('resTargets'), resStats = $('resStats');
  const walletEl = $('wallet'), upListEl = $('upList'), btnNextDay = $('btnNextDay'), btnShopHome = $('btnShopHome');
  const tabStations = $('tabStations'), tabHouse = $('tabHouse');
  const toastEl = $('toast');

  let save = loadSave();
  let phase = 'home';        // home | intro | play | shop
  let prepared = null;       // { day, cfg, evId, ev }
  let run = null;            // 진행 중인 하루
  let lastResult = null;
  let shopTab = 'stations';
  let lastTs = 0;
  let toastTimer = 0;
  let resetArmed = 0;

  // 재사용 DOM 캐시
  let custEls = [];          // [{root, body, key, refs}]
  let stationEls = [];       // [{root, art, pips:[], badge, hint, lv}]
  let trayRefs = [];

  /* ============================================================
   * 6. 공용 UI
   * ============================================================ */
  function showScreen(name) {
    screenHome.hidden = name !== 'home';
    screenPlay.hidden = name !== 'play';
    screenShop.hidden = name !== 'shop';
    app.dataset.phase = name === 'play' ? 'play' : name === 'shop' ? 'shop' : 'home';
    document.body.dataset.phase = app.dataset.phase;
  }
  function applySoundUi() {
    const on = !!save.sound;
    [btnMuteHome, btnMutePlay, btnMuteShop].forEach(function (b) {
      if (!b) return;
      b.textContent = on ? '🔊' : '🔇';
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function toggleSound() {
    save.sound = !save.sound; persist(); applySoundUi();
    if (save.sound) Sfx.ensure();
  }
  function toast(msg, ms) {
    toastEl.textContent = msg; toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.hidden = true; }, ms || 1400);
  }
  function centerOf(el) {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  function fxAt(x, y, text, cls, dy) {
    const d = document.createElement('div');
    d.className = 'fx-pop' + (cls ? ' ' + cls : '');
    d.textContent = text;
    d.style.left = x + 'px'; d.style.top = (y - (dy || 0)) + 'px';
    fxLayer.appendChild(d);
    setTimeout(function () { d.remove(); }, 850);
  }
  function sparkles(x, y) {
    for (let i = 0; i < 7; i++) {
      const s = document.createElement('div');
      s.className = 'fx-spark';
      const a = Math.random() * Math.PI * 2, r = 22 + Math.random() * 26;
      s.style.left = x + 'px'; s.style.top = y + 'px';
      s.style.setProperty('--dx', Math.cos(a) * r + 'px');
      s.style.setProperty('--dy', Math.sin(a) * r + 'px');
      fxLayer.appendChild(s);
      setTimeout(function () { s.remove(); }, 600);
    }
  }
  function ringAt(x, y) {
    const s = document.createElement('div'); s.className = 'fx-ring';
    s.style.left = x + 'px'; s.style.top = y + 'px';
    fxLayer.appendChild(s);
    setTimeout(function () { s.remove(); }, 480);
  }

  /* ============================================================
   * 7. 타이틀
   * ============================================================ */
  function renderHome() {
    const d = save.day;
    const doneDays = Object.keys(save.best).length;
    const stTxt = 'Lv.' + save.st.tteok + '·' + save.st.eomuk + '·' + save.st.gimbap + '·' + save.st.fry + '·' + save.st.drink;
    saveCard.innerHTML =
      '<span>📅 <b>' + d + '일차</b> 도전' + (save.infiniteUnlocked ? ' · <b>♾️ 무한 경영</b>' : '') + '</span>' +
      '<small>보유 <b>' + won(save.coins) + '</b> · 조리기구 ' + stTxt + '</small>';
    btnStart.textContent = d === 1 ? '▶ 1일차 장사 시작' : '▶ ' + d + '일차 장사 이어서';
    btnReset.hidden = !(d > 1 || save.coins > 0 || doneDays > 0);
    applySoundUi();
  }
  function armResetOrWipe() {
    const now = Date.now();
    if (now - resetArmed > 2600) {
      resetArmed = now; btnReset.textContent = '한 번 더 누르면 기록 지움!';
      setTimeout(function () { if (Date.now() - resetArmed >= 2500) btnReset.textContent = '기록 지우고 처음부터'; }, 2700);
      return;
    }
    try { localStorage.removeItem(SAVE_KEY); } catch (e) {}
    save = freshSave(); persist(); resetArmed = 0; btnReset.textContent = '기록 지우고 처음부터';
    renderHome(); toast('기록을 지웠어요. 1일차부터 다시!');
  }

  /* ============================================================
   * 8. 영업 준비 · 시작
   * ============================================================ */
  function pickEventFor(day, cfg) {
    if (cfg.fixedEvent) return EVENTS[cfg.fixedEvent];
    return EVENTS[INF_EVENTS[Math.floor(Math.random() * INF_EVENTS.length)]];
  }
  function prepareDay(day) {
    const cfg = dayConfig(day);
    const ev = pickEventFor(day, cfg);
    prepared = { day: day, cfg: cfg, evId: ev.id, ev: ev };
    const unlocked = cfg.menus.map(function (m) { return MENUS[m].emoji + MENUS[m].name; }).join(' · ');
    introDay.textContent = day + '일차' + (cfg.infinite ? ' · ♾️ 무한 경영' : '');
    introMode.textContent = day === 5 ? '골목 맛집 등극 도전!' : cfg.infinite ? '끝없는 장사' : '골목 분식 푸드트럭 영업';
    introEvent.dataset.event = ev.id;
    ieIcon.textContent = ev.icon; ieName.textContent = ev.name; ieDesc.textContent = ev.desc;
    const extra = [];
    if (cfg.topRate > 0) extra.push('🧀🥚 토핑 주문 등장! (트레이 접시에 톡 올리기)');
    introGoals.innerHTML =
      '<div class="ig-row"><span>🕐 영업시간</span><b>' + cfg.time + '초</b></div>' +
      '<div class="ig-row"><span>🍽️ 오늘 메뉴</span><b>' + unlocked + '</b></div>' +
      '<div class="ig-row"><span>👥 손님 자리</span><b>' + Math.max(cfg.slots, save.house.interior >= 1 ? 3 : 0) + '자리</b></div>' +
      '<div class="ig-row"><span>★1 목표 매출</span><b>' + won(cfg.targets[0]) + '</b></div>';
    introTip.textContent = extra.length ? extra.join(' ') : '🥘 재료 톡 → ✨ 완성 톡 → 🍽️ 트레이 톡 → 😊 손님 톡!';
    introOverlay.hidden = false;
    phase = 'intro';
  }
  function startPrepared() {
    if (!prepared) return;
    introOverlay.hidden = true;
    Sfx.ensure(); Sfx.start();
    beginDay(prepared);
  }

  /* ============================================================
   * 9. 하루 시작
   * ============================================================ */
  function buildCustSlots() {
    custSlotsEl.innerHTML = '';
    custEls = [];
    for (let i = 0; i < run.slotsCount; i++) {
      const root = document.createElement('div');
      root.className = 'cust-slot empty';
      root.dataset.slot = String(i);
      const body = document.createElement('div');
      body.className = 'cust-body';
      root.appendChild(body);
      root.addEventListener('click', (function (idx) { return function () { onCustomerTap(idx); }; })(i));
      custSlotsEl.appendChild(root);
      custEls.push({ root: root, body: body, key: '' });
    }
  }
  function buildIngChips() {
    ingChipsEl.innerHTML = '';
    run.cfg.menus.forEach(function (m) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ing-chip'; b.dataset.menu = m;
      b.innerHTML = '<img src="' + MENUS[m].art + '" alt=""><span>' + MENUS[m].short + '</span>';
      b.addEventListener('click', function () { onIngredientTap(m); });
      ingChipsEl.appendChild(b);
    });
    // 잠긴 메뉴(아직 해금 전) 안내 칩
    MENU_IDS.forEach(function (m) {
      if (run.cfg.menus.indexOf(m) >= 0) return;
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ing-chip'; b.dataset.lockedMenu = m;
      b.style.opacity = '.45';
      b.innerHTML = '<img src="' + MENUS[m].art + '" alt=""><span>🔒' + MENUS[m].short + '</span>';
      b.addEventListener('click', function () { Sfx.deny(); toast('🔒 ' + MENUS[m].unlockDay + '일차에 해금되는 메뉴예요!'); });
      ingChipsEl.appendChild(b);
    });
    // 토핑 칩
    if (run.cfg.topRate > 0) {
      topChipsEl.hidden = false;
      topChipsEl.innerHTML = '';
      TOP_IDS.forEach(function (t) {
        const tp = TOPPINGS[t];
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'top-chip'; b.dataset.top = t;
        b.innerHTML = tp.emoji + ' ' + tp.name + ' <small>+' + fmt(tp.price) + '</small>';
        b.addEventListener('click', function () { onToppingTap(t); });
        topChipsEl.appendChild(b);
      });
    } else {
      topChipsEl.hidden = true; topChipsEl.innerHTML = '';
    }
  }
  function buildStations() {
    stationsEl.innerHTML = '';
    stationEls = [];
    STATIONS.forEach(function (st, si) {
      const menu = MENUS[st.menu];
      const root = document.createElement('button');
      root.type = 'button';
      root.className = 'station';
      root.dataset.st = st.id; root.dataset.menu = st.menu;
      root.innerHTML =
        '<div class="st-head"><span class="st-name">' + st.name + '</span><span class="st-lv"></span></div>' +
        '<div class="st-art-wrap"><img class="st-art" src="' + st.art + '" alt=""><span class="st-auto-tag" hidden>자동</span></div>' +
        '<div class="st-slots"></div>' +
        '<div class="st-foot"><span class="st-hint"></span></div>' +
        '<span class="st-ready-badge" hidden>✨ 완성! 톡</span>';
      root.addEventListener('click', function () { onStationTap(si); });
      stationsEl.appendChild(root);
      stationEls.push({
        root: root, art: root.querySelector('.st-art'), lv: root.querySelector('.st-lv'),
        pips: [], badge: root.querySelector('.st-ready-badge'), hint: root.querySelector('.st-hint'),
        autoTag: root.querySelector('.st-auto-tag'), slotsWrap: root.querySelector('.st-slots'), builtLv: -1, builtSlots: -1,
      });
    });
  }
  function beginDay(p) {
    const cfg = p.cfg, ev = p.ev;
    const slotsCount = Math.max(cfg.slots, save.house.interior >= 1 ? 3 : 0);
    const trayCount = trayCountFor(save.house);
    const stations = STATIONS.map(function (st) {
      const lv = save.st[st.id] || 1;
      const n = ST_SLOTS[lv];
      const slots = [];
      for (let i = 0; i < n; i++) slots.push({ state: 'idle', t: 0, dur: 1, gold: false, autoWait: 0 });
      return { lv: lv, slots: slots, autoOn: lv >= st.autoFrom, menuUnlocked: MENUS[st.menu].unlockDay <= cfg.day };
    });
    run = {
      day: p.day, cfg: cfg, evId: ev.id, ev: ev,
      timeLeft: cfg.time, timeTotal: cfg.time, clock: 0,
      revenue: 0, combo: 0, comboBest: 0, lastCompleteAt: -99,
      paused: false, ending: false, endAt: 0,
      slotsCount: slotsCount, trayCount: trayCount,
      custs: new Array(slotsCount).fill(null), spawnTimer: 0.8, spawnGap: cfg.arrival,
      stations: stations,
      tray: new Array(trayCount).fill(null),
      stats: { items: 0, orders: 0, gold: 0, missed: 0, tip: 0, comboBonus: 0, goldBonus: 0 },
    };
    phase = 'play';
    showScreen('play');
    hudDay.textContent = String(p.day);
    hudEvent.dataset.event = ev.id; hudEventIco.textContent = ev.icon; hudEventName.textContent = ev.name;
    app.dataset.event = ev.id;
    endFlash.hidden = true;
    buildCustSlots();
    buildIngChips();
    buildStations();
    renderTray();
    hudTime.textContent = String(Math.ceil(run.timeLeft));
    goalFill.style.width = '0%';
    hudRev.textContent = '0원';
    hudStar.textContent = '★0';
    hudCombo.hidden = true;
    tick1.classList.remove('on'); tick2.classList.remove('on'); tick3.classList.remove('on');
    updateHudGoalTicks();
    updateStations(true);
    fxLayer.innerHTML = '';
  }

  /* ============================================================
   * 10. 손님 · 주문 생성
   * ============================================================ */
  function pickCustomerType() {
    const ev = run.ev;
    const pairs = [];
    CUST_IDS.forEach(function (id) {
      const c = CUSTOMERS[id];
      if (c.fromDay && run.day < c.fromDay) return;
      let w = c.weight;
      if (ev.custW[id]) w *= ev.custW[id];
      if (id === 'golden' && run.day >= 4) w *= 1.0;
      pairs.push([id, w]);
    });
    return pickWeighted(pairs);
  }
  function makeOrder() {
    const cfg = run.cfg, ev = run.ev;
    const sizes = [];
    cfg.sizes.forEach(function (s) { sizes.push([s[0], s[1] * (s[0] >= 2 ? 1 + ev.sizeAdd : 1)]); });
    let n = pickWeighted(sizes);
    n = clamp(n, 1, 3);
    const items = [];
    for (let k = 0; k < n; k++) {
      const mp = [];
      cfg.menus.forEach(function (m) {
        let w = 1;
        if (ev.menuW[m]) w *= ev.menuW[m];
        // 이미 같은 메뉴가 있으면 가중치 낮춤
        if (items.some(function (it) { return it.menu === m; })) w *= 0.25;
        // 남은 재고 개념 없음 — 순수 확률
        mp.push([m, w]);
      });
      const menu = pickWeighted(mp);
      let top = null;
      const allowed = TOP_IDS.filter(function (t) { return TOPPINGS[t].for.indexOf(menu) >= 0; });
      if (allowed.length && Math.random() < (cfg.topRate + ev.topAdd)) {
        top = allowed[Math.floor(Math.random() * allowed.length)];
      }
      items.push({ menu: menu, top: top, done: false });
    }
    return items;
  }
  function spawnCustomer(slotIdx) {
    const type = pickCustomerType();
    const cdef = CUSTOMERS[type];
    const house = save.house;
    const pMax = cdef.patience * patienceMultFor(house) * run.ev.patience * run.cfg.patienceScale;
    run.custs[slotIdx] = {
      type: type, cdef: cdef, items: makeOrder(),
      patience: pMax, patienceMax: pMax, at: run.clock,
      slot: slotIdx, key: type + ':' + Math.round(run.clock * 1000),
    };
  }

  /* ============================================================
   * 11. 플레이 동작
   * ============================================================ */
  function stationIdxOfMenu(menu) { return stationOf(menu); }

  function onIngredientTap(menu) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    const si = stationIdxOfMenu(menu);
    if (si < 0) return;
    const st = run.stations[si];
    const stDef = STATIONS[si];
    if (!st.menuUnlocked) { Sfx.deny(); toast('🔒 ' + MENUS[menu].unlockDay + '일차에 해금되는 메뉴예요!'); return; }
    const idle = st.slots.findIndex(function (s) { return s.state === 'idle'; });
    if (idle < 0) {
      Sfx.deny();
      if (st.slots.some(function (s) { return s.state === 'ready'; })) toast('✨ 완성된 음식부터 내주세요!');
      else toast('🍳 아직 조리 중이에요!');
      return;
    }
    startCooking(si, idle);
    const chip = ingChipsEl.querySelector('.ing-chip[data-menu="' + menu + '"]');
    if (chip) { const p = centerOf(chip); fxAt(p.x, p.y - 6, MENUS[menu].emoji + ' 톡!', '', 0); ringAt(p.x, p.y); }
  }
  function startCooking(si, slotIdx) {
    const st = run.stations[si];
    const stDef = STATIONS[si];
    const slot = st.slots[slotIdx];
    const base = MENUS[stDef.menu].cook;
    slot.state = 'cooking'; slot.t = 0; slot.gold = false;
    slot.dur = Math.max(0.5, base * run.ev.cook / ST_SPEED[st.lv]);
    Sfx.cookStart(stDef.menu);
  }
  function onStationTap(si) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    const st = run.stations[si];
    const stDef = STATIONS[si];
    if (!st.menuUnlocked) { Sfx.deny(); toast('🔒 ' + MENUS[stDef.menu].unlockDay + '일차에 해금되는 조리기구예요!'); return; }
    const readyIdx = st.slots.findIndex(function (s) { return s.state === 'ready'; });
    if (readyIdx < 0) {
      Sfx.deny();
      if (st.slots.some(function (s) { return s.state === 'cooking'; })) toast('🍳 아직 조리 중이에요!');
      else toast('🧺 가운데 재료함에서 ' + MENUS[stDef.menu].short + ' 재료를 톡!');
      return;
    }
    plateDish(si, readyIdx);
  }
  function plateDish(si, slotIdx) {
    const st = run.stations[si];
    const slot = st.slots[slotIdx];
    const trayIdx = run.tray.findIndex(function (d) { return !d; });
    const p = centerOf(stationEls[si].root);
    if (trayIdx < 0) { Sfx.deny(); toast('🍽️ 서빙 트레이가 가득! 손님에게 먼저 내주세요'); return; }
    const isGold = slot.gold;
    run.tray[trayIdx] = { menu: STATIONS[si].menu, top: null, gold: isGold, at: run.clock };
    slot.state = 'idle'; slot.t = 0; slot.gold = false; slot.autoWait = 0.55;
    Sfx.plate();
    fxAt(p.x, p.y - 30, '🍽️ 트레이로!', isGold ? 'gold' : '', 0);
    if (isGold) sparkles(p.x, p.y);
    stationEls[si].root.classList.add('flash-ok');
    setTimeout(function () { if (stationEls[si]) stationEls[si].root.classList.remove('flash-ok'); }, 360);
    renderTray();
  }
  function onTrayTap(idx) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    const dish = run.tray[idx];
    if (!dish) return;
    // 이 접시를 기다리는 손님: 가장 급한(인내심 비율 낮은) 손님
    let best = -1, bestRatio = 9;
    for (let i = 0; i < run.custs.length; i++) {
      const c = run.custs[i]; if (!c) continue;
      if (c.items.some(function (it) { return !it.done && it.menu === dish.menu && (it.top || null) === (dish.top || null); })) {
        const r = c.patience / c.patienceMax;
        if (r < bestRatio) { bestRatio = r; best = i; }
      }
    }
    if (best < 0) {
      Sfx.deny();
      if (run.custs.some(function (c) { return c && c.items.some(function (it) { return !it.done && it.menu === dish.menu; }); })) {
        toast('🧀🥚 이 손님은 토핑을 원해요! 토핑을 톡 올려 주세요');
      } else toast('🙅 이 음식을 기다리는 손님이 없어요');
      return;
    }
    serveDish(best, idx);
  }
  function onCustomerTap(idx) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    const c = run.custs[idx];
    if (!c) { Sfx.deny(); toast('아직 손님이 없어요'); return; }
    // 이 손님이 아직 기다리는 첫 번째 아이템과 맞는 트레이 접시 찾기
    const need = c.items.find(function (it) { return !it.done; });
    if (!need) return;
    let ti = -1;
    for (let k = 0; k < run.tray.length; k++) {
      const d = run.tray[k];
      if (d && d.menu === need.menu && (d.top || null) === (need.top || null)) { ti = k; break; }
    }
    if (ti < 0) {
      Sfx.deny();
      const wrongTop = run.tray.some(function (d) { return d && d.menu === need.menu; });
      toast(wrongTop ? '🧀🥚 토핑을 확인해 주세요! (재료함 아래 토핑 칩)' : '🍳 아직 ' + MENUS[need.menu].name + '이(가) 없어요!');
      return;
    }
    serveDish(idx, ti);
  }
  function onToppingTap(topId) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    if (run.cfg.topRate <= 0) return;
    const tp = TOPPINGS[topId];
    // 1순위: 이 토핑을 원하는 손님의 메뉴와 같은, 토핑 없는 접시
    const wanted = [];
    for (let i = 0; i < run.custs.length; i++) {
      const c = run.custs[i]; if (!c) continue;
      c.items.forEach(function (it) { if (!it.done && it.top === topId) wanted.push({ menu: it.menu, r: c.patience / c.patienceMax }); });
    }
    wanted.sort(function (a, b) { return a.r - b.r; });
    let ti = -1;
    for (let w = 0; w < wanted.length && ti < 0; w++) {
      for (let k = 0; k < run.tray.length; k++) {
        const d = run.tray[k];
        if (d && !d.top && d.menu === wanted[w].menu) { ti = k; break; }
      }
    }
    if (ti < 0) {
      // 2순위: 토핑이 가능한 아무 접시
      for (let k = 0; k < run.tray.length; k++) {
        const d = run.tray[k];
        if (d && !d.top && tp.for.indexOf(d.menu) >= 0) { ti = k; break; }
      }
    }
    if (ti < 0) { Sfx.deny(); toast('🍽️ ' + tp.name + ' 올릴 접시가 트레이에 없어요!'); return; }
    run.tray[ti].top = topId;
    const el = traySlotsEl.querySelector('.tray-slot[data-idx="' + ti + '"]');
    if (el) { const p = centerOf(el); fxAt(p.x, p.y - 10, tp.emoji + ' ' + tp.name + '!', 'gold', 0); ringAt(p.x, p.y); }
    Sfx.top();
    renderTray();
  }
  function serveDish(custIdx, trayIdx) {
    const c = run.custs[custIdx], dish = run.tray[trayIdx];
    if (!c || !dish) return;
    const item = c.items.find(function (it) { return !it.done && it.menu === dish.menu && (it.top || null) === (dish.top || null); });
    if (!item) return;
    item.done = true;
    run.tray[trayIdx] = null;
    const menu = MENUS[dish.menu];
    const ev = run.ev;
    const base = menu.price + (dish.top ? TOPPINGS[dish.top].price : 0);
    const mult = ev.price[dish.menu] || 1;
    const pay = r10(base * mult);
    run.revenue += pay;
    run.stats.items++;
    const custEl = custEls[custIdx] ? custEls[custIdx].root : null;
    const cp = custEl ? centerOf(custEl) : { x: 195, y: 180 };
    fxAt(cp.x, cp.y - 46, '+' + won(pay), 'money');
    Sfx.serve();
    if (dish.gold) {
      const bonus = r10(pay * GOLD_BONUS);
      run.revenue += bonus; run.stats.gold++; run.stats.goldBonus += bonus;
      fxAt(cp.x + 26, cp.y - 74, '✨ 황금 +' + fmt(bonus), 'gold');
      sparkles(cp.x, cp.y - 30);
      Sfx.goldServe();
    }
    if (c.items.every(function (it) { return it.done; })) completeOrder(custIdx);
    else {
      c.patience = Math.min(c.patienceMax, c.patience + c.patienceMax * PARTIAL_HEAL);
      fxAt(cp.x - 30, cp.y - 20, '💪 힘!', 'tip');
      Sfx.open();
    }
    renderTray();
  }
  function completeOrder(custIdx) {
    const c = run.custs[custIdx];
    const ev = run.ev;
    let total = 0;
    c.items.forEach(function (it) {
      const base = MENUS[it.menu].price + (it.top ? TOPPINGS[it.top].price : 0);
      total += r10(base * (ev.price[it.menu] || 1));
    });
    const tip = r10(total * tipRateFor(save.house) * c.cdef.tipMult * ev.tip);
    const prev = run.lastCompleteAt;
    if (run.clock - prev <= COMBO_WINDOW && run.combo >= 1) run.combo = Math.min(MAX_COMBO, run.combo + 1);
    else run.combo = 1;
    run.comboBest = Math.max(run.comboBest, run.combo);
    run.lastCompleteAt = run.clock;
    const comboBonus = run.combo >= 2 ? Math.round((run.combo - 1) * COMBO_BONUS * ev.combo / 10) * 10 : 0;
    run.revenue += tip + comboBonus;
    run.stats.orders++; run.stats.tip += tip; run.stats.comboBonus += comboBonus;
    const el = custEls[custIdx] ? custEls[custIdx].root : null;
    const cp = el ? centerOf(el) : { x: 195, y: 170 };
    fxAt(cp.x, cp.y - 60, '😊 팁 +' + fmt(tip), 'tip');
    if (comboBonus > 0) fxAt(cp.x, cp.y - 92, '🔥 콤보 x' + run.combo + ' +' + fmt(comboBonus), 'gold');
    if (run.combo >= 2) Sfx.combo(run.combo); else Sfx.coin();
    if (el) el.classList.add('cust-gone');
    run.custs[custIdx] = null;
    run.spawnTimer = Math.min(run.spawnTimer, 0.7);
  }

  /* ============================================================
   * 12. 진행 (dt)
   * ============================================================ */
  function advance(dt) {
    const ev = run.ev;
    if (run.ending) {
      run.clock += dt;
      if (run.clock >= run.endAt) { run.ending = false; finishDay(); }
      return;
    }
    run.clock += dt;
    run.timeLeft -= dt;
    if (run.timeLeft <= 0) { run.timeLeft = 0; endDay(); return; }

    // 손님 입장
    run.spawnTimer -= dt;
    if (run.spawnTimer <= 0) {
      const freeIdx = run.custs.findIndex(function (c) { return !c; });
      const active = run.custs.filter(function (c) { return !!c; }).length;
      if (freeIdx >= 0 && active < run.slotsCount) {
        spawnCustomer(freeIdx);
        run.spawnGap = Math.max(1.6, run.cfg.arrival * ev.arrival * (0.9 + Math.random() * 0.25));
        run.spawnTimer = run.spawnGap;
      } else run.spawnTimer = 0.5;
    }

    // 손님 인내심
    for (let i = 0; i < run.custs.length; i++) {
      const c = run.custs[i]; if (!c) continue;
      c.patience -= dt;
      if (c.patience <= 0) {
        c.patience = 0;
        run.stats.missed++; run.combo = 0;
        const el = custEls[i] ? custEls[i].root : null;
        if (el) {
          const p = centerOf(el);
          fxAt(p.x, p.y - 20, '😤 나가버렸다!', 'bad');
          el.classList.add('cust-gone');
        }
        Sfx.deny();
        run.custs[i] = null;
        run.spawnTimer = Math.min(run.spawnTimer, 0.7);
      }
    }

    // 조리기구
    for (let si = 0; si < run.stations.length; si++) {
      const st = run.stations[si];
      if (!st.menuUnlocked) continue;
      const stDef = STATIONS[si];
      for (let k = 0; k < st.slots.length; k++) {
        const sl = st.slots[k];
        if (sl.state === 'cooking') {
          sl.t += dt;
          if (sl.t >= sl.dur) {
            sl.state = 'ready'; sl.t = sl.dur;
            sl.gold = true;
            sl.goldLeft = (st.lv >= 4) ? Infinity : GOLD_WINDOW;
            Sfx.ding();
            const p = centerOf(stationEls[si].root);
            ringAt(p.x, p.y);
          }
        } else if (sl.state === 'ready') {
          if (isFinite(sl.goldLeft)) {
            sl.goldLeft -= dt;
            if (sl.goldLeft <= 0) { sl.goldLeft = 0; sl.gold = false; }
          }
        } else {
          // 자동 조리 (Lv.4 또는 음료 Lv.3+)
          if (st.autoOn) {
            sl.autoWait -= dt;
            if (sl.autoWait <= 0) {
              startCooking(si, k);
              sl.autoWait = 0.55;
            }
          }
        }
      }
    }

    if (run.ending) return;
  }
  function endDay() {
    if (run.ending) return;
    run.ending = true; run.endAt = run.clock + 1.25;
    endFlash.hidden = false;
    endFlashIco.textContent = '🔔';
    endFlashTxt.textContent = '영업 종료!';
    Sfx.closeBell();
  }

  /* ============================================================
   * 13. 렌더 (매 프레임 가벼운 갱신)
   * ============================================================ */
  let lastHud = '';
  function updateHud() {
    const t = Math.max(0, run.timeLeft);
    const sec = Math.ceil(t);
    if (hudTime.textContent !== String(sec)) hudTime.textContent = String(sec);
    timeFill.style.width = clamp(t / run.timeTotal * 100, 0, 100).toFixed(1) + '%';
    if (t <= 10) hudTimeBar.classList.add('warn'); else hudTimeBar.classList.remove('warn');
    const targets = run.cfg.targets;
    const stars = starsFor(run.revenue, targets);
    const pct = clamp(run.revenue / (targets[2] * 1.08) * 100, 0, 100);
    goalFill.style.width = pct.toFixed(1) + '%';
    const revTxt = fmt(run.revenue) + '원';
    if (hudRev.textContent !== revTxt) hudRev.textContent = revTxt;
    const starTxt = '★' + stars;
    if (hudStar.textContent !== starTxt) hudStar.textContent = starTxt;
    if (stars >= 1) tick1.classList.add('on'); else tick1.classList.remove('on');
    if (stars >= 2) tick2.classList.add('on'); else tick2.classList.remove('on');
    if (stars >= 3) tick3.classList.add('on'); else tick3.classList.remove('on');
    if (run.combo >= 2) { hudCombo.hidden = false; hudCombo.textContent = '🔥 콤보 x' + run.combo; }
    else hudCombo.hidden = true;
  }
  function updateHudGoalTicks() {
    const targets = run.cfg.targets;
    const max = targets[2] * 1.08;
    [tick1, tick2, tick3].forEach(function (el, i) {
      el.style.left = clamp(targets[i] / max * 100, 2, 98).toFixed(1) + '%';
    });
    goalFill.style.width = clamp(run.revenue / max * 100, 0, 100).toFixed(1) + '%';
    const s = starsFor(run.revenue, targets);
    tick1.classList.toggle('on', s >= 1); tick2.classList.toggle('on', s >= 2); tick3.classList.toggle('on', s >= 3);
  }
  function updateCustomerSlots() {
    for (let i = 0; i < custEls.length; i++) {
      const ce = custEls[i], c = run.custs[i];
      if (!c) {
        if (ce.key !== 'empty') {
          ce.key = 'empty';
          ce.root.className = 'cust-slot empty';
          ce.body.innerHTML = '';
        }
        continue;
      }
      if (ce.key !== c.key) {
        ce.key = c.key;
        ce.root.className = 'cust-slot' + (c.type === 'golden' ? ' cust-golden' : '');
        let bub = '';
        c.items.forEach(function (it) {
          const m = MENUS[it.menu];
          bub += '<div class="o-item"><img src="' + m.art + '" alt="">' +
            (it.top ? '<span class="o-top">' + TOPPINGS[it.top].emoji + '</span>' : '') +
            '<span class="o-arrow" hidden>✓</span></div>';
        });
        ce.body.className = 'cust-body cust-enter';
        ce.body.innerHTML =
          '<div class="bubble">' + bub + '</div>' +
          '<img class="cust-img" src="' + c.cdef.img + '" alt="">' +
          '<div class="cust-name">' + c.cdef.name + '</div>' +
          '<div class="pat-wrap"><div class="pat-fill"></div><span class="pat-txt"></span></div>';
        ce.refs = {
          bubble: ce.body.querySelector('.bubble'),
          items: Array.prototype.slice.call(ce.body.querySelectorAll('.o-item')),
          patWrap: ce.body.querySelector('.pat-wrap'),
          patFill: ce.body.querySelector('.pat-fill'),
          patTxt: ce.body.querySelector('.pat-txt'),
        };
        setTimeout(function () { if (ce.body) ce.body.classList.remove('cust-enter'); }, 340);
      }
      const r = clamp(c.patience / c.patienceMax, 0, 1);
      ce.refs.patFill.style.width = (r * 100).toFixed(1) + '%';
      ce.refs.patTxt.textContent = Math.ceil(c.patience) + '초';
      ce.refs.patWrap.className = 'pat-wrap' + (r <= 0.25 ? ' danger' : r <= 0.5 ? ' warn' : '');
      ce.refs.bubble.classList.toggle('hurry', r <= 0.25);
      for (let k = 0; k < ce.refs.items.length; k++) {
        const done = !!(c.items[k] && c.items[k].done);
        ce.refs.items[k].classList.toggle('done', done);
        const ar = ce.refs.items[k].querySelector('.o-arrow');
        if (ar) ar.hidden = !done;
      }
    }
  }
  function renderTray() {
    traySlotsEl.innerHTML = '';
    trayRefs = [];
    for (let i = 0; i < run.trayCount; i++) {
      const d = run.tray[i];
      const el = document.createElement('div');
      el.className = 'tray-slot' + (d ? ' filled' : '') + (d && d.gold ? ' gold' : '');
      el.dataset.idx = String(i);
      el.setAttribute('role', 'button');
      el.tabIndex = 0;
      if (d) {
        const m = MENUS[d.menu];
        el.innerHTML = (d.gold ? '<span class="t-gold">✨</span>' : '') +
          '<img src="' + m.art + '" alt="">' +
          (d.top ? '<span class="t-top">' + TOPPINGS[d.top].emoji + '</span>' : '') +
          '<span class="t-price">' + m.short + (d.top ? '+' + TOPPINGS[d.top].name : '') + '</span>' +
          '<button class="t-del" type="button" data-del="' + i + '" aria-label="이 접시 버리기">✕</button>';
      }
      el.addEventListener('click', (function (idx) { return function (ev) {
        if (ev.target && ev.target.closest && ev.target.closest('.t-del')) { onTrayDiscard(idx); return; }
        onTrayTap(idx);
      }; })(i));
      traySlotsEl.appendChild(el);
      trayRefs.push(el);
    }
  }
  function onTrayDiscard(idx) {
    if (phase !== 'play' || !run || run.paused || run.ending) return;
    if (!run.tray[idx]) return;
    run.tray[idx] = null;
    Sfx.deny();
    renderTray();
  }
  function updateStations(force) {
    for (let si = 0; si < stationEls.length; si++) {
      const se = stationEls[si], st = run.stations[si], def = STATIONS[si];
      if (se.builtLv !== st.lv || se.builtSlots !== st.slots.length || force) {
        se.builtLv = st.lv; se.builtSlots = st.slots.length;
        se.root.dataset.lv = String(st.lv);
        se.lv.textContent = 'Lv.' + st.lv;
        if (!st.menuUnlocked) {
          se.root.className = 'station locked';
          se.root.dataset.lv = '0';
          se.art.src = def.art;
          se.lv.textContent = '🔒';
          se.hint.textContent = MENUS[def.menu].unlockDay + '일차 오픈';
          se.hint.className = 'st-hint';
          se.badge.hidden = true;
          se.autoTag.hidden = true;
          se.slotsWrap.innerHTML = '';
          se.pips = [];
          continue;
        }
        se.root.className = 'station' + (st.autoOn ? ' auto-on' : '');
        se.art.src = (def.artLv3 && st.lv >= 3) ? def.artLv3 : def.art;
        se.autoTag.hidden = !st.autoOn;
        se.slotsWrap.innerHTML = '';
        se.pips = [];
        for (let k = 0; k < st.slots.length; k++) {
          const pip = document.createElement('div');
          pip.className = 'st-slot-pip';
          pip.innerHTML = '<i></i>';
          se.slotsWrap.appendChild(pip);
          se.pips.push(pip);
        }
      }
      if (!st.menuUnlocked) continue;
      let anyReady = false, anyCooking = false;
      for (let k = 0; k < st.slots.length; k++) {
        const sl = st.slots[k], pip = se.pips[k];
        if (!pip) continue;
        if (sl.state === 'cooking') {
          anyCooking = true;
          pip.className = 'st-slot-pip cooking';
          pip.firstChild.style.width = clamp(sl.t / sl.dur * 100, 0, 100).toFixed(0) + '%';
        } else if (sl.state === 'ready') {
          anyReady = true;
          pip.className = 'st-slot-pip ready';
          pip.firstChild.style.width = sl.gold ? '100%' : '70%';
        } else {
          pip.className = 'st-slot-pip';
          pip.firstChild.style.width = '0%';
        }
      }
      se.badge.hidden = !anyReady;
      if (anyReady) { se.hint.textContent = '👆 톡 → 트레이로'; se.hint.className = 'st-hint go'; }
      else if (anyCooking) { se.hint.textContent = '🍳 조리 중…'; se.hint.className = 'st-hint'; }
      else if (st.autoOn) { se.hint.textContent = '♻️ 자동 조리 중'; se.hint.className = 'st-hint'; }
      else { se.hint.textContent = '재료를 톡!'; se.hint.className = 'st-hint'; }
    }
  }

  /* ============================================================
   * 14. 하루 마무리 → 결과 · 상점
   * ============================================================ */
  function finishDay() {
    const targets = run.cfg.targets;
    const stars = starsFor(run.revenue, targets);
    const cleared = stars >= 1;
    const res = {
      day: run.day, revenue: run.revenue, targets: targets, stars: stars, cleared: cleared,
      stats: Object.assign({}, run.stats), comboBest: run.comboBest,
      eventId: run.evId, infinite: run.cfg.infinite,
      firstInfinite: false, becameMatzip: false,
    };
    save.coins += run.revenue;
    const prevBest = save.best[res.day] || { stars: 0, revenue: 0 };
    save.best[res.day] = { stars: Math.max(prevBest.stars, stars), revenue: Math.max(prevBest.revenue, res.revenue) };
    if (cleared) {
      if (res.day === 5 && !save.infiniteUnlocked) { save.infiniteUnlocked = true; res.becameMatzip = true; }
      save.day = Math.max(save.day, res.day + 1);
    }
    persist();
    lastResult = res;
    phase = 'shop';
    showScreen('shop');
    Sfx.result(cleared);
    renderShop(res);
    run = null;
  }
  function renderShop(res) {
    shopDayPill.textContent = res.day + '일차 영업';
    resultCard.dataset.stars = String(res.stars);
    resBanner.hidden = true;
    if (res.becameMatzip) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>🏆 골목 맛집 등극! — 무한 경영 해금</span>';
    } else if (res.cleared && !res.infinite && res.day < 5) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>다음 일차가 열렸어요!</span>';
    } else if (!res.cleared) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>같은 일차에 다시 도전!</span>';
    } else if (res.infinite) {
      resBanner.hidden = false;
      resBanner.innerHTML = '<span>♾️ 무한 경영 · 내일도 장사!</span>';
    }
    let sHtml = '';
    for (let i = 0; i < 3; i++) sHtml += '<span class="s' + (i < res.stars ? ' on' : '') + '">★</span>';
    resStars.innerHTML = sHtml;
    resTitle.textContent = res.stars === 3 ? '완벽한 영업!' : res.cleared ? '영업 성공!' : '아쉬워요… 다시 도전!';
    resRev.textContent = won(res.revenue);
    walletEl.textContent = won(save.coins);
    let tHtml = '';
    res.targets.forEach(function (t, i) {
      tHtml += '<span class="' + (res.revenue >= t ? 'ok' : '') + '">★' + (i + 1) + ' ' + fmt(t) + '</span>';
    });
    resTargets.innerHTML = tHtml;
    resStats.innerHTML =
      '<span>🍽️ 판매 <b>' + res.stats.items + '개</b></span>' +
      '<span>✨ 황금 <b>' + res.stats.gold + '</b></span>' +
      '<span>😤 놓침 <b>' + res.stats.missed + '</b></span>' +
      '<span>🔥 최고콤보 <b>x' + res.comboBest + '</b></span>';
    btnNextDay.textContent = res.cleared
      ? (res.becameMatzip ? '▶ 6일차 · 무한 경영 시작!' : '▶ ' + save.day + '일차 시작')
      : '▶ ' + save.day + '일차 다시 도전';
    shopTab = 'stations';
    renderShopTabs();
    renderUpgrades();
  }
  function renderShopTabs() {
    tabStations.classList.toggle('active', shopTab === 'stations');
    tabHouse.classList.toggle('active', shopTab === 'house');
  }
  function stDesc(st, lv) {
    const s = ST_SLOTS[lv], sp = Math.round((ST_SPEED[lv] - 1) * 100);
    return s + '구 · 속도 +' + sp + '%' + (lv >= st.autoFrom ? ' · 자동!' : '');
  }
  function renderUpgrades() {
    let html = '';
    if (shopTab === 'stations') {
      STATIONS.forEach(function (st) {
        const lv = save.st[st.id] || 1;
        const max = 4;
        const maxed = lv >= max;
        const cost = maxed ? 0 : st.costs[lv];
        const can = !maxed && save.coins >= cost;
        const art = (st.artLv3 && lv >= 3) ? st.artLv3 : st.art;
        html += '<div class="up-row' + (maxed ? ' maxed' : '') + '" data-id="st_' + st.id + '">' +
          '<div class="up-ico"><img src="' + art + '" alt=""></div>' +
          '<div class="up-mid">' +
            '<div class="up-name">' + st.name + ' <span class="up-lv' + (maxed ? ' max' : '') + '">Lv.' + lv + (maxed ? ' MAX' : '') + '</span></div>' +
            '<div class="up-desc">' + (maxed ? '<b>' + stDesc(st, lv) + '</b> 완성!' : stDesc(st, lv) + ' → <b>' + stDesc(st, lv + 1) + '</b>') + '</div>' +
          '</div>' +
          (maxed ? '<button class="up-btn done" type="button" disabled>MAX</button>'
                 : '<button class="up-btn" type="button" data-buy="st_' + st.id + '" ' + (can ? '' : 'disabled') + '>' + won(cost) + '</button>') +
        '</div>';
      });
    } else {
      HOUSE.forEach(function (h) {
        const lv = save.house[h.id] || 0;
        const maxed = lv >= h.max;
        const cost = maxed ? 0 : h.costs[lv];
        const can = !maxed && save.coins >= cost;
        html += '<div class="up-row' + (maxed ? ' maxed' : '') + '" data-id="h_' + h.id + '">' +
          '<div class="up-ico"><span>' + h.icon + '</span></div>' +
          '<div class="up-mid">' +
            '<div class="up-name">' + h.name + ' <span class="up-lv' + (maxed ? ' max' : '') + '">Lv.' + lv + (maxed ? ' MAX' : '') + '</span></div>' +
            '<div class="up-desc">' + houseDesc(h.id, lv) + (maxed ? ' <b>완성!</b>' : ' → <b>' + houseDesc(h.id, lv + 1) + '</b>') + '</div>' +
          '</div>' +
          (maxed ? '<button class="up-btn done" type="button" disabled>MAX</button>'
                 : '<button class="up-btn" type="button" data-buy="h_' + h.id + '" ' + (can ? '' : 'disabled') + '>' + won(cost) + '</button>') +
        '</div>';
      });
    }
    upListEl.innerHTML = html;
  }
  function houseDesc(id, lv) {
    if (lv <= 0) return id === 'interior' ? '손님 2자리 · 트레이 2칸' : '없음';
    if (id === 'sign') return '인내심 +' + (lv * 10) + '%';
    if (id === 'music') return '팁 +' + (lv * 3) + '%p · 인내심 +' + (lv * 5) + '%';
    if (id === 'service') return '팁 +' + (lv * 4) + '%p · 부분 회복 +' + (lv * 5) + '%p';
    if (id === 'interior') return lv === 1 ? '손님 3자리' : lv === 2 ? '손님 3자리 · 트레이 3칸' : '트레이 4칸 · 인내심 +10%';
    return '';
  }
  function buyUpgrade(key) {
    let ok = false;
    if (key.indexOf('st_') === 0) {
      const id = key.slice(3);
      const st = STATIONS.find(function (s) { return s.id === id; });
      const lv = save.st[id] || 1;
      if (st && lv < 4 && save.coins >= st.costs[lv]) { save.coins -= st.costs[lv]; save.st[id] = lv + 1; ok = true; }
    } else if (key.indexOf('h_') === 0) {
      const id = key.slice(2);
      const h = HOUSE.find(function (x) { return x.id === id; });
      const lv = save.house[id] || 0;
      if (h && lv < h.max && save.coins >= h.costs[lv]) { save.coins -= h.costs[lv]; save.house[id] = lv + 1; ok = true; }
    }
    if (!ok) { Sfx.deny(); return; }
    persist(); Sfx.upgrade();
    if (lastResult) lastResult.coins = save.coins;
    renderShop(lastResult);
    toast('🛠️ 업그레이드 완료! 다음 영업일부터 적용돼요');
  }

  /* ============================================================
   * 15. 일시정지 · 나가기
   * ============================================================ */
  function pauseGame() {
    if (phase !== 'play' || !run || run.ending) return;
    run.paused = true; pauseOverlay.hidden = false;
  }
  function resumeGame() { if (run) run.paused = false; pauseOverlay.hidden = true; }
  function quitToHome() {
    if (run) run.paused = true;
    pauseOverlay.hidden = true; introOverlay.hidden = true;
    run = null; prepared = null; phase = 'home';
    showScreen('home'); renderHome();
  }

  /* ============================================================
   * 16. 메인 루프 · 이벤트 연결
   * ============================================================ */
  function loop(ts) {
    requestAnimationFrame(loop);
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.06, (ts - lastTs) / 1000);
    lastTs = ts;
    if (phase !== 'play' || !run || run.paused) return;
    advance(dt);
    if (phase !== 'play' || !run) return;
    updateCustomerSlots();
    updateHud();
    updateStations(false);
  }
  function bind() {
    btnStart.addEventListener('click', function () { Sfx.ensure(); Sfx.open(); prepareDay(save.day); });
    btnReset.addEventListener('click', armResetOrWipe);
    btnIntroStart.addEventListener('click', startPrepared);
    btnPause.addEventListener('click', pauseGame);
    btnResume.addEventListener('click', resumeGame);
    btnQuit.addEventListener('click', quitToHome);
    [btnMuteHome, btnMutePlay, btnMuteShop].forEach(function (b) { b.addEventListener('click', toggleSound); });
    btnNextDay.addEventListener('click', function () { Sfx.open(); prepareDay(save.day); });
    btnShopHome.addEventListener('click', function () { phase = 'home'; showScreen('home'); renderHome(); });
    tabStations.addEventListener('click', function () { shopTab = 'stations'; renderShopTabs(); renderUpgrades(); });
    tabHouse.addEventListener('click', function () { shopTab = 'house'; renderShopTabs(); renderUpgrades(); });
    upListEl.addEventListener('click', function (ev) {
      const b = ev.target.closest('[data-buy]');
      if (b && !b.disabled) buyUpgrade(b.dataset.buy);
    });
    document.addEventListener('visibilitychange', function () { if (document.hidden && phase === 'play' && run && !run.ending) pauseGame(); });
  }

  /* ============================================================
   * 17. QA 훅
   * ============================================================ */
  window.__BT = {
    version: '20261227v2',
    state: function () {
      const base = {
        phase: phase, day: save.day, coins: save.coins, sound: save.sound,
        st: Object.assign({}, save.st), house: Object.assign({}, save.house),
        best: JSON.parse(JSON.stringify(save.best)), infiniteUnlocked: save.infiniteUnlocked,
        prepared: prepared ? { day: prepared.day, eventId: prepared.evId, eventName: prepared.ev.name, targets: prepared.cfg.targets.slice(), time: prepared.cfg.time, menus: prepared.cfg.menus.slice(), topRate: prepared.cfg.topRate } : null,
        shopTab: shopTab,
      };
      if (!run) return base;
      const stars = starsFor(run.revenue, run.cfg.targets);
      return Object.assign(base, {
        day: run.day, eventId: run.evId, eventName: run.ev.name, eventIcon: run.ev.icon,
        infinite: run.cfg.infinite, timeLeft: +run.timeLeft.toFixed(2), timeTotal: run.timeTotal, clock: +run.clock.toFixed(2),
        revenue: run.revenue, stars: stars, targets: run.cfg.targets.slice(),
        combo: run.combo, comboBest: run.comboBest, paused: run.paused, ending: run.ending,
        slotsCount: run.slotsCount, trayCount: run.trayCount,
        stats: Object.assign({}, run.stats),
        custs: run.custs.map(function (c, i) {
          if (!c) return { slot: i, state: 'empty' };
          return {
            slot: i, state: 'wait', type: c.type, name: c.cdef.name,
            patience: +c.patience.toFixed(2), patienceMax: +c.patienceMax.toFixed(2),
            ratio: +(c.patience / c.patienceMax).toFixed(3),
            order: c.items.map(function (it) { return { menu: it.menu, top: it.top, done: it.done }; }),
            left: c.items.filter(function (it) { return !it.done; }).map(function (it) { return it.menu + (it.top ? '+' + it.top : ''); }),
          };
        }),
        tray: run.tray.map(function (d) { return d ? { menu: d.menu, top: d.top, gold: d.gold } : null; }),
        stations: run.stations.map(function (st, i) {
          return {
            id: STATIONS[i].id, menu: STATIONS[i].menu, lv: st.lv, autoOn: st.autoOn, menuUnlocked: st.menuUnlocked,
            slots: st.slots.map(function (s) { return { state: s.state, t: +s.t.toFixed(2), dur: +s.dur.toFixed(2), gold: !!s.gold }; }),
          };
        }),
      });
    },
  };

  /* ============================================================
   * 18. 시작
   * ============================================================ */
  showScreen('home');
  renderHome();
  bind();
  requestAnimationFrame(loop);
})();

/* =====================================================================
   404번 막차: 안개 낀 국도 심야버스 — 데이터 슬롯 (v4 비·와이퍼·문 열린 출발 차단·원거리 공포 개편)
   - 100% 창작 오리지널 한국 심야 국도 버스 공포·판별 게임
   - 정상 승객 8종 · 이상현상 8종 + 도중 돌변(중간 변이) 4종 · 12개 정류장 노선
   - 한 판(12정류장)에 ① 거울 반전 ② 도중 돌변(얼굴 갈라짐·목 꺾임·팔 늘어남·거꾸로)
     ③ 단말기 빨간불 ④ 탑승 직후 추격자 ⑤ 빈 정류장 페이크 ⑥ 룸미러 차내 반전이 섞여 나온다
   - v4: 도중 돌변은 멀리 안개 낀 도로(스케일 0.25~0.35)에서부터 기괴한 모습으로 드러나
         점점 커지며 걸어온다 (변이 순간은 경련하듯 겹쳐 떨리는 morph 0→1 + 전용 충격음)
   - 나중에 assets/*.png (집 PC GPU 생성) 로 교체 가능
   ===================================================================== */
window.BUS_DATA = (function () {
  var version = '20261225e';

  /* 정상 승객 8종 — 모두 평범한 심야 귀가객. 반드시 태워야 한다. */
  var NORMALS = [
    { id: 'office',  slot: 'normal_01', name: '야근 끝난 직장인', desc: '느슨하게 푼 넥타이에 서류가방을 든 11시 퇴근 직장인.' },
    { id: 'student', slot: 'normal_02', name: '야자 끝난 고등학생', desc: '후드집업에 이어폰, 책가방을 멘 졸린 고등학생.' },
    { id: 'grandma', slot: 'normal_03', name: '보따리 할머니', desc: '머리에 수건을 두르고 보따리를 인 채 굽은 등으로 걷는 할머니.' },
    { id: 'raincoat', slot: 'normal_04', name: '비옷 입은 행인', desc: '노란 우비에 접이식 우산을 접어 든 행인.' },
    { id: 'rider',   slot: 'normal_05', name: '새벽 배달 기사', desc: '헬멧과 보온 가방을 멘 오토바이 배달 기사.' },
    { id: 'nurse',   slot: 'normal_06', name: '야간 근무 간호사', desc: '민트색 간호복에 가방을 든 병원 야간 근무자.' },
    { id: 'ajumma',  slot: 'normal_07', name: '장 본 아주머니', desc: '패딩 점퍼 차림에 양손에 장바구니를 들었다.' },
    { id: 'worker',  slot: 'normal_08', name: '밤 조 공장 근로자', desc: '안전모에 형광 조끼를 입은 공장 밤 조 근로자.' }
  ];

  /* 이상현상 8종 — 그림 슬롯. 종류별로 등장 방식이 다르다. */
  var ANOMALIES = [
    { id: 'longNeck',   slot: 'anomaly_01', name: '목 늘어진 승객', desc: '목이 비정상적으로 길게 늘어나 머리가 문틀 위까지 올라간 형체.' },
    { id: 'bentNeck',   slot: 'anomaly_02', name: '꺾인 목 승객', desc: '고개가 어깨 위로 90도 꺾여 머리카락이 축 늘어진 형체.' },
    { id: 'noFace',     slot: 'anomaly_03', name: '얼굴 없는 승객', desc: '머리 윤곽은 있는데 얼굴 부위가 흐릿한 창백한 면으로만 남은 형체.' },
    { id: 'redEyes',    slot: 'anomaly_04', name: '붉은 눈의 승객', desc: '빛을 먹는 순검은 실루엣. 어둠 속에서 두 점의 흐린 시선만 보인다.' },
    { id: 'longArms',   slot: 'anomaly_05', name: '긴 팔 추격자', desc: '양팔이 무릎 아래까지 늘어져 손끝이 땅을 긁는 추격자.' },
    { id: 'blackChaser', slot: 'anomaly_06', name: '검은 추격자', desc: '승객 뒤를 따라붙는 키 큰 검은 형체. 발소리 없이 다가온다.' },
    { id: 'windowFace', slot: 'anomaly_07', name: '창문에 붙은 얼굴', desc: '어느새 앞문 유리창 코앞에 얼굴을 붙이고 안을 들여다보는 형체.' },
    { id: 'wet',        slot: 'anomaly_08', name: '젖지 않은 승객', desc: '비가 쏟아지는데 옷도 머리도 젖지 않은, 물기 없는 창백한 승객.' }
  ];

  /* 도중 돌변(중간 변이) 4종 — 멀리 안개 낀 도로에서부터 착— 변한다.
     art: 변이 후 그림 · speedMul: 변이 후 걸음 배속 · morphSec: 겹쳐 떨리며 변하는 시간 ·
     sound: 변이 순간 효과음 · sting: 변이 전용 충격음 피치 변주 키 */
  var MIDWALK = {
    splitFace: { id: 'splitFace', name: '얼굴 갈라짐', text: '얼굴이 착— 갈라진다!', sub: '즉시 문 닫기!', art: 'splitFace', speedMul: 0.95, morphSec: 0.52, sound: 'crack' },
    snapNeck:  { id: 'snapNeck',  name: '목 꺾임',   text: '뚝— 목이 꺾였다!',     sub: '즉시 문 닫기!', art: 'bentNeck',  speedMul: 1.22, morphSec: 0.42, sound: 'snap' },
    longRush:  { id: 'longRush',  name: '팔 늘어남', text: '팔이 땅까지 늘어진다!', sub: '달려온다 — 문 닫아!', art: 'longArms', speedMul: 2.0, morphSec: 0.38, sound: 'rush' },
    invert:    { id: 'invert',    name: '거꾸로',    text: '몸이 거꾸로 뒤집혔다!', sub: '즉시 문 닫기!', art: 'invert',   speedMul: 0.86, morphSec: 0.54, sound: 'creak' }
  };

  /* 12개 심야 정류장 노선 (0~10 = 승차 정류장, 11 = 종점)
     - 도착하면 문이 자동으로 열린다. 정상 승객은 걸어와 그대로 탑승(삑!), 수상하면 즉시 문 닫기.
     - delay(초) 간격으로 한 명씩 걸어온다. 걸어오는 시간은 4.8초로 여유 있게. */
  var STOPS = [
    { id: 'gubong', name: '구봉교', sub: '국도 404호선', plan: [
      { t: 'normal', art: 'office', delay: 0.20 },
      { t: 'normal', art: 'student', delay: 1.30 }
    ]},
    { id: 'school', name: '폐교 삼거리', sub: '가로등 하나', plan: [
      { t: 'normal', art: 'student', delay: 0.20 },
      { t: 'cardErr', disguise: 'raincoat', reveal: 'noFace', msg: '잔액: 0원', delay: 1.60 }
    ]},
    { id: 'nut', name: '느티나무', sub: '정류소 표지판', plan: [
      { t: 'normal', art: 'grandma', delay: 0.20 },
      { t: 'chaser', art: 'blackChaser', label: '검은 추격자' }
    ]},
    { id: 'reed', name: '갈대 습지', sub: '안개 짙음', plan: [
      { t: 'mirror', disguise: 'raincoat', mirrorKind: 'bentNeck', delay: 0.20 },
      { t: 'normal', art: 'ajumma', delay: 2.90 }
    ]},
    { id: 'mill', name: '오래된 정미소', sub: '셔터 내린 창고', plan: [
      { t: 'normal', art: 'rider', delay: 0.15 },
      { t: 'normal', art: 'nurse', delay: 1.15 },
      { t: 'normal', art: 'ajumma', delay: 2.15 },
      { t: 'midwalk', sub: 'invert', disguise: 'student', delay: 5.90 }
    ]},
    { id: 'bridge', name: '안개 다리', sub: '인적 없음', hollow: true, plan: [] },
    { id: 'songbaek', name: '송백 마을', sub: '마을 입구', plan: [
      { t: 'normal', art: 'worker', delay: 0.15 },
      { t: 'cardErr', disguise: 'office', reveal: 'longNeck', msg: '사람이 아닙니다', delay: 1.55 }
    ]},
    { id: 'noodle', name: '24시 국수집', sub: '불 꺼진 간판', plan: [
      { t: 'normal', art: 'office', delay: 0.15 },
      { t: 'normal', art: 'student', delay: 1.15 },
      { t: 'chaser', art: 'longArms', label: '긴 팔 추격자' }
    ]},
    { id: 'grave', name: '묘지 앞', sub: '산소 경계', plan: [
      { t: 'mirror', disguise: 'ajumma', mirrorKind: 'redEyes', delay: 0.20 },
      { t: 'normal', art: 'nurse', delay: 2.40 }
    ]},
    { id: 'tunnel', name: '터널 입구', sub: '조명 고장', plan: [
      { t: 'normal', art: 'ajumma', delay: 0.15 },
      { t: 'normal', art: 'worker', delay: 1.15 },
      { t: 'midwalk', sub: 'splitFace', disguise: 'student', delay: 3.60 }
    ]},
    { id: 'lastroad', name: '종점 가는 길', sub: '마지막 정류장', plan: [
      { t: 'normal', art: 'nurse', delay: 0.15 },
      { t: 'midwalk', sub: 'snapNeck', disguise: 'office', delay: 1.25 },
      { t: 'midwalk', sub: 'longRush', disguise: 'worker', delay: 4.40 },
      { t: 'cardErr', disguise: 'rider', reveal: 'bentNeck', msg: '하차입니다', delay: 7.60 }
    ]},
    { id: 'terminal', name: '안개 터미널 종점', sub: '404번 종점', terminal: true, plan: [] }
  ];

  /* 달리는 구간(터널/국도) 차내 변장 반전이 일어나는 출발 정류장 index */
  var TRANSIT_EVENT_AFTER = [2, 5, 8];
  var TRANSIT_KINDS = ['longNeck', 'noFace', 'redEyes', 'bentNeck'];

  var RULES = {
    mentalMax: 3,
    missLimit: 3,
    minRescued: 10,
    walkSec: 4.8,          /* 걸어오는 시간 — 천천히 뚜벅뚜벅, 여유 있게 관찰 */
    walkSecChaser: 3.6,    /* 추격자 접근 (먼 안개 속 p=0.18 에서부터) */
    chaserStartP: 0.18,
    boardSec: 0.42,
    cardThreatSec: 2.00,   /* 단말기 빨간불 — 2.0초 안에 문 닫기 */
    midTransformP: 0.22,   /* v4: 도중 돌변 위치 — 먼 안개 도로(미러 스케일 ~0.34)에서부터 이미 기괴한 자세 */
    midMorphSec: 0.5,      /* v4: 변이 순간 겹쳐 떨리며 뒤틀리는 시간(순간이동 금지) */
    midThreatSec: 2.00,    /* 도중 돌변 — 2.0초 안에 문 닫기 */
    hollowDelay: 1.60,
    hollowThreatSec: 2.20,
    cabinStart: 1.05,
    cabinWindow: 4.00,     /* 룸미러 차내 변장 — 하차벨 4.0초 */
    transitSec: 2.70,
    transitEventSec: 5.35,
    /* v3: 아슬아슬한 문 닫힘 스릴 */
    doorCloseMin: 0.95,     /* 문이 묵직하게 닫히는 시간 — 위협 시 0.95~1.07초 */
    doorCloseMax: 1.15,     /* 일반 닫기 1.05~1.15초 */
    doorBonus: 40,          /* 아슬아슬 차단 보너스 점수 */
    doorBonusWindow: 1.0,   /* 위협 유예가 이만큼 남았을 때 닫으면 아슬아슬 */
    doorGapBoard: 0.42,     /* 문이 이만큼 열려 있으면 정상 승객이 아슬아슬 탑승 */
    doorRushT: 0.84,         /* 닫히는 동안 괴물이 코앞까지 달려오는 시점(진행 비율) */
    /* v4: 문 열린 채 출발 차단 — 문이 완전히 닫혀야만 출발 가능 */
    openDoorPunishSec: 1.25, /* 열린 문으로 괴물 난입 → 점프스케어 후 배차 중단 */
    goShakeMs: 520            /* 출발 버튼 흔들림 경고 */
  };

  var shareText = '🚌 404번 막차: 안개 낀 국도 심야버스 — 12개 정류장 종점 도착 기록';

  return {
    version: version,
    NORMALS: NORMALS,
    ANOMALIES: ANOMALIES,
    MIDWALK: MIDWALK,
    STOPS: STOPS,
    TRANSIT_EVENT_AFTER: TRANSIT_EVENT_AFTER,
    TRANSIT_KINDS: TRANSIT_KINDS,
    RULES: RULES,
    shareText: shareText,
    title: '404번 막차: 안개 낀 국도 심야버스'
  };
})();

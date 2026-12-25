/* =====================================================================
   한밤의 복도 승강기 — 데이터 슬롯
   - 정상 주민 10종 / 한국형 괴담·이상현상 15종
   - 모든 캐릭터·문구·이름은 100% 창작(한국 복도식 아파트 괴담 오리지널)
   - art.type 은 뼈대 샘플용 SVG 임시 실루엣 종류, file 은 나중에 덮어쓸
     투명 PNG 경로(assets/asset-manifest.json 과 같은 이름).
   ===================================================================== */
window.ELEV_DATA = {
  version: '20261225a',
  title: '한밤의 복도 승강기',
  subtitle: '한밤의 아파트 · 30층 → 1층',
  startFloor: 30,
  endFloor: 1,
  timerSec: 3.0,
  ghostTaps: 3,
  mentalMax: 3,
  shareText: '🛗 한밤의 복도 승강기 — 30층에서 1층까지 살아서 내렸다!',
  cueLabels: {
    floorF: '층수 표시가 F로 깜빡임',
    redlight: '형광등이 붉게 깜빡임',
    shadowWrong: '그림자가 없거나 반대 방향'
  },
  residents: [
    { id: 'res_01', file: 'assets/resident_01.png', name: '택배 기사', desc: '상자 두 개를 안고 어깨로 문을 여는 동네 택배 기사.', art: { type: 'courier' } },
    { id: 'res_02', file: 'assets/resident_02.png', name: '강아지 산책 이웃', desc: '목줄을 손에 감고 5층 강아지와 밤 산책 중.', art: { type: 'dogwalker' } },
    { id: 'res_03', file: 'assets/resident_03.png', name: '야근 직장인', desc: '넥타이를 느슨하게 풀고 서류 가방을 든 9시 퇴근.', art: { type: 'office' } },
    { id: 'res_04', file: 'assets/resident_04.png', name: '분리수거 어르신', desc: '폐지 상자를 수레에 쌓아 한 바퀴 돌고 오시는 길.', art: { type: 'recycle' } },
    { id: 'res_05', file: 'assets/resident_05.png', name: '편의점 봉투 학생', desc: '후드티에 편의점 봉투를 든, 야자 끝난 고등학생.', art: { type: 'student' } },
    { id: 'res_06', file: 'assets/resident_06.png', name: '장 본 아주머니', desc: '양손에 장바구니를 들고 동네 마트에서 돌아오는 길.', art: { type: 'grocery' } },
    { id: 'res_07', file: 'assets/resident_07.png', name: '아이와 함께', desc: '잠든 아이 손을 잡고 조심조심 12층으로.', art: { type: 'parent' } },
    { id: 'res_08', file: 'assets/resident_08.png', name: '늦은 학원생', desc: '책가방을 멘 채 졸린 눈으로 학원에서 막 돌아온 저학년.', art: { type: 'kid' } },
    { id: 'res_09', file: 'assets/resident_09.png', name: '치킨 배달원', desc: '헬멧에 보온 가방을 멘 동네 치킨집 배달원.', art: { type: 'chicken' } },
    { id: 'res_10', file: 'assets/resident_10.png', name: '우산 쓴 이웃', desc: '비 오는 날 접이식 우산을 든 평범한 윗집 이웃.', art: { type: 'umbrella' } }
  ],
  ghosts: [
    { id: 'gho_01', file: 'assets/ghost_01.png', name: '긴 목 손님', desc: '머리만 승강기 천장에 닿을 만큼 목이 길게 늘어나 있다.', cues: ['floorF'], art: { type: 'longneck' } },
    { id: 'gho_02', file: 'assets/ghost_02.png', name: '긴 팔 손님', desc: '양팔이 무릎 아래까지 처져 손끝이 바닥을 긁는다.', cues: ['redlight'], art: { type: 'longarms' } },
    { id: 'gho_03', file: 'assets/ghost_03.png', name: '꺾인 고개 손님', desc: '고개가 어깨에 닿을 만큼 90도로 꺾여 머리카락이 아래로 늘어졌다.', cues: ['shadowWrong'], art: { type: 'tilted' } },
    { id: 'gho_04', file: 'assets/ghost_04.png', name: '우산 얼굴 없는 손님', desc: '우산 아래에 얼굴이 없다. 옷깃만 덩그러니 서 있다.', cues: ['floorF', 'redlight'], art: { type: 'umbrellaGhost' } },
    { id: 'gho_05', file: 'assets/ghost_05.png', name: '떠 있는 택배 상자', desc: '택배 상자를 든 채 발이 땅에 닿지 않고 떠 있다.', cues: ['shadowWrong'], art: { type: 'floatBox', noShadow: true } },
    { id: 'gho_06', file: 'assets/ghost_06.png', name: '복도 기어오는 것', desc: '복도 바닥을 네 팔로 기어서 이쪽으로 빠르게 다가온다.', cues: ['redlight'], art: { type: 'crawler' } },
    { id: 'gho_07', file: 'assets/ghost_07.png', name: '빨간 마스크', desc: '창백한 얼굴에 빨간 마스크를 얹은 손님이 문 앞에 서 있다.', cues: ['floorF'], art: { type: 'redmask' } },
    { id: 'gho_08', file: 'assets/ghost_08.png', name: '찢어진 입', desc: '입이 귀까지 찢어져 이빨이 드러난 채 웃고 있다.', cues: ['redlight'], art: { type: 'tornmouth' } },
    { id: 'gho_09', file: 'assets/ghost_09.png', name: '낡은 교복', desc: '교복 치마에 발이 보이지 않는다. 머리카락이 유난히 길다.', cues: ['floorF', 'shadowWrong'], art: { type: 'uniform' } },
    { id: 'gho_10', file: 'assets/ghost_10.png', name: '소복 처녀', desc: '하얀 소복에 긴 머리를 늘어뜨린 형체가 조용히 서 있다.', cues: ['redlight', 'floorF'], art: { type: 'hanbok' } },
    { id: 'gho_11', file: 'assets/ghost_11.png', name: '젖은 아낙', desc: '머리부터 발끝까지 물에 젖어 바닥에 물방울이 떨어진다.', cues: ['shadowWrong'], art: { type: 'wet' } },
    { id: 'gho_12', file: 'assets/ghost_12.png', name: '쌍둥이', desc: '한 몸에 머리가 둘. 팔이 하나 더 붙어 있다.', cues: ['floorF'], art: { type: 'twins' } },
    { id: 'gho_13', file: 'assets/ghost_13.png', name: '휠체어 할머니', desc: '휠체어에 앉은 채 고개가 옆으로 축 처져 있다.', cues: ['redlight'], art: { type: 'wheelchair' } },
    { id: 'gho_14', file: 'assets/ghost_14.png', name: '천장에 매달린 것', desc: '문 위 천장에서 거꾸로 매달려 아래로 손을 뻗고 있다.', cues: ['shadowWrong'], art: { type: 'hanging', anchor: 'top', noShadow: true } },
    { id: 'gho_15', file: 'assets/ghost_15.png', name: '그림자 없는 손님', desc: '중절모 차림의 키 큰 손님. 발밑에 그림자가 전혀 없다.', cues: ['shadowWrong', 'redlight'], art: { type: 'noshadow', noShadow: true } }
  ]
};

/* =====================================================================
   Play.hancum — 게임 목록 (레지스트리)
   ---------------------------------------------------------------------
   새 게임을 추가할 때는 아래 GAMES 배열에 항목을 하나 더 넣고
   게임 파일을 ./games/<폴더>/ 에 올리면 포털 카드가 자동으로 생깁니다.

   항목 형식
     id         고유 아이디
     status     'live' (플레이 가능) | 'soon' (준비 중)
     emoji      카드 제목 앞 이모지
     title      게임 이름
     subtitle   영문/부제
     desc       한두 줄 소개
     categories 필터에 쓰이는 분류 ('퍼즐', '힐링' …)
     meta       카드에 표시할 짧은 특징 목록
     href       게임 주소 (포털 루트 기준 상대 경로)
     cta        플레이 버튼 문구
     progress   { key: localStorage 키, totalStitches: 전체 칸 수 }
                저장된 진행 상황을 읽어 카드에 배지를 표시합니다.
     preview    { w, h, colors[], grid } 카드 썸네일로 그릴 도안 데이터
                grid: '0' = 빈 칸, '1'~'9','a'~'z' = colors 인덱스 + 1
   ===================================================================== */

const GAMES = [
  {
    id: 'cross-stitch',
    status: 'live',
    emoji: '🧵',
    title: '숫자 십자수',
    hook: '숫자 따라 한 땀 한 땀, 도안 331종',
    subtitle: 'Cross-Stitch',
    desc: '숫자를 따라 한 땀 한 땀. 동물·꽃·음식·사물·사람·풍경·탈것·우주 도안 300종과 12월 1~31일 하루에 하나씩 열리는 겨울 도안 31종, 모두 331종을 채워 나만의 작품을 완성하세요.',
    categories: ['퍼즐', '힐링'],
    meta: ['도안 300종', '8~31색', '자동 저장'],
    href: './games/cross-stitch/',
    cta: '바로 플레이',
    progress: { key: 'cs.progress.v3', totalStitches: 230707 },
    preview: {
      w: 28,
      h: 28,
      colors: ["#b98a2c", "#ffffff", "#d8f0e0", "#e88f9b", "#c97c3c", "#ffe6bd", "#f2c14e", "#2a1d16", "#f0dcc2", "#8f2d2a", "#e29a58", "#efd6b6", "#e8c9a4", "#c2453f", "#d97f92", "#fff6e6", "#f2a9b4", "#ffd49b", "#f5bd7e", "#7cc294", "#cba98a", "#f8ead5", "#f4e3ca", "#5a3520", "#fbf0df", "#fdf6ea"],
      grid: 'qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqpqpccqpqpqccpqpqpccqpqpqccpqqqoodqqqqqddqqqqqddqqqqqooqqpqpjoqpqpqpqpqpqpqpqpqpo5qpqqpqojjopqpqpqpqpqpqpqob5opqppqpohhjopqpppqpppqppobhhoqppqpqoffhiioqpqpqpqpobjhffopqppppphfffhooooojoooohfffhpppppppcoffffh666iiiijhffffoccppppmdohhhh666iiiijjjhhhhoddmpppppp00oooo00iii00oooo00ppppmpmpm0o22kko0iii0o22kko0mpmppmpmook3kkkkoiijok3kkkkopmpmmpmpookk88kkoijjokk88kkompmppmpojokk88kkoiijokk88kkoompmmmmob0okkk3o0jjj0okkk3o0ocmmmmpoj00oooo00jjj00oooo00odpmmmmmojbjjjjjjjbjbjbb5b5ommmmmmlllllllllj4444jblllllllmmmnmnmnollllloggggobllllomnmnmmnlllllblll99999ggll5llllnmmnmnmlllllogg999gggolllllnmnmmnlllnmoooggggggggooonmllcmnnnnddneeeeeeeeeeeeeeeennddnnmnmnmnaaaaaa7177aaaaaamnmnmnnnnnnnnnnnnn7777nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn'
    }
  },

  {
    id: 'gem-stitch',
    status: 'live',
    emoji: '💎',
    title: '보석 십자수',
    hook: '반짝이는 보석을 톡톡 박아 완성',
    subtitle: 'Gem Stitch',
    desc: '숫자대로 반짝이는 보석을 톡톡 박아 완성하는 다이아몬드 페인팅. 보석·꽃·동물·디저트·풍경·우주 도안 66종을 로그인 없이 즐기고, 한 색을 다 채우면 다음 보석으로 저절로 넘어갑니다.',
    categories: ['퍼즐', '힐링'],
    meta: ['도안 66종', '보석 8~31색', '자동 저장'],
    href: './games/gem-stitch/',
    cta: '바로 플레이',
    progress: { key: 'gs.progress.v1', totalStitches: 49401, unit: 'gem' },
    preview: {
      kind: 'gem-stitch',
      w: 28,
      h: 27,
      colors: ["#dff3ff", "#38bdf8", "#818cf8", "#e879f9", "#ffffff", "#0ea5e9"],
      grid: '000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000011112220000000000000000000001111222200000000000000000001511122222000000000000000001111112222220000000000000002222222333333300000000000002222222233333353000000000000222222223333333330000000000222222222444444444000000000222222225244444444440000000252222222224444444454400000022222222222444444444440000000666666666633333333330000000006656666663333333330000000000666666666333333333000000000006666666633533333000000000000066666663333333000000000000000666666333333000000000000000006666633333000000000000000000666663333300000000000000000006666333300000000000000000000066633300000000000000000000000663300000000000000000000000006300000000000000000000000000630000000000000'
    }
  },

  {
    id: 'runebreak',
    status: 'live',
    emoji: '🪨',
    title: '룬브레이크',
    hook: '겹친 룬을 깨워 같은 룬 3개 맞추기',
    subtitle: 'RUNEBREAK',
    desc: '겹겹이 쌓인 고대 유물을 꺼내 같은 룬 3개를 맞추세요. 12가지 룬 · 최대 9층 탑 · 봉인·얼음·순간이동·핀·상자. 이지·노말·하드 각 100, 총 300스테이지를 정복하는 판타지 퍼즐.',
    categories: ['퍼즐'],
    meta: ['300 스테이지', '3가지 난이도', '로그인 없이'],
    href: './games/runebreak/',
    cta: '바로 플레이',
    preview: { kind: 'runebreak' }
  },

  {
    id: 'merge-kingdom',
    status: 'live',
    emoji: '🏰',
    title: '머지 킹덤',
    hook: '합치고 키워 멸망한 왕국 다시 일으키기',
    subtitle: 'MERGE KINGDOM',
    desc: '나무·석재·식량·마법·보물을 합쳐 위 단계로 키우고, 주택과 성벽·마법탑을 세워 멸망한 왕국을 다시 일으키세요. 6계보 36종 아이템, 건물 12종, 6개 지역으로 이어지는 왕국 성장 머지 퍼즐.',
    categories: ['퍼즐', '힐링'],
    meta: ['6계보 36종', '건물 12종', '자동 저장'],
    href: './games/merge-kingdom/',
    cta: '바로 플레이',
    preview: { kind: 'merge-kingdom' }
  },

  {
    id: 'water-sort',
    status: 'live',
    emoji: '💧',
    title: '컬러 워터 소트',
    hook: '섞인 물감을 같은 색끼리 정리',
    subtitle: 'COLOR WATER SORT',
    desc: '병에 섞여 버린 열세 가지 물감을 같은 색끼리 모아 정리하세요. 병을 눌러 붓고, 한 병이 가득 차면 코르크로 봉인됩니다. 3색에서 13색까지, 뒤로 갈수록 판이 더 깊게 섞이는 300 스테이지 — 모두 풀 수 있는 판과 잔잔한 물소리.',
    categories: ['퍼즐', '힐링'],
    meta: ['300 스테이지', '13가지 색', '자동 저장'],
    href: './games/water-sort/',
    cta: '바로 플레이',
    preview: { kind: 'water-sort' }
  },

  {
    id: 'watermelon',
    status: 'live',
    emoji: '🍉',
    title: '수박 합치기',
    hook: '체리부터 수박까지, 합쳐서 키우기',
    subtitle: 'WATERMELON MERGE',
    desc: '체리부터 수박까지 열한 단계 과일을 같은 것끼리 합쳐 키우세요. 끌어서 놓기만 하면 되고, 수박 두 개가 만나면 큰 보너스가 터집니다. 로그인 없이 바로 플레이하고 판은 자동 저장됩니다.',
    categories: ['퍼즐', '힐링'],
    meta: ['과일 11단계', '한 손 조작', '자동 저장'],
    href: './games/watermelon/',
    cta: '바로 플레이',
    preview: { kind: 'watermelon' }
  },

  {
    id: 'arrow-puzzle',
    status: 'live',
    emoji: '➡️',
    title: '화살표 퍼즐',
    hook: '길이 트인 화살표부터 스르르 빼내기',
    subtitle: 'ARROW PUZZLE',
    desc: '판에 얽힌 화살표를 눌러 앞길이 트인 것부터 스르르 빼내세요. 이지·노멀·하드·헬 네 모드에 각 100스테이지, 4~6칸짜리 꼬불꼬불한 화살표가 40개에서 102개까지 빽빽해지는 판을 모두 풀 수 있습니다. 하트·별·나비·고양이·왕관까지 스무 가지 판 모양.',
    categories: ['퍼즐', '힐링'],
    meta: ['4모드 400 스테이지', '화살표 100개까지', '자동 저장'],
    href: './games/arrow-puzzle/',
    cta: '바로 플레이',
    preview: { kind: 'arrow-puzzle' }
  },

  {
    id: 'tangle-untie',
    status: 'live',
    emoji: '🧶',
    title: '꼬인 실 풀기',
    hook: '얽힌 실을 톡톡 풀어 가지런히 정리',
    subtitle: 'TANGLE UNTIE',
    desc: '판에 알록달록 얽힌 실을 실끝을 잡아 빈 구멍으로 옮겨 하나씩 풀어 보세요. 이지·노멀·하드·헬 네 모드에 각 100스테이지, 실 5가닥에서 19가닥까지 얽히는 판 400개를 모두 풀 수 있습니다. 동그라미·네모·육각형·격자·두 겹 고리 모양 판, 보들보들한 실과 나무 구멍의 손맛.',
    categories: ['퍼즐', '힐링'],
    meta: ['4모드 400 스테이지', '실 19가닥까지', '자동 저장'],
    href: './games/tangle-untie/',
    cta: '바로 플레이',
    preview: { kind: 'tangle-untie' }
  },

  {
    id: 'car-out',
    status: 'live',
    emoji: '🚗',
    title: '주차장 탈출',
    hook: '앞을 막은 차부터 빼내 주차장 비우기',
    subtitle: 'CAR OUT',
    desc: '빽빽하게 주차된 차들을 톡 눌러 하나씩 도로로 빼내세요. 차는 자기 앞면(헤드라이트·화살촉)이 바라보는 쪽으로만 달려 나가고, 앞이 막혀 있으면 부딪힙니다. 쉬움·노멀·하드·헬 네 모드에 각 100스테이지, 차 15대에서 50대까지 빽빽해지는 주차장 400판을 모두 풀 수 있습니다.',
    categories: ['퍼즐'],
    meta: ['4모드 400 스테이지', '차 45대+', '자동 저장'],
    href: './games/car-out/',
    cta: '바로 플레이',
    preview: { kind: 'car-out' }
  },

  {
    id: 'screw-jam',
    status: 'live',
    emoji: '🔩',
    title: '나사 풀기',
    hook: '색 나사 맞춰 겹친 판 떨어뜨리기',
    subtitle: 'SCREW JAM',
    desc: '겹쳐 놓은 반투명 아크릴 판을 색깔 나사로 고정한 퍼즐. 가려지지 않은 나사를 톡 눌러 같은 색 상자에 담으면 판이 아래로 스르르 떨어져 아래층이 드러납니다. 맞는 상자가 없으면 임시 구멍 다섯 칸에 잠시 두고, 상자가 열리면 저절로 올라갑니다. 쉬움·노멀·하드·헬 네 모드에 각 100스테이지, 나사 18개에서 75개까지 — 층과 판, 색이 겹겹이 쌓여 갑니다.',
    categories: ['퍼즐', '힐링'],
    meta: ['4모드 400스테이지', '나사 75개', '자동 저장'],
    href: './games/screw-jam/',
    cta: '바로 플레이',
    preview: { kind: 'screw-jam' }
  },

  {
    id: 'matgo',
    status: 'live',
    emoji: '🎴',
    title: '치매예방 한판 맞고',
    hook: '큰 글씨 화투로 AI와 한 판 맞고',
    subtitle: 'HANPAN MATGO',
    desc: '큰 글씨와 큰 패로 즐기는 두뇌 훈련 화투. AI 초급·중급·고수와 한 판, 친구를 초대해 1:1 실시간 맞고 한 판! 족보와 점수를 실시간으로 계산해 주고, 월 숫자 크게 보기와 고·스톱·흔들기·폭탄까지. 가상 점수만 쓰는 무료 놀이.',
    categories: ['보드·카드', '힐링'],
    meta: ['AI 3단계', '친구 초대 1:1', '점수 자동 계산'],
    href: './matgo/',
    cta: '바로 플레이',
    preview: { kind: 'matgo' }
  },

  {
    id: 'bus-404',
    status: 'live',
    emoji: '🚌',
    title: '404번 막차',
    hook: '안개 국도, 승객인지 괴물인지 가려내기',
    subtitle: 'NIGHT BUS 404',
    desc: '새벽 1시 40분, 안개 낀 국도 404호선. 정류장에 서면 문이 저절로 열리고, 사이드미러·룸미러·단말기로 걸어오는 손님을 살펴 정상 승객은 태우고 이상한 것은 문을 닫아 차단하는 한국형 심야버스 판별 게임. 12개 정류장을 무사히 종점까지 운행하세요.',
    categories: ['아케이드'],
    meta: ['12 정류장', '심야 판별', '최고 기록'],
    href: './games/bus-404/',
    cta: '바로 플레이',
    preview: { kind: 'bus-404' }
  },

  {
    id: 'chess',
    status: 'live',
    emoji: '♟️',
    title: '체스',
    hook: 'AI와 두는 원목 체스, 정식 규칙 그대로',
    subtitle: 'CHESS',
    desc: '따뜻한 원목 체스판 위에서 AI와 두는 체스. 쉬움·보통·어려움 세 단계 AI 대전과 한 폰으로 번갈아 두는 둘이 하기, 캐슬링·앙파상·폰 승급·체크메이트까지 정식 규칙 그대로. 무르기와 기물 점수까지.',
    categories: ['보드·카드', '두뇌'],
    meta: ['AI 3단계', '둘이 하기', '정식 규칙'],
    href: './games/chess/',
    cta: '바로 플레이',
    preview: { kind: 'chess' }
  },

  {
    id: 'janggi',
    status: 'live',
    emoji: '將',
    title: '장기',
    hook: 'AI와 두는 정통 한국 장기 한 판',
    subtitle: 'JANGGI',
    desc: '원목 9×10 장기판 위에서 AI와 두는 정통 한국 장기. 원앙마·양귀마·왼상·오른상 네 가지 차림과 궁성 대각선·포 넘기·마상 멱·장군·외통·점수승·한수 쉼까지 정확한 규칙 그대로. 한자·한글 알 토글.',
    categories: ['보드·카드', '두뇌'],
    meta: ['차림 4종', 'AI 3단계', '한수 쉼'],
    href: './games/janggi/',
    cta: '바로 플레이',
    preview: { kind: 'janggi' }
  },

  {
    id: 'omok',
    status: 'live',
    emoji: '⚫',
    title: '오목',
    hook: 'AI와 두는 15×15 오목, 렌주룰까지',
    subtitle: 'OMOK',
    desc: '15×15 원목 오목판 위에서 AI와 두는 오목. 자유룰과 렌주룰(흑 3-3·4-4·장목 금수 표시와 착수 차단)을 고를 수 있고, 직전 수 빨간 점과 승리 5목 금빛 라인까지. AI 3단계와 둘이 하기.',
    categories: ['보드·카드', '두뇌'],
    meta: ['렌주룰 금수', 'AI 3단계', '둘이 하기'],
    href: './games/omok/',
    cta: '바로 플레이',
    preview: { kind: 'omok' }
  },

  {
    id: 'bunsik-tycoon',
    status: 'live',
    emoji: '🍢',
    title: '골목 분식 푸드트럭',
    hook: '재료 톡, 조리 톡, 서빙 톡 분식 장사',
    subtitle: 'BUNSIK FOOD TRUCK',
    desc: '푸드트럭 창문 앞 손님에게 재료를 톡 넣고, 톡 조리하고, 톡 담아서, 톡 서빙하는 골목 분식 푸드트럭 타이쿤. 떡볶이·어묵·김밥·튀김·음료 5종 조리기구를 Lv.4 자동화까지 키우고, 1~5일차 성장 뒤 6일차부터는 무한 경영과 오늘의 이벤트 5종.',
    categories: ['힐링'],
    meta: ['1~5일차 성장', '조리기구 Lv.4', '무한 경영'],
    href: './games/bunsik-tycoon/',
    cta: '바로 플레이',
    preview: { kind: 'bunsik-tycoon' }
  },

  {
    id: 'sudoku',
    status: 'live',
    emoji: '🧩',
    title: '스도쿠',
    hook: '매일 새 문제, 4단계 스도쿠',
    subtitle: 'SUDOKU',
    desc: '따뜻한 크림 종이 위에서 즐기는 스도쿠. 매일 자정 새 문제가 열리는 오늘의 스도쿠와 쉬움·보통·어려움·전문가 4단계, 유일해 100% 보장 생성기에 연필 메모·실수 체크·되돌리기·힌트·자동 저장까지.',
    categories: ['퍼즐', '두뇌'],
    meta: ['오늘의 스도쿠', '4단계 난이도', '연필 메모'],
    href: './games/sudoku/',
    cta: '바로 플레이',
    preview: { kind: 'sudoku' }
  },

  {
    id: 'minesweeper',
    status: 'live',
    emoji: '💣',
    title: '지뢰찾기',
    hook: '첫 칸 안전, 추측 없는 지뢰찾기',
    subtitle: 'MINESWEEPER',
    desc: '입체 클레이 타일을 누르며 즐기는 지뢰찾기. 첫 칸과 주변 3×3은 언제나 안전하고, 추측 없는 판을 논리 솔버로 우선 생성합니다. 길게 눌러 깃발·열린 숫자로 한꺼번에 열기, 초급·중급·고급·오늘의 판.',
    categories: ['퍼즐', '두뇌'],
    meta: ['첫 칸 안전', '4가지 모드', '추측 없는 판'],
    href: './games/minesweeper/',
    cta: '바로 플레이',
    preview: { kind: 'minesweeper' }
  },

  {
    id: 'mahjong-solitaire',
    status: 'live',
    emoji: '🀄',
    title: '1인 마작 짝맞추기',
    hook: '같은 마작패 두 개를 짝지어 없애기',
    subtitle: 'MAHJONG SOLITAIRE',
    desc: '같은 그림 마작패 두 개를 골라 모두 없애는 1인 마작 솔리테어. 쉬움 36패 2층부터 보통 56패 3층, 도전 96패 4층까지 반드시 풀리는 배치로 준비한 세 가지 난이도. 되돌리기·힌트·섞기로 천천히 즐겨 보세요.',
    categories: ['퍼즐', '두뇌'],
    meta: ['3가지 난이도', '36~96패', '풀림 100% 보장'],
    href: './games/mahjong-solitaire/',
    cta: '바로 플레이',
    preview: { kind: 'mahjong-solitaire' }
  },

  {
    id: 'color-stroop',
    status: 'live',
    emoji: '🧠',
    title: '색깔·글자 엇박자',
    hook: '글자 뜻 말고 색깔을 누르는 두뇌 훈련',
    subtitle: 'COLOR STROOP',
    desc: '글자를 읽지 말고 글자의 색깔을 누르는 어르신 두뇌 운동. 연습·실전·두뇌 도전 세 가지 모드로 색깔과 글자가 100% 엇박자 나는 스트룹 훈련을 해 보세요. 규칙이 바뀔 때 화면 테마도 크림과 연보라로 바뀝니다.',
    categories: ['두뇌'],
    meta: ['3가지 모드', '100% 엇박자', '두뇌 훈련'],
    href: './games/color-stroop/',
    cta: '바로 플레이',
    preview: { kind: 'color-stroop' }
  },

  {
    id: 'jegi',
    status: 'live',
    emoji: '🎫',
    title: '골목 제기왕',
    hook: '제기가 내려오면 탭! 60초 제기차기',
    subtitle: 'JEGI KING',
    desc: '제기가 신발 위로 내려오면 탭! 60초 안에 몇 개를 찰 수 있을까요. 한 판 60초·헐랭이·오늘의 제기 3가지 모드에 PERFECT 판정·콤보 배수·바람, 결과 카드 PNG와 도전장 공유까지. 로그인 없이 바로 즐기는 1버튼 타이밍 아케이드.',
    categories: ['아케이드'],
    meta: ['3가지 모드', '60초 제기차기', '도전장 공유'],
    href: './games/jegi/',
    cta: '바로 플레이',
    preview: { kind: 'jegi' }
  },

  {
    id: 'game-2048',
    status: 'live',
    emoji: '🔢',
    title: '2048',
    hook: '같은 숫자 타일 합쳐 2048 만들기',
    subtitle: '2048',
    desc: '따뜻한 크림빛 입체 타일을 밀고 합치는 2048. 클래식 4×4·오늘의 도전·3×3 스피드·5×5 빅보드 4가지 모드, 되돌리기 3회, 자동 저장, 기록 공유까지.',
    categories: ['퍼즐', '두뇌'],
    meta: ['4가지 모드', '4×4~5×5', '자동 저장'],
    href: './games/game-2048/',
    cta: '바로 플레이',
    preview: { kind: 'game-2048' }
  },

  {
    id: 'k-wordle',
    status: 'live',
    emoji: '🔤',
    title: '한글 워들',
    hook: '자모 6칸으로 두 글자 낱말 맞히기',
    subtitle: 'K-WORDLE',
    desc: '두 글자 한국어 낱말을 자모 6칸으로 풀어 6번의 기회 안에 맞히는 한글 워들. 입력하는 자모가 두 글자 한글로 실시간 조합되고, 오늘의 단어·쉬움(힌트)·연습·어려움 4가지 모드와 색약 고대비까지.',
    categories: ['퍼즐', '두뇌'],
    meta: ['자모 6칸', '낱말 274개', '4가지 모드'],
    href: './games/k-wordle/',
    cta: '바로 플레이',
    preview: { kind: 'k-wordle' }
  },

  {
    id: 'chosung-quiz',
    status: 'live',
    emoji: '📚',
    title: '초성퀴즈',
    hook: '초성만 보고 낱말 맞히기',
    subtitle: 'CHOSUNG QUIZ',
    desc: '초성만 보고 낱말을 맞히는 초성퀴즈. 오늘의 5문제(매일 같은 문제·연속 일수), 쉬움, 30초 보통, 20초 어려움 4가지 모드와 430개가 넘는 한국어 단어, 단계별 힌트까지.',
    categories: ['두뇌'],
    meta: ['단어 431개', '4가지 모드', '단계별 힌트'],
    href: './games/chosung-quiz/',
    cta: '바로 플레이',
    preview: { kind: 'chosung-quiz' }
  },

  {
    id: 'reaction-test',
    status: 'live',
    emoji: '⚡',
    title: '반응속도 테스트',
    hook: '초록불이 되면 바로 탭, 반응속도 측정',
    subtitle: 'REACTION TEST',
    desc: '초록불이 되는 순간 최대한 빨리 탭하는 반응속도 테스트. 기본 5회·스피드 3회·지구력 10회·신호등 3색 함정 모드, Human Benchmark 평균 284ms 비교, 회차별 막대 그래프와 결과 카드 PNG 저장까지.',
    categories: ['아케이드'],
    meta: ['4가지 모드', 'ms 측정', '결과 카드 PNG'],
    href: './games/reaction-test/',
    cta: '바로 플레이',
    preview: { kind: 'reaction-test' }
  },

  {
    id: 'number-baseball',
    status: 'live',
    emoji: '⚾',
    title: '숫자 야구',
    hook: '0~9 비밀 숫자를 스트라이크·볼로 추리',
    subtitle: 'NUMBER BASEBALL',
    desc: '0~9 중복 없는 비밀 숫자를 스트라이크·볼 힌트로 추리하는 숫자 야구. 3자리(9회)·4자리(10회)·오늘의 숫자(날짜 고정)·타임어택 120초 4가지 모드, 숫자 메모(○✕●), 남은 후보 수 자동 표시, 전광판 기록과 이모지 공유까지.',
    categories: ['두뇌', '퍼즐'],
    meta: ['4가지 모드', '숫자 메모', '남은 후보 수'],
    href: './games/number-baseball/',
    cta: '바로 플레이',
    preview: { kind: 'number-baseball' }
  },

  {
    id: 'brick-blast',
    status: 'live',
    emoji: '🧱',
    title: '벽돌깨기',
    hook: '공을 불려 벽돌을 깨는 도파민 아케이드',
    subtitle: 'BRICK BLAST',
    desc: '+3 ×3 캡슐로 공을 불려 터뜨리는 도파민형 벽돌깨기. 쉬움·보통(터널·배수 벽)·하드(다중 HP·움직이는 벽)·무한 챌린지(보스 벽) 4가지 코스, 파이어볼·넓은 패들·하단 방패·폭탄 파워업, 콤보 ×12, 점선 조준 가이드까지.',
    categories: ['아케이드'],
    meta: ['4가지 코스', '공 최대 120개', '콤보 ×12'],
    href: './games/brick-blast/',
    cta: '바로 플레이',
    preview: { kind: 'brick-blast' }
  },

  {
    id: 'tuho',
    status: 'live',
    emoji: '🏹',
    title: '한 발 투호',
    hook: '화살 열 발, 세 항아리에 쏙',
    released: '2027-01-01',
    subtitle: 'TUHO',
    desc: '화살을 뒤로 당겼다 놓아 세 항아리에 넣는 전통놀이 투호. 가까움 1점·가운데 2점·먼 항아리 3점, 먼 항아리 귀 고리에 걸리면 8점! 열 발의 승부와 연속 보너스, 바람을 읽는 재미까지 — 한 판·오늘의 투호·바람의 날·연습 무풍 4가지 모드, 결과 카드 PNG와 도전장 공유.',
    categories: ['아케이드'],
    meta: ['4가지 모드', '10발 투호', '귀 고리 8점'],
    href: './games/tuho/',
    cta: '바로 플레이',
    preview: { kind: 'tuho' }
  },

  {
    id: 'ppopgi',
    status: 'live',
    emoji: '🕹️',
    title: '문방구 뽑기방',
    hook: '동전 5개, 문방구 인형뽑기 한 판',
    released: '2027-01-02',
    subtitle: 'PPOPGI',
    desc: '1990년대 동네 문방구 앞 인형뽑기 기계. 동전 5개로 진열장 5칸을 비워라 — 유리를 좌우로 끌어 집게를 상품 위에 맞추고 [집기], 잡히면 세 번의 박자(0.28·0.66·1.04초)에 맞춰 [꽉!]. 구슬 10점부터 태엽 로봇 50점까지 150점 만점, 3연속 실패하면 다음 시도는 힘센 집게. 한 판·오늘의 뽑기방 2모드, 결과 카드 PNG와 도전장 공유.',
    categories: ['아케이드'],
    meta: ['동전 5개', '박자 꽉!', '150점 만점'],
    href: './games/ppopgi/',
    cta: '바로 플레이',
    preview: { kind: 'ppopgi' }
  }
];

/* 대문 추천 순서 — 7일 인기·추천 기준으로 주 1회 손으로 갱신합니다.
   여기 적힌 게임이 적힌 순서대로 먼저 나오고, 나머지는 GAMES 등록순으로 뒤에 붙습니다.
   '오늘의 한 판' 히어로도 이 목록(인기 8종 + 신작)을 하루에 하나씩 돌아가며 고릅니다. */
const FEATURED = [
  'bunsik-tycoon',   // 7일 인기 1위
  'cross-stitch',    // 2위
  'janggi',          // 3위
  'matgo',           // 공동 3위
  'bus-404',         // 5위
  'sudoku',          // 6위
  'ppopgi',          // 2027-01-02 신작 (NEW)
  'chess',
  'minesweeper'
];

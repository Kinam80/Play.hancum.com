# 🚗 주차장 탈출 (Car Out) — 맛보기 예시

빽빽하게 주차된 차들을 **톡 눌러 하나씩 도로로 빼내는** 퍼즐입니다.
차는 바라보는 쪽으로만 달려 나갑니다. 앞길이 주차장 밖까지 비어 있으면 그대로
탈출하고, 다른 차나 기둥이 막고 있으면 부딪혀 튕긴 뒤 제자리로 돌아옵니다.

**지금은 예시(프로토타입)입니다.** 포털 대문(`index.html`, `games.js`),
`sitemap.xml`, `visits.js` 에는 등록하지 않았고, 독립 주소로만 열립니다.

    https://play.hancum.com/games/car-out/

검색에 잡히지 않게 이 페이지에만 `<meta name="robots" content="noindex,nofollow">`
를 넣어 두었습니다. 정식으로 올릴 때 지웁니다.

---

## 판 8개 (빚어 둔 데이터)

| 판 | 단계 | 격자 | 차 | 처음 열린 차 | 막힘 깊이 | 기둥 |
|----|------|------|----|--------------|-----------|------|
| 1 | 쉬움 | 4×5 | 7 | 3 | 3 | 0 |
| 2 | 쉬움 | 5×5 | 9 | 3 | 5 | 0 |
| 3 | 노멀 | 5×6 | 11 | 3 | 5 | 1 |
| 4 | 노멀 | 6×6 | 13 | 4 | 4 | 1 |
| 5 | 하드 | 6×7 | 14 | 3 | 5 | 2 |
| 6 | 하드 | 6×8 | 15 | 3 | 8 | 2 |
| 7 | 헬 | 7×9 | 17 | 3 | 7 | 2 |
| 8 | 헬 | 7×9 | 18 | 3 | 7 | 3 |

- **처음 열린 차** = 시작하자마자 나갈 수 있는 차의 수(= 사슬의 개수). 적을수록 어렵습니다.
- **막힘 깊이** = 한 차를 빼려면 몇 겹을 먼저 빼야 하는지.
- 힌트·되돌리기 3번씩, 목숨·시간 제한 없음 (포털 공통 방침).
- 별점: 부딪힘 0번 3별, 1~2번 2별, 3번 이상 1별.

## 100% 풀린다는 보장 — '거꾸로 놓기'

`js/gen.js` 는 판을 **거꾸로 놓아** 빚습니다.

1. 빈 주차장에 차를 하나 놓을 때, 그 차의 **앞길(머리에서 주차장 밖까지)이 지금 비어
   있는 자리**에만 놓습니다.
2. 나중에 놓인 차가 먼저 놓인 차의 앞길에 앉으면 그 차를 막습니다.

그래서 **놓인 역순으로 빼면 언제나 다 빠집니다** — 마지막에 놓인 차는 아무도 막지
않으므로 바로 나가고, 그 차가 빠지면 그 다음 차의 앞길이 다시 비기 때문입니다.
(빼는 일은 막는 일을 늘리지 않으므로, 아무 순서로 벗겨도 된다.)

- 머리가 가장자리에서 바깥을 보는 자리(앞길 0칸)에는 놓지 않습니다. 그런 차는
  영영 막을 수 없어 처음부터 '열린 차'가 되어 판이 쉽고 지저분해지기 때문입니다.
- 처음 몇 대는 아무도 막지 않게 놓아 사슬의 끝을 만들고, 그 뒤로는 지금 열려 있는
  차 하나를 막는 자리에만 놓아 사슬을 깊게 자라게 합니다.

빚은 뒤에는 **`tools/verify-stages.py` 가 gen.js 를 쓰지 않고 따로** 검사합니다
(차가 겹치지 않는지, 기둥과 겹치지 않는지, 앞길이 빈 차를 하나씩 빼서 정말 0대가
되는지, 처음 열린 수·깊이가 `CO_META` 와 맞는지). **8/8 통과하지 못하면 배포 금지.**

## 다시 빚기 · 검사

    # 판 데이터 다시 빚기 (빌드할 때 한 번. 화면은 글자만 풀어 쓴다)
    python3 games/car-out/tools/bake-stages.py --tries 300

    # 독립 검사 (8판 모두 100% 풀리는지)
    python3 games/car-out/tools/verify-stages.py

    # 390×844 로 실제 플레이 확인 (로컬 / 라이브)
    python3 games/car-out/qa/check-local.py
    python3 games/car-out/qa/check-local.py live

빚는 데는 playwright(chromium)가 필요합니다. 로컬에서 chromium 이 라이브러리를
못 찾으면 `LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu` 를 붙입니다.

판을 다시 빚었으면 `index.html` 의 `js/stages.js?v=` 와 `js/gen.js?v=` 를 함께
올려 폰 캐시를 넘깁니다.

## 파일

    index.html            화면 (좌측 상단 '← 전체 게임', HUD, 판, 도구, 목록, 클리어 카드)
    styles.css            화면 스타일 (파스텔 아스팔트)
    js/gen.js             판 빚기·검사 (CarOutGen) — encode/decode 포함
    js/stages.js          빚어 둔 판 8개 (bake-stages.py 가 만든 파일, 손으로 고치지 않음)
    js/audio.js           WebAudio 효과음 (경적·엔진·부딪힘·클리어)
    js/store.js           진행 저장 (localStorage + 사본 + IndexedDB 미러)
    js/app.js             그리기·놀이 (캔버스)
    tools/bake-stages.py  판 빚어 stages.js 쓰기 (+ 그 자리에서 검사)
    tools/verify-stages.py  독립 검사
    qa/check-local.py     390×844 실제 플레이 검사 + 스크린샷

## 조작

- **차를 톡** → 바라보는 쪽으로 출발. 앞이 트여 있으면 도로로 빠져나가고,
  막혀 있으면 부딪혀 빨갛게 번쩍인 뒤 제자리로.
- **힌트** — 지금 나갈 수 있는 차 하나가 금빛으로 반짝입니다 (3번).
- **되돌리기** — 방금 나간 차를 다시 불러옵니다 (3번).
- **다시하기 / 소리 토글**, 목록에서 1~8판 아무 판이나 (예시라 전부 열려 있음).

## 이 게임을 정식으로 올릴 때 (아직 안 함)

1. `index.html` 의 `<meta name="robots" content="noindex,nofollow">` 삭제.
2. `games.js` 의 `GAMES` 에 `car-out` 항목 + `portal.js` 썸네일(파스텔 주차장) 추가.
3. 대문 `index.html` 카드·설명, `sitemap.xml` 에 `https://play.hancum.com/games/car-out/`.
4. `visits.js` 연결: `<script src="../../visits.js?v=YYYYMMDDx" data-game="car-out" defer>`.
   키를 미리 만들어 둘 것: `https://abacus.jasoncameron.dev/create/play-hancum/game-car-out?initializer=0`
5. `invite.js` 의 `INVITES` 에 `'car-out'` 문구 추가 (지금은 초대 버튼 없음).
6. 포털 버전 배지 +1.

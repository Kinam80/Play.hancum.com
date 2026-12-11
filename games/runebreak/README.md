# 🪨 룬브레이크 — 겹친 룬을 깨우는 퍼즐 (RUNEBREAK)

고대 유적에 겹겹이 쌓인 유물을 꺼내 **같은 룬 3개**를 맞추는 판타지 캐주얼 퍼즐입니다.
설치·로그인·서버 없이 브라우저에서 바로 플레이하고, 진행은 이 브라우저에만 저장됩니다.

> https://play.hancum.com/games/runebreak/

## 놀이 방법

1. 보드에서 **밝게 빛나는(덮이지 않은) 유물**을 누르면 아래 7칸 슬롯으로 날아갑니다.
2. 같은 유물이 3개 모이면 자동으로 터지며 점수를 줍니다. 슬롯이 7칸 모두 차면 실패!
3. 모든 기본 유물(무지개 포함)을 없애면 클리어. 남은 폭발·열쇠 룬은 자동으로 정리됩니다.

### 특수 요소

| 요소 | 규칙 | 처음 나오는 스테이지 |
| --- | --- | --- |
| 폭발 룬 | 누르면 주변 3×3칸의 유물을 제거. 슬롯을 차지하지 않음 | 11 |
| 열쇠 룬 | 같은 색 **색상 봉인**을 모두 해제. 슬롯을 차지하지 않음 | 13 |
| 무지개 수정 | 어떤 기본 유물과도 짝이 되는 와일드카드 | 16 |
| 얼음 봉인 | 3매치가 일어날 때마다 1씩 녹고, 0이 되면 선택 가능 | 18 |

### 도구 (스테이지마다 새로 지급)

- **되돌리기 3회** — 직전 상태로 되돌립니다. 실패 화면에서도 쓸 수 있습니다.
- **힌트 3회** — 지금 상태에서 클리어까지 가는 다음 수를 솔버로 찾아 표시합니다.
- **폭발 1회** (11스테이지부터) — 원하는 유물을 골라 주변을 날립니다.

### 별점 (점수와 분리)

- ★ 클리어
- ★★ 점수 목표(`star2`) 이상 — 매치 100점, 빠른 연속 매치 콤보 보너스
- ★★★ 위 조건 + 되돌리기·폭발 도구를 쓰지 않고 클리어

## 구조

```
games/runebreak/
  index.html            화면 마크업
  styles.css            모바일 세로(390×844) 우선 스타일
  data/relics.json      유물 9종 정의(색·문양)
  data/stages.json      20개 스테이지 데이터 (좌표·레이어·봉인·도구·별점 목표)
  js/relics.js          유물/문양 캔버스 드로잉
  js/audio.js           Web Audio 효과음 (무음 토글 존중)
  js/store.js           IndexedDB 저장 + localStorage 폴백
  js/rules.js           순수 규칙(레이어 가림, 3매칭, 봉인, 얼음, 폭발)
  js/solver.js          힌트용 백트래킹 솔버 (브라우저)
  js/engine.js          단일 상태 머신 컨트롤러
  js/ui.js              화면·연출·입력
  js/main.js            부트스트랩
  verify_stages.py      20스테이지 클리어 경로 검증기 (배포 전 필수)
  tools/build_stages.py 스테이지 생성기 (생성 즉시 검증, 실패한 판은 버림)
  tools/playtest.py     Playwright 모바일 플레이테스트
```

## 상태 머신

`READY → PLAYING ⇄ MOVING → MATCHING → RESOLVING → PLAYING`, 그리고 `WIN` / `FAIL` / `PAUSED`.
입력은 **PLAYING** 일 때만 받습니다. 그래서 애니메이션 중 연타해도 유물이 복제되거나
보상이 두 번 지급되지 않습니다.

## 저장

```json
{
  "gameId": "runebreak",
  "schemaVersion": 1,
  "currentStage": 3,
  "unlockedStage": 4,
  "stageStars": { "1": 3, "2": 2 },
  "bestScores": { "1": 1450 },
  "coins": 96,
  "settings": { "sound": true },
  "lastSavedAt": "2026-12-11T08:00:00.000Z"
}
```

- 원본: IndexedDB `runebreak` › `save` › `progress`
- 폴백/설정/포털 배지: localStorage `rb.save.v1`, `rb.settings.v1`, `rb.quick.v1`
- 로그인 없음. 기록은 그 브라우저에만 남습니다.

## 검증

```bash
# 1) 20개 스테이지 모두 클리어 가능한가 (배포 전 필수)
python3 verify_stages.py

# 2) 스테이지 다시 만들기 (생성 즉시 검증)
python3 tools/build_stages.py

# 3) 실제 브라우저 플레이테스트 (390×844)
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
  python3 tools/playtest.py
```

`verify_stages.py` 는 레이어 가림·7칸 슬롯·3매칭·무지개·폭발·열쇠/봉인·얼음을 모두
시뮬레이션하고, 각 스테이지의 해답 경로(수 순서)까지 출력합니다.

스테이지 수치를 손으로 고칠 때는 **반드시** `verify_stages.py` 를 다시 돌려
20/20 이 나오는지 확인하세요. 풀 수 없는 판은 배포하지 않습니다.

## 규칙을 바꿀 때

`rules.js`(본체), `solver.js`(힌트), `verify_stages.py`(검증) 는 같은 규칙을 각자 구현합니다.
규칙을 바꾸면 세 곳을 함께 고치고, 위 검증 3가지를 모두 통과시켜야 합니다.

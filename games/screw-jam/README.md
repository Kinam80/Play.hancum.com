# 🔩 나사 풀기 퍼즐 (Screw Jam) — 4모드 400스테이지

겹쳐 놓은 반투명 아크릴 판을 색깔 나사로 고정한 판을, 나사를 하나씩 뽑아
떨어뜨리는 퍼즐입니다.

- 주소: <https://play.hancum.com/games/screw-jam/>
- 화면: 모바일 세로 390×844 기준 (320·360·430·1280 폭에서도 가로 넘침 없음)

## 규칙

| 요소 | 값 |
|------|----|
| 열린 상자 | 2개 (한 상자 3칸) |
| 임시 구멍 | 5칸 |
| 스테이지 | **4모드 × 100 = 400판** (쉬움·노멀·하드·헬) |
| 나사 | 18 ~ 75개 |
| 되돌리기 | 판마다 3번 |

1. 가려지지 않은 나사를 톡 누르면 **지금 열린 상자 중 같은 색**으로 날아가 꽂힙니다.
2. 맞는 상자가 없으면 **아래 임시 구멍**으로 내려갑니다.
3. 상자가 3칸 차면 닫히고 **다음 색 상자가 열립니다.** 그때 임시 구멍에 있던
   같은 색 나사는 **저절로 상자로 올라갑니다.**
4. 한 판을 잡고 있던 나사가 **모두 빠지면 그 판이 아래로 스르르 떨어져** 화면 밖으로
   사라지고, 가려져 있던 아래층 판과 나사가 드러납니다.
5. 임시 구멍이 꽉 찼는데 열린 상자에 넣을 나사가 하나도 없으면 **실패** — 되돌리거나
   다시 시작합니다.

## 난이도 (모드마다 100스테이지)

`notes/play-hancum-difficulty-template.md` 의 네 단계 계단을 이 게임의 축
(나사 수 · 판 수 · 겹친 층 · 색 수 · 처음부터 가려진 비율 · 흐름 임시 구멍)으로 옮겼습니다.

| 모드 | 나사 | 판 | 층 | 색 | 처음 가려짐 | 흐름 임시 |
|------|------|----|----|----|-------------|-----------|
| 🟢 쉬움 1–100 | 18 → 27 | 3 → 5 | 3 → 4 | 3 → 5 | 11 → 33% | 1 → 2 |
| 🟡 노멀 1–100 | 30 → 45 | 5 → 7 | 4 → 5 | 5 → 7 | 17 → 44% | 3 → 4 |
| 🟠 하드 1–100 | 45 → 57 | 7 → 9 | 5 → 6 | 6 → 8 | 22 → 50% | 4 → 5 |
| 🔴 헬 1–100 | 57 → 75 | 9 → 11 | 6 → 7 | 7 → 8 | 32 → 52% | 4 → 5 |

- **모드마다 1스테이지는 처음부터 열려 있습니다.** 그다음은 그 모드에서 앞 스테이지를
  깨면 하나씩 열립니다(룬브레이크·화살표 퍼즐과 같은 방식).
- **흐름 임시**는 '위층 판부터 차례로 벗겨 내는' 자연스러운 차례로 풀 때 임시 구멍을
  몇 칸까지 쓰는지입니다. 이 값이 모드의 난이도 손잡이입니다 — 쉬움은 1~2칸,
  헬은 4~5칸(임시 구멍 5칸을 거의 다)을 쓰므로 아무렇게나 누르면 곧 막힙니다.
- 되돌리기는 네 모드 모두 3번, 목숨·시간 제한은 없습니다.
- 판 모양: 네모 판(2×2 ~ 6×3), 동그라미, L자, 십자, U자, T자.

## 스테이지 만들기

`tools/bake-stages.py` 가 미리 빚어 모드별 파일로 넣습니다(실행 중 생성 없음).

```
games/screw-jam/js/stages-easy.js     쉬움 1~100  (약 57KB)
games/screw-jam/js/stages-normal.js   노멀 1~100  (약 78KB)
games/screw-jam/js/stages-hard.js     하드 1~100  (약 98KB)
games/screw-jam/js/stages-hell.js     헬   1~100  (약 117KB)
```

- 화면은 그 모드를 처음 열 때 그 파일 하나만 받습니다(쉬움은 첫 화면에서 바로).
  그래서 400판이어도 처음 뜨는 무게는 예전 8판과 비슷합니다.
- 판 하나는 이렇게 빚습니다.
  1. 목표(나사 수·판 수·층·색·가림)에 맞는 **판 구성**을 고른다.
  2. 판을 아래층부터 놓는다. 위층 판은 아래층 나사를 덮도록 자리를 잡고,
     판들이 흩어지지 않게(감싸는 사각형의 44% 이상을 판이 덮게) 고른다.
  3. 색을 나눠 준다 — '위층부터 푸는 차례'에 3개씩 같은 색을 붙이고(그 색이 상자 순서),
     몇 쌍을 맞바꿔 임시 구멍을 쓰게 만든다. 맞바꾸는 횟수를 난이도로 쓴다.
  4. 그 차례를 실제로 눌러 끝까지 가는지(`flow_play`) 확인한 판만 저장한다.
- 빚은 판은 `tools/.bake-cache/<모드>.json` 에 쌓입니다. 나눠 돌려도 이어서 쌓이고,
  `--assemble` 로 js 파일만 다시 쓸 수 있습니다.

```bash
cd games/screw-jam
python3 tools/bake-stages.py easy                 # 한 모드
python3 tools/bake-stages.py hell 1 20            # 한 구간
python3 tools/bake-stages.py --jobs=4             # 네 모드 (코어 수만큼 나눠서)
python3 tools/bake-stages.py --assemble           # 빚어 둔 판으로 js 파일만 다시 쓰기
```

## 검사

```bash
cd games/screw-jam
python3 tools/verify-stages.py             # 400/400 — 구조·정답·새로 풀기·나사 수 증가
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
  python3 tools/qa_local.py                # 390×844 실제 탭 (저장소 뿌리에서 http 서버)
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
  python3 tools/qa_live.py                 # 라이브 주소에서 같은 검사 (?notrack=1)
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
  python3 tools/qa_sheet.py                # 모드별 판을 한 장에 모아 보기
# 검사 스크린샷(qa-shots/, qa-live/)은 .gitignore 로 저장소에 올리지 않습니다.
```

2026-12-15 기준 400판 모두 `structural_check` 통과, 저장된 정답 차례 다시 풀기 통과,
저장된 정답에 기대지 않고 **처음부터 다시 푼 솔버**(`sj_rules.solve_fast`, 필요하면
`solve`)도 400판 전부 통과했습니다. 모드 안에서 나사 수는 줄지 않습니다.

## 파일

```
games/screw-jam/
  index.html            화면 뼈대 (← 전체 게임 · 모드 단추 · 친구에게 초대)
  styles.css            모바일 세로 우선 스타일
  js/stages-<모드>.js   미리 빚은 100판 (도구가 만든 파일 — 손으로 고치지 않음)
  js/audio.js           WebAudio 효과음 (드릴·톡·토둑·쿵·아르페지오)
  js/app.js             규칙·그리기·연출·모드 진행
  tools/sj_rules.py     규칙 + 솔버 (파이썬) — 게임과 같은 규칙
  tools/bake-stages.py  판 빚기 → 검사 → js/stages-<모드>.js
  tools/verify-stages.py 400판 다시 검사 (구조·정답·새로 풀기·증가)
  tools/qa_local.py     390×844 실제 탭 검사 + 스크린샷 (qa-shots/)
  tools/qa_live.py      라이브(play.hancum.com) 실제 탭 검사 (qa-live/)
  tools/qa_sheet.py     모드별 판을 한 장에 모아 보기 (검토용)
```

## 저장

- `localStorage` 의 `sj.save.v2` — 모드별로 `{unlocked, current, cleared}` 를 담습니다.
  모드마다 1스테이지는 열려 있고, 깬 스테이지의 다음이 열립니다. 마지막에 보던
  모드·스테이지로 돌아옵니다.
- 예전 8판 저장(`sj.save.v1`)은 판 배치가 완전히 달라 이어 쓰지 않고, 키만 그대로 둡니다.

## 포털

대문 카드(`games.js`), `invite.js`, `sitemap.xml`, `visits.js`(`game-screw-jam`),
게임 페이지의 OG 태그까지 연결되어 있습니다.

# 🔩 나사 풀기 퍼즐 (Screw Jam) — 예시(프로토타입)

겹쳐 놓인 반투명 아크릴 판을 색깔 나사로 고정한 판을, 나사를 하나씩 뽑아
떨어뜨리는 퍼즐입니다. 볼보라님이 "예시를 보고 고르겠다"고 하셔서 **포털 대문·
`sitemap.xml`·`visits.js` 에는 아직 넣지 않았습니다.** 주소로만 열립니다.

- 주소: <https://play.hancum.com/games/screw-jam/>
- 화면: 모바일 세로 390×844 기준 (320·360·430·1280 폭에서도 가로 넘침 없음)

## 규칙

| 요소 | 값 |
|------|----|
| 열린 상자 | 2개 (한 상자 3칸) |
| 임시 구멍 | 5칸 |
| 스테이지 | 8판 (쉬움 2 · 보통 3 · 어려움 3) |
| 나사 | 12 ~ 33개 |
| 되돌리기 | 판마다 3번 |

1. 가려지지 않은 나사를 톡 누르면 **지금 열린 상자 중 같은 색**으로 날아가 꽂힙니다.
2. 맞는 상자가 없으면 **아래 임시 구멍**으로 내려갑니다.
3. 상자가 3칸 차면 닫히고 **다음 색 상자가 열립니다.** 그때 임시 구멍에 있던
   같은 색 나사는 **저절로 상자로 올라갑니다.**
4. 한 판을 잡고 있던 나사가 **모두 빠지면 그 판이 아래로 스르르 떨어져** 화면 밖으로
   사라지고, 가려져 있던 아래층 판과 나사가 드러납니다.
5. 임시 구멍이 꽉 찼는데 열린 상자에 넣을 나사가 하나도 없으면 **실패** — 되돌리거나
   다시 시작합니다.

## 스테이지

`tools/bake-stages.py` 가 미리 빚어 `js/stages.js` 에 넣습니다(실행 중 생성 없음).
8판 모두 `sj_rules.solve()` 로 **처음부터 다시 풀어** 클리어 가능함을 확인했고,
화면 검사(`tools/qa_local.py`)가 정답 차례를 **실제 탭**으로 눌러 클리어 카드까지
가는 것을 확인합니다.

| # | 이름 | 난이도 | 나사 | 판 | 층 | 가려진 나사 |
|---|------|--------|------|----|----|-------------|
| 1 | 첫 나사 | 쉬움 | 12 | 2 | 1 | 0 |
| 2 | 두 겹 | 쉬움 | 15 | 2 | 2 | 2 |
| 3 | 긴 판 | 보통 | 18 | 3 | 2 | 4 |
| 4 | 동그라미 판 | 보통 | 18 | 3 | 2 | 4 |
| 5 | 세 겹 | 보통 | 21 | 3 | 3 | 4 |
| 6 | L자 판 | 어려움 | 21 | 3 | 2 | 4 |
| 7 | 겹겹 | 어려움 | 30 | 4 | 3 | 6 |
| 8 | 마지막 판 | 어려움 | 33 | 4 | 3 | 7 |

## 파일

```
games/screw-jam/
  index.html          화면 뼈대 (좌측 상단 ← 전체 게임, 우측 상단 친구에게 초대)
  styles.css          모바일 세로 우선 스타일
  js/stages.js        미리 빚은 8판 (도구가 만든 파일 — 손으로 고치지 않음)
  js/audio.js         WebAudio 효과음 (드릴·톡·토둑·쿵·아르페지오)
  js/app.js           규칙·그리기·연출
  tools/sj_rules.py   규칙 + 솔버 (파이썬) — 게임과 같은 규칙
  tools/bake-stages.py  판 빚기 → 검사 → js/stages.js
  tools/verify-stages.py 빚은 판 다시 검사 (구조·정답·새로 풀기·막힘 판정)
  tools/qa_local.py   390×844 실제 탭 검사 + 스크린샷 (qa-shots/)
  tools/qa_live.py    라이브(play.hancum.com) 실제 탭 검사 (qa-live/)
  tools/qa_sheet.py   8판을 한 장에 모아 보기 (검토용)
```

## 다시 빚기

```bash
cd games/screw-jam
python3 tools/bake-stages.py       # 스테이지 다시 빚고 검사 → js/stages.js
python3 tools/verify-stages.py     # 빚은 판 독립 검사
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
  python3 tools/qa_local.py        # 브라우저 실제 탭 검사 (저장소 뿌리에서 http 서버)
LD_LIBRARY_PATH=/workspace/.libs/root/usr/lib/x86_64-linux-gnu \
  python3 tools/qa_live.py         # 라이브 주소에서 같은 검사
# 검사 스크린샷(qa-shots/, qa-live/)은 .gitignore 로 저장소에 올리지 않습니다.
```

판 구성은 `tools/bake-stages.py` 의 `STAGE_SPECS`(층과 판 크기)에서 바꿉니다.
자리는 자동으로 잡고(위층 판이 아래층 나사를 덮도록), 색은 '위층부터 푸는 차례'에
3개씩 붙인 뒤 몇 쌍을 맞바꿔 임시 구멍을 쓰게 만듭니다.

## 포털에 넣을 때 (아직 안 함)

이 게임을 고르시면 다음 네 곳을 함께 손봐야 합니다.

1. `Play.hancum.com/index.html` — 히어로·설명 문구와 버전 배지
2. `Play.hancum.com/games.js` — `GAMES` 목록에 `screw-jam` 추가
3. `Play.hancum.com/sitemap.xml` — 게임 URL 추가
4. `Play.hancum.com/visits.js` — 키(`game-screw-jam`) 만들고 페이지에 스크립트 추가
   (`/create/play-hancum/game-screw-jam?initializer=0` 먼저)
5. `index.html` 의 `<meta name="robots" content="noindex,follow">` 를 지웁니다 —
   지금은 포털에 올리기 전이라 검색에 잡히지 않게 두었습니다.

`invite.js` 에는 초대 문구 한 줄(`screw-jam`)만 넣어 두었습니다(공유하면 이 게임
주소가 나갑니다).

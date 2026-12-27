# ♟️ 체스 (/games/chess/) — 샘플 체험판

따뜻한 원목 체스판 위에서 AI와 두거나 한 폰으로 번갈아 두는 **정통 체스**입니다.
`/games/chess/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 아직 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 판·말·그림자는 캔버스 벡터(Path2D)와 그라디언트, 소리는 Web Audio 합성음
- 유료 이미지 생성 도구 **0회**

## 모드

| 모드 | 내용 |
|------|------|
| 🤖 AI 대전 · 쉬움 | 합법수 중 가벼운 기물 평가 + 큰 무작위성 (입문) |
| 🤖 AI 대전 · 보통 | 알파-베타 **깊이 2** + 위치 테이블 + 잡기 퀴에센스 |
| 🤖 AI 대전 · 어려움 | 알파-베타 **깊이 3** + 잡기 퀴에센스(깊이 4) · 1.5초 상한 |
| 👥 둘이 하기 | 한 폰으로 흰색·검은색 번갈아 |

AI 대전에서는 플레이어가 **흰색(선수)** 입니다.

## 규칙 (js/engine.js — 표준 8×8 체스)

- 모든 말 행마(폰·나이트·비숍·룩·퀸·킹)
- **캐슬링** 킹사이드/퀸사이드 — 사이 비어 있음 · 킹이 체크 아님 · 지나가는 칸 공격받지 않음 · 권리 상실(킹/룩 이동, 룩 잡힘)까지 정확
- **앙파상** — 두 칸 전진 직후 한 수 동안만, 지나간 폰 제거
- **프로모션** — 마지막 줄 도달 시 Q/R/B/N 선택 창(언더프로모션 포함), 잡으면서 승급도 지원
- **체크 / 체크메이트 / 스테일메이트**
- **기물 부족 무승부**(K vs K, K+B vs K, K+N vs K, 같은 색 칸 비숍만 남은 경우) · **50수 규칙**
- 단위 검증: **perft(초기 20/400/8902 · Kiwipete 48/2039/97862)** 일치

## 화면 · 편의 기능

- 선택한 말의 **합법수 표시** — 이동은 점, 잡기는 빨간 고리
- **직전 수 하이라이트**(노란 칸), **체크** 시 킹 칸 붉은 빛 + 상태바 경고
- **무르기**(AI 대전은 내 수+AI 수 2수, 둘이 하기는 1수), **새 판**, **모드 선택**, **음소거**(`localStorage` `cb.chess.mute.v1`)
- **잡힌 기물 아이콘**(벡터 미니어처)과 **점수 차**(+1, +3 …)
- 대국 결과 모달(승리/패배/무승부 · 사유 · 총 수) + `다시 하기` · `모드 선택` · **`전체 게임` 홈 링크**
- 소리: 말 선택 톡 · 이동/잡기 나무 소리 · 캐슬링 두 번 · 체크 알림 · 승급 차임 · 승/패/무승부 징글 (Web Audio 합성)

## 모바일 · 다크 모드

- 390×844에서 **스크롤 0 · 가로 넘침 0** (홈·플레이·결과 모달)
- 캔버스는 `devicePixelRatio`(최대 3)에 맞춰 그려 고해상도
- **다크 모드 3중 방어**: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색. 판·말은 캔버스 픽셀이라 삼성 인터넷 강제 다크에서도 반전되지 않음
- `hancum-track.js` 연결

## 파일

```
games/chess/
  index.html            화면 골격 (타이틀·플레이·승급 창·결과 모달)
  styles.css            원목 테마 · 다크 방어 · 390×844 스크롤 0
  js/engine.js          규칙 엔진(순수 함수) + AI (window.ChessEngine)
  js/game.js            캔버스 판/벡터 말/소리/터치/UI (QA 훅 window.__chess)
  tools/test_rules.py   규칙 단위 테스트 (55개)
  tools/qa_local.py     390×844 Playwright QA (로컬/라이브, 51개)
  README.md
```

## 검증 방법

```bash
python3 games/chess/tools/test_rules.py            # 규칙 단위 테스트: 55/55 PASS
python3 games/chess/tools/qa_local.py local        # 로컬 QA (http://127.0.0.1:8981)
python3 games/chess/tools/qa_local.py live         # 라이브 QA (https://play.hancum.com/games/chess/)
```

스크린샷: `/workspace/work/classic_board_games_shots/` (`chess_home.png`, `chess_play.png`, `chess_castle.png`, `chess_result.png`, `chess_dark_*.png` …)

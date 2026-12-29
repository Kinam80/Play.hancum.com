# 🎮 2048 (/games/game-2048/) — 샘플 체험판

따뜻한 크림·아이보리 바탕에 입체감 있는 라운드 타일을 밀고 합치는 **2048**입니다.
`/games/game-2048/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 아직 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 전부 HTML/CSS/문자 + Web Audio 합성음
- 유료 이미지 생성 도구 **0회**

## 모드 4종

| 모드 | 판 | 목표 | 되돌리기 | 내용 |
|------|----|------|----------|------|
| 🎮 클래식 4×4 | 4×4 | 2048 | 3회 | 기본 모드 |
| 📅 오늘의 도전 | 4×4 | 2048 | 불가 | **KST 날짜 시드** — 같은 날 모두 같은 시작 판·같은 순서, 일일 최고 기록 저장 |
| ⚡ 3×3 스피드 | 3×3 | 512 | 불가 | 작고 빠른 판 |
| 🧱 5×5 빅보드 | 5×5 | 4096 | 3회 | 넓은 판 |

## 핵심 기능

- **핵심 불변식** — 한 번의 이동에서 합쳐진 타일은 같은 이동에서 다시 합쳐지지 않습니다 (`[2,2,2,2] → [4,4,0,0]`, `[2,2,4,0] → [4,4,0,0]`, `[8,0,0,0]` 금지)
- 유효하게 움직였을 때만 빈 칸에 `2`(90%) 또는 `4`(10%) 타일 1개 생성
- 목표 타일 달성 → **승리 오버레이**(계속 도전 / 기록 복사 / 새 게임), sticky `won` 으로 계속 플레이
- 패배: 빈 칸 0 && 상하좌우 인접 동일 타일 0 → 게임 오버 오버레이(이모지 보드 · 점수 공유 복사)
- **조작**: 모바일 스와이프(`touch-action: none`, 24px 임계값) · PC 방향키/WASD · `U` 되돌리기 · `R` 새 게임 · `M` 소리
- **손맛**: 타일 슬라이드(`transform` 110ms) · 새 타일 pop-in · 합치기 pulse · `+N` 플로팅 점수 · 미세 햅틱(`navigator.vibrate`)
- 숫자가 커질수록 파스텔 → 골드 → 딥코랄 그라데이션으로 변하고 자릿수에 맞춰 글자 크기 자동 조절
- 진행 중 판 자동 저장/복원(`ph.g2048.save.v1`) · 모드별 최고 기록(`ph.g2048.best.v1`) · 오늘의 도전 일일 기록(`ph.g2048.daily.v1`)
- **소리** — Web Audio 합성음(이동·합치기(타일 값별 피치)·되돌리기·승리·게임 오버), 음소거 토글(`ph.g2048.set.v1`)

## 규칙 엔진 (js/engine.js — window.Engine2048)

- `slideLine` / `slideLineDetailed` — 한 줄 슬라이드·병합(전이 `from→to` 와 병합 목록 포함)
- `moveBoard(board, n, dir)` — left / right / up / down
- `canMove` · `maxTile` · `hasWon` · `spawn`(빈 칸만, 2 90% / 4 10%)
- `createGame({mode, seed, date})` · `applyMove(game, dir)` · `undo(game)` · `serialize` / `deserialize`
- `kstDateStr` · `dailySeed` · `nextRand`(상태 저장형 mulberry32) · `shareText` · `fmt`

## 모바일 · 다크 모드

- 390×844에서 **스크롤 0 · 가로 넘침 0** (홈·플레이·오버레이), 1280×800 데스크톱에서도 동일
- **다크 모드 3중 방어**: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색
- `hancum-track.js` 연결 · `visits.js`(`data-game="2048"`) · 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`)

## 파일

```
games/game-2048/
  index.html            화면 골격 (타이틀·플레이·승리/게임오버/규칙 오버레이·토스트)
  styles.css            크림·아이보리 타일 테마 · 다크 방어 · 390×844
  js/engine.js          규칙 엔진(순수 함수 + 게임 상태) — window.Engine2048
  js/game.js            화면·스와이프·키보드·애니메이션·저장·소리·QA 훅(window.__g2048)
  tools/test_engine.py  엔진 단위 테스트 (52개)
  tools/qa_local.py     390×844·1280×800 Playwright QA (126개, 로컬/라이브)
  README.md
```

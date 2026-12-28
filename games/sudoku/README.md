# 🧩 스도쿠 (/games/sudoku/) — 샘플 체험판

따뜻한 크림 종이와 우드·세이지 보더 위에서 즐기는 **정통 스도쿠**입니다.
`/games/sudoku/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 아직 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 전부 HTML/CSS/문자 + Web Audio 합성음
- 유료 이미지 생성 도구 **0회**
- 퍼즐 생성기는 **유일해 100% 보장** (비트마스크 MRV 백트래킹 + 칸 제거 + 해 개수 검증)

## 모드 · 난이도

| 모드 | 힌트 수 | 내용 |
|------|---------|------|
| 📅 오늘의 스도쿠 | 34~36 | **KST 날짜 시드** — 매일 자정(한국 시간)에 새 문제, 같은 날은 누구나 같은 판 |
| 🌱 쉬움 | 42~44 | 입문 · 가볍게 |
| ☕ 보통 | 34~36 | 한가롭게 |
| 🔥 어려움 | 28~30 | 집중 |
| 👑 전문가 | 24~26 | 최고 난도 |

## 핵심 기능

- **✏️ 메모(연필) 모드** — 칸 안 3×3 후보 숫자 표시. 숫자를 확정 입력하면 같은 행·열·3×3의 후보가 **자동으로 지워짐**. 메모 다시 탭하면 취소.
- **✓ 실수 체크**(기본 ON) — 틀린 숫자는 **부드러운 코랄 레드 + 밑줄**로 표시하고 실수 횟수를 셉니다.
  - 홈의 **실수 3번 제한** 스위치를 켜면 실수 3번에 한 판 끝(도전형), 끄면 **편안형**(무제한, 기록만).
  - 실수 체크를 끄면 오답 표시·실수 기록을 멈춥니다(툴바에서 토글).
- **↩ 되돌리기**(값 + 메모 전체 복원, 최대 200단계) · **⌫ 지우기**
- **💡 힌트** — 판당 3회, 선택 칸(또는 후보가 가장 적은 빈칸)에 정답을 채우고 **한 줄 이유**를 토스트로 설명 (`가로·세로·3×3에 없는 숫자는 5 하나뿐이에요` 등)
- **숫자 패드 1~9** — 남은 개수 배지(9 − 판에 놓인 개수), 9개를 다 채우면 `완료 ✓`
- **선택 칸 + 행·열·박스 20칸 강조 · 같은 숫자 전체 강조 · 3×3 굵은 경계**
- **타이머 · `localStorage` 자동 저장/이어하기 · 난이도별 최고 기록**
- **결과 모달** — 시간·실수·힌트·최고 기록(신기록 표시) + **📋 도전장 공유**(클립보드 복사) · 새 판 · 모드 선택 · 전체 게임
- **소리** — Web Audio 합성음(탭·입력·메모·오답·지우기·되돌리기·힌트·완성·실패), 음소거 토글(`cb.sudoku.mute.v1`)
- 키보드 지원: 1~9 입력 · 방향키 이동 · Backspace 지우기 · N 메모 · Z 되돌리기 · H 힌트

## 규칙 엔진 (js/engine.js — window.SudokuEngine)

- `generateSolved(rand)` — 무작위 MRV 백트래킹 완성판(노드 예산 15,000 + 재시작으로 최악 시간 보장)
- `countSolutions(grid, limit, out, nodeLimit)` — 비트마스크 MRV 해 개수 세기(2개 이상이면 즉시 중단)
- `generatePuzzle(difficulty, seed)` — 완성판에서 칸을 하나씩 제거, **예산(30,000노드) 안에 유일해가 증명된 칸만 제거** → 유일해 100% · 힌트 수 범위 보장
- `kstDateStr()` / `dailySeed(dateStr)` — KST 날짜 시드(UTC 15:00 = KST 자정에 날짜 변경)
- `candidateMask` · `conflictsAt` · `allConflicts` · `remainingCounts` · `isComplete` · `hintReason` · `pickHintCell`

## 모바일 · 다크 모드

- 390×844에서 **스크롤 0 · 가로 넘침 0** (홈·플레이·결과 모달), 판은 `min(100vw−24px, 100dvh−252px)`로 화면에 맞춤 (390 폭에서 366px, 칸 약 40px)
- **다크 모드 3중 방어**: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색
- `hancum-track.js` 연결 · 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`)

## 파일

```
games/sudoku/
  index.html            화면 골격 (타이틀·플레이·결과 모달·토스트)
  styles.css            크림 종이 테마 · 3×3 굵은 경계 · 다크 방어 · 390×844
  js/engine.js          규칙 엔진(순수 함수) — window.SudokuEngine
  js/game.js            화면·입력·메모·힌트·저장·소리·QA 훅(window.__sudoku)
  tools/test_engine.py  엔진 단위 테스트 (36개)
  tools/qa_local.py     390×844 Playwright QA (115개, 로컬/라이브)
  README.md
```

## 검증 방법

```bash
python3 games/sudoku/tools/test_engine.py            # 엔진 단위 테스트 (난이도별 25판=100판 + 스트레스 100판)
python3 games/sudoku/tools/qa_local.py               # 로컬 390×844 QA
python3 games/sudoku/tools/qa_local.py live          # 라이브 QA (https://play.hancum.com/games/sudoku/)
```

## 저장 키 (localStorage)

`cb.sudoku.save.v1`(진행 중인 판) · `cb.sudoku.best.v1`(난이도별 최고 기록) · `cb.sudoku.mute.v1` · `cb.sudoku.settings.v1`(`mistakeLimit`)

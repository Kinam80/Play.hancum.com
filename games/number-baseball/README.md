# ⚾ 숫자 야구 (/games/number-baseball/) — 샘플 체험판

0~9 중복 없는 비밀 숫자를 **스트라이크(S)·볼(B)** 힌트만으로 추리하는 두뇌 게임입니다.
`/games/number-baseball/` 폴더 안에서만 완결되는 **단독 샘플**이며, 대문(`index.html`·`games.js`·`portal.js`·`sitemap.xml`)에는 등록하지 않았습니다(`noindex, nofollow` · `샘플 체험판` 알약).

- 이미지·오디오 파일 **0장** — 전부 HTML/CSS/문자 + Web Audio 합성음
- 유료 이미지 생성 도구 **0회**
- 웹 조사 근거: `dangundad.co.kr`, `jhnsoft.co.kr`, `game.winteri.co.kr` (숫자 야구 공통 규칙 = 0~9 중복 없는 숫자, S/B/OUT 판정, 기회 제한)

## 4가지 모드

| 모드 | 자리 | 기회 | 내용 |
|---|---:|---:|---|
| ⚾ 3자리 | 3 | 9회 | 0~9 중복 없음 · 9회 안에 정답 |
| 🎯 4자리 | 4 | 10회 | 4자리 · 10회 안에 정답 |
| 📅 오늘의 숫자 | 4 | 10회 | KST 날짜(`YYYY-MM-DD`) 고정 시드 → **모두에게 같은 4자리** · 하루 한 문제 |
| ⏱️ 타임어택 120초 | 3 | 무제한 | 120초 동안 **판마다 새 숫자** · 맞힌 판 수로 승부 |

- 맨 앞자리 **0도 가능** (012 도 정답이 될 수 있음 · 후보 3자리 720가지 / 4자리 5,040가지)
- 판정: **S** = 숫자와 자리 모두 맞음 · **B** = 숫자는 있으나 자리 틀림 · **OUT** = 넣은 숫자가 하나도 없음
- 별점: 3자리 = 3회 이내 ★★★ · 6회 이내 ★★ · 9회 이내 ★ · 실패 ☆☆☆ / 4자리 = 4회 이내 ★★★ · 7회 이내 ★★ · 10회 이내 ★ / 타임어택 = 6판+ ★★★ · 3판+ ★★ · 1판+ ★

## 핵심 UX

- **숫자 키패드**: 이미 넣은 숫자는 비활성화(`.used` · `aria-disabled`) · ⌫ 로 지우기 · ENTER 로 판정 · PC 키보드(0~9·Backspace·Enter·←→) 지원
- **자리 선택·자리 교체**: 슬롯을 탭해 자리 선택 → 채운 칸을 **짧은 간격으로 두 번 탭**하면 교체 무장(빨간 펄스) → **바꿀 칸을 탭**하면 두 자리가 서로 바뀜 (빈 칸이면 이동)
- **숫자 메모 모드 토글**: 키패드의 `✏️ 숫자 메모` 를 켜면 숫자 키를 탭할 때마다 `? → ○ 가능 → ✕ 제외 → ● 확정 → ?` 순환. 메모는 **완전히 독립** — 입력 슬롯·판정·후보 수에 아무 영향 없음. 끄면 바로 숫자 입력 모드
- **남은 후보 수 자동 표시**: `evaluateGuess` 와 완전히 같은 로직으로 전체 순열에서 걸러 낸 개수(3자리 720 → 4자리 5,040). HUD의 `남은 후보` 칸을 탭하면 표시/숨김 토글(상태 저장)
- **전광판 기록 리스트**: 숫자 타일이 결과 색으로 물듦 — **S = 초록+금 테두리**, **B = 노랑**, **OUT = 회색**. 오른쪽에 `S n` · `B n` · `OUT` 배지, **최근 기록이 맨 위**
- **결과 화면**: 정답 타일 · 시도 횟수 · 남은 기회 · 별점 · 등급 이모지 · **이모지 공유 텍스트 복사**(🟩🟨⬜ 줄 · 오늘의 숫자는 정답 숫자 비공개) · 다시 도전
- **타임어택**: 정답을 맞히면 0.75초 뒤 새 판(기록·메모 초기화) · 마지막 10초 틱 소리 · 탭을 벗어나면 남은 시간 보존 · 종료 시 맞힌 판 수·총 시도·별점 결과
- 기록은 `localStorage`(`ph.nb.v1`) — 모드별 최고 기록·오늘의 숫자 완료·후보 수 토글·음소거 저장

## 화면 · 접근성

- 모바일 **390×844 스크롤 0 · 가로 넘침 0** (기록이 길어지면 기록 영역만 내부 스크롤)
- 강제 다크 모드 3중 방어: `<meta name="color-scheme" content="light only">` + `supported-color-schemes` + CSS `color-scheme: light only !important; forced-color-adjust: none` + `@media (prefers-color-scheme: dark)` 고정 색
- `hancum-track.js` 연결 · `visits.js`(`data-game="number-baseball"`) · 좌측 상단 `전체 게임`(`../../`, 공용 `exit.css`) · `샘플 체험판` 알약

## 규칙 엔진 (js/engine.js — `window.NBEngine`)

- `evaluateGuess(secret, guess)` → `{ strikes, balls, outs, out }` · `classifyDigit(secret, guess, i)` → `'s' | 'b' | 'o'` · `validateGuess(guess, digits)`
- `allCandidates(digits)` (3→720 · 4→5040, 메모이즈) · `filterCandidates` · `remainingCandidates(history, digits)` · `countCandidates(history, digits)`
- `randomSecret(digits, randInt)` — crypto 거부 샘플링 + Fisher-Yates · `seedFromString` · `mulberry32` · `seededInt`
- `kstDateStr(nowMs)` · `dailySecret(dateStr, digits)` — KST 날짜 시드 고정 4자리 · `newSecret(modeKey, opts)`
- `starsFor` · `titleFor` · `starText` · `shareEmojiRow` · `buildShareText` · `fmtClock` · `MODES`

## 파일

```
games/number-baseball/
  index.html            화면 골격 (타이틀·플레이·결과 모달·토스트)
  styles.css            야구장 그린 + 크림 전광판 · 390×844 · 다크 방어
  js/engine.js          규칙 엔진 — window.NBEngine
  js/game.js            입력·자리 교체·메모·후보 수·타이머·사운드·결과 (QA 훅 window.__nb)
  tools/test_engine.py  엔진 단위 테스트 (55개)
  tools/qa_local.py     390×844·1280×800·다크 Playwright QA (115개, 로컬/라이브)
  README.md
```

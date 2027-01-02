# 문방구 뽑기방 (`/games/ppopgi/`)

1990년대 동네 문방구 앞 인형뽑기 기계. **동전 5개 · 진열장 5칸** — 유리를 좌우로 끌어 집게를 상품 위에 맞추고 `[집기]`, 잡히면 세 번의 박자(0.28 · 0.66 · 1.04초)에 맞춰 `[꽉!]`.

- 경로: `https://play.hancum.com/games/ppopgi/` · 390×844 세로 · Canvas 2D 의존성 0 · WebAudio 합성음(음원 0) · 로그인 없음
- 기획 원본: 권희재(`@kwonhuijae99`) 님 피클 `2027-01-02-1000` — `ppopgi-proposal.md` · `ppopgi-game-spec.json` v1.0 · `summary-5lines.md`

## 규칙 (확정 수치)

| 항목 | 값 |
|---|---|
| 동전 | 5개 (`[집기]` 순간 1개 소모, 헛집기 포함) · 5개 소진 또는 상품 0 → 결과 |
| 상품 5종 | 구슬 한 줌 10점 r20 cy608 slip 0.36 · 딱지 봉지 20점 r22 cy606 slip 0.38 · 지우개 30점 r24 cy604 slip 0.40 · 봉제 곰인형 40점 r28 cy600 slip 0.42 · 태엽 로봇 50점 r32 cy596 slip 0.44 · 만점 150 |
| 진열 | `cursor=92`부터 왼쪽 → 오른쪽 `cx=cursor+r`, `cy=628−r`, 간격 7 (`Σ2r 252+28=280=372−92`) · `layoutOrder = Fisher–Yates(mulberry32(seed^0x51ED270B))` |
| 잡음 | `noise[i] = round4(0.85 + 0.30·mulberry32(seed^0x9E3779B9))` i=0..4 — i번째 동전(시도)에 적용 |
| 조준 | 드래그(절대 위치) · `clawX = clamp(pointer.x, 52, 352)` · 최대 640px/s 추적 · `[집기]` 누른 순간 x 고정 · ◀▶(누르면 60px/s · 짧게 2px) · ←→ |
| 잡기 | 닫힘 0.22초 끝 t=0. `dx = x_lock − cx` · `|dx| > r` 헛집기 · `q = 1 − |dx|/r` |
| 운반 | 하강 520px/s → 닫힘 0.22 → 상승 500 `TL=(cy−204)/500` → 출구 240px/s `TT=|x_lock−52|/240` → `T=TL+TT` (1.058~2.058초) → 낙하 0.35 |
| 그립 | `grip(t) = clamp(min(1, g0 − J − slip×noise×t + Σ tap), 0, 1)` · `J_LIFT 0.08(t=0)` · `J_TRAVEL 0.06(t=TL)` · `t∈[0,T)`에서 ≤0 → 미끄러짐 |
| 박자 | 0.28/0.66/1.04초 · `Δ≤0.09` PERFECT +0.08 · `Δ≤0.18` GOOD +0.04 · 그 밖 무시(박자 소모 안 함) · `bt < T−0.02`만 유효 |
| 힘센 집게 | 3연속 실패(missStreak≥3) → 다음 시도 slip 0 · 충격 0 → `|dx|<r`면 성공(1회용, 결과 무관 missStreak=0) |
| 점수 | 뽑은 상품 합 0~150 · 등급은 뽑은 개수 0~5: 구경만 했다 / 뽑기 새내기 / 문방구 단골 / 뽑기 달인 / 인형뽑기 고수 / 인형뽑기 신동 |
| 모드 | ① 한 판(`m=b`, 무작위 32bit 시드) ② 오늘의 뽑기방(`m=d`, KST 날짜 시드 `YYYYMMDD` — 모두 같은 진열·잡음) |
| 고정 스텝 | `dt=min(realDt,0.05)` → 1/120초 스텝 최대 6 · 카운트다운 3·2·1·뽑아!(0.55/0.55/0.55/0.35 · 다시 0.45) |

- **오늘(2027-01-02)의 기계:** 씨앗 `20270102` → `[robot, ttakji, eraser, marbles, plush]` · 로봇(124,596) · 딱지(185,606) · 지우개(238,604) · 구슬(289,608) · 곰(344,600) · 잡음 `[0.9096, 0.8592, 1.0387, 1.0855, 1.0184]`.
- 씨앗 `731204915` → `[marbles, plush, eraser, ttakji, robot]` · 잡음 `[1.0963, 0.8759, 1.0947, 0.967, 1.0736]`.

## 파일 구조

```
/games/ppopgi/
  index.html        # 홈 · 플레이 · 결과 3화면 + 도전장 모달 (DOM id 65개 — 기획서 §16.4와 동일)
  style.css         # 390×844 · 강제 다크 3중 방어 · reduced-motion
  js/storage.js     # PpopgiStorage — hancum.ppopgi.v1.* (try/catch → 메모리 대체)
  js/audio.js       # PpopgiAudio — WebAudio 합성 14종 (coin·motor·clack·grab·whiff·beatPerfect·beatGood·beatMiss·slip·drop·success·strong·result·ui)
  js/game.js        # PpopgiEngine — 상수·시드·진열·캐리·박자·점수·등급·successWindow·simulateCarry
  js/share.js       # PpopgiShare — URL 파싱/생성·공유 문구·결과 카드 PNG 1080×1350
  js/main.js        # 부트·상태 머신·Canvas 렌더·DOM UI·입력·공유/도전장
  assets/icon.svg   # 48×48 집게+곰인형 아이콘
  assets/og-ppopgi.png  # 1200×630 OG (tools/make_og.py로 생성)
  tools/test_engine.py  # 단위 테스트 (Playwright + 로컬 http)
  tools/qa_local.py     # 로컬/라이브 Playwright QA + 스크린샷
  tools/make_og.py      # OG 이미지 생성 (PIL)
```

- 공용 로드(사이트 루트): `../../exit.css` · `../../ranking.css` · `../../visits.js?v=20261225d`(data-game=`ppopgi`) · `../../ranking.js?v=20270101r1`(data-game=`ppopgi`) · `https://api.hancum.com/static/hancum-track.js`
- 랭킹 연동: 결과 순간(`score>0`) `PlayRanking.result('ppopgi', score, { before: document.querySelector('#screenResult .res-rank') })` — 실패해도 로컬 기록으로 정상 동작.
- 저장 키: `hancum.ppopgi.v1.` + `best.b` / `best.d` / `rank.b` / `rank.d` / `settings` / `stats` / sessionStorage `incoming`.

## 공유 · 도전장

- URL: `https://play.hancum.com/games/ppopgi/?v=1&m=<b|d>&s=<seed>&t=<점수 0~150>&p=<개수 0~5>&n=<이름>` — **n이 마지막**(채팅앱이 이름에서 링크를 끊어도 점수는 남음).
- `v=1`만 유효, 모르는 `m`은 `b`, 범위 밖·형식 위반 파라미터는 그 항목만 무시, 이름은 `^[가-힣A-Za-z0-9_ ]{0,8}$`가 아니면 통째로 버림. 화면에는 `textContent`만 사용.
- 수신: `t` 있으면 `sessionStorage`에 1회 저장 → 홈 배너 `찬드 님의 뽑기 130점 — 뽑아보기` · HUD `목표 130점` · 결과 비교 배너 · 역도전 링크. 같은 시드로 같은 진열·잡음을 겪는다.
- 결과 카드: Canvas 1080×1350 → PNG (`ppopgi-{점수}jeom.png`) · 공유 문구 한 줄 `뽑기 {점수}점 · {개수}/5개` · 공유 버튼은 항상 그 모드의 최고 기록을 보낸다.

## 광고 슬롯 (빈 자리 예약 · CLS 0)

- `#ad-home-bottom` (홈 하단 320×50) · `#ad-result-bottom` (결과: `홈으로` 아래 28px, 전환 1.2초 동안 비움).
- 플레이 중 광고 0 · HUD 위 광고 0 · 버튼과 24px 이상 이격 · 라벨 `광고` · 슬롯은 `min-height`로 자리를 미리 잡음.

## 검증

```
python3 games/ppopgi/tools/test_engine.py        # 단위 112/112 PASS
python3 games/ppopgi/tools/qa_local.py           # 로컬 QA (http://127.0.0.1:8994/games/ppopgi/)
python3 games/ppopgi/tools/qa_local.py live      # 라이브 QA (https://play.hancum.com/games/ppopgi/)
```

- QA 훅 `window.__ppopgi`: `info() · fastForward(sec) · startMode(mode) · retry() · goHome() · setClaw(x) · grab() · tap() · drawCardToDataURL(data)` (읽기 + 테스트용 시간 건너뛰기).
- 단위 검증 항목: 상수 17종 · 상품 5종 · 등급 6단계/경계 · 시드 20270102/731204915 진열·잡음·위치 · 7개 씨앗 진열 불변식 · 씨앗 1~599 → 120가지 순서 · KST 날짜 시드 · TL/TT/T · 성공 창(오늘 배치·좌우 끝·최악·GOOD 3) · 캐리 시뮬 · 박자 경계(±0.09/±0.18, T−0.02) · 한 판 흐름(성공·헛집기·슬립·힘센 집게·동전 소진) · 만점 150 · URL 파싱/변조 · 공유 문구 · 카드 PNG · 저장소 · 시크릿 모드 메모리 대체 · 효과음 14종 · DOM id 65개.
- **실서버 랭킹 POST는 미검증** — QA에서는 `api.hancum.com`·방문 카운터를 목으로 가로챈다. 더미 POST 0건.

## 상표 메모 (법률 자문 아님 · 2027-01-02 KIPRIS 직접 조회)

- `TN=[문방구 뽑기방]` 국내·해외 **0건**.
- `TN=[뽑기방]` 국내 7건: 단독 `뽑기방`(28·35·41류)은 모두 거절(독점권 없음) · `용호뽑기방`(41류 출원) · `뽑기방킹덤`(09·38류 등록, 주식회사 나인투랩스) · `못된 강아지 온가족 인형뽑기방`(07류).
- `TN=[뽑기]` 143건 중 09류 생존 등록 게임명: `인형뽑기타이쿤`·`뽑기방킹덤`(나인투랩스), `운빨뽑기`(111퍼센트), `뽑기마켓(P)`(비지엠소프트). `뽑기방킹덤`은 2021~2025년 서비스된 모바일 인형뽑기 매장 경영 시뮬 게임의 등록 상표로, `문방구`라는 앞단 차별 요소·호칭·관념·장르가 달라 **중대한 충돌 아님**으로 판단해 정식 오픈 진행(사용자 필요 시 명칭 변경 검토 가능).
- 그래픽·코드·소리·문구는 신규 작성. 외부 이미지·폰트·음원·SDK·기존 게임 에셋 0. 실제 현금·환전·경품 교환을 연상시키는 문구 없음(동전·점수는 게임 속 가상).

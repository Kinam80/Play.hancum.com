# 맞고 효과음 출처 (모두 CC0 · 퍼블릭 도메인)

`matgo/sounds/`의 MP3는 아래 무료 공개(CC0 1.0) 효과음 팩에서 필요한 대목만 잘라내고, 피크를 맞추고(-1 dBFS),
카드 소리와 나무탁자 소리를 살짝 섞어 44.1 kHz 모노 MP3(112 kbps)로 바꾼 것입니다. 원본의 라이선스는 **CC0**
(퍼블릭 도메인 기증)이라 출처 표기는 의무가 아니지만, 어디서 왔는지 남겨 둡니다.

- **Kenney — Casino Audio (1.1)** · CC0 1.0 · https://kenney.nl/assets/casino-audio
  (라이선스 원문: `casino/License.txt` — "License (Creative Commons Zero, CC0) … You may use these assets in personal and commercial projects.")
- **Kenney — Impact Sounds** · CC0 1.0 · https://kenney.nl/assets/impact-sounds
- **Kenney — Music Jingles** · CC0 1.0 · https://kenney.nl/assets/music-jingles

## 파일 대조표

| 결과 파일 (matgo/sounds/) | 원본 | 쓰는 곳 | 가공 |
|---|---|---|---|
| `slap1.mp3` | Casino Audio `card-place-1.ogg` + Impact Sounds `impactWood_light_000.ogg` | 손패·바닥에 패 내려치기 **"탁!"** | 카드 놓는 순간만 잘라내고 나무 톡 소리를 낮게 섞음 |
| `slap2.mp3` | Casino Audio `card-place-2.ogg` + `impactWood_light_002.ogg` | "탁!" 변형 2 | 위와 같음 |
| `slap3.mp3` | Casino Audio `card-place-4.ogg` + `impactWood_medium_001.ogg` | "탁!" 변형 3 | 위와 같음 |
| `draw1.mp3` | Casino Audio `card-slide-1.ogg` | 더미에서 뒤집어 나오기 **"착!"** | 카드가 휙 넘어가는 순간만 잘라냄 |
| `draw2.mp3` | Casino Audio `card-slide-4.ogg` | "착!" 변형 2 | 위와 같음 |
| `draw3.mp3` | Casino Audio `card-slide-5.ogg` | "착!" 변형 3 | 위와 같음 |
| `sweep1.mp3` | Casino Audio `card-shove-1.ogg` | 먹은 패 쓸어 담기 **"쓰윽"** | 쓸기 시작부터 잘라냄 |
| `sweep2.mp3` | Casino Audio `card-shove-4.ogg` | "쓰윽" 변형 2 | 위와 같음 |
| `fan.mp3` | Casino Audio `card-fan-1.ogg` | 폭탄 퍼뜨리기·흔들기 | 그대로 |
| `shuffle.mp3` | Casino Audio `card-shuffle.ogg` | 새 판 섞기 | 앞부분 1.8초 |
| `buck.mp3` | Impact Sounds `impactWood_heavy_000.ogg` + Casino Audio `card-place-1.ogg` | 뻑(3장 깔림) | 나무 쿵 소리에 카드 소리를 겹침 |
| `bomb.mp3` | Music Jingles `jingles_HIT12.ogg` + Impact Sounds `impactWood_heavy_000.ogg` | 폭탄 터뜨리기 | 징글에 나무 쿵 소리를 겹침 |
| `go.mp3` | Music Jingles `jingles_HIT10.ogg` | **고!** | 그대로 |
| `stop.mp3` | Music Jingles `jingles_STEEL11.ogg` | **스톱!** | 그대로 |
| `win.mp3` | Music Jingles `jingles_STEEL01.ogg` | 승리 팡파르 | 그대로 |
| `lose.mp3` | Music Jingles `jingles_PIZZI02.ogg` | 패배 | 그대로 |
| `special.mp3` | Music Jingles `jingles_HIT07.ogg` | 쪽·따닥·뻑 먹기 | 그대로 |
| `bonus.mp3` | Music Jingles `jingles_HIT00.ogg` | 보너스 패 | 그대로 |
| `prompt.mp3` | Music Jingles `jingles_HIT14.ogg` | 고/스톱 선택 카드 열림 | 그대로 |

가공 스크립트: 작업 당시 `scratch-matgo-v3/make_sounds.py` (원본 팩을 받아 위 표대로 처리).

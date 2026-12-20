# 맞고 효과음·배경음악 출처 (모두 CC0 · 퍼블릭 도메인)

`matgo/sounds/`의 MP3는 아래 무료 공개(CC0 1.0) 녹음·연주 음원(효과음 팩·징글 팩·배경음악)에서
필요한 대목만 잘라내고, 이음매를 다듬고, 피크를 맞추고(-1 dBFS), 44.1 kHz 모노 MP3(112 kbps)로 바꾼 것입니다.
원본의 라이선스는 모두 **CC0** (퍼블릭 도메인 기증)이라 출처 표기는 의무가 아니지만, 어디서 왔는지 남겨 둡니다.
새 소리는 전자 합성(신디사이저)으로 만들지 않고 모두 공개 CC0 음원 파일에서 가져왔습니다.

## 원본 음원

- **Kenney — Casino Audio (1.1)** · CC0 1.0 · https://kenney.nl/assets/casino-audio
  (라이선스 원문: `casino/License.txt` — "License (Creative Commons Zero, CC0) … You may use these assets in personal and commercial projects.")
- **Kenney — Impact Sounds** · CC0 1.0 · https://kenney.nl/assets/impact-sounds
- **Kenney — Music Jingles (85 Short music jingles)** · CC0 1.0 · https://kenney.nl/assets/music-jingles
  (내려받은 곳: OpenGameArt 미러 `jingleSounds_Kenney.zip` · https://opengameart.org/content/85-short-music-jingles)
- **Fupi — Win Jingle** · CC0 1.0 · https://opengameart.org/content/win-jingle
  (`winjingle.zip` 안의 `WinGrandPiano.wav`, 44.1 kHz 24-bit 스테레오 · 작곡·연주 샘플: Fupi)
- **Rafael Krux — Ukulele Song** · CC0 1.0 · FreePD (public domain) · https://freepd.cn/music/track/ukulele-song
  (원 사이트 freepd.com은 2025년에 문을 닫아, 원 라이선스 CC0 1.0 공개 음원을 그대로 받을 수 있는 FreePD 미러에서 내려받음.
  원 설명: "Upbeat, cheerful and positive track featuring ukulele and light percussion. Suitable as background for advertising or happy moments!" · 2:19 · 44.1 kHz 스테레오 320 kbps)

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
| `go.mp3` | Music Jingles `jingles_STEEL10.ogg` (스틸드럼 상승 3음 D–E–F#–G) | **고!** | 2026-12-20 교체: 끝 70 ms 페이드아웃, 피크 -1 dBFS로 정규화. 앱에서 재생 볼륨 0.62 (예전 `jingles_HIT10.ogg`, 볼륨 1.0 → 날카롭고 시끄럽던 소리 완화) |
| `stop.mp3` | Music Jingles `jingles_STEEL11.ogg` | **스톱!** | 그대로 |
| `win.mp3` | Win Jingle `WinGrandPiano.wav` (따뜻한 그랜드피아노 상승 팡파르) | 승리 | 2026-12-20 교체: 0~2.55초만 잘라내고 끝 0.30초 페이드아웃, 피크 -1 dBFS. 앱 재생 볼륨 0.92 (예전 `jingles_STEEL01.ogg`) |
| `lose.mp3` | Music Jingles `jingles_PIZZA14.ogg` (부드러운 피치카토 하강 5음 G#–F#–E–D–C) | 패배 | 2026-12-20 교체: 끝 60 ms 페이드아웃, 피크 -1 dBFS. 앱 재생 볼륨 0.55 (예전 `jingles_PIZZA02.ogg`, 볼륨 0.95 → 거슬리지 않게 정리) |
| `bgm.mp3` | Rafael Krux `Ukulele Song` (FreePD, CC0) | 판 진행 중 배경음악 (**BGM**) | 2026-12-20 추가: 29.70~72.38초(42.68초 = 16마디)를 잘라 50 ms 등파워 크로스페이드로 끊김 없이 반복(루프)되게 편집, 모노·피크 -1 dBFS. 앱 재생 볼륨 0.24 (탁·착 효과음을 가리지 않게 은은하게) |
| `special.mp3` | Music Jingles `jingles_HIT07.ogg` | 쪽·따닥·뻑 먹기 | 그대로 |
| `bonus.mp3` | Music Jingles `jingles_HIT00.ogg` | 보너스 패 | 그대로 |
| `prompt.mp3` | Music Jingles `jingles_HIT14.ogg` | 고/스톱 선택 카드 열림 | 그대로 |

## 2026-12-20 개선 메모

- **BGM**: `bgm.mp3`는 판이 진행되는 동안(내 차례·상대 차례·고/스톱 선택)에만 루프로 재생하고, 판이 끝나거나
  홈으로 돌아가거나 소리를 끄면 부드럽게 멈춥니다. 음소거 토글(홈 `🔊` 버튼·설정 스위치·게임 상단 `🔊`)과 연동됩니다.
- **고!**: 예전 `jingles_HIT10.ogg`는 스펙트럼 무게중심이 약 2.2 kHz로 높고 RMS가 커서 날카롭게 들렸습니다.
  새 `jingles_STEEL10.ogg`는 무게중심 약 1 kHz의 스틸드럼 상승 3음이고, 재생 볼륨도 1.0 → 0.62로 낮췄습니다.
- **승리/패배**: 승리는 따뜻한 그랜드피아노 징글(Fupi, CC0)로 바꾸고, 패배는 하강하는 피치카토 5음
  (`jingles_PIZZA14.ogg`)으로 바꿔 볼륨을 낮췄습니다. (원 표의 `jingles_PIZZI02.ogg` 표기는 팩 안 실제 이름
  `jingles_PIZZA02.ogg`의 오타였습니다.)
- 가공 스크립트: 작업 당시 `work-matgo-sound/make_sounds.py` (원본 파일을 받아 위 표대로 처리).
  이전 버전 가공 스크립트: `scratch-matgo-v3/make_sounds.py`.

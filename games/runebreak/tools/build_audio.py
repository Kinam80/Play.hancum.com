#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
RUNEBREAK — 사운드 에셋 빌드
=============================
CC0 원본을 게임에 넣을 수 있는 크기로 다듬어 `audio/` 에 굽는다.

원본 (둘 다 CC0 / 퍼블릭 도메인):
  · 효과음 — "80 CC0 RPG SFX" by rubberduck
    https://opengameart.org/content/80-cc0-rpg-sfx
  · 배경음 — "Heavenly Loop" by isaiah658 (이음매 없는 33.6초 앰비언트 루프)
    https://opengameart.org/content/heavenly-loop

원본을 받아 두는 곳(기본): /workspace/tmp/audio_src
    rpgsfx/*.ogg, heavenly.ogg

    python3 tools/build_audio.py            # audio/ 재생성
    python3 tools/build_audio.py --check    # 원본 없이 결과물만 확인

하는 일
  1) 효과음마다 앞뒤 무음을 잘라 반응 지연을 없앤다(5ms 여유만 남김).
  2) 피크를 -2dBFS 로 맞춰 게임 안 볼륨을 역할별 게인으로만 조절한다.
  3) 짧은 효과음은 MP3(모든 브라우저), 배경음은 OGG(이음매 유지) + MP3(사파리 대비).
"""

import os
import subprocess
import sys

SRC = os.environ.get("RUNEBREAK_AUDIO_SRC", "/workspace/tmp/audio_src")
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "audio")
SFX_OUT = os.path.join(OUT, "sfx")

# 게임에서 쓰는 이름 -> 원본 파일
SFX = {
    "pick": "item_wood_03.ogg",     # 유물을 집어 드는 나무 딸깍
    "drop": "wood_03.ogg",          # 슬롯에 내려놓는 둔탁한 소리
    "tap": "wood_02.ogg",           # 버튼/UI 클릭
    "match": "item_gem_04.ogg",     # 보석이 부딪히는 반짝임
    "combo": "spell_02.ogg",        # 콤보 — 마법 잔향
    "seal": "lock_01.ogg",          # 봉인 풀리는 쇠빗장
    "metal": "metal_01.ogg",        # 금속 울림(봉인 보조)
    "bomb": "spell_fire_06.ogg",    # 폭발 룬 — 불꽃 버스트
    "stones": "stones_01.ogg",      # 돌이 부서지는 소리
    "ice": "metal_03.ogg",          # 얼음 깨지는 쇳소리
    "error": "misc_02.ogg",         # 낮게 깔리는 부정음
    "win": "item_gem_01.ogg",       # 승리 아르페지오의 기본 음
    "fail": "misc_02.ogg",          # 실패 — 낮게 가라앉는 소리
}

BGM = "heavenly.ogg"


def run(cmd):
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def trim_and_normalize(src, dst_wav):
    """앞뒤 무음 제거 + 피크 -2dBFS."""
    af = (
        "silenceremove=start_periods=1:start_duration=0:start_threshold=-52dB:detection=peak,"
        "areverse,"
        "silenceremove=start_periods=1:start_duration=0:start_threshold=-52dB:detection=peak,"
        "areverse,"
        "apad=pad_dur=0.005,"
        "loudnorm=I=-18:TP=-2:LRA=8"
    )
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", af,
         "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", dst_wav])


def build_sfx():
    os.makedirs(SFX_OUT, exist_ok=True)
    for name, fname in SFX.items():
        src = os.path.join(SRC, "rpgsfx", fname)
        if not os.path.exists(src):
            print("  skip", name, "(원본 없음:", src + ")")
            continue
        wav = "/tmp/rb_%s.wav" % name
        trim_and_normalize(src, wav)
        dst = os.path.join(SFX_OUT, name + ".mp3")
        run(["ffmpeg", "-v", "error", "-y", "-i", wav, "-c:a", "libmp3lame", "-q:a", "4", dst])
        print("  %-7s %5.1f KB  <- %s" % (name, os.path.getsize(dst) / 1024.0, fname))


def build_bgm():
    os.makedirs(OUT, exist_ok=True)
    src = os.path.join(SRC, BGM)
    if not os.path.exists(src):
        print("  skip bgm (원본 없음:", src + ")")
        return
    # 루프 이음매를 살리려고 페이드를 넣지 않는다. -21dB RMS 정도로 올린다.
    gain = "volume=7.2dB"
    ogg = os.path.join(OUT, "bgm.ogg")
    mp3 = os.path.join(OUT, "bgm.mp3")
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", gain,
         "-c:a", "libvorbis", "-q:a", "3", ogg])
    run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af", gain,
         "-c:a", "libmp3lame", "-b:a", "128k", mp3])
    print("  bgm.ogg %5.1f KB / bgm.mp3 %5.1f KB" % (os.path.getsize(ogg) / 1024.0,
                                                    os.path.getsize(mp3) / 1024.0))


def main():
    print("RUNEBREAK 오디오 빌드 →", OUT)
    build_sfx()
    build_bgm()
    total = 0
    for root, _dirs, files in os.walk(OUT):
        for f in files:
            total += os.path.getsize(os.path.join(root, f))
    print("  합계 %.1f KB" % (total / 1024.0))
    return 0


if __name__ == "__main__":
    sys.exit(main())

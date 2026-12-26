#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
404번 막차 v5 — 실제 시내/저상버스 문 에어 바람소리 2종 합성 (유료 도구 0건)
  sfx_door_open.mp3  : 문 열림 — 첫 금속 래치 '찰칵!' + 압축공기 밸브 방출 '치이익—'(1.8~5.5kHz 스윕)
                        + 접이식 도어 레일 슬라이드 + 끝단 고무 완충 '툭'
  sfx_door_close.mp3 : 문 닫힘 — 에어 실린더 가압 '치익—' + 도어 모터/레일 슬라이드
                        + T_THUMP(1.05s)에 무거운 고무패킹 '철컥/쿵!' 밀착음 (게임 doorClosing dur와 1:1 스케줄)
  DSP: numpy(시드 고정) 로 레이어 합성 → WAV → ffmpeg(libmp3lame, 128kbps, 44.1kHz mono) 인코딩
"""
import os, subprocess, sys, wave
import numpy as np

SR = 44100
HERE = os.path.dirname(os.path.abspath(__file__))
OUTDIR = sys.argv[1] if len(sys.argv) > 1 else HERE

def t_axis(dur):
    return np.arange(int(round(SR * dur))) / SR

def tS(n):
    return np.arange(n) / SR

def white(n, rng):
    return rng.uniform(-1.0, 1.0, int(n))

def pink(n, rng):
    """Voss-ish pink noise via simple one-pole mix (충분히 자연스러운 저중역)."""
    w = white(n, rng)
    out = np.empty(n)
    b0 = b1 = b2 = 0.0
    for i in range(int(n)):
        x = w[i]
        b0 = 0.99765 * b0 + x * 0.0990460
        b1 = 0.96300 * b1 + x * 0.2965164
        b2 = 0.57000 * b2 + x * 1.0526913
        out[i] = b0 + b1 + b2 + x * 0.1848
    return out / (np.max(np.abs(out)) + 1e-9)

def svf_bp(x, fc, q):
    """Chamberlin state-variable band-pass. fc: array(Hz) or scalar; q: scalar or array."""
    n = len(x)
    f = 2.0 * np.sin(np.pi * np.asarray(fc) / SR) if np.ndim(fc) else np.full(n, 2.0 * np.sin(np.pi * fc / SR))
    f = np.minimum(f, 1.6)
    damp = 1.0 / np.asarray(q) if np.ndim(q) else np.full(n, 1.0 / q)
    low = band = high = 0.0
    out = np.empty(n)
    for i in range(n):
        low += f[i] * band
        high = x[i] - low - damp[i] * band
        band += f[i] * high
        out[i] = band
    return out

def svf_lp(x, fc, q=0.7):
    n = len(x)
    f = 2.0 * np.sin(np.pi * np.asarray(fc) / SR) if np.ndim(fc) else np.full(n, 2.0 * np.sin(np.pi * fc / SR))
    f = np.minimum(f, 1.6)
    damp = 1.0 / np.asarray(q) if np.ndim(q) else np.full(n, 1.0 / q)
    low = band = 0.0
    out = np.empty(n)
    for i in range(n):
        low += f[i] * band
        high = x[i] - low - damp[i] * band
        band += f[i] * high
        out[i] = low
    return out

def hp1(x, fc):
    """간단 1차 하이패스 (DC/저역 제거)."""
    a = np.exp(-2.0 * np.pi * fc / SR)
    y = np.empty_like(x)
    prev_x = 0.0
    prev_y = 0.0
    for i in range(len(x)):
        prev_y = a * (prev_y + x[i] - prev_x)
        prev_x = x[i]
        y[i] = prev_y
    return y

def env_ad(n, attack, decay_tau):
    """attack(s) 상승 → 지수 decay. n 샘플 길이."""
    t = np.arange(n) / SR
    e = np.where(t < attack, t / max(attack, 1e-4), np.exp(-(t - attack) / max(decay_tau, 1e-4)))
    return e

def env_asr(n, t0, t1, t2, a=0.02, r=0.08):
    """t0~t2 사이 유지, a 페이드인, r 페이드아웃."""
    t = np.arange(n) / SR
    e = np.zeros(n)
    up = (t >= t0) & (t < t0 + a)
    e[up] = (t[up] - t0) / a
    hold = (t >= t0 + a) & (t <= t1)
    e[hold] = 1.0
    down = (t > t1) & (t <= t2)
    e[down] = np.maximum(0.0, 1.0 - (t[down] - t1) / max(r, 1e-4))
    return e

def sweep(n, f0, f1, curve='exp'):
    t = np.arange(n) / n
    if curve == 'exp':
        return f0 * (f1 / f0) ** t
    return f0 + (f1 - f0) * t

def sine_sweep(n, f0, f1, phase=0.0):
    f = sweep(n, f0, f1)
    ph = 2.0 * np.pi * np.cumsum(f) / SR + phase
    return np.sin(ph)

def sine_env(n, f0, f1, attack, tau):
    return sine_sweep(n, f0, f1) * env_ad(n, attack, tau)

def add(buf, at, sig, gain=1.0):
    i0 = int(round(at * SR))
    i1 = min(len(buf), i0 + len(sig))
    if i1 <= i0:
        return
    buf[i0:i1] += sig[: i1 - i0] * gain

def finish(x, peak=0.92, fade_out=0.09, fade_in=0.004, soft=True):
    x = np.asarray(x, dtype=np.float64)
    # DC 제거 + 부드러운 페이드
    x = x - np.mean(x)
    ni = int(fade_in * SR)
    no = int(fade_out * SR)
    if ni > 0:
        x[:ni] *= np.linspace(0.0, 1.0, ni) ** 1.5
    if no > 0:
        x[-no:] *= np.linspace(1.0, 0.0, no) ** 1.6
    if soft:
        # 아주 약한 새추레이션 — 아날로그 공기 질감 (왜곡 최소)
        x = np.tanh(x / (np.max(np.abs(x)) + 1e-9) * 1.15) / np.tanh(1.15)
    x = x / (np.max(np.abs(x)) + 1e-9) * peak
    return x

# =====================================================================
# 문 열림 (door open) — 약 1.35초
#   0.00  금속 래치 '찰칵!'
#   0.02~0.62 압축공기 밸브 방출 '치이익—' (밴드패스 5.5k → 1.9k 스윕)
#   0.08~0.95 접이식 도어 레일 슬라이드 (모터 웅— + 롤러 덜컹 + 레일 마찰)
#   0.96  끝단 고무 완충 '툭'
# =====================================================================
def make_door_open():
    rng = np.random.default_rng(40401)
    DUR = 1.35
    n = int(round(DUR * SR))
    mix = np.zeros(n)

    # --- 1) 첫 금속 래치 '찰칵!' (t=0.000) ---
    k = int(0.09 * SR)
    clack = svf_bp(white(k, rng), 2750, 1.6) * env_ad(k, 0.0015, 0.020) * 0.62
    clack += svf_bp(white(k, rng), 4300, 2.2) * env_ad(k, 0.001, 0.009) * 0.28
    clack += sine_env(k, 160, 72, 0.002, 0.024) * 0.42
    clack += (np.sin(2 * np.pi * 3180 * tS(k)) + 0.5 * np.sin(2 * np.pi * 4760 * tS(k))) * env_ad(k, 0.0008, 0.018) * 0.10
    add(mix, 0.000, clack)

    # --- 2) 압축공기 방출 '치이익—' (0.02~0.62) ---
    k = int(0.80 * SR)
    tt = tS(k)
    fc = sweep(k, 5600, 1900)                       # 5.5k → 1.9k 하강 스윕
    body = svf_bp(white(k, rng), fc, 3.4)
    body *= env_ad(k, 0.012, 0.15) * 0.62
    # 좁은 공명 성분 — '치이익' 의 음색(휘슬)
    fc2 = sweep(k, 4900, 1750)
    whistle = svf_bp(white(k, rng), fc2, 7.5) * env_ad(k, 0.010, 0.105) * 0.36
    whistle += sine_sweep(k, 3150, 1550) * env_ad(k, 0.008, 0.075) * 0.035
    # 시작 순간 '치-' 터지는 스파이크
    spit = svf_bp(white(int(0.09 * SR), rng), 5200, 2.0) * env_ad(int(0.09 * SR), 0.002, 0.022) * 0.34
    add(mix, 0.018, body); add(mix, 0.020, whistle); add(mix, 0.020, spit)

    # --- 3) 에어 실린더 저역 '푸—' (공기 빠지는 몸통) ---
    k = int(0.55 * SR)
    airlow = svf_lp(white(k, rng), sweep(k, 420, 220), 0.8) * env_ad(k, 0.03, 0.17) * 0.30
    add(mix, 0.025, airlow)

    # --- 4) 접이식 도어 모터 + 레일 슬라이드 (0.08~0.95) ---
    k = int(0.95 * SR)
    tt = tS(k)
    env = env_asr(k, 0.06, 0.74, 0.92, a=0.09, r=0.16)
    # 모터 웅— (톱니 84→62Hz 저역)
    mf = sweep(k, 84, 62)
    ph = 2 * np.pi * np.cumsum(mf) / SR
    saw = 2.0 * ((ph / (2 * np.pi)) % 1.0) - 1.0
    saw = svf_lp(saw, 250, 1.0)
    trem = 1.0 + 0.16 * np.sin(2 * np.pi * 27 * tt)
    add(mix, 0.075, saw * trem * env * 0.19)
    # 고무 롤러 덜컹 (26Hz 진동 진폭변조)
    roll = svf_bp(white(k, rng), sweep(k, 700, 430), 1.5) * env
    roll *= 0.62 + 0.38 * np.sin(2 * np.pi * 26 * tt + 0.6)
    add(mix, 0.085, roll * 0.27)
    # 레일 금속 마찰 (0.18~0.78)
    k2 = int(0.75 * SR)
    rail = svf_bp(white(k2, rng), sweep(k2, 1900, 1150), 2.6) * env_asr(k2, 0.10, 0.52, 0.72, a=0.10, r=0.18) * 0.16
    add(mix, 0.16, rail)
    # 짧은 금속 미끄러짐 '끼-익'
    k3 = int(0.13 * SR)
    sq = sine_sweep(k3, 1520, 1160) * env_ad(k3, 0.012, 0.045) * 0.032
    add(mix, 0.48, sq)

    # --- 5) 끝단 고무 완충 '툭' (0.96) ---
    k = int(0.24 * SR)
    stop = sine_env(k, 94, 46, 0.004, 0.062) * 0.52
    stop += svf_lp(white(k, rng), 230, 0.8) * env_ad(k, 0.004, 0.055) * 0.42
    stop += svf_bp(white(k, rng), 880, 2.0) * env_ad(k, 0.002, 0.012) * 0.10
    add(mix, 0.955, stop)

    # --- 6) 마지막 공기 꼬리 (0.90~1.30) ---
    k = int(0.40 * SR)
    tail = svf_bp(white(k, rng), sweep(k, 2600, 2000), 2.4) * env_ad(k, 0.02, 0.14) * 0.14
    add(mix, 0.90, tail)

    return finish(mix, peak=0.90, fade_out=0.10)

# =====================================================================
# 문 닫힘 (door close) — 총 1.55초, THUMP_T = 1.05초에 '철컥/쿵!' 밀착
#   0.00  밸브 '칙' + 에어 실린더 가압 '치익—' (1.9k → 4.3k 상승 스윕, 0~1.03)
#   0.04~1.00 도어 모터/롤러/레일 (무거운 가속)
#   1.05  무거운 고무패킹 '철컥/쿵!' (서브 쿵 + 금속 래치 2단 + 패킹 꺼익)
#   1.07~1.45 여운 (차체 잔진동 + 고무/유리 떨림)
# =====================================================================
THUMP_T = 1.05

def make_door_close():
    rng = np.random.default_rng(40402)
    DUR = 1.55
    n = int(round(DUR * SR))
    mix = np.zeros(n)
    T = THUMP_T

    # --- 0) 밸브 시작 '칙' (t=0.00) ---
    k = int(0.07 * SR)
    valve = svf_bp(white(k, rng), 2500, 1.8) * env_ad(k, 0.0015, 0.014) * 0.42
    valve += sine_env(k, 190, 84, 0.002, 0.020) * 0.30
    add(mix, 0.000, valve)

    # --- 1) 에어 실린더 가압 '치익—' (0~1.03) ---
    k = int(T + 0.02) * 1
    k = int((T + 0.02) * SR)
    tt = tS(k)
    fc = sweep(k, 1900, 4300)                        # 상승 스윕 (가압)
    press = svf_bp(white(k, rng), fc, 3.2)
    press *= env_asr(k, 0.02, T - 0.16, T - 0.01, a=0.05, r=0.14) * 0.30
    press *= 1.0 + 0.10 * np.sin(2 * np.pi * 13 * tt)   # 밸브 미세 맥동
    whistle = svf_bp(white(k, rng), sweep(k, 1650, 3650), 7.0)
    whistle *= env_asr(k, 0.03, T - 0.30, T - 0.06, a=0.07, r=0.20) * 0.17
    whistle += sine_sweep(k, 1500, 2950) * env_asr(k, 0.03, T - 0.32, T - 0.08, a=0.08, r=0.22) * 0.028
    add(mix, 0.008, press); add(mix, 0.010, whistle)

    # --- 2) 도어 모터 + 롤러 + 레일 (0.04~1.02) ---
    k = int((T + 0.02) * SR)
    tt = tS(k)
    env = env_asr(k, 0.04, T - 0.20, T + 0.01, a=0.12, r=0.14)
    mf = sweep(k, 72, 56)                            # 무거운 톤 (열림보다 낮다)
    ph = 2 * np.pi * np.cumsum(mf) / SR
    saw = 2.0 * ((ph / (2 * np.pi)) % 1.0) - 1.0
    saw = svf_lp(saw, 235, 1.0)
    add(mix, 0.03, saw * (1.0 + 0.15 * np.sin(2 * np.pi * 22 * tt)) * env * 0.20)
    roll = svf_bp(white(k, rng), sweep(k, 520, 390), 1.5) * env
    roll *= 0.62 + 0.38 * np.sin(2 * np.pi * 22 * tt + 0.4)
    add(mix, 0.04, roll * 0.25)
    k2 = int(0.95 * SR)
    rail = svf_bp(white(k2, rng), sweep(k2, 1350, 920), 2.6) * env_asr(k2, 0.08, 0.72, 0.93, a=0.12, r=0.14) * 0.11
    add(mix, 0.05, rail)
    # 닫히며 무거워지는 저역 압박 (0.55→T 스웰)
    k3 = int(0.55 * SR)
    tt3 = np.arange(k3) / SR
    swell = svf_lp(white(k3, rng), 175, 0.8) * (0.25 + 0.75 * (tt3 / 0.55) ** 1.7) * 0.26
    swell[-int(0.03 * SR):] *= np.linspace(1, 0, int(0.03 * SR))
    add(mix, T - 0.55, swell)

    # --- 3) 무거운 고무패킹 '철컥/쿵!' (T) ---
    k = int(0.50 * SR)
    thump = sine_env(k, 76, 31, 0.003, 0.115) * 0.98          # 서브 '쿵'
    thump += sine_env(k, 128, 58, 0.002, 0.045) * 0.42
    thump += svf_lp(white(k, rng), 320, 0.7) * env_ad(k, 0.003, 0.09) * 0.62
    thump += svf_lp(white(k, rng), sweep(k, 260, 90), 0.8) * env_ad(k, 0.003, 0.075) * 0.42
    add(mix, T, thump)
    # 금속 래치 '철-컥' 2단 (T, T+0.032)
    k = int(0.06 * SR)
    l1 = svf_bp(white(k, rng), 1750, 1.8) * env_ad(k, 0.0012, 0.016) * 0.52
    l1 += (np.sin(2 * np.pi * 2650 * tS(k)) + 0.4 * np.sin(2 * np.pi * 3980 * tS(k))) * env_ad(k, 0.001, 0.014) * 0.13
    l1 += sine_env(k, 210, 90, 0.001, 0.014) * 0.30
    add(mix, T, l1)
    k = int(0.05 * SR)
    l2 = svf_bp(white(k, rng), 1250, 2.0) * env_ad(k, 0.0012, 0.014) * 0.36
    l2 += sine_env(k, 170, 88, 0.001, 0.012) * 0.22
    add(mix, T + 0.032, l2)
    # 고무 패킹이 눌리는 '꺼익—' (T+0.005~T+0.16)
    k = int(0.20 * SR)
    squelch = svf_bp(white(k, rng), sweep(k, 640, 430), 3.2) * env_ad(k, 0.006, 0.055) * 0.24
    add(mix, T + 0.004, squelch)

    # --- 4) 여운: 차체 잔진동 + 유리/고무 떨림 (T+0.02~T+0.42) ---
    k = int(0.46 * SR)
    tt4 = tS(k)
    settle = sine_sweep(k, 48, 36) * env_ad(k, 0.01, 0.14) * 0.22
    add(mix, T + 0.02, settle)
    rattle = svf_bp(white(k, rng), 2150, 3.6) * env_ad(k, 0.006, 0.075) * 0.085
    rattle *= 0.7 + 0.3 * np.sin(2 * np.pi * 31 * tt4)
    add(mix, T + 0.015, rattle)
    # 남은 공기 빠지는 짧은 꼬리 (T+0.06~T+0.32)
    k = int(0.28 * SR)
    tail = svf_bp(white(k, rng), sweep(k, 3200, 2100), 2.6) * env_ad(k, 0.015, 0.085) * 0.105
    add(mix, T + 0.06, tail)

    return finish(mix, peak=0.96, fade_out=0.10)

def write_wav(path, x):
    pcm = np.clip(x, -1.0, 1.0)
    pcm = (pcm * 32767.0).astype('<i2')
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(pcm.tobytes())

def to_mp3(wav_path, mp3_path, bitrate='128k'):
    cmd = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error', '-i', wav_path,
           '-af', 'highpass=f=28,alimiter=limit=0.97:level=disabled',
           '-c:a', 'libmp3lame', '-b:a', bitrate, '-ar', str(SR), '-ac', '1',
           '-metadata', 'title=404 bus door (ffmpeg layered synth)', mp3_path]
    subprocess.run(cmd, check=True)

def main():
    os.makedirs(OUTDIR, exist_ok=True)
    for name, fn in [('sfx_door_open', make_door_open), ('sfx_door_close', make_door_close)]:
        x = fn()
        wav = os.path.join(OUTDIR, name + '.wav')
        mp3 = os.path.join(OUTDIR, name + '.mp3')
        write_wav(wav, x)
        to_mp3(wav, mp3)
        print('%s: %.3fs peak=%.3f rms=%.4f -> %s (%d bytes)' % (
            name, len(x) / SR, np.max(np.abs(x)), np.sqrt(np.mean(x ** 2)), mp3, os.path.getsize(mp3)))
    print('THUMP_T=%.3f' % THUMP_T)

if __name__ == '__main__':
    main()

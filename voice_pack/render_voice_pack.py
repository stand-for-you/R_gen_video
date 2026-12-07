"""
Scroll Kaos Studio — Full Horror, Mystery, Jumpscare, Scream & Voice Pack Renderer
Renders 76 stereo 48 kHz 16-bit PCM WAV files (+ MP3 conversion in CI) into ./voice/:
  01_background_music/          (7 seamless loopable BGM & teaser/outro themes)
  02_mystery_and_suspense/      (7 mystery stings, anomalies & paranoia cues)
  03_jumpscares_and_shocks/     (7 high-impact jumpscares, slams & shrieks)
  04_risers_and_tension/        (6 tension risers, hush vacuum drop & heartbeats)
  05_ambience_backgrounds/      (5 seamless loopable 20s horror room/weather beds)
  06_horror_sfx_cues/           (14 spatial stereo horror SFX cues & narrative foley)
  07_screaming_sounds/          (14 vocal-tract terror screams, shrieks, gasps & wails)
  08_horror_voices_and_whispers/(16 neural horror voices, ghost whispers & eerie vocals)

Executed in GitHub Actions (stand-for-you/R_gen_video, branch: work).
"""
from __future__ import annotations

import argparse
import json
import os
import subprocess
from pathlib import Path
from typing import Callable, Dict, List, Optional, Tuple

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, iirpeak, istft, lfilter, resample_poly, sosfilt, stft

SR = 48000

_KOKORO = None
_KOKORO_CACHE: Dict[Tuple[str, str, float], np.ndarray] = {}


def _init_kokoro(models_dir: Optional[str]) -> bool:
    global _KOKORO
    if not models_dir:
        return False
    m_path = Path(models_dir)
    onnx_p = m_path / "kokoro-v1.0.onnx"
    voices_p = m_path / "voices-v1.0.bin"
    if not onnx_p.exists() or not voices_p.exists():
        return False
    try:
        from kokoro_onnx import Kokoro
        _KOKORO = Kokoro(str(onnx_p), str(voices_p))
        return True
    except Exception as exc:
        print(f"WARNING: could not initialize Kokoro ({exc}); falling back to espeak-ng/formants")
        _KOKORO = None
        return False


# =====================================================================
# DSP BUILDING BLOCKS (vectorized C-speed numpy + scipy)
# =====================================================================

def _sos(lo: float | None, hi: float | None, order: int = 2):
    nyq = SR * 0.49
    if lo is not None and hi is not None:
        return butter(order, [max(10.0, lo), min(nyq, hi)], btype='bandpass', fs=SR, output='sos')
    if hi is not None:
        return butter(order, min(nyq, hi), btype='lowpass', fs=SR, output='sos')
    return butter(order, max(10.0, lo or 20.0), btype='highpass', fs=SR, output='sos')


def _filt(x: np.ndarray, lo: float | None, hi: float | None, order: int = 2) -> np.ndarray:
    return sosfilt(_sos(lo, hi, order), x).astype(np.float64)


def _norm_stereo(st: np.ndarray, target_peak_db: float = -1.5) -> np.ndarray:
    peak = float(np.max(np.abs(st)))
    if peak < 1e-9:
        return np.zeros_like(st, dtype=np.float32)
    gain = (10.0 ** (target_peak_db / 20.0)) / peak
    return np.clip(st * gain, -0.99, 0.99).astype(np.float32)


def _soft_clip(x: np.ndarray, drive: float = 1.6) -> np.ndarray:
    return np.tanh(x * drive) / np.tanh(drive)


def _make_hall_ir(decay_s: float = 1.6, predelay_ms: float = 18.0, damp_hz: float = 4200.0, seed: int = 101) -> Tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    n_ir = int((decay_s * 2.2 + predelay_ms / 1000.0) * SR)
    pre = int(predelay_ms / 1000.0 * SR)
    tt = np.arange(n_ir) / SR

    ir_l = np.zeros(n_ir, dtype=np.float64)
    ir_r = np.zeros(n_ir, dtype=np.float64)

    # Sparse early reflections
    early_taps_ms = [12, 19, 27, 36, 48, 63, 79]
    for i, ms in enumerate(early_taps_ms):
        idx = int(ms / 1000.0 * SR)
        if idx < n_ir:
            amp = 0.42 * (0.76 ** i)
            if i % 2 == 0:
                ir_l[idx] += amp
                if idx + 140 < n_ir:
                    ir_r[idx + 140] += amp * 0.72
            else:
                ir_r[idx] += amp
                if idx + 170 < n_ir:
                    ir_l[idx + 170] += amp * 0.72

    # Smooth velvet late tail
    tail_len = max(1, n_ir - pre)
    env = np.exp(-np.arange(tail_len) / (SR * decay_s))
    ir_l[pre:] += rng.standard_normal(tail_len) * env * 0.11
    ir_r[pre:] += rng.standard_normal(tail_len) * env * 0.11

    ir_l = _filt(ir_l, 80.0, damp_hz, 2)
    ir_r = _filt(ir_r, 80.0, damp_hz, 2)
    ir_l[0] = 0.0
    ir_r[0] = 0.0
    return ir_l, ir_r


_IR_HALL = _make_hall_ir(decay_s=1.45, predelay_ms=22.0, damp_hz=3800.0, seed=101)
_IR_SMALL = _make_hall_ir(decay_s=0.55, predelay_ms=10.0, damp_hz=5200.0, seed=202)
_IR_CAVERN = _make_hall_ir(decay_s=2.40, predelay_ms=34.0, damp_hz=2800.0, seed=303)


def _reverb(st: np.ndarray, wet: float = 0.35, space: str = 'hall') -> np.ndarray:
    ir_l, ir_r = {'hall': _IR_HALL, 'small': _IR_SMALL, 'cavern': _IR_CAVERN}[space]
    n = st.shape[0]
    wl = fftconvolve(st[:, 0], ir_l, mode='full')[:n]
    wr = fftconvolve(st[:, 1], ir_r, mode='full')[:n]
    wet_st = np.column_stack([wl, wr])
    return (1.0 - wet) * st + wet * wet_st


def _pan_stereo(mono: np.ndarray, pan: float = 0.0) -> np.ndarray:
    # pan in [-1, 1] -> constant-power pan
    ang = (np.clip(pan, -1.0, 1.0) + 1.0) * 0.25 * np.pi
    return np.column_stack([mono * np.cos(ang), mono * np.sin(ang)])


def _loop_seamless(st: np.ndarray, xfade_s: float = 3.0) -> np.ndarray:
    """Wrap end overlap smoothly into beginning so looping produces zero clicks."""
    k = min(st.shape[0] // 4, int(xfade_s * SR))
    if k < 100:
        return st
    body = st[:-k].copy()
    tail = st[-k:]
    w = np.linspace(0.0, 1.0, k)[:, None]
    fade_out = np.sqrt(1.0 - w)
    fade_in = np.sqrt(w)
    body[:k] = body[:k] * fade_in + tail * fade_out
    return body


def _place(buf: np.ndarray, sig: np.ndarray, at_s: float, gain: float = 1.0, pan: float = 0.0):
    a = int(round(at_s * SR))
    if a >= buf.shape[0] or a + (sig.shape[0] if sig.ndim == 2 else len(sig)) <= 0:
        return
    if sig.ndim == 1:
        sig_st = _pan_stereo(sig, pan)
    else:
        sig_st = sig
    s0 = max(0, -a)
    d0 = max(0, a)
    length = min(sig_st.shape[0] - s0, buf.shape[0] - d0)
    if length > 0:
        buf[d0:d0 + length] += sig_st[s0:s0 + length] * gain


def _bell_note(freq: float, dur: float = 3.2, metallic: float = 0.35, detune: float = 0.002) -> np.ndarray:
    m = int(dur * SR)
    tt = np.arange(m) / SR
    attack = np.minimum(1.0, tt / 0.008)
    l_wav = (
        np.sin(2 * np.pi * freq * tt) * np.exp(-tt / (dur * 0.38))
        + 0.42 * np.sin(2 * np.pi * freq * 2.0 * tt) * np.exp(-tt / (dur * 0.24))
        + metallic * np.sin(2 * np.pi * freq * 2.756 * tt) * np.exp(-tt / (dur * 0.14))
        + metallic * 0.45 * np.sin(2 * np.pi * freq * 5.404 * tt) * np.exp(-tt / (dur * 0.07))
    ) * attack
    r_wav = (
        np.sin(2 * np.pi * freq * (1.0 + detune) * tt + 0.4) * np.exp(-tt / (dur * 0.38))
        + 0.42 * np.sin(2 * np.pi * freq * 2.0 * (1.0 - detune) * tt + 0.7) * np.exp(-tt / (dur * 0.24))
        + metallic * np.sin(2 * np.pi * freq * 2.758 * tt) * np.exp(-tt / (dur * 0.14))
        + metallic * 0.45 * np.sin(2 * np.pi * freq * 5.41 * tt) * np.exp(-tt / (dur * 0.07))
    ) * attack
    return np.column_stack([l_wav, r_wav])


def _felt_piano_note(freq: float, dur: float = 3.0) -> np.ndarray:
    """Warm muffled upright/felt piano note for mystery & sad ending tracks."""
    m = int(dur * SR)
    tt = np.arange(m) / SR
    att = np.minimum(1.0, tt / 0.015)
    body = (
        1.00 * np.sin(2 * np.pi * freq * tt) * np.exp(-tt / (dur * 0.48))
        + 0.48 * np.sin(2 * np.pi * freq * 2.001 * tt) * np.exp(-tt / (dur * 0.28))
        + 0.18 * np.sin(2 * np.pi * freq * 3.004 * tt) * np.exp(-tt / (dur * 0.15))
        + 0.07 * np.sin(2 * np.pi * freq * 4.01 * tt) * np.exp(-tt / (dur * 0.08))
    )
    hammer = _filt(np.random.default_rng(int(freq * 10)).standard_normal(m), 180.0, 950.0) * np.exp(-tt / 0.025) * 0.14
    s = _filt((body + hammer) * att, None, 2400.0)
    return _pan_stereo(s, 0.0)


def _music_box_note(freq: float, dur: float = 1.9, wow: float = 0.004) -> np.ndarray:
    m = int(dur * SR)
    tt = np.arange(m) / SR
    drift = 1.0 + wow * np.sin(2 * np.pi * 1.4 * tt + freq)
    phase = 2 * np.pi * np.cumsum(freq * drift) / SR
    att = np.minimum(1.0, tt / 0.0025)
    tink = (
        1.0 * np.sin(phase) * np.exp(-tt / 0.55)
        + 0.38 * np.sin(phase * 2.0) * np.exp(-tt / 0.25)
        + 0.22 * np.sin(phase * 4.18) * np.exp(-tt / 0.06)
    ) * att
    return np.column_stack([tink, tink * 0.95])


def _pad_chord(n: int, freqs: List[float], lfo_hz: float = 0.04, warmth_hz: float = 1600.0) -> np.ndarray:
    t = np.arange(n, dtype=np.float64) / SR
    l = np.zeros(n, dtype=np.float64)
    r = np.zeros(n, dtype=np.float64)
    for i, fq in enumerate(freqs):
        swell = 0.65 + 0.35 * np.sin(2 * np.pi * lfo_hz * t + i * 1.3)
        # Warm analog ensemble detuning
        l += swell * (
            np.sin(2 * np.pi * fq * 0.997 * t)
            + 0.45 * np.sin(2 * np.pi * fq * 2.002 * t)
            + 0.18 * np.sin(2 * np.pi * fq * 3.0 * t)
        ) / len(freqs)
        r += swell * (
            np.sin(2 * np.pi * fq * 1.003 * t + 0.9)
            + 0.45 * np.sin(2 * np.pi * fq * 1.998 * t + 1.4)
            + 0.18 * np.sin(2 * np.pi * fq * 3.003 * t + 0.4)
        ) / len(freqs)
    l = _filt(l, None, warmth_hz)
    r = _filt(r, None, warmth_hz)
    return np.column_stack([l, r])


def _sub_drone(n: int, root_hz: float = 55.0, seed: int = 1) -> np.ndarray:
    t = np.arange(n, dtype=np.float64) / SR
    br = 0.72 + 0.28 * np.sin(2 * np.pi * 0.037 * t + 0.5)
    l = (np.sin(2 * np.pi * root_hz * t) + 0.42 * np.sin(2 * np.pi * root_hz * 1.5 * t) + 0.22 * np.sin(2 * np.pi * root_hz * 2.0 * t)) * br
    r = (np.sin(2 * np.pi * root_hz * 1.0015 * t + 0.4) + 0.42 * np.sin(2 * np.pi * root_hz * 1.4985 * t + 0.8) + 0.22 * np.sin(2 * np.pi * root_hz * 2.002 * t)) * br
    rng = np.random.default_rng(seed)
    air_l = _filt(rng.standard_normal(n), 180.0, 900.0) * 0.08 * br
    air_r = _filt(rng.standard_normal(n), 180.0, 900.0) * 0.08 * br
    return np.column_stack([l + air_l, r + air_r])


def _heart_pulse(freq_start: float = 60.0, decay: float = 0.11) -> np.ndarray:
    m = int(0.45 * SR)
    tt = np.arange(m) / SR
    one = np.sin(2 * np.pi * (freq_start - 26.0 * tt) * tt) * np.exp(-tt / decay) * np.minimum(1.0, tt / 0.008)
    buf = np.zeros(int(0.85 * SR))
    buf[:m] += one
    s2 = int(0.30 * SR)
    buf[s2:s2 + m] += one * 0.58
    return _pan_stereo(_filt(buf, 22.0, 220.0), 0.0)


# =====================================================================
# 01: BACKGROUND MUSIC (Seamless loopable themes ready for story/music.wav)
# =====================================================================

def bgm_scroll_kaos_horror_theme(rng) -> np.ndarray:
    dur = 39.0  # -> 36.0s clean seamless loop after 3s crossfade
    n = int(dur * SR)
    t = np.arange(n) / SR
    bed = _sub_drone(n, 55.0, seed=11) * 0.55
    pad = _pad_chord(n, [110.0, 164.81, 220.0, 261.63, 329.63], lfo_hz=0.028, warmth_hz=1500.0) * 0.48
    wind_l = _filt(rng.standard_normal(n), 240.0, 1300.0) * (0.04 + 0.03 * np.sin(2 * np.pi * 0.055 * t))
    wind_r = _filt(rng.standard_normal(n), 240.0, 1300.0) * (0.04 + 0.03 * np.sin(2 * np.pi * 0.047 * t + 1.4))
    mix = bed + pad + np.column_stack([wind_l, wind_r])

    # Haunted A-minor celesta / bell motif spaced gently so narration stays dominant
    motif = [
        (1.2, 440.0, -0.35), (4.8, 523.25, 0.30), (8.6, 493.88, -0.20),
        (13.0, 392.00, 0.25), (17.2, 440.00, -0.30), (21.5, 659.25, 0.35),
        (25.4, 587.33, -0.25), (29.8, 523.25, 0.20), (33.8, 440.00, 0.0),
    ]
    for at_s, f0, pan in motif:
        _place(mix, _bell_note(f0, 3.4, metallic=0.28), at_s, gain=0.26, pan=pan)

    mix = _reverb(mix, wet=0.40, space='cavern')
    mix = _loop_seamless(mix, 3.0)
    return _norm_stereo(mix, -2.5)


def bgm_mystery_investigation(rng) -> np.ndarray:
    """Signature 'mystery sound' bed: suspended Dorian pluck arpeggios + eerie clockwork + warm felt piano."""
    dur = 39.0
    n = int(dur * SR)
    t = np.arange(n) / SR
    pad = _pad_chord(n, [73.42, 110.0, 146.83, 174.61, 220.0, 246.94], lfo_hz=0.045, warmth_hz=1350.0) * 0.45
    sub = _sub_drone(n, 73.42 * 0.5, seed=21) * 0.38
    mix = sub + pad

    # Hypnotic mystery marimba/pluck ostinato every 0.75s (80 BPM)
    pattern = [293.66, 349.23, 440.00, 329.63, 293.66, 392.00, 440.00, 493.88]
    step = 0.75
    at = 0.375
    idx = 0
    while at < dur - 2.0:
        fq = pattern[idx % len(pattern)]
        m = int(0.9 * SR); tt = np.arange(m) / SR
        pluck = (np.sin(2 * np.pi * fq * tt) * np.exp(-tt / 0.16) + 0.35 * np.sin(2 * np.pi * fq * 2.0 * tt) * np.exp(-tt / 0.07)) * np.minimum(1.0, tt / 0.004)
        pan = 0.45 * np.sin(idx * 0.85)
        _place(mix, pluck, at, gain=0.26, pan=pan)
        # Subtle clockwork tick on alternating beats
        if idx % 2 == 0:
            tk_n = int(0.05 * SR); tk_t = np.arange(tk_n) / SR
            tick = _filt(rng.standard_normal(tk_n), 1800.0, 4600.0) * np.exp(-tk_t / 0.007)
            _place(mix, tick, at, gain=0.09, pan=-pan * 0.6)
        at += step
        idx += 1

    # Deep felt piano mystery bass chords every 6s
    for bar, f_bass in [(0.5, 73.42), (6.5, 87.31), (12.5, 82.41), (18.5, 73.42), (24.5, 65.41), (30.5, 69.30)]:
        _place(mix, _felt_piano_note(f_bass * 2.0, 4.2), bar, gain=0.45, pan=-0.12)

    mix = _reverb(mix, wet=0.38, space='hall')
    mix = _loop_seamless(mix, 3.0)
    return _norm_stereo(mix, -2.5)


def bgm_cursed_music_box_lullaby(rng) -> np.ndarray:
    dur = 39.0
    n = int(dur * SR)
    cold_pad = _pad_chord(n, [65.41, 130.81, 155.56, 196.00, 233.08], lfo_hz=0.032, warmth_hz=1200.0) * 0.42
    wind = np.column_stack([
        _filt(rng.standard_normal(n), 300.0, 1200.0) * 0.035,
        _filt(rng.standard_normal(n), 300.0, 1200.0) * 0.035,
    ])
    mix = cold_pad + wind

    # Creepy minor lullaby phrase (C5, G5, Eb5, D5, C5, Ab4, G4, pause, creepily warped)
    phrase = [
        (0.8, 523.25), (1.7, 783.99), (2.6, 622.25), (3.5, 587.33),
        (4.6, 523.25), (5.5, 415.30), (6.4, 392.00),
        (9.6, 523.25), (10.5, 783.99), (11.4, 622.25), (12.3, 698.46),
        (13.4, 622.25), (14.4, 587.33), (15.5, 493.88 * 0.993),  # subtly sour flat 7th!
        (18.8, 523.25), (19.75, 783.99), (20.7, 622.25), (21.65, 587.33),
        (22.8, 523.25), (23.75, 415.30), (24.75, 392.00 * 0.992),
        (28.2, 523.25), (29.2, 622.25), (30.3, 587.33), (31.5, 523.25 * 0.99),
    ]
    for idx, (at_s, fq) in enumerate(phrase):
        wow = 0.004 + 0.002 * (idx % 3)
        _place(mix, _music_box_note(fq, 2.4, wow=wow), at_s, gain=0.40, pan=0.18 * np.sin(idx))

    mix = _reverb(mix, wet=0.45, space='cavern')
    mix = _loop_seamless(mix, 3.0)
    return _norm_stereo(mix, -2.5)


def bgm_midnight_teaser_tension(rng) -> np.ndarray:
    """Driving suspense bed for 30s YouTube hooks / teasers: muffled pulse + anxious strings."""
    dur = 35.0
    n = int(dur * SR)
    sub = _sub_drone(n, 46.25, seed=41) * 0.48
    pad = _pad_chord(n, [92.50, 138.59, 185.00, 220.00], lfo_hz=0.06, warmth_hz=1750.0) * 0.42
    mix = sub + pad

    hb = _heart_pulse(60.0, 0.11)
    t_hb = 0.5
    while t_hb < dur - 2.0:
        _place(mix, hb, t_hb, gain=0.42, pan=0.0)
        t_hb += 1.25

    # Tense repeating staccato string/piano ostinato F# minor (F#3, C#4, D4, A3)
    notes = [185.00, 277.18, 293.66, 220.00]
    t_n = 0.5
    idx = 0
    while t_n < dur - 1.5:
        _place(mix, _felt_piano_note(notes[idx % 4] * 2.0, 0.8), t_n, gain=0.22, pan=0.35 if idx % 2 else -0.35)
        t_n += 0.625
        idx += 1

    mix = _reverb(mix, wet=0.30, space='hall')
    mix = _loop_seamless(mix, 3.0)
    return _norm_stereo(mix, -2.5)


def bgm_deep_abyss_dread_drone(rng) -> np.ndarray:
    dur = 39.0
    n = int(dur * SR)
    t = np.arange(n) / SR
    sub = _sub_drone(n, 41.20, seed=55) * 0.70  # low E1 (41.2 Hz)
    # Slow pitch-drifting dark cello harmonic swell + cold metallic shimmer
    shimmer = _pad_chord(n, [164.81, 246.94, 311.13, 493.88], lfo_hz=0.021, warmth_hz=1800.0) * 0.35
    rumble_l = _filt(rng.standard_normal(n), 28.0, 140.0) * (0.28 + 0.16 * np.sin(2 * np.pi * 0.03 * t))
    rumble_r = _filt(rng.standard_normal(n), 28.0, 140.0) * (0.28 + 0.16 * np.cos(2 * np.pi * 0.025 * t))
    mix = sub + shimmer + np.column_stack([rumble_l, rumble_r])
    mix = _reverb(mix, wet=0.42, space='cavern')
    mix = _loop_seamless(mix, 3.0)
    return _norm_stereo(mix, -3.0)


def bgm_reel_underscore_clean(rng) -> np.ndarray:
    """Engineered specifically for Vertical Reels: minimal midrange (clear speech translation!) + deep sub/air warmth."""
    dur = 35.0
    n = int(dur * SR)
    sub = _sub_drone(n, 55.0, seed=61) * 0.65
    # Low warm pad only (< 520 Hz + gentle > 4kHz air breath) leaving 600-3500 Hz speech band wide open
    low_pad = _pad_chord(n, [110.0, 164.81, 220.0], lfo_hz=0.03, warmth_hz=520.0) * 0.50
    mix = _reverb(sub + low_pad, wet=0.25, space='hall')
    mix = _loop_seamless(mix, 3.0)
    return _norm_stereo(mix, -3.5)


def bgm_ending_outro_cold_reflection(rng) -> np.ndarray:
    """24s haunting closing bed for end screen & closing question (builds gently then fades to cold wind)."""
    dur = 24.0
    n = int(dur * SR)
    t = np.arange(n) / SR
    mix = _pad_chord(n, [73.42, 110.0, 146.83, 174.61], lfo_hz=0.04, warmth_hz=1300.0) * 0.38
    chords = [
        (0.5, [146.83, 220.00, 349.23]),
        (5.5, [130.81, 196.00, 329.63]),
        (10.5, [116.54, 174.61, 293.66]),
        (15.5, [110.00, 164.81, 277.18]),  # haunting Picardy-ambiguous suspended cadence
    ]
    for at_s, notes in chords:
        for j, fq in enumerate(notes):
            _place(mix, _felt_piano_note(fq, 5.2), at_s + j * 0.14, gain=0.35, pan=(j - 1) * 0.25)

    wind = np.column_stack([
        _filt(rng.standard_normal(n), 220.0, 1100.0) * 0.05,
        _filt(rng.standard_normal(n), 220.0, 1100.0) * 0.05,
    ])
    mix = _reverb(mix + wind, wet=0.45, space='cavern')
    fade = np.minimum(1.0, t / 1.2) * np.minimum(1.0, (dur - t) / 4.0)
    return _norm_stereo(mix * fade[:, None], -2.5)


# =====================================================================
# 02: MYSTERY AND SUSPENSE
# =====================================================================

def mystery_clue_discovered(rng) -> np.ndarray:
    dur = 4.5
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Reverse shimmer bloom into glowing minor 9th celesta chord + soft chest sub
    rev_bell = _bell_note(440.0, 1.5, metallic=0.25)[::-1].copy()
    _place(buf, rev_bell, 0.0, gain=0.45, pan=-0.15)
    for idx, (fq, pan) in enumerate([(293.66, -0.3), (440.00, 0.2), (523.25, -0.1), (659.25, 0.35)]):
        _place(buf, _bell_note(fq, 3.0, metallic=0.22), 1.35 + idx * 0.07, gain=0.36, pan=pan)
    tt = np.arange(int(2.2 * SR)) / SR
    sub = np.sin(2 * np.pi * np.linspace(68, 42, len(tt)) * tt) * np.minimum(1.0, tt / 0.03) * np.exp(-tt / 0.7)
    _place(buf, sub, 1.35, gain=0.55)
    buf = _reverb(buf, wet=0.45, space='cavern')
    return _norm_stereo(buf, -1.5)


def mystery_strange_revelation(rng) -> np.ndarray:
    dur = 4.8
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Unsettling minor-2nd & tritone piano/harmonic cluster
    for at, fq, pan in [(0.1, 220.0, -0.25), (0.35, 311.13, 0.25), (0.65, 466.16, -0.15), (1.0, 440.0, 0.2)]:
        _place(buf, _felt_piano_note(fq, 3.6), at, gain=0.45, pan=pan)
    # Eerie glass shimmer tail
    tt = np.arange(n) / SR
    shim = _filt(rng.standard_normal(n), 2800.0, 6200.0) * np.exp(-np.maximum(0.0, tt - 0.8) / 1.4) * np.minimum(1.0, tt / 0.8)
    _place(buf, shim, 0.0, gain=0.14)
    return _norm_stereo(_reverb(buf, wet=0.48, space='cavern'), -1.5)


def mystery_eerie_plot_twist_sting(rng) -> np.ndarray:
    dur = 4.2
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Reverse cymbal inhale -> sudden deep resonant piano bass octave + high dissonant ping
    m_rev = int(1.1 * SR); tr = np.arange(m_rev) / SR
    inhale = _filt(rng.standard_normal(m_rev), 700.0, 6500.0) * (tr / 1.1) ** 2.6
    _place(buf, inhale, 0.0, gain=0.42)
    _place(buf, _felt_piano_note(55.0, 3.0), 1.10, gain=0.90)
    _place(buf, _felt_piano_note(110.0, 2.8), 1.10, gain=0.65)
    _place(buf, _bell_note(622.25, 2.8, metallic=0.4), 1.12, gain=0.30, pan=0.3)
    return _norm_stereo(_reverb(buf, wet=0.40, space='hall'), -1.2)


def mystery_grand_clock_paranoia_loop(rng) -> np.ndarray:
    dur = 14.0
    n = int(dur * SR)
    buf = _sub_drone(n, 48.0, seed=71) * 0.28
    # Reverberant clock ticks every 1.0s + slight alternating "tock"
    for sec in range(13):
        m = int(0.08 * SR); tt = np.arange(m) / SR
        fq = 1150.0 if sec % 2 == 0 else 920.0
        body = np.sin(2 * np.pi * fq * tt) * np.exp(-tt / 0.008)
        click = _filt(rng.standard_normal(m), 1800.0, 5200.0) * np.exp(-tt / 0.005)
        _place(buf, body * 0.7 + click * 0.6, 0.5 + sec * 1.0, gain=0.65, pan=-0.12 if sec % 2 == 0 else 0.12)
    buf = _reverb(buf, wet=0.44, space='cavern')
    buf = _loop_seamless(buf, 2.0)
    return _norm_stereo(buf, -2.0)


def mystery_unsolved_question_chord(rng) -> np.ndarray:
    dur = 5.0
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for fq, pan in [(146.83, -0.2), (220.00, 0.2), (311.13, 0.0), (587.33, -0.25)]:
        _place(buf, _felt_piano_note(fq, 4.4), 0.1, gain=0.42, pan=pan)
    _place(buf, _pad_chord(n, [146.83, 311.13], lfo_hz=0.1, warmth_hz=1100.0) * np.exp(-np.arange(n) / (SR * 2.2))[:, None], 0.0, gain=0.35)
    return _norm_stereo(_reverb(buf, wet=0.50, space='cavern'), -1.5)


def mystery_phantom_radio_anomaly(rng) -> np.ndarray:
    dur = 8.0
    n = int(dur * SR)
    tt = np.arange(n) / SR
    static = _filt(rng.standard_normal(n), 900.0, 4200.0) * (0.25 + 0.35 * np.clip(np.sin(2 * np.pi * 0.45 * tt + 0.8 * np.sin(2 * np.pi * 1.9 * tt)), 0.0, 1.0))
    carrier = np.sin(2 * np.pi * (1000.0 + 35.0 * np.sin(2 * np.pi * 0.6 * tt)) * tt) * 0.12
    ghost_tune = np.zeros(n)
    for at_s, fq in [(1.2, 523.25), (2.4, 493.88), (3.8, 440.0), (5.2, 392.0)]:
        a = int(at_s * SR); mm = int(1.1 * SR); t2 = np.arange(mm) / SR
        if a + mm < n:
            ghost_tune[a:a + mm] += _filt(np.sin(2 * np.pi * fq * t2) * np.exp(-t2 / 0.35), 400.0, 2200.0) * 0.38
    mono = (static * 0.45 + carrier + ghost_tune) * np.minimum(1.0, tt / 0.4) * np.minimum(1.0, (dur - tt) / 0.8)
    return _norm_stereo(_reverb(_pan_stereo(mono, 0.0), wet=0.38, space='small'), -2.0)


def mystery_shadow_movement_whoosh(rng) -> np.ndarray:
    dur = 2.0
    n = int(dur * SR)
    tt = np.arange(n) / SR
    env = np.sin(np.pi * tt / dur) ** 2.4
    whoosh_l = _filt(rng.standard_normal(n), 120.0, 1400.0) * env * np.linspace(1.0, 0.3, n)
    whoosh_r = _filt(rng.standard_normal(n), 120.0, 1400.0) * env * np.linspace(0.3, 1.0, n)
    sub = np.sin(2 * np.pi * (62.0 - 15.0 * tt) * tt) * env * 0.55
    return _norm_stereo(_reverb(np.column_stack([whoosh_l + sub, whoosh_r + sub]), wet=0.35, space='hall'), -1.5)


# =====================================================================
# 03: JUMPSCARES AND SHOCKS
# =====================================================================

def _horror_cluster_hit(rng, f0: float = 290.0, dur: float = 1.6) -> np.ndarray:
    m = int(dur * SR); tt = np.arange(m) / SR
    l = np.zeros(m); r = np.zeros(m)
    ratios = [(1.0, 1.0), (1.0595, 0.85), (1.4142, 0.72), (1.887, 0.55), (2.378, 0.42), (3.17, 0.25)]
    for mul, amp in ratios:
        vib = 1.0 + 0.012 * np.sin(2 * np.pi * 8.5 * tt + mul)
        l += amp * np.sin(2 * np.pi * np.cumsum(f0 * mul * vib) / SR + rng.random() * 6.28)
        r += amp * np.sin(2 * np.pi * np.cumsum(f0 * mul * 1.006 * vib) / SR + rng.random() * 6.28)
    env = np.minimum(1.0, tt / 0.004) * np.exp(-tt / (dur * 0.32))
    bite = _filt(rng.standard_normal(m), 1100.0, 7500.0) * np.exp(-tt / 0.06)
    return _soft_clip(np.column_stack([(l + 0.65 * bite) * env, (r + 0.65 * bite) * env]), drive=1.8)


def _sub_impact(rng, f_hi: float = 82.0, f_lo: float = 25.0, dur: float = 1.9) -> np.ndarray:
    m = int(dur * SR); tt = np.arange(m) / SR
    freq = f_hi - (f_hi - f_lo) * (1.0 - np.exp(-tt / 0.22))
    boom = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.minimum(1.0, tt / 0.004) * np.exp(-tt / (dur * 0.35))
    crack = _filt(rng.standard_normal(m), 350.0, 5200.0) * np.exp(-tt / 0.035) * 0.75
    return _soft_clip(_pan_stereo(boom + crack, 0.0), drive=1.9)


def jumpscare_full_monster_lunge(rng) -> np.ndarray:
    dur = 3.2
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # 0.55s vacuum suck-in inhale -> explosive multi-layer lunge
    m_in = int(0.55 * SR); t_in = np.arange(m_in) / SR
    inhale = _filt(rng.standard_normal(m_in), 400.0, 4800.0) * (t_in / 0.55) ** 3.0
    _place(buf, inhale, 0.0, gain=0.35)
    _place(buf, _horror_cluster_hit(rng, 310.0, 1.8), 0.55, gain=1.0)
    _place(buf, _sub_impact(rng, 88.0, 26.0, 2.2), 0.55, gain=1.05)
    # Sharp metallic tear layer
    m_s = int(1.1 * SR); t_s = np.arange(m_s) / SR
    shriek = np.sin(2 * np.pi * np.linspace(1150, 720, m_s) * t_s) * np.exp(-t_s / 0.18)
    _place(buf, _pan_stereo(shriek, 0.15), 0.55, gain=0.45)
    return _norm_stereo(_reverb(buf, wet=0.28, space='hall'), -0.8)


def jumpscare_instant_shock_hit(rng) -> np.ndarray:
    dur = 2.2
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    _place(buf, _horror_cluster_hit(rng, 355.0, 1.5), 0.01, gain=1.0)
    _place(buf, _sub_impact(rng, 92.0, 28.0, 1.8), 0.01, gain=1.10)
    return _norm_stereo(_reverb(buf, wet=0.24, space='small'), -0.8)


def jumpscare_door_slam_terrors(rng) -> np.ndarray:
    dur = 2.6
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    _place(buf, _sub_impact(rng, 105.0, 32.0, 1.4), 0.02, gain=1.2)
    m_crk = int(0.4 * SR); t_c = np.arange(m_crk) / SR
    wood = _filt(rng.standard_normal(m_crk), 180.0, 2200.0) * np.exp(-t_c / 0.045)
    _place(buf, wood, 0.02, gain=0.95)
    # High nervous ringing ear tinnitus tail
    m_ring = int(2.2 * SR); t_r = np.arange(m_ring) / SR
    ring = np.sin(2 * np.pi * 2450.0 * t_r) * np.minimum(1.0, t_r / 0.03) * np.exp(-t_r / 0.85) * 0.12
    _place(buf, ring, 0.05)
    return _norm_stereo(_reverb(buf, wet=0.35, space='hall'), -0.8)


def jumpscare_mirror_shatter_sting(rng) -> np.ndarray:
    dur = 2.5
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    _place(buf, _horror_cluster_hit(rng, 480.0, 1.2), 0.02, gain=0.85)
    _place(buf, _sub_impact(rng, 76.0, 26.0, 1.7), 0.02, gain=0.95)
    m_g = int(1.3 * SR); t_g = np.arange(m_g) / SR
    shards = _filt(rng.standard_normal(m_g), 2800.0, 12000.0) * np.exp(-t_g / 0.22)
    for _ in range(18):
        idx = int(rng.random() * 0.35 * SR)
        fq = 3200.0 + rng.random() * 6200.0
        mm = int(0.11 * SR); t2 = np.arange(mm) / SR
        if idx + mm < m_g:
            shards[idx:idx + mm] += 0.5 * np.sin(2 * np.pi * fq * t2) * np.exp(-t2 / 0.03)
    _place(buf, _pan_stereo(shards, 0.1), 0.02, gain=0.85)
    return _norm_stereo(_reverb(buf, wet=0.30, space='hall'), -0.8)


def jumpscare_monster_growl_roar(rng) -> np.ndarray:
    dur = 2.6
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 78.0 + 34.0 * np.sin(np.pi * np.clip(tt / 1.4, 0, 1)) + 16.0 * np.sin(2 * np.pi * 27.0 * tt)
    growl = np.zeros(n)
    for mul, amp in [(1.0, 1.0), (1.5, 0.7), (2.0, 0.55), (3.0, 0.35), (4.5, 0.22)]:
        growl += amp * np.sin(2 * np.pi * np.cumsum(f0 * mul) / SR)
    rasp = _filt(rng.standard_normal(n), 350.0, 2800.0) * (0.6 + 0.4 * np.sin(2 * np.pi * 34.0 * tt))
    env = np.minimum(1.0, tt / 0.025) * np.exp(-np.maximum(0.0, tt - 0.55) / 0.45)
    roar = _soft_clip(_filt((growl + 0.65 * rasp) * env, 40.0, 3400.0), drive=2.2)
    buf = _pan_stereo(roar, 0.0)
    _place(buf, _sub_impact(rng, 70.0, 24.0, 1.5), 0.0, gain=0.85)
    return _norm_stereo(_reverb(buf, wet=0.32, space='cavern'), -0.8)


def jumpscare_sub_bass_bwam_drop(rng) -> np.ndarray:
    dur = 2.8
    n = int(dur * SR); tt = np.arange(n) / SR
    freq = 92.0 * np.exp(-tt / 0.65) + 22.0
    sub = np.sin(2 * np.pi * np.cumsum(freq) / SR) + 0.45 * np.sin(2 * np.pi * np.cumsum(freq * 1.5) / SR)
    grit = _soft_clip(sub, drive=2.2) * np.minimum(1.0, tt / 0.008) * np.exp(-tt / 0.95)
    _air = _filt(rng.standard_normal(n), 150.0, 1800.0) * np.exp(-tt / 0.14) * 0.45
    return _norm_stereo(_reverb(_pan_stereo(grit + _air, 0.0), wet=0.26, space='cavern'), -0.8)


def jumpscare_violin_shriek_psycho(rng) -> np.ndarray:
    dur = 2.0
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for k, at in enumerate([0.02, 0.24, 0.46]):
        m = int(0.45 * SR); tt = np.arange(m) / SR
        fq = 1244.0 + k * 70.0
        screech = (
            np.sin(2 * np.pi * fq * tt)
            + 0.7 * np.sin(2 * np.pi * fq * 1.06 * tt)
            + 0.5 * np.sin(2 * np.pi * fq * 1.414 * tt)
            + 0.4 * _filt(rng.standard_normal(m), 1500.0, 6000.0)
        )
        env = np.minimum(1.0, tt / 0.004) * np.exp(-tt / 0.13)
        _place(buf, _soft_clip(screech * env, 1.9), at, gain=0.95, pan=-0.25 if k % 2 == 0 else 0.25)
    _place(buf, _sub_impact(rng, 80.0, 28.0, 1.2), 0.02, gain=0.80)
    return _norm_stereo(_reverb(buf, wet=0.30, space='hall'), -0.8)


# =====================================================================
# 04: RISERS AND TENSION
# =====================================================================

def riser_dread_climb_4s(rng) -> np.ndarray:
    dur = 4.0
    n = int(dur * SR); tt = np.arange(n) / SR
    f = 95.0 * (2.0 ** (2.1 * tt / dur))
    l = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.6 * np.sin(2 * np.pi * np.cumsum(f * 1.06) / SR)
    r = np.sin(2 * np.pi * np.cumsum(f * 1.004) / SR) + 0.6 * np.sin(2 * np.pi * np.cumsum(f * 1.414) / SR)
    noise = _filt(rng.standard_normal(n), 250.0, 5500.0)
    env = (tt / dur) ** 2.4 * np.minimum(1.0, (dur - tt) / 0.025)
    mix = _soft_clip(np.column_stack([(l * 0.65 + noise * 0.45) * env, (r * 0.65 + noise * 0.45) * env]), 1.6)
    return _norm_stereo(_reverb(mix, wet=0.32, space='hall'), -1.2)


def riser_panic_fast_2s(rng) -> np.ndarray:
    dur = 2.0
    n = int(dur * SR); tt = np.arange(n) / SR
    f = 180.0 * (2.0 ** (2.6 * tt / dur))
    tone = np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.65 * np.sin(2 * np.pi * np.cumsum(f * 1.19) / SR)
    noise = _filt(rng.standard_normal(n), 500.0, 7500.0)
    env = (tt / dur) ** 2.8 * np.minimum(1.0, (dur - tt) / 0.02)
    return _norm_stereo(_reverb(_pan_stereo(_soft_clip((tone + 0.55 * noise) * env, 1.8), 0.0), wet=0.25, space='small'), -1.0)


def hush_silence_suck_in(rng) -> np.ndarray:
    dur = 1.2
    n = int(dur * SR); tt = np.arange(n) / SR
    m_in = int(0.65 * SR); t_in = np.arange(m_in) / SR
    pull = _filt(rng.standard_normal(m_in), 140.0, 3200.0) * (t_in / 0.65) ** 2.5
    sub_down = np.sin(2 * np.pi * np.linspace(90.0, 28.0, m_in) * t_in) * (1.0 - t_in / 0.65)
    buf = np.zeros((n, 2))
    _place(buf, _pan_stereo(pull * 0.5 + sub_down * 0.45, 0.0), 0.0)
    # 0.55s pure tension silence at the end ready for jumpscare!
    return _norm_stereo(buf, -2.5)


def heartbeat_slow_dread_12s(rng) -> np.ndarray:
    dur = 13.5
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    hb = _heart_pulse(58.0, 0.11)
    t = 0.25
    while t < dur - 1.2:
        _place(buf, hb, t, gain=1.0)
        t += 1.25
    buf = _reverb(buf, wet=0.22, space='small')
    buf = _loop_seamless(buf, 1.5)
    return _norm_stereo(buf, -1.5)


def heartbeat_fast_panic_12s(rng) -> np.ndarray:
    dur = 13.0
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    hb = _heart_pulse(66.0, 0.085)
    t = 0.15
    gap = 0.72
    while t < dur - 1.0:
        _place(buf, hb, t, gain=1.0)
        t += gap
        gap = max(0.46, gap * 0.975)
    buf = _reverb(buf, wet=0.20, space='small')
    buf = _loop_seamless(buf, 1.0)
    return _norm_stereo(buf, -1.5)


def reverse_cymbal_transition(rng) -> np.ndarray:
    dur = 2.6
    n = int(dur * SR); tt = np.arange(n) / SR
    m_sw = int(1.8 * SR); ts = np.arange(m_sw) / SR
    wash = _filt(rng.standard_normal(m_sw), 600.0, 8000.0) * (ts / 1.8) ** 3.2
    buf = np.zeros((n, 2))
    _place(buf, wash, 0.0, gain=0.8)
    _place(buf, _bell_note(220.0, 1.2, metallic=0.5), 1.78, gain=0.35)
    _place(buf, _sub_impact(rng, 70.0, 30.0, 0.8), 1.78, gain=0.45)
    return _norm_stereo(_reverb(buf, wet=0.35, space='hall'), -1.5)


# =====================================================================
# 05: AMBIENCE BACKGROUNDS (20s seamless loops)
# =====================================================================

def amb_haunted_house_room_tone(rng) -> np.ndarray:
    dur = 22.0
    n = int(dur * SR); t = np.arange(n) / SR
    l = _filt(rng.standard_normal(n), 35.0, 680.0) * (0.4 + 0.15 * np.sin(2 * np.pi * 0.07 * t))
    r = _filt(rng.standard_normal(n), 35.0, 680.0) * (0.4 + 0.15 * np.cos(2 * np.pi * 0.06 * t))
    sub = np.sin(2 * np.pi * 38.0 * t) * 0.16 * (0.6 + 0.4 * np.sin(2 * np.pi * 0.05 * t))
    buf = np.column_stack([l + sub, r + sub])
    buf = _loop_seamless(_reverb(buf, wet=0.35, space='hall'), 2.0)
    return _norm_stereo(buf, -3.5)


def amb_midnight_wind_howling(rng) -> np.ndarray:
    dur = 22.0
    n = int(dur * SR); t = np.arange(n) / SR
    gust_l = 0.35 + 0.65 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.09 * t)) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.03 * t + 1.1))
    gust_r = 0.35 + 0.65 * (0.5 + 0.5 * np.sin(2 * np.pi * 0.09 * t + 1.4)) * (0.6 + 0.4 * np.sin(2 * np.pi * 0.03 * t + 2.3))
    wl = _filt(rng.standard_normal(n), 220.0, 1450.0) * gust_l
    wr = _filt(rng.standard_normal(n), 220.0, 1450.0) * gust_r
    howl = np.sin(2 * np.pi * np.cumsum(310.0 + 75.0 * np.sin(2 * np.pi * 0.09 * t)) / SR) * gust_l * 0.10
    buf = np.column_stack([wl + howl, wr + howl * 0.8])
    buf = _loop_seamless(_reverb(buf, wet=0.38, space='cavern'), 2.0)
    return _norm_stereo(buf, -3.0)


def amb_basement_drips_cavern(rng) -> np.ndarray:
    dur = 22.0
    n = int(dur * SR); t = np.arange(n) / SR
    cellar_l = _filt(rng.standard_normal(n), 40.0, 520.0) * 0.35
    cellar_r = _filt(rng.standard_normal(n), 40.0, 520.0) * 0.35
    buf = np.column_stack([cellar_l, cellar_r])
    drip_t = 0.8
    while drip_t < dur - 2.0:
        m = int(0.08 * SR); td = np.arange(m) / SR
        f0 = 1350.0 + rng.random() * 550.0
        drop = np.sin(2 * np.pi * (f0 + 480.0 * td / 0.08) * td) * np.exp(-td / 0.015) * np.minimum(1.0, td / 0.002)
        _place(buf, drop, drip_t, gain=0.85, pan=rng.uniform(-0.7, 0.7))
        drip_t += rng.uniform(1.1, 2.7)
    buf = _loop_seamless(_reverb(buf, wet=0.52, space='cavern'), 2.0)
    return _norm_stereo(buf, -3.0)


def amb_forest_crickets_eerie_night(rng) -> np.ndarray:
    dur = 22.0
    n = int(dur * SR); t = np.arange(n) / SR
    air = _filt(rng.standard_normal(n), 180.0, 1100.0) * 0.22
    buf = np.column_stack([air, air])
    # Distant uneasy night chirps panning L/R
    tc = 0.4
    while tc < dur - 2.2:
        m = int(0.28 * SR); tt = np.arange(m) / SR
        pulse = (0.5 + 0.5 * np.sin(2 * np.pi * 24.0 * tt)) ** 2
        f0 = 4150.0 + rng.uniform(-180, 180)
        chirp = np.sin(2 * np.pi * f0 * tt) * pulse * np.minimum(1.0, tt / 0.02) * np.exp(-tt / 0.14)
        _place(buf, chirp, tc, gain=0.14, pan=rng.uniform(-0.8, 0.8))
        tc += rng.uniform(0.65, 1.9)
    buf = _loop_seamless(_reverb(buf, wet=0.30, space='hall'), 2.0)
    return _norm_stereo(buf, -3.5)


def amb_intense_terror_pressure(rng) -> np.ndarray:
    dur = 22.0
    n = int(dur * SR); t = np.arange(n) / SR
    sub = _sub_drone(n, 36.7, seed=89) * 0.65
    shimmer_l = _filt(rng.standard_normal(n), 3100.0, 8200.0) * (0.06 + 0.05 * np.sin(2 * np.pi * 0.09 * t))
    shimmer_r = _filt(rng.standard_normal(n), 3100.0, 8200.0) * (0.06 + 0.05 * np.cos(2 * np.pi * 0.11 * t))
    hb = _heart_pulse(60.0, 0.1)
    buf = sub + np.column_stack([shimmer_l, shimmer_r])
    th = 0.4
    while th < dur - 2.2:
        _place(buf, hb, th, gain=0.45)
        th += 1.05
    buf = _loop_seamless(_reverb(buf, wet=0.35, space='cavern'), 2.0)
    return _norm_stereo(buf, -2.5)


# =====================================================================
# 06: HORROR SFX CUES (14 narrative foley & scare effects)
# =====================================================================

def sfx_heavy_door_creak(rng) -> np.ndarray:
    dur = 1.6
    n = int(dur * SR); tt = np.arange(n) / SR
    f = 195.0 + 75.0 * np.sin(2 * np.pi * 1.9 * tt + 0.4) + 18.0 * np.sin(2 * np.pi * 17.0 * tt)
    raw = _soft_clip(np.sin(2 * np.pi * np.cumsum(f) / SR), 3.2) * np.minimum(1.0, tt / 0.08) * np.exp(-tt / 0.55)
    body = _filt(raw + 0.25 * rng.standard_normal(n) * np.exp(-tt / 0.35), 140.0, 1750.0)
    return _norm_stereo(_reverb(_pan_stereo(body, -0.15), wet=0.42, space='hall'), -1.2)


def sfx_three_knocks_wood(rng) -> np.ndarray:
    dur = 1.8
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for idx, at_s in enumerate([0.08, 0.48, 0.88]):
        m = int(0.28 * SR); tt = np.arange(m) / SR
        thump = np.sin(2 * np.pi * (125.0 - 45.0 * tt) * tt) * np.exp(-tt / 0.045)
        wood = _filt(rng.standard_normal(m), 180.0, 1100.0) * np.exp(-tt / 0.028) * 0.85
        _place(buf, (thump + wood) * (1.0 - 0.1 * idx), at_s, gain=0.95, pan=-0.2)
    return _norm_stereo(_reverb(buf, wet=0.38, space='hall'), -1.2)


def sfx_footsteps_slow_approach(rng) -> np.ndarray:
    dur = 3.8
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for i in range(5):
        at = 0.15 + i * 0.72
        m = int(0.35 * SR); tt = np.arange(m) / SR
        thud = np.sin(2 * np.pi * (82.0 - 38.0 * tt) * tt) * np.exp(-tt / 0.055)
        scuff = _filt(rng.standard_normal(m), 700.0, 3600.0) * np.exp(-tt / 0.032) * 0.42
        gain = 0.55 + 0.11 * i  # getting closer!
        pan = -0.55 + 0.14 * i
        _place(buf, thud + scuff, at, gain=gain, pan=pan)
    return _norm_stereo(_reverb(buf, wet=0.34, space='hall'), -1.5)


def sfx_footsteps_running_chase(rng) -> np.ndarray:
    dur = 2.8
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for i in range(9):
        at = 0.06 + i * 0.27
        m = int(0.24 * SR); tt = np.arange(m) / SR
        thud = np.sin(2 * np.pi * (96.0 - 46.0 * tt) * tt) * np.exp(-tt / 0.042)
        scuff = _filt(rng.standard_normal(m), 900.0, 4400.0) * np.exp(-tt / 0.025) * 0.5
        _place(buf, thud + scuff, at, gain=0.85 + 0.1 * rng.random(), pan=-0.18 if i % 2 else 0.18)
    return _norm_stereo(_reverb(buf, wet=0.28, space='hall'), -1.2)


def sfx_close_breathing_behind(rng) -> np.ndarray:
    dur = 2.6
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for at, length, lo, hi in [(0.1, 0.85, 450, 2200), (1.15, 1.15, 380, 1900)]:
        m = int(length * SR); tt = np.arange(m) / SR
        air = _filt(rng.standard_normal(m), lo, hi) * (np.sin(np.pi * tt / length) ** 2.2)
        _place(buf, air, at, gain=0.95, pan=0.12)
    return _norm_stereo(_reverb(buf, wet=0.18, space='small'), -1.5)


def sfx_ghostly_whispers(rng) -> np.ndarray:
    dur = 2.8
    n = int(dur * SR); tt = np.arange(n) / SR
    syl = 0.2 + 0.8 * np.clip(np.sin(2 * np.pi * 4.1 * tt + 0.7 * np.sin(2 * np.pi * 1.3 * tt)), 0.0, 1.0)
    env = np.minimum(1.0, tt / 0.25) * np.minimum(1.0, (dur - tt) / 0.45)
    wl = _filt(rng.standard_normal(n), 1300.0, 5400.0) * syl * env
    wr = _filt(rng.standard_normal(n), 1500.0, 5600.0) * np.roll(syl, int(0.18 * SR)) * env
    buf = np.column_stack([wl, wr])
    return _norm_stereo(_reverb(buf, wet=0.45, space='cavern'), -1.5)


def sfx_distant_scream(rng) -> np.ndarray:
    dur = 2.1
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 460.0 + 280.0 * np.sin(np.pi * np.clip(tt / 1.5, 0, 1)) + 36.0 * np.sin(2 * np.pi * 7.5 * tt)
    x = np.zeros(n)
    for mul, amp in [(1.0, 1.0), (2.0, 0.55), (3.0, 0.30), (4.0, 0.14)]:
        x += amp * np.sin(2 * np.pi * np.cumsum(f0 * mul) / SR)
    x += 0.35 * _filt(rng.standard_normal(n), 1800.0, 5500.0)
    env = np.minimum(1.0, tt / 0.05) * np.exp(-np.maximum(0.0, tt - 0.65) / 0.38)
    muffled = _filt(x * env, 320.0, 3100.0)
    return _norm_stereo(_reverb(_pan_stereo(muffled, -0.25), wet=0.52, space='cavern'), -1.2)


def sfx_glass_shatter(rng) -> np.ndarray:
    dur = 1.8
    n = int(dur * SR); tt = np.arange(n) / SR
    base = _filt(rng.standard_normal(n), 2200.0, 11500.0) * np.exp(-tt / 0.22)
    l = base.copy(); r = base.copy()
    for _ in range(22):
        idx = int(rng.random() * 0.45 * SR)
        f = 2500.0 + rng.random() * 6200.0
        mm = int(0.10 * SR); t2 = np.arange(mm) / SR
        if idx + mm < n:
            ping = 0.45 * np.sin(2 * np.pi * f * t2) * np.exp(-t2 / 0.028)
            if rng.random() > 0.5:
                l[idx:idx + mm] += ping
            else:
                r[idx:idx + mm] += ping
    body = np.sin(2 * np.pi * (160.0 - 70.0 * tt) * tt) * np.exp(-tt / 0.06) * 0.45
    return _norm_stereo(_reverb(np.column_stack([l + body, r + body]), wet=0.28, space='hall'), -1.0)


def sfx_metal_blade_scrape(rng) -> np.ndarray:
    dur = 2.0
    n = int(dur * SR); tt = np.arange(n) / SR
    s_l = _filt(rng.standard_normal(n), 950.0, 6200.0)
    s_r = _filt(rng.standard_normal(n), 1150.0, 6800.0)
    grind = 0.35 + 0.65 * np.abs(np.sin(2 * np.pi * 24.0 * tt + 0.8 * np.sin(2 * np.pi * 3.2 * tt)))
    res = np.sin(2 * np.pi * (2150.0 + 180.0 * np.sin(2 * np.pi * 2.1 * tt)) * tt) * 0.25
    env = np.minimum(1.0, tt / 0.09) * np.minimum(1.0, (dur - tt) / 0.25)
    buf = np.column_stack([(s_l * grind + res) * env, (s_r * grind + res * 0.8) * env])
    return _norm_stereo(_reverb(buf, wet=0.35, space='hall'), -1.2)


def sfx_church_bell_toll(rng) -> np.ndarray:
    dur = 5.0
    buf = _bell_note(146.83, dur=dur, metallic=0.50, detune=0.0025)
    return _norm_stereo(_reverb(buf, wet=0.45, space='cavern'), -1.2)


def sfx_vinyl_vhs_static_glitch(rng) -> np.ndarray:
    dur = 1.6
    n = int(dur * SR); tt = np.arange(n) / SR
    burst = _filt(rng.standard_normal(n), 600.0, 8500.0) * np.minimum(1.0, tt / 0.02) * np.minimum(1.0, (dur - tt) / 0.15)
    for _ in range(18):
        pos = int(rng.random() * (n - 400))
        burst[pos:pos + int(rng.integers(40, 260))] += rng.uniform(-1.5, 1.5)
    hum = (np.sin(2 * np.pi * 60.0 * tt) + 0.5 * np.sin(2 * np.pi * 120.0 * tt)) * 0.35
    sig = _soft_clip(burst * 0.55 + hum, 2.0)
    return _norm_stereo(_pan_stereo(sig, 0.0), -1.5)


def sfx_body_thud_fall(rng) -> np.ndarray:
    dur = 1.4
    buf = _sub_impact(rng, 72.0, 28.0, dur=dur)
    m_rust = int(0.32 * SR); tr = np.arange(m_rust) / SR
    rustle = _filt(rng.standard_normal(m_rust), 220.0, 1400.0) * np.exp(-tr / 0.07) * 0.45
    _place(buf, rustle, 0.02)
    return _norm_stereo(_reverb(buf, wet=0.30, space='small'), -1.0)


def sfx_phone_vibrate_table(rng) -> np.ndarray:
    dur = 2.2
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    for at in [0.1, 0.95]:
        m = int(0.45 * SR); tt = np.arange(m) / SR
        vib = (np.sin(2 * np.pi * 145.0 * tt) + 0.65 * np.sin(2 * np.pi * 290.0 * tt)) * np.minimum(1.0, tt / 0.01) * np.minimum(1.0, (0.45 - tt) / 0.02)
        wood = _filt(rng.standard_normal(m), 180.0, 750.0) * 0.25 * np.minimum(1.0, tt / 0.01) * np.minimum(1.0, (0.45 - tt) / 0.02)
        _place(buf, vib + wood, at, gain=0.9, pan=0.25)
    return _norm_stereo(_reverb(buf, wet=0.20, space='small'), -1.5)


def sfx_floorboard_groan(rng) -> np.ndarray:
    dur = 1.2
    n = int(dur * SR); tt = np.arange(n) / SR
    f = 135.0 + 28.0 * np.sin(2 * np.pi * 3.1 * tt)
    groan = _soft_clip(np.sin(2 * np.pi * np.cumsum(f) / SR), 3.0) * np.sin(np.pi * tt / dur) ** 1.4
    snap = _filt(rng.standard_normal(n), 450.0, 2600.0) * np.exp(-np.abs(tt - 0.55) / 0.03) * 0.35
    return _norm_stereo(_reverb(_pan_stereo(_filt(groan + snap, 90.0, 1400.0), 0.2), wet=0.36, space='hall'), -1.5)


# =====================================================================
# 07. PHYSICAL VOCAL-TRACT SCREAM SYNTHESIS & HORROR VOICE DSP
# =====================================================================

_VOWEL_FORMANTS: Dict[str, List[Tuple[float, float, float]]] = {
    "ah": [(780.0, 5.4, 1.00), (1240.0, 6.8, 0.78), (2620.0, 9.0, 0.45), (3520.0, 10.5, 0.24)],
    "ae": [(660.0, 5.8, 1.00), (1760.0, 7.5, 0.82), (2580.0, 9.5, 0.50), (3560.0, 10.5, 0.26)],
    "eh": [(560.0, 6.0, 1.00), (1920.0, 8.0, 0.76), (2680.0, 9.5, 0.48), (3620.0, 10.5, 0.25)],
    "uh": [(590.0, 5.0, 1.00), (1080.0, 6.5, 0.68), (2420.0, 8.5, 0.38), (3320.0, 10.0, 0.20)],
    "oh": [(480.0, 5.2, 1.00), (880.0, 6.8, 0.72), (2350.0, 8.5, 0.34), (3200.0, 10.0, 0.18)],
    "mm": [(280.0, 4.5, 1.00), (960.0, 6.0, 0.42), (2180.0, 8.0, 0.20), (3050.0, 9.5, 0.10)],
}


def _vocal_formant_filter(src: np.ndarray, vowel: str = "ah", scale: float = 1.0) -> np.ndarray:
    specs = _VOWEL_FORMANTS[vowel]
    acc = np.zeros_like(src, dtype=np.float64)
    for freq, q, gain in specs:
        fc = float(np.clip(freq * scale, 100.0, SR * 0.42))
        b, a = iirpeak(fc, q, fs=SR)
        acc += gain * lfilter(b, a, src)
    chest = _filt(src, 95.0, 340.0) * 0.16
    air = _filt(src, 2400.0, 7200.0) * 0.12
    return acc + chest + air


def _breath_gasp(rng, dur: float, mode: str = "inhale", scale: float = 1.0) -> np.ndarray:
    m = max(64, int(dur * SR))
    tt = np.arange(m) / SR
    env = np.sin(np.pi * tt / dur) ** (1.4 if mode == "inhale" else 2.0)
    if mode == "inhale":
        env *= 0.55 + 0.45 * (tt / dur)
    else:
        env *= np.exp(-tt / max(0.08, dur * 0.42))
    raw = _filt(rng.standard_normal(m), 550.0 * scale, min(5800.0, 4200.0 * scale))
    b1, a1 = iirpeak(float(np.clip(980.0 * scale, 200.0, 4500.0)), 3.2, fs=SR)
    b2, a2 = iirpeak(float(np.clip(2350.0 * scale, 500.0, 6500.0)), 4.0, fs=SR)
    throat = 0.65 * lfilter(b1, a1, raw) + 0.45 * lfilter(b2, a2, raw) + 0.35 * raw
    return throat * env


def _vocal_glottal_scream(
    rng,
    f0_curve: np.ndarray,
    env: np.ndarray,
    scale: float = 1.0,
    vowel_a: str = "ah",
    vowel_b: str = "ae",
    grit: float = 0.28,
    subharm: float = 0.32,
    breath: float = 0.26,
    jitter: float = 0.035,
    n_harm: int = 16,
) -> np.ndarray:
    n = len(f0_curve)
    tt = np.arange(n, dtype=np.float64) / SR
    jit_mod = 1.0 + jitter * np.tanh(_filt(rng.standard_normal(n), None, 48.0) * 1.8)
    f_inst = np.maximum(55.0, f0_curve * jit_mod)
    phi = 2.0 * np.pi * np.cumsum(f_inst) / SR

    src = np.zeros(n, dtype=np.float64)
    for k in range(1, n_harm + 1):
        # Smooth spectral rolloff + mild phase skew for asymmetric glottal pulse
        src += (1.0 / (k ** 1.05)) * np.sin(k * phi + 0.15 * k)

    # Nonlinear vocal-fold chaos (subharmonic period doubling / vocal fry break)
    chaos_weight = np.clip(env, 0.0, 1.0) ** 1.35
    src += subharm * chaos_weight * (
        np.sin(0.5 * phi) + 0.65 * np.sin(1.5 * phi + 0.4) + 0.35 * np.sin(0.25 * phi)
    )

    # Constricted larynx rasp + pulsed aspiration air
    rasp = 1.0 - grit * chaos_weight * (0.5 + 0.5 * np.sin(2.0 * np.pi * 46.0 * tt + 0.6 * np.sin(0.5 * phi)))
    turb = _filt(rng.standard_normal(n), 950.0, 5800.0) * (0.35 + 0.65 * np.abs(np.sin(0.5 * phi)))
    combined = src * rasp + breath * (0.4 + 0.6 * chaos_weight) * turb

    va = _vocal_formant_filter(combined, vowel=vowel_a, scale=scale)
    vb = va if vowel_a == vowel_b else _vocal_formant_filter(combined, vowel=vowel_b, scale=scale)
    blend = np.linspace(0.0, 1.0, n)
    out = _soft_clip(((1.0 - blend) * va + blend * vb) * env, 2.35)
    return _filt(out, 95.0, 8200.0)


def _speak_mono(text: str, voice: str = "af_bella", speed: float = 1.0, trim: bool = True) -> np.ndarray:
    key = (text, voice, round(speed, 3))
    if key in _KOKORO_CACHE:
        return _KOKORO_CACHE[key].copy()

    samples: Optional[np.ndarray] = None
    if _KOKORO is not None:
        raw, sr = _KOKORO.create(text, voice=voice, speed=speed, lang="en-us")
        arr = np.asarray(raw, dtype=np.float64)
        if arr.ndim == 2:
            arr = arr.mean(axis=1)
        if sr == 24000 and SR == 48000:
            samples = resample_poly(arr, 2, 1)
        elif sr != SR:
            tgt = max(1, int(round(len(arr) * SR / sr)))
            samples = np.interp(np.linspace(0.0, len(arr) - 1, tgt), np.arange(len(arr)), arr)
        else:
            samples = arr
    else:
        # Clean local fallback via espeak-ng if Kokoro models were not supplied
        import shutil
        import tempfile
        if shutil.which("espeak-ng"):
            with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
                wpm = max(80, min(260, int(round(155 * speed))))
                pitch = 62 if voice in ("af_sky", "af_bella") else 32 if voice in ("am_puck", "am_santa") else 46
                subprocess.run(
                    ["espeak-ng", "-v", "en-us", "-s", str(wpm), "-p", str(pitch), "-w", tmp.name, text],
                    check=True,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                arr, sr = sf.read(tmp.name)
                arr = np.asarray(arr, dtype=np.float64)
                if arr.ndim == 2:
                    arr = arr.mean(axis=1)
                tgt = max(1, int(round(len(arr) * SR / sr)))
                samples = np.interp(np.linspace(0.0, len(arr) - 1, tgt), np.arange(len(arr)), arr)
        else:
            # Pure offline emergency fallback
            rng = np.random.default_rng(abs(hash(text)) % 100000)
            dur = max(1.2, 0.08 * len(text))
            m = int(dur * SR); tt = np.arange(m) / SR
            cad = 0.25 + 0.75 * np.clip(np.sin(2 * np.pi * 3.6 * tt), 0, 1)
            f0 = np.full(m, 165.0) + 18.0 * np.sin(2 * np.pi * 2.1 * tt)
            samples = _vocal_glottal_scream(rng, f0, cad, grit=0.05, subharm=0.02, breath=0.35, n_harm=10)

    if trim and len(samples) > 400:
        thr = 0.008 * max(float(np.max(np.abs(samples))), 1e-9)
        nz = np.where(np.abs(samples) > thr)[0]
        if len(nz):
            a = max(0, int(nz[0]) - int(0.025 * SR))
            b = min(len(samples), int(nz[-1]) + int(0.045 * SR))
            samples = samples[a:b]

    # Normalize speech level consistently
    pk = float(np.max(np.abs(samples)) + 1e-9)
    samples = samples / pk * 0.78
    ramp = min(int(0.015 * SR), len(samples) // 4)
    if ramp > 1:
        samples[:ramp] *= np.linspace(0.0, 1.0, ramp)
        samples[-ramp:] *= np.linspace(1.0, 0.0, ramp)

    _KOKORO_CACHE[key] = samples
    return samples.copy()


def _pitch_resample(mono: np.ndarray, factor: float) -> np.ndarray:
    tgt = max(64, int(round(len(mono) / max(0.25, factor))))
    return np.interp(np.linspace(0.0, len(mono) - 1, tgt), np.arange(len(mono)), mono)


def _pitch_keep_len(mono: np.ndarray, semitones: float) -> np.ndarray:
    if abs(semitones) < 1e-3:
        return mono.copy()
    factor = 2.0 ** (semitones / 12.0)
    if len(mono) < 2400:
        out = _pitch_resample(mono, factor)
        return np.interp(np.linspace(0.0, len(out) - 1, len(mono)), np.arange(len(out)), out)

    nperseg = 2048
    noverlap = 1792
    hop = nperseg - noverlap
    _, _, Z = stft(mono, fs=SR, window="hann", nperseg=nperseg, noverlap=noverlap, padded=True)
    n_bins, n_frames = Z.shape
    if n_frames < 3:
        return mono.copy()

    rate = 1.0 / factor
    t_steps = np.arange(0.0, max(1.0, n_frames - 1.001), rate)
    Z_out = np.zeros((n_bins, len(t_steps)), dtype=np.complex128)
    dphi_exp = 2.0 * np.pi * np.arange(n_bins) * hop / nperseg
    phase_acc = np.angle(Z[:, 0]).copy()

    for idx, ts in enumerate(t_steps):
        k = int(ts)
        alpha = ts - k
        mag = (1.0 - alpha) * np.abs(Z[:, k]) + alpha * np.abs(Z[:, k + 1])
        dphi = np.angle(Z[:, k + 1]) - np.angle(Z[:, k]) - dphi_exp
        dphi_w = (dphi + np.pi) % (2.0 * np.pi) - np.pi
        phase_acc = phase_acc + dphi_exp + dphi_w
        Z_out[:, idx] = mag * np.exp(1j * phase_acc)

    _, stretched = istft(Z_out, fs=SR, window="hann", nperseg=nperseg, noverlap=noverlap)
    if len(stretched) < 16:
        return mono.copy()
    return np.interp(np.linspace(0.0, len(stretched) - 1, len(mono)), np.arange(len(stretched)), stretched)


def _whisperize(mono: np.ndarray, rng) -> np.ndarray:
    nperseg = 1024
    noverlap = 768
    _, _, Z = stft(mono, fs=SR, window="hann", nperseg=nperseg, noverlap=noverlap, padded=True)
    mag = np.abs(Z)
    # Smooth along frequency axis to erase harmonic pitch peaks while preserving vowel formants
    ksize = 15
    kernel = np.hanning(ksize + 2)[1:-1]
    kernel /= kernel.sum()
    smooth_mag = np.apply_along_axis(lambda col: np.convolve(col, kernel, mode="same"), 0, mag)
    rand_phase = np.exp(1j * rng.uniform(0.0, 2.0 * np.pi, Z.shape))
    _, w = istft(smooth_mag * rand_phase, fs=SR, window="hann", nperseg=nperseg, noverlap=noverlap)
    if len(w) < len(mono):
        w = np.pad(w, (0, len(mono) - len(w)))
    else:
        w = w[:len(mono)]
    w_hp = _filt(w, 480.0, 6200.0, order=2)
    w_pres = _filt(w, 1900.0, 4200.0, order=2) * 0.45
    body = _filt(mono, 280.0, 1400.0, order=2) * 0.10
    res = w_hp + w_pres + body
    return res / (float(np.max(np.abs(res))) + 1e-9) * 0.75


def _reverse_pre_echo(st: np.ndarray, lead_s: float = 0.72, wet: float = 0.65, level: float = 0.30) -> np.ndarray:
    lead = int(lead_s * SR)
    padded = np.vstack([np.zeros((lead, 2), dtype=np.float64), st])
    rev = _reverb(padded[::-1], wet=wet, space="cavern")[::-1]
    rev = np.column_stack([_filt(rev[:, 0], 120.0, 3200.0), _filt(rev[:, 1], 120.0, 3200.0)])
    fade = min(int(0.06 * SR), rev.shape[0] // 4)
    if fade > 1:
        rev[:fade] *= np.linspace(0.0, 1.0, fade)[:, None]
    return padded + rev * level


def _radio_eq(mono: np.ndarray, rng) -> np.ndarray:
    bp = _filt(mono, 380.0, 2750.0, order=3)
    sat = _soft_clip(bp * 1.45, 2.2)
    n = len(sat)
    static = _filt(rng.standard_normal(n), 1500.0, 5200.0) * 0.065
    # Periodic squelch & signal drops
    tt = np.arange(n) / SR
    drop = 0.75 + 0.25 * np.sin(2 * np.pi * 6.5 * tt + 0.4 * np.sin(2 * np.pi * 1.9 * tt))
    out = sat * drop + static
    for at in [0.01, max(0.05, n / SR - 0.09)]:
        idx = int(at * SR)
        m = min(int(0.035 * SR), n - idx)
        if m > 10:
            out[idx:idx + m] += _filt(rng.standard_normal(m), 900.0, 4800.0) * 0.45 * np.exp(-np.arange(m) / (0.012 * SR))
    return out


# =====================================================================
# 07_screaming_sounds/ (14 terrifying scream variations)
# =====================================================================

def scream_female_pure_terror(rng) -> np.ndarray:
    dur = 2.9
    n = int(dur * SR); tt = np.arange(n) / SR
    buf = np.zeros((n, 2), dtype=np.float64)
    _place(buf, _breath_gasp(rng, 0.18, "inhale", scale=1.18), 0.02, gain=0.45)

    # Sharp terror climb + trembly sustain + agonized break
    f0 = (
        590.0
        + 175.0 * np.sin(np.pi * np.clip((tt - 0.14) / 0.55, 0.0, 1.0))
        - 130.0 * np.clip((tt - 0.90) / 1.45, 0.0, 1.0)
        + 26.0 * np.sin(2 * np.pi * 9.5 * tt)
    )
    env = np.minimum(1.0, np.maximum(0.0, tt - 0.14) / 0.035) * np.exp(-np.maximum(0.0, tt - 1.35) / 0.42)
    env[tt < 0.14] = 0.0
    env *= np.minimum(1.0, (dur - tt) / 0.12)
    sc = _vocal_glottal_scream(rng, f0, env, scale=1.20, vowel_a="ah", vowel_b="eh", grit=0.30, subharm=0.36, breath=0.28)
    _place(buf, sc, 0.0, gain=1.0, pan=0.0)
    return _norm_stereo(_reverb(buf, wet=0.34, space="hall"), -0.8)


def scream_male_agony_pain(rng) -> np.ndarray:
    dur = 2.7
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = (
        285.0
        + 120.0 * np.sin(np.pi * np.clip(tt / 0.70, 0.0, 1.0))
        - 80.0 * np.clip((tt - 0.75) / 1.4, 0.0, 1.0)
        + 16.0 * np.sin(2 * np.pi * 7.8 * tt)
    )
    env = np.minimum(1.0, tt / 0.045) * np.exp(-np.maximum(0.0, tt - 1.05) / 0.45) * np.minimum(1.0, (dur - tt) / 0.10)
    sc = _vocal_glottal_scream(rng, f0, env, scale=0.96, vowel_a="uh", vowel_b="ah", grit=0.40, subharm=0.44, breath=0.30, jitter=0.045)
    buf = np.zeros((n, 2), dtype=np.float64)
    _place(buf, sc, 0.0, gain=1.0)
    _place(buf, _breath_gasp(rng, 0.45, "exhale", scale=0.95), 1.75, gain=0.42)
    return _norm_stereo(_reverb(buf, wet=0.32, space="hall"), -0.8)


def scream_sudden_shock_yelp(rng) -> np.ndarray:
    dur = 1.3
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 670.0 - 190.0 * np.clip(tt / 0.65, 0.0, 1.0) + 22.0 * np.sin(2 * np.pi * 12.0 * tt)
    env = np.minimum(1.0, tt / 0.014) * np.exp(-np.maximum(0.0, tt - 0.35) / 0.18) * np.minimum(1.0, (dur - tt) / 0.05)
    sc = _vocal_glottal_scream(rng, f0, env, scale=1.24, vowel_a="ae", vowel_b="ah", grit=0.34, subharm=0.32, breath=0.25)
    return _norm_stereo(_reverb(_pan_stereo(sc, 0.0), wet=0.28, space="small"), -0.8)


def scream_male_sudden_startle(rng) -> np.ndarray:
    dur = 1.2
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 345.0 - 120.0 * np.clip(tt / 0.55, 0.0, 1.0) + 14.0 * np.sin(2 * np.pi * 10.5 * tt)
    env = np.minimum(1.0, tt / 0.016) * np.exp(-np.maximum(0.0, tt - 0.32) / 0.16) * np.minimum(1.0, (dur - tt) / 0.05)
    sc = _vocal_glottal_scream(rng, f0, env, scale=0.95, vowel_a="ah", vowel_b="uh", grit=0.38, subharm=0.38, breath=0.26)
    return _norm_stereo(_reverb(_pan_stereo(sc, 0.0), wet=0.26, space="small"), -0.8)


def scream_child_ghost_wail(rng) -> np.ndarray:
    dur = 3.0
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 780.0 + 130.0 * np.sin(np.pi * np.clip(tt / 0.9, 0.0, 1.0)) - 220.0 * np.clip((tt - 0.85) / 1.7, 0.0, 1.0)
    f0 += 18.0 * np.sin(2 * np.pi * 6.5 * tt)
    env = np.minimum(1.0, tt / 0.09) * np.exp(-np.maximum(0.0, tt - 1.1) / 0.55) * np.minimum(1.0, (dur - tt) / 0.18)
    sc = _vocal_glottal_scream(rng, f0, env, scale=1.38, vowel_a="eh", vowel_b="ah", grit=0.18, subharm=0.16, breath=0.34, jitter=0.025)
    return _norm_stereo(_reverb(_pan_stereo(sc, -0.08), wet=0.52, space="cavern"), -1.0)


def scream_banshee_supernatural(rng) -> np.ndarray:
    dur = 3.3
    n = int(dur * SR); tt = np.arange(n) / SR
    f1 = 720.0 + 280.0 * np.sin(np.pi * np.clip(tt / 1.2, 0.0, 1.0)) - 190.0 * np.clip((tt - 1.2) / 1.5, 0.0, 1.0)
    f2 = f1 * 1.045 + 32.0 * np.sin(2 * np.pi * 11.0 * tt)
    env = np.minimum(1.0, tt / 0.04) * np.exp(-np.maximum(0.0, tt - 1.45) / 0.52) * np.minimum(1.0, (dur - tt) / 0.15)
    s_l = _vocal_glottal_scream(rng, f1, env, scale=1.28, vowel_a="ae", vowel_b="eh", grit=0.42, subharm=0.36, breath=0.34)
    s_r = _vocal_glottal_scream(rng, f2, env, scale=1.32, vowel_a="eh", vowel_b="ae", grit=0.45, subharm=0.42, breath=0.34)
    # Metallic ghost overtone shimmer
    ring = _filt(np.sin(2 * np.pi * 1480.0 * tt) * env, 900.0, 3800.0) * 0.18
    buf = np.column_stack([s_l + ring, s_r - ring * 0.8])
    return _norm_stereo(_reverb(buf, wet=0.48, space="cavern"), -0.8)


def scream_demonic_possessed_roar(rng) -> np.ndarray:
    dur = 3.1
    n = int(dur * SR); tt = np.arange(n) / SR
    f_hi = 360.0 + 130.0 * np.sin(np.pi * np.clip(tt / 0.85, 0.0, 1.0)) - 95.0 * np.clip((tt - 0.9) / 1.5, 0.0, 1.0)
    f_lo = np.maximum(72.0, 118.0 - 42.0 * (tt / dur) + 12.0 * np.sin(2 * np.pi * 22.0 * tt))
    env = np.minimum(1.0, tt / 0.05) * np.exp(-np.maximum(0.0, tt - 1.25) / 0.52) * np.minimum(1.0, (dur - tt) / 0.14)
    human = _vocal_glottal_scream(rng, f_hi, env, scale=1.02, vowel_a="ah", vowel_b="oh", grit=0.46, subharm=0.45, breath=0.24)
    demon = _vocal_glottal_scream(rng, f_lo, env, scale=0.80, vowel_a="oh", vowel_b="uh", grit=0.62, subharm=0.65, breath=0.30, jitter=0.07)
    sub = np.sin(2 * np.pi * 58.0 * tt) * env * 0.35
    buf = np.column_stack([human * 0.75 + demon * 0.85 + sub, human * 0.65 + demon * 0.92 + sub])
    return _norm_stereo(_reverb(buf, wet=0.44, space="cavern"), -0.8)


def scream_distant_corridor_echo(rng) -> np.ndarray:
    dur = 3.6
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 560.0 + 160.0 * np.sin(np.pi * np.clip(tt / 0.9, 0.0, 1.0)) - 130.0 * np.clip((tt - 0.95) / 1.4, 0.0, 1.0)
    env = np.minimum(1.0, tt / 0.06) * np.exp(-np.maximum(0.0, tt - 1.05) / 0.42)
    raw = _vocal_glottal_scream(rng, f0, env, scale=1.20, vowel_a="ah", vowel_b="eh", grit=0.30, subharm=0.28, breath=0.30)
    muffled = _filt(raw, 280.0, 3200.0)
    return _norm_stereo(_reverb(_pan_stereo(muffled, -0.25), wet=0.62, space="cavern"), -1.2)


def scream_behind_closed_door(rng) -> np.ndarray:
    dur = 2.8
    n = int(dur * SR); tt = np.arange(n) / SR
    buf = np.zeros((n, 2), dtype=np.float64)
    f0 = 540.0 + 140.0 * np.sin(np.pi * tt / 1.3) - 90.0 * (tt / dur)
    env = (0.35 + 0.65 * np.abs(np.sin(2 * np.pi * 1.4 * tt))) * np.minimum(1.0, tt / 0.06) * np.minimum(1.0, (dur - tt) / 0.25)
    raw = _vocal_glottal_scream(rng, f0, env, scale=1.18, vowel_a="ah", vowel_b="uh", grit=0.32, subharm=0.28, breath=0.28)
    # Heavy wall/door attenuation (< 850 Hz) + muffled desperate pounding on door
    muffled = _filt(raw, 110.0, 860.0, order=3)
    _place(buf, muffled, 0.0, gain=1.0, pan=0.12)
    for k_t in [0.35, 0.68, 1.05, 1.38, 1.78]:
        m = int(0.18 * SR); tk = np.arange(m) / SR
        bang = _filt(np.sin(2 * np.pi * (88.0 - 30.0 * tk) * tk) * np.exp(-tk / 0.04) + 0.4 * _filt(rng.standard_normal(m), 90, 420) * np.exp(-tk / 0.025), 60.0, 520.0)
        _place(buf, bang, k_t, gain=0.68, pan=0.14)
    return _norm_stereo(_reverb(buf, wet=0.28, space="hall"), -1.0)


def scream_falling_into_abyss(rng) -> np.ndarray:
    dur = 3.2
    n = int(dur * SR); tt = np.arange(n) / SR
    # Smooth Doppler-style downward pitch slide (-9 semitones) + fading proximity
    f0 = 610.0 * (2.0 ** (-9.0 * (tt / dur) / 12.0)) + 20.0 * np.sin(2 * np.pi * 8.5 * tt) * np.exp(-tt / 1.2)
    env = np.minimum(1.0, tt / 0.04) * np.exp(-tt / 1.05) * np.minimum(1.0, (dur - tt) / 0.15)
    sc = _vocal_glottal_scream(rng, f0, env, scale=1.16, vowel_a="ah", vowel_b="uh", grit=0.28, subharm=0.24, breath=0.28)
    st = _pan_stereo(sc, 0.0)
    wet = _reverb(st, wet=0.64, space="cavern")
    # Emphasize dry early, wet late
    mix = st * np.exp(-tt[:, None] / 1.1) * 0.55 + wet * 0.78
    return _norm_stereo(mix, -1.0)


def scream_choking_struggle_gasp(rng) -> np.ndarray:
    dur = 2.7
    n = int(dur * SR); tt = np.arange(n) / SR
    f0 = 330.0 + 110.0 * np.sin(2 * np.pi * 2.2 * tt)
    sputter = np.clip(np.sin(2 * np.pi * 5.2 * tt + 0.5 * np.sin(2 * np.pi * 1.4 * tt)), 0.0, 1.0) ** 1.4
    env = np.minimum(1.0, tt / 0.05) * np.minimum(1.0, (dur - tt) / 0.25) * (0.25 + 0.75 * sputter)
    choke = _vocal_glottal_scream(rng, f0, env, scale=1.08, vowel_a="uh", vowel_b="eh", grit=0.55, subharm=0.45, breath=0.52, jitter=0.06)
    gasp = _breath_gasp(rng, 0.65, "inhale", scale=1.08)
    buf = np.zeros((n, 2), dtype=np.float64)
    _place(buf, choke, 0.0, gain=0.92)
    _place(buf, gasp, 1.88, gain=0.72)
    return _norm_stereo(_reverb(buf, wet=0.26, space="small"), -1.0)


def scream_nightmare_wake_gasp(rng) -> np.ndarray:
    dur = 1.9
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Sharp sudden waking gasp + shaky half-scream exhale
    g1 = _breath_gasp(rng, 0.34, "inhale", scale=1.15)
    m = int(0.85 * SR); t2 = np.arange(m) / SR
    f0 = 420.0 - 160.0 * (t2 / 0.85)
    env = np.minimum(1.0, t2 / 0.025) * np.exp(-t2 / 0.26)
    whimp = _vocal_glottal_scream(rng, f0, env, scale=1.14, vowel_a="ah", vowel_b="uh", grit=0.18, subharm=0.12, breath=0.55)
    _place(buf, g1, 0.03, gain=1.0)
    _place(buf, whimp, 0.38, gain=0.78)
    _place(buf, _breath_gasp(rng, 0.42, "exhale", scale=1.1), 1.25, gain=0.48)
    return _norm_stereo(_reverb(buf, wet=0.22, space="small"), -1.0)


def scream_crowd_mass_panic(rng) -> np.ndarray:
    dur = 3.8
    n = int(dur * SR); tt = np.arange(n) / SR
    buf = np.zeros((n, 2), dtype=np.float64)
    specs = [
        (0.05, 580.0, 1.22, -0.68, 2.8, "ah"),
        (0.28, 310.0, 0.96, 0.62, 2.5, "uh"),
        (0.55, 680.0, 1.28, -0.22, 2.9, "ae"),
        (0.82, 410.0, 1.06, 0.26, 2.6, "eh"),
    ]
    for at, base_f, sc, pan, length, vow in specs:
        m = int(length * SR); tm = np.arange(m) / SR
        f0 = base_f + 135.0 * np.sin(np.pi * tm / length) + 18.0 * np.sin(2 * np.pi * 8.5 * tm)
        env = np.minimum(1.0, tm / 0.06) * np.exp(-np.maximum(0.0, tm - length * 0.42) / 0.48) * np.minimum(1.0, (length - tm) / 0.15)
        v = _vocal_glottal_scream(rng, f0, env, scale=sc, vowel_a=vow, vowel_b="ah", grit=0.35, subharm=0.30, breath=0.28)
        _place(buf, v, at, gain=0.65, pan=pan)
    return _norm_stereo(_reverb(buf, wet=0.48, space="hall"), -0.8)


def scream_crying_sobbing_breakdown(rng) -> np.ndarray:
    dur = 3.6
    n = int(dur * SR); tt = np.arange(n) / SR
    buf = np.zeros((n, 2), dtype=np.float64)
    for i, (at, ln, f_base) in enumerate([(0.05, 0.72, 410.0), (0.88, 0.78, 435.0), (1.78, 0.85, 390.0), (2.72, 0.75, 360.0)]):
        m = int(ln * SR); tm = np.arange(m) / SR
        sob_hitch = np.clip(np.sin(2 * np.pi * 3.8 * tm), 0.15, 1.0)
        f0 = f_base - 85.0 * (tm / ln) + 14.0 * np.sin(2 * np.pi * 6.5 * tm)
        env = np.sin(np.pi * tm / ln) ** 1.3 * sob_hitch
        cry = _vocal_glottal_scream(rng, f0, env, scale=1.18, vowel_a="uh", vowel_b="ah", grit=0.14, subharm=0.10, breath=0.46)
        _place(buf, cry, at, gain=0.88, pan=-0.05)
        if at + ln - 0.18 < dur - 0.35:
            _place(buf, _breath_gasp(rng, 0.24, "inhale", scale=1.18), at + ln - 0.12, gain=0.55)
    return _norm_stereo(_reverb(buf, wet=0.24, space="small"), -1.2)


# =====================================================================
# 08_horror_voices_and_whispers/ (16 neural horror voices & vocalizations)
# =====================================================================

def _render_voice_clip(st_voice: np.ndarray, total_pad_end: float = 0.85, target_db: float = -1.2) -> np.ndarray:
    pad = np.vstack([st_voice, np.zeros((int(total_pad_end * SR), 2), dtype=np.float64)])
    return _norm_stereo(pad, target_db)


def voice_ghost_behind_you(rng) -> np.ndarray:
    mono = _speak_mono("Don't... look... behind you.", voice="af_bella", speed=0.80)
    wh = _whisperize(mono, rng) * 0.86 + _filt(mono, 260.0, 2600.0) * 0.22
    st = np.column_stack([wh, np.roll(wh, int(0.012 * SR)) * 0.92])
    pre = _reverse_pre_echo(st, lead_s=0.65, wet=0.65, level=0.35)
    return _render_voice_clip(_reverb(pre, wet=0.48, space="cavern"), 1.0, -1.2)


def voice_child_let_me_in(rng) -> np.ndarray:
    mono = _speak_mono("Please... let me inside.", voice="af_sky", speed=0.78)
    shifted = _pitch_keep_len(mono, 1.5)
    dry_st = _pan_stereo(shifted, -0.10)
    wh = _pan_stereo(_whisperize(mono, rng) * 0.30, 0.14)
    m = min(dry_st.shape[0], wh.shape[0])
    mix = dry_st[:m] + wh[:m]
    pre = _reverse_pre_echo(mix, lead_s=0.55, wet=0.62, level=0.26)
    return _render_voice_clip(_reverb(pre, wet=0.46, space="cavern"), 1.1, -1.2)


def voice_demon_get_out(rng) -> np.ndarray:
    mono = _speak_mono("Get... out... now.", voice="am_puck", speed=0.78)
    low1 = _pitch_keep_len(mono, -5.0)
    low2 = _pitch_keep_len(mono, -10.5)
    growl = _soft_clip(low1 * 0.72 + low2 * 0.78 + _filt(mono, 180.0, 3200.0) * 0.35, 1.8)
    st = np.column_stack([growl, np.roll(low2, int(0.008 * SR)) * 0.85 + low1 * 0.45])
    pre = _reverse_pre_echo(st, lead_s=0.60, wet=0.70, level=0.32)
    n = pre.shape[0]; tt = np.arange(n) / SR
    sub = np.sin(2 * np.pi * 48.0 * tt) * np.exp(-tt / 2.2) * 0.25
    pre[:, 0] += sub; pre[:, 1] += sub
    return _render_voice_clip(_reverb(pre, wet=0.50, space="cavern"), 1.15, -0.8)


def voice_whisper_hello_is_anyone_there(rng) -> np.ndarray:
    mono = _speak_mono("Hello?... Is someone there?", voice="af_bella", speed=0.90)
    n_lead = int(0.32 * SR)
    gasp = _breath_gasp(rng, 0.28, "inhale", scale=1.15) * 0.55
    speech = _filt(mono, 160.0, 6500.0)
    m = np.concatenate([np.zeros(n_lead), speech])
    _g = np.pad(gasp, (0, max(0, len(m) - len(gasp))))[:len(m)]
    st = _pan_stereo(m + _g * 0.55, 0.0)
    return _render_voice_clip(_reverb(st, wet=0.38, space="hall"), 0.9, -1.5)


def voice_man_panicked_run(rng) -> np.ndarray:
    mono = _speak_mono("Run! Run right now, don't stop!", voice="am_adam", speed=1.18)
    st = _pan_stereo(mono, 0.0)
    buf = np.zeros((st.shape[0] + int(0.8 * SR), 2), dtype=np.float64)
    _place(buf, _breath_gasp(rng, 0.16, "inhale", scale=1.0), 0.02, gain=0.55)
    _place(buf, st, 0.18, gain=1.0)
    return _norm_stereo(_reverb(buf, wet=0.28, space="small"), -1.0)


def voice_narrator_it_was_never_empty(rng) -> np.ndarray:
    mono = _speak_mono("You locked the door... but something was already inside.", voice="af_nicole", speed=1.02)
    # Warm dark cinema presence without drowning narration clarity
    warm = mono + _filt(mono, 90.0, 260.0) * 0.22
    st = _pan_stereo(warm, 0.0)
    return _render_voice_clip(_reverb(st, wet=0.22, space="small"), 0.9, -1.2)


def voice_oldman_dont_answer_door(rng) -> np.ndarray:
    mono = _speak_mono("Whatever knocks after midnight... do not open that door.", voice="am_santa", speed=0.90)
    gravel = _pitch_keep_len(mono, -1.5)
    st = _pan_stereo(gravel, -0.05)
    return _render_voice_clip(_reverb(st, wet=0.34, space="hall"), 0.95, -1.2)


def voice_oldlady_i_saw_its_face(rng) -> np.ndarray:
    mono = _speak_mono("I saw it standing by the window... watching us.", voice="bf_lily", speed=0.92)
    tt = np.arange(len(mono)) / SR
    tremor = mono * (0.90 + 0.10 * np.sin(2 * np.pi * 6.8 * tt))
    return _render_voice_clip(_reverb(_pan_stereo(tremor, 0.05), wet=0.36, space="hall"), 0.95, -1.2)


def voice_radio_911_distress(rng) -> np.ndarray:
    mono = _speak_mono("Something is inside my house! Please hurry!", voice="af_bella", speed=1.14)
    rad = _radio_eq(mono, rng)
    return _render_voice_clip(_reverb(_pan_stereo(rad, 0.0), wet=0.22, space="small"), 0.65, -1.0)


def voice_counting_one_two_three(rng) -> np.ndarray:
    p1 = _speak_mono("One... two... three...", voice="af_sky", speed=0.76)
    p2_raw = _speak_mono("I found you.", voice="am_puck", speed=0.80)
    p2_low = _pitch_keep_len(p2_raw, -5.5) + _whisperize(p2_raw, rng) * 0.45
    gap = np.zeros(int(0.45 * SR), dtype=np.float64)
    l_ch = np.concatenate([p1 * 0.85, gap, p2_low])
    r_ch = np.concatenate([np.roll(p1, int(0.014 * SR)) * 0.85, gap, np.roll(p2_low, -int(0.008 * SR))])
    st = _reverse_pre_echo(np.column_stack([l_ch, r_ch]), lead_s=0.40, wet=0.60, level=0.24)
    return _render_voice_clip(_reverb(st, wet=0.48, space="cavern"), 1.0, -1.0)


def voice_ghost_help_me_echo(rng) -> np.ndarray:
    mono = _speak_mono("Help me... please help me...", voice="af_nova", speed=0.84)
    ghost = _whisperize(mono, rng) * 0.55 + _filt(mono, 320.0, 3400.0) * 0.65
    n = len(ghost); tt = np.arange(n) / SR
    pan_sweep = np.linspace(0.55, -0.55, n)
    ang = (pan_sweep + 1.0) * 0.25 * np.pi
    st = np.column_stack([ghost * np.cos(ang), ghost * np.sin(ang)])
    return _render_voice_clip(_reverb(st, wet=0.58, space="cavern"), 1.15, -1.2)


def voice_demon_you_cant_escape(rng) -> np.ndarray:
    txt = "There is nowhere to hide... we see you."
    main = _speak_mono(txt, voice="am_puck", speed=0.82)
    wh_raw = _speak_mono(txt, voice="af_bella", speed=0.84)
    d_low = _pitch_keep_len(main, -7.0)
    wh_l = _whisperize(wh_raw, rng)
    wh_r = np.roll(_whisperize(wh_raw, rng), int(0.025 * SR))
    m = min(len(d_low), len(wh_l), len(wh_r))
    l_ch = d_low[:m] * 0.78 + wh_l[:m] * 0.62
    r_ch = np.roll(d_low[:m], int(0.010 * SR)) * 0.78 + wh_r[:m] * 0.62
    pre = _reverse_pre_echo(np.column_stack([l_ch, r_ch]), lead_s=0.65, wet=0.65, level=0.30)
    return _render_voice_clip(_reverb(pre, wet=0.50, space="cavern"), 1.1, -1.0)


def voice_creepy_child_giggle(rng) -> np.ndarray:
    dur = 2.8
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Fragmented eerie staccato childlike giggle syllables ascending/descending
    syllables = [(0.15, 0.14, 590.0), (0.34, 0.13, 660.0), (0.52, 0.15, 720.0), (0.76, 0.13, 620.0), (0.96, 0.18, 540.0), (1.30, 0.16, 680.0), (1.52, 0.22, 560.0)]
    for idx, (at, ln, f_val) in enumerate(syllables):
        m = int(ln * SR); tm = np.arange(m) / SR
        f0 = f_val + 45.0 * np.sin(np.pi * tm / ln)
        env = np.sin(np.pi * tm / ln) ** 1.5
        syl = _vocal_glottal_scream(rng, f0, env, scale=1.36, vowel_a="eh", vowel_b="ah", grit=0.08, subharm=0.04, breath=0.45, n_harm=10)
        _place(buf, syl, at, gain=0.88 - 0.05 * idx, pan=-0.22 + 0.07 * idx)
    return _norm_stereo(_reverb(buf, wet=0.52, space="cavern"), -1.2)


def voice_manic_sinister_laugh(rng) -> np.ndarray:
    dur = 3.2
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Slow menacing low chuckles swelling into sinister madness
    bursts = [(0.10, 0.22, 165.0), (0.42, 0.22, 180.0), (0.74, 0.24, 198.0), (1.06, 0.25, 225.0), (1.40, 0.28, 250.0), (1.76, 0.36, 210.0)]
    for idx, (at, ln, f_val) in enumerate(bursts):
        m = int(ln * SR); tm = np.arange(m) / SR
        f0 = f_val - 28.0 * (tm / ln) + 12.0 * np.sin(2 * np.pi * 6.0 * tm)
        env = np.sin(np.pi * tm / ln) ** 1.25
        syl = _vocal_glottal_scream(rng, f0, env, scale=0.92, vowel_a="ah", vowel_b="oh", grit=0.28, subharm=0.24, breath=0.35, n_harm=14)
        _place(buf, syl, at, gain=0.72 + 0.05 * idx, pan=0.05 if idx % 2 else -0.05)
    return _norm_stereo(_reverb(buf, wet=0.42, space="hall"), -1.0)


def voice_eerie_humming_lullaby(rng) -> np.ndarray:
    dur = 10.0
    n = int(dur * SR)
    buf = np.zeros((n, 2), dtype=np.float64)
    # Haunting C-minor lullaby hum (C4 - Eb4 - G4 - F#4 - F4 - Eb4 - C4)
    notes = [
        (0.2, 1.3, 261.63), (1.6, 1.2, 311.13), (2.9, 1.5, 392.00),
        (4.5, 1.3, 369.99), (5.9, 1.2, 349.23), (7.2, 1.8, 311.13),
    ]
    for at, ln, f_val in notes:
        m = int(ln * SR); tm = np.arange(m) / SR
        f0 = f_val * (1.0 + 0.008 * np.sin(2 * np.pi * 5.1 * tm))
        env = np.minimum(1.0, tm / 0.18) * np.minimum(1.0, (ln - tm) / 0.25)
        hum = _vocal_glottal_scream(rng, f0, env, scale=1.18, vowel_a="mm", vowel_b="uh", grit=0.04, subharm=0.02, breath=0.38, jitter=0.012, n_harm=10)
        _place(buf, hum, at, gain=0.82, pan=-0.08)
    buf += _sub_drone(n, 65.41, seed=815) * 0.08
    buf = _loop_seamless(_reverb(buf, wet=0.52, space="cavern"), 2.0)
    return _norm_stereo(buf, -1.8)


def voice_frantic_panic_breathing(rng) -> np.ndarray:
    dur = 5.5
    n = int(dur * SR); tt = np.arange(n) / SR
    buf = np.zeros((n, 2), dtype=np.float64)
    at = 0.08
    for i in range(7):
        in_len = max(0.22, 0.34 - 0.015 * i)
        ex_len = max(0.24, 0.36 - 0.015 * i)
        inh = _breath_gasp(rng, in_len, "inhale", scale=1.14)
        exh = _breath_gasp(rng, ex_len, "exhale", scale=1.14)
        # Faint shaky vocal-cord tremor inside exhale
        m = len(exh); tm = np.arange(m) / SR
        f0 = np.full(m, 290.0) - 50.0 * (tm / ex_len)
        trem = _vocal_glottal_scream(rng, f0, np.sin(np.pi * tm / ex_len) ** 2.0, scale=1.14, vowel_a="uh", vowel_b="uh", grit=0.08, subharm=0.0, breath=0.65, n_harm=6) * 0.18
        _place(buf, inh, at, gain=0.88)
        _place(buf, exh + trem, at + in_len + 0.03, gain=0.94)
        at += in_len + ex_len + 0.06
    return _norm_stereo(_reverb(buf, wet=0.22, space="small"), -1.2)


# =====================================================================
# CATALOG & RENDERER
# =====================================================================

CATALOG: List[Tuple[str, str, Callable, int, bool, str]] = [
    # category, name, builder, seed, loopable, description
    ("01_background_music", "01_bgm_scroll_kaos_horror_theme", bgm_scroll_kaos_horror_theme, 101, True, "Dark minor drone + eerie celesta bells + cold air (story/music.wav theme)"),
    ("01_background_music", "02_bgm_mystery_investigation", bgm_mystery_investigation, 102, True, "Hypnotic Dorian pluck + felt piano bass + subtle clock tick mystery BGM"),
    ("01_background_music", "03_bgm_cursed_music_box_lullaby", bgm_cursed_music_box_lullaby, 103, True, "Detuned antique C-minor music box melody + hollow wind pad"),
    ("01_background_music", "04_bgm_midnight_teaser_tension", bgm_midnight_teaser_tension, 104, True, "Muffled heartbeat pulse + anxious ostinato ideal for 30s YouTube teasers"),
    ("01_background_music", "05_bgm_deep_abyss_dread_drone", bgm_deep_abyss_dread_drone, 105, True, "Deep 41 Hz cavern sub drone + shimmering minor tension pad"),
    ("01_background_music", "06_bgm_reel_underscore_clean", bgm_reel_underscore_clean, 106, True, "Clean sub+pad underscore recessed in speech midrange for Reels/Shorts"),
    ("01_background_music", "07_bgm_ending_outro_cold_reflection", bgm_ending_outro_cold_reflection, 107, False, "24s cold reflective piano outro for ending question screen"),

    ("02_mystery_and_suspense", "01_mystery_clue_discovered", mystery_clue_discovered, 201, False, "Reverse chime bloom into mysterious minor-9th chord + sub swell"),
    ("02_mystery_and_suspense", "02_mystery_strange_revelation", mystery_strange_revelation, 202, False, "Eerie felt-piano tritone / minor-2nd dyad + glass shimmer decay"),
    ("02_mystery_and_suspense", "03_mystery_eerie_plot_twist_sting", mystery_eerie_plot_twist_sting, 203, False, "Reverse cymbal inhale into deep resonant piano twist slam"),
    ("02_mystery_and_suspense", "04_mystery_grand_clock_paranoia_loop", mystery_grand_clock_paranoia_loop, 204, True, "Echoing hollow grandfather clock tick-tock over low dread drone"),
    ("02_mystery_and_suspense", "05_mystery_unsolved_question_chord", mystery_unsolved_question_chord, 205, False, "Unresolved haunting piano chord sting for cliffhangers"),
    ("02_mystery_and_suspense", "06_mystery_phantom_radio_anomaly", mystery_phantom_radio_anomaly, 206, False, "Static radio interference with ghosted minor melody bleeding through"),
    ("02_mystery_and_suspense", "07_mystery_shadow_movement_whoosh", mystery_shadow_movement_whoosh, 207, False, "Dark stereo shadow pass-by swoosh with chest sub tremor"),

    ("03_jumpscares_and_shocks", "01_jumpscare_full_monster_lunge", jumpscare_full_monster_lunge, 301, False, "0.55s vacuum hush -> full screech cluster + thunderous sub slam"),
    ("03_jumpscares_and_shocks", "02_jumpscare_instant_shock_hit", jumpscare_instant_shock_hit, 302, False, "Zero-warning instantaneous horror shriek + chest kick slam"),
    ("03_jumpscares_and_shocks", "03_jumpscare_door_slam_terrors", jumpscare_door_slam_terrors, 303, False, "Heavy echoing iron/wood door slam + lingering ringing tension"),
    ("03_jumpscares_and_shocks", "04_jumpscare_mirror_shatter_sting", jumpscare_mirror_shatter_sting, 304, False, "High flash shriek + shattering mirror glass + sub impact"),
    ("03_jumpscares_and_shocks", "05_jumpscare_monster_growl_roar", jumpscare_monster_growl_roar, 305, False, "Chest-shaking monster guttural roar + jagged formant rasp"),
    ("03_jumpscares_and_shocks", "06_jumpscare_sub_bass_bwam_drop", jumpscare_sub_bass_bwam_drop, 306, False, "Cinema sub-bass floor collapse dropping 92 Hz -> 22 Hz"),
    ("03_jumpscares_and_shocks", "07_jumpscare_violin_shriek_psycho", jumpscare_violin_shriek_psycho, 307, False, "Triple jagged dissonant high-string stabs over low hit"),

    ("04_risers_and_tension", "01_riser_dread_climb_4s", riser_dread_climb_4s, 401, False, "4s climbing dissonant dread swell cutting cleanly at peak"),
    ("04_risers_and_tension", "02_riser_panic_fast_2s", riser_panic_fast_2s, 402, False, "2s urgent screaming tension riser for quick scare cuts"),
    ("04_risers_and_tension", "03_hush_silence_suck_in", hush_silence_suck_in, 403, False, "Vacuum pull dropping cleanly into 0.55s pre-jumpscare silence"),
    ("04_risers_and_tension", "04_heartbeat_slow_dread_12s", heartbeat_slow_dread_12s, 404, True, "Slow anxious echoing double-thump heartbeat (loopable)"),
    ("04_risers_and_tension", "05_heartbeat_fast_panic_12s", heartbeat_fast_panic_12s, 405, False, "Accelerating panicked chase heartbeat"),
    ("04_risers_and_tension", "06_reverse_cymbal_transition", reverse_cymbal_transition, 406, False, "Reverse wash transition landing on dark bell & sub hit"),

    ("05_ambience_backgrounds", "01_amb_haunted_house_room_tone", amb_haunted_house_room_tone, 501, True, "20s dark indoor house stillness + 38 Hz air pressure (loopable)"),
    ("05_ambience_backgrounds", "02_amb_midnight_wind_howling", amb_midnight_wind_howling, 502, True, "20s cold howling stereo night wind gusts (loopable)"),
    ("05_ambience_backgrounds", "03_amb_basement_drips_cavern", amb_basement_drips_cavern, 503, True, "20s damp cellar room tone + echoing water drips (loopable)"),
    ("05_ambience_backgrounds", "04_amb_forest_crickets_eerie_night", amb_forest_crickets_eerie_night, 504, True, "20s eerie night air + sparse nocturnal chirps (loopable)"),
    ("05_ambience_backgrounds", "05_amb_intense_terror_pressure", amb_intense_terror_pressure, 505, True, "20s heavy dread sub + high nerve shimmer + slow pulse (loopable)"),

    ("06_horror_sfx_cues", "01_sfx_heavy_door_creak", sfx_heavy_door_creak, 601, False, "Slow rusty hinge groan opening in dark hall"),
    ("06_horror_sfx_cues", "02_sfx_three_knocks_wood", sfx_three_knocks_wood, 602, False, "Three deliberate hollow knocks on a wooden door"),
    ("06_horror_sfx_cues", "03_sfx_footsteps_slow_approach", sfx_footsteps_slow_approach, 603, False, "Five slow creeping footsteps approaching left-to-center"),
    ("06_horror_sfx_cues", "04_sfx_footsteps_running_chase", sfx_footsteps_running_chase, 604, False, "Urgent panicked footsteps running down hallway"),
    ("06_horror_sfx_cues", "05_sfx_close_breathing_behind", sfx_close_breathing_behind, 605, False, "Uncomfortably close shaky inhale/exhale behind listener"),
    ("06_horror_sfx_cues", "06_sfx_ghostly_whispers", sfx_ghostly_whispers, 606, False, "Eerie stereo syllable-shaped whisper panning left/right"),
    ("06_horror_sfx_cues", "07_sfx_distant_scream", sfx_distant_scream, 607, False, "Horrified muffled scream heard from down the corridor"),
    ("06_horror_sfx_cues", "08_sfx_glass_shatter", sfx_glass_shatter, 608, False, "Breaking window / mirror bursting into crystalline shards"),
    ("06_horror_sfx_cues", "09_sfx_metal_blade_scrape", sfx_metal_blade_scrape, 609, False, "Sharp metal scraped slowly across stone"),
    ("06_horror_sfx_cues", "10_sfx_church_bell_toll", sfx_church_bell_toll, 610, False, "Heavy ominous cathedral bell toll with cavernous decay"),
    ("06_horror_sfx_cues", "11_sfx_vinyl_vhs_static_glitch", sfx_vinyl_vhs_static_glitch, 611, False, "Analog VHS tracking tear & 60 Hz electrical static pop"),
    ("06_horror_sfx_cues", "12_sfx_body_thud_fall", sfx_body_thud_fall, 612, False, "Heavy dull thud collapsing onto wooden floor"),
    ("06_horror_sfx_cues", "13_sfx_phone_vibrate_table", sfx_phone_vibrate_table, 613, False, "Late-night phone buzz-buzz vibrating on wooden table"),
    ("06_horror_sfx_cues", "14_sfx_floorboard_groan", sfx_floorboard_groan, 614, False, "Single tense wooden floorboard groaning under weight"),

    ("07_screaming_sounds", "01_scream_female_pure_terror", scream_female_pure_terror, 701, False, "Sharp panic gasp into piercing woman's full-throat terror scream"),
    ("07_screaming_sounds", "02_scream_male_agony_pain", scream_male_agony_pain, 702, False, "Deep visceral male scream of agony with chest break & exhale"),
    ("07_screaming_sounds", "03_scream_sudden_shock_yelp", scream_sudden_shock_yelp, 703, False, "Explosive jumpscare female shriek cut off into sudden dead silence"),
    ("07_screaming_sounds", "04_scream_male_sudden_startle", scream_male_sudden_startle, 704, False, "Instantaneous startled man's shout-scream for tight scare cuts"),
    ("07_screaming_sounds", "05_scream_child_ghost_wail", scream_child_ghost_wail, 705, False, "Haunting fragile childlike ghost shriek echoing in cavern"),
    ("07_screaming_sounds", "06_scream_banshee_supernatural", scream_banshee_supernatural, 706, False, "Unnatural supernatural banshee shriek with metallic harmonic tail"),
    ("07_screaming_sounds", "07_scream_demonic_possessed_roar", scream_demonic_possessed_roar, 707, False, "Possessed dual-layer scream blending human shriek + 78 Hz demon roar"),
    ("07_screaming_sounds", "08_scream_distant_corridor_echo", scream_distant_corridor_echo, 708, False, "Terrified woman's scream echoing down a long dark hallway"),
    ("07_screaming_sounds", "09_scream_behind_closed_door", scream_behind_closed_door, 709, False, "Desperate muffled screaming + frantic pounding behind locked door"),
    ("07_screaming_sounds", "10_scream_falling_into_abyss", scream_falling_into_abyss, 710, False, "Doppler-falling scream dropping -9 semitones into abyss"),
    ("07_screaming_sounds", "11_scream_choking_struggle_gasp", scream_choking_struggle_gasp, 711, False, "Constricted strangled struggle breaking into ragged desperate gasp"),
    ("07_screaming_sounds", "12_scream_nightmare_wake_gasp", scream_nightmare_wake_gasp, 712, False, "Violent sleep-paralysis waking gasp + shaky terrified exhale"),
    ("07_screaming_sounds", "13_scream_crowd_mass_panic", scream_crowd_mass_panic, 713, False, "Wide stereo overlapping crowd panic screams in large hall"),
    ("07_screaming_sounds", "14_scream_crying_sobbing_breakdown", scream_crying_sobbing_breakdown, 714, False, "Terrified choking sobs & trembling breath breaking into wail"),

    ("08_horror_voices_and_whispers", "01_voice_ghost_behind_you", voice_ghost_behind_you, 801, False, "Reverse-reverb whisper: 'Don't look behind you...' (af_bella)"),
    ("08_horror_voices_and_whispers", "02_voice_child_let_me_in", voice_child_let_me_in, 802, False, "Eerie slow child ghost voice: 'Please... let me inside.' (af_sky)"),
    ("08_horror_voices_and_whispers", "03_voice_demon_get_out", voice_demon_get_out, 803, False, "Deep layered demonic entity voice: 'Get... out... now.' (am_puck)"),
    ("08_horror_voices_and_whispers", "04_voice_whisper_hello_is_anyone_there", voice_whisper_hello_is_anyone_there, 804, False, "Tense shaky protagonist asking: 'Hello?... Is someone there?'"),
    ("08_horror_voices_and_whispers", "05_voice_man_panicked_run", voice_man_panicked_run, 805, False, "Urgent breathless warning: 'Run! Run right now, don't stop!'"),
    ("08_horror_voices_and_whispers", "06_voice_narrator_it_was_never_empty", voice_narrator_it_was_never_empty, 806, False, "Dark Scroll Kaos narrator hook: 'You locked the door... but something was already inside.'"),
    ("08_horror_voices_and_whispers", "07_voice_oldman_dont_answer_door", voice_oldman_dont_answer_door, 807, False, "Ominous old man warning: 'Whatever knocks after midnight... do not open that door.'"),
    ("08_horror_voices_and_whispers", "08_voice_oldlady_i_saw_its_face", voice_oldlady_i_saw_its_face, 808, False, "Trembling old woman: 'I saw it standing by the window... watching us.'"),
    ("08_horror_voices_and_whispers", "09_voice_radio_911_distress", voice_radio_911_distress, 809, False, "Static-filtered 911/walkie distress call: 'Something is inside my house! Please hurry!'"),
    ("08_horror_voices_and_whispers", "10_voice_counting_one_two_three", voice_counting_one_two_three, 810, False, "Child countdown ('One... two... three...') flipping to demon 'I found you.'"),
    ("08_horror_voices_and_whispers", "11_voice_ghost_help_me_echo", voice_ghost_help_me_echo, 811, False, "Spectral panning pleading voice: 'Help me... please help me...'"),
    ("08_horror_voices_and_whispers", "12_voice_demon_you_cant_escape", voice_demon_you_cant_escape, 812, False, "Twin entity + binaural whispers: 'There is nowhere to hide... we see you.'"),
    ("08_horror_voices_and_whispers", "13_voice_creepy_child_giggle", voice_creepy_child_giggle, 813, False, "Fragmented creepy childlike giggle echoing across dark hall"),
    ("08_horror_voices_and_whispers", "14_voice_manic_sinister_laugh", voice_manic_sinister_laugh, 814, False, "Low ominous entity chuckle rising into unsettling sinister laugh"),
    ("08_horror_voices_and_whispers", "15_voice_eerie_humming_lullaby", voice_eerie_humming_lullaby, 815, True, "Haunting soft minor ghost humming lullaby (loopable)"),
    ("08_horror_voices_and_whispers", "16_voice_frantic_panic_breathing", voice_frantic_panic_breathing, 816, False, "Fast trembling panicked breathing with shaky fearful exhales"),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="voice", help="Output folder name (default: voice)")
    ap.add_argument("--ffmpeg", default="ffmpeg", help="FFmpeg binary path for MP3 conversion")
    ap.add_argument("--models", default="", help="Folder holding kokoro-v1.0.onnx and voices-v1.0.bin")
    ap.add_argument("--no-mp3", action="store_true", help="Skip MP3 encoding")
    args = ap.parse_args()

    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    kokoro_active = _init_kokoro(args.models)
    print(f"Neural Kokoro voice engine active: {kokoro_active}")

    has_ffmpeg = False
    if not args.no_mp3:
        try:
            subprocess.run([args.ffmpeg, "-version"], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            has_ffmpeg = True
        except Exception:
            has_ffmpeg = False

    manifest_items = []
    readme_lines = [
        "# Voice, Screams & Horror/Mystery Sound Pack",
        "",
        "Rendered cleanly at **48 kHz Stereo** (`.wav` lossless + `.mp3` 320 kbps).",
        "Includes BGM (`01_`), mystery stings (`02_`), jumpscares (`03_`), risers (`04_`), ambiences (`05_`), SFX (`06_`), screams (`07_`), and horror voices & whispers (`08_`).",
        "Drop any track from `01_background_music/` straight into `story/music.wav` in your Scroll Kaos / 3D-POV project to replace the default music bed!",
        "",
        "## Track Index",
        "",
    ]
    current_cat = None

    for cat, name, builder, seed, loopable, desc in CATALOG:
        cat_dir = out_dir / cat
        cat_dir.mkdir(parents=True, exist_ok=True)

        rng = np.random.default_rng(seed)
        audio = builder(rng)
        wav_path = cat_dir / f"{name}.wav"
        sf.write(str(wav_path), audio, SR, subtype="PCM_16")

        mp3_rel = None
        if has_ffmpeg:
            mp3_path = cat_dir / f"{name}.mp3"
            subprocess.run(
                [args.ffmpeg, "-y", "-i", str(wav_path), "-codec:a", "libmp3lame", "-b:a", "320k", str(mp3_path)],
                check=True,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            mp3_rel = f"{cat}/{name}.mp3"

        dur_s = round(audio.shape[0] / SR, 2)
        rms = float(np.sqrt(np.mean(np.square(audio, dtype=np.float64)) + 1e-12))
        peak = float(np.max(np.abs(audio)) + 1e-12)
        rms_db = round(20.0 * np.log10(rms), 2)
        peak_db = round(20.0 * np.log10(peak), 2)

        manifest_items.append({
            "category": cat,
            "name": name,
            "wav": f"{cat}/{name}.wav",
            "mp3": mp3_rel,
            "duration_sec": dur_s,
            "rms_dbfs": rms_db,
            "peak_dbfs": peak_db,
            "loopable": loopable,
            "description": desc,
        })

        if cat != current_cat:
            current_cat = cat
            readme_lines.append(f"### `{cat}/`")
            readme_lines.append("")
        readme_lines.append(f"- **{name}** (`{dur_s:.1f}s`, peak `{peak_db} dBFS`{', loopable' if loopable else ''}): {desc}")

        print(f"Rendered {cat}/{name}.wav ({dur_s:.2f}s | peak {peak_db} dBFS | rms {rms_db} dBFS)")

    (out_dir / "manifest.json").write_text(json.dumps({
        "sample_rate": SR,
        "channels": 2,
        "kokoro_active": kokoro_active,
        "count": len(manifest_items),
        "tracks": manifest_items,
    }, indent=2), encoding="utf-8")
    (out_dir / "README.md").write_text("\n".join(readme_lines) + "\n", encoding="utf-8")
    print(f"\nDone: rendered {len(manifest_items)} tracks into {out_dir} (mp3={'yes' if has_ffmpeg else 'no'}, kokoro={kokoro_active}).")


if __name__ == "__main__":
    main()

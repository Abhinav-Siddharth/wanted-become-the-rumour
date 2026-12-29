"""
Mixes a crisp 48kHz stereo soundtrack for WANTED's gameplay demo/trailer:
- Adaptive D-harmonic-minor thriller stealth score (pizzicato bass, plucked lute, eerie pad)
- Transitions into 148 BPM war-drum & brass chase score when Hunter Horn / Ward II+ hit
- Playful cartoon-mischief musical stingers on prop topple, squeak, dodge-roll, seal blast
- Real baked Gemini 3.8 TTS villager & Hunter WAV voice clips synced to cues.json
"""
import json
import math
import os
import random
import struct
import sys
import wave

SR = 48000

def read_wav_mono(path):
    if not os.path.exists(path):
        return []
    with wave.open(path, "rb") as w:
        ch = w.getnchannels()
        sw = w.getsampwidth()
        rate = w.getframerate()
        raw = w.readframes(w.getnframes())
    if sw != 2:
        return []
    samples = struct.unpack(f"<{len(raw)//2}h", raw)
    mono = []
    if ch == 1:
        mono = [s / 32768.0 for s in samples]
    else:
        for i in range(0, len(samples), ch):
            mono.append(sum(samples[i:i+ch]) / (ch * 32768.0))
    if rate != SR and len(mono) > 1:
        # Linear resample to 48kHz
        out_len = int(len(mono) * SR / rate)
        res = []
        ratio = rate / SR
        for i in range(out_len):
            pos = i * ratio
            idx = int(pos)
            frac = pos - idx
            a = mono[idx]
            b = mono[min(len(mono) - 1, idx + 1)]
            res.append(a + (b - a) * frac)
        return res
    return mono

def mix_at(buf_l, buf_r, samples, start_sec, gain=1.0, pan=0.0):
    if not samples:
        return
    start_i = int(start_sec * SR)
    gl = gain * min(1.0, 1.0 - pan * 0.5)
    gr = gain * min(1.0, 1.0 + pan * 0.5)
    n = len(buf_l)
    for i, s in enumerate(samples):
        idx = start_i + i
        if 0 <= idx < n:
            buf_l[idx] += s * gl
            buf_r[idx] += s * gr

def gen_pluck(freq, dur, amp=0.22, bright=False):
    n = int(dur * SR)
    out = []
    for i in range(n):
        t = i / SR
        env = math.exp(-t * (6.5 if bright else 4.8)) * min(1.0, t / 0.004)
        s = math.sin(2 * math.pi * freq * t)
        s += (0.42 if bright else 0.28) * math.sin(4 * math.pi * freq * t) * math.exp(-t * 10)
        if bright:
            s += 0.16 * math.sin(6 * math.pi * freq * t) * math.exp(-t * 14)
        out.append(s * env * amp)
    return out

def gen_brass_stab(freq, dur, amp=0.2):
    n = int(dur * SR)
    out = []
    for i in range(n):
        t = i / SR
        env = min(1.0, t / 0.012) * math.exp(-t * 5.2)
        s = 0.0
        for h in (1, 2, 3, 4):
            s += (1.0 / h) * math.sin(2 * math.pi * freq * h * t)
        out.append(math.tanh(s * 0.9) * env * amp)
    return out

def gen_drum(start_f, end_f, dur, amp=0.32):
    n = int(dur * SR)
    phase = 0.0
    out = []
    for i in range(n):
        t = i / SR
        f = end_f + (start_f - end_f) * math.exp(-t * 22)
        phase += 2 * math.pi * f / SR
        env = math.exp(-t * 14)
        out.append(math.sin(phase) * env * amp)
    return out

def gen_hat(dur, amp=0.11):
    n = int(dur * SR)
    out = []
    prev = 0.0
    for i in range(n):
        t = i / SR
        w = random.uniform(-1, 1)
        hp = w - prev
        prev = w
        out.append(hp * math.exp(-t * 36) * amp)
    return out

def gen_mischief_riff():
    notes = [(174.61, 0.0, 0.09), (185.0, 0.065, 0.09), (196.0, 0.13, 0.1), (293.66, 0.21, 0.18)]
    out = [0.0] * int(0.45 * SR)
    for freq, delay, dur in notes:
        p = gen_pluck(freq, dur, amp=0.34, bright=True)
        si = int(delay * SR)
        for i, v in enumerate(p):
            if si + i < len(out):
                out[si + i] += v
    return out

def gen_dodge_sting():
    notes = [(587.33, 0.0, 0.08), (698.46, 0.065, 0.08), (880.0, 0.13, 0.2)]
    out = [0.0] * int(0.4 * SR)
    for freq, delay, dur in notes:
        p = gen_pluck(freq, dur, amp=0.28, bright=True)
        si = int(delay * SR)
        for i, v in enumerate(p):
            if si + i < len(out):
                out[si + i] += v
    return out

def gen_slam_chord():
    out = [0.0] * int(1.6 * SR)
    for f, d in [(73.42, 0.0), (110.0, 0.05), (146.83, 0.1), (220.0, 0.15)]:
        b = gen_brass_stab(f, 1.35, amp=0.26)
        si = int(d * SR)
        for i, v in enumerate(b):
            if si + i < len(out):
                out[si + i] += v
    return out

def gen_horn():
    out = [0.0] * int(1.15 * SR)
    for f, d in [(146.83, 0.0), (220.0, 0.06)]:
        n = int(1.0 * SR)
        si = int(d * SR)
        for i in range(n):
            t = i / SR
            env = min(1.0, t / 0.08) * math.exp(-t * 1.45)
            s = sum((1.0 / h) * math.sin(2 * math.pi * f * h * t) for h in (1, 2, 3))
            if si + i < len(out):
                out[si + i] += math.tanh(s) * env * 0.28
    return out

def gen_bell():
    out = [0.0] * int(1.6 * SR)
    for f, a, dec in [(523.25, 0.25, 2.2), (1046.5, 0.14, 3.0), (1567.98, 0.08, 4.2)]:
        for i in range(len(out)):
            t = i / SR
            out[i] += math.sin(2 * math.pi * f * t) * math.exp(-t * dec) * a
    return out

def gen_chime_escape():
    notes = [587.33, 739.99, 880.0, 1174.66]
    out = [0.0] * int(2.2 * SR)
    for idx, f in enumerate(notes):
        si = int(idx * 0.11 * SR)
        p = gen_pluck(f, 1.4, amp=0.25, bright=True)
        for i, v in enumerate(p):
            if si + i < len(out):
                out[si + i] += v
    return out

def main():
    cues_path = sys.argv[1]
    out_wav = sys.argv[2]
    duration_sec = float(sys.argv[3])
    audio_dir = sys.argv[4]

    with open(cues_path, "r") as f:
        data = json.load(f)
    cues = data["cues"]

    chase_start = duration_sec * 0.58
    for c in cues:
        if c["kind"] in ("poster_slam", "ward_2", "hunter_horn"):
            chase_start = min(chase_start, c["atMs"] / 1000.0)

    n = int(duration_sec * SR)
    buf_l = [0.0] * n
    buf_r = [0.0] * n

    # 1. Adaptive Thriller Background Score (stealth -> chase)
    stealth_bass = [146.83, 0, 174.61, 164.81, 146.83, 0, 220.0, 207.65, 146.83, 174.61, 196.0, 207.65, 220.0, 0, 174.61, 164.81]
    stealth_pluck = [587.33, 0, 0, 523.25, 440.0, 0, 466.16, 0, 0, 440.0, 523.25, 0, 659.25, 0, 587.33, 0]
    chase_bass = [73.42, 73.42, 87.31, 73.42, 103.83, 73.42, 110.0, 87.31, 73.42, 73.42, 87.31, 103.83, 110.0, 116.54, 110.0, 82.41]
    chase_stab = [293.66, 0, 349.23, 0, 415.3, 0, 440.0, 0, 293.66, 0, 349.23, 0, 466.16, 440.0, 349.23, 329.63]

    t = 0.0
    step = 0
    while t < duration_sec:
        is_chase = t >= chase_start
        bpm = 148 if is_chase else 114
        step_dur = 60.0 / bpm / 2.0
        idx = step % 16

        fade = 1.0
        if t < 1.2:
            fade = t / 1.2
        elif t > duration_sec - 2.0:
            fade = max(0.0, (duration_sec - t) / 2.0)

        if not is_chase:
            bn = stealth_bass[idx]
            if bn > 0:
                mix_at(buf_l, buf_r, gen_pluck(bn, step_dur * 0.9, 0.14 * fade), t, 1.0, -0.15)
            pn = stealth_pluck[idx]
            if pn > 0:
                mix_at(buf_l, buf_r, gen_pluck(pn, step_dur * 0.72, 0.075 * fade, bright=True), t, 1.0, 0.25)
            if idx % 4 == 0:
                mix_at(buf_l, buf_r, gen_drum(92, 42, 0.13, 0.15 * fade), t)
            elif idx % 4 == 2:
                mix_at(buf_l, buf_r, gen_hat(0.035, 0.04 * fade), t, 1.0, 0.1)
        else:
            bn = chase_bass[idx]
            if bn > 0:
                mix_at(buf_l, buf_r, gen_brass_stab(bn, step_dur * 0.85, 0.18 * fade), t, 1.0, -0.12)
            sn = chase_stab[idx]
            if sn > 0:
                mix_at(buf_l, buf_r, gen_brass_stab(sn, step_dur * 0.6, 0.11 * fade), t, 1.0, 0.22)
            if idx % 4 == 0 or idx == 10:
                mix_at(buf_l, buf_r, gen_drum(130, 42, 0.14, 0.26 * fade), t)
            if idx % 2 == 1:
                mix_at(buf_l, buf_r, gen_hat(0.045, 0.06 * fade), t, 1.0, -0.2)

        t += step_dur
        step += 1

    # Soft eerie tension bed throughout
    for i in range(n):
        ts = i / SR
        swell = 0.02 + 0.015 * math.sin(ts * 0.7)
        s = math.sin(2 * math.pi * 73.42 * ts) * 0.7 + math.sin(2 * math.pi * 233.08 * ts) * 0.3
        buf_l[i] += s * swell
        buf_r[i] += s * swell

    # 2. Mix baked Gemini 3.8 TTS voices & funny interaction stingers at exact cue timestamps
    squeak = read_wav_mono(os.path.join(audio_dir, "squeak_note.wav"))
    v_baker = read_wav_mono(os.path.join(audio_dir, "voice_baker_1.wav"))
    v_merch = read_wav_mono(os.path.join(audio_dir, "voice_merchant_1.wav"))
    v_hunter_horn = read_wav_mono(os.path.join(audio_dir, "voice_hunter_horn.wav"))
    v_giggle = read_wav_mono(os.path.join(audio_dir, "imp_giggle.wav"))

    for c in cues:
        at = c["atMs"] / 1000.0
        k = c["kind"]
        if k in ("prop_lantern", "prop_flour"):
            mix_at(buf_l, buf_r, gen_mischief_riff(), at, 0.9, 0.0)
            mix_at(buf_l, buf_r, gen_drum(180, 62, 0.18, 0.24), at)
        elif k == "voice_baker":
            mix_at(buf_l, buf_r, v_baker, at, 0.85, -0.2)
        elif k == "squeak":
            mix_at(buf_l, buf_r, squeak, at, 0.85, 0.0)
        elif k == "voice_merchant":
            mix_at(buf_l, buf_r, v_merch, at, 0.8, 0.25)
        elif k == "poster_slam":
            mix_at(buf_l, buf_r, gen_slam_chord(), at, 0.95)
            mix_at(buf_l, buf_r, v_giggle, at + 0.55, 0.72, 0.1)
        elif k == "seal_blast":
            mix_at(buf_l, buf_r, gen_drum(190, 48, 0.35, 0.36), at)
            mix_at(buf_l, buf_r, gen_brass_stab(293.66, 0.45, 0.25), at)
        elif k == "dodge_roll":
            mix_at(buf_l, buf_r, gen_dodge_sting(), at, 0.82, 0.15)
        elif k == "ward_2":
            mix_at(buf_l, buf_r, gen_bell(), at, 0.88)
        elif k == "hunter_horn":
            mix_at(buf_l, buf_r, gen_horn(), at, 0.88)
            mix_at(buf_l, buf_r, v_hunter_horn, at + 0.4, 0.85, 0.2)
        elif k == "ward_3":
            mix_at(buf_l, buf_r, gen_slam_chord(), at, 0.85)
        elif k == "escape":
            mix_at(buf_l, buf_r, gen_chime_escape(), at, 0.95)

    # 3. Soft limiter & write 16-bit stereo WAV
    with wave.open(out_wav, "wb") as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        frames = bytearray()
        for i in range(n):
            l = max(-0.96, min(0.96, math.tanh(buf_l[i] * 0.95)))
            r = max(-0.96, min(0.96, math.tanh(buf_r[i] * 0.95)))
            frames += struct.pack("<hh", int(l * 32767), int(r * 32767))
        w.writeframes(frames)
    print(f"[mix] Wrote {out_wav} ({duration_sec:.2f}s stereo {SR}Hz)")

if __name__ == "__main__":
    main()

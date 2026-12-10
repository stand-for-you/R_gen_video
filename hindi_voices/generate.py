#!/usr/bin/env python3
"""Generate expressive Hindi character voices with AI4Bharat Indic Parler-TTS (Apache-2.0).

Usage (run with the venv that has parler_tts + torch):
  HF_HOME=/some/cache python generate.py            # make every missing clip
  python generate.py --only 02_aarav_hero:fear       # make / remake one clip
  python generate.py --force                         # remake everything

Output: <pack>/09_hindi_character_voices/<character>/<character>_<emotion>.wav (48 kHz stereo 16-bit)
        + .mp3 (320 kbps), and <out>/_results/<character|all>.json with duration/rms/peak per clip.
  python generate.py --character 01_dadi --out build   # one character (used by the CI matrix)
"""
import argparse, json, os, subprocess, sys, tempfile, time, zlib
import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.dirname(HERE)  # default: the folder above _tools
MODEL = "ai4bharat/indic-parler-tts"
PEAK_DBFS = -1.2


def ffmpeg(*args):
    subprocess.run(["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", *args], check=True)


def finish(raw, sr, fx, wav_path):
    """fx -> trim silence -> 48k stereo -> peak normalise -> wav + mp3. Returns metrics."""
    with tempfile.TemporaryDirectory() as td:
        src, mid = os.path.join(td, "a.wav"), os.path.join(td, "b.wav")
        sf.write(src, raw.astype(np.float32), sr)
        chain = [f for f in [
            "silenceremove=start_periods=1:start_threshold=-50dB",
            fx,
            "areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
            "apad=pad_dur=0.25",
            "aresample=48000",
        ] if f]
        ffmpeg("-i", src, "-af", ",".join(chain), "-ac", "2", "-c:a", "pcm_f32le", mid)
        y, _ = sf.read(mid, dtype="float32")
    peak = float(np.max(np.abs(y))) or 1.0
    y = y * (10 ** (PEAK_DBFS / 20) / peak)
    sf.write(wav_path, y, 48000, subtype="PCM_16")
    ffmpeg("-i", wav_path, "-c:a", "libmp3lame", "-b:a", "320k", wav_path[:-4] + ".mp3")
    rms = float(np.sqrt(np.mean(y ** 2)))
    return {"duration_sec": round(len(y) / 48000, 2),
            "rms_dbfs": round(20 * np.log10(max(rms, 1e-9)), 2),
            "peak_dbfs": PEAK_DBFS}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", help="character_id:emotion")
    ap.add_argument("--character", help="only this character id (one CI matrix job)")
    ap.add_argument("--out", help="output folder (default: folder above _tools)")
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    global OUT
    if a.out:
        OUT = os.path.abspath(a.out)

    cast = json.load(open(os.path.join(HERE, "cast.json"), encoding="utf-8"))
    res_path = os.path.join(OUT, "_results", f"{a.character or 'all'}.json")
    os.makedirs(os.path.dirname(res_path), exist_ok=True)
    results = json.load(open(res_path, encoding="utf-8")) if os.path.exists(res_path) else {}

    jobs = []
    for ch in cast["characters"]:
        if a.character and ch["id"] != a.character:
            continue
        for emo, tag, text, style in ch["lines"]:
            key = f"{ch['id']}:{emo}"
            if a.only and key != a.only:
                continue
            wav = os.path.join(OUT, ch["id"], f"{ch['id']}_{emo}.wav")
            if os.path.exists(wav) and not (a.force or a.only):
                continue
            jobs.append((key, ch, emo, tag, text, style, wav))
    if not jobs:
        print("nothing to do"); return

    import torch
    from parler_tts import ParlerTTSForConditionalGeneration
    from transformers import AutoTokenizer
    torch.set_num_threads(os.cpu_count() or 2)
    print("loading", MODEL, flush=True)
    model = ParlerTTSForConditionalGeneration.from_pretrained(MODEL, low_cpu_mem_usage=True).eval()
    tok = AutoTokenizer.from_pretrained(MODEL)
    dtok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
    sr = model.config.sampling_rate

    for i, (key, ch, emo, tag, text, style, wav) in enumerate(jobs, 1):
        desc = f"{ch['base']} {ch['speaker']} speaks {style}. The emotion is {tag}."
        t0 = time.time()
        torch.manual_seed(zlib.crc32(key.encode()))
        d = dtok(desc, return_tensors="pt")
        p = tok(text, return_tensors="pt")
        with torch.inference_mode():
            gen = model.generate(input_ids=d.input_ids, attention_mask=d.attention_mask,
                                 prompt_input_ids=p.input_ids, prompt_attention_mask=p.attention_mask)
        raw = gen.cpu().numpy().squeeze()
        os.makedirs(os.path.dirname(wav), exist_ok=True)
        m = finish(raw, sr, ch.get("fx"), wav)
        rel = os.path.relpath(wav, OUT)
        results[key] = {"character": ch["name"], "emotion": emo, "text": text, "speaker": ch["speaker"],
                        "description": desc, "wav": rel, "mp3": rel[:-4] + ".mp3", **m}
        json.dump(results, open(res_path, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
        print(f"[{i}/{len(jobs)}] {key} {m['duration_sec']}s in {time.time()-t0:.0f}s", flush=True)


if __name__ == "__main__":
    sys.exit(main())

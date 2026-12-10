#!/usr/bin/env python3
"""Merge per-character _results/*.json into manifest.json + README.md and verify every clip."""
import json, sys
from pathlib import Path
import soundfile as sf

out = Path(sys.argv[1])
cast = json.loads((Path(__file__).parent / "cast.json").read_text(encoding="utf-8"))
res = {}
for f in sorted((out / "_results").glob("*.json")):
    res.update(json.loads(f.read_text(encoding="utf-8")))

tracks, missing = [], []
for ch in cast["characters"]:
    for emo, *_ in ch["lines"]:
        key = f"{ch['id']}:{emo}"
        if key not in res:
            missing.append(key); continue
        t = res[key]
        wav, mp3 = out / t["wav"], out / t["mp3"]
        data, sr = sf.read(str(wav))
        assert sr == 48000 and data.ndim == 2 and data.shape[1] == 2, f"bad format {wav}"
        assert wav.stat().st_size > 1000 and mp3.stat().st_size > 1000, f"empty file {wav}"
        tracks.append({"category": "09_hindi_character_voices", "name": f"{ch['id']}_{emo}", **t})

manifest = {"sample_rate": 48000, "channels": 2, "engine": "ai4bharat/indic-parler-tts (Apache-2.0)",
            "count": len(tracks), "missing": missing, "tracks": tracks}
(out / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

lines = ["# Hindi Character Voices", "",
         "Expressive Hindi horror cast made with **AI4Bharat Indic Parler-TTS** (Apache-2.0: free forever, commercial use OK).",
         "48 kHz stereo `.wav` (16-bit) + `.mp3` 320 kbps, peak -1.2 dBFS. Each character keeps one speaker voice; emotion comes from the style description.",
         "To make new lines: edit `_tools/cast.json` and run `_tools/generate.py` (or the `Render Hindi Character Voices` GitHub Action).", ""]
for ch in cast["characters"]:
    lines += [f"## `{ch['id']}/` - {ch['name']} (speaker: {ch['speaker']}{', post-FX' if ch.get('fx') else ''})", ""]
    for t in tracks:
        if t["name"].startswith(ch["id"] + "_"):
            lines.append(f"- **{t['name']}** (`{t['duration_sec']}s`, {t['emotion']}): {t['text']}")
    lines.append("")
if missing:
    lines += ["## Missing (failed to render)", ""] + [f"- {m}" for m in missing]
(out / "README.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
print(f"{len(tracks)} clips verified, {len(missing)} missing")
sys.exit(1 if missing else 0)

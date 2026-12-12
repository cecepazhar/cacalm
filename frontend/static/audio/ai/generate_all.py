#!/usr/bin/env python3
"""Generate all 40 original CACalm sounds with ElevenLabs SFX v3.

Reads the catalog CSV, writes payloads.json + manifest.jsonl, keeps raw API
output under raw/, and writes normalized/crossfaded MP3s to this folder and to
the assets duplicate. Resumes automatically; use --force to regenerate.
"""

from __future__ import annotations

import array
import csv
import hashlib
import json
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = Path(r"C:\Games\assets\audio\apps\cacalm\ai")
CSV = Path(r"C:\Games\assets\audio\apps\cacalm.csv")
RAW = HERE / "raw"
RAW.mkdir(parents=True, exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)
(ASSETS / "raw").mkdir(exist_ok=True)

FADES = (0.05, 0.1, 0.15, 0.25, 0.4)


def api_key() -> str:
    try:
        from hermes_cli.config import get_env_value
        v = get_env_value("ELEVENLABS_API_KEY")
        if v:
            return str(v).strip()
    except Exception:
        pass
    import os
    return str(os.environ.get("ELEVENLABS_API_KEY", "")).strip()


def run(cmd: list[str]) -> str:
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr[-1000:])
    return r.stderr


def post(url: str, body: dict, key: str) -> bytes:
    req = urllib.request.Request(
        url, data=json.dumps(body).encode(),
        headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode(errors='replace')[:250]}") from e


def crossfade(src: Path, dst: Path, fade: float) -> None:
    with wave.open(str(src)) as w:
        rate, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        a = array.array("h")
        a.frombytes(w.readframes(n))
    f = int(rate * fade)
    out = array.array("h")
    for fr in range(f, n):
        b = fr * ch
        for k in range(ch):
            out.append(a[b + k])
    for i in range(f):
        t = i / f
        tb, hb = (n - f + i) * ch, i * ch
        for k in range(ch):
            out.append(int(round(a[tb + k] * (1 - t) + a[hb + k] * t)))
    with wave.open(str(dst), "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(out.tobytes())


def best_fade(dec: Path, t: Path) -> tuple[Path, float, float]:
    with wave.open(str(dec)) as w:
        rate, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        a = array.array("h")
        a.frombytes(w.readframes(n))
    best_fade_s, best_jump, best_out = 0.25, float("inf"), None
    for fade in FADES:
        f = int(rate * fade)
        candidate = array.array("h")
        for fr in range(f, n):
            b = fr * ch
            for k in range(ch):
                candidate.append(a[b + k])
        for i in range(f):
            tval = i / f
            tb, hb = (n - f + i) * ch, i * ch
            for k in range(ch):
                candidate.append(int(round(a[tb + k] * (1 - tval) + a[hb + k] * tval)))
        jump = max(abs(candidate[-2] - candidate[0]), abs(candidate[-1] - candidate[1]))
        if jump < best_jump:
            best_fade_s, best_jump, best_out = fade, jump, candidate
    fade, out = best_fade_s, best_out
    assert out is not None
    p = t / "loop.wav"
    with wave.open(str(p), "wb") as w:
        w.setnchannels(ch)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(out.tobytes())
    return p, fade, best_jump


def normalize(src: Path, dst: Path, target: float = -16.0) -> str:
    af1 = f"loudnorm=I={target}:TP=-1.5:LRA=7:print_format=json"
    err = run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(src), "-af", af1, "-f", "null", "-"])
    m = re.search(r"\{\s*\"input_i\".*?\}", err, re.S)
    if not m:
        raise RuntimeError("loudnorm stats not found")
    s = json.loads(m.group(0))
    af2 = (
        f"loudnorm=I={target}:TP=-1.5:LRA=7:linear=true:"
        f"measured_I={s['input_i']}:measured_TP={s['input_tp']}:"
        f"measured_LRA={s['input_lra']}:measured_thresh={s['input_thresh']}:"
        f"offset={s['target_offset']}"
    )
    run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(src), "-af", af2,
         "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", str(dst)])
    return s["input_i"]


def main() -> None:
    force = "--force" in __import__("sys").argv
    key = api_key()
    if not key:
        raise SystemExit("ELEVENLABS_API_KEY not found")
    all_rows = list(csv.DictReader(CSV.open(newline="", encoding="utf-8")))
    rows = [r for r in all_rows if not r["id"].endswith("_ai") and not r["id"].endswith("_tts")]
    items = []
    for r in rows:
        aid = r["id"].replace("cacalm_", "").replace("_", "-")
        dur = 2.2 if aid == "timer-chime" else 4.0
        items.append({
            "catalog_id": r["id"], "app_id": aid, "prompt": r["prompt"],
            "model_id": "eleven_text_to_sound_v3", "duration_seconds": dur,
            "output_format": "mp3_44100_192", "file": f"{aid}.mp3",
        })
    (HERE / "payloads.json").write_text(json.dumps({"items": items}, ensure_ascii=False, indent=2), encoding="utf-8")
    shutil.copy2(HERE / "payloads.json", ASSETS / "payloads.json")

    log = (HERE / "manifest.jsonl").open("a", encoding="utf-8")
    for idx, item in enumerate(items, 1):
        final = HERE / item["file"]
        if final.exists() and not force:
            print(f"[{idx}/{len(items)}] skip {item['app_id']}")
            continue
        print(f"[{idx}/{len(items)}] {item['app_id']} ...", flush=True)
        body = {
            "text": item["prompt"], "model_id": item["model_id"],
            "duration_seconds": item["duration_seconds"], "loop": True, "prompt_influence": 0.4,
        }
        query = {"output_format": item["output_format"]}
        url = "https://api.elevenlabs.io/v1/sound-generation?" + urllib.parse.urlencode(query)
        try:
            payload = post(url, body, key)
        except RuntimeError as exc:
            if "422" in str(exc) or "400" in str(exc):
                query["output_format"] = "mp3_44100_128"
                payload = post("https://api.elevenlabs.io/v1/sound-generation?" + urllib.parse.urlencode(query), body, key)
            else:
                print("  FAIL", exc, flush=True)
                continue
        raw = RAW / item["file"]
        raw.write_bytes(payload)
        shutil.copy2(raw, ASSETS / "raw" / item["file"])
        with tempfile.TemporaryDirectory() as td:
            t = Path(td)
            dec = t / "dec.wav"
            run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw),
                 "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", str(dec)])
            lp, fade, jump = best_fade(dec, t)
            nm = t / "nm.wav"
            measured = normalize(lp, nm)
            run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(nm),
                 "-c:a", "libmp3lame", "-b:a", "192k", str(final)])
        shutil.copy2(final, ASSETS / item["file"])
        entry = dict(item, source="ai:elevenlabs", generated_by="Generate by AI",
                     crossfade_s=fade, boundary_jump=jump, in_lufs=measured,
                     sha256=hashlib.sha256(final.read_bytes()).hexdigest(),
                     bytes=final.stat().st_size)
        log.write(json.dumps(entry, ensure_ascii=False) + "\n")
        log.flush()
        print(f"  ok {final.stat().st_size} bytes fade={fade}", flush=True)
    log.close()
    print("done")


if __name__ == "__main__":
    main()

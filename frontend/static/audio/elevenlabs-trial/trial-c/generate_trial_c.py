#!/usr/bin/env python3
"""Trial C: 3 new ElevenLabs SFX, MP3 only, normalized to -16 LUFS with loop crossfade."""

from __future__ import annotations

import json
import re
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.parse
import urllib.request
import wave
import array
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = Path(r"C:\Games\assets\audio\apps\cacalm\elevenlabs-trial\trial-c")
RAW = HERE / "raw"
FINAL = HERE
RAW.mkdir(exist_ok=True)
ASSETS.mkdir(parents=True, exist_ok=True)
(ASSETS / "raw").mkdir(exist_ok=True)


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


def post(url: str, body: dict, key: str) -> bytes:
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"xi-api-key": key, "Content-Type": "application/json", "Accept": "audio/mpeg"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode(errors='replace')[:300]}") from e


def run(cmd: list[str]) -> str:
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(r.stderr[-1000:])
    return r.stderr


def loopify(src: Path, dst: Path, fade_s: float = 0.25) -> None:
    with wave.open(str(src)) as w:
        rate, ch, n = w.getframerate(), w.getnchannels(), w.getnframes()
        a = array.array("h")
        a.frombytes(w.readframes(n))
    f = int(rate * fade_s)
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


def main() -> int:
    key = api_key()
    if not key:
        print("ELEVENLABS_API_KEY not found")
        return 2
    spec = json.loads((HERE / "payloads.json").read_text(encoding="utf-8"))
    failed = 0
    with tempfile.TemporaryDirectory() as td:
        t = Path(td)
        for item in spec["items"]:
            name = item["output"]
            print(f"generating {item['id']} ...")
            query = dict(item["query"])
            try:
                payload = post(spec["base_url"] + item["endpoint"] + "?" + urllib.parse.urlencode(query), item["body"], key)
            except RuntimeError as exc:
                if "422" in str(exc) or "400" in str(exc):
                    query["output_format"] = "mp3_44100_128"
                    payload = post(spec["base_url"] + item["endpoint"] + "?" + urllib.parse.urlencode(query), item["body"], key)
                else:
                    print("  FAIL", exc)
                    failed += 1
                    continue
            raw = RAW / name
            raw.write_bytes(payload)
            shutil.copy2(raw, ASSETS / "raw" / name)

            dec = t / (name + ".wav")
            loop = t / (name + ".loop.wav")
            norm = t / (name + ".norm.wav")
            run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(raw),
                 "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", str(dec)])
            loopify(dec, loop, 0.05 if item["id"] == "cacalm_ch_rain" else 0.25)
            measured = normalize(loop, norm)
            final = FINAL / name
            run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", "-i", str(norm),
                 "-c:a", "libmp3lame", "-b:a", "192k", str(final)])
            shutil.copy2(final, ASSETS / name)
            print(f"  saved {final} ({final.stat().st_size} bytes, in_I={measured})")
    print(f"done: {len(spec['items']) - failed}/{len(spec['items'])}")
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Generate one CACalm music piece with the ElevenLabs Music API.

Reads ELEVENLABS_API_KEY from the environment only (paid plan required).
The plan lives in music-plans.json; raw output goes to audio-src/ai-v2/raw/<id>.mp3.

  python3 tools/audio/generate_music.py r-angklung

Every run costs credits, so an existing file is never regenerated without --force
and a failed request is never retried automatically.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PLANS = json.loads(Path(__file__).with_name("music-plans.json").read_text(encoding="utf-8"))
OUT = ROOT / "audio-src" / "ai-v2" / "raw"
API = "https://api.elevenlabs.io/v1/music?output_format=mp3_48000_192"


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("id", choices=sorted(PLANS))
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args()
    key = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not key:
        sys.exit("ELEVENLABS_API_KEY is not set in this shell")
    dst = OUT / f"{a.id}.mp3"
    if dst.exists() and not a.force:
        sys.exit(f"{dst.name} already exists (use --force to spend credits again)")

    spec = PLANS[a.id]
    first, rest = spec["styles"], spec["later_styles"]
    chunks = [
        {
            "text": c["text"],
            "duration_ms": c["seconds"] * 1000,
            "positive_styles": (first if i == 0 else rest) + c["styles"],
            "negative_styles": spec["negative"],
            "context_adherence": "high",
        }
        for i, c in enumerate(spec["chunks"])
    ]
    body = {"model_id": spec["model_id"], "composition_plan": {"chunks": chunks}}
    req = urllib.request.Request(
        API, method="POST", data=json.dumps(body).encode(),
        headers={"xi-api-key": key, "Content-Type": "application/json"},
    )
    t0 = time.time()
    try:
        with urllib.request.urlopen(req, timeout=540) as r:
            audio = r.read()
            meta = {k: v for k, v in r.headers.items() if k.lower() in ("song-id", "character-cost", "request-id")}
    except urllib.error.HTTPError as e:
        sys.exit(f"HTTP {e.code}: {e.read().decode(errors='replace')[:600]}")
    dst.write_bytes(audio)
    print(f"ok {dst.name}: {len(audio)} bytes in {time.time() - t0:.0f}s {meta}")


if __name__ == "__main__":
    main()

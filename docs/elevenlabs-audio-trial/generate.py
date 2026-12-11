#!/usr/bin/env python3
"""Generate the three ElevenLabs trial audio files for CACalm.

Key is read from Hermes config (.env) without printing it.
Outputs: repo frontend/static/audio/elevenlabs-trial/ and a duplicate under
C:\\Games\\assets\\audio\\apps\\cacalm\\elevenlabs-trial\\.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
PAYLOADS = HERE / "payloads.json"
AUDIO_DIR = REPO / "frontend" / "static" / "audio" / "elevenlabs-trial"
ASSETS_DIR = Path(r"C:\Games\assets\audio\apps\cacalm\elevenlabs-trial")


def api_key() -> str:
    try:
        from hermes_cli.config import get_env_value

        value = get_env_value("ELEVENLABS_API_KEY")
        if value:
            return str(value).strip()
    except Exception:
        pass
    return str(__import__("os").environ.get("ELEVENLABS_API_KEY", "")).strip()


def post(base: str, endpoint: str, query: dict, body: dict, key: str) -> bytes:
    url = base + endpoint
    if query:
        url += "?" + urllib.parse.urlencode(query)
    data = json.dumps(body).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={
            "xi-api-key": key,
            "Content-Type": "application/json",
            "Accept": "audio/mpeg",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as response:
            return response.read()
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="replace")[:400]
        raise RuntimeError(f"HTTP {exc.code}: {detail}") from exc


def save(item: dict, payload: bytes, want_wav: bool) -> None:
    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_DIR.mkdir(parents=True, exist_ok=True)
    mp3 = AUDIO_DIR / item["output"]
    mp3.write_bytes(payload)
    shutil.copy2(mp3, ASSETS_DIR / mp3.name)
    print(f"  saved {mp3}")
    if want_wav and shutil.which("ffmpeg"):
        wav = mp3.with_suffix(".wav")
        subprocess.run(
            [
                "ffmpeg", "-y", "-loglevel", "error", "-i", str(mp3),
                "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", str(wav),
            ],
            check=True,
        )
        shutil.copy2(wav, ASSETS_DIR / wav.name)
        print(f"  saved {wav}")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--wav", action="store_true", help="also write 44.1 kHz stereo PCM WAV")
    parser.add_argument("--preflight", action="store_true", help="one 0.5 s SFX call to test permissions")
    args = parser.parse_args()

    key = api_key()
    if not key:
        print("ELEVENLABS_API_KEY not found in Hermes config or environment")
        return 2

    spec = json.loads(PAYLOADS.read_text(encoding="utf-8"))
    if args.preflight:
        first = spec["items"][0]
        body = {
            "text": "soft rainfall",
            "model_id": "eleven_text_to_sound_v3",
            "duration_seconds": 0.5,
        }
        try:
            payload = post(spec["base_url"], first["endpoint"], first["query"], body, key)
        except RuntimeError as exc:
            print(f"PREFLIGHT FAIL {exc}")
            return 1
        print(f"PREFLIGHT OK ({len(payload)} bytes)")
        return 0

    failures = 0
    for item in spec["items"]:
        print(f"generating {item['id']} ({item['kind']}) ...")
        try:
            payload = post(spec["base_url"], item["endpoint"], item["query"], item["body"], key)
            save(item, payload, args.wav)
        except (RuntimeError, subprocess.CalledProcessError, OSError) as exc:
            print(f"  FAIL {exc}")
            failures += 1
    print(f"done: {len(spec['items']) - failures}/{len(spec['items'])} generated")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())

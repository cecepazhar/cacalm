#!/usr/bin/env python3
"""Generate CACalm sounds with ElevenLabs SFX under a hard credit budget.

Reads ELEVENLABS_API_KEY from the environment only. Raw API output goes to
audio-src/ai-v2/raw/<id>[.vN].mp3 (outside static/, never shipped).

  python3 tools/audio/generate.py                 # all missing sounds
  python3 tools/audio/generate.py --only a,b --variant 2
  python3 tools/audio/generate.py --balance       # just print credit usage

The budget is enforced from the account's own counter: the starting count is
recorded in ledger.json on first run, and a request is refused if
(used so far + estimated cost) would exceed --budget.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SPECS = json.loads((Path(__file__).with_name("specs.json")).read_text())
OUT = ROOT / "audio-src" / "ai-v2" / "raw"
LEDGER = OUT.parent / "ledger.json"
API = "https://api.elevenlabs.io/v1"


def key() -> str:
    k = os.environ.get("ELEVENLABS_API_KEY", "").strip()
    if not k:
        sys.exit("ELEVENLABS_API_KEY is not set in this shell")
    return k


def request(method: str, path: str, body: dict | None = None, query: dict | None = None) -> bytes:
    url = f"{API}{path}" + (("?" + urllib.parse.urlencode(query)) if query else "")
    req = urllib.request.Request(
        url, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"xi-api-key": key(), "Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        raise RuntimeError(f"HTTP {e.code}: {e.read().decode(errors='replace')[:300]}") from None


def used_count() -> int:
    for attempt in range(6):
        try:
            s = json.loads(request("GET", "/user/subscription"))
            break
        except RuntimeError as e:
            if "HTTP 429" not in str(e) or attempt == 5:
                raise
            time.sleep(10 * (attempt + 1))
    return int(s["character_count"]), int(s["character_limit"])


def load_ledger() -> dict:
    if LEDGER.exists():
        return json.loads(LEDGER.read_text())
    start, limit = used_count()
    led = {"start_count": start, "limit": limit, "log": []}
    LEDGER.write_text(json.dumps(led, indent=2))
    return led


def spent_now(led: dict) -> tuple[int, int, int]:
    """Spent = the larger of the account counter delta and our own estimate."""
    now, limit = used_count()
    est = sum(e.get("est", 0) for e in led["log"])
    return max(now - led["start_count"], est), now, limit


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--budget", type=int, default=30000)
    ap.add_argument("--only", default="")
    ap.add_argument("--variant", type=int, default=1)
    ap.add_argument("--balance", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--prompt", default="", help="override prompt (use with a single --only id)")
    a = ap.parse_args()

    OUT.mkdir(parents=True, exist_ok=True)
    led = load_ledger()
    spent, now, limit = spent_now(led)
    print(f"credits spent this job: {spent} / budget {a.budget}  (account counter: {now - led['start_count']}, {now}/{limit})", flush=True)
    if a.balance:
        return

    only = {s for s in a.only.split(",") if s}
    est_rate = SPECS["credits_per_second_estimate"]
    for spec in SPECS["sounds"]:
        sid = spec["id"]
        if only and sid not in only:
            continue
        if spec.get("source") == "arranged":  # made by arrange_angklung.py, not generated directly
            continue
        name = f"{sid}.mp3" if a.variant == 1 else f"{sid}.v{a.variant}.mp3"
        dst = OUT / name
        if dst.exists() and not a.force:
            print(f"skip {name}", flush=True)
            continue
        seconds = spec["seconds"]
        spent, now, _ = spent_now(led)
        est = int(seconds * est_rate)
        if spent + est > a.budget:
            print(f"STOP: {sid} needs ~{est}, spent {spent}, budget {a.budget}", flush=True)
            break
        body = {
            "text": a.prompt or spec["prompt"], "model_id": SPECS["model_id"],
            "duration_seconds": seconds, "prompt_influence": SPECS["prompt_influence"],
            "loop": spec["kind"] == "loop",
        }
        for attempt in range(3):
            try:
                audio = request("POST", "/sound-generation", body, {"output_format": "mp3_44100_192"})
                break
            except RuntimeError as e:
                msg = str(e)
                if "duration" in msg.lower() and body["duration_seconds"] > 22:
                    print(f"  {sid}: duration {body['duration_seconds']} refused, retry 22 s", flush=True)
                    body["duration_seconds"] = 22
                    continue
                if attempt < 2 and ("HTTP 429" in msg or "rate" in msg or "HTTP 5" in msg):
                    time.sleep(20 * (attempt + 1))
                    continue
                print(f"  FAIL {sid}: {msg}", flush=True)
                audio = None
                break
        if not audio:
            continue
        dst.write_bytes(audio)
        time.sleep(3)
        after, _ = used_count()
        cost = after - now
        led["log"].append({"id": sid, "file": name, "seconds": body["duration_seconds"],
                           "cost": cost, "est": int(body["duration_seconds"] * est_rate), "prompt": a.prompt or spec["prompt"], "model": SPECS["model_id"],
                           "prompt_influence": SPECS["prompt_influence"], "at": time.strftime("%Y-%m-%dT%H:%M:%S")})
        LEDGER.write_text(json.dumps(led, indent=2))
        print(f"ok {name}  {body['duration_seconds']}s  cost={cost}  total={after - led['start_count']}", flush=True)
    spent, now, _ = spent_now(led)
    print(f"done. credits spent this job: {spent} / {a.budget} (account counter: {now - led['start_count']})", flush=True)


if __name__ == "__main__":
    main()

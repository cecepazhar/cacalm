# /// script
# dependencies = ["numpy"]
# ///
"""Turn raw ElevenLabs output into shippable CACalm loops / one-shots and check them.

  uv run tools/audio/process.py            # process every raw file that has a spec
  uv run tools/audio/process.py --only ch-rain,n-frogs

Loops   → frontend/static/audio/ai/<id>.opus
One-shots → frontend/static/audio/ai/oneshot/<id>.opus
Opus, not MP3: WebKitGTK (Tauri on Linux) ignores MP3 encoder padding, which put a
30–50 ms gap in every loop. Ogg Opus decodes to the exact length in WebKitGTK and Chromium.
Report  → audio-src/ai-v2/report.json (+ printed table)

Picks: audio-src/ai-v2/picks.json maps id → raw file name (default <id>.mp3),
so a second variant can be chosen without renaming files.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[2]
SPECS = json.loads(Path(__file__).with_name("specs.json").read_text())
SRC = ROOT / "audio-src" / "ai-v2"
RAW = SRC / "raw"
OUT = ROOT / "frontend" / "static" / "audio" / "ai"
SR = 44100
TARGET_LUFS = -16.0
MAX_TP_DB = -1.5

# Hybrid patterns, mirrored from frontend/src/lib/audio/hybrid.ts (for loudness + preview).
HYBRID = {
    "clock-tick": {"sound": "f-clock", "seconds": 30, "every": 1.0, "lufs": -24.0},
    "heartbeat-beat": {"sound": "s-heartbeat", "seconds": 30, "every": 1.0, "lufs": -18.0},
    "bowl-strike": {"sound": "m-bowl", "seconds": 36, "every": 12.0, "lufs": -18.0},
}


def ff(args: list[str], text=True) -> subprocess.CompletedProcess:
    r = subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", *args], capture_output=True, text=text)
    if r.returncode:
        raise RuntimeError((r.stderr if text else r.stderr.decode(errors="replace"))[-800:])
    return r


def decode(path: Path, hpf: int) -> np.ndarray:
    af = f"highpass=f={hpf},highpass=f={hpf}" if hpf else "anull"
    r = ff(["-v", "error", "-i", str(path), "-af", af, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], text=False)
    return np.frombuffer(r.stdout, np.float32).reshape(-1, 2).astype(np.float64)


def write_wav(path: Path, x: np.ndarray) -> None:
    p =subprocess.run(["ffmpeg", "-hide_banner", "-v", "error", "-y", "-f", "f64le", "-ar", str(SR), "-ac", "2",
                        "-i", "pipe:0", "-c:a", "pcm_f32le", str(path)],
                       input=np.ascontiguousarray(x, np.float64).tobytes(), capture_output=True)
    if p.returncode:
        raise RuntimeError(p.stderr.decode()[-500:])


def lufs_tp(x: np.ndarray) -> tuple[float, float]:
    with tempfile.TemporaryDirectory() as td:
        w = Path(td) / "m.wav"
        # Measure a doubled copy so short loops get a stable integrated value.
        write_wav(w, np.concatenate([x, x]))
        err = ff(["-nostats", "-i", str(w), "-af", "ebur128=peak=true", "-f", "null", "-"]).stderr
    i = float(re.findall(r"I:\s+(-?[\d.]+|-inf) LUFS", err)[-1])
    tp = float(re.findall(r"Peak:\s+(-?[\d.]+|-inf) dBFS", err)[-1])
    return i, tp


def crossfade_loop(x: np.ndarray) -> tuple[np.ndarray, float, float]:
    n = len(x)
    f = int(min(1.0, 0.08 * n / SR) * SR)
    head, tail = x[:f], x[n - f:]
    c = float(np.corrcoef(head.mean(1), tail.mean(1))[0, 1]) if f > 10 else 0.0
    t = np.linspace(0, 1, f, endpoint=False)[:, None]
    if c > 0.5:  # correlated material (tonal): equal-gain
        a, b = 1 - t, t
    else:        # uncorrelated (noise-like): equal-power
        a, b = np.cos(t * np.pi / 2), np.sin(t * np.pi / 2)
    y = np.concatenate([x[f:n - f], tail * a + head * b])
    return y, f / SR, c


def rms_db(x: np.ndarray) -> float:
    return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)


def env_db(y: np.ndarray, win: float = 0.05) -> np.ndarray:
    h = int(win * SR)
    m = y.mean(1)[: len(y) // h * h].reshape(-1, h)
    return 20 * np.log10(np.sqrt((m ** 2).mean(1)) + 1e-9)


def seam_db(y: np.ndarray) -> float:
    """Level jump at the loop point, in dB above the file's normal 50 ms-to-50 ms change (p95)."""
    e = env_db(np.concatenate([y, y]))
    d = np.abs(np.diff(e))
    b = len(e) // 2
    at = d[b - 3: b + 3].max()
    return float(at - np.percentile(d, 95))


def silence_pct(y: np.ndarray) -> float:
    return float(np.mean(env_db(y) < -60) * 100)


def limit_loop(y: np.ndarray, gain_db: float, td: Path) -> np.ndarray:
    """Gain + transparent peak limiting, run on three copies so the limiter state matches across the loop point."""
    n = len(y)
    z = np.concatenate([y, y, y]) * 10 ** (gain_db / 20)
    a, b = td / "lim_in.wav", td / "lim_out.raw"
    write_wav(a, z)
    ff(["-v", "error", "-y", "-i", str(a), "-af",
        f"alimiter=limit={10 ** ((MAX_TP_DB - 0.5) / 20):.4f}:attack=1:release=250:level=false",
        "-f", "f64le", "-ac", "2", "-ar", str(SR), str(b)], text=True)
    out = np.frombuffer(b.read_bytes(), np.float64).reshape(-1, 2)
    return out[n: 2 * n].copy()


GENTLE_LIMIT_DB = 0.0  # no limiting: even 4 dB audibly changed crackles, clicks and thunder


def spectrum_bands(x: np.ndarray) -> dict:
    m = x.mean(1)
    pw = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2
    f = np.fft.rfftfreq(len(m), 1 / SR)
    tot = pw.sum() + 1e-20
    return {
        "sub60": round(100 * pw[f < 60].sum() / tot, 1),
        "top_peak_hz": round(float(f[20 + np.argmax(pw[20:])]) if len(pw) > 20 else 0.0, 1),
        "centroid": int((f * pw).sum() / tot),
    }


def third_oct(x: np.ndarray) -> np.ndarray:
    m = x.mean(1)
    pw = np.abs(np.fft.rfft(m * np.hanning(len(m)))) ** 2
    f = np.fft.rfftfreq(len(m), 1 / SR)
    e = [20 * 2 ** (i / 3) for i in range(31)]
    v = np.array([pw[(f >= a) & (f < b)].sum() for a, b in zip(e[:-1], e[1:])]) + 1e-20
    v = 10 * np.log10(v / v.sum())
    v = v - v.mean()
    return v / np.linalg.norm(v)


def gain_to(x: np.ndarray, target: float) -> tuple[np.ndarray, float, float, float]:
    i, tp = lufs_tp(x)
    g = target - i
    if tp + g > MAX_TP_DB:
        g = MAX_TP_DB - tp
    y = x * 10 ** (g / 20)
    i2, tp2 = lufs_tp(y)
    return y, g, i2, tp2


def encode(src_wav: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    if dst.suffix == ".mp3":  # previews only
        ff(["-v", "error", "-y", "-i", str(src_wav), "-c:a", "libmp3lame", "-b:a", "192k", str(dst)])
    else:
        ff(["-v", "error", "-y", "-i", str(src_wav), "-c:a", "libopus", "-b:a", "160k", "-vbr", "on",
            "-ar", "48000", str(dst)])


def compose(shot: np.ndarray, seconds: float, every: float) -> np.ndarray:
    n = int(seconds * SR)
    out = np.zeros((n, 2))
    t = 0.0
    while t < seconds - 1e-9:
        s = int(round(t * SR))
        idx = (s + np.arange(len(shot))) % n
        np.add.at(out, idx, shot)
        t += every
    return out


def process_loop(spec: dict, raw: Path, td: Path) -> tuple[dict, np.ndarray]:
    x = decode(raw, spec["hpf"])
    if "trim" in spec:  # cut silence around a piece of music so the loop does not pause
        x = x[int(spec["trim"][0] * SR): int(spec["trim"][1] * SR)]
    raw_seam = seam_db(x)
    y, fade, corr = crossfade_loop(x)
    target = spec.get("lufs", TARGET_LUFS)
    i0, tp0 = lufs_tp(y)
    want = target - i0
    # Plain gain only: limiting crackles/clicks audibly distorted them (fire, keyboard, storm).
    g = min(want, MAX_TP_DB - tp0 + GENTLE_LIMIT_DB)
    if tp0 + g > MAX_TP_DB:
        y = limit_loop(y, g, td)
    else:
        y = y * 10 ** (g / 20)
    y, g2, lufs, tp = gain_to(y, target)
    g += g2
    w = td / "y.wav"
    write_wav(w, y)
    encode(w, OUT / f"{spec['id']}.opus")
    dec = decode(OUT / f"{spec['id']}.opus", 0)
    rep = {"id": spec["id"], "kind": "loop", "raw": raw.name, "target_lufs": target, "seconds": round(len(y) / SR, 3),
           "frames": len(y), "decoded_frames": len(dec),
           "raw_seam_db": round(raw_seam, 1), "seam_db": round(seam_db(y), 1), "fade_s": round(fade, 2),
           "fade_corr": round(corr, 2), "gain_db": round(g, 1), "lufs": lufs, "tp": tp,
           "silence_pct": round(silence_pct(y), 1),
           "stereo_corr": round(float(np.corrcoef(y[:, 0], y[:, 1])[0, 1]), 2), **spectrum_bands(y)}
    return rep, y


def process_shot(spec: dict, raw: Path, td: Path) -> tuple[dict, np.ndarray]:
    x = decode(raw, spec["hpf"])
    env = np.abs(x).max(1)
    pk = env.max() + 1e-12
    on = np.nonzero(env > pk * 10 ** (-40 / 20))[0]
    tail = np.nonzero(env > pk * 10 ** (-60 / 20))[0]
    start = max(0, on[0] - int(0.003 * SR))
    end = min(len(x), tail[-1] + int(0.02 * SR))
    y = x[start:end].copy()
    fo = min(len(y) // 4, int(0.05 * SR))
    y[-fo:] *= np.linspace(1, 0, fo)[:, None]
    fi = int(0.005 * SR)  # the raw hit may start mid-waveform: avoid a click on every hit
    y[:fi] *= (np.sin(np.linspace(0, np.pi / 2, fi)) ** 2)[:, None]
    y = y / (np.abs(y).max() + 1e-12) * 10 ** (-3 / 20)
    h = HYBRID[spec["id"]]
    comp = compose(y, h["seconds"], h["every"])
    comp, g, lufs, tp = gain_to(comp, h["lufs"])
    shot_cap = -2.0 - 20 * np.log10(np.abs(y).max() + 1e-12)  # keep the hit itself under -2 dBFS
    if g > shot_cap:
        comp *= 10 ** ((shot_cap - g) / 20)
        g = shot_cap
        lufs, tp = lufs_tp(comp)
    y = y * 10 ** (g / 20)
    w = td / "s.wav"
    write_wav(w, y)
    encode(w, OUT / "oneshot" / f"{spec['id']}.opus")
    pv = td / "p.wav"
    write_wav(pv, comp)
    encode(pv, SRC / "preview" / f"{h['sound']}.mp3")
    rep = {"id": spec["id"], "kind": "oneshot", "raw": raw.name, "seconds": round(len(y) / SR, 3),
           "onset_trim_ms": round(start / SR * 1000), "gain_db": round(g, 1),
           "pattern_lufs": lufs, "pattern_tp": tp, **spectrum_bands(y)}
    return rep, comp


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    only = {s for s in a.only.split(",") if s}
    picks = json.loads((SRC / "picks.json").read_text()) if (SRC / "picks.json").exists() else {}
    report_path = SRC / "report.json"
    report = json.loads(report_path.read_text()) if report_path.exists() else {}
    vecs = {}
    with tempfile.TemporaryDirectory() as tdn:
        td = Path(tdn)
        for spec in SPECS["sounds"]:
            sid = spec["id"]
            raw = RAW / picks.get(sid, f"{sid}.mp3")
            if not raw.exists():
                continue
            if only and sid not in only:
                if spec["kind"] == "loop" and (OUT / f"{sid}.opus").exists():
                    vecs[sid] = third_oct(decode(OUT / f"{sid}.opus", 0))
                continue
            fn = process_loop if spec["kind"] == "loop" else process_shot
            rep, y = fn(spec, raw, td)
            report[sid] = rep
            if spec["kind"] == "loop":
                vecs[sid] = third_oct(y)
            print(f"processed {sid}", flush=True)
    # Similarity among loops: flag pairs that sound alike.
    ids = list(vecs)
    for i, k in enumerate(ids):
        sims = sorted(((float(vecs[k] @ vecs[j]), j) for j in ids if j != k), reverse=True)
        if k in report and sims:
            report[k]["nearest"] = f"{sims[0][1]} ({sims[0][0]:.2f})"
    # Gate.
    bass_ok = {"n-storm", "s-train", "s-airplane", "s-fan", "ch-waves", "ch-fire"}
    for k, r in report.items():
        issues = []
        if r["kind"] == "loop":
            if r["seam_db"] > 3.0:
                issues.append(f"seam jump +{r['seam_db']} dB")
            tgt = r.get("target_lufs", TARGET_LUFS)
            if r["lufs"] < tgt - 3.0 or r["lufs"] > tgt + 1.0:
                issues.append(f"lufs {r['lufs']}")
            if k not in bass_ok and r["top_peak_hz"] < 60:
                issues.append(f"low peak {r['top_peak_hz']} Hz")
            if k not in bass_ok and r["sub60"] > 10:
                issues.append(f"sub<60 {r['sub60']}%")
            if r.get("nearest") and float(r["nearest"].split("(")[1][:-1]) >= 0.95:
                issues.append(f"sounds like {r['nearest']}")
            if abs(r["decoded_frames"] - r["frames"]) > 2:  # 44.1→48→44.1 kHz rounding
                issues.append(f"decoded {r['decoded_frames']} != {r['frames']} frames")
        r["issues"] = issues
    report_path.write_text(json.dumps(report, indent=2))
    print()
    for k, r in report.items():
        if r["kind"] == "loop":
            print(f"{k:<12} {r['seconds']:>5}s lufs={r['lufs']:<6} tp={r['tp']:<5} seam={r['seam_db']:<5} "
                  f"(raw {r['raw_seam_db']}) sub60={r['sub60']:<5} cent={r['centroid']:<5} st={r['stereo_corr']:<5} "
                  f"sil={r['silence_pct']:<5} near={r.get('nearest','')}  {'; '.join(r['issues']) or 'OK'}")
        else:
            print(f"{k:<14} {r['seconds']}s pattern_lufs={r['pattern_lufs']} tp={r['pattern_tp']} cent={r['centroid']}")


if __name__ == "__main__":
    main()

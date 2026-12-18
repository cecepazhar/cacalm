"""Generate MSIX tile assets for CACalm from crates/calm-app/icons/icon.png.

Run:  python packaging/msix/make_assets.py
"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "crates" / "calm-app" / "icons" / "icon.png"
OUT = Path(__file__).resolve().parent / "Assets"
BG = "#09090B"
LANCZOS = Image.Resampling.LANCZOS


def contain(im: Image.Image, box_w: int, box_h: int, fill: float = 0.82) -> Image.Image:
    w, h = im.size
    scale = min(box_w * fill / w, box_h * fill / h)
    return im.resize((max(1, int(w * scale)), max(1, int(h * scale))), LANCZOS)


def tile(size: int, name: str, fill: float = 0.82) -> None:
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    logo = contain(SRC_IM, size, size, fill)
    canvas.alpha_composite(logo, ((size - logo.width) // 2, (size - logo.height) // 2))
    canvas.save(OUT / name)


def wide(w, h, name, fill=0.86):
    canvas = Image.new("RGB", (w, h), BG)
    # soft radial-ish vignette for depth
    overlay = Image.new("L", (w, h), 0)
    d = ImageDraw.Draw(overlay)
    d.ellipse([w * 0.18, -h * 0.6, w * 0.82, h * 1.6], fill=28)
    canvas = Image.composite(Image.new("RGB", (w, h), "#15151A"), canvas, overlay)
    logo = contain(SRC_IM, w, h, fill)
    canvas.paste(logo, ((w - logo.width) // 2, (h - logo.height) // 2), logo)
    canvas.save(OUT / name)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    SRC_IM = Image.open(SRC).convert("RGBA")

    # base (100%) assets referenced from the manifest
    tile(50, "StoreLogo.png")
    tile(44, "Square44x44Logo.png")
    tile(150, "Square150x150Logo.png")
    wide(310, 150, "Wide310x150Logo.png")
    wide(620, 300, "SplashScreen.png")

    # scale variants (125/150/200/400)
    for base, stem in ((44, "Square44x44Logo"), (150, "Square150x150Logo")):
        for pct in (125, 150, 200, 400):
            tile(round(base * pct / 100), f"{stem}.scale-{pct}.png")
    for pct in (125, 150, 200, 400):
        wide(round(310 * pct / 100), round(150 * pct / 100), f"Wide310x150Logo.scale-{pct}.png")

    for p in sorted(OUT.iterdir()):
        print(p.name, Image.open(p).size)

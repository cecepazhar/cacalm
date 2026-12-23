"""Render appxmanifest.xml from appxmanifest.template.xml + identity.env (UTF-8, no BOM).

Run:  python packaging/msix/make_manifest.py
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent


def load_env(path: Path) -> dict[str, str]:
    env: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        env[k.strip()] = v.strip()
    return env


def main() -> None:
    env = load_env(HERE / "identity.env")
    text = (HERE / "appxmanifest.template.xml").read_text(encoding="utf-8")
    mapping = {
        "__PKG_NAME__": env.get("PKG_NAME", "FathforceStudio.CACalm"),
        "__PUBLISHER__": env.get("PUBLISHER", "CN=00000000-0000-0000-0000-000000000000"),
        "__PUBLISHER_DISPLAY__": env.get("PUB_DISPLAY", "Cecep Saeful Azhar Hidayat"),
        "__VERSION__": env.get("VERSION", "1.1.14.0"),
    }
    for token, value in mapping.items():
        text = text.replace(token, value)
    out = HERE / "appxmanifest.xml"
    out.write_text(text, encoding="utf-8", newline="\n")
    print(f"manifest -> {out} ({mapping['__PKG_NAME__']} {mapping['__VERSION__']})")


if __name__ == "__main__":
    main()

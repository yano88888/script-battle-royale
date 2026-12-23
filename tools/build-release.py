from io import BytesIO
from pathlib import Path
import hashlib
import json
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
PACKS = ("BattleRoyale_BP", "BattleRoyale_RP")
FIXED_TIME = (1980, 1, 1, 0, 0, 0)


def zip_bytes(entries):
    stream = BytesIO()
    with zipfile.ZipFile(stream, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        for name, data in entries:
            item = zipfile.ZipInfo(name, date_time=FIXED_TIME)
            item.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(item, data)
    return stream.getvalue()


def build():
    versions, packs = [], []
    for name in PACKS:
        root = ROOT / name
        manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8-sig"))
        versions.append(".".join(map(str, manifest["header"]["version"])))
        entries = []
        for path in sorted(root.rglob("*")):
            relative = path.relative_to(root)
            if path.is_symlink():
                raise ValueError(f"Symlinks cannot be packaged: {relative}")
            if not path.is_file() or any(part.startswith(".") for part in relative.parts):
                continue
            if path.suffix.lower() not in {".js", ".json", ".png", ".tga"}:
                raise ValueError(f"Unexpected pack file: {relative}")
            entries.append((relative.as_posix(), path.read_bytes()))
        entries.append(("ASSET_NOTICES.md", (ROOT / "ASSET_NOTICES.md").read_bytes()))
        if name == "BattleRoyale_RP":
            entries.append(("MICROSOFT-DOCS-LICENSE.txt", (ROOT / "MICROSOFT-DOCS-LICENSE.txt").read_bytes()))
        if name == "BattleRoyale_BP":
            entries.append(("LICENSE.txt", (ROOT / "LICENSE").read_bytes()))
        packs.append((name + ".mcpack", zip_bytes(entries)))
    if len(set(versions)) != 1:
        raise ValueError("Behavior and resource pack versions differ")
    DIST.mkdir(exist_ok=True)
    artifact = DIST / ("ScriptBattleRoyale-" + versions[0] + ".mcaddon")
    data = zip_bytes(packs)
    artifact.write_bytes(data)
    print(artifact.name + " SHA-256 " + hashlib.sha256(data).hexdigest())


if __name__ == "__main__":
    build()

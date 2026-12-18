"""Repack short, hard-edge effect segments from the local art library."""
import json
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
LIBRARY = ROOT / "work" / "art-resource-library" / "VFX"
if not LIBRARY.is_dir():
    LIBRARY = ROOT.parent / "art-resource-library" / "VFX"
DESTINATION = ROOT / "static/sprites/effects"
SOURCES = {
    "qingfeng-ember": ("melee/greatsword-sweep/variants/ember", [2, 3, 4, 5, 6, 7, 8, 9]),
    "qingfeng-point": ("melee/spear-thrust", [1, 2, 3, 4, 5, 6]),
    "qingfeng-fire-hit": ("fire/fireball-impact", [5, 6, 7, 8, 9, 10, 11, 12]),
    "qingfeng-skid": ("movement/skid-dust", [0, 2, 4, 6]),
}


def pack(key, image, boxes, pivot, manifest):
    width, height = boxes[0][2:]
    sheet = Image.new("RGBA", (width * len(boxes), height))
    frames = []
    for i, (x, y, w, h) in enumerate(boxes):
        sheet.paste(image.crop((x, y, x + w, y + h)), (i * width, 0))
        frames.append({"x": i * width, "y": 0, "w": w, "h": h})
    sheet.save(DESTINATION / f"{key}.png", optimize=True)
    manifest["effects"][key] = {
        "src": f"/static/sprites/effects/{key}.png", "size": list(sheet.size),
        "pivot": pivot, "fps": 30, "frames": frames,
    }


def main():
    path = DESTINATION / "manifest.json"
    manifest = json.loads(path.read_text("utf-8"))
    with ZipFile(LIBRARY / "PVFX/PVFX-Foundry-1.3.0.zip") as archive:
        for key, (name, indices) in SOURCES.items():
            folder = f"effects/{name}/strict/grid/"
            source = json.loads(archive.read(folder + "manifest.json"))
            with Image.open(BytesIO(archive.read(folder + "sprite-sheet.png"))) as image:
                boxes = [tuple(source["frames"][i]["sheet"][k]
                               for k in ("x", "y", "width", "height")) for i in indices]
                pack(key, image.convert("RGBA"), boxes, source["pivot"], manifest)
    gold_fire = LIBRARY / "PixelFX/variants/gold-fire"
    combined = json.loads((gold_fire / "gold-fire.json").read_text("utf-8"))
    w, h = combined["frameSize"]
    with Image.open(gold_fire / "gold-fire.png") as image:
        boxes = [(i % combined["columns"] * w, i // combined["columns"] * h, w, h)
                 for i in (2, 4, 5, 7, 9, 11)]
        pack("qingfeng-gold-fire", image, boxes, combined["pivot"], manifest)
    gold = LIBRARY / "PixelFX/variants/gold/melee/sword-slash"
    slash = json.loads((gold / "sword-slash.json").read_text("utf-8"))
    scale = slash["meta"]["pixelfx"]
    with Image.open(gold / "sword-slash.png") as image:
        boxes = [tuple(slash["frames"][i]["frame"][key] for key in ("x", "y", "w", "h"))
                 for i in (2, 4, 6, 8)]
        pack("qingfeng-gold", image, boxes, scale["pivot"], manifest)
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")


if __name__ == "__main__":
    main()

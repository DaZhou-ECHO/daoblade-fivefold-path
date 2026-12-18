"""Repack the documented PixelFX exports and bake three original sword-qi poses."""
import argparse
import json
from pathlib import Path

from PIL import Image, ImageOps

from build_gold_action_clips import BACK, HIGH, LOW, SET, build

ROOT = Path(__file__).resolve().parents[1]
EXPORT = ROOT / "work/pixelfx-088"
EFFECTS = ROOT / "static/sprites/effects"


def add_warm_ground(manifest):
    base = manifest["effects"]["furnace-ground"]
    name = "furnace-ground-warm"
    with Image.open(ROOT / base["src"].lstrip("/")) as source:
        warmed = ImageOps.colorize(
            ImageOps.grayscale(source), black="#733711", mid="#e19046",
            white="#ffe4a5", midpoint=153,
        )
        warmed.putalpha(source.getchannel("A"))
        warmed.save(EFFECTS / f"{name}.png", optimize=True)
    manifest["effects"][name] = {**base, "src": f"/static/sprites/effects/{name}.png"}


def repack():
    path = EFFECTS / "manifest.json"
    manifest = json.loads(path.read_text("utf-8"))
    for group, source, name, first, last in [
        ("impacts", "ground-slam", "furnace-ground", 0, 7),
        ("fire", "fire-ring", "furnace-eruption", 9, 20),
    ]:
        folder = EXPORT / group / source
        raw = json.loads((folder / f"{source}.json").read_text("utf-8"))
        info = raw["meta"]["pixelfx"]
        width, height = info["frameSize"]
        selected = raw["frames"][first:last+1]
        sheet = Image.new("RGBA", (width * 4, height * ((len(selected) + 3) // 4)))
        frames = []
        with Image.open(folder / f"{source}.png") as image:
            for index, entry in enumerate(selected):
                box = entry["frame"]
                x, y = box["x"], box["y"]
                left, top = index % 4 * width, index // 4 * height
                sheet.paste(image.crop((x, y, x + width, y + height)), (left, top))
                frames.append({"x":left, "y":top, "w":width, "h":height})
        sheet.save(EFFECTS / f"{name}.png", optimize=True)
        manifest["effects"][name] = {
            "src": f"/static/sprites/effects/{name}.png",
            "size": list(sheet.size), "pivot": info["pivot"], "fps": info["fps"],
            "frames": frames,
        }
    add_warm_ground(manifest)
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warm-ground", action="store_true", help="Recolor the existing ground atlas only")
    if parser.parse_args().warm_ground:
        path = EFFECTS / "manifest.json"
        manifest = json.loads(path.read_text("utf-8"))
        add_warm_ground(manifest)
        path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", "utf-8")
        return
    build({
        "trailQi1": [SET, ((34,64),(40,40),(44,74),(47,89),(25,77),(19,89),(46,45),(58,48),1.57), LOW],
        "trailQi2": [BACK, ((35,64),(38,43),(45,77),(49,89),(23,76),(18,89),(45,50),(54,52),1.41), SET],
        "trailQi3": [LOW, HIGH, ((37,67),(44,47),(46,76),(53,89),(22,75),(15,89),(49,51),(58,49),1.59), LOW],
    }, {"trailQi1":[1,1,1],"trailQi2":[1,1,1],"trailQi3":[2,1,1]})
    repack()


if __name__ == "__main__":
    main()

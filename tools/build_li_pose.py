"""由现有待机精灵补绘离火动作，保留原调色板、脚底和独立剑。"""

import json
from pathlib import Path

from PIL import Image, ImageDraw


ROOT = Path(__file__).resolve().parents[1]
PLAYER_DIR = ROOT / "static/sprites/player"

# 上身前倾像素、肘点、握点与独立剑角。脚底沿用源图。
POSES = (
    (-2, (36, 50), (43, 48), .05),
    (-5, (30, 49), (38, 42), -.92),
    (7, (48, 48), (57, 53), 1.57),
    (1, (42, 52), (47, 56), 1.02),
)
OUTLINE = (30, 26, 30, 255)
CLOTH = (45, 48, 62, 255)
SEAM = (55, 60, 77, 255)
WRIST = (153, 107, 79, 255)
HAND = (225, 190, 159, 255)


def body_frame(source, lean, elbow, grip):
    frame = Image.new("RGBA", source.size)
    # 只取原躯干，清掉原持剑小臂。双腿、衣角和脚底完整保留。
    for y in range(65):
        limit = 64
        if 44 <= y <= 48:
            limit = 41
        elif 49 <= y <= 55:
            limit = 41 if y < 53 else 40
        offset = round(lean * min(1, (65 - y) / 45))
        frame.alpha_composite(source.crop((0, y, limit, y + 1)), (offset, y))
    frame.alpha_composite(source.crop((0, 65, 64, 96)), (0, 65))

    shoulder = (37 + round(lean * .6), 39)
    draw = ImageDraw.Draw(frame)
    draw.line((shoulder, elbow, grip), fill=OUTLINE, width=7)
    draw.rectangle((elbow[0] - 2, elbow[1] - 2, elbow[0] + 2, elbow[1] + 2), fill=OUTLINE)
    draw.line((shoulder, elbow, grip), fill=CLOTH, width=5)
    draw.line((shoulder, elbow), fill=SEAM, width=2)
    x, y = grip
    draw.rectangle((x - 2, y - 2, x + 2, y + 2), fill=WRIST)
    draw.rectangle((x - 1, y - 1, x + 1, y + 1), fill=HAND)
    return frame


def main():
    manifest_path = PLAYER_DIR / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    source_path = ROOT / manifest["animations"]["idle"]["src"].lstrip("/")
    with Image.open(source_path) as sprite:
        source = sprite.convert("RGBA").crop((0, 0, 64, 96))
    sheet = Image.new("RGBA", (64 * len(POSES), 96))
    frames = []
    for index, (lean, elbow, grip, angle) in enumerate(POSES):
        sheet.alpha_composite(body_frame(source, lean, elbow, grip), (64 * index, 0))
        frames.append({"hand": list(grip), "weaponAngle": angle})
    sheet.save(PLAYER_DIR / "combat/li.png")
    manifest["clips"]["li"] = {
        "src": "/static/sprites/player/combat/li.png",
        "frameCount": len(frames),
        "fps": 12,
        "frames": frames,
    }
    manifest_path.write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()

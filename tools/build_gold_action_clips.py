"""Bake original full-body gold/fire poses using the existing swordsman's palette and head."""
import json
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
PLAYER = ROOT / "static/sprites/player"

# Hips, shoulder, leading knee/foot, trailing knee/foot, elbow, hand, sword angle.
# Foot Y is the bottom anchor. Shared poses at cuts keep the sword and weight continuous.
SET = ((31,64),(34,40),(39,75),(42,89),(25,77),(22,89),(41,47),(47,52),1.15)
LOW = ((36,64),(40,42),(46,75),(48,89),(25,75),(20,89),(47,45),(51,54),2.55)
BACK = ((31,63),(31,38),(39,75),(44,89),(22,76),(22,89),(23,45),(17,46),3.65)
HIGH = ((30,65),(31,42),(37,76),(44,89),(23,77),(21,89),(28,34),(35,27),-.67)
CUTS = {
    "goldSlash1": [SET,
        ((29,65),(27,39),(38,74),(42,89),(23,77),(22,89),(24,39),(24,32),-.85),
        ((36,63),(39,38),(44,73),(47,87),(26,77),(22,89),(47,38),(54,41),1.21),
        ((39,64),(43,43),(47,75),(48,89),(28,76),(22,89),(50,46),(57,53),1.82),
        ((38,65),(42,44),(47,76),(48,89),(27,75),(19,89),(49,50),(54,57),1.9), LOW],
    "goldSlash2": [LOW,
        ((36,65),(39,46),(46,77),(48,89),(24,77),(20,89),(45,54),(45,62),2.8),
        ((35,63),(37,40),(45,75),(48,89),(26,74),(22,87),(42,47),(52,47),1.82),
        ((32,61),(33,37),(43,75),(47,89),(25,73),(23,85),(34,32),(41,37),.63),
        ((31,62),(30,37),(41,74),(45,89),(23,74),(23,89),(22,40),(16,43),3.76), BACK],
    "goldSlash3": [BACK, HIGH,
        ((37,62),(43,40),(45,75),(47,89),(25,75),(20,89),(49,41),(54,38),1.22),
        ((39,66),(45,48),(47,78),(49,89),(26,75),(21,89),(50,54),(58,60),1.94),
        ((38,69),(44,52),(47,78),(48,89),(28,78),(21,89),(49,60),(54,68),1.7), SET],
    "goldDashFront": [
        ((27,66),(35,48),(42,72),(44,82),(19,77),(14,89),(40,52),(44,60),1.55),
        ((29,64),(44,49),(47,69),(52,78),(19,75),(10,84),(43,57),(51,58),1.75),
        ((31,65),(45,46),(45,73),(51,89),(19,77),(12,87),(46,51),(54,54),1.4), LOW],
    "goldDashBack": [
        ((35,65),(28,44),(46,73),(50,83),(21,76),(20,89),(42,47),(49,46),.45),
        ((34,64),(21,47),(49,69),(57,78),(19,75),(12,85),(31,47),(42,47),.30),
        ((34,66),(24,44),(46,73),(53,83),(19,77),(17,89),(35,47),(44,45),.25),
        ((33,65),(26,43),(42,76),(48,89),(24,74),(20,89),(36,45),(47,44),.33)],
}
CUTS["goldLunge"] = [CUTS["goldDashFront"][2],
    ((35,65),(43,46),(46,77),(50,89),(21,75),(13,88),(47,48),(50,43),-.36),
    ((37,64),(44,43),(46,74),(48,89),(21,75),(17,89),(49,45),(58,44),1.50),
    ((39,64),(45,44),(48,75),(49,89),(25,76),(18,89),(50,46),(59,47),1.68),
    *CUTS["goldSlash1"][4:]]
CUTS["goldRecoilQi"] = [CUTS["goldDashBack"][-1],
    ((33,63),(24,43),(42,77),(48,89),(24,74),(20,89),(30,49),(38,52),-.3),
    ((34,65),(28,43),(43,77),(48,89),(24,75),(20,89),(39,43),(56,41),.08),
    ((33,65),(31,42),(41,76),(48,89),(24,75),(21,89),(41,49),(53,50),.53)]

def paint_empty_forearm(draw, elbow, wrist, ink, cloth, cuff, skin, light):
    """Use a connected sleeve, cuff and hand at the sprite's native resolution."""
    x, y = wrist
    dx, dy = elbow[0] - x, elbow[1] - y
    length = max(abs(dx), abs(dy), 1)
    cuff_x, cuff_y = x + round(3 * dx / length), y + round(3 * dy / length)
    draw.line([elbow, (cuff_x, cuff_y)], fill=ink, width=7)
    draw.line([elbow, (cuff_x, cuff_y)], fill=cloth, width=4)
    cross = (0, 2) if abs(dx) >= abs(dy) else (2, 0)
    draw.polygon([(x-2,y-1),(x-1,y-2),(x+1,y-2),(x+2,y-1),
                  (x+2,y+1),(x+1,y+2),(x-2,y+1)], fill=ink)
    draw.rectangle((x-1,y-1,x+1,y+1), fill=skin)
    draw.point((x,y-1), fill=light)
    draw.line([(cuff_x-cross[0],cuff_y-cross[1]), (cuff_x+cross[0],cuff_y+cross[1])],
              fill=cuff)



def build(clips=CUTS, phase_counts=None, *, separate_limbs=False, pose_renderer=None):
    path = PLAYER / "manifest.json"
    manifest = json.loads(path.read_text("utf-8"))
    pose = Image.open(PLAYER / "base/idle.png").convert("RGBA").crop((0, 0, 64, 96))
    head = pose.crop((12, 13, 45, 39))
    palette = [c for _, c in pose.getcolors(6144) if c[3]]
    inks = [(13,19,28), (38,46,62), (69,84,102), (104,111,121),
            (112,75,52), (178,130,99), (214,169,127), (95,56,44)]
    ink, dark, blue, edge, leather, skin, skin_light, cord = [
        min(palette, key=lambda color: sum((color[i] - c[i]) ** 2 for i in range(3))) for c in inks
    ]
    for name, keys in clips.items():
        sheet = Image.new("RGBA", (64 * len(keys), 96))
        frames = []
        for index, (hip, shoulder, knee, foot, far_knee, far_foot, elbow, hand, angle, *off_arm) in enumerate(keys):
            if pose_renderer:
                frame = pose_renderer(name, index, keys[index], head)
            else:
                frame = Image.new("RGBA", (64, 96))
                draw = ImageDraw.Draw(frame)
                hx, hy = hip
                sx, sy = shoulder
                for side, leg, boot, cloth in [(-5, far_knee, far_foot, dark), (5, knee, foot, blue)]:
                    kx, ky = leg
                    bx, by = boot
                    ankle = (bx, by-4)
                    draw.line([(hx+side,hy-3), leg, ankle], fill=ink, width=10)
                    draw.line([(hx+side,hy-3), leg], fill=cloth, width=7)
                    draw.line([(kx+1,ky-1), (bx+1,by-6)], fill=dark, width=5)
                    draw.line([(kx-2,ky+3), (kx+3,ky+2)], fill=leather, width=2)
                    draw.polygon([(bx-4,by-5),(bx+2,by-5),(bx+5,by-2),(bx+6,by),(bx-4,by)], fill=ink)
                    draw.line([(bx-2,by-3),(bx+3,by-3)], fill=edge)
                    if separate_limbs:
                        seam = edge if side > 0 else leather
                        draw.line([(kx-2,ky),(kx-1,ky+4),(bx-1,by-5)], fill=seam, width=1)
                off_elbow, off_hand = off_arm or ((sx-13,sy+12),(hx-8,hy-4))
                ox, oy = off_elbow
                wx, wy = off_hand
                # A tucked wrist comes across the front of the waist. The upper sleeve
                # stays behind the body and the forearm is painted exactly once.
                foreground = separate_limbs and (
                    hx-8 <= wx <= hx+10 and hy-15 <= wy <= hy
                    and abs(wx-hx) < abs(ox-hx)
                )
                arm = [(sx-7,sy+2),off_elbow]
                if not separate_limbs:
                    arm.append(off_hand)
                draw.line(arm, fill=ink, width=9)
                draw.line(arm, fill=dark, width=6)
                if separate_limbs and not foreground:
                    paint_empty_forearm(draw, off_elbow, off_hand, ink, blue, edge, skin, skin_light)
                elif off_arm and not separate_limbs:
                    draw.line([off_elbow,off_hand], fill=leather, width=4)
                    draw.point(off_hand, fill=skin_light)
                draw.polygon([(sx-9,sy-5),(sx+8,sy-5),(hx+9,hy+4),(hx+12,hy+10),
                              (hx+3,hy+7),(hx-5,hy+12),(hx-13,hy+4),(hx-8,hy-4)], fill=ink)
                draw.polygon([(sx-7,sy-4),(sx+7,sy-3),(hx+8,hy+2),(hx+10,hy+8),
                              (hx+3,hy+5),(hx-6,hy+10),(hx-11,hy+3)], fill=dark)
                draw.polygon([(sx-6,sy-3),(sx+5,sy-3),(hx-2,hy-2),(hx-8,hy+3)], fill=blue)
                draw.line([(sx-4,sy-4),(sx+1,sy+7),(hx-2,hy-1)], fill=edge, width=2)
                draw.line([(hx-8,hy-4),(hx+8,hy-4)], fill=leather, width=3)
                draw.point((hx+1,hy-4), fill=skin_light)
                draw.line([(hx-6,hy-2),(hx-9+(hx-sx)//3,hy+11)], fill=cord, width=2)
                if separate_limbs:
                    draw.line([(hx-7,hy-6),(hx+5,hy-6)], fill=edge)
                    draw.line([(hx+7,hy+5),(hx+2,hy+7),(hx-3,hy+8)], fill=ink)
                if foreground:
                    paint_empty_forearm(draw, off_elbow, off_hand, ink, dark, edge, skin, skin_light)
                frame.alpha_composite(head, (sx-22, sy-26))
                draw.line([(sx+4,sy+2), elbow, hand], fill=ink, width=9)
                draw.line([(sx+3,sy+1), elbow], fill=blue, width=6)
                draw.line([elbow, hand], fill=leather, width=5)
                draw.line([(elbow[0],elbow[1]-1), (hand[0],hand[1]-1)], fill=skin, width=2)
                draw.rectangle((hand[0]-1,hand[1]-1,hand[0]+1,hand[1]+1), fill=skin_light)
                if separate_limbs:
                    draw.line([(elbow[0]-2,elbow[1]-2),(elbow[0]+1,elbow[1]-2)], fill=edge)
            sheet.alpha_composite(frame, (index*64,0))
            frames.append({"hand": list(hand), "weaponAngle": angle})
        filename = f"combat/{name}.png"
        sheet.save(PLAYER / filename)
        clip = {"src": f"/static/sprites/player/{filename}", "frameCount": len(keys), "fps": 20, "frames": frames}
        if phase_counts and name in phase_counts:
            clip["phaseFrames"] = phase_counts[name]
        elif phase_counts is None and len(keys) == 6:
            clip["phaseFrames"] = [2, 2, 2]
        manifest["clips"][name] = clip
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+"\n", "utf-8")


if __name__ == "__main__":
    build()

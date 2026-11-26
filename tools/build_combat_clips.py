"""从项目现有授权角色PNG改绘/烘焙战斗关键帧，不调用远程模型。
程序辅助补帧，非美术师手绘；保留原国风服装、独立剑及固定脚底。
"""
import json
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]

def build():
    path = ROOT / 'static/sprites/player/manifest.json'
    manifest = json.loads(path.read_text('utf-8'))
    source = Image.open(ROOT / manifest['animations']['idle']['src'].lstrip('/')).convert('RGBA').crop((0, 0, 64, 96))
    poses = {
        'slash1': [(39, 36, -.8, -3), (44, 37, .1, 0), (53, 49, 2.6, 3), (48, 53, 1.15, 0)],
        'slash2': [(52, 51, 2.8, -2), (47, 36, 3.2, 0), (37, 41, .05, 2), (48, 53, 1.15, 0)],
        'slash3': [(35, 32, -.65, -3), (42, 27, .1, -1), (54, 57, 4.25, 4), (48, 53, 1.15, 1)],
        'block': [(43, 44, .1, -2), (44, 43, .1, -1)],
        'parry': [(41, 42, -.1, -3), (48, 39, .3, 1)],
        'counter': [(39, 36, -.8, -3), (45, 39, .1, 0), (54, 45, 2.4, 4), (48, 53, 1.15, 0)],
        'qi': [(39, 46, 1.2, -2), (44, 44, 1.5, -1), (55, 42, 1.6, 3), (48, 53, 1.15, 0)],
        'dash': [(42, 49, 1.7, 1), (46, 51, 1.8, 3), (50, 51, 1.7, 4), (48, 53, 1.15, 1)],
        'hurt': [(40, 50, .8, -3), (45, 52, 1.0, -1)],
    }
    # 颜色均从现有有限调色板取最近色，避免引入新的杂色。
    palette = [c for _, c in source.getcolors(6144) if c[3]]
    def color(rgb):
        return min(palette, key=lambda c: sum((c[i]-rgb[i])**2 for i in range(3)))
    clips = {}
    for name, keys in poses.items():
        sheet = Image.new('RGBA', (64*len(keys), 96))
        frames = []
        for i, (hx, hy, angle, lean) in enumerate(keys):
            frame = Image.new('RGBA', (64, 96))
            frame.alpha_composite(source.crop((0, 65, 64, 90)), (0, 65))
            frame.alpha_composite(source.crop((0, 0, 64, 65)), (lean, 0))
            draw = ImageDraw.Draw(frame)
            shoulder = (39+lean, 40)
            elbow = ((shoulder[0]+hx)//2-3, (shoulder[1]+hy)//2+4)
            draw.line([shoulder, elbow, (hx, hy)], fill=color((30, 32, 40)), width=7)
            draw.line([shoulder, elbow], fill=color((59, 66, 81)), width=5)
            draw.line([elbow, (hx, hy)], fill=color((177, 140, 108)), width=3)
            draw.rectangle((hx-1, hy-1, hx+1, hy+1), fill=color((220, 183, 142)))
            sheet.alpha_composite(frame, (i*64, 0))
            frames.append({'hand': [hx, hy], 'weaponAngle': angle})
        dest = ROOT / f'static/sprites/player/combat/{name}.png'
        dest.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(dest)
        clips[name] = {'src': '/'+dest.relative_to(ROOT).as_posix(), 'frameCount': len(keys), 'fps': 12, 'frames': frames}
    death = Image.new('RGBA', (256, 96))
    death_frames = []
    for i, angle in enumerate((0, 25, 60, 90)):
        body = source.crop(source.getbbox()).rotate(angle, expand=True, resample=Image.Resampling.NEAREST)
        body.thumbnail((60, 84), Image.Resampling.NEAREST)
        frame = Image.new('RGBA', (64, 96))
        frame.alpha_composite(body, ((64-body.width)//2, 90-body.height))
        opaque = [(x,y) for y in range(30,90) for x in range(64) if frame.getpixel((x,y))[3]]
        hand = min(opaque, key=lambda pt: (pt[0]-46)**2+(pt[1]-(53+i*8))**2)
        death.alpha_composite(frame,(i*64,0))
        death_frames.append({'hand':list(hand),'weaponAngle':(1.15, .8, 1.3, 1.5707963267948966)[i]})
    death.save(ROOT / 'static/sprites/player/combat/death.png')
    clips['death']={'src':'/static/sprites/player/combat/death.png','frameCount':4,'fps':4,'frames':death_frames}
    manifest['clips'] = {**manifest.get('clips', {}), **clips}
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n', 'utf-8')
    print(f'Built {sum(len(v) for v in poses.values())} combat body frames; independent sword retained.')

if __name__ == '__main__':
    build()

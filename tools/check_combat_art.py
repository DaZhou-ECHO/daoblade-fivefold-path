"""验证新增动作及pixelfx本地图集。"""
import json
from pathlib import Path
from PIL import Image
from check_character_art import check
ROOT = Path(__file__).resolve().parents[1]
check()
m = json.loads((ROOT/'static/sprites/effects/manifest.json').read_text('utf-8'))
for key, spec in m['effects'].items():
    p = ROOT/spec['src'].lstrip('/')
    im = Image.open(p)
    assert im.format == 'PNG' and im.mode == 'RGBA'
    assert list(im.size) == spec['size']
    assert im.getchannel('A').getextrema()[0] == 0
    for f in spec['frames']:
        assert 0 <= f['x'] < f['x']+f['w'] <= im.width
        assert 0 <= f['y'] < f['y']+f['h'] <= im.height
        assert 0 <= spec['pivot'][0] <= f['w'] and 0 <= spec['pivot'][1] <= f['h']
print(f"PASS: {len(m['effects'])} local effect PNG atlases; PixelFX upstream {m['upstream']}")

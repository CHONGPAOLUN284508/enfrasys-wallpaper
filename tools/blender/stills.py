"""
Turns single Blender renders into the page's still images:
  - the starfish (critters.py star-*, one frame each) → src/assets/reef/star-<colour>.webp,
    which src/sank/Reef.ts draws once in place of its painted starfish
  - the clownfish of the fish set (fish.py → src/assets/fish/clown.webp) → a one-frame
    critter sheet, so the clownfish over the anemones match the 3D fish

    CRIT_OUT=/tmp/stars python tools/blender/critters.py star-f06e3c star-fa9646 star-dc505a star-f5aa3c
    python tools/blender/stills.py /tmp/stars
"""
import json
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
ASSETS = os.path.join(REPO, 'src', 'assets')


def stars(src):
    man = json.load(open(os.path.join(src, 'manifest.json')))
    for look, m in man.items():
        if look.startswith('star-'):
            im = Image.open(os.path.join(src, look + '.webp')).crop((0, 0, m['w'], m['h']))
            dst = os.path.join(ASSETS, 'reef', look + '.webp')
            im.save(dst, 'WEBP', quality=90, method=6)
            print('still', dst, im.size)


def clown():
    im = Image.open(os.path.join(ASSETS, 'fish', 'clown.webp')).convert('RGBA')
    x0, y0, x1, y1 = im.getbbox()
    im = im.crop((max(0, x0 - 4), max(0, y0 - 4), min(im.width, x1 + 4), min(im.height, y1 + 4)))
    w, h = 160, round(160 * 23 / 38)               # the clownfish critter's box, 38 × 23
    im.resize((w, h), Image.LANCZOS).save(os.path.join(ASSETS, 'critters', 'clown.webp'), 'WEBP', quality=90, method=6)
    path = os.path.join(ASSETS, 'critters', 'manifest.json')
    man = json.load(open(path))
    man['clown'] = dict(frames=1, cols=1, rows=1, w=w, h=h)
    json.dump(man, open(path, 'w'), indent=1, sort_keys=True)
    print('still clown', w, h)


if __name__ == '__main__':
    if len(sys.argv) > 1:
        stars(sys.argv[1])
    clown()

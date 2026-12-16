"""Draw the Brace app icons (192 and 512 px PNG).

A simple mark: three buildings on a warm ground, the middle one held by a
diagonal brace, one small rooftop tank. Drawn at 4x and downsampled. Content
stays inside the central 80% so it survives maskable cropping.

    python3 scripts/make-icons-brace.py
"""
from PIL import Image, ImageDraw

BG, GROUND, INK, ACCENT = '#e9e6df', '#cfcac0', '#1d232b', '#c2410c'
WALLS = ['#d9d2c5', '#c8ccd0', '#e2d6c6']
OUT = 'apps/brace/icons'


def draw(size):
    S = size * 4
    im = Image.new('RGB', (S, S), BG)
    d = ImageDraw.Draw(im)
    u = S / 100
    d.rectangle([10*u, 74*u, 90*u, 80*u], fill=GROUND)
    d.rectangle([16*u, 46*u, 34*u, 74*u], fill=WALLS[0], outline=INK, width=int(1.6*u))
    d.rectangle([38*u, 26*u, 62*u, 74*u], fill=WALLS[1], outline=INK, width=int(1.6*u))
    d.rectangle([66*u, 52*u, 84*u, 74*u], fill=WALLS[2], outline=INK, width=int(1.6*u))
    d.rectangle([70*u, 44*u, 77*u, 52*u], fill='#6f8fae', outline=INK, width=int(1.2*u))
    # the brace: an X across the tall building in the accent colour
    w = int(3.2*u)
    d.line([40*u, 72*u, 60*u, 28*u], fill=ACCENT, width=w)
    d.line([40*u, 28*u, 60*u, 72*u], fill=ACCENT, width=w)
    return im.resize((size, size), Image.LANCZOS)


for s in (192, 512):
    draw(s).save(f'{OUT}/icon-{s}.png', optimize=True)
    print('wrote', f'{OUT}/icon-{s}.png')

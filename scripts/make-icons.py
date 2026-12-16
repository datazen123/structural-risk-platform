"""Draw the Rubble Run 3D app icons (192 and 512 px PNG) from the game palette.

A simple mark, not a screenshot: a quad-rotor drone above a heap of rubble
slabs, with one green survivor dot. Drawn at 4x and downsampled for clean
edges. Content stays inside the central 80% so it survives maskable cropping.

    python3 scripts/make-icons.py
"""
from PIL import Image, ImageDraw

VOID, ACCENT, GOOD, COOL = '#0b0e13', '#f28d55', '#5fb397', '#6fb3cf'
SLABS = ['#8f9cb0', '#6d798c', '#515b6b']
OUT = 'apps/game3d/icons'


def draw(size):
    S = size * 4
    im = Image.new('RGB', (S, S), VOID)
    d = ImageDraw.Draw(im)
    u = S / 100  # work in a 100-unit square
    # rubble: three tilted slabs, lower third
    d.polygon([(14*u, 80*u), (50*u, 66*u), (54*u, 74*u), (18*u, 88*u)], fill=SLABS[1])
    d.polygon([(44*u, 70*u), (86*u, 76*u), (84*u, 86*u), (42*u, 80*u)], fill=SLABS[0])
    d.polygon([(26*u, 86*u), (70*u, 82*u), (72*u, 90*u), (24*u, 92*u)], fill=SLABS[2])
    # survivor in a void between slabs
    d.ellipse([(52*u, 76*u), (60*u, 84*u)], fill=GOOD)
    # drone: body, arms, four rotors
    cx, cy = 50*u, 40*u
    arm = 17*u
    for dx, dy in [(-1, -1), (1, -1), (-1, 1), (1, 1)]:
        x, y = cx + dx*arm, cy + dy*arm*0.62
        d.line([(cx, cy), (x, y)], fill=ACCENT, width=int(3.2*u))
        d.ellipse([(x-9*u, y-3.2*u), (x+9*u, y+3.2*u)], outline=ACCENT, width=int(2.4*u))
    d.rounded_rectangle([(cx-8*u, cy-5*u), (cx+8*u, cy+5*u)], radius=3*u, fill=ACCENT)
    # the drone's light: a faint cone down to the rubble
    d.line([(cx, cy+6*u), (cx, cy+14*u)], fill=COOL, width=int(2*u))
    return im.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    for n in (192, 512):
        draw(n).save(f'{OUT}/icon-{n}.png', optimize=True)
        print('wrote', f'{OUT}/icon-{n}.png')

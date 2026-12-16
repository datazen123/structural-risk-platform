"""Build the Brace HD building and street kits in headless Blender.

    python3 tools/assets/build_kit.py          # needs `pip install bpy` (5.3.x)

Writes apps/brace-hd/assets/raw/kit-<skin>.glb (uncompressed) and
apps/brace-hd/assets/kit.json (part manifest: role, bounding box, tags,
licence). tools/assets/compress.mjs then dedups, quantizes and meshopt-encodes
the .glb files into apps/brace-hd/assets/.

Every part is modelled here from primitives: no downloaded meshes, no textures,
so every asset is original to this repository (CC0-1.0 dedication, see
apps/brace-hd/ASSETS.md). Each risk-feature part carries its FEMA P-154 / GEM
tag as glTF node extras, so the game's ground truth can be checked against the
model itself (tools/worldlint rule `label_truth`).

Conventions: metres; x east, y north, z up (the sim's axes). Façade parts face
south (-y) with their wall plane at y = 0 and the origin at the storey floor.
Free-standing props sit with their base at z = 0, centred on x = y = 0.
"""
import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
import bpy  # noqa: E402
import kitlib as K  # noqa: E402

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'brace-hd', 'assets')
LICENCE = 'CC0-1.0'
SOURCE = 'tools/assets/build_kit.py (procedural, original to this repo)'

# Risk feature tags: class id as the sim uses it (apps/brace/src/config.js).
FEMA = {
    0: {'cls': 0, 'key': 'roof_mass', 'gem': '~ROOF:heavy_equipment', 'p154': False},
    1: {'cls': 1, 'key': 'vertical_irregularity.added_storey', 'gem': 'IRVP:CHV', 'p154': True},
    2: {'cls': 2, 'key': 'vertical_irregularity.soft_storey', 'gem': 'IRVP:SOS', 'p154': True},
    3: {'cls': 3, 'key': 'falling_hazard.parapet_signage', 'gem': '~NSTR:parapet', 'p154': True},
    4: {'cls': 4, 'key': 'pounding.adjacent_height_difference', 'gem': 'BP1|BP2+height_diff', 'p154': True},
}

PARTS = []   # (object, meta)


def part(objs, name, role, skin, rwc, support, cls=None, **extra):
    ob = K.join(objs, name) if len(objs) > 1 else objs[0]
    ob.name = name
    meta = {'name': name, 'role': role, 'skin': skin, 'realWorldClass': rwc, 'support': support,
            'licence': LICENCE, 'source': SOURCE}
    if cls is not None:
        meta.update({'fema_cls': FEMA[cls]['cls'], 'fema_key': FEMA[cls]['key'], 'gem': FEMA[cls]['gem'],
                     'p154': FEMA[cls]['p154']})
    meta.update(extra)
    for k, v in meta.items():
        ob[k] = v
    PARTS.append((ob, meta))
    return ob


# ---------------------------------------------------------------- city kit
def city():
    S = 'city'
    frame = K.mat('#f1eee8', 0.6)
    dframe = K.mat('#3d444d', 0.5, 0.2)
    glass = K.mat('#4f6b80', 0.25)
    sill = K.mat('#b9b1a4')
    steel = K.mat('#6b7178', 0.5, 0.4)
    conc = K.mat('#bfb7a9')
    white = K.mat('#e9e7e1', 0.7)
    grey = K.mat('#8a9096', 0.6)
    tyre = K.mat('#2a2d31', 0.9)

    K.BEVEL_ON[0] = False
    # window bay: framed, inset glass, sill and a slim head
    o = [K.box(-0.8, -0.12, 0.85, 0.8, 0.0, 2.55, frame, 0.02),
         K.box(-0.68, -0.135, 0.97, 0.68, -0.05, 2.43, glass),
         K.box(-0.92, -0.24, 0.76, 0.92, 0.0, 0.86, sill, 0.015),
         ]
    part(o, 'city.win', 'win', S, 'window', 'wall', w=1.84, h=1.88)

    # informal added storey window: aluminium slider behind a security grille
    o = [K.box(-0.75, -0.08, 0.95, 0.75, 0.0, 2.2, K.mat('#a7adb3', 0.4, 0.5), 0.01),
         K.box(-0.66, -0.09, 1.03, 0.66, -0.04, 2.12, K.mat('#5d7486', 0.3))]
    for k in range(6):
        x = -0.62 + k * 0.248
        o.append(K.box(x - 0.018, -0.2, 0.98, x + 0.018, -0.16, 2.17, dframe))
    o.append(K.box(-0.7, -0.2, 0.98, 0.7, -0.16, 1.02, dframe))
    o.append(K.box(-0.7, -0.2, 2.13, 0.7, -0.16, 2.17, dframe))
    part(o, 'city.win_added', 'win_added', S, 'window', 'wall', w=1.5, h=1.25)

    # entrance door with a concrete hood
    o = [K.box(-0.62, -0.1, 0.0, 0.62, 0.0, 2.25, frame, 0.02),
         K.box(-0.5, -0.11, 0.0, 0.5, -0.05, 2.12, K.mat('#6b4f3a', 0.7)),
         K.box(0.3, -0.16, 1.0, 0.36, -0.11, 1.12, steel),
         K.box(-0.85, -0.85, 2.4, 0.85, 0.0, 2.55, conc, 0.02)]
    part(o, 'city.door', 'door', S, 'door', 'wall', w=1.24, h=2.25)

    # shopfront: half-raised roller shutter, glass, fascia and a striped awning
    o = [K.box(-1.45, -0.1, 0.0, 1.45, 0.0, 2.7, dframe, 0.02),
         K.box(-1.32, -0.11, 0.05, 1.32, -0.05, 1.5, glass),
         K.box(-1.32, -0.13, 1.5, 1.32, -0.06, 2.55, K.mat('#9aa1a8', 0.5, 0.3)),
         K.box(-1.5, -0.2, 2.7, 1.5, 0.0, 3.05, K.mat('#2f3a46', 0.6))]
    for k in range(6):
        col = '#b5523b' if k % 2 == 0 else '#f1eee8'
        o.append(K.wedge(-1.5 + k * 0.5, -1.2, 2.45, -1.0 + k * 0.5, -0.02, 2.95, K.mat(col, 0.8)))
    part(o, 'city.shop', 'shop', S, 'shopfront', 'wall', w=3.0, h=3.05)

    # cantilevered balcony with railing
    o = [K.box(-1.4, -1.1, -0.16, 1.4, 0.0, 0.0, conc, 0.02)]
    o.append(K.box(-1.4, -1.12, 0.95, 1.4, -1.04, 1.02, steel))
    for k in range(7):
        x = -1.35 + k * 0.45
        o.append(K.box(x - 0.015, -1.1, 0.0, x + 0.015, -1.07, 0.95, steel))
    for x in (-1.4, 1.37):
        o.append(K.box(x, -1.1, 0.95, x + 0.03, 0.0, 1.02, steel))
    part(o, 'city.balcony', 'balcony', S, 'balcony', 'cantilever', w=2.8, d=1.1)

    # wall AC unit on a bracket
    o = [K.box(-0.42, -0.34, 0.0, 0.42, -0.05, 0.56, white, 0.03),
         K.box(-0.05, -0.36, 0.1, 0.33, -0.33, 0.46, grey),          # fan grille
         K.box(-0.4, -0.36, -0.06, -0.36, 0.0, 0.0, steel), K.box(0.36, -0.36, -0.06, 0.4, 0.0, 0.0, steel)]
    part(o, 'city.ac', 'ac', S, 'ac_unit', 'bracket', w=0.84, h=0.56)

    # structural column (scaled in z to the storey it carries)
    part([K.box(-0.2, -0.2, 0.0, 0.2, 0.2, 1.0, K.mat('#c9c2b6'), 0.02)], 'city.column', 'column', S,
         'column', 'ground', cls=2, scalable='z')

    K.BEVEL_ON[0] = True
    # light coping (non-hazard roof edge), unit length along x
    part([K.box(-0.5, -0.3, 0.0, 0.5, 0.0, 0.35, conc)], 'city.coping', 'coping', S, 'roof_edge', 'roof',
         scalable='x')
    # heavy parapet with a cornice: falling hazard
    part([K.box(-0.5, -0.4, 0.0, 0.5, 0.0, 1.35, K.mat('#b3a998')),
          K.box(-0.5, -0.55, 1.15, 0.5, 0.05, 1.45, K.mat('#a39a8a'))],
         'city.parapet', 'parapet', S, 'parapet', 'roof', cls=3, scalable='x')
    # rooftop sign on a steel frame: falling hazard
    o = [K.box(-2.6, -0.25, 1.0, 2.6, 0.0, 3.4, K.mat('#f2c14e', 0.5), 0.03),
         K.box(-2.4, -0.27, 1.6, 2.4, -0.24, 2.8, K.mat('#c2410c', 0.5))]
    for x in (-2.2, -0.7, 0.7, 2.2):
        o.append(K.box(x - 0.08, 0.0, 0.0, x + 0.08, 0.16, 3.4, steel))
        o.append(K.box(x - 0.05, 0.16, 0.0, x + 0.05, 1.6, 0.1, steel))
    part(o, 'city.sign', 'sign', S, 'rooftop_sign', 'roof', cls=3, w=5.2, h=3.4)

    # rooftop plant: steel deck carrying two water tanks and condensers (4.2 x 4.2 x 3.2)
    o = [K.box(-2.1, -2.1, 0.0, 2.1, 2.1, 0.25, steel, 0.02),
         K.cyl(-1.0, 0.9, 0.25, 2.35, 0.95, K.mat('#2f3438', 0.6), 16, bevel=0.06),
         K.cyl(-1.0, 0.9, 2.35, 2.55, 0.55, K.mat('#2f3438', 0.6), 16),
         K.cyl(1.05, 0.9, 0.25, 2.85, 0.85, K.mat('#3f6f9e', 0.5), 16, bevel=0.06),
         K.cyl(1.05, 0.9, 2.85, 3.05, 0.45, K.mat('#3f6f9e', 0.5), 16),
         K.box(-1.8, -1.9, 0.25, -0.2, -0.6, 1.25, white, 0.04),
         K.box(0.2, -1.9, 0.25, 1.8, -0.6, 1.25, white, 0.04),
         K.cyl(-1.0, -1.25, 1.25, 1.3, 0.5, grey, 12), K.cyl(1.0, -1.25, 1.25, 1.3, 0.5, grey, 12)]
    part(o, 'city.plant', 'plant', S, 'roof_tank', 'roof', cls=0, w=4.2, h=3.2)
    part([K.box(-0.09, -0.09, 0.0, 0.09, 0.09, 1.0, steel)], 'city.leg', 'leg', S, 'stand_leg', 'roof',
         scalable='z')
    # pounding seam: the dark movement joint where a low roof meets a tall wall
    part([K.box(-0.5, -0.5, 0.0, 0.5, 0.5, 1.0, K.mat('#4a4f55', 0.9))], 'city.seam', 'seam', S,
         'building_joint', 'wall', cls=4, scalable='xyz')
    # hospital roof sign
    o = [K.box(-1.6, -0.2, 1.0, 1.6, 0.0, 4.2, K.mat('#f5f3ef', 0.5), 0.04),
         K.box(-0.45, -0.24, 1.6, 0.45, -0.18, 3.6, K.mat('#c62828', 0.5)),
         K.box(-1.0, -0.24, 2.15, 1.0, -0.18, 3.05, K.mat('#c62828', 0.5))]
    for x in (-1.2, 1.2):
        o.append(K.box(x - 0.08, 0.0, 0.0, x + 0.08, 0.15, 4.2, steel))
    part(o, 'city.hosp_sign', 'hosp_sign', S, 'hospital_sign', 'roof', w=3.2, h=4.2)

    # trees: a zelkova-like round canopy and a narrower ginkgo
    trunk = K.mat('#6b4f3a', 0.9)
    o = [K.cyl(0, 0, 0, 3.2, 0.22, trunk, 8, r_top=0.16),
         K.blob(0, 0, 4.6, 2.5, 2.5, 2.0, K.mat('#6f9e5a'), 2, squash_seed=1),
         K.blob(0.9, 0.4, 5.6, 1.6, 1.6, 1.4, K.mat('#7fae63'), 1, squash_seed=2),
         K.blob(-0.8, -0.5, 5.3, 1.5, 1.5, 1.3, K.mat('#5b8a4c'), 1, squash_seed=3)]
    part(o, 'city.tree_a', 'tree_a', S, 'tree', 'ground', sway=True)
    o = [K.cyl(0, 0, 0, 2.4, 0.18, trunk, 8, r_top=0.12),
         K.blob(0, 0, 4.4, 1.5, 1.5, 2.6, K.mat('#8fb35d'), 2, squash_seed=4),
         K.blob(0, 0, 6.6, 0.95, 0.95, 1.3, K.mat('#9fbf66'), 1, squash_seed=5)]
    part(o, 'city.tree_b', 'tree_b', S, 'tree', 'ground', sway=True)

    # street lamp
    o = [K.cyl(0, 0, 0, 0.4, 0.2, dframe, 8), K.cyl(0, 0, 0.4, 6.0, 0.08, dframe, 8),
         K.box(-0.05, -1.1, 5.9, 0.05, 0.0, 6.0, dframe),
         K.box(-0.2, -1.4, 5.7, 0.2, -0.9, 5.95, dframe, 0.02),
         K.box(-0.16, -1.36, 5.66, 0.16, -0.94, 5.7, K.mat('#ffe7a8', 0.3))]
    part(o, 'city.lamp', 'lamp', S, 'street_lamp', 'ground', light=True)
    # bench
    wood = K.mat('#9b6a43', 0.8)
    o = [K.box(-0.9, -0.25, 0.42, 0.9, 0.25, 0.48, wood, 0.01),
         K.box(-0.9, 0.2, 0.5, 0.9, 0.26, 0.9, wood, 0.01)]
    for x in (-0.75, 0.75):
        o.append(K.box(x - 0.04, -0.22, 0.0, x + 0.04, 0.22, 0.42, dframe))
    part(o, 'city.bench', 'bench', S, 'bench', 'ground')
    # utility pole with a cross-arm (wires are drawn by the composer)
    o = [K.cyl(0, 0, 0, 9.0, 0.16, K.mat('#8b8378', 0.9), 8, r_top=0.12),
         K.box(-0.9, -0.06, 8.2, 0.9, 0.06, 8.32, K.mat('#6b6459')),
         K.cyl(0.35, 0.0, 6.6, 7.4, 0.25, grey, 8)]
    part(o, 'city.pole', 'pole', S, 'utility_pole', 'ground')

    # cars: hatchback and kei van (4.0-4.4 m long, along x)
    def car(name, col, L, H, van):
        body = K.mat(col, 0.35, 0.1)
        o = [K.box(-L / 2, -0.85, 0.3, L / 2, 0.85, 0.95, body, 0.12)]
        if van:
            o.append(K.box(-L / 2 + 0.2, -0.8, 0.95, L / 2 - 0.5, 0.8, H, body, 0.1))
            o.append(K.box(L / 2 - 0.62, -0.78, 1.0, L / 2 - 0.45, 0.78, H - 0.1, glass))
        else:
            o.append(K.box(-L / 2 + 0.7, -0.78, 0.95, L / 2 - 1.0, 0.78, H, body, 0.12))
            o.append(K.box(L / 2 - 1.08, -0.74, 1.0, L / 2 - 0.95, 0.74, H - 0.08, glass))
            o.append(K.box(-L / 2 + 0.62, -0.74, 1.0, -L / 2 + 0.75, 0.74, H - 0.08, glass))
        o.append(K.box(-L / 2 + 0.75, -0.8, 1.02, L / 2 - 1.1, -0.77, H - 0.1, glass))
        o.append(K.box(-L / 2 + 0.75, 0.77, 1.02, L / 2 - 1.1, 0.8, H - 0.1, glass))
        for x in (-L / 2 + 0.75, L / 2 - 0.75):
            for y in (-0.82, 0.62):
                c = K.cyl(0, 0, 0, 0.2, 0.33, tyre, 12)
                for v in c.data.vertices:     # stand the disc up: axis along y
                    vx, vy, vz = v.co.x, v.co.y, v.co.z
                    v.co.x, v.co.y, v.co.z = x + vx, y + vz, 0.33 + vy
                o.append(c)
        o.append(K.box(L / 2 - 0.05, -0.7, 0.55, L / 2 + 0.02, -0.45, 0.7, K.mat('#fff4d6', 0.3)))
        o.append(K.box(L / 2 - 0.05, 0.45, 0.55, L / 2 + 0.02, 0.7, 0.7, K.mat('#fff4d6', 0.3)))
        part(o, name, name.split('.')[1], S, 'car', 'ground', length=L)
    car('city.car_a', '#d9dde1', 4.1, 1.5, False)
    car('city.car_b', '#b8423a', 3.4, 1.8, True)

    # supply truck (cab + box) and ambulance
    def truck(name, cab, box_col, stripe, L=6.4):
        o = [K.box(L / 2 - 1.7, -1.05, 0.45, L / 2, 1.05, 2.5, K.mat(cab, 0.4), 0.12),
             K.box(L / 2 - 0.12, -0.95, 1.5, L / 2 + 0.01, 0.95, 2.3, glass),
             K.box(-L / 2, -1.15, 0.5, L / 2 - 1.8, 1.15, 3.1, K.mat(box_col, 0.6), 0.06),
             K.box(-L / 2 + 0.3, -1.17, 1.5, L / 2 - 2.1, -1.15, 1.9, K.mat(stripe, 0.5)),
             K.box(-L / 2 + 0.3, 1.15, 1.5, L / 2 - 2.1, 1.17, 1.9, K.mat(stripe, 0.5))]
        for x in (-L / 2 + 1.0, L / 2 - 1.1):
            for y in (-1.0, 0.75):
                c = K.cyl(0, 0, 0, 0.25, 0.45, tyre, 12)
                for v in c.data.vertices:
                    vx, vy, vz = v.co.x, v.co.y, v.co.z
                    v.co.x, v.co.y, v.co.z = x + vx, y + vz, 0.45 + vy
                o.append(c)
        return o
    part(truck('city.truck', '#2f6f9f', '#ecebe6', '#2f6f9f'), 'city.truck', 'truck', S, 'truck', 'ground', length=6.4)
    part(truck('city.ambulance', '#f5f3ef', '#f5f3ef', '#c62828', 5.6), 'city.ambulance', 'ambulance', S,
         'ambulance', 'ground', length=5.6)

    # person: an abstract figure, 1.72 m (no likeness)
    o = [K.cyl(-0.1, 0, 0, 0.82, 0.075, K.mat('#3d444d'), 6), K.cyl(0.1, 0, 0, 0.82, 0.075, K.mat('#3d444d'), 6),
         K.cyl(0, 0, 0.8, 1.45, 0.2, K.mat('#5b7fa6', 0.8), 8, r_top=0.18, bevel=0.05),
         K.blob(0, 0, 1.6, 0.12, 0.12, 0.13, K.mat('#c99a78', 0.8), 1)]
    part(o, 'city.person', 'person', S, 'person', 'ground')
    # bird (a soft chevron), 0.35 m wingspan
    o = [K.wedge(-0.18, -0.03, 0.0, 0.0, 0.03, 0.05, K.mat('#3d444d')), K.wedge(0.0, -0.03, 0.0, 0.18, 0.03, 0.05, K.mat('#3d444d'))]
    part(o, 'city.bird', 'bird', S, 'bird', 'air')
    K.BEVEL_ON[0] = False
    # debris chunks: broken slab and a block cluster with rebar
    o = [K.box(-1.1, -0.7, 0.0, 1.0, 0.8, 0.35, K.mat('#9a9184'), 0.05),
         K.box(-0.6, -0.4, 0.3, 0.5, 0.5, 0.75, K.mat('#857c70'), 0.06),
         K.box(0.2, -0.05, 0.3, 1.3, 0.02, 0.38, K.mat('#7a5a44', 0.7, 0.4))]
    part(o, 'city.debris_a', 'debris_a', S, 'rubble', 'ground')
    o = [K.box(-0.7, -0.7, 0.0, 0.7, 0.6, 0.5, K.mat('#a39a8a'), 0.08),
         K.box(-0.3, -0.2, 0.45, 0.6, 0.5, 0.9, K.mat('#bfb7a9'), 0.06),
         K.box(-0.9, 0.1, 0.0, -0.3, 0.9, 0.3, K.mat('#857c70'), 0.05)]
    part(o, 'city.debris_b', 'debris_b', S, 'rubble', 'ground')
    K.BEVEL_ON[0] = True
    # school football goal (7.3 x 2.4 m)
    o = [K.box(-3.66, -0.06, 0, -3.54, 0.06, 2.44, white), K.box(3.54, -0.06, 0, 3.66, 0.06, 2.44, white),
         K.box(-3.66, -0.06, 2.38, 3.66, 0.06, 2.5, white),
         K.box(-3.66, 0.06, 0.0, 3.66, 1.6, 0.04, K.mat('#d9dde1', 0.9))]
    part(o, 'city.goal', 'goal', S, 'football_goal', 'ground')


# ---------------------------------------------------------------- grove kit
def grove():
    S = 'grove'
    dwood = K.mat('#6e4a2f', 0.85)
    lwood = K.mat('#c79a6b', 0.85)
    glow = K.mat('#ffd88a', 0.4)
    leafA, leafB, leafC = K.mat('#5aa05f'), K.mat('#6fb26a'), K.mat('#4c8f57')
    cream = K.mat('#fff3df', 0.8)
    stone = K.mat('#a9a39a', 0.9)

    K.BEVEL_ON[0] = False
    # round-topped window with a timber frame and shutters
    o = [K.box(-0.7, -0.14, 0.9, 0.7, 0.0, 2.3, dwood, 0.04),
         K.box(-0.56, -0.15, 1.02, 0.56, -0.08, 2.18, glow),
         K.box(-1.0, -0.1, 0.95, -0.72, -0.02, 2.25, K.mat('#4c8f57', 0.8), 0.02),
         K.box(0.72, -0.1, 0.95, 1.0, -0.02, 2.25, K.mat('#4c8f57', 0.8), 0.02)]
    part(o, 'grove.win', 'win', S, 'window', 'wall', w=2.0, h=1.52)
    o = [K.box(-0.55, -0.1, 1.0, 0.55, 0.0, 2.0, K.mat('#e3c48c', 0.9), 0.05),
         K.box(-0.42, -0.11, 1.12, 0.42, -0.06, 1.88, glow)]
    for k in range(4):
        x = -0.36 + k * 0.24
        o.append(K.box(x - 0.02, -0.14, 1.12, x + 0.02, -0.1, 1.88, dwood))
    part(o, 'grove.win_added', 'win_added', S, 'window', 'wall', w=1.1, h=1.0)
    o = [K.box(-0.65, -0.12, 0.0, 0.65, 0.0, 2.3, dwood, 0.04),
         K.box(-0.52, -0.13, 0.0, 0.52, -0.06, 2.15, K.mat('#9b6a43', 0.8)),
         K.box(0.26, -0.16, 1.0, 0.36, -0.13, 1.1, glow),
         K.box(-0.9, -0.9, 2.35, 0.9, 0.0, 2.5, leafC, 0.04)]
    part(o, 'grove.door', 'door', S, 'door', 'wall', w=1.3, h=2.3)
    # market stall front with a cloth canopy
    o = [K.box(-1.45, -0.1, 0.0, 1.45, 0.0, 2.7, dwood, 0.03),
         K.box(-1.3, -0.11, 0.05, 1.3, -0.05, 2.5, K.mat('#8a5a3a', 0.9)),
         K.box(-1.4, -0.6, 0.8, 1.4, -0.1, 0.95, lwood, 0.02)]
    for k in range(6):
        col = '#b0306a' if k % 2 == 0 else '#fff3df'
        o.append(K.wedge(-1.5 + k * 0.5, -1.2, 2.45, -1.0 + k * 0.5, -0.02, 2.95, K.mat(col, 0.9)))
    part(o, 'grove.shop', 'shop', S, 'shopfront', 'wall', w=3.0, h=2.95)
    o = [K.box(-1.4, -1.1, -0.18, 1.4, 0.0, 0.0, lwood, 0.03)]
    for k in range(6):
        x = -1.35 + k * 0.54
        o.append(K.box(x - 0.04, -1.08, 0.0, x + 0.04, -1.02, 0.9, dwood))
    o.append(K.box(-1.4, -1.12, 0.88, 1.4, -1.0, 0.98, dwood, 0.02))
    for x in (-1.2, 1.2):
        o.append(K.box(x - 0.05, -1.0, -0.9, x + 0.05, -0.05, -0.8, dwood))
    part(o, 'grove.balcony', 'balcony', S, 'balcony', 'cantilever', w=2.8, d=1.1)
    o = [K.box(-0.3, -0.36, 0.0, 0.3, -0.05, 0.5, K.mat('#5aa05f', 0.8), 0.06),
         K.box(-0.32, -0.38, -0.06, 0.32, 0.0, 0.0, dwood)]
    part(o, 'grove.ac', 'ac', S, 'flower_box', 'bracket', w=0.64, h=0.5)
    part([K.cyl(0, 0, 0.0, 1.0, 0.2, K.mat('#7a4f31', 0.9), 8)], 'grove.column', 'column', S, 'stilt', 'ground',
         cls=2, scalable='z')
    K.BEVEL_ON[0] = True
    part([K.box(-0.5, -0.3, 0.0, 0.5, 0.0, 0.3, dwood)], 'grove.coping', 'coping', S, 'roof_edge', 'roof',
         scalable='x')
    part([K.box(-0.5, -0.4, 0.0, 0.5, 0.0, 1.3, stone), K.box(-0.5, -0.5, 1.1, 0.5, 0.05, 1.4, K.mat('#8f887d'))],
         'grove.parapet', 'parapet', S, 'parapet', 'roof', cls=3, scalable='x')
    # heavy banner on two poles
    o = [K.box(-2.4, -0.12, 1.2, 2.4, 0.0, 3.3, K.mat('#b0306a', 0.9), 0.03),
         K.box(-1.8, -0.14, 1.8, 1.8, -0.11, 2.7, cream)]
    for x in (-2.5, 2.5):
        o.append(K.cyl(x, 0.05, 0.0, 3.6, 0.1, dwood, 8))
    part(o, 'grove.sign', 'sign', S, 'banner', 'roof', cls=3, w=5.2, h=3.6)
    # honey pot on a plank deck (4.2 x 4.2 x 3.2): the Grove's rooftop mass
    o = [K.box(-2.1, -2.1, 0.0, 2.1, 2.1, 0.25, lwood, 0.03),
         K.cyl(0.0, 0.3, 0.25, 2.6, 1.45, K.mat('#e0a526', 0.45), 18, r_top=1.0, bevel=0.15),
         K.cyl(0.0, 0.3, 2.6, 3.0, 1.05, K.mat('#a8721a', 0.5), 18),
         K.cyl(-1.4, -1.4, 0.25, 0.95, 0.4, K.mat('#d1b48c'), 10)]
    part(o, 'grove.plant', 'plant', S, 'honey_pot', 'roof', cls=0, w=4.2, h=3.0)
    part([K.box(-0.1, -0.1, 0.0, 0.1, 0.1, 1.0, dwood)], 'grove.leg', 'leg', S, 'stand_leg', 'roof', scalable='z')
    part([K.box(-0.5, -0.5, 0.0, 0.5, 0.5, 1.0, K.mat('#4a3322', 0.9))], 'grove.seam', 'seam', S,
         'building_joint', 'wall', cls=4, scalable='xyz')
    o = [K.box(-1.6, -0.2, 1.0, 1.6, 0.0, 4.2, cream, 0.06),
         K.blob(0.0, -0.3, 2.7, 0.9, 0.2, 0.8, K.mat('#c2412d', 0.6), 1)]
    for x in (-1.2, 1.2):
        o.append(K.cyl(x, 0.08, 0.0, 4.2, 0.1, dwood, 8))
    part(o, 'grove.hosp_sign', 'hosp_sign', S, 'healer_sign', 'roof', w=3.2, h=4.2)
    # leafy roof cap and mushroom cap: unit sizes, scaled to the roof by the composer
    part([K.blob(0, 0, 0.5, 0.5, 0.5, 0.5, leafA, 2, squash_seed=7)], 'grove.roofcap', 'roofcap', S,
         'thatch_roof', 'roof', scalable='xyz')
    o = [K.blob(0, 0, 0.45, 0.5, 0.5, 0.45, K.mat('#d9483b', 0.6), 2, squash_seed=8)]
    for k in range(7):
        a = k * 2.4
        o.append(K.blob(0.3 * math.cos(a), 0.3 * math.sin(a), 0.78 - 0.1 * (k % 2), 0.07, 0.07, 0.04, cream, 1))
    part(o, 'grove.mushcap', 'mushcap', S, 'mushroom_roof', 'roof', scalable='xyz')

    trunk = K.mat('#6e4a2f', 0.9)
    o = [K.cyl(0, 0, 0, 3.4, 0.4, trunk, 8, r_top=0.28),
         K.blob(0, 0, 5.0, 3.0, 3.0, 2.3, leafA, 2, squash_seed=11),
         K.blob(1.2, 0.6, 6.4, 1.9, 1.9, 1.6, leafB, 1, squash_seed=12),
         K.blob(-1.1, -0.7, 6.0, 1.8, 1.8, 1.5, leafC, 1, squash_seed=13)]
    part(o, 'grove.tree_a', 'tree_a', S, 'tree', 'ground', sway=True)
    o = [K.cyl(0, 0, 0, 2.0, 0.25, trunk, 8, r_top=0.2),
         K.cyl(0, 0, 1.6, 4.6, 1.8, leafC, 10, r_top=0.9),
         K.cyl(0, 0, 4.0, 6.6, 1.3, leafA, 10, r_top=0.15)]
    part(o, 'grove.tree_b', 'tree_b', S, 'tree', 'ground', sway=True)
    o = [K.cyl(0, 0, 0, 3.0, 0.08, dwood, 8), K.box(-0.05, -0.6, 2.9, 0.05, 0.0, 3.0, dwood),
         K.box(-0.2, -0.8, 2.25, 0.2, -0.4, 2.85, K.mat('#ffcf6b', 0.3), 0.05)]
    part(o, 'grove.lamp', 'lamp', S, 'lantern_post', 'ground', light=True)
    o = [K.box(-0.9, -0.25, 0.42, 0.9, 0.25, 0.5, lwood, 0.03)]
    for x in (-0.7, 0.7):
        o.append(K.box(x - 0.12, -0.2, 0.0, x + 0.12, 0.2, 0.42, dwood, 0.03))
    part(o, 'grove.bench', 'bench', S, 'bench', 'ground')
    # hand cart (2.8 m) and a larger supply wagon (4.6 m)
    def cart(L, col, cover):
        o = [K.box(-L / 2, -0.8, 0.6, L / 2, 0.8, 1.2, K.mat(col, 0.85), 0.05),
             K.box(L / 2, -0.05, 0.75, L / 2 + 1.0, 0.05, 0.85, dwood)]
        if cover:
            o.append(K.blob(0, 0, 1.25, L / 2 - 0.1, 0.85, 0.85, cream, 1))
        for x in (-L / 2 + 0.6, L / 2 - 0.6):
            for y in (-0.92, 0.82):
                c = K.cyl(0, 0, 0, 0.1, 0.5, dwood, 12)
                for v in c.data.vertices:
                    vx, vy, vz = v.co.x, v.co.y, v.co.z
                    v.co.x, v.co.y, v.co.z = x + vx, y + vz, 0.5 + vy
                o.append(c)
        return o
    part(cart(2.8, '#c79a6b', False), 'grove.car_a', 'car_a', S, 'hand_cart', 'ground', length=2.8)
    part(cart(4.6, '#9b6a43', True), 'grove.truck', 'truck', S, 'supply_wagon', 'ground', length=4.6)
    # villager (1.62 m, a rounded figure with a hood)
    o = [K.cyl(0, 0, 0, 1.15, 0.3, K.mat('#6a3fb5', 0.85), 8, r_top=0.2, bevel=0.06),
         K.blob(0, 0, 1.33, 0.15, 0.15, 0.16, K.mat('#e2b48c', 0.8), 1),
         K.cyl(0, 0, 1.4, 1.62, 0.2, K.mat('#7a4f31', 0.9), 8, r_top=0.03)]
    part(o, 'grove.person', 'person', S, 'villager', 'ground')
    # sheep (1.2 m long)
    o = [K.blob(0, 0, 0.62, 0.6, 0.38, 0.33, K.mat('#f4efe6', 0.95), 2, squash_seed=21),
         K.blob(0.62, 0, 0.72, 0.17, 0.13, 0.15, K.mat('#3a2a1c', 0.8), 1)]
    for x in (-0.35, 0.35):
        for y in (-0.18, 0.18):
            o.append(K.cyl(x, y, 0, 0.4, 0.05, K.mat('#3a2a1c', 0.8), 6))
    part(o, 'grove.sheep', 'animal', S, 'sheep', 'ground')
    o = [K.wedge(-0.18, -0.03, 0.0, 0.0, 0.03, 0.05, K.mat('#6e4a2f')), K.wedge(0.0, -0.03, 0.0, 0.18, 0.03, 0.05, K.mat('#6e4a2f'))]
    part(o, 'grove.bird', 'bird', S, 'bird', 'air')
    K.BEVEL_ON[0] = False
    o = [K.box(-1.0, -0.15, 0.0, 1.0, 0.15, 0.3, lwood, 0.04), K.box(-0.4, -0.8, 0.0, 0.5, 0.6, 0.25, dwood, 0.04),
         K.blob(0.3, 0.3, 0.3, 0.6, 0.5, 0.35, stone, 1)]
    part(o, 'grove.debris_a', 'debris_a', S, 'rubble', 'ground')
    o = [K.blob(0, 0, 0.3, 0.8, 0.7, 0.4, stone, 1, squash_seed=3), K.box(-0.9, 0.2, 0.0, 0.6, 0.45, 0.25, lwood, 0.04),
         K.blob(0.5, -0.4, 0.2, 0.4, 0.4, 0.3, leafC, 1)]
    part(o, 'grove.debris_b', 'debris_b', S, 'rubble', 'ground')
    K.BEVEL_ON[0] = True
    o = [K.cyl(0, 0, 0, 1.2, 0.75, K.mat('#e3c48c', 0.95), 12, bevel=0.1)]
    part(o, 'grove.goal', 'goal', S, 'hay_bale', 'ground')


def main():
    os.makedirs(os.path.join(OUT, 'raw'), exist_ok=True)
    manifest = {'format': 'brace-hd.kit.v1', 'units': 'm', 'axes': 'x east, y north, z up (glTF: y up)',
                'generator': 'tools/assets/build_kit.py', 'blender': bpy.app.version_string, 'skins': {}}
    for skin, fn in (('city', city), ('grove', grove)):
        K.reset()
        PARTS.clear()
        fn()
        objs = [o for o, _ in PARTS]
        path = os.path.join(OUT, 'raw', f'kit-{skin}.glb')
        K.export(objs, path)
        parts = {}
        for ob, meta in PARTS:
            m = dict(meta)
            m['bbox'] = K.bbox(ob)
            m['tris'] = K.tris(ob)
            m['colors'] = sorted({s.material['hex'] for s in ob.material_slots if s.material})
            parts[meta['role']] = m
        manifest['skins'][skin] = {'file': f'kit-{skin}.glb', 'parts': parts}
        print(f'{skin}: {len(parts)} parts, {sum(p["tris"] for p in parts.values())} tris -> {path}')
    with open(os.path.join(OUT, 'kit.json'), 'w') as f:
        json.dump(manifest, f, indent=1, sort_keys=True)
        f.write('\n')


if __name__ == '__main__':
    main()

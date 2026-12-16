"""Small helpers for building low-poly kit parts in headless Blender (bpy 5.x).

Everything here is deterministic: no random calls without a fixed seed, so the
same script always writes the same .glb. Units are metres; Blender's axes match
the sim's (x east, y north, z up). Façade parts face -Y (south) with their wall
plane at y = 0 and stick out towards -y; the composer rotates them per side.
"""
import math
import bmesh
import bpy

_MATS = {}
# Façade parts are instanced thousands of times: no bevels there (tris budget).
BEVEL_ON = [True]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _MATS.clear()


def hex_rgb(h):
    h = h.lstrip('#')
    srgb = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # Blender stores linear colour; the glTF exporter writes it back as linear
    # baseColorFactor, which three.js reads as linear. Convert sRGB -> linear.
    return tuple(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in srgb) + (1.0,)


def mat(hexcol, rough=0.85, metal=0.0, name=None):
    key = (hexcol, rough, metal)
    if key in _MATS:
        return _MATS[key]
    m = bpy.data.materials.new(name or ('m_' + hexcol.lstrip('#')))
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = hex_rgb(hexcol)
    p.inputs['Roughness'].default_value = rough
    p.inputs['Metallic'].default_value = metal
    m['hex'] = hexcol
    _MATS[key] = m
    return m


def _obj(name, bm, material, smooth=False):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    if smooth:
        for poly in me.polygons:
            poly.use_smooth = True
    me.materials.append(material)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def box(x0, y0, z0, x1, y1, z1, material, bevel=0.0, name='box'):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x = x0 + (v.co.x + 0.5) * (x1 - x0)
        v.co.y = y0 + (v.co.y + 0.5) * (y1 - y0)
        v.co.z = z0 + (v.co.z + 0.5) * (z1 - z0)
    if bevel > 0 and BEVEL_ON[0]:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=2, profile=0.5, affect='EDGES')
    return _obj(name, bm, material)


def cyl(cx, cy, z0, z1, r, material, seg=12, r_top=None, name='cyl', bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg,
                          radius1=r, radius2=r if r_top is None else r_top, depth=z1 - z0)
    for v in bm.verts:
        v.co.x += cx
        v.co.y += cy
        v.co.z += (z0 + z1) / 2
    if bevel > 0:
        rim = [e for e in bm.edges if all(len(f.verts) > 4 for f in e.link_faces) or len(e.link_faces) == 2 and
               any(len(f.verts) > 4 for f in e.link_faces)]
        bmesh.ops.bevel(bm, geom=rim, offset=bevel, segments=2, profile=0.5, affect='EDGES')
    # smooth sides, crisp caps: split the cap faces off by marking them flat
    ob = _obj(name, bm, material)
    for poly in ob.data.polygons:
        poly.use_smooth = abs(poly.normal.z) < 0.7
    return ob


def blob(cx, cy, cz, rx, ry, rz, material, sub=2, name='blob', squash_seed=0):
    """Ico-sphere scaled to an ellipsoid with a fixed, seeded wobble (foliage)."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    for i, v in enumerate(bm.verts):
        k = 1.0 + 0.09 * math.sin(i * 12.9898 + squash_seed * 78.233)
        v.co.x = cx + v.co.x * rx * k
        v.co.y = cy + v.co.y * ry * k
        v.co.z = cz + v.co.z * rz * k
    return _obj(name, bm, material, smooth=True)


def wedge(x0, y0, z0, x1, y1, z1, material, name='wedge'):
    """Triangular prism along x: a gable/awning. Ridge at y0 edge top."""
    bm = bmesh.new()
    vs = [bm.verts.new(p) for p in [(x0, y0, z1), (x0, y1, z0), (x0, y0, z0),
                                    (x1, y0, z1), (x1, y1, z0), (x1, y0, z0)]]
    bm.faces.new([vs[0], vs[1], vs[2]])
    bm.faces.new([vs[5], vs[4], vs[3]])
    bm.faces.new([vs[0], vs[3], vs[4], vs[1]])
    bm.faces.new([vs[1], vs[4], vs[5], vs[2]])
    bm.faces.new([vs[2], vs[5], vs[3], vs[0]])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _obj(name, bm, material)


def join(objs, name):
    """Join objects into one mesh object (keeps per-face materials)."""
    for o in bpy.context.selected_objects:
        o.select_set(False)
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def bbox(ob):
    xs = [v.co.x for v in ob.data.vertices]
    ys = [v.co.y for v in ob.data.vertices]
    zs = [v.co.z for v in ob.data.vertices]
    return [round(min(xs), 3), round(min(ys), 3), round(min(zs), 3),
            round(max(xs), 3), round(max(ys), 3), round(max(zs), 3)]


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def export(objs, path):
    for o in bpy.context.scene.objects:
        o.select_set(o in objs)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True,
                              export_extras=True, export_apply=True, export_yup=True,
                              export_materials='EXPORT', export_normals=True,
                              export_animations=False)

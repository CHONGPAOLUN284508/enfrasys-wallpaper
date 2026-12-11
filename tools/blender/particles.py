"""
The air's bits, modelled and rendered in Blender: cherry petals, maple and beech
leaves, dandelion seeds and raindrops. Each turns through FRAMES frames of a tumble,
so Weather.ts can play them falling. Rows are colour variants.

    python tools/blender/particles.py      # → src/assets/air/{petals,leaves,seeds,rain}.webp
"""
import math, os, sys
import bpy
import numpy as np
from mathutils import Vector, Matrix
from PIL import Image

FRAMES = 16


def srgb(h):
    h = h.lstrip('#')
    s = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92 for c in s) + (1,)


def reset(px):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for c in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras, bpy.data.curves):
        for b in list(c):
            c.remove(b)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = px
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('air')
    sc.world = w
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.6, 0.72, 0.88, 1)
    bg.inputs['Strength'].default_value = 0.55
    for name, d, e in (('sun', (0.35, 0.4, 1.0), 2.6), ('back', (-0.2, 0.3, -1.0), 1.6)):
        L = bpy.data.lights.new(name, 'SUN')
        L.energy = e
        L.angle = math.radians(8)
        o = bpy.data.objects.new(name, L)
        sc.collection.objects.link(o)
        o.rotation_euler = Vector(d).normalized().to_track_quat('Z', 'Y').to_euler()
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 2.3
    cam.location = (0, 0, 10)
    return sc


def inside(px, py, poly):
    """point-in-polygon for arrays of points (even-odd rule)"""
    x0, y0 = poly[:, 0], poly[:, 1]
    x1, y1 = np.roll(x0, -1), np.roll(y0, -1)
    res = np.zeros(px.shape, bool)
    for a, b, c, d in zip(x0, y0, x1, y1):
        cross = ((b > py) != (d > py)) & (px < (c - a) * (py - b) / (d - b + 1e-12) + a)
        res ^= cross
    return res


def sheet(poly, n=72, bend=0.0, cup=0.0, twist=0.0):
    """a thin sheet cut to an outline (x along it, y across), bent along x and cupped across y"""
    poly = np.asarray(poly, np.float32)
    lo, hi = poly.min(0) - 0.02, poly.max(0) + 0.02
    xs = np.linspace(lo[0], hi[0], n)
    ys = np.linspace(lo[1], hi[1], max(8, int(n * (hi[1] - lo[1]) / (hi[0] - lo[0]))))
    gx, gy = np.meshgrid(xs, ys)
    ok = inside(gx, gy, poly)
    keep = ok.copy()
    keep[:-1, :] |= ok[1:, :]; keep[1:, :] |= ok[:-1, :]; keep[:, :-1] |= ok[:, 1:]; keep[:, 1:] |= ok[:, :-1]
    idx = -np.ones(gx.shape, np.int64)
    r, c = np.nonzero(keep)
    idx[r, c] = np.arange(len(r))
    X, Y = gx[r, c], gy[r, c]
    Z = bend * X ** 2 + cup * Y ** 2 + twist * X * Y
    a, b, cc, d = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
    # a quad is kept when its middle is inside the outline
    mid = inside((gx[:-1, :-1] + gx[1:, 1:]) / 2, (gy[:-1, :-1] + gy[1:, 1:]) / 2, poly)
    m = mid & (a >= 0) & (b >= 0) & (cc >= 0) & (d >= 0)
    quads = np.stack([a[m], b[m], cc[m], d[m]], 1)
    me = bpy.data.meshes.new('sheet')
    me.from_pydata(np.stack([X, Y, Z], 1).tolist(), [], quads.tolist())
    uv = me.uv_layers.new(name='UVMap')
    span = hi - lo
    for loop in me.loops:
        v = me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((v.x - lo[0]) / span[0], (v.y - lo[1]) / span[1])
    o = bpy.data.objects.new('sheet', me)
    bpy.context.scene.collection.objects.link(o)
    for p in me.polygons:
        p.use_smooth = True
    sol = o.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness = 0.012
    sol.offset = 0
    return o


def vein_image(kind, size=256, tmp='/tmp'):
    """the vein pattern in the sheet's uv square: 1 on a vein"""
    y, x = np.mgrid[0:size, 0:size] / (size - 1)
    X, Y = x * 2 - 1, 1 - y * 2   # Y up, as the sheet's v
    if kind == 'maple':
        # five main veins fanning from the stalk, finer ones between
        a = np.arctan2(X, Y + 0.5)
        r = np.hypot(X, Y + 0.5)
        main = np.exp(-((np.abs(((a / (np.pi / 2.5)) + 0.5) % 1 - 0.5)) * r * 9) ** 2)
        fine = 0.4 * np.exp(-((np.abs(((a / (np.pi / 10)) + 0.5) % 1 - 0.5)) * r * 6) ** 2)
        v = np.maximum(main, fine) * (r > 0.05)
    else:
        # a midrib and side veins swept toward the tip, in pairs
        mid = np.exp(-(Y * 40) ** 2)
        side = np.exp(-(((X * 4.5 - np.abs(Y) * 3.2) % 1 - 0.5) * 7) ** 2) * (np.abs(Y) > 0.03)
        v = np.maximum(mid, 0.6 * side)
    path = os.path.join(tmp, f'veins-{kind}.png')
    Image.fromarray((np.clip(v, 0, 1) * 255).astype(np.uint8)).save(path)
    img = bpy.data.images.load(path)
    img.colorspace_settings.name = 'Non-Color'
    return img


def leafy(name, colour, vein, translucent=0.35, veins=None, sheen=0.25, rough=0.55):
    """a petal or a leaf: lit through from behind, veins (a picture, or None) pressed in"""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = srgb(colour)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Sheen Weight'].default_value = sheen
    out = nt.nodes['Material Output']
    if veins is not None:
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = veins
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.35
        nt.links.new(tex.outputs['Color'], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], b.inputs['Normal'])
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.inputs['A'].default_value = srgb(colour)
        mix.inputs['B'].default_value = srgb(vein)
        nt.links.new(tex.outputs['Color'], mix.inputs['Factor'])
        nt.links.new(mix.outputs['Result'], b.inputs['Base Color'])
    tl = nt.nodes.new('ShaderNodeBsdfTranslucent')
    tl.inputs['Color'].default_value = srgb(colour)
    mx = nt.nodes.new('ShaderNodeMixShader')
    mx.inputs['Fac'].default_value = translucent
    nt.links.new(b.outputs[0], mx.inputs[1])
    nt.links.new(tl.outputs[0], mx.inputs[2])
    nt.links.new(mx.outputs[0], out.inputs['Surface'])
    return m


def petal_outline():
    pts = []
    for i in range(41):
        t = i / 40
        x = -0.95 + 1.9 * t
        w = 0.52 * math.sin(math.pi * min(1, t * 1.05)) ** 0.75 * (1 - 0.25 * t) + 0.02
        pts.append((x, w))
    # the notch at the tip
    pts += [(0.78, 0.0)]
    pts += [(x, -w) for x, w in reversed(pts[:-1])]
    return pts


def maple_outline():
    pts = []
    for i in range(240):
        a = -math.pi / 2 + 2 * math.pi * i / 240
        # five pointed lobes: the top one opposite the stalk (at the bottom)
        lobes = abs(math.cos(2.5 * (a + math.pi / 2 - math.pi))) ** 1.5
        teeth = 0.07 * abs(math.sin(15 * (a + math.pi / 2))) ** 2
        r = 0.42 + 0.58 * lobes + teeth * (0.4 + lobes)
        if abs(a + math.pi / 2) < 0.35 or abs(a - 3 * math.pi / 2) < 0.35:
            r = 0.3  # the notch where the stalk joins
        pts.append((r * math.sin(a + math.pi / 2) * 0.98, -r * math.cos(a + math.pi / 2)))
    return pts


def beech_outline():
    pts = []
    for i in range(80):
        t = i / 79
        x = -0.95 + 1.9 * t
        w = 0.48 * math.sin(math.pi * t) ** 0.85 * (1 + 0.15 * math.sin(2 * math.pi * t))
        w += 0.025 * abs(math.sin(18 * math.pi * t)) * (w > 0.05)
        pts.append((x, w))
    pts += [(x, -w) for x, w in reversed(pts)]
    return pts


def stalk(length, radius, colour, start, direction):
    bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=radius, depth=length)
    o = bpy.context.object
    d = Vector(direction).normalized()
    o.location = Vector(start) + d * length / 2
    o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    m = bpy.data.materials.new('stalk')
    m.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = srgb(colour)
    o.data.materials.append(m)
    return o


def seed():
    """a dandelion seed: the brown seed, its long beak, and the parachute of fine hairs"""
    objs = []
    body = stalk(0.32, 0.035, '#6b4a2a', (0, -0.95, 0), (0, 1, 0))
    body.scale = (1, 1, 1)
    objs.append(body)
    objs.append(stalk(0.75, 0.008, '#e9e4d6', (0, -0.63, 0), (0, 1, 0)))
    hair = bpy.data.materials.new('hair')
    hb = hair.node_tree.nodes['Principled BSDF']
    hb.inputs['Base Color'].default_value = (0.95, 0.95, 0.93, 1)
    hb.inputs['Sheen Weight'].default_value = 1.0
    hb.inputs['Emission Color'].default_value = (1, 1, 1, 1)
    hb.inputs['Emission Strength'].default_value = 0.25
    top = Vector((0, 0.12, 0))
    for i in range(36):
        a = 2 * math.pi * i / 36
        d = Vector((math.cos(a) * 0.9, 0.55, math.sin(a) * 0.9))
        h = stalk(0.62, 0.0055, '#ffffff', top, d)
        h.data.materials[0] = hair
        objs.append(h)
    return objs


def raindrop():
    """a falling drop, drawn out by its speed: glass in an open sky shows only its bright edges"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=1)
    o = bpy.context.object
    o.scale = (0.11, 1.0, 0.11)
    for p in o.data.polygons:
        p.use_smooth = True
    m = bpy.data.materials.new('water')
    nt = m.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    g = nt.nodes.new('ShaderNodeBsdfGlass')
    g.inputs['IOR'].default_value = 1.33
    g.inputs['Roughness'].default_value = 0.05
    # a faint bright core, as a streak of rain catches the light
    em = nt.nodes.new('ShaderNodeEmission')
    em.inputs['Color'].default_value = (0.85, 0.92, 1.0, 1)
    em.inputs['Strength'].default_value = 1.0
    mix = nt.nodes.new('ShaderNodeMixShader')
    mix.inputs['Fac'].default_value = 0.3
    nt.links.new(g.outputs[0], mix.inputs[1])
    nt.links.new(em.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], out.inputs['Surface'])
    o.data.materials.append(m)
    return [o]


def strip(sc, objs, px, tmp, axis=(1.0, 0.55, 0.25), frames=FRAMES, tilt=0.0):
    """renders `frames` turns of the objects about a slanted axis, side by side"""
    root = bpy.data.objects.new('root', None)
    sc.collection.objects.link(root)
    for o in objs:
        o.parent = root
    ax = Vector(axis).normalized()
    row = Image.new('RGBA', (px * frames, px), (0, 0, 0, 0))
    for i in range(frames):
        root.matrix_world = Matrix.Rotation(2 * math.pi * i / frames, 4, ax) @ Matrix.Rotation(tilt, 4, 'X')
        bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(tmp, f'p{i}.png')
        bpy.ops.render.render(write_still=True)
        row.paste(Image.open(sc.render.filepath).convert('RGBA'), (i * px, 0))
    return row


def save(rows, dst):
    W = max(r.width for r in rows)
    H = sum(r.height for r in rows)
    out = Image.new('RGBA', (W, H), (0, 0, 0, 0))
    y = 0
    for r in rows:
        out.paste(r, (0, y))
        y += r.height
    out.save(dst, 'WEBP', quality=92, method=6)
    print('wrote', dst, out.size, os.path.getsize(dst) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    out = os.environ.get('AIR_OUT', os.path.join(here, '..', '..', 'src', 'assets', 'air'))
    tmp = os.environ.get('AIR_TMP', '/tmp')
    os.makedirs(out, exist_ok=True)
    only = set(sys.argv[1:])
    if not only or 'petals' in only:
        rows = []
        for col, vein in (('#ffc4d6', '#ff98b6'), ('#ffd6e2', '#f7a9c0'), ('#fbe8ee', '#f5c2d2')):
            sc = reset(64)
            p = sheet(petal_outline(), bend=-0.12, cup=0.45)
            p.data.materials.append(leafy('petal', col, vein, translucent=0.45, sheen=0.5, rough=0.45, veins=vein_image('petal', tmp=tmp)))
            rows.append(strip(sc, [p], 64, tmp))
        save(rows, os.path.join(out, 'petals.webp'))
    if not only or 'leaves' in only:
        rows = []
        for shape, col, vein in (('maple', '#d9622b', '#8c3412'), ('maple', '#b8401f', '#6e1f0c'), ('maple', '#e8a23a', '#a8601a'),
                                 ('beech', '#c97a2a', '#7a4010'), ('beech', '#9e3d1c', '#5a1d0a')):
            sc = reset(96)
            sc.camera.data.ortho_scale = 2.4
            p = sheet(maple_outline() if shape == 'maple' else beech_outline(), n=90, bend=-0.18, cup=0.22, twist=0.08)
            p.data.materials.append(leafy('leaf', col, vein, translucent=0.3, sheen=0.1, rough=0.6, veins=vein_image(shape, tmp=tmp)))
            objs = [p, stalk(0.45, 0.018, '#6a3a18', (0, -0.3, 0) if shape == 'maple' else (-0.95, 0, 0), (0, -1, 0.1) if shape == 'maple' else (-1, 0, 0.1))]
            rows.append(strip(sc, objs, 96, tmp))
        save(rows, os.path.join(out, 'leaves.webp'))
    if not only or 'seeds' in only:
        sc = reset(64)
        sc.camera.data.ortho_scale = 2.6
        save([strip(sc, seed(), 64, tmp, axis=(0.15, 1.0, 0.2))], os.path.join(out, 'seeds.webp'))
    if not only or 'rain' in only:
        sc = reset(128)
        sc.camera.data.ortho_scale = 2.2
        sc.cycles.samples = 64
        sc.cycles.film_transparent_glass = True
        sc.world.node_tree.nodes['Background'].inputs['Strength'].default_value = 1.2
        save([strip(sc, raindrop(), 128, tmp, axis=(0, 1, 0), frames=4)], os.path.join(out, 'rain.webp'))

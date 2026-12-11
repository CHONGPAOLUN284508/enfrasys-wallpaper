"""
Builds each sea bird in 3D with Blender (body, neck, head, bill, tail and two-jointed
wings whose tips trail the beat) and renders a strip of frames through one wing beat,
seen from a little below as it passes. Critters.ts plays the strip as the bird flies.

    python tools/blender/birds.py            # → src/assets/birds/<look>.webp (FRAMES frames side by side)
    python tools/blender/birds.py gull       # one
"""
import math, os, sys
import bpy
from mathutils import Vector

FRAMES = 12
FRAME_PX = (256, 192)          # each frame; the drawing's box is 160 × 120
BOX = (160, 120)

def rgb(h):
    h = h.lstrip('#')
    s = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92 for c in s) + (1,)

# colours as in Critters.ts; amp: the beat (degrees), glide birds barely flap
BIRDS = {
    'gull': dict(body='#f4f6f8', back='#b8c2cc', wing='#c4ccd4', tip='#222222', head='#ffffff', bill='#f2c230', bill_len=12, span=1.3, amp=38),
    'tern': dict(body='#f8f9fa', back='#d4dae0', wing='#dde2e7', tip='#555555', head='#1a1a1a', bill='#e8452a', bill_len=14, span=1.3, amp=42, fork=True, cap=True),
    'albatross': dict(body='#ffffff', back='#3a3a3a', wing='#3e3e40', tip='#222222', head='#ffffff', bill='#f0c8a0', bill_len=16, span=1.85, amp=12),
    'pelican': dict(body='#f0ede6', back='#d8d2c6', wing='#e4dfd4', tip='#2a2a2a', head='#f6f2e8', bill='#f2b84a', bill_len=30, span=1.55, amp=16, pouch=True, neck=0.7),
    'kingfisher': dict(body='#f07a2a', back='#1f8fd0', wing='#2a9ae0', tip='#14608c', head='#1f8fd0', bill='#1a1a1a', bill_len=16, span=0.95, amp=50),
    'cormorant': dict(body='#1a1d20', back='#24282c', wing='#2a2e33', tip='#111111', head='#1a1d20', bill='#c8a050', bill_len=14, span=1.25, amp=36, neck=1.0),
    'owl': dict(body='#ffffff', back='#f2f2f0', wing='#f4f4f2', tip='#c8c8c0', head='#ffffff', bill='#2a2a2a', bill_len=5, span=1.3, amp=40, owl=True),
    'goose': dict(body='#ffffff', back='#f4f4f4', wing='#f6f6f6', tip='#111111', head='#ffffff', bill='#f08a9a', bill_len=12, span=1.45, amp=34, neck=1.4),
}


def reset():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for c in (bpy.data.meshes, bpy.data.materials, bpy.data.lights, bpy.data.cameras):
        for b in list(c):
            c.remove(b)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 32
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = FRAME_PX
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('air')
    sc.world = w
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.55, 0.68, 0.85, 1)   # open sky all round
    bg.inputs['Strength'].default_value = 0.45
    return sc


def mat(name, colour, rough=0.6, sheen=0.3, tip=None, tip_from=0.55, reach=1.0):
    """feathers: matt with a soft sheen; `tip` darkens the end of a wing, past tip_from of `reach` along the span"""
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value = rough
    b.inputs['Sheen Weight'].default_value = sheen
    b.inputs['Sheen Roughness'].default_value = 0.4
    if tip is None:
        b.inputs['Base Color'].default_value = rgb(colour)
        return m
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Object'], sep.inputs[0])
    # how far out along the span, the same on both wings
    out = nt.nodes.new('ShaderNodeMath')
    out.operation = 'ABSOLUTE'
    nt.links.new(sep.outputs['Y'], out.inputs[0])
    frac = nt.nodes.new('ShaderNodeMath')
    frac.operation = 'DIVIDE'
    frac.inputs[1].default_value = reach
    nt.links.new(out.outputs[0], frac.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = tip_from
    ramp.color_ramp.elements[0].color = rgb(colour)
    ramp.color_ramp.elements[1].position = min(1.0, tip_from + 0.08)
    ramp.color_ramp.elements[1].color = rgb(tip)
    nt.links.new(frac.outputs[0], ramp.inputs[0])
    nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    return m


def smooth(o, level=2):
    for p in o.data.polygons:
        p.use_smooth = True
    md = o.modifiers.new('sub', 'SUBSURF')
    md.levels = md.render_levels = level


def blob(name, loc, scale, m, segs=24):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=segs // 2, radius=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = scale
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


def wing_mesh(name, pts, m):
    """a flat feathered blade from its outline (x along the body, y out along the span), with a little thickness"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(x, y, 0) for x, y in pts], [], [list(range(len(pts)))])
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(m)
    sol = o.modifiers.new('thick', 'SOLIDIFY')
    sol.thickness = 1.4
    sol.offset = 0
    return o


def build(b):
    """the bird at rest, its head toward +X; returns the wing joints to beat"""
    body_m = mat('body', b['body'])
    back_m = mat('back', b['back'])
    head_m = mat('head', b['head'])
    bill_m = mat('bill', b['bill'], rough=0.35, sheen=0)
    eye_m = mat('eye', '#0b0b0b', rough=0.08, sheen=0)
    fat = 1.35 if b.get('owl') else 1.0
    # body: pale below, the back's colour on top (two halves of one shape)
    blob('belly', (0, 0, -1.5), (36, 12.5 * fat, 12 * fat), body_m)
    blob('back', (-1, 0, 2.2), (35, 11.8 * fat, 10 * fat), back_m)
    neck = b.get('neck', 0)
    hx, hz = 34 + neck * 16, 7 + neck * 9
    hr = 14 if b.get('owl') else 10.5
    if neck:
        bpy.ops.mesh.primitive_cylinder_add(radius=4.6, depth=1, location=(0, 0, 0))
        n = bpy.context.object
        a, c = Vector((24, 0, 3)), Vector((hx, 0, hz))
        n.location = (a + c) / 2
        n.scale = (1, 1, (c - a).length)
        n.rotation_euler = (c - a).to_track_quat('Z', 'Y').to_euler()
        n.data.materials.append(head_m)
        smooth(n, 1)
    blob('head', (hx, 0, hz), (hr * 1.08, hr * 0.92, hr), head_m)
    if b.get('cap'):
        blob('cap', (hx - 1, 0, hz + 3), (hr * 1.0, hr * 0.95, hr * 0.7), mat('cap', '#111111'))
    # bill: a tapered cone, a little down-turned
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=3.6 if not b.get('pouch') else 3.2, radius2=0.5, depth=b['bill_len'],
                                    location=(hx + hr * 0.8 + b['bill_len'] / 2, 0, hz - 1.5))
    bill = bpy.context.object
    bill.rotation_euler = (0, math.radians(90 + 6), 0)
    bill.scale = (1, 0.8, 1)
    bill.data.materials.append(bill_m)
    smooth(bill, 1)
    if b.get('pouch'):
        blob('pouch', (hx + hr * 0.6 + b['bill_len'] * 0.45, 0, hz - 6.5), (b['bill_len'] * 0.42, 3.6, 4.6), mat('pouch', '#f0aa6e', rough=0.4, sheen=0))
    # eyes on both sides
    for s in (-1, 1):
        ey = s * hr * 0.78
        if b.get('owl'):
            blob('iris', (hx + hr * 0.55, ey * 0.95, hz + 2), (3.4, 1.6, 3.4), mat('iris', '#f2c12e', rough=0.2, sheen=0), 16)
            blob('eye', (hx + hr * 0.62, ey * 1.02, hz + 2), (1.8, 1.0, 1.8), eye_m, 12)
        else:
            blob('eye', (hx + hr * 0.45, ey, hz + 2.5), (1.9, 1.2, 1.9), eye_m, 12)
    # tail: a fan of the back's colour, forked for terns
    tail_m = mat('tail', b['back'])
    if b.get('fork'):
        for s in (-1, 1):
            wing_mesh('tail', [(-28, s * 2), (-58, s * 10), (-52, s * 3), (-30, 0)], tail_m)
    else:
        wing_mesh('tail', [(-28, -7), (-50, -11), (-54, 0), (-50, 11), (-28, 7)], tail_m)
    for o in bpy.context.scene.objects:
        if o.name.startswith('tail'):
            o.location.z = 1.5
            o.rotation_euler = (0, math.radians(-4), 0)
    # wings: an arm and a hand on each side, the hand pointed and swept back
    L = 50 * b['span']
    arm, hand = 0.44 * L, 0.56 * L
    wing_m = mat('wing', b['wing'], tip=b['tip'], tip_from=0.6, reach=0.56 * L)
    joints = []
    for side in (-1, 1):
        shoulder = bpy.data.objects.new('shoulder', None)
        bpy.context.scene.collection.objects.link(shoulder)
        shoulder.location = (6, side * 9 * fat, 5)
        a = wing_mesh('arm', [(-15, 0), (13, 0), (15, side * arm * 0.35), (13, side * arm * 0.8), (11, side * arm), (-11, side * arm), (-13, side * arm * 0.5)], mat('arm', b['wing']))
        a.parent = shoulder
        wrist = bpy.data.objects.new('wrist', None)
        bpy.context.scene.collection.objects.link(wrist)
        wrist.parent = shoulder
        wrist.location = (0, side * arm, 0)
        h = wing_mesh('hand', [(-11, 0), (11, 0), (9, side * hand * 0.35), (3, side * hand * 0.72), (-hand * 0.32, side * hand),
                               (-hand * 0.2, side * hand * 0.86), (-14, side * hand * 0.55), (-12, side * hand * 0.2)], wing_m)
        h.parent = wrist
        joints.append((side, shoulder, wrist))
    return joints


def pose(joints, phase, amp):
    """the beat: the arm swings, the hand follows a moment later and bends at the top"""
    a = math.radians(amp)
    for side, shoulder, wrist in joints:
        up = math.sin(phase)
        shoulder.rotation_euler = (side * -(a * up + math.radians(6)), 0, 0)
        wrist.rotation_euler = (side * -(0.55 * a * math.sin(phase - 0.9)), 0, math.radians(side * 4) * (1 - up))


def camera(sc):
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = BOX[0]
    # from the side and a little below, turned a touch toward the head
    el, az = math.radians(-16), math.radians(14)
    target = Vector((5, 0, -3))
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el)))
    cam.location = target + d * 600
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    cam.data.clip_end = 2000


def lights(sc):
    for name, d, e, col in (('sun', (0.3, -0.5, 1.0), 3.2, (1.0, 0.97, 0.92)), ('sea', (0.0, -0.3, -1.0), 0.6, (0.7, 0.85, 1.0))):
        L = bpy.data.lights.new(name, 'SUN')
        L.energy = e
        L.color = col
        L.angle = math.radians(10)
        o = bpy.data.objects.new(name, L)
        sc.collection.objects.link(o)
        o.rotation_euler = Vector(d).normalized().to_track_quat('Z', 'Y').to_euler()


def render(look, out_dir, tmp):
    from PIL import Image
    b = BIRDS[look]
    sc = reset()
    joints = build(b)
    camera(sc)
    lights(sc)
    fw, fh = FRAME_PX
    strip = Image.new('RGBA', (fw * FRAMES, fh), (0, 0, 0, 0))
    for i in range(FRAMES):
        pose(joints, 2 * math.pi * i / FRAMES, b['amp'])
        bpy.context.view_layer.update()
        sc.render.filepath = os.path.join(tmp, f'{look}-{i}.png')
        bpy.ops.render.render(write_still=True)
        strip.paste(Image.open(sc.render.filepath).convert('RGBA'), (i * fw, 0))
    dst = os.path.join(out_dir, look + '.webp')
    strip.save(dst, 'WEBP', quality=90, method=6)
    print('rendered', look, os.path.getsize(dst) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = os.environ.get('BIRDS_OUT', os.path.join(here, '..', '..', 'src', 'assets', 'birds'))
    tmp = os.environ.get('BIRDS_TMP', '/tmp')
    os.makedirs(out, exist_ok=True)
    for look in (argv or BIRDS):
        render(look, out, tmp)

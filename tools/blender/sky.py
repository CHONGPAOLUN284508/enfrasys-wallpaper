"""
Renders the wallpaper's skies with Blender (Cycles): a physical sky with the
sun or the moon, volumetric clouds, stars at night and a distant sea under the
horizon, for each time of day (morning, day, evening, night) and weather
(clear, rain, snow).

    pip install bpy==5.3.1 numpy pillow scipy    # Blender as a Python module (Python 3.13)
    python tools/blender/sky.py                  # all 12 → src/assets/sky/<time>-<weather>.jpg
    python tools/blender/sky.py day-clear --res 640x360 --size 640x360   # a quick look at one

The horizon sits at HORIZON (a fraction of the height from the top); ambience.ts
uses the same number to lay it on the water line.
"""
import argparse, math, os, sys
import bpy
import numpy as np
from PIL import Image, ImageFilter

HORIZON = 0.62
VFOV = 45.0
# camera pitch so a level line lands at HORIZON
PITCH = math.degrees(math.atan((HORIZON - 0.5) * 2 * math.tan(math.radians(VFOV / 2))))

# sun (or moon) per time: where it sits in the frame (x across, elevation in degrees)
TIMES = {
    'morning': dict(x=0.80, el=4.0, exposure=-0.4),
    'day': dict(x=0.80, el=19.0, exposure=-1.5),
    'evening': dict(x=0.20, el=0.8, exposure=-0.3),
    'night': dict(x=0.84, el=19.0, exposure=0.6),
}
WEATHER = {
    # cloud cover 0..1, how dark the cloud tops are, cloud base and thickness (m)
    'clear': dict(cover=0.36, dark=0.0, base=1500, thick=900, haze=0.15, mottle=0.25),
    'rain': dict(cover=0.9, dark=0.6, base=700, thick=1400, haze=0.55, mottle=0.6),
    'snow': dict(cover=0.8, dark=0.18, base=900, thick=1100, haze=0.45, mottle=0.55),
}


def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        if k.startswith('in_'):
            n.inputs[k[3:].replace('_', ' ')].default_value = v
        else:
            setattr(n, k, v)
    return n


def link(nt, a, b):
    nt.links.new(a, b)


def frame_dir(x, el):
    """the rotation round the zenith that puts a body at frame x (0 left … 1 right)"""
    tan_h = math.tan(math.radians(VFOV / 2)) * 16 / 9
    return math.atan((x - 0.5) * 2 * tan_h)


def reset(res, samples):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.cycles.volume_bounces = 2
    sc.cycles.volume_step_rate = 8.0
    sc.cycles.volume_max_steps = 128
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Punchy'
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.sensor_fit = 'VERTICAL'
    cam.data.angle = math.radians(VFOV)
    cam.data.clip_end = 200000
    cam.location = (0, 0, 3)
    cam.rotation_euler = (math.radians(90 + PITCH), 0, 0)
    return sc


def world_day(sc, rot, el, weather):
    w = bpy.data.worlds.new('sky')
    sc.world = w
    nt = w.node_tree
    bg = nt.nodes['Background']
    sky = node(nt, 'ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=weather == 'clear',
               sun_size=math.radians(1.6), sun_intensity=0.6, sun_elevation=math.radians(el),
               sun_rotation=rot, air_density=1.0, aerosol_density=0.35 if weather == 'clear' else 0.25,
               ozone_density=1.0)
    link(nt, sky.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 0.22
    return w


def world_night(sc, weather):
    """a deep blue dome, brighter at the horizon, and stars"""
    w = bpy.data.worlds.new('night')
    sc.world = w
    nt = w.node_tree
    bg = nt.nodes['Background']
    tc = node(nt, 'ShaderNodeTexCoord')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, tc.outputs['Generated'], sep.inputs[0])
    # height of the view direction (Generated on the world is the ray direction)
    h = node(nt, 'ShaderNodeMapRange', in_From_Min=0.0, in_From_Max=0.7, in_To_Min=0.0, in_To_Max=1.0)
    link(nt, sep.outputs['Z'], h.inputs['Value'])
    ramp = node(nt, 'ShaderNodeValToRGB')
    link(nt, h.outputs[0], ramp.inputs[0])
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0
    cr.elements[0].color = (0.045, 0.07, 0.12, 1)
    cr.elements[1].position = 1.0
    cr.elements[1].color = (0.002, 0.004, 0.012, 1)
    e = cr.elements.new(0.12)
    e.color = (0.016, 0.028, 0.058, 1)
    # stars: tiny Voronoi cells, each a random brightness, only above the horizon
    vor = node(nt, 'ShaderNodeTexVoronoi', feature='F1', in_Scale=420.0, in_Randomness=1.0)
    link(nt, tc.outputs['Generated'], vor.inputs['Vector'])
    star = node(nt, 'ShaderNodeMapRange', in_From_Min=0.11, in_From_Max=0.0, in_To_Min=0.0, in_To_Max=1.0)
    link(nt, vor.outputs['Distance'], star.inputs['Value'])
    pw = node(nt, 'ShaderNodeMath', operation='POWER', in_Value=1.0)
    pw.inputs[1].default_value = 6.0
    link(nt, star.outputs[0], pw.inputs[0])
    keep = node(nt, 'ShaderNodeMath', operation='GREATER_THAN')
    keep.inputs[1].default_value = 0.82
    link(nt, vor.outputs['Color'], keep.inputs[0])  # only some cells hold a star
    m1 = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    link(nt, pw.outputs[0], m1.inputs[0])
    link(nt, keep.outputs[0], m1.inputs[1])
    up = node(nt, 'ShaderNodeMapRange', in_From_Min=0.02, in_From_Max=0.12, in_To_Min=0.0, in_To_Max=1.0)
    link(nt, sep.outputs['Z'], up.inputs['Value'])
    m2 = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    link(nt, m1.outputs[0], m2.inputs[0])
    link(nt, up.outputs[0], m2.inputs[1])
    bright = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    bright.inputs[1].default_value = 0.0  # stars are added after the render, crisp at full size
    link(nt, m2.outputs[0], bright.inputs[0])
    add = node(nt, 'ShaderNodeMix', data_type='RGBA', blend_type='ADD')
    add.inputs['Factor'].default_value = 1.0
    link(nt, ramp.outputs['Color'], add.inputs['A'])
    link(nt, bright.outputs[0], add.inputs['B'])
    link(nt, add.outputs['Result'], bg.inputs['Color'])
    return w


def sun_lamp(sc, rot, el, color, strength, angle=0.6):
    d = bpy.data.lights.new('sun', 'SUN')
    d.energy = strength
    d.color = color
    d.angle = math.radians(angle)
    o = bpy.data.objects.new('sun', d)
    sc.collection.objects.link(o)
    # a sun lamp shines down its -Z: aim it from the body's direction
    o.rotation_euler = (math.radians(90 - el), 0, math.pi - rot)
    o.rotation_euler = (0, 0, 0)
    vx = math.cos(math.radians(el)) * math.sin(rot)
    vy = math.cos(math.radians(el)) * math.cos(rot)
    vz = math.sin(math.radians(el))
    from mathutils import Vector
    o.rotation_euler = Vector((vx, vy, vz)).to_track_quat('Z', 'Y').to_euler()
    return o


def moon(sc, rot, el, glow):
    """a cratered disc far away, and its light"""
    dist = 60000
    r = dist * math.tan(math.radians(1.1))
    vx = math.cos(math.radians(el)) * math.sin(rot)
    vy = math.cos(math.radians(el)) * math.cos(rot)
    vz = math.sin(math.radians(el))
    bpy.ops.mesh.primitive_uv_sphere_add(radius=r, location=(vx * dist, vy * dist, 3 + vz * dist), segments=64, ring_count=32)
    o = bpy.context.object
    o.visible_shadow = False
    m = bpy.data.materials.new('moon')
    nt = m.node_tree
    nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial')
    em = node(nt, 'ShaderNodeEmission', in_Strength=glow)
    noise = node(nt, 'ShaderNodeTexNoise', in_Scale=1.6 / r * 4, in_Detail=6.0, in_Roughness=0.62)
    ramp = node(nt, 'ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.42
    ramp.color_ramp.elements[0].color = (0.55, 0.58, 0.62, 1)
    ramp.color_ramp.elements[1].position = 0.62
    ramp.color_ramp.elements[1].color = (0.95, 0.95, 0.92, 1)
    link(nt, noise.outputs['Fac'], ramp.inputs[0])
    link(nt, ramp.outputs['Color'], em.inputs['Color'])
    link(nt, em.outputs[0], out.inputs['Surface'])
    o.data.materials.append(m)
    sun_lamp(sc, rot, el, (0.72, 0.8, 1.0), 0.5, angle=1.0)


def clouds(sc, wx, tint, rot, ambient):
    """a slab of volumetric cloud: fBm noise, cut to the cover, flat bottoms and soft tops"""
    base, thick = wx['base'], wx['thick']
    far = 160000 if wx['cover'] > 0.6 else 60000
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, far / 2, base + thick / 2))
    o = bpy.context.object
    o.scale = (far * 2, far, thick)
    m = bpy.data.materials.new('cloud')
    nt = m.node_tree
    nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial')
    vol = node(nt, 'ShaderNodeVolumePrincipled', in_Anisotropy=0.55)
    vol.inputs['Color'].default_value = (*tint, 1)
    geo = node(nt, 'ShaderNodeNewGeometry')
    # stretch the noise sideways: clouds are wider than tall
    mp = node(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / 2600, 1 / 3400, 1 / 900)
    mp.inputs['Location'].default_value = (rot * 7.0, 0.3, 0)
    link(nt, geo.outputs['Position'], mp.inputs['Vector'])
    nz = node(nt, 'ShaderNodeTexNoise', in_Scale=1.0, in_Detail=9.0, in_Roughness=0.58, in_Lacunarity=2.1)
    link(nt, mp.outputs['Vector'], nz.inputs['Vector'])
    # height in the slab 0..1
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, geo.outputs['Position'], sep.inputs[0])
    hz = node(nt, 'ShaderNodeMapRange', in_From_Min=base, in_From_Max=base + thick, in_To_Min=0.0, in_To_Max=1.0)
    link(nt, sep.outputs['Z'], hz.inputs['Value'])
    # cumulus: dense low, thinning up (cover lowers the cut-off)
    cut = 1.0 - wx['cover']
    prof = node(nt, 'ShaderNodeFloatCurve')
    c = prof.mapping.curves[0]
    c.points[0].location = (0.0, 0.0)
    c.points[1].location = (1.0, 0.0)
    c.points.new(0.06, 1.0)
    c.points.new(0.45, 0.75)
    prof.mapping.update()
    link(nt, hz.outputs[0], prof.inputs['Value'])
    sub = node(nt, 'ShaderNodeMath', operation='SUBTRACT')
    link(nt, nz.outputs['Fac'], sub.inputs[0])
    sub.inputs[1].default_value = 0.0
    # density = clamp((noise·profile − cut) × gain)
    mul = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    link(nt, nz.outputs['Fac'], mul.inputs[0])
    link(nt, prof.outputs['Value'], mul.inputs[1])
    thr = node(nt, 'ShaderNodeMapRange', in_From_Min=0.35 + cut * 0.3, in_From_Max=0.58 + cut * 0.3,
               in_To_Min=0.0, in_To_Max=0.035 + wx['dark'] * 0.02)
    link(nt, mul.outputs[0], thr.inputs['Value'])
    link(nt, thr.outputs[0], vol.inputs['Density'])
    # light bounced round inside the cloud (more bounces than a render can afford): a glow
    # in the sky's colour, as strong as the cloud is dense, so thick cloud settles on it
    vol.inputs['Emission Color'].default_value = (*ambient, 1)
    mp2 = node(nt, 'ShaderNodeMapping')
    mp2.inputs['Scale'].default_value = (1 / 5200, 1 / 7000, 1 / 1500)
    link(nt, geo.outputs['Position'], mp2.inputs['Vector'])
    nz2 = node(nt, 'ShaderNodeTexNoise', in_Scale=1.0, in_Detail=4.0, in_Roughness=0.55)
    link(nt, mp2.outputs['Vector'], nz2.inputs['Vector'])
    mottle = node(nt, 'ShaderNodeMapRange', in_From_Min=0.3, in_From_Max=0.7,
                  in_To_Min=1.0 - wx['mottle'], in_To_Max=1.0 + wx['mottle'] * 0.6)
    link(nt, nz2.outputs['Fac'], mottle.inputs['Value'])
    glow = node(nt, 'ShaderNodeMath', operation='MULTIPLY')
    link(nt, thr.outputs[0], glow.inputs[0])
    link(nt, mottle.outputs[0], glow.inputs[1])
    link(nt, glow.outputs[0], vol.inputs['Emission Strength'])
    link(nt, vol.outputs[0], out.inputs['Volume'])
    o.data.materials.append(m)
    o.visible_shadow = True
    return o


def sea(sc, horizon_rgb, night):
    """a calm sea to the horizon: glassy, wind-ruffled, fading into haze far off"""
    bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 0, 0))
    o = bpy.context.object
    o.scale = (400000, 400000, 1)
    m = bpy.data.materials.new('sea')
    nt = m.node_tree
    nt.nodes.clear()
    out = node(nt, 'ShaderNodeOutputMaterial')
    bsdf = node(nt, 'ShaderNodeBsdfPrincipled', in_Roughness=0.06, in_IOR=1.33)
    bsdf.inputs['Base Color'].default_value = (0.004, 0.02, 0.03, 1) if not night else (0.001, 0.004, 0.008, 1)
    geo = node(nt, 'ShaderNodeNewGeometry')
    mp = node(nt, 'ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / 9, 1 / 3.0, 1)
    link(nt, geo.outputs['Position'], mp.inputs['Vector'])
    nz = node(nt, 'ShaderNodeTexNoise', in_Scale=1.0, in_Detail=6.0, in_Roughness=0.6)
    link(nt, mp.outputs['Vector'], nz.inputs['Vector'])
    bump = node(nt, 'ShaderNodeBump', in_Strength=0.35, in_Distance=0.4)
    link(nt, nz.outputs['Fac'], bump.inputs['Height'])
    link(nt, bump.outputs['Normal'], bsdf.inputs['Normal'])
    # haze: far water melts into the horizon's colour
    cam = node(nt, 'ShaderNodeCameraData')
    fog = node(nt, 'ShaderNodeMapRange', in_From_Min=1500.0, in_From_Max=40000.0, in_To_Min=0.0, in_To_Max=0.9)
    link(nt, cam.outputs['View Distance'], fog.inputs['Value'])
    em = node(nt, 'ShaderNodeEmission', in_Strength=1.0)
    em.inputs['Color'].default_value = (*horizon_rgb, 1)
    mix = node(nt, 'ShaderNodeMixShader')
    link(nt, fog.outputs[0], mix.inputs['Fac'])
    link(nt, bsdf.outputs[0], mix.inputs[1])
    link(nt, em.outputs[0], mix.inputs[2])
    link(nt, mix.outputs[0], out.inputs['Surface'])
    o.data.materials.append(m)


def sky_probe(sc):
    """the sky's colour at the horizon and higher up, from a tiny render without clouds or sea"""
    r = sc.render
    keep = (r.resolution_x, r.resolution_y, sc.cycles.samples, sc.cycles.use_denoising)
    hide = [o for o in sc.objects if o.type == 'MESH']
    for o in hide:
        o.hide_render = True
    r.resolution_x, r.resolution_y = 64, 36
    sc.cycles.samples, sc.cycles.use_denoising = 4, False
    path = os.path.join(TMP, 'hz.exr')
    r.image_settings.file_format = 'OPEN_EXR'
    r.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    px = np.array(img.pixels[:]).reshape(36, 64, 4)
    bpy.data.images.remove(img)
    row = int((1 - HORIZON) * 36) + 1  # rows run from the bottom
    low = px[row, :, :3].mean(0)
    high = px[row + 8:, :, :3].mean((0, 1))
    for o in hide:
        o.hide_render = False
    r.resolution_x, r.resolution_y, sc.cycles.samples, sc.cycles.use_denoising = keep
    return tuple(float(v) for v in low), tuple(float(v) for v in high)


def stars(img):
    """pin-sharp stars above the horizon, only where the sky is dark (not on clouds or the moon)"""
    rng = np.random.default_rng(7)
    a = np.asarray(img).astype(np.float32) / 255
    h, w = a.shape[:2]
    n = int(w * h / 2600)
    ys = (rng.random(n) ** 1.3) * h * (HORIZON - 0.03)
    xs = rng.random(n) * w
    mag = rng.random(n) ** 3
    yy, xx = np.mgrid[-3:4, -3:4]
    for x, y, m in zip(xs, ys, mag):
        ix, iy = int(x), int(y)
        if ix < 3 or iy < 3 or ix >= w - 3 or iy >= h - 3:
            continue
        lum = a[iy, ix].mean()
        dark = np.clip((0.16 - lum) / 0.1, 0, 1)
        if dark <= 0:
            continue
        r = 0.55 + 0.9 * m
        spot = np.exp(-((xx - (x - ix)) ** 2 + (yy - (y - iy)) ** 2) / (2 * r * r))[..., None]
        tint = np.array([0.85 + 0.15 * m, 0.9, 1.0], np.float32)
        patch = a[iy - 3:iy + 4, ix - 3:ix + 4]
        a[iy - 3:iy + 4, ix - 3:ix + 4] = 1 - (1 - patch) * (1 - np.clip(spot * tint * (0.35 + 0.65 * m) * dark, 0, 1))
    return Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8))


def bloom(img, strength):
    """a soft glow round the brightest parts (the sun, the moon)"""
    a = np.asarray(img).astype(np.float32) / 255
    lum = a.max(-1)
    hot = np.clip((lum - 0.82) / 0.18, 0, 1)[..., None] * a
    hot_img = Image.fromarray((hot * 255).astype(np.uint8))
    w = img.width
    glow = sum(np.asarray(hot_img.filter(ImageFilter.GaussianBlur(w * f))).astype(np.float32) / 255 * k
               for f, k in ((0.004, 0.5), (0.015, 0.5), (0.05, 0.6)))
    out = 1 - (1 - a) * (1 - np.clip(glow * strength, 0, 1))
    return Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8))


def render(time, weather, res, samples, out_dir):
    sc = reset(res, samples)
    t, wx = TIMES[time], WEATHER[weather]
    rot = frame_dir(t['x'], t['el'])
    night = time == 'night'
    if night:
        world_night(sc, weather)
        if weather == 'clear':
            moon(sc, rot, t['el'], 9.0)
        else:
            sun_lamp(sc, rot, 40, (0.6, 0.7, 0.9), 0.05, angle=20)
    else:
        world_day(sc, rot, t['el'], weather)
        warm = max(0.0, 1 - t['el'] / 18)
        col = (1.0, 0.92 - 0.30 * warm, 0.82 - 0.5 * warm)
        sun_lamp(sc, rot, t['el'], col, (2.4 if weather == 'clear' else 1.2) * (1 - 0.4 * warm))
    tint = (0.9, 0.92, 0.95) if weather == 'clear' else (0.8, 0.84, 0.9) if weather == 'snow' else (0.66, 0.7, 0.76)
    low, high = sky_probe(sc)
    # clouds glow with the sky round them (grey under rain, warm at dusk, moonlit at night)
    lum = max(1e-4, sum(high) / 3)
    if weather == 'clear':
        amb = tuple(0.55 * h + 0.45 * lum for h in high)
        amb = tuple(a * (0.32 if not night else 1.6) for a in amb)
    else:
        grey = {'morning': 0.5, 'day': 0.7, 'evening': 0.38, 'night': 0.05}[time] * (0.8 if weather == 'rain' else 0.46)
        warmth = 0.55 if time in ('morning', 'evening') else 0.25
        amb = tuple(grey * ((1 - warmth) * t + warmth * h / lum) for t, h in zip(tint, high))
    clouds(sc, wx, tint, rot, amb)
    haze = low if weather == 'clear' else tuple(a * 0.9 for a in amb)
    if weather != 'clear':
        bg = sc.world.node_tree.nodes['Background']
        for l in list(bg.inputs['Color'].links):
            sc.world.node_tree.links.remove(l)
        bg.inputs['Color'].default_value = (*haze, 1)
        bg.inputs['Strength'].default_value = 1.0
    sea(sc, haze, night)
    sc.view_settings.exposure = t['exposure'] + (0.6 if weather != 'clear' and not night else 0.0)
    sc.render.image_settings.file_format = 'PNG'
    raw = os.path.join(TMP, f'{time}-{weather}.png')
    sc.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    img = Image.open(raw).convert('RGB')
    if img.size != OUT:
        img = img.resize(OUT, Image.LANCZOS)
    if night and weather == 'clear':
        img = stars(img)
    from PIL import ImageEnhance
    img = ImageEnhance.Color(img).enhance(1.18 if weather == 'clear' else 1.05)
    if weather == 'clear':
        img = bloom(img, 0.9 if not night else 0.7)
    os.makedirs(out_dir, exist_ok=True)
    dst = os.path.join(out_dir, f'{time}-{weather}.jpg')
    img.save(dst, quality=86, optimize=True, progressive=True)
    print('wrote', dst, os.path.getsize(dst) // 1024, 'KB')


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser()
    ap.add_argument('only', nargs='*', help='e.g. day-clear night-rain')
    ap.add_argument('--res', default='1280x720', help='render size (scaled up to --size)')
    ap.add_argument('--size', default='1920x1080', help='saved size')
    ap.add_argument('--samples', type=int, default=12)
    ap.add_argument('--out', default=os.path.join(here, '..', '..', 'src', 'assets', 'sky'))
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
    TMP = os.environ.get('SKY_TMP', '/tmp')
    res = tuple(int(v) for v in a.res.split('x'))
    OUT = tuple(int(v) for v in a.size.split('x'))
    jobs = a.only or [f'{t}-{w}' for t in TIMES for w in WEATHER]
    for j in jobs:
        t, w = j.split('-')
        render(t, w, res, a.samples, a.out)

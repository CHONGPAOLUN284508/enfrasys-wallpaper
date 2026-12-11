"""
The headline as real 3D lettering: a script "Welcome to" over bold
ENFRASYS capitals, extruded and bevelled, with glossy enamel faces and
polished coloured-metal edges. The lights are real colour temperatures
(warm sunrise and sunset, daylight, cool moonlight) and come from the side
the sun is on (the same side as the page's skies). The colours follow the sky: each sky image is
measured behind the words, and the words take light colours on a dark sky and
dark ones on a bright sky, whichever reads more clearly, with a soft halo to
lift them off clouds. Saves transparent images for the page
(src/assets/title/<time>-<light|dark>.webp: the lettering only changes with the hour and the scheme) and the colours the page
uses for the small lines round the headline (src/assets/title/themes.json).

  python tools/blender/title.py [--skies day-clear,night-rain]
                                [--width 2400] [--samples 48] [--preview DIR]

Needs `pip install bpy pillow numpy fonttools skia-pathops` (Python 3.13) and
the skies from sky.py. The fonts are the WOFF files in tools/blender/fonts (open
font licence, from @fontsource).
"""
import argparse
import json
import math
import os
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Vector
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.join(HERE, '..', '..', 'src', 'assets')
FONTS = os.path.join(HERE, 'fonts')
SKIES = os.path.join(ASSETS, 'sky')
TIME_NAMES = ('morning', 'day', 'evening', 'night')
WEATHERS = ('clear', 'rain', 'snow')

# the light at each time: the sun's side (1 right, -1 left: ambience.ts sunSide), the colour temperature of
# the sun and of the sky's fill light (kelvin), their strength, and the sky, horizon and sea the letters reflect
TIMES = {
    'morning': dict(side=1, kelvin=3200, sky_kelvin=7500, sun_k=3.0, top=(0.32, 0.42, 0.62), mid=(1.0, 0.8, 0.64), low=(0.22, 0.27, 0.36), env=0.8),
    'day': dict(side=1, kelvin=5800, sky_kelvin=11000, sun_k=3.2, top=(0.22, 0.45, 0.85), mid=(0.8, 0.88, 0.96), low=(0.08, 0.24, 0.4), env=0.85),
    'evening': dict(side=-1, kelvin=2400, sky_kelvin=9000, sun_k=3.0, top=(0.2, 0.14, 0.32), mid=(1.0, 0.56, 0.32), low=(0.22, 0.1, 0.12), env=0.8),
    'night': dict(side=1, kelvin=9500, sky_kelvin=14000, sun_k=2.6, top=(0.04, 0.06, 0.12), mid=(0.16, 0.2, 0.3), low=(0.02, 0.03, 0.05), env=0.6),
}

# the words' colours (sRGB), taken from each sky (no gold, no grey): light words for dark skies, dark ones for
# bright skies; `edge` is the bevel's colour (the sky's glow at that hour), the halo the opposite of the face
PALETTE = {
    'light': {
        'morning': dict(face='#fff0f2', edge='#ff8fa3', halo='#1f1b4d'),
        'day': dict(face='#f2fbff', edge='#38c7f0', halo='#06264d'),
        'evening': dict(face='#fff1e6', edge='#ff7a59', halo='#2a0d33'),
        'night': dict(face='#eaf6ff', edge='#5fd4ff', halo='#020814'),
    },
    'dark': {
        'morning': dict(face='#2a2470', edge='#ff8c7a', halo='#fff4f0'),
        'day': dict(face='#0b3f80', edge='#2ad1e8', halo='#f2fbff'),
        'evening': dict(face='#4a1450', edge='#ff7b4a', halo='#fff0e8'),
        'night': dict(face='#0b2550', edge='#45c8ff', halo='#e6f2ff'),
    },
}
# the page's shade behind the words (page.ts): dark under light words, light under dark ones
SCRIM = {'light': (0.0, 0.3), 'dark': (1.0, 0.28)}


def srgb(h):
    return tuple(int(h[i:i + 2], 16) / 255 for i in (1, 3, 5))


def to_lin(c):
    c = np.asarray(c, dtype=np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def lum(rgb_lin):
    return float(np.dot(rgb_lin, (0.2126, 0.7152, 0.0722)))


def theme(time, weather):
    """light or dark words for this sky: whichever keeps the most contrast where the sky behind them is worst"""
    a = np.asarray(Image.open(os.path.join(SKIES, f'{time}-{weather}.jpg')).convert('RGB')).astype(np.float64) / 255
    h, w, _ = a.shape
    # where the words sit on the page (the sky is scaled so its horizon meets the water)
    r = to_lin(a[int(h * 0.19):int(h * 0.40), int(w * 0.22):int(w * 0.78)])
    L = r @ np.array([0.2126, 0.7152, 0.0722])
    lo, hi = np.percentile(L, 10), np.percentile(L, 90)
    best = None
    for scheme, pal in PALETTE.items():
        t = lum(to_lin(srgb(pal[time]['face'])))
        s, k = SCRIM[scheme]
        worst = min((t + 0.05) / (b * (1 - k) + s * k + 0.05) if scheme == 'light' else (b * (1 - k) + s * k + 0.05) / (t + 0.05) for b in (lo, hi))
        if best is None or worst > best[1]:
            best = (scheme, worst)
    scheme, contrast = best
    return dict(scheme=scheme, contrast=round(contrast, 2), **PALETTE[scheme][time])


def font(name):
    """a WOFF from src/assets/fonts as a TTF Blender can load, its overlapping outlines merged (or the bevels spike)"""
    from fontTools.ttLib import TTFont
    from fontTools.ttLib.removeOverlaps import removeOverlaps
    dst = os.path.join(tempfile.gettempdir(), name + '-merged.ttf')
    if not os.path.exists(dst):
        f = TTFont(os.path.join(FONTS, name + '.woff'))
        f.flavor = None
        removeOverlaps(f)
        f.save(dst)
    return bpy.data.fonts.load(dst, check_existing=True)


# ------------------------------------------------------------------ materials

def linear(h):
    return (*to_lin(srgb(h)), 1.0)


def principled(name, **v):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    for k, x in v.items():
        b.inputs[k].default_value = x
    return m


def enamel(h, glow=0.0):
    """glossy coloured lettering (pearly when pale); `glow` lights it from within at night"""
    pale = lum(to_lin(srgb(h))) > 0.5
    return principled('enamel', **{'Base Color': linear(h), 'Roughness': 0.3, 'Coat Weight': 1.0, 'Coat Roughness': 0.04,
                                   'Thin Film Thickness': 260.0 if pale else 0.0, 'Thin Film IOR': 1.38,
                                   'Emission Color': linear(h), 'Emission Strength': glow})


def metal(h):
    """polished coloured metal (like anodised aluminium) for the bevels"""
    return principled('metal', **{'Base Color': linear(h), 'Metallic': 1.0, 'Roughness': 0.18, 'Coat Weight': 0.5, 'Coat Roughness': 0.05})


# ------------------------------------------------------------------ the words

def words(text, fnt, size, mats, extrude, bevel, track=0.0):
    """extruded, bevelled words with their baseline on y=0; mats: (front, sides)"""
    cu = bpy.data.curves.new(text, 'FONT')
    cu.body = text
    cu.font = fnt
    cu.size = size
    cu.space_character = 1.0 + track
    cu.align_x = 'LEFT'
    cu.align_y = 'BOTTOM_BASELINE'
    cu.extrude = extrude
    cu.bevel_depth = bevel
    cu.bevel_resolution = 6
    ob = bpy.data.objects.new(text, cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o is ob)
    bpy.ops.object.convert(target='MESH')
    ob = bpy.context.view_layer.objects.active
    me = ob.data
    me.materials.clear()
    for m in mats:
        me.materials.append(m)
    if len(mats) > 1:
        # the flat faces toward the camera take the first material, bevels and sides the second
        for p in me.polygons:
            p.material_index = 0 if p.normal.z > 0.92 else 1
    for p in me.polygons:
        p.use_smooth = True
    return ob


def bounds(obs):
    xs, ys = [], []
    for ob in obs:
        for v in ob.bound_box:
            w = ob.matrix_world @ Vector(v)
            xs.append(w.x)
            ys.append(w.y)
    return min(xs), min(ys), max(xs), max(ys)


def stack(top, bottom, gap):
    """centre `top` over `bottom`"""
    bpy.context.view_layer.update()
    bx0, _, bx1, by1 = bounds([bottom])
    ax0, _, ax1, _ = bounds([top])
    top.location.x += (bx0 + bx1) / 2 - (ax0 + ax1) / 2
    top.location.y += by1 + gap
    bpy.context.view_layer.update()


def lettering(th, night):
    """a script "Welcome to" in the sky's glow colour over enamel capitals edged in the same colour"""
    b = words('ENFRASYS', font('montserrat-latin-800-normal'), 1.0, [enamel(th['face'], 0.25 * night), metal(th['edge'])], 0.2, 0.026, track=0.08)
    a = words('Welcome to', font('great-vibes-latin-400-normal'), 0.82, [enamel(th['edge'], 0.5 * night), metal(th['edge'])], 0.08, 0.014)
    stack(a, b, 0.12)
    return [a, b]


# ------------------------------------------------------------------ the scene

def reset(samples):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.transmission_bounces = 8
    sc.render.film_transparent = True
    sc.render.resolution_percentage = 100
    # plain sRGB, so the words come out in the colours chosen for the sky
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    return sc


def world(sc, t):
    """sky above, the bright horizon, the sea below: what the letters reflect"""
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    nt = w.node_tree
    for n in list(nt.nodes):
        if n.name != 'World Output':
            nt.nodes.remove(n)
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -1.0
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = 0.0, (*t['low'], 1)
    els[1].position, els[1].color = 1.0, (*t['top'], 1)
    e = els.new(0.5)
    e.color = (*t['mid'], 1)
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = t['env']
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    # the words stand in the XY plane facing the camera (+Z): up is +Y
    nt.links.new(sep.outputs['Y'], mr.inputs['Value'])
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], nt.nodes['World Output'].inputs['Surface'])


def sun(name, travel, kelvin, k, angle=4.0):
    """a sun lamp whose colour is a real colour temperature"""
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = k
    ld.use_nodes = True
    nt = ld.node_tree
    bb = nt.nodes.new('ShaderNodeBlackbody')
    bb.inputs['Temperature'].default_value = kelvin
    nt.links.new(bb.outputs['Color'], nt.nodes['Emission'].inputs['Color'])
    ld.angle = math.radians(angle)
    ob = bpy.data.objects.new(name, ld)
    ob.rotation_euler = Vector(travel).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(ob)


def lights(t):
    s = t['side']
    # key from the sun's side, high and in front; a sky fill from the other side; a rim from behind for the bevels
    sun('key', (-0.55 * s, -0.62, -0.56), t['kelvin'], t['sun_k'])
    sun('fill', (0.7 * s, -0.2, -0.7), t['sky_kelvin'], 0.8, 20)
    sun('rim', (-0.3 * s, -0.55, 0.78), t['kelvin'], 2.2, 2)


def camera(sc, obs, out_w, pad=0.07):
    x0, y0, x1, y1 = bounds(obs)
    p = (x1 - x0) * pad
    w, h = x1 - x0 + 2 * p, y1 - y0 + 2 * p
    cd = bpy.data.cameras.new('cam')
    cd.type = 'ORTHO'
    cd.ortho_scale = max(w, h)
    cam = bpy.data.objects.new('cam', cd)
    cam.location = ((x0 + x1) / 2, (y0 + y1) / 2, 20)
    sc.collection.objects.link(cam)
    sc.camera = cam
    sc.render.resolution_x = out_w
    sc.render.resolution_y = round(out_w * h / w)


def halo(img, th):
    """a soft glow round the words in the halo colour, so they lift off clouds and haze"""
    a = img.getchannel('A')
    r = max(2, round(img.height * 0.025))
    soft = a.filter(ImageFilter.MaxFilter(2 * (r // 2) + 1)).filter(ImageFilter.GaussianBlur(r))
    k = 0.6 if th['scheme'] == 'light' else 0.7
    soft = soft.point(lambda v: round(v * k))
    under = Image.new('RGBA', img.size, (*(round(c * 255) for c in srgb(th['halo'])), 0))
    under.putalpha(soft)
    under.alpha_composite(img)
    return under


def render(time, weather, out_w, samples, out_dir, preview_dir=None):
    th = theme(time, weather)
    sc = reset(samples)
    t = TIMES[time]
    obs = lettering(th, 1.0 if time == 'night' else 0.0)
    world(sc, t)
    lights(t)
    camera(sc, obs, out_w)
    raw = os.path.join(tempfile.gettempdir(), f'title-{time}-{weather}.png')
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.render.filepath = raw
    bpy.ops.render.render(write_still=True)
    img = halo(Image.open(raw).convert('RGBA'), th)
    if preview_dir:
        # the words over a slice of their sky, as the page shows them
        sky = Image.open(os.path.join(SKIES, f'{time}-{weather}.jpg')).convert('RGBA')
        sky = sky.resize((img.width, round(sky.height * img.width / sky.width)))
        top = round(sky.height * 0.2)
        bg = sky.crop((0, top, img.width, top + img.height))
        k = SCRIM[th['scheme']]
        bg.alpha_composite(Image.new('RGBA', bg.size, (*(round(k[0] * 255),) * 3, round(k[1] * 255 * 0.8))))
        bg.alpha_composite(img)
        os.makedirs(preview_dir, exist_ok=True)
        dst = os.path.join(preview_dir, f'{time}-{weather}.jpg')
        bg.convert('RGB').save(dst, quality=88)
    else:
        os.makedirs(out_dir, exist_ok=True)
        dst = os.path.join(out_dir, f"{time}-{th['scheme']}.webp")
        img.save(dst, quality=90, method=6)
    print('wrote', dst, os.path.getsize(dst) // 1024, 'KB', img.size, th['scheme'], th['contrast'])


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--skies', default=','.join(f'{t}-{w}' for t in TIME_NAMES for w in WEATHERS))
    ap.add_argument('--width', type=int, default=1600)
    ap.add_argument('--samples', type=int, default=48)
    ap.add_argument('--out', default=os.path.join(ASSETS, 'title'))
    ap.add_argument('--preview', help='a folder: save the words over their skies as JPEG previews instead')
    ap.add_argument('--themes', action='store_true', help='only write themes.json (the colours for every sky)')
    a = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])
    if a.themes:
        os.makedirs(a.out, exist_ok=True)
        th = {f'{t}-{w}': theme(t, w) for t in TIME_NAMES for w in WEATHERS}
        with open(os.path.join(a.out, 'themes.json'), 'w') as f:
            json.dump(th, f, indent=1)
        for k, v in th.items():
            print(k, v['scheme'], v['contrast'])
        sys.exit(0)
    done = set()
    for sk in a.skies.split(','):
        tm, wx = sk.split('-')
        key = (tm, theme(tm, wx)['scheme'])
        # skies of one hour that take the same scheme share one picture (previews show every sky)
        if key in done and not a.preview:
            continue
        done.add(key)
        render(tm, wx, a.width, a.samples, a.out, a.preview)

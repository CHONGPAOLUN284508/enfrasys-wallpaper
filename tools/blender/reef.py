"""
Turns the seabed's painted decorations (export_reef.cjs) into lit 3D renders
with Blender (Cycles), the way fish.py does the fish: each drawing is blown up
into a solid as thick as it is wide at each point (round coral branches, a
flat sea fan), given a material that suits it (porous coral with polyps,
knobbly starfish, glossy shells, ringed seahorses) and lit from above like the
tank. Each render keeps the drawing's size and outline, so the page swaps one
for the other.

    node tools/blender/export_reef.cjs http://localhost:4343/ /tmp/reef
    python tools/blender/reef.py /tmp/reef                  # → src/assets/reef/<kind>-<colour>.webp
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from fish import _node, lights, mesh, reset  # noqa: E402

# per kind: how far it bulges toward us (of its width), roughness, glossy coat, light through it,
# the bump that gives its surface (texture, size in px, strength), and a pearly film
LOOK = {
    'coral': dict(flat=0.8, rough=0.7, coat=0.0, sss=0.35, thru=0.0, bump=('cells', 5.0, 0.45), film=0),
    'fan': dict(flat=0.3, rough=0.65, coat=0.0, sss=0.2, thru=0.35, bump=('noise', 3.0, 0.3), film=0),
    'star': dict(flat=0.35, rough=0.55, coat=0.2, sss=0.15, thru=0.0, bump=('knobs', 3.0, 0.2), film=0),
    'shell': dict(flat=0.5, rough=0.25, coat=0.6, sss=0.1, thru=0.0, bump=('noise', 2.0, 0.12), film=320),
    'snail': dict(flat=0.7, rough=0.3, coat=0.5, sss=0.1, thru=0.0, bump=('noise', 2.0, 0.15), film=0),
    'seahorse': dict(flat=0.6, rough=0.5, coat=0.15, sss=0.15, thru=0.0, bump=('rings', 6.0, 0.35), film=0),
}


def relief(alpha):
    """each pixel on a round tube whose radius is the biggest disc inside the outline covering it"""
    m = alpha > 0.5
    d = ndi.distance_transform_edt(m)
    rad = np.zeros_like(d)
    for r in range(1, int(np.ceil(d.max())) + 1):
        core = d >= r
        if not core.any():
            break
        rad[(ndi.distance_transform_edt(~core) <= r) & m] = r
    rad = np.maximum(rad, d)
    h = np.sqrt(np.clip(rad ** 2 - (rad - np.minimum(d, rad)) ** 2, 0, None))
    return ndi.gaussian_filter(h, 1.0) * m, rad


def material(img, look):
    m = bpy.data.materials.new('reef')
    nt = m.node_tree
    nt.nodes.clear()
    N = lambda kind, **kw: _node(nt, kind, **kw)
    out = N('ShaderNodeOutputMaterial')
    tex = N('ShaderNodeTexImage', image=img, interpolation='Cubic', extension='CLIP')
    bsdf = N('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = look['rough']
    bsdf.inputs['Coat Weight'].default_value = look['coat']
    bsdf.inputs['Coat Roughness'].default_value = 0.06
    bsdf.inputs['Subsurface Weight'].default_value = look['sss']
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.45, 0.3)
    bsdf.inputs['Subsurface Scale'].default_value = 3.0
    if look['film']:
        bsdf.inputs['Thin Film Thickness'].default_value = look['film']
        bsdf.inputs['Thin Film IOR'].default_value = 1.4
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    # the surface: polyps, knobs, rings or a fine grain, pressed in with a bump
    kind, size, strength = look['bump']
    tc = N('ShaderNodeTexCoord')
    mp = N('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (1 / size, 1 / size, 1 / size)
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    if kind in ('cells', 'knobs'):
        t = N('ShaderNodeTexVoronoi', feature='F1')
        t.inputs['Randomness'].default_value = 0.8
        val = t.outputs['Distance']
        if kind == 'knobs':
            # round knobs standing out, not pits
            inv = N('ShaderNodeMath', operation='SUBTRACT')
            inv.inputs[0].default_value = 1.0
            nt.links.new(val, inv.inputs[1])
            val = inv.outputs[0]
    elif kind == 'rings':
        t = N('ShaderNodeTexWave', wave_type='BANDS', bands_direction='Y')
        t.inputs['Distortion'].default_value = 1.5
        val = t.outputs['Fac']
    else:
        t = N('ShaderNodeTexNoise')
        t.inputs['Detail'].default_value = 6.0
        val = t.outputs['Fac']
    nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
    bump = N('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    bump.inputs['Distance'].default_value = size * 0.15
    nt.links.new(val, bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
    shader = bsdf.outputs[0]
    if look['thru']:
        # a thin fan lets the light through
        tl = N('ShaderNodeBsdfTranslucent')
        nt.links.new(tex.outputs['Color'], tl.inputs['Color'])
        mix = N('ShaderNodeMixShader')
        mix.inputs['Fac'].default_value = look['thru']
        nt.links.new(shader, mix.inputs[1])
        nt.links.new(tl.outputs[0], mix.inputs[2])
        shader = mix.outputs[0]
    # the outline stays the drawing's
    tr = N('ShaderNodeBsdfTransparent')
    cut = N('ShaderNodeMixShader')
    nt.links.new(tex.outputs['Alpha'], cut.inputs['Fac'])
    nt.links.new(tr.outputs[0], cut.inputs[1])
    nt.links.new(shader, cut.inputs[2])
    nt.links.new(cut.outputs[0], out.inputs['Surface'])
    return m


def bake(src, dst, kind):
    look = LOOK[kind]
    sc = reset()
    lights(sc)
    pil = Image.open(src).convert('RGBA')
    w, hh = pil.size
    h, rad = relief(np.asarray(pil)[..., 3].astype(np.float32) / 255)
    me, _, _ = mesh(h, rad, look['flat'], w, hh)
    for p in me.polygons:
        p.use_smooth = True
    o = bpy.data.objects.new(kind, me)
    sc.collection.objects.link(o)
    img = bpy.data.images.load(os.path.abspath(src))
    img.alpha_mode = 'STRAIGHT'
    o.data.materials.append(material(img, look))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(w, hh)
    cam.data.clip_end = 10000
    cam.location = (w / 2, hh / 2, 2000)
    sc.render.resolution_x, sc.render.resolution_y = w, hh
    tmp = dst + '.png'
    sc.render.filepath = tmp
    bpy.ops.render.render(write_still=True)
    r = np.asarray(Image.open(tmp).convert('RGBA')).copy()
    # keep the drawing's exact outline
    r[..., 3] = np.asarray(pil)[..., 3]
    Image.fromarray(r).save(dst, 'WEBP', quality=90, method=6)
    os.remove(tmp)
    print('baked', os.path.basename(dst), w, 'x', hh, os.path.getsize(dst) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    src = argv[0]
    out_dir = os.path.join(here, '..', '..', 'src', 'assets', 'reef')
    os.makedirs(out_dir, exist_ok=True)
    for it in json.load(open(os.path.join(src, 'reef.json'))):
        bake(os.path.join(src, it['id'] + '.png'), os.path.join(out_dir, it['id'] + '.webp'), it['kind'])

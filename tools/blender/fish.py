"""
Turns each painted fish (export_skins.cjs) into a lit 3D render with Blender (Cycles):
the drawing is blown up into a body as thick as the shape is wide at each point
(fat bodies, thin fins), dressed in a wet, scaly, slightly see-through skin, and lit
from above like the tank. Each render has the same size and outline as the drawing,
so the page swaps one for the other.

    node tools/blender/export_skins.cjs http://localhost:4343/ /tmp/skins
    python tools/blender/fish.py /tmp/skins                 # → src/assets/fish/<id>.webp
    python tools/blender/fish.py /tmp/skins tang lion       # just these
"""
import json, math, os, sys
import bpy
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

# species that shimmer (a thin film on the scales)
IRIDESCENT = {'tetra': 1.0, 'ember': 0.3, 'tang': 0.4, 'mackerel': 0.7, 'sardine': 0.8, 'tuna': 0.5, 'mahi': 0.6,
              'sail': 0.5, 'sword': 0.4, 'wrasse': 0.5, 'flying': 0.6, 'icefish': 0.5, 'damsel': 0.4, 'gramma': 0.3,
              'mandarin': 0.5, 'char': 0.3, 'barracuda': 0.5, 'blacktip': 0.2}
# smooth-skinned (no scales): sharks, puffers and boxfish, the mola, the angler
SMOOTH = {'white', 'blacktip', 'whaleshark', 'mola', 'angler', 'boxfish', 'cowfish', 'mandarin', 'lion'}


def height(alpha):
    """a body as thick as the shape is wide: each pixel sits on a round tube whose radius is
    the biggest disc inside the outline that covers it, so fins stay thin and bodies bulge"""
    m = alpha > 0.5
    d = ndi.distance_transform_edt(m)
    R = int(math.ceil(d.max()))
    rad = np.zeros_like(d)
    for r in range(1, R + 1):
        core = d >= r
        if not core.any():
            break
        rad[(ndi.distance_transform_edt(~core) <= r) & m] = r
    rad = np.maximum(rad, d)
    h = np.sqrt(np.clip(rad ** 2 - (rad - np.minimum(d, rad)) ** 2, 0, None))
    # the tail fin (left of the narrow waist before it) is a thin fan, however round its outline
    cols = m.sum(0).astype(np.float32)
    w = m.shape[1]
    sm = ndi.uniform_filter1d(cols, 5)
    # the tail's widest point, then the narrowest point between it and the body
    lo = int(np.argmax(sm[: max(2, int(w * 0.35))]))
    hi = max(lo + 3, int(w * 0.55))
    waist = lo + int(np.argmin(sm[lo:hi]))
    x = np.arange(w, dtype=np.float32)
    keep = np.clip((x - (waist - 4)) / 14.0, 0, 1)
    tail = 1 - keep
    h = h * keep[None, :] + np.minimum(h, 2.5) * (1 - keep)[None, :]
    h = ndi.gaussian_filter(h, 1.2) * m
    return h, rad, R, np.broadcast_to(tail[None, :], m.shape)


def reset():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for c in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras):
        for b in list(c):
            c.remove(b)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 6
    sc.render.film_transparent = True
    sc.render.resolution_percentage = 100
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.view_settings.exposure = 0.0
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    w = bpy.data.worlds.new('water')
    sc.world = w
    bg = w.node_tree.nodes['Background']
    bg.inputs['Color'].default_value = (0.42, 0.55, 0.6, 1)   # the tank's soft blue-green all round
    bg.inputs['Strength'].default_value = 0.32
    return sc


def sun(sc, name, d, strength, color=(1, 1, 1), glossy=True, angle=8):
    from mathutils import Vector
    L = bpy.data.lights.new(name, 'SUN')
    L.energy = strength
    L.color = color
    L.angle = math.radians(angle)
    o = bpy.data.objects.new(name, L)
    sc.collection.objects.link(o)
    o.rotation_euler = Vector(d).normalized().to_track_quat('Z', 'Y').to_euler()
    o.visible_glossy = glossy
    return o


def lights(sc):
    sun(sc, 'key', (0.0, 0.85, 0.55), 2.7, (1.0, 0.98, 0.94), angle=12)     # from above, a little in front
    sun(sc, 'fill', (0.0, 0.0, 1.0), 0.8, (0.85, 0.95, 1.0), glossy=False)  # soft from the viewer, no glare
    sun(sc, 'rim', (0.0, 0.5, -1.0), 3.0, (0.8, 0.95, 1.0), angle=6)       # behind: thin fins glow, edges catch
    sun(sc, 'sand', (0.0, -1.0, 0.25), 0.45, (1.0, 0.86, 0.66), glossy=False)  # warm bounce from the sand


def mesh(h, rad, flat, w, hh):
    """one vertex per pixel inside the outline (and a pixel round it), lifted to the body's height"""
    inside = ndi.binary_dilation(h > 0, iterations=2) | (rad > 0)
    idx = -np.ones(h.shape, np.int64)
    ys, xs = np.nonzero(inside)
    idx[ys, xs] = np.arange(len(ys))
    verts = np.stack([xs + 0.5, hh - (ys + 0.5), h[ys, xs] * flat], 1).astype(np.float32)
    # quads whose four corners are all in
    a = idx[:-1, :-1]; b = idx[:-1, 1:]; c = idx[1:, 1:]; d = idx[1:, :-1]
    ok = (a >= 0) & (b >= 0) & (c >= 0) & (d >= 0)
    quads = np.stack([a[ok], d[ok], c[ok], b[ok]], 1)
    me = bpy.data.meshes.new('fish')
    me.vertices.add(len(verts))
    me.vertices.foreach_set('co', verts.ravel())
    me.loops.add(quads.size)
    me.loops.foreach_set('vertex_index', quads.ravel().astype(np.int32))
    me.polygons.add(len(quads))
    me.polygons.foreach_set('loop_start', np.arange(0, quads.size, 4, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(len(quads), 4, np.int32))
    me.update(calc_edges=True)
    # pixel uv, and how fin-thin each point is (1 = a fin), for the skin
    uv = me.uv_layers.new(name='UVMap')
    lv = quads.ravel()
    uvs = np.stack([(xs[lv] + 0.5) / w, 1 - (ys[lv] + 0.5) / hh], 1).astype(np.float32)
    uv.data.foreach_set('uv', uvs.ravel())
    return me, ys, xs


def skin_material(img, fin_attr, scale_px, irid, scaly):
    m = bpy.data.materials.new('skin')
    nt = m.node_tree
    nt.nodes.clear()
    N = lambda kind, **kw: _node(nt, kind, **kw)
    out = N('ShaderNodeOutputMaterial')
    tex = N('ShaderNodeTexImage', image=img, interpolation='Cubic', extension='CLIP')
    bsdf = N('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.4
    bsdf.inputs['Specular IOR Level'].default_value = 0.55
    bsdf.inputs['Coat Roughness'].default_value = 0.1
    bsdf.inputs['Subsurface Weight'].default_value = 0.12
    bsdf.inputs['Subsurface Radius'].default_value = (1.0, 0.5, 0.3)
    bsdf.inputs['Subsurface Scale'].default_value = 2.0
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    fin = N('ShaderNodeAttribute', attribute_name=fin_attr)
    body = N('ShaderNodeMath', operation='SUBTRACT')
    body.inputs[0].default_value = 1.0
    nt.links.new(fin.outputs['Fac'], body.inputs[1])
    # a wet coat on the body, matt fins
    coat = N('ShaderNodeMath', operation='MULTIPLY')
    coat.inputs[1].default_value = 0.3
    nt.links.new(body.outputs[0], coat.inputs[0])
    nt.links.new(coat.outputs[0], bsdf.inputs['Coat Weight'])
    if irid > 0:
        bsdf.inputs['Thin Film Thickness'].default_value = 260 + 200 * irid
        bsdf.inputs['Thin Film IOR'].default_value = 1.45
    # scales: a fine cell pattern pressed into the body (not the fins)
    if scaly:
        tc = N('ShaderNodeTexCoord')
        mp = N('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (1 / scale_px, 1 / (scale_px * 0.8), 1)
        nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
        vor = N('ShaderNodeTexVoronoi', feature='F1')
        vor.inputs['Randomness'].default_value = 0.35
        nt.links.new(mp.outputs['Vector'], vor.inputs['Vector'])
        hgt = N('ShaderNodeMath', operation='MULTIPLY')
        nt.links.new(vor.outputs['Distance'], hgt.inputs[0])
        nt.links.new(body.outputs[0], hgt.inputs[1])
        bump = N('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.22
        bump.inputs['Distance'].default_value = scale_px * 0.12
        nt.links.new(hgt.outputs[0], bump.inputs['Height'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])
        nt.links.new(bump.outputs['Normal'], bsdf.inputs['Coat Normal'])
    # thin fins let the light through from behind
    tl = N('ShaderNodeBsdfTranslucent')
    nt.links.new(tex.outputs['Color'], tl.inputs['Color'])
    see = N('ShaderNodeMath', operation='MULTIPLY')
    see.inputs[1].default_value = 0.3
    nt.links.new(fin.outputs['Fac'], see.inputs[0])
    mix = N('ShaderNodeMixShader')
    nt.links.new(see.outputs[0], mix.inputs['Fac'])
    nt.links.new(bsdf.outputs[0], mix.inputs[1])
    nt.links.new(tl.outputs[0], mix.inputs[2])
    # the outline stays the drawing's: alpha from the texture holds the mix too
    tr = N('ShaderNodeBsdfTransparent')
    cut = N('ShaderNodeMixShader')
    nt.links.new(tex.outputs['Alpha'], cut.inputs['Fac'])
    nt.links.new(tr.outputs[0], cut.inputs[1])
    nt.links.new(mix.outputs[0], cut.inputs[2])
    nt.links.new(cut.outputs[0], out.inputs['Surface'])
    return m


def _node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def bake(src, dst, fid, meta):
    sc = reset()
    lights(sc)
    pil = Image.open(src).convert('RGBA')
    w, hh = pil.size
    a = np.asarray(pil).astype(np.float32) / 255
    h, rad, R, tail = height(a[..., 3])
    # fish are flat side to side: the bulge toward us is about half the height's
    flat = 0.55
    me, ys, xs = mesh(h, rad, flat, w, hh)
    # fin-ness per vertex: thin where the local radius is small next to the body's
    fin = np.maximum(np.clip(1 - (rad[ys, xs] - 0.1 * R) / (0.25 * R), 0, 1), tail[ys, xs]).astype(np.float32)
    attr = me.attributes.new('fin', 'FLOAT', 'POINT')
    attr.data.foreach_set('value', fin)
    o = bpy.data.objects.new('fish', me)
    sc.collection.objects.link(o)
    img = bpy.data.images.load(os.path.abspath(src))
    img.alpha_mode = 'STRAIGHT'
    px_per = w / max(1, meta.get('len', w / 4) * 1.6) if meta else 4
    scale_px = max(3.0, (meta['w'] / (meta['len'] * 1.4)) * 1.6) if meta and meta.get('len') else 6.0
    o.data.materials.append(skin_material(img, 'fin', scale_px, IRIDESCENT.get(fid, 0.0), fid not in SMOOTH))
    for p in me.polygons:
        p.use_smooth = True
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
    out = Image.open(tmp).convert('RGBA')
    # keep the drawing's exact outline (the render's edge can wander by a pixel)
    r = np.asarray(out).copy()
    r[..., 3] = (np.asarray(pil)[..., 3]).astype(np.uint8)
    Image.fromarray(r).save(dst, 'WEBP', quality=90, method=6)
    os.remove(tmp)
    print('baked', fid, w, 'x', hh, os.path.getsize(dst) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    skins = argv[0]
    only = set(argv[1:])
    out_dir = os.environ.get('FISH_OUT', os.path.join(here, '..', '..', 'src', 'assets', 'fish'))
    os.makedirs(out_dir, exist_ok=True)
    meta = {m['id']: m for m in json.load(open(os.path.join(skins, 'skins.json')))}
    for fid, m in meta.items():
        if only and fid not in only:
            continue
        bake(os.path.join(skins, fid + '.png'), os.path.join(out_dir, fid + '.webp'), fid, m)

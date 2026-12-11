"""
Shared Blender building blocks for the creatures: lofted bodies, swept tubes, thin
membranes (fins, wings, flippers), spheres, materials, an orthographic side camera,
the tank's lights and a render that keeps the background transparent.

Coordinates: X along the body (head toward +X), Z up, Y away from the camera
(the camera sits at -Y looking +Y), so the side view is the XZ plane.
"""
import math, os
import bpy
import numpy as np
from scipy.spatial import Delaunay


# ---------------------------------------------------------------- colour

def _lin(c):
    return ((c + 0.055) / 1.055) ** 2.4 if c > 0.04045 else c / 12.92


def rgba(s, alpha=None):
    """'#rrggbb' or 'rgba(r,g,b,a)' → linear (r, g, b, a)"""
    s = s.strip()
    if s.startswith('#'):
        s = s.lstrip('#')
        r, g, b = (int(s[i:i + 2], 16) / 255 for i in (0, 2, 4))
        a = 1.0
    else:
        v = [float(x) for x in s[s.index('(') + 1:s.index(')')].split(',')]
        r, g, b = (x / 255 for x in v[:3])
        a = v[3] if len(v) > 3 else 1.0
    return (_lin(r), _lin(g), _lin(b), a if alpha is None else alpha)


def srgb8(s):
    """'#rrggbb' or 'rgba(...)' → (r, g, b) 0..255 and alpha 0..1, for painting maps"""
    s = s.strip()
    if s.startswith('#'):
        s = s.lstrip('#')
        return np.array([int(s[i:i + 2], 16) for i in (0, 2, 4)], np.float32), 1.0
    v = [float(x) for x in s[s.index('(') + 1:s.index(')')].split(',')]
    return np.array(v[:3], np.float32), (v[3] if len(v) > 3 else 1.0)


# ---------------------------------------------------------------- scene

def reset(w_px, h_px, samples=64, ambient=((0.46, 0.62, 0.7), (0.05, 0.1, 0.14)), strength=0.9):
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    for c in (bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.lights, bpy.data.cameras, bpy.data.curves):
        for b in list(c):
            c.remove(b)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    sc.cycles.transparent_max_bounces = 16
    sc.render.film_transparent = True
    sc.render.resolution_x, sc.render.resolution_y = w_px, h_px
    sc.render.resolution_percentage = 100
    sc.render.filter_size = 1.2
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    # water all round: brighter overhead, dim below
    w = bpy.data.worlds.new('water')
    sc.world = w
    nt = w.node_tree
    bg = nt.nodes['Background']
    tc = node(nt, 'ShaderNodeTexCoord')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs[0])
    up = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    nt.links.new(sep.outputs['Z'], up.inputs[0])
    up.inputs[1].default_value = 0.5
    up.inputs[2].default_value = 0.5
    ramp = node(nt, 'ShaderNodeValToRGB')
    nt.links.new(up.outputs[0], ramp.inputs[0])
    ramp.color_ramp.elements[0].position = 0.3
    ramp.color_ramp.elements[0].color = (*ambient[1], 1)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (*ambient[0], 1)
    nt.links.new(ramp.outputs[0], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = strength
    return sc


def sun(name, direction, energy, colour=(1, 1, 1), angle=8.0, glossy=True):
    """a sun shining along `direction` (where the light travels)"""
    from mathutils import Vector
    L = bpy.data.lights.new(name, 'SUN')
    L.energy = energy
    L.color = colour
    L.angle = math.radians(angle)
    if not glossy and hasattr(L, 'visible_glossy'):
        L.visible_glossy = False
    o = bpy.data.objects.new(name, L)
    bpy.context.scene.collection.objects.link(o)
    d = Vector(direction).normalized()
    o.rotation_euler = (-d).to_track_quat('Z', 'Y').to_euler()
    return o


def tank_lights(side_key=0.0, scale=1.0):
    """light as in the tank: the sun from overhead (a touch in front), a soft fill from the
    viewer, a rim from behind for glowing fins and edges, warm bounce off the sand.
    side_key leans the key light along X; 0 keeps a sprite that the page mirrors honest."""
    sun('key', (side_key, 0.45, -1.0), 3.0 * scale, (1.0, 0.97, 0.92), angle=24)
    sun('fill', (0.0, 1.0, -0.15), 0.8 * scale, (0.82, 0.92, 1.0), glossy=False)
    sun('rim', (0.0, -0.8, -0.55), 1.8 * scale, (0.78, 0.93, 1.0), angle=12)
    sun('sand', (0.0, 0.25, 1.0), 0.5 * scale, (1.0, 0.86, 0.66), glossy=False)


def side_camera(x0, z0, w_units, h_units, w_px, h_px):
    """orthographic, looking +Y, framing x0..x0+w_units and z0..z0+h_units exactly"""
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(w_units, h_units)
    cam.data.clip_start = 0.1
    cam.data.clip_end = 5000
    cam.location = (x0 + w_units / 2, -1500, z0 + h_units / 2)
    cam.rotation_euler = (math.pi / 2, 0, 0)
    return cam


def render(path):
    sc = bpy.context.scene
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    return path


# ---------------------------------------------------------------- nodes

def node(nt, kind, **props):
    n = nt.nodes.new(kind)
    for k, v in props.items():
        setattr(n, k, v)
    return n


def link(nt, a, b):
    nt.links.new(a, b)


def setin(n, name, value):
    if name in n.inputs:
        n.inputs[name].default_value = value


def material(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = node(nt, 'ShaderNodeOutputMaterial')
    return m, nt, out


def principled(nt, base=(0.8, 0.8, 0.8, 1), rough=0.4, metal=0.0, coat=0.0, coat_rough=0.05, sss=0.0,
               sss_radius=(1.0, 0.5, 0.3), sss_scale=0.5, sheen=0.0, film=0.0, alpha=1.0, spec=0.5):
    p = node(nt, 'ShaderNodeBsdfPrincipled')
    setin(p, 'Base Color', base)
    setin(p, 'Roughness', rough)
    setin(p, 'Metallic', metal)
    setin(p, 'Coat Weight', coat)
    setin(p, 'Coat Roughness', coat_rough)
    setin(p, 'Subsurface Weight', sss)
    setin(p, 'Subsurface Radius', sss_radius)
    setin(p, 'Subsurface Scale', sss_scale)
    setin(p, 'Sheen Weight', sheen)
    setin(p, 'Specular IOR Level', spec)
    setin(p, 'Alpha', alpha)
    if film:
        setin(p, 'Thin Film Thickness', film)
        setin(p, 'Thin Film IOR', 1.33)
    return p


def op(nt, operation, a, b=None, c=None, clamp=False):
    """a Math node; inputs are sockets or numbers"""
    n = node(nt, 'ShaderNodeMath', operation=operation, use_clamp=clamp)
    for i, v in enumerate((a, b, c)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            n.inputs[i].default_value = v
        else:
            link(nt, v, n.inputs[i])
    return n.outputs[0]


def maprange(nt, v, a, b, c=0.0, d=1.0, smooth=False):
    """v mapped from a..b to c..d, clamped"""
    n = node(nt, 'ShaderNodeMapRange', interpolation_type='SMOOTHSTEP' if smooth else 'LINEAR')
    link(nt, v, n.inputs['Value'])
    n.inputs['From Min'].default_value = a
    n.inputs['From Max'].default_value = b
    n.inputs['To Min'].default_value = c
    n.inputs['To Max'].default_value = d
    return n.outputs['Result']


def uv_xy(nt, layer='UVMap'):
    """(u, v) sockets of a UV layer"""
    uv = node(nt, 'ShaderNodeUVMap')
    uv.uv_map = layer
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, uv.outputs['UV'], sep.inputs[0])
    return sep.outputs['X'], sep.outputs['Y']


def world_coords(nt):
    """object-space coordinates of an empty at the origin, i.e. world coordinates"""
    e = bpy.data.objects.get('origin')
    if e is None:
        e = bpy.data.objects.new('origin', None)
        bpy.context.scene.collection.objects.link(e)
    tc = node(nt, 'ShaderNodeTexCoord')
    tc.object = e
    return tc.outputs['Object']


def side_projection(nt, img, x0, z0, w_units, h_units):
    """the image laid over the scene as seen from the side camera (x0..x0+w, z0..z0+h)"""
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, world_coords(nt), sep.inputs[0])
    u = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    link(nt, sep.outputs['X'], u.inputs[0])
    u.inputs[1].default_value = 1 / w_units
    u.inputs[2].default_value = -x0 / w_units
    v = node(nt, 'ShaderNodeMath', operation='MULTIPLY_ADD')
    link(nt, sep.outputs['Z'], v.inputs[0])
    v.inputs[1].default_value = 1 / h_units
    v.inputs[2].default_value = -z0 / h_units
    cmb = node(nt, 'ShaderNodeCombineXYZ')
    link(nt, u.outputs[0], cmb.inputs['X'])
    link(nt, v.outputs[0], cmb.inputs['Y'])
    tex = node(nt, 'ShaderNodeTexImage', image=img, extension='EXTEND', interpolation='Cubic')
    link(nt, cmb.outputs[0], tex.inputs['Vector'])
    return tex


def mix_rgb(nt, fac=None, a=None, b=None):
    """a colour mix node; returns (node, factor, A, B, result) found by socket type"""
    n = node(nt, 'ShaderNodeMix', data_type='RGBA')
    cin = [s for s in n.inputs if s.type == 'RGBA']
    fin = [s for s in n.inputs if s.type == 'VALUE' and s.name == 'Factor'][0]
    res = [s for s in n.outputs if s.type == 'RGBA'][0]
    for sock, v in ((fin, fac), (cin[0], a), (cin[1], b)):
        if v is None:
            continue
        if isinstance(v, (tuple, list, float, int)):
            sock.default_value = v
        else:
            nt.links.new(v, sock)
    return n, fin, cin[0], cin[1], res


def bump_from(nt, height_socket, strength, distance=0.1, normal=None):
    b = node(nt, 'ShaderNodeBump')
    b.inputs['Strength'].default_value = strength
    b.inputs['Distance'].default_value = distance
    link(nt, height_socket, b.inputs['Height'])
    if normal is not None:
        link(nt, normal, b.inputs['Normal'])
    return b.outputs['Normal']


def scales_height(nt, size, stretch=1.3, rough=0.25):
    """overlapping scales: Voronoi cells, domed, a little longer than tall"""
    mp = node(nt, 'ShaderNodeMapping')
    link(nt, world_coords(nt), mp.inputs['Vector'])
    mp.inputs['Scale'].default_value = (1 / (size * stretch), 1 / size, 1 / size)
    vo = node(nt, 'ShaderNodeTexVoronoi', feature='F1')
    vo.inputs['Randomness'].default_value = rough
    link(nt, mp.outputs[0], vo.inputs['Vector'])
    inv = node(nt, 'ShaderNodeMath', operation='SUBTRACT')
    inv.inputs[0].default_value = 1.0
    link(nt, vo.outputs['Distance'], inv.inputs[1])
    return inv.outputs[0]


def noise_height(nt, size, detail=4.0):
    mp = node(nt, 'ShaderNodeMapping')
    link(nt, world_coords(nt), mp.inputs['Vector'])
    mp.inputs['Scale'].default_value = (1 / size, 1 / size, 1 / size)
    nz = node(nt, 'ShaderNodeTexNoise')
    nz.inputs['Detail'].default_value = detail
    link(nt, mp.outputs[0], nz.inputs['Vector'])
    return nz.outputs['Fac']


def image(arr, name, path, data=False):
    """a numpy image (top row first) saved and loaded for Blender: RGBA uint8 colour,
    or (data=True) a 0..1 float height map kept at 16 bits"""
    from PIL import Image as PI
    if data:
        PI.fromarray(np.clip(np.asarray(arr) * 65535, 0, 65535).astype(np.uint16)).save(path)
    else:
        PI.fromarray(arr, 'RGBA').save(path)
    img = bpy.data.images.load(path)
    img.name = name
    img.colorspace_settings.name = 'Non-Color' if data else 'sRGB'
    return img


# ---------------------------------------------------------------- geometry

def mesh(name, verts, faces, uvs=None, smooth=True, subsurf=0, mat=None, uvs2=None):
    """verts (n×3), faces (list of index lists), uvs per vertex (n×2); uvs2 a second
    per-vertex layer named 'edge'"""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(map(float, v)) for v in verts], [], [list(map(int, f)) for f in faces])
    me.update()
    vi = np.zeros(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', vi)
    for lname, data in (('UVMap', uvs), ('edge', uvs2)):
        if data is not None:
            uvl = me.uv_layers.new(name=lname)
            uvl.data.foreach_set('uv', np.asarray(data, np.float32)[vi].ravel())
    if smooth:
        me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    if subsurf:
        m = o.modifiers.new('sub', 'SUBSURF')
        m.levels = m.render_levels = subsurf
    if mat is not None:
        me.materials.append(mat)
    return o


def loft(name, xs, zc, a, b, ring=36, exp=2.0, yc=None, cap0=True, cap1=False, mat=None, subsurf=1, exp_y=None):
    """a body from cross-sections along X: centre height zc, half-height a, half-width b
    (arrays over xs); exp 2 is an ellipse, higher is boxier; exp_y alone flattens the flanks"""
    xs, zc, a, b = (np.asarray(v, np.float64) for v in (xs, zc, a, b))
    yc = np.zeros_like(xs) if yc is None else np.asarray(yc, np.float64)
    th = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    c, s = np.cos(th), np.sin(th)
    cy = np.sign(c) * np.abs(c) ** (2.0 / (exp_y or exp))
    sz = np.sign(s) * np.abs(s) ** (2.0 / exp)
    verts, faces = [], []
    for i, x in enumerate(xs):
        for j in range(ring):
            verts.append((x, yc[i] + b[i] * cy[j], zc[i] + a[i] * sz[j]))
    n = len(xs)
    for i in range(n - 1):
        for j in range(ring):
            k = (j + 1) % ring
            faces.append([i * ring + j, i * ring + k, (i + 1) * ring + k, (i + 1) * ring + j])
    if cap0:
        verts.append((xs[0], yc[0], zc[0]))
        ci = len(verts) - 1
        for j in range(ring):
            faces.append([ci, (j + 1) % ring, j])
    if cap1:
        verts.append((xs[-1], yc[-1], zc[-1]))
        ci = len(verts) - 1
        base = (n - 1) * ring
        for j in range(ring):
            faces.append([ci, base + j, base + (j + 1) % ring])
    return mesh(name, verts, faces, mat=mat, subsurf=subsurf)


def sweep(name, pts, radii, ring=12, flat=1.0, mat=None, subsurf=1, cap=True):
    """a tube along a 3D polyline (parallel-transported frames); radii per point;
    flat < 1 squashes it across (a flattened bill, a blade)"""
    P = np.asarray(pts, np.float64)
    R = np.asarray(radii, np.float64)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    ref = np.array([0, 1.0, 0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0])
    N = np.cross(T[0], ref)
    N /= np.linalg.norm(N)
    verts, faces, uvs = [], [], []
    th = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    for i in range(len(P)):
        if i:
            N = N - np.dot(N, T[i]) * T[i]
            N /= np.linalg.norm(N) + 1e-12
        B = np.cross(T[i], N)
        for j, t in enumerate(th):
            verts.append(P[i] + R[i] * (np.cos(t) * N + flat * np.sin(t) * B))
            uvs.append((j / ring, i / max(1, len(P) - 1)))
    n = len(P)
    for i in range(n - 1):
        for j in range(ring):
            k = (j + 1) % ring
            faces.append([i * ring + j, i * ring + k, (i + 1) * ring + k, (i + 1) * ring + j])
    if cap:
        for end, flip in ((0, True), (n - 1, False)):
            verts.append(P[end])
            uvs.append((0.5, end / max(1, n - 1)))
            ci = len(verts) - 1
            for j in range(ring):
                f = [ci, end * ring + j, end * ring + (j + 1) % ring]
                faces.append(f[::-1] if flip else f)
    return mesh(name, verts, faces, uvs=uvs, mat=mat, subsurf=subsurf)


def inside(poly, pts):
    """even-odd point-in-polygon for many points"""
    x, y = pts[:, 0], pts[:, 1]
    res = np.zeros(len(pts), bool)
    px, py = poly[:, 0], poly[:, 1]
    j = len(poly) - 1
    for i in range(len(poly)):
        cond = ((py[i] > y) != (py[j] > y)) & (x < (px[j] - px[i]) * (y - py[i]) / (py[j] - py[i] + 1e-12) + px[i])
        res ^= cond
        j = i
    return res


def resample(poly, step):
    """points every `step` along a closed outline"""
    P = np.asarray(poly, np.float64)
    out = []
    for i in range(len(P)):
        a, b = P[i], P[(i + 1) % len(P)]
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / step)))
        for k in range(n):
            out.append(a + (b - a) * k / n)
    return np.array(out)


def membrane(name, outline, root, y=0.0, step=None, mat=None, tilt=None, bend=None, ray=None, bulge=0.0):
    """a thin flat fin in the XZ plane from its outline [(x, z)...]; the UV holds, for rays,
    the angle round the root (u) and the distance from it (v, 0..1); the 'edge' layer holds
    the distance from the rim as a share (0 on it, 1 deepest inside) and in model units.
    ray(x, z) → u instead of the angle (rays rising from a long base);
    tilt(x, z) → y offset per point (to angle a pectoral away from the body);
    bend(x, z) → extra y (a gentle ruffle); bulge swells the middle toward the camera."""
    poly = np.asarray(outline, np.float64)
    span = np.ptp(poly, axis=0).max()
    step = step or max(span / 48, 0.12)
    edge = resample(poly, step)
    lo, hi = poly.min(0), poly.max(0)
    gx, gz = np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step))
    grid = np.stack([gx.ravel(), gz.ravel()], 1)
    keep = inside(poly, grid)
    grid = grid[keep]
    # keep interior points away from the outline so triangles stay healthy
    if len(grid):
        d = np.min(np.linalg.norm(grid[:, None, :] - edge[None, :, :], axis=2), axis=1)
        grid = grid[d > step * 0.45]
    pts = np.concatenate([edge, grid]) if len(grid) else edge
    tri = Delaunay(pts)
    cen = pts[tri.simplices].mean(1)
    tris = tri.simplices[inside(poly, cen)]
    p0, p1, p2 = pts[tris[:, 0]], pts[tris[:, 1]], pts[tris[:, 2]]
    cw = ((p1[:, 0] - p0[:, 0]) * (p2[:, 1] - p0[:, 1]) - (p1[:, 1] - p0[:, 1]) * (p2[:, 0] - p0[:, 0])) < 0
    tris[cw] = tris[cw][:, [0, 2, 1]]
    r = np.asarray(root, np.float64)
    d = pts - r
    # angles round the root measured from the fin's main direction (no wrap at ±pi)
    m = pts.mean(0) - r
    m /= np.linalg.norm(m) + 1e-12
    ang = np.arctan2(d[:, 0] * m[1] - d[:, 1] * m[0], d[:, 0] * m[0] + d[:, 1] * m[1])
    dist = np.linalg.norm(d, axis=1)
    u = (ang - ang.min()) / (np.ptp(ang) + 1e-9)
    if ray is not None:
        u = np.array([ray(px, pz) for px, pz in pts])
    v = dist / (dist.max() + 1e-9)
    rim = np.min(np.linalg.norm(pts[:, None, :] - edge[None, :, :], axis=2), axis=1)
    e = rim / (rim.max() + 1e-9)
    ys = np.full(len(pts), y, np.float64) - bulge * np.sqrt(e)
    if tilt is not None:
        ys += np.array([tilt(px, pz) for px, pz in pts])
    if bend is not None:
        ys += np.array([bend(px, pz) for px, pz in pts])
    verts = np.stack([pts[:, 0], ys, pts[:, 1]], 1)
    return mesh(name, verts, tris.tolist(), uvs=np.stack([u, v], 1), uvs2=np.stack([e, rim], 1), mat=mat, subsurf=0)


def sphere(name, loc, r, scale=(1, 1, 1), segs=32, mat=None):
    """a unit sphere scaled to r (so its own coordinates run -1..1 for shaders)"""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=segs // 2, radius=1, location=loc)
    o = bpy.context.object
    o.name = name
    o.scale = (r * scale[0], r * scale[1], r * scale[2])
    o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons))
    if mat is not None:
        o.data.materials.append(mat)
    return o


# ---------------------------------------------------------------- curves

def bezier(p0, c0, c1, p1, n=24):
    t = np.linspace(0, 1, n)[:, None]
    p0, c0, c1, p1 = (np.asarray(v, np.float64) for v in (p0, c0, c1, p1))
    return (1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * c0 + 3 * (1 - t) * t ** 2 * c1 + t ** 3 * p1


def catmull(points, n=8, closed=True):
    """a smooth closed (or open) curve through the points"""
    P = np.asarray(points, np.float64)
    m = len(P)
    out = []
    rng = range(m) if closed else range(m - 1)
    for i in rng:
        p0 = P[(i - 1) % m] if closed or i > 0 else P[i]
        p1 = P[i]
        p2 = P[(i + 1) % m]
        p3 = P[(i + 2) % m] if closed or i + 2 < m else P[(i + 1) % m]
        for k in range(n):
            t = k / n
            t2, t3 = t * t, t * t * t
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3))
    if not closed:
        out.append(P[-1])
    return np.array(out)


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-12), 0, 1)
    return t * t * (3 - 2 * t)

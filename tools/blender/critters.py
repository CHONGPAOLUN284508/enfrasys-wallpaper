"""
Models the reef's bigger animals in 3D with Blender and renders each one's motion as a
sheet of frames (left to right, row by row) that Critters.ts plays: whales and dolphins
beating their flukes, a turtle rowing with its flippers, rays flapping.

Each animal is built once in its resting pose; every frame bends and turns that pose
(a spine that undulates, limbs that swing on their joints) so the colours, painted in
the resting pose and carried by the UVs, stay on the body as it moves.

    python tools/blender/critters.py               # every animal → src/assets/critters/<look>.webp
    python tools/blender/critters.py dolphin orca  # just these
    CRIT_OUT=/tmp/c python tools/blender/critters.py dolphin
"""
import json, math, os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import rgba, srgb8, node, link, smoothstep

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
PX = 2.5          # rendered px per design px (Critters.ts draws at up to 3)
COLS = 4


# ------------------------------------------------------------ geometry with a resting pose

class Part:
    """a mesh as numpy arrays: verts (n×3), quads/tris, per-vertex uv (its resting side view)"""

    def __init__(self, verts, faces, mat=None, uv=None, smooth=True, subsurf=1, name='part', uv2=None, fur=None):
        self.v = np.asarray(verts, np.float64)
        self.f = faces
        self.mat, self.uv, self.smooth, self.subsurf, self.name, self.uv2 = mat, uv, smooth, subsurf, name, uv2
        self.fur = fur

    def copy_with(self, verts):
        return Part(verts, self.f, self.mat, self.uv, self.smooth, self.subsurf, self.name, self.uv2, self.fur)

    def make(self, k=1.0):
        import bmesh
        o = kit.mesh(self.name, self.v, self.f, uvs=self.uv, smooth=self.smooth, subsurf=self.subsurf, mat=self.mat, uvs2=self.uv2)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)     # every part closed: normals out
        bm.to_mesh(o.data)
        bm.free()
        if self.fur:
            add_fur(o, k, **self.fur)
        return o


def add_fur(o, k, length, count, children=6, rough=0.4, clump=0.3, along=(-1.0, 0, -0.3), spread=0.35, curl=0.0):
    """hair over a part: `length` in native units (k scales them to the frame), lying back along
    `along` rather than standing up; the part's material shades the strands (Hair Info picks)"""
    o.modifiers.new('fur', 'PARTICLE_SYSTEM')
    ps = o.particle_systems[-1]
    ps.seed = 11
    st = ps.settings
    st.type = 'HAIR'
    st.use_advanced_hair = True
    st.count = count
    st.hair_length = length * k
    st.emit_from = 'FACE'
    st.use_emit_random = True
    st.normal_factor = 0.35
    st.object_align_factor = tuple(a * 1.0 for a in along)
    st.factor_random = spread
    st.child_type = 'INTERPOLATED'
    st.child_percent = children
    st.rendered_child_count = children
    st.child_radius = 0.02 * k
    st.clump_factor = clump
    st.roughness_1 = rough * 0.02 * k
    st.roughness_1_size = 1.0
    st.roughness_endpoint = rough * 0.01 * k
    if curl:
        st.kink = 'CURL'
        st.kink_amplitude = curl * k
        st.kink_frequency = 3
    st.root_radius = 1.0
    st.tip_radius = 0.1
    st.radius_scale = 0.0012 * k
    st.display_step = 3
    st.render_step = 4
    st.material = 1


def tube(spine, a, b, ring=36, cap0=True, cap1=True, exp=2.0, name='tube', a_bot=None):
    """elliptical sections along a spine in the XZ plane: half-height a (across the spine,
    in the plane) and half-width b (toward and away from the camera)"""
    P = np.asarray(spine, np.float64)
    a, b = np.broadcast_to(np.asarray(a, np.float64), len(P)), np.broadcast_to(np.asarray(b, np.float64), len(P))
    ab = a if a_bot is None else np.broadcast_to(np.asarray(a_bot, np.float64), len(P))
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    N = np.stack([-T[:, 1], T[:, 0]], 1)
    th = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    e = 2.0 / exp
    cy = np.sign(np.cos(th)) * np.abs(np.cos(th)) ** e
    sz = np.sign(np.sin(th)) * np.abs(np.sin(th)) ** e
    V = []
    for i in range(len(P)):
        for j in range(ring):
            ai = a[i] if sz[j] >= 0 else ab[i]
            V.append((P[i, 0] + ai * sz[j] * N[i, 0], b[i] * cy[j], P[i, 1] + ai * sz[j] * N[i, 1]))
    F = []
    n = len(P)
    for i in range(n - 1):
        for j in range(ring):
            k = (j + 1) % ring
            F.append([i * ring + j, (i + 1) * ring + j, (i + 1) * ring + k, i * ring + k])
    for end, on, flip in ((0, cap0, False), (n - 1, cap1, True)):
        if on:
            V.append((P[end, 0], 0.0, P[end, 1]))
            c = len(V) - 1
            for j in range(ring):
                f = [c, end * ring + (j + 1) % ring, end * ring + j]
                F.append(f[::-1] if flip else f)
    return np.array(V), F


def slab(outline, top, bot, step=None):
    """a closed solid over an outline in the XY plane: top(x, y, e) and bot(x, y, e) give the
    upper and lower surface heights, e the distance in from the rim (0 at the rim, 1 deepest).
    Returns V, F and the per-vertex (x, y, e)."""
    from scipy.spatial import Delaunay
    poly = np.asarray(outline, np.float64)
    span = np.ptp(poly, axis=0).max()
    step = step or max(span / 34, 1e-4)
    edge = kit.resample(poly, step)
    lo, hi = poly.min(0), poly.max(0)
    gx, gy = np.meshgrid(np.arange(lo[0], hi[0], step), np.arange(lo[1], hi[1], step))
    grid = np.stack([gx.ravel(), gy.ravel()], 1)
    grid = grid[kit.inside(poly, grid)]
    if len(grid):
        d = np.min(np.linalg.norm(grid[:, None] - edge[None], axis=2), axis=1)
        grid = grid[d > step * 0.45]
    pts = np.concatenate([edge, grid]) if len(grid) else edge
    tri = Delaunay(pts)
    tris = tri.simplices[kit.inside(poly, pts[tri.simplices].mean(1))]
    rim = np.min(np.linalg.norm(pts[:, None] - edge[None], axis=2), axis=1)
    e = rim / (rim.max() + 1e-12)
    n, m = len(pts), len(edge)
    V = np.concatenate([np.stack([pts[:, 0], pts[:, 1], top(pts[:, 0], pts[:, 1], e)], 1),
                        np.stack([pts[:, 0], pts[:, 1], bot(pts[:, 0], pts[:, 1], e)], 1)])
    F = [list(t) for t in tris] + [list(t[::-1] + n) for t in tris]
    for i in range(m):
        j = (i + 1) % m
        F.append([i, j, j + n, i + n])
    xye = np.concatenate([np.stack([pts[:, 0], pts[:, 1], e], 1)] * 2)
    return V, F, xye


def flat(outline, step=None, thick=0.0, y=0.0):
    """a thin plate (fin, fluke, flipper) from an outline in the XZ plane, thickest in its middle"""
    h = lambda x, z, e: thick * (0.12 + 0.88 * np.sqrt(e))
    V, F, _ = slab(outline, h, lambda x, z, e: -h(x, z, e), step)
    return np.stack([V[:, 0], y + V[:, 2], V[:, 1]], 1), F


def ellipsoid(c, r, segs=24):
    th = np.linspace(0, np.pi, segs // 2 + 1)[1:-1]
    ph = np.linspace(0, 2 * np.pi, segs, endpoint=False)
    V = [(c[0], c[1], c[2] + r[2])]
    for t in th:
        for p in ph:
            V.append((c[0] + r[0] * np.sin(t) * np.cos(p), c[1] + r[1] * np.sin(t) * np.sin(p), c[2] + r[2] * np.cos(t)))
    V.append((c[0], c[1], c[2] - r[2]))
    F = []
    R = len(ph)
    for j in range(R):
        F.append([0, 1 + (j + 1) % R, 1 + j])
    for i in range(len(th) - 1):
        for j in range(R):
            a, b = 1 + i * R + j, 1 + i * R + (j + 1) % R
            F.append([a, b, b + R, a + R])
    last = len(V) - 1
    base = 1 + (len(th) - 1) * R
    for j in range(R):
        F.append([last, base + j, base + (j + 1) % R])
    return np.array(V), F


def side_uv(V, box):
    """resting side-view coordinates as UVs: box = (x0, z0, w, h)"""
    x0, z0, w, h = box
    return np.stack([(V[:, 0] - x0) / w, (V[:, 2] - z0) / h], 1)


# ------------------------------------------------------------ posing

def spine_bend(V, xs, zc, dphi, pivot):
    """bend a body lying along X: the spine (xs, zc) turns by dphi(x) more than at rest,
    the point at `pivot` stays put; every vertex rides on its spine station"""
    phi0 = np.arctan2(np.gradient(zc), np.gradient(xs))
    phi = phi0 + dphi
    # integrate the new spine from the pivot, outward both ways
    ds = np.hypot(np.diff(xs), np.diff(zc))
    i0 = int(np.argmin(np.abs(xs - pivot)))
    Px, Pz = np.zeros_like(xs), np.zeros_like(xs)
    Px[i0], Pz[i0] = xs[i0], zc[i0]
    for i in range(i0 + 1, len(xs)):
        m = (phi[i] + phi[i - 1]) / 2
        Px[i], Pz[i] = Px[i - 1] + ds[i - 1] * np.cos(m), Pz[i - 1] + ds[i - 1] * np.sin(m)
    for i in range(i0 - 1, -1, -1):
        m = (phi[i] + phi[i + 1]) / 2
        Px[i], Pz[i] = Px[i + 1] - ds[i] * np.cos(m), Pz[i + 1] - ds[i] * np.sin(m)
    x = np.clip(V[:, 0], xs[0], xs[-1])
    # where each vertex sits along the spine and off it, at rest
    zr = np.interp(x, xs, zc)
    p0 = np.interp(x, xs, phi0)
    along = (V[:, 0] - x)                                   # beyond the ends: carried straight on
    off = (V[:, 2] - zr) * np.cos(p0)
    p = np.interp(x, xs, phi)
    nx, nz = -np.sin(p), np.cos(p)
    out = V.copy()
    out[:, 0] = np.interp(x, xs, Px) + along * np.cos(p) + off * nx
    out[:, 2] = np.interp(x, xs, Pz) + along * np.sin(p) + off * nz
    return out


def turn(V, pivot, axis, angle, weight=None):
    """rotate about an axis through pivot; weight (per vertex 0..1) blends the turn"""
    axis = np.asarray(axis, np.float64)
    axis /= np.linalg.norm(axis)
    w = np.ones(len(V)) if weight is None else np.asarray(weight)
    P = V - pivot
    a = w * angle
    c, s = np.cos(a)[:, None], np.sin(a)[:, None]
    kx = np.cross(axis[None, :], P)
    kd = (P @ axis)[:, None] * axis[None, :]
    out = P * c + kx * s + kd * (1 - c)
    return out + pivot


# ------------------------------------------------------------ materials

def skin_material(name, cmap, hmap=None, rough=0.4, coat=0.2, coat_rough=0.2, sss=0.0, sss_scale=1.0, bump=0.4,
                  tmp='/tmp', noise=0.0, noise_size=1.0, metal=0.0, spec=0.5):
    m, nt, out = kit.material(name)
    img = kit.image(cmap, name + '-c', os.path.join(tmp, name + '-c.png'))
    uv = node(nt, 'ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    tex = node(nt, 'ShaderNodeTexImage', image=img, extension='EXTEND', interpolation='Cubic')
    link(nt, uv.outputs['UV'], tex.inputs['Vector'])
    p = kit.principled(nt, rough=rough, coat=coat, coat_rough=coat_rough, sss=sss, sss_scale=sss_scale, metal=metal, spec=spec)
    link(nt, tex.outputs['Color'], p.inputs['Base Color'])
    nrm = None
    if hmap is not None:
        himg = kit.image(hmap, name + '-h', os.path.join(tmp, name + '-h.png'), data=True)
        htex = node(nt, 'ShaderNodeTexImage', image=himg, extension='EXTEND', interpolation='Cubic')
        link(nt, uv.outputs['UV'], htex.inputs['Vector'])
        nrm = kit.bump_from(nt, htex.outputs['Color'], bump, 0.6)
    if noise:
        nrm = kit.bump_from(nt, kit.noise_height(nt, noise_size, 6), noise, noise_size * 0.05, normal=nrm)
    if nrm is not None:
        link(nt, nrm, p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def plain(name, colour, rough=0.4, coat=0.0, emit=0.0, metal=0.0, sss=0.0, spec=0.5):
    m, nt, out = kit.material(name)
    p = kit.principled(nt, base=rgba(colour), rough=rough, coat=coat, metal=metal, sss=sss, spec=spec)
    if emit:
        kit.setin(p, 'Emission Color', rgba(colour))
        kit.setin(p, 'Emission Strength', emit)
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def eye_material(iris='#2a2018'):
    m, nt, out = kit.material('eye')
    p = kit.principled(nt, base=rgba(iris), rough=0.12, coat=1.0, coat_rough=0.02, spec=0.7)
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


class Painter:
    """a side-view colour map and height map over a box of the resting pose (design units, z up)"""

    def __init__(self, box, px=6):
        self.box = box
        x0, z0, w, h = box
        self.k = px
        self.W, self.H = int(math.ceil(w * px)), int(math.ceil(h * px))
        X = x0 + (np.arange(self.W) + 0.5) / px
        Z = z0 + h - (np.arange(self.H) + 0.5) / px            # image rows run top down
        self.X, self.Z = np.meshgrid(X, Z)
        self.img = np.zeros((self.H, self.W, 3), np.float32)
        self.hgt = np.full((self.H, self.W), 0.5, np.float32)
        self.rng = np.random.default_rng(7)

    def fill_gradient(self, top, bot, stops):
        """colours down the body: stops [(t, '#hex')] where t 0 is the back (top(x)) and 1 the belly (bot(x))"""
        t = np.clip((top(self.X) - self.Z) / np.maximum(top(self.X) - bot(self.X), 1e-3), 0, 1)
        ts = [s for s, _ in stops]
        cs = np.array([srgb8(c)[0] for _, c in stops])
        for ch in range(3):
            self.img[..., ch] = np.interp(t, ts, cs[:, ch])
        return t

    def paint(self, mask, colour, alpha=1.0):
        col, a = srgb8(colour) if isinstance(colour, str) else (np.asarray(colour, np.float32), 1.0)
        m = (np.clip(mask, 0, 1) * a * alpha)[..., None]
        self.img = self.img * (1 - m) + col[None, None, :] * m

    def noise(self, scale, amp):
        n = ndi.gaussian_filter(self.rng.standard_normal((self.H, self.W)).astype(np.float32), scale * self.k)
        return n / (n.std() + 1e-6) * amp

    def blob(self, cx, cz, rx, rz, soft=0.5, angle=0.0):
        dx, dz = self.X - cx, self.Z - cz
        ca, sa = math.cos(angle), math.sin(angle)
        d = np.hypot((dx * ca + dz * sa) / rx, (-dx * sa + dz * ca) / rz)
        return smoothstep(1 + soft / 2, 1 - soft / 2, d).astype(np.float32)

    def line(self, pts, width, soft=0.5):
        """distance to a polyline, as a 0..1 stroke `width` wide"""
        P = np.asarray(pts, np.float64)
        d = np.full(self.X.shape, 1e9)
        for (x0, z0), (x1, z1) in zip(P[:-1], P[1:]):
            vx, vz = x1 - x0, z1 - z0
            t = np.clip(((self.X - x0) * vx + (self.Z - z0) * vz) / (vx * vx + vz * vz + 1e-12), 0, 1)
            d = np.minimum(d, np.hypot(self.X - x0 - t * vx, self.Z - z0 - t * vz))
        return smoothstep(width / 2 * (1 + soft), width / 2 * (1 - soft), d).astype(np.float32)

    def rgba8(self):
        img = np.clip(self.img, 0, 255)
        return np.concatenate([img, np.full((self.H, self.W, 1), 255, np.float32)], 2).astype(np.uint8)


# ------------------------------------------------------------ scene, camera, sheet

def scene(fw, fh, samples, water=True):
    if water:
        kit.reset(fw, fh, samples=samples)
        kit.sun('key', (0.12, 0.5, -1.0), 2.7, (1.0, 0.97, 0.92), angle=22)
        kit.sun('fill', (0.0, 1.0, -0.2), 0.75, (0.82, 0.92, 1.0), glossy=False)
        kit.sun('rim', (0.0, -0.8, -0.55), 0.6, (0.78, 0.93, 1.0), angle=12)
        kit.sun('sand', (0.0, 0.25, 1.0), 0.45, (1.0, 0.86, 0.66), glossy=False)
    else:
        kit.reset(fw, fh, samples=samples, ambient=((0.62, 0.74, 0.9), (0.3, 0.34, 0.38)), strength=0.7)
        sky_lights()


def clear_meshes():
    for o in list(bpy.data.objects):
        if o.type == 'MESH':
            bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def sky_lights():
    kit.sun('key', (0.15, 0.35, -1.0), 3.2, (1.0, 0.97, 0.92), angle=8)
    kit.sun('fill', (0.0, 1.0, -0.1), 0.6, (0.85, 0.9, 1.0), glossy=False)
    kit.sun('bounce', (0.0, 0.2, 1.0), 0.7, (0.75, 0.85, 1.0), glossy=False)


def camera(box, elev_deg=8.0):
    """orthographic, looking +Y and down by elev; framing the design box (x0, z0, w, h)"""
    x0, z0, w, h = box
    e = math.radians(elev_deg)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    bpy.context.scene.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = max(w, h)
    cam.data.clip_start = 1
    cam.data.clip_end = 10000
    cx, cz = x0 + w / 2, z0 + h / 2
    D = 3000
    cam.location = (cx, -D * math.cos(e), cz + D * math.sin(e))
    cam.rotation_euler = (math.pi / 2 - e, 0, 0)
    return cam


def sheet(frames_png, out_path, cols=COLS, quality=88, alpha_quality=100):
    ims = [Image.open(p).convert('RGBA') for p in frames_png]
    fw, fh = ims[0].size
    rows = math.ceil(len(ims) / cols)
    sh = Image.new('RGBA', (fw * cols, fh * rows), (0, 0, 0, 0))
    for i, im in enumerate(ims):
        sh.paste(im, ((i % cols) * fw, (i // cols) * fh))
    sh.save(out_path, 'WEBP', quality=quality, method=6, alpha_quality=alpha_quality)
    return fw, fh, rows


# ------------------------------------------------------------ fitting the frames

def fit(frames, box, elev, margin=0.04, k=None, align='center'):
    """scale and shift every frame alike so the whole motion fills the frame box
    (x0, z0, w, h) as the camera sees it, with a margin"""
    e = math.radians(elev)
    allv = np.concatenate([p.v for parts in frames for p in parts])
    sx = allv[:, 0]
    sy = allv[:, 1] * math.sin(e) + allv[:, 2] * math.cos(e)
    x0, z0, w, h = box
    if k is None:
        k = min(w * (1 - 2 * margin) / np.ptp(sx), h * (1 - 2 * margin) / np.ptp(sy))
    assert np.ptp(sx) * k <= w and np.ptp(sy) * k <= h * (1 - margin), ('does not fit', np.ptp(sx) * k, np.ptp(sy) * k)
    mx, my = (sx.min() + sx.max()) / 2, (sy.min() + sy.max()) / 2
    cx, cz = x0 + w / 2, z0 + h / 2
    if align == 'bottom':                       # standing on the frame's foot, wherever the motion reaches
        my, cz = sy.min(), z0 + h * margin
    out = []
    for parts in frames:
        res = []
        for p in parts:
            V = p.v.copy()
            # shift along screen-up by moving z (the camera's up has a cos(e) share of z)
            V[:, 0] = (V[:, 0] - mx) * k + cx
            V[:, 1] = V[:, 1] * k
            V[:, 2] = (V[:, 2] - my / math.cos(e)) * k + cz
            res.append(p.copy_with(V))
        out.append(res)
    return out, k


# ------------------------------------------------------------ whales and dolphins
# Native units: body length 1, snout at x 0, flukes toward x -1, z up. Profiles are
# (s, z) with s the distance back from the snout.

from scipy.interpolate import PchipInterpolator


def curve(pts):
    s, z = np.array(pts, np.float64).T
    f = PchipInterpolator(s, z, extrapolate=True)
    return lambda q: f(np.clip(q, s[0], s[-1]))


STOCK = 0.93          # where the tail stock meets the flukes

CETACEANS = {
    'dolphin': dict(
        size=(210, 95), amp=0.3,
        top=[(0, -0.004), (0.02, 0.004), (0.05, 0.011), (0.062, 0.02), (0.08, 0.048), (0.11, 0.068), (0.16, 0.083),
             (0.25, 0.095), (0.38, 0.098), (0.5, 0.086), (0.6, 0.068), (0.7, 0.047), (0.8, 0.028), (0.88, 0.016), (0.93, 0.011)],
        bot=[(0, -0.004), (0.02, -0.011), (0.05, -0.019), (0.09, -0.033), (0.14, -0.055), (0.22, -0.08), (0.32, -0.096),
             (0.42, -0.098), (0.52, -0.086), (0.62, -0.066), (0.72, -0.044), (0.82, -0.025), (0.88, -0.016), (0.93, -0.011)],
        width=[(0, 0.003), (0.04, 0.016), (0.08, 0.04), (0.15, 0.064), (0.3, 0.08), (0.45, 0.076), (0.6, 0.056),
               (0.72, 0.034), (0.82, 0.017), (0.93, 0.008)],
        dorsal=dict(s0=0.39, s1=0.55, h=0.1, rake=0.075, kind='falcate'),
        flipper=dict(s=0.205, z=-0.05, len=0.14, chord=0.048, angle=36, kind='leaf'),
        flukes=dict(half=0.135, chord=0.095),
        eye=dict(s=0.098, z=-0.004, r=0.0065), gape=0.088, blow=0.15,
        cols=('#3d4a57', '#7d8d9c', '#eceef0'), stops=(0.36, 0.5, 0.6, 0.72)),
    'orca': dict(
        size=(330, 132), amp=0.24,
        top=[(0, -0.008), (0.006, 0.01), (0.02, 0.03), (0.05, 0.054), (0.09, 0.074), (0.14, 0.09), (0.22, 0.106), (0.32, 0.113),
             (0.44, 0.11), (0.55, 0.096), (0.65, 0.076), (0.75, 0.052), (0.84, 0.032), (0.9, 0.021), (0.93, 0.017)],
        bot=[(0, -0.008), (0.006, -0.022), (0.02, -0.04), (0.05, -0.058), (0.1, -0.08), (0.17, -0.1), (0.26, -0.114), (0.36, -0.118),
             (0.46, -0.113), (0.56, -0.098), (0.66, -0.077), (0.76, -0.052), (0.85, -0.031), (0.9, -0.021), (0.93, -0.017)],
        width=[(0, 0.004), (0.04, 0.03), (0.1, 0.065), (0.2, 0.092), (0.35, 0.1), (0.5, 0.092), (0.65, 0.066),
               (0.78, 0.036), (0.87, 0.018), (0.93, 0.01)],
        dorsal=dict(s0=0.33, s1=0.47, h=0.18, rake=0.02, kind='tall'),
        flipper=dict(s=0.2, z=-0.06, len=0.12, chord=0.07, angle=42, kind='paddle'),
        flukes=dict(half=0.14, chord=0.1),
        eye=dict(s=0.11, z=-0.012, r=0.006), gape=0.1, blow=0.17,
        cols=('#101215', '#121418', '#121418'), stops=(0.3, 0.5, 0.7, 0.9)),
    'humpback': dict(
        size=(420, 168), amp=0.2,
        top=[(0, -0.012), (0.04, -0.004), (0.1, 0.008), (0.18, 0.03), (0.26, 0.058), (0.36, 0.076), (0.46, 0.078),
             (0.56, 0.068), (0.66, 0.05), (0.76, 0.032), (0.85, 0.018), (0.93, 0.013)],
        bot=[(0, -0.014), (0.03, -0.04), (0.08, -0.075), (0.15, -0.105), (0.24, -0.12), (0.32, -0.122), (0.42, -0.112),
             (0.52, -0.094), (0.62, -0.072), (0.72, -0.05), (0.82, -0.03), (0.9, -0.017), (0.93, -0.013)],
        width=[(0, 0.01), (0.06, 0.045), (0.15, 0.08), (0.28, 0.1), (0.42, 0.095), (0.56, 0.07), (0.7, 0.042),
               (0.82, 0.02), (0.93, 0.01)],
        dorsal=dict(s0=0.6, s1=0.67, h=0.032, rake=0.02, kind='hump'),
        flipper=dict(s=0.27, z=-0.06, len=0.3, chord=0.06, angle=30, kind='humpback'),
        flukes=dict(half=0.17, chord=0.1, serrated=True),
        eye=dict(s=0.235, z=-0.05, r=0.0055), gape=0.24, blow=0.17,
        cols=('#1c232a', '#2a333c', '#d8dee2'), stops=(0.42, 0.62, 0.74, 0.86)),
    'beluga': dict(
        size=(260, 104), amp=0.26,
        top=[(0, -0.012), (0.015, -0.003), (0.03, 0.02), (0.06, 0.058), (0.1, 0.084), (0.15, 0.092), (0.2, 0.09),
             (0.3, 0.1), (0.42, 0.102), (0.55, 0.088), (0.65, 0.067), (0.75, 0.045), (0.84, 0.026), (0.9, 0.016), (0.93, 0.012)],
        bot=[(0, -0.012), (0.015, -0.024), (0.05, -0.042), (0.1, -0.07), (0.18, -0.094), (0.28, -0.108), (0.38, -0.11),
             (0.48, -0.1), (0.58, -0.082), (0.68, -0.058), (0.78, -0.035), (0.87, -0.019), (0.93, -0.012)],
        width=[(0, 0.004), (0.03, 0.03), (0.08, 0.062), (0.15, 0.07), (0.3, 0.088), (0.45, 0.084), (0.6, 0.062),
               (0.75, 0.034), (0.86, 0.016), (0.93, 0.009)],
        dorsal=None,
        flipper=dict(s=0.18, z=-0.058, len=0.1, chord=0.055, angle=40, kind='paddle'),
        flukes=dict(half=0.13, chord=0.09),
        eye=dict(s=0.085, z=-0.018, r=0.0055), gape=0.06, blow=0.13,
        cols=('#e2e7e6', '#eaeeee', '#f2f4f4'), stops=(0.3, 0.5, 0.7, 0.9)),
    'narwhal': dict(
        size=(280, 112), amp=0.26, tusk=0.42,
        top=[(0, -0.01), (0.02, 0.006), (0.05, 0.036), (0.09, 0.064), (0.14, 0.08), (0.22, 0.088), (0.32, 0.095),
             (0.44, 0.095), (0.56, 0.082), (0.66, 0.062), (0.76, 0.041), (0.85, 0.024), (0.93, 0.012)],
        bot=[(0, -0.01), (0.02, -0.022), (0.05, -0.038), (0.1, -0.062), (0.18, -0.085), (0.28, -0.098), (0.38, -0.1),
             (0.48, -0.092), (0.58, -0.075), (0.68, -0.053), (0.78, -0.032), (0.87, -0.017), (0.93, -0.012)],
        width=[(0, 0.004), (0.03, 0.03), (0.08, 0.058), (0.18, 0.074), (0.32, 0.082), (0.46, 0.078), (0.6, 0.058),
               (0.74, 0.033), (0.86, 0.016), (0.93, 0.009)],
        dorsal=None,
        flipper=dict(s=0.2, z=-0.055, len=0.09, chord=0.045, angle=40, kind='paddle'),
        flukes=dict(half=0.125, chord=0.09, convex=True),
        eye=dict(s=0.09, z=-0.02, r=0.005), gape=0.05, blow=0.14,
        cols=('#38414a', '#7b858e', '#e4e8ea'), stops=(0.25, 0.5, 0.62, 0.8)),
}


class Body:
    """the profiles of one species, sampled"""

    def __init__(self, c):
        self.c = c
        self.top, self.bot, self.wid = curve(c['top']), curve(c['bot']), curve(c['width'])
        self.s = np.linspace(0, STOCK, 160)
        self.xs = -self.s[::-1]                         # tail stock → snout, increasing x
        sr = self.s[::-1]
        t, b = self.top(sr), self.bot(sr)
        self.zc, self.a, self.b = (t + b) / 2, np.maximum((t - b) / 2, 0.002), np.maximum(self.wid(sr), 0.002)

    def zc_at(self, s):
        return (self.top(s) + self.bot(s)) / 2


def _flipper_outline(f, body):
    """the near flipper as an outline in the XZ plane, root on the lower flank"""
    rx, rz = -f['s'], f['z']
    L, C = f['len'], f['chord']
    ang = math.radians(f['angle'])
    d = np.array([-math.cos(ang), -math.sin(ang)])          # back and down
    n = np.array([-d[1], d[0]])                              # toward the leading (upper-front) edge
    if n[1] < 0:
        n = -n
    t = np.linspace(0, 1, 28)
    if f['kind'] == 'humpback':
        lead = C * (0.55 * (1 - t) ** 0.6 + 0.06) * (1 - t ** 6) + 0.008 * np.sin(t * 42) * (t > 0.05) * (1 - t)
        trail = -C * (0.45 * (1 - t) ** 1.1 + 0.03) * (1 - t ** 4)
    elif f['kind'] == 'paddle':
        lead = C * 0.5 * np.sqrt(np.clip(1 - t ** 2.2, 0, 1)) * (0.85 + 0.15 * t)
        trail = -C * 0.5 * np.sqrt(np.clip(1 - t ** 1.8, 0, 1)) * (1 - 0.35 * t)
    else:   # a dolphin's leaf: curved leading edge, near straight trailing edge, rounded tip
        lead = C * (0.5 * (1 - t) ** 0.8 + 0.22 * np.sin(np.pi * t) ** 1.2) * np.sqrt(np.clip(1 - t ** 8, 0, 1))
        trail = -C * 0.5 * (1 - t) ** 1.3 * np.sqrt(np.clip(1 - t ** 6, 0, 1))
    pts = [np.array([rx, rz]) + d * L * ti + n * li for ti, li in zip(t, lead)]
    pts += [np.array([rx, rz]) + d * L * ti + n * li for ti, li in zip(t[::-1], trail[::-1])]
    return np.array(pts)


def _dorsal_outline(f, body):
    s0, s1, h, rake = f['s0'], f['s1'], f['h'], f['rake']
    zb0, zb1 = body.top(s0) - 0.012, body.top(s1) - 0.012
    sm = (s0 + s1) / 2
    tip = np.array([-(sm + rake), body.top(sm) + h])
    if f['kind'] == 'tall':
        lead = kit.bezier((-s0, zb0), (-s0 - 0.005, zb0 + h * 0.5), (tip[0] + 0.012, tip[1] - h * 0.15), tip, 20)
        trail = kit.bezier(tip, (tip[0] + 0.004, tip[1] - h * 0.4), (-s1 + 0.01, zb1 + h * 0.25), (-s1, zb1), 16)
    elif f['kind'] == 'hump':
        lead = kit.bezier((-s0, zb0), (-s0 - 0.02, zb0 + h * 0.6), (tip[0] + 0.01, tip[1]), tip, 12)
        trail = kit.bezier(tip, (tip[0] - 0.006, tip[1] - h * 0.3), (-s1 + 0.01, zb1 + h * 0.3), (-s1, zb1), 10)
    else:
        lead = kit.bezier((-s0, zb0), (-s0 - 0.02, zb0 + h * 0.55), (tip[0] + 0.04, tip[1] - h * 0.05), tip, 22)
        trail = kit.bezier(tip, (tip[0] + 0.03, tip[1] - h * 0.35), (-s1 + 0.005, zb1 + h * 0.35), (-s1, zb1), 18)
    return np.concatenate([lead, trail[1:-1]])


def _fluke_outline(f):
    """(x, span) with x relative to where the flukes join the stock"""
    half, ch = f['half'], f['chord']
    q = np.linspace(0, 1, 26)
    lead = 0.004 - ch * 0.75 * q ** 1.7
    if f.get('convex'):
        lead = 0.004 - ch * 0.5 * q ** 1.2 + ch * 0.12 * np.sin(np.pi * q)
    trail = -ch * (0.86 + 0.14 * np.sin(np.pi * q)) + ch * 0.18 * np.exp(-(q / 0.09) ** 2)
    trail = trail * (1 - 0.25 * q ** 4)
    if f.get('serrated'):
        trail = trail + 0.004 * np.sin(q * 60) * (q > 0.1)
    tipx = (lead[-1] + trail[-1]) / 2
    up = [(lx, qq * half) for lx, qq in zip(lead, q)] + [(tipx - 0.004, half * 1.01)]
    up += [(tx, qq * half) for tx, qq in zip(trail[::-1], q[::-1])]
    down = [(x, -y) for x, y in up[::-1]][1:-1]
    return np.array(up + down)


def cetacean_parts(look, mats):
    """the resting pose (native units) and what the beat needs to bend it"""
    c = CETACEANS[look]
    body = Body(c)
    box = mats['box']
    parts = []
    V, F = tube(np.stack([body.xs, body.zc], 1), body.a, body.b, ring=44)
    parts.append(Part(V, F, mats['skin'], side_uv(V, box), name='body'))
    if c['dorsal']:
        V, F = flat(_dorsal_outline(c['dorsal'], body), thick=0.0055)
        parts.append(Part(V, F, mats['skin'], side_uv(V, box), name='dorsal'))
    f = c['flipper']
    po = _flipper_outline(f, body)
    V, F = flat(po, thick=0.0045 if f['kind'] != 'humpback' else 0.006)
    yb = -float(body.wid(f['s'])) * 0.72
    V[:, 1] += yb
    root = np.array([-f['s'], yb, f['z']])
    # held a little out from the flank, so it catches the light
    V = turn(V, root, (math.cos(math.radians(f['angle'])), 0, math.sin(math.radians(f['angle']))), 0.35)
    parts.append(Part(V, F, mats.get('flipper', mats.get('fin', mats['skin'])), side_uv(V, box), name='flipper'))
    # flukes: a horizontal blade at the stock
    fo = _fluke_outline(c['flukes'])
    fo[:, 0] -= STOCK - 0.012
    V, F = flat(fo, thick=0.004)
    zs = float(body.zc_at(STOCK))
    V = np.stack([V[:, 0], V[:, 2], zs + V[:, 1]], 1)
    uvp = np.stack([V[:, 0], V[:, 1], np.full(len(V), zs + float(body.a[0]) * 0.8)], 1)
    parts.append(Part(V, F, mats.get('fin', mats['skin']), side_uv(uvp, box), name='flukes'))
    e = c['eye']
    ez = float(body.zc_at(e['s'])) + e['z']
    ew = float(body.wid(e['s'])) * math.sqrt(max(0.05, 1 - ((e['z']) / max(float(body.top(e['s']) - body.zc_at(e['s'])), 1e-3)) ** 2))
    V, F = ellipsoid((-e['s'], -ew + e['r'] * 0.3, ez), (e['r'] * 1.15, e['r'] * 0.55, e['r'] * 0.8), segs=20)
    parts.append(Part(V, F, mats['eye'], np.zeros((len(V), 2)), subsurf=1, name='eye'))
    if c.get('tusk'):
        n = 40
        tl = c['tusk']
        tx = np.linspace(-0.01, tl, n)
        tz = float(body.zc_at(0.01)) + 0.004 + np.linspace(0, 0.03, n)
        rad = np.linspace(0.0085, 0.0018, n)
        tv, tf = sweep_geo(np.stack([tx, np.full(n, -0.012), tz], 1), rad, ring=12)
        parts.append(Part(tv, tf, mats['tusk'], np.zeros((len(tv), 2)), subsurf=1, name='tusk'))
    return parts, body


def cetacean_pose(look, rest, body, phase):
    c = CETACEANS[look]
    th = 2 * math.pi * phase
    amp = c['amp']
    s = -body.xs

    def dphi_s(sv):
        w = smoothstep(0.32, STOCK, sv) ** 1.35
        return amp * w * np.sin(th - 2.4 * (sv - 0.32)) - 0.06 * amp * smoothstep(0.3, 0.0, sv) * np.sin(th)
    dphi = dphi_s(s)
    piv = -0.34
    stock_rest = np.array([[-STOCK, 0.0, float(body.zc_at(STOCK))]])
    stock_now = spine_bend(stock_rest, body.xs, body.zc, dphi, piv)[0]
    out = []
    for p in rest:
        V = spine_bend(p.v, body.xs, body.zc, dphi, piv)
        if p.name == 'flukes':
            # the flukes pitch ahead of the stock, as the beat reverses
            V = turn(V, stock_now, (0, 1, 0), -0.55 * amp * math.sin(th - 2.4 * (STOCK - 0.32) + 0.9))
        elif p.name == 'flipper':
            f = c['flipper']
            piv_f = spine_bend(np.array([[-f['s'], 0, f['z']]]), body.xs, body.zc, dphi, piv)[0]
            V = turn(V, piv_f, (0, 1, 0), 0.08 * math.sin(th + 1.3))
        out.append(p.copy_with(V))
    return out


def cetacean_materials(look, tmp):
    c = CETACEANS[look]
    body = Body(c)
    box = (-1.08, -0.36, 1.13 + c.get('tusk', 0), 0.72)
    cmap, hmap = cetacean_maps(look, c, body, box)
    rough = {'dolphin': 0.4, 'orca': 0.36, 'beluga': 0.45, 'narwhal': 0.45, 'humpback': 0.55}[look]
    mats = dict(box=box)
    mats['skin'] = skin_material(look, cmap, hmap, rough=rough, coat=0.07, coat_rough=0.25, sss=0.03, sss_scale=0.01,
                                 bump=0.45, tmp=tmp, noise=0.05, noise_size=0.02, spec=0.38)
    # flippers and flukes are the colour of the back on top
    fin = {'dolphin': '#46525e', 'orca': '#111316', 'beluga': '#e3e9e9', 'narwhal': '#4c565f'}.get(look)
    if fin:
        mats['fin'] = plain('fin', fin, rough=rough, coat=0.05, spec=0.38)
    mats['eye'] = eye_material('#0e0c0b')
    if look == 'humpback':
        mats['flipper'] = flipper_material('#d9dfe2', '#2a333c', tmp)
    if look == 'narwhal':
        mats['tusk'] = tusk_material(tmp)
    return mats


def flipper_material(col, edge, tmp):
    """a humpback's long flipper: white, dark along the leading edge, rough with barnacle scars"""
    m, nt, out = kit.material('flipper')
    nz = kit.noise_height(nt, 0.01, 6)
    p = kit.principled(nt, base=rgba(col), rough=0.55, coat=0.1)
    link(nt, kit.bump_from(nt, nz, 0.35, 0.004), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def cetacean_maps(look, c, body, box):
    P = Painter(box, px=1500)
    X, Z = P.X, P.Z
    S = np.clip(-X, 0, STOCK)
    T, B = body.top(S), body.bot(S)
    zc = (T + B) / 2
    back, flank, belly = c['cols']
    s1, s2, s3, s4 = c['stops']
    t = P.fill_gradient(lambda x: body.top(np.clip(-x, 0, STOCK)), lambda x: body.bot(np.clip(-x, 0, STOCK)),
                        [(0, back), (s1, back), (s2, flank), (s3, flank), (s4, belly), (1, belly)])
    on = ((Z <= T + 0.02) & (Z >= B - 0.02)).astype(np.float32)
    ex, ez = -c['eye']['s'], float(body.zc_at(c['eye']['s'])) + c['eye']['z']
    if look == 'dolphin':
        # the dark cape along the back dips toward the flank under the fin
        cape = smoothstep(0.34 + 0.16 * np.exp(-((S - 0.47) / 0.11) ** 2), 0.22, t) * smoothstep(0.07, 0.16, S) * smoothstep(0.8, 0.62, S)
        P.paint(cape, '#2c3844', 0.7)
        P.paint(P.blob(-0.3, float(body.zc_at(0.3)) - 0.005, 0.12, 0.03, soft=0.9, angle=0.35), '#a3b0bb', 0.35)
        P.paint(P.line([(ex, ez - 0.004), (-0.15, ez - 0.03), (-0.2, float(body.zc_at(0.2)) - 0.045)], 0.012, 0.9), '#4a5866', 0.45)
        P.paint(smoothstep(0.62, 0.95, t) * smoothstep(0.2, 0.5, S), '#efe4e4', 0.35)
        jaw = (S < 0.09) * smoothstep(0.45, 0.62, t)
        P.paint(jaw, '#e2e5e7', 0.8)
    elif look == 'orca':
        white = '#f1f3f4'
        P.paint(P.blob(ex - 0.045, ez + 0.03, 0.05, 0.016, soft=0.35, angle=0.18), white)
        belly_up = 0.62 - 0.22 * np.exp(-((S - 0.6) / 0.07) ** 2) * smoothstep(0.45, 0.55, S)
        P.paint(smoothstep(belly_up, belly_up + 0.03, t) * smoothstep(0.05, 0.12, S) * smoothstep(0.82, 0.72, S), white)
        P.paint(smoothstep(0.52, 0.56, t) * (S < 0.13), white)
        P.paint(P.blob(-0.5, float(body.top(0.5)) - 0.01, 0.07, 0.035, soft=0.9), '#8a9198', 0.7)
    elif look == 'humpback':
        # pleats under the throat, knobs on the head, white mottling below
        pleat = (S < 0.48) * smoothstep(0.6, 0.72, t) * smoothstep(0.48, 0.4, S)
        groove = 0.5 + 0.5 * np.sin((Z - B) * 2 * np.pi / 0.012)
        P.paint(pleat, '#d3d9dd')
        P.paint(pleat * (1 - groove), '#7d8790', 0.6)
        P.hgt -= 0.35 * pleat * (1 - groove)
        for i in range(26):
            ks = 0.012 + 0.012 * i + P.rng.random() * 0.004
            if ks > 0.22:
                break
            for kz in (float(body.top(ks)) - 0.006, float(body.bot(ks)) + 0.012 + 0.01 * P.rng.random()):
                k = P.blob(-ks, kz, 0.0055, 0.0055, soft=0.8)
                P.paint(k, '#3b4650', 0.8)
                P.hgt += 0.5 * k
        mott = np.clip(P.noise(0.02, 1.0) - 0.3, 0, 1) * smoothstep(0.55, 0.8, t)
        P.paint(mott, '#eef1f3', 0.7)
        for i in range(30):
            bs = 0.02 + 0.2 * P.rng.random()
            bz = float(body.bot(bs)) + 0.02 + 0.03 * P.rng.random()
            P.paint(P.blob(-bs, bz, 0.005, 0.004, soft=0.6), '#c9c4b8', 0.85)
    elif look == 'beluga':
        P.paint(smoothstep(0.45, 0.0, t), '#dcdfd8', 0.5)
        for i in range(5):
            fs = 0.16 + 0.018 * i
            P.hgt -= 0.18 * P.line([(-fs, float(body.top(fs)) - 0.01), (-fs - 0.01, float(body.zc_at(fs))), (-fs, float(body.bot(fs)) + 0.02)], 0.004, 0.9)
    elif look == 'narwhal':
        for i in range(700):
            ss = P.rng.random() * STOCK
            tt = P.rng.random() ** 0.8
            zz = float(body.top(ss)) - tt * float(body.top(ss) - body.bot(ss))
            r = 0.004 + 0.007 * P.rng.random()
            P.paint(P.blob(-ss, zz, r * 1.5, r, soft=0.7, angle=0.2 * P.rng.standard_normal()), '#2e363e', 0.75 * (1 - tt) ** 1.5 + 0.1)
        P.paint(smoothstep(0.1, 0.0, S) * smoothstep(0.7, 0.3, t), '#2a3239', 0.6)
    # mouth, eye socket, blowhole, skin
    g = c['gape']
    gz0 = float(body.zc_at(0.0)) - 0.002
    gz1 = float(body.zc_at(g)) + (0.004 if look == 'dolphin' else -0.004)
    pts = [(-q, gz0 + (gz1 - gz0) * (q / g) ** 1.2 - (0.004 if look == 'humpback' else 0.0) * math.sin(math.pi * q / g)) for q in np.linspace(0, g, 18)]
    if look == 'humpback':
        pts = [(-q, float(body.top(q)) - 0.018 - 0.03 * (q / g) ** 1.5) for q in np.linspace(0.005, g, 30)]
    stroke = P.line(pts, 0.004 if look != 'humpback' else 0.005, 0.8)
    P.paint(stroke, '#16191c', 0.75 if look != 'orca' else 0.0)
    P.hgt -= 0.45 * stroke
    P.paint(P.blob(ex, ez, 0.016, 0.011, soft=0.9), '#1d2228', 0.35 if look not in ('orca', 'humpback') else 0.0)
    bh = c['blow']
    P.paint(P.blob(-bh, float(body.top(bh)) - 0.002, 0.008, 0.0035, soft=0.6), '#111417', 0.7)
    P.hgt -= 0.3 * P.blob(-bh, float(body.top(bh)) - 0.002, 0.008, 0.0035, soft=0.6)
    if look in ('dolphin', 'orca'):
        for i in range(9):
            rs, rz = 0.3 + 0.35 * P.rng.random(), float(body.zc_at(0.4)) + 0.04 * P.rng.standard_normal()
            ang = 0.3 * P.rng.standard_normal()
            for j in range(3):
                off = j * 0.004
                P.paint(P.line([(-rs, rz + off), (-rs - 0.05 * math.cos(ang), rz + off + 0.05 * math.sin(ang))], 0.0015, 0.9),
                        '#c6ced4' if look == 'dolphin' else '#40464d', 0.18)
    P.hgt += P.noise(0.004, 0.025) + P.noise(0.03, 0.05)
    P.img *= (1 + P.noise(0.05, 0.03))[..., None]
    return P.rgba8(), np.clip(P.hgt, 0, 1)


def sweep_geo(pts, radii, ring=12):
    P = np.asarray(pts, np.float64)
    R = np.asarray(radii, np.float64)
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    ref = np.array([0, 1.0, 0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0])
    N = np.cross(T[0], ref)
    N /= np.linalg.norm(N)
    V, F = [], []
    th = np.linspace(0, 2 * np.pi, ring, endpoint=False)
    for i in range(len(P)):
        if i:
            N = N - np.dot(N, T[i]) * T[i]
            N /= np.linalg.norm(N) + 1e-12
        Bn = np.cross(T[i], N)
        for t in th:
            V.append(P[i] + R[i] * (np.cos(t) * N + np.sin(t) * Bn))
    n = len(P)
    for i in range(n - 1):
        for j in range(ring):
            k = (j + 1) % ring
            F.append([i * ring + j, i * ring + k, (i + 1) * ring + k, (i + 1) * ring + j])
    for end, flip in ((0, True), (n - 1, False)):
        V.append(P[end])
        c = len(V) - 1
        for j in range(ring):
            f = [c, end * ring + j, end * ring + (j + 1) % ring]
            F.append(f[::-1] if flip else f)
    return np.array(V), F


def tusk_material(tmp):
    """ivory twisted into a left-hand spiral"""
    m, nt, out = kit.material('tusk')
    u, v = kit.uv_xy(nt, 'UVMap')
    geo = node(nt, 'ShaderNodeNewGeometry')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, geo.outputs['Position'], sep.inputs[0])
    w = kit.op(nt, 'SINE', kit.op(nt, 'ADD', kit.op(nt, 'MULTIPLY', sep.outputs['X'], 2.2), kit.op(nt, 'MULTIPLY', sep.outputs['Z'], 6.0)))
    col = kit.mix_rgb(nt, kit.maprange(nt, w, -1, 1), rgba('#d9cdb0'), rgba('#f3ead6'))[4]
    p = kit.principled(nt, rough=0.35, coat=0.4)
    link(nt, col, p.inputs['Base Color'])
    link(nt, kit.bump_from(nt, w, 0.4, 0.2), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


# ------------------------------------------------------------ textures that stay on moving parts

def rest_uvs(V):
    """a part's resting coordinates, carried by its UVs (UVMap = x, y; edge = z)"""
    return V[:, :2].copy(), np.stack([V[:, 2], np.zeros(len(V))], 1)


def rest_vector(nt):
    x, y = kit.uv_xy(nt, 'UVMap')
    z, _ = kit.uv_xy(nt, 'edge')
    c = node(nt, 'ShaderNodeCombineXYZ')
    link(nt, x, c.inputs[0])
    link(nt, y, c.inputs[1])
    link(nt, z, c.inputs[2])
    return c.outputs[0]


def scaly_material(name, cell, cell2, seam, size, rough=0.55, bump=0.6, under=None, coat=0.12):
    """reptile skin: polygonal scales in two tones with pale skin in the seams; under =
    (colour, z0, z1) turns the skin paler below z1 and wholly so below z0"""
    m, nt, out = kit.material(name)
    v = rest_vector(nt)
    mp = node(nt, 'ShaderNodeMapping')
    link(nt, v, mp.inputs['Vector'])
    mp.inputs['Scale'].default_value = (1 / size, 1 / size, 1 / size)
    ve = node(nt, 'ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE')
    link(nt, mp.outputs[0], ve.inputs['Vector'])
    vc = node(nt, 'ShaderNodeTexVoronoi', feature='F1')
    link(nt, mp.outputs[0], vc.inputs['Vector'])
    for vn in (ve, vc):
        vn.inputs['Scale'].default_value = 1.0
        vn.inputs['Randomness'].default_value = 0.85
    sc = node(nt, 'ShaderNodeSeparateColor')
    link(nt, vc.outputs['Color'], sc.inputs['Color'])
    inside = kit.maprange(nt, ve.outputs['Distance'], 0.012, 0.055, smooth=True)
    col = kit.mix_rgb(nt, sc.outputs['Red'], rgba(cell), rgba(cell2))[4]
    col = kit.mix_rgb(nt, inside, rgba(seam), col)[4]
    if under:
        uc, z0, z1 = under
        sz = node(nt, 'ShaderNodeSeparateXYZ')
        link(nt, v, sz.inputs[0])
        col = kit.mix_rgb(nt, kit.maprange(nt, sz.outputs['Z'], z1, z0, smooth=True), col, rgba(uc))[4]
    p = kit.principled(nt, rough=rough, coat=coat, coat_rough=0.3, spec=0.4)
    link(nt, col, p.inputs['Base Color'])
    link(nt, kit.bump_from(nt, kit.op(nt, 'POWER', inside, 0.5), bump, size * 0.3), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def image_material(name, cmap, hmap, tmp, rough=0.45, coat=0.1, bump=0.4, under=None, spec=0.4, sss=0.0):
    """colours from a painted map on the UVs; under = colour shown where the 'edge' layer's
    first coordinate is 0 (the underside of a slab)"""
    m, nt, out = kit.material(name)
    uv = node(nt, 'ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    tex = node(nt, 'ShaderNodeTexImage', image=kit.image(cmap, name + '-c', os.path.join(tmp, name + '-c.png')),
               extension='EXTEND', interpolation='Cubic')
    link(nt, uv.outputs['UV'], tex.inputs['Vector'])
    col = tex.outputs['Color']
    if under is not None:
        side, _ = kit.uv_xy(nt, 'edge')
        col = kit.mix_rgb(nt, kit.maprange(nt, side, 0.35, 0.65), rgba(under), col)[4]
    p = kit.principled(nt, rough=rough, coat=coat, coat_rough=0.25, spec=spec, sss=sss, sss_scale=0.01)
    link(nt, col, p.inputs['Base Color'])
    if hmap is not None:
        ht = node(nt, 'ShaderNodeTexImage', image=kit.image(hmap, name + '-h', os.path.join(tmp, name + '-h.png'), data=True),
                  extension='EXTEND', interpolation='Cubic')
        link(nt, uv.outputs['UV'], ht.inputs['Vector'])
        link(nt, kit.bump_from(nt, ht.outputs['Color'], bump, 0.004), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def top_uv(V, box):
    x0, y0, w, h = box
    return np.stack([(V[:, 0] - x0) / w, (V[:, 1] - y0) / h], 1)


def mirror_y(V, F):
    W = V.copy()
    W[:, 1] *= -1
    return W, [f[::-1] for f in F]


# ------------------------------------------------------------ a green sea turtle
# Native units: length 1 from the snout (x 0) back to the shell's end; y away from us; z up.

T_SHELL = (-0.74, -0.13)


def _shell_profile(x):
    sx = np.clip((x - T_SHELL[0]) / (T_SHELL[1] - T_SHELL[0]), 0, 1)
    b = 0.25 * np.sin(np.pi * sx ** 1.3) ** 0.5
    k = np.sin(np.pi * sx ** 1.15) ** 0.6
    return b, 0.105 * k, 0.045 * k


def turtle_materials(look, tmp):
    box = (-0.8, -0.3, 0.74, 0.6)
    P = Painter(box, px=1400)
    X, Y = P.X, P.Z                                  # the painter's second axis is y here
    b, _, _ = _shell_profile(X)
    s = (X - T_SHELL[0]) / (T_SHELL[1] - T_SHELL[0])
    u = Y / np.maximum(b, 1e-3)
    seeds = [(q, 0.0) for q in (0.12, 0.3, 0.5, 0.68, 0.86)]
    seeds += [(q, sg * 0.55) for q in (0.2, 0.42, 0.62, 0.8) for sg in (-1, 1)]
    seeds += [(q, sg * 0.94) for q in np.linspace(0.04, 0.96, 12) for sg in (-1, 1)]
    seeds += [(0.995, 0.0), (0.0, -0.12), (0.0, 0.12)]
    d = []
    for qs, qu in seeds:
        ds = (s - qs) * (T_SHELL[1] - T_SHELL[0])
        du = (u - qu) * np.maximum(b, 0.02)
        d.append(np.hypot(ds, du))
    d = np.stack(d)
    order = np.argsort(d, axis=0)
    d1 = np.take_along_axis(d, order[:1], 0)[0]
    d2 = np.take_along_axis(d, order[1:2], 0)[0]
    cell = order[0]
    gap = d2 - d1
    rng = np.random.default_rng(3)
    tint = rng.uniform(-0.1, 0.1, len(seeds))[cell]
    P.img[:] = np.array(srgb8('#5c4527')[0])[None, None, :] * (1 + tint)[..., None]
    # streaks radiating from each scute's centre, strongest toward its edges
    cx = np.array([q for q, _ in seeds])[cell]
    cu = np.array([q for _, q in seeds])[cell]
    ang = np.arctan2((u - cu) * np.maximum(b, 0.02), (s - cx) * 0.61)
    streak = 0.5 + 0.5 * np.sin(ang * 9 + 3 * P.noise(0.01, 1.0))
    reach = np.clip(d1 / 0.06, 0, 1)
    P.paint(streak * reach, '#a07c3e', 0.55)
    P.paint((1 - streak) * reach, '#3a2a16', 0.45)
    P.paint(np.clip(P.noise(0.03, 1.0) - 0.6, 0, 1), '#4f5a2c', 0.5)
    seam = smoothstep(0.006, 0.0015, gap)
    P.paint(seam, '#2a1f10', 0.9)
    P.hgt = 0.5 + 0.25 * np.clip(gap / 0.05, 0, 1) - 0.35 * seam + 0.04 * np.sin(d1 * 260)
    mats = dict(box=box)
    mats['shell'] = image_material('shell', P.rgba8(), np.clip(P.hgt, 0, 1), tmp, rough=0.42, coat=0.15, bump=0.5,
                                   under='#d8c48b')
    mats['skin'] = scaly_material('skin', '#4a3720', '#5e4628', '#cdb987', 0.02, rough=0.6)
    mats['head'] = scaly_material('head', '#4f3a1f', '#6a4f2b', '#d8c690', 0.017, rough=0.5,
                                  under=('#d9c792', -0.034, -0.016))
    mats['eye'] = eye_material('#140f0b')
    return mats


def turtle_parts(look, mats):
    parts = []
    xs = np.linspace(T_SHELL[0], T_SHELL[1], 90)
    b, at, ab = _shell_profile(xs)
    V, F = tube(np.stack([xs, np.zeros_like(xs)], 1), np.maximum(at, 1e-3), np.maximum(b, 1e-3), ring=56,
                a_bot=np.maximum(ab, 1e-3), exp=2.3)
    side = (V[:, 2] >= -1e-6).astype(np.float64)
    parts.append(Part(V, F, mats['shell'], top_uv(V, mats['box']), name='shell', uv2=np.stack([side, side], 1)))
    # head and neck
    q = np.linspace(0, 1, 60)
    hx = -0.2 + 0.2 * q
    ha = curve([(0, 0.036), (0.35, 0.037), (0.55, 0.045), (0.75, 0.044), (0.9, 0.032), (0.97, 0.019), (1.0, 0.006)])(q)
    hz = -0.028 + 0.016 * smoothstep(0.2, 0.7, q) - 0.006 * smoothstep(0.85, 1.0, q)
    V, F = tube(np.stack([hx, hz], 1), ha, ha * 0.94, ring=32)
    u1, u2 = rest_uvs(V)
    parts.append(Part(V, F, mats['head'], u1, name='head', uv2=u2))
    V, F = ellipsoid((-0.05, -0.039, -0.003), (0.012, 0.007, 0.0105), segs=18)
    parts.append(Part(V, F, mats['eye'], np.zeros((len(V), 2)), subsurf=1, name='eye'))
    # flippers: long front paddles, small rear ones (near side, then far side)
    front = kit.catmull([(0.035, 0.0), (0.06, -0.06), (0.055, -0.15), (0.02, -0.26), (-0.05, -0.36), (-0.13, -0.42),
                         (-0.115, -0.395), (-0.08, -0.33), (-0.06, -0.24), (-0.055, -0.14), (-0.06, -0.06), (-0.045, 0.0)], 5)
    rear = kit.catmull([(0.02, 0.0), (0.01, -0.05), (-0.04, -0.085), (-0.09, -0.075), (-0.1, -0.04), (-0.06, 0.0)], 5)
    for nm, outline, piv, thick in (('front', front, (-0.25, -0.17, -0.025), 0.014), ('rear', rear, (-0.66, -0.09, -0.03), 0.009)):
        V, F, _ = slab(outline, lambda x, y, e, t=thick: t * e ** 0.6, lambda x, y, e, t=thick: -0.6 * t * e ** 0.6)
        V = V + np.array(piv)
        for sd in ('near', 'far'):
            W, G = (V, F) if sd == 'near' else mirror_y(V, F)
            u1, u2 = rest_uvs(W)
            parts.append(Part(W, G, mats['skin'], u1, name=f'{nm}-{sd}', uv2=u2))
    return parts, None


def turtle_pose(look, rest, info, phase):
    ph = 2 * math.pi * phase
    th = 0.72 * math.sin(ph)                      # the stroke: down while sin rises
    ps = -0.3 * math.sin(ph) + 0.1 * math.cos(ph)  # up and forward, down and back
    out = []
    for p in rest:
        V = p.v
        if p.name.startswith('front') or p.name.startswith('rear'):
            near = p.name.endswith('near')
            piv = np.array([-0.25, -0.17, -0.025]) if p.name.startswith('front') else np.array([-0.66, -0.09, -0.03])
            if not near:
                piv[1] *= -1
            sg = 1 if near else -1
            if p.name.startswith('front'):
                V = turn(V, piv, (0, 0, 1), sg * ps)
                V = turn(V, piv, (1, 0, 0), sg * th)
            else:
                V = turn(V, piv, (1, 0, 0), sg * 0.22 * math.sin(ph + math.pi))
                V = turn(V, piv, (0, 0, 1), sg * 0.12 * math.cos(ph))
        elif p.name in ('head', 'eye'):
            V = turn(V, np.array([-0.2, 0, -0.028]), (0, 1, 0), 0.05 * math.sin(ph + 0.6))
        V = V + np.array([0, 0, 0.014 * math.sin(ph - 0.6)])
        out.append(p.copy_with(V))
    return out


# ------------------------------------------------------------ rays
# Native units: the wingspan is 1 (y -0.5..0.5); the head at x 0, the body toward -x.

RAYS = {
    'manta': dict(size=(230, 125), elev=38, amp=0.17, k=5.0, tail=0.3,
                  half=[(0.0, 0.0), (0.0, 0.055), (-0.012, 0.08), (-0.05, 0.18), (-0.11, 0.3), (-0.18, 0.42), (-0.245, 0.5),
                        (-0.262, 0.485), (-0.275, 0.4), (-0.293, 0.28), (-0.33, 0.165), (-0.38, 0.09), (-0.42, 0.05), (-0.45, 0.0)],
                  body=0.075, wing=0.01),
    'eagle': dict(size=(170, 92), elev=38, amp=0.15, k=5.5, tail=0.75,
                  half=[(0.07, 0.0), (0.065, 0.018), (0.04, 0.036), (0.0, 0.046), (-0.025, 0.055), (-0.065, 0.15), (-0.135, 0.3),
                        (-0.2, 0.42), (-0.26, 0.5), (-0.275, 0.475), (-0.285, 0.36), (-0.305, 0.22), (-0.34, 0.12), (-0.38, 0.06),
                        (-0.4, 0.0)],
                  body=0.06, wing=0.008),
    'sting': dict(size=(150, 81), elev=34, amp=0.03, k=9.0, tail=0.42,
                  half=[(0.0, 0.0), (-0.004, 0.08), (-0.03, 0.19), (-0.09, 0.29), (-0.18, 0.34), (-0.3, 0.33), (-0.42, 0.27),
                        (-0.52, 0.17), (-0.575, 0.08), (-0.59, 0.0)],
                  body=0.07, wing=0.012),
}


def _ray_outline(r):
    h = [np.array(p) for p in r['half']]
    pts = h + [np.array([x, -y]) for x, y in h[::-1][1:-1]]
    return kit.catmull(pts, 5)


def ray_materials(look, tmp):
    r = RAYS[look]
    outline = _ray_outline(r)
    lo, hi = outline.min(0) - 0.02, outline.max(0) + 0.02
    box = (lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1])
    P = Painter(box, px=1100)
    X, Y = P.X, P.Z
    ins = kit.inside(outline, np.stack([X.ravel(), Y.ravel()], 1)).reshape(X.shape)
    rng = P.rng
    if look == 'manta':
        P.img[:] = srgb8('#15181c')[0]
        for sg in (-1, 1):
            # the white shoulder patches of a reef manta, a T split by the dark back
            pts = [(-0.035, sg * 0.07), (-0.08, sg * 0.125), (-0.13, sg * 0.185), (-0.175, sg * 0.235)]
            P.paint(P.line(pts, 0.1, 1.0), '#7d878e', 0.5)
            P.paint(P.line(pts, 0.07, 1.0), '#c3cacf', 0.7)
        P.paint(smoothstep(0.25, 0.48, np.abs(Y)), '#23282e', 0.6)
        P.paint(np.clip(P.noise(0.01, 1.0) - 1.2, 0, 1), '#3a4048', 0.6)
        P.paint(smoothstep(-0.03, 0.0, X) * (np.abs(Y) < 0.06), '#2c3238', 0.6)
    elif look == 'eagle':
        P.img[:] = srgb8('#1c2633')[0]
        for i in range(260):
            x0 = rng.uniform(lo[0], hi[0])
            y0 = rng.uniform(lo[1], hi[1])
            rr = rng.uniform(0.0045, 0.01)
            if rng.random() < 0.22:
                P.paint(P.blob(x0, y0, rr * 1.5, rr * 1.5, soft=0.3), '#e9edf0')
                P.paint(P.blob(x0, y0, rr * 0.8, rr * 0.8, soft=0.3), '#1c2633')
            else:
                P.paint(P.blob(x0, y0, rr, rr, soft=0.35), '#eef1f3')
        P.paint(smoothstep(0.0, 0.06, X), '#263241', 0.5)
    else:
        P.img[:] = srgb8('#a98d55')[0]
        P.paint(np.clip(P.noise(0.02, 1.0), 0, 1), '#8c7244', 0.5)
        for i in range(70):
            x0 = rng.uniform(-0.58, -0.02)
            y0 = rng.uniform(-0.33, 0.33)
            rr = rng.uniform(0.008, 0.02) * (1.3 - abs(y0) * 1.5)
            P.paint(P.blob(x0, y0, rr, rr, soft=0.35), '#2f8fe6', 0.95)
            P.paint(P.blob(x0 + rr * 0.25, y0 + rr * 0.25, rr * 0.4, rr * 0.4, soft=0.8), '#9fd3ff', 0.4)
        for sg in (-1, 1):
            P.paint(P.line([(-0.6, sg * 0.012), (-1.1, sg * 0.006)], 0.008, 0.6), '#2f8fe6', 0.9)
    P.hgt += P.noise(0.004, 0.05)
    mats = dict(box=box, outline=outline)
    under = {'manta': '#e9ecee', 'eagle': '#eef0f0', 'sting': '#e6dccb'}[look]
    mats['skin'] = image_material(look, P.rgba8(), np.clip(P.hgt, 0, 1), tmp, rough=0.55 if look == 'manta' else 0.45,
                                  coat=0.05 if look == 'manta' else 0.12, bump=0.3, under=under)
    mats['tail'] = plain('tail', {'manta': '#121417', 'eagle': '#1a222d', 'sting': '#9a7f4c'}[look], rough=0.45)
    mats['eye'] = eye_material('#0c0b0a')
    return mats


def ray_parts(look, mats):
    r = RAYS[look]
    outline = mats['outline']
    xr = outline[:, 0].max()
    xb = outline[:, 0].min()

    def top(x, y, e):
        hump = smoothstep(xr + 0.01, xr - 0.08, x) * smoothstep(xb, xb + 0.2, x)
        if look == 'eagle':
            hump = np.maximum(hump, 0.8 * smoothstep(xr + 0.005, xr - 0.03, x))
        bod = r['body'] * np.exp(-(y / (0.1 if look != 'sting' else 0.2)) ** 2) * hump
        return (bod + r['wing'] * (1 - np.abs(y) / 0.62)) * e ** 0.35
    V, F, xye = slab(outline, top, lambda x, y, e: -0.55 * top(x, y, e), step=0.012)
    n = len(V) // 2
    side = np.concatenate([np.ones(n), np.zeros(n)])
    parts = [Part(V, F, mats['skin'], top_uv(V, mats['box']), name='disc', uv2=np.stack([side, side], 1))]
    tl = r['tail']
    m = 30
    tx = np.linspace(xb + 0.02, xb - tl, m)
    rad = np.linspace(0.012 if look != 'sting' else 0.034, 0.0015 if look != 'sting' else 0.004, m)
    tz = np.linspace(0.005, 0.0, m)
    V, F = sweep_geo(np.stack([tx, np.zeros(m), tz], 1), rad, ring=10)
    parts.append(Part(V, F, mats['tail'], np.zeros((len(V), 2)), name='tail'))
    if look == 'manta':
        for sg in (-1, 1):
            V, F = flat([(-0.02, -0.012), (0.05, -0.014), (0.085, -0.004), (0.07, 0.01), (0.02, 0.016), (-0.02, 0.012)], thick=0.004)
            V[:, 1] += sg * 0.062
            parts.append(Part(V, F, mats['tail'], np.zeros((len(V), 2)), name='horn'))
    ex = {'manta': (-0.012, 0.068, 0.006), 'eagle': (0.025, 0.04, 0.02), 'sting': (-0.07, 0.05, 0.05)}[look]
    for sg in (-1, 1):
        V, F = ellipsoid((ex[0], sg * ex[1], ex[2]), (0.009, 0.007, 0.008), segs=16)
        parts.append(Part(V, F, mats['eye'], np.zeros((len(V), 2)), subsurf=1, name='eye'))
    return parts, None


def ray_pose(look, rest, info, phase):
    r = RAYS[look]
    ph = 2 * math.pi * phase
    out = []
    for p in rest:
        V = p.v.copy()
        if look == 'sting':
            rr = np.hypot((V[:, 0] + 0.3) / 0.3, V[:, 1] / 0.34)
            w = smoothstep(0.55, 1.0, rr)
            V[:, 2] += r['amp'] * w * np.sin(ph - r['k'] * (-V[:, 0]))
        else:
            w = smoothstep(0.07, 0.5, np.abs(V[:, 1])) ** 1.3
            V[:, 2] += r['amp'] * w * np.sin(ph - r['k'] * (-V[:, 0]))
            V[:, 1] *= 1 - 0.1 * w * np.sin(ph - r['k'] * (-V[:, 0])) ** 2
        if p.name == 'tail':
            t = np.clip((V[:, 0] - V[:, 0].max()) / -r['tail'], 0, 1)
            V[:, 2] += 0.03 * t ** 1.5 * np.sin(ph * (2 if look == 'sting' else 1) - 3 * t)
            V[:, 1] += 0.02 * t ** 1.5 * np.sin(ph - 2 * t)
        V[:, 2] += (0.01 if look != 'sting' else 0.0) * math.sin(ph + 1.2)
        out.append(p.copy_with(V))
    return out


# ------------------------------------------------------------ the catalogue and the bake

ANIMALS = {look: dict(size=c['size'], frames=12, water=True, elev=15,
                      materials=cetacean_materials, rest=cetacean_parts, pose=cetacean_pose) for look, c in CETACEANS.items()}
ANIMALS['turtle'] = dict(size=(150, 92), frames=12, water=True, elev=24,
                         materials=turtle_materials, rest=turtle_parts, pose=turtle_pose)
for _look, _r in RAYS.items():
    ANIMALS[_look] = dict(size=_r['size'], frames=12, water=True, elev=_r['elev'],
                          materials=ray_materials, rest=ray_parts, pose=ray_pose)


def bake(look, out_dir, tmp, samples):
    spec = ANIMALS[look]
    sw, sh = spec['size']
    fw, fh = int(round(sw * PX)), int(round(sh * PX))
    n = int(os.environ.get('CRIT_FRAMES', spec['frames']))
    pick = [int(v) for v in os.environ['CRIT_PICK'].split(',')] if os.environ.get('CRIT_PICK') else list(range(n))
    n = len(pick)
    scene(fw, fh, samples, water=spec['water'])
    mats = spec['materials'](look, tmp)
    rest, info = spec['rest'](look, mats)
    frames = [spec['pose'](look, rest, info, i / spec['frames']) for i in pick]
    box = (-sw / 2, -sh / 2, sw, sh)
    frames, k = fit(frames, box, spec['elev'], k=spec.get('k'), align=spec.get('align', 'center'))
    camera(box, spec['elev'])
    pngs = []
    import time
    for i, parts in enumerate(frames):
        t0 = time.time()
        clear_meshes()
        for p in parts:
            p.make(k)
        t1 = time.time()
        pngs.append(kit.render(os.path.join(tmp, f'{look}-{i:02d}.png')))
        print(f'frame {i}: build {t1 - t0:.1f}s render {time.time() - t1:.1f}s', flush=True)
    dst = os.path.join(out_dir, look + '.webp')
    w, h, rows = sheet(pngs, dst, quality=spec.get('quality', 88), alpha_quality=spec.get('alpha_quality', 100))
    print('critter', look, n, 'frames', w, 'x', h, os.path.getsize(dst) // 1024, 'KB', flush=True)
    return dict(frames=n, cols=COLS, rows=rows, w=w, h=h)


if __name__ == '__main__':
    import critters as C              # the library as a module, so the other files fill one catalogue
    import polar                      # noqa: F401
    import aves                       # noqa: F401
    import reef3d                     # noqa: F401
    ANIMALS, bake = C.ANIMALS, C.bake
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    out = os.environ.get('CRIT_OUT', os.path.join(REPO, 'src', 'assets', 'critters'))
    tmp = os.environ.get('CRIT_TMP', '/tmp/critbake')
    samples = int(os.environ.get('CRIT_SAMPLES', 48))
    os.makedirs(out, exist_ok=True)
    os.makedirs(tmp, exist_ok=True)
    man_path = os.path.join(out, 'manifest.json')
    manifest = json.load(open(man_path)) if os.path.exists(man_path) else {}
    for look in (argv or list(ANIMALS)):
        manifest[look] = bake(look, out, tmp, samples)
        json.dump(manifest, open(man_path, 'w'), indent=1, sort_keys=True)

"""
The reef's smaller animals for critters.py, modelled in 3D and posed frame by frame, and
the seabed things Reef.ts draws. Each registers in critters.ANIMALS; the frames run along
what the page drives (Critters.ts sheetFrame, Reef.ts):

- octopus: 8 frames of arms waving, then 4 of the jet (arms trailing together)
- puffer: 6 frames of fins fluttering, then 6 puffing up into a spiky ball
- moray, garden eels, lobsters, hermit crab, urchins, squid, cuttlefish, nautilus,
  shrimp, nudibranchs, jellyfish, anemones, clams, starfish: see each section

Every part keeps its resting coordinates in its UVs (UVMap = x, y; 'edge' = z and one
extra value per vertex, e.g. the underside), so colours and bumps stay on the body as
it moves.
"""
import math
import numpy as np
from scipy.interpolate import PchipInterpolator

import kit
from kit import rgba, node, link, smoothstep
import critters as C
from critters import Part, tube, flat, ellipsoid, turn, Painter

TAU = 2 * math.pi


def prof(xs, pts):
    a = np.array(pts, np.float64)
    return PchipInterpolator(a[:, 0], a[:, 1], extrapolate=True)(np.clip(xs, a[0, 0], a[-1, 0]))


def lerp(a, b, t):
    return a + (b - a) * t


def unit(v):
    v = np.asarray(v, np.float64)
    return v / (np.linalg.norm(v, axis=-1, keepdims=True) + 1e-12)


# ------------------------------------------------------------ parts that remember their rest

def part(V, F, mat, name, extra=0.0, subsurf=1, smooth=True, uvV=None):
    """a Part whose UVs carry resting coordinates (UVMap = x, y; edge = z, extra)"""
    V = np.asarray(V, np.float64)
    R = V if uvV is None else np.asarray(uvV, np.float64)
    e = np.broadcast_to(np.asarray(extra, np.float64), (len(V),))
    return Part(V, F, mat, R[:, :2].copy(), smooth, subsurf, name, np.stack([R[:, 2], e], 1))


def merge(chunks):
    """[(V, F, extra)] → one V, F, extra"""
    Vs, Fs, Es, n = [], [], [], 0
    for V, F, e in chunks:
        Vs.append(np.asarray(V, np.float64))
        Fs += [[i + n for i in f] for f in F]
        Es.append(np.broadcast_to(np.asarray(e, np.float64), (len(V),)))
        n += len(V)
    return np.concatenate(Vs), Fs, np.concatenate(Es)


def frame_sweep(P, Nrm, Bn, radii, ring=10, cap=True, rb=None):
    """a tube along points P whose ring j sits at angle 2πj/ring from the given normal
    Nrm toward Bn, so a vertex keeps its side of the tube in every pose; rb scales the
    Bn half-axis (flattened sections)"""
    P = np.asarray(P, np.float64)
    R = np.broadcast_to(np.asarray(radii, np.float64), (len(P),))
    Rb = R if rb is None else R * np.broadcast_to(np.asarray(rb, np.float64), (len(P),))
    th = np.linspace(0, TAU, ring, endpoint=False)
    c, s = np.cos(th), np.sin(th)
    V = (P[:, None, :] + R[:, None, None] * c[None, :, None] * Nrm[:, None, :]
         + Rb[:, None, None] * s[None, :, None] * Bn[:, None, :]).reshape(-1, 3)
    side = np.tile(c, len(P))                    # 1 on the Nrm side, -1 opposite
    F = []
    n = len(P)
    for i in range(n - 1):
        for j in range(ring):
            k = (j + 1) % ring
            F.append([i * ring + j, i * ring + k, (i + 1) * ring + k, (i + 1) * ring + j])
    if cap:
        V = np.concatenate([V, P[:1], P[-1:]])
        side = np.concatenate([side, [0, 0]])
        c0, c1 = len(V) - 2, len(V) - 1
        for j in range(ring):
            k = (j + 1) % ring
            F.append([c0, k, j])
            F.append([c1, (n - 1) * ring + j, (n - 1) * ring + k])
    return V, F, side


def curve_frames(P, up=(0, 0, 1)):
    """tangents, normals (toward `up`, made square to the tangent; another axis where the
    curve runs along `up`) and binormals"""
    T = unit(np.gradient(np.asarray(P, np.float64), axis=0))
    up = np.broadcast_to(np.asarray(up, np.float64), T.shape).copy()
    bad = np.abs(np.sum(up * T, 1)) > 0.97
    up[bad] = np.where(np.abs(T[bad, :1]) < 0.9, [[1.0, 0, 0]], [[0, 1.0, 0]])
    N = unit(up - np.sum(up * T, 1, keepdims=True) * T)
    return T, N, np.cross(T, N)


def pnoise(V, seed, scale, octaves=3):
    """a smooth pseudo-noise over 3D points (sums of random plane waves), about -1..1"""
    rng = np.random.default_rng(seed)
    out = np.zeros(len(V))
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        for _ in range(6):
            d = unit(rng.standard_normal(3))
            out += amp * np.sin(V @ d * (TAU / scale) * (2 ** o) + rng.uniform(0, TAU))
            tot += amp
        amp *= 0.5
    return out / math.sqrt(tot)


def oriented(V, c, ax, ay, az):
    """local ellipsoid coordinates (x along ax, y along ay, z along az) placed at c"""
    M = np.stack([unit(ax), unit(ay), unit(az)])
    return np.asarray(c) + V @ M


def disc(c, n, r, h, segs=10, along=None):
    """a small flattened ellipsoid (a sucker, a spot) at c facing n"""
    n = unit(n)
    a = unit(np.cross(n, (0, 0, 1) if abs(n[2]) < 0.9 else (1, 0, 0))) if along is None else unit(along)
    b = np.cross(n, a)
    V, F = ellipsoid((0, 0, 0), (r, r, h), segs=segs)
    return oriented(V, c, a, b, n), F


def eyeball(c, r, gaze, segs=20):
    """an eye at c, radius r, looking along gaze; its UVs carry (cos of the angle to the
    gaze, height across it) for eye_mat, not resting coordinates"""
    V, F = ellipsoid(c, (r, r, r), segs=segs)
    d = unit(V - np.asarray(c))
    g = unit(gaze)
    up = unit(np.array([0, 0, 1.0]) - g[2] * g)
    uv = np.stack([d @ g, d @ up], 1)
    return V, F, uv


def eye_part(c, r, gaze, mat, name='eye'):
    V, F, uv = eyeball(c, r, gaze)
    return Part(V, F, mat, uv, True, 1, name, np.zeros((len(V), 2)))


# ------------------------------------------------------------ materials (resting space)

def rest_vec(nt):
    return C.rest_vector(nt)


def _mapped(nt, v, size):
    mp = node(nt, 'ShaderNodeMapping')
    link(nt, v, mp.inputs['Vector'])
    sz = size if isinstance(size, (tuple, list)) else (size, size, size)
    mp.inputs['Scale'].default_value = tuple(1 / s for s in sz)
    return mp.outputs[0]


def noise(nt, v, size, detail=3.0, rough=0.55, distort=0.0, seed=0.0):
    nz = node(nt, 'ShaderNodeTexNoise')
    kit.setin(nz, 'Detail', detail)
    kit.setin(nz, 'Roughness', rough)
    kit.setin(nz, 'Distortion', distort)
    kit.setin(nz, 'W', seed)
    if seed:
        nz.noise_dimensions = '4D'
    link(nt, _mapped(nt, v, size), nz.inputs['Vector'])
    return nz.outputs['Fac']


def cells(nt, v, size, feature='F1', rnd=1.0, out='Distance'):
    vo = node(nt, 'ShaderNodeTexVoronoi', feature=feature)
    vo.inputs['Randomness'].default_value = rnd
    link(nt, _mapped(nt, v, size), vo.inputs['Vector'])
    return vo.outputs[out]


def extra(nt):
    return kit.uv_xy(nt, 'edge')[1]


def axis(nt, v, which):
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, v, sep.inputs[0])
    return sep.outputs[which]


def side_map(nt, v, img, box):
    """a painted side view (x, z over box) read at the resting coordinates"""
    x0, z0, w, h = box
    u = kit.op(nt, 'MULTIPLY_ADD', axis(nt, v, 'X'), 1 / w, -x0 / w)
    t = kit.op(nt, 'MULTIPLY_ADD', axis(nt, v, 'Z'), 1 / h, -z0 / h)
    cmb = node(nt, 'ShaderNodeCombineXYZ')
    link(nt, u, cmb.inputs['X'])
    link(nt, t, cmb.inputs['Y'])
    tex = node(nt, 'ShaderNodeTexImage', image=img, extension='EXTEND', interpolation='Cubic')
    link(nt, cmb.outputs[0], tex.inputs['Vector'])
    return tex.outputs['Color']


def skin(name, base, layers=(), rough=0.45, coat=0.1, coat_rough=0.25, sss=0.0, sss_scale=0.02,
         bump=None, spec=0.5, sheen=0.0, alpha=None, emit=None, painted=None):
    """base colour, then layers [(colour, mask(nt, v) → 0..1)], in resting space;
    bump = [(height(nt, v), strength, distance)]; painted = (rgba8 image, box, tmp) as the base;
    alpha = a number or mask(nt, v); emit = (colour, strength)"""
    m, nt, out = kit.material(name)
    v = rest_vec(nt)
    if painted is not None:
        img, box, tmp = painted
        col = side_map(nt, v, kit.image(img, name + '-c', f'{tmp}/{name}-c.png'), box)
    else:
        col = rgba(base)
    for colour, mask in layers:
        col = kit.mix_rgb(nt, mask(nt, v), col, rgba(colour) if isinstance(colour, str) else colour)[4]
    p = kit.principled(nt, rough=rough, coat=coat, coat_rough=coat_rough, sss=sss, sss_scale=sss_scale,
                       spec=spec, sheen=sheen)
    if isinstance(col, tuple):
        kit.setin(p, 'Base Color', col)
    else:
        link(nt, col, p.inputs['Base Color'])
        if sss:
            link(nt, col, p.inputs['Subsurface Radius'])
    nrm = None
    for height, strength, dist in (bump or ()):
        nrm = kit.bump_from(nt, height(nt, v), strength, dist, normal=nrm)
    if nrm is not None:
        link(nt, nrm, p.inputs['Normal'])
    if emit is not None:
        kit.setin(p, 'Emission Color', rgba(emit[0]))
        kit.setin(p, 'Emission Strength', emit[1])
    if alpha is not None:
        if isinstance(alpha, (int, float)):
            kit.setin(p, 'Alpha', alpha)
        else:
            link(nt, alpha(nt, v), p.inputs['Alpha'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def eye_mat(name, iris, pupil=0.78, bar=False, ring='#1c1a18'):
    """iris round a black pupil; bar = a horizontal slit (octopus, cuttlefish: 'W')"""
    m, nt, out = kit.material(name)
    u, h = kit.uv_xy(nt, 'UVMap')
    if bar:
        ah = kit.op(nt, 'ABSOLUTE', h)
        pm = kit.op(nt, 'MULTIPLY', kit.maprange(nt, u, 0.62, 0.7), kit.maprange(nt, ah, 0.16, 0.1))
    else:
        pm = kit.maprange(nt, u, pupil - 0.03, pupil + 0.03)
    col = kit.mix_rgb(nt, pm, rgba(iris), rgba('#050505'))[4]
    col = kit.mix_rgb(nt, kit.maprange(nt, u, 0.4, 0.25), col, rgba(ring))[4]
    p = kit.principled(nt, rough=0.12, coat=1.0, coat_rough=0.02, spec=0.7)
    link(nt, col, p.inputs['Base Color'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def register(look, size, frames, elev, materials, build, args, water=True, quality=88, alpha_quality=100):
    """build(look, mats, **args(i)) → parts; the frame-0 build gives every part its
    resting UVs (the topology is the same in every frame)"""
    def rest(look_, mats):
        parts = build(look_, mats, **args(0))
        return parts, None

    def pose(look_, rest_parts, info, phase):
        i = int(round(phase * frames))
        parts = build(look_, _MATS[look_], **args(i))
        out = []
        for p, r in zip(parts, rest_parts):
            keep = p.name.startswith('eye') or p.name.startswith('uv-')     # these carry their own UVs
            out.append(Part(p.v, p.f, p.mat, p.uv if keep else r.uv, p.smooth, p.subsurf, p.name,
                            p.uv2 if keep else r.uv2, p.fur))
        return out

    def mats_fn(look_, tmp):
        _MATS[look_] = materials(look_, tmp)
        return _MATS[look_]

    C.ANIMALS[look] = dict(size=size, frames=frames, water=water, elev=elev, quality=quality, alpha_quality=alpha_quality,
                           materials=mats_fn, rest=rest, pose=pose)


_MATS = {}


# ------------------------------------------------------------ the octopus
# Seen from the front (the camera looks along +y): mantle up, eight arms hanging and
# curling below. Native height about 1.1.

OCTO_PHI = [-math.pi / 2 + math.pi / 8 + i * math.pi / 4 for i in range(8)]
OCTO_CURL = [1.0, -0.8, 0.9, 0.7, -0.9, 1.1, -0.7, 0.95]
OCTO_LEN = [0.82, 0.86, 0.8, 0.76, 0.78, 0.84, 0.88, 0.8]


def octo_materials(look, tmp):
    def mottle(nt, v):
        return kit.maprange(nt, noise(nt, v, 0.16, 5, 0.62, distort=0.4), 0.42, 0.66, smooth=True)

    def net(nt, v):
        return kit.maprange(nt, cells(nt, v, 0.045, feature='DISTANCE_TO_EDGE'), 0.06, 0.015)

    def spots(nt, v):
        d = cells(nt, v, 0.07)
        up = kit.maprange(nt, axis(nt, v, 'Z'), -0.05, 0.3)       # pale spots mainly on the mantle
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, d, 0.16, 0.09), up)

    def oral(nt, v):
        return kit.maprange(nt, extra(nt), 0.15, 0.85)

    def papillae(nt, v):
        return kit.op(nt, 'ADD', noise(nt, v, 0.012, 2), kit.op(nt, 'MULTIPLY', cells(nt, v, 0.02), -0.6))

    body = skin('octo-skin', '#a8442b', [('#5a1c12', mottle), ('#c97a5c', net), ('#e9b49a', spots), ('#ecc0aa', oral)],
                rough=0.5, coat=0.18, coat_rough=0.3, sss=0.25, sss_scale=0.03,
                bump=[(papillae, 0.55, 0.012)])
    sucker = skin('octo-sucker', '#f1d3c2', rough=0.35, coat=0.4, sss=0.3, sss_scale=0.02)
    return dict(body=body, sucker=sucker, eye=eye_mat('octo-eye', '#d0a640', bar=True))


def octo_arm(i, f, jet, curl_mod):
    """one arm's centre line, frames and radii (planar curl plus a little sideways wave)"""
    n = 46
    L = OCTO_LEN[i] * (1 + 0.12 * jet)
    u = np.linspace(0, 1, n)
    ds = L / (n - 1)
    sgn = math.copysign(1, OCTO_CURL[i])
    curl = abs(OCTO_CURL[i]) * (1 + curl_mod)
    psi0 = lerp(-1.05, -1.52, jet)
    psi = (psi0 + lerp(0.35, 0.02, jet) * u
           + sgn * lerp(3.5 * curl, 0.5, jet) * u ** 3.2
           + 0.32 * (1 - 0.7 * jet) * u * np.sin(TAU * f + i * 0.9 + 5 * u))
    r = lerp(0.075, 0.03, jet) + np.concatenate([[0], np.cumsum(np.cos(psi[:-1]) * ds)])
    z = -0.035 + np.concatenate([[0], np.cumsum(np.sin(psi[:-1]) * ds)])
    phi = OCTO_PHI[i]
    if jet:
        phi = math.atan2(math.sin(phi) * (1 - 0.6 * jet), math.cos(phi))
    d = np.array([math.cos(phi), math.sin(phi), 0.0])
    lat = np.array([-math.sin(phi), math.cos(phi), 0.0])
    wav = 0.05 * (1 - jet) * u ** 2 * np.sin(TAU * f + i * 1.7 + 3 * u)
    P = r[:, None] * d + z[:, None] * np.array([0, 0, 1.0]) + wav[:, None] * lat
    T = unit(np.gradient(P, axis=0))
    Bn = np.broadcast_to(lat, T.shape)
    Nrm = unit(np.cross(Bn, T))            # in the arm's plane, square to the tangent
    # the oral side: inward and down at the base, carried along the arm
    ref = np.array([-math.cos(psi0) * d[0], -math.cos(psi0) * d[1], 0]) + np.array([0, 0, math.sin(psi0)])
    if np.dot(Nrm[0], ref) < 0:
        Nrm = -Nrm
        Bn = -Bn
    rad = 0.058 * (1 - 0.93 * u) ** 1.1 + 0.003
    return P, T, Nrm, Bn, rad, u


def octo_build(look, mats, f=0.0, jet=0.0, curl_mod=0.0):
    zs = np.linspace(-0.07, 0.56, 44)
    st = 1 + 0.12 * jet
    a = prof(zs, [(-0.07, 0.12), (-0.03, 0.155), (0.04, 0.168), (0.11, 0.158), (0.19, 0.172), (0.3, 0.196),
                  (0.42, 0.184), (0.5, 0.135), (0.545, 0.07), (0.56, 0.02)]) * (1 - 0.1 * jet)
    V, F = tube(np.stack([np.zeros_like(zs), zs + (st - 1) * np.clip(zs - 0.1, 0, None)], 1), a, a * 1.04, ring=40)
    V = turn(V, np.array([0, 0, 0.1]), (1, 0, 0), -0.32 - 0.1 * jet, smoothstep(0.08, 0.32, V[:, 2]))
    chunks = [(V, F, 0.0)]
    eyes = []
    for sx in (-1, 1):
        Vm, Fm = ellipsoid((sx * 0.128, -0.075, 0.048), (0.062, 0.058, 0.058), segs=22)
        chunks.append((Vm, Fm, 0.0))
        g = unit(np.array([sx * 0.55, -0.83, 0.08]))
        eyes.append(eye_part(np.array([sx * 0.15, -0.1, 0.052]), 0.036, g, mats['eye']))
    suckers = []
    for i in range(8):
        P, T, Nrm, Bn, rad, u = octo_arm(i, f, jet, curl_mod)
        Va, Fa, side = frame_sweep(P, Nrm, Bn, rad, ring=12)
        chunks.append((Va, Fa, np.clip(side, 0, 1)))
        for k in np.linspace(0.06, 0.96, 20):
            j = int(round(k * (len(u) - 1)))
            rows = (-0.42, 0.42) if k < 0.7 else (0.0,)
            for off in rows:
                rr = rad[j] * (0.42 if len(rows) == 2 else 0.55)
                cpos = P[j] + Nrm[j] * rad[j] * 0.8 + Bn[j] * rad[j] * off
                Vs, Fs = disc(cpos, Nrm[j], rr, rr * 0.4, segs=8, along=Bn[j])
                suckers.append((Vs, Fs, 1.0))
    Vb, Fb, Eb = merge(chunks)
    Vs, Fs, Es = merge(suckers)
    return [part(Vb, Fb, mats['body'], 'octo', Eb), part(Vs, Fs, mats['sucker'], 'suckers', Es, subsurf=0)] + eyes


def octo_args(i):
    if i < 8:
        return dict(f=i / 8, jet=0.0, curl_mod=0.22 * math.sin(TAU * i / 8))
    return dict(f=(i - 8) / 8, jet=(i - 7) / 4, curl_mod=0.0)


register('octopus', (110, 118), 12, 10, octo_materials, octo_build, octo_args)


# ------------------------------------------------------------ the porcupine pufferfish
# Side view facing +x. Body x -0.36 … 0.5; a puff p turns it into a ball bristling with
# spines that lie flat at rest.

PF_X = np.linspace(-0.36, 0.5, 60)
PF_A0 = prof(PF_X, [(-0.36, 0.045), (-0.3, 0.062), (-0.2, 0.11), (-0.05, 0.188), (0.1, 0.228), (0.25, 0.22),
                    (0.38, 0.18), (0.46, 0.115), (0.5, 0.05)])
PF_BALL = (0.08, 0.36)


def pf_profile(p):
    xc, R = PF_BALL
    sph = np.sqrt(np.clip(R * R - (PF_X - xc) ** 2, 0, None))
    small = prof(PF_X, [(-0.36, 0.045), (-0.3, 0.05), (-0.26, 0.02), (0.4, 0.02), (0.46, 0.07), (0.5, 0.05)])
    a1 = np.maximum(sph, small)
    a = lerp(PF_A0, a1, p)
    b = lerp(PF_A0 * 1.12, a1, p)
    return a, b


def pf_surface(x, th, p):
    """a point on the body at station x and angle th (0 = toward the camera, pi/2 = up)"""
    a, b = pf_profile(p)
    ax, bx = np.interp(x, PF_X, a), np.interp(x, PF_X, b)
    return np.stack([x, -bx * np.cos(th), ax * np.sin(th)], -1)


def pf_materials(look, tmp):
    box = (-0.68, -0.3, 1.22, 0.6)
    P = Painter(box, px=700)
    X, Z = P.X, P.Z
    top = lambda x: np.interp(x, PF_X, PF_A0)
    P.fill_gradient(top, lambda x: -np.interp(x, PF_X, PF_A0),
                    [(0, '#6e5d3c'), (0.35, '#a8946a'), (0.55, '#d9cfb3'), (0.7, '#f1ece0'), (1, '#f4f0e6')])
    upper = smoothstep(-0.06, 0.04, Z)
    for (cx, cz, rx, rz) in [(0.3, 0.05, 0.05, 0.06), (0.17, 0.2, 0.08, 0.06), (0.0, 0.15, 0.085, 0.1),
                             (-0.2, 0.08, 0.07, 0.07)]:
        P.paint(P.blob(cx, cz, rx, rz, soft=0.6) * upper, '#3a2b18', 0.85)
    rng = np.random.default_rng(3)
    for _ in range(90):
        x = rng.uniform(-0.34, 0.46)
        z = rng.uniform(-0.06, 1.0) * np.interp(x, PF_X, PF_A0)
        r = rng.uniform(0.008, 0.015)
        P.paint(P.blob(x, z, r, r, soft=0.5), '#2b2014', 0.9)
    # fins: translucent tan with small dark spots
    fin = Painter((-0.68, -0.3, 1.22, 0.6), px=300)
    fin.img[:] = np.array([200, 178, 122], np.float32)
    for _ in range(70):
        x, z = rng.uniform(-0.66, -0.2), rng.uniform(-0.28, 0.28)
        fin.paint(fin.blob(x, z, 0.009, 0.009), '#4a3a20', 0.8)
    body = skin('pf-skin', None, painted=(P.rgba8(), box, tmp), rough=0.38, coat=0.3, sss=0.12,
                bump=[(lambda nt, v: noise(nt, v, 0.01, 2), 0.25, 0.005)])
    fins = skin('pf-fin', None, painted=(fin.rgba8(), box, tmp), rough=0.35, coat=0.2, sss=0.4, alpha=0.62)
    beak = skin('pf-beak', '#efe6d2', rough=0.3, coat=0.4)
    return dict(body=body, fin=fins, beak=beak, eye=eye_mat('pf-eye', '#7f9b62', pupil=0.8))


PF_SPINES = None


def pf_spine_sites():
    global PF_SPINES
    if PF_SPINES is None:
        rng = np.random.default_rng(11)
        pts = []
        for x in np.linspace(-0.24, 0.4, 15):
            n = int(16 * np.interp(x, PF_X, PF_A0) / 0.228) + 6
            for k in range(n):
                th = (k + 0.5 * (int(x * 40) % 2) + rng.uniform(-0.2, 0.2)) / n * TAU
                xx = x + rng.uniform(-0.015, 0.015)
                # not over the eye or the mouth
                if abs(xx - 0.3) < 0.07 and abs(th - 0.45) < 0.45:
                    continue
                pts.append((xx, th, rng.uniform(0.8, 1.2)))
        PF_SPINES = pts
    return PF_SPINES


def pf_build(look, mats, p=0.0, fin=0.0):
    a, b = pf_profile(p)
    V, F = tube(np.stack([PF_X, np.zeros_like(PF_X)], 1), a, b, ring=44)
    body = [part(V, F, mats['body'], 'pf-body')]
    # spines: cones that lie back along the body at rest and stand out from the ball
    xc = PF_BALL[0]
    chunks = []
    for (x, th, k) in pf_spine_sites():
        s0 = pf_surface(np.array(x), np.array(th), p)
        e = 0.002
        n = unit(np.cross(pf_surface(np.array(x + e), np.array(th), p) - pf_surface(np.array(x - e), np.array(th), p),
                          pf_surface(np.array(x), np.array(th + e), p) - pf_surface(np.array(x), np.array(th - e), p)))
        if np.dot(n, s0 - np.array([s0[0], 0, 0])) < 0:
            n = -n
        flat_dir = unit(np.array([-1.0, 0, 0]) + 0.28 * n)
        ball_dir = unit(s0 - np.array([xc, 0, 0]))
        d = unit(lerp(flat_dir, ball_dir, smoothstep(0, 1, p)))
        L = (0.045 + 0.115 * p) * k
        Pp = s0[None, :] + np.linspace(-0.01, L, 4)[:, None] * d[None, :]
        T, N, Bn = curve_frames(Pp, up=n if abs(np.dot(n, d)) < 0.95 else (0, 0, 1))
        Vs, Fs, _ = frame_sweep(Pp, N, Bn, np.array([0.011, 0.008, 0.004, 0.0008]) * (0.8 + 0.3 * p), ring=6)
        rest = pf_surface(np.array(x), np.array(th), 0.0)
        chunks.append((Vs, Fs, rest))
    Vs = np.concatenate([c[0] for c in chunks])
    Fs, nn = [], 0
    for c in chunks:
        Fs += [[i + nn for i in f] for f in c[1]]
        nn += len(c[0])
    restV = np.concatenate([np.repeat(c[2][None], len(c[0]), 0) for c in chunks])
    body.append(part(Vs, Fs, mats['body'], 'pf-spines', subsurf=0, uvV=restV))
    # the tail fan, and the soft dorsal and anal fins far back, riding on the body
    cau = [(-0.33, 0.035), (-0.42, 0.095), (-0.52, 0.125), (-0.6, 0.09), (-0.63, 0.0), (-0.6, -0.09), (-0.52, -0.125),
           (-0.42, -0.095), (-0.33, -0.035)]
    Vc, Fc = flat(kit.catmull(cau, n=4, closed=True), thick=0.006)
    sway = 0.22 * math.sin(TAU * fin)
    Vc = turn(Vc, np.array([-0.33, 0, 0]), (0, 0, 1), sway, smoothstep(-0.34, -0.45, Vc[:, 0]))
    fins = [(Vc, Fc)]
    a0 = PF_A0
    for sz in (1, -1):
        x0, x1 = -0.3, -0.14
        zb0 = sz * np.interp(x0, PF_X, a0) * 0.92
        zb1 = sz * np.interp(x1, PF_X, a0) * 0.92
        h = 0.085
        out = [(x1, zb1), (x1 - 0.03, zb1 + sz * h * 0.9), (x0 - 0.035, zb0 + sz * h), (x0 - 0.03, zb0 + sz * 0.01)]
        Vd, Fd = flat(kit.catmull(out, n=6, closed=True), thick=0.005)
        base0 = sz * np.interp(Vd[:, 0], PF_X, a0) * 0.92
        base = sz * np.interp(Vd[:, 0], PF_X, a) * 0.92
        Vd[:, 2] = base + (Vd[:, 2] - base0) * (1 + 0.25 * p)
        Vd = turn(Vd, np.array([x0, 0, zb0]), (1, 0, 0), 0.15 * math.sin(TAU * fin + sz), smoothstep(0, 0.06, sz * (Vd[:, 2] - base)))
        fins.append((Vd, Fd))
    for sy in (-1, 1):
        base = pf_surface(np.array(0.2), np.array(math.pi if sy > 0 else 0.0), p)
        out = [(0, -0.036), (0.056, -0.056), (0.096, -0.032), (0.104, 0.016), (0.08, 0.052), (0.032, 0.056), (0, 0.036)]
        Vp, Fp = flat(kit.catmull(out, n=5, closed=True), thick=0.004)
        Vp[:, 0] *= -1                                   # pointing back
        ang = sy * (1.25 + 0.4 * math.sin(TAU * fin))
        Vp = turn(Vp, np.zeros(3), (0, 0, 1), -ang)
        fins.append((Vp + base, Fp))
    Vf, Ff, _ = merge([(v, f, 0.0) for v, f in fins])
    body.append(part(Vf, Ff, mats['fin'], 'pf-fins', subsurf=1))
    # the fused beak and the big eyes
    tip = pf_surface(np.array(0.5), np.array(0.0), p)
    Vk, Fk = ellipsoid((0.5 + 0.004, 0, -0.012), (0.018, 0.04 + 0.01 * p, 0.026), segs=16)
    body.append(part(Vk, Fk, mats['beak'], 'pf-beak'))
    for sy in (-1, 1):
        th = 0.45 if sy < 0 else math.pi - 0.45
        c = pf_surface(np.array(0.3), np.array(th), p)
        g = unit(np.array([0.25, sy * 0.95, 0.15]))
        body.append(eye_part(c - g * 0.018, 0.05, g, mats['eye'], name=f'eye{sy}'))
    return body


def pf_args(i):
    if i < 6:
        return dict(p=0.0, fin=i / 6)
    return dict(p=(i - 5) / 6, fin=0.0)


register('puffer', (64, 64), 12, 6, pf_materials, pf_build, pf_args)


# ------------------------------------------------------------ the moray in its rock
# Side view: a boulder on the right with a hole, the eel coming out of it head first to
# the left. The eel is built straight (head at x 0, tail toward +x) and laid along a fixed
# path; `out` slides it along the path, so it comes out of (and goes back into) the hole.

MO_PATH = kit.catmull([(0.86, -0.06), (0.66, -0.02), (0.44, 0.01), (0.22, 0.05), (0.0, 0.035), (-0.25, -0.045),
                       (-0.5, -0.065), (-0.7, -0.01), (-0.84, 0.07), (-0.93, 0.12)], n=14, closed=False)
MO_S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(MO_PATH, axis=0), axis=1))])
MO_HOLE = float(np.interp(0.37, MO_PATH[::-1, 0], MO_S[::-1]))
MO_LEN = 1.95
MO_ROCK = (np.array([0.72, 0.02, -0.03]), np.array([0.43, 0.34, 0.36]))


def mo_body_profiles(s):
    top = prof(s, [(0, 0.02), (0.015, 0.045), (0.05, 0.07), (0.1, 0.092), (0.16, 0.104), (0.26, 0.1), (0.6, 0.098),
                   (1.2, 0.088), (1.7, 0.058), (1.9, 0.022), (1.95, 0.006)])
    bot = prof(s, [(0, 0.014), (0.02, 0.032), (0.06, 0.056), (0.12, 0.078), (0.2, 0.086), (0.6, 0.086), (1.2, 0.076),
                   (1.7, 0.046), (1.9, 0.018), (1.95, 0.006)])
    fin = 0.016 * smoothstep(0.14, 0.24, s) * smoothstep(1.95, 1.7, s)
    return top + fin, bot, top * 0.62


def mo_lay(V, s_head):
    """straight eel coordinates (x = distance back from the snout) laid along the path"""
    pos = s_head - V[:, 0]
    inside = pos < 0
    pos = np.clip(pos, 0, MO_S[-1])
    Px = np.interp(pos, MO_S, MO_PATH[:, 0])
    Pz = np.interp(pos, MO_S, MO_PATH[:, 1])
    e = 1e-3
    tx = np.interp(pos + e, MO_S, MO_PATH[:, 0]) - np.interp(pos - e, MO_S, MO_PATH[:, 0])
    tz = np.interp(pos + e, MO_S, MO_PATH[:, 1]) - np.interp(pos - e, MO_S, MO_PATH[:, 1])
    tl = np.hypot(tx, tz) + 1e-12
    ex, ez = -tx / tl, -tz / tl                        # toward the tail
    nx, nz = -ez, ex                                   # local up
    k = np.where(inside, 0.0, 1.0)
    return np.stack([Px + k * V[:, 2] * nx, k * V[:, 1], Pz + k * V[:, 2] * nz], 1)


def mo_materials(look, tmp):
    def blotch(nt, v):
        d = cells(nt, v, (0.11, 0.075, 0.075), rnd=0.8, feature='DISTANCE_TO_EDGE')
        body = kit.maprange(nt, axis(nt, v, 'X'), 0.12, 0.2)
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, d, 0.02, 0.055), body)

    def fine(nt, v):
        d = cells(nt, v, (0.045, 0.035, 0.035), rnd=0.8, feature='DISTANCE_TO_EDGE')
        head = kit.maprange(nt, axis(nt, v, 'X'), 0.22, 0.12)
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, d, 0.03, 0.08), head)

    def mouth(nt, v):
        near = kit.maprange(nt, axis(nt, v, 'X'), 0.115, 0.095)
        z = kit.op(nt, 'ABSOLUTE', kit.op(nt, 'ADD', axis(nt, v, 'Z'), 0.005))
        return kit.op(nt, 'MULTIPLY', near, kit.maprange(nt, z, 0.009, 0.004))

    eel = skin('mo-skin', '#e3d79e', [('#2e2614', blotch), ('#2e2614', fine), ('#3a0e0c', mouth)],
               rough=0.28, coat=0.55, coat_rough=0.12, sss=0.1,
               bump=[(lambda nt, v: noise(nt, v, 0.008, 2), 0.15, 0.003)])

    def coralline(nt, v):
        return kit.maprange(nt, noise(nt, v, 0.16, 4, 0.6, seed=3.1), 0.52, 0.62, smooth=True)

    def algae(nt, v):
        up = kit.maprange(nt, axis(nt, v, 'Z'), 0.0, 0.3)
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, noise(nt, v, 0.09, 4, 0.6, seed=7.7), 0.5, 0.6, smooth=True), up)

    def crev(nt, v):
        return kit.maprange(nt, cells(nt, v, 0.09, feature='DISTANCE_TO_EDGE'), 0.05, 0.0)

    def hole(nt, v):
        return extra(nt)

    rock = skin('mo-rock', '#7d766b', [('#a97a84', coralline), ('#5c6a38', algae), ('#38322b', crev), ('#0d0a08', hole)],
                rough=0.85, coat=0.0, bump=[(lambda nt, v: noise(nt, v, 0.05, 5, 0.65), 0.9, 0.02),
                                            (lambda nt, v: cells(nt, v, 0.012), 0.4, 0.006)])
    teeth = skin('mo-teeth', '#f2eee2', rough=0.25, coat=0.6)
    return dict(eel=eel, rock=rock, teeth=teeth, eye=eye_mat('mo-eye', '#a9bcbc', pupil=0.82))


MO_ROCKV = None


def mo_rock():
    global MO_ROCKV
    if MO_ROCKV is None:
        c, r = MO_ROCK
        V, F = ellipsoid(c, r, segs=64)
        n = unit((V - c) / r ** 2)
        V = V + n * (0.07 * pnoise(V, 5, 0.9, octaves=2) + 0.012 * pnoise(V, 9, 0.2, octaves=2))[:, None]
        V[:, 2] = np.minimum(V[:, 2], c[2] + 0.26 + 0.03 * pnoise(V, 2, 0.5, octaves=1))      # a flatter top
        V[:, 2] = np.maximum(V[:, 2], -0.34)
        hole_c = np.array([MO_PATH[0][0] * 0 + np.interp(MO_HOLE, MO_S, MO_PATH[:, 0]), 0.0,
                           np.interp(MO_HOLE, MO_S, MO_PATH[:, 1])])
        d = np.linalg.norm((V - hole_c) * np.array([1.0, 0.8, 1.0]), axis=1)
        V = V + n * (-0.07 * np.exp(-(d / 0.09) ** 2))[:, None]
        dark = smoothstep(0.13, 0.07, d)
        MO_ROCKV = (V, F, dark)
    return MO_ROCKV


def mo_build(look, mats, out=1.0, mouth=0.0):
    s = np.linspace(0, MO_LEN, 150)
    top, bot, b = mo_body_profiles(s)
    V, F = tube(np.stack([s, np.zeros_like(s)], 1), top, b, ring=40, a_bot=bot)
    hinge = 0.105
    ang = -0.55 * mouth
    w = smoothstep(hinge + 0.005, hinge - 0.035, V[:, 0]) * smoothstep(-0.002, -0.012, V[:, 2])
    V = turn(V, np.array([hinge, 0, -0.004]), (0, 1, 0), ang, w)
    rest = np.stack([np.linspace(0, 1, 1)] * 0, 0) if False else None
    s_head = MO_HOLE + out * (MO_S[-1] - MO_HOLE)
    Vrest, _ = tube(np.stack([s, np.zeros_like(s)], 1), top, b, ring=40, a_bot=bot)
    parts = [part(mo_lay(V, s_head), F, mats['eel'], 'eel', uvV=Vrest)]
    # teeth along both jaws (hidden while it is shut), the tubular nostrils
    chunks = []
    for jaw in (0, 1):
        for sx in np.linspace(0.02, 0.085, 7):
            for sy in (-1, 1):
                bb = np.interp(sx, s, b) * 0.72
                base = np.array([sx, sy * bb, -0.009 if jaw == 0 else 0.0])
                d = np.array([0, 0, 1.0]) if jaw == 0 else np.array([0, 0, -1.0])
                P = base + np.linspace(0, 0.011, 3)[:, None] * d
                T, N, Bn = curve_frames(P, up=(1, 0, 0))
                Vt, Ft, _ = frame_sweep(P, N, Bn, np.array([0.0035, 0.002, 0.0004]), ring=6)
                if jaw == 0:
                    Vt = turn(Vt, np.array([hinge, 0, -0.004]), (0, 1, 0), ang)
                chunks.append((Vt, Ft, 0.0))
    Vt, Ft, _ = merge(chunks)
    parts.append(part(mo_lay(Vt, s_head), Ft, mats['teeth'], 'teeth', subsurf=0))
    ns = []
    for sy in (-1, 1):
        P = np.array([[0.012, sy * 0.012, 0.012], [0.004, sy * 0.014, 0.02], [-0.004, sy * 0.015, 0.024]])
        T, N, Bn = curve_frames(P, up=(0, 0, 1))
        Vn, Fn, _ = frame_sweep(P, N, Bn, 0.0035, ring=8)
        ns.append((Vn, Fn, 0.0))
    Vn, Fn, _ = merge(ns)
    parts.append(part(mo_lay(Vn, s_head), Fn, mats['eel'], 'nostrils', subsurf=0, uvV=Vn))
    for sy in (-1, 1):
        bb = np.interp(0.05, s, b)
        c = np.array([0.05, sy * bb * 0.78, 0.034])
        g = unit(np.array([-0.35, sy * 0.85, 0.35]))
        Ve, Fe, uv = eyeball(c, 0.0135, g)
        Ve = mo_lay(Ve, s_head)
        parts.append(Part(Ve, Fe, mats['eye'], uv, True, 1, f'eye{sy}', np.zeros((len(Ve), 2))))
    Vr, Fr, dark = mo_rock()
    parts.append(part(Vr, Fr, mats['rock'], 'rock', dark, subsurf=0))
    return parts


def mo_args(i):
    if i < 6:
        return dict(out=1.0, mouth=0.5 - 0.5 * math.cos(TAU * i / 6))
    return dict(out=(i - 6) / 5, mouth=0.3)


register('moray', (190, 69), 12, 6, mo_materials, mo_build, mo_args)


# ------------------------------------------------------------ lobsters
# Side view walking toward +x, the ground at z 0. 'lobster' is a Caribbean spiny lobster
# (no claws, thick spiny horns), 'blueLobster' a European lobster (big claws).

LB_LEGS = [0.33, 0.265, 0.2, 0.135, 0.07]


def lb_materials(look, tmp):
    spiny = look == 'lobster'

    def top(nt, v):
        return kit.maprange(nt, axis(nt, v, 'Z'), 0.2, 0.27)

    def under(nt, v):
        return kit.maprange(nt, extra(nt), -0.2, -0.7)

    def specks(nt, v):
        return kit.maprange(nt, cells(nt, v, 0.014), 0.22, 0.12)

    def mottle(nt, v):
        return kit.maprange(nt, noise(nt, v, 0.05, 4, 0.6), 0.45, 0.65, smooth=True)

    def spots(nt, v):
        back = kit.maprange(nt, axis(nt, v, 'X'), 0.0, -0.04)
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, cells(nt, v, 0.05), 0.2, 0.12), back)

    def bands(nt, v):
        return kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', extra(nt), 30.0)), 0.2, 0.6)

    def tubercles(nt, v):
        return kit.op(nt, 'SUBTRACT', 1.0, cells(nt, v, 0.014))

    if spiny:
        shell = skin('lb-shell', '#93431f', [('#5e2210', mottle), ('#6a2a14', top), ('#f0cf7e', spots), ('#d9a46a', under)],
                     rough=0.42, coat=0.35, bump=[(tubercles, 0.6, 0.005)])
        legs = skin('lb-legs', '#9c4a22', [('#efce86', bands)], rough=0.4, coat=0.3)
        feel = skin('lb-feel', '#7c3016', [('#a85226', mottle)], rough=0.38, coat=0.35, bump=[(tubercles, 0.5, 0.004)])
    else:
        shell = skin('lb-shell', '#1f3e69', [('#132b4d', top), ('#2c5689', mottle), ('#a9b7c8', specks), ('#d8aa5c', under)],
                     rough=0.34, coat=0.5, bump=[(tubercles, 0.4, 0.004)])
        legs = skin('lb-legs', '#24446e', [('#c8742e', bands)], rough=0.38, coat=0.4)
        feel = skin('lb-feel', '#b84a26', [], rough=0.4, coat=0.3)
    return dict(shell=shell, legs=legs, feel=feel, eye=eye_mat('lb-eye', '#151012', pupil=0.3))


def plate(outline, thick, z, tilt=0.0, pivot=None):
    """a horizontal plate (tail fan) from an outline in the XY plane"""
    V, F = flat(outline, thick=thick)
    V = np.stack([V[:, 0], V[:, 2], V[:, 1] + z], 1)
    if tilt and pivot is not None:
        V = turn(V, np.asarray(pivot), (0, 1, 0), tilt)
    return V, F


def limb(points, radii, ring=8, up=(1, 0, 0), n=5):
    P = kit.catmull(points, n=n, closed=False)
    u = np.linspace(0, 1, len(P))
    T, N, Bn = curve_frames(P, up=up)
    R = np.interp(u, np.linspace(0, 1, len(radii)), radii)
    V, F, _ = frame_sweep(P, N, Bn, R, ring=ring)
    uu = np.concatenate([np.repeat(u, ring), [0, 1]])
    return V, F, uu


def tube_side(n, ring, caps=2):
    """per vertex of tube(): sin of its angle round the spine (1 on top, -1 below)"""
    th = np.linspace(0, TAU, ring, endpoint=False)
    return np.concatenate([np.tile(np.sin(th), n), np.zeros(caps)])


def lb_build(look, mats, f=0.0):
    spiny = look == 'lobster'
    bob = 0.005 * math.sin(2 * TAU * f)
    Z = 0.17 + bob
    sh = []
    # the carapace: thick, rising a little to the front
    xs = np.linspace(0.0, 0.44, 44)
    a = prof(xs, [(0.0, 0.088), (0.08, 0.1), (0.2, 0.102), (0.32, 0.09), (0.4, 0.066), (0.44, 0.035)])
    zc = Z + 0.02 * (xs / 0.44)
    V, F = tube(np.stack([xs, zc], 1), a, a * (1.08 if spiny else 1.0), ring=36)
    sh.append((V, F, tube_side(len(xs), 36)))
    if spiny:
        # forward-pointing spines over the carapace
        rng = np.random.default_rng(8)
        for k in range(46):
            x = rng.uniform(0.04, 0.4)
            th = rng.uniform(0.15, 2.99)
            aa = np.interp(x, xs, a)
            base = np.array([x, -aa * 1.08 * math.cos(th), np.interp(x, xs, zc) + aa * math.sin(th)])
            out = unit(np.array([0, -math.cos(th), math.sin(th)]))
            d = unit(out + np.array([0.9, 0, 0]))
            P = base - out * 0.004 + np.linspace(0, 0.022, 3)[:, None] * d
            T, N, Bn = curve_frames(P, up=(0, 0, 1))
            Vs, Fs, _ = frame_sweep(P, N, Bn, np.array([0.006, 0.0035, 0.0005]), ring=5)
            sh.append((Vs, Fs, 0.0))
    # six tail segments, overlapping like tiles, curving down toward the fan
    xb = np.linspace(0.01, -0.44, 7)
    zb = Z - 0.012 - 0.09 * ((-xb + 0.01) / 0.45) ** 2
    ak = [0.084, 0.08, 0.075, 0.068, 0.06, 0.05]
    for k in range(6):
        xx = np.linspace(xb[k + 1], xb[k] + 0.018, 8)             # run toward +x so the tube's 'a' is up
        zz = np.interp(xx, xb[::-1], zb[::-1])
        aa = ak[k] * (1 + 0.1 * np.linspace(0, 1, 8))
        V, F = tube(np.stack([xx, zz], 1), aa, aa * 1.3, ring=30, a_bot=aa * 0.8)
        sh.append((V, F, tube_side(len(xx), 30)))
    # the tail fan, spread and turned down
    z_end = zb[-1]
    pv = np.array([-0.43, 0, z_end])
    tel = [(-0.43, -0.045), (-0.55, -0.06), (-0.62, -0.03), (-0.635, 0.0), (-0.62, 0.03), (-0.55, 0.06), (-0.43, 0.045)]
    for ang in (0.0, 0.42, -0.42, 0.8, -0.8):
        Vp, Fp = plate(kit.catmull(tel, n=4), 0.006, z_end)
        Vp = turn(Vp, pv, (0, 0, 1), ang * 0.6)
        Vp = turn(Vp, pv, (1, 0, 0), ang * 0.35)                 # the spread fan cups a little
        Vp = turn(Vp, pv, (0, 1, 0), -0.5)
        sh.append((Vp, Fp, 0.3))
    feel, legs, eyes = [], [], []
    front = np.array([0.44, 0, Z + 0.02])
    if spiny:
        for sy in (-1, 1):
            P = front + np.array([[-0.03, sy * 0.04, 0.03], [0.02, sy * 0.045, 0.07], [0.06, sy * 0.05, 0.11]])
            T, N, Bn = curve_frames(P)
            Vh, Fh, _ = frame_sweep(P, N, Bn, np.array([0.024, 0.013, 0.0015]), ring=8)
            sh.append((Vh, Fh, 0.0))
            # the great spiny antennae, forward and up, swaying
            sw = 0.03 * math.sin(TAU * f + sy)
            pts = front + np.array([[-0.01, sy * 0.045, 0.0], [0.08, sy * 0.07, 0.06], [0.18, sy * 0.1, 0.12 + sw],
                                    [0.28, sy * 0.13, 0.16 + sw], [0.4, sy * 0.16, 0.16 + 1.6 * sw]])
            Va, Fa, ua = limb(pts, [0.03, 0.02, 0.011, 0.006, 0.002], ring=10)
            feel.append((Va, Fa, ua))
            Pa = kit.catmull(pts, n=5, closed=False)
            for k in range(2, len(Pa) - 6, 2):
                d = unit(Pa[k + 1] - Pa[k])
                r0 = 0.03 * (1 - k / len(Pa)) + 0.004
                Ps = Pa[k] + np.array([0, 0, 1.0]) * r0 * 0.6 + np.linspace(0, 0.02, 3)[:, None] * unit(d + 1.4 * np.array([0, 0, 1.0]))
                T, N, Bn = curve_frames(Ps, up=(1, 0, 0))
                Vs, Fs, _ = frame_sweep(Ps, N, Bn, np.array([0.006, 0.0035, 0.0005]), ring=5)
                feel.append((Vs, Fs, 0.5))
            for dz in (0.0, 0.016):
                pts2 = front + np.array([[0.0, sy * 0.015, -0.04], [0.1, sy * 0.025, -0.02 + dz], [0.17, sy * 0.035, -0.02 + 2 * dz]])
                Vb, Fb, ub = limb(pts2, [0.007, 0.004, 0.0012], ring=6)
                legs.append((Vb, Fb, ub * 0.2))
    else:
        P = front + np.array([[-0.01, 0, 0.0], [0.04, 0, 0.004], [0.08, 0, 0.006]])
        T, N, Bn = curve_frames(P)
        Vr, Fr, _ = frame_sweep(P, N, Bn, np.array([0.016, 0.008, 0.001]), ring=8)
        sh.append((Vr, Fr, 0.0))
        for sy in (-1, 1):
            sw = 0.025 * math.sin(TAU * f + sy)
            pts = front + np.array([[-0.01, sy * 0.03, 0.0], [0.08, sy * 0.06, 0.05], [0.16, sy * 0.09, 0.13 + sw],
                                    [0.16, sy * 0.12, 0.22 + sw], [0.06, sy * 0.14, 0.28 + sw], [-0.1, sy * 0.15, 0.3 + sw]])
            Va, Fa, ua = limb(pts, [0.01, 0.006, 0.004, 0.003, 0.002, 0.001], ring=8)
            feel.append((Va, Fa, ua))
            for dz in (0.0, 0.012):
                pts2 = front + np.array([[0.0, sy * 0.012, -0.03], [0.08, sy * 0.02, -0.01 + dz], [0.13, sy * 0.028, -0.005 + 2 * dz]])
                Vb, Fb, ub = limb(pts2, [0.005, 0.003, 0.0012], ring=6)
                feel.append((Vb, Fb, ub))
            # the claws: a heavy crusher on the near side, a slimmer cutter beyond
            big = 1.12 if sy < 0 else 0.92
            arm = front + np.array([[-0.08, sy * 0.06, -0.06], [0.0, sy * 0.13, -0.07], [0.08, sy * 0.15, -0.05], [0.14, sy * 0.14, -0.03]])
            Vc, Fc, uc = limb(arm, [0.022, 0.028, 0.03, 0.032], ring=10)
            sh.append((Vc, Fc, 0.0))
            pc = front + np.array([0.25, sy * 0.13, -0.02])
            Vp, Fp = ellipsoid(pc, (0.12 * big, 0.052 * big, 0.058 * big), segs=28)
            sh.append((Vp, Fp, 0.0))
            # the two fingers of the pincer: they curve toward each other to sharp tips, apart
            for fz, ang in ((-0.03, 0.1), (0.03, -0.1 + 0.07 * math.sin(TAU * f))):
                base = pc + np.array([0.085 * big, 0, fz * big])
                t = np.linspace(0, 1, 9)
                Pf = base + np.stack([t * 0.15 * big, -sy * 0.01 * t, (np.sin(ang) * t - np.sign(fz) * 0.32 * t ** 2) * 0.15 * big], 1)
                T, N, Bn = curve_frames(Pf)
                Vf, Ff, _ = frame_sweep(Pf, N, Bn, (0.024 * (1 - t) ** 0.8 + 0.002) * big, ring=12, rb=0.75)
                sh.append((Vf, Ff, 0.0))
    # walking legs, alternate sets stepping together
    nlegs = LB_LEGS if spiny else LB_LEGS[1:]
    for sy in (-1, 1):
        for k, xb0 in enumerate(nlegs):
            off = (k % 2) * 0.5 + (0.5 if sy > 0 else 0.0) + 0.06 * k
            ph = TAU * (f + off)
            dx = 0.045 * math.cos(ph)
            lift = 0.035 * max(0.0, math.sin(ph))
            reach = 0.05 - 0.035 * k
            r0 = (0.02 if k == 0 and spiny else 0.016)
            pts = [(xb0, sy * 0.05, Z - 0.06), (xb0 + reach * 0.5 + dx * 0.4, sy * 0.15, Z + 0.0 + lift * 0.5),
                   (xb0 + reach * 0.9 + dx * 0.8, sy * 0.19, 0.08 + lift),
                   (xb0 + reach + dx, sy * 0.2, 0.0 + lift)]
            Vl, Fl, ul = limb(pts, [r0, r0 * 0.8, r0 * 0.6, r0 * 0.25], ring=8)
            legs.append((Vl, Fl, ul))
    for sy in (-1, 1):
        P = front + np.array([[-0.02, sy * 0.025, 0.02], [0.0, sy * 0.04, 0.045]])
        T, N, Bn = curve_frames(P, up=(1, 0, 0))
        Vs, Fs, _ = frame_sweep(P, N, Bn, 0.01, ring=8)
        sh.append((Vs, Fs, 0.0))
        g = unit(np.array([0.5, sy * 0.8, 0.3]))
        eyes.append(eye_part(front + np.array([0.004, sy * 0.045, 0.054]), 0.016, g, mats['eye'], name=f'eye{sy}'))
    Vs_, Fs_, Es_ = merge(sh)
    Vl_, Fl_, El_ = merge(legs)
    Vf_, Ff_, Ef_ = merge(feel)
    return [part(Vs_, Fs_, mats['shell'], 'shell', Es_), part(Vl_, Fl_, mats['legs'], 'legs', El_, subsurf=0),
            part(Vf_, Ff_, mats['feel'], 'feelers', Ef_, subsurf=0)] + eyes


register('lobster', (96, 42), 12, 14, lb_materials, lb_build, lambda i: dict(f=i / 12))
register('blueLobster', (90, 40), 12, 14, lb_materials, lb_build, lambda i: dict(f=i / 12))


# ------------------------------------------------------------ sea urchins
# 'urchin': a long-spined black urchin (blue spots, an orange-ringed top); 'purpleUrchin':
# a purple urchin, short dense spines. The spines sway in waves.

def fib_dirs(n, zmin=-1.0):
    i = np.arange(n) + 0.5
    z = 1 - 2 * i / n
    r = np.sqrt(1 - z * z)
    th = math.pi * (1 + 5 ** 0.5) * i
    d = np.stack([r * np.cos(th), r * np.sin(th), z], 1)
    return d[d[:, 2] > zmin]


def ur_materials(look, tmp):
    if look == 'urchin':
        def blue(nt, v):
            return extra(nt)
        test = skin('ur-test', '#151519', [('#2f86d8', blue)], rough=0.4, coat=0.3, emit=None)
        spine = skin('ur-spine', '#0c0c10', [('#3a3440', lambda nt, v: kit.maprange(nt, extra(nt), 0.0, 0.2))],
                     rough=0.3, coat=0.5, coat_rough=0.15)
        ring = skin('ur-ring', '#3c3a44', [('#b0603a', lambda nt, v: kit.maprange(nt, axis(nt, v, 'Z'), 0.33, 0.36))], rough=0.4, coat=0.3)
    else:
        test = skin('ur-test', '#3b1a4e', rough=0.5, coat=0.2)
        spine = skin('ur-spine', '#5c2a7c', [('#9a6cc0', lambda nt, v: kit.maprange(nt, extra(nt), 0.55, 1.0))],
                     rough=0.38, coat=0.35, sss=0.15)
        ring = skin('ur-ring', '#4a2060', rough=0.5)
    return dict(test=test, spine=spine, ring=ring)


def ur_build(look, mats, f=0.0):
    long = look == 'urchin'
    R, H = (0.2, 0.15) if long else (0.22, 0.13)
    c = np.array([0, 0, H + (0.02 if long else 0.0)])
    V, F = ellipsoid(c, (R, R, H), segs=40)
    blue = np.zeros(len(V))
    if long:
        d = unit(V - c)
        ang = np.arctan2(d[:, 1], d[:, 0])
        rows = np.abs(np.sin(2.5 * ang)) < 0.07
        blue = (rows & (d[:, 2] > 0.62) & (d[:, 2] < 0.9)).astype(float)
        blue *= (np.sin(d[:, 2] * 70) > 0.4)
    parts = [part(V, F, mats['test'], 'test', blue)]
    dirs = fib_dirs(190 if long else 460, zmin=-0.35 if long else -0.2)
    rng = np.random.default_rng(4)
    chunks = []
    for k, d0 in enumerate(dirs):
        base = c + d0 * np.array([R, R, H]) * 0.96
        L = (rng.uniform(0.42, 0.62) if long else rng.uniform(0.12, 0.17)) * (0.8 if d0[2] < -0.1 else 1.0)
        # sway: a wave running round the urchin
        ax = unit(np.cross(d0, (0, 0, 1)) + 1e-6)
        sway = (0.09 if long else 0.06) * math.sin(TAU * f + 3 * math.atan2(d0[1], d0[0]) + 2 * d0[2])
        d = turn(d0[None], np.zeros(3), ax, sway)[0]
        P = base + np.linspace(0, L, 5)[:, None] * d
        T, N, Bn = curve_frames(P, up=(0, 0, 1))
        r0 = 0.011 if long else 0.017
        Vs, Fs, _ = frame_sweep(P, N, Bn, r0 * np.array([1, 0.7, 0.45, 0.25, 0.05]), ring=6)
        u = np.concatenate([np.repeat(np.linspace(0, 1, 5), 6), [0, 1]])
        chunks.append((Vs, Fs, u))
    Vs, Fs, Es = merge(chunks)
    parts.append(part(Vs, Fs, mats['spine'], 'spines', Es, subsurf=0))
    if long:
        Vr, Fr = ellipsoid(c + np.array([0, 0, H * 0.97]), (0.03, 0.03, 0.03), segs=16)
        parts.append(part(Vr, Fr, mats['ring'], 'ring'))
    return parts


register('urchin', (46, 40), 6, 20, ur_materials, ur_build, lambda i: dict(f=i / 6))
register('purpleUrchin', (40, 34), 6, 20, ur_materials, ur_build, lambda i: dict(f=i / 6))


# ------------------------------------------------------------ shells with painted UVs

def uv_mat(name, img, tmp, rough=0.35, coat=0.35, back=None, bump=0.0, sss=0.0):
    """a painted texture on the part's own UVs; `back` colours the inside (back faces)"""
    m, nt, out = kit.material(name)
    uv = node(nt, 'ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    tex = node(nt, 'ShaderNodeTexImage', image=kit.image(img, name + '-c', f'{tmp}/{name}-c.png'),
               extension='REPEAT', interpolation='Cubic')
    link(nt, uv.outputs['UV'], tex.inputs['Vector'])
    col = tex.outputs['Color']
    if back is not None:
        geo = node(nt, 'ShaderNodeNewGeometry')
        col = kit.mix_rgb(nt, geo.outputs['Backfacing'], col, rgba(back))[4]
    p = kit.principled(nt, rough=rough, coat=coat, coat_rough=0.2, sss=sss, sss_scale=0.01)
    link(nt, col, p.inputs['Base Color'])
    if bump:
        sep = node(nt, 'ShaderNodeSeparateXYZ')
        link(nt, uv.outputs['UV'], sep.inputs[0])
        ridges = kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', sep.outputs['X'], 900.0))
        link(nt, kit.bump_from(nt, ridges, bump, 0.002), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def uv_grid(W, H):
    u = (np.arange(W) + 0.5) / W
    v = 1 - (np.arange(H) + 0.5) / H              # image rows run top down; Blender's v runs up
    return np.meshgrid(u, v)


def paint_rgb(img, mask, colour, alpha=1.0):
    col = np.array(kit.srgb8(colour)[0], np.float32)
    m = (np.clip(mask, 0, 1) * alpha)[..., None]
    return img * (1 - m) + col * m


def to8(img):
    return np.concatenate([np.clip(img, 0, 255), np.full(img.shape[:2] + (1,), 255, np.float32)], 2).astype(np.uint8)


def ring_tube(C, e1, e2, r1, r2, ring, cap0=True):
    """sections C + r1 cos(phi) e1 + r2 sin(phi) e2 (one frame per station); the last end
    stays open (an aperture); UVs (station fraction, phi fraction)"""
    n = len(C)
    phi = np.linspace(0, TAU, ring, endpoint=False)
    V = (C[:, None, :] + r1[:, None, None] * np.cos(phi)[None, :, None] * e1[:, None, :]
         + r2[:, None, None] * np.sin(phi)[None, :, None] * e2[:, None, :]).reshape(-1, 3)
    uv = np.stack([np.repeat(np.linspace(0, 1, n), ring), np.tile(phi / TAU, n)], 1)
    F = []
    for i in range(n - 1):
        for j in range(ring):
            k = (j + 1) % ring
            F.append([i * ring + j, i * ring + k, (i + 1) * ring + k, (i + 1) * ring + j])
    if cap0:
        V = np.concatenate([V, C[:1]])
        uv = np.concatenate([uv, [[0, 0]]])
        c = len(V) - 1
        for j in range(ring):
            F.append([c, (j + 1) % ring, j])
    return V, F, uv


def rot_z(V, a):
    c, s = math.cos(a), math.sin(a)
    return V @ np.array([[c, s, 0], [-s, c, 0], [0, 0, 1.0]])


def rot_y(V, a):
    c, s = math.cos(a), math.sin(a)
    return V @ np.array([[c, 0, -s], [0, 1.0, 0], [s, 0, c]])


# ------------------------------------------------------------ the hermit crab
# A turban shell carried on its side, apex back and up; the crab (a red, white-spotted
# hermit) walks out of it toward +x, and hides (h 0 … 1) with its big claw in the door.

def hermit_shell():
    tmax = 3.3 * TAU
    k = math.log(2.3) / TAU
    th = np.linspace(0, tmax, 230)
    R = 0.165 * np.exp(k * (th - tmax))
    C = np.stack([R * np.cos(th), R * np.sin(th), -1.05 * R], 1)
    er = np.stack([np.cos(th), np.sin(th), np.zeros_like(th)], 1)
    ez = np.broadcast_to([0, 0, 1.0], er.shape)
    V, F, uv = ring_tube(C, er, ez, 0.78 * R, 0.78 * R, 28)
    d = unit(C[-1] - C[-2])
    a0 = math.atan2(d[1], d[0])
    X = lambda P: rot_z(rot_y(rot_z(P, -(a0 + math.pi / 2)), -1.15), 0.6)
    V, A, dA = X(V), X(C[-1:])[0], unit(X(d[None])[0])
    lift = -V[:, 2].min() + 0.02
    V[:, 2] += lift
    A = A + np.array([0, 0, lift])
    V = A + (V - A) * 0.72                      # a shell the crab can carry
    return V, F, uv, A, dA


def hermit_materials(look, tmp):
    U, Vv = uv_grid(768, 256)
    img = np.zeros(U.shape + (3,), np.float32) + np.array(kit.srgb8('#e6d9bd')[0], np.float32)
    for v0 in (0.1, 0.2, 0.3, 0.82, 0.9):
        dash = 0.55 + 0.45 * np.sin(U * 260 + v0 * 40)
        img = paint_rgb(img, smoothstep(0.03, 0.012, np.abs(Vv - v0)) * dash, '#7a4526', 0.9)
    flame = smoothstep(0.55, 0.85, np.sin(U * 95 + 2.2 * np.sin(Vv * TAU * 2)))
    img = paint_rgb(img, flame * ((Vv < 0.36) | (Vv > 0.75)), '#9c5a30', 0.55)
    img = paint_rgb(img, smoothstep(0.1, 0.0, U), '#f3ede2', 0.8)          # the worn apex
    shell = uv_mat('hc-shell', to8(img), tmp, rough=0.45, coat=0.4, back='#f1d9cf', bump=0.15)

    def spots(nt, v):
        return kit.maprange(nt, cells(nt, v, 0.018), 0.3, 0.18)

    def rim(nt, v):
        d = cells(nt, v, 0.018)
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, d, 0.42, 0.34), kit.maprange(nt, d, 0.22, 0.3))

    crab = skin('hc-crab', '#b5321c', [('#3a120c', rim), ('#f3ebe2', spots)], rough=0.45, coat=0.35,
                bump=[(lambda nt, v: kit.op(nt, 'SUBTRACT', 1.0, cells(nt, v, 0.008)), 0.4, 0.003)])
    legs = skin('hc-legs', '#c2401f', [('#f2e7dc', lambda nt, v: kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', extra(nt), 20.0)), 0.5, 0.85))],
                rough=0.45, coat=0.3)
    feel = skin('hc-feel', '#e2692c', rough=0.45, coat=0.2)
    return dict(shell=shell, crab=crab, legs=legs, feel=feel, eye=eye_mat('hc-eye', '#1c2a30', pupil=0.5))


def hermit_build(look, mats, f=0.0, h=0.0):
    Vs, Fs, uvs, A, d = hermit_shell()
    rock = 0.03 * math.sin(TAU * f) * (1 - h)
    piv = A.copy()
    shell = Part(turn(Vs, piv, (1, 0, 0), rock), Fs, mats['shell'], uvs, True, 1, 'uv-shell', np.zeros((len(Vs), 2)))
    fwd = unit(np.array([1.0, 0, -0.15]) + 0.4 * d)
    side = np.array([0, -1.0, 0])
    up = np.array([0, 0, 1.0])
    O = A + fwd * 0.02

    def at(x, y, z):
        return O + fwd * x + side * y + up * z

    def hide(P, keep=0.0):
        s = 1 - (0.6 - 0.25 * keep) * h
        return O + (P - O) * s - d * (0.07 - 0.05 * keep) * h

    crab, legs, feel, eyes = [], [], [], []
    # the big claw (near side) and the small one
    for big, sy in ((1.0, 1), (0.6, -1)):
        pc = at(0.07, sy * 0.045, -0.02 - 0.02 * (1 - big))
        Vp, Fp = ellipsoid((0, 0, 0), (0.06 * big, 0.032 * big, 0.045 * big), segs=22)
        Vp = oriented(Vp, pc, fwd, np.cross(up, fwd), up)
        crab.append((hide(Vp, keep=big), Fp, 0.0))
        for fz in (-1, 1):
            t = np.linspace(0, 1, 7)
            Pf = pc + fwd[None] * (0.045 + 0.05 * t[:, None]) * big + up[None] * (fz * 0.016 - fz * 0.02 * t ** 2)[:, None] * big
            T, N, Bn = curve_frames(Pf)
            Vf, Ff, _ = frame_sweep(Pf, N, Bn, (0.016 * (1 - t) + 0.002) * big, ring=8)
            crab.append((hide(Vf, keep=big), Ff, 0.0))
        arm = [at(0.0, sy * 0.02, 0.0), at(0.03, sy * 0.04, -0.02), pc - fwd * 0.04 * big]
        Va, Fa, _ = limb(arm, [0.014, 0.016 * big, 0.018 * big], ring=8, n=4)
        crab.append((hide(Va, keep=big), Fa, 0.0))
    # walking legs: two pairs each side
    for sy in (-1, 1):
        for k in range(2):
            off = (k % 2) * 0.5 + (0.5 if sy > 0 else 0.0)
            ph = TAU * (f + off)
            dx = 0.03 * math.cos(ph) * (1 - h)
            lift = 0.025 * max(0.0, math.sin(ph)) * (1 - h)
            pts = [at(0.02, sy * 0.03, -0.03), at(0.07 + 0.03 * k + dx * 0.5, sy * (0.09 + 0.02 * k), 0.03 + lift * 0.5),
                   at(0.11 + 0.04 * k + dx, sy * (0.1 + 0.02 * k), -0.04 + lift)]
            foot = pts[-1].copy()
            foot[2] = 0.0 + lift
            pts.append(foot + fwd * 0.02)
            Vl, Fl, ul = limb(pts, [0.013, 0.011, 0.008, 0.002], ring=8)
            legs.append((hide(Vl), Fl, ul))
    # eye stalks and antennae
    for sy in (-1, 1):
        base = at(0.05, sy * 0.016, 0.03)
        tip = at(0.085, sy * 0.028, 0.105)
        Vs2, Fs2, _ = limb([base, (base + tip) / 2 + up * 0.005, tip], [0.008, 0.007, 0.006], ring=8, n=3)
        crab.append((hide(Vs2), Fs2, 0.0))
        g = unit(fwd + side * sy * 0.6 * -1 + up * 0.2)
        Ve, Fe, uv = eyeball(hide(tip[None])[0] + up * 0.008, 0.013, g)
        eyes.append(Part(Ve, Fe, mats['eye'], uv, True, 1, f'eye{sy}', np.zeros((len(Ve), 2))))
        sw = 0.02 * math.sin(TAU * f + sy)
        ant = [at(0.06, sy * 0.01, 0.02), at(0.14, sy * 0.03, 0.09 + sw), at(0.24, sy * 0.06, 0.12 + sw), at(0.32, sy * 0.08, 0.1 + 2 * sw)]
        Va, Fa, ua = limb(ant, [0.004, 0.003, 0.002, 0.001], ring=6)
        feel.append((hide(Va), Fa, ua))
    Vc, Fc, Ec = merge(crab)
    Vl, Fl, El = merge(legs)
    Vf, Ff, Ef = merge(feel)
    return [shell, part(Vc, Fc, mats['crab'], 'crab', Ec), part(Vl, Fl, mats['legs'], 'legs', El, subsurf=0),
            part(Vf, Ff, mats['feel'], 'feelers', Ef, subsurf=0)] + eyes


def hermit_args(i):
    if i < 8:
        return dict(f=i / 8, h=0.0)
    return dict(f=0.0, h=(i - 7) / 4)


register('hermit', (46, 40), 12, 14, hermit_materials, hermit_build, hermit_args)


# ------------------------------------------------------------ the nautilus
# A coiled, tiger-striped shell (coiled in the picture plane) with its hood and a fringe of
# tentacles reaching out of the aperture to the right; the tentacles sway.

def nautilus_shell():
    k = math.log(3.2) / TAU
    th = np.linspace(-2.6 * TAU, 0, 260)
    R = 0.3 * np.exp(k * th)
    C = np.stack([R * np.cos(th), np.zeros_like(th), R * np.sin(th)], 1)
    er = np.stack([np.cos(th), np.zeros_like(th), np.sin(th)], 1)
    ey = np.broadcast_to([0, 1.0, 0], er.shape)
    V, F, uv = ring_tube(C, er, ey, 0.62 * R, 0.6 * R, 32)
    t = unit(C[-1] - C[-2])
    delta = -0.35 - math.atan2(t[2], t[0])
    cs, sn = math.cos(delta), math.sin(delta)

    def rot(P):
        return np.stack([P[:, 0] * cs - P[:, 2] * sn, P[:, 1], P[:, 0] * sn + P[:, 2] * cs], 1)

    V = rot(V)
    A = rot(C[-1:])[0]
    d = unit(rot(t[None])[0])
    return V, F, uv, A, d, 0.62 * R[-1]


def nautilus_materials(look, tmp):
    U, Vv = uv_grid(1024, 256)
    img = np.zeros(U.shape + (3,), np.float32) + np.array(kit.srgb8('#efe4cf')[0], np.float32)
    wav = np.sin(U * TAU * 17 + 1.4 * np.sin(Vv * TAU) + 0.6 * np.sin(Vv * TAU * 3))
    stripe = smoothstep(0.15, 0.45, wav) * smoothstep(0.86, 0.7, U)
    img = paint_rgb(img, stripe, '#8d4a22', 0.95)
    img = paint_rgb(img, smoothstep(0.2, 0.0, np.abs(Vv - 0.5) - 0.18) * smoothstep(0.86, 0.7, U), '#efe4cf', 0.5)
    shell = uv_mat('na-shell', to8(img), tmp, rough=0.32, coat=0.5, back='#e8e1dc', bump=0.1)

    def spots(nt, v):
        return kit.maprange(nt, cells(nt, v, 0.035), 0.32, 0.2)

    hood = skin('na-hood', '#8c4a2a', [('#f0dcc4', spots)], rough=0.55, coat=0.2,
                bump=[(lambda nt, v: noise(nt, v, 0.01, 3), 0.5, 0.004)])
    tent = skin('na-tent', '#efdccb', [('#d9b49a', lambda nt, v: kit.maprange(nt, extra(nt), 0.4, 1.0))], rough=0.5, sss=0.3)
    return dict(shell=shell, hood=hood, tent=tent, eye=eye_mat('na-eye', '#0b0b0b', pupil=0.2, ring='#0b0b0b'))


def nautilus_build(look, mats, f=0.0):
    V, F, uv, A, d, r_ap = nautilus_shell()
    up = unit(np.cross(d, (0, 1.0, 0)))
    if up[2] < 0:
        up = -up
    parts = [Part(V, F, mats['shell'], uv, True, 1, 'uv-shell', np.zeros((len(V), 2)))]
    O = A - d * 0.03
    Vh, Fh = ellipsoid((0, 0, 0), (0.15, 0.19, 0.07), segs=28)
    Vh = oriented(Vh, O + up * r_ap * 0.55 + d * 0.02, d, (0, 1.0, 0), up)
    parts.append(part(Vh, Fh, mats['hood'], 'hood'))
    rng = np.random.default_rng(6)
    chunks = []
    for k in range(34):
        y = rng.uniform(-0.12, 0.12)
        z = rng.uniform(-0.6, 0.25) * r_ap
        L = rng.uniform(0.15, 0.25)
        spread = np.array([0, y * 1.6, 0]) + up * (z * 1.2)
        t = np.linspace(0, 1, 10)
        wav = 0.03 * np.sin(TAU * f + k * 0.7 + 4 * t) * t
        P = (O + d[None] * 0.05 + np.array([0, y, 0])[None] + up[None] * z
             + (d[None] + spread[None] * 1.5) * (L * t)[:, None] + up[None] * (wav - 0.06 * t ** 2)[:, None])
        T, N, Bn = curve_frames(P, up=(0, 1.0, 0))
        Vt, Ft, _ = frame_sweep(P, N, Bn, 0.0085 * (1 - 0.6 * t) + 0.002, ring=6)
        chunks.append((Vt, Ft, np.concatenate([np.repeat(t, 6), [0, 1]])))
    Vt, Ft, Et = merge(chunks)
    parts.append(part(Vt, Ft, mats['tent'], 'tentacles', Et, subsurf=0))
    g = unit(np.array([0.4, -0.9, 0.0]))
    parts.append(eye_part(O + up * r_ap * 0.05 + np.array([0, -0.14, 0]) + d * 0.02, 0.026, g, mats['eye']))
    return parts


register('nautilus', (66, 60), 6, 6, nautilus_materials, nautilus_build, lambda i: dict(f=i / 6))


# ------------------------------------------------------------ squid and cuttlefish
# Side view, mantle to the right, arms trailing to the left; the fins ripple.

def squid_materials(look, tmp):
    cuttle = look == 'cuttle'

    def dots(nt, v):
        upper = kit.maprange(nt, axis(nt, v, 'Z'), -0.02, 0.04)
        return kit.op(nt, 'MULTIPLY', kit.maprange(nt, cells(nt, v, 0.011), 0.42, 0.24), upper)

    def zebra(nt, v):
        upper = kit.maprange(nt, axis(nt, v, 'Z'), 0.02, 0.06)
        bars = kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'ADD', kit.op(nt, 'MULTIPLY', axis(nt, v, 'X'), 70.0),
                                                       kit.op(nt, 'MULTIPLY', noise(nt, v, 0.05, 2), 4.0))), 0.35, 0.7)
        return kit.op(nt, 'MULTIPLY', bars, upper)

    def mottle(nt, v):
        return kit.maprange(nt, noise(nt, v, 0.035, 4, 0.6), 0.45, 0.62, smooth=True)

    def rim(nt, v):
        return extra(nt)

    if cuttle:
        body = skin('sq-body', '#8c6a4c', [('#4f3726', mottle), ('#ece2d2', zebra), ('#f1ebe0', rim)],
                    rough=0.45, coat=0.25, sss=0.2, bump=[(lambda nt, v: noise(nt, v, 0.008, 2), 0.35, 0.003)])
    else:
        body = skin('sq-body', '#e8c6b8', [('#8e2f1c', dots), ('#b0503a', lambda nt, v: kit.op(nt, 'MULTIPLY', mottle(nt, v), 0.6))],
                    rough=0.3, coat=0.5, sss=0.45, sss_scale=0.02)
    eye = eye_mat('sq-eye', '#c9d8d2' if not cuttle else '#d8c890', pupil=0.62, bar=cuttle)
    return dict(body=body, eye=eye)


def squid_build(look, mats, f=0.0):
    cuttle = look == 'cuttle'
    parts, chunks = [], []
    if cuttle:
        xs = np.linspace(0.0, 0.5, 40)
        top = prof(xs, [(0, 0.075), (0.1, 0.09), (0.3, 0.088), (0.44, 0.055), (0.5, 0.012)])
        bot = top * 0.7
        b = prof(xs, [(0, 0.09), (0.1, 0.11), (0.3, 0.108), (0.44, 0.07), (0.5, 0.015)])
        V, F = tube(np.stack([xs, np.zeros_like(xs)], 1), top, b, ring=36, a_bot=bot)
        chunks.append((V, F, 0.0))
        # the fin skirt round the mantle, rippling
        ox = np.concatenate([xs, xs[::-1]])
        oy = np.concatenate([-(b + 0.032), (b + 0.032)[::-1]])
        outline = np.stack([ox, oy], 1)[::3]
        Vs, Fs = plate(kit.catmull(outline, n=3), 0.003, -0.012)
        bb = np.interp(Vs[:, 0], xs, b)
        rimw = smoothstep(0.0, 0.03, np.abs(Vs[:, 1]) - bb)
        Vs[:, 2] += 0.014 * np.sin(TAU * f * 2 - 34 * Vs[:, 0] + np.sign(Vs[:, 1])) * rimw
        chunks.append((Vs, Fs, smoothstep(0.012, 0.03, np.abs(Vs[:, 1]) - bb)))
        hx = np.linspace(-0.11, 0.02, 14)
        ha = prof(hx, [(-0.11, 0.045), (-0.06, 0.062), (0.0, 0.06), (0.02, 0.065)])
        Vh, Fh = tube(np.stack([hx, np.zeros_like(hx)], 1), ha, ha * 1.25, ring=28)
        chunks.append((Vh, Fh, 0.0))
        eye_x, eye_y, eye_z, eye_r = -0.045, 0.072, 0.022, 0.03
        arms = [(-0.11, a, 0.12, 0.017) for a in np.linspace(0, TAU, 8, endpoint=False)]
    else:
        xs = np.linspace(0.0, 0.64, 44)
        a = prof(xs, [(0, 0.058), (0.08, 0.066), (0.3, 0.06), (0.5, 0.036), (0.64, 0.004)])
        V, F = tube(np.stack([xs, np.zeros_like(xs)], 1), a, a * 0.96, ring=32)
        chunks.append((V, F, 0.0))
        fin = [(0.34, 0.0), (0.5, -0.12), (0.645, 0.0), (0.5, 0.12)]
        Vs, Fs = plate(kit.catmull(fin, n=5), 0.003, 0.004)
        Vs[:, 2] += 0.02 * np.sin(TAU * f - 16 * Vs[:, 0]) * (np.abs(Vs[:, 1]) / 0.12) ** 1.5
        chunks.append((Vs, Fs, 0.0))
        hx = np.linspace(-0.13, 0.01, 14)
        ha = prof(hx, [(-0.13, 0.03), (-0.07, 0.045), (0.0, 0.04), (0.01, 0.05)])
        Vh, Fh = tube(np.stack([hx, np.zeros_like(hx)], 1), ha, ha * 1.1, ring=24)
        chunks.append((Vh, Fh, 0.0))
        eye_x, eye_y, eye_z, eye_r = -0.065, 0.043, 0.008, 0.03
        arms = [(-0.13, a, 0.18, 0.012) for a in np.linspace(0, TAU, 8, endpoint=False)]
        arms += [(-0.13, 0.3, 0.32, 0.007), (-0.13, -0.3, 0.32, 0.007)]
    for k, (x0, ang, L, r0) in enumerate(arms):
        o = np.array([0, math.cos(ang), math.sin(ang)])
        t = np.linspace(0, 1, 14)
        sw = 0.025 * np.sin(TAU * f + k * 0.8 + 3 * t) * t
        lift = (0.05 * t ** 2 if (cuttle and k in (1, 2)) else 0.0)
        P = np.array([x0, 0, 0]) + np.stack([-L * t, o[1] * (0.02 + 0.03 * t), o[2] * (0.02 + 0.025 * t) + sw + lift], 1)
        T, N, Bn = curve_frames(P, up=(0, 0, 1))
        rr = r0 * (1 - 0.85 * t) + 0.0015
        if len(arms) > 8 and k >= 8:
            rr = rr + 0.006 * np.exp(-((t - 0.85) / 0.08) ** 2)          # the tentacle clubs
        Va, Fa, _ = frame_sweep(P, N, Bn, rr, ring=8)
        chunks.append((Va, Fa, 0.0))
    Vb, Fb, Eb = merge(chunks)
    parts.append(part(Vb, Fb, mats['body'], 'body', Eb))
    for sy in (-1, 1):
        g = unit(np.array([-0.15, sy * 0.95, 0.1]))
        parts.append(eye_part(np.array([eye_x, sy * eye_y, eye_z]), eye_r, g, mats['eye'], name=f'eye{sy}'))
    return parts


register('squid', (120, 52), 8, 20, squid_materials, squid_build, lambda i: dict(f=i / 8))
register('cuttle', (100, 44), 8, 20, squid_materials, squid_build, lambda i: dict(f=i / 8))


# ------------------------------------------------------------ the cleaner shrimp
# Side view facing +x: a humped, banded body (a red band with a white stripe along the
# back over yellow flanks), long white antennae, white legs; swimmerets beat.

def shrimp_materials(look, tmp):
    def band(nt, v):
        return kit.maprange(nt, extra(nt), 0.4, 0.55)

    def stripe(nt, v):
        return kit.maprange(nt, extra(nt), 0.9, 0.96)

    def under(nt, v):
        return kit.maprange(nt, extra(nt), -0.3, -0.7)

    body = skin('sh-body', '#eaa53e', [('#c81a16', band), ('#fbf7f2', stripe), ('#f3d9b8', under)],
                rough=0.3, coat=0.5, sss=0.45, sss_scale=0.02)
    white = skin('sh-white', '#f6f1ea', rough=0.4, coat=0.2, sss=0.3)
    return dict(body=body, white=white, eye=eye_mat('sh-eye', '#0c0c0c', pupil=0.2, ring='#0c0c0c'))


def shrimp_build(look, mats, f=0.0):
    Z = 0.17
    sh, wh = [], []
    xs = np.linspace(0.03, 0.31, 26)
    a = prof(xs, [(0.03, 0.064), (0.14, 0.072), (0.25, 0.06), (0.31, 0.034)])
    zc = Z + 0.012 * (xs - 0.03) / 0.28
    V, F = tube(np.stack([xs, zc], 1), a, a * 0.85, ring=28)
    sh.append((V, F, tube_side(len(xs), 28)))
    P = np.array([[0.29, 0, Z + 0.028], [0.34, 0, Z + 0.04], [0.38, 0, Z + 0.05]])
    T, N, Bn = curve_frames(P)
    Vr, Fr, _ = frame_sweep(P, N, Bn, np.array([0.008, 0.005, 0.0008]), ring=6)
    sh.append((Vr, Fr, 0.9))
    sp = kit.catmull([(0.05, Z), (-0.05, Z + 0.035), (-0.15, Z + 0.04), (-0.24, Z + 0.012), (-0.31, Z - 0.04), (-0.35, Z - 0.1)],
                     n=6, closed=False)
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(sp, axis=0), axis=1))])
    cuts = np.linspace(0, s[-1], 7)
    rk = [0.064, 0.06, 0.054, 0.047, 0.04, 0.032]
    for k in range(6):
        ss = np.linspace(cuts[k + 1], max(cuts[k] - 0.012, 0), 7)       # run toward +x: 'a' is up
        px = np.interp(ss, s, sp[:, 0])
        pz = np.interp(ss, s, sp[:, 1])
        rr = rk[k] * (1 + 0.1 * np.linspace(0, 1, 7))
        V, F = tube(np.stack([px, pz], 1), rr, rr * 0.85, ring=24)
        sh.append((V, F, tube_side(len(px), 24)))
    end = sp[-1]
    tdir = unit(np.array([sp[-1][0] - sp[-3][0], 0, sp[-1][1] - sp[-3][1]]))
    fan = [(0, -0.02), (0.07, -0.035), (0.1, -0.012), (0.1, 0.012), (0.07, 0.035), (0, 0.02)]
    for ang in (0.0, 0.5, -0.5):
        Vp, Fp = plate(kit.catmull(fan, n=4), 0.003, 0.0)
        Vp = turn(Vp, np.zeros(3), (0, 0, 1), ang * 0.7)
        Vp = turn(Vp, np.zeros(3), (1, 0, 0), ang * 0.3)
        pitch = math.atan2(-tdir[2], tdir[0])
        Vp = turn(Vp, np.zeros(3), (0, 1, 0), pitch)
        sh.append((Vp + np.array([end[0], 0, end[1]]), Fp, 0.5))
    # legs, swimmerets, antennae
    for sy in (-1, 1):
        for k, xb in enumerate([0.27, 0.22, 0.17, 0.12, 0.07]):
            ph = TAU * (f + 0.15 * k + (0.5 if sy > 0 else 0))
            dx = 0.012 * math.cos(ph)
            pts = [(xb, sy * 0.02, Z - 0.04), (xb + 0.02 + dx, sy * 0.06, Z - 0.05), (xb + 0.035 + dx, sy * 0.075, 0.0)]
            Vl, Fl, _ = limb(pts, [0.006, 0.004, 0.0015], ring=6, n=4)
            wh.append((Vl, Fl, 0.0))
        for k in range(5):
            j = int(len(sp) * (0.12 + 0.16 * k))
            base = np.array([sp[j][0], sy * 0.02, sp[j][1] - rk[k] * 0.75])
            beat = 0.35 * math.sin(TAU * f * 2 + k * 0.9)
            d = unit(np.array([math.sin(beat), sy * 0.2, -1.0]))
            Pp = base + np.linspace(0, 0.045, 4)[:, None] * d
            T, N, Bn = curve_frames(Pp, up=(1, 0, 0))
            Vp, Fp, _ = frame_sweep(Pp, N, Bn, np.array([0.006, 0.005, 0.004, 0.001]), ring=6, rb=0.4)
            sh.append((Vp, Fp, -0.6))
        sw = 0.04 * math.sin(TAU * f + sy)
        long = [(0.3, sy * 0.014, Z + 0.03), (0.38, sy * 0.03, Z + 0.09), (0.46, sy * 0.06, Z + 0.2 + sw),
                (0.44, sy * 0.09, Z + 0.32 + sw), (0.32, sy * 0.11, Z + 0.4 + sw), (0.12, sy * 0.12, Z + 0.43 + 1.5 * sw)]
        Va, Fa, _ = limb(long, [0.005, 0.003, 0.0025, 0.002, 0.0015, 0.001], ring=6)
        wh.append((Va, Fa, 0.0))
        short = [(0.31, sy * 0.01, Z + 0.02), (0.39, sy * 0.02, Z + 0.04), (0.47, sy * 0.03, Z + 0.06 - sw)]
        Vb, Fb, _ = limb(short, [0.004, 0.002, 0.001], ring=6)
        wh.append((Vb, Fb, 0.0))
    eyes = []
    for sy in (-1, 1):
        g = unit(np.array([0.5, sy * 0.85, 0.2]))
        eyes.append(eye_part(np.array([0.305, sy * 0.032, Z + 0.035]), 0.016, g, mats['eye'], name=f'eye{sy}'))
    Vs, Fs, Es = merge(sh)
    Vw, Fw, Ew = merge(wh)
    return [part(Vs, Fs, mats['body'], 'body', Es), part(Vw, Fw, mats['white'], 'white', Ew, subsurf=0)] + eyes


register('shrimp', (44, 28), 6, 12, shrimp_materials, shrimp_build, lambda i: dict(f=i / 6))


# ------------------------------------------------------------ nudibranchs
# nudiA: a Spanish shawl (purple, orange cerata, red rhinophores); nudiB: a pink
# chromodorid with a white frilled mantle edge and a gill plume. Facing +x.

def nudi_materials(look, tmp):
    if look == 'nudiA':
        body = skin('nu-body', '#5b2bcc', [('#7c50e0', lambda nt, v: kit.maprange(nt, noise(nt, v, 0.03, 2), 0.45, 0.7))],
                    rough=0.35, coat=0.4, sss=0.4, sss_scale=0.02)
        ceras = skin('nu-ceras', '#ff7f1a', [('#ffd08a', lambda nt, v: kit.maprange(nt, extra(nt), 0.6, 1.0))],
                     rough=0.3, coat=0.45, sss=0.5, sss_scale=0.02)
        horns = skin('nu-horns', '#c62e1c', rough=0.35, coat=0.4, sss=0.3)
    else:
        body = skin('nu-body', '#ee5a8b', [('#ffffff', lambda nt, v: kit.maprange(nt, cells(nt, v, 0.03), 0.18, 0.1))],
                    rough=0.35, coat=0.45, sss=0.4, sss_scale=0.02)
        ceras = skin('nu-ceras', '#fff6f2', [('#ff4f86', lambda nt, v: kit.maprange(nt, extra(nt), 0.6, 1.0))],
                     rough=0.35, coat=0.4, sss=0.5)
        horns = skin('nu-horns', '#ff7aa2', [('#ffffff', lambda nt, v: kit.maprange(nt, extra(nt), 0.5, 0.9))], rough=0.35, coat=0.4)
    return dict(body=body, ceras=ceras, horns=horns)


def nudi_build(look, mats, f=0.0):
    rng = np.random.default_rng(12)
    body, ceras, horns = [], [], []
    if look == 'nudiA':
        xs = np.linspace(-0.4, 0.36, 44)
        a = prof(xs, [(-0.4, 0.004), (-0.3, 0.024), (-0.1, 0.038), (0.2, 0.043), (0.33, 0.038), (0.36, 0.018)])
        crawl = 0.004 * np.sin(TAU * f - xs * 12)
        V, F = tube(np.stack([xs, 0.04 + crawl], 1), a, a * 1.2, ring=26, a_bot=a * 0.75)
        body.append((V, F, 0.0))
        for x0 in np.linspace(-0.28, 0.2, 7):
            aa = np.interp(x0, xs, a)
            for k in range(8):
                th = math.pi / 2 + (k / 7 - 0.5) * 2.2 + rng.uniform(-0.1, 0.1)
                base = np.array([x0 + rng.uniform(-0.015, 0.015), -aa * 1.1 * math.cos(th), 0.04 + aa * 0.9 * math.sin(th)])
                out = unit(np.array([-0.25, -math.cos(th) * 1.2, math.sin(th) + 0.4]))
                sway = 0.25 * math.sin(TAU * f + x0 * 9 + k * 0.4)
                out = turn(out[None], np.zeros(3), (1, 0, 0), sway)[0]
                L = rng.uniform(0.065, 0.1)
                t = np.linspace(0, 1, 6)
                Pc = base + out[None] * (L * t)[:, None] + np.array([-0.02, 0, 0])[None] * (t ** 2)[:, None]
                T, N, Bn = curve_frames(Pc, up=(1, 0, 0))
                Vc, Fc, _ = frame_sweep(Pc, N, Bn, 0.011 * (1 - 0.35 * t), ring=8)
                ceras.append((Vc, Fc, np.concatenate([np.repeat(t, 8), [0, 1]])))
        for sy in (-1, 1):
            Ph = np.array([[0.3, sy * 0.018, 0.07], [0.29, sy * 0.024, 0.1], [0.27, sy * 0.03, 0.13]])
            T, N, Bn = curve_frames(Ph, up=(1, 0, 0))
            Vh, Fh, _ = frame_sweep(Ph, N, Bn, np.array([0.008, 0.011, 0.007]), ring=8)
            horns.append((Vh, Fh, 1.0))
            sw = 0.015 * math.sin(TAU * f + sy)
            Po = np.array([[0.35, sy * 0.02, 0.035], [0.41, sy * 0.05, 0.035 + sw], [0.46, sy * 0.08, 0.03 + 2 * sw]])
            T, N, Bn = curve_frames(Po)
            Vo, Fo, _ = frame_sweep(Po, N, Bn, np.array([0.009, 0.006, 0.002]), ring=8)
            body.append((Vo, Fo, 0.0))
    else:
        xs = np.linspace(-0.34, 0.34, 40)
        a = prof(xs, [(-0.34, 0.01), (-0.25, 0.045), (0.0, 0.062), (0.25, 0.05), (0.34, 0.012)])
        b = prof(xs, [(-0.34, 0.02), (-0.25, 0.08), (0.0, 0.1), (0.25, 0.085), (0.34, 0.025)])
        V, F = tube(np.stack([xs, np.full_like(xs, 0.045)], 1), a, b, ring=30, a_bot=a * 0.6)
        body.append((V, F, 0.0))
        out = np.stack([np.concatenate([xs, xs[::-1]]), np.concatenate([-(b + 0.022), (b + 0.022)[::-1]])], 1)[::2]
        Vf, Ff = plate(kit.catmull(out, n=3), 0.0025, 0.03)
        bb = np.interp(Vf[:, 0], xs, b)
        rim = smoothstep(0.0, 0.022, np.abs(Vf[:, 1]) - bb)
        ang = np.arctan2(Vf[:, 1], Vf[:, 0] * 0.5)
        Vf[:, 2] += 0.008 * np.sin(ang * 14 + TAU * f) * rim
        ceras.append((Vf, Ff, 0.0))
        for k in range(9):
            ang = k / 9 * TAU
            base = np.array([-0.2 + 0.035 * math.cos(ang), 0.035 * math.sin(ang), 0.1])
            out = unit(np.array([math.cos(ang) * 0.6 - 0.3, math.sin(ang) * 0.6, 1.0]))
            pulse = 1 + 0.12 * math.sin(TAU * f + k)
            t = np.linspace(0, 1, 6)
            Pg = base + out[None] * (0.07 * pulse * t)[:, None] + np.stack([np.cos([ang] * 6), np.sin([ang] * 6), np.zeros(6)], 1) * (0.02 * t ** 2)[:, None]
            T, N, Bn = curve_frames(Pg, up=(1, 0, 0))
            Vg, Fg, _ = frame_sweep(Pg, N, Bn, 0.01 * (1 - 0.7 * t) + 0.002, ring=8, rb=0.45)
            horns.append((Vg, Fg, np.concatenate([np.repeat(t, 8), [0, 1]])))
        for sy in (-1, 1):
            Ph = np.array([[0.24, sy * 0.035, 0.09], [0.26, sy * 0.04, 0.12], [0.27, sy * 0.045, 0.15]])
            T, N, Bn = curve_frames(Ph, up=(1, 0, 0))
            Vh, Fh, _ = frame_sweep(Ph, N, Bn, np.array([0.009, 0.011, 0.006]), ring=8)
            horns.append((Vh, Fh, np.concatenate([np.repeat([0, 0.6, 1.0], 8), [0, 1]])))
    Vb, Fb, Eb = merge(body)
    Vc, Fc, Ec = merge(ceras)
    Vh, Fh, Eh = merge(horns)
    return [part(Vb, Fb, mats['body'], 'body', Eb), part(Vc, Fc, mats['ceras'], 'ceras', Ec, subsurf=1),
            part(Vh, Fh, mats['horns'], 'horns', Eh)]


register('nudiA', (54, 24), 6, 22, nudi_materials, nudi_build, lambda i: dict(f=i / 6))
register('nudiB', (46, 20), 6, 22, nudi_materials, nudi_build, lambda i: dict(f=i / 6))


# ------------------------------------------------------------ garden eels
# A thin eel standing out of its burrow in a sand mound, head turned to the current (+x),
# swaying; it slides down into the hole to hide. 'garden': spotted; 'garden2': banded.

GE_LEN = 0.95


def ge_path(sway):
    pts = np.array([(0, -0.6), (0, -0.3), (0, -0.05), (-0.005, 0.2), (0.0, 0.4), (0.05, 0.56), (0.13, 0.64), (0.21, 0.66)])
    z = np.clip(pts[:, 1], 0, None)
    pts[:, 0] += sway * 0.13 * (z / 0.66) ** 1.6
    pts[:, 1] -= np.abs(sway) * 0.03 * (z / 0.66) ** 2
    P = kit.catmull(pts, n=12, closed=False)
    S = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return P, S


def lay_on(V, s_head, P, S):
    """straight coordinates (x back from the head) laid along a 2D path in XZ"""
    pos = s_head - V[:, 0]
    inside = pos < 0
    pos = np.clip(pos, 0, S[-1])
    Px, Pz = np.interp(pos, S, P[:, 0]), np.interp(pos, S, P[:, 1])
    e = 1e-3
    tx = np.interp(pos + e, S, P[:, 0]) - np.interp(pos - e, S, P[:, 0])
    tz = np.interp(pos + e, S, P[:, 1]) - np.interp(pos - e, S, P[:, 1])
    tl = np.hypot(tx, tz) + 1e-12
    ex, ez = -tx / tl, -tz / tl
    nx, nz = -ez, ex
    k = np.where(inside, 0.0, 1.0)
    return np.stack([Px + k * V[:, 2] * nx, k * V[:, 1], Pz + k * V[:, 2] * nz], 1)


def ge_materials(look, tmp):
    if look == 'garden':
        def dots(nt, v):
            return kit.maprange(nt, cells(nt, v, 0.012), 0.18, 0.1)

        def blots(nt, v):
            x = axis(nt, v, 'X')
            return kit.op(nt, 'ADD', kit.maprange(nt, kit.op(nt, 'ABSOLUTE', kit.op(nt, 'SUBTRACT', x, 0.12)), 0.03, 0.015),
                          kit.maprange(nt, kit.op(nt, 'ABSOLUTE', kit.op(nt, 'SUBTRACT', x, 0.42)), 0.035, 0.018))
        eel = skin('ge-eel', '#f1ede2', [('#16140f', dots), ('#16140f', blots)], rough=0.35, coat=0.4, sss=0.2)
    else:
        def bands(nt, v):
            return kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', axis(nt, v, 'X'), 34.0)), -0.1, 0.15)
        eel = skin('ge-eel', '#f7f2ea', [('#f0702a', bands)], rough=0.35, coat=0.4, sss=0.2)

    def grains(nt, v):
        return kit.maprange(nt, noise(nt, v, 0.01, 3), 0.4, 0.7)

    sand = skin('ge-sand', '#d6c49a', [('#b9a57c', grains), ('#2a2216', lambda nt, v: extra(nt))], rough=0.9,
                bump=[(lambda nt, v: noise(nt, v, 0.006, 3), 0.5, 0.004)])
    return dict(eel=eel, sand=sand, eye=eye_mat('ge-eye', '#c9c09a', pupil=0.72))


GE_MOUND = None


def ge_build(look, mats, out=1.0, sway=0.0):
    global GE_MOUND
    P, S = ge_path(sway)
    s_hole = float(np.interp(0.0, P[:, 1], S))
    s_head = s_hole + out * (S[-1] - s_hole)
    s = np.linspace(0, GE_LEN, 90)
    a = prof(s, [(0, 0.016), (0.02, 0.028), (0.06, 0.033), (0.3, 0.034), (0.8, 0.03), (0.95, 0.01)])
    V0, F = tube(np.stack([s, np.zeros_like(s)], 1), a, a * 0.85, ring=20)
    Ve0 = lay_on(V0, s_head, P, S)
    Ve0[:, 2] = np.maximum(Ve0[:, 2], 0.005)                     # below the sand: tucked inside the mound
    parts = [part(Ve0, F, mats['eel'], 'eel', uvV=V0)]
    for sy in (-1, 1):
        c = np.array([0.03, sy * 0.021, 0.012])
        g = unit(np.array([-0.5, sy * 0.85, 0.2]))
        Ve, Fe, uv = eyeball(c, 0.012, g)
        parts.append(Part(lay_on(Ve, s_head, P, S), Fe, mats['eye'], uv, True, 1, f'eye{sy}', np.zeros((len(Ve), 2))))
    if GE_MOUND is None:
        Vm, Fm = ellipsoid((0, 0, -0.04), (0.24, 0.18, 0.12), segs=40)
        Vm = Vm + np.array([0, 0, 1.0]) * (0.01 * pnoise(Vm, 3, 0.1, octaves=2))[:, None]
        Vm[:, 2] -= 0.04 * np.exp(-(np.hypot(Vm[:, 0], Vm[:, 1]) / 0.05) ** 2)
        Vm[:, 2] = np.maximum(Vm[:, 2], 0.0)                     # it sits flat on the seabed
        dark = smoothstep(0.05, 0.03, np.hypot(Vm[:, 0], Vm[:, 1])) * (Vm[:, 2] > -0.06)
        GE_MOUND = (Vm, Fm, dark)
    Vm, Fm, dark = GE_MOUND
    parts.append(part(Vm, Fm, mats['sand'], 'mound', dark))
    return parts


def ge_args(i):
    if i < 8:
        return dict(out=1.0, sway=math.sin(TAU * i / 8))
    return dict(out=[0.72, 0.45, 0.2, 0.0][i - 8], sway=0.0)


register('garden', (22, 66), 12, 8, ge_materials, ge_build, ge_args)
register('garden2', (22, 66), 12, 8, ge_materials, ge_build, ge_args)


# ------------------------------------------------------------ shared: surfaces of revolution

def stitch(rows):
    """rows of equal length between two single points (the first and last rows) → V, F"""
    segs = len(rows[1])
    V = np.concatenate(rows)
    nr = len(rows) - 2
    F = []
    for j in range(segs):
        k = (j + 1) % segs
        F.append([0, 1 + k, 1 + j])
        for r in range(nr - 1):
            a, b = 1 + r * segs, 1 + (r + 1) * segs
            F.append([a + j, a + k, b + k, b + j])
        last = 1 + (nr - 1) * segs
        F.append([len(V) - 1, last + j, last + k])
    return V, F


def lathe(R, Z, segs=48, rmod=None):
    """the profile (R, Z) turned round the z axis (its first and last points on the axis);
    rmod(phi, i) → a radial factor for profile point i (scallops, lobes)"""
    phi = np.linspace(0, TAU, segs, endpoint=False)
    rows = [np.array([[0.0, 0.0, float(Z[0])]])]
    for i in range(1, len(R) - 1):
        f = rmod(phi, i) if rmod is not None else 1.0
        rows.append(np.stack([R[i] * f * np.cos(phi), R[i] * f * np.sin(phi), np.full(segs, float(Z[i]))], 1))
    rows.append(np.array([[0.0, 0.0, float(Z[-1])]]))
    return stitch(rows)


def row_extra(ex, segs):
    """a value per profile point spread over the lathe() vertices"""
    ex = np.asarray(ex, np.float64)
    return np.concatenate([ex[:1], np.repeat(ex[1:-1], segs), ex[-1:]])


def facing_alpha(lo, hi, blend=0.4):
    """see-through where the surface faces the camera, denser at its edges (jelly)"""
    def f(nt, v):
        lw = node(nt, 'ShaderNodeLayerWeight')
        lw.inputs['Blend'].default_value = blend
        return kit.maprange(nt, lw.outputs['Facing'], 0.0, 1.0, lo, hi)
    return f


# ------------------------------------------------------------ jellyfish
# A moon jelly: a clear bell with four horseshoe gonads seen through it, four frilled
# oral arms and a fringe of fine tentacles. One beat per 12 frames: a quick squeeze,
# then a slow relax while the tentacles trail.

JELLY = {'jelly-af8cff': ('#c7adff', '#8452f2'), 'jelly-ff8ccd': ('#ffb0da', '#ec4b9a'),
         'jelly-78d2ff': ('#a2e0ff', '#2c93e4')}


def jelly_materials(look, tmp):
    pale, deep = JELLY[look]
    bell = skin('je-bell', pale, [('#ffffff', lambda nt, v: kit.maprange(nt, extra(nt), 0.85, 1.0))],
                rough=0.1, coat=0.8, coat_rough=0.04, alpha=facing_alpha(0.1, 0.62), emit=(pale, 0.3))
    gonad = skin('je-gonad', deep, [('#ffffff', lambda nt, v: kit.maprange(nt, noise(nt, v, 0.02, 2), 0.58, 0.8))],
                 rough=0.3, coat=0.4, alpha=0.9, emit=(deep, 0.45))
    arms = skin('je-arms', pale, [(deep, lambda nt, v: kit.maprange(nt, extra(nt), 0.2, 0.9))], rough=0.25, coat=0.4,
                alpha=facing_alpha(0.25, 0.8), emit=(pale, 0.3))
    tent = skin('je-tent', pale, rough=0.3, alpha=0.7, emit=(pale, 0.5))
    return dict(bell=bell, gonad=gonad, arms=arms, tent=tent)


def jelly_squeeze(c):
    return float(smoothstep(0.0, 0.16, c)) if c < 0.16 else float(1 - smoothstep(0.16, 0.82, c))


def jelly_build(look, mats, c=0.0):
    s = jelly_squeeze(c)
    R, H = 0.34 * (1 - 0.22 * s), 0.25 * (1 + 0.3 * s)
    u = np.linspace(0, 1, 20)
    ro = R * np.sin(u * math.pi / 2) ** (0.8 - 0.25 * s)
    zo = H * (1 - u ** (1.7 + 0.8 * s))
    w = np.linspace(1, 0, 14)[1:]
    ri = 0.9 * R * np.sin(w * math.pi / 2) ** 0.8
    zi = 0.5 * H * (1 - w ** 1.6) - 0.005
    Rp = np.concatenate([ro, [R * 0.99, R * 0.93], ri])
    Zp = np.concatenate([zo, [-0.012, -0.01], zi])
    ex = np.concatenate([u, [1.0, 0.95], np.full(len(ri), 0.4)])
    rimw = np.clip((Rp / R - 0.8) / 0.2, 0, 1) ** 2
    segs = 64
    Vb, Fb = lathe(Rp, Zp, segs, rmod=lambda phi, i: 1 + 0.03 * rimw[i] * np.cos(16 * phi))
    parts = [part(Vb, Fb, mats['bell'], 'bell', row_extra(ex, segs))]
    g = R / 0.34
    gon = []
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        b = np.linspace(0.25 * math.pi, 1.75 * math.pi, 18) + a
        P = np.stack([0.1 * g * math.cos(a) + 0.055 * g * np.cos(b), 0.1 * g * math.sin(a) + 0.055 * g * np.sin(b),
                      np.full(18, 0.6 * H)], 1)
        T, N, Bn = curve_frames(P)
        Vg, Fg, _ = frame_sweep(P, N, Bn, 0.016 * (1 - 0.15 * s), ring=8, rb=1.3)
        gon.append((Vg, Fg, 0.0))
    arms = []
    for k in range(4):
        a = k * math.pi / 2
        t = np.linspace(0, 1, 28)
        sway = 0.05 * np.sin(TAU * c - 3.0 * t + k) * t
        rad = 0.035 + 0.07 * t
        P = np.stack([rad * math.cos(a) + sway, rad * math.sin(a) + 0.6 * sway * math.cos(k),
                      0.5 * H - 0.62 * t * (1 - 0.15 * s)], 1)
        T, N, Bn = curve_frames(P, up=(math.cos(a), math.sin(a), 0))
        r = (0.028 - 0.014 * t) * (1 + 0.35 * np.abs(np.sin(t * 22 + k)))
        Va, Fa, _ = frame_sweep(P, N, Bn, r, ring=10, rb=0.45)
        arms.append((Va, Fa, np.concatenate([np.repeat(t, 10), [0, 1]])))
    rng = np.random.default_rng(5)
    ten = []
    for k in range(40):
        a = TAU * (k + 0.5) / 40
        L = 0.5 + 0.3 * rng.random()
        t = np.linspace(0, 1, 14)
        rr = R * (1 + 0.03 * math.cos(16 * a)) * 0.99 * (1 - 0.12 * t) + 0.06 * s * t * (1 - t)
        wx = 0.05 * np.sin(TAU * c - 5 * t + k * 0.7) * t
        wy = 0.035 * np.cos(TAU * c - 4 * t + k * 1.3) * t
        P = np.stack([rr * math.cos(a) + wx, rr * math.sin(a) + wy, -0.01 - L * t], 1)
        T, N, Bn = curve_frames(P, up=(1, 0, 0))
        Vt, Ft, _ = frame_sweep(P, N, Bn, 0.0042 * (1 - 0.6 * t), ring=5)
        ten.append((Vt, Ft, 0.0))
    for name, chunks, sub in (('gonad', gon, 1), ('arms', arms, 1), ('tent', ten, 0)):
        V, F, E = merge(chunks)
        parts.append(part(V, F, mats[name], name, E, subsurf=sub))
    return parts


for _lk in JELLY:
    # see-through skin renders grainy: these sheets are made smaller, from more samples
    register(_lk, (112, 164), 12, 18, jelly_materials, jelly_build, lambda i: dict(c=i / 12), quality=80, alpha_quality=60)


# ------------------------------------------------------------ sea anemones
# Bubble-tip anemones: a short column on the sand, an oral disc, and about fifty
# tentacles with swollen tips that rock together in the water (frames 0-7) and fold in
# as the anemone closes (8-11).

ANEMONE = {'anemone-ff7896': ('#ff6f93', '#ffe2ea', '#c2566f', (150, 160)),
           'anemone-8ce6be': ('#6fe0ac', '#effff7', '#4c8c72', (130, 140)),
           'anemone-ffaa5a': ('#ff9d45', '#fff1d6', '#bd6a34', (150, 160))}


def anemone_materials(look, tmp):
    col, tip, stem, _ = ANEMONE[look]
    tent = skin('an-tent', col, [(stem, lambda nt, v: kit.maprange(nt, extra(nt), 0.3, 0.0)),
                                 (tip, lambda nt, v: kit.maprange(nt, extra(nt), 0.8, 0.97))],
                rough=0.32, coat=0.35, sss=0.6, sss_scale=0.03, emit=(col, 0.12))

    def stripes(nt, v):
        ang = kit.op(nt, 'ARCTAN2', axis(nt, v, 'Y'), axis(nt, v, 'X'))
        return kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', ang, 14.0)), 0.3, 0.9)

    column = skin('an-col', stem, [(col, stripes), ('#2a1418', lambda nt, v: kit.maprange(nt, extra(nt), 0.6, 1.0))],
                  rough=0.45, sss=0.35, sss_scale=0.03, bump=[(lambda nt, v: noise(nt, v, 0.012, 3), 0.25, 0.004)])
    return dict(tent=tent, column=column)


def anemone_build(look, mats, o=1.0, f=0.0):
    rng = np.random.default_rng(21)
    zt = 0.17 * (0.75 + 0.25 * o)
    rt = 0.2 * (0.6 + 0.4 * o)
    Rp = np.array([0, 0.19, 0.205, 0.165, 0.14, 0.15, rt * 0.95, rt, rt * 0.82, rt * 0.55, rt * 0.25, 0.02, 0])
    Zp = np.array([0, 0, 0.015, 0.04, zt * 0.45, zt * 0.75, zt * 0.97, zt + 0.008, zt + 0.018, zt + 0.02,
                   zt + 0.012, zt - 0.004, zt - 0.01])
    ex = np.array([0, 0, 0, 0, 0, 0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.9, 1.0])
    Vc, Fc = lathe(Rp, Zp, 48, rmod=lambda phi, i: 1 + (0.025 * np.sin(6 * phi) if i >= 6 else 0.0))
    chunks = []
    for ri, (rf, cnt) in enumerate(((0.3, 7), (0.5, 11), (0.72, 15), (0.92, 19))):
        for j in range(cnt):
            phi = TAU * (j + 0.5 * (ri % 2)) / cnt + rng.uniform(-0.08, 0.08)
            out = np.array([math.cos(phi), math.sin(phi), 0.0])
            base = out * rf * rt + np.array([0, 0, zt + 0.012])
            L = (0.17 + 0.09 * (1 - rf) + rng.uniform(-0.02, 0.03)) * (0.3 + 0.7 * o)
            d_open = unit(out * (0.25 + 0.9 * rf) + np.array([0, 0, 1.0]))
            d_shut = unit(-out * 0.6 + np.array([0, 0, 1.0]))
            d = unit(d_open * o + d_shut * (1 - o))
            t = np.linspace(0, 1, 11)
            P = base + L * t[:, None] * d[None]
            P[:, 2] -= 0.12 * rf * o * (L / 0.2) * t ** 2                       # outer tips arch down
            P[:, 0] += 0.07 * o * math.sin(TAU * f - 6 * base[0] + ri * 0.4) * t ** 2   # the water rocks them
            P[:, 1] += 0.03 * o * math.cos(TAU * f - 5 * base[1] + j) * t ** 2
            rad = 0.017 * (1 - 0.25 * t) + 0.011 * np.exp(-((t - 0.8) / 0.11) ** 2)
            rad[-1] = 0.006
            T, N, Bn = curve_frames(P)
            Vt, Ft, _ = frame_sweep(P, N, Bn, rad, ring=8)
            chunks.append((Vt, Ft, np.concatenate([np.repeat(t, 8), [0, 1]])))
    Vt, Ft, Et = merge(chunks)
    return [part(Vc, Fc, mats['column'], 'column', row_extra(ex, 48)), part(Vt, Ft, mats['tent'], 'tent', Et)]


def anemone_args(i):
    return dict(o=1.0, f=i / 8) if i < 8 else dict(o=[0.72, 0.46, 0.22, 0.0][i - 8], f=0.0)


for _lk, _a in ANEMONE.items():
    register(_lk, _a[3], 12, 24, anemone_materials, anemone_build, anemone_args)


# ------------------------------------------------------------ giant clams
# Two heavy ribbed valves hinged along the bottom, the five big folds interlocking in a
# wavy gape; opening, a velvety, iridescent-spotted mantle swells out between them.

CLAM = {'clam-cdbed7': ((110, 80), '#e6dcec', '#b7a9bd', '#3b36c2', '#8a52e6', '#5cf0f8'),
        'clam-e6cdb4': ((100, 74), '#f0e4d0', '#c9b48f', '#6e5418', '#3c9a5e', '#38d8ff')}
CL_RX, CL_RY, CL_RZ, CL_TH = 0.46, 0.2, 0.28, 0.42


def clam_materials(look, tmp):
    _, shell, lines, mantle, mid, spots = CLAM[look]
    growth = lambda nt, v: kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', extra(nt), 55.0)), 0.55, 1.0)
    sh = skin('cl-shell', shell, [(lines, growth), ('#98a184', lambda nt, v: kit.maprange(nt, noise(nt, v, 0.08, 3), 0.56, 0.74)),
                                  ('#fbf6f6', lambda nt, v: kit.maprange(nt, extra(nt), -0.3, -0.8))],
              rough=0.55, coat=0.15, bump=[(lambda nt, v: noise(nt, v, 0.01, 3), 0.3, 0.003)])
    mn = skin('cl-mantle', mantle, [(mid, lambda nt, v: kit.maprange(nt, noise(nt, v, 0.05, 2), 0.45, 0.65)),
                                    (spots, lambda nt, v: kit.maprange(nt, cells(nt, v, 0.022), 0.3, 0.18))],
              rough=0.22, coat=0.6, sss=0.25)
    return dict(shell=sh, mantle=mn)


def clam_valve(sign, theta):
    """one valve (sign -1: the near one): a thick half-ellipsoid, hinged at the origin"""
    nphi, npsi, th = 80, 16, 0.024
    phi = np.linspace(0, TAU, nphi, endpoint=False)

    def ring(rx, ry, rz, p):
        return np.stack([rx * math.sin(p) * np.cos(phi), np.full(nphi, sign * ry * math.cos(p)),
                         rz * math.sin(p) * np.sin(phi)], 1)

    ps = np.linspace(0, math.pi / 2, npsi)
    rows = [np.array([[0.0, sign * CL_RY, 0.0]])] + [ring(CL_RX, CL_RY, CL_RZ, p) for p in ps[1:]]
    rows += [ring(CL_RX - th, CL_RY - th, CL_RZ - th, p) for p in ps[::-1][:-1]]
    rows += [np.array([[0.0, sign * (CL_RY - th), 0.0]])]
    V, F = stitch(rows)
    inner = np.zeros(len(V), bool)
    inner[1 + (npsi - 1) * nphi:] = True
    V[:, 2] += CL_RZ
    al = np.arctan2(V[:, 0], V[:, 2])
    rim = 2 * np.cos(al) / CL_RZ / (np.sin(al) ** 2 / CL_RX ** 2 + np.cos(al) ** 2 / CL_RZ ** 2)
    rho = np.clip(np.hypot(V[:, 0], V[:, 2]) / np.maximum(rim, 1e-6), 0, 1)
    w = rho ** 1.3
    crest = np.cos(10 * al)
    V[:, 1] += 0.045 * crest * w                     # the same on both halves: the folds interlock
    lift = 0.035 * np.maximum(crest, 0) * w ** 4      # the crests stand up as scallops along the gape
    V[:, 0] += lift * np.sin(al)
    V[:, 2] += lift * np.cos(al)
    g = -sign * theta
    y, z = V[:, 1].copy(), V[:, 2].copy()
    V[:, 1] = y * math.cos(g) - z * math.sin(g)
    V[:, 2] = y * math.sin(g) + z * math.cos(g)
    return V, F, np.where(inner, -1.0, rho)


def clam_mantle(o):
    th = CL_TH * o
    k = float(smoothstep(0.0, 0.3, o))
    top = 2 * CL_RZ * math.cos(th) - 0.02
    Vm, Fm = ellipsoid((0, 0, 0), (CL_RX * (0.6 + 0.27 * k), 0.01 + k * (0.01 + 2 * CL_RZ * math.sin(th) * 1.05),
                                   0.01 + k * (0.02 + 0.05 * o)), segs=48)
    Vm[:, 1] *= 1 + 0.12 * np.sin(Vm[:, 0] / CL_RX * 4.5 * math.pi)
    arc = CL_RZ * (1 + np.sqrt(np.clip(1 - (Vm[:, 0] / CL_RX) ** 2, 0, 1)))
    Vm[:, 2] += CL_RZ + k * (top - CL_RZ + (arc - 2 * CL_RZ) * math.cos(th))
    return Vm, Fm


def clam_build(look, mats, o=0.0):
    th = 0.012 + CL_TH * o
    Vs, Fs, Es = merge([clam_valve(-1, th), clam_valve(1, th)])
    Vm, Fm = clam_mantle(o)
    # the mantle's pattern is laid on it fully open (shut, it is squeezed flat out of sight)
    return [part(Vs, Fs, mats['shell'], 'shell', Es), part(Vm, Fm, mats['mantle'], 'mantle', uvV=clam_mantle(1.0)[0])]


for _lk, _c in CLAM.items():
    register(_lk, _c[0], 6, 26, clam_materials, clam_build, lambda i: dict(o=i / 5))


# ------------------------------------------------------------ starfish
# Five tapering arms (each a little bent, tips curling up), rows of tubercles, a granular
# skin and a pale underside. One still image each, seen from above.

STARS = {'star-f06e3c': ('#ee6a38', '#ffd9b0', 80, 1), 'star-fa9646': ('#f99442', '#b84a1c', 66, 2),
         'star-dc505a': ('#d84a56', '#ffe2c8', 74, 3), 'star-f5aa3c': ('#f4a83a', '#9c3c1a', 70, 4)}


def star_materials(look, tmp):
    col, knob = STARS[look][:2]
    body = skin('st-body', col, [('#7a2a18', lambda nt, v: kit.maprange(nt, noise(nt, v, 0.03, 3), 0.62, 0.8)),
                                 ('#f6d2b8', lambda nt, v: kit.maprange(nt, extra(nt), -0.2, -0.8))],
                rough=0.55, coat=0.15, sss=0.2, bump=[(lambda nt, v: cells(nt, v, 0.012), 0.5, 0.004)])
    kn = skin('st-knob', knob, rough=0.45, coat=0.2, sss=0.2)
    return dict(body=body, knob=kn)


def star_build(look, mats, seed=1):
    rng = np.random.default_rng(seed)
    body, knobs = [], []
    for k in range(5):
        a = math.pi / 2 + k * TAU / 5 + rng.uniform(-0.12, 0.12)
        L = 0.46 + rng.uniform(-0.05, 0.05)
        bend = rng.uniform(-0.35, 0.35)
        t = np.linspace(0, 1, 18)
        ang = a + bend * t ** 2
        r = 0.04 + L * t
        hh = 0.075 * (1 - t) ** 0.7 + 0.012
        ww = 0.12 * (1 - t) ** 0.85 + 0.014
        P = np.stack([r * np.cos(ang), r * np.sin(ang), hh * 0.95 + 0.03 * rng.uniform(0.3, 1.0) * t ** 2], 1)
        T, N, Bn = curve_frames(P)
        V, F, side = frame_sweep(P, N, Bn, hh, ring=14, rb=ww / hh)
        body.append((V, F, side))
        for row, off in ((0, 0.0), (1, 0.6), (-1, -0.6)):
            nk = 9 if row == 0 else 7
            for q in range(nk):
                tq = 0.08 + 0.85 * (q + 0.5 * (row != 0)) / nk
                j = tq * (len(t) - 1)
                j0 = min(int(j), len(t) - 2)
                fr = j - j0
                ip = lambda A: A[j0] * (1 - fr) + A[j0 + 1] * fr
                pos = ip(P) + ip(N) * ip(hh) * math.cos(off) + ip(Bn) * ip(ww) * math.sin(off)
                sz = 0.022 * (1 - 0.6 * tq) * rng.uniform(0.85, 1.15)
                Vk, Fk = ellipsoid(pos, (sz, sz, sz * 0.8), segs=10)
                knobs.append((Vk, Fk, 0.0))
    Vd, Fd = ellipsoid((0, 0, 0.06), (0.15, 0.15, 0.065), segs=32)
    body.append((Vd, Fd, np.where(Vd[:, 2] > 0.06, 1.0, -1.0)))
    for q in range(6):
        pos = (0, 0, 0.125) if q == 5 else (0.08 * math.cos(q * TAU / 5 + 0.6), 0.08 * math.sin(q * TAU / 5 + 0.6), 0.11)
        Vk, Fk = ellipsoid(pos, (0.024, 0.024, 0.02), segs=10)
        knobs.append((Vk, Fk, 0.0))
    Vb, Fb, Eb = merge(body)
    Vk, Fk, Ek = merge(knobs)
    return [part(Vb, Fb, mats['body'], 'body', Eb), part(Vk, Fk, mats['knob'], 'knob', Ek)]


for _lk, _s in STARS.items():
    register(_lk, (_s[2], _s[2]), 1, 58, star_materials, star_build, lambda i, sd=_s[3]: dict(seed=sd))


# ------------------------------------------------------------ the sand crab
# Seen from the front (it walks sideways across the sand): a wide, toothed carapace,
# eyes on stalks, four walking legs a side and two claws. Frames 0-7: a sideways walk
# with the claws folded; 8-11: claws up and snapping.

def crab_materials(look, tmp):
    shell = skin('cr-shell', '#c4401b', [('#7c1d09', lambda nt, v: kit.maprange(nt, noise(nt, v, 0.05, 3), 0.56, 0.72)),
                                        ('#ef8a50', lambda nt, v: kit.maprange(nt, extra(nt), 0.3, 1.0))],
                 rough=0.32, coat=0.6, coat_rough=0.15, sss=0.1, bump=[(lambda nt, v: cells(nt, v, 0.018), 0.25, 0.003)])
    legs = skin('cr-legs', '#cf4a1c', [('#f4a46e', lambda nt, v: kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', extra(nt), 20.0)), 0.75, 1.0)),
                                      ('#3a1208', lambda nt, v: kit.maprange(nt, extra(nt), 0.86, 0.97))],
                rough=0.35, coat=0.5, coat_rough=0.2, sss=0.1)
    claw = skin('cr-claw', '#c93f18', [('#f5b07a', lambda nt, v: kit.maprange(nt, noise(nt, v, 0.02, 3), 0.6, 0.75)),
                                      ('#2a0c06', lambda nt, v: kit.maprange(nt, extra(nt), 0.75, 0.95))],
                rough=0.3, coat=0.65, coat_rough=0.12, sss=0.1, bump=[(lambda nt, v: cells(nt, v, 0.012), 0.3, 0.002)])
    return dict(shell=shell, legs=legs, claw=claw, eye=eye_mat('cr-eye', '#141010', pupil=0.3, ring='#141010'))


def crab_build(look, mats, f=0.0, claw=0.15, gape=0.2):
    Z = 0.2
    Vc, Fc = ellipsoid((0, 0.02, Z), (0.3, 0.22, 0.11), segs=48)
    ang = np.arctan2(Vc[:, 1] - 0.02, Vc[:, 0])
    rim = np.exp(-((Vc[:, 2] - Z) / 0.03) ** 2) * np.clip(-np.sin(ang) + 0.3, 0, 1)
    tooth = 1 + 0.06 * rim * np.maximum(0, np.cos(ang * 10)) ** 4          # the toothed front edge
    Vc[:, 0] *= tooth
    Vc[:, 1] = 0.02 + (Vc[:, 1] - 0.02) * tooth
    Vc[:, 2] = np.maximum(Vc[:, 2], Z - 0.045)
    shell = [(Vc, Fc, np.clip(rim * 1.5, 0, 1))]
    eyes = []
    for s in (-1, 1):
        P = np.array([[s * 0.05, -0.15, Z + 0.06], [s * 0.065, -0.185, Z + 0.1], [s * 0.075, -0.2, Z + 0.13]])
        T, N, Bn = curve_frames(P, up=(1, 0, 0))
        Vs, Fs, _ = frame_sweep(P, N, Bn, np.array([0.022, 0.018, 0.016]), ring=8)
        shell.append((Vs, Fs, 0.5))
        eyes.append(eye_part(np.array([s * 0.077, -0.205, Z + 0.15]), 0.028, unit(np.array([s * 0.4, -1.0, 0.3])),
                             mats['eye'], name=f'eye{s}'))
    legs = []
    for i, y in enumerate((-0.08, 0.0, 0.08, 0.15)):
        for s in (-1, 1):
            ph = TAU * f + i * 1.25 + (math.pi if s > 0 else 0)
            lift = max(0.0, math.sin(ph)) * 0.06
            swing = math.cos(ph) * 0.045
            b = np.array([s * (0.25 - 0.01 * i), y, Z - 0.02])
            k = np.array([s * (0.42 + 0.02 * i), y * 1.3, Z + 0.1 - lift * 0.4])
            foot = np.array([s * (0.62 + 0.05 * i) + s * swing, y * 1.6, lift])
            m = (k + foot) / 2 + np.array([s * 0.05, 0, 0.03])
            V, F, u = limb([b, k, m, foot], [0.032, 0.026, 0.019, 0.004], ring=8, n=4)
            legs.append((V, F, u))
    claws = []
    for s in (-1, 1):
        a = np.array([s * 0.17, -0.14, Z - 0.02])
        e = a + np.array([s * 0.16, -0.1, 0.02 + 0.1 * claw])
        w = e + np.array([s * 0.06 * claw - s * 0.06 * (1 - claw), -0.05, 0.05 + 0.12 * claw])
        V, F, u = limb([a, e, w], [0.045, 0.042, 0.04], ring=10, n=4)
        claws.append((V, F, u * 0.5))
        d = unit(np.array([-s * 0.7, -0.6, 0.45]) * (1 - claw) + np.array([s * 0.35, -0.2, 1.0]) * claw)
        side = unit(np.cross(d, np.array([0, -1.0, 0])))
        palm = w + d * 0.09
        Vp, Fp = ellipsoid((0, 0, 0), (0.075, 0.07, 0.11), segs=20)
        Vp = oriented(Vp, palm, side, np.cross(d, side), d)
        claws.append((Vp, Fp, 0.2))
        tip = palm + d * 0.095
        for fing, sgn in (('fixed', -1), ('moving', 1)):
            open_ = sgn * (0.08 + 0.45 * gape) if fing == 'moving' else sgn * 0.08
            fd = unit(d * math.cos(open_) + side * math.sin(open_) * s)
            t = np.linspace(0, 1, 7)
            P = tip[None] + (0.12 * t)[:, None] * fd[None] - (0.025 * sgn * s * t ** 2)[:, None] * side[None]
            T, N, Bn = curve_frames(P, up=tuple(np.cross(fd, side)))
            Vf, Ff, _ = frame_sweep(P, N, Bn, 0.04 * (1 - 0.85 * t) + 0.004, ring=8, rb=0.8)
            claws.append((Vf, Ff, np.concatenate([0.5 + 0.5 * np.repeat(t, 8), [0.5, 1.0]])))
    out = []
    for name, chunks in (('shell', shell), ('legs', legs), ('claw', claws)):
        V, F, E = merge(chunks)
        out.append(part(V, F, mats[name], name, E))
    return out + eyes


def crab_args(i):
    return dict(f=i / 8) if i < 8 else dict(f=0.0, claw=1.0, gape=[1.0, 0.5, 0.0, 0.5][i - 8])


register('crab', (96, 60), 12, 14, crab_materials, crab_build, crab_args)

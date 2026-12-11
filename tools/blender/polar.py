"""
The polar animals for critters.py: emperor penguins, a harp seal pup, a sea lion, a walrus,
a polar bear and an arctic fox, modelled in 3D and posed frame by frame.

Each registers in critters.ANIMALS; frames run along the motion the page drives:
- penguin: a waddle and head looks; penguin-slide: on its belly; penguin-swim: the flipper beat
- seal, sealion, walrus: the head from resting to raised (Reef's pose, 0..1)
- bear: a walk (12 frames) then two frames sitting; fox: a trot (12 frames)
"""
import math
import numpy as np
from scipy.interpolate import PchipInterpolator

import kit
from kit import rgba, srgb8, node, link, smoothstep
import critters as C
from critters import Part, tube, flat, ellipsoid, sweep_geo, turn, spine_bend, side_uv, Painter, plain, eye_material


def prof(xs, pts):
    """a smooth profile through (x, value) points, sampled at xs"""
    a = np.array(pts, np.float64)
    return PchipInterpolator(a[:, 0], a[:, 1], extrapolate=True)(np.clip(xs, a[0, 0], a[-1, 0]))


def fur_material(name, colour, melanin, redness=0.4, rough=0.38, skin=None, random_col=0.12):
    """a surface for the skin and, for the strands grown on it, hair of that melanin"""
    m, nt, out = kit.material(name)
    surf = kit.principled(nt, base=rgba(skin or colour), rough=0.85, sheen=0.8)
    hair = node(nt, 'ShaderNodeBsdfHairPrincipled')
    if hasattr(hair, 'parametrization'):
        hair.parametrization = 'MELANIN'
    kit.setin(hair, 'Melanin', melanin)
    kit.setin(hair, 'Melanin Redness', redness)
    kit.setin(hair, 'Roughness', rough)
    kit.setin(hair, 'Radial Roughness', 0.7)
    kit.setin(hair, 'Coat', 0.15)
    kit.setin(hair, 'Random Color', random_col)
    kit.setin(hair, 'Random Roughness', 0.3)
    info = node(nt, 'ShaderNodeHairInfo')
    mix = node(nt, 'ShaderNodeMixShader')
    link(nt, info.outputs['Is Strand'], mix.inputs[0])
    link(nt, surf.outputs[0], mix.inputs[1])
    link(nt, hair.outputs[0], mix.inputs[2])
    link(nt, mix.outputs[0], out.inputs['Surface'])
    return m


def body_tube(xs, zt, zb, b, ring=40, exp=2.0):
    """a body lying along x from its top and bottom profiles and half-widths"""
    zc, a = (zt + zb) / 2, np.maximum((zt - zb) / 2, 1e-3)
    V, F = tube(np.stack([xs, zc], 1), a, np.maximum(b, 1e-3), ring=ring, exp=exp)
    return V, F, zc


def cylinder_uv(V, n, ring):
    """around (0.75 faces +x, 0.5 faces us) and up the station, for a tube of n stations"""
    k = np.arange(len(V))
    u = np.where(k < n * ring, (k % ring) / ring, 0.75)
    v = np.where(k < n * ring, (k // ring) / (n - 1), np.where(k == n * ring, 0.0, 1.0))
    return np.stack([u, v], 1)


# ------------------------------------------------------------ emperor penguin
# Native units: standing, feet at z 0, crown at about 0.93; facing +x.

PZ = np.linspace(0.035, 0.935, 70)


def _penguin_profile():
    a = prof(PZ, [(0.035, 0.07), (0.1, 0.15), (0.2, 0.19), (0.32, 0.2), (0.45, 0.188), (0.58, 0.155), (0.68, 0.118),
                  (0.74, 0.104), (0.8, 0.1), (0.86, 0.085), (0.9, 0.062), (0.935, 0.012)])
    b = prof(PZ, [(0.035, 0.065), (0.1, 0.13), (0.2, 0.158), (0.32, 0.163), (0.45, 0.152), (0.58, 0.128), (0.68, 0.098),
                  (0.74, 0.09), (0.8, 0.088), (0.86, 0.075), (0.9, 0.052), (0.935, 0.012)])
    x = 0.028 * np.exp(-((PZ - 0.3) / 0.16) ** 2) + 0.035 * smoothstep(0.6, 0.88, PZ)
    return x, a, b


def penguin_materials(look, tmp):
    P = Painter((0, 0, 1, 1), px=900)
    U, V = P.X, P.Z
    P.img[:] = srgb8('#39424c')[0]
    P.paint(smoothstep(0.7, 0.78, V), '#121519')
    du = np.abs(U - 0.75)
    half = np.where(V < 0.62, 0.17, 0.17 - (V - 0.62) * 0.55)
    belly = smoothstep(half + 0.012, half - 0.012, du) * (V < 0.8)
    P.paint(smoothstep(half + 0.03, half + 0.005, du) * (V < 0.8), '#0d0f12', 0.9)
    P.paint(belly, '#f6f5f0')
    P.paint(belly * smoothstep(0.58, 0.72, V), '#f8dd8c', 0.75)
    for uc in (0.585, 0.915):
        sg = 1 if uc < 0.75 else -1
        P.paint(P.blob(uc, 0.8, 0.045, 0.04, soft=0.7), '#f2a12a')
        P.paint(P.line([(uc, 0.79), (uc + sg * 0.06, 0.72), (uc + sg * 0.12, 0.69)], 0.03, 0.9), '#f3b33a', 0.9)
    P.paint(smoothstep(0.55, 0.2, V) * smoothstep(0.3, 0.12, du), '#e9e8e2', 0.4)
    P.img *= (1 + P.noise(0.012, 0.03))[..., None]
    P.hgt += P.noise(0.012, 0.03)
    mats = {}
    mats['body'] = C.skin_material('penguin', P.rgba8(), np.clip(P.hgt, 0, 1), rough=0.5, coat=0.12, coat_rough=0.3,
                                   bump=0.2, tmp=tmp, spec=0.4)
    mats['flipper'] = plain('flipper', '#1d232a', rough=0.5)
    mats['feet'] = plain('feet', '#2b2a29', rough=0.7)
    mats['eye'] = eye_material('#0c0b0a')
    mats['bill'] = plain('bill', '#141517', rough=0.3, coat=0.4)
    mats['plate'] = plain('plate', '#ee8b5c', rough=0.35, coat=0.3)
    return mats


def penguin_parts(look, mats):
    x, a, b = _penguin_profile()
    V, F = tube(np.stack([x, PZ], 1), a, b, ring=48)
    parts = [Part(V, F, mats['body'], cylinder_uv(V, len(PZ), 48), name='body')]
    n = 24
    q = np.linspace(0, 1, n)
    bx = 0.098 + 0.16 * q
    bz = 0.812 - 0.03 * q ** 1.6
    V, F = sweep_geo(np.stack([bx, np.zeros(n), bz], 1), 0.026 * (1 - q) ** 0.8 + 0.003, ring=14)
    V[:, 1] *= 0.75
    parts.append(Part(V, F, mats['bill'], np.zeros((len(V), 2)), name='bill'))
    # the orange plate along the base of the lower bill
    V, F = ellipsoid((0.152, 0, 0.792), (0.052, 0.0172, 0.0085), segs=18)
    V = turn(V, np.array([0.152, 0, 0.792]), (0, 1, 0), 0.12)
    parts.append(Part(V, F, mats['plate'], np.zeros((len(V), 2)), name='bill'))
    for sg in (-1, 1):
        V, F = ellipsoid((0.068, sg * 0.062, 0.832), (0.011, 0.006, 0.009), segs=16)
        parts.append(Part(V, F, mats['eye'], np.zeros((len(V), 2)), name='eye'))
        V, F = ellipsoid((0.085, sg * 0.06, 0.013), (0.06, 0.032, 0.014), segs=18)
        parts.append(Part(V, F, mats['feet'], np.zeros((len(V), 2)), name='foot'))
    V, F = ellipsoid((-0.14, 0, 0.078), (0.062, 0.03, 0.016), segs=16)
    V = turn(V, np.array([-0.1, 0, 0.09]), (0, 1, 0), -0.3)
    parts.append(Part(V, F, mats['feet'], np.zeros((len(V), 2)), name='tail'))
    fo = kit.catmull([(0.035, 0.64), (0.042, 0.5), (0.026, 0.36), (-0.008, 0.27), (-0.038, 0.29), (-0.046, 0.42),
                      (-0.036, 0.56), (-0.02, 0.655)], 5)
    for sg, nm in ((-1, 'flip-near'), (1, 'flip-far')):
        V, F = flat(fo, thick=0.011)
        V[:, 1] += sg * 0.158
        parts.append(Part(V, F, mats['flipper'], np.zeros((len(V), 2)), name=nm))
    return parts, None


PK = 118.0                     # design px per unit in all three penguin sheets, so it never changes size
SHOULDER = (0.005, 0.15, 0.645)


def _neck(V, z, angle, axis, d=0.0, z0=0.56, z1=0.78, n=10):
    """turn the head through the neck about `axis` by `angle`: nothing below z0 moves, the head above z1
    turns rigidly. z is each vertex's height at rest; d sets the pivots off the spine (in body
    half-depths) toward the inside of a bend, so the nape or throat folds smoothly instead of creasing"""
    x, a, _ = _penguin_profile()
    dz = (z1 - z0) / n
    for i in range(n - 1, -1, -1):              # from the top: a lower turn never moves a higher pivot
        zi = z0 + i * dz
        piv = np.array([np.interp(zi, PZ, x) + d * np.interp(zi, PZ, a), 0.0, zi])
        V = turn(V, piv, axis, angle / n, np.clip((z - zi) / dz, 0, 1))
    return V


def _flipper(V, sg, out, back=0.0, stroke=0.0):
    """out: lifted away from the side; back: swung toward the tail; stroke: about the body's long axis"""
    piv = np.array([SHOULDER[0], sg * SHOULDER[1], SHOULDER[2]])
    V = turn(V, piv, (0, 1, 0), back)
    V = turn(V, piv, (1, 0, 0), sg * out)
    return turn(V, piv, (0, 0, 1), -sg * stroke)


def _penguin(rest, head=None, flip=(0.36, 0.3, 0.0), feet=None, body=None):
    """one pose: head(V, z) bends the neck; flip is (out, back, stroke) or a function of sg;
    feet(V, sg) moves a foot; body(V) moves the whole bird last"""
    out = []
    for p in rest:
        V, z = p.v, p.v[:, 2]
        sg = -1 if V[:, 1].mean() < 0 else 1
        if p.name.startswith('flip'):
            V = _flipper(V, sg, *(flip(sg) if callable(flip) else flip))
        elif p.name == 'foot':
            if feet:
                V = feet(V, sg)
        elif p.name != 'tail' and head:
            V = head(V, z)
        if body:
            V = body(V)
        out.append(p.copy_with(V))
    return out


LOOKS = [(0, 'z'), (-0.5, 'z'), (-0.95, 'z'), (-1.3, 'z'), (-0.4, 'y'), (-0.75, 'y'), (0.42, 'y'), (0.8, 'y')]


def penguin_pose(look, rest, info, phase):
    """frames 0-11 a waddling stride (two steps), 12-19 standing with the head still, turned toward us,
    tipped up or bowed down (Reef steps through them)"""
    i = int(round(phase * 20))
    if i >= 12:
        ang, ax = LOOKS[i - 12]
        axis = (0, 0, 1) if ax == 'z' else (0, 1, 0)
        d = 0.0 if ax == 'z' else (-0.35 if ang < 0 else 0.35)
        return _penguin(rest, head=lambda V, z: _neck(V, z, ang, axis, d))
    f = i / 12
    s, lift = 0.055, 0.022
    roll = 0.09 * math.sin(2 * math.pi * f)                     # leaning over the foot it stands on
    rock = 0.035 * math.sin(4 * math.pi * f)
    bob = 0.007 * math.cos(4 * math.pi * f)
    ground = np.array([0.06, 0.0, 0.0])

    def feet(V, sg):
        q = (f + (0.0 if sg < 0 else 0.5)) % 1
        if q < 0.5:                                              # planted while the body passes over
            return V + np.array([s - 4 * s * q, 0, 0])
        u = (q - 0.5) * 2                                        # lifted and brought forward
        return V + np.array([-s + 2 * s * (0.5 - 0.5 * math.cos(math.pi * u)), 0, lift * math.sin(math.pi * u)])

    def lean(V):
        V = turn(V, ground, (1, 0, 0), roll)
        V = turn(V, ground, (0, 1, 0), rock)
        return V + np.array([0, 0, bob])

    out = _penguin(rest, head=lambda V, z: _neck(V, z, -roll * 0.8, (1, 0, 0)),
                   flip=lambda sg: (0.36, 0.3 + 0.12 * sg * math.sin(2 * math.pi * f), 0.0), feet=feet)
    return [p.copy_with(lean(p.v)) if p.name != 'foot' else p for p in out]


def penguin_slide(look, rest, info, phase):
    """on its belly, head up and looking ahead, flippers out, feet pushing by turns"""
    f = phase
    mid = np.array([0.0, 0.0, 0.45])

    def feet(V, sg):
        heel = np.array([0.04, sg * 0.06, 0.02])
        return turn(V, heel, (0, 1, 0), 0.75 + 0.45 * math.sin(2 * math.pi * f + (0 if sg < 0 else math.pi)))

    return _penguin(rest, head=lambda V, z: _neck(V, z, -1.62, (0, 1, 0), -0.35),
                    flip=lambda sg: (0.55, 0.15, 0.25 * math.sin(2 * math.pi * f)), feet=feet,
                    body=lambda V: turn(V, mid, (0, 1, 0), 1.47))


def penguin_swim(look, rest, info, phase):
    """flying under water: level, head leading, both flippers beating together, feet trailing"""
    f = phase
    mid = np.array([0.0, 0.0, 0.45])
    st = 0.75 * math.sin(2 * math.pi * f)

    def feet(V, sg):
        heel = np.array([0.04, sg * 0.06, 0.02])
        return turn(V, heel, (0, 1, 0), 1.25 + 0.12 * math.sin(2 * math.pi * f + 1.5))

    return _penguin(rest, head=lambda V, z: _neck(V, z, -1.5, (0, 1, 0), -0.35),
                    flip=(1.2, 0.0, st), feet=feet,
                    body=lambda V: turn(V, mid, (0, 1, 0), math.pi / 2 + 0.05 * math.sin(2 * math.pi * f + 1.2)))


# ------------------------------------------------------------ seals
# Native units: lying along x, hind flippers at -0.5, the nose at about +0.5; ground at z 0.

SX = np.linspace(-0.46, 0.5, 90)
SEALS = {
    # a harp seal pup in its white coat
    'seal': dict(size=(160, 80),
                 zt=[(-0.46, 0.03), (-0.4, 0.075), (-0.3, 0.14), (-0.15, 0.2), (0.0, 0.225), (0.12, 0.215), (0.22, 0.19),
                     (0.3, 0.17), (0.37, 0.165), (0.43, 0.145), (0.47, 0.118), (0.5, 0.09)],
                 zb=[(-0.46, 0.0), (-0.4, 0.0), (0.12, 0.0), (0.22, 0.02), (0.3, 0.045), (0.37, 0.055), (0.43, 0.06),
                     (0.47, 0.068), (0.5, 0.08)],
                 b=[(-0.46, 0.03), (-0.4, 0.08), (-0.3, 0.13), (-0.15, 0.17), (0.0, 0.18), (0.12, 0.16), (0.22, 0.12),
                    (0.3, 0.1), (0.37, 0.092), (0.43, 0.075), (0.47, 0.05), (0.5, 0.018)],
                 lift=(-0.05, 0.5), neck=0.2),
    'sealion': dict(size=(230, 115),
                    zt=[(-0.46, 0.03), (-0.4, 0.06), (-0.3, 0.12), (-0.15, 0.17), (0.0, 0.22), (0.1, 0.27), (0.2, 0.32),
                        (0.28, 0.36), (0.35, 0.385), (0.41, 0.38), (0.47, 0.35), (0.52, 0.315)],
                    zb=[(-0.46, 0.0), (-0.4, 0.0), (-0.15, 0.0), (0.0, 0.03), (0.1, 0.08), (0.2, 0.15), (0.28, 0.22),
                        (0.35, 0.27), (0.41, 0.29), (0.47, 0.295), (0.52, 0.3)],
                    b=[(-0.46, 0.03), (-0.4, 0.06), (-0.3, 0.1), (-0.15, 0.13), (0.0, 0.14), (0.1, 0.13), (0.2, 0.1),
                       (0.28, 0.08), (0.35, 0.072), (0.41, 0.065), (0.47, 0.045), (0.52, 0.015)],
                    lift=(-0.1, 0.35), neck=0.22),
    'walrus': dict(size=(270, 135),
                   zt=[(-0.46, 0.04), (-0.4, 0.1), (-0.3, 0.16), (-0.15, 0.22), (0.0, 0.27), (0.12, 0.3), (0.2, 0.3),
                       (0.27, 0.27), (0.33, 0.23), (0.38, 0.215), (0.43, 0.205), (0.47, 0.18), (0.5, 0.14)],
                   zb=[(-0.46, 0.0), (-0.4, 0.0), (0.2, 0.0), (0.27, 0.02), (0.33, 0.05), (0.38, 0.06), (0.43, 0.055),
                       (0.47, 0.05), (0.5, 0.07)],
                   b=[(-0.46, 0.04), (-0.4, 0.1), (-0.3, 0.16), (-0.15, 0.21), (0.0, 0.24), (0.12, 0.25), (0.2, 0.23),
                      (0.27, 0.18), (0.33, 0.13), (0.38, 0.115), (0.43, 0.11), (0.47, 0.1), (0.5, 0.07)],
                   lift=(0.05, 0.4), neck=0.2),
}


def _seal_body(look):
    c = SEALS[look]
    return prof(SX, c['zt']), prof(SX, c['zb']), prof(SX, c['b'])


def seal_materials(look, tmp):
    zt, zb, b = _seal_body(look)
    box = (-0.66, -0.12, 1.24, 0.56)
    P = Painter(box, px=900)
    X, Z = P.X, P.Z
    T = np.interp(X, SX, zt)
    B = np.interp(X, SX, zb)
    t = np.clip((T - Z) / np.maximum(T - B, 1e-3), 0, 1)
    mats = dict(box=box)
    if look == 'seal':
        P.img[:] = srgb8('#f6f6f2')[0]
        P.paint(smoothstep(0.55, 1.0, t), '#e4e2da', 0.6)
        P.paint(P.noise(0.02, 1.0).clip(0, 1) * 0.5, '#ece8de')
        mats['skin'] = fur_material('pup', '#f4f3ee', melanin=0.04, redness=0.8, rough=0.45, skin='#efede6')
        mats['fur'] = dict(length=0.03, count=9000, children=8, rough=0.6, clump=0.25, along=(-1.0, 0, -0.2), spread=0.4)
    else:
        if look == 'sealion':
            stops = [(0, '#5a3b25'), (0.5, '#7a5333'), (0.85, '#9c7650'), (1, '#a8835a')]
        else:
            stops = [(0, '#7a5240'), (0.45, '#90624b'), (0.8, '#a6775c'), (1, '#9a6d55')]
        P.fill_gradient(lambda x: np.interp(x, SX, zt), lambda x: np.interp(x, SX, zb), stops)
        if look == 'walrus':
            # folds of thick skin, pink on the neck, sparse bristles
            folds = 0.5 + 0.5 * np.sin(X * 95 + 4 * P.noise(0.03, 1.0))
            P.hgt += 0.3 * (folds - 0.5) * smoothstep(-0.3, 0.3, X)
            P.paint(P.blob(0.3, 0.14, 0.14, 0.09, soft=0.9), '#c08672', 0.45)
            P.paint(np.clip(P.noise(0.04, 1.0), 0, 1), '#6e4636', 0.35)
            P.hgt += P.noise(0.01, 0.1)
        else:
            P.paint(P.blob(0.45, 0.33, 0.08, 0.05, soft=0.9), '#4d331f', 0.4)
            P.hgt += P.noise(0.006, 0.05)
        P.img *= (1 + P.noise(0.03, 0.04))[..., None]
        mats['skin'] = C.skin_material(look, P.rgba8(), np.clip(P.hgt, 0, 1), rough=0.46 if look == 'sealion' else 0.6,
                                       coat=0.14 if look == 'sealion' else 0.05, coat_rough=0.2, bump=0.5, tmp=tmp, spec=0.45)
    mats['flipper'] = plain('flipper', {'seal': '#55504a', 'sealion': '#3e2a1b', 'walrus': '#6e4a3a'}[look], rough=0.6)
    mats['dark'] = plain('dark', '#0e0d0c', rough=0.25, coat=0.6)
    mats['eye'] = eye_material('#0a0908' if look != 'walrus' else '#3a1f15')
    mats['tusk'] = plain('tusk', '#efe6cf', rough=0.35, coat=0.3)
    mats['whisker'] = plain('whisker', {'seal': '#f3efe4', 'sealion': '#d8cdb8', 'walrus': '#cdb994'}[look], rough=0.55)
    return mats


def seal_parts(look, mats):
    c = SEALS[look]
    zt, zb, b = _seal_body(look)
    V, F, zc = body_tube(SX, zt, zb, b, ring=44)
    fur = mats.get('fur')
    parts = [Part(V, F, mats['skin'], side_uv(V, mats['box']), name='body', fur=fur)]
    head_x = SX[-1]
    zh = float(np.interp(head_x - 0.02, SX, zc))
    ah = float(np.interp(head_x - 0.06, SX, (zt - zb) / 2))
    # eyes, nose and whiskers on the head
    ex = head_x - (0.1 if look != 'walrus' else 0.08)
    ez = float(np.interp(ex, SX, zt)) - (0.03 if look != 'walrus' else 0.035)
    er = {'seal': 0.022, 'sealion': 0.014, 'walrus': 0.011}[look]
    ea = float(np.interp(ex, SX, (zt - zb) / 2))
    dz = ez - float(np.interp(ex, SX, zc))
    ew = float(np.interp(ex, SX, b)) * math.sqrt(max(1 - (dz / ea) ** 2, 0.05)) - er * 0.25
    for sg in (-1, 1):
        V, F = ellipsoid((ex, sg * ew, ez), (er, er * 0.6, er * 0.85), segs=18)
        parts.append(Part(V, F, mats['eye'], np.zeros((len(V), 2)), name='eye'))
    V, F = ellipsoid((head_x - 0.004, 0, zh + ah * 0.35), (0.014, 0.022, 0.012), segs=16)
    parts.append(Part(V, F, mats['dark'], np.zeros((len(V), 2)), name='nose'))
    rng = np.random.default_rng(5)
    nwh = {'seal': 14, 'sealion': 16, 'walrus': 150}[look]
    for i in range(nwh):
        sg = -1 if i % 2 == 0 else 1
        if look == 'walrus':
            fx, fz = rng.random(), rng.random()
            mw = float(np.interp(head_x - 0.06 * fx, SX, b))
            r0 = np.array([head_x - 0.008 - 0.06 * fx, sg * mw * (0.35 + 0.5 * rng.random()), zh - ah * (0.1 + 0.6 * fz)])
            L = 0.022 + rng.random() * 0.016
            d = np.array([0.3 + 0.3 * rng.random(), sg * 0.3, -0.9])
        else:
            r0 = np.array([head_x - 0.03 - rng.random() * 0.03, sg * (0.03 + rng.random() * 0.025),
                           zh - ah * 0.1 - rng.random() * ah * 0.4])
            L = 0.06 + rng.random() * 0.05
            d = (np.array([0.6, sg * 0.75, -0.25 - rng.random() * 0.4]) if look == 'seal'
                 else np.array([-0.35, sg * 0.75, -0.15 - rng.random() * 0.3]))
            if look == 'sealion':
                L *= 1.05
        d /= np.linalg.norm(d)
        sag = 0.25 if look != 'walrus' else 0.05
        pts = np.array([r0 + d * L * q + np.array([0, 0, -sag * L * q * q]) for q in np.linspace(0, 1, 6)])
        V, F = sweep_geo(pts, np.linspace(0.0022 if look != 'walrus' else 0.0022, 0.0006 if look != 'walrus' else 0.0009, 6),
                         ring=6)
        parts.append(Part(V, F, mats['whisker'], np.zeros((len(V), 2)), subsurf=0, name='whisker'))
    if look == 'sealion':
        for sg in (-1, 1):
            V, F = ellipsoid((ex - 0.075, sg * (ew + 0.004), ez + 0.006), (0.011, 0.005, 0.019), segs=14)
            V = turn(V, np.array([ex - 0.075, 0, ez]), (0, 1, 0), -0.5)
            parts.append(Part(V, F, mats['flipper'], np.zeros((len(V), 2)), name='ear'))
    if look == 'walrus':
        for sg in (-1, 1):
            q = np.linspace(0, 1, 16)
            pts = np.stack([head_x - 0.03 + 0.03 * q, sg * (0.035 - 0.012 * q), zh - ah * 0.3 - 0.2 * q], 1)
            V, F = sweep_geo(pts, 0.016 * (1 - q) ** 0.6 + 0.003, ring=12)
            parts.append(Part(V, F, mats['tusk'], np.zeros((len(V), 2)), name='tusk'))
    # flippers: the hind pair pressed together behind, a fore flipper on our side
    hind = kit.catmull([(-0.43, 0.012), (-0.5, 0.008), (-0.565, 0.004), (-0.618, 0.003), (-0.6, 0.024), (-0.624, 0.038),
                        (-0.603, 0.054), (-0.626, 0.07), (-0.604, 0.086), (-0.618, 0.104), (-0.56, 0.094), (-0.5, 0.075),
                        (-0.43, 0.058)], 4)
    for sg in (-1, 1):
        V, F = flat(hind, thick=0.008)
        V[:, 1] += sg * 0.022
        V = turn(V, np.array([-0.45, 0, 0.03]), (0, 0, 1), -sg * 0.18)
        parts.append(Part(V, F, mats['flipper'], np.zeros((len(V), 2)), name='hind'))
    if look == 'sealion':
        fore = kit.catmull([(0.06, 0.2), (0.1, 0.09), (0.15, 0.02), (0.21, 0.002), (0.36, 0.0), (0.375, 0.012), (0.3, 0.03),
                           (0.24, 0.05), (0.21, 0.11), (0.19, 0.2)], 5)
        thick = 0.014
    else:
        fore = kit.catmull([(0.16, 0.03), (0.1, 0.008), (0.02, 0.004), (0.05, 0.02), (0.13, 0.05)], 5)
        thick = 0.012
    yb = -float(np.interp(0.12, SX, b)) * 0.9
    V, F = flat(fore, thick=thick)
    V[:, 1] += yb
    parts.append(Part(V, F, mats['flipper'] if look != 'seal' else mats['skin'], side_uv(V, mats['box']), name='fore',
                      fur=fur and dict(fur, count=600, length=0.015)))
    return parts, None


def seal_pose(look, rest, info, phase):
    """phase 0..1: the head from resting to raised, the neck bending"""
    c = SEALS[look]
    lo, hi = c['lift']
    ang = lo + (hi - lo) * phase
    zt, zb, _ = _seal_body(look)
    zc = (zt + zb) / 2
    dphi = ang * smoothstep(c['neck'] - 0.06, c['neck'] + 0.12, SX)
    out = []
    for p in rest:
        V = p.v
        if p.name not in ('hind', 'fore'):
            V = spine_bend(V, SX, zc, dphi, pivot=0.0)
        out.append(p.copy_with(V))
    return out


# ------------------------------------------------------------ four legs: polar bear, arctic fox
# Native units: nose to rump about 1, facing +x, ground at z 0.

QUADS = {
    'bear': dict(size=(170, 104), x=(-0.44, 0.555),
                 zt=[(-0.44, 0.5), (-0.4, 0.56), (-0.3, 0.6), (-0.15, 0.61), (0.0, 0.62), (0.12, 0.63), (0.2, 0.6), (0.28, 0.56),
                     (0.35, 0.53), (0.42, 0.51), (0.48, 0.48), (0.53, 0.45), (0.555, 0.425)],
                 zb=[(-0.44, 0.42), (-0.4, 0.35), (-0.3, 0.31), (-0.15, 0.29), (0.0, 0.29), (0.12, 0.31), (0.2, 0.37),
                     (0.28, 0.42), (0.35, 0.43), (0.42, 0.42), (0.48, 0.41), (0.53, 0.405), (0.555, 0.41)],
                 b=[(-0.44, 0.03), (-0.4, 0.1), (-0.3, 0.14), (-0.15, 0.15), (0.0, 0.15), (0.12, 0.14), (0.2, 0.1), (0.28, 0.08),
                    (0.35, 0.075), (0.42, 0.068), (0.48, 0.052), (0.53, 0.032), (0.555, 0.012)],
                 hip=(-0.3, 0.46, 0.085), shoulder=(0.12, 0.46, 0.085), leg=(0.26, 0.25), front_leg=(0.245, 0.235),
                 r=((0.1, 0.062), (0.056, 0.048)), paw=(0.062, 0.048, 0.026), stride=0.24, lift=0.07, duty=0.65,
                 offsets=dict(lh=0.0, lf=0.25, rh=0.5, rf=0.75), ears=(0.37, 0.045, 0.528, 0.022),
                 nose=(0.553, 0.427, 0.018), eye=(0.45, 0.474, 0.0095),
                 fur=dict(length=0.035, count=16000, children=10, rough=0.5, clump=0.35, along=(-1.0, 0, -0.35), spread=0.3),
                 legfur=dict(length=0.042, count=3500, children=8, rough=0.55, clump=0.3, along=(0, 0, -1.0), spread=0.3),
                 colour='#f2efe4', melanin=0.035, redness=0.7, frames_sit=2),
    'fox': dict(size=(90, 57), x=(-0.4, 0.5),
                zt=[(-0.4, 0.38), (-0.36, 0.43), (-0.25, 0.455), (-0.1, 0.455), (0.05, 0.47), (0.15, 0.475), (0.22, 0.5),
                    (0.3, 0.54), (0.36, 0.55), (0.42, 0.53), (0.47, 0.49), (0.5, 0.46)],
                zb=[(-0.4, 0.31), (-0.36, 0.27), (-0.25, 0.25), (-0.1, 0.25), (0.05, 0.26), (0.15, 0.3), (0.22, 0.35),
                    (0.3, 0.41), (0.36, 0.44), (0.42, 0.45), (0.47, 0.452), (0.5, 0.455)],
                b=[(-0.4, 0.03), (-0.36, 0.08), (-0.25, 0.1), (-0.1, 0.1), (0.05, 0.1), (0.15, 0.09), (0.22, 0.072), (0.3, 0.07),
                   (0.36, 0.07), (0.42, 0.058), (0.47, 0.034), (0.5, 0.01)],
                hip=(-0.28, 0.31, 0.06), shoulder=(0.15, 0.33, 0.06), leg=(0.17, 0.165), front_leg=(0.17, 0.165),
                r=((0.042, 0.03), (0.022, 0.017)), paw=(0.028, 0.02, 0.011), stride=0.32, lift=0.09, duty=0.45,
                offsets=dict(lh=0.0, rf=0.0, lf=0.5, rh=0.5), ears=(0.335, 0.05, 0.57, 0.03),
                nose=(0.5, 0.455, 0.013), eye=(0.42, 0.502, 0.011),
                fur=dict(length=0.05, count=9000, children=12, rough=0.7, clump=0.25, along=(-1.0, 0, -0.2), spread=0.45),
                legfur=dict(length=0.018, count=3500, children=8, rough=0.7, clump=0.2, along=(0, 0, -1.0), spread=0.45),
                colour='#f4f3ee', melanin=0.03, redness=0.5, frames_sit=0, tail=True),
}


def quad_materials(look, tmp):
    q = QUADS[look]
    mats = {}
    mats['fur'] = fur_material(look, q['colour'], q['melanin'], q['redness'], rough=0.42, skin='#e8e3d6')
    mats['dark'] = plain('dark', '#0d0c0c', rough=0.3, coat=0.5)
    mats['eye'] = eye_material('#140f0c' if look == 'bear' else '#2a1d10')
    mats['pad'] = plain('pad', '#2a2624', rough=0.8)
    return mats


def _quad_body(look):
    q = QUADS[look]
    xs = np.linspace(q['x'][0], q['x'][1], 90)
    return xs, prof(xs, q['zt']), prof(xs, q['zb']), prof(xs, q['b'])


def quad_parts(look, mats):
    q = QUADS[look]
    xs, zt, zb, b = _quad_body(look)
    V, F, zc = body_tube(xs, zt, zb, b, ring=40)
    parts = [Part(V, F, mats['fur'], np.zeros((len(V), 2)), name='body', fur=q['fur'])]
    ex, ey, ez, er = q['ears']
    for sg in (-1, 1):
        V, F = ellipsoid((ex, sg * ey, ez), (er * 0.7, er * 0.45, er), segs=16)
        parts.append(Part(V, F, mats['fur'], np.zeros((len(V), 2)), name='ear', fur=dict(q['legfur'], count=200, length=0.012)))
    nx, nz, nr = q['nose']
    V, F = ellipsoid((nx, 0, nz), (nr, nr * 1.05, nr * 0.8), segs=16)
    parts.append(Part(V, F, mats['dark'], np.zeros((len(V), 2)), name='nose'))
    ex, ez, er = q['eye']
    ew = float(np.interp(ex, xs, b)) * 0.85 + q['fur']['length'] * 0.35
    for sg in (-1, 1):
        V, F = ellipsoid((ex, sg * ew, ez), (er * 1.2, er * 0.6, er), segs=14)
        parts.append(Part(V, F, mats['eye'], np.zeros((len(V), 2)), name='eye'))
    if q.get('tail'):
        t = np.linspace(0, 1, 30)
        tx = q['x'][0] + 0.03 - 0.5 * t
        tz = q['hip'][1] + 0.05 - 0.16 * t + 0.1 * t ** 3
        rad = 0.045 + 0.04 * np.sin(np.pi * np.clip(t * 1.1, 0, 1)) ** 0.8 - 0.035 * t ** 4
        V, F = sweep_geo(np.stack([tx, np.zeros_like(t), tz], 1), rad, ring=16)
        parts.append(Part(V, F, mats['fur'], np.zeros((len(V), 2)), name='tail',
                          fur=dict(q['fur'], count=4000, length=0.07, along=(-1.0, 0, 0.1), spread=0.5)))
    else:
        V, F = ellipsoid((q['x'][0] + 0.01, 0, q['hip'][1] + 0.01), (0.03, 0.025, 0.028), segs=14)
        parts.append(Part(V, F, mats['fur'], np.zeros((len(V), 2)), name='tail'))
    return parts, (xs, zc)


def _ik(h, f, l1, l2, bend):
    d = f - h
    L = min(np.linalg.norm(d), l1 + l2 - 1e-4)
    u = d / (np.linalg.norm(d) + 1e-12)
    a = math.acos(np.clip((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1)) * bend
    ca, sa = math.cos(a), math.sin(a)
    return h + l1 * np.array([u[0] * ca - u[1] * sa, u[0] * sa + u[1] * ca])


def _leg(mats, q, hip, foot, l1, l2, bend, y, pitch, r, fur):
    """a two-segment leg from the hip (x, z) to the foot (x, z) on side y, with its paw"""
    j = _ik(np.array(hip), np.array(foot), l1, l2, bend)
    pts = [np.array(hip) + (j - np.array(hip)) * s for s in np.linspace(0, 1, 7)]
    pts += [j + (np.array(foot) - j) * s for s in np.linspace(0, 1, 7)[1:]]
    P3 = np.array([[p[0], y, p[1]] for p in pts])
    rad = np.concatenate([np.linspace(r[0][0], r[0][1], 7), np.linspace(r[1][0], r[1][1], 7)[1:]])
    V, F = sweep_geo(P3, rad, ring=14)
    legs = [Part(V, F, mats['fur'], np.zeros((len(V), 2)), name='leg', fur=fur)]
    px, py, pz = q['paw']
    V, F = ellipsoid((foot[0] + px * 0.45, y, foot[1]), (px, py, pz), segs=16)
    V = turn(V, np.array([foot[0], y, foot[1]]), (0, 1, 0), pitch)
    legs.append(Part(V, F, mats['fur'], np.zeros((len(V), 2)), name='paw', fur=dict(fur, count=400, length=0.015)))
    return legs


def quad_pose(look, rest, info, phase, sit=None):
    q = QUADS[look]
    xs, zc = info
    out = []
    bob = 0.008 * math.cos(4 * math.pi * phase) if sit is None else 0.0
    for p in rest:
        V = p.v + np.array([0, 0, bob])
        if p.name in ('ear', 'nose', 'eye'):
            V = turn(V, np.array([q['shoulder'][0] + 0.12, 0, q['shoulder'][1]]), (0, 1, 0), 0.03 * math.sin(2 * math.pi * phase))
        out.append(p.copy_with(V))
    for side, sy in (('l', -1), ('r', 1)):
        for end in ('h', 'f'):
            o = q['offsets'][side + end]
            hip = q['hip'] if end == 'h' else q['shoulder']
            l1, l2 = q['leg'] if end == 'h' else q['front_leg']
            ph = (phase + o) % 1
            D = q['duty']
            rest_z = q['paw'][2]
            bias = 0.02 if end == 'f' else -0.01
            if ph < D:
                u = ph / D
                fx, fz, pitch = hip[0] + bias + q['stride'] * (0.5 - u), rest_z, 0.0
            else:
                u = (ph - D) / (1 - D)
                fx = hip[0] + bias + q['stride'] * (-0.5 + u)
                fz = rest_z + q['lift'] * math.sin(math.pi * u)
                pitch = 0.5 * math.sin(math.pi * u)
            h = (hip[0], hip[1] + bob)
            out += _leg({'fur': rest[0].mat}, q, h, (fx, fz), l1, l2, 1 if end == 'h' else -1, sy * hip[2], pitch,
                        q['r'], q['legfur'])
    return out


def quad_sit(look, rest, info, which):
    """a bear sitting on its haunches, looking about"""
    q = QUADS[look]
    xs, zc = info
    hip = np.array([q['hip'][0], 0, q['hip'][1]])
    lean = 0.5
    out = []
    for p in rest:
        V = spine_bend(p.v, xs, zc, -0.55 * smoothstep(0.1, 0.32, xs), pivot=0.0)
        V = turn(V, hip, (0, 1, 0), -lean)
        V = V + np.array([0, 0, 0.12 - hip[2]])
        if p.name in ('ear', 'nose', 'eye') or p.name == 'body':
            pass
        out.append(p.copy_with(V))
    hip2 = np.array([hip[0], 0.12])
    sh = turn(np.array([[q['shoulder'][0], 0, q['shoulder'][1]]]), hip, (0, 1, 0), -lean)[0]
    sh2 = (sh[0], sh[2] + 0.12 - hip[2])
    mats = {'fur': rest[0].mat}
    for sy in (-1, 1):
        out += _leg(mats, q, sh2, (sh2[0] + 0.03, q['paw'][2]), *q['front_leg'], -1, sy * q['shoulder'][2], 0.0, q['r'], q['legfur'])
        knee = (hip2[0] + 0.2, 0.09)
        out += _leg(mats, q, (hip2[0], hip2[1]), (hip2[0] + 0.3, q['paw'][2]), 0.22, 0.12, 1, sy * q['hip'][2] * 1.1, 0.0,
                    q['r'], q['legfur'])
    return out


def _register():
    for look, c in SEALS.items():
        C.ANIMALS[look] = dict(size=c['size'], frames=12, water=False, elev=7,
                               materials=seal_materials, rest=seal_parts, pose=seal_pose)
    # one size and scale for all three, so it can switch between them in Reef
    for look, frames, pose, align in (('penguin', 20, penguin_pose, 'bottom'), ('penguin-slide', 6, penguin_slide, 'bottom'),
                                      ('penguin-swim', 12, penguin_swim, 'center')):
        C.ANIMALS[look] = dict(size=(150, 150), frames=frames, water=False, elev=6, k=PK, align=align,
                               materials=penguin_materials, rest=penguin_parts, pose=pose)
    for look, q in QUADS.items():
        def pose(look_, rest, info, phase, q=q):
            n = 12
            i = int(round(phase * (n + q['frames_sit'])))
            if i >= n:
                return quad_sit(look_, rest, info, i - n)
            return quad_pose(look_, rest, info, i / n)
        C.ANIMALS[look] = dict(size=q['size'], frames=12 + q['frames_sit'], water=False, elev=6,
                               materials=quad_materials, rest=quad_parts, pose=pose)


_register()

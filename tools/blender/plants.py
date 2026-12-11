"""
The tank's water plants as Blender renders: an eelgrass blade, a cabomba stem with
whorls of fine forked leaves and a bacopa stem with pairs of round, fleshy leaves.
Each is modelled straight and seen face-on in a tall, narrow texture (base at the
bottom); the page bends these strips with the water (src/engine/eco/Ecosystem.ts).

    python tools/blender/plants.py        # → src/assets/plants/{ribbon,feather,round}.webp
"""
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kit  # noqa: E402
from kit import rgba, link  # noqa: E402

REPO = os.path.dirname(os.path.dirname(HERE))
OUT = os.environ.get('PLANT_OUT', os.path.join(REPO, 'src', 'assets', 'plants'))
TMP = os.environ.get('PLANT_TMP', '/tmp/plantbake')
SAMPLES = int(os.environ.get('PLANT_SAMPLES', 32))
SIZE = {'ribbon': (64, 1024), 'feather': (192, 1024), 'round': (192, 1024)}
H = 10.0          # plant height in scene units; the width follows the texture's shape
TAU = 2 * math.pi


def leaf_material(name, base, tip, rough=0.45, coat=0.15, sss=0.25, veins=0.0):
    """olive at the base to a sunlit yellow-green at the top (UV v), lighter midrib (UV u
    near 0.5), fine parallel veins, specks of algae"""
    m, nt, out = kit.material(name)
    u, v = kit.uv_xy(nt)
    col = kit.mix_rgb(nt, kit.maprange(nt, v, 0.0, 1.0, smooth=True), rgba(base), rgba(tip))[4]
    mid = kit.maprange(nt, kit.op(nt, 'ABSOLUTE', kit.op(nt, 'SUBTRACT', u, 0.5)), 0.06, 0.0)
    col = kit.mix_rgb(nt, kit.op(nt, 'MULTIPLY', mid, 0.35), col, rgba('#d8f0a8'))[4]
    if veins:
        vein = kit.maprange(nt, kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', u, veins)), 0.6, 1.0)
        col = kit.mix_rgb(nt, kit.op(nt, 'MULTIPLY', vein, 0.25), col, rgba('#2c4a18'))[4]
    tc = kit.node(nt, 'ShaderNodeTexCoord')
    nz = kit.node(nt, 'ShaderNodeTexNoise')
    nz.inputs['Scale'].default_value = 60.0
    nz.inputs['Detail'].default_value = 3.0
    link(nt, tc.outputs['Object'], nz.inputs['Vector'])
    specks = kit.maprange(nt, nz.outputs['Fac'], 0.66, 0.74)
    col = kit.mix_rgb(nt, kit.op(nt, 'MULTIPLY', specks, 0.45), col, rgba('#6b5a22'))[4]
    p = kit.principled(nt, rough=rough, coat=coat, coat_rough=0.2, sss=sss, sss_scale=0.05)
    link(nt, col, p.inputs['Base Color'])
    link(nt, col, p.inputs['Subsurface Radius'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def tube(points, radii, ring=6):
    """a closed tube along points (n×3) with radius per point → V, F, uv (u round, v along)"""
    P = np.asarray(points, np.float64)
    R = np.broadcast_to(np.asarray(radii, np.float64), (len(P),))
    T = np.gradient(P, axis=0)
    T /= np.linalg.norm(T, axis=1, keepdims=True) + 1e-12
    up = np.where(np.abs(T[:, 2:3]) > 0.9, np.array([[1.0, 0, 0]]), np.array([[0, 0, 1.0]]))
    N = np.cross(T, up)
    N /= np.linalg.norm(N, axis=1, keepdims=True) + 1e-12
    B = np.cross(T, N)
    th = np.linspace(0, TAU, ring, endpoint=False)
    V = (P[:, None] + R[:, None, None] * (np.cos(th)[None, :, None] * N[:, None] + np.sin(th)[None, :, None] * B[:, None])).reshape(-1, 3)
    n = len(P)
    F = [[i * ring + j, i * ring + (j + 1) % ring, (i + 1) * ring + (j + 1) % ring, (i + 1) * ring + j]
         for i in range(n - 1) for j in range(ring)]
    V = np.concatenate([V, P[:1], P[-1:]])
    c0, c1 = len(V) - 2, len(V) - 1
    F += [[c0, (j + 1) % ring, j] for j in range(ring)]
    F += [[c1, (n - 1) * ring + j, (n - 1) * ring + (j + 1) % ring] for j in range(ring)]
    uv = np.concatenate([np.stack([np.tile(th / TAU, n), np.repeat(np.linspace(0, 1, n), ring)], 1), [[0.5, 0], [0.5, 1]]])
    return V, F, uv


class Bag:
    """meshes gathered into one object"""
    def __init__(self):
        self.V, self.F, self.UV, self.n = [], [], [], 0

    def add(self, V, F, uv):
        self.V.append(V)
        self.F += [[i + self.n for i in f] for f in F]
        self.UV.append(uv)
        self.n += len(V)

    def make(self, name, mat, subsurf=0):
        return kit.mesh(name, np.concatenate(self.V), self.F, uvs=np.concatenate(self.UV), mat=mat, subsurf=subsurf)


def eelgrass(width):
    """one long blade, cupped a little, rounded at the tip"""
    nu, nv = 9, 160
    u = np.linspace(0, 1, nu)
    v = np.linspace(0, 1, nv)
    wt = np.where(v < 0.86, 1.0, np.sqrt(np.clip(1 - ((v - 0.86) / 0.14) ** 2, 0, 1)))
    wt = wt * (0.8 + 0.2 * kit.smoothstep(0.0, 0.05, v))
    X = (u[None] - 0.5) * width * 0.92 * wt[:, None]
    Z = np.repeat(v[:, None] * H * 0.995, nu, 1)
    Y = -0.06 * width * (2 * u[None] - 1) ** 2 * np.ones((nv, 1))
    V = np.stack([X, Y, Z], -1).reshape(-1, 3)
    F = [[i * nu + j, i * nu + j + 1, (i + 1) * nu + j + 1, (i + 1) * nu + j] for i in range(nv - 1) for j in range(nu - 1)]
    uv = np.stack(np.meshgrid(u, v), -1).reshape(-1, 2)
    mat = leaf_material('eelgrass', '#3a5f22', '#a6c048', rough=0.4, coat=0.25, sss=0.3, veins=70.0)
    kit.mesh('blade', V, F, uvs=uv, mat=mat)


def cabomba(width):
    """a stem with whorls of six fan-shaped leaves, each forked twice into fine threads"""
    rng = np.random.default_rng(7)
    stem, leaves = Bag(), Bag()
    zs = np.linspace(0, H, 40)
    V, F, uv = tube(np.stack([0.01 * np.sin(zs * 1.3), np.zeros_like(zs), zs], 1), 0.045, ring=8)
    stem.add(V, F, uv)
    z = 0.25
    while z < H - 0.15:
        t = z / H
        L = width * (0.4 - 0.16 * t) * rng.uniform(0.9, 1.05)
        rot = rng.uniform(0, TAU)
        for k in range(6):
            a = rot + k * TAU / 6
            d = np.array([math.cos(a), math.sin(a), 0.0])
            rise = 0.35 + 0.25 * t
            base = np.array([0.0, 0.0, z])
            # the petiole, then three forks, each splitting in two
            p1 = base + L * 0.3 * (d + np.array([0, 0, rise]))
            V, F, uv = tube([base, (base + p1) / 2, p1], [0.022, 0.02, 0.018], ring=5)
            leaves.add(V, F, np.stack([uv[:, 0], np.full(len(uv), t)], 1))
            for f1 in (-0.5, 0.0, 0.5):
                d1 = np.array([math.cos(a + f1), math.sin(a + f1), rise * 1.2])
                p2 = p1 + L * 0.35 * d1 / np.linalg.norm(d1)
                V, F, uv = tube([p1, (p1 + p2) / 2, p2], [0.016, 0.014, 0.012], ring=5)
                leaves.add(V, F, np.stack([uv[:, 0], np.full(len(uv), t)], 1))
                for f2 in (-0.22, 0.22):
                    d2 = np.array([math.cos(a + f1 + f2), math.sin(a + f1 + f2), rise * 1.5])
                    p3 = p2 + L * 0.32 * d2 / np.linalg.norm(d2)
                    V, F, uv = tube([p2, (p2 + p3) / 2, p3], [0.011, 0.009, 0.005], ring=5)
                    leaves.add(V, F, np.stack([uv[:, 0], np.full(len(uv), t)], 1))
        z += 0.34 * (1 - 0.35 * t)
    stem.make('stem', leaf_material('stem', '#3c5a24', '#8aa83e', rough=0.5, sss=0.2))
    leaves.make('leaves', leaf_material('cabomba', '#3f6a26', '#b2d052', rough=0.45, coat=0.2, sss=0.35))


def bacopa(width):
    """a stem with pairs of round, thick leaves, each pair turned a quarter from the last"""
    rng = np.random.default_rng(3)
    stem, leaves = Bag(), Bag()
    zs = np.linspace(0, H, 40)
    V, F, uv = tube(np.stack([0.015 * np.sin(zs * 0.9), np.zeros_like(zs), zs], 1), 0.055, ring=8)
    stem.add(V, F, uv)
    z, pair = 0.35, 0
    while z < H - 0.25:
        t = z / H
        size = width * (0.27 - 0.08 * t) * rng.uniform(0.92, 1.05)
        a0 = math.pi / 4 + (pair % 2) * math.pi / 2 + rng.uniform(-0.2, 0.2)    # every leaf seen at a slant
        for side in (0, math.pi):
            a = a0 + side
            d = np.array([math.cos(a), math.sin(a), 0.0])
            up = math.radians(38 + 12 * t)
            ax = np.cos(up) * d + np.array([0, 0, math.sin(up)])
            # an oval leaf: a squashed sphere along ax, cupped up at its edges
            Ve, Fe = kit_ellipsoid(segs=18)
            Ve = Ve * np.array([size * 0.55, size * 0.42, size * 0.07])
            Ve[:, 2] += 0.35 * size * (Ve[:, 1] / (size * 0.42)) ** 2 * 0.2
            side_ax = np.cross(np.array([0, 0, 1.0]), d)
            side_ax /= np.linalg.norm(side_ax) + 1e-12
            nrm = np.cross(ax, side_ax)
            M = np.stack([ax, side_ax, nrm])
            Vw = np.array([0.0, 0.0, z]) + ax * size * 0.6 + Ve @ M
            uv = np.stack([0.5 + Ve[:, 1] / (size * 0.84), np.full(len(Ve), t)], 1)
            leaves.add(Vw, Fe, uv)
        z += 0.5 * (1 - 0.3 * t)
        pair += 1
    stem.make('stem', leaf_material('stem', '#4a5a26', '#8fae44', rough=0.5, sss=0.2))
    leaves.make('leaves', leaf_material('bacopa', '#3d6b25', '#9ccc4a', rough=0.3, coat=0.45, sss=0.4), subsurf=1)


def kit_ellipsoid(segs=18):
    """a unit sphere → V, F (scaled by the caller)"""
    th = np.linspace(0, np.pi, segs // 2 + 1)[1:-1]
    ph = np.linspace(0, TAU, segs, endpoint=False)
    V = [(0, 0, 1)] + [(math.sin(a) * math.cos(b), math.sin(a) * math.sin(b), math.cos(a)) for a in th for b in ph] + [(0, 0, -1)]
    R = len(ph)
    F = [[0, 1 + (j + 1) % R, 1 + j] for j in range(R)]
    F += [[1 + i * R + j, 1 + i * R + (j + 1) % R, 1 + (i + 1) * R + (j + 1) % R, 1 + (i + 1) * R + j]
          for i in range(len(th) - 1) for j in range(R)]
    last = len(V) - 1
    F += [[last, 1 + (len(th) - 1) * R + j, 1 + (len(th) - 1) * R + (j + 1) % R] for j in range(R)]
    return np.array(V, np.float64), F


BUILD = {'ribbon': eelgrass, 'feather': cabomba, 'round': bacopa}

if __name__ == '__main__':
    from PIL import Image
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(TMP, exist_ok=True)
    for kind in (sys.argv[1:] or list(BUILD)):
        w, h = SIZE[kind]
        width = H * w / h
        kit.reset(w, h, samples=SAMPLES)
        kit.tank_lights()
        kit.side_camera(-width / 2, 0, width, H, w, h)
        BUILD[kind](width)
        png = kit.render(os.path.join(TMP, f'{kind}.png'))
        dst = os.path.join(OUT, f'{kind}.webp')
        Image.open(png).save(dst, 'WEBP', quality=90, method=6)
        print('plant', kind, w, 'x', h, os.path.getsize(dst) // 1024, 'KB', flush=True)

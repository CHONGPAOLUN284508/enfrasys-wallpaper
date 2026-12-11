"""
Models every fish in 3D with Blender and renders it into the picture the page swims
(head right, tail left, same size and layout as the painted skin, at twice its
resolution). Each species is built from its description in src/sank/species.ts (and
the five first fish of src/engine/eco/paint.ts): a lofted body following the species'
outline with a real head (gill cover, mouth, snout), overlapping scales, see-through
fins with rays and dark margins, a wet eye with a coloured iris, the species' colours
and countershading; sharks get their own fins, tails, gill slits and skin. Lit from
above like the tank.

    python tools/blender/fish.py                 # every fish → src/assets/fish/<id>.webp
    python tools/blender/fish.py clown lion      # just these
    FISH_OUT=/tmp/f python tools/blender/fish.py # somewhere else
"""
import json, math, os, re, sys
import numpy as np
from PIL import Image
from scipy import ndimage as ndi

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import rgba, srgb8, node, link, setin, smoothstep

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.normpath(os.path.join(HERE, '..', '..'))
OS = 2  # output pixels per painted pixel

# silvery species (metal on the flanks), and how iridescent each one is
SILVER = {'sardine': 0.55, 'mackerel': 0.45, 'tuna': 0.4, 'barracuda': 0.5, 'icefish': 0.35, 'sword': 0.25,
          'sail': 0.25, 'flying': 0.35, 'tetra': 0.3, 'angel': 0.3, 'char': 0.1, 'cod': 0.05, 'snapper': 0.1}
IRID = {'tetra': 1.0, 'ember': 0.3, 'tang': 0.5, 'mackerel': 0.7, 'sardine': 0.8, 'tuna': 0.5, 'mahi': 0.6,
        'sail': 0.5, 'sword': 0.4, 'wrasse': 0.4, 'flying': 0.6, 'icefish': 0.5, 'damsel': 0.6, 'gramma': 0.3,
        'mandarin': 0.4, 'barracuda': 0.4, 'angel': 0.3}
# body width / height: deep thin fish are flat, fast swimmers round
WIDTH = {'ytang': 0.32, 'idol': 0.28, 'copperband': 0.3, 'emperor': 0.36, 'flame': 0.42, 'banggai': 0.42,
         'sergeant': 0.45, 'damsel': 0.45, 'clown': 0.52, 'mandarin': 0.75, 'lion': 0.55, 'parrot': 0.55,
         'picasso': 0.5, 'gramma': 0.48, 'snapper': 0.5, 'wrasse': 0.62, 'goby': 0.75, 'grouper': 0.62,
         'barracuda': 0.75, 'blacktip': 0.78, 'white': 0.8, 'whaleshark': 0.95, 'sword': 0.72, 'sail': 0.62,
         'tuna': 0.82, 'mahi': 0.45, 'mola': 0.3, 'angler': 0.85, 'flying': 0.75, 'sardine': 0.62, 'mackerel': 0.72,
         'trumpet': 0.95, 'char': 0.62, 'icefish': 0.6, 'cod': 0.68, 'boxfish': 0.9, 'cowfish': 0.9,
         'ember': 0.5, 'tetra': 0.52, 'tang': 0.42, 'angel': 0.28, 'gold': 0.62}
EYE = {'default': '#b88a3c', 'silver': '#8d989c', 'shark': '#1b1d1c', 'clown': '#e0761c', 'snapper': '#e04a30',
       'flame': '#e24a1a', 'tang': '#253553', 'tetra': '#b9c9cf', 'angler': '#3a3226', 'ember': '#c79a4a',
       'gold': '#c79a4a', 'angel': '#c46a3a', 'parrot': '#e0a030', 'lion': '#c8402a', 'mola': '#4a4e52'}
SHARKS = {'blacktip', 'white', 'whaleshark'}
# scale size as a share of body height (0: no scales you could see)
SCALE = {'ytang': 0, 'tang': 0, 'idol': 0, 'copperband': 0.04, 'emperor': 0.045, 'angel': 0.05, 'tetra': 0.13, 'gold': 0.11, 'ember': 0.1, 'parrot': 0.12, 'snapper': 0.09, 'tuna': 0.05, 'mackerel': 0.07,
         'sardine': 0.13, 'barracuda': 0.08, 'char': 0.05, 'cod': 0.06, 'grouper': 0.06, 'wrasse': 0.14, 'goby': 0.13,
         'mahi': 0.05, 'sail': 0.06, 'flying': 0.1, 'lion': 0.07, 'clown': 0.07, 'sword': 0, 'icefish': 0, 'trumpet': 0,
         'mandarin': 0, 'boxfish': 0, 'cowfish': 0, 'mola': 0, 'angler': 0, 'blacktip': 0, 'white': 0, 'whaleshark': 0}
# perch-like fish: the dorsal (and anal) fin starts with a row of spines
SPINY = {'clown', 'emperor', 'copperband', 'flame', 'sergeant', 'picasso', 'gramma', 'grouper', 'damsel',
         'parrot', 'wrasse', 'goby', 'snapper', 'banggai'}
# fish whose fins follow their family's plan rather than a perch's: one triangular dorsal
# (herrings, chars), two dorsals (barracudas, gobies), tunas' sickles and finlets, cod's three
ARCH = {'sardine': 'tri', 'char': 'tri', 'flying': 'rear', 'icefish': 'two', 'barracuda': 'two', 'goby': 'two',
        'tuna': 'scombrid', 'mackerel': 'scombrid', 'cod': 'three', 'trumpet': 'rear', 'sword': 'sword', 'mahi': 'mahi',
        'banggai': 'cardinal', 'idol': 'idol', 'angel': 'angel'}
# fins with a dark margin (and a pale line inside it): edge colour, inner colour
MARGIN = {'clown': ('#101010', None)}


# ------------------------------------------------------------ the catalogue

def load_species():
    src = open(os.path.join(REPO, 'src', 'sank', 'species.ts')).read()
    a = src.index('export const FISH: FishDef[] = [') + len('export const FISH: FishDef[] = ')
    b = src.index('\n];', a) + 2
    js = src[a:b]
    js = re.sub(r"([{,]\s*)([A-Za-z_]\w*)\s*:", r'\1"\2":', js)
    js = js.replace("'", '"')
    js = re.sub(r',\s*([}\]])', r'\1', js)
    return {d['id']: dict(d, kind='cat') for d in json.loads(js)}


# the five first fish (paint.ts), in the catalogue's terms plus their painter's numbers
ORIGINALS = {
    'ember': dict(kind='orig', L=66, H=30, tailLen=0.62, shape=1.0, finH=1.1, fork=0.0, veil=True,
                  pal=('#c73a12', '#ff7a1f', '#ffd2a1'), fin='rgba(255,128,48,0.55)', edge='rgba(255,214,170,0.75)',
                  dorsal=(0.3, 0.66, 0.65), anal=(0.28, 0.45, 0.5)),
    'tetra': dict(kind='orig', L=30, H=9, tailLen=0.28, shape=0.8, finH=0.7, fork=0.4, spread=0.62,
                  pal=('#4a5b63', '#b9c7cc', '#e9eef0'), fin='rgba(220,235,240,0.28)', edge='rgba(255,255,255,0.35)',
                  dorsal=(0.42, 0.58, 0.45 / 0.7), anal=(0.32, 0.44, 0.35 / 0.7)),
    'tang': dict(kind='orig', L=50, H=27, tailLen=0.32, shape=1.0, finH=0.7, fork=0.25, spread=0.75,
                 pal=('#06266e', '#1766e6', '#8cc4ff'), fin='rgba(40,110,235,0.55)', edge='rgba(6,20,60,0.85)',
                 dorsal=(0.18, 0.8, 0.22 / 0.7), anal=(0.2, 0.62, 0.2 / 0.7)),
    'angel': dict(kind='orig', L=46, H=40, tailLen=0.34, shape=1.25, finH=1.6, fork=0.4, spread=0.75,
                  pal=('#8f948f', '#d9dbd3', '#f3f1e6'), fin='rgba(215,215,200,0.45)', edge='rgba(40,40,40,0.65)',
                  dorsal=(0.25, 0.62, 0.95), anal=(0.25, 0.6, 0.85)),
    'gold': dict(kind='orig', L=40, H=17, tailLen=0.36, shape=1.0, finH=0.7, fork=0.55, spread=0.75,
                 pal=('#b8860b', '#ffcf3a', '#fff0b0'), fin='rgba(255,205,60,0.6)', edge='rgba(255,240,190,0.7)',
                 dorsal=(0.42, 0.58, 0.45 / 0.7), anal=(0.32, 0.44, 0.35 / 0.7)),
}


# ------------------------------------------------------------ layout (painter units, y down)

def q(a, c, b, n=14):
    """a quadratic curve a → b pulled toward c"""
    t = np.linspace(0, 1, n)[:, None]
    a, c, b = (np.asarray(v, np.float64) for v in (a, c, b))
    return (1 - t) ** 2 * a + 2 * (1 - t) * t * c + t ** 2 * b


def chain(*segs):
    out = [segs[0]]
    for s in segs[1:]:
        out.append(s[1:])
    return np.concatenate(out)


class Fish:
    pass


def layout(fid, d):
    f = Fish()
    f.id, f.d = fid, d
    feats = d.get('features', []) or []
    f.feats = feats
    L, H = d['L'], d['H']
    f.L, f.H = L, H
    f.shark = fid in SHARKS
    if d['kind'] == 'cat':
        f.S = 4
        tl = d['tail']
        tailLen = 0.04 if tl == 'none' else 0.3 if tl == 'long' else 0.34 if tl == 'shark' else d.get('tailLen', 0.32)
        f.tail = L * tailLen
        f.bill = L * 0.32 if 'bill' in feats else L * 0.12 if 'snout' in feats else 0
        dk = d['dorsal']
        f.finH = H * 1.6 if dk == 'sail' else H * 1.2 if dk in ('trail', 'spiny') else H * 0.9 if dk == 'shark' else H * 0.6
        wings = 'wings' in feats
        f.TH = H + max(f.finH, H * 1.4 if wings else 0) * 2
        f.total = f.tail + L + f.bill
        f.p = 0.22 * L
    else:
        f.S = 5
        f.tail = L * d['tailLen']
        f.bill = 0
        f.finH = H * d['finH']
        f.TH = H + f.finH * 2
        f.total = L + f.tail
        f.p = 0.24 * L
    f.ox, f.oy = f.tail, f.TH / 2
    f.hx = f.ox + L
    f.top, f.bot = f.oy - H / 2, f.oy + H / 2
    outline(f)
    return f


def outline(f):
    """top and bottom edges of the body (painter y, down) as functions of x"""
    d, L, H, ox, oy, p = f.d, f.L, f.H, f.ox, f.oy, f.p
    if f.id == 'mola':
        # a sunfish: a tall disc cut off square behind, the clavus beyond
        xs = np.linspace(ox + 0.1 * L, ox + L, 80)
        u = (xs - (ox + 0.1 * L)) / (0.9 * L)
        half = H * 0.5 * np.sqrt(np.clip(1 - ((u - 0.42) / 0.62) ** 2, 0, 1)) * (0.88 + 0.12 * u)
        half[0] = H * 0.36
        f.xs, f.ytop, f.ybot = xs, oy - half, oy + half * 0.97
        f.x0, f.x1 = xs[0], xs[-1]
        return
    if d.get('box'):
        r = 0.3 * H
        xs = np.linspace(ox + p, ox + L, 90)
        dx = np.minimum(xs - (ox + p), ox + L - xs)
        inset = np.where(dx < r, r - np.sqrt(np.clip(r * r - (r - dx) ** 2, 0, None)), 0)
        f.xs, f.ytop, f.ybot = xs, oy - H / 2 + inset, oy + H / 2 - inset
        f.x0, f.x1 = xs[0], xs[-1]
        return
    if d['kind'] == 'cat':
        h = d.get('head', 1)
        tip = (ox + L, oy + H * 0.04)
        top = chain(kit.bezier(tip, (ox + L * (1 - 0.03 / h), oy - H * 0.4 * h), (ox + L * 0.72, oy - H * 0.52), (ox + L * 0.5, oy - H * 0.5), 60),
                    kit.bezier((ox + L * 0.5, oy - H * 0.5), (ox + L * 0.33, oy - H * 0.46), (ox + p + L * 0.04, oy - H * 0.2), (ox + p, oy - H * 0.1), 60))
        bot = chain(kit.bezier((ox + p, oy + H * 0.1), (ox + p + L * 0.04, oy + H * 0.2), (ox + L * 0.33, oy + H * 0.44), (ox + L * 0.5, oy + H * 0.46), 60),
                    kit.bezier((ox + L * 0.5, oy + H * 0.46), (ox + L * 0.74, oy + H * 0.48), (ox + L * (1 - 0.03 / h), oy + H * 0.34 * h), tip, 60))
    else:
        s = 0.85 if f.id == 'angel' else d['shape']   # an angelfish's snout comes to a point
        top = chain(kit.bezier((ox + L, oy), (ox + L * 0.98, oy - H * 0.42 * s), (ox + L * 0.72, oy - H * 0.52), (ox + L * 0.5, oy - H * 0.5), 60),
                    kit.bezier((ox + L * 0.5, oy - H * 0.5), (ox + L * 0.33, oy - H * 0.46), (ox + p + L * 0.04, oy - H * 0.2), (ox + p, oy - H * 0.11), 60))
        bot = chain(kit.bezier((ox + p, oy + H * 0.11), (ox + p + L * 0.04, oy + H * 0.2), (ox + L * 0.33, oy + H * 0.44), (ox + L * 0.5, oy + H * 0.46), 60),
                    kit.bezier((ox + L * 0.5, oy + H * 0.46), (ox + L * 0.74, oy + H * 0.48), (ox + L * 0.98, oy + H * 0.36 * s), (ox + L, oy), 60))
    top = top[np.argsort(top[:, 0])]
    bot = bot[np.argsort(bot[:, 0])]
    x0, x1 = ox + p, ox + L
    xs = x0 + (x1 - x0) * (1 - np.cos(np.linspace(0, np.pi, 96))) / 2
    f.xs = xs
    f.ytop = np.interp(xs, top[:, 0], top[:, 1])
    f.ybot = np.interp(xs, bot[:, 0], bot[:, 1])
    f.x0, f.x1 = x0, x1
    if 'snout' in f.feats:
        snout(f)


def snout(f):
    """a tang's or idol's snout: the forehead falls in a hollow curve to a tube that ends in the mouth"""
    L, H, oy, hx, bl = f.L, f.H, f.oy, f.hx, f.bill
    tip_y = oy + H * 0.04
    hs = max(0.6, H * 0.075)
    xs = np.concatenate([f.xs[f.xs < hx - 0.03 * L], np.linspace(hx - 0.03 * L, hx + bl, 18)])
    top0 = np.interp(xs, f.xs, f.ytop)
    bot0 = np.interp(xs, f.xs, f.ybot)
    taper = 1 - 0.5 * smoothstep(hx - 0.03 * L, hx + bl, xs)
    wt = smoothstep(hx - 0.42 * L, hx + 0.02 * L, xs)
    wb = smoothstep(hx - 0.26 * L, hx + 0.01 * L, xs)
    f.ytop = top0 * (1 - wt) + (tip_y - hs * taper) * wt
    f.ybot = bot0 * (1 - wb) + (tip_y + hs * taper) * wb
    f.xs, f.x1 = xs, hx + bl


def edge_at(f, x):
    """(top, bottom) of the body at x, painter units"""
    return np.interp(x, f.xs, f.ytop), np.interp(x, f.xs, f.ybot)


def head_geom(f):
    """the eye, the gill cover's edge and the mouth (painter units, y down)"""
    d, L, H, oy, hx = f.d, f.L, f.H, f.oy, f.hx
    h = d.get('head', 1) if d['kind'] == 'cat' else 1
    g = Fish()
    if d['kind'] == 'cat':
        g.er = (max(1.0, H * 0.042) if f.shark else max(1.4, H * 0.09)) * d.get('eye', 1)
        g.ex = hx - max(g.er * 2.2, L * (0.07 if f.shark else 0.12))
        g.ey = oy - H * (0.1 if f.shark else 0.12)
    else:
        g.er = max(1.3, H * 0.085) * 1.15
        g.ex, g.ey = f.ox + L * 0.86, oy - H * 0.1
    # the gill cover: the back half of an ellipse, crossing the middle at gx
    g.gx = hx - L * 0.23 * math.sqrt(h)
    g.grx, g.gry, g.gcy = L * 0.12, H * 0.44, oy + H * 0.05
    tipy = oy + H * 0.04
    if f.shark:
        g.mouth = [(hx - L * 0.045, oy + H * 0.24), (hx - L * 0.09, oy + H * 0.31), (hx - L * 0.14, oy + H * 0.3)]
    elif 'snout' in f.feats:
        g.mouth = [(f.x1 - 0.05, tipy), (f.x1 - L * 0.02, tipy + H * 0.012)]
    else:
        g.mouth = [(f.x1 - 0.1, tipy), (f.x1 - L * 0.045, tipy + H * 0.028), (f.x1 - L * 0.08, tipy + H * 0.04)]
    return g


# ------------------------------------------------------------ fins (painter units, y down)

def tail_fin(f):
    d, L, H, ox, oy, tail = f.d, f.L, f.H, f.ox, f.oy, f.tail
    tx = ox + f.p
    if d['kind'] == 'orig':
        if d.get('veil'):
            pts = []
            for i in range(21):
                t = i / 20
                a = -1 + 2 * t
                r = tail * (0.82 + 0.18 * math.cos(a * math.pi * 1.5))
                pts.append((ox + f.p - r * (0.85 + 0.15 * abs(a)), oy + a * f.finH * 0.95 * (0.9 + 0.1 * math.sin(t * 9))))
        else:
            pts = []
            tail = min(tail, max(1.2 * H - 0.6 * f.p, 0.4 * H))
            for i in range(13):
                t = i / 12
                a = -1 + 2 * t
                depth = 1 - d['fork'] * (1 - abs(a)) ** 2
                pts.append((ox + f.p - tail * depth, oy + a * H * d['spread']))
        return kit.catmull(pts + [(tx + 2, oy + H * 0.12), (tx + 2, oy - H * 0.12)], 6)
    k = d['tail']
    # a real caudal fin is about as long as the body is deep: slender fish get a shorter one
    # (the fin shows from its root at ox + p back to its tips near ox - 0.9 tail)
    cap = {'fork': 1.3, 'lunate': 1.4, 'square': 1.1}.get(k)
    if cap and not f.shark:
        tail = min(tail, max((cap * H - f.p) / 0.9, 0.3 * H))
    if k == 'fork':
        rt, rb = (tx + 3, oy - H * 0.09), (tx + 3, oy + H * 0.09)
        tu, tl, nt = (ox - tail * 0.9, oy - H * 0.62), (ox - tail * 0.9, oy + H * 0.62), (ox - tail * 0.25, oy)
        return chain(q(rt, (ox - tail * 0.1, oy - H * 0.42), tu), q(tu, (ox - tail * 0.47, oy - H * 0.22), nt),
                     q(nt, (ox - tail * 0.47, oy + H * 0.22), tl), q(tl, (ox - tail * 0.1, oy + H * 0.42), rb))
    if k == 'lunate':
        rt, rb = (tx + 3, oy - H * 0.06), (tx + 3, oy + H * 0.06)
        tu, tl, nt = (ox - tail * 0.7, oy - H * 0.85), (ox - tail * 0.7, oy + H * 0.85), (ox - tail * 0.35, oy)
        return chain(q(rt, (ox + tail * 0.02, oy - H * 0.62), tu), q(tu, (ox - tail * 0.5, oy - H * 0.3), nt),
                     q(nt, (ox - tail * 0.5, oy + H * 0.3), tl), q(tl, (ox + tail * 0.02, oy + H * 0.62), rb))
    if k == 'square':
        rt, rb = (tx + 3, oy - H * 0.09), (tx + 3, oy + H * 0.09)
        cu, cl = (ox - tail * 0.8, oy - H * 0.47), (ox - tail * 0.8, oy + H * 0.47)
        return chain(q(rt, (ox - tail * 0.25, oy - H * 0.4), cu), q(cu, (ox - tail * 0.88, oy), cl), q(cl, (ox - tail * 0.25, oy + H * 0.4), rb))
    if k == 'shark':
        # real sharks: a lamnid's crescent (white), a requiem shark's long upper lobe with its
        # notch (blacktip), the whale shark's tall half-moon
        P = tx
        top, bot = (P + 2, oy - H * 0.1), (P + 2, oy + H * 0.1)
        if f.id == 'white':
            ut, lt, ap = (P - L * 0.25, oy - H * 0.68), (P - L * 0.205, oy + H * 0.58), (P - L * 0.085, oy - H * 0.02)
            return chain(q(top, (P - L * 0.1, oy - H * 0.34), ut), q(ut, (P - L * 0.13, oy - H * 0.22), ap),
                         q(ap, (P - L * 0.115, oy + H * 0.2), lt), q(lt, (P - L * 0.085, oy + H * 0.3), bot))
        if f.id == 'whaleshark':
            ut, lt, ap = (P - L * 0.23, oy - H * 0.9), (P - L * 0.16, oy + H * 0.62), (P - L * 0.075, oy + H * 0.02)
            return chain(q(top, (P - L * 0.09, oy - H * 0.42), ut), q(ut, (P - L * 0.12, oy - H * 0.3), ap),
                         q(ap, (P - L * 0.1, oy + H * 0.22), lt), q(lt, (P - L * 0.06, oy + H * 0.3), bot))
        ut, n0, n1 = (P - L * 0.27, oy - H * 0.74), (P - L * 0.222, oy - H * 0.5), (P - L * 0.198, oy - H * 0.43)
        ap, lt = (P - L * 0.1, oy + H * 0.04), (P - L * 0.145, oy + H * 0.5)
        return chain(q(top, (P - L * 0.13, oy - H * 0.38), ut), q(ut, (P - L * 0.245, oy - H * 0.58), n0),
                     q(n0, (P - L * 0.205, oy - H * 0.45), n1), q(n1, (P - L * 0.14, oy - H * 0.2), ap),
                     q(ap, (P - L * 0.125, oy + H * 0.26), lt), q(lt, (P - L * 0.07, oy + H * 0.26), bot))
    if k in ('round', 'long'):
        cx, ry = tx - tail * 0.45, H * (0.3 if k == 'long' else 0.42)
        th = np.linspace(0.32 * np.pi, 1.68 * np.pi, 40)
        ell = np.stack([cx + np.cos(th) * tail * 0.6, oy - np.sin(th) * ry], 1)
        return np.concatenate([[(tx + 3, oy - ry * 0.35)], ell, [(tx + 3, oy + ry * 0.35)]])
    if k == 'none' and f.id == 'mola':
        # the clavus: a scalloped rudder along the cut-off back
        x0 = f.x0
        rim = [(x0 - (2.2 + 0.8 * abs(math.cos(z * math.pi * 3.5))) * (1 - 0.35 * z * z), oy + z * H * 0.36) for z in np.linspace(-1, 1, 41)]
        return np.array([(x0 + 2.5, oy - H * 0.36)] + rim + [(x0 + 2.5, oy + H * 0.36)])
    return None


def shark_fin(f, front, back, hgt, up, y0=None):
    """a shark's (or a sunfish's) fin: a straight leading edge swept back to the tip, a
    hollow trailing edge, a free rear corner; front/back are where its base starts and ends"""
    H = f.H
    s = -1 if up else 1
    w = front - back
    if y0 is None:
        t, b = edge_at(f, (front + back) / 2)
        y0 = t + H * 0.1 if up else b - H * 0.1
    tip = (back - w * 0.3, y0 + s * hgt)
    rc = (back - w * 0.12, y0 + s * hgt * 0.12)
    pts = chain(q((front, y0), (front - w * 0.35, y0 + s * hgt * 0.72), tip),
                q(tip, (back + w * 0.12, y0 + s * hgt * 0.42), rc),
                q(rc, (back + w * 0.02, y0 + s * hgt * 0.04), (back + w * 0.1, y0)))
    return pts, ((front + back) / 2, y0)


def spiny_outline(a, b, y0, s, h_sp, h_soft, n=8, notch=0.86, soft_len=0.5):
    """a perch's fin: a row of spines joined by notched membrane, then a rounded soft lobe.
    b is the front (toward the head), a the back; s is -1 for a dorsal, +1 for an anal fin"""
    m = b - (b - a) * (1 - soft_len)
    pts = [(b + 0.3, y0)]
    xs = np.linspace(b, m, n)
    for i, x in enumerate(xs):
        t = i / max(1, n - 1)
        h = h_sp * (0.45 + 0.55 * min(1.0, t * 2.5))
        lean = h * 0.22
        pts.append((x - lean, y0 + s * h))
        if i < n - 1:
            pts.append(((x + xs[i + 1]) / 2 - lean * 0.8, y0 + s * h * notch))
    sx, sy = pts[-1]
    w = m - a
    lobe = chain(q((sx, sy), (m - w * 0.12, y0 + s * h_soft * 1.05), (m - w * 0.5, y0 + s * h_soft)),
                 q((m - w * 0.5, y0 + s * h_soft), (a - w * 0.12, y0 + s * h_soft * 0.95), (a - w * 0.06, y0 + s * h_soft * 0.35)),
                 q((a - w * 0.06, y0 + s * h_soft * 0.35), (a, y0 + s * h_soft * 0.08), (a + 0.3, y0)))
    return np.concatenate([np.array(pts), lobe[1:]])


def median_fins(f):
    """dorsal, anal (and a shark's pelvic) fins: dicts of outline, root, kind and
    (for fins along the back) the base they rise from"""
    d, L, H, ox, oy = f.d, f.L, f.H, f.ox, f.oy
    out = []
    if f.shark:
        p = f.p
        first = (0.58, 0.44) if f.id == 'whaleshark' else (0.64, 0.5)
        for fr, bk, hgt, up in ((ox + L * first[0], ox + L * first[1], H * 0.62, True),
                                (ox + L * 0.4, ox + L * 0.33, H * 0.24, False),
                                (ox + p + L * 0.1, ox + p + L * 0.055, H * 0.14, True),
                                (ox + p + L * 0.085, ox + p + L * 0.045, H * 0.11, False)):
            pts, root = shark_fin(f, fr, bk, hgt, up)
            out.append(dict(outline=pts, root=root, kind='flesh'))
        return out
    if f.id == 'mola':
        for up in (True, False):
            pts, root = shark_fin(f, ox + L * 0.4, ox + L * 0.24, f.finH * 0.95, up)
            out.append(dict(outline=pts, root=root, kind='flesh'))
        return out

    def soft(pts, a, b, y0, up, kind='soft'):
        return dict(outline=pts, root=((a + b) / 2, y0 + (H * 0.3 if up else -H * 0.3)), kind=kind, base=(a, b, y0, up))

    def tri(front, back, hgt, up, kind='soft'):
        pts, root = shark_fin(f, front, back, hgt, up)
        t_, b_ = edge_at(f, (front + back) / 2)
        return dict(outline=pts, root=root, kind=kind, base=(back, front, t_ + H * 0.1 if up else b_ - H * 0.1, up))

    arch = ARCH.get(f.id)
    fh = f.finH
    X = lambda v: ox + L * v
    if arch:
        if arch == 'tri':
            out += [tri(X(0.62), X(0.49), fh * 0.78, True), tri(X(0.38), X(0.29), fh * 0.45, False)]
            if f.id == 'char':
                out.append(tri(X(0.33), X(0.285), fh * 0.26, True, 'adipose'))
        elif arch == 'two':
            out += [tri(X(0.64), X(0.54), fh * 0.66, True), tri(X(0.45), X(0.34), fh * 0.6, True), tri(X(0.43), X(0.33), fh * 0.55, False)]
        elif arch == 'scombrid':
            out += [tri(X(0.69), X(0.5), fh * 0.45, True), tri(X(0.47), X(0.39), fh * 0.95, True), tri(X(0.45), X(0.38), fh * 0.9, False)]
        elif arch == 'three':
            for fr, bk, hh, up in ((0.69, 0.58, 0.72, True), (0.54, 0.43, 0.64, True), (0.39, 0.3, 0.56, True),
                                   (0.53, 0.42, 0.5, False), (0.38, 0.3, 0.45, False)):
                out.append(tri(X(fr), X(bk), fh * hh, up))
        elif arch == 'rear':
            out += [tri(X(0.42), X(0.32), fh * 0.85, True), tri(X(0.4), X(0.31), fh * 0.75, False)]
        elif arch == 'sword':
            out += [tri(X(0.76), X(0.64), fh * 1.0, True), tri(X(0.31), X(0.28), fh * 0.22, True),
                    tri(X(0.52), X(0.43), fh * 0.45, False), tri(X(0.31), X(0.28), fh * 0.2, False)]
        elif arch == 'mahi':
            # one long fin from the nape to the tail, and a long anal fin
            y0 = f.top + H * 0.14
            pts = chain(q((X(0.86), y0), (X(0.84), y0 - fh * 0.75), (X(0.74), y0 - fh * 0.62)),
                        q((X(0.74), y0 - fh * 0.62), (X(0.45), y0 - fh * 0.5), (X(0.26), y0 - fh * 0.32)),
                        q((X(0.26), y0 - fh * 0.32), (X(0.24), y0 - fh * 0.1), (X(0.27), y0)))
            out.append(soft(pts, X(0.27), X(0.86), y0, True))
            y1 = f.bot - H * 0.14
            pts = chain(q((X(0.56), y1), (X(0.54), y1 + fh * 0.45), (X(0.46), y1 + fh * 0.42)),
                        q((X(0.46), y1 + fh * 0.42), (X(0.33), y1 + fh * 0.36), (X(0.27), y1 + fh * 0.22)),
                        q((X(0.27), y1 + fh * 0.22), (X(0.25), y1 + fh * 0.06), (X(0.28), y1)))
            out.append(soft(pts, X(0.28), X(0.56), y1, False))
        elif arch in ('idol', 'cardinal'):
            # a fin that rises into a long, thin streamer
            for up in (True, False):
                if not up and f.id == 'idol':
                    y1 = f.bot - H * 0.14
                    out.append(tri(X(0.6), X(0.36), fh * 0.62, False))
                    continue
                s_ = -1 if up else 1
                y0 = f.top + H * 0.14 if up else f.bot - H * 0.14
                a, b = (X(0.32), X(0.72)) if f.id == 'idol' else (X(0.33), X(0.52))
                tip = (X(0.1), y0 + s_ * fh * (1.02 if f.id == 'idol' else 0.8))
                top_ = (X(0.6) if f.id == 'idol' else X(0.47), y0 + s_ * fh * (0.62 if f.id == 'idol' else 0.45))
                low = (X(0.5) if f.id == 'idol' else X(0.4), y0 + s_ * fh * (0.5 if f.id == 'idol' else 0.38))
                pts = chain(q((b, y0), (b - L * 0.02, y0 + s_ * fh * 0.4), top_),
                            q(top_, (X(0.4), y0 + s_ * fh * 0.98 * (1 if f.id == 'idol' else 0.8)), tip),
                            q(tip, (X(0.38), y0 + s_ * fh * 0.93 * (1 if f.id == 'idol' else 0.8)), low),
                            q(low, (X(0.4) if f.id == 'idol' else X(0.36), y0 + s_ * fh * 0.3), (a, y0)))
                out.append(soft(pts, a, b, y0, up))
            if f.id == 'banggai':
                out.append(tri(X(0.7), X(0.6), fh * 0.75, True))
        elif arch == 'angel':
            # an angelfish: tall swept triangles above and below
            out += [tri(X(0.74), X(0.32), H * 0.98, True), tri(X(0.6), X(0.3), H * 0.92, False)]
        if 'finlets' in f.feats:
            n = 7
            for i in range(n):
                x = ox + f.p + 1.2 + i * (L * 0.37 - f.p - 1.2) / (n - 1)
                t, b = edge_at(f, x)
                sc = L / 80
                for y, s_ in ((t + 0.3, -1), (b - 0.3, 1)):
                    out.append(dict(outline=np.array([(x - 0.4 * sc, y), (x - 1.8 * sc, y + s_ * 2.2 * sc), (x + 1.0 * sc, y + s_ * 0.3 * sc),
                                                       (x + 0.9 * sc, y - s_ * 0.6 * sc)]), root=(x, y), kind='finlet'))
        return out

    if d['kind'] == 'orig':
        for sign, spec in ((-1, d['dorsal']), (1, d['anal'])):
            start, end, k = spec
            hgt = f.finH * k
            y0 = oy + sign * H * 0.36
            pts = [(ox + L * start, y0)]
            for i in range(11):
                t = i / 10
                x = ox + L * (start + (end - start) * t)
                prof = math.sin(t * math.pi) ** 0.7 * (1 - 0.3 * t)
                pts.append((x - hgt * 0.4 * t, oy + sign * (H * 0.42 + hgt * prof)))
            pts.append((ox + L * end, oy + sign * H * 0.34))
            out.append(soft(kit.catmull(pts, 5), ox + L * start, ox + L * end, y0, sign < 0))
        return out

    def one(kind, up):
        s = -1 if up else 1
        y0 = f.top + H * 0.14 if up else f.bot - H * 0.14
        a, b = ox + L * 0.35, ox + L * 0.7
        fh = f.finH
        if f.id in SPINY and kind in ('low', 'tall', 'spiny'):
            if up:
                a, b = ox + L * 0.3, ox + L * 0.72
                hs, hf, n = {'low': (0.5, 0.62), 'tall': (0.6, 0.95), 'spiny': (0.34, 0.36)}[kind] + (8,)
            else:
                a, b = ox + L * 0.3, ox + L * 0.5
                hs, hf, n = {'low': (0.4, 0.56), 'tall': (0.5, 0.92), 'spiny': (0.3, 0.34)}[kind] + (3,)
            pts = spiny_outline(a, b, y0, s, fh * hs, fh * hf, n=n, soft_len=0.5 if up else 0.7)
            return soft(pts, a, b, y0, up)
        if kind == 'low':
            pts = [(b, y0), (b - L * 0.03, y0 + s * fh * 0.42), (b - L * 0.1, y0 + s * fh * 0.55), (a + L * 0.12, y0 + s * fh * 0.56),
                   (a + L * 0.04, y0 + s * fh * 0.42), (a - L * 0.01, y0 + s * fh * 0.1), (a, y0)]
        elif kind == 'tall':
            pts = [(b, y0), (b - L * 0.04, y0 + s * fh * 0.6), (b - L * 0.14, y0 + s * fh * 0.95), (a + L * 0.1, y0 + s * fh * 0.92),
                   (a + L * 0.02, y0 + s * fh * 0.6), (a - L * 0.02, y0 + s * fh * 0.15), (a, y0)]
        elif kind == 'sail':
            a, b = ox + L * 0.3, ox + L * 0.85
            pts = [(b, y0), (ox + L * 0.8, y0 + s * fh * 0.6), (ox + L * 0.72, y0 + s * fh * 0.98), (ox + L * 0.55, y0 + s * fh * 1.0),
                   (ox + L * 0.42, y0 + s * fh * 0.9), (ox + L * 0.33, y0 + s * fh * 0.45), (a, y0)]
        elif kind == 'trail':
            pts = [(b, y0), (ox + L * 0.6, y0 + s * fh * 0.55), (ox + L * 0.42, y0 + s * fh * 0.85), (ox + L * 0.15, y0 + s * fh * 1.05),
                   (ox + L * 0.38, y0 + s * fh * 0.6), (ox + L * 0.48, y0 + s * fh * 0.3), (a, y0)]
        elif kind == 'spiny':
            pts = [(b, y0), (b, y0 + s * fh * 0.42), (a + (b - a) * 0.5, y0 + s * fh * 0.36), (a, y0 + s * fh * 0.3), (a, y0)]
            return soft(np.asarray(kit.catmull(pts, 4)), a, b, y0, up, 'spiny')
        else:
            return None
        return soft(kit.catmull(pts, 5, closed=True), a, b, y0, up)

    if d['dorsal'] not in ('none', 'shark'):
        r = one(d['dorsal'], True)
        if r:
            out.append(r)
    if d.get('anal') and d['anal'] not in ('none', 'shark'):
        r = one(d['anal'], False)
        if r:
            out.append(r)
    if 'finlets' in f.feats:
        for i in range(6):
            x = ox + f.p + 2 + i * 3.2
            t, b = edge_at(f, x)
            for y, s in ((t + 0.3, -1), (b - 0.3, 1)):
                out.append(dict(outline=np.array([(x - 0.4, y), (x - 1.6, y + s * 2.4), (x + 1.2, y + s * 0.2), (x + 1.0, y - s * 0.6)]),
                                root=(x, y), kind='finlet'))
    return out


def paired_fins(f):
    """pectoral (and pelvic) fins on the camera's side: dicts of outline, root, kind"""
    d, L, H, oy, hx = f.d, f.L, f.H, f.oy, f.hx
    out = []
    if d['kind'] == 'orig':
        ox = f.ox
        pts = chain(q((ox + L * 0.74, oy + H * 0.08), (ox + L * 0.58, oy + H * 0.35), (ox + L * 0.56, oy + H * 0.2)),
                    q((ox + L * 0.56, oy + H * 0.2), (ox + L * 0.64, oy + H * 0.1), (ox + L * 0.74, oy + H * 0.08)))
        out.append(dict(outline=pts, root=(ox + L * 0.73, oy + H * 0.09), kind='pec'))
        if f.id == 'angel':
            # the long thread-like pelvic fins hanging from the throat
            r0 = (ox + L * 0.72, oy + H * 0.36)
            tip = (ox + L * 0.5, oy + H * 1.55)
            pts = chain(q(r0, (ox + L * 0.66, oy + H * 1.0), tip), q(tip, (ox + L * 0.69, oy + H * 1.0), (ox + L * 0.76, oy + H * 0.34)))
            out.append(dict(outline=pts, root=r0, kind='pelvic'))
        return out
    if ARCH.get(f.id) == 'scombrid':
        g = head_geom(f)
        rx, ry = g.gx - 0.2, oy - H * 0.02
        pts = chain(q((rx, ry - H * 0.06), (rx - L * 0.12, ry - H * 0.08), (rx - L * 0.25, ry + H * 0.02)),
                    q((rx - L * 0.25, ry + H * 0.02), (rx - L * 0.1, ry + H * 0.05), (rx, ry + H * 0.07)))
        out.append(dict(outline=pts, root=(rx, ry), kind='pec'))
        return out
    if f.shark:
        r0, r1 = (hx - L * 0.255, oy + H * 0.2), (hx - L * 0.33, oy + H * 0.27)
        tip = (hx - L * 0.43, oy + H * 0.82)
        pts = chain(q(r0, (hx - L * 0.29, oy + H * 0.62), tip), q(tip, (hx - L * 0.35, oy + H * 0.5), r1))
        out.append(dict(outline=pts, root=((r0[0] + r1[0]) / 2, (r0[1] + r1[1]) / 2), kind='pecflesh'))
        return out
    if 'wings' in f.feats:
        ox = f.ox
        pts = chain(q((ox + L * 0.72, oy - H * 0.02), (ox + L * 0.55, oy - H * 1.3), (ox + L * 0.22, oy - H * 1.25)),
                    q((ox + L * 0.22, oy - H * 1.25), (ox + L * 0.3, oy - H * 0.6), (ox + L * 0.36, oy - H * 0.15)),
                    q((ox + L * 0.36, oy - H * 0.15), (ox + L * 0.55, oy - H * 0.05), (ox + L * 0.72, oy + H * 0.06)))
        out.append(dict(outline=pts, root=(ox + L * 0.71, oy + H * 0.02), kind='wing'))
        return out
    if 'spines' in f.feats or f.id == 'mola':
        return out  # the lionfish's fans are built with their spines
    # a rounded fan just behind the gill cover, folded back along the flank
    g = head_geom(f)
    rx, ry = g.gx - 0.2, oy + H * 0.08
    ln, wd = L * 0.19, H * 0.13
    pts = chain(q((rx, ry - wd * 0.45), (rx - ln * 0.5, ry - wd * 0.95), (rx - ln * 0.92, ry - wd * 0.5)),
                q((rx - ln * 0.92, ry - wd * 0.5), (rx - ln * 1.08, ry + wd * 0.35), (rx - ln * 0.82, ry + wd * 1.05)),
                q((rx - ln * 0.82, ry + wd * 1.05), (rx - ln * 0.45, ry + wd * 1.0), (rx, ry + wd * 0.45)))
    out.append(dict(outline=pts, root=(rx, ry), kind='pec'))
    if not d.get('box') and f.id not in ('trumpet', 'angler', 'goby', 'mandarin'):
        px = g.gx + L * 0.01
        _, b = edge_at(f, px)
        pts = chain(q((px, b - H * 0.06), (px - L * 0.05, b + H * 0.05), (px - L * 0.13, b + H * 0.16)),
                    q((px - L * 0.13, b + H * 0.16), (px - L * 0.06, b + H * 0.02), (px - L * 0.04, b - H * 0.07)))
        out.append(dict(outline=pts, root=(px, b - H * 0.06), kind='pelvic'))
    return out


# ------------------------------------------------------------ colour and height maps

def maps(f, W, Hh):
    """the body as seen from the side: its colours (RGBA uint8) and a height map for the
    surface relief (scales, gill cover, slits), W × Hh px, painter y down"""
    d, L, H, ox, oy, hx = f.d, f.L, f.H, f.ox, f.oy, f.hx
    g = head_geom(f)
    k = f.S * OS
    X = (np.arange(W) + 0.5) / k
    Y = (np.arange(Hh) + 0.5) / k
    XX, YY = np.meshgrid(X, Y)
    top = np.interp(X, f.xs, f.ytop)[None, :]
    bot = np.interp(X, f.xs, f.ybot)[None, :]
    mid = (top + bot) / 2
    t = np.clip((YY - top) / np.maximum(bot - top, 1e-3), 0, 1)
    c = [srgb8(x)[0] for x in (d['colors'] if d['kind'] == 'cat' else d['pal'])]
    img = np.zeros((Hh, W, 3), np.float32)
    if f.shark:
        # a slate back meeting a white belly along a crisp, wavering line
        line = 0.55 + 0.03 * np.sin(XX * 0.21 + 0.6) + 0.018 * np.sin(XX * 0.57 + 2) + 0.03 * smoothstep(hx - L * 0.3, hx, XX)
        belly = smoothstep(line - 0.03, line + 0.03, t)
        for ch in range(3):
            back = c[0][ch] + (c[1][ch] - c[0][ch]) * np.clip(t / line, 0, 1)
            img[..., ch] = back * (1 - belly) + c[2][ch] * belly
    else:
        stops = [0, 0.5, 1.0] if d['kind'] == 'cat' else [0, 0.45, 1.0]
        for ch in range(3):
            img[..., ch] = np.interp(t, stops, [c[0][ch], c[1][ch], c[2][ch]])
    hgt = np.full((Hh, W), 0.5, np.float32)
    rng = np.random.default_rng(abs(hash(f.id)) % (2 ** 32))
    u = np.clip((XX - ox) / L, 0, 1)
    soft = lambda dist, w: np.clip(0.5 - dist / w, 0, 1)

    def paint(mask, colour, alpha=1.0):
        nonlocal img
        col, a = srgb8(colour) if isinstance(colour, str) else (np.asarray(colour, np.float32), 1.0)
        m = (mask * a * alpha)[..., None]
        img = img * (1 - m) + col[None, None, :] * m

    def wobble(scale, amp):
        n = ndi.gaussian_filter(rng.standard_normal((Hh, W)).astype(np.float32), scale * k)
        return n / (n.std() + 1e-6) * amp

    for pt in d.get('pattern', []) or []:
        kd = pt['kind']
        if kd == 'bands':
            wob = wobble(1.2, 0.25)
            for fx in pt['at']:
                xc = ox + L * fx + 0.05 * H * (1 - (2 * t - 1) ** 2) + wob
                hw = L * pt['w'] / 2
                dist = np.abs(XX - xc) - hw
                if pt.get('edge'):
                    paint(soft(dist - 0.9, 0.35), pt['edge'])
                paint(soft(dist, 0.35), pt['color'])
        elif kd == 'hlines':
            n = pt['n']
            lw = H * 0.18 if n == 1 else H / (n * 3)
            for i in range(n):
                tl = 0.5 if n == 1 else (i + 1) / (n + 1)
                yl = top + tl * (bot - top) - 0.06 * H * np.sin(np.pi * u)
                fade = 1.0 if n > 1 else smoothstep(ox + f.p, ox + f.p + 3, XX)
                widen = 1.0 if n > 1 else 0.7 + 0.6 * (1 - u)
                paint(soft(np.abs(YY - yl) - lw * widen / 2, 0.4) * fade, pt['color'])
        elif kd == 'spots':
            r = np.random.default_rng(int(pt['seed'] * 1e6))
            n, scale = pt['n'], 1.0
            if f.id == 'boxfish':
                n, scale = pt['n'] * 3, 0.42
            for i in range(n):
                sx = ox + f.p + r.random() * (L - f.p) * 0.9
                sy = oy - H / 2 + r.random() * H
                rr = pt['r'] * (0.8 + 0.4 * r.random()) * scale
                if f.id == 'sardine':
                    sx = ox + L * (0.68 - i * 0.075)
                    sy = np.interp(sx, f.xs, f.ytop) + H * 0.3
                    rr = pt['r'] * 0.42
                paint(soft(np.hypot(XX - sx, YY - sy) - rr, 0.35), pt['color'])
        elif kd == 'waves':
            n = pt['n']
            full = f.id == 'mandarin'
            for i in range(n * (2 if full else 1)):
                xi = ox + f.p + ((i % n) + 0.5) / n * (L - f.p) + (2.0 if i >= n else 0)
                span = H if full else 0.55 * H
                y0 = f.top if i < n else oy
                yy = np.clip((YY - y0) / span, 0, 1)
                xl = xi + 3 * np.sin(yy * np.pi * 1.6 + i) + (2 * yy if not full else 0)
                inside = (YY >= y0) & (YY <= y0 + span)
                paint(soft(np.abs(XX - xl) - 0.04 * H, 0.4) * inside, pt['color'])
        elif kd == 'split':
            xs = ox + L * pt['at']
            paint(smoothstep(xs + 1.2, xs - 1.2, XX), pt['color'])
        elif kd == 'mottle':
            for i in range(pt['n']):
                sx, sy = ox + f.p + rng.random() * (L - f.p), oy - H / 2 + rng.random() * H
                ax, ay, an = 1.5 + rng.random() * 2.5, 1 + rng.random() * 2, rng.random() * 3
                dx, dy = XX - sx, YY - sy
                ex = (dx * np.cos(an) + dy * np.sin(an)) / ax
                ey = (-dx * np.sin(an) + dy * np.cos(an)) / ay
                paint(np.clip(1.2 - np.hypot(ex, ey), 0, 1) ** 1.5, pt['color'])

    # the first fish's own markings (paint.ts)
    if f.id == 'tetra':
        neon = smoothstep(ox + L * 0.22, ox + L * 0.4, XX) * soft(np.abs(YY - (oy - H * 0.1)) - H * 0.09, 0.5)
        paint(neon, (70, 215, 255))
        red = smoothstep(ox + L * 0.62, ox + L * 0.56, XX) * smoothstep(oy - H * 0.02, oy + H * 0.05, YY)
        paint(red, (225, 36, 44), 0.9)
    elif f.id == 'angel':
        for fx in (0.36, 0.58, 0.8):
            ex = (XX - (ox + L * fx)) / (L * 0.04)
            ey = (YY - oy) / (H * 0.62)
            paint(soft(np.hypot(ex, ey) - 1, 0.3), (28, 28, 28), 0.75)
    elif f.id == 'tang':
        sad = np.clip(1 - (YY - (oy - H * 0.5)) / (H * 0.5), 0, 1) * smoothstep(ox + L * 0.25, ox + L * 0.35, XX)
        paint(sad, (4, 16, 60), 0.5)
    elif f.id == 'ember':
        sheen = np.clip(1 - np.hypot(XX - (ox + L * 0.62), YY - (oy - H * 0.18)) / (H * 0.9), 0, 1)
        paint(sheen, (255, 228, 170), 0.45)
    elif f.id == 'whaleshark':
        for i in range(14):
            xc = ox + f.p + (i + 0.5) / 14 * (L - f.p)
            paint(soft(np.abs(XX - xc) - 0.35, 0.4) * (t < 0.55), (225, 232, 240), 0.35)
        for tl in (0.18, 0.33):
            paint(soft(np.abs(t - tl) * (bot - top) - 0.3, 0.4), (210, 220, 232), 0.3)
            hgt += 0.2 * soft(np.abs(t - tl) * (bot - top) - 0.5, 0.8)        # the ridges along its back
    elif f.id in ('boxfish', 'cowfish'):
        # hexagonal plates, grooved between
        s = H * 0.16
        gx = XX / (s * 1.5)
        gy = YY / (s * math.sqrt(3))
        best = np.full(XX.shape, 9.0)
        for ox2, oy2 in ((0, 0), (0.5, 0.5)):
            cx = (np.floor(gx - ox2) + 0.5 + ox2) * s * 1.5
            cy = (np.floor(gy - oy2) + 0.5 + oy2) * s * math.sqrt(3)
            best = np.minimum(best, np.hypot(XX - cx, YY - cy))
        edge = smoothstep(s * 0.6, s * 0.76, best)
        paint(edge, (120, 90, 20), 0.25)
        hgt -= 0.45 * edge

    # the gill cover: a flap whose back edge throws a shadow and catches the light
    head = XX > g.gx + g.grx
    if not f.shark and f.id not in ('mola', 'boxfish', 'cowfish'):
        dy = (YY - g.gcy) / g.gry
        within = (np.abs(dy) < 1) * smoothstep(-0.8, -0.55, dy)
        edge_x = g.gx + g.grx * (1 - np.sqrt(np.clip(1 - dy ** 2, 0, 1)))
        dist = XX - edge_x                                       # > 0 on the head side
        paint(soft(np.abs(dist) - 0.08, 0.25) * within, (0, 0, 0), 0.22)
        paint(np.clip(1 + dist / 1.4, 0, 1) * (dist < 0) * within, (0, 0, 0), 0.1)
        paint(np.clip(1 - np.abs(dist - 0.45) / 0.35, 0, 1) * within, (255, 255, 255), 0.1)
        hgt += 0.18 * smoothstep(-0.12, 0.2, dist) * within
        head = head | ((dist > 0) & (np.abs(dy) < 1))
    # scales: rows of overlapping scales whose free back edges show, smaller toward the tail
    sz = SCALE.get(f.id, 0.055) * H
    if sz * k >= 5:
        fade = smoothstep(0.02, 0.14, t) * smoothstep(0.98, 0.86, t) * (~head) * (XX > f.x0 + 0.5)
        sx, sy, r = sz, sz * 0.82, sz * 0.78
        py = YY - mid
        col0 = np.floor(XX / sx)
        best_cx = np.full(XX.shape, -1e9)
        best_d = np.ones(XX.shape)
        best_dy = np.zeros(XX.shape)
        for dc in (-1, 0, 1):
            cxs = (col0 + dc) * sx + sx / 2
            off = np.mod(col0 + dc, 2) * sy / 2
            row = np.floor((py - off) / sy)
            for dr in (-1, 0, 1):
                cys = (row + dr) * sy + sy / 2 + off
                dd = np.hypot(XX - cxs, py - cys) / r
                take = (dd < 1) & (cxs > best_cx)
                best_cx = np.where(take, cxs, best_cx)
                best_d = np.where(take, dd, best_d)
                best_dy = np.where(take, (py - cys) / r, best_dy)
        rel = np.clip((best_cx - XX) / r, -1, 1)                   # 1 at a scale's free edge
        margin = smoothstep(0.8, 0.98, best_d) * (rel > 0)
        paint(margin * fade, (0, 0, 0), 0.08)
        silver = SILVER.get(f.id, 0) + 0.3 * IRID.get(f.id, 0)
        paint(np.clip(1 - best_d, 0, 1) ** 2 * fade, (255, 255, 255), 0.03 + 0.06 * silver)
        hgt += (0.5 * rel - 0.12 * best_dy ** 2) * 0.3 * fade
    # the eye sits in a shallow socket
    re = np.hypot(XX - g.ex, YY - g.ey) / g.er
    paint(soft(np.abs(re - 1.18) - 0.12, 0.25), (0, 0, 0), 0.18)
    hgt += 0.12 * np.clip(1 - np.abs(re - 1.2) / 0.3, 0, 1)
    # a faint lateral line
    if not f.shark and sz * k >= 5:
        yl = top + 0.3 * (bot - top) + 0.03 * H * np.sin(np.pi * u)
        ll = (XX > ox + f.p + 1) & (XX < g.gx)
        paint(soft(np.abs(YY - yl) - 0.08, 0.2) * ll, (255, 255, 255), 0.1)
    # the mouth
    if not any(x in f.feats for x in ('beak', 'bill')) and f.id != 'mola':
        m = np.asarray(g.mouth, np.float64)
        best = np.full(XX.shape, 1e9)
        for i in range(len(m) - 1):
            p0, dd = m[i], m[i + 1] - m[i]
            tt = np.clip(((XX - p0[0]) * dd[0] + (YY - p0[1]) * dd[1]) / (dd @ dd), 0, 1)
            best = np.minimum(best, np.hypot(XX - (p0[0] + tt * dd[0]), YY - (p0[1] + tt * dd[1])))
        w = 0.22 if f.shark else 0.14
        paint(soft(best - w, 0.25), (24, 14, 12), 0.75)
        hgt -= 0.25 * soft(best - w, 0.4)
    if f.shark:
        for i in range(5):
            gx = hx - L * 0.2 - i * L * 0.021
            slit = np.abs(XX - gx - (YY - oy) * 0.16) - 0.12
            within = np.abs(YY - (oy + H * 0.06)) < H * (0.2 - 0.012 * i)
            paint(soft(slit, 0.3) * within, (25, 30, 35), 0.45)
            hgt -= 0.35 * soft(slit, 0.5) * within
            hgt += 0.12 * soft(np.abs(XX - gx - 0.45 - (YY - oy) * 0.16) - 0.2, 0.5) * within
        paint(soft(np.hypot(XX - (hx - L * 0.022), YY - (oy + H * 0.13)) - 0.35, 0.3), (30, 30, 34), 0.5)  # nostril
        if 'teeth' in f.feats:
            for i in range(7):
                tx = hx - L * 0.07 - i * L * 0.012
                ty = oy + H * (0.27 + i * 0.006)
                tri = (np.abs(XX - tx) < 0.45 * (1 - (YY - ty) / 1.2)) & (YY > ty) & (YY < ty + 1.2)
                paint(ndi.gaussian_filter(tri.astype(np.float32), 0.6), (245, 245, 240), 0.9)
    paint(np.clip(1 - t / 0.16, 0, 1), (0, 0, 0), 0.1)                    # shade along the back
    paint(smoothstep(0.55, 0.9, t) * (1 - smoothstep(0.92, 1.0, t)), (255, 255, 255), 0.06)
    tone = 1 + wobble(2.5, 0.045) + wobble(0.35, 0.018)
    img = np.clip(img * tone[..., None], 0, 255)
    hgt += wobble(0.25, 0.02)
    inside = (YY >= top - 0.3) & (YY <= bot + 0.3) & (XX >= f.x0 - 0.5) & (XX <= f.x1 + 0.5)
    back = np.array(c[0], np.float32) * 0.9
    img = np.where(inside[..., None], img, back[None, None, :])
    out = np.concatenate([img, np.full((Hh, W, 1), 255, np.float32)], 2)
    return out.astype(np.uint8), np.clip(hgt, 0, 1)


# ------------------------------------------------------------ materials

def body_material(f, cmap_img, hmap_img, x0, z0, wu, hu):
    m, nt, out = kit.material('skin')
    tex = kit.side_projection(nt, cmap_img, x0, z0, wu, hu)
    htex = kit.side_projection(nt, hmap_img, x0, z0, wu, hu)
    rough = 0.5 if f.shark or f.id == 'mola' else 0.36
    p = kit.principled(nt, rough=rough, coat=0.1 if f.shark else 0.18, coat_rough=0.24,
                       sss=0.06, sss_radius=(1.0, 0.45, 0.3), sss_scale=f.H * 0.03,
                       metal=SILVER.get(f.id, 0.0), film=(260 + 320 * IRID[f.id]) if f.id in IRID else 0.0)
    link(nt, tex.outputs['Color'], p.inputs['Base Color'])
    nrm = kit.bump_from(nt, htex.outputs['Color'], 0.55, 0.12)
    if f.shark or f.id == 'mola':
        # skin teeth (denticles) and the sunfish's sandpaper hide
        nrm = kit.bump_from(nt, kit.noise_height(nt, f.H * 0.025, 8), 0.12, f.H * 0.003, normal=nrm)
    link(nt, nrm, p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def fin_material(colour, edge=None, inner=None, rays=16, alpha_scale=1.0, name='fin', ray_dark=0.8, margin=0.32):
    """a fin: a see-through membrane between darker rays, clearer toward the rim, with an
    optional dark margin (and a pale line just inside it)"""
    m, nt, out = kit.material(name)
    r, g, b, a = rgba(colour)
    a = min(1.0, a * alpha_scale)
    u, _ = kit.uv_xy(nt, 'UVMap')
    e, dist = kit.uv_xy(nt, 'edge')
    wave = kit.op(nt, 'COSINE', kit.op(nt, 'MULTIPLY', u, math.pi * 2 * rays))
    ray = kit.maprange(nt, wave, 0.5, 0.96, smooth=True)
    col = kit.mix_rgb(nt, ray, (r, g, b, 1), (r * ray_dark, g * ray_dark, b * ray_dark, 1))[4]
    alpha = kit.op(nt, 'MULTIPLY_ADD', ray, a * 0.25, a * 0.9)
    alpha = kit.op(nt, 'MULTIPLY', alpha, kit.maprange(nt, e, 0.0, 0.4, 0.62, 1.0, smooth=True), clamp=True)
    if edge:
        er, eg, eb, ea = rgba(edge)
        rim = kit.maprange(nt, dist, margin * 0.75, margin, 1.0, 0.0)
        col = kit.mix_rgb(nt, rim, col, (er, eg, eb, 1))[4]
        alpha = kit.op(nt, 'MAXIMUM', alpha, kit.op(nt, 'MULTIPLY', rim, max(ea, 0.85)))
        if inner:
            ir, ig, ib, _ = rgba(inner)
            line = kit.op(nt, 'MULTIPLY', kit.maprange(nt, dist, margin, margin * 1.2),
                          kit.maprange(nt, dist, margin * 1.7, margin * 1.95, 1.0, 0.0))
            col = kit.mix_rgb(nt, line, col, (ir, ig, ib, 1))[4]
            alpha = kit.op(nt, 'MAXIMUM', alpha, kit.op(nt, 'MULTIPLY', line, 0.9))
    p = kit.principled(nt, rough=0.42, spec=0.35)
    link(nt, col, p.inputs['Base Color'])
    link(nt, kit.bump_from(nt, ray, 0.2, 0.05), p.inputs['Normal'])
    tr = node(nt, 'ShaderNodeBsdfTranslucent')
    link(nt, col, tr.inputs['Color'])
    ms = node(nt, 'ShaderNodeMixShader')
    ms.inputs[0].default_value = 0.35
    link(nt, p.outputs[0], ms.inputs[1])
    link(nt, tr.outputs[0], ms.inputs[2])
    tp = node(nt, 'ShaderNodeBsdfTransparent')
    mix = node(nt, 'ShaderNodeMixShader')
    link(nt, alpha, mix.inputs[0])
    link(nt, tp.outputs[0], mix.inputs[1])
    link(nt, ms.outputs[0], mix.inputs[2])
    link(nt, mix.outputs[0], out.inputs['Surface'])
    return m


def flesh_material(f, colour, tips=None):
    """a shark's or sunfish's fin: thick skin, darker toward its edges, maybe black-tipped"""
    m, nt, out = kit.material('flesh')
    r, g, b, _ = rgba(colour)
    e, _ = kit.uv_xy(nt, 'edge')
    _, v = kit.uv_xy(nt, 'UVMap')
    shade = kit.maprange(nt, e, 0.0, 0.45, 0.0, 1.0, smooth=True)
    col = kit.mix_rgb(nt, shade, (r * 0.72, g * 0.72, b * 0.72, 1), (r, g, b, 1))[4]
    if tips:
        tr_, tg, tb, _ = rgba(tips)
        col = kit.mix_rgb(nt, kit.maprange(nt, v, 0.68, 0.84, smooth=True), col, (tr_, tg, tb, 1))[4]
    p = kit.principled(nt, rough=0.52, coat=0.1, coat_rough=0.2, sss=0.04, sss_scale=f.H * 0.02)
    link(nt, col, p.inputs['Base Color'])
    link(nt, kit.bump_from(nt, kit.noise_height(nt, f.H * 0.025, 8), 0.12, f.H * 0.003), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def plain(name, colour, rough=0.4, coat=0.0, emit=0.0, metal=0.0, sss=0.0):
    m, nt, out = kit.material(name)
    p = kit.principled(nt, base=rgba(colour), rough=rough, coat=coat, metal=metal, sss=sss)
    if emit:
        setin(p, 'Emission Color', rgba(colour))
        setin(p, 'Emission Strength', emit)
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def eye_material(iris, shark=False):
    """a fish eye: a black pupil inside a coloured, faintly metallic iris, under a wet cornea.
    The sphere's own -Y runs from 0 at its rim to 1 at the middle of what the camera sees."""
    m, nt, out = kit.material('eye')
    tc = node(nt, 'ShaderNodeTexCoord')
    sep = node(nt, 'ShaderNodeSeparateXYZ')
    link(nt, tc.outputs['Object'], sep.inputs[0])
    face = kit.op(nt, 'MULTIPLY', sep.outputs['Y'], -1.0)
    r, g, b, _ = rgba(iris)
    ramp = node(nt, 'ShaderNodeValToRGB')
    link(nt, face, ramp.inputs[0])
    el = ramp.color_ramp.elements
    pupil = 0.8 if shark else 0.86
    el[0].position, el[0].color = 0.0, (r * 0.12, g * 0.12, b * 0.12, 1)
    el[1].position, el[1].color = pupil + 0.02, (0.004, 0.004, 0.005, 1)
    for pos, k in ((0.3, 0.25), (0.4, 0.75), (0.7, 1.0), (pupil - 0.02, 0.55)):
        e = el.new(pos)
        e.color = (r * k, g * k, b * k, 1)
    p = kit.principled(nt, rough=0.3, coat=1.0, coat_rough=0.02, metal=0.25, spec=0.6)
    link(nt, ramp.outputs[0], p.inputs['Base Color'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


# ------------------------------------------------------------ the model

def build(f, cmap_img, hmap_img, W, Hh):
    TH = f.TH
    Z = lambda y: TH - y
    wu, hu = W / (f.S * OS), Hh / (f.S * OS)
    x0, z0 = 0.0, TH - hu
    skin = body_material(f, cmap_img, hmap_img, x0, z0, wu, hu)
    k = WIDTH.get(f.id, 0.5)
    xs = f.xs
    zt, zb = Z(f.ytop), Z(f.ybot)
    zc, a = (zt + zb) / 2, np.maximum((zt - zb) / 2, 0.02)
    taper = 0.48 + 0.52 * smoothstep(f.x0, f.x0 + 0.42 * (f.x1 - f.x0), xs)
    nose = np.sqrt(np.clip((f.x1 - xs) / (0.08 * f.L), 0, 1)) * 0.25 + 0.75
    b = k * a * taper * nose
    box = bool(f.d.get('box'))
    flat = 3.2 if k <= 0.45 else 2.5 if k <= 0.6 else None
    body = kit.loft('body', xs, zc, a, b, ring=48, exp=4.0 if box else 2.0, cap0=True, cap1=box or 'snout' in f.feats,
                    mat=skin, subsurf=1, exp_y=None if box else flat)

    def width_at(x, z):
        """the body's half-width at (x, z), for things on the near side"""
        zci, ai, bi = np.interp(x, xs, zc), np.interp(x, xs, a), np.interp(x, xs, b)
        q2 = np.clip(1 - ((z - zci) / ai) ** 2, 0, 1)
        return bi * (q2 ** (0.25 if box else 0.5 / (flat or 2.0) * 2.0))

    fin_col = f.d['fin']
    margin = MARGIN.get(f.id)
    edge, inner = (margin if margin else (f.d.get('edge'), None))
    if f.id in ('ember', 'tetra', 'gold'):
        edge = None              # their painter's pale outline reads as fake in 3D
    back = f.d['colors'][0] if f.d['kind'] == 'cat' else f.d['pal'][0]
    tips = '#16181a' if f.id == 'blacktip' else None
    tf = tail_fin(f)
    if tf is not None:
        if f.shark:
            mat = flesh_material(f, back, tips)
        elif f.id == 'mola':
            mat = flesh_material(f, f.d['colors'][1])
        else:
            mat = fin_material(fin_col, edge, inner, rays=18)
        root = (f.ox + f.p + 2, Z(f.oy))
        flesh = f.shark or f.id == 'mola'
        kit.membrane('tail', [(x, Z(y)) for x, y in tf], root, mat=mat, bulge=f.H * 0.05 if flesh else 0.0,
                     bend=None if flesh else (lambda x, z: 0.2 * math.sin(z * 0.7 + x * 0.3)))
    for fd in median_fins(f):
        kind = fd['kind']
        ray = None
        if kind == 'flesh':
            mat = flesh_material(f, back if f.shark else f.d['colors'][1], tips)
        elif kind == 'finlet':
            mat = fin_material('rgba(242,210,58,0.95)', rays=2)
        else:
            mat = fin_material(fin_col, edge, inner, rays=24 if kind != 'spiny' else 12,
                               alpha_scale=0.8 if kind == 'spiny' else 1.0)
            if 'base' in fd:
                a0, b0, y0, up = fd['base']
                z0b = Z(y0)
                ray = (lambda x, z, a0=a0, b0=b0, z0b=z0b, up=up:
                       (x + 0.35 * max((z - z0b) if up else (z0b - z), 0) - a0) / (b0 - a0))
        kit.membrane('fin', [(x, Z(y)) for x, y in fd['outline']], (fd['root'][0], Z(fd['root'][1])), mat=mat, ray=ray,
                     bulge=f.H * 0.04 if kind == 'flesh' else 0.0)
    for fd in paired_fins(f):
        kind = fd['kind']
        if kind == 'pecflesh':
            mat = flesh_material(f, back, tips)
        elif kind == 'wing':
            mat = fin_material(fin_col, rays=18, alpha_scale=1.15)
        else:
            # pectorals are clearer than the other fins; pelvics take the margin
            mat = fin_material(fin_col, edge if kind == 'pelvic' else None, inner if kind == 'pelvic' else None,
                               rays=14, alpha_scale=0.62 if kind == 'pec' else 1.0)
        rx, rz = fd['root'][0], Z(fd['root'][1])
        w0 = max(width_at(x, Z(y)) for x, y in fd['outline'][::3]) if kind == 'pec' else width_at(rx, rz)
        lift = 0.25 if kind == 'pelvic' else 0.12
        kit.membrane(kind, [(x, Z(y)) for x, y in fd['outline']], (rx, rz), y=-w0 - 0.12 if kind == 'pec' else -w0 * 0.96, mat=mat,
                     tilt=lambda x, z, rx=rx, rz=rz, l=lift: -l * math.hypot(x - rx, z - rz) * 0.35,
                     bulge=f.H * 0.03 if kind == 'pecflesh' else 0.0)
    if 'spines' in f.feats:
        lion_spines(f, Z, width_at)
    features(f, Z, width_at, skin)
    eye(f, Z, width_at)
    return body


def lion_spines(f, Z, width_at):
    """the lionfish's banded spines: a crest on the back and two feathered fans"""
    L, H, ox, oy = f.L, f.H, f.ox, f.oy
    band = banded('spine', '#f6ece2', '#8e2a17', 3.5)
    a, b = ox + L * 0.35, ox + L * 0.7
    y0 = f.top + H * 0.14
    for i in range(13):
        x = b - (b - a) * (i / 12)
        hgt = f.finH * (0.55 + 0.55 * math.sin((i / 12) * math.pi * 0.9 + 0.3))
        pts = [(x, 0, Z(y0) - 0.5), (x - 1.2, 0, Z(y0) + hgt * 0.5), (x - 3.0, 0, Z(y0) + hgt)]
        kit.sweep('spine', kit.catmull(pts, 4, closed=False), np.linspace(0.62, 0.12, 9), ring=8, mat=band, subsurf=0)
    # pectoral fans: long banded rays with a see-through, blushing web between them
    rx, ry = ox + L * 0.68, oy + H * 0.18
    rz = Z(ry)
    w0 = width_at(rx, rz)
    web = lion_web()
    tips = []
    for i in range(14):
        an = math.pi * 0.55 + (i / 13) * math.pi * 0.62
        tip = (rx + math.cos(an) * H * 1.25, ry + math.sin(an) * H * 0.95)
        tips.append(tip)
        pts = [(rx, -w0 - 0.4, rz), ((rx + tip[0]) / 2, -w0 - 1.2, Z((ry + tip[1]) / 2)), (tip[0], -w0 - 1.8, Z(tip[1]))]
        kit.sweep('ray', kit.catmull(pts, 4, closed=False), np.linspace(0.5, 0.1, 9), ring=8, mat=band, subsurf=0)
    fan = [(rx, Z(ry))] + [(x * 0.8 + rx * 0.2, Z(y * 0.8 + ry * 0.2)) for x, y in tips]
    kit.membrane('fan', fan, (rx, Z(ry)), y=-w0 - 1.1, mat=web)


def lion_web():
    """the web of a lionfish's fan: rings of rust and cream following the rays' bands"""
    m, nt, out = kit.material('web')
    _, v = kit.uv_xy(nt, 'UVMap')
    wave = kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', v, math.pi * 2 * 4.5))
    band = kit.maprange(nt, wave, -0.3, 0.4, smooth=True)
    col = kit.mix_rgb(nt, band, rgba('#f2dccb'), rgba('#9c3a22'))[4]
    alpha = kit.op(nt, 'MULTIPLY_ADD', band, 0.25, 0.3)
    p = kit.principled(nt, rough=0.45, spec=0.3)
    link(nt, col, p.inputs['Base Color'])
    tr = node(nt, 'ShaderNodeBsdfTranslucent')
    link(nt, col, tr.inputs['Color'])
    ms = node(nt, 'ShaderNodeMixShader')
    ms.inputs[0].default_value = 0.35
    link(nt, p.outputs[0], ms.inputs[1])
    link(nt, tr.outputs[0], ms.inputs[2])
    tp = node(nt, 'ShaderNodeBsdfTransparent')
    mix = node(nt, 'ShaderNodeMixShader')
    link(nt, alpha, mix.inputs[0])
    link(nt, tp.outputs[0], mix.inputs[1])
    link(nt, ms.outputs[0], mix.inputs[2])
    link(nt, mix.outputs[0], out.inputs['Surface'])
    return m


def banded(name, c1, c2, n):
    """soft bands along a swept tube (its UV v runs root to tip)"""
    m, nt, out = kit.material(name)
    _, v = kit.uv_xy(nt, 'UVMap')
    wave = kit.op(nt, 'SINE', kit.op(nt, 'MULTIPLY', v, math.pi * 2 * n))
    res = kit.mix_rgb(nt, kit.maprange(nt, wave, -0.35, 0.35, smooth=True), rgba(c1), rgba(c2))[4]
    p = kit.principled(nt, rough=0.4, coat=0.25)
    link(nt, res, p.inputs['Base Color'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def features(f, Z, width_at, skin):
    L, H, oy, hx = f.L, f.H, f.oy, f.hx
    ft = f.feats
    zt = Z(oy + H * 0.04)
    if 'bill' in ft:
        # a sword or spike: the upper jaw drawn out, dark and hard
        n = 16
        xs = np.linspace(hx - L * 0.06, hx + f.bill, n)
        zs = np.linspace(zt + H * 0.03, zt, n)
        rad = H * 0.1 + (H * 0.006 - H * 0.1) * np.linspace(0, 1, n) ** 0.7
        kit.sweep('bill', np.stack([xs, np.zeros(n), zs], 1), rad, ring=14, flat=0.55 if f.id == 'sword' else 0.85,
                  mat=plain('bill', '#2a2f37', rough=0.45, coat=0.3))
    if 'beak' in ft:
        bm = plain('beak', '#cfe6dc', rough=0.3, coat=0.5)
        for dz, sz in ((H * 0.035, 0.6), (-H * 0.035, 0.52)):
            kit.sphere('beak', (hx - H * 0.03, -width_at(hx - 1, zt) * 0.2, zt + dz - H * 0.02), H * 0.07, (1.1, 0.75, sz), mat=bm)
    if 'lips' in ft:
        kit.sphere('lip', (hx - 0.8, -width_at(hx - 1, zt) * 0.4, zt - H * 0.05), H * 0.08, (1.4, 1.0, 0.55),
                   mat=plain('lip', f.d['colors'][0], rough=0.4, coat=0.4))
    if 'teeth' in ft and not f.shark:
        tm = plain('tooth', '#f4f2ea', rough=0.2, coat=0.5)
        for i in range(6):
            x = hx - 1.6 - i * 2.0
            z = Z(oy + H * 0.08)
            y = -width_at(x, z) - 0.05
            kit.sweep('tooth', [(x, y, z + 0.2), (x - 0.25, y, z - H * 0.07), (x - 0.4, y, z - H * 0.12)], [0.4, 0.25, 0.02], ring=6, mat=tm, subsurf=0)
    if 'lure' in ft:
        stalk = kit.catmull([(hx - L * 0.15, 0, Z(f.top + 2)), (hx - L * 0.02, 0, Z(f.top - H * 0.55)), (hx + L * 0.12, 0, Z(f.top - H * 0.2))], 6, closed=False)
        kit.sweep('lure', stalk, np.linspace(0.45, 0.25, len(stalk)), ring=8, mat=plain('stalk', f.d['colors'][1], rough=0.5))
        kit.sphere('bulb', (hx + L * 0.12, 0, Z(f.top - H * 0.2) - 0.6), 1.6, mat=plain('glow', '#b8ffe6', rough=0.2, emit=8.0))
    if 'horns' in ft:
        hm = plain('horn', f.d['colors'][1], rough=0.35, coat=0.5)
        for side in (-1, 1):
            z = Z(f.top + 3)
            y = side * width_at(hx - 4, z) * 0.6
            kit.sweep('horn', [(hx - 4, y, z), (hx + 2, y * 1.05, z + 3), (hx + 8, y * 1.1, z + 5)], [1.1, 0.7, 0.1], ring=10, mat=hm)
    if 'whiskers' in ft:
        z = Z(oy + H * 0.2)
        kit.sweep('barbel', [(hx - 3, -0.3, z), (hx - 3.6, -0.5, z - H * 0.15), (hx - 5, -0.6, z - H * 0.3)], [0.35, 0.28, 0.12], ring=6,
                  mat=plain('barbel', f.d['colors'][2], rough=0.5))


def eye(f, Z, width_at):
    g = head_geom(f)
    iris = EYE['shark'] if f.shark else EYE.get(f.id, EYE['silver'] if f.id in SILVER and SILVER[f.id] > 0.2 else EYE['default'])
    z = Z(g.ey)
    w = width_at(g.ex, z)
    # a low dome: deep enough to catch a highlight, flat enough that the whole iris shows
    kit.sphere('eye', (g.ex, -(w - 0.08 * g.er), z), g.er, scale=(1, 0.38, 1), mat=eye_material(iris, f.shark))


# ------------------------------------------------------------ render

def bake(fid, d, size, out_dir, tmp):
    f = layout(fid, d)
    W, Hh = size['w'] * OS, size['h'] * OS
    kit.reset(W, Hh, samples=int(os.environ.get('FISH_SAMPLES', 64)))
    kit.tank_lights()
    cmap, hmap = maps(f, W, Hh)
    img = kit.image(cmap, 'cmap', os.path.join(tmp, f'{fid}-cmap.png'))
    himg = kit.image(hmap, 'hmap', os.path.join(tmp, f'{fid}-hmap.png'), data=True)
    build(f, img, himg, W, Hh)
    wu, hu = W / (f.S * OS), Hh / (f.S * OS)
    kit.side_camera(0, f.TH - hu, wu, hu, W, Hh)
    png = kit.render(os.path.join(tmp, f'{fid}.png'))
    dst = os.path.join(out_dir, fid + '.webp')
    Image.open(png).save(dst, 'WEBP', quality=90, method=6)
    print('fish', fid, W, 'x', Hh, os.path.getsize(dst) // 1024, 'KB', flush=True)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    defs = dict(ORIGINALS)
    defs.update(load_species())
    sizes = {}
    for fid, d in defs.items():
        f = layout(fid, d)
        sizes[fid] = {'w': math.ceil(f.total * f.S), 'h': math.ceil(f.TH * f.S)}
    out = os.environ.get('FISH_OUT', os.path.join(REPO, 'src', 'assets', 'fish'))
    tmp = os.environ.get('FISH_TMP', '/tmp/fishbake')
    os.makedirs(out, exist_ok=True)
    os.makedirs(tmp, exist_ok=True)
    for fid in (argv or list(sizes)):
        bake(fid, defs[fid], sizes[fid], out, tmp)

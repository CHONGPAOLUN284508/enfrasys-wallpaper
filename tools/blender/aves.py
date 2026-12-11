"""
The sky's birds for critters.py, modelled in 3D: a herring gull, a common tern, a Laysan
albatross, an American white pelican, a common kingfisher, a great cormorant, a snowy owl and
a snow goose. Each has one streamlined body that runs into its neck and head, a real bill, a
small eye (no cartoon whites), and wings built as feathered planforms: an arm of secondaries
under rows of coverts, a hand of primaries, fingered on the soaring birds. The wings beat
through a stroke: spread on the way down, the hand swept back and the tip lagging on the way up.

12 frames per wing beat, the first at the top of the stroke (Critters.ts plays them at the
bird's flap rate).
"""
import math
import numpy as np
from scipy.interpolate import PchipInterpolator

import bpy
import kit
from kit import rgba, srgb8, node, link, smoothstep
import critters as C
from critters import Part, tube, slab, ellipsoid, turn, side_uv, Painter, mirror_y


def prof(pts):
    a = np.array(pts, np.float64)
    f = PchipInterpolator(a[:, 0], a[:, 1], extrapolate=True)
    return lambda x: f(np.clip(x, a[0, 0], a[-1, 0]))


# Native units: tail tip near x -0.5, bill tip near +0.5; z up; +y away from the camera.
# zt, zb: the body's top and bottom in side view; w: its half-width. bill: base and tip (x, z),
# half-depths of the upper and lower mandible at the base, half-width, hook at the tip.
# wing: L span of one wing, C arm chord, sw where the wrist is (fraction of L), tip shape.
# stroke: degrees; phi0 + A at the top, phi0 - A at the bottom; psi_a/psi_h the sweep of the
# arm and hand on the upstroke; lag (fraction of a beat) by which the hand trails the arm.
BIRDS = {
    'gull': dict(
        zt=[(-0.32, 0.012), (-0.25, 0.03), (-0.15, 0.06), (-0.05, 0.075), (0.05, 0.078), (0.12, 0.075), (0.18, 0.074),
            (0.24, 0.088), (0.29, 0.1), (0.33, 0.098), (0.36, 0.085), (0.385, 0.065)],
        zb=[(-0.32, -0.01), (-0.25, -0.035), (-0.15, -0.065), (-0.05, -0.078), (0.05, -0.07), (0.12, -0.045),
            (0.18, -0.02), (0.24, 0.0), (0.29, 0.012), (0.33, 0.022), (0.36, 0.03), (0.385, 0.04)],
        w=[(-0.32, 0.012), (-0.25, 0.035), (-0.15, 0.06), (-0.05, 0.07), (0.05, 0.068), (0.12, 0.055), (0.18, 0.04),
           (0.24, 0.038), (0.29, 0.042), (0.33, 0.04), (0.36, 0.032), (0.385, 0.018)],
        bill=dict(a=(0.372, 0.053), b=(0.505, 0.041), top=0.014, bot=0.013, w=0.011, hook=0.008, gonys=0.004),
        eye=dict(x=0.318, z=0.072, r=0.0085, iris='#e6d47e'),
        wing=dict(L=1.0, C=0.21, sw=0.42, tip='pointed', sweep=0.42, sec=12, pri=10),
        shoulder=(0.05, 0.04, 0.045),
        tail=dict(x=-0.28, L=0.14, wb=0.04, we=0.075, shape='square'),
        stroke=dict(phi0=8, A=40, psi_a=8, psi_h=30, lag=0.08),
        elev=-8, gloss=False),
    'tern': dict(
        zt=[(-0.3, 0.01), (-0.22, 0.025), (-0.12, 0.05), (-0.02, 0.06), (0.08, 0.062), (0.15, 0.06), (0.2, 0.064),
            (0.25, 0.076), (0.3, 0.08), (0.335, 0.07), (0.355, 0.055)],
        zb=[(-0.3, -0.008), (-0.22, -0.025), (-0.12, -0.048), (-0.02, -0.06), (0.08, -0.05), (0.15, -0.028),
            (0.2, -0.008), (0.25, 0.008), (0.3, 0.018), (0.335, 0.026), (0.355, 0.034)],
        w=[(-0.3, 0.01), (-0.22, 0.028), (-0.12, 0.048), (-0.02, 0.055), (0.08, 0.05), (0.15, 0.038), (0.2, 0.032),
           (0.25, 0.034), (0.3, 0.033), (0.335, 0.026), (0.355, 0.014)],
        bill=dict(a=(0.345, 0.045), b=(0.5, 0.037), top=0.01, bot=0.009, w=0.008, hook=0.0, gonys=0.001),
        eye=dict(x=0.307, z=0.06, r=0.0085, iris='#0d0c0b'),
        wing=dict(L=1.05, C=0.17, sw=0.4, tip='pointed', sweep=0.5, sec=12, pri=10),
        shoulder=(0.05, 0.035, 0.035),
        tail=dict(x=-0.27, L=0.27, wb=0.03, we=0.062, shape='fork'),
        stroke=dict(phi0=8, A=44, psi_a=8, psi_h=32, lag=0.08),
        elev=-8, gloss=False),
    'albatross': dict(
        zt=[(-0.3, 0.012), (-0.22, 0.035), (-0.1, 0.068), (0.0, 0.08), (0.1, 0.08), (0.17, 0.076), (0.22, 0.08),
            (0.27, 0.09), (0.31, 0.092), (0.34, 0.085), (0.365, 0.07)],
        zb=[(-0.3, -0.01), (-0.22, -0.035), (-0.1, -0.07), (0.0, -0.08), (0.1, -0.068), (0.17, -0.04), (0.22, -0.015),
            (0.27, 0.0), (0.31, 0.01), (0.34, 0.02), (0.365, 0.03)],
        w=[(-0.3, 0.012), (-0.22, 0.04), (-0.1, 0.07), (0.0, 0.075), (0.1, 0.068), (0.17, 0.05), (0.22, 0.044),
           (0.27, 0.045), (0.31, 0.044), (0.34, 0.036), (0.365, 0.02)],
        bill=dict(a=(0.352, 0.051), b=(0.53, 0.036), top=0.019, bot=0.016, w=0.014, hook=0.016, gonys=0.002),
        eye=dict(x=0.31, z=0.068, r=0.009, iris='#100d0b'),
        wing=dict(L=1.55, C=0.16, sw=0.5, tip='pointed', sweep=0.45, sec=18, pri=10),
        shoulder=(0.06, 0.045, 0.04),
        tail=dict(x=-0.27, L=0.13, wb=0.035, we=0.05, shape='rounded'),
        stroke=dict(phi0=4, A=15, psi_a=6, psi_h=9, lag=0.1),
        elev=-8, gloss=False),
    'pelican': dict(
        zt=[(-0.36, 0.015), (-0.28, 0.05), (-0.16, 0.09), (-0.04, 0.105), (0.06, 0.11), (0.13, 0.115), (0.18, 0.13),
            (0.22, 0.145), (0.25, 0.15), (0.28, 0.145), (0.3, 0.13)],
        zb=[(-0.36, -0.01), (-0.28, -0.04), (-0.16, -0.08), (-0.04, -0.098), (0.06, -0.095), (0.13, -0.075),
            (0.18, -0.045), (0.22, -0.01), (0.25, 0.03), (0.28, 0.065), (0.3, 0.085)],
        w=[(-0.36, 0.012), (-0.28, 0.05), (-0.16, 0.09), (-0.04, 0.1), (0.06, 0.098), (0.13, 0.085), (0.18, 0.07),
           (0.22, 0.06), (0.25, 0.055), (0.28, 0.045), (0.3, 0.028)],
        bill=dict(a=(0.285, 0.108), b=(0.84, 0.055), top=0.011, bot=0.01, w=0.024, hook=0.012, gonys=0.0,
                  pouch=(0.2, 0.6, 0.045)),
        eye=dict(x=0.258, z=0.124, r=0.0085, iris='#e9dcb8'),
        wing=dict(L=1.15, C=0.3, sw=0.42, tip='fingers', fingers=6, sec=16, pri=10),
        shoulder=(0.06, 0.06, 0.05),
        tail=dict(x=-0.33, L=0.1, wb=0.04, we=0.05, shape='square'),
        stroke=dict(phi0=6, A=30, psi_a=8, psi_h=30, lag=0.1),
        elev=-8, gloss=False),
    'kingfisher': dict(
        zt=[(-0.25, 0.01), (-0.18, 0.04), (-0.08, 0.07), (0.02, 0.08), (0.1, 0.085), (0.16, 0.098), (0.21, 0.11),
            (0.26, 0.112), (0.3, 0.1), (0.32, 0.085)],
        zb=[(-0.25, -0.01), (-0.18, -0.04), (-0.08, -0.072), (0.02, -0.08), (0.1, -0.07), (0.16, -0.045),
            (0.21, -0.015), (0.26, 0.01), (0.3, 0.03), (0.32, 0.045)],
        w=[(-0.25, 0.012), (-0.18, 0.04), (-0.08, 0.065), (0.02, 0.07), (0.1, 0.066), (0.16, 0.06), (0.21, 0.058),
           (0.26, 0.055), (0.3, 0.045), (0.32, 0.025)],
        bill=dict(a=(0.305, 0.064), b=(0.56, 0.054), top=0.021, bot=0.019, w=0.016, hook=0.0, gonys=0.0),
        eye=dict(x=0.272, z=0.082, r=0.012, iris='#0d0c0b'),
        wing=dict(L=0.55, C=0.22, sw=0.38, tip='rounded', sec=10, pri=10),
        shoulder=(0.04, 0.04, 0.04),
        tail=dict(x=-0.22, L=0.1, wb=0.03, we=0.036, shape='rounded'),
        stroke=dict(phi0=10, A=52, psi_a=10, psi_h=35, lag=0.06),
        elev=14, gloss=False),
    'cormorant': dict(
        zt=[(-0.33, 0.008), (-0.26, 0.025), (-0.15, 0.05), (-0.05, 0.06), (0.05, 0.06), (0.12, 0.05), (0.18, 0.04),
            (0.26, 0.04), (0.33, 0.048), (0.37, 0.056), (0.4, 0.056), (0.42, 0.048)],
        zb=[(-0.33, -0.006), (-0.26, -0.025), (-0.15, -0.055), (-0.05, -0.066), (0.05, -0.058), (0.12, -0.035),
            (0.18, -0.012), (0.26, 0.0), (0.33, 0.01), (0.37, 0.016), (0.4, 0.022), (0.42, 0.028)],
        w=[(-0.33, 0.01), (-0.26, 0.028), (-0.15, 0.05), (-0.05, 0.056), (0.05, 0.052), (0.12, 0.038), (0.18, 0.026),
           (0.26, 0.024), (0.33, 0.028), (0.37, 0.03), (0.4, 0.026), (0.42, 0.016)],
        bill=dict(a=(0.41, 0.039), b=(0.53, 0.035), top=0.008, bot=0.008, w=0.007, hook=0.009, gonys=0.0),
        eye=dict(x=0.392, z=0.046, r=0.0075, iris='#2f8a5c'),
        wing=dict(L=0.85, C=0.21, sw=0.42, tip='fingers', fingers=4, sec=12, pri=10),
        shoulder=(0.0, 0.04, 0.035),
        tail=dict(x=-0.3, L=0.2, wb=0.03, we=0.045, shape='rounded'),
        stroke=dict(phi0=6, A=38, psi_a=10, psi_h=35, lag=0.08),
        elev=-8, gloss=True),
    'owl': dict(
        zt=[(-0.3, 0.01), (-0.22, 0.045), (-0.1, 0.085), (0.0, 0.1), (0.08, 0.108), (0.14, 0.125), (0.2, 0.14),
            (0.25, 0.138), (0.29, 0.118), (0.315, 0.085)],
        zb=[(-0.3, -0.012), (-0.22, -0.05), (-0.1, -0.09), (0.0, -0.1), (0.08, -0.09), (0.14, -0.06), (0.2, -0.025),
            (0.25, 0.0), (0.29, 0.02), (0.31, 0.04)],
        w=[(-0.3, 0.012), (-0.22, 0.05), (-0.1, 0.09), (0.0, 0.098), (0.08, 0.096), (0.14, 0.098), (0.2, 0.1),
           (0.25, 0.092), (0.29, 0.072), (0.315, 0.035)],
        bill=dict(a=(0.302, 0.066), b=(0.336, 0.05), top=0.012, bot=0.006, w=0.008, hook=0.012, gonys=0.0),
        eye=dict(x=0.282, z=0.094, r=0.024, iris='#f0bf1a', pupil=0.72),
        wing=dict(L=0.95, C=0.33, sw=0.42, tip='fingers', fingers=4, sec=13, pri=10),
        shoulder=(0.04, 0.06, 0.06),
        tail=dict(x=-0.27, L=0.14, wb=0.04, we=0.06, shape='rounded'),
        stroke=dict(phi0=6, A=40, psi_a=10, psi_h=35, lag=0.1),
        elev=-8, gloss=False),
    'goose': dict(
        zt=[(-0.33, 0.01), (-0.26, 0.04), (-0.15, 0.072), (-0.05, 0.085), (0.05, 0.085), (0.12, 0.07), (0.18, 0.05),
            (0.26, 0.044), (0.33, 0.05), (0.38, 0.062), (0.42, 0.068), (0.45, 0.062), (0.47, 0.05)],
        zb=[(-0.33, -0.01), (-0.26, -0.04), (-0.15, -0.075), (-0.05, -0.085), (0.05, -0.072), (0.12, -0.04),
            (0.18, -0.008), (0.26, 0.006), (0.33, 0.014), (0.38, 0.022), (0.42, 0.026), (0.45, 0.03), (0.47, 0.036)],
        w=[(-0.33, 0.012), (-0.26, 0.045), (-0.15, 0.075), (-0.05, 0.082), (0.05, 0.076), (0.12, 0.05), (0.18, 0.03),
           (0.26, 0.024), (0.33, 0.026), (0.38, 0.032), (0.42, 0.033), (0.45, 0.028), (0.47, 0.016)],
        bill=dict(a=(0.458, 0.046), b=(0.555, 0.036), top=0.016, bot=0.012, w=0.013, hook=0.002, gonys=0.0),
        eye=dict(x=0.43, z=0.053, r=0.0075, iris='#120e0b'),
        wing=dict(L=0.95, C=0.23, sw=0.42, tip='pointed', sweep=0.35, sec=14, pri=10),
        shoulder=(0.04, 0.05, 0.045),
        tail=dict(x=-0.3, L=0.12, wb=0.035, we=0.05, shape='rounded'),
        stroke=dict(phi0=6, A=40, psi_a=8, psi_h=28, lag=0.08),
        elev=-8, gloss=False),
}


# ------------------------------------------------------------ the wing's planform

def wing_outline(w):
    """the far wing seen from above: x along the chord (forward +), y out along the span
    from the shoulder (0) to the tip (L)"""
    L, Cc, sw = w['L'], w['C'], w['sw']
    h = lambda f: sw + f * (1 - sw)
    lead = [(0.3, -0.03), (0.36, 0.5 * sw), (0.46, sw)]
    back = [(-0.75, sw), (-0.7, 0.6 * sw), (-0.68, 0.25 * sw), (-0.66, -0.03)]
    if w['tip'] == 'pointed':
        S = w['sweep']
        a = [(x * Cc, y * L) for x, y in lead + [(0.4, h(0.25)), (0.22, h(0.55)), (-0.05, h(0.82)), (-S, 1.0)]]
        b = [(x * Cc, y * L) for x, y in [(-S, 1.0), (-S - 0.3, h(0.9)), (-0.72, h(0.6)), (-0.78, h(0.3))] + back]
        return np.array(kit.catmull(a, 6, closed=False).tolist() + [a[-1]] + kit.catmull(b, 6, closed=False).tolist()[1:])
    if w['tip'] == 'rounded':
        pts = lead + [(0.4, h(0.3)), (0.28, h(0.6)), (0.1, h(0.85)), (-0.15, h(0.98)), (-0.35, 1.0),
                      (-0.55, h(0.95)), (-0.72, h(0.75)), (-0.8, h(0.45))] + back
        return np.array([(x * Cc, y * L) for x, y in kit.catmull(pts, 6)])
    # fingered: the outer primaries spread apart, each with a slot between
    n = w['fingers']
    base = [(x * Cc, y * L) for x, y in lead + [(0.42, h(0.25)), (0.33, h(0.5))]]
    cx, cy = -0.22 * Cc, h(0.42) * L
    R = (1 - h(0.42)) * L
    th = np.linspace(0.3, -0.95, n)
    dth = th[0] - th[1] if n > 1 else 0.3
    fing = []
    for i, t in enumerate(th):
        Ri = R * (0.9 + 0.1 * math.sin(math.pi * (i + 0.6) / n))
        if i:
            m = (th[i - 1] + t) / 2
            fing.append((cx + 0.6 * R * math.sin(m), cy + 0.6 * R * math.cos(m)))
        for d in (0.22, 0.0, -0.22):
            rr = Ri * (1.0 if d == 0 else 0.96)
            fing.append((cx + rr * math.sin(t + d * dth), cy + rr * math.cos(t + d * dth)))
    tail = [(x * Cc, y * L) for x, y in [(-0.76, h(0.3))] + back]
    # the slots stay crisp: only the lead and trail are smoothed
    return np.array(kit.catmull(base, 5, closed=False).tolist() + fing + kit.catmull(tail, 5, closed=False).tolist())


def wing_masks(P, w, outline):
    """per pixel of a planform painter: how far back across the chord (u: 0 trailing edge,
    1 leading), the arm and hand, and the flight feathers' and coverts' edges"""
    L, Cc, sw = w['L'], w['C'], w['sw']
    X, Y = P.X, P.Z
    ins = kit.inside(outline, np.stack([X.ravel(), Y.ravel()], 1)).reshape(X.shape)
    le = np.where(ins, X, -9).max(1, keepdims=True)
    te = np.where(ins, X, 9).min(1, keepdims=True)
    u = np.clip((X - te) / np.maximum(le - te, 1e-4), 0, 1)
    s = Y / L
    arm = s < sw
    # secondaries: bands across the arm, their edges slanting a little outward toward the tip
    ds = sw / w['sec']
    f = (s / ds + 0.35 * u) % 1
    sec_edge = smoothstep(0.12, 0.0, np.minimum(f, 1 - f)) * (u < 0.5) * arm
    # the primaries fan out from the base of the hand
    bx, by = 0.05 * Cc, (sw - 0.04) * L
    tip = outline[np.argmax(outline[:, 1])]
    th = np.arctan2(X - bx, Y - by)
    th_out = math.atan2(tip[0] - bx, tip[1] - by) + 0.06
    th_in = math.atan2(-0.8 * Cc - bx, sw * L - by)
    q = np.clip((th - th_in) / (th_out - th_in), 0, 1)              # 1 the outermost
    np_ = w['pri']
    fq = (q * np_) % 1
    hand = (~arm) | ((q > 0.05) & (s > sw - 0.06))
    r = np.hypot(X - bx, Y - by) / max(np.hypot(tip[0] - bx, tip[1] - by), 1e-3)
    pri_edge = smoothstep(0.1, 0.0, np.minimum(fq, 1 - fq)) * hand * (r > 0.32)
    pri_idx = np.floor(q * np_)                                      # np_-1 the outermost
    # coverts: a scalloped row over the bases of the secondaries, a finer row in front
    fg = (s / (ds * 0.9)) % 1
    ug = 0.5 + 0.06 * (1 - (2 * fg - 1) ** 2)
    cov_g = smoothstep(0.03, 0.0, np.abs(u - ug)) * arm
    fm = (s / (ds * 0.55)) % 1
    um = 0.74 + 0.035 * (1 - (2 * fm - 1) ** 2)
    cov_m = smoothstep(0.025, 0.0, np.abs(u - um)) * arm
    return dict(ins=ins, u=u, s=s, arm=arm, hand=hand, q=q, r=r, sec_edge=sec_edge, pri_edge=pri_edge,
                pri_idx=pri_idx, cov_g=cov_g, cov_m=cov_m, flight=(arm & (u < ug)) | (hand & (r > 0.42)),
                coverts=(arm & (u >= ug)) | (hand & (r <= 0.42)))


def _feather_relief(P, M, amount=1.0):
    P.hgt += amount * (-0.25 * M['sec_edge'] - 0.25 * M['pri_edge'] - 0.18 * M['cov_g'] - 0.1 * M['cov_m'])
    P.hgt += P.noise(0.006, 0.01)


def _shade_edges(P, M, colour, alpha):
    P.paint(np.maximum(M['sec_edge'], M['pri_edge']) * 0.6 + M['cov_g'] * 0.45 + M['cov_m'] * 0.25, colour, alpha)


def paint_wing(look, up, dn, M):
    """the upper (up) and under (dn) colours of one species' wing"""
    u, s, q, r, arm, hand = M['u'], M['s'], M['q'], M['r'], M['arm'], M['hand']
    outer = lambda k: hand * (M['pri_idx'] >= 10 - k) * (r > 0.3)          # the outer k primaries
    if look == 'gull':
        up.img[:] = srgb8('#b4bfc9')[0]
        up.paint(smoothstep(0.1, 0.03, u) * (arm | (q < 0.5)), '#f2f5f7')            # white trailing edge
        black = outer(5) * smoothstep(0.35, 0.5, r)
        up.paint(black, '#18191b')
        for k, rr in ((9, 0.86), (8, 0.88)):                                         # the white mirrors
            fq = M['q'] * 10 - k
            up.paint(hand * smoothstep(0.32, 0.18, np.abs(fq - 0.5)) * smoothstep(0.05, 0.0, np.abs(r - rr)), '#f4f5f6')
        up.paint(hand * smoothstep(0.975, 0.995, r), '#eef0f1', 0.9)
        _shade_edges(up, M, '#7e8a95', 0.35)
        dn.img[:] = srgb8('#f1f3f5')[0]
        dn.paint(M['flight'], '#d9dee3', 0.7)
        dn.paint(black, '#3d4044', 0.85)
        _shade_edges(dn, M, '#a8b1b9', 0.3)
    elif look == 'tern':
        up.img[:] = srgb8('#c6ced6')[0]
        up.paint(outer(4) * smoothstep(0.4, 0.55, r), '#6f767d', 0.85)
        up.paint(smoothstep(0.1, 0.03, u) * arm, '#f3f6f8')
        _shade_edges(up, M, '#8f99a3', 0.3)
        dn.img[:] = srgb8('#f4f6f7')[0]
        dn.paint(hand * smoothstep(0.18, 0.05, u) * (r > 0.45), '#5f666c', 0.85)     # dark trailing edge to the hand
        _shade_edges(dn, M, '#b8c0c7', 0.25)
    elif look == 'albatross':
        up.img[:] = srgb8('#34302c')[0]
        up.paint(M['coverts'], '#3c3733', 0.6)
        up.paint(M['pri_edge'] * 0.5, '#d9d2c6', 0.5)                                # pale shafts
        _shade_edges(up, M, '#1c1a18', 0.45)
        dn.img[:] = srgb8('#f5f4f1')[0]
        dn.paint(smoothstep(0.9, 0.97, u) * arm, '#2b2724')                          # dark leading edge
        dn.paint(smoothstep(0.14, 0.05, u), '#2e2a27')                               # dark trailing edge
        dn.paint(hand * smoothstep(0.45, 0.6, r), '#2a2623')                         # dark hand
        for x0, y0, rx, ry in ((0.25, 0.2, 0.05, 0.08), (0.15, 0.32, 0.04, 0.06), (0.35, 0.36, 0.035, 0.05)):
            dn.paint(dn.blob(x0 * 0.16, y0 * 1.55, rx * 0.16, ry * 1.55, soft=0.8) * M['ins'], '#4a4540', 0.55)
        _shade_edges(dn, M, '#9a948c', 0.25)
    elif look == 'pelican':
        up.img[:] = srgb8('#f4f1ea')[0]
        # the flight feathers are black, from near the body out through the fingers; the coverts white
        black = np.maximum(hand * smoothstep(0.26, 0.34, r), M['flight'] * arm * smoothstep(0.03, 0.12, s))
        up.paint(black, '#1c1b1a')
        _shade_edges(up, M, '#a39d92', 0.3)
        dn.img[:] = srgb8('#f6f3ec')[0]
        dn.paint(black, '#2d2b29', 0.95)
        _shade_edges(dn, M, '#b5aea3', 0.25)
    elif look == 'kingfisher':
        up.img[:] = srgb8('#1a6f93')[0]
        up.paint(M['coverts'], '#1f86ad')
        rng = up.rng
        cov = M['coverts'] & M['ins']
        ys, xs = np.nonzero(cov)
        for i in rng.choice(len(ys), size=min(160, len(ys)), replace=False):
            up.paint(up.blob(up.X[ys[i], xs[i]], up.Z[ys[i], xs[i]], 0.0045, 0.0045, soft=0.5), '#64d0ea', 0.9)
        up.paint(M['flight'], '#1d4f66', 0.55)
        _shade_edges(up, M, '#0d2c3a', 0.45)
        dn.img[:] = srgb8('#e8955a')[0]
        dn.paint(M['flight'], '#7f8a91', 0.9)
        _shade_edges(dn, M, '#4f585e', 0.3)
    elif look == 'cormorant':
        up.img[:] = srgb8('#16161a')[0]
        up.paint(M['coverts'], '#4b3f2f')
        _shade_edges(up, M, '#0b0b0c', 0.85)                                       # the scaly look: dark edges
        up.paint(M['coverts'] * (M['cov_g'] + M['cov_m']), '#0c0c0d', 0.6)
        dn.img[:] = srgb8('#1f1d1c')[0]
        dn.paint(M['flight'], '#2c2a28', 0.8)
        _shade_edges(dn, M, '#121111', 0.4)
    elif look == 'owl':
        up.img[:] = srgb8('#f7f5ef')[0]
        rng = up.rng
        ins = M['ins']
        ys, xs = np.nonzero(ins & M['coverts'])
        for i in rng.choice(len(ys), size=min(70, len(ys)), replace=False):
            up.paint(up.blob(up.X[ys[i], xs[i]], up.Z[ys[i], xs[i]], 0.008, 0.005, soft=0.6), '#4a3a2c', 0.85)
        bars = 0.5 + 0.5 * np.sin(r * 60)
        up.paint(M['flight'] * smoothstep(0.75, 0.95, bars) * (hand | (u < 0.45)), '#5a4838', 0.7)
        _shade_edges(up, M, '#b6ad9d', 0.3)
        dn.img[:] = srgb8('#fbfaf6')[0]
        dn.paint(hand * (r > 0.7) * smoothstep(0.8, 0.95, bars), '#9a8a78', 0.6)
        _shade_edges(dn, M, '#cfc7b8', 0.25)
    elif look == 'goose':
        up.img[:] = srgb8('#f6f5f1')[0]
        up.paint(hand * (r > 0.42), '#141414')
        up.paint(hand * (r <= 0.42) * (r > 0.2), '#a6acb2', 0.8)                   # grey primary coverts
        _shade_edges(up, M, '#a9aaa6', 0.3)
        dn.img[:] = srgb8('#f7f6f2')[0]
        dn.paint(hand * (r > 0.42), '#1d1d1e')
        dn.paint(hand * (r <= 0.42) * (r > 0.2), '#8f969c', 0.8)
        _shade_edges(dn, M, '#b9bab6', 0.25)
    for P in (up, dn):
        _feather_relief(P, M)
        P.img *= (1 + P.noise(0.02, 0.01))[..., None]


# ------------------------------------------------------------ materials

def feather_material(name, cmap, hmap, tmp, rough=0.62, gloss=False, bump=0.35):
    m, nt, out = kit.material(name)
    uv = node(nt, 'ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    tex = node(nt, 'ShaderNodeTexImage', image=kit.image(cmap, name + '-c', f'{tmp}/{name}-c.png'),
               extension='EXTEND', interpolation='Cubic')
    link(nt, uv.outputs['UV'], tex.inputs['Vector'])
    p = kit.principled(nt, rough=0.42 if gloss else rough, coat=0.12 if gloss else 0.0, coat_rough=0.3,
                       sheen=0.0 if gloss else 0.35, spec=0.5 if gloss else 0.32)
    link(nt, tex.outputs['Color'], p.inputs['Base Color'])
    ht = node(nt, 'ShaderNodeTexImage', image=kit.image(hmap, name + '-h', f'{tmp}/{name}-h.png', data=True),
              extension='EXTEND', interpolation='Cubic')
    link(nt, uv.outputs['UV'], ht.inputs['Vector'])
    link(nt, kit.bump_from(nt, ht.outputs['Color'], bump, 0.003), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def two_sided_material(name, up, dn, tmp, gloss=False):
    """a wing or tail: the upper painting on the top skin, the under painting below (the
    'edge' layer's first coordinate is 1 on top)"""
    m, nt, out = kit.material(name)
    uv = node(nt, 'ShaderNodeUVMap')
    uv.uv_map = 'UVMap'
    side, _ = kit.uv_xy(nt, 'edge')
    tu = node(nt, 'ShaderNodeTexImage', image=kit.image(up.rgba8(), name + '-u', f'{tmp}/{name}-u.png'),
              extension='EXTEND', interpolation='Cubic')
    td = node(nt, 'ShaderNodeTexImage', image=kit.image(dn.rgba8(), name + '-d', f'{tmp}/{name}-d.png'),
              extension='EXTEND', interpolation='Cubic')
    hh = node(nt, 'ShaderNodeTexImage', image=kit.image(np.clip(up.hgt, 0, 1), name + '-h', f'{tmp}/{name}-h.png', data=True),
              extension='EXTEND', interpolation='Cubic')
    for t in (tu, td, hh):
        link(nt, uv.outputs['UV'], t.inputs['Vector'])
    col = kit.mix_rgb(nt, kit.maprange(nt, side, 0.35, 0.65), td.outputs['Color'], tu.outputs['Color'])[4]
    p = kit.principled(nt, rough=0.45 if gloss else 0.6, coat=0.1 if gloss else 0.0, coat_rough=0.3,
                       sheen=0.0 if gloss else 0.3, spec=0.45 if gloss else 0.3)
    link(nt, col, p.inputs['Base Color'])
    link(nt, kit.bump_from(nt, hh.outputs['Color'], 0.4, 0.003), p.inputs['Normal'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def pupil_eye(name, iris, pupil):
    """a glossy eye whose iris rings a black pupil, facing out along y (uv u: 1 at the pole)"""
    m, nt, out = kit.material(name)
    v, _ = kit.uv_xy(nt, 'UVMap')
    col = kit.mix_rgb(nt, kit.maprange(nt, v, pupil - 0.03, pupil + 0.03), rgba(iris), rgba('#060505'))[4]
    col = kit.mix_rgb(nt, kit.maprange(nt, v, 0.42, 0.3), col, rgba('#2a2520'))[4]
    p = kit.principled(nt, rough=0.1, coat=1.0, coat_rough=0.02, spec=0.7)
    link(nt, col, p.inputs['Base Color'])
    link(nt, p.outputs[0], out.inputs['Surface'])
    return m


def body_box(b):
    xs = np.array([p[0] for p in b['zt']])
    zt, zb = prof(b['zt']), prof(b['zb'])
    x0, x1 = xs[0] - 0.02, max(b['bill']['b'][0], xs[-1]) + 0.02
    z0 = min(float(zb(np.linspace(xs[0], xs[-1], 200)).min()), b['bill']['b'][1] - 0.08) - 0.02
    z1 = float(zt(np.linspace(xs[0], xs[-1], 200)).max()) + 0.02
    return (x0, z0, x1 - x0, z1 - z0)


def paint_body(look, P, b):
    """the body, neck and head in side view; t is 0 along the back and 1 along the belly"""
    X, Z = P.X, P.Z
    zt, zb = prof(b['zt']), prof(b['zb'])
    T, B = zt(X), zb(X)
    t = np.clip((T - Z) / np.maximum(T - B, 1e-3), 0, 1)
    ex, ez = b['eye']['x'], b['eye']['z']
    head = smoothstep(ex - 0.11, ex - 0.07, X)
    bx, bz = b['bill']['a']
    if look == 'gull':
        P.img[:] = srgb8('#f5f7f8')[0]
        P.paint(smoothstep(0.32, 0.18, t) * smoothstep(0.2, 0.12, X) * smoothstep(-0.27, -0.2, X), '#b4bfc9')
    elif look == 'tern':
        P.img[:] = srgb8('#f6f8f9')[0]
        P.paint(smoothstep(0.3, 0.16, t) * smoothstep(0.17, 0.1, X) * smoothstep(-0.25, -0.18, X), '#c6ced6')
        # the black cap from the bill over the eye to the nape
        cap = Z > ez - 0.004 + (X - ex) * -0.25 - 0.01 * smoothstep(ex + 0.02, ex - 0.06, X)
        P.paint(cap * smoothstep(0.2, 0.24, X) * smoothstep(bx + 0.005, bx - 0.01, X), '#121212')
    elif look == 'albatross':
        P.img[:] = srgb8('#f5f4f1')[0]
        P.paint(smoothstep(0.3, 0.15, t) * smoothstep(0.16, 0.08, X), '#34302c')
        P.paint(P.blob(ex - 0.006, ez + 0.002, 0.03, 0.012, soft=0.9, angle=0.15), '#4a4540', 0.8)
    elif look == 'pelican':
        P.img[:] = srgb8('#f4f1ea')[0]
        P.paint(head * smoothstep(0.35, 0.0, t), '#f3e6b8', 0.45)                    # a creamy crown
        P.paint(P.blob(ex, ez, 0.016, 0.013, soft=0.6), '#efb04a', 0.9)            # bare skin round the eye
    elif look == 'kingfisher':
        P.img[:] = srgb8('#e7782f')[0]                                              # orange underparts
        P.paint(smoothstep(0.42, 0.3, t), '#1f80ad')                                # blue back
        P.paint(smoothstep(0.1, 0.0, t) * smoothstep(-0.2, -0.1, X), '#3fd2f0')     # the azure stripe
        P.paint(head * smoothstep(0.5, 0.36, t), '#1d73a0')
        bars = 0.5 + 0.5 * np.sin(X * 300)
        P.paint(head * smoothstep(0.42, 0.2, t) * smoothstep(0.8, 1.0, bars), '#58c6e6', 0.7)
        P.paint(P.blob(ex + 0.012, ez - 0.006, 0.03, 0.011, soft=0.7), '#e9822f')   # orange cheek
        P.paint(P.blob(ex - 0.05, ez - 0.012, 0.014, 0.016, soft=0.6), '#f4efe6')   # white neck patch
        P.paint(head * smoothstep(0.75, 0.9, t) * smoothstep(ex - 0.05, ex - 0.02, X), '#f6efe2', 0.9)  # white throat
        P.paint(P.blob(ex + 0.02, ez - 0.022, 0.03, 0.006, soft=0.7, angle=-0.1), '#123f5a', 0.85)  # moustache stripe
    elif look == 'cormorant':
        P.img[:] = srgb8('#141518')[0]
        P.paint(P.noise(0.02, 1.0).clip(0, 1) * smoothstep(0.6, 0.2, t), '#1f2a24', 0.5)
        P.paint(P.blob(bx - 0.02, bz - 0.01, 0.03, 0.017, soft=0.7), '#ece6da')     # white throat
        P.paint(P.blob(bx - 0.006, bz - 0.006, 0.013, 0.009, soft=0.5), '#e8a23a')  # bare yellow skin
    elif look == 'owl':
        P.img[:] = srgb8('#f8f6f0')[0]
        rng = P.rng
        for i in range(55):
            x0 = rng.uniform(-0.26, 0.18)
            z0 = float(zt(x0)) - rng.uniform(0.01, 0.06)
            P.paint(P.blob(x0, z0, 0.009, 0.004, soft=0.6), '#4a3a2c', 0.75)
        P.paint(P.blob(ex + 0.006, ez - 0.004, 0.038, 0.04, soft=0.5), '#fbfaf6')    # the face
    elif look == 'goose':
        P.img[:] = srgb8('#f6f5f1')[0]
        P.paint(head * smoothstep(0.6, 0.9, t) * smoothstep(ex - 0.03, ex + 0.01, X), '#ead6b4', 0.35)
    P.hgt += P.noise(0.006, 0.03)
    # rows of breast and back feathers, gently scalloped
    rows = 0.5 + 0.5 * np.sin(X * 170 + 6 * np.sin(Z * 120))
    P.hgt += 0.04 * smoothstep(0.6, 1.0, rows) * smoothstep(0.2, -0.05, X)
    P.img *= (1 + P.noise(0.01, 0.015))[..., None]


def paint_bill(look, P, b):
    X, Z = P.X, P.Z
    (ax, az), (bx, bz) = b['bill']['a'], b['bill']['b']
    q = np.clip((X - ax) / (bx - ax), 0, 1)
    zs = az + (bz - az) * q - b['bill']['hook'] * smoothstep(0.75, 1.0, q)
    lower = Z < zs
    col = {'gull': '#efc83a', 'tern': '#df3f2a', 'albatross': '#e7b2a0', 'pelican': '#f0a43c', 'kingfisher': '#16130f',
           'cormorant': '#5e5a55', 'owl': '#2a2622', 'goose': '#ec8f9e'}[look]
    P.img[:] = srgb8(col)[0]
    if look == 'gull':
        P.paint(lower * P.blob(ax + 0.78 * (bx - ax), zs.mean() - 0.004, 0.012, 0.008, soft=0.5) , '#d8392b')
    elif look == 'tern':
        P.paint(smoothstep(0.72, 0.8, q), '#151313')
    elif look == 'albatross':
        P.paint(smoothstep(0.78, 0.86, q), '#55534f')
        P.paint(smoothstep(0.004, 0.0, np.abs(Z - zs - 0.006)) * (q < 0.75), '#9e7466', 0.6)   # the plates' seam
    elif look == 'pelican':
        P.paint(lower * smoothstep(0.1, 0.25, q) * smoothstep(0.75, 0.6, q), '#f5c062')    # the pouch
        P.paint(smoothstep(0.93, 0.97, q), '#d8742c')
    elif look == 'kingfisher':
        P.paint(lower * smoothstep(0.55, 0.2, q), '#c8482a', 0.7)                         # red base below
    elif look == 'cormorant':
        P.paint(smoothstep(0.82, 0.92, q), '#2e2c2a')
        P.paint(lower * smoothstep(0.3, 0.0, q), '#e8a23a', 0.9)
    elif look == 'goose':
        P.paint(smoothstep(0.004, 0.001, np.abs(Z - zs)) * (q < 0.85), '#151414')           # the black "grin"
        P.paint(smoothstep(0.88, 0.95, q), '#f6e6e0', 0.8)                                  # the pale nail
    # the gape line
    P.paint(smoothstep(0.0016, 0.0004, np.abs(Z - zs)) * (q < 0.97), '#2a201a', 0.7)


def paint_tail(look, up, dn, outline):
    X, Y = up.X, up.Z
    ins = kit.inside(outline, np.stack([X.ravel(), Y.ravel()], 1)).reshape(X.shape)
    ang = np.arctan2(Y, -(X - outline[:, 0].max()))
    rect = smoothstep(0.1, 0.0, np.abs(((ang * 7) % 1) - 0.5) - 0.38)
    up_c, dn_c = {'gull': ('#f4f6f7', '#eef1f3'), 'tern': ('#e9edf0', '#f2f4f5'), 'albatross': ('#3a3531', '#8d8780'),
                  'pelican': ('#f2efe8', '#efebe4'), 'kingfisher': ('#1b6f9a', '#5a4a40'), 'cormorant': ('#141417', '#1c1b1b'),
                  'owl': ('#f3f0e8', '#f6f4ee'), 'goose': ('#f2f1ed', '#f4f3ef')}[look]
    up.img[:] = srgb8(up_c)[0]
    dn.img[:] = srgb8(dn_c)[0]
    if look == 'owl':
        bars = 0.5 + 0.5 * np.sin(X * 140)
        up.paint(smoothstep(0.75, 0.95, bars), '#5a4838', 0.6)
    if look == 'tern':
        up.paint(smoothstep(0.035, 0.06, np.abs(Y)), '#b9c2ca', 0.6)
    for P in (up, dn):
        P.paint(rect * ins, '#000000', 0.08)
        P.hgt += -0.15 * rect
    return ins


def tail_outline(t):
    x, Lt, wb, we = t['x'], t['L'], t['wb'], t['we']
    sh = t['shape']
    if sh == 'square':
        half = [(x + 0.03, wb), (x - 0.45 * Lt, 0.85 * we), (x - Lt, we), (x - Lt - 0.006, 0.5 * we)]
        tip = [(x - Lt - 0.008, 0.0)]
    elif sh == 'rounded':
        half = [(x + 0.03, wb), (x - 0.5 * Lt, 0.95 * we), (x - 0.85 * Lt, 0.8 * we), (x - 0.98 * Lt, 0.4 * we)]
        tip = [(x - Lt, 0.0)]
    else:   # forked, with long outer streamers
        half = [(x + 0.03, wb), (x - 0.45 * Lt, 0.75 * we), (x - Lt, we), (x - 0.96 * Lt, 0.88 * we), (x - 0.6 * Lt, 0.42 * we)]
        tip = [(x - 0.42 * Lt, 0.0)]
    pts = half + tip + [(px, -py) for px, py in half[::-1]]
    return np.array(kit.catmull(pts, 5))


# ------------------------------------------------------------ building a bird

def bird_geometry(look):
    """the boxes and outlines the parts and their paintings share"""
    b = BIRDS[look]
    (ax, az), (bx, bz) = b['bill']['a'], b['bill']['b']
    outline = wing_outline(b['wing'])
    lo, hi = outline.min(0) - 0.01, outline.max(0) + 0.01
    tout = tail_outline(b['tail'])
    tlo, thi = tout.min(0) - 0.01, tout.max(0) + 0.01
    return dict(box=body_box(b), bbox=(ax - 0.01, min(az, bz) - 0.08, bx - ax + 0.03, 0.14),
                wbox=(lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1]), tbox=(tlo[0], tlo[1], thi[0] - tlo[0], thi[1] - tlo[1]),
                outline=outline, tout=tout)


def bird_materials(look, tmp):
    b = BIRDS[look]
    for nm, e in (('bounce', 1.35), ('fill', 0.85)):        # light the undersides we look up at
        o = bpy.data.objects.get(nm)
        if o is not None:
            o.data.energy = e
    mats = {}
    box = body_box(b)
    P = Painter(box, px=2600)
    paint_body(look, P, b)
    mats['body'] = feather_material(look + '-body', P.rgba8(), np.clip(P.hgt, 0, 1), tmp, gloss=b['gloss'])
    (ax, az), (bx, bz) = b['bill']['a'], b['bill']['b']
    bb = (ax - 0.01, min(az, bz) - 0.08, bx - ax + 0.03, 0.14)
    Pb = Painter(bb, px=3000)
    paint_bill(look, Pb, b)
    mats['bill'] = C.skin_material(look + '-bill', Pb.rgba8(), None, rough=0.32, coat=0.35, coat_rough=0.15, tmp=tmp,
                                   spec=0.5)
    w = b['wing']
    outline = wing_outline(w)
    lo, hi = outline.min(0) - 0.01, outline.max(0) + 0.01
    wbox = (lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1])
    up, dn = Painter(wbox, px=1400), Painter(wbox, px=1400)
    M = wing_masks(up, w, outline)
    paint_wing(look, up, dn, M)
    mats['wing'] = two_sided_material(look + '-wing', up, dn, tmp, gloss=b['gloss'])
    tout = tail_outline(b['tail'])
    lo, hi = tout.min(0) - 0.01, tout.max(0) + 0.01
    tbox = (lo[0], lo[1], hi[0] - lo[0], hi[1] - lo[1])
    tu, td = Painter(tbox, px=1800), Painter(tbox, px=1800)
    paint_tail(look, tu, td, tout)
    mats['tail'] = two_sided_material(look + '-tail', tu, td, tmp, gloss=b['gloss'])
    e = b['eye']
    mats['eye'] = pupil_eye(look + '-eye', e['iris'], e.get('pupil', 0.97 if e['iris'] != '#0d0c0b' else 2.0))
    mats.update(box=box, bbox=bb, wbox=wbox, tbox=tbox, outline=outline, tout=tout)
    return mats


def _uv(V, box, cols=(0, 2)):
    x0, z0, w, h = box
    return np.stack([(V[:, cols[0]] - x0) / w, (V[:, cols[1]] - z0) / h], 1)


def bird_parts(look, mats):
    b = BIRDS[look]
    zt, zb, wd = prof(b['zt']), prof(b['zb']), prof(b['w'])
    x0, x1 = b['zt'][0][0], b['zt'][-1][0]
    xs = np.linspace(x0, x1, 150)
    T, B, Wd = zt(xs), zb(xs), wd(xs)
    zc = (T + B) / 2
    V, F = tube(np.stack([xs, zc], 1), np.maximum((T - B) / 2, 1e-3), np.maximum(Wd, 1e-3), ring=44, exp=2.1)
    body = V
    parts = [Part(V, F, mats['body'], _uv(V, mats['box']), name='body')]
    info = {}
    # bill: upper and lower mandibles about a line that hooks down at the tip
    bl = b['bill']
    (ax, az), (bx, bz) = bl['a'], bl['b']
    q = np.linspace(0, 1, 60)
    bxq = ax + (bx - ax) * q
    bzq = az + (bz - az) * q - bl['hook'] * smoothstep(0.75, 1.0, q)
    top = bl['top'] * (1 - q) ** 0.75 + 0.0012 + bl['hook'] * 0.5 * smoothstep(0.6, 0.85, q) * (1 - smoothstep(0.85, 1.0, q))
    bot = bl['bot'] * (1 - q) ** 0.9 + 0.0008 + bl['gonys'] * np.exp(-((q - 0.72) / 0.1) ** 2)
    if 'pouch' in bl:
        p0, p1, depth = bl['pouch']
        bot = bot + depth * np.sin(np.pi * np.clip((q - p0) / (p1 - p0), 0, 1)) ** 1.5
    wid = bl['w'] * (1 - q) ** 0.6 + 0.0015
    zc_b = bzq + (top - bot) / 2
    V, F = tube(np.stack([bxq, zc_b], 1), (top + bot) / 2, wid, ring=24)
    parts.append(Part(V, F, mats['bill'], _uv(V, mats['bbox']), name='bill'))
    # eyes, sitting on the head's surface
    e = b['eye']
    near = body[(np.abs(body[:, 0] - e['x']) < 0.01) & (np.abs(body[:, 2] - e['z']) < 0.01) & (body[:, 1] < 0)]
    ys = float(near[:, 1].min()) if len(near) else -float(wd(e['x'])) * 0.85
    r = e['r']
    for sg in (-1, 1):
        yc = sg * (abs(ys) - 0.35 * r * 0.6)
        V, F = ellipsoid((e['x'], yc, e['z']), (r, r * 0.6, r * 0.95), segs=20)
        v = np.abs(V[:, 1] - yc) / (r * 0.6) * (np.sign(V[:, 1] - yc) == sg)
        parts.append(Part(V, F, mats['eye'], np.stack([v, v], 1), name='eye'))
    # tail: a fan of feathers, flat, just below the back line
    tl = b['tail']
    tz = float(zc[0]) + 0.004
    x_tip = tl['x'] - tl['L']
    thick = lambda x: 0.004 + 0.012 * np.clip((x - x_tip) / tl['L'], 0, 1) ** 1.5
    V, F, _ = slab(mats['tout'], lambda x, y, e: thick(x) * (0.3 + 0.7 * np.sqrt(e)),
                   lambda x, y, e: -0.7 * thick(x) * (0.3 + 0.7 * np.sqrt(e)), step=0.006)
    n = len(V) // 2
    uv = _uv(V, mats['tbox'], (0, 1))
    side = np.r_[np.ones(n), np.zeros(n)]
    V = V[:, [0, 1, 2]].copy()
    V[:, 2] += tz
    parts.append(Part(V, F, mats['tail'], uv, name='tail', uv2=np.stack([side, side], 1)))
    # wings: built spread, the far one first; the near one is its mirror
    w = b['wing']
    L, Cc = w['L'], w['C']
    outline = mats['outline']
    Tk = 0.06 * Cc
    V, F, xye = slab(outline, lambda x, y, e: Tk * (0.12 + 0.88 * np.sqrt(e)) * (1 - 0.6 * np.clip(y / L, 0, 1)),
                     lambda x, y, e: -0.35 * Tk * (0.12 + 0.88 * np.sqrt(e)) * (1 - 0.6 * np.clip(y / L, 0, 1)),
                     step=min(Cc, L) / 24)
    n = len(V) // 2
    uv = _uv(V, mats['wbox'], (0, 1))
    side = np.r_[np.ones(n), np.zeros(n)]
    sx, sy, sz = b['shoulder']
    s_rest = V[:, 1].copy()
    # a little dihedral camber: the leading edge's thickness rides higher than the trailing edge
    Vw = np.stack([sx + V[:, 0], sy + V[:, 1], sz + V[:, 2] + 0.02 * Cc * np.sin(np.pi * np.clip(xye[:, 2], 0, 1))], 1)
    for nm, sg in (('wing-far', 1), ('wing-near', -1)):
        W, G = (Vw, F) if sg > 0 else mirror_y(Vw, F)
        parts.append(Part(W, G, mats['wing'], uv, name=nm, uv2=np.stack([side, side], 1)))
        info[nm] = dict(s=s_rest, shoulder=np.array([sx, sg * sy, sz]),
                        wrist=np.array([sx + 0.3 * Cc, sg * (sy + w['sw'] * L), sz]))
    return parts, info


def bird_pose(look, rest, info, phase):
    b = BIRDS[look]
    st, w = b['stroke'], b['wing']
    L = w['L']
    ph = 2 * math.pi * phase
    phi = math.radians(st['phi0'] + st['A'] * math.cos(ph))
    phi_lag = math.radians(st['phi0'] + st['A'] * math.cos(ph - 2 * math.pi * st['lag']))
    fold = max(0.0, -math.sin(ph)) ** 1.2                    # the upstroke
    bob = -0.012 * math.cos(ph) * st['A'] / 40
    out = []
    for p in rest:
        V = p.v
        if p.name in info:
            sg = 1 if p.name == 'wing-far' else -1
            j = info[p.name]
            hw = smoothstep((w['sw'] - 0.06) * L, (w['sw'] + 0.06) * L, j['s'])
            V = turn(V, j['wrist'], (0, 0, 1), sg * math.radians(st['psi_h']) * fold, weight=hw)
            V = turn(V, j['wrist'], (1, 0, 0), sg * (phi_lag - phi), weight=hw)
            V = turn(V, j['shoulder'], (0, 0, 1), sg * math.radians(st['psi_a']) * fold)
            V = turn(V, j['shoulder'], (1, 0, 0), sg * phi)
        V = V + np.array([0, 0, bob])
        # turned a little toward us, so both wings show instead of one hiding the other
        V = turn(V, np.zeros(3), (0, 0, 1), -math.radians(b.get('yaw', 18)))
        out.append(p.copy_with(V))
    return out


# design px (width, height) of each bird's frame (tools: the body about 0.9 of the old width, the
# height whatever the wing beat needs); Critters.ts SIZE must match
SIZES = {'gull': (107, 131), 'tern': (83, 109), 'albatross': (185, 174), 'pelican': (146, 120), 'kingfisher': (59, 61), 'cormorant': (100, 100), 'owl': (130, 164), 'goose': (120, 138)}


def _register():
    for look, b in BIRDS.items():
        C.ANIMALS[look] = dict(size=SIZES[look], frames=12, water=False, elev=b['elev'],
                               materials=bird_materials, rest=bird_parts, pose=bird_pose)


_register()

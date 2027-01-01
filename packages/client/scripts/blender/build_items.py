"""Bygger de realistiske våben, skjolde, bøger og hjelme (én .glb pr. genstand).

Kør fra repoets rod (Blender eller bpy-modulet; ingen .blend-fil behøves):
    blender -b -P packages/client/scripts/blender/build_items.py
Valgfrit efter "--":
    --fase 1        kun formen, i gråt og uden bagning (første skærmbillede)
    --only a,b      kun de nævnte genstande (jokertegn virker, fx "rime_*")
    --lineup F      eksportér også genstandene på række til F (.glb), til skærmbilleder
    --render F      gem et billede af hver genstand som F_<navn>.png
    --skitse        kun billederne fra --render, hurtigt og uden at bage eller gemme noget
    --kun-blend     gem kun items.blend (alle former og procedurale materialer), uden at bage
    --cpu           bag på processoren i stedet for grafikkortet
Overfladerne (slid, snavs, ridser) laves og bages af item_wear.py ved siden af.

Skriver packages/client/art/items/<navn>.glb og art/items/items.blend. Pak dem
derefter til spillet med
    pnpm --filter @onlinerpg/client realistic-items

Navnene er de samme som KayKit-modellerne i public/models/items (genstandenes
visual.model i packages/shared/src/items/items.ts), så den realistiske stil kan
bytte dem ud én for én.

Fælles mål og akser (Blender; glTF får +Z op som +Y):
  * Meter. Grebet (midten af hånden) i origo.
  * Våben: +Z er langs grebet ud af tommelfingersiden (klingen, skaftets top),
    +X er mod knoerne (æggen, øksehovedet, armbrøstens bolt), -Y er håndryggen
    (skjoldets og bogens forside).
  * Hjelme: origo i hovedknoglens led (toppen af halsen), +Z op, front mod -Y.
    Hovedet er ca. 0,16 m bredt, 0,20 m dybt og når 0,22 m over leddet.
Klienten hænger dem på hand_r / hand_l / Head med et fast greb pr. hånd
(se REALISTIC_GRIP i src/engine/CharacterView.ts).
"""

import fnmatch
import math
import os
import sys
import time

import bpy
from mathutils import Quaternion, Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


FASE = int(arg("--fase", "2"))
ONLY = set(arg("--only", "").split(",")) - {""}
LINEUP = arg("--lineup")
RENDER = arg("--render")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import item_arsenal  # noqa: E402
import item_wear  # noqa: E402

# Metaller, hvis æg bliver slebet lys (materialet "edge").
SLEBET = {"steel", "orcsteel", "palesteel", "giantsteel", "blacksteel"}


def repo_dir():
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    d = here
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    return os.getcwd()


OUT_DIR = os.path.join(repo_dir(), "packages", "client", "art", "items")

# ---------------------------------------------------------------- materialer

def mat(key, item):
    if FASE > 1:
        return item_wear.material(key, item)
    return bpy.data.materials.get("MI_graa") or bpy.data.materials.new("MI_graa")


# ---------------------------------------------------------------- geometri

def V(x, y=0.0, z=0.0):
    return Vector((x, y, z))


def lerp(a, b, t):
    return a + (b - a) * t


class Part:
    def __init__(self):
        self.verts, self.faces, self.fmats = [], [], []

    def v(self, co):
        self.verts.append(Vector(co))
        return len(self.verts) - 1

    def f(self, ids, m):
        self.faces.append(ids)
        self.fmats.append(m)

    def loft(self, rings, m, cap0=False, cap1=False, closed=True):
        ids = [[self.v(p) for p in r] for r in rings]
        n = len(rings[0])
        for a, b in zip(ids, ids[1:]):
            for i in range(n if closed else n - 1):
                j = (i + 1) % n
                self.f([a[i], a[j], b[j], b[i]], m(i) if callable(m) else m)
        cap = m(1) if callable(m) else m
        if cap0:
            self.f(list(reversed(ids[0])), cap)
        if cap1:
            self.f(ids[-1], cap)
        return ids

    def merge(self, other, offset=V(0)):
        base = len(self.verts)
        self.verts += [p + offset for p in other.verts]
        self.faces += [[i + base for i in f] for f in other.faces]
        self.fmats += other.fmats


def basis(axis, ref=V(0, 1, 0)):
    axis = axis.normalized()
    u = axis.cross(ref)
    if u.length < 1e-6:
        u = axis.cross(V(1, 0, 0))
    u.normalize()
    return u, axis.cross(u).normalized()


def ring(c, axis, rx, ry, n, ref=V(0, 1, 0), phase=0.0):
    u, w = basis(axis, ref)
    return [c + u * (math.cos(2 * math.pi * i / n + phase) * rx) + w * (math.sin(2 * math.pi * i / n + phase) * ry)
            for i in range(n)]


def cyl(p, a, b, r0, r1, m, n=10, caps=True, ref=V(0, 1, 0)):
    d = b - a
    p.loft([ring(a, d, r0, r0, n, ref), ring(b, d, r1, r1, n, ref)], m, caps, caps)


def tube(p, pts, radii, m, n=10, caps=True, ref=V(0, 1, 0)):
    """Rør langs en polylinje med radius pr. punkt (fx et skaft, et horn)."""
    rings = []
    for i, (c, r) in enumerate(zip(pts, radii)):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        rr = r if isinstance(r, tuple) else (r, r)
        rings.append(ring(c, d, rr[0], rr[1], n, ref))
    p.loft(rings, m, caps, caps)


def sphere(p, c, r, m, seg=12, rings=8, keep=None, shape=None):
    r = r if isinstance(r, tuple) else (r, r, r)
    grid = []
    for k in range(rings + 1):
        th = math.pi * k / rings
        row = []
        for i in range(seg):
            ph = 2 * math.pi * i / seg
            u = V(math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th))
            q = V(c[0] + u.x * r[0], c[1] + u.y * r[1], c[2] + u.z * r[2])
            row.append((u, shape(u, q) if shape else q))
        grid.append(row)
    ids = {}

    def vid(k, i):
        key = (k, i % seg) if 0 < k < rings else (k, 0)
        if key not in ids:
            ids[key] = p.v(grid[key[0]][key[1]][1])
        return ids[key]

    for k in range(rings):
        for i in range(seg):
            u = (grid[k][i][0] + grid[k + 1][(i + 1) % seg][0]).normalized()
            if keep and not keep(u):
                continue
            q = [vid(k, i), vid(k + 1, i), vid(k + 1, i + 1), vid(k, i + 1)]
            q = [x for n, x in enumerate(q) if x not in q[:n]]
            if len(q) >= 3:
                p.f(q, m)


def cbox(p, c, s, m, ch=0.0):
    """Kasse med afskårne kanter (s = hele størrelsen)."""
    hx, hy, hz = s[0] / 2, s[1] / 2, s[2] / 2
    ch = min(ch, hx * 0.9, hy * 0.9, hz * 0.9)

    def rect(z, ix, iy):
        pts = [(hx - ix, -hy + iy + ch), (hx - ix, hy - iy - ch), (hx - ix - ch, hy - iy), (-hx + ix + ch, hy - iy),
               (-hx + ix, hy - iy - ch), (-hx + ix, -hy + iy + ch), (-hx + ix + ch, -hy + iy), (hx - ix - ch, -hy + iy)] if ch else \
              [(hx, -hy), (hx, hy), (-hx, hy), (-hx, -hy)]
        return [V(c[0] + x, c[1] + y, c[2] + z) for x, y in pts]

    if ch:
        p.loft([rect(-hz, ch, ch), rect(-hz + ch, 0, 0), rect(hz - ch, 0, 0), rect(hz, ch, ch)], m, True, True)
    else:
        p.loft([rect(-hz, 0, 0), rect(hz, 0, 0)], m, True, True)


def slab(p, outline, th, m, y0=0.0, edge_m=None):
    """Flad plade i XZ-planet (fx et øksehoved). th(x, z) er tykkelsen pr. punkt."""
    front = [p.v(V(x, y0 - th(x, z) / 2, z)) for x, z in outline]
    back = [p.v(V(x, y0 + th(x, z) / 2, z)) for x, z in outline]
    p.f(list(reversed(front)), m)
    p.f(back, m)
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        p.f([front[i], front[j], back[j], back[i]], edge_m or m)


def hashed(*k):
    """Fast "tilfældigt" tal i [0, 1] ud fra heltal, så hver bygning giver samme hak."""
    h = 2166136261
    for x in k:
        h = ((h ^ (int(x) & 0xFFFF)) * 16777619) & 0xFFFFFFFF
    h ^= h >> 15
    return ((h * 2246822519) & 0xFFFFFFFF) / 0xFFFFFFFF


def blade(p, z0, z1, half_w, thick, m, tip=0.12, n=22, xoff=lambda t: 0.0, fuller=None, nicks=7):
    """Klinge fra z0 til z1 langs +Z, æggen i X. half_w(t) og thick(t) for t i [0, 1].

    Tværsnittet har en slebet æg i begge sider (materialet "edge" på stål) og evt. en
    hulkehl: fuller = (z fra, z til, halv bredde). nicks er antallet af hak i æggen."""
    ts = {k / n: None for k in range(n + 1)}
    length = z1 - z0
    for k in range(nicks):  # tre tætte ringe pr. hak, så hakket er kort og skarpt
        t = lerp(0.12, 0.93, hashed(k, length * 1000, 3))
        side, deep = (1 if hashed(k, length * 1000, 5) < 0.5 else -1), lerp(0.0010, 0.0030, hashed(k, length * 1000, 7))
        ts[t - 0.004 / length] = ts[t + 0.004 / length] = None
        ts[t] = (side, deep)
    rings = []
    for t in sorted(ts):
        z = lerp(z0, z1, t)
        w, th = half_w(t), thick(t)
        if t > 1 - tip:
            s = (1 - t) / tip
            w *= max(s, 0.03) ** 0.8
            th *= max(s, 0.1)
        wr = wl = w
        if ts[t]:
            side, deep = ts[t]
            wr, wl = (w - deep, w) if side > 0 else (w, w - deep)
        fw, dep = 0.22 * w, 0.0
        if fuller:
            f0, f1, half = fuller
            k = max(0.0, min(1.0, (z - f0) / 0.03, (f1 - z) / 0.06))
            fw, dep = lerp(fw, min(half, w * 0.5), k), 0.30 * th * k
        b = max(0.55 * w, w - 0.010)
        cx = xoff(t)
        pts = [(wr, 0), (b, -th * 0.42), (fw, -th / 2), (0, -th / 2 + dep), (-fw, -th / 2), (-b, -th * 0.42), (-wl, 0),
               (-b, th * 0.42), (-fw, th / 2), (0, th / 2 - dep), (fw, th / 2), (b, th * 0.42)]
        rings.append([V(cx + x, y, z) for x, y in pts])
    p.loft(rings, (lambda i: "edge" if i in (0, 5, 6, 11) else m) if m in SLEBET else m, True, True)


def torus(p, c, R, r, m, axis=V(0, 0, 1), n=24, k=6, ref=V(0, 1, 0)):
    u, w = basis(axis, ref)
    axis = axis.normalized()
    rings = []
    for i in range(n):
        a = 2 * math.pi * i / n
        rc = c + (u * math.cos(a) + w * math.sin(a)) * R
        tangent = -u * math.sin(a) + w * math.cos(a)
        rings.append(ring(rc, tangent, r, r, k, ref=axis))
    rings.append(rings[0])
    p.loft(rings, m, False, False)


def grip_wrap(p, z0, z1, r, m, bands=6, n=10):
    """Læderomviklet greb: let bølget rør."""
    pts, radii = [], []
    steps = bands * 2
    for k in range(steps + 1):
        t = k / steps
        pts.append(V(0, 0, lerp(z0, z1, t)))
        radii.append(r * (1.0 + (0.08 if k % 2 else 0.0)))
    tube(p, pts, radii, "wrap" if m == "leather" else m, n=n)


# ---------------------------------------------------------------- dele, der går igen

def skull(p, c, s, m_bone, m_eye=None):
    """Lille kranie (fx på en stav eller et skjold); s = højde i meter. Front mod -Y.
    Øjenhulerne er mørke; med m_eye (fx "glow") sidder der et lys i dem."""
    def at(x, y, z):
        return c + V(x * s, y * s, z * s)

    def r(x, y, z):
        return (x * s, y * s, z * s)

    sphere(p, at(0, 0.03, 0.14), r(0.38, 0.48, 0.38), m_bone, 18, 12)
    sphere(p, at(0, -0.27, -0.06), r(0.29, 0.20, 0.25), m_bone, 16, 10)  # ansigtet
    for sx in (-1, 1):
        sphere(p, at(0.20 * sx, -0.31, 0.085), r(0.13, 0.13, 0.05), m_bone, 10, 6)  # øjenbryn
        sphere(p, at(0.24 * sx, -0.28, -0.17), r(0.09, 0.15, 0.07), m_bone, 10, 6)  # kindben
        sphere(p, at(0.135 * sx, -0.405, -0.03), r(0.095, 0.075, 0.085), "char", 12, 8)
        if m_eye:
            sphere(p, at(0.135 * sx, -0.465, -0.03), r(0.040, 0.030, 0.040), m_eye, 8, 6)
    p.loft([ring(at(0, -0.46, -0.10), V(0, 0, 1), 0.012 * s, 0.03 * s, 6), ring(at(0, -0.45, -0.21), V(0, 0, 1), 0.055 * s, 0.045 * s, 6)],
           "char", True, True)  # næsehulen
    cbox(p, at(0, -0.31, -0.31), r(0.34, 0.26, 0.16), m_bone, ch=0.05 * s)  # overkæben
    cbox(p, at(0, -0.27, -0.50), r(0.32, 0.28, 0.12), m_bone, ch=0.04 * s)  # underkæben
    cbox(p, at(0, -0.29, -0.415), r(0.29, 0.22, 0.10), "char")
    for k in range(6):  # tænder
        x = (k - 2.5) * 0.05
        for z in (-0.392, -0.440):
            cbox(p, at(x, -0.415 + x * x * 1.6, z), r(0.040, 0.05, 0.046), m_bone, ch=0.008 * s)


def bone_shape(p, a, b, r, m):
    """En knogle med fortykkede ender."""
    d = (b - a)
    cyl(p, a + d * 0.08, b - d * 0.08, r, r, m, n=8, caps=False)
    for e, s in ((a, 1), (b, -1)):
        side = basis(d)[0]
        for o in (-1, 1):
            sphere(p, e + d.normalized() * 0.05 * d.length * s + side * r * 0.9 * o, r * 1.35, m, 8, 5)


def rivets(p, pts, r, m, axis=V(0, -1, 0)):
    for q in pts:
        sphere(p, q, r, m, 10, 6, keep=lambda u, a=axis: u.dot(a) > -0.2)


# ---------------------------------------------------------------- sværd og dolke

def sword_1h(rust=False):
    p = Part()
    metal = "rust" if rust else "steel"
    grip_wrap(p, -0.05, 0.055, 0.0155, "leather")
    # Parérstang, let bøjet mod klingen.
    tube(p, [V(-0.105, 0, 0.075), V(-0.05, 0, 0.064), V(0, 0, 0.062), V(0.05, 0, 0.064), V(0.105, 0, 0.075)],
         [0.007, 0.010, (0.016, 0.013), 0.010, 0.007], "iron" if rust else "steel", n=8)
    # Hjulformet knap.
    cyl(p, V(0, -0.012, -0.078), V(0, 0.012, -0.078), 0.026, 0.026, "iron" if rust else "steel", n=14)
    cyl(p, V(0, 0, -0.06), V(0, 0, -0.052), 0.012, 0.016, "iron" if rust else "steel", n=10)
    blade(p, 0.068, 0.86, lambda t: lerp(0.025, 0.017, t), lambda t: lerp(0.0075, 0.004, t), "rusty" if rust else metal, tip=0.14, fuller=(0.085, 0.60, 0.0065))
    return p


def sword_2h():
    p = Part()
    grip_wrap(p, -0.20, 0.06, 0.017, "leather", bands=10)
    tube(p, [V(-0.16, 0, 0.10), V(-0.09, 0, 0.078), V(0, 0, 0.072), V(0.09, 0, 0.078), V(0.16, 0, 0.10)],
         [0.008, 0.011, (0.02, 0.015), 0.011, 0.008], "steel", n=8)
    sphere(p, V(0, 0, -0.232), (0.022, 0.022, 0.034), "steel", 10, 6)
    cbox(p, V(0, 0, 0.122), (0.066, 0.017, 0.074), "leather", ch=0.004)  # læder om klingens rod
    blade(p, 0.082, 1.16, lambda t: lerp(0.029, 0.019, t), lambda t: lerp(0.009, 0.0045, t), "steel", tip=0.12, n=28, fuller=(0.17, 0.82, 0.0075), nicks=10)
    return p


def knife(mirror=False):
    p = Part()
    cyl(p, V(0, 0, -0.045), V(0, 0, 0.045), 0.0135, 0.0125, "darkwood", n=8)
    for z in (-0.03, 0.0, 0.03):
        torus(p, V(0, 0, z), 0.0135, 0.002, "brass", n=10, k=4)
    cbox(p, V(0, 0, 0.052), (0.06, 0.02, 0.012), "steel", ch=0.004)
    sphere(p, V(0, 0, -0.056), (0.016, 0.016, 0.013), "steel", 8, 5)
    s = -1 if mirror else 1
    blade(p, 0.056, 0.29, lambda t: lerp(0.016, 0.012, t), lambda t: lerp(0.006, 0.003, t), "steel", tip=0.3, n=14,
          xoff=lambda t: s * 0.004 * t, nicks=4)
    return p


def bone_blade():
    """Skeletklinge: rusten falkion, der bliver bredere ud mod spidsen."""
    p = Part()
    tube(p, [V(0, 0, -0.07), V(0, 0, -0.04), V(0, 0, 0.0), V(0, 0, 0.04), V(0, 0, 0.065)],
         [0.02, 0.014, 0.016, 0.014, 0.019], "bone", n=8)
    cbox(p, V(0.0, 0, 0.075), (0.15, 0.024, 0.02), "iron", ch=0.005)
    rivets(p, [V(-0.06, -0.012, 0.075), V(0.06, -0.012, 0.075)], 0.006, "iron")

    def hw(t):
        return 0.022 + 0.022 * math.sin(min(t, 0.85) / 0.85 * math.pi / 2)

    blade(p, 0.085, 0.74, hw, lambda t: lerp(0.008, 0.005, t), "rusty", tip=0.16, nicks=12,
          xoff=lambda t: -0.022 + hw(t) * 0.55)
    return p


# ---------------------------------------------------------------- økser

def axe_thickness(x, length, th0):
    """Bladets tykkelse ved afstanden x fra skaftet (før den slebne æg)."""
    return th0 * (0.20 + 0.80 * (1 - min(1.0, x / length)) ** 1.7)


def axe_head(p, z_top, length, height, beard, m, mirror=1, th0=0.028, eye=True, horn=0.16, nicks=5):
    """Skægøkse mod +X (mirror=-1: mod -X). Øverste kant i z_top.

    Bladet er et gitter fra skaftet (u = 0) til en buet æg (u = 1). Ryggen svejer op i et
    horn, undersiden ned i et skæg, og den yderste stribe er slebet tynd med hak i."""
    L, H = length, height
    ground = min(0.034, L * 0.20)  # bredden af den slebne stribe
    us = [0.0, 0.10, 0.22, 0.36, 0.50, 0.64, 0.78, 0.90, 1.0]  # indtil slibningen
    rows = 26
    vs = [k / rows for k in range(rows + 1)]
    z_mid, neck = z_top - H * 0.24, H * 0.21
    hacks = {2 + int(hashed(k, L * 1000, mirror + 2) * (rows - 4)): lerp(0.0012, 0.0036, hashed(k, H * 1000, 9)) for k in range(nicks)}

    def point(u, j):
        v = vs[j] * 2 - 1  # -1 nederst, 1 øverst
        edge_x = L * (1.02 - 0.13 * v * v - (0.05 * v * v if v < 0 else 0.0))
        up = neck + (H * (0.24 + horn) - neck) * u ** 2.3
        down = neck + (H * (0.66 + beard) - neck) * u ** 1.7
        return edge_x * u, z_mid + (v * up if v > 0 else v * down), edge_x

    cols = []  # (x, z, halv tykkelse) pr. række for hver kolonne
    for u in us:
        col = []
        for j in range(rows + 1):
            x, z, ex = point(u * (1 - ground / L), j)
            col.append((x, z, axe_thickness(x, L, th0) / 2 * (0.86 if 0 < u and j in (0, rows) else 1.0)))
        cols.append(col)
    last = []
    for j in range(rows + 1):
        x, z, _ = point(1.0, j)
        last.append((x - hacks.get(j, 0.0) - 0.0006 * hashed(j, 77), z, 0.0005))
    cols.append(last)
    ids = [[[p.v(V(x * mirror, s * h, z)) for x, z, h in col] for col in cols] for s in (-1, 1)]
    n = len(cols)
    for i in range(n - 1):
        k = "edge" if i == n - 2 and m in SLEBET else m
        for j in range(rows):
            for side in ids:
                p.f([side[i][j], side[i + 1][j], side[i + 1][j + 1], side[i][j + 1]], k)
        for j in (0, rows):
            p.f([ids[0][i][j], ids[0][i + 1][j], ids[1][i + 1][j], ids[1][i][j]], k)
    for j in range(rows):
        p.f([ids[0][-1][j], ids[0][-1][j + 1], ids[1][-1][j + 1], ids[1][-1][j]], "edge" if m in SLEBET else m)
        p.f([ids[0][0][j], ids[0][0][j + 1], ids[1][0][j + 1], ids[1][0][j]], m)
    if eye:  # øjet: den smedede bøsning om skaftet, med en kile i toppen
        cbox(p, V(-0.004 * mirror, 0, z_mid), (0.060, th0 + 0.016, H * 0.50), m, ch=0.007)


def axe_1h(mirror=1):
    p = Part()
    tube(p, [V(0, 0, -0.15), V(0, 0, 0.1), V(0, 0, 0.36), V(0, 0, 0.53)], [0.016, 0.017, 0.017, 0.018], "wood", n=10)
    grip_wrap(p, -0.11, 0.06, 0.019, "leather", bands=5)
    axe_head(p, 0.53, 0.17, 0.13, 0.25, "steel", mirror)
    cyl(p, V(0, 0, -0.16), V(0, 0, -0.14), 0.019, 0.019, "iron", n=10)
    return p


def axe_2h():
    p = Part()
    tube(p, [V(0, 0, -0.42), V(0, 0, 0.2), V(0, 0, 0.6), V(0, 0, 0.86)], [0.019, 0.02, 0.02, 0.021], "wood", n=10)
    grip_wrap(p, -0.36, -0.06, 0.022, "leather", bands=6)
    grip_wrap(p, 0.02, 0.16, 0.022, "leather", bands=3)
    for s in (1, -1):
        axe_head(p, 0.86, 0.22, 0.16, 0.30, "steel", s, th0=0.034, eye=s > 0)
    cyl(p, V(0, 0, 0.86), V(0, 0, 0.96), 0.014, 0.002, "steel", n=8)  # spids i toppen
    for z in (0.62, 0.66):
        torus(p, V(0, 0, z), 0.021, 0.004, "iron", n=12, k=4)
    cyl(p, V(0, 0, -0.44), V(0, 0, -0.41), 0.022, 0.022, "iron", n=10)
    return p


def felling_axe():
    """Skovøkse: ét smalt blad mod +X på et langt, let krummet skaft til to hænder."""
    p = Part()
    tube(p, [V(0.012, 0, -0.42), V(0, 0, -0.30), V(0, 0, 0.0), V(0.006, 0, 0.25), V(0, 0, 0.50)],
         [0.020, 0.016, 0.0165, 0.017, 0.019], "wood", n=10)
    axe_head(p, 0.50, 0.17, 0.115, 0.02, "steel", 1, th0=0.036)
    cbox(p, V(-0.045, 0, 0.472), V(0.045, 0.034, 0.055), "iron", 0.005)  # nakken
    return p


def pickaxe():
    """Minehakke: buet jernhoved med spids mod +X og smal egg mod -X, skaft til to hænder."""
    p = Part()
    tube(p, [V(0, 0, -0.42), V(0, 0, 0.0), V(0, 0, 0.30), V(0, 0, 0.56)], [0.019, 0.017, 0.018, 0.022], "wood", n=10)
    pts = [(-0.27, 0.455), (-0.265, 0.435), (-0.14, 0.485), (0.0, 0.495), (0.14, 0.475), (0.30, 0.405), (0.16, 0.515), (0.0, 0.545), (-0.14, 0.525)]
    slab(p, pts[::-1], lambda x, z: 0.040 - 0.030 * min(1.0, abs(x) / 0.28), "iron")
    cbox(p, V(0, 0, 0.52), V(0.062, 0.056, 0.066), "iron", 0.008)
    return p


def bone_axe():
    p = Part()
    # Skaft af knogler.
    for z0, z1 in ((-0.16, 0.08), (0.10, 0.32), (0.34, 0.55)):
        bone_shape(p, V(0, 0, z0), V(0, 0, z1), 0.016, "bone")
    grip_wrap(p, -0.10, 0.04, 0.02, "leather", bands=4)
    axe_head(p, 0.56, 0.20, 0.17, 0.15, "rusty", 1, th0=0.032)
    sphere(p, V(-0.04, 0, 0.51), (0.022, 0.02, 0.03), "rust", 8, 5)
    return p


# ---------------------------------------------------------------- stave og tryllestave

def staff_apprentice():
    p = Part()
    pts = [V(0.004 * math.sin(i * 1.7), 0.003 * math.cos(i * 2.3), lerp(-0.82, 0.80, i / 10)) for i in range(11)]
    tube(p, pts, [lerp(0.016, 0.019, i / 10) for i in range(11)], "wood", n=9)
    grip_wrap(p, -0.06, 0.12, 0.021, "leather", bands=5)
    cyl(p, V(0, 0, -0.84), V(0, 0, -0.80), 0.014, 0.018, "iron", n=9)
    # Tre krogede grene om en krystal.
    for k in range(3):
        a = 2 * math.pi * k / 3
        d = V(math.cos(a), math.sin(a), 0)
        tube(p, [V(0, 0, 0.78), d * 0.035 + V(0, 0, 0.86), d * 0.045 + V(0, 0, 0.94), d * 0.02 + V(0, 0, 1.0)],
             [0.012, 0.009, 0.007, 0.004], "wood", n=6)
    crystal(p, V(0, 0, 0.90), 0.028, 0.065, "glow")
    return p


def crystal(p, c, r, h, m):
    """Aflang krystal (dobbelt pyramide)."""
    n = 6
    mid = ring(c, V(0, 0, 1), r, r, n)
    top, bot = p.v(c + V(0, 0, h * 0.6)), p.v(c - V(0, 0, h * 0.4))
    ids = [p.v(q) for q in mid]
    for i in range(n):
        j = (i + 1) % n
        p.f([ids[i], ids[j], top], m)
        p.f([ids[j], ids[i], bot], m)


def staff_bone():
    p = Part()
    # Ryghvirvler stablet som skaft.
    z = -0.86
    while z < 0.70:
        cyl(p, V(0, 0, z), V(0, 0, z + 0.07), 0.015, 0.015, "bone", n=7, caps=False)
        torus(p, V(0, 0, z + 0.075), 0.019, 0.008, "bone", n=8, k=4)
        z += 0.085
    for zb in (-0.05, 0.14, 0.62):
        cyl(p, V(0, 0, zb), V(0, 0, zb + 0.03), 0.022, 0.022, "iron", n=9)
    skull(p, V(0, 0, 0.80), 0.16, "bone", "glow")
    # Horn eller kløer om kraniet.
    for s in (-1, 1):
        tube(p, [V(0.05 * s, 0.02, 0.80), V(0.10 * s, 0.03, 0.86), V(0.11 * s, 0.02, 0.94), V(0.085 * s, 0.0, 1.0)],
             [0.012, 0.010, 0.007, 0.002], "iron", n=6)
    return p


def wand():
    p = Part()
    tube(p, [V(0, 0, -0.075), V(0, 0, 0.05), V(0, 0, 0.18), V(0, 0, 0.27)], [0.012, 0.011, 0.009, 0.0065], "darkwood", n=8)
    for z, r in ((-0.075, 0.013), (0.06, 0.012), (0.20, 0.0095)):
        cyl(p, V(0, 0, z - 0.008), V(0, 0, z + 0.008), r + 0.002, r + 0.002, "brass", n=8)
    crystal(p, V(0, 0, 0.29), 0.009, 0.04, "glow")
    return p


# ---------------------------------------------------------------- skjolde

def disc_shield(p, R, dome, face_m, back_m, y0=-0.03, n=44, rings=5, paint=None):
    """Rundt, hvælvet skjold med forsiden mod -Y. paint(x, z) -> materiale for en flade."""
    front = []
    for k in range(rings + 1):
        r = R * k / rings
        y = y0 - dome * (1 - (r / R) ** 2)
        front.append([V(math.cos(2 * math.pi * i / n) * r, y, math.sin(2 * math.pi * i / n) * r) for i in range(n)])
    ids = [[p.v(q) for q in row] for row in front]
    for k in range(rings):
        for i in range(n):
            j = (i + 1) % n
            q = [ids[k][i], ids[k + 1][i], ids[k + 1][j], ids[k][j]]
            if k == 0:
                q = [ids[0][0], ids[1][i], ids[1][j]]
            cen = sum((p.verts[x] for x in q), Vector()) / len(q)
            p.f(q, paint(cen.x, cen.z) if paint else face_m)
    back = [p.v(V(q.x, y0 + 0.012, q.z)) for q in front[-1]]
    for i in range(n):
        j = (i + 1) % n
        p.f([ids[rings][j], ids[rings][i], back[i], back[j]], back_m)
    p.f(back, back_m)


def shield_grip(p):
    """Håndtag på bagsiden (i hånden)."""
    cyl(p, V(0, -0.005, -0.06), V(0, -0.005, 0.06), 0.012, 0.012, "leather", n=6)


def round_shield():
    p = Part()
    # Malet i kvarte: blå og bart træ (fladerne er lagkagestykker, så kanterne bliver rene).
    disc_shield(p, 0.31, 0.03, "boards", "boards",
                paint=lambda x, z: "blueboards" if (x > 0) == (z > 0) else "boards")
    torus(p, V(0, -0.03, 0), 0.31, 0.009, "iron", axis=V(0, 1, 0), n=44, k=6)
    sphere(p, V(0, -0.062, 0), (0.07, 0.035, 0.07), "steel", 24, 10, keep=lambda u: u.y < 0.1)
    rivets(p, [V(math.cos(a) * 0.24, -0.05, math.sin(a) * 0.24) for a in [k * math.pi / 3 for k in range(6)]], 0.008, "iron")
    shield_grip(p)
    return p


def barbarian_shield():
    p = Part()
    disc_shield(p, 0.29, 0.04, "fur", "boards")
    torus(p, V(0, -0.03, 0), 0.29, 0.012, "leather", axis=V(0, 1, 0), n=44, k=6)
    sphere(p, V(0, -0.072, 0), (0.065, 0.03, 0.065), "iron", 24, 10, keep=lambda u: u.y < 0.1)
    cyl(p, V(0, -0.095, 0), V(0, -0.15, 0), 0.02, 0.002, "iron", n=8)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        bone_shape(p, V(math.cos(a) * 0.12, -0.065, math.sin(a) * 0.12), V(math.cos(a) * 0.23, -0.05, math.sin(a) * 0.23),
                   0.006, "bone")
    shield_grip(p)
    return p


def outline_shield(p, outline, curve, face_m, back_m, y0=-0.03, paint=None, grid=6):
    """Flad, let buet skjold ud fra et omrids (x, z). curve: hvor meget det buer bagud i siderne."""
    # Forside som et gitter, der beskæres af omridset (enkelt: vifte fra midten).
    cz = sum(z for _, z in outline) / len(outline)
    c = p.v(V(0, y0 - curve * 0.3, cz))
    ring_ids = []
    for k in range(1, grid + 1):
        t = k / grid
        ring_ids.append([p.v(V(x * t, y0 - curve * 0.3 + curve * (x * t) ** 2 * 4, cz + (z - cz) * t)) for x, z in outline])
    n = len(outline)
    for i in range(n):
        j = (i + 1) % n
        q = [c, ring_ids[0][i], ring_ids[0][j]]
        cen = sum((p.verts[x] for x in q), Vector()) / 3
        p.f(q, paint(cen.x, cen.z) if paint else face_m)
    for a, b in zip(ring_ids, ring_ids[1:]):
        for i in range(n):
            j = (i + 1) % n
            q = [a[i], b[i], b[j], a[j]]
            cen = sum((p.verts[x] for x in q), Vector()) / 4
            p.f(q, paint(cen.x, cen.z) if paint else face_m)
    last = ring_ids[-1]
    back = [p.v(p.verts[i] + V(0, 0.014, 0)) for i in last]
    for i in range(n):
        j = (i + 1) % n
        p.f([last[j], last[i], back[i], back[j]], back_m)
    p.f(back, back_m)
    return [p.verts[i].copy() for i in last]


def heater_outline(w, h, top, n=16):
    """Trekantsskjold: lige top, buede sider ned til en spids."""
    pts = [(w / 2, top), (0.0, top), (-w / 2, top)]
    for k in range(1, n):
        t = k / n
        x = -w / 2 * (1 - t ** 1.6)
        pts.append((x, top - h * 0.35 - (h * 0.65) * t))
    pts.append((0.0, top - h))
    for k in range(n - 1, 0, -1):
        t = k / n
        pts.append((w / 2 * (1 - t ** 1.6), top - h * 0.35 - (h * 0.65) * t))
    # Siderne går lige ned den første tredjedel.
    pts.insert(3, (-w / 2, top - h * 0.35))
    pts.append((w / 2, top - h * 0.35))
    return pts


def edge_band(p, pts, r, m, y_off=-0.002):
    tube(p, [q + V(0, y_off, 0) for q in pts] + [pts[0] + V(0, y_off, 0)], [r] * (len(pts) + 1), m, n=5, caps=False)


def badge_shield():
    p = Part()
    out = heater_outline(0.50, 0.64, 0.30)

    def paint(x, z):  # delt lodret: blå og guld
        return "blue" if x < 0 else "gold"

    rim = outline_shield(p, out, 0.03, "blue", "boards", paint=paint)
    # Et lille hvidt kors midt på (hævet, så kanterne er skarpe).
    cbox(p, V(0, -0.046, 0.06), (0.03, 0.01, 0.20), "white", ch=0.003)
    cbox(p, V(0, -0.046, 0.10), (0.15, 0.01, 0.03), "white", ch=0.003)
    edge_band(p, rim, 0.008, "steel")
    shield_grip(p)
    return p


def tower_shield():
    p = Part()
    w, h = 0.56, 0.96
    pts = []
    for k in range(9):  # buet top
        a = math.pi * k / 8
        pts.append((math.cos(a) * w / 2, 0.40 + math.sin(a) * 0.06))
    pts += [(-w / 2, -0.50), (0.0, -0.50), (w / 2, -0.50)]

    def paint(x, z):
        return "redboards" if x < 0 else "boards"

    rim = outline_shield(p, pts, 0.06, "redboards", "boards", paint=paint)
    for z in (-0.35, 0.0, 0.32):  # jernbeslag på tværs
        tube(p, [V(x, -0.055 + 0.06 * 4 * x * x - 0.002, z) for x in [-0.27 + 0.054 * i for i in range(11)]],
             [0.008] * 11, "iron", n=5)
    edge_band(p, rim, 0.009, "steel")
    sphere(p, V(0, -0.07, -0.02), (0.06, 0.03, 0.06), "steel", 24, 10, keep=lambda u: u.y < 0.1)
    shield_grip(p)
    return p


def spike_shield():
    p = Part()
    disc_shield(p, 0.28, 0.045, "iron", "iron")
    torus(p, V(0, -0.03, 0), 0.28, 0.011, "steel", axis=V(0, 1, 0), n=44, k=6)
    sphere(p, V(0, -0.075, 0), (0.07, 0.035, 0.07), "steel", 24, 10, keep=lambda u: u.y < 0.1)
    cyl(p, V(0, -0.10, 0), V(0, -0.24, 0), 0.028, 0.001, "steel", n=10)
    for k in range(8):
        a = k * math.pi / 4
        c = V(math.cos(a) * 0.2, -0.05, math.sin(a) * 0.2)
        cyl(p, c, c + V(0, -0.045, 0), 0.012, 0.001, "steel", n=6)
    shield_grip(p)
    return p


def bone_buckler(skull_boss=False):
    p = Part()
    disc_shield(p, 0.22, 0.04, "rust", "iron")
    torus(p, V(0, -0.03, 0), 0.22, 0.01, "iron", axis=V(0, 1, 0), n=44, k=6)
    if skull_boss:
        skull(p, V(0, -0.10, 0.0), 0.16, "bone")
    else:
        for s in (-1, 1):
            bone_shape(p, V(-0.14 * s, -0.075, -0.14), V(0.14 * s, -0.075, 0.14), 0.011, "bone")
        sphere(p, V(0, -0.085, 0), 0.025, "iron", 8, 5)
    shield_grip(p)
    return p


def bone_kite(spikes=False):
    p = Part()
    out = heater_outline(0.48, 0.80, 0.36)
    rim = outline_shield(p, out, 0.035, "rust", "iron")
    edge_band(p, rim, 0.009, "iron")
    if spikes:
        for q in rim[2::5]:
            d = (q - V(0, q.y, 0.0)).normalized()
            cyl(p, q, q + d * 0.06, 0.01, 0.001, "iron", n=6)
        skull(p, V(0, -0.10, 0.10), 0.17, "bone")
    else:
        for s in (-1, 1):
            bone_shape(p, V(-0.15 * s, -0.08, -0.12), V(0.15 * s, -0.08, 0.24), 0.012, "bone")
        rivets(p, [V(0, -0.08, 0.06)], 0.02, "iron")
    shield_grip(p)
    return p


# ---------------------------------------------------------------- armbrøster

def crossbow(rust=False):
    """Bolten peger mod +X (knoerne); pistolgrebet er i hånden, buen er vandret (langs Y)."""
    p = Part()
    wood = "bone" if rust else "woodx"
    metal = "rust" if rust else "steel"
    tube(p, [V(0, 0, -0.06), V(0.005, 0, 0.0), V(0.012, 0, 0.06)], [(0.016, 0.014), (0.017, 0.015), (0.02, 0.018)], wood, n=8)
    cbox(p, V(0.10, 0, 0.085), (0.56, 0.036, 0.042), wood, ch=0.008)  # stol
    cbox(p, V(-0.20, 0, 0.065), (0.10, 0.03, 0.08), wood, ch=0.01)  # kolbe
    cbox(p, V(0.10, 0, 0.11), (0.50, 0.012, 0.01), "iron")  # rille
    # Buen: to buede arme ud til siden.
    for s in (-1, 1):
        tube(p, [V(0.34, 0, 0.10), V(0.33, 0.12 * s, 0.10), V(0.30, 0.22 * s, 0.10), V(0.26, 0.28 * s, 0.10)],
             [(0.012, 0.008), (0.011, 0.007), (0.009, 0.006), (0.006, 0.005)], metal, n=6, ref=V(0, 0, 1))
        cyl(p, V(0.26, 0.28 * s, 0.10), V(0.12, 0.0, 0.10), 0.0025, 0.0025, "leather", n=4, ref=V(0, 0, 1))  # streng
    cbox(p, V(0.34, 0, 0.10), (0.04, 0.05, 0.05), "iron", ch=0.006)
    torus(p, V(0.39, 0, 0.10), 0.03, 0.006, "iron", axis=V(0, 0, 1), n=12, k=5)  # stigbøjle
    cyl(p, V(0.12, 0, 0.12), V(0.36, 0, 0.12), 0.004, 0.004, "darkwood", n=5, ref=V(0, 0, 1))  # bolt
    cyl(p, V(0.36, 0, 0.12), V(0.39, 0, 0.12), 0.006, 0.0005, "iron", n=5, ref=V(0, 0, 1))
    cbox(p, V(0.0, 0, 0.045), (0.012, 0.008, 0.05), "iron")  # aftrækker
    return p


# ---------------------------------------------------------------- bøger

def book(c, w, h, d, cover, p, clasp=True):
    cbox(p, c + V(0, 0, 0), (w, d, h), cover, ch=0.004)
    cbox(p, c + V(0.004, 0, 0), (w - 0.012, d - 0.012, h - 0.014), "paper")
    for sx in (-1, 1):
        for sz in (-1, 1):
            cbox(p, c + V(sx * (w / 2 - 0.014), -d / 2 - 0.001, sz * (h / 2 - 0.014)), (0.028, 0.004, 0.028), "brass")
    if clasp:
        cbox(p, c + V(w / 2 + 0.002, 0, 0), (0.012, d + 0.006, 0.03), "brass")


def spellbook():
    p = Part()
    # Holdes i underkanten; bogen rejser sig over hånden.
    book(V(0.0, -0.01, 0.11), 0.17, 0.23, 0.055, "purple", p)
    crystal(p, V(0, -0.042, 0.11), 0.016, 0.03, "glow")
    return p


def spellbook_open():
    p = Part()
    for s in (-1, 1):
        q = Part()
        cbox(q, V(s * 0.085, 0, 0.0), (0.17, 0.008, 0.23), "purple", ch=0.002)
        for k in range(4):  # sidebunker, der buer
            cbox(q, V(s * (0.08 - k * 0.002), -0.008 - k * 0.004, 0.0), (0.155 - k * 0.012, 0.004, 0.21), "paper")
        # Drej siden lidt mod læseren (V-form).
        a = math.radians(18) * s
        for i, v in enumerate(q.verts):
            q.verts[i] = V(v.x * math.cos(a) - v.y * math.sin(a), v.x * math.sin(a) + v.y * math.cos(a), v.z)
        p.merge(q, V(0, -0.02, 0.12))
    cyl(p, V(0, -0.006, 0.005), V(0, -0.006, 0.235), 0.012, 0.012, "purple", n=8)
    crystal(p, V(0, -0.07, 0.16), 0.012, 0.03, "glow")
    return p


# ---------------------------------------------------------------- hjelme og hatte

HEAD_C = V(0, -0.027, 0.115)  # hovedets midte over leddet (målt på figurerne)


def rim_drop(a, front=0.0, back=0.05):
    """Hvor meget hjelmens kant ligger under HEAD_C.z ved vinklen a (sin(a) > 0 er nakken)."""
    return front + (back - front) * max(0.0, math.sin(a)) ** 1.5


def helm_shell(p, r, m, front=0.0, back=0.05, n=24, k=7, peak=0.0):
    """Hjelmskal fra en skrå kant (lav i nakken, over øjenbrynene foran) op til toppen.
    Returnerer kantens punkter."""
    rings = []
    for j in range(k + 1):
        phi = (math.pi / 2) * j / k * 0.999
        row = []
        for i in range(n):
            a = 2 * math.pi * i / n
            z0 = -rim_drop(a, front, back)
            z = HEAD_C.z + z0 * (1 - math.sin(phi)) + r[2] * math.sin(phi) + peak * math.sin(phi) ** 6
            row.append(V(HEAD_C.x + math.cos(phi) * r[0] * math.cos(a), HEAD_C.y + math.cos(phi) * r[1] * math.sin(a), z))
        rings.append(row)
    p.loft(rings, m, False, True)
    return rings[0]


def band(p, pts, r, m, n=5):
    tube(p, pts + [pts[0]], [r] * (len(pts) + 1), m, n=n, caps=False)


def knight_helmet():
    p = Part()
    r = (0.112, 0.132, 0.13)
    rim = helm_shell(p, r, "steel", front=-0.005, back=0.055, peak=0.03)
    band(p, [q + (q - V(HEAD_C.x, HEAD_C.y, q.z)).normalized() * 0.004 for q in rim], 0.009, "brass")
    for kk in range(4):  # spanger fra kanten op til toppen
        a = math.pi / 4 + kk * math.pi / 2
        pts = []
        for j in range(8):
            phi = (math.pi / 2) * j / 7 * 0.97
            z0 = -rim_drop(a, -0.005, 0.055)
            pts.append(V(HEAD_C.x + math.cos(phi) * r[0] * 1.03 * math.cos(a), HEAD_C.y + math.cos(phi) * r[1] * 1.03 * math.sin(a),
                         HEAD_C.z + z0 * (1 - math.sin(phi)) + r[2] * 1.02 * math.sin(phi) + 0.03 * math.sin(phi) ** 6))
        tube(p, pts, [0.007] * len(pts), "brass", n=4)
    # Næsestykke ned over næseryggen.
    cbox(p, V(0, HEAD_C.y - r[1] - 0.006, HEAD_C.z - 0.045), (0.022, 0.012, 0.10), "steel", ch=0.004)
    # Ringbrynje fra kanten ned over nakke og kinder.
    back_rim = [q for q, a in zip(rim, [2 * math.pi * i / len(rim) for i in range(len(rim))]) if math.sin(a) > -0.45]
    back_rim.sort(key=lambda q: math.atan2(q.y - HEAD_C.y, q.x))
    p.loft([back_rim, [q + V((q.x - HEAD_C.x) * 0.12, (q.y - HEAD_C.y) * 0.12, -0.10) for q in back_rim]], "iron", closed=False)
    return p


def barbarian_hat():
    p = Part()
    r = (0.116, 0.136, 0.115)
    rim = helm_shell(p, r, "fur", front=-0.01, back=0.04)
    band(p, [q + (q - V(HEAD_C.x, HEAD_C.y, q.z)).normalized() * 0.008 for q in rim], 0.02, "fur", n=6)
    cbox(p, V(0, HEAD_C.y - r[1] - 0.012, HEAD_C.z + 0.035), (0.05, 0.02, 0.055), "iron", ch=0.008)
    for s in (-1, 1):  # horn
        b = HEAD_C + V(0.105 * s, 0.0, 0.06)
        pts = [b, b + V(0.07 * s, -0.025, 0.03), b + V(0.12 * s, -0.05, 0.10), b + V(0.125 * s, -0.06, 0.18), b + V(0.10 * s, -0.05, 0.23)]
        tube(p, pts, [0.03, 0.025, 0.018, 0.01, 0.002], "bone", n=8)
        torus(p, b + V(0.01 * s, 0, 0.002), 0.031, 0.006, "iron", axis=V(1, -0.3, 0.4), n=10, k=4)
    return p


def pointed_hat(cloth, band_m, brim_r=0.25, height=0.40, bend=0.12, skulls=False):
    p = Part()
    n = 22
    base = HEAD_C.z + 0.035  # hattens kant sidder på panden og hælder lidt bagud
    tilt = 0.03

    def hat_ring(rx, ry, dz, wobble=0.0):
        return [V(HEAD_C.x + math.cos(2 * math.pi * i / n) * rx, HEAD_C.y + math.sin(2 * math.pi * i / n) * ry,
                  base + dz + tilt * math.sin(2 * math.pi * i / n) * 0.0 - tilt * max(0.0, math.sin(2 * math.pi * i / n))
                  + wobble * math.sin(6 * math.pi * i / n)) for i in range(n)]

    # Skygge: hænger lidt ned i kanten.
    p.loft([hat_ring(0.112, 0.130, 0.0), hat_ring(0.16, 0.17, -0.006), hat_ring(0.21, 0.21, -0.02),
            hat_ring(brim_r, brim_r * 0.96, -0.045, 0.01)], cloth)
    cone = []
    for k in range(9):
        t = k / 8
        rr = (0.112 * (1 - t) ** 1.1 + 0.004, 0.130 * (1 - t) ** 1.1 + 0.004)
        off = V(0, bend * t ** 2, height * t - 0.03 * t ** 3)
        cone.append([q + off for q in hat_ring(rr[0], rr[1], 0.0)])
    p.loft(cone, cloth, False, True)
    band(p, [q + V(0, 0, 0.018) for q in hat_ring(0.116, 0.134, 0.0)], 0.012, band_m, n=4)
    if skulls:
        skull(p, V(0, HEAD_C.y - 0.138, base + 0.02), 0.06, "bone", "glow")
    return p


def mage_hat():
    return pointed_hat("bluecloth", "brass", brim_r=0.25, height=0.40, bend=0.13)


def skeleton_mage_hat():
    return pointed_hat("purplecloth", "bone", brim_r=0.23, height=0.46, bend=0.08, skulls=True)


def leather_hood():
    """Hætte: rund ansigtsåbning foran og en kort krave over skuldrene. Bygges med
    kuglens pol fremad, så kanten om ansigtet bliver en glat oval."""
    q = Part()

    def keep(u):  # u: pol (z) frem, y op
        return u.z < 0.42 and u.y > -0.82

    def shape(u, pt):
        if u.y > 0.3 and u.z < 0:  # spids bagud og opad
            k = (u.y - 0.3) * -u.z
            pt = pt + V(0, 0.04 * k, -0.07 * k)
        if u.y < 0:  # nederste del falder ned og ud mod skuldrene
            k = -u.y
            pt = pt + V(u.x * 0.06 * k, -0.08 * k, -0.03 * k * max(0.0, -u.z))
        return pt

    sphere(q, V(0, 0, 0), (0.122, 0.148, 0.142), "leather", 28, 16, keep=keep, shape=shape)
    p = Part()
    p.merge(Part())
    for v in q.verts:  # lokal (x, y op, z frem) -> Blender (x, -z, y)
        p.verts.append(HEAD_C + V(v.x, -v.z + 0.012, v.y))
    p.faces, p.fmats = q.faces, q.fmats
    # Tyk kant om ansigtet.
    rim = [HEAD_C + V(math.sin(a) * 0.122 * 0.91, -0.142 * 0.42 + 0.012, math.cos(a) * 0.148 * 0.91) for a in
           [2 * math.pi * i / 28 for i in range(28)]]
    rim = [r for r in rim if (r.z - HEAD_C.z) > -0.148 * 0.75]
    tube(p, rim, [0.007] * len(rim), "leather", n=5, caps=False)
    return p


def skeleton_helmet():
    p = Part()
    r = (0.114, 0.134, 0.122)
    rim = helm_shell(p, r, "rust", front=-0.008, back=0.06)
    # Kam over issen.
    pts = [V(0, HEAD_C.y + math.cos(t) * r[1] * 1.03, HEAD_C.z + math.sin(t) * r[2] * 1.03 + 0.005) for t in
           [math.radians(d) for d in range(-10, 191, 20)]]
    tube(p, pts, [0.012] * len(pts), "iron", n=5)
    band(p, [q + (q - V(HEAD_C.x, HEAD_C.y, q.z)).normalized() * 0.004 for q in rim], 0.008, "iron")
    for s in (-1, 1):
        # Kindplader ned langs ansigtet.
        cbox(p, V(0.098 * s, HEAD_C.y - 0.06, HEAD_C.z - 0.055), (0.016, 0.07, 0.075), "rust", ch=0.006)
        # Små horn.
        cyl(p, HEAD_C + V(0.10 * s, 0.01, 0.06), HEAD_C + V(0.17 * s, 0.03, 0.15), 0.016, 0.002, "bone", n=7)
    cbox(p, V(0, HEAD_C.y - r[1] - 0.006, HEAD_C.z - 0.04), (0.024, 0.012, 0.085), "rust", ch=0.004)
    return p


# ---------------------------------------------------------------- tohåndsvåben: spyd, lanse, dobbeltøkse, bue

def leaf_head(p, z0, z1, half_w, m, thick=0.016, fuller=None):
    """Bladformet spyd- eller lansespids fra z0 til z1."""
    blade(p, z0, z1, lambda t: half_w * (0.38 + 0.62 * math.sin(math.pi * min(t / 0.9, 1.0)) ** 0.8),
          lambda t: thick, m, tip=0.4, n=18, fuller=fuller, nicks=4)


def spear_2h():
    """Spyd: ca. 2 m langt; grebet i origo, bladet langt oppe på skaftet."""
    p = Part()
    tube(p, [V(0, 0, -0.55), V(0, 0, 0.2), V(0, 0, 0.9), V(0, 0, 1.4)], [0.017, 0.018, 0.0175, 0.016], "wood", n=10)
    grip_wrap(p, -0.14, 0.14, 0.021, "leather", bands=6)
    cyl(p, V(0, 0, -0.56), V(0, 0, -0.70), 0.016, 0.002, "steel", n=8)  # fodspids
    cyl(p, V(0, 0, -0.60), V(0, 0, -0.54), 0.021, 0.021, "iron", n=10)  # fodring
    cyl(p, V(0, 0, 1.32), V(0, 0, 1.50), 0.024, 0.019, "iron", n=10)  # dølle
    for s in (-1, 1):  # sidetappe, så den ikke trænger for dybt
        cbox(p, V(0.045 * s, 0, 1.40), (0.05, 0.012, 0.018), "iron", ch=0.003)
    leaf_head(p, 1.48, 1.78, 0.052, "steel", fuller=(1.53, 1.69, 0.009))
    torus(p, V(0, 0, 1.50), 0.025, 0.005, "brass", n=14, k=4)  # messingring
    for z in (1.28, 1.31):
        torus(p, V(0, 0, z), 0.019, 0.004, "leather", n=12, k=4)  # snoreomvikling
    tube(p, [V(0, 0, 1.32), V(0.02, 0, 1.22), V(0.035, 0, 1.12), V(0.03, 0, 1.06)], [0.012, 0.026, 0.02, 0.004], "redcloth", n=8)  # kvast
    return p


def lance_2h():
    """Lanse: ca. 2,7 m, tilspidset skaft, stor konisk håndbeskytter og et rødt vimpel."""
    p = Part()
    tube(p, [V(0, 0, -0.75), V(0, 0, 0.2), V(0, 0, 1.0), V(0, 0, 1.75)], [0.024, 0.022, 0.018, 0.014], "wood", n=12)
    grip_wrap(p, -0.16, 0.14, 0.026, "leather", bands=6, n=12)
    # Klokkeformet håndbeskytter foran hånden.
    p.loft([ring(V(0, 0, 0.19), V(0, 0, 1), 0.03, 0.03, 16), ring(V(0, 0, 0.22), V(0, 0, 1), 0.075, 0.075, 16),
            ring(V(0, 0, 0.28), V(0, 0, 1), 0.15, 0.15, 16), ring(V(0, 0, 0.285), V(0, 0, 1), 0.15, 0.15, 16),
            ring(V(0, 0, 0.285), V(0, 0, 1), 0.03, 0.03, 16)], "steel", True, True)
    torus(p, V(0, 0, 0.285), 0.15, 0.007, "brass", n=20, k=5)
    cyl(p, V(0, 0, -0.76), V(0, 0, -0.60), 0.024, 0.030, "iron", n=12)  # vægtkugle bagtil
    sphere(p, V(0, 0, -0.80), 0.032, "iron", 10, 6)
    cyl(p, V(0, 0, 1.66), V(0, 0, 1.80), 0.02, 0.026, "iron", n=12)  # krone
    p.loft([ring(V(0, 0, 1.80), V(0, 0, 1), 0.027, 0.027, 12), ring(V(0, 0, 2.02), V(0, 0, 1), 0.002, 0.002, 12)], "steel", True, False)
    # Vimpel under spidsen, flagrende bagud (-X).
    slab(p, [(-0.01, 1.64), (-0.40, 1.60), (-0.31, 1.55), (-0.40, 1.50), (-0.01, 1.46)], lambda x, z: 0.004, "redcloth")
    slab(p, [(-0.01, 1.52), (-0.20, 1.515), (-0.19, 1.505), (-0.01, 1.50)], lambda x, z: 0.0055, "whitecloth")  # hvid kantstribe
    # Skaftet er malet i røde og hvide bånd.
    for k in range(9):
        z0 = 0.42 + k * 0.14
        r = lerp(0.0215, 0.0155, (z0 - 0.2) / 1.55) + 0.0015
        cyl(p, V(0, 0, z0), V(0, 0, z0 + 0.07), r, r, "red", n=12)
    torus(p, V(0, 0, 1.72), 0.024, 0.005, "brass", n=14, k=4)
    for z in (0.34, 0.40):
        torus(p, V(0, 0, z), 0.025, 0.005, "brass", n=14, k=4)
    return p


def double_axe_2h():
    """Dobbeltøkse: stort, sveget blad i begge sider, messingbeslag og en spids i toppen."""
    p = Part()
    tube(p, [V(0, 0, -0.46), V(0, 0, 0.2), V(0, 0, 0.7), V(0, 0, 1.02)], [0.02, 0.021, 0.021, 0.022], "wood", n=10)
    grip_wrap(p, -0.38, -0.04, 0.024, "leather", bands=7)
    grip_wrap(p, 0.04, 0.18, 0.024, "leather", bands=3)
    for s in (1, -1):
        axe_head(p, 1.02, 0.30, 0.25, 0.02, "steel", s, th0=0.040, eye=s > 0, horn=0.36, nicks=7)
    sphere(p, V(0, 0, 0.96), (0.042, 0.036, 0.062), "brass", 16, 10)  # nav mellem bladene
    cyl(p, V(0, 0, 1.0), V(0, 0, 1.20), 0.022, 0.002, "steel", n=8)  # spids i toppen
    for z in (0.62, 0.68, 0.74):
        torus(p, V(0, 0, z), 0.023, 0.004, "brass", n=12, k=4)
    cyl(p, V(0, 0, -0.48), V(0, 0, -0.44), 0.024, 0.024, "iron", n=10)
    cyl(p, V(0, 0, -0.44), V(0, 0, -0.56), 0.016, 0.002, "steel", n=8)  # fodspids
    for s in (1, -1):  # nitter i hvert blad, halvt nede i stålet
        for dx, dz in ((0.085, 0.0), (0.135, 0.045), (0.135, -0.045)):
            for fy in (-1, 1):
                sphere(p, V(s * dx, fy * axe_thickness(dx, 0.30, 0.040) / 2, 0.96 + dz), (0.009, 0.005, 0.009), "brass", 10, 6)
    cyl(p, V(0, 0, 0.80), V(0, 0, 0.88), 0.026, 0.026, "iron", n=10)  # jernbånd under navet
    tube(p, [V(0.02, 0, 0.80), V(0.05, 0, 0.7), V(0.06, 0, 0.62)], [0.008, 0.012, 0.003], "leather", n=6)  # rem
    return p


def bow_2h():
    """Bue: lodret (langs Z) med grebet i origo; benene bøjer mod -X (mod skytten), strengen er stram,
    og en pil ligger lagt an på grebet og peger mod +X."""
    p = Part()
    half = 0.64
    sag = 0.26

    def x_at(s):
        return -sag * s * s

    ss = [i / 8 for i in range(-8, 9)]
    pts = [V(x_at(s), 0, s * half) for s in ss]
    radii = [(lerp(0.007, 0.0125, 1 - abs(s) ** 1.5), lerp(0.006, 0.021, 1 - abs(s) ** 1.5)) for s in ss]
    tube(p, pts, radii, "wood", n=8)
    grip_wrap(p, -0.085, 0.085, 0.026, "leather", bands=5)
    for s in (-1, 1):
        sphere(p, V(x_at(1), 0, s * half), 0.011, "bone", 8, 5)
        for z in (0.30, 0.34):  # læderomvikling på benene
            cyl(p, V(x_at(z / half), -0.014, s * z), V(x_at(z / half), 0.014, s * z), 0.0125, 0.0125, "leather", n=8, ref=V(1, 0, 0))
        cyl(p, V(x_at(0.8), 0, s * half * 0.8), V(x_at(0.84), 0, s * half * 0.84), 0.0135, 0.0135, "brass", n=8)
    cyl(p, V(x_at(1), 0, half), V(x_at(1), 0, -half), 0.0028, 0.0028, "bone", n=4)  # streng
    # Pilen: skaft, spids og fjer. Nokken sidder på strengen, skaftet hviler oven på grebet.
    z0 = 0.10
    cyl(p, V(x_at(1) + 0.01, 0, z0), V(0.62, 0, z0), 0.0045, 0.0045, "wood", n=6, ref=V(0, 0, 1))
    cyl(p, V(0.62, 0, z0), V(0.70, 0, z0), 0.0085, 0.0005, "steel", n=6, ref=V(0, 0, 1))
    for k in range(3):
        a = 2 * math.pi * k / 3
        slab(p, [(x_at(1) + 0.02, 0), (x_at(1) + 0.02, 0.022), (x_at(1) + 0.10, 0.014), (x_at(1) + 0.12, 0)],
             lambda x, z: 0.0015, "redcloth")
        # Fjerene ligger i et plan gennem pilens akse: drej dem om aksen (X).
        c, sn = math.cos(a), math.sin(a)
        for i in range(len(p.verts) - 8, len(p.verts)):
            q = p.verts[i]
            p.verts[i] = Vector((q.x, q.y * c + q.z * sn, z0 - q.y * sn + q.z * c))
    cyl(p, V(x_at(1) + 0.125, 0, z0), V(x_at(1) + 0.135, 0, z0), 0.0052, 0.0052, "leather", n=6, ref=V(0, 0, 1))  # snor
    cyl(p, V(x_at(1), 0, 0.03), V(x_at(1), 0, -0.03), 0.0045, 0.0045, "leather", n=6)  # omvikling midt på strengen
    cbox(p, V(0.0, 0, 0.087), (0.05, 0.02, 0.012), "darkwood", ch=0.002)  # pilehylde
    return p


# ---------------------------------------------------------------- fakkel

def torch():
    """Fakkel: en let skæv gren med klude viklet om toppen, dyppet i beg og sværtet af ilden.

    Grebet er i origo, toppen mod +Z. Flammen sættes på i spillet (TORCH_FLAME_Z i
    klientens heldTorch.ts) lige over det forkullede hoved.
    """
    p = Part()
    # Skaftet: en afbarket gren, der bugter sig en anelse og bliver lidt tykkere mod toppen.
    n = 9
    pts = [V(0.004 * math.sin(i * 1.3 + 0.4), 0.003 * math.cos(i * 1.9), lerp(-0.22, 0.33, i / (n - 1))) for i in range(n)]
    tube(p, pts, [lerp(0.015, 0.019, i / (n - 1)) for i in range(n)], "wood", n=10)
    cyl(p, V(0, 0, -0.226), V(0, 0, -0.218), 0.012, 0.015, "darkwood", n=10)  # afskåret ende
    # Snor om grebet, så det ikke glider i en kold hånd.
    grip_wrap(p, -0.075, 0.07, 0.0175, "leather", bands=6)
    # Hovedet: et bundt klude, tykkest på midten og forkullet foroven. Kludene ligger i
    # lag, så hver ring bugter sig ud og ind; foroven er de sorte, med gløder i sprækkerne.
    prof = [(0.285, 0.019), (0.296, 0.027), (0.312, 0.032), (0.335, 0.035), (0.36, 0.037), (0.385, 0.0375),
            (0.41, 0.036), (0.432, 0.0335), (0.452, 0.029), (0.468, 0.023), (0.479, 0.015), (0.485, 0.006)]
    seg = 18

    def lump(i, k):
        # Folder på langs (i) og lag på tværs (k), så bundtet ikke bliver et glat æg.
        return 1 + 0.08 * math.sin(i * 2.7 + k * 1.3) + 0.05 * math.sin(i * 5.3 - k * 2.1) + 0.04 * math.sin(k * 2.9)

    ids = [[p.v(V(math.cos(2 * math.pi * i / seg) * r * lump(i, k), math.sin(2 * math.pi * i / seg) * r * lump(i, k), z))
            for i in range(seg)] for k, (z, r) in enumerate(prof)]
    for k, (ra, rb) in enumerate(zip(ids, ids[1:])):
        for i in range(seg):
            j = (i + 1) % seg
            h = ((i * 73856093) ^ (k * 19349663)) & 0xFF
            if k >= 10:
                m = "ember" if h < 90 else "char"
            elif k >= 7:
                m = "char"
            else:
                m = "pitch"
            p.f([ra[i], ra[j], rb[j], rb[i]], m)
    p.f(list(reversed(ids[0])), "pitch")
    p.f(ids[-1], "ember")
    # En kludestrimmel viklet om bundtet: et fladt bånd, lyst forneden, hvor beget ikke nåede.
    turns, steps = 2.2, 60
    rows = []
    for s_ in range(steps + 1):
        t = s_ / steps
        z = lerp(0.298, 0.425, t)
        a = 2 * math.pi * turns * t
        r = next(rr for zz, rr in reversed(prof) if zz <= z + 1e-6) + 0.0012
        r = lerp(r, next(rr for zz, rr in prof if zz >= z - 1e-6), 0.5)
        out = V(math.cos(a), math.sin(a), 0)
        up = V(0, 0, 1)
        c = out * r + V(0, 0, z)
        w, th = 0.0105, 0.0022
        rows.append([c + up * w - out * th, c + up * w + out * th, c - up * w + out * th, c - up * w - out * th])
    ids = [[p.v(q) for q in r] for r in rows]  # fælles punkter, så båndet glattes som én flade
    for s_ in range(steps):
        m = "cloth" if s_ < steps * 0.3 else "pitch"
        for i in range(4):
            j = (i + 1) % 4
            p.f([ids[s_][i], ids[s_][j], ids[s_ + 1][j], ids[s_ + 1][i]], m)
    p.f(list(reversed(ids[0])), "cloth")
    p.f(ids[-1], "pitch")
    # Jernbånd, der holder kludene fast, og snor over bundtet.
    torus(p, V(0, 0, 0.292), 0.0235, 0.0035, "iron", n=14, k=5)
    for z, r in ((0.35, 0.0378), (0.395, 0.0390)):
        torus(p, V(0, 0, z), r, 0.0024, "leather", n=18, k=4)
    return p


# ---------------------------------------------------------------- liste

ITEMS = {
    "1h_sword": lambda: sword_1h(),
    "2h_sword": sword_2h,
    "knife": lambda: knife(),
    "knife_offhand": lambda: knife(mirror=True),
    "skeleton_blade": bone_blade,
    "1h_axe": lambda: axe_1h(1),
    "1h_axe_offhand": lambda: axe_1h(-1),
    "2h_axe": axe_2h,
    "felling_axe": felling_axe,
    "pickaxe": pickaxe,
    "skeleton_axe": bone_axe,
    "2h_staff": staff_apprentice,
    "skeleton_staff": staff_bone,
    "1h_wand": wand,
    "round_shield": round_shield,
    "barbarian_round_shield": barbarian_shield,
    "badge_shield": badge_shield,
    "rectangle_shield": tower_shield,
    "spike_shield": spike_shield,
    "skeleton_shield_small_a": lambda: bone_buckler(False),
    "skeleton_shield_small_b": lambda: bone_buckler(True),
    "skeleton_shield_large_a": lambda: bone_kite(False),
    "skeleton_shield_large_b": lambda: bone_kite(True),
    "2h_spear": spear_2h,
    "2h_lance": lance_2h,
    "2h_double_axe": double_axe_2h,
    "2h_bow": bow_2h,
    "1h_crossbow": lambda: crossbow(False),
    "skeleton_crossbow": lambda: crossbow(True),
    "spellbook": spellbook,
    "spellbook_open": spellbook_open,
    "knight_helmet": knight_helmet,
    "barbarian_hat": barbarian_hat,
    "mage_hat": mage_hat,
    "skeleton_rogue_hood": leather_hood,
    "skeleton_warrior_helmet": skeleton_helmet,
    "skeleton_mage_hat": skeleton_mage_hat,
    "torch": torch,
}
ITEMS.update(item_arsenal.build(globals()))  # de fire sæt til niveau 16-30


def texture_size(ob):
    """1024 px til de store genstande, 512 px til dem, der fylder lidt på skærmen."""
    area = sum(q.area for q in ob.data.polygons)
    return 1024 if area > 0.075 else 512


def to_object(name, part):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in part.verts], [], part.faces)
    keys = list(dict.fromkeys(part.fmats))
    for k in keys:
        me.materials.append(mat(k, name))
    for poly, k in zip(me.polygons, part.fmats):
        poly.material_index = keys.index(k)
    me.validate()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    span = item_wear.prepare(ob)
    # Bløde flader glattes; skarpe kanter og skellet mellem to materialer (fx den slebne æg) bevares.
    me.shade_smooth()
    me.set_sharp_from_angle(angle=math.radians(40))
    sides = {}
    for q in me.polygons:
        for e in q.edge_keys:
            sides.setdefault(e, set()).add(q.material_index)
    for e in me.edges:
        if len(sides.get(e.key, ())) > 1:
            e.use_edge_sharp = True
    return ob, span


def render_item(ob, prefix):
    """Et hurtigt billede af den færdige genstand (Cycles, himmellys og sol)."""
    scene = bpy.context.scene
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    if not world.node_tree.nodes.get("Himmel"):  # lys himmel over mørk jord, så metallet har noget at spejle
        nt = world.node_tree
        sky = nt.nodes.new("ShaderNodeValToRGB")
        sky.name = "Himmel"
        sky.color_ramp.elements[0].position, sky.color_ramp.elements[0].color = 0.47, (0.07, 0.075, 0.05, 1)
        sky.color_ramp.elements[1].position, sky.color_ramp.elements[1].color = 0.56, (0.62, 0.72, 0.86, 1)
        sep, co = nt.nodes.new("ShaderNodeSeparateXYZ"), nt.nodes.new("ShaderNodeTexCoord")
        half = nt.nodes.new("ShaderNodeMapRange")
        half.inputs["From Min"].default_value = -1.0
        nt.links.new(co.outputs["Generated"], sep.inputs[0])
        nt.links.new(sep.outputs["Z"], half.inputs["Value"])
        nt.links.new(half.outputs["Result"], sky.inputs[0])
        nt.links.new(sky.outputs[0], nt.nodes["Background"].inputs[0])
    scene.render.engine = "CYCLES"
    scene.cycles.device = item_wear.device()
    scene.cycles.samples, scene.cycles.use_denoising = (10 if "--skitse" in ARGV else 40), True
    scene.render.resolution_percentage = 50 if "--skitse" in ARGV else 100
    if not scene.camera:
        scene.camera = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
        scene.collection.objects.link(scene.camera)
        scene.camera.data.type = "ORTHO"
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy = 3.0
        sun.rotation_euler = (math.radians(48), math.radians(12), math.radians(-35))
        sun.data.angle = 0.02
        scene.collection.objects.link(sun)
    for o in bpy.data.objects:
        if o.type == "MESH":
            o.hide_render = o is not ob
    lo = Vector([min(v.co[i] for v in ob.data.vertices) for i in range(3)])
    hi = Vector([max(v.co[i] for v in ob.data.vertices) for i in range(3)])
    # Lange våben ligger ned i billedet; af de helt lange vises den øverste del.
    long = hi.z - lo.z > 1.2 * (hi.x - lo.x)
    if long:
        lo.z = max(lo.z, hi.z - 1.0)
    d, c = Vector((0.35, -1.0, 0.25)).normalized(), (lo + hi) / 2
    cam = scene.camera
    cam.location = c + d * 5
    q = (-d).to_track_quat("-Z", "Y")
    cam.rotation_euler = (q @ Quaternion((0, 0, 1), math.radians(-90 if long else 0))).to_euler()
    scene.render.resolution_x, scene.render.resolution_y = (1400, 620) if long else (900, 900)
    cam.data.ortho_scale = max(hi.z - lo.z, (hi.x - lo.x) * (2.4 if long else 1.0)) * 1.08
    scene.render.filepath = f"{prefix}_{ob.name}.png"
    bpy.ops.render.render(write_still=True)


def export(objs, path):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", use_selection=True, export_yup=True,
                              export_animations=False, export_skins=False, export_image_format="WEBP", export_image_quality=95)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(OUT_DIR, exist_ok=True)
    built, spans = [], {}
    for name, fn in ITEMS.items():
        if ONLY and not any(fnmatch.fnmatch(name, o) for o in ONLY):
            continue
        ob, spans[name] = to_object(name, fn())
        tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
        dims = ob.dimensions
        print(f"[items] {name:26s} {tris:5d} trekanter  {dims.x:.2f} x {dims.y:.2f} x {dims.z:.2f} m  "
              f"{[m.name[3:] for m in ob.data.materials]}", flush=True)
        built.append(ob)
    if not ONLY and "--skitse" not in ARGV:  # filen gemmes før bagningen: med de procedurale materialer og uden billeder
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT_DIR, "items.blend"))
    if "--kun-blend" in ARGV:
        return
    if "--skitse" in ARGV:
        for ob in built:
            render_item(ob, RENDER)
        return
    for ob in built:
        if FASE > 1:
            t0 = time.time()
            for o in built:  # kun genstanden selv må skygge i bagningen
                o.hide_render = o is not ob
            px = texture_size(ob)
            item_wear.bake_item(ob, px, spans[ob.name])
            print(f"[items] {ob.name:26s} bagt i {px} px på {time.time() - t0:.0f} s", flush=True)
        export([ob], os.path.join(OUT_DIR, ob.name + ".glb"))
        if RENDER:
            render_item(ob, RENDER)
    print(f"[items] {len(built)} genstande eksporteret til {OUT_DIR}", flush=True)
    if LINEUP:
        # Alle på række, stående på jorden ved siden af en figur i x = 0, til skærmbilleder.
        x = 0.45
        for ob in built:
            ob.data.update()
            zs = [v.co.z for v in ob.data.vertices]
            xs = [v.co.x for v in ob.data.vertices]
            ob.location = (x - min(xs), 0, -min(zs))
            x += max(xs) - min(xs) + 0.10
        export(built, LINEUP)
        print(f"[items] række: {LINEUP} ({x:.1f} m bred)", flush=True)

main()

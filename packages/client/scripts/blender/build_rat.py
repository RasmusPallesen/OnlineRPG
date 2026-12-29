"""Bygger kloakrotten og Rottekongen: eget firbenet skelet med lang hale, samme navne som frostbjørnens.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_rat.py -- --model sewer_rat --fase 1 --render <prefix>
    (--model sewer_rat | rat_king, --no-save: gem ikke art/monsters/<model>.blend)
    --fase 3 --export laver de seks klip og art/monsters/<model>.glb; pak bagefter med
    pnpm --filter @onlinerpg/client realistic-monsters. --klipbilleder <prefix> viser klippene.

Kroppen er en formel (`body_sdf`), og nettet lægges uden på den i ringe fra gump til snude, så teksturen kan males efter
pladsen på figuren. Kæben er sin egen del med sin egen knogle, så den kan bide. Rotten er i bjørnens mål (ca. 1,2 m
fra snude til gump, front mod -Y); spillet skalerer (0,35 og 0,8).

Rottekongen er folketroens: flere rotter, hvis haler er filtret sammen og groet fast. En stor, opsvulmet rotte slæber
fem mindre på ryggen, alle bundet i samme knude, og bærer en krans af afrevne haler om halsen.
"""

import math
import os
import random
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_bear as bear  # noqa: E402
import monster_kit as kit  # noqa: E402
from monster_kit import *  # noqa: E402,F403

MODEL = arg("--model", "sewer_rat")
KING = MODEL == "rat_king"
RND = random.Random(11 if KING else 5)
bear.MODEL = MODEL
kit._model[0] = MODEL

# Teksturfelter: kroppen øverst, resten i striber (x, y, bredde, højde) på 1024 px.
R_BODY, R_LEG, R_TAIL = (0, 0, 1024, 560), (0, 560, 384, 256), (384, 560, 384, 128)
R_PAW, R_EAR, R_JAW = (384, 688, 256, 128), (640, 688, 256, 128), (0, 816, 256, 208)
R_TOOTH, R_CLAW, R_EYE = (256, 816, 64, 208), (320, 816, 64, 208), (384, 816, 128, 128)

# Pelsens tjavser og knurhårene har deres eget atlas med klippet alfa.
F_TUFT, F_WHISKER = (0, 0, 1024, 768), (0, 768, 1024, 256)

# --- Skelettet --------------------------------------------------------------------------

TAIL = [(0.43, 0.30), (0.60, 0.185), (0.78, 0.09), (0.97, 0.045), (1.16, 0.035), (1.35, 0.040), (1.52, 0.055)]
TAIL_BONES = ["tail"] + [f"tail_0{k}" for k in range(2, 7)]


def skeleton_spec():
    V = Vector
    bones = [
        ("root", None, V((0, 0, 0)), V((0, 0, 0.2))),
        ("hips", "root", V((0, 0.32, 0.34)), V((0, 0.12, 0.38))),
        ("spine_01", "hips", V((0, 0.12, 0.38)), V((0, -0.08, 0.38))),
        ("spine_02", "spine_01", V((0, -0.08, 0.38)), V((0, -0.27, 0.34))),
        ("neck", "spine_02", V((0, -0.27, 0.34)), V((0, -0.41, 0.31))),
        ("head", "neck", V((0, -0.41, 0.31)), V((0, -0.72, 0.24))),
        ("jaw", "head", V((0, -0.45, 0.245)), V((0, -0.64, 0.180))),
    ]
    for k, name in enumerate(TAIL_BONES):
        bones.append((name, TAIL_BONES[k - 1] if k else "hips", V((0, *TAIL[k])), V((0, *TAIL[k + 1]))))
    for sx, s in ((1, "l"), (-1, "r")):
        bones += [
            (f"ear_{s}", "head", V((sx * 0.055, -0.42, 0.365)), V((sx * 0.10, -0.40, 0.44))),
            (f"shoulder_{s}", "spine_02", V((sx * 0.05, -0.20, 0.35)), V((sx * 0.115, -0.22, 0.27))),
            (f"upperarm_{s}", f"shoulder_{s}", V((sx * 0.115, -0.22, 0.27)), V((sx * 0.135, -0.15, 0.165))),
            (f"forearm_{s}", f"upperarm_{s}", V((sx * 0.135, -0.15, 0.165)), V((sx * 0.13, -0.235, 0.05))),
            (f"frontpaw_{s}", f"forearm_{s}", V((sx * 0.13, -0.235, 0.05)), V((sx * 0.13, -0.33, 0.015))),
            (f"thigh_{s}", "hips", V((sx * 0.125, 0.26, 0.30)), V((sx * 0.165, 0.12, 0.19))),
            (f"shin_{s}", f"thigh_{s}", V((sx * 0.165, 0.12, 0.19)), V((sx * 0.16, 0.33, 0.07))),
            (f"hindfoot_{s}", f"shin_{s}", V((sx * 0.16, 0.33, 0.07)), V((sx * 0.17, 0.12, 0.02))),
        ]
    if KING:
        # Hver lille rotte har en knogle med led i gumpen, så den kan vride sig uden at slippe knuden.
        for k, (rot, origin, size, _) in enumerate(riders()):
            rump = origin + rot @ (Vector((0, 0.40, 0.30)) * size)
            bones.append((f"unge_{k + 1}", "hips", rump, rump + rot @ Vector((0, -0.3, 0))))
    return bones


# --- Kroppen som formel ----------------------------------------------------------------------

LEAN_RAT = dict(belly=0.94, hump=0.03, neck=1.0, spine=1.5)
FAT_RAT = dict(belly=1.28, hump=0.05, neck=1.35, spine=1.6)


def body_sdf(p, k):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    b = k["belly"]
    d = ellipsoid(q, (0, 0.21, 0.30), (0.165 * b, 0.23, 0.18))
    d = blend(d, ellipsoid(q, (0, -0.01, 0.265 - 0.02 * (b - 1)), (0.155 * b, 0.23, 0.145 * b)), 0.05)
    d = blend(d, ellipsoid(q, (0, -0.20, 0.285), (0.120 * b, 0.17, 0.135)), 0.05)
    d = blend(d, ellipsoid(q, (0, 0.03, 0.385 + k["hump"]), (0.085, 0.24, 0.085)), 0.05)
    d = blend(d, ellipsoid(q, (0, -0.17, 0.375 + k["hump"]), (0.085 * b, 0.11, 0.065)), 0.05)
    d = blend(d, capsule(q, (0, -0.28, 0.315), (0, -0.42, 0.30), 0.088 * k["neck"]), 0.04)
    # Lår og skuldre ligger som puder uden på kroppen.
    d = blend(d, ellipsoid(q, (0.122 * (0.5 + 0.5 * b), 0.185, 0.225), (0.080, 0.130, 0.130)), 0.022)
    d = blend(d, ellipsoid(q, (0.100 * (0.6 + 0.4 * b), -0.205, 0.255), (0.052, 0.080, 0.100)), 0.022)
    # Hovedet: fladt, kileformet kranie, pukler over øjnene, kindknogler og lang snude.
    d = blend(d, ellipsoid(q, (0, -0.455, 0.305), (0.074, 0.110, 0.066)), 0.03)
    d = blend(d, capsule(q, (0, -0.52, 0.283), (0, -0.635, 0.256), 0.047), 0.035)
    d = blend(d, ellipsoid(q, (0, -0.684, 0.250), (0.032, 0.034, 0.029)), 0.022)
    d = blend(d, ellipsoid(q, (0.023, -0.646, 0.232), (0.026, 0.044, 0.026)), 0.012)
    d = blend(d, capsule(q, (0.040, -0.50, 0.342), (0.048, -0.575, 0.318), 0.013), 0.016)
    d = blend(d, ellipsoid(q, (0.056, -0.500, 0.258), (0.034, 0.062, 0.042)), 0.018)
    d = carve(d, ellipsoid(q, (0.066, -0.553, 0.300), (0.020, 0.023, 0.017)), 0.008)
    d = carve(d, ellipsoid(q, (0.014, -0.719, 0.252), (0.006, 0.011, 0.007)), 0.003)
    # Rygraden presser sig op gennem huden, og ribbenene tegner sig på siderne.
    x, y, z = q[..., 0], q[..., 1], q[..., 2]
    back = np.exp(-(x / 0.020) ** 2) * (z > 0.30) * smoothstep(0.40, 0.30, y) * smoothstep(-0.36, -0.28, y)
    d = d - 0.007 * k["spine"] * back * (0.55 + 0.45 * np.cos(y * 2 * math.pi / 0.045))
    ribs = np.exp(-((z - 0.285) / 0.06) ** 2) * smoothstep(-0.15, -0.10, y) * smoothstep(0.09, 0.04, y) * smoothstep(0.06, 0.10, x)
    return d - 0.0035 * ribs * np.cos((y + 0.35 * z) * 2 * math.pi / 0.042) * (2 - b)


AXIS = [(0.455, 0.300), (0.30, 0.305), (0.10, 0.300), (-0.10, 0.295), (-0.28, 0.305), (-0.42, 0.300), (-0.54, 0.281), (-0.64, 0.254), (-0.720, 0.249)]
# Ringenes plads langs aksen (0 ved halen, 1 ved snuden): tættest omkring øjne og snude.
RINGS = np.concatenate([np.linspace(0.0, 0.60, 27, endpoint=False), np.linspace(0.60, 1.0, 28)])


def axis_at(t):
    """Punkt og retning på aksen; t regnes jævnt efter længden."""
    pts = np.array(AXIS)
    seg = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(pts, axis=0).T))])
    s = np.clip(np.asarray(t, float), 0, 1) * seg[-1]
    y, z = np.interp(s, seg, pts[:, 0]), np.interp(s, seg, pts[:, 1])
    return y, z


def body_points(t, u, k):
    """Punkter på kroppen: t langs aksen, u rundt (0 og 1 under bugen, 0,5 på ryggen)."""
    y, z = axis_at(t)
    y1, z1 = axis_at(t + 0.03)
    y0, z0 = axis_at(t - 0.03)
    n = np.hypot(y1 - y0, z1 - z0)
    ty, tz = (y1 - y0) / n, (z1 - z0) / n
    a = (u - 0.5) * 2 * math.pi
    # Opad i ringens plan er vinkelret på aksen.
    up = np.stack([np.zeros_like(ty), tz, -ty], -1)
    d = np.sin(a)[..., None] * np.array([1.0, 0, 0]) + np.cos(a)[..., None] * up
    c = np.stack([np.zeros_like(y), y, z], -1)
    r = np.full(t.shape, 0.40)
    for _ in range(90):
        r = np.maximum(r - 0.7 * body_sdf(c + d * r[..., None], k), 0.0005)
    return c + d * r[..., None]


def chain(p, nodes):
    """Vægte efter pladsen langs kroppen: nodes er (y, knogle) bagfra og frem."""
    if p.y >= nodes[0][0]:
        return {nodes[0][1]: 1.0}
    for (y0, b0), (y1, b1) in zip(nodes, nodes[1:]):
        if p.y >= y1:
            t = smooth01(y0, y1, p.y) if y0 < y1 else 1 - smooth01(y1, y0, p.y)
            return {b0: 1 - t, b1: t}
    return {nodes[-1][1]: 1.0}


SPINE = [(0.28, "hips"), (0.02, "spine_01"), (-0.17, "spine_02"), (-0.33, "neck"), (-0.45, "head")]


def body_weights(p):
    w = chain(p, SPINE)
    s = "l" if p.x > 0 else "r"
    for bone, (x, y, z), (rx, ry, rz), most in ((f"thigh_{s}", (0.17, 0.18, 0.19), (0.08, 0.13, 0.11), 0.8),
                                               (f"upperarm_{s}", (0.14, -0.20, 0.21), (0.05, 0.08, 0.09), 0.75)):
        k = most * math.exp(-(((abs(p.x) - x) / rx) ** 2 * (abs(p.x) < x) + ((p.y - y) / ry) ** 2 + (max(p.z - z, 0) / rz) ** 2))
        if k > 0.03:
            w = {b: v * (1 - k) for b, v in w.items()}
            w[bone] = k
    if p.y > 0.40:
        k = smooth01(0.40, 0.47, p.y) * 0.8
        w = {b: v * (1 - k) for b, v in w.items()}
        w["tail"] = k
    return w


class Parts:
    """Delene pr. farve; `at` flytter og vægter en hel rotte (de små på Rottekongens ryg)."""

    def __init__(self):
        self.b = {name: Builder() for name in ("Pels", "Hud", "Tand", "Klo", "Oejne", "Haar")}
        self.fur_normals = []
        self.xf, self.rigid = (lambda p: p), None

    def add(self, name, verts, faces, weights, uvs=None):
        if self.rigid:
            weights = self.rigid
        elif callable(weights):
            ws = [weights(v) for v in verts]
            base = iter(ws)
            weights = lambda _: next(base)  # noqa: E731
        self.b[name].add([self.xf(Vector(v)) for v in verts], faces, weights, uvs)


def tube(path, radii, sides, flat=1.0):
    """Rør med en ring pr. punkt; flat trykker det sammen på højden."""
    rows = []
    for i, p in enumerate(path):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        # Rammen føres med fra ring til ring, så røret ikke vrider sig i et led.
        u = u - d * u.dot(d) if i else Vector((1, 0, 0)) - d * d.x if abs(d.x) < 0.8 else d.cross(Vector((0, 0, 1)))
        u.normalize()
        w = u.cross(d).normalized()
        rows.append([p + (u * math.sin(2 * math.pi * j / sides) - w * math.cos(2 * math.pi * j / sides) * flat) * radii[i] for j in range(sides + 1)])
    return rows


def curve(points, n):
    """Blød kurve (Catmull-Rom) gennem punkterne, n stykker."""
    pts = [Vector(p) for p in points]
    pts = [pts[0] * 2 - pts[1]] + pts + [pts[-1] * 2 - pts[-2]]
    out = []
    for k in range(n + 1):
        f = k / n * (len(pts) - 3)
        i = min(int(f), len(pts) - 4)
        t = f - i
        a, b, c, d = pts[i:i + 4]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return out


def rat(parts, k, rings=None, around=36, tail=True, fine=True):
    """Hele rotten i hvilestilling."""
    rings = RINGS if rings is None else rings
    u = np.linspace(0, 1, around + 1)
    u = u + 0.018 * np.sin(4 * math.pi * u)           # lidt tættere på ryg og bug
    tt, uu = np.meshgrid(rings, u, indexing="ij")
    pts = body_points(tt, uu, k)
    for ring in (0, -1):
        pts[ring] = pts[ring].mean(0)
    rows = [[Vector(p) for p in row] for row in pts]
    v, f = grid(rows)
    parts.add("Pels", v, f, body_weights, [region_uv(R_BODY, a, b) for a, b in zip(tt.ravel(), uu.ravel())])

    if FASE >= 2:
        fur(parts, pts, k, (1100 if not KING else 800) if fine else 70, fine)
    # Underkæben: en smal skovl med sin egen knogle.
    jaw = curve([(0, -0.44, 0.240), (0, -0.52, 0.212), (0, -0.59, 0.188), (0, -0.645, 0.178)], 8 if fine else 4)
    n = len(jaw) - 1
    rows = tube(jaw, [0.040 * (1 - i / n) ** 0.6 + 0.018 - 0.014 * (i == n) for i in range(n + 1)], 12 if fine else 6, 0.62)
    v, f = grid(rows)
    parts.add("Pels", v, f, lambda p: {"jaw": 1.0}, grid_uvs(rows, R_JAW))

    # Gnavertænderne: to lange foroven og to endnu længere forneden.
    for sx in (-1, 1):
        for path, r, bone in (([(0.0090, -0.682, 0.232), (0.0085, -0.702, 0.196), (0.0065, -0.690, 0.152)], 0.0092, "head"),
                              ([(0.0070, -0.630, 0.180), (0.0065, -0.664, 0.188), (0.005, -0.674, 0.226)], 0.0072, "jaw")):
            path = [Vector((sx * x, y, z)) for x, y, z in path]
            v, f = spike(path, [r, r * 0.85], 5)
            parts.add("Tand", v, f, {bone: 1.0}, spike_uvs([0, 0], 5, R_TOOTH))
        eye(parts, sx, fine)
        ear(parts, sx, fine)
        legs(parts, sx, fine, k)
    if tail:
        pts = curve([(0, 0.40, 0.305)] + [(0, y, z) for y, z in TAIL], 30)
        r = [0.034 * (1 - i / 31) ** 0.8 + 0.003 for i in range(31)]
        tail_tube(parts, pts, r, 9, tail_weights)


def tail_weights(p):
    nodes = [(-(y0 + y1) / 2, b) for (y0, _), (y1, _), b in zip(TAIL, TAIL[1:], TAIL_BONES)]
    q = Vector((0, -p.y, 0))
    w = chain(q, [(y, b) for y, b in nodes])
    if p.y < 0.46:
        k = smooth01(0.46, 0.40, p.y) if False else 1 - smooth01(0.40, 0.46, p.y)
        w = {b: v * (1 - 0.5 * k) for b, v in w.items()}
        w["hips"] = w.get("hips", 0) + 0.5 * k
    return w


def tail_tube(parts, pts, r, sides, weights):
    rows = tube(pts, r, sides)
    v, f = grid(rows)
    parts.add("Hud", v, f, weights, grid_uvs(rows, R_TAIL, swap=True))


def eye(parts, sx, fine):
    c, r = Vector((sx * 0.059, -0.553, 0.3005)), 0.0155
    axis = Vector((sx * 0.85, -0.5, 0.15)).normalized()
    u, w = frame(axis)
    seg, rings = (10, 6) if fine else (6, 3)
    rows, uvs = [], []
    for j in range(rings + 1):
        th = math.pi * 0.62 * j / rings
        rows.append([c + (axis * math.cos(th) + (u * math.sin(2 * math.pi * i / seg) + w * math.cos(2 * math.pi * i / seg)) * math.sin(th)) * r for i in range(seg + 1)])
        uvs += [region_uv(R_EYE, 0.5 + 0.49 * j / rings * math.sin(2 * math.pi * i / seg), 0.5 + 0.49 * j / rings * math.cos(2 * math.pi * i / seg)) for i in range(seg + 1)]
    v, f = grid(rows)
    parts.add("Oejne", v, f, {"head": 1.0}, uvs)


def ear(parts, sx, fine):
    """Store, tynde, skålformede ører; det venstre er flænget."""
    n, m = (8, 7) if fine else (4, 4)
    base, up = Vector((sx * 0.050, -0.432, 0.350)), Vector((sx * 0.52, 0.20, 0.83)).normalized()
    side = Vector((sx * 0.80, -0.55, -0.16))
    side = (side - up * side.dot(up)).normalized()
    out = up.cross(side) * sx
    bone = "ear_l" if sx > 0 else "ear_r"
    for inner in ((0, 1) if fine else (0,)):
        rows = []
        for j in range(n + 1):
            t = j / n
            wide = 0.052 * math.sin(math.pi * min(1.0, 0.16 + 0.84 * t)) ** 0.55 if t < 1 else 0.004
            row = []
            for i in range(m + 1):
                s = -1 + 2 * i / m
                notch = 0.45 * (sx > 0 and t > 0.7 and abs(s - 0.35) < 0.3)
                p = base + up * (0.105 * t * (1 - notch * 0.55)) + side * s * wide
                row.append(p + out * (0.020 * s * s - 0.010 - 0.0025 * inner))
            rows.append(row)
        v, f = grid(rows)
        parts.add("Hud", v, f, {bone: 1.0}, grid_uvs(rows, R_EAR))


def limb_weights(points, bones, blend_r=0.05):
    """Vægte langs en knækket linje: ren knogle på stykkerne og blødt over leddene."""
    def w(p):
        d = []
        for (a, b), bone in zip(zip(points, points[1:]), bones):
            ab = b - a
            t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
            d.append(((a + ab * t - p).length, bone))
        best = min(x for x, _ in d)
        raw = {bone: max(0.0, 1 - (x - best) / blend_r) ** 2 for x, bone in d}
        total = sum(raw.values())
        return {b: v / total for b, v in raw.items()}
    return w


def legs(parts, sx, fine, k):
    s = "l" if sx > 0 else "r"
    V = lambda x, y, z: Vector((sx * x, y, z))  # noqa: E731
    sides, toe_sides = (10, 5) if fine else (5, 3)
    for front in (True, False):
        if front:
            pts = [V(0.108, -0.185, 0.225), V(0.130, -0.168, 0.155), V(0.132, -0.205, 0.095), V(0.13, -0.240, 0.045)]
            radii = [0.050, 0.039, 0.026, 0.019]
            joints, bones = [V(0.105, -0.22, 0.28), V(0.135, -0.15, 0.165), V(0.13, -0.235, 0.05), V(0.13, -0.33, 0.015)], [f"upperarm_{s}", f"forearm_{s}", f"frontpaw_{s}"]
            foot = [V(0.13, -0.232, 0.052), V(0.13, -0.262, 0.026), V(0.13, -0.290, 0.018)]
            wide, toes, length, spread = [0.021, 0.024, 0.021], 4, 0.062, 0.42
        else:
            pts = [V(0.145, 0.135, 0.190), V(0.158, 0.185, 0.145), V(0.163, 0.258, 0.103), V(0.162, 0.318, 0.068)]
            radii = [0.062, 0.050, 0.032, 0.021]
            joints, bones = [V(0.135, 0.26, 0.28), V(0.165, 0.12, 0.19), V(0.16, 0.33, 0.07), V(0.17, 0.12, 0.02)], [f"thigh_{s}", f"shin_{s}", f"hindfoot_{s}"]
            foot = [V(0.162, 0.322, 0.066), V(0.162, 0.326, 0.034), V(0.166, 0.240, 0.020), V(0.170, 0.175, 0.018)]
            wide, toes, length, spread = [0.023, 0.026, 0.024, 0.026], 5, 0.070, 0.34
        toes = toes if fine else 3
        w = limb_weights(joints, bones)
        n = 12 if fine else 4
        path = curve(pts, n)
        rr = [float(np.interp(i / n * (len(radii) - 1), range(len(radii)), radii)) for i in range(n + 1)]
        rows = tube(path, rr, sides)
        v, f = grid(rows)
        parts.add("Pels", v, f, w, grid_uvs(rows, R_LEG, swap=True))
        rows = tube(foot, wide, sides, 0.72)
        rows.insert(0, [pts[-2].lerp(pts[-1], 0.85)] * (sides + 1))
        rows.append([foot[-1] + V(0, -0.010, -0.004)] * (sides + 1))
        v, f = grid(rows)
        parts.add("Hud", v, f, {bones[2]: 1.0}, grid_uvs(rows, R_PAW, swap=True))
        for i in range(toes):
            a = spread * (2 * i / (toes - 1) - 1)
            d = V(math.sin(a), -math.cos(a), 0)
            start = foot[-1] + V((2 * i / (toes - 1) - 1) * wide[-1] * 0.8, 0.004 + 0.010 * abs(2 * i / (toes - 1) - 1), 0)
            ln = length * (1 - 0.22 * abs(2 * i / (toes - 1) - 1))
            path = [start, start + d * ln * 0.45 + V(0, 0, 0.010), start + d * ln + V(0, 0, -0.008)]
            rows = tube(path if fine else path[::2], [0.0085, 0.0080, 0.0062][::1 if fine else 2], toe_sides)
            v, f = grid(rows)
            parts.add("Hud", v, f, {bones[2]: 1.0}, grid_uvs(rows, R_PAW, swap=True))
            tip = path[-1]
            if not fine:
                continue
            v, f = spike([tip - d * 0.004, tip + d * 0.014 + V(0, 0, 0.003), tip + d * 0.032 + V(0, 0, -0.010)], [0.0058, 0.0042], 4)
            parts.add("Klo", v, f, {bones[2]: 1.0}, spike_uvs([0, 0], 4, R_CLAW))


def bald(p):
    """Hvor skaldet huden er i punkterne p (0-1): pletter på flankerne, flere hos kongen."""
    n = noise3(np.asarray(p, np.float32), 9, 3, 210.0) - 0.05 * smoothstep(-0.36, -0.44, np.asarray(p)[:, 1])
    return smoothstep(0.585 if KING else 0.60, 0.635 if KING else 0.655, n) * (np.asarray(p)[:, 2] > 0.13)


def fur(parts, pts, k, count, fine):
    """Tjavser af fedtet pels: små, bøjede strimler, der ligger bagud langs kroppen, tættest på ryg, nakke og kinder.
    De får kroppens normaler, så de skygges som pels og ikke som flader."""
    rnd = np.random.default_rng(23)
    n_t, n_u = pts.shape[0] - 1, pts.shape[1] - 1
    made, size = 0, 1.0 if fine else 1.9
    while made < count:
        i, j = int(rnd.integers(1, n_t - 1)), int(rnd.integers(0, n_u))
        a, b = rnd.random(2)
        p = (pts[i, j] * (1 - a) + pts[i + 1, j] * a) * (1 - b) + (pts[i, j + 1] * (1 - a) + pts[i + 1, j + 1] * a) * b
        along, around = pts[i, j] - pts[i + 1, j], pts[i, j + 1] - pts[i, j]
        nrm = np.cross(around, along)
        area = np.linalg.norm(nrm)
        # Store felter får flere tjavser, snuden ingen.
        if p[1] < -0.475 or rnd.random() > area * (600 if fine else 60) or bald(p[None])[0] > 0.3:
            continue
        nrm = Vector(nrm / area)
        if nrm.dot(Vector(p) - Vector((0, p[1], 0.29))) < 0:
            nrm = -nrm
        head = smooth01(-0.40, -0.55, p[1])
        flow = Vector((rnd.normal(0, 0.28), 1.0, -0.35 - 0.3 * (p[2] < 0.3)))
        flow = (flow - nrm * flow.dot(nrm)).normalized()
        side = flow.cross(nrm)
        mane = 1 + 0.5 * bump(p[1], -0.22, 0.14) * (p[2] > 0.36)
        length = size * mane * (1 - 0.62 * head) * float(rnd.uniform(0.060, 0.105))
        wide = size * (1 - 0.45 * head) * float(rnd.uniform(0.016, 0.028))
        lift = float(rnd.uniform(0.10, 0.38)) * (1 - 0.3 * head) * (1 - 0.65 * smooth01(0.75, 0.95, nrm.z))
        root = Vector(p) - nrm * 0.004
        rows = []
        for t in (0.0, 0.5, 1.0):
            c = root + flow * length * t + nrm * length * lift * (t - 0.55 * t * t)
            rows.append([c - side * wide * (1 - 0.25 * t), c + side * wide * (1 - 0.25 * t)])
        v, f = grid(rows)
        # Kun forsiden vises, så tjavser på den anden side af ryggen ikke står som sorte skygger.
        if (v[f[0][1]] - v[f[0][0]]).cross(v[f[0][2]] - v[f[0][0]]).dot(nrm) < 0:
            f = [tuple(reversed(q)) for q in f]
        base = Vector(p)
        ws = body_weights(base)
        parts.add("Haar", v, f, ws, grid_uvs(rows, column(F_TUFT, int(rnd.integers(0, 4)) + (4 if p[2] < 0.22 else 0), 8)))
        zero = parts.xf(base)
        parts.fur_normals += [tuple((parts.xf(base + nrm) - zero).normalized())] * len(v)
        made += 1
    if not fine:
        return
    for sx in (-1, 1):
        for turn, up in ((0.10, 0.12), (-0.40, -0.08)):
            root = Vector((sx * 0.036, -0.645, 0.236))
            out = Vector((sx * math.cos(turn), math.sin(turn) * -1, up)).normalized()
            rise = Vector((0, 0.35, 1)).normalized()
            rows = [[root + out * 0.19 * t + rise * (w * 0.060) + Vector((0, 0.05 * t * t, -0.045 * t * t)) for w in (-1, 1)] for t in (0, 0.25, 0.5, 0.75, 1)]
            v, f = grid(rows)
            for faces in (f, [tuple(reversed(q)) for q in f]):
                parts.add("Haar", v, faces, {"head": 1.0}, grid_uvs(rows, F_WHISKER, swap=True))
                parts.fur_normals += [(0.0, -0.5, 0.86)] * len(v)


# --- Rottekongen: knuden, de små rotter og kransen ----------------------------------------------------

KNOT = Vector((0.0, 0.20, 0.545))


_riders = []


def fat_tree():
    rows_t, rows_u = np.meshgrid(np.linspace(0, 1, 60), np.linspace(0, 1, 48), indexing="ij")
    v, f = grid([[Vector(p) for p in row] for row in body_points(rows_t, rows_u, FAT_RAT)])
    return BVHTree.FromPolygons(v, f)


def riders():
    """De fem små rotters plads på ryggen: (drejning, nulpunkt, størrelse, punkt på kroppen)."""
    if _riders:
        return _riders
    tree, size = fat_tree(), 0.46
    # (retning ud fra knuden i grader: 0 er mod hovedet, afstand, lidt drejning om egen akse)
    for yaw, dist, roll in ((8, 0.19, 0), (72, 0.17, 10), (-62, 0.18, -8), (138, 0.16, 12), (-140, 0.17, -10)):
        a = math.radians(yaw)
        out = Vector((math.sin(a), -math.cos(a), 0))
        # Rottens midte ligger ude ad strålen på overfladen; den klamrer sig til med bugen ned.
        probe = Vector((0, KNOT.y, 0.36)) + out * 0.9 * (dist + 0.11) + Vector((0, 0, 0.5 - 0.35 * abs(math.sin(a))))
        p, nrm = tree.find_nearest(probe)[:2]
        if nrm.dot(p - Vector((0, p.y, 0.30))) < 0:
            nrm = -nrm
        down = out + Vector((0, 0, -0.15))
        fwd = (down - nrm * down.dot(nrm)).normalized()
        left = fwd.cross(nrm).normalized()
        rot = Matrix((-left, -fwd, nrm)).transposed()
        if rot.determinant() < 0:
            rot = Matrix((left, -fwd, nrm)).transposed()
        rot = rot @ Matrix.Rotation(math.radians(roll), 3, "Y")
        _riders.append((rot, p - nrm * 0.050 - rot @ Vector((0, -0.05, 0)) * size, size, p))
    return _riders


def rat_king(parts):
    tree = fat_tree()
    ends = []
    small = np.concatenate([np.linspace(0, 0.60, 8, endpoint=False), np.linspace(0.60, 1.0, 10)])
    for k, (rot, origin, size, _) in enumerate(riders()):
        parts.xf = lambda q, rot=rot, origin=origin: origin + rot @ (q * size)
        parts.rigid = {f"unge_{k + 1}": 1.0}
        rat(parts, LEAN_RAT, small, 14, tail=False, fine=False)
        ends.append((origin + rot @ (Vector((0, 0.42, 0.30)) * size), rot @ Vector((0, 1, 0))))
    parts.xf, parts.rigid = (lambda p: p), None

    core = {"hips": 0.8, "spine_01": 0.2}
    for k, (end, back) in enumerate(ends):
        # Halen slår en bue op i knuden og ender i en løkke i den.
        a = k * 2.4
        loop = [KNOT + Vector((math.cos(a + i) * 0.052, math.sin(a + i) * 0.052, 0.024 * math.sin(2 * i + k))) for i in (0.0, 1.3, 2.6, 3.9, 5.2)]
        tip = KNOT + Vector((math.cos(a + 6.1) * 0.105, math.sin(a + 6.1) * 0.105, 0.035))
        pts = curve([end - back * 0.02, end + back * 0.045 + Vector((0, 0, 0.012)), *loop, tip], 22)
        tail_tube(parts, pts, [0.0170 * (1 - i / 24) + 0.005 for i in range(23)], 5, core)
    # Løse haler, som ikke længere sidder på nogen, hænger ned over gumpen.
    for k, (x, ln) in enumerate(((-0.10, 0.30), (0.02, 0.36), (0.12, 0.26))):
        pts = [KNOT + Vector((0, 0.02, 0.01))]
        for i in range(1, 7):
            t = i / 6
            probe = Vector((x * t + 0.02 * math.sin(i * 2 + k), KNOT.y + ln * t, 0.62 - 0.25 * t * t))
            hit = tree.find_nearest(probe)
            away = (hit[0] - Vector((0, min(hit[0].y, 0.30), 0.30))).normalized()
            pts.append(hit[0] + away * 0.012)
        pts = curve(pts, 14)
        tail_tube(parts, pts, [0.014 * (1 - i / 16) + 0.003 for i in range(15)], 6, lambda p: {"hips": 1.0})

    # Kransen om halsen: tre haler flettet rundt, med spidser der stritter.
    wreath = {"neck": 0.75, "spine_02": 0.25}
    for k in range(3):
        pts = []
        for i in range(26):
            a = 2 * math.pi * i / 25
            d = Vector((math.sin(a), 0.16 * math.cos(a), math.cos(a))).normalized()
            hit = tree.ray_cast(Vector((0, -0.325, 0.305)) + d * 0.6, -d)
            r = (0.6 - hit[3] if hit[0] else 0.12) + 0.012 + 0.011 * math.cos(5 * a + k * 2.094)
            pts.append(Vector((0, -0.325, 0.305)) + d * r + Vector((0, 0.020 * math.sin(5 * a + k * 2.094), 0)))
        tail_tube(parts, pts, [0.0125] * 26, 6, wreath)
        a = (0.9, 2.5, 4.4)[k]
        root = pts[int(a / (2 * math.pi) * 25)]
        out = (root - Vector((0, root.y, 0.305))).normalized()
        tip = curve([root, root + out * 0.04 + Vector((0, 0.02, 0)), root + out * 0.06 + Vector((0.02, -0.02, -0.05)), root + out * 0.05 + Vector((0.01, -0.04, -0.11))], 8)
        tail_tube(parts, tip, [0.010 * (1 - i / 9) + 0.002 for i in range(9)], 5, wreath)


# --- Maling ---------------------------------------------------------------------------------

UNDER, MID, TIP = ((0.085, 0.068, 0.056), (0.215, 0.175, 0.138), (0.42, 0.355, 0.275)) if not KING else ((0.075, 0.066, 0.062), (0.195, 0.175, 0.158), (0.46, 0.42, 0.365))
FLESH, FLESH_DARK, SCAB, GORE, SLIME = (0.47, 0.315, 0.265), (0.25, 0.14, 0.125), (0.17, 0.055, 0.04), (0.14, 0.016, 0.013), (0.155, 0.165, 0.075)


def lighten(color):
    """Løfter de mørke toner, så pelsen også kan ses i den mørke kælder."""
    return np.clip(color, 0, 1) ** 0.74


def strands(h, w, fy, fx, offset):
    """Strå langs x: giver (farve, højde). Fedtede totter samler sig i mørke kiler."""
    n = noise2(h, w, fy, fx, 3, offset)
    clump = noise2(h, w, fy * 0.16, fx * 0.55, 3, offset + 5)
    v = 0.55 * n + 0.45 * clump
    c = mix(UNDER, MID, smoothstep(0.34, 0.56, v))
    return mix(c, TIP, smoothstep(0.54, 0.74, v) * 0.75), n * 3 + clump * 5


def raw_skin(shape, p, offset=0.0):
    """Nøgen, snavset hud med skorper og røde sår. p er (N, 3)."""
    n, fine = noise3(p, 22, 4, 220.0 + offset), noise3(p, 110, 3, 224.0 + offset)
    c = mix(FLESH_DARK, FLESH, smoothstep(0.3, 0.7, 0.6 * n + 0.4 * fine))
    c = mix(c, (0.33, 0.095, 0.08), smoothstep(0.52, 0.66, noise3(p, 30, 3, 228.0 + offset)) * 0.8)
    crust = smoothstep(0.56, 0.64, noise3(p, 42, 4, 232.0 + offset))
    return mix(c, SCAB, crust * 0.9).reshape(*shape, 3), (fine * 1.5 + crust * 3).reshape(shape)


def paint_body_fur(k):
    x0, y0, w, h = R_BODY
    # Pladsen på kroppen regnes i et groft gitter og fyldes ud; det er nok til pletterne.
    gw, gh = w // 4, h // 4
    tt, uu = np.meshgrid(np.linspace(0, 1, gw), np.linspace(0, 1, gh))
    g = body_points(tt, uu, k)
    fx, fy = np.linspace(0, gw - 1, w), np.linspace(0, gh - 1, h)
    ix, iy = np.minimum(fx.astype(int), gw - 2), np.minimum(fy.astype(int), gh - 2)
    ax, ay = (fx - ix)[None, :, None], (fy - iy)[:, None, None]
    pos = ((g[iy][:, ix] * (1 - ax) + g[iy][:, ix + 1] * ax) * (1 - ay) + (g[iy + 1][:, ix] * (1 - ax) + g[iy + 1][:, ix + 1] * ax) * ay)
    p = pos.reshape(-1, 3).astype(np.float32)
    x, y, z = (p[:, i].reshape(h, w) for i in range(3))
    u = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    down = 1 - np.minimum(u, 1 - u) / 0.5                   # 1 under bugen, 0 på ryggen
    N = lambda f, o, off: noise3(p, f, o, off).reshape(h, w)  # noqa: E731

    col, hgt = strands(h, w, 150, 20, 240)
    col = mix(col, np.array(MID) * 1.45, smoothstep(0.62, 0.9, down) * 0.45)                     # lysere bug
    col = col * (1 - 0.35 * smoothstep(0.30, 0.02, down))[..., None]                              # mørk ryg
    # Hovedet har kort, tæt pels, lysere på snuden.
    snout = smoothstep(-0.56, -0.66, y)
    col = mix(col, (0.36, 0.28, 0.235), snout * 0.6)
    skin, skin_h = raw_skin((h, w), p)
    hole = np.maximum(bald(p).reshape(h, w), smoothstep(-0.690, -0.705, y))
    edge = np.clip(hole + 0.9 * (hgt / 8 - 0.5) * (hole > 0.02) * (hole < 0.98), 0, 1)
    col, hgt = mix(col, skin, smoothstep(0.25, 0.85, edge)), hgt * (1 - edge) + skin_h * edge
    # Næsen: fugtig og rød med mørke bor.
    nose = smoothstep(-0.694, -0.708, y) * (z > 0.235)
    col = mix(col, (0.50, 0.23, 0.21), nose * 0.8)
    bore = np.exp(-((np.abs(x) - 0.013) / 0.006) ** 2 - ((z - 0.252) / 0.007) ** 2) * (y < -0.69)
    col = mix(col, (0.03, 0.01, 0.01), np.clip(bore * 1.5, 0, 1))
    # Øjnene ligger i betændte, mørke huler, og tårerne har farvet pelsen.
    eye_d = np.sqrt(((np.abs(x) - 0.062) / 0.9) ** 2 + (y + 0.553) ** 2 + (z - 0.300) ** 2)
    col = mix(col, (0.055, 0.025, 0.022), smoothstep(0.046, 0.026, eye_d) * 0.85)
    col = mix(col, (0.42, 0.10, 0.08), smoothstep(0.026, 0.020, eye_d) * 0.85)
    streak = smoothstep(0.03, 0.01, np.abs(y + 0.575 + 0.25 * (0.30 - z))) * (z < 0.29) * (z > 0.22) * smoothstep(0.02, 0.035, np.abs(x))
    col = mix(col, (0.16, 0.05, 0.035), streak * 0.6)
    # Ganen: undersiden af snuden er mundens loft. Læberne er røde af blod.
    roof = smoothstep(0.80, 0.90, down) * smoothstep(-0.505, -0.53, y)
    col = mix(col, (0.22, 0.035, 0.035), roof * 0.95)
    lips = smoothstep(0.60, 0.80, down) * smoothstep(-0.53, -0.58, y) * smoothstep(0.42, 0.60, N(40, 3, 260.0) + 0.15 * down)
    col = mix(col, GORE, lips * 0.85)
    # Kloakken: grønbrunt slam op ad bug og flanker, vådt og mørkt nederst.
    mud = smoothstep(0.30, 0.14, z + 0.10 * (N(16, 3, 264.0) - 0.5)) * (y > -0.45)
    col = mix(col, SLIME, mud * 0.55)
    col = mix(col, (0.05, 0.045, 0.028), smoothstep(0.20, 0.12, z) * (y > -0.45) * 0.6)
    # Ar og bidsår på tværs af kroppen.
    cut = smoothstep(0.972, 0.992, 1 - np.abs(2 * N(7, 2, 270.0) - 1)) * smoothstep(0.5, 0.6, N(5, 2, 274.0)) * (y > -0.50)
    col = mix(col, (0.36, 0.07, 0.055), cut * 0.9)
    return col, hgt - cut * 6


def paint_main(k):
    color, height = np.full((ATLAS, ATLAS, 3), MID, np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    glow = np.zeros((ATLAS, ATLAS, 3), np.float32)

    def put(region, c, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, hgt

    def flat(w, h, sx=1.0, sy=1.0, off=0.0):
        ys, xs = np.mgrid[0:h, 0:w]
        return np.stack([xs.ravel() / w * sx + off, ys.ravel() / h * sy, np.full(h * w, 0.37)], -1).astype(np.float32)
    put(R_BODY, *paint_body_fur(k))

    # Benene: pels, der bliver tynd og slammet ned mod poten.
    _, _, w, h = R_LEG
    s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
    c, hgt = strands(h, w, 60, 9, 300)
    skin, skin_h = raw_skin((h, w), flat(w, h, 0.4, 0.3, 3.0))
    thin = smoothstep(0.62, 0.95, s + 0.3 * (noise2(h, w, 9, 9, 3, 305) - 0.5))
    c = mix(mix(c, SLIME, smoothstep(0.2, 0.9, s) * 0.45), skin * 0.75, thin)
    put(R_LEG, c, hgt * (1 - thin) + skin_h * thin)

    # Halen: ringe af skæl, snavs i rillerne, skorper og bidmærker, mørk mod spidsen.
    _, _, w, h = R_TAIL
    s, t = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1)), np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    ring = 0.5 + 0.5 * np.cos(2 * math.pi * (s * 64 + 0.10 * np.sin(t * 2 * math.pi * 3)))
    scale = ring * (0.7 + 0.3 * np.cos(2 * math.pi * (t * 12 + np.floor(s * 64) * 0.5)))
    skin, skin_h = raw_skin((h, w), flat(w, h, 1.1, 0.25, 5.0))
    c = mix(skin * 0.85, (0.12, 0.085, 0.07), (1 - smoothstep(0.1, 0.5, scale)) * 0.75)
    c = mix(c, (0.15, 0.11, 0.095), smoothstep(0.45, 1.0, s) * 0.55)
    put(R_TAIL, mix(c, SLIME * np.ones(3), smoothstep(0.5, 0.7, noise2(h, w, 4, 12, 3, 310)) * 0.5), scale * 5 + skin_h * 0.5)

    _, _, w, h = R_PAW
    s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
    skin, skin_h = raw_skin((h, w), flat(w, h, 0.3, 0.2, 7.0))
    crease = smoothstep(0.75, 0.95, 0.5 + 0.5 * np.cos(2 * math.pi * s * 9))
    c = mix(skin * 0.9, (0.075, 0.06, 0.042), np.clip(smoothstep(0.4, 0.65, noise2(h, w, 7, 7, 4, 315)) * 0.7 + crease * 0.35, 0, 1))
    put(R_PAW, c, skin_h - crease * 2)

    # Ørerne: tynd hinde med årer, rådden i kanten.
    _, _, w, h = R_EAR
    s, t = np.abs(np.linspace(-1, 1, w))[None, :] + np.zeros((h, 1)), np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    n = noise2(h, w, 6, 8, 4, 320)
    c = mix((0.50, 0.28, 0.25), (0.36, 0.19, 0.175), smoothstep(0.3, 0.7, n))
    c = mix(c, (0.22, 0.05, 0.06), smoothstep(0.90, 0.98, 1 - np.abs(2 * noise2(h, w, 4, 9, 3, 323) - 1)) * 0.8)
    c = mix(c, (0.085, 0.06, 0.05), smoothstep(0.70, 1.0, np.maximum(s, t) + 0.35 * (n - 0.5)) * 0.85)
    put(R_EAR, c * (0.45 + 0.55 * smoothstep(0.0, 0.35, t))[..., None], n * 3)

    # Underkæben: mundens bund øverst (s = 0 og 1), pels nedenunder.
    _, _, w, h = R_JAW
    s, t = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1)), np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    top = smoothstep(0.25, 0.36, np.abs(s - 0.5))
    c, hgt = strands(w, h, 60, 8, 330)
    c, hgt = mix(c.transpose(1, 0, 2), (0.33, 0.25, 0.205), 0.45), hgt.T
    gore = smoothstep(0.40, 0.56, noise2(h, w, 6, 6, 4, 333) + 0.25 * t * np.abs(s - 0.5) * 2)
    c = mix(mix(c, GORE, gore * 0.8), mix((0.11, 0.012, 0.014), (0.40, 0.12, 0.11), smoothstep(0.3, 0.7, noise2(h, w, 9, 9, 3, 336))), top)
    put(R_JAW, c, hgt)

    for region, root, tip, gore in ((R_TOOTH, (0.30, 0.13, 0.035), (0.74, 0.56, 0.22), 0.55), (R_CLAW, (0.17, 0.11, 0.08), (0.05, 0.042, 0.036), 0.3)):
        _, _, w, h = region
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        n = noise2(h, w, 3, 12, 3, 340)
        c = mix(root, tip, smoothstep(0.0, 0.6, t + 0.35 * (n - 0.5)))
        put(region, mix(c, GORE, smoothstep(0.5, 0.68, noise2(h, w, 6, 3, 3, 343)) * gore), n * 2)

    # Øjet: sort og blankt med en rød glød inderst, som et øje i lygteskær.
    x, y, w, h = R_EYE
    ys, xs = (np.mgrid[0:h, 0:w] + 0.5) / h * 2 - 1
    rr = np.hypot(xs, ys)
    put(R_EYE, mix((0.20, 0.012, 0.008), (0.012, 0.006, 0.006), smoothstep(0.15, 0.6, rr)), 0.0)
    glow[y:y + h, x:x + w] = mix((0.42, 0.026, 0.006), (0.0, 0.0, 0.0), smoothstep(0.05, 0.50, rr))
    return new_image(f"T_{MODEL}", lighten(color)), new_image(f"T_{MODEL}_N", normal_map(height, 0.5), noncolor=True), new_image(f"T_{MODEL}_E", glow)


def paint_fur_cards():
    rng = np.random.default_rng(31)
    color, alpha = np.full((ATLAS, ATLAS, 3), MID, np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    for k in range(8):
        x, y, w, h = column(F_TUFT, k, 8)
        t, s = np.linspace(0, 1, h)[:, None], (np.arange(w) + 0.5) / w
        a, shade_, = np.zeros((h, w), np.float32), np.zeros((h, w), np.float32)
        # Hver tot samler sine strå mod to-tre spidser, som vådt hår gør.
        tips = rng.uniform(0.2, 0.8, 3)
        for _ in range(46):
            root, tip, ln = rng.uniform(0.06, 0.94), rng.choice(tips) + rng.normal(0, 0.05), rng.uniform(0.55, 1.0)
            mid = root + (tip - root) * np.clip(t / ln, 0, 1) ** 1.4
            thick = 0.030 * np.clip(1 - t / ln, 0, 1) ** 0.6 + 0.004
            on = (np.abs(s[None, :] - mid) < thick) & (t < ln)
            tone = rng.random()
            shade_ = np.where(on, tone, shade_)
            a = np.maximum(a, on)
        c = mix(mix(UNDER, MID, smoothstep(0.0, 0.5, t) * np.ones((1, w))), TIP, shade_ * smoothstep(0.35, 1.0, t) * 0.7)
        c = c * (0.75 + 0.5 * shade_)[..., None]
        if k >= 4:
            c = mix(c, SLIME, 0.45 * np.ones((h, w)))
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w] = c, a
    x, y, w, h = F_WHISKER
    s = np.linspace(0, 1, w)
    for i in range(6):
        a0, a1, bend, ln = rng.uniform(0.40, 0.60), 0.05 + 0.16 * i + rng.uniform(0, 0.10), rng.uniform(-0.06, 0.06), rng.uniform(0.6, 1.0)
        line = a0 + (a1 - a0) * s + bend * np.sin(math.pi * s)
        ys = (np.arange(h)[:, None] + 0.5) / h
        on = (np.abs(ys - line[None, :]) < 0.0125 * (1 - 0.6 * s / ln)) & (s < ln)[None, :]
        alpha[y:y + h, x:x + w] = np.maximum(alpha[y:y + h, x:x + w], on)
    color[y:y + h, x:x + w] = (0.30, 0.26, 0.22)
    return new_image(f"T_{MODEL}_Pels", lighten(color), alpha)


def materials2(obs, k):
    solid = [ob for name, ob in obs.items() if name != "Haar"]
    color, normal, glow = paint_main(k)
    name = "Rottekonge" if KING else "Kloakrotte"
    main_m = painted_material(f"{name}_Krop", color, normal, glow, rough=0.62)
    fur_m = painted_material(f"{name}_Pels", paint_fur_cards(), rough=0.7, clip=True)
    fur_m.use_backface_culling = True
    shade(solid, None, 0.14, 0.30)
    multiply_shade(main_m)
    for ob in solid:
        ob.data.materials.clear()
        ob.data.materials.append(main_m)
    hair = obs["Haar"]
    hair.data.materials.clear()
    hair.data.materials.append(fur_m)


# --- Billeder --------------------------------------------------------------------------------

def render_views(prefix):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.world = scene.world or bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value, bg.inputs["Strength"].default_value = (0.10, 0.11, 0.13, 1), 0.8
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    scene.collection.objects.link(cam)
    scene.camera = cam
    rig = []
    for energy, color, turn, tilt in ((3.4, (1.0, 0.93, 0.82), 35, 50), (1.4, (0.75, 0.85, 1.0), -60, 65), (1.6, (0.8, 0.9, 1.0), 170, 55)):
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy, sun.data.color = energy, color
        scene.collection.objects.link(sun)
        rig.append((sun, math.radians(turn), math.radians(tilt)))
    views = (("side", -90, 10, (0, 0.36, 0.30), 2.35, (1200, 620)), ("front", -32, 14, (0, -0.02, 0.28), 1.45, (900, 620)),
             ("back", -205, 24, (0, 0.30, 0.28), 1.75, (900, 620)), ("head", -42, 8, (0, -0.50, 0.29), 0.62, (900, 620)), ("face", -5, 6, (0, -0.50, 0.29), 0.62, (900, 620)))
    for name, turn, tilt, look, width, size in views:
        a, e = math.radians(turn), math.radians(tilt)
        d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
        cam.location = Vector(look) + d * 5
        cam.rotation_euler = (math.pi / 2 - e, 0, a)
        cam.data.ortho_scale = width
        for sun, t, tl in rig:
            sun.rotation_euler = (tl, 0, a + t)
        scene.render.resolution_x, scene.render.resolution_y = size
        scene.render.filepath = f"{prefix}_{MODEL}_{name}.png"
        bpy.ops.render.render(write_still=True)


# --- Klip -----------------------------------------------------------------------------------

_bear_state = bear.apply_state


def place_leg(upper, lower, paw, fy, fz, flex):
    """Sætter poten (fy, fz) fra sin plads på gulvet og regner de to led ud derfra, så den ikke glider eller synker i."""
    a = arm()
    joint = lambda b: a.pose.bones[b].matrix.to_translation()  # noqa: E731
    rest = a.data.bones[paw].matrix_local
    target = rest.to_translation() + Vector((0, fy, fz))
    s, e, p = joint(upper), joint(lower), joint(paw)
    flat = lambda q: Vector((q.y, q.z))  # noqa: E731
    l1, l2 = (flat(e) - flat(s)).length, (flat(p) - flat(e)).length
    way = flat(target) - flat(s)
    dist = max(abs(l1 - l2) + 0.004, min(l1 + l2 - 0.002, way.length))
    # Albuen peger bagud og knæet frem, som i hvilestillingen.
    side = 1 if upper.startswith("upperarm") else -1
    bend = math.acos(max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    want = math.atan2(way.y, way.x) + side * bend
    have = math.atan2(e.z - s.z, e.y - s.y)
    bear.rot_about(upper, math.degrees(want - have), "X")
    e, p = joint(lower), joint(paw)
    want, have = math.atan2(target.z - e.z, target.y - e.y), math.atan2(p.z - e.z, p.y - e.y)
    bear.rot_about(lower, math.degrees(want - have), "X")
    a.pose.bones[paw].matrix = Matrix.Translation(joint(paw)) @ Matrix.Rotation(math.radians(flex), 4, "X") @ rest.to_3x3().to_4x4()
    bpy.context.view_layer.update()


def apply_state(st):
    """Bjørnens positur for kroppen; benene sættes på gulvet (eller drejes om kroppens tværakse, når st["limp"]).
    Dertil halens led (sving og løft pr. led) og rotterne på ryggen."""
    _bear_state({**st, **{key: (0.0, 0.0, 0.0, 0.0) for key, *_ in bear.LEGS}})
    rot = bear.rot_about
    hips = arm().pose.bones["hips"]
    across = (hips.matrix @ hips.bone.matrix_local.inverted()).to_3x3() @ Vector((1, 0, 0))
    for key, upper, lower, paw in bear.LEGS:
        one, two, flex, _ = st[key]
        if st["limp"]:
            for bone, deg in ((upper, one), (lower, two), (paw, flex)):
                rot(bone, deg, across)
        else:
            place_leg(upper, lower, paw, one, two, flex)
    for k, name in enumerate(TAIL_BONES):
        rot(name, st["wave"] * math.sin(st["phase"] - 0.75 * k) * (0.5 + 0.18 * k) + st["curl"], "Z")
        if k:
            rot(name, st["lift"], "X")
    if KING:
        for k, (rm, *_) in enumerate(riders()):
            a = st["phase"] * (1 + k % 2) + k * 1.9
            name = f"unge_{k + 1}"
            rot(name, st["squirm"] * math.sin(a), arm().pose.bones[name].matrix.to_3x3() @ Vector((0, 0, 1)))
            rot(name, st["cling"] * (0.6 + 0.4 * math.sin(a + 1)), arm().pose.bones[name].matrix.to_3x3() @ Vector((1, 0, 0)))


def state(**values):
    s = bear.default_state()
    s.update(wave=0.0, phase=0.0, curl=0.0, lift=0.0, squirm=0.0, cling=0.0, limp=False)
    s.update(values)
    return s


HEAVY = 0.6 if KING else 1.0     # Rottekongen er tung og bevæger sig mindre


def stride(p, reach, stance, lift, flex):
    """Potens vej i et skridt, fase p 0-1: hen ad gulvet fra forrest til bagerst, og så i en bue frem igen."""
    p %= 1.0
    if p < stance:
        return (-reach + 2 * reach * p / stance, 0.0, 0.0, 0.0)
    u = (p - stance) / (1 - stance)
    return (reach - 2 * reach * bear.smooth(u), lift * math.sin(math.pi * u), flex * math.sin(math.pi * u), 0.0)


def clip_idle(t):
    """Snuser: hovedet vipper hurtigt, stopper og lytter, mens halen fejer langsomt."""
    w = 2 * math.pi * t
    sniff = max(0.0, math.sin(w)) ** 0.5
    return state(dz=0.003 * math.sin(3 * w), bend=1.5 * math.sin(3 * w), neck=-8 * sniff + 3, head_yaw=16 * math.sin(w) * HEAVY,
                 head_pitch=-4 * sniff + 2.5 * math.sin(12 * w) * sniff, jaw=-3 + 3 * max(0.0, math.sin(6 * w)), ears=8 * math.sin(5 * w) * (math.sin(w) < -0.4),
                 wave=8, phase=w, squirm=7, cling=3 * math.sin(2 * w))


def clip_walk(t):
    """Pilende trav: benene i diagonale par, kroppen vrider sig, og halen følger efter."""
    w = 2 * math.pi * t
    s = state(dz=0.006 * math.sin(2 * w), side=5 * math.sin(w) * HEAVY, roll=2.5 * math.sin(w) * (1 if KING else 0.4), head_yaw=-5 * math.sin(w) * HEAVY,
              neck=2 * math.sin(2 * w), wave=10, phase=w, squirm=5, cling=2)
    for key, ph in (("hindleg_l", 0.0), ("frontleg_r", 0.06), ("hindleg_r", 0.5), ("frontleg_l", 0.56)):
        front = key.startswith("front")
        s[key] = stride(t - ph, 0.075 if front else 0.085, 0.58, 0.045, 25 if front else 8)
    return s


def clip_run(t):
    """Galop i spring; ryggen krummes og strækkes. Kongen vralter i hurtigt trav."""
    w = 2 * math.pi * t
    if KING:
        s = clip_walk(t)
        s.update(dz=0.014 * math.sin(2 * w), pitch=2.5 * math.sin(2 * w), jaw=8, ears=-12, neck=-4, squirm=9, cling=6)
        return s
    s = state(dz=0.022 * math.sin(w) + 0.012, pitch=7 * math.sin(w + 0.6), bend=-8 * math.sin(w), neck=-4 + 5 * math.sin(w + 1.2), head_pitch=-3 * math.sin(w + 1.0),
              jaw=5, ears=-16, tail=6 + 4 * math.sin(w), lift=1.5 + 1.5 * math.sin(w - 0.8), wave=4, phase=w)
    for key, ph in (("frontleg_l", 0.0), ("frontleg_r", 0.10), ("hindleg_l", 0.5), ("hindleg_r", 0.58)):
        front = key.startswith("front")
        s[key] = stride(t - ph, 0.12 if front else 0.13, 0.42, 0.060, 30 if front else 10)
    return s


def clip_attack(t):
    """Trækker sig sammen, kaster sig frem med åbent gab og hugger tænderne i."""
    up, down = bear.smooth, lambda a, b: 1 - bear.smooth((t - a) / b)
    crouch = up(t / 0.25) * down(0.28, 0.14)
    leap = up((t - 0.28) / 0.14) * down(0.52, 0.40)
    bite = up((t - 0.44) / 0.07) * down(0.62, 0.25)
    pitch = 5 * crouch - 20 * leap * HEAVY + 10 * bite
    s = state(pitch=pitch, dy=0.07 * crouch - 0.15 * leap * HEAVY, dz=-0.020 * crouch + 0.020 * leap, neck=-12 * leap + 16 * bite, head_pitch=-10 * leap + 14 * bite,
              head_yaw=10 * bite * math.sin(t * 40), jaw=34 * up((t - 0.22) / 0.14) * (1 - up((t - 0.46) / 0.05)), ears=-25 * up(t / 0.15) * down(0.8, 0.2),
              tail=-pitch * 0.8, wave=9 * math.sin(math.pi * t), phase=8 * t, squirm=12 * math.sin(math.pi * t), cling=10 * leap)
    reach = leap * (1 - bite)
    for side in "lr":
        s[f"frontleg_{side}"] = ((-0.24 * reach - 0.10 * leap) * HEAVY, 0.13 * reach * HEAVY, 10 * reach, 0.0)
    return s


def clip_hit(t):
    k = math.sin(math.pi * t) ** 0.8
    s = state(pitch=-5 * k * HEAVY, dy=0.05 * k * HEAVY, dz=-0.012 * k, neck=-10 * k, head_pitch=-14 * k, head_yaw=18 * k, jaw=24 * k, ears=-25 * k, side=-7 * k * HEAVY,
              tail=5 * k, wave=14 * k, phase=5 * t, squirm=14 * k, cling=12 * k)
    s["frontleg_l"] = (0.02 * k, 0.035 * k * HEAVY, 20 * k, 0.0)
    return s


def clip_death(t):
    """Kloakrotten ruller om på siden med benene stive og halen krøllet. Kongen synker sammen under byrden."""
    up = bear.smooth
    buckle, tip = up(t / 0.35), up((t - 0.25) / 0.40)
    twitch = math.sin(t * 60) * max(0.0, 1 - abs(t - 0.78) / 0.14)
    if KING:
        s = state(dz=-0.058 * up((t - 0.1) / 0.45), roll=15 * tip, neck=14 * tip, head_pitch=4 * tip, head_yaw=22 * tip, jaw=16 * tip, ears=-20 * buckle, curl=7 * tip,
                  wave=10 * math.sin(math.pi * t), phase=6 * t, squirm=16 * math.sin(math.pi * t) + 5 * twitch, cling=7 * tip)
        for side in "lr":
            s[f"frontleg_{side}"] = (-0.07 * tip, 0.004 * tip, 0.0, 0.0)
            s[f"hindleg_{side}"] = (0.05 * tip, 0.004 * tip, 0.0, 0.0)
        return s
    # Først synker den ned med poterne på gulvet; i rullet slipper de og stritter.
    s = state(dz=-0.030 * buckle * (1 - tip), pitch=6 * buckle * (1 - tip), roll=84 * tip, roll_pivot_x=0.15, neck=4 * tip, head_pitch=3 * twitch, jaw=22 * up((t - 0.5) / 0.2),
              ears=-15 * buckle, tail=-9 * tip, lift=1.6 * tip, curl=13 * tip, wave=12 * math.sin(math.pi * t), phase=7 * t, limp=tip > 0)
    if tip > 0:
        for key, *_ in bear.LEGS:
            front, left = key.startswith("front"), key.endswith("_l")
            s[key] = (((-18 if front else 12) + (8 if left else -10)) * tip + 6 * twitch, (16 if front else 10) * tip, (25 if front else 15) * tip, 0.0)
    return s


CLIPS = (
    ("Idle", 72, clip_idle, True), ("Walk", 22 if KING else 14, clip_walk, True), ("Run", 14 if KING else 10, clip_run, True),
    ("Attack", 26 if KING else 20, clip_attack, False), ("Hit", 9, clip_hit, False), ("Death", 34 if KING else 28, clip_death, False),
)


def clip_sheet(prefix):
    """Fire billeder fra hvert klip, set skråt fra siden, i ét ark; melder også det laveste punkt."""
    scene = bpy.context.scene
    cam = scene.camera
    a, e = math.radians(-68), math.radians(10)
    cam.location = Vector((0, 0.30, 0.28)) + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * 5
    cam.rotation_euler = (math.pi / 2 - e, 0, a)
    cam.data.ortho_scale = 2.4
    scene.render.resolution_x, scene.render.resolution_y = 520, 270
    for name, n, _, loop in CLIPS:
        arm().animation_data.action = bpy.data.actions[name]
        for k, t in enumerate((0.0, 0.25, 0.5, 0.75) if loop else (0.2, 0.45, 0.7, 1.0)):
            scene.frame_set(1 + round(t * (n - 1)))
            low = []
            dg = bpy.context.evaluated_depsgraph_get()
            for o in [o for o in bpy.data.objects if o.type == "MESH"]:
                ev = o.evaluated_get(dg)
                co = np.empty(len(ev.data.vertices) * 3, np.float32)
                ev.data.vertices.foreach_get("co", co)
                low.append(co[2::3].min())
            log(f"{name} {t}: laveste punkt {min(low):.3f}")
            scene.render.filepath = f"{prefix}_{MODEL}_{name}_{k}.png"
            bpy.ops.render.render(write_still=True)


# --- Hovedprogram ----------------------------------------------------------------------------

def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bear.skeleton_spec = skeleton_spec
    bear.build_armature()
    parts = Parts()
    rat(parts, FAT_RAT if KING else LEAN_RAT)
    if KING:
        rat_king(parts)
    mats = {
        "Pels": flat_material("Rotte_Pels", (0.15, 0.12, 0.095), rough=0.9), "Hud": flat_material("Rotte_Hud", (0.46, 0.25, 0.21), rough=0.55),
        "Tand": flat_material("Rotte_Tand", (0.72, 0.42, 0.12), rough=0.4), "Klo": flat_material("Rotte_Klo", (0.16, 0.12, 0.09), rough=0.4),
        "Oejne": flat_material("Rotte_Oejne", (0.75, 0.05, 0.02), rough=0.1, glow=1.5), "Haar": flat_material("Rotte_Haar", (0.2, 0.17, 0.13)),
    }
    obs = {name: b.build(name, mats[name], recalc=name != "Haar", close=name != "Haar") for name, b in parts.b.items() if b.verts}
    if FASE >= 2:
        obs["Haar"].data.normals_split_custom_set_from_vertices(parts.fur_normals)
        materials2(obs, FAT_RAT if KING else LEAN_RAT)
    if FASE >= 3:
        bear.apply_state, bear.CLIPS = apply_state, CLIPS
        bear.animate()
    finish("20.000" if KING else "15.000", None, views=render_views)
    if "--export" in ARGV:
        bear.export_glb(MODEL, 2)
    if arg("--klipbilleder"):
        if not RENDER:
            render_views(arg("--klipbilleder"))
        clip_sheet(arg("--klipbilleder"))


if __name__ == "__main__":
    main()

"""Bygger orkerne (kriger, spejder og shaman) ud fra grundfilens Superhero-krop.

Kør fra repoets rod, én model ad gangen:
    blender -b -P packages/client/scripts/blender/build_orcs.py -- --model orc_warrior      (orc_scout, orc_shaman)
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/orc_warrior.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--" (se monster_kit.py): --render F, --pose skridt|slag, --no-save

De tre deler hoved (formlen `head_sdf` med hver sine mål), hud og udstyrets atlas, men har egen krop og eget grej:
  - krigeren er bred med jernskulder, plader om hofterne, støvler, hårtop og rød krigsmaling;
  - spejderen er senet med hanekam, pilekogger, pelskrave, viklede arme og ben og et sort bånd over øjnene;
  - shamanen er gammel og ludende med hjortekranie og gevir på hovedet, pelskappe, fjer, amuletter og hvid maling.
Våbnene sættes på i spillet. Skelettet og kroppens vægte røres ikke. Orkernes egne bevægelser laves af
scripts/orc-animations.ts.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monster_kit import *  # noqa: E402,F403

MODEL = arg("--model", "orc_warrior")
WARRIOR, SCOUT, SHAMAN = (MODEL == m for m in ("orc_warrior", "orc_scout", "orc_shaman"))
SEED = {"orc_warrior": 3, "orc_scout": 5, "orc_shaman": 8}[MODEL]
RND = random.Random(SEED)
TAG = {"orc_warrior": "OrkKriger", "orc_scout": "OrkSpejder", "orc_shaman": "OrkShaman"}[MODEL]

# Teksturfelter (x, y, bredde, højde) på 1024 px: kroppen har sit eget atlas, K_ er hoved og ben, T_ er udstyr.
H_BODY = (0, 0, 1024, 1024)
K_HEAD, K_BONE, K_TOOTH = (0, 0, 640, 640), (640, 0, 256, 512), (896, 0, 128, 256)
K_CLAW, K_SKULL, K_EAR = (896, 256, 128, 256), (0, 640, 384, 384), (384, 640, 256, 384)
K_LID = (768, 512, 128, 128)
K_EYE, K_BEAST, K_HORN = (640, 512, 128, 128), (640, 640, 256, 384), (896, 512, 128, 512)
T_LEATHER, T_ROPE, T_FEATHER = (0, 0, 384, 256), (384, 0, 64, 256), (448, 0, 192, 256)
T_STRAP, T_BELT, T_PANEL = (0, 256, 512, 64), (0, 320, 512, 96), (0, 416, 256, 320)
T_CLOTH, T_FUR, T_HAIR = (256, 416, 384, 416), (640, 0, 384, 416), (640, 416, 256, 416)
T_IRON, T_WRAP, T_WOOD = (0, 736, 256, 288), (256, 832, 384, 192), (896, 416, 128, 416)
T_COMB = (960, 832, 64, 192)
T_BRAID, T_BRASS = (640, 832, 128, 192), (768, 832, 192, 192)

# --- Kroppene ------------------------------------------------------------------------------

SHAPES = {
    "orc_warrior": {
        "thick": {
            "pelvis": (1.16, 1.2), "spine_01": (1.26, 1.34), "spine_02": (1.32, 1.36), "spine_03": (1.34, 1.36),
            "neck_01": (1.75, 1.6), "clavicle": (1.36, 1.4), "upperarm": (1.58, 1.58), "lowerarm": (1.62, 1.62),
            "hand": (1.36, 1.36), "finger": (1.42, 1.42), "thigh": (1.32, 1.32), "calf": (1.34, 1.34),
            "foot": (1.25, 1.2), "ball": (1.25, 1.2)},
        "lean": 0.075, "drop": 0.035, "belly": 0.035, "trap": 0.05, "hump": 0.045, "head": 1.20},
    "orc_scout": {
        "thick": {
            "pelvis": (0.98, 1.0), "spine_01": (0.94, 0.98), "spine_02": (1.0, 1.02), "spine_03": (1.08, 1.08),
            "neck_01": (1.25, 1.2), "clavicle": (1.1, 1.1), "upperarm": (1.12, 1.12), "lowerarm": (1.26, 1.26),
            "hand": (1.22, 1.22), "finger": (1.22, 1.22), "thigh": (1.02, 1.02), "calf": (1.05, 1.05),
            "foot": (1.15, 1.1), "ball": (1.2, 1.1)},
        "lean": 0.085, "drop": 0.03, "belly": 0.0, "trap": 0.02, "hump": 0.03, "head": 1.08},
    "orc_shaman": {
        "thick": {
            "pelvis": (1.02, 1.05), "spine_01": (1.02, 1.12), "spine_02": (1.0, 1.05), "spine_03": (1.06, 1.08),
            "neck_01": (1.2, 1.15), "clavicle": (1.0, 1.0), "upperarm": (0.96, 0.96), "lowerarm": (1.12, 1.12),
            "hand": (1.24, 1.24), "finger": (1.16, 1.16), "thigh": (0.95, 0.95), "calf": (1.0, 1.0),
            "foot": (1.15, 1.1), "ball": (1.2, 1.1)},
        "lean": 0.15, "drop": 0.075, "belly": 0.075, "trap": 0.02, "hump": 0.085, "head": 1.12},
}
SHAPE = SHAPES[MODEL]


def thick(p, bone):
    part = bone.split("_")[0]
    k = SHAPE["thick"].get(bone) or SHAPE["thick"].get("finger" if part in FINGERS else part)
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    s = max(0.0, min(1.0, (p - h).dot(d) / max(d.length_squared, 1e-9)))
    axis = h + d * s
    r = p - axis
    if bone.startswith(("pelvis", "spine", "neck")):
        return axis + Vector((r.x * k[0], r.y * k[1], r.z))
    if part in ("foot", "ball"):
        # Fødderne bliver bredere og højere, men sålen bliver på gulvet.
        return Vector((axis.x + r.x * k[0], p.y - 0.02 * smooth01(0.0, -0.15, p.y), p.z * (k[1] if p.z > 0 else 1)))
    u = d.normalized()
    along = u * r.dot(u)
    return axis + along + (r - along) * k[0]


def posture(p):
    lean = smooth01(1.0, 1.7, p.z)
    return Vector((0, -SHAPE["lean"] * lean, -SHAPE["drop"] * lean))


def warp(p, ws):
    """Et punkt på grundkroppen med vægtene ws -> samme punkt på orken."""
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        q += thick(p, bone) * (w / total)
    ax = abs(p.x)
    torso = sum(w for b, w in ws.items() if b.startswith(("pelvis", "spine"))) / total
    front = smooth01(0.02, -0.08, p.y) * torso
    q.y -= SHAPE["belly"] * bump(p.z, 1.10, 0.11) * front * smooth01(0.26, 0.05, ax)
    hump = bump(p.z, 1.45, 0.10) * smooth01(-0.02, 0.08, p.y) * smooth01(0.28, 0.08, ax)
    q += posture(p) + Vector((0, SHAPE["hump"] * hump, 0.6 * SHAPE["hump"] * hump))
    # Nakkemusklerne går i ét med skuldrene.
    q.z += SHAPE["trap"] * bump(ax, 0.105, 0.06) * bump(p.z, 1.52, 0.07)
    return q


def shape_body(body):
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    for v, w in zip(body.data.vertices, weights_of(body)):
        v.co = inv @ warp(mw @ v.co, w)
    body.data.update()
    relax(body, lambda p: smooth01(0.86, 0.95, p.z) * smooth01(1.62, 1.54, p.z) * smooth01(0.36, 0.26, abs(p.x)), 3)


def drop_faces(body, gone):
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(gone(v) for v in f.verts)], context="FACES")
    bm.to_mesh(body.data)
    bm.free()


# --- Hovedet: fælles formel, egne mål --------------------------------------------------------

FACE = {
    "orc_warrior": {"jaw": 1.10, "brow": 1.15, "nose": 1.05, "cheek": 1.0, "neck": 0.066, "tusk": 0.056, "eye": 0.0128},
    "orc_scout": {"jaw": 0.90, "brow": 0.95, "nose": 0.92, "cheek": 1.12, "neck": 0.050, "tusk": 0.036, "eye": 0.0132},
    "orc_shaman": {"jaw": 0.96, "brow": 1.05, "nose": 1.22, "cheek": 1.22, "neck": 0.050, "tusk": 0.066, "eye": 0.0136},
}[MODEL]
EYE = (0.0325, -0.0670, -0.0125)


def socket_sdf(q):
    return ellipsoid(q, (0.0325, -0.098, -0.0125), (0.0155, 0.030, 0.0100))


def mouth_sdf(q):
    """Den smalle spalte mellem læberne; mundvigene trækker nedad."""
    z = -0.0835 - 2.2 * q[..., 0] ** 2 * 3
    return np.hypot(np.maximum(np.abs(q[..., 0]) - 0.040, 0), np.hypot((z - q[..., 2]) * 1.0, np.maximum(q[..., 1] + 0.094, 0))) - 0.0032


def head_sdf(p):
    f = FACE
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, 0.024, 0.022), (0.072, 0.094, 0.070))
    d = blend(d, capsule(q, (0, 0.036, -0.03), (0, 0.070, -0.19), f["neck"]), 0.04)
    d = blend(d, ellipsoid(q, (0, -0.066, -0.064), (0.042, 0.040, 0.036)), 0.030)                          # snudeparti
    b = f["brow"]
    d = blend(d, capsule(q, (0.004, -0.0885, 0.0085), (0.056, -0.066, 0.0165), 0.0145 * b), 0.014)         # pandevulst
    c = f["cheek"]
    d = blend(d, capsule(q, (0.045, -0.072, -0.037), (0.074, -0.008, -0.026), 0.0125 * c), 0.013)          # kindben
    d = blend(d, capsule(q, (0.0555, -0.0635, 0.012), (0.0565, -0.0600, -0.030), 0.0100), 0.010)              # øjenhulens yderkant
    j = f["jaw"]
    jaw = capsule(q, (0.062, 0.002, -0.050), (0.063 * j, -0.022, -0.112), 0.021 * j)
    jaw = blend(jaw, capsule(q, (0.063 * j, -0.022, -0.112), (0.030, -0.080, -0.124), 0.020 * j), 0.018)
    jaw = blend(jaw, ellipsoid(q, (0, -0.092, -0.121), (0.038 * j, 0.024, 0.024 * j)), 0.020)
    d = blend(d, jaw, 0.022)
    d = blend(d, capsule(q, (0, -0.103, -0.0745), (0.034, -0.083, -0.0795), 0.0085), 0.010)                # overlæbe
    d = blend(d, capsule(q, (0, -0.1125, -0.0945), (0.036, -0.088, -0.0985), 0.0095), 0.009)               # underbid
    n = f["nose"]
    d = blend(d, capsule(q, (0, -0.088, 0.000), (0, -0.106 * (0.5 + n / 2), -0.034), 0.0105 * n), 0.012)
    d = blend(d, ellipsoid(q, (0, -0.1075 * (0.5 + n / 2), -0.0405), (0.0145 * n, 0.0140, 0.0110 * n)), 0.010)
    d = blend(d, ellipsoid(q, (0.0165 * n, -0.0975, -0.0435), (0.0100 * n, 0.0125, 0.0095)), 0.006)        # næsefløje
    d = carve(d, ellipsoid(q, (0.0085 * n, -0.112, -0.0530), (0.0050, 0.012, 0.0045)), 0.003)
    d = carve(d, socket_sdf(q), 0.006)
    d = carve(d, mouth_sdf(q), 0.004)
    d = carve(d, ellipsoid(q, (0.082, -0.048, 0.016), (0.016, 0.030, 0.026)), 0.014)                       # tinding
    # Fure fra næsefløjen ned om munden.
    d = d + 0.0030 * np.exp(-((q[..., 0] - 0.030 - 0.35 * np.maximum(-0.045 - q[..., 2], 0)) / 0.0045) ** 2) * np.exp(-((q[..., 2] + 0.062) / 0.018) ** 2) * (q[..., 1] < -0.03)
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    return d - 0.0020 * np.sin(z * 380 + 3 * np.sin(x * 55)) * np.exp(-((z - 0.044) / 0.016) ** 2) * (y < -0.02)


def head_place():
    """Fra hovedets egne mål til figuren."""
    c = warp(Vector((0, 0.005, 1.712)), HEAD)
    turn = Matrix.Rotation(math.radians({"orc_warrior": 4, "orc_scout": 2, "orc_shaman": 3}[MODEL]), 3, "X")
    return lambda q: c + turn @ (Vector(q) * SHAPE["head"])


def head(mat, near, place):
    az = (0, 4, 8, 12, 16, 20, 25, 30, 35, 41, 48, 56, 67, 80, 98, 122, 150, 180)
    pol = (0, 20, 38, 52, 61, 67, 72, 77, 82, 86, 90, 95, 100, 105, 110, 113, 116, 119, 122, 126, 131, 137, 145, 156, 168, 180)
    v, f, uv = head_template(az, pol, lambda s, t: star_points(s, t, head_sdf), K_HEAD)
    n = 2 * len(az) - 1
    for ring in (range(n), range(len(v) - n, len(v))):
        mid = sum((v[i] for i in ring), Vector()) / n
        for i in ring:
            v[i] = mid
    b = Builder()
    low = place((0, 0.05, -0.10)).z

    def w(p):
        t = smooth01(low + 0.02, low - 0.06, p.z) * smooth01(place((0, -0.05, 0)).y, place((0, 0.0, 0)).y, p.y)
        out = {k: x * t for k, x in near(p).items()}
        out["Head"] = out.get("Head", 0) + 1 - t
        return out
    b.add([place(q) for q in v], f, w, uv)
    return b.build("Hoved", mat, close=True)


def sphere(b, c, r, ws, region, seg=8, rings=6, axis=Vector((0, -1, 0))):
    u, w = frame(axis)
    rows, uvs = [], []
    for j in range(rings + 1):
        th = math.pi * j / rings
        rows.append([c + (axis * math.cos(th) + (u * math.sin(2 * math.pi * (i % seg) / seg) + w * math.cos(2 * math.pi * (i % seg) / seg)) * math.sin(th)) * r
                     for i in range(seg + 1)])
        uvs += [region_uv(region, 0.5 + 0.5 * th / math.pi * math.sin(2 * math.pi * i / seg), 0.5 + 0.5 * th / math.pi * math.cos(2 * math.pi * i / seg))
                for i in range(seg + 1)]
    v, f = grid(rows)
    b.add(v, f, ws, uvs)


def eyes(mat, place):
    b = Builder()
    for sx in (-1, 1):
        c, r = Vector((EYE[0] * sx, EYE[1], EYE[2])), FACE["eye"]
        sphere(b, place(c), r * SHAPE["head"], HEAD, K_EYE, 10, 7)
        # Tunge øjenlåg: det øverste falder skråt ind mod næsen, så blikket bliver vredt.
        for upper in (True, False):
            rows = []
            for i in range(4):
                row = []
                for j in range(9):
                    az = math.radians(-100 + 25 * j)
                    inner = -math.sin(az) * sx                # 1 inde ved næsen
                    edge = math.radians(17 - 13 * inner) if upper else math.radians(-31 - 4 * inner)
                    el = edge + ((math.pi / 2 if upper else -math.pi / 2) - edge) * (i / 3) * 0.92
                    k = r * (1.17 if i else 1.06)
                    row.append(place(c + Vector((math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el))) * k))
                rows.append(row)
            v, f = grid(rows)
            b.add(v, f, HEAD, [region_uv(K_LID, x / 8, y / 3) for y in range(4) for x in range(9)])
    return b.build("Oejne", mat, close=True)


def teeth(mat, iron, place):
    """Underkæbens stødtænder uden på overlæben, små tænder imellem; krigerens venstre er knækket og lappet med jern."""
    b, cap = Builder(), Builder()
    n = FACE["tusk"]
    for sx in (-1, 1):
        broken = WARRIOR and sx > 0
        base = Vector((0.0275 * sx, -0.099, -0.096))
        path = [base + Vector(o) for o in ((0, 0.010, -0.012), (0.002 * sx, -0.008, 0.006), (0.007 * sx, -0.013, 0.42 * n + 0.004), (0.010 * sx, -0.012, 0.74 * n), (0.008 * sx, -0.006, n))]
        radii = [0.0085, 0.0088, 0.0072, 0.0046]
        if broken:
            path = path[:3] + [path[3].lerp(path[2], 0.6)]
            radii = [0.0088, 0.0090, 0.0080]
        path = [place(q) for q in path]
        v, f = spike(path, [r * SHAPE["head"] for r in radii], 7)
        b.add(v, f, HEAD, spike_uvs(radii, 7, K_TOOTH))
        if broken:
            v, f = torus(path[1].lerp(path[2], 0.55), path[2] - path[1], 0.0095, 0.0038, 8, 4)
            cap.add(v, f, HEAD, polar_uvs(8, 4, T_BRASS))
    for x, length in ((-0.0155, 0.011), (-0.006, 0.009), (0.0045, 0.012), (0.0145, 0.008)):
        p = Vector((x, -0.1075 + 6 * x * x, -0.0915))
        v, f = spike([place(p), place(p + Vector((0, -0.001, length * 0.6))), place(p + Vector((0, 0.001, length)))], [0.0042, 0.0034], 4)
        b.add(v, f, HEAD, spike_uvs([0, 0], 4, K_TOOTH))
    # Ringe i ørerne.
    for sx, t in ((-1, 0.35), (-1, 0.55)) if not SHAMAN else ((1, 0.3), (-1, 0.3), (-1, 0.5)):
        c, _, down = ear_axis(sx, t)
        v, f = torus(place(c + down * 0.020), Vector((0, 1, 0.3)), 0.0095, 0.0022, 8, 4)
        cap.add(v, f, HEAD, polar_uvs(8, 4, T_BRASS))
    return b.build("Taender", mat, close=False), (cap.build("Ringe", iron) if cap.verts else None)


EARS = {"orc_warrior": (0.050, 0.040, 0.012), "orc_scout": (0.066, 0.046, 0.020), "orc_shaman": (0.076, 0.040, -0.018)}[MODEL]


def ear_axis(sx, t):
    """Punkt på ørets midterlinje, spidsens retning og retningen ned mod flippen."""
    out, back, up = EARS
    c = Vector(((0.068 + out * t) * sx, 0.010 + back * t, -0.014 + up * t + 0.010 * math.sin(math.pi * t)))
    along = Vector((out * sx, back, up)).normalized()
    down = (Vector((0, 0, -1)) + along * along.z).normalized()
    return c, along, down


def ears(mat, place):
    b = Builder()
    for sx in (-1, 1):
        rows = []
        for r in range(8):
            t = r / 7
            if WARRIOR and sx < 0 and t > 0.75:       # et stykke er bidt af
                break
            c, along, down = ear_axis(sx, t)
            wide = 0.024 * (1 - t ** 1.6) * (0.72 + 0.45 * math.sin(min(1, t * 2.6) * math.pi / 2)) + 0.0008
            thick_ = down.cross(along).normalized() * sx
            nick = 0.35 if (SCOUT and sx > 0 and r in (3,)) else 1.0
            rows.append([place(c + down * s * wide * (nick if s == 1 else 1) + thick_ * (0.009 * (s * s) - 0.004)) for s in (-1, -0.5, 0, 0.5, 1)])
        v, f = grid(rows)
        uv = grid_uvs(rows, K_EAR, swap=True)
        b.add(v, f, HEAD, uv)
    return b.build("Oerer", mat, recalc=False)


# --- Snit gennem kroppen: remme, bælter og manchetter ligger som en stram omkreds uden på huden --------------------


class Slices:
    """Trekanterne i de knogler, der hører med; cut() giver den konvekse omkreds i et plan."""

    def __init__(self, body, ws, bones, share=0.35):
        body.data.calc_loop_triangles()
        pts = np.array([tuple(body.matrix_world @ v.co) for v in body.data.vertices])
        on = np.array([sum(x for b, x in w.items() if b.startswith(bones)) > share for w in ws])
        tris = np.array([t.vertices for t in body.data.loop_triangles])
        self.tris = pts[tris[on[tris].all(1)]]

    def cut(self, o, n, u, w):
        s = (self.tris - np.array(o)) @ np.array(n)
        pts = []
        for a, b in ((0, 1), (1, 2), (2, 0)):
            k = (s[:, a] * s[:, b]) < 0
            t = (s[k, a] / (s[k, a] - s[k, b]))[:, None]
            pts.append(self.tris[k, a] * (1 - t) + self.tris[k, b] * t)
        p = np.concatenate(pts) - np.array(o)
        q = np.stack([p @ np.array(u), p @ np.array(w)], -1)
        return hull2([tuple(x) for x in np.round(q, 5)]) if len(q) > 3 else [(-0.03, -0.03), (0.03, -0.03), (0.03, 0.03), (-0.03, 0.03)]


def loop(sl, o, n, out, count, up=None):
    """Punkter hele vejen rundt om kroppen i planet (o, n), `out` uden på omkredsen. Starter fortil (-Y)."""
    n = Vector(n).normalized()
    u = (up or Vector((0, -1, 0)))
    u = (u - n * u.dot(n)).normalized()
    w = n.cross(u)
    hull = sl.cut(o, n, u, w)
    c = (sum(p[0] for p in hull) / len(hull), sum(p[1] for p in hull) / len(hull))
    pts = []
    for k in range(count + 1):
        a = 2 * math.pi * (k % count) / count
        d = (math.cos(a), math.sin(a))
        r = reach2(hull, c, d) + out
        pts.append(Vector(o) + u * (c[0] + d[0] * r) + w * (c[1] + d[1] * r))
    return pts


def band(b, sl, o, n, width, out, region, weights, count=28, up=None, repeat=1):
    """Rem med tykkelse om kroppen."""
    n = Vector(n).normalized()
    rows = [loop(sl, Vector(o) + n * s * width, n, e, count, up) for s, e in ((-0.5, 0.0), (-0.46, out), (0.46, out), (0.5, 0.0))]
    v, f = grid(rows)
    wave = [abs(((2 * c * repeat / count) % 2) - 1) for c in range(count + 1)]
    b.add(v, f, weights, [region_uv(region, wave[c], t) for t in (0, 0.06, 0.94, 1) for c in range(count + 1)])
    return rows


def limb(bone):
    return [warp(p, {bone: 1.0}) for p in bone_world(bone)]


def cuff(b, sl, bone, rings, region, weights, count=14, mirror=True):
    """Manchet: ringe (t langs knoglen, afstand uden på huden)."""
    h, e = limb(bone)
    rows = [loop(sl, h.lerp(e, t), e - h, out, count) for t, out in rings]
    v, f = grid(rows)
    b.add(v, f, weights, [region_uv(region, abs(2 * c / count - 1) if mirror else c / count, r / (len(rows) - 1)) for r in range(len(rows)) for c in range(count + 1)])
    return rows


# --- Stof, pels, hår -------------------------------------------------------------------------


def drape(b, surf, a0, a1, z0, length, region, weights, rows=8, cols=10, out=0.02, flare=0.0, wave=0.012, low=0.0, dip=0.03, phase=0.0, cy=0.0, least=0.15):
    """Stof, der hænger lige ned fra hoften mellem vinklerne a0 og a1 (0 er fortil)."""
    pts = []
    for r in range(rows + 1):
        t = r / rows
        row = []
        for c in range(cols + 1):
            a = a0 + (a1 - a0) * c / cols
            z = z0 - dip * max(0, math.cos(a)) - (length + low * math.cos(a)) * t
            rad = surf.radius(a, max(z, 0.90), cy, 0.16) + out + flare * t + wave * t * math.sin(c * 1.9 + phase + 1.5 * t)
            row.append(Vector((math.sin(a) * max(rad, least), cy - math.cos(a) * max(rad, least), z)))
        pts.append(row)
    v, f = grid(pts)
    b.add(v, f, weights, grid_uvs(pts, region))
    return pts


def fur_ring(b, points, down, length, near, count, region=T_FUR, lift=0.02, repeat=3):
    """Et lag pels: `points` er roden, og hårene falder langs down(punkt) med spidserne løftet."""
    rows = []
    for t in (0.0, 0.3, 0.65, 1.0):
        rows.append([p + down(p) * length * t + (Vector((p.x, p.y, 0)).normalized() * lift * math.sin(t * 2.2)) for p in points])
    v, f = grid(rows)
    n = len(points) - 1
    b.add(v, f, near, [region_uv(region, abs(((2 * c * repeat / n) % 2) - 1), t) for t in (0.0, 0.3, 0.65, 1.0) for c in range(n + 1)])


class Trunk(Surface):
    """Kroppens overflade uden hovedet, så kraven ikke lægger sig op ad kæben."""

    def __init__(self, body, ws):
        body.data.calc_loop_triangles()
        pts = [body.matrix_world @ v.co for v in body.data.vertices]
        self.tree = BVHTree.FromPolygons(pts, [tuple(t.vertices) for t in body.data.loop_triangles
                                               if all(ws[i].get("Head", 0) < 0.25 and pts[i].z > 0.9 for i in t.vertices)])


def shoulder_point(surf, a, t, cy, z_neck, wide=0.27, out=0.02):
    """Punkt på skuldrene: t går fra halsen (0) og ud over skulderen (1); 0 er fortil."""
    rx, ry = 0.085 + (wide - 0.085) * t, 0.080 + 0.085 * t
    x, y = math.sin(a) * rx, cy - math.cos(a) * ry
    z = surf.top(x, y, z_neck)
    return Vector((x, y, min(z if z is not None and z > 1.2 else 1.3, 1.52) + out))


def mantle(b, body, ws, near, head_c, tiers, length, cols=26, wide=0.27, lift=0.03, a0=0.0, a1=2 * math.pi):
    """Pelskrave i lag over skuldrene, yderste lag først."""
    surf = Trunk(body, ws)
    full = surf.tree
    cy, zn = head_c.y + 0.085, 1.66
    for k, t in enumerate(tiers):
        pts = [shoulder_point(surf, a0 + (a1 - a0) * c / cols, t, cy, zn, wide, 0.012 + 0.006 * k) for c in range(cols + 1)]
        # Uden for kroppen (foran brystet) er der intet at ramme: tag højden fra naboerne.
        hit = [k for k, p in enumerate(pts) if p.z > 1.315 + 0.006 * len(tiers)]
        for i, p in enumerate(pts):
            if i not in hit and hit:
                near_ = sorted(hit, key=lambda k: min(abs(k - i), cols - abs(k - i)))[:2]
                p.z = sum(pts[k].z for k in near_) / len(near_) - 0.02
        # Udglat, så kraven ikke falder ned i halsgruben.
        for _ in range(3):
            pts = [pts[0]] + [Vector((p.x, p.y, max(p.z, (pts[i].z + pts[i + 2].z) / 2))) for i, p in enumerate(pts[1:-1])] + [pts[-1]]
        rows = [pts]
        for s in (0.35, 0.7, 1.0):
            row = []
            for i, p in enumerate(pts):
                o = Vector((p.x, p.y - cy, 0)).normalized()
                q = p + o * length * 0.62 * s - Vector((0, 0, length * (0.18 * s + 0.62 * s * s)))
                loc, nor, _, _ = full.find_nearest(q)
                gap = (q - loc).dot(nor)
                keep = 0.012 + lift * math.sin(s * 1.9) * (0.8 + 0.4 * math.sin(i * 2.4 + k))
                if gap < keep:
                    q += nor * (keep - gap)
                row.append(q)
            rows.append(row)
        v, f = grid(rows)
        b.add(v, f, near, [region_uv(T_FUR, abs(((2 * c * 3 / cols + 0.37 * k) % 2) - 1), t2) for t2 in (0.0, 0.33, 0.67, 1.0) for c in range(cols + 1)])


def card(b, path, widths, side, region, ws, sag=0.0):
    """Et blad med tre punkter på tværs (hårtot, fjer)."""
    rows = []
    for i, (p, w) in enumerate(zip(path, widths)):
        d = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        n = d.cross(side).normalized()
        rows.append([p - side * w, p + n * sag * w, p + side * w])
    v, f = grid(rows)
    b.add(v, f, ws, grid_uvs(rows, region))


def rope(b, path, r, weights, region=T_ROPE, sides=6, pitch=0.12):
    rows, dist = [], [0.0]
    for i, p in enumerate(path):
        u, w = frame(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        rad = r(i / (len(path) - 1)) if callable(r) else r
        rows.append([p + (u * math.cos(2 * math.pi * j / sides) + w * math.sin(2 * math.pi * j / sides)) * rad for j in range(sides + 1)])
        if i:
            dist.append(dist[-1] + (p - path[i - 1]).length)
    v, f = grid(rows)
    b.add(v, f, weights, [region_uv(region, abs(2 * j / sides - 1), abs((d / pitch) % 2 - 1)) for d in dist for j in range(sides + 1)])


def box_shape(b, c, axes, half, region, ws, taper=1.0, puff=0.0):
    """Lille taske eller skede: en kasse med afrundet omrids. axes = (ud, op, side)."""
    out, up, side = axes
    rows, seg = [], 10
    for t, k in ((0, 0.55), (0.12, 1.0), (0.5, 1.0 + puff), (0.85, 0.95), (1.0, 0.6)):
        s = taper + (1 - taper) * t
        row = []
        for j in range(seg + 1):
            a = 2 * math.pi * (j % seg) / seg
            x, y = math.copysign(abs(math.cos(a)) ** 0.6, math.cos(a)), math.copysign(abs(math.sin(a)) ** 0.6, math.sin(a))
            row.append(c + up * half[1] * (2 * t - 1) + side * x * half[2] * k * s + out * y * half[0] * k * s)
        rows.append(row)
    for row, first in ((rows[0], True), (rows[-1], False)):
        mid = [sum(row[:-1], Vector()) / seg] * (seg + 1)
        rows = [mid] + rows if first else rows + [mid]
    v, f = grid(rows)
    b.add(v, f, ws, [region_uv(region, abs(2 * j / seg - 1), r / (len(rows) - 1)) for r in range(len(rows)) for j in range(seg + 1)])


def trophy_skull(b, c, turn, size, ws):
    v, f, uv = skull_template((0, 8, 22, 36, 60, 98, 140, 180), (0, 38, 62, 76, 87, 97, 107, 119, 138, 180), K_SKULL)
    b.add([c + turn @ (q * size) for q in v], f, ws, uv)


def fangs_on(b, pts, every, near, length, first=0, region=K_TOOTH, radius=0.0062):
    """Tænder og ben på en snor."""
    for i in range(first, len(pts) - 1, every):
        p, n = pts[i], length * RND.uniform(0.7, 1.25)
        o = Vector((0, -0.012, 0))
        v, f = spike([p + Vector((0, 0, 0.004)), p + o * 0.4 - Vector((0, 0, n * 0.5)), p + o - Vector((0, 0, n))], [radius, radius * 0.8], 5)
        b.add(v, f, near(p), spike_uvs([0, 0], 5, region))


# --- Udstyr --------------------------------------------------------------------------------------


def pauldron(b, side, near):
    """Tre jernlameller med pigge på den ene skulder."""
    s = 1 if side == "l" else -1
    joint = limb(f"upperarm_{side}")[0]
    arm_d = (limb(f"upperarm_{side}")[1] - joint).normalized()
    up, across = Vector((0.66 * s, 0, 0.75)), Vector((0, 1, 0))
    out = across.cross(up).normalized()
    out = out if out.dot(arm_d) > 0 else -out
    for k in range(3):
        rows, rad = [], 0.176 - 0.010 * k
        ws = {f"upperarm_{side}": 0.2 + 0.33 * k, f"clavicle_{side}": 0.8 - 0.33 * k}
        for i in range(5):
            lat = (-0.95, -0.14, 0.24)[k] + (0.95, 0.46, 0.46)[k] * i / 4
            row = []
            for c in range(13):
                a = math.radians(-96 + 192 * c / 12)
                r = max(rad * math.cos(lat), 0.115 if lat > 0 else 0.0) * (1.05 if i == 4 else 1.0)
                row.append(joint + out * math.sin(lat) * 0.20 + (up * math.cos(a) + across * math.sin(a) * 0.92) * r - up * 0.030)
            rows.append(row)
        v, f = grid(rows)
        x0, y0, w0, h0 = T_IRON
        b.add(v, f, ws, grid_uvs(rows, (x0, y0 + k * h0 // 3, w0, h0 // 3)))
        if k < 2:
            for a in (-44, 0, 44) if k == 0 else (-22, 22):
                d = up * math.cos(math.radians(a)) + across * math.sin(math.radians(a)) * 0.92
                p = joint + out * math.sin(-0.30 + 0.42 * k) * 0.20 + d * (rad - 0.035)
                v, f = spike([p, p + d * 0.04, p + d * 0.115 + Vector((0, 0, 0.018))], [0.021, 0.0145], 7)
                b.add(v, f, ws, [region_uv(T_IRON, 0.3 + 0.4 * u, 0.3 + 0.4 * w) for u, w in spike_uvs([0, 0], 7, (0, 0, 1024, 1024))])


def boots(b, body, near):
    """Støvler som vandrette ringe uden om foden med tyk sål (som Fangevogterens); foden fjernes af den, der kalder."""
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    n = 16
    levels = [(0.0, 0.014), (0.028, 0.017), (0.032, 0.008), (0.06, 0.008), (0.09, 0.009), (0.125, 0.010), (0.17, 0.012), (0.23, 0.013), (0.30, 0.015), (0.37, 0.018)]
    for sx in (-1, 1):
        mine = [p for p in pts if p.x * sx > 0 and p.z < 0.46 and abs(p.x) < 0.4]
        rows = []
        for z, out in levels:
            lo, hi = (-0.01, 0.045) if z < 0.03 else (z - 0.012, z + 0.035)
            slab = [(p.x, p.y) for p in mine if lo <= p.z <= hi]
            hull = hull2(slab)
            c = tuple((min(p[i] for p in slab) + max(p[i] for p in slab)) / 2 for i in (0, 1))
            rows.append([Vector((c[0] + d[0] * t, c[1] + d[1] * t, z)) for d, t in
                         ((d, reach2(hull, c, d) + out) for d in ((math.sin(2 * math.pi * (k % n) / n), math.cos(2 * math.pi * (k % n) / n)) for k in range(n + 1)))])
        rows.insert(0, [Vector((sum(p.x for p in rows[0][:n]) / n, sum(p.y for p in rows[0][:n]) / n, 0.0))] * (n + 1))
        v, f = grid(rows)
        b.add(v, f, near, [region_uv(T_LEATHER, abs(2 * c / n - 1), min(p.z / 0.41, 1)) for row in rows for c, p in enumerate(row)])
        # Pelskant foroven.
        side = "l" if sx > 0 else "r"
        for z, e in ((0.385, 0.020), (0.33, 0.022)):
            ring = [Vector((p.x, p.y, z)) + (Vector((p.x, p.y, 0)) - Vector((rows[-1][0].x + rows[-1][n // 2].x, rows[-1][0].y + rows[-1][n // 2].y, 0)) / 2).normalized() * (e - 0.012) for p in rows[-1]]
            mid = sum(ring[:-1], Vector()) / n
            rr = []
            for t in (0.0, 0.4, 0.75, 1.0):
                rr.append([p + (p - mid).normalized() * 0.022 * math.sin(t * 2.3) - Vector((0, 0, 0.115 * t)) for p in ring])
            v, f = grid(rr)
            b.add(v, f, {f"calf_{side}": 1.0}, [region_uv(T_FUR, abs(((4 * c / n) % 2) - 1), t) for t in (0.0, 0.4, 0.75, 1.0) for c in range(n + 1)])


def wraps(b, sl, bone, t0, t1, turns, region=T_WRAP, out=0.006, count=12, weights=None):
    """Lærredsviklinger: ringe, der skiftevis bugter ud og ind."""
    rings = []
    for k in range(turns):
        a, e = t0 + (t1 - t0) * k / turns, t0 + (t1 - t0) * (k + 1) / turns
        rings += [(a, out + 0.0045), (a + (e - a) * 0.85, out)]
    rings.append((t1, 0.001))
    cuff(b, sl, bone, [(t0, 0.001)] + rings, region, weights or {bone: 1.0}, count)


def feather(b, p, d, length, ws, side=None, col=0):
    side = side or frame(d)[0]
    path = [p + d * length * t + Vector((0, 0, -0.10 * length * t * t)) for t in (0, 0.35, 0.7, 1.0)]
    card(b, path, [0.17 * length] * 4, side, column(T_FEATHER, col, 2), ws, 0.15)


def warrior_kit(body, near, surf, ws, place, m):
    torso, legs = Slices(body, ws, ("pelvis", "spine", "clavicle", "neck")), leg_weights(1.0, 0.1)
    leather_b, bone_b = Builder(), Builder()
    y = posture(Vector((0, 0, 1.3))).y
    # Seletøj: to remme på kryds, samlet af en jernring midt på brystet, og et bredt bælte.
    for sx in (-1, 1):
        band(leather_b, torso, (0, y, 1.27), (0.62 * sx, 0.10, 1), 0.052, 0.012, T_STRAP, near, 32, repeat=2)
    hit = surf.tree.ray_cast(Vector((0, -1, 1.27)), Vector((0, 1, 0)))[0]
    v, f = torus(hit + Vector((0, -0.020, 0.0)), Vector((0, 1, 0.05)), 0.042, 0.0085, 16, 6)
    leather_b.add(v, f, near(hit), polar_uvs(16, 6, T_IRON))
    band(leather_b, torso, (0, 0, 0.99), (0, 0.10, 1), 0.105, 0.022, T_BELT, {"pelvis": 0.75, "spine_01": 0.25}, 30)
    front = surf.tree.ray_cast(Vector((0, -1, 0.985)), Vector((0, 1, 0)))[0]
    trophy_skull(bone_b, front + Vector((0, -0.052, 0.005)), Matrix.Rotation(0.12, 3, "X"), 0.70, {"pelvis": 0.8, "spine_01": 0.2})
    # Skørt: pels inderst, så læderflige med jernplader.
    drape(leather_b, surf, 0, 2 * math.pi, 0.965, 0.27, T_FUR, legs, 5, 26, 0.012, 0.045)
    for k, (a, w, length) in enumerate(((0, 0.40, 0.44), (1.02, 0.34, 0.33), (-1.02, 0.34, 0.33), (2.05, 0.36, 0.33), (-2.05, 0.36, 0.33), (math.pi, 0.44, 0.40))):
        drape(leather_b, surf, a - w, a + w, 0.95, length, T_PANEL, legs, 6, 5, 0.034, 0.055, 0.004)
    pauldron(leather_b, "l", near)
    # Højre skulder: læderpude med pels.
    arm_r = Slices(body, ws, ("upperarm_r", "lowerarm_r"))
    cuff(leather_b, arm_r, "upperarm_r", ((0.40, 0.001), (0.41, 0.012), (0.56, 0.012), (0.57, 0.001)), T_STRAP, {"upperarm_r": 1.0})
    for side in "lr":
        sl = Slices(body, ws, (f"lowerarm_{side}", f"hand_{side}"))
        cuff(leather_b, sl, f"lowerarm_{side}", ((0.20, 0.002), (0.21, 0.018), (0.30, 0.013), (0.80, 0.013), (0.93, 0.020), (0.94, 0.002)), T_IRON, {f"lowerarm_{side}": 1.0})
        h, e = limb(f"lowerarm_{side}")
        d = (e - h).normalized()
        o = (Vector((0, 0, 1)) - d * d.z).normalized()
        for t in (0.42, 0.66):
            p = loop(sl, h.lerp(e, t), e - h, -0.004, 8, o)[0]
            v, f = spike([p, p + o * 0.028, p + o * 0.062], [0.013, 0.009], 6)
            leather_b.add(v, f, {f"lowerarm_{side}": 1.0}, [region_uv(T_IRON, 0.3 + 0.4 * u, 0.3 + 0.4 * w) for u, w in spike_uvs([0, 0], 6, (0, 0, 1024, 1024))])
    c = place((0, 0, 0))
    mantle(leather_b, body, ws, near, c, (0.62, 0.36), 0.12, 24, 0.23, 0.022)
    # Snor med tænder om halsen.
    pts = loop(torso, (0, y - 0.02, 1.43), (0, 0.62, 1), 0.012, 36)
    rope(leather_b, pts, 0.004, near, sides=4)
    fangs_on(bone_b, pts[:8] + pts[-9:], 1, near, 0.042)
    boots(leather_b, body, near)
    # Hårtop bundet med en messingring.
    top = place((0, 0.045, 0.088))
    d = Vector((0, 0.45, 1)).normalized()
    rope(leather_b, [top - d * 0.02, top + d * 0.02, top + d * 0.055], lambda t: 0.030 - 0.010 * t, HEAD, T_BRAID, 8)
    v, f = torus(top + d * 0.045, d, 0.022, 0.0065, 12, 5)
    leather_b.add(v, f, HEAD, polar_uvs(12, 5, T_BRASS))
    for k in range(13):
        a = 2 * math.pi * k / 13
        o = Vector((math.cos(a), 0.55 + 0.6 * math.sin(a), 0))
        n = RND.uniform(0.20, 0.32)
        p, vel, path = top + d * 0.05, d * 0.8 + o * 0.55, []
        for _ in range(6):
            path.append(p)
            p = p + vel.normalized() * n / 5
            vel = vel * 0.55 + Vector((0, 0.30, -0.55)) + o * 0.12
        card(leather_b, path, (0.010, 0.022, 0.026, 0.026, 0.022, 0.014), Vector((-math.sin(a), math.cos(a) * 0.6, 0.1)).normalized(), column(T_HAIR, k % 4, 4), HEAD, 0.4)
    return [leather_b.build("Udstyr", m["kit"], close=False)], [bone_b.build("Ben", m["bone"], close=True)]


def scout_kit(body, near, surf, ws, place, m):
    torso, legs = Slices(body, ws, ("pelvis", "spine", "clavicle", "neck")), leg_weights(1.0, 0.1)
    b, bone_b = Builder(), Builder()
    y = posture(Vector((0, 0, 1.3))).y
    # Læderbrynje: tre brede bånd syet sammen om brystkassen, og koggerets rem.
    band(b, torso, (0, y * 0.4, 1.10), (0, 0.06, 1), 0.105, 0.010, T_BELT, near, 28)
    band(b, torso, (0, y * 0.7, 1.19), (0, 0.10, 1), 0.105, 0.013, T_BELT, near, 28)
    band(b, torso, (0, y, 1.265), (-0.80, 0.12, 1), 0.044, 0.021, T_STRAP, near, 32, repeat=2)
    band(b, torso, (0, 0, 0.995), (0, 0.08, 1), 0.060, 0.018, T_STRAP, {"pelvis": 0.75, "spine_01": 0.25}, 28, repeat=2)
    drape(b, surf, 0, 2 * math.pi, 0.975, 0.20, T_FUR, legs, 4, 24, 0.012, 0.035)
    drape(b, surf, -0.42, 0.42, 0.985, 0.42, T_CLOTH, legs, 8, 6, 0.030, 0.02)
    drape(b, surf, math.pi - 0.50, math.pi + 0.50, 0.985, 0.40, T_CLOTH, legs, 8, 6, 0.030, 0.02)
    # Tasker, kniv og reb i bæltet.
    down = Vector((0, 0, 1))
    for a, half in ((0.95, (0.026, 0.045, 0.040)), (1.45, (0.022, 0.036, 0.032)), (2.55, (0.030, 0.050, 0.050))):
        d = Vector((math.sin(a), -math.cos(a), 0))
        box_shape(b, d * (surf.radius(a, 0.95, 0, 0.15) + 0.040) + Vector((0, 0, 0.945)), (d, down, d.cross(down)), half, T_LEATHER, {"pelvis": 0.8, f"thigh_{'l'}": 0.2}, 1.0, 0.12)
    a = -1.15
    d = Vector((math.sin(a), -math.cos(a), 0))
    c = d * (surf.radius(a, 0.95, 0, 0.15) + 0.040)
    lean = Vector((0, 0.35, 1)).normalized()
    box_shape(b, c + Vector((0, 0, 0.90)) - lean * 0.045, (d, lean, d.cross(lean).normalized()), (0.012, 0.125, 0.027), T_LEATHER, {"pelvis": 0.65, "thigh_r": 0.35}, 0.45)
    rope(b, [c + Vector((0, 0, 0.90)) + lean * (0.075 + 0.10 * t) for t in (0, 0.5, 1)], 0.0125, {"pelvis": 0.65, "thigh_r": 0.35}, T_WRAP, 7)
    sphere(b, c + Vector((0, 0, 0.90)) + lean * 0.180, 0.018, {"pelvis": 0.65, "thigh_r": 0.35}, T_BRASS, 7, 5)
    # Koggeret på ryggen med pile, fjerene over højre skulder.
    back = {"spine_03": 0.8, "spine_02": 0.2}
    axis = Vector((-0.42, -0.05, 1)).normalized()
    base = surf.tree.ray_cast(Vector((0.0, 1, 1.27)), Vector((0, -1, 0)))[0] + Vector((0.0, 0.062, 0))
    u, w = frame(axis)
    rows = []
    for t, r in ((-0.24, 0.0), (-0.24, 0.042), (-0.10, 0.048), (0.10, 0.052), (0.195, 0.055), (0.20, 0.062), (0.225, 0.062), (0.225, 0.048), (0.19, 0.0)):
        rows.append([base + axis * t + (u * math.cos(2 * math.pi * (k % 12) / 12) + w * math.sin(2 * math.pi * (k % 12) / 12)) * r for k in range(13)])
    v, f = grid(rows)
    b.add(v, f, back, [region_uv(T_LEATHER, abs(2 * k / 12 - 1), r / 8) for r in range(9) for k in range(13)])
    for k in range(8):
        ang, r = k * 2.4, 0.034 * math.sqrt((k + 0.5) / 8)
        p = base + axis * 0.16 + (u * math.cos(ang) + w * math.sin(ang)) * r
        d = (axis + (u * math.cos(ang) + w * math.sin(ang)) * 0.10).normalized()
        n = RND.uniform(0.17, 0.215)
        rope(b, [p, p + d * n], 0.0042, back, T_WOOD, 5)
        for q in range(3):
            aa = q * 2.09 + k
            side = (u * math.cos(aa) + w * math.sin(aa))
            root, tip = p + d * (n - 0.085), p + d * (n - 0.008)
            quad = [root, root + side * 0.017 + d * 0.012, tip + side * 0.020 + d * 0.006, tip]
            fx, fy, fw, fh = column(T_FEATHER, k % 2, 2)
            b.add(quad, [(0, 1, 2, 3)], back, [region_uv((fx + fw // 2, fy, fw // 2, fh), *q2) for q2 in ((0, 0.12), (0.62, 0.15), (0.62, 0.85), (0, 0.88))])
    c = place((0, 0, 0))
    mantle(b, body, ws, near, c, (0.78, 0.50, 0.26), 0.13, 24, 0.235, 0.024)
    # Viklede underarme og lægge.
    for side in "lr":
        sl = Slices(body, ws, (f"lowerarm_{side}", f"hand_{side}"))
        wraps(b, sl, f"lowerarm_{side}", 0.16, 0.99, 5)
        sl = Slices(body, ws, (f"calf_{side}", f"foot_{side}"))
        wraps(b, sl, f"calf_{side}", 0.18, 0.93, 5, out=0.009)
        cuff(b, sl, f"calf_{side}", ((0.15, 0.002), (0.155, 0.018), (0.205, 0.018), (0.21, 0.002)), T_STRAP, {f"calf_{side}": 1.0})
    cuff(b, Slices(body, ws, ("lowerarm_l", "hand_l")), "lowerarm_l", ((0.30, 0.008), (0.31, 0.021), (0.88, 0.019), (0.89, 0.008)), T_LEATHER, {"lowerarm_l": 1.0})
    pts = loop(torso, (0, y - 0.03, 1.435), (0, 0.55, 1), 0.012, 36)
    rope(b, pts, 0.0038, near, sides=4)
    fangs_on(bone_b, pts[:4] + pts[-5:], 1, near, 0.036)
    # Hanekam og en lang fletning.
    mid = []
    for k in range(11):
        th = math.radians(-38 + 134 * k / 10)
        dvec = np.array([[0.0, math.sin(th), math.cos(th)]])
        r = np.array([0.22])
        for _ in range(60):
            r = r - 0.8 * head_sdf(CENTER + dvec * r[..., None])
        mid.append((Vector((CENTER + dvec * r[..., None])[0]), Vector(dvec[0])))
    for k, (p, d) in enumerate(mid):
        tall = 0.088 * math.sin(math.pi * (k + 2.2) / 14) ** 0.8
        for j, off in enumerate((-0.006, 0.006, 0.0)):
            n = tall * RND.uniform(0.75, 1.1) * (1.12 if j == 2 else 1)
            lean = (d + Vector((off * 22, 0.75 + 0.12 * j, -0.10))).normalized()
            root = p + Vector((off, 0.008 * (j - 1), 0)) - d * 0.008
            v, f = spike([place(q) for q in (root, root + d * n * 0.45, root + (d + lean).normalized() * n * 0.8, root + (d * 0.6 + lean).normalized() * n)], [0.0125, 0.0115, 0.0065], 5)
            b.add(v, f, HEAD, spike_uvs([0, 0, 0], 5, column(T_COMB, 0, 1)))
    p = place(mid[-1][0])
    path = [p + Vector((0.012 * math.sin(i * 0.9), 0.030 + 0.030 * min(i, 2), -0.052 * i)) for i in range(7)]
    rope(b, path, lambda t: 0.017 * (1 - 0.45 * t), lambda q: {"Head": 1 - 0.7 * smooth01(p.z, p.z - 0.2, q.z), "spine_03": 0.7 * smooth01(p.z, p.z - 0.2, q.z)}, T_BRAID, 6, 0.10)
    feather(b, path[0], Vector((-0.55, 0.35, -0.55)).normalized(), 0.20, HEAD, Vector((0.2, 0.7, 0.5)).normalized(), 0)
    feather(b, path[0], Vector((-0.30, 0.45, -0.75)).normalized(), 0.17, HEAD, Vector((0.5, 0.6, 0.4)).normalized(), 1)
    return [b.build("Udstyr", m["kit"], close=False)], [bone_b.build("Ben", m["bone"], close=True)]


def antler(b, root, sx, size, ws):
    """Gevir med fire takker."""
    d0 = Vector((0.75 * sx, 0.30, 0.62)).normalized()
    pts, p, d = [root], root, d0
    for k in range(7):
        d = (d + Vector((-0.10 * sx, 0.06 - 0.07 * k, 0.13))).normalized()
        p = p + d * size / 7
        pts.append(p)
    radii = [0.0150, 0.0135, 0.0120, 0.0110, 0.0095, 0.0080, 0.0055]
    v, f = spike(pts, radii, 6)
    b.add(v, f, ws, spike_uvs(radii, 6, K_HORN))
    for k, n, out in ((1, 0.115, (0.1, -1, 0.45)), (3, 0.125, (0.35, -0.75, 0.75)), (4, 0.12, (0.6, 0.45, 0.8)), (5, 0.095, (-0.2, -0.5, 1))):
        e = Vector((out[0] * sx, out[1], out[2])).normalized()
        q = pts[k]
        v, f = spike([q, q + e * n * 0.4, q + (e + Vector((0, 0, 0.18))).normalized() * n * 0.75, q + (e + Vector((0, 0, 0.45))).normalized() * n], [radii[k] * 0.8, radii[k] * 0.68, radii[k] * 0.42], 5)
        b.add(v, f, ws, spike_uvs([0, 0, 0], 5, K_HORN))


# Hjortekraniet som ringe fra nakken til mulen: (y, midtens z, halv bredde, halv højde op, halv højde ned).
BEAST = ((0.128, 0.062, 0.012, 0.010, 0.012), (0.118, 0.060, 0.058, 0.040, 0.066), (0.080, 0.070, 0.087, 0.050, 0.078), (0.025, 0.074, 0.097, 0.054, 0.062),
         (-0.030, 0.074, 0.098, 0.050, 0.038), (-0.070, 0.068, 0.092, 0.044, 0.036), (-0.098, 0.058, 0.066, 0.040, 0.034), (-0.125, 0.045, 0.050, 0.036, 0.032),
         (-0.155, 0.030, 0.043, 0.031, 0.027), (-0.182, 0.016, 0.039, 0.025, 0.021), (-0.202, 0.006, 0.033, 0.017, 0.015), (-0.210, 0.002, 0.012, 0.006, 0.006))


def beast_skull(b, place):
    seg, rows = 14, []
    for k, (y, z, hw, up, low) in enumerate(BEAST):
        row = []
        for j in range(seg + 1):
            a = 2 * math.pi * (j % seg) / seg          # 0 er opad
            s, c = math.sin(a), math.cos(a)
            x = math.copysign(abs(s) ** 0.8, s) * hw
            dz = c * (up if c > 0 else low)
            # Øjenhulerne trykkes ind i siderne.
            eye = bump(y, -0.055, 0.020) * bump(abs(a - math.pi) - math.pi / 2, 0.12, 0.42)
            row.append(place((x * (1 - 0.30 * eye), y, z + dz)))
        rows.append(row)
    v, f = grid(rows)
    for i in range(5):                                       # kindtænder langs overkæben
        for sx in (-1, 1):
            p = Vector((0.040 * sx, -0.118 - 0.013 * i, 0.022 - 0.009 * i))
            v2, f2 = spike([place(p + Vector((0, 0, 0.012))), place(p), place(p - Vector((0, 0, 0.010)))], [0.0062, 0.0055], 4)
            b.add(v2, f2, HEAD, spike_uvs([0, 0], 4, K_TOOTH))
    b.add(v, f, HEAD, [region_uv(K_BEAST, abs(2 * j / seg - 1), r / (len(rows) - 1)) for r in range(len(rows)) for j in range(seg + 1)])
    for sx in (-1, 1):
        antler(b, place((0.055 * sx, 0.030, 0.112)), sx, 0.40, HEAD)


def shaman_kit(body, near, surf, ws, place, m):
    torso, legs = Slices(body, ws, ("pelvis", "spine", "clavicle", "neck")), leg_weights(1.0, 0.1)
    b, bone_b = Builder(), Builder()
    y = posture(Vector((0, 0, 1.3))).y
    beast_skull(bone_b, place)
    # Skørt i to lag, reb og bælte.
    drape(b, surf, 0, 2 * math.pi, 0.985, 0.62, T_CLOTH, legs, 11, 30, 0.014, 0.055, 0.016, -0.05)
    drape(b, surf, -0.50, 0.50, 0.99, 0.56, T_PANEL, legs, 8, 6, 0.036, 0.040, 0.004)
    drape(b, surf, 0.62, 2 * math.pi - 0.62, 0.985, 0.25, T_FUR, legs, 4, 22, 0.030, 0.045)
    band(b, torso, (0, 0, 0.995), (0, 0.12, 1), 0.075, 0.034, T_BELT, {"pelvis": 0.75, "spine_01": 0.25}, 30)
    for k in range(2):
        rope(b, loop(torso, (0, 0, 1.045 + 0.018 * k), (0, 0.14, 1), 0.012, 28), 0.0085, {"pelvis": 0.5, "spine_01": 0.5}, sides=5)
    # Amuletter: små kranier, ben, tasker og fjer i bæltet.
    for a, size, bone in ((0.80, 0.50, "thigh_l"), (-0.98, 0.42, "thigh_r"), (-0.70, 0.36, "thigh_r")):
        d = Vector((math.sin(a), -math.cos(a), 0))
        c = d * (surf.radius(a, 0.95, 0, 0.17) + 0.088)
        trophy_skull(bone_b, c + Vector((0, 0, 0.865 - 0.05 * (a == -0.70))), Matrix.Rotation(a, 3, "Z") @ Matrix.Rotation(0.2, 3, "X"), size, {"pelvis": 0.65, bone: 0.35})
        rope(b, [c + Vector((0, 0, 0.99)) - d * 0.03, c + Vector((0, 0, 0.90))], 0.0035, {"pelvis": 0.8, bone: 0.2}, sides=4)
    for a, half in ((1.40, (0.030, 0.045, 0.042)), (-1.50, (0.026, 0.040, 0.036))):
        d = Vector((math.sin(a), -math.cos(a), 0))
        box_shape(b, d * (surf.radius(a, 0.95, 0, 0.17) + 0.085) + Vector((0, 0, 0.93)), (d, Vector((0, 0, 1)), d.cross(Vector((0, 0, 1)))), half, T_LEATHER, {"pelvis": 1.0}, 1.0, 0.25)
    # Halskæder: tænder øverst, knogler og fjer nederst.
    for z, tilt, n, first in ((1.40, 0.58, 0.038, 0), (1.35, 0.80, 0.062, 1)):
        pts = loop(torso, (0, y - 0.01, z), (0, tilt, 1), 0.014, 40)
        rope(b, pts, 0.0042, near, sides=4)
        chain_ = pts[-8:-1] + pts[:8]
        fangs_on(bone_b, chain_, 1 + first, near, n, 0, K_TOOTH if not first else K_BONE, 0.006 + 0.001 * first)
        if first:
            for i in (1, 5, 9, 13):
                feather(b, chain_[i], Vector((0.1 * (i - 7) / 7, -0.30, -1)).normalized(), 0.125, near(chain_[i]), Vector((1, 0, 0)), i // 4 % 2)
    # Pelskappe ned ad ryggen i overlappende lag, så kraven ovenpå.
    for k in range(5):
        z = 0.86 + 0.155 * k
        pts, a0, a1 = [], 1.75 + 0.05 * k, 2 * math.pi - 1.75 - 0.05 * k
        for c in range(17):
            a = a0 + (a1 - a0) * c / 16
            r = max(surf.radius(a, max(z, 0.96), 0.02, 0.18), 0.15) + 0.028 + 0.05 * smooth01(1.3, 0.8, z)
            pts.append(Vector((math.sin(a) * r, 0.02 - math.cos(a) * r, z + 0.02 * math.sin(c * 1.7 + k))))

        def w(p):
            t = smooth01(1.0, 0.7, p.z) * 0.75
            out = {n2: x * (1 - t) for n2, x in ({"spine_01": 0.4, "pelvis": 0.6} if p.z < 1.05 else near(p) if p.z > 1.25 else {"spine_01": 0.4, "spine_02": 0.6}).items()}
            for n2, x in legs(p).items():
                out[n2] = out.get(n2, 0) + x * t
            return out
        fur_ring(b, pts, lambda p: Vector((0, 0, -1)), 0.27, w, 16, lift=0.045, repeat=2)
    c = place((0, 0, 0))
    mantle(b, body, ws, near, c, (0.95, 0.68, 0.42, 0.20), 0.16, 26, 0.235, 0.030)
    # Fjer på skuldrene, armringe og viklinger.
    for side, sx in (("l", 1), ("r", -1)):
        p0 = limb(f"upperarm_{side}")[0]
        for k in range(5):
            p = p0 + Vector((0.015 * sx, -0.055 + 0.030 * k, 0.075))
            feather(b, p, Vector((0.62 * sx, -0.42 + 0.21 * k, -0.42 - 0.10 * (k % 2))).normalized(), 0.19 + 0.03 * (k % 2), {f"clavicle_{side}": 0.6, f"upperarm_{side}": 0.4}, Vector((0, 1, 0.15)).normalized(), k % 2)
        sl = Slices(body, ws, (f"lowerarm_{side}", f"hand_{side}"))
        wraps(b, sl, f"lowerarm_{side}", 0.42, 0.98, 4)
        ua = Slices(body, ws, (f"upperarm_{side}",))
        for t in (0.55, 0.64):
            pts = loop(ua, limb(f"upperarm_{side}")[0].lerp(limb(f"upperarm_{side}")[1], t), limb(f"upperarm_{side}")[1] - limb(f"upperarm_{side}")[0], 0.005, 12)
            rope(b, pts, 0.0075, {f"upperarm_{side}": 1.0}, T_BRASS, 5)
        sl = Slices(body, ws, (f"calf_{side}", f"foot_{side}"))
        wraps(b, sl, f"calf_{side}", 0.45, 0.93, 4, out=0.008)
    # Lange grå fletninger foran skuldrene og løst hår ned over nakken.
    for sx in (-1, 1):
        p = place((0.066 * sx, 0.012, 0.045))
        path = [p] + [place((0.080 * sx, -0.012 - 0.012 * i, 0.010 - 0.055 * i)) for i in range(1, 4)]
        z = path[-1].z
        for i in range(1, 5):
            q = Vector((path[3].x * (1 + 0.04 * i), 0, z - 0.055 * i))
            hit = surf.tree.ray_cast(Vector((q.x, -1, q.z)), Vector((0, 1, 0)))
            path.append(Vector((q.x, min(path[-1].y + 0.004, (hit[0].y if hit[0] else -0.1) - 0.045), q.z)))
        rope(b, path, lambda t: 0.0145 * (1 - 0.35 * t), lambda q: {"Head": 1 - 0.75 * smooth01(z + 0.03, z - 0.10, q.z), "spine_03": 0.75 * smooth01(z + 0.03, z - 0.10, q.z)}, T_BRAID, 6, 0.09)
        v, f = torus(path[-1], Vector((0, 0, 1)), 0.012, 0.0045, 8, 4)
        b.add(v, f, {"spine_03": 0.75, "Head": 0.25}, polar_uvs(8, 4, T_BRASS))
    for k in range(12):
        a = math.pi * (0.62 + 0.76 * k / 11)
        p = place((0.070 * math.sin(a), 0.020 - 0.085 * math.cos(a), 0.060))
        o = Vector((math.sin(a), -math.cos(a), 0))
        path = [p, p + o * 0.022 - Vector((0, 0, 0.05)), p + o * 0.034 - Vector((0, 0, 0.12)), p + o * 0.050 - Vector((0, 0, 0.19)), p + o * 0.070 - Vector((0, 0, 0.25))]
        card(b, path, (0.020, 0.026, 0.026, 0.022, 0.016), Vector((-o.y, o.x, 0)), column(T_HAIR, k % 4, 4), HEAD, 0.3)
    return [b.build("Udstyr", m["kit"], close=False)], [bone_b.build("Ben", m["bone"], close=True)]


# --- Maling ------------------------------------------------------------------------------------------
# Huden males efter pladsen på figuren, så hoved og krop får samme pletter hen over halsen.

SKIN = {
    "orc_warrior": ((0.165, 0.205, 0.095), (0.365, 0.415, 0.205), (0.30, 0.20, 0.12)),
    "orc_scout": ((0.205, 0.205, 0.120), (0.415, 0.400, 0.250), (0.30, 0.19, 0.13)),
    "orc_shaman": ((0.235, 0.275, 0.215), (0.480, 0.520, 0.405), (0.33, 0.25, 0.23)),
}[MODEL]
PAINT = {"orc_warrior": (0.42, 0.035, 0.022), "orc_scout": (0.030, 0.028, 0.026), "orc_shaman": (0.78, 0.755, 0.66)}[MODEL]
GLOW = {"orc_warrior": (0.55, 0.13, 0.01), "orc_scout": (0.55, 0.36, 0.03), "orc_shaman": (0.12, 0.75, 0.42)}[MODEL]


def ridges(p, freq, offset):
    q = p + 0.02 * np.stack([noise3(p, 22, 2, o) - 0.5 for o in (1.0, 2.0, 3.0)], -1)
    return 1 - np.abs(2 * noise3(q, freq, 2, offset) - 1)


def skin(p, n, cav):
    """Tyk, grøn hud med porer, årer, ar og vorter. Giver (farve, højde)."""
    x, y, z = p.T
    dark, light, warm = SKIN
    blot, fine = noise3(p, 8, 4, 2.0), noise3(p, 80, 3, 5.0)
    col = mix(dark, light, np.clip(0.15 + 0.45 * fine + 0.75 * smoothstep(0.30, 0.72, blot) - 0.15, 0, 1))
    # Lysere mave og bryst, mørkere ryg og skuldre.
    belly = smoothstep(0.0, -0.8, n[:, 1]) * smoothstep(0.26, 0.10, np.abs(x)) * (z < 1.55)
    col = mix(col, np.asarray(light) * 1.12, belly * 0.30)
    col *= (1 - 0.30 * smoothstep(0.2, 0.9, n[:, 1]))[:, None]
    col = mix(col, warm, smoothstep(0.52, 0.72, noise3(p, 12, 3, 11.0)) * 0.40)
    pore = noise3(p, 260, 2, 8.0)
    crease = smoothstep(0.70, 0.98, ridges(p, 170, 31.0)) * smoothstep(0.35, 0.6, noise3(p, 14, 2, 44.0))
    col *= (1 - 0.18 * crease)[:, None] * (0.86 + 0.28 * pore)[:, None]
    col *= (1 - 0.6 * smoothstep(0.02, 0.24, cav))[:, None]
    vein = smoothstep(0.90, 0.99, ridges(p, 21, 51.0)) * smoothstep(0.30, 0.45, np.abs(x))
    wart = smoothstep(0.68, 0.80, noise3(p, 60, 2, 66.0)) * smoothstep(0.45, 0.6, noise3(p, 9, 2, 67.0))
    col = mix(col, np.asarray(warm) * 0.9, wart * 0.5)
    hgt = fine * 1.3 + pore * 1.1 + vein * 1.0 - crease * 0.8 + wart * 2.2
    # Ar: lyse, skrå striber.
    rng = np.random.default_rng(SEED)
    scar, rim = np.zeros(len(p), np.float32), np.zeros(len(p), np.float32)
    for _ in range({"orc_warrior": 26, "orc_scout": 12, "orc_shaman": 7}[MODEL]):
        c = np.array((rng.uniform(-0.55, 0.55), 0, rng.uniform(1.0, 1.5)))
        a, back, size = rng.uniform(0.2, 1.3) * rng.choice((-1, 1)), rng.random() < 0.4, rng.uniform(0.025, 0.075)
        along = (x - c[0]) * math.cos(a) + (z - c[2]) * math.sin(a)
        off = -(x - c[0]) * math.sin(a) + (z - c[2]) * math.cos(a) + 1.0 * along ** 2 + 0.005 * (noise3(p, 40, 2, 3.0) - 0.5)
        m = smoothstep(size, size * 0.7, np.abs(along)) * ((n[:, 1] > 0) == back)
        scar = np.maximum(scar, np.exp(-(off / 0.0028) ** 2) * m)
        rim = np.maximum(rim, np.exp(-(off / 0.0075) ** 2) * m)
    col = mix(col, np.asarray(warm) * 0.75, rim * 0.6)
    col = mix(col, np.asarray(light) * 1.45, scar * 0.8)
    return col, hgt + scar * 3 - rim


def worn(p, offset, k=0.0):
    """Hvor malingen stadig sidder: krakeleret og gnedet af."""
    return smoothstep(0.36 + k, 0.50 + k, 0.62 * noise3(p, 34, 3, offset) + 0.38 * noise3(p, 150, 2, offset + 3))


def body_paint(p, n):
    """Krigsmaling på kroppen (0-1)."""
    x, y, z = p.T
    ax, front = np.abs(x), n[:, 1] < 0.15
    wob = 0.012 * (noise3(p, 24, 2, 91.0) - 0.5)
    m = np.zeros(len(p), np.float32)
    if WARRIOR:
        # Kløftmærker over brystet, bånd om armene.
        for k in range(4):
            off = (z - 1.36 + 0.055 * k) - 0.55 * (x + 0.02) + wob
            m = np.maximum(m, smoothstep(0.0125, 0.008, np.abs(off)) * front * smoothstep(0.17, 0.14, np.abs(x + 0.03)))
        for c in (0.40, 0.445):
            m = np.maximum(m, smoothstep(0.012, 0.008, np.abs(ax - c + wob)) * (x < 0) * (z > 1.0))
    elif SCOUT:
        # Mørke striber og mudder, der bryder omridset.
        s = np.sin((z * 1.0 + 0.6 * ax) * 2 * math.pi / 0.085 + 9 * noise3(p, 7, 2, 95.0))
        m = smoothstep(0.55, 0.75, s) * smoothstep(0.42, 0.55, noise3(p, 6, 2, 97.0)) * 0.9
    else:
        # Hvide ribben, håndaftryk og prikker som et skelet uden på huden.
        zr = z + 0.35 * ax
        rib = np.abs(((zr - 1.10) / 0.048) % 1 - 0.5) * 0.048
        m = smoothstep(0.0085, 0.0055, np.abs(rib - 0.0 + wob * 0.4)) * front * smoothstep(1.10, 1.13, z) * smoothstep(1.42, 1.38, z) * smoothstep(0.17, 0.15, ax) * smoothstep(0.018, 0.026, ax)
        m = np.maximum(m, smoothstep(0.012, 0.008, np.abs(x + wob * 0.6)) * front * smoothstep(1.08, 1.12, z) * (z < 1.45))
        for c in (0.34, 0.37, 0.57, 0.60, 0.63):
            m = np.maximum(m, smoothstep(0.0075, 0.0045, np.abs(ax - c + wob * 0.4)) * (z > 0.9))
        dots = np.hypot((((x + y) / 0.034) % 1 - 0.5), ((z / 0.034) % 1 - 0.5))
        m = np.maximum(m, smoothstep(0.24, 0.16, dots) * smoothstep(0.44, 0.45, ax) * smoothstep(0.54, 0.53, ax))
    return m * worn(p, 100.0, -0.02)


def paint_body(body, images):
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    ax = np.abs(x)
    us, vs = (xs + 0.5) / ATLAS, (ys + 0.5) / ATLAS
    col, hgt = skin(p, n, cav)
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    col *= np.clip(0.55 + 0.45 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.5, 1.15)[:, None]
    col = mix(col, PAINT, body_paint(p, n) * 0.85)

    # Snavs på hænder, albuer, knæ og fødder; mørke negle og knoer.
    blot = noise3(p, 14, 4, 70.0)
    grime = np.maximum(smoothstep(0.60, 0.85, ax + 0.2 * (blot - 0.5)) * 0.55, smoothstep(0.30, 0.02, z + 0.12 * (blot - 0.5)) * 0.75)
    col = mix(col, (0.070, 0.052, 0.036), np.maximum(grime, smoothstep(0.55, 0.72, blot) * 0.35))

    # Bukser af groft skind med lodrette folder ned til under knæet.
    hem = {"orc_warrior": 0.0, "orc_scout": 0.46, "orc_shaman": 0.52}[MODEL] + 0.03 * (noise3(np.stack([x * 60, y * 60, z * 0], -1), 1.0, 2, 4.0) - 0.5)
    pants = smoothstep(1.005, 1.0, z) * (ax < 0.36) * smoothstep(hem - 0.003, hem + 0.003, z)
    fold = noise3(np.stack([x * 30, y * 30, z * 6], -1), 1.0, 3, 8.0)
    base = {"orc_warrior": ((0.072, 0.058, 0.048), (0.240, 0.189, 0.144)), "orc_scout": ((0.096, 0.083, 0.054), (0.312, 0.264, 0.173)), "orc_shaman": ((0.080, 0.064, 0.051), (0.232, 0.184, 0.144))}[MODEL]
    cloth = mix(base[0], base[1], smoothstep(0.2, 0.8, 0.75 * fold + 0.25 * noise3(p, 120, 2, 6.0)))
    cloth = mix(cloth, (0.085, 0.062, 0.042), smoothstep(0.62, 0.35, z + 0.2 * (blot - 0.5)) * 0.6)
    seam = np.exp(-((y - 0.012) / 0.0035) ** 2) * (ax > 0.12)
    cloth *= (1 - 0.7 * seam)[:, None]
    col = mix(col, cloth, pants)
    hgt = hgt * (1 - pants) + pants * (fold * 9 + noise3(p, 160, 2, 2.0) * 0.8 - seam * 3)

    color = np.full((ATLAS, ATLAS, 3), SKIN[0], np.float32)
    height, bump_ = np.zeros((ATLAS, ATLAS), np.float32), np.zeros((ATLAS, ATLAS, 2), np.float32)
    color[ys, xs], height[ys, xs] = col, hgt
    bump_[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * (1.0 * (1 - pants) + 0.15)[:, None]
    return new_image(f"T_{TAG}_Hud", color), new_image(f"T_{TAG}_Hud_N", normal_map(height, 0.5, bump_), noncolor=True)


def face_paint(q):
    x, y, z = q.T
    ax, front = np.abs(x), y < 0.02
    wob = 0.006 * (noise3(q, 60, 2, 93.0) - 0.5)
    if WARRIOR:
        # Et håndaftryk hen over ansigtet.
        m = smoothstep(0.030, 0.024, np.hypot(x - 0.020, (z + 0.040) * 0.85) + wob)
        for k, a in enumerate((-0.75, -0.30, 0.12, 0.52)):
            dx, dz = x - 0.020, z + 0.030
            along, off = dx * math.sin(a) + dz * math.cos(a), dx * math.cos(a) - dz * math.sin(a)
            m = np.maximum(m, smoothstep(0.0085, 0.006, np.abs(off + wob)) * (along > 0) * smoothstep(0.118 - 0.012 * abs(k - 1.5), 0.105 - 0.012 * abs(k - 1.5), along))
        return m * front
    if SCOUT:
        m = smoothstep(0.021, 0.016, np.abs(z + 0.010 + 0.10 * ax + wob))
        for c in (0.026, 0.044):
            m = np.maximum(m, smoothstep(0.0048, 0.0030, np.abs(ax - c + wob * 0.6)) * (z < -0.01) * (z > -0.115))
        return m * (y < 0.06)
    # Shamanen: et kranie malet over ansigtet.
    m = smoothstep(-0.120, -0.100, z) * smoothstep(0.070, 0.062, ax) * 0.9
    m *= smoothstep(0.90, 1.15, np.hypot((ax - 0.033) / 0.024, (z + 0.012) / 0.019) + 10 * wob)
    m *= smoothstep(0.8, 1.1, np.hypot(ax / 0.017, (z + 0.044) / 0.016) + 10 * wob)
    lip = smoothstep(0.022, 0.017, np.abs(z + 0.086)) * smoothstep(0.30, 0.40, np.abs((x / 0.0125) % 1 - 0.5))
    return m * (1 - lip * 0.9) * front


def paint_head(w, h, place):
    s, t = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    q = star_points(s, np.clip(t, 0.004, 0.996), head_sdf).reshape(-1, 3).astype(np.float32)
    zero = np.array(place((0, 0, 0)), np.float32)
    axes = np.array([np.array(place(e), np.float32) - zero for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], np.float32)
    p = zero + q @ axes
    e, eye3 = 0.005, np.eye(3, dtype=np.float32)
    side = [(head_sdf(q + eye3[i] * e), head_sdf(q - eye3[i] * e)) for i in range(3)]
    n = np.stack([a - b for a, b in side], -1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    cav = -sum(a + b for a, b in side) / 6 / e
    col, hgt = skin(p, np.stack([n[:, 0], np.minimum(n[:, 1], 0.4), n[:, 2]], -1), np.clip(cav * 1.1, 0, 1))
    col *= (1 + 0.35 * np.clip(-cav * 3.0, 0, 1))[:, None]          # slidte, lyse knopper
    m = q.copy()
    m[:, 0] = np.abs(m[:, 0])
    x, y, z = q.T
    warm = np.asarray(SKIN[2])
    # Næse, ører og læber er rødbrune.
    nose = np.exp(-((m[:, 0] / 0.026) ** 2 + ((z + 0.042) / 0.016) ** 2)) * (y < -0.07)
    col = mix(col, warm * 1.05, nose * 0.45)
    lips = np.exp(-((z + 0.0885 + 5 * x * x) / 0.0115) ** 2) * smoothstep(0.050, 0.036, m[:, 0]) * (y < -0.05)
    col = mix(col, warm * 0.62, lips * 0.70)
    col = mix(col, PAINT, face_paint(q) * worn(q, 105.0, -0.04) * 0.88)
    d = mouth_sdf(m)
    col = mix(col, (0.035, 0.012, 0.010), smoothstep(0.0035, 0.0005, d) * (y < -0.04))
    d = socket_sdf(m)
    col = mix(col, warm * 0.42, smoothstep(0.011, 0.002, d) * 0.75)
    col = mix(col, (0.020, 0.012, 0.010), smoothstep(0.002, -0.003, d))
    nostril = ellipsoid(m, (0.0085 * FACE["nose"], -0.112, -0.0530), (0.0050, 0.012, 0.0045))
    col = mix(col, (0.018, 0.010, 0.008), smoothstep(0.0025, -0.0005, nostril))
    if WARRIOR:
        # Et gammelt hug fra panden ned over venstre øje.
        off = x - 0.036 - 0.16 * (z + 0.01) + 0.004 * (noise3(q, 60, 2, 3.0) - 0.5)
        k = smoothstep(0.062, 0.050, np.abs(z + 0.004)) * (y < -0.03)
        col = mix(col, warm * 0.8, np.exp(-(off / 0.0058) ** 2) * k * 0.7)
        cut = np.exp(-(off / 0.0021) ** 2) * k
        col, hgt = mix(col, np.asarray(SKIN[1]) * 1.4, cut * 0.8), hgt - cut * 5
    if not SHAMAN:
        # Barberet isse med stubbe.
        scalp = smoothstep(0.045, 0.070, z - 0.35 * np.minimum(y + 0.02, 0) * -1 + 0.012 * (noise3(q, 40, 2, 9.0) - 0.5))
        stub = smoothstep(0.52, 0.66, noise3(q, 420, 2, 12.0))
        col = mix(col, (0.040, 0.036, 0.028), scalp * (0.25 + 0.45 * stub) * (0.8 if WARRIOR else 1.0))
    return col.reshape(h, w, 3), hgt.reshape(h, w)


def lines_of(h, w):
    return np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))


def paint_kod(place):
    """Hovedet og alt af ben: tænder, klør, kranier, gevir, ører og øjne."""
    color, height = np.full((ATLAS, ATLAS, 3), SKIN[0], np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    glow = np.zeros((ATLAS, ATLAS, 3), np.float32)

    def put(region, c, hgt, light=None):
        x, y, w, h = region
        color[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, hgt
        if light is not None:
            glow[y:y + h, x:x + w] = light
    put(K_HEAD, *paint_head(K_HEAD[2], K_HEAD[3], place))
    c, hgt, hole = paint_skull(K_SKULL[2], K_SKULL[3], 1)
    if SHAMAN:
        put(K_SKULL, c, hgt, np.asarray(GLOW, np.float32) * (0.35 * smoothstep(0.6, 0.95, hole))[..., None])
    else:
        put(K_SKULL, c, hgt)
    _, _, w, h = K_BONE
    t, s = lines_of(h, w)
    streak, fine = noise2(h, w, 5, 22, 3, 313), noise2(h, w, 90, 40, 2, 316)
    c = mix(OLD, PALE, smoothstep(0.2, 0.7, 0.45 * noise2(h, w, 7, 2.5, 4, 310) + 0.4 * streak + 0.15 * fine))
    put(K_BONE, mix(c, DIRT, smoothstep(0.55, 0.8, noise2(h, w, 9, 4, 4, 319)) * 0.7), streak * 4 + fine)
    for region, root, tip in ((K_TOOTH, (0.27, 0.17, 0.08), (0.80, 0.72, 0.52)), (K_CLAW, (0.050, 0.042, 0.036), (0.20, 0.17, 0.13)), (K_HORN, (0.15, 0.10, 0.060), (0.62, 0.53, 0.38))):
        _, _, w, h = region
        t, s = lines_of(h, w)
        nn = noise2(h, w, 4, 14, 3, 330)
        c = mix(root, tip, smoothstep(0.02, 0.75, t + 0.45 * (nn - 0.5)))
        crack = smoothstep(0.90, 0.99, 1 - np.abs(2 * noise2(h, w, 3, 9, 3, 333) - 1))
        put(region, mix(c, SOOT, crack * 0.55), nn * 6 - crack * 4)
    # Hjortekraniet: lyst ben, store øjenhuler, næsehul og en malet spiral i panden.
    _, _, w, h = K_BEAST
    t, s = lines_of(h, w)                                  # s: 1 er opad, 0 nedad; t: fra nakke til mule
    nn, fine = noise2(h, w, 6, 6, 4, 350), noise2(h, w, 70, 70, 2, 352)
    c = mix(OLD, PALE, smoothstep(0.2, 0.75, 0.7 * nn + 0.3 * fine))
    c = mix(c, DIRT, smoothstep(0.56, 0.76, noise2(h, w, 11, 9, 4, 355)) * 0.6)
    crack = smoothstep(0.93, 0.995, 1 - np.abs(2 * noise2(h, w, 7, 7, 3, 358) - 1))
    c = mix(c, SOOT, crack * 0.6)
    eye = np.hypot((s - 0.50) / 0.17, (t - 0.418) / 0.075) + 0.25 * (nn - 0.5)
    nose = np.hypot((s - 0.98) / 0.17, (t - 0.80) / 0.085) + 0.25 * (nn - 0.5)
    hole = np.maximum(smoothstep(1.05, 0.85, eye), smoothstep(1.05, 0.85, nose))
    c = mix(mix(c, DIRT, np.maximum(smoothstep(1.5, 1.0, eye), smoothstep(1.5, 1.0, nose)) * 0.7), (0.012, 0.009, 0.007), hole)
    red = np.maximum(smoothstep(0.030, 0.018, np.abs(s - 0.80 + 0.03 * (nn - 0.5))) * (t > 0.20) * (t < 0.68), smoothstep(0.014, 0.008, np.abs((t * 9) % 1 - 0.5) / 9) * (s > 0.86) * (t < 0.55) * (t > 0.15))
    c = mix(c, (0.36, 0.05, 0.03), red * smoothstep(0.35, 0.5, noise2(h, w, 30, 30, 3, 360)) * 0.85)
    put(K_BEAST, c, nn * 5 + fine - crack * 5 - hole * 9, np.asarray(GLOW, np.float32) * (0.22 * smoothstep(0.55, 0.0, eye))[..., None])
    # Ørerne: rødligt skind med årer og mørk kant.
    _, _, w, h = K_EAR
    e = np.abs(np.linspace(-1, 1, h))[:, None] + np.zeros((1, w))
    nn = noise2(h, w, 9, 9, 4, 365)
    c = mix(SKIN[0], SKIN[1], smoothstep(0.2, 0.8, nn))
    c = mix(c, SKIN[2], smoothstep(0.75, 0.1, e) * 0.55)
    put(K_EAR, c * (1 - 0.35 * smoothstep(0.8, 1.0, e))[..., None], nn * 5)
    # Øjenlågene: rynket, mørk hud med våd kant.
    _, _, w, h = K_LID
    t, s = lines_of(h, w)
    fold = 0.5 + 0.5 * np.sin(t * 24 + 2 * noise2(h, w, 3, 3, 2, 371))
    c = mix(mix(SKIN[0], SKIN[1], 0.35), SKIN[2], 0.15 + 0.3 * fold) * (0.75 + 0.3 * t)[..., None]
    put(K_LID, mix(c, (0.10, 0.04, 0.03), smoothstep(0.14, 0.04, t)), fold * 4)
    # Øjnene.
    _, _, w, h = K_EYE
    ys, xs = (np.mgrid[0:h, 0:w] + 0.5) / h * 2 - 1
    r, a = np.hypot(xs, ys), np.arctan2(ys, xs)
    nn = noise2(h, w, 12, 12, 3, 380)
    c = mix((0.60, 0.50, 0.33), (0.40, 0.09, 0.05), smoothstep(0.30, 0.55, r + 0.05 * np.sin(a * 11 + nn * 9)))
    iris = smoothstep(0.215, 0.175, r)
    c = mix(mix(c, np.minimum(np.asarray(GLOW) * 1.25, 1), iris), (0.01, 0.01, 0.005), smoothstep(0.085, 0.065, r))
    k = 0.85 if SHAMAN else 0.42
    light = np.asarray(GLOW, np.float32) * (k * iris * smoothstep(0.065, 0.10, r))[..., None]
    if SHAMAN:
        light = light + np.asarray(GLOW, np.float32) * (0.12 * smoothstep(0.5, 0.2, r))[..., None]
    put(K_EYE, c, 0.0, light)
    return (new_image(f"T_{TAG}_Hoved", color), new_image(f"T_{TAG}_Hoved_N", normal_map(height, 0.5), noncolor=True), new_image(f"T_{TAG}_Hoved_E", glow))


GEAR = {     # pels, hår (mørk, lys), klæde (mørk, lys), læder (mørk, lys), fjer
    "orc_warrior": {"fur": ((0.040, 0.030, 0.024), (0.341, 0.254, 0.174)), "hair": ((0.018, 0.015, 0.014), (0.115, 0.090, 0.075)), "cloth": ((0.12, 0.03, 0.02), (0.30, 0.08, 0.05)),
                    "leather": ((0.072, 0.046, 0.032), (0.312, 0.196, 0.119)), "feather": ((0.05, 0.05, 0.05), (0.3, 0.28, 0.25))},
    "orc_scout": {"fur": ((0.105, 0.088, 0.070), (0.623, 0.536, 0.420)), "hair": ((0.060, 0.020, 0.012), (0.330, 0.115, 0.050)), "cloth": ((0.085, 0.085, 0.052), (0.235, 0.225, 0.140)),
                  "leather": ((0.087, 0.061, 0.038), (0.377, 0.261, 0.152)), "feather": ((0.045, 0.040, 0.038), (0.460, 0.400, 0.320))},
    "orc_shaman": {"fur": ((0.055, 0.050, 0.048), (0.478, 0.435, 0.384)), "hair": ((0.190, 0.185, 0.175), (0.560, 0.545, 0.505)), "cloth": ((0.095, 0.040, 0.034), (0.290, 0.130, 0.092)),
                   "leather": ((0.072, 0.049, 0.038), (0.290, 0.196, 0.131)), "feather": ((0.020, 0.022, 0.028), (0.560, 0.530, 0.470))},
}[MODEL]


def paint_kit():
    """Læder, jern, pels, stof, hår og fjer; ORM-kortet giver jern og messing deres glans."""
    rng = np.random.default_rng(SEED)
    color, alpha = np.full((ATLAS, ATLAS, 3), GRIME, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height, orm = np.zeros((ATLAS, ATLAS), np.float32), np.zeros((ATLAS, ATLAS, 3), np.float32)
    orm[:] = (1.0, 0.9, 0.0)
    thread_c = (0.36, 0.29, 0.19)

    def put(region, c, hgt, a=1.0, rough=0.9, metal=0.0):
        x, y, w, h = region
        color[y:y + h, x:x + w], height[y:y + h, x:x + w], alpha[y:y + h, x:x + w] = c, hgt, a
        orm[y:y + h, x:x + w, 1], orm[y:y + h, x:x + w, 2] = rough, metal

    def iron(h, w, off, rivets=None):
        """Smedet jern med hammerslag, ridser, rust og slidte kanter."""
        n, m = noise2(h, w, h / 40, w / 40, 4, off), noise2(h, w, h / 7, w / 7, 2, off + 5)
        t, s = lines_of(h, w)
        dent = noise2(h, w, h / 22, w / 22, 1, off + 3)
        c = mix((0.125, 0.120, 0.120), (0.40, 0.385, 0.375), smoothstep(0.2, 0.85, 0.5 * n + 0.3 * m + 0.2 * dent))
        scratch = smoothstep(0.965, 1.0, 1 - np.abs(2 * noise2(h, w, 9, 5, 2, off + 12) - 1)) * smoothstep(0.45, 0.6, n)
        rim = np.minimum(np.minimum(s, 1 - s) * w, np.minimum(t, 1 - t) * h)
        edge = smoothstep(9, 2, rim)
        c = mix(c, (0.56, 0.54, 0.51), np.maximum(scratch * 0.6, edge * 0.75 * smoothstep(0.3, 0.6, m)))
        rust = smoothstep(0.50, 0.68, noise2(h, w, h / 55, w / 55, 5, off + 9)) * (1 - 0.6 * edge)
        c = mix(c, mix((0.095, 0.036, 0.018), (0.29, 0.115, 0.045), m), rust * 0.6)
        hgt = dent * 9 + m * 1.2 + rust * m * 2
        if rivets:
            r = np.hypot(((s * rivets) % 1 - 0.5) / rivets * w, np.minimum(t, 1 - t) * h - 16) / 6.0
            hgt += 9 * np.sqrt(np.clip(1 - r ** 2, 0, 1))
            c = mix(mix(c, (0.03, 0.02, 0.016), smoothstep(1.6, 1.1, r) * smoothstep(0.9, 1.1, r) * 0.9), (0.44, 0.41, 0.37), smoothstep(1.0, 0.7, r) * 0.7)
        return c, hgt, np.clip(0.42 + 0.45 * rust + 0.15 * m, 0, 1), 0.85 * (1 - rust)

    # Læder: støvler, tasker og kogger, med syninger.
    _, _, w, h = T_LEATHER
    t, s = lines_of(h, w)
    c, hgt = leather(h, w, 4, 5, 80, *GEAR["leather"])
    c = mix(c, (0.014, 0.011, 0.009), smoothstep(0.078, 0.066, t))
    c = mix(c, (0.10, 0.077, 0.053), smoothstep(0.35, 0.08, t + 0.2 * (noise2(h, w, 8, 8, 3, 84) - 0.5)) * 0.5)
    for z in (0.30, 0.52, 0.76):
        stripe = smoothstep(0.034, 0.028, np.abs(t - z))
        c, hgt = mix(c, np.asarray(GEAR["leather"][0]) * 0.55, stripe * 0.85), hgt + stripe * 4
        sew = smoothstep(0.35, 0.25, np.abs((s * 26) % 1 - 0.5)) * smoothstep(0.007, 0.004, np.abs(np.abs(t - z) - 0.022))
        c = mix(c, thread_c, sew * 0.8)
    put(T_LEATHER, c, hgt, rough=0.72)
    # Remme og bælte.
    for region, off, studs in ((T_STRAP, 90, 16), (T_BELT, 95, 11)):
        _, _, w, h = region
        t, s = lines_of(h, w)
        c, hgt = leather(h, w, 1.4, 9, off, np.asarray(GEAR["leather"][0]) * 0.8, np.asarray(GEAR["leather"][1]) * (0.75 if studs == 16 else 0.95))
        rim = np.minimum(t, 1 - t)
        sew = smoothstep(0.05, 0.03, np.abs(rim - 0.16)) * smoothstep(0.35, 0.25, np.abs((s * 44) % 1 - 0.5))
        c = mix(mix(c, thread_c, sew * 0.8), np.asarray(GEAR["leather"][1]) * 1.35, smoothstep(0.08, 0.02, rim) * 0.6)
        r = np.hypot(((s * studs) % 1 - 0.5) / studs * w, (t - 0.5) * h) / (8 if studs == 16 else 10)
        stud = smoothstep(1.0, 0.85, r)
        c = mix(mix(c, (0.02, 0.014, 0.010), smoothstep(1.5, 1.0, r) * 0.8), (0.40, 0.36, 0.30), stud)
        put(region, c, hgt + sew * 2 + 10 * np.sqrt(np.clip(1 - r ** 2, 0, 1)), rough=0.72 - 0.3 * stud, metal=0.8 * stud)
    # Flige: læder med en smedet plade (shamanens er malet med tegn).
    _, _, w, h = T_PANEL
    t, s = lines_of(h, w)
    c, hgt = leather(h, w, 5, 4, 30, *GEAR["leather"])
    edge = np.minimum(np.minimum(s, 1 - s) * w, t * h)
    sew = smoothstep(3.2, 1.6, np.abs(edge - 13)) * smoothstep(0.35, 0.25, np.abs(((s * w + t * h) / 13) % 1 - 0.5))
    c, hgt = mix(c, thread_c, sew * 0.85), hgt + sew * 2.5
    rough, metal = np.full((h, w), 0.75, np.float32), np.zeros((h, w), np.float32)
    if SHAMAN:
        # Hvide tegn: øje, sol og takker.
        r = np.hypot((s - 0.5) * w, (t - 0.42) * h)
        ang = np.arctan2((t - 0.42) * h, (s - 0.5) * w)
        sign = np.maximum(smoothstep(4.5, 3, np.abs(r - 46)), smoothstep(13, 11, r))
        sign = np.maximum(sign, smoothstep(0.17, 0.10, np.abs((ang / (2 * math.pi) * 12) % 1 - 0.5)) * (r > 56) * (r < 80))
        zig = np.abs(((s * 5) % 1) - 0.5) * 34
        for z in (0.12, 0.74, 0.82):
            sign = np.maximum(sign, smoothstep(4.5, 3, np.abs(t * h - z * h - zig + 8)))
        c = mix(c, PAINT, sign * smoothstep(0.34, 0.50, noise2(h, w, 40, 32, 3, 44)) * 0.9)
    else:
        for z0, z1 in ((0.13, 0.46), (0.50, 0.83)):
            y0, y1 = int(z0 * h), int(z1 * h)
            x0, x1 = int(0.14 * w), int(0.86 * w)
            ci, hi, ri, mi = iron(y1 - y0, x1 - x0, 60 + z0 * 40, 4)
            c[y0:y1, x0:x1], hgt[y0:y1, x0:x1], rough[y0:y1, x0:x1], metal[y0:y1, x0:x1] = ci, hi + 8, ri, mi
    c = mix(c, (0.045, 0.032, 0.024), smoothstep(0.75, 1.0, t) * 0.5)
    a = (t < 1 - 0.10 * noise2(1, w, 1, 9, 3, 70)[0][None, :]).astype(np.float32)
    put(T_PANEL, c, hgt, attached(a, 0), rough, metal)
    # Groft stof med folder, border og flosset kant.
    _, _, w, h = T_CLOTH
    t, s = lines_of(h, w)
    _, hgt, stain = weave(h, w, rng, 400, 5, 5)
    fold = noise2(h, w, 2.5, 16, 2, 407)
    c = mix(*GEAR["cloth"], smoothstep(0.2, 0.8, 0.5 * stain + 0.5 * fold)) * (0.75 + 0.45 * rng.random((h // 2 + 1, w // 2 + 1)).repeat(2, 0).repeat(2, 1)[:h, :w])[..., None]
    zig = np.abs(((s * 14) % 1) - 0.5) * 0.045
    trim = np.maximum(smoothstep(0.010, 0.006, np.abs(t - 0.72 - zig)), smoothstep(0.006, 0.003, np.abs(np.abs(t - 0.742) - 0.042)))
    c = mix(c, np.asarray(PAINT if SHAMAN else (0.42, 0.36, 0.24)) * 0.8, trim * smoothstep(0.35, 0.55, noise2(h, w, 40, 40, 2, 411)) * 0.8)
    c = mix(c, GRIME, smoothstep(0.45, 1.05, t + 0.6 * (stain - 0.5)) * 0.8)
    a = (t < fray(h, w, rng, 0.22, 403)[None, :]).astype(np.float32)
    hole = noise2(h, w, 9, 9, 3, 409) + 0.16 * t
    put(T_CLOTH, c, hgt, attached(a * (hole < 0.80), 0), 0.95)
    # Pels: totter med lyse spidser, længst i midten af hver tot.
    _, _, w, h = T_FUR
    t, s = lines_of(h, w)
    bend = 7 * np.sin(t * 5 + s * 9) + 12 * (noise2(h, w, 3, 6, 2, 430) - 0.5)
    xs = np.clip((np.arange(w)[None, :] + bend * t).astype(int), 0, w - 1)
    strand = np.repeat(rng.random(w // 2 + 1), 2)[:w][xs]
    tuft_p = s * 13 + 0.35 * np.sin(s * 17) + bend * t / w * 13
    tuft = np.abs(tuft_p % 1 - 0.5) * 2
    which = np.floor(tuft_p).astype(int) % 64
    length = 0.70 + 0.28 * LATTICE[which, SEED, 3]
    a = (t < length * (1 - 0.42 * tuft ** 1.5) - 0.14 * strand).astype(np.float32)
    shade_ = 0.45 + 0.55 * smoothstep(0.0, 0.55, t) - 0.35 * tuft * smoothstep(0.2, 0.7, t)
    c = mix(*GEAR["fur"], np.clip(0.75 * strand ** 1.4 + 0.45 * smoothstep(0.35, 0.95, t) - 0.10 * tuft, 0, 1)) * np.clip(shade_, 0.25, 1)[..., None]
    c = mix(c, (0.06, 0.045, 0.03), smoothstep(0.55, 0.75, noise2(h, w, 5, 7, 3, 437)) * 0.4)
    put(T_FUR, c, strand * 4 - tuft * 5, attached(a, 0), 0.95)
    # Hår i fire baner.
    for k in range(4):
        region = column(T_HAIR, k, 4)
        _, _, w, h = region
        t, s = lines_of(h, w)
        strand = np.repeat(rng.random((1, w // 2)), 2, 1) + np.zeros((h, 1))
        length = np.repeat(rng.random(w // 2), 2) * 0.35 + 0.68
        wave = noise2(h, w, 5, 9, 3, 450 + 9 * k)
        a = (t < length[None, :]) * (smoothstep(0.66, 0.56, wave + 0.10 * strand - 0.14 * (1 - t)) > 0.5) * (np.minimum(s, 1 - s) > 0.02 + 0.16 * t * wave)
        put(region, mix(*GEAR["hair"], strand * 0.8 + 0.1) * (0.60 + 0.55 * wave)[..., None], strand * 3, a, 0.75)
    _, _, w, h = T_BRAID
    t, s = lines_of(h, w)
    ply = np.abs(((t * 6 + 0.9 * np.abs(s - 0.5)) % 1) - 0.5) * 2
    c = mix(GEAR["hair"][0], GEAR["hair"][1], (1 - ply) * 0.75) * (0.7 + 0.5 * np.repeat(rng.random((h, w // 2 + 1)), 2, 1)[:, :w])[..., None]
    put(T_BRAID, c, (1 - ply) * 9, rough=0.75)
    _, _, w, h = T_COMB
    t, s = lines_of(h, w)
    strand = np.repeat(rng.random((1, w // 2)), 2, 1) + np.zeros((h, 1))
    put(T_COMB, mix(*GEAR["hair"], np.clip(0.8 * strand + 0.5 * t - 0.15, 0, 1)) * (0.55 + 0.6 * t)[..., None], strand * 5, rough=0.75)
    # Reb og træ.
    _, _, w, h = T_ROPE
    ys, xs = np.mgrid[0:h, 0:w]
    ply = 0.5 + 0.5 * np.sin(2 * math.pi * (ys / 26 + xs / w * 1.5))
    put(T_ROPE, mix((0.07, 0.05, 0.032), (0.38, 0.30, 0.19), ply * 0.85) * (0.7 + 0.5 * rng.random((h, w, 1))), ply * 6)
    _, _, w, h = T_WOOD
    grain = noise2(h, w, 5, 24, 3, 470)
    put(T_WOOD, mix((0.13, 0.085, 0.05), (0.36, 0.26, 0.16), grain), grain * 4, rough=0.8)
    # Viklinger: strimler af snavset lærred.
    _, _, w, h = T_WRAP
    c, hgt, stain = weave(h, w, rng, 480, 5, 6)
    t, s = lines_of(h, w)
    lap = (t * 9 + 0.35 * np.sin(s * 7)) % 1
    c = mix(c * 0.82, GRIME, np.clip(smoothstep(0.22, 0.0, lap) * 0.8 + smoothstep(0.45, 0.72, stain) * 0.65, 0, 0.92))
    put(T_WRAP, c, hgt + lap * 7)
    # Fjer med skaft, tværstriber og hak.
    for k in range(2):
        region = column(T_FEATHER, k, 2)
        _, _, w, h = region
        t, s = lines_of(h, w)
        off = np.abs(s - 0.5) * 2
        barb = np.repeat(rng.random((h // 3 + 1, 1)), 3, 0)[:h] + np.zeros((1, w))
        prof = 0.85 * np.sin(np.clip(t * 1.02, 0, 1) ** 0.65 * math.pi) ** 0.55 * smoothstep(0.08, 0.2, t)
        slit = smoothstep(0.80, 0.84, noise2(h, w, 16, 2, 2, 490 + k) + 0.25 * off)
        a = ((off < prof * (0.86 + 0.2 * barb)) & (slit < 0.5)) | (off < 0.055)
        bands = smoothstep(0.35, 0.55, 0.5 + 0.5 * np.sin(2 * math.pi * (t * 5 - 0.5 * off)))
        c = mix(*GEAR["feather"], (bands if k == 0 else smoothstep(0.66, 0.60, t)) * 0.85) * (0.75 + 0.35 * barb)[..., None]
        put(region, mix(c, (0.62, 0.55, 0.42), smoothstep(0.06, 0.03, off)), barb * 2 + smoothstep(0.08, 0.02, off) * 4, a.astype(np.float32), 0.7)
    _, _, w, h = T_IRON
    for k in range(3):
        ci, hi, ri, mi = iron(h // 3, w, 10 + 40 * k, 6)
        put((T_IRON[0], T_IRON[1] + k * h // 3, w, h // 3), ci, hi, rough=ri, metal=mi)
    _, _, w, h = T_BRASS
    n = noise2(h, w, 6, 8, 4, 130)
    put(T_BRASS, mix((0.21, 0.13, 0.05), (0.66, 0.47, 0.20), n), n * 3, rough=0.42, metal=0.8)
    return (new_image(f"T_{TAG}_Udstyr", color, alpha), new_image(f"T_{TAG}_Udstyr_N", normal_map(height, 0.5), noncolor=True), new_image(f"T_{TAG}_Udstyr_ORM", orm, noncolor=True))


def orm_nodes(mat, img):
    """Ruhed (G) og metal (B) fra ét kort, som glTF pakker det."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex, sep = nt.nodes.new("ShaderNodeTexImage"), nt.nodes.new("ShaderNodeSeparateColor")
    tex.image = img
    nt.links.new(tex.outputs["Color"], sep.inputs[0])
    nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])


def main():
    start(MODEL)
    body = bpy.data.objects["SuperHero_Male"]
    for name in ("Eyes", "Eyebrows"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    body.name = body.data.name = "Krop"
    images = base_images()
    weld(body)
    decimate(body, {"orc_warrior": 0.62, "orc_scout": 0.60, "orc_shaman": 0.48}[MODEL])
    shape_body(body)
    place = head_place()
    near, surf, ws = NearWeights(body), Surface(body, 0.40), weights_of(body)
    m = {k: flat_material(f"{TAG}_{k}", (0.3, 0.3, 0.3)) for k in ("skin", "bone", "kit")}
    # Hovedet væk først, så kraven måles på skuldrene og halsen og ikke på grundkroppens hage.
    kit_obs, bone_obs = {"orc_warrior": warrior_kit, "orc_scout": scout_kit, "orc_shaman": shaman_kit}[MODEL](body, near, surf, ws, place, m)
    claw_ob = claws(m["bone"], body, warp, K_CLAW, 0.026, 0.022, (0.0078, 0.0066, 0.0042), toes=not WARRIOR)
    tooth_ob, ring_ob = teeth(m["bone"], m["kit"], place)
    bone_obs += [head(m["bone"], near, place), ears(m["bone"], place), eyes(m["bone"], place), tooth_ob, claw_ob]
    if ring_ob:
        kit_obs.append(ring_ob)
    gone = {v.index for v in body.data.vertices if ws[v.index].get("Head", 0) > 0.55 or (WARRIOR and (body.matrix_world @ v.co).z < 0.34 and abs((body.matrix_world @ v.co).x) < 0.4)}
    drop_faces(body, lambda v: v.index in gone)
    if FASE >= 2:
        parts = [body, *bone_obs, *kit_obs]
        color, normal, glow = paint_kod(place)
        kit_c, kit_n, kit_orm = paint_kit()
        mats = (([body], painted_material(f"{TAG}_Hud", *paint_body(body, images), rough=0.62)),
                (bone_obs, painted_material(f"{TAG}_Hoved", color, normal, glow, rough=0.58)),
                (kit_obs, painted_material(f"{TAG}_Udstyr", kit_c, kit_n, rough=0.9, clip=True)))
        orm_nodes(mats[2][1], kit_orm)
        shade(parts, reach=0.11, floor=0.52)
        for obs, mat in mats:
            multiply_shade(mat)
            for ob in obs:
                for poly in ob.data.polygons:
                    poly.material_index = 0
                ob.data.materials.clear()
                ob.data.materials.append(mat)
    eye_z = place(EYE)
    finish("15.000", (eye_z.z - 0.01, eye_z.y + 0.06, 0.50 if not SHAMAN else 0.95))


main()

"""Bygger ghulen (ligæderen i Katakombegangen) ud fra grundfilens Superhero-krop.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_ghoul.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/ghoul.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--" (se monster_kit.py): --fase 1, --render F, --pose skridt|slag, --no-save

Et menneske, der har ædt lig, til det ikke var et menneske mere: udtæret og krumbøjet med opsvulmet mave, kæben
hægtet af og kinderne flænget op, ribben og rygtappe ude gennem huden, venstre underarm gnavet ned til knoglerne og
bylder fulde af gift på højre side. Hovedet er en formel (`head_sdf`) som kraniet i build_bone_colossus.py; kroppen
er grundkroppen, formet og gravet ud i sårene. Skelettet røres ikke,
og af kroppens vægte kun fingrenes (`stiffen_fingers`).
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monster_kit import *  # noqa: E402,F403

SEED = 7
RND = random.Random(SEED)
BUDGET = "20.000"

# Teksturfelter (x, y, bredde, højde) på 1024 px: kroppen har sit eget atlas, K_ er kød og ben, T_ er stof og hår.
H_BODY = (0, 0, 1024, 1024)
K_HEAD, K_BONE, K_TOOTH = (0, 0, 640, 640), (640, 0, 256, 512), (896, 0, 128, 256)
K_CLAW, K_GUT, K_BOIL = (896, 256, 128, 256), (640, 512, 384, 256), (640, 768, 256, 256)
K_SKULL, K_EYE, K_EAR = (0, 640, 384, 384), (896, 768, 128, 128), (384, 640, 256, 384)
T_RAG, T_HAIR, T_ROPE = (0, 0, 640, 1024), (640, 0, 256, 1024), (896, 0, 128, 1024)

# --- Kroppen -------------------------------------------------------------------------

THICK = {
    "pelvis": (0.86, 0.84), "spine_01": (0.80, 0.82), "spine_02": (0.78, 0.82), "spine_03": (0.88, 0.84),
    "neck_01": (0.72, 0.8), "clavicle": (0.86, 0.8), "upperarm_l": (0.56, 0.56), "lowerarm_l": (0.58, 0.58),
    "upperarm_r": (0.80, 0.80), "lowerarm_r": (0.96, 0.96), "hand": (1.02, 1.02), "thumb": (0.9, 0.9), "index": (0.9, 0.9),
    "middle": (0.9, 0.9), "ring": (0.9, 0.9), "pinky": (0.9, 0.9), "thigh": (0.60, 0.62), "calf": (0.62, 0.62),
    "foot": (0.9, 0.95), "ball": (0.95, 1.0),
}
ARM_K, FINGER_K, THUMB_K = 0.13, 0.5, 0.3   # hvor meget længere arme, fingre og tommel gøres
LEAN, DROP, BELLY = 0.25, 0.115, 0.105


def thin(p, bone):
    k = THICK.get(bone) or THICK.get(bone.split("_")[0])
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    s = max(0.0, min(1.0, (p - h).dot(d) / max(d.length_squared, 1e-9)))
    axis = h + d * s
    r = p - axis
    if bone.startswith(("pelvis", "spine", "neck")):
        return axis + Vector((r.x * k[0], r.y * k[1], r.z))
    u = d.normalized()
    along = u * r.dot(u)
    return axis + along + (r - along) * k[0]


def posture(q):
    lean = smooth01(1.0, 1.7, q.z)
    return Vector((0, -LEAN * lean, -DROP * lean))


def warp(p, ws):
    """Et punkt på grundkroppen med vægtene ws -> samme punkt på ghulen."""
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        part = bone.split("_")[0]
        r = thin(p, bone)
        if part in FINGERS:
            h = bone_world(f"{part}_01_{bone[-1]}")[0]
            u = (bone_world(f"{part}_03_{bone[-1]}")[1] - h).normalized()
            r += u * max(0.0, (r - h).dot(u)) * (THUMB_K if part == "thumb" else FINGER_K)
        if part in FINGERS + ("upperarm", "lowerarm", "hand"):
            sh = bone_world(f"upperarm_{bone[-1]}")[0]
            u = (bone_world(f"lowerarm_{bone[-1]}")[1] - sh).normalized()
            r += u * max(0.0, (r - sh).dot(u)) * ARM_K
        q += r * (w / total)
    torso = sum(w for b, w in ws.items() if b.startswith(("pelvis", "spine"))) / total
    front = smooth01(0.03, -0.07, p.y) * torso
    # Maven er spændt som en tromme og hænger; lige over den falder brystkassen ind.
    q.y -= BELLY * bump(p.z, 1.075, 0.085) * front * smooth01(0.24, 0.03, abs(p.x))
    q.z -= 0.022 * bump(p.z, 1.05, 0.08) * front
    q.x *= 1 + 0.10 * bump(p.z, 1.07, 0.09) * torso
    q.y += 0.035 * bump(p.z, 1.235, 0.05) * front * smooth01(0.16, 0.05, abs(p.x))
    hump = bump(p.z, 1.44, 0.10) * smooth01(-0.01, 0.09, p.y) * smooth01(0.26, 0.08, abs(p.x))
    q += posture(p) + Vector((-0.012 * hump, 0.065 * hump, 0.035 * hump))
    # Højre skulder er løftet og hævet af bylder.
    if p.x < -0.1:
        q += Vector((-0.012, 0.01, 0.022)) * bump(p.z, 1.45, 0.09) * smooth01(-0.1, -0.2, p.x)
    return q


def shape_body(body):
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    ws = weights_of(body)
    for v, w in zip(body.data.vertices, ws):
        v.co = inv @ warp(mw @ v.co, w)
    body.data.update()
    relax(body, lambda p: smooth01(0.86, 0.95, p.z) * smooth01(1.56, 1.48, p.z) * smooth01(0.34, 0.24, abs(p.x)), 3)


def drop_parts(body):
    """Hovedet erstattes af formlen, og venstre underarm er gnavet til knoglerne."""
    ws = weights_of(body)
    h, t = [warp(p, {"lowerarm_l": 1.0}) for p in bone_world("lowerarm_l")]
    d = t - h

    def gone(v):
        w, p = ws[v.index], body.matrix_world @ v.co
        if w.get("Head", 0) > 0.55:
            return True
        s = (p - h).dot(d) / d.length_squared
        ragged = 0.05 * math.sin(p.y * 170) + 0.04 * math.sin(p.x * 230)
        return w.get("lowerarm_l", 0) > 0.45 and 0.20 + ragged < s < 0.86 + ragged
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(gone(v) for v in f.verts)], context="FACES")
    bm.to_mesh(body.data)
    bm.free()


WOUNDS, BOILS = {}, []


# Sår: (omtrentlig midte, som place_wounds flytter ud på den formede krop, retning ind i kroppen, bredde, højde, dybde).
def wounds():
    return WOUNDS


def place_wounds(tree):
    raw = {
        "ribben": (Vector((0.085, -0.15, 1.285)), Vector((-0.35, 1, 0)), 0.075, 0.085, 0.036),
        "mave": (Vector((-0.045, -0.215, 1.04)), Vector((0.2, 1, 0.1)), 0.030, 0.062, 0.030),
        "laar": (Vector((0.135, -0.04, 0.80)), Vector((-0.5, 1, 0)), 0.034, 0.075, 0.016),
        "ryg": (Vector((-0.10, 0.13, 1.28)), Vector((0.3, -1, 0)), 0.045, 0.06, 0.018),
    }
    for name, (c, d, wide, high, depth) in raw.items():
        c = c + posture(c)
        hit = tree.ray_cast(c - d.normalized() * 0.4, d.normalized())
        WOUNDS[name] = (hit[0] if hit[0] else c, d, wide, high, depth)


def wound_amount(p, name):
    c, d, wide, high, _ = wounds()[name]
    r = p - c
    if r.dot(d.normalized()) > 0.10 or r.dot(d.normalized()) < -0.10:
        return 0.0
    side = d.cross(Vector((0, 0, 1))).normalized()
    a = math.atan2(r.z, r.dot(side))
    k = math.hypot(r.dot(side) / wide, r.z / high) + 0.13 * math.sin(a * 5 + 1) + 0.08 * math.sin(a * 9)
    return smooth01(1.12, 0.82, k)


def dig(body):
    inv = body.matrix_world.inverted()
    for v in body.data.vertices:
        p = body.matrix_world @ v.co
        for name, (_, d, _, _, depth) in wounds().items():
            a = wound_amount(p, name)
            if a > 0:
                p = p + d.normalized() * depth * a
        v.co = inv @ p
    body.data.update()


# --- Hovedet --------------------------------------------------------------------------

HEAD_SIZE = 1.12


def mouth_sdf(q):
    return blend(ellipsoid(q, (0, -0.088, -0.100), (0.042, 0.075, 0.026)), capsule(q, (0.030, -0.078, -0.094), (0.068, -0.020, -0.066), 0.013), 0.01)


def socket_sdf(q):
    return ellipsoid(q, (0.031, -0.096, -0.014), (0.0205, 0.038, 0.0175))


def nose_sdf(q):
    return blend(ellipsoid(q, (0.0068, -0.100, -0.050), (0.0062, 0.028, 0.0125)), ellipsoid(q, (0.0, -0.100, -0.040), (0.005, 0.026, 0.010)), 0.004)


def head_sdf(p):
    """Ghulens hoved: kranie under stram hud, åben kæbe, flængede kinder og hul, hvor næsen sad."""
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, 0.022, 0.024), (0.068, 0.096, 0.074))
    d = blend(d, capsule(q, (0, 0.035, -0.04), (0, 0.065, -0.17), 0.043), 0.03)
    d = blend(d, box(q, (0, -0.058, -0.043), (0.024, 0.028, 0.018), 0.016), 0.028)
    d = blend(d, capsule(q, (0.010, -0.082, 0.006), (0.050, -0.062, 0.016), 0.012), 0.014)
    d = blend(d, capsule(q, (0.044, -0.066, -0.032), (0.068, -0.004, -0.024), 0.010), 0.013)
    jaw = capsule(q, (0.058, 0.004, -0.048), (0.054, -0.022, -0.124), 0.0125)
    jaw = blend(jaw, capsule(q, (0.054, -0.022, -0.124), (0.023, -0.088, -0.146), 0.0135), 0.012)
    jaw = blend(jaw, capsule(q, (0.023, -0.088, -0.146), (0.0, -0.096, -0.148), 0.0145), 0.010)
    jaw = blend(jaw, ellipsoid(q, (0, -0.035, -0.140), (0.046, 0.055, 0.013)), 0.012)
    d = blend(d, jaw, 0.012)
    # To strenge hud, der stadig holder kinden.
    d = carve(d, mouth_sdf(q), 0.005)
    d = np.minimum(d, capsule(q, (0.0535, -0.052, -0.060), (0.0515, -0.046, -0.122), 0.0032))
    d = np.minimum(d, capsule(q, (0.0595, -0.036, -0.050), (0.0545, -0.036, -0.122), 0.0026))
    d = carve(d, ellipsoid(q, (0.080, -0.050, 0.010), (0.016, 0.028, 0.026)), 0.012)
    d = carve(d, socket_sdf(q), 0.006)
    d = carve(d, nose_sdf(q), 0.004)
    # Rynker over panden og knuder på issen, forskellige på de to sider.
    x, y, z = p[..., 0], p[..., 1], p[..., 2]
    d = d - 0.0022 * np.sin(z * 420 + 3 * np.sin(x * 60)) * np.exp(-((z - 0.040) / 0.018) ** 2) * (y < -0.02)
    return d - 0.004 * np.exp(-(((x + 0.035) / 0.016) ** 2 + ((y - 0.0) / 0.02) ** 2 + ((z - 0.09) / 0.02) ** 2)) * 2


def head_place():
    """Fra hovedets egne mål til figuren."""
    c = warp(Vector((0, 0.005, 1.712)), HEAD)
    turn = Matrix.Rotation(math.radians(5), 3, "Y") @ Matrix.Rotation(math.radians(7), 3, "X")
    return lambda q: c + turn @ (Vector(q) * HEAD_SIZE)


def head(mat, near, place):
    az = (0, 4, 8, 12, 17, 22, 27, 32, 37, 43, 50, 58, 67, 78, 92, 110, 132, 156, 180)
    pol = (0, 18, 34, 46, 55, 62, 68, 73, 78, 83, 88, 93, 98, 103, 108, 112, 116, 120, 124, 128, 132, 136, 140, 145, 151, 158, 168, 180)
    v, f, uv = head_template(az, pol, lambda s, t: star_points(s, t, head_sdf), K_HEAD)
    n = 2 * len(az) - 1
    for ring in (range(n), range(len(v) - n, len(v))):
        mid = sum((v[i] for i in ring), Vector()) / n
        for i in ring:
            v[i] = mid
    b = Builder()
    low = place((0, 0.05, -0.10)).z

    def w(p):
        t = smooth01(low + 0.02, low - 0.06, p.z) * smooth01(-0.16, -0.09, p.y)
        out = {k: x * t for k, x in near(p).items()}
        out["Head"] = out.get("Head", 0) + 1 - t
        return out
    b.add([place(q) for q in v], f, w, uv)
    return b.build("Hoved", mat, close=True)


def teeth(mat, place):
    """Uens rækker: menneskets egne tænder og lange nåle, der er vokset ud imellem dem."""
    b = Builder()

    def row(path, n, up, size):
        for k in range(n):
            t = 2 * (k + 0.5) / n - 1
            a = abs(t) * (len(path) - 1)
            i = min(int(a), len(path) - 2)
            p = Vector(path[i]).lerp(Vector(path[i + 1]), a - i)
            p.x *= 1 if t > 0 else -1
            if RND.random() < 0.10:
                continue
            needle = RND.random() < 0.55
            length = size * (RND.uniform(1.0, 1.75) if needle else RND.uniform(0.5, 0.75))
            r = 0.0027 if needle else 0.0040
            lean = Vector((RND.uniform(-0.25, 0.25), RND.uniform(-0.35, 0.1), up)).normalized()
            tip = p + lean * length
            mid = p.lerp(tip, 0.55) + Vector((0, -0.0015, 0))
            v, f = spike([place(q) for q in (p - lean * 0.005, mid, tip)], [r * HEAD_SIZE, r * 0.85], 4)
            b.add(v, f, HEAD, spike_uvs([0, 0], 4, K_TOOTH))
    row([(0, -0.099, -0.076), (0.020, -0.096, -0.076), (0.040, -0.078, -0.070), (0.058, -0.045, -0.060)], 22, -1, 0.021)
    row([(0, -0.099, -0.135), (0.020, -0.092, -0.134), (0.040, -0.062, -0.124), (0.051, -0.036, -0.114)], 20, 1, 0.022)
    return b.build("Taender", mat, smooth=False)


def tongue(mat, place):
    """En alt for lang tunge, der hænger ud over underkæben."""
    path = [(0.004, -0.030, -0.120), (0.008, -0.070, -0.112), (0.014, -0.104, -0.116), (0.020, -0.122, -0.140), (0.022, -0.122, -0.172),
            (0.026, -0.116, -0.204), (0.020, -0.114, -0.232), (0.016, -0.118, -0.252)]
    rows = []
    for i, p in enumerate(path):
        t = i / (len(path) - 1)
        d = (Vector(path[min(i + 1, 7)]) - Vector(path[max(i - 1, 0)])).normalized()
        n = d.cross(Vector((1, 0, 0))).normalized()
        wide, flat = 0.0165 * (1 - 0.75 * t ** 2), 0.0055 * (1 - 0.5 * t)
        rows.append([place(Vector(p) + Vector((1, 0, 0)) * math.cos(a) * wide + n * math.sin(a) * flat * (0.5 if abs(math.cos(a)) < 0.3 and math.sin(a) > 0 else 1))
                     for a in (2 * math.pi * k / 8 for k in range(9))])
    v, f = grid(rows)
    b = Builder()
    b.add(v, f, HEAD, grid_uvs(rows, K_GUT, swap=True))
    return b.build("Tunge", mat, close=True)


def ears(mat, place):
    """Rådne, spidse ører; det venstre er bidt over."""
    b = Builder()
    for sx in (-1, 1):
        rows = []
        for r in range(7):
            t = r / 6
            if sx > 0 and t > 0.62:
                break
            wide = 0.020 * (1 - t) ** 0.7 * (0.75 + 0.6 * math.sin(min(1, t * 2.2) * math.pi / 2))
            c = Vector((0.066 + 0.030 * t, 0.012 + 0.050 * t, -0.016 + 0.055 * t))
            rows.append([place(((c.x + 0.008 * s * s) * sx, c.y + s * wide, c.z + 0.004 * math.sin(s * 4 + r) * (c.z > 0)))
                         for s in (-1, -0.5, 0, 0.5, 1)])
        v, f = grid(rows)
        b.add(v, f, HEAD, grid_uvs(rows, K_EAR, swap=True))
    return b.build("Oerer", mat)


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


def eyes_and_bile(mat, body, near, surf_tree, place):
    """Ét stirrende øje (det andet er ædt) og klynger af bylder på højre skulder, ryg og arm."""
    b = Builder()
    sphere(b, place((-0.0305, -0.070, -0.014)), 0.0165 * HEAD_SIZE, HEAD, K_EYE, 12, 8)
    spots = [(Vector((-0.20, 0.06, 1.46)), 0.075, 13, 0.021), (Vector((-0.09, 0.16, 1.40)), 0.07, 8, 0.016),
             (Vector((-0.36, 0.07, 1.27)), 0.06, 7, 0.015), (Vector((-0.08, -0.17, 1.14)), 0.05, 5, 0.011), (Vector((0.10, 0.12, 1.12)), 0.05, 5, 0.012)]
    for c, spread, n, size in spots:
        c = c + posture(c)
        for k in range(n):
            q = c + Vector((RND.gauss(0, spread * 0.55), RND.gauss(0, spread * 0.45), RND.gauss(0, spread * 0.55)))
            hit = surf_tree.find_nearest(q)
            r = size * RND.uniform(0.45, 1.15)
            p = hit[0] + hit[1] * r * 0.30
            sphere(b, p, r, near(p), K_BOIL, 7, 5, hit[1].normalized())
            BOILS.append((p, r))
    return b.build("Bylder", mat, close=True)


def bones(mat, near, place, body):
    """Ribben i såret, rygtappe gennem huden, underarmens to knogler og knækkede ender."""
    b = Builder()
    c, d, wide, high, depth = wounds()["ribben"]
    for k in range(5):
        z = c.z + high * (0.72 - 0.36 * k)
        half = wide * 1.15 * math.sqrt(max(0.15, 1 - ((z - c.z) / (high * 1.15)) ** 2))
        path = []
        for i in range(6):
            s = -1 + 2 * i / 5
            side = Vector((1, 0.35, 0)).normalized()
            p = c + side * s * half + Vector((0, 0, z - c.z + 0.014 * s))
            path.append(p + d.normalized() * (0.012 + 0.018 * s * s))
        broken = k == 2
        if broken:
            path = path[:4]
        radii = [0.0072 * (1 + 0.2 * math.sin(i * 2 + k)) for i in range(len(path) - 1)]
        v, f = spike(path, radii, 6)
        b.add(v, f, near(c), spike_uvs(radii, 6, K_BONE))
    tree = Surface(body, 0.4).tree
    for k in range(11):
        z = 1.50 - 0.052 * k
        x = -0.004 * math.sin(k)
        hit = tree.ray_cast(Vector((x, 1, z)), Vector((0, -1, 0)))
        if hit[0]:
            size = 0.052 * bump(z, 1.40, 0.16) + 0.012
            p = hit[0]
            path = [p + Vector((0, -0.012, 0)), p + Vector((0, size * 0.5, 0.004)), p + Vector((RND.uniform(-0.004, 0.004), size, -0.010))]
            v, f = spike(path, [0.0125, 0.008], 6)
            b.add(v, f, near(p), spike_uvs([0, 0], 6, K_BONE))
    h, t = [warp(q, {"lowerarm_l": 1.0}) for q in bone_world("lowerarm_l")]
    u, w = frame(t - h)
    ws = {"lowerarm_l": 1.0}
    for off, r, bow in ((u * 0.012, 0.0095, w * 0.008), (u * -0.012, 0.0078, w * -0.010)):
        path = [h.lerp(t, s) + off * (1 + 0.3 * math.cos(s * 6)) + bow * math.sin(math.pi * s) for s in (0.02, 0.14, 0.3, 0.5, 0.7, 0.88, 1.0)]
        radii = [r * 1.35, r * 1.15, r * 0.9, r * 0.85, r * 0.95, r * 1.3]
        v, f = spike(path, radii, 7)
        b.add(v, f, ws, spike_uvs(radii, 7, K_BONE))
    return b.build("Knogler", mat)


def flesh(mat, near):
    """Sener om den gnavede underarm og tarmen, der buler ud af maven."""
    b = Builder()

    def tube(path, r, ws, region, sides=6, swell=0.0):
        rows = []
        for i, p in enumerate(path):
            d = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
            u, w = frame(d)
            k = r * (1 + swell * math.sin(i * 2.4))
            rows.append([p + (u * math.cos(2 * math.pi * j / sides) + w * math.sin(2 * math.pi * j / sides)) * k for j in range(sides + 1)])
        v, f = grid(rows)
        b.add(v, f, ws, grid_uvs(rows, region, swap=True))
    h, t = [warp(q, {"lowerarm_l": 1.0}) for q in bone_world("lowerarm_l")]
    u, w = frame(t - h)
    for k, (a, s0, s1, r) in enumerate(((0.4, 0.08, 0.95, 0.0045), (2.2, 0.1, 0.72, 0.0055), (3.9, 0.15, 0.98, 0.0035), (5.2, 0.05, 0.6, 0.005))):
        path = []
        for i in range(6):
            s = s0 + (s1 - s0) * i / 5
            ang = a + 0.8 * s
            sag = 0.017 + 0.006 * math.sin(i * 1.9 + k)
            path.append(h.lerp(t, s) + (u * math.cos(ang) + w * math.sin(ang)) * sag)
        tube(path, r, {"lowerarm_l": 1.0}, K_GUT, 5)
    c = wounds()["mave"][0]
    loops = []
    for i in range(22):
        s = i / 21
        loops.append(c + Vector((0.024 * math.sin(s * 13), -0.006 - 0.016 * math.sin(math.pi * min(1, s * 1.4)) - 0.006 * math.cos(s * 13), 0.045 - 0.10 * s)))
    # En løkke er faldet ud og hænger.
    loops += [c + Vector(q) for q in ((0.004, -0.016, -0.085), (-0.012, -0.018, -0.125), (-0.020, -0.012, -0.165), (-0.006, -0.010, -0.190),
                                      (0.012, -0.010, -0.165), (0.016, -0.004, -0.115), (0.014, 0.012, -0.070))]
    tube(loops, 0.0125, {"pelvis": 0.5, "spine_01": 0.5}, K_GUT, 7, 0.14)
    return b.build("Koed", mat, close=True)


def rags(mat, surf):
    """Resterne af et ligklæde om hofterne: en flap for og en bag i laser."""
    b = Builder()
    legs = leg_weights(0.96, 0.1)
    for front, a0, a1, length in ((1, -0.75, 0.60, 0.30), (0, 2.1, 4.2, 0.42)):
        rows, cols = 12, 10
        pts = []
        for r in range(rows + 1):
            t = r / rows
            row = []
            for c in range(cols + 1):
                a = a0 + (a1 - a0) * c / cols
                z = 0.955 - 0.03 * (front and math.cos(a)) - length * t
                rad = surf.radius(a, max(z, 0.93), 0.02, 0.13) + 0.012 + 0.020 * t * math.sin(c * 1.9 + front + 1.5 * t)
                rad = max(rad, 0.135 * smooth01(0.0, 0.3, t))
                row.append(Vector((math.sin(a) * rad, 0.02 - math.cos(a) * rad, z)))
            pts.append(row)
        v, f = grid(pts)
        x, y, w, h = T_RAG
        b.add(v, f, legs, grid_uvs(pts, (x, y + (0 if front else h // 2), w, h // 2)))
    return b.build("Klude", mat, recalc=False)


def rope(b, path, r, weights, sides=6):
    rows = []
    for i, p in enumerate(path):
        u, w = frame(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        rows.append([p + (u * math.cos(2 * math.pi * j / sides) + w * math.sin(2 * math.pi * j / sides)) * r for j in range(sides + 1)])
    v, f = grid(rows)
    b.add(v, f, weights, [region_uv(T_ROPE, abs(2 * j / sides - 1), (i * 0.06) % 1.0) for i in range(len(rows)) for j in range(sides + 1)])


def ropes(mat, near, surf, place):
    """Galgerebet om halsen med den overskårne ende ned ad brystet, og et reb om livet."""
    b = Builder()
    c = place((0, 0.048, -0.118))
    tilt = Vector((0, -0.50, 1)).normalized()
    u, w = frame(tilt)
    for k in range(2):
        path = [c + (u * math.cos(2 * math.pi * i / 16) * 0.062 + w * math.sin(2 * math.pi * i / 16) * 0.068) + tilt * (0.016 * k - 0.004 * math.sin(i))
                for i in range(17)]
        rope(b, path, 0.0095, near)
    start_p = min(path, key=lambda p: p.y)
    tail = []
    for i in range(9):
        t = i / 8
        z = start_p.z - 0.005 - 0.24 * t
        x = -0.012 + 0.02 * math.sin(t * 3)
        hit = surf.tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        tail.append(Vector((x, min(start_p.y - 0.004, hit[0].y - 0.013 if hit[0] else 0), z)) if i else start_p + Vector((0, -0.006, 0)))
    rope(b, tail, 0.0095, near)
    rope(b, [tail[0] + Vector((0.013 * math.sin(a * 1.0), -0.013 * math.cos(a), -0.010 - 0.0032 * a)) for a in (0.9 * i for i in range(15))], 0.0065, near(tail[0]), 5)
    path = []
    for i in range(25):
        a = 2 * math.pi * i / 24
        z = 0.957 - 0.03 * max(0, math.cos(a)) + 0.006 * math.sin(a * 3)
        rad = surf.radius(a, z, 0.02, 0.13) + 0.014
        path.append(Vector((math.sin(a) * rad, 0.02 - math.cos(a) * rad, z)))
    rope(b, path, 0.0095, {"pelvis": 1.0})
    return b.build("Reb", mat, close=True)


def trophies(mat, surf):
    """Det, han gemmer til senere: et lille kranie og et gnavet ben i bæltet."""
    b = Builder()
    v, f, uv = skull_template((0, 8, 22, 36, 60, 98, 140, 180), (0, 38, 62, 76, 87, 97, 107, 119, 138, 180), K_SKULL)
    a = 1.15
    rad = surf.radius(a, 0.95, 0.02, 0.14) + 0.042
    c = Vector((math.sin(a) * rad, 0.02 - math.cos(a) * rad, 0.885))
    turn = Matrix.Rotation(0.95, 3, "Z") @ Matrix.Rotation(0.3, 3, "X")
    b.add([c + turn @ (q * 0.62) for q in v], f, {"pelvis": 0.6, "thigh_l": 0.4}, uv)
    a = -1.25
    rad = surf.radius(a, 0.95, 0.02, 0.14) + 0.028
    p = Vector((math.sin(a) * rad, 0.02 - math.cos(a) * rad, 0.985))
    path = [p + Vector((0.004 * math.sin(i), 0.01 * t, -0.27 * t)) for i, t in enumerate((0, 0.05, 0.14, 0.5, 0.84, 0.94, 1.0))]
    radii = [0.016, 0.019, 0.0105, 0.0095, 0.0115, 0.020]
    v, f = spike(path, radii, 7)
    b.add(v, f, {"pelvis": 0.6, "thigh_r": 0.4}, spike_uvs(radii, 7, K_BONE))
    return b.build("Trofaeer", mat, close=True)


def hair(mat, place):
    """Fedtede totter, der er tilbage på issen og i nakken."""
    b = Builder()
    for k in range(26):
        a = RND.uniform(1.6, 4.7) if k > 1 else 0.75 + 0.35 * k
        pol = RND.uniform(0.5, 1.15)
        d = np.array([[math.sin(pol) * math.sin(a), -math.sin(pol) * math.cos(a), math.cos(pol)]])
        r = np.array([0.2])
        for _ in range(60):
            r = r - 0.8 * head_sdf(CENTER + d * r[..., None])
        root = Vector((CENTER + d * r[..., None])[0])
        out = Vector(d[0])
        n = RND.uniform(0.13, 0.25)
        side = out.cross(Vector((0, 0, 1))).normalized()
        wide = RND.uniform(0.010, 0.019)
        rows = []
        p = root - out * 0.004
        vel = out * 0.30 + Vector((0, 0, -0.10)) + side * RND.uniform(-0.4, 0.4)
        for i in range(7):
            t = i / 6
            rows.append([place(p - side * wide * (1 - 0.6 * t)), place(p + out * 0.004), place(p + side * wide * (1 - 0.6 * t))])
            vel = vel * 0.62 + Vector((0, 0, -0.62))
            step = vel.normalized() * n / 6
            p = p + step
            # Håret lægger sig uden på hovedet.
            q = np.array([tuple(p)])
            gap = float(head_sdf(q)[0])
            if gap < 0.006:
                flat = Vector((p.x, p.y, 0)).normalized()
                p = p + flat * (0.006 - gap)
        v, f = grid(rows)
        b.add(v, f, HEAD, grid_uvs(rows, column(T_HAIR, k % 4, 4)))
    return b.build("Haar", mat, recalc=False)


# --- Maling -----------------------------------------------------------------------------
# Huden males efter pladsen på figuren, så hoved og krop får samme pletter og årer hen over halsen.

SKIN, SKIN_PALE = (0.39, 0.40, 0.31), (0.60, 0.59, 0.47)
LIVOR, BILE, NECROSIS = (0.31, 0.22, 0.29), (0.49, 0.46, 0.21), (0.085, 0.070, 0.062)
MEAT, MEAT_DARK, FAT, CLOT = (0.50, 0.115, 0.085), (0.19, 0.030, 0.028), (0.66, 0.53, 0.30), (0.105, 0.012, 0.012)


def ridges(p, freq, offset):
    """Tynde, forgrenede linjer (0-1) i forvredet støj."""
    q = p + 0.02 * np.stack([noise3(p, 22, 2, o) - 0.5 for o in (1.0, 2.0, 3.0)], -1)
    return 1 - np.abs(2 * noise3(q, freq, 2, offset) - 1)


def meat(p):
    """Råt kød: fibre på skrå, hinder og størknet blod. Giver (farve, højde)."""
    fibre = noise3(np.stack([p[:, 0] * 260 + p[:, 2] * 90, p[:, 1] * 120, p[:, 2] * 34], -1), 1.0, 3, 80.0)
    c = mix(MEAT_DARK, MEAT, smoothstep(0.3, 0.7, fibre))
    c = mix(c, (0.62, 0.36, 0.30), smoothstep(0.93, 0.99, ridges(p, 60, 84.0)) * 0.6)
    return mix(c, CLOT, smoothstep(0.5, 0.68, noise3(p, 34, 3, 88.0)) * 0.75), fibre * 3.0


def wound_field(p):
    """Hvor langt uden for nærmeste sårkant punkterne ligger: under 1 er inde i såret (som wound_amount)."""
    best = np.full(len(p), 9.0, np.float32)
    for c, d, wide, high, _ in wounds().values():
        n, side = np.array(d.normalized()), np.array(d.cross(Vector((0, 0, 1))).normalized())
        q = p - np.array(c)
        s, a = q @ side, np.arctan2(q[:, 2], q @ side)
        k = np.hypot(s / wide, q[:, 2] / high) + 0.13 * np.sin(a * 5 + 1) + 0.08 * np.sin(a * 9)
        best = np.minimum(best, np.where(np.abs(q @ n) < 0.11, k, 9.0))
    return best + 0.35 * (noise3(p, 70, 3, 90.0) - 0.5)


def skin(p, n, cav):
    """Rådden hud i punkterne p. Giver (farve, højde)."""
    x, y, z = p.T
    ax, front = np.abs(x), smoothstep(0.1, -0.4, n[:, 1])
    blot, fine = noise3(p, 9, 4), noise3(p, 75, 3, 5.0)
    col = mix(SKIN, SKIN_PALE, np.clip(0.55 * fine + 0.7 * smoothstep(0.35, 0.7, blot) - 0.1, 0, 1))
    col = mix(col, LIVOR, smoothstep(0.50, 0.66, noise3(p, 7, 4, 11.0)) * 0.75)
    col = mix(col, BILE, smoothstep(0.54, 0.70, noise3(p, 11, 3, 15.0)) * 0.6)
    # Den spændte mave er lilla og marmoreret.
    belly = np.exp(-((z - 1.04) / 0.10) ** 2) * smoothstep(0.22, 0.08, ax) * front
    col = mix(col, (0.47, 0.34, 0.37), belly * 0.5)
    vein = smoothstep(0.88, 1.0, np.maximum(ridges(p, 26, 31.0), 0.988 * ridges(p, 48, 37.0)))
    vein *= np.clip(0.35 + belly + smoothstep(1.3, 1.5, z) + smoothstep(0.25, 0.4, ax), 0, 1) * smoothstep(0.35, 0.55, noise3(p, 12, 2, 44.0))
    col = mix(col, (0.20, 0.17, 0.23), vein * 0.5)
    # Ribben under huden (z er rettet op efter den krumme ryg).
    zr = z + 0.06
    torso = smoothstep(0.21, 0.17, ax) * smoothstep(1.14, 1.19, zr) * smoothstep(1.42, 1.36, zr) * smoothstep(0.02, 0.05, ax)
    rib = 0.5 + 0.5 * np.sin(2 * math.pi * (zr + 0.32 * ax) / 0.037)
    col *= (1 - 0.55 * torso * (1 - rib) ** 1.5)[:, None]
    col *= (1 - 0.6 * smoothstep(0.02, 0.25, cav))[:, None]
    hgt = torso * rib * 2.4 + vein * 0.6 + fine * 1.4 + noise3(p, 150, 2, 2.0) * 0.7
    # Huden er gået af i flager: rødt nedenunder og en tør, lys kant.
    raw, raw_h = meat(p)
    peel = noise3(p, 17, 4, 60.0) + 0.05 * (fine - 0.5)
    col = mix(col, (0.63, 0.57, 0.40), smoothstep(0.610, 0.630, peel) * 0.8)
    inside = smoothstep(0.632, 0.645, peel)
    col, hgt = mix(col, raw * 0.85, inside), hgt * (1 - inside) + raw_h * inside - 2.5 * inside
    # Betændelse omkring bylderne.
    sore = np.zeros(len(p), np.float32)
    for c, r in BOILS:
        sore = np.maximum(sore, np.exp(-np.sum((p - np.array(c, np.float32)) ** 2, 1) / (r * 1.75) ** 2))
    col = mix(col, (0.45, 0.13, 0.11), smoothstep(0.15, 0.75, sore + 0.25 * (fine - 0.5)) * 0.85)
    # Små huller og skrammer.
    pit = smoothstep(0.71, 0.76, noise3(p, 55, 2, 66.0))
    return mix(col, CLOT, pit * 0.85), hgt - pit * 4


def paint_body(body, images):
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    ax, front = np.abs(x), smoothstep(0.1, -0.4, n[:, 1])
    us, vs = (xs + 0.5) / ATLAS, (ys + 0.5) / ATLAS
    col, hgt = skin(p, n, cav)
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    col *= np.clip(0.75 + 0.25 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.6, 1.1)[:, None]

    # Sår: sort, død rand, gult fedt i snittet og vådt kød, mørkest i midten.
    k = wound_field(p)
    raw, raw_h = meat(p)
    col = mix(col, (0.25, 0.11, 0.12), smoothstep(1.75, 1.12, k) * 0.85)
    col = mix(col, NECROSIS, smoothstep(1.22, 1.06, k) * 0.85)
    col = mix(col, FAT, smoothstep(1.05, 1.00, k) * 0.9)
    col = mix(col, raw * (0.38 + 0.62 * smoothstep(0.35, 1.0, k))[:, None], smoothstep(0.97, 0.91, k))
    hgt += smoothstep(1.2, 1.0, k) * 5 - smoothstep(1.0, 0.9, k) * 10 + smoothstep(0.97, 0.9, k) * raw_h

    # Gammelt blod ned ad hagen, brystet og under sårene.
    drip = noise3(np.stack([x * 130, np.zeros_like(x), z * 6], -1), 1.0, 2, 3.0)
    fall = smoothstep(0.12, 0.03, ax) * smoothstep(1.18, 1.45, z) * front * 0.13
    for c, _, wide, high, _ in wounds().values():
        same = n[:, 1] > 0.2 if c.y > 0 else front > 0.2
        fall = np.maximum(fall, smoothstep(wide * 1.3, wide * 0.5, np.abs(x - c.x)) * smoothstep(c.z - high * 3.0, c.z - high * 0.6, z) * (z < c.z) * same * 0.10)
    col = mix(col, CLOT, smoothstep(0.55, 0.63, drip + fall) * (fall > 0.01) * 0.75)
    # Hænder og underarme er smurt ind i det, han graver i; fingre og tæer er sorte af koldbrand.
    blot = noise3(p, 14, 4, 70.0)
    col = mix(col, CLOT, smoothstep(0.50, 0.95, ax + 0.45 * (blot - 0.5)) * 0.75)
    rot = np.maximum(smoothstep(0.70, 0.86, ax + 0.14 * (blot - 0.5)), smoothstep(0.17, 0.03, z + 0.12 * (blot - 0.5)) * 0.8)
    col = mix(col, NECROSIS, rot * 0.85)
    # Flosset kant, hvor underarmen er gnavet over.
    h, t = [np.array(warp(q, {"lowerarm_l": 1.0}), np.float32) for q in bone_world("lowerarm_l")]
    s = (p - h) @ (t - h) / ((t - h) @ (t - h))
    stump = (x > 0.3) * np.maximum(smoothstep(0.02, 0.16, s) * (s < 0.5), smoothstep(1.02, 0.90, s) * (s > 0.5))
    col = mix(col, raw * 0.8, smoothstep(0.35, 0.75, stump + 0.5 * (blot - 0.5)))

    color = np.full((ATLAS, ATLAS, 3), SKIN, np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    color[ys, xs], height[ys, xs] = col, hgt
    base = np.zeros((ATLAS, ATLAS, 2), np.float32)
    base[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * 0.8
    return new_image("T_Ghul_Hud", color), new_image("T_Ghul_Hud_N", normal_map(height, 0.55, base), noncolor=True)


def paint_head(w, h, place):
    s, t = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    q = star_points(s, np.clip(t, 0.004, 0.996), head_sdf).reshape(-1, 3).astype(np.float32)
    zero = np.array(place((0, 0, 0)), np.float32)
    axes = np.array([np.array(place(e), np.float32) - zero for e in ((1, 0, 0), (0, 1, 0), (0, 0, 1))], np.float32)
    p = zero + q @ axes
    # Normal og hulning fra formlen selv.
    e = 0.006
    side = [(head_sdf(q + np.eye(3, dtype=np.float32)[i] * e), head_sdf(q - np.eye(3, dtype=np.float32)[i] * e)) for i in range(3)]
    n = np.stack([a - b for a, b in side], -1)
    n /= np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    cav = -sum(a + b for a, b in side) / 6 / e
    col, hgt = skin(p, n, np.clip(cav * 0.8, 0, 1))
    raw, raw_h = meat(p)
    m = q.copy()
    m[:, 0] = np.abs(m[:, 0])
    x, y, z = q.T
    fray_ = 0.010 * (noise3(p, 60, 3, 120.0) - 0.5)

    # Munden og flængerne: kød i kanten, sort inde i svælget.
    d = mouth_sdf(m) + fray_
    col = mix(col, (0.24, 0.09, 0.09), smoothstep(0.016, 0.006, d) * 0.8)
    inside = smoothstep(0.006, 0.002, d)
    throat = smoothstep(-0.075, -0.030, y) * smoothstep(0.052, 0.035, m[:, 0])
    col, hgt = mix(col, mix(raw, (0.030, 0.006, 0.006), throat * 0.9), inside), hgt + inside * (raw_h - 3)
    # Gummerne: mørkerøde bånd om tandrækkerne.
    gum = inside * np.maximum(np.exp(-((z + 0.074) / 0.006) ** 2), np.exp(-((z + 0.133) / 0.007) ** 2)) * smoothstep(-0.02, -0.04, y)
    col = mix(col, (0.36, 0.10, 0.10), gum * 0.7)
    # Øjenhulerne: den venstre er ædt tom, den højre er rød om øjet.
    d = socket_sdf(m) + fray_ * 0.6
    ring, hole = smoothstep(0.014, 0.002, d), smoothstep(0.003, -0.003, d)
    col = mix(col, (0.20, 0.065, 0.085), ring * 0.85)
    col = mix(col, np.where((x > 0)[:, None], raw * 0.22, np.array((0.14, 0.025, 0.022), np.float32)), hole * 0.95)
    tear_ = smoothstep(0.50, 0.60, noise3(np.stack([x * 190, np.zeros_like(x), z * 9], -1), 1.0, 2, 130.0)) * (x > 0.012) * (x < 0.05)
    col = mix(col, CLOT, tear_ * smoothstep(-0.02, -0.035, z) * (y < -0.04) * smoothstep(-0.085, -0.07, z) * 0.85)
    d = nose_sdf(m) + fray_ * 0.5
    col = mix(col, raw * 0.6, smoothstep(0.008, 0.002, d))
    col = mix(col, (0.022, 0.008, 0.008), smoothstep(0.001, -0.004, d))
    # Hagen og kæben er indsmurt i blod.
    chin = smoothstep(-0.118, -0.140, z) * smoothstep(0.0, -0.05, y)
    col = mix(col, CLOT, chin * smoothstep(0.38, 0.56, noise3(p, 40, 3, 140.0)) * 0.9)
    # Isse med fedtet skæl og revne hud, hvor håret er faldet af.
    top = smoothstep(0.04, 0.07, z)
    crust = smoothstep(0.55, 0.66, noise3(p, 45, 3, 150.0)) * top
    col = mix(col, (0.22, 0.15, 0.09), crust * 0.7)
    return col.reshape(h, w, 3), (hgt + crust * 2).reshape(h, w)


def paint_flesh(place):
    """Hovedet og alt det, der ikke er krop: knogler, tænder, klør, tarme, bylder og øjet."""
    color, height = np.full((ATLAS, ATLAS, 3), MEAT_DARK, np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    glow = np.zeros((ATLAS, ATLAS, 3), np.float32)

    def put(region, c, hgt, light=None):
        x, y, w, h = region
        color[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, hgt
        if light is not None:
            glow[y:y + h, x:x + w] = light
    put(K_HEAD, *paint_head(K_HEAD[2], K_HEAD[3], place))
    c, hgt, _ = paint_skull(K_SKULL[2], K_SKULL[3], 1)
    _, _, w, h = K_SKULL
    put(K_SKULL, mix(c, CLOT, smoothstep(0.52, 0.66, noise2(h, w, 7, 7, 4, 300)) * 0.75), hgt)

    _, _, w, h = K_BONE
    t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    n, streak, fine = noise2(h, w, 7, 2.5, 4, 310), noise2(h, w, 5, 22, 3, 313), noise2(h, w, 90, 40, 2, 316)
    c = mix(OLD, PALE, smoothstep(0.2, 0.7, 0.5 * n + 0.35 * streak + 0.15 * fine))
    ends = np.maximum(smoothstep(0.3, 0.05, t), smoothstep(0.75, 0.97, t))
    c = mix(c, (0.40, 0.10, 0.07), smoothstep(0.45, 0.7, noise2(h, w, 8, 4, 4, 319) + 0.25 * ends) * 0.75)
    c = mix(c, CLOT, smoothstep(0.62, 0.8, noise2(h, w, 14, 5, 4, 322) + 0.2 * ends) * 0.85)
    put(K_BONE, c, streak * 4 + fine)

    for region, root, tip, gore in ((K_TOOTH, (0.22, 0.10, 0.06), (0.72, 0.62, 0.38), 0.6), (K_CLAW, (0.055, 0.042, 0.038), (0.20, 0.16, 0.11), 0.7)):
        _, _, w, h = region
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        nn = noise2(h, w, 3, 14, 3, 330)
        c = mix(root, tip, smoothstep(0.05, 0.7, t + 0.35 * (nn - 0.5)))
        put(region, mix(c, CLOT, smoothstep(0.5, 0.7, noise2(h, w, 6, 3, 3, 333)) * gore), nn * 2)

    # Tarme, sener og tunge: våd hinde med årer, grålilla pletter og blod.
    _, _, w, h = K_GUT
    nn = noise2(h, w, 5, 9, 4, 340)
    c = mix((0.40, 0.11, 0.11), (0.64, 0.31, 0.27), smoothstep(0.3, 0.7, nn))
    c = mix(c, (0.35, 0.22, 0.29), smoothstep(0.5, 0.7, noise2(h, w, 4, 7, 3, 343)) * 0.7)
    vein = smoothstep(0.90, 0.98, 1 - np.abs(2 * noise2(h, w, 8, 14, 3, 346) - 1))
    c = mix(mix(c, (0.20, 0.03, 0.05), vein * 0.7), CLOT, smoothstep(0.55, 0.72, noise2(h, w, 6, 12, 4, 349)) * 0.8)
    put(K_GUT, c, nn * 5 + vein * 2)

    # Ørerne: gråt skind, der rådner ind fra kanten.
    _, _, w, h = K_EAR
    nn, e = noise2(h, w, 7, 7, 4, 360), np.abs(np.linspace(-1, 1, h))[:, None] + np.zeros((1, w))
    c = mix(SKIN, SKIN_PALE, nn)
    c = mix(c, (0.33, 0.12, 0.12), smoothstep(0.7, 0.2, e) * 0.5)
    put(K_EAR, mix(c, NECROSIS, smoothstep(0.75, 1.05, e + 0.8 * (nn - 0.4)) * 0.9), nn * 4)

    # Bylder: gul, spændt top og betændt fod. Øjet: gult, blodsprængt og med en stiknål af en pupil.
    _, _, w, h = K_BOIL
    ys, xs = (np.mgrid[0:h, 0:w] + 0.5) / h * 2 - 1
    r, nn = np.hypot(xs, ys), noise2(h, w, 9, 9, 3, 370)
    k = r + 0.35 * (nn - 0.5)
    c = mix((0.83, 0.79, 0.42), (0.62, 0.60, 0.17), smoothstep(0.0, 0.28, k))
    c = mix(c, (0.47, 0.17, 0.12), smoothstep(0.26, 0.52, k))
    web = smoothstep(0.9, 0.98, 1 - np.abs(2 * noise2(h, w, 11, 11, 2, 373) - 1)) * smoothstep(0.12, 0.3, r)
    put(K_BOIL, mix(c, (0.35, 0.05, 0.05), web * 0.6), nn * 2, mix((0.055, 0.060, 0.006), (0.0, 0.0, 0.0), smoothstep(0.1, 0.42, k)))
    _, _, w, h = K_EYE
    ys, xs = (np.mgrid[0:h, 0:w] + 0.5) / h * 2 - 1
    r, a = np.hypot(xs, ys), np.arctan2(ys, xs)
    nn = noise2(h, w, 12, 12, 3, 380)
    c = mix((0.60, 0.50, 0.32), (0.38, 0.07, 0.05), smoothstep(0.12, 0.45, r + 0.12 * np.sin(a * 11 + nn * 9)))
    iris = smoothstep(0.17, 0.13, r)
    c = mix(mix(c, (0.58, 0.50, 0.07), iris), (0.01, 0.01, 0.005), smoothstep(0.050, 0.035, r))
    light = mix((0.0, 0.0, 0.0), (0.26, 0.23, 0.015), iris * smoothstep(0.04, 0.07, r)) + np.array((0.05, 0.045, 0.01), np.float32) * smoothstep(0.4, 0.2, r)[..., None]
    put(K_EYE, c, 0.0, light)
    return (new_image("T_Ghul_Koed", color), new_image("T_Ghul_Koed_N", normal_map(height, 0.5), noncolor=True), new_image("T_Ghul_Koed_E", glow))


def paint_rags():
    rng = np.random.default_rng(SEED)
    color, alpha = np.full((ATLAS, ATLAS, 3), GRIME, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, a, hgt
    x, y, w, full = T_RAG
    h = full // 2
    for k in range(2):
        c, hgt, stain = weave(h, w, rng, 400 + 30 * k, 4, 4)
        t, s = np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
        c = mix(c, GRIME, np.clip(0.25 + smoothstep(0.2, 1.0, t + 0.7 * (stain - 0.5)) * 0.7, 0, 0.92))
        c = mix(c, OLD_BLOOD, smoothstep(0.46, 0.6, noise2(h, w, 5, 5, 4, 421 + 30 * k) + (0.12 * (1 - t) if k == 0 else 0)) * 0.85)
        a = (t < fray(h, w, rng, 0.45, 403 + 30 * k)[None, :]).astype(np.float32)
        a *= np.minimum(s, 1 - s) > 0.22 * smoothstep(0.1, 0.9, t) * noise2(h, w, 14, 2, 3, 405 + 30 * k)
        hole = noise2(h, w, 11, 11, 3, 409 + 30 * k) + 0.14 * t
        c = mix(c, GRIME, smoothstep(0.66, 0.74, hole) * 0.6)
        put((x, y + k * h, w, h), c, attached(a * (hole < 0.74), 0), hgt)
    for k in range(4):
        region = column(T_HAIR, k, 4)
        _, _, w, h = region
        t, s = np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
        strand = np.repeat(rng.random((1, w // 2)), 2, 1) + np.zeros((h, 1))
        length = np.repeat(rng.random(w // 2), 2) * 0.6 + 0.45
        wave = noise2(h, w, 5, 9, 3, 450 + 9 * k)
        clump = smoothstep(0.60, 0.50, wave + 0.10 * strand - 0.12 * (1 - t))
        a = (t < length[None, :]) * clump * (np.minimum(s, 1 - s) > 0.03 + 0.2 * t * wave)
        c = mix((0.055, 0.045, 0.038), (0.25, 0.215, 0.165), strand * 0.8) * (0.55 + 0.6 * wave)[..., None]
        put(region, c, a, strand * 3)
    _, _, w, h = T_ROPE
    ys, xs = np.mgrid[0:h, 0:w]
    ply = 0.5 + 0.5 * np.sin(2 * math.pi * (ys / 30 + xs / w * 1.5))
    c = mix((0.07, 0.05, 0.032), (0.36, 0.285, 0.18), ply * 0.85) * (0.7 + 0.5 * rng.random((h, w, 1)))
    put(T_ROPE, mix(c, OLD_BLOOD, smoothstep(0.5, 0.65, noise2(h, w, 14, 2, 3, 490)) * 0.7), 1.0, ply * 6)
    return new_image("T_Ghul_Klude", color, alpha), new_image("T_Ghul_Klude_N", normal_map(height, 0.5), noncolor=True)


def materials2(body, flesh_obs, cloth_obs, place, images):
    color, normal, glow = paint_flesh(place)
    mats = ((([body]), painted_material("Ghul_Hud", *paint_body(body, images), rough=0.55)),
            (flesh_obs, painted_material("Ghul_Koed", color, normal, glow, rough=0.42)),
            (cloth_obs, painted_material("Ghul_Klude", *paint_rags(), rough=0.95, clip=True)))
    for obs, mat in mats:
        for ob in obs:
            for poly in ob.data.polygons:
                poly.material_index = 0
            ob.data.materials.clear()
            ob.data.materials.append(mat)


# --- Hovedprogram ----------------------------------------------------------------

def main():
    start("ghoul")
    body = bpy.data.objects["SuperHero_Male"]
    for name in ("Eyes", "Eyebrows"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    body.name = body.data.name = "Krop"
    images = base_images()
    weld(body)
    decimate(body, 0.92)
    shape_body(body)

    skin = flat_material("Ghul_Hud", (0.40, 0.41, 0.32), rough=0.6)
    raw = flat_material("Ghul_Koed", (0.30, 0.055, 0.045), rough=0.4)
    bone_m = flat_material("Ghul_Ben", (0.60, 0.52, 0.36), rough=0.6)
    claw_m = flat_material("Ghul_Klo", (0.07, 0.055, 0.045), rough=0.4)
    cloth = flat_material("Ghul_Klude", (0.16, 0.13, 0.10))
    hair_m = flat_material("Ghul_Haar", (0.05, 0.045, 0.04))
    bile = flat_material("Ghul_Gift", (0.55, 0.60, 0.12), rough=0.3, glow=0.5)

    near, surf = NearWeights(body), Surface(body, 0.3)
    full = Surface(body, 9.0).tree
    place = head_place()
    claw_ob = claws(claw_m, body, warp, K_CLAW, 0.075, 0.055, (0.0085, 0.0072, 0.0045))
    rag_ob, rope_ob = rags(cloth, surf), ropes(cloth, near, surf, place)
    trophy_ob = trophies(bone_m, surf)
    place_wounds(full)
    dig(body)
    bone_ob = bones(bone_m, near, place, body)
    drop_parts(body)
    flesh_obs = [head(skin, near, place), ears(skin, place), teeth(bone_m, place), tongue(raw, place), flesh(raw, near),
                 eyes_and_bile(bile, body, near, full, place), bone_ob, claw_ob, trophy_ob]
    cloth_obs = [rag_ob, rope_ob, hair(hair_m, place)]

    body.data.materials.clear()
    body.data.materials.append(skin)
    body.data.materials.append(raw)
    for p in body.data.polygons:
        c = body.matrix_world @ p.center
        p.material_index = int(max(wound_amount(c - d.normalized() * depth, n) for n, (_, d, _, _, depth) in wounds().items()) > 0.5)
    stiffen_fingers([body, claw_ob])
    if FASE >= 2:
        materials2(body, flesh_obs, cloth_obs, place, images)
    finish(BUDGET, (1.565, -0.20, 0.50))


main()

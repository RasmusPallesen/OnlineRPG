"""Bygger munkene i krypten under klosteret ud fra grundfilens Superhero-krop. Fælles for dem er, at ansigtet, munden
eller navnet mangler.

Kør fra repoets rod, én model ad gangen:
    blender -b -P packages/client/scripts/blender/build_monks.py -- --model monk_brother
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/monk_brother.blend -P packages/client/scripts/blender/bind_and_export.py
Uden Blender: `python build_monks.py -- --model ...` med pip-pakken bpy.

Modeller (--model):
    monk_brother      Lydløs lægbroder: brun kutte, tonsur, syet mund og en navneplade, hvor navnet er kradset ud.
    monk_chained      Lænket broder: laset kutte uden skulderklæde, jernkrave og kæder om kroppen.
    monk_whisper      Navnløs hvisken: hætten er tom, og kutten hænger i laser uden fødder under.
    monk_scribe       Skriverånd: blækket løber ud af hætten, hænderne er sorte, og kutten er beskrevet.
    monk_last_scribe  Den sidste skriver: som skriverånden, men svøbt i siderne fra navnebogen.

Valgfrit efter "--": --render F (Cycles), --pose skridt|slag, --no-save. Mangler monster_base.blend (den er ikke i git),
bruges skelettet og skabelonkroppen fra human_male.blend, som er de samme.
"""

import math
import os
import random
import sys

import bpy  # før bmesh: som pip-pakke findes bmesh først bagefter
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import monster_kit as kit  # noqa: E402
from monster_kit import *  # noqa: E402,F403

MODEL = arg("--model", "monk_brother")
MODELS = ("monk_brother", "monk_chained", "monk_whisper", "monk_scribe", "monk_last_scribe")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vælg {', '.join(MODELS)})")
BROTHER, CHAINED, WHISPER = (MODEL == m for m in MODELS[:3])
LAST = MODEL == "monk_last_scribe"
SCRIBE = MODEL == "monk_scribe" or LAST
FACE = BROTHER or CHAINED            # ansigtet kan ses; de andre har en tom hætte og ingen fødder
SEED = MODELS.index(MODEL) + 11
RND = random.Random(SEED)
TAG = {"monk_brother": "Laegbroder", "monk_chained": "Laenketbroder", "monk_whisper": "Hvisken", "monk_scribe": "Skriver", "monk_last_scribe": "SidsteSkriver"}[MODEL]

# Teksturfelter (x, y, bredde, højde) på 1024 px: huden og stoffet.
H_BODY, H_HAIR, H_EYE = (0, 0, 864, 864), (0, 864, 640, 160), (864, 0, 160, 160)
K_ROBE = (0, 0, 1024, 400)
K_SLEEVE = {"l": (0, 400, 300, 300), "r": (300, 400, 300, 300)}
K_SCAP = {"f": (600, 400, 170, 300), "b": (770, 400, 170, 300)}
K_ROPE, K_IRON = (940, 400, 84, 200), (940, 600, 84, 100)
K_HOOD, K_CAPE = (0, 700, 360, 324), (360, 700, 360, 324)
K_PAGE, K_VOID, K_PLATE = (720, 700, 200, 324), (920, 700, 104, 160), (920, 860, 104, 164)

WAIST = 1.04
CY = 0.012
HEM = 0.05 if FACE else 0.02


# --- Kroppen: udtæret ------------------------------------------------------------------

THICK = {"neck": 0.74, "upperarm": 0.72, "lowerarm": 0.68, "hand": 0.84, "thumb": 0.74, "index": 0.74, "middle": 0.74,
         "ring": 0.74, "pinky": 0.74, "calf": 0.72, "foot": 0.9, "pelvis": 0.86, "spine": 0.84, "clavicle": 0.82, "thigh": 0.7}


def thin(p, bone):
    k = THICK.get(bone.split("_")[0])
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    u = d.normalized()
    c = h + u * max(0.0, min(d.length, (p - h).dot(u)))
    r = p - c
    along = u * r.dot(u)
    return c + along + (r - along) * k


def gaunt(p):
    """Indfaldne kinder og øjenhuler, smal kæbe og et langt ansigt."""
    q = p.copy()
    front = smooth01(0.0, -0.05, p.y)
    cheek = bump(p.z, 1.64, 0.022) * front * smooth01(0.018, 0.045, abs(p.x))
    q.x *= 1 - 0.17 * cheek
    q.y += 0.011 * cheek
    low = smooth01(1.665, 1.6, p.z) * front
    q.z -= 0.014 * low
    q.x *= 1 - 0.12 * low
    q.x *= 1 - 0.06 * bump(p.z, 1.725, 0.02) * front
    return q


def warp(p, ws):
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        r = gaunt(p) if bone == "Head" else thin(p, bone)
        part = bone.split("_")[0]
        if part in FINGERS:
            h = bone_world(f"{part}_01_{bone[-1]}")[0]
            u = (bone_world(f"{part}_03_{bone[-1]}")[1] - h).normalized()
            r += u * max(0.0, (r - h).dot(u)) * (0.12 if FACE else 0.28)
        q += r * (w / total)
    q.y -= 0.035 * smooth01(1.25, 1.65, p.z) * (abs(p.x) < 0.5)
    return q


def shape(ob, head_only=False):
    mw, inv = ob.matrix_world, ob.matrix_world.inverted()
    for v, ws in zip(ob.data.vertices, [HEAD] * len(ob.data.vertices) if head_only else weights_of(ob)):
        v.co = inv @ warp(mw @ v.co, ws)
    ob.data.update()


def keep_visible(body):
    """Kun det, kutten ikke dækker: hoved og hals, hænder og underarme og benene til midt på låret (de ses, når kutten løftes i løb)."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    wr = {s: bone_world(f"lowerarm_{s}") for s in "lr"}

    def seen(p):
        for h, t in wr.values():
            u = (t - h).normalized()
            if abs(p.x) > 0.2 and p.x * t.x > 0 and (p - h).dot(u) > (t - h).length * (0.42 if CHAINED else 0.62):
                return True
        if not FACE:
            return False
        return (p.z > 1.47 and abs(p.x) < 0.1) or p.z < 0.72
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not seen(body.matrix_world @ f.calc_center_median())], context="FACES")
    bm.to_mesh(body.data)
    bm.free()


# --- Kutten ------------------------------------------------------------------------------

class Habit:
    """Kuttens flade: punkt ud fra vinkel (0 er fortil) og højde; alt andet stof lægges uden på den."""

    def __init__(self, body):
        self.surf = Surface(body, 0.2)
        self.rad = {}
        # Målt og glattet omkreds for hver 2 cm.
        zs = [0.96 + 0.02 * i for i in range(26)]
        table = np.array([[self.surf.radius(2 * math.pi * k / 48, z, CY, 0.1) for k in range(48)] for z in zs])
        for _ in range(5):
            table = (np.roll(table, 1, 1) + np.roll(table, -1, 1) + 2 * table) / 4
            table[1:-1] = (table[:-2] + table[2:] + 2 * table[1:-1]) / 4
        self.table, self.z0 = table, zs[0]

    def body_radius(self, a, z):
        k = (a / (2 * math.pi)) % 1.0 * 48
        r = min(max((z - self.z0) / 0.02, 0), 24.999)
        i, j, fi, fj = int(r), int(k), r % 1, k % 1
        t = self.table
        return (t[i, j % 48] * (1 - fj) + t[i, (j + 1) % 48] * fj) * (1 - fi) + (t[i + 1, j % 48] * (1 - fj) + t[i + 1, (j + 1) % 48] * fj) * fi

    def point(self, a, z, out=0.0):
        fall = max(0.0, (WAIST - z) / (WAIST - HEM))
        if z >= WAIST:
            rad = self.body_radius(a, z) + 0.024 + 0.03 * smooth01(WAIST, WAIST + 0.1, z) * smooth01(1.42, 1.25, z)
            fold = 1 + 0.03 * math.sin(a * 9 + 1) * smooth01(1.35, 1.1, z)
        else:
            hip = smooth01(WAIST, 0.9, z)
            rx, ry = 0.19 + 0.06 * fall, 0.145 + 0.09 * fall
            wide = 1 / math.hypot(math.sin(a) / rx, math.cos(a) / ry)
            waist = self.body_radius(a, WAIST) + 0.024
            rad = waist * (1 - hip) + max(wide, waist) * hip
            fold = 1 + (0.03 + 0.065 * fall) * math.sin(a * 11 + 0.9 * math.sin(a * 2 + SEED)) + 0.03 * fall * math.sin(a * 23 + SEED)
        rad = rad * fold + out
        return Vector((math.sin(a) * rad, CY - math.cos(a) * rad, z))


LEGS = leg_weights(0.98, 0.1)


def habit_weights(near):
    """Overkroppen følger ryggen, skørtet benene."""
    def w(p):
        top = {}
        for b, k in near(Vector((p.x * 0.6, p.y * 0.8, p.z))).items():
            if b.startswith(("spine", "pelvis", "clavicle", "neck")):
                top[b] = top.get(b, 0) + k
        total = sum(top.values())
        top = {b: k / total for b, k in top.items()} if total > 0.05 else {"spine_02": 1.0}
        t = smooth01(WAIST + 0.06, 0.95, p.z)
        out = {b: k * (1 - t) for b, k in top.items()}
        for b, k in LEGS(p).items():
            out[b] = out.get(b, 0) + k * t
        best = sorted(out.items(), key=lambda kv: -kv[1])[:4]
        s = sum(k for _, k in best)
        return {b: k / s for b, k in best}
    return w


def robe(habit, w, mat):
    b = Builder()
    cols = 54
    zs = [1.45, 1.38, 1.3, 1.22, 1.14, 1.08, WAIST, 1.0, 0.95, 0.88, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.11, HEM]
    rows = [[habit.point(2 * math.pi * c / cols + math.pi, z) for c in range(cols + 1)] for z in zs]
    v, f = grid(rows)
    uv = [region_uv(K_ROBE, c / cols, (1.45 - z) / (1.45 - HEM)) for z in zs for c in range(cols + 1)]
    b.add(v, f, w, uv)
    return b.build("Kutte", mat, recalc=False)


def sleeves(mat):
    """Vide ærmer, der hænger tungt under håndleddet."""
    b = Builder()
    for side in "lr":
        sh, el = (warp(p, {f"upperarm_{side}": 1.0}) for p in bone_world(f"upperarm_{side}"))
        wr = warp(bone_world(f"lowerarm_{side}")[1], {f"lowerarm_{side}": 1.0})
        ua, fa = (el - sh).length, (wr - el).length
        end = (0.6 if side == "r" else 0.72) if CHAINED else 0.98
        hang = 0.1 if CHAINED else 0.17 if FACE else 0.27
        rows, cols = 12, 18
        pts = []
        for r in range(rows + 1):
            t = r / rows
            d = -0.035 + (ua + fa * end + 0.035) * t
            c = sh + (el - sh) * (d / ua) if d < ua else el.lerp(wr, (d - ua) / fa)
            axis = (wr - sh).normalized()
            u = Vector((0, 1, 0))
            up = axis.cross(u).normalized()
            up = up if up.z > 0 else -up
            rad = 0.022 + 0.05 * smooth01(0, 0.14, t) - 0.006 * smooth01(0.16, 0.4, t) + 0.028 * smooth01(0.5, 1.0, t)
            row = []
            for k in range(cols + 1):
                a = 2 * math.pi * k / cols
                wob = 1 + 0.07 * math.sin(a * 5 + r * 0.7) * smooth01(0.1, 0.5, t)
                p = c + (u * math.cos(a) * 0.95 + up * math.sin(a)) * rad * wob
                p.z -= max(0.0, -math.sin(a)) ** 1.4 * hang * smooth01(0.45, 1.0, t)
                row.append(p)
            pts.append(row)
        v, f = grid(pts)

        def w(p, side=side, sh=sh, axis=(wr - sh).normalized(), ua=ua):
            s = (p - sh).dot(axis)
            t = smooth01(ua - 0.06, ua + 0.08, s)
            c = smooth01(0.05, -0.05, s) * 0.5
            return {f"upperarm_{side}": (1 - t) * (1 - c), f"lowerarm_{side}": t, f"clavicle_{side}": (1 - t) * c}
        b.add(v, f, w, grid_uvs(pts, K_SLEEVE[side]))
    return b.build("Aermer", mat, recalc=False)


def scapular(habit, w, mat):
    """Skulderklædet: et bredt stykke stof ned foran og bagpå."""
    b = Builder()
    for side, mid in (("f", 0.0), ("b", math.pi)):
        low = (0.34 if FACE else 0.22) + (0.05 if side == "b" else 0)
        rows, cols = 15, 8
        pts = []
        for r in range(rows + 1):
            z = 1.44 + (low - 1.44) * r / rows
            row = []
            for c in range(cols + 1):
                s = -1 + 2 * c / cols
                q = habit.point(mid, z)
                half = 0.125 + 0.012 * math.sin(r * 0.9 + SEED)
                a = mid + s * half / max(math.hypot(q.x, q.y - CY), 0.08) * (1 if side == "f" else 1)
                p = habit.point(a, z, 0.014 + 0.004 * math.sin(s * 6 + r * 0.5))
                row.append(p)
            pts.append(row)
        v, f = grid(pts)
        b.add(v, f, w, grid_uvs(pts, K_SCAP[side]))
    return b.build("Skulderklaede", mat, recalc=False)


def tube(path, r, sides, region, reps=6.0):
    rings = []
    for i, p in enumerate(path):
        u, q = frame(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        rings.append([p + (u * math.cos(2 * math.pi * k / sides) + q * math.sin(2 * math.pi * k / sides)) * (r[i] if isinstance(r, list) else r)
                      for k in range(sides + 1)])
    v, f = grid(rings)
    return v, f, [region_uv(region, k / sides, (i * reps / len(path)) % 1.0) for i in range(len(path)) for k in range(sides + 1)]


def belt(habit, w, mat):
    """Reb om livet med to ender og tre knuder: fattigdom, kyskhed og lydighed."""
    b = Builder()
    ring = [habit.point(2 * math.pi * i / 30, WAIST + 0.006 * math.sin(i), 0.024) for i in range(31)]
    b.add(*[x if i != 2 else w for i, x in enumerate((*tube(ring, 0.0125, 6, K_ROPE)[:2], None))], tube(ring, 0.0125, 6, K_ROPE)[2])
    for a, low in ((0.62, 0.48), (0.78, 0.62)):
        path = [habit.point(a + 0.05 * math.sin(i), WAIST - (WAIST - low) * i / 9, 0.026) for i in range(10)]
        radii = [0.0095] * 10
        for k in (5, 7, 9) if low < 0.5 else (9,):
            radii[k] = 0.02
        v, f, uv = tube(path, radii, 6, K_ROPE, 3)
        b.add(v, f, w, uv)
    return b.build("Reb", mat)


def cape(body, near, mat):
    """Skulderslaget under hætten."""
    surf = Surface(body, 3.0)
    b = Builder()
    rows, cols = 9, 40
    pts = [[None] * (cols + 1) for _ in range(rows + 1)]
    for c in range(cols + 1):
        a = 2 * math.pi * c / cols + math.pi
        last = None
        for r in range(rows + 1):
            t = r / rows
            out = smooth01(0.0, 0.75, t)
            rx, ry = 0.078 + 0.19 * out, 0.078 + 0.09 * out
            x, y = math.sin(a) * rx, -0.02 - math.cos(a) * ry
            top = surf.top(x, y, 1.52)
            drape = (1.5 if last is None else last - 0.008 - 0.05 * smooth01(0.3, 1.0, t))
            z = drape if top is None or top < drape - 0.05 else top + 0.026 + 0.062 * smooth01(0.09, 0.19, abs(x))
            z = min(z, 1.53 if last is None else last - 0.004)
            last = z
            fold = 0.012 * math.sin(a * 7 + SEED) * t
            pts[r][c] = Vector((x + math.sin(a) * fold, y - math.cos(a) * fold, z))
    for c in range(rows + 1):
        pts[c][-1] = pts[c][0].copy()
    v, f = grid(pts)
    b.add(v, f, near, [region_uv(K_CAPE, c / cols, r / rows) for r in range(rows + 1) for c in range(cols + 1)])
    ob = b.build("Skulderslag", mat, recalc=False)
    relax(ob, lambda p: 1.0, 2)
    return ob


HEADC = Vector((0, -0.015, 1.67))


def hood_rows(k):
    """Hætten fra kanten foran til spidsen bagpå; k < 1 er den indvendige side."""
    rows, cols = 9, 22
    pts = []
    for r in range(rows + 1):
        u = r / rows
        size = max(1 - u ** 2.4, 0.03) ** 0.5
        row = []
        for c in range(cols + 1):
            f = -1 + 2 * c / cols
            shut = smooth01(0.3, 0.85, u)          # bagtil lukker hætten sig under nakken
            phi = f * math.radians(125 + 55 * shut)
            y = HEADC.y - 0.135 - 0.035 * math.cos(phi) + 0.315 * u
            x = math.sin(phi) * 0.128 * size * k
            z = HEADC.z + 0.02 - 0.075 * u ** 1.6 + math.cos(phi) * 0.15 * size * k
            side = max(0.0, abs(f) - 0.72) / 0.28 * (1 - shut)
            z = z * (1 - side) + side * 1.49
            x *= 1 - 0.18 * side
            y += 0.05 * side * (1 - u)
            wob = 0.006 * math.sin(phi * 4 + u * 7 + SEED)
            row.append(Vector((x * (1 + wob * 4), y, z + wob)))
        pts.append(row)
    return pts


def hood_up(mat):
    def w(p):
        t = smooth01(1.6, 1.5, p.z)
        return {"Head": 1 - t, "neck_01": t * 0.5, "spine_03": t * 0.5}
    b = Builder()
    outer, inner = hood_rows(1.0), hood_rows(0.9)
    v, f = grid(outer)
    b.add(v, f, w, grid_uvs(outer, K_HOOD))
    v, f = grid(inner)
    b.add(v, [q[::-1] for q in f], w, grid_uvs(inner, K_VOID))
    rim = [outer[0], [p + Vector((0, -0.006, 0)) for p in inner[0]]]
    v, f = grid(rim)
    b.add(v, [q[::-1] for q in f], w, [region_uv(K_HOOD, c / 22, 0.02) for _ in range(2) for c in range(23)])
    # Mørket inde i hætten: en flade lidt inde, så man aldrig ser bagvæggen.
    n = len(inner[0])
    ring = [p.copy() for p in inner[3]]
    b.add([Vector((0, ring[0].y + 0.02, 1.62)), *ring], [*((0, i + 1, i + 2) for i in range(n - 1)), (0, n, 1)], w, [region_uv(K_VOID, 0.5, 0.5)] * (n + 1))
    floor = [Vector((math.sin(k * math.pi / 8) * 0.095, -0.02 - math.cos(k * math.pi / 8) * 0.095, 1.5)) for k in range(16)]
    b.add(floor, [tuple(range(16))], w, [region_uv(K_VOID, 0.5, 0.5)] * 16)
    return b.build("Haette", mat, recalc=False)


def hood_down(near, mat):
    """Hætten ligger nede: en tyk fold om halsen og en pose på ryggen."""
    b = Builder()
    rows, cols = 7, 26
    pts = []
    for r in range(rows + 1):
        q = 2 * math.pi * r / rows
        row = []
        for c in range(cols + 1):
            a = 2 * math.pi * c / cols + math.pi
            back = 0.5 - 0.5 * math.cos(a)
            tr = 0.024 + 0.026 * back
            big = 0.1 + 0.018 * back
            rad = big + math.cos(q) * tr * (1 + 0.15 * math.sin(a * 6))
            row.append(Vector((math.sin(a) * rad * 1.03, -0.01 + 0.03 * back - math.cos(a) * rad, 1.485 + 0.035 * back + math.sin(q) * tr)))
        pts.append(row)
    v, f = grid(pts)
    b.add(v, f, near, grid_uvs(pts, K_HOOD))
    rows, cols = 8, 10
    pts = []
    for r in range(rows + 1):
        t = r / rows
        row = []
        for c in range(cols + 1):
            s = -1 + 2 * c / cols
            x = s * 0.15 * (1 - t ** 1.7 * 0.93)
            y = 0.135 + 0.055 * math.sin(math.pi * min(t * 1.15, 1)) * (1 - s * s) + 0.02 * (1 - s * s)
            row.append(Vector((x, y, 1.51 - 0.3 * t + 0.02 * math.sin(s * 5))))
        pts.append(row)
    v, f = grid(pts)
    b.add(v, f, {"spine_03": 1.0}, grid_uvs(pts, K_HOOD))
    return b.build("Haette", mat, recalc=False)


# --- Ansigtet ------------------------------------------------------------------------------

class Front:
    """Ansigtets flade set forfra."""

    def __init__(self, body):
        body.data.calc_loop_triangles()
        self.tree = BVHTree.FromPolygons([body.matrix_world @ v.co for v in body.data.vertices], [tuple(t.vertices) for t in body.data.loop_triangles])

    def at(self, x, z, out=0.0):
        hit = self.tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        return (hit[0] + Vector((0, -out, 0))) if hit[0] else Vector((x, -0.12, z))


def lip_z():
    return warp(Vector((0, -0.11, 1.627)), HEAD).z


def stitches_mouth(front, mat):
    """Groft sejlgarn på kryds og tværs hen over læberne."""
    b = Builder()
    z = lip_z()
    xs = [-0.026 + 0.0104 * i for i in range(6)]
    for i, x in enumerate(xs):
        lean = RND.uniform(-0.003, 0.003)
        for dx0, dx1 in ((0, lean), (0, 0.0104)) if i < 5 else ((0, lean),):
            path = [front.at(x + (dx1 - dx0) * t, z + 0.0125 - 0.025 * t, 0.0022 if 0 < t < 1 else -0.002) for t in (0, 0.2, 0.5, 0.8, 1)]
            v, f, uv = tube(path, 0.0015, 4, K_ROPE, 1)
            b.add(v, f, HEAD, uv)
    return b.build("Syning", mat)


def hair_band(x, y, z):
    """Afstand ind i hårkransen; den hælder ned i nakken, og issen er barberet."""
    line = 1.745 - 0.3 * (y + 0.03)
    low = 0.05 + 0.45 * np.maximum(y - 0.01, 0)
    return np.minimum(np.minimum(line + 0.022 - z, z - line + low), y + 0.075)


def tonsure(body, mat):
    """Hårkransen: en skal af hovedets flade over ørerne, skaldet isse og pande."""
    ob = body.copy()
    ob.data = body.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = ob.data.name = "Tonsur"
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    mw = ob.matrix_world

    def keep(f):
        p = mw @ f.calc_center_median()
        if p.z < 1.6 or abs(p.x) > 0.11:
            return False
        return hair_band(p.x, p.y, p.z) > 0.0
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context="FACES")
    for v in bm.verts:
        v.co += v.normal * (0.002 if v.is_boundary else 0.0075)
    bm.to_mesh(ob.data)
    bm.free()
    for layer in [l for l in ob.data.uv_layers if l != ob.data.uv_layers.active]:
        ob.data.uv_layers.remove(layer)
    ob.data.uv_layers.active.name = "UVMap"
    for loop in ob.data.loops:
        p = mw @ ob.data.vertices[loop.vertex_index].co
        ob.data.uv_layers.active.data[loop.index].uv = region_uv(H_HAIR, abs(math.atan2(p.x, p.y)) / math.pi, min(max((p.z - 1.55) / 0.27, 0), 1))
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    return ob


# --- Ting, der fortæller, hvem de var -------------------------------------------------------

def card(center, right, up, w, h, bend=0.0):
    n = right.cross(up).normalized()
    rows = []
    for r in range(4):
        t = r / 3
        rows.append([center + right * (w * (s - 0.5)) + up * (h * (0.5 - t)) + n * (bend * (math.sin(math.pi * s) + 1.3 * t * t)) for s in (0, 0.5, 1)])
    return rows


def plate(habit, w, mat):
    """Blypladen i en snor om halsen; navnet er kradset ud."""
    b = Builder()
    c = habit.point(0.0, 1.2, 0.032)
    rows = card(c, Vector((1, 0, 0)), Vector((0, -0.12, 1)).normalized(), 0.085, 0.11, 0.004)
    v, f = grid(rows)
    b.add(v, [q[::-1] for q in f], w, grid_uvs(rows, K_PLATE))
    for s in (-1, 1):
        path = [c + Vector((s * 0.03, 0, 0.05))] + [habit.point(s * 0.5 * t, 1.25 + 0.21 * t, 0.028 - 0.03 * t) for t in (0.2, 0.4)]
        v, f, uv = tube(path, 0.0035, 4, K_ROPE, 2)
        b.add(v, f, w, uv)
    return b.build("Navneplade", mat, recalc=False)


def pages(habit, w, near, mat):
    """Sider fra navnebogen, hæftet på kutten; den sidste skriver er svøbt i dem."""
    b = Builder()
    count = 120 if LAST else 20
    for i in range(count):
        a = RND.uniform(-math.pi, math.pi)
        z = RND.uniform(0.14, 1.36) if LAST else RND.uniform(0.2, 0.95)
        p = habit.point(a, z, RND.uniform(0.016, 0.034))
        q = habit.point(a + 0.1, z, 0.025)
        right = (q - p).normalized()
        up = (habit.point(a, z + 0.08, 0.02) - habit.point(a, z - 0.08, 0.035)).normalized()
        roll = RND.uniform(-0.45, 0.45)
        right, up = right * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - right * math.sin(roll)
        k = RND.uniform(0.8, 1.25)
        rows = card(p, right, up, 0.105 * k, 0.15 * k, RND.uniform(0.008, 0.03))
        v, f = grid(rows)
        half = RND.choice((0, 1))
        x, y, ww, h = K_PAGE
        ws = w(p)
        b.add(v, [t[::-1] for t in f], ws, grid_uvs(rows, (x + half * ww // 2, y, ww // 2, h)))
    if LAST:
        # Halskrave af opslåede sider.
        for i in range(26):
            a = 2 * math.pi * i / 26 + RND.uniform(-0.08, 0.08)
            d = Vector((math.sin(a), -math.cos(a), 0))
            p = Vector((0, 0.0, 1.49)) + d * RND.uniform(0.15, 0.18)
            rows = card(p, Vector((math.cos(a), math.sin(a), 0)), (Vector((0, 0, 1)) * 0.8 + d * RND.uniform(0.2, 0.9)).normalized(), 0.1, RND.uniform(0.13, 0.19), 0.02)
            v, f = grid(rows)
            x, y, ww, h = K_PAGE
            b.add(v, f, near(p), grid_uvs(rows, (x + (i % 2) * ww // 2, y, ww // 2, h)))
    return b.build("Sider", mat, recalc=False)


def ink(covers, w, near, mat):
    """Blækket, der løber ud af hætten og ned ad brystet, lagt på det stof, det løber over."""
    verts, faces = [], []
    for ob in covers:
        base = len(verts)
        verts += [ob.matrix_world @ v.co for v in ob.data.vertices]
        faces += [tuple(base + i for i in p.vertices) for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    b = Builder()
    for i in range(13):
        x0, low = RND.uniform(-0.062, 0.062), RND.choice((RND.uniform(1.3, 1.42), RND.uniform(0.75, 1.25)))
        spread, r = RND.uniform(0.9, 1.6), RND.uniform(0.004, 0.012)
        path, n = [Vector((x0 * 0.8, -0.07, 1.585)), Vector((x0 * 0.9, -0.105, 1.545))], 14
        for k in range(n + 1):
            z = 1.515 + (low - 1.515) * k / n
            x = x0 * (1 + (spread - 1) * k / n) + 0.006 * math.sin(k * 1.3 + i)
            hit = tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
            y = hit[0].y - 0.002 if hit[0] else path[-1].y
            path.append(Vector((x, y if k == 0 else min(y, path[-1].y + 0.02), z)))
        radii = [r * (1.25 - 0.8 * k / (n + 2)) * RND.uniform(0.85, 1.15) for k in range(n + 2)] + [r * 0.95]
        v, f, _ = tube(path, radii, 5, K_VOID, 1)
        b.add(v, f, lambda p: HEAD if p.z > 1.53 else near(p) if p.z > 1.3 else w(p), [region_uv(K_VOID, 0.5, 0.9)] * len(v))
    return b.build("Blaek", mat)


def chains(habit, w, mat):
    """Jernkrave, lænker om håndleddene og en kæde på skrå over kroppen."""
    b = Builder()
    iron = lambda n: [region_uv(K_IRON, (i * 0.37) % 1, (i * 0.23) % 1) for i in range(n)]

    def add(vf, ws):
        b.add(*vf, ws, iron(len(vf[0])))
    add(torus(Vector((0, -0.022, 1.545)), Vector((0, 0.3, 1)), 0.071, 0.015, 16, 6), {"neck_01": 1.0})
    for s in "lr":
        h, t = (warp(p, {f"lowerarm_{s}": 1.0}) for p in bone_world(f"lowerarm_{s}"))
        u = (t - h).normalized()
        add(torus(t - u * 0.05, u, 0.039, 0.012, 14, 6), {f"lowerarm_{s}": 1.0})
        for i in range(6):
            p = t - u * 0.05 + Vector((0, 0, -0.06 - 0.042 * i))
            add(torus(p, Vector((1, 0, 0)) if i % 2 else Vector((0, 1, 0)), 0.014, 0.0045, 8, 4, 1.7, Vector((0, 0, 1))), {f"lowerarm_{s}": 1.0})
    path = []
    for i in range(160):
        a = 2 * math.pi * i / 160
        path.append(habit.point(a, 1.15 + 0.11 * math.sin(a + 0.5), 0.026))
    for i in range(160):
        a = 2 * math.pi * i / 160
        path.append(habit.point(a, 1.13 + 0.08 * math.sin(-a + 0.9), 0.034))
    at, last = 0.0, None
    k = 0
    for p, q in zip(path, path[1:]):
        if last is None or (p - last).length > 0.046:
            d = (q - p).normalized()
            n = Vector((p.x, p.y - CY, 0)).normalized()
            add(torus(p, n if k % 2 else d.cross(n), 0.0155, 0.0052, 7, 3, 1.75, d), w(p))
            last, k = p, k + 1
    return b.build("Kaeder", mat)


# --- Maling ---------------------------------------------------------------------------------

CLOTH = {"monk_brother": (0.37, 0.29, 0.215), "monk_chained": (0.40, 0.34, 0.27), "monk_whisper": (0.37, 0.38, 0.385),
         "monk_scribe": (0.50, 0.44, 0.33), "monk_last_scribe": (0.44, 0.38, 0.29)}[MODEL]
DARK = {"monk_brother": (0.20, 0.16, 0.125), "monk_chained": (0.25, 0.21, 0.17), "monk_whisper": (0.22, 0.23, 0.245),
        "monk_scribe": (0.27, 0.22, 0.17), "monk_last_scribe": (0.16, 0.13, 0.105)}[MODEL]
INK = (0.022, 0.02, 0.03)
DUST = (0.44, 0.40, 0.33)


def script(h, w, rng, line=13, left=0.1):
    """Skrevne linjer: 1, hvor der er blæk. Nogle navne er streget over."""
    out = np.zeros((h, w), np.float32)
    for y in range(line, h - line // 2, line):
        x = int(w * left)
        while x < w * (1 - left):
            n = int(rng.integers(8, 34))
            stroke = 0
            for i in range(x, min(x + n, int(w * (1 - left)))):
                if (i - x) % 3 == 0:
                    stroke = int(rng.integers(2, max(line - 5, 3)))
                    out[y - stroke // 2 : y + 2, i] = 1
                out[y - 1 + (i // 2) % 2, i] = 1
            if rng.random() < 0.12:
                out[y - 2 : y, x : x + n] = 1
            x += n + int(rng.integers(4, 9))
    return out


def paint_cloth():
    rng = np.random.default_rng(SEED)
    color, alpha = np.full((ATLAS, ATLAS, 3), 0.1, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    ragged = {"monk_brother": 0.06, "monk_chained": 0.22, "monk_whisper": 0.3, "monk_scribe": 0.16, "monk_last_scribe": 0.14}[MODEL]

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, a, hgt

    def piece(region, tint, offset, fx, fy, hem=0.0, holes=0.0, sides=0.0, writing=0.0, inked=0.0):
        _, _, w, h = region
        c, hgt, stain = weave(h, w, rng, offset, fx, fy)
        lum = c @ np.array((0.35, 0.5, 0.15), np.float32)
        lum = np.clip(lum / max(float(np.percentile(lum, 60)), 1e-3), 0.35, 1.6)
        c = np.asarray(tint, np.float32) * lum[..., None]
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
        # Slidt lyst, støvet og jord nedad; grønt af mug i pletter.
        worn = noise2(h, w, fy * 2.3, fx * 2.3, 4, offset + 31)
        c = mix(c, DUST, smoothstep(0.55, 0.8, worn) * 0.33)
        c = mix(c, (0.15, 0.17, 0.09), smoothstep(0.6, 0.78, noise2(h, w, fy * 1.7, fx * 1.7, 3, offset + 41)) * 0.45)
        if hem:
            c = mix(c, (0.13, 0.105, 0.075), smoothstep(0.62, 1.02, t + 0.35 * (stain - 0.5)) * 0.8)
        if writing:
            ink_ = script(h, w, rng) * smoothstep(0.35, 0.5, noise2(h, w, fy, fx, 2, offset + 51))
            c = mix(c, INK, ink_ * writing)
        if np.any(inked):
            run = noise2(h, w, 1.4, max(fx * 9, 6), 3, offset + 61)
            m = smoothstep(0.48, 0.6, run + inked)
            c = mix(c, INK, m * 0.95)
        a = np.ones((h, w), np.float32)
        if hem:
            a = (t < fray(h, w, rng, hem, offset + 3)[None, :]).astype(np.float32)
        if sides:
            edge = np.minimum(s, 1 - s)
            a *= edge > sides * smoothstep(0.1, 1.0, t) * noise2(h, w, 14, 2, 3, offset + 5)
        if holes:
            hole = noise2(h, w, fy * 3.5, fx * 2.4, 3, offset + 9) + holes * t
            c = mix(c, (0.09, 0.075, 0.055), smoothstep(0.69, 0.79, hole) * 0.7)
            a *= hole < 0.79
        # En sømkant langs skørtet.
        put(region, c, attached(a, 2), hgt)

    top_down = lambda h, k0, k1: (np.linspace(k0, k1, h)[:, None])
    inked = SCRIBE
    piece(K_ROBE, CLOTH, 100, 9, 4, hem=ragged, holes=0.02 if BROTHER else 0.1 if SCRIBE else 0.15, writing=0.85 if SCRIBE else 0)
    for i, s in enumerate("lr"):
        piece(K_SLEEVE[s], CLOTH, 200 + 30 * i, 4, 4, hem=ragged * 0.9, holes=0.0 if BROTHER else 0.1, inked=top_down(300, -0.45, 0.25) if inked else 0)
    for i, s in enumerate("fb"):
        piece(K_SCAP[s], DARK, 300 + 30 * i, 2, 4, hem=max(ragged * 0.8, 0.08), holes=0.0 if BROTHER else 0.12, sides=0.1,
              inked=top_down(300, 0.2, -0.3) if inked and s == "f" else 0)
    piece(K_HOOD, DARK, 400, 4, 3)
    piece(K_CAPE, DARK, 440, 5, 2, hem=max(ragged * 0.7, 0.07), holes=0.0 if BROTHER else 0.08,
          inked=0.42 * np.exp(-((np.linspace(0, 1, 360)[None, :] - 0.5) / 0.055) ** 2) - 0.25 if inked else 0)
    # Rebet og garnet.
    _, _, w, h = K_ROPE
    ys, xs = np.mgrid[0:h, 0:w]
    strand = 0.5 + 0.5 * np.sin(2 * math.pi * (ys / 25 + xs / w * 2))
    put(K_ROPE, mix((0.13, 0.10, 0.07), (0.46, 0.38, 0.26), strand * 0.85) * (0.75 + 0.5 * rng.random((h, w, 1))), 1.0, strand * 6)
    # Jern med rust.
    _, _, w, h = K_IRON
    n = noise2(h, w, 6, 6, 4, 510)
    put(K_IRON, mix((0.16, 0.155, 0.15), (0.34, 0.17, 0.08), smoothstep(0.4, 0.65, n)) * (0.7 + 0.5 * n)[..., None], 1.0, n * 5)
    # Siderne: to forskellige blade ved siden af hinanden.
    x, y, w, h = K_PAGE
    for k in range(2):
        hw = w // 2
        n = noise2(h, hw, 5, 3, 4, 600 + k)
        c = mix((0.43, 0.37, 0.275), (0.60, 0.55, 0.445), n)
        edge = np.minimum(np.linspace(0, 1, hw)[None, :], 1 - np.linspace(0, 1, hw)[None, :]) + np.zeros((h, 1))
        edge = np.minimum(edge, np.minimum(np.linspace(0, 1, h)[:, None], 1 - np.linspace(0, 1, h)[:, None]))
        c = mix(c, (0.27, 0.19, 0.11), smoothstep(0.1, 0.0, edge + 0.08 * (n - 0.5)) * 0.8)
        c = mix(c, (0.07, 0.05, 0.05), script(h, hw, rng, 14, 0.14) * 0.9)
        c = mix(c, INK, smoothstep(0.66, 0.72, noise2(h, hw, 4, 2, 3, 640 + k)))
        put((x + k * hw, y, hw, h), c, (edge > 0.05 * noise2(h, hw, 20, 9, 2, 650 + k)).astype(np.float32), n * 4)
    _, _, w, h = K_VOID
    put(K_VOID, np.full((h, w, 3), INK if SCRIBE else (0.012, 0.012, 0.015), np.float32), 1.0, 0.0)
    # Navnepladen: bly med en ramme og dybe, krydsede ridser, hvor navnet stod.
    _, _, w, h = K_PLATE
    n = noise2(h, w, 6, 4, 4, 700)
    c = mix((0.25, 0.25, 0.245), (0.47, 0.465, 0.44), n)
    ys, xs = np.mgrid[0:h, 0:w]
    scratch = np.zeros((h, w), np.float32)
    for _ in range(30):
        x0, y0, a = rng.uniform(0.15, 0.85) * w, rng.uniform(0.35, 0.65) * h, rng.uniform(-0.6, 0.6)
        d = np.abs((xs - x0) * math.sin(a) - (ys - y0) * math.cos(a))
        along = np.abs((xs - x0) * math.cos(a) + (ys - y0) * math.sin(a))
        scratch = np.maximum(scratch, (d < 1.1) * (along < rng.uniform(10, 32)))
    e = np.minimum(np.minimum(xs, w - 1 - xs), np.minimum(ys, h - 1 - ys))
    frame_ = np.exp(-((e - 11) / 2.0) ** 2)
    c = mix(c, (0.75, 0.74, 0.70), scratch * 0.8)
    c = mix(c, (0.10, 0.10, 0.10), frame_ * 0.7)
    put(K_PLATE, c, 1.0, n * 2 - scratch * 4 - frame_ * 4)
    return new_image(f"T_{TAG}_Stof", color, alpha), new_image(f"T_{TAG}_Stof_N", normal_map(height, 0.5), noncolor=True)


def paint_skin(body, eyes, images, sockets):
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, cav = g[:, :3], g[:, 6]
    x, y, z = p.T
    ax = np.abs(x)
    us, vs = (xs + 0.5) / H_BODY[2], (ys + 0.5) / H_BODY[3]
    blot, fine = noise3(p, 9), noise3(p, 60, 3, 5.0)
    col = mix((0.44, 0.415, 0.355), (0.60, 0.57, 0.49), fine)
    col = mix(col, (0.34, 0.30, 0.33), smoothstep(0.5, 0.75, blot) * 0.5)
    col = mix(col, (0.45, 0.40, 0.24), smoothstep(0.55, 0.8, noise3(p, 6, 2, 9.0)) * 0.35)
    lum = sample_image(images["color"], np.clip(us, 0, 1), np.clip(vs, 0, 1)) @ np.array((0.3, 0.59, 0.11), np.float32)
    col *= np.clip(0.6 + 0.4 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.5, 1.15)[:, None]
    col *= (1 - 0.45 * smoothstep(0.03, 0.22, cav))[:, None]
    bumps = fine + noise3(p, 130, 2, 2.0) * 0.5
    if FACE:
        socket = np.zeros(len(p), np.float32)
        for c in sockets.values():
            d2 = ((x - c.x) / 0.025) ** 2 + ((z - c.z) / 0.02) ** 2 + ((y - c.y) / 0.045) ** 2
            socket = np.maximum(socket, np.exp(-d2 ** 1.3))
        col = mix(col, (0.11, 0.065, 0.075), socket * 0.85)
        cheek = np.exp(-((ax - 0.052) / 0.018) ** 2 - ((z - lip_z() - 0.02) / 0.022) ** 2) * (y < 0.0)
        col *= (1 - 0.42 * cheek)[:, None]
        # Munden: presset sammen, mørk, med betændte huller efter nålen og gammelt blod.
        near = (y < -0.06).astype(np.float32)
        gone = np.exp(-(x / 0.034) ** 4 - ((z - lip_z()) / 0.012) ** 2) * near
        col = mix(col, (0.33, 0.13, 0.12), gone * 0.65)
        col = mix(col, (0.05, 0.02, 0.02), np.exp(-(x / 0.033) ** 6 - ((z - lip_z()) / 0.0022) ** 2) * near)
        for i in range(6):
            for dz in (0.0125, -0.0125):
                d = np.hypot(x + 0.026 - 0.0104 * i, z - lip_z() - dz)
                col = mix(col, (0.22, 0.03, 0.025), np.exp(-(d / 0.0045) ** 2) * near * 0.9)
        drip = noise3(np.stack([x * 170, 0 * x, z * 6], -1), 1.0, 2, 3.0)
        col = mix(col, (0.17, 0.03, 0.025), near * smoothstep(lip_z(), lip_z() - 0.014, z) * smoothstep(0.035, 0.02, ax) * smoothstep(0.55, 0.64, drip) * 0.75)
        # Tonsurens stubbe.
        top = smoothstep(1.69, 1.73, z + 0.3 * (y + 0.03)) * (y > -0.075)
        col = mix(col, (0.30, 0.27, 0.24), top * smoothstep(0.45, 0.62, noise3(p, 420, 1, 8.0)) * 0.35)
        band = smoothstep(-0.004, 0.006, hair_band(x, y, z) + 0.01 * (noise3(p, 200, 1, 3.0) - 0.5)) * smoothstep(1.58, 1.62, z)
        col = mix(col, (0.19, 0.165, 0.145), band * 0.9)
    dirty = np.maximum(smoothstep(0.64, 0.82, ax + 0.08 * (blot - 0.5)) * 0.5, smoothstep(0.2, 0.0, z + 0.05 * (blot - 0.5)) * 0.75)
    col = mix(col, (0.12, 0.095, 0.075), dirty)
    if SCRIBE:
        edge = smoothstep(0.50, 0.66, ax + 0.16 * (noise3(p, 24, 3, 6.0) - 0.5))
        col = mix(col, INK, edge * 0.97)
    color = np.full((ATLAS, ATLAS, 3), 0.3, np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    color[ys, xs], height[ys, xs] = np.clip(col, 0, 1), bumps
    base = np.zeros((ATLAS, ATLAS, 2), np.float32)
    base[ys, xs] = (sample_image(images["normal"], np.clip(us, 0, 1), np.clip(vs, 0, 1))[:, :2] * 2 - 1) * 0.9
    hx, hy, w, h = H_HAIR
    n = noise2(h, w, 3, 150, 2, 800)
    color[hy:hy + h, hx:hx + w] = mix((0.13, 0.11, 0.10), (0.42, 0.39, 0.35), smoothstep(0.25, 0.8, n))
    height[hy:hy + h, hx:hx + w] = n * 5
    # Øjnene: matte og hvide som kogte.
    hx, hy, w, h = H_EYE
    yy, xx = (np.mgrid[0:h, 0:w] + 0.5) / w * 2 - 1
    r = np.hypot(xx, yy)
    c = mix((0.62, 0.60, 0.54), (0.43, 0.26, 0.22), smoothstep(0.45, 0.95, r + 0.3 * (noise2(h, w, 12, 12, 3, 90.0) - 0.5)))
    c = mix(c, (0.50, 0.54, 0.55), smoothstep(0.36, 0.30, r))
    c = mix(c, (0.36, 0.39, 0.41), smoothstep(0.16, 0.10, r))
    color[hy:hy + h, hx:hx + w] = c
    return new_image(f"T_{TAG}_Hud", color), new_image(f"T_{TAG}_Hud_N", normal_map(height, 0.5, base), noncolor=True)


def eye_uvs(eyes, centers):
    me = eyes.data
    for layer in list(me.uv_layers)[1:]:
        me.uv_layers.remove(layer)
    me.uv_layers[0].name = "UVMap"
    for loop in me.loops:
        p = eyes.matrix_world @ me.vertices[loop.vertex_index].co
        c = centers[1 if p.x > 0 else -1]
        me.uv_layers[0].data[loop.index].uv = region_uv(H_EYE, *[min(max(0.5 + d / 0.036, 0), 1) for d in (p.x - c.x, p.z - c.z)])


# --- Billeder ---------------------------------------------------------------------------------

def sheet(prefix):
    """Fire sider og et nærbillede i Cycles (skyen har ikke et grafikkort til Eevee)."""
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.device, sc.cycles.samples = "CYCLES", "CPU", 16
    sc.view_settings.view_transform = "Standard"
    sc.world = sc.world or bpy.data.worlds.new("World")
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value, bg.inputs["Strength"].default_value = (0.10, 0.11, 0.13, 1), 1.0
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    suns = []
    for energy, color in ((3.4, (1, 0.9, 0.76)), (1.4, (0.6, 0.72, 1.0))):
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy, sun.data.color, sun.data.angle = energy, color, 0.1
        sc.collection.objects.link(sun)
        suns.append(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, deg, zc, scale, size in (("a", 0, 0.95, 2.1, (440, 560)), ("b", 40, 0.95, 2.1, (440, 560)), ("c", 90, 0.95, 2.1, (440, 560)),
                                       ("d", 180, 0.95, 2.1, (440, 560)), ("h", 20, 1.55, 0.62, (560, 560))):
        a = math.radians(deg)
        cam.data.ortho_scale = scale
        sc.render.resolution_x, sc.render.resolution_y = size
        cam.location = (math.sin(a) * 4, -math.cos(a) * 4, zc)
        cam.rotation_euler = (math.radians(90), 0, a)
        suns[0].rotation_euler = (math.radians(50), 0, a - math.radians(35))
        suns[1].rotation_euler = (math.radians(65), 0, a + math.radians(140))
        sc.render.filepath = f"{prefix}_{MODEL}_{name}.png"
        bpy.ops.render.render(write_still=True)


# --- Hovedprogram ------------------------------------------------------------------------------

def open_base():
    if os.path.exists(os.path.join(kit.MONSTERS, "monster_base.blend")):
        start(MODEL)
    else:
        kit._model[0] = MODEL
        bpy.ops.wm.open_mainfile(filepath=os.path.join(kit.MONSTERS, "human_male.blend"))
        for o in [o for o in bpy.data.objects if o.name.startswith("HM_")]:
            bpy.data.objects.remove(o, do_unlink=True)


def main():
    open_base()
    body, eyes = bpy.data.objects["SuperHero_Male"], bpy.data.objects["Eyes"]
    for ob in (body, eyes):
        ob.hide_viewport = ob.hide_render = False
        ob.hide_set(False)
    bpy.data.objects.remove(bpy.data.objects["Eyebrows"], do_unlink=True)
    body.name = body.data.name = "Krop"
    eyes.name = eyes.data.name = "Oejne"
    images = base_images()
    weld(body)
    shape(body)
    shape(eyes, True)
    sockets = eye_centers(eyes)

    cloth = flat_material("Stof", (0.3, 0.3, 0.3))
    skin = flat_material("Hud", (0.5, 0.5, 0.45))
    near, habit = NearWeights(body), Habit(body)
    w = habit_weights(near)
    cloths = [robe(habit, w, cloth), sleeves(cloth), belt(habit, w, cloth)]
    skins = [body]
    cloths.append(cape(body, near, cloth))
    if not CHAINED:
        cloths.append(scapular(habit, w, cloth))
    if FACE:
        cloths += [hood_down(near, cloth), stitches_mouth(Front(body), cloth)]
        skins += [tonsure(body, skin), eyes]
    else:
        cloths.append(hood_up(cloth))
        bpy.data.objects.remove(eyes, do_unlink=True)
    if CHAINED:
        cloths.append(chains(habit, w, cloth))
    if BROTHER or WHISPER:
        cloths.append(plate(habit, w, cloth))
    if SCRIBE:
        cloths += [pages(habit, w, near, cloth), ink([o for o in cloths if o.name.startswith(("Kutte", "Skulder"))], w, near, cloth)]
    keep_visible(body)
    if FACE:
        decimate(body, 0.55 if CHAINED else 0.75)
        decimate(eyes, 0.5)
        eye_uvs(eyes, sockets)
    hud = painted_material(f"{TAG}_Hud", *paint_skin(body, eyes, images, sockets), rough=0.35 if SCRIBE else 0.62)
    stof = painted_material(f"{TAG}_Stof", *paint_cloth(), rough=0.95, clip=True)
    for obs, mat in ((skins, hud), (cloths, stof)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)
    shade([*skins, *cloths], reach=0.12, floor=0.42)
    multiply_shade(hud)
    multiply_shade(stof)
    kit.RENDER = None
    finish()
    if RENDER:
        sheet(RENDER)


main()

"""Bygger kongens hird og Kongen uden navn til krypten under klosteret, ud fra grundfilens Superhero-krop.

De er døde krigere, tørret ind over knoglerne. Som munkene og ligene mangler de noget af ansigtet: hirdens hjelme har
brillemaske, og kongen bærer en dødsmaske, hvor trækkene er slidt væk, og en navneplade uden navn.

Kør fra repoets rod, én model ad gangen:
    blender -b -P packages/client/scripts/blender/build_warriors.py -- --model warrior_hird
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/warrior_hird.blend -P packages/client/scripts/blender/bind_and_export.py
Uden Blender: `python build_warriors.py -- --model ...` med pip-pakken bpy.

Modeller (--model):
    warrior_hird   Kongens hirdmand: brynje, brillehjelm med brynjekrave, skæg, armskinner, benviklinger og laset kappe.
    warrior_king   Kongen uden navn: krone og dødsmaske af guld, hvidt hår, pelskrave, lang kappe, skulderplader og navneplade.

Valgfrit efter "--": --render F (Cycles), --no-save. Våbnene er løse genstande, som spillet lægger i hænderne.
"""

import math
import os
import random
import sys

import bpy  # før bmesh: som pip-pakke findes bmesh først bagefter
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monster_kit import *  # noqa: E402,F403

MODEL = arg("--model", "warrior_hird")
MODELS = ("warrior_hird", "warrior_king")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vælg {', '.join(MODELS)})")
KING = MODEL == "warrior_king"
SEED = MODELS.index(MODEL) + 41
RND = random.Random(SEED)
TAG = "KongenUdenNavn" if KING else "Hirdmand"

SHAPE.update({"thick": {"pelvis": 0.92, "spine": 0.9, "neck": 0.8, "clavicle": 0.95, "upperarm": 0.78, "lowerarm": 0.76, "hand": 0.95,
                        "finger": 0.85, "thigh": 0.82, "calf": 0.84, "foot": 1.06}, "lean": 0.04, "drop": 0.01, "arm": 0.0, "finger": 0.1})

# Teksturfelter (x, y, bredde, højde) på 1024 px: huden, stoffet og metallet.
H_BODY = (0, 0, 1024, 1024)
K_CAPE, K_BAND, K_FUR = (0, 0, 640, 640), (0, 640, 1024, 84), (640, 0, 384, 320)
K_HAIR, K_TUNIC, K_ROPE = (640, 320, 384, 320), (0, 724, 896, 300), (896, 724, 128, 300)
M_MAIL, M_SLEEVE, M_SKIRT = (0, 0, 640, 400), (640, 0, 384, 220), (0, 400, 640, 224)
M_PLATE, M_TRIM, M_MASK = (640, 220, 384, 404), (0, 624, 1024, 80), (0, 704, 320, 320)
M_ROUGH = (320, 704, 320, 320)


# --- Hovedet -------------------------------------------------------------------------------

def sockets(body, centers):
    """Øjenhullerne lukkes, glattes og trykkes ind, så der er tomme huler bag masken."""
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    low = min(c.z for c in centers.values()) - 0.1
    edges = [e for e in bm.edges if e.is_boundary and all((mw @ v.co).z > low for v in e.verts)]
    made = bmesh.ops.holes_fill(bm, edges=edges, sides=200)["faces"]
    uv = bm.loops.layers.uv.active
    for f in made:
        for loop in f.loops:
            loop[uv].uv = next((l[uv].uv for l in loop.vert.link_loops if l.face not in made), loop[uv].uv)
    bmesh.ops.poke(bm, faces=made)
    bm.to_mesh(body.data)
    bm.free()
    near = lambda p: max(math.exp(-(((p.x - c.x) / 0.024) ** 2 + ((p.z - c.z) / 0.019) ** 2)) for c in centers.values()) * smooth01(0.0, -0.02, p.y - c_y)
    c_y = sum(c.y for c in centers.values()) / 2 + 0.03
    relax(body, near, 14)
    for v in body.data.vertices:
        p = mw @ v.co
        if p.z > low:
            v.co = inv @ (p + Vector((0, 0.022 * near(p) ** 1.5, 0)))
    body.data.update()


class Skull:
    """Hovedets omkreds som formel, så hjelm, krone, maske og hår kan lægges uden på i samme mål."""

    def __init__(self, body, centers):
        pts = [body.matrix_world @ v.co for v, w in zip(body.data.vertices, weights_of(body)) if w.get("Head", 0) > 0.9]
        eye = sum(c.z for c in centers.values()) / 2
        pts = [p for p in pts if p.z > eye - 0.03]
        y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
        self.c = Vector((0, (y0 + y1) / 2, eye + 0.012))
        self.rx, self.ry, self.rz = 0.089, (y1 - y0) / 2 + 0.008, max(p.z for p in pts) - self.c.z + 0.014
        self.eye = eye

    def at(self, a, z, out=0.0):
        """Punktet i retningen a (0 fortil) i højden z, `out` meter uden på."""
        t = (z - self.c.z) / self.rz
        k = math.sqrt(max(1 - t * t, 0)) if t > 0 else 1 - 0.20 * min((self.c.z - z) / 0.12, 1.3) ** 2
        return Vector((math.sin(a) * (self.rx * k + out), self.c.y - math.cos(a) * (self.ry * k + out), z))

    def dome(self, b, region, out, z0, weights=HEAD, cols=24, rows=7):
        pts = []
        for r in range(rows):
            z = z0 + (self.c.z + self.rz + out - z0) * math.sin(math.pi / 2 * r / (rows - 1))
            t = max(0.0, (z - self.c.z) / (self.rz + out))
            k = math.sqrt(max(1 - t * t, 0))
            pts.append([Vector((math.sin(a) * (self.rx + out) * k, self.c.y - math.cos(a) * (self.ry + out) * k, z)) for a in (2 * math.pi * i / cols for i in range(cols + 1))])
        v, f = grid(pts)
        b.add(v, f, weights, grid_uvs(pts, region))

    def ring(self, b, z, out, small, region, weights=HEAD, tilt=0.0):
        path = [self.at(a, z + tilt * math.cos(a), out) for a in (2 * math.pi * i / 28 for i in range(29))]
        v, f, _ = tube(path, small, 6, region)
        b.add(v, f, weights, [region_uv(region, (i // 7) / 28, (i % 7) / 6) for i in range(len(v))])


def mask(b, sk, top, bottom, side, region, full):
    """Maskens flade foran ansigtet. Huller til øjnene (og brillens omrids) klippes i teksturen, se mask_alpha."""
    rows, cols, pts = 15, 21, []
    for r in range(rows):
        z = top + (bottom - top) * r / (rows - 1)
        row = []
        for c in range(cols):
            a = side * (-1 + 2 * c / (cols - 1))
            nose = math.exp(-(a / 0.13) ** 2) * smooth01(sk.eye + 0.012, sk.eye - 0.02, z) * smooth01(sk.eye - 0.066, sk.eye - 0.044, z)
            brow = math.exp(-((z - sk.eye - 0.024) / 0.009) ** 2) * (1 - 0.5 * abs(a) / side)
            eye = sum(math.exp(-(((a - s * 0.36) / 0.17) ** 2 + ((z - sk.eye) / 0.013) ** 2)) for s in (-1, 1))
            chin = smooth01(sk.eye - 0.08, bottom, z) if full else 0.0
            row.append(sk.at(a, z, -0.003 + 0.022 * nose + 0.008 * brow - 0.005 * eye + 0.006 * chin * math.exp(-(a / 0.3) ** 2)))
        pts.append(row)
    v, f = grid(pts)
    b.add(v, f, HEAD, grid_uvs(pts, region))


def helmet(sk, metal):
    """Hirdens hjelm: kuppel, kam af bronze, pandebånd, brillemaske og en brynjekrave bagom ned over skuldrene."""
    b = Builder()
    rim = sk.eye + 0.03
    sk.dome(b, M_PLATE, 0.012, rim)
    sk.ring(b, rim, 0.014, 0.0075, M_TRIM)
    path = []
    for i in range(13):                                   # kammen fra panden over issen til nakken
        a = math.radians(-78 + 156 * i / 12)
        path.append(Vector((0, sk.c.y + math.sin(a) * (sk.ry + 0.016), sk.c.z + math.cos(a) * (sk.rz + 0.018))))
    v, f, _ = tube(path, [0.005 + 0.007 * math.sin(math.pi * i / 12) for i in range(13)], 6, M_TRIM)
    b.add(v, f, HEAD, [region_uv(M_TRIM, (i // 7) / 12, (i % 7) / 6) for i in range(len(v))])
    for s in (-1, 1):                                     # to bånd på tværs
        path = [Vector((s * math.sin(a) * (sk.rx + 0.014), sk.c.y, sk.c.z + math.cos(a) * (sk.rz + 0.014))) for a in (math.radians(8 + 72 * i / 7) for i in range(8))]
        v, f, _ = tube(path, 0.006, 5, M_TRIM)
        b.add(v, f, HEAD, [region_uv(M_TRIM, (i // 6) / 7, (i % 6) / 5) for i in range(len(v))])
    mask(b, sk, rim, sk.eye - 0.07, 1.0, M_MASK, False)
    for s in (-1, 1):                                     # øjenbryn af bronze, der mødes over næsen
        path = [sk.at(s * (0.03 + 0.88 * i / 9), sk.eye + 0.016 + 0.013 * math.sin(math.pi * (0.15 + 0.75 * i / 9)), 0.009) for i in range(10)]
        v, f, _ = tube(path, [0.0065 - 0.0003 * i for i in range(10)], 5, M_TRIM)
        b.add(v, f, HEAD, [region_uv(M_TRIM, (i // 6) / 9, (i % 6) / 5) for i in range(len(v))])
    pts = []
    for r in range(8):                                    # brynjekraven
        t = r / 7
        z = rim - 0.004 - 0.20 * t
        out = 0.006 + 0.075 * smooth01(0.45, 1.0, t)
        pts.append([sk.at(a, z + 0.02 * t * math.cos(a), out + 0.004 * math.sin(a * 9 + 2 * t)) for a in (math.radians(62 + 236 * c / 22) for c in range(23))])
    v, f = grid(pts)

    def w(p):
        k = smooth01(rim - 0.06, rim - 0.17, p.z)
        return {"Head": 1 - k, "neck_01": k * 0.5, "spine_03": k * 0.5}
    b.add(v, f, w, grid_uvs(pts, M_SKIRT))
    return b.build("Hjelm", metal, recalc=False)


def crown(sk, metal):
    """Kongens krone, hvor nogle af takkerne er knækket, og dødsmasken under den."""
    b = Builder()
    z = sk.eye + 0.046
    pts = []
    for r in range(4):
        pts.append([sk.at(a, z + 0.034 * r / 3 + 0.004 * math.cos(a), 0.015 + 0.004 * r / 3 + (0.006 * r / 3)) for a in (2 * math.pi * i / 32 for i in range(33))])
    v, f = grid(pts)
    b.add(v, f, HEAD, [region_uv(M_TRIM, (i % 33) / 32, (i // 33) / 3) for i in range(len(v))])
    sk.ring(b, z, 0.016, 0.0055, M_TRIM)
    sk.ring(b, z + 0.034, 0.023, 0.0045, M_TRIM)
    for i in range(11):
        a = 2 * math.pi * i / 11
        p = sk.at(a, z + 0.034, 0.023)
        d = Vector((math.sin(a) * 0.25, -math.cos(a) * 0.25, 1)).normalized()
        broken = i in (3, 7, 8)
        n = 0.022 if broken else 0.085 if i == 0 else 0.062
        q = Vector((math.cos(a), math.sin(a), 0))
        o = d.cross(q).normalized()
        rows = [[p + d * n * t + q * s * (0.0125 * (1 - t) + (0.006 if broken else 0.0005)) + o * k for s, k in ((-1, 0), (0, 0.006 * (1 - t) + 0.001), (1, 0), (0, -0.006 * (1 - t) - 0.001), (-1, 0))]
                for t in (0, 0.5, 1)]
        vv, ff = grid(rows)
        b.add(vv, ff, HEAD, grid_uvs(rows, M_ROUGH))
    mask(b, sk, z + 0.004, sk.eye - 0.118, 1.15, M_MASK, True)
    return b.build("Krone", metal, recalc=False)


def hair(sk, body, cloth):
    """Skæg og hår som strimler med klippet alfa; kongens hår hænger ned ad ryggen."""
    b = Builder()
    tree = limb_tree(body, "spine", "clavicle", "neck")

    def curtain(a0, a1, level, length, out, flare, n, weights, seed, arc=0.0):
        for k in range(n):
            mid = a0 + (a1 - a0) * (k + 0.5) / n
            top = level + arc * mid * mid + RND.uniform(-0.004, 0.004) * (arc > 0)
            half = (a1 - a0) / n * 0.75
            long = length * (0.75 + 0.5 * RND.random())
            pts = []
            for r in range(7):
                t = r / 6
                row = []
                for c in (-1, 0, 1):
                    p = sk.at(mid + half * c * (1 - 0.55 * t), top, out + 0.004 * (1 - abs(c)) + flare * t ** 0.7)
                    p.z = top - long * t
                    q = Vector((0, sk.c.y + 0.03, p.z))
                    d = Vector((p.x, p.y - q.y, 0))
                    hit = tree.ray_cast(q + d.normalized() * 0.5, -d.normalized(), 0.5)
                    if hit[0] and 0.5 - hit[3] + 0.03 > d.length and p.z < top - 0.04:
                        p = q + d.normalized() * min(0.5 - hit[3] + 0.03, d.length + 0.06)
                        p.z = top - long * t
                    row.append(p)
                pts.append(row)
            v, f = grid(pts)
            b.add(v, f, weights(top), grid_uvs(pts, column(K_HAIR, (k * 5 + seed) % 8, 8)))

    def falling(top):
        def w(p):
            k = smooth01(top - 0.05, top - 0.2, p.z)
            return {"Head": 1 - k, "spine_03": k}
        return w
    beard = lambda top: HEAD
    chin = sk.eye - 0.078
    if KING:
        sk.dome(b, K_HAIR, 0.006, sk.eye + 0.05)
        curtain(1.0, 2 * math.pi - 1.0, sk.eye + 0.04, 0.42, 0.010, 0.05, 14, falling, 1)
        curtain(1.15, 2 * math.pi - 1.15, sk.eye + 0.03, 0.34, 0.005, 0.03, 11, falling, 3)
        curtain(-0.8, 0.8, sk.eye - 0.10, 0.26, -0.006, 0.045, 7, beard, 2, 0.012)
    else:
        curtain(-1.25, 1.25, chin - 0.004, 0.16, -0.012, 0.03, 9, beard, 1, 0.045)
        curtain(-0.7, 0.7, chin - 0.012, 0.2, -0.014, 0.04, 5, beard, 4, 0.03)
        for s in (-1, 1):                                 # overskægget
            path = [sk.at(s * (0.02 + 0.5 * (i / 7) ** 0.8), chin + 0.016 - 0.075 * (i / 7) ** 1.7, 0.004 + 0.016 * math.sin(math.pi * (0.25 + 0.6 * i / 7))) for i in range(8)]
            v, f, uv = tube(path, [0.006, 0.0095, 0.0105, 0.010, 0.0085, 0.007, 0.0045, 0.0015], 6, column(K_HAIR, 7, 8), 1)
            b.add(v, f, HEAD, uv)
    for s, n in ((-1, 0.17), (1, 0.2), (0, 0.27)):       # fletninger i skægget
        start = sk.at(s * 0.42, chin - (0.035 if KING else 0.03), 0.022)
        path = [start + Vector((s * 0.01 * i / 6, -0.035 * math.sin(math.pi / 2 * i / 7) , -n * i / 7)) for i in range(8)]
        v, f, uv = tube(path, [0.006, 0.0125, 0.009, 0.012, 0.0085, 0.0105, 0.006, 0.009], 6, column(K_HAIR, 7, 8), 3)
        b.add(v, f, HEAD, uv)
    return b.build("Haar", cloth, recalc=False)


# --- Brynje, plader og stof -------------------------------------------------------------------

def arm_line(side):
    a = warp(bone_world(f"upperarm_{side}")[0], {f"upperarm_{side}": 1.0})
    return a, warp(bone_world(f"upperarm_{side}")[1], {f"upperarm_{side}": 1.0}), warp(bone_world(f"lowerarm_{side}")[1], {f"lowerarm_{side}": 1.0})


def mail(body, mat):
    """Brynjen: en glattet skal om krop og overarme med kroppens egne vægte."""
    ob = body.copy()
    ob.data = body.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = ob.data.name = "Brynje"
    mw = ob.matrix_world
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    cuts = []
    for s in "lr":
        a, e, _ = arm_line(s)
        cuts.append((a.lerp(e, 0.9), (e - a).normalized()))
    top = warp(Vector((0, 0, 1.55)), {"spine_03": 1.0}).z
    for p, n in [*cuts, (Vector((0, 0, 0.93)), Vector((0, 0, 1))), (Vector((0, 0, top)), Vector((0, 0, 1)))]:
        cut_level(bm, mw, p, n)
    mid = lambda f: mw @ f.calc_center_median()
    gone = [f for f in bm.faces if not 0.93 < mid(f).z < top or any((mid(f) - p).dot(n) > 0 and abs(mid(f).x) > 0.2 for p, n in cuts)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    relax(ob, lambda p: 1.0, 7)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    for v in bm.verts:
        p = mw @ v.co
        v.co += v.normal * (0.016 + 0.003 * math.sin(p.z * 45 + 9 * p.x))
    bm.to_mesh(ob.data)
    bm.free()
    me = ob.data
    for layer in [l for l in me.uv_layers if l != me.uv_layers.active]:
        me.uv_layers.remove(layer)
    me.uv_layers.active.name = "UVMap"
    co = [mw @ v.co for v in me.vertices]
    arms = {s: arm_line(s)[:2] for s in "lr"}
    for poly in me.polygons:
        c = sum((co[i] for i in poly.vertices), Vector()) / len(poly.vertices)
        out = []
        side = "l" if (c.x > 0) == (arms["l"][0].x > 0) else "r"
        a, e = arms[side]
        axis = (e - a).normalized()
        sleeve = (c - a).dot(axis) > 0.03 and (c - a - axis * (c - a).dot(axis)).length < 0.1 and abs(c.x) > 0.2
        u, w = frame(axis)
        for li in poly.loop_indices:
            p = co[me.loops[li].vertex_index]
            if sleeve:
                r = p - a
                out.append((math.atan2(r.dot(u), r.dot(w)) / (2 * math.pi) + 0.5, r.dot(axis) / (e - a).length))
            else:
                out.append((math.atan2(p.x, -p.y) / (2 * math.pi) + 0.5, (p.z - 0.93) / (top - 0.93)))
        split = max(q[0] for q in out) - min(q[0] for q in out) > 0.5
        for li, (x, y) in zip(poly.loop_indices, out):
            x += 1.0 if split and x < 0.5 else 0.0
            me.uv_layers.active.data[li].uv = region_uv(M_SLEEVE if sleeve else M_MAIL, min(0.93 * x, 1), min(max(y, 0), 1))
    me.materials.clear()
    me.materials.append(mat)
    decimate(ob, 0.42)
    return ob


def skirt(b, surf, top, bottom, margin, region, cols=36, wave=0.0, split=0.0):
    """Et skørt hele vejen rundt; den nederste kant er laset i teksturen."""
    pts = []
    for r in range(8):
        t = r / 7
        z = top + (bottom - top) * t
        hip = smooth01(top, 0.86, z)
        row = []
        for c in range(cols + 1):
            a = 2 * math.pi * c / cols
            wide = 1 / math.hypot(math.sin(a) / (0.185 + 0.05 * t), math.cos(a) / (0.135 + 0.07 * t))
            base = surf.radius(a, max(z, 0.97), 0.01) + margin
            rad = base * (1 - hip) + max(wide + margin, base * 0.9) * hip + wave * t * math.sin(a * 9)
            row.append(Vector((math.sin(a) * rad, 0.01 - math.cos(a) * rad, z)))
        pts.append(row)
    v, f = grid(pts)
    b.add(v, f, leg_weights(0.98, 0.1), grid_uvs(pts, region))


def sleeve(b, tree, p0, p1, bone, region, out, flare=0.0, rows=5, sides=12, reach=0.14, rim=0.0055):
    """Skinne eller plade om en arm eller et ben, med kant i begge ender."""
    axis = (p1 - p0).normalized()
    u, w = frame(axis)
    pts, r = [], 0.045
    for i in range(rows):
        t = i / (rows - 1)
        c, ds = p0.lerp(p1, t), []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            hit = tree.ray_cast(c + (u * math.cos(a) + w * math.sin(a)) * reach, -(u * math.cos(a) + w * math.sin(a)), reach)
            r = reach - hit[3] if hit[0] else r
            ds.append(r)
        m = sum(ds) / sides
        pts.append([c + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * (max(0.6 * ds[k % sides] + 0.4 * m, ds[k % sides]) + out + flare * (2 * t - 1) ** 2) for k in range(sides + 1)])
    v, f = grid(pts)
    b.add(v, f, {bone: 1.0}, grid_uvs(pts, region))
    for row in (pts[0], pts[-1]):
        v, f, _ = tube(row, rim, 5, M_TRIM)
        b.add(v, f, {bone: 1.0}, [region_uv(M_TRIM, (i // 6) / sides, (i % 6) / 5) for i in range(len(v))])


def armour(body, surf, metal):
    b = Builder()
    skirt(b, surf, 1.0, 0.66 if KING else 0.72, 0.02, M_SKIRT)
    for s in "lr":
        a, e, h = arm_line(s)
        sleeve(b, limb_tree(body, "lowerarm"), e.lerp(h, 0.28), e.lerp(h, 0.92), f"lowerarm_{s}", M_PLATE, 0.007, 0.006)
        if KING:
            k0, k1 = (warp(p, {f"calf_{s}": 1.0}) for p in bone_world(f"calf_{s}"))
            sleeve(b, limb_tree(body, "calf", "thigh"), k0.lerp(k1, 0.08), k0.lerp(k1, 0.82), f"calf_{s}", M_PLATE, 0.01, 0.008)
            # Skulderplader: tre lameller, der ligger ud over hinanden.
            d = (e - a).normalized()
            up = (Vector((0, 0, 1)) - d * d.z).normalized()
            side = d.cross(up)
            for i in range(3):
                c, size = a + d * (-0.005 + 0.05 * i) - up * 0.012, 0.098 - 0.011 * i
                rows = []
                for r in range(5):
                    t = r / 4
                    lift = math.cos(t * math.pi / 2 * 0.72)
                    rows.append([c + d * (0.075 * t - 0.02) + (up * math.cos(q) + side * math.sin(q)) * size * (0.78 + 0.3 * lift) for q in (math.radians(-105 + 210 * j / 10) for j in range(11))])
                vv, ff = grid(rows[::-1])
                ws = {f"clavicle_{s}": 0.75 - 0.3 * i, f"upperarm_{s}": 0.25 + 0.3 * i}
                b.add(vv, ff, ws, grid_uvs(rows, M_PLATE))
                vv, ff, _ = tube(rows[-1], 0.0055, 5, M_TRIM)
                b.add(vv, ff, ws, [region_uv(M_TRIM, (j // 6) / 10, (j % 6) / 5) for j in range(len(vv))])
    # Bæltet med spænde.
    for z, r in ((1.005, 0.009), (1.04, 0.009)):
        ring = []
        for i in range(29):
            a = 2 * math.pi * i / 28
            ring.append(Vector((math.sin(a), -math.cos(a), 0)) * (surf.radius(a, z, 0.01) + 0.034) + Vector((0, 0.01, z)))
        v, f, _ = tube(ring, r, 5, M_TRIM)
        b.add(v, f, {"pelvis": 0.5, "spine_01": 0.5}, [region_uv(M_TRIM, (i // 6) / 28, (i % 6) / 5) for i in range(len(v))])
    rad = surf.radius(0, 1.02, 0.01) + 0.046
    v, f = torus(Vector((0, 0.01 - rad, 1.022)), Vector((0, -1, 0)), 0.034, 0.008, 14, 6)
    b.add(v, f, {"pelvis": 0.5, "spine_01": 0.5}, [region_uv(M_TRIM, (i // 6) / 14, (i % 6) / 5) for i in range(len(v))])
    if KING:
        # Navnepladen på brystet: tom, i en tyk kæde.
        front = Front(body)
        W = {"spine_03": 0.8, "spine_02": 0.2}
        zc = 1.235
        rows = [[front.at(x, zc + z, 0.0) for x in (-0.062, -0.03, 0, 0.03, 0.062)] for z in (0.034, 0.012, -0.012, -0.034)]
        y = min(p.y for r in rows for p in r) - 0.030
        for dy in (0.0, 0.01):
            plate = [[Vector((p.x, y + dy + 0.25 * p.x ** 2 * 4, p.z)) for p in r] for r in rows]
            for r, z in zip(plate, (0.034, 0.012, -0.012, -0.034)):
                for p in r:
                    p.z = zc + z
            v, f = grid(plate if dy == 0 else [r[::-1] for r in plate])
            b.add(v, f, W, grid_uvs(plate, M_ROUGH))
        edge = [Vector((x, y + x * x, zc + z)) for x, z in ((-0.064, 0.036), (0, 0.036), (0.064, 0.036), (0.064, 0), (0.064, -0.036), (0, -0.036), (-0.064, -0.036), (-0.064, 0), (-0.064, 0.036))]
        v, f, _ = tube(edge, 0.005, 5, M_TRIM)
        b.add(v, f, W, [region_uv(M_TRIM, (i // 6) / 8, (i % 6) / 5) for i in range(len(v))])
        for s in (-1, 1):
            for i in range(9):
                t = i / 8
                p = front.at(s * (0.06 + 0.07 * t), zc + 0.045 + 0.17 * t, 0.03)
                d = Vector((s * 0.07, 0, 0.17)).normalized()
                v, f = torus(p, Vector((0, -1, 0)) if i % 2 else Vector((1, -0.4, 0)), 0.0085, 0.003, 8, 4, 1.4, d)
                b.add(v, f, W, [region_uv(M_TRIM, (j // 4) / 8, (j % 4) / 3) for j in range(len(v))])
    return b.build("Rustning", metal, recalc=False)


def cloak(body, cloth):
    """Kappen ned ad ryggen, pelskraven og det, der stikker frem af tøjet under brynjen."""
    b = Builder()
    tree = limb_tree(body, "spine", "clavicle", "neck", "pelvis", "upperarm")
    length, wide = (1.28, 0.30) if KING else (0.86, 0.23)
    topz = warp(Vector((0, 0.05, 1.5)), {"spine_03": 1.0}).z
    rows, cols, pts = 15, 15, []
    for r in range(rows):
        t = r / (rows - 1)
        z = topz + 0.01 - length * t
        row = []
        for c in range(cols):
            s = -1 + 2 * c / (cols - 1)
            x = s * (0.19 + (wide - 0.19) * smooth01(0.1, 1, t))
            hit = tree.ray_cast(Vector((x, 1, max(z, 0.98))), Vector((0, -1, 0)))
            y = hit[0].y if hit[0] else 0.06
            hang = 0.17 * smooth01(0.0, 1.0, t ** 0.7) + 0.02 * math.sin(s * 9 + 2 * t) * (0.3 + t)
            row.append(Vector((x, max(y + 0.026, 0.06 * smooth01(0, 0.2, t)) + hang * (1 - 0.3 * s * s), z)))
        pts.append(row)
    # Hvert punkt følger det yderste over sig, så stoffet falder frit i stedet for at smyge sig ind i lænden.
    for r in range(1, rows):
        for c in range(cols):
            pts[r][c].y = max(pts[r][c].y, pts[r - 1][c].y + 0.002)
    v, f = grid(pts)

    def w(p):
        k = smooth01(1.3, 0.85, p.z)
        return {"spine_03": 1 - k, "spine_01": k * 0.5, "pelvis": k * 0.5}
    b.add(v, f, w, grid_uvs(pts, K_CAPE))
    surf = Surface(body)
    skirt(b, surf, 0.98, 0.52 if KING else 0.58, 0.012, K_TUNIC, 32, 0.006)
    near = NearWeights(body)
    for layer in range(3 if KING else 2):                 # pelsen eller den rullede kappekant om skuldrene
        n = 30
        for k in range(n):
            a = 2 * math.pi * (k + 0.5 * (layer % 2)) / n
            if abs(math.atan2(math.sin(a), math.cos(a))) < (0.25 if KING else 0.55):
                continue
            pts = []
            lo, hi = (0.075 + 0.045 * layer, 0.16 + 0.05 * layer) if KING else (0.08 + 0.03 * layer, 0.135 + 0.035 * layer)
            for r in range(4):
                rad = (lo + (hi - lo) * r / 3) * (1 - (0.34 if math.cos(a) > 0 else 0.26) * math.cos(a) ** 2)
                row = []
                for c in (-1, 1):
                    q = a + c * math.pi / n * 1.5
                    p = Vector((math.sin(q) * rad * 1.3, 0.005 - math.cos(q) * rad * 0.95, 2.0))
                    hit = tree.ray_cast(p, Vector((0, 0, -1)))
                    z = hit[0].z if hit[0] and hit[0].z > 1.25 else 1.30
                    row.append(Vector((p.x, p.y, min(z, topz + 0.05) + 0.028 + (0.022 * math.sin(math.pi * r / 3) if KING else 0.008) - 0.006 * layer)))
                pts.append(row)
            v, f = grid(pts)
            ws = near(pts[1][0])
            b.add(v, f, {k2: w2 for k2, w2 in ws.items() if not k2.startswith(("Head", "neck"))} or {"spine_03": 1.0}, grid_uvs(pts, column(K_FUR, (k * 3 + layer) % 6, 6)))
    if not KING:
        for s in "lr":
            h, t = (warp(p, {f"calf_{s}": 1.0}) for p in bone_world(f"calf_{s}"))
            wrap(b, limb_tree(body, "calf"), h.lerp(t, 0.05), h.lerp(t, 0.93), 5.5, 0.07, {f"calf_{s}": 1.0}, K_BAND, RND, reach=0.15, phase=RND.uniform(0, 6))
    return b.build("Kappe", cloth, recalc=False)


# --- Maling ------------------------------------------------------------------------------------------

def paint_skin(body, sk, centers, images):
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    us, vs = (xs + 0.5) / ATLAS, (ys + 0.5) / ATLAS
    blot, fine = noise3(p, 9), noise3(p, 60, 3, 5.0)
    col = mix((0.17, 0.125, 0.085), (0.36, 0.28, 0.19), 0.6 * fine + 0.4 * blot)               # tørret, læderagtig hud
    if KING:
        col = mix(col, (0.38, 0.35, 0.29), 0.45)
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    col *= np.clip(0.55 + 0.45 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.5, 1.15)[:, None]
    col *= (1 - 0.5 * smoothstep(0.02, 0.18, cav))[:, None]
    wrinkle = 1 - np.abs(2 * noise3(p * np.array((1, 1, 2.2), np.float32), 45, 3, 12.0) - 1)
    col *= (1 - 0.35 * smoothstep(0.8, 1.0, wrinkle))[:, None]
    height = fine * 1.2 - smoothstep(0.75, 1.0, wrinkle) * 2.5
    # Blottet kindben og kæbe, hvor huden er sprukket.
    gap = smoothstep(0.60, 0.66, noise3(p, 16, 3, 21.0)) * (z > sk.eye - 0.13)
    col = mix(col, (0.50, 0.43, 0.31), gap * 0.7)
    height -= gap * 2
    # Bukser af uld fra livet og læderstøvler.
    wool = smoothstep(0.98, 0.95, z) * (np.abs(x) < 0.3)
    thread = 0.5 + 0.5 * np.sin(z * 900) * np.sin((x + y) * 900)
    cloth = mix((0.06, 0.05, 0.05), (0.14, 0.115, 0.10), 0.6 * blot + 0.4 * thread)
    col, height = mix(col, cloth, wool), height * (1 - wool) + wool * (thread * 2 + blot * 3)
    boot = smoothstep(0.135, 0.125, z)
    col = mix(col, mix((0.055, 0.035, 0.022), (0.17, 0.11, 0.065), 0.5 * fine + 0.5 * blot), boot)
    glow = np.zeros(len(p), np.float32)
    for c in centers.values():
        d = np.hypot((x - c.x) / 0.021, (z - c.z) / 0.016)
        front = y < c.y + 0.03
        col = mix(col, (0.012, 0.010, 0.010), np.exp(-d ** 3) * front)
        glow = np.maximum(glow, np.exp(-(np.hypot(x - c.x, z - c.z) / 0.0038) ** 2) * front)
    color, hgt, gl = np.full((ATLAS, ATLAS, 3), 0.1, np.float32), np.zeros((ATLAS, ATLAS), np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    color[ys, xs], hgt[ys, xs], gl[ys, xs] = np.clip(col * 1.3, 0, 1), height, glow
    base = np.zeros((ATLAS, ATLAS, 2), np.float32)
    base[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * (0.9 * (z > 0.98) + 0.25 * (z <= 0.98))[:, None]
    small = gl.reshape(ATLAS // 2, 2, ATLAS // 2, 2).max((1, 3))[..., None] * np.array((1.0, 0.66, 0.22) if KING else (0.45, 0.75, 1.0), np.float32)
    return new_image(f"T_{TAG}_Hud", color), new_image(f"T_{TAG}_Hud_N", normal_map(hgt, 0.5, base), noncolor=True), new_image(f"T_{TAG}_Glod", small)


def paint_cloth():
    rng = np.random.default_rng(SEED)
    color, alpha = np.full((ATLAS, ATLAS, 3), 0.1, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = np.clip(c * 1.35, 0, 1), a, hgt

    def cloth(region, tint, offset, fx, fy):
        _, _, w, h = region
        c, hgt, stain = weave(h, w, rng, offset, fx, fy)
        lum = c @ np.array((0.35, 0.5, 0.15), np.float32)
        c = np.asarray(tint, np.float32) * np.clip(lum / max(float(np.percentile(lum, 60)), 1e-3), 0.35, 1.5)[..., None]
        c = mix(c, (0.075, 0.06, 0.045), smoothstep(0.5, 0.75, stain) * 0.5)
        return c, hgt, np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))

    wine, blue = (0.20, 0.035, 0.035), (0.085, 0.105, 0.125)
    c, hgt, t, s = cloth(K_CAPE, wine if KING else blue, 100, 6, 6)
    _, _, w, h = K_CAPE
    c = mix(c, (0.10, 0.075, 0.055), smoothstep(0.55, 1.0, t + 0.3 * (noise2(h, w, 5, 5, 3, 140) - 0.5)) * 0.7)
    if KING:
        # Bort med guldtråd langs siderne.
        side = np.minimum(s, 1 - s)
        knot = (np.abs(np.sin(t * 90) * 0.022 + 0.045 - side) < 0.007) | (np.abs(-np.sin(t * 90) * 0.022 + 0.045 - side) < 0.007) | (np.abs(side - 0.078) < 0.004)
        c = mix(c, (0.52, 0.38, 0.15), knot * (0.45 + 0.5 * noise2(h, w, 9, 9, 2, 150)))
        hgt = hgt + knot * 4
    a = (t < fray(h, w, rng, 0.22 if KING else 0.38, 103)[None, :]).astype(np.float32)
    a *= noise2(h, w, 9, 9, 3, 107) + 0.13 * t < 0.80
    a *= np.minimum(s, 1 - s) > 0.05 * t * noise2(h, w, 14, 2, 3, 109)
    put(K_CAPE, c, attached(a, 3), hgt)
    c, hgt, t, s = cloth(K_TUNIC, (0.16, 0.05, 0.04) if KING else (0.20, 0.16, 0.10), 200, 9, 4)
    _, _, w, h = K_TUNIC
    put(K_TUNIC, c, attached((t < fray(h, w, rng, 0.35, 203)[None, :]).astype(np.float32) * (noise2(h, w, 8, 20, 3, 207) + 0.12 * t < 0.8), 3), hgt)
    c, hgt, t, s = cloth(K_BAND, (0.27, 0.225, 0.16), 300, 24, 2)
    _, _, w, h = K_BAND
    edge = np.minimum(t, 1 - t)
    put(K_BAND, mix(c, (0.07, 0.055, 0.04), smoothstep(0.16, 0.0, edge) * 0.6), (edge > 0.1 * noise2(h, w, 2, 70, 3, 310)).astype(np.float32), hgt + smoothstep(0.0, 0.2, edge) * 4)

    def strands(region, n, dark, light, offset, length):
        """Hår eller pels i n felter: tynde, lodrette strå, der ender i spidser."""
        _, _, w, h = region
        fw = w // n
        for k in range(n):
            reg = column(region, k, n)
            t = np.linspace(0, 1, h)[:, None]
            bend = 3.0 * np.sin(t * 5 + k)
            xs = np.clip(np.arange(fw)[None, :] + bend, 0, fw - 1).astype(int)
            tone = rng.random(fw + 1)
            fine = np.repeat(rng.random(fw // 2 + 2), 2)[:fw + 1]
            end = 1 - length * fine ** 1.2 - 0.35 * np.abs(np.arange(fw + 1) / fw * 2 - 1) ** 2
            c = mix(dark, light, tone[xs] * (0.55 + 0.45 * t))
            put(reg, c * (0.75 + 0.35 * noise2(h, fw, 6, 2, 2, offset + k))[..., None], attached((t < end[xs]).astype(np.float32), 3), tone[xs] * 6)
    strands(K_HAIR, 8, (0.30, 0.28, 0.24) if KING else (0.10, 0.055, 0.03), (0.72, 0.69, 0.61) if KING else (0.33, 0.20, 0.11), 400, 0.55)
    strands(K_FUR, 6, (0.07, 0.055, 0.045) if KING else (0.06, 0.07, 0.08), (0.36, 0.30, 0.24) if KING else (0.17, 0.20, 0.22), 440, 0.45)
    return new_image(f"T_{TAG}_Stof", color, alpha), new_image(f"T_{TAG}_Stof_N", normal_map(height, 0.5), noncolor=True)


def paint_metal(sk):
    color, alpha = np.full((ATLAS, ATLAS, 3), 0.1, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    rng = np.random.default_rng(SEED + 7)
    IRON, LIGHT, RUST, RUST2 = (0.12, 0.118, 0.115), (0.36, 0.35, 0.335), (0.20, 0.085, 0.035), (0.33, 0.15, 0.055)
    GOLD, GOLD_L, GREEN = ((0.33, 0.21, 0.065), (0.78, 0.56, 0.21), (0.12, 0.17, 0.12)) if KING else ((0.20, 0.125, 0.055), (0.46, 0.31, 0.14), (0.11, 0.21, 0.165))

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = np.clip(np.asarray(c) * 1.5, 0, 1), a, hgt

    def rings(region, offset, torn):
        _, _, w, h = region
        ys, xs = np.mgrid[0:h, 0:w].astype(np.float32)
        row = np.floor(ys / 7)
        dx = (xs + (row % 2) * 5) % 10 - 5
        dy = ys % 7 - 3.5
        d = np.hypot(dx, dy * 1.05)
        ring = np.exp(-((d - 3.7) / 1.15) ** 2)
        rust = smoothstep(0.42, 0.7, noise2(h, w, 5, 7, 4, offset))
        c = mix((0.018, 0.016, 0.015), mix(mix(IRON, LIGHT, 0.75 + 0.25 * np.sin(dx)), mix(RUST, RUST2, noise2(h, w, 30, 40, 2, offset + 3)), rust * 0.8), ring)
        a = np.ones((h, w), np.float32)
        t = np.linspace(0, 1, h)[:, None]
        if torn:
            edge = noise2(1, w, 1, 9, 3, offset + 9)[0]
            a = (t < 1 - torn * smoothstep(0.35, 0.8, edge)[None, :]).astype(np.float32) * (noise2(h, w, 6, 14, 3, offset + 11) < 0.80 - 0.06 * t)
            a = attached(a, 3)
        put(region, c, a, ring * 6)

    rings(M_MAIL, 10, 0)
    rings(M_SLEEVE, 30, 0)
    rings(M_SKIRT, 50, 0.45)

    def plate(region, offset, dark, light, stain, amount):
        _, _, w, h = region
        big, fine = noise2(h, w, 5, 5, 4, offset), noise2(h, w, 40, 40, 2, offset + 4)
        c = mix(dark, light, 0.55 * big + 0.45 * fine)
        scratch = smoothstep(0.965, 1.0, 1 - np.abs(2 * noise2(h, w, 3, 46, 2, offset + 8) - 1))
        c = mix(c, np.asarray(light) * 1.5, scratch * 0.5)
        s = smoothstep(0.45, 0.68, noise2(h, w, 8, 8, 4, offset + 12)) * amount
        c = mix(c, mix(stain, np.asarray(stain) * 1.9, fine), s)
        return c, big * 4 + fine * 1.2 - s * 3 - scratch * 2
    c, hgt = plate(M_PLATE, 70, IRON, LIGHT, RUST, 0.85)
    put(M_PLATE, c, 1.0, hgt)
    c, hgt = plate(M_ROUGH, 90, GOLD, GOLD_L, GREEN, 0.6)
    put(M_ROUGH, c, 1.0, hgt)
    # Flettet bånd i bronze eller guld.
    c, hgt = plate(M_TRIM, 110, GOLD, GOLD_L, GREEN, 0.7)
    _, _, w, h = M_TRIM
    ys, xs = np.mgrid[0:h, 0:w]
    s, t = xs / w * 2 * math.pi * 14, ys / h * 2 - 1
    knot = np.maximum(np.exp(-((t - 0.5 * np.sin(s)) / 0.13) ** 2), np.exp(-((t + 0.5 * np.sin(s)) / 0.13) ** 2))
    put(M_TRIM, c * (0.55 + 0.7 * knot)[..., None], 1.0, hgt + knot * 7)
    # Masken: huller til øjnene; hirdens er kun en brille med næsestykke.
    _, _, w, h = M_MASK
    side = 1.15 if KING else 1.0
    top, bottom = (sk.eye + 0.05, sk.eye - 0.118) if KING else (sk.eye + 0.03, sk.eye - 0.07)
    a = (np.linspace(-1, 1, w) * side)[None, :] + np.zeros((h, 1))
    z = (np.linspace(top, bottom, h) - sk.eye)[:, None] + np.zeros((1, w))
    c, hgt = plate(M_MASK, 130, GOLD, GOLD_L, GREEN, 0.55)
    e = np.hypot((np.abs(a) - 0.37) / (0.20 if KING else 0.21), z / (0.0075 if KING else 0.0135))
    if KING:
        keep = e > 1
        c = mix(c, SOOT, smoothstep(1.9, 1.0, e) * 0.8)
        # Trækkene er hugget og slidt væk: dybe ridser på tværs af mund og kinder, og en revne ned gennem panden.
        for k in range(16):
            x0, z0, ang, n = rng.uniform(-0.6, 0.6), rng.uniform(-0.105, -0.045), rng.uniform(-0.5, 0.5), rng.uniform(0.15, 0.5)
            u, v_ = (a - x0), (z - z0) * 9
            along, off = u * math.cos(ang) + v_ * math.sin(ang), -u * math.sin(ang) + v_ * math.cos(ang)
            cut = np.exp(-(off / 0.014) ** 2) * smoothstep(n, n * 0.6, np.abs(along))
            c, hgt = mix(c, SOOT, cut * 0.75), hgt - cut * 9
        crack = np.exp(-((a - 0.28 - 0.06 * np.sin(z * 190) - z * 2.2) / 0.009) ** 2) * smoothstep(-0.075, -0.02, z)
        c, hgt = mix(c, (0.01, 0.008, 0.006), crack), hgt - crack * 10
    else:
        # Næsestykke og to buede kindstykker under øjnene, med en mørk rille langs øjet.
        nasal = np.abs(a) < 0.13 + 0.05 * smoothstep(-0.03, -0.055, z)
        cheek = z > -0.030 - 0.030 * np.sin(np.clip((np.abs(a) - 0.12) / 0.8, 0, 1) * math.pi)
        keep = (e > 1) & ((nasal & (z > -0.058)) | cheek)
        c = mix(c, SOOT, smoothstep(1.6, 1.0, e) * 0.8)
        line = np.exp(-((e - 1.75) / 0.09) ** 2)
        c, hgt = mix(c, GOLD_L, line * 0.5), hgt + line * 5
    put(M_MASK, c, attached(keep.astype(np.float32), 2), hgt)
    return new_image(f"T_{TAG}_Metal", color, alpha), new_image(f"T_{TAG}_Metal_N", normal_map(height, 0.6), noncolor=True)


# --- Hovedprogram ---------------------------------------------------------------------------------------

def main():
    open_template(MODEL)
    body, eyes = bpy.data.objects["SuperHero_Male"], bpy.data.objects["Eyes"]
    for ob in (body, eyes):
        ob.hide_viewport = ob.hide_render = False
        ob.hide_set(False)
    bpy.data.objects.remove(bpy.data.objects["Eyebrows"], do_unlink=True)
    body.name = body.data.name = "Krop"
    images = base_images()
    weld(body)
    for ob in (body, eyes):
        mw, inv = ob.matrix_world, ob.matrix_world.inverted()
        for v, ws in zip(ob.data.vertices, [HEAD] * len(ob.data.vertices) if ob is eyes else weights_of(ob)):
            v.co = inv @ warp(mw @ v.co, ws)
        ob.data.update()
    centers = eye_centers(eyes)
    bpy.data.objects.remove(eyes, do_unlink=True)
    sk = Skull(body, centers)
    sockets(body, centers)
    relax(body, lambda p: smooth01(0.13, 0.08, p.z) * smooth01(0.0, 0.02, p.z), 24)     # tæerne bliver til støvlesnuder

    cloth, metal = flat_material("Stof", (0.3, 0.3, 0.3)), flat_material("Metal", (0.5, 0.5, 0.5))
    surf = Surface(body)
    shirt = mail(body, metal)
    metals = [shirt, armour(body, surf, metal), crown(sk, metal) if KING else helmet(sk, metal)]
    cloths = [cloak(body, cloth), hair(sk, body, cloth)]
    drop_covered(body, [shirt])
    decimate(body, 0.42)
    *skin, glow = paint_skin(body, sk, centers, images)
    hud = painted_material(f"{TAG}_Hud", *skin, glow, rough=0.75)
    stof = painted_material(f"{TAG}_Stof", *paint_cloth(), rough=0.95, clip=True)
    jern = painted_material(f"{TAG}_Metal", *paint_metal(sk), rough=0.5, clip=True, metal=0.55)
    for obs, mat in (([body], hud), (cloths, stof), (metals, jern)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)
    shade([body, *cloths, *metals], reach=0.12, floor=0.42)
    for mat in (hud, stof, jern):
        multiply_shade(mat)
    finish(views=sheet_cycles)


main()

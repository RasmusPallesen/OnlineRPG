"""Bygger de tre, der vogter hver sit i krypten under klosteret, ud fra grundfilens Superhero-krop. Ingen af dem har et ansigt.

Kør fra repoets rod, én model ad gangen:
    blender -b -P packages/client/scripts/blender/build_keepers.py -- --model keeper_listener
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/keeper_listener.blend -P packages/client/scripts/blender/bind_and_export.py
Uden Blender: `python build_keepers.py -- --model ...` med pip-pakken bpy.

Modeller (--model):
    keeper_listener   Den lyttende: groet sammen med væggen, hovedet er en glat sten med ører overalt.
    keeper_bones      Benskriveren: kranie ridset til med navne, en krave af knogler, sorte hænder og kjortel af pergament.
    keeper_cellar     Kældermesteren: opsvulmet, med en vintønde over hovedet, forklæde, nøgler og en lille tønde på ryggen.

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

MODEL = arg("--model", "keeper_listener")
MODELS = ("keeper_listener", "keeper_bones", "keeper_cellar")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vælg {', '.join(MODELS)})")
LISTENER, BONES, CELLAR = (MODEL == m for m in MODELS)
SEED = MODELS.index(MODEL) + 51
RND = random.Random(SEED)
TAG = ("DenLyttende", "Benskriver", "Kaeldermester")[MODELS.index(MODEL)]

SHAPES = {
    "keeper_listener": {"thick": {"pelvis": 0.9, "spine": 0.92, "neck": 1.0, "clavicle": 1.0, "upperarm": 0.82, "lowerarm": 0.95, "hand": 1.12,
                                  "finger": 1.05, "thigh": 0.84, "calf": 0.95, "foot": 1.1}, "lean": 0.08, "drop": 0.03, "arm": 0.08, "finger": 0.3},
    "keeper_bones": {"thick": {"pelvis": 0.82, "spine": 0.74, "neck": 0.62, "clavicle": 0.82, "upperarm": 0.56, "lowerarm": 0.6, "hand": 0.92,
                               "finger": 0.8, "thigh": 0.62, "calf": 0.64, "foot": 0.9}, "lean": 0.1, "drop": 0.03, "arm": 0.08, "finger": 0.5},
    "keeper_cellar": {"thick": {"pelvis": 1.22, "spine": 1.18, "neck": 1.15, "clavicle": 1.1, "upperarm": 1.2, "lowerarm": 1.18, "hand": 1.18,
                                "finger": 1.15, "thigh": 1.12, "calf": 1.1, "foot": 1.12}, "lean": 0.03, "drop": 0.0, "arm": 0.0, "finger": 0.0},
}
SHAPE.update(SHAPES[MODEL])

# Teksturfelter (x, y, bredde, højde) på 1024 px: huden (og sten) og stoffet (med træ, ben og jern).
H_BODY, H_ROCK, H_CLAW = (0, 0, 896, 896), (0, 896, 896, 128), (896, 0, 128, 300)
K_STRIP, K_APRON, K_WOOD = (0, 0, 1024, 300), (0, 300, 400, 400), (400, 300, 400, 300)
K_LID, K_IRON, K_ROPE, K_BONE = (400, 600, 200, 200), (600, 600, 200, 200), (800, 300, 96, 400), (896, 300, 128, 400)
K_SKULL, K_BAND, K_PAGE, K_INK = (0, 700, 324, 324), (324, 800, 700, 84), (324, 884, 400, 140), (724, 884, 300, 140)
STRIPS = 12


def ring_uvs(region, n, m):
    return [region_uv(region, (i // m) / max(n - 1, 1), (i % m) / max(m - 1, 1)) for i in range(n * m)]


def strips(b, body, n, top, low, high, margin, weights, region=K_STRIP, count=STRIPS, width=1.35, arc=(0.0, 2 * math.pi)):
    """Strimler om livet, der følger lårene og ender i trævler."""
    surf = Surface(body, 0.25)
    for k in range(n):
        mid = arc[0] + (arc[1] - arc[0]) * (k + 0.5 + RND.uniform(-0.2, 0.2)) / n
        half, bottom = (arc[1] - arc[0]) / 2 / n * width * RND.uniform(0.9, 1.15), RND.uniform(low, high)
        pts = []
        for r in range(8):
            t = r / 7
            z = top + (bottom - top) * t
            hip = smooth01(top, 0.9, z)
            row = []
            for c in range(4):
                a = mid + half * (-1 + 2 * c / 3) * (1 - 0.3 * t)
                wide = 1 / math.hypot(math.sin(a) / (0.17 + 0.05 * t), math.cos(a) / (0.12 + 0.06 * t))
                near_r = surf.radius(a, max(z, 0.98), 0.01) + margin
                rad = (near_r * (1 - hip) + max(wide + margin, near_r * 0.92) * hip) * (1 + 0.06 * t * math.sin(a * 9 + k))
                row.append(Vector((math.sin(a) * rad, 0.01 - math.cos(a) * rad, z)))
            pts.append(row)
        v, f = grid(pts)
        b.add(v, f, weights, grid_uvs(pts, column(region, k % count, count)))


def belt(b, body, z, margin, r, region, near):
    surf = Surface(body, 0.3)
    ring = [Vector((math.sin(a), -math.cos(a), 0)) * (surf.radius(a, z, 0.01) + margin) + Vector((0, 0.01, z + 0.006 * math.sin(3 * a))) for a in (2 * math.pi * i / 28 for i in range(29))]
    v, f, uv = tube(ring, r, 6, region, 12)
    b.add(v, f, near, uv)
    return ring


def long_bone(b, p, q, r, weights):
    """En rørknogle med ledhoveder i begge ender."""
    path = [p.lerp(q, t) for t in (0.0, 0.03, 0.1, 0.5, 0.9, 0.97, 1.0)]
    v, f, _ = tube(path, [r * 1.1, r * 1.9, r, r * 0.82, r, r * 1.9, r * 1.1], 6, K_BONE)
    b.add(v, f, weights, [region_uv(K_BONE, (j % 7) / 6, (j // 7) / 6) for j in range(len(v))])


# --- Den lyttende ---------------------------------------------------------------------------

def stone_head(sk, mat):
    """Hovedet er en glat, ægformet sten, der løber ned i halsen som drypsten."""
    b = Builder()
    low = sk.eye - 0.18
    rows = []
    for r in range(17):
        t = r / 16
        z = low + (sk.c.z + sk.rz - 0.004 - low) * math.sin(math.pi / 2 * t) ** 0.9
        rows.append([sk.at(a, z, -0.006 + 0.004 * math.sin(a * 5 + z * 40) + 0.006 * math.sin(a * 3 - z * 23) - 0.034 * smooth01(0.42, 0.05, t)) + Vector((0, 0.045 * smooth01(0.5, 0.05, t), 0)) for a in (2 * math.pi * c / 26 for c in range(27))])
    v, f = grid(rows)

    def w(p):
        k = smooth01(sk.eye - 0.08, low, p.z)
        return {"Head": 1 - k, "neck_01": k}
    b.add(v, f, w, [region_uv(H_ROCK, 0.30 * abs(2 * (i % 27) / 26 - 1), (i // 27) / 16) for i in range(len(v))])
    return b.build("Stenhoved", mat, recalc=False)


def ears(body, sk, head, mat):
    """Kroppens eget øre, kopieret rundt på hoved, hals, skuldre og bryst i mange størrelser."""
    mw = body.matrix_world
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(mw)
    uv = bm.loops.layers.uv.active
    faces = [f for f in bm.faces if f.calc_center_median().x > sk.rx - 0.013 and sk.eye - 0.06 < f.calc_center_median().z < sk.eye + 0.05]
    verts = sorted({v for f in faces for v in f.verts}, key=lambda v: v.index)
    index = {v: i for i, v in enumerate(verts)}
    root = Vector((min(v.co.x for v in verts) + 0.002, sum(v.co.y for v in verts) / len(verts), sum(v.co.z for v in verts) / len(verts)))
    shape = [v.co - root for v in verts]
    tris = [tuple(index[v] for v in f.verts) for f in faces]
    uvs = {index[l.vert]: tuple(l[uv].uv) for f in faces for l in f.loops}
    bm.free()
    log(f"øre: {len(tris)} flader")
    # Det rigtige øre gemmes, så dets plads i teksturen kan males, selv om kroppens hoved fjernes.
    me = bpy.data.meshes.new("Oere")
    me.from_pydata([tuple(p + root) for p in shape], [], tris)
    layer = me.uv_layers.new(name="UVMap").data
    for loop in me.loops:
        layer[loop.index].uv = region_uv(H_BODY, *uvs[loop.vertex_index], 0)
    source = bpy.data.objects.new("Oere", me)
    b = Builder()
    trees = [(BVHTree.FromPolygons([head.matrix_world @ v.co for v in head.data.vertices], [tuple(p.vertices) for p in head.data.polygons]), HEAD),
             (limb_tree(body, "spine", "clavicle", "upperarm", "neck"), None)]
    near = NearWeights(body)

    def put(tree, origin, d, size, roll, mirror, weights):
        hit = tree.ray_cast(origin + d * 0.6, -d)
        if not hit[0]:
            return
        n = hit[1] if hit[1].dot(d) > 0 else -hit[1]
        n = (n + d).normalized()
        up = (Vector((0, 0, 1)) - n * n.z).normalized()
        side = up.cross(n)                                # øret vokser ud langs n, med spidsen langs up
        m = Matrix.Rotation(roll, 3, n)
        pts = [hit[0] + n * 0.002 + m @ (n * p.x + side * (p.y if not mirror else -p.y) + up * p.z) * size * (1.0 if size > 2 else 1.55) for p in shape]
        b.add(pts, [f[::-1] for f in tris] if mirror else tris, weights or near(hit[0]), [region_uv(H_BODY, *uvs[i], 0) for i in range(len(pts))])
    c = Vector((0, sk.c.y, sk.eye))
    for s in (-1, 1):                                     # de to store
        put(trees[0][0], c, Vector((s, 0.12, 0.02)).normalized(), 2.1, 0.0, s > 0, HEAD)
    for az, z, size, roll in ((28, 0.03, 0.8, 0.5), (-22, 0.055, 0.7, -0.4), (-38, -0.03, 1.0, 0.2), (14, -0.045, 0.9, -0.7), (52, -0.05, 0.75, 0.9), (150, 0.03, 1.1, 0.3), (-150, -0.02, 1.2, -0.3), (-60, 0.06, 0.7, 1.0)):
        a = math.radians(az)
        put(trees[0][0], c + Vector((0, 0, z)), Vector((math.sin(a), -math.cos(a), 0)), size, roll, az > 0, HEAD)
    for x, y, z, size, roll in ((0.1, -1, 1.36, 1.3, 0.4), (-0.12, -1, 1.28, 1.0, -0.6), (-0.05, -1, 1.15, 0.8, 0.9), (0.13, 1, 1.3, 1.4, 0.2), (-0.1, 1, 1.38, 1.1, -0.4)):
        put(trees[1][0], Vector((x, 0, z)), Vector((0, y, 0)), size, roll, x > 0, None)
    return b.build("Oerer", mat, recalc=False), source


def rocks(body, mat):
    """Stykker af væggen, der er fulgt med: blokke på ryg og skuldre og drypsten fra arme og skuldre."""
    b = Builder()
    near = NearWeights(body)
    back = limb_tree(body, "spine", "clavicle", "upperarm", "pelvis")

    def block(c, size, weights, turn):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1, use_grid_fill=True)
        rot = Matrix.Rotation(turn[0], 3, "Z") @ Matrix.Rotation(turn[1], 3, "X") @ Matrix.Rotation(turn[2], 3, "Y")
        verts = []
        for v in bm.verts:
            p = Vector((v.co.x * size[0], v.co.y * size[1], v.co.z * size[2])) * (1 - 0.12 * (abs(v.co.x) + abs(v.co.y) + abs(v.co.z) > 1.2))
            verts.append(c + rot @ (p + Vector([RND.uniform(-0.010, 0.010) for _ in range(3)])))
        # Hver flade får sine egne punkter, så stenen står med skarpe kanter.
        for f in bm.faces:
            q = [verts[v.index] for v in f.verts]
            u0, v0 = RND.random() * 0.7, RND.random() * 0.4
            b.add(q, [tuple(range(len(q)))], weights, [region_uv(H_ROCK, u0 + 0.14 * i, v0 + 0.5 * j) for i, j in ((0, 0), (1, 0), (1, 1), (0, 1))][:len(q)])
        bm.free()
    for x, z, w, h in ((-0.10, 1.40, 0.19, 0.13), (0.09, 1.42, 0.17, 0.12), (0.0, 1.30, 0.22, 0.12), (-0.13, 1.27, 0.12, 0.13), (0.14, 1.29, 0.12, 0.15), (0.05, 1.18, 0.17, 0.11), (-0.09, 1.16, 0.14, 0.12), (0.0, 1.07, 0.18, 0.1)):
        hit = back.ray_cast(Vector((x, 1, z)), Vector((0, -1, 0)))
        if hit[0]:
            block(hit[0] + Vector((0, 0.028, 0)), (w, 0.12 + RND.uniform(-0.02, 0.05), h), {"spine_03": 0.8, "spine_02": 0.2} if z > 1.2 else {"spine_02": 0.6, "spine_01": 0.4},
                  (RND.uniform(-0.25, 0.25), RND.uniform(-0.2, 0.2), RND.uniform(-0.2, 0.2)))
    for s in "lr":
        h, t = (warp(p, {f"upperarm_{s}": 1.0}) for p in bone_world(f"upperarm_{s}"))
        block(h.lerp(t, 0.12) + Vector((0, 0.01, 0.055)), (0.15, 0.17, 0.09), {f"clavicle_{s}": 0.5, f"upperarm_{s}": 0.5}, (0.2, RND.uniform(-0.2, 0.2), 0.5 if s == "l" else -0.5))
        for bone, n in ((f"upperarm_{s}", 5), (f"lowerarm_{s}", 7)):
            h, t = (warp(p, {bone: 1.0}) for p in bone_world(bone))
            tree = limb_tree(body, bone[:8])
            for i in range(n):
                c = h.lerp(t, 0.15 + 0.75 * (i + RND.random() * 0.6) / n)
                hit = tree.ray_cast(c + Vector((0, RND.uniform(-0.02, 0.02), -0.2)), Vector((0, 0, 1)))
                if hit[0]:
                    long = RND.uniform(0.05, 0.15)
                    r = RND.uniform(0.010, 0.017)
                    p = hit[0] + Vector((0, 0, 0.012))
                    v, f = spike([p, p - Vector((0, 0, long * 0.35)), p - Vector((0.004, 0, long * 0.7)), p - Vector((0, 0, long))], [r, r * 0.65, r * 0.35], 6)
                    b.add(v, f, {bone: 1.0}, spike_uvs([0, 0, 0], 6, H_ROCK))
    for i in range(9):                                    # spidser, der er vokset op fra skuldre og isse
        x = RND.uniform(-0.19, 0.19)
        hit = back.ray_cast(Vector((x, 0.03, 1.7)), Vector((0, 0, -1)))
        if hit[0] and hit[0].z > 1.3:
            long = RND.uniform(0.05, 0.13)
            p = hit[0] - Vector((0, 0, 0.012))
            v, f = spike([p, p + Vector((0, 0.004, long * 0.4)), p + Vector((0, 0.008, long * 0.75)), p + Vector((0, 0.006, long))], [0.02, 0.013, 0.007], 6)
            b.add(v, f, near(hit[0]), spike_uvs([0, 0, 0], 6, H_ROCK))
    return b.build("Sten", mat)


# --- Benskriveren -----------------------------------------------------------------------------

def bone_scribe(body, sk, near, cloth):
    b = Builder()
    sv, sf, suv = skull_template((0, 7, 14, 21, 28, 36, 46, 58, 74, 92, 112, 134, 158, 180), (0, 18, 34, 48, 60, 69, 76, 82, 88, 94, 100, 106, 112, 118, 125, 134, 146, 162, 180), K_SKULL)
    c = Vector((0, sk.c.y + 0.004, sk.eye + 0.018))
    b.add([c + p * 1.08 for p in sv], sf, HEAD, suv)
    # Hals og nakke af hvirvler.
    lo, hi = warp(Vector((0, 0.035, 1.47)), {"neck_01": 1.0}), c + Vector((0, 0.035, -0.07))
    for i in range(6):
        t = i / 5
        v, f = torus(lo.lerp(hi, t), hi - lo, 0.016, 0.013, 8, 5)
        b.add(v, f, {"neck_01": 1 - t, "Head": t}, [region_uv(K_BONE, (j // 5) / 8, (j % 5) / 4) for j in range(len(v))])
    # Kraven: knogler i vifte bag hovedet.
    W = {"spine_03": 1.0}
    tree = limb_tree(body, "spine", "clavicle")
    root = warp(Vector((0, 0.10, 1.36)), W)
    for i in range(15):
        a = math.radians(-98 + 196 * i / 14)
        d = Vector((math.sin(a), 0.30, math.cos(a))).normalized()
        long_bone(b, root + d * 0.07, root + d * (0.40 + 0.06 * (i % 2) - 0.07 * abs(a)), 0.0105, W)
    for rad in (0.15, 0.26):                              # snore, der binder viften sammen
        path = [root + Vector((math.sin(a), 0.30, math.cos(a))).normalized() * rad + Vector((0, 0.012 * (-1) ** i, 0)) for i, a in enumerate(math.radians(-98 + 196 * i / 28) for i in range(29))]
        v, f, uv = tube(path, 0.0045, 4, K_ROPE, 8)
        b.add(v, f, W, uv)
    small, sf2, suv2 = skull_template((0, 8, 22, 36, 60, 98, 140, 180), (0, 38, 62, 76, 87, 97, 107, 119, 138, 180), K_SKULL)
    for s in (-1, 1):                                     # et kranie på hver skulder
        hit = tree.ray_cast(Vector((s * 0.15, 0.0, 1.8)), Vector((0, 0, -1)))
        p = (hit[0] if hit[0] else Vector((s * 0.15, 0, 1.42))) + Vector((0, -0.01, 0.055))
        rot = Matrix.Rotation(math.radians(s * 28), 3, "Z")
        b.add([p + rot @ (q * 0.82) for q in small], sf2, {f"clavicle_{'l' if (bone_world('clavicle_l')[1].x > 0) == (s > 0) else 'r'}": 0.7, "spine_03": 0.3}, suv2)
    # Ribben uden på huden, fra rygraden og frem.
    for i in range(6):
        z = 1.37 - 0.04 * i
        for s in (-1, 1):
            path = []
            for k in range(9):
                a = math.radians(170 - 142 * k / 8)
                d = Vector((s * math.sin(a), -math.cos(a), 0))
                h = Vector((0, 0.0, z - 0.035 * math.sin(math.pi * 0.5 * k / 8) * 1.3))
                hit = tree.ray_cast(h + d * 0.5, -d)
                path.append(h + d * ((0.5 - hit[3] if hit[0] else 0.12) + 0.006))
            v, f, _ = tube(path, [0.007, 0.0085, 0.009, 0.009, 0.0085, 0.008, 0.007, 0.0055, 0.002], 5, K_BONE)
            b.add(v, f, near, [region_uv(K_BONE, (j % 6) / 5, (j // 6) / 8) for j in range(len(v))])
    # Blæk, der løber fra kraniet ned ad brystet.
    front = Front(body)
    for x, n in ((-0.012, 0.20), (0.01, 0.30), (0.026, 0.14), (-0.028, 0.12)):
        p0 = c + Vector((x, -0.072, -0.085))
        path = []
        for i in range(8):
            q = p0 - Vector((0, 0, n * i / 7))
            on = front.tree.ray_cast(Vector((x * 1.5, -1, q.z)), Vector((0, 1, 0)))
            path.append(Vector((x * (1 + 0.5 * i / 7), min(q.y + 0.01 * i, on[0].y - 0.014) if on[0] and q.z < 1.46 else q.y + 0.01 * i, q.z)))
        v, f, uv = tube(path, [0.007, 0.006, 0.005, 0.0045, 0.004, 0.0045, 0.0055, 0.003], 5, K_INK, 1)
        b.add(v, f, lambda p: {"Head": smooth01(1.44, 1.52, p.z), "spine_03": 1 - smooth01(1.44, 1.52, p.z)}, uv)
    # Kjortlen af pergament, to lag, og et bælte med skulderblade, der er skrevet på.
    legs = leg_weights(0.98, 0.1)
    strips(b, body, 12, 1.03, 0.16, 0.45, 0.014, legs)
    strips(b, body, 9, 1.035, 0.5, 0.75, 0.032, legs)
    ring = belt(b, body, 1.035, 0.036, 0.011, K_ROPE, near)
    for i in (2, 6, 22, 26, 12, 16):
        p = ring[i]
        d = Vector((p.x, p.y - 0.01, 0)).normalized()
        side = Vector((0, 0, 1)).cross(d)
        rows = [[p + d * (0.012 + 0.006 * abs(k)) + side * k * w - Vector((0, 0, 0.03 + h)) for k in (-1, 0, 1)] for h, w in ((0, 0.014), (0.03, 0.034), (0.08, 0.045), (0.13, 0.034), (0.165, 0.006))]
        v, f = grid(rows)
        b.add(v, f, legs, grid_uvs(rows, K_PAGE))
        v, f, uv = tube([p, p - Vector((0, 0, 0.035)) + d * 0.012], 0.003, 4, K_ROPE, 1)
        b.add(v, f, legs, uv)
    for s in "lr":
        h, t = (warp(p, {f"upperarm_{s}": 1.0}) for p in bone_world(f"upperarm_{s}"))
        wrap(b, limb_tree(body, "upperarm"), h.lerp(t, 0.3), h.lerp(t, 0.95), 4, 0.045, near, K_BAND, RND, phase=RND.uniform(0, 6))
    return b.build("Knogler", cloth, recalc=False)


# --- Kældermesteren -------------------------------------------------------------------------------

def bloat(body):
    """Maven hænger frem over bæltet."""
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    for v, ws in zip(body.data.vertices, weights_of(body)):
        k = sum(w for bn, w in ws.items() if bn.startswith(("spine", "pelvis")))
        p = mw @ v.co
        g = k * math.exp(-((p.z - 1.10) / 0.145) ** 2)
        front = smooth01(0.10, -0.12, p.y)
        v.co = inv @ (p + Vector((p.x * 0.34 * g, -0.155 * g * front * math.exp(-(p.x / 0.2) ** 2) + 0.02 * g * (1 - front), -0.02 * g * front)))
    body.data.update()


def barrel(b, c, axis, height, r0, r1, weights, caps, cols=20):
    """En tønde om en akse: stave, tre bånd og bund. Giver en funktion for overfladen (vinkel, 0-1)."""
    u, w = frame(axis)
    axis = axis.normalized()
    rad = lambda t: r0 + (r1 - r0) * math.sin(math.pi * t)
    at = lambda a, t, out=0.0: c + axis * (height * (t - 0.5)) + (u * math.cos(a) + w * math.sin(a)) * (rad(t) + out)
    rows = [[at(2 * math.pi * k / cols, t, -0.002 * (k % 2)) for k in range(cols + 1)] for t in (0, 0.12, 0.3, 0.5, 0.7, 0.88, 1)]
    v, f = grid(rows)
    b.add(v, f, weights, grid_uvs(rows, K_WOOD))
    for t in (0.07, 0.3, 0.7, 0.93):
        rows = [[at(2 * math.pi * k / cols, t + dt, o) for k in range(cols + 1)] for dt, o in ((-0.045, 0.001), (-0.04, 0.006), (0.04, 0.006), (0.045, 0.001))]
        v, f = grid(rows)
        b.add(v, f, weights, grid_uvs(rows, K_IRON))
    for t in caps:
        ring = [at(2 * math.pi * k / cols, t, -0.008) - axis * (0.014 * (1 if t > 0.5 else -1)) for k in range(cols)]
        b.add(ring + [sum(ring, Vector()) / cols], [(k, (k + 1) % cols, cols) if t > 0.5 else ((k + 1) % cols, k, cols) for k in range(cols)], weights,
              [region_uv(K_LID, 0.5 + 0.5 * math.cos(2 * math.pi * k / cols), 0.5 + 0.5 * math.sin(2 * math.pi * k / cols)) for k in range(cols)] + [region_uv(K_LID, 0.5, 0.5)])
    return at


def cellar_master(body, sk, near, cloth):
    b = Builder()
    # Tønden over hovedet, med to borede huller og en hane, hvor munden skulle være.
    c = Vector((0, sk.c.y + 0.004, sk.eye - 0.015))
    barrel(b, c, Vector((0, 0.05, 1)), 0.335, 0.128, 0.152, HEAD, (1,), 22)
    front = c.y - 0.149
    z = c.z - 0.05
    v, f, _ = tube([Vector((0, front + 0.01, z)), Vector((0, front - 0.045, z)), Vector((0, front - 0.06, z)), Vector((0, front - 0.085, z - 0.004)), Vector((0, front - 0.092, z - 0.035))], [0.015, 0.012, 0.017, 0.012, 0.010], 8, K_IRON)
    b.add(v, f, HEAD, ring_uvs(K_IRON, 5, 9))
    v, f, _ = tube([Vector((0, front - 0.06, z)), Vector((0, front - 0.06, z + 0.035))], 0.006, 6, K_IRON)
    b.add(v, f, HEAD, ring_uvs(K_IRON, 2, 7))
    v, f, _ = tube([Vector((-0.032, front - 0.06, z + 0.038)), Vector((0, front - 0.06, z + 0.042)), Vector((0.032, front - 0.06, z + 0.038))], [0.006, 0.008, 0.006], 6, K_WOOD)
    b.add(v, f, HEAD, ring_uvs(K_WOOD, 3, 7))
    for s in (-1, 1):
        hole, out = Vector((s * 0.047, c.y - 0.1445, c.z + 0.035)), Vector((s * 0.3, -1, 0)).normalized()
        u, q = frame(out)
        disc = [hole + out * 0.002 + (u * math.cos(2 * math.pi * k / 12) + q * math.sin(2 * math.pi * k / 12)) * 0.019 for k in range(12)]
        if (disc[1] - disc[0]).cross(disc[2] - disc[1]).dot(out) < 0:
            disc.reverse()
        b.add(disc, [tuple(range(12))], HEAD, [region_uv(K_INK, 0.5, 0.5)] * 12)
        v, f = torus(hole, out, 0.020, 0.005, 12, 5)
        b.add(v, f, HEAD, [region_uv(K_IRON, (i // 5) / 12, (i % 5) / 4) for i in range(len(v))])
    # Den lille tønde på ryggen.
    W = {"spine_03": 0.8, "spine_02": 0.2}
    tree = limb_tree(body, "spine", "clavicle", "pelvis")
    y = max((tree.ray_cast(Vector((0, 1, q)), Vector((0, -1, 0)))[0] or Vector((0, 0.15, 0))).y for q in (1.2, 1.3, 1.38))
    barrel(b, Vector((0, y + 0.12, 1.30)), Vector((1, 0, 0)), 0.40, 0.112, 0.138, W, (0, 1), 18)
    for s in (-1, 1):
        path = [Vector((s * 0.1, y + 0.2, 1.43))]
        q = Vector((s * 0.12, -0.03, 1.26))
        for deg in range(-50, 96, 12):
            d = Vector((s * 0.1 * deg / 95, -math.sin(math.radians(deg)), math.cos(math.radians(deg))))
            hit = tree.ray_cast(q + d * 0.6, -d)
            if hit[0]:
                path.append(hit[0] + d.normalized() * 0.010)
        for deg in range(55, 151, 16):
            d = Vector((s * math.sin(math.radians(deg)), -math.cos(math.radians(deg)), 0))
            hit = tree.ray_cast(Vector((0, 0, 1.22)) + d * 0.6, -d)
            if hit[0]:
                path.append(hit[0] + d * 0.010)
        path.append(Vector((s * 0.1, y + 0.12, 1.17)))
        v, f, uv = tube(path, 0.013, 6, K_ROPE, 10)
        b.add(v, f, W, uv)
    # Forklædet: over maven og ned foran benene.
    skin = Surface(body, 0.32)
    legs = leg_weights(0.94, 0.1)
    rows = []
    for r in range(15):
        t = r / 14
        z = 1.33 - 0.92 * t
        half = 0.55 + 0.35 * smooth01(0.0, 0.25, t)
        row = []
        for k in range(11):
            a = half * (-1 + k / 5)
            rad = skin.radius(a, max(z, 1.0), 0.01) + 0.014
            if rows:                                      # stoffet falder frit fra mavens yderste punkt
                old = rows[-1][k]
                rad = max(rad, math.hypot(old.x, old.y - 0.01) - 0.008 - 0.016 * smooth01(0.35, 0.7, t))
            row.append(Vector((math.sin(a) * rad, 0.01 - math.cos(a) * rad, z)))
        rows.append(row)
    v, f = grid(rows)
    b.add(v, f, lambda p: near(p) if p.z > 1.0 else legs(p), grid_uvs(rows, K_APRON))
    for s in (-1, 1):
        p = rows[0][0 if s < 0 else -1]
        path = [p]
        for q in (1.38, 1.43):
            hit = tree.ray_cast(Vector((s * 0.13, -1, q)), Vector((0, 1, 0)))
            if hit[0]:
                path.append(hit[0] + Vector((0, -0.01, 0)))
        v, f, uv = tube(path, 0.009, 5, K_ROPE, 2)
        b.add(v, f, near, uv)
    strips(b, body, 9, 1.0, 0.42, 0.62, 0.012, leg_weights(0.98, 0.1), arc=(1.0, 2 * math.pi - 1.0))
    ring = belt(b, body, 0.985, 0.026, 0.014, K_ROPE, near)
    # Nøgler på en jernring ved hoften.
    p = ring[6] + Vector((0.016, -0.004, -0.035))
    hip = {"pelvis": 0.5, "thigh_l" if bone_world("thigh_l")[0].x > 0 else "thigh_r": 0.5}
    d = Vector((1, -0.35, 0)).normalized()
    v, f = torus(p, d, 0.036, 0.0045, 14, 5)
    b.add(v, f, hip, [region_uv(K_IRON, (i // 5) / 14, (i % 5) / 4) for i in range(len(v))])
    side = Vector((0, 0, 1)).cross(d)
    for i, x in enumerate((-0.024, -0.008, 0.01, 0.026)):
        top = p + side * x + Vector((0, 0, -0.03)) + d * 0.004 * i
        end = top + side * x * 0.8 - Vector((0, 0, 0.085 + 0.02 * (i % 2)))
        v, f, _ = tube([top, end], 0.0042, 5, K_IRON)
        b.add(v, f, hip, ring_uvs(K_IRON, 2, 6))
        for h in (0.006, 0.022):
            q = end + Vector((0, 0, h))
            v, f, _ = tube([q, q + side * 0.02], 0.004, 4, K_IRON)
            b.add(v, f, hip, ring_uvs(K_IRON, 2, 5))
    for s in "lr":
        h, t = (warp(q, {f"calf_{s}": 1.0}) for q in bone_world(f"calf_{s}"))
        wrap(b, limb_tree(body, "calf"), h.lerp(t, 0.1), h.lerp(t, 0.9), 4.5, 0.08, {f"calf_{s}": 1.0}, K_BAND, RND, reach=0.18, phase=RND.uniform(0, 6))
        h, t = (warp(q, {f"lowerarm_{s}": 1.0}) for q in bone_world(f"lowerarm_{s}"))
        sleeve(b, limb_tree(body, "lowerarm"), h.lerp(t, 0.5), h.lerp(t, 0.9), f"lowerarm_{s}", K_IRON, K_IRON, 0.008, 0.003, rows=3)
        h, t = (warp(q, {f"upperarm_{s}": 1.0}) for q in bone_world(f"upperarm_{s}"))
        d = (t - h).normalized()                          # skulderen er dækket af tøndestave
        up = (Vector((0, 0, 1)) - d * d.z).normalized()
        across = d.cross(up)
        for k in range(5):
            a = math.radians(-64 + 32 * k)
            o = up * math.cos(a) + across * math.sin(a)
            q = o.cross(d)
            rows = [[h + d * (x - 0.045) + o * (0.118 + 0.016 * math.sin(math.pi * (x + 0.03) / 0.2) - 0.004 * (k % 2)) + q * m * 0.032 for m in (-1, 1)] for x in (-0.02 - 0.01 * (k % 2), 0.05, 0.11, 0.17 + 0.012 * (k % 3))]
            v, f = grid(rows)
            b.add(v, f, {f"clavicle_{s}": 0.45, f"upperarm_{s}": 0.55}, grid_uvs(rows, column(K_WOOD, k, 8)))
        for x in (0.0, 0.1):
            path = [h + d * (x - 0.045) + (up * math.cos(a) + across * math.sin(a)) * 0.139 for a in (math.radians(-85 + 17 * i) for i in range(11))]
            v, f, _ = tube(path, 0.006, 5, K_IRON)
            b.add(v, f, {f"clavicle_{s}": 0.45, f"upperarm_{s}": 0.55}, ring_uvs(K_IRON, 11, 6))
    return b.build("Udstyr", cloth, recalc=False)


# --- Maling ------------------------------------------------------------------------------------------

def writing(h, w, rng, line=11, gap=0.2):
    """Linjer af ulæselig skrift: korte, skæve streger i ord med mellemrum."""
    out = np.zeros((h, w), np.float32)
    ys, xs = np.mgrid[0:h, 0:w]
    for y in range(5, h - 6, line):
        x = rng.integers(4, 10)
        while x < w - 6:
            if rng.random() > gap:
                n, lean = rng.uniform(2.0, line * 0.42), rng.uniform(-0.6, 0.6)
                box_ = (slice(max(y - 6, 0), y + 7), slice(max(x - 5, 0), x + 6))
                yy, xx = ys[box_] - y, xs[box_] - x
                out[box_] = np.maximum(out[box_], np.exp(-((xx - lean * yy) / 0.85) ** 2) * (np.abs(yy) < n))
                if rng.random() < 0.4:
                    out[box_] = np.maximum(out[box_], np.exp(-((yy + rng.integers(-3, 3)) / 0.8) ** 2) * (np.abs(xx) < 2.6))
                x += rng.integers(3, 6)
            else:
                x += 7
    return out


def paint_skin(body, sk, images, ear=None):
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    ax = np.abs(x)
    us, vs = np.clip((xs + 0.5) / H_BODY[2], 0, 1), np.clip((ys + 0.5) / H_BODY[3], 0, 1)
    blot, fine = noise3(p, 9), noise3(p, 60, 3, 5.0)
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    lum = np.clip(0.6 + 0.4 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.5, 1.15)[:, None]
    height = fine * 1.2 + noise3(p, 130, 2, 2.0) * 0.5
    bump_ = 0.9
    STONE, STONE_L, LICHEN = (0.20, 0.195, 0.18), (0.47, 0.455, 0.42), (0.36, 0.33, 0.17)
    if LISTENER:
        col = mix(STONE, STONE_L, 0.5 * fine + 0.5 * blot)
        run = noise3(p * np.array((1, 1, 0.12), np.float32), 46, 3, 8.0)       # kalk, der er løbet nedad
        col = mix(col, (0.60, 0.58, 0.52), smoothstep(0.55, 0.75, run) * 0.5)
        cr = crack_lines(p, 17, 50.0, 0.011) * smoothstep(0.42, 0.58, noise3(p, 6, 2, 53.0))
        col = mix(col, (0.045, 0.04, 0.035), cr * 0.85)
        col = mix(col, LICHEN, smoothstep(0.60, 0.72, noise3(p, 14, 3, 17.0)) * 0.55)
        col = mix(col, (0.10, 0.115, 0.07), smoothstep(0.58, 0.75, noise3(p, 8, 3, 27.0)) * 0.5)
        height = fine * 3 + run * 4 - cr * 7
        col *= 0.5 + 0.5 * lum
    elif BONES:
        col = mix((0.34, 0.30, 0.235), (0.56, 0.50, 0.40), fine)
        col = mix(col, (0.30, 0.235, 0.20), smoothstep(0.5, 0.72, blot) * 0.5)
        ink = np.maximum(smoothstep(0.40, 0.56, ax + 0.07 * (blot - 0.5)), smoothstep(0.13, 0.03, ax) * (y < 0) * smoothstep(1.1, 1.3, z) * smoothstep(0.35, 0.6, blot) * 0.8)
        ridge = 1 - np.abs(2 * noise3(p, 26, 2, 31.0) - 1)
        vein = smoothstep(0.93, 0.99, ridge) * smoothstep(0.24, 0.42, ax)
        col = mix(col, (0.016, 0.015, 0.022), np.maximum(ink * 0.95, vein * 0.8))
        col *= lum
    else:
        col = mix((0.45, 0.37, 0.33), (0.66, 0.575, 0.50), fine)
        col = mix(col, (0.40, 0.20, 0.23), smoothstep(0.5, 0.72, blot) * 0.55)
        ridge = 1 - np.abs(2 * noise3(p + 0.02 * np.stack([noise3(p, 22, 2, o) - 0.5 for o in (1.0, 2.0, 3.0)], -1), 24, 2, 31.0) - 1)
        vein = smoothstep(0.94, 0.995, ridge) * smoothstep(0.35, 0.6, noise3(p, 10, 2, 44.0))
        col = mix(col, (0.26, 0.055, 0.11), vein * 0.7)                         # vin i årerne
        spill = smoothstep(0.24, 0.05, ax) * (y < 0) * smoothstep(1.15, 1.45, z) * smoothstep(0.4, 0.62, noise3(p * np.array((1, 1, 0.25), np.float32), 22, 3, 70.0))
        col = mix(col, (0.20, 0.02, 0.045), np.maximum(spill, smoothstep(0.55, 0.72, ax + 0.06 * blot) * 0.7) * 0.8)
        col *= lum
        wool = smoothstep(0.985, 0.965, z) * (ax < 0.36)
        col = mix(col, mix((0.07, 0.06, 0.055), (0.17, 0.145, 0.12), 0.6 * blot + 0.4 * fine), wool)
        col = mix(col, mix((0.055, 0.035, 0.022), (0.18, 0.12, 0.07), 0.5 * fine + 0.5 * blot), smoothstep(0.155, 0.145, z))
        bump_ = (0.9 - 0.6 * wool)[:, None]
    col *= (1 - 0.45 * smoothstep(0.03, 0.22, cav))[:, None]
    color, hgt = np.full((ATLAS, ATLAS, 3), 0.25, np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    color[ys, xs], hgt[ys, xs] = np.clip(col, 0, 1), height
    if ear:
        # Ørerne er af kød: blege og rødlige mod stenen, mørke inderst.
        q, on, _ = raster(ear, vertex_props(ear))
        ey, ex = np.nonzero(on)
        e = q[ey, ex]
        flesh = mix((0.40, 0.295, 0.25), (0.62, 0.50, 0.42), noise3(e[:, :3], 50, 3, 90.0))
        flesh = mix(flesh, (0.42, 0.13, 0.12), smoothstep(0.5, 0.7, noise3(e[:, :3], 28, 2, 94.0)) * 0.5)
        flesh *= (1 - 0.75 * smoothstep(0.02, 0.25, e[:, 6]))[:, None]
        color[ey, ex], hgt[ey, ex] = np.clip(flesh, 0, 1), 0.0
    base = np.zeros((ATLAS, ATLAS, 2), np.float32)
    base[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * bump_
    hx, hy, w, h = H_ROCK
    a, b_, r = noise2(h, w, 4, 26, 4, 60.0), noise2(h, w, 30, 200, 2, 64.0), noise2(h, w, 6, 42, 3, 67.0)
    rock = mix(STONE, STONE_L, 0.5 * a + 0.5 * b_)
    rock = mix(rock, (0.60, 0.58, 0.52), smoothstep(0.55, 0.75, r) * 0.45)
    line = np.exp(-((noise2(h, w, 2, 14, 3, 70.0) - 0.5) / 0.008) ** 2) * smoothstep(0.45, 0.6, noise2(h, w, 2, 15, 2, 71.0))
    rock = mix(rock, (0.045, 0.04, 0.035), line * 0.8)
    color[hy:hy + h, hx:hx + w] = mix(rock, LICHEN, smoothstep(0.6, 0.72, noise2(h, w, 4, 28, 3, 74.0)) * 0.5)
    hgt[hy:hy + h, hx:hx + w] = a * 5 + b_ * 2 + r * 3 - line * 6
    hx, hy, w, h = H_CLAW
    nn, t = noise2(h, w, 7, 5, 4, 80.0), np.linspace(0, 1, h)[:, None]
    color[hy:hy + h, hx:hx + w] = mix(mix(OLD, PALE, nn), (0.012, 0.011, 0.016), smoothstep(0.35, 0.6, t + 0.2 * (nn - 0.5))) if BONES else mix(STONE, STONE_L, nn)
    hgt[hy:hy + h, hx:hx + w] = nn * 4
    return new_image(f"T_{TAG}_Hud", color), new_image(f"T_{TAG}_Hud_N", normal_map(hgt, 0.5, base), noncolor=True)


def paint_cloth():
    rng = np.random.default_rng(SEED)
    color, alpha = np.full((ATLAS, ATLAS, 3), 0.1, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    INK, WINE = (0.022, 0.018, 0.022), (0.17, 0.018, 0.035)
    tint = {"keeper_listener": (0.34, 0.33, 0.29), "keeper_bones": (0.62, 0.53, 0.37), "keeper_cellar": (0.33, 0.27, 0.20)}[MODEL]

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = np.clip(c, 0, 1), a, hgt

    def cloth(region, offset, fx, fy):
        _, _, w, h = region
        c, hgt, stain = weave(h, w, rng, offset, fx, fy)
        lum = c @ np.array((0.35, 0.5, 0.15), np.float32)
        k = np.clip(lum / max(float(np.percentile(lum, 60)), 1e-3), 0.35, 1.5)
        if BONES:                                         # pergament: glattere end lærred
            k = 0.75 + 0.35 * noise2(h, w, fy * 2, fx * 3, 3, offset + 5)
            hgt = k * 4
        c = np.asarray(tint, np.float32) * k[..., None]
        c = mix(c, (0.24, 0.165, 0.09) if BONES else (0.11, 0.085, 0.06), smoothstep(0.5, 0.75, stain) * 0.55)
        return c, hgt, np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
    for k in range(STRIPS):
        reg = column(K_STRIP, k, STRIPS)
        c, hgt, t, s = cloth(reg, 100 + 11 * k, 1.2, 5)
        _, _, w, h = reg
        if BONES:
            c = mix(c, INK, writing(h, w, rng) * smoothstep(0.08, 0.16, np.minimum(s, 1 - s)) * 0.85)
            c = mix(c, INK, smoothstep(0.62, 0.7, noise2(h, w, 5, 2, 3, 104 + 11 * k)) * 0.8)
        if LISTENER:
            c = mix(c, (0.18, 0.18, 0.12), smoothstep(0.5, 0.7, noise2(h, w, 6, 2, 3, 104 + 11 * k)) * 0.6)
        a = (t < fray(h, w, rng, 0.3, 103 + 11 * k)[None, :]).astype(np.float32)
        a *= np.minimum(s, 1 - s) > 0.22 * smoothstep(0.2, 1.0, t) * noise2(h, w, 14, 2, 3, 105 + 11 * k)
        a *= noise2(h, w, 13, 3, 3, 107 + 11 * k) + 0.12 * t < 0.8
        put(reg, mix(c, (0.10, 0.08, 0.06), smoothstep(0.5, 1.0, t) * 0.55), attached(a, 2), hgt)
    _, _, w, h = K_APRON
    c, hgt = leather(h, w, 6, 6, 300, (0.085, 0.045, 0.025), (0.27, 0.16, 0.09))
    t, s = np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
    spill = smoothstep(0.42, 0.62, noise2(h, w, 1.5, 12, 4, 310) + 0.2 * (1 - 2 * np.abs(s - 0.5)) - 0.15 * t)
    c = mix(c, WINE, spill * 0.8)
    edge = np.minimum(s, 1 - s)
    a = ((edge > 0.012) & (t < 0.985 - 0.06 * noise2(1, w, 1, 9, 3, 320)[0][None, :])).astype(np.float32)
    thread, groove = stitches(t * 0.9, (edge - 0.045) * 0.45)
    c = mix(c, (0.45, 0.36, 0.22), thread * 0.8)
    put(K_APRON, c, attached(a, 3), hgt + thread * 4 - groove * 2)
    # Tøndestave: 20 brædder på langs med mørke fuger; vinen er sivet ud mellem dem.
    _, _, w, h = K_WOOD
    ys, xs = np.mgrid[0:h, 0:w]
    plank = xs // 20
    gap = np.minimum(xs % 20, 19 - xs % 20)
    grain = noise2(h, w, 3, 90, 3, 400)
    tone = rng.random(w // 20 + 1)[plank]
    c = mix((0.13, 0.075, 0.035), (0.40, 0.26, 0.135), 0.55 * grain + 0.45 * tone)
    c = mix(c, WINE, smoothstep(0.5, 0.7, noise2(h, w, 2, 16, 3, 410)) * 0.6)
    c = mix(c, SOOT, smoothstep(1.6, 0.0, gap) * 0.9)
    hgt = grain * 4 + smoothstep(0, 3, gap) * 6
    put(K_WOOD, c, 1.0, hgt)
    _, _, w, h = K_LID
    ys, xs = np.mgrid[0:h, 0:w]
    gap = np.minimum(xs % 28, 27 - xs % 28)
    grain = noise2(h, w, 4, 50, 3, 420)
    put(K_LID, mix(mix((0.12, 0.07, 0.035), (0.35, 0.23, 0.12), grain), SOOT, smoothstep(1.6, 0, gap) * 0.9), 1.0, grain * 4 + smoothstep(0, 3, gap) * 5)
    _, _, w, h = K_IRON
    big, fine = noise2(h, w, 5, 5, 4, 430), noise2(h, w, 30, 30, 2, 434)
    c = mix((0.10, 0.095, 0.09), (0.30, 0.285, 0.27), 0.5 * big + 0.5 * fine)
    put(K_IRON, mix(c, mix((0.20, 0.085, 0.035), (0.36, 0.16, 0.06), fine), smoothstep(0.42, 0.62, big) * 0.75), 1.0, big * 4 + fine * 2)
    _, _, w, h = K_ROPE
    ys, xs = np.mgrid[0:h, 0:w]
    strand = 0.5 + 0.5 * np.sin(2 * math.pi * (ys / 24 + xs / w * 2))
    put(K_ROPE, mix((0.12, 0.09, 0.06), (0.42, 0.34, 0.23), strand * 0.85) * (0.75 + 0.5 * rng.random((h, w, 1))), 1.0, strand * 6)
    _, _, w, h = K_BONE
    nn, streak = noise2(h, w, 9, 3, 4, 500), noise2(h, w, 4, 30, 2, 505)
    c = mix(OLD, PALE, smoothstep(0.2, 0.7, 0.6 * nn + 0.4 * streak))
    c = mix(mix(c, DIRT, smoothstep(0.55, 0.75, nn) * 0.6), INK, writing(h, w, rng, 12, 0.45) * 0.7)
    put(K_BONE, c, 1.0, nn * 3 + streak * 2)
    _, _, w, h = K_SKULL
    c, hgt, hole = paint_skull(w, h, 0)
    wr = writing(h, w, rng, 9, 0.12) * (1 - smoothstep(0.02, 0.15, hole)) * (np.linspace(0, 1, h)[:, None] < 0.60)
    c = mix(c, INK, wr * 0.85)
    c = mix(c, INK, smoothstep(0.55, 0.62, np.linspace(0, 1, h)[:, None] + 0.05 * noise2(h, w, 3, 20, 2, 520)) * 0.85)
    put(K_SKULL, c, 1.0, hgt - wr * 4)
    c, hgt, t, s = cloth(K_BAND, 530, 24, 2)
    _, _, w, h = K_BAND
    edge = np.minimum(t, 1 - t)
    put(K_BAND, mix(mix(c, INK, writing(h, w, rng) * 0.7), (0.10, 0.08, 0.05), smoothstep(0.16, 0.0, edge) * 0.5), (edge > 0.1 * noise2(h, w, 2, 70, 3, 540)).astype(np.float32), hgt + smoothstep(0, 0.2, edge) * 4)
    _, _, w, h = K_PAGE
    nn = noise2(h, w, 6, 9, 4, 550)
    wr = writing(h, w, rng, 12, 0.15)
    put(K_PAGE, mix(mix(OLD, PALE, smoothstep(0.2, 0.7, nn)), INK, wr * 0.85), 1.0, nn * 3 - wr * 3)
    _, _, w, h = K_INK
    put(K_INK, np.asarray(INK, np.float32) * (0.7 + 0.8 * noise2(h, w, 4, 6, 2, 560))[..., None], 1.0, 0.0)
    return new_image(f"T_{TAG}_Stof", color, alpha), new_image(f"T_{TAG}_Stof_N", normal_map(height, 0.5), noncolor=True)


# --- Hovedprogram ---------------------------------------------------------------------------------------

def drop_head(body, z):
    """Fjerner kroppens eget hoved over z og lukker halsen."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    cut_level(bm, body.matrix_world, (0, 0, z), (0, 0, 1))
    at = lambda f: body.matrix_world @ f.calc_center_median()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if at(f).z > z and abs(at(f).x) < 0.14], context="FACES")
    # Snittet lukkes som en lav kegle, så man ikke kan se ned i kroppen ovenfra.
    uv = bm.loops.layers.uv.active
    edges = [e for e in bm.edges if e.is_boundary and all(abs((body.matrix_world @ v.co).z - z) < 0.002 for v in e.verts)]
    made = bmesh.ops.holes_fill(bm, edges=edges, sides=300)["faces"]
    for f in made:
        for loop in f.loops:
            loop[uv].uv = next((l[uv].uv for l in loop.vert.link_loops if l.face not in made), loop[uv].uv)
    for v in bmesh.ops.poke(bm, faces=made)["verts"]:
        v.co += body.matrix_world.inverted().to_3x3() @ Vector((0, 0, 0.035))
    bm.to_mesh(body.data)
    bm.free()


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
    if CELLAR:
        bloat(body)
        relax(body, lambda p: smooth01(0.13, 0.08, p.z) * smooth01(0.0, 0.02, p.z), 24)
    sk = Skull(body, centers)
    cloth, skin = flat_material("Stof", (0.3, 0.3, 0.3)), flat_material("Hud", (0.5, 0.5, 0.45))
    near = NearWeights(body)
    skins, cloths, ear = [body], [], None
    if LISTENER:
        stone = stone_head(sk, skin)
        many, ear = ears(body, sk, stone, skin)
        skins += [stone, many, rocks(body, skin), claws(skin, body, warp, H_CLAW, 0.05, 0.04)]
        drop_head(body, sk.eye - 0.12)
        b = Builder()
        strips(b, body, 11, 1.0, 0.25, 0.6, 0.014, leg_weights(0.98, 0.1))
        belt(b, body, 1.0, 0.022, 0.012, K_ROPE, near)
        cloths = [b.build("Laser", cloth, recalc=False)]
    elif BONES:
        cloths = [bone_scribe(body, sk, near, cloth)]
        skins.append(claws(skin, body, warp, H_CLAW, 0.075, 0.05, toes=False))
        drop_head(body, sk.eye - 0.14)
    else:
        cloths = [cellar_master(body, sk, near, cloth)]
        drop_head(body, sk.eye - 0.10)
    decimate(body, 0.45)
    hud = painted_material(f"{TAG}_Hud", *paint_skin(body, sk, images, ear), rough=0.85 if LISTENER else 0.6)
    stof = painted_material(f"{TAG}_Stof", *paint_cloth(), rough=0.85, clip=True)
    for obs, mat in ((skins, hud), (cloths, stof)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)
    shade([*skins, *cloths], reach=0.12, floor=0.42)
    multiply_shade(hud)
    multiply_shade(stof)
    finish(views=sheet_cycles)


main()

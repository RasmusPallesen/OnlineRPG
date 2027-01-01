"""Bygger ligene i krypten under klosteret ud fra grundfilens Superhero-krop. Som munkene (build_monks.py) mangler de
ansigtet.

Kør fra repoets rod, én model ad gangen:
    blender -b -P packages/client/scripts/blender/build_corpses.py -- --model corpse_nameless
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/corpse_nameless.blend -P packages/client/scripts/blender/bind_and_export.py
Uden Blender: `python build_corpses.py -- --model ...` med pip-pakken bpy.

Modeller (--model):
    corpse_nameless   Navnløs død: svøbt i ligklæde, også om hovedet; stoffet er suget ind i den åbne mund.
    corpse_gatherer   Bensamler: krumbøjet og udtæret, huden er groet hen over ansigtet, og på ryggen er en kurv med knogler.
    corpse_called     De kaldte: halvt ler, halvt lig, med fyldte øjenhuler, hængende kæbe og rødder om kroppen.

Valgfrit efter "--": --render F (Cycles), --no-save.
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

MODEL = arg("--model", "corpse_nameless")
MODELS = ("corpse_nameless", "corpse_gatherer", "corpse_called")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vælg {', '.join(MODELS)})")
NAMELESS, GATHERER, CALLED = (MODEL == m for m in MODELS)
SEED = MODELS.index(MODEL) + 31
RND = random.Random(SEED)
TAG = ("NavnloesDoed", "Bensamler", "Kaldt")[MODELS.index(MODEL)]

# Teksturfelter (x, y, bredde, højde) på 1024 px: huden og stoffet.
H_BODY, H_CLAW = (0, 0, 896, 896), (896, 0, 128, 300)
K_STRIP, K_BAND = (0, 0, 1024, 380), (0, 380, 1024, 90)
K_HEAD, K_SHELL = (0, 470, 512, 170), (512, 470, 512, 170)
K_SKULL, K_BONE, K_BASKET, K_ROPE = (0, 640, 384, 384), (384, 640, 128, 384), (512, 640, 320, 384), (832, 640, 96, 384)
K_ROOT = (928, 640, 96, 384)
STRIPS = 12


# --- Kroppen -----------------------------------------------------------------------------

SHAPE = {
    # thick: tykkelse pr. kropsdel; lean/drop: overkroppen frem og ned ved hovedet; arm/finger: hvor meget længere.
    "corpse_nameless": {"thick": {"pelvis": 0.86, "spine": 0.84, "neck": 0.8, "clavicle": 0.84, "upperarm": 0.74, "lowerarm": 0.74, "hand": 0.9,
                                  "finger": 0.8, "thigh": 0.74, "calf": 0.76, "foot": 0.9}, "lean": 0.05, "drop": 0.015, "arm": 0.0, "finger": 0.15},
    "corpse_gatherer": {"thick": {"pelvis": 0.84, "spine": 0.74, "neck": 0.72, "clavicle": 0.82, "upperarm": 0.6, "lowerarm": 0.64, "hand": 0.95,
                                  "finger": 0.85, "thigh": 0.64, "calf": 0.66, "foot": 0.9}, "lean": 0.15, "drop": 0.07, "arm": 0.1, "finger": 0.5},
    "corpse_called": {"thick": {"pelvis": 0.88, "spine": 0.8, "neck": 0.76, "clavicle": 0.86, "upperarm": 0.72, "lowerarm": 0.78, "hand": 1.06,
                                "finger": 1.0, "thigh": 0.74, "calf": 0.78, "foot": 1.05}, "lean": 0.1, "drop": 0.04, "arm": 0.05, "finger": 0.25},
}[MODEL]


def thin(p, bone):
    part = bone.split("_")[0]
    k = SHAPE["thick"].get("finger" if part in FINGERS else part)
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    u = d.normalized()
    c = h + u * max(0.0, min(d.length, (p - h).dot(u)))
    r = p - c
    along = u * r.dot(u)
    return c + along + (r - along) * k


def warp(p, ws):
    """Et punkt på grundkroppen med vægtene ws -> samme punkt på liget."""
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        part = bone.split("_")[0]
        r = thin(p, bone)
        if part in FINGERS:
            h = bone_world(f"{part}_01_{bone[-1]}")[0]
            u = (bone_world(f"{part}_03_{bone[-1]}")[1] - h).normalized()
            r += u * max(0.0, (r - h).dot(u)) * SHAPE["finger"]
        if part in FINGERS + ("upperarm", "lowerarm", "hand"):
            sh = bone_world(f"upperarm_{bone[-1]}")[0]
            u = (bone_world(f"lowerarm_{bone[-1]}")[1] - sh).normalized()
            r += u * max(0.0, (r - sh).dot(u)) * SHAPE["arm"]
        q += r * (w / total)
    lean = smooth01(1.0, 1.65, p.z)
    hump = bump(p.z, 1.44, 0.1) * smooth01(0.0, 0.1, p.y) * smooth01(0.24, 0.1, abs(p.x))
    return q + Vector((0, -SHAPE["lean"] * lean + 0.03 * hump, -SHAPE["drop"] * lean))


def limb_tree(body, *prefixes):
    """Overfladen af én kropsdel, så et bind om det ene lår ikke rammer det andet."""
    ws = [max(w, key=w.get, default="") for w in weights_of(body)]
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    return BVHTree.FromPolygons(pts, [tuple(p.vertices) for p in body.data.polygons if sum(ws[v].startswith(prefixes) for v in p.vertices) >= 2])


# --- Hovedet -------------------------------------------------------------------------------

def head(body, centers, mat, region=None):
    """Hovedet som sin egen flade. Øjenhullerne lukkes, og ansigtet glattes, til det kun er en form under huden eller stoffet."""
    ob = body.copy()
    ob.data = body.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = ob.data.name = "Hoved"
    mw, inv = ob.matrix_world, ob.matrix_world.inverted()
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    mouth = warp(Vector((0, -0.11, 1.638 if CALLED else 1.618)), HEAD)
    # Mundens inderside (tænder og gane) fjernes, så den ikke stikker frem, når ansigtet glattes.
    tree = BVHTree.FromBMesh(bm)
    lips, hidden = warp(Vector((0, -0.11, 1.638)), HEAD).z, []
    for f in bm.faces:
        p = mw @ f.calc_center_median()
        if abs(p.x) < 0.04 and abs(p.z - lips) < 0.03 and p.y < mouth.y + 0.09:
            hit = tree.ray_cast(inv @ Vector((p.x, -1, p.z)), inv.to_3x3() @ Vector((0, 1, 0)))
            if hit[0] and p.y - (mw @ hit[0]).y > 0.004:
                hidden.append(f)
    bmesh.ops.delete(bm, geom=hidden, context="FACES")
    made = bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=120)["faces"]
    uv = bm.loops.layers.uv.active
    for f in made:                                       # lukkede huller får teksturplads fra kanten omkring dem
        for loop in f.loops:
            loop[uv].uv = next((l[uv].uv for l in loop.vert.link_loops if l.face not in made), loop[uv].uv)
    bmesh.ops.poke(bm, faces=made)
    low = warp(Vector((0, 0, 1.49 if NAMELESS else 1.505)), HEAD).z
    cut_level(bm, mw, (0, 0, low), (0, 0, 1))
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if (mw @ f.calc_center_median()).z < low or abs((mw @ f.calc_center_median()).x) > 0.115], context="FACES")
    bm.normal_update()
    bm.to_mesh(ob.data)
    bm.free()
    face = lambda p: smooth01(0.03, -0.06, p.y - mouth.y - 0.11)
    rim = lambda p: 1.0 if NAMELESS else smooth01(low + 0.01, low + 0.07, p.z)     # sømmen mod kroppen må ikke flytte sig
    eye = lambda p: max(math.exp(-(((p.x - c.x) / 0.024) ** 2 + ((p.z - c.z) / 0.02) ** 2)) for c in centers.values())
    relax(ob, lambda p: rim(p) * ((0.5 + 0.5 * face(p)) if GATHERER else 1.0 if NAMELESS else face(p) * max(0.3, eye(p))),
          {"corpse_nameless": 16, "corpse_gatherer": 45, "corpse_called": 14}[MODEL])
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    for v in bm.verts:
        p = mw @ v.co
        front = smooth01(-0.0, -0.04, p.y - mouth.y - 0.05)
        sock = sum(math.exp(-(((p.x - c.x) / 0.021) ** 2 + ((p.z - c.z) / 0.016) ** 2) ** 1.5) for c in centers.values()) * front
        wide, tall = (0.022, 0.026) if CALLED else (0.02, 0.021)
        gape = math.exp(-(((p.x - mouth.x) / wide) ** 2 + ((p.z - mouth.z + (0.013 if CALLED else 0.008)) / tall) ** 2) ** 2) * front
        nose_z = mouth.z + (0.45 if CALLED else 0.35) * (sum(c.z for c in centers.values()) / len(centers) - mouth.z)
        nose = math.exp(-((p.x / 0.018) ** 2 + ((p.z - nose_z) / 0.02) ** 2)) * front
        if NAMELESS:
            p += (mw.to_3x3() @ v.normal).normalized() * 0.011 + Vector((0, 0.012 * sock + 0.026 * gape, 0))
        elif GATHERER:
            p.y += 0.013 * sock + 0.006 * gape + 0.008 * nose
        else:
            jaw = smooth01(mouth.z - 0.0, mouth.z - 0.03, p.z) * front
            p += Vector((0, 0.027 * sock + 0.036 * gape + 0.018 * nose, -0.026 * jaw))
        v.co = inv @ p
    bm.to_mesh(ob.data)
    bm.free()
    if NAMELESS:
        cylinder_uvs(ob, region, low, low + 0.36, mouth.y + 0.1)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    decimate(ob, 0.55 if CALLED else 0.7)
    # Kroppens eget hoved fjernes under den nye flade.
    bm = bmesh.new()
    bm.from_mesh(body.data)
    cut_level(bm, body.matrix_world, (0, 0, low), (0, 0, 1))
    at = lambda f: body.matrix_world @ f.calc_center_median()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if at(f).z > low and abs(at(f).x) < 0.115], context="FACES")
    bm.to_mesh(body.data)
    bm.free()
    return ob, mouth


def cut_level(bm, mw, point, normal):
    """Skærer fladerne over langs et plan, så en kant bliver lige."""
    inv = mw.inverted()
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-5, plane_co=inv @ Vector(point), plane_no=(mw.transposed().to_3x3() @ Vector(normal)).normalized())


def cylinder_uvs(ob, region, z0, z1, cy):
    """UV rundt om en lodret akse; feltets sidste 6 % tager de flader, der går over sømmen bagpå."""
    me = ob.data
    for layer in [l for l in me.uv_layers if l != me.uv_layers.active]:
        me.uv_layers.remove(layer)
    me.uv_layers.active.name = "UVMap"
    uv = me.uv_layers.active.data
    co = [ob.matrix_world @ v.co for v in me.vertices]
    for poly in me.polygons:
        a = [math.atan2(co[me.loops[li].vertex_index].x, cy - co[me.loops[li].vertex_index].y) / (2 * math.pi) + 0.5 for li in poly.loop_indices]
        split = max(a) - min(a) > 0.5
        for li, u in zip(poly.loop_indices, a):
            u += 1.0 if split and u < 0.5 else 0.0
            uv[li].uv = region_uv(region, min(0.94 * u, 1.0), min(max((co[me.loops[li].vertex_index].z - z0) / (z1 - z0), 0), 1))


# --- Stof ------------------------------------------------------------------------------------

def sheet_shell(body, mat):
    """Ligklædet om overkroppen: en glattet skal uden på kroppen."""
    ob = body.copy()
    ob.data = body.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = ob.data.name = "Ligklaede"
    mw = ob.matrix_world
    bm = bmesh.new()
    bm.from_mesh(ob.data)

    def keep(f):
        p = mw @ f.calc_center_median()
        return 0.92 < p.z < 1.5 and abs(p.x) < 0.215
    for point, normal in (((0.215, 0, 0), (1, 0, 0)), ((-0.215, 0, 0), (1, 0, 0)), ((0, 0, 0.92), (0, 0, 1)), ((0, 0, 1.5), (0, 0, 1))):
        cut_level(bm, mw, point, normal)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context="FACES")
    bm.to_mesh(ob.data)
    bm.free()
    relax(ob, lambda p: 1.0, 10)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    for v in bm.verts:
        p = mw @ v.co
        v.co += v.normal * (0.017 + 0.005 * math.sin(p.z * 60 + 8 * p.x) + 0.004 * math.sin(p.x * 70 + p.z * 25))
    bm.to_mesh(ob.data)
    bm.free()
    cylinder_uvs(ob, K_SHELL, 0.9, 1.5, 0.0)
    decimate(ob, 0.6)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    # Huden under klædet ses aldrig, og uden den kan den ikke stikke igennem.
    bm = bmesh.new()
    bm.from_mesh(body.data)
    at = lambda f: body.matrix_world @ f.calc_center_median()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if 1.0 < at(f).z < 1.47 and abs(at(f).x) < 0.165], context="FACES")
    bm.to_mesh(body.data)
    bm.free()
    return ob


def wrap(b, tree, a0, a1, turns, width, weights, out=0.008, reach=0.13, seg=14, phase=0.0, default=0.04):
    """Et bind, der snor sig om en kropsdel fra a0 til a1."""
    axis = (a1 - a0).normalized()
    u, w = frame(axis)
    n = max(4, int(turns * seg))
    pts, r = [], default
    for i in range(n + 1):
        t = i / n
        a = phase + 2 * math.pi * turns * t
        d = u * math.cos(a) + w * math.sin(a)
        row = []
        for k in (-0.5, 0.0, 0.5):
            p = a0 + (a1 - a0) * t + axis * (width * k * (1 + 0.15 * math.sin(i * 1.7)))
            hit = tree.ray_cast(p + d * reach, -d, reach)
            r = reach - hit[3] if hit[0] else r
            row.append(p + d * (r + out + 0.0025 * math.sin(i * 2.1) + (0.003 if k == 0 else 0)))
        pts.append(row)
    v, f = grid(pts)
    start = RND.random() * 0.4
    b.add(v, f, weights, [region_uv(K_BAND, (start + 0.07 * i) % 0.93, c / 2) for i in range(n + 1) for c in range(3)])
    return pts


def loose(b, p, d, length, width, weights, k):
    """En løs ende, der hænger ned."""
    right = Vector((0, 0, 1)).cross(d).normalized()
    pts = []
    for r in range(6):
        t = r / 5
        c = p + d * (0.02 * math.sin(3 * t) + 0.01) + Vector((0, 0, -length * t))
        pts.append([c + right * (s * width) + d * 0.006 * math.sin(4 * t + s * 3) for s in (-0.5, 0, 0.5)])
    v, f = grid(pts)
    b.add(v, f, weights, grid_uvs(pts, column(K_STRIP, k % STRIPS, STRIPS)))


def bandages(body, near, mat):
    b = Builder()
    for s in "lr":
        for bone, turns in ((f"lowerarm_{s}", 5.5), (f"upperarm_{s}", 3.6 if s == "l" else 2.6)):
            h, t = (warp(p, {bone: 1.0}) for p in bone_world(bone))
            end = 0.95 if bone.startswith("lower") else 0.9
            pts = wrap(b, limb_tree(body, bone[:8]), h.lerp(t, 0.1 if bone[0] == "l" else 0.0), h.lerp(t, end), turns, 0.05, near, phase=RND.uniform(0, 6))
            if bone.startswith("lower"):
                loose(b, pts[-3][1], Vector((0, -1, 0)), RND.uniform(0.14, 0.24), 0.04, {bone: 1.0}, RND.randrange(STRIPS))
        for bone, turns in ((f"thigh_{s}", 3.5), (f"calf_{s}", 5.0)):
            h, t = (warp(p, {bone: 1.0}) for p in bone_world(bone))
            wrap(b, limb_tree(body, bone[:4]), h.lerp(t, 0.35 if bone[0] == "t" else 0.02), h.lerp(t, 0.97), turns, 0.075, near, reach=0.15, phase=RND.uniform(0, 6))
    torso = limb_tree(body, "spine", "pelvis", "clavicle")
    wrap(b, torso, Vector((0, 0.02, 1.0)), Vector((0, 0.0, 1.33)), 4.2, 0.075, near, 0.026, 0.4, 26, default=0.12)
    wrap(b, torso, Vector((0, 0.0, 1.36)), Vector((0, 0.01, 1.08)), 1.6, 0.06, near, 0.034, 0.4, 26, 1.0, default=0.12)
    return b.build("Bind", mat, recalc=False)


def strips(body, near, mat, n, top, low, high, margin, width=1.35):
    """Laser om livet; hver strimmel ender i trævler og følger lårene."""
    surf = Surface(body, 0.22)
    b = Builder()
    legs = leg_weights(0.98, 0.1)
    for k in range(n):
        mid = 2 * math.pi * (k + RND.uniform(-0.2, 0.2)) / n
        half, bottom = math.pi / n * width * RND.uniform(0.9, 1.15), RND.uniform(low, high)
        pts = []
        for r in range(8):
            t = r / 7
            z = top + (bottom - top) * t
            hip = smooth01(top, 0.9, z)
            row = []
            for c in range(4):
                a = mid + half * (-1 + 2 * c / 3) * (1 - 0.35 * t)
                wide = 1 / math.hypot(math.sin(a) / (0.165 + 0.05 * t), math.cos(a) / (0.115 + 0.06 * t))
                near_r = surf.radius(a, max(z, 0.98), 0.01) + margin
                rad = (near_r * (1 - hip) + max(wide + margin, near_r * 0.9) * hip) * (1 + 0.06 * t * math.sin(a * 9 + k))
                row.append(Vector((math.sin(a) * rad, 0.01 - math.cos(a) * rad, z)))
            pts.append(row)
        v, f = grid(pts)
        b.add(v, f, legs, grid_uvs(pts, column(K_STRIP, k % STRIPS, STRIPS)))
    ring = []
    for i in range(27):
        a = 2 * math.pi * i / 26
        d = Vector((math.sin(a), -math.cos(a), 0))
        ring.append(Vector((0, 0.01, top + 0.005 * math.sin(3 * a))) + d * (surf.radius(a, top, 0.01) + margin + 0.006))
    v, f, uv = tube(ring, 0.011, 6, K_ROPE)
    b.add(v, f, near, uv)
    return b.build("Laser", mat, recalc=False)


def neck_rope(ob_head, mat):
    """Rebet, der holder klædet sammen om halsen, med to ender."""
    b = Builder()
    tree = BVHTree.FromPolygons([ob_head.matrix_world @ v.co for v in ob_head.data.vertices], [tuple(p.vertices) for p in ob_head.data.polygons])
    c = warp(Vector((0, 0.0, 1.562)), HEAD)
    for dz in (0.0, 0.017):
        ring = []
        for i in range(21):
            a = 2 * math.pi * i / 20
            d = Vector((math.sin(a), -math.cos(a), 0))
            p = c + Vector((0, 0.02, dz))
            hit = tree.ray_cast(p + d * 0.3, -d)
            ring.append(p + d * ((0.3 - hit[3] if hit[0] else 0.06) + 0.004))
        v, f, uv = tube(ring, 0.009, 6, K_ROPE)
        b.add(v, f, {"neck_01": 1.0}, uv)
    front = ring[0]
    for s, n in ((-1, 0.2), (1, 0.14)):
        path = [front + Vector((s * 0.02 * min(i, 2), -0.012 - 0.012 * i, -n * i / 5)) for i in range(6)]
        v, f, uv = tube(path, [0.008] * 5 + [0.014], 5, K_ROPE, 3)
        b.add(v, f, {"neck_01": 0.4, "spine_03": 0.6}, uv)
    return b.build("Halsreb", mat)


# --- Kurven og knoglerne -----------------------------------------------------------------------

def basket(tree, mat):
    """Flettet kurv på ryggen, fyldt med knogler, båret i to reb."""
    W = {"spine_03": 0.7, "spine_02": 0.3}
    b = Builder()
    back = max((tree.ray_cast(Vector((0, 1, z)), Vector((0, -1, 0)))[0] or Vector((0, 0.1, 0))).y for z in (1.1, 1.2, 1.3))
    base = Vector((0, back + 0.125, 1.03))
    tilt = Matrix.Rotation(math.radians(9), 3, "X")
    at = lambda x, y, z: base + tilt @ Vector((x, y, z))
    H, cols = 0.37, 22
    size = lambda t: (0.125 + 0.055 * t ** 0.8, 0.095 + 0.035 * t ** 0.8)
    for inner in (0, 1):
        pts = []
        for r in range(7):
            t = r / 6
            rx, ry = size(t)
            pts.append([at(math.sin(a) * (rx - 0.009 * inner) * (1 + 0.02 * math.sin(a * 11 + r * 3.1)), -math.cos(a) * (ry - 0.009 * inner) * (1 + 0.02 * math.sin(a * 11 + r * 3.1)), H * t)
                        for a in (2 * math.pi * c / cols for c in range(cols + 1))])
        v, f = grid(pts)
        b.add(v, [q[::-1] for q in f] if inner else f, W, grid_uvs(pts, K_BASKET))
    b.add([at(math.sin(2 * math.pi * c / cols) * 0.125, -math.cos(2 * math.pi * c / cols) * 0.095, 0.0) for c in range(cols)], [tuple(range(cols))], W, [region_uv(K_BASKET, 0.5, 0.05)] * cols)
    for t in (0.5, 1.0):
        rx, ry = size(t)
        v, f, uv = tube([at(math.sin(a) * (rx + 0.004), -math.cos(a) * (ry + 0.004), H * t) for a in (2 * math.pi * c / cols for c in range(cols + 1))], 0.012, 6, K_ROPE)
        b.add(v, f, W, uv)
    # Lange knogler stritter op, kranierne ligger øverst.
    for i in range(20):
        a, k = RND.uniform(0, 6.28), RND.uniform(0.2, 0.85)
        p = at(math.sin(a) * 0.13 * k, -math.cos(a) * 0.09 * k, H * 0.45)
        q = at(math.sin(a) * 0.2 * k + RND.uniform(-0.05, 0.05), -math.cos(a) * 0.14 * k + RND.uniform(-0.03, 0.05), H + RND.uniform(0.08, 0.3))
        r = RND.uniform(0.0085, 0.013)
        path = [p.lerp(q, t) for t in (0, 0.5, 0.9, 0.96, 1.0)]
        v, f, _ = tube(path, [r, r * 0.85, r, r * 1.9, r * 1.1], 6, K_BONE)
        b.add(v, f, W, [region_uv(K_BONE, (j % 7) / 6, (j // 7) / 4) for j in range(len(v))])
    sv, sf, suv = skull_template((0, 8, 22, 36, 60, 98, 140, 180), (0, 38, 62, 76, 87, 97, 107, 119, 138, 180), K_SKULL)
    for x, y, z, yaw, roll, k in ((-0.075, 0.02, 0.0, 25, 20, 0.95), (0.08, 0.045, 0.01, 200, -25, 0.9), (0.005, 0.075, 0.07, 170, 10, 1.0), (0.02, -0.04, 0.05, -40, 35, 0.85)):
        rot = Matrix.Rotation(math.radians(yaw), 3, "Z") @ Matrix.Rotation(math.radians(roll), 3, "X")
        c = at(x, y, H + 0.03 + z)
        b.add([c + rot @ (p * k) for p in sv], sf, W, suv)
    # To kranier hænger i snore uden på kurven.
    for s in (-1, 1):
        rx, _ = size(0.9)
        top = at(s * (rx - 0.02), 0.1, H * 0.95)
        v, f, uv = tube([top + Vector((s * 0.01 * i, 0, -0.035 * i)) for i in range(4)], 0.004, 4, K_ROPE, 1)
        b.add(v, f, W, uv)
        rot = Matrix.Rotation(math.radians(90 * s + 180), 3, "Z")
        c = top + Vector((s * 0.05, 0.05, -0.16))
        b.add([c + rot @ (p * 0.8) for p in sv], sf, W, suv)
    for s in (-1, 1):
        path = [at(s * 0.1, -0.1, H * 0.9)]
        c = Vector((s * 0.1, -0.1, 1.26))
        for deg in range(-60, 96, 10):                   # fra ryggen, over skulderen og ned ad brystet
            d = Vector((s * 0.12 * deg / 95, -math.sin(math.radians(deg)), math.cos(math.radians(deg))))
            hit = tree.ray_cast(c + d * 0.5, -d)
            if hit[0]:
                path.append(hit[0] + d.normalized() * 0.007)
        for deg in range(50, 151, 14):                   # under armen og tilbage til kurven
            d = Vector((s * math.sin(math.radians(deg)), -math.cos(math.radians(deg)), 0))
            hit = tree.ray_cast(Vector((0, 0, 1.24 - 0.0012 * deg)) + d * 0.5, -d)
            if hit[0]:
                path.append(hit[0] + d * 0.007)
        path.append(at(s * 0.11, -0.07, 0.05))
        v, f, uv = tube(path, 0.011, 6, K_ROPE)
        b.add(v, f, W, uv)
    return b.build("Kurv", mat, recalc=False)


# --- Ler og rødder --------------------------------------------------------------------------------

def clay(body, near, mat):
    """Klumper af ler, der hænger ved skuldre, ryg og hofter, med hudens tekstur."""
    b = Builder()
    tree = limb_tree(body, "spine", "clavicle", "pelvis", "upperarm", "thigh")
    spots = [(RND.uniform(-0.2, 0.2), RND.choice((-1, 1)), RND.uniform(0.85, 1.5)) for _ in range(26)]
    for x, side, z in spots:
        hit = tree.ray_cast(Vector((x, side, z)), Vector((0, -side, 0)))
        if not hit[0]:
            continue
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        size = RND.uniform(0.014, 0.034)
        u, w = frame(hit[1])
        verts = [hit[0] + (u * v.co.x * RND.uniform(0.8, 1.3) + w * v.co.y * RND.uniform(0.8, 1.3)) * size + hit[1] * v.co.z * size * 0.22 for v in bm.verts]
        faces = [tuple(v.index for v in f.verts) for f in bm.faces]
        uv = [region_uv(H_CLAW, (v.co.x + 1) / 2, (v.co.y + 1) / 2) for v in bm.verts]
        bm.free()
        b.add(verts, faces, near(hit[0]), uv)
    return b.build("Ler", mat)


def roots(body, near, mat):
    """Rødder, der er vokset om arm, ben og krop."""
    b = Builder()
    limbs = [("upperarm_l", ("upperarm", "lowerarm"), "lowerarm_l", 3.0), ("lowerarm_r", ("lowerarm",), "lowerarm_r", 2.0), ("thigh_r", ("thigh",), "thigh_r", 2.0), ("calf_l", ("calf",), "calf_l", 2.5)]
    jobs = []
    for first, parts, last, turns in limbs:
        h, t = warp(bone_world(first)[0], {first: 1.0}), warp(bone_world(last)[1], {last: 1.0})
        jobs.append((limb_tree(body, *parts), h.lerp(t, 0.1), h.lerp(t, 0.92), turns, 0.14, 0.04))
    torso = limb_tree(body, "spine", "pelvis", "clavicle")
    jobs += [(torso, Vector((0, 0, 1.38)), Vector((0, 0.01, 0.98)), 1.7, 0.4, 0.12), (torso, Vector((0, 0, 1.02)), Vector((0, 0.0, 1.3)), -1.4, 0.4, 0.12)]
    for tree, a0, a1, turns, reach, default in jobs:
        u, w = frame(a1 - a0)
        n, r, phase, path = int(abs(turns) * 11), default, RND.uniform(0, 6), []
        for i in range(n + 1):
            t = i / n
            a = phase + 2 * math.pi * turns * t + 0.25 * math.sin(i * 0.9)
            d = u * math.cos(a) + w * math.sin(a)
            p = a0.lerp(a1, t)
            hit = tree.ray_cast(p + d * reach, -d, reach)
            r = reach - hit[3] if hit[0] else r
            path.append(p + d * (r + 0.005))
        thick = RND.uniform(0.011, 0.017)
        v, f, uv = tube(path, [thick * (1 - 0.6 * i / n) * RND.uniform(0.85, 1.2) for i in range(n + 1)], 5, K_ROOT, turns)
        b.add(v, f, near, uv)
        for i in range(3, n, 6):
            end = path[i] + Vector((RND.uniform(-0.03, 0.03), RND.uniform(-0.03, 0.03), -RND.uniform(0.05, 0.13)))
            v, f, uv = tube([path[i], path[i].lerp(end, 0.5) + Vector((RND.uniform(-0.015, 0.015), 0, 0)), end], [0.005, 0.0035, 0.001], 4, K_ROOT, 1)
            b.add(v, f, near(path[i]), uv)
    return b.build("Roedder", mat)


# --- Maling ------------------------------------------------------------------------------------------

def paint_skin(body, parts, centers, mouth, images):
    for ob in (body, *parts):
        body_uvs(ob, H_BODY)
    geo, hit = None, None
    for ob in (body, *parts):
        g, h, _ = raster(ob, vertex_props(ob))
        if geo is None:
            geo, hit = g, h
        else:
            geo[h], hit = g[h], hit | h
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    ax = np.abs(x)
    on_body = (xs < H_BODY[2]) & (ys < H_BODY[3])
    us, vs = np.clip((xs + 0.5) / H_BODY[2], 0, 1), np.clip((ys + 0.5) / H_BODY[3], 0, 1)
    blot, fine = noise3(p, 9), noise3(p, 60, 3, 5.0)
    if CALLED:
        col = mix((0.25, 0.205, 0.155), (0.43, 0.37, 0.29), 0.6 * fine + 0.4 * blot)
        skin = smoothstep(0.56, 0.66, noise3(p, 7, 3, 12.0))                 # bar, grå hud mellem leret
        col = mix(col, mix((0.33, 0.33, 0.29), (0.45, 0.44, 0.38), fine), skin * 0.8)
    elif GATHERER:
        col = mix((0.47, 0.42, 0.34), (0.64, 0.58, 0.48), fine)
        col = mix(col, (0.36, 0.27, 0.27), smoothstep(0.5, 0.72, blot) * 0.55)
    else:
        col = mix((0.38, 0.37, 0.31), (0.54, 0.51, 0.43), fine)
        col = mix(col, (0.28, 0.26, 0.28), smoothstep(0.5, 0.75, blot) * 0.55)
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    shade_ = np.clip(0.6 + 0.4 * lum / max(float(np.percentile(lum[on_body], 70)), 1e-3), 0.5, 1.15)
    col *= (1 + (shade_ - 1) * on_body * smoothstep(1.48, 1.38, z))[:, None]
    col *= (1 - 0.45 * smoothstep(0.03, 0.22, cav))[:, None]
    height = fine * 1.2 + noise3(p, 130, 2, 2.0) * 0.5

    # Ribben, brystben og rygrad under huden.
    lean = SHAPE["lean"]
    zz = z + SHAPE["drop"] * smoothstep(1.0, 1.6, z)
    torso = smoothstep(0.2, 0.16, ax) * smoothstep(1.12, 1.18, zz) * smoothstep(1.43, 1.36, zz)
    rib = 0.5 + 0.5 * np.sin(2 * math.pi * (zz + 0.32 * ax) / 0.037)
    deep = torso * smoothstep(0.018, 0.04, ax) * (1.0 if GATHERER else 0.7)
    col *= (1 - 0.5 * deep * (1 - rib) ** 1.5)[:, None]
    height += deep * rib * 2.4
    knob = (n[:, 1] > 0.3) * np.exp(-(x / 0.014) ** 2) * smoothstep(1.0, 1.05, zz) * smoothstep(1.52, 1.46, zz) * (0.5 + 0.5 * np.sin(2 * math.pi * zz / 0.034))
    col = mix(col, (0.62, 0.56, 0.46), knob * 0.35)
    height += knob * 3

    # Ansigtet.
    face = y < mouth.y + 0.06
    sock = np.zeros(len(p), np.float32)
    for c in centers.values():
        sock = np.maximum(sock, np.exp(-((((x - c.x) / 0.022) ** 2 + ((z - c.z) / (0.021 if CALLED else 0.017)) ** 2) ** 1.4)) * face)
    gape = np.exp(-(((x - mouth.x) / 0.0185) ** 2 + ((z - mouth.z + (0.034 if CALLED else 0.006)) / (0.041 if CALLED else 0.015)) ** 2) ** 2) * face
    if CALLED:
        col = mix(col, (0.05, 0.038, 0.028), sock * 0.95)
        col = mix(col, (0.03, 0.02, 0.015), gape)
        cr = crack_lines(p, 40, 50.0, 0.02) * smoothstep(0.4, 0.6, noise3(p, 6, 2, 71.0))
        col = mix(col, (0.12, 0.095, 0.07), cr * 0.5 * (1 - skin))
        height -= cr * 3 * (1 - skin)
    elif GATHERER:
        # Huden er groet hen over øjne og mund: kun skygger, årer og et arret sammenvokset bånd er tilbage.
        col = mix(col, (0.30, 0.19, 0.18), sock * 0.6)
        seam = np.exp(-((z - mouth.z - 0.004 * np.sin(x * 260)) / 0.0035) ** 2) * smoothstep(0.034, 0.024, ax) * face
        col = mix(col, (0.42, 0.20, 0.17), seam * 0.8)
        height -= seam * 4
    ridge = 1 - np.abs(2 * noise3(p + 0.02 * np.stack([noise3(p, 22, 2, o) - 0.5 for o in (1.0, 2.0, 3.0)], -1), 30, 2, 31.0) - 1)
    vein = smoothstep(0.95, 0.995, ridge) * (0.15 if CALLED else 0.6 if GATHERER else 0.35) * smoothstep(0.35, 0.6, noise3(p, 12, 2, 44.0))
    col = mix(col, (0.22, 0.17, 0.24), vein)
    dirty = np.maximum(smoothstep(0.58, 0.8, ax + 0.08 * (blot - 0.5)), smoothstep(0.3, 0.0, z + 0.1 * (blot - 0.5)))
    col = mix(col, (0.14, 0.055, 0.04) if GATHERER else (0.11, 0.085, 0.065), dirty * np.where(ax > 0.5, 0.75, 0.6))

    color = np.full((ATLAS, ATLAS, 3), 0.25, np.float32)
    hgt = np.zeros((ATLAS, ATLAS), np.float32)
    color[ys, xs], hgt[ys, xs] = np.clip(col, 0, 1), height
    base = np.zeros((ATLAS, ATLAS, 2), np.float32)
    base[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * (0.9 * on_body * smoothstep(1.5, 1.4, z))[:, None]
    hx, hy, w, h = H_CLAW
    nn = noise2(h, w, 7, 5, 4, 60.0)
    color[hy:hy + h, hx:hx + w] = mix((0.23, 0.185, 0.14), (0.40, 0.34, 0.265), nn) if CALLED else mix((0.09, 0.07, 0.055), (0.25, 0.2, 0.14), nn)
    hgt[hy:hy + h, hx:hx + w] = nn * 5
    return new_image(f"T_{TAG}_Hud", color), new_image(f"T_{TAG}_Hud_N", normal_map(hgt, 0.5, base), noncolor=True)


def paint_cloth(ob_head, mouth, centers):
    rng = np.random.default_rng(SEED)
    color, alpha = np.full((ATLAS, ATLAS, 3), 0.1, np.float32), np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    tint = {"corpse_nameless": (0.52, 0.485, 0.41), "corpse_gatherer": (0.34, 0.26, 0.19), "corpse_called": (0.29, 0.25, 0.20)}[MODEL]

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, a, hgt

    def cloth(region, offset, fx, fy):
        _, _, w, h = region
        c, hgt, stain = weave(h, w, rng, offset, fx, fy)
        lum = c @ np.array((0.35, 0.5, 0.15), np.float32)
        c = np.asarray(tint, np.float32) * np.clip(lum / max(float(np.percentile(lum, 60)), 1e-3), 0.35, 1.5)[..., None]
        c = mix(c, (0.20, 0.155, 0.10), smoothstep(0.5, 0.75, stain) * 0.55)
        c = mix(c, (0.15, 0.17, 0.10), smoothstep(0.6, 0.78, noise2(h, w, fy * 1.7, fx * 1.7, 3, offset + 41)) * 0.45)
        return c, hgt, np.linspace(0, 1, h)[:, None] + np.zeros((1, w)), np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))

    for k in range(STRIPS):
        reg = column(K_STRIP, k, STRIPS)
        c, hgt, t, s = cloth(reg, 100 + 11 * k, 1.2, 6)
        _, _, w, h = reg
        a = (t < fray(h, w, rng, 0.3, 103 + 11 * k)[None, :]).astype(np.float32)
        a *= np.minimum(s, 1 - s) > 0.25 * smoothstep(0.2, 1.0, t) * noise2(h, w, 14, 2, 3, 105 + 11 * k)
        a *= noise2(h, w, 15, 3, 3, 107 + 11 * k) + 0.12 * t < 0.8
        put(reg, mix(c, (0.10, 0.08, 0.06), smoothstep(0.5, 1.0, t) * 0.7), attached(a, 2), hgt)
    c, hgt, t, s = cloth(K_BAND, 300, 24, 2)
    _, _, w, h = K_BAND
    edge = np.minimum(t, 1 - t)
    c = mix(c * 1.3, (0.13, 0.105, 0.08), smoothstep(0.16, 0.0, edge) * 0.5)
    put(K_BAND, c, (edge > 0.1 * noise2(h, w, 2, 70, 3, 310)).astype(np.float32), hgt + smoothstep(0.0, 0.2, edge) * 4)
    c, hgt, t, s = cloth(K_SHELL, 400, 15, 7)
    put(K_SHELL, c, 1.0, hgt)
    c, hgt, t, s = cloth(K_HEAD, 440, 12, 6)
    if NAMELESS:
        # Pletter, hvor øjnene og munden har været; malet fra pladsen på hovedet.
        geo, hit, _ = raster(ob_head, np.array([tuple(ob_head.matrix_world @ v.co) for v in ob_head.data.vertices], np.float32))
        x0, y0, w, h = K_HEAD
        pos = geo[y0:y0 + h, x0:x0 + w]
        px, py, pz = pos[..., 0], pos[..., 1], pos[..., 2]
        face = py < mouth.y + 0.06
        nn = noise2(h, w, 9, 14, 3, 460)
        for cc in centers.values():
            c = mix(c, (0.16, 0.10, 0.075), np.exp(-(((px - cc.x) / 0.023) ** 2 + ((pz - cc.z + 0.004) / 0.02) ** 2) ** 1.3) * face * 0.75)
            run = np.exp(-((px - cc.x) / 0.011) ** 2) * smoothstep(cc.z, cc.z - 0.02, pz) * smoothstep(cc.z - 0.09, cc.z - 0.03, pz)
            c = mix(c, (0.20, 0.125, 0.09), run * face * smoothstep(0.35, 0.6, nn) * 0.7)
        c = mix(c, (0.075, 0.045, 0.035), np.exp(-(((px - mouth.x) / 0.022) ** 2 + ((pz - mouth.z + 0.008) / 0.023) ** 2) ** 1.6) * face * 0.9)
    put(K_HEAD, c, 1.0, hgt)
    _, _, w, h = K_SKULL
    col, hgt, _ = paint_skull(w, h, 1)
    put(K_SKULL, col, 1.0, hgt)
    _, _, w, h = K_BONE
    nn, streak = noise2(h, w, 9, 3, 4, 500), noise2(h, w, 4, 30, 2, 505)
    c = mix(OLD, PALE, smoothstep(0.25, 0.75, 0.6 * nn + 0.4 * streak))
    put(K_BONE, mix(c, DIRT, smoothstep(0.55, 0.75, nn) * 0.7), 1.0, nn * 3 + streak * 2)
    # Fletværk: vidjer over og under i skifte.
    _, _, w, h = K_BASKET
    ys, xs = np.mgrid[0:h, 0:w]
    row, col_ = ys // 12, xs // 20
    bulge = np.sin(np.pi * ((xs + (row % 2) * 20) % 40) / 40) * np.sin(np.pi * (ys % 12) / 12)
    post = np.exp(-(((xs % 20) - 10) / 3.5) ** 2) * ((row + col_) % 2)
    tone = noise2(h, w, 30, 4, 3, 520)
    c = mix((0.13, 0.09, 0.055), (0.42, 0.31, 0.19), np.clip(bulge * 0.8 + 0.25 * tone, 0, 1))
    c = mix(c, (0.30, 0.22, 0.14), post * 0.6)
    c = mix(c, (0.12, 0.13, 0.08), smoothstep(0.6, 0.75, noise2(h, w, 4, 4, 3, 530)) * 0.5)
    put(K_BASKET, c, (noise2(h, w, 9, 8, 3, 540) < 0.79).astype(np.float32), bulge * 7 + post * 3)
    _, _, w, h = K_ROPE
    ys, xs = np.mgrid[0:h, 0:w]
    strand = 0.5 + 0.5 * np.sin(2 * math.pi * (ys / 24 + xs / w * 2))
    put(K_ROPE, mix((0.12, 0.09, 0.06), (0.42, 0.34, 0.23), strand * 0.85) * (0.75 + 0.5 * rng.random((h, w, 1))), 1.0, strand * 6)
    _, _, w, h = K_ROOT
    bark = noise2(h, w, 7, 9, 4, 560)
    put(K_ROOT, mix((0.085, 0.06, 0.04), (0.30, 0.225, 0.15), bark), 1.0, bark * 7)
    return new_image(f"T_{TAG}_Stof", color, alpha), new_image(f"T_{TAG}_Stof_N", normal_map(height, 0.5), noncolor=True)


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

    cloth, skin = flat_material("Stof", (0.3, 0.3, 0.3)), flat_material("Hud", (0.5, 0.5, 0.45))
    near = NearWeights(body)
    back = limb_tree(body, "spine", "clavicle", "neck", "pelvis")     # før hovedet og halsen skæres fra
    face, mouth = head(body, centers, cloth if NAMELESS else skin, K_HEAD if NAMELESS else None)
    cloths, skins = [], [body]
    (cloths if NAMELESS else skins).append(face)
    if NAMELESS:
        cloths += [bandages(body, near, cloth), sheet_shell(body, cloth), neck_rope(face, cloth), strips(body, near, cloth, 11, 1.02, 0.3, 0.62, 0.03)]
    elif GATHERER:
        cloths += [basket(back, cloth), strips(body, near, cloth, 9, 1.0, 0.45, 0.7, 0.014)]
        skins.append(claws(skin, body, warp, H_CLAW, 0.06, 0.045))
    else:
        cloths += [roots(body, near, cloth), strips(body, near, cloth, 6, 1.0, 0.55, 0.8, 0.012, 0.9)]
        skins.append(clay(body, near, skin))
    decimate(body, 0.42 if CALLED else 0.5)
    hud = painted_material(f"{TAG}_Hud", *paint_skin(body, [] if NAMELESS else [face], centers, mouth, images), rough=0.75 if CALLED else 0.6)
    stof = painted_material(f"{TAG}_Stof", *paint_cloth(face, mouth, centers), rough=0.95, clip=True)
    for obs, mat in ((skins, hud), (cloths, stof)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)
    shade([*skins, *cloths], reach=0.12, floor=0.42)
    multiply_shade(hud)
    multiply_shade(stof)
    finish(views=sheet_cycles)


main()

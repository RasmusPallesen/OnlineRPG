"""Bygger Fangevogteren (elite-bossen i Torturkammeret) ud fra grundfilens Superhero-krop.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_jailer.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/jailer.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--" (se monster_kit.py): --fase 1, --render F, --pose skridt|slag, --no-save og
    --udstyr       vis hjelmen og kløveren fra spillet på billederne (gemmes ikke)

En stor, bred bøddel: tyk mave og nakke, læderhætte med øjenhuller, blodigt forklæde, jernskulder på venstre side,
kæde om livet og om venstre underarm med en kødkrog i enden (kædetrækket) og nøgleringen i bæltet. Skelettet og
kroppens vægte røres ikke.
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
from mathutils.kdtree import KDTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monster_kit import *  # noqa: E402,F403

SEED = 1

# Teksturfelter (x, y, bredde, højde) i de tre atlas på 1024 px.
H_BODY, H_EYES = (0, 0, 864, 864), (880, 0, 128, 128)
T_HOOD, T_APRON = (0, 0, 512, 512), (512, 0, 512, 704)
T_BOOT, T_BELT, T_STRAP = (0, 512, 512, 256), (0, 768, 512, 80), (0, 856, 512, 64)
J_PLATE, J_CHAIN = (0, 0, 1024, 512), (0, 512, 512, 256)
J_BRASS, J_BLACK = (512, 512, 512, 256), (512, 768, 512, 256)


def polar_uvs(n, m, region):
    """UV til en ring af n x m punkter; spejlet, så den ikke får en søm."""
    return [region_uv(region, abs(2 * i / n - 1), abs(2 * j / m - 1)) for i in range(n) for j in range(m)]


def push(ob, surf, dist, where=lambda p: True):
    """Skubber punkter ud, så de ligger mindst `dist` uden på kroppen."""
    inv = ob.matrix_world.inverted()
    for v in ob.data.vertices:
        p = ob.matrix_world @ v.co
        if where(p):
            loc, n, _, _ = surf.tree.find_nearest(p)
            if loc and (p - loc).dot(n) < dist:
                v.co = inv @ (p + n * (dist - (p - loc).dot(n)))
    ob.data.update()


def drop_covered(body, covers, reach=0.07, rim=0.025):
    """Fjerner hud, der ligger helt under tøj og jern, så den ikke stikker igennem i bevægelse."""
    gone = set()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(body.matrix_world)
    bm.normal_update()
    for ob in covers:
        c = bmesh.new()
        c.from_mesh(ob.data)
        c.transform(ob.matrix_world)
        tree = BVHTree.FromBMesh(c)
        edge = KDTree(len(c.verts))
        for v in c.verts:
            if v.is_boundary:
                edge.insert(v.co, v.index)
        edge.balance()
        hidden = set()
        for v in bm.verts:
            hit = tree.ray_cast(v.co - v.normal * 0.02, v.normal, reach)
            d = edge.find(hit[0])[2] if hit[0] else None
            if hit[0] and (d is None or d > rim):
                hidden.add(v)
        gone |= {f for f in bm.faces if all(v in hidden and v.co.z < 1.56 for v in f.verts)}
        c.free()
    log(f"skjult hud fjernet: {len(gone)} flader")
    bm.transform(body.matrix_world.inverted())
    bmesh.ops.delete(bm, geom=list(gone), context="FACES")
    bm.to_mesh(body.data)
    bm.free()

# --- Kroppen: bred, tung og foroverbøjet ------------------------------------------

THICK = {
    "pelvis": (1.28, 1.3), "spine_01": (1.42, 1.5), "spine_02": (1.4, 1.45), "spine_03": (1.3, 1.35),
    "neck_01": (1.5, 1.4), "clavicle": (1.35, 1.35), "upperarm": (1.5, 1.5), "lowerarm": (1.5, 1.5),
    "hand": (1.3, 1.3), "thumb": (1.3, 1.3), "index": (1.3, 1.3), "middle": (1.3, 1.3), "ring": (1.3, 1.3),
    "pinky": (1.3, 1.3), "thigh": (1.3, 1.3), "calf": (1.32, 1.32), "foot": (1.25, 1.25), "ball": (1.25, 1.2),
}
# Hovedet må kun flyttes lidt: hjelmen fra spillet sidder på knoglen.
LEAN, DROP, BELLY = 0.03, 0.0, 0.10


def thick(p, bone):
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
    if bone.startswith(("foot", "ball")):
        # Støvlerne bliver bredere og højere, men sålen bliver på gulvet.
        return Vector((axis.x + r.x * k[0], p.y - 0.02 * smooth01(0.0, -0.15, p.y), p.z * (1.15 if p.z > 0 else 1)))
    u = d.normalized()
    along = u * r.dot(u)
    return axis + along + (r - along) * k[0]


def warp(p, ws):
    """Et punkt på grundkroppen med vægtene ws -> samme punkt på Fangevogteren."""
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        q += thick(p, bone) * (w / total)
    torso = sum(w for b, w in ws.items() if b.startswith(("pelvis", "spine"))) / total
    # Maven hænger frem og lidt ned; brystet er fladt over den.
    front = smooth01(0.02, -0.08, p.y)
    q.y -= BELLY * bump(p.z, 1.12, 0.13) * front * torso * smooth01(0.28, 0.06, abs(p.x))
    q.x *= 1 + 0.12 * bump(p.z, 1.1, 0.12) * torso
    lean = smooth01(1.0, 1.7, p.z)
    hump = bump(p.z, 1.47, 0.09) * smooth01(-0.02, 0.08, p.y) * smooth01(0.28, 0.1, abs(p.x))
    return q + Vector((0, -LEAN * lean + 0.045 * hump, -DROP * lean + 0.03 * hump))


def shape_body(body, eyes):
    for ob, ws in ((body, weights_of(body)), (eyes, [{"Head": 1.0}] * len(eyes.data.vertices))):
        mw, inv = ob.matrix_world, ob.matrix_world.inverted()
        for v, w in zip(ob.data.vertices, ws):
            v.co = inv @ warp(mw @ v.co, w)
        ob.data.update()
    relax(body, lambda p: smooth01(0.85, 0.95, p.z) * smooth01(1.6, 1.5, p.z) * smooth01(0.4, 0.3, abs(p.x)), 4)


def hull2(points):
    """Konveks omkreds af punkter i planen."""
    pts = sorted(set(points))

    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) <= (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]):
                out.pop()
            out.append(p)
        return out[:-1]
    return half(pts) + half(pts[::-1])


def reach2(hull, c, d):
    """Afstanden fra c ud til omkredsen i retningen d."""
    best = 0.03
    for (ax, ay), (bx, by) in zip(hull, hull[1:] + hull[:1]):
        ex, ey = bx - ax, by - ay
        den = d[0] * ey - d[1] * ex
        if abs(den) > 1e-9:
            t = ((ax - c[0]) * ey - (ay - c[1]) * ex) / den
            u = ((ax - c[0]) * d[1] - (ay - c[1]) * d[0]) / den
            if t > 0 and -0.01 <= u <= 1.01:
                best = max(best, t)
    return best


def boots(mat, body, near):
    """Støvler som vandrette ringe uden om foden (uden tæer) med tyk sål og ombukket krave; foden fjernes."""
    b = Builder()
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    n = 18
    # (højde, hvor meget uden på foden)
    levels = [(0.0, 0.016), (0.026, 0.018), (0.03, 0.009), (0.05, 0.009), (0.075, 0.009), (0.1, 0.01), (0.125, 0.011),
              (0.16, 0.012), (0.2, 0.013), (0.25, 0.013), (0.3, 0.014), (0.345, 0.015), (0.35, 0.027), (0.4, 0.03), (0.405, 0.012)]
    for sx in (-1, 1):
        mine = [p for p in pts if p.x * sx > 0 and p.z < 0.46 and abs(p.x) < 0.4]
        rows = []
        for z, out in levels:
            lo, hi = (-0.01, 0.045) if z < 0.03 else (z - 0.012, z + 0.035)
            slab = [(p.x, p.y) for p in mine if lo <= p.z <= hi]
            hull = hull2(slab)
            c = ((min(p[0] for p in slab) + max(p[0] for p in slab)) / 2, (min(p[1] for p in slab) + max(p[1] for p in slab)) / 2)
            row = []
            for k in range(n + 1):
                a = 2 * math.pi * (k % n) / n
                d = (math.sin(a), math.cos(a))
                t = reach2(hull, c, d) + out
                row.append(Vector((c[0] + d[0] * t, c[1] + d[1] * t, z)))
            rows.append(row)
        rows.insert(0, [Vector((sum(p.x for p in rows[0][:n]) / n, sum(p.y for p in rows[0][:n]) / n, 0.0))] * (n + 1))
        v, f = grid(rows)
        b.add(v, f, near, [region_uv(T_BOOT, abs(2 * c / n - 1), p.z / 0.41) for row in rows for c, p in enumerate(row)])
    bm = bmesh.new()
    bm.from_mesh(body.data)
    gone = [f for f in bm.faces if all((body.matrix_world @ v.co).z < 0.375 and abs((body.matrix_world @ v.co).x) < 0.4 for v in f.verts)]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(body.data)
    bm.free()
    return b.build("Stoevler", mat, close=True)


def drop_head(body, eyes):
    """Hovedet er skjult under hætten; kun et stykke omkring øjnene bliver."""
    centers = eye_centers(eyes).values()
    ws = weights_of(body)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    gone = [f for f in bm.faces if all(ws[v.index].get("Head", 0) > 0.6 for v in f.verts)
            and min((body.matrix_world @ f.calc_center_median() - c).length for c in centers) > 0.046]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(body.data)
    bm.free()


# --- Former -----------------------------------------------------------------------

def ring_path(center_of, n):
    return [center_of(i / n) for i in range(n + 1)]


def torus(center, axis, big, small, n=12, m=5, stretch=1.0, up=None):
    """Ring om `axis`; stretch gør den aflang langs `up` (kædeled)."""
    axis = axis.normalized()
    u = (up - axis * up.dot(axis)).normalized() if up else frame(axis)[0]
    w = axis.cross(u)
    verts, faces = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = u * math.cos(a) * stretch + w * math.sin(a)
        for j in range(m):
            b = 2 * math.pi * j / m
            verts.append(center + d * big + (u * math.cos(a) + w * math.sin(a)) * small * math.cos(b) + axis * small * math.sin(b))
    for i in range(n):
        for j in range(m):
            faces.append((i * m + j, (i + 1) % n * m + j, (i + 1) % n * m + (j + 1) % m, i * m + (j + 1) % m))
    return verts, faces


def chain(b, path, normals, weights, big=0.02, small=0.0065):
    """Kædeled langs en tæt punktrække; hvert andet led står på kant. weights(punkt) gælder for hele leddet."""
    pitch, dist, k = big * 2.35, 0.0, 0
    for i in range(1, len(path)):
        step = (path[i] - path[i - 1]).length
        while dist <= step:
            p = path[i - 1].lerp(path[i], dist / max(step, 1e-6))
            d = (path[i] - path[i - 1]).normalized()
            n = normals[i - 1].normalized()
            axis = n if k % 2 else d.cross(n)
            v, f = torus(p, axis, big * 0.8, small, n=6, m=3, stretch=1.65, up=d)
            b.add(v, f, weights(p), polar_uvs(6, 3, J_CHAIN))
            dist += pitch
            k += 1
        dist -= step
    return k


def lathe(rings):
    """Lukkede ringe af punkter med samme antal punkter (sidste punkt = første)."""
    return grid(rings)


# --- Hætte, forklæde og jern ------------------------------------------------------

def hood(mat, near, surf, head):
    """Bøddelhætte af læder: stram og rund om hovedet og slået ud over skuldrene."""
    b = Builder()
    cols = 28
    rows = []
    top = head.z + 0.128
    for t in (0.0, 0.03, 0.12, 0.26, 0.42, 0.58, 0.74, 0.88, 1.0):
        z = top - (top - (head.z - 0.115)) * t
        row = []
        for c in range(cols + 1):
            a = 2 * math.pi * c / cols
            if t == 0:
                row.append(Vector((0, head.y + 0.02, top)))
                continue
            r = surf.radius(a, min(z, top - 0.05), head.y, 0.08) + 0.018
            r = min(r, 0.112 + 0.022 * max(0.0, math.cos(a))) * {0.03: 0.5, 0.12: 0.86}.get(t, 1.0)
            # Under hagen falder stoffet lige ned i stedet for at følge halsen ind.
            r = max(r, 0.088 if t > 0.5 else 0.0)
            row.append(Vector((math.sin(a) * r, head.y - math.cos(a) * r, z)))
        rows.append(row)
    for k, t in enumerate((0.16, 0.33, 0.5, 0.67, 0.84, 1.0)):
        row = []
        for c in range(cols + 1):
            a = 2 * math.pi * c / cols
            back = 0.5 - 0.5 * math.cos(a)
            rx, ry = 0.10 + 0.14 * t, 0.095 + (0.06 + 0.07 * back) * t
            x, y = math.sin(a) * rx, head.y + 0.05 * back * t - math.cos(a) * ry
            z = surf.top(x, y, head.z - 0.075)
            z = max(z if z is not None else 0, 1.36) + 0.026 + 0.006 * math.sin(a * 6 + k) - (0.02 * abs(math.sin(c * 2.3)) if t == 1 else 0)
            row.append(Vector((x, y - 0.012 * (1 - back), min(z, head.z - 0.118 - 0.006 * k + 0.12 * back))))
        row[-1] = row[0].copy()
        rows.append(row)
    v, f = lathe(rows)

    def w(p):
        if p.z > head.z - 0.1:
            return HEAD
        t = smooth01(head.z - 0.1, head.z - 0.19, p.z)
        out = {k: x * t for k, x in near(p).items()}
        out["Head"] = out.get("Head", 0) + 1 - t
        return out
    b.add(v, f, w, grid_uvs(rows, T_HOOD))
    # Mørk væg midt i hætten, så man ikke ser ud gennem det andet øjenhul fra siden (UV i støvlens sorte sål).
    wall = [Vector((0, head.y + y, head.z + z)) for y, z in ((-0.12, -0.07), (0.05, -0.07), (0.05, 0.015), (-0.12, 0.015))]
    b.add(wall, [(0, 1, 2, 3)], HEAD, [region_uv(T_BOOT, *c) for c in ((0.4, 0.02), (0.6, 0.02), (0.6, 0.05), (0.4, 0.05))])
    ob = b.build("Haette", mat, close=True)
    relax(ob, lambda p: 0.7, 2)
    for _ in range(2):
        push(ob, surf, 0.028, lambda p: p.z < head.z - 0.1)
        relax(ob, lambda p: 0.9 * smooth01(head.z - 0.06, head.z - 0.12, p.z), 3)
    push(ob, surf, 0.024, lambda p: p.z < head.z - 0.1)
    return ob


WAIST_Y = 0.0


def apron(mat, strap_mat, near, surf):
    """Tungt læderforklæde fra brystet til under knæene, med seler over skuldrene."""
    b = Builder()
    rows, cols = 18, 14
    legs = leg_weights(0.98, 0.1)
    pts = []
    hem = [0.36 + 0.015 * math.sin(c * 1.1) for c in range(cols + 1)]
    top = 1.40
    for r in range(rows + 1):
        t = r / rows
        row = []
        for c in range(cols + 1):
            s = -1 + 2 * c / cols
            z = top + (hem[c] - top) * t
            # Smal foroven, bredest over maven og hofterne.
            half = 0.5 + 0.62 * smooth01(1.34, 1.1, z)
            a = s * half
            rad = surf.radius(a, max(z, 1.0), WAIST_Y, 0.2) + 0.018
            hang = smooth01(1.05, 0.6, z)
            rad += 0.015 * hang * (1 + math.sin(s * 8)) - 0.05 * hang * smooth01(0.9, 0.4, z)
            rad = max(rad, 0.215 * hang)
            row.append(Vector((math.sin(a) * rad, WAIST_Y - math.cos(a) * rad, z)))
        pts.append(row)
    v, f = grid(pts)

    def w(p):
        t = smooth01(1.06, 0.94, p.z)
        out = {k: x * (1 - t) for k, x in near(p).items()}
        for k, x in legs(p).items():
            out[k] = out.get(k, 0) + x * t
        return out
    b.add(v, f, w, grid_uvs(pts, T_APRON))
    ob = b.build("Forklaede", mat, recalc=False)
    push(ob, surf, 0.014, lambda p: p.z > 0.95)
    b = Builder()
    for sx in (-1, 1):
        rows = []
        for i in range(25):
            t = i / 24
            # Fra forklædets hjørne op over skulderen og ned til livet bagpå (krydset).
            x = sx * (0.13 + 0.02 * math.sin(math.pi * t)) * (1 - 1.5 * smooth01(0.55, 1.0, t))
            row = []
            if t < 0.3:
                z = top - 0.02 + (1.5 - top) * t / 0.3
                for e in (-0.02, 0.0, 0.02):
                    hit = surf.tree.ray_cast(Vector((x + e, -1, z)), Vector((0, 1, 0)))
                    row.append(Vector((x + e, (hit[0].y if hit[0] else -0.1) - 0.024, z)))
            elif t < 0.5:
                y = -0.12 + 0.26 * (t - 0.3) / 0.2
                for e in (-0.02, 0.0, 0.02):
                    z = surf.top(x + e, y, 1.62)
                    row.append(Vector((x + e, y, (z or 1.5) + 0.024)))
            else:
                z = 1.47 - 0.43 * (t - 0.5) / 0.5
                for e in (-0.02, 0.0, 0.02):
                    hit = surf.tree.ray_cast(Vector((x + e, 1, z)), Vector((0, -1, 0)))
                    row.append(Vector((x + e, (hit[0].y if hit[0] else 0.15) + 0.022, z)))
            rows.append(row)
        v, f = grid(rows)
        b.add(v, f, near, grid_uvs(rows, T_STRAP, swap=True))
    straps = b.build("Seler", strap_mat, recalc=False)
    push(straps, surf, 0.011)
    return ob, straps


def belt(mat, surf):
    """Bredt læderbælte under maven."""
    b = Builder()
    n = 28
    rows = []
    for z, out in ((0.945, 0.012), (0.95, 0.03), (1.01, 0.034), (1.015, 0.016)):
        rows.append([Vector((math.sin(a) * r, WAIST_Y - math.cos(a) * r, z - 0.03 * max(0, math.cos(a)))) for a, r in
                     ((2 * math.pi * k / n, surf.radius(2 * math.pi * k / n, 0.99, WAIST_Y, 0.22) + out + 0.02 * max(0, math.cos(2 * math.pi * k / n))) for k in range(n + 1))])
    v, f = grid(rows)
    b.add(v, f, {"pelvis": 0.8, "spine_01": 0.2}, [region_uv(T_BELT, abs(2 * c / n - 1), k / 3) for k in range(4) for c in range(n + 1)])
    return b.build("Baelte", mat, close=True)


def limb_radius(body, bone, t, ws):
    """Den formede lems tykkelse om knoglen ved t (0-1)."""
    h, e = [warp(p, {bone: 1.0}) for p in bone_world(bone)]
    d = (e - h)
    out = [0.04]
    for v, w in zip(body.data.vertices, ws):
        if w.get(bone, 0) > 0.6:
            p = body.matrix_world @ v.co - h
            s = p.dot(d) / d.length_squared
            if abs(s - t) < 0.08:
                out.append((p - d * s).length)
    return h + d * t, d.normalized(), float(np.percentile(out, 97))


def iron(mat, body, ws):
    """Jernskulder i tre plader med pigge på venstre side, og jernmanchet på højre underarm."""
    b = Builder()
    joint = warp(bone_world("upperarm_l")[0], {"upperarm_l": 1.0})
    arm_d = (bone_world("upperarm_l")[1] - bone_world("upperarm_l")[0]).normalized()
    up = Vector((0.72, 0, 0.69))
    side = Vector((0, 1, 0))
    out = side.cross(up).normalized()      # langs armen ud og ned
    out = out if out.dot(arm_d) > 0 else -out
    for k in range(3):
        rows = []
        rad = 0.142 - 0.006 * k
        for i in range(4):
            lat = (-1.05, -0.12, 0.3)[k] + (1.0, 0.5, 0.5)[k] * i / 3
            row = []
            for c in range(11):
                a = math.radians(-100 + 200 * c / 10)
                flare = 1.0 + 0.07 * (i == 3)
                r = max(rad * math.cos(lat), 0.1 if lat > 0 else 0.0) * flare
                row.append(joint + out * math.sin(lat) * 0.17 + (up * math.cos(a) + side * math.sin(a)) * r - up * 0.012)
            rows.append(row)
        v, f = grid(rows)
        b.add(v, f, {"upperarm_l": 0.25 + 0.3 * k, "clavicle_l": 0.75 - 0.3 * k}, grid_uvs(rows, column(J_PLATE, k, 4), swap=True))
        if k < 2:
            for a in (-40, 0, 40):
                d = up * math.cos(math.radians(a)) + side * math.sin(math.radians(a))
                p = joint + out * math.sin(-0.25 + 0.4 * k) * 0.17 + d * (rad - 0.02)
                v, f = spike([p, p + d * 0.035, p + d * 0.085], [0.017, 0.012], sides=6)
                b.add(v, f, {"upperarm_l": 0.25 + 0.3 * k, "clavicle_l": 0.75 - 0.3 * k}, spike_uvs([0.017, 0.012], 6, J_CHAIN))
    rows = []
    for t, extra in ((0.18, 0.004), (0.2, 0.016), (0.55, 0.013), (0.9, 0.013), (0.97, 0.022), (0.98, 0.006)):
        c, d, r = limb_radius(body, "lowerarm_r", t, ws)
        u, w = frame(d)
        rows.append([c + (u * math.cos(2 * math.pi * k / 14) + w * math.sin(2 * math.pi * k / 14)) * (r + extra) for k in range(15)])
    v, f = grid(rows)
    b.add(v, f, {"lowerarm_r": 1.0}, [region_uv(column(J_PLATE, 3, 4), k / 5, abs(2 * c / 14 - 1)) for k in range(6) for c in range(15)])
    return b.build("Jern", mat)


def chains(mat, body, surf, ws):
    """Kæde to gange om livet og tre gange om venstre underarm, med en kødkrog i den frie ende."""
    b = Builder()
    path, normals = [], []
    n = 200
    for i in range(n + 1):
        a = 4 * math.pi * i / n + 0.6
        z = 1.075 + 0.045 * math.sin(a * 0.5 + 0.4) - 0.04 * max(0, math.cos(a))
        r = surf.radius(a, z, WAIST_Y, 0.22) + 0.024
        d = Vector((math.sin(a), -math.cos(a), 0))
        path.append(Vector((0, WAIST_Y, z)) + d * r)
        normals.append(d)
    count = chain(b, path, normals, lambda p: {"spine_01": 0.65, "pelvis": 0.35}, 0.029, 0.0095)
    path, normals = [], []
    for i in range(n + 1):
        t = i / n
        c, d, r = limb_radius(body, "lowerarm_l", 0.25 + 0.65 * t, ws) if i % 10 == 0 else (None, d, r)
        h, e = [warp(p, {"lowerarm_l": 1.0}) for p in bone_world("lowerarm_l")]
        u, w = frame(d)
        a = 2 * math.pi * 3 * t
        o = u * math.cos(a) + w * math.sin(a)
        path.append(h.lerp(e, 0.25 + 0.65 * t) + o * (r + 0.01))
        normals.append(o)
    count += chain(b, path, normals, lambda p: {"lowerarm_l": 1.0}, 0.025, 0.0085)
    start_p = path[-1]
    path = [start_p + Vector((0.004 * math.sin(i), 0, -0.02 * i)) for i in range(13)]
    count += chain(b, path, [Vector((0, 1, 0))] * 13, lambda p: {"lowerarm_l": 1.0}, 0.025, 0.0085)
    # Kødkrogen: et J, der ender i en spids.
    p = path[-1]
    hook = [p + Vector((0, 0, 0.0)), p + Vector((0, 0, -0.05))]
    for k in range(1, 8):
        a = math.pi * 1.25 * k / 7
        hook.append(p + Vector((0.035 - 0.035 * math.cos(a), 0, -0.05 - 0.04 * math.sin(a))))
    hook.append(hook[-1] + Vector((-0.004, 0, 0.03)))
    v, f = spike(hook, [0.008, 0.009, 0.01, 0.01, 0.01, 0.0095, 0.009, 0.008, 0.006], sides=6)
    b.add(v, f, {"lowerarm_l": 1.0}, spike_uvs([0] * 9, 6, J_CHAIN))
    log(f"{count} kædeled")
    return b.build("Kaede", mat)


def keyring(mat, surf):
    """Den store nøglering ved højre hofte med fem nøgler; én er sort (jerndøren)."""
    b = Builder()
    ws = {"pelvis": 1.0}
    a = -1.0
    d = Vector((math.sin(a), -math.cos(a), 0))
    c = Vector((0, WAIST_Y, 0.885)) + d * (surf.radius(a, 0.95, WAIST_Y, 0.22) + 0.06)
    v, f = torus(c, d, 0.062, 0.006, n=16, m=5)
    b.add(v, f, ws, polar_uvs(16, 5, J_CHAIN))
    t = Vector((d.y, -d.x, 0))
    for k, ang in enumerate((-0.9, -0.45, 0.0, 0.4, 0.85)):
        p = c + t * math.sin(ang) * 0.062 + Vector((0, 0, -math.cos(ang) * 0.062)) + d * 0.006 * (k % 2)
        down = (Vector((0, 0, -1)) + t * ang * 0.3).normalized()
        # Den fjerde nøgle er sort: den passer til jerndøren i Pinegangen.
        region = J_BLACK if k == 3 else J_BRASS
        v, f = torus(p + down * 0.012, d, 0.013, 0.004, n=8, m=4)
        b.add(v, f, ws, polar_uvs(8, 4, region))
        length = 0.1 + 0.02 * (k % 3)
        u = down.cross(d).normalized()
        q = p + down * 0.024
        for p0, p1, half in ((q, q + down * length, 0.005), (q + down * (length - 0.03), q + down * (length - 0.006), None)):
            wide = u * (0.005 if half else 0.028)
            off = -u * 0.005 if half else Vector()
            corners = [p0 + off, p0 + off + (u * 0.01 if half else wide), p1 + off + (u * 0.01 if half else wide), p1 + off]
            v = [q0 + d * s for s in (-0.004, 0.004) for q0 in corners]
            b.add(v, [(0, 1, 2, 3), (7, 6, 5, 4), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], ws, [region_uv(region, *c) for c in ((0.1, 0.1), (0.4, 0.1), (0.4, 0.9), (0.1, 0.9)) * 2])
    return b.build("Noegler", mat, smooth=False)


def show_gear():
    """Henter hjelmen og kløveren ind på billederne, sat som realisticGrip i CharacterView.ts."""
    items = os.path.join(MONSTERS, "..", "items")
    for name, bone in (("skeleton_warrior_helmet", "Head"), (arg("--vaaben", ""), "hand_r")):
        path = os.path.join(items, name + ".glb")
        if not name or not os.path.exists(path):
            log(f"fandt ikke {name!r}")
            continue
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = [o for o in bpy.data.objects if o not in before]
        pb = arm().pose.bones[bone]
        if bone == "Head":
            place = Matrix.Translation((arm().matrix_world @ pb.matrix).to_translation())
        else:
            # Knoglens akser i Blender: X, Y langs knoglen, Z.
            axes = Matrix(((0, 0, 1), (1, 0, 0), (0, 1, 0))).to_4x4()
            place = arm().matrix_world @ pb.matrix @ Matrix.Translation((-0.02, 0.085, 0)) @ axes
        for o in new:
            if o.parent not in new:
                o.matrix_world = place @ o.matrix_world


# --- Fase 2: malede teksturer og præcis 3 materialer ---------------------------------

BLOOD, BLOOD_DRY = (0.14, 0.012, 0.010), (0.07, 0.016, 0.012)


def paint_skin(body, eyes, images):
    """Bleg, snavset hud med ar og svedne pletter, grove bukser, og øjnene i et hjørne af atlasset."""
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    ax = np.abs(x)
    us, vs = (xs + 0.5) / H_BODY[2], (ys + 0.5) / H_BODY[3]
    blot, fine = noise3(p, 8), noise3(p, 70, 3, 5.0)
    col = mix((0.40, 0.285, 0.225), (0.53, 0.40, 0.325), fine)
    col = mix(col, (0.43, 0.20, 0.165), smoothstep(0.5, 0.72, blot) * 0.45)
    col = mix(col, (0.34, 0.30, 0.25), smoothstep(0.5, 0.75, noise3(p, 5, 2, 9.0)) * 0.4)
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    col *= np.clip(0.7 + 0.3 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.6, 1.12)[:, None]
    col *= (1 - 0.45 * smoothstep(0.03, 0.22, cav))[:, None]

    # Ar: lange, lyse striber efter pisken over ryg og skuldre, med rød kant.
    rng = np.random.default_rng(SEED)
    scar, rim = np.zeros(len(p), np.float32), np.zeros(len(p), np.float32)
    for _ in range(13):
        c = np.array((rng.uniform(-0.2, 0.2), 0, rng.uniform(1.1, 1.45)))
        a = rng.uniform(0.3, 1.1) * rng.choice((-1, 1))
        along = (x - c[0]) * math.cos(a) + (z - c[2]) * math.sin(a)
        off = -(x - c[0]) * math.sin(a) + (z - c[2]) * math.cos(a) + 0.12 * along ** 2 + 0.006 * (noise3(p, 30, 2, 3.0) - 0.5)
        m = smoothstep(0.17, 0.11, np.abs(along)) * smoothstep(-0.02, 0.03, y)
        scar = np.maximum(scar, np.exp(-(off / 0.0032) ** 2) * m)
        rim = np.maximum(rim, np.exp(-(off / 0.008) ** 2) * m)
    col = mix(col, (0.36, 0.12, 0.10), rim * 0.55)
    col = mix(col, (0.60, 0.46, 0.39), scar * 0.8)

    # Snavs og sod: hænder, albuer og ned ad siderne. Blod på hænder og underarme.
    grime = np.maximum(smoothstep(0.5, 0.72, noise3(p, 14, 3, 21.0)) * 0.5, smoothstep(0.62, 0.8, ax) * 0.45)
    col = mix(col, (0.09, 0.065, 0.05), grime)
    splash = smoothstep(0.5, 0.66, noise3(p, 34, 4, 33.0) + 0.42 * smoothstep(0.5, 0.9, ax) - 0.2)
    col = mix(col, BLOOD_DRY, splash * 0.7)
    # Huden omkring øjnene ses kun gennem hullerne i hætten: næsten sort.
    col = mix(col, (0.07, 0.035, 0.027), smoothstep(1.58, 1.6, z) * smoothstep(0.2, 0.15, ax))

    # Bukserne: groft stof med lodrette folder og mudder forneden.
    pants = smoothstep(1.0, 0.995, z) * (ax < 0.35)
    cloth = mix((0.065, 0.054, 0.046), (0.175, 0.148, 0.122), noise3(np.stack([x * 26, y * 26, z * 5], -1), 1.0, 3, 8.0))
    thread = 0.5 + 0.5 * np.sin(z * 2 * math.pi / 0.006)
    cloth *= (0.85 + 0.2 * thread)[:, None]
    cloth = mix(cloth, (0.10, 0.075, 0.05), smoothstep(0.62, 0.4, z + 0.2 * (blot - 0.5)) * 0.6)
    col = mix(col, cloth, pants)

    color = np.full((ATLAS, ATLAS, 3), (0.3, 0.22, 0.18), np.float32)
    height, base = np.zeros((ATLAS, ATLAS), np.float32), np.zeros((ATLAS, ATLAS, 2), np.float32)
    color[ys, xs] = col
    height[ys, xs] = fine * 1.1 + noise3(p, 150, 2, 2.0) * 0.6 + scar * 2.0 * (1 - pants) + thread * pants * 0.8
    base[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * (0.55 * (1 - pants) + 0.1)[:, None]

    # Øjnene: blodskudte med en mat, ravgul glød.
    glow = np.zeros((ATLAS, ATLAS, 3), np.float32)
    centers, me = eye_centers(eyes), eyes.data
    for layer in list(me.uv_layers)[1:]:
        me.uv_layers.remove(layer)
    me.uv_layers[0].name = "UVMap"
    for loop in me.loops:
        q = eyes.matrix_world @ me.vertices[loop.vertex_index].co
        c = centers[1 if q.x > 0 else -1]
        me.uv_layers[0].data[loop.index].uv = region_uv(H_EYES, *[min(max(0.5 + d / 0.036, 0), 1) for d in (q.x - c.x, q.z - c.z)])
    ex, ey, ew, eh = H_EYES
    gy, gx = (np.mgrid[0:eh, 0:ew] + 0.5) / eh * 2 - 1
    r = np.hypot(gx, gy)
    iris = smoothstep(0.46, 0.36, r) * smoothstep(0.10, 0.17, r)
    white = mix((0.42, 0.30, 0.22), (0.35, 0.05, 0.035), smoothstep(0.45, 0.65, noise2(eh, ew, 12, 12, 3, 70.0)))
    color[ey:ey + eh, ex:ex + ew] = mix(mix(white, (0.75, 0.36, 0.05), iris), (0, 0, 0), smoothstep(0.18, 0.11, r))
    glow[ey:ey + eh, ex:ex + ew] = mix((0.0, 0.0, 0.0), (0.42, 0.13, 0.012), iris * smoothstep(0.5, 0.2, r))
    return (new_image("T_Vogter_Hud", color), new_image("T_Vogter_Hud_N", normal_map(height, 0.5, base), noncolor=True),
            new_image("T_Vogter_Hud_E", glow))


def leather(h, w, fy, fx, offset, dark, light):
    """Slidt læder: fine korn, folder og lyse slidte kanter. Giver (farve, højde)."""
    grain = noise2(h, w, fy * 14, fx * 14, 2, offset)
    fold = noise2(h, w, fy, fx * 1.6, 4, offset + 3)
    crack = smoothstep(0.93, 1.0, 1 - np.abs(2 * noise2(h, w, fy * 5, fx * 5, 3, offset + 6) - 1))
    c = mix(dark, light, smoothstep(0.25, 0.8, 0.7 * fold + 0.3 * grain))
    c = mix(c, np.asarray(light) * 1.5, crack * smoothstep(0.45, 0.65, fold) * 0.35)
    return c * (0.8 + 0.4 * grain)[..., None], grain * 1.2 + fold * 7 - crack * 0.35


def stitches(along, off, pitch=0.012, width=0.0018):
    """Sting langs en linje: `along` og `off` i meter. Giver (tråd, rille)."""
    on = smoothstep(0.35, 0.25, np.abs((along / pitch) % 1 - 0.5))
    return on * smoothstep(width * 1.5, width * 0.7, np.abs(off)), np.exp(-(off / (width * 2.2)) ** 2)


def paint_leather(hood_ob, apron_ob, eyes):
    rng = np.random.default_rng(SEED)
    color = np.full((ATLAS, ATLAS, 3), (0.06, 0.04, 0.03), np.float32)
    alpha, height = np.ones((ATLAS, ATLAS), np.float32), np.zeros((ATLAS, ATLAS), np.float32)
    thread_c = (0.30, 0.24, 0.16)

    def put(region, c, hgt, a=1.0):
        x, y, w, h = region
        color[y:y + h, x:x + w], height[y:y + h, x:x + w], alpha[y:y + h, x:x + w] = c, hgt, a

    def where(ob, region):
        x, y, w, h = region
        geo, _, _ = raster(ob, np.array([tuple(ob.matrix_world @ v.co) for v in ob.data.vertices], np.float32))
        return [geo[y:y + h, x:x + w, k] for k in range(3)]

    # Hætten: to stykker sort læder syet sammen midt for, med flåede øjenhuller.
    _, _, w, h = T_HOOD
    px, py, pz = where(hood_ob, T_HOOD)
    c, hgt = leather(h, w, 4, 6, 10, (0.036, 0.025, 0.019), (0.135, 0.090, 0.062))
    front = py < 0
    sew, groove = stitches(pz, np.abs(px) - 0.007)
    _, seam = stitches(pz, px, width=0.0012)
    c = mix(c, (0.008, 0.006, 0.005), seam * 0.9)
    c = mix(c, thread_c, sew * 0.85)
    hgt += sew * 2 - groove * 1.0 - seam * 5
    a = np.ones((h, w), np.float32)
    rough = noise2(h, w, 60, 60, 2, 15) - 0.5
    for e in eye_centers(eyes).values():
        d = np.hypot((px - e.x) / 0.0205, (pz - e.z + 0.12 * np.abs(px - e.x)) / 0.0125) + rough * 0.28
        a = np.where(front & (d < 1), 0.0, a)
        c = mix(c, (0.17, 0.115, 0.075), front * smoothstep(1.3, 1.04, d) * 0.8)
        hgt += front * smoothstep(1.5, 1.05, d) * 3
    t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    a *= t < 1 - 0.035 * noise2(1, w, 1, 40, 2, 18)
    c = mix(c, (0.15, 0.11, 0.08), smoothstep(0.955, 0.975, t) * 0.5)
    c = mix(c, BLOOD_DRY, smoothstep(0.6, 0.68, noise2(h, w, 9, 11, 4, 19) + 0.06 * front) * 0.7)
    put(T_HOOD, c, hgt, a)

    # Forklædet: tykt, brunt læder, stift af gammelt blod, med syede kanter og en lap.
    _, _, w, h = T_APRON
    s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
    t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    c, hgt = leather(h, w, 6, 4, 30, (0.11, 0.068, 0.042), (0.31, 0.20, 0.122))
    mx, my = s * 0.62, t * 1.04              # ca. meter på fladen
    patch = np.maximum(np.abs(mx - 0.42) / 0.065, np.abs(my - 0.74 + 0.1 * (mx - 0.42)) / 0.085)
    c2, h2 = leather(h, w, 9, 7, 50, (0.06, 0.036, 0.026), (0.15, 0.088, 0.055))
    inside = patch < 1
    c, hgt = np.where(inside[..., None], c2, c), np.where(inside, h2 + 4, hgt)
    c = mix(c, (0.02, 0.013, 0.01), np.exp(-((patch - 1) / 0.04) ** 2) * 0.8)
    lines = [(my, mx - 0.014), (my, 0.606 - mx), (mx, my - 0.016)]
    sew = np.maximum.reduce([stitches(*l)[0] for l in lines]
                            + [smoothstep(0.35, 0.25, np.abs(((mx + my) / 0.012) % 1 - 0.5)) * smoothstep(0.035, 0.018, np.abs(patch - 0.92))])
    c = mix(c, thread_c, sew * 0.85)
    hgt += sew * 2.5
    edge = np.minimum(np.minimum(s, 1 - s) * 0.62, t * 1.04)
    c = mix(c, (0.27, 0.18, 0.115), smoothstep(0.007, 0.002, edge) * 0.6)
    # Blodet: store skvæt over maven, der er løbet ned i striber.
    run = noise2(h, w, 2.2, 34, 3, 60)
    spot = noise2(h, w, 7, 5, 5, 64)
    mass = np.exp(-((s - 0.46) / 0.27) ** 2) * (0.20 * np.exp(-((t - 0.33) / 0.2) ** 2) + 0.12 * np.exp(-((t - 0.75) / 0.25) ** 2))
    wet = smoothstep(0.585, 0.64, spot + mass)
    drip = smoothstep(0.62, 0.68, run + 1.1 * mass - 0.03) * smoothstep(0.2, 0.35, t)
    specks = smoothstep(0.80, 0.84, noise2(h, w, 70, 45, 2, 68) + 0.5 * mass)
    c = mix(c, BLOOD_DRY, np.maximum(smoothstep(0.5, 0.62, spot + mass) * 0.55, drip * 0.85))
    c = mix(c, BLOOD, np.maximum(wet, specks) * 0.85)
    c = mix(c, (0.045, 0.032, 0.024), smoothstep(0.75, 1.0, t + 0.15 * (spot - 0.5)) * 0.65)
    big, small = noise2(1, w, 1, 7, 2, 70)[0], noise2(1, w, 1, 60, 2, 72)[0]
    a = t < (1 - 0.15 * smoothstep(0.35, 0.75, big) - 0.03 * small)[None, :]
    for _ in range(4):                       # flænger op fra kanten
        x0, top, wide = rng.uniform(0.1, 0.9), rng.uniform(0.72, 0.86), rng.uniform(0.012, 0.03)
        a &= ~((t > top) & (np.abs(s - x0 - 0.03 * np.sin(t * 16)) < wide * (t - top) / (1 - top)))
    put(T_APRON, c, hgt, attached(a.astype(np.float32), 0))

    # Støvler, bælte og seler.
    _, _, w, h = T_BOOT
    c, hgt = leather(h, w, 4, 5, 80, (0.040, 0.027, 0.019), (0.155, 0.100, 0.062))
    s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
    t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    c = mix(c, (0.012, 0.009, 0.008), smoothstep(0.078, 0.068, t))
    c = mix(c, (0.10, 0.077, 0.053), smoothstep(0.35, 0.08, t + 0.2 * (noise2(h, w, 8, 8, 3, 84) - 0.5)) * 0.55)
    for z in (0.33, 0.52, 0.70):             # spænderemme
        band = smoothstep(0.034, 0.028, np.abs(t - z))
        c = mix(c, (0.018, 0.013, 0.011), band * 0.85)
        hgt += band * 4
        buckle = band * smoothstep(0.035, 0.025, np.abs(s - 0.62))
        c = mix(c, (0.30, 0.26, 0.20), buckle * smoothstep(0.008, 0.014, np.maximum(np.abs(t - z) * 0.8, np.abs(s - 0.62))))
    put(T_BOOT, c, hgt)
    for region, off in ((T_BELT, 90), (T_STRAP, 95)):
        _, _, w, h = region
        c, hgt = leather(h, w, 1, 8, off, (0.030, 0.020, 0.015), (0.10, 0.064, 0.042))
        s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        rim = np.minimum(t, 1 - t)
        line = smoothstep(0.05, 0.03, np.abs(rim - 0.14)) * smoothstep(0.35, 0.25, np.abs((s * 40) % 1 - 0.5))
        c = mix(c, thread_c, line * 0.8)
        c = mix(c, (0.15, 0.10, 0.07), smoothstep(0.07, 0.02, rim) * 0.6)
        stud = np.hypot(((s * 12) % 1 - 0.5) / 12 * w, (t - 0.5) * h) / 9
        if region == T_BELT:
            c = mix(c, (0.33, 0.30, 0.25), smoothstep(1.0, 0.8, stud))
            hgt += 8 * np.sqrt(np.clip(1 - stud ** 2, 0, 1))
        put(region, c, hgt)
    return (new_image("T_Vogter_Laeder", color, alpha), new_image("T_Vogter_Laeder_N", normal_map(height, 0.45), noncolor=True))


def paint_iron():
    """Mørkt jern med rust i lavningerne, nitter og hak i kanten; messingnøgler og én sort."""
    color, height = np.zeros((ATLAS, ATLAS, 3), np.float32), np.zeros((ATLAS, ATLAS), np.float32)

    def metal(region, off, dark, light, rust, plate=False):
        x, y, w, h = region
        # Pladerne er 0,4 m rundt (lodret i feltet) og 0,1 m brede: halv frekvens på tværs, så rusten ikke trækkes ud.
        q = 0.5 if plate else 1.0
        n, m = noise2(h, w, h / 40, w / 40 * q, 4, off), noise2(h, w, h / 7, w / 7 * q, 2, off + 5)
        c = mix(dark, light, smoothstep(0.25, 0.8, n * 0.6 + m * 0.4))
        hgt = m * 1.2 + n * 3
        spots = smoothstep(0.50, 0.66, noise2(h, w, h / 60, w / 60 * q, 5, off + 9))
        if plate:
            s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
            t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
            rim = np.minimum(s, 1 - s)
            spots = np.maximum(spots, smoothstep(0.12, 0.0, rim) * smoothstep(0.3, 0.6, m) * 0.9)
            scratch = smoothstep(0.975, 1.0, 1 - np.abs(2 * noise2(h, w, 9, 5, 2, off + 12) - 1)) * smoothstep(0.5, 0.65, n)
            c = mix(c, (0.46, 0.44, 0.41), scratch * 0.6)
            rivet = np.hypot(((t * 7) % 1 - 0.5) / 7 * 0.4, (rim - 0.12) * 0.1) / 0.0065
            hgt += 8 * np.sqrt(np.clip(1 - rivet ** 2, 0, 1))
            c = mix(c, (0.03, 0.02, 0.015), smoothstep(1.7, 1.1, rivet) * smoothstep(0.9, 1.1, rivet) * 0.9)
            c = mix(c, (0.40, 0.37, 0.33), smoothstep(1.0, 0.7, rivet) * 0.7)
            spots *= smoothstep(0.8, 1.2, rivet)
        c = mix(c, mix((0.10, 0.038, 0.018), (0.27, 0.105, 0.040), m), spots * rust)
        color[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, hgt + spots * m * 2
    for k in range(4):
        metal(column(J_PLATE, k, 4), 10 + 20 * k, (0.15, 0.142, 0.137), (0.40, 0.385, 0.37), 0.8, True)
    metal(J_CHAIN, 110, (0.17, 0.155, 0.14), (0.46, 0.43, 0.39), 0.8)
    metal(J_BRASS, 130, (0.28, 0.18, 0.065), (0.70, 0.50, 0.21), 0.25)
    metal(J_BLACK, 150, (0.008, 0.008, 0.010), (0.035, 0.034, 0.038), 0.0)
    return new_image("T_Vogter_Jern", color), new_image("T_Vogter_Jern_N", normal_map(height, 0.45), noncolor=True)


def materials2(body, eyes, hood_ob, apron_ob, cloth_parts, iron_parts, images):
    color, normal, glow = paint_skin(body, eyes, images)
    for mat, obs in ((painted_material("Vogter_Hud", color, normal, glow, rough=0.76), [body, eyes]),
                     (painted_material("Vogter_Laeder", *paint_leather(hood_ob, apron_ob, eyes), rough=0.68, clip=True), [hood_ob, apron_ob, *cloth_parts]),
                     (painted_material("Vogter_Jern", *paint_iron(), rough=0.48, metal=0.6), iron_parts)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)


# --- Hovedprogram ----------------------------------------------------------------

def main():
    start("jailer")
    body, eyes = bpy.data.objects["SuperHero_Male"], bpy.data.objects["Eyes"]
    bpy.data.objects.remove(bpy.data.objects["Eyebrows"], do_unlink=True)
    body.name = body.data.name = "Krop"
    images = base_images()
    weld(body)
    decimate(body, 0.62)
    shape_body(body, eyes)

    skin = flat_material("Vogter_Hud", (0.42, 0.33, 0.28), rough=0.65)
    hide = flat_material("Vogter_Laeder", (0.10, 0.065, 0.045), rough=0.75)
    apron_m = flat_material("Vogter_Forklaede", (0.20, 0.13, 0.085), rough=0.7)
    iron_m = flat_material("Vogter_Jern", (0.16, 0.155, 0.15), rough=0.5, metal=0.8)
    brass = flat_material("Vogter_Noegle", (0.30, 0.22, 0.10), rough=0.45, metal=0.8)
    glow = flat_material("Vogter_Oejne", (1.0, 0.45, 0.08), glow=2.0)
    pants = flat_material("Vogter_Bukser", (0.085, 0.075, 0.07))
    body.data.materials.clear()
    for m in (skin, pants):
        body.data.materials.append(m)
    for p in body.data.polygons:
        c = body.matrix_world @ p.center
        p.material_index = 1 if c.z < 1.0 and abs(c.x) < 0.33 else 0

    near, surf, ws = NearWeights(body), Surface(body, 0.36), weights_of(body)
    head = warp(Vector((0, 0.01, 1.70)), HEAD)
    hood_ob = hood(hide, near, surf, head)
    apron_ob, straps = apron(apron_m, hide, near, surf)
    iron_ob = iron(iron_m, body, ws)
    iron_parts = [iron_ob, chains(iron_m, body, surf, ws), keyring(brass, surf)]
    # Til sidst: støvlerne fjerner fødderne, og så passer `ws` ikke længere til kroppens punkter.
    cloth_parts = [straps, belt(hide, surf), boots(hide, body, near)]
    drop_head(body, eyes)
    decimate(eyes, 0.4)
    eyes.name = eyes.data.name = "Oejne"
    eyes.data.materials.clear()
    eyes.data.materials.append(glow)
    drop_covered(body, [hood_ob, iron_ob])
    if FASE >= 2:
        materials2(body, eyes, hood_ob, apron_ob, cloth_parts, iron_parts, images)
    if "--udstyr" in ARGV:
        show_gear()
    finish()


main()

"""Bygger gargoylen i Vampyrfyrstens slot (levende sten) ud fra grundfilens Superhero-krop.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_gargoyle.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/gargoyle.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--":
    --fase 1       grov form: krop, hoved, horn, vinger og hale i flade grå farver (standard fase 2)
    --render F     gem billeder forfra, bagfra og fra siden som F_gargoyle_<side>.png og F_gargoyle.png
    --pose P       stil figuren i en positur før billederne (skridt, arme eller slag); gemmes ikke
    --no-save      gem ikke art/monsters/gargoyle.blend

Kroppen er grundfilens Superhero-krop, formet om punkt for punkt: tykkere omkring hver knogle
(bredere skuldre og brystkasse, svære arme), en pukkel over skulderbladene og overkroppen lidt
frem, bred pande, flad næse, kraftig kæbe og hule øjenskåle. Skelettet og kroppens vægte røres
ikke, så alle animationer passer. Horn, hugtænder og øjne sidder stift på Head, vingerne på
spine_03 og halen på pelvis; kløerne følger hver sin fingerknogle.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


MODEL = "gargoyle"
FASE = int(arg("--fase", "2"))
RENDER = arg("--render")
POSE = arg("--pose")
SAVE = "--no-save" not in ARGV and not POSE
SEED = 7


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__ if "__file__" in globals() else bpy.data.filepath))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


REPO = repo_dir()
MONSTERS = os.path.join(REPO, "packages", "client", "art", "monsters")


def log(msg):
    print(f"[{MODEL}] {msg}", flush=True)


# --- Hjælpere -----------------------------------------------------------------

def arm():
    return bpy.data.objects["Armature"]


def bone_world(name):
    a = arm()
    b = a.data.bones[name]
    return a.matrix_world @ b.head_local, a.matrix_world @ b.tail_local


def flat_material(name, color, rough=0.9, metal=0.0, glow=0.0):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*color, 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    mat.diffuse_color = (*color, 1)
    return mat


def new_object(name, verts, faces, mat, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.validate()
    me.update()
    for p in me.polygons:
        p.use_smooth = smooth
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def outward(ob, center_of):
    """Vend fladerne, så normalen peger væk fra center_of(punkt)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    flip = [f for f in bm.faces if f.normal.dot(f.calc_center_median() - center_of(f.calc_center_median())) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(ob.data)
    bm.free()


def bind(ob):
    a = arm()
    ob.parent = a
    ob.matrix_parent_inverse = a.matrix_world.inverted()
    ob.modifiers.new("Armature", "ARMATURE").object = a


def rigid(ob, bone):
    """Stift til én knogle; navnet Del@knogle fortæller også bind_and_export.py det."""
    ob.name = ob.data.name = f"{ob.name}@{bone}"
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


def bezier(p0, p1, p2, p3, t):
    s = 1 - t
    return p0 * s ** 3 + p1 * 3 * s * s * t + p2 * 3 * s * t * t + p3 * t ** 3


def frame(d):
    """To vinkelrette akser til retningen d."""
    d = d.normalized()
    a = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(a).normalized()
    return u, d.cross(u).normalized()


def tube(path, radii, sides=8, squash=1.0, tip=True):
    """Rør langs punkterne `path` med radierne `radii`; spids i enden. Giver (punkter, flader)."""
    verts, faces = [], []
    n = len(path)
    for i, (p, r) in enumerate(zip(path, radii)):
        d = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)])
        u, w = frame(d)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(p + (u * math.cos(a) + w * math.sin(a) * squash) * r)
    for i in range(n - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    base = len(verts)
    verts.append(path[0] - (path[1] - path[0]).normalized() * radii[0] * 0.3)
    faces += [(base, (k + 1) % sides, k) for k in range(sides)]
    last = (n - 1) * sides
    end = path[-1] + (path[-1] - path[-2]).normalized() * (radii[-1] * 2 if tip else 0.0)
    verts.append(end)
    faces += [(last + k, last + (k + 1) % sides, base + 1) for k in range(sides)]
    return verts, faces


def cone(base, direction, radius, length, sides=6, bend=None):
    """En klo eller tand: en kegle fra base i retningen direction, let krummet mod bend."""
    d = direction.normalized()
    u, w = frame(d)
    verts = [base + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * radius
             for k in range(sides)]
    mid = base + d * length * 0.55 + (bend or Vector()) * length * 0.12
    verts += [mid + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * radius * 0.55
              for k in range(sides)]
    verts.append(base + d * length + (bend or Vector()) * length * 0.35)
    faces = [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)]
    faces += [(sides + k, sides + (k + 1) % sides, 2 * sides) for k in range(sides)]
    faces.append(tuple(range(sides - 1, -1, -1)))
    return verts, faces


class Builder:
    """Samler flere former i ét objekt."""

    def __init__(self):
        self.verts, self.faces, self.groups = [], [], []

    def add(self, verts, faces, group=None):
        base = len(self.verts)
        self.verts += verts
        self.faces += [tuple(base + i for i in f) for f in faces]
        self.groups += [group] * len(verts)

    def build(self, name, mat, smooth=True):
        ob = new_object(name, self.verts, self.faces, mat, smooth)
        return ob


# --- Kroppen -------------------------------------------------------------------

# Hvor meget kroppen tykkes omkring hver knogle: (på tværs, frem/tilbage). Navne uden side gælder begge.
THICK = {
    "pelvis": (1.12, 1.1), "spine_01": (1.18, 1.12), "spine_02": (1.3, 1.16), "spine_03": (1.36, 1.18),
    "neck_01": (1.45, 1.35), "clavicle": (1.35, 1.35), "upperarm": (1.32, 1.32), "lowerarm": (1.38, 1.38),
    "hand": (1.22, 1.22), "thumb": (1.3, 1.3), "index": (1.3, 1.3), "middle": (1.3, 1.3), "ring": (1.3, 1.3),
    "pinky": (1.3, 1.3), "thigh": (1.18, 1.18), "calf": (1.24, 1.24), "foot": (1.2, 1.25), "ball": (1.2, 1.25),
}


def thick_of(bone):
    if bone in THICK:
        return THICK[bone]
    key = bone.split("_")[0]
    return THICK.get(key)


def thicken(p, bone):
    """Punktet skubbet ud fra knoglens akse (stykket fra hoved til hale)."""
    k = thick_of(bone)
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    s = max(0.0, min(1.0, (p - h).dot(d) / max(d.length_squared, 1e-9)))
    axis = h + d * s
    r = p - axis
    kx, ky = k
    if bone.startswith(("pelvis", "spine", "neck")):
        return axis + Vector((r.x * kx, r.y * ky, r.z * ky))
    return axis + r * kx


def smooth01(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def shape_body(body, eyes):
    """Former Superhero-kroppen om til en hugget stenfigur (kun punkterne; vægtene bliver)."""
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    names = {g.index: g.name for g in body.vertex_groups}
    ep = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    eye_c = {sx: sum((p for p in ep if p.x * sx > 0), Vector()) / len([p for p in ep if p.x * sx > 0]) for sx in (-1, 1)}
    ez = (eye_c[1].z + eye_c[-1].z) / 2
    head_pts = [mw @ v.co for v in body.data.vertices
                if any(names[g.group] == "Head" and g.weight > 0.5 for g in v.groups)]
    hc = sum(head_pts, Vector()) / len(head_pts)
    front_y = min(p.y for p in head_pts)
    for v in body.data.vertices:
        p = mw @ v.co
        ws = {names[g.group]: g.weight for g in v.groups if g.weight > 0.001}
        total = sum(ws.values()) or 1.0
        q = Vector()
        for name, w in ws.items():
            q += thicken(p, name) * (w / total)
        wh = ws.get("Head", 0.0) / total
        wn = ws.get("neck_01", 0.0) / total
        wtorso = sum(w for n, w in ws.items() if n.startswith(("spine", "neck", "Head", "clavicle"))) / total
        # Pukkel over skulderbladene og overkroppen lidt frem (kun formen).
        if q.y > 0.0:
            q.y += 0.09 * math.exp(-((q.z - 1.4) / 0.11) ** 2) * min(1.0, q.y / 0.08) * (1 - abs(q.x) / 0.35 if abs(q.x) < 0.35 else 0)
        q.y -= 0.1 * smooth01(1.2, 1.75, q.z) * wtorso
        q.z -= 0.04 * smooth01(1.45, 1.65, q.z) * wtorso
        if wh > 0.01:
            r = q - hc
            dz = p.z - ez
            fr = smooth01(front_y + 0.07, front_y + 0.01, p.y)  # 1 = forsiden af ansigtet
            # Bred hovedskal og pande.
            r.x *= 1.0 + 0.14 * wh
            # Pandeben (en vulst over øjnene).
            r.y -= 0.016 * fr * math.exp(-((dz - 0.022) / 0.012) ** 2) * wh
            # Hule øjenskåle.
            for sx in (-1, 1):
                d = math.hypot(p.x - eye_c[sx].x, p.z - eye_c[sx].z)
                if d < 0.03:
                    r.y += 0.012 * (1 - d / 0.03) ** 1.5 * fr * wh
            # Flad, bred næse.
            if -0.06 < dz < -0.005 and abs(p.x) < 0.03:
                k = fr * (1 - abs(p.x) / 0.03) * smooth01(-0.06, -0.035, dz) * smooth01(-0.005, -0.02, dz)
                r.y += 0.014 * k * wh
                r.x *= 1.0 + 0.4 * k
            # Kraftig kæbe, bred og skudt frem.
            j = smooth01(-0.06, -0.11, dz)
            r.x *= 1.0 + 0.3 * j * wh
            r.y -= 0.018 * j * fr * wh
            q = hc + r
        # Tyk nakke ud mod skuldrene.
        if wn > 0.2:
            q.x *= 1.0 + 0.1 * wn
        v.co = inv @ q
    body.data.update()


def follow_body(ob, body, before):
    """Flytter et skabelonobjekt (øjnene) lige så meget som den nærmeste hud blev flyttet af shape_body."""
    from mathutils.kdtree import KDTree
    tree = KDTree(len(before))
    for i, p in enumerate(before):
        tree.insert(p, i)
    tree.balance()
    mw, inv = ob.matrix_world, ob.matrix_world.inverted()
    after = [body.matrix_world @ v.co for v in body.data.vertices]
    for v in ob.data.vertices:
        p = mw @ v.co
        acc, tot = Vector(), 0.0
        for _, i, d in tree.find_n(p, 8):
            w = 1.0 / (d + 0.002)
            acc += (after[i] - before[i]) * w
            tot += w
        v.co = inv @ (p + acc / tot)
    ob.data.update()


def decimate(ob, ratio):
    mod = ob.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)


# --- Dele ----------------------------------------------------------------------

def head_info(body):
    names = {g.index: g.name for g in body.vertex_groups}
    pts = [body.matrix_world @ v.co for v in body.data.vertices
           if any(names[g.group] == "Head" and g.weight > 0.6 for g in v.groups)]
    return pts


def horns(mat, head_pts):
    """To krumme horn fra issen, bagud og nedad (stift på Head)."""
    top = max(p.z for p in head_pts)
    cy = sum(p.y for p in head_pts) / len(head_pts)
    b = Builder()
    for sx in (-1, 1):
        p0 = Vector((sx * 0.058, cy - 0.025, top - 0.06))
        p1 = Vector((sx * 0.12, cy + 0.02, top + 0.11))
        p2 = Vector((sx * 0.2, cy + 0.2, top + 0.13))
        p3 = Vector((sx * 0.23, cy + 0.3, top + 0.02))
        n = 12
        path = [bezier(p0, p1, p2, p3, i / (n - 1)) for i in range(n)]
        radii = [0.042 * (1 - 0.85 * i / (n - 1)) for i in range(n)]
        v, f = tube(path, radii, sides=8)
        b.add(v, f)
    ob = b.build("Horn", mat)
    outward(ob, lambda c: Vector((math.copysign(0.13, c.x), cy + 0.1, top + 0.05)))
    rigid(ob, "Head")
    return ob


def tusks(mat, head_pts, eye_z):
    """To hugtænder fra overkæben, der vender nedad over underlæben."""
    front = [p for p in head_pts if abs(p.z - (eye_z - 0.09)) < 0.008 and abs(p.x) < 0.03]
    fy = min(p.y for p in front)
    b = Builder()
    for sx in (-1, 1):
        base = Vector((sx * 0.026, fy + 0.01, eye_z - 0.086))
        v, f = cone(base, Vector((sx * 0.08, -0.25, -1)), 0.007, 0.034, bend=Vector((0, -1, 0)))
        b.add(v, f)
    ob = b.build("Hugtaender", mat, smooth=False)
    rigid(ob, "Head")
    return ob


def eye_glow(mat, eyes):
    """Glødende skåle i øjenhulerne (eget materiale)."""
    ep = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    b = Builder()
    for sx in (-1, 1):
        side = [p for p in ep if p.x * sx > 0]
        c = sum(side, Vector()) / len(side)
        # Lige foran huden midt i øjenhulen (hulen er skubbet ind, så skålen ligger i den).
        body = bpy.data.objects["Krop"]
        skin = [body.matrix_world @ v.co for v in body.data.vertices]
        near = [q for q in skin if math.hypot(q.x - c.x, q.z - c.z) < 0.012 and q.y < c.y + 0.03]
        c.y = min(q.y for q in near) - 0.003
        rx, rz, n = 0.015, 0.01, 10
        verts = [c + Vector((0, 0.004, 0))]
        verts += [c + Vector((math.cos(2 * math.pi * k / n) * rx, 0, math.sin(2 * math.pi * k / n) * rz)) for k in range(n)]
        faces = [(0, 1 + (k + 1) % n, 1 + k) for k in range(n)]
        b.add(verts, faces)
    ob = b.build("Oejne", mat, smooth=False)
    outward(ob, lambda c: c + Vector((0, 1, 0)))
    rigid(ob, "Head")
    return ob


def claws(mat):
    """Grove klør på fingrene (hver følger sin knogle) og på tæerne (ball)."""
    b = Builder()
    for side in ("l", "r"):
        for finger in ("thumb", "index", "middle", "ring", "pinky"):
            h, t = bone_world(f"{finger}_03_{side}")
            d = (t - h).normalized()
            r = 0.011 if finger == "thumb" else 0.0095
            v, f = cone(t - d * 0.012, d, r, 0.03, bend=Vector((0, 0, -1)))
            b.add(v, f, group=f"{finger}_03_{side}")
        h, t = bone_world(f"ball_{side}")
        for dx in (-0.034, 0.0, 0.034):
            base = Vector((t.x + dx, t.y + 0.022, 0.03))
            v, f = cone(base, Vector((dx * 2, -1, -0.35)), 0.014, 0.05, bend=Vector((0, 0, -1)))
            b.add(v, f, group=f"ball_{side}")
    ob = b.build("Kloer", mat, smooth=False)
    for i, g in enumerate(b.groups):
        grp = ob.vertex_groups.get(g) or ob.vertex_groups.new(name=g)
        grp.add([i], 1.0, "REPLACE")
    bind(ob)
    return ob


def WRIST(sx):
    """Vingens håndled: det højeste, spidse punkt, der giver silhuetten takker over skuldrene."""
    return Vector((sx * 0.42, 0.31, 1.86))


def wing_surface(sx, u, v):
    """Et punkt midt i den foldede vinge: u langs overkanten (0 ved ryggen, 1 ude ved håndleddet), v nedad."""
    root, wrist = Vector((sx * 0.07, 0.17, 1.42)), WRIST(sx)
    top = bezier(root, root + Vector((sx * 0.1, 0.03, 0.18)), wrist + Vector((-sx * 0.14, -0.03, -0.04)), wrist, u)
    # Nederste kant: fingerspidser og buer af hinde imellem.
    bottom = Vector((sx * (0.1 + 0.36 * u), 0.26 + 0.1 * u, 0.98 - 0.3 * u))
    scallop = abs(math.sin(math.pi * 3 * u))
    bottom.z += 0.12 * scallop * (1 - 0.3 * u)
    p = top.lerp(bottom, v)
    # Vingen buer ud bag ryggen og går hurtigt fri af skulderbladene, så overarmene kan svinge bagud.
    p.y += 0.06 * math.sin(math.pi * v) * (0.4 + 0.6 * u) + 0.1 * min(1.0, u / 0.3) * (1 - 0.4 * v)
    return p


def wings(mat):
    """To foldede stenvinger: tykke skaller med ribber (fingerknogler), stift på spine_03 hver for sig."""
    out = []
    cols, rows = 18, 14
    for sx, side in ((1, "l"), (-1, "r")):
        grid = [[wing_surface(sx, c / cols, r / rows) for c in range(cols + 1)] for r in range(rows + 1)]
        verts, faces = [], []
        for layer, sign in ((0, -1), (1, 1)):
            for r in range(rows + 1):
                for c in range(cols + 1):
                    u, v = c / cols, r / rows
                    p = grid[r][c]
                    du = grid[r][min(c + 1, cols)] - grid[r][max(c - 1, 0)]
                    dv = grid[min(r + 1, rows)][c] - grid[max(r - 1, 0)][c]
                    n = du.cross(dv).normalized()
                    if n.y < 0:
                        n = -n
                    rib = max(0.0, 1 - abs(((u * 3 + 0.5) % 1) - 0.5) / 0.12)
                    thick = 0.022 + 0.022 * rib * (1 - v * 0.6) + 0.02 * (1 - v) * (1 - u)
                    edge = min(1.0, min(r, rows - r, c, cols - c) / 1.5)
                    verts.append(p + n * sign * thick * (0.35 + 0.65 * edge))
        n_layer = (rows + 1) * (cols + 1)
        idx = lambda layer, r, c: layer * n_layer + r * (cols + 1) + c
        for r in range(rows):
            for c in range(cols):
                faces.append((idx(0, r, c), idx(0, r, c + 1), idx(0, r + 1, c + 1), idx(0, r + 1, c)))
                faces.append((idx(1, r, c), idx(1, r + 1, c), idx(1, r + 1, c + 1), idx(1, r, c + 1)))
        rim = [(r, 0) for r in range(rows)] + [(rows, c) for c in range(cols)] + \
              [(r, cols) for r in range(rows, 0, -1)] + [(0, c) for c in range(cols, 0, -1)]
        for i, (r, c) in enumerate(rim):
            r2, c2 = rim[(i + 1) % len(rim)]
            faces.append((idx(0, r, c), idx(0, r2, c2), idx(1, r2, c2), idx(1, r, c)))
        # Kloen på håndleddet, skråt op og ud.
        base = len(verts)
        v2, f2 = cone(wing_surface(sx, 1.0, 0.0) + Vector((0, 0, -0.03)), Vector((sx * 0.5, 0.15, 1)), 0.03, 0.13, bend=Vector((sx, 0, 0)))
        verts += v2
        faces += [tuple(base + i for i in f) for f in f2]
        ob = new_object(f"Vinge_{side}", verts, faces, mat)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
        rigid(ob, "spine_03")
        out.append(ob)
    return out


def tail(mat):
    """Kort, tyk stenhale tæt på kroppen (stift på pelvis)."""
    p0, p1, p2, p3 = Vector((0, 0.09, 1.03)), Vector((0, 0.3, 0.98)), Vector((0.06, 0.44, 0.7)), Vector((0.24, 0.5, 0.6))
    n = 12
    path = [bezier(p0, p1, p2, p3, i / (n - 1)) for i in range(n)]
    radii = [0.075 * (1 - 0.8 * i / (n - 1)) for i in range(n)]
    v, f = tube(path, radii, sides=10, squash=0.85)
    ob = new_object("Hale", v, f, mat)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    rigid(ob, "pelvis")
    return ob


# --- Fase 2: hugget sten og præcis 3 materialer ----------------------------------------
# Gargoyle_Sten: ét atlas på 1024 px. Kroppens UV'er (Superhero-kroppens) ligger i BODY, vingerne i WING,
# hornene og halen i TUBE. Stenen er Poly Havens rock_pitted_mossy (CC0) gjort grå og lagt i felterne med
# fast tæthed; oven på kommer lys og skygge fra Superhero-teksturen (ansigt og muskler), hulninger (mørkere
# og med mos), kanter (lysere, afslået), lav, revner og et glødekort med røde revner på brystet.
# Gargoyle_Sokkel: lysere sten til tænder og klør (flisebelagt tekstur, UV fra verden).
# Gargoyle_Oejne: rød, selvlysende.

import numpy as np

ATLAS = 1024
BODY = (0, 256, 768, 768)
WING = (0, 0, 768, 256)
TUBE = (768, 0, 256, 1024)
TEX = os.path.join(REPO, "packages", "client", "art", "crypt", "textures")
TILE = 220  # stenens gentagelse i atlasset (px)


def img_array(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def load(name, noncolor=False):
    img = bpy.data.images.load(os.path.join(TEX, name), check_existing=True)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    return img_array(img)


def new_image(name, arr, noncolor=False):
    h, w, _ = arr.shape
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, w, h, alpha=False)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.pack()
    return img


def sample(arr, us, vs, wrap=False):
    h, w, _ = arr.shape
    if wrap:
        us, vs = us % 1.0, vs % 1.0
    x = np.clip(us * w - 0.5, 0, w - 1.001)
    y = np.clip(vs * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    x1 = (x0 + 1) % w if wrap else x0 + 1
    y1 = (y0 + 1) % h if wrap else y0 + 1
    return (arr[y0, x0] * (1 - fx) + arr[y0, x1] * fx) * (1 - fy) + (arr[y1, x0] * (1 - fx) + arr[y1, x1] * fx) * fy


def value_noise(h, w, cells, rng):
    g = rng.random((cells + 1, cells + 1))
    ys, xs = np.linspace(0, cells, h, endpoint=False), np.linspace(0, cells, w, endpoint=False)
    y0, x0 = ys.astype(int), xs.astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
    a, b = g[y0[:, None], x0[None, :]], g[y0[:, None], x0[None, :] + 1]
    c, d = g[y0[:, None] + 1, x0[None, :]], g[y0[:, None] + 1, x0[None, :] + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(h, w, cells, rng, octaves=3):
    total, amp, norm = np.zeros((h, w)), 1.0, 0.0
    for o in range(octaves):
        total += value_noise(h, w, cells * 2 ** o, rng) * amp
        norm += amp
        amp *= 0.5
    return total / norm


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t)[..., None] if np.ndim(t) else t
    return a * (1 - t) + np.asarray(b, dtype=np.float32) * t


def lum(rgb):
    return rgb[..., 0] * 0.3 + rgb[..., 1] * 0.59 + rgb[..., 2] * 0.11


def region_uv(region, s, t):
    x0, y0, w, h = region
    return ((x0 + 1 + s * (w - 2)) / ATLAS, (y0 + 1 + t * (h - 2)) / ATLAS)


# --- UV'er ---

def body_uvs(body):
    """Superhero-kroppens UV'er (0-1) ind i BODY; den ekstra UV-kanal fjernes."""
    me = body.data
    keep = me.uv_layers.active
    for layer in [l for l in me.uv_layers if l != keep]:
        me.uv_layers.remove(layer)
    uv = me.uv_layers.active.data
    for loop in me.loops:
        u, v = uv[loop.index].uv
        uv[loop.index].uv = region_uv(BODY, min(max(u, 0), 1), min(max(v, 0), 1))


def wing_uvs(ob, region):
    """Vingen set bagfra: højden langs feltets lange side, bredden ud fra ryggen langs den korte. Begge sider
    af vingen og begge vinger deler feltet (stenen er den samme)."""
    me = ob.data
    uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    mw = ob.matrix_world
    for loop in me.loops:
        p = mw @ me.vertices[loop.vertex_index].co
        s_ = min(max((p.z - 0.6) / 1.4, 0.0), 1.0)
        t_ = min(max((abs(p.x) - 0.03) / 0.62, 0.0), 1.0)
        uv[loop.index].uv = region_uv(region, s_, t_)


def tube_uvs(ob, region, sides, rings, count):
    """Rør bygget af tube(): `count` rør efter hinanden, hver med rings * sides punkter og to spidser."""
    me = ob.data
    uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    per = rings * sides + 2
    x0, y0, w, h = region
    for poly in me.polygons:
        idx = [me.loops[li].vertex_index for li in poly.loop_indices]
        ks = [(i % per) % sides if i % per < rings * sides else None for i in idx]
        wraps = None not in ks and max(ks) == sides - 1 and min(ks) == 0
        for li, i in zip(poly.loop_indices, idx):
            tube_i, j = divmod(i, per)
            sub = (x0, y0 + tube_i * h // count, w, h // count)
            if j >= rings * sides:
                uv[li].uv = region_uv(sub, 0.5, 0.0 if j == rings * sides else 1.0)
                continue
            ring, k = divmod(j, sides)
            if wraps and k == 0:
                k = sides
            uv[li].uv = region_uv(sub, k / sides, ring / (rings - 1))


def world_uvs(ob, scale=3.0):
    """Små dele (tænder, klør) i den flisebelagte sokkelsten: UV fra verdens x/z og y/z."""
    me = ob.data
    uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    mw = ob.matrix_world
    for poly in me.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            p = mw @ me.vertices[me.loops[li].vertex_index].co
            uv[li].uv = ((p.x if abs(n.x) < abs(n.y) else p.y) * scale, p.z * scale)


# --- Geometriens egenskaber pr. punkt ---

def vertex_props(ob):
    """Pr. punkt: hulning (+) / kant (-), opadvendt, og brystmasken (forsiden af brystet)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    bm.normal_update()
    n = len(bm.verts)
    cav = np.zeros(n)
    up = np.zeros(n)
    chest = np.zeros(n)
    for v in bm.verts:
        if v.link_edges:
            avg = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)
            el = sum(e.calc_length() for e in v.link_edges) / len(v.link_edges)
            cav[v.index] = v.normal.dot(avg - v.co) / max(el, 1e-4)
        up[v.index] = v.normal.z
        p = v.co
        chest[v.index] = (math.exp(-((p.z - 1.36) / 0.12) ** 2) * math.exp(-(p.x / 0.17) ** 2)
                          * (1.0 if v.normal.y < -0.2 else 0.0))
    bm.free()
    return cav, up, chest


def raster(objs, values_of, res=ATLAS):
    """Tegner pr.-punkt-værdier ind i UV-rummet (interpoleret over trekanterne) og fylder kanterne ud."""
    acc = np.zeros((res, res, 3))
    hit = np.zeros((res, res), bool)
    for ob in objs:
        vals = values_of(ob)
        me = ob.data
        me.calc_loop_triangles()
        uv = me.uv_layers.active.data
        for lt in me.loop_triangles:
            t = np.array([tuple(uv[li].uv) for li in lt.loops]) * res
            vv = np.array([vals[me.loops[li].vertex_index] for li in lt.loops])
            x0, y0 = np.floor(t.min(axis=0)).astype(int)
            x1, y1 = np.ceil(t.max(axis=0)).astype(int)
            x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, res - 1), min(y1, res - 1)
            if x1 < x0 or y1 < y0:
                continue
            ys, xs = np.mgrid[y0:y1 + 1, x0:x1 + 1] + 0.5
            (ax, ay), (bx, by), (cx, cy) = t
            den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
            if abs(den) < 1e-9:
                continue
            l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
            l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
            l3 = 1 - l1 - l2
            inside = (l1 >= -0.02) & (l2 >= -0.02) & (l3 >= -0.02)
            if not inside.any():
                continue
            val = l1[..., None] * vv[0] + l2[..., None] * vv[1] + l3[..., None] * vv[2]
            sub = acc[y0:y1 + 1, x0:x1 + 1]
            sub[inside] = val[inside]
            hit[y0:y1 + 1, x0:x1 + 1] |= inside
    # Fyld 6 px ud over kanterne, så sømme ikke bliver mørke.
    for _ in range(6):
        grow = np.zeros_like(acc)
        cnt = np.zeros(hit.shape)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            grow += np.roll(np.roll(acc * hit[..., None], dy, 0), dx, 1)
            cnt += np.roll(np.roll(hit, dy, 0), dx, 1)
        new = (~hit) & (cnt > 0)
        acc[new] = grow[new] / cnt[new][:, None]
        hit |= new
    return acc


# --- Teksturerne ---

def stone_tile(rgb):
    """Poly Havens sten gjort grå (lidt kølig), med lysstyrken bevaret."""
    g = lum(rgb)[..., None]
    out = g + (rgb - g) * 0.18
    return out * np.array((0.98, 1.0, 1.03), np.float32)


def tiled(src, res, period, offset=(0.0, 0.0)):
    ys, xs = np.mgrid[0:res, 0:res] + 0.5
    return sample(src, xs / period + offset[0], ys / period + offset[1], wrap=True)


def build_stone(objs, body, rng):
    rock = load("rock_pitted_mossy_diff_1k.jpg")[..., :3]
    rock_n = load("rock_pitted_mossy_nor_gl_1k.jpg", noncolor=True)[..., :3]
    grey = stone_tile(rock)
    grey = grey / max(float(grey.mean()), 1e-3) * 0.44
    color = tiled(grey, ATLAS, TILE)
    normal = tiled(rock_n, ATLAS, TILE)

    # Kroppens lys og skygge (ansigt, muskler) fra Superhero-teksturen, og dens normalkort.
    sh = bpy.data.materials.get("MI_Superhero_Male")
    imgs = {}
    for node in sh.node_tree.nodes:
        if node.type == "TEX_IMAGE":
            kind = [l.to_node.type for l in node.outputs["Color"].links]
            imgs["normal" if "NORMAL_MAP" in kind else "rough" if "SEPARATE_COLOR" in kind else "color"] = node.image
    x0, y0, w, h = BODY
    us = (np.arange(w) + 0.5)[None, :] / w + np.zeros((h, 1))
    vs = (np.arange(h) + 0.5)[:, None] / h + np.zeros((1, w))
    skin = sample(img_array(imgs["color"]), us, vs)[..., :3]
    shade = lum(skin)
    shade = shade / max(float(np.percentile(shade, 70)), 1e-3)
    color[y0:y0 + h, x0:x0 + w] *= np.clip(0.55 + 0.45 * shade, 0.45, 1.2)[..., None]
    body_n = sample(img_array(imgs["normal"]), us, vs)[..., :3]
    nb = body_n * 2 - 1
    nr = normal[y0:y0 + h, x0:x0 + w] * 2 - 1
    comb = np.stack([nb[..., 0] + nr[..., 0] * 0.7, nb[..., 1] + nr[..., 1] * 0.7, nb[..., 2]], -1)
    comb /= np.linalg.norm(comb, axis=-1, keepdims=True)
    normal[y0:y0 + h, x0:x0 + w] = comb * 0.5 + 0.5

    # Stor variation: lysegrå til skifergrå.
    big = fbm(ATLAS, ATLAS, 4, rng)
    color = mix(color, color * np.array((0.72, 0.76, 0.84), np.float32), smoothstep(0.45, 0.75, big) * 0.8)
    color = mix(color, color * 1.18, smoothstep(0.45, 0.2, big) * 0.6)

    # Geometrien: hulninger, kanter, opad, brystet.
    # Vingernes to sider og begge vinger deler feltet, så deres hulninger ikke kan tegnes ind; de får kun støjen.
    own = [ob for ob in objs if not ob.name.startswith("Vinge")]
    props = {ob.name: vertex_props(ob) for ob in own}
    geo = raster(own, lambda ob: np.stack(props[ob.name], -1))
    cav = np.clip(geo[..., 0], -1, 1)
    up = geo[..., 1]
    chest = geo[..., 2]
    cav_s = smoothstep(0.03, 0.2, cav)
    edge = smoothstep(-0.04, -0.2, cav)

    # Hulninger: mørkere, med mos og lav i folderne.
    color = color * (1 - 0.35 * cav_s)[..., None]
    moss_n = fbm(ATLAS, ATLAS, 18, rng)
    moss = smoothstep(0.45, 0.7, moss_n * 0.6 + cav_s * 0.7 + np.clip(up, 0, 1) * 0.15) * (0.4 + 0.6 * cav_s)
    color = mix(color, np.array((0.16, 0.22, 0.08), np.float32) * (0.7 + 0.6 * fbm(ATLAS, ATLAS, 60, rng))[..., None],
                np.clip(moss, 0, 1) * 0.85)
    lichen = smoothstep(0.78, 0.86, fbm(ATLAS, ATLAS, 40, rng)) * smoothstep(-0.3, 0.6, up)
    color = mix(color, (0.62, 0.58, 0.38), lichen * 0.7)

    # Afslåede kanter: lysere, friskere sten i pletter.
    chips = smoothstep(0.5, 0.65, fbm(ATLAS, ATLAS, 30, rng))
    color = mix(color, color * 1.45 + 0.05, edge * chips * 0.8)

    # Revner: tynde, mørke linjer; på brystet gløder de rødt.
    ridge = 1 - np.abs(2 * fbm(ATLAS, ATLAS, 14, rng, octaves=4) - 1)
    cracks = smoothstep(0.972, 0.993, ridge)
    ridge2 = 1 - np.abs(2 * fbm(ATLAS, ATLAS, 30, rng, octaves=3) - 1)
    cracks = np.maximum(cracks, smoothstep(0.978, 0.995, ridge2) * 0.6)
    color = color * (1 - 0.6 * cracks)[..., None]
    # Brystets revner er bredere, så gløden kan ses på afstand.
    wide = smoothstep(0.95, 0.985, ridge) * smoothstep(0.08, 0.5, chest)
    glow_mask = np.maximum(cracks * smoothstep(0.08, 0.5, chest), wide)
    color = mix(color, (0.4, 0.05, 0.03), glow_mask * 0.7)
    glow = np.zeros((ATLAS, ATLAS, 3), np.float32)
    glow[...] = np.array((1.0, 0.16, 0.05), np.float32) * glow_mask[..., None]
    # Revnerne som riller i normalkortet.
    gy, gx = np.gradient(cracks)
    nn = normal * 2 - 1
    nn[..., 0] -= gx * 2.5
    nn[..., 1] -= gy * 2.5
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    normal = nn * 0.5 + 0.5

    def rgba(a):
        return np.concatenate([a, np.ones(a.shape[:2] + (1,), np.float32)], -1)
    return rgba(color.astype(np.float32)), rgba(normal.astype(np.float32)), rgba(glow)


def make_material(name, color, normal=None, glow=None, glow_strength=1.0, rough=0.9):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = color
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    if normal is not None:
        n_img = nt.nodes.new("ShaderNodeTexImage")
        n_img.image = normal
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(n_img.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if glow is not None:
        e = nt.nodes.new("ShaderNodeTexImage")
        e.image = glow
        nt.links.new(e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = glow_strength
    return mat


def materials2(body, stone_parts, light_parts, eyes_ob, wing_dims, tube_dims):
    rng = np.random.default_rng(SEED)
    for name in ("Gargoyle_Sten", "Gargoyle_Sokkel", "Gargoyle_Oejne"):
        old = bpy.data.materials.get(name)
        if old:
            old.name = name + "_fase1"
    body_uvs(body)
    rows, cols = wing_dims
    for ob in stone_parts:
        if ob.name.startswith("Vinge"):
            wing_uvs(ob, WING)
        elif ob.name.startswith("Horn"):
            sides, rings = tube_dims["Horn"]
            tube_uvs(ob, (TUBE[0], TUBE[1] + 512, TUBE[2], 512), sides, rings, 2)
        elif ob.name.startswith("Hale"):
            sides, rings = tube_dims["Hale"]
            tube_uvs(ob, (TUBE[0], TUBE[1], TUBE[2], 512), sides, rings, 1)
    objs = [body] + stone_parts
    color, normal, glow = build_stone(objs, body, rng)
    sten = make_material("Gargoyle_Sten", new_image("T_Gargoyle_Sten", color), new_image("T_Gargoyle_Sten_N", normal, True),
                         glow=new_image("T_Gargoyle_Sten_E", glow), glow_strength=1.6, rough=0.92)
    # Sokkelstenen: lysere, varmere, flisebelagt (512 px).
    rock = load("rock_pitted_mossy_diff_1k.jpg")[..., :3]
    light = stone_tile(rock)
    light = light / max(float(light.mean()), 1e-3) * 0.68 * np.array((1.04, 1.0, 0.94), np.float32)
    light = sample(light, *np.meshgrid((np.arange(512) + 0.5) / 512, (np.arange(512) + 0.5) / 512))
    light = np.concatenate([light, np.ones((512, 512, 1), np.float32)], -1)
    sokkel = make_material("Gargoyle_Sokkel", new_image("T_Gargoyle_Sokkel", light), rough=0.8)
    oejne = bpy.data.materials.new("Gargoyle_Oejne")
    oejne.use_nodes = True
    bsdf = next(n for n in oejne.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.6, 0.05, 0.02, 1)
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.12, 0.04, 1)
    bsdf.inputs["Emission Strength"].default_value = 5.0
    bsdf.inputs["Roughness"].default_value = 0.4
    for ob, mat in [(o, sten) for o in objs] + [(o, sokkel) for o in light_parts] + [(eyes_ob, oejne)]:
        if ob in light_parts:
            world_uvs(ob)
        if ob is eyes_ob:
            me = ob.data
            uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
            for loop in me.loops:
                uv[loop.index].uv = (0.5, 0.5)
        ob.data.materials.clear()
        ob.data.materials.append(mat)
    log("fase 2: materialer Gargoyle_Sten, Gargoyle_Sokkel, Gargoyle_Oejne")


# --- Billeder og positur ---------------------------------------------------------

def apply_pose():
    """Positurer til at se, om vinger og hale går fri: skridt (ben), arme (armene svinget bagud) og slag."""
    a = arm()
    steps = {
        "skridt": {"thigh_l": ("X", -32), "thigh_r": ("X", 26), "calf_l": ("X", 30), "calf_r": ("X", 12)},
        "arme": {"upperarm_l": ("X", 40), "upperarm_r": ("X", 40), "lowerarm_l": ("X", 20), "lowerarm_r": ("X", 20)},
        "slag": {"upperarm_r": ("X", -110), "lowerarm_r": ("X", -30), "upperarm_l": ("X", 35), "spine_02": ("X", 12)},
    }[POSE]
    for name, (axis, deg) in steps.items():
        pb = a.pose.bones[name]
        head = pb.matrix.to_translation()
        rot = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-head)
        pb.matrix = rot @ pb.matrix
        bpy.context.view_layer.update()
    log(f"positur: {POSE}")


def check_overlap():
    """Tæller kroppens trekanter, der skærer vingerne eller halen i den aktuelle positur (efter deformation)."""
    from mathutils.bvhtree import BVHTree
    deps = bpy.context.evaluated_depsgraph_get()

    def tree(ob, keep=None):
        ev = ob.evaluated_get(deps)
        me = ev.to_mesh()
        bm = bmesh.new()
        bm.from_mesh(me)
        bm.transform(ob.matrix_world)
        if keep is not None:
            bm.faces.ensure_lookup_table()
            bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep[f.index]], context="FACES")
        t = BVHTree.FromBMesh(bm)
        bm.free()
        ev.to_mesh_clear()
        return t
    # Kun armenes og benenes flader: ryggen og bækkenet skal vingerne og halen gerne gro ind i.
    src = bpy.data.objects["Krop"]
    names = {g.index: g.name for g in src.vertex_groups}
    limbs = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky", "thigh", "calf", "foot", "ball")

    def dominant(v):
        g = max(v.groups, key=lambda g: g.weight, default=None)
        return names[g.group] if g else ""
    limb_v = [dominant(v).startswith(limbs) for v in src.data.vertices]
    keep = [all(limb_v[i] for i in p.vertices) for p in src.data.polygons]
    body = tree(src, keep)
    ev = src.evaluated_get(deps).to_mesh()
    body_pts = [src.matrix_world @ ev.polygons[i].center for i, k in enumerate(keep) if k]
    src.evaluated_get(deps).to_mesh_clear()
    for ob in bpy.data.objects:
        if ob.type == "MESH" and ob.name.startswith(("Vinge", "Hale")):
            pairs = body.overlap(tree(ob))
            where = sorted({tuple(round(c, 2) for c in body_pts[i]) for i, _ in pairs})[:6] if pairs else []
            log(f"overlap {POSE or 'A'}: {ob.name}: {len(pairs)} par {where}")


def render(prefix):
    import numpy as np
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x, scene.render.resolution_y = 640, 900
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.32, 0.33, 0.36, 1)
    bg.inputs["Strength"].default_value = 0.8
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 3.0
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.3
    scene.collection.objects.link(cam)
    scene.camera = cam
    images = []
    for side, loc, rot in (("front", (0, -4, 1.0), 0), ("back", (0, 4, 1.0), math.pi), ("side", (4, 0, 1.0), math.pi / 2)):
        cam.location = loc
        cam.rotation_euler = (math.radians(90), 0, rot)
        sun.rotation_euler = (math.radians(50), 0, math.radians(25) + rot)
        scene.render.filepath = f"{prefix}_{MODEL}_{side}.png"
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(scene.render.filepath)
        a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
        img.pixels.foreach_get(a)
        images.append(a.reshape(img.size[1], img.size[0], 4))
    sheet = np.concatenate(images, axis=1)
    out = bpy.data.images.new("ark", sheet.shape[1], sheet.shape[0], alpha=True)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = f"{prefix}_{MODEL}.png"
    out.file_format = "PNG"
    out.save()
    log(f"billede: {out.filepath_raw}")


# --- Hovedprogram ----------------------------------------------------------------

STONE = (0.42, 0.42, 0.4)


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(MONSTERS, "monster_base.blend"))
    body = bpy.data.objects["SuperHero_Male"]
    eyes = bpy.data.objects["Eyes"]
    body.name = body.data.name = "Krop"
    decimate(body, 0.72)
    before = [body.matrix_world @ v.co for v in body.data.vertices]
    shape_body(body, eyes)
    follow_body(eyes, body, before)
    head_pts = head_info(body)
    ep = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    eye_z = sum(p.z for p in ep) / len(ep)

    stone = flat_material("Gargoyle_Sten", STONE)
    light = flat_material("Gargoyle_Sokkel", (0.62, 0.6, 0.56))
    glow = flat_material("Gargoyle_Oejne", (1.0, 0.15, 0.05), glow=3.0)
    body.data.materials.clear()
    body.data.materials.append(stone)
    horn = horns(stone, head_pts)
    tusk = tusks(light, head_pts, eye_z)
    glow_ob = eye_glow(glow, eyes)
    claw = claws(light)
    wing_obs = wings(stone)
    tail_ob = tail(stone)
    for name in ("Eyes", "Eyebrows"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    if FASE >= 2:
        materials2(body, [horn, tail_ob] + wing_obs, [tusk, claw], glow_ob, (14, 18), {"Horn": (8, 12), "Hale": (10, 12)})

    parts = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm()]
    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts)} dele, ca. {tris} trekanter: {sorted(o.name for o in parts)}")
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if POSE:
        apply_pose()
    if "--check" in ARGV:
        check_overlap()
    if RENDER:
        render(RENDER)


main()

"""Bygger varulven (Den døde have) ud fra grundfilens Superhero-krop. Se docs/opgaver/varulv-blender.md.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_werewolf.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/werewolf.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--":
    --fase 1       grov form: krop, ulvehoved, ører, klør, hale og manke i flade farver (standard fase 2)
    --render F     gem billeder forfra, bagfra og fra siden som F_werewolf_<side>.png og F_werewolf.png
    --pose P       stil figuren i en positur før billederne (skridt, arme eller slag); gemmes ikke
    --no-save      gem ikke art/monsters/werewolf.blend

Kroppen er grundfilens Superhero-krop, formet om punkt for punkt: bredere skuldre, smal talje, kraftige
lår og arme, overkroppen og hovedet skudt frem og en pukkel over skulderbladene, så figuren ser foroverbøjet
ud, selv om skelettet står oprejst. Skelettet og kroppens vægte røres ikke, så alle animationer passer.
Snude, underkæbe, ører og øjne sidder stift på Head, manken og kammene på nakke og ryg, halen på pelvis;
kløerne følger hver sin fingerknogle.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


MODEL = "werewolf"
FASE = int(arg("--fase", "2"))
RENDER = arg("--render")
POSE = arg("--pose")
SAVE = "--no-save" not in ARGV and not POSE
SEED = 15
# "ulv": fuldt forvandlet, pelsklædt ulv uden bar hud og bukser (standard); "forvandling": halvt menneske, pels i pletter.
VARIANT = arg("--variant", "ulv")
FULL = VARIANT == "ulv"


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

# Hvor meget kroppen tykkes omkring hver knogle: (på tværs, frem/tilbage).
THICK = {
    "pelvis": (1.2, 1.15), "spine_01": (1.08, 1.12), "spine_02": (1.28, 1.18), "spine_03": (1.45, 1.25),
    "neck_01": (1.5, 1.4), "clavicle": (1.45, 1.45), "upperarm": (1.42, 1.42), "lowerarm": (1.5, 1.5),
    "hand": (1.35, 1.35), "thumb": (1.15, 1.15), "index": (1.15, 1.15), "middle": (1.15, 1.15),
    "ring": (1.15, 1.15), "pinky": (1.15, 1.15), "thigh": (1.28, 1.25), "calf": (1.32, 1.32),
    "foot": (1.3, 1.3), "ball": (1.3, 1.3),
}
LEAN = 0.24 if FULL else 0.09      # hvor langt overkroppen skubbes frem (m), målt ved hovedet
DROP = 0.17 if FULL else 0.0      # hvor meget overkroppen sænkes (m) ved hovedet: krumbøjet
ARM_K = 0.3 if FULL else 0.0      # hvor meget længere armene gøres (andel af afstanden fra skulderen)
HEAD_SCALE = 1.3 if FULL else 1.14


if FULL:
    THICK.update({
        "pelvis": (1.2, 1.15), "spine_01": (1.1, 1.12), "spine_02": (1.4, 1.25), "spine_03": (1.62, 1.35),
        "neck_01": (1.8, 1.6), "upperarm": (1.6, 1.6), "lowerarm": (1.62, 1.62), "thigh": (1.42, 1.38),
    })


def thick_of(bone):
    if bone in THICK:
        return THICK[bone]
    return THICK.get(bone.split("_")[0])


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


ARM_BONES = ("upperarm", "lowerarm", "hand", "thumb", "index", "middle", "ring", "pinky")


def arm_stretch(p, side, w=1.0):
    """Armens punkt skubbet længere ud langs armen (kun formen, knoglerne er uændrede): længere arme."""
    if not ARM_K:
        return p.copy()
    sh = bone_world(f"upperarm_{side}")[0]
    axis = (bone_world(f"lowerarm_{side}")[1] - sh).normalized()
    s = max(0.0, (p - sh).dot(axis))
    return p + axis * (ARM_K * s * w)


def body_shift(p):
    """Samme fremskub og sænkning af overkroppen som shape_body giver kroppens punkter (til dele på armene)."""
    lean = smooth01(1.0, 1.75, p.z)
    return p + Vector((0.0, -LEAN * lean, -DROP * lean))


def head_center(body):
    names = {g.index: g.name for g in body.vertex_groups}
    pts = [body.matrix_world @ v.co for v in body.data.vertices
           if any(names[g.group] == "Head" and g.weight > 0.5 for g in v.groups)]
    return sum(pts, Vector()) / len(pts)


def shape_body(body):
    """Former Superhero-kroppen om til en bred, foroverbøjet varulv (kun punkterne; vægtene bliver)."""
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    names = {g.index: g.name for g in body.vertex_groups}
    hc = head_center(body)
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
        # Længere arme: mesh'en strækkes ud langs armen i forhold til vægten på armens knogler.
        wa = sum(w for n, w in ws.items() if n.startswith(ARM_BONES)) / total
        if wa > 0.0 and ARM_K:
            q = arm_stretch(q, "l" if p.x > 0 else "r", wa)
        # Smal talje: spine_01 og nederst på spine_02 trækkes ind (kun på tværs).
        waist = smooth01(1.3, 1.1, q.z) * smooth01(0.98, 1.1, q.z)
        q.x *= 1.0 - 0.1 * waist
        # Pukkel: skuldrene løftes og skubbes frem, nakken sænkes ned mellem dem.
        trap = math.exp(-((q.z - 1.5) / 0.1) ** 2) * min(1.0, abs(q.x) / 0.1) * (1 if abs(q.x) < 0.3 else 0)
        q.z += 0.05 * trap * (1.0 if q.y > -0.02 else 0.4)
        # Foroverbøjet: alt over livet skubbes frem (jo højere, jo længere), hovedet lidt mere.
        lean = smooth01(1.0, 1.75, q.z)
        q.y -= LEAN * lean
        q.z -= DROP * lean
        q.z -= 0.07 * smooth01(1.5, 1.75, q.z) * wtorso
        if wh > 0.01:
            r = q - hc
            r *= 1.0 + (HEAD_SCALE - 1.0) * wh
            q = hc + r
            q.y -= 0.03 * wh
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
    return [body.matrix_world @ v.co for v in body.data.vertices
            if any(names[g.group] == "Head" and g.weight > 0.6 for g in v.groups)]


RINGS = 9
SIDES = 10
MUZZLE = {
    # navn: (z0, z1, længde, radier, klemning) – z målt fra øjnenes højde
    "Snude": (-0.055, -0.09, 0.12, [0.062, 0.058, 0.05, 0.042, 0.036, 0.031, 0.028], 0.78),
    "Kaeve": (-0.115, -0.19, 0.095, [0.052, 0.048, 0.04, 0.034, 0.028, 0.024], 0.6),
}
if FULL:
    MUZZLE = {
        "Snude": (-0.07, -0.115, 0.23, [0.085, 0.08, 0.07, 0.058, 0.047, 0.04, 0.036], 0.75),
        "Kaeve": (-0.14, -0.235, 0.18, [0.068, 0.063, 0.054, 0.044, 0.036, 0.03], 0.6),
    }


def muzzle_path(name, head_pts, eye_z):
    fy = min(p.y for p in head_pts)
    z0, z1, ylen, radii, squash = MUZZLE[name]
    n = RINGS
    radii = [np.interp(i / (n - 1), np.linspace(0, 1, len(radii)), radii) for i in range(n)]
    path = [Vector((0, (fy + 0.06) - ylen * i / (n - 1), eye_z + z0 + (z1 - z0) * i / (n - 1))) for i in range(n)]
    return path, radii, squash


def muzzle(mat, head_pts, eye_z):
    """Aflang snude (overkæben) og en åben underkæbe, begge stift på Head."""
    out = []
    for name in MUZZLE:
        path, radii, squash = muzzle_path(name, head_pts, eye_z)
        v, f = tube(path, radii, sides=SIDES, squash=squash, tip=False)
        ob = new_object(name, v, f, mat)
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(ob.data)
        bm.free()
        rigid(ob, "Head")
        out.append(ob)
    return out


def teeth(mat, head_pts, eye_z):
    """Hugtænder og tænder langs overkæbens underkant og underkæbens overkant (stift på Head)."""
    b = Builder()
    for name, sgn in (("Snude", -1), ("Kaeve", 1)):
        path, radii, squash = muzzle_path(name, head_pts, eye_z)
        n = len(path)
        for k, t in enumerate((0.35, 0.5, 0.65, 0.8, 0.95)):
            fi = t * (n - 1)
            i = min(int(fi), n - 2)
            fr = fi - i
            p = path[i].lerp(path[i + 1], fr)
            r = radii[i] * (1 - fr) + radii[i + 1] * fr
            canine = k == 3
            for sx in (-1, 1):
                base = p + Vector((sx * r * 0.72, 0, sgn * r * squash * 0.78))
                v, f = cone(base, Vector((-sx * 0.05, -0.12, sgn * 1.0)), 0.0085 if canine else 0.006,
                            0.05 if canine else 0.024, sides=4)
                b.add(v, f)
        # fortænder på tværs foran
        p, r = path[-1], radii[-1]
        for dx in (-0.45, 0.0, 0.45):
            base = p + Vector((dx * r, 0.0, sgn * r * squash * 0.8))
            v, f = cone(base, Vector((0, -0.1, sgn * 1.0)), 0.005, 0.018, sides=4)
            b.add(v, f)
    ob = b.build("Taender", mat, smooth=False)
    rigid(ob, "Head")
    return ob


def ears(mat, head_pts):
    """To høje, spidse ører bagud og opad (stift på Head)."""
    top = max(p.z for p in head_pts)
    cy = sum(p.y for p in head_pts) / len(head_pts)
    b = Builder()
    for sx in (-1, 1):
        base = Vector((sx * 0.085, cy + 0.0, top - 0.055))
        v, f = cone(base, Vector((sx * 0.38, 0.22, 1.0)), 0.04 if FULL else 0.034, 0.2 if FULL else 0.15, sides=4, bend=Vector((-sx * 0.4, 0, 0)))
        b.add(v, f)
    ob = b.build("Oerer", mat, smooth=False)
    outward(ob, lambda c: Vector((c.x * 0.4, cy, top - 0.08)))
    rigid(ob, "Head")
    return ob


EYE_RX, EYE_RZ, EYE_BULGE = 0.034, 0.02, 0.008


def eye_glow(mat, eyes, body):
    """Gule, skrå øjne foran på hovedet (eget materiale)."""
    ep = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    skin = [body.matrix_world @ v.co for v in body.data.vertices]
    b = Builder()
    for sx in (-1, 1):
        side = [p for p in ep if p.x * sx > 0]
        c = sum(side, Vector()) / len(side)
        near = [q for q in skin if math.hypot(q.x - c.x, q.z - c.z) < 0.02 and q.y < c.y + 0.04]
        c.y = min(q.y for q in near) - 0.004
        n = 16
        tilt = -sx * 0.45
        # En lille bule (midt, midterring, kant) med plads til iris, pupil og blodårer i teksturen.
        verts = [c + Vector((0, -EYE_BULGE, 0))]
        for scale, dy in ((0.6, -EYE_BULGE * 0.55), (1.0, 0.0)):
            for k in range(n):
                a = 2 * math.pi * k / n
                x, z = math.cos(a) * EYE_RX * scale, math.sin(a) * EYE_RZ * scale
                verts.append(c + Vector((x * math.cos(tilt) - z * math.sin(tilt), dy, x * math.sin(tilt) + z * math.cos(tilt))))
        faces = [(0, 1 + (k + 1) % n, 1 + k) for k in range(n)]
        faces += [(1 + k, 1 + (k + 1) % n, 1 + n + (k + 1) % n, 1 + n + k) for k in range(n)]
        b.add(verts, faces)
    ob = b.build("Oejne", mat, smooth=False)
    outward(ob, lambda c: c + Vector((0, 1, 0)))
    rigid(ob, "Head")
    return ob


def claws(mat):
    """Lange klør på fingrene (hver følger sin knogle) og tykke klør på tæerne (ball)."""
    b = Builder()
    for side in ("l", "r"):
        for finger in ("thumb", "index", "middle", "ring", "pinky"):
            h, t = bone_world(f"{finger}_03_{side}")
            d = (t - h).normalized()
            t = body_shift(arm_stretch(t, side))
            r = 0.011 if finger == "thumb" else 0.0095
            v, f = cone(t - d * 0.012, d, r, 0.045, bend=Vector((0, 0, -1)))
            b.add(v, f, group=f"{finger}_03_{side}")
        h, t = bone_world(f"ball_{side}")
        for dx in (-0.034, 0.0, 0.034):
            base = Vector((t.x + dx, t.y + 0.02, 0.03))
            v, f = cone(base, Vector((dx * 2, -1, -0.3)), 0.016, 0.055, bend=Vector((0, 0, -1)))
            b.add(v, f, group=f"ball_{side}")
    ob = b.build("Kloer", mat, smooth=False)
    for i, g in enumerate(b.groups):
        grp = ob.vertex_groups.get(g) or ob.vertex_groups.new(name=g)
        grp.add([i], 1.0, "REPLACE")
    bind(ob)
    return ob


def tail(mat):
    """Busket hale (ca. 0,7 m), tæt på kroppen (stift på pelvis)."""
    p0, p1, p2, p3 = Vector((0, 0.12, 0.98)), Vector((0, 0.3, 0.95)), Vector((0, 0.38, 0.75)), Vector((0, 0.36, 0.38))
    n = 12
    path = [bezier(p0, p1, p2, p3, i / (n - 1)) for i in range(n)]
    radii = [0.035 + 0.075 * math.sin(math.pi * (0.15 + 0.7 * i / (n - 1))) ** 0.8 * (1 - 0.35 * i / (n - 1)) for i in range(n)]
    v, f = tube(path, radii, sides=10, squash=0.9)
    ob = new_object("Hale", v, f, mat)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    rigid(ob, "pelvis")
    return ob


def surf_y(pts, x, z, front):
    """Kroppens forside (mindste y) eller bagside (største y) ved (x, z)."""
    ys = [p.y for p in pts if abs(p.x - x) < 0.03 and abs(p.z - z) < 0.03]
    if not ys:
        return None
    return min(ys) if front else max(ys)


def along(bone, t):
    h, e = bone_world(bone)
    p = h + (e - h) * t
    if bone.startswith(ARM_BONES):
        p = body_shift(arm_stretch(p, bone[-1]))
    return p


def fur_cones(name, bone, specs, mat, sides=5):
    """specs: [(base, retning, radius, længde)] -> ét objekt med kegler, stift på bone."""
    b = Builder()
    for base, d, r, ln in specs:
        v, f = cone(base, d, r, ln, sides=sides, bend=Vector((0, 0, -1)))
        b.add(v, f)
    ob = b.build(name, mat, smooth=False)
    rigid(ob, bone)
    return ob


def fur_parts(mat, body_pts):
    """Kamme og skudder af kegler: manke, rygkam, bryst, underarme, overarme og lår (hver stift på sin knogle)."""
    out = []
    rng = random.Random(SEED)

    def jit(a=0.25):
        return Vector((rng.uniform(-a, a), rng.uniform(-a, a), rng.uniform(-a, a)))

    # Manke (nakken) og rygkam, i to rækker og med små tilfældige udsving.
    for name, bone, zs, ln, rad in (
        ("Manke", "neck_01", (1.78, 1.71, 1.64, 1.57), 0.12, 0.03),
        ("Ryg", "spine_03", (1.5, 1.43, 1.36, 1.32), 0.14, 0.034),
        ("Ryg2", "spine_02", (1.27, 1.2), 0.1, 0.03),
    ):
        specs = []
        for z in zs:
            for sx in (-0.07, 0.0, 0.07):
                y = surf_y(body_pts, sx, z, False)
                if y is None:
                    continue
                d = Vector((sx * 3.0, 0.9, 0.55)) + jit()
                specs.append((Vector((sx, y - 0.02, z)), d, rad, ln * rng.uniform(0.8, 1.2) * (1 - 0.3 * abs(sx) / 0.085)))
        if specs:
            out.append(fur_cones(name, bone, specs, mat))
    for sx, side in ((1, "l"), (-1, "r")):
        # Underarmenes kam på bagsiden, bøjet mod hånden.
        h, e = bone_world(f"lowerarm_{side}")
        axis = (e - h).normalized()
        specs = []
        for t in (0.12, 0.3, 0.48, 0.66, 0.84):
            for off in (-0.028, 0.028):
                p = along(f"lowerarm_{side}", t) + Vector((off * 0.8, 0.052, 0.0))
                specs.append((p, Vector((0, 0.75, 0)) + axis * 0.9 + jit(0.15), 0.026, 0.1 * (1 - 0.3 * t)))
        out.append(fur_cones(f"KamArm_{side}", f"lowerarm_{side}", specs, mat))
    if FULL:
        specs = []
        for z in (1.4, 1.34, 1.28):
            for sx in (-0.1, -0.05, 0.0, 0.05, 0.1):
                y = surf_y(body_pts, sx, z, True)
                if y is not None:
                    specs.append((Vector((sx, y + 0.02, z)), Vector((sx * 3.0, -0.8, -0.7)) + jit(0.15), 0.028, 0.1))
        if specs:
            out.append(fur_cones("Bryst", "spine_03", specs, mat))
        for sx, side in ((1, "l"), (-1, "r")):
            specs = [(along(f"upperarm_{side}", t) + Vector((0, 0.06, 0.07)), Vector((sx * 0.3, 0.6, 0.8)) + jit(0.15), 0.032, 0.11)
                     for t in (0.15, 0.4, 0.65)]
            out.append(fur_cones(f"KamOver_{side}", f"upperarm_{side}", specs, mat))
            specs = []
            for t in (0.5, 0.65, 0.8, 0.93):
                specs.append((along(f"thigh_{side}", t) + Vector((sx * 0.105, 0.015, 0.0)), Vector((sx * 0.9, 0.3, -0.45)) + jit(0.15), 0.032, 0.11))
                specs.append((along(f"thigh_{side}", t) + Vector((sx * 0.01, 0.1, 0.0)), Vector((sx * 0.1, 0.9, -0.4)) + jit(0.15), 0.03, 0.09))
            out.append(fur_cones(f"KamLaar_{side}", f"thigh_{side}", specs, mat))
    return out


def boundary_tufts(body, mat, limit=150):
    """Små skud af pels langs kanten mellem pels og bar hud (stift på den nærmeste knogle): pelsen skyder frem."""
    rng = random.Random(SEED + 1)
    names = {g.index: g.name for g in body.vertex_groups}
    mw = body.matrix_world
    nw = mw.to_3x3()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.normal_update()
    bm.faces.ensure_lookup_table()
    edges = []
    for e in bm.edges:
        if len(e.link_faces) != 2:
            continue
        a, b = e.link_faces
        if a.material_index == b.material_index:
            continue
        fur, skin = (a, b) if a.material_index == 0 else (b, a)
        edges.append((e, fur, skin))
    rng.shuffle(edges)
    per_bone = {}
    for e, fur, skin in edges[:limit]:
        v = e.verts[0]
        wv = body.data.vertices[v.index].groups
        g = max(wv, key=lambda g: g.weight, default=None)
        bone = names[g.group] if g else "spine_03"
        if bone not in arm().data.bones or bone.endswith("_leaf_l") or bone.endswith("_leaf_r"):
            continue
        mid = mw @ ((e.verts[0].co + e.verts[1].co) / 2)
        n = (nw @ (fur.normal + skin.normal)).normalized()
        away = (mw @ skin.calc_center_median()) - (mw @ fur.calc_center_median())
        d = n * 0.8 + away.normalized() * 0.45 + Vector((rng.uniform(-.2, .2), rng.uniform(-.2, .2), rng.uniform(-.2, .2)))
        per_bone.setdefault(bone, []).append((mid - n * 0.004, d, 0.011, rng.uniform(0.045, 0.085)))
    bm.free()
    out = []
    for bone, specs in per_bone.items():
        out.append(fur_cones(f"Skud_{bone}", bone, specs, mat, sides=4))
    return out


def is_fur(c, n):
    if FULL:
        return True
    """Pelsen breder sig i pletter (ryg, skuldre, underarme, underben og nakke); resten er bar hud. Kanterne er ujævne."""
    jag = 0.05 * math.sin(37 * c.x + 19 * c.z) + 0.04 * math.sin(53 * c.z - 29 * c.x)
    back = n.y > 0.15 + jag and 1.05 < c.z < 1.62
    shoulders = c.z > 1.36 + jag and abs(c.x) > 0.19 and n.z > -0.2
    forearms = abs(c.x) > 0.43 + jag
    shins = c.z < 0.5 + jag
    crown = c.z > 1.68 + jag and n.y > -0.2
    return back or shoulders or forearms or shins or crown


def assign_patches(body):
    """Pels (slot 0) i pletter, bar hud (slot 1) ellers."""
    mw = body.matrix_world
    nw = mw.to_3x3()
    count = 0
    for p in body.data.polygons:
        fur = is_fur(mw @ p.center, (nw @ p.normal).normalized())
        p.material_index = 0 if fur else 1
        count += fur
    return count


def cheek_ruff(mat, head_pts, eye_z):
    """Tykt kindhår: kegler fra kinderne bagud og udad (stift på Head), så hovedet bliver bredt og ulveagtigt."""
    cy = sum(p.y for p in head_pts) / len(head_pts)
    wid = max(abs(p.x) for p in head_pts)
    rng = random.Random(SEED + 2)
    specs = []
    for sx in (-1, 1):
        for dz in (0.0, -0.045, -0.09, -0.13):
            for dy in (-0.01, 0.03):
                base = Vector((sx * (wid - 0.012), cy + dy, eye_z + dz))
                d = Vector((sx * 0.9, 0.65, -0.25 + rng.uniform(-0.15, 0.15)))
                specs.append((base, d, 0.022, 0.1 + 0.04 * rng.random()))
    return fur_cones("Kindhaar", "Head", specs, mat)


def trousers(body, mat):
    """Revne, korte bukser: en skal af Superhero-kroppens flade fra livet til et flosset knæsnit (blød binding, vægte kopieret)."""
    names = {g.index: g.name for g in body.vertex_groups}
    pants = body.copy()
    pants.data = body.data.copy()
    bpy.context.scene.collection.objects.link(pants)
    pants.name = pants.data.name = "Bukser"
    bm = bmesh.new()
    bm.from_mesh(pants.data)
    bm.normal_update()
    mw = pants.matrix_world

    def dom(v):
        g = max(pants.data.vertices[v.index].groups, key=lambda g: g.weight, default=None)
        return names[g.group] if g else ""

    def hem(x, y):
        return (0.8 + 0.05 * math.sin(41 * x + 13 * y) + 0.04 * math.sin(67 * y - 29 * x)
                - 0.1 * max(0.0, math.sin(110 * x + 7 * y) - 0.7) * 3.3
                + 0.05 * max(0.0, math.sin(53 * x - 61 * y)))

    drop = []
    for f in bm.faces:
        c = mw @ f.calc_center_median()
        ok = (0.0 < c.z < 1.03 and c.z > hem(c.x, c.y) and not (abs(c.x) < 0.035 and c.z < 0.93)
              and all(dom(v).startswith(("pelvis", "thigh", "spine_01")) for v in f.verts))
        if not ok:
            drop.append(f)
    bmesh.ops.delete(bm, geom=drop, context="FACES")
    for v in bm.verts:
        v.co += v.normal * 0.014
    bm.to_mesh(pants.data)
    bm.free()
    pants.data.materials.clear()
    pants.data.materials.append(mat)
    return pants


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
    cam.data.ortho_scale = 2.4
    scene.collection.objects.link(cam)
    scene.camera = cam
    images = []
    zc = 1.66 if "--head" in ARGV else 1.0
    if "--head" in ARGV:
        cam.data.ortho_scale = 0.5
    for side, loc, rot in (("front", (0, -4, zc), 0), ("back", (0, 4, zc), math.pi), ("side", (4, 0, zc), math.pi / 2)):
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


# --- Fase 2: tekstur og præcis 3 materialer -------------------------------------------
# Varulv_Pels: ét atlas på 1024 px. Kroppens UV'er (Superhero-kroppens) ligger i BODY, kegler, ører og hale i
# STRIP (stribet pels), de revne bukser i CLOTH. Pelsen er selvbygget (striber og skud af støj fra et fast frø)
# og dækker alt undtagen maven og det nederste af brystet; oven på kommer lys og skygge fra Superhero-teksturen
# (muskler), snavs, mørke hulninger og en lysere grå kam på brystet.
# Varulv_Hud: den bare, rynkede hud på maven (BELLY), snuden og underkæben (SNUDE, JAW) og elfenben til tænder
# og klør (IVORY), alle med blod. Varulv_Oejne: gul og selvlysende.

import numpy as np

ATLAS = 1024
BODY = (0, 256, 768, 768)
STRIP = (0, 0, 768, 256)
CLOTH = (768, 0, 256, 1024)
H_BELLY = (0, 0, 512, 512)
H_SNOUT = (512, 0, 512, 256)
H_JAW = (512, 256, 512, 256)
H_IVORY = (0, 512, 512, 512)

def img_array(img):
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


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



def streaks(h, w, cx, cy, rng):
    """Støj, der varierer hurtigt på tværs (cx celler) og langsomt på langs (cy celler): pelsens striber."""
    g = rng.random((cy + 1, cx + 1))
    ys, xs = np.linspace(0, cy, h, endpoint=False), np.linspace(0, cx, w, endpoint=False)
    y0, x0 = ys.astype(int), xs.astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
    a, b = g[y0[:, None], x0[None, :]], g[y0[:, None], x0[None, :] + 1]
    c, d = g[y0[:, None] + 1, x0[None, :]], g[y0[:, None] + 1, x0[None, :] + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def vertex_props(ob):
    """Pr. punkt: hulning (+) / kant (-), kamen på brystet og nedre del af benene (snavs)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    bm.normal_update()
    n = len(bm.verts)
    cav, chest, low = np.zeros(n), np.zeros(n), np.zeros(n)
    for v in bm.verts:
        if v.link_edges:
            avg = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)
            el = sum(e.calc_length() for e in v.link_edges) / len(v.link_edges)
            cav[v.index] = v.normal.dot(avg - v.co) / max(el, 1e-4)
        p = v.co
        chest[v.index] = (smooth01(1.28, 1.34, p.z) * smooth01(1.55, 1.46, p.z)
                          * math.exp(-(p.x / 0.2) ** 2) * (1.0 if v.normal.y < -0.1 else 0.0))
        low[v.index] = smooth01(0.5, 0.05, p.z)
    bm.free()
    return cav, chest, low


def paint_pelt(body, rng):
    """Pelsatlas (farve og normalkort)."""
    H = W = ATLAS
    dark = np.array((0.1, 0.09, 0.085), np.float32)
    mid = np.array((0.29, 0.25, 0.2), np.float32)
    lite = np.array((0.55, 0.54, 0.5), np.float32)
    # Vridte, næsten ensartede skud: støjen forskydes af anden støj, så der ikke opstår lodrette linjer.
    yy0, xx0 = np.mgrid[0:H, 0:W]
    wx = (fbm(H, W, 7, rng) - 0.5) * 90.0
    wy = (fbm(H, W, 6, rng) - 0.5) * 90.0
    warp = lambda a: a[np.clip((yy0 + wy).astype(int), 0, H - 1), np.clip((xx0 + wx).astype(int), 0, W - 1)]
    s_fine = warp(0.55 * streaks(H, W, 260, 90, rng) + 0.45 * fbm(H, W, 90, rng, octaves=2))
    s_mid = warp(0.5 * streaks(H, W, 70, 30, rng) + 0.5 * fbm(H, W, 28, rng))
    blot = fbm(H, W, 5, rng)
    color = mix(dark, mid, smoothstep(0.2, 0.8, s_mid * 0.55 + s_fine * 0.55))
    color = mix(color, lite * 0.75, smoothstep(0.8, 0.93, s_fine) * 0.5)
    color = mix(color, np.array((0.14, 0.1, 0.07), np.float32), smoothstep(0.55, 0.75, blot) * 0.6)
    # Sammenklistrede pletter af snavs og størknet blod.
    clot = smoothstep(0.7, 0.78, fbm(H, W, 12, rng))
    color = mix(color, np.array((0.2, 0.04, 0.03), np.float32), clot * 0.4)
    height = s_fine * 0.65 + s_mid * 0.35

    # Kroppens lys og skygge (muskler) fra Superhero-teksturen og dens normalkort.
    sh = bpy.data.materials.get("MI_Superhero_Male")
    imgs = {}
    for node in sh.node_tree.nodes:
        if node.type == "TEX_IMAGE":
            kind = [l.to_node.type for l in node.outputs["Color"].links]
            imgs["normal" if "NORMAL_MAP" in kind else "rough" if "SEPARATE_COLOR" in kind else "color"] = node.image
    x0, y0, w, h = BODY
    us = (np.arange(w) + 0.5)[None, :] / w + np.zeros((h, 1))
    vs = (np.arange(h) + 0.5)[:, None] / h + np.zeros((1, w))
    shade = lum(sample(img_array(imgs["color"]), us, vs)[..., :3])
    shade = shade / max(float(np.percentile(shade, 70)), 1e-3)
    color[y0:y0 + h, x0:x0 + w] *= np.clip(0.6 + 0.4 * shade, 0.5, 1.15)[..., None]

    # Geometrien: hulninger (mørke), brystets lysere kam, snavset nederst på benene.
    geo = raster([body], lambda ob: np.stack(vertex_props(ob), -1))
    cav = smoothstep(0.03, 0.22, np.clip(geo[..., 0], -1, 1))
    chest, low = geo[..., 1], geo[..., 2]
    color = color * (1 - 0.4 * cav)[..., None]
    comb = mix(lite * 0.9, lite * 1.25, s_fine)
    color = mix(color, comb, smoothstep(0.1, 0.6, chest) * 0.85)
    color = mix(color, np.array((0.07, 0.05, 0.035), np.float32), low * smoothstep(0.35, 0.6, blot) * 0.8)
    # Blodpletter på brystets kam.
    blood = smoothstep(0.66, 0.74, fbm(H, W, 16, rng)) * smoothstep(0.05, 0.4, chest)
    color = mix(color, np.array((0.2, 0.02, 0.02), np.float32), blood * 0.8)

    # De revne bukser (CLOTH): mørkt, groft vævet stof med fedt, støv og huller af slid.
    cx0, cy0, cw, ch = CLOTH
    yy, xx = np.mgrid[0:ch, 0:cw]
    grain = 0.6 * fbm(ch, cw, 70, rng, octaves=2) + 0.4 * fbm(ch, cw, 150, rng, octaves=1)
    weave = grain
    dirt = fbm(ch, cw, 6, rng)
    cloth = mix(np.array((0.2, 0.18, 0.14), np.float32), np.array((0.42, 0.36, 0.27), np.float32), weave * 0.55 + dirt * 0.45)
    cloth = mix(cloth, np.array((0.2, 0.025, 0.02), np.float32), smoothstep(0.66, 0.74, fbm(ch, cw, 5, rng)) * 0.6)
    color[cy0:cy0 + ch, cx0:cx0 + cw] = cloth
    height[cy0:cy0 + ch, cx0:cx0 + cw] = weave * 0.6

    # Normalkort: pelsens striber (og stoffets væv) som små kamme; i BODY lagt oven på Superhero-normalerne.
    gy, gx = np.gradient(height)
    nn = np.stack([-gx * 3.0, -gy * 3.0, np.ones_like(height)], -1)
    body_n = sample(img_array(imgs["normal"]), us, vs)[..., :3] * 2 - 1
    nn[y0:y0 + h, x0:x0 + w, 0] += body_n[..., 0]
    nn[y0:y0 + h, x0:x0 + w, 1] += body_n[..., 1]
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    normal = nn * 0.5 + 0.5

    def rgba(a):
        return np.concatenate([a, np.ones(a.shape[:2] + (1,), np.float32)], -1)
    return rgba(color.astype(np.float32)), rgba(normal.astype(np.float32))


def belly_margin(x, z):
    """Hvor langt (m) et punkt ligger inde i den bare mave; negativt udenfor. Kanten er ujævn."""
    jag = 0.014 * np.sin(71 * x + 23 * z) + 0.01 * np.sin(37 * z - 53 * x)
    return np.minimum(np.minimum(0.15 + 0.08 * (z - 1.0) - np.abs(x), z - 1.0), 1.3 - z) + jag


def paint_skin(rng):
    """Hudatlas: rynket, bleg hud (maven), læderagtig snude og kæbe, elfenben, blod."""
    H = W = ATLAS
    out = np.zeros((H, W, 3), np.float32)

    def wrinkled(h, w, base, dark_amt, seed_cells):
        n = fbm(h, w, seed_cells, rng)
        ridged = 1 - np.abs(2 * fbm(h, w, seed_cells * 2, rng, octaves=3) - 1)
        c = mix(np.array(base, np.float32) * 0.85, np.array(base, np.float32) * 1.15, n)
        return c * (1 - dark_amt * smoothstep(0.86, 0.97, ridged))[..., None]

    def blood(c, h, w, amount, bias=None):
        m = smoothstep(0.62, 0.72, fbm(h, w, 7, rng))
        if bias is not None:
            m = np.clip(m * 0.5 + bias, 0, 1) * smoothstep(0.3, 0.5, fbm(h, w, 9, rng) + bias * 0.5)
        return mix(c, np.array((0.28, 0.03, 0.025), np.float32), m * amount)

    x0, y0, w, h = H_BELLY
    out[...] = np.array((0.5, 0.4, 0.36), np.float32)
    # Bar hud: bleg, rynket, med blodige revner, hvor pelsen trænger igennem, og spredte hårstubbe.
    xs = (np.arange(w) + 0.5) / w
    ys = (np.arange(h) + 0.5) / h
    skin = wrinkled(h, w, (0.58, 0.46, 0.42), 0.5, 10)
    ridge = 1 - np.abs(2 * fbm(h, w, 12, rng, octaves=4) - 1)
    cracks = smoothstep(0.972, 0.992, ridge)
    deep = smoothstep(0.985, 0.998, 1 - np.abs(2 * fbm(h, w, 7, rng, octaves=3) - 1))
    skin = skin * (1 - 0.3 * smoothstep(0.55, 0.7, fbm(h, w, 5, rng)))[..., None]   # blålige blodudtrædninger
    skin = mix(skin, np.array((0.36, 0.07, 0.06), np.float32), np.maximum(cracks * 0.4, deep * 0.55))
    stubble = smoothstep(0.6, 0.72, fbm(h, w, 40, rng, octaves=3)) * 0.5
    skin = mix(skin, np.array((0.14, 0.11, 0.09), np.float32), stubble * 0.7)
    belly = blood(skin, h, w, 0.3)
    out[y0:y0 + h, x0:x0 + w] = belly
    for region, ymax in ((H_SNOUT, 0.0), (H_JAW, 0.0)):
        x0, y0, w, h = region
        v = (np.arange(h)[:, None] + 0.5) / h + np.zeros((1, w))
        base = wrinkled(h, w, (0.27, 0.2, 0.19), 0.45, 8)
        # Rundt om kanten foran (tippen er v = 1) og som drypper bagud: blod ved snuden.
        out[y0:y0 + h, x0:x0 + w] = blood(base, h, w, 0.7, bias=smoothstep(0.6, 1.0, v) * 0.5)
    x0, y0, w, h = H_IVORY
    n = fbm(h, w, 6, rng)
    out[y0:y0 + h, x0:x0 + w] = mix(np.array((0.78, 0.72, 0.58), np.float32), np.array((0.58, 0.5, 0.36), np.float32), n)
    return np.concatenate([out, np.ones((H, W, 1), np.float32)], -1)


def planar_uvs(ob, region, fn):
    """UV fra en funktion af verdenspunktet: fn(p) -> (s, t) i 0-1, lagt i region."""
    me = ob.data
    uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    mw = ob.matrix_world
    for loop in me.loops:
        p = mw @ me.vertices[loop.vertex_index].co
        s, t = fn(p)
        uv[loop.index].uv = region_uv(region, min(max(s, 0.0), 1.0), min(max(t, 0.0), 1.0))


def const_uvs(ob, region):
    planar_uvs(ob, region, lambda p: (0.5, 0.5))


def strip_uvs(ob):
    planar_uvs(ob, STRIP, lambda p: (p.x * 1.2 + p.y * 0.9 + 0.3, p.z * 0.45 + p.y * 0.3))


def paint_eye(rng, res=512):
    """Blodskudt øje: gullig, åreramt øjenhvide, gul iris med mørk ring og lodret pupil. Giver farve og glød."""
    ys, xs = np.mgrid[0:res, 0:res]
    x = (xs + 0.5) / res * 2 - 1
    y = (ys + 0.5) / res * 2 - 1
    r = np.hypot(x, y)
    theta = np.arctan2(y, x)
    ti = ((theta + math.pi) / (2 * math.pi) * (res - 1)).astype(int)
    ri = (np.clip(r, 0, 1) * (res - 1)).astype(int)
    polar = streaks(res, res, 56, 6, rng)[ri, ti]           # [radius, vinkel]: årer, der løber ud mod kanten
    polar2 = streaks(res, res, 120, 12, rng)[ri, ti]
    veins = np.maximum(smoothstep(0.86, 0.95, 1 - np.abs(2 * polar - 1)), smoothstep(0.9, 0.97, 1 - np.abs(2 * polar2 - 1)) * 0.7)
    veins *= smoothstep(0.5, 0.78, r)
    white = mix(np.array((0.88, 0.8, 0.58), np.float32), np.array((0.8, 0.45, 0.3), np.float32), smoothstep(0.55, 1.0, r) * 0.7)
    white = mix(white, np.array((0.62, 0.05, 0.04), np.float32), np.clip(veins, 0, 1) * 0.9)
    white = mix(white, np.array((0.45, 0.03, 0.03), np.float32), smoothstep(0.88, 1.0, r) * 0.7)
    # Iris: gul, med orange stråler ind mod pupillen og en mørk ring ved kanten.
    spokes = streaks(res, res, 60, 3, rng)[ri, ti]
    iris = mix(np.array((1.0, 0.8, 0.06), np.float32), np.array((0.9, 0.32, 0.03), np.float32), smoothstep(0.35, 0.85, spokes) * (1 - smoothstep(0.1, 0.5, r)))
    iris = mix(iris, np.array((0.35, 0.18, 0.02), np.float32), smoothstep(0.46, 0.58, r) * 0.8)
    color = mix(white, iris, 1 - smoothstep(0.54, 0.6, r))
    pupil = np.clip(1 - ((x / 0.1) ** 2 + (y / 0.34) ** 2), 0, 1)
    pupil = smoothstep(0.0, 0.25, pupil)
    color = mix(color, np.array((0.01, 0.0, 0.0), np.float32), pupil)
    outside = smoothstep(0.97, 1.0, r)
    color = mix(color, np.array((0.2, 0.02, 0.02), np.float32), outside)
    glow = np.zeros_like(color)
    glow += iris * (1 - smoothstep(0.54, 0.6, r))[..., None] * (1 - pupil)[..., None]
    glow += np.array((0.6, 0.05, 0.03), np.float32) * (veins * (1 - smoothstep(0.54, 0.6, r)) * 0 + 0.0)[..., None]
    glow += white * 0.12 * smoothstep(0.54, 0.6, r)[..., None] * (1 - outside)[..., None]
    rgba = lambda a: np.concatenate([a, np.ones(a.shape[:2] + (1,), np.float32)], -1).astype(np.float32)
    return rgba(color), rgba(glow)


def eye_uvs(ob):
    """UV rundt om hvert øjes midte (ellipsen bliver til en cirkel i teksturen), med den skrå drejning fjernet."""
    me = ob.data
    uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    mw = ob.matrix_world
    pts = [mw @ v.co for v in me.vertices]
    centers = {}
    for sx in (-1, 1):
        side = [p for p in pts if p.x * sx > 0]
        centers[sx] = sum(side, Vector()) / len(side)
    for loop in me.loops:
        p = pts[loop.vertex_index]
        sx = 1 if p.x > 0 else -1
        c, tilt = centers[sx], -sx * 0.45
        dx, dz = p.x - c.x, p.z - c.z
        xr = dx * math.cos(tilt) + dz * math.sin(tilt)
        zr = -dx * math.sin(tilt) + dz * math.cos(tilt)
        uv[loop.index].uv = (min(max(0.5 + xr / (2 * EYE_RX), 0.0), 1.0), min(max(0.5 + zr / (2 * EYE_RZ), 0.0), 1.0))


def make_pelt_hud_oejne(body, pelt_parts, ivory_parts, jaw_parts, pants, eyes_ob):
    rng = np.random.default_rng(SEED)
    for name in ("Varulv_Pels", "Varulv_Hud", "Varulv_Oejne"):
        old = bpy.data.materials.get(name)
        if old:
            old.name = name + "_fase1"
    body_uvs(body)
    color, normal = paint_pelt(body, rng)           # rasteren bruger kroppens UV, før maveflækkerne flyttes
    pels = make_material("Varulv_Pels", new_image("T_Varulv_Pels", color), new_image("T_Varulv_Pels_N", normal, True), rough=0.95)
    hud = make_material("Varulv_Hud", new_image("T_Varulv_Hud", paint_skin(rng)), rough=0.6)
    eye_col, eye_glow_tex = paint_eye(rng)
    oejne = make_material("Varulv_Oejne", new_image("T_Varulv_Oejne", eye_col),
                          glow=new_image("T_Varulv_Oejne_E", eye_glow_tex), glow_strength=2.2, rough=0.25)

    # Kroppen: pels (slot 0) i pletter, bar hud (slot 1) ellers; huden får en plan UV (set forfra) i H_BELLY.
    slots = [p.material_index for p in body.data.polygons]
    body.data.materials.clear()
    body.data.materials.append(pels)
    body.data.materials.append(hud)
    for p, m in zip(body.data.polygons, slots):
        p.material_index = m
    mw = body.matrix_world
    uv = body.data.uv_layers.active.data
    skin_faces = 0
    for p in body.data.polygons:
        if p.material_index != 1:
            continue
        skin_faces += 1
        for li in p.loop_indices:
            q = mw @ body.data.vertices[body.data.loops[li].vertex_index].co
            uv[li].uv = region_uv(H_BELLY, min(max((q.x + 0.7) / 1.4, 0.0), 1.0), min(max(q.z / 1.9, 0.0), 1.0))
    log(f"{skin_faces} flader er bar hud, resten pels")

    for ob in pelt_parts:
        strip_uvs(ob)
        ob.data.materials.clear()
        ob.data.materials.append(pels)
    if pants is not None:
        planar_uvs(pants, CLOTH, lambda p: (p.x * 1.4 + 0.5, (p.z - 0.55) * 1.4))
        pants.data.materials.clear()
        pants.data.materials.append(pels)
    for ob, (rings, sides) in jaw_parts:
        region = H_SNOUT if ob.name.startswith("Snude") else H_JAW
        tube_uvs(ob, region, sides, rings, 1)
        ob.data.materials.clear()
        ob.data.materials.append(hud)
    for ob in ivory_parts:
        const_uvs(ob, H_IVORY)
        ob.data.materials.clear()
        ob.data.materials.append(hud)
    eye_uvs(eyes_ob)
    eyes_ob.data.materials.clear()
    eyes_ob.data.materials.append(oejne)
    log("fase 2: materialer Varulv_Pels, Varulv_Hud, Varulv_Oejne")


# --- Hovedprogram ----------------------------------------------------------------

def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(MONSTERS, "monster_base.blend"))
    body = bpy.data.objects["SuperHero_Male"]
    eyes = bpy.data.objects["Eyes"]
    body.name = body.data.name = "Krop"
    decimate(body, 0.78)
    before = [body.matrix_world @ v.co for v in body.data.vertices]
    shape_body(body)
    follow_body(eyes, body, before)
    head_pts = head_info(body)
    body_pts = [body.matrix_world @ v.co for v in body.data.vertices]
    ep = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    eye_z = sum(p.z for p in ep) / len(ep)

    fur = flat_material("Varulv_Pels", (0.13, 0.115, 0.1), rough=0.95)
    skin = flat_material("Varulv_Hud", (0.5, 0.38, 0.34), rough=0.7)
    glow = flat_material("Varulv_Oejne", (1.0, 0.75, 0.05), glow=4.0)
    body.data.materials.clear()
    body.data.materials.append(fur)
    body.data.materials.append(skin)
    assign_patches(body)
    cones_extra = [] if FULL else boundary_tufts(body, fur)
    muz = muzzle(skin, head_pts, eye_z)
    ear = ears(fur, head_pts)
    glow_ob = eye_glow(glow, eyes, body)
    claw = claws(skin)
    tail_ob = tail(fur)
    cones = fur_parts(fur, body_pts) + cones_extra
    if FULL:
        cones.append(cheek_ruff(fur, head_pts, eye_z))
    if FASE >= 2:
        tooth = teeth(skin, head_pts, eye_z)
        pants = None if FULL else trousers(body, fur)
    for name in ("Eyes", "Eyebrows"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    if FASE >= 2:
        jaws = [(o, (RINGS, SIDES)) for o in muz]
        make_pelt_hud_oejne(body, cones + [ear, tail_ob], [tooth, claw], jaws, pants, glow_ob)

    parts = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm()]
    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts)} dele, ca. {tris} trekanter, {len(bpy.data.materials)} materialer: {sorted(o.name for o in parts)}")
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if POSE:
        apply_pose()
    if RENDER:
        render(RENDER)


main()

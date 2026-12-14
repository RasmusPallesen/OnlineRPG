"""Bygger frostaanderne paa Frostplateauet: gennemsigtige, slørede vaesner af rim og taage (6.89).

Kør fra repoets rod, én gang pr. model (scriptet aabner selv den rigtige grundfil):
    blender -b -P packages/client/scripts/blender/build_frost_spirits.py -- --model frost_spirit
og bind, eksportér, test og pak bagefter (uden --rebind; ikke frost_wisp, se nedenfor):
    blender -b packages/client/art/monsters/frost_spirit.blend \
        -P packages/client/scripts/blender/bind_and_export.py

Modeller (--model):
    frost_spirit      Frostaand (kvindeskikkelse ud fra human_female): bleg, gennemsigtig krop, langt haar, der
                      svaever som under vand, en krone af istakker og en kjole af taage, der under hofterne
                      bliver til lange, snoede slør i stedet for ben.
    snowstorm_spirit  Snestormsaand (ud fra human_male): en hætte uden ansigt (kun to gloedende oejne i
                      moerket), lange, flossede aermer med iskloer og en hvirvel af snebaand som underkrop.
    giant_wraith      Kaempegenfaerdet (ud fra den nøgne Superhero-krop i human_male): en frostkaempe med
                      hornet hjelm, skaeg af taage, skulderplader af runesten og et slør i stedet for ben.
                      Spillet skalerer ham 2,2 gange.
    frost_wisp        Rimlygten (ud fra flagermusens skelet i bat.blend, saa den svaever med klippene
                      Hover, Fly, Attack, Hit og Death): en lysende kerne i en kugle af rim med slør bagud.
                      Eksporteres med export_bat.py -- --model frost_wisp.

Valgfrit efter "--":
    --fase 1       form i flade, halvgennemsigtige farver (det eneste, der findes endnu)
    --render F     gem billeder forfra, fra siden og bagfra som F_<model>_front.png, _side.png og _back.png
    --no-save      gem ikke art/monsters/<model>.blend
    --cycles       render med Cycles paa CPU'en (EEVEE kraever et grafikkort)

Benene animeres stadig af skelettet, men ingen af aandernes dele er vaegtet til dem: under hofterne er alt
bundet til bækkenet, saa aanderne svaever, uanset om klippet gaar eller loeber.
"""

import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


MODELS = {
    "frost_spirit": "human_female",
    "snowstorm_spirit": "human_male",
    "giant_wraith": "human_male",
    "frost_wisp": "bat",
}
MODEL = arg("--model", "frost_spirit")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vaelg {', '.join(MODELS)})")
BASE = MODELS[MODEL]
FASE = int(arg("--fase", "1"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV
PREFIX = "FS_"

# Farverne: rim, taage og det kolde lys inde i aanderne.
MIST = (0.62, 0.78, 0.92)
MIST_DEEP = (0.28, 0.42, 0.62)
RIME = (0.85, 0.94, 1.0)
GLOW = (0.5, 0.88, 1.0)
VOID = (0.01, 0.015, 0.03)
STONE = (0.42, 0.47, 0.54)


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


def open_base():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(MONSTERS, BASE + ".blend"))
    log(f"grundfil: {BASE}.blend")


def arm():
    return bpy.data.objects["Armature"]


def parts():
    return [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm() and not o.hide_render]


def part(key):
    return next((o for o in parts() if key in o.name), None)


def remove(key):
    for o in [o for o in bpy.data.objects if o.type == "MESH" and key in o.name]:
        bpy.data.objects.remove(o, do_unlink=True)


def material(name, color, alpha=1.0, rough=0.5, glow=0.0, glow_color=None, metal=0.0):
    """Fase 1: flad farve. Slør og taage er halvgennemsigtige og lyser svagt indefra."""
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    bsdf.inputs["Alpha"].default_value = alpha
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*(glow_color or color), 1)
        bsdf.inputs["Emission Strength"].default_value = glow
    if alpha < 1.0:
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        mat.use_backface_culling = False
    mat.diffuse_color = (*color, alpha)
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


def bind(ob):
    a = arm()
    ob.parent = a
    ob.matrix_parent_inverse = a.matrix_world.inverted()
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = a


def set_weights(ob, weights_of):
    for v in ob.data.vertices:
        for name, w in weights_of(ob.matrix_world @ v.co).items():
            if w > 0.01:
                g = ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
                g.add([v.index], w, "REPLACE")


def rigid(ob, bone):
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


class BodyWeights:
    """Vaegte fra de naermeste punkter paa kroppen."""

    def __init__(self, sources, k=6):
        self.pts, self.w = [], []
        for so in sources:
            names = {g.index: g.name for g in so.vertex_groups}
            for v in so.data.vertices:
                self.pts.append(so.matrix_world @ v.co)
                self.w.append({names[g.group]: g.weight for g in v.groups if g.weight > 0.01})
        self.tree = KDTree(len(self.pts))
        for i, p in enumerate(self.pts):
            self.tree.insert(p, i)
        self.tree.balance()
        self.k = k

    def __call__(self, p):
        acc = {}
        for _, i, d in self.tree.find_n(p, self.k):
            for name, w in self.w[i].items():
                acc[name] = acc.get(name, 0.0) + w / (d + 0.01)
        total = sum(acc.values()) or 1.0
        return {n: w / total for n, w in acc.items()}


def no_legs(weights):
    """Vaegte uden ben: laar, laeg og foedder flyttes til baekkenet, saa aanden svaever."""
    def w(p):
        out = {}
        for name, v in weights(p).items():
            if name.startswith(("thigh", "calf", "foot", "ball")):
                name = "pelvis"
            out[name] = out.get(name, 0.0) + v
        return out
    return w


def legs_to_pelvis(ob):
    """Flytter vaegt fra laar og laeg til baekkenet paa en eksisterende del."""
    names = {g.index: g.name for g in ob.vertex_groups}
    if not names:
        return
    pelvis = ob.vertex_groups.get("pelvis") or ob.vertex_groups.new(name="pelvis")
    for v in ob.data.vertices:
        legs = [g for g in v.groups if names.get(g.group, "").startswith(("thigh", "calf", "foot", "ball"))]
        w = sum(g.weight for g in legs)
        for g in legs:
            ob.vertex_groups[g.group].remove([v.index])
        if w > 0:
            pelvis.add([v.index], w, "ADD")


def spine_weights(p):
    """Taage og slør: bækkenet forneden, ryggen opad."""
    if p.z < 1.0:
        return {"pelvis": 1.0}
    if p.z < 1.18:
        t = (p.z - 1.0) / 0.18
        return {"pelvis": 1 - t, "spine_01": t}
    if p.z < 1.31:
        return {"spine_02": 1.0}
    if p.z < 1.52:
        return {"spine_03": 1.0}
    return {"neck_01": 1.0}


def ring_mesh(rings, cols, closed=True):
    verts, faces = [], []
    n = cols if closed else cols + 1
    for ring in rings:
        verts.extend(ring)
    for r in range(len(rings) - 1):
        for c in range(cols):
            a = r * n + c
            b = r * n + (c + 1) % n
            faces.append((a, b, b + n, a + n))
    return verts, faces


def tube(points, radii, seg=8):
    """Et roer langs en kurve af punkter; enden lukkes ikke (sløret ender i en spids)."""
    verts, faces = [], []
    for i, (p, r) in enumerate(zip(points, radii)):
        d = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
        w = d.cross(u)
        for j in range(seg):
            a = 2 * math.pi * j / seg
            verts.append(p + (u * math.cos(a) + w * math.sin(a)) * r)
    for i in range(len(points) - 1):
        for j in range(seg):
            a, b = i * seg + j, i * seg + (j + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    return verts, faces


def merge(chunks):
    verts, faces = [], []
    for v2, f2 in chunks:
        base = len(verts)
        verts += v2
        faces += [tuple(base + i for i in f) for f in f2]
    return verts, faces


def tendril(start, length, drift, curl, r0, steps=14, phase=0.0, droop=1.0):
    """Et snoet slør, der hænger ned fra start: drift er retningen det trækkes (bagud, ud), curl hvor meget det
    snor sig, og r0 tykkelsen foroven; det tyndes ud til en spids."""
    pts, radii = [], []
    for i in range(steps + 1):
        t = i / steps
        p = start + Vector((0, 0, -length * t * droop)) + drift * (t * t) * length
        p += Vector((math.sin(phase + t * 5.0), math.cos(phase + t * 4.3), 0)) * curl * t
        pts.append(p)
        radii.append(r0 * (1 - t) ** 1.2 + 0.002)
    return tube(pts, radii, seg=7)


def ice_shard(base, direction, length, width):
    """En istak: en firsidet pyramide fra base i retningen direction."""
    d = direction.normalized()
    u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
    w = d.cross(u)
    verts = [base + u * width, base + w * width, base - u * width, base - w * width, base + d * length]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)]
    return verts, faces


def bone_point(name, t):
    b = arm().data.bones[name]
    return arm().matrix_world @ b.head_local.lerp(b.tail_local, t)


def mist_skirt(name, mat, top, bottom, r_top, r_mid, cols=28, rows=16, back=0.14, strands=10, strand_len=0.42,
               center_y=0.03):
    """Kjolen af taage: fra livet ud til en bred klokke og ind igen mod en hale, der trækkes bagud, som om aanden
    glider fremad. Forneden flosser den op i `strands` snoede slør."""
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + (bottom - top) * t
        # Smal i livet, jaevnt udad til klokken, og forneden lidt ind igen, hvor den flosser op.
        rad = r_top + (r_mid - r_top) * (1 - (1 - min(t / 0.75, 1.0)) ** 2)
        rad *= 1 - 0.2 * max(0.0, t - 0.75) / 0.25
        yc = center_y + back * t * t
        ring = []
        for c in range(cols):
            a = 2 * math.pi * c / cols
            wob = 1 + 0.07 * math.sin(c * 1.9 + r * 0.8) * t
            zz = z - (0.05 * math.sin(c * 2.7) + 0.04 * (c % 3 == 0)) * (r == rows)
            ring.append(Vector((math.sin(a) * rad * wob, yc - math.cos(a) * rad * 0.8 * wob, zz)))
        rings.append(ring)
    v, f = ring_mesh(rings, cols)
    chunks = [(v, f)]
    last = rings[-1]
    for k in range(strands):
        c = int(k * cols / strands)
        p = last[c] + Vector((0, 0, 0.02))
        out = Vector((p.x, p.y - center_y, 0)).normalized() * 0.25 + Vector((0, 0.55, 0))
        chunks.append(tendril(p, strand_len * (0.75 + 0.5 * ((k * 7) % 5) / 4), out, 0.035, 0.035,
                              phase=k * 1.7))
    verts, faces = merge(chunks)
    ob = new_object(PREFIX + name, verts, faces, mat)
    set_weights(ob, spine_weights)
    bind(ob)
    return ob


def head_info(head):
    hp = [head.matrix_world @ v.co for v in head.data.vertices]
    return hp, max(p.z for p in hp), sum(p.y for p in hp) / len(hp)


def floating_hair(mat, head, bottom=0.95, strands=14):
    """Haar, der svaever som under vand: en skal om kraniet og lange lokker, der løfter sig ud fra hovedet og
    falder ned ad ryggen i bløde bølger."""
    hp, top, cy = head_info(head)
    rows, cols = 10, 20
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + 0.016 - 0.17 * t
        k = min(1.0, (top + 0.016 - z) / 0.1)
        rx = 0.09 * math.sqrt(max(k * (2 - k), 0.05)) + 0.01 + 0.02 * t
        ry = 0.112 * math.sqrt(max(k * (2 - k), 0.05)) + 0.012 + 0.015 * t
        wrap = math.radians(128 + 52 * (1 - k))
        ring = [Vector((math.sin(-wrap + 2 * wrap * c / cols) * rx, cy + math.cos(-wrap + 2 * wrap * c / cols) * ry, z))
                for c in range(cols + 1)]
        rings.append(ring)
    v, f = ring_mesh(rings, cols, closed=False)
    chunks = [(v, f)]
    for k in range(strands):
        a = math.radians(-120 + 240 * k / (strands - 1))
        start = Vector((math.sin(a) * 0.1, cy + math.cos(a) * 0.1, top - 0.14))
        spread = Vector((math.sin(a) * 0.35, 0.45 + 0.2 * abs(math.cos(a)), 0))
        chunks.append(tendril(start, top - 0.14 - bottom - 0.08 * (k % 3), spread, 0.05, 0.028, steps=16,
                              phase=k * 2.3, droop=0.9))
    verts, faces = merge(chunks)
    ob = new_object(PREFIX + "Haar", verts, faces, mat)

    def w(p):
        if p.z > 1.6:
            return {"Head": 1.0}
        if p.z > 1.45:
            t = (1.6 - p.z) / 0.15
            return {"Head": 1 - t, "neck_01": t}
        return {"neck_01": 0.3, "spine_03": 0.7} if p.z > 1.25 else {"spine_02": 1.0}
    set_weights(ob, w)
    bind(ob)
    return ob


def ice_crown(mat, head, eyes, n=11, tall=0.11):
    """En krone af istakker, der vokser skraat op og ud fra issen."""
    hp, top, cy = head_info(head)
    ez = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices)
    z = ez + 0.07
    ring = [p for p in hp if abs(p.z - z) < 0.012]
    rx = max(abs(p.x) for p in ring) + 0.012
    front = min(p.y for p in ring) - 0.01
    back = max(p.y for p in ring) + 0.01
    yc, ry = (front + back) / 2, (back - front) / 2
    chunks = []
    for i in range(n):
        a = math.radians(-100 + 200 * i / (n - 1))
        base = Vector((math.sin(a) * rx, yc - math.cos(a) * ry, z))
        out = Vector((math.sin(a), -math.cos(a), 0)) * 0.35 + Vector((0, 0, 1))
        h = tall * (1.0 - 0.55 * abs(a) / math.radians(100)) * (0.8 + 0.2 * (i % 2))
        chunks.append(ice_shard(base, out, h, 0.009))
    verts, faces = merge(chunks)
    ob = new_object(PREFIX + "Krone", verts, faces, mat, smooth=False)
    rigid(ob, "Head")
    return ob


def sleeve_wisps(mat, n=3, length=0.32):
    """Slør, der hænger ned fra underarmene og haandleddene."""
    obs = []
    for sx, side in ((1, "l"), (-1, "r")):
        chunks = []
        for k in range(n):
            p = bone_point(f"lowerarm_{side}", 0.55 + 0.2 * k)
            p += Vector((0, 0.02, -0.03))
            chunks.append(tendril(p, length * (1 - 0.15 * k), Vector((sx * 0.15, 0.35, 0)), 0.03, 0.022, steps=10, phase=k * 2.1 + sx))
        verts, faces = merge(chunks)
        ob = new_object(PREFIX + f"Aermeslor_{side}", verts, faces, mat)
        set_weights(ob, lambda p, side=side: {f"lowerarm_{side}": 1.0})
        bind(ob)
        obs.append(ob)
    return obs


# --- Frostaanden ---------------------------------------------------------------------

def build_frost_spirit():
    for key in ("Feet", "Legs", "Kappe", "Pung", "Hair"):
        remove(key)
    mist = material("FS_Taage", MIST, alpha=0.45, glow=0.5, glow_color=GLOW)
    body_mat = material("FS_Krop", (0.78, 0.88, 0.97), alpha=0.7, glow=0.35, glow_color=GLOW)
    rime = material("FS_Rim", RIME, alpha=0.85, rough=0.1, glow=1.2, glow_color=GLOW)
    hair_mat = material("FS_Haar", (0.86, 0.93, 1.0), alpha=0.6, glow=0.4, glow_color=GLOW)
    eyes_mat = material("FS_Oejne", (0.7, 0.95, 1.0), glow=5.0, glow_color=GLOW)
    for o in parts():
        if "Eyes" in o.name:
            o.data.materials[0] = eyes_mat
        elif "Eyebrows" in o.name:
            o.data.materials[0] = hair_mat
        else:
            for i in range(len(o.data.materials)):
                o.data.materials[i] = body_mat
    head = part("Superhero")
    floating_hair(hair_mat, head)
    ice_crown(rime, head, part("Eyes"))
    mist_skirt("Kjole", mist, 1.08, 0.36, 0.13, 0.22, strands=14, strand_len=0.5)
    sleeve_wisps(mist)
    # Bodyen er vaegtet til laarene forneden; flyt det til baekkenet.
    for o in parts():
        legs_to_pelvis(o)
    log("frostaand: krop, haar, krone, kjole og aermeslør")


# --- Snestormsaanden ------------------------------------------------------------------

def hood(mat, void_mat, head):
    """En dyb hætte: en skal om hovedet, aaben fortil, med et moerkt tomrum, hvor ansigtet skulle vaere."""
    hp, top, cy = head_info(head)
    rows, cols = 12, 22
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + 0.05 - 0.3 * t
        k = min(1.0, t * 3.0)
        rx = (0.13 * math.sqrt(max(k * (2 - k), 0.04)) + 0.012) * (1 + 0.6 * max(0.0, t - 0.6))
        ry = (0.15 * math.sqrt(max(k * (2 - k), 0.04)) + 0.012) * (1 + 0.3 * max(0.0, t - 0.6))
        wrap = math.radians(150)
        ring = [Vector((math.sin(-wrap + 2 * wrap * c / cols) * rx, cy + 0.01 + math.cos(-wrap + 2 * wrap * c / cols) * ry,
                        z + 0.04 * (1 - abs(c / cols - 0.5) * 2) * (r == 0))) for c in range(cols + 1)]
        rings.append(ring)
    v, f = ring_mesh(rings, cols, closed=False)
    ob = new_object(PREFIX + "Haette", v, f, mat)

    def w(p):
        if p.z > 1.58:
            return {"Head": 1.0}
        t = min((1.58 - p.z) / 0.1, 1.0)
        return {"Head": 1 - t, "neck_01": t * 0.6, "spine_03": t * 0.4}
    set_weights(ob, w)
    bind(ob)
    # Tomrummet: en flad, moerk skive lige bag hættens aabning, hvor oejnene lyser igennem.
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=14, v_segments=10, radius=0.1)
    ez = sum(p.z for p in hp) / len(hp)
    front = min(p.y for p in hp)
    verts = [Vector((v.co.x * 0.95, front + 0.07 + v.co.y * 0.6, ez + 0.02 + v.co.z * 1.25)) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    void = new_object(PREFIX + "Tomrum", verts, faces, void_mat)
    rigid(void, "Head")
    return ob


def tattered_sleeves(mat, claw_mat):
    """Lange, flossede aermer fra skulderen til langt ud over haanden, og iskloer, der stikker ud forneden."""
    obs = []
    for sx, side in ((1, "l"), (-1, "r")):
        pts = [bone_point(f"upperarm_{side}", t) for t in (0.0, 0.5)] + [bone_point(f"lowerarm_{side}", t) for t in (0.0, 0.5, 1.0)]
        end = pts[-1] + (pts[-1] - pts[-2]).normalized() * 0.06
        pts.append(end)
        rows = []
        cols = 12
        for i, p in enumerate(pts):
            d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
            u = d.cross(Vector((0, 1, 0))).normalized()
            w = d.cross(u)
            r = 0.055 + 0.04 * (i / (len(pts) - 1)) ** 2
            ring = []
            for c in range(cols):
                a = 2 * math.pi * c / cols
                q = p + (u * math.cos(a) + w * math.sin(a)) * r
                if i == len(pts) - 1:
                    q.z -= 0.04 + 0.03 * math.sin(c * 2.3)
                ring.append(q)
            rows.append(ring)
        v, f = ring_mesh(rows, cols)
        ob = new_object(PREFIX + f"Aerme_{side}", v, f, mat)

        def w(p, side=side):
            b0 = bone_point(f"lowerarm_{side}", 0.0)
            return {f"upperarm_{side}": 1.0} if abs(p.x) < abs(b0.x) else {f"lowerarm_{side}": 0.6, f"hand_{side}": 0.4}
        set_weights(ob, w)
        bind(ob)
        obs.append(ob)
        # Flossede strimler, der blafrer ned fra aermet.
        chunks = []
        for k in range(4):
            p0 = bone_point(f"lowerarm_{side}", 0.3 + 0.22 * k) + Vector((0, 0.02, -0.06))
            chunks.append(tendril(p0, 0.28 + 0.06 * (k % 2), Vector((sx * 0.2, 0.4, 0)), 0.03, 0.025, steps=10, phase=k * 1.9 + sx))
        tv, tf = merge(chunks)
        strips = new_object(PREFIX + f"Strimler_{side}", tv, tf, mat)
        set_weights(strips, lambda p, side=side: {f"lowerarm_{side}": 1.0})
        bind(strips)
        obs.append(strips)
        # Kloerne: fire lange istakker ud fra haanden.
        hand0, hand1 = bone_point(f"hand_{side}", 0.0), bone_point(f"hand_{side}", 1.0)
        d = (hand1 - hand0).normalized()
        chunks = []
        for k in range(4):
            off = Vector((0, -0.03 + 0.02 * k, 0))
            chunks.append(ice_shard(hand0 + off, d + Vector((0, (k - 1.5) * 0.15, -0.2)), 0.16 + 0.03 * (k % 2), 0.008))
        cv, cf = merge(chunks)
        claw = new_object(PREFIX + f"Kloer_{side}", cv, cf, claw_mat, smooth=False)
        rigid(claw, f"hand_{side}")
        obs.append(claw)
    return obs


def storm_vortex(mat, flake_mat, ribbons=7, turns=2.2):
    """Underkroppen: en hvirvel af flossede snebaand, der snor sig om en kerne af taage og samles i en spids nær
    jorden, med sneflager (smaa istakker) fanget i baandene."""
    chunks = []
    flakes = []
    rows = 40
    for k in range(ribbons):
        ph = 2 * math.pi * k / ribbons
        strip = []
        for i in range(rows + 1):
            t = i / rows
            z = 1.32 - 1.18 * t
            rad = (0.3 + 0.04 * math.sin(k * 2.0)) * (1 - t) ** 0.9 + 0.03 + 0.03 * math.sin(t * 9 + k)
            a = ph + turns * 2 * math.pi * t
            c = Vector((math.sin(a) * rad, 0.04 + 0.12 * t * t - math.cos(a) * rad * 0.85, z))
            width = 0.065 * (1 - 0.7 * t) + 0.008
            up = Vector((0, 0, 1))
            strip.append((c + up * width * 0.5, c - up * width * 0.5))
            if i % 7 == 3:
                flakes.append(c + Vector((math.cos(a) * 0.05, math.sin(a) * 0.05, 0.02)))
        verts = [p for pair in strip for p in pair]
        faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(rows)]
        chunks.append((verts, faces))
    # Kernen: en tragt af taage.
    rings = []
    for r in range(13):
        t = r / 12
        z = 1.25 - 1.12 * t
        rad = 0.2 * (1 - t) ** 0.8 + 0.01
        rings.append([Vector((math.sin(2 * math.pi * c / 16) * rad, 0.04 + 0.1 * t * t - math.cos(2 * math.pi * c / 16) * rad * 0.85, z)) for c in range(16)])
    chunks.append(ring_mesh(rings, 16))
    verts, faces = merge(chunks)
    ob = new_object(PREFIX + "Hvirvel", verts, faces, mat)
    set_weights(ob, spine_weights)
    bind(ob)
    fchunks = [ice_shard(p, Vector((math.sin(i * 2.1), math.cos(i * 1.3), 0.5)), 0.035, 0.008) for i, p in enumerate(flakes)]
    fv, ff = merge(fchunks)
    fl = new_object(PREFIX + "Sneflager", fv, ff, flake_mat, smooth=False)
    set_weights(fl, spine_weights)
    bind(fl)
    return ob


def storm_cloak(mat):
    """Kappen over skuldrene og brystet: en bred klokke fra halsen, flosset forneden, der glider over i hvirvlen."""
    rows, cols = 10, 26
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = 1.56 - 0.42 * t
        rx = 0.1 + 0.18 * math.sin(min(t * 1.6, 1.0) * math.pi / 2) - 0.03 * t
        ry = 0.09 + 0.07 * math.sin(min(t * 1.6, 1.0) * math.pi / 2)
        ring = []
        for c in range(cols):
            a = 2 * math.pi * c / cols
            zz = z - (0.08 * (c % 2) + 0.04 * math.sin(c * 1.7)) * (r == rows)
            ring.append(Vector((math.sin(a) * rx, 0.03 - math.cos(a) * ry, zz)))
        rings.append(ring)
    v, f = ring_mesh(rings, cols)
    ob = new_object(PREFIX + "Kappe", v, f, mat)
    set_weights(ob, spine_weights)
    bind(ob)
    return ob


def build_snowstorm_spirit():
    head = part("SuperHero")
    hp, top, cy = head_info(head)
    for key in ("Feet", "Legs", "Kappe", "Pung", "Hair", "Eyebrows", "Body", "Arms"):
        remove(key)
    mist = material("FS_Taage", MIST, alpha=0.4, glow=0.4, glow_color=GLOW)
    storm = material("FS_Storm", (0.82, 0.9, 0.98), alpha=0.65, glow=0.3, glow_color=GLOW)
    cloth = material("FS_Slor", MIST_DEEP, alpha=0.8, glow=0.15, glow_color=GLOW)
    void = material("FS_Tomrum", VOID, rough=1.0)
    rime = material("FS_Rim", RIME, alpha=0.85, rough=0.1, glow=1.2, glow_color=GLOW)
    eyes_mat = material("FS_Oejne", (0.7, 0.95, 1.0), glow=8.0, glow_color=GLOW)
    eyes = part("Eyes")
    eyes.data.materials[0] = eyes_mat
    # Hovedet skjules af hætten og tomrummet; kun oejnene bliver tilbage.
    bpy.data.objects.remove(head, do_unlink=True)
    hood_head = new_object("_hoved", hp, [], void)
    hood(cloth, void, hood_head)
    bpy.data.objects.remove(hood_head, do_unlink=True)
    storm_cloak(cloth)
    tattered_sleeves(cloth, rime)
    storm_vortex(storm, rime)
    mist_skirt("Taage", mist, 1.2, 0.35, 0.16, 0.24, strands=6, strand_len=0.3)
    log("snestormsaand: hætte, tomrum, kappe, aermer, kloer og hvirvel")


# --- Kaempegenfaerdet -------------------------------------------------------------------

def cut_below(ob, z_cut):
    """Fjerner alt paa kroppen under z_cut (benene); hullet dækkes af sløret."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    mw = ob.matrix_world
    dead = [v for v in bm.verts if (mw @ v.co).z < z_cut]
    bmesh.ops.delete(bm, geom=dead, context="VERTS")
    bm.to_mesh(ob.data)
    bm.free()


def horned_helm(mat, horn_mat, head):
    hp, top, cy = head_info(head)
    rows, cols = 7, 24
    rings = []
    for r in range(rows + 1):
        t = r / rows
        k = t
        z = top + 0.02 - 0.12 * t
        rx = 0.11 * math.sqrt(max(k * (2 - k), 0.0)) + 0.004
        ry = 0.125 * math.sqrt(max(k * (2 - k), 0.0)) + 0.004
        rings.append([Vector((math.sin(2 * math.pi * c / cols) * rx, cy + 0.005 - math.cos(2 * math.pi * c / cols) * ry, z)) for c in range(cols)])
    # Naeseskinne fortil.
    v, f = ring_mesh(rings, cols)
    ob = new_object(PREFIX + "Hjelm", v, f, mat)
    rigid(ob, "Head")
    chunks = []
    for sx in (-1, 1):
        pts, radii = [], []
        for i in range(13):
            t = i / 12
            a = t * 2.1
            p = Vector((sx * (0.1 + 0.12 * math.sin(a * 0.8)), cy + 0.02 + 0.05 * t, top - 0.05 + 0.16 * math.sin(a) - 0.05 * t))
            pts.append(p)
            radii.append(0.032 * (1 - t) + 0.003)
        chunks.append(tube(pts, radii, seg=8))
    hv, hf = merge(chunks)
    horns = new_object(PREFIX + "Horn", hv, hf, horn_mat)
    rigid(horns, "Head")
    return ob


def mist_beard(mat, head, eyes):
    hp, top, cy = head_info(head)
    ez = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices)
    chin = [p for p in hp if ez - 0.14 < p.z < ez - 0.06]
    chunks = []
    for k in range(9):
        a = math.radians(-60 + 120 * k / 8)
        y_front = min((p.y for p in chin if abs(p.x - math.sin(a) * 0.05) < 0.02), default=cy - 0.09)
        start = Vector((math.sin(a) * 0.055, y_front + 0.01, ez - 0.1 + 0.03 * abs(math.sin(a))))
        chunks.append(tendril(start, 0.3 - 0.08 * abs(math.sin(a)), Vector((math.sin(a) * 0.1, -0.15, 0)), 0.02, 0.022, steps=12, phase=k * 1.3))
    v, f = merge(chunks)
    ob = new_object(PREFIX + "Skaeg", v, f, mat)

    def w(p):
        if p.z > 1.55:
            return {"Head": 1.0}
        return {"Head": 0.5, "neck_01": 0.3, "spine_03": 0.2}
    set_weights(ob, w)
    bind(ob)
    return ob


def pauldrons(mat, rune_mat):
    """Skulderplader af runesten: kantede, tunge blokke paa skuldrene med en gloedende rune."""
    obs = []
    for sx, side in ((1, "l"), (-1, "r")):
        c = bone_point(f"upperarm_{side}", 0.1) + Vector((sx * 0.02, 0, 0.07))
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.25], context="VERTS")
        verts = []
        for v in bm.verts:
            q = Vector((v.co.x * 0.13, v.co.y * 0.15, v.co.z * 0.08))
            # Kantet, hugget sten: hver flade lidt skaev.
            q += Vector((0.008 * math.sin(v.co.y * 9), 0.008 * math.cos(v.co.x * 7), 0.006 * math.sin(v.co.x * 11)))
            verts.append(c + Vector((sx * q.x, q.y, q.z)))
        faces = [tuple(v.index for v in f.verts) for f in bm.faces]
        bm.free()
        ob = new_object(PREFIX + f"Skulder_{side}", verts, faces, mat, smooth=False)
        rigid(ob, f"upperarm_{side}")
        obs.append(ob)
        # Runen: en lille, lysende stav med to grene paa pladens yderside.
        r0 = c + Vector((sx * 0.128, 0.0, 0.0))
        rv = [r0 + Vector((sx * 0.004, 0, -0.05)), r0 + Vector((sx * 0.004, 0, 0.05)), r0 + Vector((sx * 0.004, -0.008, 0.05)), r0 + Vector((sx * 0.004, -0.008, -0.05)),
              r0 + Vector((sx * 0.004, -0.004, 0.02)), r0 + Vector((sx * 0.004, -0.04, 0.05)), r0 + Vector((sx * 0.004, -0.045, 0.045)), r0 + Vector((sx * 0.004, -0.008, 0.012))]
        rf = [(0, 1, 2, 3), (4, 5, 6, 7)]
        rune = new_object(PREFIX + f"Rune_{side}", rv, rf, rune_mat, smooth=False)
        rigid(rune, f"upperarm_{side}")
        obs.append(rune)
    return obs


def giant_belt(mat):
    """Et bredt baelte med lændeklæde af flossede strimler, der glider over i sløret."""
    rows, cols = 3, 24
    rings = []
    for r in range(rows + 1):
        z = 1.08 - 0.05 * r
        rings.append([Vector((math.sin(2 * math.pi * c / cols) * 0.175, 0.03 - math.cos(2 * math.pi * c / cols) * 0.135, z)) for c in range(cols)])
    v, f = ring_mesh(rings, cols)
    chunks = [(v, f)]
    for k in range(10):
        a = 2 * math.pi * k / 10
        top = Vector((math.sin(a) * 0.18, 0.03 - math.cos(a) * 0.14, 0.94))
        w = 0.05
        n = Vector((math.cos(a), math.sin(a), 0)) * w
        length = 0.28 + 0.05 * (k % 3)
        strip = [top - n, top + n, top + n * 0.6 + Vector((0, 0.03, -length)), top - n * 0.6 + Vector((0, 0.03, -length - 0.04))]
        chunks.append((strip, [(0, 1, 2, 3)]))
    verts, faces = merge(chunks)
    ob = new_object(PREFIX + "Baelte", verts, faces, mat)
    set_weights(ob, spine_weights)
    bind(ob)
    return ob


def build_giant_wraith():
    for o in parts():
        bpy.data.objects.remove(o, do_unlink=True)
    body = bpy.data.objects["SuperHero_Male"]
    eyes = bpy.data.objects["Eyes"]
    body.hide_render = body.hide_viewport = False
    eyes.hide_render = eyes.hide_viewport = False
    body.hide_set(False)
    eyes.hide_set(False)
    body.name = body.data.name = PREFIX + "Krop"
    eyes.name = eyes.data.name = PREFIX + "Oejne"
    bpy.data.objects.remove(bpy.data.objects["Eyebrows"], do_unlink=True)
    cut_below(body, 0.78)
    legs_to_pelvis(body)
    ghost = material("FS_Genfaerd", (0.66, 0.8, 0.95), alpha=0.6, glow=0.45, glow_color=GLOW)
    mist = material("FS_Taage", MIST, alpha=0.4, glow=0.45, glow_color=GLOW)
    stone = material("FS_Sten", STONE, rough=0.85)
    iron = material("FS_Jern", (0.35, 0.4, 0.48), rough=0.4, metal=0.8)
    horn = material("FS_Hornet", (0.75, 0.82, 0.88), rough=0.4)
    rune = material("FS_Runer", (0.5, 0.85, 1.0), glow=4.0, glow_color=GLOW)
    eyes_mat = material("FS_Oejne", (0.7, 0.95, 1.0), glow=6.0, glow_color=GLOW)
    body.data.materials.clear()
    body.data.materials.append(ghost)
    eyes.data.materials.clear()
    eyes.data.materials.append(eyes_mat)
    horned_helm(iron, horn, body)
    mist_beard(mist, body, eyes)
    pauldrons(stone, rune)
    giant_belt(material("FS_Laeder", (0.3, 0.36, 0.44), alpha=0.85, rough=0.8))
    mist_skirt("Slor", mist, 0.98, 0.25, 0.17, 0.24, strands=12, strand_len=0.4)
    log("kaempegenfaerd: krop uden ben, hjelm med horn, skaeg, skulderplader, baelte og slør")


# --- Rimlygten (flagermusens skelet) ----------------------------------------------------

WISP_SIZE = 1.8

def build_frost_wisp():
    a = arm()
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        bpy.data.objects.remove(o, do_unlink=True)
    core_mat = material("FS_Kerne", (0.85, 0.97, 1.0), glow=8.0, glow_color=GLOW)
    shell_mat = material("FS_Rim", RIME, alpha=0.35, rough=0.05, glow=0.8, glow_color=GLOW)
    mist = material("FS_Taage", MIST, alpha=0.4, glow=0.6, glow_color=GLOW)
    body = a.matrix_world @ a.data.bones["body"].head_local
    tail_b = a.data.bones["tail"]
    tail0 = a.matrix_world @ tail_b.head_local
    tail1 = a.matrix_world @ tail_b.tail_local
    # Kernen og skallen af rimkrystaller.
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.07)
    core = new_object(PREFIX + "Kerne", [body + v.co for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces], core_mat)
    bm.free()
    rigid(core, "body")
    chunks = []
    for i in range(26):
        phi = math.acos(1 - 2 * (i + 0.5) / 26)
        th = math.pi * (1 + 5 ** 0.5) * i
        d = Vector((math.sin(phi) * math.cos(th), math.sin(phi) * math.sin(th), math.cos(phi)))
        chunks.append(ice_shard(body + d * 0.06, d, 0.045 + 0.03 * (i % 3), 0.016))
    sv, sf = merge(chunks)
    shell = new_object(PREFIX + "Skal", sv, sf, shell_mat, smooth=False)
    rigid(shell, "body")
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=3, radius=0.16)
    halo = new_object(PREFIX + "Gloed", [body + v.co for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces],
                      material("FS_Halo", GLOW, alpha=0.12, glow=1.5, glow_color=GLOW))
    bm.free()
    rigid(halo, "body")
    # Sløret bagud langs halen: tre snoede haler.
    back = (tail1 - tail0).normalized()
    chunks = []
    for k in range(4):
        pts, radii = [], []
        for i in range(15):
            t = i / 14
            p = body + back * (0.05 + 0.45 * t) + Vector((math.sin(k * 1.6 + t * 6) * 0.05 * t, 0, math.cos(k * 1.6 + t * 5) * 0.05 * t - 0.08 * t * t))
            pts.append(p)
            radii.append(0.05 * (1 - t) ** 1.3 + 0.002)
        chunks.append(tube(pts, radii, seg=7))
    tv, tf = merge(chunks)
    tail = new_object(PREFIX + "Slor", tv, tf, mist)

    def w(p):
        d = (p - body).dot(back)
        t = min(max(d / 0.25, 0.0), 1.0)
        return {"body": 1 - t, "tail": t}
    set_weights(tail, w)
    bind(tail)
    # Spillet viser lygten i skala 0,6 (som flagermusen); den bygges derfor større om kroppens led.
    for o in parts():
        for v in o.data.vertices:
            v.co = body + (v.co - body) * WISP_SIZE
    log("rimlygte: kerne, skal af istakker og slør langs halen")



# --- Fase 2: detaljer, bagning og 3 materialer -------------------------------------------
# Tre materialer pr. aand: <Navn>_Slor (taage, krop og haar: gennemsigtigt; alfa ligger i farvekortet, og klienten
# giver det et drivende, lysende slør), <Navn>_Fast (rim, sten, jern, horn, hættens tomrum: uigennemsigtigt) og
# <Navn>_Gloed (oejne, runer, lygtens kerne: kun lys). Detaljerne er procedurale knuder, der bages med Cycles.

ATLAS = 1024
GLOW_MAX = 4.0  # gloedekortets 1,0 svarer til denne styrke i det faerdige materiale


def nodes_of(mat):
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    return nt, bsdf


def coords(nt, scale, kind="Object"):
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = scale
    nt.links.new(tc.outputs[kind], mp.inputs["Vector"])
    return mp.outputs["Vector"]


def noise(nt, vec, scale=1.0, detail=4.0, rough=0.55, distortion=0.0):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = rough
    n.inputs["Distortion"].default_value = distortion
    nt.links.new(vec, n.inputs["Vector"])
    return n.outputs["Fac"]


def math_node(nt, op, a, b=None, clamp=False):
    m = nt.nodes.new("ShaderNodeMath")
    m.operation = op
    m.use_clamp = clamp
    for i, v in enumerate((a, b)):
        if v is None:
            continue
        if isinstance(v, (int, float)):
            m.inputs[i].default_value = v
        else:
            nt.links.new(v, m.inputs[i])
    return m.outputs[0]


def ramp(nt, fac, stops):
    r = nt.nodes.new("ShaderNodeValToRGB")
    els = r.color_ramp.elements
    while len(els) > 1:
        els.remove(els[-1])
    els[0].position, els[0].color = stops[0][0], (*stops[0][1], 1)
    for pos, col in stops[1:]:
        e = els.new(pos)
        e.color = (*col, 1)
    nt.links.new(fac, r.inputs["Fac"])
    return r.outputs["Color"]


def mix_rgb(nt, fac, a, b, blend="MIX"):
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    m.blend_type = blend
    for sock, v in ((m.inputs["Factor"], fac), (m.inputs[6], a), (m.inputs[7], b)):
        if isinstance(v, (int, float)):
            sock.default_value = v
        elif isinstance(v, tuple):
            sock.default_value = (*v, 1) if len(v) == 3 else v
        else:
            nt.links.new(v, sock)
    return m.outputs[2]


def mix_val(nt, fac, a, b):
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "FLOAT"
    for sock, v in ((m.inputs["Factor"], fac), (m.inputs[2], a), (m.inputs[3], b)):
        if isinstance(v, (int, float)):
            sock.default_value = v
        else:
            nt.links.new(v, sock)
    return m.outputs[0]


def bump(nt, bsdf, height, strength, distance=0.01):
    b = nt.nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = strength
    b.inputs["Distance"].default_value = distance
    nt.links.new(height, b.inputs["Height"])
    old = bsdf.inputs["Normal"].links
    if old:
        nt.links.new(old[0].from_socket, b.inputs["Normal"])
    nt.links.new(b.outputs["Normal"], bsdf.inputs["Normal"])


def z_band(nt, z0, z1):
    """0 under z0, 1 over z1 (verdenshoejde; figuren staar i origo)."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.interpolation_type = "SMOOTHSTEP"
    mr.inputs["From Min"].default_value = z0
    mr.inputs["From Max"].default_value = z1
    nt.links.new(sep.outputs["Z"], mr.inputs["Value"])
    return mr.outputs["Result"]



def select_only(objs):
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    for o in objs:
        o.hide_viewport = False
    for o in objs:
        o.hide_set(False)
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]


def atlas_uvs(name, objs):
    """En ny UV-kort 'Atlas' paa alle gruppens dele, pakket sammen i et kvadrat. De gamle teksturer laeser stadig
    deres egen UVMap gennem en UV-knude."""
    for o in objs:
        me = o.data
        old = me.uv_layers.get("UVMap") or (me.uv_layers[0] if me.uv_layers else None)
        if old and old.name != "UVMap":
            old.name = "UVMap"
        uv = me.uv_layers.get("Atlas") or me.uv_layers.new(name="Atlas")
        me.uv_layers.active = uv
    select_only(objs)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    if name == "Slor" and MODEL != "frost_wisp":
        # Ansigtet faar mest plads: hovedets og oejnenes UV-oeer skaleres op, foer de pakkes.
        for o in objs:
            mw = o.matrix_world
            uv = o.data.uv_layers["Atlas"].data
            face = False
            for p in o.data.polygons:
                if face or (mw @ p.center).z > 1.5:
                    for li in p.loop_indices:
                        uv[li].uv *= FACE_ZOOM
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(rotate=True, margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")


def explicit_uvmaps(mat):
    """Billedknuder uden vektor faar en UV-knude, der peger paa den gamle UVMap."""
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type == "TEX_IMAGE" and not n.inputs["Vector"].links:
            u = nt.nodes.new("ShaderNodeUVMap")
            u.uv_map = "UVMap"
            nt.links.new(u.outputs["UV"], n.inputs["Vector"])
        if n.type == "NORMAL_MAP":
            n.uv_map = "UVMap"


def bake_image(name):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    return bpy.data.images.new(name, ATLAS, ATLAS, alpha=False, float_buffer=True)


def set_target(mats, img):
    for mat in mats:
        nt = mat.node_tree
        t = next((n for n in nt.nodes if n.name == "BageMaal"), None) or nt.nodes.new("ShaderNodeTexImage")
        t.name = "BageMaal"
        t.image = img
        t.interpolation = "Closest"
        for n in nt.nodes:
            n.select = False
        t.select = True
        nt.nodes.active = t


def channel_source(nt, bsdf, channel):
    if channel == "Alpha":
        return sock_src(nt, bsdf.inputs["Alpha"])
    if channel == "Emission":
        col = sock_src(nt, bsdf.inputs["Emission Color"])
        k = bsdf.inputs["Emission Strength"].default_value / GLOW_MAX
        return mix_rgb(nt, 1.0, col, (k, k, k), "MULTIPLY")
    return sock_src(nt, bsdf.inputs[channel])


def sock_src(nt, sock):
    if sock.links:
        return sock.links[0].from_socket
    v = sock.default_value
    rgb = nt.nodes.new("ShaderNodeRGB")
    rgb.outputs[0].default_value = (v[0], v[1], v[2], 1) if hasattr(v, "__len__") else (v, v, v, 1)
    return rgb.outputs[0]


def bake(objs, mats, kind, channel=None, samples=1):
    """Bager en kanal ('Base Color', 'Roughness', 'Metallic', 'Emission') som emission, eller NORMAL/AO direkte."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    img = bake_image(f"_bag_{kind}_{channel}")
    set_target(mats, img)
    restore = []
    if channel:
        for mat in mats:
            nt, bsdf = nodes_of(mat)
            out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL" and n.is_active_output)
            prev = out.inputs["Surface"].links[0].from_socket if out.inputs["Surface"].links else None
            em = nt.nodes.new("ShaderNodeEmission")
            nt.links.new(channel_source(nt, bsdf, channel), em.inputs["Color"])
            nt.links.new(em.outputs[0], out.inputs["Surface"])
            restore.append((nt, out, prev, em))
    select_only(objs)
    bpy.ops.object.bake(type="EMIT" if channel else kind, margin=8, use_clear=True, normal_space="TANGENT")
    for nt, out, prev, em in restore:
        if prev:
            nt.links.new(prev, out.inputs["Surface"])
        nt.nodes.remove(em)
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(h, w, 4)


def to_image(name, arr, noncolor=False, alpha=False):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, ATLAS, ATLAS, alpha=alpha)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    else:
        # Bagningen giver lineaere vaerdier; billedet gemmes i sRGB.
        rgb = np.clip(arr[..., :3], 0, 1)
        arr = arr.copy()
        arr[..., :3] = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    arr = arr.copy()
    if not alpha:
        arr[..., 3] = 1.0
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.pack()
    return img




FACE_ZOOM = 2.5  # ansigtets flader (over 1,5 m) faar saa mange gange mere plads i slør-atlasset
SLOR = {"FS_Taage", "FS_Krop", "FS_Haar", "FS_Slor", "FS_Storm", "FS_Genfaerd", "FS_Halo"}
GLOED = {"FS_Oejne", "FS_Kerne", "FS_Runer"}


def group_of(o):
    names = {m.name for m in o.data.materials if m}
    if names & GLOED:
        return "Gloed"
    if names & SLOR:
        return "Slor"
    return "Fast"


def detail_mist(mat, color, alpha, deep=MIST_DEEP, fade=(0.05, 0.55), scale=6.0):
    """Taage: hvirvler af lyst og moerkt, alfa der aandes (stoej) og svinder ud mod jorden og sløret spidser."""
    nt, bsdf = nodes_of(mat)
    swirl = noise(nt, coords(nt, (1, 1, 0.45)), scale, 5, 0.6, 2.5)
    wisps = noise(nt, coords(nt, (2.5, 2.5, 0.4)), scale * 2.5, 3, 0.5, 4.0)
    col = ramp(nt, math_node(nt, "ADD", math_node(nt, "MULTIPLY", swirl, 0.7), math_node(nt, "MULTIPLY", wisps, 0.3)),
               [(0.3, deep), (0.55, color), (0.8, (0.95, 0.99, 1.0))])
    nt.links.new(col, bsdf.inputs["Base Color"])
    a = ramp(nt, wisps, [(0.25, (alpha * 0.45,) * 3), (0.7, (min(alpha * 1.25, 1.0),) * 3)])
    if fade and MODEL != "frost_wisp":
        a = mix_rgb(nt, 1.0, a, mix_rgb(nt, z_band(nt, *fade), (0.15, 0.15, 0.15), (1, 1, 1)), "MULTIPLY")
    rgb2bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(a, rgb2bw.inputs[0])
    nt.links.new(rgb2bw.outputs[0], bsdf.inputs["Alpha"])
    nt.links.new(mix_rgb(nt, 1.0, col, (0.35, 0.55, 0.7), "MULTIPLY"), bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.6


def detail_ghost_skin(mat, color, alpha):
    """Aandens krop: bleg og kold, aarer af lys under huden og alfa, der er tættest midt paa kroppen."""
    nt, bsdf = nodes_of(mat)
    base = bsdf.inputs["Base Color"]
    src = base.links[0].from_socket if base.links else None
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 18
    nt.links.new(coords(nt, (1, 1, 1)), vor.inputs["Vector"])
    veins = math_node(nt, "LESS_THAN", vor.outputs["Distance"], 0.03)
    tone = noise(nt, coords(nt, (1, 1, 1)), 9, 4)
    col = ramp(nt, tone, [(0.3, tuple(c * 0.8 for c in color)), (0.7, color)])
    if src is not None:
        lum = nt.nodes.new("ShaderNodeRGBToBW")
        nt.links.new(src, lum.inputs[0])
        col = mix_rgb(nt, 0.6, col, mix_rgb(nt, 1.0, col, math_node(nt, "ADD", math_node(nt, "MULTIPLY", lum.outputs[0], 1.2), 0.4), "MULTIPLY"))
    col = mix_rgb(nt, veins, col, (0.75, 0.95, 1.0))
    nt.links.new(col, base)
    nt.links.new(mix_rgb(nt, veins, mix_rgb(nt, 1.0, col, (0.25, 0.4, 0.55), "MULTIPLY"), GLOW), bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    bsdf.inputs["Alpha"].default_value = alpha


def detail_ice(mat):
    nt, bsdf = nodes_of(mat)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 60
    nt.links.new(coords(nt, (1, 1, 1)), vor.inputs["Vector"])
    nt.links.new(ramp(nt, vor.outputs["Distance"], [(0.0, (0.97, 1.0, 1.0)), (0.6, (0.55, 0.78, 0.95))]), bsdf.inputs["Base Color"])
    nt.links.new(ramp(nt, vor.outputs["Distance"], [(0.0, (0.3, 0.6, 0.8)), (0.6, (0.0, 0.05, 0.1))]), bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 1.0
    bsdf.inputs["Roughness"].default_value = 0.12
    bsdf.inputs["Alpha"].default_value = 1.0
    bump(nt, bsdf, vor.outputs["Distance"], 0.5, 0.003)


def detail_stone(mat):
    nt, bsdf = nodes_of(mat)
    n = noise(nt, coords(nt, (1, 1, 1)), 25, 6, 0.65)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.feature = "DISTANCE_TO_EDGE"
    vor.inputs["Scale"].default_value = 9
    nt.links.new(coords(nt, (1, 1, 1)), vor.inputs["Vector"])
    crack = math_node(nt, "LESS_THAN", vor.outputs["Distance"], 0.03)
    col = ramp(nt, n, [(0.3, (0.25, 0.28, 0.33)), (0.7, STONE)])
    col = mix_rgb(nt, crack, col, (0.08, 0.1, 0.13))
    # Rim i sprækkerne og paa oversiden.
    col = mix_rgb(nt, math_node(nt, "MULTIPLY", math_node(nt, "GREATER_THAN", n, 0.62), 0.7), col, RIME)
    nt.links.new(col, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.9
    bump(nt, bsdf, math_node(nt, "SUBTRACT", n, math_node(nt, "MULTIPLY", crack, 0.5)), 0.8, 0.01)


def detail_metal(mat, color):
    nt, bsdf = nodes_of(mat)
    scratch = noise(nt, coords(nt, (40, 40, 6)), 1, 3)
    rust = noise(nt, coords(nt, (1, 1, 1)), 14, 4)
    col = mix_rgb(nt, 1.0, color, ramp(nt, scratch, [(0.3, (0.75,) * 3), (0.7, (1.1,) * 3)]), "MULTIPLY")
    col = mix_rgb(nt, math_node(nt, "MULTIPLY", math_node(nt, "GREATER_THAN", rust, 0.6), 0.8), col, RIME)
    nt.links.new(col, bsdf.inputs["Base Color"])
    nt.links.new(mix_val(nt, scratch, 0.3, 0.55), bsdf.inputs["Roughness"])
    bump(nt, bsdf, scratch, 0.2, 0.003)


def detail_horn(mat):
    nt, bsdf = nodes_of(mat)
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 30
    wave.inputs["Distortion"].default_value = 3
    nt.links.new(coords(nt, (1, 1, 1)), wave.inputs["Vector"])
    nt.links.new(ramp(nt, wave.outputs["Fac"], [(0.2, (0.5, 0.55, 0.6)), (0.8, (0.85, 0.9, 0.94))]), bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.45
    bump(nt, bsdf, wave.outputs["Fac"], 0.4, 0.004)


def details():
    mats = {m.name: m for o in parts() for m in o.data.materials if m}
    if "FS_Taage" in mats:
        detail_mist(mats["FS_Taage"], MIST, 0.5)
    if "FS_Storm" in mats:
        detail_mist(mats["FS_Storm"], (0.85, 0.92, 1.0), 0.7, fade=(0.1, 0.6), scale=10.0)
    if "FS_Slor" in mats:
        detail_mist(mats["FS_Slor"], MIST_DEEP, 0.85, deep=(0.1, 0.16, 0.26), fade=(0.9, 1.25), scale=5.0)
    if "FS_Halo" in mats:
        detail_mist(mats["FS_Halo"], GLOW, 0.15, fade=None)
    if "FS_Haar" in mats:
        detail_mist(mats["FS_Haar"], (0.86, 0.93, 1.0), 0.65, fade=(0.8, 1.4), scale=12.0)
    if "FS_Krop" in mats:
        detail_ghost_skin(mats["FS_Krop"], (0.78, 0.88, 0.97), 0.72)
    if "FS_Genfaerd" in mats:
        detail_ghost_skin(mats["FS_Genfaerd"], (0.66, 0.8, 0.95), 0.65)
    if "FS_Rim" in mats:
        detail_ice(mats["FS_Rim"])
    if "FS_Sten" in mats:
        detail_stone(mats["FS_Sten"])
    if "FS_Jern" in mats:
        detail_metal(mats["FS_Jern"], (0.35, 0.4, 0.48))
    if "FS_Hornet" in mats:
        detail_horn(mats["FS_Hornet"])
    if "FS_Laeder" in mats:
        detail_metal(mats["FS_Laeder"], (0.26, 0.3, 0.36))
        nodes_of(mats["FS_Laeder"])[1].inputs["Metallic"].default_value = 0.0
    for name in ("FS_Laeder", "FS_Tomrum"):
        if name in mats:
            nodes_of(mats[name])[1].inputs["Alpha"].default_value = 1.0
    log("fase 2: detaljer")


def final_material2(name, color, normal, orm, glow, blend):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, bsdf = nodes_of(mat)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = color
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if blend:
        nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "BLENDED"
        if hasattr(mat, "blend_method"):
            try:
                mat.blend_method = "BLEND"
            except (TypeError, AttributeError):
                pass
    if normal is not None:
        n_img = nt.nodes.new("ShaderNodeTexImage")
        n_img.image = normal
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(n_img.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    if orm is not None:
        o = nt.nodes.new("ShaderNodeTexImage")
        o.image = orm
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(o.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    if glow is not None:
        e = nt.nodes.new("ShaderNodeTexImage")
        e.image = glow
        nt.links.new(e.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = GLOW_MAX
    mat.use_backface_culling = False
    return mat


SIZES = {"Slor": 512 if MODEL == "frost_wisp" else ATLAS, "Fast": 256 if MODEL == "frost_wisp" else 512, "Gloed": 128}


def materials2():
    global ATLAS
    arm().data.pose_position = "REST"
    bpy.context.view_layer.update()
    name = "".join(w.title() for w in MODEL.split("_"))
    groups = {}
    for o in parts():
        groups.setdefault(group_of(o), []).append(o)
    for grp in ("Slor", "Fast", "Gloed"):
        objs = groups.get(grp)
        if not objs:
            continue
        ATLAS = SIZES[grp]
        mats = list({m for o in objs for m in o.data.materials if m})
        for m in mats:
            explicit_uvmaps(m)
        atlas_uvs(grp, objs)
        color = bake(objs, mats, "EMIT", "Base Color")
        glow = bake(objs, mats, "EMIT", "Emission")
        if grp == "Gloed":
            # Kun lys: farven er gloeden selv, og der er ingen relief.
            mat = final_material2(f"{name}_{grp}", to_image(f"T_{name}_{grp}", color), None, None,
                                  to_image(f"T_{name}_{grp}_E", glow), False)
        else:
            rough = bake(objs, mats, "EMIT", "Roughness")
            metal = bake(objs, mats, "EMIT", "Metallic")
            normal = bake(objs, mats, "NORMAL")
            orm = np.zeros_like(color)
            if grp == "Fast":
                ao = 0.4 + 0.6 * bake(objs, mats, "AO", samples=32)[..., 0]
                color[..., :3] *= (0.6 + 0.4 * ao)[..., None]
                orm[..., 0] = ao
            else:
                orm[..., 0] = 1.0
                color[..., 3] = bake(objs, mats, "EMIT", "Alpha")[..., 0]
            orm[..., 1], orm[..., 2] = rough[..., 0], metal[..., 0]
            has_glow = float(glow[..., :3].max()) > 0.01
            mat = final_material2(f"{name}_{grp}", to_image(f"T_{name}_{grp}", color, alpha=grp == "Slor"),
                                  to_image(f"T_{name}_{grp}_N", normal, True), to_image(f"T_{name}_{grp}_ORM", orm, True),
                                  to_image(f"T_{name}_{grp}_E", glow) if has_glow else None, grp == "Slor")
        for o in objs:
            me = o.data
            me.materials.clear()
            me.materials.append(mat)
            for p in me.polygons:
                p.material_index = 0
            # Kun atlassets UV-kort bliver tilbage (grundkroppen har flere kort).
            for layer in [l for l in me.uv_layers if l.name != "Atlas"]:
                me.uv_layers.remove(layer)
            me.uv_layers["Atlas"].name = "UVMap"
            me.uv_layers["UVMap"].active_render = True
            for ca in list(me.color_attributes):
                me.color_attributes.remove(ca)
        log(f"fase 2: {grp} bagt ({len(objs)} dele, {ATLAS} px)")
    arm().data.pose_position = "POSE"
    log(f"fase 2: materialer {sorted({m.name for o in parts() for m in o.data.materials if m})}")


# --- Billeder ---------------------------------------------------------------------------

def render(prefix):
    scene = bpy.context.scene
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "--cycles" not in ARGV else "CYCLES"
    except TypeError:
        scene.render.engine = "CYCLES"
    if scene.render.engine == "CYCLES" or bpy.app.background and not os.environ.get("DISPLAY") and os.name != "nt":
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = 64
        scene.cycles.use_denoising = True
        scene.cycles.transparent_max_bounces = 32
    wisp = MODEL == "frost_wisp"
    scene.render.resolution_x, scene.render.resolution_y = (700, 560) if wisp else (560, 900)
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in type(scene.view_settings).bl_rna.properties["view_transform"].enum_items] else "Filmic"
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.05, 0.07, 0.11, 1)
    bg.inputs["Strength"].default_value = 0.8
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    sun = bpy.data.objects.new("Maane", bpy.data.lights.new("Maane", "SUN"))
    sun.data.energy = 1.6
    sun.data.color = (0.75, 0.85, 1.0)
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 1.0 if wisp else 2.1
    scene.collection.objects.link(cam)
    scene.camera = cam
    cz = 1.2 if wisp else 0.95
    for side, rot in (("front", 0.0), ("side", math.radians(-70)), ("back", math.pi)):
        cam.location = (math.sin(rot) * 4, -math.cos(rot) * 4, cz)
        cam.rotation_euler = (math.radians(90), 0, rot)
        sun.rotation_euler = (math.radians(50), 0, math.radians(25) + rot)
        scene.render.filepath = f"{prefix}_{MODEL}_{side}.png"
        bpy.ops.render.render(write_still=True)
        log(f"billede: {scene.render.filepath}")


def main():
    open_base()
    for o in parts():
        if o.name[:3] in ("HM_", "HF_"):
            o.name = PREFIX + o.name[3:]
    {"frost_spirit": build_frost_spirit, "snowstorm_spirit": build_snowstorm_spirit,
     "giant_wraith": build_giant_wraith, "frost_wisp": build_frost_wisp}[MODEL]()
    if FASE >= 2:
        details()
        materials2()
    arm().data.pose_position = "POSE"
    bpy.context.view_layer.update()
    tris = 0
    for o in parts():
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts())} dele, ca. {tris} trekanter, materialer: {sorted({m.name for o in parts() for m in o.data.materials if m})}")
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if RENDER:
        render(RENDER)


main()

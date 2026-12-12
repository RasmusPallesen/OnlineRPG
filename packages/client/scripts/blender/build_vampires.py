"""Bygger vampyrerne i Vampyrfyrstens slot ud fra grundmenneskerne (human_male og
human_female fra build_humans.py, Quaternius' bønder, CC0).

Kør fra repoets rod, én gang pr. model (scriptet åbner selv den rigtige grundfil):
    blender -b -P packages/client/scripts/blender/build_vampires.py -- --model vampire_thrall
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/vampire_thrall.blend \
        -P packages/client/scripts/blender/bind_and_export.py

Modeller (--model):
    vampire_thrall     Blodthrall: gråblå, tør hud, revet livré, lænker ved håndleddene.
    vampire_bride      Vampyrbrud: vokshvid, lang bleg kjole i laser, løst sort hår.
    vampire_guard      Blodgarder: bleg og kantet, sort og blodrød uniform, kappe, høj krave.
    vampire_alchemist  Blodalkymist: tynd, lang frakke, flasker i bæltet, briller.
    vampire_librarian  Bibliotekaren: gråt hår og skæg, lang lærd kåbe, skulderkappe, halvmånebriller.

Valgfrit efter "--":
    --fase 1       grov form: hud, øjne, hugtænder, ører og dragten som klodser i flade farver
                   (standard fase 2: teksturer og 3 materialer)
    --render F     gem billeder forfra og bagfra som F_<model>_front.png og F_<model>_back.png
    --pose P       stil benene i et skridt før billederne (skridt eller spark) for at se, om kjolen
                   strækker; gemmes ikke
    --no-save      gem ikke art/monsters/<model>.blend

Fælles for alle: bleg hud, røde øjne, små hugtænder, spidse øreflipper. Grundfilens
skelet røres ikke; nye dele bindes med vægte fra kroppen (overkroppen) eller som et
skørt (fra bækkenet ud i lårene), så de følger animationerne.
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
    "vampire_thrall": "human_male",
    "vampire_bride": "human_female",
    "vampire_guard": "human_male",
    "vampire_alchemist": "human_male",
    "vampire_librarian": "human_male",
}
MODEL = arg("--model", "vampire_thrall")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vælg {', '.join(MODELS)})")
FASE = int(arg("--fase", "2"))
RENDER = arg("--render")
POSE = arg("--pose")
SAVE = "--no-save" not in ARGV and not POSE
PREFIX = "VP_"
MALE = MODELS[MODEL] == "human_male"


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
    base = os.path.join(MONSTERS, MODELS[MODEL] + ".blend")
    if os.path.normcase(os.path.abspath(bpy.data.filepath or "")) != os.path.normcase(base):
        bpy.ops.wm.open_mainfile(filepath=base)
    log(f"grundfil: {os.path.basename(base)}")


# --- Hjælpere -----------------------------------------------------------------

def arm():
    return bpy.data.objects["Armature"]


def parts():
    """Figurens synlige dele (grundfilens skabelonkrop er skjult)."""
    return [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm() and not o.hide_render]


def part(key):
    return next((o for o in parts() if key in o.name), None)


def remove(key):
    for o in [o for o in parts() if key in o.name]:
        bpy.data.objects.remove(o, do_unlink=True)


def flat_material(name, color, rough=0.7, metal=0.0, glow=0.0):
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


# Nye dele: objektnavn -> (materiale, felt, rækkelængde eller None for et ensfarvet felt, lukket ring).
# Materialet er "hud", "dragt" eller "haar"; felterne står i ATLAS_* herunder.
REG = {}


def register(ob, kind, region, row=None, closed=False):
    REG[ob.name] = (kind, region, row, closed)
    return ob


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


def outward_normals(ob, center_of):
    """Vend fladerne, så normalen peger væk fra center_of(punkt)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    flip = [f for f in bm.faces if f.normal.dot(f.calc_center_median() - center_of(f.calc_center_median())) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(ob.data)
    bm.free()


def bind(ob):
    a = arm()
    ob.parent = a
    ob.matrix_parent_inverse = a.matrix_world.inverted()
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = a


def set_weights(ob, weights_of):
    """weights_of(punkt) -> {knogle: vægt}."""
    for v in ob.data.vertices:
        for name, w in weights_of(ob.matrix_world @ v.co).items():
            if w > 0.01:
                g = ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
                g.add([v.index], w, "REPLACE")


def rigid(ob, bone):
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


class BodyWeights:
    """Vægte fra de nærmeste punkter på kroppen (som kappen i build_humans.py)."""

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


def skirt_weights(top=0.98, bottom=0.1, share=0.9, upper=None):
    """Skørt og frakkeskøder: oppe fra bækkenet, længere nede mere og mere fra lårene (venstre er +X), og under
    knæet også fra underbenene, så stoffet følger benet i et skridt. Midt for og bagpå deler de to ben, så
    stoffet strækkes mellem benene i stedet for at flække."""
    def w(p):
        if upper and p.z > top:
            return upper(p)
        t = min(max((top - p.z) / (top - bottom), 0.0), 1.0)
        s = min(max(p.x / 0.09, -1.0), 1.0)
        leg = share * min(1.0, t * 2.2)
        knee = min(max((0.56 - p.z) / 0.4, 0.0), 1.0) * 0.45
        out = {"pelvis": 1 - leg}
        for side, k in (("l", 0.5 + 0.5 * s), ("r", 0.5 - 0.5 * s)):
            out[f"thigh_{side}"] = leg * k * (1 - knee)
            out[f"calf_{side}"] = leg * k * knee
        return out
    return w


def body_points(keys, zmax=9.0):
    return [o.matrix_world @ v.co for o in parts() if any(k in o.name for k in keys) for v in o.data.vertices
            if (o.matrix_world @ v.co).z < zmax]


def section(pts, z, band=0.03, xmax=0.32):
    """Tværsnittet i højden z: (halv bredde, forkant y, bagkant y). Front er -Y."""
    sel = [p for p in pts if abs(p.z - z) < band and abs(p.x) < xmax]
    if not sel:
        return None
    return max(abs(p.x) for p in sel), min(p.y for p in sel), max(p.y for p in sel)


def ring_mesh(rings, cols, closed=True):
    """Ringe nedefra eller oppefra; hver ring er en liste af punkter. Giver (punkter, flader)."""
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


# --- Fælles: hud, øjne, hugtænder, ører ------------------------------------------

SKIN = {
    # (farvemætning, lysstyrke, farve), anvendt på hudens tekstur.
    "vampire_thrall": (0.25, 1.0, (0.74, 0.80, 0.90)),
    "vampire_bride": (0.12, 1.55, (1.0, 0.97, 0.95)),
    "vampire_guard": (0.2, 1.35, (0.96, 0.95, 0.98)),
    "vampire_alchemist": (0.18, 1.3, (0.95, 0.96, 0.92)),
    "vampire_librarian": (0.15, 1.3, (0.97, 0.96, 0.93)),
}


def recolor(mat, sat, val, color):
    """Gør materialets grundfarve bleg: Hue/Saturation og en farve ganget på (fase 1; fase 2 bager det)."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    base = bsdf.inputs["Base Color"]
    if not base.links:
        base.default_value = (*color, 1)
        return
    src = base.links[0].from_socket
    hsv = nt.nodes.new("ShaderNodeHueSaturation")
    hsv.inputs["Saturation"].default_value = sat
    hsv.inputs["Value"].default_value = val
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs["B"].default_value = (*color, 1)
    nt.links.new(src, hsv.inputs["Color"])
    nt.links.new(hsv.outputs["Color"], mix.inputs["A"])
    nt.links.new(mix.outputs["Result"], base)


def skin_materials():
    names = ("MI_Superhero", "MI_Regular")
    return {m for o in parts() for m in o.data.materials if m and m.name.startswith(names)}


def pale_skin():
    sat, val, color = SKIN[MODEL]
    for mat in skin_materials():
        recolor(mat, sat, val, color)


def red_eyes():
    eyes = part("Eyes")
    mat = eyes.data.materials[0]
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    recolor(mat, 1.0, 1.0, (1.0, 0.12, 0.08))
    # Irisen gløder svagt, så øjnene kan anes på afstand.
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.08, 0.04, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.6 if MODEL == "vampire_thrall" else 1.5


def head_mesh():
    return part("SuperHero") or part("Superhero")


def mouth_point():
    """Midt på overlæben: det forreste punkt på hovedet lidt under næsen."""
    head = head_mesh()
    eyes = part("Eyes")
    ez = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices)
    pts = [head.matrix_world @ v.co for v in head.data.vertices]
    z_mouth = ez - 0.062
    lip = [p for p in pts if abs(p.z - z_mouth) < 0.006 and abs(p.x) < 0.008]
    front = min(lip, key=lambda p: p.y)
    return front, ez


def fangs():
    """To små hugtænder, der stikker ned under overlæben (hvide; større end i virkeligheden, så de ses)."""
    lip, _ = mouth_point()
    verts, faces = [], []
    for sx in (-1, 1):
        c = Vector((sx * 0.0115, lip.y + 0.006, lip.z - 0.004))
        base = len(verts)
        w, d, length = 0.0055, 0.0045, 0.022
        verts += [c + Vector((-w, -d, 0)), c + Vector((w, -d, 0)), c + Vector((w, d, 0)), c + Vector((-w, d, 0)),
                  c + Vector((sx * 0.001, -0.002, -length))]
        tip = base + 4
        for i in range(4):
            faces.append((base + i, base + (i + 1) % 4, tip))
        faces.append((base + 3, base + 2, base + 1, base))
    ob = register(new_object(PREFIX + "Hugtaender", verts, faces, flat_material("VP_Tand", (0.92, 0.9, 0.84), 0.3), smooth=False),
                  "hud", "TEETH")
    rigid(ob, "Head")
    return ob


def pointed_ears():
    """Trækker øreflippernes top op og lidt bagud."""
    head = head_mesh()
    mw, inv = head.matrix_world, head.matrix_world.inverted()
    pts = [mw @ v.co for v in head.data.vertices]
    for sx in (-1, 1):
        ear = [p for p in pts if p.x * sx > 0.07 and -0.04 < p.y < 0.05 and 1.64 < p.z < 1.76]
        if not ear:
            log("fandt ikke øret")
            continue
        top = max(ear, key=lambda p: p.z + abs(p.x) * 0.5)
        for v in head.data.vertices:
            p = mw @ v.co
            if p.x * sx < 0.06:
                continue
            d = (p - top).length
            if d < 0.035:
                k = (1 - d / 0.035) ** 2
                v.co = inv @ (p + Vector((sx * 0.006, 0.012, 0.024)) * k)


# --- Dragterne (fase 1: klodser) -------------------------------------------------

VELVET = (0.06, 0.05, 0.06)
WINE = (0.30, 0.03, 0.05)
BLOOD = (0.45, 0.02, 0.03)
IVORY = (0.82, 0.79, 0.72)
IRON = (0.25, 0.24, 0.23)
GLASS = (0.35, 0.6, 0.4)


def body_upper():
    return BodyWeights([o for o in parts() if any(k in o.name for k in ("Body", "Arms", "Legs"))])


def skirt(name, top, bottom, mat, flare=0.08, margin=0.035, cols=24, rows=14, jag=0.0, open_front=0.0, upper=None,
          region="G1"):
    """Et skørt eller frakkeskøder fra `top` ned til `bottom` rundt om begge ben.
    open_front > 0 giver en åbning fortil (frakke), jag > 0 en flosset kant forneden."""
    pts = body_points(("Body", "Legs"))
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + (bottom - top) * t
        sec = section(pts, z, band=0.07) or section(pts, max(z, 0.45), band=0.07) or (0.2, -0.1, 0.12)
        half, front, back = sec
        mid = (front + back) / 2
        rx = max(half, 0.17) + margin + flare * t * t
        ry = max((back - front) / 2, 0.11) + margin + flare * 0.7 * t * t
        ring = []
        for c in range(cols + (1 if open_front else 0)):
            a = (open_front + (2 * math.pi - 2 * open_front) * c / cols) if open_front else 2 * math.pi * c / cols
            zz = z
            if jag and r == rows:
                zz += jag * (0.5 + 0.5 * math.sin(c * 2.7) * math.cos(c * 1.3))
            # a = 0 er fortil (-Y).
            ring.append(Vector((math.sin(a) * rx, mid - math.cos(a) * ry, zz)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=not open_front)
    ob = new_object(PREFIX + name, verts, faces, mat)
    register(ob, "dragt", region, cols if not open_front else cols + 1, closed=not open_front)
    set_weights(ob, skirt_weights(top=min(top, 0.98), bottom=bottom, upper=upper))
    bind(ob)
    return ob


def cloak(name, top, bottom, mat, wrap=95, cols=16, rows=20, region="G2"):
    """Kappe fra skuldrene ned ad ryggen (som rejsekappen i build_humans.py, men længere)."""
    pts = body_points(("Body", "Legs", "Feet"), zmax=1.56)
    verts, faces = [], []
    for r in range(rows + 1):
        t = r / rows
        z = top + (bottom - top) * t
        sec = section(pts, z, band=0.08, xmax=0.26) or (0.2, -0.1, 0.13)
        half, front, back = sec
        mid = (front + back) / 2
        collar = max(0.0, 1 - (top - z) / 0.12)
        half = max(half, 0.2) * (1 - 0.5 * collar) + 0.05 + 0.1 * t
        depth = max(back - mid, 0.09) + 0.07 + 0.08 * t
        w = math.radians(wrap + 40 * collar)
        for c in range(cols + 1):
            a = -w + 2 * w * c / cols
            fold = 0.015 * t * math.sin(c * 1.9)
            verts.append(Vector((math.sin(a) * (half + fold), mid + math.cos(a) * (depth + fold), z)))
    for r in range(rows):
        for c in range(cols):
            i = r * (cols + 1) + c
            faces.append((i, i + 1, i + cols + 2, i + cols + 1))
    ob = new_object(PREFIX + name, verts, faces, mat)
    register(ob, "dragt", region, cols + 1)
    upper = body_upper()

    def w(p):
        if p.z > 1.0:
            return upper(p)
        return skirt_weights(top=1.0, bottom=bottom, share=0.85)(p)
    set_weights(ob, w)
    bind(ob)
    return ob


def collar(name, mat, z0=1.47, z1=1.7, r0=0.11, r1=0.13, open_front=0.5, region="G3"):
    """Høj, stiv krave om halsen, åben fortil."""
    cols = 16
    rings = []
    for z, r in ((z0, r0), ((z0 + z1) / 2, (r0 + r1) / 2 - 0.01), (z1, r1)):
        ring = []
        for c in range(cols + 1):
            a = open_front + (2 * math.pi - 2 * open_front) * c / cols
            ring.append(Vector((math.sin(a) * r, 0.02 - math.cos(a) * r * 0.95, z)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=False)
    ob = new_object(PREFIX + name, verts, faces, mat)
    register(ob, "dragt", region, cols + 1)

    def w(p):
        t = min(max((p.z - z0) / (z1 - z0), 0.0), 1.0)
        return {"spine_03": 1 - t, "neck_01": t}
    set_weights(ob, w)
    bind(ob)
    return ob


def panel(name, mat, z0, z1, width, back=False, jag=0.03, cols=10, rows=12, region="G2"):
    """Livréets for- eller bagstykke: et stykke stof lige uden på kroppen med flosset kant forneden."""
    pts = body_points(("Body", "Legs"))
    verts, faces = [], []
    for r in range(rows + 1):
        t = r / rows
        z = z0 + (z1 - z0) * t
        sec = section(pts, z, band=0.08, xmax=0.25) or (0.18, -0.12, 0.13)
        half, front, rear = sec
        y = (rear + 0.05) if back else (front - 0.05)
        for c in range(cols + 1):
            s = -1 + 2 * c / cols
            zz = z
            if r == rows and jag:
                zz += jag * math.sin(c * 2.3) * (1 if c % 2 else -0.6)
            # Krummer lidt om kroppen.
            yy = y + (0.03 if not back else -0.03) * s * s
            verts.append(Vector((s * width / 2, yy, zz)))
    for r in range(rows):
        for c in range(cols):
            i = r * (cols + 1) + c
            faces.append((i, i + 1, i + cols + 2, i + cols + 1))
    ob = new_object(PREFIX + name, verts, faces, mat)
    register(ob, "dragt", region, cols + 1)
    set_weights(ob, skirt_weights(top=0.98, bottom=z1, share=0.9, upper=body_upper()))
    bind(ob)
    return ob


def torus(center, axis, R, r, n=12, m=6):
    """Punkter og flader til en ring om `axis`."""
    axis = axis.normalized()
    u = axis.cross(Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))).normalized()
    w = axis.cross(u)
    verts, faces = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = u * math.cos(a) + w * math.sin(a)
        for j in range(m):
            b = 2 * math.pi * j / m
            verts.append(center + d * (R + r * math.cos(b)) + axis * r * math.sin(b))
    for i in range(n):
        for j in range(m):
            a, b = i * m + j, i * m + (j + 1) % m
            c, d = ((i + 1) % n) * m + (j + 1) % m, ((i + 1) % n) * m + j
            faces.append((a, b, c, d))
    return verts, faces


def bone_point(name, t):
    b = arm().data.bones[name]
    return arm().matrix_world @ b.head_local.lerp(b.tail_local, t)


def shackles():
    """Jernlænker om begge håndled med et par led kæde, der hænger ned."""
    mat = flat_material("VP_Jern", IRON, 0.5, 0.8)
    obs = []
    for side in ("l", "r"):
        b = arm().data.bones[f"lowerarm_{side}"]
        axis = (b.tail_local - b.head_local).normalized()
        c = bone_point(f"lowerarm_{side}", 0.86)
        verts, faces = torus(c, axis, 0.048, 0.013)
        # Kæden: tre led, skiftevis vendt, hængende ned fra ringen.
        p = c + Vector((0, 0, -0.06))
        for k in range(3):
            ax = Vector((1, 0, 0)) if k % 2 else Vector((0, 1, 0))
            v2, f2 = torus(p, ax, 0.018, 0.005, n=8, m=4)
            base = len(verts)
            verts += v2
            faces += [tuple(base + i for i in f) for f in f2]
            p += Vector((0, 0, -0.03))
        ob = register(new_object(PREFIX + f"Laenke_{side}", verts, faces, mat), "dragt", "IRON")
        rigid(ob, f"lowerarm_{side}")
        obs.append(ob)
    return obs


def belt_with_bottles(mat_belt, mat_glass):
    """Bælte om livet med glasflasker og tasker (stift til bækkenet)."""
    pts = body_points(("Body", "Legs"))
    sec = section(pts, 1.0) or (0.17, -0.12, 0.12)
    half, front, back = sec
    mid, ry, rx = (front + back) / 2, (back - front) / 2 + 0.025, half + 0.025
    cols = 20
    rings = []
    for z in (0.97, 1.03):
        rings.append([Vector((math.sin(2 * math.pi * c / cols) * rx, mid - math.cos(2 * math.pi * c / cols) * ry, z))
                      for c in range(cols)])
    verts, faces = ring_mesh(rings, cols)
    belt = register(new_object(PREFIX + "Baelte", verts, faces, mat_belt), "dragt", "BELT", cols, closed=True)
    rigid(belt, "pelvis")
    verts, faces = [], []
    for k, a in enumerate((-1.15, -0.75, 0.6, 1.0, 1.4)):
        c = Vector((math.sin(a) * (rx + 0.03), mid - math.cos(a) * (ry + 0.03), 0.93))
        h = 0.09 + 0.02 * (k % 2)
        r = 0.022 + 0.006 * (k % 3)
        prof = [(r * 0.7, -h / 2), (r, -h / 2 + 0.01), (r, 0.0), (r * 0.45, h / 2 - 0.02), (r * 0.3, h / 2)]
        seg = 8
        base = len(verts)
        for rr, zz in prof:
            for i in range(seg):
                t = 2 * math.pi * i / seg
                verts.append(c + Vector((math.cos(t) * rr, math.sin(t) * rr, zz)))
        for j in range(len(prof) - 1):
            for i in range(seg):
                a0, b0 = base + j * seg + i, base + j * seg + (i + 1) % seg
                faces.append((a0, b0, b0 + seg, a0 + seg))
        faces.append(tuple(base + (len(prof) - 1) * seg + i for i in range(seg)))
        faces.append(tuple(base + seg - 1 - i for i in range(seg)))
    bottles = register(new_object(PREFIX + "Flasker", verts, faces, mat_glass), "dragt", "GLASS")
    rigid(bottles, "pelvis")
    return [belt, bottles]


def glasses(mat, radius=0.02, drop=0.0):
    """Runde briller foran øjnene med stænger til ørerne (stift til hovedet); drop sænker dem ned ad næsen."""
    eyes = part("Eyes")
    pts = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    verts, faces = [], []
    for sx in (-1, 1):
        side = [p for p in pts if p.x * sx > 0]
        c = sum(side, Vector()) / len(side)
        c.y = min(p.y for p in side) - 0.014 - drop * 0.4
        c.z -= drop
        v2, f2 = torus(c, Vector((0, 1, 0)), radius, 0.003, n=14, m=4)
        base = len(verts)
        verts += v2
        faces += [tuple(base + i for i in f) for f in f2]
        # Stang fra brillen bagud til øret.
        a, b = c + Vector((sx * radius, 0, 0)), c + Vector((sx * 0.07, 0.1 + drop * 0.4, 0.005 + drop))
        base = len(verts)
        for p in (a, b):
            verts += [p + Vector((0, 0, 0.002)), p + Vector((0, 0, -0.002)), p + Vector((sx * 0.002, 0, 0))]
        faces += [(base, base + 3, base + 4, base + 1), (base + 1, base + 4, base + 5, base + 2), (base + 2, base + 5, base + 3, base)]
        if sx > 0:
            right = c
        else:
            left = c
    base = len(verts)
    for p in (left + Vector((radius, 0, 0.004)), right + Vector((-radius, 0, 0.004))):
        verts += [p + Vector((0, 0, 0.002)), p + Vector((0, 0, -0.002)), p + Vector((0, -0.002, 0))]
    faces += [(base, base + 3, base + 4, base + 1), (base + 1, base + 4, base + 5, base + 2), (base + 2, base + 5, base + 3, base)]
    ob = register(new_object(PREFIX + "Briller", verts, faces, mat), "dragt", "BRASS")
    rigid(ob, "Head")
    return ob


def long_hair(mat):
    """Løst, langt hår: en skal om baghovedet, der falder ned over ryggen og skuldrene."""
    head = head_mesh()
    hp = [head.matrix_world @ v.co for v in head.data.vertices]
    top = max(p.z for p in hp)
    cy = sum(p.y for p in hp) / len(hp) + 0.01
    rows, cols = 16, 18
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + 0.012 + (1.2 - top - 0.012) * t
        if z > 1.64:
            # Om kraniet: bred omkring, åben for ansigtet.
            k = min(1.0, (top + 0.012 - z) / 0.1)
            rx, ry = 0.1 * math.sqrt(max(k * (2 - k), 0.05)) + 0.012, 0.115 * math.sqrt(max(k * (2 - k), 0.05)) + 0.012
            wrap = math.radians(140 + 40 * (1 - k))
            yc = cy
        else:
            # Hængende: tættere om nakken, bredere ned over skulderbladene.
            u = (1.64 - z) / (1.64 - 1.2)
            rx = 0.115 + 0.07 * u
            ry = 0.09 + 0.02 * u
            wrap = math.radians(140 - 55 * u)
            yc = cy + 0.03 + 0.08 * u
        ring = []
        for c in range(cols + 1):
            a = -wrap + 2 * wrap * c / cols
            zz = z
            if r == rows:
                zz += 0.05 * math.sin(c * 2.1) + 0.03 * math.cos(c * 3.7)
            # a = 0 er bagud (+Y).
            ring.append(Vector((math.sin(a) * rx, yc + math.cos(a) * ry, zz)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=False)
    ob = register(new_object(PREFIX + "Haar_Langt", verts, faces, mat), "haar", "SHEET", cols + 1)

    def w(p):
        if p.z > 1.6:
            return {"Head": 1.0}
        if p.z > 1.48:
            t = (1.6 - p.z) / 0.12
            return {"Head": 1 - t, "neck_01": t}
        t = min((1.48 - p.z) / 0.15, 1.0)
        return {"neck_01": 1 - t, "spine_03": t}
    set_weights(ob, w)
    bind(ob)
    return ob


def outfit():
    """Dragten pr. model. Navnene på _Body og _Legs får udstyrets farve i spillet (CharacterView: chestParts,
    legParts); hud, hår og tilbehør hedder noget andet, så de beholder deres farve."""
    cloth = next((m for o in parts() for m in o.data.materials if m and m.name.startswith("MI_Peasant")), None)
    if MODEL == "vampire_thrall":
        # Livréet: vinrødt for- og bagstykke over den gamle skjorte, flosset forneden; lænker.
        recolor(cloth, 0.4, 0.6, (0.62, 0.58, 0.55))
        mat = flat_material("VP_Livre", WINE)
        panel("Livre_Body", mat, 1.47, 0.72, 0.36)
        panel("Livre_Body_2", mat, 1.49, 0.7, 0.38, back=True)
        shackles()
        remove("Beard")
    elif MODEL == "vampire_bride":
        # Kjolen: bleg overdel (bondeskjorten), langt skørt til anklerne i laser; løst sort hår.
        recolor(cloth, 0.1, 1.4, IVORY)
        mat = flat_material("VP_Kjole", IVORY)
        skirt("Kjole_Legs", 1.06, 0.1, mat, flare=0.2, margin=0.06, jag=0.04, rows=18)
        remove("Hair_Buns")
        long_hair(flat_material("VP_Haar", (0.02, 0.018, 0.02), 0.5))
    elif MODEL == "vampire_guard":
        # Uniformen: sort frakke med blodrødt for, kappe og høj krave.
        recolor(cloth, 0.0, 0.35, (0.5, 0.5, 0.55))
        black = flat_material("VP_Uniform", VELVET, 0.6)
        red = flat_material("VP_Blodrod", BLOOD, 0.5)
        skirt("Frakke_Legs", 1.02, 0.55, black, flare=0.05, open_front=0.28)
        cloak("Kappe", 1.55, 0.18, red, wrap=100)
        collar("Krave", black)
        remove("Beard")
    elif MODEL == "vampire_alchemist":
        # Lang frakke til knæene, bælte med flasker og lupbriller.
        recolor(cloth, 0.3, 0.5, (0.55, 0.48, 0.42))
        coat = flat_material("VP_Frakke", (0.12, 0.08, 0.07), 0.7)
        skirt("Frakke_Legs", 1.04, 0.42, coat, flare=0.07, open_front=0.22)
        belt_with_bottles(flat_material("VP_Laeder", (0.2, 0.11, 0.06)), flat_material("VP_Glas", GLASS, 0.1))
        glasses(flat_material("VP_Messing", (0.6, 0.45, 0.2), 0.3, 1.0))
    elif MODEL == "vampire_librarian":
        # Lang, lærd kåbe til anklerne, skulderkappe og små halvmånebriller langt nede på næsen.
        recolor(cloth, 0.2, 0.45, (0.4, 0.4, 0.5))
        robe = flat_material("VP_Kaabe", (0.06, 0.06, 0.12), 0.7)
        skirt("Kaabe_Legs", 1.04, 0.12, robe, flare=0.12, margin=0.05, open_front=0.14, rows=18)
        collar("Krave", flat_material("VP_Krave", WINE), z1=1.64, r1=0.125, open_front=0.7)
        glasses(flat_material("VP_Messing", (0.6, 0.45, 0.2), 0.3, 1.0), radius=0.016, drop=0.012)


# --- Fase 2: teksturer og præcis 3 materialer ---------------------------------------
# Hud: hoved, arme (kvinden: hænderne), øjne og tænder i et atlas med et glødekort til øjnene.
# Dragt: bondetøjet nedskaleret i ét felt og de nye dele i resten (stof, metal, glas) med normal- og ORM-kort.
# Haar: hårets tekstur farvet om; brudens lange hår får sit eget felt i et ledigt område.
# Felterne er numpy-arrays med række 0 nederst (som UV), så stoffets top ligger ved de høje rækker.
# Alt tilfældigt kommer fra et fast frø pr. model, så scriptet giver det samme hver gang.

ATLAS = 1024
# Felter (x, y, bredde, højde) i pixels; y regnes nedefra som UV.
HUD = {"HEAD": (0, 384, 640, 640), "ARMS": (640, 384, 384, 640), "EYES": (0, 256, 128, 128), "TEETH": (128, 256, 64, 64)}
DRAGT = {"PEASANT": (0, 384, 640, 640), "G1": (640, 384, 384, 640), "G2": (0, 0, 384, 384), "G3": (640, 0, 384, 384),
         "BELT": (384, 192, 256, 192), "IRON": (384, 96, 128, 96), "BRASS": (512, 96, 128, 96), "GLASS": (384, 0, 256, 96)}
SEED = {"vampire_thrall": 11, "vampire_bride": 23, "vampire_guard": 37, "vampire_alchemist": 41, "vampire_librarian": 53}[MODEL]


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
    img = bpy.data.images.new(name, w, h, alpha=True)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.pack()
    return img


def sample(arr, us, vs):
    h, w, _ = arr.shape
    x = np.clip(us * w - 0.5, 0, w - 1.001)
    y = np.clip(vs * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a, b = arr[y0, x0], arr[y0, x0 + 1]
    c, d = arr[y0 + 1, x0], arr[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def value_noise(h, w, cells, rng, cells_y=None):
    cy = cells_y or cells
    g = rng.random((cy + 1, cells + 1))
    ys, xs = np.linspace(0, cy, h, endpoint=False), np.linspace(0, cells, w, endpoint=False)
    y0, x0 = ys.astype(int), xs.astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
    a = g[y0[:, None], x0[None, :]]
    b = g[y0[:, None], x0[None, :] + 1]
    c = g[y0[:, None] + 1, x0[None, :]]
    d = g[y0[:, None] + 1, x0[None, :] + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def fbm(h, w, cells, rng, octaves=3, cells_y=None):
    total, amp, norm = np.zeros((h, w)), 1.0, 0.0
    for o in range(octaves):
        total += value_noise(h, w, cells * 2 ** o, rng, (cells_y or cells) * 2 ** o) * amp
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


def blob(h, w, cx, cy, radius, rng, rough=0.8, stretch=1.0):
    """Afstand (1 = kanten) til en uregelmæssig plet; stretch > 1 trækker den ud på langs (løbet)."""
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot(xx - cx, (yy - cy) / stretch) / radius
    cells = max(4, int(w / max(radius * 0.45, 1)))
    return d + rough * (fbm(h, w, min(cells, 64), rng, octaves=2) - 0.5)


def region_uv(region, s, t):
    x0, y0, w, h = region
    return ((x0 + 1 + s * (w - 2)) / ATLAS, (y0 + 1 + t * (h - 2)) / ATLAS)


def node_image(mat, kind):
    """Billedet i materialet, der går til grundfarven ("color"), normalkortet ("normal") eller ORM ("orm")."""
    if not mat or not mat.use_nodes:
        return None
    for node in mat.node_tree.nodes:
        if node.type != "TEX_IMAGE" or not node.image:
            continue
        to = [l.to_node.type for l in node.outputs["Color"].links]
        if kind == "normal" and "NORMAL_MAP" in to:
            return node.image
        if kind == "orm" and "SEPARATE_COLOR" in to:
            return node.image
        if kind == "color" and to and not any(t in ("NORMAL_MAP", "SEPARATE_COLOR") for t in to):
            return node.image
    return None


def uv_box(mat):
    """UV-udstrækningen (u0, v0, u1, v1) af fladerne med materialet."""
    us, vs = [], []
    for ob in parts():
        me = ob.data
        if not me.uv_layers or not me.materials:
            continue
        uv = me.uv_layers.active.data
        for poly in me.polygons:
            if me.materials[poly.material_index] is mat:
                for li in poly.loop_indices:
                    us.append(uv[li].uv.x)
                    vs.append(uv[li].uv.y)
    return (max(0.0, min(us)), max(0.0, min(vs)), min(1.0, max(us)), min(1.0, max(vs)))


def fill(target, region, src, box):
    x0, y0, w, h = region
    u0, v0, u1, v1 = box
    us = u0 + (np.arange(w) + 0.5)[None, :] / w * (u1 - u0) + np.zeros((h, 1))
    vs = v0 + (np.arange(h) + 0.5)[:, None] / h * (v1 - v0) + np.zeros((1, w))
    target[y0:y0 + h, x0:x0 + w] = sample(src, us, vs)


def remap(ob, poly, region, box):
    uv = ob.data.uv_layers.active.data
    u0, v0, u1, v1 = box
    for li in poly.loop_indices:
        s = min(max((uv[li].uv.x - u0) / max(u1 - u0, 1e-6), 0.0), 1.0)
        t = min(max((uv[li].uv.y - v0) / max(v1 - v0, 1e-6), 0.0), 1.0)
        uv[li].uv = region_uv(region, s, t)


def split_faces(ob, keep, name):
    """Flytter fladerne, hvor keep(objekt, polygon) er sand, over i et nyt objekt (samme vægte og binding)."""
    sel = [keep(ob, p) for p in ob.data.polygons]
    if not any(sel):
        return None
    new = ob.copy()
    new.data = ob.data.copy()
    new.name = new.data.name = name
    for coll in ob.users_collection:
        coll.objects.link(new)
    for target, drop in ((ob, [i for i, k in enumerate(sel) if k]), (new, [i for i, k in enumerate(sel) if not k])):
        bm = bmesh.new()
        bm.from_mesh(target.data)
        bm.faces.ensure_lookup_table()
        bmesh.ops.delete(bm, geom=[bm.faces[i] for i in drop], context="FACES")
        bm.to_mesh(target.data)
        bm.free()
    return new


# --- Huden ---

def pale(rgb, rng, dry=0.0):
    """Gør huden bleg efter SKIN, med svage blå årer; dry > 0 giver tør, revnet hud (thrallen)."""
    sat, val, color = SKIN[MODEL]
    h, w, _ = rgb.shape
    g = lum(rgb)[..., None]
    out = (g + (rgb - g) * sat) * val * np.array(color, np.float32)
    ridge = 1 - np.abs(2 * fbm(h, w, 7, rng) - 1)
    veins = smoothstep(0.93, 0.985, ridge) * smoothstep(0.5, 0.65, fbm(h, w, 3, rng))
    out = mix(out, out * np.array((0.62, 0.68, 0.86), np.float32), veins * 0.55)
    if dry:
        cracks = smoothstep(0.95, 0.99, 1 - np.abs(2 * fbm(h, w, 22, rng) - 1))
        out = out * (1 - dry * 0.25 * smoothstep(0.55, 0.75, fbm(h, w, 12, rng)))[..., None]
        out = mix(out, out * 0.55, cracks * dry)
    return out


def paint_spots(color, spots, rgb, radius, strength, rng, stretch=1.0):
    for (x, y) in spots:
        x0, y0 = int(max(0, x - radius * 3)), int(max(0, y - radius * 3 * stretch))
        x1, y1 = int(min(ATLAS, x + radius * 3)), int(min(ATLAS, y + radius * 3 * stretch))
        if x1 <= x0 or y1 <= y0:
            continue
        d = blob(y1 - y0, x1 - x0, x - x0, y - y0, radius, rng, rough=0.6, stretch=stretch)
        color[y0:y1, x0:x1, :3] = mix(color[y0:y1, x0:x1, :3], rgb, smoothstep(1.2, 0.5, d) * strength)


def face_uv_pixels(ob, pts, radius):
    """Atlaspixels for hovedets punkter nærmest `pts` (verden), efter at UV'erne er flyttet ind i atlasset."""
    me = ob.data
    uv = me.uv_layers.active.data
    mw = ob.matrix_world
    world = [mw @ v.co for v in me.vertices]
    out = []
    for p in pts:
        best = None
        for loop in me.loops:
            d = (world[loop.vertex_index] - p).length
            if d < radius and (best is None or d < best[0]):
                best = (d, uv[loop.index].uv.copy())
        if best:
            out.append((best[1].x * ATLAS, best[1].y * ATLAS))
    return out


def find_mat(prefix):
    return next((m for o in parts() for m in o.data.materials if m and m.name.startswith(prefix)), None)


def build_hud(rng):
    head = find_mat("MI_Superhero")
    eyes = find_mat("MI_Eyes")
    arms = find_mat("MI_Regular")
    color = np.zeros((ATLAS, ATLAS, 4), np.float32)
    color[..., 3] = 1
    normal = np.zeros((ATLAS, ATLAS, 4), np.float32)
    normal[...] = (0.5, 0.5, 1.0, 1.0)
    glow = np.zeros((ATLAS, ATLAS, 4), np.float32)
    glow[..., 3] = 1

    boxes = {"HEAD": uv_box(head)}
    fill(color, HUD["HEAD"], img_array(node_image(head, "color")), boxes["HEAD"])
    if node_image(head, "normal"):
        fill(normal, HUD["HEAD"], img_array(node_image(head, "normal")), boxes["HEAD"])
    if arms:
        boxes["ARMS"] = uv_box(arms)
        fill(color, HUD["ARMS"], img_array(node_image(arms, "color")), boxes["ARMS"])
        if node_image(arms, "normal"):
            fill(normal, HUD["ARMS"], img_array(node_image(arms, "normal")), boxes["ARMS"])
    else:
        # Kvinden har ingen hudtekstur på armene: en jævn hud i hovedets middelfarve.
        x0, y0, w, h = HUD["ARMS"]
        hx, hy, hw, hh = HUD["HEAD"]
        tone = np.median(color[hy:hy + hh, hx:hx + hw, :3].reshape(-1, 3), axis=0)
        color[y0:y0 + h, x0:x0 + w, :3] = tone * (0.92 + 0.16 * fbm(h, w, 6, rng))[..., None]
    fill(color, HUD["EYES"], img_array(node_image(eyes, "color")), (0, 0, 1, 1))
    for key in ("HEAD", "ARMS"):
        x0, y0, w, h = HUD[key]
        color[y0:y0 + h, x0:x0 + w, :3] = pale(color[y0:y0 + h, x0:x0 + w, :3], rng,
                                              dry=1.0 if MODEL == "vampire_thrall" else 0.0)

    # Øjnene: røde iris, der lyser (glødekortet), det hvide lidt rødligt.
    x0, y0, w, h = HUD["EYES"]
    eye = color[y0:y0 + h, x0:x0 + w, :3]
    g = lum(eye) / max(float(lum(eye).max()), 1e-3)
    iris = smoothstep(0.55, 0.3, g)
    red = np.array((0.75, 0.04, 0.03), np.float32)
    color[y0:y0 + h, x0:x0 + w, :3] = mix(mix(eye, (0.86, 0.78, 0.74), 0.5), red * (0.6 + 0.6 * g[..., None]), iris)
    # Hele øjet gløder lidt, irisen meget, så blikket kan ses på 15–20 m (styrken sættes på materialet: 4).
    strength = 0.5 if MODEL == "vampire_thrall" else 1.0
    glow[y0:y0 + h, x0:x0 + w, :3] = np.array((1.0, 0.1, 0.05), np.float32) * ((0.15 + 0.85 * iris) * strength)[..., None]

    x0, y0, w, h = HUD["TEETH"]
    color[y0:y0 + h, x0:x0 + w, :3] = np.array((0.9, 0.88, 0.8), np.float32)
    return color, normal, glow, head, eyes, arms, boxes


def assign_hud(head, eyes, arms, boxes):
    """Flytter hovedets, armenes og øjnenes UV'er ind i atlasset."""
    table = {head: (HUD["HEAD"], boxes["HEAD"]), eyes: (HUD["EYES"], (0, 0, 1, 1))}
    if arms:
        table[arms] = (HUD["ARMS"], boxes["ARMS"])
    for ob in parts():
        me = ob.data
        if not me.uv_layers or not me.materials or ob.name in REG:
            continue
        uv = me.uv_layers.active.data
        for poly in me.polygons:
            m = me.materials[poly.material_index]
            if m in table:
                region, box = table[m]
                if m is eyes:
                    for li in poly.loop_indices:
                        uv[li].uv.x %= 1.0
                        uv[li].uv.y %= 1.0
                remap(ob, poly, region, box)


# --- Dragten ---

PEASANT_TINT = {
    # Bondetøjet efter lyshed: (mørk, lys) og hvor meget af det oprindelige tøjs farve der bliver.
    "vampire_thrall": ((0.05, 0.045, 0.045), (0.44, 0.41, 0.38), 0.25),
    "vampire_bride": ((0.05, 0.045, 0.05), (0.9, 0.87, 0.8), 0.1),
    "vampire_guard": ((0.015, 0.015, 0.02), (0.2, 0.19, 0.21), 0.05),
    "vampire_alchemist": ((0.04, 0.03, 0.02), (0.36, 0.29, 0.21), 0.2),
    "vampire_librarian": ((0.015, 0.015, 0.03), (0.17, 0.17, 0.26), 0.05),
}


def recolor_peasant(rgb, rng):
    dark, light, keep = PEASANT_TINT[MODEL]
    L = lum(rgb)
    t = np.clip(L / max(float(np.percentile(L, 97)), 1e-3), 0, 1) ** 0.9
    out = mix(np.broadcast_to(np.array(dark, np.float32), rgb.shape).copy(), light, t)
    out = mix(out, rgb, keep)
    h, w, _ = rgb.shape
    out = out * (0.88 + 0.2 * fbm(h, w, 9, rng))[..., None]
    if MODEL in ("vampire_thrall", "vampire_alchemist"):
        dirt = smoothstep(0.5, 0.75, fbm(h, w, 6, rng))
        out = mix(out, out * np.array((0.75, 0.68, 0.58), np.float32), dirt)
    return out


def cloth(color, normal, orm, region, base, rng, weave=1.0, sheen=0.0, rough=0.8, nap=1.0):
    """Stof i et felt: farve med variation, fin vævning (normalkort), fløjlsglans i lodrette folder."""
    x0, y0, w, h = region
    n = fbm(h, w, 5, rng)
    fine = fbm(h, w, 60, rng, octaves=2)
    c = np.array(base, np.float32) * (0.82 + 0.3 * n + 0.12 * (fine - 0.5))[..., None]
    if sheen:
        folds = 0.5 + 0.5 * np.sin(np.arange(w)[None, :] / w * math.pi * 14 + 6 * n)
        c = c * (1 + sheen * folds)[..., None]
    color[y0:y0 + h, x0:x0 + w, :3] = c
    yy, xx = np.mgrid[0:h, 0:w]
    height = weave * 0.5 * (0.5 + 0.25 * np.sin(xx * 2.6) + 0.25 * np.sin(yy * 2.6)) + 0.25 * nap * fine
    gy, gx = np.gradient(height)
    nv = np.stack([-gx * 0.8, -gy * 0.8, np.ones_like(gx)], axis=-1)
    nv /= np.linalg.norm(nv, axis=-1, keepdims=True)
    normal[y0:y0 + h, x0:x0 + w, :3] = nv * 0.5 + 0.5
    orm[y0:y0 + h, x0:x0 + w, :3] = (1.0, rough, 0.0)


def trim(color, region, rgb, width, sides="b"):
    """En bort langs stoffets kanter: b = nederste kant (lave rækker), t = øverste, l/r = siderne."""
    x0, y0, w, h = region
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    band = np.array(rgb, np.float32) * (0.85 + 0.15 * np.sin(np.arange(w) / 3.0))[None, :, None]
    if "b" in sides:
        sub[:width] = band[0]
        sub[width:width + 3] *= 0.4
    if "t" in sides:
        sub[-width:] = band[0]
        sub[-width - 3:-width] *= 0.4
    if "l" in sides:
        sub[:, :width] = np.array(rgb, np.float32)
    if "r" in sides:
        sub[:, -width:] = np.array(rgb, np.float32)


def stains(color, region, rng, n, rgb, size=(10, 26), stretch=(1.0, 2.4), strength=0.85, band=(0.0, 1.0)):
    """Pletter: blod (løbet nedad), kemikalier, snavs. band er en del af stoffets højde (0 = øverst, 1 = forneden)."""
    x0, y0, w, h = region
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    for _ in range(n):
        cx = rng.uniform(0.05, 0.95) * w
        cy = (1 - rng.uniform(*band)) * h
        r = rng.uniform(*size)
        d = blob(h, w, cx, cy, r, rng, rough=1.0, stretch=rng.uniform(*stretch))
        sub[...] = mix(sub, np.array(rgb, np.float32) * 0.7, smoothstep(1.3, 0.95, d) * strength * 0.5)
        sub[...] = mix(sub, rgb, smoothstep(0.95, 0.45, d) * strength)


def hem_wear(color, region, rng, depth=0.12):
    """Snavs og slid langs stoffets nederste kant (de lave rækker)."""
    x0, y0, w, h = region
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    t = np.linspace(1, 0, h)[:, None]
    worn = smoothstep(1 - depth, 1.0, t) * (0.6 + 0.4 * fbm(h, w, 12, rng))
    sub[...] = mix(sub, sub * np.array((0.55, 0.5, 0.45), np.float32), worn)


def solid(color, normal, orm, region, rgb, rough, metal):
    x0, y0, w, h = region
    color[y0:y0 + h, x0:x0 + w, :3] = rgb
    normal[y0:y0 + h, x0:x0 + w, :3] = (0.5, 0.5, 1.0)
    orm[y0:y0 + h, x0:x0 + w, :3] = (1.0, rough, metal)


GOLD = (0.62, 0.45, 0.16)
DRIED = (0.22, 0.02, 0.02)


def build_dragt(rng):
    peasant = find_mat("MI_Peasant")
    color = np.zeros((ATLAS, ATLAS, 4), np.float32)
    color[..., 3] = 1
    normal = np.zeros((ATLAS, ATLAS, 4), np.float32)
    normal[...] = (0.5, 0.5, 1.0, 1.0)
    orm = np.zeros((ATLAS, ATLAS, 4), np.float32)
    orm[...] = (1.0, 0.8, 0.0, 1.0)
    full = (0, 0, 1, 1)
    fill(color, DRAGT["PEASANT"], img_array(node_image(peasant, "color")), full)
    fill(normal, DRAGT["PEASANT"], img_array(node_image(peasant, "normal")), full)
    fill(orm, DRAGT["PEASANT"], img_array(node_image(peasant, "orm")), full)
    x0, y0, w, h = DRAGT["PEASANT"]
    color[y0:y0 + h, x0:x0 + w, :3] = recolor_peasant(color[y0:y0 + h, x0:x0 + w, :3], rng)

    solid(color, normal, orm, DRAGT["IRON"], (0.2, 0.19, 0.18), 0.55, 1.0)
    solid(color, normal, orm, DRAGT["BRASS"], (0.72, 0.52, 0.22), 0.35, 1.0)
    # Glas: tre væsker side om side (blod, gift, sølv); flaskerne vælger hver sin.
    x0, y0, w, h = DRAGT["GLASS"]
    for k, rgb in enumerate(((0.45, 0.02, 0.03), (0.18, 0.5, 0.15), (0.55, 0.6, 0.62))):
        solid(color, normal, orm, (x0 + k * w // 3, y0, w // 3, h), rgb, 0.12, 0.0)
    cloth(color, normal, orm, DRAGT["BELT"], (0.16, 0.09, 0.05), rng, weave=0.2, rough=0.55)

    if MODEL == "vampire_thrall":
        cloth(color, normal, orm, DRAGT["G2"], WINE, rng, weave=1.0, rough=0.85)
        trim(color, DRAGT["G2"], (0.42, 0.33, 0.14), 10, "lr")
        hem_wear(color, DRAGT["G2"], rng, 0.35)
        stains(color, DRAGT["G2"], rng, 6, (0.12, 0.08, 0.06), size=(12, 30), strength=0.6)
        stains(color, DRAGT["G2"], rng, 4, DRIED, size=(8, 18), stretch=(1.5, 3), band=(0.0, 0.4))
    elif MODEL == "vampire_bride":
        cloth(color, normal, orm, DRAGT["G1"], (0.88, 0.85, 0.79), rng, weave=0.6, rough=0.75, sheen=0.08)
        hem_wear(color, DRAGT["G1"], rng, 0.3)
        stains(color, DRAGT["G1"], rng, 9, DRIED, size=(10, 26), stretch=(1.6, 3.2), band=(0.0, 0.55))
        stains(color, DRAGT["G1"], rng, 5, (0.45, 0.03, 0.04), size=(6, 12), stretch=(2, 4), band=(0.0, 0.3))
        stains(color, DRAGT["PEASANT"], rng, 5, DRIED, size=(8, 16), stretch=(1.5, 3))
    elif MODEL == "vampire_guard":
        cloth(color, normal, orm, DRAGT["G1"], (0.035, 0.03, 0.035), rng, weave=0.8, rough=0.7, sheen=0.5)
        trim(color, DRAGT["G1"], (0.45, 0.02, 0.03), 12, "blr")
        cloth(color, normal, orm, DRAGT["G2"], (0.42, 0.015, 0.025), rng, weave=0.5, rough=0.6, sheen=0.35)
        hem_wear(color, DRAGT["G2"], rng, 0.12)
        trim(color, DRAGT["G2"], GOLD, 8, "b")
        cloth(color, normal, orm, DRAGT["G3"], (0.035, 0.03, 0.035), rng, weave=0.8, rough=0.7, sheen=0.4)
        trim(color, DRAGT["G3"], (0.45, 0.02, 0.03), 26, "t")
    elif MODEL == "vampire_alchemist":
        cloth(color, normal, orm, DRAGT["G1"], (0.13, 0.085, 0.06), rng, weave=0.3, rough=0.6, nap=2.0)
        hem_wear(color, DRAGT["G1"], rng, 0.25)
        stains(color, DRAGT["G1"], rng, 6, (0.2, 0.32, 0.1), size=(6, 16), strength=0.55)
        stains(color, DRAGT["G1"], rng, 4, (0.38, 0.3, 0.05), size=(6, 14), strength=0.5)
        stains(color, DRAGT["G1"], rng, 3, (0.04, 0.03, 0.02), size=(10, 22), strength=0.6)
    elif MODEL == "vampire_librarian":
        cloth(color, normal, orm, DRAGT["G1"], (0.05, 0.05, 0.11), rng, weave=0.7, rough=0.75, sheen=0.25)
        trim(color, DRAGT["G1"], GOLD, 14, "blr")
        hem_wear(color, DRAGT["G1"], rng, 0.1)
        cloth(color, normal, orm, DRAGT["G3"], WINE, rng, weave=0.7, rough=0.7, sheen=0.3)
        trim(color, DRAGT["G3"], GOLD, 18, "t")
    return color, normal, orm, peasant


def assign_dragt(peasant):
    for ob in parts():
        me = ob.data
        if ob.name in REG or not me.uv_layers or not me.materials:
            continue
        for poly in me.polygons:
            if me.materials[poly.material_index] is peasant:
                uv = me.uv_layers.active.data
                for li in poly.loop_indices:
                    uv[li].uv.x %= 1.0
                    uv[li].uv.y %= 1.0
                remap(ob, poly, DRAGT["PEASANT"], (0, 0, 1, 1))


def registered_uvs():
    """UV'er til de nye dele: gitre strækkes over deres felt (række 0 = øverst), ensfarvede dele midt i feltet."""
    for name, (kind, region_key, row, closed) in REG.items():
        ob = bpy.data.objects.get(name)
        if not ob:
            continue
        table = {"hud": HUD, "dragt": DRAGT, "haar": HAIR_REGIONS}[kind]
        region = table[region_key]
        me = ob.data
        if not me.uv_layers:
            me.uv_layers.new(name="UVMap")
        uv = me.uv_layers.active.data
        if row is None:
            for poly in me.polygons:
                s = 0.5
                if region_key == "GLASS":
                    s = (poly.index // 40 % 3 + 0.5) / 3
                for li in poly.loop_indices:
                    uv[li].uv = region_uv(region, s, 0.5)
            continue
        nrows = max(len(me.vertices) // row, 2)
        span = row if closed else row - 1
        for poly in me.polygons:
            idx = [me.loops[li].vertex_index for li in poly.loop_indices]
            cs = [i % row for i in idx]
            wraps = closed and max(cs) == row - 1 and min(cs) == 0
            for li, vi in zip(poly.loop_indices, idx):
                r, c = divmod(vi, row)
                if wraps and c == 0:
                    c = row
                uv[li].uv = region_uv(region, min(c / span, 1.0), 1 - min(r / (nrows - 1), 1.0))


# --- Håret ---

HAIR = {
    "vampire_thrall": (0.09, 0.075, 0.06), "vampire_bride": (0.025, 0.022, 0.028), "vampire_guard": (0.03, 0.028, 0.03),
    "vampire_alchemist": (0.11, 0.09, 0.075), "vampire_librarian": (0.6, 0.6, 0.58),
}
HAIR_REGIONS = {}


def free_rect(mat, sizes, res=128):
    """Et ledigt rektangel (u0, v0, u1, v1) i materialets tekstur, som ingen flader bruger."""
    mask = np.zeros((res, res), bool)
    k = np.array([(i / 6, j / 6, 1 - i / 6 - j / 6) for i in range(7) for j in range(7 - i)])
    for ob in parts():
        me = ob.data
        if not me.uv_layers or not me.materials:
            continue
        uv = me.uv_layers.active.data
        me.calc_loop_triangles()
        for lt in me.loop_triangles:
            if me.materials[me.polygons[lt.polygon_index].material_index] is not mat:
                continue
            t = np.array([tuple(uv[li].uv) for li in lt.loops])
            ij = np.clip(((k @ t) % 1.0 * res).astype(int), 0, res - 1)
            mask[ij[:, 1], ij[:, 0]] = True
    grown = mask.copy()
    for dy in (-2, -1, 0, 1, 2):
        for dx in (-2, -1, 0, 1, 2):
            grown |= np.roll(np.roll(mask, dy, 0), dx, 1)
    for w, h in sizes:
        cw, ch = int(w * res), int(h * res)
        for y in range(0, res - ch, 2):
            for x in range(0, res - cw, 2):
                if not grown[y:y + ch, x:x + cw].any():
                    return (x / res, y / res, (x + cw) / res, (y + ch) / res)
    return None


def build_haar(rng):
    hair = find_mat("MI_Hair")
    src = img_array(node_image(hair, "color"))
    if src.shape[0] != ATLAS:
        src = sample(src, *np.meshgrid((np.arange(ATLAS) + 0.5) / ATLAS, (np.arange(ATLAS) + 0.5) / ATLAS))
    arr = src.copy()
    g = lum(arr[..., :3])[..., None] / max(float(np.percentile(lum(arr[..., :3]), 95)), 1e-3)
    tint = np.array(HAIR[MODEL], np.float32)
    arr[..., :3] = np.clip(tint * (0.45 + 0.9 * g), 0, 1)
    if MODEL == "vampire_alchemist":
        gray = smoothstep(0.62, 0.75, fbm(ATLAS, ATLAS, 40, rng))
        arr[..., :3] = mix(arr[..., :3], (0.45, 0.44, 0.42), gray * 0.6)
    nimg = node_image(hair, "normal")
    normal = img_array(nimg) if nimg else None
    if normal is not None and normal.shape[0] != ATLAS:
        normal = sample(normal, *np.meshgrid((np.arange(ATLAS) + 0.5) / ATLAS, (np.arange(ATLAS) + 0.5) / ATLAS))
    if MODEL == "vampire_bride":
        rect = free_rect(hair, [(0.375, 0.5), (0.25, 0.5), (0.25, 0.375), (0.25, 0.25)])
        if not rect:
            raise SystemExit("ingen ledig plads til håret i hårteksturen")
        u0, v0, u1, v1 = rect
        x0, y0 = int(u0 * ATLAS), int(v0 * ATLAS)
        w, h = int((u1 - u0) * ATLAS), int((v1 - v0) * ATLAS)
        HAIR_REGIONS["SHEET"] = (x0, y0, w, h)
        # Lange totter på langs, mørke med blålige lysglimt; forneden spidse totter (alfa).
        strands = fbm(h, w, 40, rng, octaves=3, cells_y=3)
        sheet = tint * (0.5 + 1.4 * strands[..., None]) + np.array((0.02, 0.02, 0.04), np.float32) * smoothstep(0.6, 0.8, strands)[..., None]
        arr[y0:y0 + h, x0:x0 + w, :3] = sheet
        t = np.linspace(0, 1, h)[:, None]  # 0 = hårets nederste kant, 1 = toppen
        arr[y0:y0 + h, x0:x0 + w, 3] = smoothstep(0.0, 0.25, t + 0.25 * (value_noise(h, w, 30, rng, 2) - 0.5))
        if normal is not None:
            normal[y0:y0 + h, x0:x0 + w, :3] = (0.5, 0.5, 1.0)
        log(f"hårfelt: {HAIR_REGIONS['SHEET']}")
    return arr, normal, hair


# --- Materialerne ---

def make_material(name, color, normal=None, orm=None, glow=None, rough=0.6, alpha=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = color
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = 0.0
    if alpha:
        rnd = nt.nodes.new("ShaderNodeMath")
        rnd.operation = "ROUND"
        nt.links.new(tex.outputs["Alpha"], rnd.inputs[0])
        nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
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
        bsdf.inputs["Emission Strength"].default_value = 4.0
    mat.use_backface_culling = False
    return mat


def split_skin():
    """Huden ud af _Arms-objektet (mand: hudmaterialet; kvinde: de mørke handsker, som bliver bar hud), så
    udstyrets tint i spillet kun farver tøjet."""
    arms_ob = next((o for o in parts() if o.name.endswith("_Arms")), None)
    if not arms_ob:
        return None
    if MALE:
        return split_faces(arms_ob, lambda ob, p: ob.data.materials[p.material_index].name.startswith("MI_Regular"),
                           PREFIX + "Hud_Arme")
    tex = img_array(node_image(arms_ob.data.materials[0], "color"))
    uv = arms_ob.data.uv_layers.active.data
    mw = arms_ob.matrix_world

    def glove(ob, p):
        if abs((mw @ p.center).x) < 0.42:
            return False
        u = sum(uv[li].uv.x for li in p.loop_indices) / len(p.loop_indices)
        v = sum(uv[li].uv.y for li in p.loop_indices) / len(p.loop_indices)
        rgb = sample(tex, np.array([u % 1.0]), np.array([v % 1.0]))[0, :3]
        return float(lum(rgb)) < 0.16
    ob = split_faces(arms_ob, glove, PREFIX + "Hud_Arme")
    log(f"handsker gjort til hud: {len(ob.data.polygons) if ob else 0} flader")
    return ob


def materials2():
    rng = np.random.default_rng(SEED)
    skin_arms = split_skin()
    color, normal, glow, head, eyes, arms, boxes = build_hud(rng)
    dcolor, dnormal, dorm, peasant = build_dragt(rng)
    hcolor, hnormal, hair = build_haar(rng)
    assign_hud(head, eyes, arms, boxes)
    assign_dragt(peasant)
    if skin_arms and not MALE:
        # Kvindens hænder: bondetøjets UV'er er nu i PEASANT-feltet; flyt dem videre til hudfeltet.
        uv = skin_arms.data.uv_layers.active.data
        x0, y0, w, h = DRAGT["PEASANT"]
        for loop in skin_arms.data.loops:
            s = (uv[loop.index].uv.x * ATLAS - x0) / w
            t = (uv[loop.index].uv.y * ATLAS - y0) / h
            uv[loop.index].uv = region_uv(HUD["ARMS"], s, t)
    registered_uvs()

    # Mørke rande under øjnene og blod i mundvigene.
    head_ob = head_mesh()
    eyes_ob = part("Eyes")
    ep = [eyes_ob.matrix_world @ v.co for v in eyes_ob.data.vertices]
    centers = []
    for sx in (-1, 1):
        side = [p for p in ep if p.x * sx > 0]
        centers.append((sx, sum(side, Vector()) / len(side)))
    if MODEL in ("vampire_bride", "vampire_librarian", "vampire_thrall"):
        under = [c + Vector((sx * 0.004, -0.004, -0.014)) for sx, c in centers]
        ring = (0.3, 0.22, 0.3) if MODEL == "vampire_bride" else (0.4, 0.36, 0.4)
        paint_spots(color, face_uv_pixels(head_ob, under, 0.02), ring, 9, 0.6, rng, stretch=0.6)
    lip, _ = mouth_point()
    if MODEL in ("vampire_thrall", "vampire_bride"):
        corners = [lip + Vector((sx * 0.02, 0.006, -0.006)) for sx in (-1, 1)]
        paint_spots(color, face_uv_pixels(head_ob, corners, 0.02), (0.35, 0.02, 0.02), 5, 0.8, rng, stretch=2.0)
    paint_spots(color, face_uv_pixels(head_ob, [lip + Vector((0, 0.004, -0.004))], 0.02), (0.42, 0.3, 0.34), 7, 0.4, rng)

    name = "".join(w.title() for w in MODEL.replace("vampire_", "vampyr_").split("_"))
    hud = make_material(name + "_Hud", new_image(f"T_{name}_Hud", color), new_image(f"T_{name}_Hud_N", normal, True),
                        glow=new_image(f"T_{name}_Hud_E", glow), rough=0.5)
    dragt = make_material(name + "_Dragt", new_image(f"T_{name}_Dragt", dcolor),
                          new_image(f"T_{name}_Dragt_N", dnormal, True), orm=new_image(f"T_{name}_Dragt_ORM", dorm, True))
    haar = make_material(name + "_Haar", new_image(f"T_{name}_Haar", hcolor),
                         new_image(f"T_{name}_Haar_N", hnormal, True) if hnormal is not None else None,
                         rough=0.55, alpha=True)

    for ob in parts():
        if ob.name in REG:
            target = {"hud": hud, "dragt": dragt, "haar": haar}[REG[ob.name][0]]
            ob.data.materials.clear()
            ob.data.materials.append(target)
            continue
        if ob is skin_arms:
            ob.data.materials.clear()
            ob.data.materials.append(hud)
            continue
        for slot in ob.material_slots:
            n = slot.material.name if slot.material else ""
            if n.startswith(("MI_Superhero", "MI_Regular", "MI_Eyes")):
                slot.material = hud
            elif n.startswith("MI_Peasant"):
                slot.material = dragt
            elif n.startswith("MI_Hair"):
                slot.material = haar
    used = sorted({s.material.name for o in parts() for s in o.material_slots if s.material})
    log(f"fase 2: materialer {used}")


# --- Billeder og positur ---------------------------------------------------------

def apply_pose():
    """Et langt skridt (venstre lår frem, højre tilbage, knæet bøjet), drejet om lårenes led i verden.
    Animationerne fra animations.glb kan ikke lægges direkte på i Blender (glTF-importen giver knoglerne andre
    hvilestillinger), så skridtet stilles i hånden; det er det, kjolen skal kunne klare."""
    from mathutils import Matrix
    a = arm()
    steps = {"skridt": {"thigh_l": -32, "thigh_r": 26, "calf_l": 30, "calf_r": 12},
             "spark": {"thigh_l": -60, "calf_l": 20}}[POSE]
    for name, deg in steps.items():
        pb = a.pose.bones[name]
        head = pb.matrix.to_translation()
        rot = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, "X") @ Matrix.Translation(-head)
        pb.matrix = rot @ pb.matrix
        bpy.context.view_layer.update()
    log(f"positur: {POSE}")


def render(prefix):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x, scene.render.resolution_y = 520, 900
    scene.render.film_transparent = False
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
    sun.rotation_euler = (math.radians(50), 0, math.radians(25))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.05
    scene.collection.objects.link(cam)
    scene.camera = cam
    for side, y, rot in (("front", -4, 0), ("back", 4, math.pi)):
        cam.location = (0, y, 0.93)
        cam.rotation_euler = (math.radians(90), 0, rot)
        sun.rotation_euler = (math.radians(50), 0, math.radians(25) + rot)
        scene.render.filepath = f"{prefix}_{MODEL}_{side}.png"
        bpy.ops.render.render(write_still=True)
        log(f"billede: {scene.render.filepath}")


def main():
    open_base()
    for key in ("Kappe", "Pung"):
        remove(key)
    for o in parts():
        o.name = PREFIX + o.name[3:] if o.name[:3] in ("HM_", "HF_") else o.name
    pale_skin()
    red_eyes()
    pointed_ears()
    fangs()
    outfit()
    if FASE >= 2:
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
    if POSE:
        apply_pose()
    if RENDER:
        render(RENDER)


main()

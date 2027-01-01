"""Bygger frostalferne på Frostplateauet ud fra grundmenneskerne (human_male og human_female fra build_humans.py,
Quaternius' bønder, CC0). Fire figurer: mand og kvinde, hver som magiker og præst (6.87).

Kør fra repoets rod, én gang pr. model (scriptet åbner selv den rigtige grundfil):
    blender -b -P packages/client/scripts/blender/build_frostalves.py -- --model frostalf_mage_male
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/frostalf_mage_male.blend \
        -P packages/client/scripts/blender/bind_and_export.py

Modeller (--model):
    frostalf_mage_male      Magiker, mand: nattebla kabe med hoj krave, hvid raevepels om skuldrene,
                            solvhvidt halvlangt har sat op i nakken.
    frostalf_mage_female    Magiker, kvinde: samme dragt, langt har med to fletninger og rimperler.
    frostalf_priest_male    Praest, mand: hvid og solvgra kabe, stola i nordlysfarver, isdiadem.
    frostalf_priest_female  Praest, kvinde: samme dragt, langt har med fletninger.
    ellepige                Dalens ellepige (6.156): lang, bleg kjole, loest gyldent haar og en krans af blomster.

Valgfrit efter "--":
    --fase 1       grov form: krop, orer, har og dragter i flade farver (det eneste, der findes endnu)
    --render F     gem billeder forfra, fra siden og bagfra som F_<model>_front.png, _side.png og _back.png
    --no-save      gem ikke art/monsters/<model>.blend

Faelles for alle: slankere krop (kroppens punkter trukket ind mod knoglerne, skelettet roeres ikke), smallere kaebe,
lange spidse orer, bleg hud med et koldt blaaligt skaer, isblaa oejne med svag gloed og soelvhvidt har.
Runerne i kabens kant gloeder svagt (samme runer som paa kaempernes sten).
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
    "frostalf_mage_male": ("human_male", "mage"),
    "frostalf_mage_female": ("human_female", "mage"),
    "frostalf_priest_male": ("human_male", "priest"),
    "frostalf_priest_female": ("human_female", "priest"),
    "ellepige": ("human_female", "elle"),
}
MODEL = arg("--model", "frostalf_mage_male")
if MODEL not in MODELS:
    raise SystemExit(f"ukendt model: {MODEL} (vaelg {', '.join(MODELS)})")
BASE, DRAGT = MODELS[MODEL]
MALE = BASE == "human_male"
FASE = int(arg("--fase", "1"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV
PREFIX = "FA_"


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
    base = os.path.join(MONSTERS, BASE + ".blend")
    if os.path.normcase(os.path.abspath(bpy.data.filepath or "")) != os.path.normcase(base):
        bpy.ops.wm.open_mainfile(filepath=base)
    log(f"grundfil: {os.path.basename(base)}")


# --- Hjaelpere (som i build_vampires.py) -------------------------------------------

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


def flat_material(name, color, rough=0.7, metal=0.0, glow=0.0, glow_color=None):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if glow:
        bsdf.inputs["Emission Color"].default_value = (*(glow_color or color), 1)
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


def bind(ob):
    a = arm()
    ob.parent = a
    ob.matrix_parent_inverse = a.matrix_world.inverted()
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = a


def set_weights(ob, weights_of):
    """weights_of(punkt) -> {knogle: vaegt}."""
    for v in ob.data.vertices:
        for name, w in weights_of(ob.matrix_world @ v.co).items():
            if w > 0.01:
                g = ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
                g.add([v.index], w, "REPLACE")


def rigid(ob, bone):
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


class BodyWeights:
    """Vaegte fra de naermeste punkter paa kroppen (som kappen i build_humans.py)."""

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
    """Kaabens skoeder: oppe fra baekkenet, laengere nede mere og mere fra laarene (venstre er +X), og under knaeet ogsaa
    fra underbenene, saa stoffet foelger benet i et skridt."""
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
    """Tvaersnittet i hoejden z: (halv bredde, forkant y, bagkant y). Front er -Y."""
    sel = [p for p in pts if abs(p.z - z) < band and abs(p.x) < xmax]
    if not sel:
        return None
    return max(abs(p.x) for p in sel), min(p.y for p in sel), max(p.y for p in sel)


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


def bone_point(name, t):
    b = arm().data.bones[name]
    return arm().matrix_world @ b.head_local.lerp(b.tail_local, t)


def recolor(mat, sat, val, color):
    """Grundfarven gjort blegere/koldere: Hue/Saturation og en farve ganget paa."""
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


def head_mesh():
    return part("SuperHero") or part("Superhero")


# --- Kroppen: slankere, smal kaebe, lange oerer --------------------------------------

LIMBS = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "thigh_l", "calf_l", "thigh_r", "calf_r",
         "upperarm_l", "lowerarm_l", "upperarm_r", "lowerarm_r"]


def nearest_on_bones(p, segments):
    best, bd = None, 9.0
    for a, b in segments:
        ab = b - a
        t = max(0.0, min(1.0, (p - a).dot(ab) / max(ab.length_squared, 1e-9)))
        q = a + ab * t
        d = (p - q).length
        if d < bd:
            best, bd = q, d
    return best


def slim():
    """Alferne er smallere end menneskene: kroppens, armenes og benenes punkter trukket lidt ind mod knoglerne.
    Skelettet og vaegtene roeres ikke, saa animationerne passer stadig. Hovedet og foedderne beholder deres form."""
    a = arm()
    segs = [(a.matrix_world @ a.data.bones[n].head_local, a.matrix_world @ a.data.bones[n].tail_local) for n in LIMBS]
    k = 0.9 if MALE else 0.94
    for o in parts():
        if not any(key in o.name for key in ("Body", "Arms", "Legs")):
            continue
        mw, inv = o.matrix_world, o.matrix_world.inverted()
        for v in o.data.vertices:
            p = mw @ v.co
            q = nearest_on_bones(p, segs)
            # Torsoen trykkes mest fra siderne; laar og arme jaevnt.
            d = p - q
            if p.z > 0.95 and abs(p.x) < 0.22:
                d = Vector((d.x * k, d.y * (k + 0.04), d.z))
            else:
                d = d * k
            v.co = inv @ (q + d)
            # Bondeskjortens skoed stikkes ind under kaaben (ellers staar kaaben ud som en hylde ved livet).
            if "Body" in o.name and p.z < 1.08:
                t = min((1.08 - p.z) / 0.1, 1.0)
                c = mw @ v.co
                v.co = inv @ Vector((c.x * (1 - 0.22 * t), 0.01 + (c.y - 0.01) * (1 - 0.3 * t), c.z))
    log(f"slankere krop ({k})")


def elf_face():
    """Smallere kaebe og hage, en anelse spidsere ansigt."""
    head = head_mesh()
    eyes = part("Eyes")
    ez = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices)
    mw, inv = head.matrix_world, head.matrix_world.inverted()
    for v in head.data.vertices:
        p = mw @ v.co
        if p.z > ez - 0.02 or p.y > 0.06:
            continue
        t = min((ez - 0.02 - p.z) / 0.1, 1.0)
        p = Vector((p.x * (1 - 0.12 * t), p.y, p.z - 0.006 * t))
        v.co = inv @ p


def elf_ears():
    """Lange, spidse oerer: oereflippens top traekkes op og bagud (ca. 6 cm)."""
    head = head_mesh()
    mw, inv = head.matrix_world, head.matrix_world.inverted()
    pts = [mw @ v.co for v in head.data.vertices]
    for sx in (-1, 1):
        # Oeret er det yderste af hovedet i oejnenes hoejde; spidsen er dets oeverste, bageste del.
        band = [p for p in pts if 1.63 < p.z < 1.74 and -0.03 < p.y < 0.05]
        if not band:
            log("fandt ikke oeret")
            continue
        outer = max(band, key=lambda p: p.x * sx)
        ear = [p for p in band if p.x * sx > outer.x * sx - 0.018]
        tip = max(ear, key=lambda p: p.z + p.y * 0.5)
        for v in head.data.vertices:
            p = mw @ v.co
            if p.x * sx < outer.x * sx - 0.022:
                continue
            d = (p - tip).length
            if d < 0.04:
                k = (1 - d / 0.04) ** 1.5
                v.co = inv @ (p + Vector((sx * 0.035, 0.04, 0.04)) * k)
        log(f"oere {'venstre' if sx > 0 else 'hoejre'}: spids ved ({tip.x:.3f}, {tip.y:.3f}, {tip.z:.3f})")


def cold_skin():
    if DRAGT == "elle":
        for mat in {m for o in parts() for m in o.data.materials if m and m.name.startswith(("MI_Superhero", "MI_Regular"))}:
            recolor(mat, 0.45, 1.3, (1.0, 0.95, 0.9))
        return
    for mat in {m for o in parts() for m in o.data.materials if m and m.name.startswith(("MI_Superhero", "MI_Regular"))}:
        recolor(mat, 0.35, 1.28, (0.86, 0.93, 1.0))


def ice_eyes():
    eyes = part("Eyes")
    mat = eyes.data.materials[0]
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    recolor(mat, 0.4, 1.1, (0.6, 0.88, 1.0))
    bsdf.inputs["Emission Color"].default_value = (0.45, 0.85, 1.0, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.9


# --- Haaret ------------------------------------------------------------------------

SILVER_HAIR = (0.82, 0.86, 0.92)
GOLDEN_HAIR = (0.86, 0.66, 0.36)
HAIR = GOLDEN_HAIR if DRAGT == "elle" else SILVER_HAIR
RIME = (0.75, 0.92, 1.0)


def hair_weights(p):
    if p.z > 1.6:
        return {"Head": 1.0}
    if p.z > 1.48:
        t = (1.6 - p.z) / 0.12
        return {"Head": 1 - t, "neck_01": t}
    t = min((1.48 - p.z) / 0.15, 1.0)
    return {"neck_01": 1 - t, "spine_03": t}


def long_hair(mat, bottom):
    """Glat haar: en skal om kraniet, der falder ned over nakken og ryggen til `bottom`; aabent for ansigtet og
    oererne (de spidse oerer stikker ud gennem haaret)."""
    head = head_mesh()
    hp = [head.matrix_world @ v.co for v in head.data.vertices]
    top = max(p.z for p in hp)
    cy = sum(p.y for p in hp) / len(hp) + 0.01
    rows, cols = 18, 20
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + 0.014 + (bottom - top - 0.014) * t
        if z > 1.64:
            k = min(1.0, (top + 0.014 - z) / 0.1)
            rx = 0.088 * math.sqrt(max(k * (2 - k), 0.05)) + 0.008
            ry = 0.112 * math.sqrt(max(k * (2 - k), 0.05)) + 0.01
            wrap = math.radians(128 + 52 * (1 - k))
            yc = cy
        else:
            u = (1.64 - z) / max(1.64 - bottom, 0.1)
            rx = 0.085 + 0.05 * u
            ry = 0.08 + 0.02 * u
            wrap = math.radians(110 - 45 * u)
            yc = cy + 0.035 + 0.06 * u
        ring = []
        for c in range(cols + 1):
            a = -wrap + 2 * wrap * c / cols
            zz = z
            if r == rows:
                zz += 0.025 * math.sin(c * 2.1) + 0.015 * math.cos(c * 3.7)
            ring.append(Vector((math.sin(a) * rx, yc + math.cos(a) * ry, zz)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=False)
    ob = new_object(PREFIX + "Haar", verts, faces, mat)
    set_weights(ob, hair_weights)
    bind(ob)
    return ob


def tube(points, radii, seg=8):
    """Et roer langs en kurve af punkter (fletninger, pels)."""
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


def braids(mat, pearl_mat):
    """To fletninger fra bag oererne ned over brystet med rimperler (smaa iskugler) i enderne."""
    obs = []
    verts, faces, pv, pf = [], [], [], []
    body = body_points(("Body",))
    for sx in (-1, 1):
        pts, radii = [], []
        for i in range(16):
            t = i / 15
            z = 1.66 - 0.5 * t
            # Bag oeret, ned langs halsen og frem over kravebenet, saa den ligger paa brystet.
            if z > 1.52:
                u = (1.66 - z) / 0.14
                p = Vector((sx * (0.085 + 0.01 * u), 0.03 - 0.1 * u, z))
            else:
                half, front, _ = section(body, z, band=0.05, xmax=0.2) or (0.16, -0.1, 0.1)
                p = Vector((sx * 0.095, front - 0.022, z))
            # Fletningens snoning: skiftevis lidt til siden.
            p.x += sx * 0.006 * math.sin(i * 2.4)
            pts.append(p)
            radii.append(0.021 * (1 - 0.35 * t) * (0.85 + 0.15 * math.cos(i * 2.4)))
        v2, f2 = tube(pts, radii)
        base = len(verts)
        verts += v2
        faces += [tuple(base + i for i in f) for f in f2]
        for k, t in enumerate((0.42, 0.7, 1.0)):
            c = pts[min(int(t * 15), 15)]
            bm = bmesh.new()
            bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.013 + 0.004 * (k == 2))
            off = len(pv)
            pv += [c + v.co for v in bm.verts]
            pf += [tuple(off + v.index for v in f.verts) for f in bm.faces]
            bm.free()
    ob = new_object(PREFIX + "Fletninger", verts, faces, mat)
    upper = BodyWeights([o for o in parts() if any(k in o.name for k in ("Body",))])

    def w(p):
        return hair_weights(p) if p.z > 1.48 else upper(p)
    set_weights(ob, w)
    bind(ob)
    obs.append(ob)
    pearls = new_object(PREFIX + "Rimperler", pv, pf, pearl_mat)
    set_weights(pearls, w)
    bind(pearls)
    obs.append(pearls)
    return obs


def hair():
    for key in ("Hair", "Beard", "Buns"):
        remove(key)
    silver = flat_material("FA_Haar", HAIR, 0.45)
    brows = part("Eyebrows")
    if brows:
        brows.data.materials[0] = silver
    rime = flat_material("FA_Rim", RIME, 0.15, glow=0.6, glow_color=(0.55, 0.85, 1.0))
    if MALE:
        # Halvlangt, sat op i nakken: en skal til skulderhoejde og en lille knude bagpaa.
        long_hair(silver, 1.42)
        knot = bmesh.new()
        bmesh.ops.create_uvsphere(knot, u_segments=10, v_segments=6, radius=0.034)
        head = head_mesh()
        hp = [head.matrix_world @ v.co for v in head.data.vertices]
        back = max(p.y for p in hp)
        c = Vector((0, back + 0.03, 1.69))
        verts = [c + Vector((v.co.x, v.co.y * 0.8, v.co.z * 1.1)) for v in knot.verts]
        faces = [tuple(v.index for v in f.verts) for f in knot.faces]
        knot.free()
        ob = new_object(PREFIX + "Haarknude", verts, faces, silver)
        rigid(ob, "Head")
    elif DRAGT == "elle":
        long_hair(silver, 0.98)
    else:
        long_hair(silver, 1.12)
        braids(silver, rime)


# --- Dragterne (fase 1: flade farver) ------------------------------------------------

NIGHT = (0.035, 0.06, 0.16)
NIGHT_LIGHT = (0.09, 0.14, 0.3)
SILVER = (0.72, 0.76, 0.82)
WHITE_ROBE = (0.86, 0.88, 0.92)
ELLE_ROBE = (0.8, 0.86, 0.8)
IVY = (0.12, 0.26, 0.08)
PETAL = (0.95, 0.9, 0.82)
GREY_ROBE = (0.55, 0.6, 0.68)
FOX = (0.93, 0.94, 0.96)
AURORA = (0.1, 0.62, 0.55)
RUNE_GLOW = (0.45, 0.9, 1.0)
ICE = (0.7, 0.88, 1.0)


def body_upper():
    return BodyWeights([o for o in parts() if any(k in o.name for k in ("Body", "Arms", "Legs"))])


def rune_band(ob, mat, z0, z1):
    """Fladerne mellem z0 og z1 faar runematerialet (en gloedende bort ved kanten)."""
    ob.data.materials.append(mat)
    slot = len(ob.data.materials) - 1
    mw = ob.matrix_world
    for p in ob.data.polygons:
        z = (mw @ p.center).z
        if z0 <= z <= z1:
            p.material_index = slot


def robe_profile(top, flare, margin=0.018):
    """Kaabens tvaersnit som funktion af hoejden: (halv bredde, halv dybde, midte y). Glat og jaevnt udstaaende fra
    livet, saa den ikke foelger benenes buler."""
    pts = body_points(("Body", "Legs"))
    half, front, back = section(pts, top, band=0.05, xmax=0.22) or (0.17, -0.11, 0.12)
    hips = section(pts, 0.92, band=0.05, xmax=0.24) or (half, front, back)
    rx0, ry0 = half + margin, (back - front) / 2 + margin
    hx, hy = hips[0] + margin + 0.01, (hips[2] - hips[1]) / 2 + margin + 0.01
    mid = (front + back) / 2 + 0.01

    def at(z):
        t = min(max((top - z) / (top - 0.0), 0.0), 1.0)
        k = t ** 1.5
        # Fra livet ud over hofterne (blid overgang), derefter jaevnt udad til kanten.
        h = min(max((top - z) / max(top - 0.92, 0.05), 0.0), 1.0)
        h = h * h * (3 - 2 * h)
        rx = max(rx0 + (hx - rx0) * h, rx0) + flare * k
        ry = max(ry0 + (hy - ry0) * h, ry0) + flare * 0.75 * k
        return rx, ry, mid
    return at


def robe(name, top, bottom, mat, flare=0.22, margin=0.018, cols=32, rows=20, open_front=0.0, prof=None):
    """Lang kaabe fra livet til anklerne, rundt om begge ben; open_front > 0 giver en aabning fortil."""
    prof = prof or robe_profile(top, flare, margin)
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + (bottom - top) * t
        rx, ry, mid = prof(z)
        ring = []
        for c in range(cols + (1 if open_front else 0)):
            a = (open_front + (2 * math.pi - 2 * open_front) * c / cols) if open_front else 2 * math.pi * c / cols
            # Bloede folder, der bliver dybere nedad.
            fold = 1 + 0.03 * t * math.sin(c * 8 * 2 * math.pi / cols)
            ring.append(Vector((math.sin(a) * rx * fold, mid - math.cos(a) * ry * fold, z)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=not open_front)
    ob = new_object(PREFIX + name, verts, faces, mat)
    set_weights(ob, skirt_weights(top=min(top, 0.98), bottom=bottom))
    bind(ob)
    return ob


def sash(mat, prof, top, high=0.04):
    """Et bredt skaerf om livet, der daekker kaabens overkant."""
    cols = 32
    rings = []
    for z in (top + high, top - high * 0.75):
        rx, ry, mid = prof(top)
        rings.append([Vector((math.sin(2 * math.pi * c / cols) * (rx + 0.008), mid - math.cos(2 * math.pi * c / cols) * (ry + 0.008), z))
                      for c in range(cols)])
    verts, faces = ring_mesh(rings, cols)
    ob = new_object(PREFIX + "Skaerf", verts, faces, mat)
    rigid(ob, "pelvis")
    return ob


def collar(name, mat, z0=1.47, z1=1.63, r0=0.1, r1=0.128, open_front=0.85):
    """Hoej, stiv krave om halsen, aaben fortil og bredere foroven."""
    cols = 18
    rings = []
    for z, r in ((z0, r0), ((z0 + z1) / 2, (r0 + r1) / 2 - 0.004), (z1, r1)):
        ring = []
        for c in range(cols + 1):
            a = open_front + (2 * math.pi - 2 * open_front) * c / cols
            ring.append(Vector((math.sin(a) * r, 0.03 - math.cos(a) * r * 0.9, z)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=False)
    ob = new_object(PREFIX + name, verts, faces, mat)
    set_weights(ob, lambda p: {"spine_03": 1 - min(max((p.z - z0) / (z1 - z0), 0.0), 1.0),
                                "neck_01": min(max((p.z - z0) / (z1 - z0), 0.0), 1.0)})
    bind(ob)
    return ob


def fur_mantle(mat):
    """Hvid raevepels om skuldrene: en tyk, buet ring, der ligger paa kravebenene og over skulderbladene."""
    pts = body_points(("Body",), zmax=1.6)
    rows, cols = 6, 32
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = 1.54 - 0.15 * t
        half, front, back = section(pts, z, band=0.04, xmax=0.22) or (0.17, -0.1, 0.12)
        mid = (front + back) / 2
        puff = 0.035 * math.sin(t * math.pi) + 0.02
        rx = half + puff + 0.01 * t
        ry = (back - front) / 2 + puff
        ring = []
        for c in range(cols):
            a = 2 * math.pi * c / cols
            tuft = 1 + 0.05 * math.sin(c * 2.7 + r * 1.3) * (r >= rows - 1)
            ring.append(Vector((math.sin(a) * rx * tuft, mid - math.cos(a) * ry * tuft, z - 0.015 * (r == rows) * abs(math.sin(c * 1.7)))))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols)
    ob = new_object(PREFIX + "Pels", verts, faces, mat)
    upper = body_upper()

    def no_arms(p):
        # Pelsen ligger paa skuldrene og maa ikke foelge overarmen, naar armen loeftes: armens vaegt flyttes til
        # kravebenet paa samme side.
        out = {}
        for name, w in upper(p).items():
            if name.startswith(("upperarm", "lowerarm", "hand")):
                name = "clavicle_" + name[-1]
            out[name] = out.get(name, 0.0) + w
        return out
    set_weights(ob, no_arms)
    bind(ob)
    return ob


def stole(mat, prof):
    """Praestens stola: to smalle baand fra nakken ned over brystet og ned foran kaaben til knaeene."""
    pts = body_points(("Body",))
    verts, faces = [], []
    rows = 20
    for sx in (-1, 1):
        base = len(verts)
        for r in range(rows + 1):
            t = r / rows
            z = 1.56 - (1.56 - 0.45) * t
            x = sx * (0.065 + 0.03 * min(t * 4, 1.0))
            if z > 1.06:
                half, front, _ = section(pts, z, band=0.06, xmax=0.2) or (0.17, -0.11, 0.12)
                y = front - 0.012
            else:
                rx, ry, mid = prof(z)
                # Punktet paa kaabens forside ud for x.
                y = mid - ry * math.sqrt(max(1 - (x / rx) ** 2, 0.0)) - 0.012
            for dx in (-0.032, 0.032):
                verts.append(Vector((x + dx, y, z)))
        for r in range(rows):
            i = base + r * 2
            faces.append((i, i + 1, i + 3, i + 2))
    ob = new_object(PREFIX + "Stola", verts, faces, mat)
    # Egne UV'er langs baandet (u paa tvaers, v nedad i baandbredder), som broderiet tegnes efter.
    uv = ob.data.uv_layers.new(name="UVMap")
    for loop in ob.data.loops:
        k = loop.vertex_index % ((rows + 1) * 2)
        uv.data[loop.index].uv = (k % 2, (k // 2) / rows * 17)
    set_weights(ob, skirt_weights(top=1.0, bottom=0.45, share=0.85, upper=body_upper()))
    bind(ob)
    return ob


def diadem(mat):
    """Et diadem af is: en tynd ring om panden med takker, der stiger mod midten."""
    head = head_mesh()
    eyes = part("Eyes")
    ez = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices)
    hp = [head.matrix_world @ v.co for v in head.data.vertices]
    z = ez + 0.055
    ring = [p for p in hp if abs(p.z - z) < 0.01]
    # Oererne stikker ud her; bredden maales paa pandens forreste halvdel.
    rx = max(abs(p.x) for p in ring if p.y < 0.0) + 0.02
    front = min(p.y for p in ring) - 0.012
    back = max(p.y for p in ring) + 0.02
    cy, ry = (front + back) / 2, (back - front) / 2
    n = 32
    verts, faces = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        x, y = math.sin(a) * rx, cy - math.cos(a) * ry
        tilt = 0.0
        verts += [Vector((x, y, z - 0.006 - tilt)), Vector((x, y, z + 0.006 - tilt))]
    for i in range(n):
        a, b = 2 * i, 2 * ((i + 1) % n)
        faces.append((a, b, b + 1, a + 1))
    # Takker fortil: spidse iskrystaller, hoejest i midten.
    for k in range(-3, 4):
        a = k * 0.16
        x, y = math.sin(a) * rx, cy - math.cos(a) * ry - 0.002
        h = 0.055 - 0.012 * abs(k)
        base = len(verts)
        w = 0.008
        verts += [Vector((x - w * math.cos(a), y - w * math.sin(a), z)), Vector((x + w * math.cos(a), y + w * math.sin(a), z)),
                  Vector((x, y - 0.006, z)), Vector((x + 0.0, y - 0.002, z + h))]
        faces += [(base, base + 2, base + 3), (base + 2, base + 1, base + 3), (base + 1, base, base + 3)]
    ob = new_object(PREFIX + "Diadem", verts, faces, mat, smooth=False)
    rigid(ob, "Head")
    return ob


def wreath(leaf_mat, petal_mat):
    """En krans af vedbend med smaa hvide blomster om panden: korte blade paa skraa hele vejen rundt."""
    head = head_mesh()
    eyes = part("Eyes")
    ez = sum((eyes.matrix_world @ v.co).z for v in eyes.data.vertices) / len(eyes.data.vertices)
    hp = [head.matrix_world @ v.co for v in head.data.vertices]
    z0 = ez + 0.068
    ring = [p for p in hp if abs(p.z - z0) < 0.012]
    rx = max(abs(p.x) for p in ring if p.y < 0.0) + 0.022
    front, back = min(p.y for p in ring) - 0.016, max(p.y for p in ring) + 0.026
    cy, ry = (front + back) / 2, (back - front) / 2
    at = lambda a, out=0.0: Vector((math.sin(a) * (rx + out), cy - math.cos(a) * (ry + out), z0 + 0.012 * math.cos(a + math.pi)))
    leaves, leaf_faces, petals, petal_faces = [], [], [], []
    for i in range(54):
        a = 2 * math.pi * i / 54
        p, side = at(a), 1 if i % 2 else -1
        along = (at(a + 0.05) - p).normalized()
        out = Vector((math.sin(a), -math.cos(a), 0))
        tip = p + along * 0.034 + Vector((0, 0, side * 0.017)) + out * 0.012
        wide = Vector((0, 0, 0.011)) - along * 0.004
        mid = p + (tip - p) * 0.45 + out * 0.004
        k = len(leaves)
        leaves += [p, mid + wide, tip, mid - wide]
        leaf_faces += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 1, k)]
    for i in range(13):
        a = 2 * math.pi * (i + 0.35 * math.sin(i * 2.7)) / 13
        c, out = at(a, 0.012), Vector((math.sin(a), -math.cos(a), 0.25)).normalized()
        right = out.cross(Vector((0, 0, 1))).normalized()
        up = right.cross(out)
        size = 0.015 + 0.004 * math.sin(i * 5.1)
        for q in range(5):
            b = 2 * math.pi * q / 5
            d = right * math.cos(b) + up * math.sin(b)
            e = right * -math.sin(b) + up * math.cos(b)
            k = len(petals)
            petals += [c, c + d * size * 0.7 + e * size * 0.42 + out * 0.004, c + d * size + out * 0.002, c + d * size * 0.7 - e * size * 0.42 + out * 0.004]
            petal_faces += [(k, k + 1, k + 2, k + 3), (k + 3, k + 2, k + 1, k)]
    rigid(new_object(PREFIX + "Krans", leaves, leaf_faces, leaf_mat, smooth=False), "Head")
    rigid(new_object(PREFIX + "Blomster", petals, petal_faces, petal_mat, smooth=False), "Head")


def slim_waist(top, dress, ivy):
    """Kjolens skoert fra den smalle talje ud over hofterne, med et baelte af vedbend, hvor det begynder."""
    half, front, back = section(body_points(("Body",)), top, band=0.03, xmax=0.2)
    hips = section(body_points(("Body", "Legs")), 0.95, band=0.05, xmax=0.24)

    def prof(z):
        h = min(max((top - z) / (top - 0.93), 0.0), 1.0)
        h = h * h * (3 - 2 * h)
        t = max(0.0, (0.95 - z) / 0.95) ** 1.35
        rx = half + 0.008 + (hips[0] + 0.02 - half) * h + 0.2 * t
        ry = (back - front) / 2 + 0.008 + ((hips[2] - hips[1]) / 2 + 0.02 - (back - front) / 2) * h + 0.17 * t
        return rx, ry, (front + back) / 2 + ((hips[1] + hips[2]) / 2 - (front + back) / 2) * h
    robe("Kaabe_Legs", top, 0.03, dress, rows=26, cols=48, prof=prof)
    sash(ivy, prof, top - 0.01, 0.018)


def outfit():
    """Dragten. Navnene paa _Body og _Legs faar udstyrets farve i spillet (CharacterView: chestParts, legParts);
    pels, stola, haar og diadem hedder noget andet, saa de beholder deres farve."""
    cloth = next((m for o in parts() for m in o.data.materials if m and m.name.startswith("MI_Peasant")), None)
    runes = flat_material("FA_Runer", (0.2, 0.5, 0.65), 0.3, glow=2.2, glow_color=RUNE_GLOW)
    for key in ("Kappe", "Pung"):
        remove(key)
    if DRAGT == "elle":
        # Lang, bleg kjole uden krave, et baelte af vedbend og en krans i haaret. Intet gloeder: maanen goer arbejdet.
        dress = flat_material("FA_Kaabe", ELLE_ROBE, 0.75)
        ivy = flat_material("FA_Skaerf", IVY, 0.7)
        skin = flat_material("FA_Hud", (0.8, 0.62, 0.52), 0.55)
        # Bondepigens liv og aermer bliver en del af kjolen, stropperne om haandleddet vedbend og handskerne haender.
        for ob in [o for o in parts() if cloth.name in [m.name for m in o.data.materials if m]]:
            ob.data.materials.clear()
            for mat in (dress, ivy, skin):
                ob.data.materials.append(mat)
            for p in ob.data.polygons:
                x = abs((ob.matrix_world @ p.center).x)
                p.material_index = 0 if x < 0.42 else 1 if x < 0.53 else 2
        slim_waist(1.13, dress, ivy)
        wreath(flat_material("FA_Blade", IVY, 0.6), flat_material("FA_Kronblade", PETAL, 0.6))
    elif DRAGT == "mage":
        # Nattebla kaabe med hoej krave og soelvbroderede runer forneden; hvid raevepels om skuldrene.
        recolor(cloth, 0.5, 0.9, (0.36, 0.46, 0.7))
        mat = flat_material("FA_Kaabe", NIGHT, 0.65)
        ob = robe("Kaabe_Legs", 1.06, 0.06, mat, flare=0.2, open_front=0.2)
        rune_band(ob, runes, 0.1, 0.17)
        sash(flat_material("FA_Skaerf", SILVER, 0.4, 0.6), robe_profile(1.06, 0.2), 1.06)
        collar("Krave", flat_material("FA_Krave", NIGHT_LIGHT, 0.5))
        fur_mantle(flat_material("FA_Pels", FOX, 0.9))
    else:
        # Hvid og soelvgraa kaabe, stola i nordlysets farver og et diadem af is.
        recolor(cloth, 0.15, 1.35, (0.9, 0.92, 0.97))
        mat = flat_material("FA_Kaabe", WHITE_ROBE, 0.7)
        ob = robe("Kaabe_Legs", 1.06, 0.05, mat, flare=0.24)
        rune_band(ob, runes, 0.09, 0.15)
        sash(flat_material("FA_Skaerf", GREY_ROBE, 0.5, 0.3), robe_profile(1.06, 0.24), 1.06)
        stole(flat_material("FA_Stola", AURORA, 0.5, glow=0.4, glow_color=(0.2, 0.9, 0.7)), robe_profile(1.06, 0.24))
        diadem(flat_material("FA_Is", ICE, 0.08, glow=1.2, glow_color=(0.55, 0.85, 1.0)))



# --- Fase 2: detaljer, bagning og praecis 3 materialer --------------------------------
# Detaljerne laves foerst som procedurale knuder (stofvaevning, rim ved kanten, pelsstraa, haarstraa, runetegn,
# frostbidte oerespidser), og bages saa med Cycles ned i tre atlas paa 1024 px: Hud, Dragt og Haar. Hvert atlas har
# farve (med lidt AO ganget paa), normalkort og ORM (AO, ruhed, metal) samt et gloedekort, hvor noget gloeder.
# Bagningen er deterministisk: alle stoejknuder har faste vaerdier.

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


def rime_edge(nt, bsdf, base, z_top, z_bottom, amount=0.85):
    """Rimfrost, der er kravlet op i stoffet forneden: en blød, hvid rand med fjerformede iskrystaller
    (strakt stoej), der naar ujaevnt op."""
    edge = math_node(nt, "SUBTRACT", 1.0, z_band(nt, z_bottom, z_top))
    reach = ramp(nt, noise(nt, coords(nt, (1, 1, 1)), 6, 3), [(0.35, (0.55,) * 3), (0.65, (1.25,) * 3)])
    edge = math_node(nt, "MULTIPLY", edge, reach)
    feathers = ramp(nt, noise(nt, coords(nt, (30, 30, 90)), 1, 6, 0.7, 2.0), [(0.4, (0.0,) * 3), (0.62, (1.0,) * 3)])
    fac = math_node(nt, "ADD", math_node(nt, "POWER", edge, 2.2), math_node(nt, "MULTIPLY", feathers, math_node(nt, "MULTIPLY", edge, 0.5)))
    fac = math_node(nt, "MULTIPLY", fac, amount, clamp=True)
    col = mix_rgb(nt, fac, base, (0.8, 0.9, 1.0))
    rough = bsdf.inputs["Roughness"].default_value
    nt.links.new(mix_val(nt, fac, rough, 0.35), bsdf.inputs["Roughness"])
    return col, fac


def detail_cloth(mat, color, rime=None, folds=0.25, weave=0.12):
    """Stof: farvevariation, lodrette folder, en fin vaevning i bump og evt. rim forneden."""
    nt, bsdf = nodes_of(mat)
    var = noise(nt, coords(nt, (1, 1, 1)), 7, 4)
    fold = noise(nt, coords(nt, (9, 9, 0.7)), 1, 3)
    shade = ramp(nt, math_node(nt, "ADD", math_node(nt, "MULTIPLY", var, 0.4), math_node(nt, "MULTIPLY", fold, 0.6)),
                 [(0.25, (1 - folds,) * 3), (0.75, (1 + folds * 0.4,) * 3)])
    col = mix_rgb(nt, 1.0, color, shade, "MULTIPLY")
    # Fin hoer-struktur: stoej i to retninger (ingen regelmaessig vaevning, den giver moiré i 1024 px).
    linen = math_node(nt, "ADD", noise(nt, coords(nt, (260, 260, 40)), 1, 2), noise(nt, coords(nt, (40, 40, 260)), 1, 2))
    height = math_node(nt, "ADD", math_node(nt, "MULTIPLY", linen, 0.05), math_node(nt, "MULTIPLY", fold, 1.0))
    if rime:
        col, fac = rime_edge(nt, bsdf, col, *rime)
        height = math_node(nt, "ADD", height, math_node(nt, "MULTIPLY", fac, 0.25))
    nt.links.new(col, bsdf.inputs["Base Color"])
    bump(nt, bsdf, height, weave + 0.15, 0.02)


def detail_runes(mat, color, glow_color, strength, z0, z1):
    """Runebaandet: en raekke kantede runer (en stav og skraa grene, som paa kaempernes sten) mellem to
    soelvlinjer. Runerne gloeder; baandet imellem er moerkt soelv. Om kaaben regnes vinklen, op ad hoejden."""
    nt, bsdf = nodes_of(mat)
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    around = math_node(nt, "MULTIPLY", math_node(nt, "ARCTAN2", sep.outputs["X"], sep.outputs["Y"]), 56 / (2 * math.pi))
    v = math_node(nt, "MULTIPLY", math_node(nt, "SUBTRACT", sep.outputs["Z"], z0), 1 / (z1 - z0))
    cell = math_node(nt, "FLOOR", around)
    u = math_node(nt, "SUBTRACT", math_node(nt, "FRACT", around), 0.5)
    wn = nt.nodes.new("ShaderNodeTexWhiteNoise")
    wn.noise_dimensions = "1D"
    nt.links.new(cell, wn.inputs["W"])
    r = wn.outputs["Value"]
    sign = math_node(nt, "SUBTRACT", math_node(nt, "MULTIPLY", math_node(nt, "GREATER_THAN", r, 0.5), 2.0), 1.0)
    w = 0.07
    stave = math_node(nt, "LESS_THAN", math_node(nt, "ABSOLUTE", u), w)
    # Gren 1: skraa fra staven op mod hoejre eller venstre i oeverste halvdel.
    b1 = math_node(nt, "LESS_THAN", math_node(nt, "ABSOLUTE", math_node(nt, "SUBTRACT", u,
                   math_node(nt, "MULTIPLY", sign, math_node(nt, "MULTIPLY", math_node(nt, "SUBTRACT", v, 0.5), 0.55)))), w)
    b1 = math_node(nt, "MULTIPLY", b1, math_node(nt, "GREATER_THAN", v, 0.5))
    # Gren 2 (hver anden rune): modsat skraa i nederste halvdel.
    second = math_node(nt, "GREATER_THAN", math_node(nt, "FRACT", math_node(nt, "MULTIPLY", r, 7.0)), 0.45)
    b2 = math_node(nt, "LESS_THAN", math_node(nt, "ABSOLUTE", math_node(nt, "ADD", u,
                   math_node(nt, "MULTIPLY", sign, math_node(nt, "MULTIPLY", math_node(nt, "SUBTRACT", v, 0.45), 0.55)))), w)
    b2 = math_node(nt, "MULTIPLY", math_node(nt, "MULTIPLY", b2, math_node(nt, "LESS_THAN", v, 0.45)), second)
    glyph = math_node(nt, "MAXIMUM", stave, math_node(nt, "MAXIMUM", b1, b2))
    inside = math_node(nt, "MULTIPLY", math_node(nt, "GREATER_THAN", v, 0.2), math_node(nt, "LESS_THAN", v, 0.8))
    glyph = math_node(nt, "MULTIPLY", glyph, inside)
    border = math_node(nt, "MAXIMUM", math_node(nt, "LESS_THAN", v, 0.09), math_node(nt, "GREATER_THAN", v, 0.91))
    base = mix_rgb(nt, border, (0.1, 0.13, 0.2), color)
    nt.links.new(mix_rgb(nt, glyph, base, (0.75, 0.92, 1.0)), bsdf.inputs["Base Color"])
    nt.links.new(ramp(nt, glyph, [(0.0, (0,) * 3), (1.0, glow_color)]), bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = strength
    bsdf.inputs["Metallic"].default_value = 0.6
    bsdf.inputs["Roughness"].default_value = 0.35
    bump(nt, bsdf, math_node(nt, "SUBTRACT", 1.0, math_node(nt, "MAXIMUM", glyph, border)), 0.4, 0.003)


def detail_fur(mat, color):
    """Pels: lange straa nedad (stoej strakt i hoejden), graa spidser og et kraftigt bump."""
    nt, bsdf = nodes_of(mat)
    strands = noise(nt, coords(nt, (220, 220, 14)), 1, 4, 0.5, 0.6)
    clump = noise(nt, coords(nt, (14, 14, 3)), 1, 3)
    h = math_node(nt, "ADD", math_node(nt, "MULTIPLY", strands, 0.7), math_node(nt, "MULTIPLY", clump, 0.3))
    col = ramp(nt, h, [(0.3, tuple(c * 0.62 for c in color)), (0.55, tuple(c * 0.92 for c in color)), (0.8, color)])
    nt.links.new(col, bsdf.inputs["Base Color"])
    nt.links.new(mix_val(nt, h, 0.95, 0.75), bsdf.inputs["Roughness"])
    bump(nt, bsdf, h, 0.35, 0.01)


def detail_hair(mat, color, deep=(0.38, 0.42, 0.5), tips=(0.93, 0.97, 1.0)):
    """Soelvhaar: fine straa langs haarets loeb (mest nedad), moerkere inderst og et koldt skaer i spidserne."""
    nt, bsdf = nodes_of(mat)
    strands = noise(nt, coords(nt, (160, 160, 6)), 1, 5, 0.6, 0.8)
    locks = noise(nt, coords(nt, (22, 22, 2)), 1, 2)
    h = math_node(nt, "ADD", math_node(nt, "MULTIPLY", strands, 0.6), math_node(nt, "MULTIPLY", locks, 0.4))
    col = ramp(nt, h, [(0.25, deep), (0.5, tuple(c * 0.85 for c in color)), (0.75, color), (0.9, tips)])
    nt.links.new(col, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.42
    bump(nt, bsdf, h, 0.45, 0.01)


def detail_metal(mat, color, brushed=True):
    nt, bsdf = nodes_of(mat)
    scratch = noise(nt, coords(nt, (6, 6, 220) if brushed else (40, 40, 40)), 1, 3)
    nt.links.new(mix_rgb(nt, 1.0, color, ramp(nt, scratch, [(0.3, (0.8,) * 3), (0.7, (1.05,) * 3)]), "MULTIPLY"),
                 bsdf.inputs["Base Color"])
    nt.links.new(mix_val(nt, scratch, 0.3, 0.5), bsdf.inputs["Roughness"])
    bump(nt, bsdf, scratch, 0.15, 0.003)


def detail_stole(mat):
    """Stolaen: nordlysets farver ned ad baandet (groen, turkis, violet), soelvbroderede kanter og en kaede af
    ruder i midten. Broderiet gloeder svagt."""
    nt, bsdf = nodes_of(mat)
    flow = math_node(nt, "ADD", z_band(nt, 0.4, 1.6), math_node(nt, "MULTIPLY", noise(nt, coords(nt, (3, 3, 3)), 1, 2), 0.25))
    col = ramp(nt, flow, [(0.1, (0.35, 0.12, 0.55)), (0.45, (0.05, 0.55, 0.5)), (0.85, (0.15, 0.8, 0.35))])
    uvn = nt.nodes.new("ShaderNodeUVMap")
    uvn.uv_map = "UVMap"
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(uvn.outputs["UV"], sep.inputs["Vector"])
    u = math_node(nt, "SUBTRACT", sep.outputs["X"], 0.5)
    v = math_node(nt, "SUBTRACT", math_node(nt, "FRACT", math_node(nt, "MULTIPLY", sep.outputs["Y"], 0.8)), 0.5)
    edge = math_node(nt, "GREATER_THAN", math_node(nt, "ABSOLUTE", u), 0.36)
    edge = math_node(nt, "MULTIPLY", edge, math_node(nt, "LESS_THAN", math_node(nt, "ABSOLUTE", u), 0.44))
    diamond = math_node(nt, "ADD", math_node(nt, "ABSOLUTE", u), math_node(nt, "MULTIPLY", math_node(nt, "ABSOLUTE", v), 0.55))
    ring = math_node(nt, "MULTIPLY", math_node(nt, "GREATER_THAN", diamond, 0.17), math_node(nt, "LESS_THAN", diamond, 0.24))
    thread = math_node(nt, "MAXIMUM", edge, ring)
    col = mix_rgb(nt, thread, col, (0.85, 0.9, 0.95))
    nt.links.new(col, bsdf.inputs["Base Color"])
    nt.links.new(ramp(nt, thread, [(0.0, (0,) * 3), (1.0, (0.6, 0.95, 1.0))]), bsdf.inputs["Emission Color"])
    bsdf.inputs["Emission Strength"].default_value = 0.8
    bump(nt, bsdf, thread, 0.4, 0.003)


def detail_ice(mat):
    nt, bsdf = nodes_of(mat)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 90
    nt.links.new(coords(nt, (1, 1, 1)), vor.inputs["Vector"])
    nt.links.new(ramp(nt, vor.outputs["Distance"], [(0.0, (0.95, 0.99, 1.0)), (0.6, ICE)]), bsdf.inputs["Base Color"])
    bump(nt, bsdf, vor.outputs["Distance"], 0.5, 0.003)


def frost_bite():
    """Farveattributten Frost paa hovedet: blaalige oerespidser, naesetip og laeber, som om kulden har bidt."""
    head = head_mesh()
    me = head.data
    mw = head.matrix_world
    pts = [mw @ v.co for v in me.vertices]
    ear = [max(pts, key=lambda p: p.x * sx if 1.62 < p.z < 1.8 else -9) for sx in (-1, 1)]
    eyes = part("Eyes")
    ec = sum((eyes.matrix_world @ v.co for v in eyes.data.vertices), Vector()) / len(eyes.data.vertices)
    nose = min((p for p in pts if abs(p.x) < 0.01 and ec.z - 0.07 < p.z < ec.z), key=lambda p: p.y, default=ec)
    lips = min((p for p in pts if abs(p.x) < 0.01 and ec.z - 0.12 < p.z < ec.z - 0.075), key=lambda p: p.y, default=ec)
    spots = [(ear[0], 0.05, 0.9), (ear[1], 0.05, 0.9), (nose, 0.025, 0.45), (lips, 0.022, 0.55)]
    attr = me.color_attributes.new("Frost", "FLOAT_COLOR", "POINT")
    for i, p in enumerate(pts):
        f = 0.0
        for c, r, k in spots:
            d = (p - c).length
            f = max(f, k * max(0.0, 1 - d / r) ** 1.5)
        attr.data[i].color = (f, f, f, 1)
    for mat in {m for m in me.materials if m}:
        nt, bsdf = nodes_of(mat)
        a = nt.nodes.new("ShaderNodeVertexColor")
        a.layer_name = "Frost"
        base = bsdf.inputs["Base Color"]
        src = base.links[0].from_socket if base.links else base.default_value[:3]
        nt.links.new(mix_rgb(nt, a.outputs["Color"], src, (0.42, 0.55, 0.78), "MULTIPLY"), base)


def cut_shafts(top=0.105):
    """Stoevlerne skaeres til lave sko med et rent snit: under dansen stikker skafterne ellers ud af kjolen."""
    for o in parts():
        if not o.name.endswith("_Feet"):
            continue
        bm = bmesh.new()
        bm.from_mesh(o.data)
        to_local = o.matrix_world.inverted()
        cut = bmesh.ops.bisect_plane(
            bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=to_local @ Vector((0, 0, top)),
            plane_no=(to_local.to_3x3() @ Vector((0, 0, 1))).normalized(), clear_outer=True,
        )
        bmesh.ops.holes_fill(bm, edges=[e for e in cut["geom_cut"] if isinstance(e, bmesh.types.BMEdge) and e.is_boundary], sides=0)
        bm.to_mesh(o.data)
        bm.free()


def details():
    """Fase 2a: de procedurale detaljer paa fase 1's materialer."""
    mats = {m.name: m for o in parts() for m in o.data.materials if m}
    mage = DRAGT == "mage"
    if DRAGT == "elle":
        detail_cloth(mats["FA_Kaabe"], ELLE_ROBE, folds=0.35)
        detail_cloth(mats["FA_Skaerf"], IVY, folds=0.2)
        detail_hair(mats["FA_Haar"], HAIR, (0.36, 0.22, 0.09), (1.0, 0.86, 0.6))
        log("fase 2: detaljer")
        return
    detail_cloth(mats["FA_Kaabe"], NIGHT if mage else WHITE_ROBE, rime=(0.5, 0.05))
    detail_runes(mats["FA_Runer"], (0.55, 0.65, 0.75), RUNE_GLOW, 2.2, *((0.1, 0.17) if mage else (0.09, 0.15)))
    detail_metal(mats["FA_Skaerf"], SILVER if mage else GREY_ROBE)
    detail_hair(mats["FA_Haar"], SILVER_HAIR)
    if "FA_Krave" in mats:
        detail_cloth(mats["FA_Krave"], NIGHT_LIGHT, folds=0.15)
    if "FA_Pels" in mats:
        detail_fur(mats["FA_Pels"], FOX)
    if "FA_Stola" in mats:
        detail_stole(mats["FA_Stola"])
    if "FA_Is" in mats:
        detail_ice(mats["FA_Is"])
    frost_bite()
    log("fase 2: detaljer")


# --- Bagningen ---

GROUPS = {
    "Hud": lambda o, names: any(n.startswith(("MI_Superhero", "MI_Regular", "MI_Eyes")) for n in names),
    "Haar": lambda o, names: any(n in ("FA_Haar", "FA_Rim") for n in names),
    "Dragt": lambda o, names: True,
}
FACE_ZOOM = 3.0  # hovedets og oejnenes flader faar saa mange gange mere plads i hudatlasset


def groups():
    out = {k: [] for k in GROUPS}
    for o in parts():
        names = [m.name for m in o.data.materials if m]
        out[next(k for k, f in GROUPS.items() if f(o, names))].append(o)
    return out


def select_only(objs):
    bpy.ops.object.mode_set(mode="OBJECT") if bpy.context.object and bpy.context.object.mode != "OBJECT" else None
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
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
    if name == "Hud":
        # Ansigtet faar mest plads: hovedets og oejnenes UV-oeer skaleres op, foer de pakkes.
        for o in objs:
            mw = o.matrix_world
            uv = o.data.uv_layers["Atlas"].data
            face = o == part("Eyes")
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


def to_image(name, arr, noncolor=False):
    old = bpy.data.images.get(name)
    if old:
        bpy.data.images.remove(old)
    img = bpy.data.images.new(name, ATLAS, ATLAS, alpha=False)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    else:
        # Bagningen giver lineaere vaerdier; billedet gemmes i sRGB.
        rgb = np.clip(arr[..., :3], 0, 1)
        arr = arr.copy()
        arr[..., :3] = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    arr = arr.copy()
    arr[..., 3] = 1.0
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.pack()
    return img


def final_material(name, color, normal, orm, glow):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, bsdf = nodes_of(mat)
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = color
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    n_img = nt.nodes.new("ShaderNodeTexImage")
    n_img.image = normal
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(n_img.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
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


def materials2():
    """Fase 2b: bag hver gruppe til sit atlas og saet de tre faerdige materialer paa."""
    arm().data.pose_position = "REST"
    bpy.context.view_layer.update()
    name = "".join(w.title() for w in MODEL.split("_"))
    everything = parts()
    for grp, objs in groups().items():
        if not objs:
            continue
        mats = list({m for o in objs for m in o.data.materials if m})
        for m in mats:
            explicit_uvmaps(m)
        atlas_uvs(grp, objs)
        color = bake(objs, mats, "EMIT", "Base Color")
        rough = bake(objs, mats, "EMIT", "Roughness")
        metal = bake(objs, mats, "EMIT", "Metallic")
        glow = bake(objs, mats, "EMIT", "Emission")
        normal = bake(objs, mats, "NORMAL", samples=1)
        # AO fra hele figuren (kaaben skygger for benene osv.); kun gruppen er valgt, men alle dele er synlige.
        ao = bake(objs, mats, "AO", samples=48)[..., 0]
        ao = 0.35 + 0.65 * ao
        # Huden faar kun lidt AO i farven (ellers bliver ansigtet graat); dragten mere, saa folderne staar frem.
        k = 0.2 if grp == "Hud" else 0.45
        color[..., :3] *= (1 - k + k * ao)[..., None]
        orm = np.zeros_like(color)
        orm[..., 0], orm[..., 1], orm[..., 2] = ao, rough[..., 0], metal[..., 0]
        has_glow = float(glow[..., :3].max()) > 0.01
        mat = final_material(f"{name}_{grp}", to_image(f"T_{name}_{grp}", color),
                             to_image(f"T_{name}_{grp}_N", normal, True), to_image(f"T_{name}_{grp}_ORM", orm, True),
                             to_image(f"T_{name}_{grp}_E", glow) if has_glow else None)
        for o in objs:
            me = o.data
            me.materials.clear()
            me.materials.append(mat)
            for p in me.polygons:
                p.material_index = 0
            old = me.uv_layers.get("UVMap")
            if old:
                me.uv_layers.remove(old)
            me.uv_layers["Atlas"].name = "UVMap"
            for ca in list(me.color_attributes):
                me.color_attributes.remove(ca)
        log(f"fase 2: {grp} bagt ({len(objs)} dele, gloed: {has_glow})")
    for o in everything:
        o.select_set(False)
    arm().data.pose_position = "POSE"
    used = sorted({m.name for o in parts() for m in o.data.materials if m})
    log(f"fase 2: materialer {used}")
    if "--atlas" in ARGV:
        for img in bpy.data.images:
            if img.name.startswith("T_" + name):
                img.filepath_raw = os.path.join(arg("--atlas"), img.name + ".png")
                img.file_format = "PNG"
                img.save()


# --- Billeder ------------------------------------------------------------------------

def render(prefix):
    scene = bpy.context.scene
    # EEVEE kraever et grafikkort; uden det (fx i skyen) bruges Cycles paa CPU'en.
    try:
        scene.render.engine = "BLENDER_EEVEE_NEXT" if "--cycles" not in ARGV else "CYCLES"
    except TypeError:
        scene.render.engine = "CYCLES"
    if scene.render.engine == "CYCLES" or bpy.app.background and not os.environ.get("DISPLAY") and os.name != "nt":
        scene.render.engine = "CYCLES"
        scene.cycles.device = "CPU"
        scene.cycles.samples = 48
        scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 560, 900
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in type(scene.view_settings).bl_rna.properties["view_transform"].enum_items] else "Filmic"
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.24, 0.28, 0.34, 1)
    bg.inputs["Strength"].default_value = 0.7
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 3.2
    sun.data.color = (1.0, 0.96, 0.9)
    scene.collection.objects.link(sun)
    rim = bpy.data.objects.new("Kant", bpy.data.lights.new("Kant", "SUN"))
    rim.data.energy = 1.4
    rim.data.color = (0.6, 0.8, 1.0)
    scene.collection.objects.link(rim)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.1
    scene.collection.objects.link(cam)
    scene.camera = cam
    for side, rot in (("front", 0.0), ("side", math.radians(-60)), ("back", math.pi)):
        cam.location = (math.sin(rot) * 4, -math.cos(rot) * 4, 0.95)
        cam.rotation_euler = (math.radians(90), 0, rot)
        sun.rotation_euler = (math.radians(50), 0, math.radians(25) + rot)
        rim.rotation_euler = (math.radians(70), 0, rot + math.radians(160))
        scene.render.filepath = f"{prefix}_{MODEL}_{side}.png"
        bpy.ops.render.render(write_still=True)
        log(f"billede: {scene.render.filepath}")


def main():
    open_base()
    for o in parts():
        o.name = PREFIX + o.name[3:] if o.name[:3] in ("HM_", "HF_") else o.name
    slim()
    elf_face()
    elf_ears()
    cold_skin()
    ice_eyes()
    hair()
    outfit()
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
    if DRAGT == "elle":
        cut_shafts()
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if RENDER:
        render(RENDER)


main()

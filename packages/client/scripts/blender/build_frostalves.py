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
    silver = flat_material("FA_Haar", SILVER_HAIR, 0.45)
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
    else:
        long_hair(silver, 1.12)
        braids(silver, rime)


# --- Dragterne (fase 1: flade farver) ------------------------------------------------

NIGHT = (0.035, 0.06, 0.16)
NIGHT_LIGHT = (0.09, 0.14, 0.3)
SILVER = (0.72, 0.76, 0.82)
WHITE_ROBE = (0.86, 0.88, 0.92)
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


def robe(name, top, bottom, mat, flare=0.22, margin=0.018, cols=32, rows=20, open_front=0.0):
    """Lang kaabe fra livet til anklerne, rundt om begge ben; open_front > 0 giver en aabning fortil."""
    prof = robe_profile(top, flare, margin)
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


def sash(mat, prof, top):
    """Et bredt skaerf om livet, der daekker kaabens overkant."""
    cols = 32
    rings = []
    for z in (top + 0.04, top - 0.03):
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
    set_weights(ob, body_upper())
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


def outfit():
    """Dragten. Navnene paa _Body og _Legs faar udstyrets farve i spillet (CharacterView: chestParts, legParts);
    pels, stola, haar og diadem hedder noget andet, saa de beholder deres farve."""
    cloth = next((m for o in parts() for m in o.data.materials if m and m.name.startswith("MI_Peasant")), None)
    runes = flat_material("FA_Runer", (0.2, 0.5, 0.65), 0.3, glow=2.2, glow_color=RUNE_GLOW)
    for key in ("Kappe", "Pung"):
        remove(key)
    if DRAGT == "mage":
        # Nattebla kaabe med hoej krave og soelvbroderede runer forneden; hvid raevepels om skuldrene.
        recolor(cloth, 0.6, 0.45, (0.32, 0.4, 0.62))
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

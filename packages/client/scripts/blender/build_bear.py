"""Bygger frostbjørnen på Frostplateauet: eget firbenet skelet, krop af metaballs, pels og klip (6.90).

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_bear.py -- --fase 1 --render /tmp/bjoern
Skriver art/monsters/frost_bear.blend (grundmodellen med skelet og klip). Med --export (fase 2 og 3) skrives også
de tre farvevarianter art/monsters/frost_bear_<farve>.glb (hvid, brun og graa); pak dem bagefter med
    pnpm --filter @onlinerpg/client realistic-monsters

Valgfrit efter "--":
    --fase N       1: skelet og form i flade farver; 2: pels bagt til teksturer; 3: ogsaa klippene
    --render F     gem billeder (forfra, fra siden, skraat bagfra) som F_frost_bear_<vinkel>.png
    --export       eksportér de tre varianter (kræver fase 3)
    --no-save      gem ikke frost_bear.blend
    --cycles       render med Cycles paa CPU'en

Skelettet (24 knogler, front mod -Y, bjørnen staar paa alle fire med skulderen ca. 0,8 m oppe; spillet skalerer
1,4 gange): root paa jorden, hips, spine_01, spine_02, neck, head, jaw, ear_l/r, tail og pr. side (_l = +X)
shoulder, upperarm, forearm, frontpaw, thigh, shin og hindfoot. Skelettet laves her og roeres ikke bagefter.
Kroppen er metaballs langs skelettet, lavet om til et mesh og remeshet, saa den er glat og lukket; vaegtene er
Blenders automatiske (varmefordeling) med benene holdt paa hver sin side.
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


MODEL = "frost_bear"
FASE = int(arg("--fase", "1"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV
EXPORT = "--export" in ARGV
PREFIX = "Bjoern_"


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


def V(x, y, z):
    return Vector((x, y, z))


# --- Skelettet --------------------------------------------------------------------------

def skeleton_spec():
    bones = [
        ("root", None, V(0, 0, 0), V(0, 0, 0.2)),
        ("hips", "root", V(0, 0.42, 0.74), V(0, 0.2, 0.78)),
        ("spine_01", "hips", V(0, 0.2, 0.78), V(0, -0.05, 0.82)),
        ("spine_02", "spine_01", V(0, -0.05, 0.82), V(0, -0.3, 0.8)),
        ("neck", "spine_02", V(0, -0.3, 0.8), V(0, -0.5, 0.76)),
        ("head", "neck", V(0, -0.5, 0.76), V(0, -0.74, 0.7)),
        ("jaw", "head", V(0, -0.56, 0.69), V(0, -0.76, 0.64)),
        ("tail", "hips", V(0, 0.58, 0.7), V(0, 0.66, 0.62)),
    ]
    for sx, s in ((1, "l"), (-1, "r")):
        bones += [
            (f"ear_{s}", "head", V(sx * 0.08, -0.53, 0.86), V(sx * 0.1, -0.52, 0.93)),
            (f"shoulder_{s}", "spine_02", V(sx * 0.06, -0.24, 0.78), V(sx * 0.17, -0.28, 0.66)),
            (f"upperarm_{s}", f"shoulder_{s}", V(sx * 0.17, -0.28, 0.66), V(sx * 0.17, -0.3, 0.38)),
            (f"forearm_{s}", f"upperarm_{s}", V(sx * 0.17, -0.3, 0.38), V(sx * 0.17, -0.31, 0.08)),
            (f"frontpaw_{s}", f"forearm_{s}", V(sx * 0.17, -0.31, 0.08), V(sx * 0.17, -0.42, 0.03)),
            (f"thigh_{s}", "hips", V(sx * 0.15, 0.4, 0.68), V(sx * 0.16, 0.3, 0.38)),
            (f"shin_{s}", f"thigh_{s}", V(sx * 0.16, 0.3, 0.38), V(sx * 0.16, 0.42, 0.1)),
            (f"hindfoot_{s}", f"shin_{s}", V(sx * 0.16, 0.42, 0.1), V(sx * 0.16, 0.26, 0.03)),
        ]
    return bones


def build_armature():
    data = bpy.data.armatures.new("Armature")
    ob = bpy.data.objects.new("Armature", data)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.mode_set(mode="EDIT")
    for name, parent, head, tail in skeleton_spec():
        eb = data.edit_bones.new(name)
        eb.head, eb.tail = head, tail
        eb.parent = data.edit_bones[parent] if parent else None
        eb.use_connect = False
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


def arm():
    return bpy.data.objects["Armature"]


def bone_point(name, t):
    b = arm().data.bones[name]
    return arm().matrix_world @ b.head_local.lerp(b.tail_local, t)


# --- Materialer (fase 1: flade farver) -------------------------------------------------

FUR = {"hvid": (0.86, 0.83, 0.75), "brun": (0.22, 0.13, 0.07), "graa": (0.42, 0.41, 0.39)}
VARIANT = arg("--farve", "brun")


def material(name, color, rough=0.8, glow=0.0, metal=0.0):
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


def bind(ob):
    a = arm()
    ob.parent = a
    ob.matrix_parent_inverse = a.matrix_world.inverted()
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = a


def rigid(ob, bone):
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


# --- Kroppen af metaballs ----------------------------------------------------------------

def body_elements():
    """(centrum, radier (x, y, z), styrke): en bred, tung krop med skulderpukkel, lavt hoved og tykke ben."""
    els = [
        # Bagparten og maven, lidt lavere end skuldrene.
        (V(0, 0.34, 0.66), (0.24, 0.26, 0.22), 2.0),
        (V(0, 0.08, 0.66), (0.27, 0.3, 0.25), 2.0),
        (V(0, -0.18, 0.66), (0.27, 0.26, 0.26), 2.0),
        # Pukkelen over skuldrene (brunbjørnens muskel), lidt mindre paa en isbjørn.
        (V(0, -0.2, 0.84), (0.17, 0.2, 0.11), 1.4),
        # Hals og hoved: tyk hals, bredt kranie, en kort, kraftig snude.
        (V(0, -0.38, 0.73), (0.17, 0.16, 0.16), 1.6),
        (V(0, -0.53, 0.76), (0.14, 0.12, 0.12), 1.8),
        (V(0, -0.66, 0.7), (0.075, 0.1, 0.07), 1.6),
        (V(0, -0.72, 0.68), (0.055, 0.06, 0.05), 1.4),
        # Halen: en lille stump.
        (V(0, 0.6, 0.68), (0.05, 0.05, 0.05), 1.2),
    ]
    for sx in (1, -1):
        els += [
            # Forben: tykke overarme, kraftige underarme og brede poter.
            (V(sx * 0.17, -0.27, 0.54), (0.1, 0.12, 0.16), 1.8),
            (V(sx * 0.17, -0.3, 0.3), (0.075, 0.08, 0.15), 1.7),
            (V(sx * 0.17, -0.31, 0.13), (0.075, 0.08, 0.1), 1.7),
            (V(sx * 0.17, -0.36, 0.045), (0.085, 0.1, 0.045), 1.7),
            # Bagben: store laar, smallere skinneben og lange fodsaaler.
            (V(sx * 0.16, 0.38, 0.52), (0.11, 0.14, 0.17), 1.8),
            (V(sx * 0.16, 0.38, 0.3), (0.08, 0.09, 0.14), 1.8),
            (V(sx * 0.16, 0.39, 0.14), (0.07, 0.075, 0.1), 1.7),
            (V(sx * 0.16, 0.33, 0.045), (0.075, 0.13, 0.045), 1.7),
            # Oerer: smaa og runde.
            (V(sx * 0.09, -0.52, 0.88), (0.035, 0.02, 0.035), 1.2),
        ]
    return els


META_SCALE = float(arg("--meta", "1.6"))
META_THRESHOLD = float(arg("--thr", "0.6"))


def metaball_body(mat):
    mb = bpy.data.metaballs.new("Bjoernekrop")
    mb.resolution = 0.025
    mb.render_resolution = 0.02
    mb.threshold = META_THRESHOLD
    for c, (rx, ry, rz), k in body_elements():
        el = mb.elements.new(type="ELLIPSOID")
        el.co = c
        # Radierne ovenfor er omtrent kroppens yderside; metaballens felt skal række lidt længere ud, så de
        # flyder sammen.
        el.radius = META_SCALE
        el.size_x, el.size_y, el.size_z = rx, ry, rz
        el.stiffness = k
    ob = bpy.data.objects.new("Bjoernekrop", mb)
    bpy.context.scene.collection.objects.link(ob)
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(deps))
    bpy.data.objects.remove(ob, do_unlink=True)
    body = bpy.data.objects.new(PREFIX + "Krop", me)
    bpy.context.scene.collection.objects.link(body)
    # Remesh: jaevne firkanter, saa vaegtene og pelsens relief opfoerer sig paent; derefter ned til budgettet.
    rm = body.modifiers.new("Remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.018
    rm.use_smooth_shade = True
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.modifier_apply(modifier=rm.name)
    sm = body.modifiers.new("Glat", "SMOOTH")
    sm.factor = 0.6
    sm.iterations = 4
    bpy.ops.object.modifier_apply(modifier=sm.name)
    dec = body.modifiers.new("Decimate", "DECIMATE")
    dec.ratio = min(1.0, 9000 / max(len(body.data.polygons), 1))
    bpy.ops.object.modifier_apply(modifier=dec.name)
    shag(body)
    body.data.materials.append(mat)
    for p in body.data.polygons:
        p.use_smooth = True
    return body


def shag(body, amount=0.012):
    """Pelsens silhuet: punkterne skubbes lidt ud efter en stoej, saa omridset bliver lodent i stedet for glat, mest
    paa ryggen, under maven og bag paa benene."""
    from mathutils import noise
    me = body.data
    me.calc_normals_split() if hasattr(me, "calc_normals_split") else None
    for v in me.vertices:
        p = v.co
        n = v.normal
        k = noise.noise(p * 14.0) * 0.6 + noise.noise(p * 33.0) * 0.4
        under = max(0.0, -n.z) * 0.8 + max(0.0, n.z) * 0.6
        v.co = p + n * (amount * (0.5 + under) * (k + 0.3))


# --- Smaadele: naese, oejne, kloer, taender -----------------------------------------------

def nose(mat):
    c = V(0, -0.775, 0.695)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
    verts = [c + V(v.co.x * 0.032, v.co.y * 0.02, v.co.z * 0.022) for v in bm.verts]
    faces = [tuple(v.index for v in f.verts) for f in bm.faces]
    bm.free()
    ob = new_object(PREFIX + "Naese", verts, faces, mat)
    rigid(ob, "head")
    return ob


def eyes(mat):
    chunks = []
    for sx in (1, -1):
        c = V(sx * 0.056, -0.618, 0.765)
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=0.016)
        base = len(chunks)
        chunks.append(([c + v.co for v in bm.verts], [tuple(v.index for v in f.verts) for f in bm.faces]))
        bm.free()
    verts, faces = [], []
    for v2, f2 in chunks:
        off = len(verts)
        verts += v2
        faces += [tuple(off + i for i in f) for f in f2]
    ob = new_object(PREFIX + "Oejne", verts, faces, mat)
    rigid(ob, "head")
    return ob


def claw(base, direction, length, width):
    d = direction.normalized()
    u = d.cross(V(0, 0, 1)).normalized() if abs(d.z) < 0.9 else V(1, 0, 0)
    w = d.cross(u)
    tip = base + d * length + V(0, 0, -length * 0.35)
    verts = [base + u * width, base + w * width, base - u * width, base - w * width, tip]
    faces = [(0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4), (3, 2, 1, 0)]
    return verts, faces


def claws(mat):
    obs = []
    for sx, s in ((1, "l"), (-1, "r")):
        for bone, y, length in ((f"frontpaw_{s}", -0.43, 0.06), (f"hindfoot_{s}", 0.215, 0.04)):
            verts, faces = [], []
            for k in range(5):
                x = sx * (0.17 if "front" in bone else 0.16) + (k - 2) * 0.026
                v2, f2 = claw(V(x, y, 0.03), V(0, -1, -0.2), length, 0.008)
                off = len(verts)
                verts += v2
                faces += [tuple(off + i for i in f) for f in f2]
            ob = new_object(PREFIX + f"Kloer_{bone}", verts, faces, mat, smooth=False)
            rigid(ob, bone)
            obs.append(ob)
    return obs


def teeth(mat):
    verts, faces = [], []
    for sx in (1, -1):
        for z, d in ((0.665, -1), (0.655, 1)):
            v2, f2 = claw(V(sx * 0.03, -0.74, z), V(0, -0.2, d), 0.022, 0.006)
            off = len(verts)
            verts += v2
            faces += [tuple(off + i for i in f) for f in f2]
    ob = new_object(PREFIX + "Taender", verts, faces, mat, smooth=False)
    rigid(ob, "head")
    return ob


# --- Vaegte --------------------------------------------------------------------------

def auto_weights(body):
    """Blenders automatiske vaegte; bagefter holdes hvert ben paa sin egen side, og hovedets snude til hoved og kaebe."""
    a = arm()
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    body.select_set(True)
    a.select_set(True)
    bpy.context.view_layer.objects.active = a
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    names = {g.index: g.name for g in body.vertex_groups}
    for v in body.data.vertices:
        p = body.matrix_world @ v.co
        side = "l" if p.x > 0 else "r"
        wrong = [g for g in v.groups if names[g.group].endswith("_" + ("r" if side == "l" else "l"))
                 and not names[g.group].startswith("ear")]
        for g in wrong:
            body.vertex_groups[g.group].remove([v.index])
    # Punkter uden vaegt (sker sjaeldent i varmefordelingen) faar den naermeste knogle.
    bones = [(b.name, a.matrix_world @ b.head_local, a.matrix_world @ b.tail_local) for b in a.data.bones if b.name != "root"]
    for v in body.data.vertices:
        if sum(g.weight for g in v.groups) > 0.01:
            continue
        p = body.matrix_world @ v.co

        def dist(b):
            ab = b[2] - b[1]
            t = max(0.0, min(1.0, (p - b[1]).dot(ab) / max(ab.length_squared, 1e-9)))
            return (b[1] + ab * t - p).length
        name = min(bones, key=dist)[0]
        g = body.vertex_groups.get(name) or body.vertex_groups.new(name=name)
        g.add([v.index], 1.0, "REPLACE")
    log(f"vaegte: {len(body.vertex_groups)} grupper")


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
        scene.cycles.samples = 48
        scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 900, 640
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
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = 2.0
    scene.collection.objects.link(cam)
    scene.camera = cam
    for side, rot in (("side", math.radians(-90)), ("front", math.radians(-25)), ("back", math.radians(-150))):
        cam.location = (math.sin(rot) * 5, -math.cos(rot) * 5, 0.58)
        cam.rotation_euler = (math.radians(90), 0, rot)
        sun.rotation_euler = (math.radians(50), 0, math.radians(25) + rot)
        scene.render.filepath = f"{prefix}_{MODEL}_{VARIANT}_{side}.png"
        bpy.ops.render.render(write_still=True)
        log(f"billede: {scene.render.filepath}")


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.armatures, bpy.data.metaballs):
        for d in list(coll):
            coll.remove(d)
    build_armature()
    fur = material(PREFIX + "Pels", FUR[VARIANT], rough=0.95)
    skin = material(PREFIX + "Hud", (0.06, 0.05, 0.05), rough=0.45)
    eye = material(PREFIX + "Oejne", (0.08, 0.05, 0.03), rough=0.1)
    body = metaball_body(fur)
    auto_weights(body)
    nose(skin)
    eyes(eye)
    claws(material(PREFIX + "Kloer", (0.12, 0.1, 0.08), rough=0.4) if FASE < 2 else skin)
    teeth(material(PREFIX + "Taand", (0.85, 0.82, 0.72), rough=0.4) if FASE < 2 else skin)
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts)} dele, ca. {tris} trekanter")
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if RENDER:
        render(RENDER)


main()

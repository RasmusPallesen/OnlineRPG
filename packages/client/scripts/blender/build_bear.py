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
import numpy as np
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


def shag(body, amount=0.014):
    """Pelsens silhuet: punkterne skubbes ud efter to lag stoej, saa omridset bliver lodent og pjusket i stedet for
    glat, mest under maven, bag paa benene og om halsen, hvor pelsen er laengst. Stoejen er strakt i pelsens
    retning (bagud paa kroppen, nedad paa benene), saa det ligner tjavser og ikke knopper."""
    from mathutils import noise
    me = body.data
    for v in me.vertices:
        p = v.co
        n = v.normal
        legs = p.z < 0.45
        q = Vector((p.x * 30, p.y * (30 if legs else 6), p.z * (6 if legs else 30)))
        k = noise.noise(q) * 0.65 + noise.noise(p * 40.0) * 0.35
        longer = max(0.0, -n.z) * 1.3 + (p.z < 0.6) * max(0.0, n.y) * 0.8 + (-0.5 < p.y < -0.25) * 0.8 + 0.4
        v.co = p + n * (amount * longer * (k + 0.35))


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




# --- Fase 2: pels, tuer og tre farver ------------------------------------------------------
# Tre materialer: <Navn>_Pels (kroppen og tuerne; farven bages én gang pr. variant, normal og ORM er fælles),
# <Navn>_Hud (næse, kløer, tænder) og <Navn>_Oejne. Pelsens strå følger kroppen bagud og benene nedad.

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
    if name == "Pels":
        # Hovedet faar mest plads: hovedets UV-oeer skaleres op, foer de pakkes.
        for o in objs:
            mw = o.matrix_world
            uv = o.data.uv_layers["Atlas"].data
            face = False
            for p in o.data.polygons:
                if face or (mw @ p.center).y < -0.45:
                    for li in p.loop_indices:
                        uv[li].uv *= 2.0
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




# Pelsens farver pr. variant: (inderst/mørkest, midt, spidser, ben og poter, snude).
COATS = {
    "hvid": ((0.55, 0.5, 0.4), (0.82, 0.78, 0.66), (0.95, 0.93, 0.86), (0.7, 0.64, 0.52), (0.78, 0.72, 0.6)),
    "brun": ((0.05, 0.028, 0.015), (0.16, 0.09, 0.045), (0.36, 0.23, 0.11), (0.06, 0.035, 0.02), (0.3, 0.2, 0.11)),
    "graa": ((0.05, 0.048, 0.045), (0.16, 0.155, 0.145), (0.48, 0.46, 0.42), (0.07, 0.065, 0.06), (0.3, 0.27, 0.24)),
}
COAT_NODES = {}


def fur_tufts(body, mat, n=420, seed=7):
    """Tuer af pels, der stikker ud af kroppen: tættest under maven, bag paa benene, om halsen og paa pukkelen.
    Hver tue er en lille, flad kegle, der bøjer bagud og nedad; vaegtene kopieres fra kroppens naermeste punkt."""
    import random
    from mathutils.kdtree import KDTree
    rng = random.Random(seed)
    me = body.data
    mw = body.matrix_world
    pts = [(mw @ v.co, (mw.to_3x3() @ v.normal).normalized(), v.index) for v in me.vertices]
    tree = KDTree(len(pts))
    for i, (p, _, _) in enumerate(pts):
        tree.insert(p, i)
    tree.balance()

    def want(p, nrm):
        belly = max(0.0, -nrm.z) * (p.z > 0.4)
        legs_back = (p.z < 0.6) * max(0.0, nrm.y if p.y < 0 else nrm.y * 0.6)
        ruff = (-0.5 < p.y < -0.25) * 0.8
        hump = (p.z > 0.85 and -0.35 < p.y < 0.0) * 0.7
        return min(1.0, belly + legs_back + ruff + hump + 0.12)
    verts, faces, src = [], [], []
    tries = 0
    while len(src) < n and tries < n * 30:
        tries += 1
        p, nrm, idx = pts[rng.randrange(len(pts))]
        if p.y < -0.62 or p.z < 0.06 or rng.random() > want(p, nrm):
            continue
        length = rng.uniform(0.035, 0.075) * (1.25 if nrm.z < -0.3 else 1.0)
        flow = (nrm * 0.55 + Vector((0, 0.45, 0)) + Vector((0, 0, -0.55))).normalized()
        u = nrm.cross(Vector((0, 0, 1))).normalized() if abs(nrm.z) < 0.9 else Vector((1, 0, 0))
        w = flow.cross(u).normalized()
        base = p - nrm * 0.006
        r = rng.uniform(0.012, 0.02)
        off = len(verts)
        verts += [base + u * r, base + w * r * 0.5, base - u * r, base - w * r * 0.5,
                  base + flow * length * 0.55 + nrm * length * 0.12, base + flow * length]
        faces += [(off, off + 1, off + 4), (off + 1, off + 2, off + 4), (off + 2, off + 3, off + 4), (off + 3, off, off + 4),
                  (off, off + 4, off + 5), (off + 1, off + 4, off + 5), (off + 2, off + 4, off + 5), (off + 3, off + 4, off + 5)]
        src += [idx] * 6
    ob = new_object(PREFIX + "Tuer", verts, faces, mat)
    names = {g.index: g.name for g in body.vertex_groups}
    for vi, bi in enumerate(src):
        for g in me.vertices[bi].groups:
            if g.weight > 0.01:
                vg = ob.vertex_groups.get(names[g.group]) or ob.vertex_groups.new(name=names[g.group])
                vg.add([vi], g.weight, "REPLACE")
    bind(ob)
    log(f"tuer: {len(src) // 6}")
    return ob


def detail_fur(mat):
    """Pelsens strå: stoej strakt bagud langs kroppen og nedad paa benene, lyse spidser og mørk underuld, mørkere
    ben og poter, en lysere snude og et kraftigt relief. Farverne ligger i fem farveknuder (COAT_NODES), som
    skiftes for hver variant, før farven bages."""
    nt, bsdf = nodes_of(mat)
    body_strands = noise(nt, coords(nt, (110, 14, 110)), 1, 6, 0.6, 0.8)
    leg_strands = noise(nt, coords(nt, (110, 110, 14)), 1, 6, 0.6, 0.8)
    legs = math_node(nt, "SUBTRACT", 1.0, z_band(nt, 0.3, 0.55))
    strands = mix_val(nt, legs, body_strands, leg_strands)
    clumps = noise(nt, coords(nt, (16, 6, 16)), 1, 3, 0.5, 1.0)
    h = math_node(nt, "ADD", math_node(nt, "MULTIPLY", strands, 0.65), math_node(nt, "MULTIPLY", clumps, 0.35))
    for key in ("under", "mid", "tip", "legs", "muzzle"):
        rgb = nt.nodes.new("ShaderNodeRGB")
        rgb.name = "Pels_" + key
        COAT_NODES[key] = rgb
    col = mix_rgb(nt, ramp(nt, h, [(0.3, (0, 0, 0)), (0.75, (1, 1, 1))]), COAT_NODES["under"].outputs[0], COAT_NODES["mid"].outputs[0])
    col = mix_rgb(nt, math_node(nt, "POWER", math_node(nt, "MULTIPLY", h, 1.25, clamp=True), 6.0), col, COAT_NODES["tip"].outputs[0])
    # Benene og poterne mørkere (eller hos isbjørnen lidt gullige), mest forneden.
    col = mix_rgb(nt, math_node(nt, "MULTIPLY", legs, 0.75), col, mix_rgb(nt, h, COAT_NODES["legs"].outputs[0], COAT_NODES["mid"].outputs[0]))
    # Snuden: alt foran oejnene.
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs["Vector"])
    mr = nt.nodes.new("ShaderNodeMapRange")
    mr.interpolation_type = "SMOOTHSTEP"
    mr.inputs["From Min"].default_value = -0.6
    mr.inputs["From Max"].default_value = -0.68
    nt.links.new(sep.outputs["Y"], mr.inputs["Value"])
    col = mix_rgb(nt, mr.outputs["Result"], col, mix_rgb(nt, h, COAT_NODES["muzzle"].outputs[0], COAT_NODES["tip"].outputs[0]))
    nt.links.new(col, bsdf.inputs["Base Color"])
    nt.links.new(mix_val(nt, h, 0.95, 0.72), bsdf.inputs["Roughness"])
    bump(nt, bsdf, h, 0.75, 0.015)


def set_coat(variant):
    for key, c in zip(("under", "mid", "tip", "legs", "muzzle"), COATS[variant]):
        COAT_NODES[key].outputs[0].default_value = (*c, 1)


def detail_skin(mats):
    """Naesen fugtig og læderagtig, kløerne som mørkt horn med lysere spidser, tænderne gullige."""
    for name, mat in mats.items():
        nt, bsdf = nodes_of(mat)
        n = noise(nt, coords(nt, (1, 1, 1)), 80, 4)
        if name.endswith("Naese"):
            bsdf.inputs["Roughness"].default_value = 0.3
            bump(nt, bsdf, n, 0.6, 0.002)
        elif name.endswith("Kloer"):
            nt.links.new(ramp(nt, z_band(nt, 0.0, 0.04), [(0.0, (0.35, 0.32, 0.27)), (1.0, (0.05, 0.04, 0.035))]), bsdf.inputs["Base Color"])
            bsdf.inputs["Roughness"].default_value = 0.35
        elif name.endswith("Taand"):
            nt.links.new(ramp(nt, n, [(0.3, (0.7, 0.64, 0.5)), (0.7, (0.88, 0.85, 0.75))]), bsdf.inputs["Base Color"])


def materials2():
    """Bager pelsen (farve pr. variant, normal og ORM én gang) og huden; øjnene beholder deres flade materiale."""
    global ATLAS
    arm().data.pose_position = "REST"
    fur_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials and o.data.materials[0].name == PREFIX + "Pels"]
    skin_objs = [o for o in bpy.data.objects if o.type == "MESH" and o.data.materials
                 and o.data.materials[0].name in (PREFIX + "Hud", PREFIX + "Naese", PREFIX + "Kloer", PREFIX + "Taand")]
    images = {}
    for grp, objs, size in (("Pels", fur_objs, 1024), ("Hud", skin_objs, 256)):
        ATLAS = size
        mats = list({m for o in objs for m in o.data.materials if m})
        atlas_uvs(grp, objs)
        normal = bake(objs, mats, "NORMAL")
        rough = bake(objs, mats, "EMIT", "Roughness")
        ao = 0.45 + 0.55 * bake(objs, mats, "AO", samples=32)[..., 0]
        orm = np.zeros_like(normal)
        orm[..., 0], orm[..., 1] = ao, rough[..., 0]
        colors = {}
        for variant in (COATS if grp == "Pels" else ["alle"]):
            if grp == "Pels":
                set_coat(variant)
            c = bake(objs, mats, "EMIT", "Base Color")
            c[..., :3] *= (0.55 + 0.45 * ao)[..., None]
            colors[variant] = to_image(f"T_FrostBjoern_{grp}_{variant}", c)
        mat = final_material2(f"FrostBjoern_{grp}", next(iter(colors.values())), to_image(f"T_FrostBjoern_{grp}_N", normal, True),
                              to_image(f"T_FrostBjoern_{grp}_ORM", orm, True), None, False)
        images[grp] = colors
        for o in objs:
            me = o.data
            me.materials.clear()
            me.materials.append(mat)
            for layer in [l for l in me.uv_layers if l.name != "Atlas"]:
                me.uv_layers.remove(layer)
            me.uv_layers["Atlas"].name = "UVMap"
            me.uv_layers["UVMap"].active_render = True
        log(f"fase 2: {grp} bagt ({len(objs)} dele, {size} px, {len(colors)} farver)")
    eye = bpy.data.materials[PREFIX + "Oejne"]
    eye.name = "FrostBjoern_Oejne"
    arm().data.pose_position = "POSE"
    return images


def use_variant(images, variant):
    """Saetter variantens farvekort paa pelsmaterialet (normal og ORM er fælles)."""
    mat = bpy.data.materials["FrostBjoern_Pels"]
    tex = next(n for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image and n.image.name.startswith("T_FrostBjoern_Pels_")
               and not n.image.name.endswith(("_N", "_ORM")))
    tex.image = images["Pels"][variant]


# --- Billeder ---------------------------------------------------------------------------

def render(prefix, variant):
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
        scene.render.filepath = f"{prefix}_{MODEL}_{variant}_{side}.png"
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
    nose(material(PREFIX + "Naese", (0.04, 0.035, 0.035), rough=0.3) if FASE >= 2 else skin)
    eyes(eye)
    claws(material(PREFIX + "Kloer", (0.12, 0.1, 0.08), rough=0.4))
    teeth(material(PREFIX + "Taand", (0.85, 0.82, 0.72), rough=0.4))
    images = None
    if FASE >= 2:
        detail_fur(fur)
        set_coat(VARIANT)
        detail_skin({m.name: m for m in bpy.data.materials if m.name in (PREFIX + "Naese", PREFIX + "Kloer", PREFIX + "Taand", PREFIX + "Hud")})
        images = materials2()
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
        for variant in ([VARIANT] if images is None else COATS):
            if images is not None:
                use_variant(images, variant)
            render(RENDER, variant)


main()

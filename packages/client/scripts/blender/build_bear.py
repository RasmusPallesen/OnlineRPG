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
        for bone, y, length in ((f"frontpaw_{s}", -0.43, 0.06), (f"hindfoot_{s}", 0.232, 0.045)):
            verts, faces = [], []
            for k in range(5):
                x = sx * (0.17 if "front" in bone else 0.16) + (k - 2) * 0.026
                v2, f2 = claw(V(x, y, 0.03 if "front" in bone else 0.036), V(0, -1, -0.2), length, 0.008)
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
    # Poterne foelger potens knogle, saa kloerne (stive paa samme knogle) bliver siddende.
    for b in a.data.bones:
        if not (b.name.startswith("frontpaw") or b.name.startswith("hindfoot")):
            continue
        h = a.matrix_world @ b.head_local
        t = a.matrix_world @ b.tail_local
        g = body.vertex_groups.get(b.name) or body.vertex_groups.new(name=b.name)
        for v in body.data.vertices:
            p = body.matrix_world @ v.co
            if p.x * h.x <= 0 or abs(p.x - h.x) > 0.16 or not (min(h.y, t.y) - 0.1 < p.y < max(h.y, t.y) + 0.1):
                continue
            w = max(0.0, min(1.0, (h.z + 0.05 - p.z) / 0.07))
            if w <= 0:
                continue
            for vg in v.groups:
                if vg.group != g.index:
                    vg.weight *= (1 - w)
            g.add([v.index], w, "ADD")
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




# --- Fase 3: klippene ---------------------------------------------------------------------
# Seks klip med 24 billeder i sekundet: Idle, Walk, Run (løkker), Attack, Hit og Death. Klippene flytter ikke
# bjørnen frem (klienten gør det). Hvert billede stilles i verdensrummet (drejninger om led) og nøgles som lokale
# drejninger, saa knoglernes akser ikke betyder noget. Positiv drejning om X fører en pote bagud (+Y).

FPS = 24
CLIP_NAMES = ("Idle", "Walk", "Run", "Attack", "Hit", "Death")


def rot_about(bone, deg, axis, pivot=None):
    pb = arm().pose.bones[bone]
    p = pivot if pivot is not None else pb.matrix.to_translation()
    pb.matrix = Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-p) @ pb.matrix
    bpy.context.view_layer.update()


def move(bone, delta):
    pb = arm().pose.bones[bone]
    pb.matrix = Matrix.Translation(delta) @ pb.matrix
    bpy.context.view_layer.update()


def reset_pose():
    for pb in arm().pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


LEGS = (("frontleg_l", "upperarm_l", "forearm_l", "frontpaw_l"), ("frontleg_r", "upperarm_r", "forearm_r", "frontpaw_r"),
        ("hindleg_l", "thigh_l", "shin_l", "hindfoot_l"), ("hindleg_r", "thigh_r", "shin_r", "hindfoot_r"))


def default_state():
    s = dict(dz=0.0, dy=0.0, pitch=0.0, roll=0.0, roll_pivot_x=0.0, bend=0.0, neck=0.0, head_pitch=0.0, head_yaw=0.0,
             jaw=0.0, tail=0.0, ears=0.0, side=0.0)
    for key, *_ in LEGS:
        s[key] = (0.0, 0.0, 0.0, 0.0)   # sving, knæ, pote, ud til siden
    return s


def apply_state(st):
    reset_pose()
    hip = bone_point("hips", 0.0)
    move("hips", V(0, st["dy"], st["dz"]))
    pivot = hip + V(0, st["dy"], st["dz"])
    rot_about("hips", st["pitch"], "X", pivot)
    if st["roll"]:
        rot_about("hips", st["roll"], "Y", V(st["roll_pivot_x"], pivot.y, 0.0))
    rot_about("hips", st["side"], "Z", pivot)
    rot_about("spine_02", st["bend"], "X")
    rot_about("neck", st["neck"], "X")
    rot_about("head", st["head_pitch"], "X")
    rot_about("neck", st["head_yaw"] * 0.4, "Z")
    rot_about("head", st["head_yaw"] * 0.6, "Z")
    rot_about("jaw", st["jaw"], "X")
    rot_about("tail", st["tail"], "X")
    for sx, s in ((1, "l"), (-1, "r")):
        rot_about(f"ear_{s}", st["ears"] * sx, "Y")
    for key, upper, lower, paw in LEGS:
        swing, knee, flex, out = st[key]
        sx = 1 if key.endswith("_l") else -1
        rot_about(upper, swing, "X")
        if out:
            rot_about(upper, -sx * out, "Y")
        rot_about(lower, knee, "X")
        rot_about(paw, flex, "X")
    bpy.context.view_layer.update()


def key_all(frame):
    for pb in arm().pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        pb.keyframe_insert("location", frame=frame)


def make_clip(name, frames, fn, loop):
    a = arm()
    a.animation_data_create()
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    a.animation_data.action = act
    for i in range(frames + 1 if loop else frames):
        t = i / frames if loop else i / (frames - 1)
        apply_state(fn(t))
        key_all(1 + i)
    act.frame_range = (1, frames + 1 if loop else frames)
    log(f"klip {name}: {frames + (1 if loop else 0)} billeder ({frames / FPS:.2f} s{', løkke' if loop else ''})")
    return act


def step(p, amp, stance, lift_knee, paw):
    """Et bens bevægelse i et skridt, fase p 0-1: i standfasen glider poten fra forrest (-amp) til bagerst (+amp),
    i svingfasen løftes den (knæ og pote bøjes) og føres frem igen."""
    p %= 1.0
    if p < stance:
        u = p / stance
        return (-amp + 2 * amp * u, 0.0, -6 * u, 0.0)
    u = (p - stance) / (1 - stance)
    lift = math.sin(math.pi * u)
    return (amp - 2 * amp * smooth(u), lift_knee * lift, paw * lift, 0.0)


def clip_idle(t):
    s = default_state()
    w = 2 * math.pi * t
    s.update(dz=0.006 * math.sin(2 * w), bend=1.5 * math.sin(2 * w), neck=-3 + 3 * math.sin(w),
             head_yaw=12 * math.sin(w), head_pitch=4 * math.sin(3 * w) * (math.sin(w) > 0.3),
             jaw=2 * max(0.0, math.sin(3 * w)), tail=6 * math.sin(2 * w), ears=5 * math.sin(4 * w) * (math.sin(w) < -0.5),
             side=1.5 * math.sin(w))
    return s


def clip_walk(t):
    s = default_state()
    w = 2 * math.pi * t
    # Lateral firtakt: venstre bag, venstre for, højre bag, højre for.
    for key, ph in (("hindleg_l", 0.0), ("frontleg_l", 0.25), ("hindleg_r", 0.5), ("frontleg_r", 0.75)):
        front = key.startswith("front")
        s[key] = step(t - ph, 16 if front else 18, 0.62, 38 if front else 30, 30 if front else 22)
    s.update(dz=0.012 * math.sin(2 * w), side=3 * math.sin(w), head_yaw=-4 * math.sin(w), neck=-6 + 2 * math.sin(2 * w),
             head_pitch=-2 * math.sin(2 * w), tail=4 * math.sin(2 * w), bend=1.2 * math.sin(2 * w))
    return s


def clip_run(t):
    s = default_state()
    w = 2 * math.pi * t
    # Galop: forbenene og bagbenene næsten i par, ryggen bøjer og strækker sig.
    for key, ph in (("frontleg_l", 0.0), ("frontleg_r", 0.08), ("hindleg_l", 0.5), ("hindleg_r", 0.58)):
        front = key.startswith("front")
        s[key] = step(t - ph, 22 if front else 20, 0.42, 55 if front else 45, 40 if front else 30)
    s.update(dz=0.05 * math.sin(w) + 0.02, pitch=7 * math.sin(w + 0.6), bend=-6 * math.sin(w), neck=-10 + 6 * math.sin(w + 1.2),
             head_pitch=-4 * math.sin(w + 1.0), jaw=6 * max(0.0, math.sin(w)), ears=-12, tail=8 * math.sin(w))
    return s


def clip_attack(t):
    """Rejser sig halvt, slaar med højre forpote og bider, lander og trækker sig tilbage."""
    s = default_state()
    rear = smooth(t / 0.3) * (1 - smooth((t - 0.55) / 0.2))
    swipe = smooth((t - 0.28) / 0.14) * (1 - smooth((t - 0.6) / 0.25))
    slam = smooth((t - 0.5) / 0.1) * (1 - smooth((t - 0.75) / 0.25))
    s.update(pitch=-28 * rear + 6 * slam, dz=0.05 * rear, dy=0.05 * rear - 0.06 * slam, bend=-8 * rear,
             neck=-12 * rear + 10 * slam, head_pitch=8 * rear - 10 * slam, jaw=34 * smooth((t - 0.25) / 0.1) * (1 - smooth((t - 0.7) / 0.15)),
             ears=-22 * smooth(t / 0.2) * (1 - smooth((t - 0.8) / 0.2)), tail=-6 * rear)
    s["frontleg_l"] = (-30 * rear + 10 * slam, 40 * rear, 20 * rear, 0.0)
    s["frontleg_r"] = (-30 * rear - 60 * swipe + 15 * slam, 50 * rear - 30 * swipe, 30 * rear - 20 * swipe, 12 * swipe)
    s["hindleg_l"] = (20 * rear, -10 * rear, 10 * rear, 0.0)
    s["hindleg_r"] = (20 * rear, -10 * rear, 10 * rear, 0.0)
    return s


def clip_hit(t):
    s = default_state()
    k = math.sin(math.pi * t) ** 0.8
    s.update(pitch=-6 * k, dy=0.06 * k, neck=-8 * k, head_pitch=-16 * k, head_yaw=10 * k, jaw=20 * k, ears=-25 * k, side=-4 * k)
    s["frontleg_l"] = (8 * k, 10 * k, 0.0, 0.0)
    s["frontleg_r"] = (8 * k, 10 * k, 0.0, 0.0)
    return s


def clip_death(t):
    """Benene giver efter forfra, kroppen synker og vælter om paa siden; til sidst ligger den stille."""
    s = default_state()
    buckle = smooth(t / 0.35)
    sink = smooth((t - 0.15) / 0.4)
    tip = smooth((t - 0.35) / 0.4)
    settle = 0.02 * math.sin(math.pi * smooth((t - 0.75) / 0.15)) * (t > 0.75)
    s.update(dz=-0.2 * sink - 0.1 * tip + settle, pitch=10 * buckle * (1 - tip), roll=82 * tip, roll_pivot_x=0.3,
             neck=8 * sink, head_pitch=20 * tip, jaw=18 * smooth((t - 0.6) / 0.2), ears=-15 * sink, tail=-10 * sink)
    for key, *_ in LEGS:
        front = key.startswith("front")
        # Benene foldes ind under kroppen, mens den synker, og strækkes lidt, naar den ligger paa siden.
        s[key] = ((25 if front else -35) * sink * (1 - tip) - 15 * tip, (80 if front else -80) * sink * (1 - 0.6 * tip), 30 * sink, 10 * tip)
    return s


CLIPS = (
    ("Idle", 72, clip_idle, True),
    ("Walk", 26, clip_walk, True),
    ("Run", 14, clip_run, True),
    ("Attack", 26, clip_attack, False),
    ("Hit", 10, clip_hit, False),
    ("Death", 34, clip_death, False),
)


def animate():
    for name, n, fn, loop in CLIPS:
        make_clip(name, n, fn, loop)
    reset_pose()
    arm().animation_data.action = bpy.data.actions["Idle"]


def export_glb(filename, materials):
    """Eksporterer scenen som art/monsters/<filename>.glb med alle seks klip og tjekker indholdet bagefter."""
    import json
    import struct
    a = arm()
    a.animation_data.action = bpy.data.actions["Idle"]
    reset_pose()
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    out = os.path.join(MONSTERS, filename + ".glb")
    opts = dict(filepath=out, export_format="GLB", export_animations=True, export_skins=True, export_yup=True,
                use_selection=False, export_apply=False, export_image_format="AUTO", export_cameras=False, export_lights=False)
    for key, val in (("export_animation_mode", "ACTIONS"), ("export_force_sampling", True), ("export_optimize_animation_size", False),
                     ("export_nla_strips", False), ("export_anim_single_armature", True), ("export_frame_range", False),
                     ("export_reset_pose_bones", True), ("export_def_bones", False), ("export_morph", False)):
        if key in props:
            opts[key] = val
    bpy.ops.export_scene.gltf(**opts)
    d = open(out, "rb").read()
    j = json.loads(d[20:20 + struct.unpack("<I", d[12:16])[0]])
    clips = {x["name"] for x in j.get("animations", [])}
    joints = len(j["skins"][0]["joints"]) if j.get("skins") else 0
    mats = sorted(m["name"] for m in j.get("materials", []))
    unskinned = [n["name"] for n in j["nodes"] if "mesh" in n and "skin" not in n]
    log(f"{filename}.glb: {os.path.getsize(out) // 1024} KB, klip {sorted(clips)}, {joints} knogler, materialer {mats}"
        + ("" if not unskinned else f", uden skin: {unskinned}"))
    if clips != set(CLIP_NAMES) or joints != len(a.data.bones) or unskinned or len(mats) != materials:
        raise SystemExit(f"FEJL i {filename}.glb")


def export(images):
    """Én glb pr. farve (frost_bear_hvid.glb osv. i art/monsters)."""
    for variant, filename in (("hvid", "frost_bear_white"), ("brun", "frost_bear_brown"), ("graa", "frost_bear_grey")):
        use_variant(images, variant)
        export_glb(filename, 3)
    log("OK: tre varianter med seks klip, alle knogler og 3 materialer")


def render_clips(prefix):
    """Tre billeder fra hvert klip fra siden, sat sammen til ét billede pr. klip."""
    scene = bpy.context.scene
    cam = scene.camera
    rot = math.radians(-70)
    cam.location = (math.sin(rot) * 5, -math.cos(rot) * 5, 0.58)
    cam.rotation_euler = (math.radians(90), 0, rot)
    cam.data.ortho_scale = 2.4
    only = arg("--klip")
    for name, n, fn, loop in CLIPS:
        if only and name not in only.split(","):
            continue
        arm().animation_data.action = bpy.data.actions[name]
        for k, t in enumerate((0.0, 0.33, 0.66) if loop else (0.0, 0.45, 1.0)):
            scene.frame_set(1 + round(t * (n - 1)))
            scene.render.filepath = f"{prefix}_{name}_{k}.png"
            bpy.ops.render.render(write_still=True)
    log("klipbilleder gemt")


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
    if FASE >= 3:
        animate()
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
    if EXPORT:
        if FASE < 3:
            raise SystemExit("--export kræver --fase 3")
        export(images)
    if RENDER:
        # --kun-klip: kun én farve, så klipbillederne kommer hurtigere.
        for variant in ([VARIANT] if images is None or "--kun-klip" in ARGV else COATS):
            if images is not None:
                use_variant(images, variant)
            render(RENDER, variant)
        if FASE >= 3:
            render_clips(RENDER + "_klip")


# build_rat.py låner skelettets og klippenes funktioner herfra.
if __name__ == "__main__":
    main()

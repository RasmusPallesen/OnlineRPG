"""Bygger zombien (model "zombie") ud fra Quaternius' bonde (CC0) over
grundfilens A-positur, med samme fremgangsmåde som build_humans.py.

Kør fra repoets rod:
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_zombie.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/zombie.blend \
        -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--":
    --fase 1      kun den grove silhuet (former, ingen nye teksturer)
                  (standard fase 2: teksturatlas, farver og materialer)
    --no-save     gem ikke art/monsters/zombie.blend

Fase 1 (silhuet): bondens dele stilles i grundfilens A-positur og flyttes over
på grundfilens skelet med deres egne vægte (som build_humans.py). Skæg og
øjenbryn fjernes, håret tyndes ud, venstre underarm er revet af (en stump med
kød og en knoglestump), skjorten har et hul over brystet med blottede ribben,
og der hænger stofstrimler fra skjortens kant, ærmerne og bukserne.

Fase 2 (detaljer og materialer): præcis 3 materialer.
  - Zombie_Hud: et atlas på 1024 px med hovedets og armenes hud (grågrøn,
    plettet, mørke årer og sår), blege, uklare øjne samt kød, knogle og
    brysthule til stumpen og ribbenene.
  - Zombie_Klaeder: bondetøjets tekstur, falmet og snavset, med blod og
    flænger (hud og mørke kanter malet ind).
  - Zombie_Haar: håret, gråt og pjusket med huller i.
Alt tilfældigt kommer fra et fast frø, så scriptet giver det samme hver gang.
Grundfilens skelet røres ikke.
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


MODEL = "zombie"
FASE = int(arg("--fase", "2"))
SAVE = "--no-save" not in ARGV
PREFIX = "ZB_"
SEED = 1347


def repo_dir():
    d = os.path.dirname(os.path.abspath(bpy.data.filepath or __file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


SOURCE = os.path.join(repo_dir(), "packages", "client", "public", "models", "realistic", "male_peasant.glb")
ARM = bpy.data.objects["Armature"]


def log(msg):
    print(f"[{MODEL}] {msg}", flush=True)


# --- Fase 1: figuren i grundfilens positur (som build_humans.py) ---

def import_figure():
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SOURCE)
    new = [o for o in bpy.data.objects if o not in before]
    src_arm = next(o for o in new if o.type == "ARMATURE")
    parts = [o for o in new if o.type == "MESH" and o.parent == src_arm]
    for o in new:
        if o is not src_arm and o not in parts:
            bpy.data.objects.remove(o, do_unlink=True)
    return src_arm, parts


def pose_like_base(src_arm):
    ARM.data.pose_position = "REST"
    src_arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    inv = src_arm.matrix_world.inverted()

    def depth(b):
        n = 0
        while b.parent:
            n, b = n + 1, b.parent
        return n

    for pb in sorted(src_arm.pose.bones, key=lambda p: depth(p.bone)):
        target = ARM.data.bones.get(pb.name)
        if not target:
            continue
        pb.matrix = inv @ ARM.matrix_world @ target.matrix_local
        bpy.context.view_layer.update()


def bake_and_move(src_arm, parts):
    out = []
    for ob in parts:
        if ob.data.shape_keys:
            ob.shape_key_clear()
        mod = next((m for m in ob.modifiers if m.type == "ARMATURE"), None)
        if mod:
            with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        mw = ob.matrix_world.copy()
        ob.parent = ARM
        ob.matrix_world = mw
        m = ob.modifiers.new("Armature", "ARMATURE")
        m.object = ARM
        ob.name = PREFIX + ob.name.split(".")[0]
        ob.data.name = ob.name
        out.append(ob)
    bpy.data.objects.remove(src_arm, do_unlink=True)
    return sorted(out, key=lambda o: o.name)


def part(parts, key):
    return next(o for o in parts if key in o.name)


# --- Fase 1: silhuetten ---

# Andel af trekanterne, der bliver tilbage. Øjnene røres ikke.
DECIMATE = {"Arms": 0.55, "Body": 0.65, "Feet": 0.5, "Legs": 0.8, "SuperHero": 0.7, "Hair": 0.7}
# Andel af hårets kort, der bliver siddende (tyndt hår med en skaldet plet).
HAIR_KEEP = 0.45


def drop_parts(parts):
    keep = []
    for ob in parts:
        if any(k in ob.name for k in ("Eyebrows", "Beard")):
            bpy.data.objects.remove(ob, do_unlink=True)
        else:
            keep.append(ob)
    return keep


def thin_hair(hair, rng):
    """Fjerner tilfældige hårkort og alle kort over højre tinding (figurens højre er -X)."""
    bm = bmesh.new()
    bm.from_mesh(hair.data)
    bm.faces.ensure_lookup_table()
    mw = hair.matrix_world
    seen, kill = set(), []
    for f in bm.faces:
        if f.index in seen:
            continue
        island, stack = [], [f]
        seen.add(f.index)
        while stack:
            g = stack.pop()
            island.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h.index not in seen:
                        seen.add(h.index)
                        stack.append(h)
        c = sum((mw @ g.calc_center_median() for g in island), Vector()) / len(island)
        bald = c.x < -0.02 and c.z > 1.72
        if bald or rng.random() > HAIR_KEEP:
            kill.extend(island)
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(hair.data)
    bm.free()


def decimate(parts):
    for ob in parts:
        ratio = next((r for key, r in DECIMATE.items() if key in ob.name), None)
        if not ratio:
            continue
        mod = ob.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
            bpy.ops.object.modifier_apply(modifier=mod.name)


# Atlasets felter i pixels (x, y, bredde, højde); y regnes nedefra som UV.
ATLAS = 1024
HEAD = (0, 384, 640, 640)
ARMS = (640, 384, 384, 640)
EYES = (0, 256, 128, 128)
FLESH = (0, 0, 384, 256)
BONE = (384, 0, 256, 256)
CAVITY = (640, 0, 384, 256)
# Hvilken del af kildeteksturen (u0, v0, u1, v1) der lægges i feltet.
HEAD_SRC = (0.0, 0.29, 1.0, 1.0)
ARMS_SRC = (0.36, 0.21, 1.0, 1.0)


def region_uv(region, s, t):
    """Et punkt (s, t) i 0-1 i et felt af atlasset, 1 px inde fra kanten."""
    x0, y0, w, h = region
    return ((x0 + 1 + s * (w - 2)) / ATLAS, (y0 + 1 + t * (h - 2)) / ATLAS)


def bind(ob):
    ob.parent = ARM
    ob.matrix_parent_inverse = ARM.matrix_world.inverted()
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = ARM


def build_object(name, verts, faces, uvs, outward):
    """Et mesh med UV pr. punkt; fladerne vendes, så normalen peger som outward(midtpunkt, normal)."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    bm = bmesh.new()
    bm.from_mesh(me)
    flip = [f for f in bm.faces if f.normal.dot(outward(f.calc_center_median())) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(me)
    bm.free()
    uv = me.uv_layers.new(name="UVMap")
    for poly in me.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            uv.data[li].uv = uvs[me.loops[li].vertex_index]
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def rigid(ob, bone):
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


def copy_weights(ob, sources_obs, k=6, hips=False):
    """Vægte fra de nærmeste punkter på kilderne. hips: forneden mest bækkenet (skjortens strimler)."""
    pts, weights = [], []
    for so in sources_obs:
        names = {g.index: g.name for g in so.vertex_groups}
        mw = so.matrix_world
        for v in so.data.vertices:
            pts.append(mw @ v.co)
            weights.append({names[g.group]: g.weight for g in v.groups if g.weight > 0.01})
    tree = KDTree(len(pts))
    for i, p in enumerate(pts):
        tree.insert(p, i)
    tree.balance()
    for v in ob.data.vertices:
        acc = {}
        for _, i, d in tree.find_n(ob.matrix_world @ v.co, k):
            for name, w in weights[i].items():
                acc[name] = acc.get(name, 0.0) + w / (d + 0.01)
        total = sum(acc.values()) or 1.0
        acc = {n: w / total for n, w in acc.items()}
        z = (ob.matrix_world @ v.co).z
        h = min(max((1.0 - z) / 0.3, 0.0), 1.0) * 0.6 if hips else 0.0
        if h:
            acc = {n: w * (1 - h) for n, w in acc.items()}
            acc["pelvis"] = acc.get("pelvis", 0.0) + h
        for name, w in acc.items():
            if w > 0.02:
                g = ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
                g.add([v.index], w, "REPLACE")
    bind(ob)


def axis_basis(d):
    u1 = d.cross(Vector((0, 0, 1)))
    if u1.length < 1e-4:
        u1 = d.cross(Vector((0, 1, 0)))
    u1.normalize()
    return u1, d.cross(u1).normalized()


def tear_off_forearm(arms, rng):
    """Skærer venstre underarm af midt på (figurens venstre er +X) og lukker med en stump."""
    bones = ARM.data.bones
    elbow = ARM.matrix_world @ bones["lowerarm_l"].head_local
    wrist = ARM.matrix_world @ bones["lowerarm_l"].tail_local
    d = (wrist - elbow).normalized()
    c = elbow + (wrist - elbow) * 0.55
    u1, u2 = axis_basis(d)
    ph = rng.uniform(0, 2 * math.pi, 2)

    def angle(q):
        return math.atan2(q.dot(u2), q.dot(u1))

    def jag(q):
        a = angle(q)
        return 0.014 * math.sin(3 * a + ph[0]) + 0.008 * math.sin(7 * a + ph[1])

    def radial(q):
        return (q - d * q.dot(d)).length

    mw = arms.matrix_world
    bm = bmesh.new()
    bm.from_mesh(arms.data)
    kill = []
    for v in bm.verts:
        q = mw @ v.co - c
        if (mw @ v.co).x > 0.05 and radial(q) < 0.12 and q.dot(d) > jag(q):
            kill.append(v)
    bmesh.ops.delete(bm, geom=kill, context="VERTS")
    ring = []
    for v in bm.verts:
        q = mw @ v.co - c
        if v.is_boundary and (mw @ v.co).x > 0.05 and radial(q) < 0.09 and abs(q.dot(d) - jag(q)) < 0.03:
            if all((p - (mw @ v.co)).length > 0.002 for p in ring):
                ring.append(mw @ v.co)
    bm.to_mesh(arms.data)
    bm.free()
    if len(ring) < 5:
        raise SystemExit(f"stumpens kant har kun {len(ring)} punkter")
    ring.sort(key=lambda p: angle(p - c))
    center = sum(ring, Vector()) / len(ring)
    n = len(ring)
    rmax = max((p - center).length for p in ring)

    def planar(p, region):
        q = p - center
        return region_uv(region, 0.5 + 0.5 * q.dot(u1) / rmax, 0.5 + 0.5 * q.dot(u2) / rmax)

    # Kødet: kanten, en udbulet midterring og et indsunket midtpunkt.
    verts = ring + [center + (p - center) * 0.6 + d * 0.012 for p in ring] + [center + d * 0.004]
    uvs = [planar(p, FLESH) for p in verts]
    faces = [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    faces += [(n + i, n + (i + 1) % n, 2 * n) for i in range(n)]
    flesh_faces = len(faces)
    # Knoglestumpen: et sekskantet rør med en splintret ende.
    seg, base = 6, len(verts)
    r = 0.011
    for k in range(seg):
        a = 2 * math.pi * k / seg
        off = u1 * math.cos(a) * r + u2 * math.sin(a) * r
        verts.append(center + off - d * 0.01)
        verts.append(center + off * 0.8 + d * (0.04 + rng.uniform(0.0, 0.025)))
    for k in range(seg):
        a0, a1 = base + 2 * k, base + 2 * ((k + 1) % seg)
        faces.append((a0, a1, a1 + 1, a0 + 1))
    tip = len(verts)
    verts.append(center + d * 0.05)
    faces += [(base + 2 * k + 1, base + 2 * ((k + 1) % seg) + 1, tip) for k in range(seg)]
    for i in range(base, len(verts)):
        q = verts[i] - center
        uvs.append(region_uv(BONE, 0.5 + 0.5 * math.atan2(q.dot(u2), q.dot(u1)) / math.pi * 0.9,
                             min(max(0.2 + q.dot(d) / 0.07, 0.0), 1.0)))

    def outward(p):
        q = p - center
        if radial(q) < r * 1.3 and q.dot(d) > -0.012:
            out = q - d * q.dot(d)
            return out if out.length > 1e-4 and q.dot(d) < 0.035 else d
        return d

    stump = build_object(PREFIX + "Stump", verts, faces, uvs, outward)
    stump["flesh_faces"] = flesh_faces
    rigid(stump, "lowerarm_l")
    return stump


# Hullet i skjorten over venstre bryst: midte (x, z) og radier.
HOLE = (0.085, 1.27, 0.062, 0.08)


def rib_hole(body, rng):
    """Et ujævnt hul i skjorten med en brysthule og tre ribben bagved."""
    cx, cz, rx, rz = HOLE
    ph = rng.uniform(0, 2 * math.pi, 2)

    def inside(p, grow=1.0):
        a = math.atan2((p.z - cz) / rz, (p.x - cx) / rx)
        edge = grow * (1 + 0.18 * math.sin(4 * a + ph[0]) + 0.1 * math.sin(9 * a + ph[1]))
        return ((p.x - cx) / rx) ** 2 + ((p.z - cz) / rz) ** 2 < edge ** 2

    mw = body.matrix_world
    front = [mw @ v.co for v in body.data.vertices if (mw @ v.co).y < 0]
    tree = KDTree(len(front))
    for i, p in enumerate(front):
        tree.insert(Vector((p.x, 0, p.z)), i)
    tree.balance()

    def surface_y(x, z):
        hits = tree.find_n(Vector((x, 0, z)), 4)
        return min(front[i].y for _, i, _ in hits)

    bm = bmesh.new()
    bm.from_mesh(body.data)
    kill = [f for f in bm.faces if (mw @ f.calc_center_median()).y < 0 and inside(mw @ f.calc_center_median())]
    bmesh.ops.delete(bm, geom=kill, context="FACES")
    bm.to_mesh(body.data)
    bm.free()
    log(f"hul i skjorten: {len(kill)} flader")

    # Brysthulen: et gitter lidt inde bag skjorten, større end hullet.
    verts, faces, uvs = [], [], []
    gx, gz = 8, 8
    for j in range(gz + 1):
        for i in range(gx + 1):
            x = cx + rx * 1.5 * (2 * i / gx - 1)
            z = cz + rz * 1.5 * (2 * j / gz - 1)
            verts.append(Vector((x, surface_y(x, z) + 0.028, z)))
            uvs.append(region_uv(CAVITY, i / gx, j / gz))
    for j in range(gz):
        for i in range(gx):
            a = j * (gx + 1) + i
            faces.append((a, a + 1, a + gx + 2, a + gx + 1))
    cavity_faces = len(faces)
    # Ribbenene: tre rør, der falder lidt mod siden.
    seg, steps, r = 5, 8, 0.0075
    for k, dz in enumerate((-0.05, 0.0, 0.05)):
        base = len(verts)
        for s in range(steps + 1):
            t = s / steps
            x = cx + rx * 1.35 * (2 * t - 1)
            z = cz + dz - 0.035 * t
            y = surface_y(x, z) + 0.013
            for m in range(seg):
                a = 2 * math.pi * m / seg
                verts.append(Vector((x, y + math.cos(a) * r, z + math.sin(a) * r)))
                uvs.append(region_uv(BONE, t, (k + m / seg) / 3))
        for s in range(steps):
            for m in range(seg):
                a0 = base + s * seg + m
                a1 = base + s * seg + (m + 1) % seg
                faces.append((a0, a1, a1 + seg, a0 + seg))

    def outward(p):
        return Vector((0, -1, 0))

    ribs = build_object(PREFIX + "Ribben", verts, faces, uvs, outward)
    # Ribbenenes rør skal vende udad fra deres akse, ikke kun fremad.
    bm = bmesh.new()
    bm.from_mesh(ribs.data)
    bm.faces.ensure_lookup_table()
    flip = []
    for f in bm.faces[cavity_faces:]:
        p = f.calc_center_median()
        k = min(range(3), key=lambda k: abs(p.z - (cz + (-0.05, 0.0, 0.05)[k] - 0.035 * ((p.x - cx) / (rx * 1.35) + 1) / 2)))
        axis = Vector((p.x, surface_y(p.x, p.z) + 0.013, cz + (-0.05, 0.0, 0.05)[k] - 0.035 * ((p.x - cx) / (rx * 1.35) + 1) / 2))
        if f.normal.dot(p - axis) < 0:
            flip.append(f)
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(ribs.data)
    bm.free()
    copy_weights(ribs, [body])
    return ribs


def hem_points(ob, zmax, angles, center_xy, pick=min, mat_index=None):
    """Kantpunkter: for hver vinkel (0 = forfra, -Y) det laveste (eller fjerneste) punkt i en vifte på ±12°."""
    mw = ob.matrix_world
    me = ob.data
    allowed = None
    if mat_index is not None:
        allowed = {vi for p in me.polygons if p.material_index == mat_index for vi in p.vertices}
    pts = [mw @ v.co for v in me.vertices if (allowed is None or v.index in allowed)]
    pts = [p for p in pts if p.z < zmax]
    out = []
    cx, cy = center_xy
    for a in angles:
        ar = math.radians(a)
        fan = []
        for p in pts:
            b = math.atan2(p.x - cx, -(p.y - cy))
            if abs((b - ar + math.pi) % (2 * math.pi) - math.pi) < math.radians(12):
                fan.append(p)
        if fan:
            p = pick(fan, key=lambda p: p.z)
            horiz = Vector((p.x - cx, p.y - cy, 0))
            out.append((p, horiz.normalized() if horiz.length > 1e-4 else Vector((0, -1, 0))))
    return out


def strip_geometry(top, out, length, width, sway, rng, verts, faces):
    side = Vector((0, 0, 1)).cross(out).normalized()
    rows = 4
    base = len(verts)
    for r in range(rows + 1):
        t = r / rows
        p = top + out * (0.006 + 0.035 * t * t) + side * sway * t * t
        p.z = top.z + 0.012 - length * t
        w = width * (1 - 0.45 * t)
        a = p - side * w / 2
        b = p + side * w / 2
        if r == rows:
            # Flosset ende: det ene hjørne er revet kortere af.
            (a if rng.random() < 0.5 else b).z += length * rng.uniform(0.1, 0.25)
        verts += [a, b]
    for r in range(rows):
        i = base + 2 * r
        faces.append((i, i + 1, i + 3, i + 2))
    return rows


def texture_spot(mat, color, block=16):
    """Et roligt felt i tøjets tekstur med en farve tæt på `color` (sRGB; UV-midtpunkt, spredning)."""
    img = next(n.image for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and "BaseColor" in n.image.name)
    w, h = img.size
    px = img_array(img)[:, :, :3]
    bh, bw = h // block, w // block
    blocks = px[: bh * block, : bw * block].reshape(bh, block, bw, block, 3)
    mean = blocks.mean(axis=(1, 3))
    var = blocks.var(axis=(1, 3)).sum(axis=2)
    score = np.abs(mean - np.array(color, dtype=np.float32)).sum(axis=2) + var * 20
    j, i = np.unravel_index(np.argmin(score), score.shape)
    return Vector(((i + 0.5) * block / w, (j + 0.5) * block / h)), block / w * 0.3


def hanging_strips(parts, rng):
    """Stofstrimler fra skjortens kant, ærmerne og bukserne; ét objekt med tøjets materiale."""
    body, legs, arms, feet = part(parts, "Body"), part(parts, "Legs"), part(parts, "Arms"), part(parts, "Feet")
    cloth = body.data.materials[0]
    center, spread = texture_spot(cloth, (0.45, 0.40, 0.32))
    groups = []
    # Skjortens kant.
    for p, out in hem_points(body, 1.08, (-160, -115, -70, -25, 20, 60, 105, 150), (0.0, 0.0)):
        groups.append((p, out, rng.uniform(0.12, 0.24), rng.uniform(0.03, 0.05), [body, legs], True))
    # Buksebenene ved støvleskaftet.
    for sx in (-1, 1):
        lp = [legs.matrix_world @ v.co for v in legs.data.vertices]
        lp = [p for p in lp if p.x * sx > 0 and p.z < 0.6]
        cxy = (sum(p.x for p in lp) / len(lp), sum(p.y for p in lp) / len(lp))
        for p, out in hem_points(legs, 0.6, (sx * 40, sx * 120), cxy):
            groups.append((p, out, rng.uniform(0.08, 0.14), rng.uniform(0.025, 0.04), [legs, feet], False))
    # Ærmerne: det punkt på ærmet, der ligger længst nede ad armen.
    sleeve = arms.data.materials.find(cloth.name)
    mw = arms.matrix_world
    sleeve_verts = {vi for p in arms.data.polygons if p.material_index == sleeve for vi in p.vertices}
    for side, bone in ((-1, "upperarm_r"), (1, "upperarm_l")):
        b = ARM.data.bones[bone]
        head = ARM.matrix_world @ b.head_local
        d = (ARM.matrix_world @ b.tail_local - head).normalized()
        sp = [mw @ arms.data.vertices[i].co for i in sorted(sleeve_verts)]
        sp = [p for p in sp if p.x * side > 0.1]
        if not sp:
            continue
        far = sorted(sp, key=lambda p: -(p - head).dot(d))[:12]
        for p in (far[0], far[len(far) // 2]):
            out = Vector((p.x - head.x, p.y - head.y, 0)).normalized()
            groups.append((p, out, rng.uniform(0.08, 0.13), rng.uniform(0.02, 0.03), [arms], False))

    pieces = []
    for n, (p, out, length, width, sources, hips) in enumerate(groups):
        verts, faces = [], []
        rows = strip_geometry(p, out, length, width, rng.uniform(-0.02, 0.02), rng, verts, faces)
        uvs = []
        for i in range(len(verts)):
            r, c = divmod(i, 2)
            uvs.append((center.x + (c - 0.5) * spread * 0.6, center.y + (0.5 - r / rows) * spread * 1.6))
        ob = build_object(f"{PREFIX}Strimmel_{n:02d}", verts, faces, uvs, lambda q, o=out: o)
        ob.data.materials.append(cloth)
        copy_weights(ob, sources, k=4, hips=hips)
        pieces.append(ob)
    # Slå strimlerne sammen til ét objekt (færre tegnekald).
    with bpy.context.temp_override(object=pieces[0], active_object=pieces[0], selected_objects=pieces,
                                   selected_editable_objects=pieces):
        bpy.ops.object.join()
    strips = pieces[0]
    strips.name = strips.data.name = PREFIX + "Strimler"
    log(f"{len(groups)} stofstrimler")
    return strips


def silhouette(parts, rng):
    parts = drop_parts(parts)
    thin_hair(part(parts, "Hair"), rng)
    decimate(parts)
    stump = tear_off_forearm(part(parts, "Arms"), rng)
    ribs = rib_hole(part(parts, "Body"), rng)
    strips = hanging_strips(parts, rng)
    return parts + [stump, ribs, strips]


# --- Fase 2: teksturer og materialer ---

def img_array(img):
    """Billedets pixels som (h, w, 4); række 0 er nederst (v = 0). Værdierne er som i filen (sRGB)."""
    w, h = img.size
    a = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)


def new_image(name, arr, noncolor=False):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=True)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    img.pixels.foreach_set(np.clip(arr, 0, 1).astype(np.float32).ravel())
    img.pack()
    return img


def sample(arr, us, vs):
    """Bilineær aflæsning af arr i UV-punkterne (us, vs)."""
    h, w, _ = arr.shape
    x = np.clip(us * w - 0.5, 0, w - 1.001)
    y = np.clip(vs * h - 0.5, 0, h - 1.001)
    x0, y0 = x.astype(int), y.astype(int)
    fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a, b = arr[y0, x0], arr[y0, x0 + 1]
    c, d = arr[y0 + 1, x0], arr[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def value_noise(h, w, cells, rng):
    g = rng.random((cells + 1, cells + 1))
    ys, xs = np.linspace(0, cells, h, endpoint=False), np.linspace(0, cells, w, endpoint=False)
    y0, x0 = ys.astype(int), xs.astype(int)
    fy, fx = ys - y0, xs - x0
    fy, fx = (fy * fy * (3 - 2 * fy))[:, None], (fx * fx * (3 - 2 * fx))[None, :]
    a = g[y0[:, None], x0[None, :]]
    b = g[y0[:, None], x0[None, :] + 1]
    c = g[y0[:, None] + 1, x0[None, :]]
    d = g[y0[:, None] + 1, x0[None, :] + 1]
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


def coverage(objs, select, res=256):
    """Hvilke felter (res x res) UV'erne dækker for fladerne, select(objekt, polygon) vælger."""
    tris = []
    for ob in objs:
        me = ob.data
        uv = me.uv_layers.active.data
        me.calc_loop_triangles()
        for lt in me.loop_triangles:
            if select(ob, me.polygons[lt.polygon_index]):
                tris.append([tuple(uv[li].uv) for li in lt.loops])
    mask = np.zeros((res, res), dtype=bool)
    if not tris:
        return mask
    t = np.array(tris)
    k = np.array([(i / 6, j / 6, 1 - i / 6 - j / 6) for i in range(7) for j in range(7 - i)])
    pts = np.einsum("kc,tcd->tkd", k, t).reshape(-1, 2) % 1.0
    ij = np.clip((pts * res).astype(int), 0, res - 1)
    mask[ij[:, 1], ij[:, 0]] = True
    return mask


def pick_spots(mask, n, rng, size):
    ys, xs = np.nonzero(mask)
    idx = rng.choice(len(xs), size=n, replace=False)
    s = size / mask.shape[0]
    return [((xs[i] + 0.5) * s, (ys[i] + 0.5) * s) for i in idx]


def blob(h, w, cx, cy, radius, rng, rough=0.8, stretch=1.0):
    """Afstand (1 = kanten) til en ujævn plet med midte (cx, cy) i pixels. Støjen skaleres
    efter pletten, så kanten bliver flosset og ikke rund; stretch > 1 trækker den ud på langs (v)."""
    yy, xx = np.mgrid[0:h, 0:w]
    d = np.hypot(xx - cx, (yy - cy) / stretch) / radius
    cells = max(8, int(w / (radius * 0.45)))
    return d + rough * (fbm(h, w, cells, rng, octaves=2) - 0.5)


SKIN = (0.50, 0.56, 0.45)
BRUISE = (0.46, 0.39, 0.45)
SALLOW = (0.60, 0.57, 0.40)
VEIN = (0.22, 0.24, 0.31)
WOUND = (0.36, 0.05, 0.05)
SCAB = (0.24, 0.16, 0.10)


def zombify_skin(rgb, rng, wounds):
    h, w, _ = rgb.shape
    L = lum(rgb)
    detail = np.clip(L / max(float(np.median(L)), 1e-3), 0.35, 1.7) ** 0.85
    n1 = fbm(h, w, 5, rng)
    n2 = fbm(h, w, 24, rng)
    base = mix(np.broadcast_to(np.array(SKIN, np.float32), (h, w, 3)), BRUISE, smoothstep(0.55, 0.72, n1) * 0.8)
    base = mix(base, SALLOW, smoothstep(0.58, 0.75, 1 - n1) * 0.55)
    base = base * (1 - 0.35 * smoothstep(0.62, 0.74, n2))[..., None]
    ridge = 1 - np.abs(2 * fbm(h, w, 9, rng) - 1)
    veins = smoothstep(0.90, 0.975, ridge) * smoothstep(0.45, 0.6, fbm(h, w, 4, rng))
    base = mix(base, VEIN, veins * 0.75)
    out = base * detail[..., None]
    for (x, y, radius) in wounds:
        d = blob(h, w, x, y, radius, rng, rough=1.0, stretch=rng.uniform(0.6, 1.6))
        out = mix(out, SCAB, smoothstep(1.35, 0.95, d) * 0.7)
        core = smoothstep(0.95, 0.45, d)
        out = mix(out, np.array(WOUND, np.float32) * (0.45 + 0.7 * n2[..., None]), core)
        out = mix(out, (0.10, 0.02, 0.02), smoothstep(0.45, 0.15, d))
    return out


def build_skin_atlas(parts, rng):
    """Atlasset til Zombie_Hud (farve og normalmap) og UV'ernes nye plads."""
    mats = {m.name: m for o in parts for m in o.data.materials if m}

    def tex(prefix, kind):
        mat = next(m for n, m in sorted(mats.items()) if n.startswith(prefix))
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE" or not node.image:
                continue
            to = [l.to_node.type for l in node.outputs["Color"].links]
            if kind == "color" and "BSDF_PRINCIPLED" in to and any(l.to_socket.name == "Base Color" for l in node.outputs["Color"].links):
                return img_array(node.image)
            if kind == "normal" and "NORMAL_MAP" in to:
                return img_array(node.image)
        raise SystemExit(f"fandt ikke {kind} i {prefix}")

    color = np.zeros((ATLAS, ATLAS, 4), np.float32)
    color[..., :3] = SKIN
    color[..., 3] = 1
    normal = np.zeros((ATLAS, ATLAS, 4), np.float32)
    normal[...] = (0.5, 0.5, 1.0, 1.0)

    def fill(region, src, box, target):
        x0, y0, w, h = region
        u0, v0, u1, v1 = box
        us = u0 + (np.arange(w) + 0.5)[None, :] / w * (u1 - u0) + np.zeros((h, 1))
        vs = v0 + (np.arange(h) + 0.5)[:, None] / h * (v1 - v0) + np.zeros((1, w))
        target[y0:y0 + h, x0:x0 + w] = sample(src, us, vs)

    fill(HEAD, tex("MI_Superhero", "color"), HEAD_SRC, color)
    fill(ARMS, tex("MI_Regular_Male", "color"), ARMS_SRC, color)
    fill(EYES, tex("MI_Eyes", "color"), (0, 0, 1, 1), color)
    fill(HEAD, tex("MI_Superhero", "normal"), HEAD_SRC, normal)
    fill(ARMS, tex("MI_Regular_Male", "normal"), ARMS_SRC, normal)
    remap_skin_uvs(parts)

    # Hud: hovedet og armene hver for sig (deres egen lysstyrke), sår der, hvor UV'erne bruges.
    cover = coverage(parts, lambda ob, p: bool(ob.data.materials) and ob.data.materials[p.material_index].name.startswith(("MI_Superhero", "MI_Regular")))
    for region, n_wounds in ((HEAD, 3), (ARMS, 5)):
        x0, y0, w, h = region
        m = np.zeros_like(cover)
        s = cover.shape[0] / ATLAS
        m[int(y0 * s) + 4:int((y0 + h) * s) - 4, int(x0 * s) + 4:int((x0 + w) * s) - 4] = True
        spots = pick_spots(cover & m, n_wounds, rng, ATLAS)
        wounds = [(x - x0, y - y0, rng.uniform(9, 20)) for x, y in spots]
        color[y0:y0 + h, x0:x0 + w, :3] = zombify_skin(color[y0:y0 + h, x0:x0 + w, :3], rng, wounds)

    # Øjnene: blege og uklare (hvid hinde over en grå iris).
    x0, y0, w, h = EYES
    eye = color[y0:y0 + h, x0:x0 + w, :3]
    g = lum(eye) / max(float(lum(eye).max()), 1e-3)
    color[y0:y0 + h, x0:x0 + w, :3] = mix(np.broadcast_to(np.array((0.56, 0.60, 0.60), np.float32), (h, w, 3)),
                                          (0.86, 0.87, 0.80), np.clip(g, 0, 1) ** 0.6)

    # Kød (stumpen): mørkerødt med fibre; brysthulen: næsten sort; knogle: gulhvid.
    for region, dark, light, fibers in ((FLESH, (0.30, 0.06, 0.07), (0.55, 0.16, 0.14), True),
                                        (CAVITY, (0.07, 0.02, 0.02), (0.22, 0.06, 0.05), False),
                                        (BONE, (0.62, 0.56, 0.42), (0.86, 0.82, 0.68), False)):
        x0, y0, w, h = region
        n = fbm(h, w, 6, rng)
        height = n
        if fibers:
            yy = np.arange(h)[:, None] + np.zeros((1, w))
            height = 0.5 + 0.5 * np.sin(yy * 0.45 + n * 9)
        color[y0:y0 + h, x0:x0 + w, :3] = mix(np.broadcast_to(np.array(dark, np.float32), (h, w, 3)), light,
                                              np.clip(0.3 * n + 0.7 * height, 0, 1))
        gy, gx = np.gradient(height)
        nv = np.stack([-gx * 3, -gy * 3, np.ones_like(gx)], axis=-1)
        nv /= np.linalg.norm(nv, axis=-1, keepdims=True)
        normal[y0:y0 + h, x0:x0 + w, :3] = nv * 0.5 + 0.5
    return new_image("T_Zombie_Hud", color), new_image("T_Zombie_Hud_Normal", normal, noncolor=True)


def remap_skin_uvs(parts):
    """Flytter hud- og øjenfladernes UV'er ind i deres felt i atlasset."""
    for ob in parts:
        me = ob.data
        if not me.uv_layers:
            continue
        uv = me.uv_layers.active.data
        for poly in me.polygons:
            name = me.materials[poly.material_index].name if me.materials else ""
            if name.startswith("MI_Superhero"):
                region, box = HEAD, HEAD_SRC
            elif name.startswith("MI_Regular"):
                region, box = ARMS, ARMS_SRC
            elif name.startswith("MI_Eyes"):
                region, box = EYES, (0, 0, 1, 1)
                if min(uv[li].uv.x for li in poly.loop_indices) >= 1.0:
                    for li in poly.loop_indices:
                        uv[li].uv.x -= 1.0
            else:
                continue
            u0, v0, u1, v1 = box
            for li in poly.loop_indices:
                s = min(max((uv[li].uv.x - u0) / (u1 - u0), 0.0), 1.0)
                t = min(max((uv[li].uv.y - v0) / (v1 - v0), 0.0), 1.0)
                uv[li].uv = region_uv(region, s, t)


def build_cloth(cloth_mat, parts, rng):
    """Bondetøjet falmet og snavset, med blodpletter og flænger."""
    src = next(n.image for n in cloth_mat.node_tree.nodes if n.type == "TEX_IMAGE" and "BaseColor" in n.image.name)
    arr = img_array(src).copy()
    h, w, _ = arr.shape
    rgb = arr[..., :3]
    g = lum(rgb)[..., None]
    rgb = (rgb * 0.55 + g * 0.45) * 0.78
    dirt = fbm(h, w, 7, rng)
    rgb = rgb * mix(np.ones((h, w, 3), np.float32), (0.72, 0.64, 0.52), smoothstep(0.42, 0.72, dirt))
    grime = fbm(h, w, 40, rng, octaves=2)
    rgb = rgb * (1 - 0.25 * smoothstep(0.55, 0.75, grime))[..., None]

    body_legs = [o for o in parts if any(k in o.name for k in ("Body", "Legs"))]
    cover = coverage(body_legs, lambda ob, p: True)
    shirt = coverage([o for o in parts if "Body" in o.name], lambda ob, p: True)
    # Indtørret blod: mørkt rødbrunt, flosset og trukket ud på langs (løbet ned).
    for x, y in pick_spots(shirt, 6, rng, w):
        d = blob(h, w, x, y, rng.uniform(16, 34), rng, rough=1.1, stretch=rng.uniform(1.2, 2.2))
        rgb = mix(rgb, (0.30, 0.13, 0.09), smoothstep(1.25, 0.9, d) * 0.5)
        rgb = mix(rgb, (0.20, 0.06, 0.04), smoothstep(0.9, 0.5, d) * 0.85)
    # Flænger: aflange, ujævne huller; huden skimtes inde i dem, kanten er mørk og flosset.
    yy, xx = np.mgrid[0:h, 0:w]
    fray = value_noise(h, w, 90, rng)
    for x, y in pick_spots(cover, 16, rng, w):
        length, width, a = rng.uniform(22, 55), rng.uniform(4, 9), rng.uniform(0, math.pi)
        s = (xx - x) * math.cos(a) + (yy - y) * math.sin(a)
        t = -(xx - x) * math.sin(a) + (yy - y) * math.cos(a)
        along = np.clip(1 - (2 * s / length) ** 2, 0, 1)
        d = np.abs(t) / (width * np.sqrt(along) + 1e-3) + 0.5 * (fray - 0.5)
        d = np.where(along > 0, d, 9)
        rgb = mix(rgb, (0.08, 0.06, 0.05), smoothstep(1.9, 1.05, d) * 0.85)
        inner = smoothstep(0.85, 0.45, d)
        rgb = mix(rgb, np.array((0.20, 0.23, 0.17), np.float32) * (0.6 + 0.6 * fray[..., None]), inner)
    arr[..., :3] = rgb
    return new_image("T_Zombie_Klaeder", arr)


def build_hair(hair_mat, rng):
    src = next(n.image for n in hair_mat.node_tree.nodes if n.type == "TEX_IMAGE" and "BaseColor" in n.image.name)
    arr = img_array(src).copy()
    h, w, _ = arr.shape
    rgb = arr[..., :3]
    g = lum(rgb)[..., None]
    arr[..., :3] = (rgb * 0.35 + g * 0.65) * np.array((0.62, 0.62, 0.56), np.float32)
    # Huller i håret: hele totter forsvinder.
    arr[..., 3] *= smoothstep(0.38, 0.5, fbm(h, w, 10, rng))
    return new_image("T_Zombie_Haar", arr)


def merge_materials(parts):
    def key(mat):
        return tuple(sorted(n.image.name.split(".")[0] for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image))

    first = {}
    for ob in parts:
        for slot in ob.material_slots:
            mat = slot.material
            if mat and mat.use_nodes:
                slot.material = first.setdefault(key(mat), mat)


def set_base_image(mat, img, alpha_clip=False):
    """Skifter grundfarvens billede (håret går gennem en Mix-knude). alpha_clip: alfa via Math Round,
    som glTF-eksporten gør til alphaMode MASK."""
    nt = mat.node_tree
    node = next(n for n in nt.nodes if n.type == "TEX_IMAGE" and n.image and "BaseColor" in n.image.name)
    node.image = img
    if alpha_clip:
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        rnd = nt.nodes.new("ShaderNodeMath")
        rnd.operation = "ROUND"
        nt.links.new(node.outputs["Alpha"], rnd.inputs[0])
        nt.links.new(rnd.outputs[0], bsdf.inputs["Alpha"])
        mat.use_backface_culling = False


def materials(parts, rng):
    merge_materials(parts)
    mats = {m.name: m for o in parts for m in o.data.materials if m}
    head_mat = next(m for n, m in sorted(mats.items()) if n.startswith("MI_Superhero"))
    cloth = next(m for n, m in sorted(mats.items()) if n.startswith("MI_Peasant"))
    hair = next(m for n, m in sorted(mats.items()) if n.startswith("MI_Hair"))

    color, normal = build_skin_atlas(parts, rng)
    skin = head_mat.copy()
    skin.name = "Zombie_Hud"
    nt = skin.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    for node in [n for n in nt.nodes if n.type == "TEX_IMAGE"]:
        targets = [l.to_node.type for l in node.outputs["Color"].links]
        if any(l.to_socket.name == "Base Color" for l in node.outputs["Color"].links):
            node.image = color
        elif "NORMAL_MAP" in targets:
            node.image = normal
        else:
            nt.nodes.remove(node)
    for l in list(bsdf.inputs["Roughness"].links):
        nt.links.remove(l)
    bsdf.inputs["Roughness"].default_value = 0.55
    bsdf.inputs["Metallic"].default_value = 0.0

    set_base_image(cloth, build_cloth(cloth, parts, rng))
    cloth.name = "Zombie_Klaeder"
    cloth.use_backface_culling = False
    set_base_image(hair, build_hair(hair, rng), alpha_clip=True)
    hair.name = "Zombie_Haar"

    for ob in parts:
        if not ob.data.materials and any(k in ob.name for k in ("Stump", "Ribben")):
            ob.data.materials.append(skin)
        for slot in ob.material_slots:
            if slot.material and slot.material.name.startswith(("MI_Superhero", "MI_Regular", "MI_Eyes")):
                slot.material = skin


def main():
    for o in [o for o in bpy.data.objects if o.name.startswith(PREFIX)]:
        bpy.data.objects.remove(o, do_unlink=True)
    for name in ("SuperHero_Male", "Eyes", "Eyebrows"):
        o = bpy.data.objects.get(name)
        if o:
            o.hide_set(True)
            o.hide_render = True
    rng = np.random.default_rng(SEED)

    src_arm, parts = import_figure()
    log(f"hentet {len(parts)} dele fra {os.path.basename(SOURCE)}")
    pose_like_base(src_arm)
    parts = bake_and_move(src_arm, parts)
    parts = silhouette(parts, rng)
    if FASE >= 2:
        materials(parts, rng)
    ARM.data.pose_position = "POSE"
    bpy.context.view_layer.update()

    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts)} dele, ca. {tris} trekanter, materialer: {sorted({m.name for o in parts for m in o.data.materials if m})}")
    if SAVE:
        bpy.data.orphans_purge(do_recursive=True)
        out = os.path.join(os.path.dirname(bpy.data.filepath), MODEL + ".blend")
        # Grundfilens skabelonkrop peger på billeder, der ikke findes; de springes over.
        for img in bpy.data.images:
            if not img.packed_file and img.source == "FILE":
                try:
                    img.pack()
                except RuntimeError:
                    log(f"kunne ikke pakke {img.name}")
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")


main()

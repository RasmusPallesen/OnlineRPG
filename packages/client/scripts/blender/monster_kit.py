"""Fælles værktøj til monstre, der bygges ud fra grundfilens Superhero-krop (build_progenitor.py, build_jailer.py ...).

Køres ikke selv. Et byggescript henter det med
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from monster_kit import *
og kalder start("<model>"), så log, billeder og gemte filer får det rigtige navn.

Indhold: former med vægte (Builder), svejsning og glatning af kroppen, overflademål til tøj, støj i 3D, maling i
UV-rummet ud fra pladsen på kroppen (raster), materialer, positurer og billeder.
"""

import math
import os
import random
import sys

import bpy  # før bmesh: som pip-pakke findes bmesh først bagefter
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


FASE = int(arg("--fase", "2"))
RENDER = arg("--render")
POSE = arg("--pose")
SAVE = "--no-save" not in ARGV and not POSE
MONSTERS = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "art", "monsters"))
_model = ["monster"]


def start(model):
    """Åbner grundfilen og husker modellens navn."""
    _model[0] = model
    bpy.ops.wm.open_mainfile(filepath=os.path.join(MONSTERS, "monster_base.blend"))


def log(msg):
    print(f"[{_model[0]}] {msg}", flush=True)


def finish(budget="15.000", head_at=(1.68, -0.08, 0.48), views=None):
    """Tæller trekanter, gemmer .blend-filen og laver billeder efter argumenterne."""
    parts = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == arm()]
    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
        log(f"  {o.name}: {len(o.data.loop_triangles)} trekanter")
    log(f"{len(parts)} dele, ca. {tris} trekanter (budget {budget})")
    if SAVE:
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(MONSTERS, _model[0] + ".blend"))
    if POSE:
        apply_pose()
    if RENDER:
        views(RENDER) if views else render(RENDER, head_at)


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


def smooth01(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def bump(x, center, width):
    return math.exp(-((x - center) / width) ** 2)


class Builder:
    """Samler flere former i ét objekt; hvert punkt har sine egne vægte {knogle: vægt}."""

    def __init__(self):
        self.verts, self.faces, self.weights, self.uvs = [], [], [], []

    def add(self, verts, faces, weights, uvs=None):
        """weights: ét sæt vægte til alle punkter eller en funktion af punktet."""
        base = len(self.verts)
        self.verts += verts
        self.faces += [tuple(base + i for i in f) for f in faces]
        self.uvs += uvs or [(0.0, 0.0)] * len(verts)
        self.weights += [weights(v) if callable(weights) else weights for v in verts]

    def build(self, name, mat, smooth=True, recalc=True, close=False):
        """close samler punkter, der ligger oven i hinanden (første og sidste søjle i en ring), så sømmen ikke ses."""
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        me.update()
        if recalc:
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(me)
            bm.free()
        uv = me.uv_layers.new(name="UVMap").data
        for loop in me.loops:
            uv[loop.index].uv = self.uvs[loop.vertex_index]
        for p in me.polygons:
            p.use_smooth = smooth
        me.materials.append(mat)
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        for i, ws in enumerate(self.weights):
            for bone, w in ws.items():
                if w > 0.01:
                    (ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)).add([i], w, "REPLACE")
        if close:
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
            bm.to_mesh(me)
            bm.free()
        ob.parent = arm()
        ob.matrix_parent_inverse = arm().matrix_world.inverted()
        ob.modifiers.new("Armature", "ARMATURE").object = arm()
        return ob


def frame(d):
    d = d.normalized()
    a = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(a).normalized()
    return u, d.cross(u).normalized()


def spike(path, radii, sides=6):
    """Spids form langs `path` (klo eller tand); sidste punkt er spidsen."""
    verts, faces = [], []
    for i, r in enumerate(radii):
        u, w = frame(path[i + 1] - path[max(i - 1, 0)])
        verts += [path[i] + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * r
                  for k in range(sides)]
    for i in range(len(radii) - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    last = (len(radii) - 1) * sides
    verts.append(path[-1])
    faces += [(last + k, last + (k + 1) % sides, len(verts) - 1) for k in range(sides)]
    faces.append(tuple(range(sides - 1, -1, -1)))
    return verts, faces


def grid(rows):
    """Flade af punktrækker (lige mange punkter i hver)."""
    n = len(rows[0])
    faces = [(r * n + c, r * n + c + 1, (r + 1) * n + c + 1, (r + 1) * n + c)
             for r in range(len(rows) - 1) for c in range(n - 1)]
    return [p for row in rows for p in row], faces

ATLAS = 1024


def region_uv(region, s, t, pad=2):
    x, y, w, h = region
    return ((x + pad + s * (w - 2 * pad)) / ATLAS, (y + pad + t * (h - 2 * pad)) / ATLAS)


def column(region, k, n):
    """Felt nr. k af n ved siden af hinanden (ét til hver strimmel)."""
    x, y, w, h = region
    return (x + k * (w // n), y, w // n, h)


def grid_uvs(rows, region, swap=False):
    n, m = len(rows), len(rows[0])
    return [region_uv(region, *((r / (n - 1), c / (m - 1)) if swap else (c / (m - 1), r / (n - 1))))
            for r in range(n) for c in range(m)]


def spike_uvs(radii, sides, region):
    n = len(radii)
    return [region_uv(region, abs(2 * k / sides - 1), i / n) for i in range(n) for k in range(sides)] + [region_uv(region, 0.5, 1.0)]

FINGERS = ("thumb", "index", "middle", "ring", "pinky")


def weights_of(ob):
    names = {g.index: g.name for g in ob.vertex_groups}
    bones = arm().data.bones
    return [{names[g.group]: g.weight for g in v.groups if g.weight > 0.001 and names[g.group] in bones}
            for v in ob.data.vertices]


def relax(ob, amount, steps):
    """Glatter punkterne dér, hvor amount(punkt) > 0: halsen og kravebenene folder ellers, når de gøres tynde."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    k = [amount(ob.matrix_world @ v.co) for v in bm.verts]
    for _ in range(steps):
        new = [v.co.lerp(sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges), 0.5 * k[v.index])
               if k[v.index] > 0 and v.link_edges and not v.is_boundary else v.co.copy() for v in bm.verts]
        for v, co in zip(bm.verts, new):
            v.co = co
    bm.to_mesh(ob.data)
    bm.free()


def weld(ob):
    """Samler de delte punkter langs teksturens sømme (UV'erne bliver), så kraniet ikke sprækker og skygger hårdt."""
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    n = len(bm.verts)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    for f in bm.faces:
        f.smooth = True
    for e in bm.edges:
        e.smooth = True
    log(f"svejset: {n} -> {len(bm.verts)} punkter")
    bm.to_mesh(ob.data)
    bm.free()


def decimate(ob, ratio):
    mod = ob.modifiers.new("Decimate", "DECIMATE")
    mod.ratio = ratio
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
        bpy.ops.object.modifier_apply(modifier=mod.name)


STIFF = 0.72   # hvor meget af fingrenes vægt hånden overtager


def stiffen_fingers(obs):
    """Arme og fingre er længere end skelettets, så en knyttet hånd i animationerne drejer kløerne om bag håndleddet.
    Hånden overtager det meste af fingrenes vægt: kløerne står spredt og krummer kun lidt."""
    for ob in obs:
        if not any(g.name.startswith(FINGERS) for g in ob.vertex_groups):
            continue
        for v, ws in zip(ob.data.vertices, weights_of(ob)):
            out, moved = {}, False
            for bone, w in ws.items():
                part, side = bone.split("_")[0], bone[-1]
                if part not in FINGERS:
                    out[bone] = out.get(bone, 0) + w
                    continue
                moved = True
                for name, k in ((f"hand_{side}", STIFF), (f"{part}_01_{side}", 1 - STIFF)):
                    out[name] = out.get(name, 0) + w * k
            if moved:
                for g in ob.vertex_groups:
                    g.remove([v.index])
                for bone, w in out.items():
                    (ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)).add([v.index], w, "REPLACE")


class NearWeights:
    """Vægte fra de nærmeste punkter på den formede krop."""

    def __init__(self, body, k=6):
        self.w, self.k = weights_of(body), k
        self.tree = KDTree(len(self.w))
        for i, v in enumerate(body.data.vertices):
            self.tree.insert(body.matrix_world @ v.co, i)
        self.tree.balance()

    def __call__(self, p):
        acc = {}
        for _, i, d in self.tree.find_n(p, self.k):
            for bone, w in self.w[i].items():
                acc[bone] = acc.get(bone, 0.0) + w / (d + 0.01)
        top = sorted(acc.items(), key=lambda kv: -kv[1])[:4]
        total = sum(w for _, w in top)
        return {b: w / total for b, w in top}


class Surface:
    """Kroppens overflade, så stoffet kan lægges uden på den."""

    def __init__(self, body, xmax=0.27):
        body.data.calc_loop_triangles()
        pts = [body.matrix_world @ v.co for v in body.data.vertices]
        # Uden arme og hænder: ellers måles taljen ude ved hænderne.
        self.tree = BVHTree.FromPolygons(pts, [tuple(t.vertices) for t in body.data.loop_triangles
                                               if all(abs(pts[i].x) < xmax for i in t.vertices)])

    def radius(self, a, z, cy, default=0.12):
        """Afstanden fra aksen (0, cy) ud til kroppen i retningen a (0 er fortil) i højden z."""
        d = Vector((math.sin(a), -math.cos(a), 0))
        hit = self.tree.ray_cast(Vector((0, cy, z)) + d, -d)
        return 1.0 - hit[3] if hit[0] else default

    def top(self, x, y, zmax=1.56):
        hit = self.tree.ray_cast(Vector((x, y, zmax)), Vector((0, 0, -1)))
        return hit[0].z if hit[0] else None

HEAD = {"Head": 1.0}


def leg_weights(top, bottom):
    """Fra bækkenet til låret og under knæet underbenet. Stoffet er helt på låret allerede 15 cm under hoften og
    deles brat midtfor: ellers går låret igennem i løb og udfald, hvor benet løftes højt."""
    def w(p):
        t = min(max((top - p.z) / (top - bottom), 0.0), 1.0)
        s = min(max(p.x / 0.055, -1.0), 1.0)
        leg = min(1.0, t * 5.5)
        knee = min(max((0.56 - p.z) / 0.4, 0.0), 1.0) * 0.35
        out = {"pelvis": 1 - leg}
        for side, k in (("l", 0.5 + 0.5 * s), ("r", 0.5 - 0.5 * s)):
            out[f"thigh_{side}"] = leg * k * (1 - knee)
            out[f"calf_{side}"] = leg * k * knee
        return out
    return w


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    t = np.asarray(t, np.float32)[..., None]
    return np.asarray(a, np.float32) * (1 - t) + np.asarray(b, np.float32) * t


LATTICE = np.random.default_rng(1).random((64, 64, 64), np.float32)


def noise3(p, freq, octaves=3, offset=0.0):
    """Blød støj (ca. 0-1) i punkterne p (N, 3)."""
    total, norm, amp = 0.0, 0.0, 1.0
    for o in range(octaves):
        q = p * freq * 2 ** o + offset + 17.3 * o
        i = np.floor(q).astype(int)
        t = q - i
        t = t * t * (3 - 2 * t)
        acc = 0.0
        for dx in (0, 1):
            for dy in (0, 1):
                for dz in (0, 1):
                    w = ((t[:, 0] if dx else 1 - t[:, 0]) * (t[:, 1] if dy else 1 - t[:, 1]) * (t[:, 2] if dz else 1 - t[:, 2]))
                    acc = acc + w * LATTICE[(i[:, 0] + dx) % 64, (i[:, 1] + dy) % 64, (i[:, 2] + dz) % 64]
        total, norm, amp = total + acc * amp, norm + amp, amp * 0.5
    return total / norm


def noise2(h, w, fy, fx, octaves=3, offset=0.0):
    ys, xs = np.mgrid[0:h, 0:w]
    p = np.stack([xs.ravel() / w * fx, ys.ravel() / h * fy, np.full(h * w, 0.37)], -1)
    return noise3(p, 1.0, octaves, offset).reshape(h, w)


def raster(ob, vals):
    """Pr.-punkt-værdier (N, K) tegnet ind i UV-rummet; kanterne fyldes 5 px ud. Giver (felt, maske)."""
    acc, hit = np.zeros((ATLAS, ATLAS, vals.shape[1]), np.float32), np.zeros((ATLAS, ATLAS), bool)
    me = ob.data
    me.calc_loop_triangles()
    uv = me.uv_layers.active.data
    for lt in me.loop_triangles:
        (ax, ay), (bx, by), (cx, cy) = [tuple(c * ATLAS for c in uv[li].uv) for li in lt.loops]
        x0, x1 = max(int(min(ax, bx, cx)) - 1, 0), min(int(max(ax, bx, cx)) + 2, ATLAS)
        y0, y1 = max(int(min(ay, by, cy)) - 1, 0), min(int(max(ay, by, cy)) + 2, ATLAS)
        den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        if abs(den) < 1e-9 or x1 <= x0 or y1 <= y0:
            continue
        ys, xs = np.mgrid[y0:y1, x0:x1] + 0.5
        l1 = ((by - cy) * (xs - cx) + (cx - bx) * (ys - cy)) / den
        l2 = ((cy - ay) * (xs - cx) + (ax - cx) * (ys - cy)) / den
        inside = (l1 >= -0.02) & (l2 >= -0.02) & (l1 + l2 <= 1.02)
        a, b, c = (vals[v] for v in lt.vertices)
        val = l1[..., None] * a + l2[..., None] * b + (1 - l1 - l2)[..., None] * c
        acc[y0:y1, x0:x1][inside] = val[inside]
        hit[y0:y1, x0:x1] |= inside
    core = hit.copy()
    for _ in range(5):
        grow, cnt = np.zeros_like(acc), np.zeros(hit.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            m = np.roll(hit, (dy, dx), (0, 1))
            grow += np.roll(acc, (dy, dx), (0, 1)) * m[..., None]
            cnt += m
        new = ~hit & (cnt > 0)
        acc[new] = grow[new] / cnt[new][:, None]
        hit |= new
    return acc, hit, core


def normal_map(height, strength, base=None):
    gy, gx = np.gradient(height)
    n = np.stack([np.clip(-gx * strength, -1.2, 1.2), np.clip(-gy * strength, -1.2, 1.2), np.ones_like(height)], -1)
    if base is not None:
        n[..., :2] += base
    n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return n * 0.5 + 0.5


def new_image(name, rgb, alpha=None, noncolor=False):
    h, w = rgb.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=alpha is not None)
    if noncolor:
        img.colorspace_settings.name = "Non-Color"
    a = np.ones((h, w)) if alpha is None else alpha
    img.pixels.foreach_set(np.clip(np.dstack([rgb, a]), 0, 1).astype(np.float32).ravel())
    img.pack()
    return img


def sample_image(img, us, vs):
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[np.clip((vs * h).astype(int), 0, h - 1), np.clip((us * w).astype(int), 0, w - 1), :3]


def vertex_props(ob):
    """Plads, normal og hulning pr. punkt."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.transform(ob.matrix_world)
    bm.normal_update()
    out = np.zeros((len(bm.verts), 7), np.float32)
    for v in bm.verts:
        cav = 0.0
        if v.link_edges:
            avg = sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges)
            el = sum(e.calc_length() for e in v.link_edges) / len(v.link_edges)
            cav = v.normal.dot(avg - v.co) / max(el, 1e-4)
        out[v.index] = (*v.co, *v.normal, cav)
    bm.free()
    return out


def base_images():
    """Superhero-kroppens farve- og normalkort (før materialet skiftes)."""
    found = {}
    for node in bpy.data.materials["MI_Superhero_Male"].node_tree.nodes:
        if node.type == "TEX_IMAGE":
            found["normal" if "Normal" in node.image.name else "rough" if "Rough" in node.image.name else "color"] = node.image
    return found


def attached(a, row):
    """Kun det stof, der hænger sammen med rækken `row`; løse stumper ville svæve i luften."""
    on = a > 0.5
    seen = np.zeros_like(on)
    seen[row] = on[row]
    while True:
        new = seen.copy()
        new[1:] |= seen[:-1]
        new[:-1] |= seen[1:]
        new[:, 1:] |= seen[:, :-1]
        new[:, :-1] |= seen[:, 1:]
        new &= on
        if (new == seen).all():
            return a * seen
        seen = new


def body_uvs(body, region):
    """Lægger kroppens egne UV'er ind i et felt af atlasset."""
    me = body.data
    for layer in [l for l in me.uv_layers if l != me.uv_layers.active]:
        me.uv_layers.remove(layer)
    me.uv_layers.active.name = "UVMap"
    for d in me.uv_layers.active.data:
        d.uv = region_uv(region, min(max(d.uv[0], 0), 1), min(max(d.uv[1], 0), 1), 0)


def eye_centers(eyes):
    pts = [eyes.matrix_world @ v.co for v in eyes.data.vertices]
    return {sx: sum((p for p in pts if p.x * sx > 0), Vector()) / len([p for p in pts if p.x * sx > 0]) for sx in (-1, 1)}


def painted_material(name, color, normal=None, glow=None, rough=0.9, clip=False, metal=0.0):
    old = bpy.data.materials.get(name)
    if old:
        old.name = name + "_fase1"
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal

    def texture(img):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        return node
    tex = texture(color)
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if clip:
        # Alfa klippes ved 0,5 (glTF alphaMode MASK), som kvistene i build_frost.py.
        node = nt.nodes.new("ShaderNodeMath")
        node.operation = "ROUND"
        nt.links.new(tex.outputs["Alpha"], node.inputs[0])
        nt.links.new(node.outputs[0], bsdf.inputs["Alpha"])
    if normal:
        node = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(texture(normal).outputs["Color"], node.inputs["Color"])
        nt.links.new(node.outputs["Normal"], bsdf.inputs["Normal"])
    if glow:
        nt.links.new(texture(glow).outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 4.0
    return mat


def apply_pose():
    steps = {
        "skridt": {"thigh_l": -32, "thigh_r": 26, "calf_l": 30, "calf_r": 12},
        "slag": {"upperarm_r": -110, "lowerarm_r": -30, "upperarm_l": 35, "spine_02": 12},
    }[POSE]
    for name, deg in steps.items():
        pb = arm().pose.bones[name]
        head = pb.matrix.to_translation()
        pb.matrix = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, "X") @ Matrix.Translation(-head) @ pb.matrix
        bpy.context.view_layer.update()


def render(prefix, head_at):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.world = scene.world or bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.10, 0.11, 0.13, 1)
    bg.inputs["Strength"].default_value = 0.8
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    suns = []
    for energy, color in ((3.2, (1, 0.95, 0.88)), (2.0, (0.6, 0.72, 1.0))):
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy, sun.data.color = energy, color
        scene.collection.objects.link(sun)
        suns.append(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    scene.collection.objects.link(cam)
    scene.camera = cam

    def sheet(out, views, zc, yc, scale, size):
        scene.render.resolution_x, scene.render.resolution_y = size
        cam.data.ortho_scale = scale
        images = []
        for deg in views:
            a = math.radians(deg)
            cam.location = (math.sin(a) * 4, yc - math.cos(a) * 4, zc)
            cam.rotation_euler = (math.radians(90), 0, a)
            suns[0].rotation_euler = (math.radians(50), 0, a - math.radians(35))
            suns[1].rotation_euler = (math.radians(65), 0, a + math.radians(140))
            scene.render.filepath = f"{out}_{deg}.png"
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(scene.render.filepath)
            px = np.empty(img.size[0] * img.size[1] * 4, np.float32)
            img.pixels.foreach_get(px)
            images.append(px.reshape(img.size[1], img.size[0], 4))
            os.remove(scene.render.filepath)
        a = np.concatenate(images, axis=1)
        img = bpy.data.images.new("ark", a.shape[1], a.shape[0], alpha=True)
        img.pixels.foreach_set(a.ravel())
        img.filepath_raw, img.file_format = out + ".png", "PNG"
        img.save()
        log(f"billede: {out}.png")

    sheet(f"{prefix}_{_model[0]}", (0, 40, 90, 180), 0.98, 0.0, 2.15, (800, 1000))
    sheet(f"{prefix}_{_model[0]}_hoved", (0, 40, 90), *head_at, (700, 700))


# --- Former som formler (afstand til overfladen) -----------------------------------------
# Meter i naturlig størrelse, ansigtet mod -Y, origo midt i kraniet.


def ellipsoid(p, c, r):
    q = (p - np.array(c)) / np.array(r)
    k = np.linalg.norm(q, axis=-1)
    return (k - 1) * min(r)


def capsule(p, a, b, r):
    a, b = np.array(a), np.array(b)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)[..., None]
    return np.linalg.norm(p - a - (b - a) * t, axis=-1) - r


def box(p, c, half, r):
    q = np.abs(p - np.array(c)) - np.array(half)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def blend(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def carve(a, b, k):
    return -blend(-a, b, k)


def skull_sdf(p, jaw=True):
    """Afstand til kraniets overflade; spejlet om x = 0."""
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, 0.018, 0.022), (0.073, 0.094, 0.076))
    d = blend(d, box(q, (0, -0.052, -0.042), (0.034, 0.022, 0.032), 0.014), 0.03)
    d = blend(d, capsule(q, (0.012, -0.077, 0.004), (0.046, -0.062, 0.006), 0.013), 0.018)     # øjenbryn
    d = blend(d, capsule(q, (0.044, -0.066, -0.036), (0.066, -0.012, -0.030), 0.010), 0.014)   # kindben
    d = blend(d, box(q, (0, -0.070, -0.076), (0.024, 0.014, 0.014), 0.010), 0.016)             # overmund
    if jaw:
        d = np.minimum(d, jaw_sdf(q))
    d = carve(d, ellipsoid(q, (0.078, -0.052, 0.008), (0.016, 0.026, 0.026)), 0.012)           # tinding
    d = carve(d, ellipsoid(q, (0.031, -0.093, -0.016), (0.0215, 0.040, 0.0185)), 0.006)        # øjenhule
    return carve(d, blend(ellipsoid(q, (0.006, -0.098, -0.052), (0.0075, 0.030, 0.013)),
                          ellipsoid(q, (0.0, -0.098, -0.040), (0.006, 0.026, 0.010)), 0.006), 0.004)


def jaw_sdf(q):
    """Underkæben (q er allerede spejlet)."""
    d = capsule(q, (0.052, -0.004, -0.052), (0.046, -0.022, -0.112), 0.011)
    d = blend(d, capsule(q, (0.046, -0.022, -0.112), (0.016, -0.074, -0.122), 0.012), 0.012)
    return blend(d, capsule(q, (0.016, -0.076, -0.120), (0.0, -0.080, -0.120), 0.013), 0.01)


CENTER = np.array((0.0, -0.012, -0.022))


def skull_dirs(s, t):
    """Retning ud fra midten for (s, t) i 0-1: s rundt (tættest fortil), t fra issen og ned."""
    a = (s - 0.5) * 2
    az = math.pi * (0.42 * a + 0.58 * a ** 3)
    pol = math.pi * t
    return np.stack([np.sin(pol) * np.sin(az), -np.sin(pol) * np.cos(az), np.cos(pol)], -1)


def star_points(s, t, sdf, far=0.22):
    """Går udefra ind mod midten til overfladen: kraniet set fra alle sider som én flade uden overhæng."""
    d = skull_dirs(s, t)
    r = np.full(s.shape, far)
    for _ in range(70):
        r = np.maximum(r - 0.8 * sdf(CENTER + d * r[..., None]), 0.02)
    return CENTER + d * r[..., None]


def skull_points(s, t, jaw=True):
    return star_points(s, t, lambda q: skull_sdf(q, jaw))


AZ_WARP = np.linspace(0, 1, 2001)


def head_template(az, pol, points, region):
    """(punkter, flader, uv) for gitterlinjer i grader: az er 0 fortil (spejles), pol går fra issen og ned.
    Linjerne lægges gennem øjenhuler og næse, så også et lille kranie får et ansigt."""
    az = np.array([-a for a in reversed(az) if a > 0] + list(az), float)
    s = np.interp(az / 180, 0.42 * (2 * AZ_WARP - 1) + 0.58 * (2 * AZ_WARP - 1) ** 3, AZ_WARP)
    t, s = np.meshgrid(np.array(pol, float) / 180, s, indexing="ij")
    pts = points(s, np.clip(t, 0.004, 0.996))
    verts = [Vector(p) for p in pts.reshape(-1, 3)]
    uvs = [region_uv(region, a, b) for a, b in zip(s.ravel(), t.ravel())]
    n, faces = t.shape[1], []
    for r in range(t.shape[0] - 1):
        for c in range(n - 1):
            f = (r * n + c, (r + 1) * n + c, (r + 1) * n + c + 1, r * n + c + 1)
            # Ved polerne er to af hjørnerne ens: gør dem til trekanter.
            faces.append(f[1:] if r == 0 else f[:1] + f[2:] if r == t.shape[0] - 2 else f)
    return verts, faces, uvs


def skull_template(az, pol, region, jaw=False):
    return head_template(az, pol, lambda s, t: skull_points(s, t, jaw), region)


def claws(mat, body, warp, region, length=0.085, thumb=0.06, radii=(0.0072, 0.0062, 0.004), toes=True):
    """Lange, krumme klør på fingrene og korte på tæerne; hver følger sin knogle."""
    b = Builder()
    skin = [(body.matrix_world @ v.co, max(w, key=w.get, default="")) for v, w in zip(body.data.vertices, weights_of(body))]
    for side in ("l", "r"):
        for finger in FINGERS:
            bone = f"{finger}_03_{side}"
            ws = {bone: 1.0}
            h, t = bone_world(bone)
            leaf = bone_world(f"{finger}_04_leaf_{side}")[1]
            d = (warp(leaf, ws) - warp(h, ws)).normalized()
            # Spidsen af fingeren måles på den formede krop, så kloen altid sidder fast.
            own = [p for p, bn in skin if bn in (bone, f"{finger}_04_leaf_{side}")]
            far = max(p.dot(d) for p in own)
            end = [p for p in own if p.dot(d) > far - 0.012]
            tip = sum(end, Vector()) / len(end)
            curl = Vector((0, 0, -1)) - d * d.z * -1
            n = thumb if finger == "thumb" else length
            path = [tip - d * 0.012, tip + d * n * 0.35, tip + d * n * 0.7 + curl * n * 0.08, tip + d * n + curl * n * 0.28]
            v, f = spike(path, radii)
            b.add(v, f, ws, spike_uvs([0, 0, 0], 6, region))
        for dx in (-0.03, -0.012, 0.006, 0.024) if toes else ():
            p = warp(Vector((bone_world(f"ball_{side}")[0].x + dx, -0.12, 0.022)), {f"ball_{side}": 1.0})
            path = [p, p + Vector((0, -0.022, 0.002)), p + Vector((0, -0.045, -0.014))]
            v, f = spike(path, [0.008, 0.006], sides=5)
            b.add(v, f, {f"ball_{side}": 1.0}, spike_uvs([0, 0], 5, region))
    return b.build("Kloer", mat)


# --- Fælles maling: gammelt ben og lærred ------------------------------------------------

OLD, PALE, DIRT, SOOT = (0.40, 0.30, 0.175), (0.80, 0.715, 0.55), (0.135, 0.088, 0.047), (0.030, 0.022, 0.016)


def bare_sdf(p):
    """Kraniet uden huller: forskellen til skull_sdf er hullernes dybde."""
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, 0.018, 0.022), (0.073, 0.094, 0.076))
    d = blend(d, box(q, (0, -0.052, -0.042), (0.034, 0.022, 0.032), 0.014), 0.03)
    return blend(d, box(q, (0, -0.070, -0.076), (0.024, 0.014, 0.014), 0.010), 0.016)


def crack_lines(p, freq, offset, width=0.02):
    """Tynde revner: kanten mellem to niveauer i støj."""
    n = noise3(p, freq, 3, offset)
    return np.exp(-((n - 0.5) / width) ** 2)


def paint_skull(w, h, variant):
    """Farve, højde og mørke huller for hvert punkt i kraniets eget (s, t)-gitter."""
    s, t = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    pos = skull_points(s, np.clip(t, 0.004, 0.996), False)
    p = pos.reshape(-1, 3).astype(np.float32)
    x, y, z = p.T
    ax = np.abs(x)
    off = 40.0 * variant
    blot, fine = noise3(p, 28, 4, 3 + off), noise3(p, 320, 3, 9 + off)
    col = mix(OLD, PALE, smoothstep(0.25, 0.75, 0.75 * blot + 0.25 * fine))
    col = mix(col, DIRT, smoothstep(0.52, 0.75, noise3(p, 45, 4, 21 + off)) * (0.75 if variant else 0.5))
    col = mix(col, (0.17, 0.19, 0.10), smoothstep(0.6, 0.78, noise3(p, 20, 3, 33 + off)) * 0.4 * variant)
    hgt = fine * 0.8 + blot * 2

    # Kraniets sømme: tværs over issen og på langs bagtil, i små tunger.
    wig = 0.0035 * np.sin(x * 1300 + 4 * noise3(p, 90, 2, 5.0)) + 0.012 * (noise3(p, 30, 2, 6.0) - 0.5)
    suture = np.exp(-((y + 0.012 + 0.25 * ax + wig) / 0.0013) ** 2) * smoothstep(0.02, 0.04, z)
    wig = 0.0035 * np.sin(y * 1300 + 4 * noise3(p, 90, 2, 7.0))
    suture = np.maximum(suture, np.exp(-((x + wig) / 0.0013) ** 2) * smoothstep(0.02, 0.04, z) * smoothstep(-0.012, 0.0, y))
    crack = crack_lines(p, 26, 50 + off, 0.006) * smoothstep(0.5, 0.65, noise3(p, 12, 2, 60 + off))
    line = np.maximum(suture * 0.8, crack)
    col = mix(col, SOOT, line * 0.8)
    hgt -= line * 5

    # Huller: øjne, næse og tindinger. Dybden er afstanden ned under den hele form.
    depth = -bare_sdf(p)
    brow = smoothstep(0.004, 0.016, depth)
    eye = np.exp(-(((ax - 0.031) / 0.0215) ** 2 + ((z + 0.016) / 0.0185) ** 2) ** 3) * (y < -0.02)
    nose = np.exp(-((ax / 0.0125) ** 2 + ((z + 0.047) / 0.0155) ** 2) ** 3) * (y < -0.04)
    hole = np.maximum.reduce([eye, nose, brow * 0.6])
    col = mix(col, DIRT, smoothstep(0.02, 0.4, hole) * 0.8)
    col = mix(col, (0.008, 0.006, 0.005), smoothstep(0.25, 0.75, hole))
    hgt -= smoothstep(0.1, 0.7, hole) * 10

    # Overmundens tænder: lyse felter med mørke mellemrum og mørke tandhuller.
    mouth = smoothstep(-0.078, -0.082, z) * smoothstep(-0.103, -0.099, z) * smoothstep(-0.048, -0.06, y) * (ax < 0.036)
    u = x / 0.0078 + 0.5
    gap = smoothstep(0.30, 0.46, np.abs(u % 1 - 0.5))
    lost = LATTICE[(np.floor(u).astype(int) + 7) % 64, variant, 3] < 0.22
    tooth = mouth * (1 - gap)
    col = mix(col, mix((0.50, 0.38, 0.20), (0.80, 0.70, 0.50), fine), tooth * 0.8)
    col = mix(col, SOOT, mouth * np.maximum(gap, lost) * 0.9)
    col = mix(col, SOOT, smoothstep(-0.094, -0.101, z) * 0.75)
    hgt += tooth * 4
    if variant:
        # Det andet kranie er slået ind i panden.
        d = np.hypot(x - 0.026, z - 0.056) + 0.012 * (noise3(p, 60, 2, 71.0) - 0.5)
        dent = smoothstep(0.0165, 0.0135, d) * (y < 0.02)
        ray = crack_lines(p, 50, 80.0, 0.012) * smoothstep(0.05, 0.015, d) * (y < 0.02)
        col = mix(col, SOOT, np.maximum(dent, ray * 0.8))
        hgt -= dent * 9 + ray * 3
    return col.reshape(h, w, 3), hgt.reshape(h, w), hole.reshape(h, w)


LINEN, LINEN_OLD = (0.52, 0.485, 0.40), (0.33, 0.295, 0.23)
GRIME, MOULD, OLD_BLOOD = (0.062, 0.048, 0.037), (0.125, 0.13, 0.085), (0.085, 0.012, 0.010)


def weave(h, w, rng, offset, fx, fy):
    """Groft lærred: tråde på 2 px i begge retninger, folder på langs og pletter. Giver (farve, højde, pletter)."""
    warp_t = np.repeat(rng.random((1, w // 2 + 1)), 2, 1)[:, :w]
    weft_t = np.repeat(rng.random((h // 2 + 1, 1)), 2, 0)[:h]
    ys, xs = np.mgrid[0:h, 0:w]
    over = ((ys // 2 + xs // 2) % 2).astype(np.float32)
    thread = np.where(over > 0, warp_t, weft_t) * 0.7 + over * 0.3
    stain = noise2(h, w, fy, fx, 4, offset)
    folds = noise2(h, w, fy * 0.5, fx * 4, 2, offset + 7)
    c = mix(LINEN_OLD, LINEN, smoothstep(0.25, 0.75, stain)) * (0.72 + 0.4 * thread)[..., None]
    c *= (0.6 + 0.6 * smoothstep(0.25, 0.75, folds))[..., None]
    c = mix(c, MOULD, smoothstep(0.58, 0.72, noise2(h, w, fy * 2, fx * 2, 3, offset + 13)) * 0.5)
    return c, thread * 0.5 + folds * 5.0, stain


def fray(h, w, rng, depth, offset):
    """Hvor langt ned (0-1) hver lodret tråd når: store takker og enkelte løse tråde."""
    big = noise2(1, w, 1, max(w / 24, 2), 2, offset)[0]
    thread = np.repeat(rng.random(w // 2 + 1), 2)[:w]
    return 1 - depth * (0.75 * big + 0.45 * thread ** 2)


# --- Skygge pr. punkt (farvekanalen COLOR_0) ---------------------------------------------


def shade(parts, seed=None, reach=0.16, floor=0.22):
    """Farve pr. punkt: skygge, hvor knoglerne ligger tæt (stråler mod de andre dele), og en egen tone til hver knogle.
    Ganges på teksturen, så to ens knogler ikke ser ens ud, og bunken får dybde i alle retninger af lyset.
    Uden seed får alle dele samme tone."""
    verts, faces = [], []
    for ob in parts:
        base = len(verts)
        verts += [ob.matrix_world @ v.co for v in ob.data.vertices]
        faces += [tuple(base + i for i in p.vertices) for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    dirs = []
    for k in range(28):
        z = 1 - 2 * (k + 0.5) / 28
        a = k * 2.399963
        dirs.append(Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)))
    rnd = random.Random(seed)
    for ob in parts:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.normal_update()
        tone, seen = {}, set()
        for v in bm.verts:
            if v in seen:
                continue
            k, warm, todo = rnd.uniform(0.68, 1.0), rnd.uniform(0.90, 1.0), [v]
            if seed is None:
                k = warm = 1.0
            seen.add(v)
            while todo:
                u = todo.pop()
                tone[u.index] = (k, k * (0.5 + 0.5 * warm), k * warm)
                for e in u.link_edges:
                    o = e.other_vert(u)
                    if o not in seen:
                        seen.add(o)
                        todo.append(o)
        col = ob.data.color_attributes.new("Skygge", "FLOAT_COLOR", "POINT")
        for v in bm.verts:
            p = ob.matrix_world @ v.co + v.normal * 0.004
            open_, total = 0.0, 0.0
            for d in dirs:
                w = d.dot(v.normal)
                if w > 0.05:
                    hit = tree.ray_cast(p, d, reach)
                    total += w
                    open_ += w * (1.0 if hit[0] is None else (hit[3] / reach) ** 1.5 * 0.7)
            ao = floor + (1 - floor) * (open_ / max(total, 1e-6)) ** 1.15
            # Støvet og mørkere nedad mod gulvet.
            ao *= 0.78 + 0.22 * smooth01(0.0, 0.5, p.z)
            col.data[v.index].color = (*[c * ao for c in tone[v.index]], 1.0)
        bm.free()
        ob.data.color_attributes.render_color_index = 0
        ob.data.color_attributes.active_color_index = 0


def multiply_shade(mat):
    """Ganger farvekanalen "Skygge" på materialets farve."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    link = bsdf.inputs["Base Color"].links[0]
    source = link.from_socket
    nt.links.remove(link)
    node, attr = nt.nodes.new("ShaderNodeMix"), nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Skygge"
    node.data_type, node.blend_type = "RGBA", "MULTIPLY"
    node.inputs[0].default_value = 1.0
    colors = [i for i in node.inputs if i.type == "RGBA"]
    nt.links.new(source, colors[0])
    nt.links.new(attr.outputs["Color"], colors[1])
    nt.links.new(next(o for o in node.outputs if o.type == "RGBA"), bsdf.inputs["Base Color"])


# --- Tøj, læder og jern (fra Fangevogteren) ------------------------------------------------

def polar_uvs(n, m, region):
    """UV til en ring af n x m punkter; spejlet, så den ikke får en søm."""
    return [region_uv(region, abs(2 * i / n - 1), abs(2 * j / m - 1)) for i in range(n) for j in range(m)]


def push(ob, surf, dist, where=lambda p: True):
    """Skubber punkter ud, så de ligger mindst `dist` uden på kroppen."""
    inv = ob.matrix_world.inverted()
    for v in ob.data.vertices:
        p = ob.matrix_world @ v.co
        if where(p):
            loc, n, _, _ = surf.tree.find_nearest(p)
            if loc and (p - loc).dot(n) < dist:
                v.co = inv @ (p + n * (dist - (p - loc).dot(n)))
    ob.data.update()


def drop_covered(body, covers, reach=0.07, rim=0.025):
    """Fjerner hud, der ligger helt under tøj og jern, så den ikke stikker igennem i bevægelse."""
    gone = set()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.transform(body.matrix_world)
    bm.normal_update()
    for ob in covers:
        c = bmesh.new()
        c.from_mesh(ob.data)
        c.transform(ob.matrix_world)
        tree = BVHTree.FromBMesh(c)
        edge = KDTree(len(c.verts))
        for v in c.verts:
            if v.is_boundary:
                edge.insert(v.co, v.index)
        edge.balance()
        hidden = set()
        for v in bm.verts:
            hit = tree.ray_cast(v.co - v.normal * 0.02, v.normal, reach)
            d = edge.find(hit[0])[2] if hit[0] else None
            if hit[0] and (d is None or d > rim):
                hidden.add(v)
        gone |= {f for f in bm.faces if all(v in hidden and v.co.z < 1.56 for v in f.verts)}
        c.free()
    log(f"skjult hud fjernet: {len(gone)} flader")
    bm.transform(body.matrix_world.inverted())
    bmesh.ops.delete(bm, geom=list(gone), context="FACES")
    bm.to_mesh(body.data)
    bm.free()


def hull2(points):
    """Konveks omkreds af punkter i planen."""
    pts = sorted(set(points))

    def half(seq):
        out = []
        for p in seq:
            while len(out) > 1 and (out[-1][0] - out[-2][0]) * (p[1] - out[-2][1]) <= (out[-1][1] - out[-2][1]) * (p[0] - out[-2][0]):
                out.pop()
            out.append(p)
        return out[:-1]
    return half(pts) + half(pts[::-1])


def reach2(hull, c, d):
    """Afstanden fra c ud til omkredsen i retningen d."""
    best = 0.03
    for (ax, ay), (bx, by) in zip(hull, hull[1:] + hull[:1]):
        ex, ey = bx - ax, by - ay
        den = d[0] * ey - d[1] * ex
        if abs(den) > 1e-9:
            t = ((ax - c[0]) * ey - (ay - c[1]) * ex) / den
            u = ((ax - c[0]) * d[1] - (ay - c[1]) * d[0]) / den
            if t > 0 and -0.01 <= u <= 1.01:
                best = max(best, t)
    return best


def torus(center, axis, big, small, n=12, m=5, stretch=1.0, up=None):
    """Ring om `axis`; stretch gør den aflang langs `up` (kædeled)."""
    axis = axis.normalized()
    u = (up - axis * up.dot(axis)).normalized() if up else frame(axis)[0]
    w = axis.cross(u)
    verts, faces = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        d = u * math.cos(a) * stretch + w * math.sin(a)
        for j in range(m):
            b = 2 * math.pi * j / m
            verts.append(center + d * big + (u * math.cos(a) + w * math.sin(a)) * small * math.cos(b) + axis * small * math.sin(b))
    for i in range(n):
        for j in range(m):
            faces.append((i * m + j, (i + 1) % n * m + j, (i + 1) % n * m + (j + 1) % m, i * m + (j + 1) % m))
    return verts, faces


def leather(h, w, fy, fx, offset, dark, light):
    """Slidt læder: fine korn, folder og lyse slidte kanter. Giver (farve, højde)."""
    grain = noise2(h, w, fy * 14, fx * 14, 2, offset)
    fold = noise2(h, w, fy, fx * 1.6, 4, offset + 3)
    crack = smoothstep(0.93, 1.0, 1 - np.abs(2 * noise2(h, w, fy * 5, fx * 5, 3, offset + 6) - 1))
    c = mix(dark, light, smoothstep(0.25, 0.8, 0.7 * fold + 0.3 * grain))
    c = mix(c, np.asarray(light) * 1.5, crack * smoothstep(0.45, 0.65, fold) * 0.35)
    return c * (0.8 + 0.4 * grain)[..., None], grain * 1.2 + fold * 7 - crack * 0.35


def stitches(along, off, pitch=0.012, width=0.0018):
    """Sting langs en linje: `along` og `off` i meter. Giver (tråd, rille)."""
    on = smoothstep(0.35, 0.25, np.abs((along / pitch) % 1 - 0.5))
    return on * smoothstep(width * 1.5, width * 0.7, np.abs(off)), np.exp(-(off / (width * 2.2)) ** 2)


# --- Fælles for munkene og ligene i krypten (build_monks.py, build_corpses.py) ---------------

def open_template(model):
    """Som start(), men kan også køre uden monster_base.blend (den er ikke i git): human_male.blend har det samme skelet
    og den samme skabelonkrop."""
    if os.path.exists(os.path.join(MONSTERS, "monster_base.blend")):
        start(model)
    else:
        _model[0] = model
        bpy.ops.wm.open_mainfile(filepath=os.path.join(MONSTERS, "human_male.blend"))
        for o in [o for o in bpy.data.objects if o.name.startswith("HM_")]:
            bpy.data.objects.remove(o, do_unlink=True)


# Kroppens form: thick er tykkelsen pr. kropsdel, lean/drop overkroppen frem og ned ved hovedet, arm/finger hvor meget længere.
SHAPE = {"thick": {}, "lean": 0.0, "drop": 0.0, "arm": 0.0, "finger": 0.0}


def thin(p, bone):
    part = bone.split("_")[0]
    k = SHAPE["thick"].get("finger" if part in FINGERS else part)
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    u = d.normalized()
    c = h + u * max(0.0, min(d.length, (p - h).dot(u)))
    r = p - c
    along = u * r.dot(u)
    return c + along + (r - along) * k


def warp(p, ws):
    """Et punkt på grundkroppen med vægtene ws -> samme punkt på liget."""
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        part = bone.split("_")[0]
        r = thin(p, bone)
        if part in FINGERS:
            h = bone_world(f"{part}_01_{bone[-1]}")[0]
            u = (bone_world(f"{part}_03_{bone[-1]}")[1] - h).normalized()
            r += u * max(0.0, (r - h).dot(u)) * SHAPE["finger"]
        if part in FINGERS + ("upperarm", "lowerarm", "hand"):
            sh = bone_world(f"upperarm_{bone[-1]}")[0]
            u = (bone_world(f"lowerarm_{bone[-1]}")[1] - sh).normalized()
            r += u * max(0.0, (r - sh).dot(u)) * SHAPE["arm"]
        q += r * (w / total)
    lean = smooth01(1.0, 1.65, p.z)
    hump = bump(p.z, 1.44, 0.1) * smooth01(0.0, 0.1, p.y) * smooth01(0.24, 0.1, abs(p.x))
    return q + Vector((0, -SHAPE["lean"] * lean + 0.03 * hump, -SHAPE["drop"] * lean))


def limb_tree(body, *prefixes):
    """Overfladen af én kropsdel, så et bind om det ene lår ikke rammer det andet."""
    ws = [max(w, key=w.get, default="") for w in weights_of(body)]
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    return BVHTree.FromPolygons(pts, [tuple(p.vertices) for p in body.data.polygons if sum(ws[v].startswith(prefixes) for v in p.vertices) >= 2])


def cut_level(bm, mw, point, normal):
    """Skærer fladerne over langs et plan, så en kant bliver lige."""
    inv = mw.inverted()
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], dist=1e-5, plane_co=inv @ Vector(point), plane_no=(mw.transposed().to_3x3() @ Vector(normal)).normalized())


def wrap(b, tree, a0, a1, turns, width, weights, region, rnd, out=0.008, reach=0.13, seg=14, phase=0.0, default=0.04):
    """Et bind, der snor sig om en kropsdel (tree, se limb_tree) fra a0 til a1."""
    axis = (a1 - a0).normalized()
    u, w = frame(axis)
    n = max(4, int(turns * seg))
    pts, r = [], default
    for i in range(n + 1):
        t = i / n
        a = phase + 2 * math.pi * turns * t
        d = u * math.cos(a) + w * math.sin(a)
        row = []
        for k in (-0.5, 0.0, 0.5):
            p = a0 + (a1 - a0) * t + axis * (width * k * (1 + 0.15 * math.sin(i * 1.7)))
            hit = tree.ray_cast(p + d * reach, -d, reach)
            r = reach - hit[3] if hit[0] else r
            row.append(p + d * (r + out + 0.0025 * math.sin(i * 2.1) + (0.003 if k == 0 else 0)))
        pts.append(row)
    v, f = grid(pts)
    start = rnd.random() * 0.4
    b.add(v, f, weights, [region_uv(region, (start + 0.07 * i) % 0.93, c / 2) for i in range(n + 1) for c in range(3)])
    return pts


def tube(path, r, sides, region, reps=6.0):
    rings = []
    for i, p in enumerate(path):
        u, q = frame(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        rings.append([p + (u * math.cos(2 * math.pi * k / sides) + q * math.sin(2 * math.pi * k / sides)) * (r[i] if isinstance(r, list) else r)
                      for k in range(sides + 1)])
    v, f = grid(rings)
    return v, f, [region_uv(region, k / sides, (i * reps / len(path)) % 1.0) for i in range(len(path)) for k in range(sides + 1)]


class Front:
    """Ansigtets flade set forfra."""

    def __init__(self, body):
        body.data.calc_loop_triangles()
        self.tree = BVHTree.FromPolygons([body.matrix_world @ v.co for v in body.data.vertices], [tuple(t.vertices) for t in body.data.loop_triangles])

    def at(self, x, z, out=0.0):
        hit = self.tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        return (hit[0] + Vector((0, -out, 0))) if hit[0] else Vector((x, -0.12, z))


def sockets(body, centers):
    """Øjenhullerne lukkes, glattes og trykkes ind, så der er tomme huler bag masken."""
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    bm = bmesh.new()
    bm.from_mesh(body.data)
    low = min(c.z for c in centers.values()) - 0.1
    edges = [e for e in bm.edges if e.is_boundary and all((mw @ v.co).z > low for v in e.verts)]
    made = bmesh.ops.holes_fill(bm, edges=edges, sides=200)["faces"]
    uv = bm.loops.layers.uv.active
    for f in made:
        for loop in f.loops:
            loop[uv].uv = next((l[uv].uv for l in loop.vert.link_loops if l.face not in made), loop[uv].uv)
    bmesh.ops.poke(bm, faces=made)
    bm.to_mesh(body.data)
    bm.free()
    near = lambda p: max(math.exp(-(((p.x - c.x) / 0.024) ** 2 + ((p.z - c.z) / 0.019) ** 2)) for c in centers.values()) * smooth01(0.0, -0.02, p.y - c_y)
    c_y = sum(c.y for c in centers.values()) / 2 + 0.03
    relax(body, near, 14)
    for v in body.data.vertices:
        p = mw @ v.co
        if p.z > low:
            v.co = inv @ (p + Vector((0, 0.022 * near(p) ** 1.5, 0)))
    body.data.update()


class Skull:
    """Hovedets omkreds som formel, så hjelm, krone, maske og hår kan lægges uden på i samme mål."""

    def __init__(self, body, centers):
        pts = [body.matrix_world @ v.co for v, w in zip(body.data.vertices, weights_of(body)) if w.get("Head", 0) > 0.9]
        eye = sum(c.z for c in centers.values()) / 2
        pts = [p for p in pts if p.z > eye - 0.03]
        y0, y1 = min(p.y for p in pts), max(p.y for p in pts)
        self.c = Vector((0, (y0 + y1) / 2, eye + 0.012))
        self.rx, self.ry, self.rz = 0.089, (y1 - y0) / 2 + 0.008, max(p.z for p in pts) - self.c.z + 0.014
        self.eye = eye

    def at(self, a, z, out=0.0):
        """Punktet i retningen a (0 fortil) i højden z, `out` meter uden på."""
        t = (z - self.c.z) / self.rz
        k = math.sqrt(max(1 - t * t, 0)) if t > 0 else 1 - 0.20 * min((self.c.z - z) / 0.12, 1.3) ** 2
        return Vector((math.sin(a) * (self.rx * k + out), self.c.y - math.cos(a) * (self.ry * k + out), z))

    def dome(self, b, region, out, z0, weights=HEAD, cols=24, rows=7):
        pts = []
        for r in range(rows):
            z = z0 + (self.c.z + self.rz + out - z0) * math.sin(math.pi / 2 * r / (rows - 1))
            t = max(0.0, (z - self.c.z) / (self.rz + out))
            k = math.sqrt(max(1 - t * t, 0))
            pts.append([Vector((math.sin(a) * (self.rx + out) * k, self.c.y - math.cos(a) * (self.ry + out) * k, z)) for a in (2 * math.pi * i / cols for i in range(cols + 1))])
        v, f = grid(pts)
        b.add(v, f, weights, grid_uvs(pts, region))

    def ring(self, b, z, out, small, region, weights=HEAD, tilt=0.0):
        path = [self.at(a, z + tilt * math.cos(a), out) for a in (2 * math.pi * i / 28 for i in range(29))]
        v, f, _ = tube(path, small, 6, region)
        b.add(v, f, weights, [region_uv(region, (i // 7) / 28, (i % 7) / 6) for i in range(len(v))])


def skirt(b, surf, top, bottom, margin, region, cols=36, wave=0.0, split=0.0):
    """Et skørt hele vejen rundt; den nederste kant er laset i teksturen."""
    pts = []
    for r in range(8):
        t = r / 7
        z = top + (bottom - top) * t
        hip = smooth01(top, 0.86, z)
        row = []
        for c in range(cols + 1):
            a = 2 * math.pi * c / cols
            wide = 1 / math.hypot(math.sin(a) / (0.185 + 0.05 * t), math.cos(a) / (0.135 + 0.07 * t))
            base = surf.radius(a, max(z, 0.97), 0.01) + margin
            rad = base * (1 - hip) + max(wide + margin, base * 0.9) * hip + wave * t * math.sin(a * 9)
            row.append(Vector((math.sin(a) * rad, 0.01 - math.cos(a) * rad, z)))
        pts.append(row)
    v, f = grid(pts)
    b.add(v, f, leg_weights(0.98, 0.1), grid_uvs(pts, region))


def sleeve(b, tree, p0, p1, bone, region, trim, out, flare=0.0, rows=5, sides=12, reach=0.14, rim=0.0055):
    """Skinne eller plade om en arm eller et ben, med kant i begge ender."""
    axis = (p1 - p0).normalized()
    u, w = frame(axis)
    pts, r = [], 0.045
    for i in range(rows):
        t = i / (rows - 1)
        c, ds = p0.lerp(p1, t), []
        for k in range(sides):
            a = 2 * math.pi * k / sides
            hit = tree.ray_cast(c + (u * math.cos(a) + w * math.sin(a)) * reach, -(u * math.cos(a) + w * math.sin(a)), reach)
            r = reach - hit[3] if hit[0] else r
            ds.append(r)
        m = sum(ds) / sides
        pts.append([c + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * (max(0.6 * ds[k % sides] + 0.4 * m, ds[k % sides]) + out + flare * (2 * t - 1) ** 2) for k in range(sides + 1)])
    v, f = grid(pts)
    b.add(v, f, {bone: 1.0}, grid_uvs(pts, region))
    for row in (pts[0], pts[-1]):
        v, f, _ = tube(row, rim, 5, trim)
        b.add(v, f, {bone: 1.0}, [region_uv(trim, (i // 6) / sides, (i % 6) / 5) for i in range(len(v))])


def sheet_cycles(prefix):
    """Fire sider og et nærbillede i Cycles (skyen har ikke et grafikkort til Eevee)."""
    sc = bpy.context.scene
    sc.render.engine, sc.cycles.device, sc.cycles.samples = "CYCLES", "CPU", 16
    sc.view_settings.view_transform = "Standard"
    sc.world = sc.world or bpy.data.worlds.new("World")
    sc.world.use_nodes = True
    bg = next(n for n in sc.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value, bg.inputs["Strength"].default_value = (0.10, 0.11, 0.13, 1), 1.0
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    suns = []
    for energy, color in ((3.4, (1, 0.9, 0.76)), (1.4, (0.6, 0.72, 1.0))):
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy, sun.data.color, sun.data.angle = energy, color, 0.1
        sc.collection.objects.link(sun)
        suns.append(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    sc.collection.objects.link(cam)
    sc.camera = cam
    for name, deg, zc, scale, size in (("a", 0, 0.95, 2.1, (440, 560)), ("b", 40, 0.95, 2.1, (440, 560)), ("c", 90, 0.95, 2.1, (440, 560)),
                                       ("d", 180, 0.95, 2.1, (440, 560)), ("h", 20, 1.55, 0.62, (560, 560))):
        a = math.radians(deg)
        cam.data.ortho_scale = scale
        sc.render.resolution_x, sc.render.resolution_y = size
        cam.location = (math.sin(a) * 4, -math.cos(a) * 4, zc)
        cam.rotation_euler = (math.radians(90), 0, a)
        suns[0].rotation_euler = (math.radians(50), 0, a - math.radians(35))
        suns[1].rotation_euler = (math.radians(65), 0, a + math.radians(140))
        sc.render.filepath = f"{prefix}_{_model[0]}_{name}.png"
        bpy.ops.render.render(write_still=True)

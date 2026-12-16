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
import sys

import bmesh
import bpy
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


def finish(budget="15.000"):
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
        render(RENDER)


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


def render(prefix):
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
    sheet(f"{prefix}_{_model[0]}_hoved", (0, 40, 90), 1.68, -0.08, 0.48, (700, 700))

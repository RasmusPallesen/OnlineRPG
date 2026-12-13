"""Grundmodellen til flyvende væsner: et lille skelet (flagermus) med vinger, bundet til grove klodser.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_bat_base.py
Skriver packages/client/art/monsters/bat_base.blend. bat.blend bygges ud fra den (build_bat.py).

Valgfrit efter "--":
    --render F     gem billeder (forfra, fra siden og ovenfra) med spændte og foldede vinger som F_bat_<pose>.png
    --no-save      gem ikke bat_base.blend

Skelettet har 39 knogler: root (på jorden), body (kroppen, ca. 1,2 m oppe), spine, neck, head, jaw, ear_l/r,
tail, leg_l/r og foot_l/r, og pr. vinge (_l = +X, _r = -X) shoulder, upperarm, forearm, hand, thumb og fire
fingre med to led (finger1_1_l ... finger4_2_l). Vingefang ca. 1,6 m, front mod -Y, tungen i modellen er kroppen.
Skelettet er lavet her (Edit Mode kun her); derefter røres det ikke.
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


MODEL = "bat_base"
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV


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


def outward(ob, center_of):
    """Vend fladerne, så normalen peger væk fra center_of(punkt)."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    flip = [f for f in bm.faces if f.normal.dot(f.calc_center_median() - center_of(f.calc_center_median())) < 0]
    bmesh.ops.reverse_faces(bm, faces=flip)
    bm.to_mesh(ob.data)
    bm.free()


def bind(ob):
    a = arm()
    ob.parent = a
    ob.matrix_parent_inverse = a.matrix_world.inverted()
    ob.modifiers.new("Armature", "ARMATURE").object = a


def rigid(ob, bone):
    """Stift til én knogle; navnet Del@knogle fortæller også bind_and_export.py det."""
    ob.name = ob.data.name = f"{ob.name}@{bone}"
    ob.vertex_groups.new(name=bone).add(list(range(len(ob.data.vertices))), 1.0, "REPLACE")
    bind(ob)


def bezier(p0, p1, p2, p3, t):
    s = 1 - t
    return p0 * s ** 3 + p1 * 3 * s * s * t + p2 * 3 * s * t * t + p3 * t ** 3


def frame(d):
    """To vinkelrette akser til retningen d."""
    d = d.normalized()
    a = Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))
    u = d.cross(a).normalized()
    return u, d.cross(u).normalized()


def tube(path, radii, sides=8, squash=1.0, tip=True):
    """Rør langs punkterne `path` med radierne `radii`; spids i enden. Giver (punkter, flader)."""
    verts, faces = [], []
    n = len(path)
    for i, (p, r) in enumerate(zip(path, radii)):
        d = (path[min(i + 1, n - 1)] - path[max(i - 1, 0)])
        u, w = frame(d)
        for k in range(sides):
            a = 2 * math.pi * k / sides
            verts.append(p + (u * math.cos(a) + w * math.sin(a) * squash) * r)
    for i in range(n - 1):
        for k in range(sides):
            a, b = i * sides + k, i * sides + (k + 1) % sides
            faces.append((a, b, b + sides, a + sides))
    base = len(verts)
    verts.append(path[0] - (path[1] - path[0]).normalized() * radii[0] * 0.3)
    faces += [(base, (k + 1) % sides, k) for k in range(sides)]
    last = (n - 1) * sides
    end = path[-1] + (path[-1] - path[-2]).normalized() * (radii[-1] * 2 if tip else 0.0)
    verts.append(end)
    faces += [(last + k, last + (k + 1) % sides, base + 1) for k in range(sides)]
    return verts, faces


def cone(base, direction, radius, length, sides=6, bend=None):
    """En klo eller tand: en kegle fra base i retningen direction, let krummet mod bend."""
    d = direction.normalized()
    u, w = frame(d)
    verts = [base + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * radius
             for k in range(sides)]
    mid = base + d * length * 0.55 + (bend or Vector()) * length * 0.12
    verts += [mid + (u * math.cos(2 * math.pi * k / sides) + w * math.sin(2 * math.pi * k / sides)) * radius * 0.55
              for k in range(sides)]
    verts.append(base + d * length + (bend or Vector()) * length * 0.35)
    faces = [(k, (k + 1) % sides, sides + (k + 1) % sides, sides + k) for k in range(sides)]
    faces += [(sides + k, sides + (k + 1) % sides, 2 * sides) for k in range(sides)]
    faces.append(tuple(range(sides - 1, -1, -1)))
    return verts, faces


class Builder:
    """Samler flere former i ét objekt."""

    def __init__(self):
        self.verts, self.faces, self.groups = [], [], []

    def add(self, verts, faces, group=None):
        base = len(self.verts)
        self.verts += verts
        self.faces += [tuple(base + i for i in f) for f in faces]
        self.groups += [group] * len(verts)

    def build(self, name, mat, smooth=True):
        ob = new_object(name, self.verts, self.faces, mat, smooth)
        return ob

# --- Skelettet -------------------------------------------------------------------

BODY_Z = 1.2   # kroppens højde over jorden (m) i grundstørrelsen


def V(x, y, z):
    return Vector((x, y, z))


# (navn, forælder, hoved, hale); _l er +X. Vingens fingre fanner bagud og udad fra håndleddet.
def skeleton_spec():
    bones = [
        ("root", None, V(0, 0, 0), V(0, 0, 0.2)),
        ("body", "root", V(0, 0.1, BODY_Z), V(0, 0.0, BODY_Z + 0.01)),
        ("spine", "body", V(0, 0.0, BODY_Z + 0.01), V(0, -0.08, BODY_Z + 0.03)),
        ("neck", "spine", V(0, -0.08, BODY_Z + 0.03), V(0, -0.12, BODY_Z + 0.05)),
        ("head", "neck", V(0, -0.12, BODY_Z + 0.05), V(0, -0.21, BODY_Z + 0.05)),
        ("jaw", "head", V(0, -0.15, BODY_Z + 0.02), V(0, -0.215, BODY_Z + 0.0)),
        ("tail", "body", V(0, 0.1, BODY_Z - 0.02), V(0, 0.24, BODY_Z - 0.06)),
    ]
    for sx, s in ((1, "l"), (-1, "r")):
        bones += [
            (f"ear_{s}", "head", V(sx * 0.035, -0.15, BODY_Z + 0.09), V(sx * 0.06, -0.14, BODY_Z + 0.2)),
            (f"leg_{s}", "body", V(sx * 0.04, 0.1, BODY_Z - 0.03), V(sx * 0.07, 0.16, BODY_Z - 0.1)),
            (f"foot_{s}", f"leg_{s}", V(sx * 0.07, 0.16, BODY_Z - 0.1), V(sx * 0.08, 0.2, BODY_Z - 0.16)),
            (f"shoulder_{s}", "spine", V(sx * 0.05, -0.05, BODY_Z + 0.04), V(sx * 0.11, -0.05, BODY_Z + 0.07)),
            (f"upperarm_{s}", f"shoulder_{s}", V(sx * 0.11, -0.05, BODY_Z + 0.07), V(sx * 0.27, -0.03, BODY_Z + 0.09)),
            (f"forearm_{s}", f"upperarm_{s}", V(sx * 0.27, -0.03, BODY_Z + 0.09), V(sx * 0.47, 0.0, BODY_Z + 0.09)),
            (f"hand_{s}", f"forearm_{s}", V(sx * 0.47, 0.0, BODY_Z + 0.09), V(sx * 0.52, 0.0, BODY_Z + 0.09)),
            (f"thumb_{s}", f"hand_{s}", V(sx * 0.46, -0.005, BODY_Z + 0.1), V(sx * 0.5, -0.07, BODY_Z + 0.12)),
        ]
        wrist = V(sx * 0.52, 0.0, BODY_Z + 0.09)
        # retning (x, y) pr. finger og længder af de to led
        for i, (dx, dy, l1, l2) in enumerate(((0.6, -0.3, 0.14, 0.12), (0.85, 0.12, 0.19, 0.16),
                                              (0.62, 0.5, 0.19, 0.15), (0.35, 0.75, 0.15, 0.11)), start=1):
            d = V(sx * dx, dy, -0.02).normalized()
            a = wrist + d * l1
            b = a + d * l2
            bones += [
                (f"finger{i}_1_{s}", f"hand_{s}", wrist, a),
                (f"finger{i}_2_{s}", f"finger{i}_1_{s}", a, b),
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
    bpy.ops.object.mode_set(mode="OBJECT")
    return ob


# --- Grove dele (klodser) ----------------------------------------------------------

def ellipsoid(name, center, radii, mat, bone, seg=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2 + 1, radius=1.0)
    for v in bm.verts:
        v.co = Vector((v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2])) + center
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    rigid(ob, bone)
    return ob


def rod(name, a, b, r, mat, bone, sides=6):
    d = (b - a)
    v, f = tube([a + d * (i / 2) for i in range(3)], [r, r * 0.85, r * 0.7], sides=sides, tip=False)
    ob = new_object(name, v, f, mat)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    rigid(ob, bone)
    return ob


def bone_pts(name):
    return bone_world(name)


def wing_membrane(sx, s, mat):
    """Flyvehuden: nogle få flader mellem arm, fingre og krop. Hvert hjørne vægtes 1,0 til den knogle, det sidder på."""
    pts = {}

    def P(key, pos, bone):
        pts[key] = (pos, bone)
    P("SH", bone_world(f"shoulder_{s}")[0], f"shoulder_{s}")
    P("EL", bone_world(f"forearm_{s}")[0], f"forearm_{s}")
    P("WR", bone_world(f"hand_{s}")[0], f"hand_{s}")
    for i in range(1, 5):
        P(f"F{i}J", bone_world(f"finger{i}_1_{s}")[1], f"finger{i}_2_{s}")
        P(f"F{i}T", bone_world(f"finger{i}_2_{s}")[1], f"finger{i}_2_{s}")
    P("FT", bone_world(f"foot_{s}")[1], f"foot_{s}")
    P("HIP", bone_world(f"leg_{s}")[0], f"leg_{s}")
    P("BS", V(sx * 0.07, 0.0, BODY_Z + 0.02), "body")
    keys = list(pts)
    idx = {k: i for i, k in enumerate(keys)}
    faces = [("SH", "EL", "BS"), ("EL", "WR", "BS"), ("WR", "F4J", "BS"), ("F4J", "HIP", "BS"), ("F4J", "F4T", "FT", "HIP")]
    for a, b in ((1, 2), (2, 3), (3, 4)):
        faces.append(("WR", f"F{a}J", f"F{b}J"))
        faces.append((f"F{a}J", f"F{a}T", f"F{b}T", f"F{b}J"))
    faces.append(("WR", "EL", "F1J"))
    verts = [pts[k][0] for k in keys]
    ob = new_object(f"Vinge_{s}", verts, [tuple(idx[k] for k in f) for f in faces], mat, smooth=False)
    # Alle flader op mod +Z.
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    bmesh.ops.reverse_faces(bm, faces=[f for f in bm.faces if f.normal.z < 0])
    bm.to_mesh(ob.data)
    bm.free()
    for k in keys:
        pos, bone = pts[k]
        g = ob.vertex_groups.get(bone) or ob.vertex_groups.new(name=bone)
        g.add([idx[k]], 1.0, "REPLACE")
    bind(ob)
    return ob


def rough_parts():
    fur = flat_material("Flagermus_Pels", (0.12, 0.1, 0.09), rough=0.95)
    skin = flat_material("Flagermus_Hud", (0.22, 0.16, 0.15), rough=0.7)
    eye = flat_material("Flagermus_Oejne", (1.0, 0.1, 0.05), glow=4.0)
    ellipsoid("Krop@body", V(0, 0.04, BODY_Z), (0.075, 0.13, 0.07), fur, "body")
    ellipsoid("Bryst@spine", V(0, -0.04, BODY_Z + 0.03), (0.07, 0.07, 0.065), fur, "spine")
    ellipsoid("Hoved@head", V(0, -0.17, BODY_Z + 0.05), (0.06, 0.07, 0.055), fur, "head")
    ellipsoid("Snude@head", V(0, -0.225, BODY_Z + 0.04), (0.03, 0.03, 0.025), skin, "head", seg=8)
    ellipsoid("Kaeve@jaw", V(0, -0.2, BODY_Z + 0.01), (0.03, 0.045, 0.012), skin, "jaw", seg=8)
    for sx, s in ((1, "l"), (-1, "r")):
        v, f = cone(V(sx * 0.04, -0.15, BODY_Z + 0.1), V(sx * 0.2, 0.0, 1.0), 0.04, 0.12, sides=4)
        ob = new_object(f"Oere@ear_{s}", v, f, fur, smooth=False)
        rigid(ob, f"ear_{s}")
        for i in range(1, 5):
            a, b = bone_world(f"finger{i}_1_{s}")[0], bone_world(f"finger{i}_2_{s}")[1]
            rod(f"Finger{i}@finger{i}_1_{s}", a, bone_world(f"finger{i}_1_{s}")[1], 0.006, skin, f"finger{i}_1_{s}")
            rod(f"Finger{i}b@finger{i}_2_{s}", bone_world(f"finger{i}_2_{s}")[0], b, 0.005, skin, f"finger{i}_2_{s}")
        for bn, r in ((f"upperarm_{s}", 0.014), (f"forearm_{s}", 0.011), (f"thumb_{s}", 0.007)):
            h, t = bone_world(bn)
            rod(f"{bn}@{bn}", h, t, r, skin, bn)
        h, t = bone_world(f"leg_{s}")
        rod(f"Laar@leg_{s}", h, t, 0.014, fur, f"leg_{s}")
        h, t = bone_world(f"foot_{s}")
        rod(f"Fod@foot_{s}", h, t, 0.01, skin, f"foot_{s}")
        wing_membrane(sx, s, skin)
    v, f = tube([V(0, 0.1, BODY_Z - 0.02), V(0, 0.17, BODY_Z - 0.04), V(0, 0.24, BODY_Z - 0.06)], [0.025, 0.02, 0.012], sides=6)
    ob = new_object("Hale@tail", v, f, fur)
    rigid(ob, "tail")
    # Øjnene (røde, selvlysende)
    for sx in (-1, 1):
        ellipsoid(f"Oeje{'l' if sx > 0 else 'r'}@head", V(sx * 0.03, -0.215, BODY_Z + 0.07), (0.008, 0.006, 0.008), eye, "head", seg=6)


# --- Poser og billeder ----------------------------------------------------------------

def rot_about(a, bone, deg, axis="Z"):
    pb = a.pose.bones[bone]
    head = pb.matrix.to_translation()
    pb.matrix = Matrix.Translation(head) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()


def pose_folded():
    """Vingerne foldet ind langs kroppen (til billederne; gemmes ikke)."""
    a = arm()
    for sx, s in ((1, "l"), (-1, "r")):
        k = sx
        rot_about(a, f"upperarm_{s}", 62 * k)
        rot_about(a, f"forearm_{s}", -150 * k)
        rot_about(a, f"hand_{s}", 5 * k)
        for i in range(1, 5):
            rot_about(a, f"finger{i}_1_{s}", -25 * k)
            rot_about(a, f"finger{i}_2_{s}", -20 * k)
        rot_about(a, f"shoulder_{s}", 10 * k)


def render(prefix, poses):
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x, scene.render.resolution_y = 640, 640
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
    cam.data.ortho_scale = 2.1
    scene.collection.objects.link(cam)
    scene.camera = cam
    import numpy as np
    sheets = []
    for pose in poses:
        if pose == "foldet":
            pose_folded()
        row = []
        for side, loc, rot in (("front", (0, -4, 1.15), (math.radians(90), 0, 0)), ("side", (4, 0, 1.15), (math.radians(90), 0, math.pi / 2)),
                               ("top", (0, 0, 6), (0, 0, 0))):
            cam.location, cam.rotation_euler = loc, rot
            scene.render.filepath = f"{prefix}_{pose}_{side}.png"
            bpy.ops.render.render(write_still=True)
            img = bpy.data.images.load(scene.render.filepath)
            a = np.empty(img.size[0] * img.size[1] * 4, np.float32)
            img.pixels.foreach_get(a)
            row.append(a.reshape(img.size[1], img.size[0], 4))
        sheets.append(np.concatenate(row, axis=1))
    sheet = np.concatenate(sheets[::-1], axis=0)
    out = bpy.data.images.new("ark", sheet.shape[1], sheet.shape[0], alpha=True)
    out.pixels.foreach_set(sheet.ravel())
    out.filepath_raw = f"{prefix}_bat.png"
    out.file_format = "PNG"
    out.save()
    log(f"billede: {out.filepath_raw}")


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build_armature()
    rough_parts()
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(arm().data.bones)} knogler, {len(parts)} dele, ca. {tris} trekanter")
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if RENDER:
        render(RENDER, ("spaendt", "foldet"))


main()

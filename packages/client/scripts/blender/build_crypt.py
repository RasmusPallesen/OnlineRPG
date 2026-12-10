"""Bygger krypten i Blender ud fra layoutet i spillet.

Layoutet (mure, søjler, sarkofager, gulvhøjder) står i
packages/shared/src/world/crypt.ts og er det, kollisionen bruger. Skriv det
som JSON først, og kør så scriptet fra repoets rod:

    pnpm --filter @onlinerpg/client crypt-layout
    blender -b -P packages/client/scripts/blender/build_crypt.py

Valgfrit efter "--":
    --fase 1      grov form: gulvet og kasserne som klodser, farvet efter hvad
                  de forestiller (`part`)
    --render F    gem skærmbilleder (F_plan.png, F_fugl.png, ...)
    --no-save     gem ikke art/crypt/crypt.blend

Koordinater: spillets (x, y, z) med y op og z mod nord bliver Blenders
(x, -z, y), som glTF-eksporten vender tilbage.
"""

import json
import math
import os
import sys

import bpy
from mathutils import Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


FASE = int(arg("--fase", "1"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


ART = os.path.join(repo_dir(), "packages", "client", "art", "crypt")
LAYOUT = json.load(open(os.path.join(ART, "crypt_layout.json"), encoding="utf-8"))


def log(msg):
    print(f"[krypt] {msg}", flush=True)


def to_blender(x, y, z):
    return Vector((x, -z, y))


# Farver til den grove form, efter hvad blokken forestiller.
PART_COLORS = {
    "wall": (0.42, 0.40, 0.37),
    "lintel": (0.30, 0.28, 0.26),
    "niche": (0.46, 0.40, 0.33),
    "bones": (0.78, 0.72, 0.58),
    "bone_pile": (0.85, 0.80, 0.66),
    "pillar": (0.55, 0.53, 0.50),
    "standing_stone": (0.36, 0.44, 0.34),
    "altar_stone": (0.30, 0.34, 0.30),
    "sarcophagus": (0.62, 0.58, 0.50),
    "sarcophagus_great": (0.70, 0.62, 0.40),
    "bier": (0.70, 0.62, 0.40),
    "altar": (0.45, 0.12, 0.10),
    "dais": (0.38, 0.36, 0.34),
    "step": (0.38, 0.36, 0.34),
    "parapet": (0.34, 0.32, 0.30),
    "bars": (0.35, 0.22, 0.14),
    "floor": (0.13, 0.12, 0.11),
    "torch": (1.0, 0.45, 0.10),
}


def material(name):
    mat = bpy.data.materials.get("K_" + name)
    if mat:
        return mat
    mat = bpy.data.materials.new("K_" + name)
    color = PART_COLORS.get(name, (0.5, 0.5, 0.5))
    mat.diffuse_color = (*color, 1.0)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    if name == "torch":
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 4.0
    return mat


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def collection(name):
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    return col


def build_floor():
    """Gulvet efter højdefeltet (samme gitter som kollisionen)."""
    n, size = LAYOUT["segments"], LAYOUT["size"]
    cell, half = size / n, size / 2
    hs = LAYOUT["heights"]
    verts = [to_blender(-half + ix * cell, hs[iz * (n + 1) + ix], -half + iz * cell) for iz in range(n + 1) for ix in range(n + 1)]
    faces = []
    for iz in range(n):
        for ix in range(n):
            a = iz * (n + 1) + ix
            faces.append((a, a + 1, a + n + 2, a + n + 1))
    me = bpy.data.meshes.new("Gulv")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(material("floor"))
    ob = bpy.data.objects.new("Gulv", me)
    collection("Gulv").objects.link(ob)
    return ob


def build_blocks():
    """Hver kasse fra layoutet som en klods (fase 1)."""
    col = collection("Klodser")
    count = 0
    for i, p in enumerate(LAYOUT["props"]):
        if p["kind"] != "block":
            continue
        part = p.get("part", "wall")
        sx, sy, sz = p["sx"], p["sy"], p["sz"]
        # Mure, der mødes i hjørner, overlapper; lidt forskel i højden undgår dobbelte flader.
        if sx > sz:
            sy += 0.03
        me = bpy.data.meshes.new(f"{part}_{i}")
        hx, hz = sx / 2, sz / 2
        corners = [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]
        verts = [Vector((cx, -cz, y)) for y in (0, sy) for cx, cz in corners]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        me.from_pydata([tuple(v) for v in verts], [], faces)
        me.materials.append(material(part))
        ob = bpy.data.objects.new(f"{part}_{i}", me)
        ob.location = to_blender(p["x"], p["y"], p["z"])
        ob.rotation_euler = (0, 0, p["rotY"])
        col.objects.link(ob)
        count += 1
    log(f"{count} klodser")


def build_torches():
    col = collection("Fakler")
    for i, p in enumerate(LAYOUT["props"]):
        if p["kind"] != "torch":
            continue
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.25, depth=1.6, location=to_blender(p["x"], p["y"] + 0.8, p["z"]))
        ob = bpy.context.active_object
        ob.name = f"Fakkel_{i}"
        ob.data.materials.append(material("torch"))
        for c in ob.users_collection:
            c.objects.unlink(ob)
        col.objects.link(ob)


def render(prefix):
    """Skærmbilleder med Cycles (kører også uden grafikkort)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    world = sc.world or bpy.data.worlds.new("Verden")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.05, 0.06, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 2.2
    sun.data.angle = math.radians(20)
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
    sc.collection.objects.link(sun)
    cam_data = bpy.data.cameras.new("Kamera")
    cam = bpy.data.objects.new("Kamera", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    def look(loc, target):
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()

    # Plan set ovenfra (nord opad).
    sc.render.resolution_x, sc.render.resolution_y = 1400, 1400
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 136
    cam.location = Vector((0, 0, 80))
    # Nord (spillets +z, Blenders -Y) opad i billedet.
    cam.rotation_euler = (0, 0, math.pi)
    sc.render.filepath = prefix + "_plan.png"
    bpy.ops.render.render(write_still=True)

    # Fugleperspektiv fra sydøst og sydvest.
    cam_data.type = "PERSP"
    cam_data.lens = 30
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
    for name, loc, target in [
        ("fugl", Vector((70, 95, 75)), Vector((0, 0, -4))),
        ("kulen", Vector((60, 25, 18)), Vector((36, -4, -6))),
        ("sydvest", Vector((-70, 85, 60)), Vector((-20, 10, -3))),
    ]:
        look(loc, target)
        sc.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)


def main():
    clear_scene()
    build_floor()
    build_blocks()
    build_torches()
    if RENDER:
        render(RENDER)
    if SAVE:
        out = os.path.join(ART, "crypt.blend")
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")


main()

"""Bygger de to grundlæggende mennesker (human_male og human_female) over
grundfilens A-positur. De er udgangspunktet for alle menneskelige monstre og
fremtidige afarter (andre klæder, farver, hår).

Kør fra repoets rod, én gang pr. model:
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_humans.py -- --model human_male
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_humans.py -- --model human_female

Valgfrit efter "--":
    --source F    glb med figuren (standard: public/models/realistic/male_peasant.glb
                  eller female_peasant.glb, Quaternius CC0). Kan Blender ikke læse
                  meshopt, så pak den ud først (gltf-transform copy).
    --fase 1      kun den samlede figur (ingen ekstra dele eller farver)
    --preview F   eksportér også en ubundet forhåndsvisning til F (.glb)
    --no-save     gem ikke art/monsters/<model>.blend

Fremgangsmåde: Quaternius-figurens dele (krop, tøj, hoved, øjne, øjenbryn, hår)
hentes ind med deres eget skelet i T-positur. Det skelet stilles knogle for
knogle i grundfilens A-positur, delene "bages" i den stilling og flyttes over på
grundfilens skelet med deres egne vægte. Grundfilens skelet røres ikke.
Kvinden får dermed mandens led (et par centimeter bredere og højere).
Bind og eksportér derefter med bind_and_export.py som de andre monstre.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


MODEL = arg("--model", "human_male")
if MODEL not in ("human_male", "human_female"):
    raise SystemExit(f"ukendt model: {MODEL}")
MALE = MODEL == "human_male"
FASE = int(arg("--fase", "2"))
PREVIEW = arg("--preview")
SAVE = "--no-save" not in ARGV
PREFIX = "HM_" if MALE else "HF_"


def repo_dir():
    d = os.path.dirname(os.path.abspath(bpy.data.filepath or __file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


SOURCE = arg("--source") or os.path.join(
    repo_dir(), "packages", "client", "public", "models", "realistic", ("male" if MALE else "female") + "_peasant.glb")

ARM = bpy.data.objects["Armature"]


def log(msg):
    print(f"[{MODEL}] {msg}", flush=True)


def import_figure():
    """Henter figuren ind og returnerer (skelet, dele)."""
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
    """Stiller det hentede skelet, så hver knogle ligger som grundfilens knogle i hvile (A-positur)."""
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
    """Bager delene i den nye stilling og flytter dem over på grundfilens skelet."""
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
    return out


def main():
    for o in [o for o in bpy.data.objects if o.name.startswith(PREFIX)]:
        bpy.data.objects.remove(o, do_unlink=True)
    for name in ("SuperHero_Male", "Eyes", "Eyebrows"):
        o = bpy.data.objects.get(name)
        if o:
            o.hide_set(True)
            o.hide_render = True

    src_arm, parts = import_figure()
    log(f"hentet {len(parts)} dele fra {os.path.basename(SOURCE)}")
    pose_like_base(src_arm)
    parts = bake_and_move(src_arm, parts)
    ARM.data.pose_position = "POSE"
    bpy.context.view_layer.update()

    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts)} dele, ca. {tris} trekanter, materialer: {sorted({m.name for o in parts for m in o.data.materials})}")

    if PREVIEW:
        bpy.ops.object.select_all(action="DESELECT")
        for o in parts:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=PREVIEW, export_format="GLB", use_selection=True,
                                  export_skins=False, export_animations=False)
        log(f"forhåndsvisning: {PREVIEW}")
    if SAVE:
        out = os.path.join(os.path.dirname(bpy.data.filepath), MODEL + ".blend")
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")


main()

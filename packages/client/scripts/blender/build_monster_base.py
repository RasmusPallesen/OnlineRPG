"""
Bygger monster_base.blend: grundlaget som alle realistiske monstre modelleres på.

Indhold: Quaternius' Superhero-krop (CC0) med det skelet, som de realistiske
figurers animationer er lavet til (Unreal-mannequin, 65 knogler), men med
armene sænket til A-positur, der er gemt som skelettets hvilestilling. Ingen
knogler omdøbes, tilføjes eller fjernes, og knoglernes længder og lokale akser
bevares, så animationerne kan afspilles på alt, der bygges på grundlaget.

Kør fra kommandolinjen (fra repoets rod):

    blender -b -P packages/client/scripts/blender/build_monster_base.py -- <Superhero_Male_FullBody.gltf> [ud-mappe]

eller i Blender: åbn filen i Text Editor, ret KILDE herunder og tryk Run Script.

Kilden findes i Quaternius' "Universal Base Characters" (gratis, CC0) under
Base Characters/Godot - UE/Superhero_Male_FullBody.gltf.

Ud-mappen (standard: packages/client/art/monsters) får:
  monster_base.blend     grundfilen at modellere monstre i
  monster_base_test.glb  samme figur eksporteret, til tjek af animationerne med
                         pnpm --filter @onlinerpg/client check-monster-rig <glb>

Grundfilens bindingsstilling ligger committet i art/monsters/monster_base_bind.json,
som check-monster-rig sammenligner monstre med. Ændres dette script (fx
armvinklen), skal den skrives igen:
    pnpm --filter @onlinerpg/client check-monster-rig --save-base <monster_base_test.glb>

Sådan bygges et monster:
  1. Åbn monster_base.blend og gem den under monstrets navn i art/monsters/.
  2. Modellér knogler, tøj og rustning over kroppen (som skabelon eller
     erstatning). Rør ikke skelettet i Edit Mode: ingen ny roll, ingen nye eller
     omdøbte knogler, ingen "Apply" af skelettets drejning eller skala.
  3. Bind nye dele til skelettet i grundfilens A-positur (Ctrl+P, With
     Automatic Weights, eller stift: hver knogledel 100 % til én knogle).
  4. Eksportér som glTF Binary (.glb) uden animationer, og kør check-monster-rig.
"""
import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

# Bruges når scriptet køres inde fra Blender uden argumenter.
KILDE = ""
UD = ""

# Overarmenes vinkel under vandret i A-posituren.
ARM_GRADER = 45.0


def args():
    rest = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    src = rest[0] if rest else KILDE
    if not src:
        raise SystemExit("Angiv stien til Superhero_Male_FullBody.gltf (efter --, eller i KILDE øverst i scriptet)")
    here = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else os.getcwd()
    out = rest[1] if len(rest) > 1 else (UD or os.path.normpath(os.path.join(here, "..", "..", "art", "monsters")))
    return os.path.abspath(src), os.path.abspath(out)


def lower_arm(arm, side):
    """Drejer overarmen om skulderleddet, så den peger ARM_GRADER under vandret."""
    pb = arm.pose.bones[f"upperarm_{side}"]
    child = arm.pose.bones[f"lowerarm_{side}"]
    head = pb.head.copy()
    d = (child.head - head).normalized()
    flat = Vector((d.x, d.y, 0)).normalized()
    a = math.radians(ARM_GRADER)
    target = (flat * math.cos(a) - Vector((0, 0, 1)) * math.sin(a)).normalized()
    rot = d.rotation_difference(target).to_matrix().to_4x4()
    pb.matrix = Matrix.Translation(head) @ rot @ Matrix.Translation(-head) @ pb.matrix
    bpy.context.view_layer.update()


def main():
    src, out = args()
    os.makedirs(out, exist_ok=True)
    # Tøm scenen (virker både fra kommandolinjen og inde i Blender).
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o)
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    # Standard-heuristikken ("BLENDER") bevarer knoglernes lokale akser ved
    # eksport; "FORTUNE" flytter knoglerne og må ikke bruges.
    bpy.ops.import_scene.gltf(filepath=src, bone_heuristic="BLENDER")

    # Importen medtager en løs hjælpekugle uden skelet; den skal ikke med.
    for o in list(bpy.data.objects):
        if o.type == "MESH" and not any(m.type == "ARMATURE" for m in o.modifiers):
            bpy.data.objects.remove(o)

    arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    for side in ("l", "r"):
        lower_arm(arm, side)
    bpy.ops.object.mode_set(mode="OBJECT")

    # Bag posituren ind i kroppen: anvend en kopi af skelet-modifieren, så
    # kroppen står i A-positur, og gem derefter posituren som hvilestilling.
    for m in meshes:
        bpy.ops.object.select_all(action="DESELECT")
        m.select_set(True)
        bpy.context.view_layer.objects.active = m
        mod = next(md for md in m.modifiers if md.type == "ARMATURE")
        bpy.ops.object.modifier_copy(modifier=mod.name)
        bpy.ops.object.modifier_apply(modifier=mod.name)

    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    bpy.ops.pose.armature_apply(selected=False)
    bpy.ops.object.mode_set(mode="OBJECT")

    arm.name = "Armature"
    arm.data.display_type = "STICK"
    arm.show_in_front = True

    blend = os.path.join(out, "monster_base.blend")
    glb = os.path.join(out, "monster_base_test.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend)
    bpy.ops.export_scene.gltf(filepath=glb, export_format="GLB", export_animations=False, export_skins=True)
    print(f"\nGemt: {blend}\nTestfil: {glb}")


main()

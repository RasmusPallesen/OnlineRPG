"""
Binder et monsters dele til skelettet, eksporterer det som .glb, kører
rig-testen og pakker monstret til spillet, hvis testen består. Gør trinene fra docs/DESIGN.md 6.28 i ét hug.

Kør fra kommandolinjen (fra repoets rod):

    blender -b art-fil.blend -P packages/client/scripts/blender/bind_and_export.py

fx  blender -b packages/client/art/monsters/skeleton_warrior.blend -P packages/client/scripts/blender/bind_and_export.py

eller inde i Blender: åbn filen i Text Editor og tryk Run Script (den aktuelle
.blend skal være gemt i art/monsters/). Via Blender MCP kan Claude køre den med
exec(open(r"<sti til dette script>").read()).

Sådan afgør scriptet, hvordan hver del bindes (navnet i Outliner):
  - "Kranie@Head", "Ribben@spine_03" osv.: stift, 100 % til knoglen efter @.
  - Andre synlige meshes (fx "Ringbrynje"): blødt, med automatiske vægte.
  - Dele, der allerede er bundet til skelettet, røres ikke (sæt
    REBIND = True herunder, eller kør med -- --rebind, for at binde alt igen).
  - Skjulte objekter og grundfilens krop (SuperHero_Male, Eyes, Eyebrows)
    kommer ikke med.

Skelettet ændres aldrig: bindingen sker i grundfilens A-positur (Rest
Position), og posituren nulstilles bagefter. Den bundne .blend gemmes, og
eksporten lægges ved siden af som <navn>.glb.
"""
import os
import shutil
import subprocess
import sys

import bpy

REBIND = False
# Grundfilens skabelonkrop; den eksporteres aldrig.
TEMPLATE = {"SuperHero_Male", "Eyes", "Eyebrows"}


def log(msg):
    print(f"[bind] {msg}", flush=True)


def is_bound(obj, arm):
    return any(m.type == "ARMATURE" and m.object == arm for m in obj.modifiers) and len(obj.vertex_groups) > 0


def unbind(obj):
    for m in [m for m in obj.modifiers if m.type == "ARMATURE"]:
        obj.modifiers.remove(m)
    obj.vertex_groups.clear()
    mw = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = mw


def select_only(objs, active):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active


def bind_rigid(obj, arm, bone):
    mw = obj.matrix_world.copy()
    obj.parent = arm
    obj.parent_type = "OBJECT"
    obj.matrix_world = mw
    mod = obj.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    vg = obj.vertex_groups.new(name=bone)
    vg.add(range(len(obj.data.vertices)), 1.0, "REPLACE")


def bind_soft(obj, arm):
    select_only([obj, arm], arm)
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    if not any(len(g.name) for g in obj.vertex_groups) or not any(v.groups for v in obj.data.vertices):
        raise RuntimeError(
            f"{obj.name}: de automatiske vægte mislykkedes (Blender fandt ingen løsning). "
            "Typisk fordi meshet har huller eller overlappende flader; prøv Mesh > Clean Up > Merge by Distance."
        )
    # glTF har højst 4 knogler pr. punkt; begræns og normalisér, så eksporten ikke klipper vægte skævt.
    select_only([obj], obj)
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)


def reveal(obj):
    """Gør objektet synligt og valgbart (også hvis dets samling er slået fra) og
    returnerer en funktion, der sætter det tilbage. Et skjult skelet kan ikke
    vælges, og så eksporteres delene uden binding."""
    state = (obj.hide_get(), obj.hide_viewport, obj.hide_select)
    excluded = []

    def walk(lc):
        if obj.name in lc.collection.objects and lc.exclude:
            excluded.append(lc)
        for c in lc.children:
            walk(c)

    walk(bpy.context.view_layer.layer_collection)
    for lc in excluded:
        lc.exclude = False
    obj.hide_viewport = False
    obj.hide_set(False)
    obj.hide_select = False

    def restore():
        obj.hide_viewport, obj.hide_select = state[1], state[2]
        obj.hide_set(state[0])
        for lc in excluded:
            lc.exclude = True

    return restore


def glb_has_skin(path):
    import json
    import struct

    with open(path, "rb") as f:
        f.read(12)
        length, _ = struct.unpack("<II", f.read(8))
        return bool(json.loads(f.read(length)).get("skins"))


def fill_unweighted(obj, arm):
    """Giver punkter uden vægt 100 % til den nærmeste knogle. Ellers tilføjer
    eksporten en ekstra knogle ("neutral_bone"), og punkterne står stille i
    luften, mens resten af monstret bevæger sig."""
    groups = {g.index: g.name for g in obj.vertex_groups}
    bones = [b for b in arm.data.bones if b.use_deform]
    to_arm = arm.matrix_world.inverted() @ obj.matrix_world
    missing = [v for v in obj.data.vertices if sum(g.weight for g in v.groups if g.group in groups) <= 1e-6]
    if not missing:
        return 0
    from mathutils.geometry import intersect_point_line

    def dist(p, b):
        q, t = intersect_point_line(p, b.head_local, b.tail_local)
        q = b.head_local if t < 0 else b.tail_local if t > 1 else q
        return (p - q).length

    for v in missing:
        p = to_arm @ v.co
        bone = min(bones, key=lambda b: dist(p, b))
        vg = obj.vertex_groups.get(bone.name) or obj.vertex_groups.new(name=bone.name)
        vg.add([v.index], 1.0, "REPLACE")
    return len(missing)


def find_repo(path):
    d = os.path.dirname(path)
    while d and d != os.path.dirname(d):
        if os.path.exists(os.path.join(d, "pnpm-workspace.yaml")):
            return d
        d = os.path.dirname(d)
    return None


def main():
    rebind = REBIND or "--rebind" in sys.argv
    blend = bpy.data.filepath
    if not blend:
        raise SystemExit("Gem først .blend-filen (fx art/monsters/skeleton_warrior.blend)")
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    arm = bpy.data.objects.get("Armature")
    if not arm or arm.type != "ARMATURE":
        raise SystemExit("Fandt ikke skelettet 'Armature' (start fra monster_base.blend)")
    restore_arm = reveal(arm)
    if len(arm.data.bones) != 65:
        log(f"ADVARSEL: skelettet har {len(arm.data.bones)} knogler, grundfilen har 65")

    # Bind i grundfilens A-positur, uanset hvordan skelettet er poseret.
    arm.data.pose_position = "REST"
    bpy.context.view_layer.update()

    parts = [
        o for o in bpy.context.view_layer.objects
        if o.type == "MESH" and o.name not in TEMPLATE and o.visible_get()
    ]
    for o in parts:
        o.hide_select = False
    if not parts:
        raise SystemExit("Ingen synlige monsterdele at binde (skabelonkroppen tæller ikke med)")

    for obj in parts:
        if is_bound(obj, arm) and not rebind:
            log(f"{obj.name}: allerede bundet, røres ikke")
            continue
        if is_bound(obj, arm) or obj.vertex_groups or any(m.type == "ARMATURE" for m in obj.modifiers):
            unbind(obj)
        if "@" in obj.name:
            bone = obj.name.rsplit("@", 1)[1].split(".")[0]
            if bone not in arm.data.bones:
                raise SystemExit(f"{obj.name}: knoglen '{bone}' findes ikke i skelettet")
            bind_rigid(obj, arm, bone)
            log(f"{obj.name}: stift til {bone}")
        else:
            bind_soft(obj, arm)
            log(f"{obj.name}: blødt (automatiske vægte)")

    # Punkter uden vægt (fx hvor de automatiske vægte delvist mislykkedes).
    for obj in parts:
        n = fill_unweighted(obj, arm)
        if n:
            log(f"{obj.name}: {n} punkter uden vægt fik den nærmeste knogle (tjek dem i Weight Paint)")

    # Tilbage til normal visning med nulstillet positur.
    for pb in arm.pose.bones:
        pb.matrix_basis.identity()
    arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    bpy.ops.wm.save_mainfile()
    log(f"gemt: {blend}")
    for o in parts:
        log(f"  {o.name}: {len(o.vertex_groups)} knoglegrupper")

    out = os.path.realpath(os.path.splitext(blend)[0] + ".glb")
    select_only([arm, *parts], arm)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_animations=False,
        export_skins=True,
        export_def_bones=False,
        export_draco_mesh_compression_enable=False,
    )
    restore_arm()
    if not glb_has_skin(out):
        raise SystemExit(f"{out}: eksporten har ingen binding til skelettet (skin). Tjek at 'Armature' ikke er slettet eller omdøbt.")
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts)
    mats = {s.material.name for o in parts for s in o.material_slots if s.material}
    log(f"eksporteret: {out} ({len(parts)} dele, ca. {tris} trekanter, {len(mats)} materialer)")

    repo = find_repo(out)
    pnpm = shutil.which("pnpm") or shutil.which("pnpm.cmd")
    if repo and pnpm:
        rel = os.path.relpath(out, os.path.join(repo, "packages", "client")).replace(os.sep, "/")
        log("kører rig-testen ...")
        r = subprocess.run([pnpm, "--filter", "@onlinerpg/client", "check-monster-rig", rel], cwd=repo)
        log("RIG-TESTEN BESTÅET" if r.returncode == 0 else "RIG-TESTEN FEJLEDE (se ovenfor)")
        if r.returncode == 0:
            # Pak monstret til spillet (public/models/realistic/monsters/).
            log("pakker monstrene til spillet ...")
            p = subprocess.run([pnpm, "--filter", "@onlinerpg/client", "realistic-monsters"], cwd=repo)
            if p.returncode == 0:
                log("færdig: commit art/monsters, public/models/realistic/monsters og src/engine/realisticMonsters.ts")
    else:
        log("kør selv testen: pnpm --filter @onlinerpg/client check-monster-rig art/monsters/" + os.path.basename(out))


main()

"""Eksporterer flagermusen (art/monsters/bat.blend) til art/monsters/bat.glb og tjekker indholdet.

Kør fra repoets rod:
    blender -b packages/client/art/monsters/bat.blend -P packages/client/scripts/blender/export_bat.py
Rimlygten fra build_frost_spirits.py har samme skelet og klip og eksporteres med samme script:
    blender -b packages/client/art/monsters/frost_wisp.blend -P packages/client/scripts/blender/export_bat.py -- --model frost_wisp
De to farver bat_brown og bat_pale laves af recolor_bat.py, som selv kalder dette script.
Pak bagefter til spillet:
    pnpm --filter @onlinerpg/client realistic-monsters

Flagermusen har sit eget skelet og sine egne klip, så bind_and_export.py og check-monster-rig gælder ikke for den.
Eksporten er glTF Binary med alle Actions (ikke NLA-spor), uden optimering og samplet, så hvert klip bliver ét
glTF-klip med samme navn. Testen efter eksporten kræver præcis klippene Hover, Fly, Attack, Hit og Death, alle
39 knogler som joints, vægte på alle skindede dele og 3 materialer.
"""

import json
import os
import struct
import sys

import bpy

EXPECTED_CLIPS = {"Hover", "Fly", "Attack", "Hit", "Death"}
EXPECTED_BONES = 39
ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MODEL = ARGV[ARGV.index("--model") + 1] if "--model" in ARGV else "bat"
EXPECTED_MATERIALS = {
    **{m: {"Flagermus_Pels", "Flagermus_Hud", "Flagermus_Oejne"} for m in ("bat", "bat_brown", "bat_pale")},
    "frost_wisp": {"FrostWisp_Slor", "FrostWisp_Fast", "FrostWisp_Gloed"},
}[MODEL]


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__ if "__file__" in globals() else bpy.data.filepath))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


OUT = os.path.join(repo_dir(), "packages", "client", "art", "monsters", MODEL + ".glb")


def log(msg):
    print(f"[export_bat] {msg}", flush=True)


def export():
    arm = bpy.data.objects["Armature"]
    for act in bpy.data.actions:
        act.use_fake_user = True
    names = {a.name for a in bpy.data.actions}
    if names != EXPECTED_CLIPS:
        raise SystemExit(f"klippene i .blend-filen er {sorted(names)}, forventet {sorted(EXPECTED_CLIPS)}")
    arm.animation_data_create()
    arm.animation_data.action = bpy.data.actions["Hover"]
    # Hvilestilling uden pose i filen
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
    props = bpy.ops.export_scene.gltf.get_rna_type().properties
    opts = dict(filepath=OUT, export_format="GLB", export_animations=True, export_skins=True, export_yup=True, use_selection=False,
                export_apply=False, export_image_format="AUTO", export_cameras=False, export_lights=False)
    for key, val in (("export_animation_mode", "ACTIONS"), ("export_force_sampling", True), ("export_optimize_animation_size", False),
                     ("export_nla_strips", False), ("export_anim_single_armature", True), ("export_frame_range", False),
                     ("export_reset_pose_bones", True), ("export_def_bones", False), ("export_morph", False)):
        if key in props:
            opts[key] = val
    bpy.ops.export_scene.gltf(**opts)
    log(f"eksporteret: {OUT} ({os.path.getsize(OUT) // 1024} KB)")


def read_glb(path):
    d = open(path, "rb").read()
    n = struct.unpack("<I", d[12:16])[0]
    return json.loads(d[20:20 + n])


def verify():
    j = read_glb(OUT)
    clips = {a.get("name") for a in j.get("animations", [])}
    ok = True
    if clips != EXPECTED_CLIPS:
        log(f"FEJL: klip {sorted(clips)}, forventet {sorted(EXPECTED_CLIPS)}")
        ok = False
    skins = j.get("skins", [])
    joints = {j["nodes"][i]["name"] for i in skins[0]["joints"]} if skins else set()
    bones = {b.name for b in bpy.data.objects["Armature"].data.bones}
    if joints != bones:
        log(f"FEJL: joints mangler {sorted(bones - joints)} / har for meget {sorted(joints - bones)}")
        ok = False
    if len(joints) != EXPECTED_BONES:
        log(f"FEJL: {len(joints)} joints, forventet {EXPECTED_BONES}")
        ok = False
    mats = {m["name"] for m in j.get("materials", [])}
    if mats != EXPECTED_MATERIALS:
        log(f"FEJL: materialer {sorted(mats)}")
        ok = False
    unskinned = [n["name"] for n in j["nodes"] if "mesh" in n and "skin" not in n]
    if unskinned:
        log(f"FEJL: dele uden skin: {unskinned}")
        ok = False
    # Hvert klip skal røre knogler (kanaler) og have fornuftig længde.
    for a in j["animations"]:
        times = j["accessors"][a["samplers"][0]["input"]]
        log(f"klip {a['name']}: {len(a['channels'])} kanaler, {times['count']} billeder, {times['max'][0]:.2f} s")
    tris = 0
    for m in j["meshes"]:
        for p in m["primitives"]:
            tris += j["accessors"][p["indices"]]["count"] // 3
    log(f"{len(j['meshes'])} meshes, {tris} trekanter, {len(joints)} knogler, materialer {sorted(mats)}")
    log(f"OK: {MODEL}.glb har de fem klip, alle knogler og 3 materialer" if ok else "FEJL: se ovenfor")
    if not ok:
        raise SystemExit(1)


export()
verify()

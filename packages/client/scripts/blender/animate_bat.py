"""Laver flagermusens fem klip (Hover, Fly, Attack, Hit, Death) som Actions på skelettet.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/animate_bat.py
Åbner art/monsters/bat_base.blend (eller --src F), tilføjer klippene og gemmer art/monsters/bat.blend (eller --out F).

Valgfrit efter "--":
    --src F        .blend-fil med skelettet (standard bat_base.blend)
    --out F        .blend-fil at gemme i (standard bat.blend)
    --render P     gem billeder af tre billeder i hvert klip (forfra og fra siden) som P_<klip>.png
    --no-save      gem ikke

Alle klip ligger i 24 billeder i sekundet og har fake user (så de ikke fjernes ved gem og eksport).
Vingeslaget: nedslag med strakte fingre (huden spændt), opslag med bøjede fingre og foldet hud, og lidt
forsinkelse ud mod fingerspidserne (underarm og hånd følger efter overarmen). Klippene flytter ikke figuren
frem (klienten gør det): kun body løfter og sænker sig, og Attack styrter fremad og kommer tilbage.
Hvert klip bygges ved at stille skelettet i verdensrummet (drejninger om punkter) og læse de lokale
drejninger tilbage fra knoglerne, så akserne i Blender ikke betyder noget her.
"""

import math
import os
import sys

import bpy
from mathutils import Matrix, Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__ if "__file__" in globals() else bpy.data.filepath))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


MONSTERS = os.path.join(repo_dir(), "packages", "client", "art", "monsters")
SRC = arg("--src", os.path.join(MONSTERS, "bat_base.blend"))
OUT = arg("--out", os.path.join(MONSTERS, "bat.blend"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV
FPS = 24
BODY_Z = 1.2


def log(msg):
    print(f"[animate_bat] {msg}", flush=True)


def arm():
    return bpy.data.objects["Armature"]


def rot_about(bone, deg, axis, pivot=None):
    """Drejer knoglen (og dermed dens børn) om en verdensakse gennem pivot (standard knoglens hoved)."""
    pb = arm().pose.bones[bone]
    p = pivot if pivot is not None else pb.matrix.to_translation()
    pb.matrix = Matrix.Translation(p) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-p) @ pb.matrix
    bpy.context.view_layer.update()


def move(bone, delta):
    pb = arm().pose.bones[bone]
    pb.matrix = Matrix.Translation(delta) @ pb.matrix
    bpy.context.view_layer.update()


def reset():
    for pb in arm().pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = (1, 0, 0, 0)
        pb.location = (0, 0, 0)
        pb.scale = (1, 1, 1)
    bpy.context.view_layer.update()


def smooth(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


def beat(phase):
    """Vingeslagets fase 0-1: (op/ned i grader -1..1 hvor +1 er øverst, finger-bøjning 0..1)."""
    phase %= 1.0
    if phase < 0.42:                      # nedslag: hurtigt, fingrene strakte
        t = phase / 0.42
        up = math.cos(math.pi * t)
        curl = 0.0
    else:                                 # opslag: langsommere, fingrene bøjes
        t = (phase - 0.42) / 0.58
        up = -math.cos(math.pi * t)
        curl = math.sin(math.pi * min(1.0, t * 1.1)) ** 1.5
    return up, curl


def default_state():
    return dict(dz=0.0, dy=0.0, pitch=0.0, roll=0.0, head_yaw=0.0, head_pitch=0.0, jaw=0.0, legs=0.0, tuck=0.0, tail=0.0,
                phase=None, amp=0.0, fold=0.0, spread=1.0, ear=0.0, sweep=0.0)


def apply_state(st):
    """Stiller hele skelettet efter tilstanden st (alle drejninger i verdensrummet)."""
    reset()
    a = arm()
    c = Vector((0, 0.04, BODY_Z + st["dz"]))
    move("body", Vector((0, st["dy"], st["dz"])))
    c = Vector((0, 0.04 + st["dy"], BODY_Z + st["dz"]))
    rot_about("body", st["pitch"], "X", c)
    rot_about("body", st["roll"], "Y", c)
    rot_about("neck", st["head_pitch"] * 0.4, "X")
    rot_about("head", st["head_pitch"] * 0.6, "X")
    rot_about("head", st["head_yaw"], "Z")
    rot_about("jaw", st["jaw"], "X")
    rot_about("tail", st["tail"], "Z")
    for sx, s in ((1, "l"), (-1, "r")):
        rot_about(f"ear_{s}", st["ear"] * sx, "Y")
        rot_about(f"leg_{s}", st["legs"], "X")
        rot_about(f"foot_{s}", st["tuck"], "X")
        # Vingerne: fold (0 = udbredt, 1 = lagt langs kroppen) blandes med slaget.
        f = st["fold"]
        up, curl = (0.0, 0.0)
        up1 = up2 = 0.0
        if st["phase"] is not None:
            up, curl = beat(st["phase"])
            up1, c1 = beat(st["phase"] - 0.1)       # underarmen følger lidt efter
            up2, c2 = beat(st["phase"] - 0.2)       # og hånden og fingrene endnu lidt efter
            curl = max(curl, c2)
        amp = st["amp"]
        rot_about(f"shoulder_{s}", -sx * amp * 0.35 * up + sx * 10 * f, "Y")
        rot_about(f"upperarm_{s}", -sx * amp * 0.65 * up, "Y")
        rot_about(f"upperarm_{s}", sx * 62 * f, "Z")
        rot_about(f"forearm_{s}", -sx * amp * 0.5 * (up1 - up * 0.3) + sx * st["sweep"], "Y")
        rot_about(f"forearm_{s}", -sx * 150 * f, "Z")
        rot_about(f"hand_{s}", -sx * amp * 0.5 * up2 + sx * 5 * f, "Y")
        for i in range(1, 5):
            rot_about(f"finger{i}_1_{s}", sx * (35 * curl) * (-1), "Z")
            rot_about(f"finger{i}_1_{s}", sx * 25 * curl + sx * 25 * f * -1, "Y")
            rot_about(f"finger{i}_2_{s}", sx * 30 * curl - sx * 20 * f, "Y")
            rot_about(f"finger{i}_2_{s}", -sx * 25 * curl, "Z")
    bpy.context.view_layer.update()


def key_all(frame):
    for pb in arm().pose.bones:
        pb.keyframe_insert("rotation_quaternion", frame=frame)
        if pb.name in ("root", "body"):
            pb.keyframe_insert("location", frame=frame)


def make_clip(name, frames, fn, loop):
    """fn(t) -> tilstand for t = 0..1 over klippet. Billede 1..frames (og 'frames' = billede 1 hvis loop)."""
    a = arm()
    a.animation_data_create()
    old = bpy.data.actions.get(name)
    if old:
        bpy.data.actions.remove(old)
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    a.animation_data.action = act
    n = frames
    for i in range(n + 1 if loop else n):
        t = i / n if loop else i / (n - 1)
        apply_state(fn(t))
        key_all(1 + i)
    act.frame_range = (1, n + 1 if loop else n)
    for fc in getattr(act, "fcurves", []):
        for kp in fc.keyframe_points:
            kp.interpolation = "BEZIER"
    log(f"klip {name}: {n + (1 if loop else 0)} billeder ({n / FPS:.2f} s{', løkke' if loop else ''})")
    return act


def clip_hover(t):
    s = default_state()
    s.update(phase=2 * t, amp=36, dz=0.035 * math.sin(2 * math.pi * 2 * t - 1.0),
             pitch=3 * math.sin(2 * math.pi * 2 * t), head_yaw=14 * math.sin(2 * math.pi * t), head_pitch=4 * math.sin(2 * math.pi * 2 * t),
             legs=18, tuck=20, tail=6 * math.sin(2 * math.pi * t), ear=4 * math.sin(2 * math.pi * 3 * t))
    return s


def clip_fly(t):
    s = default_state()
    s.update(phase=3 * t, amp=52, dz=0.055 * math.sin(2 * math.pi * 3 * t - 1.0), pitch=14, head_pitch=-6,
             legs=-25, tuck=-35, tail=2 * math.sin(2 * math.pi * 3 * t), sweep=-6)
    return s


def clip_attack(t):
    s = default_state()
    # 0-0.25 optakt (vinger op, krop bagud), 0.25-0.55 styrt og bid, 0.55-1 tilbage
    wind = smooth(t / 0.25) * (1 - smooth((t - 0.25) / 0.1))
    dive = smooth((t - 0.2) / 0.25) * (1 - smooth((t - 0.55) / 0.4))
    bite = smooth((t - 0.38) / 0.06) * (1 - smooth((t - 0.5) / 0.05))
    s.update(dy=-0.3 * dive + 0.05 * wind, dz=0.04 * wind - 0.1 * dive, pitch=-18 * wind + 52 * dive, jaw=48 * smooth((t - 0.3) / 0.1) * (1 - smooth((t - 0.5) / 0.05)) + 8 * bite,
             legs=-60 * dive, tuck=-30 * dive, head_pitch=-14 * dive,
             phase=1.5 * t * 2, amp=60 * (1 - 0.5 * dive), sweep=8 * wind)
    return s


def clip_hit(t):
    s = default_state()
    k = math.sin(math.pi * t) ** 0.8
    s.update(pitch=-34 * k, dy=0.07 * k, dz=0.04 * k, head_pitch=-18 * k, jaw=14 * k, fold=0.85 * k, legs=-20 * k, tuck=-20 * k)
    return s


def clip_death(t):
    s = default_state()
    fold = smooth(t / 0.3)
    fall = smooth((t - 0.2) / 0.55)
    bounce = 0.05 * math.sin(math.pi * smooth((t - 0.72) / 0.12)) * (1 if t > 0.72 else 0)
    s.update(fold=fold, dz=-1.05 * fall + bounce, pitch=-10 * fall + 4 * smooth((t - 0.7) / 0.1), roll=22 * smooth((t - 0.5) / 0.4),
             head_pitch=-22 * smooth((t - 0.6) / 0.25), jaw=18 * smooth((t - 0.6) / 0.2), legs=-30 * fall, tuck=-30 * fall, dy=-0.06 * fall,
             tail=12 * fall, ear=-10 * fall)
    return s


CLIPS = (
    ("Hover", 26, clip_hover, True),
    ("Fly", 18, clip_fly, True),
    ("Attack", 19, clip_attack, False),
    ("Hit", 10, clip_hit, False),
    ("Death", 29, clip_death, False),
)


def render_clips(prefix):
    import numpy as np
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.resolution_x, scene.render.resolution_y = 480, 480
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
    cam.data.ortho_scale = 2.0
    scene.collection.objects.link(cam)
    scene.camera = cam
    a = arm()
    picks = {"Hover": (0.0, 0.22, 0.45), "Fly": (0.0, 0.17, 0.4), "Attack": (0.2, 0.42, 0.7), "Hit": (0.0, 0.5, 0.9), "Death": (0.15, 0.55, 1.0)}
    for name, n, fn, loop in CLIPS:
        act = bpy.data.actions[name]
        a.animation_data.action = act
        rows = []
        for view, loc, rot in (("front", (0, -4, 0.9), (math.radians(90), 0, 0)), ("side", (4, 0, 0.9), (math.radians(90), 0, math.pi / 2))):
            cam.location, cam.rotation_euler = loc, rot
            row = []
            for t in picks[name]:
                frame = 1 + round(t * (n if loop else n - 1))
                scene.frame_set(frame)
                scene.render.filepath = f"{prefix}_{name}_tmp.png"
                bpy.ops.render.render(write_still=True)
                img = bpy.data.images.load(scene.render.filepath, check_existing=False)
                arr = np.empty(img.size[0] * img.size[1] * 4, np.float32)
                img.pixels.foreach_get(arr)
                row.append(arr.reshape(img.size[1], img.size[0], 4))
                bpy.data.images.remove(img)
            rows.append(np.concatenate(row, axis=1))
        sheet = np.concatenate(rows[::-1], axis=0)
        out = bpy.data.images.new("ark", sheet.shape[1], sheet.shape[0], alpha=True)
        out.pixels.foreach_set(sheet.ravel())
        out.filepath_raw = f"{prefix}_{name}.png"
        out.file_format = "PNG"
        out.save()
        path = out.filepath_raw
        bpy.data.images.remove(out)
        log(f"billede: {path}")
    try:
        os.remove(f"{prefix}_{CLIPS[-1][0]}_tmp.png")
    except OSError:
        pass


def main():
    bpy.ops.wm.open_mainfile(filepath=SRC)
    for name, n, fn, loop in CLIPS:
        make_clip(name, n, fn, loop)
    reset()
    arm().animation_data.action = bpy.data.actions["Hover"]
    if SAVE:
        bpy.ops.wm.save_as_mainfile(filepath=OUT)
        log(f"gemt: {OUT}")
    if RENDER:
        render_clips(RENDER)


main()

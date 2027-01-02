"""Bygger kæmpekrabberne på Ravneskovens strand (6.201): ryg, otte ben, to ulige klosakse og øjne på stilke, med egne klip.

Kør fra repoets rod, og pak bagefter med pnpm --filter @onlinerpg/client realistic-monsters:
    blender -b -P packages/client/scripts/blender/build_crab.py -- --model crab --export
    --model crab (rustrød) | crab_stone (gråblå, groet til med rurer)
    --render F viser figuren, --klipbilleder F de seks klip, --no-save gemmer ikke .blend.

Klippene hedder det samme som de firbenedes (quadrupedRig.ts). Krabben går sidelæns: i Walk og Run er kroppen drejet,
så siden vender fremad; i kamp vender den kløerne mod fjenden. Fronten er mod -Y, og ryggen er 1,3 m bred.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
import build_bear as bear  # noqa: E402
from wild_kit import *  # noqa: E402,F403
import monster_kit as kit  # noqa: E402

MODEL = arg("--model", "crab")
if MODEL not in ("crab", "crab_stone"):
    raise SystemExit(f"ukendt model: {MODEL}")
STONE = MODEL == "crab_stone"
bear.MODEL = MODEL
kit._model[0] = MODEL
TAU = 2 * math.pi

BODY = Vector((0, 0.04, 0.46))
# Benene forfra og bagud: rod, knæ og fod på venstre side (+x).
LEGS = [(Vector((0.47, -0.20, 0.42)), Vector((0.86, -0.46, 0.70)), Vector((1.13, -0.64, 0.0))),
        (Vector((0.52, -0.04, 0.42)), Vector((0.98, -0.12, 0.76)), Vector((1.30, -0.18, 0.0))),
        (Vector((0.51, 0.12, 0.42)), Vector((0.96, 0.24, 0.73)), Vector((1.25, 0.32, 0.0))),
        (Vector((0.44, 0.27, 0.42)), Vector((0.80, 0.55, 0.64)), Vector((1.01, 0.77, 0.0)))]
# Klosaksens led: skulder, albue, håndled, spids. Den højre er den store.
CLAW = (Vector((0.38, -0.33, 0.42)), Vector((0.74, -0.58, 0.52)), Vector((0.62, -0.78, 0.53)), Vector((0.36, -1.14, 0.49)))
BIG = {"l": 1.15, "r": 1.62}
EYE = (Vector((0.115, -0.385, 0.56)), Vector((0.135, -0.455, 0.70)))


def side(v, sx):
    return Vector((sx * v.x, v.y, v.z))


def claw_points(s):
    sx = 1 if s == "l" else -1
    a, b, c, d = (side(v, sx) for v in CLAW)
    return a, b, c, c + (d - c) * BIG[s]


def skeleton_spec():
    bones = [("root", None, Vector((0, 0, 0)), Vector((0, 0, 0.2))), ("hips", "root", BODY, BODY + Vector((0, -0.3, 0)))]
    for s, sx in (("l", 1), ("r", -1)):
        for i, (a, b, c) in enumerate(LEGS):
            bones += [(f"leg{i}_{s}", "hips", side(a, sx), side(b, sx)), (f"shin{i}_{s}", f"leg{i}_{s}", side(b, sx), side(c, sx))]
        a, b, c, d = claw_points(s)
        bones += [(f"arm_{s}", "hips", a, b), (f"elbow_{s}", f"arm_{s}", b, c), (f"claw_{s}", f"elbow_{s}", c, d)]
        hinge, tip = pincer(s)
        bones += [(f"pincer_{s}", f"claw_{s}", hinge, tip), (f"eye_{s}", "hips", side(EYE[0], sx), side(EYE[1], sx))]
    return bones


def claw_frame(s):
    """(håndled, frem, ud til siden af saksen, op, længde)."""
    _, _, c, d = claw_points(s)
    u = (d - c).normalized()
    up = Vector((0, 0, 1))
    w = u.cross(up).normalized() * (1 if s == "r" else -1)          # mod midten: her sidder den bevægelige finger
    return c, u, w, w.cross(u) * (1 if s == "r" else -1), (d - c).length


def pincer(s):
    c, u, w, _, n = claw_frame(s)
    return c + u * n * 0.46 + w * n * 0.13, c + u * n * 1.02 + w * n * 0.10


# --- Kroppen ------------------------------------------------------------------------------------------------

def flat_noise(p, freq, octaves, off):
    return noise3(p.reshape(-1, 3).astype(np.float32), freq, octaves, off).reshape(p.shape[:-1])


def shell(p):
    """Rygskjoldet: bredest foran midten, hvælvet, med takker langs forkanten og en flad bug."""
    q = mirror(p) - np.array(BODY, np.float32)
    wide = 1 + 0.20 * np.clip(-q[..., 1] / 0.4, -1, 1)
    r = np.stack([q[..., 0] / wide, q[..., 1], q[..., 2]], -1)
    d = ellipsoid(r, (0, 0, 0.015), (0.585, 0.440, 0.205))
    d = np.maximum(d, -(q[..., 2] + 0.115))
    a = np.arctan2(q[..., 0] / 0.64, -q[..., 1] / 0.44)
    rim = smoothstep(0.11, 0.02, np.abs(q[..., 2] - 0.0)) * smoothstep(2.0, 1.6, a) * smoothstep(0.30, 0.42, a)
    d = d - 0.040 * rim * np.maximum(0, np.sin(a * 17)) ** 1.5
    # Felter og knopper på ryggen.
    groove = np.exp(-((q[..., 0] - 0.20 - 0.10 * np.cos(q[..., 1] * 9)) / 0.018) ** 2) + np.exp(-((q[..., 1] - 0.03 - 0.25 * q[..., 0]) / 0.018) ** 2) * (q[..., 0] < 0.24)
    top = smoothstep(0.03, 0.10, q[..., 2])
    d = d + 0.012 * groove * top
    return d - 0.020 * smoothstep(0.58, 0.75, flat_noise(p, 13.0 if not STONE else 17.0, 2, 3.0)) * top * (1.6 if STONE else 1)


def legs(p):
    out = []
    q = mirror(p)
    for a, b, c in LEGS:
        m = b.lerp(c, 0.45)
        out += [tcap(q, a, b, 0.062, 0.050), tcap(q, b, m, 0.050, 0.036), tcap(q, m, c, 0.033, 0.008)]
        # Leddene er snøret ind.
    d = out[0]
    for e in out[1:]:
        d = np.minimum(d, e)
    return d + 0.005 * (flat_noise(p, 16.0, 2, 41.0) - 0.5)


def claws(p):
    out = []
    for s in "lr":
        k = BIG[s]
        a, b, c, d = claw_points(s)
        o, u, w, v, n = claw_frame(s)
        r = p - np.array(o, np.float32)
        x, y, z = (r @ np.array(t, np.float32) for t in (u, w, v))
        palm = ellipsoid(np.stack([x, y, z], -1), (0.27 * n, 0.0, 0.0), (0.32 * n, 0.255 * n, 0.185 * n))
        base, mid, tip = (o + u * n * 0.44 - w * n * 0.085, o + u * n * 0.76 - w * n * 0.125, o + u * n * 1.04 + w * n * 0.01)
        finger = blend(tcap(p, base, mid, 0.085 * n, 0.060 * n), tcap(p, mid, tip, 0.060 * n, 0.012 * n), 0.02)
        teeth = 0.008 * np.maximum(0, np.sin(x / n * 62)) * (x > 0.5 * n)
        out += [tcap(p, a, b, 0.070, 0.078 * k ** 0.5), tcap(p, b, c, 0.082 * k ** 0.5, 0.060 * k), blend(palm, finger, 0.03) - teeth]
    d = out[0]
    for e in out[1:]:
        d = np.minimum(d, e)
    return d - 0.016 * smoothstep(0.60, 0.75, flat_noise(p, 19.0, 2, 12.0))


def figure():
    fig = Figure()
    fig.solid("ryg", {"skal": shell}, (-0.80, -0.55, 0.28), (0.80, 0.58, 0.78), 0.011, 3600, "hips")
    fig.solid("ben", {"ben": legs}, (-1.40, -0.75, -0.01), (1.40, 0.88, 0.84), 0.011, 4600)
    fig.solid("sakse", {"saks": claws}, (-1.05, -1.62, 0.20), (1.05, -0.20, 0.82), 0.012, 3500)
    for s, sx in (("l", 1), ("r", -1)):
        h, t = pincer(s)
        o, u, w, v, n = claw_frame(s)
        m = h.lerp(t, 0.52) + w * n * 0.055
        lo = np.minimum(np.minimum(np.array(h), np.array(t)), np.array(m)) - 0.12
        hi = np.maximum(np.maximum(np.array(h), np.array(t)), np.array(m)) + 0.12
        fig.solid("finger", {"finger": lambda p, h=h, m=m, t=t, n=n: blend(tcap(p, h, m, 0.070 * n, 0.055 * n), tcap(p, m, t, 0.055 * n, 0.011 * n), 0.02)}, lo, hi, 0.009, 420, f"pincer_{s}")
        a, b = (side(e, sx) for e in EYE)
        fig.solid("stilk", {"stilk": lambda p, a=a, b=b: tcap(p, a, b, 0.026, 0.019)}, np.minimum(a, b) - 0.05, np.maximum(a, b) + 0.05, 0.008, 160, f"eye_{s}")
        fig.ball("øje", tuple(b + Vector((0, -0.004, 0.012))), 0.033, f"eye_{s}", 12, 8)
        # Kæbedelene foran munden.
        for k in range(3):
            fig.solid("mund", {"mund": lambda p, k=k, sx=sx: tcap(p, (sx * (0.045 + 0.05 * k), -0.375 + 0.018 * k, 0.455), (sx * (0.030 + 0.045 * k), -0.415 + 0.018 * k, 0.345), 0.026, 0.014)},
                      (min(0, sx * 0.20) - 0.03, -0.47, 0.30), (max(0, sx * 0.20) + 0.03, -0.32, 0.50), 0.010, 130, "hips")
    bones = {}
    for s, sx in (("l", 1), ("r", -1)):
        for i, (a, b, c) in enumerate(LEGS):
            bones[f"leg{i}_{s}"] = [(tuple(side(a, sx)), tuple(side(b, sx)), 0.055, sx)]
            bones[f"shin{i}_{s}"] = [(tuple(side(b, sx)), tuple(side(c, sx)), 0.045, sx)]
        a, b, c, d = claw_points(s)
        k = BIG[s]
        bones |= {f"arm_{s}": [(tuple(a), tuple(b), 0.07, sx)], f"elbow_{s}": [(tuple(b), tuple(c), 0.07 * k, sx)], f"claw_{s}": [(tuple(c + (d - c) * 0.12), tuple(d), 0.09 * k, sx)]}
    return fig, bones


SHELL, SHADE, BELLY = (((0.235, 0.270, 0.285), (0.070, 0.085, 0.095), (0.46, 0.45, 0.40)) if STONE else ((0.500, 0.185, 0.060), (0.170, 0.052, 0.028), (0.62, 0.47, 0.32)))


def brush(p, n, lab):
    wide, fine = noise3(p, 5.0, 3, 9.0), noise3(p, 38.0, 3, 17.0)
    c = mix(np.broadcast_to(np.array(SHADE, np.float32), p.shape), np.array(SHELL, np.float32), smoothstep(0.30, 0.66, 0.55 * wide + 0.45 * fine))
    under = smoothstep(-0.15, -0.65, n[:, 2])
    c = mix(c, np.array(BELLY, np.float32) * (0.7 + 0.5 * fine)[:, None], under * 0.85)
    # Mørke spidser på ben og sakse.
    tip = np.zeros(len(p), np.float32)
    leg = lab == "ben"
    tip[leg] = smoothstep(0.24, 0.06, p[leg, 2])
    for s in "lr":
        o, u, w, _, size = claw_frame(s)
        sel = ((lab == "saks") | (lab == "finger")) & ((p[:, 0] > 0) == (s == "l"))
        tip[sel] = smoothstep(0.62, 0.84, ((p[sel] - np.array(o, np.float32)) @ np.array(u, np.float32)) / size)
    c = mix(c, (0.035, 0.028, 0.026), tip * 0.9)
    # Alger og rurer på ryggen.
    top = smoothstep(0.2, 0.7, n[:, 2]) * (lab == "skal")
    alge = smoothstep(0.50, 0.66, noise3(p, 7.0, 3, 61.0)) * top
    c = mix(c, np.array((0.085, 0.115, 0.045), np.float32) * (0.6 + 0.9 * fine)[:, None], alge * 0.8)
    height = 2.2 * fine + 2.5 * smoothstep(0.55, 0.8, noise3(p, 75.0, 1, 5.0))
    cell = noise3(p, 30.0, 1, 88.0)
    barn = smoothstep(0.70 if not STONE else 0.63, 0.78, cell) * smoothstep(0.45, 0.60, noise3(p, 4.0, 2, 71.0)) * np.maximum(top, 0.5 * (lab == "saks") * (1 - tip))
    c = mix(c, (0.58, 0.55, 0.47), barn)
    height += 6 * barn
    eye = lab == "øje"
    c[eye] = (0.012, 0.010, 0.010)
    height[eye] = 0
    mouth = lab == "mund"
    c[mouth] = np.array(BELLY, np.float32) * (0.35 + 0.4 * fine[mouth])[:, None]
    return c, height


# --- Bevægelserne ---------------------------------------------------------------------------------------------

def rest(name):
    b = arm().data.bones[name]
    return b.head_local.copy(), b.tail_local.copy(), b.matrix_local.to_3x3()


def aim_bone(name, head, tail):
    h, t, m = rest(name)
    turn = (t - h).rotation_difference(tail - head).to_matrix()
    arm().pose.bones[name].matrix = Matrix.Translation(head) @ (turn @ m).to_4x4()
    bpy.context.view_layer.update()


def state(**values):
    s = dict(dx=0.0, dy=0.0, dz=0.0, yaw=0.0, pitch=0.0, roll=0.0, feet={}, curl=0.0, eyes=0.0,
             lift_l=0.0, lift_r=0.0, out_l=0.0, out_r=0.0, open_l=0.0, open_r=0.0, reach_l=0.0, reach_r=0.0)
    s.update(values)
    return s


def apply_state(st):
    """Kroppen flyttes frit, og fødderne bliver, hvor de skal stå (to led pr. ben, knæet opad)."""
    bear.reset_pose()
    yaw = Matrix.Rotation(math.radians(st["yaw"]), 4, "Z")
    body = (yaw @ Matrix.Translation(Vector((st["dx"], st["dy"], st["dz"]))) @ Matrix.Translation(BODY) @ Matrix.Rotation(math.radians(st["pitch"]), 4, "X")
            @ Matrix.Rotation(math.radians(st["roll"]), 4, "Y") @ Matrix.Translation(-BODY))
    pb = arm().pose.bones["hips"]
    pb.matrix = body @ pb.bone.matrix_local
    bpy.context.view_layer.update()
    up = (body.to_3x3() @ Vector((0, 0, 1))).normalized()
    for s, sx in (("l", 1), ("r", -1)):
        for i, (a, b, c) in enumerate(LEGS):
            a, b, c = side(a, sx), side(b, sx), side(c, sx)
            root = body @ a
            foot = yaw @ (c + st["feet"].get((i, s), Vector()))
            if st["curl"]:
                foot = foot.lerp(body @ Vector((sx * 0.42, 0.10 * i - 0.15, 0.02)), st["curl"])
            one, two = (b - a).length, (c - b).length
            d = foot - root
            n = min(max(d.length, abs(one - two) + 0.02), one + two - 0.004)
            u = d.normalized()
            along = (one * one - two * two + n * n) / (2 * n)
            high = math.sqrt(max(0.0, one * one - along * along))
            out = (body.to_3x3() @ Vector((sx * 0.5, 0, 0)) + up)
            pole = (out - u * out.dot(u)).normalized()
            knee = root + u * along + pole * high
            aim_bone(f"leg{i}_{s}", root, knee)
            aim_bone(f"shin{i}_{s}", knee, root + u * n)
        turn = body.to_3x3()
        x, z = turn @ Vector((1, 0, 0)), turn @ Vector((0, 0, 1))
        rot = bear.rot_about
        rot(f"arm_{s}", -st[f"lift_{s}"], x)
        rot(f"arm_{s}", sx * st[f"out_{s}"], z)
        rot(f"elbow_{s}", sx * st[f"reach_{s}"], z)
        rot(f"claw_{s}", -sx * st[f"reach_{s}"] * 0.8, z)
        pin = arm().pose.bones[f"pincer_{s}"]
        flat = (pin.matrix @ pin.bone.matrix_local.inverted()).to_3x3() @ claw_frame(s)[3]
        rot(f"pincer_{s}", (1 if s == "l" else -1) * st[f"open_{s}"] * OPEN, flat)
        rot(f"eye_{s}", st["eyes"], x)


OPEN = 1.0


def scuttle(amp, lift, stance, dip):
    def clip(t):
        feet = {}
        for s, k in (("l", 0), ("r", 1)):
            for i in range(4):
                p = (t + 0.5 * ((i + k) % 2) + 0.06 * i) % 1.0
                if p < stance:
                    feet[i, s] = Vector((amp * (1 - 2 * p / stance), 0, 0))
                else:
                    q = (p - stance) / (1 - stance)
                    feet[i, s] = Vector((amp * (2 * bear.smooth(q) - 1), 0, lift * math.sin(math.pi * q)))
        # Siden vender fremad: kroppens +x peger i gangretningen.
        return state(yaw=-78, feet=feet, dz=-0.02 + dip * math.sin(2 * TAU * t), roll=2 * math.sin(2 * TAU * t + 1), lift_l=8, lift_r=8 + 4 * math.sin(TAU * t), open_l=8, open_r=10)
    return clip


def idle(t):
    w = TAU * t
    snap = max(0.0, 1 - abs(t - 0.62) / 0.05) + max(0.0, 1 - abs(t - 0.76) / 0.05)
    return state(dz=0.014 * math.sin(w), lift_l=6 + 5 * math.sin(w), lift_r=5 + 5 * math.sin(w + 1.2), open_l=7 + 7 * math.sin(2 * w), open_r=14 - 12 * snap, eyes=6 * math.sin(w + 2))


def attack(t):
    """Rejser sig, løfter den store saks og hugger den ned foran sig."""
    up = bear.smooth
    back, hit = up(t / 0.34) * (1 - up((t - 0.40) / 0.10)), up((t - 0.40) / 0.10) * (1 - up((t - 0.60) / 0.40))
    return state(pitch=-15 * back + 9 * hit, dz=0.10 * back - 0.05 * hit, dy=0.08 * back - 0.24 * hit, lift_r=68 * back - 14 * hit, out_r=-10 * back + 16 * hit, reach_r=34 * hit, open_r=34 * back + 22 * hit * (t < 0.52),
                 lift_l=30 * back + 8 * hit, out_l=-18 * back, open_l=26 * back, eyes=-16 * back)


def hurt(t):
    k = math.sin(math.pi * t) ** 0.7
    return state(pitch=9 * k, dz=-0.09 * k, dy=0.10 * k, roll=5 * k, lift_l=22 * k, lift_r=26 * k, out_l=14 * k, out_r=14 * k, eyes=34 * k)


def death(t):
    up = bear.smooth
    fall, curl, jolt = up(t / 0.42), up((t - 0.30) / 0.55), math.sin(math.pi * min(1, t / 0.4))
    return state(dz=0.05 * jolt - 0.300 * fall, roll=7 * jolt + 5 * fall, pitch=-8 * jolt + 3 * fall, curl=0.45 * curl, lift_l=34 * jolt - 2 * fall, lift_r=40 * jolt - 2 * fall, out_l=8 * fall, out_r=8 * fall, open_l=24 * fall, open_r=28 * fall, eyes=58 * fall)


def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bear.skeleton_spec = skeleton_spec
    bear.build_armature()
    fig, bones = figure()
    weigh.__defaults__ = (0.030, 3)
    ob, part = fig.build("Krop", flat_material("Midlertidig", (0.4, 0.4, 0.4)), bones)
    mat = paint(fig, ob, part, f"Krabbe_{MODEL}", brush, rough=0.62, strength=0.6)
    shade([ob], None, 0.20, 0.42)
    multiply_shade(mat)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    bear.apply_state = apply_state
    bear.CLIPS = (("Idle", 72, idle, True), ("Walk", 22, scuttle(0.17, 0.10, 0.6, 0.012), True), ("Run", 12, scuttle(0.25, 0.13, 0.52, 0.02), True),
                  ("Attack", 26, attack, False), ("Hit", 10, hurt, False), ("Death", 32, death, False))
    bear.animate()
    look = {k: (0, -0.15, 0.4) for k in ("side", "skraa", "front", "bag")}
    finish("15.000", None, views=views_of(look, {"side": 2.5, "skraa": 2.9, "front": 3.0, "bag": 3.0}, ("side", "skraa", "front", "bag")))
    if "--export" in ARGV:
        bear.export_glb(MODEL, 1)
    if arg("--klipbilleder"):
        clip_sheet(bear.CLIPS, (0, -0.1, 0.45), 3.2, arg("--klipbilleder"), turn=(-30, 18))


main()

"""Bygger nattens småfolk (6.145): goblinen og nissen, på det fælles skelet (Quaternius), så de bruger spillets bevægelser.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_goblins.py -- --model goblin --render <prefix>
    (--model goblin | nisse | goblin_<klasse> | goblin_humbai_<klasse>, hvor klassen er knight, barbarian, rogue, mage
    eller priest (goblin_classes.py, 6.164), --pose skridt | slag, --export skriver art/monsters/<model>.glb, --no-save gemmer ikke .blend)
    Tjek bagefter med check-monster-rig, og pak med pnpm --filter @onlinerpg/client realistic-monsters.

Skelettet tages fra orkspejderens fil. Figurerne er i menneskestørrelse med store hoveder; spillet skalerer dem ned,
så de bliver små og ikke bare korte. Krop og tøj er formler med mærker (se wild_kit.py).
"""

import math
import os
import sys

from types import SimpleNamespace

import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import goblin_classes as classes  # noqa: E402
import monster_kit as kit  # noqa: E402
from build_rat import curve, tube  # noqa: E402
from wild_kit import *  # noqa: E402,F403

MODEL = arg("--model", "goblin")
GOBLIN = MODEL.startswith("goblin")
HUMBAI = MODEL.startswith("goblin_humbai")
CLS = MODEL.split("_")[-1] if MODEL.split("_")[-1] in classes.CLASSES else None     # None: den almindelige goblin
BODY = classes.BODY.get(CLS, dict(arm=1.0, leg=1.0, chest=1.0, belly=1.0, ear=0.0))
ARM = [r * BODY["arm"] for r in (0.058, 0.044, 0.034, 0.038, 0.027)]
LEG = [r * BODY["leg"] for r in (0.080, 0.050, 0.050, 0.032)]
kit._model[0] = MODEL
BIG = 1.24                              # hovedet er så meget større end et menneskes
NECK = np.array((0.0, 0.02, 1.575), np.float32)
B = {}                                  # knoglernes ender: B["hand_l"] = (hoved, spids)


def bone_ends():
    for b in arm().data.bones:
        B[b.name] = (np.array(b.head_local, np.float32), np.array(b.tail_local, np.float32))


def big(f):
    """Formlen f forstørret om halsen."""
    return lambda p: f((p - NECK) / BIG + NECK) * BIG


def up_scale(q):
    return tuple(Vector(q) * BIG + Vector(NECK) * (1 - BIG))


def hand(q, r, palm):
    """Hånd langs knoglerne: håndflade og fem fingre (spejlet, så kun venstre side regnes)."""
    a, b = B["hand_l"][0], (B["middle_01_l"][0] + B["ring_01_l"][0]) / 2
    d = tcap(q, a, a + (b - a) * 0.85, palm * 0.75, palm)
    d = blend(d, tcap(q, B["index_01_l"][0], B["pinky_01_l"][0], palm * 0.62, palm * 0.55), 0.02)
    fingers = [tcap(q, B[f"{f}_0{k}_l"][0], B[f"{f}_0{k}_l"][1], r * (1.1 - 0.07 * k), r * (1.03 - 0.07 * k)) for f in ("thumb", "index", "middle", "ring", "pinky") for k in (1, 2, 3)]
    return blend(d, np.min(fingers, 0), 0.012)


def arm_shape(q, r):
    u, l = B["upperarm_l"], B["lowerarm_l"]
    return union([tcap(q, B["clavicle_l"][1], u[0] * 0.4 + u[1] * 0.6, r[0], r[1]), tcap(q, u[0] * 0.4 + u[1] * 0.6, u[1], r[1], r[2]), tcap(q, l[0], l[0] * 0.6 + l[1] * 0.4, r[2], r[3]), tcap(q, l[0] * 0.6 + l[1] * 0.4, l[1], r[3], r[4])], 0.03)


def leg_shape(q, r):
    t, c = B["thigh_l"], B["calf_l"]
    return union([tcap(q, t[0], t[1], r[0], r[1]), tcap(q, c[0], c[0] * 0.65 + c[1] * 0.35 + (0, 0.018, 0), r[1], r[2]), tcap(q, c[0] * 0.65 + c[1] * 0.35 + (0, 0.018, 0), c[1], r[2], r[3])], 0.03)


def torso(q, g=0.0, shoulders=True):
    """Goblinens overkrop (hængende mave, smalle skuldre), g meter uden på huden."""
    m, b = BODY["belly"], BODY["chest"]
    d = ellipsoid(q, (0, -0.045, 1.11), (0.150 * m + g, 0.145 * m + g, 0.150 + g))
    d = blend(d, ellipsoid(q, (0, 0.005, 1.33), (0.162 * b + g, 0.108 * b + g, 0.155 + g)), 0.06)
    d = blend(d, ellipsoid(q, (0, 0.03, 0.98), (0.135 + g, 0.110 + g, 0.100 + g)), 0.05)
    if shoulders:
        a = BODY["arm"]
        d = blend(d, tcap(q, (0.05, 0.035, 1.425), (0.200, 0.060, 1.440), 0.072 * a + g, 0.060 * a + g), 0.05)
    return d


def body(q):
    """Kroppen uden hoved, hænder og fødder."""
    return blend(blend(torso(q), arm_shape(q, ARM), 0.035), leg_shape(q, LEG), 0.04)


def goblin_labels():
    def skin(p):
        q = mirror(p)
        # Tynde lemmer og store hænder og fødder.
        d = blend(torso(q), tcap(q, (0, 0.03, 1.47), (0, 0.00, 1.62), 0.066 * BODY["chest"], 0.062), 0.04)
        d = blend(d, arm_shape(q, ARM), 0.035)
        d = blend(d, hand(q, 0.0165 * (1 + (BODY["arm"] - 1) * 0.35), 0.040 * (1 + (BODY["arm"] - 1) * 0.5)), 0.02)
        d = blend(d, leg_shape(q, LEG), 0.04)
        foot = blend(ellipsoid(q, (0.118, -0.035, 0.040), (0.052, 0.125, 0.042)), ellipsoid(q, (0.114, 0.075, 0.045), (0.036, 0.045, 0.042)), 0.03)
        toes = np.min([tcap(q, (0.118 + dx, -0.115, 0.026), (0.118 + dx * 1.35, -0.190 + abs(dx) * 0.5, 0.020), 0.021, 0.017) for dx in (-0.036, -0.002, 0.034)], 0)
        d = np.maximum(blend(d, blend(foot, toes, 0.015), 0.03), 0.002 - q[..., 2])
        return blend(big(goblin_head)(p), d, 0.03)

    def goblin_head(p):
        q = mirror(p)
        # Hovedet: bredt og fladt med pandebrask, kindben, spids hage og en stor, krum næse.
        h = ellipsoid(q, (0, 0.000, 1.735), (0.138, 0.140, 0.112))
        h = blend(h, ellipsoid(q, (0, -0.055, 1.640), (0.112, 0.110, 0.080)), 0.05)
        h = blend(h, ellipsoid(q, (0.078, -0.095, 1.665), (0.040, 0.045, 0.030)), 0.025)
        h = blend(h, tcap(q, (0.010, -0.146, 1.758), (0.094, -0.112, 1.776), 0.022, 0.017), 0.020)
        h = blend(h, ellipsoid(q, (0, -0.145, 1.572), (0.032, 0.036, 0.034)), 0.035)
        h = carve(h, ellipsoid(q, (0.056, -0.148, 1.730), (0.034, 0.030, 0.024)), 0.012)
        nose = union([tcap(q, (0, -0.135, 1.745), (0, -0.215, 1.712), 0.018, 0.024), tcap(q, (0, -0.215, 1.712), (0, -0.262, 1.655), 0.026, 0.020), ellipsoid(q, (0.024, -0.182, 1.680), (0.018, 0.026, 0.017))], 0.014)
        h = blend(h, nose, 0.016)
        # Munden: en bred flænge, der trækker op i siderne.
        lip = np.min([tcap(q, (0, -0.172, 1.615), (0.045, -0.152, 1.618), 0.010, 0.010), tcap(q, (0.045, -0.152, 1.618), (0.088, -0.100, 1.640), 0.010, 0.005)], 0)
        h = blend(h, lip - 0.010, 0.012)
        return carve(h, lip, 0.004)

    def vest(p):
        q = mirror(p)
        d = blend(ellipsoid(q, (0, 0.000, 1.33), (0.172, 0.128, 0.175)), ellipsoid(q, (0, -0.035, 1.13), (0.168, 0.158, 0.130)), 0.06)
        d = np.maximum(d, 1.045 + 0.022 * np.sin(p[..., 0] * 47) * np.cos(p[..., 1] * 31) - q[..., 2])
        d = np.maximum(d, q[..., 2] - 1.485)
        # Åben foran og skåret ud ved armene.
        front = np.maximum(np.abs(p[..., 0] + 0.01) - 0.045 - 0.10 * np.clip(q[..., 2] - 1.16, 0, 1), p[..., 1] + 0.02)
        d = np.maximum(d, -front)
        return np.maximum(d, -(tcap(q, (0.215, 0.05, 1.44), (0.26, 0.05, 1.36), 0.085, 0.095)))

    def pants(p):
        q = mirror(p)
        d = blend(ellipsoid(q, (0, 0.02, 0.965), (0.158, 0.135, 0.115)), tcap(q, (0.108, 0.036, 0.90), (0.122, 0.030, 0.52), 0.100, 0.088), 0.05)
        return np.maximum(np.maximum(d, q[..., 2] - 1.035), 0.475 + 0.030 * np.abs(np.sin(np.arctan2(q[..., 1] - 0.03, q[..., 0] - 0.12) * 4)) - q[..., 2])

    def belt(p):
        q = mirror(p)
        return np.maximum(np.minimum(skin(p), pants(p)) - 0.012, np.maximum(np.abs(q[..., 2] - 1.03) - 0.024, q[..., 0] - 0.20))

    def purse(p):
        return ellipsoid(p, (0.165, -0.045, 0.945), (0.048, 0.042, 0.062))

    def wraps(p):
        q = mirror(p)
        l, c = B["lowerarm_l"], B["calf_l"]
        return np.minimum(tcap(q, l[0] * 0.45 + l[1] * 0.55, l[0] * 0.05 + l[1] * 0.95, 0.041, 0.036), tcap(q, c[0] * 0.45 + c[1] * 0.55, c[1] + (0, 0, 0.02), 0.053, 0.043))
    if CLS:
        k = SimpleNamespace(B=B, torso=torso, body=body, big=big, arm_shape=arm_shape, arm_r=ARM)
        return {"hud": skin, **classes.labels(CLS, k)}
    return {"hud": skin, "vest": vest, "bukser": pants, "bælte": belt, "pung": purse, "bind": wraps}


def nisse_labels():
    HEAD_Z = 1.70

    def coat_(p):
        q = mirror(p)
        d = blend(ellipsoid(q, (0, 0.005, 1.30), (0.190, 0.150, 0.215)), ellipsoid(q, (0, -0.030, 1.10), (0.200, 0.185, 0.165)), 0.07)
        skirt = tcap(q, (0, 0.005, 1.02), (0, 0.010, 0.72), 0.185, 0.235)
        # Folder i skødet.
        a = np.arctan2(p[..., 0], p[..., 1])
        skirt = skirt - 0.010 * np.cos(a * 9 + 1.3) * smoothstep(1.0, 0.78, p[..., 2])
        d = blend(d, skirt, 0.05)
        d = np.maximum(d, 0.760 + 0.008 * np.sin(a * 7) - q[..., 2])
        d = blend(d, tcap(q, (0.05, 0.035, 1.420), (0.205, 0.060, 1.435), 0.095, 0.084), 0.05)
        return blend(d, arm_shape(q, (0.082, 0.070, 0.060, 0.062, 0.058)), 0.045)

    def pants(p):
        q = mirror(p)
        return np.maximum(leg_shape(q, (0.112, 0.082, 0.078, 0.060)), np.maximum(q[..., 2] - 0.82, 0.340 - q[..., 2]))

    def socks(p):
        q = mirror(p)
        ribs = 0.0025 * np.cos(np.arctan2(q[..., 1] - 0.08, q[..., 0] - 0.114) * 14)
        return np.maximum(leg_shape(q, (0.09, 0.068, 0.066, 0.050)), q[..., 2] - 0.365) - ribs

    def clogs(p):
        q = mirror(p)
        d = blend(ellipsoid(q, (0.118, -0.045, 0.052), (0.066, 0.150, 0.060)), ellipsoid(q, (0.116, 0.075, 0.056), (0.056, 0.070, 0.058)), 0.03)
        d = blend(d, tcap(q, (0.118, -0.165, 0.055), (0.118, -0.222, 0.095), 0.034, 0.012), 0.03)
        return np.maximum(d, 0.002 - q[..., 2])

    def mittens(p):
        q = mirror(p)
        w = B["lowerarm_l"][1]
        a, b = B["hand_l"][0], (B["middle_02_l"][0] + B["ring_02_l"][0]) / 2
        d = blend(tcap(q, a, b, 0.050, 0.056), tcap(q, b, (B["middle_04_leaf_l"][0] + B["ring_04_leaf_l"][0]) / 2, 0.052, 0.040), 0.03)
        d = blend(d, tcap(q, B["thumb_01_l"][0], B["thumb_03_l"][1], 0.027, 0.022), 0.02)
        return np.minimum(d, tcap(q, w * 1.0 + (B["lowerarm_l"][0] - w) * 0.24, w, 0.068, 0.064))

    def skin(p):
        return big(face_)(p)

    def face_(p):
        q = mirror(p)
        h = blend(ellipsoid(q, (0, 0.005, HEAD_Z + 0.03), (0.140, 0.140, 0.125)), ellipsoid(q, (0, -0.045, HEAD_Z - 0.055), (0.115, 0.115, 0.085)), 0.05)
        h = blend(h, ellipsoid(q, (0.070, -0.110, HEAD_Z - 0.030), (0.045, 0.042, 0.038)), 0.025)
        h = blend(h, tcap(q, (0.02, -0.138, HEAD_Z + 0.062), (0.085, -0.112, HEAD_Z + 0.058), 0.018, 0.014), 0.02)
        h = carve(h, ellipsoid(q, (0.050, -0.150, HEAD_Z + 0.022), (0.028, 0.026, 0.020)), 0.012)
        nose = blend(ellipsoid(q, (0, -0.190, HEAD_Z - 0.008), (0.039, 0.044, 0.037)), tcap(q, (0, -0.14, HEAD_Z + 0.03), (0, -0.17, HEAD_Z), 0.016, 0.022), 0.02)
        return blend(blend(h, nose, 0.014), tcap(q, (0, 0.03, 1.46), (0, 0.0, 1.62), 0.07, 0.07), 0.04)

    def beard(p):
        q = mirror(p)
        lock = 0.0065 * np.sin(p[..., 0] * 190 + 2.2 * np.sin(p[..., 2] * 21)) + 0.004 * np.sin(p[..., 0] * 73 + p[..., 2] * 18)
        d = blend(ellipsoid(q, (0, -0.085, 1.600), (0.128, 0.105, 0.085)), tcap(q, (0, -0.120, 1.555), (0, -0.205, 1.335), 0.112, 0.070), 0.06)
        d = blend(d, tcap(q, (0, -0.205, 1.335), (0.0, -0.215, 1.170), 0.072, 0.012), 0.05)
        # Munden er gemt under overskægget; ansigtet over det er frit.
        d = np.maximum(d, q[..., 2] - (1.632 + 0.55 * np.clip(q[..., 0] - 0.055, 0, 0.09)))
        stache = union([tcap(q, (0.008, -0.186, 1.652), (0.065, -0.170, 1.628), 0.021, 0.021), tcap(q, (0.065, -0.170, 1.628), (0.118, -0.135, 1.578), 0.020, 0.006)], 0.012)
        brow = tcap(q, (0.020, -0.158, 1.775), (0.090, -0.128, 1.765), 0.014, 0.008)
        return np.minimum(np.minimum(d, stache) + lock, brow + lock * 0.35)

    def hood(p):
        q = mirror(p)
        d = ellipsoid(q, (0, 0.022, HEAD_Z + 0.055), (0.166, 0.168, 0.150))
        d = blend(d, tcap(q, (0, 0.035, 1.850), (0, 0.075, 2.020), 0.122, 0.078), 0.05)
        d = blend(d, tcap(q, (0, 0.075, 2.020), (0, 0.155, 2.135), 0.078, 0.045), 0.03)
        d = blend(d, tcap(q, (0, 0.155, 2.135), (0, 0.262, 2.105), 0.045, 0.020), 0.03)
        # Hullet til ansigtet, med en ombøjet kant, og hættens slag ned over skuldrene.
        face = tcap(q, (0, -0.20, 1.735), (0, -0.20, 1.55), 0.128, 0.150)
        return blend(np.maximum(d, -face), np.maximum(np.abs(face) - 0.014, d - 0.012), 0.012)

    def cape_(p):
        q = mirror(p)
        cape = blend(ellipsoid(q, (0, 0.020, 1.430), (0.225, 0.172, 0.120)), tcap(q, (0, 0.035, 1.60), (0, 0.03, 1.45), 0.150, 0.150), 0.04)
        return np.maximum(cape, 1.400 + 0.012 * np.sin(np.arctan2(p[..., 0], p[..., 1]) * 8) - q[..., 2])

    def belt(p):
        q = mirror(p)
        return np.maximum(coat_(p) - 0.014, np.maximum(np.abs(q[..., 2] - 1.03) - 0.026, q[..., 0] - 0.27))
    return {"hud": skin, "kofte": coat_, "bukser": pants, "strømper": socks, "træsko": clogs, "vanter": mittens, "skæg": big(beard), "hue": lambda p: np.minimum(big(hood)(p), cape_(p)), "bælte": belt}


def shell(fig, base, tip, side, wide, bone, sx, cup=0.4, n=9, m=6):
    base, tip = Vector(base), Vector(tip)
    up = tip - base
    side = Vector(side)
    side = (side - up.normalized() * side.dot(up.normalized())).normalized()
    out = up.normalized().cross(side) * sx
    for inner in (0, 1):
        rows = []
        for j in range(n + 1):
            t = j / n
            w = wide * math.sin(math.pi * min(1.0, 0.24 + 0.76 * t)) ** 0.8 * (1 if t < 1 else 0) + 0.0015
            bend = Vector((0, 0.05, -0.02)) * t * t
            rows.append([base + up * t + bend + side * s * w + out * (wide * cup * (s * s - 0.6) - 0.007 * inner * (1 - t * 0.7)) for s in np.linspace(-1, 1, m + 1)])
        v, f = grid(rows)
        fig.add("øre_inde" if inner == 0 else "øre", v, f if (inner == 0) == (sx > 0) else [q[::-1] for q in f], bone)


def weights():
    """Knoglerne som kapsler med kroppens tykkelse. Hovedet når ud i hue og skæg, så de følger det stift."""
    out = {
        "pelvis": [((0, 0.03, 0.80 if not GOBLIN or CLS else 0.92), (0, 0.01, 1.04), 0.15, 0)], "spine_01": [(B["spine_01"][0], B["spine_01"][1], 0.15, 0)], "spine_02": [(B["spine_02"][0], B["spine_02"][1], 0.15, 0)],
        "spine_03": [(B["spine_03"][0], B["spine_03"][1], 0.15, 0), ((-0.12, 0.04, 1.44), (0.12, 0.04, 1.44), 0.10, 0)], "neck_01": [(B["neck_01"][0], B["neck_01"][1], 0.05, 0)],
        "Head": [((0, 0, 1.68), (0, 0, 1.86), 0.19, 0), ((0, 0.06, 2.0), (0, 0.29, 2.24), 0.10, 0), ((0, -0.15, 1.60), (0, -0.24, 1.17), 0.12, 0)],
    }
    radius = {"clavicle": 0.05, "upperarm": 0.06, "lowerarm": 0.045, "hand": 0.035, "thigh": 0.10, "calf": 0.055, "foot": 0.05, "ball": 0.035}
    for sx, s in ((1, "l"), (-1, "r")):
        for name, r in radius.items():
            out[f"{name}_{s}"] = [(*B[f"{name}_{s}"], r, sx)]
        for f in kit.FINGERS:
            for k in (1, 2, 3):
                out[f"{f}_0{k}_{s}"] = [(*B[f"{f}_0{k}_{s}"], 0.018, sx)]
    return out


# --- Maling --------------------------------------------------------------------------------------------

def cloth(q, dark, light, off, weave_=260):
    """Vævet stof med slid og pletter: (farve, højde)."""
    big, small = noise3(q, 7, 3, off), noise3(q, 60, 3, off + 3)
    thread = 0.5 + 0.25 * np.sin(q[:, 2] * weave_ * 2.1) + 0.25 * np.sin((q[:, 0] + q[:, 1]) * weave_ * 2.1)
    c = mix(dark, light, np.clip(0.15 + 0.8 * big + 0.35 * (small - 0.5) + 0.12 * (thread - 0.5), 0, 1))
    return c, small * 1.6 + thread * 0.7


CLOTH = {
    "vest": ((0.115, 0.070, 0.042), (0.29, 0.185, 0.105)), "bukser": ((0.16, 0.135, 0.105), (0.33, 0.275, 0.20)), "bælte": ((0.075, 0.048, 0.030), (0.18, 0.115, 0.065)),
    "pung": ((0.17, 0.10, 0.05), (0.34, 0.22, 0.12)), "bind": ((0.30, 0.265, 0.205), (0.52, 0.465, 0.365)), "kofte": ((0.235, 0.235, 0.245), (0.445, 0.435, 0.42)),
    "strømper": ((0.40, 0.115, 0.085), (0.60, 0.21, 0.15)), "vanter": ((0.44, 0.115, 0.085), (0.64, 0.21, 0.15)), "hue": ((0.36, 0.045, 0.035), (0.58, 0.095, 0.065)),
}


def brush(p, n, lab):
    c, h = np.zeros((len(p), 3), np.float32) + 0.3, np.zeros(len(p), np.float32)
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    for name, (dark, light) in CLOTH.items():
        on = lab == name
        if on.any():
            c[on], h[on] = cloth(p[on], dark, light, 11.0 + len(name))
            if name == "bind":
                wrap = 0.5 + 0.5 * np.sin(p[on][:, 2] * 240 + p[on][:, 0] * 60)
                c[on] *= (0.72 + 0.35 * wrap)[:, None]
                h[on] += wrap * 3
    if not GOBLIN:
        on = lab == "bukser"
        c[on] *= 0.62
        # Snavs og slid forneden på koften, og lys kant på vanterne.
        on = lab == "kofte"
        c[on] = mix(c[on], (0.20, 0.17, 0.14), smoothstep(0.90, 0.76, z[on]) * 0.55)
    skin = np.isin(lab, ("hud", "øre", "øre_inde"))
    # Ansigtet males i hovedets egne mål (se big).
    q = p[skin].copy()
    face = q[:, 2] > 1.52
    q[face] = (q[face] - NECK) / BIG + NECK
    x, y, z = x.copy(), y.copy(), z.copy()
    x[skin], y[skin], z[skin] = np.abs(q[:, 0]), q[:, 1], q[:, 2]
    a, b, d = noise3(q, 13, 4, 31.0), noise3(q, 90, 3, 35.0), noise3(q, 34, 3, 38.0)
    if GOBLIN:
        s = mix((0.255, 0.270, 0.135), (0.415, 0.415, 0.215), smoothstep(0.30, 0.70, 0.65 * a + 0.35 * b))
        s = mix(s, (0.50, 0.50, 0.27), smoothstep(-0.05, -0.15, y[skin]) * smoothstep(1.24, 1.14, z[skin]) * (z[skin] > 0.98) * 0.45)     # maven
        s = mix(s, (0.46, 0.265, 0.165), smoothstep(-0.17, -0.25, y[skin]) * (z[skin] > 1.5) * 0.55)                                    # næsen
        s = mix(s, (0.115, 0.135, 0.065), smoothstep(0.66, 0.73, d) * 0.55)                                                            # vorter og pletter
        s = mix(s, (0.12, 0.115, 0.070), smoothstep(0.30, 0.02, z[skin]) * 0.55)
        ring = np.exp(-(np.hypot(x[skin] - 0.056, (z[skin] - 1.730) * 1.2) / 0.036) ** 2) * (y[skin] < -0.08)
        s = mix(s, (0.09, 0.075, 0.045), ring * 0.75)
        mouth = np.exp(-((z[skin] - (1.616 + 0.35 * np.clip(x[skin] - 0.045, 0, 1))) / 0.0075) ** 2) * (y[skin] < -0.09) * (x[skin] < 0.09)
        s = mix(s, (0.10, 0.030, 0.028), mouth * 0.95)
        inside = lab[skin] == "øre_inde"
        s[inside] = mix(s[inside], (0.52, 0.32, 0.20), 0.45)
    else:
        s = mix((0.50, 0.325, 0.235), (0.74, 0.535, 0.41), smoothstep(0.30, 0.68, 0.7 * a + 0.3 * b))
        red = np.maximum(np.exp(-((x[skin] - 0.075) ** 2 + (z[skin] - 1.672) ** 2) / 0.035 ** 2), smoothstep(-0.165, -0.195, y[skin]) * smoothstep(0.045, 0.025, x[skin]))
        s = mix(s, (0.72, 0.235, 0.185), red * 0.70)
        s = mix(s, (0.34, 0.20, 0.155), np.exp(-(np.hypot(x[skin] - 0.050, (z[skin] - 1.722) * 1.3) / 0.030) ** 2) * (y[skin] < -0.09) * 0.7)
    wrinkle = np.abs(noise3(q * np.array((0.6, 0.6, 2.4), np.float32), 26, 2, 44.0) - 0.5) * 2
    deep = 0.10 if GOBLIN else 0.22
    s = s * (1 - deep + 1.3 * deep * smoothstep(0.0, 0.30, wrinkle))[:, None]
    c[skin], h[skin] = s, b * 1.6 + smoothstep(0.0, 0.25, wrinkle) * 1.6
    on = lab == "skæg"
    if on.any():
        q = p[on]
        g = noise3(q * np.array((1.0, 1.0, 0.10), np.float32), 150, 2, 51.0)
        c[on], h[on] = mix((0.46, 0.445, 0.42), (0.90, 0.885, 0.85), smoothstep(0.25, 0.70, g)), g * 4
    on = lab == "træsko"
    if on.any():
        q = p[on]
        g = noise3(q * np.array((1.0, 0.12, 1.0), np.float32), 80, 3, 61.0)
        c[on], h[on] = mix((0.27, 0.165, 0.085), (0.52, 0.355, 0.20), g) * (0.6 + 0.4 * smoothstep(0.0, 0.05, q[:, 2]))[:, None], g * 2
    if CLS:
        c, h = classes.brush(CLS, HUMBAI, p, n, lab, c, h)
    on = lab == "tand"
    c[on], h[on] = (0.72, 0.62, 0.36), 0.3
    on = (lab == "spænde") & (CLS is None)
    c[on], h[on] = (0.50, 0.40, 0.20), 0.3
    on = lab == "øje"
    if on.any():
        q = p[on]
        side = np.sign(q[:, 0])
        cen = np.array([q[side > 0].mean(0), q[side < 0].mean(0)])[(side < 0).astype(int)]
        look = np.stack([side * 0.22, np.full(len(q), -0.97), np.full(len(q), 0.02)], -1)
        d = q - cen
        a = (d / np.linalg.norm(d, axis=1, keepdims=True) * look).sum(1)
        if GOBLIN:
            c[on] = mix(mix((0.70, 0.62, 0.40), (0.93, 0.62, 0.06), smoothstep(0.55, 0.70, a)), (0.01, 0.01, 0.01), smoothstep(0.93, 0.96, a))
        else:
            c[on] = mix(mix((0.80, 0.77, 0.72), (0.20, 0.33, 0.42), smoothstep(0.74, 0.80, a)), (0.01, 0.01, 0.01), smoothstep(0.92, 0.95, a))
        h[on] = 0.4
    return c, h


def glow(p, n, lab):
    """Goblinens øjne skinner svagt gult i mørket."""
    out = np.zeros((len(p), 3), np.float32)
    on = lab == "øje"
    c, _ = brush(p, n, lab)
    out[on] = c[on] * np.array((0.10, 0.075, 0.01))
    return classes.glow(lab, c, out) if CLS else out


def metal(fig, ob, part, mat):
    """Jernet får sit eget blanke materiale med de samme teksturer."""
    me = ob.data
    co = np.array([f.center for f in me.polygons], np.float32)
    lab = label_of(fig, co, np.array([part[f.vertices[0]] for f in me.polygons]))
    on = np.isin(lab, classes.METAL)
    if not on.any():
        return
    iron = mat.copy()
    iron.name = mat.name + "_Jern"
    bsdf = next(n for n in iron.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Metallic"].default_value, bsdf.inputs["Roughness"].default_value = 0.75, 0.48
    me.materials.append(iron)
    me.polygons.foreach_set("material_index", on.astype(np.int32))


def figure():
    fig = Figure()
    if GOBLIN:
        labels = goblin_labels()
        fig.solid("krop", labels, (-0.80, -0.44, -0.01), (0.80, 0.26, 1.98) if CLS is None else (0.80, 0.52, 2.32), 0.0085, classes.TRIS.get(CLS, 10800))
        if CLS:
            classes.extras(CLS, fig, SimpleNamespace(B=B, up_scale=up_scale, outer=lambda p: np.min([f(p) for f in labels.values()], 0)))
        for sx in (1, -1):
            shell(fig, up_scale((sx * 0.118, 0.005, 1.715 + BODY["ear"] * 0.35)), up_scale((sx * 0.355, 0.050, 1.805 + BODY["ear"])), (0, -0.55, 0.85), 0.070, "Head", sx)
            fig.ball("øje", up_scale((sx * 0.0560, -0.112, 1.728)), 0.0270 * BIG, "Head")
        for x, up, size in ((0.020, 1, 0.022), (-0.034, 1, 0.026), (0.052, 1, 0.020), (-0.012, -1, 0.017), (0.036, -1, 0.019), (-0.055, -1, 0.017)):
            size *= BIG
            b = Vector(up_scale((x, -0.166 + 0.35 * abs(x), 1.609 if up > 0 else 1.624)))
            v, f = spike([b, b + Vector((0, -0.004, up * size * 0.6)), b + Vector((0.002, -0.003, up * size))], [0.0080, 0.0060], 5)
            fig.add("tand", v, f, "Head")
    else:
        fig.solid("krop", nisse_labels(), (-0.80, -0.44, -0.01), (0.80, 0.40, 2.40), 0.0085, 11500)
        for sx in (1, -1):
            fig.ball("øje", up_scale((sx * 0.0500, -0.127, 1.722)), 0.0205 * BIG, "Head")
    y = -0.200 if GOBLIN else -0.230
    if CLS:
        return fig
    fig.add("spænde", *grid([[Vector((x, y - 0.004 * math.cos(x * 60), z)) for x in (-0.030, 0.0, 0.030)] for z in (1.058, 1.004)]), "spine_01" if not GOBLIN else "pelvis")
    return fig


def main():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(kit.MONSTERS, "orc_scout.blend"))
    for o in [o for o in bpy.data.objects if o.name != "Armature"]:
        bpy.data.objects.remove(o, do_unlink=True)
    for pb in arm().pose.bones:
        pb.matrix_basis.identity()
    bpy.context.view_layer.update()
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    bone_ends()
    fig = figure()
    ob, part = fig.build("Krop", flat_material("Midlertidig", (0.4, 0.4, 0.4)), weights())
    mat = paint(fig, ob, part, "".join(w.capitalize() for w in MODEL.split("_")), brush, rough=0.78, strength=0.8, glow=glow if GOBLIN else None)
    shade([ob], None, 0.18, 0.36)
    multiply_shade(mat)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    if CLS:
        metal(fig, ob, part, mat)
    if CLS == "barbarian":
        cards = tufts(ob, 470, classes.fur_rule(fig.fields[0]))
        tone, colors = quantize(np.clip(classes.fur_colors(cards), 0, 1))
        fur_object(ob, cards, tone, colors, "Pels")
    top = 1.13 if CLS else 1.0 if GOBLIN else 1.15
    look, width = {k: (0, 0, top) for k in ("skraa", "bag")}, {"skraa": 2.5, "bag": 2.5 if GOBLIN else 2.9, "hoved": 1.15, "front": 2.5 if GOBLIN else 2.9}
    if CLS:
        width = {"skraa": 2.9, "bag": 2.9, "hoved": 1.35, "front": 2.9}
    look["front"], look["hoved"] = (0, 0, top), (0, -0.02, 1.80)
    finish("15.000", None, views=views_of(look, width, ("front", "skraa", "hoved", "bag")))
    if "--export" in ARGV:
        out = os.path.join(kit.MONSTERS, MODEL + ".glb")
        bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", export_animations=False, export_skins=True, export_yup=True, use_selection=False,
                                  export_apply=False, export_cameras=False, export_lights=False)
        log(f"{MODEL}.glb: {os.path.getsize(out) // 1024} KB")


main()

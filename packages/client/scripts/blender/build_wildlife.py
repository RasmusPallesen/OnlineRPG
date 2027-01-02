"""Bygger Dalens dyr (6.145): hind, kronhjort, tre ulve, vildsvin, grisling og tre slanger, og Ravneskovens grævling (6.200).

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_wildlife.py -- --model wolf --render <prefix>
    (--model deer_hind | deer_stag | wolf | wolf_winter | wolf_dark | boar | boar_piglet | badger | viper | viper_black | viper_copper)
    --klipbilleder <prefix> viser de seks klip, --export skriver art/monsters/<model>.glb, --no-save gemmer ikke .blend.
    Pak bagefter med pnpm --filter @onlinerpg/client realistic-monsters.

De firbenede deler skelettets navne og klippenes navne med bjørnen og rotten, men har hvert sit mål (MAAL), sin krop
som formel og sine egne bevægelser. Slangen er en kæde af knogler, hvor bugtningerne løber bagud. Alt er i naturlig
størrelse med fronten mod -Y; spillet skalerer.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import build_bear as bear  # noqa: E402
import monster_kit as kit  # noqa: E402
from build_rat import curve, tube  # noqa: E402
from wild_kit import *  # noqa: E402,F403

MODEL = arg("--model", "wolf")
bear.MODEL = MODEL
kit._model[0] = MODEL
KIND = MODEL.split("_")[0]
STAG, PIGLET = MODEL == "deer_stag", MODEL == "boar_piglet"

# --- Mål: (y, z) for kroppens led og (x, y, z) for benenes ------------------------------------------

MAAL = {
    "deer": dict(
        hips=(0.50, 1.00), spine_01=(0.18, 1.02), spine_02=(-0.20, 1.00), neck=(-0.44, 1.04), head=(-0.76, 1.50), nose=(-1.07, 1.385),
        jaw=((-0.82, 1.450), (-1.025, 1.369)), tail=((0.66, 1.03), (0.72, 0.97), (0.755, 0.90)), ear=(0.055, -0.735, 1.575),
        front=((0.115, -0.46, 0.84), (0.125, -0.33, 0.66), (0.115, -0.38, 0.375), (0.115, -0.405, 0.03)),
        hind=((0.11, 0.46, 0.92), (0.15, 0.32, 0.67), (0.125, 0.60, 0.47), (0.125, 0.545, 0.03))),
    "wolf": dict(
        hips=(0.42, 0.70), spine_01=(0.15, 0.725), spine_02=(-0.16, 0.71), neck=(-0.36, 0.72), head=(-0.62, 0.86), nose=(-0.925, 0.795),
        jaw=((-0.68, 0.800), (-0.880, 0.757)), tail=((0.55, 0.68), (0.70, 0.55), (0.80, 0.38)), ear=(0.062, -0.60, 0.955),
        front=((0.095, -0.36, 0.57), (0.105, -0.25, 0.445), (0.10, -0.290, 0.165), (0.10, -0.325, 0.03)),
        hind=((0.085, 0.40, 0.63), (0.115, 0.27, 0.43), (0.10, 0.53, 0.235), (0.10, 0.475, 0.03))),
    "boar": dict(
        hips=(0.42, 0.62), spine_01=(0.15, 0.67), spine_02=(-0.16, 0.69), neck=(-0.34, 0.64), head=(-0.55, 0.60), nose=(-0.96, 0.425),
        jaw=((-0.64, 0.49), (-0.90, 0.375)), tail=((0.60, 0.62), (0.655, 0.53), (0.67, 0.43)), ear=(0.085, -0.535, 0.735),
        front=((0.13, -0.30, 0.48), (0.14, -0.20, 0.36), (0.13, -0.235, 0.18), (0.13, -0.265, 0.03)),
        hind=((0.12, 0.38, 0.52), (0.15, 0.25, 0.36), (0.13, 0.46, 0.235), (0.13, 0.415, 0.03))),
    # Grævlingen: lang, flad og lav, med korte ben og et spidst hoved tæt på jorden.
    "badger": dict(
        hips=(0.25, 0.235), spine_01=(0.09, 0.255), spine_02=(-0.10, 0.250), neck=(-0.215, 0.235), head=(-0.315, 0.225), nose=(-0.500, 0.170),
        jaw=((-0.355, 0.185), (-0.470, 0.150)), tail=((0.335, 0.235), (0.400, 0.205), (0.455, 0.165)), ear=(0.050, -0.325, 0.272),
        front=((0.085, -0.185, 0.185), (0.100, -0.125, 0.130), (0.092, -0.150, 0.060), (0.092, -0.180, 0.018)),
        hind=((0.080, 0.225, 0.195), (0.100, 0.155, 0.130), (0.090, 0.260, 0.070), (0.090, 0.225, 0.018))),
}
SNAKE = KIND == "viper"
M = MAAL.get(KIND)


def skeleton_spec():
    if SNAKE:
        return snake_bones()
    P = lambda q: Vector((0, *q))  # noqa: E731
    bones = [("root", None, Vector((0, 0, 0)), Vector((0, 0, 0.2)))]
    chain = ("hips", "spine_01", "spine_02", "neck", "head", "nose")
    for k, name in enumerate(chain[:-1]):
        bones.append((name, chain[k - 1] if k else "root", P(M[name]), P(M[chain[k + 1]])))
    bones.append(("jaw", "head", P(M["jaw"][0]), P(M["jaw"][1])))
    bones += [("tail", "hips", P(M["tail"][0]), P(M["tail"][1])), ("tail_02", "tail", P(M["tail"][1]), P(M["tail"][2]))]
    for sx, s in ((1, "l"), (-1, "r")):
        V = lambda q: Vector((sx * q[0], q[1], q[2]))  # noqa: E731
        e, f, h = M["ear"], M["front"], M["hind"]
        bones += [
            (f"ear_{s}", "head", V(e), V((e[0] + 0.05, e[1] + 0.02, e[2] + 0.08))),
            (f"shoulder_{s}", "spine_02", V((f[0][0] * 0.6, f[0][1] + 0.08, f[0][2] + 0.18)), V(f[0])),
            (f"upperarm_{s}", f"shoulder_{s}", V(f[0]), V(f[1])), (f"forearm_{s}", f"upperarm_{s}", V(f[1]), V(f[2])),
            (f"frontpaw_{s}", f"forearm_{s}", V(f[2]), V(f[3])),
            (f"thigh_{s}", "hips", V(h[0]), V(h[1])), (f"shin_{s}", f"thigh_{s}", V(h[1]), V(h[2])), (f"hindfoot_{s}", f"shin_{s}", V(h[2]), V(h[3])),
        ]
    return bones


def bone_fields(torso, neck, head, legs):
    """Knoglerne og deres tykkelse til vægtene. legs: radius for overarm, underarm, pote, lår, skinneben, fod."""
    P = lambda q: (0.0, *q)  # noqa: E731
    out = {"hips": [(P(M["tail"][0]), P(M["spine_01"]), torso, 0)], "spine_01": [(P(M["spine_01"]), P(M["spine_02"]), torso, 0)],
           "spine_02": [(P(M["spine_02"]), P(M["neck"]), torso, 0)], "neck": [(P(M["neck"]), P(M["head"]), neck, 0)],
           "head": [(P(M["head"]), P(M["nose"]), head, 0)], "tail": [(P(M["tail"][0]), P(M["tail"][1]), 0.03, 0)], "tail_02": [(P(M["tail"][1]), P(M["tail"][2]), 0.03, 0)]}
    for sx, s in ((1, "l"), (-1, "r")):
        for pts, names, rr in ((M["front"], ("upperarm", "forearm", "frontpaw"), legs[:3]), (M["hind"], ("thigh", "shin", "hindfoot"), legs[3:])):
            for a, b, name, r in zip(pts, pts[1:], names, rr):
                out[f"{name}_{s}"] = [((sx * a[0], *a[1:]), (sx * b[0], *b[1:]), r, sx)]
    return out


# --- Kroppene ------------------------------------------------------------------------------------

def limb(q, pts, radii, k=0.03):
    """Ben: et stykke mellem hvert led; radii er (øverst, nederst) for hvert stykke."""
    return union([tcap(q, a, b, *r) for a, b, r in zip(pts, pts[1:], radii)], k)


def floor(d, q, z=0.0):
    return np.maximum(d, z - q[..., 2])


def cloven(q, toe, r):
    """Klov: to spidse tæer side om side, flade i bunden."""
    x, y, _ = toe
    claw = union([tcap(q, (x + s * r * 0.62, y + 0.012, 0.052), (x + s * r * 0.55, y - 0.030, 0.012), r * 0.80, r * 0.62) for s in (-1, 1)], 0.002)
    return floor(claw, q)


def deer_labels():
    f, h = M["front"], M["hind"]
    big = 1.12 if STAG else 1.0

    def fur(p):
        q = mirror(p)
        d = ellipsoid(q, (0, -0.26, 0.90), (0.165 * big, 0.30, 0.245 * big))
        d = blend(d, ellipsoid(q, (0, 0.10, 0.925), (0.175, 0.36, 0.205)), 0.08)
        d = blend(d, ellipsoid(q, (0, 0.44, 0.965), (0.165, 0.235, 0.185)), 0.08)
        d = blend(d, ellipsoid(q, (0, -0.22, 1.08), (0.075, 0.22, 0.075)), 0.06)
        d = blend(d, tcap(q, (0, -0.38, 0.98), (0, -0.60, 1.28), 0.150 * big, 0.098 * big), 0.07)
        d = blend(d, tcap(q, (0, -0.58, 1.26), (0, -0.755, 1.475), 0.100 * big, 0.066), 0.05)
        # Hovedet: højt kranie, lang, smal snude med tydelige kinder og øjenbryn.
        d = blend(d, ellipsoid(q, (0, -0.79, 1.505), (0.062, 0.100, 0.070)), 0.03)
        d = blend(d, tcap(q, (0, -0.85, 1.475), (0, -1.02, 1.405), 0.050, 0.031), 0.03)
        d = blend(d, ellipsoid(q, (0.030, -0.84, 1.445), (0.026, 0.060, 0.044)), 0.02)
        d = blend(d, ellipsoid(q, (0.050, -0.825, 1.530), (0.016, 0.034, 0.014)), 0.018)
        d = carve(d, ellipsoid(q, (0.066, -0.838, 1.505), (0.016, 0.022, 0.015)), 0.008)
        # Benene.
        d = blend(d, ellipsoid(q, (0.095, -0.36, 0.86), (0.075, 0.125, 0.185)), 0.035)
        d = blend(d, limb(q, f, ((0.075, 0.050), (0.046, 0.027), (0.026, 0.0215))), 0.035)
        d = blend(d, ellipsoid(q, (f[2][0], f[2][1] - 0.004, f[2][2]), (0.029, 0.031, 0.040)), 0.012)
        d = blend(d, ellipsoid(q, (0.105, 0.43, 0.83), (0.085, 0.165, 0.195)), 0.04)
        d = blend(d, limb(q, h, ((0.115, 0.070), (0.062, 0.030), (0.029, 0.023))), 0.035)
        d = blend(d, ellipsoid(q, (h[2][0], h[2][1] + 0.012, h[2][2]), (0.027, 0.036, 0.040)), 0.012)
        for t in (f[3], h[3]):
            d = blend(d, ellipsoid(q, (t[0], t[1] + 0.006, 0.085), (0.026, 0.030, 0.030)), 0.012)
        d = blend(d, tcap(q, (0, 0.64, 1.02), (0, 0.735, 0.90), 0.034, 0.022), 0.03)
        return np.maximum(d, 0.052 - q[..., 2])

    def nose(p):
        q = mirror(p)
        d = blend(ellipsoid(q, (0, -1.046, 1.400), (0.026, 0.022, 0.025)), ellipsoid(q, (0.013, -1.050, 1.404), (0.015, 0.020, 0.018)), 0.008)
        return carve(d, ellipsoid(q, (0.014, -1.071, 1.405), (0.0065, 0.010, 0.006)), 0.003)
    return {"pels": fur, "snude": nose, "hov": lambda p: np.minimum(cloven(mirror(p), f[3], 0.021), cloven(mirror(p), h[3], 0.021))}


def wolf_labels():
    f, h = M["front"], M["hind"]

    def fur(p):
        q = mirror(p)
        d = ellipsoid(q, (0, -0.20, 0.60), (0.125, 0.26, 0.195))
        d = blend(d, ellipsoid(q, (0, 0.13, 0.655), (0.110, 0.30, 0.135)), 0.07)
        d = blend(d, ellipsoid(q, (0, 0.38, 0.655), (0.112, 0.19, 0.140)), 0.06)
        d = blend(d, ellipsoid(q, (0, -0.24, 0.745), (0.085, 0.18, 0.075)), 0.06)
        # Kraven gør halsen tyk.
        d = blend(d, tcap(q, (0, -0.32, 0.67), (0, -0.55, 0.80), 0.148, 0.105), 0.06)
        d = blend(d, ellipsoid(q, (0, -0.635, 0.860), (0.095, 0.105, 0.088)), 0.035)
        d = blend(d, ellipsoid(q, (0.060, -0.635, 0.815), (0.050, 0.065, 0.060)), 0.03)
        d = blend(d, tcap(q, (0, -0.71, 0.840), (0, -0.885, 0.805), 0.062, 0.041), 0.035)
        d = blend(d, ellipsoid(q, (0.036, -0.715, 0.892), (0.022, 0.034, 0.014)), 0.016)
        d = carve(d, ellipsoid(q, (0.048, -0.735, 0.868), (0.018, 0.022, 0.014)), 0.008)
        d = blend(d, ellipsoid(q, (0.085, -0.28, 0.585), (0.060, 0.110, 0.150)), 0.03)
        d = blend(d, limb(q, f, ((0.070, 0.053), (0.049, 0.035), (0.034, 0.034))), 0.03)
        d = blend(d, ellipsoid(q, (0.085, 0.37, 0.575), (0.068, 0.140, 0.150)), 0.035)
        d = blend(d, limb(q, h, ((0.098, 0.066), (0.058, 0.032), (0.031, 0.032))), 0.03)
        for t in (f[3], h[3]):
            for k, (dx, dy) in enumerate(((-0.026, 0.0), (-0.009, -0.022), (0.009, -0.022), (0.026, 0.0))):
                d = blend(d, ellipsoid(q, (t[0] + dx, t[1] - 0.012 + dy, 0.024), (0.014, 0.034, 0.024)), 0.010)
        # Halen: tyk og busket på midten.
        a, b, c = (np.array((0, *t)) for t in M["tail"])
        d = blend(d, tcap(q, a - (0, 0.05, -0.01), a * 0.4 + b * 0.6, 0.040, 0.066), 0.03)
        d = blend(d, tcap(q, a * 0.4 + b * 0.6, b * 0.3 + c * 0.7, 0.066, 0.052), 0.03)
        d = blend(d, tcap(q, b * 0.3 + c * 0.7, c, 0.052, 0.018), 0.03)
        return floor(d, q)
    return {"pels": fur, "snude": lambda p: ellipsoid(p, (0, -0.921, 0.822), (0.025, 0.019, 0.020))}


def boar_labels():
    f, h = M["front"], M["hind"]
    fat = 0.92 if PIGLET else 1.0

    def fur(p):
        q = mirror(p)
        d = ellipsoid(q, (0, -0.16, 0.56), (0.185 * fat, 0.29, 0.255 * fat))
        d = blend(d, ellipsoid(q, (0, 0.16, 0.545), (0.180 * fat, 0.30, 0.205 * fat)), 0.08)
        d = blend(d, ellipsoid(q, (0, 0.40, 0.545), (0.150 * fat, 0.20, 0.175 * fat)), 0.07)
        if not PIGLET:
            d = blend(d, ellipsoid(q, (0, -0.20, 0.785), (0.060, 0.24, 0.085)), 0.07)
        # Hovedet er en kile, der går lige ud i kroppen uden hals.
        d = blend(d, tcap(q, (0, -0.32, 0.605), (0, -0.55, 0.575), 0.185 * fat, 0.125), 0.07)
        d = blend(d, tcap(q, (0, -0.58, 0.565), (0, -0.90, 0.440), 0.108, 0.052), 0.05)
        d = blend(d, ellipsoid(q, (0.062, -0.63, 0.505), (0.055, 0.095, 0.075)), 0.03)
        d = blend(d, ellipsoid(q, (0.055, -0.655, 0.635), (0.022, 0.045, 0.018)), 0.02)
        d = carve(d, ellipsoid(q, (0.092, -0.668, 0.592), (0.018, 0.022, 0.014)), 0.008)
        d = blend(d, ellipsoid(q, (0.118, -0.24, 0.49), (0.070, 0.125, 0.165)), 0.035)
        d = blend(d, limb(q, f, ((0.080, 0.058), (0.052, 0.032), (0.031, 0.026))), 0.03)
        d = blend(d, ellipsoid(q, (0.110, 0.37, 0.475), (0.075, 0.150, 0.155)), 0.04)
        d = blend(d, limb(q, h, ((0.098, 0.064), (0.056, 0.032), (0.030, 0.026))), 0.03)
        t = [np.array((0, *v)) for v in M["tail"]]
        d = blend(d, np.minimum(tcap(q, t[0] - (0, 0.03, 0), t[1], 0.020, 0.012), tcap(q, t[1], t[2], 0.012, 0.010)), 0.02)
        return np.maximum(d, 0.050 - q[..., 2])

    def disc(p):
        q = mirror(p)
        ax = np.array((0, -0.91, -0.40)) / np.linalg.norm((0.91, 0.40))
        c = np.array((0, -0.945, 0.425))
        along = (q - c) @ ax
        away = np.linalg.norm(q - c - along[..., None] * ax, axis=-1)
        d = np.maximum(away - 0.050, np.abs(along) - 0.020)
        return carve(d, ellipsoid(q, (0.019, -0.968, 0.417), (0.009, 0.014, 0.011)), 0.004)
    return {"pels": fur, "tryne": disc, "hov": lambda p: np.minimum(cloven(mirror(p), f[3], 0.024), cloven(mirror(p), h[3], 0.024))}


def badger_labels():
    f, h = M["front"], M["hind"]

    def fur(p):
        q = mirror(p)
        # Bred og flad: den er næsten lige så bred som høj, og bagkroppen er tungest.
        d = ellipsoid(q, (0, -0.10, 0.205), (0.125, 0.185, 0.105))
        d = blend(d, ellipsoid(q, (0, 0.10, 0.205), (0.150, 0.190, 0.115)), 0.06)
        d = blend(d, ellipsoid(q, (0, 0.235, 0.200), (0.125, 0.130, 0.100)), 0.05)
        d = blend(d, tcap(q, (0, -0.19, 0.225), (0, -0.315, 0.222), 0.090, 0.062), 0.05)
        # Hovedet: bredt over kinderne og en lang, lige snude.
        d = blend(d, ellipsoid(q, (0, -0.335, 0.222), (0.056, 0.062, 0.050)), 0.025)
        d = blend(d, ellipsoid(q, (0.034, -0.340, 0.205), (0.030, 0.045, 0.032)), 0.02)
        d = blend(d, tcap(q, (0, -0.375, 0.212), (0, -0.478, 0.178), 0.036, 0.021), 0.025)
        d = carve(d, ellipsoid(q, (0.033, -0.392, 0.222), (0.009, 0.012, 0.008)), 0.005)
        d = blend(d, ellipsoid(q, (0.080, -0.160, 0.165), (0.045, 0.070, 0.070)), 0.025)
        d = blend(d, limb(q, f, ((0.046, 0.038), (0.036, 0.028), (0.027, 0.025))), 0.02)
        d = blend(d, ellipsoid(q, (0.085, 0.215, 0.165), (0.055, 0.085, 0.075)), 0.03)
        d = blend(d, limb(q, h, ((0.056, 0.042), (0.038, 0.028), (0.026, 0.025))), 0.02)
        for t in (f[3], h[3]):
            d = blend(d, ellipsoid(q, (t[0], t[1] - 0.008, 0.018), (0.028, 0.036, 0.018)), 0.010)
        a, b, c = (np.array((0, *t)) for t in M["tail"])
        d = blend(d, tcap(q, a - (0, 0.05, 0), b, 0.045, 0.034), 0.03)
        d = blend(d, tcap(q, b, c, 0.034, 0.012), 0.02)
        return floor(d, q)
    return {"pels": fur, "snude": lambda p: ellipsoid(p, (0, -0.496, 0.176), (0.017, 0.013, 0.014))}


def shell(fig, name, base, tip, side, wide, bone, cup=0.35, n=8, m=6, sx=1):
    """Øre: et skålformet blad med for- og bagside."""
    base, tip = Vector(base), Vector(tip)
    up = tip - base
    side = Vector(side)
    side = (side - up.normalized() * side.dot(up.normalized())).normalized()
    out = side.cross(up.normalized()) * sx
    for inner in (0, 1):
        rows = []
        for j in range(n + 1):
            t = j / n
            w = wide * math.sin(math.pi * min(1.0, 0.20 + 0.80 * t)) ** 0.7 if t < 1 else 0.002
            rows.append([base + up * t + side * s * w + out * (wide * cup * (s * s - 0.6) - 0.004 * inner) for s in np.linspace(-1, 1, m + 1)])
        v, f = grid(rows)
        fig.add("øre_inde" if inner == 0 else "øre", v, f if (inner == 0) == (sx < 0) else [q[::-1] for q in f], bone)


def horn(fig, name, points, radii, bone, sides=7, n=10):
    path = curve(points, n)
    rr = [float(np.interp(i / n * (len(radii) - 1), range(len(radii)), radii)) for i in range(n + 1)]
    v, f = grid(tube(path, rr, sides))
    fig.add(name, v, f, bone)


def antlers(fig, sx):
    """Kronhjortens gevir: øjensprosse, issprosse, midtsprosse og en krone på fire spidser."""
    A = lambda *q: [(sx * x, y, z) for x, y, z in q]  # noqa: E731
    beam = A((0.036, -0.765, 1.555), (0.080, -0.715, 1.665), (0.185, -0.625, 1.840), (0.285, -0.600, 2.040), (0.300, -0.655, 2.240))
    horn(fig, "gevir", beam, (0.0215, 0.0195, 0.0180, 0.0165, 0.0150), "head", 8, 18)
    fig.ball("gevir", (sx * 0.037, -0.763, 1.560), 0.030, "head", 9, 5, (1, 1, 0.55))
    for pts, r in ((((0.046, -0.755, 1.590), (0.075, -0.860, 1.625), (0.105, -0.945, 1.735)), 0.0135),
                   (((0.082, -0.715, 1.675), (0.125, -0.800, 1.725), (0.165, -0.875, 1.835)), 0.0115),
                   (((0.205, -0.615, 1.880), (0.265, -0.705, 1.925), (0.315, -0.775, 2.035)), 0.0125),
                   (((0.300, -0.640, 2.205), (0.345, -0.735, 2.265), (0.350, -0.795, 2.365)), 0.0115),
                   (((0.300, -0.650, 2.225), (0.290, -0.650, 2.330), (0.250, -0.650, 2.430)), 0.0120),
                   (((0.298, -0.630, 2.180), (0.365, -0.580, 2.260), (0.390, -0.560, 2.365)), 0.0110)):
        horn(fig, "gevir", A(*pts), (r, r * 0.8, 0.002), "head", 6, 7)


def jaw_piece(fig, a, b, ra, rb, wide=1.0):
    a, b = np.array((0, *a)), np.array((0, *b))
    k = np.array((1 / wide, 1, 1))
    fig.solid("kæbe", {"kæbe": lambda p: tcap(p * k, a, b, ra, rb)}, np.minimum(a, b) - 0.09, np.maximum(a, b) + 0.09, 0.007, 420, "jaw")


def teeth(fig, x, y, z, slope, count, size, bone, up):
    for sx in (1, -1):
        for i in range(count):
            t = i / max(count - 1, 1)
            big = size * (2.1 if i == 0 else 0.8)
            p = Vector((sx * (x[0] + (x[1] - x[0]) * t), y[0] + (y[1] - y[0]) * t, z + slope * t))
            v, f = spike([p, p + Vector((0, -0.002, up * big * 0.6)), p + Vector((sx * 0.001, -0.001, up * big))], [big * 0.26, big * 0.2], 5)
            fig.add("tand", v, f, bone)


def animal():
    """Dyrets del i ét net: (figur, knogler til vægtene, formen til billederne)."""
    fig = Figure()
    if KIND == "deer":
        fig.solid("krop", deer_labels(), (-0.30, -1.12, -0.01), (0.30, 0.82, 1.62), 0.0085, 7200 if not STAG else 6600)
        jaw_piece(fig, *M["jaw"], 0.030, 0.019, 1.0)
        for sx in (1, -1):
            shell(fig, "øre", (sx * 0.050, -0.735, 1.560), (sx * 0.205, -0.690, 1.660), (sx * 0.25, -0.60, -0.55), 0.044, "ear_l" if sx > 0 else "ear_r", 0.55, sx=sx)
            fig.ball("øje", (sx * 0.0500, -0.838, 1.505), 0.0165, "head")
            if STAG:
                antlers(fig, sx)
        return fig, bone_fields(0.18, 0.10, 0.06, (0.075, 0.045, 0.03, 0.11, 0.06, 0.03))
    if KIND == "wolf":
        fig.solid("krop", wolf_labels(), (-0.24, -0.99, -0.01), (0.24, 0.88, 0.98), 0.0075, 7600)
        jaw_piece(fig, *M["jaw"], 0.032, 0.020, 1.05)
        teeth(fig, (0.021, 0.036), (-0.885, -0.755), 0.782, 0.020, 5, 0.016, "head", -1)
        teeth(fig, (0.016, 0.030), (-0.872, -0.755), 0.762, 0.022, 4, 0.013, "jaw", 1)
        for sx in (1, -1):
            shell(fig, "øre", (sx * 0.056, -0.605, 0.915), (sx * 0.092, -0.590, 1.045), (sx * 0.80, -0.55, 0), 0.042, "ear_l" if sx > 0 else "ear_r", 0.5, sx=sx)
            fig.ball("øje", (sx * 0.0440, -0.738, 0.872), 0.0135, "head")
        return fig, bone_fields(0.13, 0.11, 0.07, (0.06, 0.04, 0.03, 0.09, 0.05, 0.03))
    if KIND == "badger":
        fig.solid("krop", badger_labels(), (-0.20, -0.53, -0.005), (0.20, 0.50, 0.34), 0.0045, 5600)
        jaw_piece(fig, *M["jaw"], 0.021, 0.012, 1.1)
        # Kun hjørnetænderne: mindre tænder ville smelte sammen, når nettet renses.
        teeth(fig, (0.0125, 0.0125), (-0.468, -0.468), 0.167, 0, 1, 0.008, "head", -1)
        teeth(fig, (0.0085, 0.0085), (-0.458, -0.458), 0.156, 0, 1, 0.007, "jaw", 1)
        for sx in (1, -1):
            shell(fig, "øre", (sx * 0.045, -0.318, 0.250), (sx * 0.060, -0.312, 0.290), (sx * 0.85, -0.45, 0), 0.020, "ear_l" if sx > 0 else "ear_r", 0.5, sx=sx)
            fig.ball("øje", (sx * 0.0315, -0.3924, 0.2238), 0.0072, "head")
            # Gravekløerne: lange på forpoterne, korte på bagpoterne.
            for leg, size, bone in ((M["front"], 1.0, "frontpaw"), (M["hind"], 0.55, "hindfoot")):
                x, y, _ = leg[3]
                for k in range(5):
                    dx = (k - 2) * 0.0105
                    root = Vector((sx * (x + dx), y - 0.038 + abs(k - 2) * 0.004, 0.016))
                    v, f = spike([root, root + Vector((0, -0.016 * size, 0.001)), root + Vector((0, -0.030 * size, -0.012))], [0.0046, 0.0036], 5)
                    fig.add("klo", v, f, f"{bone}_{'l' if sx > 0 else 'r'}")
        return fig, bone_fields(0.11, 0.07, 0.045, (0.04, 0.03, 0.025, 0.05, 0.035, 0.025))
    fig.solid("krop", boar_labels(), (-0.27, -1.00, -0.01), (0.27, 0.72, 0.92), 0.0080, 6800 if not PIGLET else 4600)
    jaw_piece(fig, *M["jaw"], 0.050, 0.030, 1.0)
    for sx in (1, -1):
        e = 0.85 if PIGLET else 1.0
        shell(fig, "øre", (sx * 0.085, -0.545, 0.690), (sx * (0.085 + 0.065 * e), -0.545, 0.690 + 0.135 * e), (sx * 0.75, -0.62, -0.1), 0.050 * e, "ear_l" if sx > 0 else "ear_r", 0.45, sx=sx)
        fig.ball("øje", (sx * 0.0800, -0.668, 0.592), 0.0140, "head")
        if not PIGLET:
            horn(fig, "tand", [(sx * 0.046, -0.845, 0.420), (sx * 0.084, -0.868, 0.445), (sx * 0.098, -0.862, 0.500), (sx * 0.080, -0.835, 0.548)], (0.0130, 0.0125, 0.0095, 0.001), "jaw", 7, 9)
            horn(fig, "tand", [(sx * 0.050, -0.815, 0.455), (sx * 0.078, -0.822, 0.462), (sx * 0.084, -0.815, 0.492)], (0.0105, 0.0095, 0.002), "head", 6, 5)
    if PIGLET:
        # Grislingen har en kort snude: alt foran øjnene trykkes sammen.
        for v in fig.verts:
            v.y = min(v.y, -0.60) * 0.66 - 0.60 * 0.34 if v.y < -0.60 else v.y
        long = lambda p: np.stack([p[:, 0], np.where(p[:, 1] < -0.60, (p[:, 1] + 0.204) / 0.66, p[:, 1]), p[:, 2]], -1)  # noqa: E731
        fig.fields = [f and {k: (lambda p, g=g: g(long(p))) for k, g in f.items()} for f in fig.fields]
    return fig, bone_fields(0.19, 0.17, 0.09, (0.075, 0.05, 0.03, 0.095, 0.055, 0.03))


# --- Farver -----------------------------------------------------------------------------------------

EYE = {"deer": ((0.045, 0.025, 0.015), 0.0), "wolf": ((0.80, 0.52, 0.10), 0.30), "boar": ((0.09, 0.045, 0.02), 0.0), "badger": ((0.05, 0.03, 0.02), 0.0)}
WOLF = {
    "wolf": dict(back=(0.20, 0.18, 0.165), side=(0.43, 0.385, 0.33), belly=(0.68, 0.63, 0.55), tip=(0.60, 0.53, 0.44)),
    "wolf_winter": dict(back=(0.52, 0.53, 0.55), side=(0.74, 0.74, 0.73), belly=(0.90, 0.89, 0.86), tip=(0.92, 0.92, 0.90)),
    "wolf_dark": dict(back=(0.065, 0.06, 0.06), side=(0.135, 0.12, 0.11), belly=(0.24, 0.21, 0.19), tip=(0.30, 0.26, 0.225)),
}


def coat(p, n):
    """Pelsens farve i punkterne p med normalerne n."""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    N = lambda f, o, off: noise3(p, f, o, off)  # noqa: E731
    fine, blotch = grain(p, 95, 40.0), N(7, 3, 50.0)
    if KIND == "deer":
        base = np.array((0.335, 0.205, 0.120)) if STAG else np.array((0.430, 0.265, 0.150))
        c = mix(base * 0.78, base * 1.15, smoothstep(0.35, 0.65, 0.5 * fine + 0.5 * blotch))
        c = mix(c, base * 0.50, np.exp(-(x / 0.030) ** 2) * smoothstep(0.98, 1.06, z) * (y > -0.5) * 0.85)                     # ål på ryggen
        c = mix(c, (0.70, 0.60, 0.47), smoothstep(-0.25, -0.80, n[:, 2]) * (z > 0.62) * (y > -0.28) * 0.75)                      # bugen
        rump = smoothstep(0.56, 0.62, y - 0.10 * smoothstep(0.05, 0.16, x)) * smoothstep(0.74, 0.86, z)
        c = mix(c, (0.82, 0.71, 0.53), rump * 0.9)                                                                              # spejlet
        c = mix(c, base * 0.72, smoothstep(0.62, 0.40, z) * 0.7)
        c = mix(c, (0.56, 0.45, 0.33), smoothstep(-0.80, -0.92, y) * smoothstep(1.47, 1.43, z) * 0.6)
        c = mix(c, base * 0.62, smoothstep(-0.86, -1.0, y) * smoothstep(1.42, 1.45, z) * 0.6)
        if STAG:
            c = mix(c, np.array((0.205, 0.120, 0.070)), smoothstep(-0.34, -0.48, y) * smoothstep(-0.80, -0.70, y) * smoothstep(0.80, 0.90, z) * 0.75)
        return c, fine
    if KIND == "wolf":
        w = WOLF[MODEL]
        up = smoothstep(-0.55, 0.75, n[:, 2] + 0.55 * (blotch - 0.5) + 0.25 * (fine - 0.5))
        c = mix(w["belly"], w["side"], smoothstep(0.02, 0.42, up))
        c = mix(c, w["back"], smoothstep(0.50, 0.92, up) * smoothstep(0.44, 0.60, z))
        c = mix(c, w["belly"], smoothstep(0.40, 0.24, z) * (y < 0.60) * 0.75)                                                   # lyse ben
        face = smoothstep(-0.60, -0.66, y)
        c = mix(c, w["belly"], face * smoothstep(0.835, 0.80, z) * 0.95)                                                       # kinder og hage
        c = mix(c, w["back"], face * smoothstep(0.84, 0.88, z) * np.exp(-(x / 0.05) ** 2) * 0.65)                               # panden
        c = mix(c, w["back"], smoothstep(0.76, 0.80, y) * smoothstep(0.45, 0.40, z) * 0.9)                                      # halespidsen
        return c * (0.72 + 0.56 * fine)[:, None], fine
    if KIND == "badger":
        # Stålgrå ryg med lyse hårspidser, sort bug og sorte ben; hvidt hoved med en sort stribe gennem hvert øje.
        c = mix((0.235, 0.225, 0.215), (0.47, 0.455, 0.43), smoothstep(0.34, 0.68, 0.65 * fine + 0.35 * blotch))
        black = np.array((0.040, 0.036, 0.034))
        c = mix(c, black, np.maximum(smoothstep(0.165, 0.125, z + 0.02 * (blotch - 0.5)), smoothstep(-0.25, -0.70, n[:, 2]) * (z < 0.20)) * (y < 0.34))
        face = smoothstep(-0.235, -0.275, y)
        white = np.array((0.86, 0.83, 0.77))
        # Striben måles som en vinkel om hovedets akse: hvid isse, sort over øje og øre, hvid kind og sort strube.
        axis = np.interp(-y, (0.24, 0.335, 0.39, 0.478), (0.222, 0.212, 0.200, 0.174))
        turn = np.degrees(np.arctan2(x, z - axis)) + 6 * (fine - 0.5)
        stripe = smoothstep(24, 32, turn) * smoothstep(84, 76, turn)
        throat = smoothstep(128, 140, turn) * smoothstep(-0.44, -0.40, y)
        head = mix(np.broadcast_to(white, c.shape), black, np.maximum(stripe, throat))
        c = mix(c, head, face)
        c = mix(c, (0.62, 0.59, 0.53), smoothstep(0.34, 0.38, y) * 0.7)
        return c * (0.80 + 0.40 * fine)[:, None], fine
    if PIGLET:
        base = mix((0.36, 0.215, 0.115), (0.52, 0.33, 0.18), smoothstep(0.35, 0.65, 0.5 * fine + 0.5 * blotch))
        # Striberne løber langs siden: vinklen om kroppens akse afgør, hvilken stribe der er tale om.
        a = np.arctan2(x, z - 0.52) + 0.05 * (blotch - 0.5)
        stripe = smoothstep(0.35, 0.62, np.cos(a * 2 * math.pi / 0.52)) * smoothstep(1.9, 1.5, a) * smoothstep(-0.50, -0.40, y) * (z > 0.44)
        c = mix(base, (0.80, 0.68, 0.47), stripe * 0.9)
        return mix(c, (0.62, 0.48, 0.33), smoothstep(-0.2, -0.8, n[:, 2]) * 0.7), fine
    c = mix((0.105, 0.080, 0.062), (0.26, 0.205, 0.155), smoothstep(0.38, 0.66, 0.6 * fine + 0.4 * blotch))
    c = mix(c, (0.42, 0.355, 0.27), smoothstep(0.62, 0.78, fine) * 0.5)
    c = mix(c, (0.055, 0.042, 0.036), smoothstep(0.34, 0.16, z) * 0.85)
    c = mix(c, (0.40, 0.345, 0.275), smoothstep(-0.62, -0.72, y) * smoothstep(0.56, 0.47, z) * 0.55)
    return mix(c, (0.075, 0.055, 0.045), np.exp(-(x / 0.05) ** 2) * smoothstep(0.70, 0.80, z) * 0.7), fine


def brush(p, n, lab):
    c, h = coat(p, n)
    h = h * 2.2
    for name, color, bump_ in (("snude", (0.045, 0.038, 0.036), 0.6), ("tryne", (0.29, 0.195, 0.17), 0.8), ("hov", (0.075, 0.062, 0.052), 0.5),
                               ("tand", (0.82, 0.74, 0.56), 0.2), ("klo", (0.42, 0.37, 0.30), 0.3), ("gevir", (0.36, 0.26, 0.165), 1.2), ("øre_inde", (0.60, 0.46, 0.36), 0.5)):
        on = lab == name
        if not on.any():
            continue
        q = p[on]
        g = noise3(q, 60, 3, 71.0)
        cc = np.array(color, np.float32)[None] * (0.72 + 0.56 * g)[:, None]
        if name == "gevir":
            # Perlet og mørk ved roden, slidte og lyse spidser.
            tip = np.maximum(smoothstep(2.24, 2.42, q[:, 2]), smoothstep(-0.80, -0.92, q[:, 1]))
            cc = mix(cc, (0.80, 0.72, 0.56), tip * 0.85)
            g = noise3(q, 150, 2, 75.0)
        if name == "øre_inde" and KIND == "wolf":
            cc = cc * (0.6 if MODEL == "wolf_dark" else 1.0)
        if name in ("øre", "øre_inde") and KIND == "badger":
            # Sorte ører med en hvid kant.
            cc = mix(cc * 0.12, (0.85, 0.82, 0.76), smoothstep(0.278, 0.286, q[:, 2]))
        if name == "øre_inde" and KIND == "boar":
            cc = cc * 0.55
        c[on], h[on] = cc, g * bump_
    eye = lab == "øje"
    if eye.any():
        q = p[eye]
        side = np.sign(q[:, 0])
        c0 = np.array([q[side > 0].mean(0), q[side < 0].mean(0)])[(side < 0).astype(int)]
        look = np.stack([side * 0.80, np.full(len(q), -0.55), np.full(len(q), 0.18)], -1)
        look /= np.linalg.norm(look, axis=1, keepdims=True)
        d = q - c0
        a = (d / np.linalg.norm(d, axis=1, keepdims=True) * look).sum(1)
        iris = mix((0.03, 0.02, 0.015), EYE[KIND][0], smoothstep(0.62, 0.70, a))
        c[eye], h[eye] = mix(iris, (0.008, 0.006, 0.006), smoothstep(0.90, 0.93, a)), 0.5
    return c, h


def glow(p, n, lab):
    out = np.zeros((len(p), 3), np.float32)
    on = lab == "øje"
    out[on] = np.array(EYE[KIND][0]) * EYE[KIND][1] * 0.35
    return out


# --- Pels --------------------------------------------------------------------------------------------

def fur_rule(p, n, rnd):
    x, y, z = abs(p[0]), p[1], p[2]
    # Ørerne har kort hår.
    if y < M["ear"][1] + 0.10 and z > M["ear"][2] - 0.02:
        return None
    back = (rnd.normal(0, 0.1), 1.0, -0.45)
    if KIND == "deer":
        if y > 0.60 and z > 0.86:
            return 0.055, 0.016, 0.35, (0, 0.4, -1)
        if STAG and -0.72 < y < -0.32 and 0.72 < z < 1.42:
            under = 1.0 if n.y < 0.2 else 0.65
            return 0.135 * under, 0.024, 0.30, (0, 0.30, -1)
        return (0.045, 0.015, 0.25, back) if rnd.random() < 0.22 and z > 0.80 and -0.40 < y < 0.6 and n.z > -0.3 else None
    if KIND == "wolf":
        if y < -0.66 or z < 0.40 and y < 0.58:
            return None
        if y > 0.52:
            return 0.105, 0.024, 0.40, (0, 0.55, -1)
        if y < -0.28:
            return 0.115, 0.026, 0.42, (0, 0.8, -0.75)
        ridge = n.z > 0.75
        return (0.085 if ridge else 0.075), 0.022, 0.38 if ridge else 0.26, back
    if KIND == "badger":
        if y < -0.25 or z < 0.13:
            return None
        if y > 0.36:
            return 0.055, 0.014, 0.30, (0, 0.6, -0.8)
        return 0.052, 0.013, 0.22, (rnd.normal(0, 0.1), 1.0, -0.55)
    if PIGLET:
        return (0.035, 0.012, 0.3, back) if z > 0.42 and y > -0.5 else None
    if y < -0.60 or z < 0.36:
        return None
    if x < 0.055 and n.z > 0.5 and y < 0.30:
        return 0.135 * (1 if y < 0.05 else 0.75), 0.018, 1.10, (0, 0.8, 0.0)           # børsterne på ryggen
    return 0.072, 0.015, 0.30, back


# --- Bevægelse ------------------------------------------------------------------------------------------

_bear_state = bear.apply_state


def set_leg(upper, lower, paw, fy, fz, flex):
    """Foden sættes (fy, fz) fra sin plads på gulvet, mellemfoden hælder `flex` grader, og de to øverste led regnes ud."""
    a = arm()
    joint = lambda b: a.pose.bones[b].matrix.to_translation()  # noqa: E731
    bone = a.data.bones[paw]
    toe = bone.tail_local
    turn = Matrix.Rotation(math.radians(flex), 3, "X")
    target = toe + Vector((0, fy, fz)) + turn @ (bone.head_local - toe)
    s, e, p = joint(upper), joint(lower), joint(paw)
    flat = lambda q: Vector((q.y, q.z))  # noqa: E731
    l1, l2 = (flat(e) - flat(s)).length, (flat(p) - flat(e)).length
    way = flat(target) - flat(s)
    dist = max(abs(l1 - l2) + 0.004, min(l1 + l2 - 0.002, way.length))
    side = 1 if upper.startswith("upperarm") else -1
    bend = math.acos(max(-1.0, min(1.0, (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist))))
    want, have = math.atan2(way.y, way.x) + side * bend, math.atan2(e.z - s.z, e.y - s.y)
    bear.rot_about(upper, math.degrees(want - have), "X")
    e, p = joint(lower), joint(paw)
    want, have = math.atan2(target.z - e.z, target.y - e.y), math.atan2(p.z - e.z, p.y - e.y)
    bear.rot_about(lower, math.degrees(want - have), "X")
    a.pose.bones[paw].matrix = Matrix.Translation(joint(paw)) @ (turn @ bone.matrix_local.to_3x3()).to_4x4()
    bpy.context.view_layer.update()


def apply_state(st):
    _bear_state({**st, **{key: (0.0, 0.0, 0.0, 0.0) for key, *_ in bear.LEGS}})
    hips = arm().pose.bones["hips"]
    across = (hips.matrix @ hips.bone.matrix_local.inverted()).to_3x3() @ Vector((1, 0, 0))
    for key, upper, lower, paw in bear.LEGS:
        one, two, flex, _ = st[key]
        if st["limp"]:
            for bone, deg in ((upper, one), (lower, two), (paw, flex)):
                bear.rot_about(bone, deg, across)
        else:
            set_leg(upper, lower, paw, one, two, flex)
    bear.rot_about("tail", st["wag"], "Z")
    bear.rot_about("tail_02", st["wag"] * 0.8, "Z")
    bear.rot_about("tail_02", st["tail"] * 0.5, "X")


def state(**values):
    s = bear.default_state()
    s.update(wag=0.0, limp=False)
    s.update(values)
    return s


# Skridtets mål for hver art: rækkevidde i gang og løb, løft, hop i galop og hvor meget kroppen vipper.
GAIT = {"deer": dict(walk=0.19, run=0.40, lift=0.12, leap=0.085, pitch=7), "wolf": dict(walk=0.16, run=0.33, lift=0.075, leap=0.045, pitch=7),
        "boar": dict(walk=0.105, run=0.205, lift=0.055, leap=0.028, pitch=5),
        "badger": dict(walk=0.052, run=0.095, lift=0.026, leap=0.016, pitch=5)}
G = GAIT.get(KIND)
HEIGHT = M["hips"][1] if M else 0.1


def stride(p, reach, stance, lift, fold, front):
    """Fodens vej i et skridt: hen ad gulvet bagud og i en bue frem. Mellemfoden hælder med og foldes i luften."""
    p %= 1.0
    if p < stance:
        y = -reach + 2 * reach * p / stance
        return (y, 0.0, 16 * y / reach * (0.6 if front else 1.0), 0.0)
    u = (p - stance) / (1 - stance)
    y = reach - 2 * reach * bear.smooth(u)
    return (y, lift * math.sin(math.pi * u) ** 0.8, 16 * y / reach * (0.6 if front else 1.0) + fold * math.sin(math.pi * min(1, u * 1.15)), 0.0)


def clip_idle(t):
    """Hjorten og svinet går med hovedet nede og ser op en gang; ulven vejrer."""
    w = 2 * math.pi * t
    breath = 0.004 * math.sin(3 * w)
    if KIND == "wolf":
        return state(dz=breath, bend=1.2 * math.sin(3 * w), neck=5 - 9 * max(0, math.sin(w)), head_pitch=3 - 7 * max(0, math.sin(w)) + 1.5 * math.sin(9 * w) * (math.sin(w) > 0),
                     head_yaw=20 * math.sin(w - 0.6), ears=7 * math.sin(5 * w) * (math.sin(w) < 0), jaw=2 * math.sin(3 * w), wag=7 * math.sin(2 * w))
    # Nede i den midterste halvdel af klippet.
    down = bear.smooth((t - 0.12) / 0.16) * (1 - bear.smooth((t - 0.70) / 0.14))
    chew = max(0.0, math.sin(10 * w))
    if KIND == "deer":
        s = state(dz=breath - 0.05 * down, bend=13 * down, neck=72 * down, head_pitch=-6 * down + 3 * math.sin(4 * w) * down, jaw=6 * chew, head_yaw=17 * math.sin(w * 2) * (1 - down),
                  ears=14 * math.sin(7 * w) * (1 - down) * (math.sin(w) > 0), wag=16 * math.sin(6 * w) * max(0, math.sin(2 * w)))
        for side, k in (("l", -0.10), ("r", 0.07)):
            s[f"frontleg_{side}"] = (k * down, 0.0, 0.0, 0.0)
        return s
    return state(dz=breath, neck=16 * down, head_pitch=11 * down + 5 * math.sin(5 * w) * down, head_yaw=13 * math.sin(3 * w) * (0.4 + 0.6 * down), jaw=5 * chew,
                 ears=12 * math.sin(6 * w), wag=25 * math.sin(5 * w))


def clip_walk(t):
    w = 2 * math.pi * t
    s = state(dz=0.008 * math.sin(2 * w + 0.5) * HEIGHT, side=2.0 * math.sin(w), roll=1.2 * math.sin(w), head_yaw=-2 * math.sin(w), neck=3.0 * math.sin(2 * w) + (6 if KIND == "wolf" else 2),
              wag=6 * math.sin(w), ears=3 * math.sin(2 * w))
    for key, ph in (("hindleg_l", 0.0), ("frontleg_l", 0.25), ("hindleg_r", 0.5), ("frontleg_r", 0.75)):
        front = key.startswith("front")
        s[key] = stride(t - ph, G["walk"], 0.62, G["lift"] * 0.65, 38 if front else 22, front)
    return s


def clip_run(t):
    """Galop: samlet under kroppen, afsæt og strakt i svævet. Hjorten springer højest."""
    w = 2 * math.pi * t
    s = state(dz=G["leap"] * math.sin(w) + G["leap"] * 0.25, pitch=G["pitch"] * math.sin(w + 0.7), bend=-7 * math.sin(w), neck=(-6 if KIND == "deer" else 8) + 6 * math.sin(w + 1.2),
              head_pitch=-4 * math.sin(w + 1.0) + (8 if KIND == "deer" else -4), ears=-18, jaw=9 if KIND == "wolf" else 0, tail=(38 if KIND == "deer" else 26) + 6 * math.sin(w), wag=3 * math.sin(w))
    for key, ph in (("frontleg_l", 0.0), ("frontleg_r", 0.12), ("hindleg_l", 0.50), ("hindleg_r", 0.60)):
        front = key.startswith("front")
        s[key] = stride(t - ph, G["run"], 0.36, G["lift"], 62 if front else 34, front)
    return s


def clip_attack(t):
    up, down = bear.smooth, lambda a, b: 1 - bear.smooth((t - a) / b)
    gather = up(t / 0.28) * down(0.30, 0.14)
    go = up((t - 0.30) / 0.15) * down(0.56, 0.40)
    if KIND == "deer" and not STAG:
        # Hinden rejser sig og slår med forhovene.
        rise = up(t / 0.36) * down(0.50, 0.22)
        kick = math.sin(math.pi * max(0, min(1, (t - 0.24) / 0.34)) * 3) * rise
        s = state(pitch=-30 * rise, dz=0.05 * rise, dy=0.10 * rise, neck=12 * rise, head_pitch=14 * rise, ears=-22 * up(t / 0.2) * down(0.8, 0.2), tail=30 * rise)
        for side, k in (("l", 1), ("r", -1)):
            s[f"frontleg_{side}"] = (-0.30 * rise - 0.13 * k * kick, 0.52 * rise + 0.12 * k * kick, 55 * rise - 35 * k * kick, 0.0)
        return s
    if KIND == "deer":
        # Kronhjorten sænker geviret, støder frem og flår opad.
        toss = up((t - 0.50) / 0.10) * down(0.64, 0.28)
        s = state(dy=0.10 * gather - 0.26 * go, dz=-0.05 * gather - 0.03 * go, pitch=4 * gather + 6 * go - 7 * toss, bend=10 * gather + 10 * go - 8 * toss, neck=46 * up(t / 0.30) * down(0.52, 0.30) - 14 * toss,
                  head_pitch=38 * up(t / 0.30) * down(0.52, 0.22) - 10 * toss, head_yaw=9 * math.sin(26 * t) * go, ears=-20 * go, tail=25 * go)
    elif KIND == "boar":
        toss = up((t - 0.42) / 0.09) * down(0.56, 0.30)
        s = state(dy=0.07 * gather - 0.24 * go, dz=-0.03 * gather, pitch=5 * gather - 5 * toss, neck=17 * up(t / 0.25) * down(0.40, 0.12) - 24 * toss, head_pitch=14 * up(t / 0.25) * down(0.40, 0.12) - 22 * toss,
                  head_yaw=22 * toss, jaw=16 * up((t - 0.25) / 0.15) * down(0.75, 0.2), ears=-16 * go, tail=35 * go)
    else:
        bite = up((t - 0.46) / 0.07) * down(0.64, 0.25)
        s = state(pitch=6 * gather - 13 * go + 9 * bite, dy=0.12 * gather - 0.30 * go, dz=-0.055 * gather + 0.03 * go, neck=8 * gather - 14 * go + 22 * bite, head_pitch=-12 * go + 14 * bite,
                  head_yaw=11 * bite * math.sin(t * 45), jaw=38 * up((t - 0.24) / 0.14) * (1 - 0.85 * up((t - 0.48) / 0.05)), ears=-26 * up(t / 0.15) * down(0.8, 0.2), tail=18 * go)
        for side, k in (("l", 1.0), ("r", 0.75)):
            s[f"frontleg_{side}"] = (-0.30 * go * k * (1 - 0.4 * bite), 0.13 * go * (1 - bite) * k, 25 * go * (1 - bite), 0.0)
        return s
    for side, k in (("l", 1.0), ("r", 0.55)):
        s[f"frontleg_{side}"] = (-0.22 * go * k, 0.05 * math.sin(math.pi * min(1, max(0, (t - 0.28) / 0.2))) * k, 0.0, 0.0)
    return s


def clip_hit(t):
    k = math.sin(math.pi * t) ** 0.8
    s = state(pitch=-3 * k, dy=0.05 * k, dz=-0.03 * HEIGHT * k, neck=-9 * k, head_pitch=-10 * k, head_yaw=20 * k, jaw=14 * k, ears=-22 * k, side=-5 * k, tail=12 * k, wag=14 * k)
    s["frontleg_l"] = (0.02 * k, 0.05 * k * HEIGHT, 18 * k, 0.0)
    return s


def clip_death(t):
    """Forbenene giver efter, dyret vælter om på siden, og benene strækker sig og falder til ro."""
    up = bear.smooth
    buckle, tip = up(t / 0.30), up((t - 0.22) / 0.42)
    settle = max(0.0, 1 - abs(t - 0.74) / 0.12) * math.sin(t * 50)
    drop = 0.20 * HEIGHT * buckle * (1 - tip)
    s = state(roll=88 * tip, roll_pivot_x=0.0, dz=-drop, pitch=7 * buckle * (1 - tip), neck=(24 if KIND == "deer" else 8) * tip + 10 * buckle * (1 - tip), head_pitch=8 * tip + 2 * settle,
              jaw=13 * up((t - 0.5) / 0.2), ears=-12 * buckle, tail=-6 * tip, limp=tip > 0)
    s["fall"] = tip
    if tip > 0:
        for key, *_ in bear.LEGS:
            front, left = key.startswith("front"), key.endswith("_l")
            s[key] = (((-20 if front else 16) + (10 if left else -8)) * tip + 5 * settle, (26 if front else -14) * tip, (30 if front else 22) * tip, 0.0)
    return s


def apply_fall(st):
    """Som apply_state, men et dyr, der falder, sænkes, så det rører gulvet med siden og hverken svæver eller synker i."""
    apply_state(st)
    if not st.get("fall"):
        return
    hips = arm().pose.bones["hips"].matrix.to_translation()
    bear.move("hips", Vector((-hips.x * st["fall"] * 0.5, 0, 0)))
    settle_on_floor()


def settle_on_floor():
    """Flytter figuren op eller ned, så dens laveste punkt rører gulvet."""
    ev = bpy.data.objects["Krop"].evaluated_get(bpy.context.evaluated_depsgraph_get())
    co = np.empty(len(ev.data.vertices) * 3, np.float32)
    ev.data.vertices.foreach_get("co", co)
    bear.move("hips", Vector((0, 0, 0.004 - float(np.percentile(co[2::3], 0.3)))))


def body_clips():
    n = {"deer": (96, 26, 14, 26, 10, 30), "wolf": (84, 24, 11, 22, 9, 28), "boar": (90, 20, 11, 22, 9, 28), "badger": (90, 18, 10, 20, 9, 26)}[KIND]
    fns = (clip_idle, clip_walk, clip_run, clip_attack, clip_hit, clip_death)
    return tuple((name, k, fn, i < 3) for i, (name, k, fn) in enumerate(zip(bear.CLIP_NAMES, n, fns)))


# --- Slangen -----------------------------------------------------------------------------------------

LINKS, LONG = 16, 1.90        # led i kroppen og længden i meter
STEP = LONG / LINKS
MID = 7                       # hoften sidder i led 7 (talt fra hovedet)
SNAKES = {
    # Grundfarve, siksak, bug, øje.
    "viper": ((0.47, 0.40, 0.28), (0.115, 0.080, 0.055), (0.30, 0.27, 0.23), (0.66, 0.36, 0.09)),
    "viper_black": ((0.085, 0.085, 0.095), (0.035, 0.035, 0.040), (0.16, 0.16, 0.17), (0.70, 0.38, 0.09)),
    "viper_copper": ((0.60, 0.295, 0.125), (0.27, 0.085, 0.040), (0.66, 0.48, 0.30), (0.85, 0.55, 0.08)),
}


def snake_y(k):
    return -LONG * 0.45 + k * STEP


def snake_bones():
    """hips er midten; kæden n_* løber frem til hovedet og t_* bagud, så bugtningerne ikke flytter dyret."""
    z = 0.045
    P = lambda k: Vector((0, snake_y(k), z))  # noqa: E731
    bones = [("root", None, Vector((0, 0, 0)), Vector((0, 0, 0.2))), ("hips", "root", P(MID), P(MID + 1))]
    last = "hips"
    for k in range(MID - 1, 0, -1):
        bones.append((f"n_{k:02}", last, P(k + 1), P(k)))
        last = f"n_{k:02}"
    bones += [("head", last, P(1), P(0) + Vector((0, -0.04, 0))), ("jaw", "head", Vector((0, snake_y(0.55), z - 0.010)), Vector((0, snake_y(0) - 0.03, z - 0.016))),
              ("tongue", "head", Vector((0, snake_y(0) + 0.02, z - 0.008)), Vector((0, snake_y(0) - 0.04, z - 0.008)))]
    last = "hips"
    for k in range(MID + 1, LINKS):
        bones.append((f"t_{k:02}", last, P(k), P(k + 1)))
        last = f"t_{k:02}"
    return bones


def snake_figure():
    """Kroppen er et rør med ringe fra snude til halespids; hovedet er bredt og trekantet som hugormens."""
    s = np.array([0.0, 0.004, 0.012, 0.022, 0.036, 0.052, 0.068, 0.082, 0.098, 0.125, 0.18, 0.28, 0.45, 0.65, 0.95, 1.25, 1.50, 1.68, 1.80, 1.87, 1.90])
    wide = np.array([0.004, 0.016, 0.022, 0.026, 0.032, 0.041, 0.047, 0.045, 0.034, 0.025, 0.028, 0.036, 0.046, 0.052, 0.053, 0.046, 0.034, 0.022, 0.012, 0.006, 0.001])
    high = np.array([0.003, 0.010, 0.014, 0.018, 0.022, 0.025, 0.026, 0.025, 0.022, 0.021, 0.025, 0.033, 0.042, 0.047, 0.047, 0.041, 0.031, 0.020, 0.011, 0.005, 0.001])
    at = np.concatenate([np.linspace(0, 0.13, 16), np.linspace(0.13, 1.90, 74)[1:]])
    around = 16
    rows = []
    front = snake_y(0) - 0.04
    for q in at:
        w, h = np.interp(q, s, wide), np.interp(q, s, high)
        ring = []
        for j in range(around + 1):
            a = 2 * math.pi * j / around
            x, z = math.sin(a) * w, -math.cos(a) * h
            # Flad bug og en let kant langs ryggen.
            z = max(z, -h * 0.72) + (0.10 * h * max(0, math.cos(a - math.pi)) ** 6)
            ring.append(Vector((x, front + q * (LONG + 0.04) / LONG, 0.045 + z)))
        rows.append(ring)
    return rows, at


def snake_paint(rows, at, name):
    base, dark, belly, eye = SNAKES[MODEL]
    h, w = 1024, 1024
    # Teksturen er foldet i to baner på langs: hovedets halvdel øverst, halens nederst.
    s = np.concatenate([np.tile(np.linspace(0, 0.95, w), (h // 2, 1)), np.tile(np.linspace(0.95, 1.90, w), (h // 2, 1))], 0)
    u = np.tile(np.linspace(0, 1, h // 2)[:, None], (2, w))
    side = np.abs(u - 0.5) * 2                                            # 0 på ryggen, 1 under bugen
    # Skæl: et skævt net af ruder, der er skiftet en halv for hver række.
    row = s / 0.0105
    col = u * 34 + 0.5 * (np.floor(row) % 2)
    fr, fc = row % 1 - 0.5, col % 1 - 0.5
    scale = np.clip(1 - (np.abs(fr) * 1.15 + np.abs(fc) * 1.15), 0, 1)
    tone = noise3(np.stack([np.floor(row).ravel(), np.floor(col).ravel(), np.zeros(h * w)], -1).astype(np.float32), 0.73, 1, 9.0).reshape(h, w)
    c = np.array(base, np.float32) * (0.72 + 0.42 * smoothstep(0.0, 0.55, scale) + 0.30 * (tone - 0.5))[..., None]
    zig = 0.085 * (2 * np.abs((s / 0.092) % 1 - 0.5) * 2 - 1)
    body = smoothstep(0.10, 0.16, s)
    band = smoothstep(0.155, 0.125, np.abs((u - 0.5) * 2 - zig * 1.5)) * body
    spots = smoothstep(0.052, 0.036, np.hypot((side - 0.52), (((s + 0.023) / 0.046) % 1 - 0.5) * 0.10)) * body
    c = mix(c, np.array(dark) * (0.75 + 0.5 * scale[..., None]), np.maximum(band, spots * 0.85) * 0.93)
    c = mix(c, np.array(belly) * (0.8 + 0.25 * (np.abs((s / 0.021) % 1 - 0.5) > 0.06))[..., None], smoothstep(0.72, 0.80, side))
    # Hovedet: mørkt V i nakken og en streg bag øjet.
    vee = smoothstep(0.010, 0.005, np.abs(np.abs(u - 0.5) * 0.30 - (s - 0.062) * 0.42)) * (s > 0.062) * (s < 0.12)
    streak = smoothstep(0.045, 0.025, np.abs(side - 0.46)) * smoothstep(0.040, 0.048, s) * smoothstep(0.13, 0.11, s)
    c = mix(c, dark, np.maximum(vee, streak) * 0.9)
    height = smoothstep(0, 0.6, scale) * 3.0 * smoothstep(0.80, 0.72, side)
    # Øje, mund og tunge males på et lille felt, der ellers er bug nær halespidsen.
    return painted_material(name, new_image(name + "_farve", c), new_image(name + "_normal", normal_map(height, 0.9), noncolor=True), rough=0.42)


def snake():
    rows, at = snake_figure()
    n, m = len(rows), len(rows[0])

    def uv(q, j):
        t = j / (m - 1)
        lane = 0 if q <= 0.95 else 1
        return ((q - 0.95 * lane) / 0.95, (lane + 0.01 + 0.98 * t) / 2)
    # Banerne deler en ring, så ingen flade går på tværs af folden.
    split = int(np.argmin(np.abs(at - 0.95)))
    at[split] = 0.95
    body = Builder()
    joints = [(snake_y(k + 0.5), name) for k, name in [(0, "head")] + [(k, f"n_{k:02}") for k in range(1, MID)] + [(MID, "hips")] + [(k, f"t_{k:02}") for k in range(MID + 1, LINKS)]]

    def weights(p):
        if p.y < snake_y(0.85):
            return {"head": 1.0}
        ys = [y for y, _ in joints]
        i = int(np.clip(np.searchsorted(ys, p.y) - 1, 0, len(ys) - 2))
        t = smooth01(ys[i], ys[i + 1], p.y)
        return {joints[i][1]: 1 - t, joints[i + 1][1]: t}
    for a, b, lane in ((0, split, 0), (split, n - 1, 1)):
        v, f = grid(rows[a:b + 1])
        body.add(v, f, weights, [((q - 0.95 * lane) / 0.95, (lane + 0.01 + 0.98 * j / (m - 1)) / 2) for q in at[a:b + 1] for j in range(m)])
    skin = snake_paint(rows, at, f"Slange_{MODEL}")
    ob = body.build("Krop", skin, close=True)
    parts = Builder()
    head_y = snake_y(0) - 0.04
    jaw = [Vector((0, head_y + d, 0.045 - 0.012)) for d in (0.095, 0.070, 0.040, 0.016, 0.004)]
    v, f = grid(tube(jaw, [0.022, 0.034, 0.026, 0.017, 0.004], 10, 0.34))
    dot = lambda k: [((k + 0.5) / 4, 0.5)]  # noqa: E731
    parts.add(v, f, {"jaw": 1.0}, dot(0) * len(v))
    for sx in (1, -1):
        c, r = Vector((sx * 0.0290, head_y + 0.040, 0.0545)), 0.0085
        rows2 = [[c + Vector((math.sin(math.pi * j / 6) * math.cos(2 * math.pi * i / 10), math.sin(math.pi * j / 6) * math.sin(2 * math.pi * i / 10), math.cos(math.pi * j / 6))) * r for i in range(11)] for j in range(7)]
        v, f = grid(rows2)
        parts.add(v, f, {"head": 1.0}, [((1.12 + 0.76 * (0.5 + 0.5 * math.cos(2 * math.pi * i / 10))) / 4, 0.08 + 0.84 * j / 6) for j in range(7) for i in range(11)])
        v, f = spike([Vector((sx * 0.012, head_y + 0.024, 0.046)), Vector((sx * 0.012, head_y + 0.022, 0.037)), Vector((sx * 0.011, head_y + 0.027, 0.029))], [0.0028, 0.0020], 5)
        parts.add(v, f, {"head": 1.0}, dot(2) * len(v))
        tip = [Vector((0, head_y + 0.030, 0.037)), Vector((0, head_y - 0.035, 0.037)), Vector((sx * 0.010, head_y - 0.062, 0.040))]
        v, f = spike(tip, [0.0030, 0.0026], 4)
        parts.add(v, f, {"tongue": 1.0}, dot(3) * len(v))
    base, dark, belly, eye = SNAKES[MODEL]
    img = np.zeros((128, 512, 3), np.float32)
    img[:, :128], img[:, 256:384], img[:, 384:] = np.array(belly) * 0.9, (0.86, 0.80, 0.68), (0.10, 0.03, 0.04)
    img[:, 128:256] = eye
    img[:, 184:200] = 0.01                                                # lodret pupil
    bits = painted_material(f"Slange_{MODEL}_smaat", new_image(f"{MODEL}_smaat", img), rough=0.3)
    return [ob, parts.build("Smaat", bits)]


def snake_state(**values):
    s = dict(amp=0.0, waves=1.5, phase=0.0, coil=0.0, lift=0.0, bow=0.0, head=0.0, jaw=0.0, tongue=0.0, strike=0.0, roll=0.0, turn=0.0)
    s.update(values)
    return s


def apply_snake(st):
    """Hvert led peger efter en bølge, der løber bagud. coil krummer halen i ring, lift rejser forkroppen,
    strike retter den ud i et hug."""
    bear.reset_pose()
    ks = np.arange(LINKS)
    head = st["amp"] * np.sin(2 * math.pi * st["waves"] * ks / LINKS - st["phase"]) * np.clip(ks / 3.0, 0.15, 1)
    # Ringen: halen drejer mere og mere, forkroppen lægger sig i et S.
    head = head + st["coil"] * np.where(ks > MID, (ks - MID) * 27.0 + (ks - MID) ** 2 * 3.2, 0)
    s_bend = np.array([0, 35, 70, 60, 0, -60, -40, 0] + [0] * (LINKS - 8), float)
    head = head + st["bow"] * s_bend * (1 - st["strike"])
    rot = bear.rot_about
    rot("hips", head[MID] + st["turn"], "Z")
    for k in range(MID - 1, -1, -1):
        name = "head" if k == 0 else f"n_{k:02}"
        rot(name, head[k] - head[k + 1], "Z")
    for k in range(MID + 1, LINKS):
        rot(f"t_{k:02}", head[k] - head[k - 1], "Z")
    # Forkroppen rejses med et bøj op og to ned igen, så hovedet er vandret. Løftet sker på tværs af leddets egen retning.
    for name, deg in (("n_04", -24), ("n_03", -20), ("n_02", 14), ("n_01", 14), ("head", 16)):
        pb = arm().pose.bones[name]
        across = (pb.matrix @ pb.bone.matrix_local.inverted()).to_3x3() @ Vector((1, 0, 0))
        rot(name, deg * st["lift"] + (st["head"] if name == "head" else 0), across)
    pb = arm().pose.bones["jaw"]
    rot("jaw", st["jaw"], (pb.matrix @ pb.bone.matrix_local.inverted()).to_3x3() @ Vector((1, 0, 0)))
    tongue = arm().pose.bones["tongue"]
    tongue.matrix = tongue.matrix @ Matrix.Translation((0, 0.060 * st["tongue"] - 0.062, 0))
    if st["strike"]:
        bear.move("hips", Vector((0, -0.10 * st["strike"], 0)))
    if st["roll"]:
        # Hovedet og halsen vrider sig om på siden; resten bliver liggende.
        for name in ("n_02", "n_01", "head"):
            pb = arm().pose.bones[name]
            rot(name, st["roll"], (pb.matrix @ pb.bone.matrix_local.inverted()).to_3x3() @ Vector((0, 1, 0)))
    bpy.context.view_layer.update()


def flick(t, times):
    return max(max(0.0, 1 - abs(t - x) / 0.035) for x in times)


def snake_clips():
    up = bear.smooth
    TAU = 2 * math.pi

    def idle(t):
        return snake_state(coil=1.0, bow=0.8 + 0.05 * math.sin(TAU * t), lift=0.85 + 0.12 * math.sin(TAU * t), amp=3, phase=TAU * t, turn=6 * math.sin(TAU * t),
                           tongue=flick(t, (0.18, 0.26, 0.62, 0.70, 0.78)) * (0.8 + 0.2 * math.sin(90 * t)))

    def crawl(amp, lift):
        return lambda t: snake_state(amp=amp, phase=TAU * t, lift=lift, tongue=flick(t, (0.3, 0.8)) * 0.8)

    def attack(t):
        back = up(t / 0.30) * (1 - up((t - 0.34) / 0.08))
        hit = up((t - 0.34) / 0.08) * (1 - up((t - 0.52) / 0.42))
        return snake_state(coil=1.0, bow=0.8 + 0.5 * back, lift=0.85 + 0.45 * back - 0.55 * hit, strike=hit, jaw=48 * up((t - 0.26) / 0.08) * (1 - up((t - 0.44) / 0.08)), head=-12 * back - 14 * hit * (t < 0.46))

    def hurt(t):
        k = math.sin(math.pi * t) ** 0.7
        return snake_state(coil=1 - 0.25 * k, bow=0.8 - 0.4 * k, lift=0.85 - 0.6 * k, amp=26 * k, phase=9 * t, jaw=24 * k)

    def death(t):
        k, limp = math.sin(math.pi * min(1, t / 0.75)), up(t / 0.7)
        return snake_state(coil=1 - 0.72 * limp, bow=0.8 - 0.35 * limp, lift=0.85 * (1 - up(t / 0.45)), amp=34 * k + 12 * limp, waves=1.3, phase=13 * min(t, 0.75), jaw=22 * up((t - 0.4) / 0.3), roll=48 * up((t - 0.35) / 0.4))
    return (("Idle", 96, idle, True), ("Walk", 26, crawl(34, 0.25), True), ("Run", 14, crawl(38, 0.1), True), ("Attack", 22, attack, False), ("Hit", 10, hurt, False), ("Death", 34, death, False))


# --- Hovedprogram ---------------------------------------------------------------------------------------

def main():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    bear.skeleton_spec = skeleton_spec
    bear.build_armature()
    if SNAKE:
        snake()
        bear.apply_state, bear.CLIPS = apply_snake, snake_clips()
        look, width, clip_look, clip_width = {k: (0, -0.05, 0.05) if k != "hoved" else (0, -0.62, 0.22) for k in ("side", "skraa", "bag", "hoved")}, {"side": 2.1, "skraa": 1.9, "bag": 1.9, "hoved": 0.6}, (0, 0, 0.12), 1.9
        names = ("side", "skraa", "hoved", "bag")
    else:
        fig, bones = animal()
        if KIND == "badger":
            # Vægtenes bløde overgang er sat til dyr på størrelse med en ulv; grævlingens ben er kortere end den.
            weigh.__defaults__ = (0.030, 4)
        ob, part = fig.build("Krop", flat_material("Midlertidig", (0.4, 0.4, 0.4)), bones)
        mat = paint(fig, ob, part, f"Dyr_{MODEL}", brush, strength={"deer": 0.8, "wolf": 1.3, "boar": 1.5, "badger": 1.2}[KIND], glow=glow if EYE[KIND][1] else None)
        shade([ob], None, 0.20, 0.42)
        multiply_shade(mat)
        ob.data.materials.clear()
        ob.data.materials.append(mat)
        cards = tufts(ob, {"deer": 1150 if STAG else 420, "wolf": 1500, "boar": 420 if PIGLET else 1400, "badger": 1300}[KIND], fur_rule)
        tone, colors = quantize(np.clip(coat(np.array([c[0] for c in cards], np.float32), np.array([c[1] for c in cards], np.float32))[0], 0, 1))
        fur_object(ob, cards, tone, colors * 1.12, f"Pels_{MODEL}")
        bear.apply_state, bear.CLIPS = apply_fall, body_clips()
        mid = 0.62 * M["head"][1] if KIND == "deer" else 0.5 * M["head"][1]
        if STAG:
            mid = 1.2
        w = {"deer": 2.9 if STAG else 2.3, "wolf": 2.1, "boar": 2.0, "badger": 1.25}[KIND]
        look = {"side": (0, -0.1, mid), "skraa": (0, -0.1, mid), "bag": (0, 0, mid), "hoved": (0, M["head"][0] - 0.1, M["head"][1] + (0.35 if STAG else 0))}
        width = {"side": w, "skraa": w, "bag": w, "hoved": 1.5 if STAG else 0.5 if KIND == "badger" else 0.95}
        names, clip_look, clip_width = ("side", "skraa", "hoved", "bag"), (0, -0.1, mid * 0.9), w * 1.15
    bear.animate()
    finish("15.000", None, views=views_of(look, width, names))
    if "--export" in ARGV:
        bear.export_glb(MODEL, 2)
    if arg("--klipbilleder"):
        clip_sheet(bear.CLIPS, clip_look, clip_width, arg("--klipbilleder"))


main()

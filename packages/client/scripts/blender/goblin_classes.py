"""Goblinernes klasser (6.164): kropsbygning, tøj, farver og løsdele til ridder, barbar, skygge, magiker og præst.

Hentes af build_goblins.py, som bygger dem på den almindelige goblin (--model goblin_knight, goblin_humbai_priest ...).
Alt er formler med mærker som i wild_kit.py. Hovedets dele regnes i menneskestørrelse og forstørres af `k.big`.
"""

import math

import numpy as np
from mathutils import Vector

from build_rat import curve, tube
from wild_kit import blend, box, carve, ellipsoid, grid, mirror, mix, noise3, smoothstep, spike, tcap, union

CLASSES = ("knight", "barbarian", "rogue", "mage", "priest")

# Kroppen i forhold til den almindelige goblin, og ørernes hældning (hatte og hætter skal have plads over dem).
BODY = {
    "knight": dict(arm=1.12, leg=1.10, chest=1.06, belly=1.0, ear=-0.055),
    "barbarian": dict(arm=1.42, leg=1.28, chest=1.20, belly=1.08, ear=0.0),
    "rogue": dict(arm=0.95, leg=0.98, chest=0.94, belly=0.80, ear=-0.02),
    "mage": dict(arm=0.85, leg=0.90, chest=0.90, belly=0.98, ear=-0.115),
    "priest": dict(arm=0.98, leg=1.0, chest=1.02, belly=1.20, ear=-0.035),
}
TRIS = {"knight": 12600, "barbarian": 10600, "rogue": 12800, "mage": 12000, "priest": 11200}

# Mærkernes farver: (mørk, lys, slags). Slagsen er stof, læder, jern, ringe, pels, træ eller voks.
RED, INDIGO = ((0.27, 0.045, 0.035), (0.50, 0.105, 0.070)), ((0.075, 0.085, 0.20), (0.17, 0.19, 0.40))


def palette(cls, humbai):
    """Barnas går i rødt, brunt og rust; Humbai i indigo, gråt og ben."""
    own = INDIGO if humbai else RED
    dull = ((0.17, 0.175, 0.20), (0.32, 0.33, 0.37)) if humbai else ((0.17, 0.125, 0.085), (0.34, 0.26, 0.175))
    base = {
        "bukser": (*(((0.12, 0.125, 0.145), (0.25, 0.255, 0.29)) if humbai else ((0.16, 0.135, 0.105), (0.33, 0.275, 0.20))), "stof"),
        "bælte": ((0.075, 0.048, 0.030), (0.18, 0.115, 0.065), "læder"),
        "pung": ((0.17, 0.10, 0.05), (0.34, 0.22, 0.12), "læder"),
        "bind": ((0.30, 0.265, 0.205), (0.52, 0.465, 0.365), "stof"),
        "rem": ((0.10, 0.062, 0.036), (0.24, 0.155, 0.090), "læder"),
        "støvle": ((0.085, 0.060, 0.042), (0.22, 0.155, 0.105), "læder"),
        "spænde": ((0.30, 0.23, 0.10), (0.58, 0.46, 0.22), "jern"),
        "jern": ((0.17, 0.165, 0.16), (0.50, 0.49, 0.475), "jern"),
        "træ": ((0.20, 0.125, 0.065), (0.42, 0.285, 0.16), "træ"),
        "knogle": ((0.46, 0.40, 0.28), (0.78, 0.72, 0.57), "voks"),
    }
    base.update({
        "knight": {"plade": ((0.17, 0.165, 0.16), (0.50, 0.49, 0.475), "jern"), "gryde": ((0.12, 0.115, 0.115), (0.38, 0.37, 0.36), "jern"),
                   "ringe": ((0.13, 0.13, 0.13), (0.40, 0.39, 0.38), "ringe"), "fane": (*own, "stof")},
        "barbarian": {"pels": ((0.12, 0.085, 0.055), (0.36, 0.265, 0.175), "pels"), "skind": ((0.17, 0.115, 0.070), (0.40, 0.29, 0.18), "pels"),
                      "manke": (*(((0.10, 0.11, 0.27), (0.27, 0.32, 0.62)) if humbai else ((0.42, 0.10, 0.025), (0.80, 0.30, 0.07))), "pels")},
        "rogue": {"jakke": ((0.115, 0.088, 0.060), (0.300, 0.225, 0.145), "læder"),
                  "hætte": (*(((0.085, 0.095, 0.17), (0.20, 0.215, 0.35)) if humbai else ((0.105, 0.115, 0.065), (0.235, 0.25, 0.145))), "stof"),
                  "klud": (*own, "stof")},
        "mage": {"kåbe": (*(((0.075, 0.085, 0.20), (0.17, 0.19, 0.40)) if humbai else ((0.155, 0.060, 0.155), (0.33, 0.150, 0.315))), "stof"),
                 "hat": (*(((0.065, 0.070, 0.16), (0.15, 0.165, 0.33)) if humbai else ((0.115, 0.045, 0.125), (0.265, 0.120, 0.265))), "stof"),
                 "hattebånd": (*own, "stof"), "bog": ((0.20, 0.075, 0.035), (0.38, 0.17, 0.085), "læder"), "sider": ((0.52, 0.45, 0.31), (0.76, 0.69, 0.52), "stof")},
        "priest": {"kutte": (*(((0.33, 0.335, 0.35), (0.58, 0.585, 0.59)) if humbai else ((0.36, 0.315, 0.235), (0.63, 0.565, 0.435))), "stof"),
                   "krave": (*dull, "stof"), "stola": (*own, "stof"), "reb": ((0.33, 0.255, 0.145), (0.58, 0.47, 0.29), "stof"),
                   "voks": ((0.72, 0.65, 0.48), (0.92, 0.87, 0.72), "voks")},
    }[cls])
    return base


METAL = ("jern", "plade", "gryde", "ringe", "spænde")


def jag(p, z, depth, n, seed=0.0):
    """Laset kant forneden i højden z, rundt om kroppen."""
    a = np.arctan2(p[..., 0], -p[..., 1])
    saw = np.abs(((a * n / (2 * math.pi) + seed) % 1) - 0.5) * 2
    return z + depth * (saw - 0.5) + depth * 0.5 * np.sin(a * 5 + seed) - p[..., 2]


def skirt_of(p, top, low, ra, rb, folds=0.008, n=11):
    q = mirror(p)
    a = np.arctan2(p[..., 0], p[..., 1])
    d = tcap(q, (0, 0.015, top), (0, 0.015, low), ra, rb)
    return d - folds * np.cos(a * n + 1.3) * smoothstep(top, low, p[..., 2])


def labels(cls, k):
    """De mærkede formler til klassens tøj; k har kroppens dele fra build_goblins.py."""
    B, torso, big = k.B, k.torso, k.big
    l, c, u = B["lowerarm_l"], B["calf_l"], B["upperarm_l"]

    def on_arm(q, a, b, r0, r1):
        return tcap(q, l[0] * (1 - a) + l[1] * a, l[0] * (1 - b) + l[1] * b, r0, r1)

    def on_calf(q, a, b, r0, r1):
        return tcap(q, c[0] * (1 - a) + c[1] * a, c[0] * (1 - b) + c[1] * b, r0, r1)

    def cover(p, g, low, high, wide=0.30):
        """Tøj, der ligger g uden på huden mellem to højder, så kroppen aldrig stikker ud gennem det."""
        q = mirror(p)
        return np.maximum(k.body(q) - g, np.maximum(np.maximum(low - q[..., 2], q[..., 2] - high), q[..., 0] - wide))

    def belt(grow, z=1.03, wide=0.026):
        def f(p):
            q = mirror(p)
            return np.maximum(torso(q, grow), np.maximum(np.abs(q[..., 2] - z) - wide, q[..., 0] - 0.30))
        return f

    def wraps(p):
        q = mirror(p)
        return np.minimum(on_arm(q, 0.55, 0.95, 0.043, 0.038), on_calf(q, 0.45, 0.95, 0.058, 0.046))

    def boots(p):
        q = mirror(p)
        d = blend(on_calf(q, 0.30, 0.95, 0.070, 0.054), ellipsoid(q, (0.118, -0.050, 0.047), (0.066, 0.150, 0.052)), 0.04)
        d = blend(d, ellipsoid(q, (0.120, -0.140, 0.038), (0.075, 0.092, 0.046)), 0.03)
        d = np.minimum(blend(d, ellipsoid(q, (0.114, 0.080, 0.050), (0.050, 0.060, 0.052)), 0.03), cover(p, 0.010, 0.10, 0.43))
        cuff = np.maximum(on_calf(q, 0.20, 0.5, 0.080, 0.074), np.abs(q[..., 2] - 0.415) - 0.026)
        return np.maximum(np.minimum(d, cuff), 0.002 - q[..., 2])

    def strap(side, grow, slope=0.95, at=1.27, wide=0.022):
        """Rem på skrå over brystet og ryggen."""
        def f(p):
            off = (p[..., 2] - at - side * slope * p[..., 0]) / math.hypot(1, slope)
            return np.maximum(torso(mirror(p), grow), np.maximum(np.abs(off) - wide, np.maximum(1.02 - p[..., 2], np.abs(p[..., 0]) - 0.185)))
        return f

    if cls == "knight":
        def plate(p):
            q = mirror(p)
            d = torso(q, 0.030, shoulders=False) - 0.014 * np.exp(-(p[..., 0] / 0.022) ** 2) * (p[..., 1] < 0)
            d = np.maximum(np.maximum(d, 1.065 - q[..., 2]), q[..., 2] - (1.470 + 0.25 * np.clip(q[..., 0] - 0.09, 0, 0.1)))
            d = np.maximum(d, -tcap(q, (0, 0.02, 1.43), (0, 0.0, 1.62), 0.084, 0.10))
            return np.maximum(d, -tcap(q, (0.225, 0.05, 1.45), (0.27, 0.05, 1.33), 0.080, 0.095))

        def mail(p):
            q = mirror(p)
            up = tcap(q, u[0], u[0] * 0.45 + u[1] * 0.55, 0.078, 0.066)
            d = blend(blend(torso(q, 0.014), up, 0.03), skirt_of(p, 1.0, 0.76, 0.178, 0.225), 0.04)
            return np.maximum(np.minimum(d, cover(p, 0.012, 0.78, 1.60)), jag(p, 0.745, 0.022, 26))

        def pauldrons(p):
            # Venstre skulder har en stor plade i tre lag, højre kun en lille.
            out = []
            for x, z, r in ((0.225, 1.512, 1.04), (0.266, 1.468, 1.0), (0.302, 1.424, 0.92)):
                d = ellipsoid(p, (x, 0.058, z - 0.030), (0.100 * r, 0.112 * r, 0.078 * r))
                out.append(np.maximum(d, (z - 0.030) - 0.55 * (p[..., 0] - x) - p[..., 2]))
            d = ellipsoid(p, (-0.232, 0.058, 1.468), (0.090, 0.098, 0.066))
            out.append(np.maximum(d, 1.448 + 0.55 * (p[..., 0] + 0.232) - p[..., 2]))
            return np.min(out, 0)

        def guards(p):
            q = mirror(p)
            shin = on_calf(q, 0.10, 0.85, 0.073, 0.056)
            knee = ellipsoid(q, (0.114, 0.010, 0.535), (0.066, 0.072, 0.062))
            return np.min([on_arm(q, 0.32, 0.90, 0.056, 0.047), shin, knee, cover(p, 0.011, 0.115, 0.48)], 0)

        def pot(p):
            q = mirror(p)
            r = np.hypot(p[..., 0], p[..., 1] - 0.005)
            d = np.maximum(r - (0.158 + 0.10 * (1.80 - p[..., 2])), np.abs(p[..., 2] - 1.868) - 0.068) - 0.010
            rim = np.hypot(r - 0.166, p[..., 2] - 1.803) - 0.012
            nose = box(q, (0, -0.172, 1.772), (0.011, 0.006, 0.040), 0.004)
            grip = tcap(p, (-0.10, 0.12, 1.868), (-0.20, 0.265, 1.892), 0.013, 0.017)
            knob = np.min([ellipsoid(q, (0.166, 0.005, 1.858), (0.016, 0.016, 0.016)), rim, nose, grip], 0)
            return np.minimum(d, knob)

        def tabard(p):
            front = np.maximum(skirt_of(p, 1.0, 0.60, 0.194, 0.262, 0.004), np.maximum(np.abs(p[..., 0]) - 0.082, np.abs(p[..., 1]) * -1 + 0.03))
            return np.maximum(np.maximum(front, p[..., 2] - 1.035), 0.615 + 0.022 * np.sin(p[..., 0] * 95) - p[..., 2])
        return {"bukser": lambda p: np.maximum(np.maximum(tcap(mirror(p), (0.108, 0.036, 0.90), (0.118, 0.034, 0.50), 0.092, 0.082), 0.47 - p[..., 2]), p[..., 2] - 1.0), "ringe": mail, "plade": lambda p: np.min([plate(p), pauldrons(p), guards(p)], 0), "gryde": big(pot), "fane": tabard, "bælte": belt(0.040)}

    if cls == "barbarian":
        def mantle(p):
            q = mirror(p)
            d = blend(tcap(q, (0, 0.050, 1.470), (0.225, 0.070, 1.462), 0.100, 0.108), ellipsoid(q, (0, 0.110, 1.360), (0.200, 0.085, 0.190)), 0.05)
            d = np.minimum(d, cover(p, 0.020, 1.41, 1.60, 0.29))
            d = np.maximum(d, -tcap(q, (0, -0.02, 1.47), (0, -0.06, 1.66), 0.070, 0.13))
            return d + 0.010 * np.sin(p[..., 0] * 63) * np.sin(p[..., 2] * 51 + p[..., 1] * 40)

        def kilt(p):
            return np.maximum(np.minimum(skirt_of(p, 1.0, 0.72, 0.165, 0.220, 0.010, 8), cover(p, 0.012, 0.80, 1.045)), jag(p, 0.690, 0.085, 9, 0.3))

        def bands(p):
            q = mirror(p)
            m = u[0] * 0.30 + u[1] * 0.70
            return np.minimum(on_arm(q, 0.50, 0.93, 0.056, 0.048), tcap(q, m - (u[1] - u[0]) * 0.07, m + (u[1] - u[0]) * 0.07, 0.066, 0.064))

        def crest(p):
            r, a = np.hypot(p[..., 1] - 0.01, p[..., 2] - 1.735), np.arctan2(p[..., 2] - 1.735, -(p[..., 1] - 0.01))
            tall = 0.085 * smoothstep(0.55, 1.05, a) * smoothstep(3.55, 2.6, a) * (0.80 + 0.20 * np.cos(a * 17))
            return np.maximum(np.maximum(r - (0.118 + tall), 0.06 - r), np.maximum(np.abs(p[..., 0]) - (0.026 - 0.10 * np.clip(r - 0.12, 0, 0.1)), -(a - 0.5)))

        def shin(p):
            return np.minimum(on_calf(mirror(p), 0.30, 0.95, 0.072, 0.052), cover(p, 0.012, 0.11, 0.41))
        return {"skind": kilt, "pels": lambda p: np.minimum(mantle(p), shin(p) - 0.006 * np.sin(p[..., 2] * 90)), "rem": lambda p: np.minimum(strap(1, 0.013)(p), bands(p)), "manke": big(crest), "bælte": belt(0.026, 1.02, 0.036)}

    if cls == "rogue":
        def jacket(p):
            q = mirror(p)
            d = blend(torso(q, 0.014), k.arm_shape(q, [r + g for r, g in zip(k.arm_r, (0.014, 0.012, 0.012, 0.012, 0.011))]), 0.03)
            d = np.minimum(blend(d, skirt_of(p, 1.0, 0.90, 0.155, 0.185, 0.004), 0.04), cover(p, 0.012, 0.86, 1.60))
            return np.maximum(d, jag(p, 0.865, 0.030, 8))

        def hood(p):
            q = mirror(p)
            d = blend(ellipsoid(q, (0, 0.018, 1.752), (0.170, 0.180, 0.144)), tcap(q, (0, 0.075, 1.835), (0, 0.250, 1.800), 0.085, 0.020), 0.05)
            d = blend(d, tcap(q, (0, 0.045, 1.70), (0, 0.045, 1.58), 0.130, 0.105), 0.04)
            face = tcap(q, (0, -0.21, 1.718), (0, -0.20, 1.56), 0.130, 0.140)
            return blend(np.maximum(d, -face), np.maximum(np.abs(face) - 0.013, d - 0.010), 0.012)

        def cape(p):
            q = mirror(p)
            fold = 0.010 * np.sin(p[..., 0] * 52 + 0.8) * smoothstep(1.45, 1.05, p[..., 2])
            t = np.clip((1.44 - p[..., 2]) / 0.60, 0, 1)
            back = np.maximum(np.abs(p[..., 1] - (0.128 + 0.060 * t + fold - 0.9 * q[..., 0] ** 2)) - 0.015, np.maximum(q[..., 0] - (0.150 + 0.050 * t), p[..., 2] - 1.45))
            back = np.maximum(back, 0.835 + 0.040 * np.abs(np.sin(p[..., 0] * 30 + 1)) - p[..., 2])
            collar = blend(ellipsoid(q, (0, 0.040, 1.445), (0.205, 0.135, 0.075)), tcap(q, (0, 0.035, 1.56), (0, 0.035, 1.46), 0.110, 0.125), 0.04)
            return np.minimum(back, collar)

        def mask(p):
            q = mirror(p)
            d = blend(ellipsoid(q, (0, -0.052, 1.622), (0.126, 0.128, 0.080)), ellipsoid(q, (0, -0.140, 1.574), (0.042, 0.050, 0.044)), 0.04)
            return np.maximum(d, q[..., 2] - (1.652 - 0.25 * np.clip(-0.09 - p[..., 1], 0, 0.06))) + 0.003 * np.sin(p[..., 2] * 150 + 60 * q[..., 0])

        def bracers(p):
            return on_arm(mirror(p), 0.42, 0.93, 0.054, 0.045)

        def bags(p):
            return np.minimum(ellipsoid(p, (0.175, -0.050, 0.955), (0.046, 0.040, 0.054)), box(p, (-0.150, -0.085, 0.965), (0.030, 0.018, 0.032), 0.010))
        return {"bukser": lambda p: np.maximum(tcap(mirror(p), (0.112, 0.036, 0.92), (0.116, 0.036, 0.40), 0.094, 0.074), 0.38 - p[..., 2]), "jakke": jacket, "hætte": lambda p: np.minimum(big(hood)(p), cape(p)),
                "klud": big(mask), "støvle": lambda p: np.minimum(boots(p), bracers(p)), "rem": strap(1, 0.027), "bælte": belt(0.028), "pung": bags}

    def robe(p, low, grow, wide, sleeve, hem):
        q = mirror(p)
        d = blend(torso(q, grow), tcap(q, u[0], u[1], 0.072, 0.066), 0.035)
        d = blend(d, tcap(q, l[0], l[0] * 0.16 + l[1] * 0.84, 0.066, sleeve), 0.03)
        # Ærmet hænger nedad ved håndleddet og er skåret lige af.
        d = blend(d, skirt_of(p, 1.0, low - 0.05, 0.170 + 0.6 * grow, wide), 0.06)
        d = np.minimum(d, cover(p, 0.014, 0.80, 1.60, 0.36))
        cuff = ((q - l[0]) @ ((l[1] - l[0]) / np.linalg.norm(l[1] - l[0]))) - 0.86 * np.linalg.norm(l[1] - l[0]) + 0.008 * np.sin(q[..., 1] * 110)
        d = np.maximum(d, np.where(q[..., 0] > 0.36, cuff, -1.0))
        return np.maximum(d, jag(p, low, hem, 15))

    if cls == "mage":
        def hat(p):
            q = mirror(p)
            r, a = np.hypot(p[..., 0], p[..., 1] - 0.01), np.arctan2(p[..., 0], p[..., 1])
            level = 1.822 + 0.018 * np.cos(2 * a) - 0.16 * np.clip(r - 0.14, 0, 1) + 0.010 * np.sin(a * 5 + 1)
            brim = np.maximum(np.abs(p[..., 2] - level) - 0.011, r - (0.272 + 0.010 * np.sin(a * 7)))
            d = blend(tcap(q, (0, 0.01, 1.835), (0, 0.030, 1.950), 0.143, 0.102), brim, 0.025)
            d = blend(d, tcap(p, (0, 0.030, 1.950), (0.030, 0.085, 2.080), 0.100, 0.058), 0.02)
            d = blend(d, tcap(p, (0.030, 0.085, 2.080), (0.085, 0.190, 2.120), 0.056, 0.030), 0.02)
            d = blend(d, tcap(p, (0.085, 0.190, 2.120), (0.120, 0.265, 2.060), 0.030, 0.010), 0.02)
            return np.maximum(d, 1.775 - p[..., 2])

        def ribbon(p):
            r = np.hypot(p[..., 0], p[..., 1] - 0.013)
            return np.maximum(r - 0.150, np.abs(p[..., 2] - 1.868) - 0.020)

        def collar(p):
            return np.maximum(tcap(mirror(p), (0, 0.045, 1.46), (0, 0.030, 1.555), 0.118, 0.128), -tcap(mirror(p), (0, 0.02, 1.48), (0, 0.0, 1.62), 0.080, 0.125))
        return {"kåbe": lambda p: np.minimum(robe(p, 0.40, 0.016, 0.245, 0.098, 0.055), collar(p)), "hat": big(hat), "hattebånd": big(ribbon), "rem": strap(-1, 0.030, 0.9, 1.24, 0.016), "bælte": belt(0.034), "støvle": boots}

    def cowl(p):
        q = mirror(p)
        r = np.hypot(p[..., 0], p[..., 1] - 0.045)
        roll = np.hypot((r - 0.128) * 0.8, p[..., 2] - (1.500 + 0.10 * p[..., 1])) - 0.040
        cape = np.maximum(ellipsoid(q, (0, 0.045, 1.420), (0.235, 0.165, 0.105)), 1.385 + 0.020 * np.sin(np.arctan2(p[..., 0], p[..., 1]) * 6) - p[..., 2])
        return blend(roll, blend(cape, ellipsoid(q, (0, 0.165, 1.400), (0.105, 0.060, 0.105)), 0.04), 0.02)

    def stole(p):
        q = mirror(p)
        d = np.minimum(robe(p, 0.40, 0.032, 0.262, 0.05, 0.0), cowl(p) - 0.012)
        return np.maximum(np.maximum(d, np.abs(q[..., 0] - 0.082 - 0.03 * smoothstep(1.2, 0.8, p[..., 2])) - 0.036), np.maximum(np.maximum(p[..., 1] + 0.0, p[..., 2] - 1.52), 0.560 - 0.35 * np.abs(q[..., 0] - 0.112) - p[..., 2]))

    def crown(p):
        r = np.hypot(p[..., 0], p[..., 1] - 0.002)
        return np.maximum(r - 0.151, np.abs(p[..., 2] - 1.812 + 0.05 * p[..., 1]) - 0.019)

    def rope(p):
        q = mirror(p)
        d = np.maximum(torso(q, 0.034), np.maximum(np.abs(q[..., 2] - 1.02) - 0.018, q[..., 0] - 0.30))
        return np.minimum(d, union([tcap(p, (-0.030, -0.205, 1.01), (-0.045, -0.228, 0.74), 0.014, 0.013), ellipsoid(p, (-0.045, -0.230, 0.725), (0.022, 0.022, 0.032))], 0.01))
    return {"kutte": lambda p: robe(p, 0.30, 0.016, 0.250, 0.092, 0.018), "krave": cowl, "stola": stole, "spænde": big(crown), "reb": rope}


def extras(cls, fig, k):
    """Løsdele, der sidder stift på en knogle: knive, amuletter, flasker, lys og store stødtænder."""
    up = k.up_scale
    outer = k.outer

    def front(x, z, off=0.0):
        """Punktet på figurens forside ved (x, z)."""
        y = np.arange(-0.60, 0.05, 0.002, np.float32)
        d = outer(np.stack([np.full_like(y, x), y, np.full_like(y, z)], -1))
        hit = np.nonzero(d <= 0)[0]
        return Vector((x, (y[hit[0]] if len(hit) else 0.0) - off, z))

    def cord(points, r, bone, name="rem"):
        path = curve([Vector(p) for p in points], 12)
        fig.add(name, *grid(tube(path, [r] * len(path), 5)), bone)

    def disc(name, c, r, bone, thick=0.008, seg=14):
        c = Vector(c)
        ring = lambda y, s: [c + Vector((math.cos(2 * math.pi * i / seg) * r * s, y, math.sin(2 * math.pi * i / seg) * r * s)) for i in range(seg + 1)]  # noqa: E731
        fig.add(name, *grid([ring(-thick, 0.0), ring(-thick, 0.80), ring(-thick * 0.5, 1.0), ring(thick, 1.0), ring(thick, 0.0)]), bone)

    def knife(c, bone, turn=0.0, size=1.0):
        """Kastekniv i sin skede: skæftet opad."""
        c = Vector(c)
        x, z = Vector((math.cos(turn), 0, math.sin(turn))), Vector((-math.sin(turn), 0, math.cos(turn)))
        y = Vector((0, -1, 0))
        ring = lambda t, w, h: [c + z * t * size + x * w * a * size + y * h * b * size for a, b in ((-1, 0), (0, 1), (1, 0), (0, -1), (-1, 0))]  # noqa: E731
        fig.add("jern", *grid([ring(-0.070, 0.0, 0.0), ring(-0.045, 0.011, 0.005), ring(0.010, 0.013, 0.006), ring(0.012, 0.0, 0.0)]), bone)
        fig.add("træ", *grid([ring(0.008, 0.0, 0.0), ring(0.008, 0.017, 0.009), ring(0.016, 0.008, 0.009), ring(0.050, 0.009, 0.010), ring(0.054, 0.0, 0.0)]), bone)

    def tusk(x, size, lean):
        b = Vector(up((x, -0.158 + 0.35 * abs(x), 1.606)))
        s = 1 if x > 0 else -1
        fig.add("tand", *spike([b, b + Vector((s * lean * 0.5, -0.020, size * 0.55)), b + Vector((s * lean * 0.4, -0.016, size))], [0.0095 + size * 0.07, 0.0065 + size * 0.05], 6), "Head")

    if cls == "knight":
        for sx in (1, -1):
            for z in (1.40, 1.30, 1.19):
                fig.ball("spænde", front(sx * 0.100, z, 0.001), 0.0105, "spine_02", 6, 4)
        disc("spænde", front(0, 1.030, 0.006), 0.040, "pelvis")
        tusk(0.045, 0.040, 0.004)
        tusk(-0.045, 0.034, 0.004)
    elif cls == "barbarian":
        tusk(0.046, 0.098, 0.022)
        tusk(-0.046, 0.086, 0.022)
        # Halskæde af tænder og en kranieplade i bæltet.
        xs = np.linspace(-0.105, 0.105, 8)
        pts = [front(x, 1.330 + 6.0 * x * x, 0.007) for x in xs]
        cord(pts, 0.0055, "spine_03")
        for i, q in enumerate(pts):
            long = 0.050 if i in (3, 4) else 0.036
            fig.add("tand", *spike([q, q + Vector((0, -0.006, -long * 0.6)), q + Vector((0, 0.000, -long))], [0.0085, 0.0062], 5), "spine_03")
        disc("knogle", front(0, 1.020, 0.008), 0.046, "pelvis", 0.014)
        # Pigge på armbåndene.
        for sx, s in ((1, "l"), (-1, "r")):
            a, b = Vector(k.B[f"lowerarm_{s}"][0]), Vector(k.B[f"lowerarm_{s}"][1])
            d = (b - a).normalized()
            for t in (0.58, 0.72, 0.86):
                for v in (Vector((0, -1, 0)), Vector((sx * 0.70, 0, 0.71)), Vector((0, 1, 0))):
                    v = (v - d * v.dot(d)).normalized()
                    o = a + (b - a) * t + v * 0.044
                    fig.add("jern", *spike([o, o + v * 0.020, o + v * 0.038], [0.0095, 0.0060], 5), f"lowerarm_{s}")
    elif cls == "rogue":
        for i, x in enumerate((-0.085, -0.028, 0.029, 0.086)):
            knife(front(x, 1.27 + 0.95 * x, 0.010), "spine_03" if x > 0 else "spine_02", 0.30)
        knife(Vector((-0.192, -0.030, 0.945)), "pelvis", 0.15, 1.9)
        disc("spænde", front(0, 1.030, 0.006), 0.026, "pelvis")
    elif cls == "mage":
        tip = front(0, 1.265, 0.016)
        cord([front(-0.085, 1.455, 0.004), front(-0.055, 1.36, 0.006), tip + Vector((0, 0, 0.03)), front(0.055, 1.36, 0.006), front(0.085, 1.455, 0.004)], 0.0050, "spine_03")
        disc("spænde", tip, 0.027, "spine_03")
        fig.ball("krystal", tip + Vector((0, -0.008, 0)), 0.017, "spine_03", 8, 6, (1, 0.8, 1.35))
        for x, r, name in ((0.150, 0.034, "flaske_grøn"), (0.092, 0.027, "flaske_rød")):
            q = front(x, 0.955, r * 0.55)
            fig.ball(name, q, r, "pelvis", 10, 7)
            neck = [q + Vector((0, 0, r * 0.85)), q + Vector((0, 0, r * 1.45))]
            fig.add(name, *grid(tube(neck, [r * 0.42, r * 0.38], 7)), "pelvis")
            fig.ball("træ", q + Vector((0, 0, r * 1.55)), r * 0.42, "pelvis", 7, 4)
        # Bogen i sin rem ved den anden hofte.
        c = front(-0.140, 0.945, 0.024)
        for name, half in (("bog", (0.052, 0.024, 0.068)), ("sider", (0.047, 0.017, 0.072))):
            v = [c + Vector((sx * half[0], sy * half[1], sz * half[2])) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)]
            fig.add(name, v, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], "pelvis")
        disc("spænde", front(0, 1.030, 0.006), 0.032, "pelvis")
    else:
        # Kronen af lysestumper: forrest er de højest.
        for i in range(9):
            a = math.radians(-120 + 240 * i / 8)
            high = 0.075 - 0.010 * abs(i - 4) + 0.014 * (i % 2)
            foot = Vector((math.sin(a) * 0.134, -math.cos(a) * 0.134, 1.815 + 0.05 * math.cos(a) * 0.134))
            path = [Vector(up(foot + Vector((0, 0, t)))) for t in (0.0, 0.012, high * 0.85, high, high + 0.001)]
            fig.add("voks", *grid(tube(path, [0.0215, 0.0195, 0.0165, 0.0150, 0.0010], 7)), "Head")
            top = Vector(up(foot + Vector((0, 0, high))))
            fig.add("flamme", *grid(tube([top + Vector((0, 0, t)) for t in (0.002, 0.012, 0.024, 0.046)], [0.0030, 0.0095, 0.0085, 0.0008], 6)), "Head")
        # Bedekæde af træperler med Barnas' hånd eller Humbais øje i ben.
        bottom = front(0, 1.170, 0.016)
        path = curve([front(-0.115, 1.405, 0.006), front(-0.085, 1.29, 0.010), front(-0.040, 1.205, 0.012), bottom + Vector((0, 0, 0.02)), front(0.040, 1.205, 0.012), front(0.085, 1.29, 0.010), front(0.115, 1.405, 0.006)], 20)
        for q in path:
            q = front(q.x, q.z, 0.010)
            fig.ball("træ", q, 0.0135, "spine_03" if q.z > 1.31 else "spine_02", 6, 4)
        disc("tegn", bottom + Vector((0, -0.008, -0.040)), 0.044, "spine_02", 0.010, 18)


def emblem(u, v, humbai):
    """Fraktionens tegn i en cirkel med radius 1: Barnas' åbne hånd eller Humbais lukkede øje (1 = malet)."""
    p = np.stack([u, v], -1)
    if humbai:
        r = np.hypot(u, v - 0.75)
        d = np.maximum(np.abs(r - 0.98) - 0.10, v - 0.28)
        for a in (-50, -25, 0, 25, 50):
            s, c_ = math.sin(math.radians(a)), -math.cos(math.radians(a))
            d = np.minimum(d, tcap(p, (s * 1.0, 0.75 + c_ * 1.0), (s * 1.42, 0.75 + c_ * 1.42), 0.075, 0.05))
    else:
        d = np.minimum(ellipsoid(p, (0, -0.32), (0.38, 0.40)), 9)
        for x0, y0, x1, y1 in ((-0.27, -0.1, -0.46, 0.50), (-0.10, 0, -0.16, 0.78), (0.10, 0, 0.14, 0.80), (0.27, -0.05, 0.42, 0.56), (0.25, -0.40, 0.72, -0.05)):
            d = np.minimum(d, tcap(p, (x0, y0), (x1, y1), 0.12, 0.09))
    return smoothstep(0.03, -0.03, d)


def surface(kind, q, dark, light, off):
    """Farve og højde for en slags overflade."""
    big, small = noise3(q, 7, 3, off), noise3(q, 60, 3, off + 3)
    if kind == "jern":
        # Bulet skrot: mørke pletter af sod, rust i lag og lyse ridser.
        rust = smoothstep(0.55, 0.72, noise3(q, 16, 4, off + 9))
        c = mix(mix(dark, light, np.clip(0.2 + 0.9 * big + 0.3 * (small - 0.5), 0, 1)), (0.36, 0.17, 0.075), rust * 0.62)
        scratch = smoothstep(0.80, 0.90, noise3(q * np.array((1.0, 1.0, 6.0), np.float32), 40, 2, off + 14))
        return mix(c, np.asarray(light) * 1.3, scratch * 0.5), big * 7 + rust * 0.8 + small * 0.5
    if kind == "ringe":
        a = np.arctan2(q[:, 0], q[:, 1]) * 26 + np.floor(q[:, 2] * 85) * math.pi
        ring = 0.5 + 0.5 * np.sin(q[:, 2] * 85 * 2 * math.pi) * 0.6 + 0.4 * np.sin(a) * 0.6
        rust = smoothstep(0.55, 0.75, noise3(q, 12, 3, off))
        return mix(mix(dark, light, np.clip(ring, 0, 1)), (0.30, 0.15, 0.075), rust * 0.45), ring * 3.0
    if kind == "pels":
        hair = noise3(q * np.array((1.0, 1.0, 0.16), np.float32), 130, 2, off)
        return mix(dark, light, np.clip(0.15 + 0.5 * big + 0.75 * (hair - 0.25), 0, 1)), hair * 4
    if kind == "træ":
        g = noise3(q * np.array((1.0, 0.3, 1.0), np.float32), 90, 3, off)
        return mix(dark, light, g), g * 1.5
    if kind == "voks":
        return mix(dark, light, np.clip(0.3 + 0.8 * big, 0, 1)), small * 0.6
    if kind == "læder":
        crack = smoothstep(0.0, 0.18, np.abs(noise3(q, 38, 3, off + 5) - 0.5) * 2)
        c = mix(dark, light, np.clip(0.05 + 0.85 * big + 0.35 * (small - 0.5), 0, 1))
        return c * (0.72 + 0.28 * crack)[:, None], big * 3 + crack * 1.1 + small * 0.6
    thread = 0.5 + 0.25 * np.sin(q[:, 2] * 546) + 0.25 * np.sin((q[:, 0] + q[:, 1]) * 546)
    return mix(dark, light, np.clip(0.15 + 0.8 * big + 0.35 * (small - 0.5) + 0.12 * (thread - 0.5), 0, 1)), small * 1.6 + thread * 0.7


GLOW = {"krystal": ((0.62, 0.20, 0.95), (0.20, 0.75, 0.95)), "flaske_grøn": ((0.35, 0.85, 0.12),) * 2, "flaske_rød": ((0.90, 0.22, 0.10),) * 2, "flamme": ((1.0, 0.62, 0.16),) * 2}


def brush(cls, humbai, p, n, lab, c, h):
    """Maler klassens mærker oven på det, build_goblins.py har malet (hud, øjne og tænder)."""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    colors = palette(cls, humbai)
    for i, (name, (dark, light, kind)) in enumerate(colors.items()):
        on = lab == name
        if on.any():
            c[on], h[on] = surface(kind, p[on], dark, light, 11.0 + 3 * i)
    for name, tone in GLOW.items():
        on = lab == name
        c[on], h[on] = tone[1 if humbai else 0], 0.3
    bone = np.array((0.72, 0.65, 0.50), np.float32)
    ink = np.array((0.80, 0.74, 0.58) if not humbai else (0.78, 0.82, 0.88), np.float32)

    def stamp(name, cx, cz, r, tone, strength=0.9, face=-1):
        on = (lab == name) & (y * face > 0)
        m = emblem((x[on] - cx) / r, (z[on] - cz) / r, humbai) * (0.70 + 0.30 * noise3(p[on], 70, 2, 5.0))
        c[on] = mix(c[on], tone, m * strength)

    dirt = lambda name, top, low, k: c.__setitem__(lab == name, mix(c[lab == name], (0.13, 0.105, 0.075), smoothstep(top, low, z[lab == name]) * k))  # noqa: E731
    wrap = lab == "bind"
    turns = 0.5 + 0.5 * np.sin(z[wrap] * 240 + x[wrap] * 60)
    c[wrap] *= (0.72 + 0.35 * turns)[:, None]
    h[wrap] += turns * 3
    if cls == "knight":
        stamp("fane", 0.0, 0.815, 0.066, ink)
        dirt("fane", 0.72, 0.60, 0.6)
        # Grydens bund er sodet, og den har stadig striben efter suppen.
        on = lab == "gryde"
        c[on] = mix(c[on], (0.045, 0.042, 0.04), smoothstep(1.93, 2.02, z[on]) * 0.75)
    elif cls == "barbarian":
        # Krigsmaling: en stribe over øjnene, tre streger på hver kind og et håndaftryk på maven.
        tone = np.array((0.52, 0.045, 0.030) if not humbai else (0.80, 0.82, 0.86), np.float32)
        on = (lab == "hud") & (y < 0.02)
        q = p[on]
        rough = 0.55 + 0.45 * smoothstep(0.30, 0.55, noise3(q, 55, 3, 81.0))
        head = q[:, 2] > 1.58
        eye = np.exp(-((q[:, 2] - 1.768) / 0.026) ** 4) * head
        cheek = head * (np.abs(q[:, 0]) > 0.062) * (q[:, 2] < 1.730) * (q[:, 2] > 1.640) * (np.sin(q[:, 2] * 210) > 0.25)
        arms = (np.abs(q[:, 0]) > 0.24) * (np.abs(q[:, 0]) < 0.36) * (np.sin((np.abs(q[:, 0]) - q[:, 2]) * 95) > 0.45)
        hand = emblem((q[:, 0] - 0.01) / 0.080, (q[:, 2] - 1.155) / 0.080, humbai) * ~head
        c[on] = mix(c[on], tone, np.clip(np.maximum.reduce([eye * 1.0, cheek * 1.0, arms * 1.0, hand]), 0, 1) * rough * 0.88)
        on = lab == "knogle"
        c[on] = mix(c[on], (0.10, 0.07, 0.045), np.maximum(np.exp(-(np.hypot(np.abs(x[on]) - 0.016, z[on] - 1.027) / 0.0095) ** 4), np.exp(-(np.hypot(x[on], z[on] - 1.006) / 0.006) ** 4)))
    elif cls == "rogue":
        dirt("hætte", 1.0, 0.83, 0.55)
        on = lab == "klud"
        # Prikket halstørklæde.
        dots = np.hypot((x[on] * 28) % 1 - 0.5, (z[on] * 28) % 1 - 0.5)
        c[on] = mix(c[on], ink, smoothstep(0.24, 0.17, dots) * 0.75)
    elif cls == "mage":
        dirt("kåbe", 0.60, 0.40, 0.65)
        gold = np.array((0.74, 0.56, 0.20) if not humbai else (0.66, 0.74, 0.86), np.float32)
        for name, cells, top in (("hat", 11.0, 9.0), ("kåbe", 9.0, 0.78)):
            on = (lab == name) & (z < top) & ((name == "kåbe") | (z > 1.975))
            a = np.arctan2(x[on], -y[on]) * (0.19 if name == "hat" else 0.24)
            gu, gv = a * cells, z[on] * cells
            iu, iv = np.floor(gu), np.floor(gv)
            pick = np.sin(iu * 12.9 + iv * 78.2) * 43758.5
            pick = pick - np.floor(pick)
            du, dv = gu - iu - 0.5, gv - iv - 0.5
            r, t = np.hypot(du, dv), np.arctan2(du, dv)
            star = r < 0.10 + 0.13 * (0.5 + 0.5 * np.cos(t * 5)) ** 1.6
            moon = (r < 0.27) & (np.hypot(du - 0.13, dv - 0.07) > 0.23)
            m = np.where(pick < 0.36, star, np.where(pick < 0.55, moon, False)) * 1.0
            c[on] = mix(c[on], gold, m * (0.55 + 0.4 * noise3(p[on], 60, 2, 9.0)))
        # Guldkant langs ærmerne og sømmen.
        on = (lab == "kåbe") & (z < 1.03)
        c[on] = mix(c[on], gold, np.exp(-((z[on] - 0.495) / 0.010) ** 4) * 0.65)
    elif cls == "priest":
        dirt("kutte", 0.55, 0.30, 0.70)
        for sx in (1, -1):
            stamp("stola", sx * 0.112, 0.690, 0.036, ink)
        on = lab == "stola"
        c[on] = mix(c[on], ink, np.maximum(np.exp(-((z[on] - 0.615) / 0.006) ** 4), np.exp(-((z[on] - 0.755) / 0.006) ** 4)) * 0.8)
        on = lab == "reb"
        twist = 0.5 + 0.5 * np.sin((x[on] + z[on]) * 330)
        c[on] *= (0.70 + 0.40 * twist)[:, None]
        h[on] += twist * 2.5
        on = lab == "tegn"
        if on.any():
            cz = (z[on].max() + z[on].min()) / 2
            c[on] = mix(np.tile(bone, (on.sum(), 1)), (0.16, 0.075, 0.045), emblem(x[on] / 0.036, (z[on] - cz) / 0.036, humbai) * 0.9)
            h[on] = 0.3
        # Voksen er løbet ned over panden.
        on = lab == "voks"
        c[on] = mix(c[on], (0.96, 0.80, 0.50), smoothstep(0.55, 0.8, n[on][:, 2]) * 0.6)
    if humbai:
        # Samme askeblå hud som i scripts/goblin-humbai.ts.
        on = np.isin(lab, ("hud", "øre", "øre_inde"))
        s = c[on]
        r, g, b = s[:, 0], s[:, 1], s[:, 2]
        # Næsen og ørernes inderside er rødlige og bliver ved med at være det.
        green = smoothstep(1.55, 1.12, r / np.maximum(g, 1e-4))
        blue = (r * 0.35 + g * 0.55 + b * 0.10)[:, None] * np.array((0.78, 0.93, 1.06), np.float32) * 1.12
        c[on] = mix(s, blue, green)
    return c, h


def glow(lab, c, out):
    for name in GLOW:
        on = lab == name
        out[on] = c[on] * ({"flamme": 0.55, "krystal": 0.20}.get(name, 0.05))
    return out


def fur_rule(labels):
    """Løse totter til barbarens skulderpels og kanten af skindet (se tufts i wild_kit.py)."""
    keys = list(labels)

    def rule(p, n, rnd):
        if not 0.66 < p[2] < 1.62 or abs(p[0]) > 0.36:
            return None
        lab = keys[int(np.argmin([float(labels[key](np.asarray(p, np.float32)[None])[0]) for key in keys]))]
        if lab == "pels" and p[2] > 1.1:
            return 0.075, 0.017, 0.45, (p[0] * 1.2, 0.15 if p[1] > 0 else -0.25, -1.0)
        if lab == "skind" and p[2] < 0.86:
            return 0.055, 0.014, 0.30, (p[0] * 0.8, p[1] * 0.8, -1.0)
        return None
    return rule


def fur_colors(cards):
    q = np.array([c[0] for c in cards], np.float32)
    dark, light, kind = palette("barbarian", False)["pels"]
    return surface(kind, q, dark, light, 41.0)[0] * 1.15

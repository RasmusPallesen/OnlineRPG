"""Bygger skovdæmonen i Ravneskoven (6.201) på menneskeskelettet: en bunke råddent ved, mos og løv, der har rejst sig.

Kør fra repoets rod, og bind, eksportér og pak bagefter (uden --rebind):
    blender -b -P packages/client/scripts/blender/build_forest_demon.py -- --model forest_demon
    blender -b packages/client/art/monsters/forest_demon.blend -P packages/client/scripts/blender/bind_and_export.py
Uden Blender: `python build_forest_demon.py -- --model ...` med pip-pakkerne bpy og scikit-image.

Modeller (--model):
    forest_demon      Skovdæmon: mosgroet ved, hule øjne og mund, og ranker i stedet for hænder.
    forest_demon_old  Den ældste: gråt, dødt ved, svampe og grene op af ryggen.

Valgfrit efter "--": --render F (Cycles), --no-save.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from wild_kit import *  # noqa: E402,F403

MODEL = arg("--model", "forest_demon")
if MODEL not in ("forest_demon", "forest_demon_old"):
    raise SystemExit(f"ukendt model: {MODEL}")
OLD = MODEL == "forest_demon_old"
RND = random.Random(66 if OLD else 65)
EYES, MOUTH = (0.066, -0.245, 1.640), (0.0, -0.225, 1.505)
BARK, DARK = ((0.25, 0.235, 0.205), (0.085, 0.078, 0.070)) if OLD else ((0.215, 0.150, 0.092), (0.070, 0.048, 0.032))
MOSS, LEAF = ((0.235, 0.255, 0.150), (0.20, 0.155, 0.10)) if OLD else ((0.155, 0.215, 0.060), (0.245, 0.135, 0.050))


def flat_noise(p, freq, octaves, off):
    return noise3(p.reshape(-1, 3).astype(np.float32), freq, octaves, off).reshape(p.shape[:-1])


def hollows(p):
    """Øjenhuler og mund: den venstre hule sidder lavere, og munden er en skæv flænge."""
    d = blend(ellipsoid(p, (EYES[0], EYES[1], EYES[2] - 0.014), (0.037, 0.095, 0.042)), ellipsoid(p, (-EYES[0], EYES[1], EYES[2] + 0.006), (0.030, 0.095, 0.034)), 0.004)
    gape = ellipsoid(p, (MOUTH[0] + 0.012, MOUTH[1], MOUTH[2]), (0.070, 0.105, 0.046 + 0.0))
    return np.minimum(d, gape + 0.016 * np.sin(p[..., 0] * 190) * 0.5)


def wood(p):
    q = mirror(p)
    body = union([ellipsoid(p, (0.01, 0.05, 1.05), (0.255, 0.225, 0.25)), ellipsoid(p, (0, 0.05, 1.33), (0.325, 0.255, 0.27)),
                  ellipsoid(p, (-0.04, 0.17, 1.58), (0.25, 0.20, 0.27)), ellipsoid(p, (0.17, 0.12, 1.49), (0.17, 0.16, 0.19)), ellipsoid(p, (0.0, -0.075, 1.585), (0.155, 0.185, 0.185))], 0.07)
    brow = tcap(q, (0.0, -0.235, 1.690), (0.125, -0.190, 1.705), 0.030, 0.026)
    leg = union([tcap(q, (0.135, 0.045, 0.98), (0.125, 0.030, 0.54), 0.150, 0.096), tcap(q, (0.125, 0.030, 0.54), (0.115, 0.085, 0.10), 0.096, 0.115)], 0.05)
    roots = [tcap(q, (0.115, 0.06, 0.10), (x, y, 0.022), 0.075, 0.020) for x, y in ((0.10, -0.25), (0.215, -0.17), (0.265, 0.03), (0.19, 0.235), (0.06, 0.235))]
    hand = [ellipsoid(q, (0.585, 0.06, 1.085), (0.080, 0.070, 0.085))]
    arm_ = union([tcap(q, (0.215, 0.065, 1.455), (0.389, 0.071, 1.278), 0.125, 0.078), tcap(q, (0.389, 0.071, 1.278), (0.565, 0.061, 1.105), 0.078, 0.068), *hand], 0.045)
    d = union([body, brow, leg, *roots, arm_], 0.045)
    # Lange furer på langs og knuder i veddet.
    d = d + 0.020 * (flat_noise(p * np.array((1, 1, 0.16), np.float32), 21.0, 2, 3.0) - 0.5) + 0.034 * (flat_noise(p, 6.5, 2, 11.0) - 0.5)
    d = carve(d, hollows(p), 0.010)
    return np.maximum(d, 0.004 - p[..., 2])


def bones():
    thick = {"pelvis": 0.2, "spine_01": 0.2, "spine_02": 0.24, "spine_03": 0.24, "neck_01": 0.10, "Head": 0.15}
    out = {name: [(tuple(bone_world(name)[0]), tuple(bone_world(name)[1]), r, 0)] for name, r in thick.items()}
    out["Head"] = [((0, -0.10, 1.56), (0, -0.14, 1.68), 0.14, 0)]
    for s, sx in (("l", 1), ("r", -1)):
        for name, r in (("upperarm", 0.10), ("lowerarm", 0.07), ("hand", 0.08), ("thigh", 0.13), ("calf", 0.10), ("foot", 0.07), ("ball", 0.05)):
            h, t = bone_world(f"{name}_{s}")
            out[f"{name}_{s}"] = [(tuple(h), tuple(t), r, sx)]
    return out


def vine(fig, pts, r0, r1, bone=None, name="ranke", sides=5):
    """Et rør gennem punkterne, glattet og en smule skævt."""
    pts = [Vector(p) for p in pts]
    fine = []
    for k in range(len(pts) - 1):
        a, b, c, d = pts[max(k - 1, 0)], pts[k], pts[k + 1], pts[min(k + 2, len(pts) - 1)]
        for j in range(3):
            t = j / 3
            fine.append(0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    fine.append(pts[-1])
    n = len(fine)
    v, f = spike(fine, [r0 + (r1 - r0) * i / (n - 1) for i in range(n - 1)], sides)
    fig.add(name, v, f, bone)


def grow(fig):
    for s, sx in (("l", 1), ("r", -1)):
        # Rankerne, den griber med, hænger fra hænderne næsten til jorden.
        out = Vector((sx * 0.70, 0, -0.71))
        for k in range(6):
            a = 2 * math.pi * k / 6 + RND.uniform(-0.3, 0.3)
            off = Vector((sx * 0.045 * math.cos(a), 0.05 * math.sin(a), 0.045 * math.cos(a)))
            start, long = Vector((sx * 0.60, 0.06, 1.07)) + off, RND.uniform(0.42, 0.78)
            pts = [start - out * 0.05]
            for j in range(1, 6):
                t = j / 5
                pts.append(start + out * long * t + off * (1.1 * math.sin(math.pi * t) + 0.3) + Vector((0, -0.06 * t * t + RND.uniform(-0.02, 0.02), 0)) + Vector((sx * RND.uniform(-0.018, 0.018),) * 3))
            vine(fig, pts, 0.019, 0.005, f"hand_{s}")
        # Efeu om arme og ben.
        for p, q, r, turns in (((0.20, 0.065, 1.47), (0.57, 0.061, 1.10), 0.098, 3.2), ((0.13, 0.045, 0.92), (0.115, 0.08, 0.12), 0.130, 2.4)):
            p, q = Vector((sx * p[0], *p[1:])), Vector((sx * q[0], *q[1:]))
            u = (q - p).normalized()
            e1 = u.cross(Vector((0, 1, 0))).normalized()
            e2 = u.cross(e1)
            vine(fig, [p.lerp(q, t) + (e1 * math.cos(turns * 2 * math.pi * t) + e2 * math.sin(turns * 2 * math.pi * t)) * r * (1 - 0.22 * t) for t in (i / 8 for i in range(9))], 0.014, 0.008, sides=4)
    # Knækkede grene op af skuldre og ryg.
    stubs = [((0.20, 0.14, 1.60), (0.30, 0.22, 1.80), (0.27, 0.27, 1.95)), ((-0.24, 0.16, 1.58), (-0.33, 0.24, 1.72), (-0.42, 0.26, 1.80)), ((-0.02, 0.27, 1.72), (0.02, 0.38, 1.92), (-0.04, 0.43, 2.03)),
             ((-0.08, -0.03, 1.72), (-0.13, -0.02, 1.84), (-0.19, 0.0, 1.90)), ((0.09, 0.02, 1.72), (0.12, 0.05, 1.81), (0.10, 0.08, 1.88))]
    if OLD:
        stubs += [((-0.14, 0.28, 1.56), (-0.20, 0.42, 1.78), (-0.28, 0.46, 2.02)), ((0.14, 0.27, 1.60), (0.22, 0.40, 1.86), (0.20, 0.44, 2.10)), ((0.28, 0.10, 1.52), (0.44, 0.14, 1.68), (0.50, 0.12, 1.86))]
    for a, b, c in stubs:
        bone = "Head" if abs(a[1]) < 0.05 else "spine_03"
        vine(fig, [a, b, c], 0.030, 0.008, bone, "gren")
        v = Vector(b)
        vine(fig, [v, v + Vector((RND.uniform(-0.08, 0.08), 0.04, 0.07)), v + Vector((RND.uniform(-0.12, 0.12), 0.05, 0.13))], 0.013, 0.005, bone, "gren", 5)
    # Hyldesvampe på ryg, skulder og lår.
    for x, y, z, r in ((-0.27, 0.03, 1.42, 0.070), (-0.285, 0.05, 1.33, 0.055), (-0.26, 0.02, 1.25, 0.045), (0.22, 0.24, 1.47, 0.065), (0.25, 0.21, 1.38, 0.050), (0.235, 0.0, 0.84, 0.050)) + (((-0.10, 0.34, 1.46, 0.08), (0.02, 0.33, 1.36, 0.065), (0.17, -0.17, 1.28, 0.05)) if OLD else ()):
        fig.ball("svamp", (x, y, z), r, "thigh_l" if z < 0.9 else "spine_03" if z > 1.3 else "spine_02", 12, 6, (1, 1, 0.30))


def brush(p, n, lab):
    fine, wide = noise3(p * np.array((1, 1, 0.14), np.float32), 46.0, 3, 5.0), noise3(p, 5.0, 3, 21.0)
    c = mix(np.broadcast_to(np.array(DARK, np.float32), p.shape), np.array(BARK, np.float32), smoothstep(0.34, 0.66, fine)) * (0.75 + 0.5 * wide)[:, None]
    height = 4.5 * smoothstep(0.30, 0.66, fine)
    speck = noise3(p, 60.0, 2, 31.0)
    moss = smoothstep(0.02, 0.45, n[:, 2] * 0.55 + (wide - 0.5) * 2.0 + 0.10) * (lab != "svamp")
    c = mix(c, np.array(MOSS, np.float32) * (0.55 + 0.9 * speck)[:, None], moss * 0.9)
    height = height * (1 - 0.6 * moss) + 3.0 * speck * moss
    rot = smoothstep(0.56, 0.70, noise3(p, 9.0, 2, 77.0)) * (1 - moss) * (lab == "ved")
    c = mix(c, np.array(LEAF, np.float32) * (0.6 + 0.8 * speck)[:, None], rot * 0.8)
    vines = lab == "ranke"
    c[vines] = np.array((0.16, 0.15, 0.07) if OLD else (0.125, 0.165, 0.055), np.float32) * (0.6 + 0.8 * fine[vines])[:, None]
    fungus = lab == "svamp"
    rim = smoothstep(0.3, 0.9, np.abs(n[:, 2]))
    c[fungus] = mix(np.broadcast_to(np.array((0.62, 0.50, 0.33), np.float32), c[fungus].shape), np.array((0.36, 0.20, 0.10), np.float32), rim[fungus] * (n[fungus, 2] > 0))
    hole = smoothstep(0.020, -0.012, hollows(p)) * (lab == "ved")
    return c * (1 - 0.95 * hole)[:, None], height


def glow(p, n, lab):
    """En svag gløden dybt inde i øjenhulerne, som råddent ved, der lyser i mørket."""
    out = np.zeros_like(p)
    for sx, dz in ((1, -0.014), (-1, 0.006)):
        d = np.linalg.norm((p - np.array((sx * EYES[0], EYES[1] + 0.080, EYES[2] + dz))) / np.array((1, 1.5, 1)), axis=1)
        out += smoothstep(0.034, 0.010, d)[:, None] * np.array((0.20, 0.27, 0.05) if not OLD else (0.34, 0.17, 0.03), np.float32)
    return out * (lab == "ved")[:, None]


def growth(p, n, rnd):
    """Mos på det, der vender op, og hængende planter fra skuldre, arme og ryg."""
    if hollows(np.array([p], np.float32))[0] < 0.035 or p[2] < 0.05 or abs(p[0]) > 0.63 or p[2] > 1.86 or p[2] > 1.70 and (abs(p[0]) > 0.24 or p[1] > 0.32):
        return None
    hang = (0.0, 0.0, -1.0)
    if p[2] > 1.15 and rnd.random() < 0.30 and p[1] > -0.16:
        return (0.20, 0.032, 0.18, hang)
    if p[2] < 1.15 and rnd.random() < 0.10 and p[2] > 0.75:
        return (0.17, 0.030, 0.15, hang)
    if n[2] + rnd.uniform(-0.5, 0.25) < 0.15:
        return None
    return (0.065, 0.026, 0.55, (rnd.normal(0, 0.7), rnd.normal(0, 0.7), -0.25))


def main():
    open_template(MODEL)
    for name in ("Eyebrows", "Eyes", "SuperHero_Male"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)
    fig = Figure()
    fig.solid("krop", {"ved": wood}, (-0.72, -0.46, 0.0), (0.72, 0.46, 1.96), 0.0105, 7000)
    grow(fig)
    weigh.__defaults__ = (0.07, 8)
    ob, part = fig.build("Krop", flat_material("Midlertidig", (0.4, 0.4, 0.4)), bones())
    mat = paint(fig, ob, part, f"{MODEL}_ved", brush, rough=0.92, strength=1.7, glow=glow)
    shade([ob], None, 0.22, 0.35)
    multiply_shade(mat)
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    cards = tufts(ob, 1050, growth)
    at = np.array([c[0] for c in cards], np.float32)
    k = noise3(at, 7.0, 2, 51.0)[:, None]
    tone, colors = quantize(mix(np.broadcast_to(np.array(MOSS, np.float32), at.shape), np.array(LEAF, np.float32), smoothstep(0.50, 0.62, k[:, 0])) * (0.8 + 0.7 * noise3(at, 30.0, 1, 3.0))[:, None])
    fur_object(ob, cards, tone, colors * 1.25, f"Loev_{MODEL}", 0.95)
    mid = {"side": (0, 0, 0.98), "skraa": (0, 0, 0.98), "front": (0, 0, 0.98), "hoved": (0, -0.1, 1.58)}
    finish("15.000", None, views=views_of(mid, {"side": 2.5, "skraa": 2.5, "front": 2.5, "hoved": 0.95}, ("side", "skraa", "front", "hoved")))


main()

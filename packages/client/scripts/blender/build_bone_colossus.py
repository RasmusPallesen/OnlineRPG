"""Bygger Benhusets vogter (elite-bossen i Ossuariet): en kolos af benhusets kranier og knogler.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_bone_colossus.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/bone_colossus.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--" (se monster_kit.py): --fase 1, --render F, --pose skridt|slag, --no-save

Han er bygget af to ting, der gentages: et kranie og en lårbensknogle. Kraniet er en formel (`skull_sdf`), som
nettet lægges uden på, så det store hoved og de små kranier er samme form med forskellig tæthed. Hver knogle er
stift bundet til én knogle i riggen. Grundkroppen bruges ikke; skelettet røres ikke.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monster_kit import *  # noqa: E402,F403

SEED = 4
RND = random.Random(SEED)

# Teksturfelter (x, y, bredde, højde) på 1024 px. To kranier og fire knogler, så bunken ikke ligner kopier.
B_SKULL, B_SKULL2, B_BONE = (0, 0, 512, 512), (512, 0, 512, 512), (0, 512, 512, 384)
B_RUBBLE, B_WAX = (512, 512, 512, 512), (0, 896, 512, 128)
G_SKULL, G_MIST, G_FLAME, G_EYE = (0, 0, 512, 512), (512, 0, 512, 256), (512, 256, 128, 256), (640, 256, 128, 128)

# --- Kraniet som formel --------------------------------------------------------------
# Meter i naturlig størrelse, ansigtet mod -Y, origo midt i kraniet.


def ellipsoid(p, c, r):
    q = (p - np.array(c)) / np.array(r)
    k = np.linalg.norm(q, axis=-1)
    return (k - 1) * min(r)


def capsule(p, a, b, r):
    a, b = np.array(a), np.array(b)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)[..., None]
    return np.linalg.norm(p - a - (b - a) * t, axis=-1) - r


def box(p, c, half, r):
    q = np.abs(p - np.array(c)) - np.array(half)
    return np.linalg.norm(np.maximum(q, 0), axis=-1) + np.minimum(q.max(-1), 0) - r


def blend(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def carve(a, b, k):
    return -blend(-a, b, k)


def skull_sdf(p, jaw=True):
    """Afstand til kraniets overflade; spejlet om x = 0."""
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, 0.018, 0.022), (0.073, 0.094, 0.076))
    d = blend(d, box(q, (0, -0.052, -0.042), (0.034, 0.022, 0.032), 0.014), 0.03)
    d = blend(d, capsule(q, (0.012, -0.077, 0.004), (0.046, -0.062, 0.006), 0.013), 0.018)     # øjenbryn
    d = blend(d, capsule(q, (0.044, -0.066, -0.036), (0.066, -0.012, -0.030), 0.010), 0.014)   # kindben
    d = blend(d, box(q, (0, -0.070, -0.076), (0.024, 0.014, 0.014), 0.010), 0.016)             # overmund
    if jaw:
        d = np.minimum(d, jaw_sdf(q))
    d = carve(d, ellipsoid(q, (0.078, -0.052, 0.008), (0.016, 0.026, 0.026)), 0.012)           # tinding
    d = carve(d, ellipsoid(q, (0.031, -0.093, -0.016), (0.0215, 0.040, 0.0185)), 0.006)        # øjenhule
    return carve(d, blend(ellipsoid(q, (0.006, -0.098, -0.052), (0.0075, 0.030, 0.013)),
                          ellipsoid(q, (0.0, -0.098, -0.040), (0.006, 0.026, 0.010)), 0.006), 0.004)


def jaw_sdf(q):
    """Underkæben (q er allerede spejlet)."""
    d = capsule(q, (0.052, -0.004, -0.052), (0.046, -0.022, -0.112), 0.011)
    d = blend(d, capsule(q, (0.046, -0.022, -0.112), (0.016, -0.074, -0.122), 0.012), 0.012)
    return blend(d, capsule(q, (0.016, -0.076, -0.120), (0.0, -0.080, -0.120), 0.013), 0.01)


CENTER = np.array((0.0, -0.012, -0.022))


def skull_dirs(s, t):
    """Retning ud fra midten for (s, t) i 0-1: s rundt (tættest fortil), t fra issen og ned."""
    a = (s - 0.5) * 2
    az = math.pi * (0.42 * a + 0.58 * a ** 3)
    pol = math.pi * t
    return np.stack([np.sin(pol) * np.sin(az), -np.sin(pol) * np.cos(az), np.cos(pol)], -1)


def skull_points(s, t, jaw=True):
    """Går udefra ind mod midten til overfladen: kraniet set fra alle sider som én flade uden overhæng."""
    d = skull_dirs(s, t)
    r = np.full(s.shape, 0.22)
    for _ in range(70):
        r = np.maximum(r - 0.8 * skull_sdf(CENTER + d * r[..., None], jaw), 0.02)
    return CENTER + d * r[..., None]


AZ_WARP = np.linspace(0, 1, 2001)


def skull_template(az, pol, jaw=False, region=B_SKULL):
    """(punkter, flader, uv) for gitterlinjer i grader: az er 0 fortil (spejles), pol går fra issen og ned.
    Linjerne lægges gennem øjenhuler og næse, så også et lille kranie får et ansigt."""
    az = np.array([-a for a in reversed(az) if a > 0] + list(az), float)
    s = np.interp(az / 180, 0.42 * (2 * AZ_WARP - 1) + 0.58 * (2 * AZ_WARP - 1) ** 3, AZ_WARP)
    t, s = np.meshgrid(np.array(pol, float) / 180, s, indexing="ij")
    pts = skull_points(s, np.clip(t, 0.004, 0.996), jaw)
    verts = [Vector(p) for p in pts.reshape(-1, 3)]
    uvs = [region_uv(region, a, b) for a, b in zip(s.ravel(), t.ravel())]
    n, faces = t.shape[1], []
    for r in range(t.shape[0] - 1):
        for c in range(n - 1):
            f = (r * n + c, (r + 1) * n + c, (r + 1) * n + c + 1, r * n + c + 1)
            # Ved polerne er to af hjørnerne ens: gør dem til trekanter.
            faces.append(f[1:] if r == 0 else f[:1] + f[2:] if r == t.shape[0] - 2 else f)
    return verts, faces, uvs


def facing(d, roll=0.0):
    """Drejning, der vender kraniets ansigt (-Y) i retningen d med issen opad."""
    y = -d.normalized()
    up = Vector((0, 0, 1)) if abs(y.z) < 0.95 else Vector((0, -1, 0))
    x = y.cross(up).normalized()
    return Matrix((x, y, x.cross(y))).transposed() @ Matrix.Rotation(roll, 3, "Y")


class Pile:
    """Lægger kranier og knogler i en Builder."""

    def __init__(self):
        self.skulls, self.bones = Builder(), Builder()
        # Nakken (150-210 grader) er altid skjult i bunken og er åben.
        az, pol = (0, 8, 22, 36, 60, 98, 150), (0, 38, 62, 76, 87, 97, 107, 119, 138, 180)
        self.small = [skull_template(az, pol, region=reg) for reg in (B_SKULL, B_SKULL2)]

    def skull(self, p, d, bone, size=1.0, roll=0.0):
        v, f, uv = RND.choice(self.small)
        m = facing(d, roll)
        self.skulls.add([p + m @ (q * size) for q in v], f, bone if isinstance(bone, dict) else {bone: 1.0}, uv)

    def femur(self, a, b, r, bone, broken=False, sides=6):
        """Lårbensknogle fra a til b med ledhoveder i enderne; broken giver en knækket, spids ende ved b."""
        d = (b - a).normalized()
        u, w = frame(d)
        length = (b - a).length
        prof = [(0.0, 0.8), (0.055, 1.75), (0.19, 0.95)]
        prof += [(0.88, 0.85)] if broken else [(0.81, 0.92), (0.945, 1.7), (1.0, 0.8)]
        verts, uvs, strip = [], [], column(B_BONE, RND.randrange(4), 4)
        for t, k in prof:
            for i in range(sides):
                an = 2 * math.pi * i / sides
                # To knoer i enderne i stedet for en rund kugle.
                knob = 1 + 0.28 * math.cos(2 * an) * (k > 1.2)
                verts.append(a + d * t * length + (u * math.cos(an) + w * math.sin(an)) * r * k * knob)
                uvs.append(region_uv(strip, abs(2 * i / sides - 1), t))
        faces = [(j * sides + i, j * sides + (i + 1) % sides, (j + 1) * sides + (i + 1) % sides, (j + 1) * sides + i)
                 for j in range(len(prof) - 1) for i in range(sides)]
        last = (len(prof) - 1) * sides
        faces.append(tuple(range(sides - 1, -1, -1)))
        if broken:
            verts.append(b + u * r * 0.5)
            uvs.append(region_uv(strip, 0.5, 1.0))
            faces += [(last + i, last + (i + 1) % sides, len(verts) - 1) for i in range(sides)]
        else:
            faces.append(tuple(last + i for i in range(sides)))
        self.bones.add(verts, faces, bone if isinstance(bone, dict) else {bone: 1.0}, uvs)

    def bundle(self, name, t0, t1, rad, count, r, twist=0.25, offset=Vector(), squash=1.0):
        """Et bundt lårbensknogler rundt om en af riggens knogler."""
        h, e = bone_world(name)
        d = e - h
        u, w = frame(d)
        for k in range(count):
            a = 2 * math.pi * (k + RND.uniform(-0.2, 0.2)) / count
            s0, s1 = t0 + RND.uniform(-0.05, 0.05), t1 + RND.uniform(-0.06, 0.06)
            k0, k1 = rad * RND.uniform(0.88, 1.08), rad * RND.uniform(0.82, 1.02)
            p0 = h + d * s0 + (u * math.cos(a) + w * math.sin(a) * squash) * k0 + offset
            a += twist * RND.uniform(0.4, 1.4)
            p1 = h + d * s1 + (u * math.cos(a) + w * math.sin(a) * squash) * k1 + offset
            if RND.random() < 0.5:
                p0, p1 = p1, p0
            self.femur(p0, p1, r * RND.uniform(0.85, 1.15), name)


def blob(b, c, r, weights, seg=12, rings=8, bumpy=0.12, region=B_RUBBLE):
    """Murbrokker af knust ben, der fylder mellem knoglerne."""
    rows, uvs = [], []
    for j in range(rings + 1):
        th = math.pi * j / rings
        row = []
        for i in range(seg + 1):
            ph = 2 * math.pi * (i % seg) / seg
            k = 1 + bumpy * (math.sin(3 * ph + j * 1.7) * 0.5 + math.sin(5 * ph + j * 2.9) * 0.5) * math.sin(th)
            row.append(c + Vector((math.sin(th) * math.cos(ph) * r[0], math.sin(th) * math.sin(ph) * r[1], math.cos(th) * r[2])) * k)
            uvs.append(region_uv(region, i / seg, j / rings))
        rows.append(row)
    v, f = grid(rows)
    b.add(v, f, weights, uvs)


def limb_fill(b, name, r0, r1, t0=0.0, t1=1.0, seg=8):
    h, e = bone_world(name)
    d = e - h
    u, w = frame(d)
    rows = [[h + d * (t0 + (t1 - t0) * t) + (u * math.cos(2 * math.pi * k / seg) + w * math.sin(2 * math.pi * k / seg)) * (r0 + (r1 - r0) * t)
             for k in range(seg + 1)] for t in (0, 0.5, 1)]
    v, f = grid(rows)
    b.add(v, f, {name: 1.0}, grid_uvs(rows, B_RUBBLE))


# --- Delene ---------------------------------------------------------------------------

CHEST = "spine_03"


def ribcage(pile):
    """Fire par kæmpeben: hvert er en bue af to lårbensknogle-tykke led fra ryggen om til brystbenet."""
    b = pile.bones
    for i in range(4):
        t = i / 3
        z = 1.49 - 0.29 * t
        rx = (0.24, 0.29, 0.30, 0.27)[i]
        ry = (0.15, 0.19, 0.205, 0.195)[i]
        end = (2.75, 2.8, 2.65, 2.15)[i]
        for sx in (-1, 1):
            path, radii = [], []
            for k in range(8):
                a = 0.12 + (end - 0.12) * k / 7
                p = Vector((sx * math.sin(a) * rx, 0.03 + math.cos(a) * ry, z - 0.085 * math.sin(a * 0.5) ** 2 - 0.02 * t))
                path.append(p)
                radii.append(0.0265 * (1 - 0.35 * (k / 7) ** 2) * (1 + 0.15 * math.sin(k * 2.1 + i)))
            v, f = spike(path + [path[-1] + (path[-1] - path[-2]) * 0.25], radii, sides=6)
            b.add(v, f, {CHEST: 1.0}, spike_uvs(radii, 6, column(B_BONE, 1, 4)))
    # Brystben: tre brede led.
    for k in range(3):
        z = 1.44 - 0.085 * k
        y = -0.135 - 0.022 * k
        pile.femur(Vector((0, y, z + 0.04)), Vector((0, y - 0.018, z - 0.045)), 0.020, CHEST)


def spine(pile):
    """Ryghvirvler med torntappe fra bækkenet op under brystkassen."""
    for k in range(7):
        z = 0.98 + 0.055 * k
        bone = "pelvis" if z < 1.06 else "spine_01" if z < 1.17 else "spine_02"
        c = Vector((0, 0.045 + 0.01 * math.sin(k), z))
        blob(pile.bones, c, (0.058, 0.05, 0.030), {bone: 1.0}, 8, 4, 0.1)
        v, f = spike([c + Vector((0, 0.035, 0)), c + Vector((0, 0.09, -0.012)), c + Vector((0, 0.125, -0.035))], [0.018, 0.012], 6)
        pile.bones.add(v, f, {bone: 1.0}, spike_uvs([0.018, 0.012], 6, column(B_BONE, 1, 4)))


def hump(pile):
    """Ryg og skuldre: en bunke kranier, der alle kigger udad."""
    c, r = Vector((0, 0.075, 1.40)), Vector((0.30, 0.185, 0.235))
    blob(pile.bones, c, r * 0.9, {CHEST: 1.0}, 12, 7, 0.06)
    spots = []
    for el, n, a0, a1 in ((1.15, 2, -0.75, 0.75), (0.62, 5, -1.45, 1.45), (0.05, 4, -1.0, 1.0), (-0.52, 3, -0.7, 0.7)):
        for k in range(n):
            az = a0 + (a1 - a0) * k / (n - 1)
            spots.append((el + RND.uniform(-0.06, 0.06), az + RND.uniform(-0.06, 0.06)))
    # Rundt om halsen, hvor man ellers ser ind i bunken forfra.
    spots += [(0.95, 2.2), (0.95, -2.2), (0.45, 2.15), (0.45, -2.15), (1.45, 3.14)]
    for el, az in spots:
        d = Vector((math.sin(az) * math.cos(el), math.cos(az) * math.cos(el), math.sin(el)))
        p = c + Vector((d.x * r.x, d.y * r.y, d.z * r.z))
        look = Vector((d.x / r.x, d.y / r.y, d.z / r.z * 0.6)).normalized()
        pile.skull(p, look, CHEST, RND.uniform(1.1, 1.32), RND.uniform(-0.45, 0.45))


def shoulders(pile):
    for sx, side in ((1, "l"), (-1, "r")):
        bone = f"upperarm_{side}"
        h, e = bone_world(bone)
        c = h + (e - h) * 0.06 + Vector((0, -0.01, 0.015))
        blob(pile.bones, c, (0.1, 0.1, 0.1), {bone: 1.0}, 8, 5)
        big = 1.4 if side == "r" else 1.25
        for d in (Vector((sx * 0.55, -0.8, 0.15)), Vector((sx * 0.9, -0.1, 0.55)), Vector((sx * 0.6, 0.85, 0.2))):
            d.normalize()
            pile.skull(c + d * 0.095, d, bone, big * RND.uniform(0.9, 1.08), RND.uniform(-0.35, 0.35))
        # Knækkede knogler, der stritter op af skulderen.
        for k in range(3):
            a = -0.5 + 0.55 * k
            d = Vector((sx * (0.35 + 0.15 * k), a * 0.7, 1)).normalized()
            p = c + Vector((sx * 0.02, a * 0.10, 0.05))
            pile.femur(p, p + d * RND.uniform(0.19, 0.25), 0.014, bone, broken=True)


def arms(pile):
    for side in "lr":
        sx = 1 if side == "l" else -1
        big = 1.0 if side == "l" else 1.18
        limb_fill(pile.bones, f"upperarm_{side}", 0.06, 0.055)
        pile.bundle(f"upperarm_{side}", 0.18, 1.0, 0.066 * big, 6, 0.021, 0.5)
        limb_fill(pile.bones, f"lowerarm_{side}", 0.06, 0.07 * big)
        pile.bundle(f"lowerarm_{side}", 0.02, 1.02, 0.078 * big, 7, 0.0235, 0.45)
        elbow = bone_world(f"lowerarm_{side}")[0]
        pile.skull(elbow + Vector((sx * 0.02, 0.055, 0.02)), Vector((sx * 0.5, 1, 0.3)), f"lowerarm_{side}", 0.95 * big)


def claw_hand(pile):
    """Venstre hånd: fem lange fingre af hele knogler."""
    h, e = bone_world("hand_l")
    blob(pile.bones, h + (e - h) * 0.5, (0.06, 0.065, 0.05), {"hand_l": 1.0}, 8, 5)
    for finger in ("thumb", "index", "middle", "ring", "pinky"):
        base = bone_world(f"{finger}_01_l")[0]
        wrist = h + (base - h) * 0.2
        pile.femur(wrist, base, 0.019, "hand_l", sides=6)
        pts = [bone_world(f"{finger}_0{k}_l") for k in (1, 2, 3)]
        p = base
        for k, (a, b) in enumerate(pts):
            d = (b - a).normalized()
            q = p + d * (b - a).length * (2.0 if finger != "thumb" else 1.45)
            if k < 2:
                pile.femur(p, q, 0.0175 - 0.002 * k, f"{finger}_0{k + 1}_l", sides=6)
            else:
                tip = q + d * 0.05 + Vector((-0.012, 0, -0.012))
                v, f = spike([p, p.lerp(tip, 0.5) + Vector((0.005, 0, 0.006)), tip], [0.016, 0.0115], 6)
                pile.bones.add(v, f, {f"{finger}_03_l": 1.0}, spike_uvs([0.016, 0.0115], 6, column(B_BONE, 1, 4)))
            p = q


def club_hand(pile):
    """Højre hånd er en kølle: kranier presset sammen om næven med splinter udad."""
    h, e = bone_world("hand_r")
    d = (e - h).normalized()
    c = h + d * 0.09
    blob(pile.bones, c, (0.085, 0.085, 0.085), {"hand_r": 1.0}, 8, 6)
    u, w = frame(d)
    looks = [d * 1.0 - u * 0.1] + [u * math.cos(a) + w * math.sin(a) + d * 0.15 for a in (0.3, 1.85, 3.4, 4.95)]
    for k, look in enumerate(looks):
        look = look.normalized()
        pile.skull(c + look * 0.082, look, "hand_r", RND.uniform(1.15, 1.35), RND.uniform(-0.5, 0.5))
    for k in range(4):
        a = 1.07 + 2 * math.pi * k / 4
        look = (u * math.cos(a) + w * math.sin(a) + d * 0.9).normalized()
        pile.femur(c + look * 0.06, c + look * RND.uniform(0.22, 0.26), 0.017, "hand_r", broken=True)


def legs(pile):
    for side in "lr":
        sx = 1 if side == "l" else -1
        limb_fill(pile.bones, f"thigh_{side}", 0.075, 0.055, 0.02)
        pile.bundle(f"thigh_{side}", 0.04, 0.98, 0.088, 7, 0.026, 0.5, offset=Vector((sx * 0.025, 0, 0)))
        knee = bone_world(f"calf_{side}")[0]
        pile.skull(knee + Vector((sx * 0.025, -0.075, -0.005)), Vector((sx * 0.15, -1, 0.05)), f"calf_{side}", 1.3)
        limb_fill(pile.bones, f"calf_{side}", 0.055, 0.06)
        pile.bundle(f"calf_{side}", 0.06, 0.95, 0.08, 7, 0.0245, 0.45, offset=Vector((sx * 0.025, 0, 0)))
        foot, toe = bone_world(f"foot_{side}")
        blob(pile.bones, Vector((foot.x + sx * 0.022, foot.y - 0.01, 0.065)), (0.092, 0.105, 0.06), {f"foot_{side}": 1.0}, 8, 5)
        for k in range(4):
            s = (k - 1.5) / 1.5
            a = Vector((foot.x + sx * 0.022 + s * 0.05, foot.y - 0.02, 0.09))
            b = Vector((foot.x + sx * 0.025 + s * 0.092, toe.y + 0.01, 0.036))
            pile.femur(a, b, 0.024, f"foot_{side}", sides=6)
            tip = b + Vector((s * 0.02, -0.15 + 0.02 * abs(s), -0.026))
            v, f = spike([b, b.lerp(tip, 0.5) + Vector((0, 0, 0.012)), tip], [0.027, 0.020], 6)
            pile.bones.add(v, f, {f"ball_{side}": 1.0}, spike_uvs([0.027, 0.020], 6, column(B_BONE, 1, 4)))


def hips(pile):
    """Bækkenet: to hofteskåle og et bælte af kranier mellem lårbensknogler, som guirlanderne i et benhus."""
    blob(pile.bones, Vector((0, 0.04, 0.96)), (0.155, 0.10, 0.075), {"pelvis": 1.0}, 12, 6)
    n = 6
    for k in range(n):
        a = 2 * math.pi * k / n
        d = Vector((math.sin(a), -math.cos(a), 0))
        p = Vector((d.x * 0.175, 0.035 + d.y * 0.12, 0.985))
        pile.skull(p, d + Vector((0, 0, -0.12)), "pelvis", 1.0, RND.uniform(-0.2, 0.2))
    for k in range(5):
        # Knogler i reb ned over skridtet som et lændeklæde.
        x = (k - 2) * 0.036
        length = (0.14, 0.2, 0.25, 0.19, 0.15)[k]
        top = Vector((x, -0.105 + abs(x) * 0.3, 0.93))
        pile.femur(top, top + Vector((x * 0.15, -0.012, -length)), 0.0165, "pelvis", sides=6)


def big_head(mat):
    """Det store kranie, lavt mellem skuldrene, med åben underkæbe, tænder og en krone af splinter."""
    size, c = 1.42, Vector((0, -0.085, 1.615))
    tilt = Matrix.Rotation(math.radians(-8), 3, "X")
    b = Builder()
    v, f, uv = skull_template((0, 5, 10, 16, 22, 28, 35, 44, 56, 72, 92, 118, 148, 180), (0, 22, 42, 58, 68, 75, 81, 87, 93, 99, 105, 111, 117, 124, 132, 142, 156, 180))
    b.add([c + tilt @ (q * size) for q in v], f, HEAD, uv)
    # Underkæben er en bue, som hænger åben.
    gape = Matrix.Rotation(math.radians(16), 3, "X")
    hinge = Vector((0, -0.004, -0.052))

    def low(q):
        return c + tilt @ ((hinge + gape @ (q - hinge)) * size)
    path = [Vector(p) for p in ((0.052, 0.004, -0.026), (0.055, -0.006, -0.080), (0.047, -0.026, -0.112), (0.034, -0.058, -0.120),
                                (0.016, -0.080, -0.122))]
    path = path + [Vector((0, -0.084, -0.122))] + [Vector((-p.x, p.y, p.z)) for p in reversed(path)]
    rows = []
    for i, p in enumerate(path):
        t = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
        side = t.cross(Vector((0, 0, 1)))
        side = side.normalized() if side.length > 0.2 else Vector((0, 1, 0))
        up = side.cross(t).normalized()
        hgt = 0.016 if 2 <= i <= 8 else 0.012
        rows.append([low(p + side * math.cos(a) * 0.0095 + up * math.sin(a) * hgt) for a in (2 * math.pi * k / 6 for k in range(7))])
    vv, ff = grid(rows)
    b.add(vv, ff, HEAD, grid_uvs(rows, column(B_BONE, 2, 4), swap=True))
    # Tænder: løse, lange og skæve.
    for k in range(10):
        a = (k - 4.5) / 4.5
        x = 0.029 * a
        up_p = Vector((x, -0.092 + 0.022 * a * a, -0.088))
        n = 0.020 * RND.uniform(0.75, 1.25)
        tooth = [up_p, up_p + Vector((0, -0.001, -n * 0.6)), up_p + Vector((RND.uniform(-0.002, 0.002), 0.001, -n))]
        sp, sf = spike([c + tilt @ (q * size) for q in tooth], [0.0062, 0.005], 4)
        b.add(sp, sf, HEAD, spike_uvs([1, 1], 4, column(B_BONE, 1, 4)))
        lo = Vector((x * 0.95, -0.083 + 0.020 * a * a, -0.110))
        tooth = [lo, lo + Vector((0, 0, n * 0.6)), lo + Vector((RND.uniform(-0.002, 0.002), 0, n))]
        sp, sf = spike([low(q) for q in tooth], [0.0058, 0.0047], 4)
        b.add(sp, sf, HEAD, spike_uvs([1, 1], 4, column(B_BONE, 1, 4)))
    ob = b.build("Hoved", mat, close=True)
    return ob, c, size, tilt


def crown(pile, c, size, tilt):
    for k in range(7):
        a = -1.9 + 3.8 * k / 6
        d = Vector((math.sin(a), -math.cos(a) * 0.9 + 0.1, 0))
        p = c + tilt @ (Vector((d.x * 0.058, 0.018 + d.y * 0.072, 0.058)) * size)
        out = (d * 0.42 + Vector((0, 0.12, 1))).normalized()
        pile.femur(p, p + out * (0.17 - 0.035 * abs(a) / 1.9 + 0.02 * (k % 2)), 0.0125, HEAD, broken=True, sides=6)


def candles(wax, flame):
    """Benhusets vokslys, smeltet fast på skuldre og ryg; de brænder stadig."""
    b, fl = Builder(), Builder()
    spots = [((0.30, -0.02, 1.56), 0.085, "upperarm_l"), ((0.23, 0.10, 1.585), 0.10, CHEST), ((0.16, 0.16, 1.60), 0.065, CHEST),
             ((-0.17, 0.14, 1.60), 0.09, CHEST), ((-0.24, 0.08, 1.585), 0.06, CHEST)]
    for (x, y, z), h, bone in spots:
        base = Vector((x, y, z - 0.03))
        rows = []
        for t, r in ((0, 0.034), (0.25, 0.024), (0.45, 0.019), (0.97, 0.0175), (1.0, 0.014), (0.95, 0.002)):
            rows.append([base + Vector((math.sin(2 * math.pi * k / 8) * r, math.cos(2 * math.pi * k / 8) * r, (h + 0.03) * t)) for k in range(9)])
        v, f = grid(rows)
        b.add(v, f, {bone: 1.0}, grid_uvs(rows, B_WAX))
        top = base + Vector((0, 0, h + 0.03))
        v, f = spike([top + Vector((0, 0, z)) for z in (0.0, 0.012, 0.028, 0.058)], [0.003, 0.0095, 0.0075], 6)
        fl.add(v, f, {bone: 1.0}, spike_uvs([0.003, 0.0095, 0.0075], 6, G_FLAME))
    return b.build("Vokslys", wax), fl.build("Flammer", flame)


def soul(mat, c, size, tilt):
    """Sjælelyset: et spøgelsesagtigt ansigt i tåge inde i brystkassen og gløden i det store kranies øjenhuler."""
    b = Builder()
    blob(b, Vector((0, 0.035, 1.28)), (0.175, 0.07, 0.13), {CHEST: 1.0}, 12, 7, 0.1, G_MIST)
    v, f, uv = skull_template((0, 8, 16, 22, 29, 36, 48, 66, 98, 150), (0, 32, 56, 70, 79, 87, 95, 102, 109, 118, 132, 152, 180), region=G_SKULL)
    m = Matrix.Rotation(math.radians(6), 3, "X")
    b.add([Vector((0, -0.005, 1.285)) + m @ (q * 1.15) for q in v], f, {CHEST: 1.0}, uv)
    for sx in (-1, 1):
        blob(b, c + tilt @ (Vector((sx * 0.031, -0.060, -0.016)) * size), (0.0125, 0.010, 0.0105), HEAD, 8, 5, 0.0, G_EYE)
    return b.build("Sjaelelys", mat, close=True)


# --- Fase 2: malede teksturer, skygge i sprækkerne og 2 materialer -------------------------

OLD, PALE, DIRT, SOOT = (0.40, 0.30, 0.175), (0.80, 0.715, 0.55), (0.135, 0.088, 0.047), (0.030, 0.022, 0.016)


def bare_sdf(p):
    """Kraniet uden huller: forskellen til skull_sdf er hullernes dybde."""
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    d = ellipsoid(q, (0, 0.018, 0.022), (0.073, 0.094, 0.076))
    d = blend(d, box(q, (0, -0.052, -0.042), (0.034, 0.022, 0.032), 0.014), 0.03)
    return blend(d, box(q, (0, -0.070, -0.076), (0.024, 0.014, 0.014), 0.010), 0.016)


def crack_lines(p, freq, offset, width=0.02):
    """Tynde revner: kanten mellem to niveauer i støj."""
    n = noise3(p, freq, 3, offset)
    return np.exp(-((n - 0.5) / width) ** 2)


def paint_skull(w, h, variant):
    """Farve, højde og mørke huller for hvert punkt i kraniets eget (s, t)-gitter."""
    s, t = np.meshgrid((np.arange(w) + 0.5) / w, (np.arange(h) + 0.5) / h)
    pos = skull_points(s, np.clip(t, 0.004, 0.996), False)
    p = pos.reshape(-1, 3).astype(np.float32)
    x, y, z = p.T
    ax = np.abs(x)
    off = 40.0 * variant
    blot, fine = noise3(p, 28, 4, 3 + off), noise3(p, 320, 3, 9 + off)
    col = mix(OLD, PALE, smoothstep(0.25, 0.75, 0.75 * blot + 0.25 * fine))
    col = mix(col, DIRT, smoothstep(0.52, 0.75, noise3(p, 45, 4, 21 + off)) * (0.75 if variant else 0.5))
    col = mix(col, (0.17, 0.19, 0.10), smoothstep(0.6, 0.78, noise3(p, 20, 3, 33 + off)) * 0.4 * variant)
    hgt = fine * 0.8 + blot * 2

    # Kraniets sømme: tværs over issen og på langs bagtil, i små tunger.
    wig = 0.0035 * np.sin(x * 1300 + 4 * noise3(p, 90, 2, 5.0)) + 0.012 * (noise3(p, 30, 2, 6.0) - 0.5)
    suture = np.exp(-((y + 0.012 + 0.25 * ax + wig) / 0.0013) ** 2) * smoothstep(0.02, 0.04, z)
    wig = 0.0035 * np.sin(y * 1300 + 4 * noise3(p, 90, 2, 7.0))
    suture = np.maximum(suture, np.exp(-((x + wig) / 0.0013) ** 2) * smoothstep(0.02, 0.04, z) * smoothstep(-0.012, 0.0, y))
    crack = crack_lines(p, 26, 50 + off, 0.006) * smoothstep(0.5, 0.65, noise3(p, 12, 2, 60 + off))
    line = np.maximum(suture * 0.8, crack)
    col = mix(col, SOOT, line * 0.8)
    hgt -= line * 5

    # Huller: øjne, næse og tindinger. Dybden er afstanden ned under den hele form.
    depth = -bare_sdf(p)
    brow = smoothstep(0.004, 0.016, depth)
    eye = np.exp(-(((ax - 0.031) / 0.0215) ** 2 + ((z + 0.016) / 0.0185) ** 2) ** 3) * (y < -0.02)
    nose = np.exp(-((ax / 0.0125) ** 2 + ((z + 0.047) / 0.0155) ** 2) ** 3) * (y < -0.04)
    hole = np.maximum.reduce([eye, nose, brow * 0.6])
    col = mix(col, DIRT, smoothstep(0.02, 0.4, hole) * 0.8)
    col = mix(col, (0.008, 0.006, 0.005), smoothstep(0.25, 0.75, hole))
    hgt -= smoothstep(0.1, 0.7, hole) * 10

    # Overmundens tænder: lyse felter med mørke mellemrum og mørke tandhuller.
    mouth = smoothstep(-0.078, -0.082, z) * smoothstep(-0.103, -0.099, z) * smoothstep(-0.048, -0.06, y) * (ax < 0.036)
    u = x / 0.0078 + 0.5
    gap = smoothstep(0.30, 0.46, np.abs(u % 1 - 0.5))
    lost = LATTICE[(np.floor(u).astype(int) + 7) % 64, variant, 3] < 0.22
    tooth = mouth * (1 - gap)
    col = mix(col, mix((0.50, 0.38, 0.20), (0.80, 0.70, 0.50), fine), tooth * 0.8)
    col = mix(col, SOOT, mouth * np.maximum(gap, lost) * 0.9)
    col = mix(col, SOOT, smoothstep(-0.094, -0.101, z) * 0.75)
    hgt += tooth * 4
    if variant:
        # Det andet kranie er slået ind i panden.
        d = np.hypot(x - 0.026, z - 0.056) + 0.012 * (noise3(p, 60, 2, 71.0) - 0.5)
        dent = smoothstep(0.0165, 0.0135, d) * (y < 0.02)
        ray = crack_lines(p, 50, 80.0, 0.012) * smoothstep(0.05, 0.015, d) * (y < 0.02)
        col = mix(col, SOOT, np.maximum(dent, ray * 0.8))
        hgt -= dent * 9 + ray * 3
    return col.reshape(h, w, 3), hgt.reshape(h, w), hole.reshape(h, w)


def paint_bone():
    color, height = np.full((ATLAS, ATLAS, 3), OLD, np.float32), np.zeros((ATLAS, ATLAS), np.float32)

    def put(region, c, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, hgt
    for k, region in enumerate((B_SKULL, B_SKULL2)):
        c, hgt, _ = paint_skull(region[2], region[3], k)
        put(region, c, hgt)

    # Fire lange knogler: årer på langs, porøse ledhoveder i enderne, hver sin alder.
    for k in range(4):
        region = column(B_BONE, k, 4)
        _, _, w, h = region
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        n, streak, fine = noise2(h, w, 7, 2.5, 4, 100 + 9 * k), noise2(h, w, 5, 22, 3, 103 + 9 * k), noise2(h, w, 90, 40, 2, 106 + 9 * k)
        c = mix(OLD, PALE, np.clip(smoothstep(0.2, 0.8, 0.5 * n + 0.35 * streak + 0.15 * fine) + (0.1, -0.12, 0.2, -0.25)[k], 0, 1))
        ends = np.maximum(smoothstep(0.2, 0.06, t), smoothstep(0.8, 0.94, t))
        pores = smoothstep(0.56, 0.68, fine) * ends
        split = np.exp(-((noise2(h, w, 2.5, 9, 2, 110 + 9 * k) - 0.5) / 0.012) ** 2) * smoothstep(0.5, 0.6, n)
        c = mix(c, DIRT, np.clip(smoothstep(0.5, 0.72, noise2(h, w, 9, 4, 4, 113 + 9 * k)) * 0.65 + ends * 0.22, 0, 1))
        c = mix(c, SOOT, np.maximum(pores * 0.6, split * 0.85))
        put(region, c, streak * 4 + fine - pores * 2 - split * 5)

    # Murbrokker af knust ben: kantede stumper i forskellig tone med sorte mellemrum.
    _, _, w, h = B_RUBBLE
    rng = np.random.default_rng(SEED)
    cells = 24
    jit, tone = rng.random((cells, cells, 2)), rng.random((cells, cells))
    gy, gx = np.mgrid[0:h, 0:w] / np.array([h, w]).reshape(2, 1, 1) * cells
    gx, gy = gx + 0.5 * (noise2(h, w, 20, 20, 2, 140) - 0.5), gy + 0.5 * (noise2(h, w, 20, 20, 2, 143) - 0.5)
    best, second, pick = np.full((h, w), 9.0), np.full((h, w), 9.0), np.zeros((h, w))
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            iy, ix = np.floor(gy).astype(int) + dy, np.floor(gx).astype(int) + dx
            j = jit[iy % cells, ix % cells]
            d = np.hypot(iy + j[..., 0] - gy, ix + j[..., 1] - gx)
            nearer = d < best
            second = np.where(nearer, best, np.minimum(second, d))
            pick = np.where(nearer, tone[iy % cells, ix % cells], pick)
            best = np.where(nearer, d, best)
    edge = smoothstep(0.02, 0.22, second - best)
    c = mix(DIRT, mix(OLD, PALE, pick * 0.6), 0.35 + 0.5 * pick)
    c = mix(c, DIRT, smoothstep(0.4, 0.7, noise2(h, w, 12, 12, 4, 146)) * 0.6)
    put(B_RUBBLE, mix(SOOT, c, edge), edge * 7 + noise2(h, w, 90, 90, 2, 149))

    # Voks: gulnet og sodet foroven, med løb nedad.
    _, _, w, h = B_WAX
    t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    run = noise2(h, w, 1.2, 14, 3, 160)
    c = mix((0.46, 0.35, 0.19), (0.80, 0.71, 0.50), smoothstep(0.3, 0.7, run))
    put(B_WAX, mix(c, (0.95, 0.62, 0.25), smoothstep(0.65, 1.0, t) * 0.6), run * 8)
    return new_image("T_Benhus", color), new_image("T_Benhus_N", normal_map(height, 0.45), noncolor=True)


def paint_glow():
    """Sjælelyset (koldt grønt) og flammerne i samme lille atlas; kun glød betyder noget."""
    glow = np.zeros((ATLAS, ATLAS, 3), np.float32)

    def put(region, c):
        x, y, w, h = region
        glow[y:y + h, x:x + w] = c
    dark, mid, hot = (0.0, 0.022, 0.014), (0.004, 0.17, 0.10), (0.16, 0.62, 0.40)
    _, _, w, h = G_SKULL
    _, hgt, hole = paint_skull(w, h, 0)
    wisp = noise2(h, w, 9, 9, 4, 200)
    c = mix(mid, hot, smoothstep(0.35, 0.75, wisp) * 0.8)
    put(G_SKULL, mix(c, (0.0, 0.006, 0.004), smoothstep(0.08, 0.5, hole)))
    _, _, w, h = G_MIST
    n = noise2(h, w, 4, 6, 4, 210)
    vein = smoothstep(0.80, 0.98, 1 - np.abs(2 * noise2(h, w, 6, 9, 3, 214) - 1))
    put(G_MIST, mix(mix(dark, mid, smoothstep(0.35, 0.7, n) * 0.55), hot, vein * 0.45))
    _, _, w, h = G_FLAME
    t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
    put(G_FLAME, mix(mix((0.10, 0.08, 0.16), (0.80, 0.52, 0.12), smoothstep(0.0, 0.3, t)), (0.85, 0.34, 0.02), smoothstep(0.55, 1.0, t)))
    put(G_EYE, mix(mid, hot, np.full((G_EYE[3], G_EYE[2]), 0.6)))
    return new_image("T_Benhus_Glod", glow * 0.25), new_image("T_Benhus_Glod_E", glow)


def shade(parts):
    """Farve pr. punkt: skygge, hvor knoglerne ligger tæt (stråler mod de andre dele), og en egen tone til hver knogle.
    Ganges på teksturen, så to ens knogler ikke ser ens ud, og bunken får dybde i alle retninger af lyset."""
    verts, faces = [], []
    for ob in parts:
        base = len(verts)
        verts += [ob.matrix_world @ v.co for v in ob.data.vertices]
        faces += [tuple(base + i for i in p.vertices) for p in ob.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    dirs = []
    for k in range(28):
        z = 1 - 2 * (k + 0.5) / 28
        a = k * 2.399963
        dirs.append(Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)))
    rnd = random.Random(SEED)
    for ob in parts:
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.normal_update()
        tone, seen = {}, set()
        for v in bm.verts:
            if v in seen:
                continue
            k, warm, todo = rnd.uniform(0.68, 1.0), rnd.uniform(0.90, 1.0), [v]
            seen.add(v)
            while todo:
                u = todo.pop()
                tone[u.index] = (k, k * (0.5 + 0.5 * warm), k * warm)
                for e in u.link_edges:
                    o = e.other_vert(u)
                    if o not in seen:
                        seen.add(o)
                        todo.append(o)
        col = ob.data.color_attributes.new("Skygge", "FLOAT_COLOR", "POINT")
        for v in bm.verts:
            p = ob.matrix_world @ v.co + v.normal * 0.004
            open_, total = 0.0, 0.0
            for d in dirs:
                w = d.dot(v.normal)
                if w > 0.05:
                    hit = tree.ray_cast(p, d, 0.16)
                    total += w
                    open_ += w * (1.0 if hit[0] is None else (hit[3] / 0.16) ** 1.5 * 0.7)
            ao = 0.22 + 0.78 * (open_ / max(total, 1e-6)) ** 1.15
            # Støvet og mørkere nedad mod gulvet.
            ao *= 0.78 + 0.22 * smooth01(0.0, 0.5, p.z)
            col.data[v.index].color = (*[c * ao for c in tone[v.index]], 1.0)
        bm.free()
        ob.data.color_attributes.render_color_index = 0
        ob.data.color_attributes.active_color_index = 0


def materials2(parts, glow_parts):
    ben = painted_material("Benhus_Ben", *paint_bone(), rough=0.82)
    nt = ben.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    link = bsdf.inputs["Base Color"].links[0]
    source = link.from_socket
    nt.links.remove(link)
    node, attr = nt.nodes.new("ShaderNodeMix"), nt.nodes.new("ShaderNodeVertexColor")
    attr.layer_name = "Skygge"
    node.data_type, node.blend_type = "RGBA", "MULTIPLY"
    node.inputs[0].default_value = 1.0
    colors = [i for i in node.inputs if i.type == "RGBA"]
    nt.links.new(source, colors[0])
    nt.links.new(attr.outputs["Color"], colors[1])
    nt.links.new(next(o for o in node.outputs if o.type == "RGBA"), bsdf.inputs["Base Color"])
    glow_color, glow = paint_glow()
    sjael = painted_material("Benhus_Glod", glow_color, glow=glow, rough=1.0)
    shade(parts)
    for obs, mat in ((parts, ben), (glow_parts, sjael)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)


# --- Hovedprogram ----------------------------------------------------------------

def main():
    start("bone_colossus")
    for name in ("SuperHero_Male", "Eyes", "Eyebrows"):
        bpy.data.objects.remove(bpy.data.objects[name], do_unlink=True)

    bone_m = flat_material("Vogter_Ben", (0.52, 0.45, 0.32), rough=0.8)
    skull_m = flat_material("Vogter_Kranie", (0.60, 0.53, 0.39), rough=0.75)
    wax = flat_material("Vogter_Voks", (0.62, 0.55, 0.42), rough=0.5)
    flame = flat_material("Vogter_Flamme", (1.0, 0.55, 0.12), glow=6.0)
    cold = flat_material("Vogter_Sjael", (0.05, 0.62, 0.40), glow=1.2)

    pile = Pile()
    ribcage(pile)
    spine(pile)
    hump(pile)
    shoulders(pile)
    arms(pile)
    claw_hand(pile)
    club_hand(pile)
    legs(pile)
    hips(pile)
    head_ob, c, size, tilt = big_head(skull_m)
    crown(pile, c, size, tilt)
    parts = [head_ob, pile.skulls.build("Kranier", skull_m, recalc=False, close=True), pile.bones.build("Knogler", bone_m)]
    wax_ob, flame_ob = candles(wax, flame)
    parts.append(wax_ob)
    glow_parts = [flame_ob, soul(cold, c, size, tilt)]
    if FASE >= 2:
        materials2(parts, glow_parts)
    finish("20.000")


main()

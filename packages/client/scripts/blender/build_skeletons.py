"""Bygger skeletskytten (skeleton_rogue) og skeletlakajen (skeleton_minion) over
grundfilens A-positur. Samme fremgangsmåde som build_skeleton_mage.py.

Kør fra repoets rod, én gang pr. model:
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_skeletons.py -- --model skeleton_rogue
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_skeletons.py -- --model skeleton_minion

Valgfrit efter "--":
    --fase 1      kun den grove form (grå), til et første skærmbillede
    --preview F   eksportér også en ubundet forhåndsvisning til F (.glb)
    --no-save     gem ikke art/monsters/<model>.blend

Scriptet gemmer art/monsters/<model>.blend. Bind, eksportér og test derefter med
    blender -b packages/client/art/monsters/<model>.blend \
        -P packages/client/scripts/blender/bind_and_export.py

Begge er et helt skelet (kranie, rygsøjle, ribben, bækken, arme og ben), hvor hver
knogle sidder stift på sin knogle i riggen. Skytten har hætte, maske, kort kappe,
læderkyrads, armskinner, benviklinger og kogger; lakajen har kun en lændeklud og
et reb. Tøjet har bløde vægte, som kåben på magikeren. Skelettet røres ikke.
"""

import math
import os
import sys

import bpy
from mathutils import Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


MODEL = arg("--model", "skeleton_rogue")
if MODEL not in ("skeleton_rogue", "skeleton_minion"):
    raise SystemExit(f"ukendt model: {MODEL}")
ROGUE = MODEL == "skeleton_rogue"
FASE = int(arg("--fase", "2"))
PREVIEW = arg("--preview")
SAVE = "--no-save" not in ARGV
PREFIX = "SR_" if ROGUE else "SN_"

# ---------------------------------------------------------------- materialer


def material(name, color, rough, metal=0.0, emit=None):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = (*color, 1.0)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if emit:
        b.inputs["Emission Color"].default_value = (*emit[0], 1.0)
        b.inputs["Emission Strength"].default_value = emit[1]
    m.use_backface_culling = False  # tynde flader (kappe, hætte, klud) ses fra begge sider
    return m


if FASE == 1:
    GREY = material("M_Blockout", (0.55, 0.55, 0.55), 0.8)
    MAT = {k: GREY for k in ("bone", "cloth", "leather", "glow", "dark")}
elif ROGUE:
    MAT = {
        "bone": material("M_Bone", (0.70, 0.64, 0.50), 0.7),
        "cloth": material("M_Shadow", (0.030, 0.036, 0.034), 0.95),
        "leather": material("M_Leather", (0.11, 0.065, 0.035), 0.75),
        "glow": material("M_Glow", (0.45, 1.0, 0.55), 0.5, 0.0, ((0.3, 1.0, 0.45), 2.5)),
    }
    MAT["dark"] = MAT["cloth"]
else:
    MAT = {
        "bone": material("M_Bone", (0.66, 0.60, 0.46), 0.75),
        "cloth": material("M_Rag", (0.20, 0.15, 0.10), 0.95),
        "glow": material("M_Glow", (1.0, 0.45, 0.15), 0.5, 0.0, ((1.0, 0.35, 0.08), 2.5)),
    }
    MAT["leather"] = MAT["cloth"]
    MAT["dark"] = material("M_Socket", (0.03, 0.025, 0.02), 0.9)

# ---------------------------------------------------------------- skelettet

ARM = bpy.data.objects["Armature"]
ARM.data.pose_position = "REST"
bpy.context.view_layer.update()


def bone(name):
    b = ARM.data.bones[name]
    return ARM.matrix_world @ b.head_local, ARM.matrix_world @ b.tail_local


def lerp(a, b, t):
    return a + (b - a) * t


def clamp(x, lo=0.0, hi=1.0):
    return max(lo, min(hi, x))


def smooth(t):
    t = clamp(t)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- geometri


class Part:
    """Et mesh under opbygning: punkter, flader, materiale og vægte pr. punkt."""

    def __init__(self):
        self.verts, self.faces, self.mats, self.weights = [], [], [], []
        self.matlist = []

    def mat_index(self, key):
        m = MAT[key]
        if m not in self.matlist:
            self.matlist.append(m)
        return self.matlist.index(m)

    def add_vert(self, co, w):
        self.verts.append(Vector(co))
        self.weights.append(w)
        return len(self.verts) - 1

    def add_face(self, idx, mat):
        self.faces.append(idx)
        self.mats.append(self.mat_index(mat))

    def loft(self, rings, mat, weight, cap_start=False, cap_end=False, closed=True, keep=None):
        """rings: lister af punkter med samme antal. weight(co) -> {knogle: vægt}."""
        ids = [[self.add_vert(p, weight(p)) for p in r] for r in rings]
        n = len(rings[0])
        last = n if closed else n - 1
        for a, b in zip(ids, ids[1:]):
            for i in range(last):
                j = (i + 1) % n
                q = [a[i], a[j], b[j], b[i]]
                if keep and not keep(sum((self.verts[x] for x in q), Vector()) / 4):
                    continue
                self.add_face(q, mat)
        if cap_start:
            self.add_face(list(reversed(ids[0])), mat)
        if cap_end:
            self.add_face(ids[-1], mat)
        return ids

    def ellipsoid(self, c, r, mat, weight, seg=12, rings=8, keep=None, shape=None):
        """Ellipsoide om c med radier r. keep(u) kan smide flader væk; shape(u, p) kan flytte punkter."""
        grid = []
        for k in range(rings + 1):
            th = math.pi * k / rings
            row = []
            for i in range(seg):
                ph = 2 * math.pi * i / seg
                u = Vector((math.sin(th) * math.cos(ph), math.sin(th) * math.sin(ph), math.cos(th)))
                p = Vector((c[0] + u.x * r[0], c[1] + u.y * r[1], c[2] + u.z * r[2]))
                if shape:
                    p = shape(u, p)
                row.append((u, p))
            grid.append(row)
        ids = {}

        def vid(k, i):
            key = (k, i % seg) if 0 < k < rings else (k, 0)
            if key not in ids:
                ids[key] = self.add_vert(grid[key[0]][key[1]][1], weight(grid[key[0]][key[1]][1]))
            return ids[key]

        for k in range(rings):
            for i in range(seg):
                u = (grid[k][i][0] + grid[k + 1][(i + 1) % seg][0]).normalized()
                if keep and not keep(u):
                    continue
                q = [vid(k, i), vid(k + 1, i), vid(k + 1, i + 1), vid(k, i + 1)]
                q = [x for n, x in enumerate(q) if x not in q[:n]]
                if len(q) >= 3:
                    self.add_face(q, mat)

    def build(self, name, smooth_shade=True):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for m in self.matlist:
            me.materials.append(m)
        for p, mi in zip(me.polygons, self.mats):
            p.material_index = mi
            p.use_smooth = smooth_shade
        me.validate()
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        # Vægte: alle dele bindes her, så bind_and_export.py lader dem være.
        ob.parent = ARM
        groups = {}
        for i, w in enumerate(self.weights):
            top = sorted(w.items(), key=lambda kv: -kv[1])[:4]
            tot = sum(v for _, v in top) or 1.0
            for bn, v in top:
                if v <= 0:
                    continue
                g = groups.get(bn) or ob.vertex_groups.new(name=bn)
                groups[bn] = g
                g.add([i], v / tot, "REPLACE")
        mod = ob.modifiers.new("Armature", "ARMATURE")
        mod.object = ARM
        return ob


def rigid(b):
    return lambda p: {b: 1.0}


def ring(c, axis, rx, ry, n, phase=0.0, ref=Vector((0, 1, 0))):
    """Ellipse vinkelret på axis."""
    axis = axis.normalized()
    u = axis.cross(ref)
    if u.length < 1e-6:
        u = axis.cross(Vector((1, 0, 0)))
    u.normalize()
    v = axis.cross(u).normalized()
    return [c + u * (math.cos(2 * math.pi * i / n + phase) * rx) + v * (math.sin(2 * math.pi * i / n + phase) * ry)
            for i in range(n)]


def hring(z, rx, ry, n, cy=0.0):
    """Vandret ellipse i højden z (Blender: front mod -Y)."""
    return [Vector((math.cos(2 * math.pi * i / n) * rx, cy + math.sin(2 * math.pi * i / n) * ry, z)) for i in range(n)]


def oring(z, rx, ry, n, cy=0.0, half=0.0, front_drop=0.0):
    """Vandret ellipse, åben foran ved x = ±half. Giver n + 1 punkter."""
    g = math.asin(clamp(half / rx, 0.0, 0.95))
    pts = []
    for i in range(n + 1):
        a = -math.pi / 2 + g + (2 * math.pi - 2 * g) * i / n
        x, y = math.cos(a) * rx, math.sin(a) * ry
        pts.append(Vector((x, cy + y, z - front_drop * max(0.0, -math.sin(a)))))
    return pts


def capsule(part, a, b, r0, r1, mat, weight, n=6):
    """Afsmalnet knogle mellem a og b, med en lille fortykkelse i hver ende."""
    d = b - a
    rings = [
        ring(a - d.normalized() * r0 * 0.6, d, r0 * 0.4, r0 * 0.4, n),
        ring(a, d, r0 * 1.25, r0 * 1.15, n),
        ring(lerp(a, b, 0.25), d, r0, r0, n),
        ring(lerp(a, b, 0.75), d, r1, r1, n),
        ring(b, d, r1 * 1.3, r1 * 1.2, n),
        ring(b + d.normalized() * r1 * 0.6, d, r1 * 0.4, r1 * 0.4, n),
    ]
    part.loft(rings, mat, weight, cap_start=True, cap_end=True)


def tube(part, pts, r, mat, weight, n=5, caps=True):
    """Rør langs en kurve (ribben, reb). r kan være et tal eller en liste pr. punkt."""
    rs = r if isinstance(r, (list, tuple)) else [r] * len(pts)
    rings = []
    for i, c in enumerate(pts):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        rings.append(ring(c, d, rs[i], rs[i], n, ref=Vector((0, 0, 1)) if abs(d.normalized().z) < 0.9 else Vector((0, 1, 0))))
    part.loft(rings, mat, weight, cap_start=caps, cap_end=caps)


# ---------------------------------------------------------------- vægte til tøjet

SPINE = [("pelvis", 0.95), ("spine_01", 1.10), ("spine_02", 1.24), ("spine_03", 1.40)]


def torso_weight(p):
    """Bløde vægte for tøj på kroppen: ryggen opad, bækken og lår nedad."""
    z = p.z
    w = {}
    if z >= 0.95:
        for (b0, z0), (b1, z1) in zip(SPINE, SPINE[1:]):
            if z0 <= z < z1:
                t = smooth((z - z0) / (z1 - z0))
                w[b0], w[b1] = 1 - t, t
                break
        else:
            w["spine_03"] = 1.0
        return w
    t = smooth((0.95 - z) / 0.45)
    leg = 0.6 * t
    side = clamp(p.x / 0.12, -1.0, 1.0)
    left, right = (1 + side) / 2, (1 - side) / 2
    w["pelvis"] = 1 - leg
    if left > 0:
        w["thigh_l"] = leg * left
    if right > 0:
        w["thigh_r"] = leg * right
    return w


def mantle_weight(p):
    """Kappen sidder på brystet, men løftes delvist med overarmene."""
    s = smooth((abs(p.x) - 0.10) / 0.18) * 0.65
    if s <= 0:
        return {"spine_03": 1.0}
    return {"spine_03": 1 - s, "upperarm_" + ("l" if p.x > 0 else "r"): s}


# ---------------------------------------------------------------- knoglerne


def build_skull():
    p = Part()
    h = rigid("Head")
    p.ellipsoid(Vector((0, 0.010, 1.724)), (0.071, 0.090, 0.084), "bone", h, seg=18, rings=12,
                shape=lambda u, pt: pt + Vector((-0.008 * u.x * max(0.0, -u.y), 0.010 * max(0.0, -u.y) * max(0.0, -u.z), 0)))
    p.ellipsoid(Vector((0, -0.058, 1.666)), (0.040, 0.030, 0.024), "bone", h, seg=12, rings=6)
    for sx in (-1, 1):
        p.ellipsoid(Vector((0.046 * sx, -0.046, 1.680)), (0.018, 0.026, 0.012), "bone", h, seg=8, rings=5)
        # Øjenhule (mørk, sænket ind) med en lille, lysende pupil.
        p.ellipsoid(Vector((0.027 * sx, -0.071, 1.704)), (0.019, 0.012, 0.016), "dark", h, seg=10, rings=6)
        if FASE >= 2:
            p.ellipsoid(Vector((0.026 * sx, -0.082, 1.703)), (0.0075, 0.004, 0.0075), "glow", h, seg=8, rings=5)
    p.ellipsoid(Vector((0, -0.081, 1.680)), (0.009, 0.006, 0.012), "dark", h, seg=6, rings=4)
    # Underkæbe: en smal hestesko, der går op mod ørerne.
    p.ellipsoid(Vector((0, -0.050, 1.636)), (0.040, 0.032, 0.013), "bone", h, seg=12, rings=6)
    for sx in (-1, 1):
        capsule(p, Vector((0.034 * sx, -0.040, 1.634)), Vector((0.050 * sx, -0.010, 1.668)), 0.008, 0.007, "bone", h)
    if FASE >= 2:
        for i in range(-3, 4):
            x = i * 0.0085
            y = -0.078 + abs(i) * 0.0035
            p.ellipsoid(Vector((x, y, 1.648)), (0.0038, 0.0035, 0.0065), "bone", h, seg=5, rings=3)
            p.ellipsoid(Vector((x, y + 0.001, 1.6555)), (0.0038, 0.0035, 0.006), "bone", h, seg=5, rings=3)
    return p.build(PREFIX + "Skull")


def spine_bone_at(z):
    for (b0, z0), (_b1, z1) in zip(SPINE, SPINE[1:]):
        if z0 <= z < z1:
            return b0
    return "spine_03" if z >= 1.40 else "pelvis"


def build_spine():
    """Halshvirvler, rygsøjle, ribben, brystben, kraveben og bækken."""
    p = Part()
    # Halshvirvler.
    a, b = bone("neck_01")
    for k in range(3):
        c = lerp(a, b, 0.15 + 0.35 * k)
        p.ellipsoid(c + Vector((0, 0.01, 0)), (0.019, 0.019, 0.012), "bone", rigid("neck_01"), seg=8, rings=4)
    # Rygsøjlen: hvirvler langs ryggen fra korsbenet til brystet, med torntappe bagud.
    z = 1.00
    while z < 1.50:
        bn = spine_bone_at(z)
        y = 0.055 - 0.02 * smooth((z - 1.25) / 0.25)
        c = Vector((0, y, z))
        r = 0.020 if z < 1.2 else 0.017
        p.ellipsoid(c, (r, r * 0.9, 0.012), "bone", rigid(bn), seg=8, rings=4)
        if FASE >= 2:
            capsule(p, c + Vector((0, 0.012, 0)), c + Vector((0, 0.035, -0.012)), 0.006, 0.004, "bone", rigid(bn), n=4)
        z += 0.034
    # Ribben: buer fra rygsøjlen rundt til brystbenet, faldende fremad.
    ribs = [(1.47, 0.090, 0.072), (1.43, 0.112, 0.085), (1.39, 0.126, 0.094), (1.35, 0.133, 0.099),
            (1.31, 0.133, 0.099), (1.27, 0.126, 0.094), (1.235, 0.115, 0.088)]
    if FASE == 1:
        ribs = ribs[::2]
    cy = -0.005
    for k, (z0, rx, ry) in enumerate(ribs):
        w = rigid("spine_03" if z0 >= 1.33 else "spine_02")
        end = -55 if k < 5 else -20  # de nederste (falske) ribben når ikke helt frem
        for sx in (-1, 1):
            pts = []
            for i in range(9):
                a = math.radians(80 + (end - 80) * i / 8)
                pts.append(Vector((sx * math.cos(a) * rx, cy + math.sin(a) * ry, z0 - 0.07 * (1 - math.sin(a)) / 2)))
            tube(p, pts, 0.0055, "bone", w, n=5)
    # Brystben.
    capsule(p, Vector((0, -0.088, 1.44)), Vector((0, -0.095, 1.30)), 0.011, 0.008, "bone", rigid("spine_03"))
    # Kraveben.
    for side in ("l", "r"):
        h, t = bone("clavicle_" + side)
        capsule(p, h + Vector((0, -0.04, -0.02)), t + Vector((0, -0.02, 0)), 0.008, 0.009, "bone", rigid("clavicle_" + side))
        if FASE >= 2:
            # Skulderblad på ryggen.
            sx = 1 if side == "l" else -1
            p.ellipsoid(Vector((0.10 * sx, 0.095, 1.42)), (0.045, 0.010, 0.055), "bone", rigid("clavicle_" + side),
                        seg=8, rings=5, shape=lambda u, pt: pt + Vector((0, 0, 0.02 * u.x * sx)))
    # Bækken: to hoftekamme, korsben og en ring fortil.
    pw = rigid("pelvis")
    for sx in (-1, 1):
        p.ellipsoid(Vector((0.095 * sx, 0.025, 1.015)), (0.055, 0.022, 0.050), "bone", pw, seg=10, rings=6,
                    shape=lambda u, pt: pt + Vector((0.02 * sx * u.z, -0.025 * abs(u.x), 0)))
        tube(p, [Vector((0.10 * sx, 0.03, 0.975)), Vector((0.08 * sx, -0.02, 0.935)), Vector((0.025 * sx, -0.05, 0.925))],
             0.012, "bone", pw, n=6)
    p.ellipsoid(Vector((0, 0.065, 0.985)), (0.035, 0.016, 0.050), "bone", pw, seg=8, rings=5)
    return p.build(PREFIX + "Spine")


def build_limbs():
    """Arme og ben: overarm, underarmens to knogler, lårben, skinneben og lægben."""
    p = Part()
    for side in ("l", "r"):
        a, b = bone("upperarm_" + side)
        capsule(p, a, b, 0.016, 0.013, "bone", rigid("upperarm_" + side))
        a, b = bone("lowerarm_" + side)
        for off, r in ((-0.011, 0.010), (0.011, 0.008)):
            o = Vector((0, off, 0))
            capsule(p, a + o * 0.6, b + o, r, r * 0.85, "bone", rigid("lowerarm_" + side))
        a, b = bone("thigh_" + side)
        sx = 1 if side == "l" else -1
        capsule(p, a + Vector((-0.02 * sx, 0, 0)), b, 0.022, 0.019, "bone", rigid("thigh_" + side), n=7)
        if FASE >= 2:
            p.ellipsoid(a + Vector((0.025 * sx, 0, -0.03)), (0.018, 0.018, 0.022), "bone", rigid("thigh_" + side),
                        seg=8, rings=5)
            p.ellipsoid(b + Vector((0, -0.03, 0.01)), (0.020, 0.010, 0.022), "bone", rigid("calf_" + side), seg=8,
                        rings=5)  # knæskal
        a, b = bone("calf_" + side)
        capsule(p, a, b, 0.019, 0.014, "bone", rigid("calf_" + side), n=7)
        capsule(p, a + Vector((0.022 * sx, 0.015, -0.02)), b + Vector((0.018 * sx, 0.01, 0.02)), 0.008, 0.007, "bone",
                rigid("calf_" + side), n=5)
    return p.build(PREFIX + "Limbs")


def build_hands():
    p = Part()
    for side in ("l", "r"):
        h, _ = bone("hand_" + side)
        if FASE == 1:
            tip, _ = bone("middle_03_" + side)
            d = tip - h
            p.loft([ring(lerp(h, tip, t), d, 0.035, 0.012, 8) for t in (0.0, 0.5, 1.0)], "bone",
                   rigid("hand_" + side), True, True)
            continue
        for f in ("thumb", "index", "middle", "ring", "pinky"):
            base, _ = bone(f"{f}_01_{side}")
            capsule(p, h + (base - h) * 0.12, base, 0.007, 0.006, "bone", rigid("hand_" + side), n=5)
            for k in (1, 2, 3):
                a, b = bone(f"{f}_0{k}_{side}")
                r = 0.0062 - k * 0.0008
                capsule(p, a, b, r, r * 0.85, "bone", rigid(f"{f}_0{k}_{side}"), n=5)
    return p.build(PREFIX + "Hands")


def build_feet():
    p = Part()
    for side in ("l", "r"):
        fh, ft = bone("foot_" + side)
        bh, bt = bone("ball_" + side)
        if FASE == 1:
            d = bt - fh
            p.loft([ring(lerp(fh, bt, t), d, 0.04, 0.025, 8) for t in (0.0, 0.5, 1.0)], "bone",
                   rigid("foot_" + side), True, True)
            continue
        p.ellipsoid(fh + Vector((0, 0.02, -0.04)), (0.024, 0.035, 0.024), "bone", rigid("foot_" + side), seg=8, rings=5)
        for i in range(5):
            x = (i - 2) * 0.016
            a = fh + Vector((x * 0.4, -0.01, -0.03))
            b = Vector((bh.x + x, bh.y, bh.z + 0.006))
            capsule(p, a, b, 0.006, 0.005, "bone", rigid("foot_" + side), n=5)
            t = Vector((bh.x + x * 1.05, bt.y + 0.012 + abs(i - 2) * 0.012, bt.z))
            capsule(p, b, t, 0.0048, 0.0042, "bone", rigid("ball_" + side), n=5)
    return p.build(PREFIX + "Feet")


# ---------------------------------------------------------------- skyttens tøj


def build_hood():
    p = Part()
    c = Vector((0.0, 0.026, 1.712))
    r = (0.112, 0.128, 0.138)

    def keep(u):
        if u.z < -0.80:
            return False
        # Ansigtsåbningen: en spids bue; masken dækker resten forneden.
        if u.y < -0.3 and u.z < 0.55 - 0.55 * abs(u.x) and abs(u.x) < 0.7:
            return False
        return True

    def shape(u, pt):
        if u.z > 0.3 and u.y > 0.0:  # spids bagud
            k = (u.z - 0.3) * u.y
            pt = pt + Vector((0, 0.10 * k, 0.05 * k))
        if u.z < 0.0:  # falder ned på kappen
            k = -u.z
            pt = pt + Vector((u.x * 0.06 * k, 0.02 * k * max(0.0, u.y), -0.08 * k))
        return pt

    p.ellipsoid(c, r, "cloth", rigid("Head"), seg=20, rings=12, keep=keep, shape=shape)
    return p.build(PREFIX + "Hood@Head")


def build_mask():
    """Et stofstykke over kæben og næsen, bundet om nakken."""
    p = Part()
    c = Vector((0, -0.010, 1.655))

    def keep(u):
        return -0.75 < u.z < 0.62 and u.y < 0.55

    def shape(u, pt):
        # Hænger lidt løst foran og falder ned under hagen.
        return pt + Vector((0, -0.006 * max(0.0, -u.y), -0.025 * max(0.0, -u.z) * max(0.0, -u.y)))

    p.ellipsoid(c, (0.072, 0.088, 0.052), "cloth", rigid("Head"), seg=18, rings=8, keep=keep, shape=shape)
    return p.build(PREFIX + "Mask@Head")


def build_cape():
    p = Part()
    n = 28
    prof = [
        (1.575, 0.080, 0.078, 0.0),
        (1.54, 0.135, 0.112, 0.02),
        (1.49, 0.215, 0.140, 0.035),
        (1.42, 0.255, 0.160, 0.05),
        (1.30, 0.265, 0.175, 0.06),
    ]
    if FASE >= 2:
        prof.append((1.18, 0.262, 0.182, 0.06))

    def half(z):  # åben foran nedadtil
        return 0.0 if FASE < 2 else 0.012 + (1.575 - z) * 0.35

    rings = [oring(z, rx, ry, n, cy=0.03, half=half(z), front_drop=fd) for z, rx, ry, fd in prof]
    if FASE >= 2:
        # Laset underkant: tunger af forskellig længde.
        for i, v in enumerate(rings[-1]):
            v.z -= (0.05, 0.0, 0.08, 0.02, 0.0, 0.06, 0.01)[i % 7]
    p.loft(rings, "cloth", mantle_weight, closed=False)
    return p.build(PREFIX + "Cape")


def build_jerkin():
    """Læderkyrads over ribbenene med V-hals, åben forneden over lårene."""
    p = Part()
    n = 26
    prof = [
        (1.50, 0.110, 0.095), (1.46, 0.158, 0.118), (1.38, 0.162, 0.124), (1.29, 0.155, 0.120),
        (1.20, 0.126, 0.108), (1.10, 0.120, 0.102), (1.00, 0.140, 0.108), (0.92, 0.160, 0.118), (0.85, 0.168, 0.123),
    ]

    def v_half(z):
        return 0.0 if FASE < 2 or z <= 1.36 else 0.010 + (z - 1.36) * 0.55

    rings = [oring(z, rx, ry, n, cy=0.0, half=v_half(z)) for z, rx, ry in prof]
    if FASE >= 2:
        # Slids i siderne forneden, så skødet kan følge lårene.
        def keep(c):
            return not (c.z < 0.90 and abs(c.y) < 0.03 and abs(c.x) > 0.10)
    else:
        keep = None
    p.loft(rings, "leather", torso_weight, closed=False, keep=keep)
    # Bælte.
    belt = [[Vector((v.x * k, v.y * k, z)) for v in hring(z, 0.142, 0.110, n)] for z, k in ((0.995, 1.06), (0.955, 1.07))]
    p.loft(belt, "leather", torso_weight)
    if FASE >= 2:
        p.ellipsoid(Vector((0, -0.122, 0.975)), (0.022, 0.008, 0.020), "bone", torso_weight, seg=8, rings=5)  # knoglespænde
        # Taske på højre hofte.
        p.ellipsoid(Vector((-0.13, -0.06, 0.93)), (0.035, 0.025, 0.045), "leather", torso_weight, seg=8, rings=6)
    return p.build(PREFIX + "Jerkin")


def build_wraps():
    """Armskinner af læder og viklinger om skinnebenene."""
    p = Part()
    for side in ("l", "r"):
        a, b = bone("lowerarm_" + side)
        d = b - a
        rings = [ring(lerp(a, b, t), d, r, r * 0.85, 10) for t, r in ((0.35, 0.026), (0.6, 0.028), (0.92, 0.024))]
        p.loft(rings, "leather", rigid("lowerarm_" + side), True, True)
        a, b = bone("calf_" + side)
        d = b - a
        rings = [ring(lerp(a, b, t), d, r, r * 0.9, 10) for t, r in ((0.35, 0.034), (0.6, 0.031), (0.88, 0.028))]
        p.loft(rings, "cloth" if FASE >= 2 else "leather", rigid("calf_" + side), True, True)
    return p.build(PREFIX + "Wraps")


def build_quiver():
    p = Part()
    w = rigid("spine_03")
    a, b = Vector((0.085, 0.155, 1.10)), Vector((-0.07, 0.165, 1.46))
    d = b - a
    p.loft([ring(lerp(a, b, t), d, 0.038, 0.030, 10) for t in (0.0, 0.5, 1.0)], "leather", w, True, False)
    if FASE >= 2:
        # Bolte med fjer, der stikker op af koggeret.
        for i, (ox, oy) in enumerate(((0.012, 0.0), (-0.012, 0.008), (0.0, -0.012), (-0.004, 0.014))):
            s = b + Vector((ox, oy, 0)) - d.normalized() * 0.02
            e = s + d.normalized() * (0.07 + 0.012 * i)
            capsule(p, s, e, 0.004, 0.004, "bone", w, n=4)
            p.loft([ring(lerp(s, e, t), d, 0.010 * (1 - t * 0.5), 0.002, 4) for t in (0.6, 1.0)], "cloth", w, True, True)
        # Rem over brystet.
        strap = [Vector((-0.07, 0.13, 1.47)), Vector((-0.12, 0.02, 1.50)), Vector((-0.06, -0.125, 1.38)),
                 Vector((0.06, -0.13, 1.20)), Vector((0.12, -0.04, 1.08)), Vector((0.09, 0.12, 1.08))]
        tube(p, strap, 0.009, "leather", torso_weight, n=4, caps=False)
    return p.build(PREFIX + "Quiver")


# ---------------------------------------------------------------- lakajens klude


def build_loincloth():
    p = Part()
    n = 24
    # Reb om hoften.
    tube(p, hring(0.985, 0.128, 0.098, n) + [hring(0.985, 0.128, 0.098, n)[0]], 0.009, "cloth", rigid("pelvis"), n=5, caps=False)
    # Lændeklud: en flap foran og en bagpå, laset forneden.
    for sy in (-1, 1):
        rows = []
        for t in (0.0, 0.3, 0.65, 1.0):
            z = 0.98 - 0.36 * t
            wdt = 0.085 + 0.02 * t
            y = sy * (0.105 + 0.03 * t)
            row = [Vector((x, y, z)) for x in (-wdt, -wdt / 3, wdt / 3, wdt)]
            if FASE >= 2 and t == 1.0:
                for k, v in enumerate(row):
                    v.z += (0.0, 0.07, 0.02, 0.09)[k if sy < 0 else 3 - k]
            rows.append(row)
        p.loft(rows, "cloth", torso_weight, closed=False)
    if FASE >= 2:
        # En las over venstre skulder, bundet til rebet.
        rag = [[Vector((0.09 + dx, -0.10 + 0.20 * t * 0, 1.50 - 0.5 * t)) for dx in (-0.03, 0.03)] for t in (0.0, 0.4, 0.8, 1.0)]
        for row, t in zip(rag, (0.0, 0.4, 0.8, 1.0)):
            for v in row:
                v.x -= 0.10 * t
                v.y = -0.105 - 0.01 * math.sin(t * math.pi)
        p.loft(rag, "cloth", torso_weight, closed=False)
    return p.build(PREFIX + "Loincloth")


# ---------------------------------------------------------------- byg


def main():
    for o in [o for o in bpy.data.objects if o.name.startswith(PREFIX)]:
        bpy.data.objects.remove(o, do_unlink=True)
    for name in ("SuperHero_Male", "Eyes", "Eyebrows"):
        o = bpy.data.objects.get(name)
        if o:
            o.hide_set(True)
            o.hide_render = True

    parts = [build_skull(), build_spine(), build_limbs(), build_hands(), build_feet()]
    if ROGUE:
        parts += [build_hood(), build_mask(), build_cape(), build_jerkin(), build_wraps(), build_quiver()]
    else:
        parts += [build_loincloth()]

    tris = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in parts)
    print(f"[{MODEL}] {len(parts)} dele, ca. {tris} trekanter, materialer: "
          f"{sorted({m.name for o in parts for m in o.data.materials})}", flush=True)

    ARM.data.pose_position = "POSE"
    if PREVIEW:
        bpy.ops.object.select_all(action="DESELECT")
        for o in parts:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=PREVIEW, export_format="GLB", use_selection=True,
                                  export_skins=False, export_animations=False)
        print(f"[{MODEL}] forhåndsvisning: {PREVIEW}", flush=True)
    if SAVE:
        out = os.path.join(os.path.dirname(bpy.data.filepath), MODEL + ".blend")
        bpy.ops.wm.save_as_mainfile(filepath=out)
        print(f"[{MODEL}] gemt: {out}", flush=True)


main()

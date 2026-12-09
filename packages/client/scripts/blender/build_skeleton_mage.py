"""Bygger skeletmagikeren (skeleton_mage) over grundfilens A-positur.

Kør fra repoets rod:
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_skeleton_mage.py

Valgfrit efter "--":
    --fase 1      kun den grove form (grå), til et første skærmbillede
    --preview F   eksportér også en ubundet forhåndsvisning til F (.glb)
    --no-save     gem ikke art/monsters/skeleton_mage.blend

Scriptet gemmer art/monsters/skeleton_mage.blend. Bind, eksportér og test derefter med
    blender -b packages/client/art/monsters/skeleton_mage.blend \
        -P packages/client/scripts/blender/bind_and_export.py

Delene laves af matematiske former (ingen teksturer). Alle dele får deres vægte her,
så bind_and_export.py lader dem være; kåben, kappen og ærmerne har håndlavede, bløde vægte,
der holder skørtet samlet mellem benene. Bruger du "--rebind", får de i stedet
Blenders automatiske vægte. Skelettet røres ikke.
"""

import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


FASE = int(arg("--fase", "2"))
PREVIEW = arg("--preview")
SAVE = "--no-save" not in ARGV
PREFIX = "SM_"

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
    m.use_backface_culling = False  # tynde flader (kåbe, hætte) ses fra begge sider
    return m


if FASE == 1:
    GREY = material("M_Blockout", (0.55, 0.55, 0.55), 0.8)
    MAT = {k: GREY for k in ("bone", "robe", "trim", "glow")}
else:
    MAT = {
        "bone": material("M_Bone", (0.74, 0.67, 0.52), 0.7),
        "robe": material("M_Robe", (0.045, 0.02, 0.075), 0.92),
        "trim": material("M_Trim", (0.62, 0.45, 0.16), 0.4, 0.85),
        "glow": material("M_Glow", (0.30, 0.85, 1.0), 0.5, 0.0, ((0.15, 0.75, 1.0), 2.5)),
    }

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
        """rings: lister af punkter med samme antal. weight(co) -> {knogle: vægt}.
        keep(midtpunkt) kan smide flader væk (fx en halsåbning)."""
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
        """Ellipsoide om c med radier r. keep(u) kan smide flader væk (u er enhedsretningen
        fra centrum til fladens midte); shape(u, p) kan flytte punkter."""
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
                u, p = grid[key[0]][key[1]]
                ids[key] = self.add_vert(p, weight(p))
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
            tot = sum(w.values()) or 1.0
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
    """Ellipse vinkelret på axis. rx ligger i planen med axis og 'ref'-aksens vinkelrette."""
    axis = axis.normalized()
    u = axis.cross(ref)
    if u.length < 1e-6:
        u = axis.cross(Vector((1, 0, 0)))
    u.normalize()
    v = axis.cross(u).normalized()
    return [c + u * (math.cos(2 * math.pi * i / n + phase) * rx) + v * (math.sin(2 * math.pi * i / n + phase) * ry)
            for i in range(n)]


def hring(z, rx, ry, n, cy=0.0, front_drop=0.0):
    """Vandret ellipse i højden z (Blender: front mod -Y)."""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        x, y = math.cos(a) * rx, math.sin(a) * ry
        dz = front_drop * max(0.0, -math.sin(a))
        pts.append(Vector((x, cy + y, z - dz)))
    return pts


def oring(z, rx, ry, n, cy=0.0, half=0.0, front_drop=0.0):
    """Vandret ellipse, der er åben foran: starter og slutter ved x = ±half på forsiden.
    Med half = 0 mødes enderne (sømmen ses ikke). Giver n + 1 punkter."""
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


# ---------------------------------------------------------------- vægte til tøjet

SPINE = [("pelvis", 0.95), ("spine_01", 1.10), ("spine_02", 1.24), ("spine_03", 1.40)]


def torso_weight(p):
    """Bløde vægte for kåben: ryggen opad, bækken og lår nedad. Skørtet følger
    lårene kun delvist og deles jævnt i midten, så det ikke rives over."""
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
    t = smooth((0.95 - z) / 0.75)  # 0 ved hoften, 1 nær knæet og under
    leg = 0.55 * t
    side = clamp(p.x / 0.16, -1.0, 1.0)
    left, right = (1 + side) / 2, (1 - side) / 2
    w["pelvis"] = 1 - leg
    if left > 0:
        w["thigh_l"] = leg * left
    if right > 0:
        w["thigh_r"] = leg * right
    return w


def mantle_weight(p):
    """Skulderkappen sidder på brystet, men løftes delvist med overarmene, så den
    ikke stritter, når armene hænger, og ikke gennembores, når de løftes."""
    s = smooth((abs(p.x) - 0.10) / 0.18) * 0.65
    if s <= 0:
        return {"spine_03": 1.0}
    return {"spine_03": 1 - s, "upperarm_" + ("l" if p.x > 0 else "r"): s}


def arm_weight(side):
    up_h, up_t = bone("upperarm_" + side)
    lo_h, lo_t = bone("lowerarm_" + side)

    def w(p):
        # Projektion på armen: 0 ved skulderen, 1 ved albuen, 2 ved håndleddet.
        a = (p - up_h).dot((up_t - up_h).normalized()) / (up_t - up_h).length
        if a < 1.0:
            s = smooth(a / 0.35)  # skulderdelen glider over i kroppen
            return {"spine_03": 1 - s, "upperarm_" + side: s} if s < 1 else {"upperarm_" + side: 1.0}
        b = (p - lo_h).dot((lo_t - lo_h).normalized()) / (lo_t - lo_h).length
        t = smooth((b + 0.15) / 0.3)
        return {"upperarm_" + side: 1 - t, "lowerarm_" + side: t}

    return w


# ---------------------------------------------------------------- delene

def build_robe():
    p = Part()
    n = 28
    prof = [  # (z, rx, ry, faldet foran)
        (1.56, 0.075, 0.07, 0.0),
        (1.53, 0.12, 0.10, 0.0),
        (1.46, 0.185, 0.125, 0.0),
        (1.36, 0.185, 0.13, 0.0),
        (1.24, 0.170, 0.125, 0.0),
        (1.12, 0.160, 0.120, 0.0),
        (1.02, 0.175, 0.130, 0.0),
        (0.90, 0.200, 0.150, 0.0),
        (0.70, 0.235, 0.180, 0.0),
        (0.48, 0.265, 0.205, 0.0),
        (0.28, 0.290, 0.225, 0.0),
        (0.13, 0.310, 0.240, 0.02),
    ]
    def v_half(z):  # V-halsen: halv bredde i højden z (0 = lukket)
        return 0.0 if FASE < 2 or z <= 1.40 else 0.012 + (z - 1.40) * 0.62

    rings = [oring(z, rx, ry, n, cy=0.025, half=v_half(z), front_drop=fd) for z, rx, ry, fd in prof]
    if FASE >= 2:
        # Folder: en bølge i skørtet, kraftigst nederst.
        for r, (z, *_rest) in zip(rings, prof):
            amp = 0.018 * smooth((0.95 - z) / 0.8)
            for v in r:
                a = math.atan2(v.y - 0.025, v.x)
                k = 1 + amp / 0.25 * math.sin(a * 7)
                v.x *= k
                v.y = 0.025 + (v.y - 0.025) * k
    p.loft(rings, "robe", torso_weight, closed=False)
    return p.build(PREFIX + "Robe")


def build_sleeves():
    p = Part()
    n = 14
    for side, sx in (("l", 1), ("r", -1)):
        up_h, up_t = bone("upperarm_" + side)
        lo_h, lo_t = bone("lowerarm_" + side)
        prof = [  # (punkt, radius)
            (lerp(up_h, up_t, -0.15) + Vector((-0.02 * sx, 0, 0.0)), 0.075),
            (lerp(up_h, up_t, 0.2), 0.072),
            (lerp(up_h, up_t, 0.7), 0.068),
            (lerp(lo_h, lo_t, 0.0), 0.070),
            (lerp(lo_h, lo_t, 0.4), 0.085),
            (lerp(lo_h, lo_t, 0.72), 0.115),
            (lerp(lo_h, lo_t, 0.80), 0.125),
        ]
        rings = []
        for i, (c, r) in enumerate(prof):
            nxt = prof[min(i + 1, len(prof) - 1)][0]
            prv = prof[max(i - 1, 0)][0]
            axis = (nxt - prv).normalized()
            rr = ring(c, axis, r, r * 0.92, n)
            if FASE >= 2 and i == len(prof) - 1:
                # Skrå, hængende ærmeåbning: undersiden hænger længere ned.
                rr = [v + axis * (0.05 * max(0.0, -(v - c).normalized().z)) for v in rr]
            rings.append(rr)
        p.loft(rings, "robe", arm_weight(side))
    return p.build(PREFIX + "Sleeves")


def build_mantle():
    p = Part()
    n = 28
    prof = [
        (1.585, 0.085, 0.080, 0.0),
        (1.55, 0.145, 0.118, 0.02),
        (1.50, 0.225, 0.150, 0.04),
        (1.43, 0.275, 0.175, 0.06),
        (1.35, 0.290, 0.185, 0.07),
    ]
    def half(z):  # kappen er åben foran og samlet ved halsen
        return 0.0 if FASE < 2 else 0.015 + (1.585 - z) * 0.45

    rings = [oring(z, rx, ry, n, cy=0.03, half=half(z), front_drop=fd) for z, rx, ry, fd in prof]
    p.loft(rings, "robe", mantle_weight, closed=False)
    if FASE >= 2:
        # Guldkant langs kappens underkant.
        last = rings[-1]
        lower = [Vector((v.x * 1.01, 0.03 + (v.y - 0.03) * 1.01, v.z - 0.025)) for v in last]
        outer = [Vector((v.x * 1.035, 0.03 + (v.y - 0.03) * 1.035, v.z)) for v in last]
        p.loft([outer, lower], "trim", mantle_weight, closed=False)
    return p.build(PREFIX + "Mantle")


def build_hood():
    p = Part()
    c = Vector((0.0, 0.028, 1.712))
    r = (0.128, 0.142, 0.150)

    def keep(u):
        if u.z < -0.82:  # åben forneden (halsen)
            return False
        # Ansigtsåbningen: en spids bue, bredest ved kinderne.
        if u.y < -0.25 and u.z < 0.62 - 0.6 * abs(u.x) and abs(u.x) < 0.72:
            return False
        return True

    def shape(u, pt):
        # Spids bagud og opad.
        if u.z > 0.3 and u.y > 0.0:
            k = (u.z - 0.3) * u.y
            pt = pt + Vector((0, 0.09 * k, 0.06 * k))
        # Nederste del falder ned og ud, så hætten hviler på kappen.
        if u.z < 0.0:
            k = -u.z
            pt = pt + Vector((u.x * 0.07 * k, 0.03 * k * max(0.0, u.y) - 0.01 * k, -0.10 * k))
        return pt

    p.ellipsoid(c, r, "robe", rigid("Head"), seg=20, rings=12, keep=keep, shape=shape)
    return p.build(PREFIX + "Hood@Head")


def build_skull():
    p = Part()
    # Hjerneskal: lidt fladere foran og smallere ved tindingerne.
    p.ellipsoid(Vector((0, 0.010, 1.724)), (0.071, 0.090, 0.084), "bone", rigid("Head"), seg=18, rings=12,
                shape=lambda u, pt: pt + Vector((-0.008 * u.x * max(0.0, -u.y), 0.010 * max(0.0, -u.y) * max(0.0, -u.z), 0)))
    if FASE >= 2:
        # Overkæbe og kindben, trukket ind under øjnene.
        p.ellipsoid(Vector((0, -0.058, 1.666)), (0.040, 0.030, 0.024), "bone", rigid("Head"), seg=12, rings=6)
        for sx in (-1, 1):
            p.ellipsoid(Vector((0.046 * sx, -0.046, 1.680)), (0.018, 0.026, 0.012), "bone", rigid("Head"), seg=8, rings=5)
            # Øjenhule (mørk, sænket ind) med en lille, lysende pupil.
            p.ellipsoid(Vector((0.027 * sx, -0.071, 1.704)), (0.019, 0.012, 0.016), "robe", rigid("Head"), seg=10, rings=6)
            p.ellipsoid(Vector((0.026 * sx, -0.082, 1.703)), (0.0075, 0.004, 0.0075), "glow", rigid("Head"), seg=8, rings=5)
        # Næsehule.
        p.ellipsoid(Vector((0, -0.081, 1.680)), (0.009, 0.006, 0.012), "robe", rigid("Head"), seg=6, rings=4)
    return p.build(PREFIX + "Skull@Head")


def build_jaw():
    p = Part()
    # Underkæbe: en smal hestesko, der går op mod ørerne.
    p.ellipsoid(Vector((0, -0.050, 1.636)), (0.040, 0.032, 0.013), "bone", rigid("Head"), seg=12, rings=6)
    for sx in (-1, 1):
        capsule(p, Vector((0.034 * sx, -0.040, 1.634)), Vector((0.050 * sx, -0.010, 1.668)), 0.008, 0.007, "bone",
                rigid("Head"), n=6)
    if FASE >= 2:
        # Tandrække.
        for i in range(-3, 4):
            x = i * 0.0085
            y = -0.078 + abs(i) * 0.0035
            p.ellipsoid(Vector((x, y, 1.648)), (0.0038, 0.0035, 0.0065), "bone", rigid("Head"), seg=5, rings=3)
            p.ellipsoid(Vector((x, y + 0.001, 1.6555)), (0.0038, 0.0035, 0.006), "bone", rigid("Head"), seg=5, rings=3)
    return p.build(PREFIX + "Jaw@Head")


def build_neck():
    p = Part()
    a, b = bone("neck_01")
    for k in range(3):
        c = lerp(a, b, 0.15 + 0.35 * k)
        p.ellipsoid(c, (0.020, 0.020, 0.012), "bone", rigid("neck_01"), seg=8, rings=4)
    return p.build(PREFIX + "Neck@neck_01")


def build_ribs():
    """Ribben, der ses i kåbens halsåbning."""
    p = Part()
    w = rigid("spine_03")
    for k in range(4):
        z = 1.50 - k * 0.035
        rx, ry = 0.085 - k * 0.004, 0.075
        pts = [Vector((math.cos(a) * rx, 0.01 + math.sin(a) * ry, z - 0.02 * abs(math.cos(a))))
               for a in [math.pi * (1.15 + 0.7 * i / 8) for i in range(9)]]
        for q0, q1 in zip(pts, pts[1:]):
            capsule(p, q0, q1, 0.006, 0.006, "bone", w, n=5)
    # Brystben.
    capsule(p, Vector((0, -0.066, 1.52)), Vector((0, -0.063, 1.40)), 0.010, 0.008, "bone", w, n=6)
    return p.build(PREFIX + "Ribs@spine_03")


def build_hands():
    p = Part()
    for side in ("l", "r"):
        h, _ = bone("hand_" + side)
        lo_h, lo_t = bone("lowerarm_" + side)
        if FASE == 1:
            tip, _ = bone("middle_03_" + side)
            d = tip - h
            p.loft([ring(lerp(h, tip, t), d, 0.035, 0.012, 8) for t in (0.0, 0.5, 1.0)], "bone",
                   rigid("hand_" + side), True, True)
            continue
        # Underarmens to knogler stikker ud af ærmet.
        for off in (-0.012, 0.012):
            o = Vector((0, off, 0))
            capsule(p, lerp(lo_h, lo_t, 0.55) + o, lo_t + o * 0.8, 0.008, 0.007, "bone", rigid("lowerarm_" + side))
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
        ch, ct = bone("calf_" + side)
        fh, ft = bone("foot_" + side)
        bh, bt = bone("ball_" + side)
        if FASE == 1:
            d = bt - fh
            p.loft([ring(lerp(fh, bt, t), d, 0.04, 0.025, 8) for t in (0.0, 0.5, 1.0)], "bone",
                   rigid("foot_" + side), True, True)
            continue
        # Skinneben op i kåben.
        capsule(p, lerp(ch, ct, 0.55), ct + Vector((0, 0, 0.02)), 0.014, 0.012, "bone", rigid("calf_" + side))
        capsule(p, lerp(ch, ct, 0.6) + Vector((0, 0.02, 0)), ct + Vector((0, 0.02, 0.02)), 0.008, 0.007, "bone",
                rigid("calf_" + side))
        # Hæl og ankel.
        p.ellipsoid(fh + Vector((0, 0.02, -0.04)), (0.024, 0.035, 0.024), "bone", rigid("foot_" + side), seg=8, rings=5)
        # Mellemfod (fem stråler) og tæer.
        for i in range(5):
            x = (i - 2) * 0.016
            a = fh + Vector((x * 0.4, -0.01, -0.03))
            b = Vector((bh.x + x, bh.y, bh.z + 0.006))
            capsule(p, a, b, 0.006, 0.005, "bone", rigid("foot_" + side), n=5)
            t = Vector((bh.x + x * 1.05, bt.y + 0.012 + abs(i - 2) * 0.012, bt.z))
            capsule(p, b, t, 0.0048, 0.0042, "bone", rigid("ball_" + side), n=5)
    return p.build(PREFIX + "Feet")


def build_sash():
    p = Part()
    n = 28
    rings = [hring(z, rx, ry, n, cy=0.025) for z, rx, ry in ((1.055, 0.168, 0.128), (1.015, 0.178, 0.134))]
    outer = [[Vector((v.x * 1.06, 0.025 + (v.y - 0.025) * 1.06, v.z)) for v in r] for r in rings]
    p.loft([rings[0], outer[0], outer[1], rings[1]], "trim", torso_weight)
    # Spænde og hængende stofstrimler foran.
    p.ellipsoid(Vector((0, -0.118, 1.035)), (0.026, 0.010, 0.026), "trim", torso_weight, seg=8, rings=5)
    for sx in (-1, 1):
        x = 0.03 * sx
        strip = [[Vector((x - 0.018, -0.128 - 0.01 * t, 1.02 - 0.32 * t)), Vector((x + 0.018, -0.128 - 0.01 * t, 1.02 - 0.32 * t))]
                 for t in (0.0, 0.33, 0.66, 1.0)]
        p.loft(strip, "trim", torso_weight, closed=False)
    return p.build(PREFIX + "Sash")


# ---------------------------------------------------------------- byg

def main():
    for o in [o for o in bpy.data.objects if o.name.startswith(PREFIX)]:
        bpy.data.objects.remove(o, do_unlink=True)
    for name in ("SuperHero_Male", "Eyes", "Eyebrows"):
        o = bpy.data.objects.get(name)
        if o:
            o.hide_set(True)
            o.hide_render = True

    parts = [build_robe(), build_sleeves(), build_mantle(), build_hood(), build_skull(), build_hands(), build_feet()]
    if FASE >= 2:
        parts += [build_jaw(), build_neck(), build_ribs(), build_sash()]

    tris = sum(sum(len(f.vertices) - 2 for f in o.data.polygons) for o in parts)
    print(f"[mage] {len(parts)} dele, ca. {tris} trekanter, materialer: "
          f"{sorted({m.name for o in parts for m in o.data.materials})}", flush=True)

    ARM.data.pose_position = "POSE"
    if PREVIEW:
        bpy.ops.object.select_all(action="DESELECT")
        for o in parts:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=PREVIEW, export_format="GLB", use_selection=True,
                                  export_skins=False, export_animations=False)
        print(f"[mage] forhåndsvisning: {PREVIEW}", flush=True)
    if SAVE:
        src = bpy.data.filepath
        out = os.path.join(os.path.dirname(src), "skeleton_mage.blend")
        bpy.ops.wm.save_as_mainfile(filepath=out)
        print(f"[mage] gemt: {out}", flush=True)


main()

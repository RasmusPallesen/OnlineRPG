"""Vampyrbruden som hovedmodel (høj kvalitet): "Den sørgende brud".

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_vampire_bride_hero.py -- --render F
Genbruger hjælperne i build_vampires.py (kildeteksten køres uden dets hovedprogram) og erstatter brudens dragt:
  - kjolen i tre lag (underkjole, åben overkjole, slæbende flig) bundet blødt til bækken og lår
  - slør og langt bølget hår som kort (hårkort), to totter foran skuldrene
  - spids, åben kniplingskrave, spidse skuldre, bælte med sølvkæde og lanterne, blodrød rose ved brystet
Skelettet røres ikke. Alt bindes med vægtgrupper og Armature-modifier (som build_vampires.py).

Valgfrit efter "--":
    --fase 1       grove former i flade farver (standard her), --fase 2 = teksturer (se senere faser)
    --render F     gem F_silhuet.png (sort silhuet på 15 m i spillets kamera) og F_former.png (farver)
    --pose P       skridt eller spark (kun til billeder)
    --save         gem art/monsters/vampire_bride.blend (standard: gemmes ikke, mens der arbejdes)
"""

import math
import os
import random
import sys

if "--" not in sys.argv:
    sys.argv.append("--")
if "--model" not in sys.argv:
    sys.argv += ["--model", "vampire_bride"]
if "--fase" not in sys.argv:
    sys.argv += ["--fase", "2"]
if "--save" not in sys.argv:
    sys.argv.append("--no-save")

HERE = os.path.dirname(os.path.abspath(__file__ if "__file__" in globals() else sys.argv[0]))


def _include(name):
    src = open(os.path.join(HERE, name), encoding="utf8").read().rstrip()
    assert src.endswith("main()"), name
    exec(compile(src[: -len("main()")], name, "exec"), globals())


_include("build_vampires.py")
from mathutils import Matrix  # noqa: E402

rng_hero = random.Random(23)
HAIR_SEG = 14


def smooth(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def crom(pts, t):
    """Catmull-Rom gennem punkterne (Vector), t 0-1."""
    n = len(pts) - 1
    x = min(max(t, 0.0), 1.0) * n
    i = min(int(x), n - 1)
    f = x - i
    p0, p1, p2, p3 = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, n)]
    return 0.5 * ((2 * p1) + (-p0 + p2) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f * f + (-p0 + 3 * p1 - 3 * p2 + p3) * f ** 3)


# --- Kjolens lag -------------------------------------------------------------------------

PTS = None


def body_pts():
    global PTS
    if PTS is None:
        PTS = body_points(("Body", "Legs"))
    return PTS


def bell_dims(z, top, bottom, margin, flare, expo):
    """Klokkens halve bredde, halve dybde og midte i højden z."""
    t = min(max((z - top) / (bottom - top), 0.0), 1.0)
    pts = body_pts()
    sec = section(pts, z, band=0.07) or section(pts, max(z, 0.45), band=0.07) or (0.2, -0.1, 0.12)
    half, front, back = sec
    mid = (front + back) / 2
    rx = max(half, 0.17) + margin + flare * t ** expo
    ry = max((back - front) / 2, 0.11) + margin + flare * 0.85 * t ** expo
    return rx, ry, mid, t


def bell(name, top, bottom, mat, margin, flare, expo=1.7, folds=8, amp=0.06, cols=28, rows=16, open_front=0.0, jag=0.0,
         region="G1", phase=0.0):
    rings = []
    n = cols + 1 if open_front else cols
    for r in range(rows + 1):
        z = top + (bottom - top) * r / rows
        rx, ry, mid, t = bell_dims(z, top, bottom, margin, flare, expo)
        ring = []
        for c in range(n):
            a = (open_front + (2 * math.pi - 2 * open_front) * c / cols) if open_front else 2 * math.pi * c / cols
            m = 1 + amp * t ** 1.1 * (math.sin(folds * a + phase + 0.7 * math.sin(a * 3)) * 0.8 + 0.2)
            zz = z
            if jag and r == rows:
                zz += jag * (0.35 * (c % 2) + 0.65 * (0.5 + 0.5 * math.sin(c * 2.7) * math.cos(c * 1.3)))
            ring.append(Vector((math.sin(a) * rx * m, mid - math.cos(a) * ry * m, zz)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=not open_front)
    ob = new_object(PREFIX + name, verts, faces, mat)
    register(ob, "dragt", region, n, closed=not open_front)
    set_weights(ob, skirt_weights(top=min(top, 0.98), bottom=bottom))
    bind(ob)
    return ob


UNDER = dict(top=1.07, bottom=0.07, margin=0.03, flare=0.34, expo=1.8)
OVER = dict(top=1.10, bottom=0.10, margin=0.07, flare=0.50, expo=1.7)


def train(mat):
    """Slæbet: et bredt stykke stof bagpå overkjolen, der ligger hen ad jorden og er skallopereret yderst."""
    path = []
    for z in (0.78, 0.55, 0.34, 0.17):
        rx, ry, mid, _ = bell_dims(z, OVER["top"], OVER["bottom"], OVER["margin"], OVER["flare"], OVER["expo"])
        path.append(Vector((0, mid + ry * 1.1 + 0.035, z)))
    y0 = path[0].y
    yl = path[-1].y
    path += [Vector((0, yl + 0.45, 0.07)), Vector((0, yl + 1.0, 0.048)), Vector((0, yl + 1.5, 0.042))]
    halfw = [0.2, 0.3, 0.4, 0.5, 0.56, 0.6, 0.6]
    rows, cols = 18, 14
    verts, faces = [], []
    for r in range(rows + 1):
        t = r / rows
        c0 = crom(path, t)
        hw = crom([Vector((w, 0, 0)) for w in halfw], t).x
        for c in range(cols + 1):
            u = -1 + 2 * c / cols
            z = c0.z + 0.03 * u * u * smooth(0.3, 1.0, t) + 0.012 * math.sin(u * 9 + t * 5) * smooth(0.2, 1.0, t)
            y = c0.y
            if r == rows:
                y += 0.09 * abs(math.sin(c * 2.2)) + 0.05 * (c % 2)
            verts.append(Vector((u * hw, y, max(z, 0.04))))
    for r in range(rows):
        for c in range(cols):
            i = r * (cols + 1) + c
            faces.append((i, i + 1, i + cols + 2, i + cols + 1))
    ob = new_object(PREFIX + "Slaeb_Legs", verts, faces, mat)
    register(ob, "dragt", "G3", cols + 1)
    base = skirt_weights(top=1.0, bottom=0.1)

    def w(p):
        k = 1.0 if p.y <= yl else min(max(1 - (p.y - yl) / 0.3, 0.0), 1.0)
        out = base(Vector((p.x, p.y, max(p.z, 0.3))))
        res = {}
        lost = 0.0
        for name, val in out.items():
            if name == "pelvis":
                continue
            res[name] = val * k
            lost += val * (1 - k)
        res["pelvis"] = out.get("pelvis", 0.0) + lost
        return res
    set_weights(ob, w)
    bind(ob)
    return ob


# --- Krave, skuldre, bælte, rose -----------------------------------------------------------

def spiked_collar(mat):
    """Høj, åben kniplingskrave: spidse tænder, der stiger bagtil op mod hovedhøjde."""
    cols = 24
    open_front = 0.55
    rows = [(1.455, 0.108), (1.57, 0.14), (1.66, 0.18)]
    rings = []
    for ri, (z, r) in enumerate(rows):
        ring = []
        for c in range(cols + 1):
            a = open_front + (2 * math.pi - 2 * open_front) * c / cols
            f = (1 - math.cos(a)) / 2          # 0 fortil, 1 bagtil
            zz, rr = z, r
            if ri == 2:
                zz = z + 0.02 + 0.12 * f ** 1.3 + 0.06 * (c % 2) * (0.4 + f)
                rr = r + 0.1 * f
            elif ri == 1:
                zz = z + 0.03 * f
            ring.append(Vector((math.sin(a) * rr, 0.02 - math.cos(a) * rr * 0.95, zz)))
        rings.append(ring)
    verts, faces = ring_mesh(rings, cols, closed=False)
    ob = new_object(PREFIX + "Krave", verts, faces, mat)
    register(ob, "dragt", "BLACK", cols + 1)

    def w(p):
        t = min(max((p.z - 1.455) / 0.2, 0.0), 1.0)
        return {"spine_03": 1 - t, "neck_01": t}
    set_weights(ob, w)
    bind(ob)
    return ob


def cone_mesh(base, direction, radius, length, sides=5, bend=None):
    d = direction.normalized()
    u = d.cross(Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0))).normalized()
    v = d.cross(u)
    verts = [base + (u * math.cos(2 * math.pi * i / sides) + v * math.sin(2 * math.pi * i / sides)) * radius for i in range(sides)]
    tip = base + d * length + (bend or Vector())
    verts.append(tip)
    faces = [(i, (i + 1) % sides, sides) for i in range(sides)] + [tuple(range(sides - 1, -1, -1))]
    return verts, faces


def shoulder_spikes(mat):
    out = []
    for side, sx in (("l", 1), ("r", -1)):
        s = bone_point(f"upperarm_{side}", 0.0)
        verts, faces = [], []
        for base_off, direction, rad, ln in ((Vector((0.0, 0.0, 0.05)), Vector((sx * 0.6, 0.0, 1.0)), 0.032, 0.21),
                                             (Vector((sx * 0.03, 0.01, 0.03)), Vector((sx * 1.0, 0.0, 0.3)), 0.028, 0.19),
                                             (Vector((-sx * 0.015, 0.025, 0.045)), Vector((sx * 0.45, 0.8, 0.8)), 0.02, 0.1)):
            v, f = cone_mesh(s + base_off, direction, rad, ln, sides=5)
            base = len(verts)
            verts += v
            faces += [tuple(base + i for i in fc) for fc in f]
        ob = register(new_object(PREFIX + f"Skulder_{side}", verts, faces, mat, smooth=False), "dragt", "BLACK")
        rigid(ob, f"clavicle_{side}")
        out.append(ob)
    return out


def belt_chain_lantern(metal, glow):
    out = []
    pts = body_pts()
    # Bælte om livet.
    half, front, back = section(pts, 1.03, band=0.04) or (0.17, -0.1, 0.12)
    mid = (front + back) / 2
    rx, ry = half + 0.03, (back - front) / 2 + 0.03
    rings = []
    for z in (1.0, 1.06):
        rings.append([Vector((math.sin(a) * rx, mid - math.cos(a) * ry, z)) for a in [2 * math.pi * c / 24 for c in range(24)]])
    verts, faces = ring_mesh(rings, 24, closed=True)
    belt = register(new_object(PREFIX + "Baelte", verts, faces, metal), "dragt", "SILVER")
    rigid(belt, "pelvis")
    out.append(belt)
    # Kæde langs kjolens side til lanternen (følger overkjolens overflade).
    a = 0.85
    zs = [1.03 - 0.02 * i for i in range(12)]

    def surface(z, off):
        rx_, ry_, mid_, _ = bell_dims(min(z, OVER["top"]), OVER["top"], OVER["bottom"], OVER["margin"], OVER["flare"], OVER["expo"])
        return Vector((math.sin(a) * (rx_ + off), mid_ - math.cos(a) * (ry_ + off), z))
    verts, faces = [], []
    for k, z in enumerate(zs):
        ax = Vector((1, 0, 0)) if k % 2 else Vector((0, 1, 0))
        v, f = torus(surface(z, 0.03), ax, 0.016, 0.0045, n=8, m=4)
        base = len(verts)
        verts += v
        faces += [tuple(base + i for i in fc) for fc in f]
    chain = register(new_object(PREFIX + "Kaede", verts, faces, metal), "dragt", "SILVER")
    set_weights(chain, skirt_weights(top=1.0, bottom=0.1))
    bind(chain)
    out.append(chain)
    # Lanternen: bur af sølv med en glødende kerne.
    c = surface(zs[-1] - 0.075, 0.03)
    w, h = 0.036, 0.055
    verts, faces = [], []

    def box(cx, cy, cz, sx, sy, sz):
        base = len(verts)
        for dx in (-1, 1):
            for dy in (-1, 1):
                for dz in (-1, 1):
                    verts.append(Vector((cx + dx * sx, cy + dy * sy, cz + dz * sz)))
        for q in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
            faces.append(tuple(base + i for i in q))
    for dx in (-1, 1):
        for dy in (-1, 1):
            box(c.x + dx * w, c.y + dy * w, c.z, 0.005, 0.005, h)       # stolper
    box(c.x, c.y, c.z - h, w + 0.006, w + 0.006, 0.006)                   # bund
    box(c.x, c.y, c.z + h, w + 0.01, w + 0.01, 0.006)                     # loft
    v, f = cone_mesh(Vector((c.x, c.y, c.z + h + 0.006)), Vector((0, 0, 1)), w * 1.3, 0.04, sides=4)
    base = len(verts)
    verts += v
    faces += [tuple(base + i for i in fc) for fc in f]
    lantern = register(new_object(PREFIX + "Lanterne", verts, faces, metal, smooth=False), "dragt", "SILVER")
    set_weights(lantern, skirt_weights(top=1.0, bottom=0.1))
    bind(lantern)
    out.append(lantern)
    core = register(new_object(PREFIX + "Lanterne_Glod", *cone_core(c, w * 0.8, h * 0.75), glow, smooth=True), "dragt", "GLOW")
    set_weights(core, skirt_weights(top=1.0, bottom=0.1))
    bind(core)
    out.append(core)
    return out


def cone_core(c, r, h):
    verts, faces = [], []
    rings = [[Vector((c.x + math.sin(a) * rr, c.y + math.cos(a) * rr, c.z + z)) for a in [2 * math.pi * i / 8 for i in range(8)]]
             for z, rr in ((-h, r * 0.4), (-h * 0.3, r), (h * 0.5, r * 0.9), (h, r * 0.3))]
    v, f = ring_mesh(rings, 8, closed=True)
    return v, f


def rose(mat_petal, mat_glow):
    """En blodrød rose ved brystet: lagdelte kronblade omkring en kerne, der lyser."""
    pts = body_pts()
    half, front, back = section(pts, 1.27, band=0.04) or (0.15, -0.1, 0.1)
    c = Vector((0.0, front - 0.012, 1.27))
    verts, faces = [], []
    for layer, (n, R, hgt, tilt) in enumerate(((5, 0.034, 0.012, 0.7), (5, 0.024, 0.016, 0.45), (4, 0.014, 0.02, 0.2))):
        for k in range(n):
            a0 = 2 * math.pi * k / n + layer * 0.6
            base = len(verts)
            for da, rr, hh in ((-0.45, 0.2, 0.0), (0.0, 1.0, tilt * 0.01 + hgt), (0.45, 0.2, 0.0), (0.0, 0.1, -0.002)):
                a = a0 + da
                verts.append(Vector((c.x + math.cos(a) * R * rr, c.y - 0.005 * layer - math.sin(a) * R * rr * 0.4 - hh * 0.7, c.z + math.sin(a) * R * rr)))
            faces.append((base, base + 1, base + 2, base + 3))
    ob = register(new_object(PREFIX + "Rose", verts, faces, mat_petal, smooth=False), "dragt", "ROSE")
    set_weights(ob, body_upper())
    bind(ob)
    glow_v, glow_f = cone_core(Vector((c.x, c.y - 0.012, c.z)), 0.012, 0.01)
    # kernen vendes mod forsiden
    glow_v = [Vector((p.x, c.y - 0.012 + (p.z - c.z) * 0.0 - (p.y - c.y) * 0.5, p.z)) for p in glow_v]
    core = register(new_object(PREFIX + "Rose_Glod", glow_v, glow_f, mat_glow), "dragt", "ROSECORE")
    set_weights(core, body_upper())
    bind(core)
    return [ob, core]


# --- Slør og hår ---------------------------------------------------------------------------

def head_data():
    head = head_mesh()
    hp = [head.matrix_world @ v.co for v in head.data.vertices]
    top = max(p.z for p in hp)
    cy = sum(p.y for p in hp) / len(hp) + 0.01
    return top, cy


def hair_weights(p):
    if p.z > 1.6:
        return {"Head": 1.0}
    if p.z > 1.48:
        t = (1.6 - p.z) / 0.12
        return {"Head": 1 - t, "neck_01": t}
    t = min((1.48 - p.z) / 0.15, 1.0)
    return {"neck_01": 1 - t, "spine_03": t}


def veil(mat):
    top, cy = head_data()
    rows, cols = 14, 12
    verts, faces = [], []
    for r in range(rows + 1):
        t = r / rows
        z = top - 0.01 - (top - 0.78) * t
        hw = 0.08 + 0.3 * t ** 0.85
        y = cy + 0.11 + 0.15 * smooth(0, 0.14, t) + 0.1 * t
        for c in range(cols + 1):
            u = -1 + 2 * c / cols
            x = u * hw
            yy = y - 0.03 * (1 - smooth(0, 0.3, t)) * u * u + 0.012 * math.sin(u * 8 + t * 6) * t
            zz = z
            if r == rows:
                zz += 0.08 * abs(math.sin(c * 1.9)) + 0.04 * (c % 2)
            verts.append(Vector((x, yy, zz)))
    for r in range(rows):
        for c in range(cols):
            i = r * (cols + 1) + c
            faces.append((i, i + 1, i + cols + 2, i + cols + 1))
    ob = register(new_object(PREFIX + "Slor", verts, faces, mat), "haar", "VEIL", cols + 1)
    set_weights(ob, hair_weights)
    bind(ob)
    return ob


def hair_cards(mat):
    """Langt, bølget hår som kort (strimler) fra issen ned over ryggen, med to lange totter foran skuldrene."""
    top, cy = head_data()
    verts, faces = [], []
    seg = HAIR_SEG

    def card(path, widths):
        base = len(verts)
        for i, (p, w) in enumerate(zip(path, widths)):
            tang = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            out = Vector((p.x, p.y - cy, 0))
            out = out.normalized() if out.length > 1e-4 else Vector((0, 1, 0))
            side = tang.cross(out)
            side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
            verts.append(p - side * w / 2)
            verts.append(p + side * w / 2)
        for i in range(len(path) - 1):
            a = base + 2 * i
            faces.append((a, a + 1, a + 3, a + 2))

    def back_card(a, length, width, phase, push=0.0):
        path, widths = [], []
        for i in range(seg + 1):
            t = i / seg
            z = top - 0.02 - length * t
            R = 0.1 + 0.07 * smooth(0.0, 0.5, t) + push
            if z < 1.5:
                R = 0.16 + 0.025 * (1.5 - z) + push
            spread = 1.0 + 0.8 * smooth(0.3, 1.0, t)
            wave = 0.034 * math.sin(t * 9 + phase) * smooth(0.0, 0.35, t)
            wave_y = 0.022 * math.sin(t * 6.5 + phase * 1.3) * smooth(0.1, 0.6, t)
            path.append(Vector((math.sin(a) * R * spread + wave, cy + math.cos(a) * R * 0.95 + wave_y, z)))
            widths.append(width * (1.0 - 0.8 * t ** 2.2))
        card(path, widths)

    n = 38
    for k in range(n):
        a = -2.0 + 4.0 * (k + rng_hero.uniform(-0.25, 0.25)) / (n - 1)
        side = abs(a)
        length = rng_hero.uniform(0.55, 0.98) * (1.0 - 0.28 * smooth(1.4, 2.4, side))
        back_card(a, length, rng_hero.uniform(0.09, 0.13), rng_hero.uniform(0, 6), push=0.01 * (k % 3))
    # To lange totter foran skuldrene: tre kort hver.
    for sx in (-1, 1):
        for j in range(3):
            path, widths = [], []
            ph = rng_hero.uniform(0, 6)
            for i in range(seg + 1):
                t = i / seg
                z = top - 0.04 - 0.62 * t
                x = sx * (0.125 + 0.08 * smooth(0, 0.4, t) + 0.014 * j + 0.03 * math.sin(t * 8 + ph) * smooth(0, 0.4, t))
                y = cy - 0.07 - 0.05 * smooth(0.1, 0.6, t) - 0.012 * j
                path.append(Vector((x, y, z)))
                widths.append(0.1 * (1.0 - 0.85 * t ** 2.4))
            card(path, widths)
    ob = new_object(PREFIX + "Haar_Kort", verts, faces, mat)
    set_weights(ob, hair_weights)
    bind(ob)
    # Issen: en lille hætte, så kortene ikke viser baghovedet.
    hp = []
    rows, cols = 7, 18
    rings = []
    for r in range(rows + 1):
        t = r / rows
        z = top + 0.012 - 0.15 * t
        k = min(1.0, (top + 0.012 - z) / 0.1 + 0.05)
        rr = math.sqrt(max(k * (2 - k), 0.05))
        wrap = math.radians(180 if t < 0.35 else 180 - 85 * (t - 0.35) / 0.65)
        ring = [Vector((math.sin(a) * (0.1 * rr + 0.012), cy + math.cos(a) * (0.115 * rr + 0.012), z))
                for a in [-wrap + 2 * wrap * c / cols for c in range(cols + 1)]]
        rings.append(ring)
    v, f = ring_mesh(rings, cols, closed=False)
    cap = register(new_object(PREFIX + "Haar_Isse", v, f, mat), "haar", "CAP", cols + 1)
    set_weights(cap, hair_weights)
    bind(cap)
    return [ob, cap]


# --- Dragten ----------------------------------------------------------------------------------

def hero_outfit():
    cloth_mat = next((m for o in parts() for m in o.data.materials if m and m.name.startswith("MI_Peasant")), None)
    recolor(cloth_mat, 0.1, 1.4, IVORY)
    ivory = flat_material("VP_Elfenben", IVORY, 0.7)
    wine = flat_material("VP_Vin", (0.2, 0.015, 0.03), 0.6)
    lace = flat_material("VP_Knipling", (0.62, 0.6, 0.55), 0.7)
    black = flat_material("VP_Sort", VELVET, 0.6)
    silver = flat_material("VP_Solv", (0.6, 0.6, 0.64), 0.35, 1.0)
    veilm = flat_material("VP_Slor", (0.5, 0.5, 0.53), 0.8)
    hairm = flat_material("VP_Haar", (0.02, 0.018, 0.022), 0.5)
    glow = flat_material("VP_Glod", (1.0, 0.12, 0.05), 0.3, 0.0, glow=4.0)
    rose_m = flat_material("VP_Rose", (0.45, 0.01, 0.025), 0.4)
    bell("Underkjole_Legs", **UNDER, mat=ivory, folds=9, amp=0.05, jag=0.05, rows=16, region="G1")
    bell("Overkjole_Legs", **OVER, mat=wine, folds=7, amp=0.09, jag=0.07, rows=16, open_front=0.55, region="G2", phase=1.1)
    train(lace)
    remove("Hair_Buns")
    spiked_collar(black)
    shoulder_spikes(black)
    belt_chain_lantern(silver, glow)
    rose(rose_m, glow)
    veil(veilm)
    hair_cards(hairm)
    # Gør den mørke hud til bar hud (som build_vampires gør); sker i fase 2.


# --- Billeder -------------------------------------------------------------------------------------

def shot(loc, rz, z_look, frame_h, res, silhouette):
    scene = bpy.context.scene
    cam = scene.camera
    cam.location = loc
    cam.rotation_euler = (math.radians(90), 0, rz)
    d = math.hypot(loc[0], loc[1])
    cam.data.sensor_fit = "VERTICAL"
    cam.data.angle = 2 * math.atan(frame_h / 2 / d)
    scene.render.resolution_x = scene.render.resolution_y = res
    path = os.path.join(os.environ.get("TEMP", "."), "bride_shot.png")
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    a = np.empty(res * res * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(res, res, 4)[::-1]          # øverste række først


def hero_render(prefix):
    scene = bpy.context.scene
    if "--hide" in ARGV:
        for key in ARGV[ARGV.index("--hide") + 1].split(","):
            for o in bpy.data.objects:
                if key in o.name:
                    o.hide_render = True
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE"):
        try:
            scene.render.engine = engine
            break
        except TypeError:
            continue
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    world = scene.world or bpy.data.worlds.new("World")
    scene.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(25))
    scene.collection.objects.link(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    scene.collection.objects.link(cam)
    scene.camera = cam
    black_mat = bpy.data.materials.new("Silhuet")
    black_mat.use_nodes = True
    nt = black_mat.node_tree
    nt.nodes.clear()
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (0, 0, 0, 1)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    nt.links.new(em.outputs[0], out.inputs[0])
    views = [("forfra", 0.0, lambda d: (0, -d)), ("fra siden", math.radians(90), lambda d: (d, 0)),
             ("bagfra", math.pi, lambda d: (0, d)), ("tre kvart", math.radians(40), lambda d: (d * math.sin(math.radians(40)), -d * math.cos(math.radians(40))))]
    # Sort silhuet i spillets kamera på 15 m: lodret synsfelt 60 grader og 1080 pixel, så 128 pixel dækker 2,05 m.
    bg.inputs["Color"].default_value = (1, 1, 1, 1)
    bg.inputs["Strength"].default_value = 1.0
    bpy.context.view_layer.material_override = black_mat
    sil = []
    for _, rz, loc in views:
        x, y = loc(15.0)
        a = shot((x, y, 0.93), rz, 0.93, 2.05, 128, True)
        a = np.repeat(np.repeat(a, 4, axis=0), 4, axis=1)
        sil.append(a)
    bpy.context.view_layer.material_override = None
    bg.inputs["Color"].default_value = (0.32, 0.33, 0.36, 1)
    bg.inputs["Strength"].default_value = 0.8
    col = []
    for _, rz, loc in views:
        x, y = loc(6.0)
        col.append(shot((x, y, 0.93), rz, 0.93, 2.05, 512, False))
    close = []
    for loc, rz, zc, fh in (((0, -2.0), 0.0, 1.64, 0.5), ((1.2, -1.6), math.radians(37), 1.64, 0.5), ((0, -2.4), 0.0, 1.2, 0.8),
                            ((0, -2.4), 0.0, 0.4, 0.8)):
        close.append(shot((loc[0], loc[1], zc), rz, zc, fh, 512, False))
    for name, imgs in (("silhuet", sil), ("former", col), ("naer", close)):
        sheet = np.concatenate(imgs, axis=1)[::-1]
        sheet[..., 3] = 1
        img = bpy.data.images.new(f"sheet_{name}", sheet.shape[1], sheet.shape[0], alpha=True)
        img.pixels.foreach_set(sheet.astype(np.float32).ravel())
        img.filepath_raw = f"{prefix}_{name}.png"
        img.file_format = "PNG"
        img.save()
        log(f"billede: {prefix}_{name}.png")




# --- Fase 2: hugtænder, negle, teksturer, høj-poly og bagning ------------------------------------

def fangs():
    """To slanke, svagt bagudbøjede hugtænder (ca. 2 cm), hvis rod ligger skjult under overlæben, og to små tænder ved siden af."""
    lip, _ = mouth_point()
    verts, faces = [], []
    tooth = flat_material("VP_Tand", (0.8, 0.75, 0.62), 0.35)

    def fang(sx, length, radius, tilt):
        root = Vector((sx * 0.0122, lip.y + 0.0085, lip.z + 0.006))
        rings = []
        n = 7
        steps = 6
        for k in range(steps + 1):
            t = k / steps
            c = root + Vector((sx * 0.002 * t + tilt * t, 0.007 * t * t + 0.001 * t, -length * t))
            r = radius * (1 - t ** 1.6) * (1.0 + 0.25 * math.sin(math.pi * min(t * 1.4, 1.0)) * (1 - t)) if k < steps else 0.0
            tang = (Vector((sx * 0.002 + tilt, 0.014 * t + 0.001, -length)) ).normalized()
            u = tang.cross(Vector((1, 0, 0))).normalized()
            v = tang.cross(u)
            rings.append([c + (u * math.cos(2 * math.pi * i / n) * 1.0 + v * math.sin(2 * math.pi * i / n) * 0.85) * r for i in range(n)])
        base = len(verts)
        for ring in rings:
            verts.extend(ring)
        for k in range(steps):
            for i in range(n):
                a = base + k * n + i
                b = base + k * n + (i + 1) % n
                faces.append((a, b, b + n, a + n))
        faces.append(tuple(base + i for i in range(n - 1, -1, -1)))

    fang(-1, 0.021, 0.0042, -0.0005)
    fang(1, 0.0195, 0.004, 0.0006)
    # Små, kantede sidetænder.
    for sx in (-1, 1):
        for off, ln in ((0.0105, 0.007), (0.0205, 0.005)):
            c = Vector((sx * (0.0122 + off), lip.y + 0.0075 - off * 0.2, lip.z + 0.004))
            base = len(verts)
            verts += [c + Vector((-0.0023, -0.002, 0)), c + Vector((0.0023, -0.002, 0)), c + Vector((0.0023, 0.002, 0)),
                      c + Vector((-0.0023, 0.002, 0)), c + Vector((0, 0, -ln))]
            for k in range(4):
                faces.append((base + k, base + (k + 1) % 4, base + 4))
    ob = register(new_object(PREFIX + "Hugtaender", verts, faces, tooth, smooth=True), "hud", "TEETH")
    rigid(ob, "Head")
    return ob


HUD["NAIL"] = (192, 256, 64, 64)
DRAGT["SILVER"] = (512, 96, 128, 96)
DRAGT["BLACK"] = DRAGT["BELT"]
DRAGT["GLOW"] = (384, 0, 128, 96)
DRAGT["ROSE"] = (512, 0, 64, 96)
DRAGT["ROSECORE"] = (576, 0, 64, 96)
DRAGT["GLASS"] = (384, 0, 256, 96)


def nails():
    """Lange, spidse, mørke negle på alle ti fingre (stift på yderste fingerled)."""
    out = []
    for side in ("l", "r"):
        for finger in ("index", "middle", "ring", "pinky", "thumb"):
            bn = f"{finger}_03_{side}"
            b = arm().data.bones[bn]
            head = arm().matrix_world @ b.head_local
            tail = arm().matrix_world @ b.tail_local
            d = (tail - head).normalized()
            base = tail - d * 0.006
            v, f = cone_mesh(base, d + Vector((0, 0, -0.12)), 0.0044, 0.034, sides=4)
            ob = register(new_object(PREFIX + f"Negl_{finger}_{side}", v, f, flat_material("VP_Negl", (0.05, 0.02, 0.03), 0.3), smooth=False),
                          "hud", "NAIL")
            rigid(ob, bn)
            out.append(ob)
    return out


def tile_coords(h, w, nx, ny, stagger=True):
    yy, xx = np.mgrid[0:h, 0:w]
    fx, fy = xx / w * nx, yy / h * ny
    row = np.floor(fy)
    return (fx + (0.5 * (row % 2) if stagger else 0)) % 1.0, fy % 1.0


def damask(h, w, nx, ny):
    u, v = tile_coords(h, w, nx, ny)
    d = np.hypot(u - 0.5, (v - 0.5) * 1.3)
    ring = smoothstep(0.30, 0.26, d) * smoothstep(0.14, 0.18, d)
    core = smoothstep(0.09, 0.06, d)
    diag = smoothstep(0.035, 0.0, np.abs(np.abs(u - 0.5) + np.abs(v - 0.5) * 0.8 - 0.5))
    return np.clip(ring + core + diag, 0, 1)


def lace(h, w, cell):
    u, v = tile_coords(h, w, w / cell, h / cell, stagger=False)
    d = np.hypot(u - 0.5, v - 0.5)
    ring = smoothstep(0.045, 0.02, np.abs(d - 0.33))
    cross = smoothstep(0.04, 0.015, np.minimum(np.abs(u - 0.5), np.abs(v - 0.5))) * smoothstep(0.48, 0.3, d)
    corner = smoothstep(0.12, 0.08, np.hypot(np.minimum(u, 1 - u), np.minimum(v, 1 - v)))
    return np.clip(ring + cross + corner, 0, 1)


def height_normal(hmap, strength):
    gy, gx = np.gradient(hmap)
    nv = np.stack([-gx * strength, -gy * strength, np.ones_like(gx)], axis=-1)
    return nv / np.linalg.norm(nv, axis=-1, keepdims=True)


def put(arr, region, value):
    x0, y0, w, h = region
    arr[y0:y0 + h, x0:x0 + w, :value.shape[-1]] = value


def add_normal(normal, region, nvec):
    """Lægger en normalvektor (-1..1) oven på normalkortets felt."""
    x0, y0, w, h = region
    cur = normal[y0:y0 + h, x0:x0 + w, :3] * 2 - 1
    comb = np.stack([cur[..., 0] + nvec[..., 0], cur[..., 1] + nvec[..., 1], cur[..., 2]], -1)
    comb /= np.linalg.norm(comb, axis=-1, keepdims=True)
    normal[y0:y0 + h, x0:x0 + w, :3] = comb * 0.5 + 0.5


def hero_dragt(rng):
    peasant = find_mat("MI_Peasant")
    color = np.zeros((ATLAS, ATLAS, 4), np.float32)
    color[..., 3] = 1
    normal = np.zeros_like(color)
    normal[...] = (0.5, 0.5, 1.0, 1.0)
    orm = np.zeros_like(color)
    orm[...] = (1.0, 0.8, 0.0, 1.0)
    glow = np.zeros_like(color)
    glow[..., 3] = 1
    full = (0, 0, 1, 1)
    fill(color, DRAGT["PEASANT"], img_array(node_image(peasant, "color")), full)
    fill(normal, DRAGT["PEASANT"], img_array(node_image(peasant, "normal")), full)
    fill(orm, DRAGT["PEASANT"], img_array(node_image(peasant, "orm")), full)
    x0, y0, w, h = DRAGT["PEASANT"]
    color[y0:y0 + h, x0:x0 + w, :3] = recolor_peasant(color[y0:y0 + h, x0:x0 + w, :3], rng)
    stains(color, DRAGT["PEASANT"], rng, 5, DRIED, size=(8, 16), stretch=(1.5, 3))
    # Bodice og ærmer: kniplingsrelief og vinrøde damasktråde på de lyse flader (ikke på korsettets læder).
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    light = smoothstep(0.22, 0.45, lum(sub))
    lmp = lace(h, w, 8)
    dmp = damask(h, w, 46, 46)
    sub[...] = mix(sub, sub * np.array((0.55, 0.52, 0.54), np.float32), lmp * light * 0.4)
    sub[...] = mix(sub, sub * np.array((0.75, 0.4, 0.42), np.float32), dmp * light * 0.3)
    add_normal(normal, DRAGT["PEASANT"], height_normal((lmp * 0.6 + dmp * 0.8) * light, 1.6))

    # Underkjole: elfenbenssilke med en kniplingsvolant forneden (rækkerne forneden = kanten).
    cloth(color, normal, orm, DRAGT["G1"], (0.88, 0.85, 0.79), rng, weave=0.5, rough=0.55, sheen=0.1)
    x0, y0, w, h = DRAGT["G1"]
    band = 0.24
    lm = lace(h, w, 22)
    yy = (np.arange(h)[:, None] + 0.5) / h + np.zeros((1, w))
    scallop = band * 0.8 + 0.05 * np.abs(np.sin(np.arange(w)[None, :] / w * math.pi * 28))
    in_band = smoothstep(scallop, scallop - 0.015, yy)
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    sub[...] = mix(sub, np.array((0.7, 0.66, 0.6), np.float32), in_band * 0.8)
    sub[...] = mix(sub, np.array((0.95, 0.93, 0.87), np.float32), in_band * lm * 0.9)
    hem_wear(color, DRAGT["G1"], rng, 0.25)
    stains(color, DRAGT["G1"], rng, 9, DRIED, size=(10, 26), stretch=(1.6, 3.2), band=(0.0, 0.5))
    stains(color, DRAGT["G1"], rng, 4, (0.45, 0.03, 0.04), size=(6, 12), stretch=(2, 4), band=(0.0, 0.3))
    # Overkjole: vinrødt fløjl med damask, sølvbort forneden.
    cloth(color, normal, orm, DRAGT["G2"], (0.2, 0.015, 0.03), rng, weave=0.4, rough=0.45, sheen=0.35, nap=1.5)
    x0, y0, w, h = DRAGT["G2"]
    dm = damask(h, w, 15, 20)
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    sub[...] = mix(sub, sub * np.array((1.5, 1.35, 1.3), np.float32) + np.array((0.012, 0.0, 0.003), np.float32), dm * 0.55)
    yy = (np.arange(h)[:, None] + 0.5) / h + np.zeros((1, w))
    trim_band = smoothstep(0.1, 0.095, yy) * smoothstep(0.03, 0.035, yy)
    pat = 0.6 + 0.4 * np.sin(np.arange(w)[None, :] / 4.0)
    sub[...] = mix(sub, np.array((0.62, 0.62, 0.66), np.float32) * pat[..., None], trim_band * 0.85)
    orm[y0:y0 + h, x0:x0 + w, 1] = np.where(trim_band > 0.5, 0.3, orm[y0:y0 + h, x0:x0 + w, 1])
    orm[y0:y0 + h, x0:x0 + w, 2] = np.where(trim_band > 0.5, 0.9, 0.0)
    hem_wear(color, DRAGT["G2"], rng, 0.2)
    stains(color, DRAGT["G2"], rng, 4, (0.1, 0.0, 0.012), size=(6, 14), stretch=(1.5, 3), band=(0.0, 0.35), strength=0.5)
    # Slæbet: kniplingen over mørk underfarve.
    cloth(color, normal, orm, DRAGT["G3"], (0.12, 0.1, 0.1), rng, weave=0.2, rough=0.8)
    x0, y0, w, h = DRAGT["G3"]
    lm = lace(h, w, 18)
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    sub[...] = mix(sub, np.array((0.78, 0.74, 0.66), np.float32) * (0.85 + 0.2 * fbm(h, w, 8, rng))[..., None], np.clip(lm + 0.18, 0, 1))
    hem_wear(color, DRAGT["G3"], rng, 0.3)
    stains(color, DRAGT["G3"], rng, 6, DRIED, size=(5, 11), stretch=(1.6, 3.2), band=(0.45, 1.0), strength=0.6)
    # Sort fløjl med kniplingsmønster (krave og skuldre).
    cloth(color, normal, orm, DRAGT["BLACK"], (0.025, 0.022, 0.03), rng, weave=0.6, rough=0.55, sheen=0.3)
    x0, y0, w, h = DRAGT["BLACK"]
    lm = lace(h, w, 12)
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    sub[...] = mix(sub, np.array((0.16, 0.15, 0.18), np.float32), lm * 0.75)
    # Sølv (ruhed og kanter i ORM) og lys.
    x0, y0, w, h = DRAGT["SILVER"]
    n = fbm(h, w, 12, rng, octaves=3)
    color[y0:y0 + h, x0:x0 + w, :3] = np.array((0.72, 0.72, 0.76), np.float32) * (0.75 + 0.35 * n)[..., None]
    orm[y0:y0 + h, x0:x0 + w, 1] = 0.25 + 0.3 * n
    orm[y0:y0 + h, x0:x0 + w, 2] = 1.0
    x0, y0, w, h = DRAGT["ROSE"]
    petal = fbm(h, w, 6, rng)
    color[y0:y0 + h, x0:x0 + w, :3] = np.array((0.4, 0.008, 0.02), np.float32) * (0.5 + petal)[..., None]
    orm[y0:y0 + h, x0:x0 + w, 1] = 0.4
    for key, rgb, em in (("GLOW", (1.0, 0.55, 0.2), (1.0, 0.45, 0.12)), ("ROSECORE", (0.9, 0.05, 0.06), (0.28, 0.01, 0.015))):
        x0, y0, w, h = DRAGT[key]
        color[y0:y0 + h, x0:x0 + w, :3] = rgb
        glow[y0:y0 + h, x0:x0 + w, :3] = em
    # Rosen lyser svagt i hele kronen (ikke kun kernen).
    x0, y0, w, h = DRAGT["ROSE"]
    glow[y0:y0 + h, x0:x0 + w, :3] = np.array((0.06, 0.0, 0.004), np.float32)
    # Metallisk glimt i sølvet på kjolens bort er sat ovenfor; resten af normalerne bages.
    return color, normal, orm, glow, peasant


def hero_haar(rng):
    hair = find_mat("MI_Hair")
    src = img_array(node_image(hair, "color"))
    if src.shape[0] != ATLAS:
        src = sample(src, *np.meshgrid((np.arange(ATLAS) + 0.5) / ATLAS, (np.arange(ATLAS) + 0.5) / ATLAS))
    arr = src.copy()
    g = lum(arr[..., :3])[..., None] / max(float(np.percentile(lum(arr[..., :3]), 95)), 1e-3)
    tint = np.array(HAIR[MODEL], np.float32)
    arr[..., :3] = np.clip(tint * (0.45 + 0.9 * g), 0, 1)
    nimg = node_image(hair, "normal")
    normal = img_array(nimg) if nimg else None
    if normal is not None and normal.shape[0] != ATLAS:
        normal = sample(normal, *np.meshgrid((np.arange(ATLAS) + 0.5) / ATLAS, (np.arange(ATLAS) + 0.5) / ATLAS))
    rect = free_rect(hair, [(0.5, 0.5), (0.5, 0.4), (0.4, 0.4)])
    if not rect:
        raise SystemExit("ingen ledig plads til håret i hårteksturen")
    u0, v0, u1, v1 = rect
    X0, Y0 = int(u0 * ATLAS), int(v0 * ATLAS)
    W, H = int((u1 - u0) * ATLAS), int((v1 - v0) * ATLAS)
    sw = int(W * 0.56)
    HAIR_REGIONS["SHEET"] = (X0, Y0, sw, H)
    HAIR_REGIONS["VEIL"] = (X0 + sw, Y0 + int(H * 0.4), W - sw, int(H * 0.6))
    HAIR_REGIONS["CAP"] = (X0 + sw, Y0, W - sw, int(H * 0.4))
    log(f"hårfelter: {HAIR_REGIONS}")
    # Hårkort: lange totter på langs med blålige lysglimt; alfa i totter, tippen splittes.
    x0, y0, w, h = HAIR_REGIONS["SHEET"]
    strands = fbm(h, w, 70, rng, octaves=3, cells_y=4)
    fine = fbm(h, w, 160, rng, octaves=2, cells_y=2)
    base = tint * (0.55 + 1.5 * strands[..., None]) + np.array((0.015, 0.02, 0.05), np.float32) * smoothstep(0.62, 0.8, fine)[..., None] * 3
    arr[y0:y0 + h, x0:x0 + w, :3] = base
    v = (np.arange(h)[:, None] + 0.5) / h + np.zeros((1, w))
    tip = smoothstep(0.0, 0.3, v + 0.35 * (fbm(h, w, 90, rng, cells_y=3) - 0.5))
    side = smoothstep(0.0, 0.1, np.minimum((np.arange(w)[None, :] + 0.5) / w, 1 - (np.arange(w)[None, :] + 0.5) / w) * 3 * (0.6 + 0.8 * fine))
    arr[y0:y0 + h, x0:x0 + w, 3] = np.where(tip * side > 0.45, 1.0, 0.0)
    if normal is not None:
        normal[y0:y0 + h, x0:x0 + w, :3] = height_normal(strands * 2.0, 3.0) * 0.5 + 0.5
    # Issen: tæt hår uden huller.
    x0, y0, w, h = HAIR_REGIONS["CAP"]
    arr[y0:y0 + h, x0:x0 + w, :3] = tint * (0.5 + 1.2 * fbm(h, w, 40, rng, octaves=3, cells_y=4))[..., None]
    arr[y0:y0 + h, x0:x0 + w, 3] = 1.0
    if normal is not None:
        normal[y0:y0 + h, x0:x0 + w, :3] = (0.5, 0.5, 1.0)
    # Sløret: kniplingsnet med blomster, flosset og revnet nederst (række 0 = kanten).
    x0, y0, w, h = HAIR_REGIONS["VEIL"]
    lm = lace(h, w, 16)
    vv = (np.arange(h)[:, None] + 0.5) / h + np.zeros((1, w))
    torn = 0.14 + 0.1 * fbm(h, w, 14, rng, cells_y=2) + 0.05 * np.abs(np.sin(np.arange(w)[None, :] / w * 40))
    border = smoothstep(torn + 0.04, torn, vv) * 0  # kanten styres af alfa herunder
    alpha = np.clip(lm * 1.25, 0, 1) * (vv > torn)
    holes = smoothstep(0.55, 0.7, fbm(h, w, 6, rng, cells_y=8)) * (vv < 0.55)
    alpha = alpha * (1 - holes)
    arr[y0:y0 + h, x0:x0 + w, :3] = np.array((0.5, 0.5, 0.54), np.float32) * (0.7 + 0.5 * fbm(h, w, 10, rng))[..., None]
    arr[y0:y0 + h, x0:x0 + w, 3] = np.where(alpha > 0.5, 1.0, 0.0)
    if normal is not None:
        normal[y0:y0 + h, x0:x0 + w, :3] = height_normal(lm, 2.0) * 0.5 + 0.5
    return arr, normal, hair


# --- Høj-poly og bagning ------------------------------------------------------------------------------

def high_height(kind, co):
    x, y, z = co[:, 0], co[:, 1], co[:, 2]
    a = np.arctan2(x, -y)
    if kind == "Overkjole_Legs":
        t = np.clip((OVER["top"] - z) / (OVER["top"] - OVER["bottom"]), 0, 1)
        h = 0.012 * t * np.sin(26 * a + 1.7 * np.sin(3 * a)) + 0.004 * t * np.sin(61 * a + 2.0)
        h -= 0.003 * np.exp(-(np.sin(6 * a) / 0.05) ** 2)
        hem = np.clip(1 - (z - OVER["bottom"]) / 0.1, 0, 1)
        h += 0.004 * hem * (0.5 + 0.5 * np.sin(a * 90)) * (0.5 + 0.5 * np.sin(z * 260))
        h += 0.0012 * (np.sin(a * 140) * np.sin(z * 180) > 0.4)
        return h
    if kind == "Underkjole_Legs":
        t = np.clip((UNDER["top"] - z) / (UNDER["top"] - UNDER["bottom"]), 0, 1)
        h = 0.008 * t * np.sin(19 * a + 1.3 * np.sin(2 * a + 1)) + 0.003 * t * np.sin(53 * a)
        h -= 0.003 * np.exp(-(np.sin(5 * a) / 0.04) ** 2)
        ruffle = np.clip(1 - (z - UNDER["bottom"]) / 0.2, 0, 1)
        h += 0.011 * ruffle * np.sin(a * 56 + z * 30) * ruffle
        h += 0.0025 * ruffle * (np.sin(a * 220) * np.sin(z * 330) > 0.2)
        return h
    if kind == "Slaeb_Legs":
        h = 0.009 * np.sin(x * 38 + 2 * np.sin(y * 3)) + 0.004 * np.sin(x * 77 + y * 9)
        h += 0.003 * (np.sin(x * 130) * np.sin(y * 130) > 0.3)
        h += 0.006 * np.clip((y - 1.0) / 1.0, 0, 1) * np.sin(x * 55)
        return h
    if kind == "Krave":
        return 0.0025 * (np.sin(a * 90) * np.sin(z * 260) > 0.2) + 0.002 * np.sin(a * 40)
    return np.zeros(len(co))


def make_high(low, kind, cuts):
    me = low.data.copy()
    me.name = low.name + "_hi"
    ob = bpy.data.objects.new(low.name + "_hi", me)
    bpy.context.scene.collection.objects.link(ob)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    bm.normal_update()
    co = np.array([v.co[:] for v in bm.verts])
    nn = np.array([v.normal[:] for v in bm.verts])
    d = high_height(kind, co)
    for v, dist, n in zip(bm.verts, d, nn):
        v.co = (v.co[0] + n[0] * dist, v.co[1] + n[1] * dist, v.co[2] + n[2] * dist)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    return ob


def bake_pass(low, high, kind):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 4 if kind == "NORMAL" else 24
    img = bpy.data.images.new("bake_tmp", ATLAS, ATLAS, alpha=False)
    img.colorspace_settings.name = "Non-Color"
    mat = bpy.data.materials.new("bake_tmp")
    mat.use_nodes = True
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    node.image = img
    mat.node_tree.nodes.active = node
    saved = list(low.data.materials)
    low.data.materials.clear()
    low.data.materials.append(mat)
    hidden = []
    if kind == "AO":
        for o in bpy.data.objects:
            if o.type == "MESH" and o is not low and o is not high and not o.hide_render:
                o.hide_render = True
                hidden.append(o)
    for o in bpy.data.objects:
        o.select_set(False)
    high.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    kw = dict(type=kind, use_selected_to_active=True, cage_extrusion=0.04, margin=3, margin_type="EXTEND", use_clear=True)
    if kind == "NORMAL":
        kw["normal_space"] = "TANGENT"
    bpy.ops.object.bake(**kw)
    for o in hidden:
        o.hide_render = False
    arr = np.empty(ATLAS * ATLAS * 4, np.float32)
    img.pixels.foreach_get(arr)
    arr = arr.reshape(ATLAS, ATLAS, 4)
    bpy.data.images.remove(img)
    bpy.data.materials.remove(mat)
    low.data.materials.clear()
    for m in saved:
        low.data.materials.append(m)
    return arr


BAKE = {"Overkjole_Legs": ("G2", 7), "Underkjole_Legs": ("G1", 7), "Slaeb_Legs": ("G3", 6), "Krave": ("BLACK", 5)}


def bake_dress(normal, orm):
    """Bager normal og AO fra højdetaljerede kopier af kjolens lag og kraven ind i atlassets felter."""
    total_hi = 0
    for short, (region_key, cuts) in BAKE.items():
        low = bpy.data.objects.get(PREFIX + short)
        if not low:
            continue
        high = make_high(low, short, cuts)
        high.data.calc_loop_triangles()
        total_hi += len(high.data.loop_triangles)
        n = bake_pass(low, high, "NORMAL")
        ao = bake_pass(low, high, "AO")
        x0, y0, w, h = DRAGT[region_key]
        nb = n[y0:y0 + h, x0:x0 + w, :3] * 2 - 1
        npr = normal[y0:y0 + h, x0:x0 + w, :3] * 2 - 1
        comb = np.stack([nb[..., 0] + npr[..., 0], nb[..., 1] + npr[..., 1], nb[..., 2]], -1)
        comb /= np.linalg.norm(comb, axis=-1, keepdims=True)
        normal[y0:y0 + h, x0:x0 + w, :3] = comb * 0.5 + 0.5
        orm[y0:y0 + h, x0:x0 + w, 0] = np.clip(ao[y0:y0 + h, x0:x0 + w, 0] * 1.15, 0.0, 1.0)
        bpy.data.objects.remove(high, do_unlink=True)
        log(f"bagt {short}: normal og AO (højpoly {total_hi} trekanter hidtil)")
    return total_hi


def sample_height(hmap, uvs):
    us = np.array([u for u, _ in uvs])
    vs = np.array([v for _, v in uvs])
    return sample(hmap[..., None], us, vs)[:, 0]


def bake_head(normal, hmap):
    """Bager hovedets porer, årer og ar fra en underopdelt kopi (forskudt efter højdekortet) ned i hovedets normalkort."""
    low = head_mesh()
    me = low.data.copy()
    me.name = low.name + "_hi"
    high = bpy.data.objects.new(low.name + "_hi", me)
    bpy.context.scene.collection.objects.link(high)
    high.matrix_world = low.matrix_world
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    bm.normal_update()
    uvl = bm.loops.layers.uv.active
    uvs = [tuple(v.link_loops[0][uvl].uv) for v in bm.verts]
    hs = sample_height(hmap, uvs)
    for v, dist in zip(bm.verts, hs):
        v.co += v.normal * float(dist)
    bm.to_mesh(me)
    bm.free()
    for poly in me.polygons:
        poly.use_smooth = True
    me.calc_loop_triangles()
    log(f"hoved: højpoly {len(me.loop_triangles)} trekanter")
    n = bake_pass(low, high, "NORMAL")
    bpy.data.objects.remove(high, do_unlink=True)
    x0, y0, w, h = HUD["HEAD"]
    nb = n[y0:y0 + h, x0:x0 + w, :3] * 2 - 1
    add_normal(normal, HUD["HEAD"], nb * 1.0)


def bake_hair(hnormal):
    """Bager totternes relief fra et højdetaljeret stykke hår (ryge pr. tot) ned i hårkortenes normalkort."""
    region = HAIR_REGIONS["SHEET"]
    W, Hh = 0.25, 0.9
    verts = [Vector((3, 0, 0)), Vector((3 + W, 0, 0)), Vector((3 + W, 0, Hh)), Vector((3, 0, Hh))]
    low = new_object("hair_low", verts, [(0, 1, 2, 3)], flat_material("VP_tmp", (0.1, 0.1, 0.1)))
    uv = low.data.uv_layers.new(name="UVMap").data
    for li, (s_, t_) in zip(low.data.polygons[0].loop_indices, ((0, 0), (1, 0), (1, 1), (0, 1))):
        uv[li].uv = region_uv(region, s_, t_)
    me = low.data.copy()
    high = bpy.data.objects.new("hair_hi", me)
    bpy.context.scene.collection.objects.link(high)
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=200, use_grid_fill=True)
    bm.normal_update()
    for v in bm.verts:
        u = (v.co.x - 3) / W
        t = v.co.z / Hh
        k = np.floor(u * 70)
        amp = 0.6 + 0.8 * ((math.sin(k * 12.9898) * 43758.5453) % 1.0)
        wob = 0.6 * math.sin(t * 3.0 + u * 20)
        hgt = amp * 0.0009 * math.sin(2 * math.pi * (u * 70 + wob)) + 0.0004 * math.sin(2 * math.pi * (u * 190 + t * 5)) \
            + 0.0003 * math.sin(t * 40 + u * 50)
        v.co += v.normal * hgt
    bm.to_mesh(me)
    bm.free()
    n = bake_pass(low, high, "NORMAL")
    bpy.data.objects.remove(high, do_unlink=True)
    bpy.data.objects.remove(low, do_unlink=True)
    x0, y0, w, h = region
    hnormal[y0:y0 + h, x0:x0 + w, :3] = n[y0:y0 + h, x0:x0 + w, :3]
    log("hår: totternes normalkort bagt fra højdetaljeret hårstykke")


# --- Huden ------------------------------------------------------------------------------------------------

def paint_poly(color, uvs, rgb, strength=1.0):
    """Maler en trekant (UV, 0-1) i atlasset."""
    pts = np.array([(u * ATLAS, v * ATLAS) for u, v in uvs])
    x0, y0 = np.floor(pts.min(0)).astype(int) - 1
    x1, y1 = np.ceil(pts.max(0)).astype(int) + 1
    x0, y0, x1, y1 = max(x0, 0), max(y0, 0), min(x1, ATLAS), min(y1, ATLAS)
    if x1 <= x0 or y1 <= y0:
        return
    yy, xx = np.mgrid[y0:y1, x0:x1]
    px, py = xx + 0.5, yy + 0.5
    (ax, ay), (bx, by), (cx, cy) = pts
    den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if abs(den) < 1e-9:
        return
    l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den
    l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den
    l3 = 1 - l1 - l2
    m = (l1 >= -0.05) & (l2 >= -0.05) & (l3 >= -0.05)
    sub = color[y0:y1, x0:x1, :3]
    sub[m] = sub[m] * (1 - strength) + np.array(rgb, np.float32) * strength


def hero_hands(color, skin_arms, rng):
    """Hænderne er kniplingshandsker (sorte); kun fingerspidserne (yderste led) er bar hud med blod."""
    x0, y0, w, h = HUD["ARMS"]
    lm = lace(h, w, 10)
    base = np.array((0.02, 0.018, 0.024), np.float32) * (0.7 + 0.6 * fbm(h, w, 30, rng, octaves=2))[..., None]
    color[y0:y0 + h, x0:x0 + w, :3] = mix(base, np.array((0.12, 0.11, 0.13), np.float32), lm * 0.8)
    hx, hy, hw, hh = HUD["HEAD"]
    skin = np.median(color[hy:hy + hh, hx:hx + hw, :3].reshape(-1, 3), axis=0)
    me = skin_arms.data
    names = {g.index: g.name for g in skin_arms.vertex_groups}
    uv = me.uv_layers.active.data
    tips = 0
    for poly in me.polygons:
        wsum = 0.0
        for vi in poly.vertices:
            for g in me.vertices[vi].groups:
                if "_03_" in names[g.group] or "_04_" in names[g.group]:
                    wsum += g.weight
        if wsum / len(poly.vertices) < 0.55:
            continue
        loops = [uv[li].uv for li in poly.loop_indices]
        for k in range(1, len(loops) - 1):
            tri = [(loops[0].x, loops[0].y), (loops[k].x, loops[k].y), (loops[k + 1].x, loops[k + 1].y)]
            paint_poly(color, tri, skin * np.array((0.95, 0.9, 0.95), np.float32))
            paint_poly(color, tri, (0.32, 0.015, 0.02), 0.55)
        tips += 1
    log(f"fingerspidser (bar hud med blod): {tips} flader")


def hero_skin(color, rng, hmap):
    """Ekstra årer, askegrå skær, porer og højdekort (til bagning) i hovedets felt."""
    x0, y0, w, h = HUD["HEAD"]
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    ridge = 1 - np.abs(2 * fbm(h, w, 9, rng, octaves=3) - 1)
    veins = smoothstep(0.9, 0.975, ridge) * smoothstep(0.35, 0.6, fbm(h, w, 4, rng))
    sub[...] = mix(sub, sub * np.array((0.6, 0.68, 0.88), np.float32), veins * 0.4)
    sub[...] = sub * np.array((0.93, 0.94, 0.98), np.float32)
    sub[...] = mix(sub, sub * np.array((0.82, 0.8, 0.9), np.float32), smoothstep(0.55, 0.8, fbm(h, w, 5, rng)) * 0.5)
    pores = smoothstep(0.72, 0.88, fbm(h, w, 190, rng, octaves=2))
    sub[...] = sub * (1 - 0.1 * pores)[..., None]
    hmap[y0:y0 + h, x0:x0 + w] += 0.0009 * veins - 0.0005 * pores + 0.00025 * (fbm(h, w, 70, rng) - 0.5)


def hero_eyes(color, glow, eyes, rng):
    """Nyt øje: blodskudt sclera, iris med striber og mørk kant, spaltepupil og glimt. Glødekortet følger irisen."""
    x0, y0, w, h = HUD["EYES"]
    fill(color, HUD["EYES"], img_array(node_image(eyes, "color")), (0, 0, 1, 1))
    sub = color[y0:y0 + h, x0:x0 + w, :3]
    orig = sub.copy()
    yy, xx = np.mgrid[0:h, 0:w]
    cx, cy, R = 0.5 * w, 0.45 * h, 0.115 * w
    dx, dy = xx + 0.5 - cx, yy + 0.5 - cy
    d = np.hypot(dx, dy) / R
    ang = np.arctan2(dy, dx)
    sclera = smoothstep(0.7, 0.82, lum(orig))
    ridge = 1 - np.abs(2 * fbm(h, w, 14, rng, octaves=3) - 1)
    veins = smoothstep(0.86, 0.96, ridge) * smoothstep(0.9, 1.9, d)
    sub[...] = mix(sub, sub * np.array((1.0, 0.8, 0.78), np.float32), sclera * 0.4)
    sub[...] = mix(sub, np.array((0.5, 0.05, 0.06), np.float32), veins * sclera * 0.7)
    mask_i = smoothstep(1.0, 0.9, d)
    stri = 0.5 + 0.5 * np.sin(ang * 26 + 3 * np.sin(ang * 5 + d * 7))
    t = smoothstep(0.25, 0.9, d)
    iris = mix(np.array((0.3, 0.012, 0.018), np.float32), np.array((0.95, 0.3, 0.05), np.float32), t) * (0.7 + 0.55 * stri)[..., None]
    iris = mix(iris, np.array((0.09, 0.004, 0.012), np.float32), smoothstep(0.76, 0.95, d) * 0.85)
    pupil = smoothstep(1.0, 0.75, (dx / (0.17 * R)) ** 2 + (dy / (0.85 * R)) ** 2)
    iris = mix(iris, np.array((0.004, 0.0, 0.0), np.float32), pupil)
    sub[...] = mix(sub, iris, mask_i)
    hl = smoothstep(0.28, 0.12, np.hypot(dx + 0.38 * R, dy - 0.42 * R) / R)
    sub[...] = mix(sub, np.array((1.0, 0.96, 0.92), np.float32), hl * 0.9)
    g = glow[y0:y0 + h, x0:x0 + w, :3]
    g[...] = np.array((1.0, 0.16, 0.05), np.float32) * ((0.25 + 0.75 * t) * (1 - pupil) * mask_i)[..., None]
    g[...] += np.array((0.05, 0.004, 0.002), np.float32) * (sclera * (1 - mask_i))[..., None]


def nail_regions(color):
    x0, y0, w, h = HUD["NAIL"]
    color[y0:y0 + h, x0:x0 + w, :3] = np.array((0.04, 0.015, 0.025), np.float32)


# --- Materialerne (hovedmodellen) ------------------------------------------------------------------------------

def hero_materials2():
    rng = np.random.default_rng(SEED)
    skin_arms = split_skin()
    color, normal, glow, head, eyes, arms, boxes = build_hud(rng)
    dcolor, dnormal, dorm, dglow, peasant = hero_dragt(rng)
    hcolor, hnormal, hair = hero_haar(rng)
    assign_hud(head, eyes, arms, boxes)
    assign_dragt(peasant)
    if skin_arms:
        uv = skin_arms.data.uv_layers.active.data
        x0, y0, w, h = DRAGT["PEASANT"]
        for loop in skin_arms.data.loops:
            s = (uv[loop.index].uv.x * ATLAS - x0) / w
            t = (uv[loop.index].uv.y * ATLAS - y0) / h
            uv[loop.index].uv = region_uv(HUD["ARMS"], s, t)
    registered_uvs()
    # Hårkortenes UV: hver tot får sit eget udsnit af totternes tekstur (rod øverst).
    cards = bpy.data.objects[PREFIX + "Haar_Kort"]
    sx0, sy0, sw, sh = HAIR_REGIONS["SHEET"]
    rr = random.Random(5)
    seg = HAIR_SEG
    uv = cards.data.uv_layers.new(name="UVMap").data
    window = {}
    for poly in cards.data.polygons:
        card, i = divmod(poly.index, seg)
        if card not in window:
            window[card] = rr.uniform(0.0, 0.55)
        u0 = window[card]
        us = [u0, u0 + 0.4, u0 + 0.4, u0]
        vs = [1 - i / seg, 1 - i / seg, 1 - (i + 1) / seg, 1 - (i + 1) / seg]
        for li, u, v in zip(poly.loop_indices, us, vs):
            uv[li].uv = ((sx0 + 1 + u * (sw - 2)) / ATLAS, (sy0 + 1 + v * (sh - 2)) / ATLAS)

    total_hi = bake_dress(dnormal, dorm)
    hmap = np.zeros((ATLAS, ATLAS), np.float32)
    hero_eyes(color, glow, eyes, rng)
    hero_skin(color, rng, hmap)
    hero_hands(color, skin_arms, rng)
    nail_regions(color)
    tx, ty, tw, th = HUD["TEETH"]
    color[ty:ty + th, tx:tx + tw, :3] = np.array((0.8, 0.75, 0.62), np.float32)
    head_ob = head_mesh()
    eyes_ob = part("Eyes")
    ep = [eyes_ob.matrix_world @ v.co for v in eyes_ob.data.vertices]
    centers = []
    for sx in (-1, 1):
        side = [p for p in ep if p.x * sx > 0]
        centers.append((sx, sum(side, Vector()) / len(side)))
    # Sunkne øjenhuler og blodtårer: mørke rande, og spor, der løber ned ad kinden.
    sockets = [c + Vector((sx * 0.003, -0.004, -0.006)) for sx, c in centers]
    paint_spots(color, face_uv_pixels(head_ob, sockets, 0.025), (0.17, 0.13, 0.2), 18, 0.55, rng, stretch=0.8)
    under = [c + Vector((sx * 0.004, -0.004, -0.016)) for sx, c in centers]
    paint_spots(color, face_uv_pixels(head_ob, under, 0.02), (0.26, 0.2, 0.28), 10, 0.5, rng, stretch=0.6)
    for k in range(4):
        tears = [c + Vector((sx * (0.005 + 0.002 * k), -0.006, -0.03 - 0.018 * k)) for sx, c in centers]
        paint_spots(color, face_uv_pixels(head_ob, tears, 0.02), (0.33, 0.015, 0.02), 3 + (3 - k) * 0.4, 0.85, rng, stretch=3.5)
    lip, _ = mouth_point()
    # Mørke læber, blod i mundvigene og ned over hagen.
    paint_spots(color, face_uv_pixels(head_ob, [lip + Vector((0, 0.004, -0.004)), lip + Vector((0, 0.004, -0.012))], 0.02),
                (0.2, 0.07, 0.11), 8, 0.85, rng, stretch=0.7)
    corners = [lip + Vector((sx * 0.02, 0.006, -0.006)) for sx in (-1, 1)]
    paint_spots(color, face_uv_pixels(head_ob, corners, 0.02), (0.38, 0.02, 0.02), 6, 0.9, rng, stretch=2.0)
    chin = [lip + Vector((sx * 0.012, 0.008, -0.03)) for sx in (-1, 0, 1)]
    paint_spots(color, face_uv_pixels(head_ob, chin, 0.02), (0.34, 0.015, 0.02), 4, 0.85, rng, stretch=3.0)
    # Ar: et over venstre kind, et gennem det ene bryn; de er hævede i højdekortet.
    sx0, c0 = centers[0]
    sx1, c1 = centers[1]
    scar1 = [c0 + Vector((sx0 * (0.018 + 0.0035 * k), -0.008, -0.012 - 0.0045 * k)) for k in range(9)]
    scar2 = [c1 + Vector((sx1 * 0.002, -0.006, 0.012 + 0.004 * k)) for k in range(6)]
    mask = np.zeros((ATLAS, ATLAS, 4), np.float32)
    for pts in (scar1, scar2):
        px = face_uv_pixels(head_ob, pts, 0.02)
        paint_spots(color, px, (0.7, 0.64, 0.68), 1.7, 0.85, rng, stretch=2.2)
        paint_spots(mask, px, (1.0, 1.0, 1.0), 1.7, 0.95, rng, stretch=2.2)
    hmap += 0.0009 * mask[..., 0]
    bake_head(normal, hmap)
    bake_hair(hnormal)

    name = "VampyrBride"
    hud = make_material(name + "_Hud", new_image(f"T_{name}_Hud", color), new_image(f"T_{name}_Hud_N", normal, True),
                        glow=new_image(f"T_{name}_Hud_E", glow), rough=0.5)
    dragt = make_material(name + "_Dragt", new_image(f"T_{name}_Dragt", dcolor), new_image(f"T_{name}_Dragt_N", dnormal, True),
                          orm=new_image(f"T_{name}_Dragt_ORM", dorm, True), glow=new_image(f"T_{name}_Dragt_E", dglow))
    haar = make_material(name + "_Haar", new_image(f"T_{name}_Haar", hcolor),
                         new_image(f"T_{name}_Haar_N", hnormal, True) if hnormal is not None else None, rough=0.5, alpha=True)
    cards.data.materials.clear()
    cards.data.materials.append(haar)
    for ob in parts():
        if ob.name in REG:
            target = {"hud": hud, "dragt": dragt, "haar": haar}[REG[ob.name][0]]
            ob.data.materials.clear()
            ob.data.materials.append(target)
            continue
        if ob is skin_arms:
            ob.data.materials.clear()
            ob.data.materials.append(hud)
            continue
        for slot in ob.material_slots:
            n = slot.material.name if slot.material else ""
            if n.startswith(("MI_Superhero", "MI_Regular", "MI_Eyes")):
                slot.material = hud
            elif n.startswith("MI_Peasant"):
                slot.material = dragt
            elif n.startswith("MI_Hair"):
                slot.material = haar
    if "--dump" in ARGV:
        out_dir = ARGV[ARGV.index("--dump") + 1]
        for img in (dragt, hud, haar):
            for node in img.node_tree.nodes:
                if node.type == "TEX_IMAGE" and node.image:
                    node.image.filepath_raw = os.path.join(out_dir, node.image.name + ".png")
                    node.image.file_format = "PNG"
                    node.image.save()
    used = sorted({s.material.name for o in parts() for s in o.material_slots if s.material})
    log(f"fase 2: materialer {used}, høj-poly til bagning ca. {total_hi} trekanter")


def hero_main():
    open_base()
    for key in ("Kappe", "Pung"):
        remove(key)
    for o in parts():
        o.name = PREFIX + o.name[3:] if o.name[:3] in ("HM_", "HF_") else o.name
    pale_skin()
    red_eyes()
    pointed_ears()
    fangs()
    hero_outfit()
    if FASE >= 2:
        nails()
        hero_materials2()
    arm().data.pose_position = "POSE"
    bpy.context.view_layer.update()
    tris = 0
    for o in parts():
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts())} dele, ca. {tris} trekanter, materialer: {sorted({m.name for o in parts() for m in o.data.materials if m})}")
    if SAVE:
        out = os.path.join(MONSTERS, MODEL + ".blend")
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")
    if POSE:
        apply_pose()
    if RENDER:
        hero_render(RENDER)


hero_main()

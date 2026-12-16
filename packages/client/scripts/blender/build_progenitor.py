"""Bygger Stamfaderen (Vrad den Første, elite-bossen i fangekælderens krypt) ud fra grundfilens Superhero-krop.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_progenitor.py
og bind, eksportér, test og pak bagefter (uden --rebind):
    blender -b packages/client/art/monsters/progenitor.blend -P packages/client/scripts/blender/bind_and_export.py

Valgfrit efter "--":
    --fase 1       grov form i flade farver (standard fase 2: malede teksturer og præcis 3 materialer)
    --render F     gem et ark (forfra, skråt, fra siden, bagfra) som F_progenitor.png og hovedet som F_progenitor_hoved.png
    --pose P       stil figuren i en positur før billederne (skridt eller slag); gemmes ikke
    --no-save      gem ikke art/monsters/progenitor.blend

Den ældste vampyr: skaldet og udtæret, højt kranie, krum næse, flagermusører, to lange gnavertænder midt i
munden, lange fingre med klør og et ligklæde i laser. Kroppen formes om punkt for punkt (warp); skelettet og
kroppens vægte røres ikke, så alle animationer passer. Stoffet er skåret i strimler, der følger lårene.
"""

import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from monster_kit import *  # noqa: E402,F403

SEED = 1


# Teksturfelter (x, y, bredde, højde) i pixels i to atlas på 1024 px: huden og klædet.
H_BODY = (0, 0, 864, 864)
H_EAR = ((0, 864, 400, 160), (400, 864, 400, 160))     # udvendig, indvendig
H_CLAW, H_TOOTH = (864, 0, 160, 300), (864, 300, 160, 200)
OUTER_N, INNER_N = 13, 11
K_OUTER, K_INNER, K_SHELL = (0, 0, 1024, 320), (0, 320, 1024, 224), (0, 544, 1024, 256)
K_SLEEVE = {"l": (0, 800, 400, 224), "r": (400, 800, 200, 224)}
K_COWL, K_ROPE = (600, 800, 360, 224), (960, 800, 64, 224)


# --- Kroppen: udtæret, krum og med lange arme ------------------------------------

# Tykkelse omkring hver knogle: (på tværs, frem/tilbage).
THICK = {
    "pelvis": (0.84, 0.82), "spine_01": (0.74, 0.76), "spine_02": (0.76, 0.8), "spine_03": (0.84, 0.82),
    "neck_01": (0.74, 0.78), "clavicle": (0.82, 0.8), "upperarm": (0.62, 0.62), "lowerarm": (0.66, 0.66),
    "hand": (0.9, 0.9), "thumb": (0.8, 0.8), "index": (0.8, 0.8), "middle": (0.8, 0.8), "ring": (0.8, 0.8),
    "pinky": (0.8, 0.8), "thigh": (0.66, 0.68), "calf": (0.68, 0.68), "foot": (0.86, 0.95), "ball": (0.86, 1.0),
}
ARM_K, FINGER_K, THUMB_K = 0.1, 0.55, 0.3   # hvor meget længere arme, fingre og tommel gøres
LEAN, DROP = 0.11, 0.04                     # overkroppen frem og ned, målt ved hovedet


def thin(p, bone):
    k = THICK.get(bone.split("_")[0]) if bone not in THICK else THICK[bone]
    if not k:
        return p.copy()
    h, t = bone_world(bone)
    d = t - h
    s = max(0.0, min(1.0, (p - h).dot(d) / max(d.length_squared, 1e-9)))
    axis = h + d * s
    r = p - axis
    if bone.startswith(("pelvis", "spine", "neck")):
        return axis + Vector((r.x * k[0], r.y * k[1], r.z))
    # Kun tværs på knoglen, så leddene ikke trækkes sammen på langs.
    u = d.normalized()
    along = u * r.dot(u)
    return axis + along + (r - along) * k[0]


def head_shape(p):
    """Højt, smalt kranie, indfaldne kinder, kraftig pande, lang og krum næse og spids hage."""
    q = p.copy()
    front = smooth01(0.0, -0.05, p.y)
    crown = max(0.0, (p.z - 1.715) / 0.095)
    q.z += 0.062 * crown
    q.y += 0.02 * crown
    q.x *= 1 - 0.1 * bump(p.z, 1.725, 0.02) * front + 0.05 * smooth01(1.74, 1.78, p.z)
    cheek = bump(p.z, 1.643, 0.02) * front * smooth01(0.02, 0.045, abs(p.x))
    q.x *= 1 - 0.2 * cheek
    q.y += 0.01 * cheek
    q.y -= 0.011 * bump(p.z, 1.724, 0.01) * smooth01(-0.05, -0.08, p.y) * smooth01(0.065, 0.05, abs(p.x))
    low = smooth01(1.668, 1.6, p.z)
    q.z -= 0.028 * low * front
    q.x *= 1 - 0.16 * low * front
    nose = smooth01(0.024, 0.004, abs(p.x)) * smooth01(-0.085, -0.115, p.y) * smooth01(1.635, 1.65, p.z) * smooth01(1.705, 1.68, p.z)
    q.y -= 0.013 * nose + 0.005 * nose * bump(p.z, 1.675, 0.012)
    q.z -= 0.012 * nose * smooth01(1.685, 1.655, p.z)
    return q


def warp(p, ws):
    """Et punkt på grundkroppen med vægtene ws -> samme punkt på Stamfaderen."""
    total = sum(ws.values()) or 1.0
    q = Vector()
    for bone, w in ws.items():
        part = bone.split("_")[0]
        r = head_shape(p) if bone == "Head" else thin(p, bone)
        if part in FINGERS:
            h = bone_world(f"{part}_01_{bone[-1]}")[0]
            u = (bone_world(f"{part}_03_{bone[-1]}")[1] - h).normalized()
            r += u * max(0.0, (r - h).dot(u)) * (THUMB_K if part == "thumb" else FINGER_K)
        if part in FINGERS + ("upperarm", "lowerarm", "hand"):
            sh = bone_world(f"upperarm_{bone[-1]}")[0]
            u = (bone_world(f"lowerarm_{bone[-1]}")[1] - sh).normalized()
            r += u * max(0.0, (r - sh).dot(u)) * ARM_K
        q += r * (w / total)
    lean = smooth01(1.0, 1.7, p.z)
    # Spidse, løftede skuldre og en krum ryg.
    hump = bump(p.z, 1.46, 0.09) * smooth01(0.0, 0.1, p.y) * smooth01(0.24, 0.12, abs(p.x))
    q += Vector((0, -LEAN * lean + 0.03 * hump, -DROP * lean))
    return q


def shape_body(body, eyes):
    mw, inv = body.matrix_world, body.matrix_world.inverted()
    for v, ws in zip(body.data.vertices, weights_of(body)):
        v.co = inv @ warp(mw @ v.co, ws)
    body.data.update()
    relax(body, lambda p: smooth01(1.4, 1.45, p.z) * smooth01(1.59, 1.55, p.z), 6)
    mw, inv = eyes.matrix_world, eyes.matrix_world.inverted()
    for v in eyes.data.vertices:
        v.co = inv @ (warp(mw @ v.co, {"Head": 1.0}))
    eyes.data.update()


# --- Hoved og hænder --------------------------------------------------------------


def ears(mat):
    """Store, skålformede flagermusører med takket bagkant: en udvendig og en indvendig flade."""
    b = Builder()
    rows, cols = 9, 6
    for sx in (-1, 1):
        base = warp(Vector((sx * 0.074, 0.012, 1.675)), HEAD)
        up = Vector((sx * 0.42, 0.3, 1.0)).normalized()
        back = Vector((sx * 0.75, 0.65, -0.2))
        back = (back - up * back.dot(up)).normalized()
        out = up.cross(back).normalized() * (1 if up.cross(back).x * sx > 0 else -1)
        for inner in (0, 1):
            pts = []
            for r in range(rows + 1):
                t = r / rows
                width = 0.04 * min(1.0, 0.5 + 2.0 * t) * (1 - t) ** 0.75
                row = []
                for c in range(cols + 1):
                    s = -1 + 2 * c / cols
                    notch = -0.008 * (r % 3 == 1) * (c == cols)
                    p = base + up * (-0.012 + 0.175 * t) + back * ((s + 0.6) * (width + notch * math.sin(math.pi * t)) + 0.012 * t * t)
                    p += out * (0.02 * s * s * (1 - 0.5 * t) + 0.008 - inner * 0.004 * math.sin(math.pi * t))
                    row.append(p)
                pts.append(row)
            v, f = grid(pts)
            b.add(v, f, HEAD, grid_uvs(pts, H_EAR[inner], swap=True))
    return b.build("Oerer", mat)


def mouth(body):
    """Forreste punkt på overlæben (den formede krop), lige over mundspalten."""
    z = warp(Vector((0, -0.11, 1.633)), HEAD).z
    pts = [body.matrix_world @ v.co for v in body.data.vertices]
    near = [p for p in pts if abs(p.z - z) < 0.006 and abs(p.x) < 0.02]
    return min(near, key=lambda p: p.y)


def teeth(mat, body):
    """To lange gnavertænder midt for og en kort hjørnetand på hver side."""
    lip = mouth(body)
    b = Builder()
    for x, length, r in ((0.0055, 0.034, 0.0048), (0.017, 0.012, 0.0032)):
        for sx in (-1, 1):
            p = lip + Vector((sx * x - lip.x, 0.005 + x * 0.3, 0.001))
            path = [p, p + Vector((0, -0.003, -length * 0.55)), p + Vector((-sx * 0.001, 0.0, -length))]
            v, f = spike(path, [r, r * 0.8], sides=5)
            b.add(v, f, HEAD, spike_uvs([0, 0], 5, H_TOOTH))
    return b.build("Taender", mat, smooth=False)


def claws(mat, body):
    """Lange, krumme klør på fingrene og korte på tæerne; hver følger sin knogle."""
    b = Builder()
    skin = [(body.matrix_world @ v.co, max(w, key=w.get, default="")) for v, w in zip(body.data.vertices, weights_of(body))]
    for side in ("l", "r"):
        for finger in FINGERS:
            bone = f"{finger}_03_{side}"
            ws = {bone: 1.0}
            h, t = bone_world(bone)
            leaf = bone_world(f"{finger}_04_leaf_{side}")[1]
            d = (warp(leaf, ws) - warp(h, ws)).normalized()
            # Spidsen af fingeren måles på den formede krop, så kloen altid sidder fast.
            own = [p for p, bn in skin if bn in (bone, f"{finger}_04_leaf_{side}")]
            far = max(p.dot(d) for p in own)
            end = [p for p in own if p.dot(d) > far - 0.012]
            tip = sum(end, Vector()) / len(end)
            curl = Vector((0, 0, -1)) - d * d.z * -1
            n = 0.06 if finger == "thumb" else 0.085
            path = [tip - d * 0.012, tip + d * n * 0.35, tip + d * n * 0.7 + curl * n * 0.08, tip + d * n + curl * n * 0.28]
            v, f = spike(path, [0.0072, 0.0062, 0.004])
            b.add(v, f, ws, spike_uvs([0, 0, 0], 6, H_CLAW))
        for dx in (-0.03, -0.012, 0.006, 0.024):
            p = warp(Vector((bone_world(f"ball_{side}")[0].x + dx, -0.12, 0.022)), {f"ball_{side}": 1.0})
            path = [p, p + Vector((0, -0.022, 0.002)), p + Vector((0, -0.045, -0.014))]
            v, f = spike(path, [0.008, 0.006], sides=5)
            b.add(v, f, {f"ball_{side}": 1.0}, spike_uvs([0, 0], 5, H_CLAW))
    return b.build("Kloer", mat)


def eye_glow(eyes, mat):
    eyes.name = eyes.data.name = "Oejne"
    decimate(eyes, 0.4)
    eyes.data.materials.clear()
    eyes.data.materials.append(mat)


# --- Ligklædet --------------------------------------------------------------------

def tear(x, y, z):
    """Afstanden (m) ind i stoffet fra flængens kant: skråt over brystet og højre skulder (-X); negativ i hullet."""
    jag = 0.014 * np.sin(47 * x + 31 * z) + 0.01 * np.sin(83 * z - 59 * x)
    chest = np.maximum(np.maximum((1.2 + 0.75 * (x + 0.05) - z) * 0.8 + jag, x - 0.16 + jag), (y + 0.0) * 1.0)
    shoulder = np.maximum(x + 0.12 + jag, 1.36 + jag - z)
    return np.minimum(chest, shoulder)


def shroud_top(body, mat):
    """Overdelen: en skal af kroppens flade, flået op over brystet og ned over højre skulder."""
    ob = body.copy()
    ob.data = body.data.copy()
    bpy.context.scene.collection.objects.link(ob)
    ob.name = ob.data.name = "Ligklaede_Overdel"
    ws = weights_of(body)
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bm.normal_update()
    mw = ob.matrix_world

    def keep(f):
        c = mw @ f.calc_center_median()
        if not all(max(ws[v.index], key=ws[v.index].get, default="").startswith(("pelvis", "thigh", "spine", "clavicle", "upperarm", "neck"))
                   for v in f.verts):
            return False
        if c.z < 0.97 or c.z > 1.5 or abs(c.x) > 0.29:
            return False
        # I fase 2 klippes den fine, flossede kant af teksturens alfa; nettet går derfor lidt længere ud.
        return tear(c.x, c.y, c.z) > (0.0 if FASE == 1 else -0.03)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if not keep(f)], context="FACES")
    for v in bm.verts:
        v.co += v.normal * 0.014
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    return ob


WAIST_Y = 0.01


def shroud_skirt(mat, mat_dark, surf):
    """Nederdelen: to lag strimler, der hver ender i en flosset spids; det inderste lag er længst og mørkest."""
    rng = random.Random(SEED)
    out = []
    top = 1.05
    for name, n, region, margin, low, high, m in (("Ligklaede_Inder", INNER_N, K_INNER, 0.016, 0.1, 0.34, mat_dark),
                                          ("Ligklaede_Yder", OUTER_N, K_OUTER, 0.036, 0.24, 0.62, mat)):
        b = Builder()
        for k in range(n):
            mid = 2 * math.pi * (k + rng.uniform(-0.15, 0.15)) / n
            half = math.pi / n * rng.uniform(1.25, 1.6)
            bottom = rng.uniform(low, high)
            twist = rng.uniform(-0.12, 0.12)
            rows, cols = 10, 4
            pts = []
            for r in range(rows + 1):
                t = r / rows
                z = top + (bottom - top) * t
                fall = (top - z) / (top - 0.1)
                # Hofterne bredest ved 0,95; derfra falder stoffet næsten lodret og lidt ud.
                hip = smooth01(1.05, 0.9, z)
                rx = 0.168 + margin + 0.04 * fall
                ry = 0.118 + margin + 0.06 * fall
                w = half * (1.0 if t < 0.55 else 1 - 0.6 * ((t - 0.55) / 0.45) ** 1.4)
                row = []
                for c in range(cols + 1):
                    s = -1 + 2 * c / cols
                    a = mid + twist * t + s * w
                    fold = 1 + 0.09 * fall * math.sin(a * 9 + k)
                    zz = z + (0.03 * math.sin(c * 2.6 + k) if 0 < r else 0) * t
                    waist = surf.radius(a, 1.05, WAIST_Y) + margin
                    wide = 1 / math.hypot(math.sin(a) / rx, math.cos(a) / ry)
                    rad = (waist * (1 - hip) + max(wide, waist) * hip) * fold
                    row.append(Vector((math.sin(a) * rad, WAIST_Y - math.cos(a) * rad, zz)))
                pts.append(row)
            v, f = grid(pts)
            b.add(v, f, leg_weights(0.98, 0.1), grid_uvs(pts, column(region, k, n)))
        out.append(b.build(name, m, recalc=False))
    return out


def shroud_belt(mat, surf):
    """Snoet reb om livet, hvor over- og nederdel mødes."""
    b = Builder()
    seg, sides = 28, 5
    rings = []
    for i in range(seg + 1):
        a = 2 * math.pi * i / seg
        d = Vector((math.sin(a), -math.cos(a), 0))
        c = Vector((0, WAIST_Y, 1.045 + 0.006 * math.sin(3 * a))) + d * (surf.radius(a, 1.045, WAIST_Y) + 0.032)
        rings.append([c + (d * math.cos(2 * math.pi * j / sides) + Vector((0, 0, 1)) * math.sin(2 * math.pi * j / sides)) * 0.013
                      for j in range(sides + 1)])
    v, f = grid(rings)
    b.add(v, f, {"pelvis": 0.5, "spine_01": 0.5}, [region_uv(K_ROPE, j / sides, i * 8 / seg % 1.0) for i in range(seg + 1) for j in range(sides + 1)])
    return b.build("Reb", mat)


def shroud_sleeves(mat):
    """Laset ærme, der hænger tungt ned under underarmen (venstre er længst; højre, sværdarmen, er kort)."""
    b = Builder()
    for side, end, hang in (("l", 0.8, 0.26), ("r", 0.35, 0.1)):
        sh, el = bone_world(f"upperarm_{side}")
        wr = bone_world(f"lowerarm_{side}")[1]
        rows, cols = 9, 12
        pts, span = [], (el - sh).length + (wr - el).length * end
        for r in range(rows + 1):
            t = r / rows
            start = -0.05 if side == "l" else 0.07
            d = start + (span - start) * t
            ua = (el - sh).length
            bone = f"upperarm_{side}" if d < ua else f"lowerarm_{side}"
            c = sh + (el - sh) * (d / ua) if d < ua else el.lerp(wr, (d - ua) / (wr - el).length)
            c = warp(c, {bone: 1.0})
            axis = (wr - sh).normalized()
            u = Vector((0, 1, 0))
            w = axis.cross(u).normalized()
            w = w if w.z > 0 else -w
            rad = 0.064 + 0.006 * t
            row = []
            for k in range(cols + 1):
                a = 2 * math.pi * k / cols
                p = c + (u * math.cos(a) + w * math.sin(a)) * rad
                below = max(0.0, -math.sin(a))
                p.z -= below ** 1.5 * hang * smooth01(0.35, 1.0, t) * (1 + 0.25 * math.sin(k * 2.4))
                if r == rows or (r == 0 and side == "r"):
                    p += axis * 0.02 * math.sin(k * 2.9)
                row.append(p)
            pts.append(row)
        v, f = grid(pts)
        ua = (el - sh).length

        def w(p, side=side, sh=sh, axis=(wr - sh).normalized(), ua=ua):
            t = smooth01(ua - 0.05, ua + 0.07, (p - sh).dot(axis) / (1 + ARM_K))
            return {f"upperarm_{side}": 1 - t, f"lowerarm_{side}": t}
        b.add(v, f, w, grid_uvs(pts, K_SLEEVE[side]))
    return b.build("Ligklaede_Aermer", mat, recalc=False)


def shroud_cowl(mat, near, surf):
    """Ligklædets halslinning: foldet stof lagt hen over skuldrene, højest i nakken og laset forneden."""
    b = Builder()
    rows, cols = 7, 26
    pts = []
    cy = -0.03
    for r in range(rows + 1):
        t = r / rows
        row = []
        for c in range(cols + 1):
            a = 2 * math.pi * c / cols            # 0 er fortil
            back = 0.5 - 0.5 * math.cos(a)
            rx, ry = 0.078 + 0.125 * t, 0.075 + (0.05 + 0.03 * back) * t
            if r == rows:
                rx, ry = rx + 0.02 * math.sin(c * 2.9), ry + 0.015 * math.sin(c * 2.2)
            x, y = math.sin(a) * rx, cy + 0.03 * back - math.cos(a) * ry
            z = surf.top(x, y, 1.49 + 0.07 * back)
            z = 1.36 if z is None else min(max(z, 1.36), 1.465 + 0.05 * back)
            fold = 0.011 * math.sin(a * 5 + 9 * t)
            row.append(Vector((x, y - 0.02 * (1 - back), z + 0.024 + fold + 0.035 * (1 - t) ** 2 * (0.4 + back))))
        row[-1] = row[0].copy()
        pts.append(row)
    v, f = grid(pts)
    # Spejlet rundt (bagpå 0, fortil 1), så der ikke er nogen søm midt på brystet.
    b.add(v, f, near, [region_uv(K_COWL, abs(2 * c / cols - 1), r / rows)
                       for r in range(rows + 1) for c in range(cols + 1)])
    ob = b.build("Ligklaede_Hals", mat, recalc=False)
    relax(ob, lambda p: 1.0, 2)
    return ob


# --- Fase 2: malede teksturer og præcis 3 materialer ---------------------------------
# Huden males i 3D: hver pixel i atlasset får sin plads på kroppen (raster), så årer, ribben og øjenhuler
# ligger rigtigt og ikke får sømme. Klædet er vævet tråd for tråd; alfa giver trævler, flænger og huller.
# Alt tilfældigt kommer fra SEED, så scriptet giver det samme hver gang.


def paint_skin(body, eyes, lip, images):
    body_uvs(body, H_BODY)
    geo, hit, _ = raster(body, vertex_props(body))
    ys, xs = np.nonzero(hit)
    g = geo[ys, xs]
    p, n, cav = g[:, :3], g[:, 3:6], g[:, 6]
    x, y, z = p.T
    ax, front = np.abs(x), smoothstep(0.1, -0.4, n[:, 1])
    us, vs = (xs + 0.5) / H_BODY[2], (ys + 0.5) / H_BODY[3]

    blot, fine = noise3(p, 9), noise3(p, 60, 3, 5.0)
    col = mix((0.40, 0.385, 0.33), (0.50, 0.485, 0.425), fine)
    col = mix(col, (0.30, 0.27, 0.31), smoothstep(0.5, 0.75, blot) * 0.55)                # blågrå ligpletter
    col = mix(col, (0.46, 0.40, 0.25), smoothstep(0.55, 0.8, noise3(p, 6, 2, 9.0)) * 0.4)  # gulnet
    lum = sample_image(images["color"], us, vs) @ np.array((0.3, 0.59, 0.11), np.float32)
    col *= np.clip(0.62 + 0.38 * lum / max(float(np.percentile(lum, 70)), 1e-3), 0.5, 1.15)[:, None]
    col *= (1 - 0.45 * smoothstep(0.03, 0.22, cav))[:, None]

    # Årer: tynde rygge i forvredet støj, tydeligst ved tindinger, hals, underarme, hænder og fødder.
    warp3 = p + 0.02 * np.stack([noise3(p, 22, 2, o) - 0.5 for o in (1.0, 2.0, 3.0)], -1)
    ridge = np.maximum(1 - np.abs(2 * noise3(warp3, 30, 2, 31.0) - 1), 0.985 * (1 - np.abs(2 * noise3(warp3, 52, 2, 37.0) - 1)))
    place = np.maximum.reduce([smoothstep(1.72, 1.78, z), smoothstep(1.46, 1.5, z) * smoothstep(1.62, 1.57, z),
                               smoothstep(0.3, 0.45, ax), smoothstep(0.35, 0.15, z), np.full_like(z, 0.25)])
    vein = smoothstep(0.95, 0.995, ridge) * place * smoothstep(0.35, 0.6, noise3(p, 12, 2, 44.0))
    col = mix(col, (0.20, 0.18, 0.25), vein * 0.55)

    # Ribben og brystben: mørke render mellem buer, der falder udad.
    torso = smoothstep(0.21, 0.17, ax) * smoothstep(1.12, 1.17, z) * smoothstep(1.4, 1.34, z)
    rib = 0.5 + 0.5 * np.sin(2 * math.pi * (z + 0.32 * ax) / 0.037)
    ribs = torso * smoothstep(0.018, 0.04, ax)
    col *= (1 - 0.5 * ribs * (1 - rib) ** 1.5)[:, None]
    col *= (1 - 0.25 * torso * np.exp(-(ax / 0.012) ** 2) * front)[:, None]

    # Ansigtet: mørke øjenhuler, indfaldne kinder, sorte læber og gammelt blod ned over hagen.
    socket = np.zeros(len(p), np.float32)
    for c in eye_centers(eyes).values():
        d2 = ((x - c.x) / 0.024) ** 2 + ((z - c.z - 0.001) / 0.019) ** 2 + ((y - c.y) / 0.045) ** 2
        socket = np.maximum(socket, np.exp(-d2 ** 1.4))
    col = mix(col, (0.075, 0.04, 0.05), socket * 0.9)
    cheek = np.exp(-((ax - 0.055) / 0.018) ** 2 - ((z - lip.z - 0.022) / 0.022) ** 2) * smoothstep(0.02, -0.03, y)
    col *= (1 - 0.4 * cheek)[:, None]
    mouth_d = np.exp(-(x / 0.024) ** 4 - ((z - lip.z + 0.012) / 0.011) ** 2) * smoothstep(lip.y + 0.05, lip.y + 0.03, y)
    col = mix(col, (0.10, 0.035, 0.04), mouth_d * 0.85)
    drip = noise3(np.stack([x * 150, np.zeros_like(x), z * 7], -1), 1.0, 2, 3.0)
    below = smoothstep(lip.z + 0.0, lip.z - 0.015, z) * smoothstep(1.2, 1.42, z)
    blood = below * smoothstep(0.05, 0.02, ax) * smoothstep(0.54, 0.64, drip + 0.05 * np.exp(-((z - lip.z) / 0.02) ** 2)) * front
    col = mix(col, (0.12, 0.014, 0.012), blood * 0.8)

    # Fingre og tæer er sorte af koldbrand, fødderne snavsede.
    rot = np.maximum(smoothstep(0.62, 0.8, ax + 0.08 * (blot - 0.5)), smoothstep(0.14, 0.02, z + 0.05 * (blot - 0.5)) * 0.75)
    col = mix(col, (0.075, 0.062, 0.06), rot * 0.85)

    color = np.full((ATLAS, ATLAS, 3), (0.35, 0.33, 0.29), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)
    color[ys, xs] = col
    height[ys, xs] = ribs * rib * 2.2 + vein * 0.8 + fine * 1.1 + noise3(p, 130, 2, 2.0) * 0.5
    base = np.zeros((ATLAS, ATLAS, 2), np.float32)
    base[ys, xs] = (sample_image(images["normal"], us, vs)[:, :2] * 2 - 1) * 0.9

    def put(region, rgb, hgt):
        rx, ry, rw, rh = region
        color[ry:ry + rh, rx:rx + rw], height[ry:ry + rh, rx:rx + rw] = rgb, hgt

    # Ørerne: tynd, rødlig hinde indvendig med årer fra roden (venstre ende af feltet).
    for k, region in enumerate(H_EAR):
        _, _, w, h = region
        t = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
        e = np.linspace(-1, 1, h)[:, None] + np.zeros((1, w))
        nn = noise2(h, w, 8, 14, 3, 40.0 + k)
        c = mix((0.40, 0.37, 0.32), (0.31, 0.17, 0.15) if k else (0.34, 0.29, 0.28), smoothstep(0.2, 0.8, nn + 0.25 * t))
        v = smoothstep(0.9, 0.98, 1 - np.abs(2 * noise2(h, w, 9, 4, 2, 50.0 + k) - 1))
        c = mix(c, (0.16, 0.05, 0.07), v * 0.7)
        c *= (0.55 + 0.45 * smoothstep(0.0, 0.3, t))[..., None] if k else 1.0
        c = mix(c, (0.15, 0.10, 0.09), smoothstep(0.8, 1.0, np.abs(e)) * 0.6)
        put(region, c, nn + v)
    for region, root, tip in ((H_CLAW, (0.075, 0.06, 0.05), (0.21, 0.17, 0.12)), (H_TOOTH, (0.27, 0.20, 0.13), (0.60, 0.55, 0.42))):
        _, _, w, h = region
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        nn = noise2(h, w, 3, 22, 3, 60.0)
        c = mix(root, tip, smoothstep(0.0, 0.8, t + 0.3 * (nn - 0.5)))
        if region == H_TOOTH:
            c = mix(c, (0.16, 0.015, 0.012), smoothstep(0.5, 0.7, nn) * 0.5)
        put(region, c, nn)
    return new_image("T_Stamfader_Hud", color), new_image("T_Stamfader_Hud_N", normal_map(height, 0.55, base), noncolor=True)


LINEN, LINEN_OLD = (0.52, 0.485, 0.40), (0.33, 0.295, 0.23)
GRIME, MOULD, OLD_BLOOD = (0.062, 0.048, 0.037), (0.125, 0.13, 0.085), (0.085, 0.012, 0.010)


def weave(h, w, rng, offset, fx, fy):
    """Groft lærred: tråde på 2 px i begge retninger, folder på langs og pletter. Giver (farve, højde, pletter)."""
    warp_t = np.repeat(rng.random((1, w // 2 + 1)), 2, 1)[:, :w]
    weft_t = np.repeat(rng.random((h // 2 + 1, 1)), 2, 0)[:h]
    ys, xs = np.mgrid[0:h, 0:w]
    over = ((ys // 2 + xs // 2) % 2).astype(np.float32)
    thread = np.where(over > 0, warp_t, weft_t) * 0.7 + over * 0.3
    stain = noise2(h, w, fy, fx, 4, offset)
    folds = noise2(h, w, fy * 0.5, fx * 4, 2, offset + 7)
    c = mix(LINEN_OLD, LINEN, smoothstep(0.25, 0.75, stain)) * (0.72 + 0.4 * thread)[..., None]
    c *= (0.6 + 0.6 * smoothstep(0.25, 0.75, folds))[..., None]
    c = mix(c, MOULD, smoothstep(0.58, 0.72, noise2(h, w, fy * 2, fx * 2, 3, offset + 13)) * 0.5)
    return c, thread * 0.5 + folds * 5.0, stain


def fray(h, w, rng, depth, offset):
    """Hvor langt ned (0-1) hver lodret tråd når: store takker og enkelte løse tråde."""
    big = noise2(1, w, 1, max(w / 24, 2), 2, offset)[0]
    thread = np.repeat(rng.random(w // 2 + 1), 2)[:w]
    return 1 - depth * (0.75 * big + 0.45 * thread ** 2)


def paint_cloth(shell):
    rng = np.random.default_rng(SEED)
    color = np.full((ATLAS, ATLAS, 3), LINEN_OLD, np.float32)
    alpha = np.ones((ATLAS, ATLAS), np.float32)
    height = np.zeros((ATLAS, ATLAS), np.float32)

    def put(region, c, a, hgt):
        x, y, w, h = region
        color[y:y + h, x:x + w], alpha[y:y + h, x:x + w], height[y:y + h, x:x + w] = c, a, hgt

    def piece(region, offset, depth, sides=0.0, dark=0.0, holes=0.0, blood=None, top_fray=0.0, fx=2.0, fy=4.0):
        _, _, w, h = region
        c, hgt, stain = weave(h, w, rng, offset, fx, fy)
        t = np.linspace(0, 1, h)[:, None] + np.zeros((1, w))
        s = np.linspace(0, 1, w)[None, :] + np.zeros((h, 1))
        c = mix(c, GRIME, np.clip(dark + smoothstep(0.45, 1.1, t + 0.6 * (stain - 0.5)) * 0.8, 0, 0.92))
        if blood is not None:
            m = smoothstep(0.5, 0.62, noise2(h, w, fy * 1.3, fx * 1.6, 4, offset + 21) + blood(s, t))
            c = mix(c, OLD_BLOOD, m * 0.85)
        a = (t < fray(h, w, rng, depth, offset + 3)[None, :]).astype(np.float32)
        if top_fray:
            a *= t > 1 - fray(h, w, rng, top_fray, offset + 4)[None, :]
        if sides:
            # Siderne flosser mere og mere nedad.
            edge = np.minimum(s, 1 - s)
            a *= edge > sides * smoothstep(0.3, 0.9, t) * noise2(h, w, 16, 2, 3, offset + 5)
        if holes:
            hole = noise2(h, w, fy * 3.2, fx * 2.2, 3, offset + 9) + holes * t
            rim = smoothstep(0.70, 0.80, hole)
            c = mix(c, GRIME, rim * 0.6)
            a *= hole < 0.80
        put(region, c, attached(a, h // 3 if top_fray else 0), hgt)

    for k in range(OUTER_N):
        piece(column(K_OUTER, k, OUTER_N), 100 + 11 * k, 0.22, sides=0.28, holes=0.16, fx=1.2, fy=6,
              blood=lambda s, t: -0.12 * t - 0.04)
    for k in range(INNER_N):
        piece(column(K_INNER, k, INNER_N), 300 + 11 * k, 0.25, sides=0.28, dark=0.5, holes=0.18, fx=1.4, fy=6)
    piece(K_SLEEVE["l"], 500, 0.2, holes=0.17, fx=5, fy=4, blood=lambda s, t: 0.12 * t - 0.12)
    piece(K_SLEEVE["r"], 520, 0.3, holes=0.15, top_fray=0.14, fx=4, fy=2.5, blood=lambda s, t: 0.15 * t - 0.1)
    # Halslinningen: fortil er s = 1; dér er blodet løbet ned.
    piece(K_COWL, 540, 0.28, holes=0.08, fx=4, fy=2, blood=lambda s, t: 0.28 * np.exp(-((1 - s) / 0.14) ** 2) - 0.14)
    _, _, w, h = K_ROPE
    ys, xs = np.mgrid[0:h, 0:w]
    strand = 0.5 + 0.5 * np.sin(2 * math.pi * (ys / 28 + xs / w * 2))
    put(K_ROPE, mix((0.05, 0.036, 0.025), (0.24, 0.18, 0.11), strand * 0.8) * (0.7 + 0.6 * rng.random((h, w, 1))), 1.0, strand * 6)

    # Overdelen: UV rundt om kroppen; flængens kant og blodet beregnes fra pladsen på kroppen.
    me = shell.data
    for layer in [l for l in me.uv_layers if l != me.uv_layers.active]:
        me.uv_layers.remove(layer)
    me.uv_layers.active.name = "UVMap"
    uv = me.uv_layers.active.data
    co = [shell.matrix_world @ v.co for v in me.vertices]
    for poly in me.polygons:
        a = [math.atan2(co[me.loops[li].vertex_index].x, -co[me.loops[li].vertex_index].y) / (2 * math.pi) + 0.5 for li in poly.loop_indices]
        wrap = max(a) - min(a) > 0.5
        for li, u in zip(poly.loop_indices, a):
            u += 1.0 if wrap and u < 0.5 else 0.0
            # 0-1 rundt fylder 94 %, så flader over sømmen bagpå bliver inden for feltet.
            uv[li].uv = region_uv(K_SHELL, min(0.94 * u, 1.0), min(max((co[me.loops[li].vertex_index].z - 0.94) / 0.6, 0), 1))
    geo, hit, _ = raster(shell, np.array([tuple(c) for c in co], np.float32))
    x0, y0, w, h = K_SHELL
    c, hgt, stain = weave(h, w, rng, 560, 9, 4)
    pos, on = geo[y0:y0 + h, x0:x0 + w], hit[y0:y0 + h, x0:x0 + w]
    px, py, pz = pos[..., 0], pos[..., 1], pos[..., 2]
    thread = noise2(h, w, 100, 400, 1, 570)
    inside = tear(px, py, pz) - 0.022 * thread + 0.004
    a = np.where(on, inside > 0, True).astype(np.float32)
    hole = noise2(h, w, 8, 26, 3, 575)
    a *= hole < 0.80
    c = mix(c, GRIME, np.maximum(smoothstep(0.03, 0.0, inside) * on, smoothstep(0.7, 0.8, hole)) * 0.6)
    c = mix(c, GRIME, smoothstep(0.4, 0.8, stain) * 0.35)
    run = noise2(h, w, 5, 60, 3, 580) + 0.2 * np.exp(-(px / 0.08) ** 2) * (py < 0) - 0.15
    c = mix(c, OLD_BLOOD, smoothstep(0.5, 0.62, run) * 0.8 * on)
    put(K_SHELL, c, a, hgt)
    return (new_image("T_Stamfader_Klaede", color, alpha),
            new_image("T_Stamfader_Klaede_N", normal_map(height, 0.5), noncolor=True))


def paint_eyes(eyes, res=256):
    """Sort øje med en smal, blodrød iris, der gløder, og en lille pupil."""
    centers = eye_centers(eyes)
    me = eyes.data
    for layer in list(me.uv_layers)[1:]:
        me.uv_layers.remove(layer)
    me.uv_layers[0].name = "UVMap"
    for loop in me.loops:
        p = eyes.matrix_world @ me.vertices[loop.vertex_index].co
        c = centers[1 if p.x > 0 else -1]
        me.uv_layers[0].data[loop.index].uv = [min(max(0.5 + d / 0.036, 0), 1) for d in (p.x - c.x, p.z - c.z)]
    ys, xs = (np.mgrid[0:res, 0:res] + 0.5) / res * 2 - 1
    r = np.hypot(xs, ys)
    n = noise2(res, res, 14, 14, 3, 70.0)
    iris = smoothstep(0.44, 0.34, r) * smoothstep(0.09, 0.15, r)
    white = mix((0.10, 0.025, 0.02), (0.24, 0.10, 0.07), n)
    color = mix(white, (0.75, 0.05, 0.015), iris)
    color = mix(color, (0.0, 0.0, 0.0), smoothstep(0.16, 0.10, r))
    glow = mix((0.0, 0.0, 0.0), mix((0.8, 0.012, 0.002), (1.0, 0.10, 0.01), smoothstep(0.4, 0.15, r)), iris)
    glow += np.array((0.10, 0.004, 0.0), np.float32) * smoothstep(0.95, 0.45, r)[..., None]
    return new_image("T_Stamfader_Oejne", color), new_image("T_Stamfader_Oejne_E", glow)


def materials2(body, eyes, skin_parts, shell, cloth_parts, lip, images):
    hud = painted_material("Stamfader_Hud", *paint_skin(body, eyes, lip, images), rough=0.58)
    cloth = painted_material("Stamfader_Klaede", *paint_cloth(shell), rough=0.95, clip=True)
    eye_color, eye_glow_img = paint_eyes(eyes)
    glow = painted_material("Stamfader_Oejne", eye_color, glow=eye_glow_img, rough=0.2)
    for obs, mat in (([body, *skin_parts], hud), ([shell, *cloth_parts], cloth), ([eyes], glow)):
        for ob in obs:
            ob.data.materials.clear()
            ob.data.materials.append(mat)


def drop_hidden(body):
    """Fjerner bækken og lår under begge lag stof: de ses aldrig og kan ellers stikke igennem i et skridt."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    gone = [f for f in bm.faces if all(0.7 < (body.matrix_world @ v.co).z < 1.0 and abs(v.co.x) < 0.3 for v in f.verts)
            and abs((body.matrix_world @ f.calc_center_median()).x) < 0.27]
    bmesh.ops.delete(bm, geom=gone, context="FACES")
    bm.to_mesh(body.data)
    bm.free()


# --- Hovedprogram ----------------------------------------------------------------

def main():
    start("progenitor")
    body, eyes = bpy.data.objects["SuperHero_Male"], bpy.data.objects["Eyes"]
    bpy.data.objects.remove(bpy.data.objects["Eyebrows"], do_unlink=True)
    body.name = body.data.name = "Krop"
    images = base_images()
    weld(body)
    decimate(body, 0.68)
    shape_body(body, eyes)

    skin = flat_material("Stamfader_Hud", (0.50, 0.49, 0.43), rough=0.6)
    ivory = flat_material("Stamfader_Klo", (0.16, 0.13, 0.1), rough=0.4)
    tooth = flat_material("Stamfader_Tand", (0.75, 0.68, 0.5), rough=0.35)
    cloth = flat_material("Stamfader_Klaede", (0.30, 0.27, 0.22))
    dark = flat_material("Stamfader_Klaede_Moerk", (0.13, 0.105, 0.09))
    glow = flat_material("Stamfader_Oejne", (1.0, 0.1, 0.03), glow=4.0)
    body.data.materials.clear()
    body.data.materials.append(skin)

    near, surf, lip = NearWeights(body), Surface(body), mouth(body)
    eye_glow(eyes, glow)
    skin_parts = [ears(skin), teeth(tooth, body), claws(ivory, body)]
    shell = shroud_top(body, cloth)
    cloth_parts = [*shroud_skirt(cloth, dark, surf), shroud_belt(dark, surf), shroud_sleeves(cloth), shroud_cowl(cloth, near, surf)]
    if FASE >= 2:
        drop_hidden(body)
        materials2(body, eyes, skin_parts, shell, cloth_parts, lip, images)

    finish()


main()

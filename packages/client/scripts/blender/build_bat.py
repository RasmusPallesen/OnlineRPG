"""Bygger flagermusen (Blodflagermus og Vampyrflagermus, model "bat") ud fra bat_base.blend: pels, hoved, vingehud, tekstur.

Kør fra repoets rod:
    blender -b -P packages/client/scripts/blender/build_bat.py
Skriver packages/client/art/monsters/bat.blend og kører bagefter animate_bat.py (de fem klip) på den. Eksport
og pakning (bat.glb): se export_bat.py.

Valgfrit efter "--":
    --render F     gem billeder med spændte og foldede vinger som F_bat.png (og F_anim_<klip>.png for klippene)
    --no-anim      spring klippene over

Skelettet (39 knogler) og klodserne fra build_bat_base.py bruges som de er; de grove dele erstattes af:
pels (krop, bryst, hals, hoved, ben, hale og små totter), spydnæse med næseblad, åben mund med hugtænder,
store spidse ører, vingehud (skal med lille tykkelse, skalloperede kanter mellem fingrene, årer i teksturen),
klør på fødderne og røde øjne. 3 materialer: Flagermus_Pels, Flagermus_Hud (vinger, snude, ører, tænder, klør)
og Flagermus_Oejne. Teksturerne er selvbyggede (støj og striber, fast frø) og højst 1024 px.
Hjælpefunktioner (støj, billeder, UV) hentes fra build_werewolf.py og build_bat_base.py ved at køre deres
kildetekst uden hovedprogram.
"""

import math
import os
import random
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__ if "__file__" in globals() else sys.argv[0]))


def _include(name):
    src = open(os.path.join(HERE, name), encoding="utf8").read()
    src = src.rstrip()
    assert src.endswith("main()"), name
    src = src[: -len("main()")]
    exec(compile(src, name, "exec"), globals())


_ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
_include("build_werewolf.py")
_include("build_bat_base.py")
ARGV = _ARGV
MODEL = "bat"
RENDER = arg("--render")
ANIM = "--no-anim" not in ARGV
SEED = 14
FUR_R = (0, 0, 1024, 1024)       # pelsatlas (eget billede)
WING = (0, 0, 1024, 512)         # Flagermus_Hud: vingehud
SK_EAR = (0, 512, 256, 256)
SK_SNOUT = (256, 512, 256, 256)
SK_JAW = (0, 768, 256, 256)
SK_LEG = (256, 768, 256, 256)
IVORY = (512, 512, 256, 512)
HORN = (768, 512, 256, 512)
WING_X, WING_Y0, WING_Y1 = 0.9, -0.2, 0.3   # vingens felt i verden: |x| 0-0,9 og y -0,2-0,3


def log(msg):
    print(f"[bat] {msg}", flush=True)


# --- Hjælpere til vægtede flader ---------------------------------------------------

def weighted_object(name, verts, faces, weights, mat, smooth=True):
    ob = new_object(name, verts, faces, mat, smooth)
    groups = {}
    for i, w in enumerate(weights):
        tot = sum(w.values()) or 1.0
        for bone, val in w.items():
            groups.setdefault(bone, []).append((i, val / tot))
    for bone, items in groups.items():
        g = ob.vertex_groups.new(name=bone)
        for i, val in items:
            g.add([i], val, "REPLACE")
    bind(ob)
    return ob


def lerp_w(a, b, t):
    out = {}
    for k in set(a) | set(b):
        out[k] = a.get(k, 0.0) * (1 - t) + b.get(k, 0.0) * t
    return out


def finger_point(s, i, t):
    """Punkt og vægte på finger i (1-4) ved t 0-1 fra håndleddet til spidsen."""
    w = bone_world(f"hand_{s}")[0]
    j = bone_world(f"finger{i}_1_{s}")[1]
    tip = bone_world(f"finger{i}_2_{s}")[1]
    p = w.lerp(j, t * 2) if t < 0.5 else j.lerp(tip, (t - 0.5) * 2)
    a = 1 - smooth01(0.4, 0.62, t)
    hand = max(0.0, 1 - t / 0.18) * 0.9
    wt = {f"finger{i}_1_{s}": a, f"finger{i}_2_{s}": 1 - a}
    if hand > 0:
        wt = lerp_w(wt, {f"hand_{s}": 1.0}, hand)
    return p, wt


def smooth01(e0, e1, x):
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3 - 2 * t)


def poly_point(pts, t):
    """pts: [(punkt, vægte)]; t 0-1 langs kæden."""
    n = len(pts) - 1
    x = min(max(t, 0.0), 1.0) * n
    i = min(int(x), n - 1)
    f = x - i
    return pts[i][0].lerp(pts[i + 1][0], f), lerp_w(pts[i][1], pts[i + 1][1], f)


def grid_membrane(name, sx, s, curve_a, curve_b, nt, nu, mat, scallop=0.0, sag=0.01, thick=0.0016):
    """Flade mellem to kæder (a og b): P(t,u) = lerp(a(t'), b(t'), u); to lag for tykkelse. Giver objektet."""
    P, W = [], []
    for it in range(nt + 1):
        t = it / nt
        for iu in range(nu + 1):
            u = iu / nu
            tt = t * (1 - scallop * math.sin(math.pi * u) * t * t)
            pa, wa = curve_a(tt)
            pb, wb = curve_b(tt)
            p = pa.lerp(pb, u)
            p.z -= sag * math.sin(math.pi * u) * math.sin(math.pi * min(1.0, t * 1.2))
            P.append(p)
            W.append(lerp_w(wa, wb, u))
    idx = lambda it, iu: it * (nu + 1) + iu
    verts, weights, faces = [], [], []
    off = len(P)
    for layer, dz in ((0, thick), (1, -thick)):
        verts += [Vector((p.x, p.y, p.z + dz)) for p in P]
        weights += W
    for it in range(nt):
        for iu in range(nu):
            q = (idx(it, iu), idx(it + 1, iu), idx(it + 1, iu + 1), idx(it, iu + 1))
            ax = verts[q[1]] - verts[q[0]]
            bx = verts[q[3]] - verts[q[0]]
            up = ax.cross(bx).z >= 0
            top = q if up else q[::-1]
            faces.append(top)
            faces.append(tuple(i + off for i in (top[::-1])))
    return weighted_object(name, verts, faces, weights, mat, smooth=True)


def wing_hud(sx, s, mat):
    out = []
    for a, b in ((1, 2), (2, 3), (3, 4)):
        out.append(grid_membrane(f"Hud{a}{b}_{s}", sx, s, lambda t, a=a: finger_point(s, a, t), lambda t, b=b: finger_point(s, b, t),
                                 7, 4, mat, scallop=0.2, sag=0.012))
    sh = (bone_world(f"shoulder_{s}")[0], {f"shoulder_{s}": 1.0})
    el = (bone_world(f"forearm_{s}")[0], {f"forearm_{s}": 1.0})
    wr = (bone_world(f"hand_{s}")[0], {f"hand_{s}": 1.0})
    f4j = (bone_world(f"finger4_1_{s}")[1], {f"finger4_2_{s}": 0.6, f"finger4_1_{s}": 0.4})
    f4t = (bone_world(f"finger4_2_{s}")[1], {f"finger4_2_{s}": 1.0})
    outer = [sh, el, wr, f4j, f4t]
    inner = [(Vector((sx * 0.07, -0.02, BODY_Z + 0.02)), {"body": 1.0}), (Vector((sx * 0.07, 0.05, BODY_Z + 0.0)), {"body": 1.0}),
             (bone_world(f"leg_{s}")[0], {f"leg_{s}": 1.0}), (bone_world(f"foot_{s}")[0], {f"foot_{s}": 1.0}),
             (bone_world(f"foot_{s}")[1], {f"foot_{s}": 1.0})]
    out.append(grid_membrane(f"HudKrop_{s}", sx, s, lambda t: poly_point(outer, t), lambda t: poly_point(inner, t), 10, 4, mat, sag=0.015))
    # Hinden foran underarmen (lille trekant mellem skulder, albue og tommelfinger)
    return out


# --- Dele -----------------------------------------------------------------------

def recalc(ob):
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()


def solid(name, center, radii, mat, bone, seg=16):
    return ellipsoid(name, center, radii, mat, bone, seg)


def fur_parts(mat):
    out = []
    out.append(solid("Krop@body", V(0, 0.04, BODY_Z), (0.078, 0.135, 0.072), mat, "body", 18))
    out.append(solid("Bryst@spine", V(0, -0.04, BODY_Z + 0.03), (0.074, 0.075, 0.068), mat, "spine", 16))
    out.append(solid("Hoved@head", V(0, -0.168, BODY_Z + 0.05), (0.061, 0.072, 0.058), mat, "head", 18))
    out.append(solid("Kinder@head", V(0, -0.185, BODY_Z + 0.035), (0.068, 0.05, 0.04), mat, "head", 12))
    v, f = tube([V(0, -0.06, BODY_Z + 0.03), V(0, -0.1, BODY_Z + 0.045), V(0, -0.13, BODY_Z + 0.05)], [0.045, 0.04, 0.042], sides=10, tip=False)
    ob = new_object("Hals@neck", v, f, mat)
    recalc(ob)
    rigid(ob, "neck")
    out.append(ob)
    v, f = tube([V(0, 0.1, BODY_Z - 0.02), V(0, 0.17, BODY_Z - 0.04), V(0, 0.24, BODY_Z - 0.06)], [0.03, 0.022, 0.012], sides=7)
    ob = new_object("Hale@tail", v, f, mat)
    recalc(ob)
    rigid(ob, "tail")
    out.append(ob)
    for s in ("l", "r"):
        for bn, r0, r1 in ((f"leg_{s}", 0.017, 0.012), (f"foot_{s}", 0.011, 0.008)):
            h, t = bone_world(bn)
            v, f = tube([h, h.lerp(t, 0.5), t], [r0, (r0 + r1) / 2, r1], sides=6, tip=False)
            ob = new_object(f"{bn.split('_')[0].capitalize()}@{bn}", v, f, mat)
            recalc(ob)
            rigid(ob, bn)
            out.append(ob)
    # Totter af pels: små kegler rundt om hals, skuldre og bryst (stift på spine og body) for en ujævn silhuet.
    rng = random.Random(SEED)
    for name, bone, zone in (("TotterBryst@spine", "spine", (-0.09, 0.0)), ("TotterKrop@body", "body", (-0.0, 0.14))):
        b = Builder()
        for _ in range(26):
            a = rng.uniform(0, 2 * math.pi)
            y = rng.uniform(*zone)
            r = (0.076, 0.072)
            base = V(math.cos(a) * r[0] * 0.95, y, BODY_Z + 0.03 + math.sin(a) * r[1] * 0.95)
            d = V(math.cos(a), rng.uniform(0.2, 0.7), math.sin(a)) + V(rng.uniform(-.15, .15), 0, rng.uniform(-.15, .15))
            v, f = cone(base, d, 0.012, rng.uniform(0.03, 0.055), sides=4)
            b.add(v, f)
        ob = b.build(name, mat, smooth=False)
        outward(ob, lambda c: V(0, c.y, BODY_Z + 0.03))
        rigid(ob, bone)
        out.append(ob)
    return out


def head_parts(hud, fur, glow):
    out = []
    # Snude: flad, rynket spydnæse; næseblad (spyd) over næsen.
    sn = solid("Snude@head", V(0, -0.225, BODY_Z + 0.042), (0.035, 0.042, 0.024), hud, "head", 14)
    out.append(sn)
    v, f = cone(V(0, -0.255, BODY_Z + 0.05), V(0, -0.35, 1.0), 0.02, 0.05, sides=6)
    nb = new_object("Naeseblad@head", v, f, hud, smooth=False)
    for vv in nb.data.vertices:
        vv.co.x *= 1.4
        vv.co.y = (vv.co.y + 0.255) * 0.3 - 0.255
    outward(nb, lambda c: V(0, -0.255, BODY_Z + 0.03))
    rigid(nb, "head")
    out.append(nb)
    # Underkæben: åben cirka 20 grader i hvilestilling.
    jw = ellipsoid("Kaeve@jaw", V(0, -0.2, BODY_Z + 0.005), (0.033, 0.052, 0.013), hud, "jaw", 12)
    pivot = bone_world("jaw")[0]
    rot = Matrix.Translation(pivot) @ Matrix.Rotation(math.radians(20), 4, "X") @ Matrix.Translation(-pivot)
    for vv in jw.data.vertices:
        vv.co = rot @ vv.co
    out.append(jw)
    # Ører: store, tynde og spidse.
    for sx, s in ((1, "l"), (-1, "r")):
        v, f = cone(V(sx * 0.038, -0.158, BODY_Z + 0.09), V(sx * 0.35, 0.0, 1.0), 0.05, 0.15, sides=6, bend=V(sx * 0.4, 0.1, 0.0))
        ob = new_object(f"Oere@ear_{s}", v, f, hud, smooth=False)
        base_y = -0.158
        for vv in ob.data.vertices:
            vv.co.y = base_y + (vv.co.y - base_y) * 0.28
        outward(ob, lambda c, sx=sx: V(sx * 0.03, -0.158, BODY_Z + 0.07))
        rigid(ob, f"ear_{s}")
        out.append(ob)
    # Hugtænder (to store foroven, to små forneden) og små tænder.
    b = Builder()
    for sx in (-1, 1):
        v, f = cone(V(sx * 0.013, -0.245, BODY_Z + 0.022), V(0, -0.12, -1.0), 0.0058, 0.04, sides=4)
        b.add(v, f)
        for dy in (-0.215, -0.23):
            v, f = cone(V(sx * 0.026, dy, BODY_Z + 0.025), V(0, -0.05, -1.0), 0.003, 0.013, sides=4)
            b.add(v, f)
    teeth_up = b.build("Taender@head", hud, smooth=False)
    rigid(teeth_up, "head")
    out.append(teeth_up)
    b = Builder()
    for sx in (-1, 1):
        v, f = cone(V(sx * 0.012, -0.245, BODY_Z - 0.0), V(0, 0.15, 1.0), 0.004, 0.022, sides=4)
        b.add(v, f)
    lo = b.build("TaenderNede@jaw", hud, smooth=False)
    for vv in lo.data.vertices:
        vv.co = rot @ vv.co
    rigid(lo, "jaw")
    out.append(lo)
    # Øjne (små, røde, selvlysende).
    for sx, s in ((1, "l"), (-1, "r")):
        out.append(ellipsoid(f"Oeje{s}@head", V(sx * 0.03, -0.215, BODY_Z + 0.07), (0.009, 0.007, 0.009), glow, "head", 8))
    return out


def feet_claws(hud):
    out = []
    b = Builder()
    groups = []
    for sx, s in ((1, "l"), (-1, "r")):
        h, t = bone_world(f"foot_{s}")
        for dx in (-0.012, 0.0, 0.012):
            v, f = cone(t + V(dx, 0.0, 0.0), V(dx * 3, -0.1, -1.0), 0.0055, 0.03, sides=4, bend=V(0, -1, 0))
            b.add(v, f, group=f"foot_{s}")
    thumb = []
    for sx, s in ((1, "l"), (-1, "r")):
        h, t = bone_world(f"thumb_{s}")
        d = (t - h).normalized()
        v, f = cone(t - d * 0.01, d, 0.0065, 0.03, sides=4, bend=V(0, 0, -1))
        b.add(v, f, group=f"thumb_{s}")
    ob = b.build("Kloer", hud, smooth=False)
    for i, g in enumerate(b.groups):
        grp = ob.vertex_groups.get(g) or ob.vertex_groups.new(name=g)
        grp.add([i], 1.0, "REPLACE")
    bind(ob)
    return ob


def wing_bones(skin):
    out = []
    for sx, s in ((1, "l"), (-1, "r")):
        for bn, r in ((f"upperarm_{s}", 0.015), (f"forearm_{s}", 0.011), (f"thumb_{s}", 0.007), (f"shoulder_{s}", 0.02)):
            h, t = bone_world(bn)
            out.append(rod(f"{bn}@{bn}", h, t, r, skin, bn, sides=7))
        for i in range(1, 5):
            for j, r in ((1, 0.0058), (2, 0.0045)):
                h, t = bone_world(f"finger{i}_{j}_{s}")
                out.append(rod(f"Finger{i}{j}@finger{i}_{j}_{s}", h, t, r, skin, f"finger{i}_{j}_{s}", sides=5))
    return out


# --- Teksturer --------------------------------------------------------------------

def paint_fur(rng):
    H = W = 1024
    s_long = streaks(H, W, 28, 300, rng)       # lange striber langs kroppen (x = langs y)
    s_fine = streaks(H, W, 90, 700, rng)
    blot = fbm(H, W, 6, rng)
    v = (np.arange(H)[:, None] + 0.5) / H + np.zeros((1, W))
    u = (np.arange(W)[None, :] + 0.5) / W + np.zeros((H, 1))
    belly = 1 - smoothstep(0.12, 0.55, v)
    dark = np.array((0.09, 0.08, 0.075), np.float32)
    mid = np.array((0.22, 0.19, 0.17), np.float32)
    lite = np.array((0.42, 0.37, 0.32), np.float32)
    color = mix(dark, mid, smoothstep(0.2, 0.85, s_long * 0.6 + s_fine * 0.5))
    color = mix(color, lite, belly * (0.45 + 0.4 * s_fine))
    color = mix(color, np.array((0.07, 0.055, 0.045), np.float32), smoothstep(0.55, 0.8, blot) * 0.5)
    # Blod ved snuden (forenden, u nær 0) og dryp ned ad hagen.
    bl = smoothstep(0.55, 0.7, fbm(H, W, 14, rng) + (0.13 - u) * 3.0)
    color = mix(color, np.array((0.28, 0.02, 0.02), np.float32), bl * 0.85)
    gy, gx = np.gradient(s_fine * 0.7 + s_long * 0.3)
    nn = np.stack([-gx * 5.0, -gy * 5.0, np.ones_like(gx)], -1)
    nn /= np.linalg.norm(nn, axis=-1, keepdims=True)
    rgba = lambda a: np.concatenate([a, np.ones(a.shape[:2] + (1,), np.float32)], -1).astype(np.float32)
    return rgba(color.astype(np.float32)), rgba((nn * 0.5 + 0.5).astype(np.float32))


def seg_dist(X, Y, a, b):
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    t = np.clip(((X - ax) * dx + (Y - ay) * dy) / max(dx * dx + dy * dy, 1e-9), 0, 1)
    return np.hypot(X - (ax + t * dx), Y - (ay + t * dy))


def paint_hud(rng):
    H = W = 1024
    out = np.zeros((H, W, 3), np.float32) + np.array((0.15, 0.1, 0.1), np.float32)
    # Vingehud (felt WING, 1024 x 512): u -> |x| 0-0,9, v -> y -0,2..0,3.
    x0, y0, w, h = WING
    X = (np.arange(w)[None, :] + 0.5) / w * WING_X + np.zeros((h, 1))
    Y = (np.arange(h)[:, None] + 0.5) / h * (WING_Y1 - WING_Y0) + WING_Y0 + np.zeros((1, w))
    base = mix(np.array((0.22, 0.12, 0.13), np.float32), np.array((0.45, 0.24, 0.2), np.float32), fbm(h, w, 7, rng))
    base = base * (0.8 + 0.4 * fbm(h, w, 40, rng, octaves=2))[..., None]
    wrist = (0.52, 0.0)
    vein = np.zeros((h, w))
    for dx, dy, l1, l2 in ((0.6, -0.3, 0.14, 0.12), (0.85, 0.12, 0.19, 0.16), (0.62, 0.5, 0.19, 0.15), (0.35, 0.75, 0.15, 0.11)):
        n = math.hypot(dx, dy)
        d = (dx / n, dy / n)
        tip = (wrist[0] + d[0] * (l1 + l2), wrist[1] + d[1] * (l1 + l2))
        vein = np.maximum(vein, smoothstep(0.0065, 0.0025, seg_dist(X, Y, wrist, tip)))
    for a, b in (((0.11, -0.05), (0.27, -0.03)), ((0.27, -0.03), wrist)):
        vein = np.maximum(vein, smoothstep(0.009, 0.004, seg_dist(X, Y, a, b)))
    # Fine årer, der løber ud fra fingrene (rygge i støj), mest på midten af hinden.
    ridge = 1 - np.abs(2 * fbm(h, w, 26, rng, octaves=4) - 1)
    fine = smoothstep(0.93, 0.985, ridge) * 0.55
    veins = np.clip(np.maximum(vein, fine), 0, 1)
    color = mix(base, np.array((0.2, 0.025, 0.04), np.float32), veins * 0.9)
    # Mørkere ved kroppen og ved kanterne langs fingrene, lysere (gennemskinnelig) midt imellem.
    color = color * (1 - 0.35 * smoothstep(0.3, 0.05, X))[..., None]
    out[y0:y0 + h, x0:x0 + w] = color
    # Læder (ører, snude, kæbe, ben): rynket, mørk gråbrun med lysere ører; blod ved snuden.
    for region, tone, blood in ((SK_EAR, (0.2, 0.13, 0.13), 0.0), (SK_SNOUT, (0.14, 0.095, 0.09), 0.6), (SK_JAW, (0.16, 0.1, 0.1), 0.5), (SK_LEG, (0.12, 0.09, 0.08), 0.0)):
        x0, y0, w, h = region
        n = fbm(h, w, 9, rng)
        ridged = 1 - np.abs(2 * fbm(h, w, 18, rng, octaves=3) - 1)
        c = mix(np.array(tone, np.float32) * 0.8, np.array(tone, np.float32) * 1.25, n)
        c = c * (1 - 0.4 * smoothstep(0.86, 0.97, ridged))[..., None]
        if region == SK_EAR:
            c = mix(c, np.array((0.32, 0.06, 0.08), np.float32), smoothstep(0.9, 0.98, ridged) * 0.7)
        if blood:
            c = mix(c, np.array((0.3, 0.02, 0.02), np.float32), smoothstep(0.55, 0.7, fbm(h, w, 8, rng)) * blood)
        out[y0:y0 + h, x0:x0 + w] = c
    x0, y0, w, h = IVORY
    out[y0:y0 + h, x0:x0 + w] = mix(np.array((0.86, 0.82, 0.68), np.float32), np.array((0.62, 0.55, 0.4), np.float32), fbm(h, w, 5, rng))
    x0, y0, w, h = HORN
    out[y0:y0 + h, x0:x0 + w] = mix(np.array((0.14, 0.12, 0.1), np.float32), np.array((0.3, 0.26, 0.2), np.float32), fbm(h, w, 5, rng))
    return np.concatenate([out, np.ones((H, W, 1), np.float32)], -1)


# --- UV'er og materialer ------------------------------------------------------------

def bbox_uvs(ob, region, ax=("x", "z")):
    me = ob.data
    uv = (me.uv_layers.get("UVMap") or me.uv_layers.new(name="UVMap")).data
    mw = ob.matrix_world
    pts = [mw @ v.co for v in me.vertices]
    g = lambda p, c: getattr(p, c)
    lo = [min(g(p, c) for p in pts) for c in ax]
    hi = [max(g(p, c) for p in pts) for c in ax]
    for loop in me.loops:
        p = pts[loop.vertex_index]
        s = [(g(p, c) - lo[i]) / max(hi[i] - lo[i], 1e-6) for i, c in enumerate(ax)]
        uv[loop.index].uv = region_uv(region, s[0], s[1])


def assign(parts, mat, uvfn):
    for ob in parts:
        uvfn(ob)
        ob.data.materials.clear()
        ob.data.materials.append(mat)


def build():
    bpy.ops.wm.open_mainfile(filepath=os.path.join(MONSTERS, "bat_base.blend"))
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
    rng = np.random.default_rng(SEED)
    color, normal = paint_fur(rng)
    fur = make_material("Flagermus_Pels", new_image("T_Flagermus_Pels", color), new_image("T_Flagermus_Pels_N", normal, True), rough=0.95)
    hud = make_material("Flagermus_Hud", new_image("T_Flagermus_Hud", paint_hud(rng)), rough=0.6)
    hud.use_backface_culling = False
    glow = bpy.data.materials.new("Flagermus_Oejne")
    glow.use_nodes = True
    bsdf = next(n for n in glow.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (0.8, 0.05, 0.03, 1)
    bsdf.inputs["Emission Color"].default_value = (1.0, 0.08, 0.04, 1)
    bsdf.inputs["Emission Strength"].default_value = 5.0
    bsdf.inputs["Roughness"].default_value = 0.3
    furs = fur_parts(fur)
    heads = head_parts(hud, fur, glow)
    claws = feet_claws(hud)
    arms = wing_bones(hud)
    wings = []
    for sx, s in ((1, "l"), (-1, "r")):
        wings += wing_hud(sx, s, hud)
    # UV
    fur_uv = lambda ob: planar_uvs(ob, FUR_R, lambda p: ((p.y + 0.25) / 0.55, (p.z - (BODY_Z - 0.16)) / 0.34))
    assign(furs, fur, fur_uv)
    for ob in wings:
        mir = -1 if ob.name.endswith("_r") else 1
        planar_uvs(ob, WING, lambda p: (abs(p.x) / WING_X, (p.y - WING_Y0) / (WING_Y1 - WING_Y0)))
        ob.data.materials.clear()
        ob.data.materials.append(hud)
    for ob in heads:
        n = ob.name.split("@")[0]
        ob.data.materials.clear()
        if n.startswith("Oeje"):
            const_uvs(ob, IVORY)
            ob.data.materials.append(glow)
            continue
        if n.startswith("Taender"):
            const_uvs(ob, IVORY)
        elif n.startswith("Oere"):
            bbox_uvs(ob, SK_EAR)
        elif n.startswith("Kaeve"):
            bbox_uvs(ob, SK_JAW, ("x", "y"))
        elif n.startswith(("Snude", "Naese")):
            bbox_uvs(ob, SK_SNOUT, ("x", "y"))
        elif n.startswith("Hoved"):
            fur_uv(ob)
        ob.data.materials.append(hud if not n.startswith("Hoved") else fur)
    const_uvs(claws, HORN)
    claws.data.materials.clear()
    claws.data.materials.append(hud)
    for ob in arms:
        n = ob.name.split("@")[0]
        bbox_uvs(ob, SK_LEG, ("x", "y"))
        ob.data.materials.clear()
        ob.data.materials.append(hud)
    for ob in [o for o in furs if o.name.startswith(("Laar", "Fod"))]:
        pass
    parts = [o for o in bpy.data.objects if o.type == "MESH"]
    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    mats = sorted({m.name for o in parts for m in o.data.materials})
    log(f"{len(parts)} dele, ca. {tris} trekanter, materialer {mats}")
    out = os.path.join(MONSTERS, "bat.blend")
    bpy.ops.wm.save_as_mainfile(filepath=out)
    log(f"gemt: {out}")
    if RENDER:
        render(RENDER, ("spaendt", "foldet"))
    return out


def main():
    out = build()
    if ANIM:
        cmd = [bpy.app.binary_path, "-b", "-P", os.path.join(HERE, "animate_bat.py"), "--", "--src", out, "--out", out]
        if RENDER:
            cmd += ["--render", RENDER + "_anim"]
        r = subprocess.run(cmd, capture_output=True, text=True)
        for line in r.stdout.splitlines():
            if line.startswith("[animate_bat]"):
                print(line, flush=True)
        if r.returncode:
            print(r.stdout[-2000:], r.stderr[-2000:])
            raise SystemExit("klippene fejlede")


main()

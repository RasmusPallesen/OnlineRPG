"""Bygger det forladte kloster og kirkegården i Dalen (realistisk stil).

Alt bygges ud fra planen i packages/shared/src/world/monastery.ts, så modellen passer til kollisionen:

    pnpm --filter @onlinerpg/client monastery-layout
    blender -b -P packages/client/scripts/blender/build_monastery.py -- --export
    pnpm --filter @onlinerpg/client realistic-monastery

Virker også med "pip install bpy" og "python build_monastery.py -- --export" uden Blender.

Valgfrit efter "--":
    --export      eksportér til art/monastery/monastery.glb (ikke i git; pakkes af realistic-monastery)
    --render F    gem skærmbilleder (F_<vinkel>.png) med Cycles
    --views a,b   kun disse vinkler
    --no-save     gem ikke art/monastery/monastery.blend

Koordinater i scriptet: (e, n, h) = øst, nord og højde over gulvet, som i planen. I spillet er x = -e og z = n i
klosterets eget koordinatsystem.

Knuder: <del>_<materiale>, hvor del er kirke, gang eller gaard (kirkegården) og fin_* er ting, der kun vises tæt på.
Farvekanalen "Data" (COLOR_0): R = ambient occlusion, G = højde over jorden / 2 m, B = tilfældig tone pr. sten.
"""

import json
import math
import os
import random
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector, noise
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt, tessellate_polygon

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.normpath(os.path.join(HERE, "..", "..", "art", "monastery"))
TEX = os.path.join(ART, "textures")
FROST = os.path.normpath(os.path.join(ART, "..", "frost", "textures"))
with open(os.path.join(ART, "monastery_layout.json"), encoding="utf-8") as fh:
    PLAN = json.load(fh)
R = random.Random(733)


def log(msg):
    print(f"[kloster] {msg}", flush=True)


# --- Materialer -------------------------------------------------------------

# Navn: (farve, normal, meter pr. gentagelse, ruhed)
TEXTURED = {
    "Mur": (os.path.join(TEX, "rustic_stone_wall_diff.jpg"), os.path.join(TEX, "rustic_stone_wall_nor_gl.jpg"), 2.3, 0.93),
    "Kvader": (os.path.join(FROST, "rock_08_diff_1k.jpg"), os.path.join(FROST, "rock_08_nor_gl_1k.jpg"), 1.6, 0.92),
    "Trae": (os.path.join(FROST, "weathered_planks_diff_1k.jpg"), os.path.join(FROST, "weathered_planks_nor_gl_1k.jpg"), 2.0, 0.9),
    "Bark": (os.path.join(FROST, "bark_willow_02_diff_1k.jpg"), os.path.join(FROST, "bark_willow_02_nor_gl_1k.jpg"), 1.4, 0.95),
}
PLAIN = {"Jern": ((0.055, 0.036, 0.026), 0.75, 0.4), "Bronze": ((0.09, 0.15, 0.115), 0.6, 0.7), "Moerk": ((0.004, 0.004, 0.005), 1.0, 0.0)}
IVY = os.path.join(TEX, "vedbend.png")


def draw_ivy():
    """Tegner vedbend (venstre halvdel) og en græstot (højre) med gennemsigtig baggrund: 1024 x 512."""
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32) / S
    rng = np.random.default_rng(5)

    def blank():
        return np.zeros((S, S, 3), np.float32), np.zeros((S, S), np.float32)

    def over(rgb, a, color, m):
        rgb[:] = rgb * (1 - m[..., None]) + color * m[..., None]
        a[:] = np.maximum(a, m)

    rgb, a = blank()
    # Stængler først, så bladene i lag udefra og ind.
    for k in range(5):
        x0, bend = rng.uniform(0.3, 0.7), rng.uniform(-0.5, 0.5)
        line = x0 + bend * (yy - 0.5) + 0.04 * np.sin(yy * 11 + k)
        m = np.clip((0.006 - np.abs(xx - line)) * S, 0, 1) * (yy > 0.1) * (yy < 0.9)
        over(rgb, a, np.array([0.13, 0.09, 0.055], np.float32), m)
    leaves = []
    for i in range(74):
        ang = i * 2.39996
        r = 0.43 * math.sqrt((74 - i) / 74)
        leaves.append((0.5 + math.cos(ang) * r + rng.uniform(-0.02, 0.02), 0.5 + math.sin(ang) * r + rng.uniform(-0.02, 0.02)))
    for cx, cy in leaves:
        size = rng.uniform(0.05, 0.078)
        turn = rng.uniform(-0.9, 0.9) - math.pi / 2
        dx, dy = xx - cx, yy - cy
        d = np.hypot(dx, dy) / size
        th = np.arctan2(dy, dx) - turn
        # Fem flige: den midterste er længst, og stilken sidder i et hak.
        shape = 0.62 + 0.3 * np.cos(th * 5) * (0.75 + 0.25 * np.cos(th)) + 0.2 * np.cos(th) - 0.22 * np.exp(-((np.abs((th + math.pi) % (2 * math.pi) - math.pi) - math.pi) ** 2) * 8)
        m = np.clip((shape - d) * size * S * 0.8, 0, 1)
        if m.max() <= 0:
            continue
        vein = np.clip(1 - np.abs(np.sin(th * 2.5)) * d * 9, 0, 1) * (d < shape)
        young = rng.uniform(0, 1)
        base = np.array([0.075, 0.13, 0.04]) * (1 - young) + np.array([0.17, 0.23, 0.07]) * young
        if rng.uniform() < 0.05:
            base = np.array([0.24, 0.16, 0.06])
        light = 0.72 + 0.4 * (1 - d * 0.6) + 0.18 * (dx * 6)
        color = (base[None, None] * np.clip(light, 0.4, 1.4)[..., None] * (1 + 0.55 * vein[..., None])).astype(np.float32)
        # Skygge under bladet.
        sh = np.clip((shape + 0.22 - np.hypot(dx - 0.006, dy + 0.012) / size) * 3, 0, 1) * 0.4
        rgb *= (1 - sh * (a > 0.5))[..., None]
        over(rgb, a, color, m)
    left = np.dstack([rgb, a])

    rgb, a = blank()
    for i in range(70):
        x0 = 0.5 + rng.normal(0, 0.1)
        lean = (x0 - 0.5) * 2.4 + rng.normal(0, 0.22)
        h = rng.uniform(0.45, 0.96) * (1 - min(0.5, abs(lean) * 0.35))
        t = np.clip(yy / h, 0, 1)
        line = x0 + lean * 0.42 * t * t
        w = 0.0105 * (1 - t ** 1.6) + 0.0012
        m = np.clip((w - np.abs(xx - line)) * S * 0.9, 0, 1) * (yy < h)
        dry = rng.uniform() < 0.35
        tip = np.array([0.42, 0.36, 0.17]) if dry else np.array([0.2, 0.27, 0.08])
        color = (np.array([0.06, 0.08, 0.03])[None, None] * (1 - t[..., None]) + tip[None, None] * t[..., None]).astype(np.float32) * rng.uniform(0.75, 1.15)
        over(rgb, a, color, m)
    right = np.dstack([rgb, a])
    img = np.concatenate([left, right], axis=1)
    # Farven bløder ud under de gennemsigtige kanter, så mipmaps ikke får mørke rande.
    for half in (img[:, :S], img[:, S:]):
        mean = (half[..., :3] * half[..., 3:]).sum((0, 1)) / max(half[..., 3].sum(), 1)
        half[..., :3] = half[..., :3] * half[..., 3:] + mean * (1 - half[..., 3:])
    out = bpy.data.images.new("vedbend", S * 2, S, alpha=True)
    # Fra lineær til sRGB.
    img[..., :3] = np.where(img[..., :3] <= 0.0031308, img[..., :3] * 12.92, 1.055 * np.power(np.maximum(img[..., :3], 1e-6), 1 / 2.4) - 0.055)
    out.pixels.foreach_set(img.astype(np.float32).ravel())
    out.filepath_raw = IVY
    out.file_format = "PNG"
    out.save()
    bpy.data.images.remove(out)


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = name != "Vedbend"
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]

    def img(path, data=False):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = bpy.data.images.load(path, check_existing=True)
        if data:
            node.image.colorspace_settings.name = "Non-Color"
        return node

    if name in TEXTURED:
        diff, nor, _, rough = TEXTURED[name]
        nt.links.new(img(diff).outputs["Color"], bsdf.inputs["Base Color"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(img(nor, True).outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Roughness"].default_value = rough
    elif name == "Vedbend":
        tex = img(IVY)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        clip = nt.nodes.new("ShaderNodeMath")
        clip.operation = "ROUND"
        nt.links.new(tex.outputs["Alpha"], clip.inputs[0])
        nt.links.new(clip.outputs[0], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = 0.75
    else:
        color, rough, metal = PLAIN[name]
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
    return mat


# --- Geometri ---------------------------------------------------------------


# Hullet til katakomberne: fliser, sten og græs, der ellers ville svæve over det, bliver ikke bygget.
STAIR = PLAN["stair"]
GUARD = [True]


def over_stair(verts):
    if not GUARD[0]:
        return False
    return max(p.z for p in verts) < 0.8 and any(STAIR["e0"] - 0.05 < p.x < STAIR["e1"] + 0.05 and STAIR["n0"] < p.y < STAIR["n1"] for p in verts)


class Geo:
    """Samler stykker (med fælles punkter inden for hvert stykke) til ét mesh."""

    def __init__(self):
        self.v, self.f, self.uv, self.tone, self.normal = [], [], [], [], []

    def piece(self, verts, faces, uvs=None, tone=None, tile=1.6, normals=None):
        base = len(self.v)
        verts = [Vector(p) for p in verts]
        self.v += verts
        tone = R.random() if tone is None else tone
        self.tone += [tone] * len(verts)
        self.normal += normals or [None] * len(verts)
        ou, ov = (R.random(), R.random()) if uvs is None else (0, 0)
        if over_stair(verts):
            del self.v[base:], self.tone[base:], self.normal[base:]
            return
        for k, f in enumerate(faces):
            self.f.append([base + i for i in f])
            if uvs is not None:
                self.uv.append(uvs[k])
                continue
            # Kasseprojektion efter fladens retning, med stykkets eget udsnit.
            a = Vector((0, 0, 0))
            for i in range(1, len(f) - 1):
                a += (verts[f[i]] - verts[f[0]]).cross(verts[f[i + 1]] - verts[f[0]])
            ax = max(range(3), key=lambda c: abs(a[c]))
            u, w = [(1, 2), (0, 2), (0, 1)][ax]
            self.uv.append([(verts[i][u] / tile + ou, verts[i][w] / tile + ov) for i in f])


GEO = {}


def geo(group, mat):
    return GEO.setdefault((group, mat), Geo())


BOX_F = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def tile_of(mat):
    return TEXTURED[mat][2] if mat in TEXTURED else 1.0


def box(group, mat, size, m, jitter=0.0, tone=None, taper=0.0):
    """En kasse med midten i m's origo. jitter flytter hjørnerne, taper gør toppen smallere."""
    a, b, c = (x / 2 for x in size)
    pts = []
    for z in (-c, c):
        k = 1 - (taper if z > 0 else 0)
        for x, y in ((-a, -b), (a, -b), (a, b), (-a, b)):
            p = Vector((x * k, y * k, z))
            if jitter:
                p += Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1))) * jitter
            pts.append(m @ p)
    geo(group, mat).piece(pts, BOX_F, tone=tone, tile=tile_of(mat))


def place(e, n, h, turn=0.0, lean=0.0, pitch=0.0):
    return Matrix.Translation((e, n, h)) @ Matrix.Rotation(turn, 4, "Z") @ Matrix.Rotation(pitch, 4, "Y") @ Matrix.Rotation(lean, 4, "X")


def rock(group, size, at, mat="Kvader", tumble=True):
    """En tilhugget sten: en kasse med brudte hjørner."""
    rot = Euler((R.uniform(-0.6, 0.6), R.uniform(-0.6, 0.6), R.uniform(0, 6.28)) if tumble else (R.uniform(-0.06, 0.06), R.uniform(-0.06, 0.06), 0)).to_matrix().to_4x4()
    j = min(size) * 0.13
    box(group, mat, size, Matrix.Translation(at) @ rot, j, taper=R.uniform(0, 0.16))


def beam(group, a, b, w, d=None, mat="Trae", up=Vector((0, 0, 1)), jitter=0.0):
    """En bjælke fra a til b."""
    a, b = Vector(a), Vector(b)
    z = (b - a)
    length = z.length
    z.normalize()
    if abs(z.dot(up)) > 0.98:
        up = Vector((1, 0, 0))
    x = up.cross(z).normalized()
    y = z.cross(x)
    m = Matrix((x, y, z)).transposed().to_4x4()
    m.translation = (a + b) / 2
    g = geo(group, mat)
    w2, d2, l2 = w / 2, (d or w) / 2, length / 2
    pts = [Vector((sx * w2, sy * d2, sz * l2)) + Vector((R.uniform(-1, 1), R.uniform(-1, 1), R.uniform(-1, 1))) * jitter for sz in (-1, 1) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    t = tile_of(mat)
    ou, ov = R.random(), R.random()
    # Årerne følger bjælken.
    uvs = [[(pts[i].x / t + ou, pts[i].y / t + ov) for i in f] if k < 2 else [((pts[i].x + pts[i].y) / t + ou, pts[i].z / t + ov) for i in f] for k, f in enumerate(BOX_F)]
    g.piece([m @ p for p in pts], BOX_F, uvs)


def lathe(group, mat, rings, m, seg=12, fold=None, tone=None):
    """Drejet form: rings = [(h, rx, ry, forskydning x)]. fold(k, i) ganges på radius."""
    pts = []
    for k, (h, rx, ry, ox) in enumerate(rings):
        for i in range(seg):
            a = i / seg * math.tau
            f = fold(k, a) if fold else 1
            pts.append(m @ Vector((ox + math.cos(a) * rx * f, math.sin(a) * ry * f, h)))
    faces, uvs = [], []
    t = tile_of(mat)
    ou, ov = R.random(), R.random()
    around = max(r[1] for r in rings) * math.tau / t
    for k in range(len(rings) - 1):
        for i in range(seg):
            j = (i + 1) % seg
            faces.append((k * seg + i, k * seg + j, (k + 1) * seg + j, (k + 1) * seg + i))
            uvs.append([(ou + u / seg * around, ov + rings[q][0] / t) for u, q in ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1))])
    for k, order in ((0, range(seg - 1, -1, -1)), (len(rings) - 1, range(seg))):
        f = [k * seg + i for i in order]
        faces.append(f)
        uvs.append([(ou + math.cos(i / seg * math.tau) * rings[k][1] / t, ov + math.sin(i / seg * math.tau) * rings[k][2] / t) for i in order])
    geo(group, mat).piece(pts, faces, uvs, tone=tone)


def slab2d(group, mat, outline, depth, m, bevel=0.0, tone=None):
    """En plade: omridset (y, z) med tykkelsen langs x og en skrå kant."""
    n = len(outline)
    pts2 = [Vector((p[0], p[1])) for p in outline]
    area = sum(pts2[i].x * pts2[(i + 1) % n].y - pts2[(i + 1) % n].x * pts2[i].y for i in range(n))
    if area < 0:
        pts2.reverse()
    inner = []
    for i in range(n):
        a, b, c = pts2[i - 1], pts2[i], pts2[(i + 1) % n]
        d1, d2 = (b - a).normalized(), (c - b).normalized()
        nrm = Vector((-d1.y - d2.y, d1.x + d2.x))
        inner.append(b + (nrm.normalized() * bevel if nrm.length > 1e-6 else Vector((0, 0))))
    x = depth / 2
    rings = [(-x, inner), (-x + bevel, pts2), (x - bevel, pts2), (x, inner)] if bevel else [(-x, pts2), (x, pts2)]
    pts = [m @ Vector((d, p.x, p.y)) for d, ring in rings for p in ring]
    faces = []
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            faces.append((k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i))
    tris = tessellate_polygon([[Vector((p.x, p.y, 0)) for p in rings[0][1]]])
    last = (len(rings) - 1) * n
    faces += [tuple(t) for t in tris] + [tuple(last + i for i in t) for t in tris]
    t = tile_of(mat)
    ou, ov = R.random(), R.random()
    flat = [(p.x, p.y, d) for d, ring in rings for p in ring]
    uvs = [[(ou + flat[i][0] / t, ov + (flat[i][1] + flat[i][2] * 0.9) / t) for i in f] for f in faces]
    geo(group, mat).piece(pts, faces, uvs, tone=tone)


# --- Jorden -----------------------------------------------------------------

G = PLAN["ground"]


def ground(e, n):
    u, v = e - G["e0"], n - G["n0"]
    i = min(max(int(u), 0), G["size"][0] - 2)
    j = min(max(int(v), 0), G["size"][1] - 2)
    fu, fv = min(max(u - i, 0), 1), min(max(v - j, 0), 1)
    H = G["heights"]
    return (H[j][i] * (1 - fu) + H[j][i + 1] * fu) * (1 - fv) + (H[j + 1][i] * (1 - fu) + H[j + 1][i + 1] * fu) * fv


# --- Mure -------------------------------------------------------------------


def arch(w, sill, top, n=9):
    """En spidsbue: venstre fod, op over spidsen og ned igen (x fra midten, højde)."""
    rise = min(0.8 * w, (top - sill) * 0.75)
    spring = top - rise
    r = (w * w / 4 + rise * rise) / w
    side = []
    a1 = math.asin(min(1, rise / r))
    for k in range(n + 1):
        a = a1 * k / n
        side.append((-w / 2 + r - r * math.cos(a), spring + r * math.sin(a)))
    return [(-w / 2, sill)] + side + [(-x, y) for x, y in reversed(side[:-1])] + [(w / 2, sill)], spring


def opening_outline(o):
    if o["form"] == "rose":
        r, c = o["w"] / 2, (o["sill"] + o["top"]) / 2
        return [(o["s"] + math.cos(k / 24 * math.tau) * r, c + math.sin(k / 24 * math.tau) * r) for k in range(24)]
    pts, _ = arch(o["w"], o["sill"] if o["sill"] > 0.2 else -0.6, o["top"])
    return [(o["s"] + x, y) for x, y in pts]


def inside(poly, x, y):
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        (xi, yi), (xj, yj) = poly[i], poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


class Wall:
    def __init__(self, spec, group):
        self.spec, self.group = spec, group
        self.a = Vector((*spec["from"], 0))
        d = Vector((*spec["to"], 0)) - self.a
        self.len = d.length
        self.u = d.normalized()
        self.v = Vector((-self.u.y, self.u.x, 0))
        self.t = spec["t"]
        self.id = spec["id"]
        self.rough = spec.get("rough", False)
        self.field = self.id.startswith("mur_")
        self.openings = spec.get("openings", [])
        self.outlines = [opening_outline(o) for o in self.openings]
        # Overkanten er brudt i sten: trin af uens længde og højde.
        self.steps = []
        s = -self.t / 2 if not self.field else 0
        end = self.len + (self.t / 2 if not self.field else 0)
        self.s0, self.s1 = s, end
        while s < end - 0.12:
            l = min(R.uniform(0.32, 0.72), end - s)
            mid = s + l / 2
            slope = abs(self.profile(mid + 0.6) - self.profile(mid - 0.6))
            # Hvor muren er hel, er overkanten næsten jævn.
            loose = min(1, 0.22 + slope * 0.7)
            h = self.profile(mid) + R.uniform(-0.3, 0.3) * loose
            if not self.field:
                h = round(h / 0.27) * 0.27 + R.uniform(-0.03, 0.03)
            self.steps.append((s, s + l, h if h > 0.15 else -0.5))
            s += l

    def profile(self, s):
        p = self.spec["top"]
        if s <= p[0][0]:
            return p[0][1]
        for (a, ha), (b, hb) in zip(p, p[1:]):
            if s <= b:
                return ha + (hb - ha) * (s - a) / max(b - a, 1e-6)
        return p[-1][1]

    def top(self, s):
        for a, b, h in self.steps:
            if a <= s < b:
                return h
        return self.steps[-1][2] if s >= self.s1 else self.steps[0][2]

    def floor(self, s):
        if not self.field:
            return 0.0
        p = self.a + self.u * s
        return ground(p.x, p.y)

    def solid(self, s, h):
        return self.s0 < s < self.s1 and h < self.top(s) and not any(inside(o, s, h) for o in self.outlines)

    def at(self, s, h, d=0.0):
        p = self.a + self.u * s + self.v * d
        p.z = h + self.floor(s)
        return p

    def build(self):
        base = -0.45
        pts, edges = [], []

        def chain(line, closed):
            b = len(pts)
            pts.extend(Vector(p) for p in line)
            n = len(line)
            edges.extend((b + i, b + (i + 1) % n) for i in range(n if closed else n - 1))

        outline = [(self.s0, base)]
        for a, b, h in self.steps:
            tilt = R.uniform(-0.035, 0.035) if h > 0 else 0
            outline += [(a, max(base + 0.02, h - tilt)), (b, max(base + 0.02, h + tilt))]
        outline.append((self.s1, base))
        chain(outline, True)
        for o in self.outlines:
            chain(o, True)
        hi = max(h for _, _, h in self.steps)
        # Et gitter, så skyggen kan bages pr. punkt, og fladen kan bule.
        cell = 0.85 if hi < 8 else 1.05
        nx, ny = max(1, round((self.s1 - self.s0) / cell)), max(1, math.ceil((hi - base) / cell))
        for i in range(1, nx):
            s = self.s0 + (self.s1 - self.s0) * i / nx
            chain([(s, base), (s, hi)], False)
        for j in range(1, ny + 1):
            chain([(self.s0, base + j * cell), (self.s1, base + j * cell)], False)
        verts, _, tris, *_ = delaunay_2d_cdt(pts, edges, [], 0, 1e-4)
        keep = []
        for f in tris:
            c = (verts[f[0]] + verts[f[1]] + verts[f[2]]) / 3
            if self.inside_outline(outline, c) and not any(inside(o, c.x, c.y) for o in self.outlines):
                keep.append(f)
        keep = self.grounded(keep, verts)
        used = sorted({i for f in keep for i in f})
        index = {v: i for i, v in enumerate(used)}
        n = len(used)
        P = []
        for side in (-1, 1):
            for i in used:
                s, h = verts[i]
                p = self.at(s, h, side * self.t / 2)
                q = p * 0.55
                bulge = noise.noise(q) * (0.075 if self.rough else 0.035)
                P.append(p + self.v * bulge * side + self.u * noise.noise(q + Vector((9, 3, 1))) * 0.02)
        faces = [[index[i] for i in f] for f in keep] + [[index[i] + n for i in reversed(f)] for f in keep]
        tile = TEXTURED["Mur"][2]
        off = (sum(map(ord, self.id)) % 97) / 97
        uvs = [[(verts[i].x / tile + off, verts[i].y / tile + off * 3) for i in f] for f in keep] + [[(-verts[i].x / tile + off, verts[i].y / tile + off * 5) for i in reversed(f)] for f in keep]
        count = {}
        for f in keep:
            for a, b in zip(f, (*f[1:], f[0])):
                key = (min(a, b), max(a, b))
                count.setdefault(key, []).append((a, b))
        for pair in count.values():
            if len(pair) == 1:
                a, b = pair[0]
                faces.append([index[b], index[a], index[a] + n, index[b] + n])
                flat = abs(verts[a].x - verts[b].x) > abs(verts[a].y - verts[b].y)
                ua, ub = (verts[a].x, verts[b].x) if flat else (verts[a].y, verts[b].y)
                uvs.append([(ub / tile, 0.3), (ua / tile, 0.3), (ua / tile, 0.3 + self.t / tile), (ub / tile, 0.3 + self.t / tile)])
        geo(self.group, "Mur").piece(P, faces, uvs, tone=0.5)
        self.loose_stones()
        if not self.field:
            for o, line in zip(self.openings, self.outlines):
                self.frame(o, line)
                if o.get("tracery"):
                    self.tracery(o)

    @staticmethod
    def grounded(tris, verts):
        """Kun det murværk, der hænger sammen med foden; en rest over en styrtet bue ville svæve."""
        up = list(range(len(verts)))

        def root(i):
            while up[i] != i:
                up[i] = up[up[i]]
                i = up[i]
            return i

        for a, b, c in tris:
            up[root(a)] = root(b)
            up[root(b)] = root(c)
        low = {}
        for f in tris:
            r = root(f[0])
            low[r] = min(low.get(r, 99.0), *(verts[i].y for i in f))
        return [f for f in tris if low[root(f[0])] < 0.5]

    @staticmethod
    def inside_outline(outline, c):
        return inside(outline, c.x, c.y)

    def loose_stones(self):
        """Løse sten på den brudte overkant og en kant af dæksten, hvor muren er hel."""
        for a, b, h in self.steps:
            l = b - a
            s = (a + b) / 2
            # Over en åbning, hvis bue er styrtet ned, er der ikke noget at ligge på.
            if h < 0 or not all(self.solid(a + l * k, h - 0.12) for k in (0.1, 0.5, 0.9)):
                continue
            broken = abs(self.profile(s + 0.6) - self.profile(s - 0.6)) > 0.25
            if not broken and not self.field:
                box(self.group, "Kvader", (l - 0.015, self.t + 0.16, 0.2), self.turned(s, h + 0.08), 0.012)
                continue
            for d in (-1, 1):
                if R.random() < 0.66:
                    size = (l * R.uniform(0.6, 1), self.t * R.uniform(0.35, 0.52), R.uniform(0.14, 0.3))
                    rot = Matrix.Rotation(R.uniform(-0.3, 0.3), 4, "Z") @ Matrix.Rotation(R.uniform(-0.12, 0.12), 4, "X")
                    box(self.group, "Kvader", size, self.turned(s, h + size[2] * 0.36, d * self.t * 0.24) @ rot, 0.035, taper=0.1)
            if R.random() < 0.3 and h > 0.8:
                tuft(self.group, self.at(s, h + 0.06, R.uniform(-0.2, 0.2) * self.t), R.uniform(0.4, 0.75))

    def turned(self, s, h, d=0.0):
        m = Matrix((self.u, self.v, Vector((0, 0, 1)))).transposed().to_4x4()
        m.translation = self.at(s, h, d)
        return m

    def frame(self, o, line):
        """Tilhuggede sten om åbningen på begge sider af muren."""
        pts = [Vector(p) for p in line]
        closed = o["form"] == "rose"
        if closed:
            pts.append(pts[0])
        c = Vector((o["s"], (o["sill"] + o["top"]) / 2))
        # Jævnt fordelte fuger langs omridset.
        run = [0]
        for p, q in zip(pts, pts[1:]):
            run.append(run[-1] + (q - p).length)

        def along(x):
            for k in range(len(pts) - 1):
                if x <= run[k + 1]:
                    f = (x - run[k]) / max(run[k + 1] - run[k], 1e-6)
                    return pts[k].lerp(pts[k + 1], f)
            return pts[-1]

        count = max(4, round(run[-1] / 0.42))
        wide = 0.2 if o["w"] < 2 else 0.3
        for k in range(count):
            p, q = along(run[-1] * k / count), along(run[-1] * (k + 1) / count)
            mid = (p + q) / 2
            out = Vector((-(q - p).y, (q - p).x)).normalized()
            if out.dot(mid - c) < 0:
                out = -out
            if q.y < 0 or not self.solid(*(mid + out * 0.12)) or not self.solid(*(p + out * 0.08)) or not self.solid(*(q + out * 0.08)):
                continue
            w = wide * (1.45 if k % 2 else 1) if abs((q - p).y) > abs((q - p).x) * 3 else wide * 1.15
            for side in (-1, 1):
                d0, d1 = side * (self.t / 2 - 0.12), side * (self.t / 2 + (0.07 if not self.rough else 0.045))
                quad = [p - out * 0.015, q - out * 0.015, q + out * w, p + out * w]
                verts = [self.at(x.x, x.y, d0) for x in quad] + [self.at(x.x, x.y, d1) + self.u * R.uniform(-0.006, 0.006) for x in quad]
                geo(self.group, "Kvader").piece(verts, BOX_F, tile=1.6)
        if o["form"] == "pointed" and o["sill"] > 0.3 and self.solid(o["s"], o["sill"] - 0.1):
            box(self.group, "Kvader", (o["w"] + 0.3, self.t + 0.24, 0.16), self.turned(o["s"], o["sill"] - 0.05), 0.01)

    def tracery(self, o):
        """Stavværket: stolper, små spidsbuer og cirkler; noget er faldet ud."""
        g = f"fin_{self.group}" if o["w"] < 1.6 else self.group
        outline = opening_outline(o)
        thick = 0.11 if o["w"] < 2 else 0.17

        def stroke(line, w=thick, closed=False):
            line = [Vector(p) for p in line]
            if closed:
                line.append(line[0])
            for p, q in zip(line, line[1:]):
                mid = (p + q) / 2
                if mid.y > self.top(mid.x) - 0.1 or not inside(outline, mid.x, mid.y):
                    continue
                d = (q - p).normalized() * w * 0.2
                a, b = self.at((p - d).x, (p - d).y), self.at((q + d).x, (q + d).y)
                beam(g, a, b, w, 0.2, "Kvader", up=self.v)

        s, n = o["s"], o["tracery"]
        if o["form"] == "rose":
            c = Vector((s, (o["sill"] + o["top"]) / 2))
            r = o["w"] / 2
            gone = {3, 4}
            circle = lambda q, rr, k=14: [q + Vector((math.cos(i / k * math.tau), math.sin(i / k * math.tau))) * rr for i in range(k)]
            stroke(circle(c, r * 0.3), closed=True)
            for k in range(n):
                if k in gone:
                    continue
                a = (k + 0.5) / n * math.tau
                d = Vector((math.cos(a), math.sin(a)))
                stroke([c + d * r * 0.3, c + d * r * 0.66, c + d * r * 0.98])
                b = k / n * math.tau
                if (k + 1) % n not in gone:
                    stroke(circle(c + Vector((math.cos(b), math.sin(b))) * r * 0.74, r * 0.23, 10), thick * 0.7, True)
            return
        _, spring = arch(o["w"], o["sill"], o["top"])
        light = o["w"] / n
        whole = self.profile(s) > o["top"] + 0.3
        low = spring - light * 0.1
        for k in range(1, n):
            x = s - o["w"] / 2 + k * light
            broken = R.random() < (0.22 if whole else 0.6)
            h = low if not broken else o["sill"] + (low - o["sill"]) * R.uniform(0.15, 0.6)
            line = [(x, o["sill"]), (x, (o["sill"] + h) / 2), (x, h)]
            stroke(line)
        for k in range(n):
            if R.random() < (0.12 if whole else 0.5):
                continue
            pts, _ = arch(light, low, low + light * 0.95, 5)
            stroke([(s - o["w"] / 2 + (k + 0.5) * light + x, y) for x, y in pts[1:-1]], thick * 0.85)
        if whole or R.random() < 0.4:
            top = o["top"]
            r = o["w"] * (0.2 if n > 2 else 0.17)
            c = Vector((s, low + light * 0.95 + r * (0.9 if n > 2 else 0.55)))
            if c.y + r < top:
                stroke([c + Vector((math.cos(i / 14 * math.tau), math.sin(i / 14 * math.tau))) * r for i in range(14)], thick * 0.85, True)
                if n > 2:
                    for i in range(4):
                        a = i / 4 * math.tau + math.pi / 4
                        stroke([c + Vector((math.cos(a), math.sin(a))) * r * 0.2, c + Vector((math.cos(a), math.sin(a))) * r], thick * 0.7)

    def band(self, h, height, out, lo=0.0):
        """Et bånd af tilhuggede sten langs muren (sokkel og gesims)."""
        s = self.s0
        while s < self.s1 - 0.2:
            l = min(R.uniform(0.8, 1.5), self.s1 - s)
            if all(self.solid(s + l * k, h + height * 0.7) for k in (0.04, 0.35, 0.65, 0.96)) and R.random() > 0.05:
                box(self.group, "Kvader", (l - 0.012, self.t + out * 2, height), self.turned(s + l / 2, h + height / 2), 0.008)
            s += l

    def ivy(self, amount, reach, seed):
        """Vedbend i sammenhængende flager, tættest ved foden."""
        for side in (-1, 1):
            s = self.s0 + 0.2
            while s < self.s1:
                h = 0.15
                while h < min(reach, self.top(s) + 0.2):
                    x, y = s + R.uniform(-0.2, 0.2), h + R.uniform(-0.2, 0.2)
                    patch = 0.5 + 0.5 * noise.noise(Vector((x * 0.16 + seed * 3.1, y * 0.1, seed + side * 5.0)))
                    fine = noise.noise(Vector((x * 0.7, y * 0.5, seed + side))) * 0.22
                    if patch + fine + amount + 0.06 - 0.55 * (max(0, y) / reach) ** 1.3 > 0.72 and self.solid(x, y - 0.1):
                        p = self.at(x, y, side * (self.t / 2 + R.uniform(0.04, 0.13)))
                        card(self.group, p, self.v * side, R.uniform(0.62, 0.95))
                    h += 0.4
                s += 0.4


def card(group, p, out, size):
    """Et kort med vedbend, der ligger næsten fladt mod muren."""
    n = (out + Vector((R.uniform(-0.45, 0.45), R.uniform(-0.45, 0.45), R.uniform(-0.1, 0.45)))).normalized()
    x = Vector((0, 0, 1)).cross(n).normalized()
    y = n.cross(x)
    turn = R.uniform(-0.7, 0.7)
    x, y = x * math.cos(turn) + y * math.sin(turn), y * math.cos(turn) - x * math.sin(turn)
    k = size / 2
    soft = (out + Vector((0, 0, 0.45))).normalized()
    pts = [p - x * k - y * k, p + x * k - y * k, p + x * k + y * k, p - x * k + y * k]
    normals = [(soft + (q - p) * 0.9).normalized() for q in pts]
    u = (0.004, 0.496) if R.random() < 0.5 else (0.496, 0.004)
    geo(group, "Vedbend").piece(pts, [(0, 1, 2, 3)], [[(u[0], 0.01), (u[1], 0.01), (u[1], 0.99), (u[0], 0.99)]], tone=R.uniform(0.1, 0.45), normals=normals)


def tuft(group, p, size):
    """En græstot af to krydsende kort."""
    a = R.uniform(0, 3.14)
    for k in range(2):
        x = Vector((math.cos(a + k * 1.57), math.sin(a + k * 1.57), 0)) * size * 0.5
        up = Vector((0, 0, size))
        pts = [p - x - up * 0.06, p + x - up * 0.06, p + x + up, p - x + up]
        geo(f"fin_{group}", "Vedbend").piece(pts, [(0, 1, 2, 3)], [[(0.504, 0.01), (0.996, 0.01), (0.996, 0.99), (0.504, 0.99)]], tone=R.uniform(0.6, 1.0), normals=[Vector((0, 0, 1))] * 4)


# --- Kirken og klosteret ------------------------------------------------------


def group_of(wid):
    if wid.startswith("mur_"):
        return "gaard"
    return "gang" if wid.split("_")[0] in ("gang", "kapitel", "sal", "spisesal", "vestfloej", "vestmur") else "kirke"


# Vedbend: mængde og hvor højt den når.
IVY_ON = {
    "taarn_nord": (0.3, 15), "taarn_vest": (0.12, 11), "taarn_oest": (0.24, 10), "nordskib": (0.25, 7), "vestfront": (0.02, 8), "sydarkade": (0.0, 9), "nordarkade": (0.2, 8),
    "kor_nord": (0.22, 9), "kor_syd": (0.2, 8), "oestgavl": (0.12, 10), "sydgavl": (0.05, 9), "syd_oest": (0.15, 8), "nord_oest": (0.28, 9), "nord_vest": (0.3, 5), "sydskib": (0.02, 6),
    "gang_nord": (0.05, 3.5), "gang_oest": (0.14, 3.5), "gang_syd": (0.2, 3.5), "gang_vest": (0.2, 3.4), "kapitel_vest": (0.08, 5), "kapitel_oest": (0.25, 6), "kapitel_syd": (0.14, 5), "spisesal_nord": (0.1, 5), "spisesal_syd": (0.24, 6), "spisesal_vest": (0.2, 9), "spisesal_oest": (0.25, 5), "vestfloej": (0.12, 5),
    "mur_nord": (0.2, 1.4), "mur_oest": (0.24, 1.4), "mur_syd": (0.12, 1.4), "mur_vest": (0.16, 1.4),
}


def build_walls():
    walls = {}
    for i, spec in enumerate(PLAN["walls"]):
        w = Wall(spec, group_of(spec["id"]))
        w.build()
        if not w.rough and not w.id.startswith("gang"):
            w.band(0, 0.5, 0.1)
            if not w.id.endswith("arkade") and w.id != "korsbue":
                w.band(2.0 if w.id not in ("taarn_vest", "taarn_nord", "taarn_oest", "taarn_syd") else 9.6, 0.18, 0.09)
        if w.id.startswith("taarn"):
            w.band(14.6, 0.22, 0.12)
        if w.id in IVY_ON:
            w.ivy(*IVY_ON[w.id], i + 1)
        walls[w.id] = w
    return walls


def build_corners(walls):
    """Kvadersten i hjørnerne, skiftevis langs den ene og den anden mur."""
    ends = {}
    for w in walls.values():
        if w.field or w.rough or w.id.startswith("gang"):
            continue
        for s, dirn in ((0, w.u), (w.len, -w.u)):
            p = w.a + w.u * s
            ends.setdefault((round(p.x, 1), round(p.y, 1)), []).append((w, s, dirn))
    for (e, n), list_ in ends.items():
        top = min(w.top(min(max(s, 0.05), w.len - 0.05)) for w, s, _ in list_)
        t = max(w.t for w, _, _ in list_) + 0.11
        h, k = 0.5, 0
        while h < top - 0.25:
            hh = R.uniform(0.32, 0.46)
            d = list_[k % len(list_)][2]
            l = R.uniform(0.3, 0.55)
            m = Matrix((d, Vector((-d.y, d.x, 0)), Vector((0, 0, 1)))).transposed().to_4x4()
            m.translation = Vector((e, n, h + hh / 2)) + d * l / 2
            box("kirke", "Kvader", (t + l, t, hh - 0.014), m, 0.01)
            h += hh
            k += 1


def build_piers(walls):
    """Halvsøjler med kapitæler på arkadernes piller og i koret."""
    for wid in ("sydarkade", "nordarkade"):
        w = walls[wid]
        for k in range(1, 5):
            s = 5.6 * k
            top = min(w.top(s - 0.3), w.top(s + 0.3))
            for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                r = 0.2
                off = 0.65 if d[0] else w.t / 2
                p = w.at(s + d[0] * off, 0, d[1] * off)
                hi = min(3.0 if d[0] else 6.4, top - 0.1)
                if hi < 0.8:
                    continue
                lathe("kirke", "Kvader", [(0, 0.34, 0.34, 0), (0.55, 0.34, 0.34, 0), (0.68, r, r, 0), (hi - 0.02, r, r, 0)], Matrix.Translation(p), 10)
                if hi in (3.0, 6.4):
                    lathe("kirke", "Kvader", [(hi - 0.35, r, r, 0), (hi - 0.3, r + 0.05, r + 0.05, 0), (hi - 0.05, r + 0.15, r + 0.15, 0), (hi + 0.08, r + 0.17, r + 0.17, 0)], Matrix.Translation(p), 10)


def build_buttresses():
    W, D = PLAN["buttress"]["width"], PLAN["buttress"]["depth"]
    for e, n, de, dn, h in PLAN["buttresses"]:
        out = Vector((de, dn, 0))
        side = Vector((-dn, de, 0))
        m = Matrix((side, out, Vector((0, 0, 1)))).transposed().to_4x4()
        m.translation = Vector((e, n, 0))
        h1, h2 = h * 0.52, h * 0.88
        prof = [(-0.15, -0.4), (D, -0.4), (D, h1), (D * 0.58, h1 + 0.55), (D * 0.58, h2), (-0.15, h2 + 0.9)]
        pts = [m @ Vector((x, y, z)) for x in (-W / 2, W / 2) for y, z in prof]
        k = len(prof)
        faces = [tuple(range(k)), tuple(range(2 * k - 1, k - 1, -1))] + [(i, (i + 1) % k, (i + 1) % k + k, i + k) for i in range(k)]
        t = TEXTURED["Mur"][2]
        o = R.random()
        uvs = []
        for f in faces:
            loc = [(prof[i % k][0], prof[i % k][1], -W / 2 if i < k else W / 2) for i in f]
            uvs.append([((y if len(f) == k else x) / t + o, z / t) for y, z, x in loc])
        geo("kirke", "Mur").piece(pts, faces, uvs, tone=0.5)
        for (y0, z0), (y1, z1) in (((D, h1), (D * 0.58, h1 + 0.55)), ((D * 0.58, h2), (-0.1, h2 + 0.9))):
            mid = m @ Vector((0, (y0 + y1) / 2 + 0.03, (z0 + z1) / 2 + 0.03))
            slope = math.atan2(z1 - z0, y1 - y0)
            cap = Matrix.Translation(mid) @ m.to_3x3().to_4x4() @ Matrix.Rotation(slope, 4, "X")
            box("kirke", "Kvader", (W + 0.12, math.hypot(y1 - y0, z1 - z0) + 0.12, 0.13), cap, 0.012)
        for z in np.arange(0.2, h2 - 0.3, 0.42):
            if R.random() < 0.6:
                dd = D if z + 0.4 < h1 else D * 0.58
                if h1 - 0.4 < z < h1 + 0.55:
                    continue
                q = m @ Vector((R.choice((-1, 1)) * (W / 2 - 0.16), dd - 0.14, z + 0.2))
                qq = m.to_3x3().to_4x4()
                qq.translation = q
                box("kirke", "Kvader", (0.4, 0.36, 0.39), qq, 0.008)


FLOORS = [("kirke", -19.4, 15.4, -7.4, 7.4), ("kirke", 8.6, 15.4, -13.4, -7.4), ("kirke", 8.6, 15.4, 7.4, 13.4), ("kirke", 16.6, 27.4, -3.9, 3.9), ("gang", -17.5, 5.5, -11.1, -8.6), ("gang", -17.5, 5.5, -31.5, -28.9), ("gang", -17.5, -14.9, -28.9, -11.1), ("gang", 2.9, 5.5, -28.9, -11.1), ("gang", 6.5, 14.5, -21.5, -14.6)]


def build_floors():
    """Gulvfliser i forbandt; frosten har løftet nogle, og andre er væk under græsset."""
    for group, e0, e1, n0, n1 in FLOORS:
        n, row = n0, 0
        while n < n1 - 0.3:
            d = min(R.uniform(0.6, 0.85), n1 - n)
            e = e0 - (row % 2) * 0.4
            while e < e1 - 0.2:
                l = min(R.uniform(0.7, 1.15), e1 - e)
                ce, cn = max(e + l / 2, e0 + l / 2), n + d / 2
                keep = noise.noise(Vector((ce * 0.17, cn * 0.17, 4))) + noise.noise(Vector((ce * 0.9, cn * 0.9, 8))) * 0.45 > -0.12
                if keep:
                    m = Matrix.Translation((ce, cn, R.uniform(-0.03, 0.022))) @ Euler((R.gauss(0, 0.014), R.gauss(0, 0.014), R.gauss(0, 0.012))).to_matrix().to_4x4()
                    box(f"fin_{group}", "Kvader", (l - 0.035, d - 0.035, 0.14), m, 0.008)
                e += l
            n += d
            row += 1
    # Tre gravsten i korets gulv og trinnet op til alteret.
    for n in (-1.4, 0.1, 1.6):
        box("kirke", "Kvader", (2, 1, 0.16), place(19.6, n, 0.03, R.uniform(-0.02, 0.02)), 0.01)
    box("kirke", "Kvader", (3.4, 5.2, 0.26), place(25.7, 0, 0.04), 0.015)


def build_rubble():
    for e, n, r, h in PLAN["rubble"]:
        g = "kirke" if n > -14 and not (n < -8 and e < 6) else "gang"
        for k in range(int(r * r * 7 + 8)):
            a, d = R.uniform(0, math.tau), r * abs(R.gauss(0, 0.62))
            if d > r * 1.7:
                continue
            x, y = e + math.cos(a) * d, n + math.sin(a) * d
            size = R.uniform(0.2, 0.42) * (1.5 if R.random() < 0.18 else 1)
            z = h * max(0, 1 - (d / r) ** 2) * R.uniform(0.35, 1) + size * 0.18
            rock(g if d < r else f"fin_{g}", (size * R.uniform(1.1, 1.9), size * R.uniform(0.8, 1.2), size * R.uniform(0.6, 0.95)), (x, y, z))
        for k in range(int(r * 3)):
            a, d = R.uniform(0, math.tau), r * R.uniform(0.2, 1.1)
            tuft(g, Vector((e + math.cos(a) * d, n + math.sin(a) * d, h * max(0, 1 - (d / r) ** 2) * 0.7 + 0.02)), R.uniform(0.4, 0.8))
    for spec in PLAN["walls"]:
        g = group_of(spec["id"])
        a = Vector((*spec["from"], 0))
        d = Vector((*spec["to"], 0)) - a
        L = d.length
        v = Vector((-d.y, d.x, 0)).normalized()
        w = next(x for x in WALLS.values() if x.id == spec["id"])
        s = 0.3
        while s < L:
            h = w.profile(s)
            full = max(p[1] for p in spec["top"])
            if R.random() < 0.85 * min(1, max(0, 1 - h / max(full, 1.3))) + 0.06:
                p = a + d * (s / L) + v * (w.t / 2 + abs(R.gauss(0, 0.7))) * R.choice((-1, 1))
                size = R.uniform(0.14, 0.36)
                gz = ground(p.x, p.y)
                rock(f"fin_{g}", (size * 1.5, size, size * 0.8), (p.x, p.y, gz + size * 0.2))
            s += R.uniform(0.3, 0.7)


def build_wood():
    """Resterne af tagværket: halvtaget over den nordre korsgang og spærene i spisesalen."""
    for e in np.arange(-6.2, 5.4, 0.95):
        if R.random() < 0.12:
            continue
        beam("gang", (e, -8.45, 5.0), (e + R.uniform(-0.05, 0.05), -11.9, 3.62), 0.15, 0.18)
    beam("gang", (-6.6, -8.65, 4.75), (5.4, -8.65, 4.75), 0.18, 0.2)
    for i, t in enumerate(np.arange(0.03, 1, 0.115)):
        e = -5.0 + R.uniform(-0.8, 1.4)
        while e < 5.3:
            l = R.uniform(1.2, 2.6)
            end = min(e + l, 5.45)
            keep = noise.noise(Vector((e * 0.4, t * 3, 2))) > -0.12 + 0.35 * (e < -2.5)
            if keep:
                y, z = -8.45 - 3.55 * t, 5.12 - 1.42 * t
                a, b = Vector((e, y, z)), Vector((end - 0.03, y + R.uniform(-0.03, 0.03), z + R.uniform(-0.02, 0.02)))
                beam("gang", a, b, 0.4, 0.03, up=Vector((0, 0.37, 0.93)))
            e = end
    for e, parts in ((-14.6, "abcd"), (-11, "abd"), (-7.4, "a")):
        h = 5.5
        if "a" in parts:
            beam("gang", (e, -41.2, h), (e, -31.8, h), 0.3, 0.32)
        if "b" in parts:
            beam("gang", (e, -40.9, h + 0.1), (e, -36.5, h + 3.7), 0.2, 0.24)
        if "c" in parts:
            beam("gang", (e, -32.1, h + 0.1), (e, -36.6, h + 3.8), 0.2, 0.24)
        if "d" in parts:
            beam("gang", (e, -36.5, h), (e, -36.5, h + (3.6 if "c" in parts else 2.2)), 0.2, 0.2)
    beam("gang", (-14.8, -34.4, 7.5), (-10.6, -34.9, 7.2), 0.14, 0.16)


# --- Løse ting ----------------------------------------------------------------


def gothic_panel(group, m, w, h, depth, n):
    """Blindfelter med spidsbuer på en flade (y, z), ud ad x."""
    for k in range(n):
        y = -w / 2 + (k + 0.5) * w / n
        pts, _ = arch(w / n * 0.78, 0.06, h - 0.06, 4)
        line = [m @ Vector((depth, y + x, z)) for x, z in pts]
        for a, b in zip(line, line[1:]):
            beam(group, a, b, 0.05, 0.05, "Kvader", up=m.to_3x3() @ Vector((1, 0, 0)))


def fit_altar(f):
    m = place(f["e"], f["n"], 0.15, f["turn"])
    box("kirke", "Kvader", (0.9, 2.3, 0.78), m @ Matrix.Translation((0, 0, 0.39)), 0.012)
    gothic_panel("fin_kirke", m, 2.2, 0.78, -0.46, 5)
    # Pladen er knækket, og det ene stykke er gledet ned.
    slab2d("kirke", "Kvader", [(-1.4, -0.55), (0.35, -0.55), (0.62, 0.05), (0.42, 0.55), (-1.4, 0.55)], 0.17, m @ Matrix.Translation((0, 0, 0.87)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), 0.02)
    slab2d("kirke", "Kvader", [(0.5, -0.55), (1.36, -0.52), (1.38, 0.55), (0.56, 0.55), (0.76, 0.05)], 0.17, m @ Matrix.Translation((-0.1, 0.16, 0.76)) @ Matrix.Rotation(-0.2, 4, "X") @ Matrix.Rotation(math.pi / 2, 4, "Y"), 0.02)


def fit_font(f):
    m = place(f["e"], f["n"], 0, f["turn"], 0.05)
    lathe("kirke", "Kvader", [(-0.1, 0.44, 0.44, 0), (0.14, 0.44, 0.44, 0), (0.2, 0.24, 0.24, 0), (0.55, 0.2, 0.2, 0), (0.72, 0.42, 0.42, 0), (1.06, 0.46, 0.46, 0), (1.08, 0.36, 0.36, 0), (0.86, 0.26, 0.26, 0)], m, 8)


def fit_bell(f):
    m = place(f["e"], f["n"], 0.5, f["turn"]) @ Matrix.Rotation(1.18, 4, "Y") @ Matrix.Translation((0, 0, -0.45))
    prof = [(0, 0.7), (0.1, 0.66), (0.3, 0.52), (0.62, 0.42), (0.92, 0.37), (1.05, 0.25), (1.1, 0.02)]
    crack = lambda k, a: 1 - (0.35 if a < 0.2 and k < 2 else 0)
    lathe("kirke", "Bronze", [(h, r, r, 0) for h, r in prof], m, 18, crack)
    lathe("kirke", "Moerk", [(-0.005, 0.6, 0.6, 0), (0.0, 0.6, 0.6, 0)], m, 14)
    for h, r in ((0.16, 0.65), (0.86, 0.4)):
        lathe("kirke", "Bronze", [(h - 0.02, r, r, 0), (h, r + 0.025, r + 0.025, 0), (h + 0.02, r, r, 0)], m, 18)
    beam("kirke", m @ Vector((0, -0.16, 1.06)), m @ Vector((0, 0.16, 1.24)), 0.07, 0.07, "Bronze")
    beam("kirke", (f["e"] - 1.3, f["n"] - 0.8, 0.2), (f["e"] + 0.9, f["n"] - 1.5, 0.5), 0.26, 0.28)


def fit_well(f):
    m = place(f["e"], f["n"], 0, 0)
    for k in range(3):
        for i in range(10):
            a = (i + 0.5 * (k % 2)) / 10 * math.tau
            if k == 2 and i in (2, 3):
                continue
            q = m @ Matrix.Rotation(a, 4, "Z") @ Matrix.Translation((1.12, 0, 0.13 + k * 0.28)) @ Matrix.Rotation(R.uniform(-0.03, 0.03), 4, "Z")
            box("gang", "Kvader", (0.34 + (0.08 if k == 2 else 0), 0.74, 0.27), q, 0.02)
    lathe("gang", "Moerk", [(0.05, 1, 1, 0), (0.06, 1, 1, 0)], m, 12)
    for y in (-1.15, 1.15):
        beam("gang", m @ Vector((0, y, 0)), m @ Vector((0.04, y * 0.98, 2.3 if y > 0 else 1.2)), 0.15, 0.15, "Trae")
    beam("gang", m @ Vector((0.05, 1.25, 2.2)), m @ Vector((0.9, -0.9, 0.7)), 0.13, 0.13, "Trae")


def fit_coffin(f, is_open):
    m = place(f["e"], f["n"], 0, f["turn"])
    for x, y, sx, sy in ((0, -0.38, 2.1, 0.14), (0, 0.38, 2.1, 0.14), (-0.98, 0, 0.14, 0.62), (0.98, 0, 0.14, 0.62)):
        box("gang", "Kvader", (sx, sy, 0.62), m @ Matrix.Translation((x, y, 0.33)), 0.008)
    box("gang", "Moerk", (1.84, 0.62, 0.02), m @ Matrix.Translation((0, 0, 0.12)))
    lid = Matrix.Translation((0.12, 0.72, 0.42)) @ Matrix.Rotation(0.12, 4, "Z") @ Matrix.Rotation(-0.95, 4, "X") if is_open else Matrix.Translation((0.03, 0.02, 0.73)) @ Matrix.Rotation(0.05, 4, "Z")
    slab2d("gang", "Kvader", [(-0.5, -1.1), (0.5, -1.1), (0.5, 1.1), (-0.5, 1.1)], 0.16, m @ lid @ Matrix.Rotation(math.pi / 2, 4, "Z") @ Matrix.Rotation(-math.pi / 2, 4, "Y"), 0.035)
    cross = m @ lid @ Matrix.Translation((0, 0, 0.09))
    box("gang", "Kvader", (1.5, 0.1, 0.05), cross, 0.004)
    box("gang", "Kvader", (0.1, 0.56, 0.05), cross @ Matrix.Translation((0.36, 0, 0)), 0.004)


def fit_mausoleum(f):
    global GROUND_SHIFT
    z = ground(f["e"], f["n"])
    L, W, H = 4.6, 3.8, 3.0
    turn = f["turn"]
    c, s = math.cos(turn), math.sin(turn)
    at = lambda x, y: [f["e"] + x * c - y * s, f["n"] + x * s + y * c]
    corners = [at(-L / 2, -W / 2), at(L / 2, -W / 2), at(L / 2, W / 2), at(-L / 2, W / 2)]
    gable = [[0, H], [W / 2, H + 1.5], [W, H]]
    specs = [
        {"id": "grav_syd", "from": corners[0], "to": corners[1], "t": 0.42, "top": [[0, H], [L, H]]},
        {"id": "grav_oest", "from": corners[1], "to": corners[2], "t": 0.42, "top": gable, "openings": [{"s": W / 2, "w": 0.7, "sill": 1.7, "top": 2.9, "form": "pointed"}]},
        {"id": "grav_nord", "from": corners[2], "to": corners[3], "t": 0.42, "top": [[0, H], [L, H]]},
        {"id": "grav_vest", "from": corners[3], "to": corners[0], "t": 0.42, "top": gable, "openings": [{"s": W / 2, "w": 1.3, "sill": 0, "top": 2.5, "form": "pointed"}]},
    ]
    before = {k: len(g.v) for k, g in GEO.items()}
    for i, spec in enumerate(specs):
        w = Wall(spec, "gaard")
        if "oest" in spec["id"] or "vest" in spec["id"]:
            w.steps = [(a, b, w.profile((a + b) / 2) - 0.12) for a, b, _ in w.steps]
        w.build()
        w.band(0, 0.35, 0.09)
        w.ivy(0.24 if i in (0, 2) else 0.02, 4, 60 + i)
    m = place(f["e"], f["n"], 0, turn)
    # Stentaget: rækker af plader; et par mangler, og toppen bærer et kors.
    pitch = math.atan2(1.5, W / 2)
    for side in (-1, 1):
        for row in range(5):
            x = -L / 2 - 0.3
            while x < L / 2 + 0.2:
                l = min(R.uniform(0.7, 1.1), L / 2 + 0.3 - x)
                d = (row + 0.5) / 5
                if not (side == 1 and row in (1, 2) and -0.6 < x < 0.5):
                    q = m @ Matrix.Translation((x + l / 2, side * (W / 2 + 0.28) * d, H + 1.72 - 1.74 * d + (4 - row) * 0.012)) @ Matrix.Rotation(-side * pitch, 4, "X")
                    box("gaard", "Kvader", (l - 0.02, 0.6, 0.1), q, 0.01)
                x += l
    beam("gaard", m @ Vector((-L / 2 - 0.3, 0, H + 1.72)), m @ Vector((L / 2 + 0.3, 0, H + 1.72)), 0.22, 0.2, "Kvader")
    cross(("gaard"), m @ Matrix.Translation((-L / 2 - 0.1, 0, H + 1.8)), 0.8, 0.09)
    # Portalen: to søjler, trin og jerndøren på klem.
    for y in (-0.95, 0.95):
        lathe("gaard", "Kvader", [(0, 0.2, 0.2, 0), (0.25, 0.2, 0.2, 0), (0.32, 0.13, 0.13, 0), (2.2, 0.12, 0.12, 0), (2.4, 0.2, 0.2, 0), (2.5, 0.21, 0.21, 0)], m @ Matrix.Translation((-L / 2 - 0.4, y, 0)), 10)
    box("gaard", "Kvader", (0.55, 2.5, 0.22), m @ Matrix.Translation((-L / 2 - 0.38, 0, 2.62)), 0.012)
    for k in range(2):
        box("gaard", "Kvader", (0.5 + 0.4 * (1 - k), 2.5 - 0.5 * k, 0.16), m @ Matrix.Translation((-L / 2 - 0.5, 0, 0.02 + 0.14 * k)), 0.012)
    box("gaard", "Moerk", (0.02, 1.5, 2.6), m @ Matrix.Translation((-L / 2 + 0.7, 0, 1.25)))
    gate = m @ Matrix.Translation((-L / 2 + 0.05, -0.62, 0)) @ Matrix.Rotation(0.5, 4, "Z")
    iron_gate(gate, 1.2, 2.3, 0.1)
    # Alt er bygget om gulvets niveau; flyt det ned på jorden.
    for k, g in GEO.items():
        for i in range(before.get(k, 0), len(g.v)):
            g.v[i].z += z


def iron_gate(m, w, h, arch_h=0.25, group="gaard"):
    """En låge af smedejern langs +y, hængslet i origo."""
    n = max(4, round(w / 0.17))
    top = lambda y: h + arch_h * math.sin(max(0, min(1, y / w)) * math.pi)
    for k in range(n + 1):
        y = w * k / n
        if 0 < k < n and R.random() < 0.07:
            continue
        thick = 0.045 if k in (0, n) else 0.024
        bend = R.uniform(-0.02, 0.02)
        beam(group, m @ Vector((0, y, 0.08)), m @ Vector((bend, y, top(y) + 0.14)), thick, thick, "Jern")
        if 0 < k < n:
            box(f"fin_{group}", "Jern", (0.012, 0.06, 0.12), m @ Matrix.Translation((bend, y, top(y) + 0.18)), 0, taper=0.85)
    for z in (0.18, h * 0.5, h * 0.92):
        beam(group, m @ Vector((0, 0, z)), m @ Vector((0, w, z)), 0.035, 0.035, "Jern")
    for k in range(3):
        c = m @ Vector((0, w * (k + 0.5) / 3, h * 0.71))
        ring = [c + m.to_3x3() @ Vector((0, math.cos(a), math.sin(a))) * w / 7.5 for a in np.linspace(0, math.tau, 11)]
        for a, b in zip(ring, ring[1:]):
            beam(f"fin_{group}", a, b, 0.018, 0.018, "Jern")


def cross(group, m, h, t, ring=False, mat="Kvader"):
    w = h * 0.36
    a = t * 0.85
    y = h * 0.64
    out = [(-a, 0), (a, 0), (a * 0.85, y - a), (w, y - a * 1.1), (w, y + a * 1.1), (a * 0.85, y + a), (a, h), (-a, h), (-a * 0.85, y + a), (-w, y + a * 1.1), (-w, y - a * 1.1), (-a * 0.85, y - a)]
    slab2d(group, mat, out, t * 1.3, m, t * 0.18)
    if ring:
        c = Vector((0, 0, y))
        pts = [m @ (c + Vector((0, math.cos(x), math.sin(x))) * w * 0.62) for x in np.linspace(0, math.tau, 17)]
        for p, q in zip(pts, pts[1:]):
            beam(group, p, q, t * 0.9, t * 0.9, mat, up=m.to_3x3() @ Vector((1, 0, 0)))


def fit_lantern(f):
    """Dødslygten: en slank stentårnlygte, hvor lyset brænder for de døde."""
    z = ground(f["e"], f["n"])
    m = place(f["e"], f["n"], z)
    for k, (r, h) in enumerate(((1.05, 0.2), (0.82, 0.42), (0.62, 0.64))):
        lathe("gaard", "Kvader", [(h - 0.34, r, r, 0), (h - 0.03, r, r, 0), (h, r - 0.03, r - 0.03, 0)], m, 8)
    lathe("gaard", "Kvader", [(0.6, 0.42, 0.42, 0), (0.82, 0.36, 0.36, 0), (2.9, 0.32, 0.32, 0), (3.02, 0.44, 0.44, 0), (3.2, 0.54, 0.54, 0), (3.28, 0.54, 0.54, 0)], m, 8)
    for i in range(6):
        a = (i + 0.5) / 6 * math.tau
        p = m @ Vector((math.cos(a) * 0.42, math.sin(a) * 0.42, 3.26))
        lathe("gaard", "Kvader", [(0, 0.075, 0.075, 0), (0.1, 0.05, 0.05, 0), (0.78, 0.05, 0.05, 0), (0.92, 0.085, 0.085, 0)], Matrix.Translation(p), 6)
    lathe("gaard", "Kvader", [(4.16, 0.56, 0.56, 0), (4.28, 0.58, 0.58, 0), (4.4, 0.46, 0.46, 0), (5.35, 0.09, 0.09, 0), (5.45, 0.12, 0.12, 0)], m, 8)
    cross("gaard", m @ Matrix.Translation((0, 0, 5.4)), 0.55, 0.06)


def fit_mourner(f):
    """Den sørgende: en figur i kutte med bøjet hoved på en sokkel. Ansigtet er kun skygge."""
    z = ground(f["e"], f["n"])
    m = place(f["e"], f["n"], z, f["turn"] + math.pi, 0.05)
    box("gaard", "Kvader", (1, 1, 0.2), m @ Matrix.Translation((0, 0, 0.05)), 0.015)
    box("gaard", "Kvader", (0.78, 0.78, 0.5), m @ Matrix.Translation((0, 0, 0.4)), 0.012)
    b = m @ Matrix.Translation((0, 0, 0.64))
    fold = lambda k, a: 1 + (0.09 * math.sin(a * 7 + k * 0.25) + 0.05 * math.sin(a * 12 + 1)) * max(0, 1 - k / 7)
    lathe("gaard", "Kvader", [(0, 0.36, 0.34, 0), (0.12, 0.33, 0.32, 0), (0.4, 0.28, 0.29, 0.0), (0.7, 0.24, 0.27, 0.01), (0.95, 0.22, 0.28, 0.03), (1.12, 0.21, 0.3, 0.05), (1.24, 0.17, 0.25, 0.08), (1.32, 0.11, 0.13, 0.11)], b, 28, fold)
    # Hætten hælder frem; åbningen er mørk.
    hood = b @ Matrix.Translation((0.14, 0, 1.27)) @ Matrix.Rotation(0.5, 4, "Y")
    lathe("gaard", "Kvader", [(-0.06, 0.14, 0.15, 0), (0.04, 0.17, 0.165, 0), (0.17, 0.175, 0.16, 0), (0.27, 0.13, 0.12, -0.02), (0.34, 0.05, 0.05, -0.05)], hood, 16)
    lathe("gaard", "Moerk", [(-0.01, 0.075, 0.1, 0), (0.035, 0.065, 0.09, 0)], hood @ Matrix.Translation((0.145, 0, 0.09)) @ Matrix.Rotation(math.pi / 2, 4, "Y"), 12)
    # Ærmerne mødes foran i foldede hænder.
    for s in (-1, 1):
        a, c, d = b @ Vector((0.06, 0.24 * s, 1.14)), b @ Vector((0.2, 0.25 * s, 0.86)), b @ Vector((0.33, 0.05 * s, 0.93))
        for p, q, r0, r1 in ((a, c, 0.09, 0.09), (c, d, 0.1, 0.075)):
            zz = (q - p)
            rot = zz.to_track_quat("Z", "Y").to_matrix().to_4x4()
            rot.translation = p
            lathe("gaard", "Kvader", [(-0.04, r0 * 0.6, r0 * 0.6, 0), (0, r0, r0, 0), (zz.length, r1, r1, 0), (zz.length + 0.03, r1 * 0.6, r1 * 0.6, 0)], rot, 10)
    box("gaard", "Kvader", (0.09, 0.08, 0.15), b @ Matrix.Translation((0.36, 0, 0.98)) @ Matrix.Rotation(0.4, 4, "Y"), 0.008)


def fit_dead_tree(f):
    z = ground(f["e"], f["n"])
    rnd = random.Random(12)

    def limb(p, d, length, r, depth):
        steps = max(2, int(length / 0.45))
        rings = []
        for k in range(steps + 1):
            rings.append((p.copy(), r * (1 - 0.55 * k / steps), d.copy()))
            d = (d + Vector((rnd.gauss(0, 0.16), rnd.gauss(0, 0.16), rnd.gauss(0.02, 0.1)))).normalized()
            p = p + d * length / steps
        seg = 9 if depth == 0 else 6 if depth < 3 else 4
        pts, faces, uvs = [], [], []
        for k, (c, rad, dd) in enumerate(rings):
            x = dd.orthogonal().normalized()
            x = (Vector((1, 0, 0)) - dd * dd.x).normalized() if abs(dd.x) < 0.9 else x
            y = dd.cross(x)
            for i in range(seg):
                a = i / seg * math.tau
                flare = 1 + (0.75 * max(0, 1 - k / 1.6) * (0.7 + 0.5 * math.sin(a * 4 + 1)) if depth == 0 else 0)
                pts.append(c + (x * math.cos(a) + y * math.sin(a)) * rad * flare)
        t = tile_of("Bark")
        for k in range(steps):
            for i in range(seg):
                j = (i + 1) % seg
                faces.append((k * seg + i, k * seg + j, (k + 1) * seg + j, (k + 1) * seg + i))
                v0, v1 = k * length / steps / t, (k + 1) * length / steps / t
                rep = max(1, round(r * math.tau / t))
                uvs.append([(i / seg * rep, v0), ((i + 1) / seg * rep, v0), ((i + 1) / seg * rep, v1), (i / seg * rep, v1)])
        faces.append(tuple(steps * seg + i for i in range(seg)))
        uvs.append([(0.5, 0.5)] * seg)
        geo("gaard" if depth < 3 else "fin_gaard", "Bark").piece(pts, faces, uvs)
        if depth >= 4:
            return
        for k in range(3 if depth else 6):
            t0 = rnd.uniform(0.4, 1) if depth else 0.45 + 0.55 * k / 5
            c, rad, dd = rings[min(steps, int(t0 * steps))]
            a = rnd.uniform(0, math.tau)
            side = (dd.orthogonal().normalized() * math.cos(a) + dd.cross(dd.orthogonal().normalized()) * math.sin(a))
            limb(c, (dd * 0.55 + side * 0.85 + Vector((0, 0, 0.12))).normalized(), length * rnd.uniform(0.45, 0.66), rad * rnd.uniform(0.5, 0.68), depth + 1)

    limb(Vector((f["e"], f["n"], z - 0.3)), Vector((0.1, 0.06, 1)).normalized(), 5.2, 0.4, 0)


def fit_cart(f):
    z = ground(f["e"], f["n"])
    m = place(f["e"], f["n"], z + 0.42, f["turn"], 0.0, 0.2) @ Matrix.Rotation(0.13, 4, "X")
    for k in range(6):
        if k != 3:
            box("fin_kirke", "Trae", (2.2 - R.uniform(0, 0.4), 0.19, 0.04), m @ Matrix.Translation((0, -0.5 + k * 0.2, 0)), 0.01)
    for y in (-0.62, 0.62):
        beam("fin_kirke", m @ Vector((-1.15, y, 0.02)), m @ Vector((2.1, y * 0.8, -0.05)), 0.08, 0.1)
        beam("fin_kirke", m @ Vector((-1.1, y, 0.3)), m @ Vector((1.1, y, 0.3)), 0.04, 0.2)
    beam("fin_kirke", m @ Vector((-0.1, -0.95, -0.1)), m @ Vector((-0.1, 0.95, -0.1)), 0.09, 0.09)
    for q in (m @ Matrix.Translation((-0.1, -0.86, -0.1)), place(f["e"] - 0.6, f["n"] + 1.5, z + 0.1, 0.4) @ Matrix.Rotation(1.45, 4, "X")):
        rim = [q @ Vector((math.cos(a) * 0.55, 0, math.sin(a) * 0.55)) for a in np.linspace(0, math.tau, 15)]
        for a, b in zip(rim, rim[1:]):
            beam("fin_kirke", a, b, 0.09, 0.07, up=q.to_3x3() @ Vector((0, 1, 0)))
        for k in range(4):
            a = k / 4 * math.pi
            d = Vector((math.cos(a), 0, math.sin(a))) * 0.53
            beam("fin_kirke", q @ -d, q @ d, 0.05, 0.05)


def fit_fallen(f):
    e, n = f["e"], f["n"]
    beam("gang", (e - 3.6, n - 1.2, 0.18), (e + 3.4, n + 0.4, 0.34), 0.26, 0.3)
    beam("gang", (e - 2, n + 1.9, 0.15), (e + 2.2, n - 1.4, 1.0), 0.2, 0.24)
    beam("gang", (e + 0.4, n + 2.4, 0.12), (e + 4.2, n + 1.4, 0.16), 0.17, 0.2)
    for k in range(9):
        a = R.uniform(0, math.tau)
        box("fin_gang", "Trae", (R.uniform(0.7, 1.7), 0.18, 0.03), place(e + math.cos(a) * R.uniform(0.6, 3), n + math.sin(a) * R.uniform(0.5, 2), 0.06, R.uniform(0, 3), R.uniform(-0.05, 0.05), R.uniform(-0.05, 0.05)), 0.008)


# --- Kirkegården --------------------------------------------------------------


def arc_top(w, h, pointed):
    if pointed:
        pts, _ = arch(w, 0, h, 5)
        return pts
    r = w / 2
    # En rund top på to skuldre.
    k = r * 0.8
    return [(-r, -0.3), (r, -0.3), (r, h - k - 0.07), (k, h - k)] + [(math.cos(a) * k, h - k + math.sin(a) * k) for a in np.linspace(0, math.pi, 9)[1:-1]] + [(-k, h - k), (-r, h - k - 0.07)]


def build_graves():
    for g in PLAN["graves"]:
        e, n, k = g["e"], g["n"], g["scale"]
        z = ground(e, n)
        m = place(e, n, z, g["turn"], g["lean"], g["pitch"])
        form = g["form"]
        tone = R.random()
        if form in ("rund", "spids"):
            w, h = 0.66 * k, 1.05 * k
            slab2d("gaard", "Kvader", [(x, max(y, -0.3)) for x, y in arc_top(w, h, form == "spids")] if form == "rund" else [(x, -0.3 if y == 0 else y) for x, y in arc_top(w, h, True)], 0.15, m, 0.022, tone)
            # Et forsænket skriftfelt med et lille kors.
            cross("fin_gaard", m @ Matrix.Translation((0.075, 0, h * 0.48)), h * 0.3, 0.03)
            for q in range(3):
                box("fin_gaard", "Kvader", (0.02, w * R.uniform(0.4, 0.62), 0.028), m @ Matrix.Translation((0.078, 0, h * (0.38 - q * 0.085))), 0.002, tone * 0.5)
        elif form in ("kors", "ringkors"):
            box("gaard", "Kvader", (0.42, 0.62 * k, 0.42), m @ Matrix.Translation((0, 0, 0)), 0.015, tone, 0.1)
            cross("gaard", m @ Matrix.Translation((0, 0, 0.12)), (1.2 if form == "kors" else 1.65) * k, 0.1 * k, form == "ringkors")
        elif form == "plade":
            flat = place(e + 0.9, n, z + 0.05, g["turn"], g["lean"] * 0.3, g["pitch"] * 0.25)
            slab2d("gaard", "Kvader", [(-0.42, -0.95), (0.42, -0.95), (0.42, 0.15), (0.1, 0.3), (-0.42, 0.12)], 0.14, flat @ Matrix.Rotation(-math.pi / 2, 4, "Y"), 0.02, tone)
            slab2d("gaard", "Kvader", [(-0.42, 0.17), (0.09, 0.35), (0.42, 0.2), (0.42, 0.95), (-0.42, 0.95)], 0.14, flat @ Matrix.Translation((0, 0, -0.03)) @ Matrix.Rotation(-math.pi / 2 + 0.05, 4, "Y"), 0.02, tone)
        elif form == "braekket":
            w = 0.66 * k
            slab2d("gaard", "Kvader", [(-w / 2, -0.3), (w / 2, -0.3), (w / 2, 0.3), (w * 0.2, 0.42), (0, 0.36), (-w / 2, 0.55)], 0.15, m, 0.018, tone)
            lie = place(e + 0.75, n + R.uniform(-0.2, 0.2), z + 0.1, g["turn"] + R.uniform(-0.7, 0.7), 0.05, 1.45)
            slab2d("gaard", "Kvader", [(-w / 2, 0), (0, -0.18), (w * 0.2, -0.13), (w / 2, -0.25)] + [(math.cos(a) * w / 2, 0.12 + math.sin(a) * w / 2) for a in np.linspace(0, math.pi, 8)], 0.15, lie, 0.018, tone)
        elif form == "tumba":
            t = place(e + 0.9, n, z, g["turn"], g["lean"] * 0.3, g["pitch"] * 0.2)
            box("gaard", "Kvader", (1.8, 0.78, 0.75), t @ Matrix.Translation((0, 0, 0.25)), 0.012, tone)
            gothic_panel("fin_gaard", t @ Matrix.Rotation(math.pi / 2, 4, "Z"), 1.7, 0.6, 0.39, 5)
            gothic_panel("fin_gaard", t @ Matrix.Rotation(-math.pi / 2, 4, "Z"), 1.7, 0.6, 0.39, 5)
            slab2d("gaard", "Kvader", [(-0.5, -1.02), (0.5, -1.02), (0.5, 1.02), (-0.5, 1.02)], 0.13, t @ Matrix.Translation((0.05, 0.1, 0.7)) @ Matrix.Rotation(0.14, 4, "Z") @ Matrix.Rotation(0.05, 4, "X") @ Matrix.Rotation(-math.pi / 2, 4, "Y"), 0.03, tone)
        else:
            h = 1.15 * k
            beam("gaard", m @ Vector((0, 0, -0.3)), m @ Vector((0, 0, h)), 0.11, 0.06, jitter=0.006)
            a = R.choice((0.0, 0.0, 0.3, -0.5))
            beam("gaard", m @ Vector((0.05, -0.32 * k, h * 0.68 - a * 0.32)), m @ Vector((0.05, 0.32 * k, h * 0.68 + a * 0.32)), 0.1, 0.04, jitter=0.006)
        if g["kerb"] and form not in ("plade", "tumba", "traekors"):
            for x, y, sx, sy in ((1.05, -0.45, 1.8, 0.13), (1.05, 0.45, 1.8, 0.13), (1.95, 0, 0.13, 0.8)):
                if R.random() < 0.85:
                    p = place(e, n, 0, g["turn"]) @ Vector((x, y, 0))
                    box("gaard", "Kvader", (sx, sy, 0.24), place(p.x, p.y, ground(p.x, p.y) + 0.04, g["turn"] + R.uniform(-0.05, 0.05), R.uniform(-0.12, 0.12), R.uniform(-0.05, 0.05)), 0.014, tone)
        if R.random() < 0.7:
            for q in range(R.randint(2, 4)):
                x, y = e + R.uniform(-0.35, 0.35), n + R.uniform(-0.5, 0.5)
                tuft("gaard", Vector((x, y, ground(x, y))), R.uniform(0.4, 0.75))
        if form in ("rund", "spids", "kors", "ringkors") and R.random() < 0.35:
            for q in range(5):
                card("fin_gaard", m @ Vector((R.choice((-0.11, 0.11)), R.uniform(-0.28, 0.28), R.uniform(0.0, 0.6))), m.to_3x3() @ Vector((R.choice((-1, 1)), 0, 0)), R.uniform(0.3, 0.5))


def build_gate():
    g = PLAN["gate"]
    e, n, w = g["e"], g["n"], g["width"]
    z = ground(e, n)
    for s in (-1, 1):
        m = place(e, n + s * (w / 2 + 0.3), z, 0, 0.025 * s)
        for k in range(6):
            box("gaard", "Kvader", (0.66, 0.66, 0.405), m @ Matrix.Translation((0, 0, 0.1 + k * 0.41)) @ Matrix.Rotation(R.uniform(-0.03, 0.03), 4, "Z"), 0.016)
        cap = m if s < 0 else place(e + 1.2, n + w / 2 + 0.9, z - 2.36, 0.6)
        tip = Matrix.Identity(4) if s < 0 else Matrix.Translation((0, 0, 2.5)) @ Matrix.Rotation(1.9, 4, "X") @ Matrix.Translation((0, 0, -2.5))
        box("gaard", "Kvader", (0.84, 0.84, 0.16), cap @ tip @ Matrix.Translation((0, 0, 2.44)), 0.012)
        lathe("gaard", "Kvader", [(2.52, 0.4, 0.4, 0), (2.8, 0.1, 0.1, 0), (2.84, 0.13, 0.13, 0), (2.95, 0.19, 0.19, 0), (3.08, 0.17, 0.17, 0), (3.16, 0.04, 0.04, 0)], cap @ tip, 10)
    # Den ene låge hænger skævt på klem, den anden er faldet ned i græsset.
    iron_gate(place(e + 0.05, n - w / 2, z + 0.04, -0.95, 0.07), w / 2 - 0.04, 1.75)
    iron_gate(place(e + 0.7, n + 0.7, z + 0.16, -0.35) @ Matrix.Rotation(1.42, 4, "Y"), w / 2 - 0.04, 1.75)


FIT = {
    "alter": fit_altar, "doebefont": fit_font, "klokke": fit_bell, "broend": fit_well, "sarkofag": lambda f: fit_coffin(f, False), "sarkofag_aaben": lambda f: fit_coffin(f, True),
    "mausoleum": fit_mausoleum, "doedslygte": fit_lantern, "soergende": fit_mourner, "doedt_trae": fit_dead_tree, "vogn": fit_cart, "spaer": fit_fallen,
}


# --- Samling ------------------------------------------------------------------


def thick_panel(group, a, u, v, out, nu, nv, thick=0.3, mat="Mur"):
    """En lukket plade med forsiden i a + u + v og tykkelsen væk fra `out`; forsiden bugter sig som murene."""
    a, u, v, out = Vector(a), Vector(u), Vector(v), Vector(out)
    pts, uvs2 = [], []
    t = tile_of(mat)
    for side in (0, 1):
        for j in range(nv + 1):
            for i in range(nu + 1):
                p = a + u * (i / nu) + v * (j / nv) - out * thick * side
                if side == 0 and 0 < i < nu and 0 < j < nv:
                    p += out * noise.noise(p * 0.9) * 0.07
                pts.append(p)
                uvs2.append((u.length * i / nu / t, v.length * j / nv / t))
    row = nu + 1
    back = row * (nv + 1)
    faces = []
    for j in range(nv):
        for i in range(nu):
            k = j * row + i
            faces += [(k, k + 1, k + row + 1, k + row), (back + k, back + k + row, back + k + row + 1, back + k + 1)]
    rim = [i for i in range(nu)] + [j * row + nu for j in range(nv)] + [nv * row + i for i in range(nu, 0, -1)] + [j * row for j in range(nv, 0, -1)]
    for p, q in zip(rim, rim[1:] + rim[:1]):
        faces.append((p, back + p, back + q, q))
    geo(group, mat).piece(pts, faces, [[uvs2[i] for i in f] for f in faces], tone=0.5)


def build_stair():
    """Trappen til katakomberne: skakt, slidte trin og en hvælvet gang med en låst port."""
    s, p = STAIR, STAIR["passage"]
    e0, e1, n0, n1 = s["e0"], s["e1"], s["n0"], s["n1"]
    mid, w = (e0 + e1) / 2, p["half"] * 2
    deep = -s["steps"] * s["rise"]
    foot = n1 - (s["steps"] - 1) * s["tread"]
    # Skaktens sider.
    for e, out in ((e0, 1), (e1, -1)):
        thick_panel("krypt", (e, n1 + 0.1, deep - 0.2), (0, n0 - n1 - 0.2, 0), (0, 0, -deep + 0.2), (out, 0, 0), 9, 6)
    # Trinene: to eller tre sten i hvert, slidt ned på midten.
    for k in range(1, s["steps"]):
        n = n1 - (k - 0.5) * s["tread"]
        # En hel sten under de slidte, så man ikke ser ud i det tomme gennem fugerne.
        box("krypt", "Kvader", (e1 - e0 + 0.1, s["tread"] + 0.1, 0.4), place(mid, n - 0.03, -k * s["rise"] - 0.26))
        cuts = [e0] + sorted(e0 + (e1 - e0) * (q + R.uniform(-0.09, 0.09)) for q in ((0.36, 0.68) if k % 2 else (0.52,))) + [e1]
        for a, b in zip(cuts, cuts[1:]):
            worn = 0.022 * (1 - abs((a + b) / 2 - mid) / (e1 - e0) * 2)
            m = Matrix.Translation(((a + b) / 2, n - 0.03, -k * s["rise"] - 0.17 - worn + R.uniform(-0.006, 0.006))) @ Euler((R.gauss(0, 0.012), R.gauss(0, 0.012), R.gauss(0, 0.008))).to_matrix().to_4x4()
            box("krypt", "Kvader", (b - a - 0.012, s["tread"] + 0.08, 0.34), m, 0.009)
    # Gulvet forneden, og trinene, der fortsætter i mørket bag porten.
    n = foot
    while n > p["end"] - 0.3:
        d = R.uniform(0.5, 0.65)
        for a, b in ((e0, mid + R.uniform(-0.2, 0.1)), (mid + 0.12, e1)):
            box("krypt", "Kvader", (b - a - 0.02, d - 0.02, 0.2), place((a + b) / 2, n - d / 2, deep - 0.1 + R.uniform(-0.012, 0.012), 0, R.gauss(0, 0.01), R.gauss(0, 0.01)), 0.008)
        n -= d
    box("krypt", "Kvader", (e1 - e0 + 0.1, foot - n + 0.1, 0.3), place(mid, (foot + n) / 2, deep - 0.19))
    for k in range(1, 6):
        box("krypt", "Kvader", (w + 0.1, 0.34, 0.3), place(mid, n - (k - 0.5) * 0.3, deep - k * 0.2 - 0.15), 0.01)
    # Endevæggen med spidsbuen, buestenene og hvælvingen bag den.
    line, _ = arch(w, deep, deep + p["height"], 7)
    turned = Matrix(((0, 1, 0, mid), (1, 0, 0, n0 - 0.16), (0, 0, 1, 0), (0, 0, 0, 1)))
    half = (e1 - e0) / 2 + 0.05
    slab2d("krypt", "Mur", [(-half, deep - 0.2), (-w / 2, deep - 0.2)] + line + [(w / 2, deep - 0.2), (half, deep - 0.2), (half, -0.02), (-half, -0.02)], 0.32, turned, tone=0.5)
    ring = [Vector((x, 0, z)) for x, z in line]
    for q in range(4):
        for sx in (-1, 1):
            z = deep + 0.19 + q * 0.37
            if z < line[1][1]:
                box("krypt", "Kvader", (R.choice((0.24, 0.29)), 0.42, 0.36), place(mid + sx * (w / 2 + 0.11), n0 - 0.16, z), 0.01)
    for a, b in zip(ring[1:-1], ring[2:-1]):
        d = b - a
        if d.length < 0.02:
            continue
        up = Vector((-d.z, 0, d.x)).normalized()
        m = Matrix((d.normalized(), Vector((0, 1, 0)), up)).transposed().to_4x4()
        m.translation = Vector((mid, n0 - 0.16, 0)) + (a + b) / 2 + up * 0.12
        box("krypt", "Kvader", (d.length + 0.015, 0.42, 0.26), m, 0.008)
    # Hvælvingen: en skal, hvis inderside er buen, trukket mod syd.
    low = [(-w / 2, deep - 1.5)] + line[1:-1] + [(w / 2, deep - 1.5)]
    cuts = [n0 - 0.3 - q * 0.42 for q in range(8)]
    k = len(low)
    pts = [Vector((mid + x * f, n, z + (f - 1) * 0.6)) for f in (1, 1.3) for n in cuts for x, z in low]
    along = [0]
    for a, b in zip(low, low[1:]):
        along.append(along[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    faces, uvs = [], []
    inner = len(cuts) * k
    t = tile_of("Mur")
    for q in range(len(cuts) - 1):
        for i in range(k - 1):
            for o in (0, inner):
                f = [o + q * k + i, o + q * k + i + 1, o + (q + 1) * k + i + 1, o + (q + 1) * k + i]
                faces.append(f if o == 0 else f[::-1])
                uvs.append([(cuts[(v % inner) // k] / t, along[(v % inner) % k] / t) for v in faces[-1]])
    rim = list(range(k)) + [q * k + k - 1 for q in range(1, len(cuts))] + [(len(cuts) - 1) * k + i for i in range(k - 2, -1, -1)] + [q * k for q in range(len(cuts) - 2, 0, -1)]
    for a, b in zip(rim, rim[1:] + rim[:1]):
        faces.append([a, b, inner + b, inner + a])
        uvs.append([(0, 0), (0.1, 0), (0.1, 0.1), (0, 0.1)])
    geo("krypt", "Mur").piece(pts, faces, uvs, tone=0.5)
    box("krypt", "Moerk", (w + 0.3, 0.05, 4.4), place(mid, cuts[-1] + 0.5, deep + 0.6))
    # Porten: smedejern med kæde og hængelås.
    gate = place(mid - w / 2 + 0.02, p["end"] - 0.02, deep + 0.02, -math.pi / 2)
    iron_gate(gate, w - 0.04, 1.62, 0.55, "krypt")
    for q in range(9):
        a = q / 9 * math.tau
        c = Vector((mid + 0.42 + math.cos(a) * 0.13, p["end"] + 0.05 + math.sin(a) * 0.05, deep + 1.02 + math.sin(a) * 0.1))
        box("krypt", "Jern", (0.075, 0.022, 0.04), Matrix.Translation(c) @ Matrix.Rotation(a, 4, "Y"), 0.002)
    box("krypt", "Bronze", (0.13, 0.05, 0.16), place(mid + 0.42, p["end"] + 0.09, deep + 0.84, 0, 0.1), 0.004, taper=0.12)
    # Kanten om hullet: tærsklen øverst, en sokkel langs siderne og under gavlen; enkelte sten er væk eller skæve.
    for a, b in ((e0 - 0.3, mid + 0.2), (mid + 0.22, e1 + 0.3)):
        box("kirke", "Kvader", (b - a - 0.02, 0.5, 0.36), place((a + b) / 2, n1 + 0.24, -0.15, R.uniform(-0.01, 0.01)), 0.012)
    for e in (e0 - 0.17, e1 + 0.17):
        n = n1
        while n > n0 - 0.25:
            d = min(R.uniform(0.55, 1.0), n - n0 + 0.33)
            gone = R.random() < 0.12
            box("kirke", "Kvader", (0.36, d - 0.02, 0.46), place(e, n - d / 2, -0.19 if gone else 0.01 + R.uniform(-0.02, 0.02), R.gauss(0, 0.018), R.gauss(0, 0.02), R.gauss(0, 0.02)), 0.014)
            n -= d
    for a, b in ((e0, mid - 0.2), (mid - 0.18, e1)):
        box("kirke", "Kvader", (b - a - 0.02, 0.36, 0.46), place((a + b) / 2, n0 - 0.17, 0.01), 0.012)
    # Stenpladerne, der har skjult hullet; den ene er knækket, da den blev skubbet væk.
    slab = lambda outline, m: slab2d("kirke", "Kvader", outline, 0.16, m @ Matrix.Rotation(-math.pi / 2, 4, "Y"), 0.02)
    slab([(-0.62, -0.7), (0.62, -0.7), (0.62, 0.7), (-0.62, 0.7)], place(11.0, -8.75, 0.1, 0.05, 0.012, 0.02))
    slab([(-0.62, -0.7), (0.62, -0.7), (0.62, 0.0), (0.1, 0.16), (-0.62, -0.1)], place(11.02, -10.3, 0.1, -0.09, -0.02, 0.01))
    slab([(-0.62, -0.06), (0.1, 0.2), (0.62, 0.06), (0.62, 0.7), (-0.62, 0.7)], place(10.98, -10.22, 0.09, -0.02, 0.03, -0.02))
    # Brokker, der er rullet ned, græs i fugerne og vedbend ud over kanten.
    for _ in range(16):
        k = R.randint(3, s["steps"] + 3)
        n = n1 - (k - 0.5) * s["tread"]
        if n < n0 + 0.2:
            n = R.uniform(n0, foot)
        size = R.uniform(0.08, 0.2)
        rock("krypt", (size * 1.5, size, size * 0.8), (R.choice((R.uniform(e0 + 0.12, e0 + 0.5), R.uniform(e1 - 0.5, e1 - 0.12))), n, max(-k * s["rise"], deep) + size * 0.25))
    for _ in range(16):
        k = R.randint(1, 9)
        tuft("kirke", Vector((R.choice((e0 + 0.12, e1 - 0.12)) + R.uniform(-0.06, 0.06), n1 - (k - 0.15) * s["tread"], -k * s["rise"])), R.uniform(0.2, 0.4))
    for _ in range(26):
        tuft("kirke", Vector((R.choice((e0 - 0.42, e1 + 0.42)) + R.uniform(-0.1, 0.1), R.uniform(n0, n1), 0)), R.uniform(0.3, 0.6))
    for e, out, first, last in ((e0, 1, -9.2, -12.4), (e1, -1, -10.6, -13)):
        for _ in range(46):
            n = R.uniform(last, first)
            h = 0.22 - abs(R.gauss(0, 0.7))
            if h > -s["steps"] * s["rise"] * (n1 - n) / (n1 - foot) + 0.2:
                card("kirke", Vector((e + out * 0.05, n, h)), Vector((out, 0, 0)), R.uniform(0.3, 0.5))


def to_blender(p):
    return Vector((-p.x, -p.y, p.z))


def in_stair(i, j):
    """Ligger jordens felt (i, j) over trappehullet?"""
    e, n = G["e0"] + i + 0.5, G["n0"] + j + 0.5
    return STAIR["e0"] < e < STAIR["e1"] and STAIR["n0"] < n < STAIR["n1"]


def occlusion(objs):
    """Skygge pr. punkt: stråler op mod himlen, der rammer murene eller jorden."""
    verts, faces = [], []
    for ob in objs:
        if "Vedbend" in ob.name:
            continue
        b = len(verts)
        verts += [v.co for v in ob.data.vertices]
        faces += [[b + i for i in p.vertices] for p in ob.data.polygons]
    b = len(verts)
    W, H = G["size"]
    for j in range(H):
        for i in range(W):
            verts.append(to_blender(Vector((G["e0"] + i, G["n0"] + j, G["heights"][j][i] - 0.02))))
    for j in range(H - 1):
        for i in range(W - 1):
            k = b + j * W + i
            if not in_stair(i, j):
                faces.append([k, k + 1, k + W + 1, k + W])
    bvh = BVHTree.FromPolygons(verts, faces)
    rnd = random.Random(4)
    dirs = []
    while len(dirs) < 36:
        d = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0.25, 1)))
        if d.length > 0.1:
            dirs.append(d.normalized())
    for ob in objs:
        me = ob.data
        col = me.color_attributes["Data"]
        flat = "Vedbend" in ob.name
        values = np.empty(len(me.vertices) * 4, np.float32)
        col.data.foreach_get("color", values)

        def light(o, n):
            hit = total = 0.0
            for d in dirs:
                c = 1.0 if flat else d.dot(n)
                if c <= 0.05:
                    continue
                total += c
                r = bvh.ray_cast(o, d, 7.0)
                if r[0] is not None:
                    hit += c * (1 - r[3] / 7.0) ** 0.5
            return 1 - hit / max(total, 1e-3)

        faces_of = {}
        for p in me.polygons if not flat else []:
            for i in p.vertices:
                faces_of.setdefault(i, []).append(p)
        for v in me.vertices:
            a = light(v.co + (Vector((0, 0, 0.05)) if flat else v.normal * 0.05), v.normal)
            if a < 0.35 and not flat:
                # Hjørner, der sidder nede i jorden eller inde i en anden sten, ville gøre hele fladen sort. Mål også
                # et stykke inde på hver flade, og over jorden.
                for p in faces_of.get(v.index, []):
                    way = p.center - v.co
                    if way.length < 0.12:
                        continue
                    o = v.co + way * min(0.45, 0.3 / way.length) + p.normal * 0.05
                    if not ob.name.startswith("krypt"):
                        o.z = max(o.z, ground(-o.x, -o.y) + 0.08)
                    a = max(a, 0.9 * light(o, p.normal))
            values[v.index * 4] = a
        col.data.foreach_set("color", values)


def assemble():
    objs = []
    for (group, mat), g in sorted(GEO.items()):
        me = bpy.data.meshes.new(f"{group}_{mat}")
        me.from_pydata([to_blender(p) for p in g.v], [], g.f)
        me.materials.append(material(mat))
        uv = me.uv_layers.new(name="UV")
        uv.data.foreach_set("uv", [c for f in g.uv for p in f for c in p])
        col = me.color_attributes.new("Data", "FLOAT_COLOR", "POINT")
        data = []
        for p, tone in zip(g.v, g.tone):
            # I trappeskakten måles højden fra dens egen bund, ellers ville jorden krybe op ad hele væggen.
            lift = (p.z + STAIR["steps"] * STAIR["rise"]) / 2 + 0.12 if group == "krypt" else (p.z - ground(p.x, p.y)) / 2
            data += [1.0, min(1, max(0, lift)), tone, 1.0]
        col.data.foreach_set("color", data)
        me.color_attributes.active_color = col
        me.color_attributes.render_color_index = 0
        ob = bpy.data.objects.new(f"{group}_{mat}", me)
        bpy.context.scene.collection.objects.link(ob)
        if mat != "Vedbend":
            bm = bmesh.new()
            bm.from_mesh(me)
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.to_mesh(me)
            bm.free()
        for p in me.polygons:
            p.use_smooth = True
        if mat == "Vedbend":
            me.normals_split_custom_set_from_vertices([to_blender(q) for q in g.normal])
        else:
            me.set_sharp_from_angle(angle=math.radians(38))
        me.validate()
        objs.append(ob)
    return objs


VIEWS = {
    # kamera (e, n, h) og sigte
    "vest": ((-46, 14, 6), (-8, 0, 7)), "luft": ((-52, 48, 42), (0, -4, 0)), "nord": ((6, 62, 9), (2, 4, 6)), "skib": ((-18.6, -1.5, 1.8), (16, 0, 5)), "gang": ((-13, -9.8, 1.8), (6, -10.4, 2)),
    "trappe": ((13.4, -4.2, 2.2), (13, -11.5, -1.6)), "port_ned": ((13.1, -10.8, -1.3), (13.1, -14.3, -2.4)), "op": ((13.1, -13.6, -2), (13.1, -7, 0.4)), "gaard": ((-1, -26, 2), (-10, -4, 7)), "grave": ((-9, 27, 1.8), (14, 34, 1.4)), "port": ((-21, 33, 2), (-4, 29, 1.5)), "soerg": ((15.4, 34.4, 1.7), (22, 38.6, 1.5)), "oest": ((46, -8, 6), (18, 0, 5)), "syd": ((-34, -56, 14), (-4, -24, 2)),
}


def render(prefix, objs):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 20
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 960, 600
    W, H = G["size"]
    me = bpy.data.meshes.new("jord")
    me.from_pydata([to_blender(Vector((G["e0"] + i, G["n0"] + j, G["heights"][j][i]))) for j in range(H) for i in range(W)], [], [[j * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i] for j in range(H - 1) for i in range(W - 1) if not in_stair(i, j)])
    mat = bpy.data.materials.new("jord")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.07, 0.1, 0.035, 1)
    me.materials.append(mat)
    ob = bpy.data.objects.new("jord", me)
    sc.collection.objects.link(ob)
    sun = bpy.data.objects.new("sol", bpy.data.lights.new("sol", "SUN"))
    sun.data.energy, sun.data.angle, sun.data.color = 4, 0.02, (1, 0.9, 0.78)
    sun.rotation_euler = (math.radians(52), 0, math.radians(35))
    sc.collection.objects.link(sun)
    world = bpy.data.worlds.new("himmel")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.45, 0.58, 0.78, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.8
    sc.world = world
    cam = bpy.data.objects.new("kamera", bpy.data.cameras.new("kamera"))
    cam.data.lens = 24
    sc.collection.objects.link(cam)
    sc.camera = cam
    pick = arg("--views")
    for name in pick.split(",") if pick else VIEWS:
        a, b = (to_blender(Vector(p)) for p in VIEWS[name])
        a.z += ground(VIEWS[name][0][0], VIEWS[name][0][1]) if a.z < 3 else 0
        cam.location = a
        cam.rotation_euler = (b - a).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(ob)


bpy.ops.wm.read_factory_settings(use_empty=True)
draw_ivy()
WALLS = build_walls()
build_corners(WALLS)
build_piers(WALLS)
build_buttresses()
build_floors()
build_rubble()
build_wood()
for fitting in PLAN["fittings"]:
    FIT[fitting["part"]](fitting)
build_graves()
build_gate()
GUARD[0] = False
build_stair()
OBJS = assemble()
occlusion(OBJS)
for ob in OBJS:
    log(f"{ob.name}: {sum(len(p.vertices) - 2 for p in ob.data.polygons)} trekanter")
log(f"i alt {sum(len(p.vertices) - 2 for ob in OBJS for p in ob.data.polygons)}")
if arg("--render"):
    render(arg("--render"), OBJS)
if "--export" in ARGV:
    for ob in bpy.context.scene.objects:
        ob.select_set(ob in OBJS)
    out = os.path.join(ART, "monastery.glb")
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_lights=False, export_cameras=False, export_image_format="AUTO", export_vertex_color="ACTIVE", export_all_vertex_colors=False)
    log(f"eksporteret: {out} ({os.path.getsize(out) / 1e6:.1f} MB)")
if "--no-save" not in ARGV:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(ART, "monastery.blend"), compress=True)

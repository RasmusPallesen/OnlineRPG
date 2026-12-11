"""Bygger byggesættet til Askeheden (borg, lejre og ruiner) i Blender.

Sættet er en række moduler, der står i origo med foden på jorden. Klienten
(src/engine/realisticWastes.ts) stiller dem op efter layoutet i
packages/shared/src/world/wastes.ts og skalerer dem, så de passer på de
kolliderende kasser. Kør fra repoets rod:

    blender -b -P packages/client/scripts/blender/build_wastes.py
    blender -b -P packages/client/scripts/blender/build_wastes.py -- --export
    pnpm --filter @onlinerpg/client realistic-wastes

Valgfrit efter "--":
    --export      eksportér til art/wastes/wastes_kit.glb (modulerne i origo)
    --render F    gem skærmbilleder af alle moduler (F_moduler.png, F_telt.png ...)
    --no-save     gem ikke art/wastes/wastes.blend

Moduler (navnet bliver til knudens navn i glb-filen):
    wall_a, wall_b   2 m stykke mur, 1,2 m tyk, 4,5 m høj (a: tinder, b: nedslidt)
    wall_low         2 m stykke ruinmur, 2,4 m høj med flænget top
    lintel           2 m overligger over porten, 1,1 m høj
    pillar           søjle, 1 m i firkant og 4 m høj (skaleres)
    pillar_broken    knækket søjle med samme mål
    tent             Hedevogternes telt, 4 x 3,2 m og 2,6 m højt
    stake            spids stage, 1,6 m
    brazier          jernfod og skål (flammen tegnes af spillet)
    rubble           stenbunke, 2 m i diameter

Mål: meter. Modulernes lange side ligger langs Blenders x (spillets x); glTF
vender Blenders (x, y, z) til spillets (x, z, -y).
Teksturer: Poly Haven (CC0) fra art/crypt/textures.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Vector, noise

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


RENDER = arg("--render")
SAVE = "--no-save" not in ARGV


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


ART = os.path.join(repo_dir(), "packages", "client", "art", "wastes")
TEX_DIR = os.path.join(repo_dir(), "packages", "client", "art", "crypt", "textures")
os.makedirs(ART, exist_ok=True)


def log(msg):
    print(f"[askeheden] {msg}", flush=True)


# --- Materialer -------------------------------------------------------------

# Materiale: (Poly Haven-tekstur, meter pr. gentagelse)
TEXTURED = {
    "Sten": ("castle_wall_slates", 2.6),
    "Sten2": ("monastery_stone_floor", 3.0),
    "Jern": ("rust_coarse_01", 0.9),
    "Trae": ("medieval_wood", 1.2),
}
# Materiale: (farve, ruhed)
PLAIN = {
    "Laerred": ((0.24, 0.195, 0.125), 0.95),
    "Laerred2": ((0.17, 0.14, 0.095), 0.95),
    "Reb": ((0.30, 0.23, 0.14), 0.9),
    "Aske": ((0.05, 0.045, 0.04), 1.0),
    "Mork": ((0.02, 0.018, 0.016), 1.0),
}
TILE = {k: v[1] for k, v in TEXTURED.items()}


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    if name in TEXTURED:
        tid = TEXTURED[name][0]

        def img(kind, color):
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{tid}_{kind}_1k.jpg"), check_existing=True)
            if not color:
                node.image.colorspace_settings.name = "Non-Color"
            return node

        nt.links.new(img("diff", True).outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(img("rough", False).outputs["Color"], bsdf.inputs["Roughness"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(img("nor_gl", False).outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        if name == "Jern":
            bsdf.inputs["Metallic"].default_value = 0.6
        mat.diffuse_color = (0.4, 0.38, 0.35, 1)
    else:
        color, rough = PLAIN[name]
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        mat.diffuse_color = (*color, 1)
    return mat


# --- Geometri ---------------------------------------------------------------


class Geo:
    """Samler polygoner (Blender-koordinater) til ét mesh pr. modul."""

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.mat = []
        self.smooth = []

    def poly(self, pts, mat, smooth=False):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.mat.append(mat)
        self.smooth.append(smooth)

    def box(self, c, hx, hy, z0, z1, mat, rot=0.0, taper=1.0, tilt=(0.0, 0.0), bottom=False):
        """Kasse om (x, y) fra z0 til z1, drejet `rot` om Z; `taper` smalner toppen, `tilt` flytter den (x, y)."""
        cr, sr = math.cos(rot), math.sin(rot)
        pts = []
        for z, k, (tx, ty) in ((z0, 1.0, (0, 0)), (z1, taper, tilt)):
            for lx, ly in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)):
                lx, ly = lx * k + tx, ly * k + ty
                pts.append((c[0] + lx * cr - ly * sr, c[1] + lx * sr + ly * cr, z))
        faces = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        if bottom:
            faces.append((0, 3, 2, 1))
        for fc in faces:
            self.poly([pts[i] for i in fc], mat)

    def cylinder(self, p0, p1, r0, r1, n, mat, caps=True, smooth=True, phase=0.0):
        p0, p1 = Vector(p0), Vector(p1)
        axis = (p1 - p0).normalized()
        helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
        u = axis.cross(helper).normalized()
        w = axis.cross(u)
        ring0, ring1 = [], []
        for i in range(n):
            a = 2 * math.pi * i / n + phase
            d = u * math.cos(a) + w * math.sin(a)
            ring0.append(p0 + d * r0)
            ring1.append(p1 + d * r1)
        for i in range(n):
            j = (i + 1) % n
            self.poly([ring0[i], ring0[j], ring1[j], ring1[i]], mat, smooth)
        if caps:
            self.poly(list(reversed(ring0)), mat)
            self.poly(ring1, mat)

    def blob(self, center, radii, seg, rings, mat, rough=0.0, seed=0.0):
        """Halvkugle (bunden fladt), brugt til gløder og sten."""
        grid = []
        for r in range(rings + 1):
            t = (math.pi / 2) * r / rings
            sz, cz = math.sin(t), math.cos(t)
            row = []
            for i in range(seg):
                a = 2 * math.pi * i / seg
                x, y, z = math.cos(a) * cz * radii[0], math.sin(a) * cz * radii[1], sz * radii[2]
                if rough:
                    k = 1 + rough * noise.noise(Vector((x * 3 + seed, y * 3, z * 3)))
                    x, y, z = x * k, y * k, z * k
                row.append(Vector((center[0] + x, center[1] + y, center[2] + z)))
            grid.append(row)
        for r in range(rings):
            for i in range(seg):
                j = (i + 1) % seg
                a, b, c, d = grid[r][i], grid[r][j], grid[r + 1][j], grid[r + 1][i]
                self.poly([a, b, d] if r == rings - 1 else [a, b, c, d], mat, True)

    def build(self, col):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        names = sorted(set(self.mat))
        for n in names:
            me.materials.append(material(n))
        me.polygons.foreach_set("material_index", [names.index(m) for m in self.mat])
        me.polygons.foreach_set("use_smooth", self.smooth)
        # UV i meter efter fladens retning (kasseprojektion).
        uv = me.uv_layers.new(name="UVMap")
        data = []
        for poly, m in zip(me.polygons, self.mat):
            tile = TILE.get(m, 1.0)
            n = poly.normal
            horiz = Vector((-n.y, n.x, 0))
            for li in poly.loop_indices:
                p = me.vertices[me.loops[li].vertex_index].co
                if abs(n.z) > 0.7 or horiz.length < 1e-4:
                    data += [p.x / tile, p.y / tile]
                else:
                    t = horiz.normalized()
                    data += [p.dot(t) / tile, p.z / tile]
        uv.data.foreach_set("uv", data)
        me.validate()
        ob = bpy.data.objects.new(self.name, me)
        col.objects.link(ob)
        return ob

    def tris(self):
        return sum(len(f) - 2 for f in self.f)


# --- Moduler ----------------------------------------------------------------

L, T = 2.0, 1.2  # murstykkets længde og tykkelse


def wall(name, H, seed, top):
    """Murstykke af huggede sten i forbandt. top: "crenel" (tinder), "ragged" (nedslidt), "flat"."""
    rnd = random.Random(seed)
    g = Geo(name)
    body_top = {"crenel": H - 1.0, "ragged": H - 0.8, "flat": H}[top]
    # Kernen lukker mellem stenene.
    g.box((0, 0), L / 2, T / 2 - 0.06, 0, body_top, "Sten2")
    for side in (-1, 1):
        z = 0.0
        row = 0
        while z < body_top - 0.2:
            ch = min(rnd.uniform(0.42, 0.62), body_top - z)
            if body_top - z - ch < 0.25:
                ch = body_top - z
            x = -L / 2
            first = 0.3 + rnd.random() * 0.4 if row % 2 else 0.0
            while x < L / 2 - 0.01:
                bw = first or rnd.uniform(0.55, 1.0)
                first = 0.0
                if L / 2 - (x + bw) < 0.3:
                    bw = L / 2 - x
                x1 = x + bw
                # Stenene i de øverste skifter mangler tit på de nedslidte mure.
                missing = top == "ragged" and z > body_top - 1.2 and rnd.random() < 0.28
                if not missing:
                    out = rnd.uniform(-0.04, 0.08)
                    depth = rnd.uniform(0.2, 0.3)
                    cy = side * (T / 2 - depth / 2 - 0.06 + out)
                    sag = rnd.uniform(0.0, 0.05) if top == "ragged" else 0.0
                    mat = "Sten"
                    # Hjørnerne mod ender og top er afrundede med små afskalninger.
                    g.box(((x + x1) / 2, cy), (bw - 0.06) / 2, depth / 2, z + 0.01, z + ch - 0.01 - sag, mat, rot=rnd.uniform(-0.012, 0.012), taper=rnd.uniform(0.92, 0.98))
                x = x1
            z += ch
            row += 1
    if top == "crenel":
        # Brystværn med tinder: en gesims og en tinde pr. stykke.
        g.box((0, 0), L / 2, T / 2 + 0.04, H - 1.0, H - 0.55, "Sten2")
        g.box((0, 0), L / 2, T / 2 + 0.08, H - 0.62, H - 0.5, "Sten")
        g.box((-0.2, 0), 0.5, T / 2 + 0.02, H - 0.55, H - 0.1, "Sten", taper=0.98)
        g.box((-0.2, 0), 0.54, T / 2 + 0.05, H - 0.1, H, "Sten2")
    elif top == "ragged":
        # Flænget top: lave og høje rester, nogle med en skæv overkant.
        x = -L / 2
        while x < L / 2 - 0.05:
            w = min(rnd.uniform(0.35, 0.8), L / 2 - x)
            h = rnd.uniform(0.0, 0.8)
            if h > 0.15:
                g.box((x + w / 2, rnd.uniform(-0.1, 0.1)), w / 2 - 0.02, T / 2 - 0.14, body_top, body_top + h, rnd.choice(["Sten", "Sten2"]), rot=rnd.uniform(-0.1, 0.1), taper=rnd.uniform(0.7, 0.95), tilt=(rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1)))
            x += w
    else:
        g.box((0, 0), L / 2, T / 2 + 0.03, H - 0.12, H, "Sten2")
    return g


def pillar(name, seed, broken):
    """Søjle på en fod med skæve trommer; den knækkede ender i takker."""
    rnd = random.Random(seed)
    H = 4.0
    g = Geo(name)
    g.box((0, 0), 0.5, 0.5, 0, 0.35, "Sten2", rot=rnd.uniform(-0.05, 0.05))
    g.box((0, 0), 0.43, 0.43, 0.35, 0.6, "Sten")
    top = (H - 0.9) if broken else (H - 0.6)
    z = 0.6
    drum = 0
    while z < top - 0.05:
        h = min(rnd.uniform(0.55, 0.85), top - z)
        r0 = 0.36 - 0.01 * drum
        r1 = r0 - 0.012
        off = (rnd.uniform(-0.025, 0.025), rnd.uniform(-0.025, 0.025))
        g.cylinder((off[0], off[1], z), (off[0], off[1], z + h - 0.015), r0, r1, 9, "Sten" if drum % 2 == 0 else "Sten2", caps=False, smooth=False, phase=rnd.random())
        z += h
        drum += 1
    if broken:
        # Takkede rester af den næste tromle.
        for k in range(5):
            a = 2 * math.pi * k / 5 + rnd.random() * 0.4
            r = rnd.uniform(0.14, 0.24)
            hh = rnd.uniform(0.15, 0.7)
            g.box((math.cos(a) * r, math.sin(a) * r), 0.13, 0.11, top, top + hh, "Sten", rot=a, taper=rnd.uniform(0.5, 0.9), tilt=(rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05)))
    else:
        g.box((0, 0), 0.44, 0.44, H - 0.6, H - 0.3, "Sten", taper=1.18)
        g.box((0, 0), 0.5, 0.5, H - 0.3, H, "Sten2", rot=rnd.uniform(-0.04, 0.04))
    return g


def rubble(name, seed):
    rnd = random.Random(seed)
    g = Geo(name)
    for _ in range(18):
        r = rnd.random() ** 0.7 * 0.9
        a = rnd.random() * math.tau
        s = rnd.uniform(0.12, 0.42) * (1.2 - r * 0.5)
        x, y = math.cos(a) * r, math.sin(a) * r
        g.box((x, y), s * rnd.uniform(0.8, 1.3), s * rnd.uniform(0.8, 1.3), -0.04, s * rnd.uniform(0.7, 1.2), rnd.choice(["Sten", "Sten2"]), rot=rnd.random() * math.tau, taper=rnd.uniform(0.5, 0.85), tilt=(rnd.uniform(-0.05, 0.05), rnd.uniform(-0.05, 0.05)))
    return g


def stake(name):
    g = Geo(name)
    g.cylinder((0, 0, 0), (0.03, 0, 1.35), 0.09, 0.075, 6, "Trae", caps=False, smooth=False)
    g.cylinder((0.03, 0, 1.35), (0.05, 0.01, 1.62), 0.075, 0.012, 6, "Trae", caps=False, smooth=False)
    g.cylinder((0.025, 0, 1.0), (0.027, 0, 1.06), 0.085, 0.085, 6, "Reb", caps=False, smooth=False)
    return g


def brazier(name):
    """Jernfod og skål som fakkelpælen i spillet (flammen tegnes af spillet)."""
    g = Geo(name)
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        g.cylinder((math.cos(a) * 0.34, math.sin(a) * 0.34, 0), (0, 0, 0.7), 0.035, 0.03, 4, "Jern", caps=False, smooth=False)
    g.cylinder((0, 0, 0.6), (0, 0, 1.12), 0.06, 0.05, 6, "Jern", smooth=False)
    g.cylinder((0, 0, 1.1), (0, 0, 1.44), 0.22, 0.42, 8, "Jern", smooth=False)
    g.cylinder((0, 0, 1.4), (0, 0, 1.46), 0.43, 0.43, 8, "Jern", caps=False, smooth=False)
    g.blob((0, 0, 1.4), (0.36, 0.36, 0.08), 8, 3, "Aske")
    return g


def tent(name):
    """Hedevogternes telt: et A-telt af lappet læder over en rygpæl, åbent mod -Y."""
    rnd = random.Random(77)
    g = Geo(name)
    HL, W, H, eave = 2.0, 1.6, 2.5, 0.35
    nx, nv = 12, 6

    def sheet(side, mat):
        """Dugen fra rygningen ned til siden; den hænger lidt og slår folder."""
        grid = []
        for iv in range(nv + 1):
            v = iv / nv
            row = []
            for ix in range(nx + 1):
                x = -HL + 2 * HL * ix / nx
                z = H - (H - eave) * v - 0.16 * math.sin(math.pi * v) * (1 - (x / HL) ** 2) + 0.06 * noise.noise(Vector((x * 1.3, side * v * 2, 0)))
                y = side * (W * v + 0.05 * math.sin(v * 9 + x * 3))
                row.append(Vector((x, y, z)))
            grid.append(row)
        for iv in range(nv):
            for ix in range(nx):
                m = mat if (ix // 4 + iv // 2) % 5 != 3 else "Laerred2"
                a, b, c, d = grid[iv][ix], grid[iv][ix + 1], grid[iv + 1][ix + 1], grid[iv + 1][ix]
                g.poly([a, b, c, d] if side > 0 else [d, c, b, a], m, True)
        # Kanten ned til jorden (et skørt, så der ikke er hul).
        for ix in range(nx):
            a, b = grid[nv][ix], grid[nv][ix + 1]
            g.poly([a, b, Vector((b.x, b.y + side * 0.12, 0.0)), Vector((a.x, a.y + side * 0.12, 0.0))][::side], "Laerred2", True)

    sheet(1, "Laerred")
    sheet(-1, "Laerred")
    # Bagstykket lukker; forsiden er åben med et mørkt indre og to bundne flapper.
    g.poly([(HL, 0, H - 0.02), (HL, W + 0.0, eave), (HL, -W, eave)][::1], "Laerred2", True)
    g.poly([(-HL, -W, eave), (-HL, W, eave), (-HL, 0, H - 0.02)], "Mork")
    for s in (-1, 1):
        g.poly([(-HL + 0.01, 0, H - 0.02), (-HL + 0.01, s * W * 0.55, eave + 0.55), (-HL + 0.01, s * W * 0.2, eave + 0.1)][::s], "Laerred2", True)
    # Rygpælen stikker ud i begge ender, med to krydsede forstøtter foran.
    g.cylinder((-HL - 0.35, 0, H + 0.05), (HL + 0.35, 0, H + 0.05), 0.05, 0.045, 6, "Trae", smooth=False)
    for s in (-1, 1):
        g.cylinder((-HL - 0.3, s * 0.95, 0), (-HL - 0.02, 0, H + 0.02), 0.045, 0.04, 5, "Trae", caps=False, smooth=False)
    # Barduner og pløkke.
    for sx in (-1, 1):
        for sy in (-1, 1):
            foot = Vector((sx * (HL + 0.3), sy * (W + 0.2), 0.0))
            g.cylinder((sx * HL, sy * 0.02, H + 0.02), foot + Vector((0, 0, 0.18)), 0.012, 0.012, 4, "Reb", caps=False, smooth=False)
            g.cylinder(foot, foot + Vector((0.04, 0, 0.3)), 0.03, 0.02, 5, "Trae", smooth=False)
    # Foldede tæpper og en kasse ved åbningen, som tegner et beboet telt.
    g.box((-HL + 0.1, -0.55), 0.22, 0.28, 0, 0.3, "Laerred2", taper=0.9, rot=0.2)
    g.box((-HL + 0.15, 0.6), 0.3, 0.2, 0, 0.38, "Trae", rot=-0.1)
    return g


MODULES = [
    ("wall_a", lambda: wall("wall_a", 4.5, 11, "crenel")),
    ("wall_b", lambda: wall("wall_b", 4.5, 23, "ragged")),
    ("wall_low", lambda: wall("wall_low", 2.4, 37, "ragged")),
    ("lintel", lambda: wall("lintel", 1.1, 53, "flat")),
    ("pillar", lambda: pillar("pillar", 5, False)),
    ("pillar_broken", lambda: pillar("pillar_broken", 9, True)),
    ("tent", lambda: tent("tent")),
    ("stake", lambda: stake("stake")),
    ("brazier", lambda: brazier("brazier")),
    ("rubble", lambda: rubble("rubble", 3)),
]


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def build():
    col = bpy.data.collections.get("Saet") or bpy.data.collections.new("Saet")
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    objs = {}
    for name, fn in MODULES:
        g = fn()
        objs[name] = g.build(col)
        log(f"{name}: {g.tris()} trekanter")
    return objs


ROW_X = {}


def lay_out_row(objs):
    """Moduler på række til forhåndsvisning (eksporten sætter dem tilbage i origo)."""
    x = 0.0
    for name, ob in objs.items():
        w = max(d for d in ob.dimensions) + 1.0
        ROW_X[name] = x + w / 2
        ob.location = (x + w / 2, 0, 0)
        x += w + 1.0


def export_glb(objs):
    out = os.path.join(ART, "wastes_kit.glb")
    for ob in objs.values():
        ob.location = (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs.values():
        ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out, export_format="GLB", use_selection=True, export_yup=True, export_apply=True, export_lights=False, export_cameras=False, export_image_format="AUTO")
    log(f"eksporteret: {out} ({os.path.getsize(out) / 1e6:.1f} MB)")
    lay_out_row(objs)


def render(prefix, objs):
    """Skærmbilleder med Cycles (kører også uden grafikkort)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 24
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    world = sc.world or bpy.data.worlds.new("Verden")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.58, 0.6, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), math.radians(10), math.radians(-35))
    sc.collection.objects.link(sun)
    # Jord under modulerne.
    bpy.ops.mesh.primitive_plane_add(size=120, location=(30, 0, -0.01))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new("Jord")
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.2, 0.19, 0.17, 1)
    ground.data.materials.append(gm)
    cam_data = bpy.data.cameras.new("Kamera")
    cam = bpy.data.objects.new("Kamera", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam_data.lens = 35

    def look(loc, target):
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()

    only = arg("--views")
    sc.render.resolution_x, sc.render.resolution_y = 1500, 700
    shots = [("moduler", Vector((29, -34, 7)), Vector((29, 0, 1.6)))]
    for name in ("tent", "wall_a", "pillar", "brazier"):
        x = ROW_X[name]
        dist = {"tent": 9, "wall_a": 12, "pillar": 7, "brazier": 4}[name]
        shots.append((name, Vector((x - dist * 0.55, -dist, dist * 0.45)), Vector((x, 0, {"brazier": 0.8, "pillar": 1.8, "wall_a": 2.2}.get(name, 1.4)))))
    for name, loc, target in shots:
        if only and name not in only.split(","):
            continue
        look(loc, target)
        sc.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)


def main():
    clear_scene()
    objs = build()
    lay_out_row(objs)
    if RENDER:
        render(RENDER, objs)
    if "--export" in ARGV:
        export_glb(objs)
    if SAVE:
        out = os.path.join(ART, "wastes.blend")
        bpy.ops.wm.save_as_mainfile(filepath=out, relative_remap=True)
        log(f"gemt: {out}")


main()

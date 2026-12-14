"""Bygger byggesættet til Frostplateauet (kæmpernes sten, bjælkehytten, graner og døde træer).

Sættet er en række moduler, der står i origo med foden på jorden. Klienten
(src/engine/realisticFrost.ts) stiller dem op efter layoutet i
packages/shared/src/world/frost.ts. Kør fra repoets rod:

    blender -b -P packages/client/scripts/blender/build_frost.py -- --export
    pnpm --filter @onlinerpg/client realistic-frost

Eller i en åben Blender (MCP): sæt FROST_ARGS = ["--export"] og kør
exec(open(r"<repo>/packages/client/scripts/blender/build_frost.py").read()).

Valgfrit efter "--":
    --phase 1     kun grove former med flade farver (ingen teksturer eller baking)
    --export      eksportér til art/frost/frost_kit.glb (modulerne i origo)
    --render F    gem skærmbilleder (F_<vinkel>.png) med Cycles
    --no-bake     brug de bagte kort fra sidste kørsel (art/frost/textures/frost_*.png)
    --no-save     gem ikke art/frost/frost.blend

Moduler (navnet bliver til knudens navn i glb-filen):
    monolith_a/_b/_c  kæmpernes monolitter, 8 / 10,5 / 13 m, 2,2 x 1,6 m ved foden
    monolith_broken   knækket monolit, 4,5 m
    monolith_fallen   væltet monolit, 9 m lang langs y (spillets z), 1,8 m bred
    giant_step        kæmpetrin, 8 x 6 x 1 m (skaleres til kassen)
    boulder_1..5      klippesten, ca. 1,8 m brede og 0,9-1,3 m høje (rund, kantet, lagdelt,
                      høj og skæv, en gruppe); fortsætter 0,3 m under jorden. Materialet
                      "Klippe" har farve og normal bagt fra højpolygon (frost_boulder_*.png)
    cabin             forladt bjælkehytte, 5 x 6 m og 3,2 m høj, dør mod -y
    spruce_1..5       frosne graner, 7-11 m
    dead_tree_1/2     døde, frosne løvtræer

Mål: meter, front mod -y, pivot ved foden. glTF vender Blenders (x, y, z) til
spillets (x, z, -y), så -y i Blender er +z i spillet (hyttens dør).

Sne: ingen sne er bagt ind. Spillet lægger sne på alle opadvendte flader i
shaderen (addSnowLayer). Hver knude har en farvekanal "Data" (COLOR_0):
    R  vind: 0 ved stammen og roden, 1 i grenspidserne
    G  himmel: 1 = åben mod himlen (sne må ligge), 0 = under tag eller udhæng
    B  ambient occlusion (bagt med Cycles)
Klienten bruger kanalerne i sin egen shader; materialerne bruger dem ikke.
"""

import math
import os
import random
import sys

import bpy
from mathutils import Matrix, Vector, noise
from mathutils.bvhtree import BVHTree

if "FROST_ARGS" in globals():
    ARGV = list(globals()["FROST_ARGS"])
else:
    ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


PHASE = int(arg("--phase", "2"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV
BAKE = "--no-bake" not in ARGV and PHASE >= 2


def repo_dir():
    start = globals().get("FROST_REPO") or os.path.dirname(os.path.abspath(globals().get("__file__", os.getcwd())))
    d = start
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


ART = os.path.join(repo_dir(), "packages", "client", "art", "frost")
TEX_DIR = os.path.join(ART, "textures")
os.makedirs(TEX_DIR, exist_ok=True)


def log(msg):
    print(f"[frost] {msg}", flush=True)


# --- Materialer -------------------------------------------------------------

# Materiale: (Poly Haven-tekstur, meter pr. gentagelse, farvefaktor). 1K over 2 m = 512 px/m.
TEXTURED = {
    "Kaempesten": ("rock_08", 2.0, (1.0, 1.0, 1.0)),
    "Granbark": ("knotted_pine_bark", 1.6, (0.62, 0.6, 0.6)),
    "Doedbark": ("bark_willow_02", 1.6, (0.72, 0.72, 0.74)),
    "Bjaelke": ("rough_wood", 2.0, (0.62, 0.6, 0.58)),
    "Braedder": ("weathered_planks", 2.0, (0.6, 0.6, 0.6)),
}
# Materiale: (farve, ruhed). Flade farver i fase 1 for de teksturerede.
PLAIN = {
    "Is": ((0.55, 0.7, 0.8), 0.12),
    "Sne": ((0.8, 0.83, 0.88), 0.8),
    "Mork": ((0.015, 0.013, 0.012), 1.0),
    "Kvist": ((0.06, 0.11, 0.08), 0.85),
    "Runer": ((0.3, 0.33, 0.37), 0.9),
    "Lanterne": ((1.0, 0.62, 0.3), 0.3),
    "Klippe": ((0.42, 0.45, 0.5), 0.85),
}
# Glødende materialer: navn -> (farve, styrke). Eksporteres som emissive i glTF.
EMISSIVE = {"Lanterne": ((1.0, 0.55, 0.22), 2.0)}
PHASE1_COLOR = {
    "Kaempesten": (0.42, 0.45, 0.5),
    "Granbark": (0.12, 0.1, 0.09),
    "Doedbark": (0.28, 0.27, 0.26),
    "Bjaelke": (0.3, 0.27, 0.23),
    "Braedder": (0.24, 0.22, 0.2),
}
# Bagte kort (atlas fra højpolygon, se bake_atlases): materiale -> (filnavn, ruhed).
BAKED = {
    "Kvist": ("frost_twig", 0.8),
    "Runer": ("frost_runes", 0.7),
}
TILE = {k: v[1] for k, v in TEXTURED.items()}


def cold_stone_texture(src):
    """Kold, gråblå udgave af Poly Havens rock_08 (den er sandfarvet): frost_stone_diff.png."""
    out = os.path.join(TEX_DIR, "frost_stone_diff.png")
    if os.path.exists(out) and os.path.getmtime(out) > os.path.getmtime(src) and "--fresh" not in ARGV:
        return out
    import numpy as np

    img = bpy.data.images.load(src)
    w, h = img.size
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    a = a.reshape(h, w, 4)
    lum = a[..., :3] @ np.array([0.3, 0.55, 0.15], np.float32)
    # Mere kontrast i lysheden, næsten ingen farve tilbage, og et koldt skær.
    lum = np.clip((lum - lum.mean()) * 1.35 + 0.5, 0, 1)
    rgb = lum[..., None] * np.array([0.86, 0.9, 0.97], np.float32) * 0.95
    rgb = rgb * 0.85 + a[..., :3] * 0.15 * np.array([0.8, 0.85, 0.95], np.float32)
    out_img = bpy.data.images.new("frost_stone_diff", w, h, alpha=False)
    out_img.pixels.foreach_set(np.dstack([rgb, np.ones((h, w), np.float32)]).ravel())
    out_img.filepath_raw = out
    out_img.file_format = "PNG"
    out_img.save()
    bpy.data.images.remove(out_img)
    log("lavet: frost_stone_diff.png")
    return out


def material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    # Kun kvistene er tosidede (glTF doubleSided); resten er lukkede former.
    mat.use_backface_culling = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    if name in TEXTURED and PHASE >= 2:
        tid, _, tint = TEXTURED[name]

        def img(kind, color):
            node = nt.nodes.new("ShaderNodeTexImage")
            path = os.path.join(TEX_DIR, f"{tid}_{kind}_1k.jpg")
            # Stenens farve er en afledt, kold og gråblå udgave (se cold_stone_texture).
            if kind == "diff" and name == "Kaempesten":
                path = cold_stone_texture(path)
            node.image = bpy.data.images.load(path, check_existing=True)
            if not color:
                node.image.colorspace_settings.name = "Non-Color"
            return node

        # Farvefaktoren eksporteres som baseColorFactor (glTF ganger den på teksturen).
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        nt.links.new(img("diff", True).outputs["Color"], mix.inputs["A"])
        mix.inputs["B"].default_value = (*tint, 1)
        nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
        nt.links.new(img("rough", False).outputs["Color"], bsdf.inputs["Roughness"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(img("nor_gl", False).outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        mat.diffuse_color = (*PHASE1_COLOR[name], 1)
    elif name == "Klippe" and PHASE >= 2:
        # Klippestenene: farve (med fin AO) og normal bagt fra højpolygon (build_boulders).
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{BOULDER_TEX}_color.png"), check_existing=True)
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        nrm = nt.nodes.new("ShaderNodeTexImage")
        nrm.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{BOULDER_TEX}_normal.png"), check_existing=True)
        nrm.image.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nrm.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Roughness"].default_value = PLAIN[name][1]
        mat.diffuse_color = (*PLAIN[name][0], 1)
    elif name in BAKED and PHASE >= 2:
        prefix, rough = BAKED[name]
        tex = nt.nodes.new("ShaderNodeTexImage")
        tex.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{prefix}_color.png"), check_existing=True)
        tex.image.alpha_mode = "STRAIGHT"
        nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
        # Alfa klippes ved 0,5 (glTF alphaMode MASK).
        clip = nt.nodes.new("ShaderNodeMath")
        clip.operation = "ROUND"
        nt.links.new(tex.outputs["Alpha"], clip.inputs[0])
        nt.links.new(clip.outputs[0], bsdf.inputs["Alpha"])
        nrm = nt.nodes.new("ShaderNodeTexImage")
        nrm.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{prefix}_normal.png"), check_existing=True)
        nrm.image.colorspace_settings.name = "Non-Color"
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nrm.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        bsdf.inputs["Roughness"].default_value = rough
        mat.use_backface_culling = name != "Kvist"
        if hasattr(mat, "surface_render_method"):
            mat.surface_render_method = "DITHERED"
        mat.diffuse_color = (*PLAIN[name][0], 1)
    else:
        color, rough = PLAIN.get(name, (PHASE1_COLOR.get(name, (0.5, 0.5, 0.5)), 0.9))
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        mat.diffuse_color = (*color, 1)
    if name in EMISSIVE:
        ec, strength = EMISSIVE[name]
        bsdf.inputs["Emission Color"].default_value = (*ec, 1)
        bsdf.inputs["Emission Strength"].default_value = strength
    return mat


# --- Geometri ---------------------------------------------------------------


class Geo:
    """Samler polygoner (Blender-koordinater) til ét mesh pr. modul.

    Hver polygon har et materiale, glat/skarp, valgfri UV pr. hjørne (ellers
    kasseprojektion i meter) og vind pr. hjørne (R i Data-kanalen).
    """

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.mat = []
        self.smooth = []
        self.uv = []
        self.wind = []

    def poly(self, pts, mat, smooth=False, uv=None, wind=None):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.mat.append(mat)
        self.smooth.append(smooth)
        self.uv.append(uv)
        self.wind.append(wind or [0.0] * len(pts))

    def grid(self, rows, mat, smooth=True, uv=None, wind=None, closed=False):
        """Flader mellem rækker af punkter (rows[j][i]); uv/wind som rækker af samme form."""
        for j in range(len(rows) - 1):
            n = len(rows[j])
            for i in range(n if closed else n - 1):
                k = (i + 1) % n
                idx = [(j, i), (j, k), (j + 1, k), (j + 1, i)]
                self.poly(
                    [rows[a][b] for a, b in idx],
                    mat,
                    smooth,
                    [uv[a][b] for a, b in idx] if uv else None,
                    [wind[a][b] for a, b in idx] if wind else None,
                )

    def cylinder(self, p0, p1, r0, r1, n, mat, caps=True, smooth=True, segs=1, bend=None, uv_tile=None, wind=(0.0, 0.0), phase=0.0, rough=0.0, seed=0.0):
        """Rør fra p0 til p1. bend(t) giver en forskydning; uv_tile lægger u langs røret (træ, bark)."""
        p0, p1 = Vector(p0), Vector(p1)
        axis = (p1 - p0).normalized()
        length = (p1 - p0).length
        helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
        u = axis.cross(helper).normalized()
        w = axis.cross(u)
        rows, uvs, winds = [], [], []
        for s in range(segs + 1):
            t = s / segs
            c = p0.lerp(p1, t) + (Vector(bend(t)) if bend else Vector())
            r = r0 + (r1 - r0) * t
            row, uvr = [], []
            for i in range(n + 1):
                a = 2 * math.pi * i / n + phase
                d = u * math.cos(a) + w * math.sin(a)
                k = 1.0
                if rough:
                    k += rough * noise.noise(Vector((d.x * 1.7 + seed, d.y * 1.7, t * length * 1.3)))
                row.append(c + d * r * k)
                if uv_tile:
                    uvr.append((t * length / uv_tile, (i / n) * 2 * math.pi * max(r0, 0.05) / uv_tile))
            rows.append(row)
            uvs.append(uvr)
            winds.append([wind[0] + (wind[1] - wind[0]) * t] * (n + 1))
        # Rækkerne har et ekstra punkt (sømmen), så UV kan gå hele vejen rundt.
        self.grid(rows, mat, smooth, uvs if uv_tile else None, winds)
        if caps:
            for row, flip in ((rows[0], True), (rows[-1], False)):
                ring = row[:-1]
                self.poly(list(reversed(ring)) if flip else ring, mat, False, None, [winds[0][0] if flip else winds[-1][0]] * len(ring))
        return rows

    def build(self, col):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        names = list(dict.fromkeys(self.mat))
        for n in names:
            me.materials.append(material(n))
        me.polygons.foreach_set("material_index", [names.index(m) for m in self.mat])
        me.polygons.foreach_set("use_smooth", self.smooth)
        uv = me.uv_layers.new(name="UVMap")
        data = []
        for poly, m, given in zip(me.polygons, self.mat, self.uv):
            if given:
                for c in given:
                    data += [c[0], c[1]]
                continue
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
        # Data-kanalen: R = vind; G (himmel) og B (AO) fyldes senere.
        attr = me.color_attributes.new("Data", "BYTE_COLOR", "CORNER")
        cols = []
        for winds in self.wind:
            for wv in winds:
                cols += [wv, 1.0, 1.0, 1.0]
        attr.data.foreach_set("color", cols)
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.find("Data")
        me.validate()
        ob = bpy.data.objects.new(self.name, me)
        col.objects.link(ob)
        return ob

    def tris(self):
        return sum(len(f) - 2 for f in self.f)


def superellipse(n, hx, hy, k=5.0, phase=0.0):
    """Afrundet rektangel med n punkter (k stort = skarpere hjørner)."""
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n + phase
        c, s = math.cos(a), math.sin(a)
        pts.append((hx * math.copysign(abs(c) ** (2 / k), c), hy * math.copysign(abs(s) ** (2 / k), s)))
    return pts


def rounded_block(g, center, half, radius, mat, cuts, seed, rough=0.08, freq=0.7, rot=0.0, tilt=None, sink=0.0, flat_bottom=True):
    """Kasse med afrundede, nedslidte kanter og støj (kæmpetrin, brudstykker, fundamentsten)."""
    hx, hy, hz = half
    inner = Vector((max(hx - radius, 0.01), max(hy - radius, 0.01), max(hz - radius, 0.01)))
    rot_m = Matrix.Rotation(rot, 3, "Z")
    if tilt:
        rot_m = rot_m @ Matrix.Rotation(tilt[0], 3, "X") @ Matrix.Rotation(tilt[1], 3, "Y")
    cx, cy, cz = cuts

    def point(p):
        q = Vector((max(-inner.x, min(inner.x, p.x)), max(-inner.y, min(inner.y, p.y)), max(-inner.z, min(inner.z, p.z))))
        d = p - q
        n = d.normalized() if d.length > 1e-6 else Vector((0, 0, 1))
        pos = q + n * radius
        disp = noise.noise(pos * freq + Vector((seed, seed * 0.7, 0))) * rough + noise.noise(pos * freq * 3.1 + Vector((0, seed, 3))) * rough * 0.35
        pos += n * disp
        if flat_bottom and pos.z < -hz + 0.02:
            pos.z = -hz
        return Vector(center) + rot_m @ pos - Vector((0, 0, sink))

    def face(axis, sign):
        # Gitter på én side af kassen (cuts punkter pr. akse).
        a1, a2 = [i for i in range(3) if i != axis]
        n1, n2 = (cx, cy, cz)[a1], (cx, cy, cz)[a2]
        rows = []
        for j in range(n2 + 1):
            row = []
            for i in range(n1 + 1):
                p = [0.0, 0.0, 0.0]
                p[axis] = sign * half[axis]
                p[a1] = -half[a1] + 2 * half[a1] * i / n1
                p[a2] = -half[a2] + 2 * half[a2] * j / n2
                row.append(point(Vector(p)))
            rows.append(row)
        # Orienter fladerne udad: sammenlign gitterets normal med sidens retning.
        a, b, d = rows[0][0], rows[0][1], rows[1][0]
        out = [0.0, 0.0, 0.0]
        out[axis] = sign
        if (b - a).cross(d - a).dot(rot_m @ Vector(out)) < 0:
            rows = [list(reversed(r)) for r in rows]
        g.grid(rows, mat, True)

    for axis in range(3):
        for sign in (-1, 1):
            if axis == 2 and sign < 0 and flat_bottom:
                continue
            face(axis, sign)


def icicles(g, pts, rnd, length=(0.15, 0.6), radius=(0.03, 0.07), mat="Is"):
    """Istapper, der hænger fra punkterne (kegler med 5 sider)."""
    for p in pts:
        L = rnd.uniform(*length)
        r = rnd.uniform(*radius) * (0.6 + 0.6 * L / length[1])
        base = Vector(p)
        tip = base + Vector((rnd.uniform(-0.03, 0.03), rnd.uniform(-0.03, 0.03), -L))
        ring = []
        for i in range(5):
            a = 2 * math.pi * i / 5 + rnd.random()
            ring.append(base + Vector((math.cos(a) * r, math.sin(a) * r, 0)))
        # Siderne vender udad, og låget (mod taget eller stenen) vender opad.
        for i in range(5):
            g.poly([ring[(i + 1) % 5], ring[i], tip], mat, True)
        g.poly(ring, mat)


def decal(g, bvh, n_out, center, along, z0, length, width, v0, v1, step=0.3, cols=4, lift=0.012):
    """Dekal (runer eller sprække med is) lagt på fladen ved at skyde stråler ind mod stenen.

    Båndet går lodret fra z0; u løber langs båndet (2 m pr. gentagelse), v på
    tværs fra v0 til v1 i kortet. n_out er fladens retning udad (vandret).
    """
    n_out = Vector(n_out).normalized()
    t = Vector((0, 0, 1)).cross(n_out)
    rows, uvs = [], []
    steps = max(2, int(length / step))
    for j in range(steps + 1):
        z = z0 + length * j / steps
        row, uvr = [], []
        for i in range(cols + 1):
            a = (i / cols - 0.5) * width
            origin = Vector(center) + t * (along + a) + n_out * 6 + Vector((0, 0, z))
            hit, nrm, _, _ = bvh.ray_cast(origin, -n_out, 12.0)
            if hit is None:
                return False
            row.append(hit + nrm * lift)
            uvr.append(((z - z0) / 2.0, v0 + (v1 - v0) * i / cols))
        rows.append(row)
        uvs.append(uvr)
    g.grid(rows, "Runer", True, uvs)
    return True


def stone_bvh(g):
    faces = [f for f, m in zip(g.f, g.mat) if m == "Kaempesten"]
    return BVHTree.FromPolygons([tuple(v) for v in g.v], faces)


# --- Kæmpernes sten ---------------------------------------------------------

W_MONO, D_MONO = 2.2, 1.6  # monolitternes fod (spillets kasse)


def monolith(name, H, seed, broken=False, lean=(0.0, 0.0), w=W_MONO, d=D_MONO, sink=0.4):
    """Hugget monolit: smallere foroven, let skæv, med skrå eller knækket top og istapper."""
    rnd = random.Random(seed)
    g = Geo(name)
    n = 26
    base = superellipse(n, w / 2, d / 2, k=5.0, phase=math.pi / n)
    rings = max(8, int(H / 0.42))
    # Toppen: skrå (hugget) eller takket (knækket).
    slant = rnd.uniform(0.25, 0.6) * (1 if rnd.random() < 0.5 else -1)
    chip = (rnd.choice((-1, 1)) * w / 2, rnd.choice((-1, 1)) * d / 2)

    def top_z(i):
        x, y = base[i]
        z = H - slant * (x / (w / 2)) * 0.5 - 0.15 * (y / (d / 2))
        # Et afslået hjørne på toppen.
        corner = math.hypot(x - chip[0], y - chip[1])
        z -= max(0.0, 1 - corner / 1.1) * 0.9
        if broken:
            z += noise.noise(Vector((x * 2.2 + seed, y * 2.2, 0))) * 0.55 + rnd.uniform(-0.1, 0.1)
        return z

    tops = [top_z(i) for i in range(n)]
    rows = []
    for j in range(rings + 1):
        t = j / rings
        row = []
        for i in range(n):
            x, y = base[i]
            z = -sink + (tops[i] + sink) * t
            tz = (z + sink) / (H + sink)
            taper = 1 - 0.2 * tz + 0.03 * math.sin(tz * math.pi)
            off = Vector((lean[0], lean[1], 0)) * (tz ** 2) * H * 0.05
            p = Vector((x * taper, y * taper, z)) + off
            # Hugget overflade: store, flade buler og små ujævnheder ud fra midten.
            radial = Vector((x / (w / 2), y / (d / 2), 0)).normalized()
            q = p * Vector((0.35, 0.35, 0.22)) + Vector((seed, seed * 1.3, 0))
            disp = noise.noise(q) * 0.22 + noise.noise(p * Vector((1.1, 1.1, 0.5)) + Vector((7, seed, 0))) * 0.07 + noise.noise(p * 3.0) * 0.02
            # Afslåede hjørner: kanterne mellem siderne er slidt mere ned end fladerne.
            corner = abs(abs(x) / (w / 2) - abs(y) / (d / 2))
            disp -= 0.07 * max(0.0, 1 - corner * 2.5) * (0.6 + 0.8 * noise.noise(p * 0.8 + Vector((seed, 3, 1))))
            row.append(p + radial * disp)
        rows.append(row)
    # UV: u er omkredsen og v højden i meter (ingen strækning, én søm bagpå).
    perim = [0.0]
    for i in range(n):
        a, b = base[i], base[(i + 1) % n]
        perim.append(perim[-1] + math.hypot(b[0] - a[0], b[1] - a[1]))
    tile = TILE["Kaempesten"]
    seam_rows = [row + [row[0]] for row in rows]
    seam_uv = [[(perim[i] / tile, row[i % n].z / tile) for i in range(n + 1)] for row in rows]
    g.grid(seam_rows, "Kaempesten", True, seam_uv)
    if sink <= 0:
        # Bunden er også et brud (den væltede sten ligger frit): takket flade ind mod midten.
        bot = rows[0]
        cb = sum(bot, Vector()) / n + Vector((0, 0, -0.25))
        mid = [p.lerp(cb, 0.5) + Vector((0, 0, noise.noise(p * 2.3 + Vector((seed, 0, 0))) * 0.2 - 0.1)) for p in bot]
        g.grid([mid, bot], "Kaempesten", True, closed=True)
        for i in range(n):
            g.poly([mid[(i + 1) % n], mid[i], cb], "Kaempesten", True)
    # Topflade: en indre ring og en midte (takket ved knækket top).
    top = rows[-1]
    c = sum(top, Vector()) / n
    c.z = sum(p.z for p in top) / n + (rnd.uniform(-0.2, 0.25) if broken else 0.04)
    inner = [p.lerp(c, 0.5) + Vector((0, 0, (noise.noise(p * 2.0) * 0.18 if broken else 0.02))) for p in top]
    g.grid([top, inner], "Kaempesten", True, closed=True)
    for i in range(n):
        g.poly([inner[i], inner[(i + 1) % n], c], "Kaempesten", True)
    if PHASE >= 2:
        # Runebånd lodret op ad forsiden og sprækker med is på siderne.
        bvh = stone_bvh(g)
        if H > 6:
            decal(g, bvh, (0, -1, 0), (0, 0, 0), rnd.uniform(-0.25, 0.15), H * 0.16, min(3.6, H * 0.4), 0.82, 0.5, 1.0)
        for k in range(2 if H > 6 else 1):
            side = rnd.choice(((1, 0, 0), (-1, 0, 0), (0, 1, 0)))
            band = rnd.random() < 0.5
            zc = rnd.uniform(0.1, 0.45) * H
            decal(g, bvh, side, (0, 0, 0), rnd.uniform(-0.2, 0.2), zc, rnd.uniform(0.35, 0.55) * H, 0.42, 0.0 if band else 0.25, 0.25 if band else 0.5, cols=3)
    # Istapper fra den laveste del af topkanten.
    low = sorted(range(n), key=lambda i: top[i].z)[:5]
    icicles(g, [top[i] + (top[i] - c).normalized() * 0.02 for i in low], rnd, (0.2, 0.9), (0.04, 0.08))
    return g


def monolith_fallen(name, seed):
    """Væltet monolit, der ligger langs y, halvt begravet, med knækkede ender."""
    g = monolith(name, 9.0, seed, broken=True, w=1.8, d=1.6, sink=0.0)
    # Læg den ned: højden langs -y, foden ved y = 4,5, ned i jorden.
    m = Matrix.Translation((0, -4.5, 0.62)) @ Matrix.Rotation(math.radians(-88), 4, "X") @ Matrix.Rotation(0.3, 4, "Z")
    g.v = [m @ v for v in g.v]
    # Istapperne hang fra toppen; fjern dem (de ville stå vandret). Is-fladerne er de sidste.
    keep = [i for i, mt in enumerate(g.mat) if mt != "Is"]
    used = sorted({vi for i in keep for vi in g.f[i]})
    remap = {old: new for new, old in enumerate(used)}
    g.v = [g.v[i] for i in used]
    g.f = [tuple(remap[vi] for vi in g.f[i]) for i in keep]
    for attr in ("mat", "smooth", "uv", "wind"):
        setattr(g, attr, [getattr(g, attr)[i] for i in keep])
    # Nye istapper langs undersiden af den side, der hælder.
    rnd = random.Random(seed + 9)
    pts = []
    for k in range(9):
        y = -3.8 + k * 0.85 + rnd.uniform(-0.2, 0.2)
        pts.append(Vector((0.88 + rnd.uniform(-0.05, 0.05), y, 0.95 + rnd.uniform(-0.1, 0.05))))
    icicles(g, pts, rnd, (0.1, 0.35), (0.025, 0.05))
    return g


def giant_step(name, seed):
    """Kæmpetrin: tre store, nedslidte blokke, 8 x 6 x 1 m tilsammen."""
    g = Geo(name)
    rnd = random.Random(seed)
    x = -4.0
    for k, bw in enumerate((2.9, 2.4, 2.7)):
        cx = x + bw / 2
        rounded_block(g, (cx, rnd.uniform(-0.05, 0.05), 0.5), (bw / 2 - 0.03, 3.0 - rnd.uniform(0, 0.15), 0.5 + rnd.uniform(-0.04, 0.04)), 0.14, "Kaempesten", (5, 8, 2), seed + k * 3.1, rough=0.06, rot=rnd.uniform(-0.02, 0.02))
        x += bw
    return g


# --- Bjælkehytten -----------------------------------------------------------

CABIN = (5.0, 6.0, 3.2)  # CABIN_SIZE: x, y (spillets z) og højde
LOG_R = 0.14
LX, LY = 4.4, 5.4  # bjælkernes midterlinjer; enderne stikker 0,3 m ud (5 x 6 m)
STEP = 2 * LOG_R * 0.86  # højden mellem to skifter
EAVE = 1.62  # sidevæggenes øverste skifte
RIDGE = 3.06  # tagets underside ved kippen
ROOF_X = 2.62  # tagets udhæng mod siderne
ROOF_Y = LY / 2 + 0.5  # tagets udhæng over gavlene
SLOPE = (RIDGE - (EAVE + LOG_R)) / (LX / 2 + 0.05)
DOOR = (0.0, 1.8, 2.1)  # døråbningens midte (x), bredde og højde i forreste gavl (-y); som kollisionen i frost.ts
# Vinduer: (side, y-midte, bredde, z fra og til); et lille vindue i hver langside.
WINDOWS = ((1, 0.7, 0.62, 0.78, 1.28), (-1, -0.9, 0.55, 0.82, 1.26))
LANTERN = Vector((1.3, -3.15, 2.0))  # spillets (1,3, 2,0, 3,15): til højre for døren, set udefra
FLOOR = 0.04  # gulvplankernes overside
SAG = 0.13  # så meget synker kippen på midten


def roof_z(x, y):
    """Tagets underside: sadeltag, der synker på midten under sneen."""
    sag = SAG * math.cos(math.pi * y / (2 * ROOF_Y)) * (1 - abs(x) / ROOF_X * 0.4)
    return RIDGE - SLOPE * abs(x) - sag


def beam(g, p0, p1, rnd):
    """En rund, let krum bjælke med 8 sider og lidt ujævn tykkelse."""
    length = (Vector(p1) - Vector(p0)).length
    r = LOG_R * rnd.uniform(0.96, 1.06)
    bow = rnd.uniform(-0.025, 0.025)
    g.cylinder(p0, p1, r, r * rnd.uniform(0.92, 0.98), 8, "Bjaelke", caps=True, segs=max(2, int(length / 1.2)), bend=lambda t: (0, 0, bow * math.sin(math.pi * t)), uv_tile=TILE["Bjaelke"], phase=rnd.uniform(0, 1), rough=0.05, seed=rnd.random() * 10)


def box(g, c, size, mat, rot=0.0, pivot=None, uv=True):
    """Kasse med midte c og mål size, drejet rot om z (om pivot, ellers om midten). Fladerne vender udad."""
    c = Vector(c)
    hx, hy, hz = (v / 2 for v in size)
    pv = Vector(pivot) if pivot is not None else c
    rm = Matrix.Rotation(rot, 3, "Z")
    P = lambda x, y, z: pv + rm @ (c + Vector((x, y, z)) - pv)
    corners = {(i, j, k): P(i * hx, j * hy, k * hz) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)}
    faces = (
        ((-1, -1, -1), (-1, 1, -1), (1, 1, -1), (1, -1, -1)),  # bund
        ((-1, -1, 1), (1, -1, 1), (1, 1, 1), (-1, 1, 1)),  # top
        ((-1, -1, -1), (1, -1, -1), (1, -1, 1), (-1, -1, 1)),  # -y
        ((1, 1, -1), (-1, 1, -1), (-1, 1, 1), (1, 1, 1)),  # +y
        ((-1, 1, -1), (-1, -1, -1), (-1, -1, 1), (-1, 1, 1)),  # -x
        ((1, -1, -1), (1, 1, -1), (1, 1, 1), (1, -1, 1)),  # +x
    )
    for f in faces:
        g.poly([corners[k] for k in f], mat)


def cabin(name, seed=11):
    """Den forladte bjælkehytte: man kan gå ind ad døren i forreste gavl (-y, spillets +z).

    Væggenes midterlinjer (x = ±LX/2, y = ±LY/2) og døråbningen passer med kollisionen i
    shared/src/world/frost.ts. Indeni: plankegulv, køje, bord og bænk, en kold jernovn og
    sne, der er føget ind ad døren. Sne udenpå lægges på i spillet.
    """
    g = Geo(name)
    rnd = random.Random(seed)
    over = 0.3  # bjælkeenderne stikker ud over hjørnerne
    dx, dw, dh = DOOR
    z = LOG_R * 0.7
    while True:
        gable = z + LOG_R > EAVE + 0.05
        # Gavlvæggene (for og bag, langs x) i lige skifter; sidevæggene (langs y) forskudt et halvt skifte.
        for side in (-1, 1):
            y = side * LY / 2
            # Gavlen bliver smallere opad; bjælkerne skæres efter taget.
            half = min(LX / 2 + over, (RIDGE - 0.04 - z - LOG_R) / SLOPE) if gable else LX / 2 + over
            if half < 0.25:
                continue
            spans = [(-half, half)]
            if side < 0 and z - LOG_R < dh:
                spans = [(-half, dx - dw / 2 - 0.04), (dx + dw / 2 + 0.04, half)]
            for a, b in spans:
                if b - a > 0.2:
                    beam(g, (a, y, z), (b, y, z), rnd)
        # Sidevæggene: en svelle i bunden (så der ikke er en sprække ved gulvet) og så forskudte skifter.
        zs_list = [z + STEP / 2] if z > LOG_R else [z, z + STEP / 2]
        for zs in zs_list:
            if zs + LOG_R > EAVE + LOG_R + 0.02:
                continue
            for side in (-1, 1):
                x = side * LX / 2
                # Svellen ender inde i gavlbjælkerne; skifterne stikker ud over hjørnerne.
                spans = [(-LY / 2, LY / 2)] if zs < LOG_R else [(-LY / 2 - over, LY / 2 + over)]
                for ws, wy, ww, wz0, wz1 in WINDOWS:
                    if ws == side and wz0 - 0.1 < zs < wz1 + 0.1:
                        spans = [(-LY / 2 - over, wy - ww / 2 - 0.02), (wy + ww / 2 + 0.02, LY / 2 + over)]
                for a, b in spans:
                    beam(g, (x, a, zs), (x, b, zs), rnd)
        z += STEP
        if z > RIDGE:
            break
    # Tætning i væggenes midterplan (mørk, tosidet): ses kun i fugerne, hvor bjælkerne ikke slutter tæt.
    def seal(pts):
        g.poly(pts, "Mork")
        g.poly(list(reversed(pts)), "Mork")

    gx = LX / 2 + 0.08
    rz = lambda x: roof_z(x, LY / 2) + 0.02
    for side in (-1, 1):
        y = side * LY / 2
        if side < 0:
            a, b = dx - dw / 2 - 0.02, dx + dw / 2 + 0.02
            seal([(-gx, y, 0), (a, y, 0), (a, y, rz(a)), (-gx, y, rz(-gx))])
            seal([(b, y, 0), (gx, y, 0), (gx, y, rz(gx)), (b, y, rz(b))])
            seal([(a, y, dh + 0.1), (b, y, dh + 0.1), (b, y, rz(b)), (0, y, rz(0)), (a, y, rz(a))])
        else:
            seal([(-gx, y, 0), (gx, y, 0), (gx, y, rz(gx)), (0, y, rz(0)), (-gx, y, rz(-gx))])
    for side in (-1, 1):
        x = side * LX / 2
        y0, y1, ztop = -LY / 2 - 0.08, LY / 2 + 0.08, EAVE - 0.1
        for ws, wy, ww, wz0, wz1 in WINDOWS:
            if ws != side:
                continue
            a, b = wy - ww / 2 - 0.01, wy + ww / 2 + 0.01
            seal([(x, y0, 0), (x, a, 0), (x, a, ztop), (x, y0, ztop)])
            seal([(x, b, 0), (x, y1, 0), (x, y1, ztop), (x, b, ztop)])
            seal([(x, a, 0), (x, b, 0), (x, b, wz0), (x, a, wz0)])
            seal([(x, a, wz1), (x, b, wz1), (x, b, ztop), (x, a, ztop)])
    # Dørkarme: brædder over bjælkeenderne i hele vægtykkelsen.
    for sx in (-1, 1):
        box(g, (dx + sx * (dw / 2 + 0.04), -LY / 2, dh / 2 + 0.06), (0.08, 2 * LOG_R + 0.06, dh + 0.12), "Braedder")
    box(g, (dx, -LY / 2, dh + 0.06), (dw + 0.16, 2 * LOG_R + 0.06, 0.08), "Braedder")
    # Vinduernes karme.
    for ws, wy, ww, wz0, wz1 in WINDOWS:
        x = ws * LX / 2
        for zz in (wz0, wz1):
            box(g, (x, wy, zz), (2 * LOG_R + 0.06, ww + 0.1, 0.06), "Braedder")
        for sy in (-1, 1):
            box(g, (x, wy + sy * (ww / 2 + 0.02), (wz0 + wz1) / 2), (2 * LOG_R + 0.06, 0.05, wz1 - wz0), "Braedder")
        # Rude med rim (Is), lidt inde i væggen; tosidet som to flader.
        xr = x - ws * 0.03
        q = [(xr, wy - ww / 2, wz0), (xr, wy + ww / 2, wz0), (xr, wy + ww / 2, wz1), (xr, wy - ww / 2, wz1)]
        g.poly(q if ws > 0 else list(reversed(q)), "Is")
        g.poly(list(reversed(q)) if ws > 0 else q, "Is")
    # Bræt mellem sidevæggens øverste bjælke og taget (ellers en sprække under taget), ude og inde.
    for side in (-1, 1):
        for face_out in (True, False):
            x = side * (LX / 2 + (LOG_R - 0.02 if face_out else -(LOG_R - 0.02)))
            rows = []
            for j in range(9):
                y = -LY / 2 + LY * j / 8
                rows.append([Vector((x, y, EAVE - 0.25)), Vector((x, y, roof_z(x, y) + 0.03))])
            # Rækkerne går langs +y; fladen skal vende ud (face_out) eller ind.
            out = side if face_out else -side
            cols = [[r[0] for r in rows], [r[1] for r in rows]]
            g.grid(cols if out > 0 else cols[::-1], "Braedder", False)
    # Gavlbrædder under taget: et bånd langs taglinjen, så der ikke er lys mellem bjælkeenderne og taget.
    for side in (-1, 1):
        for face_out in (True, False):
            y = side * LY / 2 + (side if face_out else -side) * (LOG_R - 0.03)
            top, bot = [], []
            for i in range(9):
                x = -ROOF_X * 0.92 + 2 * ROOF_X * 0.92 * i / 8
                zt = roof_z(x, y) + 0.03
                top.append(Vector((x, y, zt)))
                bot.append(Vector((x, y, max(zt - 0.42, dh + 0.12 if abs(x) < dw / 2 + 0.2 else 0.0))))
            out = side if face_out else -side
            g.grid([top, bot] if out > 0 else [bot, top], "Braedder", False)
    # Ås og kip: rundtømmer under taget, der stikker ud over gavlene.
    for xr in (0.0, -1.25, 1.25):
        zr = roof_z(xr, 0) - LOG_R * 0.9
        beam(g, (xr, -ROOF_Y - 0.05, zr + SAG * 0.2), (xr, ROOF_Y + 0.05, zr + SAG * 0.2), rnd)
    # Taget: to flader af brædder med tykkelse, synker på midten; undersiden er hyttens loft.
    ny, nx = 8, 3
    for side in (-1, 1):
        top, bot, uv_top = [], [], []
        for j in range(ny + 1):
            y = -ROOF_Y + 2 * ROOF_Y * j / ny
            rt, rb, ru = [], [], []
            for i in range(nx + 1):
                x = side * ROOF_X * i / nx
                zb = roof_z(x, y)
                rb.append(Vector((x, y, zb)))
                rt.append(Vector((x, y, zb + 0.11)))
                ru.append((abs(x) / TILE["Braedder"], y / TILE["Braedder"]))
            top.append(rt)
            bot.append(rb)
            uv_top.append(ru)
        if side > 0:
            top = [list(reversed(r)) for r in top]
            bot = [list(reversed(r)) for r in bot]
            uv_top = [list(reversed(r)) for r in uv_top]
        # Oversiden vender opad, undersiden nedad.
        g.grid([list(reversed(r)) for r in top], "Braedder", True, [list(reversed(r)) for r in uv_top])
        g.grid(bot, "Braedder", True, uv_top)
        # Kanterne (udhæng og gavl), vendt udad.
        edge_o = [r[-1 if side < 0 else 0] for r in top]
        edge_ob = [r[-1 if side < 0 else 0] for r in bot]
        g.grid([edge_o, edge_ob] if side < 0 else [edge_ob, edge_o], "Braedder", False)
        for j in (0, ny):
            rows_e = [[bot[j][i] for i in range(nx + 1)], [top[j][i] for i in range(nx + 1)]]
            g.grid(rows_e[::-1] if j == 0 else rows_e, "Braedder", False)
    # Døren står næsten helt åben indad, hængslet i venstre side (set udefra), langs væggen.
    leaf = dw - 0.06
    inner = -LY / 2 + LOG_R + 0.03
    hinge = Vector((dx - dw / 2 + 0.03, inner, 0.0))
    box(g, (hinge.x + leaf / 2, inner + 0.025, FLOOR + (dh - 0.06) / 2 + 0.01), (leaf, 0.05, dh - 0.06), "Braedder", rot=math.radians(83), pivot=hinge)
    for zz in (0.45, dh - 0.45):
        box(g, (hinge.x + leaf * 0.4, inner - 0.005, zz), (leaf * 0.7, 0.012, 0.06), "Mork", rot=math.radians(83), pivot=hinge)
    # Gulvet: brædder i terrænhøjde (pladen under hytten er flad), lidt ud under dørtrinnet.
    ix, iy = LX / 2 - 0.02, LY / 2 + 0.05
    g.poly([(-ix, -iy - 0.1, FLOOR), (ix, -iy - 0.1, FLOOR), (ix, iy, FLOOR), (-ix, iy, FLOOR)], "Braedder", False,
           [(-ix / 1.2, -iy / 2.0), (ix / 1.2, -iy / 2.0), (ix / 1.2, iy / 2.0), (-ix / 1.2, iy / 2.0)])
    # Køjen langs venstre langvæg bagest.
    kx0, kx1, ky0, ky1 = -LX / 2 + LOG_R + 0.02, -LX / 2 + LOG_R + 0.82, 0.45, LY / 2 - LOG_R - 0.02
    kx, ky = (kx0 + kx1) / 2, (ky0 + ky1) / 2
    box(g, (kx, ky, 0.42), (kx1 - kx0, ky1 - ky0, 0.06), "Braedder")
    box(g, (kx, ky, 0.5), (kx1 - kx0 - 0.1, ky1 - ky0 - 0.12, 0.1), "Mork", rot=0.03)  # gammel halmsæk
    box(g, (kx1 - 0.03, ky, 0.52), (0.06, ky1 - ky0, 0.14), "Bjaelke")
    for sx, sy in ((kx0 + 0.04, ky0 + 0.04), (kx1 - 0.04, ky0 + 0.04), (kx0 + 0.04, ky1 - 0.04), (kx1 - 0.04, ky1 - 0.04)):
        box(g, (sx, sy, 0.2 + FLOOR), (0.08, 0.08, 0.4), "Bjaelke")
    # Bord og bænk under vinduet i højre langvæg.
    tx, ty = 1.32, 0.7
    box(g, (tx, ty, 0.76), (0.7, 1.2, 0.05), "Braedder", rot=0.04)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(g, (tx + sx * 0.28, ty + sy * 0.52, 0.38 + FLOOR / 2), (0.06, 0.06, 0.74), "Bjaelke")
    bx = LX / 2 - LOG_R - 0.18
    box(g, (bx, ty, 0.44), (0.28, 1.1, 0.05), "Braedder")
    for sy in (-1, 1):
        box(g, (bx, ty + sy * 0.45, 0.22 + FLOOR / 2), (0.24, 0.05, 0.42), "Braedder")
    # Væltet skammel ved døren til bordet (uden for gangen).
    box(g, (1.25, -0.4, 0.2), (0.32, 0.32, 0.05), "Braedder", rot=0.5)
    # Kold jernovn i hjørnet bag til højre, med rør op gennem taget.
    ox, oy = 1.45, 1.95
    box(g, (ox, oy, 0.5), (0.55, 0.62, 0.6), "Mork")
    box(g, (ox, oy, 0.82), (0.6, 0.67, 0.04), "Mork")
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(g, (ox + sx * 0.22, oy + sy * 0.25, 0.11 + FLOOR / 2), (0.05, 0.05, 0.22), "Mork")
    box(g, (ox, oy - 0.32, 0.5), (0.3, 0.02, 0.28), "Mork", rot=-0.6, pivot=(ox - 0.15, oy - 0.32, 0.5))  # ovnlågen på klem
    pz = roof_z(ox, oy) + 0.55
    g.cylinder((ox, oy + 0.08, 0.84), (ox, oy + 0.08, pz), 0.07, 0.07, 8, "Mork", caps=True, smooth=True)
    box(g, (ox, oy + 0.08, pz + 0.04), (0.22, 0.22, 0.03), "Mork")
    # Sne, der er føget ind ad døren: en lav, blød tunge (glatte normaler), tyndest inde i hytten.
    rows = []
    nx, ny = 6, 6
    for j in range(ny + 1):
        t = j / ny
        y = -LY / 2 - 0.35 + 1.5 * t
        w = (dw / 2 - 0.05) * (1 - 0.55 * t)
        row = []
        for i in range(nx + 1):
            u = -1 + 2 * i / nx
            h = 0.13 * (1 - t) ** 1.4 * (1 - abs(u) ** 2) + noise.noise(Vector((u * 2, t * 3, seed))) * 0.015 * (1 - abs(u))
            row.append(Vector((dx + u * w, y, FLOOR - 0.01 + max(h, 0.0))))
        rows.append(row)
    g.grid(rows, "Sne", True)
    # Lanterne til højre for døren: arm fra væggen, ramme af jern og glødende glas.
    L = LANTERN
    wall = -LY / 2 - LOG_R
    box(g, ((L.x), (wall + L.y) / 2, L.z + 0.2), (0.03, abs(L.y - wall), 0.03), "Mork")
    box(g, (L.x, wall + 0.01, L.z + 0.1), (0.08, 0.02, 0.26), "Mork")
    box(g, (L.x, L.y, L.z + 0.17), (0.02, 0.02, 0.07), "Mork")
    box(g, (L.x, L.y, L.z + 0.115), (0.19, 0.19, 0.03), "Mork")
    box(g, (L.x, L.y, L.z - 0.115), (0.17, 0.17, 0.03), "Mork")
    box(g, (L.x, L.y, L.z), (0.14, 0.14, 0.2), "Lanterne")
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(g, (L.x + sx * 0.08, L.y + sy * 0.08, L.z), (0.02, 0.02, 0.22), "Mork")
    # Istapper fra tagudhænget langs begge sider.
    for side in (-1, 1):
        pts = []
        y = -ROOF_Y + 0.15
        while y < ROOF_Y - 0.1:
            x = side * (ROOF_X - 0.02)
            if rnd.random() < 0.75:
                pts.append(Vector((x, y, roof_z(x, y))))
            y += rnd.uniform(0.18, 0.42)
        icicles(g, pts, rnd, (0.12, 0.7), (0.025, 0.06))
    return g


# --- Graner og døde træer -----------------------------------------------------


def spruce(name, H, seed, lean=0.0):
    """Frossen gran: stamme som mesh, grene som kviste (kort med alfa), lidt hængende under sneen.

    Kortene vender oversiden opad, så snelaget i spillet lægger sig på dem.
    Vind (R): 0 ved stammen, 1 i grenspidserne. UV: kortene ligger i to
    kviste side om side i kvistatlasset (u 0-0,5 og 0,5-1, kvisten langs v).
    """
    g = Geo(name)
    rnd = random.Random(seed)
    lean_v = Vector((math.cos(seed) * lean, math.sin(seed) * lean, 0))

    def trunk_at(z):
        t = z / H
        return lean_v * t * t * H * 0.04 + Vector((0, 0, z))

    # Stammen med rodhals.
    r0 = 0.11 + H * 0.016
    g.cylinder((0, 0, -0.3), (0, 0, H * 0.98), r0, 0.012, 8, "Granbark", caps=False, segs=9, bend=lambda t: tuple(lean_v * t * t * H * 0.04), uv_tile=TILE["Granbark"], rough=0.06, seed=seed)
    for k in range(4):
        a = k * math.pi / 2 + rnd.uniform(-0.3, 0.3)
        d = Vector((math.cos(a), math.sin(a), 0))
        g.cylinder(d * r0 * 0.4 + Vector((0, 0, 0.45)), d * (r0 + 0.32) + Vector((0, 0, -0.15)), r0 * 0.55, 0.04, 5, "Granbark", caps=False, segs=1, uv_tile=TILE["Granbark"])

    # Grenene: kranse fra 1,3 m til toppen, flere og kortere opad.
    z = 1.3
    level = 0
    while z < H - 0.55:
        t = (z - 1.3) / (H - 1.3)
        L = 0.35 + 2.5 * (1 - t) ** 1.1 * rnd.uniform(0.85, 1.1)
        count = 8 if t < 0.6 else 7 if t < 0.85 else 5
        az0 = rnd.uniform(0, 2 * math.pi)
        for k in range(count):
            az = az0 + 2 * math.pi * k / count + rnd.uniform(-0.25, 0.25)
            branch_card(g, trunk_at(z), az, L * rnd.uniform(0.85, 1.1), t, rnd)
        # Korte kviste tæt på stammen fylder kronen ud indefra.
        if t < 0.9:
            for k in range(3):
                az = az0 + math.pi / count + 2 * math.pi * k / 3 + rnd.uniform(-0.3, 0.3)
                branch_card(g, trunk_at(z + 0.1), az, L * 0.5, min(1.0, t + 0.3), rnd)
        z += 0.22 + 0.1 * (1 - t) * rnd.uniform(0.8, 1.2)
        level += 1
    # Toppen: korte kviste, der peger opad, omkring den tynde stammespids.
    for k in range(4):
        zt = H - 0.45 + k * 0.12
        az = rnd.uniform(0, 2 * math.pi)
        for m in range(3):
            branch_card(g, trunk_at(zt), az + m * 2.1, 0.45 - k * 0.08, 1.0, rnd, up=0.9)
    return g


def branch_card(g, root, az, L, t, rnd, up=None):
    """Ét kort langs en gren: 4 led, der hænger mere ud mod spidsen (tungt af sne)."""
    d = Vector((math.cos(az), math.sin(az), 0))
    side = Vector((-d.y, d.x, 0))
    width = 0.3 + 0.42 * L
    droop = 0.35 + 0.45 * (1 - t)  # de nederste grene hænger mest
    up = 0.25 - 0.2 * (1 - t) if up is None else up
    roll = rnd.uniform(-0.25, 0.25)  # kortet er drejet lidt om grenen
    segs = 5
    u0 = 0.5 if rnd.random() < 0.5 else 0.0
    rows, uvs, winds = [], [], []
    p = Vector(root) + d * 0.04
    heading = Vector((d.x, d.y, up)).normalized()
    for s in range(segs + 1):
        f = s / segs
        # Kortet smalner lidt ind ved stammen.
        wv = width * (0.55 + 0.45 * math.sin(min(1.0, f * 1.6) * math.pi / 2))
        lat = (side * math.cos(roll) + Vector((0, 0, math.sin(roll)))) * wv / 2
        rows.append([p + lat, p - lat])
        uvs.append([(u0, f), (u0 + 0.5, f)])
        winds.append([f, f])
        heading = (heading + Vector((0, 0, -droop / segs * 1.6))).normalized()
        p = p + heading * (L / segs)
    # Rækkefølgen giver en normal, der vender opad.
    g.grid(rows, "Kvist", True, uvs, winds)


def dead_tree(name, H, seed):
    """Dødt, frossent løvtræ: stamme og forgrenede, knudrede grene uden blade."""
    g = Geo(name)
    rnd = random.Random(seed)

    def branch(p0, direction, length, r, depth):
        direction = direction.normalized()
        segs = 3 if depth < 2 else 2
        pts = [Vector(p0)]
        d = direction.copy()
        for s in range(segs):
            d = (d + Vector((rnd.uniform(-0.3, 0.3), rnd.uniform(-0.3, 0.3), rnd.uniform(-0.1, 0.25)))).normalized()
            pts.append(pts[-1] + d * length / segs)
        radii = [r * (1 - 0.75 * i / segs) for i in range(segs + 1)]
        wind = [min(1.0, depth * 0.3 + 0.3 * i / segs) for i in range(segs + 1)]
        for i in range(segs):
            g.cylinder(pts[i], pts[i + 1], radii[i], radii[i + 1], 7 if depth == 0 else 5 if depth == 1 else 4, "Doedbark", caps=False, uv_tile=TILE["Doedbark"], wind=(wind[i] if depth else 0.0, wind[i + 1] if depth else 0.0))
        if depth >= 4 or r < 0.012:
            return
        kids = 3 if depth == 0 else 2 + (rnd.random() < 0.6)
        for k in range(kids):
            # Grenene udgår fra øverste del af denne gren.
            at = pts[segs - (1 if k == 0 or segs < 3 else rnd.randint(1, 2))]
            a = rnd.uniform(0, 2 * math.pi)
            spread = Vector((math.cos(a), math.sin(a), 0)) * rnd.uniform(0.6, 1.1)
            nd = direction * 0.7 + spread
            branch(at, nd, length * rnd.uniform(0.5, 0.72), r * rnd.uniform(0.45, 0.6), depth + 1)

    branch(Vector((0, 0, -0.3)), Vector((rnd.uniform(-0.1, 0.1), rnd.uniform(-0.1, 0.1), 1)), H * 0.55, 0.12 + H * 0.012, 0)
    # Rødder ved foden.
    for k in range(4):
        a = k * math.pi / 2 + rnd.uniform(-0.3, 0.3)
        dd = Vector((math.cos(a), math.sin(a), 0))
        g.cylinder(Vector((0, 0, 0.35)) + dd * 0.05, dd * 0.55 + Vector((0, 0, -0.12)), 0.11, 0.03, 5, "Doedbark", caps=False, uv_tile=TILE["Doedbark"])
    return g


# --- Bagte kort: kvistatlas og runer/sprækker ---------------------------------
#
# Begge kort bages fra højpolygon-geometri, der ligger fladt i xy (2 x 2 m), og
# som et ortografisk kamera ser oppefra: farve (med alfa fra dækningen),
# normal i kortets tangentrum (verdens x = u, y = v, z = ud af kortet) og
# ambient occlusion, alt med Cycles. 1024 px over 2 m = 512 px/m.

ATLAS_SIZE = 2.0
ATLAS_RES = 1024


class Hi:
    """Højpolygon-geometri med farve pr. punkt (lineær RGB) til atlasset."""

    def __init__(self):
        self.v, self.f, self.c = [], [], []

    def poly(self, pts, color):
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.c.extend([color] * len(pts))

    def prism(self, a, b, r0, r1, color, color_tip=None, up=Vector((0, 0, 1))):
        """Trekantet prisme fra a til b (nåle, kviste); kanten vender opad, så normalen buer."""
        a, b = Vector(a), Vector(b)
        d = (b - a).normalized()
        s = d.cross(up)
        if s.length < 1e-6:
            s = d.cross(Vector((1, 0, 0)))
        s.normalize()
        u = s.cross(d).normalized()
        ring = lambda p, r: [p + u * r, p + (-u * 0.5 + s * 0.87) * r, p + (-u * 0.5 - s * 0.87) * r]
        ra, rb = ring(a, r0), ring(b, r1)
        ct = color_tip or color
        for i in range(3):
            j = (i + 1) % 3
            base = len(self.v)
            self.v.extend([ra[i], ra[j], rb[j], rb[i]])
            self.f.append((base, base + 1, base + 2, base + 3))
            self.c.extend([color, color, ct, ct])

    def groove(self, pts, width, depth, rim_color, deep_color, z=0.0):
        """V-formet rille langs en polylinje (huggede runer, sprækker), set oppefra; samlingerne er geringet."""
        pts = [Vector((p[0], p[1], z)) for p in pts]
        n = len(pts)
        if n < 2:
            return
        # Forlæng enderne lidt, så rillen ikke ender stumt.
        d0 = (pts[1] - pts[0]).normalized()
        d1 = (pts[-1] - pts[-2]).normalized()
        pts[0] = pts[0] - d0 * width * 0.25
        pts[-1] = pts[-1] + d1 * width * 0.25
        offs = []
        for i in range(n):
            a = (pts[i] - pts[i - 1]).normalized() if i > 0 else None
            b = (pts[i + 1] - pts[i]).normalized() if i < n - 1 else None
            t = (a + b).normalized() if a and b and (a + b).length > 1e-4 else (a or b)
            nrm = Vector((-t.y, t.x, 0))
            k = 1.0
            if a and b:
                k = 1.0 / max(0.4, nrm.dot(Vector((-a.y, a.x, 0))))
            offs.append(nrm * width / 2 * k)
        bottom = [p - Vector((0, 0, depth)) for p in pts]
        for side in (1, -1):
            rim = [p + o * side for p, o in zip(pts, offs)]
            for i in range(n - 1):
                quad = [rim[i], rim[i + 1], bottom[i + 1], bottom[i]]
                if side < 0:
                    quad = list(reversed(quad))
                base = len(self.v)
                self.v.extend(quad)
                self.f.append((base, base + 1, base + 2, base + 3))
                self.c.extend([rim_color, rim_color, deep_color, deep_color])

    def ribbon(self, pts, width, z, colors):
        """Flad, sammenhængende stribe (isen i sprækkerne); colors pr. punkt."""
        pts = [Vector((p[0], p[1], z)) for p in pts]
        n = len(pts)
        for i in range(n - 1):
            d = (pts[i + 1] - pts[i]).normalized()
            o0 = Vector((-d.y, d.x, 0)) * width / 2
            if i > 0:
                dp = (pts[i] - pts[i - 1]).normalized()
                o0 = Vector((-(d + dp).y, (d + dp).x, 0)).normalized() * width / 2
            dn = (pts[i + 2] - pts[i + 1]).normalized() if i + 2 < n else d
            o1 = Vector((-(d + dn).y, (d + dn).x, 0)).normalized() * width / 2
            base = len(self.v)
            self.v.extend([pts[i] - o0, pts[i + 1] - o1, pts[i + 1] + o1, pts[i] + o0])
            self.f.append((base, base + 1, base + 2, base + 3))
            self.c.extend([colors[i], colors[i + 1], colors[i + 1], colors[i]])

    def build(self, name, col):
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        attr = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
        attr.data.foreach_set("color", [x for c in self.c for x in (*c, 1.0)])
        for p in me.polygons:
            p.use_smooth = True
        ob = bpy.data.objects.new(name, me)
        col.objects.link(ob)
        return ob


def twig(h, x0, seed):
    """Grankvist i feltet x0..x0+1, fra y = 0 (stammen) til y = 2 (spidsen)."""
    rnd = random.Random(seed)
    stem_col = (0.045, 0.03, 0.022)
    needle = lambda: (0.02 + rnd.uniform(-0.006, 0.006), 0.05 + rnd.uniform(-0.01, 0.012), 0.032 + rnd.uniform(-0.008, 0.008))
    rime = (0.42, 0.48, 0.52)
    cx = x0 + 0.5

    def needles(a, b, dens, length):
        a, b = Vector(a), Vector(b)
        d = (b - a)
        L = d.length
        d.normalize()
        side = Vector((-d.y, d.x, 0))
        k = 0
        steps = max(2, int(L / dens))
        for i in range(steps):
            p = a.lerp(b, (i + rnd.random() * 0.5) / steps)
            for sgn in (1, -1):
                ang = rnd.uniform(0.35, 1.1)
                dirn = (d * math.cos(ang) + side * sgn * math.sin(ang)).normalized()
                dirn.z = rnd.uniform(0.1, 0.6)
                dirn.normalize()
                nl = length * rnd.uniform(0.75, 1.15)
                col = needle()
                tip = rime if rnd.random() < 0.08 else col
                h.prism(p, p + dirn * nl, 0.0042, 0.0012, col, tip)
            # Et par nåle, der står op og frem.
            if k % 2 == 0:
                dirn = (d * 0.6 + Vector((0, 0, 0.8)) + side * rnd.uniform(-0.4, 0.4)).normalized()
                h.prism(p, p + dirn * length * 0.8, 0.004, 0.0012, needle(), rime if rnd.random() < 0.12 else None)
            k += 1

    def stem(pts, r0, r1):
        n = len(pts) - 1
        for i in range(n):
            h.prism(Vector((*pts[i], 0.01)), Vector((*pts[i + 1], 0.01)), r0 + (r1 - r0) * i / n, r0 + (r1 - r0) * (i + 1) / n, stem_col)

    # Hovedgrenen: let bugtet fra stammen til spidsen.
    main = [(cx + 0.03 * math.sin(i * 0.9 + seed), 0.02 + i * 0.195) for i in range(11)]
    stem(main, 0.016, 0.004)
    for a, b in zip(main, main[1:]):
        needles((*a, 0.01), (*b, 0.01), 0.008, 0.07)
    # Sidekviste skiftevis til hver side, kortere mod spidsen; små kviste på dem.
    y = 0.12
    sgn = 1
    while y < 1.88:
        t = y / 2
        L = (0.4 * (1 - t) ** 0.8 + 0.08) * rnd.uniform(0.85, 1.05)
        ang = rnd.uniform(0.75, 0.95)
        base = Vector((main[0][0] + 0.03 * math.sin(y / 0.195 * 0.9 + seed), y, 0.01))
        d = Vector((sgn * math.sin(ang), math.cos(ang), 0))
        pts = [base]
        for s in range(4):
            d = (d + Vector((0, 0.08, 0))).normalized()
            pts.append(pts[-1] + d * L / 4)
        # Hold kvisten inden for feltet.
        for p in pts:
            p.x = min(max(p.x, x0 + 0.04), x0 + 0.96)
        stem([(p.x, p.y) for p in pts], 0.008, 0.003)
        for a, b in zip(pts, pts[1:]):
            needles(a, b, 0.008, 0.06)
        for k in (1, 2, 3):
            if L < 0.15:
                break
            sb = pts[k]
            dd = Vector((d.x * 0.4 - sgn * 0.3 * (k - 1.5), 0.9, 0)).normalized()
            e = sb + dd * L * 0.35
            e.x = min(max(e.x, x0 + 0.04), x0 + 0.96)
            stem([(sb.x, sb.y), (e.x, e.y)], 0.004, 0.002)
            needles(sb, e, 0.009, 0.05)
        y += rnd.uniform(0.065, 0.09)
        sgn = -sgn


def runes_and_cracks(h, seed):
    """Runebånd (y 1-2) og to sprækker med is (y 0-0,5 og 0,5-1), alle gentagelige langs x."""
    rnd = random.Random(seed)
    rim = (0.07, 0.075, 0.085)
    rime = (0.62, 0.68, 0.75)
    # Rammelinjer langs båndet.
    for y in (1.1, 1.9):
        h.groove([(x * 0.25, y + 0.004 * math.sin(x * 1.7)) for x in range(9)], 0.034, 0.02, rim, rime)
    # Runer: en stav og skrå grene (egne tegn, ikke en bestemt skrift).
    x = 0.12
    while x < 1.8:
        hgt = 0.56
        y0 = 1.22
        top = y0 + hgt
        strokes = [[(x, y0), (x, top)]]
        kind = rnd.randint(0, 5)
        w = 0.17
        if kind == 0:
            strokes.append([(x, top - 0.05), (x + w, top - 0.2)])
            strokes.append([(x, top - 0.2), (x + w, top - 0.35)])
        elif kind == 1:
            strokes.append([(x, top), (x + w, top - 0.22), (x, top - 0.44)])
        elif kind == 2:
            strokes.append([(x + w, y0), (x + w, top)])
            strokes.append([(x, top - 0.08), (x + w, y0 + 0.08)])
        elif kind == 3:
            strokes.append([(x - w * 0.5, top - 0.12), (x, top - 0.28), (x + w * 0.5, top - 0.12)])
        elif kind == 4:
            strokes.append([(x, top - 0.1), (x + w, top - 0.24)])
            strokes.append([(x + w, top - 0.24), (x, top - 0.38)])
            strokes.append([(x, top - 0.38), (x + w, y0 + 0.02)])
        else:
            strokes.append([(x - w * 0.5, top - 0.3), (x + w * 0.5, top - 0.18)])
            strokes.append([(x - w * 0.5, top - 0.18), (x + w * 0.5, top - 0.3)])
        for st in strokes:
            jit = [(px + rnd.uniform(-0.006, 0.006), py + rnd.uniform(-0.006, 0.006)) for px, py in st]
            h.groove(jit, rnd.uniform(0.036, 0.046), 0.026, rim, rime)
        x += 0.36 if kind not in (2,) else 0.44
    # Sprækker: en takket hovedlinje gennem feltet (samme højde i begge ender) med is og små forgreninger.
    ice = (0.2, 0.36, 0.46)
    ice_hi = (0.5, 0.66, 0.76)
    for band, yc in ((0, 0.25), (1, 0.75)):
        pts = []
        n = 26
        yv = yc
        for i in range(n + 1):
            xx = ATLAS_SIZE * i / n
            if 0 < i < n:
                yv += rnd.uniform(-0.035, 0.035)
                yv = yc + max(-0.12, min(0.12, yv - yc))
            else:
                yv = yc
            # Mod enderne går sprækken tilbage til midten, så kortet kan gentages langs x.
            pts.append((xx, yc + (yv - yc) * min(1.0, 4 * min(i, n - i) / n)))
        width = 0.05 if band == 0 else 0.035
        h.groove(pts, width * 1.6, 0.03, rim, (0.05, 0.06, 0.07))
        # Isen ligger i rillen som et blankt bånd, lysere i pletter.
        cols = [tuple(ice[c] + (ice_hi[c] - ice[c]) * max(0.0, noise.noise(Vector((p[0] * 6, p[1] * 6, band)))) for c in range(3)) for p in pts]
        h.ribbon(pts, width * 0.9, -0.008, cols)
        for _ in range(5):
            i = rnd.randint(2, n - 3)
            a = pts[i]
            br = [a]
            ang = rnd.uniform(-1.2, 1.2) + (math.pi / 2 if rnd.random() < 0.5 else -math.pi / 2)
            for _k in range(3):
                ang += rnd.uniform(-0.4, 0.4)
                nxt = (br[-1][0] + math.cos(ang) * 0.06, min(yc + 0.22, max(yc - 0.22, br[-1][1] + math.sin(ang) * 0.06)))
                br.append(nxt)
            h.groove(br, 0.024, 0.015, rim, ice)


def render_pass(scene, mode, path):
    """Én gengivelse af atlasset: 'color' (sRGB, alfa), 'normal' eller 'ao' (rå værdier)."""
    mat = bpy.data.materials["AtlasMat"]
    nt = mat.node_tree
    emit = nt.nodes["Emit"]
    for link in list(emit.inputs["Color"].links):
        nt.links.remove(link)
    src = {"color": nt.nodes["Farve"].outputs["Color"], "normal": nt.nodes["Normal"].outputs["Vector"], "ao": nt.nodes["AO"].outputs["AO"]}[mode]
    nt.links.new(src, emit.inputs["Color"])
    scene.view_settings.view_transform = "Standard" if mode == "color" else "Raw"
    scene.view_settings.look = "None"
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=scene.name)


def image_array(path):
    import numpy as np

    img = bpy.data.images.load(path)
    a = np.empty(img.size[0] * img.size[1] * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    w, hgt = img.size
    bpy.data.images.remove(img)
    return a.reshape(hgt, w, 4)


def save_array(arr, path, alpha=True):
    import numpy as np

    hgt, w, _ = arr.shape
    img = bpy.data.images.new(os.path.basename(path), w, hgt, alpha=alpha)
    img.pixels.foreach_set(np.ascontiguousarray(arr, dtype=np.float32).ravel())
    img.filepath_raw = path
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)


def dilate(rgb, mask, steps=12):
    """Fyld farven ud i de gennemsigtige felter, så kanterne ikke bliver mørke i mipmaps."""
    import numpy as np

    rgb = rgb.copy()
    m = mask.astype(np.float32)
    for _ in range(steps):
        acc = np.zeros_like(rgb)
        cnt = np.zeros(m.shape, np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            acc += np.roll(np.roll(rgb * m[..., None], dy, 0), dx, 1)
            cnt += np.roll(np.roll(m, dy, 0), dx, 1)
        grow = (m == 0) & (cnt > 0)
        rgb[grow] = acc[grow] / cnt[grow][:, None]
        m = np.maximum(m, grow.astype(np.float32))
    return rgb


def bake_atlas(prefix, fill):
    """Byg højpolygon-geometrien i en egen scene og bag farve, normal og AO til PNG."""
    import numpy as np

    scene = bpy.data.scenes.new(f"Atlas_{prefix}")
    col = scene.collection
    h = Hi()
    fill(h)
    ob = h.build(f"hi_{prefix}", col)
    mat = bpy.data.materials.get("AtlasMat")
    if not mat:
        mat = bpy.data.materials.new("AtlasMat")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new("ShaderNodeOutputMaterial")
        emit = nt.nodes.new("ShaderNodeEmission")
        emit.name = "Emit"
        nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
        farve = nt.nodes.new("ShaderNodeVertexColor")
        farve.name = "Farve"
        farve.layer_name = "Col"
        geo = nt.nodes.new("ShaderNodeNewGeometry")
        nrm = nt.nodes.new("ShaderNodeVectorMath")
        nrm.name = "Normal"
        nrm.operation = "MULTIPLY_ADD"
        nrm.inputs[1].default_value = (0.5, 0.5, 0.5)
        nrm.inputs[2].default_value = (0.5, 0.5, 0.5)
        nt.links.new(geo.outputs["Normal"], nrm.inputs[0])
        ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
        ao.name = "AO"
        ao.inputs["Distance"].default_value = 0.04
        ao.samples = 16
    ob.data.materials.append(mat)
    cam_data = bpy.data.cameras.new(f"cam_{prefix}")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ATLAS_SIZE
    cam = bpy.data.objects.new(f"cam_{prefix}", cam_data)
    cam.location = (ATLAS_SIZE / 2, ATLAS_SIZE / 2, 5)
    col.objects.link(cam)
    scene.camera = cam
    world = bpy.data.worlds.new(f"w_{prefix}")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
    scene.world = world
    r = scene.render
    r.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 0
    r.film_transparent = True
    r.filter_size = 1.0
    r.resolution_x = r.resolution_y = ATLAS_RES
    r.resolution_percentage = 100
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGBA"
    r.image_settings.color_depth = "8"
    tmp = os.path.join(TEX_DIR, "_tmp")
    os.makedirs(tmp, exist_ok=True)
    paths = {m: os.path.join(tmp, f"{prefix}_{m}.png") for m in ("color", "normal", "ao")}
    for mode, path in paths.items():
        render_pass(scene, mode, path)
    color, normal, ao = (image_array(paths[m]) for m in ("color", "normal", "ao"))
    alpha = color[..., 3]
    mask = alpha > 0.5
    # AO mørkner farven (dybt mellem nålene, i bunden af rillerne).
    rgb = color[..., :3] * (0.45 + 0.55 * ao[..., :1])
    rgb = dilate(rgb, mask)
    save_array(np.dstack([rgb, alpha]), os.path.join(TEX_DIR, f"{prefix}_color.png"))
    # Normalen: hvor intet dækker, peger den lige ud (0,5; 0,5; 1).
    flat = np.array([0.5, 0.5, 1.0], np.float32)
    nrm = np.where(alpha[..., None] > 0.02, normal[..., :3] / np.maximum(alpha[..., None], 1e-3), flat)
    nrm = dilate(nrm, mask, 4)
    save_array(np.dstack([nrm, np.ones_like(alpha)]), os.path.join(TEX_DIR, f"{prefix}_normal.png"), alpha=False)
    for path in paths.values():
        os.remove(path)
    if not os.listdir(tmp):
        os.rmdir(tmp)
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.scenes.remove(scene)
    log(f"bagt: {prefix}_color.png og {prefix}_normal.png ({len(h.f)} flader i højpolygon)")


def bake_atlases():
    bake_atlas("frost_twig", lambda h: (twig(h, 0.0, 3), twig(h, 1.0, 8)))
    bake_atlas("frost_runes", lambda h: runes_and_cracks(h, 5))


# --- Klippesten (højpolygon bagt til lavpolygon) ------------------------------

# Hver sten er en eller flere lumper. Nøgler: c midte (m; foden i z = 0), r radier, rot
# (drejning om z, hældning), planes antal brudflader og omin deres mindste afstand (0..1 af
# radius; lavt = kantet), ell ellipsoidens størrelse (stort = planerne bestemmer formen),
# k blødheden af kanterne, amp grov støj, crack Voronoi-sprækker, chips afskallede flager
# (trin langs cellegrænser), strata vandrette lag. Stenen fortsætter BOULDER_SINK under jorden.
BOULDER_SINK = 0.3


def L(c, r, rot, planes, omin, ell=1.1, k=0.05, amp=0.05, crack=1.0, chips=1.0, strata=0.0):
    return dict(c=c, r=r, rot=rot, planes=planes, omin=omin, ell=ell, k=k, amp=amp, crack=crack, chips=chips, strata=strata)


BOULDERS = {
    # Rundslebet granitblok: bløde, store former, lidt afskalning.
    "boulder_1": [L((0, 0, 0.32), (0.95, 0.8, 0.72), (0.3, 0.06), 7, 0.72, ell=1.05, k=0.14, amp=0.06, crack=0.6, chips=0.4)],
    # Kantet, opsprækket blok med skarpe brudflader.
    "boulder_2": [L((0, 0, 0.4), (1.0, 0.86, 0.95), (1.1, 0.1), 12, 0.5, ell=1.35, k=0.018, amp=0.035, crack=1.6, chips=1.6)],
    # Flad hyldesten med lag.
    "boulder_3": [L((0, 0, 0.3), (1.02, 0.84, 0.7), (0.5, 0.04), 8, 0.55, ell=1.25, k=0.03, amp=0.04, crack=1.0, chips=0.8, strata=1.0)],
    # Høj, skæv sten.
    "boulder_4": [L((0, 0, 0.42), (0.78, 0.7, 0.95), (2.0, 0.22), 9, 0.55, ell=1.25, k=0.03, amp=0.05, crack=1.2, chips=1.2, strata=0.3)],
    # Gruppe af tre sammenvoksede sten.
    "boulder_5": [
        L((-0.3, 0.12, 0.3), (0.68, 0.6, 0.8), (0.4, 0.1), 9, 0.55, ell=1.25, k=0.035, amp=0.045, crack=1.2, chips=1.2),
        L((0.5, -0.1, 0.12), (0.52, 0.46, 0.5), (1.4, -0.15), 8, 0.58, ell=1.2, k=0.05, amp=0.04),
        L((0.05, -0.58, 0.02), (0.38, 0.34, 0.32), (2.6, 0.2), 7, 0.6, ell=1.15, k=0.06, amp=0.035),
    ],
}
BOULDER_TRIS = 3000  # mål for hver lavpolygon-sten
BOULDER_TEX = "frost_boulder"


def lump_mesh(spec, seed):
    """Én sten som tæt kugle (ikosaeder, 5 x 4^6 trekanter), formet af brudflader og støj.

    Radius i retning d: blødt minimum af en ellipsoide og et sæt planer (brudflader), så
    kanterne er slidte, ikke facetter. Derefter støj (fbm), Voronoi-sprækker (cellegrænser)
    og evt. vandrette lag. Alt under -BOULDER_SINK skæres fladt (begravet i sneen).
    """
    import bmesh

    center, radii, (rz, tilt) = spec["c"], spec["r"], spec["rot"]
    k, amp, crack, chips, strata = spec["k"], spec["amp"], spec["crack"], spec["chips"], spec["strata"]
    rnd = random.Random(seed)
    planes = []
    for _ in range(spec["planes"]):
        while True:
            n = Vector((rnd.gauss(0, 1), rnd.gauss(0, 1), rnd.gauss(0, 1))).normalized()
            if n.z > -0.4:
                break
        planes.append((n, rnd.uniform(spec["omin"], 0.95)))
    rot = Matrix.Rotation(rz, 3, "Z") @ Matrix.Rotation(tilt, 3, "X")
    c = Vector(center)
    off = Vector((seed * 7.3, seed * 3.1, seed * 1.7))
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=6, radius=1.0)
    layer_off = [rnd.uniform(-1, 1) for _ in range(64)]
    for v in bm.verts:
        d = v.co.normalized()
        rs = [spec["ell"]]
        for n, o in planes:
            dn = d.dot(n)
            if dn > 1e-3:
                rs.append(o / dn)
        m = min(rs)
        r = m - k * math.log(sum(math.exp(-(x - m) / k) for x in rs if x - m < 40 * k))
        local = Vector((d.x * r * radii[0], d.y * r * radii[1], d.z * r * radii[2]))
        p = c + rot @ local
        out = (rot @ local).normalized()
        # Grove buler (silhuetten) og finere korn.
        disp = amp * noise.fractal(p * 1.1 + off, 0.8, 2.0, 3) + 0.012 * noise.fractal(p * 6.0 + off, 0.7, 2.2, 3)
        # Afskallede flager: hver Voronoi-celle ligger lidt højere eller lavere (skarpe små trin).
        disp += chips * 0.022 * (noise.cell(p * 2.6 + off) - 0.5)
        # Voronoi-brud: tynde, dybe sprækker langs de store cellers grænser.
        dist, _pts = noise.voronoi(p * 1.2 + off, distance_metric="DISTANCE", exponent=2.0)
        edge = dist[1] - dist[0]
        disp -= crack * 0.055 * max(0.0, 1.0 - edge / 0.07) ** 2
        if strata:
            f = p.z * 7.0 + 0.4 * noise.noise(p * 1.5 + off)
            layer = layer_off[int(math.floor(f)) % 64]
            s_ = f - math.floor(f)
            disp += strata * (0.04 * layer + 0.03 * (min(1.0, s_ / 0.15) - 1.0))
        p = p + out * disp
        p.z = max(p.z, -BOULDER_SINK)
        v.co = p
    return bm


def boulder_material():
    """Højpolygon-materiale til bagningen: den kolde granit, kasseprojiceret i meter, med pletter."""
    mat = bpy.data.materials.new("KlippeHoej")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    coord = nt.nodes.new("ShaderNodeTexCoord")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (0.5, 0.5, 0.5)
    nt.links.new(coord.outputs["Object"], mapping.inputs["Vector"])
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(cold_stone_texture(os.path.join(TEX_DIR, "rock_08_diff_1k.jpg")), check_existing=True)
    tex.projection = "BOX"
    tex.projection_blend = 0.3
    nt.links.new(mapping.outputs["Vector"], tex.inputs["Vector"])
    # Store, bløde pletter (lysere og mørkere granit) oven på teksturen.
    spots = nt.nodes.new("ShaderNodeTexNoise")
    spots.inputs["Scale"].default_value = 1.6
    nt.links.new(coord.outputs["Object"], spots.inputs["Vector"])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position, ramp.color_ramp.elements[0].color = 0.35, (0.72, 0.74, 0.78, 1)
    ramp.color_ramp.elements[1].position, ramp.color_ramp.elements[1].color = 0.7, (1.08, 1.08, 1.1, 1)
    nt.links.new(spots.outputs["Fac"], ramp.inputs["Fac"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    nt.links.new(tex.outputs["Color"], mix.inputs["A"])
    nt.links.new(ramp.outputs["Color"], mix.inputs["B"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    return mat


def boulder_low(name, high, col):
    """Lavpolygon-udgave: voxel-remesh (forener lumperne) og decimering til BOULDER_TRIS."""
    low = bpy.data.objects.new(name, high.data.copy())
    col.objects.link(low)
    rm = low.modifiers.new("remesh", "REMESH")
    rm.mode = "VOXEL"
    rm.voxel_size = 0.03
    rm.use_smooth_shade = True
    bpy.context.view_layer.objects.active = low
    bpy.ops.object.select_all(action="DESELECT")
    low.select_set(True)
    bpy.ops.object.modifier_apply(modifier="remesh")
    tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    dec = low.modifiers.new("decimate", "DECIMATE")
    dec.ratio = BOULDER_TRIS / tris
    dec.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier="decimate")
    low.data.materials.clear()
    for p in low.data.polygons:
        p.use_smooth = True
    return low


def build_boulders(col):
    """Fem klippesten: højpolygon-skulptur bagt til lavpolygon med farve, normal og AO i ét atlas."""
    import bmesh

    hi_mat = boulder_material()
    highs, lows = {}, {}
    for i, (name, lumps) in enumerate(BOULDERS.items()):
        bm = bmesh.new()
        for j, spec in enumerate(lumps):
            part = lump_mesh(spec, 101 + i * 13 + j * 5)
            me_tmp = bpy.data.meshes.new("tmp")
            part.to_mesh(me_tmp)
            part.free()
            bm.from_mesh(me_tmp)
            bpy.data.meshes.remove(me_tmp)
        me = bpy.data.meshes.new(name + "_hoej")
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(hi_mat)
        high = bpy.data.objects.new(name + "_hoej", me)
        col.objects.link(high)
        highs[name] = high
        lows[name] = boulder_low(name, high, col)
    # UV: hver sten for sig, så pakkes alle fem i ét atlas.
    bpy.ops.object.select_all(action="DESELECT")
    for low in lows.values():
        low.select_set(True)
    bpy.context.view_layer.objects.active = next(iter(lows.values()))
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.004)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.pack_islands(margin=0.004, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")
    color_path = os.path.join(TEX_DIR, f"{BOULDER_TEX}_color.png")
    normal_path = os.path.join(TEX_DIR, f"{BOULDER_TEX}_normal.png")
    if BAKE or not os.path.exists(color_path):
        bake_boulders(highs, lows, color_path, normal_path)
    for high in highs.values():
        bpy.data.objects.remove(high, do_unlink=True)
    bpy.data.materials.remove(hi_mat)
    out = {}
    for name, low in lows.items():
        low.data.materials.append(material("Klippe"))
        me = low.data
        attr = me.color_attributes.new("Data", "BYTE_COLOR", "CORNER")
        attr.data.foreach_set("color", [0.0, 1.0, 1.0, 1.0] * len(me.loops))
        me.color_attributes.active_color = attr
        me.color_attributes.render_color_index = me.color_attributes.find("Data")
        out[name] = low
    return out


def bake_boulders(highs, lows, color_path, normal_path):
    """Cycles-bagning fra højpolygon til lavpolygon (valgt til aktiv): farve, normal og AO."""
    import numpy as np

    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    if sc.world is None:
        sc.world = bpy.data.worlds.new("Verden")
    sc.world.light_settings.distance = 0.35
    bake = sc.render.bake
    bake.use_selected_to_active = True
    bake.cage_extrusion = 0.06
    bake.max_ray_distance = 0.14
    bake.margin = 8
    size = 1024
    tmp = bpy.data.materials.new("KlippeBage")
    tmp.use_nodes = True
    node = tmp.node_tree.nodes.new("ShaderNodeTexImage")
    tmp.node_tree.nodes.active = node
    for low in lows.values():
        low.data.materials.clear()
        low.data.materials.append(tmp)
    results = {}
    everything = list(bpy.data.objects)
    hidden = {o.name: o.hide_render for o in everything}
    for kind, samples in (("DIFFUSE", 4), ("NORMAL", 4), ("AO", 96)):
        img = bpy.data.images.new(f"klippe_{kind}", size, size, alpha=False, float_buffer=kind != "DIFFUSE")
        if kind != "DIFFUSE":
            img.colorspace_settings.name = "Non-Color"
        node.image = img
        sc.cycles.samples = samples
        bake.use_clear = True
        for i, (name, low) in enumerate(lows.items()):
            high = highs[name]
            for o in everything:
                o.hide_render = o not in (low, high)
            bpy.ops.object.select_all(action="DESELECT")
            high.select_set(True)
            low.select_set(True)
            bpy.context.view_layer.objects.active = low
            kw = dict(type=kind, use_clear=i == 0, margin=8)
            if kind == "DIFFUSE":
                kw["pass_filter"] = {"COLOR"}
            if kind == "NORMAL":
                kw["normal_space"] = "TANGENT"
            bpy.ops.object.bake(**kw)
            log(f"klippe {kind} bagt: {name}")
        a = np.empty(size * size * 4, np.float32)
        img.pixels.foreach_get(a)
        results[kind] = a.reshape(size, size, 4)
        bpy.data.images.remove(img)
    for o in everything:
        o.hide_render = hidden[o.name]
    for low in lows.values():
        low.data.materials.clear()
    bpy.data.materials.remove(tmp)
    bake.use_selected_to_active = False
    # AO lægges ind i farven (fine sprækker); den grove AO ligger i Data-kanalens B.
    ao = results["AO"][:, :, :1]
    rgb = np.clip(results["DIFFUSE"][:, :, :3] * (0.45 + 0.55 * ao) * 1.12, 0.0, 1.0)
    save_array(np.concatenate([rgb, np.ones_like(ao)], axis=2), color_path, alpha=False)
    nrm = results["NORMAL"].copy()
    nrm[:, :, 3] = 1.0
    save_array(nrm, normal_path, alpha=False)
    log(f"klippeatlas gemt: {color_path}")


# --- Opbygning --------------------------------------------------------------

MODULES = [
    ("monolith_a", lambda: monolith("monolith_a", 8.0, 3, lean=(0.4, 0.2))),
    ("monolith_b", lambda: monolith("monolith_b", 10.5, 7, lean=(-0.5, 0.3))),
    ("monolith_c", lambda: monolith("monolith_c", 13.0, 12, lean=(0.3, -0.6))),
    ("monolith_broken", lambda: monolith("monolith_broken", 4.5, 21, broken=True, lean=(0.6, 0))),
    ("monolith_fallen", lambda: monolith_fallen("monolith_fallen", 31)),
    ("giant_step", lambda: giant_step("giant_step", 41)),
    ("cabin", lambda: cabin("cabin")),
    ("spruce_1", lambda: spruce("spruce_1", 9.0, 1)),
    ("spruce_2", lambda: spruce("spruce_2", 7.0, 2, lean=0.4)),
    ("spruce_3", lambda: spruce("spruce_3", 11.0, 3)),
    ("spruce_4", lambda: spruce("spruce_4", 8.0, 4, lean=0.6)),
    ("spruce_5", lambda: spruce("spruce_5", 10.0, 5)),
    ("dead_tree_1", lambda: dead_tree("dead_tree_1", 7.0, 61)),
    ("dead_tree_2", lambda: dead_tree("dead_tree_2", 5.5, 67)),
]
PHASE1 = {"monolith_b", "cabin", "spruce_1"}


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.images):
        for item in list(coll):
            if item.users == 0:
                coll.remove(item)


def finish_mesh(ob):
    """Glat skygge med skarpe kanter over 50 grader."""
    me = ob.data
    if hasattr(me, "set_sharp_from_angle"):
        me.set_sharp_from_angle(angle=math.radians(50))


def sky_visibility(ob, samples=24):
    """G i Data-kanalen: hvor meget af himlen et hjørne ser (sne ligger ikke under tag og udhæng)."""
    me = ob.data
    bvh = BVHTree.FromObject(ob, bpy.context.evaluated_depsgraph_get())
    rnd = random.Random(1)
    dirs = []
    for _ in range(samples):
        # Kegle om lodret (sne falder næsten lodret).
        a = rnd.uniform(0, 2 * math.pi)
        c = rnd.uniform(math.cos(math.radians(30)), 1.0)
        s = math.sqrt(1 - c * c)
        dirs.append(Vector((math.cos(a) * s, math.sin(a) * s, c)))
    attr = me.color_attributes["Data"]
    vis = {}
    for v in me.vertices:
        hits = 0
        origin = v.co + v.normal * 0.02
        for d in dirs:
            if bvh.ray_cast(origin, d, 30.0)[0] is not None:
                hits += 1
        vis[v.index] = 1.0 - hits / samples
    for loop in me.loops:
        c = list(attr.data[loop.index].color)
        c[1] = vis[loop.vertex_index]
        attr.data[loop.index].color = c


def bake_ao(objs):
    """B i Data-kanalen: ambient occlusion bagt med Cycles pr. hjørne (hvert modul for sig)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 64
    if sc.world is None:
        sc.world = bpy.data.worlds.new("Verden")
    sc.world.light_settings.distance = 1.2
    everything = list(bpy.data.objects)
    hidden = {o.name: o.hide_render for o in everything}
    for name, ob in objs.items():
        for o in everything:
            o.hide_render = o is not ob
        me = ob.data
        ao = me.color_attributes.new("AO", "BYTE_COLOR", "CORNER")
        me.color_attributes.active_color = ao
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
        data = me.color_attributes["Data"]
        n = len(me.loops)
        import numpy as np

        a = np.empty(n * 4, np.float32)
        d = np.empty(n * 4, np.float32)
        me.color_attributes["AO"].data.foreach_get("color", a)
        data.data.foreach_get("color", d)
        d[2::4] = a[0::4]
        data.data.foreach_set("color", d)
        me.color_attributes.remove(me.color_attributes["AO"])
        data = me.color_attributes["Data"]
        me.color_attributes.active_color = data
        me.color_attributes.render_color_index = me.color_attributes.find("Data")
        log(f"AO bagt: {name}")
    for o in everything:
        o.hide_render = hidden[o.name]


def build():
    col = bpy.data.collections.get("Saet") or bpy.data.collections.new("Saet")
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    objs = {}
    for name, fn in MODULES:
        if PHASE == 1 and name not in PHASE1:
            continue
        g = fn()
        ob = g.build(col)
        finish_mesh(ob)
        sky_visibility(ob)
        objs[name] = ob
        log(f"{name}: {g.tris()} trekanter, {len(ob.data.materials)} materialer")
    if PHASE >= 2:
        for name, ob in build_boulders(col).items():
            sky_visibility(ob)
            objs[name] = ob
            tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
            d = ob.dimensions
            log(f"{name}: {tris} trekanter, {d.x:.2f} x {d.y:.2f} m, {max(v.co.z for v in ob.data.vertices):.2f} m over jorden")
    return objs


ROW_X = {}


def lay_out_row(objs):
    """Moduler på række til forhåndsvisning (eksporten sætter dem tilbage i origo)."""
    x = 0.0
    for name, ob in objs.items():
        w = ob.dimensions.x + 1.5
        ROW_X[name] = x + w / 2
        ob.location = (x + w / 2, 0, 0)
        x += w + 1.0


def ground_preview():
    """Et snedække under modulerne til skærmbilleder (kommer ikke med i eksporten)."""
    if "Snedaekke" in bpy.data.objects:
        return
    bpy.ops.mesh.primitive_plane_add(size=200, location=(40, 0, 0))
    ground = bpy.context.active_object
    ground.name = "Snedaekke"
    ground.data.materials.append(material("Sne"))
    ground.hide_select = True


def view_preview(objs):
    """Sæt 3D-vinduet til materialevisning skråt forfra (front mod -y)."""
    xs = [ob.location.x for ob in objs.values()]
    cx = (min(xs) + max(xs)) / 2
    for area in bpy.context.screen.areas if bpy.context.screen else []:
        if area.type != "VIEW_3D":
            continue
        sp = area.spaces.active
        sp.shading.type = "MATERIAL" if PHASE >= 2 else "SOLID"
        if PHASE == 1:
            sp.shading.color_type = "MATERIAL"
            sp.shading.light = "STUDIO"
        sp.overlay.show_floor = False
        r3 = sp.region_3d
        r3.view_perspective = "PERSP"
        r3.view_location = Vector((cx, 0, 3.5))
        r3.view_rotation = Vector((0, 0, -1)).rotation_difference(Vector((0.25, 0.97, -0.35)).normalized()) if False else (Matrix.Rotation(math.radians(-18), 3, "Z") @ Matrix.Rotation(math.radians(76), 3, "X")).to_quaternion()
        r3.view_distance = max(22.0, (max(xs) - min(xs)) * 0.95)


def export_glb(objs):
    """Eksportér modulerne i origo til art/frost/frost_kit.glb (Data-kanalen som COLOR_0)."""
    out = os.path.join(ART, "frost_kit.glb")
    for ob in objs.values():
        ob.location = (0, 0, 0)
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objs.values():
        ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_lights=False,
        export_cameras=False,
        export_image_format="AUTO",
        export_vertex_color="ACTIVE",
        export_all_vertex_colors=False,
    )
    log(f"eksporteret: {out} ({os.path.getsize(out) / 1e6:.1f} MB)")
    lay_out_row(objs)


def render(prefix, objs):
    """Skærmbilleder med Cycles i koldt dagslys over sne (kører også uden grafikkort)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 48
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "None"
    world = sc.world or bpy.data.worlds.new("Verden")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.65, 0.8, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.8
    if "Sol" not in bpy.data.objects:
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy = 3.2
        sun.data.color = (1.0, 0.93, 0.85)
        sun.data.angle = math.radians(2)
        sun.rotation_euler = (math.radians(62), math.radians(8), math.radians(-40))
        sc.collection.objects.link(sun)
    cam = bpy.data.objects.get("Kamera")
    if not cam:
        cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
        sc.collection.objects.link(cam)
    sc.camera = cam
    cam.data.lens = 35
    sc.render.resolution_x, sc.render.resolution_y = 1400, 800

    def look(loc, target):
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()

    only = arg("--views")
    shots = []
    xs = [ob.location.x for ob in objs.values()]
    shots.append(("saet", Vector(((min(xs) + max(xs)) / 2, -48, 14)), Vector(((min(xs) + max(xs)) / 2, 0, 3))))
    for name, dist, zt in (("monolith_c", 14, 5.5), ("cabin", 9, 1.4), ("spruce_1", 13, 4.5), ("monolith_fallen", 12, 0.6), ("dead_tree_1", 10, 3)):
        if name in objs:
            x = ROW_X[name]
            shots.append((name, Vector((x - dist * 0.5, -dist, dist * 0.35 + 1)), Vector((x, 0, zt))))
    if "boulder_1" in objs:
        xs_b = [ROW_X[f"boulder_{i}"] for i in range(1, 6)]
        mid = (xs_b[0] + xs_b[-1]) / 2
        span = xs_b[-1] - xs_b[0]
        shots.append(("klippesten", Vector((mid, -span * 0.85 - 3, span * 0.22 + 1.5)), Vector((mid, 0, 0.4))))
        shots.append(("klippesten_naer", Vector((xs_b[1] - 1.6, -3.0, 1.7)), Vector((xs_b[1], 0, 0.5))))
    if "cabin" in objs:
        # Ind gennem døren (lanternen lyser kun i billedet; i spillet er det et punktlys i koden).
        x = ROW_X["cabin"]
        shots.append(("cabin_inde", Vector((x - 0.3, -5.2, 1.6)), Vector((x + 0.2, 1.5, 0.7))))
        lamp = bpy.data.objects.get("Lanternelys") or bpy.data.objects.new("Lanternelys", bpy.data.lights.new("Lanternelys", "POINT"))
        if lamp.name not in sc.collection.objects:
            sc.collection.objects.link(lamp)
        lamp.data.energy, lamp.data.color, lamp.data.shadow_soft_size = 60, (1.0, 0.6, 0.3), 0.05
        lamp.location = Vector((x + LANTERN.x, LANTERN.y - 0.12, LANTERN.z))
    for name, loc, target in shots:
        if only and name not in only.split(","):
            continue
        look(loc, target)
        sc.view_settings.exposure = 1.6 if name == "cabin_inde" else 0.0
        sc.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
        log(f"gengivet: {sc.render.filepath}")


def main():
    if BAKE:
        bake_atlases()
    if "--atlas-only" in ARGV:
        return
    clear_scene()
    objs = build()
    lay_out_row(objs)
    if PHASE >= 2 and "--no-ao" not in ARGV:
        bake_ao(objs)
    if "--export" in ARGV:
        export_glb(objs)
    ground_preview()
    if RENDER:
        render(RENDER, objs)
    if bpy.context.screen:
        view_preview(objs)
    if SAVE:
        out = os.path.join(ART, "frost.blend")
        bpy.ops.wm.save_as_mainfile(filepath=out, relative_remap=True)
        log(f"gemt: {out}")


main()

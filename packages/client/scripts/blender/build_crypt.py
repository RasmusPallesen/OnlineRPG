"""Bygger krypten i Blender ud fra layoutet i spillet.

Layoutet (mure, søjler, sarkofager, gulvhøjder) står i
packages/shared/src/world/crypt.ts og er det, kollisionen bruger. Skriv det
som JSON først, og kør så scriptet fra repoets rod:

    pnpm --filter @onlinerpg/client crypt-layout
    blender -b -P packages/client/scripts/blender/build_crypt.py

Krypten under klosteret (packages/shared/src/world/catacombs.ts) bygges af det
samme script: kør "crypt-layout catacombs" og giv "--zone catacombs" her.

Valgfrit efter "--":
    --zone Z      crypt (standard) eller catacombs; bestemmer mappen under art/
    --fase 1      grov form: gulvet og kasserne som klodser, farvet efter hvad
                  de forestiller (`part`)
    --fase 2      detaljer og materialer (standard): huggede mure med
                  flettebånd, gravnicher, knoglevægge, søjler, sarkofager,
                  tremmer og fliser; teksturer fra Poly Haven (CC0) i
                  art/crypt/textures
    --render F    gem skærmbilleder (F_plan.png, F_fugl.png, ...)
    --views A,B   kun disse billeder (fx plan,hallen,kulen)
    --no-save     gem ikke art/crypt/crypt.blend
    --export      eksportér gulv og krypt (ikke lysene) til art/crypt/crypt.glb;
                  pak den bagefter med
                      pnpm --filter @onlinerpg/client realistic-crypt

Koordinater: spillets (x, y, z) med y op og z mod nord bliver Blenders
(x, -z, y), som glTF-eksporten vender tilbage.
"""

import json
import math
import os
import sys

import random

import bpy
import bmesh  # noqa: E402 (bmesh kræver bpy først)
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import crypt_decay as decay  # noqa: E402

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


FASE = int(arg("--fase", "2"))
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


ZONE = arg("--zone", "crypt")
# Krypten under klosteret er medtaget og har loft (crypt_decay.py); den gamle bygges som før.
WORN = ZONE == "catacombs"
ART = os.path.join(repo_dir(), "packages", "client", "art", ZONE)
LAYOUT = json.load(open(os.path.join(ART, f"{ZONE}_layout.json"), encoding="utf-8"))


def log(msg):
    print(f"[krypt] {msg}", flush=True)


def to_blender(x, y, z):
    return Vector((x, -z, y))


# Farver til den grove form, efter hvad blokken forestiller.
PART_COLORS = {
    "wall": (0.42, 0.40, 0.37),
    "lintel": (0.30, 0.28, 0.26),
    "niche": (0.46, 0.40, 0.33),
    "bones": (0.78, 0.72, 0.58),
    "bone_pile": (0.85, 0.80, 0.66),
    "pillar": (0.55, 0.53, 0.50),
    "standing_stone": (0.36, 0.44, 0.34),
    "altar_stone": (0.30, 0.34, 0.30),
    "sarcophagus": (0.62, 0.58, 0.50),
    "sarcophagus_great": (0.70, 0.62, 0.40),
    "bier": (0.70, 0.62, 0.40),
    "altar": (0.45, 0.12, 0.10),
    "dais": (0.38, 0.36, 0.34),
    "step": (0.38, 0.36, 0.34),
    "parapet": (0.34, 0.32, 0.30),
    "bars": (0.35, 0.22, 0.14),
    "floor": (0.13, 0.12, 0.11),
    "torch": (1.0, 0.45, 0.10),
}


def material(name):
    mat = bpy.data.materials.get("K_" + name)
    if mat:
        return mat
    mat = bpy.data.materials.new("K_" + name)
    color = PART_COLORS.get(name, (0.5, 0.5, 0.5))
    mat.diffuse_color = (*color, 1.0)
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    if name == "torch":
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 4.0
    return mat


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)


def collection(name):
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    return col


def build_floor():
    """Gulvet efter højdefeltet (samme gitter som kollisionen)."""
    n, size = LAYOUT["segments"], LAYOUT["size"]
    cell, half = size / n, size / 2
    hs = LAYOUT["heights"]
    verts = [to_blender(-half + ix * cell, hs[iz * (n + 1) + ix], -half + iz * cell) for iz in range(n + 1) for ix in range(n + 1)]
    faces = []
    for iz in range(n):
        for ix in range(n):
            a = iz * (n + 1) + ix
            faces.append((a, a + 1, a + n + 2, a + n + 1))
    me = bpy.data.meshes.new("Gulv")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.materials.append(material("floor"))
    ob = bpy.data.objects.new("Gulv", me)
    collection("Gulv").objects.link(ob)
    return ob


def build_blocks():
    """Hver kasse fra layoutet som en klods (fase 1)."""
    col = collection("Klodser")
    count = 0
    for i, p in enumerate(LAYOUT["props"]):
        if p["kind"] != "block":
            continue
        part = p.get("part", "wall")
        sx, sy, sz = p["sx"], p["sy"], p["sz"]
        # Mure, der mødes i hjørner, overlapper; lidt forskel i højden undgår dobbelte flader.
        if sx > sz:
            sy += 0.03
        me = bpy.data.meshes.new(f"{part}_{i}")
        hx, hz = sx / 2, sz / 2
        corners = [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]
        verts = [Vector((cx, -cz, y)) for y in (0, sy) for cx, cz in corners]
        faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        me.from_pydata([tuple(v) for v in verts], [], faces)
        me.materials.append(material(part))
        ob = bpy.data.objects.new(f"{part}_{i}", me)
        ob.location = to_blender(p["x"], p["y"], p["z"])
        ob.rotation_euler = (0, 0, p["rotY"])
        col.objects.link(ob)
        count += 1
    log(f"{count} klodser")


def build_torches():
    col = collection("Fakler")
    for i, p in enumerate(LAYOUT["props"]):
        if p["kind"] != "torch":
            continue
        bpy.ops.mesh.primitive_cylinder_add(vertices=8, radius=0.25, depth=1.6, location=to_blender(p["x"], p["y"] + 0.8, p["z"]))
        ob = bpy.context.active_object
        ob.name = f"Fakkel_{i}"
        ob.data.materials.append(material("torch"))
        for c in ob.users_collection:
            c.objects.unlink(ob)
        col.objects.link(ob)


# ---------------------------------------------------------------------------
# Fase 2: detaljer og materialer
# ---------------------------------------------------------------------------

# Teksturerne er fælles for krypterne.
TEX_DIR = os.path.join(repo_dir(), "packages", "client", "art", "crypt", "textures")
# Materiale: (Poly Haven-tekstur, meter pr. gentagelse)
TEXTURED = {
    "Sten": ("castle_wall_slates", 2.6),
    "Gulv": ("monastery_stone_floor", 3.0),
    "Mos": ("rock_pitted_mossy", 2.2),
    "Jern": ("rust_coarse_01", 0.9),
    "Trae": ("medieval_wood", 1.2),
}
# Materiale: (farve, ruhed, metal, glød)
PLAIN = {
    "Knogle": ((0.46, 0.40, 0.29), 0.8, 0.0, 0.0),
    "Stof": ((0.30, 0.035, 0.03), 0.95, 0.0, 0.0),
    "Guld": ((0.62, 0.45, 0.18), 0.4, 1.0, 0.0),
    "Lys": ((1.0, 0.62, 0.25), 0.5, 0.0, 6.0),
    "Beg": ((0.045, 0.035, 0.028), 0.55, 0.0, 0.0),
}
# Bagte flader fra crypt_surfaces.py: navnet på filen og meter pr. gentagelse.
BAKED = {"Mur": ("mur", 4.0), "Brudt": ("brudt", 3.0), "Gulv": ("gulv", 4.5), "Hvaelv": ("hvaelv", 3.0), "Sten": ("blok", 2.0), "Mos": ("blok", 2.0)} if WORN else {}
TEXTURED.update(BAKED)
TILE = {k: v[1] for k, v in TEXTURED.items()}
decay.TILE.update(TILE)

# Kasser, der lukker af (som kollisionen), og som flodfyldningen ikke går igennem.
WALL_PARTS = ("wall", "niche", "bones")
rng = random.Random(1337)


def soot_image():
    """Sod over faklerne: sort med en blød, aflang plet, der er tættest lige over flammen."""
    import numpy as np

    path = os.path.join(TEX_DIR, "soot.png")
    w, h = 128, 256
    if not os.path.exists(path):
        yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
        u = (xx + 0.5) / w * 2 - 1
        v = (yy + 0.5) / h  # 0 nederst (Blender gemmer nederste række først)
        width = 0.35 + 0.65 * v
        a = np.clip(1 - (u / width) ** 2, 0, 1) * np.clip(v * 5, 0, 1) * np.clip((1 - v) * 1.6, 0, 1)
        rng_ = np.random.default_rng(7)
        a *= 0.75 + 0.25 * rng_.random((h, w), dtype=np.float32)
        a = np.clip(a * 0.85, 0, 1)
        px = np.zeros((h, w, 4), np.float32)
        px[..., 0] = px[..., 1] = px[..., 2] = 0.015
        px[..., 3] = a
        im = bpy.data.images.new("soot", w, h, alpha=True)
        im.pixels.foreach_set(px.ravel())
        im.filepath_raw = path
        im.file_format = "PNG"
        im.save()
        return im
    return bpy.data.images.load(path, check_existing=True)


def tex_material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    if name == "Sot":
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = soot_image()
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(node.outputs["Alpha"], bsdf.inputs["Alpha"])
        bsdf.inputs["Roughness"].default_value = 1.0
        mat.surface_render_method = "BLENDED"
        mat.use_backface_culling = True
        return mat
    if name in TEXTURED:
        tid = TEXTURED[name][0]

        def img(kind, color):
            node = nt.nodes.new("ShaderNodeTexImage")
            path = os.path.join(ART, "textures", f"{tid}_{kind.split('_')[0]}.jpg") if name in BAKED else os.path.join(TEX_DIR, f"{tid}_{kind}_1k.jpg")
            node.image = bpy.data.images.load(path, check_existing=True)
            if not color:
                node.image.colorspace_settings.name = "Non-Color"
            return node

        diff = img("diff", True)
        nt.links.new(diff.outputs["Color"], bsdf.inputs["Base Color"])
        rough = img("rough", False)
        nt.links.new(rough.outputs["Color"], bsdf.inputs["Roughness"])
        nor = img("nor_gl", False)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(nor.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        if name == "Jern":
            bsdf.inputs["Metallic"].default_value = 0.6
        mat.diffuse_color = (0.4, 0.38, 0.35, 1)
        if WORN:
            # Den bagte skygge og snavset i hjørnefarven ganges på.
            dirt = nt.nodes.new("ShaderNodeVertexColor")
            dirt.layer_name = "Snavs"
            mul = nt.nodes.new("ShaderNodeMix")
            mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
            mul.inputs[0].default_value = 1.0
            nt.links.new(diff.outputs["Color"], mul.inputs[6])
            nt.links.new(dirt.outputs["Color"], mul.inputs[7])
            nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
    else:
        color, rough, metal, glow = PLAIN[name]
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if glow:
            bsdf.inputs["Emission Color"].default_value = (*color, 1)
            bsdf.inputs["Emission Strength"].default_value = glow
        mat.diffuse_color = (*color, 1)
        if WORN and not glow:
            dirt = nt.nodes.new("ShaderNodeVertexColor")
            dirt.layer_name = "Snavs"
            mul = nt.nodes.new("ShaderNodeMix")
            mul.data_type, mul.blend_type = "RGBA", "MULTIPLY"
            mul.inputs[0].default_value = 1.0
            mul.inputs[6].default_value = (*color, 1)
            nt.links.new(dirt.outputs["Color"], mul.inputs[7])
            nt.links.new(mul.outputs[2], bsdf.inputs["Base Color"])
    return mat


class Geo:
    """Samler polygoner i verdenskoordinater (Blender) til ét mesh pr. del."""

    def __init__(self, name):
        self.name = name
        self.v = []
        self.f = []
        self.mat = []
        self.smooth = []
        self.uvs = []

    def poly(self, pts, mat, smooth=False, uv=None):
        """`uv`: faste UV'er pr. hjørne (fx sodpletten); ellers kasseprojektion i meter."""
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.mat.append(mat)
        self.smooth.append(smooth)
        self.uvs.append(uv)

    def box_pts(self, pts, mat, bottom=False):
        """Kasse ud fra 8 hjørner: 0-3 bund (mod uret set ovenfra), 4-7 top."""
        faces = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        if bottom:
            faces.append((0, 3, 2, 1))
        for fc in faces:
            self.poly([pts[i] for i in fc], mat)

    def box(self, center, hx, hy, z0, z1, mat, rot=0.0, taper=1.0, bottom=False):
        """Lodret kasse om `center` (x, y) fra højde z0 til z1, drejet `rot` om Z."""
        c, s = math.cos(rot), math.sin(rot)
        pts = []
        for z, k in ((z0, 1.0), (z1, taper)):
            for lx, ly in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)):
                lx, ly = lx * k, ly * k
                pts.append((center[0] + lx * c - ly * s, center[1] + lx * s + ly * c, z))
        self.box_pts(pts, mat, bottom)

    def cylinder(self, p0, p1, r0, r1, n, mat, caps=True, smooth=True):
        p0, p1 = Vector(p0), Vector(p1)
        axis = (p1 - p0).normalized()
        helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
        u = axis.cross(helper).normalized()
        w = axis.cross(u)
        ring0, ring1 = [], []
        for i in range(n):
            a = 2 * math.pi * i / n
            d = u * math.cos(a) + w * math.sin(a)
            ring0.append(p0 + d * r0)
            ring1.append(p1 + d * r1)
        for i in range(n):
            j = (i + 1) % n
            self.poly([ring0[i], ring0[j], ring1[j], ring1[i]], mat, smooth)
        if caps:
            self.poly(list(reversed(ring0)), mat)
            self.poly(ring1, mat)

    def blob(self, center, radii, seg, rings, mat, rot=0.0, rough=0.0, seed=0.0, lower=-1.0):
        """Ellipsoide (kranie, dynge). `lower` > -1 skærer bunden af."""
        c, s = math.cos(rot), math.sin(rot)
        grid = []
        t_start = -math.pi / 2 if lower <= -1 else math.asin(lower)
        for r in range(rings + 1):
            t = t_start + (math.pi / 2 - t_start) * r / rings
            sz, cz = math.sin(t), math.cos(t)
            row = []
            for i in range(seg):
                a = 2 * math.pi * i / seg
                x, y, z = math.cos(a) * cz * radii[0], math.sin(a) * cz * radii[1], sz * radii[2]
                if rough:
                    k = 1 + rough * noise.noise(Vector((x * 3 + seed, y * 3, z * 3)))
                    x, y, z = x * k, y * k, z * k if z > 0 else z
                row.append(Vector((center[0] + x * c - y * s, center[1] + x * s + y * c, center[2] + z)))
            grid.append(row)
        for r in range(rings):
            for i in range(seg):
                j = (i + 1) % seg
                a, b, cc, d = grid[r][i], grid[r][j], grid[r + 1][j], grid[r + 1][i]
                if r == 0 and lower <= -1:
                    self.poly([a, cc, d], mat, True)
                elif r == rings - 1:
                    self.poly([a, b, d], mat, True)
                else:
                    self.poly([a, b, cc, d], mat, True)
        if lower > -1:
            self.poly(list(reversed(grid[0])), mat)

    def add_bmesh(self, bm, mat, smooth=False):
        for face in bm.faces:
            self.poly([v.co.copy() for v in face.verts], mat, smooth)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def build(self, col):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        names = sorted(set(self.mat))
        for n in names:
            me.materials.append(tex_material(n))
        me.polygons.foreach_set("material_index", [names.index(m) for m in self.mat])
        me.polygons.foreach_set("use_smooth", self.smooth)
        # UV i meter efter fladens retning (kasseprojektion, også for skrå mure).
        uv = me.uv_layers.new(name="UVMap")
        data = []
        for poly, m, fixed in zip(me.polygons, self.mat, self.uvs):
            if fixed:
                for u, v in fixed:
                    data += [u, v]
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
        me.validate()
        ob = bpy.data.objects.new(self.name, me)
        col.objects.link(ob)
        return ob


# --- Grundplanen: hvad er indenfor? ----------------------------------------

FLOOD_CELL = 0.5


def block_frame(p):
    """Blokkens centrum og akser i Blenders plan."""
    r = p["rotY"]
    c = Vector((p["x"], -p["z"]))
    ex = Vector((math.cos(r), math.sin(r)))
    ey = Vector((-math.sin(r), math.cos(r)))
    return c, ex, ey


def inside_block(p, pt, pad=0.0):
    c, ex, ey = block_frame(p)
    d = pt - c
    return abs(d.dot(ex)) <= p["sx"] / 2 + pad and abs(d.dot(ey)) <= p["sz"] / 2 + pad


class Plan:
    """Flodfyldning fra indgangen: celler man kan gå på, er indenfor."""

    def __init__(self):
        size = LAYOUT["size"]
        self.half = size / 2
        self.n = int(size / FLOOD_CELL)
        n = self.n
        walls = [p for p in LAYOUT["props"] if p["kind"] == "block" and p.get("part", "wall") in WALL_PARTS]
        blocked = bytearray(n * n)
        for p in walls:
            c, ex, ey = block_frame(p)
            rad = math.hypot(p["sx"], p["sz"]) / 2 + 1
            i0, i1 = self.idx(c.x - rad), self.idx(c.x + rad)
            j0, j1 = self.idx(-c.y - rad), self.idx(-c.y + rad)
            for j in range(max(0, j0), min(n, j1 + 1)):
                for i in range(max(0, i0), min(n, i1 + 1)):
                    if inside_block(p, self.center(i, j)):
                        blocked[j * n + i] = 1
        inside = bytearray(n * n)
        sp = LAYOUT["spawn"]
        start = self.idx(sp["z"]) * n + self.idx(sp["x"])
        stack = [start]
        inside[start] = 1
        while stack:
            k = stack.pop()
            i, j = k % n, k // n
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                a, b = i + di, j + dj
                if 0 <= a < n and 0 <= b < n:
                    kk = b * n + a
                    if not inside[kk] and not blocked[kk]:
                        inside[kk] = 1
                        stack.append(kk)
        self.inside = inside
        self.blocked = blocked
        # Udenfor: alt, der hænger sammen med kanten. Resten er lukkede huller
        # mellem dobbelte mure, som får låg, så man ikke ser ned i dem.
        outside = bytearray(n * n)
        stack = []
        for k in range(n):
            for kk in (k, (n - 1) * n + k, k * n, k * n + n - 1):
                if not blocked[kk] and not inside[kk] and not outside[kk]:
                    outside[kk] = 1
                    stack.append(kk)
        while stack:
            k = stack.pop()
            i, j = k % n, k // n
            for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                a, b = i + di, j + dj
                if 0 <= a < n and 0 <= b < n:
                    kk = b * n + a
                    if not outside[kk] and not blocked[kk] and not inside[kk]:
                        outside[kk] = 1
                        stack.append(kk)
        self.holes = [k for k in range(n * n) if not blocked[k] and not inside[k] and not outside[k]]
        self.walls = walls
        log(f"indenfor: {sum(inside) * FLOOD_CELL ** 2:.0f} m², huller: {len(self.holes) * FLOOD_CELL ** 2:.0f} m²")

    def idx(self, v):
        return int((v + self.half) / FLOOD_CELL)

    def center(self, i, j):
        """Cellens midte i Blenders plan (spillets z = j)."""
        return Vector((-self.half + (i + 0.5) * FLOOD_CELL, -(-self.half + (j + 0.5) * FLOOD_CELL)))

    def is_inside(self, bx, by):
        """Blender-punkt (x, y) -> indenfor?"""
        i, j = self.idx(bx), self.idx(-by)
        return 0 <= i < self.n and 0 <= j < self.n and bool(self.inside[j * self.n + i])

    def near_inside(self, bx, by, r):
        steps = int(r / FLOOD_CELL) + 1
        i0, j0 = self.idx(bx), self.idx(-by)
        for dj in range(-steps, steps + 1):
            for di in range(-steps, steps + 1):
                i, j = i0 + di, j0 + dj
                if 0 <= i < self.n and 0 <= j < self.n and self.inside[j * self.n + i]:
                    return True
        return False


def height_at(x, z):
    """Gulvhøjden (spillets koordinater) bilineært fra højdefeltet."""
    n, size = LAYOUT["segments"], LAYOUT["size"]
    cell, half = size / n, size / 2
    fx = min(max((x + half) / cell, 0), n - 1e-6)
    fz = min(max((z + half) / cell, 0), n - 1e-6)
    ix, iz = int(fx), int(fz)
    tx, tz = fx - ix, fz - iz
    hs = LAYOUT["heights"]
    h = lambda a, b: hs[b * (n + 1) + a]
    return (h(ix, iz) * (1 - tx) + h(ix + 1, iz) * tx) * (1 - tz) + (h(ix, iz + 1) * (1 - tx) + h(ix + 1, iz + 1) * tx) * tz


# --- Gulv --------------------------------------------------------------------

def fase2_floor(plan, col):
    geo = Geo("Gulv")
    rubble = Geo("Murbrokker")
    n, size = LAYOUT["segments"], LAYOUT["size"]
    cell, half = size / n, size / 2
    hs = LAYOUT["heights"]
    for iz in range(n):
        for ix in range(n):
            x0, z0 = -half + ix * cell, -half + iz * cell
            if not plan.near_inside(x0 + cell / 2, -(z0 + cell / 2), cell / 2 + 1.0):
                continue
            a = iz * (n + 1) + ix
            idx = (a, a + 1, a + n + 2, a + n + 1)
            hh = [hs[k] for k in idx]
            corners = [(x0, z0), (x0 + cell, z0), (x0 + cell, z0 + cell), (x0, z0 + cell)]
            pts = [to_blender(cx, h, cz) for (cx, cz), h in zip(corners, hh)]
            steep = max(hh) - min(hh) > 1.5
            # Mod uret set ovenfra i Blender (y = -z vender rækkefølgen).
            geo.poly(list(reversed(pts)), "Sten" if steep else "Gulv")
            if steep:
                # Nedstyrtede sten på skrænten ned i Kulen.
                for _ in range(3):
                    tx, tz = rng.random(), rng.random()
                    x, z = x0 + tx * cell, z0 + tz * cell
                    y = height_at(x, z)
                    s = rng.uniform(0.25, 0.6)
                    rubble.box((x, -z), s, s * rng.uniform(0.6, 1.2), y - 0.2, y + s * 0.9, "Sten", rot=rng.uniform(0, 3.14), taper=0.8)
    geo.build(col)
    rubble.build(col)
    return geo.tris() + rubble.tris()


# --- Mure --------------------------------------------------------------------

class WallFrame:
    """En mur i sit eget system: s langs muren, t ud fra den, z op."""

    def __init__(self, p):
        c, ex, ey = block_frame(p)
        if p["sx"] >= p["sz"]:
            self.a, self.nv, self.L, self.T = ex, ey, p["sx"], p["sz"]
        else:
            self.a, self.nv, self.L, self.T = ey, -ex, p["sz"], p["sx"]
        self.c = c
        self.y0 = p["y"]
        self.top = p["y"] + p["sy"]

    def pt(self, s, t, z):
        q = self.c + self.a * s + self.nv * t
        return (q.x, q.y, z)

    def box(self, geo, s0, s1, t0, t1, z0, z1, mat, bottom=False):
        pts = [self.pt(s, t, z) for z in (z0, z1) for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1))]
        # Sørg for at hjørnerne går mod uret set ovenfra.
        if self.a.x * self.nv.y - self.a.y * self.nv.x < 0:
            pts = [pts[i] for i in (0, 3, 2, 1, 4, 7, 6, 5)]
        geo.box_pts(pts, mat, bottom)

    def side_inside(self, plan, s, side):
        q = self.c + self.a * s + self.nv * (side * (self.T / 2 + 0.6))
        return plan.is_inside(q.x, q.y)


# Murenes ender trækkes så lidt ind (m), at de ikke ligger i samme plan som den mur, de støder op til.
END_GAP = 0.015


def runs(plan, wf, side, step=1.0):
    """Stykker langs muren, hvor siden vender ind mod rummene."""
    L = wf.L
    n = max(1, int(round(L / step)))
    flags = [wf.side_inside(plan, -L / 2 + (k + 0.5) * L / n, side) for k in range(n)]
    out, start = [], None
    for k, f in enumerate(flags + [False]):
        if f and start is None:
            start = k
        elif not f and start is not None:
            out.append((-L / 2 + start * L / n, -L / 2 + k * L / n))
            start = None
    return [(max(s0, -L / 2 + END_GAP), min(s1, L / 2 - END_GAP)) for s0, s1 in out]


def guilloche(geo, wf, s0, s1, side, t, zc):
    """Flettebånd: to snoede stenbånd, der krydser hinanden."""
    amp, lam, w, depth = 0.16, 1.2, 0.07, 0.05
    steps = max(2, int((s1 - s0) / (lam / 5)))
    for strand in (0, 1):
        prev = None
        for k in range(steps + 1):
            s = s0 + (s1 - s0) * k / steps
            zz = zc + amp * math.sin(2 * math.pi * s / lam + strand * math.pi)
            cur = (s, zz)
            if prev:
                (sa, za), (sb, zb) = prev, cur
                o, i = side * (t + depth), side * t
                A = [wf.pt(sa, o, za - w), wf.pt(sb, o, zb - w), wf.pt(sb, o, zb + w), wf.pt(sa, o, za + w)]
                B = [wf.pt(sa, i, za + w), wf.pt(sa, o, za + w), wf.pt(sb, o, zb + w), wf.pt(sb, i, zb + w)]
                # Undersiden ses ikke oppefra; den springes over.
                for q in (A, B):
                    geo.poly(q if side > 0 else list(reversed(q)), "Sten")
            prev = cur


def skull(geo, pos, facing, size=1.0):
    """Lavpolygon-kranie med kæbe, der kigger i retningen `facing` (radianer)."""
    x, y, z = pos
    geo.blob((x, y, z + 0.11 * size), (0.12 * size, 0.1 * size, 0.1 * size), 6, 4, "Knogle", rot=facing)
    fx, fy = math.cos(facing), math.sin(facing)
    geo.box((x + fx * 0.06 * size, y + fy * 0.06 * size), 0.05 * size, 0.06 * size, z, z + 0.06 * size, "Knogle", rot=facing)


def bone(geo, p0, p1, r=0.03):
    p0, p1 = Vector(p0), Vector(p1)
    geo.cylinder(p0, p1, r, r, 5, "Knogle", caps=False)
    for q in (p0, p1):
        geo.blob(q, (r * 1.8, r * 1.8, r * 1.6), 5, 3, "Knogle")


def wall_piece(geo, deco, plan, p):
    """En mur; i den medtagne krypt lægges fladerne i FACES og det nedfaldne i LITTER."""
    wf = WallFrame(p)
    part = p.get("part", "wall")
    L, T = wf.L, wf.T
    h2 = T / 2
    sides = {side: runs(plan, wf, side) for side in (-1, 1)}
    lay = (lambda g, a, b, t0, t1, z0, z1, mat: decay.masonry(g, wf, a, b, t0, t1, z0, z1, mat)) if WORN else (lambda g, a, b, t0, t1, z0, z1, mat: wf.box(g, a, b, t0, t1, z0, z1, mat))
    if part == "lintel":
        wf.box(geo, -L / 2, L / 2, -h2, h2, wf.y0, wf.top + 0.03, "Mur" if WORN else "Sten", bottom=True)
        for side in (-1, 1):
            if not wf.side_inside(plan, 0, side):
                continue
            t0, t1 = sorted((side * h2, side * (h2 + 0.14)))
            (decay.masonry(deco, wf, -L / 2 - 0.3, L / 2 + 0.3, t0, t1, wf.y0, wf.y0 + 0.55, missing=0.0) if WORN else wf.box(deco, -L / 2 - 0.3, L / 2 + 0.3, t0, t1, wf.y0, wf.y0 + 0.55, "Sten", bottom=True))
            t0, t1 = sorted((side * h2, side * (h2 + 0.24)))
            wf.box(deco, -0.3, 0.3, t0, t1, wf.y0 - 0.15, wf.y0 + 1.0, "Sten", bottom=True)
        return
    # Kernen: for nicher og knoglevægge trukket ind, hvor der er rum.
    inset = {"niche": 0.35, "bones": 0.12}.get(part, 0.0)
    tin = [(-h2 + inset) if sides[-1] else -h2, (h2 - inset) if sides[1] else h2]
    # Mure, der mødes, overlapper: vandrette mure lidt højere, så toppene ikke flimrer sort.
    core_top = wf.top + (0.03 if p["sx"] > p["sz"] else 0)
    if WORN and part == "wall":
        decay.wall_core(geo, FACES, wf, sides, core_top, END_GAP, LITTER, VAULT)
    else:
        wf.box(geo, -L / 2 + END_GAP, L / 2 - END_GAP, tin[0], tin[1], wf.y0, core_top, "Mur" if WORN else "Sten")
    descent = wf.top - wf.y0 > 7
    for side in (-1, 1):
        for s0, s1 in sides[side]:
            def band(t_out, z0, z1, mat="Sten", a=s0, b=s1, base=None):
                t_base = side * (base if base is not None else h2 - inset)
                t0, t1 = sorted((t_base, side * t_out))
                (lay if mat == "Sten" else lambda g, *q: wf.box(g, *q))(deco, a, b, t0, t1, z0, z1, mat)

            top = wf.top
            # Gesims foroven.
            band(h2 + 0.22, top - 0.35, top - 0.015)
            band(h2 + 0.1, top - 0.6, top - 0.35)
            if part == "wall":
                if not descent:
                    band(h2 + 0.14, wf.y0, wf.y0 + 0.55)
                    band(h2 + 0.06, wf.y0 + 0.55, wf.y0 + 0.65)
                # Flettebånd i øjenhøjde over hovederne.
                zc = top - 2.4
                band(h2 + 0.05, zc - 0.28, zc + 0.28)
                band(h2 + 0.12, zc - 0.36, zc - 0.28)
                band(h2 + 0.12, zc + 0.28, zc + 0.36)
                if not WORN:
                    guilloche(deco, wf, s0 + 0.05, s1 - 0.05, side, h2 + 0.05, zc)
                else:
                    # Flettebåndet er kun bevaret i stykker.
                    at = s0 + 0.05
                    while at < s1 - 0.7:
                        end = min(at + 1.2, s1 - 0.05)
                        x, y, z = wf.pt((at + end) / 2, 0, zc)
                        if rng.random() > 0.3 + decay.damage(x, y, z):
                            guilloche(deco, wf, at, end, side, h2 + 0.05, zc)
                        at = end
                # Piller hver 4,5 m.
                k0 = math.ceil((s0 + 0.9) / 4.5)
                k1 = math.floor((s1 - 0.9) / 4.5)
                for k in range(k0, k1 + 1):
                    s = k * 4.5
                    band(h2 + 0.28, wf.y0 if not descent else wf.y0, top - 0.6, a=s - 0.38, b=s + 0.38)
            elif part == "niche":
                # Gravnicher i tre rækker; skillevægge hver 1,8 m.
                base = h2 - inset
                out = h2
                tiers = [(0.5, 1.35), (1.7, 2.55), (2.9, 3.75)]
                band(out, wf.y0, wf.y0 + tiers[0][0], base=base)
                for (za, zb), nxt in zip(tiers, tiers[1:] + [(top - 0.6 - wf.y0, None)]):
                    band(out, wf.y0 + zb, wf.y0 + nxt[0], base=base)
                cols = max(1, int(round((s1 - s0) / 1.8)))
                w = (s1 - s0) / cols
                for k in range(cols + 1):
                    s = s0 + k * w
                    band(out, wf.y0 + tiers[0][0], wf.y0 + tiers[-1][1], a=max(s0, s - 0.14), b=min(s1, s + 0.14), base=base)
                facing = math.atan2(wf.nv.y * side, wf.nv.x * side)
                for k in range(cols):
                    for za, zb in tiers:
                        r = rng.random()
                        s = s0 + (k + 0.5) * w + rng.uniform(-0.25, 0.25)
                        t = side * (base + 0.17)
                        if r < 0.45:
                            skull(deco, wf.pt(s, t, wf.y0 + za), facing + rng.uniform(-0.5, 0.5))
                        elif r < 0.75:
                            for _ in range(rng.randint(1, 3)):
                                ds = rng.uniform(-0.3, 0.3)
                                zz = wf.y0 + za + 0.04
                                tt = side * (base + rng.uniform(0.08, 0.26))
                                bone(deco, wf.pt(s + ds - 0.3, tt, zz), wf.pt(s + ds + 0.3, tt + side * rng.uniform(-0.08, 0.08), zz))
            elif part == "bones":
                # Benhusets væg: rækker af kranier mellem stablede knogleender.
                base = h2 - inset
                band(h2 + 0.12, wf.y0, wf.y0 + 0.5)
                facing = math.atan2(wf.nv.y * side, wf.nv.x * side)
                # Tre rækker kranier; imellem stablede lange knogler langs muren.
                z = wf.y0 + 0.5
                for row in range(3):
                    s = s0 + 0.2
                    while s < s1 - 0.2:
                        skull(deco, wf.pt(s, side * (base + 0.08), z), facing + rng.uniform(-0.25, 0.25), rng.uniform(0.9, 1.05))
                        s += 0.32
                    z += 0.26
                    z_end = z + 1.05
                    band(base + 0.04, z, z_end, mat="Knogle")
                    while z < z_end - 0.08:
                        s = s0 + rng.uniform(0.0, 0.25)
                        while s < s1 - 0.3:
                            ln = rng.uniform(0.35, 0.5)
                            q0 = wf.pt(s, side * (base + 0.09), z + 0.05)
                            q1 = wf.pt(min(s + ln, s1 - 0.05), side * (base + 0.09 + rng.uniform(-0.02, 0.02)), z + 0.05 + rng.uniform(-0.02, 0.02))
                            deco.cylinder(q0, q1, 0.045, 0.045, 4, "Knogle", caps=False)
                            s += ln + rng.uniform(0.02, 0.08)
                        z += 0.1
                    z += 0.05


# --- Rekvisitter ---------------------------------------------------------------

def rough_stone(geo, p, mat="Mos", cuts=3, amount=0.12, taper=0.8, tilt=0.06):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    seed = rng.uniform(0, 100)
    c, ex, ey = block_frame(p)
    ax, ay = rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt)
    for v in bm.verts:
        x, y, z = v.co
        h = z + 0.5
        k = 1 - (1 - taper) * h
        d = 1 + amount * noise.noise(Vector((x * 2.3 + seed, y * 2.3, z * 2.3)))
        lx, ly = x * p["sx"] * k * d, y * p["sz"] * k * d
        lz = h * p["sy"] * (1 + 0.5 * amount * noise.noise(Vector((x + seed, y, 7.0))))
        lx += ax * lz
        ly += ay * lz
        w = c + ex * lx + ey * ly
        v.co = (w.x, w.y, p["y"] + lz - 0.05)
    geo.add_bmesh(bm, mat)
    bm.free()


def prop_box(geo, p, mat, inset=0.0, z0=0.0, z1=None, grow=0.0):
    c, ex, ey = block_frame(p)
    z1 = p["sy"] if z1 is None else z1
    geo.box((c.x, c.y), p["sx"] / 2 - inset + grow, p["sz"] / 2 - inset + grow, p["y"] + z0, p["y"] + z1, mat, rot=p["rotY"])


def sarcophagus(geo, p, great=False):
    c, ex, ey = block_frame(p)
    hx, hy, y, H = p["sx"] / 2, p["sz"] / 2, p["y"], p["sy"]
    r = p["rotY"]
    long_x = p["sx"] >= p["sz"]
    geo.box((c.x, c.y), hx, hy, y, y + 0.18, "Gulv", rot=r)
    geo.box((c.x, c.y), hx - 0.08, hy - 0.08, y + 0.18, y + H * 0.68, "Gulv", rot=r)
    geo.box((c.x, c.y), hx, hy, y + H * 0.68, y + H * 0.8, "Gulv", rot=r)
    # Låget med en rygning på langs.
    rh = H * 0.2
    lx, ly = (hx - 0.05, hy - 0.05)
    if long_x:
        ridge = [(-lx, -ly, 0), (lx, -ly, 0), (lx, 0, rh), (-lx, 0, rh), (-lx, ly, 0), (lx, ly, 0)]
    else:
        ridge = [(-lx, -ly, 0), (0, -ly, rh), (0, ly, rh), (-lx, ly, 0), (lx, -ly, 0), (lx, ly, 0)]
    cr, sr = math.cos(r), math.sin(r)
    W = [Vector((c.x + a * cr - b * sr, c.y + a * sr + b * cr, y + H * 0.8 + h)) for a, b, h in ridge]
    if long_x:
        geo.poly([W[0], W[1], W[2], W[3]], "Gulv")
        geo.poly([W[3], W[2], W[5], W[4]], "Gulv")
        geo.poly([W[0], W[3], W[4]], "Gulv")
        geo.poly([W[1], W[5], W[2]], "Gulv")
    else:
        geo.poly([W[0], W[4], W[1]], "Gulv")
        geo.poly([W[3], W[2], W[5]], "Gulv")
        geo.poly([W[0], W[1], W[2], W[3]], "Gulv")
        geo.poly([W[4], W[5], W[2], W[1]], "Gulv")
    if great:
        geo.box((c.x, c.y), hx + 0.02, hy + 0.02, y + H * 0.58, y + H * 0.64, "Guld", rot=r)
        geo.box((c.x, c.y), hx + 0.02, hy + 0.02, y + 0.18, y + 0.24, "Guld", rot=r)
        # En liggende skikkelse på låget: hoved og krop, hænderne om et sværd.
        top = y + H * 0.8 + rh
        along = ex if long_x else ey
        head = c + along * (-(hx if long_x else hy) + 0.4)
        geo.blob((head.x, head.y, top), (0.16, 0.16, 0.14), 8, 5, "Guld")
        body = c + along * 0.25
        geo.box((body.x, body.y), (hx if long_x else hy) * 0.55, 0.28, top - 0.05, top + 0.16, "Guld", rot=r if long_x else r + math.pi / 2, taper=0.85)
        s0 = c + along * (-0.35)
        s1 = c + along * 1.2
        geo.cylinder((s0.x, s0.y, top + 0.18), (s1.x, s1.y, top + 0.18), 0.03, 0.015, 4, "Guld", caps=False)


def pillar(geo, p):
    c, ex, ey = block_frame(p)
    y, H = p["y"], p["sy"]
    hw = p["sx"] / 2
    geo.box((c.x, c.y), hw, hw, y, y + 0.5, "Sten")
    geo.box((c.x, c.y), hw * 0.82, hw * 0.82, y + 0.5, y + 0.8, "Sten")
    geo.cylinder((c.x, c.y, y + 0.8), (c.x, c.y, y + H - 0.8), hw * 0.62, hw * 0.55, 8, "Sten", caps=False, smooth=False)
    geo.box((c.x, c.y), hw * 0.82, hw * 0.82, y + H - 0.8, y + H - 0.5, "Sten", taper=1.15)
    geo.box((c.x, c.y), hw, hw, y + H - 0.5, y + H, "Sten")


def altar(geo, p):
    prop_box(geo, p, "Sten", inset=0.05, z1=p["sy"] - 0.05)
    c, ex, ey = block_frame(p)
    top = p["y"] + p["sy"]
    # Rødt alterklæde over toppen og ned ad begge langsider.
    prop_box(geo, p, "Stof", z0=p["sy"] - 0.05, z1=p["sy"] + 0.02, grow=0.03)
    long_dir = ey if p["sz"] > p["sx"] else ex
    half_long = max(p["sx"], p["sz"]) / 2 - 0.4
    half_short = min(p["sx"], p["sz"]) / 2
    side_dir = ex if p["sz"] > p["sx"] else ey
    for sgn in (-1, 1):
        q = c + side_dir * sgn * (half_short + 0.02)
        geo.box((q.x, q.y), 0.02 if p["sz"] > p["sx"] else half_long, half_long if p["sz"] > p["sx"] else 0.02, top - 0.7, top, "Stof", rot=p["rotY"])
    # Stearinlys.
    for k in range(5):
        q = c + long_dir * (-half_long + 0.1 + k * (2 * half_long - 0.2) / 4) + side_dir * rng.uniform(-0.2, 0.2)
        hgt = rng.uniform(0.15, 0.35)
        geo.cylinder((q.x, q.y, top + 0.02), (q.x, q.y, top + 0.02 + hgt), 0.04, 0.04, 6, "Knogle")
        geo.blob((q.x, q.y, top + 0.06 + hgt), (0.025, 0.025, 0.05), 5, 3, "Lys")


def bier(geo, p):
    prop_box(geo, p, "Sten", inset=0.1, z1=p["sy"] - 0.15)
    prop_box(geo, p, "Guld", inset=0.02, z0=p["sy"] - 0.15, z1=p["sy"] - 0.08)
    prop_box(geo, p, "Stof", inset=0.06, z0=p["sy"] - 0.08, z1=p["sy"] + 0.04)
    prop_box(geo, p, "Sten", grow=0.05, z1=0.2)


def bars(geo, p):
    c, ex, ey = block_frame(p)
    wide_x = p["sx"] >= p["sz"]
    along = ex if wide_x else ey
    L = max(p["sx"], p["sz"])
    y, H = p["y"], p["sy"]
    a0, a1 = c - along * (L / 2), c + along * (L / 2)
    for z in (y + 0.05, y + H * 0.55, y + H - 0.08):
        geo.cylinder((a0.x, a0.y, z), (a1.x, a1.y, z), 0.04, 0.04, 4, "Jern", smooth=False)
    k = 0
    s = -L / 2 + 0.12
    while s < L / 2 - 0.05:
        q = c + along * s
        geo.cylinder((q.x, q.y, y), (q.x, q.y, y + H), 0.03, 0.03, 5, "Jern", caps=False)
        s += 0.2
        k += 1


def bone_pile(geo, p):
    c, ex, ey = block_frame(p)
    rx, ry, h = p["sx"] / 2, p["sz"] / 2, p["sy"] * 0.4
    geo.blob((c.x, c.y, p["y"] - 0.05), (rx * 0.9, ry * 0.9, h), 10, 6, "Knogle", rough=0.25, seed=rng.uniform(0, 50), lower=0.0)
    for _ in range(28):
        a = rng.uniform(0, 2 * math.pi)
        d = math.sqrt(rng.random()) * 0.85
        x, yy = math.cos(a) * d, math.sin(a) * d
        zz = p["y"] - 0.05 + h * math.sqrt(max(0.0, 1 - d * d)) + 0.02
        q = c + ex * (x * rx) + ey * (yy * ry)
        b = rng.uniform(0, 2 * math.pi)
        ln = rng.uniform(0.18, 0.28)
        dz = rng.uniform(-0.1, 0.1)
        bone(geo, (q.x - math.cos(b) * ln, q.y - math.sin(b) * ln, zz - dz), (q.x + math.cos(b) * ln, q.y + math.sin(b) * ln, zz + dz))
    for _ in range(8):
        a = rng.uniform(0, 2 * math.pi)
        d = math.sqrt(rng.random()) * 0.7
        q = c + ex * (math.cos(a) * d * rx) + ey * (math.sin(a) * d * ry)
        zz = p["y"] - 0.08 + h * math.sqrt(max(0.0, 1 - d * d))
        skull(geo, (q.x, q.y, zz), rng.uniform(0, 2 * math.pi))


def parapet(geo, p):
    prop_box(geo, p, "Sten", inset=0.06, z1=p["sy"] - 0.15)
    prop_box(geo, p, "Sten", grow=0.06, z0=p["sy"] - 0.15, z1=p["sy"])


def brazier(geo, t):
    """Jernfod og skål som fakkelpælen i spillet (flammen tegnes af spillet)."""
    x, y = t["x"], -t["z"]
    z = t["y"]
    for k in range(3):
        a = 2 * math.pi * k / 3 + 0.3
        geo.cylinder((x + math.cos(a) * 0.32, y + math.sin(a) * 0.32, z), (x, y, z + 0.7), 0.03, 0.03, 4, "Jern", caps=False, smooth=False)
    geo.cylinder((x, y, z + 0.6), (x, y, z + 1.12), 0.06, 0.05, 6, "Jern", smooth=False)
    geo.cylinder((x, y, z + 1.1), (x, y, z + 1.44), 0.22, 0.42, 8, "Jern", smooth=False)
    if t["lit"]:
        geo.blob((x, y, z + 1.4), (0.3, 0.3, 0.12), 6, 3, "Lys")
    else:
        geo.blob((x, y, z + 1.38), (0.32, 0.32, 0.06), 6, 3, "Knogle")


def door(geo, p):
    """Tung dobbeltdør af lodrette planker med jernbånd, nitter og ringe."""
    wf = WallFrame(p)
    L, T, y0 = wf.L, wf.T, wf.y0
    H = p["sy"]
    planks = 8
    for leaf in (-1, 1):
        a0, a1 = (-L / 2, -0.03) if leaf < 0 else (0.03, L / 2)
        pw = (a1 - a0) / planks
        for k in range(planks):
            depth = rng.uniform(-0.03, 0.03)
            wf.box(geo, a0 + k * pw + 0.012, a0 + (k + 1) * pw - 0.012, -T / 2 + 0.06 + depth, T / 2 - 0.06 + depth, y0, y0 + H - rng.uniform(0.0, 0.06), "Trae")
        # Bagbeklædning, så der ikke er hul mellem plankerne.
        wf.box(geo, a0, a1, -0.08, 0.08, y0, y0 + H - 0.1, "Trae")
        for side in (-1, 1):
            t0, t1 = sorted((side * (T / 2 - 0.05), side * (T / 2 + 0.01)))
            for zb in (0.55, 2.0, 3.45):
                wf.box(geo, a0 + 0.05, a1 - 0.05, t0, t1, y0 + zb, y0 + zb + 0.14, "Jern")
                k = 0
                s = a0 + 0.2
                while s < a1 - 0.15:
                    q = wf.pt(s, side * (T / 2 + 0.02), y0 + zb + 0.07)
                    geo.blob(q, (0.03, 0.03, 0.03), 5, 3, "Jern")
                    s += 0.45
            # Ring at trække i.
            c = wf.pt(leaf * 0.35, side * (T / 2 + 0.04), y0 + 1.25)
            ring_axis = Vector((wf.nv.x, wf.nv.y, 0)) * side
            p0 = Vector(c)
            geo.cylinder(p0 - ring_axis * 0.012, p0 + ring_axis * 0.012, 0.16, 0.16, 10, "Jern", caps=False, smooth=False)


def desk(geo, p):
    """Læse- og skrivepult: fod, skrå plade og et opslået pergament med et lys."""
    c, ex, ey = block_frame(p)
    wide = p["sx"] >= p["sz"]
    along, across = (ex, ey) if wide else (ey, ex)
    hl, hs = max(p["sx"], p["sz"]) / 2, min(p["sx"], p["sz"]) / 2
    y, H = p["y"], p["sy"]
    rot = math.atan2(along.y, along.x)
    for sgn in (-1, 1):
        q = c + along * sgn * (hl - 0.1)
        geo.box((q.x, q.y), 0.06, hs - 0.08, y, y + H - 0.16, "Trae", rot=rot)
    geo.box((c.x, c.y), hl - 0.1, 0.04, y + 0.15, y + H * 0.6, "Trae", rot=rot)
    geo.box((c.x, c.y), hl, hs, y + H - 0.16, y + H - 0.06, "Trae", rot=rot)
    geo.box((c.x, c.y), min(0.34, hl - 0.1), hs * 0.7, y + H - 0.06, y + H - 0.02, "Knogle", rot=rot)
    q = c + along * (hl - 0.14)
    geo.cylinder((q.x, q.y, y + H - 0.06), (q.x, q.y, y + H + 0.14), 0.035, 0.035, 6, "Knogle")
    geo.blob((q.x, q.y, y + H + 0.18), (0.022, 0.022, 0.045), 5, 3, "Lys")


def bench(geo, p):
    """En smal bænk af én planke på to bukke."""
    c, ex, ey = block_frame(p)
    prop_box(geo, p, "Trae", z0=p["sy"] - 0.09)
    for sgn in (-1, 1):
        q = c + ex * sgn * (p["sx"] / 2 - 0.35)
        geo.box((q.x, q.y), 0.06, p["sz"] / 2 - 0.08, p["y"], p["y"] + p["sy"] - 0.09, "Trae", rot=p["rotY"])


def shelf(geo, p):
    """Reol med bogrygge og ruller; enkelte hylder er tomme."""
    c, ex, ey = block_frame(p)
    L, D, y, H, r = p["sx"], p["sz"], p["y"], p["sy"], p["rotY"]
    for sgn in (-1, 1):
        q = c + ex * sgn * (L / 2 - 0.05)
        geo.box((q.x, q.y), 0.05, D / 2, y, y + H, "Trae", rot=r)
    geo.box((c.x, c.y), L / 2 - 0.05, 0.03, y, y + H - 0.05, "Trae", rot=r)
    rows = 5
    for k in range(rows + 1):
        z = y + 0.08 + k * (H - 0.16) / rows
        geo.box((c.x, c.y), L / 2 - 0.05, D / 2 - 0.02, z - 0.03, z + 0.03, "Trae", rot=r)
        if k == rows:
            break
        for side in (-1, 1):
            s = -L / 2 + 0.16
            while s < L / 2 - 0.2:
                if rng.random() < 0.28:
                    s += rng.uniform(0.15, 0.5)
                    continue
                w, h = rng.uniform(0.035, 0.07), rng.uniform(0.3, 0.44)
                q = c + ex * s + ey * side * (D / 2 - 0.19)
                geo.box((q.x, q.y), w, 0.13, z + 0.03, z + 0.03 + h, rng.choice(("Stof", "Trae", "Knogle", "Beg")), rot=r)
                s += 2 * w + 0.008


def plaque(geo, p):
    """Navnetavle: en stenplade med ramme og rækker af linjer, hvor navnene er hugget væk."""
    c, ex, ey = block_frame(p)
    r, y, H = p["rotY"], p["y"], p["sy"]
    prop_box(geo, p, "Gulv", inset=0.04)
    prop_box(geo, p, "Sten", z1=0.18, grow=0.05)
    prop_box(geo, p, "Sten", z0=H - 0.14, grow=0.03)
    for side in (-1, 1):
        for k in range(5):
            z = y + 0.38 + k * (H - 0.7) / 5
            w = rng.uniform(0.25, 0.42) * p["sx"]
            q = c + ey * side * (p["sz"] / 2 - 0.03)
            geo.box((q.x, q.y), w, 0.012, z, z + 0.07, "Beg", rot=r)


def wall_torch(geo, t, soot):
    """Fakkel i et jernophæng på muren. Lokalt: y op, z ud fra muren (som i spillet)."""
    wt = LAYOUT["wallTorch"]
    r = t["rotY"]
    ox, oz = t["x"], t["z"]

    def w(lx, ly, lz):
        # Spillets lokale (x, y, z) drejet rotY om y -> spillets verden -> Blender.
        gx = ox + lx * math.cos(r) + lz * math.sin(r)
        gz = oz - lx * math.sin(r) + lz * math.cos(r)
        return tuple(to_blender(gx, t["y"] + ly, gz))

    head = Vector(w(wt["flame"]["x"], wt["flame"]["y"], wt["flame"]["z"]))
    tilt = math.radians(22)
    # Skaftets retning: skråt ud fra muren.
    d_local = (0, math.cos(tilt), math.sin(tilt))
    tip = Vector(w(*d_local)) - Vector(w(0, 0, 0))
    L = 0.85
    base = head - tip * L
    by = wt["bracket"]
    # Hvor skaftet går gennem kraven (i ophængets højde).
    k = (by - (wt["flame"]["y"] - L * d_local[1])) / d_local[1]
    ring = base + tip * k
    ring_local_z = wt["flame"]["z"] - (L - k) * d_local[2]
    # Vægplade, arm, stiver og ring.
    # Vægplade med spids top og bund, smedet arm og en stiver op under kraven.
    outline = [(-0.07, by - 0.24), (0.07, by - 0.24), (0.07, by + 0.14), (0, by + 0.24), (-0.07, by + 0.14), (0, by - 0.34)]
    for zz, flip in ((0.0, True), (0.035, False)):
        quad = [w(outline[i][0], outline[i][1], zz) for i in (0, 1, 2, 4)]
        geo.poly(list(reversed(quad)) if flip else quad, "Jern")
        tri_top = [w(outline[i][0], outline[i][1], zz) for i in (4, 2, 3)]
        tri_bot = [w(outline[i][0], outline[i][1], zz) for i in (0, 5, 1)]
        for tri in (tri_top, tri_bot):
            geo.poly(list(reversed(tri)) if flip else tri, "Jern")
    geo.cylinder(w(0, by, 0.03), w(0, by + 0.02, ring_local_z - 0.06), 0.02, 0.02, 4, "Jern", smooth=False)
    geo.cylinder(w(0, by - 0.28, 0.03), w(0, by - 0.06, ring_local_z - 0.02), 0.014, 0.014, 4, "Jern", smooth=False)
    # Kraven, faklen står i (en kort kegle).
    geo.cylinder(ring - tip * 0.07, ring + tip * 0.07, 0.042, 0.062, 8, "Jern", caps=False, smooth=False)
    # Skaft og fakkelhoved: viklet tøj dyppet i beg, med bånd; flammen tegner spillet.
    geo.cylinder(base, head - tip * 0.22, 0.026, 0.036, 6, "Trae")
    geo.cylinder(head - tip * 0.24, head - tip * 0.02, 0.058, 0.072, 8, "Beg")
    for f in (0.2, 0.13, 0.06):
        geo.cylinder(head - tip * (f + 0.012), head - tip * (f - 0.012), 0.072 + (0.2 - f) * 0.08, 0.074 + (0.2 - f) * 0.08, 8, "Beg", caps=False)
    if t["lit"]:
        geo.blob(tuple(head - tip * 0.03), (0.07, 0.07, 0.035), 8, 3, "Lys")
    # Sod på muren over flammen (tættere over tændte fakler).
    sy0, sy1, sw = by + 0.05, wt["flame"]["y"] + (1.5 if t["lit"] else 1.0), 0.55
    soot.poly([w(-sw, sy0, 0.012), w(sw, sy0, 0.012), w(sw, sy1, 0.012), w(-sw, sy1, 0.012)], "Sot", uv=[(0, 0), (1, 0), (1, 1), (0, 1)])


def floor_litter(plan, geo, blocks):
    """Spredte knogler og kranier på gulvet, ikke oven i kasserne."""
    placed = 0
    tries = 0
    while placed < 70 and tries < 5000:
        tries += 1
        x = rng.uniform(-plan.half + 2, plan.half - 2)
        z = rng.uniform(-plan.half + 2, plan.half - 2)
        if not plan.is_inside(x, -z):
            continue
        if not all(plan.is_inside(x + dx, -z - dz) for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1))):
            continue
        pt = Vector((x, -z))
        if any(inside_block(p, pt, 0.4) for p in blocks):
            continue
        y = height_at(x, z)
        if rng.random() < 0.4:
            skull(geo, (x, -z, y - 0.02), rng.uniform(0, 2 * math.pi), 0.95)
        else:
            for _ in range(rng.randint(1, 3)):
                b = rng.uniform(0, 2 * math.pi)
                ox, oz = rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3)
                ln = rng.uniform(0.15, 0.25)
                bone(geo, (x + ox - math.cos(b) * ln, -z + oz - math.sin(b) * ln, y + 0.03), (x + ox + math.cos(b) * ln, -z + oz + math.sin(b) * ln, y + 0.03))
        placed += 1


def cap_holes(plan, geo):
    """Låg over lukkede huller mellem mure, i murenes højde."""
    n = plan.n
    rows = {}
    for k in plan.holes:
        rows.setdefault(k // n, []).append(k % n)
    for j, cols in rows.items():
        cols.sort()
        start = prev = cols[0]
        for i in cols[1:] + [None]:
            if i is not None and i == prev + 1:
                prev = i
                continue
            a, b = plan.center(start, j), plan.center(prev, j)
            mid = (a + b) / 2
            near = [p for p in plan.walls if inside_block(p, mid, 1.0) or inside_block(p, a, 1.0)]
            top = max((p["y"] + p["sy"] for p in near), default=3.0)
            geo.box((mid.x, mid.y), (b.x - a.x) / 2 + FLOOD_CELL / 2 + 0.05, FLOOD_CELL / 2 + 0.05, top - 0.4, top - 0.05, "Sten")
            if i is not None:
                start = prev = i


# De ujævne flader og det, der er faldet ud af murene (kun den medtagne krypt).
FACES = Geo("Flader")
LITTER = []
VAULT = decay.Vault(LAYOUT) if WORN else None


def build_fase2():
    plan = Plan()
    blocks = [p for p in LAYOUT["props"] if p["kind"] == "block" and p.get("part") not in ("ceiling", "rubble")]
    if WORN:
        ground = Geo("Gulvflade")
        decay.floor(ground, plan, LAYOUT, height_at)
        tris = ground.tris()
        decay.weld(ground.build(collection("Gulv")))
    else:
        tris = fase2_floor(plan, collection("Gulv"))
    groups = {
        "Mure": Geo("Mure"),
        "Murpynt": Geo("Murpynt"),
        "Nicher": Geo("Nicher"),
        "Benhus": Geo("Benhus"),
        "Soejler": Geo("Soejler"),
        "Sten": Geo("Staaende_sten"),
        "Grave": Geo("Grave"),
        "Jern": Geo("Jern"),
        "Knogler": Geo("Knogler"),
        "Sod": Geo("Sod"),
        "Doere": Geo("Doere"),
        "Inventar": Geo("Inventar"),
        "Brokker": Geo("Brokker"),
        "Roedder": Geo("Roedder"),
    }
    furniture = {"desk": desk, "bench": bench, "shelf": shelf, "plaque": plaque}
    for p in blocks:
        part = p.get("part", "wall")
        if part in ("wall", "lintel"):
            wall_piece(groups["Mure"], groups["Murpynt"], plan, p)
        elif part == "niche":
            wall_piece(groups["Mure"], groups["Nicher"], plan, p)
        elif part == "bones":
            wall_piece(groups["Mure"], groups["Benhus"], plan, p)
        elif part == "pillar" and WORN:
            decay.pillar(groups["Soejler"], FACES, Vector((p["x"], -p["z"])), p["sx"] / 2, p["y"], p["sy"])
        elif part == "pillar":
            pillar(groups["Soejler"], p)
        elif part == "standing_stone":
            rough_stone(groups["Sten"], p)
        elif part == "altar_stone":
            rough_stone(groups["Sten"], p, cuts=2, amount=0.08, taper=0.95, tilt=0.0)
        elif part in ("sarcophagus", "sarcophagus_great"):
            sarcophagus(groups["Grave"], p, great=part == "sarcophagus_great")
        elif part == "bier":
            bier(groups["Grave"], p)
        elif part == "altar":
            altar(groups["Grave"], p)
        elif part in ("dais", "step"):
            prop_box(groups["Grave"], p, "Gulv", z1=p["sy"] - 0.08)
            prop_box(groups["Grave"], p, "Sten", z0=p["sy"] - 0.08, grow=0.04)
        elif part == "parapet":
            parapet(groups["Mure"], p)
        elif part == "bars":
            bars(groups["Jern"], p)
        elif part == "bone_pile":
            bone_pile(groups["Knogler"], p)
        elif part == "door":
            door(groups["Doere"], p)
        elif part in furniture:
            furniture[part](groups["Inventar"], p)
        else:
            prop_box(groups["Mure"], p, "Sten")
            log(f"ukendt del: {part}")
    for t in LAYOUT["props"]:
        if t["kind"] == "torch":
            if t.get("mount") == "wall":
                wall_torch(groups["Jern"], t, groups["Sod"])
            else:
                brazier(groups["Jern"], t)
    if WORN:
        vault, ribs, rubble = Geo("Hvaelv"), Geo("Ribber"), groups["Brokker"]
        VAULT.build(vault, ribs, groups["Roedder"])
        for p in LAYOUT["props"]:
            if p.get("part") == "rubble":
                decay.heap(rubble, FACES, p, height_at)
        decay.gravel(rubble, plan, height_at, blocks, inside_block, LITTER)
        roof = collection("Loft")
        for g in (vault, ribs):
            tris += g.tris()
            log(f"{g.name}: {g.tris()} trekanter")
            ob = g.build(roof)
            if g is vault:
                decay.weld(ob)
        tris += FACES.tris()
        log(f"{FACES.name}: {FACES.tris()} trekanter")
        decay.weld(FACES.build(collection("Krypt")))
    else:
        cap_holes(plan, groups["Mure"])
    floor_litter(plan, groups["Knogler"], blocks)
    col = collection("Krypt")
    for g in groups.values():
        if g.tris() == 0:
            continue
        g.build(col)
        log(f"{g.name}: {g.tris()} trekanter")
        tris += g.tris()
    log(f"i alt {tris} trekanter")
    if WORN:
        baked = [o for name in ("Gulv", "Krypt", "Loft") for o in bpy.data.collections[name].objects if o.name != "Sod"]
        for ob in baked:
            if ob.name.split(".")[0] in ("Mure", "Grave", "Staaende_sten"):
                decay.split_long(ob)
        decay.bake_vertex_light(baked, LAYOUT, int(arg("--ao", "24")))
        log("skygge og snavs er bagt")
    # Lys til skærmbillederne (spillet tænder sine egne).
    lights = collection("Lys (kun billeder)")
    for i, t in enumerate(LAYOUT["props"]):
        if t["kind"] == "torch" and t["lit"]:
            li = bpy.data.lights.new(f"Fakkel_{i}", "POINT")
            li.energy = 450 if t.get("mount") != "wall" else 250
            li.color = (1.0, 0.7, 0.45)
            li.shadow_soft_size = 0.3
            ob = bpy.data.objects.new(f"Fakkel_{i}", li)
            if t.get("mount") == "wall":
                fl = LAYOUT["wallTorch"]["flame"]
                g = Geo(f"Flamme_{i}")
                r = t["rotY"]
                g.blob((0, 0, 0), (0.08, 0.08, 0.22), 8, 5, "Lys")
                fo = g.build(lights)
                fo.location = to_blender(t["x"] + math.sin(r) * fl["z"], t["y"] + fl["y"] + 0.17, t["z"] + math.cos(r) * fl["z"])
            if t.get("mount") == "wall":
                f = LAYOUT["wallTorch"]["flame"]
                ob.location = to_blender(t["x"] + math.sin(t["rotY"]) * (f["z"] + 0.35), t["y"] + f["y"] + 0.3, t["z"] + math.cos(t["rotY"]) * (f["z"] + 0.35))
            else:
                ob.location = to_blender(t["x"], t["y"] + 1.9, t["z"])
            lights.objects.link(ob)


def render(prefix):
    """Skærmbilleder med Cycles (kører også uden grafikkort)."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = int(arg("--samples", "24"))
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    world = sc.world or bpy.data.worlds.new("Verden")
    sc.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.05, 0.05, 0.06, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 1.0
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 2.2
    sun.data.angle = math.radians(20)
    sun.rotation_euler = (math.radians(40), math.radians(15), math.radians(30))
    sc.collection.objects.link(sun)
    cam_data = bpy.data.cameras.new("Kamera")
    cam = bpy.data.objects.new("Kamera", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam

    def look(loc, target):
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()

    roof = bpy.data.collections.get("Loft")
    if roof:
        roof.hide_render = True
    # Plan set ovenfra (nord opad).
    sc.render.resolution_x, sc.render.resolution_y = 1400, 1400
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = LAYOUT["size"] - 4
    cam.location = Vector((0, 0, 80))
    # Nord (spillets +z, Blenders -Y) opad i billedet.
    cam.rotation_euler = (0, 0, math.pi)
    sc.render.filepath = prefix + "_plan.png"
    if not arg("--views") or "plan" in arg("--views").split(","):
        bpy.ops.render.render(write_still=True)

    # Fugleperspektiv fra sydøst og sydvest.
    cam_data.type = "PERSP"
    cam_data.lens = 30
    sc.render.resolution_x, sc.render.resolution_y = 1600, 1000
    views = [
        ("fugl", Vector((70, 95, 75)), Vector((0, 0, -4))),
        ("kulen", Vector((60, 25, 18)), Vector((36, -4, -6))),
        ("sydvest", Vector((-70, 85, 60)), Vector((-20, 10, -3))),
    ]
    if FASE >= 2:
        # Nærbilleder i spillets kamerahøjde (Blender-koordinater).
        views = views[:1] + [
            ("indgang", Vector((0, 60, 7)), Vector((0, 42, -2))),
            ("hallen", Vector((7, 9, 9)), Vector((0, -12, -3))),
            ("benhuset", Vector((-50, 25, 6)), Vector((-57, 34, -2))),
            ("nicher", Vector((-15, 33, 4)), Vector((-34, 33, -2.5))),
            ("fangekaelder", Vector((27, 31, 5)), Vector((31, 40, -3))),
            ("kapellet", Vector((-27, -12, 7)), Vector((-42, -12, -2))),
            ("kulen", Vector((25, 11, 6)), Vector((40, -3, -7))),
            ("kongen", Vector((0, -49, 9)), Vector((0, -60, -2))),
            ("fakkel", Vector((-10.6, 27.2, 0.2)), Vector((-12, 25.0, -0.7))),
            ("fakler", Vector((-2, 34, 1.5)), Vector((-12, 25.5, -1.0))),
            ("doeren", Vector((2.5, -40, 0.5)), Vector((0, -47.6, -1.2))),
        ]
        if ZONE == "catacombs":
            at = lambda x, y, z, tx, ty, tz: (to_blender(x, y, z), to_blender(tx, ty, tz))
            views = [
                ("fugl", Vector((110, 120, 105)), Vector((8, 12, -4))),
                # Spillets kamera: et stykke bag og over figuren, under hvælvets fod.
                ("forkammer", *at(1, 4.2, -92, -1, 1.5, -74)),
                ("stenkreds", *at(1, 0.6, -54.5, -1, -2.6, -40)),
                ("nicher", *at(17.5, -0.6, -45, 40, -2.2, -45)),
                ("benhuset", *at(61.3, 0.4, -46.5, 80, -2.2, -45)),
                ("bodskaelder", *at(55, 0.6, -16, 33, -2.6, -5)),
                ("kulen", *at(19, 0.8, -15, -4, -6.5, 6)),
                ("kapellet", *at(-33.5, -4.6, 4.5, -55, -6.6, 2)),
                ("hallen", *at(-42, -4.4, 27.5, -47, -6.4, 52)),
                ("gravhoej", *at(-13.5, -4.3, 43.5, 14, -6.4, 46)),
                ("hul", *at(-3.5, 3.8, -80, -6.5, 3.6, -74)),
                ("mur", *at(5, -1.6, -40, 14, -1.8, -33)),
            ]
        sc.render.resolution_x, sc.render.resolution_y = 1200, 750
        sun.data.energy = 0.8
    if WORN:
        # Spillets bløde grundlys; solen når ikke ned under hvælvene.
        sun.data.energy = 0.0
        sc.cycles.use_fast_gi, sc.cycles.fast_gi_method = True, "ADD"
        world.light_settings.ao_factor, world.light_settings.distance = 1.0, 30.0
        world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.20, 0.22, 0.30, 1)
    only = arg("--views")
    for name, loc, target in views:
        if only and name not in only.split(","):
            continue
        if roof:
            roof.hide_render = name == "fugl"
            sc.view_settings.exposure = 0.0 if name == "fugl" else float(arg("--lys", "1.3"))
        look(loc, target)
        sc.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.objects.remove(sun, do_unlink=True)


def export_glb():
    """Eksportér modellen (fase 3). glTF vender Blenders (x, -z, y) tilbage til spillets (x, y, z)."""
    out = os.path.join(ART, f"{ZONE}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for name in ("Gulv", "Krypt", "Loft") if WORN else ("Gulv", "Krypt"):
        for ob in bpy.data.collections[name].objects:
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
        **({"export_vertex_color": "ACTIVE", "export_all_vertex_colors": False} if WORN else {}),
    )
    log(f"eksporteret: {out} ({os.path.getsize(out) / 1e6:.1f} MB)")


def main():
    # --scene F: gem den færdige scene i F, eller brug den igen, hvis den findes (til flere billeder).
    scene_file = arg("--scene")
    if scene_file and os.path.exists(scene_file):
        bpy.ops.wm.open_mainfile(filepath=scene_file)
        render(RENDER)
        return
    clear_scene()
    if FASE == 1:
        build_floor()
        build_blocks()
        build_torches()
    else:
        build_fase2()
    if scene_file:
        bpy.ops.wm.save_as_mainfile(filepath=scene_file, copy=True)
    if RENDER:
        render(RENDER)
    if SAVE:
        out = os.path.join(ART, f"{ZONE}.blend")
        # Teksturerne gemmes med relative stier, så filen kan åbnes på andre maskiner.
        bpy.ops.wm.save_as_mainfile(filepath=out, relative_remap=True)
        for im in bpy.data.images:
            if im.filepath and not im.filepath.startswith("//"):
                im.filepath = bpy.path.relpath(im.filepath)
        bpy.ops.wm.save_mainfile(filepath=out)
        log(f"gemt: {out}")
    if "--export" in ARGV:
        export_glb()


main()

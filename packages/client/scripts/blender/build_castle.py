"""Bygger Vampyrfyrstens slot (én etage ad gangen) i Blender ud fra layoutet i spillet.

Layoutet (rum, døre, trapper) står i packages/shared/src/world/castle.ts, og
murene (kasserne, som kollisionen bruger) genereres i castleWalls.ts. Skriv
det som JSON først, og kør så scriptet fra repoets rod:

    pnpm --filter @onlinerpg/client castle-layout
    blender -b -P packages/client/scripts/blender/build_castle.py

Fangekælderen (eget inventar, døre og udsmykning):

    pnpm --filter @onlinerpg/client castle-layout dungeon
    blender -b -P packages/client/scripts/blender/build_castle.py -- --etage dungeon

Valgfrit efter "--":
    --etage E     etagen (standard ground); læser art/castle/castle_E_layout.json
    --fase 1      grov form: gulv pr. rum (farvet efter rummets kind) og
                  kasserne som klodser farvet efter `part`
    --fase 2      detaljer og materialer (standard): byggesættet (moduler i
                  origo, instanceret i kasserne fra layoutet), huggede mure med
                  sokkel, pilastre og buer, gulve pr. rum, trapperne og
                  udsmykningen; teksturer fra Poly Haven (CC0) i
                  art/crypt/textures
    --render F    gem skærmbilleder (F_plan.png, F_vestibulen.png, ...)
    --views A,B   kun disse billeder
    --no-save     gem ikke .blend-filen (castle.blend for stueetagen, ellers
                  castle_E.blend)
    --export      eksportér etagen (ikke lysene) til art/castle/castle_E.glb; pak
                  den bagefter med
                      pnpm --filter @onlinerpg/client realistic-castle

Koordinater som i krypten: spillets (x, y, z) med y op og z mod nord bliver
Blenders (x, -z, y), som glTF-eksporten vender tilbage. x er mod vest.
Layoutet er sandheden: scriptet flytter aldrig et rum eller en mur.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector, noise

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


FASE = int(arg("--fase", "2"))
ETAGE = arg("--etage", "ground")
RENDER = arg("--render")
SAVE = "--no-save" not in ARGV


def repo_dir():
    d = os.path.dirname(os.path.abspath(__file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


ART = os.path.join(repo_dir(), "packages", "client", "art", "castle")
LAYOUT = json.load(open(os.path.join(ART, f"castle_{ETAGE}_layout.json"), encoding="utf-8"))
CEIL = LAYOUT["ceiling"]
ROOMS = {r["id"]: r for r in LAYOUT["rooms"]}


def log(msg):
    print(f"[slot] {msg}", flush=True)


def to_blender(x, y, z):
    return Vector((x, -z, y))


# Farver til den grove form: kasserne efter `part`, gulvene efter rummets `kind`.
PART_COLORS = {
    "wall": (0.42, 0.40, 0.37),
    "wall_upper": (0.36, 0.34, 0.32),
    "lintel": (0.28, 0.26, 0.24),
    "portcullis": (0.20, 0.18, 0.17),
    "secret_door": (0.40, 0.30, 0.20),
    "torch": (1.0, 0.45, 0.10),
    "stair": (0.60, 0.56, 0.48),
    "stair_up": (0.60, 0.56, 0.48),
    "stair_down": (0.60, 0.56, 0.48),
    # Sten
    "pillar": (0.55, 0.53, 0.48),
    "statue": (0.62, 0.62, 0.60),
    "altar": (0.50, 0.16, 0.16),
    "sarcophagus": (0.46, 0.50, 0.56),
    "sarcophagus_great": (0.34, 0.42, 0.60),
    "sarcophagus_open": (0.62, 0.40, 0.62),
    # Træ
    "table": (0.45, 0.27, 0.12),
    "bench": (0.55, 0.36, 0.18),
    "bed": (0.52, 0.36, 0.30),
    "cot": (0.62, 0.50, 0.28),
    "shelf": (0.36, 0.22, 0.10),
    "chest": (0.70, 0.48, 0.12),
    "barrel": (0.58, 0.32, 0.10),
    "cask_rack": (0.48, 0.20, 0.10),
    "bucket": (0.30, 0.36, 0.40),
    "throne": (0.55, 0.10, 0.28),
    # Jern og pinsler
    "rack": (0.30, 0.38, 0.50),
    "iron_maiden": (0.20, 0.30, 0.42),
    "cage": (0.14, 0.40, 0.46),
    "wheel": (0.62, 0.34, 0.08),
    "torture_rack": (0.66, 0.16, 0.08),
    "dissection_table": (0.34, 0.60, 0.52),
    "brazier": (0.95, 0.40, 0.05),
    "blood_vat": (0.50, 0.02, 0.03),
    # Knogler
    "bones": (0.82, 0.78, 0.62),
    "bone_pile": (0.82, 0.78, 0.62),
    "bone_pillar": (0.90, 0.86, 0.70),
}
# Dele uden farve her (fx nyt inventar) bliver grå klodser.
KIND_COLORS = {
    "hall": (0.30, 0.10, 0.10),
    "corridor": (0.22, 0.20, 0.26),
    "chamber": (0.24, 0.17, 0.11),
    "workshop": (0.30, 0.22, 0.10),
    "stair": (0.25, 0.25, 0.25),
    "secret": (0.16, 0.10, 0.20),
    "cell": (0.18, 0.18, 0.16),
    "courtyard": (0.12, 0.30, 0.10),
}


def material(name, color):
    mat = bpy.data.materials.get("C_" + name)
    if mat:
        return mat
    mat = bpy.data.materials.new("C_" + name)
    mat.diffuse_color = (*color, 1.0)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Roughness"].default_value = 0.9
    if name == "torch":
        bsdf.inputs["Emission Color"].default_value = (*color, 1.0)
        bsdf.inputs["Emission Strength"].default_value = 4.0
    return mat


def part_mat(part):
    return material(part, PART_COLORS.get(part, (0.5, 0.5, 0.5)))


def clear_scene():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for c in list(bpy.data.collections):
        bpy.data.collections.remove(c)


def collection(name):
    col = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if col.name not in bpy.context.scene.collection.children:
        bpy.context.scene.collection.children.link(col)
    return col


def box_object(name, center_game, sx, sy, sz, mat, col, rot_y=0.0):
    """En kasse med foden i center_game (spillets x, y, z) og målene sx, sy (højde), sz."""
    hx, hz = sx / 2, sz / 2
    corners = [(-hx, -hz), (hx, -hz), (hx, hz), (-hx, hz)]
    verts = [(cx, -cz, y) for y in (0, sy) for cx, cz in corners]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    ob.location = to_blender(*center_game)
    ob.rotation_euler = (0, 0, rot_y)
    col.objects.link(ob)
    return ob


# ---------------------------------------------------------------------------
# Fase 1: grov form
# ---------------------------------------------------------------------------

# Kloakrenden: samme tal som DUNGEON_CHANNEL i packages/shared/src/world/castleWalls.ts (spillets x og z).
CHANNEL = {"x0": -36, "x1": -6, "z0": -48, "z1": -42, "depth": 0.3}
CHANNEL_SLOPE = 2  # skråningens bredde, ét felt i terrænets 2 m-gitter
CHANNEL_ROOM = "dungeon_sewer"


def channel_height(x, z):
    """dungeonHeight i castleWalls.ts."""
    c = CHANNEL
    if x <= c["x0"] or x >= c["x1"] or z <= c["z0"] or z >= c["z1"]:
        return 0.0
    fx = min(1, (x - c["x0"]) / CHANNEL_SLOPE, (c["x1"] - x) / CHANNEL_SLOPE)
    fz = min(1, (z - c["z0"]) / CHANNEL_SLOPE, (c["z1"] - z) / CHANNEL_SLOPE)
    return -c["depth"] * min(fx, fz)


def channel_floor(r, mat, col):
    """Kloakkens gulv med renden: fladt udenom, skråninger på 2 m og en flad bund."""
    c, s = CHANNEL, CHANNEL_SLOPE
    xs = [r["x0"], c["x0"], c["x0"] + s, c["x1"] - s, c["x1"], r["x1"]]
    zs = [r["z0"], c["z0"], c["z0"] + s, c["z1"] - s, c["z1"], r["z1"]]
    n = len(xs)
    verts = [to_blender(x, channel_height(x, z), z) for z in zs for x in xs]
    faces, mats = [], []
    for j in range(n - 1):
        for i in range(n - 1):
            # Rundt set ovenfra, så fladen vender op (z er spejlet i Blender).
            q = [j * n + i, (j + 1) * n + i, (j + 1) * n + i + 1, j * n + i + 1]
            if i in (1, 3) and j in (1, 3):
                # Hjørnet knækker fra rendens yderste hjørne ind til bundens hjørne.
                parts = [(q[0], q[1], q[2]), (q[0], q[2], q[3])] if i == j else [(q[1], q[2], q[3]), (q[1], q[3], q[0])]
            else:
                parts = [tuple(q)]
            faces += parts
            mats += [1 if 1 <= i <= 3 and 1 <= j <= 3 else 0] * len(parts)
    me = bpy.data.meshes.new(f"Gulv_{r['id']}")
    me.from_pydata(verts, [], faces)
    me.materials.append(mat)
    me.materials.append(material("kloakrende", (0.10, 0.22, 0.10)))
    me.polygons.foreach_set("material_index", mats)
    ob = bpy.data.objects.new(f"Gulv_{r['id']}", me)
    col.objects.link(ob)
    return ob


def build_floors():
    """Ét gulv pr. rum, farvet efter rummets kind (haven grøn)."""
    col = collection("Gulv")
    for r in LAYOUT["rooms"]:
        mat = material("gulv_" + r["kind"], KIND_COLORS.get(r["kind"], (0.3, 0.3, 0.3)))
        sx, sz = r["x1"] - r["x0"], r["z1"] - r["z0"]
        if r["id"] == CHANNEL_ROOM:
            ob = channel_floor(r, mat, col)
        else:
            ob = box_object(f"Gulv_{r['id']}", ((r["x0"] + r["x1"]) / 2, -0.2, (r["z0"] + r["z1"]) / 2), sx, 0.2, sz, mat, col)
        ob["room"] = r["id"]
    log(f"{len(LAYOUT['rooms'])} gulve")


def block_stair(name, p, col, n=10):
    """Trappen op mod nord som grove trin inde i sin kasse, så man kan se retningen (kollisionen er hele kassen)."""
    run = p["sz"] / n
    for i in range(n):
        z = p["z"] - p["sz"] / 2 + (i + 0.5) * run
        box_object(f"{name}_{i}", (p["x"], p["y"], z), p["sx"], p["sy"] * (i + 1) / n, run, part_mat("stair_up"), col)


def build_blocks():
    """Hver kasse fra layoutet som en klods (kollisionen; kun trappen op er delt i trin)."""
    col = collection("Klodser")
    count = 0
    for i, p in enumerate(LAYOUT["props"]):
        # Loftpladerne er kun kollision for kameraet; som klodser ville de skjule rummene.
        if p["kind"] != "block" or p.get("part") == "ceiling":
            continue
        part = p.get("part", "wall")
        # Mure, der mødes i hjørner, overlapper; lidt forskel i højden undgår dobbelte flader.
        sy = p["sy"] + (0.03 if p["sx"] > p["sz"] else 0.0)
        sx, sz = p["sx"], p["sz"]
        if part == "stair_up":
            block_stair(f"{part}_{i}", p, col)
            count += 1
            continue
        if part == "wall":
            # Murens ende ligger i plan med den mur, den støder op til, og bliver sort i Cycles: 1 mm kortere i enderne.
            sx, sz = (sx - 0.002, sz) if sx > sz else (sx, sz - 0.002)
        box_object(f"{part}_{i}", (p["x"], p["y"], p["z"]), sx, sy, sz, part_mat(part), col, p["rotY"])
        count += 1
    log(f"{count} klodser")


def double_height_walls():
    """Rum med dobbelt loftshøjde (Gildesalen) får en ekstra murkrans fra loftet op til 2 × loftshøjden.

    Det er kun grafik: kollisionen går til loftet, og ingen kan nå højere op.
    """
    col = collection("Klodser")
    T = 1.2
    for r in LAYOUT["rooms"]:
        if not r.get("doubleHeight"):
            continue
        x0, x1, z0, z1 = r["x0"], r["x1"], r["z0"], r["z1"]
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        for name, c, sx, sz in (
            ("s", (cx, CEIL, z0), x1 - x0 + T, T),
            ("n", (cx, CEIL, z1), x1 - x0 + T, T),
            ("o", (x0, CEIL, cz), T, z1 - z0 - T),
            ("v", (x1, CEIL, cz), T, z1 - z0 - T),
        ):
            box_object(f"wall_upper_{r['id']}_{name}", c, sx, CEIL, sz, part_mat("wall_upper"), col)


def build_torches():
    """Vægfaklerne som små gloende pinde (lysene eksporteres ikke)."""
    col = collection("Fakler")
    wt = LAYOUT["wallTorch"]
    for i, p in enumerate(LAYOUT["props"]):
        if p["kind"] != "torch":
            continue
        # Faklen sidder på muren og peger ud fra den (lokal +z drejet med rotY).
        fz = wt["flame"]["z"]
        dx, dz = math.sin(p["rotY"]) * fz, math.cos(p["rotY"]) * fz
        box_object(f"Fakkel_{i}", (p["x"] + dx, wt["bracket"], p["z"] + dz), 0.15, wt["flame"]["y"] - wt["bracket"], 0.15, part_mat("torch"), col)


# ---------------------------------------------------------------------------
# Fase 2: byggesæt, detaljer og materialer
# ---------------------------------------------------------------------------

TEX_DIR = os.path.join(repo_dir(), "packages", "client", "art", "crypt", "textures")
# Materiale: (Poly Haven-tekstur (CC0), meter pr. gentagelse)
TEXTURED = {
    "Sten": ("castle_wall_slates", 2.6),
    "Gulv": ("monastery_stone_floor", 3.0),
    "Mos": ("rock_pitted_mossy", 3.0),
    "Jern": ("rust_coarse_01", 0.9),
    "Trae": ("medieval_wood", 2.4),
    # Huggede kvadre (sokler, gesimser, søjler, sarkofager): samme sten som muren, i mindre skala.
    "Kalk": ("castle_wall_slates", 1.3),
}
# Materiale: (farve, ruhed, metal, glød)
PLAIN = {
    "Statue": ((0.17, 0.17, 0.165), 0.9, 0.0, 0.0),
    "Stof": ((0.26, 0.02, 0.025), 0.95, 0.0, 0.0),
    "SortStof": ((0.035, 0.02, 0.04), 0.95, 0.0, 0.0),
    "Lin": ((0.34, 0.30, 0.22), 1.0, 0.0, 0.0),
    "Guld": ((0.55, 0.40, 0.16), 0.35, 1.0, 0.0),
    "Lys": ((1.0, 0.62, 0.25), 0.5, 0.0, 6.0),
    "Glod": ((1.0, 0.28, 0.05), 0.8, 0.0, 3.0),
    "Beg": ((0.03, 0.025, 0.022), 0.6, 0.0, 0.0),
    "Blod": ((0.16, 0.005, 0.005), 0.15, 0.0, 0.0),
    "Spejl": ((0.05, 0.055, 0.06), 0.06, 1.0, 0.0),
    "Maaneglas": ((0.12, 0.16, 0.26), 0.1, 0.0, 0.5),
    "Doedt": ((0.07, 0.06, 0.05), 0.95, 0.0, 0.0),
    "Rose": ((0.06, 0.0, 0.01), 0.6, 0.0, 0.0),
    "Papir": ((0.55, 0.50, 0.38), 0.9, 0.0, 0.0),
    "Bog1": ((0.22, 0.05, 0.03), 0.7, 0.0, 0.0),
    "Bog2": ((0.05, 0.11, 0.06), 0.7, 0.0, 0.0),
    "Bog3": ((0.18, 0.12, 0.06), 0.7, 0.0, 0.0),
    "Glas": ((0.10, 0.14, 0.10), 0.1, 0.0, 0.0),
    # Fangekælderen
    "Halm": ((0.34, 0.25, 0.10), 1.0, 0.0, 0.0),
    "Reb": ((0.28, 0.21, 0.12), 1.0, 0.0, 0.0),
    "Laeder": ((0.11, 0.055, 0.03), 0.7, 0.0, 0.0),
    "Hud": ((0.36, 0.29, 0.25), 0.6, 0.0, 0.0),
    "Pels": ((0.055, 0.045, 0.04), 0.95, 0.0, 0.0),
    "Ler": ((0.24, 0.13, 0.08), 0.8, 0.0, 0.0),
    "Knoglemuld": ((0.13, 0.105, 0.07), 1.0, 0.0, 0.0),
    "Blodglas": ((0.13, 0.004, 0.006), 0.08, 0.0, 0.0),
    "Sprit": ((0.26, 0.24, 0.10), 0.1, 0.0, 0.0),
    "Slim": ((0.030, 0.045, 0.014), 0.08, 0.0, 0.0),
    "Moerke": ((0.0015, 0.0015, 0.0015), 1.0, 0.0, 0.0),
    "Pyt": ((0.11, 0.085, 0.065), 0.22, 0.0, 0.0),  # våd sten: spillet har intet at spejle, så en mørk pyt ligner et hul
}
TILE = {k: v[1] for k, v in TEXTURED.items()}
TILE["Marmor"] = 2.4
TILE["Statuesten"] = 0.9
# Hvor meget støj (pletter, snavs, striber, udblomstring) hver tekstur får; murene mest.
NOISE = {"castle_wall_slates": 1.0, "monastery_stone_floor": 0.6, "rock_pitted_mossy": 0.5, "medieval_wood": 0.4}
TILE["Maleri"] = 1.0
TILE["Knogle"] = 0.6

# Gulv pr. rum (efter id, ellers efter kind).
FLOOR_BY_ROOM = {
    "ground_vestibule": "Marmor",
    "ground_mirrors": "Marmor",
    "ground_garden": "Mos",
    "ground_mausoleum": "Gulv",
    "ground_forbidden": "Gulv",
    "dungeon_blood": "Gulv",
    "dungeon_wine": "Gulv",
    "dungeon_tombs": "Marmor",
}
FLOOR_BY_KIND = {"hall": "Gulv", "corridor": "Gulv", "chamber": "Trae", "workshop": "Gulv", "courtyard": "Mos"}

DOOR_H = 3.6  # castleWalls.ts: højden under overliggeren
T = 1.2  # castleWalls.ts: murens tykkelse
HALF = T / 2
CORE = 0.52  # murens flade ligger 8 cm inde; søjler, sokkel og gesims står ude i kollisionens flade
rng = random.Random(1347)


def marble_image():
    """Ternet marmor (sort og hvidgrå) med årer: 2 × 2 felter, så ét billede gentages hver 2,4 m."""
    import numpy as np

    img = bpy.data.images.get("Marmor")
    if img:
        return img
    n = 512
    r = np.random.default_rng(1347)
    yy, xx = np.mgrid[0:n, 0:n] / n
    # Årer: forvrænget sinus af lav-frekvent støj.
    base = np.zeros((n, n))
    for k in range(4):
        f = 2 ** k
        ph = r.uniform(0, 6.28, 2)
        base += np.sin((xx * 3 + yy * 5) * f * 3.1 + ph[0] + np.sin(yy * f * 7 + ph[1]) * 1.5) / f
    veins = np.exp(-np.abs(np.sin(base * 2.2)) * 9)
    cell = ((xx * 2).astype(int) + (yy * 2).astype(int)) % 2
    light = np.array([0.62, 0.60, 0.56])
    dark = np.array([0.07, 0.065, 0.06])
    col = np.where(cell[..., None] == 0, light, dark)
    vein_col = np.where(cell[..., None] == 0, np.array([0.30, 0.29, 0.28]), np.array([0.32, 0.30, 0.27]))
    col = col * (1 - veins[..., None] * 0.7) + vein_col * veins[..., None] * 0.7
    # Fuger mellem felterne.
    edge = (np.minimum((xx * 2) % 1, 1 - (xx * 2) % 1) < 0.004) | (np.minimum((yy * 2) % 1, 1 - (yy * 2) % 1) < 0.004)
    col[edge] = 0.05
    rgba = np.concatenate([col, np.ones((n, n, 1))], axis=2).astype(np.float32)
    img = bpy.data.images.new("Marmor", n, n, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def painting_image():
    """Fire mørke portrætter af fyrstens forfædre (2 × 2 i ét billede)."""
    import numpy as np

    img = bpy.data.images.get("Maleri")
    if img:
        return img
    w, h = 512, 512
    r = np.random.default_rng(7)
    out = np.zeros((h, w, 3))
    for q in range(4):
        qx, qy = (q % 2) * 256, (q // 2) * 256
        yy, xx = np.mgrid[0:256, 0:256] / 256.0
        bg = np.array([0.10, 0.06, 0.035]) * (1.2 - 0.6 * np.hypot(xx - 0.5, yy - 0.6))[..., None]
        tint = r.uniform(0.7, 1.2, 3)
        # Skuldre og krop (mørk kappe), hoved (blegt ansigt), øjne der stirrer.
        body = ((xx - 0.5) ** 2 / 0.16 + (yy - 0.05) ** 2 / 0.12) < 1
        head = ((xx - 0.5) ** 2 / 0.012 + (yy - 0.55) ** 2 / 0.022) < 1
        hair = ((xx - 0.5) ** 2 / 0.016 + (yy - 0.62) ** 2 / 0.02) < 1
        col = bg.copy()
        col[body] = np.array([0.05, 0.02, 0.03]) * tint
        col[hair & ~head] = np.array([0.03, 0.025, 0.02])
        col[head] = np.array([0.55, 0.47, 0.40]) * (1.05 - 0.5 * (xx[head] - 0.45))[:, None]
        for ex in (0.465, 0.535):
            eye = ((xx - ex) ** 2 + (yy - 0.57) ** 2) < 0.00012
            col[eye] = np.array([0.5, 0.04, 0.03])
        out[qy:qy + 256, qx:qx + 256] = col
    noise_ = r.normal(0, 0.012, (h, w, 1))
    rgba = np.concatenate([np.clip(out + noise_, 0, 1), np.ones((h, w, 1))], axis=2).astype(np.float32)
    img = bpy.data.images.new("Maleri", w, h, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def periodic_noise(n, rng, beta, aniso=(1.0, 1.0)):
    """Støj, der gentager sig sømløst (tilfældige faser i frekvensrummet); middel 0, spredning 1.

    `beta` styrer, hvor grov den er (større = større pletter); `aniso` strækker den (fx lodrette striber).
    """
    import numpy as np

    ky = np.fft.fftfreq(n)[:, None] * aniso[1]
    kx = np.fft.fftfreq(n)[None, :] * aniso[0]
    k = np.sqrt(kx * kx + ky * ky)
    k[0, 0] = 1.0
    amp = 1.0 / k ** beta
    amp[0, 0] = 0.0
    spec = (rng.normal(size=(n, n)) + 1j * rng.normal(size=(n, n))) * amp
    f = np.fft.ifft2(spec).real
    return (f - f.mean()) / (f.std() + 1e-9)


def noisy_diffuse(tid):
    """Poly Havens farvetekstur med ekstra støj: lyse og mørke pletter, snavs, lodrette løbestriber og
    udblomstring (salpeter). Støjen gentager sig sømløst, så teksturen stadig kan flises."""
    import numpy as np

    name = f"{tid}_stoej"
    img = bpy.data.images.get(name)
    if img:
        return img
    src = bpy.data.images.load(os.path.join(TEX_DIR, f"{tid}_diff_1k.jpg"), check_existing=True)
    n = src.size[0]
    px = np.empty(n * n * 4, dtype=np.float32)
    src.pixels.foreach_get(px)
    col = px.reshape(n, n, 4)[..., :3].astype(np.float64)
    k = NOISE[tid]
    rng = np.random.default_rng(sum(map(ord, tid)))
    big = periodic_noise(n, rng, 2.4)
    mid = periodic_noise(n, rng, 1.6)
    fine = periodic_noise(n, rng, 0.9)
    dirt = periodic_noise(n, rng, 1.3)
    streak = periodic_noise(n, rng, 1.8, aniso=(1.0, 7.0))
    salt = periodic_noise(n, rng, 1.4)
    # Den grove variation holdes lav, fordi teksturen gentager sig hver 1-3 m; den store variation (fugt, sod,
    # pletter over flere meter) ligger i vertex-farverne, der ikke gentager sig.
    factor = 1 + k * (0.05 * big + 0.09 * mid + 0.09 * fine)
    grime = np.clip((dirt - 1.2) / 1.0, 0, 1) * k
    run = np.clip(streak - 0.6, 0, 1.5) / 1.5 * k
    bloom = np.clip((salt - 1.6) / 0.8, 0, 1) * k
    col = col * factor[..., None]
    col = col * (1 - 0.5 * grime[..., None]) + np.array([0.06, 0.055, 0.04]) * 0.5 * grime[..., None]
    col = col * (1 - 0.35 * run[..., None])
    col = col * (1 - 0.6 * bloom[..., None]) + np.array([0.62, 0.61, 0.56]) * 0.6 * bloom[..., None]
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((n, n, 1))], axis=2).astype(np.float32)
    img = bpy.data.images.new(name, n, n, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def statue_stone_image():
    """Forvitret statuesten: grå kalksten med mørke porer, lyse årer og lav (512 px, sømløs)."""
    import numpy as np

    img = bpy.data.images.get("Statuesten")
    if img:
        return img
    n = 512
    rng = np.random.default_rng(1349)
    base = np.array([0.34, 0.33, 0.31])
    big = periodic_noise(n, rng, 2.2)
    fine = periodic_noise(n, rng, 0.7)
    pores = periodic_noise(n, rng, 0.3)
    lichen = periodic_noise(n, rng, 1.8)
    col = base * (1 + 0.16 * big + 0.08 * fine)[..., None]
    col = col * (1 - 0.45 * np.clip(pores - 1.8, 0, 1))[..., None]
    lk = np.clip((lichen - 1.3) / 0.7, 0, 1)[..., None]
    col = col * (1 - 0.5 * lk) + np.array([0.20, 0.22, 0.14]) * 0.5 * lk
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((n, n, 1))], axis=2).astype(np.float32)
    img = bpy.data.images.new("Statuesten", n, n, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def bone_image():
    """Gammel knogle: gulbrun med mørke pletter (256 px, sømløs)."""
    import numpy as np

    img = bpy.data.images.get("Knogle")
    if img:
        return img
    n = 256
    r = np.random.default_rng(1351)
    big, fine, dirt = periodic_noise(n, r, 1.8), periodic_noise(n, r, 0.7), periodic_noise(n, r, 1.3)
    col = np.array([0.56, 0.48, 0.34]) * (1 + 0.10 * big + 0.07 * fine)[..., None]
    k = np.clip((dirt - 0.5) / 1.5, 0, 1)[..., None]
    col = col * (1 - 0.6 * k) + np.array([0.20, 0.13, 0.07]) * 0.6 * k
    rgba = np.concatenate([np.clip(col, 0, 1), np.ones((n, n, 1))], axis=2).astype(np.float32)
    img = bpy.data.images.new("Knogle", n, n, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    img.pack()
    return img


def tex_material(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    if name in TEXTURED:
        tid = TEXTURED[name][0]

        def img(kind, color):
            node = nt.nodes.new("ShaderNodeTexImage")
            node.image = bpy.data.images.load(os.path.join(TEX_DIR, f"{tid}_{kind}_1k.jpg"), check_existing=True)
            if not color:
                node.image.colorspace_settings.name = "Non-Color"
            return node

        if tid in NOISE:
            diff = nt.nodes.new("ShaderNodeTexImage")
            diff.image = noisy_diffuse(tid)
        else:
            diff = img("diff", True)
        nt.links.new(diff.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(img("rough", False).outputs["Color"], bsdf.inputs["Roughness"])
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nt.links.new(img("nor_gl", False).outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
        if name == "Jern":
            bsdf.inputs["Metallic"].default_value = 0.6
        mat.diffuse_color = (0.4, 0.38, 0.35, 1)
    elif name in ("Marmor", "Maleri", "Statuesten", "Knogle"):
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = {"Marmor": marble_image, "Maleri": painting_image, "Statuesten": statue_stone_image, "Knogle": bone_image}[name]()
        nt.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
        bsdf.inputs["Roughness"].default_value = {"Marmor": 0.5, "Maleri": 0.8, "Statuesten": 0.9, "Knogle": 0.75}[name]
    else:
        color, rough, metal, glow = PLAIN[name]
        bsdf.inputs["Base Color"].default_value = (*color, 1)
        bsdf.inputs["Roughness"].default_value = rough
        bsdf.inputs["Metallic"].default_value = metal
        if glow:
            bsdf.inputs["Emission Color"].default_value = (*color, 1)
            bsdf.inputs["Emission Strength"].default_value = glow
        mat.diffuse_color = (*color, 1)
    return mat


class Geo:
    """Samler polygoner (Blender-koordinater) til ét mesh: verden for de unikke dele, lokalt for byggesættet."""

    def __init__(self, name, vcol=None):
        self.name = name
        self.v, self.f, self.mat, self.smooth, self.uvs = [], [], [], [], []
        # Glatte flader deler hjørner (ellers ser de kantede ud trods glat skygge).
        self.shared = {}
        # vcol(punkt, materiale) -> (r, g, b): snavs og fugt pr. hjørne (ganges på farven i spillet).
        self.vcol = vcol

    def gpoly(self, pts, mat, step):
        """En firkant delt i et gitter på ca. `step` m, så vertex-farverne kan variere hen over den."""
        a, b, c, d = (Vector(p) for p in pts)
        nu = max(1, round((b - a).length / step))
        nv = max(1, round((d - a).length / step))
        for i in range(nu):
            for j in range(nv):
                def at(u, v):
                    return a.lerp(b, u).lerp(d.lerp(c, u), v)
                u0, u1, v0, v1 = i / nu, (i + 1) / nu, j / nv, (j + 1) / nv
                self.poly([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], mat)

    def poly(self, pts, mat, smooth=False, uv=None):
        if smooth and uv is None:
            idx = []
            for p in pts:
                key = (round(p[0], 4), round(p[1], 4), round(p[2], 4), mat)
                if key not in self.shared:
                    self.shared[key] = len(self.v)
                    self.v.append(Vector(p))
                idx.append(self.shared[key])
            if len(set(idx)) < 3:
                return
            # Firkanter med to ens hjørner (polerne) bliver trekanter.
            out = []
            for i in idx:
                if not out or out[-1] != i:
                    out.append(i)
            if len(out) > 1 and out[0] == out[-1]:
                out.pop()
            self.f.append(tuple(out))
            self.mat.append(mat)
            self.smooth.append(smooth)
            self.uvs.append(uv)
            return
        base = len(self.v)
        self.v.extend(Vector(p) for p in pts)
        self.f.append(tuple(range(base, base + len(pts))))
        self.mat.append(mat)
        self.smooth.append(smooth)
        self.uvs.append(uv)

    def abox(self, lo, hi, mat, bottom=False, top=True, grid=None):
        """Akseparallel kasse fra hjørnet lo til hi (Blender); `grid`: siderne deles i et gitter."""
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        if x1 < x0:
            x0, x1 = x1, x0
        if y1 < y0:
            y0, y1 = y1, y0
        p = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        faces = [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        if top:
            faces.append((4, 5, 6, 7))
        if bottom:
            faces.append((0, 3, 2, 1))
        for k, fc in enumerate(faces):
            if grid and k < 4:
                self.gpoly([p[i] for i in fc], mat, grid)
            else:
                self.poly([p[i] for i in fc], mat)

    def box(self, center, hx, hy, z0, z1, mat, rot=0.0, taper=1.0, bottom=False):
        """Lodret kasse om center (x, y) fra z0 til z1, drejet `rot` om Z; `taper` skalerer toppen."""
        c, s = math.cos(rot), math.sin(rot)
        pts = []
        for z, k in ((z0, 1.0), (z1, taper)):
            for lx, ly in ((-hx, -hy), (hx, -hy), (hx, hy), (-hx, hy)):
                lx, ly = lx * k, ly * k
                pts.append((center[0] + lx * c - ly * s, center[1] + lx * s + ly * c, z))
        faces = [(4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
        if bottom:
            faces.append((0, 3, 2, 1))
        for fc in faces:
            self.poly([pts[i] for i in fc], mat)

    def cylinder(self, p0, p1, r0, r1, n, mat, caps=True, smooth=True):
        p0, p1 = Vector(p0), Vector(p1)
        axis = (p1 - p0).normalized()
        helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
        u = axis.cross(helper).normalized()
        w = axis.cross(u)
        ring0 = [p0 + (u * math.cos(2 * math.pi * i / n) + w * math.sin(2 * math.pi * i / n)) * r0 for i in range(n)]
        ring1 = [p1 + (u * math.cos(2 * math.pi * i / n) + w * math.sin(2 * math.pi * i / n)) * r1 for i in range(n)]
        for i in range(n):
            j = (i + 1) % n
            self.poly([ring0[i], ring0[j], ring1[j], ring1[i]], mat, smooth)
        if caps:
            self.poly(list(reversed(ring0)), mat)
            self.poly(ring1, mat)

    def lathe(self, profile, n, mat, center=(0, 0), smooth=True, cap_top=True):
        """Drejet form: `profile` er (radius, højde) nedefra og op."""
        cx, cy = center
        rings = [[(cx + r * math.cos(2 * math.pi * i / n), cy + r * math.sin(2 * math.pi * i / n), z) for i in range(n)] for r, z in profile]
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i + 1) % n
                self.poly([a[i], a[j], b[j], b[i]], mat, smooth)
        if cap_top:
            self.poly(rings[-1], mat)

    def blob(self, center, radii, seg, rings, mat, rot=0.0, rough=0.0, seed=0.0):
        c, s = math.cos(rot), math.sin(rot)
        grid = []
        for r in range(rings + 1):
            t = -math.pi / 2 + math.pi * r / rings
            sz, cz = math.sin(t), math.cos(t)
            row = []
            for i in range(seg):
                a = 2 * math.pi * i / seg
                x, y, z = math.cos(a) * cz * radii[0], math.sin(a) * cz * radii[1], sz * radii[2]
                if rough:
                    k = 1 + rough * noise.noise(Vector((x * 3 + seed, y * 3, z * 3)))
                    x, y, z = x * k, y * k, z * k
                row.append(Vector((center[0] + x * c - y * s, center[1] + x * s + y * c, center[2] + z)))
            grid.append(row)
        for r in range(rings):
            for i in range(seg):
                j = (i + 1) % seg
                a, b, cc, d = grid[r][i], grid[r][j], grid[r + 1][j], grid[r + 1][i]
                if r == 0:
                    self.poly([a, cc, d], mat, True)
                elif r == rings - 1:
                    self.poly([a, b, d], mat, True)
                else:
                    self.poly([a, b, cc, d], mat, True)

    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def mesh(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([tuple(v) for v in self.v], [], self.f)
        names = sorted(set(self.mat))
        for n in names:
            me.materials.append(tex_material(n))
        me.polygons.foreach_set("material_index", [names.index(m) for m in self.mat])
        me.polygons.foreach_set("use_smooth", self.smooth)
        # UV i meter efter fladens retning (kasseprojektion).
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
        if self.vcol:
            attr = me.color_attributes.new("Color", "FLOAT_COLOR", "CORNER")
            cols = []
            cache = {}
            for poly, m in zip(me.polygons, self.mat):
                for li in poly.loop_indices:
                    vi = me.loops[li].vertex_index
                    key = (vi, m)
                    if key not in cache:
                        cache[key] = self.vcol(me.vertices[vi].co, m)
                    cols += [*cache[key], 1.0]
            attr.data.foreach_set("color", cols)
            me.color_attributes.active_color = attr
        me.validate()
        return me

    def build(self, col):
        ob = bpy.data.objects.new(self.name, self.mesh())
        col.objects.link(ob)
        return ob


# --- Byggesættet ---------------------------------------------------------------
# Hvert modul bygges lokalt med foden i origo: bredden langs x, dybden langs y med forsiden mod -Y (spillets
# lokale +z), højden langs z. Målene er CASTLE_FURNITURE_SIZES fra layoutet (bredde, højde, dybde).

SIZES = LAYOUT["furnitureSizes"]


def dims(part):
    w, h, d = SIZES[part]
    return w, h, d


def kit_pillar(g):
    w, h, d = dims("pillar")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.35), "Kalk")
    g.lathe([(0.5, 0.35), (0.46, 0.5), (0.42, 0.62), (0.42, h - 0.9), (0.46, h - 0.75), (0.55, h - 0.62)], 14, "Kalk", cap_top=False)
    g.box((0, 0), 0.55, 0.55, h - 0.62, h - 0.4, "Kalk", taper=1.1)
    g.abox((-w / 2, -d / 2, h - 0.4), (w / 2, d / 2, h), "Kalk")


def robe(g, rings, n, mat, folds=13, seed=0.0):
    """Kjortel med folder: `rings` er (z, rx, ry, folddybde) nedefra og op; folderne er dybest ved sømmen."""
    grid = []
    for z, rx, ry, depth in rings:
        row = []
        for i in range(n):
            a = 2 * math.pi * i / n
            k = 1 + depth * (math.sin(folds * a + seed) * 0.7 + math.sin(folds * 1.7 * a + 2.1 + seed) * 0.3)
            row.append((math.cos(a) * rx * k, math.sin(a) * ry * k, z))
        grid.append(row)
    for lo, hi in zip(grid, grid[1:]):
        for i in range(n):
            j = (i + 1) % n
            g.poly([lo[i], lo[j], hi[j], hi[i]], mat, True)
    g.poly(list(reversed(grid[0])), mat)


HUMAN_GLB = os.path.join(repo_dir(), "packages", "client", "art", "monsters", "human_male.glb")
HUMAN_PARTS = ("Body", "Arms", "Legs", "Feet", "Kappe", "Hair_Beard", "Hair_SimpleParted", "SuperHero_Male")
HUMAN_CACHE = {}
HUMAN_TOP = 1.75


def human_pose(pose):
    """Quaternius' bonde (CC0, art/monsters/human_male.glb) stillet i en positur og lagt fast som ét sæt flader.

    Armene stilles med IK: "sword" har begge hænder på et sværds greb foran maven (statuen), "prayer" har
    hænderne foldet på brystet (gisanten). Giver (punkter, flader) med fødderne i z = 0 og ansigtet mod -Y.
    """
    if pose in HUMAN_CACHE:
        return HUMAN_CACHE[pose]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=HUMAN_GLB)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    # Statuen: begge hænder på grebet; gisanten: hænderne over kors på maven (hver hånd på den modsatte side).
    hands = {"sword": (0.05, -0.3, 1.0), "prayer": (-0.07, -0.17, 1.02)}[pose]
    empties = []
    bpy.context.view_layer.update()
    for side, sx in (("l", 1), ("r", -1)):
        # Quaternius' venstre side er +X.
        target = bpy.data.objects.new(f"ik_{side}", None)
        target.location = arm.matrix_world.inverted() @ Vector((sx * hands[0], hands[1], hands[2]))
        target.parent = arm
        pole = bpy.data.objects.new(f"pole_{side}", None)
        pole.location = arm.matrix_world.inverted() @ Vector((sx * 0.6, 0.3, 1.0))
        pole.parent = arm
        for e in (target, pole):
            bpy.context.scene.collection.objects.link(e)
            empties.append(e)
        c = arm.pose.bones[f"lowerarm_{side}"].constraints.new("IK")
        c.target, c.pole_target, c.chain_count, c.pole_angle = target, pole, 2, math.radians(-90)
        # Hånden vender ind mod grebet.
        hb = arm.pose.bones[f"hand_{side}"]
        hb.rotation_mode = "XYZ"
        hb.rotation_euler = (0, 0, math.radians(20 * sx)) if pose == "sword" else (math.radians(-30), 0, 0)
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    verts, faces = [], []
    for o in new:
        if o.type != "MESH" or not any(o.name.endswith(p) for p in HUMAN_PARTS):
            continue
        ev = o.evaluated_get(dg)
        me = ev.to_mesh()
        base = len(verts)
        verts += [ev.matrix_world @ v.co for v in me.vertices]
        faces += [tuple(base + i for i in poly.vertices) for poly in me.polygons]
        ev.to_mesh_clear()
    z0 = min(v.z for v in verts)
    verts = [Vector((v.x, v.y, v.z - z0)) for v in verts]
    # Isse (håret), til kronen og puden.
    global HUMAN_TOP
    HUMAN_TOP = max(v.z for v in verts)
    for o in new + empties:
        bpy.data.objects.remove(o, do_unlink=True)
    HUMAN_CACHE[pose] = (verts, faces)
    return HUMAN_CACHE[pose]


def decimated(verts, faces, ratio):
    """Samme form med færre trekanter (Blenders Decimate)."""
    me = bpy.data.meshes.new("tmp_figur")
    me.from_pydata([tuple(v) for v in verts], [], faces)
    ob = bpy.data.objects.new("tmp_figur", me)
    bpy.context.scene.collection.objects.link(ob)
    mod = ob.modifiers.new("Faerre", "DECIMATE")
    mod.ratio = ratio
    out = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    result = [v.co.copy() for v in out.vertices], [tuple(p.vertices) for p in out.polygons]
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.meshes.remove(me)
    return result


def stone_figure(g, s, pose, crown, xform):
    """Bonden som stenfigur i skala s, med lang kjortel, krone og sværd; `xform` flytter punkterne på plads."""
    verts, faces = human_pose(pose)
    if ETAGE == "dungeon":
        # Kælderen er mørk og har mange andre modeller: halvt så mange trekanter i stenfigurerne.
        verts, faces = decimated(verts, faces, 0.45)
    for f in faces:
        g.poly([xform(Vector((v.x * s, v.y * s, v.z * s))) for v in (verts[i] for i in f)], "Statuesten", True)
    sub = Geo("tmp")
    # Kjortlen fra hoften til gulvet over bondens bukser, med folder.
    robe(sub, [(0.0, 0.25 * s, 0.2 * s, 0.09), (0.3 * s, 0.23 * s, 0.17 * s, 0.07), (0.6 * s, 0.2 * s, 0.15 * s, 0.045),
               (0.88 * s, 0.18 * s, 0.13 * s, 0.02), (1.0 * s, 0.165 * s, 0.12 * s, 0.0)], 22, "Statuesten", seed=0.4)
    sub.lathe([(0.17 * s, 0.97 * s), (0.17 * s, 1.03 * s)], 16, "Statuesten", cap_top=False)  # bælte
    if crown:
        cz, cy = (HUMAN_TOP - 0.08) * s, 0.0
        sub.lathe([(0.1 * s, cz), (0.104 * s, cz + 0.05 * s)], 16, "Statuesten", center=(0, cy), cap_top=False)
        for i in range(8):
            a = 2 * math.pi * i / 8
            sub.box((math.cos(a) * 0.1 * s, cy + math.sin(a) * 0.1 * s), 0.014 * s, 0.014 * s, cz + 0.05 * s, cz + 0.1 * s,
                    "Statuesten", rot=a, taper=0.15)
    # Sværdet: på statuen med spidsen i soklen og hænderne på grebet, på gisanten langs kroppen.
    if pose == "sword":
        y = -0.3 * s
        sub.box((0, y), 0.028 * s, 0.009 * s, 0.0, 0.86 * s, "Statuesten", taper=0.5)
        sub.abox((-0.14 * s, y - 0.02 * s, 0.86 * s), (0.14 * s, y + 0.02 * s, 0.9 * s), "Statuesten")
        sub.cylinder((0, y, 0.9 * s), (0, y, 1.08 * s), 0.018 * s, 0.018 * s, 8, "Statuesten")
        sub.blob((0, y, 1.1 * s), (0.03 * s, 0.03 * s, 0.03 * s), 8, 4, "Statuesten")
    else:
        y = -0.2 * s
        sub.box((0, y), 0.026 * s, 0.008 * s, 0.15 * s, 0.98 * s, "Statuesten", taper=0.5)
        sub.abox((-0.12 * s, y - 0.018 * s, 0.98 * s), (0.12 * s, y + 0.018 * s, 1.01 * s), "Statuesten")
        sub.cylinder((0, y, 1.01 * s), (0, y, 1.2 * s), 0.018 * s, 0.018 * s, 8, "Statuesten")
    for f, sm in zip(sub.f, sub.smooth):
        g.poly([xform(sub.v[i]) for i in f], "Statuesten", sm)


def kit_statue(g):
    """En af fyrstens forfædre i kappe på en profileret sokkel, med hænderne på et sværd."""
    w, h, d = dims("statue")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.14), "Kalk")
    g.box((0, 0), w / 2 - 0.04, d / 2 - 0.04, 0.14, 0.24, "Kalk", taper=0.94)
    g.box((0, 0), w / 2 - 0.12, d / 2 - 0.12, 0.24, 0.86, "Kalk")
    g.box((0, 0), w / 2 - 0.12, d / 2 - 0.12, 0.86, 0.96, "Kalk", taper=1.1)
    g.abox((-w / 2 + 0.04, -d / 2 + 0.04, 0.96), (w / 2 - 0.04, d / 2 - 0.04, 1.04), "Kalk")
    # Indskriftstavle på forsiden.
    g.abox((-0.36, -d / 2 + 0.1, 0.4), (0.36, -d / 2 + 0.12, 0.72), "Statuesten")
    stone_figure(g, 1.3, "sword", True, lambda p: Vector((p.x, p.y, p.z + 1.04)))


def gisant(g, top, length, crown):
    """Den døde i sten på låget: en liggende figur med hovedet mod -X på en pude og fødderne mod +X."""
    s = length / 1.75
    x_feet = length / 2 - 0.02
    back = 0.15 * s
    # Stående (x, y, z) -> liggende: højden langs -X, ansigtet op (+Z), ryggen på låget.
    stone_figure(g, s, "prayer", crown, lambda p: Vector((x_feet - p.z, p.x, top + back - p.y)))
    # Puden under hovedet.
    # Puden under hovedet (efter figuren, så HUMAN_TOP kendes).
    g.box((x_feet - (HUMAN_TOP - 0.13) * s, 0), 0.15 * s, 0.24 * s, top, top + 0.11 * s, "Statuesten", taper=0.85)


def kit_bench(g):
    w, h, d = dims("bench")
    g.abox((-w / 2, -d / 2, h - 0.07), (w / 2, d / 2, h), "Trae")
    for x in (-w / 2 + 0.2, w / 2 - 0.25):
        g.abox((x, -d / 2 + 0.06, 0), (x + 0.05, d / 2 - 0.06, h - 0.07), "Trae")
    g.abox((-w / 2 + 0.25, -0.03, 0.12), (w / 2 - 0.25, 0.03, 0.2), "Trae")


def kit_pew(g):
    w, h, d = dims("pew")
    g.abox((-w / 2, -d / 2, 0.42), (w / 2, d / 2 - 0.1, 0.48), "Trae")
    g.abox((-w / 2, d / 2 - 0.1, 0.0), (w / 2, d / 2, h), "Trae")
    for x in (-w / 2, w / 2 - 0.06):
        g.abox((x, -d / 2, 0), (x + 0.06, d / 2, 0.75), "Trae")


def kit_table(g, w=None, d=None):
    w0, h, d0 = dims("table")
    w, d = w or w0, d or d0
    g.abox((-w / 2, -d / 2, h - 0.07), (w / 2, d / 2, h), "Trae", bottom=True)
    n = max(2, round(w / 2.6) + 1)
    for i in range(n):
        x = -w / 2 + 0.2 + (w - 0.4) * i / (n - 1)
        for y in (-d / 2 + 0.15, d / 2 - 0.15):
            g.box((x, y), 0.06, 0.06, 0, h - 0.07, "Trae", taper=0.8)


def kit_table_long(g):
    w, h, d = dims("table_long")
    kit_table(g, w, d)
    # Løber, lysestager og tinfade (gildet, der aldrig sluttede).
    g.abox((-w / 2 + 0.3, -0.35, h), (w / 2 - 0.3, 0.35, h + 0.006), "Stof")
    for i in range(6):
        x = -w / 2 + 1.6 + i * (w - 3.2) / 5
        g.lathe([(0.09, h), (0.05, h + 0.05), (0.02, h + 0.1), (0.02, h + 0.35), (0.05, h + 0.37)], 8, "Guld", center=(x, 0))
        g.cylinder((x, 0, h + 0.37), (x, 0, h + 0.47), 0.022, 0.022, 6, "Papir")
        g.blob((x, 0, h + 0.51), (0.02, 0.02, 0.04), 6, 3, "Lys")
        for k in (-1, 1):
            px = x + 0.7 * k
            for y in (-0.55, 0.55):
                g.lathe([(0.16, h + 0.003), (0.17, h + 0.02), (0.0, h + 0.021)], 10, "Jern", center=(px, y), cap_top=False)


def kit_throne(g):
    w, h, d = dims("throne")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.15), "Kalk")
    g.abox((-w / 2 + 0.1, -d / 2 + 0.1, 0.15), (w / 2 - 0.1, d / 2 - 0.1, 0.6), "Trae")
    g.abox((-w / 2 + 0.15, -d / 2 + 0.12, 0.6), (w / 2 - 0.15, d / 2 - 0.2, 0.7), "Stof")
    g.abox((-w / 2 + 0.1, d / 2 - 0.25, 0.15), (w / 2 - 0.1, d / 2 - 0.1, h - 0.3), "Trae")
    g.abox((-w / 2 + 0.2, d / 2 - 0.27, 0.75), (w / 2 - 0.2, d / 2 - 0.25, h - 0.5), "Stof")
    for x in (-w / 2 + 0.1, w / 2 - 0.22):
        g.abox((x, -d / 2 + 0.1, 0.6), (x + 0.12, d / 2 - 0.1, 1.05), "Trae")
    for x in (-w / 2 + 0.16, 0, w / 2 - 0.16):
        g.box((x, d / 2 - 0.18), 0.06, 0.06, h - 0.3, h + (0.1 if x == 0 else -0.05), "Guld", taper=0.1)


def books_on_shelf(g, x0, x1, y_front, z, depth, back):
    """En række bøger på en hylde: tilfældige bredder og højder, nogle skæve."""
    x = x0 + 0.02
    while x < x1 - 0.1:
        bw = rng.uniform(0.04, 0.09)
        bh = rng.uniform(0.22, 0.36)
        if rng.random() < 0.08:
            x += rng.uniform(0.08, 0.25)
            continue
        mat = rng.choice(("Bog1", "Bog2", "Bog3"))
        bd = depth * rng.uniform(0.75, 0.95)
        if back:
            g.abox((x, y_front - bd, z), (x + bw, y_front, z + bh), mat)
        else:
            g.abox((x, y_front, z), (x + bw, y_front + bd, z + bh), mat)
        x += bw + 0.004


def kit_bookcase(g, part="bookcase"):
    w, h, d = dims(part)
    double = part == "bookcase_double"
    side = 0.06
    for x in (-w / 2, w / 2 - side):
        g.abox((x, -d / 2, 0), (x + side, d / 2, h), "Trae")
    if not double:
        g.abox((-w / 2, d / 2 - 0.03, 0), (w / 2, d / 2, h), "Trae")
    else:
        g.abox((-w / 2, -0.015, 0), (w / 2, 0.015, h), "Trae")
    g.abox((-w / 2 - 0.04, -d / 2 - 0.04, h - 0.08), (w / 2 + 0.04, d / 2 + 0.04, h), "Trae")
    levels = [0.08 + i * 0.6 for i in range(5)]
    for z in levels:
        g.abox((-w / 2 + side, -d / 2, z), (w / 2 - side, d / 2, z + 0.04), "Trae")
    for z in levels:
        if double:
            books_on_shelf(g, -w / 2 + side, w / 2 - side, -0.02, z + 0.04, d / 2 - 0.04, True)
            books_on_shelf(g, -w / 2 + side, w / 2 - side, 0.02, z + 0.04, d / 2 - 0.04, False)
        else:
            books_on_shelf(g, -w / 2 + side, w / 2 - side, d / 2 - 0.04, z + 0.04, d - 0.08, True)


def kit_shelf(g):
    """Hylder med krukker, flasker og sække (køkken, spisekammer, sakristi)."""
    w, h, d = dims("shelf")
    for x in (-w / 2, w / 2 - 0.06):
        g.abox((x, -d / 2, 0), (x + 0.06, d / 2, h), "Trae")
    g.abox((-w / 2, d / 2 - 0.03, 0), (w / 2, d / 2, h), "Trae")
    for z in (0.1, 0.7, 1.3, 1.9):
        g.abox((-w / 2 + 0.06, -d / 2, z), (w / 2 - 0.06, d / 2, z + 0.04), "Trae")
        x = -w / 2 + 0.2
        while x < w / 2 - 0.2:
            r = rng.uniform(0.07, 0.13)
            hh = rng.uniform(0.15, 0.4)
            mat = rng.choice(("Kalk", "Glas", "Lin", "Jern"))
            g.lathe([(r * 0.8, z + 0.04), (r, z + 0.04 + hh * 0.3), (r, z + 0.04 + hh * 0.75), (r * 0.4, z + 0.04 + hh)], 8, mat, center=(x + r, rng.uniform(-0.05, 0.08)))
            x += 2 * r + rng.uniform(0.02, 0.12)


def kit_sarcophagus(g, part="sarcophagus"):
    """Sarkofag med profileret sokkel, buegang i relief på siderne og en gisant (den døde i sten) på låget."""
    w, h, d = dims(part)
    great = part == "sarcophagus_great"
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.1), "Kalk")
    g.box((0, 0), w / 2 - 0.03, d / 2 - 0.03, 0.1, 0.18, "Kalk", taper=0.97)
    g.box((0, 0), w / 2 - 0.07, d / 2 - 0.07, 0.18, h - 0.2, "Kalk")
    g.box((0, 0), w / 2 - 0.02, d / 2 - 0.02, h - 0.2, h - 0.12, "Kalk", taper=1.0)
    g.box((0, 0), w / 2, d / 2, h - 0.12, h - 0.06, "Kalk", taper=0.97)
    # Buegang i relief: små søjler og buer på langsiderne, rosetter på gavlene.
    n = 5 if great else 4
    for side in (-1, 1):
        yf = side * (d / 2 - 0.07)
        for i in range(n + 1):
            x = -w / 2 + 0.12 + i * (w - 0.24) / n
            g.abox((x - 0.03, yf - 0.025 * (side < 0), 0.22), (x + 0.03, yf + 0.025 * (side > 0), h - 0.26), "Kalk")
        for i in range(n):
            x0 = -w / 2 + 0.12 + i * (w - 0.24) / n
            x1 = x0 + (w - 0.24) / n
            pts = []
            for k in range(9):
                a = math.pi * k / 8
                pts.append(((x0 + x1) / 2 - math.cos(a) * (x1 - x0) / 2, h - 0.42 + math.sin(a) * 0.12))
            for (ua, za), (ub, zb) in zip(pts, pts[1:]):
                y0, y1 = (yf, yf - 0.02) if side < 0 else (yf, yf + 0.02)
                g.abox((min(ua, ub), min(y0, y1), min(za, zb)), (max(ua, ub) + 0.02, max(y0, y1), max(za, zb) + 0.03), "Kalk")
            g.blob(((x0 + x1) / 2, yf + side * 0.01, 0.5 * (h - 0.2)), (0.07, 0.03, 0.07), 8, 4, "Statuesten", rough=0.3)
    for sx in (-1, 1):
        g.blob((sx * (w / 2 - 0.06), 0, 0.5 * h), (0.025, 0.12, 0.12), 8, 4, "Statuesten", rough=0.3)
    gisant(g, h - 0.06, w - 0.35, crown=great)
    if great:
        g.abox((-w / 2 - 0.02, -d / 2 - 0.02, h - 0.24), (w / 2 + 0.02, d / 2 + 0.02, h - 0.2), "Guld")
        for x in (-w / 2 + 0.1, w / 2 - 0.1):
            for y in (-d / 2 + 0.1, d / 2 - 0.1):
                g.cylinder((x, y, 0.18), (x, y, h - 0.2), 0.07, 0.07, 10, "Kalk")


def kit_chest(g):
    w, h, d = dims("chest")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, h - 0.2), "Trae")
    # Buet låg.
    n = 6
    for i in range(n):
        a0, a1 = math.pi * i / n, math.pi * (i + 1) / n
        y0, z0 = -math.cos(a0) * d / 2, h - 0.2 + math.sin(a0) * 0.2
        y1, z1 = -math.cos(a1) * d / 2, h - 0.2 + math.sin(a1) * 0.2
        g.poly([(-w / 2, y0, z0), (w / 2, y0, z0), (w / 2, y1, z1), (-w / 2, y1, z1)], "Trae", True)
    for x in (-w / 2, w / 2):
        g.poly([(x, -math.cos(math.pi * i / n) * d / 2, h - 0.2 + math.sin(math.pi * i / n) * 0.2) for i in range(n + 1)][:: 1 if x > 0 else -1], "Trae")
    for x in (-w / 2 + 0.15, w / 2 - 0.2):
        g.abox((x, -d / 2 - 0.01, 0), (x + 0.05, d / 2 + 0.01, h - 0.2), "Jern", top=False)
    g.abox((-0.06, -d / 2 - 0.02, h - 0.34), (0.06, -d / 2, h - 0.18), "Jern")


def kit_barrel(g):
    w, h, d = dims("barrel")
    r = w / 2
    g.lathe([(r * 0.82, 0), (r * 0.95, h * 0.25), (r, h * 0.5), (r * 0.95, h * 0.75), (r * 0.82, h)], 12, "Trae")
    for z in (0.1, h * 0.35, h * 0.65, h - 0.1):
        k = 1 - 0.18 * ((z / h - 0.5) * 2) ** 2
        g.cylinder((0, 0, z - 0.03), (0, 0, z + 0.03), r * k + 0.012, r * k + 0.012, 12, "Jern", caps=False)


def kit_rack(g):
    """Våbenstativ med spyd og to skjolde."""
    w, h, d = dims("rack")
    for x in (-w / 2 + 0.05, w / 2 - 0.1):
        g.abox((x, -d / 2, 0), (x + 0.08, d / 2, h * 0.92), "Trae")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.08), "Trae")
    g.abox((-w / 2, -0.05, 1.3), (w / 2, 0.08, 1.38), "Trae")
    for i in range(7):
        x = -w / 2 + 0.3 + i * (w - 0.6) / 6
        g.cylinder((x, 0.05, 0.08), (x, 0.0, h), 0.018, 0.018, 5, "Trae", caps=False)
        g.box((x, 0.0), 0.03, 0.008, h, h + 0.22, "Jern", taper=0.05)
    for x in (-0.55, 0.55):
        g.cylinder((x, -d / 2 + 0.02, 0.9), (x, -d / 2 + 0.07, 0.9), 0.32, 0.32, 12, "Trae", smooth=False)
        g.cylinder((x, -d / 2, 0.9), (x, -d / 2 + 0.02, 0.9), 0.07, 0.07, 8, "Jern")


def kit_armor(g):
    """Rustning på stativ."""
    w, h, d = dims("armor")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.08), "Trae")
    g.cylinder((0, 0, 0.08), (0, 0, 1.05), 0.03, 0.03, 6, "Trae")
    g.blob((0, 0, 1.35), (0.22, 0.15, 0.32), 10, 6, "Jern")
    for x in (-0.25, 0.25):
        g.blob((x, 0, 1.6), (0.12, 0.12, 0.09), 8, 4, "Jern")
        g.cylinder((x * 1.05, 0, 1.55), (x * 1.15, -0.04, 1.05), 0.055, 0.045, 6, "Jern")
    g.lathe([(0.2, 1.05), (0.24, 1.0), (0.22, 0.8), (0.0, 0.78)], 10, "Jern", cap_top=False)
    g.blob((0, 0, 1.86), (0.12, 0.13, 0.16), 10, 6, "Jern")
    g.abox((-0.08, -0.135, 1.86), (0.08, -0.12, 1.88), "Beg")


def kit_bed(g):
    """Køje i to etager med sengetøj."""
    w, h, d = dims("bed")
    for x in (-w / 2, w / 2 - 0.08):
        for y in (-d / 2, d / 2 - 0.08):
            g.abox((x, y, 0), (x + 0.08, y + 0.08, h), "Trae")
    for z in (0.3, 1.2):
        g.abox((-w / 2, -d / 2, z), (w / 2, d / 2, z + 0.06), "Trae")
        g.abox((-w / 2 + 0.06, -d / 2 + 0.06, z + 0.06), (w / 2 - 0.06, d / 2 - 0.06, z + 0.18), "Lin")
        g.blob((0, d / 2 - 0.3, z + 0.22), (0.3, 0.15, 0.06), 8, 3, "Lin")


def kit_winch(g):
    """Spillet, der hejser faldgitteret: tromle mellem to bukke, kæde op ad muren."""
    w, h, d = dims("winch")
    for x in (-w / 2 + 0.1, w / 2 - 0.2):
        g.poly([(x, -d / 2, 0), (x, d / 2, 0), (x, 0.08, h), (x, -0.08, h)], "Trae")
        g.poly([(x + 0.1, -0.08, h), (x + 0.1, 0.08, h), (x + 0.1, d / 2, 0), (x + 0.1, -d / 2, 0)], "Trae")
        g.poly([(x, -0.08, h), (x, 0.08, h), (x + 0.1, 0.08, h), (x + 0.1, -0.08, h)], "Trae")
    g.cylinder((-w / 2 + 0.2, 0, h - 0.35), (w / 2 - 0.2, 0, h - 0.35), 0.32, 0.32, 12, "Trae", smooth=False)
    for x in (-0.6, 0, 0.6):
        g.cylinder((x - 0.03, 0, h - 0.35), (x + 0.03, 0, h - 0.35), 0.34, 0.34, 12, "Jern", caps=False)
    # Håndtag (eger) og kæden op til muren.
    for a in range(4):
        ang = a * math.pi / 2 + 0.4
        g.cylinder((w / 2 - 0.12, 0, h - 0.35), (w / 2 - 0.05, math.cos(ang) * 0.75, h - 0.35 + math.sin(ang) * 0.75), 0.03, 0.03, 5, "Trae", caps=False)
    g.cylinder((0, 0.25, h - 0.2), (0, d / 2 + 0.05, 6.2), 0.035, 0.035, 5, "Jern")


def kit_hearth(g):
    """Ildsted med muret kappe, glødende kul og brænde."""
    w, h, d = dims("hearth")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.15), "Kalk")
    for x in (-w / 2, w / 2 - 0.45):
        g.abox((x, -d / 2, 0.15), (x + 0.45, d / 2, 2.1), "Kalk")
    g.abox((-w / 2 + 0.45, d / 2 - 0.2, 0.15), (w / 2 - 0.45, d / 2, 2.1), "Beg")
    g.abox((-w / 2 - 0.08, -d / 2 - 0.08, 2.1), (w / 2 + 0.08, d / 2, 2.4), "Kalk", bottom=True)
    g.box((0, 0.1), w / 2, d / 2 - 0.1, 2.4, h, "Kalk", taper=0.6)
    g.abox((-w / 2 + 0.45, -d / 2 + 0.2, 0.15), (w / 2 - 0.45, d / 2 - 0.2, 0.2), "Beg")
    for i in range(7):
        g.blob((rng.uniform(-1.2, 1.2), rng.uniform(-0.2, 0.3), 0.24), (0.18, 0.12, 0.06), 6, 3, "Glod")
    for k in range(3):
        y = -0.15 + k * 0.18
        g.cylinder((-1.0, y, 0.3 + k * 0.03), (1.0, y + 0.1, 0.32), 0.09, 0.09, 6, "Trae")
    # Gryde på en krog.
    g.lathe([(0.0, 0.55), (0.25, 0.58), (0.35, 0.75), (0.33, 0.95), (0.3, 1.0)], 10, "Jern", cap_top=False)
    g.cylinder((0, 0, 1.0), (0, 0.1, 2.1), 0.02, 0.02, 4, "Jern")


def kit_lectern(g):
    w, h, d = dims("lectern")
    g.abox((-0.3, -0.3, 0), (0.3, 0.3, 0.08), "Trae")
    g.box((0, 0), 0.08, 0.08, 0.08, 1.0, "Trae", taper=0.8)
    pts = [(-0.4, -0.35, 1.0), (0.4, -0.35, 1.0), (0.4, 0.3, 1.2), (-0.4, 0.3, 1.2)]
    g.poly(pts, "Trae")
    g.poly(list(reversed([(x, y, z - 0.04) for x, y, z in pts])), "Trae")
    # Opslået bog.
    for s in (-1, 1):
        g.poly([(0, -0.25, 1.03), (0.3 * s, -0.27, 1.045), (0.3 * s, 0.2, 1.18), (0, 0.2, 1.165)][:: s], "Papir")


def kit_altar(g):
    """Det vanhelligede alter: stenblok med blod, der løber ned ad forsiden, og nedbrændte lys."""
    w, h, d = dims("altar")
    g.abox((-w / 2 - 0.2, -d / 2 - 0.2, 0), (w / 2 + 0.2, d / 2 + 0.2, 0.15), "Kalk")
    g.abox((-w / 2 + 0.1, -d / 2 + 0.1, 0.15), (w / 2 - 0.1, d / 2 - 0.1, h - 0.15), "Kalk")
    g.abox((-w / 2, -d / 2, h - 0.15), (w / 2, d / 2, h), "Kalk")
    g.abox((-1.0, -0.5, h), (1.0, 0.4, h + 0.01), "Blod")
    for i in range(9):
        x = -1.2 + i * 0.3 + rng.uniform(-0.05, 0.05)
        ln = rng.uniform(0.3, 1.0)
        g.poly([(x, -d / 2 - 0.005, h), (x + 0.07, -d / 2 - 0.005, h), (x + 0.04, -d / 2 + 0.095, h - 0.15 - ln)][::-1], "Blod")
    for x in (-1.4, -1.2, 1.25, 1.45):
        hh = rng.uniform(0.15, 0.4)
        g.cylinder((x, 0.4, h), (x, 0.4, h + hh), 0.04, 0.04, 6, "Papir")
        g.blob((x, 0.4, h + hh + 0.04), (0.02, 0.02, 0.04), 6, 3, "Lys")


def kit_well(g):
    """Den tørre brønd: stenring, to stolper med tag og et rustent spil."""
    w, h, d = dims("well")
    r = w / 2
    g.lathe([(r, 0), (r, h), (r - 0.3, h), (r - 0.3, 0.2)], 16, "Kalk", smooth=False, cap_top=False)
    g.poly([(math.cos(2 * math.pi * i / 16) * (r - 0.3), math.sin(2 * math.pi * i / 16) * (r - 0.3), 0.2) for i in range(16)], "Beg")
    for x in (-r + 0.15, r - 0.15):
        g.box((x, 0), 0.1, 0.1, h, 3.0, "Trae")
    g.cylinder((-r + 0.15, 0, 2.3), (r - 0.15, 0, 2.3), 0.08, 0.08, 8, "Trae")
    for s in (-1, 1):
        g.poly([(-r - 0.2, 0, 3.4), (r + 0.2, 0, 3.4), (r + 0.2, s * 1.1, 2.8), (-r - 0.2, s * 1.1, 2.8)][:: s], "Trae")
    g.cylinder((0, 0, 2.3), (0, 0, 1.2), 0.012, 0.012, 4, "Jern", caps=False)


def thorn_stalks(g, x0, x1, y0, y1, z, count, hmax):
    for _ in range(count):
        x, y = rng.uniform(x0, x1), rng.uniform(y0, y1)
        hh = rng.uniform(0.3, hmax)
        lean = (rng.uniform(-0.2, 0.2), rng.uniform(-0.2, 0.2))
        top = (x + lean[0], y + lean[1], z + hh)
        g.cylinder((x, y, z), top, 0.015, 0.006, 4, "Doedt", caps=False, smooth=False)
        if rng.random() < 0.5:
            g.blob(top, (0.05, 0.05, 0.04), 6, 3, "Rose")


def kit_planter(g):
    w, h, d = dims("planter")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.7), "Kalk")
    g.abox((-w / 2 + 0.08, -d / 2 + 0.08, 0.6), (w / 2 - 0.08, d / 2 - 0.08, 0.62), "Beg")
    thorn_stalks(g, -w / 2 + 0.15, w / 2 - 0.15, -d / 2 + 0.15, d / 2 - 0.15, 0.62, 22, h - 0.6)


def kit_tree_dead(g):
    """Et dødt, knortet træ: stamme og grene som skrå cylindre (grenene er højt oppe, over hovedhøjde)."""
    w, h, d = dims("tree_dead")
    g.lathe([(0.55, 0), (0.4, 0.3), (0.32, 1.0)], 8, "Doedt", cap_top=False)

    def branch(p0, direction, length, r, depth):
        p1 = Vector(p0) + Vector(direction).normalized() * length
        g.cylinder(p0, p1, r, r * 0.65, 6, "Doedt", caps=False)
        if depth == 0:
            return
        for _ in range(2 if depth > 1 else 3):
            nd = Vector(direction).normalized() + Vector((rng.uniform(-0.8, 0.8), rng.uniform(-0.8, 0.8), rng.uniform(0.0, 0.6)))
            branch(p1, nd, length * rng.uniform(0.55, 0.75), r * 0.6, depth - 1)

    trunk_top = Vector((0.15, 0.05, 2.6))
    g.cylinder((0, 0, 1.0), trunk_top, 0.32, 0.24, 8, "Doedt", caps=False)
    for _ in range(3):
        branch(trunk_top, Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 1.2)), 1.3, 0.16, 2)


def kit_wall_torch(g):
    """Fakkel i et jernophæng (spillets lokale: y op, z ud fra muren). Flammen tegnes af spillet."""
    wt = LAYOUT["wallTorch"]

    def w(lx, ly, lz):
        return (lx, -lz, ly)

    head = Vector(w(wt["flame"]["x"], wt["flame"]["y"], wt["flame"]["z"]))
    tilt = math.radians(22)
    d_local = (0, math.cos(tilt), math.sin(tilt))
    tip = Vector(w(*d_local))
    L = 0.85
    base = head - tip * L
    by = wt["bracket"]
    k = (by - (wt["flame"]["y"] - L * d_local[1])) / d_local[1]
    ring = base + tip * k
    ring_z = wt["flame"]["z"] - (L - k) * d_local[2]
    g.poly([w(-0.07, by - 0.3, 0.035), w(0.07, by - 0.3, 0.035), w(0.07, by + 0.2, 0.035), w(-0.07, by + 0.2, 0.035)], "Jern")
    g.cylinder(w(0, by, 0.03), w(0, by + 0.02, ring_z - 0.06), 0.02, 0.02, 4, "Jern", smooth=False)
    g.cylinder(w(0, by - 0.28, 0.03), w(0, by - 0.06, ring_z - 0.02), 0.014, 0.014, 4, "Jern", smooth=False)
    g.cylinder(ring - tip * 0.07, ring + tip * 0.07, 0.042, 0.062, 8, "Jern", caps=False, smooth=False)
    g.cylinder(base, head - tip * 0.22, 0.026, 0.036, 6, "Trae")
    g.cylinder(head - tip * 0.24, head - tip * 0.02, 0.058, 0.072, 8, "Beg")
    g.blob(tuple(head - tip * 0.03), (0.07, 0.07, 0.035), 8, 3, "Lys")


def kit_portcullis(g):
    """Faldgitteret i porten: 6 m bredt (skaleres til døren), 3,6 m højt, spidser forneden."""
    w, h, d = 6.0, DOOR_H, 0.4
    for i in range(13):
        x = -w / 2 + 0.2 + i * (w - 0.4) / 12
        g.abox((x - 0.05, -0.06, 0.25), (x + 0.05, 0.06, h), "Jern")
        g.box((x, 0), 0.05, 0.06, 0.0, 0.25, "Jern", taper=0.1)
    for z in (0.8, 1.7, 2.6, 3.4):
        g.abox((-w / 2, -0.1, z), (w / 2, 0.1, z + 0.1), "Jern")


def kit_chandelier(g):
    """Lysekrone i jern med lys; ophænges i en kæde (kæden bygges ved ophænget)."""
    g.cylinder((0, 0, 0), (0, 0, 0.9), 0.04, 0.04, 6, "Jern")
    for z, r, n in ((0.15, 1.0, 12), (0.7, 0.55, 8)):
        for i in range(n):
            a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
            p0 = (math.cos(a0) * r, math.sin(a0) * r, z)
            p1 = (math.cos(a1) * r, math.sin(a1) * r, z)
            g.cylinder(p0, p1, 0.025, 0.025, 4, "Jern", caps=False, smooth=False)
            g.cylinder(p0, (p0[0], p0[1], z + 0.18), 0.022, 0.022, 5, "Papir")
            g.blob((p0[0], p0[1], z + 0.22), (0.018, 0.018, 0.04), 5, 3, "Lys")
        for i in range(4):
            a = math.pi / 2 * i
            g.cylinder((0, 0, 0.9), (math.cos(a) * r, math.sin(a) * r, z), 0.015, 0.015, 4, "Jern", caps=False)


def kit_painting(g, q):
    """Portræt i forgyldt ramme (q: hvilket af de fire portrætter), forsiden mod -Y, bagsiden i y = 0."""
    w, h = 1.4, 1.9
    g.abox((-w / 2 - 0.12, -0.07, -0.12), (w / 2 + 0.12, 0, h + 0.12), "Guld")
    u0, v0 = (q % 2) * 0.5, (q // 2) * 0.5
    g.poly([(-w / 2, -0.075, 0), (w / 2, -0.075, 0), (w / 2, -0.075, h), (-w / 2, -0.075, h)], "Maleri", uv=[(u0 + 0.02, v0 + 0.02), (u0 + 0.48, v0 + 0.02), (u0 + 0.48, v0 + 0.48), (u0 + 0.02, v0 + 0.48)])


def kit_mirror(g):
    """Spejl i en høj, forgyldt ramme. Glasset hedder "Spejl": klienten lægger et spejlende plan foran rektanglet
    (1,6 × 2,7 m, se realisticCastle.ts); buen øverst og spejle langt væk viser det mørke glas."""
    w, h = 1.6, 3.0
    g.abox((-w / 2 - 0.15, -0.08, -0.15), (w / 2 + 0.15, 0, h + 0.3), "Guld")
    pts = [(-w / 2, -0.085, 0), (w / 2, -0.085, 0)]
    for i in range(7):
        a = math.pi * i / 6
        pts.append((math.cos(a) * w / 2, -0.085, h - 0.3 + math.sin(a) * 0.5))
    g.poly(pts, "Spejl")


def kit_banner(g, mat="Stof"):
    """Fane med guldkant på en stang."""
    w, h = 1.3, 3.6
    g.cylinder((-w / 2 - 0.15, -0.12, h), (w / 2 + 0.15, -0.12, h), 0.03, 0.03, 6, "Guld")
    pts = [(-w / 2, -0.1, h), (w / 2, -0.1, h), (w / 2, -0.1, 0.4), (0, -0.1, 0), (-w / 2, -0.1, 0.4)]
    g.poly(list(reversed(pts)), mat)
    g.poly([(x, -0.095, z) for x, _, z in pts], mat)
    for x in (-w / 2, w / 2 - 0.08):
        g.abox((x, -0.11, 0.4), (x + 0.08, -0.09, h), "Guld")


KIT = {
    "pillar": kit_pillar,
    "statue": kit_statue,
    "bench": kit_bench,
    "pew": kit_pew,
    "table": kit_table,
    "table_long": kit_table_long,
    "throne": kit_throne,
    "bookcase": kit_bookcase,
    "bookcase_double": lambda g: kit_bookcase(g, "bookcase_double"),
    "shelf": kit_shelf,
    "sarcophagus": kit_sarcophagus,
    "sarcophagus_great": lambda g: kit_sarcophagus(g, "sarcophagus_great"),
    "chest": kit_chest,
    "barrel": kit_barrel,
    "rack": kit_rack,
    "armor": kit_armor,
    "bed": kit_bed,
    "winch": kit_winch,
    "hearth": kit_hearth,
    "lectern": kit_lectern,
    "altar": kit_altar,
    "well": kit_well,
    "planter": kit_planter,
    "tree_dead": kit_tree_dead,
    # Fittings uden egen kasse i layoutet.
    "wall_torch": kit_wall_torch,
    "portcullis": kit_portcullis,
    "chandelier": kit_chandelier,
    "painting_0": lambda g: kit_painting(g, 0),
    "painting_1": lambda g: kit_painting(g, 1),
    "painting_2": lambda g: kit_painting(g, 2),
    "painting_3": lambda g: kit_painting(g, 3),
    "mirror": kit_mirror,
    "banner": kit_banner,
    "banner_black": lambda g: kit_banner(g, "SortStof"),
}


def kit_vcol(p, mat):
    """Let variation på byggesættet (samme for alle eksemplarer)."""
    if mat in ("Lys", "Glod", "Maaneglas", "Spejl", "Maleri"):
        return (1.0, 1.0, 1.0)
    f = 1.0 + 0.1 * noise.noise(p * 2.0 + Vector((3, 3, 3)))
    if ETAGE == "dungeon" and mat == "Jern":
        # Mørkere og mindre orange end stueetagens rust.
        return (0.42 * f, 0.50 * f, 0.58 * f)
    return (f, f, f)


def build_kit():
    """Byggesættet: ét mesh pr. modul. Et eksemplar af hvert står på række syd for slottet (eksporteres ikke)."""
    col = collection("Byggesaet")
    meshes = {}
    for i, (name, fn) in enumerate(floor_kit().items()):
        g = Geo("kit_" + name, vcol=kit_vcol)
        fn(g)
        meshes[name] = g.mesh()
        ob = bpy.data.objects.new("kit_" + name, meshes[name])
        ob.location = (-60 + (i % 12) * 10, 100 + (i // 12) * 10, 0)
        if ETAGE == "dungeon":
            ob.location = (-16 + (i % 9) * 4, 100 + (i // 9) * 5, 0)
        col.objects.link(ob)
    log(f"byggesæt: {len(meshes)} moduler, {sum(len(m.polygons) for m in meshes.values())} flader")
    return meshes


def place(meshes, name, col, loc, rot_z=0.0, scale=(1, 1, 1), label=None):
    ob = bpy.data.objects.new(label or name, meshes[name])
    ob.location = loc
    ob.rotation_euler = (0, 0, rot_z)
    ob.scale = scale
    col.objects.link(ob)
    return ob


# --- Mure, buer og gulve ----------------------------------------------------------


def torch_spots():
    """Faklernes positioner pr. murlinje (så søjler og udsmykning holder sig fra dem)."""
    spots = []
    for p in LAYOUT["props"]:
        if p["kind"] == "torch":
            spots.append((p["x"], p["z"]))
    return spots


def wall_frame(p):
    """En murkasses akse: (along, u0, u1, tc) hvor along er "x" eller "z", og tc er midten på tværs."""
    if p["sx"] >= p["sz"]:
        return "x", p["x"] - p["sx"] / 2, p["x"] + p["sx"] / 2, p["z"]
    return "z", p["z"] - p["sz"] / 2, p["z"] + p["sz"] / 2, p["x"]


def mapper(along):
    """(u, t, y) langs en mur -> Blender."""
    if along == "x":
        return lambda u, t, y: Vector((u, -t, y))
    return lambda u, t, y: Vector((t, -u, y))


def ubox(g, P, u0, u1, t0, t1, y0, y1, mat, bottom=False, top=True, grid=None):
    a, b = P(u0, t0, y0), P(u1, t1, y1)
    g.abox(a, b, mat, bottom=bottom, top=top, grid=grid)


def wall_piece(g, p, torches, y0=None, y1=None, windows=False):
    """Huggen mur: sokkel, gesims, bånd, endepiller og pilastre. Fladen ligger inden for kollisionen.

    `windows`: den øvre murkrans over et rum med dobbelt højde (bånd forneden i stedet for sokkel).
    """
    along, u0, u1, tc = wall_frame(p)
    P = mapper(along)
    y0 = p["y"] if y0 is None else y0
    y1 = p["y"] + p["sy"] if y1 is None else y1
    lintel = p.get("part") == "lintel"
    plinth = 0.0 if lintel else (0.3 if windows else 0.5)
    cb, ct = y0 + plinth, y1 - 0.45
    # Kælderens mange T-samlinger: 1 mm kortere mure, kernen 2 cm kortere og pilastrene 4 mm inde, så ingen flader
    # ligger oven i hinanden (stueetagens model er uændret).
    core_in, inset = 0.0, 0.0
    if ETAGE == "dungeon":
        inset = 0.004
        if not lintel:
            core_in, u0, u1 = 0.02, u0 + 0.001, u1 - 0.001
        # Murtoppene krydser hinanden i hjørnerne; kameraet ser dem ovenfra.
        y1 += 0.004 if along == "x" else 0.0
    if plinth:
        ubox(g, P, u0, u1, tc - HALF, tc + HALF, y0, y0 + plinth, "Kalk", bottom=windows)
    ubox(g, P, u0 + core_in, u1 - core_in, tc - CORE, tc + CORE, cb, ct, "Sten", bottom=lintel, grid=1.0)
    ubox(g, P, u0, u1, tc - HALF, tc + HALF, ct, y1, "Kalk", bottom=True)
    if lintel or y1 - y0 < 1.0:
        return
    if y0 < 0.1 and y1 > 4.5:
        ubox(g, P, u0, u1, tc - HALF, tc + HALF, DOOR_H - 0.12, DOOR_H + 0.1, "Kalk", bottom=True)
    # Endepiller (dørkarme) og pilastre hver 6. m på et fast gitter.
    for e0 in (u0, u1 - 0.45):
        ubox(g, P, e0, e0 + 0.45, tc - HALF + inset, tc + HALF - inset, cb, ct, "Kalk", top=False)
    near_torch = [(tx if along == "x" else tz) for tx, tz in torches if abs((tz if along == "x" else tx) - tc) < 1.0]
    k = math.ceil((u0 + 1.4) / 6)
    while k * 6 < u1 - 1.4:
        u = k * 6
        if all(abs(u - q) > 1.4 for q in near_torch):
            ubox(g, P, u - 0.3, u + 0.3, tc - HALF + inset, tc + HALF - inset, cb, ct, "Kalk", top=False)
        k += 1
    if windows:
        # Høje spidsbuevinduer med måneglas (kun i Gildesalens øvre mur, på begge sider).
        k = math.ceil((u0 + 2.0) / 6)
        while k * 6 + 3 < u1 - 2.0:
            u = k * 6 + 3
            for side in (-1, 1):
                t = tc + side * (CORE + 0.005)
                pts = [P(u - 0.7, t, y0 + 1.6), P(u + 0.7, t, y0 + 1.6), P(u + 0.7, t, y1 - 2.2)]
                for i in range(1, 6):
                    a = math.pi * i / 6
                    pts.append(P(u + math.cos(a) * 0.7, t, y1 - 2.2 + math.sin(a) * 1.0))
                pts.append(P(u - 0.7, t, y1 - 2.2))
                g.poly(pts if side > 0 else list(reversed(pts)), "Maaneglas")
                ubox(g, P, u - 0.05, u + 0.05, t - 0.03, t + 0.03, y0 + 1.6, y1 - 1.3, "Jern")
            k += 1


def door_arch(g, d):
    """Segmentbue under overliggeren i en døråbning."""
    along, at = d["axis"], d["at"]
    P = mapper(along)
    u0, u1 = d["from"], d["to"]
    w = u1 - u0
    rise = min(1.0, w * 0.22)
    n = 10
    pts = [(u0 + w * i / n, DOOR_H - rise + rise * math.sin(math.pi * i / n)) for i in range(n + 1)]
    for t, flip in ((at - HALF, False), (at + HALF, True)):
        for (ua, ya), (ub, yb) in zip(pts, pts[1:]):
            quad = [P(ua, t, ya), P(ub, t, yb), P(ub, t, DOOR_H), P(ua, t, DOOR_H)]
            g.poly(list(reversed(quad)) if flip ^ (along == "z") else quad, "Kalk")
    for (ua, ya), (ub, yb) in zip(pts, pts[1:]):
        quad = [P(ua, at - HALF, ya), P(ua, at + HALF, ya), P(ub, at + HALF, yb), P(ub, at - HALF, yb)]
        g.poly(quad if along == "x" else list(reversed(quad)), "Kalk")


def floor_rects(r):
    """Rummets gulv, med hul til trapper ned."""
    rects = [(r["x0"], r["z0"], r["x1"], r["z1"])]
    for p in LAYOUT["props"]:
        if p.get("part") != "stair_down":
            continue
        hx, hz = p["sx"] / 2, p["sz"] / 2
        hole = (p["x"] - hx, p["z"] - hz, p["x"] + hx, p["z"] + hz)
        out = []
        for x0, z0, x1, z1 in rects:
            if hole[0] >= x1 or hole[2] <= x0 or hole[1] >= z1 or hole[3] <= z0:
                out.append((x0, z0, x1, z1))
                continue
            if hole[1] > z0:
                out.append((x0, z0, x1, hole[1]))
            if hole[3] < z1:
                out.append((x0, hole[3], x1, z1))
            if hole[0] > x0:
                out.append((x0, max(z0, hole[1]), hole[0], min(z1, hole[3])))
            if hole[2] < x1:
                out.append((hole[2], max(z0, hole[1]), x1, min(z1, hole[3])))
        rects = out
    return rects


# --- Snavs og fugt (vertex-farver) ----------------------------------------------------
# Teksturerne gentager sig hver 1-3 m; vertex-farverne lægger variation i stor skala ovenpå: opstigende fugt
# forneden på murene, sod over faklerne, pletter og mørkere gulv langs murene. Spillet ganger dem på farven.


def soot_spots():
    """Faklernes flammer i Blender-koordinater."""
    wt = LAYOUT["wallTorch"]
    out = []
    for p in LAYOUT["props"]:
        if p["kind"] == "torch":
            out.append(to_blender(p["x"], wt["flame"]["y"], p["z"]))
    return out


SOOT = None


def wall_vcol(p, mat):
    global SOOT
    if mat in ("Lys", "Maaneglas", "Guld", "Jern", "Blod"):
        return (1.0, 1.0, 1.0)
    if mat not in ("Sten", "Kalk"):
        f = 1.0 + 0.1 * noise.noise(p * 0.3)
        return (f, f, f)
    if SOOT is None:
        SOOT = soot_spots()
    f = 1.0 + 0.16 * noise.noise(p * 0.16) + 0.07 * noise.noise(p * 0.7 + Vector((5, 1, 3)))
    damp = 0.0
    if p.z < 1.6 and p.z >= -0.01:
        damp = (1.0 - max(p.z, 0.0) / 1.6) * (0.8 + 0.4 * noise.noise(p * 0.5))
    f *= 1.0 - 0.3 * damp
    # Sod: en sort tunge op ad muren over flammen.
    for t in SOOT:
        dz = p.z - t.z
        if -0.3 < dz < 3.0:
            dxy = math.hypot(p.x - t.x, p.y - t.y)
            reach = 0.5 + 0.25 * max(dz, 0)
            if dxy < reach:
                f *= 1.0 - 0.6 * (1 - dxy / reach) * (1 - max(dz, 0) / 3.0)
    if ETAGE == "dungeon":
        # Under jorden: fugten står højere, vandet har løbet i striber, og Kloakkens mure er grønne af alger forneden.
        wet = max(0.0, 1.0 - max(p.z, 0.0) / 3.2) * (0.7 + 0.5 * noise.noise(p * 0.45 + Vector((9, 2, 4))))
        run = max(0.0, noise.noise(Vector((p.x * 1.3, p.y * 1.3, p.z * 0.12))) - 0.15)
        f = max(0.2, min(1.1, f * (0.9 - 0.22 * wet - 0.6 * run)))
        s = ROOMS[CHANNEL_ROOM]
        green = wet if s["x0"] - 1 < p.x < s["x1"] + 1 and s["z0"] - 1 < -p.y < s["z1"] + 0.3 else wet * 0.2
        return (f * (1 - 0.4 * green), f * (1 - 0.06 * green), f * (1 - 0.5 * green))
    f = max(0.25, min(1.15, f))
    return (f * (1 - 0.06 * damp), f * (1 + 0.02 * damp), f * (1 - 0.12 * damp))


def floor_vcol(p, mat):
    gx, gz = p.x, -p.y
    edge = 99.0
    for r in LAYOUT["rooms"]:
        if r["x0"] <= gx <= r["x1"] and r["z0"] <= gz <= r["z1"]:
            edge = min(gx - r["x0"], r["x1"] - gx, gz - r["z0"], r["z1"] - gz)
            break
    f = 1.0 + 0.14 * noise.noise(p * 0.2) + 0.06 * noise.noise(p * 0.9 + Vector((2, 7, 1)))
    # Mørkere langs murene (snavs og skygge i hjørnerne).
    f *= 0.62 + 0.38 * min(1.0, max(0.0, edge - 0.6) / 1.6)
    f = max(0.3, min(1.15, f))
    if ETAGE == "dungeon":
        f *= 0.5 if mat == "Marmor" else 0.85
        if channel_height(gx, gz) < 0 or (CHANNEL["x0"] <= gx <= CHANNEL["x1"] and CHANNEL["z0"] <= gz <= CHANNEL["z1"]):
            return (f * 0.42, f * 0.55, f * 0.32)
    return (f, f * 0.98, f * 0.95)


def build_floors_fase2():
    g = Geo("Gulv", vcol=floor_vcol)
    for r in LAYOUT["rooms"]:
        if r["id"] == CHANNEL_ROOM:
            channel_floor_fase2(g, r)
            continue
        mat = FLOOR_BY_ROOM.get(r["id"], FLOOR_BY_KIND.get(r["kind"], "Gulv"))
        for x0, z0, x1, z1 in floor_rects(r):
            g.gpoly([to_blender(x0, 0, z0), to_blender(x1, 0, z0), to_blender(x1, 0, z1), to_blender(x0, 0, z1)][::-1], mat, 1.5)
    return g


def build_walls(g):
    torches = torch_spots()
    for p in LAYOUT["props"]:
        if p["kind"] == "block" and p.get("part") in ("wall", "lintel"):
            wall_piece(g, p, torches)
    for d in LAYOUT["doors"]:
        if d["kind"] in ("secret", "gate") or d["b"] is None:
            continue
        door_arch(g, d)
    # Dobbelt loftshøjde: murkrans fra loftet op til 2 × loftet, med vinduer.
    for r in LAYOUT["rooms"]:
        if not r.get("doubleHeight"):
            continue
        x0, x1, z0, z1 = r["x0"], r["x1"], r["z0"], r["z1"]
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        for c, sx, sz in (((cx, z0), x1 - x0 + T, T), ((cx, z1), x1 - x0 + T, T), ((x0, cz), T, z1 - z0 - T), ((x1, cz), T, z1 - z0 - T)):
            p = {"x": c[0], "z": c[1], "y": CEIL, "sx": sx, "sy": CEIL, "sz": sz}
            wall_piece(g, p, [], y0=CEIL + 0.01, y1=2 * CEIL, windows=True)


# --- Trapperne -----------------------------------------------------------------


def stair_up(g, p):
    """Hovedtrappen: bred stentrappe op mod nord til loftet, massiv under trinene, med brystværn."""
    x0, x1 = p["x"] - p["sx"] / 2, p["x"] + p["sx"] / 2
    z0, z1 = p["z"] - p["sz"] / 2, p["z"] + p["sz"] / 2
    H = p["sy"]
    # I kælderen går trappen op i skakten i loftet, så brystværnet er lavere øverst.
    rail = 0.6 if ETAGE == "dungeon" else 1.0
    n = 28
    run = (z1 - z0) / n
    for i in range(n):
        za, zb = z0 + i * run, z0 + (i + 1) * run
        y = H * (i + 1) / n
        g.abox(to_blender(x0 + 0.5, 0, za), to_blender(x1 - 0.5, y, zb), "Kalk" if i % 2 else "Gulv")
    for xa, xb in ((x0, x0 + 0.5), (x1 - 0.5, x1)):
        # Brystværnet følger trappen (skrå top), 1 m over trinene.
        pts_bot = [to_blender(xa, 0, z0), to_blender(xb, 0, z0), to_blender(xb, 0, z1), to_blender(xa, 0, z1)]
        pts_top = [to_blender(xa, 1.1, z0), to_blender(xb, 1.1, z0), to_blender(xb, H + rail, z1), to_blender(xa, H + rail, z1)]
        for a, b in ((0, 1), (1, 2), (2, 3), (3, 0)):
            g.poly([pts_bot[a], pts_bot[b], pts_top[b], pts_top[a]][::-1], "Sten")
        g.poly(pts_top[::-1], "Kalk")
    # Stolper med kugler ved foden.
    for x in (x0 + 0.25, x1 - 0.25):
        g.abox(to_blender(x - 0.35, 0, z0 - 0.35), to_blender(x + 0.35, 1.5, z0 + 0.35), "Kalk")
        g.blob(tuple(to_blender(x, 1.75, z0)), (0.25, 0.25, 0.25), 10, 6, "Kalk")


def stair_down(g, p):
    """Kældertrappen: en skakt med trin ned mod syd, brystning på tre sider og en låst jernlåge mod nord."""
    x0, x1 = p["x"] - p["sx"] / 2, p["x"] + p["sx"] / 2
    z0, z1 = p["z"] - p["sz"] / 2, p["z"] + p["sz"] / 2
    depth = 4.0
    # Skaktens vægge og bund.
    for a, b in (((x0, z0), (x1, z0)), ((x1, z0), (x1, z1)), ((x1, z1), (x0, z1)), ((x0, z1), (x0, z0))):
        g.poly([to_blender(a[0], -depth, a[1]), to_blender(b[0], -depth, b[1]), to_blender(b[0], 0, b[1]), to_blender(a[0], 0, a[1])], "Sten")
    g.poly([to_blender(x0, -depth, z0), to_blender(x1, -depth, z0), to_blender(x1, -depth, z1), to_blender(x0, -depth, z1)][::-1], "Beg")
    n = 14
    run = (z1 - z0 - 0.5) / n
    for i in range(n):
        za = z1 - 0.5 - (i + 1) * run
        y = -depth * (i + 1) / (n + 2)
        g.abox(to_blender(x0 + 0.4, -depth, za), to_blender(x1 - 0.4, y, za + run), "Kalk")
    # Brystning og låge.
    for (ax, az), (bx, bz) in (((x0, z0), (x1, z0 + 0.35)), ((x0, z0), (x0 + 0.35, z1)), ((x1 - 0.35, z0), (x1, z1))):
        g.abox(to_blender(ax, 0, az), to_blender(bx, p["sy"], bz), "Kalk")
    for i in range(16):
        x = x0 + 0.5 + i * (x1 - x0 - 1.0) / 15
        g.abox(to_blender(x - 0.03, 0, z1 - 0.2), to_blender(x + 0.03, p["sy"] + 0.25, z1 - 0.14), "Jern")
    g.abox(to_blender(x0 + 0.35, p["sy"] - 0.1, z1 - 0.22), to_blender(x1 - 0.35, p["sy"], z1 - 0.12), "Jern")
    g.abox(to_blender(x0 + 0.35, 0.3, z1 - 0.22), to_blender(x1 - 0.35, 0.38, z1 - 0.12), "Jern")


# --- Udsmykning ----------------------------------------------------------------

WALL_DECOR = {
    "ground_vestibule": "banner",
    "ground_stairhall": "painting",
    "ground_portraits": "painting",
    "ground_mirrors": "mirror",
    "ground_banquet": "banner_painting",
    "ground_library": None,
    "ground_north": "painting",
    "ground_chapel": "banner_black",
    "ground_sacristy": "banner_black",
    "ground_gatehouse": "banner",
}


def wall_decor(meshes, col):
    """Malerier, spejle og faner på murene, fri af døre, fakler og høje møbler."""
    torches = torch_spots()
    tall = []
    for p in LAYOUT["props"]:
        if p["kind"] == "block" and p.get("part") in SIZES and p["sy"] > 1.2:
            c, s = abs(math.cos(p["rotY"])), abs(math.sin(p["rotY"]))
            tall.append((p["x"], p["z"], p["sx"] / 2 * c + p["sz"] / 2 * s, p["sx"] / 2 * s + p["sz"] / 2 * c))
    count = 0
    for r in LAYOUT["rooms"]:
        kind = WALL_DECOR.get(r["id"])
        if not kind:
            continue
        sides = (
            ("s", "x", r["z0"], r["x0"], r["x1"], 0.0),
            ("n", "x", r["z1"], r["x0"], r["x1"], math.pi),
            ("w", "z", r["x1"], r["z0"], r["z1"], -math.pi / 2),
            ("e", "z", r["x0"], r["z0"], r["z1"], math.pi / 2),
        )
        for side, axis, at, a, b, rot in sides:
            doors = [d for d in LAYOUT["doors"] if d["axis"] == axis and abs(d["at"] - at) < 1e-6]
            step = 4.0 if kind != "mirror" else 3.0
            n = int((b - a - 2.0) // step)
            if n < 1:
                continue
            start = (a + b) / 2 - (n - 1) * step / 2
            for i in range(n):
                u = start + i * step
                if any(d["from"] - 1.4 < u < d["to"] + 1.4 for d in doors):
                    continue
                # Fakler sidder midt på murene.
                inward = 1 if side in ("s", "e") else -1
                face = at + inward * HALF
                pos = (u, face) if axis == "x" else (face, u)
                if any(math.hypot(tx - pos[0], tz - pos[1]) < 1.6 for tx, tz in torches):
                    continue
                if any(abs(px - pos[0]) < hx + 1.0 and abs(pz - pos[1]) < hz + 1.0 for px, pz, hx, hz in tall):
                    continue
                name = kind
                if kind == "painting":
                    name = f"painting_{rng.randrange(4)}"
                elif kind == "banner_painting":
                    name = "banner" if i % 2 == 0 else f"painting_{rng.randrange(4)}"
                y = 2.3 if name.startswith("painting") else (0.6 if name == "mirror" else 2.4)
                place(meshes, name, col, to_blender(pos[0], y, pos[1]), rot, label=f"{name}_{r['id']}_{side}{i}")
                count += 1
    log(f"{count} ting på murene")


def rugs_and_stains(g):
    """Løbere, blod, pentagram og sti i haven: flade ting på gulvet (ingen kollision)."""

    def rug(x0, z0, x1, z1, mat="Stof", y=0.012):
        g.poly([to_blender(x0, y, z0), to_blender(x1, y, z0), to_blender(x1, y, z1), to_blender(x0, y, z1)][::-1], mat)

    # Røde løbere fra porten til Gildesalen og ned midt i den.
    rug(-1.6, -57.4, 1.6, -40.6)
    rug(-1.6, -39.4, 1.6, -31.0)
    rug(-1.8, -17.4, 1.8, 7.0)
    rug(-1.2, 14.6, 1.2, 21.4)
    # Kapellets midtergang hen til alteret.
    rug(29.0, 27.8, 56.5, 30.2, "SortStof")
    # Blod: under alteret, i køkkenet ved slagtebænkene og i Tjenergangen.
    for cx, cz, rr in ((56.6, 29.0, 1.4), (-38.0, -18.0, 1.1), (-35.0, 3.0, 0.8), (-46.0, -1.0, 0.7)):
        pts = []
        for i in range(14):
            a = 2 * math.pi * i / 14
            k = rr * rng.uniform(0.6, 1.15)
            pts.append(to_blender(cx + math.cos(a) * k, 0.008, cz + math.sin(a) * k))
        g.poly(pts[::-1], "Blod")
    # Pentagram i Det forbudte bibliotek (ring og stjerne af blod).
    cx, cz, R = 64.0, -20.0, 2.6
    for i in range(32):
        a0, a1 = 2 * math.pi * i / 32, 2 * math.pi * (i + 1) / 32
        pts = [to_blender(cx + math.cos(a) * rr, 0.009, cz + math.sin(a) * rr) for a, rr in ((a0, R), (a1, R), (a1, R - 0.12), (a0, R - 0.12))]
        g.poly(pts[::-1], "Blod")
    star = [(cx + math.cos(math.pi / 2 + i * 4 * math.pi / 5) * (R - 0.12), cz + math.sin(math.pi / 2 + i * 4 * math.pi / 5) * (R - 0.12)) for i in range(6)]
    for (ax, az), (bx, bz) in zip(star, star[1:]):
        dx, dz = bx - ax, bz - az
        ln = math.hypot(dx, dz)
        nx, nz = -dz / ln * 0.05, dx / ln * 0.05
        g.poly([to_blender(ax + nx, 0.0095, az + nz), to_blender(bx + nx, 0.0095, bz + nz), to_blender(bx - nx, 0.0095, bz - nz), to_blender(ax - nx, 0.0095, az - nz)][::-1], "Blod")
    # Flisesti i haven (kors fra porten til mausoleet og fra kapellet til orangeriet).
    rug(-1.5, 22.6, 1.5, 57.4, "Gulv", 0.02)
    rug(-27.4, 31.5, -1.5, 34.5, "Gulv", 0.02)
    rug(1.5, 31.5, 27.4, 34.5, "Gulv", 0.02)


def chandeliers(meshes, col, g):
    """Lysekroner i Gildesalen, i kæder fra bjælker i dobbelt højde (over kameraet).

    De andre rum har intet loft at hænge dem i (kameraet ser ovenfra), og en bjælke i 6-7 m skærer billedet.
    """
    hangs = []
    banquet = ROOMS.get("ground_banquet")
    if banquet:
        top = 2 * CEIL - 0.6
        for z in (-10.0, -2.0, 6.0):
            g.abox(to_blender(banquet["x0"], top, z - 0.25), to_blender(banquet["x1"], top + 0.5, z + 0.25), "Trae", bottom=True)
            for x in (-8.0, 8.0):
                hangs.append((x, z, top, 8.0))
    for x, z, top, y in hangs:
        g.cylinder(to_blender(x, y + 0.9, z), to_blender(x, top, z), 0.03, 0.03, 4, "Jern", caps=False, smooth=False)
        place(meshes, "chandelier", col, to_blender(x, y, z), label=f"chandelier_{x}_{z}")


# ---------------------------------------------------------------------------
# Fangekælderen: eget inventar, gitterdøre, kloak og udsmykning
# ---------------------------------------------------------------------------
# Modulerne her bygges kun på etagen "dungeon" (se floor_kit), så stueetagens tilfældige tal og modeller er uændrede.


def stamp(g, sub, m):
    """Læg en løs form (Geo) ind i g, flyttet med matricen m."""
    for f, mat, sm in zip(sub.f, sub.mat, sub.smooth):
        g.poly([m @ sub.v[i] for i in f], mat, sm)


def at(x, y, z, rz=0.0, rx=0.0, ry=0.0, s=1.0):
    return Matrix.Translation((x, y, z)) @ Euler((rx, ry, rz), "XYZ").to_matrix().to_4x4() @ Matrix.Scale(s, 4)


def ring(g, c, u, v, rad, thick, n, mat, sides=3):
    """En ring af runde stænger i planen udspændt af u og v."""
    c, u, v = Vector(c), Vector(u), Vector(v)
    pts = [c + u * (math.cos(2 * math.pi * i / n) * rad) + v * (math.sin(2 * math.pi * i / n) * rad) for i in range(n)]
    for i in range(n):
        g.cylinder(pts[i], pts[(i + 1) % n], thick, thick, sides, mat, caps=False, smooth=False)


def chain(g, p0, p1, link=0.085):
    """Kæde af led, der skiftevis er drejet 90 grader."""
    p0, p1 = Vector(p0), Vector(p1)
    axis = (p1 - p0).normalized()
    helper = Vector((0, 0, 1)) if abs(axis.z) < 0.9 else Vector((1, 0, 0))
    a = axis.cross(helper).normalized()
    b = axis.cross(a)
    n = max(1, round((p1 - p0).length / link))
    for i in range(n):
        ring(g, p0.lerp(p1, (i + 0.5) / n), axis * 1.25, (a if i % 2 else b) * 0.7, link * 0.5, 0.009, 6, "Jern")


SKULL = None


def skull(g, x, y, z, rz=0.0, rx=0.0, s=1.0):
    """Kranium (ca. 70 trekanter) med ansigtet mod -Y og midten i punktet."""
    global SKULL
    if SKULL is None:
        k = SKULL = Geo("kranie")
        k.blob((0, 0.015, 0.02), (0.075, 0.098, 0.085), 8, 4, "Knogle")
        k.box((0, -0.055), 0.048, 0.036, -0.105, -0.02, "Knogle", taper=1.15, bottom=True)
        for sx in (-1, 1):
            c = Vector((sx * 0.03, -0.0995, 0.002))
            k.poly([c + Vector((math.cos(math.pi * i / 3) * 0.021, 0, math.sin(math.pi * i / 3) * 0.021)) for i in range(6)], "Beg")
        k.poly([(-0.011, -0.0985, -0.045), (0.011, -0.0985, -0.045), (0, -0.0985, -0.018)], "Beg")
        k.poly([(-0.034, -0.0965, -0.078), (0.034, -0.0965, -0.078), (0.034, -0.0965, -0.072), (-0.034, -0.0965, -0.072)], "Beg")
    stamp(g, SKULL, at(x, y, z, rz, rx, s=s))


def bone(g, p0, p1, r=0.02):
    """Rørknogle med led i enderne."""
    g.cylinder(p0, p1, r, r, 5, "Knogle", caps=False)
    for p in (p0, p1):
        g.blob(p, (r * 1.8, r * 1.8, r * 1.8), 6, 3, "Knogle")


def ribcage(g, m, ribs=7):
    """Brystkasse med rygrad langs +Y, ryggen mod -Z."""
    k = Geo("ribben")
    for i in range(ribs):
        y = i * 0.055
        w = 0.15 - 0.012 * abs(i - 3)
        pts = [Vector((math.sin(a) * w, y - 0.04 * (1 - math.cos(a)) * 0.5, 0.1 - math.cos(a) * 0.1)) for a in [math.pi * j / 5 * 0.88 for j in range(6)]]
        for sx in (-1, 1):
            q = [Vector((p.x * sx, p.y, p.z)) for p in pts]
            for a, b in zip(q, q[1:]):
                k.cylinder(a, b, 0.009, 0.009, 4, "Knogle", caps=False)
    for i in range(12):
        k.box((0, -0.12 + i * 0.045), 0.022, 0.017, -0.02, 0.02, "Knogle", bottom=True)
    stamp(g, k, m)


def pool(g, cx, cz, rr, mat="Blod", y=0.008, n=44):
    """En plet på gulvet med uregelmæssig kant (spillets x og z)."""
    ph = rng.uniform(0, 9)
    pts = []
    for i in range(n):
        a = 2 * math.pi * i / n
        k = rr * (0.8 + 0.2 * math.sin(a * 2 + ph) + 0.1 * math.sin(a * 3 + ph * 2) + 0.05 * math.sin(a * 7 + ph * 3))
        pts.append(to_blender(cx + math.cos(a) * k, y, cz + math.sin(a) * k))
    g.poly(pts[::-1], mat)


# --- Moduler med kasse i layoutet -------------------------------------------------


def kit_cot(g):
    """Fangens briks: rå planker på bukke, halmmadras, et laset tæppe og en fodlænke."""
    w, h, d = dims("cot")
    for x in (-w / 2 + 0.2, w / 2 - 0.2):
        g.abox((x - 0.05, -d / 2 + 0.06, 0), (x + 0.05, d / 2 - 0.02, 0.24), "Trae")
    for i in range(4):
        y = -d / 2 + i * d / 4
        g.abox((-w / 2 + 0.02 * (i % 2), y + 0.01, 0.24), (w / 2 - 0.03 * ((i + 1) % 2), y + d / 4 - 0.01, 0.29), "Trae", bottom=True)
    g.blob((0, 0, 0.33), (w / 2 - 0.04, d / 2 - 0.06, 0.1), 16, 6, "Halm", rough=0.35, seed=2)
    g.blob((-w / 2 + 0.24, 0, 0.42), (0.17, 0.27, 0.07), 10, 5, "Lin", rough=0.4, seed=5)
    g.blob((0.42, 0.02, 0.38), (0.48, d / 2 - 0.03, 0.09), 14, 5, "Lin", rough=0.5, seed=8)
    # Tæppet hænger ned foran, med laset kant.
    xs = [0.05 + 0.1 * i for i in range(9)]
    for i, (a, b) in enumerate(zip(xs, xs[1:])):
        za, zb = 0.1 + 0.07 * (i % 3), 0.1 + 0.07 * ((i + 1) % 3)
        g.poly([(a, -d / 2, za), (b, -d / 2, zb), (b, -d / 2 + 0.06, 0.42), (a, -d / 2 + 0.06, 0.42)], "Lin")
    for i in range(14):
        x, y = rng.uniform(-w / 2 + 0.1, w / 2 - 0.1), rng.uniform(-d / 2 + 0.1, d / 2 - 0.1)
        a = rng.uniform(0, 6.28)
        g.cylinder((x, y, 0.36), (x + math.cos(a) * 0.14, y + math.sin(a) * 0.14, 0.4), 0.005, 0.005, 3, "Halm", caps=False, smooth=False)
    chain(g, (w / 2 - 0.06, -d / 2 + 0.05, 0.22), (w / 2 - 0.16, -d / 2 + 0.05, 0.03))
    ring(g, (w / 2 - 0.22, -d / 2 + 0.07, 0.02), (1, 0, 0), (0, 1, 0), 0.06, 0.012, 8, "Jern", 4)


def kit_bucket(g):
    """Træspand med jernbånd og uappetitligt indhold."""
    g.lathe([(0.17, 0), (0.22, 0.36)], 12, "Trae", smooth=False, cap_top=False)
    g.lathe([(0.2, 0.36), (0.175, 0.24)], 12, "Trae", cap_top=False)
    g.lathe([(0.22, 0.36), (0.2, 0.36)], 12, "Trae", smooth=False, cap_top=False)
    g.lathe([(0.178, 0.25)], 12, "Slim")
    for z, r in ((0.07, 0.184), (0.28, 0.212)):
        g.cylinder((0, 0, z - 0.015), (0, 0, z + 0.015), r, r + 0.003, 12, "Jern", caps=False)
    pts = [Vector((math.cos(math.pi * i / 8) * 0.22, -math.sin(math.pi * i / 8) * 0.17, 0.33 + math.sin(math.pi * i / 8) * 0.1)) for i in range(9)]
    for a, b in zip(pts, pts[1:]):
        g.cylinder(a, b, 0.008, 0.008, 4, "Jern", caps=False)


def kit_bones(g):
    """En død fange: skelettet ligger, hvor han faldt, med laser af tøj."""
    g.blob((0.05, 0.02, 0.0), (0.55, 0.36, 0.035), 14, 4, "Lin", rough=0.8, seed=3)
    ribcage(g, at(-0.1, 0.02, 0.06, rz=math.radians(80)))
    skull(g, -0.56, 0.12, 0.1, rz=math.radians(50), rx=math.radians(-25))
    g.blob((0.14, 0.02, 0.09), (0.09, 0.13, 0.06), 8, 4, "Knogle", rough=0.5)
    for p0, p1 in (((0.18, 0.1, 0.07), (0.5, 0.3, 0.05)), ((0.5, 0.3, 0.05), (0.62, -0.04, 0.04)), ((0.18, -0.08, 0.07), (0.58, -0.16, 0.05)),
                   ((0.58, -0.16, 0.05), (0.35, -0.45, 0.04)), ((-0.36, 0.2, 0.08), (-0.2, 0.46, 0.04)), ((-0.2, 0.46, 0.04), (0.06, 0.5, 0.03)),
                   ((-0.38, -0.14, 0.08), (-0.45, -0.42, 0.04)), ((-0.45, -0.42, 0.04), (-0.2, -0.52, 0.03))):
        bone(g, p0, p1, 0.016)
    ring(g, (0.36, -0.43, 0.04), (1, 0, 0), (0, 0.8, 0.5), 0.06, 0.012, 8, "Jern", 4)
    chain(g, (0.42, -0.45, 0.03), (0.66, -0.5, 0.02))


def kit_torture_rack(g):
    """Pinebænken: ramme på kraftige ben, en valse med håndspag i hver ende, reb, remme og blod."""
    w, h, d = dims("torture_rack")
    for x in (-w / 2 + 0.06, w / 2 - 0.2):
        g.abox((x, -d / 2, 0.56), (x + 0.14, d / 2, 0.76), "Trae", bottom=True)
        for y in (-d / 2 + 0.1, -0.08, d / 2 - 0.26):
            g.abox((x, y, 0), (x + 0.14, y + 0.16, 0.56), "Trae")
        g.abox((x + 0.03, -d / 2 + 0.1, 0.16), (x + 0.11, d / 2 - 0.1, 0.25), "Trae", bottom=True)
        for y in (-d / 2 + 0.05, d / 2 - 0.1):
            g.abox((x - 0.006, y, 0.55), (x + 0.146, y + 0.05, 0.77), "Jern", bottom=True)
    for i in range(6):
        y = -0.84 + i * 0.28
        g.abox((-w / 2 + 0.2, y + 0.012, 0.66), (w / 2 - 0.2, y + 0.268, 0.72), "Trae", bottom=True)
    for sy in (-1, 1):
        y = sy * (d / 2 - 0.2)
        for x in (-w / 2 + 0.07, w / 2 - 0.19):
            g.abox((x, y - 0.1, 0.76), (x + 0.12, y + 0.1, 0.98), "Trae")
        g.cylinder((-w / 2 + 0.1, y, 0.86), (w / 2 - 0.1, y, 0.86), 0.085, 0.085, 10, "Trae")
        for x in (-0.22, 0.22):
            g.cylinder((x - 0.05, y, 0.86), (x + 0.05, y, 0.86), 0.1, 0.1, 10, "Reb")
            end = (x * 0.9, y - sy * 0.5, 0.76)
            g.cylinder((x, y, 0.95), end, 0.012, 0.012, 5, "Reb", caps=False)
            ring(g, end, (1, 0, 0), (0, 0.4, 0.9), 0.06, 0.016, 8, "Laeder", 4)
        # Håndspag i enden af valsen.
        for a in (0.35, 0.35 + math.pi / 2):
            v = Vector((0, math.cos(a), math.sin(a))) * 0.15
            c = Vector((w / 2 - 0.04, y, 0.86))
            g.cylinder(c - v, c + v, 0.018, 0.018, 5, "Trae")
    g.poly([(-0.2, -0.3, 0.7225), (0.16, -0.36, 0.7225), (0.3, 0.02, 0.7225), (0.1, 0.4, 0.7225), (-0.12, 0.3, 0.7225), (-0.28, 0.05, 0.7225)], "Blod")


def kit_iron_maiden(g):
    """Jernjomfruen: en kvindeformet jernkiste med åbne låger og pigge indvendig."""
    w, h, d = dims("iron_maiden")
    g.abox((-0.5, -0.02, 0), (0.5, d / 2, 0.1), "Jern")
    # Profil (halv bredde, højde) af skroget: smal ved fødderne, bred ved skuldrene.
    prof = [(0.3, 0.1), (0.36, 0.5), (0.4, 1.0), (0.44, 1.45), (0.36, 1.68), (0.2, 1.8)]
    back, front = d / 2 - 0.02, 0.02
    for (wa, za), (wb, zb) in zip(prof, prof[1:]):
        g.poly([(wa, back, za), (-wa, back, za), (-wb, back, zb), (wb, back, zb)], "Jern")
        g.poly([(-wa, back - 0.03, za), (wa, back - 0.03, za), (wb, back - 0.03, zb), (-wb, back - 0.03, zb)], "Beg")
        for s in (-1, 1):
            g.poly([(s * wa, front, za), (s * wa, back, za), (s * wb, back, zb), (s * wb, front, zb)][::s], "Jern")
            g.poly([(s * (wa - 0.03), front, za), (s * (wa - 0.03), back, za), (s * (wb - 0.03), back, zb), (s * (wb - 0.03), front, zb)][::-s], "Beg")
            g.poly([(s * wa, front, za), (s * wb, front, zb), (s * (wb - 0.03), front, zb), (s * (wa - 0.03), front, za)][::-s], "Jern")
            # Lågen: den halve forside, slået 90 grader ud.
            lo = front - wa, front - wb
            for off in (0.0, 0.035):
                xa, xb = s * (wa - off), s * (wb - off)
                g.poly([(xa, front, za), (xa, lo[0], za), (xb, lo[1], zb), (xb, front, zb)][::-s if off == 0 else s], "Jern")
            g.poly([(s * wa, lo[0], za), (s * (wa - 0.035), lo[0], za), (s * (wb - 0.035), lo[1], zb), (s * wb, lo[1], zb)][::-s], "Jern")
    # Hovedet: kuppel med et stift kvindeansigt og krave.
    g.lathe([(0.23, 1.76), (0.24, 1.82), (0.17, 1.86), (0.18, 2.02), (0.15, 2.17), (0.08, 2.26), (0.005, 2.3)], 14, "Jern", center=(0, 0.22), cap_top=False)
    for s in (-1, 1):
        g.blob((s * 0.06, 0.055, 2.05), (0.03, 0.015, 0.014), 6, 3, "Beg")
    g.box((0, 0.045), 0.014, 0.02, 1.95, 2.05, "Jern", taper=0.5)
    g.blob((0, 0.05, 1.91), (0.04, 0.015, 0.01), 6, 3, "Beg")
    # Pigge på bagvæggen og i lågerne.
    for z in (0.45, 0.75, 1.05, 1.35):
        for x in (-0.2, 0, 0.2):
            g.cylinder((x, back - 0.03, z), (x, back - 0.2, z), 0.016, 0.0015, 5, "Jern", caps=False)
        for s in (-1, 1):
            for y in (-0.1, -0.26):
                g.cylinder((s * 0.33, y, z), (s * 0.15, y, z), 0.016, 0.0015, 5, "Jern", caps=False)
    for z in (0.3, 0.9, 1.5):
        g.abox((-0.42, back - 0.005, z), (0.42, back + 0.015, z + 0.06), "Jern")
    g.poly([(-0.26, 0.36, 0.104), (-0.2, 0.0, 0.104), (0.15, -0.015, 0.104), (0.28, 0.3, 0.104)], "Blod")


def kit_wheel(g):
    """Radbrækningshjulet: et vognhjul rejst på en buk op ad muren, med remme og tørret blod."""
    c = Vector((0, -0.06, 1.28))
    R = 1.02
    n = 20
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        for r0, r1, y0, y1, mat in ((R - 0.13, R, -0.06, 0.06, "Trae"), (R, R + 0.02, -0.045, 0.045, "Jern")):
            q = [(r0, a0), (r1, a0), (r1, a1), (r0, a1)]
            pf = [c + Vector((math.cos(a) * r, y0, math.sin(a) * r)) for r, a in q]
            pb = [c + Vector((math.cos(a) * r, y1, math.sin(a) * r)) for r, a in q]
            g.poly(pf, mat)
            g.poly(pb[::-1], mat)
            g.poly([pf[1], pb[1], pb[2], pf[2]], mat)
            if mat == "Trae":
                g.poly([pf[0], pf[3], pb[3], pb[0]], mat)
    for i in range(10):
        a = 2 * math.pi * i / 10 + 0.15
        v = Vector((math.cos(a), 0, math.sin(a)))
        g.cylinder(c + v * 0.1, c + v * (R - 0.11), 0.04, 0.03, 6, "Trae", caps=False)
    g.cylinder(c + Vector((0, -0.14, 0)), c + Vector((0, 0.26, 0)), 0.14, 0.14, 12, "Trae")
    g.cylinder(c + Vector((0, -0.17, 0)), c + Vector((0, -0.13, 0)), 0.09, 0.11, 12, "Jern")
    for s in (-1, 1):
        g.poly([(s * 0.62, 0.12, 0), (s * 0.78, 0.12, 0), (s * 0.1, 0.12, 1.4), (s * -0.06, 0.12, 1.4)][::s], "Trae")
        g.poly([(s * 0.78, 0.12, 0), (s * 0.78, 0.24, 0), (s * 0.1, 0.24, 1.4), (s * 0.1, 0.12, 1.4)][::s], "Trae")
        for a in (0.72, -0.72):
            p = c + Vector((s * math.cos(a) * 0.93, -0.075, math.sin(a) * 0.93))
            ring(g, p, (1, 0, 0), (0, 0.5, 0.85), 0.075, 0.018, 8, "Laeder", 4)
    g.abox((-0.95, 0.08, 0), (0.95, 0.28, 0.12), "Trae")
    for x, z, ln in ((-0.5, 0.45, 0.2), (-0.1, 0.36, 0.16), (0.42, 0.42, 0.18)):
        g.poly([(x - 0.05, -0.1235, z + 0.02), (x + 0.015, -0.1235, z - ln), (x + 0.05, -0.1235, z)], "Blod")


def kit_brazier(g):
    """Kulbækken med brændejern i gløderne."""
    for i in range(3):
        a = 2 * math.pi * i / 3 + 0.3
        ca, sa = math.cos(a), math.sin(a)
        g.cylinder((ca * 0.4, sa * 0.4, 0), (ca * 0.2, sa * 0.2, 0.45), 0.02, 0.02, 5, "Jern")
        g.cylinder((ca * 0.2, sa * 0.2, 0.45), (ca * 0.38, sa * 0.38, 0.78), 0.02, 0.02, 5, "Jern")
    ring(g, (0, 0, 0.45), (1, 0, 0), (0, 1, 0), 0.21, 0.015, 12, "Jern", 4)
    g.lathe([(0.06, 0.58), (0.26, 0.64), (0.38, 0.76), (0.41, 0.86), (0.38, 0.86), (0.3, 0.76)], 16, "Jern", cap_top=False)
    g.lathe([(0.36, 0.8), (0.2, 0.845), (0.005, 0.85)], 12, "Beg", cap_top=False)
    for _ in range(26):
        a, r = rng.uniform(0, 6.28), 0.32 * math.sqrt(rng.random())
        g.blob((math.cos(a) * r, math.sin(a) * r, 0.87 - r * 0.1), (0.055, 0.045, 0.035), 5, 3, "Glod" if rng.random() < 0.7 else "Beg", rot=a, rough=0.5, seed=a)
    for a, ln in ((0.5, 0.42), (2.4, 0.4), (4.1, 0.42)):
        ca, sa = math.cos(a), math.sin(a)
        g.cylinder((ca * 0.1, sa * 0.1, 0.86), (ca * ln, sa * ln, 1.04), 0.011, 0.011, 5, "Jern")
        g.cylinder((ca * (ln - 0.08), sa * (ln - 0.08), 0.995), (ca * (ln + 0.04), sa * (ln + 0.04), 1.06), 0.02, 0.02, 5, "Laeder")


def kit_cage(g):
    """Bur i en kæde fra loftet, med en glemt fange. Kæden går op gennem hvælvet, hvis højde er forskellig fra bur til bur."""
    cy = -0.1
    chain(g, (0, cy, CEIL + 2.4), (0, cy, 2.1), 0.2)
    g.cylinder((0, cy, 0.3), (0, cy, 0.34), 0.44, 0.44, 12, "Jern", smooth=False)
    for z, r in ((0.8, 0.45), (1.35, 0.45), (1.75, 0.4)):
        ring(g, (0, cy, z), (1, 0, 0), (0, 1, 0), r, 0.016, 12, "Jern", 4)
    for i in range(12):
        a = 2 * math.pi * i / 12
        ca, sa = math.cos(a), math.sin(a)
        pts = [(ca * 0.44, cy + sa * 0.44, 0.34), (ca * 0.45, cy + sa * 0.45, 1.35), (ca * 0.4, cy + sa * 0.4, 1.75), (ca * 0.05, cy + sa * 0.05, 2.1)]
        for p, q in zip(pts, pts[1:]):
            g.cylinder(p, q, 0.012, 0.012, 4, "Jern", caps=False, smooth=False)
    # Fangen sidder sammensunket: bækken, ryg og ribben, kraniet hviler mod brystet.
    ribcage(g, at(0.05, cy + 0.2, 0.55, rx=math.radians(75)))
    g.blob((0.04, cy + 0.14, 0.42), (0.13, 0.09, 0.07), 8, 4, "Knogle", rough=0.5)
    skull(g, 0.1, cy + 0.04, 1.05, rz=math.radians(-15), rx=math.radians(25))
    for sx in (-1, 1):
        bone(g, (0.04 + sx * 0.09, cy + 0.1, 0.42), (0.04 + sx * 0.17, cy - 0.2, 0.68), 0.017)
        bone(g, (0.04 + sx * 0.17, cy - 0.2, 0.68), (0.02 + sx * 0.13, cy - 0.28, 0.37), 0.015)
    bone(g, (0.22, cy + 0.1, 0.86), (0.3, cy - 0.12, 0.62), 0.013)
    bone(g, (0.3, cy - 0.12, 0.62), (0.3, cy - 0.52, 0.72), 0.012)


def kit_dissection_table(g):
    """Dissektionsbordet: stenplade med blodrende, remme og et lig under et lagen."""
    w, h, d = dims("dissection_table")
    for y in (-d / 2 + 0.35, d / 2 - 0.35):
        g.abox((-0.35, y - 0.16, 0), (0.35, y + 0.16, 0.1), "Kalk")
        g.box((0, y), 0.27, 0.12, 0.1, h - 0.16, "Kalk")
    g.abox((-w / 2, -d / 2, h - 0.16), (w / 2, d / 2, h - 0.04), "Kalk", bottom=True)
    x, y = w / 2, d / 2
    for x0, x1, y0, y1 in ((-x, -x + 0.07, -y, y), (x - 0.07, x, -y, y), (-x + 0.07, x - 0.07, -y, -y + 0.07), (-x + 0.07, x - 0.07, y - 0.07, y)):
        g.abox((x0, y0, h - 0.04), (x1, y1, h), "Kalk")
    g.poly([(-0.5, -1.1, h - 0.036), (0.45, -1.1, h - 0.036), (0.5, -0.2, h - 0.036), (0.35, 0.7, h - 0.036), (-0.4, 0.5, h - 0.036)], "Blod")
    # Liget under lagnet (hovedet mod +Y): tværsnit (y, halv bredde, højde) langs kroppen.
    rows = [(-1.02, 0.17, 0.02), (-0.95, 0.19, 0.2), (-0.85, 0.2, 0.12), (-0.5, 0.21, 0.13), (-0.1, 0.25, 0.16), (0.2, 0.29, 0.2),
            (0.5, 0.31, 0.22), (0.68, 0.22, 0.13), (0.8, 0.15, 0.2), (0.92, 0.14, 0.2), (1.0, 0.13, 0.02)]
    grid = []
    for yy, hw, hh in rows:
        row = []
        for i in range(11):
            a = math.pi * i / 10
            k = 1 + 0.06 * math.sin(i * 2.6 + yy * 9)
            row.append((-math.cos(a) * (hw + 0.06) * k, yy, h - 0.035 + max(0.0, math.sin(a)) ** 0.8 * hh * k))
        grid.append(row)
    for lo, hi in zip(grid, grid[1:]):
        for i in range(10):
            g.poly([lo[i], lo[i + 1], hi[i + 1], hi[i]], "Lin", True)
    g.blob((0.0, 0.3, h + 0.155), (0.12, 0.17, 0.028), 10, 4, "Blod", rough=0.5)
    # Den ene arm er gledet ud over kanten.
    g.cylinder((0.3, 0.45, h + 0.06), (w / 2, 0.25, h + 0.03), 0.045, 0.036, 8, "Hud")
    g.cylinder((w / 2, 0.25, h + 0.03), (w / 2 + 0.03, 0.2, h - 0.24), 0.036, 0.026, 8, "Hud")
    g.blob((w / 2 + 0.035, 0.195, h - 0.31), (0.022, 0.04, 0.08), 8, 4, "Hud")
    for yy in (-0.55, 0.0):
        for s in (-1, 1):
            e = s * (w / 2 + 0.006)
            g.poly([(e, yy, h - 0.5), (e, yy + 0.07, h - 0.5), (e, yy + 0.07, h + 0.003), (e, yy, h + 0.003)][::s], "Laeder")
            g.poly([(s * 0.33, yy, h + 0.003), (e, yy, h + 0.003), (e, yy + 0.07, h + 0.003), (s * 0.33, yy + 0.07, h + 0.003)][::s], "Laeder")


def kit_blood_vat(g):
    """Det store kar i Blodkælderen: staver med jernbånd, fyldt med blod, der er løbet over."""
    w, h, d = dims("blood_vat")
    n = 24

    def rad(z):
        return 1.02 + 0.13 * (z - 0.1) / (h - 0.1)

    def p(a, r, z):
        return (math.cos(a) * r, math.sin(a) * r, z)

    for i in range(n):
        a0, a1 = 2 * math.pi * (i + 0.04) / n, 2 * math.pi * (i + 0.96) / n
        top = h - 0.04 * (i % 3)
        g.poly([p(a0, 1.02, 0.1), p(a1, 1.02, 0.1), p(a1, 1.15, top), p(a0, 1.15, top)], "Trae")
        g.poly([p(a0, 1.15, top), p(a1, 1.15, top), p(a1, 1.06, top), p(a0, 1.06, top)], "Trae")
        g.poly([p(a1, 1.05, h - 0.35), p(a0, 1.05, h - 0.35), p(a0, 1.06, top), p(a1, 1.06, top)], "Trae")
    g.cylinder((0, 0, 0.05), (0, 0, 1.6), 1.0, 1.1, n, "Beg", caps=False)
    for x in (-0.6, 0.0, 0.6):
        ln = math.sqrt(1 - x * x)
        g.abox((x - 0.08, -ln, 0), (x + 0.08, ln, 0.1), "Trae")
    for z in (0.3, 0.95, 1.6):
        g.cylinder((0, 0, z), (0, 0, z + 0.09), rad(z) + 0.012, rad(z) + 0.02, n, "Jern", caps=False)
    g.poly([p(2 * math.pi * i / n, 1.055, h - 0.2) for i in range(n)], "Blod")
    for a, ln, wd in ((-1.9, 1.1, 0.07), (-1.6, 0.6, 0.05), (-1.25, 1.5, 0.09), (-0.6, 0.8, 0.06), (-2.6, 0.9, 0.06)):
        g.poly([p(a + da, rad(z) + 0.026, z) for da, z in ((-wd, h - 0.1), (0, h - ln), (wd, h - 0.1))], "Blod")
    # Tappehane forneden og en øse på kanten.
    g.cylinder((0, -1.0, 0.45), (0, -1.19, 0.45), 0.045, 0.04, 8, "Jern")
    g.cylinder((0, -1.14, 0.45), (0, -1.14, 0.56), 0.015, 0.015, 5, "Jern")
    g.cylinder((0.5, -0.9, h - 0.18), (0.6, -1.06, h + 0.1), 0.015, 0.015, 5, "Trae")


def kit_cask_rack(g):
    """Lagte fade i to lag på et stativ, med haner og dryp, der ikke er vin."""
    w, h, d = dims("cask_rack")
    r = 0.56
    for y in (-0.42, 0.42):
        g.abox((-w / 2, y - 0.08, 0), (w / 2, y + 0.08, 0.12), "Trae")
        for x in (-1.82, -0.6, 0.6, 1.82):
            g.box((x, y), 0.09, 0.08, 0.12, 0.42, "Trae", taper=0.5)
    spots = [(-1.2, 0.12 + r), (0.0, 0.12 + r), (1.2, 0.12 + r), (-0.6, 0.12 + r + 0.95), (0.6, 0.12 + r + 0.95)]
    half = 0.62
    for k, (x, z) in enumerate(spots):
        prof = [(0.82, -half), (0.95, -half * 0.5), (1.0, 0.0), (0.95, half * 0.5), (0.82, half)]
        for (ka, ya), (kb, yb) in zip(prof, prof[1:]):
            g.cylinder((x, ya, z), (x, yb, z), r * ka, r * kb, 16, "Trae", caps=False)
        for s in (-1, 1):
            y = s * (half - 0.05)
            g.cylinder((x, y - 0.005, z), (x, y + 0.005, z), r * 0.8, r * 0.8, 16, "Trae")
        for y in (-half + 0.03, -half * 0.5, half * 0.5, half - 0.03):
            kk = 1 - 0.18 * (y / half) ** 2
            g.cylinder((x, y - 0.028, z), (x, y + 0.028, z), r * kk + 0.01, r * kk + 0.01, 16, "Jern", caps=False)
        g.cylinder((x, -half + 0.05, z - 0.3), (x, -half - 0.07, z - 0.3), 0.025, 0.02, 6, "Trae")
        if k in (0, 2, 4):
            g.poly([(x - 0.02, -half + 0.04, z - 0.32), (x + 0.005, -half + 0.04, z - 0.43), (x + 0.025, -half + 0.04, z - 0.32)], "Blod")


def skull_row(g, pts, s=1.0):
    """Kranier på række: (x, y, z, drejning)."""
    for x, y, z, rz in pts:
        skull(g, x, y, z, rz + rng.uniform(-0.15, 0.15), rng.uniform(-0.12, 0.12), s * rng.uniform(0.93, 1.05))


def kit_bone_pillar(g):
    """Søjle af knogler: ringe af kranier mellem stablede lårben om en kerne."""
    w, h, d = dims("bone_pillar")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.22), "Kalk")
    g.box((0, 0), w / 2 - 0.06, d / 2 - 0.06, 0.22, 0.32, "Kalk", taper=0.94)
    g.cylinder((0, 0, 0.3), (0, 0, h - 0.3), 0.47, 0.47, 14, "Beg", caps=False)
    g.box((0, 0), w / 2 - 0.12, d / 2 - 0.12, h - 0.42, h - 0.25, "Kalk", taper=1.12, bottom=True)
    g.abox((-w / 2, -d / 2, h - 0.25), (w / 2, d / 2, h), "Kalk", bottom=True)
    z = 0.38
    layer = 0
    while z < h - 0.55:
        off = 0.5 * (layer % 2)
        if layer % 5 == 4:
            n = 16
            ang = [2 * math.pi * (i + off) / n for i in range(n)]
            skull_row(g, [(math.cos(a) * 0.5, math.sin(a) * 0.5, z + 0.08, a + math.pi / 2) for a in ang])
            z += 0.2
        else:
            # Lårbensender, der stikker ud.
            n = 22
            for i in range(n):
                a = 2 * math.pi * (i + off + rng.uniform(-0.12, 0.12)) / n
                r = 0.52 + rng.uniform(-0.03, 0.04)
                k = rng.uniform(0.85, 1.12)
                g.blob((math.cos(a) * r, math.sin(a) * r, z + 0.055), (0.05, 0.072 * k, 0.06 * k), 5, 3, "Knogle", rot=a)
            z += 0.115
        layer += 1


def kit_bone_pile(g):
    """Bunke af knogler og kranier."""

    def surf(r):
        return max(0.03, 0.95 * (1 - (min(r, 0.9) / 0.9) ** 1.5))

    prof = [(0.82 - 0.11 * i, max(0.0, surf(0.82 - 0.11 * i) - 0.06)) for i in range(8)]
    g.lathe([(0.86, 0.0)] + prof, 16, "Knoglemuld")
    for _ in range(85):
        a, r = rng.uniform(0, 6.28), 0.76 * math.sqrt(rng.random())
        b, ln = rng.uniform(0, 6.28), rng.uniform(0.1, 0.17)
        dx, dy = math.cos(b) * ln, math.sin(b) * ln
        x, y = math.cos(a) * r, math.sin(a) * r
        # Hver knogle følger bunkens skråning.
        ends = []
        for px, py in ((x - dx, y - dy), (x + dx, y + dy)):
            k = min(1.0, 0.86 / max(0.01, math.hypot(px, py)))
            ends.append((px * k, py * k, surf(math.hypot(px, py)) + rng.uniform(-0.02, 0.03)))
        bone(g, ends[0], ends[1], rng.uniform(0.012, 0.021))
    for i in range(26):
        a = i * 2.4
        r = 0.76 * math.sqrt((i + 0.3) / 26)
        skull(g, math.cos(a) * r, math.sin(a) * r, surf(r) + 0.06, a + math.pi / 2 + rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.3))


def kit_sarcophagus_open(g):
    """Den tomme sarkofag: hul med rødt for, låget knækket og skubbet til side."""
    w, h, d = dims("sarcophagus_open")
    top = h - 0.12
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.1), "Kalk")
    g.box((0, 0), w / 2 - 0.03, d / 2 - 0.03, 0.1, 0.18, "Kalk", taper=0.97)
    x, y, t = w / 2 - 0.07, d / 2 - 0.07, 0.13
    for lo, hi in (((-x, -y, 0.18), (x, -y + t, top)), ((-x, y - t, 0.18), (x, y, top)), ((-x, -y + t, 0.18), (-x + t, y - t, top)), ((x - t, -y + t, 0.18), (x, y - t, top))):
        g.abox(lo, hi, "Kalk")
    xi, yi = x - t, y - t
    g.poly([(-xi, -yi, 0.32), (xi, -yi, 0.32), (xi, yi, 0.32), (-xi, yi, 0.32)], "Stof")
    e = 0.004
    for (ax, ay), (bx, by) in (((xi, -yi + e), (-xi, -yi + e)), ((xi - e, yi), (xi - e, -yi)), ((-xi, yi - e), (xi, yi - e)), ((-xi + e, -yi), (-xi + e, yi))):
        g.poly([(ax, ay, 0.32), (bx, by, 0.32), (bx, by, top - 0.12), (ax, ay, top - 0.12)], "Stof")
    g.blob((-xi + 0.25, 0, 0.36), (0.16, 0.26, 0.07), 10, 4, "Stof", rough=0.2)
    for s in (-1, 1):
        for i in range(5):
            px = -w / 2 + 0.12 + i * (w - 0.24) / 4
            yf = s * y
            g.abox((px - 0.03, min(yf, yf + s * 0.025), 0.22), (px + 0.03, max(yf, yf + s * 0.025), top - 0.04), "Kalk")
    # Lågets to stykker: det ene ligger skævt over fodenden, det andet er væltet ned i åbningen.
    lid = Geo("laag")
    lid.box((0, 0), 0.5, d / 2 - 0.1, 0, 0.1, "Kalk", taper=0.95, bottom=True)
    stamp(g, lid, at(0.6, 0.0, top + 0.005, rz=math.radians(7)))
    piece = Geo("laag2")
    piece.box((0, 0), 0.26, 0.28, 0, 0.09, "Kalk", taper=0.9, bottom=True)
    stamp(g, piece, at(-0.2, 0.06, top - 0.3, rz=0.5, rx=0.5))


def kit_skull_altar(g):
    """Kraniealteret i Ossuariet: stenblok med nicher af kranier, en pyramide af kranier og nedbrændte lys."""
    w, h, d = dims("altar")
    g.abox((-w / 2, -d / 2, 0), (w / 2, d / 2, 0.15), "Kalk")
    g.abox((-w / 2 + 0.2, -d / 2 + 0.24, 0.15), (w / 2 - 0.2, d / 2, h - 0.15), "Beg")
    for x in (-w / 2 + 0.1, -0.62, 0.42, w / 2 - 0.3):
        g.abox((x, -d / 2 + 0.08, 0.15), (x + 0.2, d / 2 - 0.01, h - 0.15), "Kalk")
    g.abox((-w / 2, -d / 2, h - 0.15), (w / 2, d / 2, h), "Kalk", bottom=True)
    for row in range(5):
        z = 0.25 + row * 0.175
        for x0, x1 in ((-w / 2 + 0.3, -0.62), (-0.42, 0.42), (0.62, w / 2 - 0.3)):
            n = int((x1 - x0) / 0.165)
            skull_row(g, [(x0 + (i + 0.5) * (x1 - x0) / n, -d / 2 + 0.2, z, 0.0) for i in range(n)])
    for row in range(4):
        n = 5 - row
        skull_row(g, [((i - (n - 1) / 2) * 0.17, 0.2, h + 0.1 + row * 0.15, 0.0) for i in range(n)])
        if row < 3:
            skull_row(g, [((i - (n - 2) / 2) * 0.17, 0.36, h + 0.1 + row * 0.15, 0.0) for i in range(n - 1)])
    g.poly([(-0.5, -0.6, h + 0.004), (0.4, -0.7, h + 0.004), (0.6, -0.2, h + 0.004), (0.1, 0.05, h + 0.004), (-0.6, -0.1, h + 0.004)], "Blod")
    for i in range(6):
        x = -0.4 + i * 0.15
        ln = rng.uniform(0.06, 0.14)
        g.poly([(x, -d / 2 - 0.004, h), (x + 0.02, -d / 2 - 0.004, h - ln), (x + 0.05, -d / 2 - 0.004, h)], "Blod")
    for x, y, hh in ((-1.5, 0.3, 0.3), (-1.36, 0.1, 0.16), (-1.2, 0.35, 0.22), (1.2, 0.3, 0.26), (1.36, 0.06, 0.12), (1.52, 0.32, 0.34), (-0.9, -0.3, 0.1), (0.95, -0.35, 0.14)):
        g.cylinder((x, y, h), (x, y, h + hh), 0.04, 0.036, 8, "Papir")
        g.lathe([(0.075, h + 0.002), (0.05, h + 0.02)], 8, "Papir", center=(x, y), cap_top=False)
        g.blob((x, y, h + hh + 0.035), (0.014, 0.014, 0.035), 6, 3, "Lys")


def kit_warden_chair(g):
    """Fangevogterens stol: groft tømmer og jern, for stor til et menneske."""
    w, h, d = dims("throne")
    for x in (-w / 2, w / 2 - 0.18):
        g.abox((x, -d / 2, 0), (x + 0.18, -d / 2 + 0.18, 1.2), "Trae")
        g.abox((x, d / 2 - 0.18, 0), (x + 0.18, d / 2, h - 0.15), "Trae")
        g.abox((x, -d / 2, 1.2), (x + 0.18, d / 2 - 0.18, 1.3), "Trae", bottom=True)
        g.abox((x - 0.008, d / 2 - 0.188, 1.9), (x + 0.188, d / 2 + 0.008, 1.98), "Jern", bottom=True)
        g.box((x + 0.09, d / 2 - 0.09), 0.07, 0.07, h - 0.15, h, "Jern", taper=0.05)
    g.abox((-w / 2 + 0.04, -d / 2 + 0.03, 0.68), (w / 2 - 0.04, d / 2 - 0.05, 0.8), "Trae", bottom=True)
    g.blob((0, -0.04, 0.8), (0.4, 0.45, 0.07), 14, 4, "Laeder", rough=0.3)
    for i in range(4):
        x = -w / 2 + 0.2 + i * 0.205
        g.abox((x, d / 2 - 0.12, 0.8), (x + 0.185, d / 2 - 0.05, h - 0.2 - 0.07 * ((i * 2) % 3)), "Trae", bottom=True)
    g.abox((-w / 2 + 0.1, -d / 2 + 0.05, 0.25), (w / 2 - 0.1, -d / 2 + 0.12, 0.36), "Trae", bottom=True)
    skull(g, 0, d / 2 - 0.2, 2.05, s=1.5)
    # Pisken over armlænet.
    pts = [(w / 2 - 0.09, -0.3, 1.32), (w / 2 + 0.01, -0.32, 1.2), (w / 2 + 0.02, -0.26, 0.9), (w / 2 + 0.02, -0.34, 0.6), (w / 2 + 0.02, -0.24, 0.35)]
    for a, b in zip(pts, pts[1:]):
        g.cylinder(a, b, 0.016, 0.012, 5, "Laeder", caps=False)


def kit_jar_shelf(g):
    """Hylder med glas og krukker: blod og organer i sprit."""
    w, h, d = dims("shelf")
    for x in (-w / 2, w / 2 - 0.06):
        g.abox((x, -d / 2, 0), (x + 0.06, d / 2, h), "Trae")
    g.abox((-w / 2 + 0.06, d / 2 - 0.03, 0), (w / 2 - 0.06, d / 2, h), "Trae")
    for z in (0.1, 0.7, 1.3, 1.9):
        g.abox((-w / 2 + 0.06, -d / 2, z), (w / 2 - 0.06, d / 2 - 0.03, z + 0.04), "Trae", bottom=True)
        x = -w / 2 + 0.14
        zz = z + 0.04
        while x < w / 2 - 0.34:
            r = rng.uniform(0.07, 0.12)
            hh = rng.uniform(0.2, 0.38)
            y = rng.uniform(-0.1, 0.05)
            kind = rng.random()
            if kind < 0.1:
                skull(g, x + 0.1, y, zz + 0.105, rng.uniform(-0.5, 0.5))
                x += 0.24
                continue
            if kind < 0.8:
                mat = rng.choice(("Blodglas", "Blodglas", "Sprit", "Glas"))
                g.lathe([(r * 0.95, zz), (r, zz + 0.02), (r, zz + hh * 0.85), (r * 0.8, zz + hh * 0.92)], 10, mat, center=(x + r, y))
                g.cylinder((x + r, y, zz + hh * 0.92), (x + r, y, zz + hh), r * 0.78, r * 0.78, 10, "Lin")
                if mat == "Sprit":
                    g.blob((x + r, y - r * 0.62, zz + hh * 0.4), (r * 0.5, r * 0.45, hh * 0.28), 8, 5, "Hud", rough=0.6, seed=x)
            else:
                g.lathe([(r * 0.7, zz), (r, zz + hh * 0.35), (r * 0.95, zz + hh * 0.7), (r * 0.5, zz + hh * 0.9), (r * 0.6, zz + hh)], 10, "Ler", center=(x + r, y))
            x += 2 * r + rng.uniform(0.015, 0.07)


# --- Fittings uden kasse i layoutet -------------------------------------------------


def kit_grille_leaf(g):
    """Fløj til en gitterdør (1,1 × 2,45 m), der står åben ind mod karmen."""
    w, h = 1.1, 2.45
    for z in (0.06, 1.15, h - 0.08):
        g.abox((-w / 2, -0.022, z), (w / 2, 0.022, z + 0.07), "Jern", bottom=True)
    for i in range(8):
        x = -w / 2 + 0.025 + i * (w - 0.05) / 7
        r = 0.022 if i in (0, 7) else 0.013
        g.cylinder((x, 0, 0.04), (x, 0, h), r, r, 6, "Jern")
    g.abox((w / 2 - 0.24, -0.045, 1.02), (w / 2 - 0.04, 0.045, 1.3), "Jern", bottom=True)
    g.abox((w / 2 - 0.15, -0.048, 1.12), (w / 2 - 0.13, -0.046, 1.18), "Beg")


def kit_grille_top(g):
    """Fast gitter under buen over en gitterdør (3 m bredt, skaleres til døren)."""
    w = 3.0
    g.abox((-w / 2, -0.04, 2.5), (w / 2, 0.04, 2.58), "Jern", bottom=True)
    for i in range(19):
        x = -w / 2 + 0.06 + i * (w - 0.12) / 18
        g.cylinder((x, 0, 2.58), (x, 0, DOOR_H), 0.014, 0.014, 6, "Jern", caps=False)
        if 0 < i < 18:
            g.cylinder((x, 0, 2.5), (x, 0, 2.4), 0.016, 0.002, 5, "Jern", caps=False)


def kit_iron_leaf(g):
    """Fløj til den tunge jerndør til Torturkammeret."""
    w, h = 1.12, 2.65
    g.abox((-w / 2, -0.035, 0.03), (w / 2, 0.035, h), "Jern", bottom=True)
    for z in (0.3, 1.25, 2.2):
        g.abox((-w / 2, -0.055, z), (w / 2, 0.055, z + 0.12), "Jern", bottom=True)
        for i in range(5):
            for s in (-1, 1):
                g.blob((-w / 2 + 0.1 + i * (w - 0.2) / 4, s * 0.055, z + 0.06), (0.025, 0.014, 0.025), 6, 3, "Jern")
    for s in (-1, 1):
        g.abox((-0.16, min(s * 0.036, s * 0.04), 1.75), (0.16, max(s * 0.036, s * 0.04), 1.9), "Beg")
        for i in range(4):
            x = -0.12 + i * 0.08
            g.cylinder((x, s * 0.045, 1.73), (x, s * 0.045, 1.92), 0.009, 0.009, 4, "Jern", caps=False)
        ring(g, (0.38, s * 0.06, 1.1), (1, 0, 0), (0, 0, 1), 0.08, 0.012, 10, "Jern", 4)


# Vægtingene har bagsiden i y = 0,08 (murens flade; y = 0 er kollisionens flade).


def kit_shackles(g):
    """To håndjern i kæder fra en jernplade på muren, og en fanges streger for dagene."""
    for s in (-1, 1):
        x = s * 0.38
        g.abox((x - 0.07, 0.05, 1.93), (x + 0.07, 0.085, 2.07), "Jern", bottom=True)
        ring(g, (x, 0.03, 1.97), (1, 0, 0), (0, 0, 1), 0.04, 0.01, 8, "Jern", 4)
        chain(g, (x, 0.03, 1.93), (x + s * 0.05, 0.02, 1.4))
        ring(g, (x + s * 0.055, 0.0, 1.33), (1, 0, 0), (0, 0.9, 0.4), 0.06, 0.015, 8, "Jern", 4)
    for i in range(4):
        for k in range(5):
            x = -0.2 + i * 0.11 + k * 0.018
            g.poly([(x, 0.076, 1.2), (x + 0.006, 0.076, 1.2), (x + 0.009, 0.076, 1.29), (x + 0.003, 0.076, 1.29)], "Papir")


def kit_tools(g):
    """Bøddelens redskaber på et bræt: tang, sav, krog, brændejern, kniv og økse."""
    g.abox((-1.0, 0.03, 1.9), (1.0, 0.085, 2.05), "Trae", bottom=True)
    for i in range(6):
        g.cylinder((-0.85 + i * 0.34, 0.03, 1.97), (-0.85 + i * 0.34, -0.05, 2.0), 0.01, 0.01, 4, "Jern")
    for s in (-1, 1):
        g.cylinder((-0.85 + s * 0.05, -0.03, 1.3), (-0.85 - s * 0.01, -0.03, 1.75), 0.012, 0.012, 5, "Jern")
        g.cylinder((-0.85 - s * 0.01, -0.03, 1.75), (-0.85 - s * 0.05, -0.03, 1.86), 0.014, 0.014, 5, "Jern")
        g.cylinder((-0.85 - s * 0.05, -0.03, 1.86), (-0.85, -0.03, 1.96), 0.014, 0.01, 5, "Jern")
    g.poly([(-0.56, -0.02, 1.25), (-0.46, -0.02, 1.25), (-0.46, -0.02, 1.8), (-0.56, -0.02, 1.8)], "Jern")
    for i in range(11):
        z = 1.25 + i * 0.05
        g.poly([(-0.46, -0.02, z), (-0.43, -0.02, z + 0.025), (-0.46, -0.02, z + 0.05)], "Jern")
    g.abox((-0.55, -0.04, 1.8), (-0.47, 0.0, 1.98), "Trae", bottom=True)
    chain(g, (-0.17, -0.03, 1.97), (-0.17, -0.03, 1.5))
    pts = [(-0.17 + math.sin(a) * 0.07, -0.03, 1.43 - math.cos(a) * 0.07) for a in [math.pi - math.pi * 1.5 * i / 7 for i in range(8)]]
    for a, b in zip(pts, pts[1:]):
        g.cylinder(a, b, 0.011, 0.009, 5, "Jern", caps=False)
    g.cylinder((0.17, -0.03, 1.15), (0.17, -0.03, 1.8), 0.011, 0.011, 5, "Jern")
    g.abox((0.11, -0.05, 1.08), (0.23, -0.01, 1.15), "Jern", bottom=True)
    g.cylinder((0.17, -0.03, 1.8), (0.17, -0.03, 1.98), 0.018, 0.018, 5, "Laeder")
    g.poly([(0.48, -0.03, 1.8), (0.48, -0.03, 1.5), (0.54, -0.03, 1.42), (0.56, -0.03, 1.8)], "Jern")
    g.cylinder((0.51, -0.03, 1.8), (0.51, -0.03, 1.97), 0.018, 0.018, 5, "Trae")
    g.cylinder((0.85, -0.03, 1.0), (0.85, -0.03, 1.98), 0.02, 0.02, 6, "Trae")
    g.poly([(0.62, -0.03, 1.9), (0.64, -0.03, 1.6), (0.83, -0.03, 1.68), (0.83, -0.03, 1.82)], "Jern")
    g.poly([(0.62, -0.034, 1.9), (0.64, -0.034, 1.6), (0.67, -0.034, 1.63), (0.66, -0.034, 1.88)], "Blod")


def kit_keyboard(g):
    """Fangevogternes nøglebræt; én nøgle mangler."""
    g.abox((-0.45, 0.04, 1.4), (0.45, 0.085, 1.95), "Trae", bottom=True)
    for i in range(8):
        x, z = -0.33 + (i % 4) * 0.22, 1.82 - (i // 4) * 0.27
        g.cylinder((x, 0.04, z), (x, 0.0, z + 0.01), 0.007, 0.007, 4, "Jern")
        if i == 5:
            continue
        ring(g, (x, 0.01, z - 0.03), (1, 0, 0), (0, 0, 1), 0.025, 0.005, 8, "Jern", 3)
        g.cylinder((x, 0.01, z - 0.055), (x, 0.01, z - 0.16), 0.006, 0.006, 4, "Jern")
        g.abox((x, 0.006, z - 0.16), (x + 0.03, 0.014, z - 0.13), "Jern", bottom=True)


def kit_niche(g):
    """Gravniche (1,5 × 0,62 m) i katakomberne: ramme, mørke og knogler."""
    w, h = 1.5, 0.62
    g.poly([(-w / 2, 0.074, 0), (w / 2, 0.074, 0), (w / 2, 0.074, h), (-w / 2, 0.074, h)], "Moerke")
    g.abox((-w / 2 - 0.03, -0.03, -0.09), (w / 2 + 0.03, 0.085, 0), "Kalk", bottom=True)
    g.abox((-w / 2 - 0.03, 0.0, h), (w / 2 + 0.03, 0.085, h + 0.08), "Kalk", bottom=True)
    for x in (-w / 2 - 0.03, w / 2 - 0.05):
        g.abox((x, 0.0, 0), (x + 0.08, 0.085, h), "Kalk")
    skull(g, -0.5, 0.06, 0.1, rz=0.35)
    skull(g, 0.47, 0.07, 0.1, rz=-0.5, rx=0.2)
    for i in range(9):
        x = -0.28 + i * 0.07
        z = 0.03 + (i % 3) * 0.045
        bone(g, (x - 0.2 + rng.uniform(-0.04, 0.04), 0.035, z), (x + 0.2, 0.03 + rng.uniform(-0.02, 0.02), z + rng.uniform(-0.02, 0.05)), 0.016)
    g.blob((0.05, 0.07, 0.02), (0.6, 0.06, 0.05), 10, 4, "Lin", rough=0.6)


def kit_bone_wall(g):
    """Vægfelt i Ossuariet (1,8 m bredt): lårbensender i lag, bånd af kranier og kranier over krydsede lårben."""
    w = 1.78
    y = 0.05
    z = 0.56
    layer = 0
    g.poly([(-w / 2, 0.074, 0.5), (w / 2, 0.074, 0.5), (w / 2, 0.074, 3.46), (-w / 2, 0.074, 3.46)], "Knoglemuld")
    while z < 3.36:
        if layer in (3, 15):
            skull_row(g, [(-w / 2 + 0.1 + i * (w - 0.2) / 9, y, z + 0.1, 0.0) for i in range(10)])
            z += 0.21
        elif layer == 9:
            for i in range(4):
                x = -w / 2 + 0.22 + i * (w - 0.44) / 3
                bone(g, (x - 0.17, y + 0.005, z + 0.03), (x + 0.17, y + 0.005, z + 0.37), 0.018)
                bone(g, (x + 0.17, y + 0.005, z + 0.03), (x - 0.17, y + 0.005, z + 0.37), 0.018)
                skull(g, x, y - 0.03, z + 0.22, s=1.1)
            z += 0.42
        else:
            n = 13
            for i in range(n):
                x = -w / 2 + (i + 0.5 + (0.2 if layer % 2 else -0.2) + rng.uniform(-0.1, 0.1)) * w / n
                k = rng.uniform(0.82, 1.1)
                g.blob((x, y + rng.uniform(-0.025, 0.02), z + 0.055 + rng.uniform(-0.008, 0.008)), (0.068 * k, 0.05, 0.06 * k), 5, 3, "Knogle")
            z += 0.118
        layer += 1


def kit_drain(g):
    """Afløbsrør i kloakmuren med rist og slim, der løber ned."""
    n = 14
    c = Vector((0, 0, 1.35))

    def q(a, r, y):
        return c + Vector((math.cos(a) * r, y, math.sin(a) * r))

    g.poly([q(2 * math.pi * i / n, 0.38, 0.07) for i in range(n)], "Moerke")
    for i in range(n):
        a0, a1 = 2 * math.pi * i / n, 2 * math.pi * (i + 1) / n
        g.poly([q(a0, 0.36, 0), q(a0, 0.52, 0), q(a1, 0.52, 0), q(a1, 0.36, 0)], "Kalk")
        for r in (0.36, 0.52):
            g.poly([q(a0, r, 0), q(a1, r, 0), q(a1, r, 0.085), q(a0, r, 0.085)][:: 1 if r < 0.4 else -1], "Kalk")
    for i in range(5):
        x = -0.24 + i * 0.12
        hh = math.sqrt(0.36 ** 2 - x * x)
        g.cylinder((x, 0.03, 1.35 - hh), (x, 0.03, 1.35 + hh), 0.014, 0.014, 5, "Jern", caps=False)
    pts = [(-0.34, 0.0), (0.36, 0.0), (0.22, 0.35), (0.27, 0.7), (0.17, 1.04), (-0.2, 1.06), (-0.26, 0.7), (-0.2, 0.3)]
    g.poly([(x, -0.006, z) for x, z in pts], "Slim")


def kit_straw(g):
    """Halm spredt på gulvet (1,7 m)."""
    for _ in range(110):
        a, r = rng.uniform(0, 6.28), 0.85 * math.sqrt(rng.random())
        x, y, b = math.cos(a) * r, math.sin(a) * r, rng.uniform(0, 6.28)
        ln, z = rng.uniform(0.08, 0.2), rng.uniform(0.006, 0.03)
        dx, dy = math.cos(b) * ln, math.sin(b) * ln
        nx, ny = -math.sin(b) * 0.008, math.cos(b) * 0.008
        g.poly([(x - dx - nx, y - dy - ny, z), (x + dx - nx, y + dy - ny, z + 0.012), (x + dx + nx, y + dy + ny, z + 0.012), (x - dx + nx, y - dy + ny, z)][::-1], "Halm")


def kit_rat(g):
    """En rotte (0,2 m) med halen efter sig."""
    g.blob((0, 0.02, 0.05), (0.04, 0.085, 0.045), 8, 5, "Pels", rough=0.2)
    g.blob((0, -0.08, 0.05), (0.025, 0.045, 0.026), 7, 4, "Pels")
    for s in (-1, 1):
        g.blob((s * 0.02, -0.06, 0.078), (0.012, 0.006, 0.014), 5, 3, "Hud")
        g.blob((s * 0.014, -0.105, 0.058), (0.004, 0.004, 0.004), 4, 3, "Beg")
    pts = [(0, 0.1, 0.03), (0.03, 0.16, 0.012), (-0.01, 0.22, 0.01), (0.03, 0.28, 0.01)]
    for i, (a, b) in enumerate(zip(pts, pts[1:])):
        g.cylinder(a, b, 0.008 - i * 0.002, 0.006 - i * 0.002, 4, "Hud", caps=False)


DUNGEON_KIT = {
    "cot": kit_cot,
    "bucket": kit_bucket,
    "bones": kit_bones,
    "torture_rack": kit_torture_rack,
    "iron_maiden": kit_iron_maiden,
    "wheel": kit_wheel,
    "brazier": kit_brazier,
    "cage": kit_cage,
    "dissection_table": kit_dissection_table,
    "blood_vat": kit_blood_vat,
    "cask_rack": kit_cask_rack,
    "bone_pillar": kit_bone_pillar,
    "bone_pile": kit_bone_pile,
    "sarcophagus_open": kit_sarcophagus_open,
    # Samme mål som stueetagens, men i kælderens udgave.
    "altar": kit_skull_altar,
    "throne": kit_warden_chair,
    "shelf": kit_jar_shelf,
}
DUNGEON_FITTINGS = {
    "wall_torch": kit_wall_torch,
    "chandelier": kit_chandelier,
    "banner_black": lambda g: kit_banner(g, "SortStof"),
    "grille_leaf": kit_grille_leaf,
    "grille_top": kit_grille_top,
    "iron_leaf": kit_iron_leaf,
    "shackles": kit_shackles,
    "tools": kit_tools,
    "keyboard": kit_keyboard,
    "niche": kit_niche,
    "bone_wall": kit_bone_wall,
    "drain": kit_drain,
    "straw": kit_straw,
    "rat": kit_rat,
}


def floor_kit():
    """Etagens byggesæt. Kælderen tager kun de moduler, layoutet bruger, og sine egne udgaver først."""
    if ETAGE != "dungeon":
        return KIT
    used = {p["part"] for p in LAYOUT["props"] if p.get("part") in SIZES}
    kit = {k: DUNGEON_KIT.get(k) or KIT.get(k) for k in SIZES if k in used}
    missing = [k for k, fn in kit.items() if fn is None]
    if missing:
        raise SystemExit(f"fase 2 mangler moduler til: {', '.join(missing)}")
    return {**kit, **DUNGEON_FITTINGS}


# --- Kælderens døre, kloak og udsmykning ----------------------------------------------


def dungeon_doors(meshes, col):
    """Gitterdøre i cellerne, risten til Kloakken og jerndøren: fløjene står åbne inde i murens tykkelse."""
    for i, d in enumerate(LAYOUT["doors"]):
        note = d.get("note", "")
        if note.startswith(("Gitterdør", "Rist")) or d["b"] == "dungeon_asylum":
            leaf, top = "grille_leaf", True
        elif "jerndør" in note:
            leaf, top = "iron_leaf", False
        else:
            continue
        ax = d["axis"] == "x"
        for u, flip in ((d["from"] + 0.07, 0.0), (d["to"] - 0.07, math.pi)):
            pos = (u, d["at"]) if ax else (d["at"], u)
            place(meshes, leaf, col, to_blender(pos[0], 0, pos[1]), (math.pi / 2 if ax else 0.0) + flip, label=f"{leaf}_{i}")
        if top:
            mid = (d["from"] + d["to"]) / 2
            pos = (mid, d["at"]) if ax else (d["at"], mid)
            place(meshes, "grille_top", col, to_blender(pos[0], 0, pos[1]), 0.0 if ax else math.pi / 2, ((d["to"] - d["from"]) / 3.0, 1, 1), label=f"gitter_{i}")


def channel_floor_fase2(g, r):
    """Kloakkens gulv med renden (samme højder som channel_height) og det stillestående vand i den."""
    c, s = CHANNEL, CHANNEL_SLOPE
    xs = [r["x0"], c["x0"], c["x0"] + s, c["x1"] - s, c["x1"], r["x1"]]
    zs = [r["z0"], c["z0"], c["z0"] + s, c["z1"] - s, c["z1"], r["z1"]]

    def v(x, z):
        return to_blender(x, channel_height(x, z), z)

    for j in range(5):
        for i in range(5):
            q = [v(xs[i], zs[j]), v(xs[i], zs[j + 1]), v(xs[i + 1], zs[j + 1]), v(xs[i + 1], zs[j])]
            mat = "Gulv"  # rendens våde, grønne tone ligger i vertex-farverne (floor_vcol)
            if i in (1, 3) and j in (1, 3):
                for t in ((0, 1, 2), (0, 2, 3)) if i == j else ((1, 2, 3), (1, 3, 0)):
                    g.poly([q[k] for k in t], mat)
            else:
                g.gpoly(q, mat, 1.5)
    # Vandet står 12 cm under kanten, så skråningen går i vandet 0,8 m inde.
    y = -0.12
    m = s * -y / c["depth"]
    x0, x1, z0, z1 = c["x0"] + m, c["x1"] - m, c["z0"] + m, c["z1"] - m
    g.gpoly([to_blender(x0, y, z0), to_blender(x0, y, z1), to_blender(x1, y, z1), to_blender(x1, y, z0)], "Slim", 3.0)


def wall_spots(rid, offsets, half, sides="snwe", skip_tall=True):
    """Pladser på et rums mure mellem pilastrene (hver 6. m), fri af døre, hjørner, fakler og høje møbler.

    `offsets` er meter fra pilasteren, `half` er tingens halve bredde. Giver (x, z, drejning).
    """
    r = ROOMS[rid]
    torches = torch_spots()
    boxes = []
    for p in LAYOUT["props"]:
        if p["kind"] == "block" and p.get("part") in (*SIZES, "stair_up") and p["sy"] > 1.25:
            c, s = abs(math.cos(p["rotY"])), abs(math.sin(p["rotY"]))
            boxes.append((p["x"], p["z"], p["sx"] / 2 * c + p["sz"] / 2 * s, p["sx"] / 2 * s + p["sz"] / 2 * c))
    walls = {"s": ("x", r["z0"], 1, 0.0), "n": ("x", r["z1"], -1, math.pi), "w": ("z", r["x1"], -1, -math.pi / 2), "e": ("z", r["x0"], 1, math.pi / 2)}
    for side in sides:
        axis, line, inward, rot = walls[side]
        a, b = (r["x0"], r["x1"]) if axis == "x" else (r["z0"], r["z1"])
        doors = [d for d in LAYOUT["doors"] if d["axis"] == axis and abs(d["at"] - line) < 1e-6]
        for k in range(math.floor(a / 6) - 1, math.ceil(b / 6) + 1):
            for off in offsets:
                u = k * 6 + off
                if u - half < a + HALF or u + half > b - HALF:
                    continue
                if any(d["from"] - half - 0.46 < u < d["to"] + half + 0.46 for d in doors):
                    continue
                face = line + inward * HALF
                x, z = (u, face) if axis == "x" else (face, u)
                if any(math.hypot(tx - x, tz - z) < half + 0.3 for tx, tz in torches):
                    continue
                if skip_tall and any(abs(px - x) < hx + (half if axis == "x" else 0.4) and abs(pz - z) < hz + (half if axis == "z" else 0.4) for px, pz, hx, hz in boxes):
                    continue
                yield x, z, rot


def dungeon_decor(meshes, col):
    """Det, der hænger på murene, og løse ting på gulvet (ingen kollision)."""
    count = 0

    def put(name, x, z, rot, label, y=0.0):
        nonlocal count
        place(meshes, name, col, to_blender(x, y, z), rot, label=f"{name}_{label}")
        count += 1

    def hang(name, rid, offsets, half, y=0.0, sides="snwe", limit=None, skip_tall=True):
        for x, z, rot in list(wall_spots(rid, offsets, half, sides, skip_tall))[:limit]:
            put(name, x, z, rot, f"{x:.1f}_{z:.1f}_{y}", y)

    for rid, r in ROOMS.items():
        if not rid.startswith("dungeon_cell_"):
            continue
        # Håndjern på bagmuren og halm ved briksen.
        south = r["z1"] <= -28
        cx = (r["x0"] + r["x1"]) / 2
        if rid != "dungeon_cell_s2":
            put("shackles", cx + (1.0 if rid[-1] in "135" else 0.6), r["z0"] + HALF if south else r["z1"] - HALF, 0.0 if south else math.pi, rid)
        back = r["z0"] + 2.6 if south else r["z1"] - 2.6
        for k, (dx, dz) in enumerate(((-1.2, 0.0), (0.7, 1.4 if south else -1.4))):
            put("straw", cx + dx, back + dz, rng.uniform(0, 6.28), f"{rid}_{k}")
    hang("shackles", "dungeon_corridor", (1.2, 4.8), 0.6)
    hang("shackles", "dungeon_asylum", (3.0,), 0.6, sides="se")
    hang("shackles", "dungeon_painway", (3.0,), 0.6)
    hang("tools", "dungeon_torture", (3.0,), 1.1, sides="sew")
    hang("tools", "dungeon_dissect", (2.0,), 1.1, sides="w", limit=1)
    hang("keyboard", "dungeon_guard", (1.6, 3.0), 0.5, sides="wn", limit=1)
    for y in (1.65, 2.6):
        hang("niche", "dungeon_catacombway", (1.28, 3.0, 4.72), 0.78, y=y, sides="sn")
    hang("bone_wall", "dungeon_ossuary", (1.2, 3.0, 4.8), 0.89)
    hang("drain", "dungeon_sewer", (3.0,), 0.6, sides="sn")
    hang("banner_black", "dungeon_tombs", (3.0,), 0.8, y=1.0, sides="sw")
    for x, z, a in ((-30.5, -49.2, 0.6), (-29.7, -49.6, 1.4), (-12.0, -40.2, 3.9), (-20.5, -36.0, 2.2), (-7.0, -50.2, 5.2), (-54.0, -36.2, 2.6), (2.5, -26.9, 1.2)):
        put("rat", x, z, a, f"{x}")
    for x, z in ((50.5, -5.4), (58.0, 4.4), (64.2, 1.2), (64.5, -3.4)):
        put("straw", x, z, rng.uniform(0, 6.28), f"hospital_{x}")
    log(f"{count} ting på murene og gulvet")


def dungeon_details(g):
    """Pletter på gulvet og småting på bordene (spillets x og z; uden kollision)."""
    # Blod: under pinebænkene, jernjomfruerne og hjulet, ved karrene, under dissektionsbordene og ved kraniealteret.
    for x, z, rr in ((45.3, -28.2, 1.2), (50.6, -29.6, 1.0), (55.7, -32, 0.6), (55.7, -18, 0.6), (48, -33.9, 0.9), (44, -17, 0.5),
                     (22.3, -11.6, 1.0), (31.6, -11.5, 0.8), (33.3, 0.6, 1.1), (36.9, -0.4, 0.9), (57.2, 20, 0.9), (-28.6, -14.2, 0.45), (4.4, -33.5, 0.5),
                     (-52.4, -49.4, 0.4), (-55.4, -40.6, 0.35)):
        pool(g, x, z, rr)
    # Slæbesporet fra døren hen til den ene pinebænk: to hælespor, der hakker og bliver tyndere mod døren.
    pts = [(38.8, -25.2), (40.6, -25.6), (42.4, -26.8), (44.2, -27.8)]
    for (ax, az), (bx, bz) in zip(pts, pts[1:]):
        ln = math.hypot(bx - ax, bz - az)
        tx, tz = (bx - ax) / ln, (bz - az) / ln
        for off in (-0.15, 0.13):
            u = 0.0
            while u < ln:
                step = min(rng.uniform(0.15, 0.5), ln - u)
                wd = rng.uniform(0.015, 0.03) + 0.035 * (ax + tx * u - 38.8) / 5.4
                o = off + rng.uniform(-0.025, 0.025)
                q = [(u, o), (u + step * 0.3, o - wd), (u + step * 0.8, o - wd * 0.8), (u + step, o), (u + step * 0.7, o + wd), (u + step * 0.2, o + wd * 0.8)]
                g.poly([to_blender(ax + tx * a - tz * b, 0.009, az + tz * a + tx * b) for a, b in q][::-1], "Blod")
                u += step + rng.choice((0.0, 0.0, 0.06, 0.2))
    # Vandpytter i gangen og cellerne.
    for x, z, rr in ((-33.5, -26.6, 0.8), (-9.5, -23.8, 0.6), (14.0, -26.2, 0.9), (31.5, -23.9, 0.7), (-21.5, -35.5, 0.7), (45.8, 4.8, 0.6), (-40.0, -36.4, 0.5)):
        pool(g, x, z, rr, "Pyt", 0.006)

    def candle(x, y, z, hh=0.14):
        b = to_blender(x, y, z)
        g.lathe([(0.06, b.z + 0.002), (0.06, b.z + 0.012)], 8, "Jern", center=(b.x, b.y))
        g.cylinder(b, b + Vector((0, 0, hh)), 0.022, 0.02, 7, "Papir")
        g.blob(b + Vector((0, 0, hh + 0.03)), (0.012, 0.012, 0.03), 6, 3, "Lys")

    def mug(x, y, z):
        b = to_blender(x, y, z)
        g.lathe([(0.04, b.z), (0.045, b.z + 0.11), (0.037, b.z + 0.11), (0.036, b.z + 0.07), (0.002, b.z + 0.07)], 9, "Jern", center=(b.x, b.y), cap_top=False)

    top = SIZES["table"][1]
    # Vagternes bord: terninger, krus, en nøglering og et lys.
    candle(-43.1, top, -20.8)
    for x, z in ((-43.9, -20.7), (-42.2, -21.3), (-42.6, -20.7)):
        mug(x, top, z)
    for x, z, a in ((-43.4, -21.2, 0.3), (-43.28, -21.28, 1.1), (-43.5, -21.35, 0.8)):
        b = to_blender(x, top, z)
        g.box((b.x, b.y), 0.016, 0.016, b.z, b.z + 0.032, "Knogle", rot=a)
    ring(g, to_blender(-42.05, top + 0.01, -20.8), (1, 0, 0), (0, 1, 0), 0.06, 0.006, 10, "Jern", 4)
    # Fangevogterens bord: protokollen over fangerne.
    for s in (-1, 1):
        g.poly([to_blender(-44 + x, top + y, -9 + s * z) for x, y, z in ((-0.15, 0.012, 0.0), (0.15, 0.012, 0.0), (0.15, 0.02, 0.22), (-0.15, 0.02, 0.22))][::-s], "Papir")
    candle(-44.2, top, -8.3, 0.1)
    mug(-43.8, top, -10.0)
    # Bødlens bord: knive i en række og et blodigt klæde.
    for i in range(5):
        z = -17.0 + i * 0.3
        g.poly([to_blender(39.05, top + 0.008, z), to_blender(39.05, top + 0.008, z + 0.04), to_blender(39.35, top + 0.008, z + 0.05), to_blender(39.35, top + 0.008, z + 0.01)], "Jern")
        g.cylinder(to_blender(39.35, top + 0.015, z + 0.03), to_blender(39.47, top + 0.015, z + 0.03), 0.013, 0.013, 5, "Trae")
    g.blob(to_blender(39.2, top + 0.01, -15.2), (0.2, 0.16, 0.03), 10, 4, "Blod", rough=0.8)
    # Dissektionsstuens skrivebord: notater, et kranium og et lys.
    for i, (x, z, a) in enumerate(((32.4, -6.9, 0.2), (32.75, -6.7, -0.3), (33.1, -6.95, 0.1))):
        m = at(*to_blender(x, top + 0.004 + i * 0.002, z), rz=a)
        g.poly([m @ Vector(p) for p in ((-0.11, -0.15, 0), (0.11, -0.15, 0), (0.11, 0.15, 0), (-0.11, 0.15, 0))], "Papir")
    b = to_blender(33.9, top + 0.1, -6.8)
    skull(g, b.x, b.y, b.z, rz=math.pi + 0.4)
    candle(33.55, top, -7.05, 0.18)


# --- Kælderens loft ------------------------------------------------------------------
# Murene er 5 m. Hvælvene begynder på murkronen og går op derfra, så intet kommer ned i døre, fakler eller søjler.
# Layoutets plader ("ceiling" i castleWalls.ts) ligger i 5 m og holder spillets kamera under murkronen, så man altid
# ser op i hvælvene nedefra. Pladerne selv tegnes ikke.

TIMBER_ROOMS = ("dungeon_guard", "dungeon_warden")
# Rå klippe i stedet for murede hvælv.
ROCK_ROOMS = ("dungeon_asylum", "dungeon_painway")
# Trappeskakten i Vagtstuens loft er åben over hele trappen.
SHAFT_LEN, SHAFT_H = 6.1, 2.6


def loft_vcol(p, mat):
    """Som murene, men mørkere opad, hvor fakkellyset ikke når."""
    f = 0.8 - 0.12 * min(1.0, max(0.0, p.z - CEIL) / 2.0)
    return tuple(c * f for c in wall_vcol(p, mat))


def rib(g, pts, side, half, drop, mat="Kalk"):
    """En bue af sten langs punkterne (Blender), `drop` m under hvælvet; `side` er vandret på tværs."""
    side = Vector(side).normalized() * half
    down = Vector((0, 0, -drop))
    up = Vector((0, 0, 0.1))
    for a, b in zip(pts, pts[1:]):
        for q in ([a - side + down, b - side + down, b + side + down, a + side + down],
                  [a + side + down, b + side + down, b + side + up, a + side + up],
                  [a - side + up, b - side + up, b - side + down, a - side + down]):
            n = (q[1] - q[0]).cross(q[2] - q[0])
            out = down if q[0].z + q[2].z < a.z + b.z - drop * 1.5 else (side if (q[0] - a).dot(side) > 0 else -side)
            g.poly(q if n.dot(out) > 0 else q[::-1], mat)


def corbel(g, x, z, nx, nz, half=0.3):
    """Konsol øverst på muren, hvor en bue eller bjælke hviler; (nx, nz) peger ind i rummet."""
    for out, y0, y1 in ((0.42, CEIL - 0.3, CEIL), (0.24, CEIL - 0.55, CEIL - 0.3)):
        hx, hz = (out / 2, half) if nx else (half, out / 2)
        cx, cz = x + nx * out / 2, z + nz * out / 2
        g.abox(to_blender(cx - hx, y0, cz - hz), to_blender(cx + hx, y1, cz + hz), "Kalk", bottom=True, top=False)


def dripstone(g, p, n):
    """En klynge drypsten: små istapper af kalk under loftet omkring punktet p (Blender)."""
    for i in range(n):
        a, r = rng.uniform(0, 6.28), rng.uniform(0.0, 0.45)
        ln = rng.uniform(0.12, 0.5) * (1 - r)
        top = p + Vector((math.cos(a) * r, math.sin(a) * r, 0.18))
        g.cylinder(top, top + Vector((0, 0, -ln - 0.18)), rng.uniform(0.03, 0.06), 0.004, 5, "Kalk", caps=False)


def vault(g, x0, z0, x1, z1, rise, rough=0.0, ribs=True, steps=7, drips=0):
    """Klostervælv over et rektangel (spillets x og z): alle fire sider rejser sig fra murkronen mod en ryg."""
    half = min(x1 - x0, z1 - z0) / 2

    def height(d):
        return CEIL - 0.02 + rise * math.sin(math.pi / 2 * min(1.0, d / half))

    def corners(d):
        return [(x0 + d, z0 + d), (x1 - d, z0 + d), (x1 - d, z1 - d), (x0 + d, z1 - d)]

    def point(x, z, d):
        v = to_blender(x, height(d), z)
        if rough and d > 0.01:
            k = min(1.0, d / 1.2)
            v.z += rough * k * (noise.noise(v * 0.55) + 0.6 * noise.noise(v * 1.4 + Vector((4, 4, 4))))
        return v

    # Ringene ligger tættest ved murene, hvor buen er stejlest.
    ds = [half * (i / steps) ** 1.2 for i in range(steps + 1)]
    tile = TILE.get("Sten", 1.0)
    arc = 0.0
    for d0, d1 in zip(ds, ds[1:]):
        step = math.hypot(d1 - d0, height(d1) - height(d0))
        c0, c1 = corners(d0), corners(d1)
        for k in range(4):
            a0, b0, a1, b1 = c0[k], c0[(k + 1) % 4], c1[k], c1[(k + 1) % 4]
            ln = math.hypot(b0[0] - a0[0], b0[1] - a0[1])
            axis = 0 if k % 2 == 0 else 1
            full = (x1 - x0) if axis == 0 else (z1 - z0)
            n = max(1, round(full / (1.3 if rough else 2.0)))
            for i in range(n):
                t0, t1 = i / n, (i + 1) / n
                q, uv = [], []
                for a, b, d, t, v in ((a0, b0, d0, t0, arc), (a0, b0, d0, t1, arc), (a1, b1, d1, t1, arc + step), (a1, b1, d1, t0, arc + step)):
                    x, z = a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t
                    q.append(point(x, z, d))
                    uv.append(((x if axis == 0 else z) / tile, v / tile))
                keep = [j for j in range(4) if (q[j] - q[j - 1]).length > 1e-4]
                if len(keep) < 3:
                    continue
                q, uv = [q[j] for j in keep], [uv[j] for j in keep]
                if (q[1] - q[0]).cross(q[2] - q[0]).z > 0:
                    q, uv = q[::-1], uv[::-1]
                g.poly(q, "Sten", uv=uv)
        arc += step
    for _ in range(drips):
        x, z = rng.uniform(x0 + 1, x1 - 1), rng.uniform(z0 + 1, z1 - 1)
        dripstone(g, point(x, z, min(x - x0, x1 - x, z - z0, z1 - z)), rng.randint(4, 7))
    if not ribs:
        return
    # Gratbuer fra hjørnerne og gjordbuer på tværs af den lange led.
    for k in range(4):
        pts = [point(*corners(d)[k], d) for d in ds]
        along = pts[-1] - pts[0]
        rib(g, pts, (-along.y, along.x, 0), 0.16, 0.12)
    long_x = x1 - x0 >= z1 - z0
    lo, hi, mid = (x0, x1, (z0 + z1) / 2) if long_x else (z0, z1, (x0 + x1) / 2)
    k = math.ceil((lo + half) / 6)
    while k * 6 <= hi - half:
        u = k * 6
        ring_d = ds + ds[-2::-1]
        pts = []
        for i, d in enumerate(ring_d):
            w = mid - half + d if i < len(ds) else mid + half - d
            pts.append(point(u, w, d) if long_x else point(w, u, d))
        rib(g, pts, (1, 0, 0) if long_x else (0, 1, 0), 0.26, 0.16)
        for side in (-1, 1):
            w = mid + side * half
            corbel(g, *((u, w, 0, -side) if long_x else (w, u, -side, 0)))
        k += 1


def timber_ceiling(g, r, hole=None):
    """Bjælkeloft: planker på murkronen og bjælker på tværs; `hole` (x0, z0, x1, z1) er trappeskakten."""
    x0, z0, x1, z1 = r["x0"] + 0.5, r["z0"] + 0.5, r["x1"] - 0.5, r["z1"] - 0.5
    rects = [(x0, z0, x1, z1)]
    if hole:
        hx0, hz0, hx1, hz1 = hole
        rects = [(x0, z0, x1, hz0), (x0, hz1, x1, z1), (x0, hz0, hx0, hz1), (hx1, hz0, x1, hz1)]
    for a0, b0, a1, b1 in rects:
        g.gpoly([to_blender(a0, CEIL - 0.02, b0), to_blender(a1, CEIL - 0.02, b0), to_blender(a1, CEIL - 0.02, b1), to_blender(a0, CEIL - 0.02, b1)], "Trae", 2.0)
    n = round((z1 - z0) / 2.2)
    for i in range(n):
        z = z0 + (i + 0.5) * (z1 - z0) / n
        spans = [(x0, x1)]
        if hole and hz0 - 0.2 < z < hz1 + 0.2:
            spans = [(x0, hx0 - 0.15), (hx1 + 0.15, x1)]
        for a, b in spans:
            g.abox(to_blender(a, CEIL - 0.32, z - 0.13), to_blender(b, CEIL, z + 0.13), "Trae", bottom=True, top=False)
        for x, n_in in ((x0, 1), (x1, -1)):
            g.abox(to_blender(x, CEIL - 0.6, z - 0.2), to_blender(x + n_in * 0.4, CEIL - 0.32, z + 0.2), "Kalk", bottom=True)
    if hole:
        # Karmen om hullet, skaktens fire murede sider og mørket øverst.
        for a0, b0, a1, b1 in ((hx0 - 0.2, hz0 - 0.2, hx1 + 0.2, hz0), (hx0 - 0.2, hz1, hx1 + 0.2, hz1 + 0.2), (hx0 - 0.2, hz0, hx0, hz1), (hx1, hz0, hx1 + 0.2, hz1)):
            g.abox(to_blender(a0, CEIL - 0.36, b0), to_blender(a1, CEIL + 0.02, b1), "Trae", bottom=True, top=False)
        c = [(hx0, hz0), (hx1, hz0), (hx1, hz1), (hx0, hz1)]
        mid = to_blender((hx0 + hx1) / 2, CEIL + 1, (hz0 + hz1) / 2)
        top = CEIL + SHAFT_H
        for (ax, az), (bx, bz) in zip(c, c[1:] + c[:1]):
            q = [to_blender(ax, CEIL, az), to_blender(bx, CEIL, bz), to_blender(bx, top, bz), to_blender(ax, top, az)]
            n = (q[1] - q[0]).cross(q[2] - q[0])
            g.gpoly(q if n.dot(mid - q[0]) > 0 else [q[1], q[0], q[3], q[2]], "Sten", 1.3)
        g.poly([to_blender(x, top, z) for x, z in c], "Moerke")


def dungeon_ceiling():
    g = Geo("Loft", vcol=loft_vcol)
    stair = next((p for p in LAYOUT["props"] if p.get("part") == "stair_up"), None)
    for r in LAYOUT["rooms"]:
        x0, z0, x1, z1 = r["x0"] + 0.5, r["z0"] + 0.5, r["x1"] - 0.5, r["z1"] - 0.5
        if r["id"] in TIMBER_ROOMS:
            hole = None
            if stair and r["x0"] < stair["x"] < r["x1"] and r["z0"] < stair["z"] < r["z1"]:
                top = stair["z"] + stair["sz"] / 2 + 0.05
                hole = (stair["x"] - stair["sx"] / 2 - 0.05, top - SHAFT_LEN, stair["x"] + stair["sx"] / 2 + 0.05, top)
            timber_ceiling(g, r, hole)
            continue
        if r["id"].startswith("dungeon_cell_"):
            vault(g, x0, z0, x1, z1, 0.7, rough=0.32, ribs=False, steps=5, drips=2 if r["id"][-1] in "25" else 0)
            continue
        if r["id"] in ROCK_ROOMS:
            vault(g, x0, z0, x1, z1, min(1.9, 0.14 * min(x1 - x0, z1 - z0) + 0.4), rough=0.45, ribs=False, drips=5)
            continue
        # Søjlerne bærer: ét hvælv pr. fag, med dragere på søjlerækkerne.
        pillars = [p for p in LAYOUT["props"] if p.get("part") in ("pillar", "bone_pillar") and r["x0"] < p["x"] < r["x1"] and r["z0"] < p["z"] < r["z1"]]
        xs = [x0, *sorted({p["x"] for p in pillars}), x1]
        zs = [z0, *sorted({p["z"] for p in pillars}), z1]
        for xa, xb in zip(xs, xs[1:]):
            for za, zb in zip(zs, zs[1:]):
                span = min(xb - xa, zb - za)
                vault(g, xa, za, xb, zb, min(2.4, 0.1 * span + 0.7), drips={"dungeon_sewer": 9, "dungeon_wine": 4, "dungeon_catacombway": 4}.get(r["id"], 0))
        for x in xs[1:-1]:
            g.abox(to_blender(x - 0.35, CEIL - 0.35, z0), to_blender(x + 0.35, CEIL + 0.05, z1), "Kalk", bottom=True, top=False, grid=2.0)
        for z in zs[1:-1]:
            g.abox(to_blender(x0, CEIL - 0.345, z - 0.345), to_blender(x1, CEIL + 0.05, z + 0.345), "Kalk", bottom=True, top=False, grid=2.0)
    return g


def weld_smooth(me):
    """Hvælvenes felter deler hjørner og får glat skygge (kanter over 35° forbliver skarpe): færre punkter i pakken."""
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bm.to_mesh(me)
    bm.free()
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    me.set_sharp_from_angle(angle=math.radians(35))
    me.update()


def dungeon_chandeliers(meshes, col, g):
    """Lysekroner i midterfagene i Ossuariet og Slægtens krypt; kæden går op i hvælvet."""
    for rid in ("dungeon_ossuary", "dungeon_tombs"):
        x, z = room_center(rid)
        chain(g, to_blender(x, CEIL + 2.2, z), to_blender(x, 4.5, z), 0.2)
        place(meshes, "chandelier", col, to_blender(x, 3.6, z), label=f"lysekrone_{rid}")


def build_fase2():
    meshes = build_kit()
    col_slot = collection("Slot")
    col_inv = collection("Inventar")
    col_fak = collection("Fakler")
    floors = build_floors_fase2()
    floors.build(collection("Gulv"))
    walls = Geo("Mure", vcol=wall_vcol)
    build_walls(walls)
    for p in LAYOUT["props"]:
        part = p.get("part")
        if part == "stair_up":
            stair_up(walls, p)
        elif part == "stair_down":
            stair_down(walls, p)
    if ETAGE == "dungeon":
        dungeon_details(walls)
        dungeon_doors(meshes, col_inv)
    else:
        rugs_and_stains(walls)
        chandeliers(meshes, col_inv, walls)
    walls.build(col_slot)
    if ETAGE == "dungeon":
        loft = dungeon_ceiling()
        dungeon_chandeliers(meshes, col_inv, loft)
        weld_smooth(loft.build(collection("Loft")).data)
        log(f"loft: {loft.tris()} trekanter")
    log(f"mure og gulv: {walls.tris() + floors.tris()} trekanter")
    n = 0
    for i, p in enumerate(LAYOUT["props"]):
        part = p.get("part")
        if p["kind"] == "torch":
            place(meshes, "wall_torch", col_fak, to_blender(p["x"], p["y"], p["z"]), p["rotY"], label=f"fakkel_{i}")
        elif part == "portcullis":
            along, u0, u1, tc = wall_frame(p)
            rot = 0.0 if along == "x" else math.pi / 2
            place(meshes, "portcullis", col_slot, to_blender(p["x"], 0, p["z"]), rot, ((u1 - u0) / 6.0, 1, 1), label=f"faldgitter_{i}")
        elif part in SIZES:
            w, h, d = SIZES[part]
            place(meshes, part, col_inv, to_blender(p["x"], p["y"], p["z"]), p["rotY"], (p["sx"] / w, p["sz"] / d, p["sy"] / h), label=f"{part}_{i}")
            n += 1
    log(f"{n} ting fra inventaret")
    if ETAGE == "dungeon":
        dungeon_decor(meshes, col_inv)
    else:
        wall_decor(meshes, col_inv)
    tris = 0
    for col in (col_slot, col_inv, col_fak, bpy.data.collections["Gulv"]):
        for ob in col.objects:
            tris += sum(len(pl.vertices) - 2 for pl in ob.data.polygons)
    unique = sum(sum(len(pl.vertices) - 2 for pl in m.polygons) for m in meshes.values()) + walls.tris() + floors.tris()
    log(f"i alt {tris} trekanter i scenen, {unique} unikke (byggesættet instanceres)")


def torch_lights():
    """Punktlys ved faklerne (kun til skærmbilleder; spillet tegner sine egne)."""
    wt = LAYOUT["wallTorch"]
    lights = []
    for p in LAYOUT["props"]:
        if p["kind"] != "torch":
            continue
        fz = wt["flame"]["z"] + 0.15
        loc = to_blender(p["x"] + math.sin(p["rotY"]) * fz, wt["flame"]["y"] + 0.1, p["z"] + math.cos(p["rotY"]) * fz)
        light = bpy.data.lights.new("Fakkellys", "POINT")
        light.energy = 900
        light.color = (1.0, 0.6, 0.3)
        light.shadow_soft_size = 0.2
        ob = bpy.data.objects.new("Fakkellys", light)
        ob.location = loc
        bpy.context.scene.collection.objects.link(ob)
        lights.append(ob)
    return lights


# ---------------------------------------------------------------------------
# Skærmbilleder
# ---------------------------------------------------------------------------


def room_center(rid):
    r = ROOMS[rid]
    return (r["x0"] + r["x1"]) / 2, (r["z0"] + r["z1"]) / 2


def interior_view(rid, height=8.0):
    """Kamera inde ved rummets sydvæg, oppe under loftet, der ser ned over hele rummet mod nord."""
    r = ROOMS[rid]
    cx, _ = room_center(rid)
    d = r["z1"] - r["z0"]
    cam = to_blender(cx, height, r["z0"] + 1.0)
    target = to_blender(cx, 0.0, r["z0"] + d * 0.62)
    return cam, target


def plan_labels():
    """Rummenes navne til planbilledet (kun dér; de gemmes og eksporteres ikke)."""
    labels = []
    for r in LAYOUT["rooms"]:
        cu = bpy.data.curves.new("Navn_" + r["id"], "FONT")
        # Lange navne deles i linjer, så de holder sig inde i rummet.
        cu.body = r["name"].replace(" ", "\n")
        longest = max(len(line) for line in cu.body.split("\n"))
        cu.size = min(2.6, (r["x1"] - r["x0"]) * 0.85 / (longest * 0.55))
        cu.align_x = cu.align_y = "CENTER"
        mat = material("navn", (1.0, 1.0, 1.0))
        bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
        bsdf.inputs["Emission Strength"].default_value = 3.0
        cu.materials.append(mat)
        ob = bpy.data.objects.new(cu.name, cu)
        cx, cz = room_center(r["id"])
        ob.location = to_blender(cx, CEIL + 3, cz)
        ob.rotation_euler = (0, 0, math.pi)  # planens kamera er også drejet 180°
        bpy.context.scene.collection.objects.link(ob)
        labels.append(ob)
    return labels


def dungeon_views():
    """Fangekælderens billeder (spillets x, y, z): fra et hjørne lige under loftet, så rummets inventar er frit."""
    views = [
        ("vagtstuen", to_blender(-39.2, 4.2, -33), to_blender(-49, 2.4, -26)),
        ("fangegangen", to_blender(-37, 2.0, -25), to_blender(0, 2.6, -25)),
        # Set oppefra hen over muren, ellers kan man ikke se ind i cellerne.
        ("cellerne", to_blender(-8, 17, -22), to_blender(-8, 0, -32)),
        ("torturkammeret", to_blender(39.2, 3.6, -13.2), to_blender(50, 2.4, -26)),
        ("ossuariet", to_blender(31, 3.4, 9), to_blender(46, 2.6, 21)),
        ("kloakken", to_blender(-5, 3.6, -51), to_blender(-20, 1.8, -45)),
    ]
    if FASE >= 2:
        views += [
            ("cellen", to_blender(4.7, 2.2, -28.3), to_blender(3.4, 2.0, -36)),
            ("fangevogteren", to_blender(-39.4, 3.6, -16.6), to_blender(-48.5, 2.2, -7)),
            ("blodkaelderen", to_blender(27.5, 3.2, -21), to_blender(27, 2.2, -11)),
            ("vinkaelderen", to_blender(-39.4, 3.4, -35.4), to_blender(-51, 2.2, -46)),
            ("dissektionsstuen", to_blender(41, 3.6, -7), to_blender(33.5, 1.8, 2)),
            ("hospitalet", to_blender(49, 3.4, -7), to_blender(60, 2.0, 2)),
            ("katakombegangen", to_blender(11, 2.2, 20), to_blender(24, 2.4, 20)),
            ("krypten", to_blender(9, 3.4, 9), to_blender(-5, 2.6, 22)),
            # Spillerens kamera: 4 m over gulvet bag figuren, målet i øjenhøjde (1,6 m).
            ("spiller_torturkammeret", to_blender(48, 4.0, -14.5), to_blender(48, 1.6, -21.5)),
            ("spiller_ossuariet", to_blender(45, 4.0, 10), to_blender(45, 1.6, 17)),
            ("spiller_gangen", to_blender(-20, 4.0, -25), to_blender(-13, 1.6, -25)),
            ("trappeskakten", to_blender(-50, 1.7, -32.8), to_blender(-50, 4.2, -26)),
            ("pinegangen", to_blender(45, 2.0, 7), to_blender(45, 2.4, -5)),
            ("pinsler", to_blender(48, 2.3, -20.5), to_blender(48.6, 0.8, -31)),
            ("byggesaet", Vector((0, 88, 9)), Vector((0, 106, 0))),
        ]
    return views


def show_vertex_colors():
    """Gang vertex-farverne (snavs og fugt) på grundfarven i de materialer, murene og gulvet bruger."""
    mats = set()
    for name in ("Mure", "Gulv", "Loft"):
        ob = bpy.data.objects.get(name)
        if ob:
            mats.update(m for m in ob.data.materials if m)
    for mat in mats:
        nt = mat.node_tree
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
        attr = nt.nodes.new("ShaderNodeVertexColor")
        attr.layer_name = "Color"
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        base = bsdf.inputs["Base Color"]
        if base.is_linked:
            nt.links.new(base.links[0].from_socket, mix.inputs["A"])
        else:
            mix.inputs["A"].default_value = base.default_value
        nt.links.new(attr.outputs["Color"], mix.inputs["B"])
        nt.links.new(mix.outputs["Result"], base)


def render(prefix):
    """Skærmbilleder med Cycles (kører også uden grafikkort)."""
    sc = bpy.context.scene
    try:
        sc.render.engine = "CYCLES"
    except TypeError:
        pass
    sc.cycles.device = "CPU"
    sc.cycles.samples = 16 if FASE == 1 else 24
    sc.cycles.use_denoising = True
    sc.view_settings.view_transform = "AgX"
    if ETAGE == "dungeon" and FASE >= 2:
        sc.view_settings.exposure = 1.0  # spillet har eget grundlys; ellers drukner cellerne i mørke
    loft = bpy.data.objects.get("Loft")
    if loft:
        # Som i spillet: loftet kaster ingen skygge, så grundlyset når ned i rummene.
        loft.visible_shadow = loft.visible_diffuse = False
    world = sc.world or bpy.data.worlds.new("Verden")
    sc.world = world
    world.use_nodes = True
    bg = next(n for n in world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value = (0.05, 0.05, 0.06, 1)
    sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
    sun.data.energy = 2.5
    sun.data.angle = math.radians(20)
    sun.rotation_euler = (math.radians(35), math.radians(10), math.radians(30))
    sc.collection.objects.link(sun)
    lights = torch_lights() if FASE >= 2 else []
    cam_data = bpy.data.cameras.new("Kamera")
    cam = bpy.data.objects.new("Kamera", cam_data)
    sc.collection.objects.link(cam)
    sc.camera = cam
    cam_data.clip_end = 400
    only = arg("--views")
    want = lambda n: not only or n in only.split(",")

    def look(loc, target):
        cam.location = loc
        cam.rotation_euler = (target - loc).to_track_quat("-Z", "Y").to_euler()

    if want("plan"):
        if loft:
            loft.hide_render = True
        # Nord (spillets +z, Blenders -Y) opad og øst (spillets -x) til højre: kameraet drejes 180°.
        sc.render.resolution_x, sc.render.resolution_y = 1400, 1400
        cam_data.type = "ORTHO"
        cam_data.ortho_scale = LAYOUT["size"] * 1.02
        cam.location = Vector((0, 0, 120))
        labels = []
        if ETAGE == "dungeon":
            # Kælderen fylder kun en del af zonen: klip billedet til rummene, og skriv navnene på.
            x0, x1 = min(r["x0"] for r in ROOMS.values()), max(r["x1"] for r in ROOMS.values())
            z0, z1 = min(r["z0"] for r in ROOMS.values()), max(r["z1"] for r in ROOMS.values())
            sc.render.resolution_x, sc.render.resolution_y = 2000, round(2000 * (z1 - z0 + 4) / (x1 - x0 + 4))
            cam_data.ortho_scale = x1 - x0 + 4
            cam.location = to_blender((x0 + x1) / 2, 120, (z0 + z1) / 2)
            labels = plan_labels()
        cam.rotation_euler = (0, 0, math.pi)
        sc.render.filepath = prefix + "_plan.png"
        bpy.ops.render.render(write_still=True)
        for ob in labels:
            bpy.data.objects.remove(ob, do_unlink=True)

    cam_data.type = "PERSP"
    cam_data.lens = 16
    sc.render.resolution_x, sc.render.resolution_y = 1200, 750
    views = dungeon_views() if ETAGE == "dungeon" else [
        ("fugl", to_blender(-70, 75, -110), to_blender(0, 0, -10)),
        ("portbygningen", *interior_view("ground_gatehouse")),
        ("vestibulen", *interior_view("ground_vestibule")),
        ("trappehallen", *interior_view("ground_stairhall")),
        ("gildesalen", *interior_view("ground_banquet", height=12.0)),
    ]
    if FASE >= 2 and ETAGE == "ground":
        sun.data.energy = 0.6
        views += [
            ("biblioteket", *interior_view("ground_library")),
            ("koekkenet", *interior_view("ground_kitchen")),
            ("spejlsalen", *interior_view("ground_mirrors")),
            ("kapellet", to_blender(31, 8, 29), to_blender(58, 0.5, 29)),
            ("haven", *interior_view("ground_garden", height=10.0)),
            ("mausoleet", *interior_view("ground_mausoleum")),
            ("kasernen", *interior_view("ground_barracks")),
            ("porten", to_blender(0, 7.5, -59.5), to_blender(0, 0.5, -74)),
            ("byggesaet", Vector((-5, 82, 14)), Vector((-5, 108, 0))),
            ("statue", Vector((-51.6, 92.8, 2.6)), Vector((-50, 100, 2.1))),
            ("gisant", Vector((47, 97, 3.2)), Vector((50, 100, 1.0))),
        ]
    for name, loc, target in views:
        if not want(name):
            continue
        cam_data.lens = {"byggesaet": 24, "statue": 50, "gisant": 40}.get(name, 16)
        sun.data.energy = 3.0 if name in ("byggesaet", "plan", "fugl", "statue", "gisant") else (0.6 if FASE >= 2 else 2.5)
        look(loc, target)
        if loft:
            loft.hide_render = name == "cellerne"  # set oppefra
        sc.render.filepath = f"{prefix}_{name}.png"
        bpy.ops.render.render(write_still=True)
    for ob in [cam, sun, *lights]:
        bpy.data.objects.remove(ob, do_unlink=True)


def export_glb():
    """Eksportér etagen (fase 3): gulv, mure, inventar og fakkelholdere, ikke byggesættets række eller lysene.

    Inventaret er sammenkædede kopier (samme mesh), så glTF-filen har hvert modul én gang; pakkescriptet
    (scripts/realistic-castle.ts) gør gentagelserne til GPU-instanser. glTF vender Blenders (x, -z, y) tilbage
    til spillets (x, y, z).
    """
    out = os.path.join(ART, f"castle_{ETAGE}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    for name in ("Gulv", "Slot", "Inventar", "Fakler", "Loft"):
        if name not in bpy.data.collections:
            continue
        for ob in bpy.data.collections[name].objects:
            ob.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=False,
        export_lights=False,
        export_cameras=False,
        export_image_format="AUTO",
        export_vertex_color="ACTIVE",
    )
    log(f"eksporteret: {out} ({os.path.getsize(out) / 1e6:.1f} MB)")


def main():
    clear_scene()
    if FASE == 1:
        build_floors()
        build_blocks()
        double_height_walls()
        build_torches()
    else:
        build_fase2()
    if SAVE:
        # Stueetagen beholder sit navn; de andre etager får hver sin fil, så de ikke overskriver den.
        out = os.path.join(ART, "castle.blend" if ETAGE == "ground" else f"castle_{ETAGE}.blend")
        bpy.ops.wm.save_as_mainfile(filepath=out, relative_remap=True)
        log(f"gemt: {out}")
    if "--export" in ARGV:
        export_glb()
    # Skærmbillederne til sidst: de ganger vertex-farverne på materialerne (som spillet gør), og det skal hverken
    # gemmes eller eksporteres.
    if RENDER:
        show_vertex_colors()
        render(RENDER)


main()

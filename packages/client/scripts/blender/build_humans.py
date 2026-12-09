"""Bygger de to grundlæggende mennesker (human_male og human_female) over
grundfilens A-positur. De er udgangspunktet for alle menneskelige monstre og
fremtidige afarter (andre klæder, farver, hår).

Kør fra repoets rod, én gang pr. model:
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_humans.py -- --model human_male
    blender -b packages/client/art/monsters/monster_base.blend \
        -P packages/client/scripts/blender/build_humans.py -- --model human_female

Valgfrit efter "--":
    --source F    glb med figuren (standard: public/models/realistic/male_peasant.glb
                  eller female_peasant.glb, Quaternius CC0). Kan Blender ikke læse
                  meshopt, så pak den ud først (gltf-transform copy).
    --fase 1      kun den samlede figur (ingen ekstra dele eller farver)
                  (standard fase 2: færre trekanter, samlede materialer, slidte
                  farver, rejsekappe og pung)
    --preview F   eksportér også en ubundet forhåndsvisning til F (.glb)
    --no-save     gem ikke art/monsters/<model>.blend

Fremgangsmåde: Quaternius-figurens dele (krop, tøj, hoved, øjne, øjenbryn, hår)
hentes ind med deres eget skelet i T-positur. Det skelet stilles knogle for
knogle i grundfilens A-positur, delene "bages" i den stilling og flyttes over på
grundfilens skelet med deres egne vægte. Grundfilens skelet røres ikke.
Kvinden får dermed mandens led (et par centimeter bredere og højere).
Bind og eksportér derefter med bind_and_export.py som de andre monstre.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

ARGV = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(name, default=None):
    return ARGV[ARGV.index(name) + 1] if name in ARGV else default


MODEL = arg("--model", "human_male")
if MODEL not in ("human_male", "human_female"):
    raise SystemExit(f"ukendt model: {MODEL}")
MALE = MODEL == "human_male"
FASE = int(arg("--fase", "2"))
PREVIEW = arg("--preview")
SAVE = "--no-save" not in ARGV
PREFIX = "HM_" if MALE else "HF_"


def repo_dir():
    d = os.path.dirname(os.path.abspath(bpy.data.filepath or __file__))
    while d != os.path.dirname(d):
        if os.path.isdir(os.path.join(d, "packages", "client")):
            return d
        d = os.path.dirname(d)
    raise SystemExit("fandt ikke repoet")


SOURCE = arg("--source") or os.path.join(
    repo_dir(), "packages", "client", "public", "models", "realistic", ("male" if MALE else "female") + "_peasant.glb")

ARM = bpy.data.objects["Armature"]


def log(msg):
    print(f"[{MODEL}] {msg}", flush=True)


def import_figure():
    """Henter figuren ind og returnerer (skelet, dele)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=SOURCE)
    new = [o for o in bpy.data.objects if o not in before]
    src_arm = next(o for o in new if o.type == "ARMATURE")
    parts = [o for o in new if o.type == "MESH" and o.parent == src_arm]
    for o in new:
        if o is not src_arm and o not in parts:
            bpy.data.objects.remove(o, do_unlink=True)
    return src_arm, parts


def pose_like_base(src_arm):
    """Stiller det hentede skelet, så hver knogle ligger som grundfilens knogle i hvile (A-positur)."""
    ARM.data.pose_position = "REST"
    src_arm.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    inv = src_arm.matrix_world.inverted()

    def depth(b):
        n = 0
        while b.parent:
            n, b = n + 1, b.parent
        return n

    for pb in sorted(src_arm.pose.bones, key=lambda p: depth(p.bone)):
        target = ARM.data.bones.get(pb.name)
        if not target:
            continue
        pb.matrix = inv @ ARM.matrix_world @ target.matrix_local
        bpy.context.view_layer.update()


def bake_and_move(src_arm, parts):
    """Bager delene i den nye stilling og flytter dem over på grundfilens skelet."""
    out = []
    for ob in parts:
        if ob.data.shape_keys:
            ob.shape_key_clear()
        mod = next((m for m in ob.modifiers if m.type == "ARMATURE"), None)
        if mod:
            with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
                bpy.ops.object.modifier_apply(modifier=mod.name)
        mw = ob.matrix_world.copy()
        ob.parent = ARM
        ob.matrix_world = mw
        m = ob.modifiers.new("Armature", "ARMATURE")
        m.object = ARM
        ob.name = PREFIX + ob.name.split(".")[0]
        ob.data.name = ob.name
        out.append(ob)
    bpy.data.objects.remove(src_arm, do_unlink=True)
    return out


# --- Fase 2: detaljer og materialer ---

# Hvor meget hver del skæres ned (andel af trekanterne, der bliver tilbage).
# Øjne og øjenbryn er tynde kort og røres ikke.
DECIMATE = {
    "Arms": 0.55 if MALE else 0.45, "Body": 0.6, "Feet": 0.5, "Legs": 0.75,
    "SuperHero": 0.55, "Hair": 0.6, "Beard": 0.7,
}
# Landstrygerne er slidte: tøjet bliver mudret og lidt mørkere.
WORN_TINT = (0.74, 0.68, 0.58, 1.0)
# Farver (sRGB) kappen og pungen henter fra bondetøjets tekstur.
CLOAK_COLOR = (0.46, 0.43, 0.34) if MALE else (0.50, 0.33, 0.27)
POUCH_COLOR = (0.42, 0.26, 0.13)


def decimate(parts):
    for ob in parts:
        ratio = next((r for key, r in DECIMATE.items() if key in ob.name), None)
        if not ratio:
            continue
        mod = ob.modifiers.new("Decimate", "DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_move_to_index(modifier=mod.name, index=0)
            bpy.ops.object.modifier_apply(modifier=mod.name)


def merge_materials(parts):
    """Ens materialer (samme billede, fx håret og skægget) bliver til ét."""
    def key(mat):
        return tuple(sorted(n.image.name.split(".")[0] for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and n.image))

    first = {}
    for ob in parts:
        for slot in ob.material_slots:
            mat = slot.material
            if not mat or not mat.use_nodes:
                continue
            slot.material = first.setdefault(key(mat), mat)


def tint(mat):
    """Ganger tøjets grundfarve med WORN_TINT (glTF: baseColorFactor)."""
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    link = bsdf.inputs["Base Color"].links[0] if bsdf.inputs["Base Color"].links else None
    if not link or link.from_node.type != "TEX_IMAGE":
        return
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs["Factor"].default_value = 1.0
    mix.inputs["B"].default_value = WORN_TINT
    nt.links.new(link.from_socket, mix.inputs["A"])
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    mat.use_backface_culling = False


def texture_spot(mat, color, block=16):
    """Finder et roligt felt i materialets tekstur med en farve tæt på `color` (UV-midtpunkt)."""
    img = next(n.image for n in mat.node_tree.nodes if n.type == "TEX_IMAGE" and "BaseColor" in n.image.name)
    w, h = img.size
    px = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(px)
    px = px.reshape(h, w, 4)[:, :, :3]
    bh, bw = h // block, w // block
    blocks = px[: bh * block, : bw * block].reshape(bh, block, bw, block, 3)
    mean = blocks.mean(axis=(1, 3))
    var = blocks.var(axis=(1, 3)).sum(axis=2)
    # Pixeldata er lineære; der sammenlignes i sRGB, så sorte, ubrugte felter ikke vinder.
    srgb = np.power(np.clip(mean, 0, 1), 1 / 2.2)
    score = np.abs(srgb - np.array(color, dtype=np.float32)).sum(axis=2) + var * 20
    j, i = np.unravel_index(np.argmin(score), score.shape)
    log(f"farvefelt til {color}: sRGB {tuple(round(float(x), 2) for x in srgb[j, i])} ({img.name})")
    return Vector(((i + 0.5) * block / w, (j + 0.5) * block / h)), block / w * 0.3


def mesh_object(name, verts, faces, mat, color, grid=None):
    """Et mesh med materialet `mat`; UV'erne lægges i et roligt felt med farven `color`.
    `grid` = (rækker, søjler) giver UV'er i samme retning som gitteret, så normalmappet ikke vender tilfældigt."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    me.materials.append(mat)
    uv = me.uv_layers.new(name="UVMap")
    center, spread = texture_spot(mat, color)
    for poly in me.polygons:
        poly.use_smooth = True
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            if grid:
                r, c = divmod(vi, grid[1] + 1)
                u, v = c / grid[1] - 0.5, 0.5 - r / grid[0]
            else:
                a = 2 * math.pi * (vi % 8) / 8
                u, v = math.cos(a) * 0.5, math.sin(a) * 0.5
            uv.data[li].uv = (center.x + u * spread, center.y + v * spread)
    return ob


def section(sources, z, band=0.035):
    """Kroppens tværsnit i højden z: (halv bredde, midte i y, bagkant i y)."""
    pts = [p for p in sources if abs(p.z - z) < band and abs(p.x) < 0.3]
    if not pts:
        return 0.15, 0.0, 0.1
    xs = [abs(p.x) for p in pts]
    ys = [p.y for p in pts]
    return max(xs), (max(ys) + min(ys)) / 2, max(ys)


def build_cloak(sources):
    """En rejsekappe fra skuldrene til knæene, lagt om kroppen bagfra (front mod -Y, så ryggen er +Y)."""
    rows, cols = 18, 14
    top, bottom = 1.55, 0.52
    verts, faces = [], []
    for r in range(rows + 1):
        t = r / rows
        z = top + (bottom - top) * t
        half, mid, back = section(sources, z)
        # Øverst en krave tæt om halsen, der vider sig ud over skuldrene.
        collar = max(0.0, 1 - (top - z) / 0.12)
        half = max(half, 0.17) * (1 - 0.55 * collar) + 0.035 + 0.08 * t
        depth = max(back - mid, 0.08) + 0.035 + 0.05 * t
        wrap = math.radians(70 + 25 * min(t * 2, 1) + 45 * collar)
        for c in range(cols + 1):
            a = -wrap + 2 * wrap * c / cols
            # Lidt folder nederst.
            fold = 0.012 * t * math.sin(c * 1.7)
            verts.append(Vector((math.sin(a) * (half + fold), mid + math.cos(a) * (depth + fold), z)))
    for r in range(rows):
        for c in range(cols):
            i = r * (cols + 1) + c
            faces.append((i, i + cols + 1, i + cols + 2, i + 1))
    return verts, faces


def build_pouch():
    """En lille læderpung ved højre hofte (figurens højre er -X)."""
    cx, cy, cz = -0.17, -0.05, 0.98
    verts, faces = [], []
    seg = 8
    for ring, (zz, rr) in enumerate([(0.06, 0.035), (0.03, 0.05), (-0.03, 0.05), (-0.06, 0.03)]):
        for k in range(seg):
            a = 2 * math.pi * k / seg
            verts.append(Vector((cx + math.cos(a) * rr * 0.8, cy + math.sin(a) * rr, cz + zz)))
    for ring in range(3):
        for k in range(seg):
            a, b = ring * seg + k, ring * seg + (k + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    verts += [Vector((cx, cy, cz + 0.06)), Vector((cx, cy, cz - 0.06))]
    top, bot = len(verts) - 2, len(verts) - 1
    for k in range(seg):
        faces.append((top, (k + 1) % seg, k))
        faces.append((bot, 3 * seg + k, 3 * seg + (k + 1) % seg))
    return verts, faces


def copy_weights(ob, sources_obs, k=6):
    """Giver kappen vægte fra de nærmeste punkter på kroppen; forneden mest bækkenet, så den ikke flækker mellem benene."""
    pts, weights = [], []
    for so in sources_obs:
        names = {g.index: g.name for g in so.vertex_groups}
        mw = so.matrix_world
        for v in so.data.vertices:
            pts.append(mw @ v.co)
            weights.append({names[g.group]: g.weight for g in v.groups if g.weight > 0.01})
    tree = KDTree(len(pts))
    for i, p in enumerate(pts):
        tree.insert(p, i)
    tree.balance()
    for v in ob.data.vertices:
        acc = {}
        for _, i, d in tree.find_n(ob.matrix_world @ v.co, k):
            for name, w in weights[i].items():
                acc[name] = acc.get(name, 0.0) + w / (d + 0.01)
        total = sum(acc.values()) or 1.0
        acc = {n: w / total for n, w in acc.items()}
        z = (ob.matrix_world @ v.co).z
        hips = min(max((1.0 - z) / 0.3, 0.0), 1.0) * 0.6
        if hips:
            acc = {n: w * (1 - hips) for n, w in acc.items()}
            acc["pelvis"] = acc.get("pelvis", 0.0) + hips
        for name, w in acc.items():
            if w > 0.02:
                g = ob.vertex_groups.get(name) or ob.vertex_groups.new(name=name)
                g.add([v.index], w, "REPLACE")


def bind(ob):
    ob.parent = ARM
    ob.matrix_parent_inverse = ARM.matrix_world.inverted()
    m = ob.modifiers.new("Armature", "ARMATURE")
    m.object = ARM


def details(parts):
    decimate(parts)
    merge_materials(parts)
    cloth = next(o for o in parts if "Body" in o.name).data.materials[0]
    tint(cloth)
    body_parts = [o for o in parts if any(k in o.name for k in ("Body", "Legs", "SuperHero"))]
    sources = [o.matrix_world @ v.co for o in body_parts for v in o.data.vertices if (o.matrix_world @ v.co).z < 1.5]

    verts, faces = build_cloak(sources)
    cloak = mesh_object(PREFIX + "Kappe", verts, faces, cloth, CLOAK_COLOR, grid=(18, 14))
    copy_weights(cloak, body_parts)
    bind(cloak)

    verts, faces = build_pouch()
    pouch = mesh_object(PREFIX + "Pung", verts, faces, cloth, POUCH_COLOR)
    pouch.vertex_groups.new(name="pelvis").add(list(range(len(verts))), 1.0, "REPLACE")
    bind(pouch)
    return parts + [cloak, pouch]


def main():
    for o in [o for o in bpy.data.objects if o.name.startswith(PREFIX)]:
        bpy.data.objects.remove(o, do_unlink=True)
    for name in ("SuperHero_Male", "Eyes", "Eyebrows"):
        o = bpy.data.objects.get(name)
        if o:
            o.hide_set(True)
            o.hide_render = True

    src_arm, parts = import_figure()
    log(f"hentet {len(parts)} dele fra {os.path.basename(SOURCE)}")
    pose_like_base(src_arm)
    parts = bake_and_move(src_arm, parts)
    ARM.data.pose_position = "POSE"
    bpy.context.view_layer.update()
    if FASE >= 2:
        parts = details(parts)
        bpy.context.view_layer.update()

    tris = 0
    for o in parts:
        o.data.calc_loop_triangles()
        tris += len(o.data.loop_triangles)
    log(f"{len(parts)} dele, ca. {tris} trekanter, materialer: {sorted({m.name for o in parts for m in o.data.materials})}")

    if PREVIEW:
        bpy.ops.object.select_all(action="DESELECT")
        for o in parts:
            o.select_set(True)
        bpy.ops.export_scene.gltf(filepath=PREVIEW, export_format="GLB", use_selection=True,
                                  export_skins=False, export_animations=False)
        log(f"forhåndsvisning: {PREVIEW}")
    if SAVE:
        out = os.path.join(os.path.dirname(bpy.data.filepath), MODEL + ".blend")
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=out)
        log(f"gemt: {out}")


main()

"""Fælles værktøj til Dalens vilde natur (6.145): kroppe som formler, der bliver til net, vægte efter knoglerne,
maling efter pladsen på figuren og løse totter af pels. Bruges af build_wildlife.py (dyrene) og build_goblins.py.

Kroppen er et sæt mærkede formler ("pels", "hov", "hud" ...). Nettet lægges om foreningen af dem, og hver plet på
teksturen får farve efter det mærke, der ligger nærmest, så kanten mellem fx støvle og bukser er skarp.
"""

import math
import os
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree

try:
    from skimage import measure
except ImportError:             # Blenders egen Python har ikke skimage, men den har OpenVDB.
    measure = None
    import openvdb

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import monster_kit as kit  # noqa: E402
from monster_kit import *  # noqa: E402,F403


def tcap(p, a, b, ra, rb):
    """Kapsel, der smalner fra ra til rb."""
    a, b = np.array(a, np.float32), np.array(b, np.float32)
    t = np.clip(((p - a) @ (b - a)) / ((b - a) @ (b - a)), 0, 1)
    return np.linalg.norm(p - a - (b - a) * t[..., None], axis=-1) - (ra + (rb - ra) * t)


def union(parts, k):
    """Blød forening af mange former."""
    d = parts[0]
    for q in parts[1:]:
        d = blend(d, q, k)
    return d


def mirror(p):
    q = p.copy()
    q[..., 0] = np.abs(q[..., 0])
    return q


def solid(labels, lo, hi, step):
    """Net om foreningen af de mærkede formler i kassen lo-hi: (punkter, flader)."""
    axes = [np.arange(a, b + step, step, np.float32) for a, b in zip(lo, hi)]
    shape = [len(a) for a in axes]
    d = np.empty(shape, np.float32)
    # Skive for skive, så hukommelsen holder.
    for i in range(0, shape[0], 24):
        g = np.stack(np.meshgrid(axes[0][i:i + 24], axes[1], axes[2], indexing="ij"), -1)
        d[i:i + 24] = np.min([f(g) for f in labels.values()], 0)
    if measure is None:
        vdb = openvdb.FloatGrid(1.0)
        vdb.copyFromArray(d)
        v, tri, quad = vdb.convertToPolygons(isovalue=0.0, adaptivity=0.0)
        return v * step + np.array(lo), np.concatenate([tri, quad[:, [0, 1, 2]], quad[:, [0, 2, 3]]]).astype(int)
    v, f, _, _ = measure.marching_cubes(d, 0.0, spacing=(step,) * 3)
    return v + np.array(lo), f[:, ::-1]


class Figure:
    """Samler figurens dele i ét net. Hvert punkt har et delnummer, og formlernes dele males efter mærkerne."""

    def __init__(self):
        self.verts, self.faces, self.part, self.rigid = [], [], [], []
        self.names, self.fields = [], []

    def add(self, name, verts, faces, bone=None, labels=None):
        """bone: hele delen følger én knogle; ellers vægtes den efter afstanden til knoglerne."""
        base = len(self.verts)
        self.verts += [Vector(v) for v in verts]
        self.faces += [tuple(int(base + i) for i in f) for f in faces]
        self.part += [len(self.names)] * len(verts)
        self.rigid += [bone] * len(verts)
        self.names.append(name)
        self.fields.append(labels)

    def solid(self, name, labels, lo, hi, step, tris, bone=None):
        v, f = solid(labels, lo, hi, step)
        me = bpy.data.meshes.new("tmp")
        me.from_pydata([tuple(map(float, p)) for p in v], [], [tuple(map(int, q)) for q in f])
        ob = bpy.data.objects.new("tmp", me)
        bpy.context.scene.collection.objects.link(ob)
        mod = ob.modifiers.new("d", "DECIMATE")
        mod.ratio = min(1.0, tris / len(f))
        ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
        self.add(name, [q.co.copy() for q in ev.vertices], [tuple(p.vertices) for p in ev.polygons], bone, labels)
        bpy.data.objects.remove(ob, do_unlink=True)

    def ball(self, name, c, r, bone, seg=12, rings=8, squash=(1, 1, 1)):
        rows = [[Vector(c) + Vector((math.sin(math.pi * j / rings) * math.cos(2 * math.pi * i / seg) * squash[0],
                                     math.sin(math.pi * j / rings) * math.sin(2 * math.pi * i / seg) * squash[1],
                                     math.cos(math.pi * j / rings) * squash[2])) * r for i in range(seg + 1)] for j in range(rings + 1)]
        v, f = grid(rows)
        self.add(name, v, [q[::-1] for q in f], bone)

    def build(self, name, mat, bones):
        """Ét objekt med udfoldet tekstur; dets punkter vægtes efter `bones` (se weigh)."""
        me = bpy.data.meshes.new(name)
        me.from_pydata([tuple(v) for v in self.verts], [], self.faces)
        for key, vals in (("del", self.part), ("stift", [0 if b is None else 1 for b in self.rigid])):
            me.attributes.new(key, "INT", "POINT").data.foreach_set("value", vals)
        # Knoglens nummer til de stive dele.
        names = sorted({b for b in self.rigid if b})
        me.attributes.new("knogle", "INT", "POINT").data.foreach_set("value", [names.index(b) if b else 0 for b in self.rigid])
        ob = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(ob)
        bpy.context.view_layer.objects.active = ob
        for o in bpy.context.selected_objects:
            o.select_set(False)
        ob.select_set(True)
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.mesh.remove_doubles(threshold=0.0003)
        bpy.ops.mesh.dissolve_degenerate(threshold=0.0004)
        bpy.ops.mesh.normals_make_consistent(inside=False)
        me.uv_layers.new(name="UVMap")
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.004, area_weight=0.6)
        bpy.ops.object.mode_set(mode="OBJECT")
        me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
        me.materials.append(mat)
        get = lambda key: np.array([a.value for a in me.attributes[key].data])  # noqa: E731
        part, stiff, bone = get("del"), get("stift"), get("knogle")
        for key in ("del", "stift", "knogle"):
            me.attributes.remove(me.attributes[key])
        co = np.array([v.co for v in me.vertices], np.float32)
        bones = {**bones, **{b: [((0, 0, 50), (0, 0, 51), 0.0, 0)] for b in names if b not in bones}}
        weights, order = weigh(co, [tuple(e.vertices) for e in me.edges], bones)
        for i in np.nonzero(stiff)[0]:
            weights[i] = 0
            weights[i, order.index(names[bone[i]])] = 1
        assign(ob, weights, order)
        return ob, part


def weigh(co, edges, bones, soft=0.09, rounds=10):
    """Vægte efter afstanden til hver knogles overflade og derefter glattet hen over nettet.
    bones: {knogle: [(a, b, radius, side)]}; side 1/-1 gælder kun den side af kroppen, 0 begge."""
    order = list(bones)
    d = np.full((len(co), len(order)), 9.0, np.float32)
    for k, name in enumerate(order):
        for a, b, r, side in bones[name]:
            q = capsule(co, a, b, r)
            if side:
                q = q + np.maximum(0, -side * co[:, 0]) * 4
            d[:, k] = np.minimum(d[:, k], q)
    w = np.maximum(0, 1 - (d - d.min(1, keepdims=True)) / soft) ** 2
    w /= w.sum(1, keepdims=True)
    e = np.array(edges)
    deg = np.bincount(e.ravel(), minlength=len(co)).astype(np.float32)[:, None]
    for _ in range(rounds):
        acc = np.zeros_like(w)
        np.add.at(acc, e[:, 0], w[e[:, 1]])
        np.add.at(acc, e[:, 1], w[e[:, 0]])
        w = w * 0.4 + acc / np.maximum(deg, 1) * 0.6
    return w, order


def assign(ob, w, order):
    # Højst fire knogler pr. punkt (glTF).
    cut = np.sort(w, 1)[:, -4][:, None] if w.shape[1] > 4 else 0
    w = np.where((w >= cut) & (w > 0.015), w, 0)
    w = w / np.maximum(w.sum(1, keepdims=True), 1e-6)
    for k, name in enumerate(order):
        vg = ob.vertex_groups.new(name=name)
        for i in np.nonzero(w[:, k])[0]:
            vg.add([int(i)], float(w[i, k]), "REPLACE")
    ob.parent = arm()
    ob.modifiers.new("Armature", "ARMATURE").object = arm()


def texels(ob, part):
    """Hver farvet plet på teksturen: (maske, plads, normal, delnummer)."""
    me = ob.data
    n = np.array([v.normal for v in me.vertices], np.float32)
    co = np.array([v.co for v in me.vertices], np.float32)
    field, hit, _ = raster(ob, np.concatenate([co, n, part[:, None].astype(np.float32)], 1))
    q = field[hit]
    nn = q[:, 3:6] / np.maximum(np.linalg.norm(q[:, 3:6], axis=1, keepdims=True), 1e-6)
    return hit, q[:, :3], nn, np.rint(q[:, 6]).astype(int)


def label_of(fig, p, part):
    """Navnet på det mærke, hver plet hører til."""
    out = np.empty(len(p), object)
    for k, (name, labels) in enumerate(zip(fig.names, fig.fields)):
        sel = np.nonzero(part == k)[0]
        if not len(sel):
            continue
        if labels is None:
            out[sel] = name
            continue
        keys = list(labels)
        near = np.argmin([labels[key](p[sel]) for key in keys], 0)
        out[sel] = np.array(keys, object)[near]
    return out


def paint(fig, ob, part, name, brush, rough=0.8, strength=2.0, glow=None):
    """brush(plads, normal, mærke) giver (farve, højde); glow(…) farven på det, der lyser."""
    hit, p, n, k = texels(ob, part)
    lab = label_of(fig, p, k)
    col, height = brush(p, n, lab)
    rgb, h = np.zeros((ATLAS, ATLAS, 3), np.float32) + 0.2, np.zeros((ATLAS, ATLAS), np.float32)
    rgb[hit], h[hit] = np.clip(col, 0, 1), height
    # Uden for øerne er højden den samme som på kanten, så kanten ikke får en streg.
    base = float(np.median(height))
    h[~hit] = base
    nm = normal_map(h, strength)
    edge = ~(hit & np.roll(hit, 1, 0) & np.roll(hit, -1, 0) & np.roll(hit, 1, 1) & np.roll(hit, -1, 1))
    nm[edge] = (0.5, 0.5, 1.0)
    light = None
    if glow is not None:
        g = np.zeros((ATLAS, ATLAS, 3), np.float32)
        g[hit] = glow(p, n, lab)
        light = new_image(name + "_lys", g)
    mat = painted_material(name, new_image(name + "_farve", rgb), new_image(name + "_normal", nm, noncolor=True), light, rough=rough)
    return mat


def tufts(ob, count, rule, seed=7):
    """Totter af pels på nettet. rule(plads, normal) giver None eller (længde, bredde, løft, retning).
    Returnerer (punkter, flader, normaler, tottens rod for hver tot, vægtkilde)."""
    rnd = np.random.default_rng(seed)
    me = ob.data
    me.calc_loop_triangles()
    tri = np.array([t.vertices for t in me.loop_triangles])
    co = np.array([v.co for v in me.vertices], np.float32)
    no = np.array([v.normal for v in me.vertices], np.float32)
    area = np.linalg.norm(np.cross(co[tri[:, 1]] - co[tri[:, 0]], co[tri[:, 2]] - co[tri[:, 0]]), axis=1)
    cards, tries = [], 0
    while len(cards) < count and tries < count * 60:
        tries += 1
        t = tri[rnd.choice(len(tri), p=area / area.sum())] if tries % 64 == 1 else tri[picks[tries % 64]]
        if tries % 64 == 1:
            picks = rnd.choice(len(tri), 64, p=area / area.sum())
        b = rnd.dirichlet((1, 1, 1))
        p, n = b @ co[t], Vector(b @ no[t]).normalized()
        r = rule(p, n, rnd)
        if r is None:
            continue
        length, wide, lift, flow = r
        flow = Vector(flow) + Vector(rnd.normal(0, 0.16, 3))
        flow = (flow - n * flow.dot(n)).normalized()
        cards.append((Vector(p), n, flow, length * float(rnd.uniform(0.75, 1.25)), wide * float(rnd.uniform(0.8, 1.2)), lift * float(rnd.uniform(0.6, 1.4)), int(t[0])))
    return cards


def fur_object(ob, cards, tone, colors, name, rough=0.8):
    """Bygger totterne som strimler med klippet alfa. tone(rod) giver striben (0-7); colors er de otte farver."""
    verts, faces, uvs, normals, src = [], [], [], [], []
    for (p, n, flow, length, wide, lift, near), k in zip(cards, tone):
        side = flow.cross(n)
        root, base = p - n * 0.006, len(verts)
        reg = column((0, 0, 1024, 1024), int(k), 8)
        for r, t in enumerate((0.0, 0.5, 1.0)):
            c = root + flow * length * t + n * length * lift * (t - 0.5 * t * t)
            w = wide * (1 - 0.35 * t)
            verts += [c - side * w, c + side * w]
            uvs += [region_uv(reg, 0.0, t), region_uv(reg, 1.0, t)]
        quad = [(base, base + 1, base + 3, base + 2), (base + 2, base + 3, base + 5, base + 4)]
        a, b, c = verts[base], verts[base + 1], verts[base + 2]
        if (b - a).cross(c - a).dot(n) < 0:
            quad = [q[::-1] for q in quad]
        faces += quad
        normals += [tuple(n)] * 6
        src += [near] * 6
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    uv = me.uv_layers.new(name="UVMap").data
    for loop in me.loops:
        uv[loop.index].uv = uvs[loop.vertex_index]
    me.polygons.foreach_set("use_smooth", [True] * len(me.polygons))
    fur = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(fur)
    groups = {g.index: g.name for g in ob.vertex_groups}
    for i, s in enumerate(src):
        for g in ob.data.vertices[s].groups:
            vg = fur.vertex_groups.get(groups[g.group]) or fur.vertex_groups.new(name=groups[g.group])
            vg.add([i], g.weight, "REPLACE")
    fur.parent = arm()
    fur.modifiers.new("Armature", "ARMATURE").object = arm()
    me.normals_split_custom_set_from_vertices(normals)
    # Otte striber strå: tætte ved roden og løse spidser.
    rnd, w = np.random.default_rng(3), 128
    rgb, alpha = np.zeros((1024, 1024, 3), np.float32), np.zeros((1024, 1024), np.float32)
    ys = np.linspace(0, 1, 1024)
    for k in range(8):
        tile_a, tile_c = np.zeros((1024, w), np.float32), np.zeros((1024, w, 3), np.float32) + colors[k] * 0.55
        xs = np.arange(w)
        for _ in range(26):
            x0, bend, tip, thick = rnd.uniform(0.14, 0.86) * w, rnd.normal(0, 12), rnd.uniform(0.55, 0.99), rnd.uniform(3.0, 5.5)
            shade_ = rnd.uniform(0.72, 1.22)
            cx = x0 + bend * ys ** 2
            half = thick * np.clip((tip - ys) / tip, 0, 1) ** 0.6
            on = np.abs(xs[None, :] - cx[:, None]) < half[:, None]
            tile_a[on] = 1
            tile_c[on] = (colors[k] * shade_ * (0.62 + 0.5 * ys)[:, None])[np.nonzero(on)[0]]
        rgb[:, k * w:(k + 1) * w], alpha[:, k * w:(k + 1) * w] = tile_c, tile_a
    step = 2
    mat = painted_material(name, new_image(name + "_farve", rgb[::step, ::step], alpha[::step, ::step]), rough=rough, clip=True)
    mat.use_backface_culling = True
    me.materials.append(mat)
    return fur


def quantize(colors):
    """Totternes farver samlet i otte toner: (stribe for hver tot, de otte farver)."""
    c = np.asarray(colors)
    rank = np.argsort(np.argsort(c.mean(1)))
    k = np.minimum(rank * 8 // max(len(c), 1), 7)
    return k, np.array([c[k == i].mean(0) if (k == i).any() else c.mean(0) for i in range(8)], np.float32)


def grain(p, freq, off, along=(1.0, 0.18, 1.0)):
    """Hår, der ligger langs kroppen: støj, der er trukket ud på langs."""
    return noise3(p * np.array(along, np.float32), freq, 3, off)


def views_of(center, width, names=("side", "skraa", "front", "bag"), size=(760, 640)):
    """Billeder fra fire sider i ét ark."""
    turn = {"side": (-90, 6), "skraa": (-38, 14), "front": (-4, 6), "bag": (-215, 22), "hoved": (-50, 6)}

    def render_views(prefix):
        cam, suns = studio()
        images = []
        for name in names:
            c, w = (center, width) if not isinstance(center, dict) else (center[name], width[name])
            aim(cam, suns, *turn[name], c, w)
            images.append(shot(f"{prefix}_{kit._model[0]}_{name}", size))
        sheet(images, f"{prefix}_{kit._model[0]}.png", 2)
    return render_views


def studio():
    """Lys og kamera. Cycles kører uden skærmkort, så billederne også kan laves i skyen."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.max_bounces, scene.cycles.transparent_max_bounces = int(arg("--samples", "10")), 2, 24
    scene.cycles.use_denoising = False
    scene.world = scene.world or bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    bg.inputs["Color"].default_value, bg.inputs["Strength"].default_value = (0.30, 0.34, 0.38, 1), 0.9
    scene.view_settings.view_transform = "Standard"
    for o in [o for o in bpy.data.objects if o.type in ("CAMERA", "LIGHT")]:
        bpy.data.objects.remove(o, do_unlink=True)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    scene.collection.objects.link(cam)
    scene.camera = cam
    suns = []
    for energy, color, t, tl in ((3.0, (1.0, 0.94, 0.84), 35, 50), (0.8, (0.75, 0.85, 1.0), -60, 65), (1.0, (0.8, 0.9, 1.0), 170, 55)):
        sun = bpy.data.objects.new("Sol", bpy.data.lights.new("Sol", "SUN"))
        sun.data.energy, sun.data.color = energy, color
        scene.collection.objects.link(sun)
        suns.append((sun, math.radians(t), math.radians(tl)))
    return cam, suns


def aim(cam, suns, turn, tilt, look, width):
    a, e = math.radians(turn), math.radians(tilt)
    d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
    cam.location = Vector(look) + d * 6
    cam.rotation_euler = (math.pi / 2 - e, 0, a)
    cam.data.ortho_scale = width
    for sun, t, tl in suns:
        sun.rotation_euler = (tl, 0, a + t)


def shot(path, size):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = size
    scene.render.filepath = path + ".png"
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path + ".png")
    px = np.empty(size[0] * size[1] * 4, np.float32)
    img.pixels.foreach_get(px)
    bpy.data.images.remove(img)
    os.remove(path + ".png")
    return px.reshape(size[1], size[0], 4)


def sheet(images, path, cols):
    while len(images) % cols:
        images.append(np.ones_like(images[0]) * 0.3)
    rows = [np.concatenate(images[i:i + cols], 1) for i in range(0, len(images), cols)]
    a = np.concatenate(rows[::-1], 0)
    img = bpy.data.images.new("ark", a.shape[1], a.shape[0], alpha=True)
    img.pixels.foreach_set(a.ravel())
    img.filepath_raw, img.file_format = path, "PNG"
    img.save()
    log(f"billede: {path}")


def clip_sheet(clips, look, width, prefix, apply=None, size=(400, 300), turn=(-65, 10)):
    """Fire billeder fra hvert klip; melder også figurens laveste punkt."""
    scene = bpy.context.scene
    cam, suns = studio()
    aim(cam, suns, *turn, look, width)
    images = []
    for name, n, _, loop in clips:
        arm().animation_data.action = bpy.data.actions[name]
        low = []
        for t in (0.0, 0.25, 0.5, 0.75) if loop else (0.2, 0.45, 0.7, 1.0):
            scene.frame_set(1 + round(t * (n - 1)))
            dg = bpy.context.evaluated_depsgraph_get()
            z = 9.0
            for o in [o for o in bpy.data.objects if o.type == "MESH"]:
                ev = o.evaluated_get(dg)
                co = np.empty(len(ev.data.vertices) * 3, np.float32)
                ev.data.vertices.foreach_get("co", co)
                z = min(z, float(co[2::3].min()))
            low.append(round(z, 3))
            images.append(shot(f"{prefix}_{kit._model[0]}_{name}", size))
        log(f"{name}: laveste punkt {low}")
    sheet(images, f"{prefix}_{kit._model[0]}_klip.png", 4)

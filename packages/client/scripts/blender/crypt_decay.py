"""Forfaldet i krypten under klosteret (bruges af build_crypt.py --zone catacombs).

Ruller kassernes lige flader ud til noget, der har ligget under jorden i tre hundrede år: murene buler og er
skallet ned til brokkerne, bånd og piller er lagt sten for sten og mangler stykker, søjlerne er gnavet, gulvet har
sat sig, og over det hele ligger hvælv, som enkelte steder er styrtet ned. Kollisionen er stadig kun kasserne, så
intet stikker mere end ca. 10 cm frem foran en mur, og gulvet løfter sig højst et par centimeter.

Til sidst bages skyggen i kroge og hjørner til modellens hjørnefarver sammen med fugt, mos og sod.
"""

import math
import random

import bmesh
import bpy
import numpy as np
from mathutils import Vector, noise

rng = random.Random(4242)


def n3(x, y, z, scale, seed=0.0):
    return noise.noise(Vector((x * scale + seed, y * scale - seed, z * scale + seed * 0.5)))


def smooth(a, b, x):
    t = min(max((x - a) / (b - a), 0.0), 1.0)
    return t * t * (3 - 2 * t)


def grid(geo, pts, uvs, mat, toward):
    """Sammenhængende net af punkter (rækker af kolonner); `mat(r, c)` pr. flade. Vendes mod retningen `toward`."""
    rows, cols = len(pts), len(pts[0])
    a, b, c = Vector(pts[0][0]), Vector(pts[0][1]), Vector(pts[1][0])
    flip = (b - a).cross(c - a).dot(Vector(toward)) < 0
    base = len(geo.v)
    for row in pts:
        geo.v.extend(Vector(p) for p in row)
    for r in range(rows - 1):
        for k in range(cols - 1):
            m = mat(r, k)
            if m is None:
                continue
            ids = [(r, k), (r, k + 1), (r + 1, k + 1), (r + 1, k)]
            if flip:
                ids.reverse()
            geo.f.append(tuple(base + i * cols + j for i, j in ids))
            geo.mat.append(m)
            geo.smooth.append(True)
            geo.uvs.append([uvs(Vector(pts[i][j]), m) for i, j in ids])


# --- Mure --------------------------------------------------------------------

def damage(x, y, z):
    """Hvor medtaget muren er i et punkt: 0 hel, 1 skallet ned til kernen."""
    v = n3(x, y, z, 0.24, 11.0) + 0.45 * n3(x, y, z, 0.75, 31.0) + 0.16 * n3(x, y, z, 2.2, 5.0)
    return smooth(0.20, 0.42, v)


def stone(geo, wf, s0, s1, t0, t1, z0, z1, mat="Sten", jitter=0.014):
    """Én hugget sten i murens system, lidt skæv og med et afslået hjørne i ny og næ."""
    shift = rng.uniform(-0.022, 0.018)
    out_hi = abs(t1) > abs(t0)
    if out_hi:
        t1 += shift * (1 if t1 > 0 else -1)
    else:
        t0 += shift * (1 if t0 > 0 else -1)
    s0, s1 = s0 + rng.uniform(0.002, 0.012), s1 - rng.uniform(0.002, 0.012)
    pts = []
    for z in (z0, z1):
        for s, t in ((s0, t0), (s1, t0), (s1, t1), (s0, t1)):
            pts.append([s + rng.uniform(-jitter, jitter), t + rng.uniform(-jitter, jitter), z + rng.uniform(-jitter, jitter)])
    if rng.random() < 0.3:
        # Afslag: et af de yderste hjørner er væk.
        k = rng.choice((2, 3, 6, 7) if out_hi else (0, 1, 4, 5))
        pts[k][0] += rng.uniform(0.04, 0.10) * (1 if k in (0, 3, 4, 7) else -1)
        pts[k][1] *= 0.94
        pts[k][2] += rng.uniform(0.02, 0.07) * (1 if k < 4 else -1)
    q = [wf.pt(*p) for p in pts]
    if wf.a.x * wf.nv.y - wf.a.y * wf.nv.x < 0:
        q = [q[i] for i in (0, 3, 2, 1, 4, 7, 6, 5)]
    geo.box_pts(q, mat, True)


def masonry(geo, wf, s0, s1, t0, t1, z0, z1, mat="Sten", missing=0.07):
    """Et bånd eller en pille, lagt af enkelte sten. Hvor muren er skallet af, er stenene oftere væk."""
    vertical = z1 - z0 > s1 - s0
    lo, hi = (z0, z1) if vertical else (s0, s1)
    step = (0.38, 0.62) if vertical else (0.55, 1.15)
    at = lo
    while at < hi - 1e-3:
        end = at + rng.uniform(*step)
        if hi - end < step[0] * 0.6:
            end = hi
        mid = (at + end) / 2
        x, y, z = wf.pt((s0 + s1) / 2 if vertical else mid, 0, mid if vertical else (z0 + z1) / 2)
        if rng.random() > (0.02 + 0.3 * damage(x, y, z) if vertical else missing + 0.55 * damage(x, y, z)):
            if vertical:
                stone(geo, wf, s0, s1, t0, t1, at, end, mat)
            else:
                stone(geo, wf, at, end, t0, t1, z0, z1, mat)
        at = end


def wall_core(geo, faces, wf, sides, top, end_gap, litter, vault):
    """Murens kerne; de sider, der vender ind i et rum, bliver ujævne flader med skader."""
    L, h2 = wf.L, wf.T / 2
    bite = 0.34
    me = int(np.argmin(np.hypot(vault.x - wf.pt(0, 0, 0)[0], vault.y - wf.pt(0, 0, 0)[1]) + vault.pillar * 99))
    tin = [-h2 + bite if sides[-1] else -h2, h2 - bite if sides[1] else h2]
    wf.box(geo, -L / 2 + end_gap, L / 2 - end_gap, tin[0], tin[1], wf.y0, top, "Mur")
    for s0, s1 in ((-L / 2 + end_gap, -L / 2 + 0.16), (L / 2 - 0.16, L / 2 - end_gap)):
        wf.box(geo, s0, s1, -h2, h2, wf.y0, top, "Mur")
    for side in (-1, 1):
        if not sides[side]:
            continue
        cols = max(2, int(math.ceil((L - 2 * end_gap) / 0.5)) + 1)
        rows = max(2, int(math.ceil((top - wf.y0) / 0.5)) + 1)
        pts, harm = [], []
        for r in range(rows):
            z = wf.y0 - 0.12 + (top - wf.y0 + 0.12) * r / (rows - 1)
            row, hrow = [], []
            for c in range(cols):
                s = -L / 2 + end_gap + (L - 2 * end_gap) * c / (cols - 1)
                edge = smooth(0.12, 0.8, L / 2 - abs(s))
                x, y, _ = wf.pt(s, side * h2, z)
                # Ingen skader, hvor en anden mur støder til bagfra; ellers ses dens ende i hullet.
                qx, qy, _ = wf.pt(s, side * (h2 - 0.25), z)
                edge = min(edge, smooth(0.05, 0.6, vault.dist(qx, qy, me)[0]))
                d = damage(x, y, z) * edge
                out = (0.045 * n3(x, y, z, 0.45) + 0.03 * n3(x, y, z, 1.5, 3.0)) * edge
                out -= d * (0.15 + 0.10 * (n3(x, y, z, 1.9, 8.0) + 0.5))
                # Aldrig ind til kernen bagved (bite).
                out = max(out, -0.27)
                row.append(wf.pt(s, side * (h2 + 0.004 + out), z))
                hrow.append(d)
                # Det, der er faldet ud af muren, ligger ved dens fod.
                if d > 0.6 and rng.random() < 0.10:
                    litter.append((wf.pt(s + rng.uniform(-0.5, 0.5), side * (h2 + rng.uniform(0.12, 0.75)), 0)[:2], rng.uniform(0.10, 0.34)))
            pts.append(row)
            harm.append(hrow)

        def uv(p, m):
            tile = TILE[m]
            return (p.x * wf.a.x + p.y * wf.a.y) / tile, p.z / tile

        def mat(r, c):
            return "Brudt" if (harm[r][c] + harm[r + 1][c] + harm[r][c + 1] + harm[r + 1][c + 1]) / 4 > 0.42 else "Mur"

        grid(faces, pts, uv, mat, (wf.nv.x * side, wf.nv.y * side, 0))


# --- Søjler, brokker og gulv -------------------------------------------------

def pillar(geo, faces, c, half, y, H):
    """Søjle: fod og kapitæl af skæve blokke og et ottekantet skaft, der er gnavet af fugt."""
    def block(z0, z1, hw, rot=0.0):
        pts = []
        for z in (z0, z1):
            for lx, ly in ((-hw, -hw), (hw, -hw), (hw, hw), (-hw, hw)):
                lx, ly = lx + rng.uniform(-0.03, 0.02) * (1 if lx > 0 else -1), ly + rng.uniform(-0.03, 0.02) * (1 if ly > 0 else -1)
                pts.append((c.x + lx * math.cos(rot) - ly * math.sin(rot), c.y + lx * math.sin(rot) + ly * math.cos(rot), z))
        k = rng.randrange(4)
        px, py, pz = pts[4 + k]
        pts[4 + k] = (c.x + (px - c.x) * 0.84, c.y + (py - c.y) * 0.84, pz - 0.05)
        geo.box_pts(pts, "Sten", True)

    block(y - 0.05, y + 0.46, half * 1.0)
    block(y + 0.46, y + 0.78, half * 0.84, rng.uniform(-0.04, 0.04))
    block(y + H - 0.82, y + H - 0.48, half * 0.84, rng.uniform(-0.04, 0.04))
    block(y + H - 0.48, y + H + 0.06, half * 1.0)
    z0, z1, seg = y + 0.74, y + H - 0.78, 16
    rows = int((z1 - z0) / 0.24) + 1
    pts = []
    for r in range(rows + 1):
        z = z0 + (z1 - z0) * r / rows
        row = []
        for k in range(seg + 1):
            a = 2 * math.pi * (k % seg) / seg
            # Ottekanten: korden mellem hjørnerne.
            f = math.cos(math.pi / 8) / math.cos((a % (math.pi / 4)) - math.pi / 8)
            rad = half * (0.66 - 0.05 * r / rows) * f
            x, yy = c.x + math.cos(a) * rad, c.y + math.sin(a) * rad
            rad += 0.022 * n3(x, yy, z, 2.2, 7.0) - 0.13 * half * smooth(0.18, 0.5, n3(x, yy, z, 1.1, 21.0))
            row.append((c.x + math.cos(a) * rad, c.y + math.sin(a) * rad, z))
        pts.append(row)
    tile = TILE["Sten"]

    def uv(p, _m):
        return math.atan2(p.y - c.y, p.x - c.x) * half * 0.64 / tile, p.z / tile

    first = len(faces.uvs)
    grid(faces, pts, uv, lambda r, k: "Sten", (pts[0][0][0] - c.x, pts[0][0][1] - c.y, 0))
    # Sømmen: vinklen springer fra pi til -pi.
    span = 2 * math.pi * half * 0.64 / tile
    for i in range(first, len(faces.uvs)):
        us = [u for u, _ in faces.uvs[i]]
        if max(us) - min(us) > span / 2:
            faces.uvs[i] = [(u + span if u < 0 else u, v) for u, v in faces.uvs[i]]


def rock(geo, x, y, z, size, mat="Sten"):
    """En brudt sten: en kugle, der er hugget flad fra nogle sider."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2 if size > 0.22 else 1, radius=1.0)
    planes = []
    for _ in range(7):
        d = Vector((rng.gauss(0, 1), rng.gauss(0, 1), rng.gauss(0, 1))).normalized()
        planes.append((d, rng.uniform(0.42, 0.78)))
    scale = Vector((rng.uniform(0.75, 1.15), rng.uniform(0.6, 1.0), rng.uniform(0.42, 0.75))) * size / 1.3
    turn = rng.uniform(0, 6.283)
    seed = rng.uniform(0, 90)
    for v in bm.verts:
        p = v.co.copy()
        for d, h in planes:
            over = p.dot(d) - h
            if over > 0:
                p -= d * over
        p *= 1 + 0.10 * n3(p.x, p.y, p.z, 2.0, seed)
        p = Vector((p.x * scale.x, p.y * scale.y, p.z * scale.z))
        v.co = (x + p.x * math.cos(turn) - p.y * math.sin(turn), y + p.x * math.sin(turn) + p.y * math.cos(turn), z + p.z)
    bmesh.ops.dissolve_limit(bm, angle_limit=0.09 if size > 0.15 else 0.35, verts=bm.verts, edges=bm.edges)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    geo.add_bmesh(bm, mat)
    bm.free()


def heap(geo, faces, p, height_at):
    """Dyngen under et hul i hvælvet: en bakke af grus med brokker i alle størrelser."""
    cx, cy, size, h = p["x"], -p["z"], p["sx"], p["sy"]
    R = size * 0.95
    n = 14
    seed = rng.uniform(0, 50)
    pts = []
    for r in range(n + 1):
        row = []
        for k in range(n + 1):
            x, y = cx + R * (2 * k / n - 1), cy + R * (2 * r / n - 1)
            d = math.hypot(x - cx, y - cy) / R
            up = h * 0.95 * max(0.0, 1 - d * d) * (1 + 0.5 * n3(x, y, 0, 1.3, seed)) - 0.05
            row.append((x, y, height_at(x, -y) + up))
        pts.append(row)
    grid(faces, pts, lambda q, m: (q.x / TILE[m], q.y / TILE[m]), lambda r, k: "Brudt" if math.hypot(r + 0.5 - n / 2, k + 0.5 - n / 2) < n / 2 else None, (0, 0, 1))
    for _ in range(int(26 * size)):
        a, d = rng.uniform(0, 6.283), abs(rng.gauss(0, 0.5))
        if d > 1.35:
            continue
        x, y = cx + math.cos(a) * d * R, cy + math.sin(a) * d * R
        s = rng.choice((0.12, 0.18, 0.26, 0.38, 0.55)) * rng.uniform(0.8, 1.2) * (1 if d < 0.9 else 0.5)
        rock(geo, x, y, height_at(x, -y) + h * 0.9 * max(0.0, 1 - d * d) + s * 0.12, s)


def floor(faces, plan, layout, height_at):
    """Gulvet på højdefeltet, delt tre gange finere: fliserne har sat sig, og nogle steder er de helt væk."""
    n, size = layout["segments"], layout["size"]
    cell, half = size / n, size / 2
    hs = layout["heights"]
    k = 3

    def is_steep(x, z):
        a = min(max(int((z + half) // cell), 0), n - 1) * (n + 1) + min(max(int((x + half) // cell), 0), n - 1)
        hh = [hs[i] for i in (a, a + 1, a + n + 2, a + n + 1)]
        return max(hh) - min(hh) > 1.5

    for iz in range(n):
        for ix in range(n):
            x0, z0 = -half + ix * cell, -half + iz * cell
            if not plan.near_inside(x0 + cell / 2, -(z0 + cell / 2), cell / 2 + 1.0):
                continue
            steep = is_steep(x0 + cell / 2, z0 + cell / 2)
            pts, bad = [], []
            for r in range(k + 1):
                row, b = [], []
                for c in range(k + 1):
                    x, z = x0 + cell * c / k, z0 + cell * r / k
                    hole = smooth(0.42, 0.56, n3(x, z, 0, 0.3, 17.0) + 0.3 * n3(x, z, 0, 1.1, 4.0))
                    y = height_at(x, z) + 0.016 * n3(x, z, 0, 0.5, 2.0) + 0.012 * n3(x, z, 0, 1.7, 9.0) - 0.055 * hole
                    px, pz = x, z
                    if all(is_steep(x + dx, z + dz) for dx in (-0.1, 0.1) for dz in (-0.1, 0.1)):
                        # Skrænten ned i Kulen: råt fjeld. Kanten mod det flade gulv flyttes ikke.
                        px += 0.20 * n3(x, z, y, 0.9, 14.0)
                        pz += 0.20 * n3(x, z, y, 0.9, 41.0)
                    row.append((px, -pz, y))
                    b.append(hole)
                pts.append(row)
                bad.append(b)

            def uv(p, m):
                t = TILE[m]
                return ((p.x + p.y) / t, p.z / t) if steep else (p.x / t, p.y / t)

            grid(faces, pts, uv, lambda r, c: "Brudt" if steep or bad[r][c] + bad[r + 1][c + 1] > 1.0 else "Gulv", (0, 0, 1))


def gravel(geo, plan, height_at, blocks, inside_block, litter):
    """Småsten overalt, tættest langs murene, og det, der er faldet ud af dem."""
    def free(x, y, pad):
        return plan.is_inside(x, y) and not any(inside_block(p, Vector((x, y)), pad) for p in blocks)

    for (x, y), s in litter:
        if free(x, y, 0.02):
            rock(geo, x, y, height_at(x, -y) + s * 0.1, s)
    placed = tries = 0
    while placed < 900 and tries < 30000:
        tries += 1
        x, y = rng.uniform(-plan.half + 2, plan.half - 2), rng.uniform(-plan.half + 2, plan.half - 2)
        if not plan.is_inside(x, y):
            continue
        near = not all(plan.is_inside(x + dx, y + dy) for dx, dy in ((1.3, 0), (-1.3, 0), (0, 1.3), (0, -1.3)))
        if rng.random() > (1.0 if near else 0.16) or not free(x, y, 0.03):
            continue
        s = rng.choice((0.05, 0.07, 0.09, 0.14))
        rock(geo, x, y, height_at(x, -y) + s * 0.15, s)
        placed += 1


# --- Hvælv -------------------------------------------------------------------

class Vault:
    """
    Hvælvene: højden over et punkt følger afstanden til den nærmeste mur eller søjle. Gange får tøndehvælv, og i
    rummene løber hvælvet ned på søjlerne.
    """

    def __init__(self, layout):
        props = layout["props"]
        self.solid = [p for p in props if p["kind"] == "block" and (p.get("part") in ("wall", "niche", "bones", "lintel") or (p.get("part") == "pillar"))]
        get = lambda k: np.array([p[k] for p in self.solid])
        self.x, self.y, self.r = get("x"), -get("z"), get("rotY")
        self.hx, self.hy = get("sx") / 2, get("sz") / 2
        self.pillar = np.array([p.get("part") == "pillar" for p in self.solid])
        self.regions = [p for p in props if p["kind"] == "block" and p.get("part") == "ceiling"]
        self.falls = [(p["x"], -p["z"], p["sx"] * 0.75) for p in props if p["kind"] == "block" and p.get("part") == "rubble"]

    def dist(self, x, y, skip=None):
        """Afstand til nærmeste mur eller søjle (negativ inde i den), og hvilken."""
        dx, dy = x - self.x, y - self.y
        c, s = np.cos(self.r), np.sin(self.r)
        qx, qy = np.abs(dx * c + dy * s) - self.hx, np.abs(-dx * s + dy * c) - self.hy
        d = np.hypot(np.maximum(qx, 0), np.maximum(qy, 0)) + np.minimum(np.maximum(qx, qy), 0)
        if skip is not None:
            d[skip] = 99
        k = int(np.argmin(d))
        return float(d[k]), k

    def shape(self, region):
        small = min(region["sx"], region["sz"]) - 1.2
        return (2.4, 1.35) if small <= 10 else (5.0, 2.5) if small < 30 else (8.0, 3.2)

    def fall(self, x, y):
        """Hvor meget af hvælvet der er væk: 0 helt, 1 midt i hullet."""
        v = 0.0
        for fx, fy, r in self.falls:
            d = math.hypot(x - fx, y - fy) + 0.55 * n3(x, y, 0, 0.9, 3.0) + 0.2 * n3(x, y, 0, 2.6, 6.0)
            v = max(v, smooth(r, r * 0.72, d))
        return v

    def height(self, region, x, y):
        R, rise = self.shape(region)
        d, _ = self.dist(x, y)
        t = min(max(d, 0) / R, 1)
        return region["y"] + rise * math.sin(t * math.pi / 2), d

    def build(self, faces, ribs, decoration):
        for g in self.regions:
            x0, x1 = g["x"] - g["sx"] / 2 + 0.6, g["x"] + g["sx"] / 2 - 0.6
            y0, y1 = -g["z"] - g["sz"] / 2 + 0.6, -g["z"] + g["sz"] / 2 - 0.6
            nx, ny = int(round((x1 - x0) / 0.65)), int(round((y1 - y0) / 0.65))
            pts, near, gone = [], [], []
            for r in range(ny + 1):
                row, nr, fr = [], [], []
                for c in range(nx + 1):
                    x, y = x0 + (x1 - x0) * c / nx, y0 + (y1 - y0) * r / ny
                    z, d = self.height(g, x, y)
                    k = smooth(0.0, 0.8, d)
                    f = self.fall(x, y)
                    z += k * (0.06 * n3(x, y, 0, 0.5, 5.0) + 0.045 * n3(x, y, 0, 1.6, 15.0)) - (0.05 if d <= 0 else 0)
                    z += f * (1.3 + 0.9 * n3(x, y, 0, 0.8, 25.0))
                    row.append((x, y, z))
                    nr.append(d)
                    fr.append(f)
                pts.append(row)
                near.append(nr)
                gone.append(fr)

            def mat(r, c):
                if max(near[r][c], near[r + 1][c], near[r][c + 1], near[r + 1][c + 1]) < -0.05:
                    return None
                x, y, _ = pts[r][c]
                f = max(gone[r][c], gone[r + 1][c + 1], gone[r + 1][c], gone[r][c + 1])
                return "Brudt" if f > 0.05 or damage(x, y, 40.0) > 0.7 else "Hvaelv"

            along_x = g["sx"] >= g["sz"]

            def uv(p, m):
                t = TILE[m]
                # Skifterne ligger på langs af gangen.
                return (p.x / t, p.y * 1.2 / t) if along_x else (p.y / t, p.x * 1.2 / t)

            grid(faces, pts, uv, mat, (0, 0, -1))
            # Skørt opad langs kanten, så man ikke ser ud, hvor et lavt hvælv støder op til et højere.
            for line, ds, out in (
                (pts[0], near[0], (0, -1, 0)), (pts[-1], near[-1], (0, 1, 0)),
                ([q[0] for q in pts], [q[0] for q in near], (-1, 0, 0)), ([q[-1] for q in pts], [q[-1] for q in near], (1, 0, 0)),
            ):
                up = [(x, y, z + 5.0) for x, y, z in line]
                side_uv = lambda p, m: ((p.x + p.y) / TILE[m], p.z / TILE[m])
                grid(faces, [line, up], side_uv, lambda _r, c: "Brudt" if max(ds[c], ds[c + 1]) > -0.3 else None, out)
            self.arches(g, ribs, (x0, y0, x1, y1))
        for fx, fy, r in self.falls:
            self.roots(decoration, fx, fy, r)

    def region_at(self, x, y):
        for g in self.regions:
            if abs(x - g["x"]) <= g["sx"] / 2 - 0.6 and abs(y + g["z"]) <= g["sz"] / 2 - 0.6:
                return g
        return None

    def march(self, x, y, dx, dy, skip, limit=17.0):
        at = 0.0
        while at < limit:
            d, k = self.dist(x + dx * at, y + dy * at, skip)
            if d < 0.05:
                return at, k
            at += max(d * 0.95, 0.05)
        return None, None

    def rib(self, geo, g, ax, ay, bx, by, width=0.5):
        """En bue af kilesten langs hvælvets underside."""
        L = math.hypot(bx - ax, by - ay)
        if L < 1.5:
            return
        ux, uy = (bx - ax) / L, (by - ay) / L
        n = max(3, int(round(L / 0.48)))
        at = lambda s: self.height(g, ax + ux * s, ay + uy * s)[0]
        for i in range(n):
            s0, s1 = L * i / n + 0.008, L * (i + 1) / n - 0.008
            mx, my = ax + ux * (s0 + s1) / 2, ay + uy * (s0 + s1) / 2
            f = self.fall(mx, my)
            if f > 0.1 or rng.random() < 0.05:
                continue
            w, drop = width / 2 + rng.uniform(-0.025, 0.02), 0.26 + rng.uniform(-0.035, 0.03)
            pts = []
            for low in (True, False):
                for s, t in ((s0, -w), (s1, -w), (s1, w), (s0, w)):
                    z = at(s) - (drop if low else -0.12) + rng.uniform(-0.012, 0.012)
                    j = rng.uniform(-0.012, 0.012)
                    pts.append((ax + ux * (s + j) - uy * (t + j), ay + uy * (s + j) + ux * (t + j), z))
            geo.box_pts(pts, "Sten", True)

    def arches(self, g, geo, box):
        x0, y0, x1, y1 = box
        if min(x1 - x0, y1 - y0) <= 10:
            # Gang: en gjordbue for hver fjerde meter.
            along_x = x1 - x0 >= y1 - y0
            lo, hi = (x0, x1) if along_x else (y0, y1)
            count = max(1, int(round((hi - lo) / 4.0)))
            for i in range(count):
                s = lo + (hi - lo) * (i + 0.5) / count
                x, y = (s, (y0 + y1) / 2) if along_x else ((x0 + x1) / 2, s)
                d = (0, 1) if along_x else (1, 0)
                a, b = self.march(x, y, *d, None, 4.5), self.march(x, y, -d[0], -d[1], None, 4.5)
                if a[0] is None or b[0] is None:
                    continue
                self.rib(geo, g, x - d[0] * b[0], y - d[1] * b[0], x + d[0] * a[0], y + d[1] * a[0])
            return
        for k in np.nonzero(self.pillar)[0]:
            px, py = self.x[k], self.y[k]
            if self.region_at(px, py) is not g:
                continue
            for dx, dy in ((1, 0), (0, 1), (-1, 0), (0, -1)):
                hit, other = self.march(px, py, dx, dy, k)
                if hit is None or (dx + dy < 0 and self.pillar[other]):
                    continue
                r = self.hx[k] * 0.9
                self.rib(geo, g, px + dx * r, py + dy * r, px + dx * hit, py + dy * hit, 0.55)

    def roots(self, geo, fx, fy, r):
        """Rødder, der hænger ned gennem hullet."""
        g = self.region_at(fx, fy)
        if g is None:
            return
        for _ in range(int(7 * r)):
            a, d = rng.uniform(0, 6.283), rng.uniform(0, 0.8) * r
            x, y = fx + math.cos(a) * d, fy + math.sin(a) * d
            z = self.height(g, x, y)[0] + 1.3
            thick, length = rng.uniform(0.012, 0.04), rng.uniform(1.4, 3.1)
            seed = rng.uniform(0, 99)
            prev = Vector((x, y, z))
            steps = 7
            for i in range(1, steps + 1):
                k = i / steps
                q = Vector((x + 0.5 * k * n3(k * 2, seed, 0, 1.0), y + 0.5 * k * n3(seed, k * 2, 0, 1.0), z - length * k))
                geo.cylinder(prev, q, thick * (1 - k * 0.8 + 0.1), thick * (1 - k * 0.8), 5, "Trae", caps=False)
                prev = q


# --- Bagning af skygge og snavs ----------------------------------------------

def weld(ob):
    """Nabofelter deler hjørner, så lyset løber glat hen over dem; skarpe knæk bevares."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
    bm.to_mesh(ob.data)
    bm.free()
    ob.data.set_sharp_from_angle(angle=math.radians(52))


def split_long(ob, limit=1.1):
    """Store flader deles, så den bagte skygge har punkter at ligge i."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for _ in range(7):
        long = [e for e in bm.edges if e.calc_length() > limit]
        if not long:
            break
        bmesh.ops.subdivide_edges(bm, edges=long, cuts=1, use_grid_fill=True)
    bm.to_mesh(ob.data)
    bm.free()


def bake_vertex_light(objects, layout, samples=24):
    """Skygge i kroge (Cycles) og snavs, fugt, mos og sod, samlet i hjørnefarven "Snavs"."""
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new("Verden")
    sc.world.light_settings.distance = 1.8
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        att = ob.data.color_attributes.new("Snavs", "FLOAT_COLOR", "POINT")
        ob.data.color_attributes.active_color = att
        ob.data.color_attributes.render_color_index = ob.data.color_attributes.active_color_index
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    torches = np.array([(t["x"] + math.sin(t["rotY"]) * 0.3, -(t["z"] + math.cos(t["rotY"]) * 0.3), t["y"] + 3.1) for t in layout["props"] if t["kind"] == "torch" and t.get("mount") == "wall"])
    for ob in objects:
        me = ob.data
        n = len(me.vertices)
        co, ao = np.empty(n * 3, np.float32), np.empty(n * 4, np.float32)
        me.vertices.foreach_get("co", co)
        att = me.color_attributes["Snavs"]
        att.data.foreach_get("color", ao)
        co, ao = co.reshape(-1, 3), np.clip(ao.reshape(-1, 4)[:, 0], 0, 1)
        v = [(n3(x, y, z, 0.13, 71.0), n3(x, y, z, 0.55, 51.0), n3(x, y, z, 1.9, 61.0)) for x, y, z in co]
        big, mid, small = np.array(v, np.float32).T
        light = (0.22 + 0.78 * ao**1.15) * (1 + 0.28 * mid + 0.16 * small)
        step = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
        # Store skjolder af fugt; der er stenen mørkere og lidt grøn.
        wet = step(0.02, 0.45, big + 0.5 * mid)
        col = np.stack([light] * 3, -1)
        col *= 1 - wet[:, None] * np.array([0.46, 0.36, 0.44])
        # Varme og kolde egne, så to rum aldrig har helt samme sten.
        col *= 1 + np.stack([big, big * 0.25, -big], -1) * 0.16
        # Sod over faklerne.
        d = np.full(n, 9.0, np.float32)
        for t in torches:
            q = co - t
            d = np.minimum(d, np.sqrt(q[:, 0] ** 2 + q[:, 1] ** 2 + (q[:, 2] * np.where(q[:, 2] > 0, 0.45, 1.3)) ** 2))
        col *= (1 - 0.72 * (1 - step(0.15, 1.3, d + 0.25 * small)))[:, None]
        out = np.ones((n, 4), np.float32)
        out[:, :3] = np.clip(col, 0.02, 1)
        me.color_attributes.remove(att)
        fine = me.color_attributes.new("Snavs", "BYTE_COLOR", "POINT")
        fine.data.foreach_set("color", out.ravel())
        me.color_attributes.active_color = fine
        me.color_attributes.render_color_index = me.color_attributes.active_color_index


TILE = {}

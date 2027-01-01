"""Overflader med slid til genstandene i build_items.py, og bagning til teksturer.

Hver materialenøgle (steel, wood, leather ...) er et procedurelt materiale i Cycles:
støj giver pletter, årer og hamrede buler; Bevel-knuden finder de fremspringende
kanter, hvor metallet er poleret, malingen skallet af og læderet gnedet lyst; og
AO-knuden finder krogene, hvor snavs, rust og ir samler sig. Alt bages til ét
materiale pr. genstand: farve, normalmap og ORM (skygge, ruhed, metal) og kun for
genstande med glød også et lyskort. Så er hver genstand ét draw call i spillet.

Målene er i meter, og højderne (normalmappet) er i rigtige millimeter.
"""

import math
import sys
import zlib

import bmesh
import bpy
import numpy as np

GLOW_MAX = 5.0


_cache = {}


class Surface:
    """Små genveje til et Principled-materiales knuder. Alle værdier er tal eller sokler."""

    def __init__(self, name, seed):
        self.mat = bpy.data.materials.new("MI_" + name)
        self.mat.use_nodes = True
        self.nt = self.mat.node_tree
        self.bsdf = next(n for n in self.nt.nodes if n.type == "BSDF_PRINCIPLED")
        self.seed = seed
        self.raw = self.nt.nodes.new("ShaderNodeTexCoord").outputs["Object"]
        self._edge, self._ao = {}, {}

    def node(self, kind, **props):
        n = self.nt.nodes.new(kind)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.nt.links.new(v, sock)
        elif isinstance(v, tuple):
            sock.default_value = (*v, 1.0) if len(sock.default_value) == 4 and len(v) == 3 else v
        else:
            sock.default_value = v

    # --- regning
    def m(self, op, a, b=0.0, clamp=False):
        n = self.node("ShaderNodeMath", operation=op, use_clamp=clamp)
        self.put(n.inputs[0], a)
        self.put(n.inputs[1], b)
        return n.outputs[0]

    def add(self, *xs):
        r = xs[0]
        for x in xs[1:]:
            r = self.m("ADD", r, x)
        return r

    def mul(self, *xs):
        r = xs[0]
        for x in xs[1:]:
            r = self.m("MULTIPLY", r, x)
        return r

    def inv(self, a):
        return self.m("SUBTRACT", 1.0, a)

    def top(self, a, b):
        return self.m("MAXIMUM", a, b)

    def step(self, x, lo, hi):
        """Blødt trin: 0 ved lo, 1 ved hi (lo > hi vender det om)."""
        if lo > hi:
            return self.inv(self.step(x, hi, lo))
        n = self.node("ShaderNodeMapRange", interpolation_type="SMOOTHSTEP")
        self.put(n.inputs["Value"], x)
        n.inputs["From Min"].default_value = lo
        n.inputs["From Max"].default_value = hi
        return n.outputs["Result"]

    def mix(self, f, a, b):
        """Blander to tal."""
        n = self.node("ShaderNodeMix", data_type="FLOAT")
        for s, v in ((0, f), (2, a), (3, b)):
            self.put(n.inputs[s], v)
        return n.outputs[0]

    def col(self, f, a, b, blend="MIX"):
        n = self.node("ShaderNodeMix", data_type="RGBA", blend_type=blend)
        for s, v in ((0, f), (6, a), (7, b)):
            self.put(n.inputs[s], v)
        return n.outputs[2]

    # --- mønstre
    def at(self, scale, turn=(0.0, 0.0, 0.0)):
        """Objektets koordinater ganget med scale (pr. meter), forskudt efter genstanden."""
        n = self.node("ShaderNodeMapping")
        self.nt.links.new(self.raw, n.inputs["Vector"])
        n.inputs["Scale"].default_value = scale if isinstance(scale, tuple) else (scale,) * 3
        n.inputs["Rotation"].default_value = turn
        n.inputs["Location"].default_value = (self.seed * 7.1, self.seed * 3.7, self.seed * 5.3)
        return n.outputs["Vector"]

    def noise(self, scale, detail=4.0, rough=0.55, distort=0.0, turn=(0.0, 0.0, 0.0)):
        n = self.node("ShaderNodeTexNoise")
        self.nt.links.new(self.at(scale, turn), n.inputs["Vector"])
        n.inputs["Scale"].default_value = 1.0
        n.inputs["Detail"].default_value = detail
        n.inputs["Roughness"].default_value = rough
        n.inputs["Distortion"].default_value = distort
        return n.outputs[0]

    def cells(self, scale, feature="F1"):
        n = self.node("ShaderNodeTexVoronoi", feature=feature)
        self.nt.links.new(self.at(scale), n.inputs["Vector"])
        n.inputs["Scale"].default_value = 1.0
        return n.outputs["Distance"]

    def lines(self, scale, width, turn=(0.0, 0.0, 0.0), where=(0.5, 0.6)):
        """Tynde ridser: niveaukurver i langstrakt støj, kun i nogle områder."""
        d = self.m("ABSOLUTE", self.m("SUBTRACT", self.noise(scale, 2.0, 0.5, 0.0, turn), 0.5))
        return self.mul(self.step(d, width, 0.0), self.step(self.noise(14, 2.0, turn=turn), *where))

    def xyz(self):
        n = self.node("ShaderNodeSeparateXYZ")
        self.nt.links.new(self.raw, n.inputs[0])
        return n.outputs["X"], n.outputs["Y"], n.outputs["Z"]

    # --- masker fra formen
    def ao(self, dist):
        if dist not in self._ao:
            n = self.node("ShaderNodeAmbientOcclusion", samples=4, only_local=True)
            n.inputs["Distance"].default_value = dist
            self._ao[dist] = n.outputs["AO"]
        return self._ao[dist]

    def cavity(self, dist=0.02, lo=0.9, hi=0.45):
        """1 i krogene, 0 på fri flade."""
        return self.step(self.ao(dist), lo, hi)

    def edge(self, radius=0.003, lo=0.015, hi=0.14):
        """1 på fremspringende kanter, brudt op af støj, så sliddet er ujævnt."""
        key = (radius, lo, hi)
        if key not in self._edge:
            b = self.node("ShaderNodeBevel", samples=4)
            b.inputs["Radius"].default_value = radius
            d = self.node("ShaderNodeVectorMath", operation="DOT_PRODUCT")
            self.nt.links.new(b.outputs[0], d.inputs[0])
            self.nt.links.new(self.node("ShaderNodeNewGeometry").outputs["Normal"], d.inputs[1])
            sharp = self.step(self.inv(d.outputs["Value"]), lo, hi)
            free = self.step(self.ao(0.008), 0.35, 0.6)
            self._edge[key] = self.mul(sharp, free, self.step(self.noise(55, 4.0), 0.28, 0.55))
        return self._edge[key]

    def gray(self, v):
        n = self.node("ShaderNodeCombineColor")
        for i in range(3):
            self.put(n.inputs[i], v)
        return n.outputs[0]

    # --- resultat
    def out(self, color, rough, metal=0.0, height=None, glow=None):
        """height er i meter (positiv ud)."""
        self.put(self.bsdf.inputs["Base Color"], color)
        self.put(self.bsdf.inputs["Roughness"], rough)
        self.put(self.bsdf.inputs["Metallic"], metal)
        if height is not None:
            b = self.node("ShaderNodeBump")
            b.inputs["Strength"].default_value = 1.0
            b.inputs["Distance"].default_value = 1.0
            self.nt.links.new(height, b.inputs["Height"])
            self.nt.links.new(b.outputs[0], self.bsdf.inputs["Normal"])
        if glow:
            self.put(self.bsdf.inputs["Emission Color"], glow[0])
            self.bsdf.inputs["Emission Strength"].default_value = glow[1]
        return self.mat


# ---------------------------------------------------------------- metal

def metal(s, hi, lo, grime, rust=0.3, dents=0.0005, polish=(0.62, 0.61, 0.59), rough=(0.36, 0.62), edge_r=0.003):
    """Smedet metal: matte pletter i flere størrelser, hamrede buler, ridser, snavs i krogene,
    rustpletter og blankslidte kanter."""
    big, fine = s.noise(8, 5.0, 0.6, 0.6), s.noise(48, 6.0, 0.65)
    dull = s.step(s.add(s.mul(big, 0.6), s.mul(fine, 0.4)), 0.36, 0.64)
    dirt = s.mul(s.cavity(0.026, 0.97, 0.6), s.step(fine, 0.2, 0.5))
    spots = s.mul(s.step(s.add(s.noise(26, 8.0, 0.72), s.mul(dirt, 0.12), s.mul(dull, 0.05)), 0.68 - rust * 0.16, 0.76 - rust * 0.16), 0.9)
    s1 = s.lines((110, 110, 7), 0.030, (0.35, 0.25, 0.0))
    s2 = s.lines((110, 110, 6), 0.024, (-0.7, 0.9, 0.3), (0.52, 0.62))
    scratch = s.top(s1, s2)
    edge = s.edge(edge_r)
    c = s.col(dull, hi, lo)
    c = s.col(s.mul(scratch, 0.55), c, polish)
    c = s.col(s.mul(dirt, 0.85), c, grime)
    rusty = s.col(s.step(fine, 0.35, 0.65), (0.085, 0.036, 0.018), (0.24, 0.105, 0.04))
    c = s.col(spots, c, rusty)
    c = s.col(s.mul(edge, 0.85), c, polish)
    r = s.mix(dull, *rough)
    r = s.mix(dirt, r, 0.85)
    r = s.mix(spots, r, 0.9)
    r = s.mix(edge, r, rough[0] * 0.85)
    keep = s.inv(s.mul(edge, 0.9))
    mt = s.inv(s.mul(s.top(spots, s.mul(dirt, 0.7)), keep, 0.85))
    pits = s.step(s.noise(170, 3.0), 0.60, 0.72)
    h = s.add(s.mul(s.cells(38, "SMOOTH_F1"), dents * 2), s.mul(big, dents), s.mul(pits, -0.00013),
              s.mul(scratch, -0.00010), s.mul(spots, s.add(0.0001, s.mul(fine, 0.0004))))
    return s.out(c, r, mt, h)


def steel(s):
    return metal(s, (0.39, 0.39, 0.395), (0.155, 0.15, 0.145), (0.030, 0.022, 0.015), rust=0.42, dents=0.0009)


def edge_steel(s):
    """Den slebne æg: lysere end bladet, med slibespor på tværs og hak."""
    fine = s.noise(60, 5.0, 0.6)
    grind = s.noise((30, 30, 700), 3.0, 0.6)
    dull = s.step(s.noise(16, 5.0, 0.6), 0.42, 0.68)
    scratch = s.lines((110, 110, 9), 0.028, (0.4, 0.7, 0.0), (0.48, 0.6))
    spots = s.step(s.noise(34, 8.0, 0.72), 0.68, 0.74)
    c = s.col(s.mul(dull, 0.9), (0.56, 0.555, 0.545), (0.21, 0.205, 0.195))
    c = s.col(s.mul(s.step(grind, 0.35, 0.8), 0.12), c, (0.72, 0.71, 0.69))
    c = s.col(spots, c, (0.13, 0.065, 0.035))
    r = s.mix(spots, s.add(0.25, s.mul(dull, 0.22), s.mul(grind, 0.07)), 0.85)
    h = s.add(s.mul(grind, 0.000025), s.mul(scratch, -0.0001), s.mul(fine, 0.0002))
    return s.out(c, r, s.inv(s.mul(spots, 0.8)), h)


def iron(s):
    return metal(s, (0.15, 0.145, 0.14), (0.062, 0.058, 0.055), (0.035, 0.022, 0.014), rust=0.45, dents=0.0008,
                 polish=(0.38, 0.37, 0.355), rough=(0.48, 0.74))


def rust_metal(s, share=0.62):
    """Rustent jern: skaller af rust i flere farver over mørkt, gruet metal."""
    big, fine = s.noise(11, 7.0, 0.66, 0.8), s.noise(70, 6.0, 0.7)
    cov = s.step(s.add(big, s.mul(s.cavity(0.025), 0.15), s.mul(s.edge(0.004), -0.22)), 0.62 - share * 0.35, 0.72 - share * 0.35)
    tone = s.step(s.add(s.mul(s.noise(24, 5.0), 0.6), s.mul(fine, 0.4)), 0.32, 0.66)
    c = s.col(tone, (0.07, 0.028, 0.014), (0.185, 0.074, 0.030))
    c = s.col(s.step(s.noise(40, 6.0, 0.7), 0.60, 0.70), c, (0.27, 0.125, 0.046))
    bare = s.col(s.step(fine, 0.3, 0.65), (0.11, 0.10, 0.095), (0.24, 0.23, 0.22))
    c = s.col(cov, bare, c)
    edge = s.edge(0.0025)
    c = s.col(s.mul(edge, 0.6), c, (0.40, 0.36, 0.32))
    h = s.add(s.mul(cov, s.add(0.0004, s.mul(fine, 0.0011))), s.mul(big, 0.0012), s.mul(s.step(s.noise(120, 3.0), 0.58, 0.72), -0.0005))
    return s.out(c, s.mix(cov, 0.55, 0.92), s.mix(cov, 0.9, 0.12), h)


def brass(s, hi=(0.52, 0.34, 0.115), lo=(0.24, 0.145, 0.05), green=(0.08, 0.19, 0.14), polish=(0.74, 0.53, 0.22)):
    big, fine = s.noise(18, 5.0, 0.6), s.noise(85, 5.0, 0.65)
    dull = s.step(s.add(s.mul(big, 0.6), s.mul(fine, 0.4)), 0.38, 0.62)
    dirt = s.cavity(0.014, 0.92, 0.5)
    verd = s.mul(dirt, s.step(s.noise(45, 4.0), 0.48, 0.62))
    edge = s.edge(0.003)
    c = s.col(dull, hi, lo)
    c = s.col(s.mul(dirt, 0.75), c, (0.055, 0.036, 0.018))
    c = s.col(s.mul(verd, 0.6), c, green)
    c = s.col(s.mul(edge, 0.8), c, polish)
    r = s.mix(edge, s.mix(dirt, s.mix(dull, 0.34, 0.56), 0.8), 0.27)
    h = s.add(s.mul(s.cells(70, "SMOOTH_F1"), 0.0006), s.mul(fine, 0.0002), s.mul(s.lines((110, 110, 10), 0.028, (0.4, 0.2, 0)), -0.0001))
    return s.out(c, r, s.inv(s.mul(dirt, 0.6)), h)


# ---------------------------------------------------------------- træ, læder, knogle, stof

def seams(s, width):
    """Fuger mellem brædder på langs af Z, talt ud fra skjoldets midte: (højde, mørke)."""
    x, _, z = s.xyz()
    off = s.add(s.m("DIVIDE", s.add(x, s.mul(s.noise((3, 3, 14), 2.0), 0.004)), width), 20.0)
    d = s.mul(s.m("ABSOLUTE", s.m("SUBTRACT", s.m("FRACT", s.add(off, 0.5)), 0.5)), width)  # meter til fugen
    gap = s.step(d, 0.0022, 0.0008)
    return s.add(s.mul(gap, -0.0022), s.mul(s.step(d, 0.0, 0.009), 0.0012)), gap


def wood(s, lo, hi, axis="Z", gloss=0.0, boards=0.0):
    """Træ med årer på langs, revner og kanter, der er slidt lyse; mørkt af hænder og snavs i krogene."""
    def along(a, b):
        return (b, a, a) if axis == "X" else (a, a, b)

    warp = s.noise(along(9, 2.2), 3.0, 0.5, 1.2)
    grain = s.noise(along(150, 5), 5.0, 0.62, 0.35)
    pores = s.step(s.noise(along(420, 16), 2.0), 0.58, 0.7)
    cracks = s.lines(along(75, 2.4), 0.009, where=(0.46, 0.56))
    t = s.step(s.add(s.mul(warp, 0.45), s.mul(grain, 0.55)), 0.34, 0.66)
    dirt, edge = s.cavity(0.025), s.edge(0.0035)
    c = s.col(t, lo, hi)
    c = s.col(s.mul(pores, 0.45), c, tuple(v * 0.45 for v in lo))
    c = s.col(s.mul(edge, 0.55), c, tuple(min(1.0, v * 1.9 + 0.02) for v in hi))
    c = s.col(s.mul(s.step(s.noise(7, 4.0), 0.5, 0.68), 0.45), c, tuple(v * 0.5 for v in lo))
    c = s.col(s.top(s.mul(dirt, 0.75), cracks), c, (0.012, 0.008, 0.005))
    r = s.mix(s.mul(edge, 0.6), s.mix(t, 0.80 - gloss, 0.64 - gloss), 0.5)
    h = s.add(s.mul(grain, 0.0007), s.mul(pores, -0.0002), s.mul(cracks, -0.0009), s.mul(warp, 0.0008))
    if boards:
        lift, gap = seams(s, boards)
        c, h = s.col(gap, c, (0.008, 0.005, 0.003)), s.add(h, lift)
    return s.out(c, r, 0.0, h)


def leather_look(s, lo, hi, extra=None):
    """Læder: narv og folder, gnedet lyst på kanterne og fedtet mørkt i krogene. extra = (højde, mørke)."""
    crease = s.step(s.cells(130, "DISTANCE_TO_EDGE"), 0.0, 0.16)
    big, fine = s.noise(16, 5.0, 0.6), s.noise(110, 4.0, 0.6)
    t = s.step(s.add(s.mul(big, 0.7), s.mul(fine, 0.3)), 0.34, 0.66)
    edge, dirt = s.edge(0.0035), s.cavity(0.016)
    c = s.col(t, lo, hi)
    c = s.col(s.mul(s.inv(crease), 0.35), c, tuple(v * 0.5 for v in lo))
    c = s.col(s.mul(edge, 0.6), c, tuple(min(1.0, v * 1.8 + 0.03) for v in hi))
    dark = s.mul(dirt, 0.75)
    h = s.add(s.mul(crease, 0.00028), s.mul(fine, 0.0003), s.mul(big, 0.0010))
    if extra:
        h, dark = s.add(h, extra[0]), s.top(dark, extra[1])
    c = s.col(dark, c, (0.014, 0.009, 0.006))
    return s.out(c, s.mix(edge, s.mix(t, 0.82, 0.62), 0.48), 0.0, h)


def leather(s):
    return leather_look(s, (0.060, 0.030, 0.016), (0.155, 0.080, 0.040))


def stone(s):
    """Hugget sten: grove korn, skår på kanterne og mos i krogene."""
    big, fine = s.noise(13, 6.0, 0.65, 0.5), s.noise(95, 6.0, 0.7)
    t = s.step(s.add(s.mul(big, 0.6), s.mul(fine, 0.4)), 0.34, 0.66)
    cracks = s.lines((30, 30, 26), 0.008, where=(0.46, 0.58))
    moss = s.mul(s.top(s.cavity(0.03), s.step(s.noise(19, 5.0), 0.60, 0.70)), s.step(fine, 0.35, 0.6))
    c = s.col(t, (0.085, 0.088, 0.086), (0.245, 0.245, 0.232))
    c = s.col(s.mul(s.edge(0.004), 0.55), c, (0.38, 0.375, 0.355))
    c = s.col(s.mul(moss, 0.7), c, (0.060, 0.078, 0.028))
    c = s.col(cracks, c, (0.015, 0.015, 0.014))
    h = s.add(s.mul(big, 0.0022), s.mul(fine, 0.0011), s.mul(cracks, -0.0014), s.mul(s.step(s.noise(70, 3.0), 0.60, 0.72), -0.0008))
    return s.out(c, 0.9, 0.0, h)


def wrap(s, lo=(0.052, 0.026, 0.014), hi=(0.150, 0.076, 0.038)):
    """Læderrem viklet om et greb langs Z: en skrue med mørke mellemrum, hvor remmens kanter løfter sig."""
    x, y, z = s.xyz()
    turn = s.m("DIVIDE", s.m("ARCTAN2", y, x), 2 * math.pi)
    wob = s.mul(s.noise(20, 2.0), 0.12)
    f = s.m("FRACT", s.add(s.m("DIVIDE", z, 0.021), turn, wob, 50.0))
    d = s.m("ABSOLUTE", s.m("SUBTRACT", f, 0.5))  # 0 midt på remmen, 0,5 i mellemrummet
    gap = s.step(d, 0.42, 0.49)
    lift = s.add(s.mul(s.step(d, 0.10, 0.40), 0.0008), s.mul(gap, -0.0030))
    return leather_look(s, lo, hi, (lift, s.mul(gap, 0.9)))


def bone(s):
    big, fine = s.noise(14, 5.0, 0.6), s.noise(90, 5.0, 0.65)
    stain = s.step(s.add(s.mul(big, 0.65), s.mul(fine, 0.35)), 0.42, 0.66)
    cracks = s.top(s.lines((90, 90, 7), 0.010, where=(0.42, 0.55)), s.lines((30, 30, 30), 0.006, where=(0.5, 0.6)))
    pores = s.step(s.noise(260, 2.0), 0.62, 0.72)
    c = s.col(stain, (0.60, 0.51, 0.36), (0.34, 0.245, 0.135))
    c = s.col(s.mul(s.edge(0.004), 0.6), c, (0.74, 0.67, 0.52))
    c = s.col(s.mul(s.cavity(0.03), 0.8), c, (0.075, 0.045, 0.022))
    c = s.col(s.top(s.mul(cracks, 0.8), s.mul(pores, 0.4)), c, (0.06, 0.038, 0.02))
    h = s.add(s.mul(big, 0.0016), s.mul(fine, 0.0004), s.mul(cracks, -0.0008), s.mul(pores, -0.0003))
    return s.out(c, s.mix(stain, 0.55, 0.78), 0.0, h)


def fur(s, lo=(0.026, 0.016, 0.010), hi=(0.205, 0.135, 0.080), spot=(0.055, 0.034, 0.021)):
    hair = s.noise((210, 210, 24), 5.0, 0.6, 1.4)
    clump = s.noise((38, 38, 14), 4.0, 0.6, 1.0)
    t = s.step(s.add(s.mul(hair, 0.55), s.mul(clump, 0.45)), 0.32, 0.68)
    c = s.col(t, lo, hi)
    c = s.col(s.mul(s.step(s.noise(9, 3.0), 0.5, 0.65), 0.5), c, spot)
    return s.out(c, 0.95, 0.0, s.add(s.mul(hair, 0.0022), s.mul(clump, 0.0045)))


def fabric(s, lo, hi):
    """Groft vævet stof: tråde, folder, falmede kanter og pletter."""
    weave = s.add(s.mul(s.noise((420, 420, 40), 2.0), 0.5), s.mul(s.noise((40, 40, 420), 2.0), 0.5))
    fold, stain = s.noise((13, 13, 4), 3.0, 0.5, 0.6), s.step(s.noise(11, 6.0, 0.65), 0.52, 0.66)
    t = s.step(s.add(s.mul(fold, 0.6), s.mul(weave, 0.4)), 0.36, 0.64)
    c = s.col(t, lo, hi)
    c = s.col(s.mul(stain, 0.5), c, tuple(v * 0.45 + 0.004 for v in lo))
    c = s.col(s.mul(s.edge(0.004), 0.5), c, tuple(min(1.0, v * 1.5 + 0.06) for v in hi))
    c = s.col(s.mul(s.cavity(0.03), 0.6), c, tuple(v * 0.25 for v in lo))
    return s.out(c, 0.93, 0.0, s.add(s.mul(weave, 0.0009), s.mul(fold, 0.0035)))


def painted(s, lo, hi, boards=0.0):
    """Maling på træ: skallet af på kanterne og i flager på langs af årerne, med det rå træ nedenunder."""
    grain = s.noise((150, 150, 5), 5.0, 0.62, 0.35)
    flakes = s.add(s.mul(s.noise((34, 34, 12), 7.0, 0.68, 0.5), 0.75), s.mul(grain, 0.25))
    bare = s.step(s.add(flakes, s.mul(s.edge(0.006, 0.008, 0.10), 0.22)), 0.585, 0.615)
    scratch = s.lines((90, 90, 6), 0.024, (0.0, 0.7, 0.0), (0.47, 0.6))
    bare = s.top(bare, s.mul(scratch, 0.8))
    fade = s.step(s.noise(9, 5.0, 0.6), 0.34, 0.66)
    c = s.col(fade, lo, hi)
    c = s.col(s.mul(s.cavity(0.03), 0.65), c, tuple(v * 0.2 for v in lo))
    c = s.col(bare, c, s.col(s.step(grain, 0.35, 0.65), (0.070, 0.040, 0.021), (0.20, 0.125, 0.068)))
    h = s.add(s.mul(s.inv(bare), 0.0007), s.mul(grain, 0.0006), s.mul(s.noise(60, 3.0), 0.0003))
    if boards:
        lift, gap = seams(s, boards)
        c, h = s.col(gap, c, (0.008, 0.005, 0.003)), s.add(h, lift)
    return s.out(c, s.mix(bare, s.mix(fade, 0.50, 0.66), 0.82), 0.0, h)


def paper(s):
    """Sider set fra kanten: tynde lag, gulnede og mørke yderst."""
    x, y, z = s.xyz()
    leaves = s.noise((60, 900, 60), 2.0)
    age = s.step(s.noise(22, 6.0, 0.65), 0.42, 0.66)
    c = s.col(age, (0.60, 0.50, 0.33), (0.36, 0.26, 0.14))
    c = s.col(s.mul(s.step(leaves, 0.42, 0.6), 0.3), c, (0.20, 0.135, 0.07))
    c = s.col(s.mul(s.cavity(0.02), 0.7), c, (0.08, 0.05, 0.025))
    return s.out(c, 0.93, 0.0, s.add(s.mul(leaves, 0.0008), s.mul(s.noise(40, 4.0), 0.0008)))


def crystal(s, color, light, strength):
    """Krystal: årer og sprækker indeni, lysest i midten af hver sprække."""
    vein = s.step(s.cells(70, "DISTANCE_TO_EDGE"), 0.10, 0.0)
    cloud = s.step(s.noise(45, 4.0, 0.6, 1.0), 0.3, 0.7)
    k = s.add(0.45, s.mul(cloud, 0.45), s.mul(vein, 0.5))
    g = s.col(1.0, light, s.gray(k), "MULTIPLY")
    c = s.col(cloud, tuple(v * 0.5 for v in color), color)
    return s.out(c, 0.16, 0.0, s.mul(cloud, 0.0006), (g, strength))


def ember(s):
    crack = s.step(s.cells(75, "DISTANCE_TO_EDGE"), 0.22, 0.02)
    k = s.add(0.25, s.mul(crack, 0.9))
    return s.out((0.25, 0.08, 0.03), 0.85, 0.0, s.mul(crack, -0.0015), (s.col(1.0, (1.0, 0.3, 0.05), s.gray(k), "MULTIPLY"), 5.0))


def pitch(s, base=(0.022, 0.016, 0.011), rough=(0.38, 0.8)):
    lump, fine = s.noise(60, 5.0, 0.6), s.noise(240, 3.0)
    c = s.col(s.step(lump, 0.35, 0.65), tuple(v * 0.5 for v in base), tuple(v * 1.9 for v in base))
    return s.out(c, s.mix(s.step(lump, 0.4, 0.62), *rough), 0.0, s.add(s.mul(lump, 0.0025), s.mul(fine, 0.0005)))


SURFACES = {
    # Sættene til niveau 16-30 (item_arsenal.py).
    "orcsteel": lambda s: metal(s, (0.235, 0.215, 0.195), (0.088, 0.076, 0.066), (0.040, 0.022, 0.012), rust=0.72, dents=0.0016, polish=(0.50, 0.47, 0.43), rough=(0.44, 0.74)),
    "palesteel": lambda s: metal(s, (0.56, 0.60, 0.64), (0.30, 0.335, 0.37), (0.055, 0.070, 0.085), rust=0.0, dents=0.0005, polish=(0.82, 0.86, 0.90), rough=(0.24, 0.46)),
    "giantsteel": lambda s: metal(s, (0.215, 0.235, 0.245), (0.095, 0.108, 0.115), (0.026, 0.030, 0.024), rust=0.30, dents=0.0022, polish=(0.52, 0.55, 0.56), rough=(0.38, 0.66), edge_r=0.004),
    "blacksteel": lambda s: metal(s, (0.070, 0.066, 0.070), (0.026, 0.024, 0.027), (0.050, 0.008, 0.007), rust=0.06, dents=0.0006, polish=(0.40, 0.37, 0.36), rough=(0.28, 0.52)),
    "silver": lambda s: metal(s, (0.66, 0.67, 0.68), (0.32, 0.33, 0.35), (0.045, 0.048, 0.055), rust=0.0, dents=0.0004, polish=(0.90, 0.90, 0.89), rough=(0.22, 0.44)),
    "bronze": lambda s: brass(s, (0.34, 0.185, 0.075), (0.150, 0.082, 0.038), (0.070, 0.165, 0.125), (0.60, 0.36, 0.16)),
    "gilt": lambda s: brass(s, (0.66, 0.43, 0.135), (0.33, 0.195, 0.055), (0.110, 0.045, 0.020), (0.88, 0.64, 0.26)),
    "stone": stone,
    "paleash": lambda s: wood(s, (0.215, 0.180, 0.135), (0.430, 0.375, 0.295), gloss=0.10),
    "blackwood": lambda s: wood(s, (0.016, 0.012, 0.010), (0.060, 0.042, 0.032), gloss=0.14),
    "darkwoodx": lambda s: wood(s, (0.036, 0.020, 0.011), (0.115, 0.066, 0.036), "X", gloss=0.08),
    "paleashx": lambda s: wood(s, (0.215, 0.180, 0.135), (0.430, 0.375, 0.295), "X", gloss=0.10),
    "blackwoodx": lambda s: wood(s, (0.016, 0.012, 0.010), (0.060, 0.042, 0.032), "X", gloss=0.14),
    "frostboards": lambda s: painted(s, (0.100, 0.165, 0.225), (0.215, 0.315, 0.395), 0.095),
    "bloodpaint": lambda s: painted(s, (0.070, 0.006, 0.008), (0.165, 0.014, 0.016)),
    "bluewrap": lambda s: wrap(s, (0.030, 0.042, 0.062), (0.095, 0.125, 0.165)),
    "blackwrap": lambda s: wrap(s, (0.016, 0.011, 0.011), (0.062, 0.040, 0.038)),
    "paleleather": lambda s: leather_look(s, (0.170, 0.150, 0.125), (0.340, 0.305, 0.255)),
    "blackleather": lambda s: leather_look(s, (0.016, 0.012, 0.012), (0.066, 0.048, 0.045)),
    "whitefur": lambda s: fur(s, (0.300, 0.290, 0.270), (0.720, 0.710, 0.690), (0.380, 0.360, 0.330)),
    "frostcloth": lambda s: fabric(s, (0.075, 0.125, 0.185), (0.200, 0.290, 0.380)),
    "mosscloth": lambda s: fabric(s, (0.040, 0.052, 0.028), (0.115, 0.138, 0.078)),
    "bloodcloth": lambda s: fabric(s, (0.050, 0.006, 0.009), (0.150, 0.016, 0.021)),
    "ice": lambda s: crystal(s, (0.32, 0.62, 0.88), (0.20, 0.60, 1.0), 0.55),
    "rune": lambda s: crystal(s, (0.12, 0.55, 0.42), (0.06, 0.80, 0.50), 1.5),
    "ruby": lambda s: crystal(s, (0.42, 0.012, 0.022), (1.0, 0.02, 0.03), 0.6),
    "steel": steel,
    "edge": edge_steel,
    "iron": iron,
    "rust": lambda s: rust_metal(s, 0.75),
    "rusty": lambda s: rust_metal(s, 0.45),
    "brass": brass,
    "wood": lambda s: wood(s, (0.062, 0.032, 0.016), (0.200, 0.112, 0.055)),
    "woodx": lambda s: wood(s, (0.062, 0.032, 0.016), (0.200, 0.112, 0.055), "X"),
    "darkwood": lambda s: wood(s, (0.036, 0.020, 0.011), (0.115, 0.066, 0.036), gloss=0.08),
    # Skjoldenes brædder: samme træ og maling med fuger for hver 9,5 cm.
    "boards": lambda s: wood(s, (0.062, 0.032, 0.016), (0.200, 0.112, 0.055), boards=0.095),
    "blueboards": lambda s: painted(s, (0.022, 0.042, 0.115), (0.045, 0.085, 0.205), 0.095),
    "redboards": lambda s: painted(s, (0.130, 0.016, 0.012), (0.250, 0.036, 0.026), 0.095),
    "leather": leather,
    "wrap": wrap,
    "bone": bone,
    "fur": fur,
    "paper": paper,
    "blue": lambda s: painted(s, (0.022, 0.042, 0.115), (0.045, 0.085, 0.205)),
    "red": lambda s: painted(s, (0.130, 0.016, 0.012), (0.250, 0.036, 0.026)),
    "white": lambda s: painted(s, (0.42, 0.37, 0.28), (0.60, 0.55, 0.45)),
    "gold": lambda s: painted(s, (0.30, 0.17, 0.035), (0.46, 0.29, 0.07)),
    "purple": lambda s: leather_look(s, (0.024, 0.010, 0.036), (0.070, 0.028, 0.105)),
    "bluecloth": lambda s: fabric(s, (0.018, 0.034, 0.105), (0.050, 0.092, 0.230)),
    "redcloth": lambda s: fabric(s, (0.120, 0.014, 0.012), (0.270, 0.040, 0.030)),
    "whitecloth": lambda s: fabric(s, (0.36, 0.31, 0.23), (0.58, 0.52, 0.41)),
    "purplecloth": lambda s: fabric(s, (0.024, 0.011, 0.040), (0.075, 0.034, 0.115)),
    "cloth": lambda s: fabric(s, (0.095, 0.066, 0.038), (0.235, 0.172, 0.105)),
    "glow": lambda s: crystal(s, (0.25, 0.75, 1.0), (0.2, 0.75, 1.0), 4.0),
    "ember": ember,
    "pitch": pitch,
    "char": lambda s: pitch(s, (0.013, 0.011, 0.010), (0.8, 0.98)),
}


def material(key, item):
    """Materialet for en nøgle; hver genstand får sit eget mønster (frøet kommer af navnet)."""
    if (key, item) not in _cache:
        seed = (zlib.crc32(item.encode()) % 997) / 100.0
        _cache[key, item] = SURFACES[key](Surface(f"{key}_{item}", seed))
    return _cache[key, item]


# ---------------------------------------------------------------- UV og bagning

def select_only(ob):
    for o in bpy.context.view_layer.objects:
        o.select_set(False)
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def flip_inside_out(bm):
    """recalc_face_normals vender enkelte løse, lukkede stykker forkert (fx hjelmens kindplader), og så bages de sorte.
    Et lukket stykke med negativt rumfang vendes om."""
    seen = set()
    for start in bm.faces:
        if start in seen:
            continue
        island, todo = [], [start]
        seen.add(start)
        while todo:
            f = todo.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g not in seen:
                        seen.add(g)
                        todo.append(g)
        if any(len(e.link_faces) != 2 for f in island for e in f.edges):
            continue
        o = island[0].verts[0].co
        volume = sum((f.verts[0].co - o).dot((a.co - o).cross(b.co - o)) for f in island for a, b in zip(f.verts[1:], f.verts[2:]))
        if volume < 0:
            bmesh.ops.reverse_faces(bm, faces=island)


def prepare(ob, chunk=0.45):
    """Vender fladerne udad og deler lange genstande på tværs, så hvert UV-stykke er kort.
    Ellers bestemmer lansens længde, hvor få pixels den får på tværs."""
    me = ob.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    flip_inside_out(bm)
    zs = [v.co.z for v in bm.verts]
    lo, hi = min(zs), max(zs)
    cuts = max(1, round((hi - lo) / chunk)) if hi - lo > 1.5 * chunk else 1
    for k in range(1, cuts):
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5,
                               plane_co=(0, 0, lo + (hi - lo) * k / cuts), plane_no=(0, 0, 1))
    bm.to_mesh(me)
    bm.free()
    return lo, hi, cuts


def unwrap(ob, lo, hi, cuts, px):
    me = ob.data
    me.uv_layers.new(name="UVMap")
    select_only(ob)
    bpy.context.scene.tool_settings.mesh_select_mode = (False, False, True)
    for k in range(cuts):
        a, b = lo + (hi - lo) * k / cuts, lo + (hi - lo) * (k + 1) / cuts
        for p in me.polygons:
            p.select = a <= p.center.z < b or (k == cuts - 1 and p.center.z >= b) or (k == 0 and p.center.z < a)
        if not any(p.select for p in me.polygons):
            continue
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=3.0 / px)
    bpy.ops.object.mode_set(mode="OBJECT")


_device = None


def device():
    """Grafikkortet, hvis der er et (mange gange hurtigere), ellers processoren."""
    global _device
    if _device is None:
        _device = "CPU"
        prefs = None if "--cpu" in sys.argv else bpy.context.preferences.addons.get("cycles")
        for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI") if prefs else ():
            try:
                prefs.preferences.compute_device_type = kind
                prefs.preferences.get_devices()
            except TypeError:
                continue
            found = [d for d in prefs.preferences.devices if d.type == kind]
            if found:
                for d in prefs.preferences.devices:
                    d.use = d.type == kind
                _device = "GPU"
                break
        print(f"[items] bager på {_device}", flush=True)
    return _device


def _bake(ob, px, kind, source=None, samples=1):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = device()
    scene.cycles.samples = samples
    scene.cycles.use_denoising = False
    img = bpy.data.images.new("_bag", px, px, alpha=False, float_buffer=True)
    img.colorspace_settings.name = "Non-Color"
    undo = []
    for mat in ob.data.materials:
        nt = mat.node_tree
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = img
        nt.nodes.active = t
        extra = [t]
        out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
        old = out.inputs["Surface"].links[0].from_socket
        if source:
            em = nt.nodes.new("ShaderNodeEmission")
            nt.links.new(source(nt, extra), em.inputs["Color"])
            nt.links.new(em.outputs[0], out.inputs["Surface"])
            extra.append(em)
        undo.append((nt, out, old, extra))
    select_only(ob)
    bpy.ops.object.bake(type=kind, margin=6, use_clear=True, normal_space="TANGENT")
    for nt, out, old, extra in undo:
        nt.links.new(old, out.inputs["Surface"])
        for n in extra:
            nt.nodes.remove(n)
    a = np.empty(px * px * 4, dtype=np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    return a.reshape(px, px, 4)


def _channel(*names):
    """Kilde til bagning: én farvekanal, eller flere tal samlet i rød, grøn og blå."""
    def source(nt, extra):
        bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

        def get(sock):
            if sock.links:
                return sock.links[0].from_socket
            v = sock.default_value
            n = nt.nodes.new("ShaderNodeRGB")
            n.outputs[0].default_value = tuple(v) if hasattr(v, "__len__") else (v, v, v, 1)
            extra.append(n)
            return n.outputs[0]

        if len(names) == 1:
            return get(bsdf.inputs[names[0]])
        n = nt.nodes.new("ShaderNodeCombineColor")
        extra.append(n)
        for i, name in enumerate(names):
            nt.links.new(get(bsdf.inputs[name]), n.inputs[i])
        return n.outputs[0]
    return source


def _glow(nt, extra):
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    k = bsdf.inputs["Emission Strength"].default_value / GLOW_MAX if bsdf.inputs["Emission Color"].links else 0.0
    n = nt.nodes.new("ShaderNodeMix")
    n.data_type, n.blend_type = "RGBA", "MULTIPLY"
    extra.append(n)
    n.inputs[0].default_value = 1.0
    n.inputs[7].default_value = (k, k, k, 1)
    if k:
        nt.links.new(bsdf.inputs["Emission Color"].links[0].from_socket, n.inputs[6])
    else:
        n.inputs[6].default_value = (0, 0, 0, 1)
    return n.outputs[2]


def _image(name, arr, srgb):
    px = arr.shape[0]
    img = bpy.data.images.new(name, px, px, alpha=False)
    a = np.clip(arr, 0, 1)
    if srgb:
        rgb = a[..., :3]
        a[..., :3] = np.where(rgb <= 0.0031308, rgb * 12.92, 1.055 * np.power(rgb, 1 / 2.4) - 0.055)
    else:
        img.colorspace_settings.name = "Non-Color"
    a[..., 3] = 1.0
    img.pixels.foreach_set(a.astype(np.float32).ravel())
    img.pack()
    return img


def bake_item(ob, px, span):
    """Pakker UV'er ud, bager alle flader og giver genstanden ét færdigt materiale. span kommer fra prepare."""
    unwrap(ob, *span, px)
    color = _bake(ob, px, "EMIT", _channel("Base Color"), 6)
    # Skygge, ruhed og metal pakkes alligevel i halv størrelse (realistic-items.ts), så de bages sådan.
    def half(*a):
        return _bake(ob, px // 2, *a).repeat(2, axis=0).repeat(2, axis=1)

    rm = half("EMIT", _channel("Roughness", "Metallic", "Metallic"), 6)
    normal = _bake(ob, px, "NORMAL", None, 4)
    ao = 0.25 + 0.75 * half("AO", None, 24)[..., 0]
    glows = any(next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Emission Color"].links
                for m in ob.data.materials)
    glow = _bake(ob, px, "EMIT", _glow, 2) if glows else None
    color[..., :3] *= (0.6 + 0.4 * ao)[..., None]
    orm = np.ones_like(color)
    orm[..., 0], orm[..., 1], orm[..., 2] = ao, rm[..., 0], rm[..., 1]

    mat = bpy.data.materials.new("MI_" + ob.name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    def tex(suffix, arr, srgb):
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = _image(f"T_{ob.name}{suffix}", arr, srgb)
        return n.outputs["Color"]

    nt.links.new(tex("", color, True), bsdf.inputs["Base Color"])
    nm = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(tex("_N", normal, False), nm.inputs["Color"])
    nt.links.new(nm.outputs[0], bsdf.inputs["Normal"])
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    orm_out = tex("_ORM", orm, False)
    nt.links.new(orm_out, sep.inputs[0])
    nt.links.new(sep.outputs[1], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs[2], bsdf.inputs["Metallic"])
    # glTF-eksporten læser skyggen (AO) fra en gruppe med dette navn.
    grp = bpy.data.node_groups.get("glTF Material Output")
    if not grp:
        grp = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        grp.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    g = nt.nodes.new("ShaderNodeGroup")
    g.node_tree = grp
    nt.links.new(sep.outputs[0], g.inputs["Occlusion"])
    if glow is not None:
        nt.links.new(tex("_E", glow, True), bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = GLOW_MAX
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    for p in ob.data.polygons:
        p.material_index = 0

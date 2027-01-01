"""Fire sæt våben, skjolde og hovedtøj til niveau 16-30, bygget af delene i build_items.py.

Hvert sæt har sin egen smedning, så man kan se på afstand, hvor en genstand kommer fra:
  orc    Jernborgen (niveau 16): groft, rustent orkstål, knogler, pigge og rødt stof
  rime   Frostplateauet (niveau 22): blegt alfestål, sølv, lys ask og iskrystaller
  giant  Jættegravene (niveau 26): tungt, mørkt stål og sten med lysende runer
  blood  Stamfaderens slægt (niveau 30): sort stål, forgyldning og rubiner

Navnene er <sæt>_<type>, fx rime_bow. Typerne og deres våbendata står i
packages/shared/src/items/itemModels.ts. Mål og akser som i build_items.py.
"""

import math
from types import SimpleNamespace

FAMILIES = {
    "orc": dict(steel="orcsteel", trim="iron", grip="wrap", wood="darkwood", gem="bone", cloth="redcloth", hide="leather", board="redboards", light=None),
    "rime": dict(steel="palesteel", trim="silver", grip="bluewrap", wood="paleash", gem="ice", cloth="frostcloth", hide="paleleather", board="frostboards", light="ice"),
    "giant": dict(steel="giantsteel", trim="bronze", grip="wrap", wood="blackwood", gem="rune", cloth="mosscloth", hide="leather", board="boards", light="rune"),
    "blood": dict(steel="blacksteel", trim="gilt", grip="blackwrap", wood="blackwood", gem="ruby", cloth="bloodcloth", hide="blackleather", board="blackleather", light="ruby"),
}


def build(h):
    """h er build_items' egne navne (Part, tube, blade ...). Giver {navn: funktion}."""
    b = SimpleNamespace(**h)
    V, lerp, Part = b.V, b.lerp, b.Part

    # ------------------------------------------------------------ fælles dele

    straight_tube = b.tube

    def tube(p, pts, radii, m, n=10, **kw):
        """Som build_items' tube, men korte kurver (horn, kløer, vinger) får flere led og bliver runde."""
        bent = len(pts) < 8 and any((y - x).normalized().dot((z - y).normalized()) < 0.995 for x, y, z in zip(pts, pts[1:], pts[2:]))
        if not bent:
            return straight_tube(p, pts, radii, m, n=n, **kw)
        pair = [r if isinstance(r, tuple) else (r, r) for r in radii]
        out, size, steps = [], [], 4
        for i in range(len(pts) - 1):
            a, c0, c1, d = pts[max(i - 1, 0)], pts[i], pts[i + 1], pts[min(i + 2, len(pts) - 1)]
            for k in range(steps + (i == len(pts) - 2)):
                t = k / steps
                out.append(((c0 * 2) + (c1 - a) * t + (a * 2 - c0 * 5 + c1 * 4 - d) * t ** 2 + (c0 * 3 - a - c1 * 3 + d) * t ** 3) * 0.5)
                size.append(tuple(lerp(pair[i][j], pair[i + 1][j], t) for j in (0, 1)))
        straight_tube(p, out, size, m, n=n, **kw)

    b.tube = tube

    def remap(p, swap):
        """Skifter materialer på en færdig del, fx læder til blegt læder."""
        p.fmats = [swap.get(m, m) for m in p.fmats]
        return p

    def spike(p, a, d, r, length, m, n=7):
        d = d.normalized()
        b.cyl(p, a - d * r * 0.5, a + d * length, r, r * 0.06, m, n=n, ref=V(0.3, 1, 0.2))

    def gem(p, f, c, r, tall=1.5):
        """Sættets sten: en knogleknop, iskrystal, runesten eller rubin i en fatning."""
        if f["gem"] == "bone":
            b.sphere(p, c, (r, r, r * 1.2), "bone", 12, 8)
        else:
            b.crystal(p, c, r, r * 2 * tall, f["gem"])

    def runes(p, z0, z1, n, y, size, m, x=0.0, key=1):
        """Små lysende runer hugget ned langs Z på begge sider af en flade i dybden y."""
        for k in range(n):
            z, q = lerp(z0, z1, (k + 0.5) / n), b.hashed(k, key, 11)
            for s in (-1, 1):
                def stroke(x0, za, x1, zb):
                    b.cyl(p, V(x + x0 * size, s * y, z + za * size), V(x + x1 * size, s * y, z + zb * size), size * 0.065, size * 0.065, m, n=4)
                stroke(0, -0.5, 0, 0.5)
                if q < 0.33:
                    stroke(0, 0.5, 0.35, 0.2), stroke(0, 0.1, 0.35, -0.2)
                elif q < 0.66:
                    stroke(0, 0.5, 0.35, 0.15), stroke(0.35, 0.15, 0, -0.1)
                else:
                    stroke(-0.3, 0.25, 0.3, -0.25)

    def wings(p, f, z, span, lift, r, m, curl=0.0, n=2):
        """To buede arme ud fra midten (parérstang); lift er hvor højt spidserne når."""
        for s in (-1, 1):
            pts = [V(s * span * t, 0, z + lift * t ** 2.2 + curl * math.sin(t * math.pi)) for t in (0.0, 0.25, 0.5, 0.75, 1.0)]
            b.tube(p, pts, [(r * 1.5, r * 1.3), (r * 1.15, r), (r, r * 0.9), (r * 0.8, r * 0.7), (r * 0.35, r * 0.3)], m, n=8)

    def guard(p, key, f, z, span):
        if key == "orc":  # smedet jernstang med pigge
            b.cbox(p, V(0, 0, z), (span * 1.7, 0.026, 0.024), "iron", ch=0.005)
            for s in (-1, 1):
                spike(p, V(s * span * 0.82, 0, z + 0.008), V(s * 0.5, 0, 1), 0.010, 0.05, "orcsteel")
                spike(p, V(s * span * 0.84, 0, z), V(s, 0, -0.1), 0.010, 0.035, "iron")
                b.sphere(p, V(s * span * 0.42, -0.013, z), 0.007, "orcsteel", 8, 5)
                b.sphere(p, V(s * span * 0.42, 0.013, z), 0.007, "orcsteel", 8, 5)
        elif key == "rime":  # slanke, opadsvungne arme med krystal i midten
            wings(p, f, z, span * 0.95, span * 0.42, 0.0085, "silver")
            wings(p, f, z - 0.004, span * 0.5, -span * 0.20, 0.006, "silver")
            b.sphere(p, V(0, 0, z), (0.018, 0.015, 0.02), "silver", 12, 8)
            for s in (-1, 1):
                b.sphere(p, V(0, s * 0.013, z), (0.010, 0.006, 0.014), "ice", 10, 6)
        elif key == "giant":  # en firkantet blok af bronze med rune
            b.cbox(p, V(0, 0, z), (span * 1.35, 0.040, 0.038), "bronze", ch=0.007)
            for s in (-1, 1):
                b.cbox(p, V(s * span * 0.72, 0, z), (0.032, 0.048, 0.052), "giantsteel", ch=0.007)
            runes(p, z - 0.011, z + 0.011, 1, 0.0205, 0.024, "rune", key=5)
        else:  # flagermusvinger af sort stål med rubin
            for s in (-1, 1):
                out = [(0.0, z - 0.012), (s * span * 0.45, z - 0.016), (s * span, z + span * 0.48), (s * span * 0.72, z + span * 0.22),
                       (s * span * 0.56, z + span * 0.34), (s * span * 0.40, z + span * 0.13), (s * span * 0.24, z + span * 0.22), (0.0, z + 0.020)]
                b.slab(p, out if s < 0 else out[::-1], lambda x, zz: 0.016 - 0.011 * min(1, abs(x) / span), "blacksteel", edge_m="gilt")
            b.sphere(p, V(0, 0, z + 0.002), (0.021, 0.017, 0.021), "gilt", 14, 8)
            for s in (-1, 1):
                b.sphere(p, V(0, s * 0.014, z + 0.002), (0.012, 0.008, 0.013), "ruby", 10, 6)

    def pommel(p, key, f, z, r):
        if key == "orc":
            b.sphere(p, V(0, 0, z), (r, r * 0.9, r), "iron", 10, 7)
            spike(p, V(0, 0, z - r * 0.6), V(0, 0, -1), r * 0.45, r * 1.5, "orcsteel")
        elif key == "rime":
            b.cyl(p, V(0, 0, z + r * 0.9), V(0, 0, z + r * 0.2), r * 0.6, r * 0.85, "silver", n=10)
            b.crystal(p, V(0, 0, z - r * 0.1), r * 0.7, r * 2.4, "ice")
        elif key == "giant":
            b.cbox(p, V(0, 0, z), (r * 2, r * 1.7, r * 1.8), "stone", ch=r * 0.4)
            b.cbox(p, V(0, 0, z + r * 0.95), (r * 1.5, r * 1.3, r * 0.4), "bronze", ch=r * 0.1)
        else:
            for k in range(3):  # en klo om rubinen
                a = 2 * math.pi * k / 3 + 0.5
                d = V(math.cos(a), math.sin(a), 0)
                b.tube(p, [V(0, 0, z + r), d * r + V(0, 0, z + r * 0.3), d * r * 0.95 + V(0, 0, z - r * 0.6), d * r * 0.2 + V(0, 0, z - r * 1.3)],
                       [r * 0.4, r * 0.28, r * 0.2, r * 0.06], "gilt", n=6)
            b.sphere(p, V(0, 0, z - r * 0.1), r * 0.72, "ruby", 10, 7)

    def edge_blade(p, key, z0, z1, w, th, big=False, n=26, nicks=8):
        """Klingen i sættets form; w og th er halv bredde og tykkelse ved roden."""
        length = z1 - z0
        if key == "orc":  # hugger: bredest ude ved spidsen, med skår
            b.blade(p, z0, z1, lambda t: w * (1.0 + 0.42 * min(t, 0.82) ** 1.6), lambda t: lerp(th, th * 0.6, t), "orcsteel", tip=0.13, n=n,
                    nicks=nicks + 8, xoff=lambda t: w * 0.22 * t)
            for k in range(3 if big else 2):  # grove tænder i ryggen
                z = lerp(z0 + length * 0.16, z0 + length * 0.52, k / 2)
                spike(p, V(-w * 1.0, 0, z), V(-1, 0, 0.9), th * 1.1, w * 1.15, "orcsteel", n=6)
        elif key == "rime":  # smal bladform
            b.blade(p, z0, z1, lambda t: w * (0.72 + 0.34 * math.sin(math.pi * min(1, t * 1.05)) ** 1.2), lambda t: lerp(th, th * 0.5, t), "palesteel", tip=0.26, n=n,
                    fuller=(z0 + 0.02, z0 + length * 0.66, w * 0.26), nicks=max(2, nicks - 4))
            for s in (-1, 1):  # is i hulkehlen
                for k in range(4 if big else 3):
                    z = lerp(z0 + length * 0.07, z0 + length * 0.42, k / 3)
                    b.sphere(p, V(0, s * th * 0.16, z), (w * 0.15, th * 0.22, length * 0.035), "ice", 8, 6)
        elif key == "giant":  # bred og næsten lige afhugget
            b.blade(p, z0, z1, lambda t: w * (1.12 - 0.10 * t), lambda t: lerp(th * 1.25, th * 0.85, t), "giantsteel", tip=0.085, n=n,
                    fuller=(z0 + 0.03, z0 + length * 0.72, w * 0.38), nicks=nicks)
            runes(p, z0 + length * 0.06, z0 + length * 0.68, 9 if big else 6, th * 0.33, w * 1.05, "rune", key=int(length * 100))
        else:  # flammet klinge
            waves = 5.0 if big else 3.5
            b.blade(p, z0, z1, lambda t: w * lerp(1.0, 0.72, t), lambda t: lerp(th, th * 0.55, t), "blacksteel", tip=0.17, n=max(n, 34),
                    fuller=(z0 + 0.03, z0 + length * 0.55, w * 0.24), nicks=max(2, nicks - 4), xoff=lambda t: w * 0.34 * math.sin(t * waves * 2 * math.pi) * min(1, t * 5))

    def handle(p, f, z0, z1, r, bands):
        b.grip_wrap(p, z0, z1, r, f["grip"], bands=bands)

    # ------------------------------------------------------------ sværd og dolke

    def sword(key, f):
        p = Part()
        handle(p, f, -0.05, 0.056, 0.0155, 6)
        guard(p, key, f, 0.068, 0.11)
        pommel(p, key, f, -0.078, 0.022)
        edge_blade(p, key, 0.080, 0.87, {"orc": 0.027, "rime": 0.027, "giant": 0.030, "blood": 0.026}[key], 0.0085)
        return p

    def greatsword(key, f):
        p = Part()
        handle(p, f, -0.21, 0.066, 0.0175, 11)
        guard(p, key, f, 0.085, 0.165)
        pommel(p, key, f, -0.245, 0.028)
        edge_blade(p, key, 0.100, {"orc": 1.14, "rime": 1.22, "giant": 1.20, "blood": 1.24}[key], {"orc": 0.036, "rime": 0.034, "giant": 0.044, "blood": 0.033}[key], 0.0115, True, 32, 11)
        if key in ("rime", "blood"):  # parérhager forneden på klingen
            for s in (-1, 1):
                spike(p, V(s * 0.026, 0, 0.215), V(s, 0, 0.55), 0.008, 0.055, f["steel"], n=6)
        return p

    def knife(key, f, mirror=False):
        p = Part()
        s = -1 if mirror else 1
        handle(p, f, -0.045, 0.044, 0.0135, 5)
        guard(p, key, f, 0.054, 0.046)
        pommel(p, key, f, -0.060, 0.0145)
        q = Part()
        edge_blade(q, key, 0.062, 0.33, 0.0175, 0.0065, n=18, nicks=5)
        if mirror:
            q.verts = [V(-v.x, v.y, v.z) for v in q.verts]
            q.faces = [list(reversed(x)) for x in q.faces]
        p.merge(q)
        if key == "blood":  # en krum klo foran parérstangen
            b.tube(p, [V(s * 0.02, 0, 0.056), V(s * 0.040, 0, 0.085), V(s * 0.036, 0, 0.125)], [0.006, 0.005, 0.0008], "gilt", n=6)
        return p

    # ------------------------------------------------------------ økser

    def head(p, key, f, z, L, H, side, th, eye=True):
        horn, beard = {"orc": (0.10, 0.34), "rime": (0.36, 0.06), "giant": (0.06, 0.04), "blood": (0.44, 0.30)}[key]
        b.axe_head(p, z, L, H, beard, f["steel"], side, th0=th, eye=eye, horn=horn, nicks=9 if key == "orc" else 5)
        zc = z - H * 0.24
        if key == "giant":  # runer i bladet
            for k, (dx, dz) in enumerate(((0.36, 0.0), (0.60, 0.09), (0.64, -0.19))):
                q = Part()
                runes(q, -0.02, 0.02, 1, b.axe_thickness(L * dx, L, th) / 2, H * 0.26, "rune", key=k * 7 + 3)
                p.merge(q, V(side * L * dx, 0, zc + dz * H))
        elif key == "rime":
            for s in (-1, 1):
                b.sphere(p, V(side * L * 0.34, s * b.axe_thickness(L * 0.34, L, th) * 0.45, zc), (L * 0.10, 0.006, H * 0.13), "ice", 10, 6)
        elif key == "blood":
            for s in (-1, 1):
                b.sphere(p, V(side * L * 0.30, s * b.axe_thickness(L * 0.30, L, th) * 0.5, zc), (0.014, 0.006, 0.014), "ruby", 10, 6)
                b.torus(p, V(side * L * 0.30, s * b.axe_thickness(L * 0.30, L, th) * 0.5, zc), 0.016, 0.003, "gilt", axis=V(0, 1, 0), n=14, k=4)
        else:
            for dz in (-0.03, 0.03):
                for s in (-1, 1):
                    b.sphere(p, V(side * L * 0.34, s * b.axe_thickness(L * 0.34, L, th) * 0.5, zc + dz), 0.008, "iron", 8, 5)
        return zc

    def shaft(p, key, f, z0, z1, r):
        n = 9
        bend = {"orc": 0.006, "rime": 0.0, "giant": 0.0, "blood": 0.004}[key]
        b.tube(p, [V(bend * math.sin(i * 1.9), bend * math.cos(i * 1.3), lerp(z0, z1, i / (n - 1))) for i in range(n)], [r] * n, f["wood"], n=10)
        for z in (z1 - 0.20, z1 - 0.24) if z1 - z0 > 0.5 else ():
            b.cyl(p, V(0, 0, z), V(0, 0, z + 0.014), r * 1.22, r * 1.22, f["trim"], n=12)

    def axe(key, f, side=1):
        p = Part()
        shaft(p, key, f, -0.15, 0.55, 0.0165)
        handle(p, f, -0.11, 0.06, 0.019, 6)
        pommel(p, key, f, -0.165, 0.019)
        zc = head(p, key, f, 0.545, 0.19, 0.145, side, 0.030)
        if key == "orc":  # pig i nakken
            spike(p, V(-side * 0.03, 0, zc), V(-side, 0, 0.15), 0.014, 0.085, "orcsteel")
        elif key == "giant":  # hammer i nakken
            b.cbox(p, V(-side * 0.055, 0, zc), (0.055, 0.046, 0.062), "giantsteel", ch=0.008)
        elif key == "rime":
            b.crystal(p, V(0, 0, 0.572), 0.015, 0.085, "ice")
        else:
            b.tube(p, [V(-side * 0.025, 0, zc), V(-side * 0.08, 0, zc + 0.02), V(-side * 0.115, 0, zc - 0.03)], [0.012, 0.009, 0.001], "blacksteel", n=7)
        return p

    def greataxe(key, f):
        p = Part()
        shaft(p, key, f, -0.46, 1.00, 0.0205)
        handle(p, f, -0.36, -0.04, 0.0235, 9)
        handle(p, f, 0.04, 0.20, 0.0235, 5)
        pommel(p, key, f, -0.48, 0.026)
        zc = head(p, key, f, 1.0, 0.285, 0.23, 1, 0.040)
        if key == "giant":  # et blad og en stenhammer
            b.cbox(p, V(-0.10, 0, zc), (0.13, 0.10, 0.12), "stone", ch=0.014)
            b.cbox(p, V(-0.045, 0, zc), (0.022, 0.108, 0.128), "bronze", ch=0.006)
            b.cbox(p, V(-0.155, 0, zc), (0.022, 0.108, 0.128), "bronze", ch=0.006)
            for s in (-1, 1):
                q = Part()
                runes(q, -0.03, 0.03, 1, 0.050, 0.055, "rune", key=9)
                p.merge(q, V(-0.10, 0, zc))
        else:
            head(p, key, f, 1.0, 0.285 if key != "orc" else 0.20, 0.23 if key != "orc" else 0.16, -1, 0.040, eye=False)
            if key == "rime":
                b.crystal(p, V(0, 0, 1.06), 0.026, 0.17, "ice")
            elif key == "orc":
                b.skull(p, V(0, -0.045, zc + 0.01), 0.085, "bone")
                spike(p, V(0, 0, 1.0), V(0, 0, 1), 0.018, 0.13, "orcsteel")
            else:
                spike(p, V(0, 0, 1.0), V(0, 0, 1), 0.020, 0.20, "blacksteel", n=8)
                b.sphere(p, V(0, 0, zc), (0.034, 0.034, 0.05), "gilt", 14, 8)
        if f["cloth"] and key in ("orc", "blood"):  # laset stof om skaftet
            b.slab(p, [(0.0, 0.76), (-0.05, 0.70), (-0.075, 0.58), (-0.055, 0.60), (-0.045, 0.52), (-0.02, 0.60), (0.0, 0.66)], lambda x, z: 0.004, f["cloth"], y0=0.022)
        return p

    def spear(key, f):
        p = Part()
        shaft(p, key, f, -0.58, 1.40, 0.0172)
        handle(p, f, -0.15, 0.15, 0.0205, 8)
        pommel(p, key, f, -0.60, 0.020)
        b.cyl(p, V(0, 0, 1.30), V(0, 0, 1.47), 0.023, 0.018, f["trim"], n=12)
        if key == "orc":  # sidevendt hugger på skaft
            b.blade(p, 1.42, 1.86, lambda t: 0.034 + 0.030 * math.sin(math.pi * min(1, t * 1.1)), lambda t: lerp(0.013, 0.006, t), "orcsteel", tip=0.3, n=20, nicks=12, xoff=lambda t: 0.018 * math.sin(math.pi * t))
            b.tube(p, [V(-0.01, 0, 1.44), V(-0.07, 0, 1.47), V(-0.09, 0, 1.40)], [0.012, 0.009, 0.001], "orcsteel", n=7)
        elif key == "rime":
            b.leaf_head(p, 1.44, 1.88, 0.046, "palesteel", thick=0.014, fuller=(1.50, 1.74, 0.008))
            wings(p, f, 1.44, 0.10, 0.10, 0.0075, "silver")
            for s in (-1, 1):
                b.crystal(p, V(s * 0.024, 0, 1.43), 0.010, 0.06, "ice")
        elif key == "giant":  # bredt jættespyd
            b.blade(p, 1.43, 1.88, lambda t: 0.062 * (1 - 0.45 * t), lambda t: lerp(0.019, 0.011, t), "giantsteel", tip=0.42, n=20, fuller=(1.47, 1.68, 0.016), nicks=6)
            runes(p, 1.48, 1.68, 4, 0.0055, 0.036, "rune", key=4)
            b.cbox(p, V(0, 0, 1.42), (0.15, 0.030, 0.034), "bronze", ch=0.006)
        else:  # trefork med midterklinge
            edge_blade(p, "blood", 1.44, 1.92, 0.030, 0.011, n=30, nicks=4)
            for s in (-1, 1):
                b.tube(p, [V(0, 0, 1.44), V(s * 0.065, 0, 1.46), V(s * 0.085, 0, 1.56), V(s * 0.070, 0, 1.70)], [(0.011, 0.009), (0.010, 0.007), (0.008, 0.005), 0.0008], "blacksteel", n=7)
            for s in (-1, 1):
                b.sphere(p, V(0, s * 0.018, 1.42), (0.011, 0.007, 0.014), "ruby", 10, 6)
        b.slab(p, [(-0.014, 1.30), (-0.075, 1.24), (-0.10, 1.06), (-0.072, 1.10), (-0.058, 1.00), (-0.030, 1.12), (-0.014, 1.20)], lambda x, z: 0.004, f["cloth"])
        return p

    # ------------------------------------------------------------ skydevåben

    def bow(key, f):
        p = Part()
        half, sag = 0.66, 0.25

        def at(s):
            a = abs(s)
            return -sag * min(a, 1.0) ** 2 * (1.0 if key != "rime" else 1.0) + (0.9 * max(0.0, a - 0.86) ** 1.3 if a > 0.86 else 0.0)

        ss = [i / 12 for i in range(-13, 14)]
        pts = [V(at(s), 0, s * half) for s in ss]
        fat = {"orc": 1.15, "rime": 0.9, "giant": 1.3, "blood": 1.0}[key]
        radii = [(lerp(0.0055, 0.0125, max(0, 1 - abs(s) ** 1.5)) * fat, lerp(0.005, 0.021, max(0, 1 - abs(s) ** 1.5)) * fat) for s in ss]
        b.tube(p, pts, radii, "bone" if key == "orc" else f["wood"], n=9)
        handle(p, f, -0.085, 0.085, 0.0255 * (1.1 if key == "giant" else 1.0), 6)
        nock = at(0.92)
        for s in (-1, 1):
            for z in (0.17, 0.33, 0.47):  # beslag på benene
                c = V(at(z / half), 0, s * z)
                k = max(0, 1 - (z / half) ** 1.5)
                b.cyl(p, c - V(0, 0, 0.010), c + V(0, 0, 0.010), 0.0165 * fat * (0.75 + 0.3 * k), 0.0165 * fat * (0.75 + 0.3 * k), f["trim"] if key != "orc" else "leather", n=9)
            if key == "orc":
                for z in (0.24, 0.40):
                    spike(p, V(at(z / half) + 0.008, 0, s * z), V(1, 0, 0.4 * s), 0.008, 0.05, "orcsteel", n=6)
            elif key == "rime":
                b.crystal(p, V(at(0.20 / half) + 0.020, 0, s * 0.125), 0.009, 0.07, "ice")
                b.crystal(p, pts[0 if s < 0 else -1], 0.008, 0.05, "ice")
            elif key == "giant":
                for z in (0.22, 0.27, 0.39):
                    q = Part()
                    runes(q, -0.01, 0.01, 1, 0.0165 * fat * max(0.5, 1 - (z / half) ** 1.5), 0.030, "rune", key=int(z * 100))
                    p.merge(q, V(at(z / half), 0, s * z))
            else:  # klinger langs benene
                o = [(at(0.16 / half) + 0.012, s * 0.15), (at(0.36 / half) + 0.055, s * 0.30), (at(0.44 / half) + 0.045, s * 0.42), (at(0.44 / half) + 0.008, s * 0.44)]
                b.slab(p, o if s < 0 else o[::-1], lambda x, z: 0.006, "blacksteel", edge_m="edge")
                b.sphere(p, V(at(0.13 / half) + 0.016, 0, s * 0.125), (0.010, 0.012, 0.014), "ruby", 10, 6)
        top = 0.92 * half
        b.cyl(p, V(nock, 0, top), V(nock, 0, -top), 0.0028, 0.0028, "bone", n=4)  # streng
        b.cyl(p, V(nock, 0, 0.035), V(nock, 0, -0.035), 0.0045, 0.0045, f["hide"], n=6)
        # Pilen ligger på grebet med nokken på strengen.
        z0 = 0.10
        b.cyl(p, V(nock + 0.01, 0, z0), V(0.62, 0, z0), 0.0045, 0.0045, f["wood"] if key != "giant" else "wood", n=6, ref=V(0, 0, 1))
        b.cyl(p, V(0.61, 0, z0), V(0.70, 0, z0), 0.0095, 0.0005, f["steel"], n=6, ref=V(0, 0, 1))
        for k in range(3):
            a = 2 * math.pi * k / 3
            base = len(p.verts)
            b.slab(p, [(nock + 0.02, 0), (nock + 0.02, 0.022), (nock + 0.10, 0.014), (nock + 0.12, 0)], lambda x, z: 0.0015, f["cloth"])
            c, sn = math.cos(a), math.sin(a)
            for i in range(base, len(p.verts)):
                q = p.verts[i]
                p.verts[i] = V(q.x, q.y * c + q.z * sn, z0 - q.y * sn + q.z * c)
        b.cbox(p, V(0.0, 0, 0.088), (0.05, 0.02, 0.012), f["trim"], ch=0.002)
        return p

    def crossbow(key, f):
        p = remap(b.crossbow(False), {"woodx": f["wood"] + "x", "steel": f["steel"], "iron": f["trim"], "leather": "bone", "darkwood": "woodx"})
        if key == "orc":
            b.skull(p, V(0.30, 0, 0.155), 0.07, "bone")
            for s in (-1, 1):
                spike(p, V(0.32, 0.15 * s, 0.10), V(1, 0.2 * s, 0), 0.008, 0.06, "orcsteel", n=6)
        elif key == "rime":
            for s in (-1, 1):
                b.crystal(p, V(0.262, 0.285 * s, 0.10), 0.009, 0.06, "ice")
                b.tube(p, [V(0.34, 0.03 * s, 0.085), V(0.40, 0.07 * s, 0.08), V(0.44, 0.06 * s, 0.085)], [0.007, 0.005, 0.001], "silver", n=6, ref=V(0, 0, 1))
        elif key == "giant":
            for s in (-1, 1):
                b.cbox(p, V(0.335, 0.09 * s, 0.10), (0.034, 0.05, 0.032), "giantsteel", ch=0.005)
            for k in range(4):
                for s in (-1, 1):
                    x = -0.10 + k * 0.10
                    b.cbox(p, V(x, s * 0.0185, 0.085), (0.005, 0.003, 0.024), "rune")
                    b.cbox(p, V(x + 0.008, s * 0.0185, 0.090), (0.014, 0.003, 0.005), "rune")
        else:
            for s in (-1, 1):  # vinger bag buen
                o = [(0.34, 0.0), (0.31, 0.16), (0.20, 0.25), (0.25, 0.14), (0.16, 0.15), (0.22, 0.06), (0.18, 0.0)]
                base = len(p.verts)
                b.slab(p, [(x, y * s) for x, y in (o if s > 0 else o[::-1])], lambda x, z: 0.006, "blacksteel", edge_m="gilt")
                for i in range(base, len(p.verts)):
                    q = p.verts[i]
                    p.verts[i] = V(q.x, q.z, 0.082 + q.y)
            b.sphere(p, V(0.345, 0, 0.128), (0.014, 0.012, 0.011), "ruby", 10, 6)
        return p

    # ------------------------------------------------------------ trylleredskaber

    def focus(p, key, f, z, s):
        """Hovedet på stave, scepter og tryllestave; s = 1 for en stav."""
        if key == "orc":  # kranie med horn og fjer
            b.skull(p, V(0, 0, z + 0.075 * s), 0.155 * s, "bone", "ember")
            for k in (-1, 1):
                b.tube(p, [V(0.045 * k * s, 0.02 * s, z + 0.10 * s), V(0.12 * k * s, 0.03 * s, z + 0.13 * s), V(0.145 * k * s, 0.0, z + 0.22 * s), V(0.10 * k * s, -0.02 * s, z + 0.30 * s)],
                       [0.019 * s, 0.016 * s, 0.010 * s, 0.001], "bone", n=8)
            if s > 0.6:
                for k in (-1, 1):
                    b.slab(p, [(k * 0.02, z - 0.02), (k * 0.055, z - 0.09), (k * 0.05, z - 0.22), (k * 0.03, z - 0.17), (k * 0.016, z - 0.10)][::k], lambda x, zz: 0.004, "redcloth", y0=0.01)
        elif key == "rime":  # krystal i en åben ring af sølv
            b.cyl(p, V(0, 0, z - 0.012 * s), V(0, 0, z + 0.032 * s), 0.020 * s, 0.011 * s, "silver", n=10)
            b.torus(p, V(0, 0, z + 0.11 * s), 0.085 * s, 0.0085 * s, "silver", axis=V(0, 1, 0), n=30, k=7)
            for k in range(5):
                a = math.radians(-54 + 72 * k + 54)
                d = V(math.sin(a), 0, math.cos(a))
                spike(p, V(0, 0, z + 0.11 * s) + d * 0.088 * s, d, 0.0085 * s, 0.055 * s * (1.5 if k == 0 else 1), "silver", n=6)
            b.crystal(p, V(0, 0, z + 0.10 * s), 0.030 * s, 0.13 * s, "ice")
            for k in (-1, 1):
                b.crystal(p, V(0.036 * k * s, 0, z + 0.085 * s), 0.011 * s, 0.05 * s, "ice")
        elif key == "giant":  # en lille bautasten holdt af bronze
            b.loft_stone(p, V(0, 0, z), 0.052 * s, 0.25 * s)
            runes(p, z + 0.05 * s, z + 0.20 * s, 3, 0.0375 * s, 0.045 * s, "rune", key=int(s * 10))
            for k in range(4):
                a = math.pi / 4 + k * math.pi / 2
                d = V(math.cos(a), math.sin(a) * 0.8, 0)
                b.tube(p, [V(0, 0, z - 0.03 * s), d * 0.056 * s + V(0, 0, z + 0.005 * s), d * 0.064 * s + V(0, 0, z + 0.06 * s), d * 0.048 * s + V(0, 0, z + 0.10 * s)],
                       [0.012 * s, 0.010 * s, 0.008 * s, 0.003 * s], "bronze", n=6)
        else:  # halvmåne af sort stål med en svævende rubin i kløer
            for k in (-1, 1):
                pts = [V(0, 0, z - 0.01 * s)] + [V(k * math.sin(a) * 0.105 * s, 0, z + (0.105 - math.cos(a) * 0.105) * s) for a in (0.5, 1.0, 1.5, 2.0, 2.45)]
                b.tube(p, pts, [(0.015 * s, 0.012 * s), (0.018 * s, 0.009 * s), (0.019 * s, 0.008 * s), (0.016 * s, 0.007 * s), (0.010 * s, 0.005 * s), 0.0008], "blacksteel", n=8)
                b.tube(p, [V(0, 0, z), V(k * 0.030 * s, 0, z + 0.035 * s), V(k * 0.030 * s, 0, z + 0.075 * s)], [0.008 * s, 0.006 * s, 0.001], "gilt", n=6)
            b.sphere(p, V(0, 0, z + 0.012 * s), (0.020 * s, 0.018 * s, 0.022 * s), "gilt", 12, 8)
            b.crystal(p, V(0, 0, z + 0.105 * s), 0.031 * s, 0.115 * s, "ruby")

    def staff(key, f):
        p = Part()
        n = 15
        bend = {"orc": 0.011, "rime": 0.002, "giant": 0.0, "blood": 0.006}[key]
        b.tube(p, [V(bend * math.sin(i * 1.3), bend * math.cos(i * 1.7), lerp(-0.84, 0.80, i / (n - 1))) for i in range(n)], [lerp(0.0155, 0.0195, i / (n - 1)) for i in range(n)], f["wood"], n=10)
        handle(p, f, -0.08, 0.14, 0.0215, 7)
        b.cyl(p, V(0, 0, -0.86), V(0, 0, -0.78), 0.011, 0.0185, f["trim"], n=10)
        for z in (-0.12, 0.17, 0.52, 0.74):
            b.cyl(p, V(0, 0, z), V(0, 0, z + 0.022), 0.0235, 0.0235, f["trim"], n=12)
        if key == "giant":
            runes(p, 0.24, 0.50, 4, 0.0185, 0.034, "rune", key=2)
        focus(p, key, f, 0.80, 1.0)
        return p

    def wand(key, f):
        p = Part()
        b.tube(p, [V(0, 0, -0.08), V(0.002, 0, 0.0), V(-0.002, 0, 0.10), V(0, 0, 0.245)], [0.012, 0.0115, 0.0095, 0.0075], f["wood"], n=9)
        handle(p, f, -0.05, 0.05, 0.0135, 5)
        for z in (-0.082, 0.062, 0.19):
            b.cyl(p, V(0, 0, z - 0.006), V(0, 0, z + 0.006), 0.0145, 0.0145, f["trim"], n=10)
        focus(p, key, f, 0.245, 0.36)
        return p

    def scepter(key, f):
        p = Part()
        b.tube(p, [V(0, 0, -0.10), V(0, 0, 0.10), V(0, 0, 0.44)], [0.0155, 0.0145, 0.0135], f["steel"], n=10)
        handle(p, f, -0.065, 0.065, 0.0175, 6)
        pommel(p, key, f, -0.125, 0.019)
        for z in (0.085, 0.27, 0.42):
            b.cyl(p, V(0, 0, z - 0.008), V(0, 0, z + 0.008), 0.0195, 0.0195, f["trim"], n=12)
        focus(p, key, f, 0.45, 0.62)
        return p

    def spellbook(key, f):
        p = Part()
        cover = {"orc": "leather", "rime": "frostcloth", "giant": "stone", "blood": "blackleather"}[key]
        c = V(0.0, -0.01, 0.115)
        b.book(c, 0.185, 0.245, 0.062, cover, p, clasp=True)
        remap(p, {"brass": f["trim"]})
        y = c.y - 0.033
        if key == "orc":
            b.skull(p, V(0, y - 0.005, c.z + 0.01), 0.10, "bone")
            for s in (-1, 1):
                b.cyl(p, V(-0.095, y + 0.002, c.z + 0.07 * s), V(0.095, y + 0.002, c.z + 0.07 * s), 0.006, 0.006, "iron", n=6)
        elif key == "rime":
            b.torus(p, V(0, y, c.z), 0.055, 0.005, "silver", axis=V(0, 1, 0), n=28, k=6)
            for k in range(6):
                a = k * math.pi / 3
                d = V(math.cos(a), 0, math.sin(a))
                b.cyl(p, V(0, y, c.z) + d * 0.022, V(0, y, c.z) + d * 0.075, 0.0035, 0.002, "silver", n=5)
            b.sphere(p, V(0, y - 0.004, c.z), (0.020, 0.012, 0.020), "ice", 10, 7)
        elif key == "giant":
            for k, x in enumerate((-0.045, 0.0, 0.045)):
                q = Part()
                runes(q, -0.055, 0.055, 2, 0.0325, 0.046, "rune", key=k + 20)
                p.merge(q, V(x, c.y, c.z))
            for s in (-1, 1):
                b.cbox(p, V(0, c.y, c.z + 0.108 * s), (0.192, 0.068, 0.012), "bronze", ch=0.003)
        else:
            for s in (-1, 1):
                o = [(0, c.z - 0.02), (s * 0.05, c.z - 0.005), (s * 0.085, c.z + 0.06), (s * 0.055, c.z + 0.035), (s * 0.035, c.z + 0.055), (0, c.z + 0.02)]
                b.slab(p, o if s < 0 else o[::-1], lambda x, z: 0.007, "gilt", y0=y)
            b.sphere(p, V(0, y - 0.004, c.z), (0.019, 0.013, 0.024), "ruby", 10, 7)
            b.cyl(p, V(0, y, c.z - 0.02), V(0, y, c.z - 0.085), 0.006, 0.001, "gilt", n=6)
        return p

    # ------------------------------------------------------------ skjolde

    def shield(key, f):
        p = Part()
        if key == "orc":  # kantet bræddeskjold med jernbånd, pigge og stødtænder
            out = [(0.27, 0.30), (0.10, 0.36), (-0.10, 0.36), (-0.27, 0.30), (-0.33, 0.05), (-0.27, -0.24), (0.0, -0.44), (0.27, -0.24), (0.33, 0.05)]
            rim = b.outline_shield(p, out, 0.045, "redboards", "boards", paint=lambda x, z: "redboards" if abs(x) > 0.095 else "boards")
            b.edge_band(p, rim, 0.011, "iron")
            for z in (0.18, -0.13):
                b.tube(p, [V(x, -0.052 + 0.045 * 4 * x * x, z) for x in [-0.30 + 0.06 * i for i in range(11)]], [(0.006, 0.022)] * 11, "orcsteel", n=6)
                for x in (-0.24, -0.12, 0.12, 0.24):
                    b.sphere(p, V(x, -0.062 + 0.18 * x * x, z), 0.011, "iron", 8, 5)
            b.sphere(p, V(0, -0.060, 0.02), (0.085, 0.055, 0.085), "orcsteel", 24, 10, keep=lambda u: u.y < 0.1)
            spike(p, V(0, -0.11, 0.02), V(0, -1, 0), 0.022, 0.11, "orcsteel", n=9)
            for s in (-1, 1):
                b.tube(p, [V(0.20 * s, -0.045, -0.20), V(0.27 * s, -0.10, -0.16), V(0.30 * s, -0.13, -0.06), V(0.27 * s, -0.14, 0.03)], [0.020, 0.018, 0.012, 0.001], "bone", n=8)
        elif key == "rime":  # langt bladformet alfeskjold
            out = []
            for k in range(28):
                a = 2 * math.pi * k / 28 + math.pi / 2
                z = math.sin(a)
                w = 0.25 * (1 - 0.30 * max(0, -z) ** 1.5)
                out.append((math.cos(a) * w * (1 - 0.25 * max(0, z) ** 3), z * (0.50 if z > 0 else 0.56)))
            rim = b.outline_shield(p, out, 0.055, "frostboards", "paleash")
            b.edge_band(p, rim, 0.009, "silver")
            b.tube(p, [V(0, -0.056 - 0.012 * math.cos(z * 3), z) for z in [-0.50 + 0.098 * i for i in range(11)]], [(0.010, 0.008)] * 11, "silver", n=6)
            for s in (-1, 1):  # grene ud fra midterribben
                for z, L in ((0.20, 0.16), (0.02, 0.19), (-0.18, 0.15)):
                    b.tube(p, [V(0, -0.058, z), V(s * L * 0.5, -0.054, z + L * 0.35), V(s * L, -0.045, z + L * 0.95)], [0.0075, 0.006, 0.002], "silver", n=6)
            b.sphere(p, V(0, -0.066, 0.02), (0.042, 0.020, 0.058), "silver", 18, 10)
            b.crystal(p, V(0, -0.082, 0.02), 0.026, 0.085, "ice")
        elif key == "giant":  # tungt, ottekantet skjold med stenmidte og runekreds
            out = [(math.cos(math.pi / 8 + k * math.pi / 4) * 0.36, math.sin(math.pi / 8 + k * math.pi / 4) * 0.40) for k in range(8)]
            rim = b.outline_shield(p, out, 0.03, "giantsteel", "boards")
            b.edge_band(p, rim, 0.016, "bronze")
            b.torus(p, V(0, -0.048, 0), 0.20, 0.011, "bronze", axis=V(0, 1, 0), n=32, k=6)
            b.cyl(p, V(0, -0.035, 0), V(0, -0.075, 0), 0.135, 0.120, "stone", n=8, ref=V(1, 0, 0))
            for k in range(8):  # runer i kredsen
                a = k * math.pi / 4
                q = Part()
                runes(q, -0.03, 0.03, 1, 0.045, 0.060, "rune", key=k + 31)
                keep = len(q.verts) // 2
                for v in q.verts:
                    v.y = -abs(v.y)
                p.merge(q, V(math.cos(a) * 0.272, 0, math.sin(a) * 0.285))
            q = Part()
            runes(q, -0.05, 0.05, 1, 0.076, 0.13, "rune", key=77)
            for v in q.verts:
                v.y = -abs(v.y)
            p.merge(q)
        else:  # sort drageskjold med vingespidser og rubin
            out = [(0.0, 0.27), (-0.09, 0.33), (-0.18, 0.30), (-0.30, 0.43), (-0.285, 0.18), (-0.255, -0.05), (-0.17, -0.28), (0.0, -0.50),
                   (0.17, -0.28), (0.255, -0.05), (0.285, 0.18), (0.30, 0.43), (0.18, 0.30), (0.09, 0.33)]
            rim = b.outline_shield(p, out, 0.055, "blacksteel", "blackleather", paint=lambda x, z: "bloodpaint" if abs(x) < 0.17 - 0.1 * abs(z) else "blacksteel")
            b.edge_band(p, rim, 0.009, "gilt")
            b.tube(p, [V(0, -0.056, z) for z in (0.27, 0.10, -0.15, -0.48)], [(0.016, 0.012), (0.018, 0.014), (0.014, 0.012), 0.004], "gilt", n=7)
            for s in (-1, 1):
                for z0, x1, z1 in ((0.10, 0.24, 0.30), (0.03, 0.23, 0.10), (-0.05, 0.18, -0.12)):
                    b.tube(p, [V(0, -0.058, z0), V(s * x1 * 0.5, -0.054, (z0 + z1) / 2 + 0.03), V(s * x1, -0.038, z1)], [0.011, 0.008, 0.003], "gilt", n=6)
            b.sphere(p, V(0, -0.068, 0.07), (0.055, 0.022, 0.066), "gilt", 18, 10)
            b.sphere(p, V(0, -0.084, 0.07), (0.034, 0.018, 0.044), "ruby", 14, 8)
        b.shield_grip(p)
        return p

    # ------------------------------------------------------------ hovedtøj

    HC = b.HEAD_C

    def helm(key, f):
        """Pladehjelm."""
        p = Part()
        r = (0.114, 0.134, 0.130)
        rim = b.helm_shell(p, r, f["steel"], front=-0.005, back=0.06, peak={"orc": 0.0, "rime": 0.055, "giant": 0.0, "blood": 0.035}[key])
        b.band(p, [q + (q - V(HC.x, HC.y, q.z)).normalized() * 0.004 for q in rim], 0.010, f["trim"])
        for s in (-1, 1):  # kindplader
            b.cbox(p, V(0.104 * s, HC.y - 0.048, HC.z - 0.050), (0.014, 0.088, 0.110), f["steel"], ch=0.006)
        crest = [V(0, HC.y + math.cos(t) * r[1] * 1.02, HC.z + math.sin(t) * r[2] * 1.02 + {"rime": 0.05, "blood": 0.032}.get(key, 0.0) * max(0, math.sin(t)) ** 6) for t in [math.radians(d) for d in range(4, 177, 14)]]
        if key == "orc":
            b.tube(p, crest, [0.010] * len(crest), "iron", n=6)
            for q in crest[3:10:2]:
                spike(p, q, V(0, (q.y - HC.y), (q.z - HC.z)), 0.012, 0.055, "orcsteel", n=7)
            for s in (-1, 1):  # stødtænder op foran kinderne
                b.tube(p, [V(0.100 * s, HC.y - 0.075, HC.z - 0.085), V(0.115 * s, HC.y - 0.135, HC.z - 0.085), V(0.120 * s, HC.y - 0.145, HC.z - 0.03), V(0.100 * s, HC.y - 0.140, HC.z + 0.02)], [0.014, 0.013, 0.009, 0.001], "bone", n=8)
            b.cbox(p, V(0, HC.y - r[1] - 0.006, HC.z - 0.030), (0.026, 0.014, 0.085), "iron", ch=0.004)
        elif key == "rime":
            b.tube(p, crest, [(0.005, 0.012)] * len(crest), "silver", n=6)
            for s in (-1, 1):  # vinger af sølv
                for k in range(3):
                    z = HC.z + 0.055 - k * 0.030
                    b.tube(p, [V(0.108 * s, HC.y - 0.03 + k * 0.012, z), V(0.135 * s, HC.y + 0.05 + k * 0.012, z + 0.045), V(0.130 * s, HC.y + 0.135 - k * 0.012, z + 0.115 - k * 0.022)], [(0.006, 0.015), (0.005, 0.013), 0.001], "silver", n=6, ref=V(0, 0, 1))
            b.sphere(p, V(0, HC.y - r[1] - 0.002, HC.z + 0.030), (0.014, 0.009, 0.022), "ice", 10, 7)
            b.cbox(p, V(0, HC.y - r[1] - 0.006, HC.z - 0.030), (0.016, 0.010, 0.080), "silver", ch=0.003)
        elif key == "giant":
            b.tube(p, crest, [(0.016, 0.011)] * len(crest), "bronze", n=6)
            for s in (-1, 1):  # korte, tykke horn af sten
                b.tube(p, [V(0.100 * s, HC.y, HC.z + 0.060), V(0.165 * s, HC.y - 0.01, HC.z + 0.075), V(0.205 * s, HC.y - 0.025, HC.z + 0.130), V(0.200 * s, HC.y - 0.035, HC.z + 0.205)], [0.032, 0.028, 0.020, 0.003], "stone", n=9)
                b.torus(p, V(0.112 * s, HC.y, HC.z + 0.062), 0.032, 0.007, "bronze", axis=V(1, 0, 0.1), n=14, k=5)
            b.cbox(p, V(0, HC.y - r[1] - 0.006, HC.z - 0.030), (0.034, 0.016, 0.095), "bronze", ch=0.005)
            for k in range(-3, 4):  # runer i pandebåndet
                a = -math.pi / 2 + k * 0.24
                c = V(HC.x + math.cos(a) * r[0] * 1.02, HC.y + math.sin(a) * r[1] * 1.02, HC.z + 0.032)
                if k:
                    b.cyl(p, c - V(0, 0, 0.011), c + V(0, 0, 0.011), 0.0028, 0.0028, "rune", n=4)
        else:
            b.tube(p, crest, [(0.006, 0.010)] * len(crest), "gilt", n=6)
            for k in range(9):  # krone af takker
                a = -math.pi / 2 + (k - 4) * 0.42
                d = V(math.cos(a), math.sin(a), 0)
                c = V(HC.x + d.x * r[0] * 1.03, HC.y + d.y * r[1] * 1.03, HC.z + 0.012)
                spike(p, c, V(d.x * 0.30, d.y * 0.30, 1), 0.011, 0.115 if k == 4 else 0.085 - 0.006 * abs(k - 4), "blacksteel", n=6)
            b.sphere(p, V(0, HC.y - r[1] - 0.006, HC.z + 0.022), (0.016, 0.011, 0.020), "ruby", 12, 8)
            b.cbox(p, V(0, HC.y - r[1] - 0.006, HC.z - 0.032), (0.018, 0.012, 0.085), "blacksteel", ch=0.004)
        return p

    def hood(key, f):
        """Læderhue eller hætte til skygger og barbarer."""
        p = remap(b.leather_hood(), {"leather": f["hide"]})
        brow = HC.z + 0.085
        if key == "orc":  # ulvekranie på panden
            b.skull(p, V(0, HC.y - 0.085, brow + 0.055), 0.080, "bone")
        elif key == "rime":  # pelskant og krystal
            rim = [math.radians(-125 + k * 250 / 44) for k in range(45)]
            b.tube(p, [HC + V(math.sin(a) * 0.113, -0.050, math.cos(a) * 0.137) for a in rim],
                   [(0.020 + 0.005 * b.hashed(k, 3), 0.022 + 0.006 * b.hashed(k, 8)) for k in range(45)], "whitefur", n=10)
            b.crystal(p, V(0, HC.y - 0.082, brow + 0.045), 0.010, 0.04, "ice")
        elif key == "giant":  # bronzebånd med runer
            for s in (-1, 0, 1):
                pts = [HC + V(math.sin(a) * 0.118, -0.045 + 0.05 * abs(s) + s * 0.01, math.cos(a) * 0.150) for a in [math.radians(d) for d in range(-80, 81, 16)]]
                if s == 0:
                    b.tube(p, pts, [(0.013, 0.006)] * len(pts), "bronze", n=6)
            for s in (-1, 1):
                b.tube(p, [HC + V(0.095 * s, 0.0, 0.085), HC + V(0.150 * s, -0.01, 0.115), HC + V(0.165 * s, -0.03, 0.175)], [0.018, 0.013, 0.001], "bone", n=8)
            b.sphere(p, HC + V(0, -0.058, 0.150), (0.016, 0.010, 0.018), "rune", 10, 7)
        else:  # forgyldt halvmaske over panden
            pts = [HC + V(math.sin(a) * 0.116, -0.056, math.cos(a) * 0.139) for a in [math.radians(d) for d in range(-75, 76, 15)]]
            b.tube(p, pts, [(0.006, 0.011)] * len(pts), "gilt", n=6)
            for s in (-1, 1):
                spike(p, HC + V(0.045 * s, -0.060, 0.132), V(0.25 * s, -0.1, 1), 0.009, 0.060, "blacksteel", n=6)
            b.sphere(p, HC + V(0, -0.064, 0.142), (0.014, 0.010, 0.019), "ruby", 12, 8)
        return p

    def hat(key, f):
        """Hovedtøj til magikere og præster."""
        if key == "orc":  # shamanens krone af knogler og fjer over et bånd
            p = Part()
            band = [V(HC.x + math.cos(a) * 0.116, HC.y + math.sin(a) * 0.134, HC.z + 0.040 - 0.030 * max(0, math.sin(a))) for a in [2 * math.pi * i / 24 for i in range(24)]]
            b.band(p, band, 0.017, "leather", n=6)
            for k in range(11):
                a = -math.pi / 2 + (k - 5) * 0.50
                d = V(math.cos(a), math.sin(a), 0)
                c = V(HC.x + d.x * 0.122, HC.y + d.y * 0.140, HC.z + 0.045 - 0.030 * max(0, d.y))
                L = 0.14 - 0.010 * abs(k - 5)
                if k % 2:
                    b.bone_shape(p, c, c + V(d.x * 0.035, d.y * 0.035, L), 0.007, "bone")
                else:
                    b.tube(p, [c, c + V(d.x * 0.03, d.y * 0.03, L * 0.6), c + V(d.x * 0.075, d.y * 0.075, L * 1.25)], [(0.004, 0.006), (0.004, 0.020), 0.001], "redcloth", n=6, ref=V(d.x, d.y, 0))
            b.skull(p, V(0, HC.y - 0.150, HC.z + 0.060), 0.070, "bone", "ember")
            return p
        if key == "rime":  # diadem af sølv og is
            p = Part()
            band = [V(HC.x + math.cos(a) * 0.113, HC.y + math.sin(a) * 0.131, HC.z + 0.045 - 0.035 * max(0, math.sin(a))) for a in [2 * math.pi * i / 28 for i in range(28)]]
            b.band(p, band, 0.0075, "silver", n=6)
            for k in range(7):
                a = -math.pi / 2 + (k - 3) * 0.33
                d = V(math.cos(a), math.sin(a), 0)
                c = V(HC.x + d.x * 0.115, HC.y + d.y * 0.133, HC.z + 0.050)
                L = 0.115 - 0.018 * abs(k - 3)
                spike(p, c, V(d.x * 0.22, d.y * 0.22, 1), 0.0075, L, "silver", n=6)
                b.crystal(p, c + V(d.x * 0.012, d.y * 0.012, 0.020), 0.0095, 0.05, "ice")
            b.crystal(p, V(0, HC.y - 0.140, HC.z + 0.025), 0.011, 0.055, "ice")
            return p
        if key == "giant":  # bred hat af mosgrønt stof med runebånd
            p = remap(b.pointed_hat("mosscloth", "bronze", brim_r=0.24, height=0.30, bend=0.17), {})
            for k in range(5):
                a = -math.pi / 2 + (k - 2) * 0.42
                c = V(HC.x + math.cos(a) * 0.128, HC.y + math.sin(a) * 0.146, HC.z + 0.053)
                b.cyl(p, c - V(0, 0, 0.012), c + V(0, 0, 0.012), 0.0035, 0.0035, "rune", n=5)
            return p
        p = b.pointed_hat("bloodcloth", "gilt", brim_r=0.22, height=0.44, bend=0.10)
        for k in range(7):
            a = -math.pi / 2 + (k - 3) * 0.50
            d = V(math.cos(a), math.sin(a), 0)
            spike(p, V(HC.x + d.x * 0.124, HC.y + d.y * 0.142, HC.z + 0.050), V(d.x * 0.45, d.y * 0.45, 1), 0.008, 0.07, "gilt", n=6)
        b.sphere(p, V(0, HC.y - 0.150, HC.z + 0.056), (0.016, 0.011, 0.020), "ruby", 12, 8)
        return p

    def loft_stone(p, c, r, height):
        """Lille bautasten: firkantet, let skæv og smallere foroven."""
        rows = []
        for k, (t, w) in enumerate(((0.0, 0.85), (0.15, 1.0), (0.55, 0.94), (0.85, 0.80), (0.97, 0.52), (1.0, 0.25))):
            o = V(0.05 * r * math.sin(k * 2.1), 0, height * t)
            e = r * 0.22
            rx, ry = r * w, r * w * 0.72
            e = min(e, rx * 0.5, ry * 0.5)
            rows.append([c + o + V(x, y) for x, y in ((rx - e, -ry), (rx, -ry + e), (rx, ry - e), (rx - e, ry), (-rx + e, ry), (-rx, ry - e), (-rx, -ry + e), (-rx + e, -ry))])
        p.loft(rows, "stone", True, True)

    b.loft_stone = loft_stone

    types = {
        "sword": sword, "greatsword": greatsword, "spear": spear, "axe": axe, "axe_offhand": lambda k, f: axe(k, f, -1), "greataxe": greataxe,
        "knife": knife, "knife_offhand": lambda k, f: knife(k, f, True), "crossbow": crossbow, "bow": bow, "wand": wand, "scepter": scepter,
        "staff": staff, "spellbook": spellbook, "shield": shield, "helm": helm, "hood": hood, "hat": hat,
    }
    return {f"{key}_{name}": (lambda fn=fn, key=key, f=f: fn(key, f)) for key, f in FAMILIES.items() for name, fn in types.items()}

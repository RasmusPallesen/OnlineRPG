"""Bager kryptens stenflader: mur, brudt mur, gulv, hvælv og massiv sten (art/catacombs/textures).

Hver flade modelleres først som et fint højdekort på 4 mio. punkter: sten for sten med skæve kanter, hældning,
revner, afslag og manglende sten. Ud af det bages farve (med skygge i fugerne, snavs, fugt og mos), normalmap og
ruhed. Stenens egen struktur kommer fra Poly Haven-billederne i art/crypt/textures (CC0). Fladerne gentager sig
uden søm.

    python3 packages/client/scripts/blender/crypt_surfaces.py [mur gulv ...]     (kræver numpy, scipy, pillow)

Alle mål er i meter. Filerne skrives af scriptet; ret ikke i dem i hånden.
"""

import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(HERE, "..", "..", "art")
SRC = os.path.join(ART, "crypt", "textures")
OUT = os.path.join(ART, "catacombs", "textures")
N = 2048
# Fladens side i meter (build_crypt.py bruger de samme tal til UV).
PX = {"mur": 2048, "gulv": 2048, "brudt": 1024, "hvaelv": 1024, "blok": 1024}
SIZE = {"mur": 4.0, "brudt": 3.0, "gulv": 4.5, "hvaelv": 3.0, "blok": 2.0}


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def noise(rng, size, wave, octaves=5, rough=0.55):
    """Støj uden søm, filtreret i frekvensrummet. `wave`: den længste bølge i meter. Cirka -1..1."""
    f = np.fft.fftfreq(N, size / N)
    k = np.hypot(*np.meshgrid(f, f))
    out = np.zeros((N, N))
    for o in range(octaves):
        c = 2**o / wave
        band = np.exp(-(((k - c) / (0.45 * c)) ** 2))
        layer = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * band).real
        out += layer / layer.std() * rough**o
    return out / out.std() / 2.2


def sample(img, x, y, metres):
    """Et udsnit af et foto (1 k) i meter; gentager sig."""
    k = img.shape[0] / metres
    return np.stack([map_coordinates(img[..., c], [(y * k) % img.shape[0], (x * k) % img.shape[1]], order=1, mode="grid-wrap") for c in range(img.shape[2])], -1)


def photo(name):
    return np.asarray(Image.open(os.path.join(SRC, name)).convert("RGB"), np.float32) / 255


def courses(rng, size, heights, widths):
    """Skifter af sten. Giver stenenes nummer og afstanden til nærmeste kant som funktion af punktet."""
    rows = [0.0]
    while rows[-1] < size:
        rows.append(rows[-1] + rng.uniform(*heights))
    rows = np.array(rows) * size / rows[-1]
    stones = []
    for i in range(len(rows) - 1):
        cuts = [0.0]
        while cuts[-1] < size:
            cuts.append(cuts[-1] + rng.uniform(*widths) * (0.7 if rng.random() < 0.2 else 1))
        stones.append((np.array(cuts) * size / cuts[-1], rng.uniform(0, size)))

    def at(x, y):
        y, x = y % size, x % size
        row = np.clip(np.searchsorted(rows, y, "right") - 1, 0, len(rows) - 2)
        ident, edge = np.zeros(x.shape, int), np.zeros(x.shape)
        cx, cy = np.zeros(x.shape), (rows[row] + rows[row + 1]) / 2
        for i, (cuts, shift) in enumerate(stones):
            m = row == i
            u = (x[m] + shift) % size
            j = np.clip(np.searchsorted(cuts, u, "right") - 1, 0, len(cuts) - 2)
            ident[m] = i * 100 + j
            edge[m] = np.minimum(np.minimum(u - cuts[j], cuts[j + 1] - u), np.minimum(y[m] - rows[i], rows[i + 1] - y[m]))
            cx[m] = u - (cuts[j] + cuts[j + 1]) / 2
        return ident, edge, cx, y - cy

    return at


def cells(rng, size, step, squash=1.0):
    """Uregelmæssige sten: celler om spredte punkter."""
    n = max(3, round(size / step))
    gx, gy = np.meshgrid(np.arange(n), np.arange(n))
    pts = (np.stack([gx.ravel() + 0.5 * (gy.ravel() % 2), gy.ravel()], -1) + rng.uniform(-0.36, 0.36, (n * n, 2))) * size / n
    tiled = np.concatenate([pts + (i * size, j * size) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    tree = cKDTree(tiled)

    def at(x, y):
        p = np.stack([x % size, y % size], -1).reshape(-1, 2)
        d, k = tree.query(p, k=2, workers=-1)
        a, b = tiled[k[:, 0]], tiled[k[:, 1]]
        edge = ((b - a) * ((a + b) / 2 - p)).sum(-1) / np.linalg.norm(b - a, axis=-1)
        q = p - a
        return (k[:, 0] % len(pts)).reshape(x.shape), edge.reshape(x.shape), q[:, 0].reshape(x.shape), q[:, 1].reshape(x.shape)

    return at


def solid(x, y):
    """Én massiv sten uden fuger (søjler, ribber, brokker)."""
    return np.zeros(x.shape, int), np.ones(x.shape), np.zeros(x.shape), np.zeros(x.shape)


#   sten: inddelingen; fuge: halv bredde; dybde; rund: kantens afrunding; warp: kanternes skævhed;
#   mangler: andel der er faldet ud; hul: dybden der; hæld: stenenes hældning; revner: andel revnede
RECIPES = {
    "mur": dict(sten=lambda r, s: courses(r, s, (0.24, 0.42), (0.35, 0.85)), fuge=0.006, dybde=0.024, rund=0.034, warp=0.036, mangler=0.05, hul=0.10, haeld=0.05, revner=0.30, mos=0.25),
    "brudt": dict(sten=lambda r, s: cells(r, s, 0.27), fuge=0.004, dybde=0.075, rund=0.075, warp=0.055, mangler=0.16, hul=0.13, haeld=0.20, revner=0.25, mos=0.15),
    "gulv": dict(sten=lambda r, s: cells(r, s, 0.72), fuge=0.008, dybde=0.018, rund=0.022, warp=0.055, mangler=0.05, hul=0.045, haeld=0.022, revner=0.62, mos=0.3),
    "hvaelv": dict(sten=lambda r, s: courses(r, s, (0.15, 0.24), (0.3, 0.65)), fuge=0.005, dybde=0.022, rund=0.026, warp=0.028, mangler=0.07, hul=0.07, haeld=0.07, revner=0.2, mos=0.2),
    "blok": dict(sten=lambda r, s: solid, fuge=0.0, dybde=0.0, rund=0.02, warp=0.0, mangler=0.0, hul=0.0, haeld=0.0, revner=1.0, mos=0.12),
}


def bake(name):
    r, size = RECIPES[name], SIZE[name]
    rng = np.random.default_rng(sum(map(ord, name)) * 31)
    px = size / N
    axis = (np.arange(N) + 0.5) * px
    X, Y = np.meshgrid(axis, axis)
    # Kanterne er hugget i hånden: koordinaterne skubbes lidt, før stenene slås op.
    wx = noise(rng, size, 0.5, 4) * r["warp"] + noise(rng, size, 0.11, 4) * 0.005
    wy = noise(rng, size, 0.5, 4) * r["warp"] + noise(rng, size, 0.11, 4) * 0.005
    ident, edge, cx, cy = r["sten"](rng, size)(X + wx, Y + wy)
    count = ident.max() + 1
    per = lambda lo, hi: rng.uniform(lo, hi, count)[ident]

    big, mid, fine = noise(rng, size, 1.6, 4), noise(rng, size, 0.22, 5), noise(rng, size, 0.03, 4, 0.7)
    # Afslag langs kanterne: nogle steder er kanten gnavet langt ind i stenen.
    chip = smooth(0.25, 0.9, noise(rng, size, 0.16, 4)) * 0.05
    e = edge - r["fuge"] - chip * smooth(0.10, 0.0, edge)
    stone = smooth(0.0, r["rund"], e)
    height = -r["dybde"] * (1 - stone)
    height += stone * (per(-0.008, 0.008) + cx * per(-r["haeld"], r["haeld"]) + cy * per(-r["haeld"], r["haeld"]))
    height += stone * (mid * 0.0045 + fine * 0.0016)
    # Huggespor: korte, skrå striber, forskellige fra sten til sten.
    a = per(-0.9, 0.9)
    marks = np.sin((cx * np.cos(a) + cy * np.sin(a)) * 2 * np.pi / 0.028 + mid * 3) * smooth(0.1, 0.8, noise(rng, size, 0.3, 3))
    height += stone * marks * (0.0009 if name not in ("gulv", "blok") else 0.0)
    # Revner: niveaukurver i støj, kun gennem nogle af stenene.
    crack_line = np.abs(noise(rng, size, 0.9, 5, 0.6))
    cracked = per(0, 1) < r["revner"]
    crack = smooth(0.030, 0.0, crack_line) * cracked * stone
    height -= crack * 0.018
    # Sten, der er faldet ud, og hjørner, der er skallet af.
    gone = (per(0, 1) < r["mangler"]) * smooth(0.0, 0.03, edge - 0.008)
    height = height * (1 - gone) + gone * (-r["hul"] + mid * 0.02 + fine * 0.004)
    spall = smooth(0.55, 0.95, noise(rng, size, 0.45, 5, 0.65)) * stone * (1 - gone)
    height -= spall * (0.016 + fine * 0.003)
    # Mørtel og grus i fugerne.
    height += (1 - stone) * (1 - gone) * (fine * 0.004 + mid * 0.006)
    # Slidte trin: gulvet er poleret og lidt hult, hvor der er gået.
    worn = smooth(0.2, 1.0, big) if name == "gulv" else 0 * big

    # --- bagning
    blur = lambda m: gaussian_filter(height, m / px, mode="wrap")
    cavity = sum(np.clip((blur(m) - height) / d, -1, 1) * w for m, d, w in ((0.012, 0.010, 0.35), (0.04, 0.025, 0.4), (0.12, 0.06, 0.35)))
    ao = np.clip(1 - np.clip(cavity, 0, 1) * 0.95, 0.12, 1)
    rim = np.clip(-cavity * 1.6, 0, 1)

    # Stenens egen struktur: hver sten får sit eget udsnit af fotoet.
    rock = photo("rock_pitted_mossy_diff_1k.jpg")
    turn = per(0, 6.283)
    ux, uy = cx * np.cos(turn) - cy * np.sin(turn) + per(0, 9), cx * np.sin(turn) + cy * np.cos(turn) + per(0, 9)
    photo_m = 1.6
    if name == "blok":
        ux, uy, photo_m = X, Y, size
    grain = sample(rock, ux, uy, photo_m).mean(-1)
    grain = (grain - grain.mean()) / grain.std()
    rn = sample(photo("rock_pitted_mossy_nor_gl_1k.jpg"), ux, uy, photo_m) * 2 - 1
    # Grå kalksten med varme og kolde sten imellem.
    tones = np.array([[0.205, 0.188, 0.160], [0.188, 0.178, 0.158], [0.222, 0.196, 0.156], [0.172, 0.168, 0.155], [0.196, 0.174, 0.144]]) * (0.66 if name == "gulv" else 1)
    col = tones[rng.integers(0, len(tones), count)][ident] * per(0.80, 1.14)[..., None]
    col = col * (1 + grain * 0.20 + mid * 0.15 + fine * 0.08)[..., None]
    mix = lambda c, f, to: c * (1 - f[..., None]) + np.array(to) * f[..., None]
    col = mix(col, rim * 0.32 * stone, (0.29, 0.262, 0.21))
    col = mix(col, spall * 0.6, (0.245, 0.212, 0.162))
    col = mix(col, (1 - stone) * (1 - gone) * 0.8, (0.105, 0.090, 0.069))
    col = mix(col, gone * 0.9, (0.058, 0.047, 0.036))
    col = mix(col, crack * 0.8, (0.05, 0.043, 0.035))
    # Støv og sod lægger sig i store, skæve skjolder, der går på tværs af stenene.
    grime = smooth(-0.1, 1.0, noise(rng, size, 0.9, 6, 0.65))
    col = mix(col, grime * 0.42, (0.072, 0.064, 0.052))
    # Fugt trækker mørke skjolder, kalk løber hvidt ud af fugerne, og mosset gror, hvor det er vådt og dybt.
    damp = smooth(0.15, 1.1, big + mid * 0.3)
    col *= (1 - 0.42 * damp)[..., None]
    lime = smooth(0.75, 1.3, noise(rng, size, 0.7, 5)) * smooth(0.06, 0.0, edge) * (0.0 if name == "gulv" else 0.6)
    col = mix(col, lime, (0.30, 0.29, 0.255))
    moss = r["mos"] * smooth(0.1, 0.9, big) * smooth(0.0, 0.5, np.clip(cavity, 0, 1) + fine * 0.15)
    col = mix(col, np.clip(moss, 0, 1), (0.075, 0.092, 0.040))
    col = np.clip(col * (0.25 + 0.75 * ao)[..., None], 0.004, 1)

    gy, gx = np.gradient(np.pad(height, 1, mode="wrap"), px)
    nx, ny = -gx[1:-1, 1:-1], gy[1:-1, 1:-1]
    k = stone * (1 - gone)
    nx, ny = nx + rn[..., 0] * 0.35 * k, ny + rn[..., 1] * 0.35 * k
    # Meget stejle kanter dæmpes, så de ikke flimrer.
    steep = np.hypot(nx, ny)
    f = np.tanh(steep / 1.6) * 1.6 / np.maximum(steep, 1e-6)
    nrm = np.stack([nx * f, ny * f, np.ones_like(nx)], -1)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    rough = np.clip(0.90 + fine * 0.03 - 0.34 * damp - 0.14 * worn - 0.05 * rim, 0.38, 1)

    os.makedirs(OUT, exist_ok=True)
    srgb = np.where(col <= 0.0031308, col * 12.92, 1.055 * np.maximum(col, 1e-9) ** (1 / 2.4) - 0.055)
    to8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8)
    # Billedets første række er øverst (v = 1); højden er regnet med y opad.
    save = lambda a, kind, px, **kw: Image.fromarray(to8(a)[::-1]).resize((px, px), Image.LANCZOS).save(os.path.join(OUT, f"{name}_{kind}.jpg"), **kw)
    save(srgb, "diff", PX[name], quality=90)
    nrm[..., 1] *= -1
    save(nrm * 0.5 + 0.5, "nor", PX[name], quality=90, subsampling=0)
    save(rough, "rough", PX[name] // 2, quality=86)
    return name


if __name__ == "__main__":
    names = sys.argv[1:] or list(RECIPES)
    with ProcessPoolExecutor(2) as pool:
        for done in pool.map(bake, names):
            print(f"[flader] {done}: {SIZE[done]} m, {N} px", flush=True)

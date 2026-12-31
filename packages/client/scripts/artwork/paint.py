"""Maler et skærmbillede fra spillet om til et billede til startskærmen og indlæsningsskærmene (6.167).

    pip install numpy opencv-python-headless
    python3 paint.py <skærmbillede> <navn> [--glow 0.35] [--warm 0.1] [--light 1.0] [--crop x0,y0,x1,y1]

Skriver public/artwork/<navn>.webp (1920 x 1080). Et skærmbillede fås i spillet med fx
`?zone=wastes&at=80,30&view=42,9,270&time=18` i den realistiske stil, med #ui skjult.
Penselstrøgene er et generaliseret Kuwahara-filter: hvert punkt tager farven fra den roligste af otte
retninger, så flader samles i strøg, mens kanterne bliver skarpe.
"""
import argparse
from pathlib import Path

import cv2
import numpy as np

OUT = Path(__file__).resolve().parents[2] / "public" / "artwork"
SIZE = (1920, 1080)


def sectors(radius: int) -> list[np.ndarray]:
    y, x = np.mgrid[-radius : radius + 1, -radius : radius + 1].astype(np.float32)
    soft = np.exp(-(x * x + y * y) / (2 * (radius / 2) ** 2)) * (x * x + y * y <= radius * radius)
    kernels = []
    for i in range(8):
        a = np.arctan2(y, x) - i * np.pi / 4
        off = np.abs(np.arctan2(np.sin(a), np.cos(a)))
        k = soft * np.clip(1.3 - off / (np.pi / 6), 0, 1)
        k[radius, radius] = soft[radius, radius]
        kernels.append(k / k.sum())
    return kernels


def strokes(img: np.ndarray, radius: int, sharp: float = 8) -> np.ndarray:
    total, weights = np.zeros_like(img), np.zeros(img.shape[:2], np.float32)
    for k in sectors(radius):
        mean = cv2.filter2D(img, -1, k, borderType=cv2.BORDER_REFLECT)
        var = np.maximum(cv2.filter2D(img * img, -1, k, borderType=cv2.BORDER_REFLECT) - mean * mean, 0).sum(2)
        w = 1 / (1 + (np.sqrt(var) * 60) ** sharp)
        total += mean * w[..., None]
        weights += w
    return total / np.maximum(weights, 1e-9)[..., None]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("source")
    p.add_argument("name")
    p.add_argument("--glow", type=float, default=0.35)
    p.add_argument("--warm", type=float, default=0.0)
    p.add_argument("--light", type=float, default=1.0)
    p.add_argument("--crop", help="udsnittet som andele af billedet: x0,y0,x1,y1")
    a = p.parse_args()

    img = cv2.imread(a.source).astype(np.float32) / 255
    h, w = img.shape[:2]
    if a.crop:
        x0, y0, x1, y1 = (float(v) for v in a.crop.split(","))
        img = img[int(y0 * h) : int(y1 * h), int(x0 * w) : int(x1 * w)]
        h, w = img.shape[:2]
    # Midten i billedets format, så intet strækkes.
    want = SIZE[0] / SIZE[1]
    cw, ch = min(w, int(h * want)), min(h, int(w / want))
    img = img[(h - ch) // 2 : (h + ch) // 2, (w - cw) // 2 : (w + cw) // 2]
    img = np.clip(cv2.resize(img, SIZE, interpolation=cv2.INTER_LANCZOS4), 0, 1)

    # Brede strøg først, derefter de fine, hvor der er noget at se på.
    broad, fine = strokes(img, 11), strokes(img, 5)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    detail = cv2.GaussianBlur(np.abs(gray - cv2.GaussianBlur(gray, (0, 0), 6)), (0, 0), 8)
    mix = np.clip(detail / 0.05, 0, 1)[..., None]
    out = broad * (1 - mix) + fine * mix

    # Lyset flyder ud over kanterne, og farverne samles: kølige skygger og varme lys.
    bright = np.clip(out - 0.55, 0, 1)
    out = 1 - (1 - np.clip(out, 0, 1)) * (1 - a.glow * np.clip(cv2.GaussianBlur(bright, (0, 0), 40) * 1.6, 0, 1))
    out = np.clip(out * a.light, 0, 1)
    out = out * out * (3 - 2 * out) * 0.45 + out * 0.55
    lum = out.mean(2, keepdims=True)
    tint = np.array([-1.0, 0.0, 1.0], np.float32)
    out = out + tint * (a.warm * lum - 0.03 * (1 - lum) * (lum > 0.02))
    # Et svagt lærred, så store, rolige flader ikke ser glatte ud.
    rng = np.random.default_rng(7)
    noise = rng.normal(0, 1, (SIZE[1], SIZE[0])).astype(np.float32)
    weave = cv2.GaussianBlur(noise, (0, 0), sigmaX=2.2, sigmaY=0.6) + cv2.GaussianBlur(noise, (0, 0), sigmaX=0.6, sigmaY=2.2)
    out = out * (1 + 0.03 * weave[..., None])
    yy, xx = np.mgrid[-1 : 1 : SIZE[1] * 1j, -1 : 1 : SIZE[0] * 1j]
    out = out * (1 - 0.32 * np.clip((xx**2 + yy**2) / 2, 0, 1) ** 1.5)[..., None]

    OUT.mkdir(parents=True, exist_ok=True)
    file = OUT / f"{a.name}.webp"
    cv2.imwrite(str(file), (np.clip(out, 0, 1) * 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 82])
    print(f"{file} ({file.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()

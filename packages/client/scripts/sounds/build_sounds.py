"""Bygger spillets naturlyde og fodtrin: public/sounds/*.mp3 og src/engine/soundFiles.ts.

Kilderne er CC0-optagelser i art/sounds (se KILDER.md dér). Cikader, græshopper, gøg, spætte, lærke, kronhjort og
isens sang er syntetiseret her. Kor (frøer, insekter, fugle) sættes sammen af mange enkelte dyr på hver sin plads
og regnes cirkulært, så løkken er sømløs. Alle lyde får samme oplevede styrke; spillet bestemmer, hvor højt de er.

    python3 packages/client/scripts/sounds/build_sounds.py        (kræver numpy, scipy og ffmpeg)
"""
import json, subprocess, sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from scipy.signal import butter, sosfilt, sosfiltfilt, fftconvolve, resample

SR = 44100
ROOT = Path(__file__).resolve().parents[2]
SRC, OUT = ROOT / "art/sounds", ROOT / "public/sounds"
TAIL = 0.5   # så meget af begyndelsen gentages efter en løkke (se soundscape.ts)
GAP = 0.12   # stilhed mellem udgaverne i en fil
TARGET, PEAK = 0.1, 0.8


def load(name, stereo=False):
    path = next(SRC.glob(name + ".*"))
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "f32le", "-ac", "2" if stereo else "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.float32).astype(float)
    return x.reshape(-1, 2) if stereo else x


def band(x, lo=None, hi=None, order=4):
    if lo: x = sosfiltfilt(butter(order, lo, "high", fs=SR, output="sos"), x, axis=0)
    if hi: x = sosfiltfilt(butter(order, hi, "low", fs=SR, output="sos"), x, axis=0)
    return x


def fade(x, a=0.02, b=0.05):
    x = x.copy(); na, nb = max(1, int(a * SR)), max(1, int(b * SR))
    x[:na] *= np.linspace(0, 1, na) ** 2; x[-nb:] *= np.linspace(1, 0, nb) ** 2
    return x


def cut(x, a, b, fa=0.02, fb=0.08): return fade(x[int(a * SR):int(b * SR)], fa, fb)
def pitch(x, k): return resample(x, max(8, int(len(x) / k)))
def db(v): return 10 ** (v / 20)


def loud(x, win=0.4):
    """Den højeste oplevede styrke (A-vægtet) over `win` sekunder."""
    m = x if x.ndim > 1 else x[:, None]
    n = m.shape[0] + 2 * SR
    f = np.fft.rfftfreq(n, 1 / SR) ** 2
    a = 12194**2 * f**2 / ((f + 20.6**2) * np.sqrt((f + 107.7**2) * (f + 737.9**2)) * (f + 12194**2)) * 1.2589
    y = np.fft.irfft(np.fft.rfft(m, n, axis=0) * a[:, None], n, axis=0)
    p = np.concatenate([[0], np.cumsum((y**2).mean(1))]); w = int(win * SR)
    return float(np.sqrt((p[w:] - p[:-w]).max() / w))


def even(x, target=TARGET):
    x = x * (target / max(loud(x), 1e-9))
    top = np.abs(x).max()
    return x * min(1, PEAK / top)


def air(x, rng, seconds=1.6, wet=0.5, dull=3500):
    """Afstand og rum: skovens efterklang og luftens dæmpning af de lyse toner."""
    n = int(seconds * SR); t = np.arange(n) / SR
    ir = rng.normal(size=n) * np.exp(-t * 5.5 / seconds) * np.minimum(1, t / 0.02)
    ir = band(ir, 200, dull); ir /= np.sqrt((ir**2).sum())
    dry = np.concatenate([band(x, None, dull * 1.6, 2), np.zeros(n)])
    dry[: len(x) + n - 1] += wet * fftconvolve(x, ir)
    return fade(dry, 0.005, 0.3)


class Ring:
    """En cirkulær stereolyd: det, der går ud over enden, fortsætter forfra."""
    def __init__(self, seconds): self.n = int(seconds * SR); self.x = np.zeros((self.n, 2))
    def add(self, clip, at, pan=0.0, gain=1.0):
        a = (pan + 1) * np.pi / 4
        idx = (int(at * SR) + np.arange(len(clip))) % self.n
        np.add.at(self.x, idx, clip[:, None] * gain * np.array([np.cos(a), np.sin(a)]))
    def bed(self, x, gain=1.0, over=3.0):
        """Lægger en optagelse ind, med enden tonet over i begyndelsen."""
        k = int(over * SR); y = x[: self.n + k].copy(); r = np.sqrt(np.linspace(0, 1, k))[:, None]
        y[:k] = y[:k] * r + y[self.n:self.n + k] * r[::-1]
        self.x += y[: self.n] * gain


# ---------------------------------------------------------------- løkker

def loop_birds(rng):
    r = Ring(48)
    r.bed(band(load("birds_kvgarlic", True), 1700), 1.0)
    f = band(load("forest-1"), 1500); f = f / loud(f) * loud(r.x)
    for at, pan, g in [(4, -.8, .5), (21, .7, .45), (35, -.2, .3)]: r.add(fade(f, 1.5, 2), at, pan, g)
    return r.x


def loop_crickets(rng):
    r = Ring(36)
    # Hver fårekylling synger i sin egen takt og tonehøjde; de fjerne er dæmpede.
    voices = [even(band(load(f"crickets-{k}"), 1800)) for k in (1, 2, 4)]
    for i in range(9):
        v = voices[i % 3]; far = rng.uniform(0, 1)
        c = fade(band(pitch(v, rng.uniform(.88, 1.08)), None, 11000 - 5500 * far, 2), .8, 1.2)
        at, pan, g = rng.uniform(0, 36), rng.uniform(-.95, .95), db(-4 - 12 * far)
        for k in range(3): r.add(c, at + k * 36 / 3 * rng.uniform(.94, 1.06), pan, g * rng.uniform(.6, 1))
    return r.x


def pulses(rng, n, rate, centre, decay, jitter=0.08):
    """Vingernes klik: en række dæmpede svingninger. `rate` er klik pr. sekund over tid."""
    phase = np.cumsum(rate) / SR
    hits = np.flatnonzero(np.diff(np.floor(phase)) > 0)
    x = np.zeros(n); x[np.clip(hits + rng.normal(0, jitter * SR / rate.mean(), len(hits)).astype(int), 0, n - 1)] = rng.uniform(.6, 1, len(hits))
    t = np.arange(int(decay * 8 * SR)) / SR
    ring = np.exp(-t / decay) * (np.sin(2 * np.pi * centre * t) + .5 * np.sin(2 * np.pi * centre * 1.27 * t + 1) + .3 * np.sin(2 * np.pi * centre * .81 * t))
    return fftconvolve(x, ring)[:n]


def cicada(rng, seconds):
    """En cikade: raslen, der strammes op til en jævn summen, holder og falder hen igen."""
    n = int(seconds * SR); t = np.arange(n) / SR; u = t / seconds
    rate = (150 + 60 * np.clip(u * 5, 0, 1) - 50 * np.clip((u - .8) * 5, 0, 1)) * rng.uniform(.9, 1.1)
    x = pulses(rng, n, rate, rng.uniform(4600, 6800), .0011)
    throb = 1 - .55 * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(7 + 9 * np.clip(u * 4, 0, 1)) / SR)) * (1 - .6 * np.clip(u * 4 - .5, 0, 1))
    swell = np.clip(u * 4, 0, 1) ** 1.5 * np.clip((1 - u) * 5, 0, 1) ** 1.2
    return x * throb * swell


def loop_cicadas(rng):
    r = Ring(40)
    for i in range(15):
        far = rng.uniform(0, 1); c = even(cicada(rng, rng.uniform(7, 14)))
        r.add(band(c, 2500, 13000 - 6500 * far, 2), i * 40 / 15 + rng.uniform(-1, 1), rng.uniform(-.95, .95), db(-3 - 13 * far))
    return r.x


def loop_grasshoppers(rng):
    r = Ring(32)
    for i in range(42):
        # Markgræshoppen: korte vers af "sr-sr-sr", der tager til i styrke.
        s = rng.uniform(1.0, 2.4); n = int(s * SR); t = np.arange(n) / SR
        k = rng.uniform(11, 19); saw = (t * k) % 1
        c = band(rng.normal(size=n), rng.uniform(4500, 6000), 13500, 2) * np.clip(saw * 3, 0, 1) * (1 - saw) ** .6 * (t / s) ** .7
        far = rng.uniform(0, 1)
        r.add(fade(band(even(c), None, 13000 - 5000 * far, 2), .05, .06), rng.uniform(0, 32), rng.uniform(-.95, .95), db(-6 - 12 * far))
    return r.x


def loop_frogs(rng):
    r = Ring(36)
    croaks = [even(fade(band(load(f"frog-{k}"), 250), .01, .05)) for k in (1, 2, 4)]
    for i in range(13):
        # Hver frø har sin stemme og sin plads i sivene og kvækker i omgange, så koret bølger.
        voice = pitch(croaks[i % 3], rng.uniform(.78, 1.25)); far = rng.uniform(0, 1); pan = rng.uniform(-.95, .95)
        c = band(voice, None, 9000 - 6500 * far, 2); at = rng.uniform(0, 36)
        for bout in range(rng.integers(2, 4)):
            for k in range(rng.integers(2, 6)):
                r.add(c, at, pan, db(-3 - 14 * far) * rng.uniform(.6, 1)); at += len(c) / SR + rng.uniform(.15, .7)
            at += rng.uniform(3, 9)
    return r.x


def loop_bees(rng):
    r = Ring(30)
    hums = [even(cut(band(load("bee-3"), 110, 5000), .3, 2.3, .5, .6)), even(cut(band(load("bee-1"), 110, 5000), 1.9, 3.0, .3, .3))]
    for i in range(44):
        far = rng.uniform(0, 1); c = pitch(hums[rng.random() < .3], rng.uniform(.8, 1.45))
        r.add(band(c, None, 5000 - 3200 * far, 2), rng.uniform(0, 30), rng.uniform(-.95, .95), db(-5 - 13 * far))
    return r.x


# ---------------------------------------------------------------- enkelte kald: (navn, udgaver)

def calls_songbird(rng):
    out = [cut(band(load(f"bird-{k}"), 1900), a, b, .08, .2) for k, a, b in [(1, .3, 2.1), (1, 2.1, 3.7), (2, .1, 2.0), (2, 3.5, 5.0), (3, .1, 2.6), (4, .0, 1.7), (5, .0, 2.7)]]
    return [air(x, rng, .9, .25, 9000) for x in out]


def calls_owl(rng):
    return [air(band(load(f"owl-{k}"), 180, 2500), rng, 2.2, .45, 2200) for k in (1, 2, 3)]
def calls_wolf(rng): return [air(fade(band(load(f"wolf_howl-{k}"), 200, 2500), .3, .6), rng, 3, .8, 1800) for k in (1, 2)]
def calls_rooster(rng): return [air(band(load(f"rooster-{k}"), 300, 5000), rng, 1.6, .4, 3000) for k in (1, 2)]


def calls_crow(rng):
    c = band(load("crow-1"), 350, 6500); out = []
    for k, n, gap in [(.95, 3, .75), (.82, 2, .95), (1.02, 4, .62)]:
        v = pitch(c, k); x = np.zeros(int((n * gap + 1) * SR))
        for i in range(n):
            at = int((i * gap + rng.uniform(0, .08)) * SR); w = v * rng.uniform(.7, 1); x[at:at + len(w)] += w[: len(x) - at]
        out.append(air(x, rng, 1.4, .35, 4000))
    return out


def calls_duck(rng):
    d2, d3 = band(load("duck-2"), 350, 7000), band(load("duck-3"), 350, 7000)
    return [air(x, rng, .9, .2, 6000) for x in (cut(d2, .15, 1.6), cut(d2, 2.6, 4.75), cut(d3, .02, .6))]


def calls_frog(rng):
    return [air(np.concatenate([fade(band(load(f"frog-{k}"), 250, 7000), .01, .04), np.zeros(int(.25 * SR))] * n), rng, .7, .15, 6000) for k, n in [(1, 2), (2, 1), (3, 1), (4, 3)]]


def calls_bee(rng):
    """En humlebi, der flyver forbi: lyden stiger, passerer og falder i tone."""
    out = []
    for name, a, b, k in [("bee-3", .2, 2.4, .85), ("bee-2", .3, 3.1, .9), ("bee-3", .2, 2.4, .7)]:
        x = pitch(band(load(name), 100, 4500), k)[: int(3.2 * SR)]; n = len(x); u = np.linspace(-1, 1, n)
        warp = np.cumsum(1 - .06 * np.tanh(u * 4)); x = np.interp(warp / warp[-1] * (n - 1), np.arange(n), x)
        out.append(fade(x * np.exp(-(u * 2) ** 2), .1, .2))
    return out


def calls_rustle(rng):
    """Et dyr i krattet: løv, der rasler, en kvist, der knækker, og en fugl, der letter."""
    l1, l3, tw, wing = (band(load(k), 500, 9000) for k in ("leaves-1", "leaves-3", "twig_snap-1", "wing_flap-2"))
    a = even(fade(l1, .1, .3)); b = even(fade(l3, .1, .3)); t = even(fade(tw, .01, .2)); w = even(fade(wing, .05, .2))
    c = np.zeros(max(len(b), len(t) + SR // 3)); c[: len(b)] += .7 * b; c[SR // 3: SR // 3 + len(t)] += .8 * t
    return [air(x, rng, .7, .2, 6000) for x in (a, c, w)]


def calls_plop(rng):
    return [air(fade(band(load(k), 150, 6000), .005, .2), rng, 1, .3, 4000) for k in ("splash-1", "splash-2")]


def tone(freq, amp): return np.sin(2 * np.pi * np.cumsum(freq) / SR) * amp


def calls_cuckoo(rng):
    out = []
    for n, k in [(5, 1), (8, .97), (3, 1.03)]:
        x = np.zeros(int((n * 1.32 + .5) * SR))
        for i in range(n):
            for at, f0, f1, d in [(0, 690, 655, .17), (.33, 545, 530, .26)]:
                m = int(d * SR); u = np.linspace(0, 1, m); env = np.sin(np.pi * u ** .6) ** 1.2
                f = k * (f0 + (f1 - f0) * u); v = tone(f, env) + tone(2 * f, .1 * env) + tone(3 * f, .03 * env) + .02 * band(rng.normal(size=m), 400, 2500) * env
                j = int((.05 + i * 1.32 + at) * SR); x[j:j + m] += v
        out.append(air(x, rng, 2, .6, 2500))
    return out


def calls_woodpecker(rng):
    out = []
    for n, f in [(13, 1150), (17, 980), (11, 1400)]:
        x = np.zeros(int(1.2 * SR)); at = .02; t = np.arange(int(.05 * SR)) / SR
        for i in range(n):
            u = i / n; hit = sum(a * np.exp(-t / d) * np.sin(2 * np.pi * f * m * t) for a, d, m in [(1, .009, 1), (.6, .006, 1.62), (.4, .012, .55), (.3, .003, 2.9)])
            j = int(at * SR); x[j:j + len(t)] += hit * np.sin(np.pi * (u * .8 + .15)) * rng.uniform(.85, 1); at += .058 - .02 * u
        out.append(air(x, rng, 1.8, .7, 3000))
    return out


def calls_lark(rng):
    """Lærken over markerne: en lang, sprudlende sang af korte triller."""
    out = []
    for seconds in (11, 9):
        x = np.zeros(int((seconds + .3) * SR)); at = .05
        while at < seconds:
            f0, f1, d = rng.uniform(2700, 4800), rng.uniform(2700, 5400), rng.uniform(.035, .1)
            for _ in range(rng.integers(2, 8)):
                m = int(d * SR); u = np.linspace(0, 1, m); f = f0 + (f1 - f0) * u + rng.uniform(100, 500) * np.sin(np.pi * u * rng.integers(1, 4))
                j = int(at * SR)
                if j + m < len(x): x[j:j + m] += tone(f, np.sin(np.pi * u) ** 1.3) * rng.uniform(.5, 1)
                at += d + rng.uniform(.008, .03)
            at += rng.uniform(0, .06)
        out.append(air(fade(x, .8, 1.2), rng, 1.2, .3, 7000))
    return out


def calls_stag(rng):
    """Kronhjortens brøl i brunsten: en dyb, hæs stemme gennem et langt svælg, set på lang afstand."""
    out = []
    for main, grunts in [(2.4, 2), (3.0, 0), (1.7, 3)]:
        x = np.zeros(int((main + grunts * .75 + .5) * SR)); at = .02
        for d, g in [(main, 1)] + [(.42, .6)] * grunts:
            m = int(d * SR); u = np.linspace(0, 1, m)
            f = (85 + 62 * np.sin(np.pi * u ** .7)) * (1 + .025 * band(rng.normal(size=m), None, 14, 2) / .02)
            ph = np.cumsum(f) / SR; glottis = (1 - (ph % 1)) ** 2 - 1 / 3
            rough = 1 + .5 * np.sin(np.pi * ph)
            v = (glottis * rough + .25 * band(rng.normal(size=m), 150, 2500)) * np.sin(np.pi * u ** .8) ** .7
            y = sum(a * sosfilt(butter(2, [c / 1.16, c * 1.16], "band", fs=SR, output="sos"), v) for c, a in [(260, 1), (520, .9), (980, .55), (1650, .25)])
            j = int(at * SR); x[j:j + m] += g * y; at += d + .3
        out.append(air(x, rng, 2.8, .8, 1500))
    return out


def calls_ice(rng):
    """Isen synger: en revne løber gennem søen, og de lyse toner når frem før de dybe."""
    out = []
    for top, d, deep in [(2600, .55, 70), (1900, .8, 58), (3200, .4, 85)]:
        n = int(1.8 * SR); t = np.arange(n) / SR
        x = sum(g * np.concatenate([np.zeros(int(lag * SR)), tone(deep * 1.6 + top * np.exp(-t / (d * .16)), np.exp(-t / d) * np.minimum(1, t / .002))])[:n] for lag, g in [(0, 1), (.09, .45), (.21, .3), (.4, .15)])
        out.append(air(x + .6 * tone(np.full(n, deep), np.exp(-t / .6)), rng, 3, .8, 2600))
    return out


# ---------------------------------------------------------------- fodtrin: fem udgaver af hvert underlag

def grains(rng, name, seconds, lo, hi):
    """Et stykke af en optagelse af løv, formet som et tryk og et slip."""
    x = band(load(name), lo, hi); n = int(seconds * SR); at = rng.integers(0, max(1, len(x) - n)); y = x[at:at + n]; u = np.linspace(0, 1, len(y))
    return y / max(loud(y, .1), 1e-6) * (np.exp(-((u - .18) / .13) ** 2) + .5 * np.exp(-((u - .55) / .2) ** 2))


def step(rng, parts, seconds=.42):
    x = np.zeros(int(seconds * SR))
    for y, g, at in parts:
        y = y / max(loud(y, .1), 1e-6) * g; j = int(at * SR); y = y[: len(x) - j]; x[j:j + len(y)] += y
    # Uden de allerdybeste toner, som ellers bliver til bump i store højttalere.
    return fade(band(x, 70, None, 2), .002, .12)


LEAVES = ["leaves-1", "leaves-3", "leaves-4", "leaves-5"]
def steps(rng, surface):
    out = []
    for i in range(5):
        soft = band(load(f"footstep_carpet_00{i}"), 60, 1800); boot = band(load(f"footstep0{i * 2}"), 60, 5000)[: int(.3 * SR)]
        leaf = LEAVES[rng.integers(4)]
        out.append({
            "grass": lambda: step(rng, [(soft, .8, 0), (grains(rng, leaf, .3, 900, 6500), .55, .01)]),
            "leaves": lambda: step(rng, [(soft, .55, 0), (grains(rng, leaf, .36, 700, 9000), 1, .01), (grains(rng, LEAVES[rng.integers(4)], .2, 1500, 9000), .5, .13)]),
            "dirt": lambda: step(rng, [(soft, .7, 0), (band(boot, None, 2600), .7, 0)]),
            "stone": lambda: step(rng, [(load(f"footstep_concrete_00{i}"), .8, 0), (band(boot, 400, 5000), .6, .004)]),
            "wood": lambda: step(rng, [(load(f"footstep_wood_00{i}"), 1, 0), (soft, .4, .03)]),
            "snow": lambda: step(rng, [(band(pitch(load(f"footstep_snow_00{i}"), .88), 150, 7000), 1, 0), (soft, .3, 0)]),
            "water": lambda: step(rng, [(pitch(cut(band(load("splash-2"), 200, 7000), .015 * i, .34 + .015 * i, .015, .18), 1.12 - .06 * i), 1, 0), (soft, .3, 0)]),
        }[surface]())
    return out


LOOPS = {k[5:]: v for k, v in globals().items() if k.startswith("loop_")}
CALLS = {k[6:]: v for k, v in globals().items() if k.startswith("calls_")}
STEPS = ["grass", "leaves", "dirt", "stone", "wood", "snow", "water"]


def write(name, x, rate):
    x = x if x.ndim > 1 else x[:, None]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-", "-map_metadata", "-1", "-b:a", rate, OUT / f"{name}.mp3"], input=x.astype(np.float32).tobytes(), check=True)


def build(job):
    kind, name = job
    rng = np.random.default_rng(sum(map(ord, name)) * 7919)
    if kind == "loop":
        x = even(LOOPS[name](rng), TARGET); n = int(TAIL * SR)
        write(name, np.concatenate([x, x[:n]]), "96k")
        return name, {"loop": round(len(x) / SR, 3)}
    clips = [even(c) for c in (CALLS[name](rng) if kind == "call" else steps(rng, name))]
    file = name if kind == "call" else f"step_{name}"
    cuts, parts, at = [], [], 0.0
    for c in clips:
        cuts.append([round(at, 3), round(len(c) / SR, 3)]); parts += [c, np.zeros(int(GAP * SR))]; at += len(c) / SR + int(GAP * SR) / SR
    write(file, np.concatenate(parts), "64k" if kind == "call" else "80k")
    return file, {"cuts": cuts}


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [("loop", k) for k in LOOPS] + [("call", k) for k in CALLS] + [("step", k) for k in STEPS]
    with Pool() as p: made = dict(p.map(build, jobs, chunksize=1))
    loops = {k: v["loop"] for k, v in made.items() if "loop" in v}; cuts = {k: v["cuts"] for k, v in made.items() if "cuts" in v}
    body = ["// Skrevet af packages/client/scripts/sounds/build_sounds.py: ret ikke i hånden.", "", "/** Løkkerne i public/sounds og deres længde (s). Filen fortsætter lidt ind i begyndelsen igen. */", "export const LOOPS = {"]
    body += [f"  {k}: {v}," for k, v in loops.items()] + ["} as const;", "", "/** Kald og fodtrin: hver fil har flere udgaver, [start, længde] i sekunder. */", "export const CUTS = {"]
    body += [f"  {k}: {json.dumps(v)}," for k, v in cuts.items()] + ["} as const satisfies Record<string, ReadonlyArray<readonly [start: number, length: number]>>;", ""]
    (ROOT / "src/engine/soundFiles.ts").write_text("\n".join(body))

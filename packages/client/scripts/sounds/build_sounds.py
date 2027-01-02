"""Bygger spillets naturlyde, fodtrin og vejr: public/sounds/*.mp3 og src/engine/soundFiles.ts.

Kilderne er skabt med ElevenLabs (se art/sounds/KILDER.md). Repoet er offentligt, og vilkårene tillader ikke, at de rå
optagelser deles enkeltvis, så de ligger uden for git: i mappen ELEVENLABS_KILDER eller art/sounds/kilder. Her bliver
de klippet, renset for sus og gjort sømløse. Alle lyde får samme oplevede styrke; spillet bestemmer, hvor højt de er.

    ELEVENLABS_KILDER=<mappe> python3 packages/client/scripts/sounds/build_sounds.py        (kræver numpy, scipy og ffmpeg)
"""
import json, os, subprocess
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from scipy.ndimage import maximum_filter1d, uniform_filter, uniform_filter1d
from scipy.signal import butter, sosfiltfilt, fftconvolve, istft, stft

SR = 44100
ROOT = Path(__file__).resolve().parents[2]
SRC, OUT = Path(os.environ.get("ELEVENLABS_KILDER", ROOT / "art/sounds/kilder")), ROOT / "public/sounds"
TAIL = 0.5   # så meget af begyndelsen gentages efter en løkke (se soundscape.ts)
GAP = 0.12   # stilhed mellem udgaverne i en fil
TARGET, PEAK = 0.1, 0.8


def load(name, stereo=False):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", SRC / f"{name}.wav", "-f", "f32le", "-ac", "2" if stereo else "1", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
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


# ---------------------------------------------------------------- klip

def level(x, win=.012):
    """Styrken over tid i dB under det højeste sted."""
    e = np.sqrt(np.maximum(0, uniform_filter1d(x**2, max(3, int(win * SR))))); return 20 * np.log10(e / max(e.max(), 1e-9) + 1e-6)


def begin(x, floor=-24, lead=.004):
    """Fjerner stilheden før anslaget."""
    return x[max(0, int(np.argmax(level(x) > floor)) - int(lead * SR)):]


def finish(x, floor=-38, tail=.03):
    """Fjerner den uhørlige hale."""
    keep = np.flatnonzero(level(x) > floor); return x[: min(len(x), keep[-1] + int(tail * SR))]


def parts(x, floor=-20, gap=.12, least=.06):
    """Deler en optagelse med flere enkelte lyde ved pauserne."""
    on = np.flatnonzero(level(x, .02) > floor); cuts = np.flatnonzero(np.diff(on) > gap * SR)
    out = []
    for a, b in zip(np.concatenate([[on[0]], on[cuts + 1]]), np.concatenate([on[cuts], [on[-1]]])):
        if b - a >= least * SR: out.append(x[max(0, a - int(.006 * SR)): b + int(.08 * SR)])
    return out


def cap(x, seconds, b=None):
    """Højst så lang; enden tones ud."""
    x = x[: int(seconds * SR)]; return fade(x, .002, min(b or .25, len(x) / SR * .4))


def hush(x, floor=-30, depth=.12):
    """Dæmper suset i pauserne: under `floor` skrues der ned til `depth`."""
    g = np.clip((level(x, .03) - floor + 8) / 8, 0, 1); g = maximum_filter1d(g, int(.09 * SR))
    return x * (depth + (1 - depth) * uniform_filter1d(g, int(.05 * SR)))


def clean(x, strength=1.6, least=.18):
    """Trækker det jævne sus ud af en optagelse, frekvens for frekvens."""
    if x.ndim > 1: return np.stack([clean(c, strength, least) for c in x.T], 1)
    _, _, S = stft(x, SR, nperseg=2048, noverlap=1536); m = np.abs(S)
    quiet = np.percentile(m, 20, axis=1, keepdims=True); g = np.clip(1 - (strength * quiet / np.maximum(m, 1e-9)) ** 2, least, 1)
    return istft(S * uniform_filter(g, (3, 3)), SR, nperseg=2048, noverlap=1536)[1][: len(x)]


def steady(x, win=.5, most=8):
    """Udjævner styrken over tid, så en flade hverken svulmer eller dør hen."""
    p = uniform_filter1d((x**2).mean(1) if x.ndim > 1 else x**2, int(win * SR)); g = np.sqrt(p.max() / np.maximum(p, 1e-12))
    g = np.minimum(g, most); return x * (g[:, None] if x.ndim > 1 else g)


def seamless(x, seconds, over=.4):
    """Gør en flade til en løkke: enden tones over i begyndelsen."""
    n, k = int(seconds * SR), int(over * SR); y = x[: n + k].copy(); r = np.sqrt(np.linspace(0, 1, k))
    if y.ndim > 1: r = r[:, None]
    y[:k] = y[:k] * r + y[n:n + k] * r[::-1]
    return y[:n]


def tame(x, share=99.3):
    """Runder de højeste knald af, så resten af lyden kan høres."""
    top = np.percentile(np.abs(x), share); return np.tanh(x / top) * top


def ring(x, over=2.0): return seamless(x, len(x) / SR - over - .01, over)


# ---------------------------------------------------------------- løkker: naturen og vejret

def layered(*takes):
    """To optagelser oven på hinanden, forskudt, så gentagelsen ikke høres."""
    n = min(len(t) for t in takes); return sum(np.roll(t[:n], i * n // len(takes), 0) for i, t in enumerate(takes))


NATURE = {
    "birds": lambda: layered(*(even(ring(steady(clean(band(load(f"loop.birds2-{k}", True), 900)), 1.5, 5))) for k in (1, 2))),
    "crickets": lambda: ring(steady(clean(band(load("loop.crickets-2", True), 2200)), 2, 4)),
    "cicadas": lambda: ring(steady(band(load("loop.cicadas-2", True), 1800), 2, 2.5)),
    "grasshoppers": lambda: ring(steady(band(load("loop.grasshoppers2-2", True), 2500), 2, 3)),
    "frogs": lambda: ring(clean(band(load("loop.frogs-2", True), 220))),
    "bees": lambda: ring(steady(band(load("loop.bees-1", True), 110, 6000), 2, 3)),
}
WEATHER = {
    "rain": lambda: ring(band(load("loop.rain-2", True), 180)),
    "downpour": lambda: ring(band(load("loop.downpour-1", True), 70)),
    "wind": lambda: ring(steady(band(load("loop.wind-2", True), 60), 3, 3)),
    "blizzard": lambda: ring(steady(band(load("loop.blizzard-2", True), 80), 3, 3)),
    "river": lambda: ring(band(load("loop.river-2", True), 120)),
    "surf": lambda: ring(steady(band(load("loop.surf-2", True), 60), 5, 1.8)),
    "foliage": lambda: ring(band(load("loop.foliage-2", True), 300)),
    # Lejrbålet (fireAudio.ts): knitren er få høje knald over en svag susen.
    "campfire": lambda: ring(tame(band(load("loop.campfire-1", True), 70))),
}


# ---------------------------------------------------------------- enkelte kald: hver giver flere udgaver

def calls(name, ks, lo, hi=None, floor=-30, end=None, far=None):
    """Kald uden stilhed og sus. `far` er (sekunder, styrke, dumphed) for efterklangen af det fjerne."""
    def make(rng):
        out = []
        for i, k in enumerate(ks):
            x = band(load(f"call.{name}-{k}"), lo, hi); x = finish(hush(begin(x[: int((end[i] if end else 99) * SR)], floor + 4), floor), floor - 6)
            x = fade(x, .01, min(.25, len(x) / SR / 4)); out.append(air(x, rng, *far) if far else x)
        return out
    return make


def gate(k):
    """En tung port: rumlen af træet og de samme hængsler som en dør, blot langsommere og dybere."""
    rumble = cap(clean(begin(band(load(f"door.gate-{k}"), 60, 5000), -10)), 1.15, .3)
    hinge = begin(band(load(f"door.creak-{k}"), 180), -16); at = np.arange(0, len(hinge) - 1, .6)
    hinge = cap(np.interp(at, np.arange(len(hinge)), hinge), 1.15, .3); n = min(len(rumble), len(hinge))
    return even(rumble)[:n] + .8 * even(hinge)[:n]


CALLS = {
    "songbird": calls("songbird", (1, 2, 3, 4), 1500, None, -26, None, (.9, .25, 9000)),
    "owl": calls("owl", (1, 2, 3), 180, 3000, -26, None, (2.2, .35, 2200)),
    "wolf": calls("wolf", (1, 2, 3), 180, 3000, -30, None, (3, .5, 2000)),
    "rooster": calls("rooster", (1, 2), 300, 7000, -28, None, (1.6, .3, 3500)),
    "crow": calls("crow", (1, 2, 3), 350, 7000, -22, None, (1.4, .3, 4500)),
    "duck": calls("duck", (1, 2, 3), 350, 7500, -20, None, (.9, .2, 6000)),
    "frog": calls("frog", (1, 2, 3, 4), 200, 7500, -26, None, (.7, .12, 6500)),
    "bee": calls("bee", (1, 2, 3), 100, 5000, -34),
    # Raslen er ét knæk og en svag hale; knækket holdes nede, så halen kan høres.
    "rustle": lambda rng: [fade(finish(steady(begin(band(load(f"call.rustle-{k}"), 350, 9500), -34), .12, 6), -30), .02, .2) for k in (1, 2, 3)],
    "plop": calls("plop", (1, 2, 3), 120, 7000, -28, None, (1, .2, 4500)),
    "cuckoo": calls("cuckoo", (1, 2, 3), 380, 2600, -20, (3.4, 4.2, 1.8), (2, .5, 2500)),
    "woodpecker": calls("woodpecker", (1, 2, 3), 250, 7000, -26, None, (1.8, .4, 3500)),
    "lark": calls("lark", (1, 2), 1700, None, -30, None, (1.2, .25, 8000)),
    "stag": calls("stag", (1, 2, 3), 70, 3500, -28, None, (2.8, .5, 1800)),
    "ice": calls("ice", (1, 2, 3), 80, 9000, -34, None, (3, .5, 3500)),
    # Døre og porte (doorAudio.ts) og orkernes trommer (warDrums.ts)
    "door_gate": lambda rng: [gate(k) for k in (1, 2, 3, 4)],
    "door_boards": lambda rng: [cap(hush(begin(band(load(f"door.creak-{k}"), 180), -16), -34), 1.1, .25) for k in (1, 2, 3, 4)],
    "door_latch": lambda rng: [cap(finish(begin(band(load(f"door.latch-{k}"), 90), -18)), .4) for k in (1, 2, 3, 4)],
    "slam_gate": lambda rng: [cap(finish(begin(band(load(f"door.gate_slam-{k}"), 40), -12), -44), 1.1, .3) for k in (1, 2, 3, 4)],
    "slam_boards": lambda rng: [cap(finish(begin(band(load(f"door.boards_slam-{k}"), 60), -12), -44), .7) for k in (1, 2, 3, 4)],
    "war_drum": lambda rng: [cap(begin(band(load(f"drum.war-{k}"), 32), -12), 1.7, .5) for k in (1, 3, 4)],
    # Lejrbålet: brænde på, og et monster tramper i det (fireAudio.ts)
    "fire_flare": lambda rng: [cap(begin(band(load(f"fire.flare-{k}"), 60), -20), 2.4, .8) for k in (1, 2)],
    "fire_stamp": lambda rng: [cap(begin(band(load(f"fire.stamp-{k}"), 45), -18), 1.4, .5) for k in (1, 2)],
    # Vejret og møllen (weatherAudio.ts)
    "thunder_near": calls("thunder_near", (1, 2, 3), 32, None, -50),
    "thunder_far": calls("thunder_far", (1, 2, 3), 32, None, -40),
    "mill": lambda rng: [cap(begin(band(load(f"call.mill-{k}")[int(a * SR):], 50, 3500), -14), .8) for k, a in ((1, .15), (2, .2), (3, .2), (4, .1))],
    "drip": lambda rng: [cap(p, .22) for k in (1, 2) for p in parts(band(load(f"call.drip-{k}"), 300), -14, .1, .015)],
}


# ---------------------------------------------------------------- fodtrin: de seks reneste trin på hvert underlag

STEPS = {"grass": 120, "leaves": 200, "dirt": 90, "stone": 80, "wood": 70, "snow": 120, "water": 150}


def steps(surface):
    found = []
    for k in (1, 2):
        x = band(load(f"step.{surface}-{k}"), STEPS[surface])
        # Et trin er hæl og tå; de holdes sammen.
        for p in parts(x, -17, .16, .05):
            p = begin(p, -16, .004)
            if len(p) > .1 * SR: found.append((abs(len(p) / SR - .3) + .3 * k, cap(hush(p, -26, .05), .46, .16)))
    return [p for _, p in sorted(found, key=lambda f: f[0])[:6]]


def write(name, x, rate):
    x = x if x.ndim > 1 else x[:, None]
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", str(x.shape[1]), "-i", "-", "-map_metadata", "-1", "-b:a", rate, OUT / f"{name}.mp3"], input=x.astype(np.float32).tobytes(), check=True)


def build(job):
    kind, name = job
    rng = np.random.default_rng(sum(map(ord, name)) * 7919)
    if kind in ("loop", "weather"):
        x = even((NATURE if kind == "loop" else WEATHER)[name](), TARGET); n = int(TAIL * SR)
        write(name, np.concatenate([x, x[:n]]), "96k")
        return kind, name, round(len(x) / SR, 3)
    clips = [even(c) for c in (CALLS[name](rng) if kind == "call" else steps(name))]
    file = name if kind == "call" else f"step_{name}"
    cuts, bits, at = [], [], 0.0
    for c in clips:
        cuts.append([round(at, 3), round(len(c) / SR, 3)]); bits += [c, np.zeros(int(GAP * SR))]; at += len(c) / SR + int(GAP * SR) / SR
    write(file, np.concatenate(bits), "64k" if kind == "call" else "80k")
    return "cut", file, cuts


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = [("loop", k) for k in NATURE] + [("weather", k) for k in WEATHER] + [("call", k) for k in CALLS] + [("step", k) for k in STEPS]
    with Pool() as p: made = p.map(build, jobs, chunksize=1)
    of = lambda kind: {name: v for k, name, v in made if k == kind}
    body = ["// Skrevet af packages/client/scripts/sounds/build_sounds.py: ret ikke i hånden.", "", "/** Naturens løkker i public/sounds og deres længde (s). Filen fortsætter lidt ind i begyndelsen igen. */", "export const LOOPS = {"]
    body += [f"  {k}: {v}," for k, v in of("loop").items()] + ["} as const;", "", "/** Vejrets og stedets løkker (weatherAudio.ts), lavet på samme måde. */", "export const WEATHER_LOOPS = {"]
    body += [f"  {k}: {v}," for k, v in of("weather").items()] + ["} as const;", "", "/** Kald, vejr og fodtrin: hver fil har flere udgaver, [start, længde] i sekunder. */", "export const CUTS = {"]
    body += [f"  {k}: {json.dumps(v)}," for k, v in of("cut").items()] + ["} as const satisfies Record<string, ReadonlyArray<readonly [start: number, length: number]>>;", ""]
    (ROOT / "src/engine/soundFiles.ts").write_text("\n".join(body))

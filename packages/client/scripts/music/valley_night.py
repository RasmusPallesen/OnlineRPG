"""Dalens nattetema: 18 lange septimakkorder i d-mol, spillet af et syntetiseret strygerensemble.

Hver tone spilles af flere "musikere" med eget vibrato, egen stemning, eget anslag og lidt buestøj. Hver gruppe
farves af instrumentkroppens resonanser. Alt regnes cirkulært, så løkken er sømløs. Ingen samples, altså ingen licens.

    python3 packages/client/scripts/music/valley_night.py nat.wav        (kræver numpy)
    ffmpeg -i nat.wav -b:a 128k packages/client/public/music/valley_night.mp3
"""
import sys, wave
from multiprocessing import Pool
import numpy as np

SR, BAR = 44100, 10.0
# (akkord, bas, fire midterstemmer, melodi) som MIDI-toner
SONG = [
    ("Dm9", 38, (53, 57, 60, 64), 69), ("Bbmaj7", 34, (50, 53, 57, 62), 74), ("Gm9", 43, (53, 58, 62, 65), 69),
    ("Am7", 33, (52, 55, 60, 64), 67), ("Fmaj7", 41, (52, 57, 60, 64), 72), ("Bbmaj7", 34, (53, 57, 62, 65), 69),
    ("Gm7", 43, (50, 58, 62, 65), 70), ("Em7b5", 40, (55, 58, 62, 64), 67), ("A7sus4", 33, (55, 57, 62, 64), 69),
    ("Dm9", 38, (53, 57, 60, 64), 72), ("Fmaj7/A", 33, (52, 57, 60, 65), 76), ("Bbmaj9", 34, (53, 57, 60, 62), 74),
    ("Gm9", 43, (53, 57, 58, 62), 70), ("Am7", 33, (52, 55, 60, 64), 72), ("Bbmaj7", 34, (50, 57, 62, 65), 69),
    ("Gm7", 43, (53, 58, 62, 65), 67), ("A7sus4", 33, (52, 55, 62, 64), 69), ("Dm7", 38, (53, 57, 60, 62), 65),
]
N = int(SR * BAR * len(SONG))
FR = np.fft.rfftfreq(N, 1 / SR)
TAB = 4096

# gruppe: musikere, styrke, bredde, placering, vibrato i cent, anslag, udløb, buestøj, klangfylde, kropsresonanser (Hz, dB, bredde)
CELLO = [(105, 4, .5), (210, 5, .45), (420, 3, .5), (900, -4, .6), (1900, 2, .5)]
VIOLA = [(230, 4, .4), (380, 4, .4), (700, 2, .4), (1300, -4, .5), (2300, 3, .5)]
VIOLIN = [(290, 4, .35), (470, 4, .35), (880, 2, .4), (1500, -4, .4), (2700, 4, .45)]
GROUPS = {
    "bas": (4, .23, .25, .15, 5, 2.6, 4.0, .010, .55, CELLO),
    "celli": (5, .16, .4, .4, 9, 3.0, 4.2, .014, .7, CELLO),
    "bratscher": (6, .17, .5, .15, 10, 3.2, 4.4, .015, .75, VIOLA),
    "violiner": (7, .165, .6, -.4, 11, 3.4, 4.6, .014, .7, VIOLIN),
    "melodi": (3, .205, .25, -.1, 14, 2.2, 3.6, .018, 1.0, VIOLIN),
}

def table(f, slope, cutoff):
    """En bølgeform uden aliasering: savtak (som en strøget streng) med dæmpede overtoner."""
    h = np.arange(1, max(2, int(9000 / f)))
    amp = h ** -slope / (1 + (h * f / cutoff) ** 2)
    ph = 2 * np.pi * np.arange(TAB + 1) / TAB
    return (amp[:, None] * np.sin(h[:, None] * ph)).sum(0).astype(np.float32)

def notes(group):
    for i, (_, bass, mid, mel) in enumerate(SONG):
        at = i * BAR
        if group == "bas": yield bass, at - 1, BAR, 1
        elif group == "celli":
            yield bass + 12, at - 1, BAR, .8
            yield mid[0], at - 1.4, BAR, 1
        elif group == "bratscher":
            yield mid[1], at - 1.2, BAR, 1
            yield mid[2], at - .8, BAR - .4, 1
        elif group == "violiner":
            yield mid[3], at - .5, BAR - .6, 1
            yield mid[2] + 12, at + .5, BAR - 2, .28  # et tyndt, højt lag som månelys
        else: yield mel, at + 1.5, BAR - 2.6, 1

def body(res):
    x = np.log2(np.maximum(FR, 20))
    return 10 ** (sum(g * np.exp(-((x - np.log2(f)) / w) ** 2) for f, g, w in res) / 20)

def render(group):
    players, vol, width, place, cents, att, rel, bow, full, res = GROUPS[group]
    rng = np.random.default_rng(sum(map(ord, group)))
    bus = np.zeros((2, N))
    noise = np.zeros((2, N))
    for midi, start, length, part in notes(group):
        f = 440 * 2 ** ((midi - 69) / 12)
        dark, bright = table(f, 1.25, 700 * full + f), table(f, 1.0, 2600 * full + f)
        for p in range(players):
            s0 = start + rng.uniform(-.35, .35)
            L = length + rng.uniform(-.3, .3)
            n = int(SR * (L + rel)); t = np.arange(n) / SR
            up, down = np.clip(t / (att * rng.uniform(.85, 1.2)), 0, 1), np.clip((t - L) / rel, 0, 1)
            env = np.sin(np.pi / 2 * up) ** 2 * np.cos(np.pi / 2 * down) ** 2
            swell = .72 + .28 * np.sin(np.pi * np.clip(t / (L + rel * .5), 0, 1)) ** 2
            # Vibratoet vokser frem efter anslaget; stemningen driver langsomt.
            rate, a, b = rng.uniform(4.7, 5.7), rng.uniform(0, 6.3), rng.uniform(0, 6.3)
            vib = cents * rng.uniform(.7, 1.2) * np.clip((t - .8) / 2.2, 0, 1)
            drift = rng.normal(0, 3.5) + 2.5 * np.sin(2 * np.pi * rng.uniform(.07, .19) * t + b)
            c = drift + vib * np.sin(2 * np.pi * rate * t + a + .6 * np.sin(2 * np.pi * .31 * t + b))
            phase = np.cumsum(f * 2 ** (c / 1200)) / SR + rng.uniform()
            pos = (phase % 1) * TAB
            k = pos.astype(np.int32); fr = (pos - k).astype(np.float32)
            mix = (env * swell) ** 1.6
            osc = lambda tb: tb[k] * (1 - fr) + tb[k + 1] * fr
            s = osc(dark) * (1 - mix) + osc(bright) * mix
            # Buen: ujævnt tryk og en hvisken af støj, der følger strengen.
            press = 1 + .05 * np.sin(2 * np.pi * rng.uniform(.4, .9) * t + a) + .035 * np.sin(2 * np.pi * rate * t + b)
            amp = env * swell * press * vol * part / players ** .7
            pan = np.clip(place + width * (2 * (p + .5) / players - 1), -1, 1)
            g = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
            i0 = int(s0 * SR) % N
            w = rng.standard_normal(n) * (.6 + .4 * np.abs(s)) * amp * bow * 6
            for ch in (0, 1):
                for sig, dst in ((s * amp * g[ch], bus), (w * g[ch], noise)):
                    m = min(n, N - i0)
                    dst[ch, i0:i0 + m] += sig[:m]
                    if m < n: dst[ch, :n - m] += sig[m:]
    H = body(res) * (FR > 28)
    B = (FR / 900) ** 1.5 / (1 + (FR / 900) ** 3) / (1 + (FR / 5200) ** 4)
    return np.array([np.fft.irfft(np.fft.rfft(bus[c]) * H + np.fft.rfft(noise[c]) * B, N) for c in (0, 1)])

def hall(dry):
    """En stor, varm sal: få tidlige kast og en hale, hvor de høje toner dør først. Halen foldes rundt i løkken."""
    rng = np.random.default_rng(11)
    m = int(8 * SR); t = np.arange(m) / SR; f = np.fft.rfftfreq(m, 1 / SR)
    wet = np.zeros_like(dry)
    for ch in (0, 1):
        ir = np.zeros(m)
        for lo, hi, rt in ((60, 250, 5.2), (250, 900, 5.6), (900, 2500, 4.0), (2500, 7000, 2.1)):
            band = np.fft.irfft(np.fft.rfft(rng.standard_normal(m)) * ((f >= lo) & (f < hi)), m)
            ir += band * np.exp(-6.9 * t / rt) * {60: .8, 250: 1, 900: .7, 2500: .4}[lo]
        ir *= np.clip((t - .025) / .06, 0, 1)
        ir /= np.sqrt((ir ** 2).sum())
        for d, g in zip(rng.uniform(.012, .075, 7), rng.uniform(.05, .16, 7)): ir[int(d * SR)] += g * rng.choice((-1, 1))
        full = np.zeros(N); full[:m] = ir
        wet[ch] = np.fft.irfft(np.fft.rfft(.8 * dry[ch] + .2 * dry[1 - ch]) * np.fft.rfft(full), N)
    return wet

if __name__ == "__main__":
    with Pool(min(5, len(GROUPS))) as pool:
        parts = dict(zip(GROUPS, pool.map(render, GROUPS)))
    for k, v in parts.items(): print(f"{k:10s} rms {20 * np.log10(v.std()):.1f} dB")
    dry = sum(parts.values())
    x = dry + .62 * hall(dry)
    x *= .75 / np.abs(x).max()
    print("spring i sømmen", np.abs(x[:, 0] - x[:, -1]).max(), "| største spring ellers", np.abs(np.diff(x)).max(), "| rms dB", 20 * np.log10(x.std()))
    with wave.open(sys.argv[1], "wb") as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x.T * 32767).astype("<i2").tobytes())

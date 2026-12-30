"""Kampmusikken: to stykker (kamp og boss) i d-mol, hvert i to lag, der går i takt og lægges oven på hinanden.

Det lave lag er trommer, en dyb strygefigur og et liggende bas-leje. Det høje lag er messing, violiner, kor og de
store trommer. Spillet skruer op for det høje, når kampen bliver farlig (src/engine/battleMusic.ts). Alt regnes ud
her uden samples, altså uden licens, og cirkulært, så løkken er sømløs. Bossens melodi begynder med de samme fire
toner som Dalens nattetema (valley_night.py).

    python3 packages/client/scripts/music/battle.py packages/client/public/music        (kræver numpy og ffmpeg)

Hver fil har PAD sekunder af løkkens ende foran og af dens begyndelse bagefter, så mp3-formatets egne huller ikke
rammer sømmen. Løkkens længde står i LOOPS i battleMusic.ts.
"""
import os, subprocess, sys, tempfile, wave
from multiprocessing import Pool
import numpy as np

SR, PAD = 44100, 0.25
RNG = np.random.default_rng
hz = lambda m: 440 * 2 ** ((m - 69) / 12)

# Akkorder pr. takt: (bastone, fire toner i midten)
DM, BB, C, GM, F, A, EB, CM = (38, (62, 65, 69, 74)), (34, (62, 65, 70, 74)), (36, (60, 64, 67, 72)), (43, (62, 67, 70, 74)), (41, (60, 65, 69, 72)), (33, (61, 64, 69, 73)), (39, (63, 67, 70, 75)), (36, (60, 63, 67, 72))
PIECES = {
    "battle": dict(bpm=104, beats=4, bars=[DM, DM, BB, C, DM, DM, GM, A, DM, F, C, BB, GM, BB, A, A]),
    "boss": dict(bpm=126, beats=6, bars=[DM, DM, EB, DM, GM, DM, EB, A, DM, BB, CM, DM, GM, EB, A, A]),
}


class Track:
    """En løkke i stereo; alt, der stikker ud over enden, begynder forfra."""

    def __init__(self, name):
        p = PIECES[name]
        self.bars, self.beats, self.beat = p["bars"], p["beats"], 60 / p["bpm"]
        self.bar = self.beat * self.beats
        self.n = int(round(SR * self.bar * len(self.bars)))
        self.x = np.zeros((2, self.n))

    def add(self, s, at, gain, pan=0.0):
        i, left = int(at * SR) % self.n, 0
        g = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
        while left < len(s):
            m = min(len(s) - left, self.n - i)
            for ch in (0, 1): self.x[ch, i:i + m] += s[left:left + m] * gain * g[ch]
            left += m; i = 0


def tone(f, dur, amp, vib=0.0, rate=5.2, seed=0):
    """Overtoner med egen styrke over tid: amp(h, t) -> array."""
    rng = RNG(seed)
    t = np.arange(int(dur * SR)) / SR
    ph = 2 * np.pi * np.cumsum(f * 2 ** (vib * np.clip((t - .25) / .5, 0, 1) * np.sin(2 * np.pi * rate * t + rng.uniform(0, 6)) / 1200)) / SR
    out = np.zeros(len(t))
    for h in range(1, max(2, min(26, int(9000 / f)))): out += amp(h, t) * np.sin(h * ph + rng.uniform(0, 6))
    return out


def spiccato(m, seed, hard=1.0):
    """Et kort, bidende buestrøg."""
    f = hz(m)
    s = tone(f, .42, lambda h, t: h ** -1.05 * np.exp(-t * (7 + 1.4 * h)) * np.clip(t / .012, 0, 1) * (1 if h < 4 else hard), seed=seed)
    t = np.arange(len(s)) / SR
    return s + .12 * hard * np.diff(RNG(seed).standard_normal(len(s)), prepend=0) * np.exp(-t * 60)


def ensemble(make, m, seed, players=3, cents=7):
    rng = RNG(seed)
    parts = [make(m + rng.normal(0, cents) / 100, seed * 7 + p) for p in range(players)]
    n = max(map(len, parts)) + int(.02 * SR)
    out = np.zeros(n)
    for p in parts:
        d = int(rng.uniform(0, .014) * SR); out[d:d + len(p)] += p
    return out / players ** .7


def swell(t, dur, att, rel):
    return np.sin(np.pi / 2 * np.clip(t / att, 0, 1)) ** 2 * np.cos(np.pi / 2 * np.clip((t - dur) / rel, 0, 1)) ** 2


def strings(m, dur, seed, att=.5, bright=1.0, tremolo=0.0):
    f = hz(m)
    s = tone(f, dur + .6, lambda h, t: h ** -1.15 / (1 + (h * f / (2600 * bright)) ** 2), vib=11, seed=seed)
    t = np.arange(len(s)) / SR
    trem = 1 - tremolo * (.5 + .5 * np.cos(2 * np.pi * 11.5 * t + seed)) if tremolo else 1
    return s * swell(t, dur, att, .6) * trem


def brass(m, dur, seed, att=.07, force=1.0):
    """Messing: jo højere styrke, jo flere overtoner."""
    f = hz(m)
    def amp(h, t):
        e = swell(t, dur, att, .28) * (.72 + .28 * np.exp(-t * 3.5)) * force
        return h ** -.55 * np.maximum(e, 1e-4) ** (1 + .22 * h) / (1 + (h * f / 3000) ** 4)
    return tone(f, dur + .28, amp, vib=6, rate=4.8, seed=seed)


def choir(m, dur, seed):
    """Åbne vokaler: overtonerne farves af mundens resonanser."""
    f = hz(m)
    form = lambda q: sum(g * np.exp(-((q - c) / w) ** 2) for c, w, g in ((640, 160, 1), (1080, 190, .55), (2600, 380, .16))) + .06
    s = tone(f, dur + .7, lambda h, t: h ** -.5 * form(h * f), vib=17, rate=5.0 + (seed % 5) * .12, seed=seed)
    t = np.arange(len(s)) / SR
    return s * swell(t, dur, .35, .7)


def drum(low, high, decay, skin, seed, dur=1.6):
    t = np.arange(int(dur * SR)) / SR
    ph = 2 * np.pi * np.cumsum(low + (high - low) * np.exp(-t * 26)) / SR
    noise = RNG(seed).standard_normal(len(t))
    body = np.convolve(noise, np.ones(24) / 24, "same")
    s = np.sin(ph) * np.exp(-t * decay) + .5 * np.sin(1.59 * ph) * np.exp(-t * decay * 1.5) + .25 * np.sin(2.14 * ph) * np.exp(-t * decay * 2.2)
    return np.tanh(1.5 * (s + skin * 2.2 * body * np.exp(-t * 34) + skin * .25 * noise * np.exp(-t * 110))) * np.clip((dur - t) / .2, 0, 1)


def metal(seed):
    """Et slag på en ambolt."""
    t = np.arange(int(1.4 * SR)) / SR
    return sum(np.sin(2 * np.pi * f * t + i) * np.exp(-t * (3 + i * 1.6)) / (i + 1.3) for i, f in enumerate((523, 1187, 1621, 2744, 3911, 5230))) * np.clip(t / .002, 0, 1)


TAIKO = [drum(74, 165, 6.5, 1.1, 1), drum(70, 155, 7.0, 1.2, 2)]
TOM = [drum(88, 170, 8, .6, 3, .8), drum(104, 200, 9, .6, 4, .8), drum(74, 150, 7, .6, 5, .9)]
STICK = [drum(210, 420, 30, .9, 6, .25), drum(230, 460, 34, .9, 7, .25)]
BOOM = drum(46, 96, 2.4, .7, 8, 2.8)


def battle_low(T):
    e = T.beat / 2
    for b, (bass, mid) in enumerate(T.bars):
        at = b * T.bar
        # Den dybe figur: 3+3+2 ottendedele, med kvinten og oktaven som afsæt.
        for i, up in enumerate((0, 0, 0, 7, 0, 0, 12, 7)):
            acc = 1.0 if i in (0, 3, 6) else .55
            T.add(ensemble(spiccato, bass + 12 + up, b * 8 + i, 3), at + i * e, .30 * acc, -.25)
            if i in (0, 3, 6): T.add(ensemble(spiccato, bass + up, 900 + b * 8 + i, 2), at + i * e, .34, .15)
        T.add(strings(bass, T.bar, 40 + b, .4, .35), at - .05, .16)
        T.add(strings(mid[0], T.bar, 80 + b, .9, .5), at - .1, .055, .35)
        T.add(strings(mid[2], T.bar, 120 + b, .9, .5), at - .1, .045, -.35)
        for i, g in ((0, .62), (3, .34), (6, .42)): T.add(TAIKO[i % 2], at + i * e, .55 * g, -.1)
        if b % 4 == 3:
            for i, g in ((5, .2), (6, .26), (7, .34)): T.add(TOM[i % 3], at + i * e, g, .3)


def battle_high(T):
    e = T.beat / 2
    for b, (bass, mid) in enumerate(T.bars):
        at = b * T.bar
        for i in range(16):  # sekstendedele i violinerne
            note = mid[(0, 1, 2, 1, 3, 2, 1, 2)[i % 8]]
            T.add(ensemble(spiccato, note + 12, 2000 + b * 16 + i, 3, 9), at + i * e / 2, .14 * (1 if i % 4 == 0 else .62), .4)
        for i, d in ((0, 2.6), (3, 2.6), (6, 1.7)):
            for k, m in enumerate((bass + 12, mid[0], mid[2])): T.add(brass(m, d * e * .8, 300 + b * 9 + i + k, .04, .8), at + i * e, .10, (-.4, 0, .4)[k])
        for i, g in ((0, .9), (3, .5), (6, .7), (7, .35)): T.add(TAIKO[(b + i) % 2], at + i * e, .55 * g, .1)
        for i in range(16):
            if i % 2 or i % 16 in (4, 12): T.add(STICK[i % 2], at + i * e / 2, .10 if i % 4 else .17, .5)
        if b % 2 == 1:
            for i, g in ((12, .24), (13, .28), (14, .34), (15, .42)): T.add(TOM[i % 3], at + i * e / 2, g, -.35)
        if b % 8 == 0: T.add(BOOM, at, .5)
    # Hornene: et signal, der stiger, og et svar.
    line = [(0, 3, 62), (3, 1, 65), (4, 4, 69), (8, 3, 70), (11, 1, 69), (12, 4, 67), (16, 3, 69), (19, 1, 72), (20, 4, 74), (24, 3, 74), (27, 1, 70), (28, 4, 73),
            (32, 3, 74), (35, 1, 72), (36, 4, 72), (40, 3, 72), (43, 1, 67), (44, 4, 70), (48, 3, 70), (51, 1, 74), (52, 4, 77), (56, 4, 76), (60, 4, 73)]
    for i, (q, d, m) in enumerate(line):
        for p in range(3): T.add(brass(m - 12 + (0, .05, -.06)[p], d * T.beat * .94, 700 + i * 3 + p, .08), q * T.beat, .12, (-.3, 0, .3)[p])
        T.add(strings(m + 12, d * T.beat * .96, 1700 + i, .12, 1.1), q * T.beat, .05, -.5)


def boss_low(T):
    e = T.beat / 2  # 12/8: seks taktslag med to ottendedele, slået som 3+3+3+3
    for b, (bass, mid) in enumerate(T.bars):
        at = b * T.bar
        for i, up in enumerate((0, 0, 0, 0, 1, 0, 0, 0, 0, 7, 6, 3)):
            acc = 1 if i % 3 == 0 else .5
            T.add(ensemble(spiccato, bass + 12 + (up if b % 2 else (0, 0, 0, 0, 0, 0, 7, 0, 0, 3, 0, 0)[i]), 5000 + b * 12 + i, 3), at + i * e, .32 * acc, -.2)
        T.add(strings(bass, T.bar, 5400 + b, .3, .4), at - .05, .20)
        T.add(strings(bass - 12 if bass > 38 else bass, T.bar, 5450 + b, .3, .25), at - .05, .12)
        for m, pan in ((mid[0] - 12, -.4), (mid[2] - 12, .4)): T.add(choir(m, T.bar, 5500 + b * 3 + m), at - .15, .045, pan)
        for i, g in ((0, .85), (3, .45), (6, .7), (8, .3), (9, .5)): T.add(TAIKO[i % 2], at + i * e, .55 * g)
        if b % 4 == 0: T.add(BOOM, at, .4)
        if b % 2 == 1: T.add(metal(b), at + 6 * e, .07, .5)


def boss_high(T):
    e = T.beat / 2
    for b, (bass, mid) in enumerate(T.bars):
        at = b * T.bar
        for k, m in enumerate(mid):  # koret står i fuld akkord
            T.add(choir(m, T.bar * .96, 6000 + b * 4 + k), at - .12, .075, (-.6, -.2, .2, .6)[k])
            T.add(choir(m + .07, T.bar * .96, 6300 + b * 4 + k), at - .08, .05, (.6, .2, -.2, -.6)[k])
        for i in range(12):
            T.add(ensemble(spiccato, mid[(0, 1, 2, 3, 2, 1)[i % 6]] + 12, 6500 + b * 12 + i, 3, 9), at + i * e, .16 * (1 if i % 3 == 0 else .6), .45)
        for i, d in ((0, 2.5), (3, 2.5), (6, 5)):
            for k, m in enumerate((bass, bass + 12, bass + 19)): T.add(brass(m, d * e * .85, 6900 + b * 9 + i + k, .05, .95), at + i * e, .15, (-.3, .1, .4)[k])
        for i, g in ((0, 1.0), (2, .35), (3, .6), (5, .35), (6, .9), (8, .4), (9, .7), (10, .4), (11, .5)): T.add(TAIKO[(b + i) % 2], at + i * e, .55 * g, (-.25, .25)[i % 2])
        for i in range(12): T.add(STICK[i % 2], at + i * e, .13 if i % 3 else .2, .5)
        if b % 4 == 3:
            for i in range(6, 12): T.add(TOM[i % 3], at + i * e, .22 + .04 * (i - 6), -.4 + .13 * (i - 6))
        T.add(metal(b), at, .08, -.5)
        if b % 4 == 0: T.add(BOOM, at, .45)
    # Nattetemaets fire første toner (a, d, a, g), nu som trussel.
    line = [(0, 5, 69), (5, 1, 72), (6, 6, 74), (12, 5, 70), (17, 1, 67), (18, 6, 69), (24, 5, 67), (29, 1, 70), (30, 6, 69), (36, 6, 67), (42, 6, 64),
            (48, 5, 69), (53, 1, 72), (54, 6, 77), (60, 5, 75), (65, 1, 72), (66, 6, 74), (72, 5, 74), (77, 1, 70), (78, 6, 75), (84, 6, 73), (90, 6, 76)]
    for i, (q, d, m) in enumerate(line):
        for p in range(3): T.add(brass(m - 12 + (0, .06, -.05)[p], d * T.beat * .95, 7300 + i * 3 + p, .1), q * T.beat, .13, (-.3, 0, .3)[p])
        T.add(strings(m + 12, d * T.beat * .97, 7600 + i, .15, 1.2, .35), q * T.beat, .075, -.45)


def hall(x, seconds, wet):
    """Salen: støj, der dør ud, hvor de høje toner dør først. Foldes rundt i løkken."""
    n, m = x.shape[1], int(seconds * SR)
    t, f = np.arange(m) / SR, np.fft.rfftfreq(m, 1 / SR)
    out = x.copy()
    for ch in (0, 1):
        ir = np.zeros(m)
        for k, (lo, hi, rt, g) in enumerate(((90, 400, .9, .6), (400, 1800, .8, 1), (1800, 7000, .45, .7))):
            band = np.fft.irfft(np.fft.rfft(RNG(31 + ch * 5 + k).standard_normal(m)) * ((f >= lo) & (f < hi)), m)
            ir += g * band * np.exp(-6.9 * t / (rt * seconds))
        ir *= np.clip((t - .012) / .02, 0, 1)
        full = np.zeros(n); full[:m] = ir / np.sqrt((ir ** 2).sum())
        out[ch] += wet * np.fft.irfft(np.fft.rfft(.75 * x[ch] + .25 * x[1 - ch]) * np.fft.rfft(full), n)
    # Rumlen fjernes, bunden dæmpes, og det øverste løftes, så melodien også høres i små højttalere.
    fr = np.maximum(np.fft.rfftfreq(n, 1 / SR), 1)
    shelf = lambda f0, db, up: 10 ** (db / 20 / (1 + (f0 / fr if up else fr / f0) ** 3))
    eq = (1 - np.exp(-(fr / 34) ** 4)) * shelf(95, -7, False) * shelf(700, 3.5, True)
    return np.array([np.fft.irfft(np.fft.rfft(c) * eq, n) for c in out])


def layer(job):
    piece, fn = job
    T = Track(piece)
    fn(T)
    return hall(T.x, 2.6 if piece == "battle" else 3.4, .30 if piece == "battle" else .36)


def victory():
    """Bossen er faldet: et slag, og akkorden åbner sig i dur."""
    n = int(8 * SR)
    T = Track("boss"); T.n = n; T.x = np.zeros((2, n))
    T.add(BOOM, 0, .6); T.add(TAIKO[0], 0, .6); T.add(metal(3), .02, .08, -.4)
    for k, m in enumerate((26, 38, 45, 50)): T.add(brass(m + 12, 3.2, 8000 + k, .12), 0, .17, (-.4, .4, -.1, .1)[k])
    for i, (at, m) in enumerate(((0, 69), (.42, 74), (.84, 78), (1.26, 81))):
        T.add(brass(m - 12, 4.2 - at, 8100 + i, .1), at, .12, .2)
        T.add(strings(m, 4.6 - at, 8200 + i, .3, 1.1), at, .08, -.3)
    for k, m in enumerate((62, 66, 69, 74)): T.add(choir(m, 3.8, 8300 + k), .1, .1, (-.6, -.2, .2, .6)[k])
    x = hall(T.x, 3.2, .4)
    return np.tanh(x * 1.1 / np.quantile(np.abs(x), .999)) * .8 * np.clip((n - np.arange(n)) / SR / 1.5, 0, 1)


def write(path, x, pad=int(PAD * SR)):
    y = np.concatenate([x[:, -pad:], x, x[:, :pad]], 1) if pad else x
    with tempfile.NamedTemporaryFile(suffix=".wav") as tmp:
        with wave.open(tmp.name, "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes((np.clip(y.T, -1, 1) * 32767).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", tmp.name, "-b:a", "128k", path], check=True)


if __name__ == "__main__":
    jobs = [("battle", battle_low), ("battle", battle_high), ("boss", boss_low), ("boss", boss_high)]
    with Pool(4) as pool: out = pool.map(layer, jobs)
    os.makedirs(sys.argv[1], exist_ok=True)
    for piece, low, high in (("battle", *out[:2]), ("boss", *out[2:])):
        # De to lag skal kunne spilles sammen uden at klippe; det bløde knæk holder trommernes toppe nede.
        drive = 1.15 / np.quantile(np.abs(low + high), .9995)
        both = np.tanh((low + high) * drive)
        low_ = np.tanh(low * drive) * .82
        high_ = (both - np.tanh(low * drive)) * .82
        for name, x in (("low", low_), ("high", high_)):
            write(os.path.join(sys.argv[1], f"{piece}_{name}.mp3"), x)
            jump = np.abs(x[:, 0] - x[:, -1]).max(); usual = np.abs(np.diff(x)).max()
            print(f"{piece}_{name}: {x.shape[1] / SR:.6f} s, top {np.abs(x).max():.2f}, rms {20 * np.log10(x.std()):.1f} dB, spring i sømmen {jump:.3f} (ellers højst {usual:.3f})")
        s = low_ + high_
        print(f"{piece} samlet: top {np.abs(s).max():.2f}, rms {20 * np.log10(s.std()):.1f} dB")
    write(os.path.join(sys.argv[1], "boss_won.mp3"), victory(), 0)

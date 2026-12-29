"""Bygger kampens lyde: public/sounds/kamp/*.mp3 og src/engine/combatFiles.ts.

Kilderne er CC0-optagelser i art/sounds/kamp (se art/sounds/KILDER.md). Susen fra våben, magiens klange, ånder,
flagermus, rotter, edderkopper og niveaufanfaren er syntetiseret her. Hver fil har flere grupper (fx sving og snit), og
hver gruppe flere udgaver. Alle får samme oplevede styrke; spillet bestemmer, hvor højt de er (combatAudio.ts).

    python3 packages/client/scripts/sounds/build_combat.py       (kræver numpy, scipy og ffmpeg)
"""
import json, subprocess
from multiprocessing import Pool
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve
import build_sounds as base
from build_sounds import SR, GAP, ROOT, band, cut, db, even, fade, loud, pitch, tone

base.SRC = ROOT / "art/sounds/kamp"
OUT = ROOT / "public/sounds/kamp"
load = base.load


# ---------------------------------------------------------------- værktøj

def n_(s): return int(s * SR)
def line(s): return np.linspace(0, 1, n_(s))
def dying(x, k): return x * np.exp(-np.linspace(0, 1, len(x)) * k)
def noise(rng, s): return rng.normal(size=n_(s))
def unit(x, win=.05): return x / max(loud(x, min(win, len(x) / SR)), 1e-9) * .1


def mix(*parts):
    """Lægger lyde oven på hinanden: (lyd, styrke, start i sekunder). Hver lyd får først samme styrke."""
    x = np.zeros(max(n_(at) + len(y) for y, _, at in parts))
    for y, g, at in parts: x[n_(at):n_(at) + len(y)] += unit(y) * g
    return x


def room(x, rng, seconds=.5, wet=.18, dull=4500):
    """En kort efterklang, så lyden ikke er klippet ud af luften."""
    n = n_(seconds); t = np.arange(n) / SR
    ir = band(rng.normal(size=n) * np.exp(-t * 6 / seconds), 250, dull); ir /= np.sqrt((ir ** 2).sum())
    y = np.concatenate([x, np.zeros(n)]); y[: len(x) + n - 1] += wet * fftconvolve(x, ir)
    return fade(y, .001, min(.2, seconds / 2))


def sweep(x, centre, q=1.2):
    """Båndfilter, hvis midte følger `centre` (Hz over tid)."""
    f = np.interp(np.linspace(0, 1, len(x)), np.linspace(0, 1, len(centre)), centre)
    g = 2 * np.sin(np.pi * np.minimum(f, SR / 7) / SR); lo = bp = 0.0; out = np.empty(len(x)); d = 1 / q
    for i in range(len(x)):
        lo += g[i] * bp; hi = x[i] - lo - d * bp; bp += g[i] * hi; out[i] = bp
    return out


def whoosh(rng, s, low, high, peak=.55, sharp=2.2):
    u = line(s); bell = np.where(u < peak, (u / peak) ** sharp, ((1 - u) / (1 - peak)) ** (sharp * .8))
    return sweep(noise(rng, s), low + (high - low) * bell, 1.4) * bell


def bell(f, s, bright=1.0, soft=.004):
    t = np.arange(n_(s)) / SR
    x = sum(a * np.exp(-t * d / s) * np.sin(2 * np.pi * f * r * t) for r, a, d in [(1, 1, 4), (2.0, .5 * bright, 6), (2.76, .3 * bright, 8), (5.4, .13 * bright, 14)] if f * r < 15000)
    return x * np.minimum(1, t / soft)


def pad(rng, freqs, s, attack=.3, release=.5, top=4000):
    """En kor-agtig flade: savtakker let forstemt mod hinanden gennem et blødt filter."""
    t = np.arange(n_(s)) / SR; x = np.zeros(len(t))
    for f in freqs:
        for k in range(5):
            w = f * (1 + rng.normal(0, .0025)) * (1 + .003 * np.sin(2 * np.pi * rng.uniform(4, 5.5) * t + rng.uniform(0, 6)))
            p = np.cumsum(w) / SR + rng.random(); x += (2 * (p % 1) - 1) / len(freqs)
    return band(x, 120, top, 2) * np.minimum(1, t / attack) * np.minimum(1, (t[-1] - t) / release)


def boom(s=.7, f0=110, f1=38):
    t = np.arange(n_(s)) / SR
    return tone(f1 + (f0 - f1) * np.exp(-t * 18), np.exp(-t * 5 / s) * np.minimum(1, t / .003))


def throat(rng, s, f0, bend, formants, rough=.4, breath=.3):
    """En stemme: stemmelæber med uro i, gennem svælgets resonanser. `bend` er tonehøjdens kurve."""
    u = line(s); f = f0 * np.interp(u, np.linspace(0, 1, len(bend)), bend) * (1 + .5 * rough * band(rng.normal(size=len(u)), None, 35, 2) / .035 * .1)
    ph = np.cumsum(f) / SR; src = (1 - ph % 1) ** 2 - 1 / 3
    src = src * (1 + rough * np.sin(np.pi * ph)) + breath * band(rng.normal(size=len(u)), 200, 6000)
    y = sum(a * sosfilt(butter(2, [c / 1.14, c * 1.14], "band", fs=SR, output="sos"), src) for c, a in formants)
    return y * np.sin(np.pi * u ** .6) ** .8


def seamless(x, s, over=.4):
    """Gør en flade til en løkke: enden tones over i begyndelsen."""
    n, k = n_(s), n_(over); y = x[: n + k].copy(); r = np.sqrt(np.linspace(0, 1, k))
    y[:k] = y[:k] * r + y[n:n + k] * r[::-1]
    return y[:n]


def firm(x):
    """Løfter til fuld styrke med blød klipning. De dybe slag får overtoner og kan høres i små højttalere."""
    y = x * min(base.TARGET / max(loud(x), 1e-9), 3 * base.PEAK / np.abs(x).max())
    return base.PEAK * np.tanh(y / base.PEAK)


def trim(x):
    """Klipper den uhørlige hale af."""
    keep = np.flatnonzero(np.abs(x) > .0025); return x[: min(len(x), keep[-1] + n_(.02))]


def takes(name, ks): return [load(f"{name}{k}") for k in ks]
def three(f): return [f(i) for i in range(3)]


# ---------------------------------------------------------------- våben og træffere

def file_weapons(rng):
    slices = takes("knifeSlice", ["", 2]); string = lambda f: tone(f * (1 + .25 * np.exp(-line(.22) * 14)), np.exp(-line(.22) * 9)) + .4 * tone(np.full(n_(.22), f * 2.9), np.exp(-line(.22) * 16))
    arrow = load("arrow-1"); wood = takes("impactWood_light_00", range(3))
    return {
        "swing": [mix((whoosh(rng, .26 + .02 * i, 500, 2600 + 350 * i), 1, 0), (band(slices[i % 2], 2500), .22, .06)) for i in range(4)],
        "heavy": [mix((whoosh(rng, .42 + .03 * i, 180, 1250 + 160 * i, .6), 1, 0), (whoosh(rng, .34, 500, 2300, .65), .3, .06)) for i in range(3)],
        "fist": [mix((whoosh(rng, .19, 350, 1300 + 150 * i), 1, 0), (band(load("cloth2" if i % 2 else "cloth3"), 400, 6000)[: n_(.25)], .3, 0)) for i in range(3)],
        "throw": [mix((whoosh(rng, .3, 1200, 4200 + 300 * i, .3) * (1 + .7 * np.sin(2 * np.pi * (26 + 3 * i) * line(.3) * .3)), 1, 0), (band(load(f"drawKnife{i + 1}"), 2500), .25, 0)) for i in range(3)],
        "bow": [room(mix((band(string(165 + 14 * i), 130), .7, 0), (band(wood[i], 200), .6, 0), (whoosh(rng, .28, 900, 3300, .25), .45, .02)), rng, .3, .12) for i in range(3)],
        "crossbow": [room(mix((band(string(210 + 14 * i), 130), .5, 0), (band(load(f"impactWood_medium_00{i}"), 180), 1, 0), (load(f"impactMetal_light_00{i}"), .2, 0), (whoosh(rng, .24, 1100, 3800, .2), .4, .02)), rng, .3, .12) for i in range(3)],
    }


def file_impacts(rng):
    P = lambda n, i: load(f"impact{n}_00{i % 3}")
    ring = [fade(band(load(f"clang-{k}"), 500)[: n_(.8)], .001, .6) for k in (1, 2, 3)]
    crack = lambda i: pitch(P("Wood_light", i), 1.35 + .1 * i)
    return {
        # Våbnets lag
        "blade": three(lambda i: mix((band(load("knifeSlice2" if i % 2 else "knifeSlice"), 1200), .7, 0), (fade(load(f"squish-{i + 1}"), .001, .1), .5, .01), (P("Punch_medium", i), .6, 0))),
        "blunt": three(lambda i: mix((P("Punch_heavy", i), 1, 0), (boom(.25, 150, 75), .25, 0))),
        "claw": three(lambda i: mix(*[(whoosh(rng, .09, 1500, 5200), .5, .03 * k) for k in range(3)], (fade(load(f"squish-{i + 3}"), .001, .1), .8, .03), (P("Punch_medium", i), .5, .02))),
        "arrow": three(lambda i: mix((band(P("Wood_medium", i), 250), .8, 0), (P("Punch_medium", i), .8, 0), (tone(np.full(n_(.2), 175 + 20 * i), np.exp(-line(.2) * 7) * np.sin(2 * np.pi * 34 * line(.2) * .2)), .25, .01))),
        # Målets lag
        "flesh": three(lambda i: mix((band(P("Soft_heavy", i), 130), 1, 0), (band(P("Punch_medium", i), 200), .6, 0), (fade(load(f"squish-{i + 2}"), .001, .1), .3, 0))),
        "bone": three(lambda i: mix((crack(i), 1, 0), (pitch(P("Plank_medium", i), 1.5), .55, .008), *[(dying(crack(k), 5), .22, .06 + .05 * k + rng.uniform(0, .02)) for k in range(3)])),
        "stone": three(lambda i: mix((P("Mining", i), 1, 0), (boom(.3, 120, 55), .3, 0))),
        "armor": three(lambda i: mix((P("Plate_heavy", i), 1, 0), (P("Metal_medium", i), .4, 0))),
        "ghost": three(lambda i: room(mix((whoosh(rng, .5, 350, 1500 + 200 * i, .2), 1, 0), (tone(620 * (1 + .12 * i) * (1 - .3 * line(.5)), np.sin(np.pi * line(.5)) ** 2), .3, 0)), rng, .8, .4)),
        # Afværget
        "parry": three(lambda i: room(mix((P("Metal_heavy", i), 1, 0), (ring[i], .5, 0), (load("clang-4"), .3, .01)), rng, .5, .15, 7000)),
        "block": three(lambda i: mix((band(P("Wood_heavy", i), 130), 1, 0), (band(P("Plank_medium", i), 150), .8, 0), (band(P("Metal_heavy", i), 300), .5, 0))),
        "absorb": three(lambda i: room(mix((bell(660 * [1, 1.122, .944][i], .5, .6), 1, 0), (bell(990 * [1, 1.122, .944][i], .4, .5), .5, .02), (whoosh(rng, .3, 700, 2600, .15), .5, 0)), rng, .7, .3)),
        "fall": three(lambda i: mix((load(f"ground_slam-{[1, 4, 5][i]}"), 1, 0), (band(load("cloth3"), 200, 5000), .3, .02))),
    }


# ---------------------------------------------------------------- magi: at samle kraft (løkke), at slippe den, og træfferen

CAST = 3.0
def crackle(rng, s, rate, lo, hi):
    x = np.zeros(n_(s)); hits = rng.random(len(x)) < rate / SR; x[hits] = rng.exponential(1, hits.sum()) * rng.choice([-1, 1], hits.sum())
    d = np.exp(-np.arange(n_(.006)) / SR / .0011); return band(fftconvolve(x, d)[: len(x)], lo, hi, 2)
def swell(rng, s, speed, depth): return 1 - depth * (.5 + .5 * np.sin(2 * np.pi * np.cumsum(speed * (1 + .3 * np.sin(2 * np.pi * .4 * np.arange(n_(s)) / SR))) / SR + rng.uniform(0, 6)))
def shimmer(rng, s, notes, count, length=.7):
    x = np.zeros(n_(s + length))
    for _ in range(count):
        y = bell(rng.choice(notes), length, .5, .02) * rng.uniform(.2, 1); at = int(rng.uniform(0, s) * SR); x[at:at + len(y)] += y
    return x[: n_(s)]


def magic(name):
    def make(rng):
        S = CAST + .5; t = np.arange(n_(S)) / SR
        if name == "fire":
            roar = band(noise(rng, S), 90, 900, 2) * swell(rng, S, 3.1, .5)
            cast = mix((roar, 1, 0), (crackle(rng, S, 38, 900, 9000), .5, 0), (band(noise(rng, S), 1500, 6000, 2) * swell(rng, S, 7, .8), .25, 0))
            shot = three(lambda i: mix((whoosh(rng, .55, 160, 1300 + 200 * i, .25, 1.3), 1, 0), (band(load(f"matchstick-{4 + i % 2}"), 600)[: n_(.5)], .35, 0), (boom(.3, 120, 55), .4, 0)))
            hit = three(lambda i: room(mix((boom(.6, 140, 42), .7, 0), (fade(band(noise(rng, .7), 120, 2600 + 500 * i, 2) * np.exp(-line(.7) * 6), .002, .1), 1, 0), (crackle(rng, .8, 60, 1000, 9000) * np.exp(-line(.8) * 3), .35, .05)), rng, .6, .2, 2500))
        elif name == "frost":
            ice = [1568, 1865, 2093, 2349, 2794, 3136]
            cast = mix((shimmer(rng, S, ice, 40), .8, 0), (band(noise(rng, S), 2200, 8000, 2) * swell(rng, S, 2.3, .6), .35, 0), (band(noise(rng, S), 250, 900, 2) * swell(rng, S, 1.1, .5), .5, 0))
            shot = three(lambda i: mix((whoosh(rng, .4, 900, 4800, .25, 1.4), 1, 0), (shimmer(rng, .4, ice, 9, .4), .6, 0)))
            shard = lambda i: cut(band(load(f"ice-{i + 1}"), 300), [.42, .38, .36][i], [1.1, 1.1, .9][i], .002, .3)
            hit = three(lambda i: room(mix((shard(i), 1, 0), (load(f"impactGlass_light_00{i}"), .55, 0), (shimmer(rng, .4, ice, 8, .5), .4, .03)), rng, .6, .2, 8000))
        elif name == "arcane":
            hum = sum(np.sin(2 * np.pi * f * t + 2.5 * np.sin(2 * np.pi * f * 1.5 * t) * (.5 + .5 * np.sin(2 * np.pi * .7 * t))) for f in (110, 165.4, 220.7))
            cast = mix((band(hum, 80, 3500, 2) * swell(rng, S, 5, .4), 1, 0), (shimmer(rng, S, [880, 1109, 1319, 1661], 22), .4, 0))
            shot = three(lambda i: mix((tone(1500 * np.exp(-line(.35) * 2.4) + 220 + 30 * i, np.exp(-line(.35) * 4)), .7, 0), (whoosh(rng, .4, 500, 3200, .2, 1.3), .9, 0)))
            hit = three(lambda i: room(mix((boom(.4, 260 + 30 * i, 65), .8, 0), (tone(700 + 500 * np.sin(2 * np.pi * 23 * line(.45) * .45), np.exp(-line(.45) * 6)), .5, 0), (band(noise(rng, .35), 700, 6000) * np.exp(-line(.35) * 8), .7, 0)), rng, .7, .25))
        elif name == "holy":
            cast = mix((pad(rng, [293.66, 440, 587.33, 739.99], S, .01, .01, 2600), 1, 0), (shimmer(rng, S, [1174.7, 1480, 1760, 2349], 16), .35, 0))
            shot = three(lambda i: room(mix((bell([880, 987.8, 1174.7][i], .8, .7), .8, 0), (whoosh(rng, .4, 700, 3000, .3), .8, 0)), rng, .7, .3))
            hit = three(lambda i: room(mix((bell([587.3, 659.3, 740][i], 1.0, 1), 1, 0), (bell([1174.7, 1318.5, 1480][i], .8, .6), .4, .01), (boom(.4, 130, 50), .6, 0), (band(noise(rng, .3), 900, 7000) * np.exp(-line(.3) * 9), .5, 0)), rng, 1, .35))
        elif name == "nature":
            leaf = fftconvolve(crackle(rng, S, 300, 1200, 7000), np.ones(12) / 12)[: n_(S)]
            cast = mix((leaf * swell(rng, S, 1.4, .7), .8, 0), (pad(rng, [146.8, 220], S, .01, .01, 700), .7, 0))
            creak = lambda i: throat(rng, .5, 48 + 8 * i, [1, 1.7, 1.2, 1.9], [(420, 1), (900, .7), (1700, .4)], .9, .1)
            shot = three(lambda i: mix((whoosh(rng, .45, 300, 1700, .4), 1, 0), (creak(i), .5, 0)))
            hit = three(lambda i: mix((creak(i), .8, 0), (load(f"impactPlank_medium_00{i}"), .7, 0), (load(f"impactSoft_heavy_00{i}"), .7, 0)))
        else:
            wail = tone(196 * (1 + .05 * np.sin(2 * np.pi * .8 * t)), 1 + 0 * t) + tone(207.6 * (1 + .04 * np.sin(2 * np.pi * .6 * t + 1)), .8 + 0 * t)
            cast = mix((band(noise(rng, S), 120, 600, 2) * swell(rng, S, 1.7, .6), .8, 0), (wail, .5, 0), (band(noise(rng, S), 1200, 4000, 3) * swell(rng, S, 6.3, .95), .35, 0))
            shot = three(lambda i: room(mix((whoosh(rng, .6, 1700 - 150 * i, 260, .3, 1.2), 1, 0), (tone(330 * np.exp(-line(.5) * 1.6), np.sin(np.pi * line(.5))), .5, 0)), rng, .8, .35, 2500))
            hit = three(lambda i: room(mix((boom(.6, 170, 40), .8, 0), (whoosh(rng, .55, 1500, 220 + 40 * i, .12, 1), 1, 0), (tone(233 * (1 - .4 * line(.6)), np.exp(-line(.6) * 4)) + tone(247 * (1 - .4 * line(.6)), np.exp(-line(.6) * 4)), .4, 0)), rng, .9, .35, 2500))
        return {"cast": [seamless(cast, CAST)], "shot": shot, "hit": hit}
    return make


def file_support(rng):
    chord = lambda root, steps, gap, s, bright: mix(*[(bell(root * 2 ** (k / 12), s, bright, .01), 1 - .08 * i, i * gap) for i, k in enumerate(steps)])
    drum = lambda i: mix((load(f"drum-{i + 1}"), .4, 0), (boom(.5, 120, 58), 1, 0))
    human = lambda k, r: pitch(band(load(f"roar-{k}"), 90, 6000), r)
    return {
        # Helbredelse stiger blidt, styrkelser er en kort kvint, og svækkelser falder i halvtoner.
        "heal": [room(mix((chord(r, [0, 4, 7, 12], .085, .9, .35), 1, 0), (pad(rng, [r / 2, r * .75], 1, .25, .6, 1800), .6, 0)), rng, 1, .35) for r in (587.3, 659.3, 523.3)],
        "buff": [room(mix((chord(r, [0, 7], .1, .8, .4), .9, 0), (whoosh(rng, .6, 400, 2200, .5), .7, 0), (pad(rng, [r / 2, r * .75], .9, .15, .6, 1600), .6, 0)), rng, .9, .3) for r in (440, 493.9, 392)],
        "curse": [room(mix((chord(r, [6, 1, 0], .11, .8, .3), .8, 0), (whoosh(rng, .7, 1300, 260, .2), .8, 0)), rng, .9, .35, 2500) for r in (311, 277, 349)],
        # Krigerens råb og styrkelser: tromme og skjold, ingen trylleri.
        "rally": three(lambda i: room(mix((drum(i), 1, 0), (load(f"impactPlate_heavy_00{i}"), .45, .16), (drum(i), .7, .16)), rng, .6, .2, 3000)),
        "shout": [room(mix((human(k, r), 1, 0), (drum(i), .4, .02)), rng, .8, .25, 3000) for i, (k, r) in enumerate([(4, .92), (5, .85), (4, .8)])],
        "vanish": three(lambda i: room(mix((fade(dying(band(load("hiss-1"), 700, 6000), 3), .01, .2), .6, 0), (whoosh(rng, .5, 300, 1500 + 200 * i, .25), 1, 0)), rng, .6, .3, 3000)),
        # Kampen begynder: to dybe trommeslag. Hjertet slår ved lavt liv, og et dybt fald er ens egen død.
        "danger": [room(mix((boom(.7, 105, 44), 1, 0), (drum(1), .5, 0), (boom(.7, 105, 44), .8, .24), (pad(rng, [73.4, 110, 116.5], 1.3, .2, .8, 700), .5, 0)), rng, 1, .3, 1800)],
        "heart": [band(mix((boom(.22, 85, 48), 1, 0), (boom(.2, 75, 44), .7, .27)), 35, 500)],
        "death": [room(mix((pad(rng, [146.8, 174.6, 220], 2.6, .15, 1.8, 1100) * np.linspace(1, .5, n_(2.6)), 1, 0), (boom(1.2, 90, 34), 1, 0), (bell(146.8, 2.4, .5), .5, .05)), rng, 1.8, .45, 2200)],
    }


def file_levelup(rng):
    """Niveau op: en opgang i D-dur, der åbner sig til en lys akkord med kor, klokker og dyb pauke."""
    n = lambda k: 293.66 * 2 ** (k / 12)
    run = [(bell(n(k), 1.3, .5, .006), .55 + .05 * i, .11 * i) for i, k in enumerate([0, 4, 7, 12, 16])]
    brass = lambda f, s: band(pad(rng, [f], s, .05, .5, 2600), 150)
    top = [(pad(rng, [n(-12), n(-5), n(0), n(4), n(7), n(12)], 2.6, .12, 1.9, 4200), 1.1, .56), (boom(1.1, 100, 49), .8, .56), (bell(n(24), 2.2, .5, .008), .4, .56), (bell(n(19), 2.0, .4, .008), .3, .66), (shimmer(rng, 1.3, [n(24), n(28), n(31), n(36)], 14, .8), .25, .65)]
    rise = [(whoosh(rng, .7, 300, 3800, .85, 1.6), .35, 0), (brass(n(-5), .3), .5, 0), (brass(n(0), .3), .5, .28)]
    return {"own": [room(mix(*run, *top, *rise), rng, 1.8, .35, 6000)]}


# ---------------------------------------------------------------- monstre: kald, angreb, smerte og død

def rattle(rng, count, s, k=1.0):
    parts = []
    for i in range(count):
        y = pitch(load(f"impactWood_light_00{rng.integers(3)}"), k * rng.uniform(1.0, 1.7)); parts.append((dying(y, 5), rng.uniform(.35, 1), s * (i + rng.uniform(0, .7)) / count))
    return mix(*parts)


def mob_skeleton(rng):
    jaw = lambda s, f: throat(rng, s, f, [1, 1.15, .8], [(500, 1), (1150, .8), (2500, .5)], 1, 1.6)
    return {"alert": three(lambda i: room(mix((rattle(rng, 9, .55), .8, 0), (jaw(.8, 62 + 6 * i), .8, .1)), rng, .7, .3)),
            "attack": three(lambda i: mix((jaw(.4, 85 + 8 * i), 1, 0), (rattle(rng, 3, .2), .45, 0))),
            "hurt": three(lambda i: mix((rattle(rng, 5, .2, 1.1), 1, 0), (jaw(.25, 105), .4, 0))),
            "death": [room(mix((jaw(.9, 70), .6, 0), (rattle(rng, 17, .95, .85), 1, .15), (rattle(rng, 5, .5, 1.2), .4, 1.05)), rng, .7, .3) for _ in range(2)]}


def mob_zombie(rng):
    z = lambda k, r=1.0: pitch(band(load(f"zombie-{k}"), 80, 6000), r)
    return {"alert": [z(1), z(2, .92)], "attack": [z(3), z(5), z(3, .88)], "hurt": [z(5, 1.12), z(4, 1.05)], "death": [mix((z(1, .78), 1, 0)), mix((z(2, .75), 1, 0))]}


def mob_human(rng):
    uh = lambda k, r, s=.5: fade(pitch(band(load(f"gasp-{k}"), 100, 7000), r)[: n_(s)], .004, .1)
    gr = lambda k, r: pitch(band(load(f"roar-{k}"), 110, 6000), r)
    return {"alert": [gr(4, 1.02), gr(5, 1.0)], "attack": [fade(gr(5, 1.12)[: n_(.42)], .004, .15), fade(gr(4, 1.16)[: n_(.42)], .004, .15), uh(2, .6)],
            "hurt": [uh(1, .55), uh(2, .52), uh(1, .62)], "death": [mix((uh(1, .45, .8), 1, 0), (band(load("breath-1"), 300), .35, .55)), mix((uh(2, .42, .8), 1, 0), (band(load("breath-2"), 300), .35, .6))]}


def mob_vampire(rng):
    h = lambda k, s: fade(band(load(f"hiss-{k}"), 900, 9000)[: n_(s)], .03, .2)
    snarl = lambda s, f: throat(rng, s, f, [.9, 1.25, 1], [(650, 1), (1500, .9), (2900, .6)], 1, .8)
    return {"alert": [room(mix((h(1, .85), .8, 0), (snarl(.7, 105), .7, .05)), rng, 1, .35), room(pitch(band(load("laugh-1"), 120), .8), rng, 1.2, .35)],
            "attack": three(lambda i: mix((h(1 + i % 2, .4), .7, 0), (snarl(.38, 135 + 15 * i), 1, 0))), "hurt": three(lambda i: mix((snarl(.28, 190 + 20 * i), 1, 0), (h(2, .25), .5, 0))),
            "death": [room(mix((pitch(load("scream-1"), .62), 1, 0), (h(1, .85), .4, 1.6)), rng, 1.6, .4, 3500)]}


def mob_ghost(rng):
    def wail(s, f, bend, wet=.6):
        u = line(s); f = f * np.interp(u, np.linspace(0, 1, len(bend)), bend) * (1 + .02 * np.sin(2 * np.pi * 5.2 * u * s)); e = np.sin(np.pi * u ** .8) ** 1.3
        return room(mix((tone(f, e) + .35 * tone(f * 1.503, e), .8, 0), (sweep(rng.normal(size=len(u)), f * 1.6, 7) * e, .8, 0)), rng, 1.6, wet, 3500)
    return {"alert": [wail(1.5, 330, [.8, 1.3, 1]), wail(1.7, 290, [1, 1.5, .8])], "attack": three(lambda i: wail(.6, 420 + 50 * i, [1, 1.6, .9], .4)),
            "hurt": three(lambda i: wail(.45, 620 + 50 * i, [1.3, .8], .4)), "death": [wail(2.2, 520, [1, 1.3, .7, .3], .8)]}


def mob_wolf(rng):
    growl = lambda s, f: throat(rng, s, f, [.85, 1.1, 1.2, .9], [(320, 1), (780, .8), (1700, .45), (3000, .2)], 1.1, .45)
    bark = lambda k, r: pitch(load(f"dog-{k}"), r)
    yelp = lambda f: tone(f * np.interp(line(.28), [0, .25, 1], [.8, 1.35, .7]), np.sin(np.pi * line(.28) ** .6)) + .4 * tone(2 * f * np.interp(line(.28), [0, .25, 1], [.8, 1.35, .7]), np.sin(np.pi * line(.28)))
    return {"alert": [growl(1.2, 58), mix((growl(.8, 66), 1, 0), (bark(1, .72), .9, .7))], "attack": [mix((bark(k, .7), 1, 0), (growl(.35, 88), .7, 0)) for k in (2, 4, 5)],
            "hurt": [mix((yelp(f), .7, 0), (bark(3, .9), .6, 0)) for f in (760, 690)], "death": [mix((yelp(640), .7, 0), (growl(.9, 60) * np.linspace(1, .2, n_(.9)), .8, .2))]}


def mob_bear(rng):
    r = lambda k, p, s=9: fade(pitch(band(load(f"roar-{k}"), 60, 4500), p)[: n_(s)], .02, .3)
    g = lambda s, f: throat(rng, s, f, [.9, 1.2, 1.1, .8], [(230, 1), (560, .8), (1250, .5)], 1.2, .5)
    return {"alert": [mix((r(3, .9), 1, 0), (g(1.8, 44), .6, .1)), mix((r(1, .95), 1, 0), (g(1.6, 48), .6, .1))], "attack": three(lambda i: mix((g(.6, 62 + 5 * i), 1, 0), (r(4 + i % 2, .62, .7), .7, 0))),
            "hurt": three(lambda i: g(.4, 78 + 6 * i)), "death": [mix((g(1.7, 46) * np.linspace(1, .3, n_(1.7)), 1, 0), (r(2, .8, 2), .5, 0))]}


def mob_elk(rng):
    bugle = lambda s, f, b: throat(rng, s, f, b, [(500, 1), (1100, .8), (2100, .5)], .7, .5)
    return {"alert": [room(bugle(1.1, 150, [.7, 1.4, 1.5, .8]), rng, .8, .25), pitch(band(load("cow-1"), 120, 5000), .72)], "attack": three(lambda i: bugle(.4, 115 + 12 * i, [1, 1.2, .8])),
            "hurt": three(lambda i: bugle(.3, 190 + 20 * i, [1.2, .8])), "death": [bugle(1.3, 140, [1.3, 1, .6, .5])]}


def mob_boar(rng):
    p = lambda k, r, a=0, b=9: fade(pitch(band(load(f"pig-{k}"), 120, 7000)[n_(a): n_(b)], r), .01, .12)
    return {"alert": [p(4, .8), p(3, .78)], "attack": [p(2, .85, 0, .45), p(4, .9, .45, .95), p(3, .9, .5, 1.0)], "hurt": [p(2, 1.15, .1, .5), p(3, 1.2, .1, .4)], "death": [p(2, .95), p(3, .7)]}


def squeak(s, f, bend, dirt, rng):
    u = line(s); w = f * np.interp(u, np.linspace(0, 1, len(bend)), bend); e = np.sin(np.pi * u ** .7)
    return (tone(w, e) + .4 * tone(2 * w, e)) * (1 + dirt * band(rng.normal(size=len(u)), None, 220, 2) * 8)
def chirps(rng, count, gap, s, f, bend, dirt):
    return mix(*[(squeak(s * rng.uniform(.8, 1.2), f * rng.uniform(.88, 1.12), bend, dirt, rng), rng.uniform(.6, 1), i * gap * rng.uniform(.85, 1.15)) for i in range(count)])


def mob_bat(rng):
    c = lambda n, f, gap=.07, s=.05: chirps(rng, n, gap, s, f, [1.3, 1, .7], .6)
    wing = band(load("wing_flap-1"), 80, 2500)[: n_(.8)]
    return {"alert": [mix((c(7, 4300), .8, 0), (wing, .8, 0)), mix((c(5, 3800), .8, .1), (wing, .8, 0))], "attack": three(lambda i: mix((c(3, 3700 + 250 * i, .06, .08), 1, 0), (whoosh(rng, .25, 300, 1100), .6, 0))),
            "hurt": three(lambda i: c(2, 5000 + 300 * i, .06, .07)), "death": [mix((squeak(.6, 4600, [1.2, 1, .45], .7, rng), 1, 0), (wing, .5, .1))]}


def mob_rat(rng):
    c = lambda n, f, s=.09, gap=.13: chirps(rng, n, gap, s, f, [.8, 1.15, .9], .9)
    return {"alert": [c(4, 2300), c(3, 2600, .12, .17)], "attack": three(lambda i: c(2, 2100 + 200 * i, .13, .11)), "hurt": three(lambda i: c(1, 3000 + 250 * i, .16)), "death": [squeak(.7, 2900, [1, 1.2, .8, .45], 1, rng)]}


def mob_hare(rng):
    return {"alert": [chirps(rng, 2, .16, .08, 1500, [.9, 1.1], .5)], "attack": [chirps(rng, 1, .1, .14, 1300, [1, .8], .9)], "hurt": three(lambda i: squeak(.22, 1900 + 150 * i, [.9, 1.2, 1], .7, rng)), "death": [squeak(.55, 2000, [1, 1.2, .6], .7, rng)]}


def mob_spider(rng):
    def click(n, s, f):
        x = np.zeros(n_(s + .05)); t = np.arange(n_(.02)) / SR
        for i in range(n):
            at = n_(s * (i + rng.uniform(0, .5)) / n); x[at:at + len(t)] += rng.uniform(.4, 1) * np.exp(-t / .002) * np.sin(2 * np.pi * f * rng.uniform(.85, 1.15) * t)
        return x
    h = lambda s, lo=1800: fade(band(load("hiss-2"), lo, 9000)[: n_(s)], .03, .2)
    return {"alert": [mix((click(14, .7, 2300), .9, 0), (h(.85), .7, .1)), mix((click(9, .5, 1800), .9, 0), (h(.7), .7, .2))], "attack": three(lambda i: mix((h(.35), .9, 0), (click(5, .16, 2000 + 300 * i), .8, 0))),
            "hurt": three(lambda i: mix((squeak(.2, 1500 + 200 * i, [1.2, .8], 1.6, rng), .6, 0), (click(4, .12, 2800), .7, 0))), "death": [mix((h(.9), .9, 0), (squeak(.7, 1300, [1.2, .9, .4], 1.8, rng), .5, 0), (click(12, .9, 1500), .7, .2))]}


def mob_stone(rng):
    M = lambda i, r: pitch(load(f"impactMining_00{i % 3}"), r)
    grind = lambda s, f: band(noise(rng, s), 70, 900, 2) * (1 + .9 * np.sign(np.sin(2 * np.pi * f * line(s) * s + 3 * np.sin(9 * line(s))))) * np.sin(np.pi * line(s) ** .7)
    voice = lambda s, f: throat(rng, s, f, [.8, 1.1, .9], [(180, 1), (420, .9), (900, .5)], 1.2, .4)
    return {"alert": [room(mix((grind(1.2, 21), .8, 0), (voice(1.1, 42), 1, .1)), rng, .9, .3, 2500)], "attack": three(lambda i: mix((voice(.5, 55 + 5 * i), 1, 0), (grind(.4, 28), .6, 0))),
            "hurt": three(lambda i: mix((M(i, .85), 1, 0), (voice(.3, 66), .5, 0))), "death": [room(mix((voice(1.0, 46), .7, 0), *[(M(k, rng.uniform(.6, 1)), rng.uniform(.5, 1), .25 + .16 * k) for k in range(7)], (boom(.8, 90, 36), .7, .9)), rng, .9, .3, 2500)]}


def mob_slime(rng):
    s = lambda k, r: pitch(load(f"squish-{k}"), r)
    return {"alert": [mix((s(1, .5), 1, 0), (s(3, .45), .8, .4)), mix((s(2, .5), 1, 0), (s(4, .5), .8, .5))], "attack": [mix((s(k, .7), 1, 0), (s(k + 1, .8), .6, .1)) for k in (1, 3, 4)], "hurt": [s(k, .8) for k in (2, 3, 5)], "death": [mix((s(1, .4), 1, 0), (s(3, .4), .9, .3), (s(2, .45), .8, .7))]}


FILES = {**{k[5:]: v for k, v in list(globals().items()) if k.startswith("file_")}, **{f"magic_{e}": magic(e) for e in ("fire", "frost", "arcane", "holy", "nature", "shadow")}, **{k: v for k, v in list(globals().items()) if k.startswith("mob_")}}


def build(name):
    rng = np.random.default_rng(sum(map(ord, name)) * 7919); groups, parts, at = {}, [], 0
    for group, clips in FILES[name](rng).items():
        groups[group] = []
        for c in clips:
            # Uden de allerdybeste toner, som kun flytter højttaleren. En løkke må ikke tones ud i enderne.
            loop = group == "cast"
            c = even(c) if loop else fade(trim(firm(band(c, 45, None, 2))), .0015, min(.06, len(c) / SR / 4))
            groups[group].append([round(at / SR, 4), round(len(c) / SR, 4)])
            tail = c[: n_(base.TAIL)] if loop else np.zeros(0)
            gap = np.zeros(n_(GAP)); parts += [c, tail, gap]; at += len(c) + len(tail) + len(gap)
    x = np.concatenate(parts)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-", "-map_metadata", "-1", "-b:a", "80k", OUT / f"{name}.mp3"], input=x.astype(np.float32).tobytes(), check=True)
    return name, groups


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with Pool() as p: made = dict(p.map(build, FILES, chunksize=1))
    body = ["// Skrevet af packages/client/scripts/sounds/build_combat.py: ret ikke i hånden.", "", "/** Kampens lyde i public/sounds/kamp: fil, gruppe og hver gruppes udgaver, [start, længde] i sekunder. */", "export const COMBAT_CUTS = {"]
    for name, groups in made.items():
        body += [f"  {name}: {{"] + [f"    {g}: {json.dumps(c)}," for g, c in groups.items()] + ["  },"]
    body += ["} as const satisfies Record<string, Record<string, ReadonlyArray<readonly [start: number, length: number]>>>;", ""]
    (ROOT / "src/engine/combatFiles.ts").write_text("\n".join(body))

"""Bygger kampens lyde: public/sounds/kamp/*.mp3 og src/engine/combatFiles.ts.

Kilderne er skabt med ElevenLabs og ligger uden for git (se build_sounds.py og art/sounds/KILDER.md). Hver fil har flere
grupper (fx sving og snit), og hver gruppe flere udgaver. Bad vi om flere råb i samme optagelse, bliver de skilt ad her.
Alle får samme oplevede styrke; spillet bestemmer, hvor højt de er (combatAudio.ts).

    ELEVENLABS_KILDER=<mappe> python3 packages/client/scripts/sounds/build_combat.py       (kræver numpy, scipy og ffmpeg)
"""
import json, subprocess
from multiprocessing import Pool
import numpy as np
import build_sounds as base
from build_sounds import SR, GAP, ROOT, band, begin, cap, even, fade, finish, hush, load, loud, parts, seamless, steady

OUT = ROOT / "public/sounds/kamp"


def firm(x):
    """Løfter til fuld styrke med blød klipning. De dybe slag får overtoner og kan høres i små højttalere."""
    y = x * min(base.TARGET / max(loud(x), 1e-9), 3 * base.PEAK / np.abs(x).max())
    return base.PEAK * np.tanh(y / base.PEAK)


def one(name, ks, most, lo=70, start=-24, still=-44):
    """Én lyd pr. optagelse, fra anslaget og højst `most` sekunder. `start` og `still`: så stille begynder og ender den (dB under toppen)."""
    return [cap(finish(hush(begin(band(load(f"{name}-{k}"), lo), start), still), still - 2), most) for k in ks]


def several(name, ks, most, lo=70, count=5, floor=-16):
    """Flere lyde pr. optagelse: skilles ved pauserne, og de tydeligste beholdes."""
    found = []
    for k in ks:
        x = band(load(f"{name}-{k}"), lo)
        found += [(loud(p, .1) / loud(x, .1), cap(finish(hush(p, -30)), most)) for p in parts(x, floor, .1, .07)]
    return [p for _, p in sorted(found, key=lambda f: -f[0])[:count]]


def cast(name, a, b, lo=70):
    """Den lyd, der samles til en formular: en jævn flade som løkke på tre sekunder."""
    x = band(load(name), lo)[int(a * SR): int(b * SR)]; return [seamless(steady(x, .4), min(3.0, len(x) / SR - .45))]


def thumps(name):
    """Hjertet: to slag, det andet svagere."""
    x = one(name, (4,), .26, 35, -14)[0]; y = np.zeros(int(.6 * SR)); y[: len(x)] += x; at = int(.27 * SR); y[at: at + len(x)] += .7 * x; return [band(y, 35, 900)]


ALL = (1, 2, 3, 4)
FILES = {
    "weapons": lambda: {
        "swing": one("weapons.swing", ALL, .42, 160, -18), "heavy": one("weapons.heavy", ALL, .6, 90, -18), "fist": one("weapons.fist", ALL, .32, 130, -16),
        "throw": one("weapons.throw", (1, 2, 3), .42, 200, -14), "bow": one("weapons.bow", (1, 2, 4), .5, 90, -14), "crossbow": one("weapons.crossbow", ALL, .5, 90, -14)},
    "impacts": lambda: {
        "blade": one("impacts.blade", (1, 2, 4), .45, 150, -10), "blunt": one("impacts.blunt", ALL, .4, 60, -10), "claw": one("impacts.claw2", ALL, .4, 150, -10),
        "arrow": one("impacts.arrow", (1, 2, 4), .4, 90, -10), "flesh": one("impacts.flesh", (1, 2, 4), .4, 80, -10), "bone": one("impacts.bone", ALL, .5, 150, -10),
        "stone": one("impacts.stone", ALL, .6, 70, -10), "armor": one("impacts.armor", ALL, .6, 110, -10), "ghost": one("impacts.ghost", ALL, .9, 120, -14),
        "parry": one("impacts.parry", ALL, .9, 200, -10), "block": one("impacts.block2", (1, 2, 3), .6, 70, -10), "absorb": one("impacts.absorb", ALL, .8, 120, -14),
        "fall": one("impacts.fall", ALL, .7, 50, -14)},
    "support": lambda: {
        "heal": one("support.heal", ALL, 1.6, 150), "buff": one("support.buff", ALL, 1.4, 110), "curse": one("support.curse", ALL, 1.4, 80), "rally": one("support.rally", ALL, 1.2, 70, -14),
        "shout": one("support.shout", ALL, 1.3, 90), "vanish": one("support.vanish", ALL, .9, 150), "danger": one("support.danger", (1,), 1.8, 40, -14), "heart": thumps("support.heart"),
        "death": one("support.death", (1, 2), 3.5, 45)},
    "levelup": lambda: {"own": one("levelup.own", (1,), 4, 45)},
    "turn": lambda: {"wolf": one("turn.wolf", ALL, 3.4, 60)},
}
for element, source, low in [("fire", "cast-1", 60), ("frost", "cast-2", 250), ("arcane", "cast-2", 80), ("holy", "cast2-2", 120), ("nature", "cast2-3", 150), ("shadow", "cast2-3", 80)]:
    FILES[f"magic_{element}"] = lambda e=element, s=source, lo=low: {
        "cast": cast(f"magic_{e}.{s}", *((1.0, 4.6) if "2-" in s else (0, 4)), lo),
        "shot": one(f"magic_{e}.shot", ALL, 1.0, 70, -14), "hit": one(f"magic_{e}.hit", ALL, 1.3, 50, -10)}

# Længste kald, angreb, smertelyd og død, laveste tone og om angreb og smerte er flere råb i samme optagelse.
MOBS = {
    "skeleton": (1.6, 1.0, .7, 1.9, 110, True), "zombie": (1.9, .9, .6, 2.2, 80, True), "human": (1.0, .6, .5, 1.5, 100, True), "vampire": (1.7, .9, .6, 2.4, 100, True),
    "ghost": (2.3, 1.1, .8, 2.7, 110, False), "wolf": (1.5, .7, .5, 1.6, 90, True), "bear": (2.2, .9, .7, 2.2, 60, True), "elk": (1.6, .7, .7, 1.8, 100, True),
    "boar": (1.3, .7, .6, 1.6, 100, True), "bat": (1.1, .7, .5, 1.1, 300, True), "rat": (.9, .7, .4, .9, 300, True), "hare": (.6, .4, .4, .8, 200, True),
    "spider": (1.2, .8, .6, 1.4, 180, True), "stone": (1.9, .9, .7, 2.3, 50, False), "slime": (1.2, .6, .5, 1.6, 90, False),
    "crab": (1.4, .9, .5, 1.9, 150, True), "demon": (2.6, 1.3, .8, 2.8, 55, True), "mad": (2.2, .9, .6, 2.1, 110, True),
}


def mob(name):
    alert, attack, hurt, death, lo, split = MOBS[name]; m = f"mob_{name}"
    many = lambda mood, most: several(f"{m}.{mood}", (1, 2), most, lo) if split else one(f"{m}.{mood}", ALL, most, lo, -16, -36)
    return {"alert": one(f"{m}.alert", ALL if name == "hare" else (1, 2, 3), alert, lo, -24, -34),
            "attack": one(f"{m}.attack", (1, 2, 3), attack, lo, -14, -32) if name == "hare" else many("attack", attack),
            "hurt": many("hurt", hurt), "death": one(f"{m}.death", (1, 2) if name == "hare" else (1, 2, 3), death, lo, -24, -36)}


def wolf():
    """To af knurrene ligger lige efter et højt glefs; uden det ville knurret drukne."""
    growls = [band(load(f"mob_wolf.alert-{k}"), 90)[int(a * SR):] for k, a in ((1, .5), (2, .5), (3, .1))]
    return mob("wolf") | {"alert": [fade(cap(g, 1.5), .06, .3) for g in growls]}


def demon():
    """Angrebene er én lyd pr. optagelse; fire i samme optagelse blev til ét langt skred."""
    return mob("demon") | {"attack": one("mob_demon.attack2", ALL, 1.3, 55, -14, -34)}


FILES |= {f"mob_{k}": (lambda k=k: mob(k)) for k in MOBS} | {"mob_wolf": wolf, "mob_demon": demon}


def build(name):
    groups, bits, at = {}, [], 0
    for group, clips in FILES[name]().items():
        groups[group] = []
        for c in clips:
            # En løkke må ikke tones ud i enderne.
            loop = group == "cast"
            c = even(c) if loop else fade(firm(c), .0015, min(.06, len(c) / SR / 4))
            groups[group].append([round(at / SR, 4), round(len(c) / SR, 4)])
            tail = c[: int(base.TAIL * SR)] if loop else np.zeros(0)
            gap = np.zeros(int(GAP * SR)); bits += [c, tail, gap]; at += len(c) + len(tail) + len(gap)
    x = np.concatenate(bits)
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

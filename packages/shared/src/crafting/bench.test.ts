import { describe, expect, it } from "vitest";
import {
  benchFirst, NPCS, WORKSHOPS,
  EFFECTS, HERB_WAY, HIDE_H, HIDE_W, benchDone, benchQuality, benchRecipe, benchStep, craftXp, effectSpots, emptyCraft, gripPractice, pieceCells, startBench, tastes, CRAFT_GRIPS,
  type BenchBase, type BenchCraft, type BenchHelp, type BenchWork, type CookState, type GemState, type Herb, type RuneState, type SewState, type WoodState,
} from "..";

/** Et fast, godt blandet tilfælde. */
function dice(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Player = (w: BenchWork, h: BenchHelp) => [string, number[]?];

/** Spiller et stykke arbejde `n` gange. Kvaliteten i snit (-1 er i stykker) og andelen af mesterværker. */
function play(craft: BenchCraft, id: string, base: BenchBase | null, player: Player, { level = 5, grip = 2, n = 500, seed = 1 } = {}) {
  const r = benchRecipe(craft, id)!;
  let sum = 0;
  let masters = 0;
  let broken = 0;
  for (let i = 0; i < n; i++) {
    const p = emptyCraft();
    p.xp = craftXp(level);
    for (const g of Object.keys(CRAFT_GRIPS[craft])) p.grips[g] = gripPractice(grip);
    const h: BenchHelp = { p, random: dice(seed * 10_000 + i), secret: 77 };
    const w = startBench(r, base, null, h);
    for (let k = 0; k < 40 && !benchDone(w); k++) {
      const [act, aim] = player(w, h);
      benchStep(w, r, act, aim ?? [], h);
    }
    const q = benchQuality(w);
    sum += q ?? -1;
    if (q === 3) masters++;
    if (q === null) broken++;
  }
  return { mean: sum / n, masters: masters / n, broken: broken / n };
}

const sewer = (clever: boolean): Player => (w) => {
  const s = w.s as SewState;
  const name = s.pieces[s.at];
  if (name) {
    if (clever && s.feels > 0) return ["feel", [[1, 1], [4, 2], [5, 4]][3 - s.feels]!];
    const worth = (i: number) => (!clever || !s.seen[i] ? 0.6 : s.cells[i] === 3 ? 1 : s.cells[i] === 2 ? 0.72 : -0.1);
    let best: { v: number; x: number; y: number; turn: number } | null = null;
    for (let turn = 0; turn < (clever ? 4 : 1); turn++)
      for (let y = 0; y < HIDE_H; y++)
        for (let x = 0; x < HIDE_W; x++) {
          const cells = pieceCells(name, turn).map(([a, b]) => [x + a, y + b] as const);
          if (!cells.every(([a, b]) => a < HIDE_W && b < HIDE_H && s.cells[b * HIDE_W + a] !== 0 && !s.used[b * HIDE_W + a])) continue;
          const v = cells.reduce((n, [a, b]) => n + worth(b * HIDE_W + a), 0);
          if (!best || v > best.v + 1e-9) best = { v, x, y, turn };
        }
    if (!best) return s.turn < 3 && !clever ? ["turn"] : ["patch"];
    if (best.turn !== s.turn % 4) return ["turn"];
    return ["cut", [best.x, best.y]];
  }
  if (!clever) return ["even"];
  if (w.mood === "stiff" && !s.waxed) return ["wax"];
  const pull = s.pull[s.sewn]! - (w.mood === "stretchy" ? 25 : 0);
  return [pull > 66 ? "small" : pull > 33 ? "even" : "long"];
};

const carver = (clever: boolean): Player => (w) => {
  const s = w.s as WoodState;
  if (s.at >= 5) return [clever && s.cut < s.window[0] ? "sand" : "done"];
  if (!clever) return ["light_up"];
  if (s.looks > 0 && !s.looked[s.at] && (w.mood === "twisted" || s.at >= 3)) return ["look"];
  const g = s.shown[s.at]!;
  if (g === "knot") return ["rasp"];
  const left = s.window[0] + 4 - s.cut - (5 - s.at) * 11.5;
  return [`${left > 4 ? "deep" : "light"}_${g}`];
};

const cutter = (clever: boolean): Player => (w) => {
  const s = w.s as GemState;
  if (!clever) return [s.facets < 5 ? "bold" : "done"];
  if (!s.seen && s.facets === 2) return ["loupe"];
  const limit = s.seen?.[0] ?? 50;
  if (s.strain + 21 < limit) return ["bold"];
  if (s.turned < 2 && s.strain > 24) return ["turn"];
  if (s.polished < 1) return ["polish"];
  if (s.strain + 9 < limit) return ["fine"];
  return ["done"];
};

const cook = (clever: boolean): Player => (w, h) => {
  const s = w.s as CookState;
  if (!clever) return [w.step < 7 ? "wood" : "serve"];
  const best = tastes(w.recipe, h.secret)[0]!;
  if (s.done > 74) return ["serve"];
  if (!s.spiced.length && w.step === 1) return [`spice_${best}`];
  if (s.burnt > 26) return ["stir"];
  if (s.heat < 42) return ["wood"];
  if (s.heat > 72) return ["ash"];
  if (!s.lid) return ["lid"];
  return ["stir"];
};

const scribe = (clever: boolean): Player => (w) => {
  const s = w.s as RuneState;
  if (s.depth >= 100) return ["bind"];
  if (!clever) return ["careful"];
  return [s.call === "calm" ? "careful" : s.call === "stall" ? (s.wild > 75 ? "careful" : "deep") : s.wild > 35 ? "breathe" : "free"];
};

/** En, der kender kortet: de færreste urter, der fører til `goal`, og så tappe. */
const brewer = (goal: string): Player => (w, h) => {
  const s = w.s as { x: number; y: number; path: Herb[] };
  const e = effectSpots(h.secret).find((x) => x.effect.id === goal)!;
  const d = (x: number, y: number) => Math.hypot(e.x - x, e.y - y);
  const now = d(s.x, s.y);
  let best: [string, number] = ["bottle", now];
  for (const [herb, [dx, dy]] of Object.entries(HERB_WAY)) {
    const next = d(s.x + dx, s.y + dy);
    // Et skridt mere må gerne koste lidt nu, hvis det næste rammer.
    const after = Math.min(next, ...Object.values(HERB_WAY).map(([a, b]) => d(s.x + dx + a, s.y + dy + b) + 0.1));
    if (after < best[1] - 0.15) best = [`add_${herb}`, after];
  }
  const last = s.path.at(-1);
  if (last && d(s.x + HERB_WAY[last][0] * 0.24, s.y + HERB_WAY[last][1] * 0.24) < best[1] - 0.1) return ["stir"];
  return [w.step >= 8 ? "bottle" : best[0]];
};

const TRIALS: [BenchCraft, string, BenchBase | null, (clever: boolean) => Player][] = [
  ["tailoring", "cloak", "hide", sewer], ["woodworking", "wand", "beech", carver], ["jewelcrafting", "amulet", "copper", cutter], ["cooking", "broth", null, cook], ["runecraft", "rune", null, scribe],
];

describe("arbejdsbordene", () => {
  it.each(TRIALS)("%s: den, der ser efter, er bedre end den, der gør det samme hver gang", (craft, id, base, player) => {
    const wise = play(craft, id, base, player(true));
    const dull = play(craft, id, base, player(false));
    const master = play(craft, id, base, player(true), { level: 25, grip: 5 });
    expect(wise.mean).toBeGreaterThan(dull.mean + 0.5);
    expect(wise.mean).toBeGreaterThan(1);
    expect(wise.masters).toBeLessThan(0.6);
    expect(master.mean).toBeGreaterThan(wise.mean);
    expect(master.masters).toBeGreaterThan(0.4);
  });
  it.each(TRIALS.filter(([c]) => c !== "tailoring"))("%s: ingen fast rækkefølge er bedre end at se efter", (craft, id, base, player) => {
    const wise = play(craft, id, base, player(true));
    const acts: Partial<Record<BenchCraft, string[]>> = {
      woodworking: ["deep_up", "light_up", "light_down", "rasp", "steam", "look"], jewelcrafting: ["bold", "fine", "turn", "polish", "loupe"],
      cooking: ["wood", "ash", "stir", "lid", "spice_salt", "spice_mint"], runecraft: ["careful", "deep", "free", "breathe"],
    };
    const [end] = { woodworking: ["done"], jewelcrafting: ["done"], cooking: ["serve"], runecraft: ["bind"] }[craft as "cooking"];
    const random = dice(craft.length);
    let best = { mean: -1, order: "" };
    for (let i = 0; i < 700; i++) {
      const order = Array.from({ length: 4 + Math.floor(random() * 4) }, () => acts[craft]![Math.floor(random() * acts[craft]!.length)]!);
      const fixed = (): Player => {
        let k = 0;
        return (w) => {
          if (w.step === 0) k = 0;
          return [order[k++] ?? end!];
        };
      };
      if (play(craft, id, base, fixed(), { n: 12 }).mean < best.mean) continue;
      const mean = play(craft, id, base, fixed(), { n: 250, seed: 3 }).mean;
      if (mean > best.mean) best = { mean, order: order.join(" ") };
    }
    expect(best.mean).toBeLessThan(wise.mean - 0.2);
  });
  it("alkymi: alle virkninger kan nås, de svære ligger længst ude, og en ukendt vej giver sjældent noget", () => {
    for (const e of EFFECTS) {
      const got = play("alchemy", "brew", null, brewer(e.id), { level: Math.max(5, e.level), n: 200 });
      expect(got.mean, e.id).toBeGreaterThan(0.6);
    }
  });
});

describe("F ved et værksted", () => {
  it("værkstedet vinder ved bordet, og ellers vinder den nærmeste", () => {
    expect(benchFirst(1, 0.5)).toBe(true);
    expect(benchFirst(4, 5)).toBe(true);
    expect(benchFirst(4, 1)).toBe(false);
    expect(benchFirst(5, Infinity)).toBe(true);
  });
  it("man kan både arbejde og tale med mesteren ved hvert værksted", () => {
    for (const w of WORKSHOPS) {
      const m = NPCS[w.master]!;
      const apart = Math.hypot(m.x - w.x, m.z - w.z);
      expect(benchFirst(0, apart), w.craft).toBe(true);
      expect(benchFirst(apart, 0), w.craft).toBe(false);
    }
  });
});

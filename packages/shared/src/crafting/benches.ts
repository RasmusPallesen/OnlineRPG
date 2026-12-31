import { ALCHEMY } from "./alchemy";
import { pickMood, type BenchBase, type BenchCraft, type BenchHelp, type BenchRecipe, type BenchRules, type BenchWork } from "./bench";
import { COOKING } from "./cooking";
import { JEWELCRAFTING } from "./jewelcrafting";
import type { RareId } from "./materials";
import { RUNECRAFT } from "./runecraft";
import { TAILORING } from "./tailoring";
import { WOODWORKING } from "./woodworking";

export const BENCH: Readonly<Record<BenchCraft, BenchRules<unknown>>> = {
  tailoring: TAILORING as BenchRules<unknown>,
  woodworking: WOODWORKING as BenchRules<unknown>,
  jewelcrafting: JEWELCRAFTING as BenchRules<unknown>,
  alchemy: ALCHEMY as BenchRules<unknown>,
  cooking: COOKING as BenchRules<unknown>,
  runecraft: RUNECRAFT as BenchRules<unknown>,
};
export const isBenchCraft = (v: unknown): v is BenchCraft => typeof v === "string" && Object.hasOwn(BENCH, v);

export function startBench(r: BenchRecipe, base: BenchBase | null, rare: RareId | null, h: BenchHelp, power = 1, mood?: string): BenchWork {
  const rules = BENCH[r.craft];
  const w: BenchWork = { craft: r.craft, recipe: r.id, base, rare, mood: mood ?? pickMood(rules.moods, h.random), step: 0, score: 0, failed: false, over: false, s: null };
  w.s = rules.start(w, r, h, power);
  return w;
}

/** Ét greb. Returnerer det, der skete, eller hvorfor det ikke kan lade sig gøre (så er intet ændret). */
export function benchStep(w: BenchWork, r: BenchRecipe, act: string, aim: readonly number[], h: BenchHelp): { say: string; ok: boolean } {
  const rules = BENCH[w.craft];
  const said = rules.step(w, r, act, aim, h);
  if (typeof said !== "string") return { say: said.no, ok: false };
  w.step++;
  let say = said;
  if (benchDone(w)) {
    const last = rules.finish?.(w, r, h);
    if (last) say += ` ${last}`;
  }
  w.score = Math.min(100, Math.max(0, w.score));
  return { say, ok: true };
}
export const benchDone = (w: BenchWork): boolean => w.failed || w.over || w.step >= BENCH[w.craft].steps;

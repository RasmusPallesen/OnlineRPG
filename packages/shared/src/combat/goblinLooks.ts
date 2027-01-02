/**
 * Goblinernes udseende efter klasse (6.164): en ridder med gryde på hovedet, en barbar med hanekam, en skygge med
 * hætte, en magiker med spids hat og en præst med lys i kronen. Modellerne bygges af scripts/blender/build_goblins.py.
 * Kun udseendet følger klassen; liv, skade og rækkevidde er monstrets egne, og serveren sender ikke mere end før.
 */
import type { CharacterModel } from "../constants";
import type { MonsterDef, MonsterKind } from "./monsters";

type Def = Pick<MonsterDef, "kind" | "model" | "attackAnimation" | "projectile">;

/** Klasserne, der er bygget til hver af de to fraktioners grundmodel. */
export const GOBLIN_MODELS: Readonly<Record<string, readonly CharacterModel[]>> = {
  goblin: ["knight", "barbarian", "rogue", "mage", "priest"],
  goblin_humbai: ["knight", "rogue", "priest"],
};

/** Flere klasser: hvert monster får én af dem ud fra sit id. Tom: den almindelige goblin uden klasse. */
export const GOBLIN_CLASSES: Readonly<Record<MonsterKind, readonly CharacterModel[]>> = {
  goblin: [],
  goblin_archer: ["rogue"],
  goblin_raider: ["barbarian"],
  goblin_chief: ["barbarian"],
  // De klanløse i Ravneskoven (6.200): i det, der var tilbage.
  stray_goblin: ["knight", "rogue", "barbarian"],
  stray_slinger: ["rogue"],
  stray_robber: ["barbarian", "knight"],
  stray_axe: ["barbarian"],
  barnas_tollman: ["knight"],
  barnas_tollmaster: ["knight"],
  barnas_sneak: ["rogue"],
  barnas_warrior: ["barbarian"],
  barnas_chief: ["barbarian"],
  // Heksene både forbander og heler, så nogle af dem er præster.
  barnas_hexer: ["mage", "priest"],
  humbai_scout: ["rogue"],
  humbai_trader: ["rogue"],
  humbai_spear: ["knight"],
  humbai_seer: ["priest"],
  humbai_leader: ["priest"],
};

export const isGoblin = (def: Pick<MonsterDef, "model">): boolean => !!def.model && def.model in GOBLIN_MODELS;

/** Goblins, der ikke står på listen (fx spilmesterens), får klasse efter det, de slås med. */
function guess(def: Def): readonly CharacterModel[] {
  if (def.attackAnimation.startsWith("Spellcast")) return ["mage", "priest"];
  if (def.attackAnimation.includes("Ranged") || def.projectile) return ["rogue"];
  return def.attackAnimation.startsWith("2H") ? ["barbarian"] : [];
}

/** Alle de modeller, arten kan vises med; den sjældne variant ligner den almindelige. */
export function goblinModels(def: Def, cls?: CharacterModel): string[] {
  const base = def.model!;
  const built = GOBLIN_MODELS[base]!;
  const listed = cls ? [cls] : (GOBLIN_CLASSES[def.kind.replace(/^rare_/, "")] ?? guess(def));
  const models = listed.filter((c) => built.includes(c)).map((c) => `${base}_${c}`);
  return models.length ? models : [base];
}

export function goblinModel(def: Def, id: string, cls?: CharacterModel): string {
  const models = goblinModels(def, cls);
  let h = 2166136261;
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return models[(h >>> 8) % models.length]!;
}

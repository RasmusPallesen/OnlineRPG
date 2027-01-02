/**
 * Menneskelige fjender (6.162): hver af dem er sin egen person, dannet ud fra monstrets id. Alle klienter regner det
 * samme ud, så serveren skal ikke sende noget. Klassen bestemmer, hvem der oftest er hvad: barbarer er store og oftest
 * mænd, landevejsrøvere er små og lette, og magikere og præster er spinkle, ældre og oftest kvinder.
 * Kun udseendet følger klassen; liv, skade og rækkevidde er monstrets egne.
 */
import { SHAPES, defaultShape, random, randomAppearance, type Appearance, type Sex, type Shape } from "../appearance";
import type { CharacterModel } from "../constants";
import type { MonsterDef } from "./monsters";

const MODEL: Record<Sex, string> = { male: "human_male", female: "human_female" };
type Def = Pick<MonsterDef, "kind" | "model" | "models">;

interface Build {
  /** Andelen af mænd, når arten kan være begge køn. */
  men: number;
  /** Lægges til den tilfældige krops skydere (højden i meter). */
  shape: Shape;
  /** Yngste alder (0-1). */
  age?: number;
}
export const CLASS_BUILD: Readonly<Record<CharacterModel, Build>> = {
  knight: { men: 0.7, shape: { height: 0.04, muscle: 0.25, shoulders: 0.3, chest: 0.25, neck: 0.2, arms: 0.2 } },
  barbarian: { men: 0.8, shape: { height: 0.13, muscle: 0.5, shoulders: 0.55, chest: 0.4, neck: 0.5, arms: 0.5, legs: 0.3, weight: 0.2, hands: 0.3, jaw: 0.3 } },
  rogue: { men: 0.5, shape: { height: -0.07, muscle: -0.1, weight: -0.35, shoulders: -0.2, arms: -0.15, legs: -0.1 } },
  mage: { men: 0.4, shape: { height: -0.02, muscle: -0.35, weight: -0.45, shoulders: -0.35, chest: -0.2, arms: -0.3 }, age: 0.25 },
  priest: { men: 0.35, shape: { height: -0.05, muscle: -0.3, weight: 0.35, shoulders: -0.25, cheeks: 0.3 }, age: 0.2 },
};
/** De glemte fanger har siddet i mørket i årevis. */
const GAUNT: Shape = { muscle: -0.3, weight: -0.8, cheeks: -0.7, cheekbones: 0.5, arms: -0.4, legs: -0.4 };

/** De bidte (6.203): store hænder, tung kæbe og brede skuldre. */
const CURSED: Shape = { height: 0.06, muscle: 0.35, weight: -0.45, shoulders: 0.5, neck: 0.35, arms: 0.4, hands: 0.6, jaw: 0.6, cheeks: -0.5, cheekbones: 0.4 };
/** Er det et menneske, der er ved at blive til en varulv? */
export const isCursed = (def: Pick<MonsterDef, "traits">): boolean => !!def.traits?.turns;

/** De gale (6.201): smittede, som ikke kan forvandle sig. Udtærede og forsømte, men stadig mennesker. */
const CRAZED: Shape = { weight: -0.65, muscle: -0.1, cheeks: -0.6, cheekbones: 0.4, hands: 0.2 };
export const isMad = (def: Pick<MonsterDef, "kind">): boolean => /^(rare_)?mad_/.test(def.kind);

/** Dem med et navn ser ens ud hver gang. */
const NAMED: Readonly<Record<string, { seed: number } & Partial<Omit<Appearance, "v" | "shape">> & { sex: Sex }>> = {
  crow_captain: { seed: 61, sex: "male", hair: "langt", beard: "fuld", hairColor: "#17120f", age: 0.35 },
  rare_crow_robber: { seed: 62, sex: "female", hair: "hestehale", hairColor: "#7d3b1e", skin: "#f3d3bd", freckles: 0.8 },
  rare_crow_archer: { seed: 63, sex: "male", hair: "karse", beard: "stubbe", hairColor: "#8d8d8d", age: 0.6 },
  rare_crow_smuggler: { seed: 64, sex: "male", hair: "skilning", beard: "gedeskaeg", hairColor: "#3a2417", age: 0.3 },
};

/** Er monstret et almindeligt menneske? Vampyrer, alfer, orker og døde har deres egne modeller. */
export const isHumanFoe = (def: Def): boolean => (def.models?.length ? def.models : [def.model]).every((m) => m === MODEL.male || m === MODEL.female);

/** Frøet for netop dette monster: et nyt monster får et nyt id og er derfor en ny person. */
export function foeSeed(def: Pick<Def, "kind">, id: string): number {
  const named = NAMED[def.kind];
  if (named) return named.seed;
  let h = 2166136261;
  for (const c of `${def.kind}:${id}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

/** Kønnet: fast, når arten kun har ét (Landstrygerske), ellers efter klassen. */
export function foeSex(def: Def, id: string, cls?: CharacterModel): Sex {
  const named = NAMED[def.kind];
  if (named) return named.sex;
  const only = new Set(def.models?.length ? def.models : [def.model]);
  if (only.size === 1) return only.has(MODEL.female) ? "female" : "male";
  return random(foeSeed(def, id) ^ 0x5bd1e995)() < (cls ? CLASS_BUILD[cls].men : 0.5) ? "male" : "female";
}
export const foeModel = (def: Def, id: string, cls?: CharacterModel): string => MODEL[foeSex(def, id, cls)];

export function foeAppearance(def: Def & Pick<MonsterDef, "faction" | "traits">, id: string, cls?: CharacterModel): Appearance {
  const { seed: _seed, ...named } = NAMED[def.kind] ?? { seed: 0 };
  const sex = foeSex(def, id, cls);
  const person = { ...randomAppearance(sex, foeSeed(def, id)), ...named };
  const build = cls && CLASS_BUILD[cls];
  const bias = build ? build.shape : def.faction === "de_glemte" ? GAUNT : isCursed(def) ? CURSED : isMad(def) ? CRAZED : {};
  const normal = defaultShape(sex);
  const shape: Shape = {};
  for (const d of SHAPES) {
    const mean = normal[d.id]!;
    // Højden spredes mindre end hos byens folk, så man kan se klassen på den.
    const own = ((person.shape[d.id] ?? mean) - mean) * (d.id === "height" ? 0.65 : 1);
    shape[d.id] = Math.round(Math.min(d.max, Math.max(d.min, mean + own + (bias[d.id] ?? 0))) * 100) / 100;
  }
  if (isMad(def)) Object.assign(person, { hair: "langt", ...(sex === "male" && { beard: "fuld" }) });
  if (isCursed(def)) Object.assign(person, { hair: "langt", eyes: "#b5862b", ...(sex === "male" && { beard: "lang" }) });
  return { ...person, shape, age: Math.max(person.age, build?.age ?? 0) };
}

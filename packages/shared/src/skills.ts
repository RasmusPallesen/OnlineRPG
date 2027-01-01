import { abilityCost } from "./combat/attributes";
import { baseKind, type MonsterDef } from "./combat/monsters";
import { sanitizeBosses, type BossRecords } from "./items/bossLoot";
import { sanitizeLines, type Lines } from "./combat/lines";
import type { SpecId } from "./combat/specs";
import type { CharacterModel } from "./constants";
import { ABILITIES, CROSS_ABILITIES, knownAbilities } from "./combat/abilities";
import { sanitizeCrafts, type Crafts } from "./crafting/progress";
import { formulaEffect, sanitizeFormulas, type Formulas } from "./crafting/runes";
import { sanitizeTonics, type Tonics } from "./crafting/tonics";

/**
 * Færdigheder, der trænes ved brug (6.159). De ligger samlet på figuren (kolonnen `characters.skills`) som
 * { færdighed: { xp, seen } }, så en ny færdighed, fx et håndværk, kun skal have et id her og ingen ny migration.
 */
export const SKILL_IDS = ["tracking"] as const;
export type SkillId = (typeof SKILL_IDS)[number];

export interface SkillProgress {
  /** Øvelse i alt; færdighedens tal (1-100) regnes ud fra den (skillValue). */
  xp: number;
  /** Det, man allerede har lært af (for sporing: monsterarter). Noget nyt lærer mest. */
  seen: string[];
}

export interface Skills extends Record<SkillId, SkillProgress> {
  /** Fagene (6.161): de vokser på deres egen måde, se crafting/progress.ts. */
  crafts?: Crafts;
  /** Den mad og den bryg, der virker lige nu (6.163). */
  tonics?: Tonics;
  /** Evner, man har skrevet om med runekunst (6.163). */
  formulas?: Formulas;
  /** Bosserne, man har slået: hvornår, forgæves forsøg og valget efter den første sejr (6.165). */
  bosses?: BossRecords;
  /** Linjerne og de krydsstile, man har fundet (6.177). */
  lines?: Lines;
}

/** Alle færdigheder går fra 1 til dette tal. */
export const MAX_SKILL = 100;
/** Så mange arter huskes højst (spilmesteren kan skabe nye). */
const MAX_SEEN = 400;

/** Øvelsen, der skal til for at komme fra `value` til det næste tal: billigt i starten, dyrere for en mester. */
const stepCost = (value: number): number => 4 + Math.floor(value / 5);

/** Øvelsen, der i alt skal til for at nå hvert tal; TOTAL[0] hører til 1. */
const TOTAL: readonly number[] = (() => {
  const out = [0];
  for (let v = 1; v < MAX_SKILL; v++) out.push(out[v - 1]! + stepCost(v));
  return out;
})();

/** Færdighedens tal (1-100) ud fra øvelsen. */
export function skillValue(xp: number): number {
  let v = 1;
  while (v < MAX_SKILL && xp >= TOTAL[v]!) v++;
  return v;
}

/** Øvelsen, der hører til et tal (1-100). */
export const skillXp = (value: number): number => TOTAL[Math.min(Math.max(value, 1), MAX_SKILL) - 1]!;

/** Hvor langt man er mod det næste tal (0-1). */
export function skillFraction(xp: number): number {
  const v = skillValue(xp);
  return v >= MAX_SKILL ? 1 : (xp - TOTAL[v - 1]!) / stepCost(v);
}

/** Loftet følger niveauet: 25 på niveau 5, 40 på niveau 10 og 100 på niveau 30. */
export const skillCap = (level: number): number => Math.min(MAX_SKILL, 10 + 3 * level);

export const emptySkills = (): Skills => Object.fromEntries(SKILL_IDS.map((id) => [id, { xp: 0, seen: [] }])) as unknown as Skills;

/** Renser gemte færdigheder; ukendte og ødelagte værdier begynder forfra. */
export function sanitizeSkills(value: unknown): Skills {
  const out = emptySkills();
  if (!value || typeof value !== "object") return out;
  for (const id of SKILL_IDS) {
    const raw = (value as Record<string, unknown>)[id] as Partial<SkillProgress> | null | undefined;
    if (!raw || typeof raw !== "object") continue;
    if (typeof raw.xp === "number" && Number.isFinite(raw.xp)) out[id].xp = Math.min(Math.max(Math.floor(raw.xp), 0), skillXp(MAX_SKILL));
    if (Array.isArray(raw.seen)) out[id].seen = [...new Set(raw.seen.filter((s): s is string => typeof s === "string"))].slice(0, MAX_SEEN);
  }
  const crafts = sanitizeCrafts((value as { crafts?: unknown }).crafts);
  if (crafts) out.crafts = crafts;
  const tonics = sanitizeTonics((value as { tonics?: unknown }).tonics);
  if (tonics) out.tonics = tonics;
  const formulas = sanitizeFormulas((value as { formulas?: unknown }).formulas, (id) => Object.hasOwn(ABILITIES, id));
  if (formulas) out.formulas = formulas;
  const bosses = sanitizeBosses((value as { bosses?: unknown }).bosses);
  if (bosses) out.bosses = bosses;
  const lines = sanitizeLines((value as { lines?: unknown }).lines, (id) => CROSS_ABILITIES.includes(id as never));
  if (lines) out.lines = lines;
  return out;
}

/** Lægger øvelse til, men aldrig over niveauets loft. Returnerer det nye tal, hvis det steg, ellers null. */
export function trainSkill(skill: SkillProgress, xp: number, level: number): number | null {
  const before = skillValue(skill.xp);
  skill.xp = Math.max(skill.xp, Math.min(skill.xp + xp, skillXp(skillCap(level))));
  const after = skillValue(skill.xp);
  return after > before ? after : null;
}

/** Hvad en evne koster figuren, når den måske er skrevet om med runekunst (6.163). */
export const castCost = (ability: { readonly id: string; readonly cost: number }, model: CharacterModel, level: number, formulas: Formulas | undefined): number =>
  Math.round(abilityCost(ability, model, level) * formulaEffect(formulas?.[ability.id]).cost);

// --- Sporing ---

/** Så langt væk ser alle monstre på minimappet (m), også dem uden sporing. */
export const SIGHT_RANGE = 40;
/** Lige efter evnen Spor rækker sansen så meget længere. */
export const TRACK_BOOST = 1.5;
/** Det samme monsters spor lærer først fra sig igen efter så mange sekunder. */
export const TRACK_AGAIN_SECONDS = 600;
/** Højst så meget øvelse for ét kig på sporene. */
export const TRACK_MAX_XP = 12;
/** Øvelse for at nedlægge et bytte, man har læst sporene af. */
export const TRACK_HUNT_XP = 3;

/** Hvad sporeren kan læse ved hvert trin. */
export const TRACKING_TIERS = [
  { id: "sense", at: 1, name: "Fornemmer spor", text: "Fjender længere væk ses som grå prikker på kortet." },
  { id: "kind", at: 15, name: "Kender arten", text: "Holder du musen over et spor, ser du, hvad det er for et væsen." },
  { id: "strength", at: 30, name: "Måler styrken", text: "Fjendernes farve viser, hvor stærke de er i forhold til dig, og du ser deres niveau." },
  { id: "champion", at: 50, name: "Finder lederne", text: "Elitefjender og sjældne fjender får deres eget mærke." },
  { id: "hunt", at: 75, name: "Mesterjæger", text: "Elitefjender og sjældne fjender uden for kortet vises i kanten, så du kan gå efter dem." },
] as const;
export type TrackingTier = (typeof TRACKING_TIERS)[number]["id"];

const TIER_AT = Object.fromEntries(TRACKING_TIERS.map((t) => [t.id, t.at])) as Record<TrackingTier, number>;
export const canRead = (value: number, tier: TrackingTier): boolean => value >= TIER_AT[tier];

/** Kan figuren spore? Skyggen fra niveau 5 og præsten fra trin 10 i linjen Straf. */
export const canTrack = (model: CharacterModel, level: number, spec: SpecId | null, lines?: Lines): boolean => knownAbilities(model, level, spec, lines).includes("track");

/** Så langt væk (m) mærkes fjender: 62 m for en begynder og 300 m for en mester, og længere lige efter evnen Spor. */
export const trackingRange = (value: number, boosted = false): number => Math.round((60 + 2.4 * value) * (boosted ? TRACK_BOOST : 1));

/** Minimappets side i pixels: alle har den mindste; en sporer kan trække den større. */
export const MAP_SIZE = 200;
export const maxMapSize = (value: number | null): number => (value === null ? MAP_SIZE : Math.round(240 + 2.6 * value));

/** Øvelsen i ét spor: en ny art lærer mest, stærke fjender mere end almindelige, og alt for svage intet. */
export function trackXp(def: Pick<MonsterDef, "kind" | "level" | "elite" | "rare">, level: number, seen: readonly string[]): number {
  if (!seen.includes(baseKind(def.kind))) return 5;
  if (def.level < level - 8) return 0;
  return def.elite || def.rare ? 3 : 1;
}

/** Husker en ny art. Returnerer, om den var ny. */
export function learnKind(skill: SkillProgress, kind: string): boolean {
  const base = baseKind(kind);
  if (skill.seen.includes(base) || skill.seen.length >= MAX_SEEN) return false;
  skill.seen.push(base);
  return true;
}

/** Et monsters styrke i forhold til en selv, som farven på niveauet i målrammen. */
export type Threat = "gray" | "green" | "yellow" | "orange" | "red";
export function threatOf(diff: number): Threat {
  if (diff >= 3) return "red";
  if (diff >= 1) return "orange";
  if (diff >= -2) return "yellow";
  if (diff >= -5) return "green";
  return "gray";
}

const DIRECTIONS = ["nord", "nordøst", "øst", "sydøst", "syd", "sydvest", "vest", "nordvest"] as const;
/** Verdenshjørnet fra `a` mod `b`: nord er +z, og øst er -x. */
export function directionTo(a: { x: number; z: number }, b: { x: number; z: number }): string {
  const turn = Math.atan2(a.x - b.x, b.z - a.z) / (Math.PI / 4);
  return DIRECTIONS[((Math.round(turn) % 8) + 8) % 8]!;
}

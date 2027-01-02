import { MONSTERS, type MonsterDef, type MonsterKind } from "../combat/monsters";
import type { CharacterModel } from "../constants";
import { meets, type Progress } from "../progression";
import { armorFamily } from "./armorTypes";
import { ITEMS, versionGroups, versionsFor, type GearSlot, type ItemId } from "./items";
import type { Equipment } from "./inventory";
import { LOOT_TABLES, MONSTER_GEAR } from "./loot";

/**
 * Bossernes udstyr (6.165). En boss er en elitefjende. Den giver udstyr én gang i døgnet pr. figur, den episke chance
 * vokser for hvert forgæves forsøg, og den første sejr giver et valg mellem tre sjældne ting.
 * Standen ligger på figuren under `characters.skills.bosses`.
 */

/** Så længe (ms) går der, før den samme boss kan give en figur udstyr igen. */
export const BOSS_GEAR_REST_MS = 24 * 3600_000;
/** Chancen for en episk ting første gang, og hvor meget den stiger for hvert forgæves forsøg. */
export const BOSS_EPIC_CHANCE = 0.04;
export const BOSS_EPIC_STEP = 0.01;
/** Så mange ting kan man vælge imellem efter den første sejr. */
export const FIRST_WIN_CHOICES = 3;

export interface BossRecord {
  /** Hvornår (ms) bossen sidst gav figuren mulighed for udstyr. */
  at: number;
  /** Forgæves forsøg på noget episk siden det sidste held. */
  tries: number;
  /** Tingene fra den første sejr, som figuren endnu ikke har valgt imellem. */
  choice?: ItemId[];
}
export type BossRecords = Record<MonsterKind, BossRecord>;

export const isBoss = (def: Pick<MonsterDef, "elite">): boolean => !!def.elite;
export const bossEpicChance = (tries: number): number => Math.min(1, BOSS_EPIC_CHANCE + BOSS_EPIC_STEP * tries);
/** Millisekunder til bossen kan give figuren udstyr igen (0 = nu). */
export const bossRest = (record: BossRecord | undefined, now: number): number => (record ? Math.max(0, record.at + BOSS_GEAR_REST_MS - now) : 0);

const MAX_RECORDS = 200;

/** Renser den gemte stand; et valg med ting, der ikke findes længere, mister dem. */
export function sanitizeBosses(value: unknown): BossRecords | undefined {
  if (!value || typeof value !== "object") return undefined;
  const out: BossRecords = {};
  for (const [kind, raw] of Object.entries(value as Record<string, Partial<BossRecord> | null>).slice(0, MAX_RECORDS)) {
    if (!raw || typeof raw !== "object" || !Number.isFinite(raw.at)) continue;
    const choice = Array.isArray(raw.choice) ? raw.choice.filter((id) => typeof id === "string" && ITEMS[id]).slice(0, FIRST_WIN_CHOICES) : [];
    out[kind] = { at: raw.at!, tries: Number.isInteger(raw.tries) ? Math.min(Math.max(raw.tries!, 0), 100) : 0, ...(choice.length > 0 ? { choice } : {}) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Alt udstyr af den sjældenhed, bossen kan give: fra dens bytte og det, den bærer. */
function bossGear(kind: MonsterKind, rarity: "rare" | "epic", model: CharacterModel, worn: Equipment, progress: Progress): ItemId[] {
  const table = (LOOT_TABLES[kind]?.entries ?? []).filter((e) => meets(e.requires, progress)).flatMap((e) => e.items);
  const carried = (MONSTER_GEAR[kind] ?? []).flatMap((r) => r.items.map(([id]) => id));
  const ids = rarity === "rare" ? [...table, ...carried] : [...table, ...(Object.keys(worn) as GearSlot[]).map((s) => worn[s]!)];
  return versionGroups(ids, model).flat().filter((id) => ITEMS[id]?.kind === "equipment" && ITEMS[id]!.rarity === rarity);
}

/** Slår om noget episk fra bossen; null, hvis det ikke lykkedes. `possible` er falsk, når den intet episk har til klassen. */
export function rollBossEpic(kind: MonsterKind, model: CharacterModel, worn: Equipment, progress: Progress, tries: number, random: () => number): { item: ItemId | null; possible: boolean } {
  const pool = bossGear(kind, "epic", model, worn, progress);
  if (pool.length === 0) return { item: null, possible: false };
  if (random() >= bossEpicChance(tries)) return { item: null, possible: true };
  return { item: pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))]!, possible: true };
}

/** Ting, der kun hører til ét bestemt sjældent monster, skal findes dér. */
const signatures = (): Set<ItemId> =>
  new Set(Object.entries(LOOT_TABLES).flatMap(([kind, t]) => (MONSTERS[kind]?.rare ? t.entries.filter((e) => e.items.length === 1).flatMap((e) => e.items.flatMap((id) => Object.values(armorFamily(id) ?? { id }))) : [])));

/**
 * De (op til) tre sjældne ting, man vælger imellem efter den første sejr: først bossens egne, derefter andre sjældne
 * ting til klassen tæt på bossens niveau. `owned` er det, figuren allerede har.
 */
export function firstWinChoices(def: Pick<MonsterDef, "kind" | "level">, model: CharacterModel, progress: Progress, owned: ReadonlySet<ItemId>, random: () => number): ItemId[] {
  const shuffled = (ids: ItemId[]) => ids.map((id) => ({ id, r: random() })).sort((a, b) => a.r - b.r).map((x) => x.id);
  const own = shuffled(bossGear(def.kind, "rare", model, {}, progress).filter((id) => !owned.has(id)));
  const special = signatures();
  const near = Object.values(ITEMS)
    .filter((i) => i.kind === "equipment" && i.rarity === "rare" && !i.crafted && !i.conjured && versionsFor(i.id, model).includes(i.id) && !owned.has(i.id) && !own.includes(i.id) && !special.has(i.id) && !i.id.startsWith("gm"))
    .filter((i) => i.level <= def.level + 2);
  const distance = (id: ItemId) => def.level - ITEMS[id]!.level;
  const rest = shuffled(near.map((i) => i.id)).sort((a, b) => Math.abs(distance(a)) - Math.abs(distance(b)));
  return [...own, ...rest].slice(0, FIRST_WIN_CHOICES);
}

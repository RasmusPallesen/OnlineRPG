import { ATTRIBUTE_IDS } from "../combat/attributes";
import { ITEMS, NO_STATS, type EquipSlot, type ItemId, type ItemStats } from "../items/items";

/** Metallerne, smeden arbejder i. Hvert giver genstanden sin egen karakter. */
export const METALS = ["copper", "bog_iron", "iron", "silver"] as const;
export type Metal = (typeof METALS)[number];
export const isMetal = (v: unknown): v is Metal => METALS.includes(v as Metal);

/** Kvaliteten: 0 jævn, 1 god, 2 fin og 3 mesterlig. */
export const QUALITY_NAMES = ["Jævn", "God", "Fin", "Mesterlig"] as const;
export type MadeQuality = 0 | 1 | 2 | 3;
export const QUALITY_FACTOR = [0.9, 1, 1.08, 1.15] as const;

export interface MetalDef {
  /** Som tillægsord foran genstanden: "kobber" i "Sværd af kobber". */
  name: string;
  /** Fagniveauet, hvor metallet er på niveau. */
  level: number;
  factor: number;
  /** Den varme (0-100), hvor metallet er villigt. */
  heat: readonly [number, number];
  /** Bliver det rigtigt hårdt af at blive hærdet? Kobber og sølv formes med hammeren alene. */
  steel: boolean;
  /** Metallets gave, efter genstandens niveau. */
  gift(level: number): Partial<ItemStats>;
  trait: string;
}

export const METAL: Record<Metal, MetalDef> = {
  copper: { name: "kobber", level: 1, factor: 0.92, heat: [38, 74], steel: false, trait: "Leder magi: intelligens og visdom", gift: (l) => ({ int: 1 + Math.floor(l / 6), wis: 1 + Math.floor(l / 6) }) },
  bog_iron: { name: "myrejern", level: 3, factor: 0.96, heat: [48, 80], steel: true, trait: "Sejt: mere liv", gift: (l) => ({ health: 2 + Math.floor(l * 0.7) }) },
  iron: { name: "jern", level: 8, factor: 1.05, heat: [56, 86], steel: true, trait: "Hårdt: mere kraft og rustning", gift: () => ({}) },
  silver: { name: "sølv", level: 12, factor: 0.98, heat: [44, 68], steel: false, trait: "Beskytter: resiliens og karisma", gift: (l) => ({ res: 1 + Math.floor(l / 4), cha: 1 + Math.floor(l / 8) }) },
};

/** Det, en håndlavet genstand husker. Mangler det, er genstanden helt almindelig. */
export interface Made {
  q: MadeQuality;
  /** Mesterens navn. */
  by: string;
  metal?: Metal;
  /** Navnet, mesteren gav den. */
  name?: string;
}

export const MAX_MADE_NAME = 24;

/** Navnet på et mesterværk, eller null, hvis det ikke duer: bogstaver, mellemrum, bindestreg og apostrof. */
export function cleanMadeName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= MAX_MADE_NAME && /^\p{L}[\p{L}\p{M} '-]*$/u.test(name) ? name : null;
}

/** Renser det gemte. Kun udstyr kan være håndlavet. */
export function sanitizeMade(raw: unknown, id: ItemId): Made | undefined {
  if (!raw || typeof raw !== "object" || ITEMS[id]?.kind !== "equipment") return undefined;
  const r = raw as Partial<Made>;
  if (!Number.isInteger(r.q) || typeof r.by !== "string" || !r.by) return undefined;
  const name = cleanMadeName(r.name);
  return {
    q: Math.min(Math.max(r.q as number, 0), 3) as MadeQuality,
    by: r.by.slice(0, 40),
    ...(isMetal(r.metal) ? { metal: r.metal } : {}),
    ...(name ? { name } : {}),
  };
}

export const sameMade = (a: Made | undefined, b: Made | undefined): boolean =>
  a === b || (!!a && !!b && a.q === b.q && a.by === b.by && a.metal === b.metal && a.name === b.name);

/** Genstandens tal med kvalitet og metal regnet med. */
export function statsOf(id: ItemId, made?: Made): Partial<ItemStats> {
  const def = ITEMS[id];
  const stats = def?.stats ?? {};
  if (!def || !made) return stats;
  const metal = made.metal ? METAL[made.metal] : undefined;
  const factor = QUALITY_FACTOR[made.q] * (metal?.factor ?? 1);
  const out: Partial<ItemStats> = {};
  for (const [k, v] of Object.entries(stats) as [keyof ItemStats, number][]) out[k] = Math.max(1, Math.round(v * factor));
  for (const [k, v] of Object.entries(metal?.gift(def.level) ?? {}) as [keyof ItemStats, number][]) out[k] = (out[k] ?? 0) + v;
  return out;
}

export type EquipmentMade = Partial<Record<EquipSlot, Made>>;

/** Summen af det, en spiller har på. */
export function gearStats(equipment: Partial<Record<EquipSlot, ItemId>>, made: EquipmentMade = {}): ItemStats {
  const total = { ...NO_STATS };
  for (const [slot, id] of Object.entries(equipment) as [EquipSlot, ItemId | undefined][]) {
    if (!id) continue;
    const s = statsOf(id, made[slot]);
    total.power += s.power ?? 0;
    total.armor += s.armor ?? 0;
    total.health += s.health ?? 0;
    for (const a of ATTRIBUTE_IDS) total[a] += s[a] ?? 0;
  }
  return total;
}

/** Navnet, som det vises: mesterværkets eget, eller "Sværd af jern". */
export function itemTitle(id: ItemId, made?: Made): string {
  const name = ITEMS[id]?.name ?? id;
  if (made?.name) return made.name;
  return made?.metal ? `${name} af ${METAL[made.metal].name}` : name;
}

/** "Mesterlig · sværd af jern · smedet af Asta" */
export function madeText(id: ItemId, made: Made): string {
  const what = made.name ? ` ${itemTitle(id, { ...made, name: undefined }).toLocaleLowerCase("da")}` : " kvalitet";
  return `${QUALITY_NAMES[made.q]}${what} · smedet af ${made.by}`;
}

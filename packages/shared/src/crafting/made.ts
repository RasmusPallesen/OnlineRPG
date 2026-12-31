import { ATTRIBUTE_IDS } from "../combat/attributes";
import { ITEMS, NO_STATS, type EquipSlot, type ItemId, type ItemStats } from "../items/items";
import { sameRune, sanitizeRune, type Rune } from "./runes";
import { isRareId, type RareId } from "./materials";

/** Metallerne, smeden arbejder i. Hvert giver genstanden sin egen karakter. */
export const METALS = ["copper", "bog_iron", "iron", "silver"] as const;
export type Metal = (typeof METALS)[number];
export const isMetal = (v: unknown): v is Metal => METALS.includes(v as Metal);

/** Kvaliteten: 0 jævn, 1 god, 2 fin og 3 mesterlig. */
export const QUALITY_NAMES = ["Jævn", "God", "Fin", "Mesterlig"] as const;
export type MadeQuality = 0 | 1 | 2 | 3;
export const QUALITY_FACTOR = [0.9, 1, 1.08, 1.15] as const;

/** Et råstof, en genstand kan være lavet af. Metaller, træ, skind og stof har hver deres egen karakter. */
export interface StuffDef {
  /** Som det står efter genstanden: "kobber" i "Sværd af kobber". */
  name: string;
  /** Fagniveauet, hvor råstoffet er på niveau. */
  level: number;
  factor: number;
  /** Råstoffets gave, efter genstandens niveau. */
  gift(level: number): Partial<ItemStats>;
  trait: string;
}

export interface MetalDef extends StuffDef {
  /** Den varme (0-100), hvor metallet er villigt. */
  heat: readonly [number, number];
  /** Bliver det rigtigt hårdt af at blive hærdet? Kobber og sølv formes med hammeren alene. */
  steel: boolean;
}

export const METAL: Record<Metal, MetalDef> = {
  copper: { name: "kobber", level: 1, factor: 0.92, heat: [38, 74], steel: false, trait: "Leder magi: intelligens og visdom", gift: (l) => ({ int: 1 + Math.floor(l / 6), wis: 1 + Math.floor(l / 6) }) },
  bog_iron: { name: "myrejern", level: 3, factor: 0.96, heat: [48, 80], steel: true, trait: "Sejt: mere liv", gift: (l) => ({ health: 2 + Math.floor(l * 0.7) }) },
  iron: { name: "jern", level: 8, factor: 1.05, heat: [56, 86], steel: true, trait: "Hårdt: mere kraft og rustning", gift: () => ({}) },
  silver: { name: "sølv", level: 12, factor: 0.98, heat: [44, 68], steel: false, trait: "Beskytter: resiliens og karisma", gift: (l) => ({ res: 1 + Math.floor(l / 4), cha: 1 + Math.floor(l / 8) }) },
};

export const SOFT_STUFF = ["linen", "hide", "pelt", "silk"] as const;
export const WOODS = ["pine", "willow", "beech", "oak"] as const;
export const JEWEL_METALS = ["copper", "silver", "gold"] as const;
export type Stuff = Metal | (typeof SOFT_STUFF)[number] | (typeof WOODS)[number] | "gold";

export const STUFF: Record<Stuff, StuffDef> = {
  ...METAL,
  gold: { name: "guld", level: 10, factor: 1.05, trait: "Folk lytter: karisma", gift: (l) => ({ cha: 1 + Math.floor(l / 5) }) },
  linen: { name: "lærred", level: 1, factor: 0.92, trait: "Let om tanken: intelligens og visdom", gift: (l) => ({ int: 1 + Math.floor(l / 7), wis: 1 + Math.floor(l / 7) }) },
  hide: { name: "skind", level: 1, factor: 0.97, trait: "Smidigt: smidighed", gift: (l) => ({ agi: 1 + Math.floor(l / 6) }) },
  pelt: { name: "pels", level: 5, factor: 1, trait: "Varmt: liv og resiliens", gift: (l) => ({ health: 2 + Math.floor(l * 0.4), res: 1 + Math.floor(l / 9) }) },
  silk: { name: "silke", level: 12, factor: 1.04, trait: "Fanger magi: intelligens og smidighed", gift: (l) => ({ int: 1 + Math.floor(l / 5), agi: 1 + Math.floor(l / 8) }) },
  pine: { name: "fyr", level: 1, factor: 0.94, trait: "Let i hånden: smidighed", gift: (l) => ({ agi: 1 + Math.floor(l / 8) }) },
  willow: { name: "pil", level: 3, factor: 0.96, trait: "Hvisker: intelligens og visdom", gift: (l) => ({ int: 1 + Math.floor(l / 7), wis: 1 + Math.floor(l / 7) }) },
  beech: { name: "bøg", level: 5, factor: 0.99, trait: "Tæt: mere liv", gift: (l) => ({ health: 2 + Math.floor(l * 0.6) }) },
  oak: { name: "eg", level: 8, factor: 1.05, trait: "Hårdt: mere kraft og rustning", gift: () => ({}) },
};
export const isStuff = (v: unknown): v is Stuff => typeof v === "string" && Object.hasOwn(STUFF, v);

/** Stenene, en juvelkunstner kan slibe og indfatte. */
export const GEMS = ["quartz", "garnet", "amber", "moonstone", "ruby"] as const;
export type Gem = (typeof GEMS)[number];
export const isGem = (v: unknown): v is Gem => GEMS.includes(v as Gem);
export const GEM: Record<Gem, StuffDef> = {
  quartz: { name: "bjergkrystal", level: 1, factor: 1, trait: "Intelligens", gift: (l) => ({ int: 1 + Math.floor(l / 6) }) },
  garnet: { name: "granat", level: 4, factor: 1, trait: "Styrke", gift: (l) => ({ str: 1 + Math.floor(l / 6) }) },
  amber: { name: "rav", level: 6, factor: 1, trait: "Liv", gift: (l) => ({ health: 4 + Math.floor(l * 0.8) }) },
  moonstone: { name: "månesten", level: 9, factor: 1, trait: "Visdom og resiliens", gift: (l) => ({ wis: 1 + Math.floor(l / 8), res: 1 + Math.floor(l / 10) }) },
  ruby: { name: "rubin", level: 13, factor: 1, trait: "Kraft", gift: (l) => ({ power: 2 + Math.floor(l / 6) }) },
};

/** Hvad de sjældne grundstoffer gør ved en genstand. */
export const RARE: Record<RareId, { trait: string; gift(level: number): Partial<ItemStats> }> = {
  wild_heart: { trait: "Vildt: liv og styrke", gift: (l) => ({ health: 6 + Math.floor(l * 0.9), str: 1 + Math.floor(l / 8) }) },
  grave_glow: { trait: "Husker de døde: visdom og intelligens", gift: (l) => ({ wis: 2 + Math.floor(l / 7), int: 1 + Math.floor(l / 8) }) },
  war_steel: { trait: "Vil i krig: kraft", gift: (l) => ({ power: 3 + Math.floor(l / 5) }) },
  elf_tear: { trait: "Lyser svagt: intelligens og karisma", gift: (l) => ({ int: 2 + Math.floor(l / 7), cha: 1 + Math.floor(l / 8) }) },
  blood_stone: { trait: "Tørster: kraft og liv", gift: (l) => ({ power: 2 + Math.floor(l / 7), health: 3 + Math.floor(l * 0.4) }) },
  ever_rime: { trait: "Koldt: rustning og resiliens", gift: (l) => ({ armor: 2 + Math.floor(l / 4), res: 1 + Math.floor(l / 8) }) },
  odd_luck: { trait: "Skævt held: smidighed og karisma", gift: (l) => ({ agi: 2 + Math.floor(l / 7), cha: 1 + Math.floor(l / 8) }) },
};

/** Det, en håndlavet genstand husker. Mangler det, er genstanden helt almindelig. */
export interface Made {
  q: MadeQuality;
  /** Mesterens navn. Tomt, når genstanden er købt eller fundet og kun har fået en rune eller en sten. */
  by: string;
  /** Råstoffet. Hedder "metal", fordi smedene var først. */
  metal?: Stuff;
  /** Navnet, mesteren gav den. */
  name?: string;
  /** Det sjældne grundstof, der blev lagt i. */
  rare?: RareId;
  /** Den indfattede sten og dens slibning. */
  gem?: { id: Gem; q: MadeQuality };
  rune?: Rune;
}

export const MAX_MADE_NAME = 24;

/** Navnet på et mesterværk, eller null, hvis det ikke duer: bogstaver, mellemrum, bindestreg og apostrof. */
export function cleanMadeName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= MAX_MADE_NAME && /^\p{L}[\p{L}\p{M} '-]*$/u.test(name) ? name : null;
}

const quality = (v: unknown): MadeQuality => Math.min(Math.max(Number.isInteger(v) ? (v as number) : 0, 0), 3) as MadeQuality;

/** Renser det gemte. Kun udstyr og ting, der er lavet i et fag, kan være håndlavet. */
export function sanitizeMade(raw: unknown, id: ItemId): Made | undefined {
  const def = ITEMS[id];
  if (!raw || typeof raw !== "object" || !def || (def.kind !== "equipment" && !(def.crafted && def.kind === "consumable"))) return undefined;
  const r = raw as Partial<Made>;
  if (!Number.isInteger(r.q) || typeof r.by !== "string") return undefined;
  const name = cleanMadeName(r.name);
  const rune = def.kind === "equipment" ? sanitizeRune(r.rune) : undefined;
  const gem = def.kind === "equipment" && isGem(r.gem?.id) ? { id: r.gem.id, q: quality(r.gem.q) } : undefined;
  if (!r.by && !rune && !gem) return undefined;
  return {
    q: quality(r.q),
    by: r.by.slice(0, 40),
    ...(isStuff(r.metal) ? { metal: r.metal } : {}),
    ...(name ? { name } : {}),
    ...(isRareId(r.rare) ? { rare: r.rare } : {}),
    ...(gem ? { gem } : {}),
    ...(rune ? { rune } : {}),
  };
}

export const sameMade = (a: Made | undefined, b: Made | undefined): boolean =>
  a === b ||
  (!!a && !!b && a.q === b.q && a.by === b.by && a.metal === b.metal && a.name === b.name && a.rare === b.rare && a.gem?.id === b.gem?.id && a.gem?.q === b.gem?.q && sameRune(a.rune, b.rune));

/** Genstandens tal med kvalitet, råstof, sten og grundstof regnet med. */
export function statsOf(id: ItemId, made?: Made): Partial<ItemStats> {
  const def = ITEMS[id];
  const stats = def?.stats ?? {};
  if (!def || !made) return stats;
  const stuff = made.metal ? STUFF[made.metal] : undefined;
  const factor = QUALITY_FACTOR[made.q] * (stuff?.factor ?? 1);
  const out: Partial<ItemStats> = {};
  for (const [k, v] of Object.entries(stats) as [keyof ItemStats, number][]) out[k] = Math.max(1, Math.round(v * factor));
  const add = (gift: Partial<ItemStats>, by = 1) => {
    for (const [k, v] of Object.entries(gift) as [keyof ItemStats, number][]) out[k] = (out[k] ?? 0) + Math.max(1, Math.round(v * by));
  };
  if (stuff) add(stuff.gift(def.level));
  if (made.rare) add(RARE[made.rare].gift(def.level));
  if (made.gem) add(GEM[made.gem.id].gift(def.level), GEM_QUALITY[made.gem.q]);
  return out;
}
/** Slibningen betyder meget for en sten. */
const GEM_QUALITY = [0.6, 1, 1.35, 1.7] as const;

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
  return made?.metal ? `${name} af ${STUFF[made.metal].name}` : name;
}

/** Hvordan man siger, at noget er lavet af én, efter faget. */
const verbOf = (id: ItemId): string => (ITEMS[id]?.kind === "consumable" ? (id.startsWith("dish_") ? "lavet" : "brygget") : /^forged_/.test(id) ? "smedet" : /^tail_/.test(id) ? "syet" : /^wood_/.test(id) ? "skåret" : "lavet");

/** "Mesterlig · sværd af jern · smedet af Asta". Tomt for noget, ingen har lavet. */
export function madeText(id: ItemId, made: Made): string {
  if (!made.by) return "";
  const what = made.name ? ` ${itemTitle(id, { ...made, name: undefined }).toLocaleLowerCase("da")}` : " kvalitet";
  return `${QUALITY_NAMES[made.q]}${what} · ${verbOf(id)} af ${made.by}`;
}

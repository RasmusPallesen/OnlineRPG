import type { ItemId } from "../items/items";
import { GEM, GEMS, JEWEL_METALS, SOFT_STUFF, STUFF, WOODS, type Gem, type MadeQuality, type Stuff } from "./made";
import type { MaterialId, Pouch, RareId } from "./materials";
import { craftLevel, gripLevel, type CraftId, type CraftProgress } from "./progress";
import { SMITH_MARKS } from "./smithing";

/**
 * Det fælles arbejdsbord for skrædderi, træarbejde, juvelkunst, alkymi, madlavning og runekunst (6.163). Hvert fag har
 * sine egne regler (BenchRules), men de deles om opskrifter, lære, håndelag, værkbog og vinduet i klienten.
 */
export type BenchCraft = Exclude<CraftId, "mining" | "smithing">;

export interface BenchRecipe {
  craft: BenchCraft;
  id: string;
  name: string;
  /** Fagniveauet, hvor opskriften er på niveau. */
  level: number;
  /** Råstofferne, man kan vælge mellem, og hvor mange stykker der går til. Tom liste: ingen. */
  bases: readonly (Stuff & MaterialId)[] | readonly Gem[];
  amount: number;
  extra: Pouch;
  /** Det, der kommer ud af det: en genstand, et materiale, eller en ændring af noget, man har. */
  item?: ItemId;
  material?: MaterialId;
  count: number;
  target?: "gem" | "rune" | "formula";
  text?: string;
}

type Extra = Partial<Pick<BenchRecipe, "item" | "material" | "count" | "target" | "text">>;
const maker =
  (craft: BenchCraft, bases: BenchRecipe["bases"], prefix: string) =>
  (id: string, name: string, level: number, amount: number, extra: Pouch, more: Extra = {}): BenchRecipe => ({
    craft, id, name, level, bases: amount > 0 ? bases : [], amount, extra, count: 1, ...(more.material || more.target ? {} : { item: `${prefix}_${id}` }), ...more,
  });

const sew = maker("tailoring", SOFT_STUFF, "tail");
const cut = maker("woodworking", WOODS, "wood");
const gem = maker("jewelcrafting", JEWEL_METALS, "jewel");
const cook = maker("cooking", [], "dish");

export const BENCH_RECIPES: readonly BenchRecipe[] = [
  sew("gloves", "Handsker", 1, 2, { thread: 1 }),
  sew("shoes", "Bløde sko", 2, 2, { thread: 1 }),
  sew("cap", "Hue", 3, 2, { thread: 1 }),
  sew("cloak", "Kappe", 5, 3, { thread: 2 }),
  sew("pouch", "Bæltetaske", 6, 3, { thread: 2, sinew: 1 }),
  sew("robe", "Kåbe", 7, 4, { thread: 2, silk: 1 }),
  sew("vest", "Vams", 7, 4, { thread: 2, sinew: 1 }),
  sew("trousers", "Bukser", 9, 4, { thread: 2, sinew: 1 }),
  sew("shoulders", "Skulderstykke", 11, 4, { thread: 2, horn: 1 }),
  sew("boots", "Støvler", 12, 4, { thread: 2, sinew: 2 }),
  sew("mantle", "Stormkappe", 14, 6, { thread: 3, sinew: 2, silk: 1 }),
  sew("pack", "Rejsetaske", 15, 6, { thread: 4, sinew: 3, horn: 1 }),

  cut("haft", "Skæfter", 1, 2, {}, { material: "haft", count: 2, text: "Til smeden, eller til dig selv. Godt arbejde giver flere." }),
  cut("firewood", "Brænde", 1, 1, {}, { item: "firewood", count: 2, text: "Tørt og kløvet. Godt arbejde giver flere stykker." }),
  cut("shield", "Træskjold", 2, 3, { hide: 1 }),
  cut("staff", "Vandrestav", 3, 3, { sinew: 1 }),
  cut("wand", "Tryllestav", 5, 2, { quartz: 1 }),
  cut("figure", "Træfigur", 6, 1, { sinew: 1 }),
  cut("crossbow", "Armbrøst", 7, 4, { sinew: 2, horn: 1 }),
  cut("bow", "Langbue", 9, 4, { sinew: 3, horn: 1 }),
  cut("greatstaff", "Højstav", 12, 5, { sinew: 1, horn: 1, quartz: 2 }),
  cut("tower", "Tårnskjold", 13, 6, { pelt: 1, sinew: 2 }),

  gem("ring", "Ring", 1, 2, {}),
  gem("earring", "Ørering", 3, 1, { quartz: 1 }),
  gem("amulet", "Amulet", 5, 2, { quartz: 1, sinew: 1 }),
  { craft: "jewelcrafting", id: "inset", name: "Indfatning", level: 6, bases: GEMS, amount: 1, extra: { copper: 1 }, count: 1, target: "gem", text: "Slib en sten, og sæt den i et stykke udstyr fra din taske. Der er kun plads til én." },
  gem("signet", "Seglring", 9, 3, { garnet: 1 }),
  gem("circlet", "Pandebånd", 11, 3, { quartz: 2, moonstone: 1 }),
  gem("collar", "Halskæde", 14, 4, { garnet: 1, amber: 1 }),

  cook("porridge", "Grød", 1, 0, { grain: 2 }, { count: 2 }),
  cook("skewer", "Grillspyd", 1, 0, { meat: 2 }, { count: 2 }),
  cook("soup", "Svampesuppe", 4, 0, { mushroom: 2, roots: 1 }, { count: 2 }),
  cook("broth", "Nældesuppe", 5, 0, { nettle: 2, roots: 1, meat: 1 }, { count: 2 }),
  cook("stew", "Jægergryde", 8, 0, { meat: 3, roots: 2, salt: 1 }, { count: 2 }),
  cook("pie", "Vildttærte", 12, 0, { meat: 3, grain: 3, salt: 1 }, { count: 2 }),
  cook("feast", "Gæstebud", 16, 0, { meat: 4, roots: 3, grain: 3, salt: 2 }, { count: 5 }),

  { craft: "alchemy", id: "brew", name: "En ny bryg", level: 1, bases: [], amount: 0, extra: {}, count: 2, text: "Sæt kedlen over. Hver urt flytter bryggen sin egen vej, og ude i tågen ligger virkningerne og venter. Ingen kan sige dig hvor." },

  { craft: "runecraft", id: "rune", name: "Skriv en rune", level: 1, bases: [], amount: 0, extra: { ink: 1, aether: 2 }, count: 1, target: "rune", text: "En sætning på et stykke udstyr: når noget sker, så gør noget. Den gamle rune forsvinder." },
  { craft: "runecraft", id: "formula", name: "Skriv en evne om", level: 3, bases: [], amount: 0, extra: { ink: 2, aether: 3 }, count: 1, target: "formula", text: "Gør en af dine egne evner lettere, tungere eller hurtigere, eller giv den et ekko." },
];

const BY_KEY = new Map(BENCH_RECIPES.map((r) => [`${r.craft}:${r.id}`, r]));
export const benchRecipe = (craft: unknown, id: unknown): BenchRecipe | undefined => BY_KEY.get(`${craft as string}:${id as string}`);
export const benchRecipes = (craft: BenchCraft): BenchRecipe[] => BENCH_RECIPES.filter((r) => r.craft === craft);

export type BenchBase = Stuff | Gem;
export const baseInfo = (b: BenchBase) => (Object.hasOwn(GEM, b) ? GEM[b as Gem] : STUFF[b as Stuff]);
/** Er råstoffet et af dem, opskriften tager? (null, når den ikke tager noget) */
export function validBase(r: BenchRecipe, base: unknown): BenchBase | null | undefined {
  if (r.bases.length === 0) return null;
  return (r.bases as readonly string[]).includes(base as string) ? (base as BenchBase) : undefined;
}
export const benchKey = (id: string, base?: string | null): string => (base ? `${id}:${base}` : id);
export const benchTask = (r: BenchRecipe, base?: BenchBase | null, more = 0): number => Math.max(r.level, base ? baseInfo(base).level : 1, more);

export function benchCost(r: BenchRecipe, base?: BenchBase | null, rare?: RareId | null): Pouch {
  const cost: Pouch = { ...r.extra };
  if (base) cost[base] = (cost[base] ?? 0) + r.amount;
  if (rare) cost[rare] = (cost[rare] ?? 0) + 1;
  return cost;
}
export const benchTitle = (r: BenchRecipe, base?: BenchBase | null): string => (base ? (r.target ? `${r.name}: ${baseInfo(base).name}` : `${r.name} af ${baseInfo(base).name}`) : r.name);

// --- Det, hvert fags regler svarer på ---

export interface Meter {
  label: string;
  value: number;
  tone?: string;
  tip?: string;
  /** Det gode felt, når man kan se det. */
  window?: readonly [number, number];
  marks?: readonly number[];
}

export interface BenchAct {
  id: string;
  name: string;
  text: string;
  grip: string;
  /** Det koster den, ud over det, arbejdet begyndte med. */
  cost?: Pouch;
  /** Et sted på billedet skal vælges (skind). */
  aim?: boolean;
}

/** Det, klienten tegner over målerne. */
export type BenchPicture =
  | {
      kind: "hide"; w: number; h: number;
      /** Et tegn pr. felt: "#" hul, "." ukendt, "o" jævnt, "*" fint, "-" tyndt, "x" klippet ud. */
      cells: string;
      /** Mønsterdelen, der skal lægges nu, som [x, y] fra øverste venstre hjørne. */
      piece: readonly (readonly [number, number])[] | null;
      stuff: string;
    }
  | { kind: "wood"; grain: string; at: number; cuts: string; stuff: string }
  | { kind: "gem"; facets: number; stone: string; strain: number }
  | {
      kind: "map"; x: number; y: number; trail: readonly (readonly [number, number])[];
      places: readonly { x: number; y: number; name: string; known: boolean }[];
      /** Så langt (i kortets enheder) kan man skimte omkring sig. */
      sight: number;
    }
  | { kind: "pot"; heat: number; done: number; smoke: number }
  | { kind: "rune"; depth: number; wild: number };

export interface BenchWork {
  craft: BenchCraft;
  recipe: string;
  base: BenchBase | null;
  rare: RareId | null;
  /** Emnets sind (MOODS). */
  mood: string;
  step: number;
  score: number;
  /** Gik det i stykker? */
  failed: boolean;
  /** Er det lagt fra sig som færdigt? */
  over: boolean;
  /** Fagets egen tilstand. */
  s: unknown;
}

export interface Mood {
  sign: string;
  lesson: string;
  chance: number;
}

/** Det, reglerne skal vide om verden og den, der arbejder. */
export interface BenchHelp {
  p: CraftProgress;
  random: () => number;
  /** Verdenens hemmelighed: den bestemmer, hvor virkningerne ligger, og hvilke krydderier retterne holder af. */
  secret: number;
}

export interface BenchRules<S> {
  /** Så mange greb er der plads til. */
  steps: number;
  moods: Readonly<Record<string, Mood>>;
  start(w: BenchWork, r: BenchRecipe, h: BenchHelp, power: number): S;
  acts(w: BenchWork & { s: S }, r: BenchRecipe, h: BenchHelp): BenchAct[];
  /** Ét greb: ændrer arbejdet og siger, hvad der skete. En afvisning koster ikke noget greb. */
  step(w: BenchWork & { s: S }, r: BenchRecipe, act: string, aim: readonly number[], h: BenchHelp): string | { no: string };
  /** Det sidste, der regnes med, når arbejdet er lagt fra sig. */
  finish?(w: BenchWork & { s: S }, r: BenchRecipe, h: BenchHelp): string | null;
  meters(w: BenchWork & { s: S }, r: BenchRecipe, h: BenchHelp): Meter[];
  picture(w: BenchWork & { s: S }, r: BenchRecipe, h: BenchHelp): BenchPicture;
  /** Et tegn på, hvad der er værd at gøre nu. */
  sign?(w: BenchWork & { s: S }, r: BenchRecipe, h: BenchHelp): string | null;
}

/** Hvor god man er til netop dette: rutinen fra niveauet og fradraget for det, der er over én. */
export const footing = (level: number, task: number): number => Math.max(-15, Math.min(12, (level - task) * (level < task ? 5 : 1.5)));
/** Et øvet greb virker stærkere og svinger mindre. */
export const touch = (p: CraftProgress, grip: string) => gripLevel(p.grips[grip]) - 1;
export const strength = (p: CraftProgress, grip: string): number => 1 + 0.06 * touch(p, grip);
export const swing = (h: BenchHelp, grip: string, wide = 0.3): number => 1 + (h.random() - 0.5) * (wide - (wide / 6) * touch(h.p, grip));

export function pickMood(moods: Readonly<Record<string, Mood>>, random: () => number): string {
  let roll = random();
  const ids = Object.keys(moods);
  return ids.find((m) => (roll -= moods[m]!.chance) < 0) ?? ids[0]!;
}

export const benchStart = (w: Pick<BenchWork, "recipe" | "base">, r: BenchRecipe, p: CraftProgress, more = 0): number => 18 + footing(craftLevel(p.xp), benchTask(r, w.base, more));

export const QUALITY_MARKS = SMITH_MARKS;
export const benchQuality = (w: BenchWork): MadeQuality | null => (w.failed ? null : (QUALITY_MARKS.filter((m) => w.score >= m).length as MadeQuality));
export const benchExecution = (w: BenchWork): number => (w.failed ? 0.5 : 0.5 + Math.min(1, w.score / 90));
/** Et bestemt tal mellem 0 og 1 ud fra verdenens hemmelighed. */
export function secretRoll(secret: number, key: string): number {
  let h = (secret ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

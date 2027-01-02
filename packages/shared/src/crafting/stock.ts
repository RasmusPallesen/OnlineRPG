import { ITEMS, type ItemId } from "../items/items";
import { NPCS, type NpcId } from "../npc/npcs";
import { QUESTS } from "../npc/quests";
import { EFFECTS, HERBS, knownPath, pathCost, type Herb } from "./alchemy";
import { BENCH_RECIPES, baseInfo, benchCost, benchTask, type BenchBase } from "./bench";
import { SPICES } from "./cooking";
import { FAMILIES, SALVAGE, type Family } from "./harvest";
import { METALS, type Made } from "./made";
import { MATERIALS, MATERIAL_IDS, RARE_IDS, type MaterialId, type Pouch } from "./materials";
import { ORE_LEVEL } from "./mining";
import { CRAFT_IDS, craftLevel, emptyCraft, type CraftId, type Crafts } from "./progress";
import { SMITH_AHEAD, SMITH_RECIPES, smithCost, smithName, smithTask } from "./smithing";

/**
 * Overblikket over fagenes ting (6.186): hvordan materialerne hører sammen, hvor de kommer fra, hvad de bruges til, og
 * hvad pungen rækker til. Alt regnes ud fra opskrifterne og fundstederne, så teksten ikke kan komme bagud.
 */
export const MATERIAL_GROUPS: readonly { id: string; name: string; ids: readonly MaterialId[] }[] = [
  { id: "ore", name: "Malm og sten", ids: ["copper", "bog_iron", "iron", "silver", "gold", "coal", "stone"] },
  { id: "gem", name: "Ædelsten", ids: ["quartz", "garnet", "amber", "moonstone", "ruby"] },
  { id: "wood", name: "Træ", ids: ["pine", "willow", "beech", "oak", "haft"] },
  { id: "hide", name: "Skind og stof", ids: ["hide", "pelt", "sinew", "horn", "bone", "silk", "linen", "thread"] },
  { id: "herb", name: "Urter og æter", ids: ["yarrow", "nettle", "mint", "mushroom", "henbane", "moonflower", "venom", "aether", "oil", "ink"] },
  { id: "food", name: "Madvarer", ids: ["meat", "grain", "roots", "salt"] },
  { id: "rare", name: "Sjældne grundstoffer", ids: RARE_IDS },
];

const FAMILY_NAMES: Record<Family, string> = {
  beast: "vildt", vermin: "smådyr", serpent: "slanger og igler", crawler: "edderkopper", undead: "udøde", vampire: "vampyrer", orc: "orker", goblin: "gobliner", fey: "nisser, ellefolk og lygtemænd", frost: "frostånder", folk: "røvere og andre mennesker",
  stone: "gargoyler", shell: "krabber", wood: "skovdæmoner",
};
const HERB_PLACE: Partial<Record<Herb, string>> = {
  yarrow: "på engen", nettle: "på engen og ved vandet", mint: "ved vandkanten", mushroom: "i tæt skov", henbane: "i tæt skov og ved klosteret", moonflower: "på engen, i skoven og ved klosteret, kun om natten",
};
const TREE: Partial<Record<MaterialId, string>> = { pine: "gran og fyr", willow: "piletræer", beech: "bøgetræer", oak: "egetræer" };

export interface Source {
  kind: "mine" | "gather" | "monster" | "craft" | "buy" | "salvage";
  text: string;
  craft?: CraftId;
}

const list = (parts: readonly string[]): string => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} og ${parts.at(-1)}` : (parts[0] ?? ""));
const lower = (s: string) => s.toLocaleLowerCase("da");

/** Alle de måder, man kan få et materiale på. */
export function materialSources(id: MaterialId): Source[] {
  const out: Source[] = [];
  if (ORE_LEVEL[id]) out.push({ kind: "mine", craft: "mining", text: `Årer i klipperne${id === "iron" || id === "silver" ? " ved højlandets fod mod nordøst" : ""} (niveau ${ORE_LEVEL[id]})` });
  if (id === "stone") out.push({ kind: "mine", craft: "mining", text: "Følger med, når du hugger en åre" });
  if (id === "quartz" || id === "garnet") out.push({ kind: "mine", craft: "mining", text: `Sidder i årerne${id === "garnet" ? ", dybt inde" : ""}. Kløv stenen for at få den hel ud` });
  if (TREE[id]) out.push({ kind: "gather", craft: "woodworking", text: `Skær grene af ${TREE[id]}` });
  if (id === "amber") out.push({ kind: "gather", craft: "woodworking", text: "En sjælden gang i gamle træer, når du skærer grene" });
  const place = HERB_PLACE[id as Herb];
  if (place) out.push({ kind: "gather", craft: "alchemy", text: `Gror ${place}` });
  const from = (Object.keys(FAMILIES) as Family[])
    .flatMap((f) => FAMILIES[f].yields.filter(([m]) => m === id).map(([, chance]) => ({ f, chance })))
    .sort((a, b) => b.chance - a.chance)
    .map(({ f }) => FAMILY_NAMES[f]);
  if (id === "pelt") out.push({ kind: "monster", text: "Fra ulve, bjørne og elge" });
  if (from.length > 0) out.push({ kind: "monster", text: `Fra ${list(from)}` });
  const rare = (Object.keys(FAMILIES) as Family[]).filter((f) => FAMILIES[f].rare === id);
  if (rare.length > 0) out.push({ kind: "monster", text: `Sjældent fra ${list(rare.map((f) => FAMILY_NAMES[f]))}, oftest fra eliter og sjældne fjender` });
  for (const r of BENCH_RECIPES) if (r.material === id) out.push({ kind: "craft", craft: r.craft, text: "Laves i træarbejde" });
  for (const e of EFFECTS) if (e.material === id) out.push({ kind: "craft", craft: "alchemy", text: "Brygges i alkymi" });
  const { price, seller } = MATERIALS[id];
  if (price && seller) out.push({ kind: "buy", text: `Købes hos ${NPCS[SELLERS[seller]]!.name} (${price} sølv)` });
  const scrap = Object.keys(SALVAGE).filter((item) => SALVAGE[item]![id]);
  if (scrap.length > 0) out.push({ kind: "salvage", text: `Skil ad: ${list(scrap.map((item) => lower(ITEMS[item]!.name)))}` });
  return out;
}
const SELLERS: Record<NonNullable<(typeof MATERIALS)[MaterialId]["seller"]>, NpcId> = { smithing: "brand", tailoring: "hedvig", cooking: "kirstine", runecraft: "eskil" };

export interface Use {
  craft: CraftId;
  text: string;
}

/** Hvad hvert fag bruger materialet til. */
export function materialUses(id: MaterialId): Use[] {
  const out: Use[] = [];
  const isRare = (RARE_IDS as readonly string[]).includes(id);
  const say = (craft: CraftId, text: string) => out.push({ craft, text });
  for (const craft of CRAFT_IDS) {
    if (craft === "mining") continue;
    if (isRare) {
      if (craft === "smithing" || craft === "tailoring" || craft === "jewelcrafting" || craft === "woodworking") say(craft, "Kan lægges i et stykke udstyr og give det sit eget præg");
      else if (craft === "runecraft") say(craft, "En voldsom rune kræver ét");
      else if (craft === "alchemy" && id === "elf_tear") say(craft, "Kan samle en bryg");
      continue;
    }
    if (craft === "smithing") {
      if ((METALS as readonly string[]).includes(id)) say(craft, "Råstof til alt, hvad der smedes");
      const extra = SMITH_RECIPES.filter((r) => r.extra[id]);
      if (extra.length === SMITH_RECIPES.length) say(craft, "Skal bruges hver gang");
      else if (extra.length > 0) say(craft, list(extra.map(smithName)));
      if (id === "oil") say(craft, "Hærder stålet blidere end vand");
      continue;
    }
    const recipes = BENCH_RECIPES.filter((r) => r.craft === craft);
    const base = recipes.filter((r) => (r.bases as readonly string[]).includes(id));
    if (base.length > 0) say(craft, base.length === 1 ? base[0]!.name : "Kan vælges som råstof");
    const extra = recipes.filter((r) => r.extra[id] && !base.includes(r));
    if (extra.length > 0) say(craft, list(extra.map((r) => r.name)));
    if (craft === "alchemy" && (HERBS as readonly string[]).includes(id)) say(craft, "Flytter bryggen sin egen vej i kedlen");
    if (craft === "cooking" && (SPICES as readonly string[]).includes(id)) say(craft, "Krydderi, man kan komme i gryden");
  }
  return out;
}

const cached = <T>(make: (id: MaterialId) => T) => {
  const seen = new Map<MaterialId, T>();
  return (id: MaterialId): T => {
    let v = seen.get(id);
    if (v === undefined) seen.set(id, (v = make(id)));
    return v;
  };
};
/** Fagene, materialet hører til: dem, der bruger det, og dem, der skaffer det. */
export const materialCrafts = cached((id: MaterialId): ReadonlySet<CraftId> => new Set([...materialUses(id).map((u) => u.craft), ...materialSources(id).flatMap((s) => (s.craft ? [s.craft] : []))]));

export interface Option {
  /** Råstoffets navn, eller null, når opskriften ikke har noget valg. */
  base: string | null;
  stuff?: BenchBase;
  cost: Pouch;
  /** Så mange gange rækker pungen. */
  times: number;
  /** Det, der mangler til én gang. */
  lacks: Pouch;
}
export interface Plan {
  craft: CraftId;
  key: string;
  name: string;
  item?: ItemId;
  level: number;
  /** Det, der står om opskriften, når den ikke giver en genstand. */
  text?: string;
  options: Option[];
}

export const timesFor = (pouch: Pouch, cost: Pouch): number => Math.min(...MATERIAL_IDS.filter((id) => cost[id]).map((id) => Math.floor((pouch[id] ?? 0) / cost[id]!)));
function option(pouch: Pouch, stuff: BenchBase | null, cost: Pouch): Option {
  const lacks: Pouch = {};
  for (const id of MATERIAL_IDS) if ((cost[id] ?? 0) > (pouch[id] ?? 0)) lacks[id] = cost[id]! - (pouch[id] ?? 0);
  return { base: stuff && baseInfo(stuff).name, ...(stuff ? { stuff } : {}), cost, lacks, times: timesFor(pouch, cost) };
}

/** Alle opskrifter, man er dygtig nok til, med hvor langt pungen rækker. Af brygge kun dem, man selv har fundet vejen til. */
export function craftPlans(pouch: Pouch, crafts: Crafts = {}): Plan[] {
  const reach = (craft: CraftId) => craftLevel(crafts[craft]?.xp ?? 0) + SMITH_AHEAD;
  const out: Plan[] = [];
  const add = (p: Plan) => p.options.length > 0 && out.push(p);
  for (const r of SMITH_RECIPES)
    add({ craft: "smithing", key: `smithing:${r.id}`, name: smithName(r), item: r.item, level: r.level, options: METALS.filter((m) => smithTask(r, m) <= reach("smithing")).map((m) => option(pouch, m, smithCost(r, m))) });
  for (const r of BENCH_RECIPES) {
    if (r.craft === "alchemy") continue;
    const bases: readonly (BenchBase | null)[] = r.bases.length > 0 ? r.bases : [null];
    add({
      craft: r.craft, key: `${r.craft}:${r.id}`, name: r.name, level: r.level, ...(r.item ? { item: r.item } : {}), ...(r.text ? { text: r.text } : {}),
      options: bases.filter((b) => benchTask(r, b) <= reach(r.craft)).map((b) => option(pouch, b, benchCost(r, b))),
    });
  }
  for (const e of EFFECTS) {
    const path = knownPath(crafts.alchemy ?? emptyCraft(), e.id);
    if (path) add({ craft: "alchemy", key: `alchemy:${e.id}`, name: e.name, level: e.level, ...(e.item ? { item: e.item } : {}), ...(e.material ? { text: MATERIALS[e.material].text } : {}), options: [option(pouch, null, pathCost(path))] });
  }
  return out;
}

const PRODUCTS: ReadonlySet<ItemId> = new Set([...SMITH_RECIPES, ...BENCH_RECIPES, ...EFFECTS].flatMap((r) => (r.item ? [r.item] : [])));
/** Kommer genstanden fra et fag, eller har et fag været ved den? */
export const isCraftItem = (id: ItemId, made?: Made): boolean => !!made || PRODUCTS.has(id);

/** Materialerne, de igangværende quests skal have afleveret. */
export function questMaterials(active: Iterable<string>): Pouch {
  const out: Pouch = {};
  for (const q of active) for (const o of QUESTS[q]?.objectives ?? []) if (o.type === "material") out[o.material] = (out[o.material] ?? 0) + o.count;
  return out;
}

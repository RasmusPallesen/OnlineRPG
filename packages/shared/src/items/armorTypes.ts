import type { CharacterModel } from "../constants";
import type { ItemDef, ItemSlot, ItemStats } from "./items";

/**
 * De fem slags rustning (6.198), fra den letteste til den tungeste. Typen afgør, hvem der kan bære den: `classes` på
 * genstanden regnes ud fra ARMOR_CLASSES, så alle steder, der spørger om klassen, følger reglen af sig selv.
 *
 * En rustning, der falder for alle, findes i flere udgaver (en familie): samme niveau, plads og sjældenhed, men hver
 * sin type. Byttelinjer, handlende og quests nævner kun den ene; versionsFor finder den, klassen har brug for.
 */
export const ARMOR_TYPES = ["cloth", "leather", "bone", "mail", "plate"] as const;
export type ArmorType = (typeof ARMOR_TYPES)[number];

export const ARMOR_TYPE_NAMES: Record<ArmorType, string> = { cloth: "Stof", leather: "Læder", bone: "Knogle", mail: "Ringbrynje", plate: "Plade" };

export const ARMOR_CLASSES: Record<ArmorType, readonly CharacterModel[]> = {
  cloth: ["knight", "barbarian", "mage", "rogue", "priest"],
  leather: ["knight", "barbarian", "rogue", "priest"],
  bone: ["knight", "rogue", "priest"],
  mail: ["knight", "rogue"],
  plate: ["knight"],
};

/** De typer, klassen får som bytte og belønning. Den første er klassens egen: den, en quest giver. */
export const SOUGHT_ARMOR: Record<CharacterModel, readonly ArmorType[]> = {
  knight: ["plate", "mail"],
  barbarian: ["leather"],
  mage: ["cloth"],
  rogue: ["leather", "mail", "bone"],
  priest: ["cloth", "bone"],
};

/** De pladser, hvor en genstand har en rustningstype. Kapper, masker, smykker og skjolde har ingen. */
export const ARMOR_SLOTS = ["head", "shoulders", "chest", "arms", "hands", "waist", "legs", "feet"] as const satisfies readonly ItemSlot[];
export type ArmorSlot = (typeof ARMOR_SLOTS)[number];
export const isArmorSlot = (slot: unknown): slot is ArmorSlot => ARMOR_SLOTS.some((s) => s === slot);
export const isArmorType = (v: unknown): v is ArmorType => ARMOR_TYPES.some((t) => t === v);

/** Klasserne på en genstand af denne type (udeladt = alle, som i ItemDef). */
export const armorClasses = (type: ArmorType): Pick<ItemDef, "classes"> => (type === "cloth" ? {} : { classes: ARMOR_CLASSES[type] });

/** Hvad klassen kan bære, den tungeste sidst. */
export const wearable = (model: CharacterModel): ArmorType[] => ARMOR_TYPES.filter((t) => ARMOR_CLASSES[t].includes(model));

/** Rustning og liv i forhold til plade. Det, der mangler i rustning, kommer delvist igen som kraft. */
const ARMOR_FACTOR: Record<ArmorType, number> = { cloth: 0.44, leather: 0.6, bone: 0.73, mail: 0.87, plate: 1 };
const HEALTH_FACTOR: Record<ArmorType, number> = { cloth: 0.72, leather: 0.83, bone: 0.9, mail: 0.95, plate: 1 };
const POWER_PER_ARMOR = 0.2;
const ATTRIBUTES: Record<ArmorType, readonly ["res" | "agi" | "int" | "wis", "str" | "agi" | "wis"]> = {
  cloth: ["int", "wis"], leather: ["agi", "str"], bone: ["wis", "agi"], mail: ["agi", "str"], plate: ["res", "str"],
};

/** Den samme rustning i en anden type: lettere giver mere kraft, tungere mere rustning og liv. */
export function convertStats(stats: Partial<ItemStats>, from: ArmorType, to: ArmorType): Partial<ItemStats> {
  const armor = Math.max(1, Math.round(((stats.armor ?? 0) * ARMOR_FACTOR[to]) / ARMOR_FACTOR[from]));
  const power = Math.max(0, Math.round((stats.power ?? 0) + POWER_PER_ARMOR * ((stats.armor ?? 0) - armor)));
  const health = Math.round(((stats.health ?? 0) * HEALTH_FACTOR[to]) / HEALTH_FACTOR[from]);
  const points = (stats.str ?? 0) + (stats.res ?? 0) + (stats.agi ?? 0) + (stats.int ?? 0) + (stats.wis ?? 0);
  const [first, second] = ATTRIBUTES[to];
  const out: Partial<ItemStats> = { armor, power, health, [first]: Math.floor(points / 2), [second]: Math.ceil(points / 2), cha: stats.cha ?? 0 };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v));
}

/** Navnet på hver del efter typen ("Blodlinjens ringhætte"). */
const PIECES: Record<ArmorType, Record<ArmorSlot, string>> = {
  cloth: { head: "hat", chest: "kåbe", legs: "stofbukser", shoulders: "skulderslag", arms: "armbind", hands: "stofhandsker", waist: "skærf", feet: "stofsko" },
  leather: { head: "hætte", chest: "lædervest", legs: "læderbukser", shoulders: "læderskuldre", arms: "armlæder", hands: "læderhandsker", waist: "læderbælte", feet: "læderstøvler" },
  bone: { head: "kraniehjelm", chest: "knoglebrynje", legs: "knoglebenskinner", shoulders: "knogleskuldre", arms: "knoglearmskinner", hands: "knoglehandsker", waist: "knoglebælte", feet: "knoglestøvler" },
  mail: { head: "ringhætte", chest: "ringbrynje", legs: "ringbukser", shoulders: "ringskuldre", arms: "ringærmer", hands: "ringhandsker", waist: "ringbælte", feet: "ringstøvler" },
  plate: { head: "pladehjelm", chest: "pladebrynje", legs: "pladebenskinner", shoulders: "pladeskuldre", arms: "pladearmskinner", hands: "pladehandsker", waist: "pladebælte", feet: "pladestøvler" },
};
/** Formen på en menneskefigur (human/gear.ts i klienten). Knogle har pladens form i knoglens farve. */
export const ARMOR_STYLES: Record<ArmorType, Record<Exclude<ArmorSlot, "head">, string>> = {
  cloth: { chest: "kaabe", legs: "stofbukser", shoulders: "skulderslag", arms: "stofbind", hands: "stofhandsker", waist: "skaerf", feet: "stofsko" },
  leather: { chest: "laedervest", legs: "laederbukser", shoulders: "laederskuldre", arms: "laederbracers", hands: "laederhandsker", waist: "laederbaelte", feet: "laederstoevler" },
  bone: { chest: "pladebrynje", legs: "pladeben", shoulders: "pigskuldre", arms: "pladebracers", hands: "laederhandsker", waist: "kampbaelte", feet: "pelsstoevler" },
  mail: { chest: "ringbrynje", legs: "ringbukser", shoulders: "laederskuldre", arms: "pladebracers", hands: "laederhandsker", waist: "laederbaelte", feet: "laederstoevler" },
  plate: { chest: "pladebrynje", legs: "pladeben", shoulders: "pladeskuldre", arms: "pladearme", hands: "pladehandsker", waist: "kampbaelte", feet: "pladestoevler" },
};
const HEAD_MODELS: Record<ArmorType, string> = { cloth: "mage_hat", leather: "skeleton_rogue_hood", bone: "skeleton_warrior_helmet", mail: "knight_helmet", plate: "knight_helmet" };

interface Group {
  /** Hvem rustningen hører til. */
  owner: string;
  /** Genstandene i items.ts, der findes i flere udgaver. */
  items: readonly string[];
  /** De udgaver, der findes (udeladt = alle fem). */
  types?: readonly ArmorType[];
  colors: Record<ArmorType, string>;
}

const GROUPS: readonly Group[] = [
  { owner: "Vandrerens", items: ["leather_bracers", "leather_belt", "walking_boots"], types: ["cloth"], colors: { cloth: "#8f8468", leather: "#7a4f2a", bone: "#d8ccb0", mail: "#9aa0a8", plate: "#a7adb5" } },
  { owner: "Gravrøverens", items: ["skeleton_helmet", "chainmail", "leather_leggings"], colors: { cloth: "#5f6b5a", leather: "#6b4a2c", bone: "#dcd2b8", mail: "#a9b6c4", plate: "#9aa4ae" } },
  { owner: "Skeletkongens", items: ["bone_crown", "bone_plate", "bone_greaves"], colors: { cloth: "#8c8470", leather: "#7d6a4c", bone: "#eee4c8", mail: "#b0aa98", plate: "#c0baa6" } },
  { owner: "Hedevandrerens", items: ["heath_shoulders", "heath_bracers", "heath_gloves", "heath_belt", "heath_boots"], colors: { cloth: "#6a5f7a", leather: "#5f4a36", bone: "#cfc4a8", mail: "#7f8a96", plate: "#8c96a0" } },
  { owner: "Vættens", items: ["wight_helm", "wight_mail", "wight_greaves"], colors: { cloth: "#4a5a5e", leather: "#4f4638", bone: "#c4bda6", mail: "#7f8a96", plate: "#717c88" } },
  { owner: "Askevandrerens", items: ["ash_crown", "ash_plate", "ash_greaves", "ash_shoulders", "ash_bracers", "ash_gloves", "ash_belt", "ash_boots"], colors: { cloth: "#5c3a30", leather: "#3f2f26", bone: "#a89e8c", mail: "#5a5652", plate: "#3f3a36" } },
  { owner: "Askefyrstens", items: ["warlords_crown", "warlords_plate"], colors: { cloth: "#4a1c18", leather: "#2e211b", bone: "#8f8474", mail: "#45403c", plate: "#2e2a28" } },
  { owner: "Blodlinjens", items: ["bloodline_helm", "bloodline_plate", "bloodline_greaves"], colors: { cloth: "#6a1a24", leather: "#4a1e20", bone: "#b8a090", mail: "#6e4a4c", plate: "#5a1e24" } },
  { owner: "Jernkæbens", items: ["ironjaw_helm", "ironjaw_shoulders", "ironjaw_belt"], colors: { cloth: "#6a3a26", leather: "#5a3a28", bone: "#cabd9a", mail: "#4a4038", plate: "#57504a" } },
  { owner: "Lindormens", items: ["lindworm_belt"], types: ["cloth"], colors: { cloth: "#a0582c", leather: "#a0582c", bone: "#a0582c", mail: "#a0582c", plate: "#a0582c" } },
  { owner: "Høvdingens", items: ["warlord_plate"], colors: { cloth: "#5a2a22", leather: "#4f3726", bone: "#c8bb98", mail: "#4c463e", plate: "#3e3832" } },
];

export type ArmorFamily = Partial<Record<ArmorType, string>>;
const FAMILIES = new Map<string, ArmorFamily>();
const VERSIONS = new Set<string>();

/** Samler genstande, der er den samme ting i hver sin type. */
export function addFamily(family: ArmorFamily) {
  for (const id of Object.values(family)) FAMILIES.set(id, family);
}
export const armorFamily = (id: string): ArmorFamily | undefined => FAMILIES.get(id);
/** En udgave, der er dannet ud fra en anden genstand. Spilmesteren får kun den oprindelige på sin liste. */
export const isArmorVersion = (id: string): boolean => VERSIONS.has(id);

/** Danner de manglende udgaver af rustningerne i GROUPS. */
export function armorVersions(items: readonly ItemDef[]): ItemDef[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return GROUPS.flatMap((g) =>
    g.items.flatMap((id) => {
      const base = byId.get(id);
      const from = base?.armorType;
      const slot = base?.slot;
      if (!base || !from || !isArmorSlot(slot)) throw new Error(`${id} mangler en rustningstype`);
      const types = (g.types ?? ARMOR_TYPES).filter((t) => t !== from);
      const made = types.map((t): ItemDef => ({
        id: `${id}_${t}`, name: `${g.owner} ${PIECES[t][slot]}`, kind: "equipment", stack: 1, rarity: base.rarity, level: base.level, slot, value: base.value,
        armorType: t, ...armorClasses(t), stats: convertStats(base.stats ?? {}, from, t),
        visual: slot === "head" ? { model: HEAD_MODELS[t] } : { tint: g.colors[t], style: ARMOR_STYLES[t][slot] },
      }));
      for (const v of made) VERSIONS.add(v.id);
      addFamily({ [from]: id, ...Object.fromEntries(made.map((v) => [v.armorType!, v.id])) });
      return made;
    }),
  );
}

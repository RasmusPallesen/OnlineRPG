import { isCharacterModel } from "../constants";
import { ATTRIBUTE_IDS } from "../combat/attributes";
import { armorClasses, isArmorSlot, isArmorType, type ArmorType } from "./armorTypes";
import { ITEM_SLOTS, ITEMS, MAX_STACK, type ItemDef, type ItemStats, type Rarity } from "./items";

/**
 * Genstande skabt af spilmesteren (se generated.ts). De lægges ind i ITEMS ved start (fra alle sessioner,
 * så ingen figur mister noget, når en ny session begynder) og sendes til klienterne.
 */
export const GENERATED_ITEMS: ItemDef[] = [];

export function registerGeneratedItems(items: readonly ItemDef[]) {
  const table = ITEMS as Record<string, ItemDef>;
  for (const item of items) {
    if (Object.hasOwn(table, item.id) && !GENERATED_ITEMS.some((g) => g.id === item.id)) continue; // rører aldrig kodens genstande
    table[item.id] = item;
    const at = GENERATED_ITEMS.findIndex((g) => g.id === item.id);
    if (at >= 0) GENERATED_ITEMS[at] = item;
    else GENERATED_ITEMS.push(item);
  }
}

const RARITIES: readonly Rarity[] = ["common", "uncommon", "rare", "epic"];
/** Rustning fra før de fem typer (6.198): efter klasserne, ellers som den genstand, den ligner. */
function guessArmor(slot: string, classes: readonly string[] | undefined, visual: ItemDef["visual"]): ArmorType {
  if (classes?.length) return classes.includes("mage") ? "cloth" : classes.includes("barbarian") ? "leather" : classes.includes("priest") ? "cloth" : classes.includes("rogue") ? "mail" : "plate";
  const look = JSON.stringify(visual);
  return Object.values(ITEMS).find((i) => i.slot === slot && i.armorType && !i.id.startsWith("gm") && JSON.stringify(i.visual) === look)?.armorType ?? "cloth";
}

const ID_PATTERN = /^[a-z0-9_]{3,40}$/;
const STAT_KEYS: readonly (keyof ItemStats)[] = [...ATTRIBUTE_IDS, "power", "armor", "health"];

/** Renser genstande, der kommer udefra (serverens besked til klienten, den gemte log): alt ugyldigt udelades. */
export function sanitizeGeneratedItems(raw: readonly unknown[]): ItemDef[] {
  const out: ItemDef[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    // Relikvier: ting at samle til quests (ingen værdi, ingen stats; kun de to ikoner, spillet har).
    if (o.kind === "junk") {
      const icon = o.icon === "bone" || o.icon === "crystal" ? o.icon : null;
      const junkRarity = o.rarity === "uncommon" ? "uncommon" : "common";
      if (typeof o.id === "string" && ID_PATTERN.test(o.id) && typeof o.name === "string" && icon) {
        out.push({
          id: o.id,
          name: o.name.slice(0, 40),
          ...(typeof o.description === "string" ? { description: o.description.slice(0, 200) } : {}),
          rarity: junkRarity,
          kind: "junk",
          level: 1,
          icon,
          stack: MAX_STACK,
          value: Number.isInteger(o.value) ? Math.min(Math.max(o.value as number, 0), 20) : 1,
        });
      }
      continue;
    }
    const slot = ITEM_SLOTS.find((s) => s === o.slot);
    const rarity = RARITIES.find((x) => x === o.rarity);
    if (typeof o.id !== "string" || !ID_PATTERN.test(o.id) || typeof o.name !== "string" || !slot || !rarity) continue;
    const level = Number.isInteger(o.level) ? Math.min(Math.max(o.level as number, 1), 50) : 1;
    const value = Number.isInteger(o.value) ? Math.min(Math.max(o.value as number, 0), 100000) : 1;
    const stats: Partial<ItemStats> = {};
    if (o.stats && typeof o.stats === "object") {
      for (const key of STAT_KEYS) {
        const v = (o.stats as Record<string, unknown>)[key];
        if (typeof v === "number" && Number.isFinite(v) && v !== 0) stats[key] = Math.min(Math.max(Math.round(v), -500), 500);
      }
    }
    const v = o.visual as Record<string, unknown> | undefined;
    const visual = v && typeof v.model === "string" && /^[a-z0-9_]{1,40}$/.test(v.model) ? { model: v.model } : v && typeof v.tint === "string" && /^#[0-9a-fA-F]{6}$/.test(v.tint) ? { tint: v.tint } : undefined;
    const classes = Array.isArray(o.classes) ? o.classes.filter(isCharacterModel) : undefined;
    const armorType = !isArmorSlot(slot) ? undefined : isArmorType(o.armorType) ? o.armorType : guessArmor(slot, classes, visual);
    const suits = Array.isArray(o.suits) ? o.suits.filter(isCharacterModel) : armorType && !o.armorType ? classes : undefined;
    out.push({
      id: o.id,
      name: o.name.slice(0, 40),
      ...(typeof o.description === "string" ? { description: o.description.slice(0, 200) } : {}),
      rarity,
      kind: "equipment",
      slot,
      ...(o.twoHanded === true ? { twoHanded: true } : {}),
      ...(armorType ? { armorType, ...armorClasses(armorType) } : classes && classes.length > 0 ? { classes } : {}),
      ...(armorType && suits && suits.length > 0 ? { suits } : {}),
      level,
      stats,
      ...(visual ? { visual } : {}),
      stack: 1,
      value,
    });
  }
  return out;
}

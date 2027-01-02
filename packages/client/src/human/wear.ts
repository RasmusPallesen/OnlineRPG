/** Spillets genstande på en konfigureret figur: hvilken udstyrsstil (gear.ts) hver genstand vises som. */
import { ARMOR_STYLES, ITEMS, type ItemDef } from "@onlinerpg/shared";
import type { GearSlot } from "./gear";
import type { Recipe, Slot } from "./recipe";

/** Første mønster, der passer på genstandens id, vinder; "" er resten. */
const STYLES: Record<Exclude<GearSlot, "head">, ReadonlyArray<readonly [RegExp, string]>> = {
  chest: [[/robe|mantle|smock/, "kaabe"], [/plate/, "pladebrynje"], [/mail/, "ringbrynje"], [/vest|jerkin|apron/, "laedervest"], [/shirt/, "skjorte"]],
  legs: [[/trousers|weave/, "stofbukser"], [/leather|hide/, "laederbukser"], [/greaves/, "pladeben"]],
  shoulders: [[/padded|cloth|wool/, "skulderslag"], [/heath|leather|hide/, "laederskuldre"], [/ash|bone|steel|plate/, "pladeskuldre"]],
  back: [[/shroud|ash/, "heltekappe"], [/./, "kappe"]],
  arms: [[/leather|hide/, "laederbracers"], [/cloth|weave/, "stofbind"], [/./, "pladebracers"]],
  hands: [[/gauntlets|ash|plate/, "pladehandsker"], [/cloth|weave/, "stofhandsker"], [/./, "laederhandsker"]],
  waist: [[/ash|steel/, "kampbaelte"], [/cloth|sash/, "skaerf"], [/./, "laederbaelte"]],
  feet: [[/ash|plate|steel/, "pladestoevler"], [/cloth/, "stofsko"], [/shoes/, "sko"], [/hide|fur/, "pelsstoevler"], [/./, "laederstoevler"]],
};
/** Hovedtøj, der har sin egen form i gear.ts; resten hænges på hovedet som genstandens model. */
const HEAD: Readonly<Record<string, string>> = { knight_helmet: "ridderhjelm", barbarian_hat: "hornhjelm", skeleton_rogue_hood: "haette" };
/** Ukendte genstande (fx spilmesterens): efter rustningens type. */
function byType(slot: GearSlot, item: ItemDef): string | null {
  return slot === "chest" || slot === "legs" || slot === "shoulders" ? ARMOR_STYLES[item.armorType ?? "mail"][slot] : null;
}

/** Pladser → genstands-id'er ("" = intet). `hat`: hovedtøjet hænges på som model, og håret klippes til under det. */
export function wornGear(equipment: Partial<Record<Slot, string>>): { gear: Recipe["gear"]; hat: boolean } {
  const gear: Recipe["gear"] = {};
  let hat = false;
  for (const [slot, id] of Object.entries(equipment) as Array<[Slot, string]>) {
    // Våben og skjolde holdes i hænderne (CharacterView).
    if (slot === "mainHand" || slot === "offHand") continue;
    const item = id ? ITEMS[id] : undefined;
    if (!item) continue;
    if (slot === "head") {
      const model = item.visual && "model" in item.visual ? item.visual.model : "";
      if (!model) continue;
      hat = !HEAD[model];
      gear.head = { style: HEAD[model] ?? "hat" };
      continue;
    }
    const visual = item.visual && "tint" in item.visual ? item.visual : undefined;
    const style = visual?.style ?? STYLES[slot].find(([re]) => re.test(id))?.[1] ?? byType(slot, item);
    if (!style) continue;
    gear[slot] = { style, ...(visual && { color: visual.tint, ...(visual.trim && { trim: visual.trim }) }) };
  }
  return { gear, hat };
}

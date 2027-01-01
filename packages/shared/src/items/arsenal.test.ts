import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import type { CharacterModel } from "../constants";
import { ARSENAL_ITEMS, ARSENAL_LOOT, ARSENAL_TIERS } from "./arsenal";
import { rollBossEpic } from "./bossLoot";
import { baseModel, isSetModel } from "./itemModels";
import { ITEMS, ITEM_SLOTS, type ItemDef } from "./items";
import { DEFAULT_LOOT_TABLES, LOOT_TABLES } from "./loot";
import { weaponOfDef } from "./weapons";

const CLASSES: CharacterModel[] = ["knight", "barbarian", "mage", "rogue", "priest"];
const usable = (i: ItemDef, c: CharacterModel) => !i.classes || i.classes.includes(c);
const equipment = Object.values(ITEMS).filter((i) => i.kind === "equipment" && !i.id.startsWith("gm"));

describe("arsenalet til niveau 16-30", () => {
  it("har egne id'er og navne, og alle modeller hører til et sæt", () => {
    expect(new Set(ARSENAL_ITEMS.map((i) => i.id)).size).toBe(ARSENAL_ITEMS.length);
    const names = equipment.map((i) => i.name);
    for (const i of ARSENAL_ITEMS) {
      expect(ITEMS[i.id], i.id).toBe(i);
      expect(names.filter((n) => n === i.name), i.name).toHaveLength(1);
      expect(i.id.length, i.id).toBeLessThanOrEqual(40);
      if (i.visual && "model" in i.visual) expect(isSetModel(i.visual.model), i.id).toBe(true);
    }
  });

  it("alle klasser kan fylde hver eneste plads på niveau 22, 26 og 30", () => {
    for (const c of CLASSES)
      for (const [from, to] of [[19, 22], [23, 26], [27, 30]] as const)
        for (const slot of ITEM_SLOTS) expect(equipment.some((i) => i.slot === slot && i.level >= from && i.level <= to && usable(i, c)), `${c} ${slot} ${from}-${to}`).toBe(true);
  });

  it("hver våbenlinje har våben på alle fire trin", () => {
    const types = ["1h_sword", "2h_sword", "2h_spear", "1h_axe", "1h_axe_offhand", "2h_axe", "knife", "knife_offhand", "1h_crossbow", "2h_bow", "1h_wand", "2h_staff", "spellbook"];
    for (const t of ARSENAL_TIERS)
      for (const type of types)
        expect(equipment.some((i) => i.visual && "model" in i.visual && baseModel(i.visual.model) === type && Math.abs(i.level - t.level) <= 2), `${type} ${t.level}`).toBe(true);
  });

  it("våbnene er stærkere for hvert trin og virker som deres type", () => {
    for (const type of ["sword", "greataxe", "knife", "bow", "wand"]) {
      const power = ARSENAL_TIERS.map((t) => ITEMS[`${t.family}set_${type}`]!.stats!.power!);
      expect([...power].sort((a, b) => a - b), type).toEqual(power);
    }
    expect(weaponOfDef(ITEMS.giantset_bow)).toMatchObject({ kind: "ranged", reach: 24 });
    expect(weaponOfDef(ITEMS.bloodset_staff)?.kind).toBe("focus");
    expect(weaponOfDef(ITEMS.orcset_shield)).toBeNull();
  });

  it("alt kan findes: linjerne peger på rigtige monstre, og Stamfaderen har noget episk til alle klasser", () => {
    const found = new Set(Object.values(DEFAULT_LOOT_TABLES).flatMap((t) => t.entries.flatMap((e) => e.items)));
    for (const i of ARSENAL_ITEMS) expect(found.has(i.id), i.id).toBe(true);
    for (const l of ARSENAL_LOOT) for (const kind of l.kinds) expect(MONSTERS[kind] && LOOT_TABLES[kind], kind).toBeTruthy();
    for (const c of CLASSES) expect(rollBossEpic("progenitor", c, {}, { level: 30 } as never, 0, () => 0).possible, c).toBe(true);
  });
});

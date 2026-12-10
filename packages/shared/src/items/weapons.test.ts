import { describe, expect, it } from "vitest";
import { BAG_SIZE, Inventory, ITEMS, autoAttackDamage, autoWeapon, meleeWeaponIn, starterInventory, weaponOf, UNARMED_WEAPON } from "../index";

describe("våbentyper", () => {
  it("alle våben har en type, og alle våben i højre hånd kan slå eller skyde (stave er trylleredskaber)", () => {
    for (const def of Object.values(ITEMS)) {
      if (def.kind !== "equipment" || def.slot !== "mainHand") continue;
      expect(weaponOf(def.id), def.id).not.toBeNull();
    }
  });

  it("buer, lanser og dobbeltøkser fylder begge hænder og passer til hver sin klasse", () => {
    for (const [id, cls] of [["hunting_bow", "rogue"], ["ash_longbow", "rogue"], ["gloom_bow", "rogue"], ["spear", "knight"], ["templar_lance", "knight"], ["double_axe", "barbarian"], ["reaver_double_axe", "barbarian"]] as const) {
      expect(ITEMS[id]!.twoHanded, id).toBe(true);
      expect(ITEMS[id]!.classes, id).toEqual([cls]);
    }
    expect(weaponOf("hunting_bow")!.kind).toBe("ranged");
    expect(weaponOf("templar_lance")!.reach).toBeGreaterThan(weaponOf("worn_sword")!.reach);
  });

  it("en bue tager skjoldet eller venstre hånds kniv af", () => {
    const inv = new Inventory(starterInventory("rogue"), "rogue");
    inv.bag[0] = { id: "hunting_bow", n: 1 };
    expect(inv.equip(0, 5)).toBeNull();
    expect(inv.equipment.mainHand).toBe("hunting_bow");
    expect(inv.equipment.offHand).toBeUndefined();
    expect(inv.bag.length).toBeGreaterThanOrEqual(BAG_SIZE);
    expect(inv.count("worn_offhand_knife")).toBe(1);
  });

  it("auto-angreb: næverne, nærkamp og skydevåben har det, stave har det ikke", () => {
    expect(autoWeapon(undefined)).toBe(UNARMED_WEAPON);
    expect(autoWeapon("worn_sword")!.kind).toBe("melee");
    expect(autoWeapon("rusty_crossbow")!.kind).toBe("ranged");
    expect(autoWeapon("apprentice_staff")).toBeNull();
    expect(autoWeapon("small_bone_shield")).toBeNull();
  });

  it("langsomme våben slår hårdere pr. slag, så skaden pr. sekund er ens", () => {
    const fast = weaponOf("worn_knife")!;
    const slow = weaponOf("greatsword")!;
    expect(slow.speed).toBeGreaterThan(fast.speed);
    expect(autoAttackDamage(slow)[1]).toBeGreaterThan(autoAttackDamage(fast)[1]);
    expect(autoAttackDamage(slow)[1] / slow.speed).toBeCloseTo(autoAttackDamage(fast)[1] / fast.speed, 5);
  });

  it("anvendeligt nærkampsvåben i en hånd", () => {
    expect(meleeWeaponIn("sharp_offhand_knife")).toBe("sharp_offhand_knife");
    expect(meleeWeaponIn("small_bone_shield", undefined)).toBeNull();
    expect(meleeWeaponIn("rusty_crossbow", "worn_offhand_knife")).toBe("worn_offhand_knife");
  });
});

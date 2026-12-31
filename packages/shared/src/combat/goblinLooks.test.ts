import { describe, expect, it } from "vitest";
import { GOBLIN_CLASSES, goblinModel, goblinModels, isGoblin } from "./goblinLooks";
import { DEFAULT_MONSTERS } from "./monsterSeed";
import { MONSTERS, monsterModelFor } from "./monsters";

const goblins = DEFAULT_MONSTERS.filter(isGoblin);
const ids = Array.from({ length: 200 }, (_, i) => `m${i}`);

describe("goblinernes klasser", () => {
  it("alle gobliner i startdata står på listen, og listen har ingen ukendte", () => {
    for (const g of goblins) expect(GOBLIN_CLASSES, g.kind).toHaveProperty(g.kind.replace(/^rare_/, ""));
    for (const kind of Object.keys(GOBLIN_CLASSES)) expect(isGoblin(MONSTERS[kind]!), kind).toBe(true);
  });

  it("alle fem klasser ses i spillet, og fraktionerne blandes ikke", () => {
    const seen = new Set(goblins.flatMap((g) => goblinModels(g)));
    for (const c of ["knight", "barbarian", "rogue", "mage", "priest"]) expect(seen).toContain(`goblin_${c}`);
    for (const g of goblins) for (const m of goblinModels(g)) expect(m.startsWith("goblin_humbai"), g.kind).toBe(g.faction === "humbai");
  });

  it("skytter er skygger, og de sjældne ligner deres egen art", () => {
    for (const g of goblins.filter((d) => d.projectile === "bolt")) expect(goblinModels(g)).toEqual([expect.stringMatching(/_rogue$/)]);
    expect(goblinModels(MONSTERS.rare_barnas_warrior!)).toEqual(goblinModels(MONSTERS.barnas_warrior!));
  });

  it("heksen er den samme for alle, men heksene er forskellige", () => {
    const hexer = MONSTERS.barnas_hexer!;
    const looks = ids.map((id) => monsterModelFor(hexer, id));
    expect(ids.map((id) => monsterModelFor(hexer, id))).toEqual(looks);
    const mages = looks.filter((m) => m === "goblin_mage").length;
    expect(mages).toBeGreaterThan(60);
    expect(mages).toBeLessThan(140);
  });

  it("nye gobliner får klasse efter våbnet, og en klasse uden model falder tilbage", () => {
    const def = { ...MONSTERS.barnas_warrior!, kind: "gm_x" };
    expect(goblinModel({ ...def, attackAnimation: "2H_Melee_Attack_Chop" }, "a")).toBe("goblin_barbarian");
    expect(goblinModel({ ...def, attackAnimation: "1H_Melee_Attack_Chop" }, "a")).toBe("goblin");
    expect(goblinModel({ ...def, model: "goblin_humbai" }, "a", "barbarian")).toBe("goblin_humbai");
    expect(goblinModel(def, "a", "knight")).toBe("goblin_knight");
  });
});

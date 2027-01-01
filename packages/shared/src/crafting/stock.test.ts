import { describe, expect, it } from "vitest";
import { MATERIALS, MATERIAL_IDS } from "./materials";
import { craftXp, emptyCraft } from "./progress";
import { MATERIAL_GROUPS, craftPlans, isCraftItem, materialCrafts, materialSources, materialUses, questMaterials } from "./stock";

describe("overblikket over fagenes ting", () => {
  it("hvert materiale står i præcis én gruppe", () => {
    expect(MATERIAL_GROUPS.flatMap((g) => g.ids).sort()).toEqual([...MATERIAL_IDS].sort());
  });

  it("hvert materiale kan skaffes et sted, og kun kvadersten og ben mangler en opskrift", () => {
    for (const id of MATERIAL_IDS) expect(materialSources(id), id).not.toHaveLength(0);
    expect(MATERIAL_IDS.filter((id) => materialUses(id).length === 0)).toEqual(["stone", "bone"]);
    expect([...materialCrafts("haft")].sort()).toEqual(["smithing", "woodworking"]);
  });

  it("det, der har en pris, har en sælger med navn", () => {
    for (const id of MATERIAL_IDS) expect(materialSources(id).some((s) => s.kind === "buy"), id).toBe(!!MATERIALS[id].price);
    expect(materialSources("coal").map((s) => s.text)).toContain("Købes hos Brand (3 sølv)");
  });

  it("regner ud, hvor langt pungen rækker, og hvad der mangler", () => {
    const plan = (pouch: Parameters<typeof craftPlans>[0], key: string) => craftPlans(pouch).find((p) => p.key === key)?.options.find((o) => o.base === "kobber");
    expect(plan({ copper: 7, coal: 9 }, "smithing:buckle")).toMatchObject({ times: 3, lacks: {}, stuff: "copper" });
    expect(plan({ copper: 1, coal: 9 }, "smithing:buckle")).toMatchObject({ times: 0, lacks: { copper: 1 } });
  });

  it("viser kun det, man er dygtig nok til, og de brygge, man har fundet", () => {
    const keys = (crafts = {}) => craftPlans({}, crafts).map((p) => p.key);
    expect(keys()).not.toContain("smithing:plate");
    expect(keys({ smithing: { ...emptyCraft(), xp: craftXp(15) } })).toContain("smithing:plate");
    expect(keys().some((k) => k.startsWith("alchemy"))).toBe(false);
    const found = craftPlans({ yarrow: 4, mint: 1 }, { alchemy: { ...emptyCraft(), notes: ["path:heal:yarrow,yarrow,mint"] } }).find((p) => p.key === "alchemy:heal");
    expect(found?.options[0]).toMatchObject({ times: 1, cost: { yarrow: 2, mint: 1 } });
  });

  it("kender det, et fag har lavet, og det, en rune er skrevet på", () => {
    expect(isCraftItem("forged_sword")).toBe(true);
    expect(isCraftItem("firewood")).toBe(true);
    expect(isCraftItem("bone")).toBe(false);
    expect(isCraftItem("hand_axe", { q: 1, by: "" })).toBe(true);
  });

  it("samler det, questene skal have", () => {
    expect(questMaterials(["findes_ikke"])).toEqual({});
  });
});

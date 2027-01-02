import { MONSTERS, baseKind, rareVariantOf } from "./combat/monsters";
import { afterEach, describe, expect, it } from "vitest";
import {
  ITEMS,
  LOOT_TABLES,
  HOUSE_ENVOYS,
  MONSTER_GEAR,
  NPCS,
  QUESTS,
  applyClientContent,
  applyContent,
  clientContent,
  defaultContent,
  questsFrom,
  rewardItems,
  rollLoot,
  rollMonsterGear,
  sanitizeContent,
  type GameContent,
  type RawContent,
} from "./index";

const raw = (c: GameContent): RawContent => JSON.parse(JSON.stringify(c)) as RawContent;

describe("indhold", () => {
  afterEach(() => applyContent(defaultContent()));

  it("standardindholdet består sin egen rensning uden advarsler", () => {
    const defaults = defaultContent();
    const { content, warnings } = sanitizeContent(raw(defaults));
    expect(warnings).toEqual([]);
    expect(content).toEqual(defaults);
    expect(content.npcs.length).toBeGreaterThan(0);
    expect(content.quests.length).toBeGreaterThan(0);
    expect(content.loot.length).toBe(Object.keys(MONSTERS).length);
    expect(content.gear.length).toBeGreaterThan(10);
  });

  it("fjerner kun de rækker, der er ugyldige, og siger hvorfor", () => {
    const r = raw(defaultContent());
    (r.npcs[0] as { model: string }).model = "drage"; // ukendt klasse
    (r.quests[1] as { giver: string }).giver = "findes_ikke";
    (r.quests[2] as { objectives: unknown[] }).objectives = [{ type: "collect", item: "findes_ikke", count: 1 }];
    (r.loot[0] as { kind: string }).kind = "drage";
    r.gear.push({ kind: "skeleton_minion", slot: "head", chance: 1, items: [["bone", 1]] }); // ikke et hoved
    const { content, warnings } = sanitizeContent(r);
    expect(content.npcs.map((n) => n.id)).not.toContain("ingrid");
    // Ingrids quest har ikke længere nogen giver.
    expect(content.quests.filter((q) => NPCS[q.giver]?.zone !== "wastes" && NPCS[q.giver]?.zone !== "castle_ground" && NPCS[q.giver]?.zone !== "frost" && NPCS[q.giver]?.zone !== "valley" && NPCS[q.giver]?.zone !== "ravenwood" && NPCS[q.giver]?.zone !== "castle_dungeon" && !HOUSE_ENVOYS[q.giver])).toHaveLength(0);
    expect(content.loot).toHaveLength(Object.keys(MONSTERS).length - 1);
    expect(content.gear.some((g) => g.items.some(([id]) => id === "bone"))).toBe(false);
    expect(warnings.length).toBeGreaterThanOrEqual(5);
    expect(warnings.join("\n")).toContain("findes_ikke");
  });

  it("ugyldige spawn-rækker fjernes med en advarsel, gyldige bliver", () => {
    const r = raw(defaultContent());
    const good = r.spawns.length;
    r.spawns.push(
      { id: "ok_gruppe", zone: "start", x: 1, z: 2, radius: 3, mode: "random", max: 3, members: [{ kind: "skeleton_minion", count: 2 }], respawn: 45, jitter: 0.3 },
      { id: "forkert_zone", zone: "mars", x: 0, z: 0, radius: 1, mode: "fixed", members: [{ kind: "skeleton_minion", count: 1 }] },
      { id: "intet_monster", zone: "start", x: 0, z: 0, radius: 1, mode: "fixed", members: [{ kind: "drage", count: 1 }] },
      { id: "for_hurtig", zone: "start", x: 0, z: 0, radius: 1, mode: "fixed", members: [{ kind: "skeleton_minion", count: 1 }], respawn: 0 },
    );
    const { content, warnings } = sanitizeContent(r);
    expect(content.spawns).toHaveLength(good + 1);
    expect(content.spawns.find((s) => s.id === "ok_gruppe")).toMatchObject({ mode: "random", max: 3, respawn: 45, jitter: 0.3, enabled: true });
    expect(warnings.join("\n")).toContain("forkert_zone");
    expect(warnings.join("\n")).toContain("intet_monster");
    expect(warnings.join("\n")).toContain("for_hurtig");
  });

  it("en quest kan kun kræve en, der står før den", () => {
    const r = raw(defaultContent());
    const [a, b, c] = r.quests as Array<{ id: string; requires?: string }>;
    a!.requires = c!.id; // kræver en senere quest
    const { content } = sanitizeContent(r);
    // a udgår, og c kræver a, så kun b er tilbage.
    expect(content.quests.filter((q) => NPCS[q.giver]?.zone !== "wastes" && NPCS[q.giver]?.zone !== "castle_ground" && NPCS[q.giver]?.zone !== "frost" && NPCS[q.giver]?.zone !== "valley" && NPCS[q.giver]?.zone !== "ravenwood" && NPCS[q.giver]?.zone !== "castle_dungeon" && !HOUSE_ENVOYS[q.giver]).map((q) => q.id)).toEqual([b!.id]);
  });

  it("rettelser i indholdet slår igennem i spillets data", () => {
    const content = defaultContent();
    content.npcs.find((n) => n.id === "ingrid")!.name = "Astrid";
    content.quests.find((q) => q.id === "skeleton_plague")!.objectives = [
      { type: "kill", monster: "skeleton_minion", count: 2 },
    ];
    content.loot.find((l) => l.kind === "skeleton_minion")!.entries = [{ items: ["potion"], chance: 1 }];
    content.gear = content.gear.filter((g) => g.kind !== "skeleton_warrior");
    applyContent(content);
    expect(NPCS.ingrid!.name).toBe("Astrid");
    expect(QUESTS.skeleton_plague!.objectives[0]).toMatchObject({ count: 2 });
    expect(questsFrom("ingrid").map((q) => q.id)).toEqual(["skeleton_plague"]);
    expect(rollLoot("skeleton_minion", "knight", () => 0).items).toEqual([{ id: "potion", n: 1 }]);
    expect(rollMonsterGear("skeleton_warrior", () => 0)).toEqual({});
    expect(MONSTER_GEAR.skeleton_warrior).toBeUndefined();
  });

  it("et monster uden bytte-tabel taber intet", () => {
    const content = defaultContent();
    content.loot = [];
    applyContent(content);
    expect(LOOT_TABLES.skeleton_mage).toBeUndefined();
    expect(rollLoot("skeleton_mage", "mage", () => 0)).toEqual({ copper: 0, items: [] });
  });

  it("gear-rækkefølgen holder højre hånd før venstre", () => {
    const content = defaultContent();
    content.gear.reverse();
    applyContent(content);
    const slots = MONSTER_GEAR.skeleton_warrior!.map((g) => g.slot);
    expect(slots.indexOf("mainHand")).toBeLessThan(slots.indexOf("offHand"));
  });

  it("belønning efter klasse tåler en klasse uden genstand", () => {
    const content = defaultContent();
    delete (content.quests.find((q) => q.id === "bones_for_the_forge")!.rewards.classItem as Record<string, string>).priest;
    applyContent(content);
    expect(rewardItems(QUESTS.bones_for_the_forge!.rewards, "priest")).toEqual([]);
    expect(rewardItems(QUESTS.bones_for_the_forge!.rewards, "knight")).toEqual([{ id: "bone_blade", n: 1 }]);
  });

  it("klienten får NPC'er og quests, men ikke bytte", () => {
    const sent = JSON.parse(JSON.stringify(clientContent())) as Record<string, unknown>;
    expect(Object.keys(sent).sort()).toEqual(["gates", "items", "monsters", "npcs", "places", "quests"]);
    const content = defaultContent();
    content.npcs.find((n) => n.id === "bertil")!.shop = ["potion"];
    applyContent(content);
    const fromServer = JSON.parse(JSON.stringify(clientContent())) as unknown;
    applyContent(defaultContent());
    expect(NPCS.bertil!.shop).toContain("minor_potion");
    applyClientContent(fromServer);
    expect(NPCS.bertil!.shop).toEqual(["potion"]);
    expect(ITEMS.potion).toBeDefined();
  });

  describe("monstre i databasen", () => {
    const withNew = () => {
      const content = defaultContent();
      content.monsters.push({
        kind: "ash_wraith", name: "Askevætte", faction: "askefyrstens_horde", level: 11, maxHp: 500, damage: [30, 40],
        attackRange: 15, attackInterval: 2.5, aggroRadius: 12, xp: 400, attackAnimation: "Spellcast_Shoot", projectile: "shadow",
        model: "skeleton_mage", scale: 1.2, rareVariant: "ash_wraith_rare", rareChance: 0.05,
      });
      content.monsters.push({ ...content.monsters.find((m) => m.kind === "rare_mage")!, kind: "ash_wraith_rare", name: "Gamle Vætte" });
      content.loot.push({ kind: "ash_wraith", gold: [5, 9], entries: [{ items: ["potion"], chance: 1 }] });
      content.spawns.push({ id: "wraith_hollow", zone: "wastes", x: 0, z: 0, radius: 3, mode: "fixed", members: [{ kind: "ash_wraith", count: 2 }], max: 2, jitter: 0, enabled: true });
      content.quests.push({ ...content.quests[0]!, id: "wraith_hunt", objectives: [{ type: "kill", monster: "ash_wraith", count: 3 }] });
      return content;
    };

    it("et helt nyt monster kan bruges i bytte, spawns og quests uden kodeændringer", () => {
      const { content, warnings } = sanitizeContent(raw(withNew()));
      expect(warnings).toEqual([]);
      applyContent(content);
      expect(MONSTERS.ash_wraith!.level).toBe(11);
      expect(rareVariantOf("ash_wraith")).toBe("ash_wraith_rare");
      expect(baseKind("ash_wraith_rare")).toBe("ash_wraith");
      expect(rollLoot("ash_wraith", "mage", () => 0).items.map((i) => i.id)).toEqual(["potion"]);
      expect(QUESTS.wraith_hunt).toBeDefined();
    });

    it("ændrede stats i databasen gælder, og et slettet monster tager sit bytte, sine spawns og quests med", () => {
      const content = withNew();
      content.monsters.find((m) => m.kind === "skeleton_minion")!.maxHp = 9999;
      content.monsters = content.monsters.filter((m) => m.kind !== "ash_wraith" && m.kind !== "ash_wraith_rare");
      const { content: clean, warnings } = sanitizeContent(raw(content));
      applyContent(clean);
      expect(MONSTERS.skeleton_minion!.maxHp).toBe(9999);
      expect(MONSTERS.ash_wraith).toBeUndefined();
      expect(clean.loot.some((l) => l.kind === "ash_wraith")).toBe(false);
      expect(clean.spawns.some((s) => s.id === "wraith_hollow")).toBe(false);
      expect(clean.quests.some((q) => q.id === "wraith_hunt")).toBe(false);
      expect(warnings.length).toBeGreaterThanOrEqual(3);
    });

    it("ugyldige monsterrækker springes over, og en ødelagt sjælden variant fjernes", () => {
      const r = raw(withNew());
      (r.monsters[0] as { maxHp: number }).maxHp = -5;
      (r.monsters[1] as { faction: string }).faction = "ingen";
      (r.monsters[2] as { projectile: string }).projectile = "ildkugle";
      const bad = r.monsters.find((m) => (m as { kind: string }).kind === "ash_wraith") as { rareVariant: string };
      bad.rareVariant = "findes_ikke";
      const { content, warnings } = sanitizeContent(r);
      const kinds = content.monsters.map((m) => m.kind);
      expect(kinds).not.toContain("skeleton_minion");
      expect(kinds).not.toContain("skeleton_warrior");
      expect(kinds).not.toContain("skeleton_rogue");
      expect(content.monsters.find((m) => m.kind === "ash_wraith")!.rareVariant).toBeUndefined();
      expect(warnings.some((w) => w.includes("findes_ikke"))).toBe(true);
    });
  });
});

import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { FACTIONS } from "../factions";
import { HOUSE_ENVOYS, emptyWorldState, factionsAtWar } from "../houses";
import { ITEMS } from "../items/items";
import { LOOT_TABLES } from "../items/loot";
import { DEFAULT_GATES } from "../progression";
import { CASTLE_FLOORS } from "../world/castle";
import { NavGrid } from "../world/navgrid";
import { monsterSpawnPoints } from "../world/spawns";
import { ZONES } from "../world/zones";
import { NPCS } from "./npcs";
import { QUESTS } from "./quests";

const dungeon = ZONES.castle_dungeon;
const nav = new NavGrid(dungeon.layout(), dungeon);
const floor = CASTLE_FLOORS.dungeon;
const gate = (id: string) => DEFAULT_GATES.find((g) => g.id === id)!;
const foot = { x: gate("cellar_down").toX, z: gate("cellar_down").toZ };
const behindDoor = { x: gate("black_door").toX, z: gate("black_door").toZ };
const deep = new Set(["dungeon_ossuary", "dungeon_catacombway", "dungeon_tombs"]);
const roomAt = (x: number, z: number) => floor.rooms.find((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1);
const campKinds = new Set(dungeon.camps.flatMap((c) => c.monsters));
// Sjældne varianter fødes på pladserne for deres almindelige slægtning.
for (const k of [...campKinds]) {
  const rare = MONSTERS[k]?.rareVariant;
  if (rare) campKinds.add(rare);
}
const dropsFrom = (item: string) => [...campKinds].filter((k) => LOOT_TABLES[k]?.entries.some((e) => e.items.includes(item)));
const npcs = Object.values(NPCS).filter((n) => n.zone === "castle_dungeon");
// Kælderens quests: dem, kælderens NPC'er giver, og dem fra niveau 20, der sender spilleren derned (Aksel og husene).
const quests = Object.values(QUESTS).filter((q) => NPCS[q.giver]?.zone === "castle_dungeon" || (q.level >= 20 && (q.giver === "aksel" || HOUSE_ENVOYS[q.giver])));

describe("fangekælderens fjender (6.98)", () => {
  it("lejrene ligger i rum, fjenderne er niveau 20-25 og hører til hoffet eller Den gamle slægt", () => {
    expect(dungeon.camps.length).toBeGreaterThanOrEqual(20);
    for (const camp of dungeon.camps) {
      expect(roomAt(camp.x, camp.z), camp.id).toBeDefined();
      for (const kind of camp.monsters) {
        const m = MONSTERS[kind]!;
        expect(m, kind).toBeDefined();
        expect(["vampyrhoffet", "den_gamle_slaegt", "de_glemte"]).toContain(m.faction);
        expect(m.level).toBeGreaterThanOrEqual(floor.levelRange[0]);
        expect(m.level).toBeLessThanOrEqual(floor.levelRange[1]);
      }
    }
  });

  it("alle fjender står frit i deres rum og kan nås fra trappen eller fra Den sorte jerndør", () => {
    for (const p of monsterSpawnPoints(dungeon.camps)) {
      const room = roomAt(p.x, p.z);
      expect(room, `${p.kind} (${p.x}, ${p.z})`).toBeDefined();
      expect(nav.isBlocked(p.x, p.z), `${p.kind} (${p.x}, ${p.z}) står frit`).toBe(false);
      const from = deep.has(room!.id) ? behindDoor : foot;
      expect(nav.findPath(from, p), `${p.kind} (${p.x}, ${p.z}) kan nås`).not.toBeNull();
    }
  });

  it("ingen fjende angriber ved trappens fod", () => {
    for (const p of monsterSpawnPoints(dungeon.camps)) expect(Math.hypot(p.x - foot.x, p.z - foot.z), p.kind).toBeGreaterThan(MONSTERS[p.kind]!.aggroRadius + 2);
  });

  it("Den gamle slægt og hoffet er i krig, uanset husene; bossen er elite på niveau 25", () => {
    const state = emptyWorldState();
    expect(factionsAtWar("den_gamle_slaegt", "vampyrhoffet", state)).toBe(true);
    expect(factionsAtWar("vampyrhoffet", "den_gamle_slaegt", state)).toBe(true);
    expect(factionsAtWar("den_gamle_slaegt", "den_gamle_slaegt", state)).toBe(false);
    // De glemte fanger er mennesker, som ingen af de andre rører (de blev ellers slået ihjel hele tiden).
    expect(MONSTERS.forgotten_prisoner!.faction).toBe("de_glemte");
    expect(MONSTERS.forgotten_prisoner!.models).toContain("human_male");
    for (const f of ["vampyrhoffet", "den_gamle_slaegt"] as const) expect(factionsAtWar("de_glemte", f, state)).toBe(false);
    expect(FACTIONS.den_gamle_slaegt.base).toBe(-1000);
    expect(MONSTERS.progenitor!.elite).toBe(true);
    expect(MONSTERS.progenitor!.level).toBe(25);
    expect(LOOT_TABLES.progenitor!.entries.some((e) => e.items.includes("progenitor_heart") && e.chance === 1)).toBe(true);
    expect(LOOT_TABLES.the_warden!.entries.some((e) => e.items.includes("warden_keyring") && e.chance === 1)).toBe(true);
  });

  it("Kældertrappen kræver niveau 20", () => {
    expect(gate("cellar_down").requires).toContainEqual({ type: "level", level: 20 });
  });
});

describe("fangekælderens NPC'er og quests (6.98)", () => {
  it("Ebbe og Renfield står frit og har quests", () => {
    expect(npcs.map((n) => n.id).sort()).toEqual(["ebbe", "renfield"]);
    // Zonen skal vise sine NPC'er (Ebbe manglede, fordi kælderen ikke havde nogen).
    expect(ZONES.castle_dungeon.npcs).toBe(true);
    for (const n of npcs) {
      expect(roomAt(n.x, n.z), n.id).toBeDefined();
      expect(nav.isBlocked(n.x, n.z), `${n.id} står frit`).toBe(false);
      expect(nav.findPath(foot, { x: n.x, z: n.z }), `${n.id} kan nås`).not.toBeNull();
      expect(quests.some((q) => q.giver === n.id), n.id).toBe(true);
      // Ingen fjende står og venter oven i NPC'en.
      for (const p of monsterSpawnPoints(dungeon.camps)) expect(Math.hypot(p.x - n.x, p.z - n.z), `${n.id} og ${p.kind}`).toBeGreaterThan(MONSTERS[p.kind]!.aggroRadius);
    }
  });

  it("hver quest kan klares: målene står i kælderen, genstandene falder der, og belønningerne findes", () => {
    expect(quests.length).toBe(13);
    for (const q of quests) {
      expect(q.level, q.id).toBeGreaterThanOrEqual(20);
      expect(q.level, q.id).toBeLessThanOrEqual(25);
      if (q.requires) expect(QUESTS[q.requires], `${q.id} kræver ${q.requires}`).toBeDefined();
      for (const o of q.objectives) {
        if (o.type === "kill") expect(campKinds.has(o.monster), `${q.id}: ${o.monster} står i en lejr`).toBe(true);
        if (o.type === "collect") expect(dropsFrom(o.item).length, `${q.id}: ${o.item} falder fra en fjende i kælderen`).toBeGreaterThan(0);
        if (o.type === "talk") expect(NPCS[o.npc]?.zone).toBe("castle_dungeon");
      }
      for (const id of [...(q.rewards.choose ?? []), ...(q.rewards.items ?? []).map((i) => i.id)]) expect(ITEMS[id], `${q.id}: ${id}`).toBeDefined();
      expect(q.rewards.choose === undefined || (q.rewards.choose.length >= 2 && q.rewards.choose.length <= 4), q.id).toBe(true);
    }
  });

  it("Stamfaderens hjerte kan afleveres til kulten eller til Lysets kamp, og det andet hus mister omdømme", () => {
    const kult = QUESTS.det_gamle_hjerte_kulten!;
    const lys = QUESTS.det_gamle_hjerte_lyset!;
    expect(kult.rewards.houses).toEqual({ vampyrkulten: 500, lysets_kamp: -250 });
    expect(lys.rewards.houses).toEqual({ lysets_kamp: 500, vampyrkulten: -250 });
  });
});

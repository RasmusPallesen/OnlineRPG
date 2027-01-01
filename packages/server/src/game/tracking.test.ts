import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NO_ATTRIBUTES, SIM_DT, ZonePhysics, ZoneState, emptyQuestLog, loadRapier, skillValue, skillXp, starterInventory, terrainHeight, type CharacterModel, type SpecId } from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

describe("sporing (6.159)", () => {
  let world: ZoneWorld;
  let chat: Array<{ text: string; topic?: string }>;
  let sent: number;

  beforeEach(() => {
    chat = [];
    sent = 0;
    world = new ZoneWorld(
      physics,
      new ZoneState({ zoneId: "test" }),
      {
        combat: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, notice: () => {}, cast: () => {},
        chat: (_ids, text, topic) => chat.push({ text, topic }),
        skills: () => sent++,
        quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
      },
      [{ kind: "skeleton_minion", x: 0, z: 60, rotY: 0 }, { kind: "skeleton_mage", x: 3, z: 62, rotY: 0 }],
      () => 0.5,
      { membersOf: () => [] },
    );
  });

  const add = (model: CharacterModel, level: number, spec: SpecId | null = null, z = 0) =>
    world.addPlayer(
      "p",
      { name: "Sporer", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec, actionBar: null },
      { x: 0, y: terrainHeight(0, z), z, rotY: 0 },
    );
  const seconds = (s: number) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) world.tick();
  };
  const track = () => {
    const reason = world.useAbility("p", "track", "");
    seconds(2);
    return reason;
  };

  it("kan bruges af Skyggen fra niveau 5 og af Straf, men ikke af andre", () => {
    add("rogue", 4);
    expect(track()).toBe("level");
    world.removePlayer("p");
    add("priest", 12, "holy");
    // Præsten kan lære det, men kun med linjen Straf.
    expect(track()).toBe("level");
    world.removePlayer("p");
    add("knight", 12);
    expect(track()).toBe("unknown");
    world.removePlayer("p");
    add("priest", 12, "retribution");
    expect(track()).toBeNull();
  });

  it("træner færdigheden, fortæller retningen og lægger statussen på", () => {
    const p = add("rogue", 5);
    expect(track()).toBeNull();
    expect(p.state.statuses).toContain("tracking");
    expect(p.skills.tracking).toEqual({ xp: 10, seen: ["skeleton_minion", "skeleton_mage"] });
    expect(skillValue(p.skills.tracking.xp)).toBe(3);
    expect(chat[0]).toEqual({ text: "Du læser sporene: Ukendt spor x 2, nærmest 60 m mod nord.", topic: "skill" });
    expect(chat.at(-1)?.text).toBe("Din sporing er steget til 3.");
    expect(sent).toBe(1);
  });

  it("de samme spor lærer først fra sig igen efter ti minutter", () => {
    const p = add("rogue", 5);
    track();
    seconds(20);
    expect(track()).toBeNull();
    expect(p.skills.tracking.xp).toBe(10);
  });

  it("en øvet sporer læser navn og niveau, og loftet for niveauet siges højt", () => {
    const p = add("rogue", 5);
    p.skills.tracking.xp = skillXp(40);
    track();
    expect(chat[0]!.text).toMatch(/^Du læser sporene: .+ \(niveau \d+\), nærmest 60 m mod nord/);
    expect(chat.at(-1)?.text).toContain("Du kan ikke lære mere om sporing på dit niveau (25)");
    expect(p.skills.tracking.xp).toBe(skillXp(40));
  });

  it("finder intet uden for rækkevidden", () => {
    const p = add("rogue", 5, null, -60);
    track();
    expect(chat.map((c) => c.text)).toEqual(["Du finder ingen friske spor inden for 94 meter."]);
    expect(p.skills.tracking.xp).toBe(0);
  });

  it("at nedlægge et bytte, man har læst sporene af, lærer også noget", () => {
    const p = add("rogue", 5, null, 55);
    const prey = [...world.monstersById.values()][0]!;
    p.tracked.set(prey.id, 0);
    p.skills.tracking.seen.push(prey.def.kind);
    prey.state.hp = 1;
    prey.body.state.x = 0;
    prey.body.state.z = 57;
    expect(world.useAbility("p", "stab", prey.id)).toBeNull();
    expect(prey.alive).toBe(false);
    expect(p.skills.tracking.xp).toBe(3);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import RAPIER from "@dimforge/rapier3d-compat";
import {
  DOORS, DOOR_CLOSE_SECONDS, FORT, MONSTERS, Msg, ZONES, ZonePhysics, ZoneState, createNavigation, decodeDoors, doorOutside, doorsIn, inDoorway, insideFort,
  LOOT_TABLES, NO_ATTRIBUTES, SIM_DT, monsterSpawnPoints, ORC_FIRES, FORT_HOUSES, emptyQuestLog, starterInventory, type MonsterKind,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

type SpawnPoint = { kind: MonsterKind; x: number; z: number; rotY: number };
const HOLDER = ["fort_gate_key"];

const zone = ZONES.valley;
let physics: ZonePhysics;
beforeAll(async () => {
  await RAPIER.init();
  physics = new ZonePhysics(RAPIER, zone);
});

/** Et rum med en spiller ved siden af en dør: `side` er ude (1) eller inde (-1), og `off` er afstanden fra den. */
function setup(spawns: SpawnPoint[] = [], door = "fort_main", side = 1, off = 1.8, keys: readonly string[] = []) {
  const state = new ZoneState({ zoneId: "valley" });
  const notices: string[] = [];
  const world = new ZoneWorld(physics, state, {
    combat: () => {}, heavy: () => {}, tactic: () => {}, xp: () => {}, announce: () => {}, inventory: () => {}, loot: () => {}, received: () => {}, cast: () => {}, chat: () => {},
    quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {}, notice: (_, text) => notices.push(text),
  }, spawns, () => 0.5);
  const d = DOORS[door]!;
  const p = world.addPlayer(
    "p",
    { name: "p", model: "knight", level: 20, xp: 0, inventory: { ...starterInventory("knight"), keys: [...keys] }, quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null },
    { x: d.x, y: zone.height(d.x, d.z), z: d.z, rotY: 0 },
  );
  const stand = (s: number, o = off) => Object.assign(p.body.state, { x: d.x + Math.sin(d.rotY) * s * o, z: d.z + Math.cos(d.rotY) * s * o });
  stand(side);
  const seconds = (n: number) => {
    for (let t = 0; t < n; t += SIM_DT) world.tick();
  };
  return { world, state, notices, p, d, stand, seconds, use: (id: unknown = door) => world.useDoor("p", { door: id }), open: () => decodeDoors(state.openDoors) };
}

describe("døre, der kan åbnes (6.155)", () => {
  it("en låst port kræver nøglen udefra, siger hvor den er", () => {
    const t = setup();
    expect(doorOutside(t.d, t.p.body.state)).toBe(true);
    t.use();
    expect(t.open().size).toBe(0);
    expect(t.notices.at(-1)).toMatch(/låst.*Hovedportens nøgle.*Vorgul/);
  });

  it("med nøglen åbner den, og nøglen bruges ikke op", () => {
    const t = setup([], "fort_main", 1, 1.8, HOLDER);
    t.use();
    expect([...t.open()]).toEqual(["fort_main"]);
    expect(t.notices.at(-1)).toMatch(/låser op/);
    expect(t.p.inventory.hasKey("fort_gate_key")).toBe(true);
    t.use();
    expect(t.open().size).toBe(0);
  });

  it("indefra er der ingen lås, så man bliver aldrig lukket inde", () => {
    const t = setup([], "fort_jaw", -1);
    t.use();
    expect([...t.open()]).toEqual(["fort_jaw"]);
  });

  it("afviser for langt væk, ukendte døre og vrøvl", () => {
    const t = setup([], "fort_barakken", 1, 9);
    for (const id of ["fort_barakken", "constructor", "nej", 7, null]) t.use(id);
    t.world.useDoor("p", null);
    expect(t.open().size).toBe(0);
  });

  it("falder i af sig selv, men ikke mens nogen står i den", () => {
    const t = setup([], "fort_barakken");
    t.use();
    t.stand(1, 0);
    expect(inDoorway(t.d, t.p.body.state)).toBe(true);
    t.use();
    expect(t.open().size).toBe(1);
    t.seconds(DOOR_CLOSE_SECONDS + 2);
    expect(t.open().size).toBe(1);
    t.stand(1, 4);
    t.seconds(1);
    expect(t.open().size).toBe(0);
  });

  it("en lukket dør stopper stråler, kroppe og vejfinding; en åben gør ikke", () => {
    const t = setup([], "fort_main", 1, 1.8, HOLDER);
    const { d } = t;
    const y = zone.height(d.x, d.z) + 1.2;
    const out = { x: d.x, z: d.z - 4 };
    const inside = { x: d.x, z: d.z + 4 };
    const ray = () => physics.castRayStatic({ x: out.x, y, z: out.z }, { x: 0, y: 0, z: 1 }, 8);
    expect(ray()).not.toBeNull();
    expect(t.world.nav.clearLine(out, inside)).toBe(false);
    expect(t.world.nav.findPath(out, inside)).toBeNull();
    t.use();
    expect(ray()).toBeNull();
    expect(t.world.nav.clearLine(out, inside)).toBe(true);
    expect(t.world.nav.findPath(out, inside)).not.toBeNull();
  });

  it("orker bag en lukket port hører ikke kampen udenfor, men gør det, når den står åben", () => {
    const [x, z] = [DOORS.fort_main!.x, DOORS.fort_main!.z];
    const spawns: SpawnPoint[] = [{ kind: "orc_ironguard", x, z: z - 4, rotY: 0 }, { kind: "orc_ironguard", x, z: z + 3.5, rotY: 0 }];
    const fight = (openIt: boolean) => {
      const t = setup(spawns, "fort_main", 1, 1.8, HOLDER);
      if (openIt) t.use();
      const [near, far] = [...t.world.monstersById.values()];
      near!.takeDamage(1, "p", t.world.time);
      t.world.callForHelp(near!, "p");
      return far!.ai !== "idle";
    };
    expect(fight(false)).toBe(false);
    expect(fight(true)).toBe(true);
  });
});

describe("Jernborgen (6.155)", () => {
  it("kan kun gennemløbes i rækkefølge: port for port, og hver nøgle ligger foran den dør, den åbner", () => {
    const nav = createNavigation(zone.layout(), zone);
    // Hvert stykke af vejen for sig: gitteret følger den, der går, og rækker ikke gennem hele fortet.
    let from: { x: number; z: number } = { x: FORT.x, z: FORT.z - 70 };
    const doors = doorsIn("valley").filter((d) => d.key);
    const locked = (ids: readonly string[]) => doors.filter((d) => !ids.includes(d.id)).map((d) => ({ x: d.x, z: d.z, hx: d.width / 2, hz: 0.15, rotY: d.rotY }));
    const at = (kind: MonsterKind) => monsterSpawnPoints(zone.camps).find((p) => p.kind === kind && LOOT_TABLES[kind])!;
    const reach = (kind: MonsterKind, open: string[]) => nav.findPath(from, at(kind), locked(open)) !== null;
    const steps: Array<[MonsterKind, string[], string]> = [
      ["orc_smith", ["fort_main"], "fort_smith_key"],
      ["orc_matriarch", ["fort_main", "fort_smith"], "fort_jaw_key"],
      ["orc_warlord", ["fort_main", "fort_smith", "fort_jaw"], "grashk_jaw"],
    ];
    for (const [kind, open, item] of steps) {
      expect(LOOT_TABLES[kind]!.entries.some((e) => e.chance === 1 && e.items.includes(item)), kind).toBe(true);
      expect(reach(kind, open), kind).toBe(true);
      expect(reach(kind, open.slice(0, -1)), kind).toBe(false);
      from = at(kind);
    }
    expect(insideFort(at("orc_lieutenant").x, at("orc_lieutenant").z)).toBe(false);
    expect(LOOT_TABLES.orc_lieutenant!.entries.some((e) => e.chance === 1 && e.items.includes("fort_gate_key"))).toBe(true);
    expect(MONSTERS.orc_warlord!.level).toBe(20);
  });

  it("muren kan ikke omgås: uden nøgle når man ingen af gårdene", () => {
    const nav = createNavigation(zone.layout(), zone);
    const shut = doorsIn("valley").map((d) => ({ x: d.x, z: d.z, hx: d.width / 2, hz: 0.15, rotY: d.rotY }));
    for (const [dx, dz] of [[0, -34], [24, 0], [6, 36]] as const)
      for (const [ox, oz] of [[0, -70], [55, 0], [-55, 0], [0, 66]] as const)
        expect(nav.findPath({ x: FORT.x + ox, z: FORT.z + oz }, { x: FORT.x + dx, z: FORT.z + dz }, shut), `${ox},${oz} -> ${dx},${dz}`).toBeNull();
  });

  it("der er lys i husene og gårdene", () => {
    for (const h of FORT_HOUSES) expect(ORC_FIRES.some((f) => Math.abs(f.x - FORT.x - h.dx) < h.sx / 2 && Math.abs(f.z - FORT.z - h.dz) < h.sz / 2), JSON.stringify(h)).toBe(true);
  });

  it("beskeden til serveren har sit eget navn", () => expect(Msg.UseDoor).toBe("useDoor"));
});

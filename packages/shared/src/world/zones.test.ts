import { describe, expect, it } from "vitest";
import { MONSTERS } from "../combat/monsters";
import { NPCS } from "../npc/npcs";
import { QUESTS } from "../npc/quests";
import { DEFAULT_GATES, GATE_RANGE, gateZone } from "../progression";
import { NavGrid, createNavigation } from "./navgrid";
import { monsterSpawnPoints } from "./spawns";
import { ZONES, ZONE_IDS, isZoneId, zoneRoomName } from "./zones";
import { CRYPT_LEVELS } from "./crypt";
import { CASTLE_FLOORS } from "./castle";
import { LOOT_TABLES } from "../items/loot";
import { FROST_CABINS, FROST_GROVES, FROST_LAKES, GIANT_RUIN, cabinFloor, forestDensity, lakeLevel } from "./frost";

const crypt = ZONES.crypt;
const nav = new NavGrid(crypt.layout(), crypt);
const gate = (id: string) => DEFAULT_GATES.find((g) => g.id === id)!;
const arrival = { x: gate("crypt_entrance").toX, z: gate("crypt_entrance").toZ };

describe("zoner", () => {
  it("hver zone har et rum med eget navn, og startzonen hedder som altid", () => {
    expect(zoneRoomName("start")).toBe("zone");
    expect(new Set(ZONE_IDS.map(zoneRoomName)).size).toBe(ZONE_IDS.length);
    expect(isZoneId("crypt")).toBe(true);
    expect(isZoneId("hell")).toBe(false);
  });

  it("alle zoner har et frit startpunkt", () => {
    for (const id of ZONE_IDS) {
      const zone = ZONES[id];
      const n = createNavigation(zone.layout(), zone);
      expect(n.isBlocked(zone.spawn.x, zone.spawn.z)).toBe(false);
    }
  }, 60_000);
});

describe("krypten", () => {
  it("alle monstre står frit og kan nås fra indgangen (kongen kun gennem porten)", () => {
    for (const p of monsterSpawnPoints(crypt.camps)) {
      expect(nav.isBlocked(p.x, p.z), `${p.kind} ved ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(false);
      if (p.kind === "skeleton_king") continue;
      // Stifinderen giver op efter et vist antal skridt, så lange veje går via et mellempunkt (hallen, Kulens gangbro).
      const hubs = [{ x: 0, z: 10 }, { x: 26, z: 18 }];
      const reach = !!nav.findPath(arrival, p) || hubs.some((h) => !!nav.findPath(arrival, h) && !!nav.findPath(h, p));
      expect(reach, `${p.kind} ved ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(true);
    }
  });

  it("kongen kan nås fra kongens sal, men ikke fra resten af krypten", () => {
    const king = monsterSpawnPoints(crypt.camps).find((p) => p.kind === "skeleton_king")!;
    const inner = gate("crypt_inner");
    expect(nav.findPath({ x: inner.toX, z: inner.toZ }, king)).not.toBeNull();
    expect(nav.findPath(arrival, king)).toBeNull();
  });

  it("anlægget hænger sammen i sløjfer rundt om Sarkofaghallen", () => {
    // Fra nischegangene til hallen ad vestdøren, ikke tilbage gennem Stenkredsen og den lige gang nordpå.
    const west = nav.findPath({ x: -25, z: -25 }, { x: -12, z: -3 })!;
    expect(west).not.toBeNull();
    expect(west.every((p) => p.x < -5)).toBe(true);
    // Og fra Fangekælderens nordgang ind gennem Kulen til hallens østdør.
    const east = nav.findPath({ x: 47, z: -22 }, { x: 12, z: -1 })!;
    expect(east).not.toBeNull();
    expect(east.every((p) => p.x > 5)).toBe(true);
  });

  it("lange veje gennem anlægget findes (fra benhuset til Kulens bund) og hurtigt", () => {
    const t0 = Date.now();
    const path = nav.findPath({ x: -56, z: -33 }, { x: 41, z: 3 });
    expect(path).not.toBeNull();
    // Rummelig grænse (testmaskiner er langsomme); før omskrivningen tog en mislykket søgning ~5 ms.
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it("Kulens bund nås ad rampen og ligger 5 m under gangbroen", () => {
    expect(crypt.height(41, 3)).toBe(CRYPT_LEVELS.pit);
    expect(crypt.height(26, 4)).toBe(CRYPT_LEVELS.main);
    expect(crypt.height(0, -55)).toBe(CRYPT_LEVELS.entrance);
    expect(nav.findPath({ x: 26, z: 18 }, { x: 41, z: 3 })).not.toBeNull();
  });

  it("portene står og lander på frie steder, og hører til den rigtige zone", () => {
    for (const g of DEFAULT_GATES.filter((x) => gateZone(x) === "crypt")) {
      expect(nav.isBlocked(g.x, g.z), `${g.id} står i en mur`).toBe(false);
    }
    for (const g of DEFAULT_GATES.filter((x) => (x.toZone ?? gateZone(x)) === "crypt")) {
      expect(nav.isBlocked(g.toX, g.toZ), `${g.id} lander i en mur`).toBe(false);
    }
    expect(gateZone(gate("crypt_entrance"))).toBe("start");
    expect(gate("crypt_entrance").toZone).toBe("crypt");
    expect(gateZone(gate("crypt_exit"))).toBe("crypt");
    expect(gate("crypt_exit").toZone).toBe("start");
    // Portene til kongens sal ligger i krypten og bliver i den.
    expect(gate("crypt_inner").toZone).toBeUndefined();
    expect(gate("crypt_inner_exit").toZone).toBeUndefined();
  });

  it("der er nok krigere og magikere til questen \"Rens krypten\"", () => {
    const count = (kind: string) => monsterSpawnPoints(crypt.camps).filter((p) => p.kind === kind).length;
    for (const o of QUESTS.crypt_cleansing!.objectives) {
      if (o.type === "kill") expect(count(o.monster), o.monster).toBeGreaterThanOrEqual(o.count);
    }
    expect(MONSTERS.skeleton_king).toBeDefined();
  });

  it("zonen rummer alle rekvisitter", () => {
    const half = crypt.size / 2 - 4;
    for (const p of crypt.layout()) {
      expect(Math.abs(p.x)).toBeLessThan(half);
      expect(Math.abs(p.z)).toBeLessThan(half);
    }
  });
});

describe("Askeheden", () => {
  const wastes = ZONES.wastes;
  const wnav = new NavGrid(wastes.layout(), wastes);
  const start = ZONES.start;
  const snav = new NavGrid(start.layout(), start);
  const entrance = gate("wastes_entrance");
  const from = { x: entrance.toX, z: entrance.toZ };

  it("alle monstre er niveau 8 eller derover, står frit og kan nås fra ankomsten", () => {
    for (const p of monsterSpawnPoints(wastes.camps)) {
      expect(MONSTERS[p.kind]!.level, p.kind).toBeGreaterThanOrEqual(8);
      expect(wnav.isBlocked(p.x, p.z), `${p.kind} ved ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(false);
      // Stifinderen har et loft (monstre går højst en leash-radius), så der testes fra et punkt tæt på hver lejr.
      const camp = wastes.camps.find((c) => Math.hypot(p.x - c.x, p.z - c.z) <= c.radius + 0.01)!;
      const outside = { x: camp.x - camp.radius - 10, z: camp.z };
      expect(wnav.findPath(outside, p), `${p.kind} ved ${p.x.toFixed(1)},${p.z.toFixed(1)}`).not.toBeNull();
    }
    expect(wnav.findPath(from, { x: -52, z: -44 })).not.toBeNull();
  });

  it("der er en fyrste, og portene står og lander frit", () => {
    expect(monsterSpawnPoints(wastes.camps).some((p) => p.kind === "skeleton_warlord")).toBe(true);
    expect(snav.isBlocked(entrance.x, entrance.z)).toBe(false);
    expect(wnav.isBlocked(entrance.toX, entrance.toZ)).toBe(false);
    const exit = gate("wastes_exit");
    expect(wnav.isBlocked(exit.x, exit.z)).toBe(false);
    expect(snav.isBlocked(exit.toX, exit.toZ)).toBe(false);
    expect(gateZone(exit)).toBe("wastes");
    expect(entrance.requires).toContainEqual({ type: "level", level: 7 });
  });

  it("Hedevogternes lejr ligger ved ankomsten, og dens NPC'er står frit og har quests", () => {
    const hedge = Object.values(NPCS).filter((n) => n.zone === "wastes");
    expect(hedge.map((n) => n.id).sort()).toEqual(["hedda", "rolf", "sigrun"]);
    for (const n of hedge) {
      expect(wnav.isBlocked(n.x, n.z), n.id).toBe(false);
      expect(Math.hypot(n.x - entrance.toX, n.z - entrance.toZ), n.id).toBeLessThan(30);
      expect(n.faction).toBe("hedevogterne");
    }
    const quests = Object.values(QUESTS).filter((q) => hedge.some((n) => n.id === q.giver));
    expect(quests.length).toBeGreaterThanOrEqual(4);
    const kinds = new Set(monsterSpawnPoints(wastes.camps).map((p) => p.kind));
    for (const q of quests) for (const o of q.objectives) if (o.type === "kill") expect(kinds.has(o.monster), q.id).toBe(true);
    // Mindst én quest kræver anseelse hos Hedevogterne, og en giver anseelse.
    expect(quests.some((q) => q.requirements?.some((r) => r.type === "faction"))).toBe(true);
    expect(quests.some((q) => (q.rewards.factions?.hedevogterne ?? 0) > 0)).toBe(true);
  });
});

describe("spawn-rækker", () => {
  it("lejrene bliver til rækker med de samme punkter som før", async () => {
    const { defaultContent, spawnsIn } = await import("../content");
    const { spawnSlots, monsterSpawnPoints, spawnCapacity } = await import("./spawns");
    const { VAGABOND_SPAWNS } = await import("./spawns");
    const { ZOMBIE_SPAWNS } = await import("./spawns");
    const { WANDERER_SPAWNS, WILDLIFE_SPAWNS } = await import("./wildlife");
    const { PATROL_SPAWNS } = await import("./goblinPatrols");
    const { RAVEN_SPAWNS } = await import("./ravenSpawns");
    const { RAVEN_WILD_SPAWNS } = await import("./ravenWild");
    const extra = new Set([...RAVEN_SPAWNS, ...RAVEN_WILD_SPAWNS, ...VAGABOND_SPAWNS, ...ZOMBIE_SPAWNS, ...WILDLIFE_SPAWNS, ...WANDERER_SPAWNS, ...PATROL_SPAWNS].map((r) => r.id));
    for (const id of ZONE_IDS) {
      const rows = spawnsIn(id).filter((r) => !extra.has(r.id));
      expect(rows.length, id).toBe(ZONES[id].camps.length);
      expect(rows.flatMap((r) => spawnSlots(r).map((s) => s.point))).toEqual(monsterSpawnPoints(ZONES[id].camps));
      for (const r of rows) expect(spawnCapacity(r)).toBeGreaterThan(0);
    }
    expect(defaultContent().spawns.length).toBe(ZONE_IDS.reduce((n, z) => n + ZONES[z].camps.length, 0) + extra.size);
  });

  it("landstrygerne vandrer i udkanten af Lindevang, uden for den flade plads", async () => {
    const { VAGABOND_SPAWNS } = await import("./spawns");
    const { VILLAGE_FLAT_RADIUS } = await import("./village");
    expect(VAGABOND_SPAWNS.length).toBeGreaterThan(0);
    for (const r of VAGABOND_SPAWNS) {
      const d = Math.hypot(r.x, r.z);
      expect(r.zone).toBe("start");
      expect(d - r.radius).toBeGreaterThan(VILLAGE_FLAT_RADIUS);
      expect(d).toBeLessThan(VILLAGE_FLAT_RADIUS + 15);
    }
  });

  it("zombierne går i par i udkanten af Lindevang, uden for den flade plads", async () => {
    const { ZOMBIE_SPAWNS } = await import("./spawns");
    const { VILLAGE_FLAT_RADIUS } = await import("./village");
    expect(ZOMBIE_SPAWNS.length).toBeGreaterThan(0);
    for (const r of ZOMBIE_SPAWNS) {
      const d = Math.hypot(r.x, r.z);
      expect(r.zone).toBe("start");
      expect(r.members).toEqual([{ kind: "zombie", count: 2 }]);
      expect(d - r.radius).toBeGreaterThan(VILLAGE_FLAT_RADIUS);
      expect(d).toBeLessThan(VILLAGE_FLAT_RADIUS + 15);
    }
  });
});

describe("Slottets stueetage", () => {
  const castle = ZONES.castle_ground;
  const cnav = new NavGrid(castle.layout(), castle);
  const wastes = ZONES.wastes;
  const wnav = new NavGrid(wastes.layout(), wastes);
  const entrance = gate("castle_entrance");
  const exit = gate("castle_exit");

  it("portene står og lander frit, og man kommer ind og ud", () => {
    expect(gateZone(entrance)).toBe("wastes");
    expect(entrance.toZone).toBe("castle_ground");
    expect(gateZone(exit)).toBe("castle_ground");
    expect(wnav.isBlocked(entrance.x, entrance.z)).toBe(false);
    expect(wnav.isBlocked(exit.toX, exit.toZ)).toBe(false);
    expect(cnav.isBlocked(exit.x, exit.z)).toBe(false);
    expect(cnav.isBlocked(entrance.toX, entrance.toZ)).toBe(false);
    expect(entrance.requires).toContainEqual({ type: "level", level: 12 });
  });

  it("alle rum kan nås fra porten ad dørene (ingen skjulte døre bruges)", () => {
    const start = { x: entrance.toX, z: entrance.toZ };
    for (const r of CASTLE_FLOORS.ground.rooms) {
      if (r.id === "ground_forbidden") continue; // bag den låste port (library_door), se nedenfor
      const mid = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
      // Midten kan være optaget af en blok (fx Hovedtrappen i Trappehallen); prøv et udsnit omkring den.
      const side = (r.x1 - r.x0) / 3;
      const target = [mid, { x: mid.x + 1.5, z: mid.z }, { x: mid.x, z: mid.z + 1.5 }, { x: mid.x + side, z: mid.z }].find((p) => !cnav.isBlocked(p.x, p.z));
      expect(target, r.name).toBeDefined();
      expect(cnav.findPath(start, target!), `${r.name} kan nås`).not.toBeNull();
    }
  });

  it("porten ud af slottet er lukket med et faldgitter, og zonen rummer alle vægge", () => {
    const layout = castle.layout();
    expect(layout.some((p) => p.kind === "block" && p.part === "portcullis")).toBe(true);
    const half = castle.size / 2;
    for (const p of layout) {
      expect(Math.abs(p.x)).toBeLessThan(half);
      expect(Math.abs(p.z)).toBeLessThan(half);
    }
  });
});

describe("Fangekælderen", () => {
  const dungeon = ZONES.castle_dungeon;
  const dnav = new NavGrid(dungeon.layout(), dungeon);
  const gnav = new NavGrid(ZONES.castle_ground.layout(), ZONES.castle_ground);
  const down = gate("cellar_down");
  const up = gate("cellar_up");

  it("Kældertrappen fører fra Køkkenet ned til Vagtstuen og tilbage, og portene lander frit", () => {
    expect(gateZone(down)).toBe("castle_ground");
    expect(down.toZone).toBe("castle_dungeon");
    expect(gateZone(up)).toBe("castle_dungeon");
    expect(up.toZone).toBe("castle_ground");
    expect(gnav.isBlocked(down.x, down.z)).toBe(false);
    expect(gnav.isBlocked(up.toX, up.toZ)).toBe(false);
    expect(dnav.isBlocked(up.x, up.z)).toBe(false);
    expect(dnav.isBlocked(down.toX, down.toZ)).toBe(false);
    expect(Math.hypot(down.toX - up.x, down.toZ - up.z)).toBeLessThan(GATE_RANGE);
    // Fra slottets port kan man gå hen til trappen i Køkkenet.
    expect(gnav.findPath({ x: gate("castle_entrance").toX, z: gate("castle_entrance").toZ }, { x: down.x, z: down.z })).not.toBeNull();
    expect(dungeon.spawn.x).toBe(down.toX);
  });

  it("alle rum kan nås fra trappens fod; Den gamle slægts dyb kun gennem Den sorte jerndør", () => {
    const foot = { x: down.toX, z: down.toZ };
    const door = gate("black_door");
    const back = gate("black_door_exit");
    expect(door.requires).toContainEqual({ type: "key", item: "warden_keyring" });
    for (const p of [{ x: door.x, z: door.z }, { x: door.toX, z: door.toZ }, { x: back.x, z: back.z }, { x: back.toX, z: back.toZ }]) expect(dnav.isBlocked(p.x, p.z)).toBe(false);
    expect(dnav.findPath({ x: door.x, z: door.z }, { x: door.toX, z: door.toZ })).toBeNull();
    expect(dnav.findPath(foot, { x: door.x, z: door.z })).not.toBeNull();
    const deep = new Set(["dungeon_ossuary", "dungeon_catacombway", "dungeon_tombs"]);
    for (const r of CASTLE_FLOORS.dungeon.rooms) {
      const start = deep.has(r.id) ? { x: door.toX, z: door.toZ } : foot;
      const mid = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
      const candidates = [mid, { x: mid.x + 1.5, z: mid.z }, { x: mid.x, z: mid.z + 1.5 }, { x: mid.x - 1.5, z: mid.z - 1.5 }, { x: mid.x + 2.5, z: mid.z - 2.5 }];
      const target = candidates.find((p) => !dnav.isBlocked(p.x, p.z));
      expect(target, r.name).toBeDefined();
      expect(dnav.findPath(start, target!), `${r.name} kan nås`).not.toBeNull();
    }
  });

  it("hvert rum har loft over murene, og loftet spærrer ikke vejen", () => {
    const roofs = dungeon.layout().filter((p) => p.kind === "block" && p.part === "ceiling");
    expect(roofs.length).toBe(CASTLE_FLOORS.dungeon.rooms.length);
    for (const r of roofs) expect(r.y).toBe(CASTLE_FLOORS.dungeon.ceiling);
    expect(ZONES.castle_ground.layout().some((p) => p.kind === "block" && p.part === "ceiling")).toBe(false);
  });

  it("kloakrenden er sænket i Kloakken og ellers er gulvet fladt", () => {
    expect(dungeon.height(-20, -45)).toBeCloseTo(-0.3);
    expect(dungeon.height(-20, -47)).toBeCloseTo(-0.15);
    expect(dungeon.height(-20, -40)).toBe(0);
    expect(dungeon.height(-50, -27)).toBe(0);
  });
});

describe("Det forbudte bibliotek (låst port)", () => {
  const castle = ZONES.castle_ground;
  const cnav = new NavGrid(castle.layout(), castle);
  const door = gate("library_door");
  const back = gate("library_door_exit");

  it("døren er lukket med et gitter, og porten kræver nøglen", () => {
    expect(door.requires).toContainEqual({ type: "key", item: "library_key" });
    expect(gateZone(door)).toBe("castle_ground");
    expect(castle.layout().some((p) => p.kind === "block" && p.part === "portcullis" && Math.abs(p.x - 56) < 1 && Math.abs(p.z + 20) < 3)).toBe(true);
  });

  it("portene står og lander frit, og man kan ikke gå uden om dem", () => {
    for (const p of [{ x: door.x, z: door.z }, { x: door.toX, z: door.toZ }, { x: back.x, z: back.z }, { x: back.toX, z: back.toZ }]) expect(cnav.isBlocked(p.x, p.z)).toBe(false);
    expect(cnav.findPath({ x: door.x, z: door.z }, { x: door.toX, z: door.toZ })).toBeNull();
  });
});

describe("Slottets fjender (stueetagen)", () => {
  const castle = ZONES.castle_ground;
  const cnav = new NavGrid(castle.layout(), castle);
  const floor = CASTLE_FLOORS.ground;
  const gateIn = { x: gate("castle_entrance").toX, z: gate("castle_entrance").toZ };

  it("hver lejr ligger i et rum, og fjendernes niveau holder sig til etagens", () => {
    expect(castle.camps.length).toBeGreaterThanOrEqual(15);
    for (const camp of castle.camps) {
      expect(floor.rooms.some((r) => camp.x > r.x0 && camp.x < r.x1 && camp.z > r.z0 && camp.z < r.z1), camp.id).toBe(true);
      for (const kind of camp.monsters) {
        const m = MONSTERS[kind]!;
        expect(m.faction, kind).toBe("vampyrhoffet");
        expect(m.level, `${camp.id}/${kind}`).toBeGreaterThanOrEqual(floor.levelRange[0]);
        expect(m.level, `${camp.id}/${kind}`).toBeLessThanOrEqual(floor.levelRange[1]);
      }
    }
  });

  it("alle fjender står frit og inde i deres rum, og kan nås fra porten", () => {
    for (const p of monsterSpawnPoints(castle.camps)) {
      const camp = castle.camps.find((c) => Math.hypot(p.x - c.x, p.z - c.z) <= c.radius + 0.01)!;
      const room = floor.rooms.find((r) => camp.x > r.x0 && camp.x < r.x1 && camp.z > r.z0 && camp.z < r.z1)!;
      expect(p.x, `${camp.id}/${p.kind} x`).toBeGreaterThan(room.x0 + 0.8);
      expect(p.x, `${camp.id}/${p.kind} x`).toBeLessThan(room.x1 - 0.8);
      expect(p.z, `${camp.id}/${p.kind} z`).toBeGreaterThan(room.z0 + 0.8);
      expect(p.z, `${camp.id}/${p.kind} z`).toBeLessThan(room.z1 - 0.8);
      expect(cnav.isBlocked(p.x, p.z), `${camp.id}/${p.kind}`).toBe(false);
      // Det forbudte bibliotek ligger bag en låst port og nås derfra.
      const from = room.id === "ground_forbidden" ? { x: gate("library_door").toX, z: gate("library_door").toZ } : gateIn;
      expect(cnav.findPath(from, p), `${camp.id}/${p.kind} kan nås`).not.toBeNull();
    }
  });

  it("bibliotekaren vogter nøglen til det forbudte bibliotek", () => {
    expect(castle.camps.some((c) => c.monsters.includes("vampire_librarian"))).toBe(true);
    expect(LOOT_TABLES.vampire_librarian!.entries.some((e) => e.items.includes("library_key") && e.chance === 1)).toBe(true);
  });
});

describe("Frostplateauet", () => {
  const frost = ZONES.frost;
  const layout = frost.layout();
  const fnav = new NavGrid(layout, frost);
  const snav = new NavGrid(ZONES.start.layout(), ZONES.start);
  const pass = gate("frost_pass");
  const exit = gate("frost_exit");
  const arrival = { x: pass.toX, z: pass.toZ };

  it("passet fra Lindevang og vejen tilbage står og lander frit", () => {
    expect(gateZone(pass)).toBe("start");
    expect(pass.toZone).toBe("frost");
    expect(snav.isBlocked(pass.x, pass.z)).toBe(false);
    expect(fnav.isBlocked(pass.toX, pass.toZ)).toBe(false);
    expect(gateZone(exit)).toBe("frost");
    expect(exit.toZone).toBe("start");
    expect(fnav.isBlocked(exit.x, exit.z)).toBe(false);
    expect(snav.isBlocked(exit.toX, exit.toZ)).toBe(false);
    // Man kan gå fra Lindevangs landsby op i passet.
    expect(snav.findPath({ x: -20, z: 60 }, { x: pass.x, z: pass.z })).not.toBeNull();
  });

  it("søerne, lundene, ruinen og hytterne kan nås fra ankomsten", () => {
    const targets = [
      ...FROST_LAKES.map((l) => ({ x: l.x, z: l.z })),
      ...FROST_GROVES.map((g) => ({ x: g.x + g.r * 0.4, z: g.z - g.r * 0.4 })),
      { x: GIANT_RUIN.x, z: GIANT_RUIN.z - 6 },
      ...FROST_CABINS.map((c) => ({ x: c.x + Math.sin(c.rotY) * 6, z: c.z + Math.cos(c.rotY) * 6 })),
    ];
    for (const t of targets) {
      expect(fnav.isBlocked(t.x, t.z), `${t.x},${t.z}`).toBe(false);
      expect(fnav.findPath(arrival, t), `${t.x},${t.z}`).not.toBeNull();
    }
  });

  it("isen er glat og flad, og sneen ved siden af er ikke", () => {
    for (const l of FROST_LAKES) {
      expect(frost.ice!(l.x, l.z)).toBe(1);
      expect(frost.ice!(l.x + l.r + 2, l.z)).toBe(0);
      expect(frost.height(l.x + l.r * 0.5, l.z)).toBeCloseTo(lakeLevel(l), 5);
      expect(frost.height(l.x + l.r + 6, l.z)).toBeGreaterThan(lakeLevel(l));
    }
  });

  it("skoven er en blanding af åbent land, let skov og tæt skov", () => {
    const counts = { open: 0, light: 0, dense: 0 };
    for (let x = -96; x <= 96; x += 4)
      for (let z = -96; z <= 96; z += 4) {
        const d = forestDensity(x, z);
        if (d > 0.6) counts.dense++;
        else if (d > 0.2) counts.light++;
        else counts.open++;
      }
    const total = counts.open + counts.light + counts.dense;
    for (const share of Object.values(counts)) expect(share / total).toBeGreaterThan(0.15);
    const trees = layout.filter((p) => p.kind === "tree").length;
    expect(trees).toBeGreaterThan(600);
    expect(trees).toBeLessThan(3000);
  });

  it("zonen rummer alle rekvisitter, og der står ingen træer på isen", () => {
    const half = frost.size / 2 - 4;
    for (const p of layout) {
      expect(Math.abs(p.x)).toBeLessThan(half);
      expect(Math.abs(p.z)).toBeLessThan(half);
      if (p.kind === "tree" || p.kind === "rock") expect(frost.ice!(p.x, p.z), `${p.kind} ${p.x},${p.z}`).toBe(0);
    }
    expect(layout.filter((p) => p.kind === "block" && p.part === "cabin_wall")).toHaveLength(FROST_CABINS.length * 5);
  });

  it("hytterne står på flad jord, og man kan gå ind gennem døren", () => {
    FROST_CABINS.forEach((c, i) => {
      const floor = cabinFloor(i);
      // Pladen er flad under hele hytten og lidt ud omkring den.
      for (const [lx, lz] of [[-3, -3.5], [3, -3.5], [-3, 3.5], [3, 3.5], [0, 0]] as const) {
        const x = c.x + lx * Math.cos(c.rotY) + lz * Math.sin(c.rotY);
        const z = c.z - lx * Math.sin(c.rotY) + lz * Math.cos(c.rotY);
        expect(frost.height(x, z), `${c.id} ${lx},${lz}`).toBeCloseTo(floor, 3);
      }
      // Midt i hytten er der fri bane, og man kan gå derind fra ankomsten.
      expect(fnav.isBlocked(c.x, c.z), c.id).toBe(false);
      expect(fnav.findPath(arrival, { x: c.x, z: c.z }), c.id).not.toBeNull();
      // Bagvæggen spærrer: punktet lige uden for den er ikke nået gennem væggen.
      const bx = c.x - Math.sin(c.rotY) * 3;
      const bz = c.z - Math.cos(c.rotY) * 3;
      expect(fnav.isBlocked(bx, bz), `${c.id} bagvæg`).toBe(true);
    });
  });
});

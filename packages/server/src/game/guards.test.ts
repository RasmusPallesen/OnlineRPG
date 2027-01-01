import { beforeAll, describe, expect, it } from "vitest";
import {
  FACTIONS, FLODDAL, FLODDAL_EVENTS, MONSTERS, NO_ATTRIBUTES, NPCS, SIM_DT, TOWNSFOLK, ZONES, ZonePhysics, ZoneState, daysOf, emptyQuestLog, folkGround, folkPlans, isNeutral, killHits,
  loadRapier, monstersHostile, sanitizeContent, defaultContent, starterInventory,
  type CharacterModel, type MonsterSpawnPoint, type XpEvent, type ZoneId,
} from "@onlinerpg/shared";
import type { MonsterEntity } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";
import { ZoneWorld } from "./ZoneWorld";

let start: ZonePhysics;
let valley: ZonePhysics;
beforeAll(async () => {
  ZoneWorld.rareSpawnChance = 0;
  const rapier = await loadRapier();
  start = new ZonePhysics(rapier, ZONES.start);
  valley = new ZonePhysics(rapier, ZONES.valley);
});

const at = (kind: string, x: number, z: number): MonsterSpawnPoint => ({ kind, x, z, rotY: 0 });

function world(spawns: MonsterSpawnPoint[], zone: ZoneId = "start") {
  const physics = zone === "start" ? start : valley;
  const xp: XpEvent[] = [];
  const news: string[] = [];
  const notices: string[] = [];
  const w = new ZoneWorld(physics, new ZoneState({ zoneId: zone }), {
    combat: () => {}, xp: (_id: string, e: XpEvent) => xp.push(e), announce: (t: string) => news.push(t), inventory: () => {}, loot: () => {}, received: () => {},
    notice: (_id: string, t: string) => notices.push(t), cast: () => {}, chat: () => {}, quests: () => {}, attributes: () => {}, factions: () => {}, transfer: () => {},
  }, spawns);
  const seconds = (s: number, each?: () => void) => {
    for (let i = 0; i < Math.round(s / SIM_DT); i++) w.tick(), each?.();
  };
  const move = (p: PlayerEntity, x: number, z: number) => p.body.setPosition(x, physics.heightAt(x, z) + 0.05, z);
  const join = (x: number, z: number, level = 20, model: CharacterModel = "knight") => {
    const p = w.addPlayer("p", { name: "p", model, level, xp: 0, inventory: starterInventory(model), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null }, null);
    move(p, x, z);
    return p;
  };
  const of = (kind: string) => [...w.monstersById.values()].filter((m) => m.spawn.kind === kind);
  const guard = (kind: string, x: number, z: number, npc = "test") => {
    const g = w.addGuard(kind, npc, "Testvagten", { mainHand: "steel_sword" }, { x, z, rotY: 0 });
    g.duty = () => g.standStill();
    return g;
  };
  return { w, xp, news, notices, seconds, join, move, of, guard };
}
const hurt = (m: MonsterEntity) => m.state.hp < m.state.maxHp;

describe("hvem der angriber hvem", () => {
  const m = (kind: string) => MONSTERS[kind]!;
  it("vagten tager rivaler og det, der er fjendtligt af natur, men lader fredelige være", () => {
    expect(monstersHostile(m("floddal_guard"), m("crow_robber"), null)).toBe(true);
    expect(monstersHostile(m("crow_robber"), m("floddal_guard"), null)).toBe(true);
    expect(monstersHostile(m("floddal_guard"), m("winter_wolf"), null)).toBe(true);
    expect(monstersHostile(m("frostalf_lightwarden"), m("frost_spirit"), null)).toBe(true);
    for (const kind of ["red_deer", "farm_nisse", "road_sellsword", "caravan_guard", "heath_guard", "frostalf_mage"]) expect(monstersHostile(m("floddal_guard"), m(kind), null), kind).toBe(false);
  });

  it("almindelige monstre begynder ikke at slås med hinanden", () => {
    expect(monstersHostile(m("crow_robber"), m("winter_wolf"), null)).toBe(false);
    expect(monstersHostile(m("frostalf_mage"), m("frost_spirit"), null)).toBe(false);
  });

  it("fraktionsløse flytter ingen anseelse", () => {
    expect(isNeutral(m("road_sellsword"))).toBe(true);
    expect(killHits("fraktionslos", 3)).toEqual([]);
    expect(FACTIONS.floddal.enemies).not.toContain("fraktionslos");
  });

  it("ugyldige vagter renses væk med en advarsel", () => {
    const raw = defaultContent();
    raw.npcs.find((n) => n.id === "palle")!.guard = "crow_robber";
    (raw.monsters.find((x) => x.kind === "crow_archer") as { traits?: unknown }).traits = { guard: true, neutral: true };
    const { content, warnings } = sanitizeContent(raw as never);
    expect(content.npcs.find((n) => n.id === "palle")!.guard).toBeUndefined();
    expect(content.npcs.find((n) => n.id === "hedda")!.guard).toBe("heath_guard");
    expect(content.monsters.some((x) => x.kind === "crow_archer")).toBe(false);
    expect(warnings.some((x) => x.includes("palle"))).toBe(true);
  });
});

describe("vagter i kamp", () => {
  it("vagten og røveren går løs på hinanden, og vagten vinder", () => {
    const t = world([at("crow_robber", 0, 50)]);
    const g = t.guard("floddal_guard", 0, 42);
    const [robber] = t.of("crow_robber");
    let hit = false;
    t.seconds(90, () => (hit ||= hurt(g)));
    expect(robber!.alive).toBe(false);
    expect(hit).toBe(true);
    expect(g.alive).toBe(true);
    expect(t.xp).toHaveLength(0);
  });

  it("hele vagten kommer, når en af dem bliver slået", () => {
    const t = world([at("crow_captain", 0, 50)]);
    t.guard("floddal_guard", 0, 44, "a");
    const far = t.guard("floddal_guard", 0, 24, "b");
    t.seconds(12);
    expect(far.body.state.z).toBeGreaterThan(30);
  });

  it("en venlig spiller kan ikke slå på vagten, men en fjende bliver angrebet", () => {
    const t = world([]);
    const g = t.guard("floddal_guard", 0, 46);
    const p = t.join(0, 44, 20, "barbarian");
    p.state.resource = p.state.maxResource;
    t.seconds(1);
    expect(t.w.setAutoAttack("p", g.id)).toBe("target");
    // Et hvirvelhug kræver en fjende i nærheden, og vagten er ingen.
    expect(t.w.useAbility("p", "cleave", "")).toBe("target");
    expect(p.state.hp).toBe(p.state.maxHp);
    p.standings.floddal = -500;
    let least = p.state.maxHp;
    t.seconds(15, () => (least = Math.min(least, p.state.hp)));
    expect(g.state.target).toBe("p");
    expect(least).toBeLessThan(p.state.maxHp);
    expect(t.w.setAutoAttack("p", g.id)).toBeNull();
  });

  it("spilleren skal have gjort en fjerdedel af arbejdet for at blive belønnet", () => {
    for (const [share, paid] of [[0.1, 0], [0.4, 1]] as const) {
      const t = world([at("crow_robber", 0, 50)]);
      const p = t.join(0, 80, 4);
      const g = t.guard("floddal_guard", 0, 48);
      const [robber] = t.of("crow_robber");
      robber!.takeDamage(Math.ceil(robber!.state.maxHp * share), p.id, t.w.time);
      p.state.invisible = true;
      while (robber!.alive) t.w.monsterStrike(g, robber!);
      expect(t.xp).toHaveLength(paid);
    }
  });

  it("monstret vender sig mod vagten, når han gør mest skade", () => {
    const t = world([at("crow_captain", 0, 50)]);
    const p = t.join(0, 53, 30);
    const [boss] = t.of("crow_captain");
    boss!.takeDamage(1, p.id, t.w.time);
    t.seconds(0.2);
    expect(boss!.state.target).toBe("p");
    const g = t.guard("floddal_guard", 0, 48);
    t.seconds(8);
    expect(hurt(g)).toBe(true);
  });
});

describe("neutrale og fraktionsløse", () => {
  it("lader spillere og vagter være, og ingen rører dem", () => {
    const t = world([at("road_sellsword", 0, 48), at("crow_robber", 0, 60)]);
    const [s] = t.of("road_sellsword");
    t.guard("floddal_guard", 3, 40);
    const p = t.join(1, 47);
    p.standings.fraktionslos = -2000;
    t.seconds(6);
    expect(s!.ai).toBe("idle");
    expect(s!.foe).toBeNull();
    expect(hurt(s!)).toBe(false);
  });

  it("slår igen, når den bliver angrebet, uden at det koster anseelse", () => {
    const t = world([at("road_sellsword", 0, 48)]);
    const [s] = t.of("road_sellsword");
    const p = t.join(0, 46);
    const before = { ...p.standings };
    s!.takeDamage(5, "p", t.w.time);
    // Et slag kan ramme ved siden af, så den får tid til flere.
    for (let i = 0; i < 30 && p.state.hp === p.state.maxHp; i++) t.seconds(1);
    expect(p.state.hp).toBeLessThan(p.state.maxHp);
    s!.state.hp = 1;
    expect(t.w.setAutoAttack("p", s!.id)).toBeNull();
    for (let i = 0; i < 30 && s!.alive; i++) t.seconds(1);
    expect(s!.alive).toBe(false);
    expect(t.xp).toHaveLength(1);
    expect(p.standings).toEqual(before);
  });

  it("slår også igen på et monster", () => {
    const t = world([at("road_sellsword", 0, 48), at("crow_robber", 0, 50)]);
    const [s] = t.of("road_sellsword");
    const [r] = t.of("crow_robber");
    t.w.monsterStrike(r!, s!);
    t.seconds(5);
    expect(hurt(r!)).toBe(true);
  });
});

describe("vagterne i Floddal", () => {
  const night = daysOf({ day: 10, month: 5, year: 3 }) + 1 / 24;
  const noon = daysOf({ day: 10, month: 5, year: 3 }) + 12 / 24;
  const guards = (w: ZoneWorld) => [...w.monstersById.values()].filter((m) => m.alive && m.npcName);
  const named = (w: ZoneWorld, npc: string) => guards(w).find((m) => m.state.npc === npc);

  it("de to på post og dem, der er på vagt, er der, og resten er hjemme", () => {
    const t = world([], "valley");
    let days = noon;
    t.w.days = () => days;
    t.w.startGuards();
    const onDuty = (d: number) => TOWNSFOLK.filter((f) => f.guard && !folkPlans(d).get(f.id)!.place?.inside).map((f) => `folk:${f.id}`);
    expect(guards(t.w).map((g) => g.state.npc).sort()).toEqual(["palle", "ulrik", "morga", "pik", "zirka", ...onDuty(noon)].sort());
    days = night;
    t.seconds(1);
    expect(guards(t.w).map((g) => g.state.npc).sort()).toEqual(["palle", "ulrik", "morga", "pik", "zirka", ...onDuty(night)].sort());
    expect(onDuty(night)).toHaveLength(8);
    // Runden følger uret, så en af dem kan stå på broen: mål til dækket og ikke til flodens bund.
    for (const g of guards(t.w)) expect(Math.abs(g.body.state.y - folkGround(g.body.state.x, g.body.state.z)), g.name).toBeLessThan(1);
    expect(named(t.w, "folk:holger")!.state.offHand).toBe("torch");
  });

  it("nattevagterne går deres runder ad gaderne uden at sidde fast", () => {
    const t = world([], "valley");
    t.w.days = () => night;
    t.w.startGuards();
    t.join(FLODDAL.x, FLODDAL.z + 8);
    t.seconds(1);
    const walkers = ["holger", "sigrid", "bjarke", "tyra", "egil"].map((id) => named(t.w, `folk:${id}`)!);
    const last = walkers.map((g) => ({ ...g.body.state }));
    const walked = walkers.map(() => 0);
    let jumps = 0;
    t.seconds(90, () => walkers.forEach((g, i) => {
      const d = Math.hypot(g.body.state.x - last[i]!.x, g.body.state.z - last[i]!.z);
      if (d > 1) jumps++;
      walked[i]! += d;
      last[i] = { ...g.body.state };
    }));
    expect(jumps).toBeLessThanOrEqual(1);
    walked.forEach((d, i) => expect(d, walkers[i]!.name).toBeGreaterThan(70));
  }, 60_000);

  it("under et krageangreb løber vagten til porten og slår fra sig", () => {
    const t = world([], "valley");
    t.w.days = () => noon;
    t.w.startGuards();
    const p = t.join(NPCS.palle!.x, NPCS.palle!.z);
    p.state.invisible = true;
    t.seconds(1);
    let event: string | null = null;
    t.w.scene = () => ({ wet: false, event });
    event = "floddal_krageangreb";
    t.w.addSpawns([{ ...FLODDAL_EVENTS.find((e) => e.event.id === event)!.event.spawn!, respawn: 600 }]);
    t.seconds(100);
    expect(guards(t.w).length).toBeGreaterThanOrEqual(10);
    expect([...t.w.monstersById.values()].filter((m) => m.alive && m.def.faction === "kragebanden")).toHaveLength(0);
  }, 60_000);

  it("Palle er slået ud et minut, når han falder, og kan tales med igen bagefter", () => {
    const t = world([], "valley");
    t.w.startGuards();
    const palle = named(t.w, "palle")!;
    const p = t.join(palle.body.state.x + 1, palle.body.state.z);
    const talk = () => {
      t.notices.length = 0;
      t.w.shopAction(p.id, { npc: "palle" } as never);
      return t.notices.join();
    };
    expect(talk()).not.toMatch(/slået ud|langt fra/);
    // Han er dér, hvor han står nu, ikke på sin gamle plads.
    palle.place(palle.body.state.x + 12, palle.body.state.z);
    expect(talk()).toMatch(/langt fra/);
    palle.takeDamage(99_999, "ingen", t.w.time);
    t.seconds(1);
    expect(talk()).toMatch(/slået ud/);
    t.seconds(62);
    expect(named(t.w, "palle")).toBeDefined();
    expect(talk()).not.toMatch(/slået ud|langt fra/);
  }, 60_000);
});

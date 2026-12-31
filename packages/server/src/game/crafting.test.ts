import { beforeAll, describe, expect, it } from "vitest";
import {
  ANVIL, FLODDAL, MATERIALS, SILVER, NO_ATTRIBUTES, SIM_DT, SMITH_STEPS, ZONES, ZonePhysics, ZoneState, craftLevel, emptyQuestLog, loadRapier, rocksAround, sellPrice, starterInventory, ITEMS,
  type Rock, type WorkEvent, type WorkSnapshot,
} from "@onlinerpg/shared";
import { ZoneWorld } from "./ZoneWorld";

let physics: ZonePhysics;
let veins: Rock[] = [];
let dull: Rock[] = [];
beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier(), ZONES.valley);
  const rocks = new Map<string, Rock>();
  for (let x = -400; x <= 400; x += 128) for (let z = -400; z <= 400; z += 128) for (const r of rocksAround({ x: FLODDAL.x + x, z: FLODDAL.z + z })) rocks.set(r.key, r);
  veins = [...rocks.values()].filter((r) => r.ore === "copper");
  dull = [...rocks.values()].filter((r) => !r.ore);
});

function setup(random = 0.5) {
  const notices: string[] = [];
  const lines: string[] = [];
  const works: (WorkSnapshot | null)[] = [];
  const events: WorkEvent[] = [];
  const nothing = () => {};
  const world = new ZoneWorld(
    physics,
    new ZoneState({ zoneId: "valley" }),
    {
      combat: nothing, xp: nothing, announce: nothing, inventory: nothing, loot: nothing, received: nothing, cast: nothing, chat: (_ids, text) => lines.push(text),
      notice: (_id, text) => notices.push(text), quests: nothing, attributes: nothing, factions: nothing, transfer: nothing,
      work: (_id, w) => works.push(w), workEvent: (e) => events.push(e),
    },
    [],
    () => random,
  );
  const p = world.addPlayer("a", { name: "Asta", model: "knight", level: 5, xp: 0, inventory: starterInventory("knight"), quests: emptyQuestLog(), attributes: { ...NO_ATTRIBUTES }, spec: null, actionBar: null, respawnPoint: null }, null);
  p.lastCombatAt = -100;
  const wait = (s: number) => {
    for (let i = 0; i < s / SIM_DT; i++) world.tick();
  };
  const stand = (at: { x: number; z: number }) => {
    p.body.setPosition(at.x, physics.heightAt(at.x, at.z) + 0.05, at.z);
    p.syncFromBody();
  };
  const go = (a: unknown) => {
    wait(1.6);
    world.crafting.action("a", a);
  };
  return { world, p, wait, stand, go, notices, lines, works, events };
}
const beside = (r: Rock) => ({ x: r.x + r.scale + 1.2, z: r.z });
/** En klippe uden naboer, så den, man står ved, er den rigtige. */
const alone = (list: Rock[]) => list.find((r) => rocksAround(r).every((o) => o === r || o.key === r.key || Math.hypot(o.x - r.x, o.z - r.z) > 8))!;

describe("minedrift", () => {
  it("man finder en åre, hugger i den, og den er tømt for en selv bagefter", () => {
    const { p, stand, go, works, events, notices } = setup();
    const rock = alone(veins);
    stand(beside(rock));
    go({ op: "knock" });
    expect(events.at(-1)).toMatchObject({ a: "knock", clear: 1 });
    expect(works.at(-1)?.mine).toMatchObject({ ore: "copper", layer: 0 });
    for (const act of ["listen", "dig", "dig"]) go({ op: "mine", act });
    expect(works.at(-1)?.mine?.layer).toBe(2);
    go({ op: "stop" });
    expect(works.at(-1)?.result?.xp).toBeGreaterThan(0);
    expect(p.inventory.pouch.copper).toBe(3);
    expect(p.skills.crafts!.mining!.veins[rock.key]!.ore).toBe("copper");
    go({ op: "knock" });
    expect(works.at(-1)?.result).toBeDefined();
    expect(notices.at(-1)).toContain("tømt");
  });

  it("en død klippe fortæller, hvor der er en åre, og langt fra klipper sker der intet", () => {
    const { stand, go, works, notices, events } = setup();
    stand(beside(alone(dull)));
    go({ op: "knock" });
    expect(works).toHaveLength(0);
    expect(events.at(-1)!.clear).toBeLessThan(1);
    expect(notices.at(-1)).toMatch(/mod (nord|syd|øst|vest)|dødt bump/);
    stand(FLODDAL);
    go({ op: "knock" });
    expect(notices.at(-1)).toContain("ved en klippe");
  });

  it("graver man for grådigt, styrter det ned, og man går man væk, får man det med, man har", () => {
    const { p, stand, go, works, wait } = setup(0.99);
    const rock = alone(veins);
    stand(beside(rock));
    go({ op: "knock" });
    for (let i = 0; i < 6; i++) go({ op: "mine", act: "dig" });
    expect(works.at(-1)?.result?.ok).toBe(false);
    const two = setup();
    two.stand(beside(rock));
    two.go({ op: "knock" });
    two.go({ op: "mine", act: "dig" });
    two.stand(FLODDAL);
    two.wait(1);
    expect(two.works.at(-1)?.result?.ok).toBe(true);
    expect(two.p.inventory.pouch.copper).toBe(1);
    expect(p.inventory.pouch.copper ?? 0).toBeLessThan(4);
    wait(0);
  });
});

describe("smedning", () => {
  const ready = (random?: number) => {
    const s = setup(random);
    s.stand({ x: ANVIL.x + 1, z: ANVIL.z + 1 });
    Object.assign(s.p.inventory.pouch, { copper: 20, coal: 10, haft: 5 });
    return s;
  };
  const RECIPE = { recipe: "buckle", metal: "copper" };
  const piece = (go: (a: unknown) => void, acts = ["hard", "hard", "heat", "water", "edge"]) => {
    go({ op: "forge", ...RECIPE });
    for (const act of acts) go({ op: "smith", act });
  };

  it("fem greb giver en genstand med kvalitet og mester, og den overlever at blive gemt", () => {
    const { p, go, works } = ready(0.5);
    piece(go);
    const { result } = works.at(-1)!;
    expect(result).toMatchObject({ ok: true, item: "forged_buckle" });
    const stack = p.inventory.bag.find((s) => s?.id === "forged_buckle")!;
    expect(stack.made).toMatchObject({ by: "Asta", metal: "copper", q: result!.quality });
    expect(p.inventory.pouch).toMatchObject({ copper: 18, coal: 9 });
    expect(craftLevel(p.skills.crafts!.smithing!.xp)).toBeGreaterThanOrEqual(1);
    expect(p.skills.crafts!.smithing!.done["buckle:copper"]).toBe(1);
  });

  it("kræver ambolt, materialer og niveau, og man kan ikke skynde sig", () => {
    const { p, stand, go, world, notices, works } = ready();
    go({ op: "forge", recipe: "plate", metal: "copper" });
    expect(notices.at(-1)).toContain("kræver smedning");
    delete p.inventory.pouch.coal;
    go({ op: "forge", ...RECIPE });
    expect(notices.at(-1)).toContain("kul");
    p.inventory.pouch.coal = 5;
    stand({ x: ANVIL.x + 30, z: ANVIL.z });
    go({ op: "forge", ...RECIPE });
    expect(notices.at(-1)).toContain("ambolten");
    stand({ x: ANVIL.x + 1, z: ANVIL.z + 1 });
    go({ op: "forge", ...RECIPE });
    go({ op: "smith", act: "hard" });
    for (let i = 0; i < 5; i++) world.crafting.action("a", { op: "smith", act: "hard" });
    expect(works.at(-1)!.smith!.step).toBe(1);
    for (const bad of [null, 4, {}, { op: "smith", act: "flyv" }, { op: "forge", recipe: "__proto__", metal: "iron" }, { op: "buy", material: "iron", n: 5 }]) go(bad);
    expect(works.at(-1)!.smith!.step).toBe(1);
  });

  it("lægger man det fra sig, får man det halve metal", () => {
    const { p, go, wait, stand, works } = ready();
    go({ op: "forge", ...RECIPE });
    stand({ x: ANVIL.x + 40, z: ANVIL.z });
    wait(1);
    expect(works.at(-1)).toBeNull();
    expect(p.inventory.pouch.copper).toBe(19);
    stand({ x: ANVIL.x + 1, z: ANVIL.z + 1 });
    go({ op: "forge", ...RECIPE });
    p.state.dead = true;
    wait(1);
    expect(p.inventory.pouch.copper).toBe(18);
  });

  it("et mesterværk kan få et navn, men kun ét", () => {
    const { p, go, world, notices } = ready(0.95);
    world.crafting.setLevel("a", "smithing", 14, 5);
    let made;
    for (let i = 0; i < 6 && !made; i++) {
      for (const acts of [["hard", "soft", "water", "edge", "edge"], ["hard", "heat", "soft", "water", "edge"]]) piece(go, acts);
      made = p.inventory.bag.find((s) => s?.made?.q === 3);
    }
    expect(made).toBeDefined();
    go({ op: "name", name: "<script>" });
    expect(notices.at(-1)).toContain("bogstaver");
    go({ op: "name", name: "Solspændet" });
    expect(p.inventory.bag.some((s) => s?.made?.name === "Solspændet")).toBe(true);
    go({ op: "name", name: "Igen" });
    expect(notices.at(-1)).toContain("ikke noget mesterværk");
  });

  it("rutinen kræver øvelse, laver flere i træk og lærer næsten intet", () => {
    const { p, go, wait, notices, works } = ready(0.5);
    go({ op: "routine", craft: "smithing", recipe: "buckle", base: "copper", n: 3 });
    expect(notices.at(-1)).toContain("rutinen");
    for (let i = 0; i < 3; i++) piece(go);
    const before = p.inventory.bag.filter((s) => s?.id === "forged_buckle").length;
    go({ op: "routine", craft: "smithing", recipe: "buckle", base: "copper", n: 99 });
    wait(30);
    expect(works.at(-1)?.result).toBeDefined();
    expect(works.at(-1)!.routine!.of).toBe(10);
    expect(p.inventory.bag.filter((s) => s?.id === "forged_buckle").length).toBeGreaterThan(before);
    expect(works.at(-1)!.result!.xp).toBeLessThan(40);
  });

  it("Brand sælger skæfter, og de giver ikke gevinst at sælge videre", () => {
    const { p, go, notices } = ready();
    p.inventory.copper = 1000;
    go({ op: "buy", material: "haft", n: 1 });
    expect(p.inventory.copper).toBe(1000 - MATERIALS.haft.price! * SILVER);
    go({ op: "buy", material: "haft", n: 20 });
    expect(notices.at(-1)).toContain("penge");
    expect(sellPrice(ITEMS.forged_knife!.value, 60)).toBeLessThan((MATERIALS.haft.price! + MATERIALS.coal.price!) * SILVER);
  });
});

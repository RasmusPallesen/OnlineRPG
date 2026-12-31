import { ABILITIES, FIREWOOD, ITEMS, MONSTERS, knownAbilities, type CampfireState, type Navigation, type PlayerState } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { Gatherings, fireSpot, peaceful, type Guest } from "./gathering";
import { Lore, TACTICS, loreLines, tacticsFor, tell, type Story } from "./lore";
import { nextHelp, type Friend } from "./support";
import { campsFor, homeFor } from "./world";

const KIND = "skeleton_warrior";
const story = (over: Partial<Story> = {}): Story => ({ kind: KIND, tactic: "guard", together: false, n: 3, wins: 3, score: 2.7, from: "Asger", ...over });
const CAN = ["straight", "guard", "weaken"] as const;

describe("det, en bot lærer", () => {
  it("vælger det, der har virket, og går væk fra det, der ikke har", () => {
    const l = new Lore("Birla");
    expect(l.best(KIND, false, CAN)).toBe("straight");
    l.record({ kind: KIND, tactic: "straight", together: false }, false, 1);
    expect(l.best(KIND, false, CAN)).not.toBe("straight");
    l.record({ kind: KIND, tactic: "weaken", together: false }, true, 0.1);
    expect(l.best(KIND, false, CAN)).toBe("weaken");
    // Alene og sammen er to forskellige erfaringer.
    expect(l.best(KIND, true, CAN)).toBe("straight");
  });

  it("bruger andres råd, og de samme kampe tæller kun én gang", () => {
    const l = new Lore("Birla");
    expect(l.hear(story())).toBe(true);
    expect(l.best(KIND, false, CAN)).toBe("guard");
    expect(l.hear(story())).toBe(false);
    expect(l.hear(story({ n: 4, wins: 4, score: 3.6 }))).toBe(true);
    expect(l.toJSON().heard).toHaveLength(1);
    // Ens egne kampe er ikke nyt, når de kommer tilbage gennem en anden.
    expect(l.hear(story({ from: "Birla" }))).toBe(false);
  });

  it("frygter det, der har slået den eller en, den har talt med, til sejrene er flest", () => {
    const l = new Lore("Birla");
    l.hear(story({ n: 1, wins: 0, score: -1 }));
    expect(l.fears(KIND, false)).toBe(true);
    expect(l.fears(KIND, true)).toBe(false);
    l.record({ kind: KIND, tactic: "weaken", together: false }, true, 0.2);
    expect(l.fears(KIND, false)).toBe(false);
  });

  it("fortæller helst egne nederlag, siger hvem en historie kommer fra, og tier om det, alle har hørt", () => {
    const [a, b] = [new Lore("Asger"), new Lore("Birla")];
    a.record({ kind: KIND, tactic: "straight", together: false }, true, 0.1);
    a.record({ kind: KIND, tactic: "weaken", together: false }, false, 1);
    a.sawHeavy(KIND, "Kløvehug");
    const first = a.storyFor([b])!;
    expect(first).toMatchObject({ tactic: "weaken", wins: 0, heavy: "Kløvehug" });
    expect(tell(first, "Asger")).toContain("Pas på");
    expect(tell(first, "Corvin")).toContain("Asger fortalte mig");
    b.hear(first);
    expect(b.knowsHeavy(KIND)).toBe(true);
    b.hear(a.storyFor([b])!);
    expect(a.storyFor([b])).toBeNull();
    expect(new Lore("Birla", JSON.parse(JSON.stringify(b.toJSON()))).toJSON()).toEqual(b.toJSON());
    expect(loreLines(b.toJSON(), "Birla")[0]).toContain("Hørt fra Asger");
  });

  it("hver historie kan være i en chatlinje", () => {
    for (const kind of Object.keys(MONSTERS))
      for (const tactic of TACTICS)
        for (const [n, wins] of [[1, 0], [12, 12], [12, 5]] as const) expect(tell(story({ kind, tactic, n, wins, score: wins, together: true, heavy: "Jordskælvende hammerslag" }), "Petronella").length).toBeLessThanOrEqual(200);
  });

  it("kun taktikker, klassen kan", () => {
    const can = (model: "knight" | "mage" | "rogue", level: number) => tacticsFor(knownAbilities(model, level, null).map((id) => ABILITIES[id]), model === "mage");
    expect(can("rogue", 1)).toEqual(["straight"]);
    expect(can("knight", 10)).toEqual(["straight", "guard", "control"]);
    expect(can("mage", 10)).toEqual([...TACTICS]);
  });
});

describe("hjælp til andre", () => {
  const friend = (id: string, over: Partial<PlayerState> = {}, group = false): Friend => ({ id, group, p: { x: 0, z: 0, hp: 100, maxHp: 100, resource: 100, maxResource: 100, model: "priest", statuses: "", auto: "", dead: false, invisible: false, ...over } as PlayerState });
  const priest = knownAbilities("priest", 10, null).map((id) => ABILITIES[id]);

  it("heler den, der har det værst, også uden for gruppen", () => {
    const help = nextHelp(friend("mig"), [friend("a", { hp: 70 }), friend("b", { hp: 30 })], priest, true);
    expect(help).toMatchObject({ ability: { kind: "heal" }, target: "b" });
    expect(nextHelp(friend("mig"), [friend("død", { hp: 0, dead: true }), friend("væk", { hp: 10, x: 80 })], priest, false)).toBeNull();
  });
  it("renser, dækker den, der slås, og velsigner gruppen, når der er ro", () => {
    expect(nextHelp(friend("mig"), [friend("a", { statuses: "poisoned:8" })], priest, false)).toMatchObject({ ability: { id: "cleanse" }, target: "a" });
    expect(nextHelp(friend("mig"), [friend("a", { hp: 80, auto: "m1" })], priest, false)).toMatchObject({ ability: { id: "faith_shield" }, target: "a" });
    const bless = nextHelp(friend("mig"), [friend("a", {}, true)], priest, true);
    expect(bless?.ability.id).toMatch(/^blessing_/);
    expect(nextHelp(friend("mig"), [friend("a", {}, true)], priest, false)).toBeNull();
    const blessed = "blessing_might:100,blessing_ward:100";
    expect(nextHelp(friend("mig", { statuses: blessed }), [friend("a", { statuses: blessed }, true), friend("fremmed")], priest, true)).toBeNull();
  });
});

describe("lejrbålet", () => {
  const nav = { isBlocked: () => false, clearLine: () => true, findPath: () => [] } as unknown as Navigation;

  it("har et fredeligt sted tæt på alle, der går på jagt", () => {
    for (const level of [1, 8, 15]) {
      const spot = fireSpot(campsFor(level, homeFor(level))[0]!, nav, []);
      expect(spot, String(level)).not.toBeNull();
      expect(peaceful(spot!)).toBe(true);
    }
    expect(ITEMS[FIREWOOD]).toBeDefined();
  });

  it("værten tænder det, ordet går på omgang, og kun de fremmødte lærer noget", () => {
    const start = campsFor(5, homeFor(5))[0]!;
    const fires = new Map<string, CampfireState>();
    const said: string[] = [];
    const guest = (name: string) => {
      const lore = new Lore(name);
      return { name, lore, at: { x: start.x, z: start.z } as { x: number; z: number } | null, free: true, fighting: false, follows: null, wood: 6, fires: () => fires, say: (t: string) => void said.push(`${name}: ${t}`), told: () => {}, learn: (s: Story) => (lore.hear(s), null) } satisfies Guest;
    };
    const [a, b, c] = [guest("Asger"), guest("Birla"), guest("Corvin")];
    c.at = { x: start.x + 1000, z: start.z };
    const circle = new Gatherings(nav, [a, b, c]);
    expect(circle.call(a)).toBeNull(); // Ingen har oplevet noget.
    circle.step(61);
    a.lore.record({ kind: KIND, tactic: "guard", together: false }, true, 0.2);
    b.lore.record({ kind: KIND, tactic: "straight", together: false }, false, 1);
    const m = circle.call(a)!;
    expect(m.guests).toEqual([b]);
    expect(circle.meetingOf(b)).toBe(m);
    fires.set("f1", { ...m.at, y: 0, owner: "Asger", fuel: 600, hp: 6 } as CampfireState);
    [a.at, b.at] = [{ ...m.at }, { ...m.at }];
    for (let i = 0; i < 100 && circle.meetings.length > 0; i++) circle.step(1);
    expect(circle.meetings).toHaveLength(0);
    expect(a.lore.toJSON().heard.map((s) => s.from)).toEqual(["Birla"]);
    expect(b.lore.toJSON().heard.map((s) => s.from)).toEqual(["Asger"]);
    expect(c.lore.toJSON().heard).toEqual([]);
    expect(said.length).toBeGreaterThanOrEqual(4);
    expect(circle.call(a)).toBeNull(); // De holder en pause, før de samles igen.
  });
});

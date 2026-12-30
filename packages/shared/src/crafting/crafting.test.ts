import { describe, expect, it } from "vitest";
import { ITEMS } from "../items/items";
import { Inventory, starterInventory } from "../items/inventory";
import { emptySkills, sanitizeSkills } from "../skills";
import { createRng } from "../world/random";
import { FLODDAL } from "../world/valley";
import {
  METALS, METAL, MATERIALS, SMITH_ACTS, SMITH_AHEAD, SMITH_MOODS, SMITH_RECIPES, cleanMadeName, craftLevel, craftXp, emptyCraft, gearStats, itemTitle, learn, lessonXp, mineDone, mineStep,
  nearestVein, novelty, oreNeeds, recipeKey, rockInReach, rocksAround, sanitizeMade, smithCost, smithDone, smithExecution, smithRecipe, smithResult, smithStep, smithTask, startMining, startSmithing, statsOf,
  type Made, type Metal, type MineAct, type Rock, type SmithAct, type SmithMood,
} from ".";

const sword: Made = { q: 3, by: "Asta", metal: "iron", name: "Vinterbid" };

describe("håndlavet udstyr i tasken", () => {
  const bag = () => {
    const inv = new Inventory(starterInventory("knight"), "knight");
    inv.put({ id: "forged_sword", n: 1, made: sword });
    return inv;
  };
  const at = (inv: Inventory) => inv.bag.findIndex((s) => s?.id === "forged_sword");

  it("husker kvalitet, mester og navn, når det tages på, af, flyttes og gemmes", () => {
    const inv = bag();
    const before = inv.stats().power;
    expect(inv.equip(at(inv), 4)).toBeNull();
    expect(inv.made.mainHand).toEqual(sword);
    expect(inv.stats().power - before).toBeGreaterThan(ITEMS.forged_sword!.stats!.power! - 3);
    const again = new Inventory(JSON.parse(JSON.stringify(inv.toJSON())), "knight");
    expect(again.made.mainHand).toEqual(sword);
    // Et andet sværd skubber det i tasken og arver ikke dets kvalitet.
    const old = again.bag.findIndex((s) => s?.id === "worn_sword");
    expect(again.equip(old, 4)).toBeNull();
    expect(again.made.mainHand).toBeUndefined();
    expect(again.bag[at(again)]!.made).toEqual(sword);
    expect(again.move(at(again), 15)).toBeNull();
    expect(new Inventory(again.toJSON(), "knight").bag[15]!.made).toEqual(sword);
    expect(again.take(15)!.made).toEqual(sword);
  });

  it("gamle tasker er som før, og ødelagte data ryger ud", () => {
    const plain = new Inventory(starterInventory("knight"), "knight").toJSON();
    expect(plain.made).toBeUndefined();
    expect(plain.pouch).toBeUndefined();
    expect(sanitizeMade({ q: 99, by: "X", metal: "adamant", name: "<b>" }, "forged_sword")).toEqual({ q: 3, by: "X" });
    expect(sanitizeMade({ q: 2, by: "X" }, "minor_potion")).toBeUndefined();
    const inv = new Inventory({ ...plain, pouch: { copper: 5000, iron: -3, guld: 4 } as never }, "knight");
    expect(inv.pouch).toEqual({ copper: 999 });
  });

  it("kvalitet og metal ændrer tallene, og navnet kan ikke misbruges", () => {
    const power = (q: Made["q"], metal: Metal) => statsOf("forged_greatsword", { q, by: "A", metal }).power!;
    expect(power(3, "iron")).toBeGreaterThan(power(1, "iron"));
    expect(power(1, "iron")).toBeGreaterThan(power(1, "copper"));
    expect(statsOf("forged_wand", { q: 1, by: "A", metal: "copper" }).int).toBeGreaterThan(0);
    expect(gearStats({ mainHand: "worn_sword" }).power).toBe(ITEMS.worn_sword!.stats!.power);
    expect(itemTitle("forged_sword", { q: 1, by: "A", metal: "bog_iron" })).toBe("Sværd af myrejern");
    expect(cleanMadeName("  Vinter  bid ")).toBe("Vinter bid");
    for (const bad of ["", "a", "x".repeat(40), "<b>hej</b>", "http://x.dk", 7]) expect(cleanMadeName(bad), String(bad)).toBeNull();
  });
});

describe("fagniveau", () => {
  it("det nye lærer mest, og det alt for lette lærer intet", () => {
    expect(novelty(0)).toBe(3);
    expect(novelty(50)).toBe(0.25);
    expect(lessonXp(1, 11, 0, 1)).toBe(0);
    expect(lessonXp(3, 1, 0, 1)).toBeGreaterThan(lessonXp(1, 1, 0, 1));
    const p = emptyCraft();
    const first = learn(p, "knife:copper", 1, 1).xp;
    expect(learn(p, "knife:copper", 1, 1).xp).toBeLessThan(first / 3);
    expect(craftLevel(craftXp(12))).toBe(12);
  });

  it("den nysgerrige når niveau 10 mindst dobbelt så hurtigt som den, der gentager", () => {
    const pieces = (curious: boolean) => {
      const p = emptyCraft();
      let n = 0;
      while (craftLevel(p.xp) < 10 && n < 2000) {
        const level = craftLevel(p.xp);
        const open = SMITH_RECIPES.flatMap((r) => METALS.map((m) => ({ key: recipeKey(r.id, m), task: smithTask(r, m) }))).filter((o) => o.task <= level + SMITH_AHEAD);
        // Den, der gentager, holder sig til én ting og skifter kun, når den intet lærer.
        const best = curious ? open.reduce((a, b) => (lessonXp(b.task, level, p.done[b.key] ?? 0, 1) > lessonXp(a.task, level, p.done[a.key] ?? 0, 1) ? b : a)) : open.filter((o) => o.task <= Math.max(1, level - 3)).at(-1) ?? open[0]!;
        learn(p, best.key, best.task, 1);
        n++;
      }
      return n;
    };
    const [curious, repeat] = [pieces(true), pieces(false)];
    expect(curious).toBeGreaterThan(20);
    expect(curious).toBeLessThan(120);
    expect(repeat / curious).toBeGreaterThan(2);
  });

  it("gemmes sammen med færdighederne og renses", () => {
    const skills = emptySkills();
    expect(sanitizeSkills(skills).crafts).toBeUndefined();
    const p = emptyCraft();
    learn(p, "sword:iron", 8, 1);
    p.notes.push("metal:iron");
    p.veins["12,-34"] = { ore: "iron", until: 5 };
    skills.crafts = { smithing: p };
    expect(sanitizeSkills(JSON.parse(JSON.stringify(skills)))).toEqual(skills);
    expect(sanitizeSkills({ crafts: { smithing: { xp: "mange", grips: { flyve: 3 }, best: { x: 9 }, veins: { a: 1 } }, magi: {} } }).crafts).toEqual({ smithing: emptyCraft() });
  });
});

describe("smedning", () => {
  const forge = (acts: SmithAct[], mood: SmithMood, { level = 1, metal = "copper" as Metal, grip = 0 } = {}) => {
    const p = emptyCraft();
    p.xp = craftXp(level);
    for (const g of ["heat", "strike", "quench", "edge"]) p.grips[g] = grip;
    const w = startSmithing(p, smithRecipe("sword")!, metal, () => 0.9, mood);
    for (const a of acts) if (!smithDone(w)) smithStep(w, a, p, () => 0.5);
    return { w, q: smithResult(w) };
  };

  it("en begynder kan lave noget brugbart, men ikke et mesterværk", () => {
    expect(forge(["hard", "hard", "heat", "water", "edge"], "tough").q).toBe(1);
    expect(forge(["soft", "heat", "soft", "hard", "edge"], "willing").q).toBeGreaterThanOrEqual(0);
    const all = every((acts) => forge(acts, "willing").q ?? -1);
    expect(Math.max(...all)).toBeLessThan(3);
  });

  it("den øvede kan lave mesterværker, og intet forløb er bedst til alle emner", () => {
    const best = (Object.keys(SMITH_MOODS) as SmithMood[]).map((mood) => {
      let top = { score: -1, acts: "" };
      every((acts) => {
        const { w, q } = forge(acts, mood, { level: 14, metal: "iron", grip: 70 });
        if (q !== null && w.score > top.score) top = { score: w.score, acts: acts.join(" ") };
        return 0;
      });
      return top;
    });
    for (const b of best) expect(b.score).toBeGreaterThan(86);
    expect(new Set(best.map((b) => b.acts)).size).toBeGreaterThanOrEqual(3);
  });

  it("emnets sind betyder noget: skørt flækker i vand, og uformet er skrot", () => {
    const { w } = forge(["soft", "water"], "brittle");
    expect(w.cracked).toBe(true);
    expect(smithResult(w)).toBeNull();
    expect(smithExecution(w)).toBe(0.5);
    expect(forge(["edge", "edge", "edge", "edge", "edge"], "willing").q).toBeNull();
  });

  it("opskrifterne findes, kan nås, og ingen kan smede guld af det, Brand sælger", () => {
    for (const r of SMITH_RECIPES) {
      const def = ITEMS[r.item];
      expect(def?.crafted, r.id).toBe(true);
      for (const m of METALS) {
        const cost = smithCost(r, m);
        // Metallet er aldrig til salg, så hver ting koster tid i minen.
        expect(MATERIALS[m].price).toBeUndefined();
        expect(cost[m]).toBeGreaterThan(0);
        expect(def!.value).toBeLessThanOrEqual(cost[m]! * 2 + 3);
        expect(METAL[m].heat[0]).toBeLessThan(METAL[m].heat[1]);
      }
    }
  });
});

/** Alle forløb på fem greb. */
function every<T>(fn: (acts: SmithAct[]) => T): T[] {
  let all: SmithAct[][] = [[]];
  for (let i = 0; i < 5; i++) all = all.flatMap((s) => (Object.keys(SMITH_ACTS) as SmithAct[]).map((a) => [...s, a]));
  return all.map(fn);
}

/** Klipperne inden for 500 m af Floddal og et stykke af højlandets fod. */
const TOWN_ROCKS = (() => {
  const scan = (cx: number, cz: number, r: number) => {
    const found = new Map<string, Rock>();
    for (let x = cx - r; x <= cx + r; x += 128) for (let z = cz - r; z <= cz + r; z += 128) for (const k of rocksAround({ x, z })) if (Math.hypot(k.x - cx, k.z - cz) < r) found.set(k.key, k);
    return [...found.values()];
  };
  return { near: scan(FLODDAL.x, FLODDAL.z, 500), far: scan(-1300, 1300, 300) };
})();

describe("minedrift", () => {
  it("der er årer nok ved Floddal, og jern og sølv ligger kun mod nordøst", () => {
    const { near, far } = TOWN_ROCKS;
    const veins = near.filter((r) => r.ore);
    expect(near.length).toBeGreaterThan(60);
    expect(veins.length / near.length).toBeGreaterThan(0.25);
    for (const ore of ["copper", "coal", "bog_iron"]) expect(veins.filter((r) => r.ore === ore).length, ore).toBeGreaterThanOrEqual(3);
    expect(near.some((r) => r.ore === "iron" || r.ore === "silver")).toBe(false);
    for (const ore of ["iron", "silver"]) expect(far.some((r) => r.ore === ore), ore).toBe(true);
    // Alt ved byen kan hugges fra niveau 1.
    for (const r of veins) expect(oreNeeds(r.ore!)).toBe(1);
  });

  it("klippen, man står ved, findes, og klangen peger på den nærmeste åre", () => {
    const rock = TOWN_ROCKS.near.find((r) => r.ore)!;
    expect(rockInReach({ x: rock.x + rock.scale + 1, z: rock.z })?.key).toBe(rock.key);
    expect(rockInReach({ x: 0, z: 0 })?.key).not.toBe(rock.key);
    const heard = nearestVein(rock, () => true)!;
    expect(heard.distance).toBeLessThan(0.01);
    expect(nearestVein(rock, (r) => r.key !== rock.key)?.rock.key).not.toBe(rock.key);
  });

  it("at følge åren blindt ender under loftet, og omhu betaler sig", () => {
    const rng = createRng(7);
    const run = (policy: (w: ReturnType<typeof startMining>) => MineAct) => {
      let [ore, gems, fallen] = [0, 0, 0];
      for (let i = 0; i < 800; i++) {
        const w = startMining({ key: "a", x: 0, y: 0, z: 0, scale: 1, ore: "copper" }, rng);
        while (!mineDone(w)) mineStep(w, policy(w), emptyCraft(), rng);
        ore += (w.haul.copper ?? 0) / 800;
        gems += ((w.haul.quartz ?? 0) + (w.haul.garnet ?? 0)) / 800;
        fallen += w.collapsed ? 1 / 800 : 0;
      }
      return { ore, gems, fallen };
    };
    const blind = run(() => "dig");
    const careful = run((w) => (w.roof < 34 ? "shore" : w.heard ? "dig" : "listen"));
    const splitter = run((w) => (w.roof < 40 ? "shore" : "split"));
    expect(blind.fallen).toBeGreaterThan(0.8);
    expect(careful.ore).toBeGreaterThan(blind.ore * 2);
    expect(careful.fallen).toBeLessThan(0.15);
    expect(splitter.gems).toBeGreaterThan(0.8);
    expect(splitter.ore).toBeLessThan(careful.ore);
  });
});

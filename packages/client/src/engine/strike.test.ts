import { ABILITIES, MONSTERS } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { COMBAT, MADE } from "../human/clips";
import { parseCombatLook } from "../ui/combatSettings";
import { BodyRock } from "./bodyRock";
import { orcClips } from "./orcRig";
import { MAX_CONTACT, dazeTime, ownClip, strikeTiming, weightOf, windupTime } from "./strike";

describe("hvornår slaget falder", () => {
  it("lette slag falder hurtigt, og intet slag er mere end 0,4 s om det", () => {
    expect(strikeTiming("Sword_Regular_A", 0.43).contact).toBeCloseTo(0.24);
    // Hvirvelhuggets og springets klip sættes op i fart.
    expect(strikeTiming("Human_Leap", 1.05)).toMatchObject({ contact: MAX_CONTACT, rate: 1.2 });
    for (const def of COMBAT) expect(strikeTiming(def.name, def.keys.at(-1)!.t).contact, def.name).toBeLessThanOrEqual(MAX_CONTACT + 1e-9);
    // Dyrene har egne klip uden målte tider.
    expect(strikeTiming("Attack", 1).contact).toBe(0.25);
  });

  it("et varslet angreb løfter, holder og falder netop, når varslet er slut", () => {
    const strike = strikeTiming("OrcWarrior_Cleave", 1.15);
    const at = (t: number) => windupTime(strike, 1.6, t);
    expect(at(0)).toBeCloseTo(0);
    expect(at(0.45)).toBeCloseTo(0.165, 2);
    expect(at(1.3)).toBeLessThan(0.2);
    expect(at(1.6)).toBeCloseTo(0.33);
    expect(at(1.9)).toBeCloseTo(0.63);
  });

  it("alle Grashks angreb har et klip, der er målt", () => {
    for (const a of MONSTERS.orc_warlord!.traits!.heavy!) {
      const clip = orcClips("orc_warrior").action(a.animation, 1);
      expect(clip).toBe(a.name === "Kløver" ? "OrcWarrior_Cleave" : "OrcWarrior_Chop");
      expect(strikeTiming(clip, 1.15).contact).toBeCloseTo(0.33);
    }
  });
});

describe("figuren vakler", () => {
  it("strækker rykket ud over hele tiden og ender, hvor klippet slutter", () => {
    expect(dazeTime(0.5, 1, 0)).toBe(0);
    for (const t of [0.12, 0.3, 0.6]) expect(dazeTime(0.5, 1, t)).toBeCloseTo(0.2, 1);
    expect(dazeTime(0.5, 1, 1)).toBeCloseTo(0.5);
  });

  it("svajer en tid og kommer på ret køl igen", () => {
    const rock = new BodyRock();
    rock.daze(0, -1, 0, 0.9, true);
    for (let i = 0; i < 30; i++) rock.update(1 / 60);
    expect(rock.group.rotation.x).toBeGreaterThan(0.08);
    for (let i = 0; i < 90; i++) rock.update(1 / 60);
    expect(Math.abs(rock.group.rotation.x)).toBeLessThan(0.005);
  });

  it("mennesker og orker har deres eget klip", () => {
    expect(COMBAT.some((d) => d.name === "Human_Stagger")).toBe(true);
    expect(orcClips("orc_shaman").stagger).toBe("OrcShaman_Stagger");
  });
});

describe("egne bevægelser", () => {
  const names = new Set([...COMBAT, ...MADE].map((d) => d.name));
  const held = { mainHand: "2h_bow", offHand: "" };

  it("hver evne får et klip, der findes", () => {
    for (const a of Object.values(ABILITIES)) {
      const clip = ownClip(a.animation, held, a);
      if (clip) expect(names.has(clip), `${a.id}: ${clip}`).toBe(true);
    }
  });

  it("vælger efter våben og evne", () => {
    expect(ownClip("1H_Ranged_Shoot", held)).toBe("Human_Bow");
    expect(ownClip("1H_Ranged_Shoot", { ...held, mainHand: "1h_crossbow" })).toBe("Human_Crossbow");
    // Kasteknive følger stadig kastet fra biblioteket.
    expect(ownClip("1H_Ranged_Shoot", { ...held, mainHand: "knife" })).toBeNull();
    const bash = ABILITIES.shield_bash;
    expect(ownClip(bash.animation, { mainHand: "1h_sword", offHand: "round_shield" }, bash)).toBe("Human_ShieldBash");
    expect(ownClip(bash.animation, { mainHand: "1h_sword", offHand: "" }, bash)).toBeNull();
    expect(ownClip(ABILITIES.firebolt.animation, held, ABILITIES.firebolt)).toBe("Human_CastAttack");
    expect(ownClip(ABILITIES.hypnosis.animation, held, ABILITIES.hypnosis)).toBe("Human_CastControl");
    expect(ownClip(ABILITIES.holy_light.animation, held, ABILITIES.holy_light)).toBe("Human_CastWard");
  });
});

describe("slagets vægt", () => {
  it("tungt fra 12 % af livet", () => {
    expect(weightOf({ amount: 11, maxHp: 100 })).toBe("light");
    expect(weightOf({ amount: 12, maxHp: 100 })).toBe("heavy");
    expect(weightOf({ amount: 1, maxHp: 100, heavy: true })).toBe("heavy");
    expect(weightOf({ amount: 1, maxHp: 100, kill: true })).toBe("kill");
  });

  it("kroppen skubbes væk fra slaget, uanset hvordan figuren vender, og falder til ro", () => {
    for (const turn of [0, 1, Math.PI]) {
      const rock = new BodyRock();
      rock.group.rotation.y = 0;
      rock.jolt(1, 0, turn, 1);
      for (let i = 0; i < 4; i++) rock.update(1 / 60);
      const p = rock.group.position;
      // Tilbage til verdens akser: mod +X.
      expect(p.x * Math.cos(turn) + p.z * Math.sin(turn)).toBeGreaterThan(0.01);
      for (let i = 0; i < 90; i++) rock.update(1 / 60);
      expect(Math.hypot(p.x, p.z)).toBeLessThan(0.005);
    }
  });
});

it("rystelser og blod huskes, og færre bevægelser slår rystelser fra", () => {
  expect(parseCombatLook(null, false)).toEqual({ shake: 50, blood: true });
  expect(parseCombatLook(null, true).shake).toBe(0);
  expect(parseCombatLook('{"shake":250,"blood":false}', true)).toEqual({ shake: 100, blood: false });
  expect(parseCombatLook("{", false)).toEqual({ shake: 50, blood: true });
});

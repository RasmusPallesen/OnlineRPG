import { existsSync } from "node:fs";
import { ABILITIES, MONSTERS, type AbilityId, type CombatEvent, type SpellEvent } from "@onlinerpg/shared";
import { describe, expect, it, vi } from "vitest";
import { abilitySound, abilityStrike, falloff, strikeOf, swingOf, type CombatAudio } from "./combatAudio";
import { COMBAT_CUTS } from "./combatFiles";
import { CombatSounds, type Fighter } from "./combatSounds";
import { monsterVoice, voiceFamily } from "./monsterVoices";

const fighter = (id: string, f: Partial<Fighter> = {}): Fighter => ({ id, type: "player", level: 1, hp: 100, maxHp: 100, dead: false, target: "", view: { root: { position: { x: 0, y: 0, z: 0 } } }, ...f });

function scene(...fighters: Fighter[]) {
  const heard: string[] = [];
  const audio = {
    update: vi.fn(), preload: vi.fn(),
    play: (file: string, group: string) => void heard.push(`${file}.${group}`),
    strike: (kind: string, material: string) => void heard.push(`${kind}+${material}`),
    voice: (family: string, mood: string) => void heard.push(`${family}.${mood}`),
    startCast: (_: string, element: string) => void heard.push(`cast.${element}`),
    stopCast: vi.fn(),
  } as unknown as CombatAudio;
  const sounds = new CombatSounds((id) => fighters.find((f) => f.id === id), () => "me", audio);
  return { sounds, heard };
}
const hit = (ev: Partial<CombatEvent>): CombatEvent => ({ s: "me", t: "mob", a: "auto", v: 5, k: "damage", ...ev });

describe("monstrenes stemmer", () => {
  it("alle monstre i startdataene har deres egen slags stemme", () => {
    // Fejler den for et nyt monster, så føj et ord til PATTERNS i monsterVoices.ts.
    expect(Object.values(MONSTERS).filter((m) => !voiceFamily(m)).map((m) => m.kind)).toEqual([]);
  });

  it("Floddals monstre lyder som det, de er", () => {
    const family = (kind: string, model: string) => voiceFamily({ kind, model });
    expect(family("crow_archer", "human_male")).toBe("human");
    expect(family("restless_dead", "zombie")).toBe("zombie");
    expect(family("barn_bat", "bat")).toBe("bat");
    expect(family("noekken", "frost_spirit")).toBe("ghost");
    expect(family("cloister_monk", "skeleton_mage")).toBe("skeleton");
    expect(family("black_abbot", "giant_wraith")).toBe("ghost");
  });

  it("Ravneskovens beboere har deres egne stemmer", () => {
    const family = (kind: string) => voiceFamily(MONSTERS[kind]!);
    expect(["shore_crab", "stone_crab"].map(family)).toEqual(["crab", "crab"]);
    expect(["forest_demon", "old_forest_demon"].map(family)).toEqual(["demon", "demon"]);
    expect(["mad_wanderer", "mad_howler", "moonsick", "nearly_turned"].map(family)).toEqual(["mad", "mad", "mad", "mad"]);
    expect(["wild_werewolf", "shore_spider"].map((kind) => voiceFamily({ kind, model: "" }))).toEqual(["wolf", "spider"]);
  });

  it("id'et vælger familien, store er dybere, og kvinder er lysere", () => {
    const def = (kind: string, more = {}) => ({ kind, attackAnimation: "1H_Melee_Attack_Chop", ...more });
    expect(monsterVoice(def("blood_bat")).family).toBe("bat");
    expect(monsterVoice(def("stitched_horror", { model: "zombie" })).family).toBe("zombie");
    expect(monsterVoice(def("frost_bear", { scale: 2 })).rate).toBeLessThan(1);
    expect(monsterVoice(def("frostalf_mage"), "frostalf_mage_female").rate).toBeGreaterThan(1);
    expect(monsterVoice(def("skeleton_king")).material).toBe("bone");
  });
});

describe("lydfilerne", () => {
  it("findes alle og har de grupper, spillet spørger efter", () => {
    for (const [file, groups] of Object.entries(COMBAT_CUTS)) {
      expect(existsSync(new URL(`../../public/sounds/kamp/${file}.mp3`, import.meta.url)), file).toBe(true);
      if (file.startsWith("mob_")) expect(Object.keys(groups)).toEqual(["alert", "attack", "hurt", "death"]);
      if (file.startsWith("magic_")) expect(Object.keys(groups)).toEqual(["cast", "shot", "hit"]);
    }
  });
});

describe("våben og evner", () => {
  it("lyder efter det, man har i hånden", () => {
    expect([undefined, "worn_sword", "greatsword", "hunting_bow", "rusty_crossbow"].map(swingOf)).toEqual(["fist", "swing", "heavy", "bow", "crossbow"]);
    expect([strikeOf("worn_sword"), strikeOf(undefined), strikeOf(undefined, true)]).toEqual(["blade", "blunt", "claw"]);
  });

  it("hver evne har en lyd, og magi lyder efter sin art", () => {
    for (const id of Object.keys(ABILITIES) as AbilityId[]) expect(abilitySound(id), id).toBeTruthy();
    expect(abilitySound("firebolt")).toEqual({ kind: "shot", element: "fire" });
    expect(abilitySound("frost_nova")).toEqual({ kind: "nova", element: "frost" });
    expect(abilitySound("holy_light")).toEqual({ kind: "support", group: "heal" });
    expect(abilitySound("hex")).toEqual({ kind: "support", group: "curse" });
    expect(abilitySound("war_cry")).toEqual({ kind: "support", group: "shout" });
    expect(abilitySound("slash")).toEqual({ kind: "swing" });
    expect(abilityStrike("shield_bash", "worn_sword")).toBe("block");
  });

  it("bliver svagere med afstanden", () => {
    expect(falloff(2)).toBe(1);
    expect(falloff(20)).toBeLessThan(0.5);
    expect(falloff(60)).toBe(0);
  });
});

describe("kampens gang", () => {
  const me = fighter("me", { equipment: { mainHand: "worn_sword" } });
  const mob = fighter("mob", { type: "monster", monsterKind: "skeleton_warrior" });

  it("forvandlingen til varulv høres", () => {
    const { sounds, heard } = scene(me, mob);
    sounds.turned(mob);
    expect(heard).toEqual(["turn.wolf"]);
  });

  it("et sværdslag på et skelet suser og klinger af knogle; en parering giver metal", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { sounds, heard } = scene(me, mob);
    sounds.attack(hit({}), undefined);
    sounds.landed(hit({}), undefined);
    sounds.landed(hit({ k: "parry", v: 0 }), undefined);
    vi.restoreAllMocks();
    expect(heard).toEqual(["weapons.swing", "blade+bone", "impacts.parry"]);
  });

  it("en formular samles, slippes og rammer én gang, og gift tikker uden lyd", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const { sounds, heard } = scene(me, mob);
    const spell = (p: SpellEvent["p"]) => sounds.spell({ s: "me", a: "firebolt", p, d: 1.5, t: ["mob"] });
    spell("cast");
    spell("fire");
    sounds.landed(hit({ a: "firebolt" }), "fire");
    sounds.landed(hit({ a: "poisoned" as CombatEvent["a"] }), undefined);
    vi.restoreAllMocks();
    expect(heard).toEqual(["cast.fire", "magic_fire.shot", "magic_fire.hit"]);
  });

  it("monstret kalder, når det får øje på en, og dør én gang", () => {
    const { sounds, heard } = scene(me, mob);
    sounds.changed(mob, { dead: false, level: 1, target: "me" });
    sounds.changed({ ...mob, target: "me" }, { dead: true, level: 1, target: "" });
    sounds.changed({ ...mob, dead: true }, { dead: true, level: 1, target: "" });
    expect(heard).toEqual(["skeleton.alert", "support.danger", "skeleton.death", "impacts.fall"]);
  });
});

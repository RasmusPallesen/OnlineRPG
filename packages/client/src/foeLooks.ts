import { foeAppearance, foeSeed, isCursed, isMad, random, type Appearance, type CharacterModel, type MonsterDef } from "@onlinerpg/shared";
import type { Recipe, Worn } from "./human/recipe";

/**
 * Menneskelige fjenders hverdagstøj (6.162). Personen selv (krop, ansigt, køn) regnes ud i shared/combat/foePeople.ts.
 * Tøjet er kun stof og læder: rustninger og hjelme ses kun på den, der bærer dem på serveren, for det er dem, der kan falde.
 */
type Gear = Recipe["gear"];
type Pick = <T>(list: readonly T[]) => T;

/** Farverne, en bande klæder sig i. */
interface Palette {
  cloth: readonly string[];
  leather: readonly string[];
  trousers: readonly string[];
  accent: readonly string[];
}
const DRIFTERS: Palette = {
  cloth: ["#8a7b5c", "#6f7a5a", "#7d5f48", "#5f6b74", "#94805e", "#6d4d4a"],
  leather: ["#6b4529", "#5a3d27", "#77502f", "#4b3a2c"],
  trousers: ["#5b5140", "#4d4a45", "#6b5a43", "#3f4a4e"],
  accent: ["#7d2f2a", "#4d5540", "#8a6a2f", "#46505a"],
};
const PALETTES: Readonly<Record<string, Palette>> = {
  // Kragerne: sort, grå og mørkebrunt med en rød eller grå klud.
  kragebanden: {
    cloth: ["#3a3a3f", "#4a4642", "#57504a", "#33383f", "#5c4a42"],
    leather: ["#2b2522", "#3a2c22", "#33302e", "#45342a"],
    trousers: ["#2f2d2b", "#3b3630", "#34393d", "#463b30"],
    accent: ["#6e2823", "#1f2024", "#55585e", "#5a3a26"],
  },
};

const wear = (style: string, color?: string, trim?: string): Worn => ({ style, ...(color && { color }), ...(trim && { trim }) });

function clothes(def: MonsterDef, pick: Pick, chance: (p: number) => boolean, cls?: CharacterModel): Gear {
  // Fangerne har kun laser: en snavset skjorte eller et stofbind om armene, og bare fødder.
  if (def.faction === "de_glemte") return { ...(chance(0.45) && { chest: wear("skjorte", pick(["#6f6856", "#5d5a50", "#7a7362"])) }), ...(chance(0.4) && { arms: wear("stofbind") }) };
  // De bidte (6.203): det, der er tilbage af tøjet. Jo længere de er henne, des mere pels og des mindre stof.
  if (isCursed(def)) {
    const rags = pick(["#5d5448", "#4b4f49", "#6a5a4a", "#54463c"]);
    const fur = { shoulders: wear("pelskrave", pick(["#3a2d22", "#4a4038", "#2b2420"])), feet: wear("pelsstoevler", "#33291f") };
    return {
      legs: wear("stofbukser", rags),
      ...(def.level < 18 && chance(0.6) && { chest: wear("skjorte", rags) }),
      ...(def.level < 15 ? chance(0.5) && { feet: wear("laederstoevler") } : fur),
      ...(chance(0.6) && { arms: wear("stofbind") }),
    };
  }
  // De gale (6.201): almindeligt tøj, der har set for mange nætter, og altid en forbinding om biddet.
  if (isMad(def)) {
    const rags = pick(["#6b6152", "#57594f", "#73604c", "#5b4a3e"]);
    return { legs: wear("stofbukser", pick(["#4a4238", "#3f4038"])), arms: wear("stofbind"), ...(chance(0.75) && { chest: wear("skjorte", rags) }), ...(chance(0.45) && { feet: wear("laederstoevler") }) };
  }
  const p = PALETTES[def.faction] ?? DRIFTERS;
  const shirt = wear("skjorte", pick(p.cloth)), vest = wear("laedervest", pick(p.leather)), robe = wear("kaabe", pick(p.cloth), pick(p.accent));
  const gear: Gear = { legs: wear("stofbukser", pick(p.trousers)), feet: wear("laederstoevler", pick(p.leather)), waist: wear(pick(["laederbaelte", "taskebaelte"])) };
  const hood = wear("haette", pick(p.accent)), cape = wear("kappe", pick(p.accent));
  switch (cls) {
    case "barbarian":
      // Store og letklædte: bare arme, pels og brede bælter.
      if (chance(0.7)) gear.chest = vest;
      if (!gear.chest || chance(0.5)) gear.shoulders = wear("pelskrave", pick(["#7a6249", "#4a4038", "#8d7a5f"]));
      gear.arms = wear(pick(["laederbracers", "stofbind"]));
      gear.waist = wear("kampbaelte");
      gear.feet = wear("pelsstoevler", pick(p.leather));
      break;
    case "rogue":
      gear.chest = chance(0.5) ? vest : shirt;
      gear.hands = wear("fingerloese", pick(p.leather));
      gear.legs = wear("laederbukser", pick(p.leather));
      if (chance(0.55)) gear.head = hood;
      if (chance(0.35)) gear.back = cape;
      break;
    case "mage":
    case "priest":
      gear.chest = robe;
      gear.waist = wear("skaerf", pick(p.accent));
      gear.feet = wear(pick(["sko", "stofsko"]));
      if (chance(0.4)) gear.shoulders = wear("skulderslag", pick(p.accent));
      if (chance(cls === "mage" ? 0.4 : 0.2)) gear.head = hood;
      break;
    default:
      gear.chest = chance(0.75) ? vest : shirt;
      gear.hands = wear("laederhandsker", pick(p.leather));
      gear.arms = wear("laederbracers", pick(p.leather));
      if (chance(0.5)) gear.shoulders = wear("laederskuldre", pick(p.leather));
      if (chance(0.35)) gear.back = cape;
  }
  return gear;
}

/** Personen bag et menneskemonster: samme id giver samme person hos alle spillere. */
export function foePerson(def: MonsterDef, id: string, cls?: CharacterModel): { appearance: Appearance; clothes: Gear } {
  const r = random(foeSeed(def, id) ^ 0x2c1b3c6d);
  return { appearance: foeAppearance(def, id, cls), clothes: clothes(def, (list) => list[Math.floor(r() * list.length)]!, (p) => r() < p, cls) };
}

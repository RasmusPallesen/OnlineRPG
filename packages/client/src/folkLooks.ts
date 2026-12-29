import { HAIR_COLORS, TOWNSFOLK, randomAppearance, type Appearance, type Beard, type Hair, type Season, type Sex, type Townsman } from "@onlinerpg/shared";
import type { Recipe } from "./human/recipe";

/** Udseende og tøj til byens folk (6.140). Kun til at se på, så det bor på klienten. */
type Gear = Recipe["gear"];
interface Look {
  sex: Sex;
  hair?: Hair;
  beard?: Beard;
  color?: (typeof HAIR_COLORS)[number];
  age?: number;
  gear?: Gear;
}
const [SOOT, BROWN, OAK, SAND, GOLD, FLAX, RED, GREY, WHITE] = HAIR_COLORS;

const LOOKS: Readonly<Record<string, Look>> = {
  gerda: { sex: "female", hair: "knolde", color: BROWN, age: 0.4, gear: { chest: { style: "laedervest", color: "#4d5f66" }, hands: { style: "fingerloese" } } },
  mogens: { sex: "male", hair: "ingen", beard: "moustache", color: RED, age: 0.4, gear: { waist: { style: "skaerf", color: "#6f8a3c" } } },
  ellen: { sex: "female", hair: "skilning", color: GOLD, gear: { chest: { style: "kaabe", color: "#7d3550", trim: "#c2a25a" }, waist: { style: "skaerf", color: "#3b4a78" } } },
  tyge: { sex: "male", hair: "karse", beard: "fuld", color: SAND, age: 0.5, gear: { chest: { style: "laedervest", color: "#a58438" } } },
  frida: { sex: "female", hair: "hestehale", color: OAK, gear: { chest: { style: "kaabe", color: "#5b7a86", trim: "#d8cdb0" } } },
  inger: { sex: "female", hair: "knolde", color: GREY, age: 0.6, gear: { chest: { style: "kaabe", color: "#7a5a3e", trim: "#c9b594" } } },
  dorthea: { sex: "female", hair: "langt", color: WHITE, age: 0.95, gear: { chest: { style: "kaabe", color: "#2f3034", trim: "#6f6a60" }, shoulders: { style: "skulderslag", color: "#26272b" } } },
  mads: { sex: "male", hair: "ingen", beard: "lang", color: WHITE, age: 1, gear: { back: { style: "kappe", color: "#5c5a4a" } } },
  bertha: { sex: "female", hair: "knolde", color: WHITE, age: 1, gear: { chest: { style: "kaabe", color: "#6a4a5c", trim: "#b9a985" }, shoulders: { style: "skulderslag", color: "#8a7b60" } } },
  rolf: { sex: "male", hair: "karse", beard: "stubbe", color: SOOT, gear: { chest: { style: "laedervest", color: "#4a3222" }, arms: { style: "laederbracers" }, hands: { style: "laederhandsker" } } },
  jens: { sex: "male", hair: "skilning", beard: "fuld", color: OAK, age: 0.3, gear: { waist: { style: "taskebaelte" } } },
  karl: { sex: "male", hair: "hestehale", beard: "gedeskaeg", color: SAND, gear: { chest: { style: "skjorte", color: "#a7a294" }, head: { style: "laederhue" } } },
  anders: { sex: "male", hair: "karse", color: FLAX, gear: { chest: { style: "skjorte", color: "#d8d0bc" }, legs: { style: "stofbukser", color: "#8a7f68" } } },
  bolette: { sex: "female", hair: "hestehale", color: RED, gear: { chest: { style: "kaabe", color: "#c2ab86", trim: "#8f5a3c" } } },
  folke: { sex: "male", hair: "langt", color: SOOT, gear: { chest: { style: "kaabe", color: "#3d4a3a", trim: "#8f8452" } } },
  troels: { sex: "male", hair: "karse", beard: "lang", color: GREY, age: 0.7, gear: { head: { style: "laederhue", color: "#3f4a4e" }, chest: { style: "laedervest", color: "#4b5558" } } },
  laerke: { sex: "female", hair: "hestehale", color: GOLD, gear: { chest: { style: "skjorte", color: "#a8553f" } } },
  emil: { sex: "male", hair: "skilning", beard: "ingen", color: RED, gear: { chest: { style: "skjorte", color: "#5d7a52" } } },
  tove: { sex: "female", hair: "knolde", color: SOOT, gear: { chest: { style: "skjorte", color: "#4f688a" } } },
  ole: { sex: "male", hair: "karse", beard: "moustache", color: GOLD, gear: { chest: { style: "skjorte", color: "#b5a57c" } } },
  sofie: { sex: "female", hair: "hestehale", color: FLAX, gear: { chest: { style: "skjorte", color: "#9a7a62" } } },
  peder: { sex: "male", hair: "langt", beard: "stubbe", color: BROWN, gear: { chest: { style: "skjorte", color: "#7b7a58" }, head: { style: "haette", color: "#6b5a3a" } } },
  mette: { sex: "female", hair: "skilning", color: OAK, gear: { chest: { style: "skjorte", color: "#8a9a6a" } } },
  hans: { sex: "male", hair: "hanekam", beard: "stubbe", color: SAND, gear: { chest: { style: "laedervest", color: "#6d4d30" } } },
  valdemar: { sex: "male", hair: "langt", beard: "gedeskaeg", color: SOOT, gear: { chest: { style: "kaabe", color: "#6b2f45", trim: "#d0a94c" }, back: { style: "kappe", color: "#2f4a3f" }, waist: { style: "skaerf", color: "#c08a2f" } } },
  viggo: { sex: "male", hair: "skilning", beard: "stubbe", color: GREY, age: 0.6, gear: { chest: { style: "skjorte", color: "#8d8265" } } },
  kaj: { sex: "male", hair: "karse", beard: "fuld", color: BROWN, gear: { chest: { style: "laedervest" }, waist: { style: "taskebaelte" }, head: { style: "haette", color: "#7c3f2b" }, feet: { style: "laederstoevler" } } },
  bork: { sex: "male", hair: "hestehale", beard: "lang", color: RED, age: 0.4, gear: { shoulders: { style: "pelskrave" }, chest: { style: "laedervest" }, feet: { style: "pelsstoevler" }, waist: { style: "kampbaelte" } } },
  ulla: { sex: "female", hair: "hestehale", color: SOOT, gear: { back: { style: "kappe", color: "#7a4a2b" }, chest: { style: "laedervest", color: "#77502f" }, feet: { style: "pelsstoevler" }, waist: { style: "taskebaelte" } } },
  agnete: { sex: "female", hair: "langt", color: FLAX, gear: { chest: { style: "kaabe", color: "#c9c0a8", trim: "#8d8265" }, head: { style: "haette", color: "#b8ad92" } } },
  birger: { sex: "male", hair: "karse", beard: "moustache", color: GREY, age: 0.6, gear: { back: { style: "kappe", color: "#3a3f4a" }, head: { style: "laederhue" } } },
  runa: { sex: "female", hair: "hestehale", color: FLAX }, asta: { sex: "female", hair: "skilning", color: BROWN }, sigrid: { sex: "female", hair: "hestehale", color: RED }, tyra: { sex: "female", hair: "knolde", color: SOOT },
  spejder: { sex: "male", hair: "karse", beard: "stubbe", color: SOOT, gear: { head: { style: "haette", color: "#1d1e22" }, chest: { style: "laedervest", color: "#24211f" }, back: { style: "heltekappe", color: "#17181c", trim: "#2a2b30" }, legs: { style: "laederbukser", color: "#201c19" }, hands: { style: "fingerloese", color: "#1a1816" } } },
};

const CLOTHES: Gear = { chest: { style: "skjorte" }, legs: { style: "stofbukser" }, feet: { style: "sko" }, waist: { style: "laederbaelte" } };
const GUARD: Gear = {
  head: { style: "nasalhjelm" }, chest: { style: "ringbrynje" }, legs: { style: "laederbukser" }, feet: { style: "laederstoevler" }, hands: { style: "laederhandsker" },
  arms: { style: "laederbracers" }, shoulders: { style: "laederskuldre" }, back: { style: "kappe", color: "#2f4f6b", trim: "#c2a25a" }, waist: { style: "laederbaelte" },
};
const TROUSERS = ["#5b5140", "#4d4a45", "#6b5a43", "#3f4a4e"];

export function folkLook(f: Townsman, season: Season): { appearance: Appearance; gear: Gear } {
  const look: Look = LOOKS[f.id] ?? { sex: "male" };
  const n = TOWNSFOLK.indexOf(f);
  const { sex } = look;
  const base = randomAppearance(sex, 400 + n * 7);
  const appearance: Appearance = {
    ...base,
    ...(look.hair && { hair: look.hair }), ...(look.beard && { beard: look.beard }), ...(look.color && { hairColor: look.color }), age: look.age ?? Math.min(base.age, 0.35),
    // Børn: større hoved og tynde lemmer; højden skaleres for sig.
    ...(f.child && { beard: "ingen" as const, age: 0, shape: { ...base.shape, height: 1.5, headSize: 1, muscle: 0.1, bust: -1, shoulders: -0.6, hips: -0.4, eyeSize: 0.6, jaw: -0.4 } }),
  };
  const gear: Gear = f.guard ? { ...GUARD } : { ...CLOTHES, legs: { style: "stofbukser", color: TROUSERS[n % TROUSERS.length]! }, ...look.gear };
  if (season === "vinter") {
    // Kulden: kappe eller skulderslag, handsker og varme støvler oven i det, man har.
    gear.hands ??= { style: "stofhandsker" };
    if (!f.child && !f.guard) gear.back ??= { style: "kappe", color: ["#5a4a38", "#46505a", "#5d3f3a"][n % 3]! };
    gear.shoulders ??= f.guard ? { style: "pelskrave" } : { style: "skulderslag", color: ["#6d5a43", "#4d5540", "#5a4552"][n % 3]! };
    if (!f.guard && gear.feet?.style === "sko") gear.feet = { style: "pelsstoevler" };
  }
  if (season === "sommer" && !f.guard && f.id !== "spejder") delete gear.hands;
  return { appearance, gear };
}

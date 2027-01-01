import { daylight, sunElevation, type WeatherLook, type ZoneDef } from "@onlinerpg/shared";
import type { LOOPS } from "./soundFiles";
import { smooth } from "./landCover";
import { curveAt } from "./season";

/**
 * Hvilke dyr man hører hvor og hvornår. Ren matematik: stedet, datoen, solens fase og vejret giver styrken af hver
 * løkke (kor af fugle, frøer og insekter) og hvor tit de enkelte kald kommer. Lyden selv laves i soundscape.ts.
 */

/** Stedet, hvor man står (hver 0-1). */
export interface Habitat {
  look: ZoneDef["look"];
  forest: number;
  meadow: number;
  /** Vand af enhver slags lige ved siden af. */
  water: number;
  /** Stille vand med siv: søen og bredden omkring den. */
  lake: number;
  /** Byens nærhed: her er der haner, men få vilde dyr. */
  town: number;
  /** Klosterruinen: krager og ugler holder til i murene. */
  ruin: number;
  highland: number;
  /** Hvor meget fugle og insekter høres (Ravneskoven); udeladt: som normalt. */
  life?: number;
}

/** Tiden og vejret. */
export interface NatureTime {
  /** Dagen i året (0-360) og solens fase (0,25 = solopgang, 0,75 = solnedgang). */
  year: number;
  phase: number;
  /** Grader. */
  warmth: number;
  weather: Pick<WeatherLook, "rain" | "wind">;
  blizzard: number;
}

export type LoopName = keyof typeof LOOPS;
export type CallName = "songbird" | "owl" | "wolf" | "rooster" | "crow" | "duck" | "frog" | "bee" | "rustle" | "plop" | "cuckoo" | "woodpecker" | "lark" | "stag" | "ice";

export interface NatureMix {
  loops: Record<LoopName, number>;
  /** Kald i minuttet i gennemsnit. */
  calls: Record<CallName, number>;
}

const on = (day: number, month: number) => (month - 1) * 30 + day - 1;

/** Dyrenes år (0-1). Punkterne skal stå i rækkefølge efter dagen. */
export function animalYear(day: number) {
  return {
    birds: curveAt([[on(1, 2), 0.12], [on(5, 4), 0.8], [on(10, 5), 1], [on(20, 6), 0.9], [on(10, 8), 0.4], [on(15, 10), 0.22], [on(5, 12), 0.1]], day),
    owls: curveAt([[on(20, 2), 1], [on(1, 5), 0.25], [on(1, 8), 0.2], [on(10, 10), 0.8]], day),
    // Cikaderne hører sensommeren til.
    cicadas: curveAt([[on(10, 7), 0], [on(5, 8), 1], [on(5, 9), 1], [on(28, 9), 0]], day),
    crickets: curveAt([[on(1, 6), 0], [on(20, 7), 0.8], [on(20, 8), 1], [on(10, 9), 0.9], [on(12, 10), 0]], day),
    grasshoppers: curveAt([[on(10, 6), 0], [on(15, 7), 0.8], [on(25, 8), 1], [on(5, 10), 0]], day),
    bees: curveAt([[on(1, 4), 0], [on(15, 5), 0.9], [on(20, 6), 1], [on(10, 8), 0.8], [on(1, 10), 0]], day),
    frogs: curveAt([[on(25, 3), 0], [on(25, 4), 0.8], [on(20, 5), 1], [on(20, 6), 0.9], [on(20, 8), 0.35], [on(25, 9), 0]], day),
    cuckoo: curveAt([[on(25, 4), 0], [on(8, 5), 1], [on(5, 6), 0.9], [on(28, 6), 0]], day),
    woodpecker: curveAt([[on(15, 1), 0.1], [on(10, 3), 1], [on(20, 4), 0.8], [on(10, 6), 0.1]], day),
    lark: curveAt([[on(20, 2), 0], [on(1, 4), 1], [on(20, 6), 0.9], [on(25, 7), 0]], day),
    // Brunsten: kronhjortene brøler i september og begyndelsen af oktober.
    stag: curveAt([[on(28, 8), 0], [on(15, 9), 1], [on(5, 10), 1], [on(25, 10), 0]], day),
    crows: curveAt([[on(1, 1), 1], [on(1, 5), 0.4], [on(1, 8), 0.4], [on(20, 10), 1]], day),
  };
}

/** En klokkeform (0-1) om en tid på dagen; `width` i døgn. */
const around = (phase: number, at: number, width: number) => Math.exp(-(((phase - at) / width) ** 2));

export function natureMix(h: Habitat, t: NatureTime): NatureMix {
  const { phase, warmth: warm, weather: w } = t;
  const year = animalYear(t.year);
  const day = daylight(phase);
  const night = 1 - day;
  // Morgenkoret topper lige efter solopgang; om aftenen synger fuglene en sidste gang.
  const dawn = around(phase, 0.27, 0.045);
  const dusk = around(phase, 0.735, 0.04);
  const sun = smooth(0.15, 0.6, sunElevation(phase));
  // Dyrene tier i regn og storm; frøerne holder af regn.
  const dry = 1 - smooth(0.04, 0.35, w.rain);
  const calm = 1 - 0.85 * smooth(0.45, 0.95, w.wind);
  const quiet = dry * calm;
  const alive = 1 - t.blizzard;
  // I Ravneskoven tier fugle og insekter, jo længere man kommer ind; tilbage er ravnene, uglen og ulven.
  const raven = h.look === "raven" ? 1 : 0;
  const green = h.look === "valley" || h.look === "outdoor" || raven ? (h.life ?? 1) : 0;
  const frost = h.look === "frost" ? 1 : 0;
  const ash = h.look === "ash" ? 1 : 0;
  const wild = 1 - 0.85 * h.town;
  const song = green * year.birds * (0.25 + 0.75 * dry) * calm * Math.min(1, 0.42 * day * (1 - 0.4 * sun) + 0.75 * dawn + 0.3 * dusk);
  const trees = 0.25 + 0.75 * h.forest;

  return {
    loops: {
      birds: song * trees * (1 - 0.6 * h.highland),
      crickets: green * year.crickets * smooth(0.45, 0.95, night) * smooth(7, 14, warm) * quiet * (0.35 + 0.65 * h.meadow) * (1 - 0.5 * h.highland),
      // Cikaderne sidder i træerne og synger i varmen fra formiddag til skumring.
      cicadas: green * year.cicadas * smooth(0.4, 0.9, day) * smooth(13, 20, warm) * quiet * (0.3 + 0.7 * h.forest) * (1 - 0.7 * h.highland),
      grasshoppers: green * year.grasshoppers * sun * smooth(11, 18, warm) * quiet * h.meadow * (1 - 0.4 * h.highland),
      frogs: green * year.frogs * smooth(5, 11, warm) * calm * h.lake * (0.12 + 0.88 * Math.max(night, dusk)) * (1 + 0.3 * smooth(0.02, 0.2, w.rain)),
      bees: green * year.bees * sun * smooth(9, 16, warm) * quiet * (0.15 + 0.85 * h.meadow) * (1 - 0.6 * h.forest),
    },
    calls: {
      songbird: song * 11 * trees,
      cuckoo: green * year.cuckoo * quiet * wild * Math.max(0.35 * day, dawn, 0.6 * dusk) * (0.3 + 0.7 * h.forest) * 1.1,
      woodpecker: green * year.woodpecker * quiet * wild * day * h.forest * 1.5,
      lark: green * year.lark * quiet * day * h.meadow * (1 - h.forest) * 1.8,
      crow: (green * year.crows * (0.45 + 0.8 * h.ruin + 0.4 * h.highland) * (0.4 + 0.6 * dry) + frost * 0.5 + ash * 1.1 + raven * (0.22 + 1.3 * h.ruin)) * Math.max(0.6 * day, dusk) * alive,
      rooster: green * h.town * dry * (4 * around(phase, 0.24, 0.035) + 0.25 * day),
      bee: green * year.bees * sun * smooth(9, 16, warm) * quiet * (0.3 + 0.7 * h.meadow) * 2.2,
      duck: green * h.water * (0.35 + 0.65 * h.lake) * (1 - 0.6 * smooth(0, 1, t.blizzard)) * smooth(-4, 4, warm) * (0.8 * day + dusk + 0.15) * 1.1,
      frog: green * year.frogs * smooth(5, 11, warm) * Math.max(h.lake, 0.5 * h.water) * (0.4 + 0.6 * Math.max(night, dusk)) * 5,
      plop: green * h.water * smooth(3, 10, warm) * 1.2,
      rustle: green * quiet * wild * (0.15 + 0.85 * h.forest) * (0.5 + 0.5 * night) * 0.9,
      owl: (green * year.owls * (0.3 + 0.7 * Math.max(h.forest, h.ruin)) * 1.6 + frost * 0.7 + raven * (0.5 + 0.6 * h.forest)) * smooth(0.6, 1, night) * quiet * alive,
      // Ulvene høres fra højlandet og over plateauet, altid langt væk.
      wolf: (green * (0.12 + 0.5 * h.highland) * (0.5 + 0.5 * year.owls) * wild + frost * 0.75 + ash * 0.35 + raven * (0.25 + 0.5 * h.highland)) * smooth(0.7, 1, night) * (1 - 0.6 * smooth(0.1, 0.5, w.rain)) * alive,
      stag: (h.look === "valley" ? 1 : 0) * year.stag * wild * (0.4 + 0.6 * h.forest) * Math.max(dawn, dusk, 0.6 * night) * (1 - 0.7 * smooth(0.1, 0.5, w.rain)) * 1.5,
      // Isen synger, når kulden trækker i den: på plateauets søer og på skovsøen om vinteren.
      ice: Math.max(frost * h.lake, green * h.lake * smooth(-1, -5, warm)) * (0.35 + 0.65 * night) * 1.6,
    },
  };
}

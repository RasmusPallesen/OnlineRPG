import type { WorldEvent } from "../events";
import type { MonsterKind } from "../combat/monsters";
import type { SpawnMember } from "./spawns";
import { townPoint } from "./valley";

/** En fast begivenhed i og omkring Floddal: hvem den passer til, og hvornår den kan ske. */
export interface TownEvent {
  /** Niveauerne, den er lavet til (en spiller i Dalen skal ligge i dem). */
  levels: readonly [min: number, max: number];
  /** Kun om natten, kun om dagen, eller når som helst. */
  when: "night" | "day" | "any";
  event: WorldEvent;
}

/** En rutinebegivenhed et sted i Dalen (verdens koordinater). */
export const valleyEvent = (
  id: string, name: string, levels: TownEvent["levels"], when: TownEvent["when"], at: { x: number; z: number }, radius: number,
  members: ReadonlyArray<readonly [MonsterKind, number]>, description: string, startNews: string, endNews: string,
): TownEvent => {
  const [x, z] = [Math.round(at.x), Math.round(at.z)];
  const list: SpawnMember[] = members.map(([kind, count]) => ({ kind, count }));
  return {
    levels, when,
    event: {
      id, name, description, zone: "valley", x, z, minutes: 12, xpBonus: 0.2, goldBonus: 0.2, startNews, endNews, routine: true,
      spawn: { id: `begivenhed_${id}`, zone: "valley", x, z, radius, mode: "fixed", members: list, max: list.reduce((n, m) => n + m.count, 0), respawn: 30, jitter: 0.3, enabled: true },
    },
  };
};

const make = (id: string, name: string, levels: TownEvent["levels"], when: TownEvent["when"], [a, b]: readonly [number, number], radius: number, members: ReadonlyArray<readonly [MonsterKind, number]>, description: string, startNews: string, endNews: string) =>
  valleyEvent(`floddal_${id}`, name, levels, when, townPoint(a, b), radius, members, description, startNews, endNews);

/**
 * Floddals begivenheder (6.139). Serveren (TownEvents) sætter en i gang med jævne mellemrum, når der er spillere i
 * Dalen. De bruger de samme regler som spilmesterens begivenheder, men kræver ingen AI.
 */
export const FLODDAL_EVENTS: readonly TownEvent[] = [
  make("rottesvaerm", "Rottesværmen", [1, 4], "any", [112, 62], 7, [["field_rat", 6]],
    "Markrotterne strømmer ned ad markvejen mod byen.",
    "Der råbes fra markvejen øst for Nørregade: Rotterne er på vej ind mod Floddal!", "Markvejen er stille igen. Rotterne har trukket sig tilbage til kornet."),
  make("flagermus", "Den sorte sky", [2, 5], "night", [-126, 46], 8, [["barn_bat", 6]],
    "En sværm flagermus kredser over vejen til Vestergård.",
    "Månen forsvinder bag vinger: En sværm flagermus kredser over vejen til Vestergård.", "Sværmen over Vestergård er spredt for vinden."),
  make("krageangreb", "Kragerne ved porten", [4, 7], "any", [-124, -4], 7, [["crow_robber", 3], ["crow_archer", 2]],
    "Kragebanden er rykket helt frem til Vesterport og kræver told af alle.",
    "Nattevægteren blæser i hornet! Kragebanden står på vejen lige uden for Vesterport.", "Kragerne er væk fra Vesterport. Palle tæller sine pile og sukker."),
  make("de_doede", "De døde går igen", [5, 8], "night", [0, 106], 8, [["restless_dead", 5]],
    "De døde er kommet over kirkegårdsmuren og samler sig nord for kirken.",
    "Kirkeklokken ringer af sig selv. De døde er kommet over muren og samler sig nord for kirken.", "Klokken tier. Nord for kirken er der kun fodspor tilbage i græsset."),
  make("bjoernen", "Gamle Labbe", [6, 9], "day", [128, -128], 6, [["rare_brown_bear", 1], ["brown_bear", 2]],
    "Den store bjørn, de kalder Gamle Labbe, er set i skovkanten sydøst for broen.",
    "Kvist løber gennem gaderne: Gamle Labbe selv er set i skovkanten sydøst for broen!", "Gamle Labbe er gået tilbage til skoven. Bierne tør summe igen."),
  make("lygtedans", "Lygtemændenes dans", [7, 11], "night", [-120, -112], 9, [["will_o_wisp", 6]],
    "Lygtemændene danser på den sydlige flodbred, tættere på byen end nogensinde.",
    "Der er lys på den anden side af floden, vest for broen. Lygtemændene danser i nat. Hold børnene inde!", "Et efter et går lysene ved floden ud."),
];

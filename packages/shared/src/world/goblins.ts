import type { OrcSite } from "./orcs";
import type { MonsterKind } from "../combat/monsters";
import type { MonsterCamp } from "./spawns";

/**
 * Goblinerne i Dalens nordvestlige hjørne (6.160). Barnas sidder på handelsvejen fra Floddal mod nord, og udbryderne
 * Humbai holder til mod nordøst for dem. Imellem ligger grænselandet, hvor de slås, når de ikke forhandler. Her står
 * pladserne, tingene og lejrene; hvordan de står til hinanden, afgøres af goblinPact.ts.
 */
export const GOBLIN_THINGS = {
  /** Skæv hytte af brædder, skind og andres skilte. */
  goblin_hut: [3, 2.4, 3],
  /** Vejbommen: to stolper med en hævet bom. Man kan gå under den, så den spærrer ikke. */
  toll_gate: [5.6, 0, 0.6],
  /** Barnas: rød klud med en åben hånd, der vil have penge. */
  barnas_banner: [0.3, 3.6, 0.3],
  /** Humbai: blå klud med et lukket øje. */
  humbai_banner: [0.3, 3.6, 0.3],
  /** Bunken med alt det, der ikke var sømmet fast. */
  scrap_heap: [2.6, 1.2, 2.2],
} as const satisfies Record<string, readonly [number, number, number]>;
export type GoblinThingKind = keyof typeof GOBLIN_THINGS;

export interface GoblinSite extends Omit<OrcSite, "things"> {
  things: ReadonlyArray<readonly [GoblinThingKind | OrcSite["things"][number][0], dx: number, dz: number, rotY: number]>;
}

const TAU = Math.PI * 2;
/** Hytter i en ring med døren ind mod midten; `skip` er pladserne, der står tomme. */
const huts = (n: number, r: number, turn: number, skip: readonly number[] = []): GoblinSite["things"] => ring("goblin_hut", n, r, turn, skip);
const ring = (kind: GoblinSite["things"][number][0], n: number, r: number, turn: number, skip: readonly number[] = []): GoblinSite["things"] =>
  Array.from({ length: n }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => {
    const a = turn + (i / n) * TAU;
    return [kind, Math.sin(a) * r, Math.cos(a) * r, a + Math.PI] as const;
  });

/**
 * Handelsvejen: fra enden af markvejen i Floddal op til den nordvestlige ende af Dalen. Lagt hvor terrænet er mindst
 * stejlt. Første punkt sættes på i valley.ts, så vejen hænger sammen med markvejen.
 */
export const TRADE_ROAD: ReadonlyArray<readonly [x: number, z: number]> = [
  [1755, 135], [1735, 265], [1785, 365], [1755, 435], [1755, 505], [1655, 665], [1658, 960], [1665, 1255], [1775, 1415], [1875, 1475], [1895, 1575],
  [1875, 1655], [1925, 1775], [1985, 1795], [2085, 1888],
];

export const GOBLIN_SITES: readonly GoblinSite[] = [
  // --- Barnas ---
  {
    id: "bommen", x: 1635, z: 705, clear: 20,
    things: [["orc_fire", 0, 0, 0], ["scrap_heap", 4.6, 3.6, -2.2], ["goblin_hut", 6.5, -3, -1.2], ["goblin_hut", 5, 9, -2.6], ["barnas_banner", -1.5, 5, 0], ["crates", -1, -6, 0.3], ["spikes", 2, 13.5, 0], ["toll_gate", 14.5, 0, 0]],
  },
  {
    id: "roeverlejren", x: 1450, z: 970, clear: 17,
    things: [["orc_fire", 0, 0, 0], ...huts(6, 9.5, 0.3, [2]), ["barnas_banner", 3.4, 4, 0], ["scrap_heap", -4.4, 3.2, 1], ["cage", 4.2, -4.6, 0.7], ["burnt_wagon", -12.5, -6.5, 0.8]],
  },
  {
    id: "vejposten", x: 1675, z: 1260, clear: 10,
    things: [["orc_fire", 0, 0, 0], ["goblin_hut", 4.6, 2.6, -2], ["barnas_banner", -1.6, 4.2, 0], ["sacks", 2, -4.2, 0]],
  },
  {
    id: "krigslejren", x: 1515, z: 1480, clear: 22,
    things: [
      ["orc_fire", 0, 0, 0], ...huts(7, 10.5, 0.45, [5]), ["barnas_banner", 3.6, 4.6, 0], ["barnas_banner", -14.5, -4, 0], ["war_drum", -4.2, 3, 0.6], ["weapon_rack", 4.8, -4.4, -0.8],
      ...[-1.95, -1.6, -1.25, -0.9].map((a) => ["spikes", Math.sin(a) * 18, Math.cos(a) * 18, a] as const),
    ],
  },
  {
    id: "barnasborg", x: 2110, z: 1915, clear: 34,
    things: [
      ["orc_fire", 0, 0, 0], ...huts(9, 14, 0.2, [6]), ["command_tent", 0, 22.5, Math.PI], ["orc_throne", 0, 7.4, Math.PI], ["spoils", 4.6, 7.2, 2.8], ["scrap_heap", -4.8, 7, 2.6], ["scrap_heap", 7.8, -3.4, -1],
      ["cage", -8, 1.6, 1.4], ["barnas_banner", -2.6, 9.4, Math.PI], ["barnas_banner", 2.6, 9.4, Math.PI], ["watchtower", -20, 12, 0], ["watchtower", 21, 6, 0],
      // Palisaden er åben mod sydøst, hvor vejen kommer op.
      ...ring("palisade", 48, 27, 0, [23, 24, 25, 26, 27, 28, 29, 30, 31, 32]),
    ],
  },
  // --- Humbai ---
  {
    id: "forposten", x: 1110, z: 1670, clear: 15,
    things: [["orc_fire", 0, 0, 0], ["goblin_hut", 6.5, 4, -2.1], ["goblin_hut", -6, 5, 2.2], ["humbai_banner", 2.6, 4.4, 0], ["watchtower", 6.5, -6.5, 0], ["spikes", 13, -1, 1.6]],
  },
  {
    id: "humbailejren", x: 790, z: 1935, clear: 28,
    things: [
      ["campfire", 0, 0, 0], ...huts(9, 13.5, 0.35, [4]), ["tent_round", 0, 21.5, Math.PI], ["humbai_banner", -3.4, 16.6, Math.PI], ["humbai_banner", 3.4, 16.6, Math.PI], ["wares", -5.4, 2.4, 1.6], ["crates", -7.6, 4.2, 1.2],
      ["bench", 3.2, 0, -1.6], ["standing_stone", 5, -6, 0.4], ["humbai_banner", -3, -15.6, 0], ["humbai_banner", 3, -15.6, 0],
    ],
  },
  { id: "udkigsposten", x: 250, z: 1955, clear: 12, things: [["orc_fire", 0, 0, 0], ["goblin_hut", 5, 3, -2.1], ["watchtower", -5.5, 4.5, 0], ["humbai_banner", 1.4, -4.4, 0]] },
  // --- Grænselandet: tingstenen står midt imellem, og ingen ved, hvem der rejste den ---
  { id: "tingstenen", x: 1160, z: 1505, clear: 14, things: [...ring("standing_stone", 7, 6.5, 0.2, [3]), ["dolmen", 0, 0, 0.5], ["cold_fire", 3, -3, 0], ["barnas_banner", 9.5, -1, 0], ["humbai_banner", -9, 3, 0]] },
  // Orkernes udsending venter ved en sten mellem Karavanepladsen og fortroppen.
  { id: "budstenen", x: -290, z: 850, clear: 9, things: [["standing_stone", 0, 0, 0], ["orc_banner", 3.2, 2.4, 0], ["cold_fire", -2.6, -2, 0]] },
];

/** Bålene, der brænder. */
export const GOBLIN_FIRES = GOBLIN_SITES.flatMap((s) => s.things.filter(([k]) => k === "orc_fire" || k === "campfire").map(([, dx, dz]) => ({ x: s.x + dx, z: s.z + dz })));
export const goblinSite = (id: string) => {
  const s = GOBLIN_SITES.find((g) => g.id === id);
  if (!s) throw new Error(`Goblinerne har ingen ${id}`);
  return s;
};
/** Er der ryddet for træer og sten her? */
export const goblinCleared = (x: number, z: number) => GOBLIN_SITES.some((s) => Math.abs(x - s.x) < s.clear && Math.abs(z - s.z) < s.clear && Math.hypot(x - s.x, z - s.z) < s.clear);

const many = (kind: MonsterKind, n: number): MonsterKind[] => Array<MonsterKind>(n).fill(kind);
const at = (id: string, site: string, dx: number, dz: number, radius: number, monsters: MonsterKind[], respawn?: number): MonsterCamp => {
  const s = goblinSite(site);
  return { id: `goblin_${id}`, x: s.x + dx, z: s.z + dz, radius, monsters, ...(respawn && { respawn }) };
};

/** Lejrene, niveau 8-13 for Barnas og 11-13 for Humbai: sværere, jo længere nordpå man kommer. */
export const GOBLIN_CAMPS: readonly MonsterCamp[] = [
  at("bommen", "bommen", 0, 0, 6, many("barnas_tollman", 6)),
  at("skilling", "bommen", 2, 6, 1, ["barnas_tollmaster"]),
  at("roeverlejren", "roeverlejren", 0, 0, 7, [...many("barnas_sneak", 4), ...many("barnas_tollman", 3)]),
  at("vejposten", "vejposten", 0, 0, 6, [...many("goblin_raider", 3), "barnas_sneak"]),
  at("krigslejren", "krigslejren", 0, 0, 8, [...many("goblin_raider", 4), ...many("barnas_warrior", 3), "barnas_hexer"]),
  at("borgens_port", "barnasborg", -8, -19, 5, many("barnas_warrior", 4)),
  at("borgen", "barnasborg", 0, -5, 6, [...many("barnas_warrior", 3), ...many("barnas_hexer", 2)]),
  at("barnas", "barnasborg", 0, 4.6, 0, ["barnas_chief"]),
  // I grænselandet står de så tæt, at de ser hinanden, og kommer hurtigt igen: her slås de altid (6.166).
  at("graensen_barnas", "tingstenen", 10, -3, 3, [...many("goblin_raider", 4), ...many("barnas_warrior", 2)], 30),
  at("graensen_humbai", "tingstenen", -10, 3, 3, [...many("humbai_spear", 4), ...many("humbai_scout", 2)], 30),
  at("forposten", "forposten", 0, -4, 6, [...many("humbai_scout", 3), ...many("humbai_spear", 2)]),
  at("humbailejren", "humbailejren", 0, -4, 9, [...many("humbai_spear", 4), ...many("humbai_seer", 2), "humbai_scout"]),
  at("udkigsposten", "udkigsposten", 0, 0, 5, many("humbai_scout", 4)),
];

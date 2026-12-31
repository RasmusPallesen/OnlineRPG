import type { MonsterKind } from "../combat/monsters";
import { PATROL_ROUTES } from "./goblinPatrolRoutes";
import type { SpawnRow } from "./spawns";

/**
 * Goblinklanernes patruljer (6.165). De går rundt som dyrene i deres revirer (6.156). På de omstridte ruter går en
 * bande fra hver klan den samme tur, så de støder sammen igen og igen, for de går hver sin vej rundt; de andre ruter hører til én klan. Rundturene
 * lægges af server/scripts/goblin-patrols.ts i goblinPatrolRoutes.ts.
 */
type Band = Partial<Record<MonsterKind, number>>;
export interface PatrolPlace {
  id: string;
  x: number;
  z: number;
  radius: number;
  barnas?: Band;
  humbai?: Band;
  /** Så tæt (m) må ruten gå på vejen; ellers 14. */
  road?: number;
}

const RAID: Band = { goblin_raider: 3, barnas_sneak: 1 };
const SCOUTS: Band = { humbai_spear: 2, humbai_scout: 2 };

export const PATROL_PLACES: readonly PatrolPlace[] = [
  // --- Omstridte: begge klaner på samme tur ---
  { id: "vejkanten", x: 1520, z: 1190, radius: 62, barnas: RAID, humbai: SCOUTS },
  { id: "sydskoven", x: 1260, z: 1120, radius: 62, barnas: RAID, humbai: SCOUTS },
  { id: "vestskraenten", x: 1310, z: 1370, radius: 62, barnas: RAID, humbai: SCOUTS },
  { id: "oestskraenten", x: 990, z: 1370, radius: 62, barnas: RAID, humbai: SCOUTS },
  { id: "ingenmandsland", x: 1330, z: 1600, radius: 65, barnas: { goblin_raider: 2, barnas_warrior: 2 }, humbai: { humbai_spear: 3, humbai_scout: 1 } },
  { id: "nordskoven", x: 1400, z: 1820, radius: 65, barnas: { barnas_warrior: 3, barnas_hexer: 1 }, humbai: { humbai_spear: 3, humbai_seer: 1 } },
  { id: "borgens_skygge", x: 1710, z: 1790, radius: 62, barnas: { barnas_warrior: 3, barnas_hexer: 1 }, humbai: { humbai_spear: 3, humbai_seer: 1 } },
  // --- Barnas alene: langs handelsvejen ---
  { id: "vejrov_syd", x: 1580, z: 860, radius: 50, road: 10, barnas: { barnas_tollman: 2, barnas_sneak: 1 } },
  { id: "vejrov_midt", x: 1740, z: 1060, radius: 55, road: 10, barnas: { barnas_tollman: 2, barnas_sneak: 2 } },
  { id: "vejrov_nord", x: 1760, z: 1570, radius: 55, road: 10, barnas: { goblin_raider: 3 } },
  { id: "borgvagten", x: 2070, z: 1740, radius: 55, road: 10, barnas: { barnas_warrior: 2, goblin_raider: 1 } },
  // --- Humbai alene: om deres egne lejre ---
  { id: "humbai_vest", x: 950, z: 1810, radius: 60, humbai: SCOUTS },
  { id: "humbai_syd", x: 760, z: 1700, radius: 60, humbai: { humbai_scout: 3 } },
  { id: "humbai_oest", x: 520, z: 1880, radius: 60, humbai: SCOUTS },
  { id: "humbai_nord", x: 930, z: 2080, radius: 55, humbai: { humbai_spear: 2, humbai_seer: 1 } },
];

const row = (p: PatrolPlace, clan: "barnas" | "humbai"): SpawnRow[] => {
  const route = PATROL_ROUTES[p.id];
  const band = p[clan];
  if (!route || !band) return [];
  const members = (Object.entries(band) as Array<[MonsterKind, number]>).map(([kind, count]) => ({ kind, count }));
  const contested = !!p.barnas && !!p.humbai;
  // Begynder hver sit sted på turen, så de ikke fødes oven i hinanden.
  const start = route[clan === "humbai" ? Math.floor(route.length / 2) : 0]!;
  return [{
    id: `valley_gobpat_${p.id}_${clan}`, zone: "valley", x: start[0], z: start[1], radius: 3, mode: "fixed", members, max: members.reduce((n, m) => n + m.count, 0),
    respawn: contested ? 45 : 80, jitter: 0.3, enabled: true, territory: { route, together: true, ...(contested && { restless: true, way: clan === "barnas" ? 1 : -1 }) },
  }];
};

export const PATROL_SPAWNS: readonly SpawnRow[] = PATROL_PLACES.flatMap((p) => [...row(p, "barnas"), ...row(p, "humbai")]);

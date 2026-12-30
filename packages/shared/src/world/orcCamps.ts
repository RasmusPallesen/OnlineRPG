import type { MonsterKind } from "../combat/monsters";
import type { MonsterCamp } from "./spawns";
import { FORT } from "./fort";
import { orcSite } from "./orcs";

/**
 * Lejrene omkring Karavanepladsen (niveau 10-15, 6.142) og Jernborgen (niveau 16-20, 6.155). Rejsen går fra
 * smuglerne ved vejen over bjørnene og højen til spejderne, krigerne og sejdkredsen, og ender hos fortroppen. Spejderne ved passet holder øje med skredet.
 */
const many = (kind: MonsterKind, n: number): MonsterKind[] => Array<MonsterKind>(n).fill(kind);
const site = (id: string, dx: number, dz: number, radius: number, monsters: MonsterKind[]): MonsterCamp => {
  const s = orcSite(id);
  return { id: `ork_${id}`, x: s.x + dx, z: s.z + dz, radius, monsters };
};

/** Et hold i eller ved Jernborgen. De kommer kun langsomt igen, så man kan nå gennem fortet. */
const post = (id: string, dx: number, dz: number, radius: number, monsters: MonsterKind[]): MonsterCamp => ({
  id: `fort_${id}`, x: FORT.x + dx, z: FORT.z + dz, radius, monsters, respawn: 240,
});
/** En navngiven ork: står alene i sin række og beholder sin egen tid. */
const chief = (id: string, dx: number, dz: number, kind: MonsterKind): MonsterCamp => ({ id, x: FORT.x + dx, z: FORT.z + dz, radius: 0, monsters: [kind] });

export const ORC_CAMPS: readonly MonsterCamp[] = [
  site("smuglerlejren", 1, 2, 10, many("crow_smuggler", 6)),
  { id: "graabjoernene", x: -40, z: 640, radius: 18, monsters: many("grey_bear", 5) },
  { id: "graabjoernene_vest", x: 90, z: 590, radius: 14, monsters: many("grey_bear", 3) },
  site("hoejen", 0, 0, 12, many("barrow_warrior", 7)),
  site("spejderne_vest", 0, 0, 9, many("orc_scout", 4)),
  site("spejderne_oest", 0, 0, 10, many("orc_scout", 5)),
  site("krigerposten", 2, -2, 9, [...many("orc_warrior", 4), "orc_scout"]),
  site("stenbruddet", 0, 0, 8, many("orc_warrior", 4)),
  site("sejdkredsen", 0, 0, 7, [...many("orc_shaman", 4), "orc_warrior"]),
  { ...site("fortroppen", 0, 3, 3, ["orc_lieutenant"]), id: "ork_vorgul" },
  site("fortroppen", -2, -6, 6, [...many("orc_warrior", 3), "orc_shaman"]),
  { ...site("fortroppen", 0, -25, 3, many("orc_scout", 2)), id: "ork_fortroppen_port" },
  // Jernborgen (6.155), i den rækkefølge man møder dem.
  post("vagten", 0, -65, 4, [...many("orc_ironguard", 2), "orc_archer"]),
  post("ydergaarden", 0, -34, 6, [...many("orc_ironguard", 2), ...many("orc_archer", 2), "orc_bloodshaman"]),
  post("smedeporten", 22, -17, 2, many("orc_ironguard", 2)),
  post("barakken", 27, -34, 3, [...many("orc_ironguard", 3), "orc_archer"]),
  chief("fort_drugga", -28, -28, "orc_smith"),
  post("smedjen", -25, -28, 2, many("orc_ironguard", 2)),
  post("mellemgaarden", 24, -1, 3, [...many("orc_archer", 2), ...many("orc_ironguard", 2)]),
  post("slavegaarden", -24, 2, 4, [...many("orc_bloodshaman", 2), ...many("orc_champion", 2)]),
  chief("fort_skygga", -3, 6.5, "orc_matriarch"),
  post("sejdhuset", 3, 3, 2, many("orc_bloodshaman", 2)),
  post("kaebeporten", -20, 24, 2, many("orc_champion", 2)),
  chief("ork_grashk", 6, 38, "orc_warlord"),
  { id: "ork_passet", x: -1700, z: 1740, radius: 10, monsters: many("orc_scout", 3) },
];

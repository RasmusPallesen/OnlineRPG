import type { MonsterKind } from "../combat/monsters";
import type { MonsterCamp } from "./spawns";
import { orcSite } from "./orcs";

/**
 * Lejrene omkring Karavanepladsen (niveau 10-15, 6.142). Rejsen går fra smuglerne ved vejen over bjørnene og højen til
 * spejderne, krigerne og sejdkredsen, og ender hos fortroppen. Spejderne ved passet holder øje med skredet.
 */
const many = (kind: MonsterKind, n: number): MonsterKind[] => Array<MonsterKind>(n).fill(kind);
const site = (id: string, dx: number, dz: number, radius: number, monsters: MonsterKind[]): MonsterCamp => {
  const s = orcSite(id);
  return { id: `ork_${id}`, x: s.x + dx, z: s.z + dz, radius, monsters };
};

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
  { ...site("fortroppen", 0, 3, 3, ["orc_warlord"]), id: "ork_grashk" },
  site("fortroppen", -2, -6, 6, [...many("orc_warrior", 3), "orc_shaman"]),
  { id: "ork_passet", x: -1700, z: 1740, radius: 10, monsters: many("orc_scout", 3) },
];

import type { MonsterKind } from "../combat/monsters";
import { createRng } from "./random";

/** En lejr af monstre. Sværere jo længere væk fra startpladsen. */
export interface MonsterCamp {
  id: string;
  x: number;
  z: number;
  /** Monstrene spredes tilfældigt (men fast) inden for denne radius. */
  radius: number;
  monsters: MonsterKind[];
}

export const MONSTER_CAMPS: readonly MonsterCamp[] = [
  { id: "nord", x: 0, z: 48, radius: 13, monsters: ["skeleton_minion", "skeleton_minion", "skeleton_minion", "skeleton_minion", "skeleton_minion"] },
  { id: "vest", x: -50, z: 32, radius: 9, monsters: ["skeleton_minion", "skeleton_minion", "skeleton_minion", "skeleton_warrior", "skeleton_warrior"] },
  { id: "syd", x: 38, z: -50, radius: 9, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_rogue", "skeleton_rogue"] },
  { id: "øst", x: 60, z: -4, radius: 8, monsters: ["skeleton_warrior", "skeleton_rogue", "skeleton_mage", "skeleton_mage"] },
  // Gravhøjen: kaptajnen, som quest'en "Kaptajnens nøgle" sender spilleren efter.
  { id: "gravhøj", x: -62, z: -12, radius: 5, monsters: ["skeleton_captain", "skeleton_minion", "skeleton_minion"] },
  // Krypten (kun nået gennem porten ved ruinerne) og kongens sal inderst.
  { id: "krypt", x: 56, z: 42, radius: 6, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_rogue", "skeleton_mage", "skeleton_mage"] },
  { id: "kongen", x: 56, z: 63, radius: 0.1, monsters: ["skeleton_king"] },
];

export interface MonsterSpawnPoint {
  kind: MonsterKind;
  x: number;
  z: number;
  rotY: number;
}

/** Faste spawnpunkter for alle monstre (samme hver gang serveren starter). */
export function monsterSpawnPoints(camps: readonly MonsterCamp[] = MONSTER_CAMPS): MonsterSpawnPoint[] {
  const points: MonsterSpawnPoint[] = [];
  for (const camp of camps) {
    const rng = createRng(camp.x * 7919 + camp.z * 104_729);
    for (const kind of camp.monsters) {
      const angle = rng() * Math.PI * 2;
      const r = Math.sqrt(rng()) * camp.radius;
      points.push({ kind, x: camp.x + Math.cos(angle) * r, z: camp.z + Math.sin(angle) * r, rotY: rng() * Math.PI * 2 - Math.PI });
    }
  }
  return points;
}

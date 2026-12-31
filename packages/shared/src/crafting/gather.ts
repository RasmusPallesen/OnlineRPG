import { hash2 } from "../world/random";
import { trunkRadius } from "../world/layout";
import { monasteryDistance } from "../world/monastery";
import { VALLEY_TILE, fieldAt, roadDistance, shoreDistance, valleyForest, valleyHeight, valleyTile } from "../world/valley";
import type { Herb } from "./alchemy";
import type { MaterialId } from "./materials";

/** Det, man sanker ude i Dalen (6.163): grene af træerne og urter i græsset. De står ens for alle og tømmes for hver spiller for sig. */
export interface Plant {
  key: string;
  x: number;
  y: number;
  z: number;
  yields: MaterialId;
  /** Fagniveauet, hvor den er på niveau. */
  level: number;
  /** Så tæt på (m) skal man stå. */
  reach: number;
  /** Kun til træer: et gammelt træ giver mere, og somme tider rav. */
  old?: boolean;
}

export const TREE_REST_MS = 20 * 60_000;
export const HERB_REST_MS = 25 * 60_000;
const TREE_REACH = 1.7;
const HERB_REACH = 2.2;
export const GATHER_SECONDS = 2.4;

const TREE_WOOD: Record<string, [MaterialId, number]> = { oak: ["oak", 8], beech: ["beech", 5], willow: ["willow", 3], spruce: ["pine", 1], pine: ["pine", 1] };
const HERB_LEVEL: Partial<Record<Herb, number>> = { yarrow: 1, nettle: 1, mint: 2, mushroom: 3, moonflower: 6, henbane: 8 };
/** Natlys åbner sig kun om natten. */
export const nightOnly = (id: MaterialId): boolean => id === "moonflower";

/** Pladser på hver led i et felt, og hvor tit der står noget på dem. */
const SPOTS = 4;
const CHANCE = 0.3;

function herbAt(x: number, z: number, pick: number): Herb | null {
  const shore = shoreDistance(x, z, 30);
  if (shore < 0.8) return null;
  if (shore < 7) return pick < 0.75 ? "mint" : "nettle";
  const forest = valleyForest(x, z);
  if (forest > 0.45) return pick < 0.68 ? "mushroom" : pick < 0.86 ? "henbane" : "moonflower";
  if (monasteryDistance(x, z) < 60) return pick < 0.6 ? "henbane" : "moonflower";
  return pick < 0.44 ? "yarrow" : pick < 0.8 ? "nettle" : pick < 0.93 ? "moonflower" : "henbane";
}

const cache = new Map<string, { trees: Plant[]; herbs: Plant[] }>();
function plantsIn(tx: number, tz: number) {
  const id = `${tx},${tz}`;
  let out = cache.get(id);
  if (out) cache.delete(id);
  else {
    const trees = valleyTile(tx, tz).flatMap((p): Plant[] => {
      if (p.kind !== "tree") return [];
      const wood = TREE_WOOD[p.species ?? ""];
      return wood ? [{ key: `t${Math.round(p.x * 10)},${Math.round(p.z * 10)}`, x: p.x, y: p.y, z: p.z, yields: wood[0], level: wood[1], reach: trunkRadius(p) + TREE_REACH, ...(p.old ? { old: true } : {}) }] : [];
    });
    const herbs: Plant[] = [];
    const cell = VALLEY_TILE / SPOTS;
    for (let j = 0; j < SPOTS; j++)
      for (let i = 0; i < SPOTS; i++) {
        const [gx, gz] = [tx * SPOTS + i, tz * SPOTS + j];
        if (hash2(gx, gz, 9201) > CHANCE) continue;
        const [x, z] = [(gx + 0.1 + 0.8 * hash2(gx, gz, 9202)) * cell, (gz + 0.1 + 0.8 * hash2(gx, gz, 9203)) * cell];
        if (Math.max(Math.abs(x), Math.abs(z)) > 2400 || roadDistance(x, z) < 1.2 || fieldAt(x, z)) continue;
        const herb = herbAt(x, z, hash2(gx, gz, 9204));
        if (!herb) continue;
        const y = valleyHeight(x, z);
        if (Math.abs(valleyHeight(x + 1, z) - y) + Math.abs(valleyHeight(x, z + 1) - y) > 1.2 || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.6)) continue;
        herbs.push({ key: `h${gx},${gz}`, x, y, z, yields: herb, level: HERB_LEVEL[herb]!, reach: HERB_REACH });
      }
    out = { trees, herbs };
    if (cache.size > 120) cache.delete(cache.keys().next().value!);
  }
  cache.set(id, out);
  return out;
}

export function plantsAround(p: { x: number; z: number }, kind: "trees" | "herbs", rings = 1): Plant[] {
  const [tx, tz] = [Math.floor(p.x / VALLEY_TILE), Math.floor(p.z / VALLEY_TILE)];
  const out: Plant[] = [];
  for (let i = -rings; i <= rings; i++) for (let j = -rings; j <= rings; j++) out.push(...plantsIn(tx + i, tz + j)[kind]);
  return out;
}

/** Urten eller træet, man står ved. Urten først: den skal man kunne nå, også når den gror op ad en stamme. */
export function plantInReach(p: { x: number; z: number }, night: boolean, slack = 0): Plant | null {
  const nearest = (list: Plant[]): Plant | null => {
    let best: Plant | null = null;
    let least = Infinity;
    for (const q of list) {
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < q.reach + slack && d < least) [best, least] = [q, d];
    }
    return best;
  };
  return nearest(plantsAround(p, "herbs").filter((q) => night || !nightOnly(q.yields))) ?? nearest(plantsAround(p, "trees"));
}
export const plantCraft = (q: Plant): "woodworking" | "alchemy" => (q.key[0] === "t" ? "woodworking" : "alchemy");

import { BUILDINGS, doorX } from "../world/floddal";
import { buildingPlace } from "../world/valley";
import type { BenchCraft } from "./bench";
import type { CraftId } from "./progress";
import { ANVIL, ANVIL_RANGE } from "./smithing";

/** Et sted, hvor man kan øve sit fag: arbejdsbordet står på den anden side af døren end mesteren. */
export interface Workshop {
  craft: Exclude<CraftId, "mining">;
  /** Mesteren (NPC-id), der også sælger fagets materialer. */
  master: string;
  name: string;
  /** "Tryk F for at ..." */
  verb: string;
  x: number;
  z: number;
  rotY: number;
  range: number;
}

function outside(house: string, side: number, out = 1.7) {
  const b = BUILDINGS.find((h) => h.id === house)!;
  const p = buildingPlace(b);
  const [lx, lz] = [doorX(b) + side, b.d / 2 + (b.porch ?? 0) + out];
  const [c, s] = [Math.cos(p.rotY), Math.sin(p.rotY)];
  return { x: p.x + c * lx + s * lz, z: p.z - s * lx + c * lz, rotY: p.rotY };
}
const shop = (craft: BenchCraft, master: string, name: string, verb: string, house: string, side: number): Workshop => ({ craft, master, name, verb, ...outside(house, side), range: 5 });

export const WORKSHOPS: readonly Workshop[] = [
  { craft: "smithing", master: "brand", name: "Brands ambolt", verb: "smede", ...ANVIL, rotY: 0, range: ANVIL_RANGE },
  shop("tailoring", "hedvig", "Hedvigs klippebord", "sy", "skraedderen", -2.2),
  shop("woodworking", "halla", "Hallas høvlebænk", "arbejde i træ", "toemreren", -2.4),
  shop("jewelcrafting", "sunniva", "Sunnivas slibebord", "arbejde med sten og guld", "murermesteren", -2.4),
  shop("alchemy", "maren", "Marens kedel", "brygge", "urtekonen", 2.2),
  shop("cooking", "kirstine", "Kroens ildsted", "lave mad", "kroen", -2.6),
  shop("runecraft", "eskil", "Eskils skrivepult", "skrive", "skriveren", -2.2),
];
export const workshopOf = (craft: CraftId): Workshop | undefined => WORKSHOPS.find((w) => w.craft === craft);

/** Værkstedet, man står ved: det nærmeste inden for dets rækkevidde. */
export function workshopAt(p: { x: number; z: number }, slack = 0): { shop: Workshop; distance: number } | null {
  let best: { shop: Workshop; distance: number } | null = null;
  for (const shop of WORKSHOPS) {
    const distance = Math.hypot(shop.x - p.x, shop.z - p.z);
    if (distance <= shop.range + slack && distance < (best?.distance ?? Infinity)) best = { shop, distance };
  }
  return best;
}
/** Helt henne ved bordet (m) vinder værkstedet altid over mesteren. */
const AT_BENCH = 2.6;
/**
 * Hvad F gør, når man står mellem værkstedet og en, man kan tale med: det nærmeste vinder.
 * Teksten på skærmen og tasten spørger begge her, så de aldrig siger hver sit.
 */
export const benchFirst = (shopDistance: number, npcDistance: number): boolean => shopDistance < AT_BENCH || shopDistance <= npcDistance;

/** Så tæt på et tændt lejrbål (m) kan man lave mad ved det, og så langt når duften til dem, der sidder med. */
export const COOK_RANGE = 4.5;
export const TABLE_RANGE = 9;

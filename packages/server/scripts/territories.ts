/**
 * Lægger dyrenes revirer i Dalen (6.156) og skriver dem til shared/src/world/wildlifeTerritories.ts.
 *
 *   pnpm --filter @onlinerpg/server territories
 *
 * Kør det igen, når terræn, veje, lejre eller bygninger i Dalen er flyttet. Samme verden giver samme revirer.
 * Efter en udrulning ligger rækkerne i databasen: slet de gamle i en migration, før et nyt sæt udgives.
 * Rundturene går kun, hvor der er frit, tørt og ikke for tæt på veje, marker, folk, lejre og orkernes fort.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  FLODDAL, HIGHLAND_PASS, MONSTERS, NPCS, ZONES, createNavigation, createRng, farmDistance, npcZone,
  roadDistance, shoreDistance, valleyForest, valleyHeight, valleyWater, type MonsterKind,
} from "@onlinerpg/shared";
import { FLODDAL_CAMPS } from "../../shared/src/world/floddalCamps";
import { FORT } from "../../shared/src/world/fort";
import { GOBLIN_CAMPS } from "../../shared/src/world/goblins";
import { ORC_CAMPS } from "../../shared/src/world/orcCamps";
import { WILDLIFE_PLACES } from "../../shared/src/world/wildlife";

type P = [number, number];
const zone = ZONES.valley;
const nav = createNavigation(zone.layout(), zone);
const rng = createRng(6154);
const pick = <T>(list: readonly T[]) => list[Math.floor(rng() * list.length)]!;
const town = (x: number, z: number) => Math.hypot(x - FLODDAL.x, z - FLODDAL.z);

/** Orkernes fort i fjeldskålen og stien derop: her færdes ingen dyr. */
const BOWL = { x: FORT.x, z: FORT.z, r: 230 };
const FORT_PATH: readonly P[] = [[-1544, 1828], [-1448, 1852], [-1400, 1868], [-1344, 1940], [-1310, 1990]];
const segment = (x: number, z: number, [ax, az]: P, [bx, bz]: P) => {
  const [dx, dz] = [bx - ax, bz - az];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
};
const people = [...Object.values(NPCS).filter((n) => npcZone(n) === "valley"), zone.spawn];
const camps = [...FLODDAL_CAMPS, ...ORC_CAMPS, ...GOBLIN_CAMPS];

interface Rule {
  /** Så langt ser eller truer dyret. */
  sight: number;
  /** Højst så langt fra vandet (slanger). */
  shore?: number;
}
const ruleOf = (kinds: readonly MonsterKind[]): Rule => ({
  sight: Math.max(...kinds.map((k) => (MONSTERS[k]!.traits?.neutral ? 0 : Math.max(MONSTERS[k]!.aggroRadius, MONSTERS[k]!.traits?.territorial?.radius ?? 0)))),
  ...(kinds[0]!.includes("viper") && { shore: 14 }),
});

/** Terrænets mål regnes én gang pr. meter: de er dyre, og rundturene spørger om de samme steder igen og igen. */
const memo = (f: (x: number, z: number) => number) => {
  const known = new Map<number, number>();
  return (x: number, z: number) => {
    const [i, j] = [Math.round(x), Math.round(z)];
    const key = (i + 3000) * 6001 + j + 3000;
    let v = known.get(key);
    if (v === undefined) known.set(key, (v = f(i, j)));
    return v;
  };
};
const shoreAt = memo((x, z) => shoreDistance(x, z));
const roadAt = memo(roadDistance);
const farmAt = memo(farmDistance);
const floodAt = memo((x, z) => (valleyWater(x, z) ?? -1000) - valleyHeight(x, z));

function allowed(x: number, z: number, r: Rule): boolean {
  if (Math.max(Math.abs(x), Math.abs(z)) > 2380 || town(x, z) < 165) return false;
  if (Math.hypot(x - HIGHLAND_PASS.x, z - HIGHLAND_PASS.z) < 150 || Math.hypot(x - BOWL.x, z - BOWL.z) < BOWL.r) return false;
  for (let i = 1; i < FORT_PATH.length; i++) if (segment(x, z, FORT_PATH[i - 1]!, FORT_PATH[i]!) < 45) return false;
  const shore = shoreAt(x, z);
  if (shore < 3 || shore > (r.shore ?? Infinity) || floodAt(x, z) > 0.3) return false;
  if (r.sight > 0 && (roadAt(x, z) < Math.min(40, r.sight + 2.5) || farmAt(x, z) < r.sight)) return false;
  if (farmAt(x, z) < 3 || roadAt(x, z) < 3.5) return false;
  if (people.some((p) => Math.hypot(p.x - x, p.z - z) < r.sight + 22)) return false;
  return !camps.some((c) => Math.hypot(c.x - x, c.z - z) < c.radius + 12 + r.sight * 0.5);
}
/** Hele stykket fra a til b, med en meters luft til siderne, så flokken også kan være der. */
function clear(a: P, b: P, r: Rule): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.5));
  for (let i = 0; i <= n; i++) if (!allowed(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, r)) return false;
  return true;
}

const round = (v: number) => Math.round(v * 2) / 2;
/** En rundtur om midten: punkter i en ujævn ring, forbundet af veje uden om træer, sten og skrænter. */
function route(cx: number, cz: number, radius: number, r: Rule): P[] | null {
  const nodes: P[] = [];
  const count = Math.max(5, Math.round((radius * 2 * Math.PI) / 62));
  for (let i = 0; i < count; i++) {
    for (let t = 0; t < 7; t++) {
      const a = ((i + (rng() - 0.5) * 0.7) / count) * Math.PI * 2;
      const d = radius * (0.35 + 0.65 * rng());
      const p: P = [round(cx + Math.sin(a) * d), round(cz + Math.cos(a) * d)];
      if (!allowed(p[0], p[1], r) || nav.isBlocked(p[0], p[1])) continue;
      nodes.push(p);
      break;
    }
  }
  const out: P[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const from = out[out.length - 1] ?? nodes[i]!;
    if (out.length === 0) out.push(from);
    const last = i === nodes.length - 1;
    const to = last ? out[0]! : nodes[i + 1]!;
    if (Math.hypot(to[0] - from[0], to[1] - from[1]) > 70) {
      if (last) return null;
      continue;
    }
    const path = nav.findPath({ x: from[0], z: from[1] }, { x: to[0], z: to[1] });
    const steps = path?.map((p): P => [round(p.x), round(p.z)]);
    let at = from;
    const ok = steps?.every((s) => {
      const fine = clear(at, s, r) && !nav.isBlocked(s[0], s[1]);
      at = s;
      return fine;
    });
    if (!ok) {
      if (last) return null;
      continue;
    }
    out.push(...(last ? steps!.slice(0, -1) : steps!));
  }
  let length = 0;
  for (let i = 0; i < out.length; i++) length += Math.hypot(out[(i + 1) % out.length]![0] - out[i]![0], out[(i + 1) % out.length]![1] - out[i]![1]);
  return out.length >= 3 && out.length <= 60 && length > radius * 2.2 ? out : null;
}
function tryRoute(cx: number, cz: number, radius: number, r: Rule, tries = 10): P[] | null {
  for (let i = 0; i < tries; i++) {
    const found = route(cx, cz, radius * (1 - 0.05 * i), r);
    if (found) return found;
  }
  return null;
}

interface Row {
  id: string;
  x: number;
  z: number;
  beasts: Partial<Record<MonsterKind, number>>;
  when?: "AWAKE" | "SNAKES" | "NIGHT";
  territory: { route: P[]; together?: boolean; restless?: boolean; dance?: number };
}
interface Kind {
  beasts: Partial<Record<MonsterKind, number>>;
  together?: boolean;
  radius: number;
  when?: Row["when"];
  restless?: boolean;
}
const ROE: Kind = { beasts: { roe_deer: 5 }, together: true, radius: 85 };
const HINDS: Kind = { beasts: { red_deer: 4 }, together: true, radius: 100 };
const STAGS: Kind = { beasts: { stag: 1, red_deer: 3 }, together: true, radius: 100 };
const BOARS: Kind = { beasts: { wild_boar: 3 }, radius: 85 };
const TUSKERS: Kind = { beasts: { tusker: 2 }, radius: 95 };
const WOLVES: Kind = { beasts: { grey_wolf: 4 }, together: true, radius: 120 };
const FELL: Kind = { beasts: { fell_wolf: 4 }, together: true, radius: 125 };
const BEARS: Kind = { beasts: { brown_bear: 2 }, radius: 95, when: "AWAKE" };
const GREYS: Kind = { beasts: { grey_bear: 1 }, radius: 100, when: "AWAKE" };
const LIGHTS: Kind = { beasts: { will_o_wisp: 3 }, radius: 80, when: "NIGHT", restless: true };
const COLD: Kind = { beasts: { cold_wisp: 3 }, radius: 80, when: "NIGHT", restless: true };
const GRAVE: Kind = { beasts: { grave_wisp: 3 }, radius: 80, when: "NIGHT", restless: true };

/** Hvad der bor i et område: niveauet følger afstanden fra Floddal, og skoven og engen afgør resten. */
function habitat(x: number, z: number): readonly Kind[] {
  const d = town(x, z);
  const woods = valleyForest(x, z) > 0.35;
  if (d < 450) return woods ? [ROE, BOARS, BOARS] : [ROE, ROE, BOARS];
  if (d < 680) return woods ? [ROE, BOARS, BEARS] : [ROE, ROE, HINDS, BOARS];
  if (d < 1000) return woods ? [ROE, BOARS, BEARS, WOLVES] : [ROE, HINDS, WOLVES, BOARS];
  // På grænsen må begge egnes niveauer passe: rundturen kan gå 100 m til hver side.
  if (d > 1840 && d < 2070) return woods ? [BEARS, STAGS, TUSKERS, WOLVES] : [HINDS, STAGS, WOLVES];
  if (d < 1950) return woods ? [WOLVES, BEARS, BEARS, TUSKERS, STAGS, ROE] : [HINDS, STAGS, WOLVES, ROE, ROE, BOARS];
  return woods ? [FELL, GREYS, TUSKERS, STAGS, TUSKERS] : [HINDS, STAGS, FELL, GREYS];
}

const rows: Row[] = [];
const placed: Array<{ x: number; z: number; kind: string }> = [];
const kindOf = (k: Kind["beasts"]) => Object.keys(k)[0]!;
const place = (x: number, z: number, kind: Kind, apart: number): boolean => {
  const name = kindOf(kind.beasts);
  if (placed.some((p) => p.kind === name && Math.hypot(p.x - x, p.z - z) < apart)) return false;
  const found = tryRoute(x, z, kind.radius, ruleOf(Object.keys(kind.beasts)));
  if (!found) return false;
  placed.push({ x, z, kind: name });
  rows.push({
    id: `${name}_${rows.length}`, x: found[0]![0], z: found[0]![1], beasts: kind.beasts, ...(kind.when && { when: kind.when }),
    territory: { route: found, ...(kind.together && { together: true }), ...(kind.restless && { restless: true }) },
  });
  return true;
};

// De gamle flokke får en rundtur om det sted, de allerede har.
const routes: Record<string, P[]> = {};
const lost: string[] = [];
for (const p of WILDLIFE_PLACES) {
  if (!p.reach) continue;
  const found = tryRoute(p.x, p.z, p.reach, ruleOf(Object.keys(p.beasts)), 14);
  if (found) routes[p.id] = found;
  else lost.push(p.id);
  placed.push({ x: p.x, z: p.z, kind: Object.keys(p.beasts)[0]! });
}

// Nye revirer: tæt langs vejene, hvor folk færdes, og mere spredt langt ude.
const spots: P[] = [];
const near = (list: readonly P[], p: P, d: number) => list.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < d);
for (let i = 0; i < 26000; i++) {
  const p: P = [Math.round((rng() * 2 - 1) * 2330), Math.round((rng() * 2 - 1) * 2330)];
  if (town(p[0], p[1]) < 230 || near(spots, p, 190)) continue;
  const busy = Math.min(roadFar(p[0], p[1]), town(p[0], p[1]) - 500);
  if (busy >= 330 && near(spots, p, 430)) continue;
  spots.push(p);
}
/** Afstand til nærmeste vej, også langt væk (roadDistance holder op efter kort tid). */
function roadFar(x: number, z: number): number {
  for (let r = 0; r <= 320; r += 40) for (let a = 0; a < 8; a++) if (roadAt(x + Math.sin((a * Math.PI) / 4) * r, z + Math.cos((a * Math.PI) / 4) * r) < 25) return r;
  return 999;
}
for (const [x, z] of spots) {
  const options = [...habitat(x, z)].sort(() => rng() - 0.5);
  for (const kind of options) if (place(x, z, kind, kind.together && !kindOf(kind.beasts).includes("deer") ? 420 : 260)) break;
}

// Lygtemænd og kolde lys ved vandet og på de våde enge, slanger på brinkerne.
let [lights, snakes] = [0, 0];
for (let i = 0; i < 9000 && (lights < 26 || snakes < 26); i++) {
  const [x, z] = [(rng() * 2 - 1) * 2300, (rng() * 2 - 1) * 2300];
  const shore = shoreAt(x, z);
  const d = town(x, z);
  if (d < 260 || shore >= 60) continue;
  if (lights < 26 && shore > 6 && place(x, z, d < 520 ? COLD : d < 1960 ? pick([LIGHTS, LIGHTS, COLD]) : pick([GRAVE, LIGHTS]), 240)) lights++;
  if (snakes < 26 && shore > 3 && shore < 12 && place(x, z, { beasts: { [d < 700 ? "viper" : d < 1960 ? "black_viper" : "river_viper"]: 2 }, radius: 24, when: "SNAKES" }, 170)) snakes++;
}

// Elledans: runde, flade lysninger med græs.
let rings = 0;
const dancers: Rule = { sight: 0 };
for (let i = 0; i < 60000 && rings < 9; i++) {
  const [x, z] = [Math.round((rng() * 2 - 1) * 2200), Math.round((rng() * 2 - 1) * 2200)];
  const d = town(x, z);
  if (d < 380 || roadFar(x, z) > 200 || roadAt(x, z) < 26 || valleyForest(x, z) > 0.25 || !allowed(x, z, dancers)) continue;
  if (placed.some((p) => (p.kind === "ellepige" ? Math.hypot(p.x - x, p.z - z) < 560 : false))) continue;
  const level = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => [3, 6].map((r) => valleyHeight(x + Math.sin((k * Math.PI) / 4) * r, z + Math.cos((k * Math.PI) / 4) * r)));
  if (Math.max(...level) - Math.min(...level) > 0.9) continue;
  let free = true;
  for (let dx = -6; dx <= 6 && free; dx++) for (let dz = -6; dz <= 6 && free; dz++) if (Math.hypot(dx, dz) <= 6 && nav.isBlocked(x + dx, z + dz)) free = false;
  // Skoven skal stå omkring lysningen, så man kommer uforvarende til den.
  if (!free || ![0, 1, 2, 3, 4, 5, 6, 7].some((k) => valleyForest(x + Math.sin((k * Math.PI) / 4) * 45, z + Math.cos((k * Math.PI) / 4) * 45) > 0.4)) continue;
  placed.push({ x, z, kind: "ellepige" });
  rows.push({ id: `elledans_${rings++}`, x, z, beasts: { ellepige: 7 }, when: "NIGHT", territory: { route: [], dance: 1.9 } });
}

const line = (r: Row) => `  ${JSON.stringify(r)},`;
const out = `// Skrevet af packages/server/scripts/territories.ts (pnpm --filter @onlinerpg/server territories): ret ikke i hånden.
import type { MonsterKind } from "../combat/monsters";
import type { Territory } from "./spawns";

/** Rundture til flokkene i wildlife.ts (6.156), efter id. */
export const TERRITORY_ROUTES: Readonly<Record<string, Territory["route"]>> = {
${Object.entries(routes).map(([id, r]) => `  ${id}: ${JSON.stringify(r)},`).join("\n")}
};

export interface TerritoryRow {
  id: string;
  x: number;
  z: number;
  beasts: Partial<Record<MonsterKind, number>>;
  when?: "AWAKE" | "SNAKES" | "NIGHT";
  territory: Territory;
}

/** De øvrige revirer i Dalen. */
export const TERRITORY_ROWS: readonly TerritoryRow[] = [
${rows.map(line).join("\n")}
];
`;
writeFileSync(fileURLToPath(new URL("../../shared/src/world/wildlifeTerritories.ts", import.meta.url)), out);
const count: Record<string, number> = {};
for (const r of rows) for (const [k, n] of Object.entries(r.beasts)) count[k] = (count[k] ?? 0) + n!;
console.log(`${rows.length} nye revirer af ${spots.length} pladser, ${Object.keys(routes).length} gamle med rundtur; uden: ${lost.join(", ") || "ingen"}`);
console.log(count, "i alt", Object.values(count).reduce((a, b) => a + b, 0));

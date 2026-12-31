/**
 * Lægger goblinklanernes patruljer i Dalen (6.165) og skriver dem til shared/src/world/goblinPatrolRoutes.ts.
 *
 *   pnpm --filter @onlinerpg/server goblin-patrols
 *
 * Kør det igen, når terræn, veje, lejre eller PLACES i world/goblinPatrols.ts er flyttet. Samme verden giver samme ruter.
 * Er rækkerne udgivet, skal en migration fjerne de gamle (`valley_gobpat_%`).
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { FLODDAL, NPCS, ZONES, createNavigation, createRng, farmDistance, npcZone, roadDistance, shoreDistance } from "@onlinerpg/shared";
import { FLODDAL_CAMPS } from "../../shared/src/world/floddalCamps";
import { PATROL_PLACES, type PatrolPlace } from "../../shared/src/world/goblinPatrols";
import { goblinCleared } from "../../shared/src/world/goblins";
import { ORC_CAMPS } from "../../shared/src/world/orcCamps";

type P = [number, number];
const nav = createNavigation(ZONES.valley.layout(), ZONES.valley);
const rng = createRng(6165);
const people = Object.values(NPCS).filter((n) => npcZone(n) === "valley");
const camps = [...FLODDAL_CAMPS, ...ORC_CAMPS];

function allowed(x: number, z: number, road: number): boolean {
  if (Math.hypot(x - FLODDAL.x, z - FLODDAL.z) < 650 || shoreDistance(x, z) < 4 || farmDistance(x, z) < 60) return false;
  if (roadDistance(x, z) < road || goblinCleared(x, z) || nav.isBlocked(x, z)) return false;
  return !people.some((p) => Math.hypot(p.x - x, p.z - z) < 45) && !camps.some((c) => Math.hypot(c.x - x, c.z - z) < c.radius + 25);
}
const clear = (a: P, b: P, road: number) => {
  const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2));
  return Array.from({ length: n + 1 }, (_, i) => i / n).every((t) => allowed(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, road));
};
const round = (v: number) => Math.round(v * 2) / 2;

/** En ujævn rundtur om midten, forbundet af veje uden om træer og sten. */
function loop({ x: cx, z: cz, radius, road = 14 }: PatrolPlace, k: number): P[] | null {
  const count = Math.max(5, Math.round((radius * k * 2 * Math.PI) / 55));
  const nodes: P[] = [];
  for (let i = 0; i < count; i++)
    for (let t = 0; t < 8; t++) {
      const a = ((i + (rng() - 0.5) * 0.6) / count) * Math.PI * 2;
      const d = radius * k * (0.55 + 0.45 * rng());
      const p: P = [round(cx + Math.sin(a) * d), round(cz + Math.cos(a) * d)];
      if (!allowed(p[0], p[1], road)) continue;
      nodes.push(p);
      break;
    }
  if (nodes.length < 4) return null;
  const out: P[] = [nodes[0]!];
  for (let i = 1; i <= nodes.length; i++) {
    const [from, to] = [out[out.length - 1]!, nodes[i % nodes.length]!];
    const steps = Math.hypot(to[0] - from[0], to[1] - from[1]) < 72 ? nav.findPath({ x: from[0], z: from[1] }, { x: to[0], z: to[1] })?.map((p): P => [round(p.x), round(p.z)]) : undefined;
    let at = from;
    const ok = steps?.every((s) => clear(at, (at = s), road));
    if (ok) out.push(...(i === nodes.length ? steps!.slice(0, -1) : steps!));
    else if (i === nodes.length) return null;
  }
  const length = out.reduce((n, p, i) => n + Math.hypot(out[(i + 1) % out.length]![0] - p[0], out[(i + 1) % out.length]![1] - p[1]), 0);
  return out.length <= 60 && length > radius * 3 ? out : null;
}

const routes: Record<string, P[]> = {};
const lost: string[] = [];
for (const place of PATROL_PLACES) {
  let found: P[] | null = null;
  for (let i = 0; i < 40 && !found; i++) found = loop(place, 1 - 0.008 * i);
  if (found) routes[place.id] = found;
  else lost.push(place.id);
}
const file = fileURLToPath(new URL("../../shared/src/world/goblinPatrolRoutes.ts", import.meta.url));
writeFileSync(
  file,
  `// Skrevet af packages/server/scripts/goblin-patrols.ts (pnpm --filter @onlinerpg/server goblin-patrols): ret ikke i hånden.\n` +
    `/** Rundturene til patruljerne i goblinPatrols.ts (6.165), efter id. */\n` +
    `export const PATROL_ROUTES: Readonly<Record<string, Array<[x: number, z: number]>>> = {\n` +
    Object.entries(routes).map(([id, r]) => `  ${id}: ${JSON.stringify(r)},\n`).join("") + `};\n`,
);
console.log(`${Object.keys(routes).length} ruter skrevet${lost.length ? `, ingen plads til: ${lost.join(", ")}` : ""}`);

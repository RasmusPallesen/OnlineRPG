/**
 * Lægger rundturene for Ravneskovens beboere (6.201 og 6.203) og skriver dem til shared/src/world/ravenWild.ts.
 *
 *   pnpm --filter @onlinerpg/server raven-wild
 *
 * Kør det igen, når terræn, veje eller steder i Ravneskoven er flyttet. Samme verden giver samme rundture.
 * Efter en udrulning ligger rækkerne i databasen: slet de gamle i en migration, før et nyt sæt udgives.
 */
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_QUESTS, MONSTERS, NPCS, RAVEN_AREAS, RAVEN_SITES, RAVEN_SPAWNS, RAVEN_FROST_PASS, ZONES, coastDistance, createNavigation, createRng, npcZone,
  ravenArea, ravenHeight, ravenRoad, ravenShore, type MonsterKind,
} from "@onlinerpg/shared";

type P = [number, number];
type Flock = {
  beasts: Partial<Record<MonsterKind, number>>;
  /** Midten; ellers findes et sted i området. */
  at?: keyof typeof RAVEN_SITES;
  /** Følges ad. Ellers går de hver for sig, spredt ud over turen. */
  together?: true;
  times?: number;
};
const pair = (...kinds: MonsterKind[]): Flock => ({ beasts: Object.fromEntries(kinds.map((k) => [k, 1])), together: true });
const few = (kind: MonsterKind, count: number, more: Partial<Flock> = {}): Flock => ({ beasts: { [kind]: count }, ...more });

/** Hvem der bor hvor. En fjende på ens eget niveau er en rigtig kamp (6.199), så ingen følges ad mere end to og to. */
const TIMES = ["always", "day", "night", "dusk"] as const;
type Time = (typeof TIMES)[number];
const HOMES: Record<string, Partial<Record<Time, Flock[]>>> = {
  skovbrynet: {
    day: [few("stray_goblin", 2), few("forest_bear", 1, { times: 2 }), few("poacher", 1, { times: 2 }), few("badger", 2, { times: 2 })],
    night: [few("forest_revenant", 2, { times: 3 }), few("mad_wanderer", 2, { times: 2 }), few("mad_woodcutter", 1, { times: 2 }), few("forest_light", 2, { times: 2 })],
    dusk: [few("dwarf_bat", 3, { times: 3 })],
  },
  den_tavse_skov: {
    day: [pair("trapper", "poacher"), few("trapper", 2), few("poacher", 2), few("forest_bear", 1, { times: 2 }), pair("stray_goblin", "stray_slinger"), few("stray_goblin", 2), few("badger", 2)],
    night: [few("gallows_dead", 3, { at: "galgeegen" }), few("gallows_dead", 2), few("forest_revenant", 3, { times: 2 }), few("mad_woodcutter", 1), few("mad_howler", 2, { times: 2 }), few("forest_light", 2, { times: 2 })],
    dusk: [few("dwarf_bat", 3), few("forest_bat", 2, { times: 2 })],
  },
  sortemosen: {
    day: [few("trapper", 2, { times: 2 }), pair("stray_robber", "stray_slinger"), few("stray_robber", 2), few("old_badger", 2, { times: 2 }), few("old_bear", 1, { times: 2 })],
    night: [few("bog_body", 2, { at: "offerpaelene" }), few("bog_body", 3, { times: 2 }), few("moonsick", 1, { times: 2 }), few("bog_light", 3, { times: 3 })],
    dusk: [few("forest_bat", 2, { times: 2 }), few("corpse_bat", 2)],
  },
  den_navnloese_by: {
    day: [few("old_badger", 2), few("stray_robber", 2, { times: 2 }), few("fur_hunter", 1)],
    night: [few("nameless_villager", 4, { at: "byen" }), few("nameless_villager", 2), few("nameless_watchman", 2, { times: 2 }), few("moonsick", 1), few("bog_light", 2)],
    dusk: [few("corpse_bat", 2, { times: 2 })],
  },
  ravnebakken: {
    always: [few("forest_demon", 1)],
    day: [few("fur_hunter", 2, { times: 2 }), few("stray_axe", 1, { times: 2 }), pair("stray_axe", "stray_robber"), few("old_badger", 2), few("old_bear", 1, { times: 2 })],
    night: [few("raven_picked", 3, { at: "ravnetraeet" }), few("raven_picked", 2, { times: 2 }), few("fallen_hunter", 2), few("half_turned", 1, { times: 2 }), few("hill_light", 3, { times: 2 })],
    dusk: [few("corpse_bat", 2), few("raven_vampire_bat", 1, { times: 3 })],
  },
  granlien: {
    always: [few("old_forest_demon", 1), few("forest_demon", 1, { times: 3 })],
    day: [few("spruce_bear", 1, { times: 2 }), few("fur_hunter", 2), few("grey_hunter", 1), few("stray_axe", 2, { times: 2 })],
    night: [few("corpse_eater", 2, { times: 2 }), few("half_turned", 1, { times: 2 }), few("fallen_hunter", 2), few("hill_light", 2), few("edge_light", 2)],
    dusk: [few("raven_vampire_bat", 1, { times: 2 }), { beasts: { raven_vampire_bat: 2 }, together: true }],
  },
  kanten: {
    always: [few("old_forest_demon", 1)],
    day: [few("spruce_bear", 1, { times: 2 }), few("edge_bear", 1, { times: 3 }), few("grey_hunter", 2, { times: 2 })],
    night: [few("frozen_guest", 3, { at: "kroen" }), few("frozen_guest", 2, { times: 2 }), few("invited_knight", 1, { times: 3 }), few("nearly_turned", 1, { times: 2 }), few("edge_light", 2, { times: 3 })],
    dusk: [few("edge_vampire_bat", 1, { times: 3 })],
  },
};

/** Strandene (6.201): krabberne går frem langs vandet og tilbage højere oppe. Området er det, kysten hører til. */
const BEACHES: ReadonlyArray<{ kind: MonsterKind; count: number; from: number; to: number; times: number }> = [
  { kind: "shore_crab", count: 2, from: -1290, to: -640, times: 5 },
  { kind: "stone_crab", count: 1, from: 350, to: 610, times: 3 },
];

const zone = ZONES.ravenwood;
const nav = createNavigation(zone.layout(), zone);
const rng = createRng(6200);
const people = Object.values(NPCS).filter((n) => npcZone(n) === "ravenwood");
const visits = DEFAULT_QUESTS.flatMap((q) => q.objectives.flatMap((o) => (o.type === "visit" && o.zone === "ravenwood" ? [o] : [])));
const gates = [zone.spawn, RAVEN_FROST_PASS, { x: RAVEN_SITES.slottet.x, z: RAVEN_SITES.slottet.z }];
const far = (p: { x: number; z: number }, x: number, z: number) => Math.hypot(p.x - x, p.z - z);
/** Flokkene fra 6.197 bliver, hvor de er. */
const taken: Array<{ x: number; z: number; time: Time; kind?: MonsterKind }> = RAVEN_SPAWNS.flatMap((r) => (r.territory?.route ?? [[r.x, r.z] as P]).map(([x, z]) => ({ x, z, time: (r.when?.time ?? "always") as Time })));
/** Kan de to være ude samtidig? Skumringen hører både til dagens rækker og til nattens. */
const meet = (a: Time, b: Time) => a === b || a === "always" || b === "always" || a === "dusk" || b === "dusk";

function allowed(x: number, z: number, sight: number, area: string, day: boolean): boolean {
  if (ravenArea(x, z).id !== area || ravenShore(x, z) <= 3) return false;
  // Om dagen er vejen fri; om natten skal man holde øje med kanten af den.
  if (ravenRoad(x, z) < (day ? sight + 3 : 6)) return false;
  if (people.some((p) => far(p, x, z) < sight + 15) || gates.some((p) => far(p, x, z) < 95)) return false;
  if (day && visits.some((o) => far(o, x, z) < o.radius + sight + 1)) return false;
  return Math.hypot(ravenHeight(x + 2, z) - ravenHeight(x - 2, z), ravenHeight(x, z + 2) - ravenHeight(x, z - 2)) / 4 < 0.7;
}
function clear([ax, az]: P, [bx, bz]: P, ok: (x: number, z: number) => boolean): boolean {
  const d = Math.hypot(bx - ax, bz - az);
  const at = (i: number): P => [ax + ((bx - ax) * i) / d, az + ((bz - az) * i) / d];
  for (let i = 0; i <= d; i += 4) if (!ok(...at(i))) return false;
  // Lidt luft til siderne, så ingen skraber mod en stamme.
  const [sx, sz] = [((bz - az) / d) * 0.35, ((ax - bx) / d) * 0.35];
  for (let i = 0; i <= d; i += 0.3) {
    const [x, z] = at(i);
    if (nav.isBlocked(x, z) || nav.isBlocked(x + sx, z + sz) || nav.isBlocked(x - sx, z - sz)) return false;
  }
  return true;
}
/** En ujævn ring om midten, hvor hvert stykke er frit. */
function ring(cx: number, cz: number, r: number, count: number, ok: (x: number, z: number) => boolean): P[] | null {
  const out: P[] = [];
  for (let i = 0; i < count; i++) {
    let found: P | undefined;
    for (let t = 0; t < 40 && !found; t++) {
      const a = ((i + (rng() - 0.5) * 0.7) / count) * Math.PI * 2;
      const d = r * (0.75 + rng() * 0.5);
      const p: P = [Math.round(cx + Math.cos(a) * d), Math.round(cz + Math.sin(a) * d)];
      if (!ok(...p) || nav.isBlocked(...p)) continue;
      if (out.length && !clear(out[out.length - 1]!, p, ok)) continue;
      if (i === count - 1 && !clear(p, out[0]!, ok)) continue;
      found = p;
    }
    if (!found) return null;
    out.push(found);
  }
  return out;
}

/** En rundtur langs stranden: tre punkter nede ved vandet og tre længere oppe i sandet. */
function beachWalk(z: number, ok: (x: number, z: number) => boolean): P[] | null {
  const at = (dz: number, inland: number): P => {
    let x = HALF_ZONE;
    while (coastDistance(x, z + dz) < inland && x > -HALF_ZONE) x--;
    return [x, Math.round(z + dz)];
  };
  const route = [at(-38, 6), at(0, 7), at(38, 6), at(36, 15), at(0, 18), at(-36, 15)];
  return route.every((p, i) => clear(p, route[(i + 1) % route.length]!, ok)) ? route : null;
}
const HALF_ZONE = 1500;

const rows: string[] = [];
const missing: string[] = [];
for (const { kind, count, from, to, times } of BEACHES) {
  for (let i = 0; i < times; i++) {
    const middle = from + ((to - from) * (i + 0.5)) / times;
    const area = ravenArea(HALF_ZONE - 1, middle);
    let route: P[] | null = null;
    for (let t = 0; t < 40 && !route; t++) {
      const z = Math.round(middle + (rng() - 0.5) * Math.min(120, t * 6));
      if (taken.some((q) => q.kind === kind && Math.abs(q.z - z) < 62)) continue;
      route = beachWalk(z, (x, z2) => ravenHeight(x, z2) < 9 && allowed(x, z2, MONSTERS[kind]!.traits!.territorial!.radius, ravenArea(x, z2).id, true));
    }
    const id = `${route ? ravenArea(...route[0]!).id : area.id}_strand_${i + 1}`;
    if (!route) {
      missing.push(`${id} ${kind}`);
      continue;
    }
    for (const [x, z] of route) taken.push({ x, z, time: "always", kind });
    rows.push(`  ${JSON.stringify({ id, beasts: { [kind]: count }, route })},`);
  }
}
for (const area of RAVEN_AREAS) {
  for (const time of TIMES) {
    let n = 0;
    for (const f of HOMES[area.id]![time] ?? []) {
      const kinds = Object.keys(f.beasts);
      const sight = Math.max(...kinds.map((k) => Math.max(MONSTERS[k]!.aggroRadius, MONSTERS[k]!.traits?.territorial?.radius ?? 0)));
      const ok = (x: number, z: number) => allowed(x, z, sight, area.id, time === "day" || time === "always");
      const restless = kinds.every((k) => /_(light|bat)$/.test(k));
      for (let copy = 0; copy < (f.times ?? 1); copy++) {
        let route: P[] | null = null;
        for (let t = 0; t < 900 && !route; t++) {
          const site = f.at && RAVEN_SITES[f.at];
          const a = rng() * Math.PI * 2;
          const d = Math.sqrt(rng()) * (site ? 20 : area.r * 1.05);
          const [cx, cz] = [(site ?? area).x + Math.cos(a) * d, (site ?? area).z + Math.sin(a) * d];
          // God plads mellem flokkene, og mindst mulig trængsel, når søgningen trækker ud.
          const apart = site ? 0 : (time === "dusk" ? 75 : 105) - t * 0.08;
          if (!ok(Math.round(cx), Math.round(cz)) && !site) continue;
          if (taken.some((q) => meet(q.time, time) && far(q, cx, cz) < apart)) continue;
          route = ring(cx, cz, (site ? Math.min(site.r, 46) + 8 : 30) * (1 - (t % 5) * 0.08), site ? 8 : 6, ok);
        }
        const id = `${area.id}_${{ always: "altid", day: "dag", night: "nat", dusk: "skumring" }[time]}_${++n}`;
        if (!route) {
          missing.push(`${id} ${kinds}`);
          continue;
        }
        for (const [x, z] of route) taken.push({ x, z, time });
        rows.push(`  ${JSON.stringify({ id, ...(time !== "always" && { time }), beasts: f.beasts, ...(f.together && { together: true }), ...(restless && { restless: true }), route })},`);
      }
    }
  }
}

const out = `// Skrevet af packages/server/scripts/ravenWild.ts (pnpm --filter @onlinerpg/server raven-wild): ret ikke i hånden.
import type { MonsterKind } from "../combat/monsters";
import type { SpawnRow, Territory } from "./spawns";

interface Flock {
  id: string;
  time?: "day" | "night" | "dusk";
  beasts: Partial<Record<MonsterKind, number>>;
  together?: true;
  restless?: true;
  route: Territory["route"];
}

const FLOCKS: readonly Flock[] = [
${rows.join("\n")}
];

/** Ravneskovens beboere (6.201 og 6.203): navnet begynder med området, og rundturene er frie, tørre og om dagen uden for syne af vejen. */
export const RAVEN_WILD_SPAWNS: readonly SpawnRow[] = FLOCKS.map(({ id, time, beasts, route, together, restless }) => {
  const members = Object.entries(beasts).map(([kind, count]) => ({ kind, count: count! }));
  return {
    id: \`ravenwood_\${id}\`, zone: "ravenwood", x: route[0]![0], z: route[0]![1], radius: 3, mode: "fixed", members, max: members.reduce((n, m) => n + m.count, 0), respawn: 110, jitter: 0.3, enabled: true,
    ...(time && { when: { time } }), territory: { route, ...(together && { together }), ...(restless && { restless }) },
  };
});
`;
writeFileSync(fileURLToPath(new URL("../../shared/src/world/ravenWild.ts", import.meta.url)), out);
console.log(`${rows.length} flokke; uden plads: ${missing.join(", ") || "ingen"}`);

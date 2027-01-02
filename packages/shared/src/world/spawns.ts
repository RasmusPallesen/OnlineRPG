import { MONSTERS, type MonsterKind } from "../combat/monsters";
import { createRng } from "./random";
import { SEASONS, seasonOf, solarPhase, type Season } from "./season";
import { dayName } from "./daycycle";
import type { ZoneId } from "./zones";

/** En lejr af monstre. Sværere jo længere væk fra startpladsen. */
export interface MonsterCamp {
  id: string;
  x: number;
  z: number;
  /** Monstrene spredes tilfældigt (men fast) inden for denne radius. */
  radius: number;
  monsters: MonsterKind[];
  /** Sekunder, før de kommer igen; ellers gælder zonens tid (defaultRespawn). */
  respawn?: number;
}

export const MONSTER_CAMPS: readonly MonsterCamp[] = [
  { id: "nord", x: 0, z: 48, radius: 13, monsters: ["skeleton_minion", "skeleton_minion", "skeleton_minion", "skeleton_minion", "skeleton_minion"] },
  { id: "vest", x: -50, z: 32, radius: 9, monsters: ["skeleton_minion", "skeleton_minion", "skeleton_minion", "skeleton_warrior", "skeleton_warrior"] },
  { id: "syd", x: 38, z: -50, radius: 9, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_rogue", "skeleton_rogue"] },
  { id: "øst", x: 60, z: -4, radius: 8, monsters: ["skeleton_warrior", "skeleton_rogue", "skeleton_mage", "skeleton_mage"] },
  // Gravhøjen: kaptajnen, som quest'en "Kaptajnens nøgle" sender spilleren efter.
  { id: "gravhøj", x: -62, z: -12, radius: 5, monsters: ["skeleton_captain", "skeleton_minion", "skeleton_minion"] },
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

/** En art (og hvor mange af den) i en spawn-række. */
export interface SpawnMember {
  kind: MonsterKind;
  count: number;
}

/**
 * En række i spawn-tabellen: ét monster eller en hel gruppe, som holdes ved lige.
 *
 * - `fixed`: gruppen har en fast sammensætning (fx 2 riddere og 1 skytte). Hver plads holder sin art, og dør et
 *   monster, kommer der et nyt af samme art, når tiden er gået.
 * - `random`: der er højst `max` monstre ad gangen; hver ledig plads får en art trukket efter `members` (antallet er vægten).
 *
 * `respawn` er sekunder fra et monster dør, til dets plads fyldes igen (udeladt = monstrets egen tid), og `jitter`
 * (0–0,9) varierer tiden tilfældigt med ± den andel, så en gruppe ikke kommer tilbage i takt.
 */
export interface SpawnRow {
  id: string;
  zone: ZoneId;
  x: number;
  z: number;
  /** Pladserne spredes tilfældigt (men fast) inden for denne radius. */
  radius: number;
  mode: "fixed" | "random";
  members: SpawnMember[];
  /** Højst så mange monstre samtidig (kun `random`; `fixed` bruger summen af antal). */
  max: number;
  respawn?: number;
  jitter: number;
  /** Slået fra = rækken bruges ikke. */
  enabled: boolean;
  /** Hvornår dyrene er her (6.145); udeladt = altid. Udenfor den tid er pladserne tomme. */
  when?: SpawnWhen;
  /** Reviret, dyrene går rundt i (6.156); udeladt = de bliver ved deres plads. */
  territory?: Territory;
}

/** Et revir (6.156): en rundtur, der bliver gået igen og igen, eller en ring, der danses i. */
export interface Territory {
  /** Rundturens punkter (m) i rækkefølge; fra det sidste går turen tilbage til det første. Tom, når der danses. */
  route: Array<[x: number, z: number]>;
  /** Flokken følges ad. Ellers går hvert dyr for sig, spredt ud over turen. */
  together?: boolean;
  /** Holder aldrig hvil (lygtemændene). */
  restless?: boolean;
  /** Går altid denne vej rundt (1 = i punkternes rækkefølge); ellers er vejen tilfældig. To flokke hver sin vej mødes. */
  way?: 1 | -1;
  /** Danser i en ring med denne radius (m) om rækkens midte (ellepigerne). */
  dance?: number;
}

/** Renser et revir fra databasen; null, hvis det er ugyldigt. */
export function sanitizeTerritory(raw: unknown): Territory | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { route, together, restless, dance, way } = raw as Record<string, unknown>;
  const points = route ?? [];
  const num = (v: unknown) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 5000;
  if (!Array.isArray(points) || points.length > 60 || !points.every((p) => Array.isArray(p) && p.length === 2 && p.every(num))) return null;
  const ring = dance === undefined || dance === null ? null : typeof dance === "number" && dance >= 1 && dance <= 20 ? dance : NaN;
  if (Number.isNaN(ring) || (ring === null && points.length < 3)) return null;
  return {
    route: (points as Array<[number, number]>).map(([x, z]) => [x, z]),
    ...(together === true && { together: true }), ...(restless === true && { restless: true }), ...(ring !== null && { dance: ring }), ...((way === 1 || way === -1) && { way }),
  };
}

/** Tiden på døgnet og de årstider, en række gælder i. Begge dele skal passe; udeladt = lige meget. */
export interface SpawnWhen {
  /** `dusk` er fra skumringen og natten igennem (6.201); `day` er alt, der ikke er nat. */
  time?: "day" | "night" | "dusk";
  seasons?: Season[];
}

/** Er rækken i brug på verdens tid `days`? Uden ur (null) er den altid. */
export function spawnActive(when: SpawnWhen | undefined, days: number | null): boolean {
  if (!when || days === null) return true;
  if (when.seasons && !when.seasons.includes(seasonOf(days))) return false;
  if (!when.time) return true;
  const now = dayName(solarPhase(days));
  return when.time === "dusk" ? now === "nat" || now === "aften" : (now === "nat") === (when.time === "night");
}

/** Renser en rækkes tid fra databasen; null, hvis den er ugyldig. */
export function sanitizeWhen(raw: unknown): SpawnWhen | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { time, seasons } = raw as Record<string, unknown>;
  const when: SpawnWhen = {};
  if (time !== undefined && time !== null) {
    if (time !== "day" && time !== "night" && time !== "dusk") return null;
    when.time = time;
  }
  if (seasons !== undefined && seasons !== null) {
    if (!Array.isArray(seasons) || seasons.length === 0 || !seasons.every((s) => SEASONS.includes(s as Season))) return null;
    when.seasons = [...new Set(seasons as Season[])];
  }
  return when;
}

/** Hvor mange monstre en række højst har samtidig. */
export const spawnCapacity = (row: SpawnRow): number =>
  row.mode === "fixed" ? row.members.reduce((n, m) => n + m.count, 0) : row.max;

/** En plads i en række: et fast punkt og de arter, den kan få. */
export interface SpawnSlotDef {
  point: MonsterSpawnPoint;
  /** Arter pladsen kan få og deres vægt (én ved `fixed`). */
  pool: SpawnMember[];
}

/** Pladserne i en række. For `fixed` følger de rækkefølgen af medlemmer (samme punkter som monsterSpawnPoints). */
export function spawnSlots(row: SpawnRow): SpawnSlotDef[] {
  const rng = createRng(row.x * 7919 + row.z * 104_729);
  const kinds: MonsterKind[] =
    row.mode === "fixed" ? row.members.flatMap((m) => Array<MonsterKind>(m.count).fill(m.kind)) : Array<MonsterKind>(row.max).fill(row.members[0]!.kind);
  return kinds.map((kind) => {
    const angle = rng() * Math.PI * 2;
    const r = Math.sqrt(rng()) * row.radius;
    const point = { kind, x: row.x + Math.cos(angle) * r, z: row.z + Math.sin(angle) * r, rotY: rng() * Math.PI * 2 - Math.PI };
    return { point, pool: row.mode === "fixed" ? [{ kind, count: 1 }] : row.members };
  });
}

/**
 * Standardtiden til en plads fyldes igen (efter balancesimuleringen `pnpm --filter @onlinerpg/server spawns`):
 * startzonen 40 s, krypten 60 s, Askeheden 60 s for små og 90 s for store lejre, med 20–25 % jitter.
 * Rækker med elitefjender beholder fjendernes egne (lange) tider.
 */
export function defaultRespawn(zone: ZoneId, camp: MonsterCamp): { respawn?: number; jitter: number } {
  if (camp.respawn !== undefined) return { respawn: camp.respawn, jitter: 0.15 };
  if (camp.monsters.some((k) => MONSTERS[k]?.elite)) return { jitter: 0.1 };
  if (zone === "start") return { respawn: 40, jitter: 0.2 };
  if (zone === "crypt") return { respawn: 60, jitter: 0.2 };
  // Rum for rum: en lille gruppe skal kunne nå igennem et rum, før det fyldes igen.
  if (zone === "catacombs") return { respawn: 150, jitter: 0.2 };
  return { respawn: camp.monsters.length >= 4 ? 90 : 60, jitter: 0.25 };
}

/**
 * Landstrygerne (level 10) vandrer rundt i udkanten af Lindevang, lige uden for den flade plads.
 * Hver række har én ad gangen, mand eller kvinde.
 */
export const VAGABOND_SPAWNS: readonly SpawnRow[] = (
  [["nordvest", -32, 24], ["nordøst", 34, 27], ["sydvest", -30, -29], ["syd", 6, -40]] as const
).map(([id, x, z]) => ({
  id: `start_landstrygere_${id}`,
  zone: "start" as ZoneId,
  x,
  z,
  radius: 4,
  mode: "random" as const,
  members: [{ kind: "vagabond", count: 1 }, { kind: "vagabond_woman", count: 1 }],
  max: 1,
  respawn: 60,
  jitter: 0.3,
  enabled: true,
}));

/** Zombierne (level 4) går i par i udkanten af Lindevang, lige uden for den flade plads. */
export const ZOMBIE_SPAWNS: readonly SpawnRow[] = (
  [["vest", -40, -12], ["oest", 41, 10], ["sydvest", -22, -36]] as const
).map(([id, x, z]) => ({
  id: `start_zombier_${id}`,
  zone: "start" as ZoneId,
  x,
  z,
  radius: 5,
  mode: "fixed" as const,
  members: [{ kind: "zombie", count: 2 }],
  max: 2,
  respawn: 50,
  jitter: 0.25,
  enabled: true,
}));

/** Laver en lejr om til en række (de forskellige arter i rækkefølge, som de står). */
export function campToSpawn(zone: ZoneId, camp: MonsterCamp): SpawnRow {
  const members: SpawnMember[] = [];
  for (const kind of camp.monsters) {
    const last = members[members.length - 1];
    if (last?.kind === kind) last.count++;
    else members.push({ kind, count: 1 });
  }
  return { id: `${zone}_${camp.id}`, zone, x: camp.x, z: camp.z, radius: camp.radius, mode: "fixed", members, max: camp.monsters.length, ...defaultRespawn(zone, camp), enabled: true };
}

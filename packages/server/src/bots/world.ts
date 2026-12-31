import {
  LOOT_TABLES,
  MONSTERS,
  NPCS,
  QUESTS,
  RESPAWN_POINTS,
  baseKind,
  isNeutral,
  naturallyHostile,
  npcZone,
  spawnsIn,
  type QuestDef,
  type RespawnPoint,
  type SpawnRow,
  type ZoneId,
} from "@onlinerpg/shared";

/** Bottene bliver i Dalen. */
export const BOT_ZONE: ZoneId = "valley";
/** Så langt (m) fra sin hjemsten rejser en bot efter en lejr eller en quest. */
const REACH = 950;

type Point = { x: number; z: number };
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);

const kinds = (row: SpawnRow) => row.members.map((m) => MONSTERS[m.kind]).filter((m) => m !== undefined);
/** Lejrens niveau: det højeste i den. */
export const campLevel = (row: SpawnRow) => Math.max(...kinds(row).map((m) => m.level));

/** Lejre med fjender, en spiller kan tage alene: ingen eliter, ingen fredelige dyr og ingen, der kun er her noget af tiden. */
export const huntingCamps = (): SpawnRow[] =>
  spawnsIn(BOT_ZONE).filter((r) => !r.when && !r.territory && kinds(r).length === r.members.length && kinds(r).every((m) => !m.elite && !isNeutral(m)));

const suits = (row: SpawnRow, level: number) => campLevel(row) <= level + 1 && campLevel(row) >= level - 3;

/** Hjemstenen med flest passende lejre i nærheden. */
export function homeFor(level: number): RespawnPoint {
  const near = (h: RespawnPoint) => huntingCamps().filter((c) => suits(c, level) && distance(c, h) < REACH).length;
  return RESPAWN_POINTS.filter((h) => h.zone === BOT_ZONE).reduce((best, h) => (near(h) > near(best) ? h : best));
}

/** Lejrene, en bot på dette niveau går på jagt i; er ingen helt passende, så de sværeste, den kan klare. */
export function campsFor(level: number, home: Point): SpawnRow[] {
  const near = huntingCamps().filter((c) => distance(c, home) < REACH && campLevel(c) <= level + 1);
  const fit = near.filter((c) => suits(c, level));
  if (fit.length > 0) return fit;
  const top = Math.max(...near.map(campLevel));
  return near.filter((c) => campLevel(c) === top);
}

/** Elitefjender i nærheden, en dristig bot kan finde på at udfordre. */
export const challengesFor = (level: number, home: Point): SpawnRow[] =>
  spawnsIn(BOT_ZONE).filter((r) => !r.when && distance(r, home) < REACH && kinds(r).some((m) => m.elite) && kinds(r).every((m) => naturallyHostile(m) && !isNeutral(m) && m.level <= level + 1));

/** Den nærmeste lejr med en af disse arter, som botten kan klare. */
export function campWith(wanted: (kind: string) => boolean, level: number, home: Point): SpawnRow | undefined {
  return spawnsIn(BOT_ZONE)
    .filter((r) => !r.when && distance(r, home) < REACH && r.members.some((m) => wanted(baseKind(m.kind))))
    .filter((r) => kinds(r).length > 0 && kinds(r).every((m) => !m.elite && m.level <= level + 1))
    .sort((a, b) => distance(a, home) - distance(b, home))[0];
}

export const drops = (kind: string, item: string) => !!LOOT_TABLES[kind]?.entries.some((e) => !e.requires && e.items.includes(item));

/** Kan en bot klare questen selv: jagt, indsamling, besøg og beskeder i nærheden af dens hjem? */
export function questFits(q: QuestDef, level: number, home: Point): boolean {
  const npcNear = (id: string) => {
    const n = NPCS[id];
    return !!n && npcZone(n) === BOT_ZONE && distance(n, home) < REACH;
  };
  if (!npcNear(q.giver) || q.objectives.length === 0) return false;
  return q.objectives.every((o) => {
    if (o.type === "kill") return !!campWith((k) => k === o.monster, level, home);
    if (o.type === "collect") return !!campWith((k) => drops(k, o.item), level, home);
    if (o.type === "talk") return npcNear(o.npc);
    return o.type === "visit" && o.zone === BOT_ZONE && distance(o, home) < REACH;
  });
}

/** Quests, en figur på dette niveau har nået: dem, der er to niveauer under, og alt, de bygger på. */
export function questsBehind(level: number): string[] {
  const done = new Set<string>();
  const add = (id: string) => {
    const q = QUESTS[id];
    if (!q || done.has(id)) return;
    done.add(id);
    if (q.requires) add(q.requires);
  };
  for (const q of Object.values(QUESTS)) if (q.level <= level - 2 && NPCS[q.giver] && npcZone(NPCS[q.giver]!) === BOT_ZONE) add(q.id);
  return [...done];
}

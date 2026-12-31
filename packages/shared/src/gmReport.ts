/**
 * Spilmesterens rapport: det, kontoer med GM-rettigheder ser på skærmen "Spilmesteren" (tasten G).
 * Rapporten samler verdensdagbogen, husenes tilstand, hvad AI'en har skabt (med stednavne) og et kort
 * over, hvor det står. Den bygges på serveren og sendes kun til GM-konti.
 */
import type { GmBatch } from "./generated";
import { coinText, questCoins } from "./coins";
import { questXp } from "./combat/stats";
import { ITEMS } from "./items/items";
import { QUESTS, objectiveLabel } from "./npc/quests";
import { FACTIONS } from "./factions";
import { describeTweak } from "./tweaks";
import type { NoteKind } from "./story";
import type { HouseId, WarPhase, WorldCounters, WorldLogEntry } from "./houses";
import { ZONES, isZoneId, type ZoneId } from "./world/zones";

/** Et sted et skabt monster står, med et navn spillere kan finde det på. */
export interface GmPlace {
  /** Rækkens id (= monsterets art). */
  id: string;
  name: string;
  level: number;
  zone: ZoneId;
  zoneName: string;
  x: number;
  z: number;
  /** Fx "ved Gravhøjen" eller "14 m nordvest for Østlejren". */
  place: string;
  /** Hvor mange monstre pladsen holder. */
  count: number;
}

export interface GmNoteView {
  text: string;
  kind: NoteKind;
  /** Dage til noten udløber (negativ = overskredet), eller null. */
  daysLeft: number | null;
}

export interface GmArcView {
  id: string;
  title: string;
  chapter: number;
  chapters: number;
  summary: string;
  next: string;
  done: boolean;
}

/** Det spilmesteren ser af spillerne: kun tal og steder, aldrig navne. */
export interface GmPlayersView {
  online: number;
  byZone: Array<{ zone: string; count: number; avgLevel: number }>;
  levelBands: Record<string, number>;
  nearCreated: Array<{ what: string; players: number }>;
  deaths: Array<{ place: string; count: number }>;
  questsDone: Array<{ quest: string; count: number }>;
}

/** En handling fra G-skærmen. `n` er kaldets id, eller nummeret i listen over noter/buer. */
export interface GmCommand {
  action: "undo" | "note" | "arc";
  n: number;
}

/** Ét kald til spilmesteren, i en form der er let at vise. */
export interface GmRunView {
  id: number;
  /** Tidspunkt (ms siden 1970). */
  at: number;
  /** "timer" eller "manual:<konto>". */
  reason: string;
  news: string[];
  /** Den huskeliste kaldet satte (udeladt, hvis kaldet ikke ændrede den). */
  notes?: string[];
  arcs?: string[];
  /** Hvad spilmesteren forventer at gøre i de næste kald. */
  forecast?: string;
  /** Hvem kaldet var til, fx "Dalen niv. 5-8". */
  focus?: string[];
  /** Er kaldet fortrudt? */
  undone?: boolean;
  relations: Array<{ a: HouseId; b: HouseId; delta: number }>;
  monsters: Array<{ name: string; level: number; place: string }>;
  items: Array<{ name: string; level: number; rarity: string }>;
  quests: Array<{ name: string; giver: string; reward?: string; after?: string; goals?: string[] }>;
  events: Array<{ name: string; minutes: number; place: string }>;
  places: Array<{ name: string; place: string }>;
  npcs: Array<{ name: string; title: string; place: string }>;
  /** Justeringer som tekst. */
  tweaks: string[];
}

/** En begivenhed, der kører nu, til GM-skærmen. */
export interface GmEventView {
  id: string;
  name: string;
  description: string;
  zone: ZoneId;
  x: number;
  z: number;
  /** Fx "Lindevang: ved Gravhøjen". */
  place: string;
  startsAt: number;
  endsAt: number;
  xpBonus: number;
  goldBonus: number;
  /** Fx "3× Skeletkriger", eller tom. */
  wave: string;
}

/** Et sted spilmesteren har skabt, til GM-skærmen. */
export interface GmLandmarkView {
  id: string;
  name: string;
  kind: string;
  zone: ZoneId;
  x: number;
  z: number;
  place: string;
  description: string;
}

/** En NPC spilmesteren har skabt, til GM-skærmen. */
export interface GmNpcView {
  id: string;
  name: string;
  title: string;
  zone: ZoneId;
  x: number;
  z: number;
  place: string;
}

export interface GmReport {
  session: number;
  label: string;
  phase: WarPhase;
  relations: Record<string, number>;
  strength: Record<HouseId, number>;
  counters: WorldCounters;
  /** Hele verdensdagbogen, nyeste sidst. */
  log: WorldLogEntry[];
  /** Kald i den aktive session, nyeste først. */
  runs: GmRunView[];
  /** Alle skabte monsterpladser i den aktive session. */
  places: GmPlace[];
  /** Spilmesterens egen huskeliste (planer og historier). */
  notes: GmNoteView[];
  /** Fortællebuer (kørende først). */
  arcs: GmArcView[];
  /** Hvor mange ting spilmesteren har skabt det seneste døgn, og loftet. */
  budget: { used: number; cap: number };
  /** Hvad spillerne har gjort siden sidste kald (til skærmen; samme tal som spilmesteren ser). */
  players: GmPlayersView;
  /** Begivenheder, der kører nu. */
  events: GmEventView[];
  /** Skabte steder og NPC'er i den aktive session. */
  landmarks: GmLandmarkView[];
  npcs: GmNpcView[];
  /** Næste automatiske kald (ms siden 1970), eller 0 hvis timeren er slået fra. */
  nextAt: number;
}

const CAMP_NAMES: Record<string, string> = {
  // Øst er -x (se compass.ts), så lejren med id "vest" (x -50) ligger i øst, og omvendt.
  nord: "Nordlejren",
  vest: "Østlejren",
  syd: "Sydlejren",
  øst: "Vestlejren",
  gravhøj: "Gravhøjen",
  // Dalen (6.139).
  kaalmarken: "Kålmarken", soendergaards_lade: "Søndergårds lade", broedmarken: "den pløjede mark",
  krage_pers_baal: "Krage-Pers bål", kirkegaarden_oest: "Floddals kirkegård", kirkegaarden_vest: "Floddals kirkegård", bjoerneskoven: "Bjørneskoven",
  noekkens_bred: "Nøkkens bred", soebredden: "Skovsøens bred", klosterets_kirkegaard: "Klosterets kirkegård", klostergaarden: "Klostergården",
  // Jernborgen (6.155).
  ork_grashk: "Grashks tingplads", ork_vorgul: "Vorguls lejr", fort_vagten: "Jernborgens hovedport", fort_ydergaarden: "Jernborgens ydergård", fort_drugga: "Jernborgens smedje", fort_skygga: "Jernborgens sejdhus",
};

/** Har lejren et rigtigt navn, eller siger id'et det samme? */
export const hasCampName = (id: string) => id in CAMP_NAMES;
/** Lejrens navn: kendte navne, ellers id'et med stort begyndelsesbogstav. */
export function campName(id: string): string {
  const known = CAMP_NAMES[id];
  if (known) return known;
  const text = id.replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Verdenshjørnet fra (0,0) mod (dx,dz). I verden er +z nord og -x øst. */
export function compass(dx: number, dz: number): string {
  const names = ["øst", "nordøst", "nord", "nordvest", "vest", "sydvest", "syd", "sydøst"];
  const angle = Math.atan2(dz, -dx);
  return names[(Math.round(angle / (Math.PI / 4)) + 8) % 8]!;
}

/** Et sted beskrevet ud fra den nærmeste lejr i zonen: "ved Gravhøjen" eller "14 m nordvest for Vestlejren". */
export function placeName(zone: ZoneId, x: number, z: number): string {
  let best: { id: string; d: number; r: number; dx: number; dz: number } | null = null;
  for (const c of ZONES[zone].camps) {
    const dx = x - c.x;
    const dz = z - c.z;
    const d = Math.hypot(dx, dz);
    if (!best || d < best.d) best = { id: c.id, d, r: c.radius, dx, dz };
  }
  if (!best) return `${Math.round(x)}, ${Math.round(z)}`;
  const name = campName(best.id);
  return best.d <= best.r + 4 ? `ved ${name}` : `${Math.round(best.d)} m ${compass(best.dx, best.dz)} for ${name}`;
}

/** Stedet med zonens navn foran, fx "Lindevang: ved Gravhøjen". */
export const fullPlaceName = (zone: ZoneId, x: number, z: number) => `${ZONES[zone].name}: ${placeName(zone, x, z)}`;

/** "valley:5" som "Dalen niv. 5-8". */
function focusText(key: unknown): string {
  const [zone = "", low] = String(key).split(":");
  return `${isZoneId(zone) ? ZONES[zone].name : zone} niv. ${low}-${Number(low) + 3}`;
}

/** Ét gemt kald (en `GmBatch` fra databasen) som visning. Tåler rod i gamle rækker. */
export function runView(id: number, at: number, reason: string, raw: unknown): GmRunView {
  const batch = (raw ?? {}) as Partial<GmBatch>;
  const content = batch.content;
  const spawns = content?.spawns ?? [];
  return {
    id,
    at,
    reason,
    news: Array.isArray(batch.news) ? batch.news.filter((n) => typeof n === "string") : [],
    ...(Array.isArray(batch.notes) ? { notes: batch.notes.filter((n) => n && typeof n.text === "string").map((n) => n.text) } : {}),
    ...(Array.isArray(batch.arcs) ? { arcs: batch.arcs.map((a) => `${a.title} (kapitel ${a.chapter}/${a.chapters})`) } : {}),
    ...(typeof batch.forecast === "string" && batch.forecast ? { forecast: batch.forecast } : {}),
    ...(Array.isArray(batch.focus) && batch.focus.length > 0 ? { focus: batch.focus.map(focusText) } : {}),
    ...(batch.undone ? { undone: true } : {}),
    relations: Array.isArray(batch.relations) ? batch.relations : [],
    monsters: (content?.monsters ?? []).map((m) => {
      const s = spawns.find((row) => row.id === m.kind);
      return { name: m.name, level: m.level, place: s && isZoneId(s.zone) ? fullPlaceName(s.zone, s.x, s.z) : "ukendt sted" };
    }),
    items: (content?.items ?? []).map((i) => ({ name: i.name, level: i.level, rarity: i.rarity })),
    quests: (content?.quests ?? []).map((q) => ({ name: q.name, giver: String(q.giver), goals: (q.objectives ?? []).map((o) => objectiveLabel(o)), reward: rewardText(q.rewards), ...(q.requires ? { after: QUESTS[q.requires]?.name ?? (content?.quests ?? []).find((o) => o.id === q.requires)?.name ?? q.requires } : {}) })),
    places: (content?.places ?? []).map((p) => ({ name: p.name, place: isZoneId(p.zone) ? fullPlaceName(p.zone, p.x, p.z) : "ukendt sted" })),
    npcs: (content?.npcs ?? []).map((n) => ({ name: n.name, title: n.title, place: fullPlaceName(isZoneId(n.zone ?? "start") ? (n.zone ?? "start") : "start", n.x, n.z) })),
    tweaks: (Array.isArray(batch.tweaks) ? batch.tweaks : []).map((t) => describeTweak(t)),
    events: (Array.isArray(batch.events) ? batch.events : []).map((e) => ({
      name: e.name,
      minutes: e.minutes,
      place: isZoneId(e.zone) ? fullPlaceName(e.zone, e.x, e.z) : "ukendt sted",
    })),
  };
}

/** Hvad en quest giver, som en kort tekst til G-skærmen. */
function rewardText(r: { xp?: number; gold?: number; items?: ReadonlyArray<{ id: string; n: number }>; choose?: readonly string[]; classItem?: Readonly<Record<string, string>>; factions?: Readonly<Record<string, number>>; houses?: Readonly<Record<string, number>> } | undefined): string {
  if (!r) return "";
  const name = (id: string) => ITEMS[id]?.name ?? id;
  const parts: string[] = [];
  if (r.xp) parts.push(`${questXp({ xp: r.xp })} erfaring`);
  if (r.gold) parts.push(coinText(questCoins({ gold: r.gold })));
  for (const s of r.items ?? []) parts.push(s.n > 1 ? `${s.n}× ${name(s.id)}` : name(s.id));
  if (r.choose?.length) parts.push(`vælg én: ${r.choose.map(name).join(" / ")}`);
  const byClass = Object.entries(r.classItem ?? {});
  if (byClass.length) parts.push(`pr. klasse: ${byClass.map(([m, id]) => `${m} ${name(id)}`).join(", ")}`);
  for (const [f, v] of Object.entries(r.factions ?? {})) if (v) parts.push(`${FACTIONS[f as keyof typeof FACTIONS]?.name ?? f} ${v > 0 ? "+" : ""}${v}`);
  for (const [h, v] of Object.entries(r.houses ?? {})) if (v) parts.push(`${h} ${v > 0 ? "+" : ""}${v}`);
  return parts.join(" · ");
}

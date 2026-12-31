/**
 * De fire overordnede huse og verdenstilstanden (v0.42).
 *
 * Husene er et lag oven på fraktionerne: en monstertype eller en NPC hører stadig til
 * en fraktion (factions.ts), men en fraktion kan også tilhøre et hus (HOUSE_OF_FACTION).
 * Krigen mellem husene er evig. Husenes indbyrdes forhold og styrke ligger i
 * WorldState, som er fælles for hele verden og hører til en session (se server/world).
 * Spillerne vælger ét hus ad gangen og har et omdømme hos alle fire (HouseData).
 */
import { SILVER } from "./coins";
import type { FactionId } from "./factions";
import { sanitizeEvents, type ActiveEvent, type EventPublic } from "./events";
import type { PlacePublic } from "./places";
import { emptyGoblinState, sanitizeGoblinState, type GoblinPublic, type GoblinState } from "./goblinPact";
import { parseNotes, sanitizeArcs, type StoryArc, type WorldNote } from "./story";
import { FACTIONS, MAX_STANDING, MIN_STANDING, standingLevel, type StandingLevel } from "./factions";

export type HouseId = "drageordenen" | "vampyrkulten" | "lysets_kamp" | "tyvenes_lav";

export interface HouseDef {
  id: HouseId;
  name: string;
  /** Kort beskrivelse i spillet. */
  description: string;
  /** Farve i brugerfladen. */
  color: string;
}

const LIST: HouseDef[] = [
  {
    id: "drageordenen",
    name: "Drageordenen",
    description: "Ridderne, der sværger troskab til dragens ild. De mener, at styrke er den eneste lov, der holder.",
    color: "#d9693a",
  },
  {
    id: "vampyrkulten",
    name: "Vampyrfyrstens kult",
    description: "Fyrstens tjenere og de døde, der rejser sig for ham. De lover evigt liv til dem, der knæler.",
    color: "#9a3fb0",
  },
  {
    id: "lysets_kamp",
    name: "Lysets kamp",
    description: "Præster og vogtere, der holder mørket tilbage med bøn og stål. De tilgiver sjældent.",
    color: "#e8d27a",
  },
  {
    id: "tyvenes_lav",
    name: "Tyvenes lav",
    description: "Skyggernes handlere. Lavet tjener ingen, men alle betaler dem, når det passer sig.",
    color: "#5aa07c",
  },
];

export const HOUSES: Readonly<Record<HouseId, HouseDef>> = Object.fromEntries(LIST.map((h) => [h.id, h])) as Record<HouseId, HouseDef>;
export const HOUSE_IDS = LIST.map((h) => h.id) as readonly HouseId[];

export const isHouseId = (v: unknown): v is HouseId => typeof v === "string" && Object.hasOwn(HOUSES, v);

/** Hvilke fraktioners medlemmer hører til et hus: drab på dem tæller i krigen og i omdømmet. */
export const HOUSE_OF_FACTION: Readonly<Partial<Record<FactionId, HouseId>>> = {
  kryptens_dode: "vampyrkulten",
  vampyrhoffet: "vampyrkulten",
  askefyrstens_horde: "drageordenen",
  hedevogterne: "lysets_kamp",
  fredlose: "tyvenes_lav",
};

/** Husenes udsendinge: NPC-id → hus. Hos dem slutter man sig til huset og får huskvests. */
export const HOUSE_ENVOYS: Readonly<Record<string, HouseId>> = {
  ser_vigdis: "drageordenen",
  mortimer: "vampyrkulten",
  serafine: "lysets_kamp",
  snerle: "tyvenes_lav",
};

// --- Verdenstilstand ---------------------------------------------------------------

/** Forholdet mellem to huse: -100 (dødelige fjender) til +100 (nære allierede). */
export const MIN_RELATION = -100;
export const MAX_RELATION = 100;
/** Under dette er husene fjender: drab på det ene hus' folk giver omdømme hos det andet. */
export const HOSTILE_BELOW = -50;

/** Husenes styrke (indflydelse i verden) holdes mellem disse grænser, så intet hus kan udslettes eller vinde. */
export const MIN_STRENGTH = 10;
export const MAX_STRENGTH = 90;
export const START_STRENGTH = 50;

export type WarPhase = "ceasefire" | "tension" | "open_war";

export const WAR_PHASE_NAMES: Record<WarPhase, string> = {
  ceasefire: "Våbenhvile",
  tension: "Spændt stilstand",
  open_war: "Åben krig",
};

/** Nøglen for et par huse (alfabetisk, så rækkefølgen er ligegyldig). */
export function relationKey(a: HouseId, b: HouseId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** Husenes forhold ved verdens begyndelse. Alle er fjender, men ikke lige meget. */
const START_RELATIONS: ReadonlyArray<readonly [HouseId, HouseId, number]> = [
  ["drageordenen", "vampyrkulten", -70],
  ["drageordenen", "lysets_kamp", -30],
  ["drageordenen", "tyvenes_lav", -50],
  ["vampyrkulten", "lysets_kamp", -90],
  ["vampyrkulten", "tyvenes_lav", -40],
  ["lysets_kamp", "tyvenes_lav", -60],
];

/** Tællere for alt, der er sket i verdenen, siden sessionen begyndte. */
export interface WorldCounters {
  quests: number;
  damage: number;
  healing: number;
  /** Drab på hvert hus' folk (og på alt andet under "other"). */
  kills: Record<HouseId | "other", number>;
}

/** En linje i verdensdagbogen: noget, der er sket (fra spilmesteren). */
export interface WorldLogEntry {
  /** Tidspunkt (ms siden 1970). */
  t: number;
  text: string;
}

export const WORLD_LOG_MAX = 30;
/** Spilmesterens egen huskeliste: planer og historier, den vil føre videre i senere kald. */
export { WORLD_NOTES_MAX, WORLD_NOTE_LENGTH } from "./story";

export interface WorldState {
  /** Husenes indbyrdes forhold (se relationKey). */
  relations: Record<string, number>;
  strength: Record<HouseId, number>;
  counters: WorldCounters;
  /** Verdensdagbogen, nyeste sidst (højst WORLD_LOG_MAX). */
  log: WorldLogEntry[];
  /** Spilmesterens huskeliste (højst WORLD_NOTES_MAX korte noter med type og evt. udløb). */
  notes: WorldNote[];
  /** Spilmesterens fortællebuer (se story.ts). */
  arcs: StoryArc[];
  /** Begivenheder, der kører (se events.ts). */
  events: ActiveEvent[];
  /** Goblinernes fælles trussel og pagt (goblinPact.ts). */
  goblins: GoblinState;
  /** Verdenens hemmelighed (0 = ikke trukket endnu): den bestemmer, hvor alkymiens virkninger ligger (6.163). Sendes aldrig til nogen. */
  secret: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const count = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);

export function emptyWorldState(): WorldState {
  const relations: Record<string, number> = {};
  for (const [a, b, v] of START_RELATIONS) relations[relationKey(a, b)] = v;
  return {
    relations,
    strength: Object.fromEntries(HOUSE_IDS.map((id) => [id, START_STRENGTH])) as Record<HouseId, number>,
    counters: {
      quests: 0,
      damage: 0,
      healing: 0,
      kills: Object.fromEntries([...HOUSE_IDS, "other"].map((id) => [id, 0])) as WorldCounters["kills"],
    },
    log: [],
    notes: [],
    arcs: [],
    events: [],
    goblins: emptyGoblinState(),
    secret: 0,
  };
}

/** Læser en gemt verdenstilstand og retter alt ugyldigt (manglende felter får startværdier). */
export function sanitizeWorldState(raw: unknown): WorldState {
  const out = emptyWorldState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const rel = r.relations as Record<string, unknown> | undefined;
  for (const a of HOUSE_IDS) {
    for (const b of HOUSE_IDS) {
      if (a >= b) continue;
      const v = rel?.[relationKey(a, b)];
      if (typeof v === "number" && Number.isFinite(v)) out.relations[relationKey(a, b)] = clamp(Math.round(v), MIN_RELATION, MAX_RELATION);
    }
  }
  const str = r.strength as Record<string, unknown> | undefined;
  for (const id of HOUSE_IDS) {
    const v = str?.[id];
    if (typeof v === "number" && Number.isFinite(v)) out.strength[id] = clamp(v, MIN_STRENGTH, MAX_STRENGTH);
  }
  const c = r.counters as Record<string, unknown> | undefined;
  if (c) {
    out.counters.quests = count(c.quests);
    out.counters.damage = count(c.damage);
    out.counters.healing = count(c.healing);
    const k = c.kills as Record<string, unknown> | undefined;
    for (const id of [...HOUSE_IDS, "other"] as const) out.counters.kills[id] = count(k?.[id]);
  }
  if (Array.isArray(r.log)) {
    for (const e of r.log.slice(-WORLD_LOG_MAX)) {
      const o = e as Record<string, unknown> | null;
      if (o && typeof o.text === "string" && typeof o.t === "number" && Number.isFinite(o.t)) out.log.push({ t: o.t, text: o.text.slice(0, 200) });
    }
  }
  out.arcs = sanitizeArcs(r.arcs);
  if (Array.isArray(r.notes)) {
    out.notes = parseNotes(r.notes);
  }
  out.events = sanitizeEvents(r.events);
  out.goblins = sanitizeGoblinState(r.goblins);
  out.secret = count(r.secret);
  return out;
}

/** Forholdet mellem to huse (et hus er altid allieret med sig selv). */
export function relationOf(state: WorldState, a: HouseId, b: HouseId): number {
  return a === b ? MAX_RELATION : (state.relations[relationKey(a, b)] ?? 0);
}

/** Husene, der er fjender af `house` lige nu. */
export function enemiesOf(state: WorldState, house: HouseId): HouseId[] {
  return HOUSE_IDS.filter((id) => id !== house && relationOf(state, house, id) < HOSTILE_BELOW);
}

/**
 * Er to fraktioners monstre i krig med hinanden? Det er de, når begge hører til hvert sit hus, og husenes
 * forhold er under HOSTILE_BELOW. Fraktioner uden hus (fx Lindevangs borgere) kæmper aldrig mod nogen.
 */
export function factionsAtWar(a: FactionId, b: FactionId, state: WorldState | null | undefined): boolean {
  if (a !== b && (FACTIONS[a].feuds?.includes(b) || FACTIONS[b].feuds?.includes(a))) return true;
  if (!state) return false;
  const ha = HOUSE_OF_FACTION[a];
  const hb = HOUSE_OF_FACTION[b];
  return !!ha && !!hb && ha !== hb && relationOf(state, ha, hb) < HOSTILE_BELOW;
}

/** Krigsfasen ud fra husenes gennemsnitlige forhold. */
export function warPhase(state: WorldState): WarPhase {
  let sum = 0;
  let n = 0;
  for (const a of HOUSE_IDS) {
    for (const b of HOUSE_IDS) {
      if (a < b) {
        sum += relationOf(state, a, b);
        n++;
      }
    }
  }
  const avg = sum / n;
  return avg > -25 ? "ceasefire" : avg > -55 ? "tension" : "open_war";
}

// --- Spillerens hus ----------------------------------------------------------------

/** Det der gemmes pr. figur: hvilket hus man tilhører lige nu, og omdømmet hos alle fire. */
export interface HouseData {
  /** Huset man tilhører, eller "" hvis man ikke har valgt. */
  house: HouseId | "";
  /** Omdømme hos hvert hus, i samme skala som fraktionernes anseelse. Nulstilles aldrig af en ny session. */
  rep: Record<HouseId, number>;
}

export function emptyHouseData(): HouseData {
  return { house: "", rep: Object.fromEntries(HOUSE_IDS.map((id) => [id, 0])) as Record<HouseId, number> };
}

export function sanitizeHouseData(raw: unknown): HouseData {
  const out = emptyHouseData();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  if (isHouseId(r.house)) out.house = r.house;
  const rep = r.rep as Record<string, unknown> | undefined;
  for (const id of HOUSE_IDS) {
    const v = rep?.[id];
    if (typeof v === "number" && Number.isFinite(v)) out.rep[id] = clamp(Math.round(v), MIN_STANDING, MAX_STANDING);
  }
  return out;
}

export const houseStandingLevel = (value: number): StandingLevel => standingLevel(value);

/** Ændrer omdømmet hos et hus; returnerer den nye værdi. */
export function shiftHouseRep(data: HouseData, id: HouseId, delta: number): number {
  data.rep[id] = clamp(Math.round(data.rep[id] + delta), MIN_STANDING, MAX_STANDING);
  return data.rep[id];
}

/** Hvor meget et drab flytter omdømmet (ganges for sjældne og elite-fjender, som i anseelsen). */
export const HOUSE_KILL_HIT = 10;

/**
 * Ændringer af omdømmet ved et drab på et medlem af `house`: forringet hos huset selv,
 * forbedret (halvt) hos de huse, der lige nu er dets fjender.
 */
export function houseKillHits(state: WorldState, house: HouseId, hit = HOUSE_KILL_HIT): Array<[HouseId, number]> {
  const out: Array<[HouseId, number]> = [[house, -hit]];
  for (const enemy of enemiesOf(state, house)) out.push([enemy, Math.max(1, Math.round(hit / 2))]);
  return out;
}

/** Hvad det koster at skifte hus (første valg er gratis): kobber efter niveau, og omdømmet hos det gamle hus falder. */
export const HOUSE_SWITCH_SILVER_PER_LEVEL = 20;
export const HOUSE_SWITCH_MIN_SILVER = 50;
export const HOUSE_SWITCH_REP_LOSS = 200;
export const houseSwitchCost = (level: number) => Math.max(HOUSE_SWITCH_MIN_SILVER, level * HOUSE_SWITCH_SILVER_PER_LEVEL) * SILVER;

// --- Til klienten ------------------------------------------------------------------

/** Sammendrag af verdenen, som klienten viser. */
export interface WorldSummary {
  /** Sessionens nummer og navn. */
  session: number;
  label: string;
  phase: WarPhase;
  relations: Record<string, number>;
  strength: Record<HouseId, number>;
  counters: WorldCounters;
  /** Verdensdagbogens seneste linjer, nyeste sidst. */
  log: WorldLogEntry[];
  /** Begivenheder, der kører nu. */
  events: EventPublic[];
  /** Steder spilmesteren har skabt (til kompasset). */
  places?: PlacePublic[];
  /** Goblinernes trussel mod Floddal. */
  goblins?: GoblinPublic;
}

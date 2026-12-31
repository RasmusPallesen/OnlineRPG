/**
 * Goblinernes fælles trussel (6.160). Barnas og Humbai er i krig, men de forhandler også. Alles handlinger flytter den
 * samme måler (0-100): drab på Barnas holder den nede, drab på Humbai driver de to sammen, og tiden arbejder for
 * goblinerne. Er måleren fuld, slutter de pagt. Så marcherer de mod Floddal, og orkerne og menneskene holder
 * våbenhvile, til pagten er brudt. Her er kun reglerne; serverens GoblinPact kører dem og siger det til spillerne.
 */
import { KOS_BELOW, type FactionId } from "./factions";
import type { MonsterDef } from "./combat/monsters";

export interface GoblinState {
  /** Truslen, når der ikke er nogen pagt (0-100). */
  threat: number;
  /** Pagtens styrke (100-0), eller null, når de to er i krig. */
  pact: number | null;
  /** Det trin, nyhederne sidst har fortalt om (0, 1 eller 2). */
  stage: 0 | 1 | 2;
  /** Hvor mange gange pagten er sluttet i denne session. */
  pacts: number;
}

export const THREAT_START = 20;
export const THREAT_MAX = 100;
/** Truslen falder hertil, når en pagt er brudt. */
export const THREAT_AFTER_PACT = 10;
/** Trinnene, hvor folk begynder at mærke det. Truslen skal STAGE_SLACK under, før trinnet er ovre igen. */
export const THREAT_STAGES = [40, 70] as const;
const STAGE_SLACK = 10;
/** Point pr. minut: truslen vokser kun, mens nogen kan gøre noget ved den; pagten slides altid. */
export const THREAT_PER_MINUTE = 0.5;
export const PACT_DECAY_PER_MINUTE = 0.5;
/** Så højt niveau skal en spiller i Dalen mindst have, før tiden arbejder for goblinerne. */
export const THREAT_MIN_LEVEL = 7;
/** Anseelsen hos Humbai (Venligt), som holder deres krigere fra én, også under pagten. */
export const PACT_FRIEND = 500;
/** Orker til og med dette niveau (ikke elite) holder våbenhvilen. Jernborgens folk har ikke hørt om den. */
export const TRUCE_MAX_LEVEL = 15;

const BARNAS: FactionId = "goblinerne";
const HUMBAI: FactionId = "humbai";
const ORCS: FactionId = "jernkaeberne";
const isGoblin = (f: FactionId) => f === BARNAS || f === HUMBAI;
const clamp = (v: number) => Math.min(THREAT_MAX, Math.max(0, v));

type Who = Pick<MonsterDef, "faction" | "level" | "elite">;
/** Den del af verdenstilstanden, reglerne bruger. Uden den (tests) er der ingen pagt. */
type World = { goblins?: GoblinState } | null | undefined;

export const emptyGoblinState = (): GoblinState => ({ threat: THREAT_START, pact: null, stage: 0, pacts: 0 });

export function sanitizeGoblinState(raw: unknown): GoblinState {
  const out = emptyGoblinState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const r = raw as Record<string, unknown>;
  const num = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
  if (num(r.threat)) out.threat = clamp(r.threat);
  if (num(r.pact) && r.pact > 0) out.pact = clamp(r.pact);
  if (r.stage === 1 || r.stage === 2) out.stage = r.stage;
  if (num(r.pacts) && r.pacts >= 0) out.pacts = Math.floor(r.pacts);
  return out;
}

/** Er de to fra hver sin goblinklan? */
export const clansFight = (a: Pick<MonsterDef, "faction">, b: Pick<MonsterDef, "faction">): boolean => isGoblin(a.faction) && isGoblin(b.faction) && a.faction !== b.faction;

const CRIES: Readonly<Record<"goblinerne" | "humbai", readonly string[]>> = {
  goblinerne: ["Blåskind! Tag dem!", "Forrædere! Det koster dobbelt!", "Barnas vil have jeres sko!", "Der er Humbai! Hvem skylder dem penge? Ingen!", "Hjem med jer! Eller lad være, vi slår bare!"],
  humbai: ["Vi gik selv! Nu går I!", "Tæl jeres fingre, tolder!", "For øjet!", "Ikke én mønt mere til Barnas!", "Jeg ser dig, Barnas-snude!"],
};
/** Det, en goblin råber, når den går løs på den anden klan; `roll` er 0-1. */
export const clanCry = (m: Pick<MonsterDef, "faction">, roll: number): string => {
  const list = CRIES[m.faction === HUMBAI ? "humbai" : "goblinerne"];
  return list[Math.min(list.length - 1, Math.floor(roll * list.length))]!;
};

export const pactActive = (world: World): boolean => (world?.goblins?.pact ?? null) !== null;
export const inTruce = (m: Who, world: World): boolean => m.faction === ORCS && !m.elite && m.level <= TRUCE_MAX_LEVEL && pactActive(world);

/**
 * Hvad goblinernes strid betyder for to monstre: true (de slås), false (de lader hinanden være) eller null (de
 * almindelige regler gælder). `base` er den anden fraktions startanseelse: over KOS_BELOW er det folk.
 */
export function goblinWar(a: Who, b: Who, world: World, peopleOf: (f: FactionId) => boolean): boolean | null {
  const pact = pactActive(world);
  if (isGoblin(a.faction) && isGoblin(b.faction)) return a.faction !== b.faction && !pact;
  if (!pact) return null;
  if ((a.faction === ORCS && isGoblin(b.faction)) || (b.faction === ORCS && isGoblin(a.faction))) return true;
  if ((inTruce(a, world) && peopleOf(b.faction)) || (inTruce(b, world) && peopleOf(a.faction))) return false;
  return null;
}

/** Angriber monstret spilleren på syne under pagten? null: anseelsen afgør det som ellers. */
export function pactHostility(m: Who & Pick<MonsterDef, "traits">, standing: number, world: World): boolean | null {
  if (!pactActive(world)) return null;
  if (inTruce(m, world)) return false;
  if (m.faction === HUMBAI && !m.traits?.guard) return standing < PACT_FRIEND;
  return null;
}

/** Ville monstret gå til angreb på en spiller med denne anseelse? */
export const attacksOnSight = (m: Who & Pick<MonsterDef, "traits">, standing: number, world: World): boolean => pactHostility(m, standing, world) ?? standing < KOS_BELOW;

/** Point, et drab flytter truslen (uden pagt) eller pagten (med). 0: det rører den ikke. */
export function killShift(m: Who, pact: boolean): number {
  if (pact) {
    if (isGoblin(m.faction)) return m.elite ? (m.level >= 13 ? -20 : -10) : -1;
    // Hver ork, der falder under våbenhvilen, gør den sværere at holde.
    return m.faction === ORCS && !m.elite && m.level <= TRUCE_MAX_LEVEL ? 2 : 0;
  }
  if (m.faction === BARNAS) return m.elite ? -6 : m.level < 8 ? -0.2 : -0.5;
  return m.faction === HUMBAI ? (m.elite ? 8 : 1) : 0;
}

/** Quests, der flytter måleren for alle, ud over de drab, de kræver. */
export const QUEST_SHIFT: Readonly<Record<string, number>> = {
  goblin_bommen: -3, goblin_skilling: -4, goblin_tyvene: -3, goblin_tilliden: -4, goblin_fanerne: -5, goblin_heksene: -8, goblin_barnas: -10, goblin_alliancen: -6,
};

/** Det, der netop skete med måleren, så det kan fortælles. */
export type GoblinNews = "stage1" | "stage2" | "calm" | "pact" | "broken";

/** Flytter måleren (eller pagten) og svarer, hvad der skete. Retter `s` på stedet. */
export function shiftGoblins(s: GoblinState, points: number): GoblinNews | null {
  if (s.pact !== null) {
    s.pact = clamp(s.pact + points);
    if (s.pact > 0) return null;
    s.pact = null;
    s.threat = THREAT_AFTER_PACT;
    s.stage = 0;
    return "broken";
  }
  s.threat = clamp(s.threat + points);
  if (s.threat >= THREAT_MAX) {
    s.pact = THREAT_MAX;
    s.stage = 2;
    s.pacts++;
    return "pact";
  }
  const [one, two] = THREAT_STAGES;
  if (s.stage < 2 && s.threat >= two) {
    s.stage = 2;
    return "stage2";
  }
  if (s.stage < 1 && s.threat >= one) {
    s.stage = 1;
    return "stage1";
  }
  if (s.stage === 2 && s.threat < two - STAGE_SLACK) s.stage = 1;
  if (s.stage === 1 && s.threat < one - STAGE_SLACK) {
    s.stage = 0;
    return "calm";
  }
  return null;
}

export const GOBLIN_NEWS: Readonly<Record<GoblinNews, string>> = {
  stage1: "En kusk på handelsvejen så to faner ved det samme bål: Barnas' åbne hånd og Humbais lukkede øje. Goblinerne taler sammen.",
  stage2: "Der går bud mellem Barnasborg og Humbai hver nat nu. Toke Vejmester har talt dem. Bliver de to enige, står Floddal alene.",
  calm: "Goblinerne er blevet uvenner igen. Der er slagsmål i grænselandet, og budbringerne er holdt op med at gå.",
  pact: "GOBLINPAGTEN ER SLUTTET! Barnas og Humbai marcherer sammen mod Floddal. Fra Jernkæbeklanen kommer et bud, ingen havde ventet: våbenhvile, til goblinerne er slået.",
  broken: "Goblinpagten er brudt! Barnas og Humbai skændes om, hvis skyld det var. Orkerne går hjem uden at sige farvel, og våbenhvilen er forbi.",
};

/** Det, klienten viser (uden de interne tællere). */
export interface GoblinPublic {
  threat: number;
  pact: number | null;
  stage: 0 | 1 | 2;
}
export const publicGoblins = (s: GoblinState): GoblinPublic => ({ threat: Math.round(s.threat), pact: s.pact === null ? null : Math.max(1, Math.round(s.pact)), stage: s.stage });

/** En linje om, hvordan det står til. */
export function goblinMood(s: GoblinPublic): string {
  if (s.pact !== null) return "Barnas og Humbai står sammen og marcherer mod Floddal. Orker og mennesker holder våbenhvile. Hver faldne goblin slider på pagten.";
  if (s.stage === 2) return "De to fraktioner er næsten enige. Slå til mod Barnas, og lad Humbai være, ellers slutter de pagt.";
  if (s.stage === 1) return "Der går bud mellem Barnas og Humbai. De slås stadig, men de taler også sammen.";
  return "Barnas og Humbai er i krig med hinanden. Så længe de er det, har Floddal fred til at sove.";
}

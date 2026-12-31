import { randomInt } from "node:crypto";
import {
  HOUSE_IDS,
  MAX_RELATION,
  MIN_RELATION,
  WORLD_LOG_MAX,
  EVENT_MAX_ACTIVE,
  eventModifiers,
  PLACES,
  publicEvents,
  relationKey,
  MAX_STRENGTH,
  MIN_STRENGTH,
  enemiesOf,
  sanitizeWorldState,
  mergeArcs,
  pruneNotes,
  sameNotes,
  fullPlaceName,
  isZoneId,
  QUESTS,
  type ArcUpdate,
  type StoryArc,
  type WorldNote,
  warPhase,
  type ActiveEvent,
  type HouseId,
  type WorldEvent,
  type WorldState,
  type WorldSummary,
  GOBLIN_NEWS,
  PACT_EVENT_PREFIX,
  PACT_DECAY_PER_MINUTE,
  QUEST_SHIFT,
  crowdFactor,
  THREAT_MAX,
  THREAT_MIN_LEVEL,
  THREAT_PER_MINUTE,
  emptyGenerated,
  killShift,
  publicGoblins,
  shiftGoblins,
  type MonsterDef,
} from "@onlinerpg/shared";
import type { Store, WorldSessionRecord } from "../data/store";
import { emitGmApplied, emitGmEventEnded, emitNotableKill, onlineSnapshot, type PlayerSpot } from "./gmBus";
import type { WorldTally } from "./worldTally";

/** Hvor tit tilstanden gemmes (ms), når den er ændret. */
const SAVE_EVERY_MS = 30_000;

/** Hvor meget et drab flytter husenes styrke (point af 100). */
const KILL_STRENGTH_HIT = 0.05;

/** Så længe tæller en spiller med i goblinernes strid efter sit seneste drab (ms). */
const HUNTER_MS = 10 * 60_000;

/** Verdenstilstanden for den aktive session: tæller, hvad spillerne udretter, og gemmer det jævnligt. */
export class WorldService implements WorldTally {
  private dirty = false;
  private timer: NodeJS.Timeout | null = null;
  private version = 0;

  constructor(
    private readonly store: Store,
    readonly session: WorldSessionRecord,
    readonly state: WorldState,
  ) {}

  /** Indlæser sessionens tilstand (eller en ny, tom). */
  static async open(store: Store, session: WorldSessionRecord): Promise<WorldService> {
    const state = sanitizeWorldState(await store.loadWorldState(session.id));
    const service = new WorldService(store, session, state);
    // Hver verden trækker sin egen hemmelighed én gang; den må ikke kunne læses i den offentlige kode (6.163).
    if (!state.secret) {
      state.secret = randomInt(1, 2 ** 31);
      service.dirty = true;
      await service.flush();
    }
    return service;
  }

  start() {
    this.timer = setInterval(() => {
      this.tick();
      this.goblinTime(SAVE_EVERY_MS / 60_000, onlineSnapshot().players);
      void this.flush().catch((e) => console.error("[verden] kunne ikke gemme:", e));
    }, SAVE_EVERY_MS);
    this.timer.unref();
  }

  async stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.flush();
  }

  async flush() {
    if (!this.dirty) return;
    this.dirty = false;
    await this.store.saveWorldState(this.session.id, this.state);
  }

  /** Stiger, når noget ændres, så rummene kan se, om de skal sende en ny oversigt. */
  get revision() {
    return this.version;
  }

  private touch() {
    this.dirty = true;
    this.version++;
  }

  /** Det spillerne har gjort siden spilmesteren sidst så det (kun i hukommelsen, ingen navne). */
  private deaths = new Map<string, number>();
  private questsDone = new Map<string, number>();

  quest(id?: string) {
    this.state.counters.quests++;
    if (id) this.questsDone.set(id, (this.questsDone.get(id) ?? 0) + 1);
    this.touch();
    if (id && QUEST_SHIFT[id]) this.moveGoblins(QUEST_SHIFT[id]! / crowdFactor(this.goblinHunters()));
  }

  // --- Goblinernes fælles trussel (6.160, reglerne står i goblinPact.ts) ---

  /** Hvem der har fældet nogen, det rykker ved, og hvornår (kun i hukommelsen). */
  private hunters = new Map<string, number>();

  /** Hvor mange der har været med i striden de seneste HUNTER_MS. */
  private goblinHunters(now = Date.now()): number {
    for (const [id, at] of this.hunters) if (now - at > HUNTER_MS) this.hunters.delete(id);
    return this.hunters.size;
  }

  /** Jo flere der er med i striden, jo mindre flytter hvert drab, så pagten ikke afgøres på få minutter (6.170). */
  goblinKill(def: MonsterDef, killers: readonly string[] = [], now = Date.now()) {
    const shift = killShift(def, this.state.goblins.pact !== null);
    if (shift === 0) return;
    for (const id of killers) this.hunters.set(id, now);
    this.moveGoblins(shift / crowdFactor(this.goblinHunters(now)));
  }

  /** Tiden: truslen vokser, mens nogen i Dalen kan gøre noget ved den, og pagten slides altid. */
  goblinTime(minutes: number, players: readonly PlayerSpot[]) {
    if (this.state.goblins.pact !== null) this.moveGoblins(-PACT_DECAY_PER_MINUTE * minutes);
    else if (players.some((p) => p.zone === "valley" && p.level >= THREAT_MIN_LEVEL)) this.moveGoblins(THREAT_PER_MINUTE * minutes);
  }

  /** Administratorens: sæt truslen, eller slut og bryd pagten. */
  setGoblins(to: number | "start" | "end") {
    const g = this.state.goblins;
    if (to === "start") {
      if (g.pact === null) this.moveGoblins(THREAT_MAX);
    } else if (to === "end") {
      if (g.pact !== null) this.moveGoblins(-THREAT_MAX);
    } else this.moveGoblins(to - (g.pact ?? g.threat));
  }

  private moveGoblins(points: number) {
    if (points === 0) return;
    const happened = shiftGoblins(this.state.goblins, points);
    this.touch();
    if (!happened) return;
    const news = GOBLIN_NEWS[happened];
    this.addLog(news);
    emitGmApplied({ news: [news], content: emptyGenerated() });
    // Pagten er brudt: de, der marcherede mod byen, går hjem.
    if (happened === "broken") for (const e of this.activeEvents()) if (e.id.startsWith(PACT_EVENT_PREFIX)) this.endEvent(e.id);
  }

  death(zone: string, x: number, z: number) {
    const place = isZoneId(zone) ? fullPlaceName(zone, x, z) : zone;
    this.deaths.set(place, (this.deaths.get(place) ?? 0) + 1);
  }

  /** Dødsfald og færdige quests siden sidst; nulstiller tællingen. */
  takeInsight(): { deaths: Array<{ place: string; count: number }>; questsDone: Array<{ quest: string; count: number }> } {
    const top = <T>(m: Map<string, number>, key: (k: string) => T, n: number) =>
      [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, count]) => ({ ...key(k) as object, count }));
    const out = {
      deaths: top(this.deaths, (place) => ({ place }), 6) as Array<{ place: string; count: number }>,
      questsDone: top(this.questsDone, (id) => ({ quest: QUESTS[id]?.name ?? id }), 8) as Array<{ quest: string; count: number }>,
    };
    this.deaths.clear();
    this.questsDone.clear();
    return out;
  }

  /** Vigtige drab den seneste tid (kun i hukommelsen); spilmesteren ser dem i hvert kald. */
  private notable: Array<{ text: string; at: number }> = [];

  notableKill(name: string, zone: string, x: number, z: number, killers: number, own = false) {
    const place = isZoneId(zone) ? fullPlaceName(zone, x, z) : zone;
    const text = `${name} blev nedkæmpet (${place}) af ${killers > 1 ? `${killers} spillere` : "en spiller"}.`;
    this.addLog(text);
    this.notable.push({ text, at: Date.now() });
    if (this.notable.length > 10) this.notable.shift();
    emitNotableKill(name, own);
  }

  recentNotableKills(now = Date.now(), withinMs = 6 * 3600_000): Array<{ text: string; minutesAgo: number }> {
    return this.notable.filter((n) => now - n.at <= withinMs).slice(-6).map((n) => ({ text: n.text, minutesAgo: Math.round((now - n.at) / 60_000) }));
  }

  damage(amount: number) {
    if (amount <= 0) return;
    this.state.counters.damage += Math.round(amount);
    this.touch();
  }

  healing(amount: number) {
    if (amount <= 0) return;
    this.state.counters.healing += Math.round(amount);
    this.touch();
  }

  kill(house: HouseId | null) {
    this.state.counters.kills[house ?? "other"]++;
    if (house) {
      const s = this.state.strength;
      s[house] = Math.max(MIN_STRENGTH, s[house] - KILL_STRENGTH_HIT);
      for (const enemy of enemiesOf(this.state, house)) s[enemy] = Math.min(MAX_STRENGTH, s[enemy] + KILL_STRENGTH_HIT / 2);
    }
    this.touch();
  }

  /** Skriver i verdensdagbogen. */
  addLog(text: string) {
    this.state.log.push({ t: Date.now(), text });
    while (this.state.log.length > WORLD_LOG_MAX) this.state.log.shift();
    this.touch();
  }

  /** Flytter husenes forhold (spilmesterens), begrænset til -100…+100. */
  shiftRelation(a: HouseId, b: HouseId, delta: number) {
    const key = relationKey(a, b);
    const before = this.state.relations[key] ?? 0;
    this.state.relations[key] = Math.min(MAX_RELATION, Math.max(MIN_RELATION, before + delta));
    this.touch();
  }

  /** Begivenhederne, der kører nu. */
  activeEvents(now = Date.now()): ActiveEvent[] {
    return this.state.events.filter((e) => now < e.endsAt);
  }

  /** Om der er plads til en begivenhed mere. */
  canStartEvent(now = Date.now()): boolean {
    return this.activeEvents(now).length < EVENT_MAX_ACTIVE;
  }

  /** Sætter en begivenhed i gang nu og skriver den i dagbogen. */
  startEvent(event: WorldEvent, now = Date.now()): ActiveEvent {
    const active: ActiveEvent = { ...event, startsAt: now, endsAt: now + event.minutes * 60_000 };
    this.state.events.push(active);
    if (event.routine) this.touch();
    else this.addLog(event.startNews);
    return active;
  }

  /** Afslutter begivenheder, hvis tid er gået: dagbog og besked til zonerne. Kaldes jævnligt. */
  tick(now = Date.now()): ActiveEvent[] {
    const ended = this.state.events.filter((e) => now >= e.endsAt);
    if (ended.length === 0) return [];
    this.state.events = this.state.events.filter((e) => now < e.endsAt);
    for (const e of ended) {
      if (e.routine) this.touch();
      else this.addLog(e.endNews);
      emitGmEventEnded(e);
    }
    return ended;
  }

  modifiers(zone: string) {
    return eventModifiers(this.state.events, zone, Date.now());
  }

  /** Spilmesterens huskeliste. */
  get notes(): readonly WorldNote[] {
    return this.state.notes;
  }

  /** Erstatter spilmesterens huskeliste. Returnerer om den blev ændret. */
  setNotes(notes: WorldNote[]): boolean {
    if (sameNotes(notes, this.state.notes)) return false;
    this.state.notes = notes.slice();
    this.touch();
    return true;
  }

  /** Fjerner noter, hvis tid er gået (løfter bliver liggende). Returnerer hvor mange. */
  pruneNotes(now = Date.now()): number {
    const kept = pruneNotes(this.state.notes, now);
    const removed = this.state.notes.length - kept.length;
    if (removed > 0) {
      this.state.notes = kept;
      this.touch();
    }
    return removed;
  }

  deleteNote(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.state.notes.length) return false;
    this.state.notes.splice(index, 1);
    this.touch();
    return true;
  }

  get arcs(): readonly StoryArc[] {
    return this.state.arcs;
  }

  /** Starter eller fører fortællebuer videre. Returnerer en linje pr. ændring. */
  applyArcs(updates: readonly ArcUpdate[], warn: (m: string) => void = () => {}, now = Date.now()): string[] {
    if (updates.length === 0) return [];
    const { arcs, lines } = mergeArcs(this.state.arcs, updates, now, warn);
    this.state.arcs = arcs;
    for (const l of lines) this.addLog(l);
    this.touch();
    return lines;
  }

  deleteArc(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= this.state.arcs.length) return false;
    this.state.arcs.splice(index, 1);
    this.touch();
    return true;
  }

  /** Afslutter en kørende begivenhed med det samme (når kaldet, der startede den, fortrydes). */
  endEvent(id: string): ActiveEvent | null {
    const e = this.state.events.find((x) => x.id === id);
    if (!e) return null;
    this.state.events = this.state.events.filter((x) => x.id !== id);
    this.touch();
    emitGmEventEnded(e);
    return e;
  }

  /** Hele verdensdagbogen (nyeste sidst). */
  fullLog() {
    return this.state.log.slice();
  }

  summary(): WorldSummary {
    return {
      session: this.session.id,
      label: this.session.label,
      phase: warPhase(this.state),
      relations: { ...this.state.relations },
      strength: Object.fromEntries(HOUSE_IDS.map((id) => [id, Math.round(this.state.strength[id] * 10) / 10])) as WorldSummary["strength"],
      counters: structuredClone(this.state.counters),
      log: this.state.log.slice(-8),
      events: publicEvents(this.state.events, Date.now()),
      places: Object.values(PLACES),
      goblins: publicGoblins(this.state.goblins),
    };
  }
}

export type SessionChoice = "continue" | "new" | number;

/** Læser valget fra WORLD_SESSION: "continue" (standard), "new" eller et sessionsnummer. */
export function parseSessionChoice(raw: string | undefined): SessionChoice {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "new" || v === "ny") return "new";
  if (/^\d+$/.test(v)) return Number(v);
  return "continue";
}

/**
 * Vælger sessionen ved serverstart. "continue" tager den nyeste (eller opretter den første),
 * "new" opretter en ny, og et tal åbner netop den session.
 */
export async function chooseWorldSession(store: Store, choice: SessionChoice): Promise<WorldSessionRecord> {
  const sessions = await store.listWorldSessions();
  const newest = sessions[0];
  if (typeof choice === "number") {
    const found = sessions.find((s) => s.id === choice);
    if (!found) throw new Error(`WORLD_SESSION=${choice}: sessionen findes ikke (der findes ${sessions.map((s) => s.id).join(", ") || "ingen"})`);
    return found;
  }
  if (choice === "continue" && newest) return newest;
  return store.createWorldSession(`Session ${sessions.length + 1}`);
}

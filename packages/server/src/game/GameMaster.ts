import {
  HOUSES,
  HOUSE_IDS,
  ITEMS, isArsenalItem, isArmorVersion,
  MONSTERS,
  questKind,
  NPCS,
  SPAWNS,
  GM_FACTIONS,
  GM_MAX_ITEMS,
  GM_MAX_RELICS,
  GM_MAX_CHAIN,
  QUESTS,
  GM_MAX_QUEST_FACTION,
  GM_REWARD_LEVEL_SLACK,
  GM_MAX_LEVEL,
  GM_MAX_MONSTERS,
  GM_MAX_NEWS,
  GM_MAX_QUESTS,
  GM_MAX_RELATIONS,
  GM_MAX_EVENTS,
  EVENT_MAX_ACTIVE,
  EVENT_MAX_BONUS,
  EVENT_MAX_MINUTES,
  EVENT_MIN_MINUTES,
  EVENT_MAX_WAVE,
  WORLD_NOTES_MAX,
  WORLD_NOTE_LENGTH,
  NOTE_KINDS,
  NOTE_MAX_DAYS,
  NOTE_KIND_NAMES,
  ARC_MAX_ACTIVE,
  ARC_MAX_CHAPTERS,
  GM_MAX_ARCS,
  noteDaysLeft,
  noteOverdue,
  unregisterGenerated,
  ZONES,
  GM_MAX_RELATION_STEP,
  buildGmBatch,
  GM_WEATHER_MAX_MINUTES,
  GM_WEATHER_MIN_MINUTES,
  WEATHER_IDS,
  WEATHER_NAMES,
  applyTweaks,
  buildTweaks,
  describeTweak,
  sanitizePlaces,
  PLACES,
  LOOT_TABLES,
  DEFAULT_GATES,
  VILLAGE,
  campName,
  hasCampName,
  insideFort,
  clockText,
  dayName,
  dateText,
  moonPhase,
  phaseOf,
  worldDays,
  daylightAt,
  seasonOf,
  solarPhase,
  untilSun,
  DAY_LENGTH_S,
  PLACE_KIND_NAMES,
  GM_MAX_PLACES,
  GM_NPC_SHOP_MAX,
  PLACE_KINDS,
  GM_MAX_NPCS,
  GM_MAX_TWEAKS,
  factionsAtWar,
  FACTION_IDS,
  STANDING_FACTIONS,
  FACTIONS,
  crossCheck,
  fullPlaceName,
  isZoneId,
  runView,
  type GmPlace,
  type GmReport,
  type GmPlayersView,
  emptyGenerated,
  mergeGenerated,
  registerGenerated,
  registerGeneratedItems,
  sanitizeGeneratedItems,
  type ActiveEvent,
  type WorldEvent,
  type WorldState,
  type GeneratedContent,
  type Tweak,
  type GmBatch,
} from "@onlinerpg/shared";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Store } from "../data/store";
import { loadBible } from "./gmBible";
import type { WeatherService } from "./WeatherService";
import type { ClockService } from "./ClockService";
import { emitGmApplied, emitGmUndone, onNotableKill, type PlayerSpot } from "./gmBus";
import { byNeed, callAllowance, callInterval, FOCUS_GROUPS, playerGroups, targetLevels, type PlayerGroup } from "./gmFocus";
import { trimBatch } from "./gmTrim";
import type { WorldService } from "./WorldService";

/** Hvad spilmesteren ser af de spillere, der er online (kun tal). */
export interface OnlineSnapshot {
  count: number;
  maxLevel: number;
  avgLevel: number;
  /** Hvor spillerne står (uden navne). */
  players?: PlayerSpot[];
}

/** Højst så mange ting (monstre, steder, NPC'er, quests, genstande, begivenheder, justeringer) må spilmesteren skabe pr. døgn. */
export const GM_DAILY_CAP = 24;
const DAY_MS = 86_400_000;
/** Hvor tit det tjekkes, om der skal kaldes. */
const CHECK_MS = 30_000;
/** Efter en pause uden spillere går der mindst så længe, før der kaldes, så de første når at komme på plads. */
const SETTLE_MS = 5 * 60_000;
/** Højst ét kald før tid i dette tidsrum. */
const EARLY_EVERY_MS = 3600_000;

/** Hvor mange ting et kald har skabt (til døgnloftet). */
export function batchUnits(raw: unknown): number {
  const b = (raw ?? {}) as Partial<GmBatch>;
  if (b.undone) return 0;
  const c = b.content;
  return (c?.monsters?.length ?? 0) + (c?.places?.length ?? 0) + (c?.npcs?.length ?? 0) + (c?.quests?.length ?? 0) + (c?.items?.length ?? 0) + (b.events?.length ?? 0) + (b.tweaks?.length ?? 0);
}

/** Kører ét kald: tager prompten og returnerer AI'ens svartekst. Kan udskiftes (tests). */
export type GmRunner = (prompt: string, system: string) => Promise<string>;

export interface GmOptions {
  /** Korteste tid mellem to automatiske kald (ms), når der er spillere på tre eller flere niveautrin. Standard 30 minutter; se callInterval. */
  intervalMs: number;
  /** Højst så længe må et kald vare (ms). Standard 5 minutter; `GM_TIMEOUT_SECONDS` kan ændre den. */
  timeoutMs: number;
  /** Mindste tid mellem to kald (også manuelle), i ms. */
  minGapMs: number;
  /** Hvor længe efter et drab på et af dens egne monstre spilmesteren tidligst kaldes (ms). Standard 2 minutter; 0 = slået fra. */
  killDelayMs?: number;
  /** Uret til tempoet (tests). */
  now?: () => number;
}

/** Par af fraktioner, der er i krig lige nu (deres monstre angriber hinanden, når de ser hinanden). */
function warPairs(state: WorldState): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const a of FACTION_IDS) for (const b of FACTION_IDS) if (a < b && factionsAtWar(a, b, state)) out.push([a, b]);
  return out;
}

/** Hvis en begivenheds bølge står nær en lejr af en fjendtlig fraktion, hvem der vil kæmpe mod hvem (ellers tom). */
function clashOf(ev: WorldEvent, state: WorldState): string {
  const member = ev.spawn?.members[0];
  const waveFaction = member ? MONSTERS[member.kind]?.faction : undefined;
  if (!ev.spawn || !waveFaction) return "";
  for (const row of Object.values(SPAWNS)) {
    if (!row.enabled || row.zone !== ev.zone || row.id.startsWith("gm")) continue;
    if (Math.hypot(row.x - ev.x, row.z - ev.z) > row.radius + 14) continue;
    for (const m of row.members) {
      const f = MONSTERS[m.kind]?.faction;
      if (f && factionsAtWar(waveFaction, f, state)) return `${FACTIONS[waveFaction].name} mod ${FACTIONS[f].name}`;
    }
  }
  return "";
}

/** Hvor mange af de seneste kald spilmesteren ser igen i prompten. */
const RECENT_CALLS = 8;

export const GM_DEFAULTS: GmOptions = { intervalMs: 30 * 60_000, timeoutMs: 300_000, minGapMs: 60_000 };

export interface GmResult {
  ok: boolean;
  /** Linjer til den, der bad om kaldet (eller loggen). */
  lines: string[];
}

/** De faste grundregler. Fortællingen, tonen og eksemplerne ligger i bibelen (packages/server/gm/*.md). */
const SYSTEM_PROMPT = `You are the game master of a browser fantasy RPG set in the Danish village of Lindevang and the river town of Floddal, where new players begin. Four great houses are locked in an eternal war and no house may win.
You never write code and you never act outside the JSON format. You answer with ONE JSON object and nothing else (no markdown, no commentary).
All names and texts you write are in Danish. You are given only numbers and ids, never player names. Your "memory" (notes and recentCalls) is yours: use it to tell connected stories over time.
Your guide to the world, the houses, the tone and the rules of the game follows. Obey it.`;

/** Monstrene, grupperet efter fraktion, som "kind: navn, niveau" (feltnavnene fyldte det meste af listen). */
export function monsterCatalog(fits: (level: number) => boolean = () => true): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const m of Object.values(MONSTERS)) if (!m.elite && !m.rare && fits(m.level)) (out[m.faction] ??= []).push(`${m.kind}: ${m.name}, ${m.level}`);
  return out;
}

/** Lejrene, grupperet efter zone og de fraktioner, der bor i dem. */
export function spawnCatalog(inFocus: (zone: string) => boolean = () => true): Record<string, Record<string, string[]>> {
  const out: Record<string, Record<string, string[]>> = {};
  for (const r of Object.values(SPAWNS)) {
    // Rækker, der kun gælder noget af tiden, dur ikke som sted: der kan være tomt.
    // Det samme gælder Jernborgens gårde: en begivenhed bag en låst port kan ingen nå (6.155).
    // Dyr med et revir (6.156) går rundt, så deres række er heller ikke et sted.
    if (!r.enabled || !inFocus(r.zone) || r.when || r.territory || r.id.startsWith("gm") || (r.zone === "valley" && insideFort(r.x, r.z))) continue;
    const factions = [...new Set(r.members.map((m) => MONSTERS[m.kind]?.faction).filter(Boolean))].join("+");
    ((out[r.zone] ??= {})[factions] ??= []).push(r.id);
  }
  return out;
}

const SCHEMA_TEXT = `JSON schema of your answer (all fields optional; use only ids from "catalog"; "catalog.spawns" is grouped as zone, then the factions living there joined by "+", then the spawn ids; "catalog.monsters" is grouped by faction, each entry "kind: name, level"). Every "key" is snake_case: lowercase a-z, digits and _, starting with a letter, 2-24 characters in total (longer keys make the whole item be skipped). Every "near" must be an id that exists in "catalog" (a spawn id, a place id or a place key from this answer); an invented location makes the item be skipped:
{
  "news": ["short Danish rumour or headline (max 200 chars)"],            // up to ${GM_MAX_NEWS}
  "relations": [{"a":"<house id>","b":"<other house id>","delta":-${GM_MAX_RELATION_STEP}..${GM_MAX_RELATION_STEP}}],  // up to ${GM_MAX_RELATIONS}; negative = more hostile
  "items": [{"key":"snake_case_key","name":"Danish name","description":"short","base":"<catalog item id>","level":1..${GM_MAX_LEVEL},"rarity":"uncommon|rare|epic","stats":{"power":n,"armor":n,"health":n,"str":n,"res":n,"agi":n,"int":n,"wis":n,"cha":n}}],   // up to ${GM_MAX_ITEMS}; slot, class, look come from "base"; stats are scaled down if over budget
  "monsters": [{"key":"snake_case_key","name":"Danish name","template":"<catalog monster kind>","level":1..${GM_MAX_LEVEL},"faction":"${GM_FACTIONS.join("|")}","power":0.7..1.4,"scale":0.8..1.6,"rare":false,"near":"<catalog spawn id>","count":1..4,
                "loot":{"gold":[min,max],"items":[{"id":"<item id or key of an item above>","chance":0..1}]},"gear":{"mainHand":"<item id or key>","offHand":"...","head":"...","chest":"...","legs":"..."}}],   // up to ${GM_MAX_MONSTERS}; look, attacks and stats derive from template+level. "neutral":true (or faction "fraktionslos" = belongs to no one) makes it leave everyone alone and only defend itself when attacked
  "places": [{"key":"snake_case_key","name":"Danish name","description":"short","kind":"${PLACE_KINDS.join("|")}","near":"<catalog spawn id or an existing place id>"}],   // up to ${GM_MAX_PLACES}: a new named place (shows on the players' compass as a flag; can be used as "near" below, also in the same answer by its key)
  "npcs": [{"key":"snake_case_key","name":"Danish name (max 24)","title":"Danish title","model":"knight|barbarian|rogue|mage|priest","near":"<spawn id or place key/id>","greeting":"what they say (Danish)","faction":"lindevang|floddal|hedevogterne|fredlose","guard":false,"equipment":{"mainHand":"<item id>","offHand":"...","head":"...","chest":"...","legs":"..."},
            "shop":["<item id>"]}],   // up to ${GM_MAX_NPCS}: a new person standing near the place. shop is optional (max ${GM_NPC_SHOP_MAX} common/uncommon items); they can give quests (use their key as "giver"). guard=true (not for fredlose) makes the person a "vagt" who attacks rival factions and hostile creatures nearby, defends itself, and is back a minute after falling; give it a mainHand weapon. Place an event wave near a guard to get a real battle
  "tweaks": [{"target":"monster","id":"<monster kind>","hp":0.7..1.5,"damage":0.7..1.5,"xp":0.7..1.5,"aggro":0.7..1.5},{"target":"npc","id":"<npc id>","title":"...","greeting":"...","priceFactor":0.8..1.25,"addItems":["<item id>"],"removeItems":["<item id from that npc's shop>"]}],   // up to ${GM_MAX_TWEAKS}: change something that already exists. Factors are relative to the ORIGINAL (not stackable; 1 = back to normal); elite/rare monsters only 0.85..1.25. priceFactor (what players pay), addItems (max 3 common/uncommon equipment or consumables of level <= ${GM_MAX_LEVEL}) and removeItems (max 3, only from the original shop) work only on npcs that have a "shop" in the catalog; the real shops change, so a rumour about prices or wares is only true if you send the matching tweak in the same answer
  "events": [{"key":"snake_case_key","name":"Danish name","description":"what is happening","near":"<catalog spawn id: where it happens>","minutes":${EVENT_MIN_MINUTES}..${EVENT_MAX_MINUTES},
              "startNews":"what people hear when it begins","endNews":"what people hear when it ends",
              "wave":{"monster":"<catalog monster kind or key above>","count":1..${EVENT_MAX_WAVE}},"xpBonus":0..${EVENT_MAX_BONUS},"goldBonus":0..${EVENT_MAX_BONUS}}],   // up to ${GM_MAX_EVENTS} per call, and at most ${EVENT_MAX_ACTIVE} running at once ("world.activeEvents"). It ends by itself; the wave stands at the place until then (respawning), the bonuses apply to kills in that zone. wave and bonuses are optional
  "weather": {"id":"${WEATHER_IDS.join("|")}","minutes":${GM_WEATHER_MIN_MINUTES}..${GM_WEATHER_MAX_MINUTES}},   // optional: set the weather for everyone (see worldInfo.weather); nature takes over again after the minutes. Use it to set the mood (storm before a siege, fog over a haunted place); it costs nothing against the daily cap
  "forecast": "1-3 short Danish sentences: what you expect to do in your next calls, and what your rumours are leading to. The game master (a human) reads it, and you see it again in your next call",   // up to 300 chars. Keep your promises: what you forecast, you deliver
  "notes": [{"text":"Danish, max ${WORLD_NOTE_LENGTH} chars","kind":"${NOTE_KINDS.join("|")}","days":1..${NOTE_MAX_DAYS}}],   // up to ${WORLD_NOTES_MAX}. "kind" and "days" (the note expires after that many days) are optional; a plain string is a "tråd". If the field is present it REPLACES your old notes (include the ones you keep); omit it to keep them all. Expired notes disappear by themselves, except overdue "løfte" (promises), which stay until you keep or fulfil them
  "arcs": [{"key":"snake_case_key","title":"Danish","chapters":2..${ARC_MAX_CHAPTERS},"chapter":1..chapters,"summary":"what has happened so far","next":"what the next chapter will be","done":false}],   // up to ${GM_MAX_ARCS} per call, at most ${ARC_MAX_ACTIVE} running ("memory.arcs"): a storyline in chapters. A new key starts at chapter 1; to continue an arc, send the same key with chapter = its chapter + 1 (never more than one step per call) and update summary/next; set done=true to finish it
  "relics": [{"key":"snake_case_key","name":"Danish name","description":"short","icon":"bone|crystal"}],   // up to ${GM_MAX_RELICS}: a collectible item for quests (\"collect\"); put its key in a created monster's \"loot\" so it drops
  "quests": [{"key":"snake_case_key","name":"Danish name","giver":"<catalog npc id>","after":"<catalog quest id, or key of a quest above, that must be handed in first>","level":1..${GM_MAX_LEVEL},"summary":"...","offer":"...","progress":"...","complete":"...","objectives":[{"type":"kill","monster":"<monster kind or key above>","count":1..12},{"type":"collect","item":"<collectible id or relic key>","count":1..8},{"type":"talk","npc":"<catalog npc id or key>","text":"the message the player delivers (what the giver asks them to say/hand over)"},{"type":"visit","near":"<spawn id, place id or place key>","label":"Find the old well","radius":3..20}],"rewards":{"xp":n,"gold":n,"items":[{"id":"<item id or key>","n":1}],"choose":["<item id or key>","<item id or key>"],"classItem":{"knight":"<item id or key>","barbarian":"...","mage":"...","rogue":"...","priest":"..."},"factions":{"${STANDING_FACTIONS.join("|")}":-${GM_MAX_QUEST_FACTION}..${GM_MAX_QUEST_FACTION}},"houses":{"<house id>":-200..200}}}]   // up to ${GM_MAX_QUESTS}. "objectives" (1-3, all must be done; the old shorthand "kill":{monster,count} still works): kill monsters, collect (deliver) items (only collectibles from worldInfo.collectibles, or your own "relics"; they must drop from some monster), talk (carry a message to another NPC) and visit (reach a spot). Quest threads: "after" makes this quest available only once that quest is handed in (use it to continue a story, also with another giver; at most ${GM_MAX_CHAIN} in a chain; see catalog.quests). Rewards: "choose" (2-4 equipment items; the player picks ONE when handing in), "items" (max 2 for everyone) and "classItem" (one item per class: the player gets the one for their own class; the item must be usable by that class). Reward items may be ones you created above in the same answer (any rarity, also epic) but must be at most ${GM_REWARD_LEVEL_SLACK} levels above the quest level
}
Money: the game has four coins, 100 of each to the next: kobber, sølv, guld, platin. Every "gold" number above is in SØLV (silver), and players receive about a third of it from a monster and 60 % from a quest. Quest xp is paid out 1.6 times. Shops never sell rare or epic equipment. In Danish texts, name amounts in sølv, and use guld only for large sums (1 guld = 100 sølv).
Monsters keep a fixed level (they do not scale with players). "focus" lists the player groups this call is for, chosen by the server because they have waited longest: create things in their "zone" and inside their "makeLevels" (also quests and rewards), and spread what you create over the groups. Other players get their turn in later calls, so do not aim at them. "limits.thisCall" is the most things you may create in this answer; anything beyond it is dropped.`;

/** Konti med GM-rettigheder (GM_ADMINS, standard "raspal"): må bruge /ai og se spilmesterskærmen. */
export function isGmAdmin(username: string, env: string | undefined = process.env.GM_ADMINS): boolean {
  return (env ?? "raspal").split(",").map((a) => a.trim().toLowerCase()).includes(username.trim().toLowerCase());
}

/** Spilmesteren: kalder AI'en (Claude Code CLI via abonnementet) og anvender det, den svarer. */
export class GameMaster {
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastRunAt = 0;
  /** Tællerne ved sidste kald, så AI'en kun ser, hvad der er sket siden. */
  private lastCounters = "";
  private disabled = false;
  /** Vejret i verden; sættes ved opstart (spilmesteren kan ændre det). */
  weather?: WeatherService;
  /** Døgnet, hvis administratorerne har stillet det; ellers uret. */
  clock?: ClockService;
  /** Holder timeren pause (fx mens der er simulerede spillere i gang)? /ai virker stadig. */
  paused: () => boolean = () => false;
  /** Hvornår tempoet regnes fra: det seneste kald, eller da timeren blev startet. */
  private pacedFrom = 0;
  private settledAt = 0;
  /** Et af spilmesterens egne monstre er faldet: tidligst da må der kaldes før tid (0 = nej). */
  private earlyAt = 0;
  private lastEarlyAt = -Infinity;
  /** Undgår at skrive det samme i loggen hvert minut. */
  private quiet = "";

  constructor(
    private readonly store: Store,
    private readonly world: WorldService,
    private readonly online: () => OnlineSnapshot,
    private readonly runner: GmRunner,
    private readonly options: GmOptions = GM_DEFAULTS,
  ) {}

  private readonly now = () => this.options.now?.() ?? Date.now();

  /** Starter timeren. Hvor tit der kaldes, afhænger af, hvor mange niveautrin der er spillere på (se tick). */
  start() {
    this.pacedFrom = this.now();
    this.timer = setInterval(() => void this.tick(), CHECK_MS);
    this.timer.unref();
    this.offKill?.();
    this.offKill = onNotableKill((_name, own) => this.ownMonsterFell(own));
  }

  private offKill: (() => void) | null = null;

  /** Andre vigtige drab ser spilmesteren i sit næste kald. Et drab på dens eget monster må fremskynde det, højst én gang i timen. */
  private ownMonsterFell(own: boolean) {
    const delay = this.options.killDelayMs ?? 120_000;
    if (!own || delay <= 0 || this.earlyAt > 0 || this.now() - this.lastEarlyAt < EARLY_EVERY_MS) return;
    this.earlyAt = this.now() + delay;
  }

  /** Kalder, hvis det er tid: aldrig uden spillere, aldrig når døgnets ting er brugt, og aldrig tættere end `intervalMs`. */
  async tick(): Promise<void> {
    if (this.disabled || this.running) return;
    if (this.paused()) return this.say("der er bots i gang: der kaldes ikke");
    const now = this.now();
    const { intervalMs } = this.options;
    const { count, players = [] } = this.online();
    if (count === 0) {
      this.settledAt = now + SETTLE_MS;
      return this.say("ingen spillere online: der kaldes ikke");
    }
    const early = this.earlyAt > 0 && now >= this.earlyAt;
    if (now < this.settledAt || now < this.pacedFrom + (early ? intervalMs : callInterval(playerGroups(players).length, intervalMs))) return;
    if ((await this.usedToday()) >= GM_DAILY_CAP) return this.say(`døgnets ${GM_DAILY_CAP} ting er brugt: der kaldes ikke`);
    this.quiet = "";
    if (early) this.lastEarlyAt = now;
    const r = await this.run(early ? "kill" : "timer");
    for (const line of r.lines) console.log(`[spilmester] ${line}`);
  }

  private say(text: string) {
    if (this.quiet !== text) console.log(`[spilmester] ${text}`);
    this.quiet = text;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.offKill?.();
    this.offKill = null;
    this.timer = null;
    this.earlyAt = 0;
  }

  /** Rapporten til GM-skærmen: dagbogen, husene, kaldene i den aktive session og hvor det skabte står. */
  async report(): Promise<GmReport> {
    const w = this.world.summary();
    const runs = (await this.store.listGmRuns()).filter((r) => r.sessionId === w.session);
    const places: GmPlace[] = [];
    for (const r of runs) {
      if ((r.content as { undone?: boolean } | null)?.undone) continue;
      const spawns = ((r.content as { content?: { spawns?: Array<{ id: string; zone: string; x: number; z: number; members?: Array<{ count?: number }> }> } } | null)?.content?.spawns) ?? [];
      for (const sp of spawns) {
        const def = MONSTERS[sp.id];
        if (!def || !isZoneId(sp.zone) || places.some((p) => p.id === sp.id)) continue;
        places.push({
          id: sp.id,
          name: def.name,
          level: def.level,
          zone: sp.zone,
          zoneName: fullPlaceName(sp.zone, sp.x, sp.z).split(":")[0]!,
          x: sp.x,
          z: sp.z,
          place: fullPlaceName(sp.zone, sp.x, sp.z).replace(/^[^:]*: /, ""),
          count: sp.members?.[0]?.count ?? 1,
        });
      }
    }
    return {
      session: w.session,
      label: w.label,
      phase: w.phase,
      relations: w.relations,
      strength: w.strength,
      counters: w.counters,
      notes: this.world.notes.map((n) => ({ text: n.text, kind: n.kind, daysLeft: noteDaysLeft(n) })),
      arcs: this.world.arcs.map((a) => ({ id: a.id, title: a.title, chapter: a.chapter, chapters: a.chapters, summary: a.summary, next: a.next, done: a.done })),
      budget: { used: await this.usedToday(), cap: GM_DAILY_CAP },
      players: this.playersView(this.online(), { deaths: [], questsDone: [] }),
      events: this.world.activeEvents().map((e) => ({ id: e.id, name: e.name, description: e.description, zone: e.zone, x: e.x, z: e.z, place: fullPlaceName(e.zone, e.x, e.z), startsAt: e.startsAt, endsAt: e.endsAt, xpBonus: e.xpBonus, goldBonus: e.goldBonus, wave: e.spawn ? `${e.spawn.members[0]?.count}× ${MONSTERS[e.spawn.members[0]?.kind ?? ""]?.name ?? "?"}` : "" })),
      log: this.world.fullLog(),
      runs: runs.slice(-25).reverse().map((r) => runView(r.id, r.at.getTime(), r.reason, r.content)),
      places,
      landmarks: Object.values(PLACES).map((p) => ({ id: p.id, name: p.name, kind: p.kind, zone: p.zone, x: p.x, z: p.z, place: fullPlaceName(p.zone, p.x, p.z), description: p.description })),
      npcs: Object.values(NPCS).filter((n) => n.id.startsWith("gm")).map((n) => ({ id: n.id, name: n.name, title: n.title, zone: n.zone ?? "start", x: n.x, z: n.z, place: fullPlaceName(n.zone ?? "start", n.x, n.z) })),
      nextAt: this.disabled || !this.timer ? 0 : Math.max(this.settledAt, this.pacedFrom + callInterval(playerGroups(this.online().players ?? []).length, this.options.intervalMs)),
    };
  }

  /** Hvor mange ting spilmesteren har skabt det seneste døgn (fortrudte kald tæller ikke). */
  private async usedToday(): Promise<number> {
    const since = Date.now() - DAY_MS;
    return (await this.store.listGmRuns()).filter((r) => r.at.getTime() >= since).reduce((sum, r) => sum + batchUnits(r.content), 0);
  }

  /** Det spilmesteren må se af spillerne: tal og steder, aldrig navne. */
  private playersView(snap: OnlineSnapshot, insight: { deaths: Array<{ place: string; count: number }>; questsDone: Array<{ quest: string; count: number }> }): GmPlayersView {
    const spots = snap.players ?? [];
    const zones = new Map<string, number[]>();
    for (const p of spots) (zones.get(p.zone) ?? zones.set(p.zone, []).get(p.zone)!).push(p.level);
    const bands: Record<string, number> = {};
    for (const p of spots) {
      const lo = Math.floor((p.level - 1) / 4) * 4 + 1;
      const key = `${lo}-${lo + 3}`;
      bands[key] = (bands[key] ?? 0) + 1;
    }
    const near = (zone: string, x: number, z: number) => spots.filter((p) => p.zone === zone && Math.hypot(p.x - x, p.z - z) <= 40).length;
    const nearCreated: Array<{ what: string; players: number }> = [];
    for (const pl of Object.values(PLACES)) nearCreated.push({ what: `sted: ${pl.name}`, players: near(pl.zone, pl.x, pl.z) });
    for (const e of this.world.activeEvents()) nearCreated.push({ what: `begivenhed: ${e.name}`, players: near(e.zone, e.x, e.z) });
    return {
      online: snap.count,
      byZone: [...zones.entries()].map(([zone, lv]) => ({ zone: ZONES[zone as keyof typeof ZONES]?.name ?? zone, count: lv.length, avgLevel: Math.round((lv.reduce((a, b) => a + b, 0) / lv.length) * 10) / 10 })),
      levelBands: bands,
      nearCreated,
      deaths: insight.deaths,
      questsDone: insight.questsDone,
    };
  }

  /**
   * Fortryder ét kald: monstrene, stedet og NPC'erne tages ud, begivenhederne stoppes og justeringerne
   * regnes om uden kaldet. Genstande, quests og monstertyper bliver i hukommelsen til næste start.
   */
  async undo(runId: number, by: string): Promise<string> {
    const sessionId = this.world.session.id;
    const runs = await this.store.listGmRuns();
    const run = runs.find((r) => r.id === runId && r.sessionId === sessionId);
    if (!run) return "Kaldet findes ikke i den aktive session.";
    const batch = (run.content ?? {}) as Partial<GmBatch>;
    if (batch.undone) return "Kaldet er allerede fortrudt.";
    const c = batch.content;
    unregisterGenerated({ spawns: c?.spawns ?? [], npcs: c?.npcs ?? [], places: c?.places ?? [] });
    for (const e of batch.events ?? []) this.world.endEvent(e.id);
    await this.store.markGmRunUndone(run.id);
    // Justeringerne regnes om ud fra de kald, der er tilbage.
    const left = runs.filter((r) => r.sessionId === sessionId && r.id !== run.id && !(r.content as { undone?: boolean } | null)?.undone);
    applyTweaks(buildTweaks(left.flatMap((r) => ((r.content as Partial<GmBatch> | null)?.tweaks ?? []) as Tweak[])));
    this.world.addLog(`Et af spilmesterens indgreb blev fortrudt (af ${by}).`);
    await this.world.flush();
    emitGmUndone({ spawnIds: (c?.spawns ?? []).map((x) => x.id) });
    return `Kaldet er fortrudt (${batchUnits(batch)} ting taget ud).`;
  }

  async deleteNote(index: number): Promise<string> {
    return this.world.deleteNote(index) ? "Noten er slettet." : "";
  }

  async deleteArc(index: number): Promise<string> {
    return this.world.deleteArc(index) ? "Fortællebuen er slettet." : "";
  }

  /** Udfører ét kald og anvender svaret. Ændrer aldrig noget, hvis kaldet eller svaret er ugyldigt. */
  async run(reason: "timer" | "manual" | "kill", by?: string): Promise<GmResult> {
    if (this.running) return { ok: false, lines: ["Spilmesteren er allerede i gang."] };
    const wait = this.lastRunAt + this.options.minGapMs - Date.now();
    if (wait > 0) return { ok: false, lines: [`Spilmesteren hviler: vent ${Math.ceil(wait / 1000)} s.`] };
    this.running = true;
    this.lastRunAt = Date.now();
    this.pacedFrom = this.now();
    // Drabet står i prompten, uanset hvorfor der kaldes.
    this.earlyAt = 0;
    try {
      const focus = await this.focus();
      const prompt = await this.buildPrompt(focus);
      const bible = loadBible();
      const startedAt = Date.now();
      const answer = await this.runner(prompt, `${SYSTEM_PROMPT}${bible ? `\n\n# BIBLE\n\n${bible}` : ""}\n\n${SCHEMA_TEXT}`);
      // Varigheden i loggen, så timeouten kan sættes efter, hvor lang tid kaldene faktisk tager.
      console.log(`[spilmester] kaldet tog ${Math.round((Date.now() - startedAt) / 1000)} s`);
      const raw = extractJson(answer);
      if (raw === undefined) return { ok: false, lines: ["Spilmesteren svarede ikke med gyldig JSON; intet ændret."] };
      const { batch, warnings } = buildGmBatch(raw, this.world.session.id);
      if (focus.length > 0) batch.focus = focus.map((g) => g.key);
      const capLines = await this.enforceCap(batch);
      const lines = [...capLines, ...(await this.apply(batch, reason, by))];
      return { ok: true, lines: [...lines, ...warnings.map((w) => `(afvist/justeret: ${w})`)] };
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      if (/ENOENT/.test(message)) {
        this.disabled = true;
        return { ok: false, lines: ["Spilmesteren kan ikke kaldes: kommandoen findes ikke på serveren (timeren er slået fra)."] };
      }
      return { ok: false, lines: [`Spilmesterens kald mislykkedes: ${message.slice(0, 200)}`] };
    } finally {
      this.running = false;
    }
  }

  /** Er der for meget i svaret, beholdes det første (nyheder, forhold, noter og buer tæller ikke med). */
  private async enforceCap(batch: GmBatch): Promise<string[]> {
    const wanted = batchUnits(batch);
    if (wanted === 0) return [];
    const remaining = GM_DAILY_CAP - (await this.usedToday());
    const allowed = callAllowance(remaining);
    const dropped = trimBatch(batch, allowed);
    if (dropped === 0) return [];
    if (remaining <= 0) return [`Døgnloftet (${GM_DAILY_CAP} ting) er nået: det skabte i dette svar (${wanted}) blev droppet.`];
    return [`Loftet for kaldet er ${allowed} ting: ${dropped} af ${wanted} blev droppet.`];
  }

  /** De niveautrin, kaldet er til. Hvornår de sidst fik noget, læses af de gemte kald, så en genstart ikke glemmer det. */
  private async focus(): Promise<Array<PlayerGroup & { waited: number | null }>> {
    const now = this.now();
    const served = new Map<string, number>();
    for (const r of await this.store.listGmRuns()) {
      const batch = (r.content ?? {}) as Partial<GmBatch>;
      if (r.sessionId === this.world.session.id && !batch.undone) for (const key of batch.focus ?? []) served.set(key, r.at.getTime());
    }
    return byNeed(playerGroups(this.online().players ?? []), served, now).slice(0, FOCUS_GROUPS).map((g) => {
      const at = served.get(g.key);
      return { ...g, waited: at === undefined ? null : Math.max(0, Math.round((now - at) / 60_000)) };
    });
  }

  private async buildPrompt(focus: ReadonlyArray<PlayerGroup & { waited: number | null }>): Promise<string> {
    const w = this.world;
    const s = w.state;
    const counters = JSON.stringify(s.counters);
    const previous = this.lastCounters ? JSON.parse(this.lastCounters) : null;
    this.lastCounters = counters;
    const players = this.online();
    this.world.pruneNotes(Date.now());
    const insight = this.world.takeInsight();
    const used = await this.usedToday();
    const generatedKinds = Object.keys(MONSTERS).filter((k) => k.startsWith("gm"));
    // Kataloget dækker kun de zoner og niveauer, kaldet er til (uden spillere: det hele).
    const inFocus = (zone: string) => focus.length === 0 || focus.some((g) => g.zone === zone);
    const makes = focus.map(targetLevels);
    const fits = (level: number) => focus.length === 0 || focus.some((g, i) => level >= Math.min(g.levels[0], makes[i]![0]) - 1 && level <= Math.max(g.levels[1], makes[i]![1]) + 1);
    const topItem = focus.length === 0 ? Infinity : Math.max(...makes.map(([, max]) => max)) + GM_REWARD_LEVEL_SLACK;
    const people = Object.values(NPCS).filter((n) => inFocus(n.zone ?? "start"));
    const known = new Set(people.map((n) => n.id));
    const catalog = {
      monsters: monsterCatalog(fits),
      items: ["<id>: <slot>, <level>, <rarity>[, two-handed][, only <classes>]", ...Object.values(ITEMS)
        .filter((i) => i.kind === "equipment" && i.slot && !i.crafted && !isArsenalItem(i.id) && !isArmorVersion(i.id) && !i.id.startsWith("gm") && i.level <= topItem)
        .map((i) => `${i.id}: ${i.slot}, ${i.level}, ${i.rarity}${i.twoHanded ? ", two-handed" : ""}${i.classes ? `, only ${i.classes.join("+")}` : ""}`)],
      // Én linje pr. quest: listen er lang, og prompten har et loft. Fagenes quests er øvelser og hører ikke til i en historie.
      quests: ["<id>: <name>, giver <npc id>, level <n>[, after <quest id>]", ...Object.values(QUESTS).filter((q) => questKind(q.id) === "story" && known.has(q.giver)).map((q) => `${q.id}: ${q.name}, giver ${q.giver}, level ${q.level}${q.requires ? `, after ${q.requires}` : ""}`)],
      npcs: people.map((n) => ({ id: n.id, name: n.name, title: n.title, ...(n.shop ? { shop: n.shop, ...(n.priceFactor ? { priceFactor: n.priceFactor } : {}) } : {}) })),
      // Zone, så lejrens fraktioner, så id'erne: en række pr. lejr med feltnavne fyldte en femtedel af prompten.
      spawns: spawnCatalog(inFocus),
    };
    const sessionId = w.session.id;
    const now = Date.now();
    const days = this.clock ? this.clock.days() : worldDays(now);
    const phase = phaseOf(days);
    const light = daylightAt(days);
    const droppedBy = (id: string) =>
      Object.entries(LOOT_TABLES)
        .filter(([, t]) => t.entries.some((e) => e.items.includes(id)))
        .map(([kind]) => kind)
        // De meget sjældne (rare) er kun ude en gang imellem, så en quest kan ikke bygge på dem.
        .filter((k) => MONSTERS[k] && !MONSTERS[k]!.elite && !MONSTERS[k]!.rare && fits(MONSTERS[k]!.level))
        .slice(0, 4);
    const rnd = (n: number) => Math.round(n);
    const worldInfo = {
      // Vejret nu. Du kan sætte det med "weather"; spillerne ser det (skyer, regn, tåge). Er det koldt (temperature), falder regnen som slud eller sne, og snowOnGround er snedækket i dalen.
      weather: this.weather ? { ...this.weather.describe(), choices: Object.entries(WEATHER_NAMES).map(([id, name]) => ({ id, name })) } : undefined,
      // Spilverdenens døgn (20 min). Natten er mørk og farlig; brug den i fortællingen og i begivenheder.
      time: {
        realClock: new Intl.DateTimeFormat("da-DK", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Copenhagen" }).format(new Date(now)),
        gameClock: clockText(phase),
        // Kalenderen: 12 måneder à 30 dage; fuldmåne den 1. og nymåne den 16. i hver måned.
        gameDate: dateText(days),
        // Årstiden: nætterne er lange om vinteren og korte om sommeren, og løv, græs og blomster følger den.
        season: seasonOf(days),
        moon: moonPhase(days).name,
        part: dayName(solarPhase(days)),
        dark: light < 0.35,
        minutesToChange: Math.max(1, Math.round((untilSun(days, light < 0.35 ? "rise" : "set") * DAY_LENGTH_S) / 60)),
      },
      zones: Object.entries(ZONES).filter(([id]) => inFocus(id)).map(([id, z]) => ({
        id,
        name: z.name,
        camps: z.camps.filter((c) => id !== "valley" || !insideFort(c.x, c.z)).map((c) => ({ id: c.id, name: hasCampName(c.id) ? campName(c.id) : undefined, x: rnd(c.x), z: rnd(c.z), radius: rnd(c.radius), monsters: [...new Set(c.monsters)] })),
      })),
      // De andre zoner kun ved navn, til rygter og historier.
      otherZones: Object.entries(ZONES).filter(([id]) => !inFocus(id)).map(([id, z]) => ({ id, name: z.name })),
      // Landsbyens bygninger og ting (zone start, midt i verden); brug dem som steder i tråde ("near" kan ikke bruges, men tekst og visit-mål kan).
      village: !inFocus("start") ? undefined : [...new Set(VILLAGE.map((p) => p.model))].map((model) => ({ model, at: VILLAGE.filter((p) => p.model === model).map((p) => [rnd(p.x), rnd(p.z)]).slice(0, 3) })),
      gates: DEFAULT_GATES.filter((g) => inFocus(g.zone ?? "start") || inFocus(g.toZone ?? "start")).map((g) => ({ id: g.id, name: g.name, zone: g.zone ?? "start", x: rnd(g.x), z: rnd(g.z), to: g.toZone ?? g.zone ?? "start", locked: g.locked })),
      // Ting, spillerne kan samle, og hvem der taber dem. Quests med "collect" skal bruge disse (eller dine egne relics).
      collectibles: Object.values(ITEMS)
        .filter((i) => i.kind === "junk")
        .map((i) => ({ id: i.id, name: i.name, droppedBy: droppedBy(i.id) }))
        .filter((c) => c.droppedBy.length > 0),
    };
    const recentCalls = (await this.store.listGmRuns())
      .filter((r) => r.sessionId === sessionId)
      .slice(-RECENT_CALLS)
      .map((r) => {
        const v = runView(r.id, r.at.getTime(), r.reason, r.content);
        return {
          minutesAgo: Math.round((now - v.at) / 60_000),
          news: v.news,
          relations: v.relations.map((x) => `${x.a}/${x.b} ${x.delta > 0 ? "+" : ""}${x.delta}`),
          createdMonsters: v.monsters.map((m) => `${m.name} (level ${m.level}, ${m.place})`),
          createdItems: v.items.map((i) => `${i.name} (${i.rarity}, level ${i.level})`),
          createdQuests: v.quests.map((q) => q.name),
          createdPlaces: v.places.map((p) => `${p.name} (${p.place})`),
          createdNpcs: v.npcs.map((n) => `${n.name}, ${n.title} (${n.place})`),
          tweaks: v.tweaks,
          startedEvents: v.events.map((e) => `${e.name} (${e.minutes} min, ${e.place})`),
          ...(v.forecast ? { promisedNext: v.forecast } : {}),
          tangible: v.monsters.length + v.items.length + v.quests.length + v.places.length + v.npcs.length + v.tweaks.length + v.events.length > 0,
        };
      });
    const context = {
      session: w.session.label,
      memory: {
        notes: w.notes.map((n) => ({ text: n.text, kind: n.kind, ...(n.until !== undefined ? { daysLeft: noteDaysLeft(n, now), ...(noteOverdue(n, now) ? { overdue: true } : {}) } : {}) })),
        arcs: w.arcs.map((a) => ({ key: a.id, title: a.title, chapter: a.chapter, chapters: a.chapters, summary: a.summary, next: a.next, done: a.done })),
        recentCalls,
      },
      pace: { callsInARowWithOnlyRumours: callsOnlyRumours(recentCalls), advice: callsOnlyRumours(recentCalls) >= 2 ? "You have only written rumours/notes lately. Make something players can find and fight or do NOW (a monster, event, place, person or quest) and tie it to your open rumours." : "ok" },
      limits: { createdLast24h: used, dailyCap: GM_DAILY_CAP, remaining: Math.max(0, GM_DAILY_CAP - used), thisCall: callAllowance(GM_DAILY_CAP - used) },
      focus: focus.map((g) => ({ zone: g.zone, zoneName: ZONES[g.zone as keyof typeof ZONES]?.name ?? g.zone, players: g.players, playerLevels: g.levels, makeLevels: targetLevels(g), minutesSinceSomethingNew: g.waited })),
      players: this.playersView(players, insight),
      houses: HOUSE_IDS.map((id) => ({ id, name: HOUSES[id].name })),
      world: {
        playersOnline: players.count,
        relations: s.relations,
        strength: s.strength,
        countersTotal: s.counters,
        countersSinceLastCall: previous ? diffCounters(s.counters, previous) : "(first call this run)",
        recentLog: s.log.slice(-6).map((e) => e.text),
        // Vigtige monstre, spillerne har nedkæmpet. Er det noget, du har lovet at reagere på (promisedNext), så GØR det nu.
        notableKillsSinceLastCalls: w.recentNotableKills(now),
        factionsAtWar: warPairs(this.world.state),
        createdPlaces: Object.values(PLACES).map((p) => ({ id: p.id, name: p.name, kind: p.kind, zone: p.zone })),
        createdNpcs: Object.values(NPCS).filter((n) => n.id.startsWith("gm")).map((n) => ({ id: n.id, name: n.name, title: n.title })),
        activeEvents: w.activeEvents(now).map((e) => ({ id: e.id, name: e.name, zone: e.zone, minutesLeft: Math.round((e.endsAt - now) / 60_000) })),
        alreadyCreated: generatedKinds,
      },
      worldInfo,
      catalog,
    };
    return `Current state of the world as JSON. Decide what, if anything, changes now, and answer with the JSON object only.\n${JSON.stringify(context)}`;
  }

  /** Anvender et gyldigt sæt ændringer, gemmer det og giver de andre besked. Returnerer en kort opsummering. */
  private async apply(batch: GmBatch, reason: string, by?: string): Promise<string[]> {
    const lines: string[] = [];
    for (const r of batch.relations) {
      this.world.shiftRelation(r.a, r.b, r.delta);
      lines.push(`${HOUSES[r.a].name} og ${HOUSES[r.b].name}: forholdet ${r.delta > 0 ? "bedres" : "forværres"} (${r.delta > 0 ? "+" : ""}${r.delta}).`);
    }
    const c = batch.content;
    registerGenerated(c);
    for (const m of c.monsters) {
      const sp = c.spawns.find((row) => row.id === m.kind);
      lines.push(`Nyt monster: ${m.name} (niveau ${m.level})${sp && isZoneId(sp.zone) ? ` – ${fullPlaceName(sp.zone, sp.x, sp.z)}` : ""}.`);
    }
    for (const p of c.places) lines.push(`Nyt sted: ${p.name} (${PLACE_KIND_NAMES[p.kind]}) – ${fullPlaceName(p.zone, p.x, p.z)}.`);
    for (const n of c.npcs) lines.push(`Ny NPC: ${n.name}, ${n.title} – ${fullPlaceName(n.zone ?? "start", n.x, n.z)}.`);
    if (batch.tweaks?.length) {
      applyTweaks(batch.tweaks);
      for (const t of batch.tweaks) lines.push(`Justeret: ${describeTweak(t)}.`);
    }
    for (const i of c.items) lines.push(`Ny genstand: ${i.name} (${i.rarity}, niveau ${i.level}).`);
    for (const q of c.quests) lines.push(`Ny quest: ${q.name}.`);
    for (const n of batch.news) {
      this.world.addLog(n);
      lines.push(`Nyt: ${n}`);
    }
    const started: ActiveEvent[] = [];
    const startNews: string[] = [];
    for (const ev of batch.events ?? []) {
      if (!this.world.canStartEvent()) {
        lines.push(`(begivenheden "${ev.name}" sprunget over: der kører allerede ${EVENT_MAX_ACTIVE})`);
        continue;
      }
      if (this.world.activeEvents().some((a) => a.id === ev.id)) continue;
      started.push(this.world.startEvent(ev));
      startNews.push(ev.startNews);
      const clash = clashOf(ev, this.world.state);
      if (clash) lines.push(`Kamp ventes: ${clash}.`);
      lines.push(`Begivenhed: ${ev.name} (${ev.minutes} min) – ${fullPlaceName(ev.zone, ev.x, ev.z)}${ev.spawn ? `, bølge: ${ev.spawn.members[0]?.count}× ${MONSTERS[ev.spawn.members[0]?.kind ?? ""]?.name ?? "?"}` : ""}${ev.xpBonus ? `, +${Math.round(ev.xpBonus * 100)} % erfaring` : ""}${ev.goldBonus ? `, +${Math.round(ev.goldBonus * 100)} % guld` : ""}.`);
    }
    if (batch.weather && this.weather) {
      this.weather.set(batch.weather.id, batch.weather.minutes, "spilmester");
      lines.push(`Vejret: ${this.weather.name} (${batch.weather.minutes} min).`);
    }
    const arcLines = this.world.applyArcs(batch.arcs ?? [], (m) => lines.push(`(afvist: ${m})`));
    lines.push(...arcLines);
    const notesChanged = !!batch.notes && this.world.setNotes(batch.notes);
    if (notesChanged) lines.push(`Spilmesteren opdaterede sin huskeliste (${batch.notes?.length ?? 0} noter).`);
    const nothing = !notesChanged && !batch.weather && arcLines.length === 0 && started.length === 0 && !batch.tweaks?.length && c.places.length + c.npcs.length === 0 && batch.relations.length + batch.news.length + c.monsters.length + c.items.length + c.quests.length === 0;
    if (nothing) return [...lines, "Spilmesteren ændrede ingenting denne gang."];
    this.world.addLog(`Spilmesteren greb ind (${reason}${by ? `, bedt af ${by}` : ""}).`);
    await this.store.saveGmRun(this.world.session.id, reason + (by ? `:${by}` : ""), batch);
    await this.world.flush();
    emitGmApplied({ news: [...startNews, ...batch.news], content: c, events: started, tweaked: !!batch.tweaks?.length });
    return lines;
  }
}

/** Hvor mange af de seneste kald i træk (nyeste først) der kun har været tekst. */
function callsOnlyRumours(recent: Array<{ tangible: boolean }>): number {
  let n = 0;
  for (let i = recent.length - 1; i >= 0 && !recent[i]!.tangible; i--) n++;
  return n;
}

function diffCounters(now: GmBatchCounters, before: GmBatchCounters) {
  const out: Record<string, number> = {
    quests: now.quests - (before.quests ?? 0),
    damage: now.damage - (before.damage ?? 0),
    healing: now.healing - (before.healing ?? 0),
  };
  for (const k of Object.keys(now.kills)) out[`kills_${k}`] = (now.kills[k] ?? 0) - (before.kills?.[k] ?? 0);
  return out;
}
type GmBatchCounters = { quests: number; damage: number; healing: number; kills: Record<string, number> };

/** Finder JSON-objektet i et svar (også hvis det står i en kodeblok eller har tekst omkring). */
export function extractJson(text: string): unknown | undefined {
  const t = text.trim();
  const candidates = [t, t.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "")];
  const open = t.indexOf("{");
  const close = t.lastIndexOf("}");
  if (open >= 0 && close > open) candidates.push(t.slice(open, close + 1));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === "object" && !Array.isArray(v)) return v;
    } catch {
      /* næste forsøg */
    }
  }
  return undefined;
}

/**
 * Kalder Claude Code CLI'en (abonnementet) uden værktøjer, uden adgang til projektet (tom mappe) og
 * uden serverens hemmeligheder i miljøet. Prompten gives på stdin. `GM_COMMAND` kan pege på en anden kommando.
 */
export function cliRunner(timeoutMs: number, command = process.env.GM_COMMAND || "claude", model = process.env.GM_MODEL): GmRunner {
  return (prompt, system) =>
    new Promise<string>((resolve, reject) => {
      const cwd = fs.mkdtempSync(path.join(os.tmpdir(), "gm-"));
      // Systemprompten (bibel + skema) er lang nok til at sprænge Windows' grænse for kommandolinjen (ENAMETOOLONG),
      // så den gives som fil i stedet for som argument.
      const systemFile = path.join(cwd, "system.txt");
      fs.writeFileSync(systemFile, system);
      const args = [
        "-p",
        "--output-format", "json",
        "--tools", "",
        "--no-session-persistence",
        "--setting-sources", "project",
        "--disable-slash-commands",
        "--max-turns", "1",
        "--system-prompt-file", systemFile,
        ...(model ? ["--model", model] : []),
      ];
      // Kun det, CLI'en skal bruge for at logge ind; ikke DATABASE_URL og andre hemmeligheder.
      const env: NodeJS.ProcessEnv = {};
      for (const key of [
        "PATH", "HOME", "USERPROFILE", "LANG", "TMPDIR", "XDG_CONFIG_HOME",
        // Windows: uden disse kan CLI'en ikke finde sin login, sine mapper eller systemet og hænger.
        "SystemRoot", "SYSTEMROOT", "windir", "ComSpec", "PATHEXT", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "HOMEDRIVE", "HOMEPATH", "USERNAME", "ProgramData", "ProgramFiles", "ProgramFiles(x86)",
      ]) if (process.env[key]) env[key] = process.env[key];
      for (const [k, v] of Object.entries(process.env)) if (/^(ANTHROPIC_|CLAUDE_)/.test(k) && v) env[k] = v;
      const debug = process.env.GM_DEBUG === "1";
      if (debug) console.log(`[GM_DEBUG] ${command} ${args.map((a) => (a.length > 60 ? `${a.slice(0, 20)}…` : JSON.stringify(a))).join(" ")} (prompt ${prompt.length} tegn, system ${system.length} tegn)`);
      const child = spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      if (debug) child.on("spawn", () => console.log(`[GM_DEBUG] startet, pid ${child.pid}`));
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        const hint = err.trim() ? `; CLI'en skrev: ${err.trim().slice(0, 200)}` : out ? `; CLI'en havde skrevet ${out.length} tegn` : "; CLI'en skrev intet";
        reject(new Error(`timeout efter ${Math.round(timeoutMs / 1000)} s${hint}`));
      }, timeoutMs);
      const done = (fn: () => void) => {
        clearTimeout(timer);
        fs.rmSync(cwd, { recursive: true, force: true });
        fn();
      };
      child.stdout.on("data", (d: Buffer) => {
        if (out.length < 1_000_000) out += d.toString();
      });
      child.stderr.on("data", (d: Buffer) => {
        if (err.length < 4000) err += d.toString();
        if (debug) console.log(`[GM_DEBUG] stderr: ${d.toString().slice(0, 300)}`);
      });
      child.on("error", (e) => done(() => reject(e)));
      child.on("close", (code) =>
        done(() => {
          if (code !== 0) return reject(new Error(`CLI'en afsluttede med kode ${code}: ${err.trim().slice(0, 200)}`));
          try {
            const parsed = JSON.parse(out) as { result?: unknown; is_error?: boolean };
            if (parsed.is_error) return reject(new Error(String(parsed.result ?? "fejl").slice(0, 200)));
            resolve(typeof parsed.result === "string" ? parsed.result : out);
          } catch {
            resolve(out);
          }
        }),
      );
      child.stdin.on("error", () => {});
      child.stdin.end(prompt);
    });
}

/**
 * Ved start: genstande fra alle sessioner lægges ind (så ingen figur mister noget), og resten
 * (monstre, bytte, quests, pladser) fra den valgte session.
 */
export async function loadGeneratedContent(store: Store, sessionId: number): Promise<{ items: number; content: GeneratedContent }> {
  const runs = await store.listGmRuns();
  let items = 0;
  const mine = emptyGenerated();
  const tweaksToApply: Tweak[] = [];
  for (const run of runs) {
    const batch = (run.content as Partial<GmBatch> | null)?.content as Partial<GeneratedContent> | undefined;
    if (!batch) continue;
    const list = sanitizeGeneratedItems(Array.isArray(batch.items) ? batch.items : []);
    registerGeneratedItems(list);
    items += list.length;
    if (run.sessionId === sessionId && !(run.content as { undone?: boolean } | null)?.undone) {
      mergeGenerated(mine, {
        items: [],
        monsters: (batch.monsters ?? []) as GeneratedContent["monsters"],
        loot: (batch.loot ?? []) as GeneratedContent["loot"],
        gear: (batch.gear ?? []) as GeneratedContent["gear"],
        quests: (batch.quests ?? []) as GeneratedContent["quests"],
        spawns: (batch.spawns ?? []) as GeneratedContent["spawns"],
        npcs: (batch.npcs ?? []) as GeneratedContent["npcs"],
        places: sanitizePlaces(batch.places),
      });
      const t = (run.content as Partial<GmBatch> | null)?.tweaks;
      if (Array.isArray(t)) tweaksToApply.push(...t);
    }
  }
  const ids = new Set<string>([...mine.monsters.map((m) => m.kind), ...mine.quests.map((q) => q.id), ...mine.spawns.map((x) => x.id), ...mine.npcs.map((n) => n.id)]);
  const checked = crossCheck(mine, (id) => ids.has(id), (w) => console.warn(`[spilmester] ${w}`));
  registerGenerated(checked);
  // Justeringerne lægges ind sidst, så de rammer både de skabte og de oprindelige monstre og NPC'er.
  applyTweaks(buildTweaks(tweaksToApply));
  return { items, content: checked };
}

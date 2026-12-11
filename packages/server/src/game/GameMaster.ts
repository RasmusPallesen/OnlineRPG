import {
  HOUSES,
  HOUSE_IDS,
  ITEMS,
  MONSTERS,
  NPCS,
  SPAWNS,
  GM_FACTIONS,
  GM_MAX_ITEMS,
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
  GM_MAX_RELATION_STEP,
  buildGmBatch,
  applyTweaks,
  buildTweaks,
  describeTweak,
  sanitizePlaces,
  PLACES,
  PLACE_KIND_NAMES,
  GM_MAX_PLACES,
  GM_NPC_SHOP_MAX,
  PLACE_KINDS,
  GM_MAX_NPCS,
  GM_MAX_TWEAKS,
  factionsAtWar,
  FACTION_IDS,
  FACTIONS,
  crossCheck,
  fullPlaceName,
  isZoneId,
  runView,
  type GmPlace,
  type GmReport,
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
import { emitGmApplied } from "./gmBus";
import type { WorldService } from "./WorldService";

/** Hvad spilmesteren ser af de spillere, der er online (kun tal). */
export interface OnlineSnapshot {
  count: number;
  maxLevel: number;
  avgLevel: number;
}

/** Kører ét kald: tager prompten og returnerer AI'ens svartekst. Kan udskiftes (tests). */
export type GmRunner = (prompt: string, system: string) => Promise<string>;

export interface GmOptions {
  /** Hvor tit spilmesteren kaldes af sig selv (ms). Standard 30 minutter. */
  intervalMs: number;
  /** Højst så længe må et kald vare (ms). */
  timeoutMs: number;
  /** Mindste tid mellem to kald (også manuelle), i ms. */
  minGapMs: number;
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

export const GM_DEFAULTS: GmOptions = { intervalMs: 30 * 60_000, timeoutMs: 180_000, minGapMs: 60_000 };

export interface GmResult {
  ok: boolean;
  /** Linjer til den, der bad om kaldet (eller loggen). */
  lines: string[];
}

/** De faste grundregler. Fortællingen, tonen og eksemplerne ligger i bibelen (packages/server/gm/*.md). */
const SYSTEM_PROMPT = `You are the game master of a browser fantasy RPG set in the Danish village of Lindevang. Four great houses are locked in an eternal war and no house may win.
You never write code and you never act outside the JSON format. You answer with ONE JSON object and nothing else (no markdown, no commentary).
All names and texts you write are in Danish. You are given only numbers and ids, never player names. Your "memory" (notes and recentCalls) is yours: use it to tell connected stories over time.
Your guide to the world, the houses, the tone and the rules of the game follows. Obey it.`;

const SCHEMA_TEXT = `JSON schema of your answer (all fields optional; use only ids from "catalog"):
{
  "news": ["short Danish rumour or headline (max 200 chars)"],            // up to ${GM_MAX_NEWS}
  "relations": [{"a":"<house id>","b":"<other house id>","delta":-${GM_MAX_RELATION_STEP}..${GM_MAX_RELATION_STEP}}],  // up to ${GM_MAX_RELATIONS}; negative = more hostile
  "items": [{"key":"snake_case_key","name":"Danish name","description":"short","base":"<catalog item id>","level":1..${GM_MAX_LEVEL},"rarity":"uncommon|rare|epic","stats":{"power":n,"armor":n,"health":n,"str":n,"res":n,"agi":n,"int":n,"wis":n,"cha":n}}],   // up to ${GM_MAX_ITEMS}; slot, class, look come from "base"; stats are scaled down if over budget
  "monsters": [{"key":"snake_case_key","name":"Danish name","template":"<catalog monster kind>","level":1..${GM_MAX_LEVEL},"faction":"${GM_FACTIONS.join("|")}","power":0.7..1.4,"scale":0.8..1.6,"rare":false,"near":"<catalog spawn id>","count":1..4,
                "loot":{"gold":[min,max],"items":[{"id":"<item id or key of an item above>","chance":0..1}]},"gear":{"mainHand":"<item id or key>","offHand":"...","head":"...","chest":"...","legs":"..."}}],   // up to ${GM_MAX_MONSTERS}; look, attacks and stats derive from template+level
  "places": [{"key":"snake_case_key","name":"Danish name","description":"short","kind":"${PLACE_KINDS.join("|")}","near":"<catalog spawn id or an existing place id>"}],   // up to ${GM_MAX_PLACES}: a new named place (shows on the players' compass as a flag; can be used as "near" below, also in the same answer by its key)
  "npcs": [{"key":"snake_case_key","name":"Danish name (max 24)","title":"Danish title","model":"knight|barbarian|rogue|mage|priest","near":"<spawn id or place key/id>","greeting":"what they say (Danish)","faction":"lindevang|hedevogterne|fredlose","equipment":{"mainHand":"<item id>","offHand":"...","head":"...","chest":"...","legs":"..."},
            "shop":["<item id>"]}],   // up to ${GM_MAX_NPCS}: a new person standing near the place. shop is optional (max ${GM_NPC_SHOP_MAX} common/uncommon items); they can give quests (use their key as "giver")
  "tweaks": [{"target":"monster","id":"<monster kind>","hp":0.7..1.5,"damage":0.7..1.5,"xp":0.7..1.5,"aggro":0.7..1.5},{"target":"npc","id":"<npc id>","title":"...","greeting":"..."}],   // up to ${GM_MAX_TWEAKS}: change something that already exists. Factors are relative to the ORIGINAL (not stackable); elite/rare monsters only 0.85..1.25
  "events": [{"key":"snake_case_key","name":"Danish name","description":"what is happening","near":"<catalog spawn id: where it happens>","minutes":${EVENT_MIN_MINUTES}..${EVENT_MAX_MINUTES},
              "startNews":"what people hear when it begins","endNews":"what people hear when it ends",
              "wave":{"monster":"<catalog monster kind or key above>","count":1..${EVENT_MAX_WAVE}},"xpBonus":0..${EVENT_MAX_BONUS},"goldBonus":0..${EVENT_MAX_BONUS}}],   // up to ${GM_MAX_EVENTS} per call, and at most ${EVENT_MAX_ACTIVE} running at once ("world.activeEvents"). It ends by itself; the wave stands at the place until then (respawning), the bonuses apply to kills in that zone. wave and bonuses are optional
  "notes": ["your own plans and storylines to continue in later calls, Danish, max ${WORLD_NOTE_LENGTH} chars each"],   // up to ${WORLD_NOTES_MAX}. If the field is present it REPLACES your old notes (include the ones you keep); omit it to keep them all
  "quests": [{"key":"snake_case_key","name":"Danish name","giver":"<catalog npc id>","level":1..${GM_MAX_LEVEL},"summary":"...","offer":"...","progress":"...","complete":"...","kill":{"monster":"<monster kind or key above>","count":1..12},"rewards":{"xp":n,"gold":n,"items":[{"id":"<item id or key>","n":1}],"houses":{"<house id>":-200..200}}}]   // up to ${GM_MAX_QUESTS}
}
Monsters keep a fixed level (they do not scale with players): choose levels near the players' range (world.maxLevel - 3 .. world.maxLevel + 2) so threats fit the current strength of the players.`;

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
  /** Tidspunktet for næste automatiske kald (ms), eller 0 når timeren ikke kører. */
  private nextAt = 0;

  constructor(
    private readonly store: Store,
    private readonly world: WorldService,
    private readonly online: () => OnlineSnapshot,
    private readonly runner: GmRunner,
    private readonly options: GmOptions = GM_DEFAULTS,
  ) {}

  /** Starter timeren: ét kald hver `intervalMs`, men kun når der er spillere online (det sparer abonnementet). */
  start() {
    this.nextAt = Date.now() + this.options.intervalMs;
    this.timer = setInterval(() => {
      this.nextAt = Date.now() + this.options.intervalMs;
      if (this.disabled) return;
      if (this.online().count === 0) {
        console.log("[spilmester] ingen spillere online: springer kaldet over");
        return;
      }
      void this.run("timer").then((r) => {
        for (const line of r.lines) console.log(`[spilmester] ${line}`);
      });
    }, this.options.intervalMs);
    this.timer.unref();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.nextAt = 0;
  }

  /** Rapporten til GM-skærmen: dagbogen, husene, kaldene i den aktive session og hvor det skabte står. */
  async report(): Promise<GmReport> {
    const w = this.world.summary();
    const runs = (await this.store.listGmRuns()).filter((r) => r.sessionId === w.session);
    const places: GmPlace[] = [];
    for (const r of runs) {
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
      notes: [...this.world.notes],
      events: this.world.activeEvents().map((e) => ({ id: e.id, name: e.name, description: e.description, zone: e.zone, x: e.x, z: e.z, place: fullPlaceName(e.zone, e.x, e.z), startsAt: e.startsAt, endsAt: e.endsAt, xpBonus: e.xpBonus, goldBonus: e.goldBonus, wave: e.spawn ? `${e.spawn.members[0]?.count}× ${MONSTERS[e.spawn.members[0]?.kind ?? ""]?.name ?? "?"}` : "" })),
      log: this.world.fullLog(),
      runs: runs.slice(-25).reverse().map((r) => runView(r.id, r.at.getTime(), r.reason, r.content)),
      places,
      landmarks: Object.values(PLACES).map((p) => ({ id: p.id, name: p.name, kind: p.kind, zone: p.zone, x: p.x, z: p.z, place: fullPlaceName(p.zone, p.x, p.z), description: p.description })),
      npcs: Object.values(NPCS).filter((n) => n.id.startsWith("gm")).map((n) => ({ id: n.id, name: n.name, title: n.title, zone: n.zone ?? "start", x: n.x, z: n.z, place: fullPlaceName(n.zone ?? "start", n.x, n.z) })),
      nextAt: this.disabled ? 0 : this.nextAt,
    };
  }

  /** Udfører ét kald og anvender svaret. Ændrer aldrig noget, hvis kaldet eller svaret er ugyldigt. */
  async run(reason: "timer" | "manual", by?: string): Promise<GmResult> {
    if (this.running) return { ok: false, lines: ["Spilmesteren er allerede i gang."] };
    const wait = this.lastRunAt + this.options.minGapMs - Date.now();
    if (wait > 0) return { ok: false, lines: [`Spilmesteren hviler: vent ${Math.ceil(wait / 1000)} s.`] };
    this.running = true;
    this.lastRunAt = Date.now();
    try {
      const prompt = await this.buildPrompt();
      const bible = loadBible();
      const answer = await this.runner(prompt, `${SYSTEM_PROMPT}${bible ? `\n\n# BIBLE\n\n${bible}` : ""}\n\n${SCHEMA_TEXT}`);
      const raw = extractJson(answer);
      if (raw === undefined) return { ok: false, lines: ["Spilmesteren svarede ikke med gyldig JSON; intet ændret."] };
      const { batch, warnings } = buildGmBatch(raw, this.world.session.id);
      const lines = await this.apply(batch, reason, by);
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

  private async buildPrompt(): Promise<string> {
    const w = this.world;
    const s = w.state;
    const counters = JSON.stringify(s.counters);
    const previous = this.lastCounters ? JSON.parse(this.lastCounters) : null;
    this.lastCounters = counters;
    const players = this.online();
    const generatedKinds = Object.keys(MONSTERS).filter((k) => k.startsWith("gm"));
    const catalog = {
      monsters: Object.values(MONSTERS)
        .filter((m) => !m.elite && !m.rare)
        .map((m) => ({ kind: m.kind, name: m.name, level: m.level, faction: m.faction })),
      items: Object.values(ITEMS)
        .filter((i) => i.kind === "equipment" && i.slot && !i.id.startsWith("gm"))
        .map((i) => ({ id: i.id, slot: i.slot, level: i.level, rarity: i.rarity, ...(i.twoHanded ? { twoHanded: true } : {}), ...(i.classes ? { classes: i.classes } : {}) })),
      npcs: Object.values(NPCS).map((n) => ({ id: n.id, name: n.name, title: n.title })),
      spawns: Object.values(SPAWNS)
        .filter((r) => r.enabled && !r.id.startsWith("gm"))
        .map((r) => ({ id: r.id, zone: r.zone, factions: [...new Set(r.members.map((m) => MONSTERS[m.kind]?.faction).filter(Boolean))] })),
    };
    const sessionId = w.session.id;
    const now = Date.now();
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
        };
      });
    const context = {
      session: w.session.label,
      memory: { notes: w.notes, recentCalls },
      houses: HOUSE_IDS.map((id) => ({ id, name: HOUSES[id].name })),
      world: {
        maxLevel: players.maxLevel,
        avgLevel: Math.round(players.avgLevel * 10) / 10,
        playersOnline: players.count,
        relations: s.relations,
        strength: s.strength,
        countersTotal: s.counters,
        countersSinceLastCall: previous ? diffCounters(s.counters, previous) : "(first call this run)",
        recentLog: s.log.slice(-6).map((e) => e.text),
        factionsAtWar: warPairs(this.world.state),
        createdPlaces: Object.values(PLACES).map((p) => ({ id: p.id, name: p.name, kind: p.kind, zone: p.zone })),
        createdNpcs: Object.values(NPCS).filter((n) => n.id.startsWith("gm")).map((n) => ({ id: n.id, name: n.name, title: n.title })),
        activeEvents: w.activeEvents(now).map((e) => ({ id: e.id, name: e.name, zone: e.zone, minutesLeft: Math.round((e.endsAt - now) / 60_000) })),
        alreadyCreated: generatedKinds,
      },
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
    const notesChanged = !!batch.notes && this.world.setNotes(batch.notes);
    if (notesChanged) lines.push(`Spilmesteren opdaterede sin huskeliste (${batch.notes?.length ?? 0} noter).`);
    const nothing = !notesChanged && started.length === 0 && !batch.tweaks?.length && c.places.length + c.npcs.length === 0 && batch.relations.length + batch.news.length + c.monsters.length + c.items.length + c.quests.length === 0;
    if (nothing) return [...lines, "Spilmesteren ændrede ingenting denne gang."];
    this.world.addLog(`Spilmesteren greb ind (${reason}${by ? `, bedt af ${by}` : ""}).`);
    await this.store.saveGmRun(this.world.session.id, reason + (by ? `:${by}` : ""), batch);
    await this.world.flush();
    emitGmApplied({ news: [...startNews, ...batch.news], content: c, events: started, tweaked: !!batch.tweaks?.length });
    return lines;
  }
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
      const args = [
        "-p",
        "--output-format", "json",
        "--tools", "",
        "--no-session-persistence",
        "--setting-sources", "project",
        "--disable-slash-commands",
        "--max-turns", "1",
        "--system-prompt", system,
        ...(model ? ["--model", model] : []),
      ];
      // Kun det, CLI'en skal bruge for at logge ind; ikke DATABASE_URL og andre hemmeligheder.
      const env: NodeJS.ProcessEnv = {};
      for (const key of ["PATH", "HOME", "USERPROFILE", "LANG", "TMPDIR", "XDG_CONFIG_HOME"]) if (process.env[key]) env[key] = process.env[key];
      for (const [k, v] of Object.entries(process.env)) if (/^(ANTHROPIC_|CLAUDE_)/.test(k) && v) env[k] = v;
      const child = spawn(command, args, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
      let out = "";
      let err = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error(`timeout efter ${Math.round(timeoutMs / 1000)} s`));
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
    if (run.sessionId === sessionId) {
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

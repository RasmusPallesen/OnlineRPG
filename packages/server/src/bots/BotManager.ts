import { fork, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CLASSES, currentContent, placeName, randomAppearance, type ZoneId } from "@onlinerpg/shared";
import type { AccountService } from "../auth/AccountService";
import { hashPassword } from "../auth/password";
import type { CharacterRecord } from "../data/store";
import type { PlayerEntity } from "../game/PlayerEntity";
import type { OnlineCharacters } from "../rooms/OnlineCharacters";
import { TACTIC_TEXT, loreLines, type LoreData } from "./lore";
import type { BotReport, BotSeat, FromBots, ToBots } from "./protocol";
import { BOT_NAMES, DEFAULT_BOTS, MAX_BOTS, botPlans, botProgress, botUsername, type BotPlan } from "./roster";

/** Bottenes login gælder så længe; de slettes også, når bottene stoppes. */
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
/** Så længe får bottene til at logge ud, før processen lukkes. */
const STOP_MS = 6000;
/** Rummets regnetid pr. trin huskes for de seneste 60 s (60 trin i sekundet). */
const TICKS_KEPT = 3600;
const TICK_BUDGET_MS = 1000 / 60;

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Bots findes kun på en udviklers egen maskine: aldrig med NODE_ENV=production (som Docker-billedet sætter), og aldrig
 * når databasen ligger på en anden maskine.
 */
export function botsAllowed(env: Readonly<Record<string, string | undefined>>): boolean {
  if (env.NODE_ENV === "production") return false;
  if (!env.DATABASE_URL) return true;
  try {
    return LOCAL_HOSTS.includes(new URL(env.DATABASE_URL).hostname);
  } catch {
    return false;
  }
}

/** Det, manageren skal bruge af processen, bottene kører i (testene har deres egen). */
export type BotProcess = Pick<ChildProcess, "send" | "on" | "kill">;

/** Botprocessen får kun det af miljøet, Node selv skal bruge: ingen adgang til databasen og ingen nøgler. */
function spawnBots(): BotProcess {
  const script = fileURLToPath(new URL("./run.ts", import.meta.url));
  if (!existsSync(script)) throw new Error("Bots kan kun startes med pnpm dev.");
  const env = Object.fromEntries(["PATH", "Path", "SystemRoot", "TEMP", "TMP", "HOME"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
  return fork(script, [], { execArgv: ["--import", import.meta.resolve("tsx")], env });
}

/** En bot, der er i spillet lige nu: figuren i zonen og en vej til at flytte den. */
interface Presence {
  player: PlayerEntity;
  zone: ZoneId;
  teleport: (x: number, z: number) => void;
}

interface Entry {
  seat: BotSeat;
  report: BotReport | null;
  presence: Presence | null;
  /** Så mange gange er den blevet hjulpet fri. */
  stuck: number;
}

/**
 * Starter, stopper og holder øje med de simulerede spillere (/bots). Manageren gør figurerne klar i databasen, og en
 * særskilt proces (run.ts) logger dem ind som almindelige spillere.
 */
export class BotManager {
  private entries: Entry[] = [];
  private byCharacter = new Map<number, Entry>();
  private process: BotProcess | null = null;
  /** Det, bottene har lært (botnummer → viden). Huskes, til serveren genstarter, eller figurerne slettes. */
  private readonly memories = new Map<number, LoreData>();
  private busy = false;
  private startedAt = 0;
  private readonly ticks: number[] = [];
  private tickAt = 0;
  /** Administratorer, der følger en bot (brugernavn → bottens figur). */
  private readonly followers = new Map<string, number>();

  constructor(
    private readonly accounts: AccountService,
    private readonly online: OnlineCharacters,
    private readonly url: string,
    private readonly spawn: () => BotProcess = spawnBots,
  ) {}

  get running(): boolean {
    return this.process !== null || this.busy;
  }

  isBot(characterId: number): boolean {
    return this.byCharacter.has(characterId);
  }

  /** Gør `n` bots klar og sætter dem i gang. Returnerer beskeden til chatten. */
  async start(n = DEFAULT_BOTS): Promise<string> {
    if (this.running) return "Der er allerede bots i gang. Skriv /bots stop først.";
    this.busy = true;
    try {
      const plans = botPlans(Math.min(Math.max(Math.round(n), 1), MAX_BOTS));
      const ready: Array<{ plan: BotPlan; character: CharacterRecord; token: string }> = [];
      // Kodeordet er tilfældigt og bliver ikke gemt nogen steder: ingen kan logge ind på kontiene udefra.
      const password = await hashPassword(crypto.randomUUID() + crypto.randomUUID());
      for (const plan of plans) ready.push({ plan, ...(await this.prepare(plan, password)) });
      const names = new Map(ready.map((r) => [r.plan.no, r.character.name]));
      this.entries = ready.map(({ plan, character, token }) => ({
        seat: { no: plan.no, characterId: character.id, name: character.name, model: plan.model, level: plan.level, token, leader: plan.leader === null ? null : names.get(plan.leader)!, lore: this.memories.get(plan.no) },
        report: null,
        presence: null,
        stuck: 0,
      }));
      this.byCharacter = new Map(this.entries.map((e) => [e.seat.characterId, e]));
      const child = this.spawn();
      this.process = child;
      this.startedAt = Date.now();
      this.ticks.length = 0;
      this.tickAt = 0;
      child.on("message", (m) => this.receive(m as FromBots));
      child.on("error", (err) => console.error("[bots]", err));
      child.on("exit", (code) => void this.ended(child, code));
      child.send({ type: "start", url: this.url, content: currentContent(), seats: this.entries.map((e) => e.seat) } satisfies ToBots);
      console.log(`[bots] ${this.entries.length} bots logger ind`);
      return `${this.entries.length} bots logger ind i Dalen i løbet af et halvt minut. Skriv /bots for overblikket og /bots liste for dem alle.`;
    } catch (err) {
      console.error("[bots] kunne ikke starte:", err);
      this.entries = [];
      this.byCharacter.clear();
      return `Bottene kunne ikke startes: ${err instanceof Error ? err.message : String(err)}`;
    } finally {
      this.busy = false;
    }
  }

  /** Kontoen og en frisk figur på planens niveau. Rører kun kontiene simbot_NN. */
  private async prepare(plan: BotPlan, passwordHash: string): Promise<{ character: CharacterRecord; token: string }> {
    const { store } = this.accounts;
    const username = botUsername(plan.no);
    const account = (await store.findAccountByUsername(username)) ?? (await store.createAccount(username, passwordHash));
    if (!account) throw new Error(`kontoen ${username} kunne ikke oprettes`);
    let character: CharacterRecord | undefined;
    for (const c of await store.listCharacters(account.id)) {
      if (this.online.isOnline(c.id)) throw new Error(`${c.name} er ikke logget helt ud endnu. Prøv igen om lidt.`);
      if (!character && c.model === plan.model) character = c;
      else await store.deleteCharacter(account.id, c.id);
    }
    // Navnene er almindelige, så et af dem kan være taget af en rigtig figur.
    const names = [...BOT_NAMES.slice(plan.no - 1), ...BOT_NAMES.slice(0, plan.no - 1)];
    const sex = plan.no % 2 ? "male" : "female";
    for (const name of names.flatMap((n, i) => (i === 0 ? [n, `${n}-bot`] : [`${n}-bot`]))) {
      if (character) break;
      const made = await store.createCharacter(account.id, name, plan.model, randomAppearance(sex, plan.no * 97), 1);
      if (made.ok) character = made.character;
      else if (made.reason === "limit_reached") throw new Error(`kontoen ${username} har allerede en figur`);
    }
    if (!character) throw new Error("der er ikke flere ledige navne");
    await store.saveCharacters([botProgress(plan, character.id)]);
    return { character, token: await this.accounts.issueToken(account.id, TOKEN_TTL_MS) };
  }

  private receive(message: FromBots) {
    if (message.type === "report") {
      for (const r of message.bots) {
        const e = this.byCharacter.get(r.characterId);
        if (e) e.report = r;
      }
      return;
    }
    const e = this.byCharacter.get(message.characterId);
    if (message.type === "lore") return void (e && this.memories.set(e.seat.no, message.lore));
    if (!e?.presence) return;
    const { x, z } = e.presence.player.state;
    e.stuck++;
    // Stedet i loggen: er det en fejl i kortet, vil en rigtig spiller også kunne komme til at sidde fast her.
    console.warn(`[bots] ${e.seat.name} sad fast ved x ${Math.round(x)}, z ${Math.round(z)} (${message.goal}) og er flyttet hjem`);
    e.presence.teleport(...this.homeOf(e));
  }

  private homeOf(e: Entry): [number, number] {
    const at = botProgress({ no: e.seat.no, model: e.seat.model, level: e.seat.level, leader: null }, 0).position;
    return [at.x, at.z];
  }

  /** Logger bottene ud og lukker deres proces. */
  async stop(): Promise<string> {
    const child = this.process;
    if (!child) return this.busy ? "Bottene er ved at blive gjort klar. Prøv igen om lidt." : "Der er ingen bots i gang.";
    const n = this.entries.length;
    const gone = new Promise<void>((resolve) => child.on("exit", () => resolve()));
    child.send({ type: "stop" } satisfies ToBots, () => {});
    const timer = setTimeout(() => child.kill(), STOP_MS);
    await gone;
    clearTimeout(timer);
    return `${n} bots er logget ud.`;
  }

  private async ended(child: BotProcess, code: number | null) {
    if (this.process !== child) return;
    this.process = null;
    this.followers.clear();
    console.log(`[bots] stoppet${code ? ` uventet (kode ${code})` : ""}`);
    for (const e of this.entries) await this.accounts.logout(e.seat.token).catch(() => {});
  }

  /** Sletter bottenes figurer. Kontiene bliver, men er tomme. */
  async clear(): Promise<string> {
    if (this.running) return "Stop bottene først med /bots stop.";
    const { store } = this.accounts;
    let deleted = 0;
    for (let no = 1; no <= MAX_BOTS; no++) {
      const account = await store.findAccountByUsername(botUsername(no));
      if (!account) continue;
      for (const c of await store.listCharacters(account.id)) if (!this.online.isOnline(c.id) && (await store.deleteCharacter(account.id, c.id))) deleted++;
    }
    this.entries = [];
    this.byCharacter.clear();
    this.memories.clear();
    return deleted > 0 ? `${deleted} botfigurer er slettet.` : "Der er ingen botfigurer at slette.";
  }

  // --- Zonen melder ind ---

  /** En figur kom ind i en zone. Er det en bot, mærkes den, så den ikke tæller med i verdens tilstand. */
  attach(characterId: number, presence: Presence) {
    const e = this.byCharacter.get(characterId);
    if (!e) return;
    presence.player.bot = true;
    e.presence = presence;
  }

  detach(characterId: number, player: PlayerEntity) {
    const e = this.byCharacter.get(characterId);
    if (e?.presence?.player === player) e.presence = null;
  }

  /** Måler, hvor længe et trin i Dalen tager, mens bottene er i gang. */
  timed(step: () => void) {
    if (!this.process) return step();
    const from = performance.now();
    step();
    this.ticks[this.tickAt] = performance.now() - from;
    this.tickAt = (this.tickAt + 1) % TICKS_KEPT;
  }

  // --- Overvågning ---

  private find(who: string): Entry | undefined {
    const wanted = who.toLocaleLowerCase("da");
    return this.entries.find((e) => String(e.seat.no) === wanted || e.seat.name.toLocaleLowerCase("da") === wanted);
  }

  private byTheFire(): Entry | null {
    const sitting = this.entries.filter((e) => e.report?.fire && e.presence);
    const near = (e: Entry) => sitting.filter((o) => Math.hypot(o.presence!.player.state.x - e.presence!.player.state.x, o.presence!.player.state.z - e.presence!.player.state.z) < 10).length;
    return sitting.sort((a, b) => near(b) - near(a))[0] ?? null;
  }

  /** Hvor botten står, eller en besked om, hvorfor den ikke kan findes. */
  locate(who: string): { name: string; zone: ZoneId; x: number; z: number } | string {
    // "/bots gå bål": hen til det lejrbål, flest sidder ved.
    const e = who.toLocaleLowerCase("da") === "bål" ? this.byTheFire() : this.find(who);
    if (e === null) return "Ingen bots sidder ved et lejrbål lige nu.";
    if (!e) return `Der er ingen bot, der hedder ${who}. Skriv /bots liste for at se dem.`;
    if (!e.presence) return `${e.seat.name} er ikke i spillet lige nu.`;
    const { x, z } = e.presence.player.state;
    return { name: e.seat.name, zone: e.presence.zone, x, z };
  }

  follow(username: string, who: string | null): string {
    if (who === null) return this.followers.delete(username) ? "Du følger ikke længere en bot." : "Du følger ikke nogen bot.";
    const at = this.locate(who);
    if (typeof at === "string") return at;
    this.followers.set(username, this.entries.find((e) => e.seat.name === at.name)!.seat.characterId);
    return `Du følger ${at.name}. Skriv /bots følg stop for at holde op.`;
  }

  /** Hvor den bot, administratoren følger, står nu, eller null. */
  followed(username: string): { zone: ZoneId; x: number; z: number } | null {
    const id = this.followers.get(username);
    const p = id === undefined ? null : this.byCharacter.get(id)?.presence;
    return p ? { zone: p.zone, x: p.player.state.x, z: p.player.state.z } : null;
  }

  /** /bots: antal, tal for alle og serverens belastning. */
  overview(): string[] {
    if (this.busy) return ["Bottene er ved at blive gjort klar."];
    if (!this.process) return ["Der er ingen bots i gang. Skriv /bots start for at slippe 20 løs i Dalen."];
    const here = this.entries.filter((e) => e.presence);
    const sum = (f: (r: BotReport) => number) => this.entries.reduce((n, e) => n + (e.report ? f(e.report) : 0), 0);
    const minutes = Math.floor((Date.now() - this.startedAt) / 60_000);
    const dead = here.filter((e) => e.presence!.player.state.dead).length;
    const fighting = here.filter((e) => e.report?.doing.startsWith("slås")).length;
    return [
      `Bots: ${here.length} af ${this.entries.length} er i spillet (${minutes} min.). ${fighting} slås, ${dead} er døde.`,
      `I alt: ${sum((r) => r.kills)} drab, ${sum((r) => r.deaths)} dødsfald, ${sum((r) => r.quests)} quests klaret, ${sum((r) => r.looted)} ting samlet op, ${this.entries.reduce((n, e) => n + e.stuck, 0)} gange siddet fast.`,
      `Sammen: ${here.filter((e) => e.report?.fire).length} sidder ved et lejrbål nu. ${sum((r) => r.told)} historier fortalt, ${sum((r) => r.heard)} hørt, og de har hjulpet hinanden ${sum((r) => r.helped)} gange.`,
      this.load(),
    ];
  }

  private load(): string {
    if (this.ticks.length === 0) return "Serveren: ingen målinger endnu.";
    const t = [...this.ticks].sort((a, b) => a - b);
    const ms = (v: number) => v.toFixed(1).replace(".", ",");
    const mean = t.reduce((a, b) => a + b, 0) / t.length;
    const late = t.filter((v) => v > TICK_BUDGET_MS).length;
    return `Serveren, seneste minut: ${ms(mean)} ms pr. trin i snit, 95 % under ${ms(t[Math.floor(t.length * 0.95)]!)} ms, længste ${ms(t.at(-1)!)} ms (der er ${ms(TICK_BUDGET_MS)} ms til rådighed; ${late} trin var over). Hukommelse: ${Math.round(process.memoryUsage().rss / 1e6)} MB.`;
  }

  /** /bots liste: en linje pr. bot. */
  list(): string[] {
    if (!this.process) return this.overview();
    return this.entries.map((e) => {
      const { seat } = e;
      const s = e.presence?.player.state;
      if (!s) return `${seat.no}. ${seat.name}: ikke i spillet (${e.report?.doing ?? "venter på at logge ind"})`;
      return `${seat.no}. ${seat.name}, ${CLASSES[seat.model].name} ${s.level}, liv ${Math.round((100 * s.hp) / Math.max(1, s.maxHp))} %: ${s.dead ? "er død" : (e.report?.doing ?? "er lige kommet")} · x ${Math.round(s.x)}, z ${Math.round(s.z)}`;
    });
  }

  /** /bots navn: alt om én. */
  info(who: string): string[] {
    const e = this.find(who);
    const at = this.locate(who);
    if (!e || typeof at === "string") return [at as string];
    const { player } = e.presence!;
    const s = player.state;
    const r = e.report;
    const mates = this.entries.filter((o) => o !== e && o.seat.leader !== null && o.seat.leader === e.seat.leader).map((o) => o.seat.name);
    return [
      `${e.seat.name} (nr. ${e.seat.no}): ${CLASSES[e.seat.model].name} på niveau ${s.level} (begyndte på ${e.seat.level}), ${s.hp}/${s.maxHp} liv, ${s.resource}/${s.maxResource} kraft.`,
      `${r?.doing ?? "er lige kommet"} · ${placeName(at.zone, at.x, at.z)} (x ${Math.round(at.x)}, z ${Math.round(at.z)})${mates.length > 0 ? ` · i gruppe med ${mates.join(" og ")}` : ""}`,
      ...(r ? [`${r.kills} drab, ${r.deaths} dødsfald, ${r.quests} quests klaret, ${r.looted} ting samlet op, ${r.xp} erfaring, ${e.stuck} gange siddet fast. Aktive quests: ${Object.keys(player.quests.active).length}.`, `${r.told} historier fortalt, ${r.heard} hørt, ${r.helped} gange hjulpet andre. /bots viden ${e.seat.name} viser, hvad den har lært.`] : []),
    ];
  }

  /** /bots viden: det, alle har lært tilsammen, eller hvad én bot ved, og hvem den har det fra. */
  knowledge(who: string | null): string[] {
    if (who !== null) {
      const e = this.find(who);
      if (!e) return [`Der er ingen bot, der hedder ${who}. Skriv /bots liste for at se dem.`];
      const data = this.memories.get(e.seat.no);
      const lines = data ? loreLines(data, e.seat.name) : [];
      return lines.length > 0 ? [`Det ved ${e.seat.name}:`, ...lines] : [`${e.seat.name} har ikke lært noget endnu.`];
    }
    // Kun egne kampe: ellers talte en historie med hos alle, der har hørt den.
    const all = [...this.memories.values()].flatMap((m) => m.own);
    if (all.length === 0) return ["Bottene har ikke lært noget endnu."];
    const lines = loreLines({ own: all, heard: [] }, "").map((l) => l.replace(/\. Hørt fra .*$/, ""));
    const uses = Object.entries(TACTIC_TEXT).map(([id, t]) => {
      const used = all.filter((s) => s.tactic === id);
      const n = used.reduce((sum, s) => sum + s.n, 0);
      return n ? `${t.short} ${Math.round((100 * used.reduce((sum, s) => sum + s.wins, 0)) / n)} % af ${n}` : "";
    });
    return [`Bottenes kampe, lagt sammen. Vundet pr. taktik: ${uses.filter(Boolean).join(" · ")}.`, ...lines];
  }
}

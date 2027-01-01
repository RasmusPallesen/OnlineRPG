import { Client, type Room } from "@colyseus/sdk";
import {
  ABILITIES,
  FIREWOOD,
  GLOBAL_COOLDOWN,
  Inventory,
  ITEMS,
  LOOT_RANGE,
  MONSTERS,
  Msg,
  NPCS,
  NPC_INTERACT_RANGE,
  NO_ATTRIBUTES,
  POTION_COOLDOWN,
  QUESTS,
  QuestLog,
  attributePoints,
  baseKind,
  baseStandings,
  castCost,
  decodeStatuses,
  encodeInput,
  equipTarget,
  forwardVector,
  inHeavyArea,
  isMeleeAbility,
  isRangedAbility,
  MIN_RANGED_DISTANCE,
  isMonsterId,
  isNeutral,
  type Lines,
  type Skills,
  knownAbilities,
  meets,
  npcZone,
  rewardChoices,
  spentPoints,
  zoneRoomName,
  ZoneState,
  type AbilityDef,
  type AbilityRejected,
  type AttributeSnapshot,
  type CastEvent,
  type CombatEvent,
  type FactionSnapshot,
  type GroupInvite,
  type GroupSnapshot,
  type HeavyEvent,
  type InventorySnapshot,
  type LootAvailable,
  type MonsterState,
  type Navigation,
  type NpcDef,
  type PlayerState,
  type QuestDef,
  type QuestLogData,
  type Received,
  type RespawnPoint,
  type SpawnRow,
  type SpecId,
  type Standings,
  type TradeAction,
  type TradeSnapshot,
  type XpEvent,
} from "@onlinerpg/shared";
import { SEAT, type Gatherings, type Guest, type Meeting } from "./gathering";
import { Lore, TACTIC_TEXT, isGuard, isStun, isWeakening, tacticsFor, type Story, type Tactic } from "./lore";
import type { BotReport, BotSeat } from "./protocol";
import { nextHelp, type Friend } from "./support";
import { gearScore, mainStat, usable } from "./roster";
import { BOT_ZONE, campWith, campsFor, challengesFor, distance, drops, homeFor, questFits } from "./world";

type Point = { x: number; z: number };

/** Så langt (m) går botten ad gangen; vejfindingen kender kun terrænet nærmest. */
const LEG = 45;
/** Så mange skridt (60 i sekundet) må være sendt, uden at serveren har udført dem. */
const MAX_PENDING = 10;
/** Så langt (m) væk leder den efter et mål. */
const SIGHT = 60;
/** Et gruppemedlem går efter lederen, når der er længere end det (m). */
const FOLLOW = 12;
/** Kan botten ikke komme videre i så mange sekunder, bliver den hjulpet fri. */
const STUCK_SECONDS = 45;

const SMALL_TALK = [
  "Hej allesammen.", "Er der nogen, der har set en smed?", "Pas på derude.", "Så er tasken fuld igen.", "God jagt.",
  "Nogen, der vil med ud at slås?", "Jeg trænger til en pause ved bålet.", "Hvor er det flot vejr.", "Kun lidt endnu, så stiger jeg.",
];

const THANKS = ["Tak for hjælpen!", "Mange tak.", "Det reddede mig. Tak!"];
/** Hver fjerde bot er dristig og går efter fjender over sit eget niveau. Det giver nederlag at lære af. */
const BOLD_EVERY = 4;
const BOLD_EXTRA = 4;
/** Så tit udfordrer den dristige en elitefjende, når den skal finde på noget. */
const CHALLENGE = 0.35;
/** Så mange eliksirer beholder en bot, når den deler ud, og så mange giver den ad gangen. */
const KEEP_POTIONS = 2;
const GIFT = 2;

/** Kampen, botten er i lige nu, og som den lærer af bagefter. */
interface Duel {
  id: string;
  kind: string;
  tactic: Tactic;
  together: boolean;
  taken: number;
  hit: boolean;
}

/** Det, botten er i gang med mellem kampene. */
type Activity =
  | { kind: "camp"; row: SpawnRow; until: number }
  | { kind: "hunt"; quest: QuestDef; row: SpawnRow; wanted: (kind: string) => boolean; what: string }
  | { kind: "visit"; quest: QuestDef; at: Point; what: string }
  | { kind: "npc"; npc: NpcDef; act: "accept" | "turnIn" | "talk" | "shop"; quest?: QuestDef; what: string };

const isPotion = (id: string) => !!ITEMS[id]?.heal && !ITEMS[id]!.tonic;
const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

/**
 * Én simuleret spiller. Den bruger samme forbindelse, beskeder og regler som spillets klient: den sender tryk på tasterne
 * og beder om evner, og serveren afgør resten. Alt, den ved, er det, en klient får at vide.
 */
export class Bot implements Guest {
  readonly report: BotReport;
  private room: Room<any, ZoneState> | null = null;
  private closed = false;

  private inventory: Inventory | null = null;
  private quests = new QuestLog({ active: {}, done: [] });
  /** Den første questlog er dem, figuren kom med. */
  private knowsQuests = false;
  private standings: Standings = baseStandings();
  private lines: Lines | undefined;
  private spent = { ...NO_ATTRIBUTES };
  private group: GroupSnapshot | null = null;
  private readonly loot = new Set<string>();
  private home: RespawnPoint;

  private seq = 0;
  private owed = 0;
  /** Det seneste skridt, serveren har udført, og hvornår det kom. */
  private acked = 0;
  private ackedAt = 0;
  private time = 0;

  private target = "";
  private targetSince = 0;
  private readonly ignored = new Map<string, number>();
  private readonly cooldowns = new Map<string, number>();
  private gcdUntil = 0;
  private castUntil = 0;
  private closeInUntil = 0;
  private potionAt = 0;
  private dodge: { yaw: number; until: number } | null = null;
  private lastHurtAt = -Infinity;

  private activity: Activity | null = null;
  private readonly avoid = new Map<string, number>();
  private path: Point[] = [];
  private goal: Point | null = null;
  private pathAt = 0;
  private wasAt: Point = { x: 0, z: 0 };
  private progressAt = 0;
  private bestLeft = Infinity;
  private jump = false;
  private slip = 0;

  /** Det, den har lært af egne kampe og af de andre (6.175). */
  readonly lore: Lore;
  private readonly bold: boolean;
  private duel: Duel | null = null;
  private killer = "";
  /** Målet tager tilløb til et tungt angreb indtil da. */
  private windupUntil = 0;
  private kiteAt = 0;
  private retreat: { yaw: number; until: number } | null = null;
  /** Lod den nogen gå, fordi den er bange for dem? */
  private afraid = false;
  private callAt = 60 + Math.random() * 90;
  private face: number | null = null;
  private thankAt = 0;
  private readonly rescued = new Set<string>();
  private trade: TradeSnapshot | null = null;
  private tradeAt = 0;
  private tradeUntil = 0;
  private giving = "";
  /** Har den sagt ja til handlen? Den sidste, der gør det, ser det ikke selv: så er handlen allerede slut. */
  private agreed = false;
  private giftAt = 0;

  private deadSince = 0;
  private resting = false;
  private thinkAt = Math.random();
  private actAt = 0;
  private talkAt: number;
  private inviteAt = 5;
  /** Nogle spillere gider ikke quests. */
  private readonly quester: boolean;

  constructor(
    private readonly seat: BotSeat,
    private readonly url: string,
    private readonly nav: Navigation,
    /** Botten sidder fast og skal hjælpes fri af serveren. */
    private readonly onStuck: (characterId: number, goal: string) => void,
    /** De andre i den planlagte gruppe (kun hos lederen). */
    private readonly mates: readonly string[],
    private readonly circle: Gatherings,
  ) {
    this.lore = new Lore(seat.name, seat.lore);
    this.bold = seat.no % BOLD_EVERY === 0;
    this.home = homeFor(seat.level);
    this.quester = Math.random() < (this.bold ? 0.3 : 0.75);
    this.talkAt = 60 + Math.random() * 900;
    this.report = { characterId: seat.characterId, doing: "logger ind", kills: 0, deaths: 0, quests: 0, looted: 0, xp: 0, helped: 0, told: 0, heard: 0, fire: false };
  }

  async join(): Promise<void> {
    const client = new Client(this.url);
    client.auth.token = this.seat.token;
    const room: Room<any, ZoneState> = await client.joinOrCreate(zoneRoomName(BOT_ZONE), { characterId: this.seat.characterId }, ZoneState);
    if (this.closed) return void room.leave();
    this.room = room;
    this.seq = 0;
    room.onMessage("*", (type, payload) => this.receive(String(type), payload));
    room.onLeave(() => {
      this.room = null;
      if (this.closed) return;
      this.report.doing = "har mistet forbindelsen";
      setTimeout(() => void this.join().catch(() => {}), 5000);
    });
    room.onError((code, message) => console.warn(`[bots] ${this.seat.name}: fejl ${code} ${message ?? ""}`));
  }

  async leave(): Promise<void> {
    this.closed = true;
    await this.room?.leave();
  }

  private send(type: string, payload?: unknown) {
    this.room?.send(type, payload);
  }

  // --- Mødet ved bålet (Guest) ---

  get name() {
    return this.seat.name;
  }
  get at(): Point | null {
    const s = this.self;
    return s && !s.dead ? { x: s.x, z: s.z } : null;
  }
  get fighting() {
    return this.target !== "";
  }
  get follows() {
    return this.leader()?.name ?? null;
  }
  get free() {
    return !this.fighting && this.time - this.lastHurtAt > 5 && this.inventory !== null;
  }
  get wood() {
    return this.inventory?.count(FIREWOOD) ?? 0;
  }
  get potions() {
    return this.inventory?.bag.reduce((n, s) => n + (s && isPotion(s.id) ? s.n : 0), 0) ?? 0;
  }
  *fires() {
    if (this.room?.state?.campfires) yield* this.room.state.campfires.entries();
  }
  say(text: string) {
    this.send(Msg.Chat, { text });
  }
  told() {
    this.report.told++;
  }
  learn(story: Story): string | null {
    const can = this.tactics();
    const [was, feared] = [this.lore.best(story.kind, story.together, can), this.lore.fears(story.kind, false)];
    if (!this.lore.hear(story)) return null;
    this.report.heard++;
    const now = this.lore.best(story.kind, story.together, can);
    const name = MONSTERS[story.kind]?.name ?? "Den";
    if (!feared && this.lore.fears(story.kind, false)) return `${name}? Den holder jeg mig fra, når jeg er alene.`;
    return now === was ? null : `Så vil jeg ${TACTIC_TEXT[now].will}, næste gang jeg møder ${name}.`;
  }

  // --- Det, serveren fortæller ---

  private receive(type: string, payload: any) {
    const me = this.room?.sessionId;
    switch (type) {
      case Msg.Inventory:
        this.inventory = new Inventory(payload as InventorySnapshot, this.seat.model);
        return;
      case Msg.Quests: {
        const next = new QuestLog(payload as QuestLogData);
        if (this.knowsQuests) this.report.quests += Math.max(0, next.done.size - this.quests.done.size);
        this.knowsQuests = true;
        this.quests = next;
        return;
      }
      case Msg.Factions:
        this.standings = (payload as FactionSnapshot).standings as Standings;
        return;
      case Msg.Skills:
        this.lines = (payload as Skills).lines;
        return;
      case Msg.Attributes:
        this.spent = (payload as AttributeSnapshot).spent;
        return;
      case Msg.Group:
        this.group = payload as GroupSnapshot | null;
        return;
      case Msg.GroupInvite:
        // En bot siger ja til alle, også til en rigtig spiller, og følger så med.
        if (payload as GroupInvite | null) setTimeout(() => this.send(Msg.GroupReply, { accept: true }), 1000 + Math.random() * 2000);
        return;
      case Msg.Loot: {
        const { m, available } = payload as LootAvailable;
        if (available) this.loot.add(m);
        else this.loot.delete(m);
        return;
      }
      case Msg.Received:
        this.report.looted += (payload as Received).items.reduce((n, s) => n + s.n, 0);
        return;
      case Msg.Xp:
        this.report.xp += (payload as XpEvent).gained;
        return;
      case Msg.Cast:
        this.castUntil = (payload as CastEvent).d > 0 ? this.time + (payload as CastEvent).d + 0.1 : 0;
        return;
      case Msg.Trade:
        this.receiveTrade(payload as TradeSnapshot | null);
        return;
      case Msg.Combat: {
        const e = payload as CombatEvent;
        this.learnFrom(e, me ?? "");
        if (e.s === me && e.kill && isMonsterId(e.t)) this.report.kills++;
        if (e.t === me && e.k !== "heal") this.lastHurtAt = this.time;
        return;
      }
      case Msg.Heavy:
        return this.seeHeavy(payload as HeavyEvent);
      case Msg.AbilityRejected:
        return this.rejected(payload as AbilityRejected);
    }
  }

  private rejected({ a, reason }: AbilityRejected) {
    if (reason === "range" || reason === "sight") this.closeInUntil = this.time + 2;
    else if (reason === "target" && a === "auto") this.ignore(this.target, 10);
    else if (reason === "cooldown") this.cooldowns.set(a, Math.max(this.cooldowns.get(a) ?? 0, this.time + 1));
    else if (reason !== "resource" && reason !== "busy") this.cooldowns.set(a, this.time + 5);
  }

  /** Holder regnskab med kampen: hvad den kostede, og hvem der vandt. */
  private learnFrom(e: CombatEvent, me: string) {
    if (e.k === "heal") {
      if (e.t === me && e.s !== me && this.room?.state.players.has(e.s) && this.time > this.thankAt) {
        this.thankAt = this.time + 120;
        if (Math.random() < 0.5) this.say(pick(THANKS));
      }
      return;
    }
    if (e.t === me && isMonsterId(e.s)) {
      if (this.duel) this.duel.taken += e.v;
      if (e.kill) this.killer = baseKind(this.room?.state.monsters.get(e.s)?.kind ?? "");
    }
    const d = this.duel;
    if (!d || e.t !== d.id) return;
    if (e.s === me) d.hit = true;
    else if (this.room?.state.players.has(e.s)) d.together = true;
    if (!e.kill) return;
    if (d.hit) this.lore.record({ kind: d.kind, tactic: d.tactic, together: d.together }, true, d.taken / Math.max(1, this.self?.maxHp ?? 1));
    this.duel = null;
  }

  /** Et varslet tungt angreb: de fleste når at gå ud af feltet. */
  private seeHeavy({ m, p, start }: HeavyEvent) {
    const self = this.self;
    const kind = baseKind(this.room?.state.monsters.get(m)?.kind ?? "");
    if (m === this.target) this.windupUntil = p === "start" && start ? this.time + start.windup : 0;
    if (p !== "start" || !start || !self || self.dead || !inHeavyArea(start, start, self)) return;
    // Den, der kender angrebet, egne eller andres ord for det, er næsten altid klar til det.
    const ready = this.lore.knowsHeavy(kind);
    if (MONSTERS[kind]) this.lore.sawHeavy(kind, start.name);
    if (Math.random() > (ready ? 0.95 : 0.5)) return;
    const away = start.width ? start.rotY + Math.PI / 2 : Math.atan2(self.x - start.x, self.z - start.z);
    this.dodge = { yaw: away, until: this.time + start.windup + 0.2 };
  }

  // --- Overblik ---

  private get self(): PlayerState | undefined {
    return this.room?.state?.players?.get(this.room.sessionId);
  }

  private monster(id: string): MonsterState | undefined {
    const m = id ? this.room?.state.monsters.get(id) : undefined;
    return m && !m.dead && !m.hidden ? m : undefined;
  }

  private ignore(id: string, seconds: number) {
    if (id) this.ignored.set(id, this.time + seconds);
    if (id === this.target) this.setTarget("");
  }

  private setTarget(id: string) {
    if (this.target === id) return;
    this.target = id;
    this.targetSince = this.time;
    this.send(Msg.Target, { t: id });
    if (!id) this.send(Msg.AutoAttack, { t: "" });
  }

  private allies(): PlayerState[] {
    return (this.group?.members ?? []).flatMap((m) => this.room?.state.players.get(m.id) ?? []);
  }

  /** Lederen, botten følger, eller null, når den selv bestemmer. */
  private leader(): PlayerState | null {
    if (!this.group || this.group.leader === this.seat.name) return null;
    const id = this.group.members.find((m) => m.name === this.group!.leader)?.id;
    return (id && this.room?.state.players.get(id)) || null;
  }

  // --- Et trin (kaldes ca. 20 gange i sekundet) ---

  step(dt: number) {
    this.time += dt;
    const self = this.self;
    if (!self || !this.inventory) return;
    if (self.dead) return this.whileDead();
    this.deadSince = 0;
    this.manageGroup();
    if (this.time >= this.thinkAt) {
      this.thinkAt = this.time + 0.25;
      this.think(self);
    }
    this.move(self, dt);
  }

  private whileDead() {
    if (!this.deadSince) {
      this.deadSince = this.time;
      this.report.deaths++;
      const kind = MONSTERS[this.killer] ? this.killer : this.duel?.kind;
      if (kind) this.lore.record({ kind, tactic: this.duel?.tactic ?? "straight", together: this.duel?.together ?? this.company(this.self!) }, false, 1);
      this.duel = null;
      this.killer = "";
      this.report.doing = "er død";
      this.target = "";
      this.activity = null;
      this.stopWalking();
      this.actAt = this.time + 4 + Math.random() * 4;
    }
    if (this.time < this.actAt) return;
    this.actAt = this.time + 2;
    this.send(Msg.Respawn);
  }

  /** Lederen inviterer sine makkere, når de er i zonen og ikke er med endnu. */
  private manageGroup() {
    if (this.mates.length === 0 || this.time < this.inviteAt) return;
    this.inviteAt = this.time + 4;
    const have = new Set(this.group?.members.map((m) => m.name));
    if (this.group && this.group.leader !== this.seat.name) return;
    const online = new Set([...this.room!.state.players.values()].map((p) => p.name));
    const missing = this.mates.filter((n) => !have.has(n) && online.has(n));
    if (missing.length === 0) return void (this.inviteAt = this.time + 30);
    this.send(Msg.Chat, { text: `/invite ${pick(missing)}` });
  }

  private think(self: PlayerState) {
    if (this.target && !this.monster(this.target)) this.setTarget("");
    const threat = this.attacker(self);
    if (threat && threat !== this.target) {
      const current = this.monster(this.target);
      // Bliv ved det mål, man er i gang med, men lad ikke noget slå i ryggen på vej til det.
      if (!current || distance(current, self) > 8) this.setTarget(threat);
    }
    if (this.target) {
      const m = this.monster(this.target)!;
      // Når man ikke målet, er det nok bag en mur.
      if (this.time - this.targetSince > 25 && m.hp >= m.maxHp) this.ignore(this.target, 60);
      else return this.fight(self, m);
    }
    const calm = this.time - this.lastHurtAt > 3;
    if (this.rescue(self)) return;
    if (this.trading()) return;
    if (calm && this.time >= this.actAt && this.tidy(self)) return void (this.actAt = this.time + 0.8);
    if (calm && this.time >= this.gcdUntil && this.time >= this.castUntil && this.help(self, true)) return;
    if (this.collect(self)) return;
    const meeting = this.circle.meetingOf(this);
    this.report.fire = !!meeting?.fire && this.circle.present(meeting).includes(this);
    if (!this.report.fire && this.recover(self)) return;
    if (meeting) return this.attend(self, meeting);
    this.face = null;
    this.chatter();
    const leader = this.leader();
    if (leader) this.follow(self, leader);
    else this.pursue(self);
  }

  /** Det nærmeste, der angriber botten eller dens gruppe. */
  private attacker(self: PlayerState): string {
    const ours = new Set([this.room!.sessionId, ...(this.group?.members.map((m) => m.id) ?? [])]);
    let best = "";
    let nearest = 30;
    for (const [id, m] of this.room!.state.monsters) {
      if (!m.target || m.dead || !ours.has(m.target)) continue;
      const d = distance(m, self) - (m.target === this.room!.sessionId ? 10 : 0);
      if (d < nearest) [best, nearest] = [id, d];
    }
    return best;
  }

  // --- Kamp ---

  private get ranged() {
    return this.seat.model === "mage" || this.seat.model === "priest";
  }

  private ready(a: AbilityDef, self: PlayerState) {
    return this.time >= (this.cooldowns.get(a.id) ?? 0) && self.resource >= castCost(a, this.seat.model, self.level, undefined) && (!a.finisher || self.combo >= 3);
  }

  private cast(a: AbilityDef, target: string) {
    this.send(Msg.Ability, { a: a.id, t: target });
    this.gcdUntil = this.time + GLOBAL_COOLDOWN + 0.1;
    this.cooldowns.set(a.id, this.time + Math.max(a.cooldown, GLOBAL_COOLDOWN) + 0.1);
    if (a.cast) this.castUntil = this.time + a.cast + 0.3;
  }

  private known(self: PlayerState): AbilityDef[] {
    // Stilarter, der kræver en åbning, holder den sig fra.
    return knownAbilities(this.seat.model, self.level, (self.spec || null) as SpecId | null, this.lines).map((id) => ABILITIES[id]).filter((a) => !a.opening);
  }
  private tactics(): Tactic[] {
    return this.self ? tacticsFor(this.known(this.self), this.ranged) : ["straight"];
  }
  /** Er der nogen af gruppen tæt nok på til at hjælpe? */
  private company(self: PlayerState): boolean {
    return this.allies().some((p) => p !== self && !p.dead && distance(p, self) < 30);
  }
  /** Alle andre i nærheden, også rigtige spillere. */
  private friends(self: PlayerState): Friend[] {
    const group = new Set(this.group?.members.map((m) => m.id));
    return [...this.room!.state.players].filter(([, p]) => p !== self && distance(p, self) < 35).map(([id, p]) => ({ id, p, group: group.has(id) }));
  }

  /** Giver en anden den hjælp, der er mest brug for. */
  private help(self: PlayerState, calm: boolean): boolean {
    const me = this.room!.sessionId;
    const ready = this.known(self).filter((a) => this.ready(a, self) && (!a.cast || !this.goal || calm));
    const next = nextHelp({ id: me, p: self, group: true }, this.friends(self), ready, calm);
    if (!next) return false;
    if (next.ability.cast) this.stopWalking();
    if (next.target !== me) {
      this.report.helped++;
      if (calm) this.report.doing = `giver ${this.room!.state.players.get(next.target)?.name ?? "en anden"} ${next.ability.name}`;
    }
    this.cast(next.ability, next.target);
    return true;
  }

  /** Kommer den til undsætning, der er ved at tabe en kamp i nærheden. */
  private rescue(self: PlayerState): boolean {
    if (self.hp < self.maxHp * 0.5) return false;
    for (const f of this.friends(self)) {
      if (f.p.dead || f.p.invisible || f.p.hp > f.p.maxHp * 0.55) continue;
      for (const [id, m] of this.room!.state.monsters) {
        if (m.target !== f.id || m.dead || m.hidden || m.level > self.level + 2 || distance(m, self) > 35 || (this.ignored.get(id) ?? 0) > this.time) continue;
        if (!this.rescued.has(id)) this.report.helped++;
        this.rescued.add(id);
        this.setTarget(id);
        return true;
      }
    }
    return false;
  }

  private fight(self: PlayerState, m: MonsterState) {
    const name = MONSTERS[m.kind]?.name ?? "et monster";
    this.resting = false;
    this.face = null;
    if (this.duel?.id !== this.target) {
      const [kind, together] = [baseKind(m.kind), this.company(self)];
      this.duel = { id: this.target, kind, together, tactic: this.lore.choose(kind, together, this.tactics()), taken: 0, hit: false };
      this.kiteAt = this.time + 1;
      this.windupUntil = 0;
    }
    const { tactic } = this.duel;
    this.report.doing = `slås mod ${name} (${m.level})`;
    const d = distance(m, self);
    const reach = this.ranged && this.time > this.closeInUntil ? 18 : 1.9;
    if (d > reach) this.walkTo(m, reach * 0.9);
    else this.stopWalking();
    if (self.hp < self.maxHp * 0.4) this.drink();
    if (self.auto !== this.target && d < 25) this.send(Msg.AutoAttack, { t: this.target });
    // Et par skridt tilbage, når den kommer for tæt på, og så skyde igen.
    if (tactic === "distance" && d < 5 && this.time >= this.kiteAt && this.time >= this.castUntil) {
      this.kiteAt = this.time + 4;
      this.retreat = { yaw: Math.atan2(self.x - m.x, self.z - m.z), until: this.time + 1.4 };
    }
    if (this.time < this.gcdUntil || this.time < this.castUntil) return;

    const moving = !!this.goal || (this.retreat?.until ?? 0) > this.time;
    const known = this.known(self).filter((a) => this.ready(a, self) && (!a.cast || !moving));
    // Helbredelse først: en selv, eller for præsten den i gruppen, der har det værst.
    const hurt = [self, ...(this.seat.model === "priest" ? this.allies() : [])].filter((p) => !p.dead && p.hp < p.maxHp * 0.55 && distance(p, self) < 25).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) {
      const heal = known.filter((a) => a.kind === "heal" && (a.target !== "self" || hurt === self)).sort((a, b) => b.power[1] - a.power[1])[0];
      if (heal && (!heal.cast || !this.goal)) return this.cast(heal, [...this.room!.state.players].find(([, p]) => p === hurt)?.[0] ?? "");
    }
    if (this.help(self, false)) return;
    const has = (text: string, a: AbilityDef) => (a.apply ?? []).some((s) => decodeStatuses(text).some((x) => x.id === s.status));
    const tooClose = (a: AbilityDef) => isRangedAbility(a) && d < MIN_RANGED_DISTANCE;
    const inReach = (a: AbilityDef) => !tooClose(a) && (a.target === "area" ? d <= (a.radius ?? 0) : d <= a.range && (!isMeleeAbility(a) || d <= Math.max(a.range, 2.5)));
    if (tactic === "guard" && d < 12) {
      const guard = known.find((a) => isGuard(a) && !has(self.statuses, a));
      if (guard) return this.cast(guard, this.room!.sessionId);
    }
    if (tactic === "weaken") {
      const weaken = known.find((a) => isWeakening(a) && inReach(a) && !has(m.statuses, a));
      if (weaken) return this.cast(weaken, this.target);
    }
    const winding = this.windupUntil > this.time;
    // Har fjenden et tungt angreb, gemmes det bedøvende slag til tilløbet; ellers bruges det med det samme.
    if (tactic === "control" && (winding || !this.lore.knowsHeavy(this.duel.kind))) {
      const stun = known.find((a) => isStun(a) && inReach(a));
      if (stun) return this.cast(stun, stun.target === "enemy" ? this.target : "");
    }
    const saves = (a: AbilityDef) => tactic === "control" && isStun(a) && this.lore.knowsHeavy(this.duel!.kind);
    const buff = known.find((a) => a.kind === "buff" && !isGuard(a) && a.target === "self" && a.cooldown >= 15 && !a.toggle && !a.conjure && !a.track && !a.vanish && !a.move);
    if (buff && d < 12 && Math.random() < 0.3) return this.cast(buff, "");
    const attack = known
      .filter((a) => a.kind === "damage" && !a.move && !saves(a) && !tooClose(a))
      .filter((a) => (a.target === "enemy" ? d <= a.range : a.target === "area" && d <= (a.radius ?? 0)))
      .filter((a) => !a.cast || !this.goal)
      .filter((a) => !isMeleeAbility(a) || d <= Math.max(a.range, 2.5))
      .sort((a, b) => Number(!!b.finisher) - Number(!!a.finisher) || b.power[1] - a.power[1])[0];
    if (attack) this.cast(attack, attack.target === "enemy" ? this.target : "");
  }

  private drink() {
    const i = this.inventory!.bag.findIndex((s) => !!s && isPotion(s.id));
    if (i < 0 || this.time < this.potionAt) return;
    this.potionAt = this.time + POTION_COOLDOWN + 0.5;
    this.send(Msg.InventoryAction, { op: "use", i });
  }

  // --- Mellem kampene ---

  /** Bedre udstyr på, rygsække på ryggen og point fordelt. Returnerer, om der blev gjort noget. */
  private tidy(self: PlayerState): boolean {
    const inv = this.inventory!;
    const free = attributePoints(self.level) - spentPoints(this.spent);
    if (free > 0) {
      const main = Math.ceil(free * 0.6);
      this.send(Msg.SpendPoints, { add: { [mainStat(this.seat.model)]: main, ...(free > main ? { res: free - main } : {}) } });
      return true;
    }
    for (const [i, s] of inv.bag.entries()) {
      const def = s && ITEMS[s.id];
      if (!def) continue;
      if (def.kind === "bag" && inv.bags.length < 4) return this.useBag(i);
      if (def.kind !== "equipment" || !usable(def, this.seat.model, self.level)) continue;
      const placed = equipTarget(def.id, inv.equipment);
      if (!placed) continue;
      const loses = placed.off.reduce((sum, slot) => sum + gearScore(ITEMS[inv.equipment[slot] ?? ""], this.seat.model), 0);
      if (gearScore(def, this.seat.model) <= loses) continue;
      this.send(Msg.InventoryAction, { op: "equip", i });
      return true;
    }
    return false;
  }

  private useBag(i: number) {
    this.send(Msg.InventoryAction, { op: "use", i });
    return true;
  }

  private freeSlots() {
    return this.inventory!.bag.filter((s) => !s).length;
  }

  private collect(self: PlayerState): boolean {
    if (this.freeSlots() === 0) return false;
    let best: { id: string; d: number; at: Point } | null = null;
    for (const id of this.loot) {
      const m = this.room!.state.monsters.get(id);
      if (!m) {
        this.loot.delete(id);
        continue;
      }
      const d = distance(m, self);
      if (d < 35 && (!best || d < best.d)) best = { id, d, at: m };
    }
    if (!best) return false;
    this.report.doing = "samler bytte";
    if (best.d > LOOT_RANGE - 2) {
      this.walkTo(best.at, 1.5);
      if (this.time - this.progressAt > 6) this.loot.delete(best.id);
      return true;
    }
    this.stopWalking();
    this.send(Msg.TakeLoot, { m: best.id });
    this.loot.delete(best.id);
    return true;
  }

  private recover(self: PlayerState): boolean {
    const mana = this.ranged ? self.resource / self.maxResource : 1;
    const low = Math.min(self.hp / self.maxHp, mana + 0.2);
    if (low < 0.55) this.resting = true;
    else if (low > 0.9) this.resting = false;
    if (!this.resting) return false;
    this.report.doing = "hviler sig";
    this.stopWalking();
    return true;
  }

  // --- Ved bålet ---

  /** Går til mødet, tænder bålet (værten) og sætter sig med ansigtet mod ilden. */
  private attend(self: PlayerState, m: Meeting) {
    this.activity = null;
    const seats = [m.host, ...m.guests];
    const others = seats.filter((g) => g !== this).map((g) => g.name);
    if (!m.fire) {
      this.report.doing = m.host === this ? `tænder et lejrbål til ${others.join(", ")}` : `er på vej til ${m.host.name}s lejrbål`;
      if (m.host !== this) return this.walkTo(m.at, 5 + (this.seat.no % 3));
      if (distance(m.at, self) > 1.2) return this.walkTo(m.at, 1);
      this.stopWalking();
      if (this.time < this.actAt) return;
      this.actAt = this.time + 2.5;
      const i = this.inventory!.bag.findIndex((s) => s?.id === FIREWOOD);
      if (i >= 0) this.send(Msg.InventoryAction, { op: "use", i });
      // Var der ikke plads, prøver den i en anden retning.
      this.face = Math.random() * Math.PI * 2;
      return;
    }
    const angle = (seats.indexOf(this) * Math.PI * 2) / seats.length;
    const seat = { x: m.at.x + Math.sin(angle) * SEAT, z: m.at.z + Math.cos(angle) * SEAT };
    if (distance(seat, self) > 1) {
      this.report.doing = `er på vej til ${m.host.name}s lejrbål`;
      this.face = null;
      return this.walkTo(seat, 0.8);
    }
    this.report.doing = `sidder ved lejrbålet med ${others.join(", ")}`;
    this.stopWalking();
    this.face = Math.atan2(m.at.x - self.x, m.at.z - self.z);
    this.share(m);
  }

  /** Har den eliksirer nok, giver den nogle til en ved bålet, der er ved at løbe tør. */
  private share(m: Meeting) {
    if (this.trade || this.time < this.giftAt || this.potions < KEEP_POTIONS + GIFT) return;
    this.giftAt = this.time + 20;
    const poor = this.circle.present(m).find((g) => g instanceof Bot && g !== this && !g.trade && g.potions < KEEP_POTIONS) as Bot | undefined;
    if (!poor?.room) return;
    this.giving = poor.name;
    this.tradeUntil = this.time + 20;
    this.tradeDo({ op: "request", to: poor.room.sessionId });
  }

  private tradeDo(action: TradeAction) {
    this.tradeAt = this.time + 1;
    this.agreed = action.op === "confirm";
    this.send(Msg.TradeAction, action);
  }

  private receiveTrade(next: TradeSnapshot | null) {
    const was = this.trade;
    this.trade = next;
    if (next) {
      if (!was) this.tradeUntil = this.time + 20;
      return;
    }
    if (was && this.agreed) {
      if (this.giving) this.report.helped++;
      else if (was.theirs.items.length > 0 || was.theirs.copper > 0) this.say(`Tusind tak, ${was.withName}!`);
    }
    this.giving = "";
    this.agreed = false;
  }

  /** En handel: botten giver selv eliksirer, og ellers tager den kun imod. Den lover aldrig noget væk til andre. */
  private trading(): boolean {
    const t = this.trade;
    if (!t) return false;
    if (this.time < this.tradeAt) return true;
    if (this.time > this.tradeUntil) this.tradeDo({ op: "cancel" });
    else if (t.phase === "incoming") this.tradeDo({ op: "accept" });
    else if (t.phase === "open") {
      const potion = this.inventory!.bag.find((s) => s && isPotion(s.id) && s.n >= GIFT);
      if (this.giving && t.mine.items.length === 0 && potion) {
        this.say(`Her, ${this.giving}, tag et par eliksirer med.`);
        this.tradeDo({ op: "offer", items: [{ id: potion.id, n: GIFT }], copper: 0 });
      } else if (!t.mine.accepted && (this.giving ? t.mine.items.length > 0 : t.theirs.accepted)) this.tradeDo({ op: "confirm", on: true });
    }
    return true;
  }

  private chatter() {
    if (this.time < this.talkAt) return;
    this.talkAt = this.time + 600 + Math.random() * 900;
    this.send(Msg.Chat, { text: pick(SMALL_TALK) });
  }

  private followedTo: Point = { x: 0, z: 0 };
  private follow(self: PlayerState, leader: PlayerState) {
    this.activity = null;
    const wanted = this.monster(leader.target);
    if (wanted && !leader.dead && distance(leader, self) < 40 && wanted.target) return this.setTarget(leader.target);
    this.report.doing = `følger ${leader.name}`;
    // Lederen går lige så hurtigt, så afstanden bliver ikke mindre. Kommer den selv fremad, sidder den ikke fast.
    if (distance(self, this.followedTo) > 12) {
      this.followedTo = { x: self.x, z: self.z };
      this.progressAt = this.time;
    }
    if (distance(leader, self) > FOLLOW) this.walkTo(leader, 4 + (this.seat.no % 3) * 2);
    else this.stopWalking();
  }

  /** Den, der bestemmer selv: quests, handel og jagt. */
  private pursue(self: PlayerState) {
    // Lederen venter på dem, der er faldet eller kommet bagud.
    const behind = this.allies().find((p) => p !== self && (p.dead || (distance(p, self) > 40 && distance(p, self) < 400)));
    if (behind) {
      this.report.doing = `venter på ${behind.name}`;
      return this.stopWalking();
    }
    if (this.time >= this.callAt) {
      this.callAt = this.time + 20;
      if (this.circle.call(this)) return this.stopWalking();
    }
    if (!this.activity || !this.stillWorth(this.activity)) {
      this.activity = this.decide(self);
      this.stopWalking();
    }
    const a = this.activity;
    switch (a.kind) {
      case "camp":
      case "hunt": {
        this.report.doing = a.kind === "camp" ? "går på jagt" : `${a.what} (${a.quest.name})`;
        const prey = this.prey(self, a);
        if (prey) return this.setTarget(prey);
        // Her er kun noget, den ikke tør tage alene. Så hellere noget andet.
        if (this.afraid && distance(a.row, self) < a.row.radius + 10) {
          this.avoid.set(this.keyOf(a), this.time + 300);
          this.activity = null;
          return this.stopWalking();
        }
        if (distance(a.row, self) > Math.max(6, a.row.radius * 0.6)) return this.walkTo(a.row, 4);
        return this.stopWalking();
      }
      case "visit":
        this.report.doing = `${a.what} (${a.quest.name})`;
        return this.walkTo(a.at, 1.5);
      case "npc": {
        this.report.doing = a.what;
        const at = this.whereIs(a.npc);
        if (distance(at, self) > NPC_INTERACT_RANGE - 1.5) return this.walkTo(at, 2.5);
        this.stopWalking();
        if (this.time >= this.actAt) this.visitNpc(a);
      }
    }
  }

  /** En vagt går rundt; de andre står stille. */
  private whereIs(npc: NpcDef): Point {
    if (npc.guard) for (const m of this.room!.state.monsters.values()) if (m.npc === npc.id) return m;
    return npc;
  }

  private stillWorth(a: Activity): boolean {
    if (this.avoid.get(this.keyOf(a)) !== undefined && this.avoid.get(this.keyOf(a))! > this.time) return false;
    if (a.kind === "camp") return this.time < a.until && this.freeSlots() > 2;
    if (a.kind === "npc" && a.act === "shop") return this.sellable().length > 0;
    if (a.kind === "npc" && a.act === "accept") return this.available(a.quest!);
    const q = a.quest!;
    if (!this.quests.active[q.id]) return false;
    if (a.kind === "npc" && a.act === "turnIn") return this.quests.isComplete(q.id, this.inventory!);
    return this.freeSlots() > 0 && this.open(q).some((o) => this.keyOf(a) === `${q.id}:${o.i}`);
  }

  private keyOf(a: Activity): string {
    if (a.kind === "camp") return a.row.id;
    if (a.kind === "npc" && a.act === "shop") return `shop:${a.npc.id}`;
    if (a.kind === "npc" && a.act !== "talk") return `${a.act}:${a.quest!.id}`;
    return `${a.quest!.id}:${this.objectiveOf(a)}`;
  }

  private objectives = new WeakMap<Activity, number>();
  private objectiveOf(a: Activity) {
    return this.objectives.get(a) ?? -1;
  }

  /** Questens mål, der ikke er nået endnu. */
  private open(q: QuestDef) {
    const got = this.quests.progress(q.id, this.inventory!);
    return q.objectives.map((o, i) => ({ o, i })).filter(({ o, i }) => (got[i] ?? 0) < o.count);
  }

  private available(q: QuestDef): boolean {
    const level = this.self!.level;
    const inv = this.inventory!;
    return this.quests.status(q.id, level, inv, (k) => inv.hasKey(k), (f) => this.standings[f]) === "available" && questFits(q, level, this.home);
  }

  private sellable(): number[] {
    const inv = this.inventory!;
    const needed = new Set(Object.keys(this.quests.active).flatMap((q) => QUESTS[q]!.objectives.flatMap((o) => (o.type === "collect" ? [o.item] : []))));
    return inv.bag.flatMap((s, i) => {
      const def = s && ITEMS[s.id];
      return def && !needed.has(s.id) && (def.kind === "junk" || def.kind === "equipment") ? [i] : [];
    });
  }

  private decide(self: PlayerState): Activity {
    const ok = (a: Activity) => (this.avoid.get(this.keyOf(a)) ?? 0) <= this.time;
    const progress = this.quests.playerProgress(self.level, (k) => this.inventory!.hasKey(k), (f) => this.standings[f]);
    if (this.freeSlots() <= 3 && this.sellable().length > 0) {
      const shops = Object.values(NPCS).filter((n) => n.shop && npcZone(n) === BOT_ZONE && meets(n.requires, progress)).sort((a, b) => distance(a, self) - distance(b, self));
      for (const npc of shops) {
        const a: Activity = { kind: "npc", npc, act: "shop", what: `sælger ting hos ${npc.name}` };
        if (ok(a)) return a;
      }
    }
    if (this.quester) {
      const options: Activity[] = [];
      for (const id of Object.keys(this.quests.active)) {
        const q = QUESTS[id];
        const giver = q && NPCS[q.giver];
        if (!q || !giver) continue;
        if (this.quests.isComplete(id, this.inventory!)) {
          options.unshift({ kind: "npc", npc: giver, act: "turnIn", quest: q, what: `afleverer ${q.name} hos ${giver.name}` });
          continue;
        }
        for (const { o, i } of this.open(q)) {
          let a: Activity | null = null;
          if (o.type === "visit") a = { kind: "visit", quest: q, at: o, what: `finder ${o.label}` };
          else if (o.type === "talk" && NPCS[o.npc]) a = { kind: "npc", npc: NPCS[o.npc]!, act: "talk", quest: q, what: `går til ${NPCS[o.npc]!.name} (${q.name})` };
          else if (o.type === "kill" || o.type === "collect") {
            const wanted = o.type === "kill" ? (k: string) => k === o.monster : (k: string) => drops(k, o.item);
            const row = campWith(wanted, self.level, this.home);
            if (row) a = { kind: "hunt", quest: q, row, wanted, what: o.type === "kill" ? `jager ${MONSTERS[o.monster]?.name ?? o.monster}` : `samler ${ITEMS[o.item]?.name ?? o.item}` };
          }
          if (!a) continue;
          this.objectives.set(a, i);
          options.push(a);
        }
      }
      if (Object.keys(this.quests.active).length < 4)
        for (const q of Object.values(QUESTS)) {
          const giver = NPCS[q.giver];
          // Er man ude på jagt, går man ikke hjem efter en ny quest, før man alligevel er i nærheden eller mangler noget at lave.
          if (giver && (options.length === 0 || distance(giver, self) < 80) && this.available(q)) {
            const a: Activity = { kind: "npc", npc: giver, act: "accept", quest: q, what: `henter ${q.name} hos ${giver.name}` };
            if (distance(giver, self) < 80) options.unshift(a);
            else options.push(a);
          }
        }
      const next = options.find(ok);
      if (next) return next;
    }
    const level = self.level + (this.bold ? BOLD_EXTRA : 0);
    // En lejr, hvor den er bange for dem alle, er ikke værd at gå til; så hellere noget på dens eget niveau.
    const dares = (row: SpawnRow) => row.members.some((m) => !this.shuns(baseKind(m.kind), MONSTERS[m.kind]?.level ?? 0, self));
    if (this.bold && Math.random() < CHALLENGE) {
      const row = pick(challengesFor(self.level, this.home).filter((r) => dares(r) && (this.avoid.get(r.id) ?? 0) <= this.time));
      if (row) return { kind: "camp", row, until: this.time + 240 };
    }
    const brave = campsFor(level, this.home).filter(dares);
    const camps = (brave.length > 0 ? brave : campsFor(self.level, this.home)).filter((row) => (this.avoid.get(row.id) ?? 0) <= this.time);
    const near = camps.sort((a, b) => distance(a, self) - distance(b, self)).slice(0, 4);
    const row = near.length > 0 ? pick(near) : campsFor(self.level, this.home)[0]!;
    return { kind: "camp", row, until: this.time + 240 + Math.random() * 300 };
  }

  private visitNpc(a: Extract<Activity, { kind: "npc" }>) {
    this.actAt = this.time + 1 + Math.random();
    const npc = a.npc.id;
    if (a.act === "shop") {
      // Brænde til de næste bål, når der alligevel handles.
      if (a.npc.shop?.includes(FIREWOOD) && this.wood < 3) this.send(Msg.Shop, { op: "buy", npc, item: FIREWOOD, n: 6 });
      const i = this.sellable().at(-1);
      if (i !== undefined) this.send(Msg.Shop, { op: "sell", npc, i });
      this.actAt = this.time + 0.4;
    } else if (a.act === "turnIn") {
      const choices = rewardChoices(a.quest!.rewards, this.seat.model);
      this.send(Msg.QuestAction, { op: "turnIn", q: a.quest!.id, npc, ...(choices.length > 1 ? { choice: Math.floor(Math.random() * choices.length) } : {}) });
    } else this.send(Msg.QuestAction, { op: a.act, q: a.quest!.id, npc });
    // Lykkes det ikke (NPC'en er væk, eller tasken er fuld), laver den noget andet imens.
    const tries = (this.tries.get(this.keyOf(a)) ?? 0) + 1;
    this.tries.set(this.keyOf(a), tries);
    if (tries % (a.act === "shop" ? 40 : 4) === 0) this.avoid.set(this.keyOf(a), this.time + 300);
  }
  private readonly tries = new Map<string, number>();

  private shuns(kind: string, level: number, self: PlayerState): boolean {
    return level > self.level - 2 && this.lore.fears(kind, this.company(self));
  }

  /** Et monster at slås med: helst et, ingen andre er i gang med. */
  private prey(self: PlayerState, a: Extract<Activity, { kind: "camp" | "hunt" }>): string {
    const taken = new Set<string>();
    for (const [id, p] of this.room!.state.players) if (id !== this.room!.sessionId && p.target) taken.add(p.target);
    let best = "";
    let nearest = SIGHT;
    const reach = a.row.radius + 25;
    const top = self.level + 1 + (this.bold ? BOLD_EXTRA : 0);
    this.afraid = false;
    for (const [id, m] of this.room!.state.monsters) {
      if (m.dead || m.hidden || m.npc || (this.ignored.get(id) ?? 0) > this.time) continue;
      const def = MONSTERS[m.kind];
      if (!def || (def.elite && !this.bold) || def.rare || m.level > top || distance(m, a.row) > reach) continue;
      if (a.kind === "hunt" ? !a.wanted(baseKind(m.kind)) : isNeutral(def)) continue;
      // Har den (eller dem, den har talt med) tabt til dem, går den først efter dem, når den er blevet stærkere.
      if (this.shuns(baseKind(m.kind), m.level, self)) {
        this.afraid = true;
        continue;
      }
      const d = distance(m, self) + (taken.has(id) ? 40 : 0);
      if (d < nearest) [best, nearest] = [id, d];
    }
    return best;
  }

  // --- Bevægelse ---

  private stopWalking() {
    this.goal = null;
    this.path = [];
    this.bestLeft = Infinity;
    this.progressAt = this.time;
  }

  private walkTo(at: Point, near: number) {
    const to = { x: at.x, z: at.z };
    const self = this.self!;
    if (distance(to, self) <= near) return this.stopWalking();
    if (!this.goal || distance(this.goal, to) > 25) {
      this.bestLeft = Infinity;
      this.progressAt = this.time;
    }
    const moved = !this.goal || distance(this.goal, to) > 1.5;
    this.goal = to;
    if (this.path.length === 0 || (moved && this.time > this.pathAt)) this.plan(self);
    const left = distance(to, self);
    if (left < this.bestLeft - 2) {
      this.bestLeft = left;
      this.progressAt = this.time;
    } else if (this.time - this.progressAt > STUCK_SECONDS) this.giveUp();
  }

  private gaveUp = 0;
  /** Kommer den ikke nærmere, opgiver den målet; hver tredje gang flytter serveren den hjem. */
  private giveUp() {
    if (this.target) this.ignore(this.target, 120);
    if (this.activity) this.avoid.set(this.keyOf(this.activity), this.time + 600);
    if (++this.gaveUp % 3 === 0) this.onStuck(this.seat.characterId, this.report.doing);
    this.activity = null;
    this.stopWalking();
  }

  /** Vejen til målet, eller det første stykke af den, når der er langt. */
  private plan(self: PlayerState) {
    this.pathAt = this.time + 0.8;
    const goal = this.goal!;
    const from = { x: self.x, z: self.z };
    const d = distance(goal, from);
    if (d <= LEG + 10) {
      this.path = this.nav.findPath(from, goal) ?? [goal];
      return;
    }
    const straight = Math.atan2(goal.x - from.x, goal.z - from.z);
    for (const turn of [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9]) {
      const v = forwardVector(straight + turn);
      const at = { x: from.x + v.x * LEG, z: from.z + v.z * LEG };
      if (this.nav.isBlocked(at.x, at.z)) continue;
      const path = this.nav.findPath(from, at);
      // En lang omvej til et punkt tæt på er en blindgyde.
      if (path && path.reduce((sum, p, i) => sum + distance(p, i ? path[i - 1]! : from), 0) < LEG * 2) return void (this.path = path);
    }
    this.path = [goal];
  }

  private move(self: PlayerState, dt: number) {
    this.owed = Math.min(this.owed + dt * 60, 12);
    if (self.ack !== this.acked) [this.acked, this.ackedAt] = [self.ack, this.time];
    // Lad ikke skridtene hobe sig op på serveren: så styrer botten efter, hvor den var for længe siden, og går i ring.
    const room = this.time - this.ackedAt > 1 ? 3 : MAX_PENDING - (this.seq - self.ack);
    const steps = Math.min(Math.floor(this.owed), room);
    if (steps <= 0) return;
    this.owed -= steps;
    let forward = 0;
    let yaw = self.rotY;
    if (this.dodge && this.time < this.dodge.until) [forward, yaw] = [1, this.dodge.yaw];
    else if (this.retreat && this.time < this.retreat.until) [forward, yaw] = [1, this.retreat.yaw];
    else if (!this.goal && this.face !== null) yaw = this.face;
    else if (this.goal && this.time >= this.castUntil) {
      while (this.path.length > 0 && distance(this.path[0]!, self) < 0.9) this.path.shift();
      if (this.path.length === 0) this.plan(self);
      const next = this.path[0] ?? this.goal;
      [forward, yaw] = [1, Math.atan2(next.x - self.x, next.z - self.z)];
    }
    if (forward) this.unstick(self);
    if (this.slip > this.time) yaw += 1.2;
    const inputs = Array.from({ length: steps }, (_, i) => encodeInput({ seq: ++this.seq, forward, strafe: 0, yaw, jump: this.jump && i === 0, walk: false }));
    this.jump = false;
    this.send(Msg.Input, { inputs });
  }

  private checkAt = 0;
  /** Står den stille, selv om den går, hopper den og træder lidt til siden. */
  private unstick(self: PlayerState) {
    if (this.time < this.checkAt) return;
    this.checkAt = this.time + 1;
    if (distance(self, this.wasAt) < 0.8) {
      this.jump = true;
      this.slip = this.time + 0.5;
      this.path = [];
    }
    this.wasAt = { x: self.x, z: self.z };
  }
}

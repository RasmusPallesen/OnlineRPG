import {
  CAMPFIRE_EMBERS,
  CAMPFIRE_HITS,
  CAMPFIRE_LOGS,
  CAMPFIRE_LURE_DAY,
  CAMPFIRE_LURE_NIGHT,
  CAMPFIRE_MAX,
  CAMPFIRE_PER_LOG,
  CAMPFIRE_RAIN,
  CAMPFIRE_RANGE,
  CAMPFIRE_SPOT,
  CAMPFIRE_START,
  CAMPFIRE_WARY,
  CampfireState,
  FIREWOOD,
  GATES,
  NPCS,
  OUT_OF_COMBAT_SECONDS,
  RANGE_TOLERANCE,
  campfireProblem,
  fireMood,
  gateZone,
  npcZone,
  type FireMood,
  type Navigation,
  type ZoneId,
  type ZonePhysics,
  type ZoneState,
} from "@onlinerpg/shared";
import type { MonsterEntity, MonsterWorld } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";

/** Det, bålene skal bruge fra zonen. */
interface Host {
  readonly time: number;
  readonly physics: ZonePhysics;
  readonly state: ZoneState;
  readonly nav: Navigation;
  readonly monstersById: ReadonlyMap<string, MonsterEntity>;
  isNight(): boolean;
  scene(): { wet: boolean };
  players(): Iterable<PlayerEntity>;
  blocked(p: { x: number; y: number; z: number }): boolean;
  /** Et monster slår på bålet (kun til bevægelsen hos klienterne). */
  strikes(monster: MonsterEntity, fireId: string): void;
  notice(playerId: string, text: string): void;
  /** Spilleren har fået et andet bål at genopstå ved, eller har mistet det. */
  homeChanged(playerId: string): void;
}

interface Campfire {
  id: string;
  state: CampfireState;
  fuel: number;
  /** Sekunder, det har glødet uden brænde. */
  embers: number;
  /** Navnene på dem, der genopstår her. Navne er entydige og holder, når man logger ud og ind. */
  guests: Set<string>;
  warnedAt: number;
  nextLureAt: number;
}

/** Et monster på vej til et bål, i gang med at trampe det ud, eller på vej hjem igen. */
interface Raid {
  fire: Campfire | null;
  until: number;
}

type Kept = Pick<Campfire, "fuel" | "embers" | "guests"> & { x: number; z: number; owner: string; hp: number };
/** Bålene i zoner, hvis rum er lukket, fordi alle gik. De brænder videre imens, men en genstart af serveren slukker dem. */
const asleep = new Map<ZoneId, { at: number; fires: Kept[] }>();

/** Så ofte (s) kan et bål lokke et monster til, chancen dag og nat, og hvor mange der kommer ad gangen. */
const LURE_EVERY = 12;
const LURE_CHANCE_DAY = 0.2;
const LURE_CHANCE_NIGHT = 0.45;
const RAIDERS_MAX = 2;
/** Så længe (s) prøver et monster at nå bålet og trampe det ud, før det går hjem, og så længe har det til hjemvejen. */
const RAID_SECONDS = 50;
const HOMEWARD_SECONDS = 45;
/** Så tæt på (m) bålet står det, når det tramper. */
const STAMP_REACH = 1.7;
/** Ejeren får højst besked så ofte (s) om, at bålet bliver angrebet. */
const WARN_EVERY = 20;
/** Brændet sendes til klienterne i spring på så mange sekunder. */
const FUEL_STEP = 5;
/** Så højt over bålet (m) må der ikke være tag. */
const ROOF_REACH = 7;

/** Lejrbålene i ét rum (6.158): brændet, dem der genopstår ved dem, og de monstre, de lokker til eller holder væk. */
export class Campfires {
  private readonly fires = new Map<string, Campfire>();
  private readonly raids = new Map<MonsterEntity, Raid>();
  private readonly moods = new Map<string, FireMood>();
  private nextId = 1;
  private lastTick = 0;

  constructor(
    private readonly host: Host,
    private readonly random: () => number,
  ) {}

  private get zone() {
    return this.host.physics.zone;
  }

  private lit(fire: Campfire): boolean {
    return fire.fuel > 0;
  }

  // --- Spillernes handlinger. De svarer med en tekst, hvis det ikke kunne lade sig gøre ---

  /** Bruger brænde fra tasken: på bålet, man står ved, ellers til et nyt. */
  useWood(player: PlayerEntity): string | null {
    if (player.state.dead) return "Du er død.";
    const near = this.nearest(player.body.state, CAMPFIRE_RANGE);
    return near ? this.addLog(player, near) : this.build(player);
  }

  feed(player: PlayerEntity, id: unknown): string | null {
    if (player.state.dead) return "Du er død.";
    const fire = this.inReach(player, id);
    return typeof fire === "string" ? fire : this.addLog(player, fire);
  }

  /** Vælger bålet som det sted, man genopstår. */
  rest(player: PlayerEntity, id: unknown): string | null {
    if (player.state.dead) return "Du er død.";
    const fire = this.inReach(player, id);
    if (typeof fire === "string") return fire;
    if (!this.lit(fire)) return "Bålet er gået ud. Læg brænde på først.";
    if (this.homeOf(player) === fire) return null;
    this.bind(player, fire);
    this.host.notice(player.id, "Du genopstår nu ved lejrbålet, så længe det brænder.");
    return null;
  }

  private inReach(player: PlayerEntity, id: unknown): Campfire | string {
    const fire = typeof id === "string" ? this.fires.get(id) : undefined;
    if (!fire) return "Bålet er væk.";
    const { x, z } = player.body.state;
    return Math.hypot(fire.state.x - x, fire.state.z - z) > CAMPFIRE_RANGE + RANGE_TOLERANCE ? "Du er for langt fra bålet." : fire;
  }

  private addLog(player: PlayerEntity, fire: Campfire): string | null {
    if (fire.fuel > CAMPFIRE_MAX - CAMPFIRE_PER_LOG / 2) return "Bålet kan ikke tage mere brænde lige nu.";
    if (!player.inventory.remove(FIREWOOD, 1)) return "Du har ikke noget brænde.";
    const rekindled = !this.lit(fire);
    fire.fuel = Math.min(CAMPFIRE_MAX, fire.fuel + CAMPFIRE_PER_LOG);
    fire.embers = 0;
    // Brændet lægges til rette igen, så et halvt udtrampet bål er helt som før.
    fire.state.hp = CAMPFIRE_HITS;
    this.sync(fire);
    this.host.notice(player.id, rekindled ? "Du puster liv i gløderne." : `Du lægger brænde på. Bålet brænder ${Math.round(fire.fuel / 60)} minutter endnu.`);
    if (rekindled) this.tellGuests(fire);
    return null;
  }

  private build(player: PlayerEntity): string | null {
    if (this.host.time - player.lastCombatAt < OUT_OF_COMBAT_SECONDS) return "Du kan ikke tænde bål midt i en kamp.";
    const s = player.body.state;
    // Lige foran fødderne.
    const at = { x: s.x + Math.sin(s.rotY) * 1.8, z: s.z + Math.cos(s.rotY) * 1.8 };
    const mine = [...this.fires.values()].find((f) => f.state.owner === player.state.name);
    const problem =
      campfireProblem(this.zone, at, this.folk(), [...this.fires.values()].filter((f) => f !== mine).map((f) => f.state)) ?? this.cramped(at, s.y);
    if (problem) return problem;
    if (player.inventory.count(FIREWOOD) < CAMPFIRE_LOGS) return `Du skal bruge ${CAMPFIRE_LOGS} stykker brænde til et nyt bål.`;
    player.inventory.remove(FIREWOOD, CAMPFIRE_LOGS);
    const guests = mine?.guests ?? new Set<string>();
    if (mine) this.remove(mine);
    const fire = this.place({ ...at, owner: player.state.name, hp: CAMPFIRE_HITS, fuel: CAMPFIRE_START, embers: 0, guests: new Set() });
    // Gæsterne flytter ikke med: de valgte det gamle sted.
    for (const p of this.host.players()) if (p !== player && guests.has(p.state.name)) this.host.homeChanged(p.id);
    this.bind(player, fire);
    this.host.notice(player.id, mine ? "Du tænder et nyt bål, og det gamle går ud. Du genopstår nu her." : "Du tænder et lejrbål. Du genopstår nu her, så længe det brænder.");
    return null;
  }

  private *folk(): Iterable<{ x: number; z: number }> {
    for (const n of Object.values(NPCS)) if (npcZone(n) === this.zone.id) yield n;
    for (const g of Object.values(GATES)) if (gateZone(g) === this.zone.id) yield g;
  }

  /** Mure, møbler og træer i vejen, stejl skrænt eller tag over hovedet. */
  private cramped(at: { x: number; z: number }, feet: number): string | null {
    const ground = this.zone.height(at.x, at.z);
    if (Math.abs(ground - feet) > 1 || this.host.blocked({ ...at, y: ground })) return "Der er ikke plads til et bål her.";
    for (let up = 2; up <= ROOF_REACH; up++) if (this.host.physics.overlapsStatic({ ...at, y: ground + up }, 0.3, 0.4)) return "Du kan ikke tænde bål under et tag.";
    return null;
  }

  // --- Genopstandelse ---

  private homeOf(player: PlayerEntity): Campfire | null {
    for (const f of this.fires.values()) if (f.guests.has(player.state.name)) return f;
    return null;
  }

  /** Id'et på bålet, spilleren genopstår ved lige nu. */
  homeId(player: PlayerEntity): string | null {
    const fire = this.homeOf(player);
    return fire && this.lit(fire) ? fire.id : null;
  }

  private bind(player: PlayerEntity, fire: Campfire) {
    for (const f of this.fires.values()) f.guests.delete(player.state.name);
    fire.guests.add(player.state.name);
    this.host.homeChanged(player.id);
  }

  /** Spilleren har valgt en hjemsten i stedet. */
  forget(player: PlayerEntity) {
    const fire = this.homeOf(player);
    if (!fire) return;
    fire.guests.delete(player.state.name);
    this.host.homeChanged(player.id);
  }

  /** Et frit sted ved det bål, spilleren genopstår ved, eller null, hvis der ikke er et, der brænder. */
  spot(player: PlayerEntity): { x: number; z: number; rotY: number } | null {
    const fire = this.homeOf(player);
    if (!fire || !this.lit(fire)) return null;
    const { x, z } = fire.state;
    const from = this.random() * Math.PI * 2;
    for (let i = 0; i < 12; i++) {
      const a = from + (i * Math.PI) / 6;
      const at = { x: x + Math.sin(a) * CAMPFIRE_SPOT, z: z + Math.cos(a) * CAMPFIRE_SPOT };
      const y = this.zone.height(at.x, at.z);
      if (Math.abs(y - fire.state.y) < 1.5 && !this.host.blocked({ ...at, y })) return { ...at, rotY: Math.atan2(x - at.x, z - at.z) };
    }
    return null;
  }

  private tellGuests(fire: Campfire, text?: string) {
    for (const p of this.host.players()) {
      if (!fire.guests.has(p.state.name)) continue;
      if (text) this.host.notice(p.id, text);
      this.host.homeChanged(p.id);
    }
  }

  // --- Bålene ---

  /** Brænder der et bål her? */
  burningNear(p: { x: number; z: number }, range: number): boolean {
    const f = this.nearest(p, range);
    return !!f && this.lit(f);
  }

  private nearest(p: { x: number; z: number }, range: number): Campfire | null {
    let best: Campfire | null = null;
    for (const f of this.fires.values()) {
      const d = Math.hypot(f.state.x - p.x, f.state.z - p.z);
      if (d <= range) [best, range] = [f, d];
    }
    return best;
  }

  private place(k: Kept): Campfire {
    const id = `b${this.nextId++}`;
    const state = new CampfireState({ x: k.x, y: this.zone.height(k.x, k.z), z: k.z, owner: k.owner, fuel: 0, hp: k.hp });
    const fire: Campfire = { id, state, fuel: k.fuel, embers: k.embers, guests: k.guests, warnedAt: -Infinity, nextLureAt: this.host.time + LURE_EVERY };
    this.sync(fire);
    this.fires.set(id, fire);
    this.host.state.campfires.set(id, state);
    return fire;
  }

  private remove(fire: Campfire) {
    this.fires.delete(fire.id);
    this.host.state.campfires.delete(fire.id);
  }

  private sync(fire: Campfire) {
    const fuel = Math.ceil(fire.fuel / FUEL_STEP) * FUEL_STEP;
    if (fire.state.fuel !== fuel) fire.state.fuel = fuel;
  }

  /** Brænder `dt` sekunder. Returnerer falsk, når også gløderne er døde. */
  private burn(fire: Campfire, dt: number, wet: boolean): boolean {
    const rate = wet ? CAMPFIRE_RAIN : 1;
    const burnt = Math.min(fire.fuel, dt * rate);
    fire.fuel -= burnt;
    if (fire.fuel <= 0) fire.embers += dt - burnt / rate;
    return fire.embers < CAMPFIRE_EMBERS;
  }

  update() {
    const dt = this.host.time - this.lastTick;
    if (dt < 1) return;
    this.lastTick = this.host.time;
    if (this.fires.size === 0) return;
    const { wet } = this.host.scene();
    for (const fire of [...this.fires.values()]) {
      const wasLit = this.lit(fire);
      const alive = this.burn(fire, dt, wet);
      this.sync(fire);
      if (wasLit && !this.lit(fire)) this.tellGuests(fire, "Dit lejrbål er brændt ned til gløder. Læg brænde på, hvis det skal reddes.");
      if (!alive) this.remove(fire);
      else if (this.lit(fire)) this.lure(fire);
    }
  }

  /** Gemmer bålene, når rummet lukker. */
  sleep(now = Date.now()) {
    const fires = [...this.fires.values()].map((f): Kept => ({ x: f.state.x, z: f.state.z, owner: f.state.owner, hp: f.state.hp, fuel: f.fuel, embers: f.embers, guests: f.guests }));
    if (fires.length > 0) asleep.set(this.zone.id, { at: now, fires });
  }

  /** Henter dem igen. De har brændt imens. */
  wake(now = Date.now()) {
    const kept = asleep.get(this.zone.id);
    asleep.delete(this.zone.id);
    if (!kept) return;
    for (const k of kept.fires) {
      const fire = this.place(k);
      if (!this.burn(fire, Math.max(0, now - kept.at) / 1000, false)) this.remove(fire);
      this.sync(fire);
    }
  }

  // --- Monstrene ---

  private mood(m: MonsterEntity): FireMood {
    let mood = this.moods.get(m.state.kind);
    if (mood === undefined) this.moods.set(m.state.kind, (mood = fireMood(m.def)));
    return mood;
  }

  /** Bålet lokker nu og da et monster til, der hører til i nærheden. */
  private lure(fire: Campfire) {
    if (this.host.time < fire.nextLureAt) return;
    fire.nextLureAt = this.host.time + LURE_EVERY;
    const night = this.host.isNight();
    if (this.random() >= (night ? LURE_CHANCE_NIGHT : LURE_CHANCE_DAY)) return;
    let raiders = 0;
    for (const [m, r] of this.raids) if (r.fire === fire && m.alive) raiders++;
    if (raiders >= RAIDERS_MAX) return;
    const reach = night ? CAMPFIRE_LURE_NIGHT : CAMPFIRE_LURE_DAY;
    let best: MonsterEntity | null = null;
    let least = Infinity;
    for (const m of this.host.monstersById.values()) {
      if (!m.alive || m.hidden || m.busy || m.summonedBy || this.raids.has(m) || this.mood(m) !== "drawn") continue;
      if (Math.hypot(m.home.x - fire.state.x, m.home.z - fire.state.z) > reach) continue;
      const d = Math.hypot(m.body.state.x - fire.state.x, m.body.state.z - fire.state.z);
      if (d < least) [best, least] = [m, d];
    }
    if (best && this.host.nav.findPath(best.body.state, fire.state)) this.raids.set(best, { fire, until: this.host.time + RAID_SECONDS });
  }

  /** Skjuler ildens skær folk for dette monster? Sky dyr nærmer sig ikke nogen, der sidder ved et bål. */
  shields(monster: MonsterEntity, p: { x: number; z: number }): boolean {
    if (this.fires.size === 0 || this.mood(monster) !== "wary") return false;
    const fire = this.nearest(p, CAMPFIRE_WARY);
    return fire !== null && this.lit(fire);
  }

  /** Styrer et monster i ro, hvis et bål optager det. Returnerer falsk, når det selv må bestemme. */
  lead(m: MonsterEntity, world: MonsterWorld): boolean {
    if (this.fires.size === 0 && this.raids.size === 0) return false;
    const raid = this.raids.get(m);
    if (raid) return this.raid(m, raid, world);
    if (this.mood(m) !== "wary") return false;
    const s = m.body.state;
    const fire = this.nearest(s, CAMPFIRE_WARY);
    if (!fire || !this.lit(fire)) return false;
    const d = Math.hypot(s.x - fire.state.x, s.z - fire.state.z) || 1;
    const out = (CAMPFIRE_WARY + 4) / d;
    m.moveTowards(world, { x: fire.state.x + (s.x - fire.state.x) * out, z: fire.state.z + (s.z - fire.state.z) * out }, 0.4, true);
    return true;
  }

  private raid(m: MonsterEntity, raid: Raid, world: MonsterWorld): boolean {
    const { fire } = raid;
    if (fire && (!this.fires.has(fire.id) || !this.lit(fire) || world.time >= raid.until || m.lost(world.time))) {
      raid.fire = null;
      raid.until = world.time + HOMEWARD_SECONDS;
    }
    if (!raid.fire) {
      if (m.moveTowards(world, m.home, 1, true) || world.time >= raid.until || m.lost(world.time)) this.raids.delete(m);
      return true;
    }
    if (m.moveTowards(world, raid.fire.state, STAMP_REACH, true) && m.stamp(raid.fire.state, world.time)) this.hit(raid.fire, m);
    return true;
  }

  private hit(fire: Campfire, by: MonsterEntity) {
    fire.state.hp = Math.max(0, fire.state.hp - 1);
    this.host.strikes(by, fire.id);
    if (fire.state.hp === 0) {
      this.remove(fire);
      this.tellGuests(fire, `${by.name} har trampet dit lejrbål ud!`);
    } else if (this.host.time - fire.warnedAt > WARN_EVERY) {
      fire.warnedAt = this.host.time;
      this.tellGuests(fire, `${by.name} er ved at trampe dit lejrbål ud!`);
    }
  }

  /** Monstret er væk (dødt eller fjernet). */
  drop(m: MonsterEntity) {
    this.raids.delete(m);
  }
}

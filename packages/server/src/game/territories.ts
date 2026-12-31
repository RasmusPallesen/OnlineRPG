import type { SpawnRow, Territory } from "@onlinerpg/shared";
import type { MonsterEntity, MonsterWorld } from "./MonsterEntity";

/**
 * Dyrenes revirer (6.156). Hver flok (eller hvert dyr, der går alene) har et sted på sin rundtur, som flytter sig, og
 * dyrene holder sig ved det. Er ingen spiller i nærheden, regnes stedet bare frem, og dyrene sættes derhen, når nogen
 * kommer: så er de sjældent, hvor man så dem sidst, uden at det koster noget imens. Kommer dyret i kamp, venter stedet.
 */

/**
 * Så tæt på (m) skal en spiller være, før flokken følger dyrene og ikke omvendt. Det er uden for synsvidde (180 m), så ingen
 * ser dem blive sat hen på deres sted. Fredelige dyr går først selv ved REST_CALM; indtil da venter flokkens sted på dem.
 */
const AWAKE = 230;
const LOOK_SECONDS = 1;
/** Dyr flyttes kun, når ingen er så tæt på dem eller på det nye sted (m), og fødes kun så langt fra folk. */
const UNSEEN = 100;
const BIRTH_UNSEEN = 40;
/** Rundturens fart (m/s): lidt under dyrenes gang, så de kan følge med. */
const STROLL = 2.1;
/** Er dyret så langt (m) fra sit sted, løber det, og så langt bagud må det højst være, før flokken venter. */
const HURRY = 7;
const STRAGGLE = 16;
/** Så langt (m) rykker flokken, når den bliver skræmt. */
const FLIGHT = 26;
/** Afstanden (m) mellem dyrene, når flokken går i række. */
const FILE = 2.3;
/** Så længe (sekunder) må et dyr stå fast mod et træ, før det finder en vej uden om. */
const STUCK_SECONDS = 2;
/** Dansens fart (m/s) rundt i ringen. */
const DANCE_SPEED = 0.6;

interface Spot {
  x: number;
  z: number;
}

export interface TerritoryHost {
  /** Er en spiller inden for `radius` meter? */
  seen(p: Spot, radius: number): boolean;
  groundAt(x: number, z: number): number;
  readonly world: MonsterWorld;
}

const between = (a: number, b: number) => a + Math.random() * (b - a);
const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** Pladsen, et dyr har i sin flok. */
export class Seat {
  private occupant: MonsterEntity | null = null;
  /** Hvor dyret står i forhold til flokkens sted, når den hviler; skifter, mens det græsser. */
  private graze: Spot = { x: 0, z: 0 };
  private grazeUntil = 0;
  private best = Infinity;
  private bestAt = 0;

  constructor(
    private readonly group: Group,
    readonly index: number,
    private readonly host: TerritoryHost,
  ) {}

  /** Dyret på pladsen; null, når det er fjernet (dødt og væk, eller gået, fordi natten eller årstiden er forbi). */
  get monster(): MonsterEntity | null {
    if (this.occupant?.gone) this.occupant = null;
    return this.occupant;
  }

  /** Hvor et nyt dyr fødes, og hvor det sættes hen: bag flokkens sted på selve rundturen, for der er altid frit. */
  spot(): Spot & { rotY: number } {
    return this.group.dance ? this.target() : this.group.behind(this.index * FILE);
  }

  /** Må der fødes et dyr nu? Er hele flokken død, vender den tilbage et andet sted i reviret. */
  ready(): boolean {
    if (!this.host.seen(this.group.at, BIRTH_UNSEEN)) return true;
    return this.group.deserted() && this.group.moveOn((p) => this.host.seen(p, BIRTH_UNSEEN * 1.5));
  }

  take(monster: MonsterEntity) {
    this.occupant = monster;
    const { x, z } = this.spot();
    monster.home = { ...monster.home, x, z };
    monster.duty = () => this.follow(monster);
  }

  /** Sætter dyret hen, hvor flokken er kommet til, hvis ingen ser det. */
  catchUp() {
    const m = this.monster;
    if (!m?.alive || m.busy) return;
    const to = this.spot();
    if (far(m.body.state, to) < STRAGGLE * 2 || this.host.seen(m.body.state, UNSEEN) || this.host.seen(to, UNSEEN)) return;
    m.place(to.x, to.z, this.host.groundAt(to.x, to.z));
    m.body.state.rotY = to.rotY;
  }

  private target(): Spot & { rotY: number } {
    const { group, index } = this;
    const { at, heading } = group;
    if (group.dance) {
      const a = group.turn + (index / group.seats.length) * Math.PI * 2;
      const [x, z] = [at.x + Math.sin(a) * group.dance, at.z + Math.cos(a) * group.dance];
      return { x, z, rotY: Math.atan2(at.x - x, at.z - z) };
    }
    if (group.seats.length === 1) return { ...at, rotY: heading };
    // Hvile: spredt ud. På vej: i en løs række bag den forreste.
    if (group.resting) return { x: at.x + this.graze.x, z: at.z + this.graze.z, rotY: heading };
    const back = group.behind(index * FILE);
    const side = index === 0 ? 0 : (index % 2 ? 1 : -1) * 1.2;
    return { x: back.x + Math.cos(back.rotY) * side, z: back.z - Math.sin(back.rotY) * side, rotY: back.rotY };
  }

  /** Dyrets eget skridt i fred (MonsterEntity.duty). */
  private follow(m: MonsterEntity) {
    const { world } = this.host;
    const now = world.time;
    // Ingen i nærheden: stedet regnes frem uden dyret, som sættes derhen, når nogen kommer (catchUp).
    if (!this.group.awake) return m.standStill();
    if (this.group.dance) {
      const to = this.target();
      // Efter en kamp går danserne tilbage til ringen; ellers glider de rundt i den med ansigtet mod midten.
      if (far(m.body.state, to) > 1.5) {
        m.home = { ...m.home, x: to.x, z: to.z };
        m.moveTowards(world, to, 0.2, true);
        return;
      }
      m.standStill();
      m.place(to.x, to.z, this.host.groundAt(to.x, to.z));
      m.body.state.rotY = to.rotY;
      return;
    }
    if (this.group.resting && now >= this.grazeUntil) {
      this.grazeUntil = now + between(6, 15);
      const r = this.group.seats.length === 1 ? 2 : 2 + 1.4 * Math.sqrt(this.group.seats.length);
      const a = (this.index / this.group.seats.length) * Math.PI * 2 + between(-0.8, 0.8);
      this.graze = { x: Math.sin(a) * between(0.3, 1) * r, z: Math.cos(a) * between(0.3, 1) * r };
      this.best = Infinity;
    }
    const to = this.target();
    m.home = { ...m.home, x: to.x, z: to.z };
    const away = far(m.body.state, to);
    // Kommer det ikke nærmere, står der et træ i vejen.
    if (away < this.best - 0.3 || away < 2) {
      this.best = away;
      this.bestAt = now;
    }
    const stuck = now - this.bestAt > STUCK_SECONDS;
    if (now - this.bestAt > STUCK_SECONDS * 3) this.best = Infinity;
    m.moveTowards(world, to, 0.6, away < HURRY, !stuck && away < 40);
  }
}

class Group {
  readonly seats: Seat[] = [];
  readonly dance: number;
  /** Stedet, flokken er ved, og retningen, den går i. */
  at: Spot = { x: 0, z: 0 };
  heading = 0;
  /** Dansens drejning (radianer). */
  turn = Math.random() * Math.PI * 2;
  resting = false;
  awake = false;
  private readonly length: number;
  private readonly marks: number[] = [0];
  private s: number;
  /** Hvilen varer til tidspunktet; ellers er der så langt (m) til den næste. */
  private restUntil = 0;
  private left = between(20, 90);

  constructor(
    readonly row: string,
    private readonly territory: Territory,
    center: Spot,
    /** Hvor på turen (0-1) flokken begynder. */
    start: number,
    private readonly pace: number,
    /** Græsser længe ad gangen. */
    private readonly grazer: boolean,
    /** Hvilken vej de går rundt: enlige dyr i samme revir går samme vej, så de ikke mødes hele tiden. */
    private dir: number,
    private readonly shared: boolean,
  ) {
    this.dance = territory.dance ?? 0;
    const { route } = territory;
    for (let i = 0; i < route.length; i++) {
      const [a, b] = [route[i]!, route[(i + 1) % route.length]!];
      this.marks.push(this.marks[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.length = this.marks[route.length]!;
    this.s = start * this.length;
    if (this.dance || this.length === 0) this.at = { x: center.x, z: center.z };
    else this.locate();
  }

  private point(s: number): Spot & { heading: number } {
    const { route } = this.territory;
    const at = ((s % this.length) + this.length) % this.length;
    let i = 0;
    while (i < route.length - 1 && this.marks[i + 1]! <= at) i++;
    const [a, b] = [route[i]!, route[(i + 1) % route.length]!];
    const t = (at - this.marks[i]!) / (this.marks[i + 1]! - this.marks[i]! || 1);
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, heading: Math.atan2((b[0] - a[0]) * this.dir, (b[1] - a[1]) * this.dir) };
  }

  private locate() {
    const { x, z, heading } = this.point(this.s);
    this.at = { x, z };
    this.heading = heading;
  }

  /** Så langt (m) tilbage ad rundturen, den vej flokken kom fra. */
  behind(distance: number): Spot & { rotY: number } {
    if (this.length === 0) return { ...this.at, rotY: this.heading };
    const { x, z, heading } = this.point(this.s - distance * this.dir);
    return { x, z, rotY: heading };
  }

  deserted(): boolean {
    return this.seats.every((s) => !s.monster?.alive);
  }

  /** Flytter det tomme revirs sted hen, hvor ingen ser det. */
  moveOn(seen: (p: Spot) => boolean): boolean {
    if (this.length === 0) return false;
    for (let i = 1; i < 8; i++) {
      const s = this.s + (i / 8) * this.length;
      if (seen(this.point(s))) continue;
      this.s = s;
      this.locate();
      return true;
    }
    return false;
  }

  /** Ser efter spillere (hvert sekund) og flytter dem, som ingen ser. */
  look(host: TerritoryHost) {
    this.awake = host.seen(this.at, AWAKE) || this.seats.some((s) => s.monster?.alive && host.seen(s.monster.body.state, AWAKE));
    if (this.awake) for (const s of this.seats) s.catchUp();
  }

  update(now: number, dt: number) {
    if (this.dance) {
      if (this.awake) this.turn += (DANCE_SPEED / this.dance) * dt;
      return;
    }
    if (this.length === 0) return;
    let lag = 0;
    if (this.awake)
      for (const { monster: m } of this.seats) {
        if (!m?.alive) continue;
        const from = m.fleeing;
        if (from) return this.flee(from, now);
        if (m.busy) return;
        lag = Math.max(lag, far(m.body.state, m.home));
      }
    if (this.resting) {
      if (now < this.restUntil) return;
      this.resting = false;
      this.left = this.grazer ? between(30, 90) : between(60, 180);
      // Somme tider vender de om og går samme vej tilbage.
      if (!this.shared && !this.territory.way && Math.random() < 0.15) this.dir = -this.dir;
    }
    if (lag > STRAGGLE) return;
    const step = STROLL * this.pace * dt;
    this.s += step * this.dir;
    this.locate();
    if (this.territory.restless || (this.left -= step) > 0) return;
    this.resting = true;
    this.restUntil = now + (this.grazer ? between(18, 50) : between(8, 22));
  }

  /** Flokken er skræmt: videre ad turen, den vej der fører bort. */
  private flee(from: Spot, now: number) {
    if (this.fledAt > now - 8) return;
    this.fledAt = now;
    const [ahead, behind] = [this.point(this.s + FLIGHT), this.point(this.s - FLIGHT)];
    this.dir = far(ahead, from) >= far(behind, from) ? 1 : -1;
    this.s += FLIGHT * this.dir;
    this.resting = false;
    this.left = between(15, 40);
    this.locate();
  }
  private fledAt = -Infinity;
}

export class Territories {
  private groups: Group[] = [];
  private nextLook = 0;
  private last: number | null = null;

  constructor(private readonly host: TerritoryHost) {}

  /** Pladserne i en rækkes revir: én flok, eller et sted til hver, spredt ud over turen. */
  add(row: SpawnRow, territory: Territory, count: number, def: (kind: string) => { speed?: number; grazer: boolean }): Seat[] {
    const kind = row.members[0]!.kind;
    const { speed = 1, grazer } = def(kind);
    const alone = !territory.together && !territory.dance;
    const start = Math.random();
    const dir = territory.way ?? (Math.random() < 0.5 ? 1 : -1);
    const groups = Array.from({ length: alone ? count : 1 }, (_, i) => new Group(row.id, territory, row, start + i / count, speed, grazer, dir, alone && count > 1));
    this.groups.push(...groups);
    return Array.from({ length: count }, (_, i) => {
      const group = groups[alone ? i : 0]!;
      const seat = new Seat(group, group.seats.length, this.host);
      group.seats.push(seat);
      return seat;
    });
  }

  remove(row: string) {
    this.groups = this.groups.filter((g) => g.row !== row);
  }

  update() {
    const now = this.host.world.time;
    const dt = now - (this.last ?? now);
    this.last = now;
    const look = now >= this.nextLook;
    if (look) {
      this.nextLook = now + LOOK_SECONDS;
      for (const g of this.groups) {
        // Dem, ingen er i nærheden af, regnes frem et sekund ad gangen.
        if (!g.awake) g.update(now, LOOK_SECONDS);
        g.look(this.host);
      }
    }
    for (const g of this.groups) if (g.awake) g.update(now, dt);
  }
}

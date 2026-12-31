import { CAMPFIRE_LOGS, GATES, MONSTERS, NPCS, ZONES, campfireProblem, gateZone, isNeutral, npcZone, spawnsIn, type CampfireState, type Navigation } from "@onlinerpg/shared";
import type { Lore, Story } from "./lore";
import { tell } from "./lore";
import { BOT_ZONE, distance } from "./world";

type Point = { x: number; z: number };

/** Det, et møde skal bruge af en bot. */
export interface Guest {
  readonly name: string;
  readonly lore: Lore;
  /** Hvor den står, eller null, når den er død eller ude af spillet. */
  readonly at: Point | null;
  /** Kan den lægge det fra sig, den er i gang med? */
  readonly free: boolean;
  readonly fighting: boolean;
  /** Navnet på den, den følger, eller null. */
  readonly follows: string | null;
  /** Stykker brænde i tasken. */
  readonly wood: number;
  /** Bålene i zonen, som botten ser dem. */
  fires(): Iterable<[string, CampfireState]>;
  say(text: string): void;
  /** Den har fortalt en historie. */
  told(): void;
  /** En tilhører har fået et bedre råd, end den selv havde: hvad vil den gøre nu? null, hvis det ikke ændrede noget. */
  learn(story: Story): string | null;
}

export interface Meeting {
  readonly host: Guest;
  readonly guests: Guest[];
  /** Stedet, hvor bålet skal tændes, eller hvor det brænder. */
  at: Point;
  /** Bålets id, når det brænder. */
  fire: string | null;
  readonly since: number;
  talkAt: number;
  /** Hvem der får ordet, og hvor mange i træk der ikke havde noget nyt. */
  turn: number;
  silent: number;
  stories: number;
  /** Hvor mange historier der er fortalt om hver slags fjende. */
  readonly kinds: Map<string, number>;
  ending: boolean;
}

/** Så langt væk (m) kommer de andre fra for at være med. */
const CALL = 220;
const MAX_GUESTS = 7;
/** Så længe (s) er der mellem to møder for den samme bot, og så længe har de til at komme frem og til at snakke. */
const REST_BETWEEN = 300;
const ARRIVE = 100;
const TALK = 60;
/** Sekunder mellem to, der siger noget, så man kan nå at læse det. */
const PAUSE = 7;
/** Så tæt på (m) bålet hører man med. */
const HEARING = 9;
export const SEAT = 3;
/** Så langt (m) fra fjendernes lejre skal bålet ligge: lyset lokker dem til (6.158). */
const SAFE = 32;
const GREETINGS = ["Sæt dig ved ilden. Hvad har du mødt derude?", "Kom ind i varmen. Lad os høre, hvad I har set.", "Godt at se jer. Hvem begynder?"];
const FAREWELLS = ["Tak for snakken. Pas på jer selv derude.", "Så er vi klogere. God jagt!", "Vi ses ved det næste bål."];

const pick = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)]!;

let folk: Point[] | null = null;
const people = () => (folk ??= [...Object.values(NPCS).filter((n) => npcZone(n) === BOT_ZONE), ...Object.values(GATES).filter((g) => gateZone(g) === BOT_ZONE)]);

const hostile = () => spawnsIn(BOT_ZONE).filter((r) => r.members.some((m) => MONSTERS[m.kind] && !isNeutral(MONSTERS[m.kind]!)));

/** Er der langt nok til fjenderne til at sidde i fred? */
export const peaceful = (p: Point) => hostile().every((r) => distance(r, p) > r.radius + (r.territory ? 8 : SAFE));

/** Det nærmeste sted, hvor der kan tændes et bål, og hvor der er plads til at sidde rundt om det. */
export function fireSpot(from: Point, nav: Navigation, fires: readonly Point[], turn = Math.random() * Math.PI * 2): Point | null {
  const zone = ZONES[BOT_ZONE];
  for (let r = 8; r <= 120; r += 14)
    for (let i = 0; i < 10; i++) {
      const a = turn + (i * Math.PI) / 5;
      const p = { x: from.x + Math.sin(a) * r, z: from.z + Math.cos(a) * r };
      if (campfireProblem(zone, p, people(), fires) || !peaceful(p) || nav.isBlocked(p.x, p.z)) continue;
      const y = zone.height(p.x, p.z);
      const ring = Array.from({ length: 8 }, (_, k) => ({ x: p.x + Math.sin((k * Math.PI) / 4) * SEAT, z: p.z + Math.cos((k * Math.PI) / 4) * SEAT }));
      if (ring.every((q) => !nav.isBlocked(q.x, q.z) && Math.abs(zone.height(q.x, q.z) - y) < 0.8)) return p;
    }
  return null;
}

/**
 * Lejrbålene, bottene samles om (6.175). Den, der har noget at fortælle, kalder på dem i nærheden, tænder et bål (eller
 * bruger et, der brænder, også en rigtig spillers), og så går ordet på omgang. En historie når kun dem, der sidder der.
 */
export class Gatherings {
  readonly meetings: Meeting[] = [];
  private readonly rested = new Map<Guest, number>();
  private time = 0;

  constructor(
    private readonly nav: Navigation,
    private readonly everyone: readonly Guest[],
  ) {}

  meetingOf(g: Guest): Meeting | null {
    return this.meetings.find((m) => m.host === g || m.guests.includes(g)) ?? null;
  }
  private waits(g: Guest): boolean {
    return this.time < (this.rested.get(g) ?? 0);
  }

  /** Vil `host` samle de andre? Kun når der er nogen i nærheden, som ikke har hørt det, de har at fortælle. */
  call(host: Guest): Meeting | null {
    const from = host.at;
    if (!from || this.waits(host) || this.meetingOf(host)) return null;
    // Sidder der allerede nogen i nærheden, går den hen til dem med sit følge.
    const open = this.meetings.find((m) => !m.ending && m.guests.length < MAX_GUESTS && distance(m.at, from) < CALL / 2);
    if (open) {
      open.guests.push(host, ...this.everyone.filter((g) => g.follows === host.name && g.at && !this.meetingOf(g) && distance(g.at, from) < 60));
      return open;
    }
    const nearby = this.everyone
      .filter((g) => g !== host && g.at && g.free && !this.waits(g) && !this.meetingOf(g) && distance(g.at, from) < CALL)
      .sort((a, b) => distance(a.at!, from) - distance(b.at!, from))
      .slice(0, MAX_GUESTS);
    // En gruppe skilles ikke ad: er lederen ikke med, bliver de andre hos ham.
    const near = nearby.filter((g) => g.follows === null || g.follows === host.name || nearby.some((o) => o.name === g.follows));
    const lores = [host, ...near].map((g) => g.lore);
    if (near.length === 0 || lores.reduce((n, l) => n + l.untold(lores.filter((o) => o !== l)), 0) < 2) return null;
    const burning = [...host.fires()].filter(([, f]) => f.fuel > 60 && distance(f, from) < 120 && peaceful(f)).sort((a, b) => distance(a[1], from) - distance(b[1], from))[0];
    const at = burning ? { x: burning[1].x, z: burning[1].z } : host.wood >= CAMPFIRE_LOGS ? fireSpot(from, this.nav, [...host.fires()].map(([, f]) => f)) : null;
    if (!at) {
      this.rested.set(host, this.time + 60);
      return null;
    }
    const m: Meeting = { host, guests: near, at, fire: burning?.[0] ?? null, since: this.time, talkAt: 0, turn: 0, silent: 0, stories: 0, kinds: new Map(), ending: false };
    this.meetings.push(m);
    return m;
  }

  /** Dem, der sidder ved bålet nu. */
  present(m: Meeting): Guest[] {
    return m.fire ? [m.host, ...m.guests].filter((g) => g.at && distance(g.at, m.at) < HEARING) : [];
  }

  step(dt: number) {
    this.time += dt;
    for (const m of [...this.meetings]) this.lead(m);
  }

  private lead(m: Meeting) {
    // Den, der falder på vejen, kommer ikke.
    for (const g of m.guests.filter((g) => !g.at)) this.leave(m, g);
    const age = this.time - m.since;
    if (!m.host.at || m.guests.length === 0) return this.end(m);
    if (m.fire) {
      const burning = [...m.host.fires()].some(([id, f]) => id === m.fire && f.fuel > 0);
      if (!burning) return this.end(m);
    } else {
      const lit = [...m.host.fires()].find(([, f]) => f.owner === m.host.name && distance(f, m.at) < 6);
      if (!lit) return age > ARRIVE ? this.end(m) : undefined;
      [m.fire, m.at] = [lit[0], { x: lit[1].x, z: lit[1].z }];
    }
    const here = this.present(m);
    const all = here.length === m.guests.length + 1;
    if (m.talkAt === 0) {
      if (!all && age < ARRIVE) return;
      if (here.length < 2) return this.end(m);
      for (const g of m.guests.filter((g) => !here.includes(g))) this.leave(m, g);
      (here.includes(m.host) ? m.host : here[0]!).say(pick(GREETINGS));
      m.talkAt = this.time + PAUSE;
      return;
    }
    if (this.time < m.talkAt || here.some((g) => g.fighting)) return;
    if (m.ending) return this.end(m);
    m.talkAt = this.time + PAUSE;
    const teller = here[m.turn++ % Math.max(1, here.length)];
    const listeners = here.filter((g) => g !== teller);
    const story = teller && listeners.length > 0 ? teller.lore.storyFor(listeners.map((g) => g.lore), m.kinds) : null;
    if (teller && story) {
      m.silent = 0;
      m.stories++;
      m.kinds.set(story.kind, (m.kinds.get(story.kind) ?? 0) + 1);
      teller.say(tell(story, teller.name));
      teller.told();
      // Alle hører den; den første, den gør klogere, svarer.
      const answers = listeners.flatMap((g) => {
        const text = g.learn(story);
        return text ? [{ g, text }] : [];
      });
      if (answers.length > 0) {
        const { g, text } = pick(answers);
        setTimeout(() => g.say(text), 3000);
      }
    } else {
      m.silent++;
      m.talkAt = this.time + 0.5;
    }
    if (m.silent < here.length && age < ARRIVE + TALK) return;
    m.ending = true;
    m.talkAt = this.time + PAUSE;
    if (m.stories > 0) teller?.say(pick(FAREWELLS));
  }

  private leave(m: Meeting, g: Guest) {
    m.guests.splice(m.guests.indexOf(g), 1);
    this.rested.set(g, this.time + 60);
  }

  private end(m: Meeting) {
    this.meetings.splice(this.meetings.indexOf(m), 1);
    for (const g of [m.host, ...m.guests]) this.rested.set(g, this.time + (m.stories > 0 ? REST_BETWEEN : 90));
  }
}

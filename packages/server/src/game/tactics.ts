import { MINDS, STATUSES, barks, isStatusId, mindOf, takesControl, type BarkTopic, type MindDef, type Point2, type SupportSpell } from "@onlinerpg/shared";
import type { MonsterEntity } from "./MonsterEntity";
import type { PlayerEntity } from "./PlayerEntity";

/**
 * Monstrenes samarbejde (6.151). Hver gruppe, der kæmper mod samme spiller, får en plan et par gange i sekundet:
 * hvem der står forrest, hvem der går om i flanken og ryggen, hvem der kredser, og hvor skytterne står. Hvor god
 * planen er, afhænger af forstanden (MINDS). Monstret fører den selv ud i livet (MonsterEntity.updateChase).
 */

/** Sekunder mellem to planer. */
const PLAN_SECONDS = 0.25;
/** Så længe (s) kredser og bider flokdyr, før de bytter. */
const SWAP_SECONDS = 4;
/** Afstanden (m), flokken kredser i, og hvor hurtigt (radianer pr. sekund). */
const CIRCLE_RADIUS = 5.5;
const CIRCLE_SPEED = 0.55;
/** Grader mellem skytterne i anden række. */
const RANGED_SPACING = 38;
/** Mindst så længe (s) mellem to råb i samme gruppe, og to formularer af samme slags. */
const BARK_SECONDS = 7;
const SAME_SPELL_SECONDS = 5;
/** En ven helbredes, når livet er under denne andel. */
const HEAL_BELOW = 0.65;
/** Så tæt på (m) helbrederen må en spiller ikke komme, uden at de andre griber ind. */
const GUARD_REACH = 5;

export interface Plan {
  /** Vinklen om målet (retningen fra målet til monstrets plads), eller null: bliv, hvor du er. */
  angle: number | null;
  /** Afstanden til målet; null = monstrets egen rækkevidde. */
  radius: number | null;
  /** Går på nu. Falsk: kredser og venter på et hul. */
  press: boolean;
}

/** Det, taktikken skal vide om zonen. */
export interface TacticsWorld {
  readonly time: number;
  readonly monstersById: ReadonlyMap<string, MonsterEntity>;
  player(id: string): PlayerEntity | undefined;
  hasLineOfSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean;
  say(monster: MonsterEntity, text: string): void;
}

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const rad = (deg: number) => (deg * Math.PI) / 180;
export const mindDef = (m: MonsterEntity): MindDef => MINDS[mindOf(m.def)];
const angleFrom = (at: Point2, m: MonsterEntity) => Math.atan2(m.body.state.x - at.x, m.body.state.z - at.z);
const distance = (a: MonsterEntity | PlayerEntity, b: MonsterEntity | PlayerEntity) =>
  Math.hypot(a.body.state.x - b.body.state.x, a.body.state.z - b.body.state.z);
const share = (m: MonsterEntity) => m.state.hp / Math.max(1, m.state.maxHp);

/** Pladserne i en ring om målet, regnet fra den forreste: de andre deler resten af cirklen. */
export function ringSlots(n: number): number[] {
  // To står ikke lige over for hinanden: den ene går om i ryggen, skråt fra den anden.
  if (n === 2) return [0, rad(150)];
  return Array.from({ length: n }, (_, i) => (i * 2 * Math.PI) / n);
}

/** Pladserne i en vifte om `middle`. */
export const fanSlots = (n: number, middle: number, spacing: number): number[] =>
  Array.from({ length: n }, (_, i) => middle + rad(spacing) * (i - (n - 1) / 2));

/** Giver hver sin plads, så ingen går længere end nødvendigt (den nærmeste vælger først). */
export function assignSlots(at: readonly number[], slots: readonly number[]): number[] {
  const out = new Array<number>(at.length).fill(0);
  const pairs = at.flatMap((a, i) => slots.map((s, k) => ({ i, k, d: Math.abs(wrap(s - a)) }))).sort((a, b) => a.d - b.d);
  const [taken, done] = [new Set<number>(), new Set<number>()];
  for (const { i, k } of pairs) {
    if (done.has(i) || taken.has(k)) continue;
    out[i] = slots[k]!;
    done.add(i);
    taken.add(k);
  }
  return out;
}

interface GroupMemory {
  anchor: string;
  /** Hvornår flokken bytter, og hvem der begynder rækken. */
  swapAt: number;
  turn: number;
  barkAt: number;
  announced: boolean;
  seen: number;
}

export class Tactics {
  private readonly plans = new Map<string, Plan>();
  private readonly groups = new Map<string, GroupMemory>();
  /** Hvornår en gruppe (fraktion) må kaste samme slags formular på samme mål igen. */
  private readonly spellAt = new Map<string, number>();
  private nextAt = 0;

  constructor(private readonly world: TacticsWorld, private readonly random: () => number) {}

  planFor(monster: MonsterEntity): Plan | null {
    return this.plans.get(monster.id) ?? null;
  }

  update() {
    const now = this.world.time;
    if (now < this.nextAt) return;
    this.nextAt = now + PLAN_SECONDS;
    this.plans.clear();
    const groups = new Map<string, MonsterEntity[]>();
    for (const m of this.world.monstersById.values()) {
      if (m.ai !== "chase" || m.hidden || !m.state.target) continue;
      const key = `${m.def.faction}|${m.state.target}`;
      const list = groups.get(key);
      if (list) list.push(m);
      else groups.set(key, [m]);
    }
    for (const [key, members] of groups) {
      const target = this.world.player(members[0]!.state.target);
      if (target) this.plan(key, members, target, now);
    }
    for (const [key, g] of this.groups) if (now - g.seen > 10) this.groups.delete(key);
    if (this.spellAt.size > 200) for (const [key, at] of this.spellAt) if (at < now) this.spellAt.delete(key);
  }

  private plan(key: string, members: MonsterEntity[], target: PlayerEntity, now: number) {
    let memory = this.groups.get(key);
    if (!memory) this.groups.set(key, (memory = { anchor: "", swapAt: now + SWAP_SECONDS, turn: 0, barkAt: 0, announced: false, seen: now }));
    memory.seen = now;
    if (members.length < 2) return;
    const at = target.body.state;
    const close = members.filter((m) => m.attackRange < 4);
    const far = members.filter((m) => m.attackRange >= 4);

    // Den forreste holder spilleren optaget: lederen, ellers den sejeste. Han beholder pladsen, så længe han lever.
    let anchor = close.find((m) => m.id === memory.anchor);
    if (!anchor && close.length) {
      anchor = [...close].sort((a, b) => Number(!!b.def.elite) - Number(!!a.def.elite) || b.state.hp - a.state.hp)[0]!;
      memory.anchor = anchor.id;
    }
    const front = anchor ? angleFrom(at, anchor) : meanAngle(members.map((m) => angleFrom(at, m)));

    if (close.length > 1) {
      const minds = new Map<MindDef, MonsterEntity[]>();
      for (const m of close) minds.set(mindDef(m), [...(minds.get(mindDef(m)) ?? []), m]);
      // De tankeløse og de kloge i samme gruppe stiller sig op hver for sig, om den samme front.
      for (const [mind, some] of minds) {
        if (mind.formation === "fan") this.fan(some, at, some.includes(anchor!) ? meanAngle(some.map((m) => angleFrom(at, m))) : front, mind.spacing);
        else this.circle(some, at, front, mind, memory, now);
      }
      const talker = close.find((m) => m !== anchor && mindDef(m).speaks);
      if (talker && !memory.announced && distance(talker, target) < 14) {
        memory.announced = true;
        this.bark(anchor && mindDef(anchor).speaks ? anchor : talker, "surround");
      }
    }
    // Skytterne og magikerne står i anden række bag fronten med plads mellem sig.
    if (far.length && (far.length > 1 || anchor)) {
      const slots = fanSlots(far.length, front, RANGED_SPACING);
      const given = assignSlots(far.map((m) => angleFrom(at, m)), slots);
      far.forEach((m, i) => this.plans.set(m.id, { angle: mindDef(m).keepsDistance ? given[i]! : null, radius: null, press: true }));
    }
  }

  private fan(some: MonsterEntity[], at: Point2, middle: number, spacing: number) {
    // I rækkefølge efter, hvor de kommer fra, så de ikke krydser hinanden.
    const order = [...some].sort((a, b) => wrap(angleFrom(at, a) - middle) - wrap(angleFrom(at, b) - middle));
    fanSlots(order.length, middle, spacing).forEach((angle, i) => this.plans.set(order[i]!.id, { angle, radius: null, press: true }));
  }

  private circle(some: MonsterEntity[], at: Point2, front: number, mind: MindDef, memory: GroupMemory, now: number) {
    const room = Math.max(1, Math.ceil(some.length * mind.press));
    let press = some;
    let wait: MonsterEntity[] = [];
    if (room < some.length) {
      if (now >= memory.swapAt) {
        memory.swapAt = now + SWAP_SECONDS;
        memory.turn++;
      }
      const row = some.map((_, i) => some[(i + memory.turn) % some.length]!);
      press = row.slice(0, room);
      wait = row.slice(room);
    }
    const slots = ringSlots(press.length).map((s) => front + s);
    const leader = press.find((m) => m.id === memory.anchor);
    // Den forreste bliver stående; de andre deler resten.
    const rest = press.filter((m) => m !== leader);
    const given = assignSlots(rest.map((m) => angleFrom(at, m)), leader ? slots.slice(1) : slots);
    if (leader) this.plans.set(leader.id, { angle: null, radius: null, press: true });
    rest.forEach((m, i) => this.plans.set(m.id, { angle: given[i]!, radius: null, press: true }));
    // Resten kredser hele tiden og kommer ind bagfra, når de bytter.
    wait.forEach((m) => this.plans.set(m.id, { angle: angleFrom(at, m) + CIRCLE_SPEED, radius: CIRCLE_RADIUS, press: false }));
  }

  /** Vennerne i kampen inden for `range` meter (uden en selv). */
  allies(monster: MonsterEntity, range: number): MonsterEntity[] {
    const out: MonsterEntity[] = [];
    for (const m of this.world.monstersById.values()) {
      if (m !== monster && m.ai === "chase" && !m.hidden && m.def.faction === monster.def.faction && distance(m, monster) <= range) out.push(m);
    }
    return out;
  }

  /** En helbreder i gruppen, der kan nås. */
  healerFor(monster: MonsterEntity, range: number): MonsterEntity | null {
    return this.allies(monster, range).find((m) => m.def.traits?.support?.some((s) => s.kind === "heal")) ?? null;
  }

  /** Hvor fristende en spiller er for et monster med omtanke (ganges på truslen, så en tank stadig kan holde det). */
  appeal(monster: MonsterEntity, player: PlayerEntity): number {
    if (!mindDef(monster).picksTargets) return 1;
    let f = 1;
    if (player.state.hp < player.state.maxHp * 0.35) f *= 1.25;
    // Skytterne ser efter den, der holder de andre i live.
    if (monster.attackRange >= 4 && player.model === "priest") f *= 1.2;
    if (monster.attackRange < 4 && mindDef(monster).fallsBack && this.threatensHealer(monster, player)) f *= 1.35;
    return f;
  }

  private threatensHealer(monster: MonsterEntity, player: PlayerEntity): boolean {
    return this.allies(monster, 20).some((m) => m.def.traits?.support && distance(m, player) < GUARD_REACH);
  }

  /** Den formular, der giver mest mening lige nu, og hvem den er til; null, hvis der hellere skal angribes. */
  chooseSpell(monster: MonsterEntity, target: PlayerEntity, ready: readonly SupportSpell[]): { spell: SupportSpell; to: MonsterEntity | PlayerEntity } | null {
    const now = this.world.time;
    const free = (spell: SupportSpell, id: string) => now >= (this.spellAt.get(`${monster.def.faction}|${spell.kind}|${id}`) ?? 0);
    const sees = (to: MonsterEntity | PlayerEntity) => to === monster || this.world.hasLineOfSight(monster.body.state, to.body.state);
    // Vigtigst først: liv, så værn, så kontrol, så styrke.
    for (const kind of ["heal", "ward", "control", "buff"] as const) {
      for (const spell of ready) {
        if (spell.kind !== kind) continue;
        const friends = [monster, ...this.allies(monster, spell.range)];
        const status = spell.status && isStatusId(spell.status.id) ? spell.status.id : null;
        let to: MonsterEntity | PlayerEntity | undefined;
        if (kind === "heal") {
          to = friends.filter((m) => share(m) < HEAL_BELOW && free(spell, m.id) && sees(m)).sort((a, b) => share(a) - share(b))[0];
        } else if (!status) {
          continue;
        } else if (kind === "ward") {
          // Den, spillerne slår på: såret, men ikke fortabt.
          to = friends.filter((m) => share(m) < 0.85 && !m.statuses.has(status) && free(spell, m.id) && sees(m)).sort((a, b) => share(a) - share(b))[0];
        } else if (kind === "buff") {
          const near = friends.filter((m) => distance(m, monster) <= spell.radius!);
          if (near.filter((m) => !m.statuses.has(status)).length >= 2 && free(spell, monster.id)) to = monster;
        } else {
          // Kontrol: den, der er ved at komme for tæt på, ellers den, gruppen slås med. Aldrig oven i en anden.
          const d = distance(monster, target);
          const rested = !takesControl(status) || now >= target.controlFreeAt;
          const useful = !STATUSES[status].root || d < 7 || friends.length > 1;
          if (d <= spell.range && rested && useful && !target.statuses.has(status) && free(spell, target.id) && sees(target)) to = target;
        }
        if (!to) continue;
        this.spellAt.set(`${monster.def.faction}|${spell.kind}|${to.id}`, now + spell.cast + SAME_SPELL_SECONDS);
        return { spell, to };
      }
    }
    return null;
  }

  /** Råber noget til de andre, hvis gruppen ikke lige har råbt. */
  bark(monster: MonsterEntity, topic: BarkTopic) {
    const lines = barks(monster.def, topic);
    if (!lines.length) return;
    const key = `${monster.def.faction}|${monster.state.target}`;
    const memory = this.groups.get(key);
    if (memory && this.world.time < memory.barkAt) return;
    if (memory) memory.barkAt = this.world.time + BARK_SECONDS;
    this.world.say(monster, lines[Math.floor(this.random() * lines.length)]!);
  }
}

function meanAngle(angles: readonly number[]): number {
  return Math.atan2(angles.reduce((s, a) => s + Math.sin(a), 0), angles.reduce((s, a) => s + Math.cos(a), 0));
}

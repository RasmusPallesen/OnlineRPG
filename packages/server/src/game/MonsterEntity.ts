import {
  CharacterBody,
  EMPTY_INPUT,
  MONSTER_LEASH_RADIUS,
  MONSTERS,
  MonsterState,
  sumStats,
  type Equipment,
  type ItemStats,
  type MonsterDef,
  type MonsterSpawnPoint,
} from "@onlinerpg/shared";
import type { PlayerEntity } from "./PlayerEntity";

export type MonsterAi = "idle" | "chase" | "return" | "dead";

/** Det monstrene skal bruge fra zonen. */
export interface MonsterWorld {
  readonly time: number;
  players(): Iterable<PlayerEntity>;
  player(id: string): PlayerEntity | undefined;
  hasLineOfSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean;
  monsterAttack(monster: MonsterEntity, target: PlayerEntity): void;
}

/** Højdeforskel hvor et monster ikke opdager spillere (fx oppe på en klippe). */
const AGGRO_MAX_DY = 5;
const WANDER_RADIUS = 4;
/** Livspoint pr. sekund (andel af max) for et monster, der ikke er i kamp. */
const IDLE_REGEN = 0.05;

const horizontalDistance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

/**
 * Et monster med en enkel tilstandsmaskine:
 * idle (står/går lidt rundt) → chase (løber efter og angriber) → return
 * (går hjem og bliver helbredt, hvis det trækkes for langt væk eller
 * mister sine mål).
 */
export class MonsterEntity {
  readonly def: MonsterDef;
  readonly state = new MonsterState();
  ai: MonsterAi = "idle";
  /** Hvor meget skade hver spiller har gjort; bestemmer mål og hvem der får erfaring. */
  readonly threat = new Map<string, number>();
  diedAt = 0;
  /** Bonusser fra det monstret bærer. */
  readonly stats: ItemStats;
  private attackReadyAt = 0;
  private nextWanderAt: number;
  private wanderTarget: { x: number; z: number } | null = null;
  private regenPool = 0;

  constructor(
    readonly id: string,
    readonly spawn: MonsterSpawnPoint,
    readonly body: CharacterBody,
    now: number,
    /** Udstyret monstret blev født med (det falder, når det dør). */
    readonly gear: Equipment = {},
  ) {
    this.def = MONSTERS[spawn.kind];
    this.stats = sumStats(Object.values(gear));
    const s = this.state;
    s.kind = spawn.kind;
    s.level = this.def.level;
    s.maxHp = this.def.maxHp + this.stats.health;
    s.hp = s.maxHp;
    s.mainHand = gear.mainHand ?? "";
    s.offHand = gear.offHand ?? "";
    s.head = gear.head ?? "";
    s.chest = gear.chest ?? "";
    s.legs = gear.legs ?? "";
    s.dead = false;
    s.target = "";
    this.nextWanderAt = now + 3 + Math.random() * 8;
    this.syncFromBody();
  }

  get alive(): boolean {
    return this.ai !== "dead";
  }

  /** Et monster på vej hjem kan ikke angribes (det "undviger"). */
  get evading(): boolean {
    return this.ai === "return";
  }

  /** Giver skade. Returnerer true, hvis monstret døde af det. */
  takeDamage(amount: number, attackerId: string, now: number): boolean {
    if (!this.alive) return false;
    this.threat.set(attackerId, (this.threat.get(attackerId) ?? 0) + amount);
    this.state.hp = Math.max(0, this.state.hp - amount);
    if (this.state.hp === 0) {
      this.ai = "dead";
      this.diedAt = now;
      this.state.dead = true;
      this.state.target = "";
      this.state.locomotion = "idle";
      return true;
    }
    if (this.ai === "idle") this.ai = "chase";
    return false;
  }

  /** Glemmer en spiller (logget ud eller død). */
  forget(playerId: string) {
    this.threat.delete(playerId);
  }

  update(world: MonsterWorld, dt: number) {
    if (this.ai === "dead") return;
    switch (this.ai) {
      case "idle":
        this.updateIdle(world, dt);
        break;
      case "chase":
        this.updateChase(world);
        break;
      case "return":
        this.updateReturn();
        break;
    }
    this.syncFromBody();
  }

  private updateIdle(world: MonsterWorld, dt: number) {
    const s = this.body.state;
    // Opdag spillere i nærheden.
    let nearest: PlayerEntity | null = null;
    let nearestDist = this.def.aggroRadius;
    for (const p of world.players()) {
      if (!p.alive) continue;
      const d = horizontalDistance(s, p.body.state);
      if (d < nearestDist && Math.abs(p.body.state.y - s.y) < AGGRO_MAX_DY && world.hasLineOfSight(s, p.body.state)) {
        nearest = p;
        nearestDist = d;
      }
    }
    if (nearest) {
      this.threat.set(nearest.id, 0);
      this.ai = "chase";
      this.updateChase(world);
      return;
    }

    this.regenerate(dt);

    // Gå lidt rundt omkring spawnpunktet.
    if (!this.wanderTarget && world.time >= this.nextWanderAt) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * WANDER_RADIUS;
      this.wanderTarget = { x: this.spawn.x + Math.cos(angle) * r, z: this.spawn.z + Math.sin(angle) * r };
    }
    if (this.wanderTarget) {
      if (this.moveTowards(this.wanderTarget, 0.4, true)) {
        this.wanderTarget = null;
        this.nextWanderAt = world.time + 6 + Math.random() * 8;
      }
    } else {
      this.standStill();
    }
  }

  private updateChase(world: MonsterWorld) {
    const target = this.pickTarget(world);
    const s = this.body.state;
    if (!target || horizontalDistance(s, this.spawn) > MONSTER_LEASH_RADIUS) {
      this.startReturn();
      this.updateReturn();
      return;
    }
    this.state.target = target.id;
    const t = target.body.state;
    const dist = horizontalDistance(s, t);
    const inRange = dist <= this.def.attackRange * 0.9 && Math.abs(t.y - s.y) < 3;
    const canSee = !inRange || this.def.attackRange < 4 || world.hasLineOfSight(s, t);

    if (inRange && canSee) {
      this.standStill();
      this.face(t);
      if (world.time >= this.attackReadyAt) {
        this.attackReadyAt = world.time + this.def.attackInterval;
        world.monsterAttack(this, target);
      }
    } else {
      this.moveTowards(t, 0, false);
    }
  }

  private updateReturn() {
    if (this.moveTowards(this.spawn, 0.8, false)) {
      this.ai = "idle";
      this.state.hp = this.state.maxHp;
      this.body.state.rotY = this.spawn.rotY;
    }
  }

  /** Giver op: glemmer alle, bliver helbredt og går hjem (og kan ikke angribes imens). */
  private startReturn() {
    this.ai = "return";
    this.threat.clear();
    this.state.target = "";
    this.wanderTarget = null;
    this.state.hp = this.state.maxHp;
  }

  /** Mest truende spiller der stadig er i live og i zonen. */
  private pickTarget(world: MonsterWorld): PlayerEntity | null {
    let best: PlayerEntity | null = null;
    let bestThreat = -1;
    for (const [id, threat] of this.threat) {
      const p = world.player(id);
      if (!p || !p.alive) {
        this.threat.delete(id);
        continue;
      }
      // Det nuværende mål vinder ved lighed, så monstret ikke skifter frem og tilbage.
      const bonus = id === this.state.target ? 0.1 : 0;
      if (threat + bonus > bestThreat) {
        best = p;
        bestThreat = threat + bonus;
      }
    }
    return best;
  }

  /** Bevæger monstret mod et punkt. Returnerer true, når det er inden for `stopAt`. */
  private moveTowards(to: { x: number; z: number }, stopAt: number, walk: boolean): boolean {
    const s = this.body.state;
    const dx = to.x - s.x;
    const dz = to.z - s.z;
    if (Math.hypot(dx, dz) <= Math.max(stopAt, 0.15)) {
      this.standStill();
      return true;
    }
    this.body.step({ forward: 1, strafe: 0, yaw: Math.atan2(dx, dz), jump: false, walk });
    return false;
  }

  private standStill() {
    this.body.step({ ...EMPTY_INPUT, yaw: this.body.state.rotY });
  }

  private face(to: { x: number; z: number }) {
    const s = this.body.state;
    s.rotY = Math.atan2(to.x - s.x, to.z - s.z);
  }

  private regenerate(dt: number) {
    const s = this.state;
    if (s.hp >= s.maxHp) return;
    this.regenPool += s.maxHp * IDLE_REGEN * dt;
    const whole = Math.floor(this.regenPool);
    if (whole > 0) {
      this.regenPool -= whole;
      s.hp = Math.min(s.maxHp, s.hp + whole);
    }
  }

  private syncFromBody() {
    const b = this.body.state;
    const s = this.state;
    s.x = b.x;
    s.y = b.y;
    s.z = b.z;
    s.rotY = b.rotY;
    s.locomotion = b.locomotion;
  }
}

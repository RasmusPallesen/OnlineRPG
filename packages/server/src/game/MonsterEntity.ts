import {
  CharacterBody,
  EMPTY_INPUT,
  classedMonster,
  type CharacterModel,
  MIN_RANGED_DISTANCE,
  MONSTER_LEASH_RADIUS,
  MONSTER_MELEE_RANGE,
  meleeWeaponIn,
  weaponOf,
  MONSTERS,
  MonsterState,
  StatusSet,
  type NavGrid,
  type Point2,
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
  readonly nav: NavGrid;
  players(): Iterable<PlayerEntity>;
  player(id: string): PlayerEntity | undefined;
  hasLineOfSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean;
  monsterAttack(monster: MonsterEntity, target: PlayerEntity): void;
  /** Social aggro: monstre af samme fraktion i nærheden slutter sig til kampen mod `playerId`. */
  callForHelp(monster: MonsterEntity, playerId: string): void;
  /** Vil monstret angribe denne spiller på syne? (fraktionsanseelse) */
  isHostileTo(monster: MonsterEntity, player: PlayerEntity): boolean;
  /** Et levende monster fra en fraktion i krig med monstrets egen, inden for dets syn (eller null). */
  foeFor(monster: MonsterEntity): MonsterEntity | null;
  /** Et monster slår et andet (fraktionskrig). Ingen erfaring eller bytte til nogen. */
  monsterStrike(attacker: MonsterEntity, victim: MonsterEntity): void;
}

/** Højdeforskel hvor et monster ikke opdager spillere (fx oppe på en klippe). */
const AGGRO_MAX_DY = 5;
/** Sekunder et skifte mellem skydevåben og nærkamp tager. */
const WEAPON_SWITCH_SECONDS = 0.8;
/** Hvor langt et monster vandrer fra sin plads, hvis det ikke selv siger andet (MonsterDef.roam). */
const WANDER_RADIUS = 4;
/** Livspoint pr. sekund (andel af max) for et monster, der ikke er i kamp. */
const IDLE_REGEN = 0.05;

/** Hvor ofte en vej regnes ud igen, og hvor meget målet må flytte sig imens. */
const PATH_REFRESH_SECONDS = 1;
const PATH_GOAL_TOLERANCE = 1.5;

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
  /** Hvem monstret vil angribe: skade gange evnernes trusselsfaktor, plus provokation. Skade (`threat`) bestemmer belønningen. */
  readonly aggro = new Map<string, number>();
  readonly statuses = new StatusSet();
  /** Provokation: angriber kun denne spiller indtil tidspunktet. */
  private tauntId = "";
  private tauntUntil = 0;
  /** Et monster fra en fjendtlig fraktion, vi kæmper mod (kun når ingen spiller er involveret). */
  foe: MonsterEntity | null = null;
  private nextFoeScanAt = 0;
  /** Spilleren monstret netop gik til angreb på, og som naboerne skal hjælpes mod (se update). */
  private callFor: string | null = null;
  private moveCredit = 1;
  diedAt = 0;
  /** Bonusser fra det monstret bærer. */
  readonly stats: ItemStats;
  private attackReadyAt = 0;
  /**
   * Skytter (armbrøst, bue) kan kun skyde på afstand. Kommer en spiller for tæt på, putter de våbnet væk og
   * slår med hænderne, eller med et nærkampsvåben i den anden hånd, hvis de har et.
   */
  meleeMode = false;
  private nextWanderAt: number;
  private wanderTarget: { x: number; z: number } | null = null;
  private regenPool = 0;
  /** Vejen rundt om forhindringer (når der ikke er frit udsyn til målet). */
  private path: Point2[] | null = null;
  private pathGoal: Point2 = { x: 0, z: 0 };
  private pathAt = -Infinity;

  constructor(
    readonly id: string,
    readonly spawn: MonsterSpawnPoint,
    readonly body: CharacterBody,
    now: number,
    /** Udstyret monstret blev født med (det falder, når det dør). */
    readonly gear: Equipment = {},
    /** Klassen et menneskemonster blev født som (styrer angrebet, se classedMonster). */
    readonly cls?: CharacterModel,
  ) {
    this.def = classedMonster(MONSTERS[spawn.kind]!, cls);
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
    s.cls = cls ?? "";
    s.dead = false;
    s.target = "";
    this.nextWanderAt = now + 3 + Math.random() * 8;
    this.syncFromBody();
  }

  get alive(): boolean {
    return this.ai !== "dead";
  }

  /** Bruger monstret et skydevåben (eller en bue/armbrøst-klasse) som kan skifte til nærkamp? */
  get shooter(): boolean {
    return this.def.projectile === "bolt";
  }

  /** Nærkampsvåbnet monstret har i hånden i nærkampstilstand (den anden hånd), ellers null (hænder). */
  get closeWeapon(): string | null {
    return meleeWeaponIn(this.gear.offHand);
  }

  /** Angrebsafstanden lige nu: skytter i nærkamp når kun lige frem. */
  get attackRange(): number {
    return this.meleeMode ? MONSTER_MELEE_RANGE : this.def.attackRange;
  }

  /** Kraft fra udstyret lige nu: det skydevåben, der er puttet væk, tæller ikke med i nærkamp. */
  get power(): number {
    const main = this.gear.mainHand;
    const stowed = this.meleeMode && main && weaponOf(main)?.kind === "ranged";
    return this.stats.power - (stowed ? sumStats([main]).power : 0);
  }

  /** Skytten tager sit skydevåben frem igen (når kampen er forbi). */
  private resetWeapon() {
    this.meleeMode = false;
    this.state.mainHand = this.gear.mainHand ?? "";
  }

  /** Skifter mellem skyde- og nærkampstilstand ud fra afstanden til målet (med luft i grænsen, så den ikke blinker). */
  private updateWeaponMode(world: MonsterWorld, distance: number) {
    if (!this.shooter) return;
    const wantMelee = this.meleeMode ? distance < MIN_RANGED_DISTANCE + 2 : distance < MIN_RANGED_DISTANCE;
    if (wantMelee === this.meleeMode) return;
    this.meleeMode = wantMelee;
    // Skiftet tager et øjeblik; imens synes våbnet at blive trukket eller puttet væk.
    this.attackReadyAt = Math.max(this.attackReadyAt, world.time + WEAPON_SWITCH_SECONDS);
    this.state.mainHand = wantMelee ? "" : (this.gear.mainHand ?? "");
  }

  /** Et monster på vej hjem kan ikke angribes (det "undviger"). */
  get evading(): boolean {
    return this.ai === "return";
  }

  /** Gør monstret opmærksomt på en spiller (uden skade), fx ved provokation eller helbredelse. */
  engage(playerId: string, aggro: number) {
    if (!this.alive || this.evading) return;
    if (!this.threat.has(playerId)) this.threat.set(playerId, 0);
    this.aggro.set(playerId, (this.aggro.get(playerId) ?? 0) + aggro);
    if (this.ai === "idle") this.goChase(playerId);
  }

  /** Tvinger monstret til at angribe en spiller et stykke tid, og gør vedkommende til den mest truende. */
  taunt(playerId: string, until: number) {
    if (!this.alive || this.evading) return;
    this.engage(playerId, 0);
    let top = 0;
    for (const a of this.aggro.values()) top = Math.max(top, a);
    this.aggro.set(playerId, Math.max(this.aggro.get(playerId) ?? 0, top + 1));
    this.tauntId = playerId;
    this.tauntUntil = until;
    this.state.target = playerId;
  }

  /** Giver skade. `aggro` er den trussel skaden giver (standard lige så meget som skaden). Returnerer true, hvis monstret døde af det. */
  takeDamage(amount: number, attackerId: string, now: number, aggro = amount): boolean {
    if (!this.alive) return false;
    this.threat.set(attackerId, (this.threat.get(attackerId) ?? 0) + amount);
    this.aggro.set(attackerId, (this.aggro.get(attackerId) ?? 0) + aggro);
    this.state.hp = Math.max(0, this.state.hp - amount);
    if (amount > 0) this.statuses.breakOnDamage();
    if (this.state.hp === 0) {
      this.ai = "dead";
      this.diedAt = now;
      this.state.dead = true;
      this.state.target = "";
      this.state.locomotion = "idle";
      this.statuses.clear();
      this.state.statuses = "";
      return true;
    }
    if (this.ai === "idle") this.goChase(attackerId);
    return false;
  }

  /** Et slag fra et andet monster (fraktionskrig): ingen trussel, men det slås tilbage. Returnerer true, hvis monstret døde. */
  takeHit(amount: number, attacker: MonsterEntity, now: number): boolean {
    if (!this.alive || this.evading) return false;
    this.state.hp = Math.max(0, this.state.hp - amount);
    if (amount > 0) this.statuses.breakOnDamage();
    if (this.state.hp === 0) {
      this.ai = "dead";
      this.diedAt = now;
      this.state.dead = true;
      this.state.target = "";
      this.state.locomotion = "idle";
      this.statuses.clear();
      this.state.statuses = "";
      this.foe = null;
      return true;
    }
    // Slår tilbage, hvis monstret ikke allerede er i kamp med en spiller eller en anden fjende.
    if (this.ai === "idle" && !this.foe) this.foe = attacker;
    return false;
  }

  /** Går fra hvile til kamp; naboer af samme fraktion kaldes til hjælp (én gang). */
  private goChase(playerId: string) {
    this.foe = null;
    this.ai = "chase";
    this.callFor = playerId;
  }

  /** Mister vreden mod en spiller (Forsvind): skaden tæller stadig til belønningen. */
  loseAggro(playerId: string) {
    this.aggro.delete(playerId);
    if (this.tauntId === playerId) this.tauntId = "";
    if (this.state.target === playerId) this.state.target = "";
  }

  /** Glemmer en spiller (logget ud eller død). */
  forget(playerId: string) {
    this.threat.delete(playerId);
    this.aggro.delete(playerId);
    if (this.tauntId === playerId) this.tauntId = "";
  }

  update(world: MonsterWorld, dt: number) {
    if (this.ai === "dead") return;
    if (this.callFor) {
      const who = this.callFor;
      this.callFor = null;
      if (this.def.socialRadius !== 0) world.callForHelp(this, who);
    }
    if (this.statuses.stunned) {
      this.standStill();
      this.syncFromBody();
      return;
    }
    if (this.statuses.feared) {
      this.flee(world);
      this.syncFromBody();
      return;
    }
    switch (this.ai) {
      case "idle":
        if (this.foe) this.updateSkirmish(world);
        else this.updateIdle(world, dt);
        break;
      case "chase":
        this.updateChase(world);
        break;
      case "return":
        this.updateReturn(world);
        break;
    }
    this.syncFromBody();
  }

  /** Rædselsslagen: løber væk fra den, der lagde skrækken (eller fra nærmeste spiller). */
  private flee(world: MonsterWorld) {
    const s = this.body.state;
    const from = world.player(this.statuses.sourceOf("feared") ?? "") ?? this.nearestPlayer(world);
    if (!from) {
      this.standStill();
      return;
    }
    const f = from.body.state;
    const dx = s.x - f.x;
    const dz = s.z - f.z;
    const d = Math.hypot(dx, dz) || 1;
    this.moveTowards(world, { x: s.x + (dx / d) * 12, z: s.z + (dz / d) * 12 }, 0, false);
  }

  private nearestPlayer(world: MonsterWorld): PlayerEntity | null {
    const s = this.body.state;
    let best: PlayerEntity | null = null;
    let bestDist = Infinity;
    for (const p of world.players()) {
      if (!p.alive) continue;
      const d = horizontalDistance(s, p.body.state);
      if (d < bestDist) {
        best = p;
        bestDist = d;
      }
    }
    return best;
  }

  /** Hjælper et nabomonster, der er gået til angreb: går direkte i kamp mod spilleren uden selv at få trussel. */
  assist(playerId: string) {
    if (!this.alive || this.ai !== "idle") return;
    this.threat.set(playerId, 0);
    this.aggro.set(playerId, 0);
    this.ai = "chase";
  }

  private updateIdle(world: MonsterWorld, dt: number) {
    const s = this.body.state;
    // Opdag spillere i nærheden.
    let nearest: PlayerEntity | null = null;
    let nearestDist = this.def.aggroRadius;
    for (const p of world.players()) {
      if (!p.alive) continue;
      const d = horizontalDistance(s, p.body.state);
      if (
        d < nearestDist &&
        Math.abs(p.body.state.y - s.y) < AGGRO_MAX_DY &&
        world.isHostileTo(this, p) &&
        world.hasLineOfSight(s, p.body.state)
      ) {
        nearest = p;
        nearestDist = d;
      }
    }
    if (nearest) {
      this.threat.set(nearest.id, 0);
      this.aggro.set(nearest.id, 0);
      this.goChase(nearest.id);
      this.updateChase(world);
      return;
    }

    // Ingen spillere i nærheden: er der et fjendtligt monster (fraktionskrig), går vi efter det.
    if (world.time >= this.nextFoeScanAt) {
      this.nextFoeScanAt = world.time + 0.6 + Math.random() * 0.4;
      const foe = world.foeFor(this);
      if (foe) {
        this.foe = foe;
        this.updateSkirmish(world);
        return;
      }
    }

    this.regenerate(dt);

    // Gå lidt rundt omkring spawnpunktet.
    if (!this.wanderTarget && world.time >= this.nextWanderAt) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (this.def.roam ?? WANDER_RADIUS);
      this.wanderTarget = { x: this.spawn.x + Math.cos(angle) * r, z: this.spawn.z + Math.sin(angle) * r };
    }
    if (this.wanderTarget) {
      if (this.moveTowards(world, this.wanderTarget, 0.4, true)) {
        this.wanderTarget = null;
        this.nextWanderAt = world.time + 6 + Math.random() * 8;
      }
    } else {
      this.standStill();
    }
  }

  /** Kamp mod et fjendtligt monster: ens bevægelse og angreb som mod en spiller, men uden trussel og belønning. */
  private updateSkirmish(world: MonsterWorld) {
    const foe = this.foe;
    const s = this.body.state;
    if (!foe || !foe.alive || foe.evading || horizontalDistance(s, this.spawn) > MONSTER_LEASH_RADIUS) {
      this.foe = null;
      this.resetWeapon();
      this.state.target = "";
      this.standStill();
      return;
    }
    const t = foe.body.state;
    const dist = horizontalDistance(s, t);
    this.updateWeaponMode(world, dist);
    const range = this.attackRange;
    const inRange = dist <= range * 0.9 && Math.abs(t.y - s.y) < 3;
    if (inRange && (range < 4 || world.hasLineOfSight(s, t))) {
      this.standStill();
      this.face(t);
      const muted = this.statuses.silenced && range >= 4;
      if (!muted && world.time >= this.attackReadyAt) {
        this.attackReadyAt = world.time + this.def.attackInterval;
        world.monsterStrike(this, foe);
      }
    } else {
      this.moveTowards(world, t, 0, false);
    }
  }

  private updateChase(world: MonsterWorld) {
    const target = this.pickTarget(world);
    const s = this.body.state;
    if (!target || horizontalDistance(s, this.spawn) > MONSTER_LEASH_RADIUS) {
      this.startReturn();
      this.updateReturn(world);
      return;
    }
    this.state.target = target.id;
    const t = target.body.state;
    const dist = horizontalDistance(s, t);
    this.updateWeaponMode(world, dist);
    const range = this.attackRange;
    const inRange = dist <= range * 0.9 && Math.abs(t.y - s.y) < 3;
    const canSee = !inRange || range < 4 || world.hasLineOfSight(s, t);

    if (inRange && canSee) {
      this.standStill();
      this.face(t);
      // Tavse skytter og magikere kan ikke angribe.
      const muted = this.statuses.silenced && range >= 4;
      if (!muted && world.time >= this.attackReadyAt) {
        this.attackReadyAt = world.time + this.def.attackInterval;
        world.monsterAttack(this, target);
      }
    } else {
      this.moveTowards(world, t, 0, false);
    }
  }

  private updateReturn(world: MonsterWorld) {
    if (this.moveTowards(world, this.spawn, 0.8, false)) {
      this.ai = "idle";
      this.state.hp = this.state.maxHp;
      this.body.state.rotY = this.spawn.rotY;
    }
  }

  /** Giver op: glemmer alle, bliver helbredt og går hjem (og kan ikke angribes imens). */
  private startReturn() {
    this.resetWeapon();
    this.ai = "return";
    this.threat.clear();
    this.aggro.clear();
    this.tauntId = "";
    this.statuses.clear();
    this.state.statuses = "";
    this.state.target = "";
    this.wanderTarget = null;
    this.state.hp = this.state.maxHp;
  }

  /** Mest truende spiller der stadig er i live og i zonen. */
  private pickTarget(world: MonsterWorld): PlayerEntity | null {
    if (this.tauntId && world.time < this.tauntUntil) {
      const taunter = world.player(this.tauntId);
      if (taunter?.alive) return taunter;
    }
    let best: PlayerEntity | null = null;
    let bestThreat = -1;
    for (const [id, threat] of this.aggro) {
      const p = world.player(id);
      if (!p || !p.alive) {
        this.aggro.delete(id);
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

  /**
   * Bevæger monstret mod et punkt, uden om huse og andre forhindringer.
   * Returnerer true, når det er inden for `stopAt`.
   */
  private moveTowards(world: MonsterWorld, to: Point2, stopAt: number, walk: boolean): boolean {
    const s = this.body.state;
    if (Math.hypot(to.x - s.x, to.z - s.z) <= Math.max(stopAt, 0.15)) {
      this.standStill();
      this.path = null;
      return true;
    }
    if (this.statuses.rooted) {
      this.standStill();
      return false;
    }
    // Sænkede monstre springer en del af skridtene over.
    this.moveCredit = Math.min(1, this.moveCredit) + this.statuses.speed * (this.def.speed ?? 1);
    if (this.moveCredit < 1) {
      this.standStill();
      return false;
    }
    this.moveCredit -= 1;
    const next = this.nextWaypoint(world, to);
    this.body.step({ forward: 1, strafe: 0, yaw: Math.atan2(next.x - s.x, next.z - s.z), jump: false, walk });
    return false;
  }

  /** Hvor monstret skal gå hen nu: direkte mod målet, eller til næste punkt på en vej uden om. */
  private nextWaypoint(world: MonsterWorld, to: Point2): Point2 {
    const s = this.body.state;
    if (world.nav.clearLine(s, to)) {
      this.path = null;
      return to;
    }
    const stale =
      !this.path ||
      world.time - this.pathAt > PATH_REFRESH_SECONDS ||
      Math.hypot(to.x - this.pathGoal.x, to.z - this.pathGoal.z) > PATH_GOAL_TOLERANCE;
    if (stale) {
      // En vej, der ikke kunne findes, huskes som tom, så søgningen ikke gentages hvert trin.
      this.path = world.nav.findPath(s, to) ?? [];
      this.pathGoal = { x: to.x, z: to.z };
      this.pathAt = world.time;
    }
    const path = this.path;
    if (!path || path.length === 0) return to;
    // Spring punkter over, der er nået, eller som der allerede er frit udsyn forbi.
    while (path.length > 1 && (Math.hypot(path[0]!.x - s.x, path[0]!.z - s.z) < 0.5 || world.nav.clearLine(s, path[1]!))) {
      path.shift();
    }
    return path[0]!;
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

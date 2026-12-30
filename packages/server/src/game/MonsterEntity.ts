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
  type Navigation,
  type Point2,
  sumStats,
  type Equipment,
  type HeavyAttack,
  type ItemStats,
  type MonsterDef,
  type MonsterPhase,
  type MonsterSpawnPoint,
} from "@onlinerpg/shared";
import type { PlayerEntity } from "./PlayerEntity";

export type MonsterAi = "idle" | "chase" | "return" | "dead";

/** Det monstrene skal bruge fra zonen. */
export interface MonsterWorld {
  readonly time: number;
  readonly nav: Navigation;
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
  /** Et sky dyr stikker af: resten af flokken følger med. */
  startle(monster: MonsterEntity, from: Point2): void;
  /** Et sovende monster er vågnet (råbet, MonsterTraits.dormant.say). */
  monsterWoke(monster: MonsterEntity): void;
  /** En bossfase begynder: råb, vækning, tilkaldelse og statusser (MonsterPhase). */
  monsterPhase(monster: MonsterEntity, phase: MonsterPhase): void;
  /** Bossen giver op eller dør: de tilkaldte forsvinder. */
  monsterReset(monster: MonsterEntity): void;
  /** Hvor mange af monstrets tilkaldte der stadig lever. */
  summonsAlive(monster: MonsterEntity): number;
  /** Et opløst monster samler sig et andet sted (nær sin plads). */
  monsterReappear(monster: MonsterEntity): void;
  /** Kædetrækket: målet trækkes hen foran monstret. */
  monsterPull(monster: MonsterEntity, target: PlayerEntity): void;
  /** Et varslet angreb begynder: alle får feltet at se. */
  monsterHeavyStart(monster: MonsterEntity, attack: HeavyAttack): void;
  /** Varslet er slut: slaget rammer alle, der stadig står i feltet. */
  monsterHeavyHit(monster: MonsterEntity, attack: HeavyAttack): void;
  /** Tågen om bossen rammer spillerne tæt på (én gang pr. sekund). */
  monsterAura(monster: MonsterEntity, aura: NonNullable<MonsterPhase["aura"]>): void;
}

/** Sekunder inde i kampen, før det første tunge angreb kommer, og mindst mellem to af dem. */
const HEAVY_FIRST_SECONDS = 4;
const HEAVY_GAP_SECONDS = 7;
/** Så tæt på (andel af feltets rækkevidde) skal målet være, før monstret sigter: ellers er det for let at undgå. */
const HEAVY_REACH = 0.75;

/** Højdeforskel hvor et monster ikke opdager spillere (fx oppe på en klippe). */
const AGGRO_MAX_DY = 5;
/** Sekunder et skifte mellem skydevåben og nærkamp tager. */
const WEAPON_SWITCH_SECONDS = 0.8;
/** Hvor langt et monster vandrer fra sin plads, hvis det ikke selv siger andet (MonsterDef.roam). */
const WANDER_RADIUS = 4;
/** Kædetrækket rækker ikke helt tæt på: målet skal stå mindst så langt væk. */
export const PULL_MIN_DISTANCE = 5;
/** Sekunder et monster højst bruger på at nå et vandremål. */
const WANDER_GIVE_UP_SECONDS = 10;
/** Sekunder et monster i kamp står uden vej til målet (fx bag en låst dør), før det giver op og går hjem. */
const NO_WAY_GIVE_UP_SECONDS = 4;
/** Så længe (sekunder) løber et sky dyr, og så længe må det hvile bagefter, før det kan spurte igen. */
const FLIGHT_SECONDS = 4.5;
const FLIGHT_REST_SECONDS = 6;
/** Flugten vender hjemad, når dyret er så langt (m) fra sin plads. */
const FLIGHT_REACH = MONSTER_LEASH_RADIUS - 8;
/** Livspoint pr. sekund (andel af max) for et monster, der ikke er i kamp. */
const IDLE_REGEN = 0.05;
/** Så langt væk (m) må en, der slår på monstret, være, før det vender sig mod ham midt i en kamp med en spiller. */
const RIVAL_REACH = 20;
/** Så længe (sekunder) lader det fjender være, når det er blevet trukket for langt væk. */
const FOE_REST_SECONDS = 4;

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
  /** Et monster eller en vagt, vi kæmper mod (når ingen spiller er målet). */
  foe: MonsterEntity | null = null;
  /**
   * Den, der slår på monstret, mens det kæmper mod en spiller, og hvor meget: gør vagten mere skade end den mest
   * truende spiller, vender monstret sig mod vagten (6.146).
   */
  private rival: MonsterEntity | null = null;
  private rivalAggro = 0;
  /** Skade fra andre end spillere. Den tæller med, når et drab skal deles (ZoneWorld.playersEarned). */
  otherDamage = 0;
  /** Stedet, monstret hører til: herfra regnes snoren, og hertil går det hjem. En vagt på runde flytter det med sig. */
  home: { x: number; z: number; rotY: number };
  /** NPC'en, vagten er (se MonsterState.npc), og navnet, den kendes på. */
  npcName: string | null = null;
  /** En vagts tjeneste, når der er ro: runden eller posten (guards.ts). Træder i stedet for at vandre. */
  duty: (() => void) | null = null;
  /** Hvor langt (m) en vagt ser fjender, når det ikke er aggroRadius (alarm). */
  sight: number | null = null;
  /** Hvor hurtigt en vagt går på sin runde i forhold til normal gang. */
  pace = 1;
  private nextFoeScanAt = 0;
  /** Spilleren monstret netop gik til angreb på, og som naboerne skal hjælpes mod (se update). */
  private callFor: string | null = null;
  private moveCredit = 1;
  diedAt = 0;
  /** Sover skjult (MonsterTraits.dormant), til en fjende kommer tæt på. */
  dormant = false;
  /** Opløst (en bossfases `vanish`): usynlig og kan ikke rammes indtil tidspunktet, eller til de tilkaldte er døde. */
  vanishedUntil = 0;
  vanished = false;
  /** Den sidste bossfase, monstret er gået ind i (-1 = ingen endnu). */
  phase = -1;
  /** Tilkaldt af en boss: taber intet og hører ikke til en spawn-plads. */
  summonedBy: MonsterEntity | null = null;
  private pullReadyAt = 0;
  /** Det tunge angreb, monstret er ved at varsle, og hvornår det falder. */
  heavy: { attack: HeavyAttack; hitAt: number } | null = null;
  /** Hvornår hvert tungt angreb er klart igen, og hvornår det næste (uanset hvilket) må komme. 0 = kampen er ikke begyndt. */
  private readonly heavyReadyAt = new Map<HeavyAttack, number>();
  private nextHeavyAt = 0;
  private nextAuraAt = 0;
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
  /** Hvornår monstret giver op at nå sit vandremål (fx hvis en anden står i vejen). */
  private wanderUntil = 0;
  /** Netop ramt i fred: et sky dyr løber, før det slår fra sig. */
  private hurt = false;
  /** Flugten (sky dyr): hvor faren var, hvor længe der løbes, og hvornår kræfterne er tilbage. */
  private danger: Point2 | null = null;
  private flightUntil = 0;
  private flightReadyAt = 0;
  /** Siden hvornår der ingen vej har været til målet i kamp (null = der er en vej). */
  private noWaySince: number | null = null;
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
    this.home = { x: spawn.x, z: spawn.z, rotY: spawn.rotY };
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
    this.dormant = !!this.def.traits?.dormant;
    s.hidden = this.dormant;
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

  /** Et monster på vej hjem kan ikke angribes (det "undviger"); det kan et skjult (sovende eller opløst) heller ikke. */
  get evading(): boolean {
    return this.ai === "return" || this.hidden;
  }

  /** Sover eller er opløst: usynligt for spillerne. */
  get hidden(): boolean {
    return this.dormant || this.vanished;
  }

  /** Vågner (fra MonsterTraits.dormant) og går evt. til angreb på `playerId`. */
  wake(world: MonsterWorld, playerId?: string) {
    if (!this.alive || !this.dormant) return;
    this.dormant = false;
    this.state.hidden = false;
    world.monsterWoke(this);
    if (playerId) {
      this.threat.set(playerId, this.threat.get(playerId) ?? 0);
      this.aggro.set(playerId, this.aggro.get(playerId) ?? 0);
      this.goChase(playerId);
    }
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
      this.heavy = null;
      this.diedAt = now;
      this.state.dead = true;
      this.state.target = "";
      this.state.locomotion = "idle";
      this.statuses.clear();
      this.state.statuses = "";
      return true;
    }
    if (this.ai === "idle") {
      this.goChase(attackerId);
      this.hurt = true;
    }
    return false;
  }

  /** Navnet i beskeder: NPC'ens eget, hvis monstret er en vagt. */
  get name(): string {
    return this.npcName ?? this.def.name;
  }

  /** I kamp, med en spiller eller et andet monster. */
  get fighting(): boolean {
    return this.ai === "chase" || (this.alive && this.foe !== null);
  }

  /** Et slag fra et andet monster eller en vagt: ingen trussel, men det slås tilbage. Returnerer true, hvis monstret døde. */
  takeHit(amount: number, attacker: MonsterEntity, now: number): boolean {
    if (!this.alive || this.evading) return false;
    this.otherDamage += Math.min(amount, this.state.hp);
    this.state.hp = Math.max(0, this.state.hp - amount);
    if (amount > 0) this.statuses.breakOnDamage();
    if (this.state.hp === 0) {
      this.ai = "dead";
      this.heavy = null;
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
    if (this.ai === "idle" && !this.foe) {
      this.foe = attacker;
      if (!this.def.traits?.skittish?.bold) this.bolt(attacker.body.state, now);
    } else if (this.ai === "chase") {
      if (this.rival !== attacker && this.rival?.alive !== true) this.rivalAggro = 0;
      this.rival = attacker;
      this.rivalAggro += amount;
    }
    return false;
  }

  /** Går fra hvile til kamp; naboer af samme fraktion kaldes til hjælp (én gang). */
  private goChase(playerId: string) {
    // Står det allerede og slås med en vagt, glemmer det ham ikke: spilleren skal gøre mere skade end han.
    this.rival = this.foe;
    this.rivalAggro = this.foe ? this.otherDamage : 0;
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
    if (this.hurt) {
      this.hurt = false;
      const from = this.pickTarget(world);
      if (from && !this.def.traits?.skittish?.bold && this.bolt(from.body.state, world.time)) world.startle(this, from.body.state);
    }
    if (this.dormant) {
      this.updateDormant(world);
      this.syncFromBody();
      return;
    }
    if (this.vanished) {
      this.updateVanished(world);
      this.syncFromBody();
      return;
    }
    if (this.statuses.stunned) {
      this.standStill();
      this.syncFromBody();
      return;
    }
    if (this.heavy) {
      // Sigter: står fast og drejer ikke med, så man kan gå uden om.
      this.standStill();
      if (world.time >= this.heavy.hitAt) {
        const { attack } = this.heavy;
        this.heavy = null;
        this.attackReadyAt = Math.max(this.attackReadyAt, world.time + 1);
        world.monsterHeavyHit(this, attack);
      }
      this.syncFromBody();
      return;
    }
    if (this.statuses.feared) {
      this.flee(world);
      this.syncFromBody();
      return;
    }
    if (this.danger && this.ai !== "return") {
      if (world.time < this.flightUntil) {
        this.runFrom(world, this.danger);
        this.syncFromBody();
        return;
      }
      this.danger = null;
      this.wanderTarget = null;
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

  /** Sover: står helt stille, til en fjendtlig spiller kommer inden for radius (højdeforskellen tæller som ved aggro). */
  private updateDormant(world: MonsterWorld) {
    this.standStill();
    const radius = this.def.traits?.dormant?.radius ?? 0;
    const s = this.body.state;
    for (const p of world.players()) {
      if (!p.alive || !world.isHostileTo(this, p)) continue;
      if (horizontalDistance(s, p.body.state) <= radius && Math.abs(p.body.state.y - s.y) < AGGRO_MAX_DY) {
        this.wake(world, p.id);
        return;
      }
    }
  }

  /** Opløst: venter, til tiden er gået, eller de tilkaldte er døde, og samler sig så et andet sted. */
  private updateVanished(world: MonsterWorld) {
    this.standStill();
    // Er alle fjender væk (døde eller logget ud), giver det op med det samme.
    if (!this.pickTarget(world)) {
      this.startReturn(world);
      return;
    }
    if (world.time < this.vanishedUntil && world.summonsAlive(this) > 0) return;
    this.vanished = false;
    this.state.hidden = false;
    world.monsterReappear(this);
  }

  /** Går ind i de bossfaser, livet nu er nede under (MonsterTraits.phases). */
  private updatePhases(world: MonsterWorld) {
    const phases = this.def.traits?.phases;
    if (!phases) return;
    const share = this.state.hp / Math.max(1, this.state.maxHp);
    while (this.phase + 1 < phases.length && share <= phases[this.phase + 1]!.at) {
      this.phase++;
      const phase = phases[this.phase]!;
      world.monsterPhase(this, phase);
      if (phase.vanish) {
        this.vanished = true;
        this.vanishedUntil = world.time + phase.vanish;
        this.state.hidden = true;
        this.state.target = "";
        this.standStill();
        return;
      }
    }
  }

  /** Den tåge, den seneste fase har lagt om monstret (en senere fase uden tåge beholder den). */
  private get aura(): MonsterPhase["aura"] {
    const phases = this.def.traits?.phases;
    for (let i = this.phase; i >= 0 && phases; i--) if (phases[i]!.aura) return phases[i]!.aura;
    return undefined;
  }

  /** Bliver skræmt og løber, hvis kræfterne er der. Returnerer true, hvis det løb. */
  bolt(from: Point2, now: number): boolean {
    if (!this.alive || !this.def.traits?.skittish || this.danger || now < this.flightReadyAt) return false;
    this.danger = { x: from.x, z: from.z };
    // Lidt forskel på dyrene, så flokken ikke stopper på samme tid.
    this.flightUntil = now + FLIGHT_SECONDS * (0.85 + Math.random() * 0.3);
    this.flightReadyAt = this.flightUntil + FLIGHT_REST_SECONDS;
    return true;
  }

  /** Sky dyr holder øje, også med dem, de ikke er fjender af. */
  private watchOut(world: MonsterWorld): boolean {
    const radius = this.def.traits?.skittish?.radius;
    if (!radius || world.time < this.flightReadyAt) return false;
    const near = this.nearestPlayer(world);
    if (!near || near.state.invisible || horizontalDistance(this.body.state, near.body.state) > radius) return false;
    if (!this.bolt(near.body.state, world.time)) return false;
    world.startle(this, near.body.state);
    return true;
  }

  /** Væk fra faren, men i en bue hjemad, når dyret er kommet langt nok ud. */
  private runFrom(world: MonsterWorld, from: Point2) {
    const s = this.body.state;
    const away = Math.atan2(s.x - from.x, s.z - from.z);
    const out = horizontalDistance(s, this.home);
    const home = Math.atan2(this.home.x - s.x, this.home.z - s.z);
    const pull = Math.min(1, Math.max(0, (out - FLIGHT_REACH * 0.5) / (FLIGHT_REACH * 0.5)));
    const turn = Math.atan2(Math.sin(home - away), Math.cos(home - away));
    // Er vejen spærret af træer eller vand, prøves lidt til siderne.
    for (const side of [0, 0.6, -0.6, 1.2, -1.2]) {
      const angle = away + turn * pull + side;
      const to = { x: s.x + Math.sin(angle) * 7, z: s.z + Math.cos(angle) * 7 };
      if (world.nav.isBlocked(to.x, to.z) || !world.nav.clearLine(s, to)) continue;
      this.moveTowards(world, to, 0, false);
      return;
    }
    this.standStill();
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
    if (!this.alive || this.ai !== "idle" || this.hidden) return;
    this.threat.set(playerId, 0);
    this.aggro.set(playerId, 0);
    this.ai = "chase";
  }

  private updateIdle(world: MonsterWorld, dt: number) {
    const s = this.body.state;
    if (this.watchOut(world)) return;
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
    if (this.state.hp >= this.state.maxHp && (this.otherDamage > 0 || this.threat.size > 0)) this.forgetFight();
    if (this.duty) {
      this.duty();
      return;
    }

    // Gå lidt rundt omkring spawnpunktet, men kun hen til frie steder, der kan ses fra pladsen
    // (ellers går monstret ind i en mur eller et møbel og bliver ved med at skubbe).
    if (!this.wanderTarget && world.time >= this.nextWanderAt) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * (this.def.roam ?? WANDER_RADIUS);
      const target = { x: this.spawn.x + Math.cos(angle) * r, z: this.spawn.z + Math.sin(angle) * r };
      if (!world.nav.isBlocked(target.x, target.z) && world.nav.clearLine(this.spawn, target)) {
        this.wanderTarget = target;
        this.wanderUntil = world.time + WANDER_GIVE_UP_SECONDS;
      } else {
        this.nextWanderAt = world.time + 1 + Math.random() * 2;
      }
    }
    if (this.wanderTarget) {
      if (this.moveTowards(world, this.wanderTarget, 0.4, true) || world.time >= this.wanderUntil) {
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
    const tooFar = horizontalDistance(s, this.home) > MONSTER_LEASH_RADIUS;
    if (!foe || !foe.alive || foe.evading || tooFar) {
      this.foe = null;
      if (tooFar) this.nextFoeScanAt = world.time + FOE_REST_SECONDS;
      this.resetWeapon();
      this.state.target = "";
      this.standStill();
      return;
    }
    this.fight(world, foe);
    // Ingen vej til fjenden: lad ham være.
    if (this.noWaySince !== null && world.time - this.noWaySince > NO_WAY_GIVE_UP_SECONDS) {
      this.foe = null;
      this.noWaySince = null;
      this.nextFoeScanAt = world.time + FOE_REST_SECONDS;
    }
  }

  /** Går hen til et andet monster og slår på det. */
  private fight(world: MonsterWorld, foe: MonsterEntity) {
    const s = this.body.state;
    const t = foe.body.state;
    const dist = horizontalDistance(s, t);
    this.updateWeaponMode(world, dist);
    const range = this.attackRange;
    const inRange = dist <= range * 0.9 && Math.abs(t.y - s.y) < 3;
    if (inRange && (range < 4 || world.hasLineOfSight(s, t))) {
      this.noWaySince = null;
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
    const rival = this.standingRival(world);
    if (rival && horizontalDistance(s, this.home) <= MONSTER_LEASH_RADIUS) {
      if (!target) {
        // Spillerne er væk, men kampen er ikke slut.
        this.ai = "idle";
        this.foe = rival;
        this.state.target = "";
        this.updateSkirmish(world);
        return;
      }
      if (this.rivalAggro > (this.aggro.get(target.id) ?? 0)) {
        this.state.target = "";
        this.updatePhases(world);
        if (!this.vanished) this.fight(world, rival);
        return;
      }
    }
    if (!target || horizontalDistance(s, this.home) > MONSTER_LEASH_RADIUS) {
      this.startReturn(world);
      this.updateReturn(world);
      return;
    }
    this.updatePhases(world);
    if (this.vanished) return;
    const aura = this.aura;
    if (aura && world.time >= this.nextAuraAt) {
      this.nextAuraAt = world.time + 1;
      world.monsterAura(this, aura);
    }
    this.state.target = target.id;
    const t = target.body.state;
    const dist = horizontalDistance(s, t);
    this.updateWeaponMode(world, dist);
    const range = this.attackRange;
    const inRange = dist <= range * 0.9 && Math.abs(t.y - s.y) < 3;
    const canSee = !inRange || range < 4 || world.hasLineOfSight(s, t);
    // Kædetrækket: et mål på afstand trækkes hen foran monstret.
    const pull = this.def.traits?.pull;
    if (pull && world.time >= this.pullReadyAt && dist >= PULL_MIN_DISTANCE && dist <= pull.range && !this.statuses.silenced &&
        Math.abs(t.y - s.y) < 3 && world.hasLineOfSight(s, t)) {
      this.pullReadyAt = world.time + pull.cooldown;
      this.face(t);
      world.monsterPull(this, target);
      return;
    }

    if (this.beginHeavy(world, target, dist)) return;

    if (inRange && canSee) {
      this.standStill();
      this.face(t);
      // Tavse skytter og magikere kan ikke angribe.
      const muted = this.statuses.silenced && range >= 4;
      if (!muted && world.time >= this.attackReadyAt) {
        this.attackReadyAt = world.time + this.def.attackInterval * this.statuses.haste;
        world.monsterAttack(this, target);
      }
    } else {
      this.moveTowards(world, t, 0, false);
      // Ingen vej til målet (bag en låst dør eller en mur): giv op i stedet for at skubbe mod muren.
      if (this.noWaySince !== null && world.time - this.noWaySince > NO_WAY_GIVE_UP_SECONDS) {
        this.startReturn(world);
        return;
      }
    }
  }

  /** Begynder et tungt angreb, hvis et er klart og målet står tæt nok på. */
  private beginHeavy(world: MonsterWorld, target: PlayerEntity, dist: number): boolean {
    const attacks = this.def.traits?.heavy;
    if (!attacks?.length) return false;
    if (this.nextHeavyAt === 0) this.nextHeavyAt = world.time + HEAVY_FIRST_SECONDS;
    if (world.time < this.nextHeavyAt || this.statuses.silenced) return false;
    const s = this.body.state;
    const t = target.body.state;
    const share = this.state.hp / Math.max(1, this.state.maxHp);
    const ready = attacks.filter(
      (a) => share <= (a.below ?? 1) && dist <= a.radius * HEAVY_REACH && world.time >= (this.heavyReadyAt.get(a) ?? 0),
    );
    // Det, der har ventet længst, så angrebene skiftes.
    const attack = ready.sort((a, b) => (this.heavyReadyAt.get(a) ?? 0) - (this.heavyReadyAt.get(b) ?? 0))[0];
    if (!attack || Math.abs(t.y - s.y) >= 3 || !world.hasLineOfSight(s, t)) return false;
    this.standStill();
    this.face(t);
    this.heavy = { attack, hitAt: world.time + attack.windup };
    this.heavyReadyAt.set(attack, world.time + attack.cooldown);
    this.nextHeavyAt = world.time + attack.windup + HEAVY_GAP_SECONDS;
    world.monsterHeavyStart(this, attack);
    return true;
  }

  /** Opgiver det tunge angreb, det er ved at varsle. Returnerer true, hvis der var et. */
  cancelHeavy(): boolean {
    if (!this.heavy) return false;
    this.heavy = null;
    return true;
  }

  /** Den, der slår på monstret udefra, hvis han stadig står der (og monstret ikke er provokeret af en spiller). */
  private standingRival(world: MonsterWorld): MonsterEntity | null {
    const r = this.rival;
    if (!r) return null;
    if (!r.alive || r.evading || horizontalDistance(this.body.state, r.body.state) > RIVAL_REACH) {
      this.rival = null;
      this.rivalAggro = 0;
      return null;
    }
    return this.tauntId && world.time < this.tauntUntil ? null : r;
  }

  /** Kampen er forbi, og sårene er lukket: hvem der gjorde hvad, tæller ikke længere. */
  private forgetFight() {
    this.threat.clear();
    this.aggro.clear();
    this.otherDamage = 0;
    this.rival = null;
    this.rivalAggro = 0;
  }

  private updateReturn(world: MonsterWorld) {
    // Kan monstret ikke finde hjem (spærret inde), sættes det tilbage på sin plads.
    if (this.noWaySince !== null && world.time - this.noWaySince > NO_WAY_GIVE_UP_SECONDS) {
      this.noWaySince = null;
      this.body.setPosition(this.home.x, this.body.state.y, this.home.z);
    }
    if (this.moveTowards(world, this.home, 0.8, false)) {
      this.ai = "idle";
      this.state.hp = this.state.maxHp;
      this.body.state.rotY = this.home.rotY;
      // Sovende monstre lægger sig til at sove igen (ridderne går tilbage i sarkofagerne).
      if (this.def.traits?.dormant && !this.summonedBy) {
        this.dormant = true;
        this.state.hidden = true;
      }
    }
  }

  /** Giver op: glemmer alle, bliver helbredt og går hjem (og kan ikke angribes imens). */
  private startReturn(world: MonsterWorld) {
    this.noWaySince = null;
    this.danger = null;
    if (this.phase >= 0 || this.def.traits?.phases) world.monsterReset(this);
    this.phase = -1;
    this.vanished = false;
    this.state.hidden = this.dormant;
    this.pullReadyAt = 0;
    this.heavy = null;
    this.nextHeavyAt = 0;
    this.heavyReadyAt.clear();
    this.resetWeapon();
    this.ai = "return";
    this.forgetFight();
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
   * Returnerer true, når det er inden for `stopAt`. `direct`: lige på, uden at lede efter en vej (vagter på gaden).
   */
  moveTowards(world: MonsterWorld, to: Point2, stopAt: number, walk: boolean, direct = false): boolean {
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
    this.moveCredit = Math.min(1, this.moveCredit) + this.statuses.speed * (this.def.speed ?? 1) * this.pace;
    if (this.moveCredit < 1) {
      this.standStill();
      return false;
    }
    this.moveCredit -= 1;
    const next = direct ? to : this.nextWaypoint(world, to);
    if (!next) {
      // Ingen vej: stå stille frem for at gå ind i muren.
      this.noWaySince ??= world.time;
      this.standStill();
      return false;
    }
    this.noWaySince = null;
    this.body.step({ forward: 1, strafe: 0, yaw: Math.atan2(next.x - s.x, next.z - s.z), jump: false, walk });
    return false;
  }

  /** Hvor monstret skal gå hen nu: direkte mod målet, til næste punkt på en vej uden om, eller null, hvis der ingen vej er. */
  private nextWaypoint(world: MonsterWorld, to: Point2): Point2 | null {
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
    if (!path || path.length === 0) return null;
    // Spring punkter over, der er nået, eller som der allerede er frit udsyn forbi.
    while (path.length > 1 && (Math.hypot(path[0]!.x - s.x, path[0]!.z - s.z) < 0.5 || world.nav.clearLine(s, path[1]!))) {
      path.shift();
    }
    return path[0]!;
  }

  /** Har stået uden vej til sit mål for længe (fx spærret inde). */
  lost(now: number): boolean {
    return this.noWaySince !== null && now - this.noWaySince > NO_WAY_GIVE_UP_SECONDS;
  }

  /** Sætter figuren et andet sted hen (vagter, som ingen ser, eller som sidder fast). */
  place(x: number, z: number, ground = this.body.state.y) {
    this.noWaySince = null;
    this.path = null;
    this.body.setPosition(x, ground + 0.05, z);
    this.home = { ...this.home, x, z };
    this.syncFromBody();
  }

  standStill() {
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

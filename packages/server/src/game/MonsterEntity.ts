import {
  CharacterBody,
  classedMonster,
  crowdFactor,
  type CharacterModel,
  MIN_RANGED_DISTANCE,
  MONSTER_LEASH_RADIUS,
  MONSTER_MELEE_RANGE,
  meleeWeaponIn,
  weaponOf,
  MONSTERS,
  nearFullMoon,
  MonsterState,
  StatusSet,
  type Navigation,
  type Point2,
  sumStats,
  SPELL_LOCKOUT_SECONDS,
  type Equipment,
  type HeavyAttack,
  type ItemStats,
  type MonsterDef,
  type MonsterPhase,
  type MonsterSpawnPoint,
  type SupportSpell,
} from "@onlinerpg/shared";
import type { PlayerEntity } from "./PlayerEntity";
import { mindDef, wrap, type Tactics } from "./tactics";

export type MonsterAi = "idle" | "chase" | "return" | "dead";

/** Det monstrene skal bruge fra zonen. */
export interface MonsterWorld {
  readonly time: number;
  readonly nav: Navigation;
  /** Verdens tid i døgn, eller null uden ur. */
  readonly days: () => number | null;
  players(): Iterable<PlayerEntity>;
  player(id: string): PlayerEntity | undefined;
  hasLineOfSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean;
  /** `force`: hvor hårdt i forhold til et almindeligt slag. */
  monsterAttack(monster: MonsterEntity, target: PlayerEntity, force?: number): void;
  groundAt(x: number, z: number): number;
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
  /** Et dyr truer en fremmed, der er kommet ind i dets revir. */
  monsterThreat(monster: MonsterEntity, say: string): void;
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
  /** Gruppens plan (6.151). */
  readonly tactics: Tactics;
  /** En formular for gruppen begynder, og siden virker den på dem, den er til. */
  monsterSpellStart(monster: MonsterEntity, spell: SupportSpell, to: MonsterEntity | PlayerEntity): void;
  monsterSpell(monster: MonsterEntity, spell: SupportSpell, toId: string): void;
  /** Formularen blev ikke til noget (målet eller stemmen forsvandt). */
  monsterSpellStop(monster: MonsterEntity, spell: SupportSpell): void;
  /** Knæk-bjælken er tom: fjenden er blottet et stykke tid. */
  monsterBroken(monster: MonsterEntity): void;
  /** Venner, der ikke er med i kampen endnu, inden for `range` meter (den nærmeste). */
  idleKin(monster: MonsterEntity, range: number): MonsterEntity | null;
  /** Varslet er slut: slaget rammer alle, der stadig står i feltet. */
  monsterHeavyHit(monster: MonsterEntity, attack: HeavyAttack): void;
  /** Optager et lejrbål monstret (6.158)? Så styrer bålet dets skridt i dette trin. */
  campfire(monster: MonsterEntity): boolean;
  /** Tågen om bossen rammer spillerne tæt på (én gang pr. sekund). */
  monsterAura(monster: MonsterEntity, aura: NonNullable<MonsterPhase["aura"]>): void;
}

/** Sekunder inde i kampen, før det første tunge angreb kommer, og mindst mellem to af dem. */
const HEAVY_FIRST_SECONDS = 4;
const HEAVY_GAP_SECONDS = 7;
/** Så tæt på (andel af feltets rækkevidde) skal målet være, før monstret sigter: ellers er det for let at undgå. */
const HEAVY_REACH = 0.75;

/** I finalen (faser under denne andel af livet) kommer de tunge angreb tættere. */
const FINALE_BELOW = 0.25;
const FINALE_GAP = 0.6;
/** Stormløbets fart (m/s), og hvor længe et dyr tager tilløb, hvis målet står for tæt på (sekunder). */
const CHARGE_SPEED = 20;
const RUNUP_SECONDS = 1.1;

/** Så længe (s) bliver et monster stående efter et slag, før det flytter sig, og så skævt (radianer) må det stå. */
const HOLD_SECONDS = 0.7;
/** Så længe står et bidt menneske stille, mens det forvandler sig til en varulv (MonsterTraits.turns). */
const TURN_SECONDS = 1.2;
const SLOT_SLACK = 0.45;
const RANGED_SLACK = 0.7;
/** Så langt (radianer) om målet går det ad gangen, så det går udenom og ikke igennem. */
const ARC_STEP = 0.9;
/** Så tæt på (m) må en spiller komme, før skytten træder tilbage, hvor længe (s), og hvor tit. */
const STEP_BACK_REACH = 5.5;
const STEP_BACK_SECONDS = 1.3;
const STEP_BACK_REST = 9;
/** Et bid fra en, der har kredset og springer ind, er så meget hårdere. */
export const POUNCE = 1.4;
/** Under denne andel af livet flygter de snu, og de trænede trækker sig hen til helbrederen (én gang pr. kamp). */
const FLEE_BELOW = 0.25;
const FALL_BACK_BELOW = 0.4;
const FLEE_SECONDS = 4;
const HELP_RANGE = 32;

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
/** Øvelsesfægteren (6.177) drejer så meget (radianer pr. sekund), og så længe efter det sidste slag begynder den forfra. */
const SPAR_TURN = 1.4;
const SPAR_REST_SECONDS = 8;
/** Så længe (sekunder) løber et sky dyr, og så længe må det hvile bagefter, før det kan spurte igen. */
const FLIGHT_SECONDS = 4.5;
const FLIGHT_REST_SECONDS = 6;
/** Flugten vender hjemad, når dyret er så langt (m) fra sin plads. */
const FLIGHT_REACH = MONSTER_LEASH_RADIUS - 8;
/** Så længe (sekunder) truer et dyr en fremmed i sit revir, før det går til angreb, og så meget længere væk skal han, før det falder til ro. */
const THREAT_SECONDS = 5;
const THREAT_SLACK = 3;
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
  /** Kun MonsterTraits.turns skifter den undervejs. */
  def: MonsterDef;
  /** Mennesket, varulven var før (MonsterTraits.turns). */
  private turnedFrom: MonsterDef | null = null;
  readonly state = new MonsterState();
  ai: MonsterAi = "idle";
  /** Hvor meget skade hver spiller har gjort; bestemmer mål og hvem der får erfaring. */
  readonly threat = new Map<string, number>();
  /** De spillere, der har gjort noget i kampen (slået, lagt en evne på det eller helet en, det var efter). Kun de får belønning. */
  readonly fought = new Set<string>();
  /** Hvor mange spillere en boss' liv er tilpasset til (scaleTo). */
  crowd = 1;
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
  /** Fjernet fra zonen (kroppen findes ikke mere). */
  gone = false;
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
  /** Stormløbet, der er i gang: retningen, og hvor langt der er igen (m). */
  dash: { x: number; z: number; left: number } | null = null;
  private runupUntil = 0;
  private runupReadyAt = 0;
  /** Formularen, der bliver kastet, og hvornår hver er klar igen. */
  casting: { spell: SupportSpell; toId: string; endsAt: number } | null = null;
  private readonly spellReadyAt = new Map<SupportSpell, number>();
  private spellsLockedUntil = 0;
  /** Bliver stående til tidspunktet (netop slået), og hvornår skytten sidst trådte tilbage. */
  private holdUntil = 0;
  private stepBackUntil = 0;
  private stepBackReadyAt = 0;
  /** Har kredset om byttet: det næste bid er et spring. */
  private pouncing = false;
  /** Tilbagetoget (én gang pr. kamp): hvorhen, og hvor længe. */
  private retreat: { to: MonsterEntity | null; until: number; help: boolean } | null = null;
  private retreated = false;
  /** Zonens tid, hvor det kan bringes til at vakle igen (6.157). */
  staggerFreeAt = 0;
  /** Knæk-bjælken (0-1), MonsterTraits.poise. */
  poise = 1;
  private brokenPending = false;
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
  /** Den fremmede, dyret truer (territorial), og siden hvornår. */
  private threatened: { id: string; since: number } | null = null;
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
    s.poise = this.def.traits?.poise ? 100 : 0;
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
    if (aggro > 0) this.fought.add(playerId);
    this.aggro.set(playerId, (this.aggro.get(playerId) ?? 0) + aggro);
    if (this.ai === "idle") this.goChase(playerId);
  }

  /** Tvinger monstret til at angribe en spiller et stykke tid, og gør vedkommende til den mest truende. */
  taunt(playerId: string, until: number) {
    if (!this.alive || this.evading) return;
    this.engage(playerId, 0);
    this.fought.add(playerId);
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
    if (this.def.traits?.sparring) {
      // Øvelsesfægteren falder ikke: er den færdig, giver den tegn og begynder forfra.
      this.sparredAt = now;
      if (this.state.hp <= amount) this.state.hp = this.state.maxHp + amount;
    }
    this.fought.add(attackerId);
    this.threat.set(attackerId, (this.threat.get(attackerId) ?? 0) + amount);
    this.aggro.set(attackerId, (this.aggro.get(attackerId) ?? 0) + aggro);
    this.state.hp = Math.max(0, this.state.hp - amount);
    if (amount > 0) this.statuses.breakOnDamage();
    if (this.state.hp === 0) {
      this.die(now);
      return true;
    }
    const poise = this.def.traits?.poise;
    if (poise) this.wearPoise(amount / (this.state.maxHp * poise.share));
    if (this.ai === "idle") {
      this.goChase(attackerId);
      this.hurt = true;
    }
    return false;
  }

  /** Livet følger, hvor mange der kæmper mod det (crowdFactor). Den andel, der er tilbage, er den samme før og efter. */
  scaleTo(players: number) {
    const crowd = Math.max(1, players);
    if (!this.alive || crowd === this.crowd) return;
    const share = this.state.hp / Math.max(1, this.state.maxHp);
    this.crowd = crowd;
    this.state.maxHp = Math.round((this.def.maxHp + this.stats.health) * crowdFactor(crowd));
    this.state.hp = Math.max(1, Math.round(this.state.maxHp * share));
  }

  private die(now: number) {
    this.ai = "dead";
    this.heavy = null;
    this.casting = null;
    this.dash = null;
    this.foe = null;
    this.diedAt = now;
    this.state.dead = true;
    this.state.target = "";
    this.state.locomotion = "idle";
    this.state.poise = 0;
    this.statuses.clear();
    this.state.statuses = "";
  }

  /** Tager `share` (0-1) af knæk-bjælken. Er den tom, knækker monstret ved næste trin. Mens det er blottet, er den i ro. */
  wearPoise(share: number) {
    if (!this.def.traits?.poise || this.brokenPending || this.statuses.has("exposed")) return;
    this.poise = Math.max(0, this.poise - share);
    this.state.poise = Math.ceil(this.poise * 100);
    if (this.poise === 0) this.brokenPending = true;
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
      this.die(now);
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
    this.threatened = null;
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
    this.fought.delete(playerId);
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
    if (this.brokenPending) {
      this.brokenPending = false;
      this.poise = 1;
      world.monsterBroken(this);
      this.heavy = null;
      this.casting = null;
      this.dash = null;
    }
    if (this.dash) {
      this.updateDash(world, dt);
      this.syncFromBody();
      return;
    }
    if (this.statuses.stunned) {
      this.state.poise = this.def.traits?.poise ? Math.ceil(this.poise * 100) : 0;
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
        if (attack.charge) {
          const { rotY } = this.body.state;
          this.dash = { x: Math.sin(rotY), z: Math.cos(rotY), left: attack.radius };
        }
        world.monsterHeavyHit(this, attack);
      }
      this.syncFromBody();
      return;
    }
    if (this.casting) {
      this.standStill();
      const { spell, toId } = this.casting;
      const to = world.player(toId);
      if (to) this.face(to.body.state);
      if (this.statuses.silenced) {
        this.casting = null;
        world.monsterSpellStop(this, spell);
      } else if (world.time >= this.casting.endsAt) {
        this.casting = null;
        world.monsterSpell(this, spell, toId);
      }
      this.syncFromBody();
      return;
    }
    if (this.def.traits?.sparring) {
      this.spar(world, dt);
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

  /** Et bidt menneske bliver til en varulv, når livet er nede på grænsen (MonsterTraits.turns). */
  private updateTurn(world: MonsterWorld) {
    const turns = this.def.traits?.turns;
    if (!turns || !this.alive || this.state.hp > this.state.maxHp * turns.at) return;
    if (turns.moon) {
      const days = world.days();
      if (days !== null && !nearFullMoon(days)) return;
    }
    const into = MONSTERS[turns.into];
    if (!into) return;
    world.monsterThreat(this, turns.say[Math.floor(Math.random() * turns.say.length)]!);
    this.turnedFrom = this.def;
    this.become(into);
    // Et øjeblik til at komme væk, mens det rejser sig.
    this.holdUntil = world.time + TURN_SECONDS;
    this.attackReadyAt = Math.max(this.attackReadyAt, world.time + TURN_SECONDS);
  }

  /** Skifter art med den samme andel af livet tilbage; pladsen, fjenderne og belønningen er uændrede. */
  private become(def: MonsterDef) {
    const share = this.state.hp / Math.max(1, this.state.maxHp);
    // Livet følger også med, når der er flere om den (crowdFactor).
    const size = (def.maxHp + this.stats.health) / (this.def.maxHp + this.stats.health);
    this.def = def;
    this.state.kind = def.kind;
    this.state.level = def.level;
    this.state.maxHp = Math.round(this.state.maxHp * size);
    this.state.hp = Math.max(1, Math.round(this.state.maxHp * share));
    this.heavy = null;
    this.casting = null;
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

  /** Det, et sky dyr løber fra lige nu. */
  get fleeing(): Point2 | null {
    return this.danger;
  }

  /** Optaget af en fremmed, en fjende eller en flugt: flokken venter. */
  get busy(): boolean {
    return this.fighting || this.ai === "return" || this.danger !== null || this.threatened !== null;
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

  /** Værner om reviret: truer en fremmed og går til angreb, hvis han ikke går igen. Returnerer true, mens det står på. */
  private threaten(world: MonsterWorld): boolean {
    const guard = this.def.traits?.territorial;
    if (!guard) return false;
    const s = this.body.state;
    let nearest: PlayerEntity | null = null;
    let least = guard.radius + (this.threatened ? THREAT_SLACK : 0);
    for (const p of world.players()) {
      const d = horizontalDistance(s, p.body.state);
      if (d >= least || !p.alive || Math.abs(p.body.state.y - s.y) >= AGGRO_MAX_DY || !world.isHostileTo(this, p)) continue;
      if (!world.hasLineOfSight(s, p.body.state)) continue;
      nearest = p;
      least = d;
    }
    if (!nearest) {
      this.threatened = null;
      return false;
    }
    if (this.threatened?.id !== nearest.id) {
      this.threatened = { id: nearest.id, since: world.time };
      world.monsterThreat(this, guard.say);
    }
    this.standStill();
    this.face(nearest.body.state);
    if (world.time - this.threatened.since > THREAT_SECONDS) {
      this.threatened = null;
      this.engage(nearest.id, 0);
    }
    return true;
  }

  /** Hjælper et nabomonster, der er gået til angreb: går direkte i kamp mod spilleren uden selv at få trussel. */
  assist(playerId: string) {
    if (!this.alive || this.ai !== "idle" || this.hidden) return;
    this.threatened = null;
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

    if (this.threaten(world)) return;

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
    if (world.campfire(this)) {
      this.wanderTarget = null;
      return;
    }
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

  /** Øvelsesfægteren: bliver stående, drejer langsomt efter den, der slår, og slår igen uden kraft. */
  private spar(world: MonsterWorld, dt: number) {
    this.standStill();
    const target = world.time - this.sparredAt < SPAR_REST_SECONDS ? this.pickTarget(world) : null;
    if (!target) {
      if (this.ai === "idle") return;
      this.forgetFight();
      this.statuses.clear();
      this.ai = "idle";
      this.state.hp = this.state.maxHp;
      this.state.target = "";
      this.body.state.rotY = this.home.rotY;
      return;
    }
    this.state.target = target.id;
    const s = this.body.state;
    const t = target.body.state;
    const off = wrap(Math.atan2(t.x - s.x, t.z - s.z) - s.rotY);
    s.rotY = wrap(s.rotY + Math.max(-SPAR_TURN * dt, Math.min(SPAR_TURN * dt, off)));
    if (Math.abs(off) > 1 || horizontalDistance(s, t) > this.attackRange || world.time < this.attackReadyAt) return;
    this.attackReadyAt = world.time + this.def.attackInterval * this.statuses.haste;
    world.monsterAttack(this, target, 1);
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
        this.updateTurn(world);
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
    this.updateTurn(world);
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

    if (this.updateRetreat(world, target)) return;
    if (this.beginHeavy(world, target, dist)) return;
    if (world.time < this.runupUntil) {
      this.runFrom(world, t);
      return;
    }
    if (this.beginSpell(world, target)) return;
    if (this.stepBack(world, target, dist)) return;

    const plan = world.tactics.planFor(this);
    if (plan && !plan.press) {
      // Kredser om byttet og venter på sin tur.
      this.pouncing = true;
      if (dist > plan.radius! + 6 || !this.goToSlot(world, t, plan.angle!, plan.radius!, 0)) this.moveTowards(world, t, plan.radius!, false);
      return;
    }
    const ready = world.time >= this.attackReadyAt;
    if (inRange && canSee) {
      // Er der et øjeblik, går det om på sin plads (i flanken, i ryggen eller i anden række).
      const far = range >= 4;
      if (!ready && plan?.angle != null && world.time >= this.holdUntil) {
        const radius = far ? Math.min(Math.max(dist, 7), range * 0.8) : range * 0.75;
        if (this.goToSlot(world, t, plan.angle, radius, far ? RANGED_SLACK : SLOT_SLACK)) return;
      }
      this.standStill();
      this.face(t);
      // Tavse skytter og magikere kan ikke angribe.
      const muted = this.statuses.silenced && range >= 4;
      if (!muted && ready) {
        this.attackReadyAt = world.time + this.def.attackInterval * this.statuses.haste;
        this.holdUntil = world.time + HOLD_SECONDS;
        const pounce = this.pouncing;
        this.pouncing = false;
        world.monsterAttack(this, target, pounce ? POUNCE : 1);
      }
    } else {
      // På vej ind går det mod sin plads, så gruppen kommer fra flere sider på én gang.
      if (plan?.angle != null && canSee && this.goToSlot(world, t, plan.angle, range * 0.75, 0.1)) return;
      this.moveTowards(world, t, 0, false);
      // Ingen vej til målet (bag en låst dør eller en mur): giv op i stedet for at skubbe mod muren.
      if (this.noWaySince !== null && world.time - this.noWaySince > NO_WAY_GIVE_UP_SECONDS) {
        this.startReturn(world);
        return;
      }
    }
  }

  /**
   * Går mod sin plads om målet, i en bue udenom. Returnerer falsk, hvis det allerede står der (inden for `slack`
   * radianer), eller pladsen er spærret: så gør monstret, som det ellers ville.
   */
  private goToSlot(world: MonsterWorld, t: Point2, angle: number, radius: number, slack: number): boolean {
    const s = this.body.state;
    const now = Math.atan2(s.x - t.x, s.z - t.z);
    const off = wrap(angle - now);
    if (slack > 0 && Math.abs(off) <= slack) return false;
    const step = Math.max(-ARC_STEP, Math.min(ARC_STEP, off));
    // Langt om: hold lidt afstand undervejs, så det ikke løber igennem målet.
    const r = radius + (Math.abs(off) > ARC_STEP ? 1.5 : 0);
    const to = { x: t.x + Math.sin(now + step) * r, z: t.z + Math.cos(now + step) * r };
    if (this.statuses.rooted || world.nav.isBlocked(to.x, to.z) || !world.nav.clearLine(t, to)) return false;
    if (Math.hypot(to.x - s.x, to.z - s.z) < 0.35) return false;
    this.moveTowards(world, to, 0.2, false);
    return true;
  }

  /** Skytter og magikere med omtanke træder et par skridt tilbage, når nogen står oven i dem. */
  private stepBack(world: MonsterWorld, target: PlayerEntity, dist: number): boolean {
    if (this.def.attackRange < 4 || this.def.elite || !mindDef(this).keepsDistance) return false;
    if (world.time >= this.stepBackUntil) {
      if (dist > STEP_BACK_REACH || world.time < this.stepBackReadyAt || this.statuses.rooted) return false;
      this.stepBackUntil = world.time + STEP_BACK_SECONDS;
      this.stepBackReadyAt = world.time + STEP_BACK_REST;
    }
    this.runFrom(world, target.body.state);
    return true;
  }

  /** Den sårede stikker af efter hjælp (de snu) eller trækker sig hen til helbrederen (de trænede). Én gang pr. kamp. */
  private updateRetreat(world: MonsterWorld, target: PlayerEntity): boolean {
    const mind = mindDef(this);
    const taunted = this.tauntId !== "" && world.time < this.tauntUntil;
    if (!this.retreat && !this.retreated && !this.def.elite && !this.def.rare && !this.summonedBy && !taunted) {
      const share = this.state.hp / Math.max(1, this.state.maxHp);
      if (mind.flees && share < FLEE_BELOW) {
        const kin = this.def.socialRadius === 0 ? null : world.idleKin(this, HELP_RANGE);
        this.retreat = { to: kin, until: world.time + (kin ? FLEE_SECONDS + 3 : FLEE_SECONDS), help: !!kin };
        world.tactics.bark(this, "flee");
      } else if (mind.fallsBack && share < FALL_BACK_BELOW && this.def.attackRange < 4) {
        const healer = world.tactics.healerFor(this, 20);
        // Kun når en anden kan tage pladsen forrest.
        if (healer && world.tactics.allies(this, 20).some((m) => m !== healer && m.attackRange < 4)) {
          this.retreat = { to: healer, until: world.time + FLEE_SECONDS, help: false };
          world.tactics.bark(this, "back");
        }
      }
      if (this.retreat) this.retreated = true;
    }
    const r = this.retreat;
    if (!r) return false;
    if (world.time >= r.until || taunted || (r.to && !r.to.alive)) {
      this.retreat = null;
      return false;
    }
    if (!r.to) {
      this.runFrom(world, target.body.state);
      return true;
    }
    if (this.moveTowards(world, r.to.body.state, r.help ? 5 : 2.5, false)) {
      if (!r.help) return true;
      this.retreat = null;
      world.tactics.bark(this, "help");
      world.callForHelp(this, target.id);
      return false;
    }
    if (this.noWaySince !== null) this.retreat = null;
    return true;
  }

  /** Begynder en formular for gruppen, hvis der er en at bruge den på. */
  private beginSpell(world: MonsterWorld, target: PlayerEntity): boolean {
    const spells = this.def.traits?.support;
    if (!spells || this.statuses.silenced || world.time < this.spellsLockedUntil) return false;
    const ready = spells.filter((s) => world.time >= (this.spellReadyAt.get(s) ?? 0));
    if (!ready.length) return false;
    // Der ses kun efter et par gange i sekundet.
    this.spellsLockedUntil = world.time + 0.4;
    const choice = world.tactics.chooseSpell(this, target, ready);
    if (!choice) return false;
    const { spell, to } = choice;
    this.standStill();
    if (to !== this) this.face(to.body.state);
    this.casting = { spell, toId: to.id, endsAt: world.time + spell.cast };
    this.spellReadyAt.set(spell, world.time + spell.cast + spell.cooldown);
    // Et almindeligt angreb imellem to formularer.
    this.spellsLockedUntil = world.time + spell.cast + 3;
    world.monsterSpellStart(this, spell, to);
    return true;
  }

  /** En spiller afbryder formularen: den er spildt, og monstret må vente med den næste. */
  cancelSpell(now: number): SupportSpell | null {
    const spell = this.casting?.spell ?? null;
    if (!spell) return null;
    this.casting = null;
    this.spellsLockedUntil = now + SPELL_LOCKOUT_SECONDS;
    return spell;
  }

  /** Løber banen igennem, til den er slut, eller noget står i vejen. */
  private updateDash(world: MonsterWorld, dt: number) {
    const d = this.dash!;
    const s = this.body.state;
    const step = Math.min(d.left, CHARGE_SPEED * dt);
    const to = { x: s.x + d.x * step, z: s.z + d.z * step };
    d.left -= step;
    if (world.nav.isBlocked(to.x, to.z) || !world.nav.clearLine(s, { x: to.x + d.x * 0.6, z: to.z + d.z * 0.6 })) d.left = 0;
    else this.body.setPosition(to.x, world.groundAt(to.x, to.z) + 0.05, to.z);
    this.body.state.locomotion = "run";
    if (d.left <= 0) this.dash = null;
  }

  /** Begynder et tungt angreb, hvis et er klart og målet står tæt nok på. */
  private beginHeavy(world: MonsterWorld, target: PlayerEntity, dist: number): boolean {
    const attacks = this.def.traits?.heavy;
    if (!attacks?.length) return false;
    // Et dyr stormer frem med det samme; de andre ser spilleren an først.
    if (this.nextHeavyAt === 0) this.nextHeavyAt = world.time + (attacks.every((a) => a.charge) ? 0.01 : HEAVY_FIRST_SECONDS);
    if (world.time < this.nextHeavyAt || this.statuses.silenced) return false;
    const s = this.body.state;
    const t = target.body.state;
    // En fase, der er begyndt, bliver ved, selv om fjenden er blevet helet lidt op igen.
    const phases = this.def.traits?.phases;
    const share = Math.min(this.state.hp / Math.max(1, this.state.maxHp), phases?.[this.phase]?.at ?? 1);
    const open = attacks.filter((a) => share <= (a.below ?? 1) && dist <= a.radius * HEAVY_REACH && world.time >= (this.heavyReadyAt.get(a) ?? 0));
    const ready = open.filter((a) => dist >= (a.from ?? 0));
    // Det, der har ventet længst, så angrebene skiftes; er to nye, kommer det sidst lærte først.
    const attack = ready.sort((a, b) => (this.heavyReadyAt.get(a) ?? 0) - (this.heavyReadyAt.get(b) ?? 0) || (a.below ?? 1) - (b.below ?? 1))[0];
    if (!attack && open.length && !this.def.elite && open[0]!.charge && world.time >= this.runupReadyAt && !this.statuses.rooted) {
      // For tæt på til et stormløb: tag tilløb.
      this.runupUntil = world.time + RUNUP_SECONDS;
      this.runupReadyAt = world.time + open[0]!.cooldown;
    }
    if (!attack || Math.abs(t.y - s.y) >= 3 || !world.hasLineOfSight(s, t)) return false;
    this.standStill();
    this.face(t);
    this.heavy = { attack, hitAt: world.time + attack.windup };
    this.heavyReadyAt.set(attack, world.time + attack.cooldown);
    this.runupReadyAt = world.time + attack.cooldown;
    this.nextHeavyAt = world.time + attack.windup + HEAVY_GAP_SECONDS * (this.def.elite && share <= FINALE_BELOW ? FINALE_GAP : 1);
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
  private sparredAt = -Infinity;

  private forgetFight() {
    this.threat.clear();
    this.fought.clear();
    this.scaleTo(1);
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
      // Hjemme og i fred igen bliver varulven til det menneske, den var.
      if (this.turnedFrom) this.become(this.turnedFrom);
      this.turnedFrom = null;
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
    this.dash = null;
    this.runupUntil = 0;
    if (this.casting) world.monsterSpellStop(this, this.casting.spell);
    this.casting = null;
    this.spellReadyAt.clear();
    this.retreat = null;
    this.retreated = false;
    this.pouncing = false;
    this.poise = 1;
    this.state.poise = this.def.traits?.poise ? 100 : 0;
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
        this.fought.delete(id);
        continue;
      }
      // Det nuværende mål vinder ved lighed, så monstret ikke skifter frem og tilbage.
      const bonus = id === this.state.target ? 0.1 : 0;
      const score = threat * (this.aggro.size > 1 ? world.tactics.appeal(this, p) : 1) + bonus;
      if (score > bestThreat) {
        best = p;
        bestThreat = score;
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
    this.body.stand();
  }

  /** Hviler (ZoneWorld.resting): regnes ikke, men må ikke se ud til at gå på stedet hos dem, der kan se det langt væk. */
  freeze() {
    if (this.state.locomotion !== "idle") this.state.locomotion = "idle";
  }

  /** Tramper på noget foran sig (et lejrbål) i samme takt, som det ellers slår. Returnerer true, når slaget falder. */
  stamp(at: Point2, now: number): boolean {
    this.face(at);
    if (now < this.attackReadyAt) return false;
    this.attackReadyAt = now + this.def.attackInterval;
    return true;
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

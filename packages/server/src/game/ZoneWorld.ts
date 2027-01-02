import {
  ARRIVAL_GRACE_S,
  isGuard,
  ferocity,
  outmatched,
  overpowers,
  toughness,
  isNeutral,
  attacksOnSight,
  clanCry,
  clansFight,
  mayAttackGuard,
  monstersHostile,
  MOVE_DISTANCE,
  ABILITIES,
  abilitiesOf,
  SPARRING_KIND,
  OFFHAND_DAMAGE,
  offhandChance,
  openingMet,
  rankOf,
  trainingFloor,
  venomBonus,
  bleedBonus,
  wardBonus,
  offhandRank,
  angleFrom,
  BEHIND_ANGLE,
  knownAbilities,
  type LineRanks,
  COOLDOWN_TOLERANCE,
  COMBO_DECAY_SECONDS,
  MAX_COMBO_POINTS,
  RAGE_DECAY_PER_SECOND,
  RAGE_PER_HIT_TAKEN,
  STATUSES,
  isStatusId,
  type AbilityDef,
  type StatusApplication,
  type StatusId,
  CHARACTER,
  CharacterBody,
  createNavigation,
  DoorNavigation,
  doorsIn,
  type Navigation,
  NPCS,
  QUESTS,
  QUEST_PROBLEM_TEXT,
  buyPrice,
  inNpcRange,
  isItemId,
  isTorch,
  isNpcId,
  isQuestId,
  rewardChoices,
  rewardItems,
  versionsFor,
  sellPrice,
  type NpcDef,
  type QuestAction,
  type ShopAction,
  EMPTY_INPUT,
  EQUIP_SLOTS,
  GEAR_SLOTS,
  GLOBAL_COOLDOWN,
  INVENTORY_PROBLEM_TEXT,
  Inventory,
  ITEMS,
  LOOT_RANGE,
  MONSTER_LOOT_CORPSE_SECONDS,
  POTION_COOLDOWN,
  MONSTER_CORPSE_SECONDS,
  MONSTER_ID_PREFIX,
  GATES,
  MONSTER_RESPAWN_SECONDS,
  type Progress,
  describeRequirements,
  gateInRange,
  meets,
  npcAvailable,
  npcZone,
  type FactionId,
  npcFaction,
  npcWilling,
  priceFactor,
  type QuestRewards,
  shopEntries,
  unmet,
  OUT_OF_COMBAT_SECONDS,
  RANGE_TOLERANCE,
  RESPAWN_DELAY_SECONDS,
  nearestHomestone,
  respawnSpot,
  SIM_DT,
  UNARMED_DAMAGE_FACTOR,
  isMeleeAbility,
  isRangedAbility,
  MIN_RANGED_DISTANCE,
  AUTO_RANGE_TOLERANCE,
  autoWeapon,
  autoAttackDamage,
  weaponOf,
  addXp,
  armorReduction,
  decodeInputPacket,
  isMeleeMonster,
  isAbilityId,
  levelPowerMultiplier,
  spawnSlots,
  type MonsterKind,
  spawnsIn,
  type SpawnMember,
  type SpawnRow,
  type SpawnWhen,
  spawnActive,
  rollAmount,
  rollLoot,
  rollMonsterGear,
  carriedGearDrops,
  baseKind,
  KOS_BELOW,
  killHits,
  shiftStanding,
  FACTIONS,
  standingName,
  RARE_SPAWN_CHANCE,
  MONSTERS,
  rareVariantOf,
  ZONES,
  gateZone,
  type ZoneDef,
  type ZoneId,
  xpForKill,
  groupKillXp,
  CAMP_RANGE,
  GROUP_ACTIVE_SECONDS,
  campSpeed,
  GROUP_SHARE_RANGE,
  canLoot,
  isRollable,
  rollCoins,
  coinText,
  questCoins,
  questXp,
  gearAllowed,
  isTrivialKill,
  isBoss,
  bossRest,
  bossEpicChance,
  rollBossEpic,
  firstWinChoices,
  type BossChoice,
  type ItemId,
  type MonsterDef,
  type BossRecord,
  type GearAccess,
  type LootSource,
  rollOff,
  type AbilityRejectReason,
  type SupportSpell,
  type TacticEvent,
  CONTROL_REST_SECONDS,
  ELITE_HEAL,
  MAX_HOLD_SECONDS,
  MAX_STUN_SECONDS,
  isMagic,
  takesControl,
  type CastEvent,
  type ChatTopic,
  type SpellEvent,
  type CombatEvent,
  type EquipSlot,
  type Equipment,
  type InventoryAction,
  type ItemStack,
  type LootAvailable,
  type Received,
  type MonsterSpawnPoint,
  type MonsterPhase,
  type XpEvent,
  type ZonePhysics,
  type ZoneState,
  ENERGY_REGEN_IN_COMBAT,
  ENERGY_REGEN_OUT_OF_COMBAT,
  MANA_REGEN_IN_COMBAT,
  MANA_REGEN_OUT_OF_COMBAT,
  spendPoints,
  type WorkEvent,
  type WorkSnapshot,
  COOK_RANGE,
  RUNE_LOW_HP,
  TONIC_QUALITY,
  TONIC_SLOTS,
  addMaterial,
  castCost,
  spendMaterials,
  type ItemDef,
  type MadeQuality,
  type MaterialId,
} from "@onlinerpg/shared";
import {
  HOUSES,
  HOUSE_ENVOYS,
  HOUSE_KILL_HIT,
  HOUSE_OF_FACTION,
  HOUSE_SWITCH_REP_LOSS,
  REFUSE_BELOW,
  houseKillHits,
  houseSwitchCost,
  shiftHouseRep,
  standingName as houseStandingName,
  type HouseAction,
  type HouseId,
  EXPOSED_SECONDS,
  STAGGER_CONTROL_REST_SECONDS,
  STAGGER_ELITE_SECONDS,
  STAGGER_POISE,
  STAGGER_REST_SECONDS,
  STAGGER_SECONDS,
  monsterStaggerChance,
  staggerChance,
  inHeavyArea,
  type HeavyAttack,
  type HeavyEvent,
} from "@onlinerpg/shared";
import { huntedDown, readTracks } from "./tracking";
import { worldTally } from "./worldTally";
import { Campfires } from "./campfires";
import { Crafting } from "./crafting";
import { Runes, formulaOf } from "./runes";
import { Doors } from "./Doors";
import { Guards } from "./guards";
import { Training, isSparring, sparringSpots } from "./training";
import { Territories, type Seat } from "./territories";
import { Tactics, mindDef } from "./tactics";
import { MonsterEntity, type MonsterWorld } from "./MonsterEntity";
import { MAX_STEP_CREDIT, PlayerEntity, type PlayerInit } from "./PlayerEntity";

/** Så meget tættere på end MIN_RANGED_DISTANCE godtager serveren et kast, fordi klienten ser målet lidt forskudt (m). */
const CLOSE_TOLERANCE = 1;
/** Klienten ser kampen lidt senere end serveren: så meget slør (s) får en åbning. */
const OPENING_SLACK = 0.5;
/** Max input der behandles pr. spiller pr. tick (indhentning efter jitter). */
const MAX_STEPS_PER_TICK = 4;
/** Max input i kø pr. spiller; ældre droppes, hvis klienten sender for mange. */
const MAX_QUEUED_INPUTS = 60;
/**
 * Efter så mange tick (0,5 s) uden input falder en spiller i luften videre af
 * sig selv (fx skjult fane). Holdes højt, så almindelige hak i klientens
 * framerate ikke får serveren til at simulere noget klienten ikke selv gjorde.
 */
const STARVATION_TICKS = 30;
/** Radius omkring startpladsen hvor nye og genopståede spillere placeres. */
export const SPAWN_RADIUS = 6;
/** Hvor langt (meter) et monster kalder naboer af samme fraktion til hjælp. */
export /** Mindste afstand (m), et monster kan se en fjendtlig fraktions monster, selv om dets egen opdagelsesradius er mindre. */
const FEUD_MIN_SIGHT = 12;
/** Goblinklanerne holder særligt øje med hinanden, og så ofte råber de, når de går løs (6.166). */
const CLAN_SIGHT = 20;
const CLAN_CRY_CHANCE = 0.4;
const SOCIAL_RADIUS = 14;
/** Livspoint pr. sekund (andel af max) i og uden for kamp. */
const REGEN_IN_COMBAT = 0.005;
const REGEN_OUT_OF_COMBAT = 0.04;
/** Så meget (m) er et tungt angrebs felt mindre på serveren end det, man ser. */
const HEAVY_GRACE = 0.35;
/** Højde over fødderne hvor sigtelinjer måles fra (brysthøjde). */
const EYE_HEIGHT = 1.3;
/**
 * Så langt væk (m) skal alle spillere være, før et monster i en stor zone hviler: fredelige allerede ved REST_CALM, men de,
 * der slås, flygter eller truer, først uden for synsvidde (klienten viser figurer til FIGURE_RANGE, 180 m).
 */
const REST_DISTANCE = 220;
export const REST_CALM = 120;
/** Så tæt (m) på en dør skal der være en vej, før et monster hører et kald om hjælp. */
const CALL_THROUGH_DOORS = 45;
/** Så tæt på zonens kant (m) kan man teleportere; de usynlige kantmure står lige udenfor. */
const TELEPORT_MARGIN = 6;
/** Så langt væk (m) ledes der efter en fri plads, når punktet er optaget. */
const TELEPORT_SEARCH = 25;

/** Det zonen fortæller omverdenen (rummet sender det videre til klienterne). */
export interface ZoneEvents {
  combat(event: CombatEvent): void;
  xp(playerId: string, event: XpEvent): void;
  /** En systembesked til alle i zonen (vises i chatten). */
  announce(text: string): void;
  /** Spillerens taske eller udstyr er ændret (rummet sender den nye taske). */
  inventory(playerId: string): void;
  /** Et lig har fået, eller mistet, bytte til spilleren. */
  loot(playerId: string, event: LootAvailable): void;
  /** Spilleren samlede noget op. */
  received(playerId: string, event: Received): void;
  /** Spilleren begyndte (d > 0) eller stoppede (d = 0) et cast. */
  cast(playerId: string, event: CastEvent): void;
  /** Til effekterne hos alle: et cast begynder, stopper eller affyres. */
  spell?(event: SpellEvent): void;
  /** Til effekterne hos alle: et monster varsler, udfører eller mister et tungt angreb. */
  heavy?(event: HeavyEvent): void;
  /** Til alle: et monster kaster en formular for gruppen, råber til de andre eller bliver knækket. */
  tactic?(event: TacticEvent): void;
  /** En kort besked til én spiller (fx "Din taske er fuld."). */
  notice(playerId: string, text: string): void;
  /** En systembesked i chatten til nogle få spillere (fx en gruppe). */
  chat(playerIds: readonly string[], text: string, topic?: ChatTopic): void;
  /** Spillerens quests er ændret (rummet sender den nye questlog). */
  quests(playerId: string): void;
  /** Spillerens fordelte attributpoint er ændret. */
  attributes(playerId: string): void;
  /** Spillerens anseelse hos fraktionerne er ændret. */
  factions(playerId: string): void;
  /** Spillerens trænede færdigheder er ændret. */
  /** Prøven hos træneren begyndte eller sluttede (6.177). */
  trial?(playerId: string, ranks: LineRanks | null): void;
  skills?(playerId: string): void;
  /** Arbejdet i et fag: til den, der arbejder, og lyd og bevægelse til alle. */
  work?(playerId: string, work: WorkSnapshot | null): void;
  workEvent?(event: WorkEvent): void;
  /** Spillerens hus eller husomdømme er ændret (rummet sender en ny oversigt). */
  houses?(playerId: string): void;
  /** Spilleren genopstår et andet sted end før (et lejrbål er tændt, valgt eller gået ud). */
  home?(playerId: string): void;
  /** Spilleren gik gennem en port til en anden zone: gem figuren dér og send klienten videre. */
  transfer(playerId: string, zone: ZoneId, to: Position): void;
}

const lootSource = (def: MonsterDef): LootSource => (isBoss(def) ? "boss" : def.rare ? "rare" : "common");

/** Det der ligger på et lig til én bestemt spiller. */
interface LootBag {
  /** Mønter i kobber. */
  copper: number;
  items: ItemStack[];
}

interface SpawnSlot {
  /** Pladsen i reviret (6.156), hvis rækken har et. */
  seat?: Seat | null;
  /** Rækken pladsen hører til (id), til opfølgning. */
  row: string;
  point: MonsterSpawnPoint;
  /** Arter pladsen kan få (vægtet); én ved en fast gruppe. */
  pool: SpawnMember[];
  /** Sekunder til pladsen fyldes efter et drab; udeladt = monstrets egen tid. */
  respawn: number | undefined;
  jitter: number;
  monster: MonsterEntity | null;
  respawnAt: number;
  /** Hvornår rækken gælder (SpawnRow.when), og om pladsen er tom, fordi det ikke er nu. */
  when?: SpawnWhen;
  away?: boolean;
}

/** Stand for en spawn-række: hvor mange der lever, og hvor mange der kan være. */
export interface SpawnStatus {
  id: string;
  alive: number;
  capacity: number;
  /** Sekunder til næste monster kommer, eller null hvis rækken er fuld. */
  nextIn: number | null;
}

export type Position = { x: number; y: number; z: number; rotY: number };

/**
 * Hele simuleringen af én zone: spillernes bevægelse, monstre og kamp.
 * Kender ikke til netværk eller database, så den kan testes direkte.
 * Ændringer skrives i `state`, som Colyseus synkroniserer til klienterne.
 */
const navGrids = new WeakMap<ZonePhysics, Navigation>();
/** Store zoners vejfinding deles af alle rum: den er dyr at bygge, og et rum lukker, når det er tomt. */
const tiledNavs = new Map<string, Navigation>();
const tiledNav = (zone: ZoneDef) => {
  let nav = tiledNavs.get(zone.id);
  if (!nav) tiledNavs.set(zone.id, (nav = createNavigation(zone.layout(), zone)));
  return nav;
};

/**
 * Bygger vejfindingen omkring lejrene i de store zoner på forhånd, én ad gangen med pause imellem. Hvert udsnit
 * tager ca. 0,3 s, og det ville ellers ramme alle på serveren som et ryk, når den første spiller nåede lejren.
 */
export function warmNavigation(pauseMs = 400) {
  const camps = Object.values(ZONES).filter((z) => z.tiles).flatMap((zone) => spawnsIn(zone.id).map((camp) => ({ zone, camp })));
  const next = () => {
    const c = camps.shift();
    if (!c) return;
    tiledNav(c.zone).isBlocked(c.camp.x, c.camp.z);
    setTimeout(next, pauseMs).unref();
  };
  setTimeout(next, pauseMs).unref();
}

/** Hvor ofte (sekunder) rækker med en tid (SpawnRow.when) ser på uret. */
const WHEN_CHECK_SECONDS = 2;
/** Dyr kommer og går ikke for øjnene af folk: så langt (m) skal spillerne være væk. */
const COME_UNSEEN = 32;
const LEAVE_UNSEEN = 48;
/** Så langt (m) når flokkens advarsel, når et sky dyr stikker af, og så langt ser et rovdyr sit bytte. */
const STARTLE_RADIUS = 14;
const HUNT_SIGHT = 18;

/** Hvor ofte (sekunder) en natmonsterplads ser efter, om det er blevet nat (eller dag). */
const NIGHT_CHECK_SECONDS = 5;
/** Har vagter eller andre monstre hjulpet til, skal spillerne have gjort mindst denne andel af skaden for at blive belønnet. */
const PLAYER_SHARE_MIN = 0.25;

/** Så meget af knæk-bjælken tager et tungt angreb, der rammer forbi, og en afbrydelse. */
const POISE_MISS = 0.15;
/** Et hug eller stød med kroppens vægt bag (ikke magi og kast), alene eller som en hvirvel. */
const isMeleeBlow = (a: AbilityDef) => a.scaling === "weapon" && isMeleeAbility(a);
const POISE_INTERRUPT = 0.25;
/** Så langt om (radianer fra spillerens blik) står et monster i ryggen. */
/** Når en leder falder, taber hans folk modet så langt væk (m) og så længe (s). */
const LEADER_REACH = 28;
const LEADER_LOST_SECONDS = 10;

/** Raseri et automatisk slag giver (barbarens ressource). */
const AUTO_RAGE_GAIN = 3;

export class ZoneWorld implements MonsterWorld {
  /** Dyrenes revirer (6.156). */
  private readonly territories = new Territories({
    seen: (p, radius) => this.playerWithin(p, radius),
    groundAt: (x, z) => this.groundAt(x, z),
    world: this,
  });
  /** Zonens tid i sekunder (tæller kun op, når der tickes). */
  time = 0;
  readonly playersById = new Map<string, PlayerEntity>();
  readonly monstersById = new Map<string, MonsterEntity>();
  private readonly slots: SpawnSlot[];
  /** Døde monstre, der stadig ligger (og evt. har bytte). */
  private readonly corpses = new Set<MonsterEntity>();
  /** Bytte pr. lig pr. spiller: monster-id → spiller-id → bytte. */
  private readonly loot = new Map<string, Map<string, LootBag>>();
  private nextMonsterId = 1;
  /** Bossernes tilkaldte monstre (MonsterPhase.summon): ejer → de tilkaldte. */
  private readonly summons = new Map<MonsterEntity, MonsterEntity[]>();
  /** Er det nat i spillets døgn? Rummet sætter den ud fra uret; uden ur er det altid nat (MonsterTraits.nightOnly). */
  isNight: () => boolean = () => true;
  /** Verdens tid i døgn til rækker, der følger døgnet og årstiden (SpawnRow.when); null = uden ur er alle her. */
  days: () => number | null = () => null;
  private nextWhenCheck = 0;
  /** Monstrenes samarbejde (6.151). */
  readonly tactics: Tactics;
  /** Dørene, der kan åbnes (6.155). */
  readonly doors: Doors;
  /** Lejrbålene (6.158). */
  readonly campfires: Campfires;
  /** Minedrift og smedning (6.161). */
  readonly crafting: Crafting;
  readonly training: Training;
  private readonly runes: Runes;
  private navigation: Navigation | null = null;

  constructor(
    readonly physics: ZonePhysics,
    readonly state: ZoneState,
    private readonly events: ZoneEvents,
    /** Zonens spawn-rækker (fra databasen), eller enkelte faste punkter (til tests og simuleringer). */
    spawns: ReadonlyArray<MonsterSpawnPoint | SpawnRow> = spawnsIn(physics.zone.id),
    private readonly random: () => number = Math.random,
    /** Hvem der er i gruppe med hvem (sessionId'er); tomt = alle spiller alene. */
    private readonly groups: { membersOf(playerId: string): string[] } = { membersOf: () => [] },
  ) {
    this.tactics = new Tactics(this, random);
    this.doors = new Doors(physics, state, () => this.standing());
    const zone = this;
    this.campfires = new Campfires(
      {
        physics,
        state,
        monstersById: this.monstersById,
        get time() {
          return zone.time;
        },
        get nav() {
          return zone.nav;
        },
        isNight: () => this.isNight(),
        scene: () => this.scene(),
        players: () => this.players(),
        blocked: (p) => this.blocked({ ...p, rotY: 0 }),
        strikes: (m, fireId) => events.combat({ s: m.id, t: fireId, a: "attack", v: 0, k: "damage", ...(isMeleeMonster(m.def) ? {} : { m: true }) }),
        notice: (id, text) => events.notice(id, text),
        homeChanged: (id) => events.home?.(id),
      },
      random,
    );
    this.training = new Training({
      zoneId: physics.zone.id,
      get time() {
        return zone.time;
      },
      monstersById: this.monstersById,
      npcProblem: (npc, player) => this.npcProblem(npc, player),
      cancelCast: (player) => this.cancelCast(player),
      notice: (id, text) => events.notice(id, text),
      log: (id, text) => events.chat([id], text, "skill"),
      changed: (id) => {
        events.inventory(id);
        events.skills?.(id);
      },
      trial: (id, ranks) => events.trial?.(id, ranks),
    });
    this.crafting = new Crafting(
      {
        zone: physics.zone.id,
        get time() {
          return zone.time;
        },
        player: (id) => this.playersById.get(id),
        notice: (id, text) => events.notice(id, text),
        tell: (id, text) => events.chat([id], text, "skill"),
        inventory: (id) => events.inventory(id),
        skills: (id) => events.skills?.(id),
        work: (id, w) => events.work?.(id, w),
        workEvent: (e) => events.workEvent?.(e),
        get secret() {
          return worldTally()?.state.secret || 1;
        },
        night: () => this.isNight(),
        fireNear: (player) => this.campfires.burningNear(player.body.state, COOK_RANGE),
        near: (player, range) => [...this.playersById.values()].filter((o) => o !== player && this.distance(o, player) <= range),
        crafted: (player, craft, recipe, task, quality) => {
          if (player.quests.onCraft(craft, recipe, task, quality).length > 0) events.quests(player.id);
        },
      },
      random,
    );
    this.runes = new Runes(
      {
        get time() {
          return zone.time;
        },
        hurt: (player, target, amount) => {
          const dealt = Math.max(1, Math.round(amount * target.statuses.taken * outmatched(target.def, player.state.level)));
          const killed = this.wound(target, player.id, dealt);
          events.combat({ s: player.id, t: target.id, a: "rune", v: dealt, k: "damage", kill: killed });
          if (killed) this.rewardKill(target);
        },
        heal: (player, amount) => this.healPlayer(player, player, amount, "rune", 0),
        status: (player, to, id, value, seconds) => {
          to.statuses.apply(id, this.time, player.id, value, seconds);
          this.syncStatuses(to);
        },
        foe: (player) => this.enemiesNear(player.body.state, 10).find((m) => m.aggro.has(player.id)) ?? null,
        tell: (id, text) => events.chat([id], text, "skill"),
      },
      random,
    );
    this.slots = spawns.flatMap((s, i): SpawnSlot[] => {
      if (!("members" in s)) {
        return [{ row: `punkt${i}`, point: s, pool: [{ kind: s.kind, count: 1 }], respawn: undefined, jitter: 0, monster: null, respawnAt: 0 }];
      }
      return spawnSlots(s).map(({ point, pool }) => ({ row: s.id, point, pool, respawn: s.respawn, jitter: s.jitter, monster: null, respawnAt: 0, when: s.when, away: false, seat: null }));
    });
    this.settle(spawns.filter((s): s is SpawnRow => "members" in s));
    for (const slot of this.slots) this.spawnMonster(slot);
  }

  /** Nye spawn-rækker midt i spillet (spilmesterens): pladserne fyldes med det samme. */
  addSpawns(rows: readonly SpawnRow[]) {
    for (const row of rows) {
      if (row.zone !== this.zone.id || !row.enabled) continue;
      if (this.slots.some((s) => s.row === row.id)) continue;
      const slots: SpawnSlot[] = [];
      for (const { point, pool } of spawnSlots(row)) {
        const slot: SpawnSlot = { row: row.id, point, pool, respawn: row.respawn, jitter: row.jitter, monster: null, respawnAt: 0, when: row.when, away: false, seat: null };
        this.slots.push(slot);
        slots.push(slot);
      }
      this.settle([row]);
      for (const slot of slots) this.spawnMonster(slot);
    }
  }

  /** Giver rækkernes pladser hver sit sted i reviret. */
  private settle(rows: readonly SpawnRow[]) {
    for (const row of rows) {
      if (!row.territory) continue;
      const own = this.slots.filter((s) => s.row === row.id);
      const seats = this.territories.add(row, row.territory, own.length, (kind) => ({ speed: MONSTERS[kind]?.speed, grazer: !!MONSTERS[kind]?.traits?.skittish }));
      own.forEach((slot, i) => (slot.seat = seats[i]!));
    }
  }

  /** Fjerner en spawn-række (en begivenheds bølge): de levende monstre forsvinder, ligene bliver liggende. */
  removeSpawns(rowId: string) {
    for (const slot of this.slots.filter((x) => x.row === rowId)) {
      if (slot.monster) {
        this.removeMonster(slot.monster);
        slot.monster = null;
      }
    }
    this.territories.remove(rowId);
    for (let i = this.slots.length - 1; i >= 0; i--) if (this.slots[i]!.row === rowId) this.slots.splice(i, 1);
  }

  /** Zonen denne verden simulerer. */
  get zone(): ZoneDef {
    return this.physics.zone;
  }

  // --- MonsterWorld ---

  /** Vejfinding rundt om bygninger (bygges én gang pr. kollisionsverden). */
  get nav(): Navigation {
    return (this.navigation ??= doorsIn(this.zone.id).length > 0 ? new DoorNavigation(this.grid(), this.doors.shut) : this.grid());
  }

  /** Alle, der kan stå i en dør. */
  private *standing() {
    for (const p of this.playersById.values()) if (!p.state.dead) yield p.body.state;
    for (const m of this.monstersById.values()) if (m.alive) yield m.body.state;
  }

  /** Kan man gå fra det ene til det andet, eller er der en lukket dør i vejen? Kun nær døre koster det en søgning. */
  private reachable(from: MonsterEntity, to: { x: number; z: number }): boolean {
    const near = doorsIn(this.zone.id).some((d) => Math.hypot(d.x - to.x, d.z - to.z) < CALL_THROUGH_DOORS);
    return !near || this.nav.findPath(from.body.state, to) !== null;
  }

  private grid(): Navigation {
    if (this.zone.tiles) return tiledNav(this.zone);
    let nav = navGrids.get(this.physics);
    if (!nav) {
      nav = createNavigation(this.physics.layout, this.physics.zone);
      navGrids.set(this.physics, nav);
    }
    return nav;
  }

  players(): Iterable<PlayerEntity> {
    return this.playersById.values();
  }

  player(id: string): PlayerEntity | undefined {
    return this.playersById.get(id);
  }

  hasLineOfSight(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }): boolean {
    const origin = { x: from.x, y: from.y + EYE_HEIGHT, z: from.z };
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dz = to.z - from.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.5) return true;
    const dir = { x: dx / dist, y: dy / dist, z: dz / dist };
    const hit = this.physics.castRayStatic(origin, dir, dist);
    return hit === null || hit >= dist - 0.3;
  }

  callForHelp(monster: MonsterEntity, playerId: string) {
    const radius = monster.def.socialRadius ?? SOCIAL_RADIUS;
    const at = monster.body.state;
    for (const other of this.monstersById.values()) {
      if (other === monster || !other.alive || other.ai !== "idle") continue;
      if (!this.kin(other, monster)) continue;
      const o = other.body.state;
      if (Math.hypot(o.x - at.x, o.z - at.z) <= radius && this.reachable(other, at)) other.assist(playerId);
    }
  }

  /** Kommer `other` `monster` til hjælp? Samme fraktion, og for dyrene (kinOnly) også samme art. */
  private kin(other: MonsterEntity, monster: MonsterEntity): boolean {
    if (other.def.faction !== monster.def.faction) return false;
    return !FACTIONS[monster.def.faction].kinOnly || baseKind(other.spawn.kind) === baseKind(monster.spawn.kind);
  }

  /** Alle monstre glemmer spilleren (usynlighed): ingen trussel og ingen jagt. */
  releaseMonsters(playerId: string) {
    for (const m of this.monstersById.values()) m.forget(playerId);
  }

  startle(monster: MonsterEntity, from: { x: number; z: number }) {
    const at = monster.body.state;
    for (const other of this.monstersById.values()) {
      if (other === monster || other.ai !== "idle" || !other.def.traits?.skittish || !this.kin(other, monster)) continue;
      const o = other.body.state;
      if (Math.hypot(o.x - at.x, o.z - at.z) <= STARTLE_RADIUS) other.bolt(from, this.time);
    }
  }

  monsterThreat(monster: MonsterEntity, say: string) {
    this.events.tactic?.({ m: monster.id, p: "threat", text: say });
  }

  /** Det nærmeste bytte, et rovdyr kan se (MonsterTraits.hunts). */
  private preyFor(monster: MonsterEntity): MonsterEntity | null {
    const hunts = monster.def.traits?.hunts;
    if (!hunts) return null;
    const at = monster.body.state;
    let best: MonsterEntity | null = null;
    let bestDist = HUNT_SIGHT;
    for (const other of this.monstersById.values()) {
      if (!other.alive || other.evading || !hunts.includes(baseKind(other.spawn.kind))) continue;
      const o = other.body.state;
      const d = Math.hypot(o.x - at.x, o.z - at.z);
      if (d < bestDist && Math.abs(o.y - at.y) < 5 && this.hasLineOfSight(at, o)) {
        best = other;
        bestDist = d;
      }
    }
    return best;
  }

  isHostileTo(monster: MonsterEntity, player: PlayerEntity): boolean {
    if (player.state.invisible || player.arrivingUntil > this.time || isNeutral(monster.def) || this.campfires.shields(monster, player.body.state)) return false;
    return attacksOnSight(monster.def, player.standings[monster.def.faction], worldTally()?.state);
  }

  campfire(monster: MonsterEntity): boolean {
    return this.campfires.lead(monster, this);
  }

  foeFor(monster: MonsterEntity): MonsterEntity | null {
    const prey = this.preyFor(monster);
    if (prey) return prey;
    if (isNeutral(monster.def)) return null;
    // Uden verdenstilstand (tests) er der ingen krig mellem husene, men vagterne passer stadig på.
    const state = worldTally()?.state ?? null;
    const at = monster.body.state;
    const own = monster.sight ?? monster.def.aggroRadius;
    let best: MonsterEntity | null = null;
    let bestDist = Infinity;
    for (const other of this.monstersById.values()) {
      if (other === monster || !other.alive || other.evading) continue;
      if (!monstersHostile(monster.def, other.def, state)) continue;
      const o = other.body.state;
      const d = Math.hypot(o.x - at.x, o.z - at.z);
      // En vagt ses kun så langt, som monstret ellers ser; i krigen mellem husene holder de bedre øje.
      const sight = isGuard(monster.def) || isGuard(other.def) ? own : Math.max(own, clansFight(monster.def, other.def) ? CLAN_SIGHT : FEUD_MIN_SIGHT);
      if (d < bestDist && d < sight && Math.abs(o.y - at.y) < 5 && this.hasLineOfSight(at, o)) {
        best = other;
        bestDist = d;
      }
    }
    if (best && clansFight(monster.def, best.def) && this.random() < CLAN_CRY_CHANCE) this.monsterThreat(monster, clanCry(monster.def, this.random()));
    return best;
  }

  monsterStrike(attacker: MonsterEntity, victim: MonsterEntity) {
    const close = attacker.meleeMode;
    const unarmed = close ? !attacker.closeWeapon : isMeleeMonster(attacker.def) && !attacker.gear.mainHand;
    const power = (1 + attacker.power / 100) * (unarmed ? UNARMED_DAMAGE_FACTOR : 1);
    // Det ekstra liv, monstrene har mod spillere, gør ikke deres egne krige længere.
    const amount = Math.max(1, Math.round(rollAmount(attacker.def.damage, power, this.random) * attacker.statuses.dealt * toughness(victim.def)));
    const kill = victim.takeHit(amount, attacker, this.time);
    this.events.combat({ s: attacker.id, t: victim.id, a: "attack", v: amount, k: "damage", kill, ...(close ? { m: true } : {}) });
    if (kill) {
      if (this.playersEarned(victim)) this.rewardKill(victim);
      if (victim.npcName) this.events.announce(`${victim.npcName} er faldet i kampen mod ${attacker.name}!`);
      return;
    }
    // Slægtninge af den, der blev slået, kommer til: de tager angriberen som fjende (én gang pr. slag).
    const radius = victim.def.socialRadius ?? SOCIAL_RADIUS;
    const at = victim.body.state;
    for (const other of this.monstersById.values()) {
      if (other === victim || other === attacker || !other.alive || other.ai !== "idle" || other.foe) continue;
      if (!this.kin(other, victim)) continue;
      const o = other.body.state;
      if (Math.hypot(o.x - at.x, o.z - at.z) <= radius) other.foe = attacker;
    }
  }

  // --- Fangekælderens særlige evner (MonsterTraits, 6.99) ---

  monsterWoke(monster: MonsterEntity) {
    const say = monster.def.traits?.dormant?.say;
    if (say) this.events.announce(say);
  }

  monsterPhase(monster: MonsterEntity, phase: MonsterPhase) {
    if (phase.say) this.events.announce(phase.say);
    const at = monster.body.state;
    const foes = [...monster.aggro.keys()];
    if (phase.wake) {
      // Sovende slægtninge vågner og går efter bossens fjender.
      for (const other of this.monstersById.values()) {
        if (other === monster || !other.alive || !other.dormant || !this.kin(other, monster)) continue;
        const o = other.body.state;
        if (Math.hypot(o.x - at.x, o.z - at.z) > phase.wake) continue;
        other.wake(this);
        for (const id of foes) other.engage(id, 0);
      }
    }
    if (phase.summon && MONSTERS[phase.summon.kind]) {
      const list = this.summons.get(monster) ?? [];
      this.summons.set(monster, list);
      for (let i = 0; i < phase.summon.count; i++) {
        const angle = (i / phase.summon.count) * Math.PI * 2;
        const x = at.x + Math.cos(angle) * 2.5;
        const z = at.z + Math.sin(angle) * 2.5;
        const point = this.blocked({ x, y: at.y, z, rotY: 0 }) ? { x: at.x, z: at.z } : { x, z };
        const id = `${MONSTER_ID_PREFIX}${this.nextMonsterId++}`;
        const body = new CharacterBody(this.physics, point.x, point.z, angle);
        const summoned = new MonsterEntity(id, { kind: phase.summon.kind, x: point.x, z: point.z, rotY: angle }, body, this.time);
        summoned.summonedBy = monster;
        this.monstersById.set(id, summoned);
        this.state.monsters.set(id, summoned.state);
        list.push(summoned);
        for (const foe of foes) summoned.engage(foe, 0);
      }
    }
    if (phase.self && isStatusId(phase.self)) {
      monster.statuses.apply(phase.self, this.time, monster.id, 0, phase.selfSeconds ?? STATUSES[phase.self].duration);
      this.syncStatuses(monster);
    }
  }

  monsterReset(monster: MonsterEntity) {
    const list = this.summons.get(monster);
    if (!list) return;
    this.summons.delete(monster);
    for (const m of list) {
      if (m.alive) this.removeMonster(m);
    }
  }

  summonsAlive(monster: MonsterEntity): number {
    return (this.summons.get(monster) ?? []).filter((m) => m.alive).length;
  }

  monsterReappear(monster: MonsterEntity) {
    // Et frit sted 4-8 meter fra pladsen, som der er fri bane til fra pladsen (så det bliver i samme rum).
    const home = monster.spawn;
    let to = { x: home.x, z: home.z };
    for (let i = 0; i < 12; i++) {
      const angle = this.random() * Math.PI * 2;
      const r = 4 + this.random() * 4;
      const c = { x: home.x + Math.cos(angle) * r, z: home.z + Math.sin(angle) * r };
      if (!this.nav.clearLine(home, c)) continue;
      if (this.blocked({ x: c.x, y: this.physics.heightAt(c.x, c.z), z: c.z, rotY: 0 })) continue;
      to = c;
      break;
    }
    monster.body.setPosition(to.x, this.physics.heightAt(to.x, to.z) + 0.05, to.z);
    this.events.announce(`Sværmen samler sig, og ${monster.def.name} står igen i krypten!`);
  }

  monsterPull(monster: MonsterEntity, target: PlayerEntity) {
    const m = monster.body.state;
    const t = target.body.state;
    const d = Math.hypot(t.x - m.x, t.z - m.z) || 1;
    const reach = 1.8;
    const x = m.x + ((t.x - m.x) / d) * reach;
    const z = m.z + ((t.z - m.z) / d) * reach;
    if (this.blocked({ x, y: t.y, z, rotY: 0 })) return;
    target.body.setPosition(x, this.physics.heightAt(x, z) + 0.05, z);
    target.body.applyState({ ...target.body.state, rotY: Math.atan2(m.x - x, m.z - z), vx: 0, vy: 0, vz: 0 });
    target.syncFromBody();
    target.lastCombatAt = this.time;
    // Kæden holder et øjeblik: man står fast foran ham.
    this.afflict(monster, target, "rooted", 1.5);
    this.events.combat({ s: monster.id, t: target.id, a: "attack", v: 0, k: "damage" });
    this.events.notice(target.id, `${monster.def.name}s kæde griber dig og river dig hen til ham!`);
  }

  monsterAura(monster: MonsterEntity, aura: NonNullable<MonsterPhase["aura"]>) {
    if (!isStatusId(aura.status)) return;
    const at = monster.body.state;
    for (const p of this.playersById.values()) {
      if (!p.alive) continue;
      const s = p.body.state;
      if (Math.hypot(s.x - at.x, s.z - at.z) > aura.radius || Math.abs(s.y - at.y) > 3) continue;
      p.statuses.apply(aura.status, this.time, monster.id, this.sting(monster, p, aura.status, aura.value), STATUSES[aura.status].duration);
      p.lastCombatAt = this.time;
      this.syncStatuses(p);
    }
  }

  // --- Tunge angreb med varsel (MonsterTraits.heavy, 6.149) ---

  monsterHeavyStart(monster: MonsterEntity, attack: HeavyAttack) {
    const { x, y, z, rotY } = monster.body.state;
    const { name, animation, radius, angle, width, charge, windup } = attack;
    this.events.heavy?.({
      m: monster.id, p: "start",
      start: { name, animation, x, y, z, rotY, radius, angle, windup, ...(width ? { width } : {}), ...(charge ? { charge } : {}) },
    });
  }

  monsterHeavyHit(monster: MonsterEntity, attack: HeavyAttack) {
    const at = monster.body.state;
    // Lidt mindre end det felt, man ser: tvivlen skal komme den til gode, der er på vej ud.
    const area = { ...attack, radius: attack.radius - HEAVY_GRACE, ...(attack.width ? { width: attack.width - HEAVY_GRACE } : {}) };
    const victims = [...this.playersById.values()].filter((p) => {
      if (!p.alive || !(monster.aggro.has(p.id) || this.isHostileTo(monster, p))) return false;
      const s = p.body.state;
      return Math.abs(s.y - at.y) < 3 && inHeavyArea(area, at, s) && this.hasLineOfSight(at, s);
    });
    this.events.heavy?.({ m: monster.id, p: "hit", ...(victims.length === 0 ? { miss: true } : {}) });
    if (victims.length === 0) {
      monster.wearPoise(POISE_MISS);
      return this.expose(monster);
    }
    for (const p of victims) {
      p.lastCombatAt = this.time;
      if (this.hurtPlayer(monster, p, attack.damage, { h: attack.name }, attack.status ? 0 : 1) && attack.status && isStatusId(attack.status.id)) {
        this.afflict(monster, p, attack.status.id, attack.status.duration);
      }
    }
  }

  /** Slaget ramte forbi, eller nogen afbrød det: monstret vakler og er let at såre et øjeblik. */
  private expose(monster: MonsterEntity, seconds = EXPOSED_SECONDS) {
    monster.statuses.apply("exposed", this.time, monster.id, 0, seconds);
    this.steadyAfter(monster, seconds);
    this.syncStatuses(monster);
  }

  /** Efter en bedøvelse får målet samme pause som efter at have vaklet, så det ene ikke kan følge lige efter det andet. */
  private steadyAfter(target: PlayerEntity | MonsterEntity, seconds: number) {
    target.staggerFreeAt = Math.max(target.staggerFreeAt, this.time + seconds + STAGGER_REST_SECONDS);
  }

  /**
   * Lægger en status på en spiller. Kontrol (bedøvet, fastholdt, tavs) varer kun kort, afbryder et cast og kan ikke
   * komme igen med det samme, uanset hvor mange monstre der er. Returnerer falsk, hvis spilleren modstod den.
   */
  private afflict(monster: MonsterEntity, player: PlayerEntity, status: StatusId, seconds: number, value = 0): boolean {
    if (takesControl(status)) {
      if (this.time < player.controlFreeAt) {
        this.events.combat({ s: monster.id, t: player.id, a: status, v: 0, k: "resist" });
        return false;
      }
      const { stun, silence } = STATUSES[status];
      seconds = Math.min(seconds, stun ? MAX_STUN_SECONDS : MAX_HOLD_SECONDS);
      player.controlFreeAt = this.time + seconds + CONTROL_REST_SECONDS;
      if (stun) this.steadyAfter(player, seconds);
      if (stun || (silence && player.cast && isMagic(ABILITIES[player.cast.ability]))) this.cancelCast(player);
    }
    player.statuses.apply(status, this.time, monster.id, this.sting(monster, player, status, value), seconds);
    this.syncStatuses(player);
    return true;
  }

  /** Så hårdt rammer monstret netop denne spiller (6.199). */
  private might(monster: MonsterEntity, player: PlayerEntity): number {
    return ferocity(monster.def) * overpowers(monster.def, player.state.level);
  }

  /** Gift og blødning følger slagets styrke; andre statusser har deres egen værdi. */
  private sting(monster: MonsterEntity, player: PlayerEntity, status: StatusId, value: number): number {
    return STATUSES[status].tick?.kind === "damage" ? value * this.might(monster, player) : value;
  }

  // --- Monstrenes samarbejde (6.151) og knæk-bjælken (6.152) ---

  groundAt(x: number, z: number): number {
    return this.physics.heightAt(x, z);
  }

  say(monster: MonsterEntity, text: string) {
    this.events.tactic?.({ m: monster.id, p: "say", text });
  }

  idleKin(monster: MonsterEntity, range: number): MonsterEntity | null {
    const at = monster.body.state;
    let best: MonsterEntity | null = null;
    for (const other of this.monstersById.values()) {
      if (other === monster || !other.alive || other.hidden || other.ai !== "idle" || other.foe || !this.kin(other, monster)) continue;
      const o = other.body.state;
      const d = Math.hypot(o.x - at.x, o.z - at.z);
      if (d < range && Math.abs(o.y - at.y) < 6 && this.reachable(other, at)) {
        best = other;
        range = d;
      }
    }
    return best;
  }

  monsterSpellStart(monster: MonsterEntity, spell: SupportSpell, to: MonsterEntity | PlayerEntity) {
    this.events.tactic?.({ m: monster.id, p: "cast", name: spell.name, kind: spell.kind, d: spell.cast, t: [to.id] });
  }

  monsterSpellStop(monster: MonsterEntity, spell: SupportSpell) {
    this.events.tactic?.({ m: monster.id, p: "stop", name: spell.name, kind: spell.kind });
  }

  monsterSpell(monster: MonsterEntity, spell: SupportSpell, toId: string) {
    const status = spell.status && isStatusId(spell.status.id) ? spell.status.id : null;
    const done = (t: string[]) => this.events.tactic?.({ m: monster.id, p: "done", name: spell.name, kind: spell.kind, t });
    if (spell.kind === "control") {
      const player = this.playersById.get(toId);
      const at = monster.body.state;
      // Er man nået væk eller i dækning, fejler den.
      if (!player?.alive || !status || Math.hypot(player.body.state.x - at.x, player.body.state.z - at.z) > spell.range + 2 || !this.hasLineOfSight(at, player.body.state)) {
        return this.monsterSpellStop(monster, spell);
      }
      done([player.id]);
      player.lastCombatAt = this.time;
      if (this.afflict(monster, player, status, spell.status!.duration)) this.tactics.bark(monster, "control");
      return;
    }
    const friend = this.monstersById.get(toId);
    if (!friend?.alive || friend.hidden) return this.monsterSpellStop(monster, spell);
    if (spell.kind === "heal") {
      const s = friend.state;
      const healed = Math.min(s.maxHp - s.hp, Math.round(s.maxHp * spell.heal! * (friend.def.elite ? ELITE_HEAL : 1)));
      done([friend.id]);
      if (healed <= 0) return;
      s.hp += healed;
      this.events.combat({ s: monster.id, t: friend.id, a: "renewing", v: healed, k: "heal" });
      if (friend !== monster) this.tactics.bark(monster, "heal");
      return;
    }
    if (!status) return;
    const at = monster.body.state;
    const friends = spell.kind === "buff" ? [monster, ...this.tactics.allies(monster, spell.radius!)].filter((m) => Math.hypot(m.body.state.x - at.x, m.body.state.z - at.z) <= spell.radius!) : [friend];
    for (const m of friends) {
      m.statuses.apply(status, this.time, monster.id, 0, spell.status!.duration);
      this.syncStatuses(m);
    }
    done(friends.map((m) => m.id));
    if (spell.kind === "ward" && friend !== monster) this.tactics.bark(monster, "guard");
  }

  monsterBroken(monster: MonsterEntity) {
    const { seconds } = monster.def.traits!.poise!;
    if (monster.heavy) this.events.heavy?.({ m: monster.id, p: "stop" });
    if (monster.casting) this.monsterSpellStop(monster, monster.casting.spell);
    this.events.tactic?.({ m: monster.id, p: "break", d: seconds });
    this.expose(monster, seconds);
  }

  // --- Stagger (6.157) ---

  /**
   * Et tungt slag rammer: med chancen `chance` vakler målet et øjeblik. Returnerer sekunderne, eller undefined, hvis det
   * blev stående. Er målet allerede ude af spillet, eller vaklede det for nylig, sker der ikke noget.
   */
  private stagger(target: PlayerEntity | MonsterEntity, by: PlayerEntity | MonsterEntity, chance: number): number | undefined {
    if (chance <= 0 || !target.alive || this.time < target.staggerFreeAt) return undefined;
    const { statuses } = target;
    if (statuses.stunned || statuses.steady) return undefined;
    if (target instanceof MonsterEntity) {
      if (target.dash || target.evading || target.hidden) return undefined;
      // Bossen rokker sig ikke, men det slider på knæk-bjælken. Elitefjender holder fast i det, de er i gang med.
      const boss = !!target.def.traits?.poise;
      if (!boss && target.def.elite && (target.heavy || target.casting)) return undefined;
      if (this.random() >= chance) return undefined;
      if (boss) {
        target.staggerFreeAt = this.time + STAGGER_REST_SECONDS;
        target.wearPoise(STAGGER_POISE);
        return undefined;
      }
      if (by instanceof PlayerEntity) this.interruptHeavy(target, by);
      // Et afbrudt tungt angreb har allerede gjort det blottet.
      if (statuses.stunned) return undefined;
    } else {
      if (this.time < target.controlFreeAt || this.random() >= chance) return undefined;
      this.cancelCast(target);
    }
    const seconds = target instanceof MonsterEntity && target.def.elite ? STAGGER_ELITE_SECONDS : STAGGER_SECONDS;
    statuses.apply("staggered", this.time, by.id, 0, seconds);
    if (target instanceof MonsterEntity) statuses.apply("off_balance", this.time, by.id, 0, seconds + STATUSES.off_balance.duration);
    target.staggerFreeAt = this.time + seconds + STAGGER_REST_SECONDS;
    if (target instanceof PlayerEntity) target.controlFreeAt = Math.max(target.controlFreeAt, this.time + seconds + STAGGER_CONTROL_REST_SECONDS);
    this.syncStatuses(target);
    return seconds;
  }

  /** En leder er faldet: hans folk taber modet et øjeblik. */
  private leaderFell(leader: MonsterEntity) {
    if (!leader.def.elite) return;
    const at = leader.body.state;
    let voice: MonsterEntity | null = null;
    for (const m of this.monstersById.values()) {
      if (m === leader || !m.alive || m.ai !== "chase" || m.def.elite || !this.kin(m, leader) || !mindDef(m).speaks) continue;
      if (Math.hypot(m.body.state.x - at.x, m.body.state.z - at.z) > LEADER_REACH) continue;
      m.statuses.apply("daunted", this.time, leader.id, 0, LEADER_LOST_SECONDS);
      this.syncStatuses(m);
      voice ??= m;
    }
    if (voice) this.tactics.bark(voice, "lost");
  }

  /** En spillers bedøvelse, tavshed eller anden kontrol afbryder et tungt angreb eller en formular, også når en elitefjende ellers modstår den. */
  private interruptHeavy(monster: MonsterEntity, player: PlayerEntity) {
    const spell = monster.cancelSpell(this.time);
    if (spell) {
      this.events.tactic?.({ m: monster.id, p: "stop", name: spell.name, kind: spell.kind, by: player.id });
      monster.wearPoise(POISE_INTERRUPT);
    }
    if (!monster.cancelHeavy()) return;
    monster.wearPoise(POISE_INTERRUPT);
    this.events.heavy?.({ m: monster.id, p: "stop", by: player.id });
    this.expose(monster);
  }

  monsterAttack(monster: MonsterEntity, target: PlayerEntity, force = 1) {
    target.lastCombatAt = this.time;
    const close = monster.meleeMode;
    // Agilitet: en chance for at undvige helt, og med et våben i hånden for at parere.
    // Det, man ikke kan se, kan man hverken parere eller undvige: i ryggen hjælper kun statusser som Undvigelse.
    const avoid = this.random();
    const behind = this.isBehind(target, monster);
    const parry = behind || target.statuses.stunned ? 0 : target.character.parry + (target.state.mainHand ? target.statuses.parry : 0);
    // Skjoldet griber slaget helt (linjen Skjold).
    const block = behind || target.statuses.stunned ? 0 : target.character.block;
    const dodge = (behind || target.statuses.stunned ? 0 : target.character.dodge) + target.statuses.dodge;
    if (avoid < dodge + parry + block) {
      const k = avoid < dodge ? "dodge" : avoid < dodge + parry ? "parry" : "block";
      this.training.reacted(target);
      this.events.combat({ s: monster.id, t: target.id, a: "attack", v: 0, k, ...(close ? { m: true } : {}) });
      return;
    }
    const topples = close || !isMeleeMonster(monster.def) ? 0 : monsterStaggerChance(monster.gear.mainHand ?? "", !!monster.def.elite, behind);
    if (!this.hurtPlayer(monster, target, force, close ? { m: true } : {}, topples)) return;
    // Smitsomme monstre (zombiens pest, edderkoppens gift): et ramt angreb kan lægge en status på spilleren.
    const hit = monster.def.onHit;
    if (hit && isStatusId(hit.status) && this.random() < hit.chance) {
      this.afflict(monster, target, hit.status, hit.duration ?? STATUSES[hit.status].duration, hit.value ?? 0);
    }
  }

  /** Står `other` i ryggen på `who`? */
  private isBehind(who: PlayerEntity | MonsterEntity, other: PlayerEntity | MonsterEntity): boolean {
    return angleFrom(who.body.state, other.body.state) > BEHIND_ANGLE;
  }

  /** Et slag, der rammer: skjolde, skade, raseri og blodsug. `topples` er chancen for, at han vakler. Returnerer true, hvis spilleren blev såret og stadig lever. */
  private hurtPlayer(monster: MonsterEntity, target: PlayerEntity, factor: number, extra: Pick<CombatEvent, "m" | "h">, topples = 0): boolean {
    const close = monster.meleeMode;
    if (target.trial && !isSparring(monster) && this.training.endTrial(target)) this.events.notice(target.id, "Du bliver angrebet! Prøven er slut.");
    // Våben gør ondt: kraft fra udstyret, og et nærkampsmonster uden våben slår svagere.
    // En trængt skytte slår med hænderne (eller en kniv i den anden hånd).
    const unarmed = close ? !monster.closeWeapon : isMeleeMonster(monster.def) && !monster.gear.mainHand;
    const power = (1 + monster.power / 100) * (unarmed ? UNARMED_DAMAGE_FACTOR : 1);
    const rolled = rollAmount(monster.def.damage, power * factor * this.might(monster, target), this.random);
    const raw = Math.max(
      1,
      Math.round(rolled * (1 - armorReduction(target.character.armor)) * monster.statuses.dealt * target.statuses.taken),
    );
    // Skadeskjolde (Strømskjold, Vredens svar) slår igen, når slaget rammer.
    this.thornsStrike(target, monster);
    // Skjolde tager imod skaden først.
    // En øvelse må gøre ondt, men ikke tage livet af nogen.
    const amount = Math.min(target.statuses.absorb(raw), isSparring(monster) ? target.state.hp - 1 : Infinity);
    if (amount < raw) this.syncStatuses(target);
    if (amount === 0) {
      this.events.combat({ s: monster.id, t: target.id, a: "attack", v: raw, k: "absorb", ...extra });
      return false;
    }
    target.state.hp = Math.max(0, target.state.hp - amount);
    const kill = target.state.hp === 0;
    if (target.character.resource === "rage") {
      target.state.resource = Math.min(target.state.maxResource, target.state.resource + RAGE_PER_HIT_TAKEN);
    }
    const g = kill ? undefined : this.stagger(target, monster, topples);
    this.events.combat({ s: monster.id, t: target.id, a: "attack", v: amount, k: "damage", kill, ...extra, ...(g ? { g } : {}) });
    // Blodsug (vampyrerne): monstret helbredes for en andel af den skade, det gjorde.
    const leech = monster.def.leech;
    if (leech && monster.alive) {
      const s = monster.state;
      s.hp = Math.min(s.maxHp, s.hp + Math.round(amount * leech));
    }
    if (kill) this.killPlayer(target, monster.name);
    else {
      if (target.state.hp < target.state.maxHp * RUNE_LOW_HP) this.runes.trigger(target, "low", monster);
      this.runes.trigger(target, "struck", monster);
    }
    return !kill;
  }

  // --- Spillere ---

  addPlayer(id: string, init: PlayerInit, position: Position | null): PlayerEntity {
    // Står der nu noget (fx et nyt hus), hvor figuren blev gemt, starter den ved startpladsen.
    const saved = position && !this.blocked(position) ? position : null;
    const pos = saved ?? this.randomSpawnPosition();
    const body = new CharacterBody(this.physics, pos.x, pos.z, pos.rotY);
    // Lidt over den gemte højde (og aldrig under jorden, hvis terrænet er ændret).
    if (saved) body.setPosition(pos.x, Math.max(pos.y, this.physics.heightAt(pos.x, pos.z)) + 0.05, pos.z);
    const player = new PlayerEntity(id, init.model, body, init);
    this.playersById.set(id, player);
    this.state.players.set(id, player.state);
    return player;
  }

  /** Spillerens klient indlæser scenen: monstrene lader den være, til den er klar, handler, eller tiden er gået. */
  arrive(id: string) {
    const player = this.playersById.get(id);
    if (player) player.arrivingUntil = this.time + ARRIVAL_GRACE_S;
  }

  arrived(id: string) {
    const player = this.playersById.get(id);
    if (player) player.arrivingUntil = -Infinity;
  }

  removePlayer(id: string): PlayerEntity | undefined {
    const player = this.playersById.get(id);
    if (!player) return undefined;
    this.crafting.leave(id);
    this.playersById.delete(id);
    this.state.players.delete(id);
    for (const m of this.monstersById.values()) m.forget(id);
    for (const bags of this.loot.values()) bags.delete(id);
    player.body.dispose();
    return player;
  }

  /** Hvor spilleren skal gemmes. En død spiller gemmes, hvor den ville genopstå. */
  savePosition(player: PlayerEntity): Position {
    if (player.state.dead) {
      const { x, z } = this.campfires.spot(player) ?? respawnSpot(player.respawnPoint, this.zone.id) ?? this.zone.spawn;
      const { rotY } = this.zone.spawn;
      return { x, y: this.physics.heightAt(x, z), z, rotY };
    }
    const { x, y, z, rotY } = player.body.state;
    return { x, y, z, rotY };
  }

  receiveInput(id: string, packet: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const inputs = decodeInputPacket(packet, player.lastReceivedSeq);
    if (inputs.length === 0) return;
    player.lastReceivedSeq = inputs[inputs.length - 1]!.seq;
    if (inputs.some((i) => i.forward || i.strafe || i.jump)) this.arrived(id);
    player.queue.push(...inputs);
    if (player.queue.length > MAX_QUEUED_INPUTS) player.queue.splice(0, player.queue.length - MAX_QUEUED_INPUTS);
  }

  /**
   * Bruger en evne. Returnerer null ved succes, ellers hvorfor den blev afvist.
   * Evner med casttid starter et cast, der afsluttes (eller afbrydes) i tick().
   */
  useAbility(id: string, abilityId: unknown, targetId: unknown): AbilityRejectReason | null {
    const player = this.playersById.get(id);
    if (!player) return "unknown";
    if (!isAbilityId(abilityId)) return "unknown";
    this.arrived(id);
    if (!abilitiesOf(player.model).includes(abilityId)) return "unknown";
    const ready = this.useKnown(player, ABILITIES[abilityId], targetId);
    // Nåede åbningen at lukke, bruger knappen den almindelige evne i stedet (kæderne).
    const base = ABILITIES[abilityId].on;
    return ready === "opening" && base ? this.useKnown(player, ABILITIES[base], targetId) : ready;
  }

  private useKnown(player: PlayerEntity, ability: AbilityDef, targetId: unknown): AbilityRejectReason | null {
    const { id } = player;
    const abilityId = ability.id;
    if (player.state.dead) return "dead";
    if (player.statuses.stunned) return "stunned";
    if (player.statuses.silenced && isMagic(ability)) return "silenced";
    if (!knownAbilities(player.model, player.state.level, player.spec, player.lines).includes(abilityId)) return "level";
    if (player.cast) return "busy";
    // Et skydevåben kan ikke bruges til nærkamp: skift til en kniv, eller tag det af.
    if (isMeleeAbility(ability) && weaponOf(player.state.mainHand)?.kind === "ranged") return "weapon";
    const now = this.time + COOLDOWN_TOLERANCE;
    if (now < player.gcdUntil || now < (player.cooldowns.get(abilityId) ?? 0)) return "cooldown";
    if (player.state.resource < this.costOf(player, ability)) return "resource";
    if (ability.finisher && player.combo < 1) return "combo";

    const reason = this.checkTargets(player, ability, targetId);
    if (reason) return reason;
    // Kun når man trykker: når fjenden at komme tæt på, mens man sigter, bliver skuddet alligevel affyret.
    if (isRangedAbility(ability)) {
      const target = this.enemyTarget(player, targetId);
      if (target && this.distance(player, target) < MIN_RANGED_DISTANCE - CLOSE_TOLERANCE) return "close";
    }
    if (ability.opening && !openingMet(ability.opening, this.fight(player, ability, targetId), OPENING_SLACK)) return "opening";
    // En fremmanet ting skal kunne komme i hånden (det der sidder der, skal have plads i tasken).
    if (ability.conjure && new Inventory(player.inventory.toJSON(), player.model).conjure(ability.conjure)) return "full";

    if (ability.cast) {
      player.gcdUntil = this.time + GLOBAL_COOLDOWN;
      const seconds = ability.cast * formulaOf(player, ability).cast;
      player.cast = { ability: abilityId, targetId: typeof targetId === "string" ? targetId : "", endsAt: this.time + seconds };
      this.events.cast(id, { a: abilityId, d: seconds });
      this.events.spell?.({ s: id, a: abilityId, p: "cast", d: seconds });
      return null;
    }
    this.performAbility(player, ability, typeof targetId === "string" ? targetId : "");
    return null;
  }

  /** Kampen, som åbningerne ser den, når evnen bruges med dette mål. En fjende som mål tæller også for evner til gruppen. */
  private fight(player: PlayerEntity, ability: AbilityDef, targetId: unknown) {
    return this.training.context(player, this.enemyTarget(player, targetId), ability.target === "ally" ? this.allyTarget(player, targetId) : player);
  }

  /** Afbryder et cast (bevægelse, død eller et mål der forsvandt). */
  private cancelCast(player: PlayerEntity) {
    if (!player.cast) return;
    const a = player.cast.ability;
    player.cast = null;
    this.events.cast(player.id, { a, d: 0 });
    this.events.spell?.({ s: player.id, a, p: "stop" });
  }

  private enemyTarget(player: PlayerEntity, targetId: unknown): MonsterEntity | null {
    const m = typeof targetId === "string" ? this.monstersById.get(targetId) : undefined;
    return m && m.alive && !m.evading && this.mayHit(player, m) && (!player.trial || isSparring(m)) ? m : null;
  }

  /** NPC-vagter kan kun angribes af den, deres fraktion er fjende af, eller som de allerede kæmper med. */
  private mayHit(player: PlayerEntity, monster: MonsterEntity): boolean {
    return !monster.npcName || monster.aggro.has(player.id) || mayAttackGuard(player.standings[monster.def.faction]);
  }

  /** Dem, et angreb på et område rammer. Neutrale, der intet har gjort, går fri; dem skal man vælge selv. */
  private areaVictims(player: PlayerEntity, at: { x: number; z: number }, radius: number): MonsterEntity[] {
    return this.enemiesNear(at, radius).filter((m) => (player.trial ? isSparring(m) : this.mayHit(player, m) && (!isNeutral(m.def) || m.aggro.has(player.id))));
  }

  /**
   * En venlig spiller som mål, eller en selv hvis man intet (gyldigt) mål har.
   * Assist: har man et monster som mål, og det angriber en selv eller en makker i gruppen,
   * rammer helbredelser og støtteformularer den, monstret angriber.
   */
  private allyTarget(player: PlayerEntity, targetId: unknown): PlayerEntity {
    const id = typeof targetId === "string" ? targetId : "";
    const p = this.playersById.get(id);
    if (p && !p.state.dead) return p;
    const monster = this.monstersById.get(id);
    if (monster?.alive) {
      const victim = this.playersById.get(monster.state.target);
      if (victim && !victim.state.dead && (victim === player || this.groups.membersOf(player.id).includes(victim.id))) return victim;
    }
    return player;
  }

  /** Spilleren har valgt et mål (monster eller spiller), så makkerne kan assistere. */
  setTarget(id: string, targetId: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const t = typeof targetId === "string" ? targetId : "";
    player.state.target = t && (this.monstersById.has(t) || this.playersById.has(t)) ? t : "";
  }

  private distance(a: PlayerEntity | MonsterEntity, b: PlayerEntity | MonsterEntity): number {
    const p = a.body.state;
    const m = b.body.state;
    return Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z);
  }

  /** Fjender inden for `radius` af en position. */
  private enemiesNear(at: { x: number; z: number }, radius: number): MonsterEntity[] {
    const out: MonsterEntity[] = [];
    for (const m of this.monstersById.values()) {
      if (!m.alive || m.evading) continue;
      if (Math.hypot(m.body.state.x - at.x, m.body.state.z - at.z) <= radius) out.push(m);
    }
    return out;
  }

  /** Spillere i ens gruppe (og en selv) inden for `radius` af en selv (eller af `center`, en makker). */
  private groupNear(player: PlayerEntity, radius: number, center: PlayerEntity = player): PlayerEntity[] {
    const ids = new Set([player.id, ...this.groups.membersOf(player.id)]);
    const out: PlayerEntity[] = [];
    for (const pid of ids) {
      const p = this.playersById.get(pid);
      if (!p || p.state.dead) continue;
      if (p === center || Math.hypot(p.body.state.x - center.body.state.x, p.body.state.z - center.body.state.z) <= radius) {
        out.push(p);
      }
    }
    return out;
  }

  /** Gælder evnen fjenderne (ellers ens egen gruppe) når den rammer et område? */
  private hostileArea(ability: AbilityDef): boolean {
    // Evner på en selv eller en makker er altid venlige (Vogterens ed provokerer for makkerens skyld).
    if (ability.target === "ally" || ability.target === "self") return false;
    return ability.kind === "damage" || !!ability.taunt || !!ability.apply?.some((a) => STATUSES[a.status].harmful);
  }

  /** Tjekker mål, rækkevidde og udsyn. Ændrer intet. */
  private checkTargets(player: PlayerEntity, ability: AbilityDef, targetId: unknown): AbilityRejectReason | null {
    switch (ability.target) {
      case "self":
        return null;
      case "ally": {
        const ally = this.allyTarget(player, targetId);
        if (ally !== player && this.distance(player, ally) > ability.range + RANGE_TOLERANCE) return "range";
        return null;
      }
      case "area":
        if (this.hostileArea(ability) && this.areaVictims(player, player.body.state, ability.radius ?? 0).length === 0) return "target";
        return null;
      case "enemy": {
        const target = this.enemyTarget(player, targetId);
        if (!target) return "target";
        if (this.distance(player, target) > ability.range + RANGE_TOLERANCE) return "range";
        if (!this.hasLineOfSight(player.body.state, target.body.state)) return "sight";
        return null;
      }
    }
  }

  private costOf(player: PlayerEntity, ability: AbilityDef): number {
    return castCost(ability, player.model, player.state.level, player.skills.formulas);
  }

  /** Udfører en evne (der er tjekket): koster, virker og starter nedkøling. En omskrevet evne kan give et ekko (`echo`), som er gratis. */
  private performAbility(player: PlayerEntity, ability: AbilityDef, targetId: string, echo = 1) {
    const s = player.state;
    player.lastAbilityAt = this.time;
    const formula = formulaOf(player, ability);
    if (echo === 1) {
      s.resource -= this.costOf(player, ability);
      this.startCooldown(player, ability.id, ability.cooldown);
    }

    // Styrke (våben) eller intelligens/visdom (magi) gør evnen stærkere; buffs og statuser også.
    const attribute =
      ability.scaling === "weapon"
        ? player.character.weaponPower * player.statuses.weapon
        : ability.scaling === "spell"
          ? player.character.spellPower * player.statuses.spell
          : 1;
    // Liv heler mere, Straf mindre.
    const healBonus = ability.kind === "heal" ? player.character.healPower : 1;
    const unarmed = isMeleeAbility(ability) && !s.mainHand;
    const points = ability.finisher ? player.combo : 0;
    // En afslutning bliver stærkere med hvert kombinationspoint (1 punkt = normal, 5 = tre gange).
    const finisherFactor = ability.finisher ? 0.5 + 0.5 * points : 1;
    const hostile = this.hostileArea(ability);
    const power =
      levelPowerMultiplier(s.level) *
      (1 + player.stats.power / 100) *
      attribute *
      healBonus *
      formula.power *
      echo *
      (unarmed ? UNARMED_DAMAGE_FACTOR : 1) *
      (ability.kind === "damage" ? player.statuses.dealt : 1);
    // En linje, der ikke er trænet til bunds, slår mere ujævnt.
    const rank = rankOf(ability, player.lines.ranks);
    const floor = rank === null ? 1 : trainingFloor(rank, s.level);
    const practice = () => (floor < 1 ? floor + (1 - floor) * this.random() : 1);
    const roll = (range: readonly [number, number], factor = 1) => rollAmount(range, power * factor * practice(), this.random);
    if (ability.finisher) {
      player.combo = 0;
      s.combo = 0;
    }
    const threatFactor = ability.threat ?? 1;
    let struck: MonsterEntity | null = null;
    let felled: MonsterEntity | null = null;
    // Dem evnen ramte, til effekterne hos klienterne.
    let hit: string[] = [];
    // Kampen, som den var, før slaget flyttede eller sårede nogen: åbningerne og gåderne ser på den.
    const aim = ability.target === "enemy" ? this.enemyTarget(player, targetId) : null;
    const before = { ...this.fight(player, ability, targetId), distance: aim ? this.distance(player, aim) : 0 };
    if (echo === 1) this.training.used(player, ability, before);
    if (ability.opening?.some((o) => o.kind === "reaction")) player.reactedAt = -Infinity;
    if (ability.move) this.moveByAbility(player, ability.move, ability.target === "enemy" ? this.enemyTarget(player, targetId) : null);
    if (ability.vanish) this.vanish(player);

    if (hostile) {
      player.lastCombatAt = this.time;
      const primary = ability.target === "enemy" ? this.enemyTarget(player, targetId) : null;
      let victims: MonsterEntity[] = [];
      if (ability.target === "area") victims = this.areaVictims(player, player.body.state, ability.radius ?? 0);
      else if (primary) {
        victims = ability.radius ? this.areaVictims(player, primary.body.state, ability.radius) : [primary];
        if (!victims.includes(primary)) victims.unshift(primary);
      }
      hit = victims.map((v) => v.id);
      let dealt = 0;
      for (const victim of victims) {
        if (!victim.alive) continue;
        if (ability.power[1] > 0) {
          const low = ability.execute && victim.state.hp < victim.state.maxHp * ability.execute.below;
          const rolled = roll(ability.power, finisherFactor * (low ? ability.execute!.factor : 1) * (1 + (ability.perVenom ?? 0) * victim.statuses.venoms));
          const burst = ability.burst ? Math.round(victim.statuses.drainVenom(this.time) * ability.burst) : 0;
          const amount = burst + Math.max(1, Math.round(rolled * (1 - armorReduction(victim.stats.armor)) * victim.statuses.taken * outmatched(victim.def, s.level)));
          dealt += amount;
          if (victim === aim) this.training.struck(player, ability, victim, before, before.distance);
          const killed = this.wound(victim, player.id, amount, amount * threatFactor);
          const g = !killed && isMeleeBlow(ability) ? this.stagger(victim, player, staggerChance(s.mainHand, ability, this.isBehind(victim, player))) : undefined;
          this.events.combat({ s: player.id, t: victim.id, a: ability.id, v: amount, k: "damage", kill: killed, ...(g ? { g } : {}) });
          struck = victim;
          if (killed) {
            felled = victim;
            this.rewardKill(victim);
            continue;
          }
        } else {
          victim.engage(player.id, 10 * threatFactor);
        }
        if (ability.interrupt) this.interruptHeavy(victim, player);
        if (ability.taunt) victim.taunt(player.id, this.time + ability.taunt);
        for (const app of ability.apply ?? []) {
          if (app.to === "target") this.applyStatus(player, victim, ability, app, roll, points);
        }
      }
      if (ability.apply?.some((a) => STATUSES[a.status].venom)) this.training.poisoned(player);
      if (dealt > 0 && ability.lifesteal) this.healPlayer(player, player, Math.round(dealt * ability.lifesteal), ability.id, 0);
      // Opbygning af raseri og kombinationspoint, når noget blev ramt.
      if (victims.length > 0) {
        if (ability.gain && player.character.resource === "rage") s.resource = Math.min(s.maxResource, s.resource + ability.gain);
        if (ability.combo) this.addCombo(player, ability.combo);
        if (ability.refund && echo === 1) s.resource = Math.min(s.maxResource, s.resource + roll(ability.refund));
      }
    }

    // Venlige virkninger: helbredelse og buffs.
    if (!hostile) {
      let allies: PlayerEntity[];
      if (ability.target === "self") allies = [player];
      else if (ability.target === "ally") {
        const ally = this.allyTarget(player, targetId);
        // Med en radius rammer den også gruppen omkring makkeren (Lysets kæde).
        allies = ability.radius ? this.groupNear(player, ability.radius, ally) : [ally];
        if (!allies.includes(ally)) allies.unshift(ally);
        // Vogterens ed: fjender, der angriber makkeren, skal angribe en selv.
        if (ability.taunt && ally !== player) {
          for (const m of this.monstersById.values()) {
            if (m.alive && m.state.target === ally.id) m.taunt(player.id, this.time + ability.taunt);
          }
        }
      } else allies = this.groupNear(player, ability.radius ?? 0);
      hit = allies.map((a) => a.id);
      for (const ally of allies) {
        if (ability.kind === "heal" && ability.power[1] > 0) {
          const amount = roll(ability.power);
          this.healPlayer(player, ally, amount, ability.id, threatFactor);
          if (ability.selfHeal && ally !== player) this.healPlayer(player, player, Math.round(amount * ability.selfHeal), ability.id, threatFactor);
        }
        if (ability.cleanse) {
          for (const st of ally.statuses.list()) if (STATUSES[st.id].harmful) ally.statuses.remove(st.id);
          this.syncStatuses(ally);
        }
        if (ability.restore && ally.character.resource !== "rage") {
          const s2 = ally.state;
          s2.resource = Math.min(s2.maxResource, s2.resource + roll(ability.restore));
        }
        for (const app of ability.apply ?? []) {
          if (app.to === "target" && ability.target === "ally") this.applyStatus(player, ally, ability, app, roll, points);
          else if (app.to === "group") this.applyStatus(player, ally, ability, app, roll, points);
        }
      }
      if (ability.toggle && player.statuses.has(ability.toggle)) {
        player.statuses.remove(ability.toggle);
        this.syncStatuses(player);
      } else {
        for (const app of ability.apply ?? []) {
          if (app.to === "self") this.applyStatus(player, player, ability, app, roll, points);
        }
      }
      if (ability.track) this.sayTracks(player, readTracks(player, this.monstersById.values(), this.time));
      if (ability.conjure && !player.inventory.conjure(ability.conjure)) {
        player.applyEquipment();
        this.events.inventory(player.id);
      }
    } else {
      for (const app of ability.apply ?? []) {
        if (app.to === "self") this.applyStatus(player, player, ability, app, roll, points);
        else if (app.to === "group") for (const ally of this.groupNear(player, 30)) this.applyStatus(player, ally, ability, app, roll, points);
      }
    }
    if (hostile && ability.kind === "damage") this.abilityTakesSwing(player, ability, targetId);
    this.events.spell?.({ s: player.id, a: ability.id, p: "fire", t: hit });
    if (echo !== 1) return;
    this.runes.cast(player, player.skills.formulas?.[ability.id]);
    if (felled) this.runes.trigger(player, "kill", felled);
    if (struck) this.runes.trigger(player, "hit", struck);
    this.runes.trigger(player, "cast", struck);
    // Ekkoet gentager kun skade og helbredelse; en afslutning har brugt sine point.
    if (formula.echo && ability.power[1] > 0 && !ability.move && !ability.finisher && this.random() < formula.echo && !this.checkTargets(player, ability, targetId)) this.performAbility(player, ability, targetId, 0.5);
  }

  /** Linjerne fra sporingen i chatten, og færdigheden til klienten. */
  private sayTracks(player: PlayerEntity, lines: string[]) {
    for (const line of lines) this.events.chat([player.id], line, "skill");
    this.events.skills?.(player.id);
  }

  /**
   * En evne på en fjende tager auto-angrebets plads: næste automatiske slag venter et helt våbenslag
   * (auto-angrebet kommer kun, når der ikke er valgt en anden lovlig evne). En nærkampsevne slår også auto-angreb til.
   */
  private abilityTakesSwing(player: PlayerEntity, ability: AbilityDef, targetId: string) {
    const weapon = this.autoWeapon(player);
    if (!weapon) return;
    player.nextSwingAt = Math.max(player.nextSwingAt, this.time + weapon.speed * player.statuses.haste);
    if (isMeleeAbility(ability) && ability.target === "enemy" && !player.state.auto) {
      const target = this.enemyTarget(player, targetId);
      if (target) player.state.auto = target.id;
    }
  }

  /**
   * Slår auto-angreb til mod et mål (`targetId`), eller fra (tomt mål). Returnerer null ved succes,
   * ellers hvorfor det ikke kan.
   */
  setAutoAttack(id: string, targetId: unknown): AbilityRejectReason | null {
    const player = this.playersById.get(id);
    if (!player) return "unknown";
    if (typeof targetId !== "string" || targetId === "") {
      player.state.auto = "";
      return null;
    }
    if (player.state.dead) return "dead";
    const target = this.enemyTarget(player, targetId);
    if (!target) return "target";
    this.arrived(id);
    if (!this.autoWeapon(player)) return "weapon";
    player.state.auto = target.id;
    return null;
  }

  /** Auto-angrebet: slår eller skyder med våbnet, når slaget er klar, målet er inden for rækkevidde og intet andet er i gang. */
  private tickAutoAttack(player: PlayerEntity) {
    const s = player.state;
    if (!s.auto) return;
    const target = this.enemyTarget(player, s.auto);
    const weapon = this.autoWeapon(player);
    if (s.dead || !target || !weapon) {
      s.auto = "";
      return;
    }
    // Et nyt våben skal svinges op, før det slår første gang.
    if (player.swingWeapon !== s.mainHand) {
      player.swingWeapon = s.mainHand;
      player.nextSwingAt = Math.max(player.nextSwingAt, this.time + weapon.speed * 0.5);
    }
    if (player.cast || player.statuses.stunned || this.time < player.nextSwingAt) return;

    const distance = this.distance(player, target);
    if (weapon.kind === "ranged") {
      if (distance < MIN_RANGED_DISTANCE) return this.autoNotice(player, "For tæt på til at skyde.");
      if (distance > weapon.reach + AUTO_RANGE_TOLERANCE) return;
      if (!this.hasLineOfSight(player.body.state, target.body.state)) return;
    } else if (distance > weapon.reach + AUTO_RANGE_TOLERANCE) {
      return;
    }

    player.nextSwingAt = this.time + weapon.speed * player.statuses.haste;
    player.lastCombatAt = this.time;
    const unarmed = !s.mainHand;
    const power =
      levelPowerMultiplier(s.level) * (1 + player.stats.power / 100) * player.character.weaponPower * player.statuses.weapon * (unarmed ? UNARMED_DAMAGE_FACTOR : 1) * player.statuses.dealt;
    const rolled = rollAmount(autoAttackDamage(weapon), power, this.random);
    const amount = Math.max(1, Math.round(rolled * (1 - armorReduction(target.stats.armor)) * target.statuses.taken * outmatched(target.def, player.state.level)));
    const killed = this.wound(target, player.id, amount);
    const g = !killed && weapon.kind !== "ranged" ? this.stagger(target, player, staggerChance(s.mainHand, null, this.isBehind(target, player))) : undefined;
    this.events.combat({ s: player.id, t: target.id, a: "auto", v: amount, k: "damage", kill: killed, ...(g ? { g } : {}) });
    if (player.character.resource === "rage") s.resource = Math.min(s.maxResource, s.resource + AUTO_RAGE_GAIN);
    if (killed) {
      this.rewardKill(target);
      this.runes.trigger(player, "kill", target);
    }
    this.runes.trigger(player, "hit", target);
    if (!killed) this.offhandSwing(player, target, power);
  }

  /** Våbnet, der slår af sig selv. Staven gør det kun hos den, der har trænet den. */
  private autoWeapon(player: PlayerEntity) {
    return autoWeapon(player.state.mainHand, player.lines.ranks.staff > 0);
  }

  /** Linjerne Klinger og To økser: våbnet i venstre hånd slår af og til med, med halv kraft. */
  private offhandSwing(player: PlayerEntity, target: MonsterEntity, power: number) {
    const rank = offhandRank(player.lines.ranks);
    const weapon = player.state.mainHand ? weaponOf(player.state.offHand) : undefined;
    if (rank < 1 || weapon?.kind !== "melee" || !target.alive || weaponOf(player.state.mainHand)?.kind !== "melee") return;
    if (!player.statuses.offhand && this.random() >= offhandChance(rank)) return;
    const rolled = rollAmount(autoAttackDamage(weapon), power * OFFHAND_DAMAGE, this.random);
    const amount = Math.max(1, Math.round(rolled * (1 - armorReduction(target.stats.armor)) * target.statuses.taken * outmatched(target.def, player.state.level)));
    const killed = this.wound(target, player.id, amount);
    this.events.combat({ s: player.id, t: target.id, a: "auto", v: amount, k: "damage", kill: killed, o: true });
    if (!killed) return;
    this.rewardKill(target);
    this.runes.trigger(player, "kill", target);
  }

  /** En besked om auto-angrebet, højst hvert tredje sekund. */
  private autoNotice(player: PlayerEntity, text: string) {
    if (this.time < player.autoNoticeAt) return;
    player.autoNoticeAt = this.time + 3;
    this.events.notice(player.id, text);
  }

  private addCombo(player: PlayerEntity, n: number) {
    player.combo = Math.min(MAX_COMBO_POINTS, player.combo + n);
    player.comboUntil = this.time + COMBO_DECAY_SECONDS;
    player.state.combo = player.combo;
  }

  /** En spillers skade på et monster. En boss får først liv efter, hvor mange der er om den. Returnerer true, hvis den dræbte. */
  private wound(monster: MonsterEntity, playerId: string, amount: number, aggro = amount): boolean {
    if (monster.alive && !monster.fought.has(playerId)) {
      monster.fought.add(playerId);
      this.fitCrowd(monster);
    }
    return monster.takeDamage(amount, playerId, this.time, aggro);
  }

  /** Tilpasser en boss' liv til dem, der kæmper mod den og er i nærheden (6.170). En, der er alt for lav til den, tæller ikke. */
  private fitCrowd(monster: MonsterEntity) {
    if (!isBoss(monster.def) || monster.npcName) return;
    let n = 0;
    for (const id of monster.fought) {
      const p = this.playersById.get(id);
      if (p?.alive && !isTrivialKill(p.state.level, monster.def.level) && this.near(p, monster.body.state, GROUP_SHARE_RANGE)) n++;
    }
    monster.scaleTo(n);
  }

  private near(player: PlayerEntity, at: { x: number; z: number }, range: number): boolean {
    return Math.hypot(player.body.state.x - at.x, player.body.state.z - at.z) <= range;
  }

  private nextCrowdAt = 0;

  /** Går nogen fra en boss, eller dør de, følger dens liv med ned (én gang i sekundet). */
  private updateCrowds() {
    if (this.time < this.nextCrowdAt) return;
    this.nextCrowdAt = this.time + 1;
    for (const m of this.monstersById.values()) if (m.fought.size > 0 || m.crowd > 1) this.fitCrowd(m);
  }

  /** Lægger en statuseffekt på en spiller eller et monster. */
  /** Et skadeskjold giver skade tilbage til monstret, der slog (lagt af spilleren `source`). */
  private thornsStrike(target: PlayerEntity, monster: MonsterEntity) {
    const thorns = target.statuses.thorns;
    if (!thorns || !monster.alive) return;
    const amount = Math.max(1, Math.round(thorns.value * (1 - armorReduction(monster.stats.armor)) * monster.statuses.taken * outmatched(monster.def, target.state.level)));
    const source = this.playersById.get(thorns.source) ? thorns.source : target.id;
    const killed = this.wound(monster, source, amount);
    this.events.combat({ s: source, t: monster.id, a: thorns.id, v: amount, k: "damage", kill: killed });
    if (killed) this.rewardKill(monster);
  }

  /** Fjenderne glemmer spilleren: vreden nulstilles, og provokationen ophører (Forsvind). */
  private vanish(player: PlayerEntity) {
    for (const m of this.monstersById.values()) if (m.alive) m.loseAggro(player.id);
    player.state.auto = "";
  }

  /**
   * Flytter spilleren med en evne: ind foran eller om bag målet, baglæns eller fremad.
   * Stopper foran vægge og huse (stråle mod det statiske), og står altid på jorden.
   */
  private moveByAbility(player: PlayerEntity, move: NonNullable<AbilityDef["move"]>, target: MonsterEntity | null) {
    const b = player.body.state;
    let dir: { x: number; z: number };
    let dist: number;
    let faceTarget = false;
    if (move === "leap" || move === "behind") {
      if (!target) return;
      const t = target.body.state;
      const dx = t.x - b.x;
      const dz = t.z - b.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.01) return;
      dir = { x: dx / len, z: dz / len };
      // Foran målet (1,5 m før) eller om bag det (1,5 m efter).
      dist = move === "leap" ? Math.max(0, len - 1.5) : len + 1.5;
      faceTarget = true;
    } else {
      const forward = { x: Math.sin(b.rotY), z: Math.cos(b.rotY) };
      dir = move === "back" ? { x: -forward.x, z: -forward.z } : forward;
      dist = MOVE_DISTANCE[move];
    }
    if (dist <= 0) return;
    // Strålen går fra brysthøjde til brysthøjde over landingsstedet, så en skråning ikke stopper den.
    const origin = { x: b.x, y: b.y + 1, z: b.z };
    const endY = this.physics.heightAt(b.x + dir.x * dist, b.z + dir.z * dist) + 1;
    const ray = { x: dir.x * dist, y: endY - origin.y, z: dir.z * dist };
    const len = Math.hypot(ray.x, ray.y, ray.z);
    const hit = this.physics.castRayStatic(origin, { x: ray.x / len, y: ray.y / len, z: ray.z / len }, len);
    if (hit !== null) dist = Math.max(0, dist * (hit / len) - 0.6);
    if (dist <= 0.05) return;
    const x = b.x + dir.x * dist;
    const z = b.z + dir.z * dist;
    player.body.setPosition(x, this.physics.heightAt(x, z) + 0.05, z);
    const rotY = faceTarget && target ? Math.atan2(target.body.state.x - x, target.body.state.z - z) : player.body.state.rotY;
    player.body.applyState({ ...player.body.state, rotY, vx: 0, vy: 0, vz: 0 });
    player.syncFromBody();
  }

  private applyStatus(
    caster: PlayerEntity,
    to: PlayerEntity | MonsterEntity,
    ability: AbilityDef,
    app: StatusApplication,
    roll: (range: readonly [number, number], factor?: number) => number,
    points: number,
  ) {
    const def = STATUSES[app.status];
    if (to instanceof MonsterEntity && (def.stun || def.silence || def.fear || def.breaksOnDamage)) this.interruptHeavy(to, caster);
    // Elitefjender (kaptajner, konger, fyrster) kan ikke hypnotiseres, skræmmes, rodfæstes eller fastfryses.
    if (to instanceof MonsterEntity && to.def.elite && (def.fear || def.root || def.breaksOnDamage || app.status === "frozen")) {
      this.events.combat({ s: caster.id, t: to.id, a: app.status, v: 0, k: "resist" });
      to.engage(caster.id, 5 * (ability.threat ?? 1));
      return;
    }
    const { ranks } = caster.lines;
    const bonus = def.venom ? venomBonus(ranks.venom) : def.mark === "bleed" ? bleedBonus(ranks.wild) : def.absorb ? wardBonus(ranks.ward) : 1;
    const magnitude = def.tick || def.absorb || def.thorns ? roll(ability.statusPower ?? [0, 0], (ability.finisher ? points : 1) * bonus) : 0;
    const duration = (app.duration ?? def.duration) + (app.durationPerPoint ?? 0) * points;
    to.statuses.apply(app.status, this.time, caster.id, magnitude, duration);
    if (def.stun) this.steadyAfter(to, duration);
    if (to instanceof MonsterEntity) {
      // Efter en bedøvelse står fjenden dårligt et øjeblik: det kan stilarterne bygge videre på.
      if (def.mark === "daze" && def.stun) to.statuses.apply("off_balance", this.time, caster.id, 0, duration + STATUSES.off_balance.duration);
      to.engage(caster.id, 5 * (ability.threat ?? 1));
    }
    this.syncStatuses(to);
  }

  /** Helbreder `target` for højst `amount`; engagerede monstre bliver vrede på helbrederen. */
  private healPlayer(healer: PlayerEntity, target: PlayerEntity, amount: number, abilityId: AbilityDef["id"] | StatusId | "rune", threat: number) {
    const s = target.state;
    const healed = Math.min(amount, s.maxHp - s.hp);
    s.hp += healed;
    this.events.combat({ s: healer.id, t: target.id, a: abilityId, v: healed, k: "heal" });
    if (healed > 0 && threat > 0) {
      for (const m of this.monstersById.values()) {
        if (m.alive && m.aggro.has(target.id)) m.engage(healer.id, healed * 0.5 * threat);
      }
    }
  }

  private syncStatuses(entity: PlayerEntity | MonsterEntity) {
    const text = entity.statuses.encode(this.time);
    if (entity.state.statuses !== text) entity.state.statuses = text;
  }

  /** Avancerer casts, statuseffekter og kombinationspoint ét simuleringstrin. */
  private tickEffects() {
    for (const player of this.playersById.values()) {
      if (player.state.dead) continue;
      if (player.cast && this.time >= player.cast.endsAt) {
        const { ability, targetId } = player.cast;
        const def = ABILITIES[ability];
        player.cast = null;
        this.events.cast(player.id, { a: ability, d: 0 });
        // Målet og ressourcen tjekkes igen, når formularen er færdig.
        if (player.state.resource >= this.costOf(player, def) && !this.checkTargets(player, def, targetId)) {
          this.performAbility(player, def, targetId);
        } else {
          this.events.spell?.({ s: player.id, a: ability, p: "stop" });
          this.events.notice(player.id, "Formularen mislykkedes.");
        }
      }
      if (player.combo > 0 && this.time >= player.comboUntil) {
        player.combo = 0;
        player.state.combo = 0;
      }
      if (player.statuses.size > 0 || player.state.statuses) {
        player.statuses.expire(this.time);
        for (const tick of player.statuses.dueTicks(this.time)) {
          if (STATUSES[tick.id].tick?.kind === "heal") {
            const healed = Math.min(tick.value, player.state.maxHp - player.state.hp);
            player.state.hp += healed;
            const healer = this.playersById.get(tick.source) ?? player;
            this.events.combat({ s: tick.source, t: player.id, a: tick.id, v: healed, k: "heal" });
            if (healed > 0) {
              for (const m of this.monstersById.values()) {
                if (m.alive && m.aggro.has(player.id)) m.engage(healer.id, healed * 0.25);
              }
            }
          } else if (STATUSES[tick.id].tick?.kind === "damage" && tick.value > 0 && player.state.hp > 0) {
            // Blødning og gift fra monstre (onHit.value): skade over tid, der ikke dæmpes af rustning.
            const dealt = Math.min(Math.round(tick.value), player.state.hp);
            player.state.hp -= dealt;
            const kill = player.state.hp === 0;
            this.events.combat({ s: tick.source, t: player.id, a: tick.id, v: dealt, k: "damage", kill });
            if (kill) {
              this.killPlayer(player, this.monstersById.get(tick.source)?.def.name ?? STATUSES[tick.id].name);
              break;
            }
          }
        }
        this.syncStatuses(player);
      }
    }
    for (const monster of this.monstersById.values()) {
      if (!monster.alive) continue;
      if (monster.statuses.size === 0 && !monster.state.statuses) continue;
      monster.statuses.expire(this.time);
      for (const tick of monster.statuses.dueTicks(this.time)) {
        if (!monster.alive || STATUSES[tick.id].tick?.kind !== "damage") continue;
        const level = this.playersById.get(tick.source)?.state.level ?? monster.state.level;
        const amount = Math.max(1, Math.round(tick.value * (1 - armorReduction(monster.stats.armor) * 0.5) * outmatched(monster.def, level)));
        const killed = this.wound(monster, tick.source, amount, amount * 0.5);
        this.events.combat({ s: tick.source, t: monster.id, a: tick.id, v: amount, k: "damage", kill: killed });
        if (killed) this.rewardKill(monster);
      }
      if (monster.alive) this.syncStatuses(monster);
    }
  }

  // --- Taske og bytte ---

  /** Udfører en handling i tasken. Afviste handlinger giver spilleren en besked. */
  inventoryAction(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const problem = this.applyInventoryAction(player, payload as Partial<InventoryAction> | null);
    if (problem) this.events.notice(id, problem);
    // Klienten får altid den rigtige taske tilbage, også når noget blev afvist.
    this.events.inventory(id);
  }

  private applyInventoryAction(player: PlayerEntity, action: Partial<InventoryAction> | null): string | null {
    const inv = player.inventory;
    const text = (p: keyof typeof INVENTORY_PROBLEM_TEXT | null) => (p ? INVENTORY_PROBLEM_TEXT[p] : null);
    switch (action?.op) {
      case "equip": {
        if (!inv.validIndex(action.i)) return text("invalid");
        if (player.state.dead) return "Du er død.";
        const target = EQUIP_SLOTS.find((s) => s === action.slot);
        const problem = inv.equip(action.i, player.state.level, target);
        if (!problem) player.applyEquipment();
        return text(problem);
      }
      case "unequip": {
        const slot = action.slot as EquipSlot;
        if (!Object.hasOwn(inv.equipment, slot)) return text("invalid");
        if (player.state.dead) return "Du er død.";
        const problem = inv.unequip(slot, inv.validIndex(action.to) ? action.to : undefined);
        if (!problem) player.applyEquipment();
        return text(problem);
      }
      case "move":
        return text(inv.move(action.from as number, action.to as number));
      case "use":
        if (!inv.validIndex(action.i)) return text("invalid");
        return this.useItem(player, action.i);
      case "unbag":
        return text(Number.isInteger(action.n) ? inv.unmountBag(action.n as number) : "invalid");
      case "destroy":
        if (!inv.validIndex(action.i) || !inv.take(action.i, Infinity)) return text("invalid");
        return null;
      default:
        return text("invalid");
    }
  }

  private useItem(player: PlayerEntity, index: number): string | null {
    const stack = player.inventory.bag[index];
    const def = stack ? ITEMS[stack.id] : undefined;
    if (!def) return INVENTORY_PROBLEM_TEXT.invalid;
    if (def.kind === "equipment") {
      const problem = player.inventory.equip(index, player.state.level);
      if (!problem) player.applyEquipment();
      return problem ? INVENTORY_PROBLEM_TEXT[problem] : null;
    }
    if (def.kind === "bag") {
      const problem = player.inventory.mountBag(index);
      return problem ? INVENTORY_PROBLEM_TEXT[problem] : null;
    }
    if (def.kind === "consumable" && def.torchFuel) {
      if (!isTorch(player.inventory.equipment.offHand)) return "Tag en fakkel i venstre hånd først.";
      if (ITEMS[player.inventory.equipment.offHand!]!.conjured) return "Den fremmanede fakkel brænder af magi, ikke af beg.";
      if (!player.inventory.fuelTorch(def.torchFuel)) return "Faklen kan ikke tage mere beg.";
      player.inventory.take(index, 1);
      return null;
    }
    if (def.kind === "consumable" && def.firewood) return this.campfires.useWood(player);
    if (def.kind !== "consumable" || !(def.heal || def.restore || def.tonic)) return "Den kan ikke bruges.";
    if (player.state.dead) return "Du er død.";
    const quality = stack!.made?.q ?? 1;
    if (def.tonic) return this.consume(player, index, def, quality);
    if (this.time + COOLDOWN_TOLERANCE < player.potionReadyAt) return "Ikke klar endnu.";
    const s = player.state;
    if (def.restore) {
      if (player.character.resource === "rage") return "Raseri kan man ikke drikke sig til.";
      if (s.resource >= s.maxResource) return player.character.resource === "mana" ? "Du har allerede fuld mana." : "Du har allerede fuld energi.";
      player.inventory.take(index, 1);
      player.potionReadyAt = this.time + POTION_COOLDOWN;
      s.resource = Math.min(s.maxResource, s.resource + Math.round(s.maxResource * def.restore * TONIC_QUALITY[quality]));
      return null;
    }
    if (s.hp >= s.maxHp) return "Du har allerede fuldt liv.";
    player.inventory.take(index, 1);
    player.potionReadyAt = this.time + POTION_COOLDOWN;
    const healed = Math.min(Math.round(def.heal! * (def.crafted ? TONIC_QUALITY[quality] : 1)), s.maxHp - s.hp);
    s.hp += healed;
    this.events.combat({ s: player.id, t: player.id, a: "item", v: healed, k: "heal" });
    return null;
  }

  /** Mad og bryg, der virker et stykke tid (6.163). Mad skal der være ro til. */
  private consume(player: PlayerEntity, index: number, def: ItemDef, q: MadeQuality): string | null {
    const { slot, minutes } = def.tonic!;
    if (slot === "food" && this.time - player.lastCombatAt < OUT_OF_COMBAT_SECONDS) return "Man kan ikke spise midt i en kamp.";
    player.inventory.take(index, 1);
    (player.skills.tonics ??= {})[slot] = { id: def.id, q, until: Date.now() + minutes * 60_000 };
    player.applyEquipment();
    this.events.skills?.(player.id);
    return null;
  }

  /** Mad og bryg holder op med at virke. */
  private tickTonics(player: PlayerEntity) {
    const { tonics } = player.skills;
    if (!tonics) return;
    const now = Date.now();
    let over = false;
    for (const slot of TONIC_SLOTS) {
      const t = tonics[slot];
      if (!t || t.until > now) continue;
      delete tonics[slot];
      over = true;
      this.events.notice(player.id, `${ITEMS[t.id]!.name} virker ikke længere.`);
    }
    if (!over) return;
    player.applyEquipment();
    this.events.skills?.(player.id);
  }

  /** Sekunder til spilleren kan drikke igen. */
  potionCooldown(id: string): number {
    const player = this.playersById.get(id);
    return player ? Math.max(0, player.potionReadyAt - this.time) : 0;
  }

  /** Samler alt bytte op fra et lig. Det der ikke er plads til, bliver liggende. */
  takeLoot(id: string, monsterId: unknown) {
    const player = this.playersById.get(id);
    if (!player || typeof monsterId !== "string") return;
    const bag = this.loot.get(monsterId)?.get(id);
    const corpse = this.monstersById.get(monsterId);
    if (!bag || !corpse) return this.events.notice(id, "Der er intet at samle op.");
    if (player.state.dead) return this.events.notice(id, "Du er død.");
    const p = player.body.state;
    const m = corpse.body.state;
    if (Math.hypot(m.x - p.x, m.y - p.y, m.z - p.z) > LOOT_RANGE + RANGE_TOLERANCE) {
      return this.events.notice(id, "For langt væk.");
    }

    const received: Received = { copper: bag.copper, items: [] };
    player.inventory.addCopper(bag.copper);
    bag.copper = 0;
    const left: ItemStack[] = [];
    for (const stack of bag.items) {
      const rest = player.inventory.add(stack.id, stack.n);
      if (rest < stack.n) received.items.push({ id: stack.id, n: stack.n - rest });
      if (rest > 0) left.push({ id: stack.id, n: rest });
    }
    bag.items = left;
    // Udstyr der er samlet op, forsvinder fra liget.
    for (const slot of GEAR_SLOTS) {
      const id = corpse.state[slot];
      if (id && received.items.some((r) => r.id === id) && !left.some((l) => l.id === id)) corpse.state[slot] = "";
    }
    if (left.length === 0) {
      this.loot.get(monsterId)!.delete(id);
      this.events.loot(id, { m: monsterId, available: false });
    } else {
      this.events.notice(id, INVENTORY_PROBLEM_TEXT.full);
    }
    if (received.copper > 0 || received.items.length > 0) {
      this.events.received(id, received);
      this.events.inventory(id);
    }
  }

  // --- NPC'er: quests og handel ---

  /** Det spilleren har nået: niveau, afleverede quests og nøgler (bruges til alle krav). */
  private progressOf(player: PlayerEntity): Progress {
    return {
      level: player.state.level,
      questDone: (q) => player.quests.done.has(q),
      hasKey: (k) => player.inventory.hasKey(k),
      standing: (f) => player.standings[f],
    };
  }

  /** Åbn eller luk en dør. */
  useDoor(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player || player.state.dead) return;
    const { text } = this.doors.use((payload as { door?: unknown } | null)?.door, player.body.state, (k) => player.inventory.hasKey(k), this.time, RANGE_TOLERANCE);
    if (text) this.events.notice(id, text);
  }

  /** Gå gennem en port: kravene tjekkes, og spilleren flyttes (nøglen bruges ikke op). */
  useGate(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player || player.state.dead) return;
    const gateId = (payload as { gate?: unknown } | null)?.gate;
    const gate = typeof gateId === "string" && Object.hasOwn(GATES, gateId) ? GATES[gateId] : undefined;
    if (!gate || gateZone(gate) !== this.zone.id) return this.events.notice(id, "Det kan du ikke.");
    if (!gateInRange(gate, player.body.state, RANGE_TOLERANCE)) return this.events.notice(id, "Du er for langt fra porten.");
    const missing = unmet(gate.requires, this.progressOf(player));
    if (missing.length > 0) {
      const why = `Kræver: ${describeRequirements(missing)}.`;
      return this.events.notice(id, gate.locked ? `${gate.locked} ${why}` : why);
    }
    const toZone = gate.toZone ?? this.zone.id;
    if (toZone !== this.zone.id) {
      // En anden zone er et andet rum: figuren gemmes dér, og klienten går ind i det.
      if (player.transferring) return;
      this.crafting.leave(id);
      player.transferring = true;
      return this.events.transfer(id, toZone, {
        x: gate.toX,
        y: ZONES[toZone].height(gate.toX, gate.toZ),
        z: gate.toZ,
        rotY: gate.toRotY,
      });
    }
    player.body.setPosition(gate.toX, this.physics.heightAt(gate.toX, gate.toZ) + 0.05, gate.toZ);
    player.body.applyState({ ...player.body.state, rotY: gate.toRotY, vy: 0, vx: 0, vz: 0 });
    player.syncFromBody();
  }

  /**
   * Flytter en administrator til et punkt i zonen (/gå x z) og returnerer beskeden til chatten. Står der noget
   * (et hus, et træ, en mur), eller er skrænten for stejl, bruges den nærmeste frie plads.
   */
  teleport(id: string, x: number, z: number): string {
    const player = this.playersById.get(id);
    if (!player || player.transferring) return "Du kan ikke teleportere lige nu.";
    if (player.state.dead) return "Du kan ikke teleportere, mens du er død.";
    const limit = this.zone.size / 2 - TELEPORT_MARGIN;
    if (!(Math.abs(x) <= limit && Math.abs(z) <= limit)) return `Punktet ligger uden for ${this.zone.name}. x og z går fra ${-limit} til ${limit}.`;
    const to = this.freeSpotNear(x, z, limit);
    if (!to) return `Der er ingen fri plads i nærheden af x ${x}, z ${z}.`;
    this.cancelCast(player);
    player.body.setPosition(to.x, to.y + 0.05, to.z);
    player.syncFromBody();
    const where = `x ${Math.round(to.x)}, z ${Math.round(to.z)}`;
    return to.x === x && to.z === z ? `Teleporteret til ${where}.` : `Der er ikke plads på x ${x}, z ${z}, så du er teleporteret til ${where}.`;
  }

  /** Punktet selv eller det nærmeste frie i ringe udad. Over dybt vand er højden dér, hvor en svømmer ligger. */
  private freeSpotNear(x: number, z: number, limit: number): { x: number; y: number; z: number } | null {
    for (let r = 0; r <= TELEPORT_SEARCH; r++) {
      const n = r === 0 ? 1 : Math.ceil(2 * Math.PI * r);
      for (let i = 0; i < n; i++) {
        const angle = (i / n) * Math.PI * 2;
        const px = x + Math.cos(angle) * r;
        const pz = z + Math.sin(angle) * r;
        if (Math.abs(px) > limit || Math.abs(pz) > limit) continue;
        const surface = this.zone.water?.(px, pz) ?? -Infinity;
        const y = Math.max(this.physics.heightAt(px, pz), surface - CHARACTER.swimDepth);
        if (!this.blocked({ x: px, y, z: pz, rotY: 0 })) return { x: px, y, z: pz };
      }
    }
    return null;
  }

  /** NPC'en, hvis spilleren lever og står tæt nok på den; ellers en besked. */
  private npcInReach(player: PlayerEntity, npcId: unknown): NpcDef | string {
    if (!isNpcId(npcId) || !this.zone.npcs) return "Det kan du ikke.";
    if (player.state.dead) return "Du er død.";
    const npc = NPCS[npcId]!;
    if (npcZone(npc) !== this.zone.id) return "Det kan du ikke.";
    const progress = this.progressOf(player);
    if (!npcAvailable(npc, progress)) return "Det kan du ikke.";
    if (!npcWilling(npc, progress)) return `${npc.name} vil ikke tale med dig. Din anseelse hos ${FACTIONS[npcFaction(npc)].name} er for dårlig.`;
    return this.npcProblem(npc, player) ?? npc;
  }

  /** Kan spilleren nå NPC'en? En vagt er dér, hvor han står nu, og kan være slået ud. */
  private npcProblem(npc: NpcDef, player: PlayerEntity): string | null {
    const guard = this.guards?.of(npc.id);
    if (guard === null) return `${npc.name} er slået ud og må lige komme på benene igen.`;
    const at = guard ? { ...npc, x: guard.body.state.x, z: guard.body.state.z } : npc;
    return inNpcRange(at, player.body.state, RANGE_TOLERANCE) ? null : `Du er for langt fra ${npc.name}.`;
  }

  /** Tag imod, aflevér eller opgiv en quest. */
  questAction(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const action = payload as Partial<QuestAction> | null;
    const problem = this.applyQuestAction(player, action);
    if (problem) this.events.notice(id, problem);
    this.events.quests(id);
  }

  private applyQuestAction(player: PlayerEntity, action: Partial<QuestAction> | null): string | null {
    if (!action || !isQuestId(action.q)) return QUEST_PROBLEM_TEXT.invalid;
    const quest = QUESTS[action.q]!;
    const log = player.quests;
    if (action.op === "abandon") return log.abandon(quest.id) ? null : QUEST_PROBLEM_TEXT.invalid;
    if (action.op === "talk") {
      // En besked afleveres til en anden NPC end giveren: man skal stå ved den, og målet skal være åbent.
      const target = this.npcInReach(player, action.npc);
      if (typeof target === "string") return target;
      if (!log.active[quest.id]) return QUEST_PROBLEM_TEXT.invalid;
      const open = quest.objectives.some((o, i) => o.type === "talk" && o.npc === target.id && !log.active[quest.id]![i]);
      if (!open) return QUEST_PROBLEM_TEXT.invalid;
      log.onTalk(target.id);
      return null;
    }
    if (action.op !== "accept" && action.op !== "turnIn") return QUEST_PROBLEM_TEXT.invalid;

    const npc = this.npcInReach(player, action.npc);
    if (typeof npc === "string") return npc;
    if (npc.id !== quest.giver) return QUEST_PROBLEM_TEXT.invalid;

    if (action.op === "accept") {
      const problem = log.accept(quest.id, player.state.level, (k) => player.inventory.hasKey(k), (f) => player.standings[f]);
      return problem ? QUEST_PROBLEM_TEXT[problem] : null;
    }

    // Aflevering: alle mål nået, og der er plads til belønningen.
    const inv = player.inventory;
    if (!log.active[quest.id]) return QUEST_PROBLEM_TEXT.invalid;
    if (!log.isComplete(quest.id, inv)) return QUEST_PROBLEM_TEXT.not_ready;
    const after = new Inventory(inv.toJSON(), player.model);
    for (const o of quest.objectives) if (o.type === "collect") after.remove(o.item, o.count);
    const choices = rewardChoices(quest.rewards, player.model);
    const rawChoice = (action as { choice?: unknown }).choice;
    const choice = typeof rawChoice === "number" && Number.isInteger(rawChoice) ? rawChoice : undefined;
    if (choices.length > 1 && (choice === undefined || choice < 0 || choice >= choices.length)) return QUEST_PROBLEM_TEXT.choose;
    const items = rewardItems(quest.rewards, player.model, choice);
    if (!after.fits(items)) return INVENTORY_PROBLEM_TEXT.full;

    for (const o of quest.objectives) {
      if (o.type === "collect") inv.remove(o.item, o.count);
      else if (o.type === "material") spendMaterials(inv.pouch, { [o.material]: o.count });
    }
    for (const [id, n] of Object.entries(quest.rewards.materials ?? {})) addMaterial(inv.pouch, id as MaterialId, n);
    for (const s of items) inv.add(s.id, s.n);
    const copper = questCoins(quest.rewards);
    inv.addCopper(copper);
    log.complete(quest.id);
    this.events.received(player.id, { copper, items });
    this.events.inventory(player.id);
    this.giveXp(player, questXp(quest.rewards), quest.name);
    this.events.notice(player.id, `Quest klaret: ${quest.name}`);
    this.rewardFactions(player, quest.rewards.factions);
    this.rewardHouses(player, quest.rewards.houses);
    if (!player.bot) worldTally()?.quest(quest.id);
    return null;
  }

  /** Hvorfor spilleren ikke kan bruge banken hos denne NPC, eller null. */
  bankProblem(id: string, npcId: unknown): string | null {
    const player = this.playersById.get(id);
    if (!player) return "Det kan du ikke.";
    const npc = this.npcInReach(player, npcId);
    if (typeof npc === "string") return npc;
    return npc.bank ? null : `${npc.name} er ikke bankør.`;
  }

  /** Køb og salg hos en handelsmand. */
  shopAction(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const problem = this.applyShopAction(player, payload as Partial<ShopAction> | null);
    if (problem) this.events.notice(id, problem);
    this.events.inventory(id);
  }

  private applyShopAction(player: PlayerEntity, action: Partial<ShopAction> | null): string | null {
    const npc = this.npcInReach(player, action?.npc);
    if (typeof npc === "string") return npc;
    if (!npc.shop) return `${npc.name} handler ikke.`;
    const progress = this.progressOf(player);
    const inv = player.inventory;

    if (action?.op === "buy") {
      const item = action.item;
      const entry = isItemId(item) ? shopEntries(npc, player.model).find((e) => e.item === item) : undefined;
      if (!entry || !isItemId(item)) return "Den har han ikke.";
      if (!meets(entry.requires, progress)) return `Kræver: ${describeRequirements(unmet(entry.requires, progress))}.`;
      const def = ITEMS[item]!;
      const n = Number.isInteger(action.n) ? Math.min(Math.max(action.n as number, 1), def.stack) : 1;
      const cost = Math.max(1, Math.round(buyPrice(def.value * n, player.character.attributes.cha) * priceFactor(player.standings[npcFaction(npc)]) * (npc.priceFactor ?? 1)));
      if (inv.copper < cost) return "Du har ikke penge nok.";
      if (!inv.fits([{ id: def.id, n }])) return INVENTORY_PROBLEM_TEXT.full;
      inv.copper -= cost;
      inv.add(def.id, n);
      return null;
    }

    if (action?.op === "sell") {
      if (!inv.validIndex(action.i)) return INVENTORY_PROBLEM_TEXT.invalid;
      const stack = inv.bag[action.i];
      if (!stack) return INVENTORY_PROBLEM_TEXT.invalid;
      const def = ITEMS[stack.id]!;
      // Det man har brug for til en aktiv quest, kan man ikke komme til at sælge.
      if (this.neededForQuest(player, stack.id)) return "Den skal du bruge til en quest.";
      const sold = inv.take(action.i, stack.n)!;
      inv.addCopper(sellPrice(def.value * sold.n, player.character.attributes.cha));
      return null;
    }
    return INVENTORY_PROBLEM_TEXT.invalid;
  }

  private neededForQuest(player: PlayerEntity, item: string): boolean {
    return Object.keys(player.quests.active).some((q) =>
      QUESTS[q]!.objectives.some((o) => o.type === "collect" && o.item === item),
    );
  }

  /** Fordeler frie attributpoint. */
  spendPoints(id: string, add: unknown) {
    const player = this.playersById.get(id);
    if (!player) return;
    const result = spendPoints(player.spent, add, player.state.level);
    if (typeof result === "string") {
      this.events.notice(id, result === "points" ? "Du har ikke så mange point." : "Det kan du ikke.");
    } else {
      player.spent = result;
      player.applyEquipment();
    }
    this.events.attributes(id);
  }

  /** Vælger hjemstenen, man står ved, som det sted, man genopstår. Returnerer, om den er valgt. */
  setHome(id: string, payload: unknown): boolean {
    const player = this.playersById.get(id);
    if (!player || player.state.dead || player.transferring) return false;
    const point = nearestHomestone(player.body.state, this.zone.id, RANGE_TOLERANCE);
    if (!point || point.id !== (payload as { point?: unknown } | null)?.point) {
      this.events.notice(id, "Du er for langt fra hjemstenen.");
      return false;
    }
    if (player.respawnPoint !== point.id) this.events.notice(id, `Du genopstår nu ${point.at}.`);
    player.respawnPoint = point.id;
    this.campfires.forget(player);
    return true;
  }

  /** Lægger brænde på et lejrbål eller vælger at genopstå ved det (CampfireAction). */
  useCampfire(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    if (!player || player.transferring) return;
    const { fire, act } = (payload ?? {}) as { fire?: unknown; act?: unknown };
    if (act !== "feed" && act !== "home") return;
    const problem = act === "feed" ? this.campfires.feed(player, fire) : this.campfires.rest(player, fire);
    if (problem) this.events.notice(id, problem);
    else if (act === "feed") this.events.inventory(id);
  }

  /** Genopstår med fulde livspoint ved det valgte lejrbål, hvis det brænder, så ved den valgte hjemsten, hvis den er i zonen, ellers ved startpladsen. */
  respawn(id: string): boolean {
    const player = this.playersById.get(id);
    if (!player || !player.state.dead) return false;
    if (this.time - player.diedAt < RESPAWN_DELAY_SECONDS) return false;
    const pos = this.campfires.spot(player) ?? this.randomSpawnPosition(respawnSpot(player.respawnPoint, this.zone.id) ?? this.zone.spawn);
    player.body.setPosition(pos.x, this.physics.heightAt(pos.x, pos.z) + 0.05, pos.z);
    player.state.dead = false;
    player.state.hp = player.state.maxHp;
    player.state.resource = player.character.resource === "rage" ? 0 : player.state.maxResource;
    player.regenPool = 0;
    player.resourcePool = 0;
    player.syncFromBody();
    return true;
  }

  // --- Simulering ---

  /** Ét fast simuleringstrin (SIM_DT) for hele zonen. */
  tick() {
    this.time += SIM_DT;
    for (const player of this.playersById.values()) {
      this.tickPlayer(player);
      this.tickAutoAttack(player);
      this.regenerate(player);
      this.tickTonics(player);
      this.burnTorch(player);
    }
    this.tactics.update();
    this.territories.update();
    this.campfires.update();
    this.crafting.update();
    for (const monster of this.monstersById.values()) {
      if (this.resting(monster)) monster.freeze();
      else monster.update(this, SIM_DT);
    }
    this.tickEffects();
    this.updateCrowds();
    this.updateSpawns();
    this.guards?.update();
    this.tickVisits();
    this.doors.update(this.time);
  }

  /**
   * I en stor zone (felter) hviler monstre uden kamp, når ingen spiller er i nærheden. Ellers ville lejre flere
   * kilometer væk koste regnetid og holde kollisionens felter i live.
   */
  private resting(monster: MonsterEntity): boolean {
    if (!this.zone.tiles || monster.ai !== "idle") return false;
    const { x, z } = monster.body.state;
    const reach = monster.busy ? REST_DISTANCE : REST_CALM;
    for (const p of this.playersById.values()) {
      const s = p.body.state;
      if (Math.abs(s.x - x) < reach && Math.abs(s.z - z) < reach) return false;
    }
    return true;
  }

  private lastVisitCheck = 0;

  /** Faklen i venstre hånd brænder ned; når den er brændt ud, er den væk. */
  private burnTorch(player: PlayerEntity) {
    const out = player.inventory.burnTorch(SIM_DT);
    if (!out) return;
    player.applyEquipment();
    this.events.inventory(player.id);
    this.events.notice(player.id, ITEMS[out]!.conjured ? "Den fremmanede fakkel blafrer og slukker." : "Din fakkel er brændt ud.");
  }

  /** Et "visit"-mål nås, når spilleren står inden for stedets radius. Kigges efter to gange i sekundet. */
  private tickVisits() {
    if (this.time - this.lastVisitCheck < 0.5) return;
    this.lastVisitCheck = this.time;
    for (const player of this.playersById.values()) {
      if (player.state.dead || !player.quests.hasOpenVisit(this.zone.id)) continue;
      const s = player.body.state;
      if (player.quests.onVisit(this.zone.id, s.x, s.z).length > 0) this.events.quests(player.id);
    }
  }

  private tickPlayer(player: PlayerEntity) {
    this.training.update(player);
    player.credit = Math.min(player.credit + 1, MAX_STEP_CREDIT);
    let steps = 0;
    while (player.queue.length > 0 && player.credit >= 1 && steps < MAX_STEPS_PER_TICK) {
      const input = player.queue.shift()!;
      // En død spiller står stille; klienten forudsiger på samme måde.
      player.body.step(player.state.dead ? { ...EMPTY_INPUT, yaw: player.body.state.rotY } : input, undefined, player.statuses.moveScale);
      player.state.ack = input.seq;
      player.credit -= 1;
      // At bevæge sig afbryder et cast.
      if (player.cast && (input.forward !== 0 || input.strafe !== 0 || input.jump)) this.cancelCast(player);
      steps++;
    }

    if (steps > 0) {
      player.ticksWithoutInput = 0;
    } else if (++player.ticksWithoutInput > STARVATION_TICKS && !player.body.state.grounded) {
      // Klienten sender ikke input (fx skjult fane): lad tyngdekraften virke.
      player.body.step({ ...EMPTY_INPUT, yaw: player.body.state.rotY });
    }

    if (steps > 0 || player.ticksWithoutInput > STARVATION_TICKS) player.syncFromBody();
  }

  private regenerate(player: PlayerEntity) {
    const s = player.state;
    if (s.dead) return;
    const resting = this.time - player.lastCombatAt > OUT_OF_COMBAT_SECONDS;
    if (s.hp < s.maxHp) {
      player.regenPool += s.maxHp * (resting ? REGEN_OUT_OF_COMBAT : REGEN_IN_COMBAT) * SIM_DT;
      const whole = Math.floor(player.regenPool);
      if (whole > 0) {
        player.regenPool -= whole;
        s.hp = Math.min(s.maxHp, s.hp + whole);
      }
    }
    if (player.character.resource === "rage") {
      // Raseri bygges op af kamp og forsvinder langsomt, når den er forbi.
      if (resting && s.resource > 0) {
        player.resourcePool += RAGE_DECAY_PER_SECOND * SIM_DT;
        const whole = Math.floor(player.resourcePool);
        if (whole > 0) {
          player.resourcePool -= whole;
          s.resource = Math.max(0, s.resource - whole);
        }
      }
    } else if (s.resource < s.maxResource) {
      // Energi kommer hurtigt igen; mana langsomt (en andel af max).
      const perSecond =
        player.character.resource === "energy"
          ? resting
            ? ENERGY_REGEN_OUT_OF_COMBAT
            : ENERGY_REGEN_IN_COMBAT
          : s.maxResource * (resting ? MANA_REGEN_OUT_OF_COMBAT : MANA_REGEN_IN_COMBAT);
      player.resourcePool += perSecond * SIM_DT;
      const whole = Math.floor(player.resourcePool);
      if (whole > 0) {
        player.resourcePool -= whole;
        s.resource = Math.min(s.maxResource, s.resource + whole);
      }
    }
  }

  private startCooldown(player: PlayerEntity, abilityId: keyof typeof ABILITIES, cooldown: number) {
    player.gcdUntil = this.time + GLOBAL_COOLDOWN;
    if (cooldown > 0) player.cooldowns.set(abilityId, this.time + cooldown);
  }

  private killPlayer(player: PlayerEntity, killerName: string) {
    player.state.dead = true;
    player.state.auto = "";
    player.diedAt = this.time;
    if (!player.bot) worldTally()?.death?.(this.zone.id, player.state.x, player.state.z);
    this.cancelCast(player);
    this.training.endTrial(player);
    player.statuses.clear();
    player.state.statuses = "";
    player.combo = 0;
    player.state.combo = 0;
    if (player.character.resource === "rage") player.state.resource = 0;
    for (const m of this.monstersById.values()) m.forget(player.id);
    this.events.announce(`${player.state.name} blev dræbt af ${killerName}.`);
  }

  /**
   * Alle der har gjort noget i kampen (MonsterEntity.fought) får fuld erfaring og
   * eget bytte, i gruppe eller ej. Gruppens medlemmer i nærheden får også en del
   * (se rewardGroup), og grupper ruller om udstyr af kvalitet.
   * Det monstret bar, findes kun én gang og går til den, der (eller hvis gruppe)
   * gjorde mest skade.
   */
  private rewardKill(monster: MonsterEntity) {
    this.leaderFell(monster);
    if (!this.playersEarned(monster)) return;
    const fought = [...monster.fought].filter((id) => this.playersById.has(id));
    // Simulerede spilleres drab flytter ikke krigen, goblinerne eller spilmesterens dagbog.
    const tally = fought.length > 0 && fought.every((id) => this.playersById.get(id)!.bot) ? null : worldTally();
    tally?.kill(HOUSE_OF_FACTION[monster.def.faction] ?? null);
    tally?.goblinKill?.(monster.def, fought);
    if (monster.def.elite || monster.def.rare || monster.def.kind.startsWith("gm")) {
      tally?.notableKill?.(monster.def.name, this.zone.id, monster.state.x, monster.state.z, Math.max(1, fought.length), monster.def.kind.startsWith("gm"));
    }
    // Enheder: en spiller alene eller en hel gruppe, med samlet skade.
    const units: Array<{ members: PlayerEntity[]; threat: number }> = [];
    const placed = new Set<string>();
    for (const playerId of fought) {
      const player = this.playersById.get(playerId);
      if (!player || placed.has(playerId)) continue;
      const members = this.shareMembers(monster, player);
      for (const m of members) placed.add(m.id);
      const threat = members.reduce((sum, m) => sum + (monster.threat.get(m.id) ?? 0), 0);
      units.push({ members, threat });
    }
    let gearUnit: (typeof units)[number] | undefined;
    for (const unit of units) if (!gearUnit || unit.threat > gearUnit.threat) gearUnit = unit;

    for (const unit of units) {
      const withGear = unit === gearUnit;
      // Drabet tæller for alle, der deler det, hvis de har questen (onKill rører kun aktive quests).
      for (const m of unit.members) {
        this.adjustFactions(m, monster);
        this.adjustHouses(m, monster);
        if (m.tracked.has(monster.id)) this.sayTracks(m, huntedDown(m, monster));
        if (m.quests.onKill(baseKind(monster.def.kind)).length > 0) this.events.quests(m.id);
      }
      if (unit.members.length === 1) {
        const player = unit.members[0]!;
        this.giveXp(player, Math.round(xpForKill(monster.def.xp, monster.def.level, player.state.level) * this.eventFactors().xp), monster.def.name);
        this.dropLoot(monster, player, withGear);
      } else {
        this.rewardGroup(monster, unit.members, withGear);
      }
      // Materialer til fagene: hver tager sit. Tilkaldte monstre og byens vagter har ikke noget at give.
      if (!monster.summonedBy && !monster.npcName) for (const m of unit.members) if (this.tookPart(m, monster)) this.crafting.harvest(m, monster.def);
    }
  }

  /** Quest-belønning i omdømme hos husene. */
  private rewardHouses(player: PlayerEntity, changes: QuestRewards["houses"]) {
    const lines: string[] = [];
    for (const [id, delta] of Object.entries(changes ?? {}) as Array<[HouseId, number]>) {
      const before = player.house.rep[id];
      const after = shiftHouseRep(player.house, id, delta);
      if (after === before) continue;
      lines.push(`Dit omdømme hos ${HOUSES[id].name} ${delta > 0 ? "steg" : "faldt"} (${houseStandingName(after)}).`);
    }
    if (lines.length > 0) {
      this.events.chat([player.id], lines.join(" "), "faction");
      this.events.houses?.(player.id);
    }
  }

  /** Et drab på et hus' folk forringer omdømmet hos huset og forbedrer det hos dets fjender. */
  private adjustHouses(player: PlayerEntity, monster: MonsterEntity) {
    const house = HOUSE_OF_FACTION[monster.def.faction];
    const state = worldTally()?.state;
    if (!house || !state) return;
    const hit = HOUSE_KILL_HIT * (monster.def.elite ? 3 : monster.def.rare ? 2 : 1);
    const lines: string[] = [];
    for (const [id, delta] of houseKillHits(state, house, hit)) {
      const before = player.house.rep[id];
      const after = shiftHouseRep(player.house, id, delta);
      if (after === before) continue;
      if (houseStandingName(before) !== houseStandingName(after)) {
        lines.push(`Dit omdømme hos ${HOUSES[id].name} ${delta > 0 ? "steg" : "faldt"} (${houseStandingName(after)}).`);
      }
    }
    if (lines.length > 0) this.events.chat([player.id], lines.join(" "), "faction");
    this.events.houses?.(player.id);
  }

  /**
   * Slutter spilleren til udsendingens hus eller lader dem forlade huset. Det første valg er gratis;
   * at skifte koster penge og omdømmet hos det gamle hus. Returnerer en besked til spilleren.
   */
  houseAction(id: string, payload: unknown): string | null {
    const player = this.playersById.get(id);
    if (!player) return null;
    const { npc: npcId, op } = (payload ?? {}) as Partial<HouseAction>;
    const npc = typeof npcId === "string" ? NPCS[npcId] : undefined;
    const house = typeof npcId === "string" ? HOUSE_ENVOYS[npcId] : undefined;
    if (!npc || !house || npcZone(npc) !== this.zone.id) return "Det kan ikke gøres her.";
    const problem = this.npcProblem(npc, player);
    if (problem) return problem;
    if (player.state.dead) return "Du er død.";
    const current = player.house.house;
    if (op === "leave") {
      if (!current) return "Du tilhører ikke noget hus.";
      player.house.house = "";
      this.events.houses?.(id);
      return `Du har forladt ${HOUSES[current].name}.`;
    }
    if (op !== "join") return "Det kan ikke gøres her.";
    if (current === house) return `Du tilhører allerede ${HOUSES[house].name}.`;
    if (player.house.rep[house] < REFUSE_BELOW) return `${HOUSES[house].name} vil ikke have dig: dit omdømme er for dårligt.`;
    let cost = 0;
    if (current) {
      cost = houseSwitchCost(player.state.level);
      if (player.inventory.copper < cost) return `Du mangler penge: at skifte hus koster ${coinText(cost)}.`;
      player.inventory.copper -= cost;
      shiftHouseRep(player.house, current, -HOUSE_SWITCH_REP_LOSS);
      this.events.inventory(id);
    }
    player.house.house = house;
    this.events.houses?.(id);
    const from = current ? ` Du forlod ${HOUSES[current].name}${cost > 0 ? ` (−${coinText(cost)})` : ""}.` : "";
    return `Du tilhører nu ${HOUSES[house].name}.${from}`;
  }

  /** Et drab forringer anseelsen hos monstrets fraktion og forbedrer den hos dens fjender. */
  /** Quest-belønning i anseelse. */
  private rewardFactions(player: PlayerEntity, changes: QuestRewards["factions"]) {
    const lines: string[] = [];
    for (const [id, delta] of Object.entries(changes ?? {}) as Array<[FactionId, number]>) {
      const before = player.standings[id];
      const after = shiftStanding(player.standings, id, delta);
      if (after === before) continue;
      lines.push(`Din anseelse hos ${FACTIONS[id].name} ${delta > 0 ? "forbedredes" : "forringedes"} (${standingName(after)}).`);
    }
    if (lines.length > 0) {
      this.events.chat([player.id], lines.join(" "), "faction");
      this.events.factions(player.id);
    }
  }

  private adjustFactions(player: PlayerEntity, monster: MonsterEntity) {
    const def = monster.def;
    const lines: string[] = [];
    for (const [id, delta] of killHits(def.faction, def.elite ? 3 : def.rare ? 2 : 1)) {
      const before = player.standings[id];
      const after = shiftStanding(player.standings, id, delta);
      if (after === before) continue;
      const name = FACTIONS[id].name;
      const moved = standingName(before) === standingName(after) ? "" : ` (${standingName(after)})`;
      lines.push(`Din anseelse hos ${name} ${delta > 0 ? "forbedredes" : "forringedes"}${moved}.`);
    }
    if (lines.length > 0) {
      this.events.chat([player.id], lines.join(" "), "faction");
      this.events.factions(player.id);
    }
  }

  /** Har spilleren fortjent noget for drabet: rørt monstret eller kæmpet ved siden af gruppen for nylig? */
  private tookPart(player: PlayerEntity, monster: MonsterEntity): boolean {
    return monster.fought.has(player.id) || this.time - Math.max(player.lastCombatAt, player.lastAbilityAt) <= GROUP_ACTIVE_SECONDS;
  }

  /**
   * De der deler et drab med `player`: gruppens medlemmer, som enten har været
   * med i kampen eller lever og står inden for GROUP_SHARE_RANGE af monstret.
   * Er der under to, er spilleren alene.
   */
  private shareMembers(monster: MonsterEntity, player: PlayerEntity): PlayerEntity[] {
    const ids = this.groups.membersOf(player.id);
    if (ids.length < 2) return [player];
    const at = monster.body.state;
    const members = ids.flatMap((id) => {
      const p = this.playersById.get(id);
      if (!p) return [];
      return monster.fought.has(id) || (!p.state.dead && this.near(p, at, GROUP_SHARE_RANGE)) ? [p] : [];
    });
    return members.length >= 2 ? members : [player];
  }

  /**
   * Erfaring, mønter og bytte for en gruppe der slog et monster ihjel sammen. Den, der selv var med i kampen, får
   * det samme som uden gruppe; den, der kæmpede ved siden af, får lidt erfaring og sit personlige bytte, men ingen
   * mønter; den, der bare stod der, får kun quest-drabet.
   */
  private rewardGroup(monster: MonsterEntity, group: PlayerEntity[], withGear: boolean) {
    const def = monster.def;
    const members = group.filter((m) => this.tookPart(m, monster));
    const ids = members.map((m) => m.id);
    const levels = group.map((m) => m.state.level);
    const bonus = this.eventFactors();
    for (const m of members) {
      const xp = Math.round(groupKillXp(def.xp, def.level, m.state.level, monster.fought.has(m.id), levels) * bonus.xp);
      if (xp > 0) this.giveXp(m, xp, def.name, group.length);
    }

    const coins = (m: PlayerEntity) => (monster.fought.has(m.id) ? Math.round(rollCoins(def.kind, this.random) * bonus.gold) : 0);
    const access = new Map(members.map((m) => [m.id, this.gearAccess(m, monster)]));
    const may = (m: PlayerEntity, id: ItemId) => gearAllowed(id, access.get(m.id)!);
    const rolls = new Map<string, LootBag>();
    const drops: Array<{ stack: ItemStack; candidates: PlayerEntity[] }> = [];
    for (const m of members) {
      const own = rollLoot(def.kind, m.model, this.random, this.progressOf(m), lootSource(def), access.get(m.id));
      const bag: LootBag = { copper: coins(m), items: this.bossGear(m, monster) };
      for (const stack of own.items) {
        if (!isRollable(stack.id)) {
          bag.items.push(stack);
          continue;
        }
        const candidates = members.filter((o) => may(o, stack.id) && canLoot(def.kind, stack.id, o.model, this.progressOf(o)));
        drops.push({ stack, candidates: candidates.length > 0 ? candidates : [m] });
      }
      rolls.set(m.id, bag);
    }
    if (withGear) {
      for (const slot of monster.npcName ? [] : GEAR_SLOTS) {
        const id = monster.gear[slot];
        if (!id || !carriedGearDrops(monster.spawn.kind, slot, id, this.random, monster.def.dropBoost, monster.cls)) continue;
        const allowed = members.filter((m) => may(m, id));
        if (allowed.length === 0) continue;
        const usable = allowed.filter((m) => versionsFor(id, m.model).includes(id));
        drops.push({ stack: { id, n: 1 }, candidates: usable.length > 0 ? usable : allowed });
      }
    }

    // Udstyr af kvalitet rulles der om: 1–100, højeste vinder.
    for (const { stack, candidates } of drops) {
      const name = ITEMS[stack.id]?.name ?? stack.id;
      if (candidates.length === 1) {
        rolls.get(candidates[0]!.id)!.items.unshift(stack);
        this.events.chat(ids, `${candidates[0]!.state.name} får ${name}.`, "loot");
        continue;
      }
      const { winner, rolls: thrown } = rollOff(candidates, this.random);
      rolls.get(winner.id)!.items.unshift(stack);
      const list = thrown.map((t) => `${t.who.state.name} ${t.roll}`).join(", ");
      this.events.chat(ids, `Rul om ${name}: ${list}. ${winner.state.name} vinder.`, "loot");
    }

    let bags = this.loot.get(monster.id);
    for (const m of members) {
      const bag = rolls.get(m.id)!;
      if (bag.copper === 0 && bag.items.length === 0) continue;
      if (!bags) this.loot.set(monster.id, (bags = new Map()));
      bags.set(m.id, bag);
      this.events.loot(m.id, { m: monster.id, available: true });
    }
  }

  /** Giver erfaring (og evt. nye niveauer). */
  /** Faktorer for erfaring og guld fra begivenheder, der kører i zonen. */
  private eventFactors() {
    return worldTally()?.modifiers(this.zone.id) ?? { xp: 1, gold: 1 };
  }

  private giveXp(player: PlayerEntity, gained: number, from: string, group?: number) {
    const s = player.state;
    const result = addXp(s.level, s.xp, gained);
    s.xp = result.xp;
    const event: XpEvent = { gained, from };
    if (group) event.group = group;
    if (result.levelsGained > 0) {
      s.level = result.level;
      player.applyEquipment();
      s.hp = s.maxHp;
      if (player.character.resource !== "rage") s.resource = s.maxResource;
      event.levelUp = result.level;
      this.events.announce(`${s.name} er nu niveau ${result.level}!`);
      this.training.remind(player, true);
    }
    this.events.xp(player.id, event);
  }

  /** Hvad spilleren kan få af udstyr fra liget: en triviel fjende giver intet magisk, og en boss kun udstyr én gang i døgnet. */
  private gearAccess(player: PlayerEntity, monster: MonsterEntity): GearAccess {
    if (isBoss(monster.def) && bossRest(player.skills.bosses?.[monster.def.kind], Date.now()) > 0) return "none";
    return isTrivialKill(monster.def.level, player.state.level) ? "plain" : "all";
  }

  /**
   * En boss er faldet: valget efter den første sejr, eller et forsøg på noget episk (6.165). Returnerer det, der
   * lægges i spillerens bytte. Skal kaldes, efter at gearAccess er læst, for den sætter bossen i ro i et døgn.
   */
  private bossGear(player: PlayerEntity, monster: MonsterEntity): ItemStack[] {
    const { def } = monster;
    if (!isBoss(def) || monster.summonedBy || monster.npcName) return [];
    const now = Date.now();
    const bosses = (player.skills.bosses ??= {});
    const old = bosses[def.kind];
    const rest = bossRest(old, now);
    const say = (text: string) => this.events.chat([player.id], text, "loot");
    if (rest > 0) {
      say(`${def.name} har ikke mere udstyr til dig i dag. Prøv igen om ${Math.max(1, Math.ceil(rest / 3600_000))} t.`);
      return [];
    }
    const progress = this.progressOf(player);
    const record: BossRecord = { ...old, at: now, tries: old?.tries ?? 0 };
    bosses[def.kind] = record;
    if (!old) {
      const inv = player.inventory;
      const owned = new Set<ItemId>([...inv.bag.flatMap((s) => (s ? [s.id] : [])), ...Object.values(inv.equipment)]);
      const choice = firstWinChoices(def, player.model, progress, owned, this.random);
      if (choice.length > 0) {
        record.choice = choice;
        say(`Din første sejr over ${def.name}! Vælg én af ${choice.length} sjældne ting.`);
      }
    }
    const items: ItemStack[] = [];
    // En boss, man er vokset fra, har intet episk til en.
    if (!isTrivialKill(def.level, player.state.level)) {
      const { item, possible } = rollBossEpic(def.kind, player.model, monster.gear, progress, record.tries, this.random);
      if (item) {
        record.tries = 0;
        items.push({ id: item, n: 1 });
        say(`${player.state.name} har vundet noget episk fra ${def.name}: ${ITEMS[item]!.name}!`);
      } else if (possible) {
        record.tries++;
        say(`Intet episk fra ${def.name} denne gang. Næste gang er chancen ${Math.round(bossEpicChance(record.tries) * 100)} %.`);
      }
    }
    this.events.skills?.(player.id);
    return items;
  }

  /** Spilleren vælger sin ting efter den første sejr over en boss. */
  chooseBossGear(id: string, payload: unknown) {
    const player = this.playersById.get(id);
    const { boss, i } = (payload ?? {}) as Partial<BossChoice>;
    const bosses = player?.skills.bosses;
    if (!player || !bosses || typeof boss !== "string" || !Object.hasOwn(bosses, boss)) return;
    const record = bosses[boss]!;
    const item = Number.isInteger(i) ? record.choice?.[i!] : undefined;
    if (!item) return;
    if (player.inventory.add(item, 1) > 0) return this.events.notice(id, INVENTORY_PROBLEM_TEXT.full);
    delete record.choice;
    this.events.received(id, { copper: 0, items: [{ id: item, n: 1 }] });
    this.events.inventory(id);
    this.events.skills?.(id);
  }

  private dropLoot(monster: MonsterEntity, player: PlayerEntity, getsGear: boolean) {
    // Tilkaldte monstre (bossens sværm) taber intet.
    if (monster.summonedBy) return;
    const access = this.gearAccess(player, monster);
    const roll = rollLoot(monster.def.kind, player.model, this.random, this.progressOf(player), lootSource(monster.def), access);
    roll.copper = Math.round(roll.copper * this.eventFactors().gold);
    if (getsGear) {
      for (const slot of monster.npcName ? [] : GEAR_SLOTS) {
        const id = monster.gear[slot];
        if (id && gearAllowed(id, access) && carriedGearDrops(monster.spawn.kind, slot, id, this.random, monster.def.dropBoost, monster.cls)) roll.items.unshift({ id, n: 1 });
      }
    }
    roll.items.unshift(...this.bossGear(player, monster));
    if (roll.copper === 0 && roll.items.length === 0) return;
    let bags = this.loot.get(monster.id);
    if (!bags) this.loot.set(monster.id, (bags = new Map()));
    bags.set(player.id, roll);
    this.events.loot(player.id, { m: monster.id, available: true });
  }

  /** Hvor mange levende spillere der er inden for `range` af et sted. */
  private playersNear(at: { x: number; z: number }, range: number): number {
    let n = 0;
    for (const p of this.playersById.values()) if (p.alive && this.near(p, at, range)) n++;
    return n;
  }

  private playerWithin(p: { x: number; z: number }, radius: number): boolean {
    for (const { body } of this.playersById.values()) if (Math.hypot(body.state.x - p.x, body.state.z - p.z) < radius) return true;
    return false;
  }

  /** Rækker, der følger døgnet eller årstiden: uden for deres tid tømmes pladserne, men aldrig midt i en kamp eller lige foran nogen. */
  private updateWhen() {
    if (this.time < this.nextWhenCheck) return;
    this.nextWhenCheck = this.time + WHEN_CHECK_SECONDS;
    const days = this.days();
    const active = new Map<string, boolean>();
    for (const slot of this.slots) {
      if (!slot.when) continue;
      let on = active.get(slot.row);
      if (on === undefined) active.set(slot.row, (on = spawnActive(slot.when, days)));
      const m = slot.monster;
      if (on) slot.away &&= this.playerWithin(slot.seat?.spot() ?? slot.point, COME_UNSEEN);
      else if (!m) slot.away = true;
      else if (m.alive && m.ai === "idle" && !this.playerWithin(m.body.state, LEAVE_UNSEEN)) {
        this.removeMonster(m);
        slot.monster = null;
        slot.away = true;
      }
    }
  }

  private updateSpawns() {
    this.updateSummons();
    this.updateWhen();
    for (const slot of this.slots) {
      const m = slot.monster;
      // Et natmonster går i seng om dagen, hvis ingen kæmper med det.
      if (m && m.alive && m.def.traits?.nightOnly && m.ai === "idle" && !this.isNight()) {
        this.removeMonster(m);
        slot.monster = null;
        slot.respawnAt = this.time + NIGHT_CHECK_SECONDS;
        continue;
      }
      if (m && !m.alive) {
        // Liget bliver liggende for sig selv; pladsen venter på et nyt monster.
        this.corpses.add(m);
        slot.monster = null;
        let base = slot.respawn ?? m.def.respawn ?? MONSTER_RESPAWN_SECONDS;
        if (!m.def.elite && !m.def.rare) base /= campSpeed(this.playersNear(m.body.state, CAMP_RANGE));
        slot.respawnAt = m.diedAt + base * (1 + slot.jitter * (this.random() * 2 - 1));
      } else if (!m && !slot.away && this.time >= slot.respawnAt && (!slot.seat || slot.seat.ready())) {
        this.spawnMonster(slot);
      }
    }
    for (const corpse of this.corpses) {
      const hasLoot = (this.loot.get(corpse.id)?.size ?? 0) > 0;
      const lifetime = hasLoot ? MONSTER_LOOT_CORPSE_SECONDS : MONSTER_CORPSE_SECONDS;
      if (this.time - corpse.diedAt >= lifetime) {
        this.corpses.delete(corpse);
        this.loot.delete(corpse.id);
        this.removeMonster(corpse);
      }
    }
  }

  /** De tilkaldtes lig bliver liggende som andre lig; dør ejeren, forsvinder de levende. */
  private updateSummons() {
    for (const [owner, list] of this.summons) {
      for (let i = list.length - 1; i >= 0; i--) {
        const m = list[i]!;
        if (!m.alive) {
          this.corpses.add(m);
          list.splice(i, 1);
        }
      }
      if (!owner.alive || !this.monstersById.has(owner.id)) this.monsterReset(owner);
    }
  }

  /** Tvinger chancen for en sjælden variant (tests og simuleringer); null = monstrets egen chance fra databasen. */
  static rareSpawnChance: number | null = null;

  /** Hvor mange der lever i hver spawn-række, og hvornår de næste kommer. */
  spawnStatus(): SpawnStatus[] {
    const rows = new Map<string, SpawnStatus>();
    for (const slot of this.slots) {
      const row = rows.get(slot.row) ?? { id: slot.row, alive: 0, capacity: 0, nextIn: null };
      rows.set(slot.row, row);
      row.capacity++;
      if (slot.monster) row.alive++;
      else if (!slot.away) {
        const wait = Math.max(0, slot.respawnAt - this.time);
        row.nextIn = row.nextIn === null ? wait : Math.min(row.nextIn, wait);
      }
    }
    return [...rows.values()];
  }

  /** Trækker en art til pladsen (efter vægt), eller dens faste art. */
  private pickKind(slot: SpawnSlot): MonsterKind {
    if (slot.pool.length === 1) return slot.pool[0]!.kind;
    let roll = this.random() * slot.pool.reduce((n, m) => n + m.count, 0);
    for (const m of slot.pool) if ((roll -= m.count) < 0) return m.kind;
    return slot.pool[0]!.kind;
  }

  private spawnMonster(slot: SpawnSlot) {
    const point = { ...slot.point, ...slot.seat?.spot(), kind: this.pickKind(slot) };
    // Natmonstre (Stamfaderen) ligger kun i sarkofagen om natten.
    const night = MONSTERS[point.kind]?.traits?.nightOnly;
    if (night && !this.isNight()) {
      slot.respawnAt = this.time + NIGHT_CHECK_SECONDS;
      return;
    }
    const id = `${MONSTER_ID_PREFIX}${this.nextMonsterId++}`;
    const body = new CharacterBody(this.physics, point.x, point.z, point.rotY);
    // Monstret kan have en sjælden variant (id og chance står i databasen).
    const rare = rareVariantOf(point.kind);
    const chance = ZoneWorld.rareSpawnChance ?? MONSTERS[point.kind]?.rareChance ?? RARE_SPAWN_CHANCE;
    const born = rare && MONSTERS[rare] && Math.random() < chance ? { ...point, kind: rare } : point;
    // Et menneskemonster fødes som en tilfældig af sine klasser; den bestemmer angreb og udstyr.
    const classes = MONSTERS[born.kind]?.classes;
    const cls = classes?.length ? classes[Math.floor(this.random() * classes.length)] : undefined;
    const monster = new MonsterEntity(id, born, body, this.time, rollMonsterGear(born.kind, this.random, cls, MONSTERS[born.kind]?.dropBoost ?? 1), cls);
    if (born !== point) this.events.announce(`${monster.def.name} er dukket op!`);
    else if (night && this.time > 0) this.events.announce(`Natten er faldet, og ${monster.def.name} ligger igen i sin sarkofag.`);
    slot.monster = monster;
    slot.seat?.take(monster);
    this.monstersById.set(id, monster);
    this.state.monsters.set(id, monster.state);
  }

  private removeMonster(monster: MonsterEntity) {
    this.monstersById.delete(monster.id);
    this.state.monsters.delete(monster.id);
    monster.gone = true;
    this.campfires.drop(monster);
    monster.body.dispose();
  }

  private blocked(p: Position): boolean {
    const y = Math.max(p.y, this.physics.heightAt(p.x, p.z));
    return this.physics.overlapsStatic({ x: p.x, y, z: p.z }, CHARACTER.radius, CHARACTER.halfHeight);
  }

  private randomSpawnPosition(spawn: { x: number; z: number; radius: number } = this.zone.spawn): Position {
    const angle = this.random() * Math.PI * 2;
    const r = this.random() * spawn.radius;
    const x = spawn.x + Math.cos(angle) * r;
    const z = spawn.z + Math.sin(angle) * r;
    return { x, y: this.physics.heightAt(x, z), z, rotY: this.random() * Math.PI * 2 - Math.PI };
  }

  // --- Vagter (6.146) ---

  private guards: Guards | null = null;
  /** Regn og begivenhed i Dalen, som byens vagter retter sig efter. Rummet sætter den. */
  scene: () => { wet: boolean; event: string | null } = () => ({ wet: false, event: null });

  /** Zonens NPC-vagter kommer på post (rummet kalder den, når uret er sat til). */
  startGuards() {
    this.guards ??= new Guards(this);
    this.guards.update();
  }

  get zoneId(): ZoneId {
    return this.zone.id;
  }

  seen(p: { x: number; z: number }, radius: number): boolean {
    return this.playerWithin(p, radius);
  }

  /** Øvelsesfægterne ved zonens trænere (6.177). */
  startSparring() {
    if (!this.zone.npcs) return;
    for (const npc of Object.values(NPCS)) {
      if (!npc.trainer || npcZone(npc) !== this.zone.id) continue;
      const free = (p: { x: number; z: number }) =>
        !this.nav.isBlocked(p.x, p.z) && this.nav.clearLine(npc, p) && !this.blocked({ ...p, y: 0, rotY: 0 }) && !Object.values(NPCS).some((o) => npcZone(o) === this.zone.id && Math.hypot(o.x - p.x, o.z - p.z) < 2.5);
      for (const at of sparringSpots(npc, free)) {
        const id = `${MONSTER_ID_PREFIX}${this.nextMonsterId++}`;
        const partner = new MonsterEntity(id, { kind: SPARRING_KIND, ...at }, new CharacterBody(this.physics, at.x, at.z, at.rotY), this.time, { mainHand: "bone_sword", chest: "leather_vest", legs: "leather_leggings" }, "knight");
        this.monstersById.set(id, partner);
        this.state.monsters.set(id, partner.state);
      }
    }
  }

  addGuard(kind: MonsterKind, npc: string, name: string, gear: Equipment, at: { x: number; z: number; rotY: number }): MonsterEntity {
    const id = `${MONSTER_ID_PREFIX}${this.nextMonsterId++}`;
    const body = new CharacterBody(this.physics, at.x, at.z, at.rotY);
    const guard = new MonsterEntity(id, { kind, x: at.x, z: at.z, rotY: at.rotY }, body, this.time, gear);
    guard.npcName = name;
    guard.state.npc = npc;
    this.monstersById.set(id, guard);
    this.state.monsters.set(id, guard.state);
    return guard;
  }

  removeGuard(guard: MonsterEntity) {
    this.removeMonster(guard);
  }

  fallen(guard: MonsterEntity) {
    this.corpses.add(guard);
  }

  /** Har spillerne gjort nok af arbejdet til at få noget for drabet? En vagt må gerne give det sidste slag. */
  private playersEarned(monster: MonsterEntity): boolean {
    let players = 0;
    for (const amount of monster.threat.values()) players += amount;
    if (monster.otherDamage === 0) return true;
    return players >= PLAYER_SHARE_MIN * (players + monster.otherDamage);
  }

  dispose() {
    for (const p of this.playersById.values()) p.body.dispose();
    for (const m of this.monstersById.values()) m.body.dispose();
    this.playersById.clear();
    this.monstersById.clear();
  }
}

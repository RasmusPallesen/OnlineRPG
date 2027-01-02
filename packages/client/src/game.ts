import * as THREE from "three";
import {
  ABILITIES,
  CHARACTER_MODELS,
  SIGHT_RANGE,
  canTrack,
  skillValue,
  castCost,
  COOK_RANGE,
  plantCraft,
  plantInReach,
  workshopAt,
  benchFirst,
  workshopOf,
  type Skills,
  type NpcDef,
  type BossChoice,
  coinText,
  decodeAppearance,
  decodeStatuses,
  speedScaleOf,
  ACTION_BAR_ROW,
  ACTION_BAR_SLOTS,
  isAbilityId,
  barItem,
  fitsBar,
  itemOfBar,
  stackForBar,
  isStatusId,
  STATUSES,
  GLOBAL_COOLDOWN,
  ITEMS,
  LOOT_RANGE,
  LeaveCode,
  unarmedAttackAnimation,
  abilityAnimation,
  MONSTERS,
  isHumanFoe,
  isGoblin,
  monsterModelFor,
  Msg,
  ZonePhysics,
  isCharacterModel,
  isMeleeMonster,
  autoWeapon,
  weaponOf,
  isMeleeAbility,
  classedMonster,
  loadRapier,
  xpToNextLevel,
  type AbilityId,
  type BarSlot,
  type ItemId,
  type AbilityRejected,
  type CastEvent,
  type SpellEvent,
  type CharacterModel,
  type ChatMessage,
  type AbilityDef,
  type CombatEvent,
  type HeavyEvent,
  type TacticEvent,
  type InputPacket,
  type InventoryAction,
  type InventorySnapshot,
  type LootAvailable,
  type Notice,
  type Received,
  type TakeLoot,
  type Locomotion,
  FACTIONS,
  isNeutral,
  seasonOf,
  type MonsterKind,
  type MonsterState,
  type PlayerState,
  type QuestAction,
  type QuestLogData,
  type ShopAction,
  NPCS,
  NPC_INTERACT_RANGE,
  QUESTS,
  describeRequirements,
  nearestDoor,
  nearestGate,
  doorOutside,
  type DoorRequest,
  nearestHomestone,
  respawnPoint,
  CAMPFIRE_MAX,
  CAMPFIRE_PER_LOG,
  CAMPFIRE_RANGE,
  FIREWOOD,
  type CampfireAction,
  RESPAWN_POINTS,
  type SetHome,
  type HomeMessage,
  ZONES,
  isZoneId,
  type ZoneId,
  unmet,
  GATES,
  PLACES,
  gateZone,
  type GateRequest,
  type GroupInvite,
  type GroupSnapshot,
  objectiveLabel,
  MATERIALS,
  rockInReach,
  type CraftAction,
  type WorkEvent,
  type WorkSnapshot,
  type UseAbility,
  type TargetMessage,
  type BankAction,
  type BankSnapshot,
  type TradeAction,
  type TradeSnapshot,
  type AutoAttack,
  type WireInput,
  type XpEvent,
  CLASSES,
  applyClientContent,
  type AttributeSnapshot,
  type ClientContent,
  type FactionSnapshot,
  type HouseAction,
  type GmCommand,
  type GmReport,
  type HouseSnapshot,
  type Attributes,
  type SpendPoints,
  liveAbility,
  marksOf,
  needsEnemy,
  noEnemy,
  angleFrom,
  openingMet,
  openingLeft,
  isRangedAbility,
  MIN_RANGED_DISTANCE,
  SPARRING_KIND,
  type LinesRequest,
  type LineTrial,
  type OpeningContext,
} from "@onlinerpg/shared";
import { activeLines, myAbilities, openingText } from "./ui/lineInfo";
import { CharacterView, NO_EQUIPMENT, type VisibleEquipment } from "./engine/CharacterView";
import { Engine } from "./engine/Engine";
import { ThirdPersonCamera } from "./engine/ThirdPersonCamera";
import { holdPreloads, preloadCharacters, preloadMonsters } from "./engine/assets";
import { FileCount, SettleWatch } from "./engine/arrival";
import { figureQueue } from "./engine/slices";
import { FloatingTexts, LootMarkers, Projectiles, TargetRing, type ProjectileKind } from "./engine/effects";
import { BladeTrails, GroundTelegraphs, ImpactEffects } from "./engine/combatFx";
import { HIT_STOP, SHAKE, weightOf, type Weight } from "./engine/strike";
import { combatSettings } from "./ui/combatSettings";
import { SpellEffects, TACTIC_ELEMENT, projectileElement, spellElement } from "./engine/spellFx";
import { BROOK_BRIDGE, CABIN_SIZE, CHARACTER, FLODDAL_BRIDGE, FROST_CABINS, FROST_LAKES, LAKE_JETTY, RAVEN_BRIDGE, VILLAGE_BLEND_RADIUS, VILLAGE_FLAT_RADIUS, forestDensity } from "@onlinerpg/shared";
import { clockText, dateText, dayName, moonPhase, phaseOf, solarPhase, type ClockMessage, isWeatherId, WEATHER_NAMES, type WeatherId, type WeatherMessage } from "@onlinerpg/shared";
import { skyVeil, weatherOverride } from "./engine/weather";
import { WeatherAudio, type PlaceSounds } from "./engine/weatherAudio";
import { ZoneMusic } from "./engine/zoneMusic";
import { BattleMusic, dangerOf } from "./engine/battleMusic";
import { WetScenery } from "./engine/wetness";
import { atmosphereSight, createAtmosphere, createProps, createTerrain, createTorches, type Atmosphere } from "./engine/environment";
import { initHeldTorchLights, updateHeldTorches } from "./engine/heldTorch";
import { createVillage } from "./engine/village";
import { LANTERN_FLAME, createRealisticVillage, hasRealisticModel, lanternRotY } from "./engine/realisticVillage";
import { createRealisticCrypt } from "./engine/realisticCrypt";
import { REALISTIC_CASTLE_FLOORS, createRealisticCastle } from "./engine/realisticCastle";
import { GateViews } from "./gates";
import { DoorViews } from "./doors";
import { DoorAudio } from "./engine/doorAudio";
import { underRoof } from "./engine/shelter";
import { HomestoneViews } from "./homestones";
import { CampfireViews, flameSize } from "./campfires";
import { FireAudio } from "./engine/fireAudio";
import { PlaceViews } from "./places";
import { EventBeacons } from "./eventBeacons";
import { createWastesProps, createWastesStructures, createWastesTerrain } from "./engine/realisticWastes";
import { WASTES_KIT } from "./engine/wastesKit";
import { MonsterChatter } from "./monsterChatter";
import { foePerson } from "./foeLooks";
import { folkOfGuard, guardFeet, guardIsFoe, guardName, guardView } from "./guardViews";
import { Townsfolk } from "./townsfolk";
import { NpcViews, itemCounter, npcIdOfHitbox, progressOf } from "./npcs";
import { Keyboard } from "./input/Keyboard";
import { api } from "./net/api";
import { Callbacks, joinZone, type ZoneRoom } from "./net/connection";
import { LocalPlayer, type ServerCharacterState } from "./player/LocalPlayer";
import { RemotePlayer } from "./player/RemotePlayer";
import { graphicsSettings, isRealistic, viewProfile } from "./ui/graphicsSettings";
import { monsterMarker, type MapMarker, type Tracking } from "./ui/mapView";
import { QUALITY } from "./engine/quality";
import { createPlantField, createRealisticProps, createRealisticTerrain, loadEnvironment } from "./engine/realisticWorld";
import { createFrostProps, createFrostTerrain, frostUniforms, updateFrostCabinLights } from "./engine/realisticFrost";
import { groundAt } from "./engine/floddalCrops";
import { FrostFootprints } from "./engine/frostFootprints";
import { CombatSounds } from "./engine/combatSounds";
import { Footsteps, surfaceOf, type Surface, type Walker } from "./engine/footsteps";
import { smooth } from "./engine/landCover";
import { natureMix, type Habitat } from "./engine/nature";
import { Soundscape } from "./engine/soundscape";
import { WarDrums } from "./engine/warDrums";
import { FairyRings } from "./engine/fairyRings";
import { RavenScene } from "./engine/ravenScene";
import { type LandScene, VALLEY_NEAR, ValleyScene, valleyLanternYaw } from "./engine/valleyScene";
import { TreeField } from "./engine/treeField";
import type { PlantField } from "./engine/plantField";
import { frostLight } from "./engine/frostLighting";
import { colorGrade } from "./engine/colorGrade";
import { foliageSound, groundLook, season, setSeason } from "./engine/season";
import { perf } from "./engine/perf";
import { viewDays } from "./viewClock";
import { WorkViews } from "./workViews";
import { fogAmounts, fogMood, hazeAmounts, hazeGround, volumetricFog } from "./engine/volumetricFog";
import {
  addChatLine,
  setMapOpen,
  addCombatLine,
  getUiState,
  setUiState,
  shallowEqual,
  showFeedback,
  type DialogState,
  type GateHint,
  type SelfInfo,
  type TargetInfo,
  type BossInfo,
  type GameUiState,
  type WorkshopCraft,
} from "./ui/store";

const asLocomotion = (value: string): Locomotion => (value || "idle") as Locomotion;

/** Hvor langt væk Tab leder efter mål. */
const TAB_RANGE = 40;
/** Så længe (s) efter sidste slag står figurerne i kampstilling. */
const FIGHT_SECONDS = 6;
/** Fryser og ryster mindre, når man kun ser på. */
const BYSTANDER = 0.5;
/** Tunge angreb mærkes i kameraet inden for så mange meter. */
const SLAM_RANGE = 18;
/** Et klik er et tryk, hvor musen næsten ikke flytter sig (ellers er det kameradrej). */
const CLICK_MAX_MOVE = 5;

function serverCharacterState(p: PlayerState): ServerCharacterState {
  return { x: p.x, y: p.y, z: p.z, rotY: p.rotY, vy: p.vy, vx: p.vx, vz: p.vz, grounded: p.grounded, ack: p.ack, dead: p.dead };
}

const REJECT_TEXT: Record<AbilityRejected["reason"], string> = {
  cooldown: "Ikke klar endnu.",
  resource: "Du har ikke kræfter nok.",
  range: "For langt væk.",
  target: "Intet gyldigt mål.",
  sight: "Kan ikke se målet.",
  dead: "Du er død.",
  busy: "Du er i gang med en formular.",
  stunned: "Du er bedøvet.",
  silenced: "Du er tavs og kan ikke kaste formularer.",
  combo: "Du har ingen kombinationspoint.",
  level: "Du har ikke lært den endnu.",
  weapon: "Det kan du ikke med det våben.",
  close: "For tæt på til at skyde.",
  full: "Din taske er fuld.",
  opening: "Åbningen er væk.",
  unknown: "Det kan du ikke.",
};

/** En figur eller et monster i zonen, som klienten kender det. */
interface Entity {
  id: string;
  type: "player" | "monster";
  view: CharacterView;
  /** Interpolation for alle andre end en selv. */
  remote: RemotePlayer | null;
  name: string;
  level: number;
  hp: number;
  maxHp: number;
  dead: boolean;
  statuses: string;
  /** Hvem figuren har som mål (spillerens valgte mål, eller monstrets offer). */
  target: string;
  model?: CharacterModel;
  monsterKind?: MonsterKind;
  /** Klassen et menneskemonster blev født som. */
  monsterCls?: CharacterModel;
  /** Den figur, et monster med flere udseender fik. */
  look?: string;
  equipment?: VisibleEquipment;
  /** Hvornår (this.clock) figuren sidst slog eller blev ramt. */
  foughtAt?: number;
  /** Den evne, figuren sidst fik en bevægelse for (skaden og evnen kommer som hver sin besked). */
  acted?: { id: string; at: number };
  /** Dræbt af et slag, der ikke er faldet endnu: figuren vælter først, når det rammer. */
  falling?: boolean;
  /** Har hammer eller hakke i hånden, til uret (this.clock) når hertil. */
  workingUntil?: number;
  /** Det tunge angreb, monstret er ved at varsle (performance.now(), ms). */
  heavy?: { name: string; start: number; end: number; area: NonNullable<HeavyEvent["start"]> };
  /** Formularen, monstret er ved at kaste for sin gruppe. */
  spell?: { name: string; start: number; end: number; spell: true };
  /** Knæk-bjælken (0-100). */
  poise?: number;
  /** Markør over et lig med bytte til en selv. */
  lootMarker?: THREE.Object3D;
  /** En vagt, der er en NPC eller en af byens folk (MonsterState.npc). */
  npc?: string;
  /** Et sovende eller opløst monster (MonsterState.hidden): vises ikke og kan ikke vælges. */
  hidden?: boolean;
}

/** Venstre hånd slår så meget (s) efter højre. */
const OFFHAND_DELAY = 0.18;
/** Efter så lang en pause (s) tæller skaden på øvelsesfægterne forfra. */
const SPARRING_PAUSE = 6;

/** Så længe (ms) ventes der højst på scenen, før man går ind i zonens rum. Uden for rummet er der ingen fare. */
const SCENE_WAIT_MS = 60_000;
/** Og så længe bagefter; monstrene lader en ankommende være lidt længere (ARRIVAL_GRACE_S). */
const ARRIVAL_WAIT_MS = 25_000;

/** Så langt væk (m) ses bossens bjælke øverst på skærmen. */
const BOSS_RANGE = 45;
/** Sekunder ind i Human_Mine, før hakken rammer. */
const MINE_CONTACT = 0.92;

type Point3 = { x: number; y: number; z: number };
const xyz = ({ x, y, z }: { x: number; y: number; z: number }) => ({ x, y, z });

/** En handling i banken uden bankøren, som spillet selv sætter på. */
type BankOp = BankAction extends infer A ? (A extends unknown ? Omit<A, "npc"> : never) : never;

/**
 * Binder motor, fysik, netværk og UI sammen. Egen figur forudsiges lokalt
 * og rettes ind efter serveren; andre spillere og monstre interpoleres.
 */
export class Game {
  readonly engine: Engine;
  private readonly keyboard = new Keyboard();
  private readonly camera: ThirdPersonCamera;
  private readonly sun: THREE.DirectionalLight;
  private readonly atmosphere: Atmosphere;
  /** Den zone, scenen (terræn, mure, fakler) viser nu. */
  private zoneScene: {
    id: ZoneId;
    root: THREE.Group;
    physics: ZonePhysics;
    torches: ReturnType<typeof createTorches>;
  } | null = null;
  /** Hvilken zone scenen er ved at blive bygget til (så to kald ikke bygger samtidig). */
  private sceneLoading: Promise<ZonePhysics> | null = null;
  private sceneZone: ZoneId | null = null;
  /** Figuren der er logget ind (til at gå ind i en anden zones rum). */
  private session: { token: string; characterId: number } | null = null;
  /** Zonen serveren har bedt os gå ind i (sat mellem Msg.Transfer og at rummet er forladt). */
  private transferTo: ZoneId | null = null;
  private readonly floatingTexts: FloatingTexts;
  private readonly projectiles: Projectiles;
  private readonly spellFx: SpellEffects;
  private readonly impacts: ImpactEffects;
  private readonly trails: BladeTrails;
  private readonly telegraphs: GroundTelegraphs;
  private readonly targetRing: TargetRing;
  private readonly lootMarkers: LootMarkers;
  private readonly npcs: NpcViews;
  /** Byens folk i Floddal (6.140). */
  private readonly folk: Townsfolk;
  private readonly chatter = new MonsterChatter();
  private readonly places: PlaceViews;
  private readonly beacons: EventBeacons;
  private gmPoll = 0;
  private readonly gates: GateViews;
  private readonly homestones: HomestoneViews;
  private readonly campfires: CampfireViews;
  private readonly fireAudio = new FireAudio();
  private readonly doorAudio = new DoorAudio();
  private readonly doors: DoorViews;
  /** Lig med bytte til en selv (kan komme før monstret er i state). */
  private readonly lootable = new Set<string>();
  private readonly raycaster = new THREE.Raycaster();
  private room: ZoneRoom | null = null;
  private local: LocalPlayer | null = null;
  private localModel: CharacterModel = "knight";
  /** Handlingslinjen som serveren har gemt, og om den er modtaget. */
  private savedBar: Array<BarSlot | null> | null = null;
  private barLoaded = false;
  /** Handlingslinjen, som den var, før en prøve hos træneren. */
  private barBeforeTrial: Array<BarSlot | null> | null = null;
  /** Det seneste, man ramte med, og hvornår man undveg (til åbningerne, 6.177). */
  private lastStrike: { ability: AbilityId; target: string; at: number } | null = null;
  /** Den seneste evne, man brugte, uanset hvem den gjaldt (6.187). */
  private lastUsed: { ability: AbilityId; at: number } | null = null;
  private reactedAt = Number.NEGATIVE_INFINITY;
  private readonly entities = new Map<string, Entity>();
  /** Fodspor i sneen (kun på Frostplateauet i den realistiske stil). */
  private footprints: FrostFootprints | null = null;
  /** Lindevangs fraktaltræer (kun i den realistiske stil). */
  private trees: TreeField | null = null;
  /** Lindevangs græs, blomster og småsten (kun i den realistiske stil). */
  private plants: PlantField | null = null;
  /** Dalen med Floddal: hele landskabet, som bygges omkring kameraet. */
  private valley: LandScene | null = null;
  private fairyRings: FairyRings | null = null;
  /** Dem, der danser elledans i dette billede. */
  private readonly dancers: CharacterView[] = [];
  private readonly feetSeen = new Map<string, { x: number; z: number }>();
  private tracksSeeded = false;
  private targetId: string | null = null;
  /** Spilmesterskærmen er åbnet (eller bedt om): svar fra serveren åbner den. */
  private gmWanted = false;
  private readonly delayed: Array<{ at: number; fn: () => void }> = [];
  private clock = 0;
  private idleOrbit = 0;
  private statsTime = 0;
  private statsFrames = 0;
  private pingTimer: ReturnType<typeof setInterval> | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas);
    initHeldTorchLights(this.engine.scene);
    this.engine.style = graphicsSettings.getStyle();
    graphicsSettings.subscribe(() => (this.engine.style = graphicsSettings.getStyle()));
    // "?env=hdri" viser det gamle miljølys fra en fast dagshimmel (til sammenligning).
    const hdri = new URLSearchParams(location.search).get("env") === "hdri";
    this.atmosphere = createAtmosphere(this.engine.scene, { ibl: isRealistic(), renderer: hdri ? undefined : this.engine.renderer });
    this.atmosphere.weather.onStrike = (distance) => this.weatherAudio.thunder(distance);
    const forced = weatherOverride();
    if (forced) this.atmosphere.setWeather(forced, true);
    if (isRealistic() && hdri) void loadEnvironment(this.engine.renderer).then((env) => (this.engine.scene.environment = env));
    this.sun = this.atmosphere.sun;
    const applyShadows = () => {
      const { shadow } = this.sun;
      const size = QUALITY[graphicsSettings.getQuality()].shadowSize;
      if (shadow.mapSize.x === size) return;
      shadow.mapSize.set(size, size);
      // Kortet laves igen i den nye størrelse, næste gang der tegnes skygger.
      shadow.map?.dispose();
      shadow.map = null;
    };
    applyShadows();
    graphicsSettings.subscribe(applyShadows);
    graphicsSettings.subscribe(() => this.applySight());
    this.camera = new ThirdPersonCamera(this.engine.camera, canvas);
    this.floatingTexts = new FloatingTexts(this.engine.scene);
    this.spellFx = new SpellEffects(this.engine.scene);
    this.impacts = new ImpactEffects(this.engine.scene);
    this.trails = new BladeTrails(this.engine.scene);
    this.telegraphs = new GroundTelegraphs(this.engine.scene, (x, z) => this.zoneScene?.physics.heightAt(x, z) ?? null);
    this.projectiles = new Projectiles(this.engine.scene, (kind, pos) => {
      const el = projectileElement(kind);
      if (el) this.spellFx.trail(pos, el);
    });
    this.targetRing = new TargetRing(this.engine.scene);
    this.lootMarkers = new LootMarkers(this.engine.scene);
    this.npcs = new NpcViews(this.engine.scene);
    this.folk = new Townsfolk(this.engine.scene);
    this.places = new PlaceViews(this.engine.scene);
    this.beacons = new EventBeacons(this.engine.scene);
    this.gates = new GateViews(this.engine.scene);
    this.homestones = new HomestoneViews(this.engine.scene);
    this.workViews = new WorkViews(this.engine.scene);
    this.campfires = new CampfireViews(this.engine.scene, (kind, at) => this.fireAudio.noise(kind, at));
    this.doors = new DoorViews(this.engine.scene, (door, open) => this.doorAudio.moved(door, open));

    this.rest();

    this.keyboard.onPress((code, alt) => this.onKeyPress(code, alt));
    this.bindClickTargeting(canvas);

    this.engine.onUpdate((dt) => {
      this.update(dt);
      this.watching?.();
    });
    this.engine.start();
  }

  /**
   * Bygger scenen (terræn, mure, fakler, himmel) til en zone og lader kameraet bruge dens kollision.
   * Den forrige zones scene fjernes. Gør ingenting, hvis zonen allerede vises.
   */
  private showZone(id: ZoneId): Promise<ZonePhysics> {
    if (this.sceneZone === id && this.sceneLoading) return this.sceneLoading;
    this.sceneZone = id;
    const previous = this.sceneLoading;
    const load = (async () => {
      await previous?.catch(() => {});
      const rapier = await loadRapier();
      if (this.sceneZone !== id) throw new Error("Scenen blev skiftet, mens den blev bygget.");
      this.disposeZoneScene();
      const zone = ZONES[id];
      const physics = new ZonePhysics(rapier, zone);
      const root = new THREE.Group();
      root.name = `zone:${id}`;
      // Den realistiske prøve gælder Lindevang (udendørs), krypten og slottet (Blender-modeller) og Askehedens byggesæt.
      const realistic = isRealistic() && zone.look === "outdoor";
      const realisticCrypt = isRealistic() && zone.look === "crypt";
      const realisticAsh = isRealistic() && zone.look === "ash";
      // Slottet: én Blender-model pr. etage (zonen castle_<etage>); kasserne giver stadig kollisionen. En etage
      // uden pakket model (fx kælderen, før Blender-arbejdet) viser kasserne.
      const realisticCastle = isRealistic() && zone.look === "castle" && REALISTIC_CASTLE_FLOORS.has(id.replace(/^castle_/, ""));
      // Frostplateauet: snedækket terræn, frosne søer, graner med sne og kæmpernes sten.
      const realisticFrost = isRealistic() && zone.look === "frost";
      // Borg, lejre og ruiner kommer fra Blender-sættet; uden det bliver de gamle klodser stående.
      const wastesKit = realisticAsh && WASTES_KIT;
      // Dalen er for stor til de andre stile og tegnes ens i dem alle.
      const { tiles } = zone;
      const torches = createTorches(physics.layout, tiles ? { flame: LANTERN_FLAME, rotY: valleyLanternYaw(physics.layout) } : realistic ? { flame: LANTERN_FLAME, rotY: lanternRotY } : undefined, {
        stands: !realisticCrypt && !wastesKit && !realisticCastle && !realisticFrost,
        realisticFlames: realisticCrypt || wastesKit || realisticCastle,
      });
      if (tiles) {
        const raven = zone.look === "raven";
        this.valley = new (raven ? RavenScene : ValleyScene)(this.engine.renderer, physics.layout);
        root.add(this.valley.object, torches.group);
        // Alfedansen hører til i Dalen.
        if (!raven) root.add((this.fairyRings = new FairyRings()).object);
      } else if (realisticFrost) root.add(createFrostTerrain(zone), createFrostProps(zone, physics.layout));
      else root.add(
        realistic ? createRealisticTerrain(zone, physics.layout) : realisticCrypt ? createRealisticCrypt(id) : realisticCastle ? createRealisticCastle(id.replace(/^castle_/, "")) : realisticAsh ? createWastesTerrain(zone) : createTerrain(zone),
        realistic
          ? createRealisticProps(physics.layout)
          : createProps(
              realisticCrypt || realisticCastle ? physics.layout.filter((p) => p.kind !== "block") : realisticAsh ? physics.layout.filter((p) => p.kind !== "tree" && p.kind !== "rock" && !(wastesKit && p.kind === "block")) : physics.layout,
              zone.look,
            ),
        ...(realisticAsh ? [createWastesProps(zone, physics.layout)] : []),
        ...(wastesKit ? [createWastesStructures(zone, physics.layout)] : []),
        ...(realistic
          ? [
              createRealisticVillage(physics.layout),
              createVillage(physics.layout.filter((p) => p.kind !== "village" || !hasRealisticModel(p.model))),
            ]
          : [createVillage(physics.layout)]),
        torches.group,
      );
      if (realisticFrost) {
        root.add(torches.group);
        this.footprints = new FrostFootprints(zone);
        root.add(this.footprints.object);
      }
      if (isRealistic() && (zone.look === "valley" || zone.look === "raven" || zone.look === "outdoor")) {
        this.footprints = new FrostFootprints(zone, (y) => this.atmosphere.snow.coverAt(y));
        root.add(this.footprints.object);
      }
      if (realistic) {
        this.trees = new TreeField(physics.layout);
        this.plants = createPlantField(zone, physics.layout);
        root.add(this.trees.object, this.plants.object);
      }
      const trees = this.trees?.ready ?? this.valley?.ready;
      this.growing = !!trees;
      void trees?.catch((err: unknown) => console.error(err)).then(() => {
        if (this.zoneScene?.root === root) this.growing = false;
      });
      this.engine.scene.add(root);
      this.zoneScene = { id, root, physics, torches };
      this.atmosphere.setLook(zone.look);
      this.applySight();
      volumetricFog.setZone(isRealistic() ? zone : null);
      // Regnen rammer det øverste, en stråle oppefra møder: vand, tag, sten eller jord.
      this.atmosphere.setRainGround((x, z) => {
        const from = this.engine.camera.position.y + 14;
        const hit = physics.castRayStatic({ x, y: from, z }, { x: 0, y: -1, z: 0 }, 40);
        return hit === null ? null : Math.max(from - hit, zone.water?.(x, z) ?? -Infinity);
      });
      this.camera.physics = physics;
      this.npcs.setZone(zone);
      this.folk.setZone(zone, isRealistic());
      this.places.setZone(id);
      this.beacons.setZone(id);
      this.gates.setZone(id);
      this.homestones.setZone(id);
      this.doors.setZone(id);
      return physics;
    })();
    this.sceneLoading = load;
    // Fejlede det (fx fordi netværket svigtede), skal zonen kunne bygges igen.
    load.catch(() => {
      if (this.sceneLoading !== load) return;
      this.sceneLoading = null;
      this.sceneZone = null;
    });
    return load;
  }

  private disposeZoneScene() {
    const scene = this.zoneScene;
    if (!scene) return;
    this.zoneScene = null;
    volumetricFog.setZone(null);
    this.atmosphere.setRainGround(null);
    this.footprints?.dispose();
    this.footprints = null;
    this.trees?.dispose();
    this.trees = null;
    this.valley?.dispose();
    this.valley = null;
    this.fairyRings?.dispose();
    this.fairyRings = null;
    this.feetSeen.clear();
    this.plants?.dispose();
    this.plants = null;
    this.camera.physics = null;
    scene.root.removeFromParent();
    const materials = new Set<THREE.Material>();
    scene.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    });
    materials.forEach((m) => m.dispose());
    scene.physics.dispose();
  }

  /** Går ind i verden med en figur (i det rum, figuren sidst stod i). */
  async connect(token: string, characterId: number, zone: ZoneId = "start", at: Point3 | null = null) {
    if (this.room || this.session) return;
    setUiState({ status: "connecting", error: null, chat: [], group: null, invite: null });
    this.beginArrival(zone);
    this.session = { token, characterId };
    try {
      // Monstre, NPC'er og quests står i databasen: hent dem, før man går ind, så klient og server er enige.
      applyClientContent(await api.content());
      await this.enterZone(zone, at);
    } catch (err) {
      this.arrivalFailed(err);
    }
  }

  /**
   * Bygger zonens scene, går ind i dens rum og viser først verden, når den er indlæst og kører jævnt (6.168).
   * Scenen indlæses omkring `at`, før man går ind, så figuren står så kort som muligt i verden uden at kunne se den.
   */
  private async enterZone(zone: ZoneId, at: Point3 | null = null) {
    const session = this.session;
    if (!session) return;
    const arrival = this.arrival;
    this.arrivalStep("Bygger landskabet", 0.05);
    this.arrivalPoint = null;
    const physics = await this.showZone(zone);
    const { x, z } = at ?? ZONES[zone].spawn;
    this.arrivalPoint = new THREE.Vector3(x, at?.y ?? physics.heightAt(x, z), z);
    this.npcs.rebuild();
    this.gates.rebuild();
    await this.settled(SCENE_WAIT_MS, 0.05, 0.65);
    if (arrival !== this.arrival) return;
    this.arrivalStep("Gør lys og materialer klar", 0.66);
    await this.engine.warmScene(this.valley?.samples() ?? this.plants?.samples() ?? []).catch((err: unknown) => console.error(err));
    if (arrival !== this.arrival) return;
    this.arrivalStep("Går ind i verden", 0.72);
    // Tegningen holder pause imens: på en langsom maskine kan den optage al tiden, så serveren opgiver at vente.
    this.engine.active = false;
    const room = await joinZone(session.token, session.characterId, zone).finally(() => (this.engine.active = true));
    this.room = room;
    this.bindRoom(room, physics);
    setUiState({ status: "connected" });
    this.arrivalStep("Samler dem, der er i nærheden", 0.75);
    await this.settled(ARRIVAL_WAIT_MS, 0.75, 1, () => !!this.local);
    if (arrival !== this.arrival) return;
    this.endArrival();
    room.send(Msg.Ready);
    preloadCharacters(CHARACTER_MODELS);
    preloadMonsters(Object.keys(MONSTERS), isRealistic());
  }

  /** Tæller op, hver gang en ankomst begynder eller opgives, så en forældet indlæsning kan høre, at den er det. */
  private arrival = 0;
  /** Stedet, scenen indlæses omkring, til figuren er i rummet. */
  private arrivalPoint: THREE.Vector3 | null = null;
  private readonly files = new FileCount(THREE.DefaultLoadingManager);
  /** Kaldes for hvert billede, mens der ventes på scenen. */
  private watching: (() => void) | null = null;
  /** Træerne i den scene, der vises, er endnu ikke bygget. */
  private growing = false;

  private beginArrival(zone: ZoneId) {
    this.arrival++;
    this.watching = null;
    this.files.begin();
    holdPreloads(true);
    figureQueue.hurry = true;
    this.engine.active = true;
    this.weatherAudio.setSilent(true);
    this.music.stop();
    setUiState({ arrival: { zone, step: "Henter verden", progress: 0 } });
  }

  private arrivalStep(step: string, progress: number) {
    const now = getUiState().arrival;
    if (now) setUiState({ arrival: { ...now, step, progress: Math.max(now.progress, progress) } });
  }

  private endArrival() {
    this.arrival++;
    this.watching = null;
    this.arrivalPoint = null;
    holdPreloads(false);
    figureQueue.hurry = false;
    if (this.local) this.local.frozen = getUiState().reconnecting;
    this.weatherAudio.setSilent(false);
    setUiState({ arrival: null });
  }

  private arrivalFailed(err: unknown) {
    console.error(err);
    this.session = null;
    this.endArrival();
    setUiState({ status: "idle", error: describeJoinError(err) });
    this.rest();
  }

  /** Færdig, når scenen er i ro (SettleWatch), eller efter `cap` ms. Bjælken går imens fra `from` til `to`. */
  private settled(cap: number, from: number, to: number, ready: () => boolean = () => true): Promise<void> {
    const watch = new SettleWatch();
    const began = performance.now();
    return new Promise((done) => {
      this.watching = () => {
        const now = performance.now();
        const { memory, programs } = this.engine.renderer.info;
        const busy = this.files.busy || this.growing || figureQueue.busy || !ready();
        const calm = watch.frame(now, busy, memory.geometries + memory.textures + (programs?.length ?? 0));
        const progress = from + (to - from) * (0.75 * this.files.share + 0.25 * calm);
        const shown = getUiState().arrival;
        if (shown && progress > shown.progress + 0.01) this.arrivalStep(shown.step, progress);
        if (calm < 1 && now - began < cap) return;
        this.watching = null;
        done();
      };
    });
  }

  /** Uden for verden: motoren og lyden hviler bag startskærmen. Med `?zone=` og lignende vises en kameratur til afprøvning. */
  private rest() {
    const zone = previewZone();
    this.engine.active = zone !== null;
    this.weatherAudio.setSilent(zone === null);
    if (zone) void this.showZone(zone);
    else this.music.stop();
  }

  /** Serveren sender os videre til en anden zone (fx gennem kryptens port). */
  private beginTransfer(zone: ZoneId) {
    if (this.transferTo || !this.room) return;
    this.transferTo = zone;
    setUiState({ status: "transferring", zoneId: zone });
    this.beginArrival(zone);
    void this.room.leave(true);
  }

  /** Forlader verden (figuren gemmes af serveren) og går tilbage til menuen. */
  leave() {
    this.gmWanted = false;
    setUiState({ gmOpen: false });
    void this.room?.leave(true);
  }

  /** Send en chatbesked til zonen. */
  sendChat(text: string) {
    let trimmed = text.trim();
    // "/invite" alene inviterer den spiller, man har som mål.
    if (/^\/(invite|inviter|inv)$/i.test(trimmed)) {
      const target = this.targetId ? this.entities.get(this.targetId) : undefined;
      if (target?.type !== "player" || target.id === this.room?.sessionId) {
        addChatLine(null, "Vælg en spiller som mål (klik på ham), eller skriv /invite navn.");
        return;
      }
      trimmed = `/invite ${target.name}`;
    }
    // "/assist" gør makkerens mål til ens eget; "/handel" alene handler med den spiller, man har som mål.
    if (/^\/(assist|assister|ass)$/i.test(trimmed)) return this.assist();
    if (/^\/(handel|trade|handle)$/i.test(trimmed)) {
      const target = this.targetId ? this.entities.get(this.targetId) : undefined;
      if (target?.type !== "player" || target.id === this.room?.sessionId) {
        addChatLine(null, "Vælg en spiller som mål (klik på ham), eller skriv /handel navn.");
        return;
      }
      trimmed = `/handel ${target.name}`;
    }
    if (trimmed) this.room?.send(Msg.Chat, { text: trimmed });
  }

  /** Assist: gør makkerens mål til ens eget (tast T). Makkeren er den valgte spiller, ellers gruppens leder/første medlem. */
  assist() {
    const room = this.room;
    if (!room) return;
    const me = room.sessionId;
    let partner = this.targetId ? this.entities.get(this.targetId) : undefined;
    if (partner?.type !== "player" || partner.id === me) {
      partner = undefined;
      const group = getUiState().group;
      if (group) {
        const others = group.members.filter((m) => m.id !== me && this.entities.has(m.id));
        const pick = others.find((m) => m.id === group.leader) ?? others[0];
        if (pick) partner = this.entities.get(pick.id);
      }
    }
    if (!partner) return showFeedback("Vælg en makker (eller gå i gruppe) for at assistere.");
    const mob = partner.target ? this.entities.get(partner.target) : undefined;
    if (!mob || mob.type !== "monster" || mob.dead) return showFeedback(`${partner.name} har intet mål.`);
    this.setTarget(mob.id);
    showFeedback(`Assisterer ${partner.name}: ${mob.name}.`);
  }

  /** Åbner bankboksen hos en bankør; serveren sender den, og tasken åbnes ved siden af. */
  openBank(npc: string) {
    this.showDialog(null);
    this.bankAction({ op: "open" }, npc);
    setUiState({ inventoryOpen: true });
  }

  closeBank() {
    const bank = getUiState().bank;
    if (!bank) return;
    setUiState({ bank: null });
    this.bankAction({ op: "close" }, bank.npc);
  }

  bankAction(action: BankOp, npc = getUiState().bank?.npc) {
    if (npc) this.room?.send(Msg.BankAction, { ...action, npc } satisfies BankAction);
  }

  /** Handelsvinduet: send en handling til serveren. */
  tradeAction(action: TradeAction) {
    this.room?.send(Msg.TradeAction, action);
  }

  /** Egen sessionId (til at kende sig selv blandt målene). */
  selfId(): string | null {
    return this.room?.sessionId ?? null;
  }

  /** Gruppelederen overdrager lederskabet (bekræftes i UI'et). */
  promoteInGroup(name: string) {
    this.room?.send(Msg.Chat, { text: `/leder ${name}` });
  }

  /** Gruppelederen smider et medlem ud (bekræftes i UI'et). */
  kickFromGroup(name: string) {
    this.room?.send(Msg.Chat, { text: `/kick ${name}` });
  }

  /** Inviter en spiller til gruppen (samme som /invite navn). */
  inviteToGroup(id: string) {
    const e = this.entities.get(id);
    if (e?.type === "player") this.room?.send(Msg.Chat, { text: `/invite ${e.name}` });
  }

  /** Bed spilleren (valgt som mål) om at bytte udstyr og penge. */
  requestTrade(id: string) {
    this.tradeAction({ op: "request", to: id });
  }

  /** Svar på en gruppeinvitation (fra vinduet). */
  replyToInvite(accept: boolean) {
    this.room?.send(Msg.GroupReply, { accept });
    setUiState({ invite: null });
  }

  /** Brug evnen eller genstanden på plads nr. `slot` på handlingslinjen. */
  useAbility(slot: number) {
    const room = this.room;
    const local = this.local;
    const self = getUiState().self;
    if (!room || !local || !self) return;
    if (self.dead) return showFeedback(REJECT_TEXT.dead);
    const button = getUiState().bar[slot];
    if (!button) return;
    const item = itemOfBar(button);
    if (item) return this.useBarItem(item);
    this.updateOpenings();
    const abilityId = liveAbility(button as AbilityId, getUiState().open, () => true);
    const ability = ABILITIES[abilityId];

    const now = performance.now();
    const { cooldowns, cast } = getUiState();
    if (cast) return showFeedback(REJECT_TEXT.busy);
    const own = cooldowns.ends[abilityId];
    if (now < cooldowns.gcdEnd || (own && now < own.end)) return showFeedback(REJECT_TEXT.cooldown);
    if (self.resource < castCost(ability, self.model, self.level, getUiState().skills?.formulas)) return showFeedback(this.noResourceText());
    if (ability.finisher && self.combo < 1) return showFeedback(REJECT_TEXT.combo);
    if (isMeleeAbility(ability) && weaponOf(this.entities.get(room.sessionId)?.equipment?.mainHand)?.kind === "ranged") {
      return showFeedback(REJECT_TEXT.weapon);
    }

    let targetId = "";
    if (ability.target === "enemy") {
      let target = this.targetId ? this.entities.get(this.targetId) : undefined;
      if (!target || !this.isFoe(target) || target.dead) {
        // Intet fjendtligt mål: vælg det nærmeste foran en, som Tab ville.
        const next = this.findTabTarget(null);
        if (!next) return showFeedback("Intet mål.");
        this.setTarget(next.id);
        target = next;
      }
      const p = local.body.state;
      const t = target.view.root.position;
      if (Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) > ability.range) return showFeedback(REJECT_TEXT.range);
      targetId = target.id;
      this.updateOpenings();
      if (isRangedAbility(ability) && getUiState().tooClose) return showFeedback(REJECT_TEXT.close);
    } else if (ability.target === "ally") {
      // En makker som mål, ellers en selv.
      const target = this.targetId ? this.entities.get(this.targetId) : undefined;
      if (target && target.type === "monster" && !target.dead) {
        // Assist: med et monster som mål rammer gavnlige evner dets offer (serveren tjekker gruppe og afstand).
        targetId = target.id;
      } else if (target && target.type === "player" && !target.dead) {
        const p = local.body.state;
        const t = target.view.root.position;
        if (Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z) > ability.range) return showFeedback(REJECT_TEXT.range);
        targetId = target.id;
      }
    } else {
      // Evner til en selv og gruppen kan også have brug for et mærke på fjenden (6.187).
      const target = this.targetId ? this.entities.get(this.targetId) : undefined;
      if (target && !target.dead && this.isFoe(target)) targetId = target.id;
    }
    if (ability.opening && !getUiState().open.includes(abilityId)) return showFeedback(`${ability.name} kan kun bruges ${openingText(ability)}.`);

    room.send(Msg.Ability, { a: abilityId, t: targetId } satisfies UseAbility);
    this.startCooldown(abilityId, now);
    if (ability.opening?.some((o) => o.kind === "reaction")) this.reactedAt = Number.NEGATIVE_INFINITY;
    // Egen animation med det samme; serverens svar afspiller den ikke igen.
    const armed = !!this.entities.get(this.room?.sessionId ?? "")?.equipment?.mainHand;
    // En formular med casttid samles først (onSpell) og får sin bevægelse, når den slippes.
    if (!ability.cast) local.view.playAction(abilityAnimation(ability, armed), { ability });
    this.combatSounds.ownAbility(abilityId);
  }

  /** Slår auto-angreb til mod målet (eller fra, hvis det allerede er slået til). Tast R. */
  toggleAutoAttack() {
    const room = this.room;
    const self = getUiState().self;
    if (!room || !self) return;
    if (self.dead) return showFeedback(REJECT_TEXT.dead);
    if (self.auto) {
      room.send(Msg.AutoAttack, { t: "" } satisfies AutoAttack);
      return showFeedback("Auto-angreb slået fra.", "info");
    }
    let target = this.targetId ? this.entities.get(this.targetId) : undefined;
    if (!target || !this.isFoe(target) || target.dead) {
      const next = this.findTabTarget(null);
      if (!next) return showFeedback("Intet mål.");
      this.setTarget(next.id);
      target = next;
    }
    room.send(Msg.AutoAttack, { t: target.id } satisfies AutoAttack);
    showFeedback("Auto-angreb slået til.", "info");
  }

  /** Vælger en spiller eller et monster som mål (fx ved klik på gruppens ramme). */
  selectTarget(id: string) {
    if (this.entities.has(id)) this.setTarget(id);
  }

  requestRespawn() {
    this.room?.send(Msg.Respawn);
  }

  /** En handling i tasken; serveren svarer med den opdaterede taske. */
  inventoryAction(action: InventoryAction) {
    this.room?.send(Msg.InventoryAction, action);
  }

  toggleInventory(open = !getUiState().inventoryOpen) {
    setUiState({ inventoryOpen: open });
  }

  toggleSpellbook(open = !getUiState().spellbookOpen) {
    setUiState({ spellbookOpen: open });
  }

  /** Spilmesterskærmen (G): kun GM-konti får svar fra serveren; for andre sker der intet. */
  toggleGm(open = !getUiState().gmOpen) {
    this.gmWanted = open;
    if (open) this.room?.send(Msg.GmReportRequest);
    else setUiState({ gmOpen: false });
  }

  /** En handling fra G-skærmen (fortryd et kald, slet en note eller en bue); serveren svarer med en ny rapport. */
  gmCommand(action: GmCommand["action"], n: number) {
    this.room?.send(Msg.GmCommand, { action, n } satisfies GmCommand);
  }

  /** Henter rapporten igen, mens skærmen er åben. */
  refreshGm() {
    if (this.gmWanted) this.room?.send(Msg.GmReportRequest);
  }

  /** Til kompasset: retningen kameraet vender (radianer; 0 = nord (+z), π/2 = øst (-x)) og spillerens plads og højde. */
  compassInfo(): { heading: number; x: number; y: number; z: number } | null {
    const s = this.local?.body.state;
    return s ? { heading: -this.camera.yaw, x: s.x, y: s.y, z: s.z } : null;
  }

  /** Temperaturen, hvor man er, i hele grader. */
  temperature(): number {
    return Math.round(this.atmosphere.snow.air);
  }

  /** Spillerens plads i zonen (til kortet på spilmesterskærmen). */
  playerXZ(): { x: number; z: number } | null {
    const s = this.local?.body.state;
    return s ? { x: s.x, z: s.z } : null;
  }

  /** Mærkerne på minimappet i den zone, man er i: porte, steder, NPC'er, gruppen, andre spillere og monstre tæt på. */
  mapMarkers(): MapMarker[] {
    const me = this.playerXZ();
    const zone = this.zoneScene?.id;
    if (!me || !zone) return [];
    const { quests, inventory, self, factions, group } = getUiState();
    const progress = progressOf(quests, inventory, self?.level ?? 1, factions);
    const out: MapMarker[] = [];
    for (const p of Object.values(PLACES)) if (p.zone === zone) out.push({ kind: "place", x: p.x, z: p.z, name: p.name });
    for (const g of Object.values(GATES))
      if (gateZone(g) === zone) out.push({ kind: "gate", x: g.x, z: g.z, name: g.name, locked: unmet(g.requires, progress).length > 0 });
    for (const r of RESPAWN_POINTS) if (r.zone === zone) out.push({ kind: "home", x: r.x, z: r.z, name: `Hjemsten: ${r.name}${getUiState().home === r.id && !getUiState().homeFire ? "\nDu genopstår her" : ""}` });
    for (const { id, state: f } of this.campfires.all()) {
      const own = id === getUiState().homeFire;
      if (own || Math.hypot(f.x - me.x, f.z - me.z) <= SIGHT_RANGE) out.push({ kind: "fire", x: f.x, z: f.z, name: `Lejrbål (${f.owner})${own ? "\nDu genopstår her" : ""}` });
    }
    if (zone === "valley") {
      for (const [key, v] of Object.entries(getUiState().skills?.crafts?.mining?.veins ?? {})) {
        const [x = 0, z = 0] = key.split(",").map((n) => Number(n) / 10);
        const wait = Math.ceil((v.until - Date.now()) / 60_000);
        out.push({ kind: "vein", x, z, name: `Åre: ${MATERIALS[v.ore].name}${wait > 0 ? `\nTømt, klar om ${wait} min.` : ""}`, color: MATERIALS[v.ore].color, resting: wait > 0 });
      }
    }
    out.push(...this.npcs.mapMarkers());
    const allies = new Set(group?.members.map((m) => m.id));
    const tracking = this.tracking();
    const hunter = { ...me, level: self?.level ?? 1 };
    for (const e of this.entities.values()) {
      // Usynlige administratorer og sovende monstre må ikke røbes af kortet.
      if (e.id === this.selfId() || e.hidden || !e.view.root.visible) continue;
      const { x, z } = e.view.root.position;
      if (e.type === "player") out.push({ kind: allies.has(e.id) ? "group" : "player", x, z, name: e.name });
      else if (e.npc && !this.isFoe(e)) {
        // NPC'erne er allerede på kortet; byens egne vagter ses som dem, når de er tæt på.
        if (!NPCS[e.npc] && !e.dead && Math.hypot(x - me.x, z - me.z) <= SIGHT_RANGE) out.push({ kind: "npc", x, z, name: `${e.name} (vagt)`, quest: null });
      } else if (!e.dead) {
        const mark = monsterMarker({ kind: e.monsterKind, name: e.name, level: e.level, x, z }, hunter, tracking);
        if (mark) out.push(mark);
      }
    }
    return out;
  }

  /** Spillerens sporing, eller null for dem, der ikke kan spore. */
  tracking(): Tracking | null {
    const { self, skills } = getUiState();
    if (!self || !skills || !canTrack(self.model, self.level, null, activeLines({ skills, trial: null }))) return null;
    return { value: skillValue(skills.tracking.xp), boosted: !self.dead && decodeStatuses(self.statuses).some((s) => s.id === "tracking") };
  }

  /** Minimappet (M). */
  toggleMap(open = !getUiState().mapOpen) {
    setMapOpen(open);
  }

  toggleCharacter(open = !getUiState().characterOpen) {
    setUiState({ characterOpen: open });
  }

  /** Fagene (K). */
  toggleCrafts(open = !getUiState().craftsOpen) {
    setUiState({ craftsOpen: open });
  }

  /** Fagtasken (V). */
  toggleCraftBag(open = !getUiState().craftBagOpen) {
    setUiState({ craftBagOpen: open });
  }

  /** Åbner (eller lukker) værkstedet for et fag. */
  openWorkshop(workshop: WorkshopCraft | null) {
    setUiState({ workshop });
  }

  /** Har man en quest, der skal bruge genstanden? */
  questWants(item: string): boolean {
    return Object.keys(getUiState().quests?.active ?? {}).some((q) => QUESTS[q]?.objectives.some((o) => o.type === "collect" && o.item === item));
  }

  /** Et greb eller et valg i et fag; serveren svarer med arbejdets nye tilstand. */
  craftAction(action: CraftAction) {
    if (action.op === "mine" || action.op === "smith" || action.op === "act") setUiState({ workReadyAt: performance.now() + 1700 });
    this.room?.send(Msg.Craft, action);
  }

  /** Lukker et færdigt arbejde eller lægger et, der er i gang, fra sig. */
  stopWork() {
    if (!getUiState().work?.result) this.craftAction({ op: "stop" });
    setUiState({ work: null });
  }

  /** Fraktionsskemaet (O): anseelse og husene. */
  toggleFactions(open = !getUiState().factionsOpen) {
    setUiState({ factionsOpen: open });
  }

  /** Fordeler frie attributpoint; serveren svarer med de nye værdier. */
  spendPoints(add: Partial<Attributes>) {
    this.room?.send(Msg.SpendPoints, { add } satisfies SpendPoints);
  }

  private noResourceText(): string {
    const resource = CLASSES[this.localModel].resource;
    return resource === "mana" ? "Ikke nok mana." : resource === "rage" ? "Ikke nok raseri." : "Ikke nok energi.";
  }

  // --- NPC'er ---

  /** Taler med en NPC (åbner samtalen), hvis man står tæt nok på. */
  talkTo(npcId: string) {
    const npc = NPCS[npcId];
    const local = this.local;
    if (!npc || !local) return;
    const p = local.body.state;
    const at = this.npcs.spot(npc);
    if (!at) return showFeedback(`${npc.name} er slået ud og må lige komme på benene igen.`);
    if (Math.hypot(at.x - p.x, at.z - p.z) > NPC_INTERACT_RANGE) return showFeedback(`Du er for langt fra ${npc.name}.`);
    if (getUiState().self?.dead) return showFeedback(REJECT_TEXT.dead);
    this.npcs.face(npcId, p);
    this.setTarget(null);
    setUiState({ dialog: { npc: npcId, page: "talk" } });
  }

  /** Skifter side i samtalen (forside, quest, butik). Butikken åbner også tasken. */
  showDialog(dialog: DialogState | null) {
    if (!dialog) {
      this.savedBar = null;
      this.barLoaded = false;
      this.npcs.face(null);
      setUiState({ dialog: null });
      return;
    }
    setUiState({ dialog, ...(dialog.page === "shop" ? { inventoryOpen: true } : {}) });
  }

  questAction(action: QuestAction) {
    this.room?.send(Msg.QuestAction, action);
  }

  /** Slut dig til udsendingens hus eller forlad huset. */
  houseAction(action: HouseAction) {
    this.room?.send(Msg.House, action);
  }

  /** Linjerne hos træneren: træn, prøv eller stop prøven. */
  trainLines(request: LinesRequest) {
    this.room?.send(Msg.Lines, request);
  }

  clearSparring() {
    setUiState({ sparring: null });
  }

  /** Hvilke stilarter har en åbning mod målet lige nu, og er det for tæt på til kast og skud? Serveren regner det samme ud og bestemmer. */
  private updateOpenings() {
    const s = getUiState();
    const lines = activeLines(s);
    const me = this.local?.body.state;
    const target = this.targetId ? this.entities.get(this.targetId) : undefined;
    let open: AbilityId[] = [];
    const openEnds: Partial<Record<AbilityId, number>> = {};
    const at = target && !target.dead && this.isFoe(target) ? target.view.root.position : null;
    const tooClose = !!me && !!at && Math.hypot(at.x - me.x, at.y - me.y, at.z - me.z) < MIN_RANGED_DISTANCE;
    if (tooClose !== s.tooClose) setUiState({ tooClose });
    if (me && lines && s.self && !s.self.dead) {
      const foe = at ? target : undefined;
      const health = s.self.hp / Math.max(1, s.self.maxHp);
      // Den, en venlig evne ville gælde: en valgt makker, den, fjenden slår på, eller en selv.
      const ally = foe ? this.entities.get(foe.target ?? "") : target;
      const used = this.lastUsed;
      const mine = {
        reactionAgo: this.clock - this.reactedAt,
        used: used?.ability ?? null,
        usedKind: used ? ABILITIES[used.ability].kind : null,
        usedAgo: used ? this.clock - used.at : Infinity,
        health,
        allyHealth: ally?.type === "player" && !ally.dead ? ally.hp / Math.max(1, ally.maxHp) : health,
      };
      const last = foe && this.lastStrike?.target === foe.id ? this.lastStrike : null;
      const statuses = foe ? decodeStatuses(foe.statuses) : [];
      const context: OpeningContext = !foe ? { ...noEnemy, ...mine } : {
        ...mine,
        last: last?.ability ?? null,
        lastThrown: !!last && !!ABILITIES[last.ability].projectile,
        lastAgo: last ? this.clock - last.at : Infinity,
        venoms: statuses.filter((x) => STATUSES[x.id].venom).length,
        marks: marksOf(statuses.map((x) => x.id)),
        angle: angleFrom({ x: foe.view.root.position.x, z: foe.view.root.position.z, rotY: foe.view.root.rotation.y }, me),
        aside: foe.target !== this.room?.sessionId,
      };
      open = myAbilities(s).filter((id) => ABILITIES[id].opening && (foe || !needsEnemy(ABILITIES[id].opening)) && openingMet(ABILITIES[id].opening, context));
      for (const id of open) {
        const left = openingLeft(ABILITIES[id].opening, context);
        if (Number.isFinite(left)) openEnds[id] = performance.now() + left * 1000;
      }
    }
    // Et nyt slag kan forlænge en åbning, der allerede står der; små udsving mellem urene tæller ikke.
    const renewed = open.some((id) => Math.abs((openEnds[id] ?? 0) - (s.openEnds[id] ?? 0)) > 300);
    if (renewed || open.join() !== s.open.join()) setUiState({ open, openEnds });
  }

  /** Til kæderne og reaktionerne og til tallene på prøvepladsen. */
  private noteCombat(ev: CombatEvent, target: Entity | undefined) {
    const me = this.room?.sessionId;
    if (ev.t === me && (ev.k === "dodge" || ev.k === "parry" || ev.k === "block")) this.reactedAt = this.clock;
    if (ev.s !== me || ev.k !== "damage") return;
    // Lammende gift er både en evne og det, der tikker bagefter; den hører ikke til nogen kæde.
    if (isAbilityId(ev.a) && !isStatusId(ev.a) && ev.t === this.targetId) this.lastStrike = { ability: ev.a, target: ev.t, at: this.clock };
    if (target?.monsterKind !== SPARRING_KIND) return;
    const old = getUiState().sparring;
    const fresh = !old || this.clock - old.last > SPARRING_PAUSE;
    setUiState({ sparring: fresh ? { damage: ev.v, start: this.clock, last: this.clock } : { damage: old.damage + ev.v, start: old.start, last: this.clock } });
  }

  /** Linjerne er ændret (trænet, prøvet eller en krydsstil fundet): handlingslinjen følger med. */
  private linesChanged(apply: () => void) {
    const before = myAbilities(getUiState());
    apply();
    const after = myAbilities(getUiState());
    const { self } = getUiState();
    if (!self || !this.barLoaded || before.join() === after.join()) return;
    const learned = after.filter((id) => !before.includes(id));
    if (learned.length > 0 && !getUiState().trial && before.length > 0) addCombatLine(`Du har lært: ${learned.map((id) => ABILITIES[id].name).join(", ")}.`, "info", "skill");
    this.syncBar(self);
  }

  private onTrial({ ranks }: LineTrial) {
    const { bar, trial } = getUiState();
    if (ranks && !trial) this.barBeforeTrial = bar;
    if (!ranks) this.savedBar = this.barBeforeTrial ?? this.savedBar;
    if (!ranks) this.barBeforeTrial = null;
    this.linesChanged(() => setUiState({ trial: ranks, sparring: null }));
  }

  shopAction(action: ShopAction) {
    this.room?.send(Msg.Shop, action);
  }

  /** Vælg én af tingene fra den første sejr over en boss. */
  chooseBossGear(choice: BossChoice) {
    this.room?.send(Msg.BossChoice, choice);
  }

  toggleQuestLog(open = !getUiState().questLogOpen) {
    setUiState({ questLogOpen: open });
  }

  /** Drikker den drik, der passer bedst til de manglende livspoint. */
  usePotion() {
    const { inventory, self, potionReadyAt } = getUiState();
    if (!inventory || !self) return;
    if (self.dead) return showFeedback(REJECT_TEXT.dead);
    const potions = inventory.bag
      .map((s, i) => ({ i, heal: s ? (ITEMS[s.id]?.heal ?? 0) : 0 }))
      .filter((p) => p.heal > 0)
      .sort((a, b) => a.heal - b.heal);
    if (potions.length === 0) return showFeedback("Du har ingen drikke.");
    if (performance.now() < potionReadyAt) return showFeedback(REJECT_TEXT.cooldown);
    if (self.hp >= self.maxHp) return showFeedback("Du har allerede fuldt liv.");
    const missing = self.maxHp - self.hp;
    const best = potions.find((p) => p.heal >= missing) ?? potions[potions.length - 1]!;
    this.inventoryAction({ op: "use", i: best.i });
  }

  /** Spiser, drikker eller bruger genstanden på en plads på handlingslinjen. Resten af reglerne har serveren. */
  private useBarItem(id: ItemId) {
    const { inventory, potionReadyAt } = getUiState();
    if (!inventory) return;
    const def = ITEMS[id]!;
    const i = stackForBar(inventory.bag, id);
    if (i < 0) return showFeedback(`Du har ikke mere: ${def.name}.`);
    if ((def.heal || def.restore) && performance.now() < potionReadyAt) return showFeedback(REJECT_TEXT.cooldown);
    this.inventoryAction({ op: "use", i });
  }

  /** Lægger en drik, et måltid eller andet til forbrug fra tasken på en plads på handlingslinjen. */
  putItemOnBar(bagIndex: number, slot: number) {
    const stack = getUiState().inventory?.bag[bagIndex];
    if (!stack) return;
    if (!fitsBar(stack.id)) return showFeedback("Kun drikke, mad og andet, man bruger op, kan ligge der.");
    this.moveOnBar(null, slot, barItem(stack.id));
  }

  /** Samler bytte op fra et lig (det nærmeste, hvis intet er angivet). */
  takeLoot(monsterId?: string) {
    const room = this.room;
    const local = this.local;
    if (!room || !local) return;
    const p = local.body.state;
    const dist = (e: Entity) => e.view.root.position.distanceTo(new THREE.Vector3(p.x, p.y, p.z));
    let corpse = monsterId ? this.entities.get(monsterId) : undefined;
    if (!corpse) {
      corpse = [...this.entities.values()]
        .filter((e) => e.lootMarker)
        .sort((a, b) => dist(a) - dist(b))[0];
      if (!corpse) return showFeedback("Der er intet at samle op her.");
    }
    if (dist(corpse) > LOOT_RANGE) return showFeedback(REJECT_TEXT.range);
    room.send(Msg.TakeLoot, { m: corpse.id } satisfies TakeLoot);
  }

  /** Til debug-overlay og tests. */
  debugInfo(): { x: number; y: number; z: number; locomotion: Locomotion; target: string | null } | null {
    if (!this.local) return null;
    const s = this.local.body.state;
    return { x: s.x, y: s.y, z: s.z, locomotion: s.locomotion, target: this.targetId };
  }

  /** Til tests: alle monstre med position og livspoint. */
  debugMonsters() {
    return [...this.entities.values()]
      .filter((e) => e.type === "monster")
      .map((e) => ({ id: e.id, kind: e.monsterKind, hp: e.hp, dead: e.dead, ...e.view.root.position }));
  }

  // --- Opdatering pr. frame ---

  private update(dt: number) {
    this.clock += dt;
    this.updateOpenings();
    if (this.local) {
      this.local.update(dt);
      this.camera.update(this.local.renderPosition, dt);
      // Førsteperson: man ser ud af figurens øjne og ser ikke figuren selv.
      this.local.view.root.visible = !this.camera.firstPerson;
      this.followSun(this.local.renderPosition);
    } else if (this.arrivalPoint) {
      // Scenen indlæses omkring det sted, figuren kommer til at stå.
      const p = this.arrivalPoint;
      this.engine.camera.position.set(p.x, p.y + 3, p.z - 6);
      this.engine.camera.lookAt(p.x, p.y + 1.5, p.z);
      this.followSun(p);
    } else {
      // Til afprøvning uden login: langsom kameratur rundt om landsbypladsen (eller det sted, `?at=x,z` peger på).
      // `?view=afstand,højde,vinkel` fastholder kameraet (til afprøvning), fx `?view=8,1.7,90`.
      const view = (new URLSearchParams(location.search).get("view") ?? "").split(",").map(Number);
      const [dist = 28, height = 10, yaw] = view.length === 3 && view.every(Number.isFinite) ? view : [];
      this.idleOrbit = yaw !== undefined ? (yaw * Math.PI) / 180 : this.idleOrbit + dt * 0.05;
      const cam = this.engine.camera;
      const c = this.idleCenter();
      cam.position.set(c.x + Math.sin(this.idleOrbit) * dist, c.y + height, c.z + Math.cos(this.idleOrbit) * dist);
      cam.lookAt(c.x, c.y + Math.min(2, height * 0.6), c.z);
      this.followSun(c);
    }
    const now = performance.now();
    this.dancers.length = 0;
    for (const e of this.entities.values()) {
      e.remote?.update(now);
      if (this.isFar(e)) continue;
      const fighting = this.clock - (e.foughtAt ?? Number.NEGATIVE_INFINITY) < FIGHT_SECONDS;
      e.view.setFighting(fighting);
      if (e.monsterKind && MONSTERS[e.monsterKind]?.traits?.dances) this.dance(e, fighting);
      e.view.update(dt);
      this.trails.track(e.view);
      if (this.footprints && !e.dead) {
        const p = e.view.root.position;
        this.footprints.track(e.id, p.x, p.y, p.z);
      }
    }
    if (this.footprints) {
      const w = this.atmosphere.weather.now;
      // `?tracks=1` lader en usynlig vandrer gå i ring før login (til afprøvning af sporene).
      // De ældste spor (en hel runde, 12 s mellem hvert skridt) er ved at fyge til.
      if (!this.local && !this.tracksSeeded && new URLSearchParams(location.search).has("tracks")) {
        this.tracksSeeded = true;
        const c = this.idleCenter();
        for (let k = 0; k <= 48; k++) {
          const a = k * 0.13;
          const [x, z] = [c.x + Math.cos(a) * 3, c.z + Math.sin(a) * 3];
          // Som en figur ville stå: på terrænets trekanter.
          this.footprints.track("prøve", x, this.zoneScene?.id === "valley" ? groundAt(x, z) : ZONES[this.zoneScene?.id ?? "start"].height(x, z), z);
          this.footprints.update(12, w.rain, w.wind);
        }
      }
      const { snow, weather } = this.atmosphere;
      const seasonal = this.footprints.seasonal;
      this.footprints.update(dt, seasonal ? w.rain * weather.snow : w.rain, w.wind, seasonal ? Math.max(snow.melt, snow.cover < 0.2 ? 20 : 0) : 0);
    }
    for (let i = this.delayed.length - 1; i >= 0; i--) {
      if (this.delayed[i]!.at <= this.clock) this.delayed.splice(i, 1)[0]!.fn();
    }
    this.updateSky(dt);
    this.npcs.update(dt, this.engine.camera.position, !!this.room);
    this.folk.update(dt, {
      days: this.worldDays(), rain: this.atmosphere.weather.now.rain, eye: this.engine.camera.position, player: this.local?.body.state ?? null,
      live: !!this.room,
      monsters: [...this.entities.values()].filter((e) => e.type === "monster" && !e.dead && !e.npc).map((e) => e.view.root.position),
    });
    this.chatter.update(dt, this.worldDays(), this.local?.body.state ?? null, [...this.entities.values()].filter((e) => e.monsterKind && !e.hidden).map((e) => ({ id: e.id, kind: e.monsterKind!, view: e.view, busy: e.dead || !!e.target })));
    if (this.footprints) for (const f of this.folk.walkers()) this.footprints.track(f.id, f.x, f.y, f.z);
    this.places.update(dt);
    this.beacons.update(dt);
    // GM-konti: hent rapporten af og til, så begivenhedernes søjler står rigtigt (andre får intet svar).
    this.gmPoll -= dt;
    if (this.gmPoll <= 0 && this.room) {
      this.gmPoll = 20;
      this.room.send(Msg.GmReportRequest);
    }
    this.updateGates(dt);
    this.updateHomestone(dt);
    this.updateCampfires(dt);
    this.updateWork();
    this.updateDoors(dt);
    this.closeDialogIfFar();
    this.closeBankIfFar();
    this.projectiles.update(dt);
    this.spellFx.update(dt, this.engine.camera, this.engine.renderer.domElement.height);
    this.impacts.update(dt, this.engine.camera, this.engine.renderer.domElement.height);
    this.trails.update(dt);
    this.telegraphs.update(dt);
    this.publishBoss();
    this.floatingTexts.update(dt);
    this.lootMarkers.update(dt);
    const target = this.targetId ? this.entities.get(this.targetId) : undefined;
    this.targetRing.update(dt, target ? target.view.root.position : null, !!target && this.isFoe(target));
    this.updateStats(dt);
  }

  private updateStats(dt: number) {
    this.statsFrames++;
    this.statsTime += dt;
    if (this.statsTime < 0.5) return;
    setUiState({
      fps: Math.round(this.statsFrames / this.statsTime),
      drawCalls: this.engine.renderer.info.render.calls,
      perf: perf.enabled ? perf.sample() : null,
      correction: this.local?.lastCorrection ?? 0,
    });
    this.statsFrames = 0;
    this.statsTime = 0;
  }

  /** Skyggekameraet følger spilleren, så skyggerne er skarpe omkring figuren. */
  private followSun(center: THREE.Vector3) {
    this.sun.target.position.copy(center);
    this.sun.position.copy(center).addScaledVector(this.atmosphere.lightDir, 60);
  }

  private idleCenter(): THREE.Vector3 {
    const at = (new URLSearchParams(location.search).get("at") ?? "").split(",").map(Number);
    const x = at.length === 2 && at.every(Number.isFinite) ? at[0]! : 0;
    const z = at.length === 2 && at.every(Number.isFinite) ? at[1]! : 0;
    const zone = ZONES[this.zoneScene?.id ?? "start"];
    return this.idlePoint.set(x, zone.height(x, z), z);
  }

  /** Som {@link grassFeet}, med farten, så vandet kan slå ringe om svømmere. */
  private valleyFeet(dt: number) {
    return this.grassFeet().map((f, i) => {
      const id = `${i}`;
      const last = this.feetSeen.get(id);
      const moved = last && dt > 0 ? Math.hypot(f.x - last.x, f.z - last.z) / dt : 0;
      // Rækkefølgen kan skifte, når figurer passerer hinanden; et spring tæller ikke som fart.
      const speed = moved < 15 ? moved : 0;
      this.feetSeen.set(id, { x: f.x, z: f.z });
      return { ...f, speed };
    });
  }

  private readonly idlePoint = new THREE.Vector3();

  /** Serverens døgn (spilmesterens /tid); naturens, til serveren har sagt andet. */
  private clockSeen: ClockMessage | null = null;

  /** Døgnet er blevet stillet med /tid eller /dato, mens vi så på: nu gælder `?time=` i adressen ikke længere. */
  private clockMoved = false;

  /** Verdens tid i døgn: dato, klokken og månefase (se viewClock.ts). */
  worldDays(): number {
    return viewDays(Date.now(), location.search, this.clockSeen, this.clockMoved);
  }

  /** Himmel, lys og fakler følger døgnet. */
  private readonly weatherAudio = new WeatherAudio();
  private readonly music = new ZoneMusic();
  private readonly battleMusic = new BattleMusic();
  private readonly soundscape = new Soundscape();
  private readonly warDrums = new WarDrums();
  private readonly footsteps = new Footsteps();
  /** Kampens lyde. Egne lyde er midt i hovedet, de andres kommer fra den, der laver dem. */
  private readonly combatSounds = new CombatSounds((id) => this.entities.get(id), () => this.room?.sessionId);
  private readonly wetScenery = new WetScenery();

  /** Det vejr, klienten sidst fik at vide (null = endnu ikke). */
  private weatherSeen: WeatherId | null = null;

  /** Dem, der træder græsset ned: de levende figurer tættest på kameraet. `?tracks=1` stiller en usynlig i midten før login. */
  private grassFeet() {
    if (!this.plants && !this.valley) return [];
    const eye = this.engine.camera.position;
    const feet = [...this.entities.values()].filter((e) => !e.dead).map((e) => ({ ...xyz(e.view.root.position), radius: 0.55, away: e.view.root.position.distanceToSquared(eye) }));
    if (!this.local && new URLSearchParams(location.search).has("tracks")) feet.push({ ...xyz(this.idleCenter()), radius: 0.55, away: 0 });
    return feet.filter((f) => f.away < 1600).sort((a, b) => a.away - b.away);
  }

  /** Stedets egne lyde: dalen kender flod, skov og mølle; i Lindevang er der åbent land med træer. */
  private placeSounds(): PlaceSounds | undefined {
    const look = this.zoneScene && ZONES[this.zoneScene.id].look;
    const place = this.valley?.sounds(this.engine.camera.position) ?? (look === "outdoor" ? { foliage: foliageSound(season.day), water: 0, leaves: 0.4, mill: 0 } : undefined);
    if (!place) return undefined;
    const { snow } = this.atmosphere;
    // Nøgne træer suser ikke, og isen lukker for søens skvulp.
    return { ...place, leaves: place.leaves * place.foliage, water: place.water * (1 - 0.5 * snow.ice), drip: snow.melt };
  }

  /** Stedet, som dyrene ser det. Kun dalen har kort over skov, eng og vand; de små zoner er ens over det hele. */
  private habitat(): Habitat | null {
    if (!this.zoneScene || !this.atmosphere.outdoors) return null;
    const at = this.engine.camera.position;
    if (this.valley) return this.valley.habitat(at);
    const { look } = ZONES[this.zoneScene.id];
    const base = { look, forest: 0, meadow: 0, water: 0, lake: 0, town: 0, ruin: 0, highland: 0 };
    if (look === "outdoor") {
      const town = 1 - smooth(VILLAGE_FLAT_RADIUS, VILLAGE_BLEND_RADIUS + 20, Math.hypot(at.x, at.z));
      return { ...base, forest: 0.45, meadow: 0.5 * (1 - town), town };
    }
    if (look === "frost") return { ...base, forest: forestDensity(at.x, at.z), lake: Math.max(...FROST_LAKES.map((l) => 1 - smooth(l.r, l.r + 45, Math.hypot(at.x - l.x, at.z - l.z)))) };
    return base;
  }

  private readonly gaze = new THREE.Vector3();

  /** Dyrenes lyde efter stedet, datoen, solen og vejret. */
  private updateNature(phase: number, dt: number) {
    const ctx = this.weatherAudio.context;
    if (!ctx) return;
    const { camera } = this.engine;
    const { weather, snow } = this.atmosphere;
    const habitat = this.habitat();
    const mix = habitat && natureMix(habitat, { year: season.day, phase, warmth: snow.air, weather: weather.now, blizzard: weather.blizzard });
    const { x: dx, y: dy, z: dz } = camera.getWorldDirection(this.gaze);
    const zone = this.zoneScene ? ZONES[this.zoneScene.id] : null;
    const wetAt = (x: number, z: number) => (zone?.water?.(x, z) ?? null) !== null || (zone?.ice?.(x, z) ?? 0) > 0;
    this.soundscape.update(ctx, mix, { ...xyz(camera.position), dx, dy, dz }, dt, wetAt);
    this.doorAudio.update(ctx, camera.position);
    const fire = this.campfires.nearest(camera.position, 40, true)?.state;
    this.fireAudio.update(ctx, fire ? { x: fire.x, y: fire.y + 0.4, z: fire.z, size: flameSize(fire.fuel) } : null, camera.position, dt);
    this.warDrums.update(ctx, zone?.id === "valley" && dayName(phase) === "nat", camera.position, dt);
  }

  private updateSteps(dt: number) {
    const ctx = this.weatherAudio.context;
    if (!ctx || !this.local) return;
    const walkers = [...this.entities.values()].map((e): Walker => ({ id: e.id, own: e.view === this.local!.view, ...xyz(e.view.root.position), airborne: e.view.airborne, feet: e.dead ? null : e.view.footHeights() }));
    this.footsteps.update(ctx, walkers, this.local.renderPosition, dt, (w) => this.surfaceAt(w));
  }

  /** Underlaget, hvor en figur træder; null, når den svømmer. */
  private surfaceAt({ x, y, z }: Walker): Surface | null {
    if (!this.zoneScene) return null;
    const zone = ZONES[this.zoneScene.id];
    const depth = Math.max(0, (zone.water?.(x, z) ?? -Infinity) - y);
    if (depth > CHARACTER.wadeDepth) return null;
    const land = this.plants?.ground(x, z);
    const ground = this.valley?.ground(x, z) ?? { shade: land?.cover[1] ?? 0, bare: land?.cover[3] ?? 0, paving: land?.paving ?? 99, road: 99 };
    // Flisegulvet indenfor (6.167).
    const inside = zone.id === "valley" && underRoof(x, z);
    if (inside) ground.paving = 0;
    if (zone.id === "ravenwood" && Math.hypot(x - RAVEN_BRIDGE.x, z - RAVEN_BRIDGE.z) < RAVEN_BRIDGE.length / 2) ground.paving = -1;
    // Målt mod trekanterne, man går på: den regnede højde kan ligge et par decimeter fra dem på en skråning.
    const raised = y - (this.valley?.heightAt(x, z) ?? land?.height ?? zone.height(x, z));
    const near = (at: { x: number; z: number }, r: number) => Math.hypot(x - at.x, z - at.z) < r;
    const wooden = zone.id === "ravenwood"
      ? raised > 0.3 && near(BROOK_BRIDGE, BROOK_BRIDGE.length / 2 + 1)
      : this.valley
      ? raised > 0.3 && (near(LAKE_JETTY, LAKE_JETTY.length / 2 + 1) || near(FLODDAL_BRIDGE, FLODDAL_BRIDGE.length / 2 + 1))
      : zone.look === "frost" && FROST_CABINS.some((c) => near(c, CABIN_SIZE.sx / 2));
    const { snow } = this.atmosphere;
    // På plateauets blanke is lyder skoene som på sten.
    const cover = zone.look === "frost" ? 1 - (zone.ice?.(x, z) ?? 0) : inside ? 0 : snow.coverAt(y);
    const paving = zone.look === "frost" && cover < 0.5 ? -1 : ground.paving;
    return surfaceOf({ look: zone.look, depth, raised, wooden, snow: cover, ...ground, paving, leaves: groundLook(season.day).leaves });
  }

  private updateSky(dt: number) {
    const days = this.worldDays();
    // Alt herunder handler om lys og følger derfor solen, ikke klokken.
    const phase = solarPhase(days);
    setSeason(days, this.atmosphere.snow.cover);
    atmosphereSight.value = this.valley?.mood.air?.sight ?? 1;
    this.atmosphere.update(days, this.engine.camera, dt);
    // På Frostplateauet falder der sne, ikke regn: regnens lyd slås fra (vinden og tordenen bliver).
    const frost = this.zoneScene ? ZONES[this.zoneScene.id].look === "frost" : false;
    const weatherNow = this.atmosphere.weather.now;
    const day = 1 - this.atmosphere.darkness;
    this.weatherAudio.update(frost ? { ...weatherNow, rain: 0 } : { ...weatherNow, rain: weatherNow.rain * (1 - this.atmosphere.weather.snow) }, this.atmosphere.outdoors, dt, this.placeSounds(), this.atmosphere.weather.blizzard);
    this.updateNature(phase, dt);
    this.updateSteps(dt);
    const ctx = this.weatherAudio.context;
    if (ctx && this.local) this.combatSounds.update(ctx, this.entities.values(), this.local.renderPosition, !this.atmosphere.outdoors, dt);
    this.updateBattleMusic(dt);
    this.music.update(this.zoneScene?.id ?? null, phase, dt, this.battleMusic.presence);
    frostUniforms.uLight.value = 1 - this.atmosphere.darkness;
    updateFrostCabinLights(this.atmosphere.darkness, this.clock);
    this.trees?.update(this.clock, this.engine.camera.position, weatherNow.wind, 1 - this.atmosphere.darkness);
    this.plants?.setFeet(this.grassFeet());
    this.plants?.update(this.clock, this.engine.camera.position, weatherNow.wind, 1 - this.atmosphere.darkness, getUiState().arrival ? 40 : 1.5);
    this.workViews.breathe(this.clock, weatherNow.wind, this.atmosphere.darkness);
    this.fairyRings?.update(this.engine.camera.position, this.atmosphere.darkness, this.clock, dt, this.dancers);
    if (this.valley) {
      const { camera, renderer, scene } = this.engine;
      this.valley.update({
        hurry: getUiState().arrival !== null,
        time: this.clock,
        dt,
        camera: camera.position,
        weather: weatherNow,
        day,
        sun: this.atmosphere.sun,
        sunDir: this.atmosphere.trueDir,
        sky: (scene.fog ?? this.atmosphere.sun).color,
        // Et punkt på 1 m i 1 m's afstand fylder så mange pixels.
        pixels: renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))),
        feet: this.valleyFeet(dt),
        ice: this.atmosphere.snow.ice,
      });
    }
    // Frostlyset: skyskygger, skovens mørke, dis, solstråler og alfemagi.
    frostLight.enabled = frost && isRealistic();
    if (frostLight.enabled) {
      const sun = this.atmosphere.sun;
      frostLight.time = this.clock;
      frostLight.day = 1 - this.atmosphere.darkness;
      frostLight.lightDir.copy(this.atmosphere.trueDir);
      frostLight.moon = this.atmosphere.darkness > 0.5;
      frostLight.lightColor.copy(sun.color).multiplyScalar(Math.min(sun.intensity, 3) / 2);
      frostLight.cover = weatherNow.cover;
      frostLight.snow = weatherNow.rain;
      frostLight.veil = skyVeil(weatherNow);
      frostLight.wind = weatherNow.wind;
      frostLight.haze = hazeAmounts("frost", phase, weatherNow, this.atmosphere.weather.blizzard);
      if (this.engine.scene.fog) frostLight.fogColor.copy(this.engine.scene.fog.color);
    }
    // Den volumetriske tåge: disen følger døgnet og vejret, og solens skygger giver strålerne.
    volumetricFog.amounts = this.zoneScene && volumetricFog.land ? fogAmounts(ZONES[this.zoneScene.id].look, phase, weatherNow, this.atmosphere.weather.blizzard) : null;
    volumetricFog.follow(this.engine.camera.position);
    if (volumetricFog.amounts) {
      const { look } = ZONES[this.zoneScene!.id];
      volumetricFog.haze = hazeAmounts(look, phase, weatherNow, this.atmosphere.weather.blizzard);
      volumetricFog.hazeGround = hazeGround(look, this.valley?.mood.air);
      if (this.valley) volumetricFog.amounts = fogMood(volumetricFog.amounts, this.valley.mood);
      volumetricFog.time = this.atmosphere.weather.time;
      volumetricFog.wind = weatherNow.wind;
      volumetricFog.sun = this.atmosphere.sun;
      volumetricFog.lightDir.copy(this.atmosphere.trueDir);
      if (this.engine.scene.fog) volumetricFog.sky.copy(this.engine.scene.fog.color);
    }
    // Huse, sten og planter bliver våde i regnen; indendørs og i sneen er de tørre.
    if (this.zoneScene && isRealistic()) this.wetScenery.update(this.zoneScene.root, frost || !this.atmosphere.outdoors ? 0 : this.atmosphere.wetness.wet, dt);
    // Farvetonen: hver zonetype har sin, og udendørs følger den døgnet og vejret.
    if (this.zoneScene) colorGrade.update(ZONES[this.zoneScene.id].look, phase, weatherNow, dt, this.valley?.mood);
    const p = this.local?.renderPosition ?? this.engine.camera.position;
    this.zoneScene?.torches.update(this.clock, this.atmosphere.darkness, p);
    updateHeldTorches(this.clock, this.atmosphere.darkness, p);
  }

  // --- Netværk ---

  private bindRoom(room: ZoneRoom, physics: ZonePhysics) {
    const callbacks = Callbacks.get(room);
    let initialSync = true;

    callbacks.listen("zoneId", (zoneId) => setUiState({ zoneId }));
    // En dør, der åbnes eller lukkes, gælder med det samme for det, klienten selv regner ud: gang, kamera og blikke.
    callbacks.listen("openDoors", (open) => physics.setOpenDoors(this.doors.setOpen(open)));

    // onChange kan kaldes, mens en opdatering stadig afkodes (fx ny position
    // men gammelt `ack`). Derfor noteres ændrede figurer her og behandles
    // først i onStateChange, når hele opdateringen er læst.
    const changed = new Map<string, () => void>();
    room.onStateChange(() => {
      for (const apply of changed.values()) apply();
      changed.clear();
      initialSync = false;
    });

    callbacks.onAdd("campfires", (fire, id) => {
      this.campfires.add(id, fire, !initialSync);
      callbacks.onChange(fire, () => changed.set(`bål:${id}`, () => this.campfires.changed(id)));
    });
    callbacks.onRemove("campfires", (_fire, id) => this.campfires.remove(id));

    callbacks.onAdd("players", (player, sessionId) => {
      const model = isCharacterModel(player.model) ? player.model : "knight";
      const isLocal = sessionId === room.sessionId;
      const view = new CharacterView({
        id: sessionId,
        name: player.name,
        level: player.level,
        kind: { type: "player", model, appearance: decodeAppearance(player.appearance) },
        isLocal,
      });
      this.engine.scene.add(view.root);
      const entity: Entity = {
        id: sessionId,
        type: "player",
        view,
        remote: null,
        name: player.name,
        level: player.level,
        hp: player.hp,
        maxHp: player.maxHp,
        dead: player.dead,
        statuses: player.statuses,
        target: player.target,
        model,
      };
      this.entities.set(sessionId, entity);
      this.applyStats(entity, player);

      if (isLocal) {
        this.localModel = model;
        setUiState({ playerName: player.name });
        const send = (inputs: WireInput[]) => room.send(Msg.Input, { inputs } satisfies InputPacket);
        const local = new LocalPlayer(physics, view, this.keyboard, this.camera, send, serverCharacterState(player));
        // Under indlæsningen kan man ikke se verden, og så står figuren stille.
        local.frozen = getUiState().arrival !== null;
        this.local = local;
        this.updateSelf(player);
        callbacks.onChange(player, () =>
          changed.set(sessionId, () => {
            local.reconcile(serverCharacterState(player));
            this.applyStats(entity, player);
            this.updateSelf(player);
          }),
        );
      } else {
        const remote = new RemotePlayer(view);
        entity.remote = remote;
        const snapshot = () => ({
          x: player.x,
          y: player.y,
          z: player.z,
          rotY: player.rotY,
          locomotion: asLocomotion(player.locomotion),
        });
        remote.push(snapshot());
        callbacks.onChange(player, () =>
          changed.set(sessionId, () => {
            remote.push(snapshot());
            this.applyStats(entity, player);
          }),
        );
      }
      setUiState({ playerCount: room.state.players.size });
    });

    callbacks.onRemove("players", (_player, sessionId) => {
      changed.delete(sessionId);
      this.removeEntity(sessionId);
      setUiState({ playerCount: room.state.players.size });
    });

    const addMonster = (monster: MonsterState, id: string) => {
      const kind: MonsterKind = monster.kind;
      const def = MONSTERS[kind];
      if (!def) {
        // Serveren har et monster, klienten ikke kender (fx nyoprettet i databasen, efter klienten hentede indholdet).
        console.warn(`Ukendt monster "${kind}": opdater siden for at se det.`);
        return;
      }
      // Menneskemonstre fødes som en klasse; den står i navnet, fx "Landstryger (Ridder)".
      const cls = isCharacterModel(monster.cls) ? monster.cls : undefined;
      // Klassen holdes hemmelig: den ses kun på figurens våben og udstyr, ikke i navnet.
      const npc = monster.npc;
      const name = npc ? guardName(npc, def) : def.name;
      // Monstre med flere udseender (frostalfernes mand og kvinde) får altid det samme ud fra id'et.
      const model = def.models || isGoblin(def) ? monsterModelFor(def, id, cls) : undefined;
      const person = !npc && isRealistic() && isHumanFoe(def) ? foePerson(def, id, cls) : undefined;
      const view = npc
        ? guardView(id, npc, def, monster.level, seasonOf(this.worldDays()))
        : new CharacterView({ id, name, level: monster.level, kind: { type: "monster", kind, cls, model }, person, lazy: true });
      this.engine.scene.add(view.root);
      const remote = new RemotePlayer(view);
      const entity: Entity = {
        id,
        type: "monster",
        view,
        remote,
        name,
        level: monster.level,
        hp: monster.hp,
        maxHp: monster.maxHp,
        dead: monster.dead,
        statuses: monster.statuses,
        target: monster.target,
        monsterKind: kind,
        monsterCls: cls,
        look: model,
        ...(npc ? { npc } : {}),
      };
      this.entities.set(id, entity);
      if (this.lootable.has(id)) this.setLootable(entity, true);
      const snapshot = () => ({
        x: monster.x,
        y: monster.y,
        z: monster.z,
        rotY: monster.rotY,
        locomotion: asLocomotion(monster.locomotion),
      });
      remote.push(snapshot());
      remote.update();
      this.applyStats(entity, monster);
      if (npc && !monster.dead) this.linkGuard(entity, true);
      // Monstre der dukker op, mens man er i zonen, kravler op af jorden.
      if (!initialSync && !monster.dead && !npc) view.playSpawn();
      const forget = callbacks.onChange(monster, () =>
        changed.set(id, () => {
          // Et bidt menneske er blevet til en varulv (MonsterTraits.turns), eller omvendt: figuren skiftes ud.
          if (monster.kind !== kind) {
            forget();
            this.replaceMonster(id, () => addMonster(monster, id));
            const now = this.entities.get(id);
            if (now && MONSTERS[kind]?.traits?.turns?.into === monster.kind) this.combatSounds.turned(now);
            return;
          }
          remote.push(snapshot());
          this.applyStats(entity, monster);
        }),
      );
    };
    callbacks.onAdd("monsters", addMonster);

    callbacks.onRemove("monsters", (_monster, id) => {
      changed.delete(id);
      this.removeEntity(id);
    });

    room.onMessage(Msg.Transfer, (msg: { zone?: unknown }) => {
      if (isZoneId(msg?.zone)) this.beginTransfer(msg.zone);
    });
    room.onMessage(Msg.Chat, (msg: ChatMessage) => addChatLine(msg.from, msg.text, { channel: msg.channel, to: msg.to, topic: msg.topic }));
    room.onMessage(Msg.Bank, (bank: BankSnapshot | null) => setUiState({ bank }));
    room.onMessage(Msg.Trade, (trade: TradeSnapshot | null) => setUiState({ trade }));
    room.onMessage(Msg.Group, (group: GroupSnapshot | null) => setUiState({ group }));
    room.onMessage(Msg.GroupInvite, (invite: GroupInvite | null) =>
      setUiState({ invite: invite ? { from: invite.from, until: performance.now() + invite.seconds * 1000 } : null }),
    );
    room.onMessage(Msg.Combat, (ev: CombatEvent) => this.onCombat(ev));
    room.onMessage(Msg.Heavy, (ev: HeavyEvent) => this.onHeavy(ev));
    room.onMessage(Msg.Tactic, (ev: TacticEvent) => this.onTactic(ev));
    room.onMessage(Msg.Xp, (ev: XpEvent) => this.onXp(ev));
    room.onMessage(Msg.Inventory, (inventory: InventorySnapshot) => {
      this.reportCollectProgress(getUiState().inventory, inventory);
      setUiState({
        inventory,
        potionReadyAt: performance.now() + inventory.potionCooldown * 1000,
        torchOutAt: inventory.torch ? performance.now() + inventory.torch * 1000 : 0,
      });
      this.refreshQuestMarkers();
    });
    room.onMessage(Msg.Quests, (quests: QuestLogData) => {
      this.reportKillProgress(getUiState().quests, quests);
      setUiState({ quests });
      this.refreshQuestMarkers();
    });
    room.onMessage(Msg.Home, (msg: HomeMessage) => setUiState({ home: msg.point, homeFire: msg.fire ?? null }));
    room.onMessage(Msg.Factions, (msg: FactionSnapshot) => {
      setUiState({ factions: msg.standings });
      this.refreshQuestMarkers();
    });
    room.onMessage(Msg.Work, (work: WorkSnapshot | null) => setUiState({ work }));
    room.onMessage(Msg.WorkEvent, (ev: WorkEvent) => this.onWork(ev));
    room.onMessage(Msg.Skills, (skills: Skills) => this.linesChanged(() => setUiState({ skills })));
    room.onMessage(Msg.Trial, (trial: LineTrial) => this.onTrial(trial));
    room.onMessage(Msg.Generated, (content: ClientContent) => {
      applyClientContent(content);
      this.npcs.rebuild();
      this.places.rebuild();
      this.refreshQuestMarkers();
    });
    room.onMessage(Msg.Houses, (msg: HouseSnapshot) => setUiState({ houses: msg, housesAt: Date.now() }));
    room.onMessage(Msg.GmReport, (msg: GmReport) => {
      setUiState(this.gmWanted ? { gmReport: msg, gmOpen: true } : { gmReport: msg });
      this.beacons.setEvents(msg.events);
    });
    room.onMessage(Msg.Attributes, (msg: AttributeSnapshot) => setUiState({ attributes: msg.spent }));
    room.onMessage(Msg.Loot, (ev: LootAvailable) => {
      if (ev.available) this.lootable.add(ev.m);
      else this.lootable.delete(ev.m);
      const e = this.entities.get(ev.m);
      if (e) this.setLootable(e, ev.available);
    });
    room.onMessage(Msg.Received, (ev: Received) => this.onReceived(ev));
    room.onMessage(Msg.Notice, (msg: Notice) => showFeedback(msg.text));
    // Vejret: serveren bestemmer; ?weather=storm i adressen fastholder det (til afprøvning).
    room.onMessage(Msg.Weather, (msg: WeatherMessage) => {
      if (weatherOverride() || !isWeatherId(msg.id)) return;
      const first = this.weatherSeen === null;
      if (msg.id !== this.weatherSeen) {
        this.atmosphere.setWeather(msg.id, first);
        if (!first) addChatLine(null, `☁ Vejret skifter: ${WEATHER_NAMES[msg.id]}.`);
        this.weatherSeen = msg.id;
      }
    });
    // Døgnet: spilmesteren kan stille det for alle (/tid og /dato); en linje i chatten, når det ændres undervejs.
    room.onMessage(Msg.Clock, (msg: ClockMessage) => {
      if (!msg || typeof msg.offsetMs !== "number") return;
      const before = this.clockSeen;
      this.clockSeen = msg;
      if (before && (before.offsetMs !== msg.offsetMs || before.frozen !== msg.frozen)) {
        this.clockMoved = true;
        const days = this.worldDays();
        const at = `den ${dateText(days)} kl. ${clockText(phaseOf(days))}, ${moonPhase(days).name}`;
        addChatLine(null, msg.by === "natur" ? `🕐 Tiden følger naturen igen. Det er ${at}.` : `🕐 Spilmesteren drejer på tiden: det er ${at}${msg.frozen !== null ? ", og tiden står stille" : ""}.`);
      }
    });
    room.onMessage(Msg.Bar, (saved: unknown) => {
      this.savedBar = Array.isArray(saved)
        ? Array.from({ length: ACTION_BAR_SLOTS }, (_, i) => (isAbilityId(saved[i]) || itemOfBar(saved[i]) ? (saved[i] as BarSlot) : null))
        : null;
      this.barLoaded = true;
      const self = getUiState().self;
      if (self) this.syncBar(self);
    });
    room.onMessage(Msg.Spell, (ev: SpellEvent) => this.onSpell(ev));
    room.onMessage(Msg.Cast, (ev: CastEvent) => {
      if (ev.d > 0) {
        const now = performance.now();
        setUiState({ cast: { a: ev.a, start: now, end: now + ev.d * 1000 } });
      } else setUiState({ cast: null });
    });
    room.onMessage(Msg.AbilityRejected, (msg: AbilityRejected) => {
      // Serveren sagde nej: nulstil den nedkøling, vi startede for tidligt.
      const cooldowns = getUiState().cooldowns;
      const ends = { ...cooldowns.ends };
      delete ends[msg.a as AbilityId];
      setUiState({ cooldowns: { gcdStart: 0, gcdEnd: 0, ends } });
      setUiState({ cast: null });
      showFeedback(msg.reason === "resource" ? this.noResourceText() : (REJECT_TEXT[msg.reason] ?? REJECT_TEXT.unknown));
    });

    const measurePing = () => {
      try {
        room.ping((ms) => setUiState({ ping: Math.round(ms) }));
      } catch {
        // forbindelsen er midlertidigt tabt; vi prøver igen næste gang
      }
    };
    measurePing();
    this.pingTimer = setInterval(measurePing, 3000);

    // Lidt længere tålmodighed end standard (15 forsøg, op til 5 s mellem): ca. 30 s i alt.
    room.reconnection.maxRetries = 12;
    room.onDrop(() => {
      if (this.local) this.local.frozen = true;
      setUiState({ reconnecting: true, ping: null });
    });
    room.onReconnect(() => {
      if (this.local) this.local.frozen = getUiState().arrival !== null;
      setUiState({ reconnecting: false });
      measurePing();
    });

    room.onLeave((code) => {
      setUiState({ reconnecting: false });
      if (this.pingTimer) clearInterval(this.pingTimer);
      for (const e of this.entities.values()) {
        if (e.lootMarker) this.lootMarkers.remove(e.lootMarker);
        if (e.npc) this.linkGuard(e, false);
        e.view.dispose();
      }
      this.entities.clear();
      this.telegraphs.clear();
      setUiState({ trade: null, bank: null });
      this.local?.dispose();
      this.local = null;
      this.room = null;
      this.targetId = null;
      this.lootable.clear();
      const transfer = this.transferTo;
      this.transferTo = null;
      if (transfer) {
        // En overgang er ikke en afbrydelse: bliv i spillet og gå ind i den nye zone.
        setUiState({ playerCount: 0, ping: null, self: null, target: null, cast: null, dialog: null, deadSince: null });
        this.npcs.face(null);
        this.campfires.clear();
        setUiState({ gate: null, door: null, homestone: null, campfire: null, homeFire: null, work: null, workSpot: null, workshop: null });
        this.enterZone(transfer).catch((err) => this.arrivalFailed(err));
        return;
      }
      this.session = null;
      this.endArrival();
      this.rest();
      setUiState({
        status: "idle",
        error: describeLeave(code),
        playerCount: 0,
        ping: null,
        self: null,
        target: null,
        deadSince: null,
        cooldowns: { gcdStart: 0, gcdEnd: 0, ends: {} },
        cast: null,
        bar: Array<BarSlot | null>(ACTION_BAR_SLOTS).fill(null),
        inventory: null,
        inventoryOpen: false,
        potionReadyAt: 0,
        quests: null,
        dialog: null,
        questLogOpen: false,
        attributes: null,
        skills: null,
        characterOpen: false,
        factionsOpen: false,
        spellbookOpen: false,
        craftsOpen: false,
        craftBagOpen: false,
        workshop: null,
        work: null,
        workSpot: null,
      });
      this.npcs.face(null);
      this.npcs.updateMarkers(null, null, 1);
      this.campfires.clear();
      setUiState({ gate: null, door: null, homestone: null, home: null, campfire: null, homeFire: null });
    });
  }

  /** Opdaterer navneskilt, død og (hvis det er målet) målrammen. */
  private applyStats(entity: Entity, s: PlayerState | MonsterState) {
    this.combatSounds.changed(entity, s);
    entity.hp = s.hp;
    entity.maxHp = s.maxHp;
    entity.level = s.level;
    entity.statuses = s.statuses;
    entity.target = s.target;
    if (entity.type === "player") entity.view.setOrb(!s.dead && decodeStatuses(s.statuses).some((x) => x.id === "light_orb") ? (entity.model ?? "mage") : null);
    entity.view.setHaste(!s.dead && decodeStatuses(s.statuses).some((x) => x.id === "swiftness"));
    // Administratorens usynlighed: andre spillere ser ikke figuren (ejeren ser den selv).
    if (entity.type === "player" && entity.remote) entity.view.root.visible = !(s as PlayerState).invisible;
    entity.view.setHealth(s.hp, s.maxHp);
    if (entity.type === "monster") entity.poise = (s as MonsterState).poise;
    if (entity.type === "monster") entity.view.setStaggered(!s.dead && decodeStatuses(s.statuses).some((x) => x.id === "exposed"));
    entity.view.setLevel(s.level);
    entity.equipment = { ...NO_EQUIPMENT, mainHand: s.mainHand, offHand: s.offHand, head: s.head, chest: s.chest, legs: s.legs };
    if (entity.type === "player") {
      const { shoulders, back, arms, hands, waist, feet } = s as PlayerState;
      Object.assign(entity.equipment, { shoulders, back, arms, hands, waist, feet });
    } else if (entity.npc) entity.equipment.feet = guardFeet(entity.npc);
    if (!entity.workingUntil) entity.view.setEquipment(entity.equipment);
    if (entity.dead !== s.dead) {
      entity.dead = s.dead;
      if (s.dead) {
        this.stopHeavy(entity, false);
        this.stopSpell(entity);
        if (getUiState().boss?.id === entity.id) this.battleMusic.victory();
      }
      if (!s.dead) entity.falling = false;
      if (!entity.falling) entity.view.setDead(s.dead);
      if (entity.npc && s.dead) this.linkGuard(entity, false);
    }
    // Sovende monstre (Jomfruen, kolossen, ridderne) og en opløst boss ses ikke; de træder frem, når de vågner.
    if (entity.type === "monster") {
      const hidden = (s as MonsterState).hidden;
      if (entity.hidden !== hidden) {
        const waking = entity.hidden === true && !hidden;
        entity.hidden = hidden;
        entity.view.root.visible = !hidden;
        if (waking && !s.dead) entity.view.playSpawn();
        if (hidden && entity.id === this.targetId) this.setTarget(null);
      }
    }
    if (entity.id === this.targetId) this.publishTarget();
  }

  /** Hvor langt kameraet ser; kun de store zoner følger valget af synsafstand. */
  private applySight() {
    const { camera } = this.engine;
    const tiles = !!this.zoneScene && !!ZONES[this.zoneScene.id].tiles;
    Object.assign(camera, tiles ? { near: VALLEY_NEAR, far: viewProfile().sight } : { near: 0.1, far: 500 });
    camera.updateProjectionMatrix();
  }

  private dance(e: Entity, fighting: boolean) {
    const dancing = !fighting && !e.target && !e.dead;
    // Hver anden snurrer på skift (6.183); nummeret i id'et følger pladsen i ringen.
    e.view.setPose(dancing ? (Number(e.id.replace(/\D/g, "")) % 2 ? "Human_RingDance2" : "Human_RingDance") : null, this.clock);
    if (dancing) this.dancers.push(e.view);
  }

  /** I en stor zone tages figurer langt væk ud af scenen, så de hverken tegnes eller bevæges. */
  private isFar(e: Entity): boolean {
    if (!ZONES[this.zoneScene?.id ?? "start"].tiles || (e.type === "player" && !e.remote)) {
      e.view.load();
      return false;
    }
    const { root } = e.view;
    const eye = this.engine.camera.position;
    const far = Math.hypot(root.position.x - eye.x, root.position.z - eye.z) > viewProfile().figures;
    if (far) root.removeFromParent();
    else {
      e.view.load();
      if (!root.parent) this.engine.scene.add(root);
    }
    return far;
  }

  private updateSelf(p: PlayerState) {
    const prev = getUiState();
    const self: SelfInfo = {
      name: p.name,
      model: this.localModel,
      level: p.level,
      xp: p.xp,
      xpToNext: xpToNextLevel(p.level),
      hp: p.hp,
      maxHp: p.maxHp,
      resource: p.resource,
      maxResource: p.maxResource,
      combo: p.combo,
      statuses: p.statuses,
      dead: p.dead,
      auto: p.auto,
    };
    if (this.local) this.local.speedScale = speedScaleOf(self.statuses);
    if (shallowEqual(prev.self, self)) return;
    const deadSince = p.dead ? (prev.self?.dead ? prev.deadSince : performance.now()) : null;
    setUiState({ self, deadSince });
    if (prev.self?.level !== self.level) this.refreshQuestMarkers();
    if (prev.self) this.reportNewAbilities(prev.self, self);
    if (this.barLoaded && (prev.self?.level !== self.level || prev.self?.name !== self.name)) this.syncBar(self);
    if (self.dead && prev.dialog) this.showDialog(null);
  }

  /** "Du har lært: …" når et nyt niveau giver nye evner. */
  private reportNewAbilities(before: SelfInfo, after: SelfInfo) {
    if (before.name !== after.name || before.level === after.level) return;
    const { skills, trial } = getUiState();
    const known = (self: SelfInfo) => myAbilities({ self, skills, trial });
    const had = new Set(known(before));
    const learned = known(after).filter((id) => !had.has(id));
    if (learned.length > 0) addCombatLine(`Du har lært: ${learned.map((id) => ABILITIES[id].name).join(", ")}.`, "info", "skill");
  }

  /** Lægger evner på linjen: gemt opsætning, nye evner på første ledige plads, ukendte væk. */
  private syncBar(self: SelfInfo) {
    const { skills, trial } = getUiState();
    const known = myAbilities({ self, skills, trial }).filter((id) => !ABILITIES[id].on);
    const bar = this.savedBar ?? getUiState().bar;
    const next = bar.map((id) => (id && (itemOfBar(id) || known.includes(id as AbilityId)) ? id : null));
    for (const id of known) {
      if (next.includes(id)) continue;
      const free = next.indexOf(null);
      if (free >= 0) next[free] = id;
    }
    this.setBar(next);
    this.savedBar = next;
  }

  private setBar(bar: Array<BarSlot | null>) {
    setUiState({ bar });
    this.savedBar = bar;
    this.room?.send(Msg.Bar, bar);
  }

  /** Flytter en evne eller genstand på linjen: fra en plads (eller evnebogen, `from` = null) til en anden; bytter hvis optaget. */
  moveOnBar(from: number | null, to: number | null, id: BarSlot) {
    const bar = [...getUiState().bar];
    if (to === null) {
      if (from !== null) bar[from] = null;
    } else {
      const displaced = bar[to] ?? null;
      // En evne eller genstand ligger kun ét sted.
      const old = bar.indexOf(id);
      if (old >= 0) bar[old] = from !== null ? displaced : null;
      bar[to] = id;
      if (from !== null && old < 0) bar[from] = displaced;
    }
    this.setBar(bar);
  }

  private refreshQuestMarkers() {
    const { quests, inventory, self } = getUiState();
    this.npcs.updateMarkers(quests, inventory, self?.level ?? 1, getUiState().factions);
  }

  /** Portene lyser, og står man ved en, vises hvad der skal til (eller at man kan gå igennem). */
  private updateGates(dt: number) {
    const { quests, inventory, self } = getUiState();
    const progress = progressOf(quests, inventory, self?.level ?? 1, getUiState().factions);
    this.gates.update(dt, progress, this.engine.camera);
    const p = this.local?.body.state;
    const gate = p && !self?.dead ? nearestGate(p, 0, this.zoneScene?.id ?? "start") : undefined;
    const missing = gate ? unmet(gate.requires, progress) : [];
    const next: GateHint | null = gate
      ? { id: gate.id, name: gate.name, open: missing.length === 0, missing: describeRequirements(missing) }
      : null;
    const prev = getUiState().gate;
    if (prev?.id !== next?.id || prev?.open !== next?.open || prev?.missing !== next?.missing) setUiState({ gate: next });
  }

  /** Runerne om hjemstenene, og stenen, man står ved. */
  private updateHomestone(dt: number) {
    const { home, homeFire, self, homestone } = getUiState();
    this.homestones.update(dt, homeFire ? null : home);
    const p = this.local?.body.state;
    const next = p && self && !self.dead ? (nearestHomestone(p, this.zoneScene?.id ?? "start")?.id ?? null) : null;
    if (next !== homestone) setUiState({ homestone: next });
  }

  /** Bålene, og det, man står ved. */
  private updateCampfires(dt: number) {
    this.campfires.update(dt, this.engine.camera.position);
    const { self, campfire: prev, homeFire, inventory } = getUiState();
    const p = this.local?.body.state;
    const near = p && self && !self.dead ? this.campfires.nearest(p, CAMPFIRE_RANGE) : null;
    if (!near) {
      if (prev) setUiState({ campfire: null });
      return;
    }
    const { fuel, owner } = near.state;
    const own = near.id === homeFire;
    const wood = inventory?.bag.some((s) => s?.id === FIREWOOD) ?? false;
    const act = fuel > 0 && !own ? "home" : wood && fuel <= CAMPFIRE_MAX - CAMPFIRE_PER_LOG / 2 ? "feed" : null;
    const minutes = Math.ceil(fuel / 60);
    if (prev?.id !== near.id || prev.minutes !== minutes || prev.act !== act || prev.own !== own) setUiState({ campfire: { id: near.id, owner, minutes, act, own } });
  }

  /** Vælg bålet, man står ved, eller læg brænde på det. Bytte lige ved siden af går forud. */
  useCampfire(): boolean {
    const { campfire } = getUiState();
    const p = this.local?.renderPosition;
    if (!campfire?.act || !p || !this.room) return false;
    for (const e of this.entities.values()) if (e.lootMarker && e.view.root.position.distanceTo(p) <= LOOT_RANGE) return false;
    this.room.send(Msg.Campfire, { fire: campfire.id, act: campfire.act } satisfies CampfireAction);
    return true;
  }

  private readonly workViews: WorkViews;
  /** Samme grænse som serverens. */
  private isNight(): boolean {
    return dayName(solarPhase(this.worldDays())) === "nat";
  }

  private nextWorkCheck = 0;
  /** Klippen eller ambolten, man står ved, og de figurer, der lægger redskabet fra sig igen. */
  private updateWork() {
    for (const e of this.entities.values()) {
      if (!e.workingUntil || this.clock < e.workingUntil) continue;
      e.workingUntil = undefined;
      e.view.setTools([]);
      if (e.equipment) e.view.setEquipment(e.equipment);
    }
    if (this.clock < this.nextWorkCheck) return;
    this.nextWorkCheck = this.clock + 0.2;
    const { self, workSpot, workshop, work, skills } = getUiState();
    const p = this.local?.body.state;
    const here = p && self && !self.dead && this.zoneScene?.id === "valley" ? p : null;
    const spot = here && this.spotAt(here, skills);
    if (spot !== workSpot) setUiState({ workSpot: spot });
    const talk = (here && spot && this.npcInReach(here)?.name) || null;
    if (talk !== getUiState().workTalk) setUiState({ workTalk: talk });
    if (workshop && !work && !(here && (this.shopDistance(here, workshop) <= workshopOf(workshop)!.range + 2 || (workshop === "cooking" && this.campfires.nearest(here, COOK_RANGE, true))))) setUiState({ workshop: null });
    this.workViews.update(here, !!here && this.isNight(), skills);
  }

  /** Den, F taler med her; står man nærmest et værksted, er det ingen. */
  private npcInReach(p: { x: number; z: number }): NpcDef | null {
    const npc = this.npcs.nearest(p, NPC_INTERACT_RANGE);
    const shop = npc && this.zoneScene?.id === "valley" ? workshopAt(p) : null;
    const at = shop && this.npcs.spot(npc!);
    return at && benchFirst(shop.distance, Math.hypot(at.x - p.x, at.z - p.z)) ? null : npc;
  }

  private shopDistance(p: { x: number; z: number }, craft: WorkshopCraft): number {
    const w = workshopOf(craft)!;
    return Math.hypot(p.x - w.x, p.z - w.z);
  }

  /** Det, man kan arbejde med lige her: et værksted, et bål til gryden, en urt, en klippe eller et træ. */
  private spotAt(p: { x: number; z: number }, skills: Skills | null): GameUiState["workSpot"] {
    const shop = workshopAt(p);
    if (shop) return `shop:${shop.shop.craft}`;
    if (this.campfires.nearest(p, COOK_RANGE, true)) return "shop:cooking";
    const plant = plantInReach(p, this.isNight());
    const craft = plant && plantCraft(plant);
    const mine = craft && skills?.crafts?.[craft];
    const left = plant && !((mine?.veins[plant.key]?.until ?? 0) > Date.now());
    if (left && craft === "alchemy") return `plant:${plant.yields}`;
    if (rockInReach(p)) return "rock";
    // Der er træer overalt; kun den, der arbejder i træ eller er sendt ud efter det, skal have det at vide.
    if (left && (mine?.xp || Object.keys(getUiState().quests?.active ?? {}).some((q) => QUESTS[q]?.objectives.some((o) => o.type === "material" && o.material === plant.yields)))) return `plant:${plant.yields}`;
    return null;
  }

  /** Nogen arbejder: redskabet kommer i hånden, og slaget høres, når det falder. */
  private onWork(ev: WorkEvent) {
    const e = this.entities.get(ev.s);
    if (!e || e.dead) return;
    if (ev.a === "gather" || ev.a === "bench" || ev.a === "broken" || ev.a === "finished") {
      const craft = ev.craft ?? "tailoring";
      const chop = craft === "woodworking";
      if (!e.workingUntil && e.equipment) e.view.setEquipment({ ...e.equipment, mainHand: "", offHand: "" });
      e.workingUntil = this.clock + (ev.a === "gather" ? 3 : 5);
      e.view.setTools(ev.a === "gather" ? (chop ? ["axe"] : []) : craft === "woodworking" || craft === "jewelcrafting" ? ["hammer"] : []);
      e.view.playWork(ev.a === "gather" ? (chop ? "Human_Chop" : "Human_Kneel") : craft === "woodworking" || craft === "jewelcrafting" ? "Human_Hammer" : "Human_Use");
      this.combatSounds.work(ev, ev.a === "gather" && chop ? 0.6 : 0.3);
      return;
    }
    const smith = ["heat", "hard", "soft", "water", "oil", "edge", "crack"].includes(ev.a);
    const strikes = !["heat", "water", "oil"].includes(ev.a);
    if (!e.workingUntil && e.equipment) e.view.setEquipment({ ...e.equipment, mainHand: "", offHand: "" });
    e.workingUntil = this.clock + 5;
    e.view.setTools([smith ? "hammer" : "pickaxe"]);
    if (strikes) e.view.playWork(smith ? "Human_Hammer" : "Human_Mine");
    this.combatSounds.work(ev, !strikes ? 0 : smith ? 0.55 : MINE_CONTACT);
  }

  /** Åbner smedjen eller banker på klippen, man står ved. Bytte lige ved siden af går forud. */
  useWork(): boolean {
    const { workSpot, work } = getUiState();
    const p = this.local?.renderPosition;
    if (!workSpot || !p || !this.room) return false;
    if (work && !work.result) return true;
    if (workSpot.startsWith("shop:")) {
      const craft = workSpot.slice(5) as WorkshopCraft;
      this.openWorkshop(getUiState().workshop === craft ? null : craft);
      return true;
    }
    for (const e of this.entities.values()) if (e.lootMarker && e.view.root.position.distanceTo(p) <= LOOT_RANGE) return false;
    this.craftAction({ op: workSpot === "rock" ? "knock" : "gather" });
    return true;
  }

  /** Dørene bevæger sig, og står man ved en, vises, om man kan åbne den. */
  private updateDoors(dt: number) {
    this.doors.update(dt);
    const { inventory, self, door: prev } = getUiState();
    const p = this.local?.body.state;
    const door = p && self && !self.dead ? nearestDoor(this.zoneScene?.id ?? "start", p) : undefined;
    const open = door ? this.doors.isOpen(door.id) : false;
    const locked = door?.key && !open && doorOutside(door, p!) && !inventory?.keys.includes(door.key);
    const missing = locked ? ITEMS[door!.key!]!.name : "";
    if (prev?.id !== door?.id || prev?.open !== open || prev?.missing !== missing) {
      if (door || prev) setUiState({ door: door ? { id: door.id, name: door.name, open, missing } : null });
    }
  }

  /** Åbn eller luk døren, man står ved (serveren tjekker nøglen). Bytte går forud for at lukke en åben dør. */
  useDoor(): boolean {
    const { door } = getUiState();
    if (!door || !this.room || (door.open && this.lootable.size > 0)) return false;
    this.room.send(Msg.UseDoor, { door: door.id } satisfies DoorRequest);
    return true;
  }

  /** Vælg hjemstenen, man står ved, som det sted, man genopstår (serveren tjekker afstanden). */
  setHome(): boolean {
    const { homestone, home, homeFire } = getUiState();
    if (!homestone || (homestone === home && !homeFire) || !this.room) return false;
    this.room.send(Msg.SetHome, { point: homestone } satisfies SetHome);
    return true;
  }

  /** Hvor man genopstår i den zone, man er i. */
  homeText(): string {
    if (getUiState().homeFire) return "ved lejrbålet";
    const point = respawnPoint(getUiState().home);
    return point && point.zone === this.zoneScene?.id ? point.at : "ved startpladsen";
  }

  /** Gå gennem porten, man står ved (serveren tjekker kravene). */
  useGate(): boolean {
    const gate = getUiState().gate;
    if (!gate || !this.room) return false;
    this.room.send(Msg.UseGate, { gate: gate.id } satisfies GateRequest);
    return true;
  }

  /** Lukker samtalen, når man går fra NPC'en. */
  private closeDialogIfFar() {
    if (this.farFrom(getUiState().dialog?.npc)) this.showDialog(null);
  }

  private closeBankIfFar() {
    if (this.farFrom(getUiState().bank?.npc)) this.closeBank();
  }

  private farFrom(npcId: string | undefined): boolean {
    const npc = npcId ? NPCS[npcId] : undefined;
    if (!npc || !this.local) return false;
    const p = this.local.body.state;
    const at = this.npcs.spot(npc);
    return !at || Math.hypot(at.x - p.x, at.z - p.z) > NPC_INTERACT_RANGE + 1.5;
  }

  /** "Skeletlakaj nedkæmpet: 3/6" når en quest rykker sig. */
  private reportKillProgress(before: QuestLogData | null, after: QuestLogData) {
    if (!before) return;
    for (const [id, counts] of Object.entries(after.active)) {
      const quest = QUESTS[id];
      const old = before.active[id];
      if (!quest || !old) continue;
      quest.objectives.forEach((o, i) => {
        if (o.type !== "collect" && (counts[i] ?? 0) > (old[i] ?? 0)) {
          showFeedback(o.type === "kill" ? `${objectiveLabel(o)}: ${counts[i]}/${o.count}` : `${objectiveLabel(o)} ✓`, "info");
          if (o.type === "visit" && o.found) addChatLine(null, `${objectiveLabel(o)}: ${o.found}`);
        }
      });
    }
  }

  /** "Skeletknogle: 5/8" når man samler noget op, en quest skal bruge. */
  private reportCollectProgress(before: InventorySnapshot | null, after: InventorySnapshot) {
    const quests = getUiState().quests;
    if (!before || !quests) return;
    const was = itemCounter(before);
    const now = itemCounter(after);
    for (const id of Object.keys(quests.active)) {
      for (const o of QUESTS[id]?.objectives ?? []) {
        if (o.type !== "collect") continue;
        const n = now.count(o.item);
        if (n > was.count(o.item) && was.count(o.item) < o.count) {
          showFeedback(`${objectiveLabel(o)}: ${Math.min(n, o.count)}/${o.count}`, "info");
        }
      }
    }
  }

  /** Giver NPC'en eller byens mand sin figur fra serveren (eller tager den igen), så man kan tale med vagten. */
  private linkGuard(e: Entity, on: boolean) {
    const folk = folkOfGuard(e.npc!);
    if (folk) this.folk.setGuard(folk, on ? e.view : null);
    else this.npcs.setGuard(e.npc!, on ? e.view : null);
  }

  /** Et monster, man kan angribe. Vagter er venner, til deres fraktion er ens fjende. */
  private isFoe(e: Entity): boolean {
    if (e.type !== "monster") return false;
    const def = e.npc ? MONSTERS[e.monsterKind ?? ""] : undefined;
    return !def || guardIsFoe(getUiState().factions?.[def.faction] ?? FACTIONS[def.faction].base, e.target, this.room?.sessionId);
  }

  /** Skifter figuren ud med en ny under det samme id uden at slippe den som mål. */
  private replaceMonster(id: string, add: () => void) {
    const targeted = this.targetId === id;
    if (targeted) this.targetId = null;
    this.removeEntity(id);
    add();
    const now = this.entities.get(id);
    if (!targeted || !now) return;
    this.targetId = id;
    now.view.setTargeted(true);
    this.publishTarget();
  }

  private removeEntity(id: string) {
    this.combatSounds.gone(id);
    this.telegraphs.remove(id);
    const e = this.entities.get(id);
    if (!e) return;
    this.lootable.delete(id);
    this.setLootable(e, false);
    if (e.npc && !e.dead) this.linkGuard(e, false);
    e.view.dispose();
    this.entities.delete(id);
    if (this.targetId === id) this.setTarget(null);
  }

  // --- Kamp ---

  private onCombat(ev: CombatEvent) {
    const source = this.entities.get(ev.s);
    const target = this.entities.get(ev.t);
    const myId = this.room?.sessionId;

    this.noteCombat(ev, target);
    let projectile: ProjectileKind | undefined;
    const tick = !isAbilityId(ev.a) && isStatusId(ev.a);
    if (ev.k !== "heal" && !tick) for (const e of [source, target]) if (e) e.foughtAt = this.clock;
    // Et tungt angreb har fået sin bevægelse, da varslet begyndte (onHeavy).
    if (ev.h) {
      /* kun tallet og stødet mangler */
    } else if (ev.a === "attack") {
      const base = source?.monsterKind ? MONSTERS[source.monsterKind] : undefined;
      const def = base && classedMonster(base, source!.monsterCls);
      if (def) {
        // Uden våben slår skeletterne med knytnæverne.
        const unarmed = isMeleeMonster(def) && !source!.equipment?.mainHand;
        if (ev.m) {
          // En trængt skytte slår med hænderne eller en kniv i den anden hånd.
          source!.view.playAction(source!.equipment?.offHand ? "1H_Melee_Attack_Chop" : unarmedAttackAnimation());
        } else {
          source!.view.playAction(unarmed ? unarmedAttackAnimation() : def.attackAnimation);
          projectile = def.projectile;
        }
      }
    } else if (ev.a === "auto") {
      // Spillerens automatiske angreb med våbnet (egen figur også: serveren afgør, hvornår slaget falder).
      const main = source?.equipment?.mainHand;
      const weapon = autoWeapon(main, source?.type === "player" && source.model === "priest");
      // Venstre hånds slag falder lige efter højres og deler dets bevægelse.
      if (source && weapon && !ev.o) {
        const def = main ? ITEMS[main] : undefined;
        source.view.playAction(
          weapon.kind === "ranged" ? "1H_Ranged_Shoot" : !main ? unarmedAttackAnimation() : def?.twoHanded ? "2H_Melee_Attack_Chop" : "1H_Melee_Attack_Chop",
          { yields: true },
        );
        if (weapon.kind === "ranged") projectile = "bolt";
      }
    } else {
      const ability = isAbilityId(ev.a) ? ABILITIES[ev.a] : undefined;
      if (ability) {
        if (source) this.act(source, ability);
        projectile = ability.projectile;
      }
    }

    this.logCombat(ev, source, target);
    this.combatSounds.attack(ev, projectile);

    const show = () => {
      if (!target) return;
      this.combatSounds.landed(ev, projectile);
      const pos = target.view.headPosition();
      if (ev.k === "heal") {
        if (ev.v > 0) this.floatingTexts.spawn(pos, `+${ev.v}`, "#6fe36a");
        return;
      }
      const mine = ev.s === myId;
      const onMe = ev.t === myId;
      if (ev.k === "absorb") {
        this.floatingTexts.spawn(pos, "Absorberet", "#9fd8ff", mine || onMe ? 0.9 : 0.65);
        return;
      }
      if (ev.k === "resist") {
        this.floatingTexts.spawn(pos, "Modstår", "#c9a8ff", mine || onMe ? 0.9 : 0.65);
        return;
      }
      if (ev.k === "dodge" || ev.k === "parry" || ev.k === "block") {
        if (ev.k !== "dodge") {
          target.view.playAction("Block");
          const away = this.awayFrom(source, target);
          this.impacts.sparks(this.contactPoint(target, away), -away.x, -away.z);
          this.freeze([source, target], HIT_STOP.light, mine || onMe);
        }
        this.floatingTexts.spawn(pos, ev.k === "dodge" ? "Undveget" : ev.k === "block" ? "Blokeret" : "Pareret", "#9fd8ff", mine || onMe ? 0.9 : 0.65);
        return;
      }
      const color = onMe ? "#ff5a4a" : mine ? "#ffe066" : "#ffffff";
      const weight = weightOf({ amount: ev.v, maxHp: target.maxHp, kill: ev.kill, heavy: !!ev.h });
      const size = (mine || onMe ? 1 : 0.75) * (weight === "light" ? 1 : 1.3);
      this.floatingTexts.spawn(pos, String(ev.v), color, size);
      // Gift og blødning tikker uden stød.
      if (!tick) this.strike(ev, source, target, projectile, weight, mine || onMe);
      if (ev.g && !target.dead) this.stagger(ev.g, source, target, mine || onMe);
      this.fall(target);
    };

    // Dræber slaget, vælter figuren først, når det lander (og senest om lidt, hvis det aldrig gør).
    if (ev.kill && target && !tick) {
      target.falling = true;
      this.delayed.push({ at: this.clock + 1.5, fn: () => this.fall(target) });
    }
    if (projectile && source && target && source !== target) {
      // Magiske projektiler slippes fra hånden og slutter med gnister eller lys.
      const kind = projectile;
      const el = projectileElement(kind);
      const onHit = () => {
        show();
        if (!el || !this.entities.has(target.id)) return;
        if (ev.k === "heal") this.spellFx.bless(() => (this.entities.has(target.id) ? target.view.groundPosition() : null), el);
        else this.spellFx.hit(target.view.chestPosition(), el);
      };
      const shoot = () => {
        const from = el ? source.view.handPosition() : source.view.chestPosition();
        if (el && ev.a === "attack") this.spellFx.release(from, target.view.chestPosition(), el);
        this.projectiles.spawn(kind, from, () => (this.entities.has(target.id) ? target.view.chestPosition() : null), onHit);
      };
      this.after(source.view.contactDelay(), shoot);
    } else if (ev.k !== "heal" && !tick && source) {
      this.after(source.view.contactDelay() + (ev.o ? OFFHAND_DELAY : 0), show);
    } else {
      show();
    }

    if (ev.kill && ev.s === myId && target) addCombatLine(`Du besejrede ${target.name}.`, "info");
  }

  /** Kører med det samme, eller når bevægelsen er nået så langt. */
  private after(delay: number, fn: () => void) {
    if (delay <= 0) fn();
    else this.delayed.push({ at: this.clock + delay, fn });
  }

  /** Figurens bevægelse for en evne. Skaden og evnen kommer som hver sin besked, men bevægelsen kun én gang. */
  private act(source: Entity, ability: AbilityDef) {
    // Ens egen spiller med det samme, man trykker (useAbility), medmindre der var casttid.
    if (source.id === this.room?.sessionId && !ability.cast) return;
    if (source.acted?.id === ability.id && this.clock - source.acted.at < 0.3) return;
    source.acted = { id: ability.id, at: this.clock };
    source.view.setCasting(false);
    source.view.playAction(abilityAnimation(ability, !!source.equipment?.mainHand), { ability });
  }

  /** Retningen fra den, der slår, mod den, der rammes (vandret, længde 1 eller 0). */
  private awayFrom(source: Entity | undefined, target: Entity): { x: number; z: number } {
    if (!source || source === target) return { x: 0, z: 0 };
    const [a, b] = [source.view.root.position, target.view.root.position];
    const [x, z] = [b.x - a.x, b.z - a.z];
    const d = Math.hypot(x, z);
    return d < 0.01 ? { x: 0, z: 0 } : { x: x / d, z: z / d };
  }

  /** Hvor på kroppen våbnet rammer: på den side, der vender mod slaget. */
  private contactPoint(target: Entity, away: { x: number; z: number }): THREE.Vector3 {
    const at = target.view.chestPosition();
    // Lave dyr rammes ikke over ryggen.
    at.y = Math.min(at.y, target.view.headPosition().y);
    at.x -= away.x * 0.3;
    at.z -= away.z * 0.3;
    return at;
  }

  private freeze(figures: Array<Entity | undefined>, seconds: number, involved: boolean) {
    for (const e of figures) e?.view.freeze(seconds * (involved ? 1 : BYSTANDER));
  }

  private kick(strength: number) {
    this.camera.kick((strength * combatSettings.get().shake) / 50);
  }

  /** Et slag, et skud eller en formular rammer: kroppen giver sig, og nærkamp fryser begge et øjeblik. */
  private strike(ev: CombatEvent, source: Entity | undefined, target: Entity, projectile: ProjectileKind | undefined, weight: Weight, involved: boolean) {
    const away = this.awayFrom(source, target);
    target.view.playHit(weight, away.x, away.z);
    const spell = projectileElement(projectile) ?? (isAbilityId(ev.a) ? spellElement(ev.a) : null);
    if (!spell) this.impacts.hit(this.contactPoint(target, away), away.x, away.z, this.combatSounds.materialOf(target), weight, combatSettings.get().blood);
    if (!spell && !projectile) this.freeze([source, target], HIT_STOP[weight], involved);
    if (involved && !(spell && weight === "light")) this.kick(SHAKE[weight]);
  }

  /** Slaget får figuren til at vakle (6.157). Serveren har holdt den fast, siden slaget blev givet. */
  private stagger(seconds: number, source: Entity | undefined, target: Entity, involved: boolean) {
    const away = this.awayFrom(source, target);
    target.view.playStagger(Math.max(0.5, seconds - 0.1), away.x, away.z);
    this.combatSounds.staggered(target, involved);
    this.floatingTexts.spawn(target.view.headPosition(), "Vakler!", target.id === this.room?.sessionId ? "#ff9a3a" : "#ffd34a", involved ? 1.2 : 0.8);
    if (involved) this.kick(0.5);
    if (target.id === this.room?.sessionId) addCombatLine(`${source?.name ?? "Slaget"} slår dig ud af balance!`, "in");
  }

  /** Figuren vælter, når det dødelige slag er faldet. */
  private fall(e: Entity) {
    if (!e.falling) return;
    e.falling = false;
    if (e.dead && this.entities.get(e.id) === e) e.view.setDead(true);
  }

  /** Et tungt angreb varsles, falder eller bliver afbrudt (6.149). */
  private onHeavy(ev: HeavyEvent) {
    const monster = this.entities.get(ev.m);
    if (!monster || monster.hidden) return;
    this.combatSounds.heavy(ev);
    monster.foughtAt = this.clock;
    const me = this.room?.sessionId;
    const root = monster.view.root.position;
    const self = this.local?.renderPosition;
    const away = self ? self.distanceTo(root) : Infinity;
    if (ev.p === "start" && ev.start) {
      const now = performance.now();
      monster.heavy = { name: ev.start.name, start: now, end: now + ev.start.windup * 1000, area: ev.start };
      this.telegraphs.start(ev.m, ev.start);
      monster.view.playAction(ev.start.animation, { windup: ev.start.windup });
      if (monster.target === me) addCombatLine(`${monster.name} løfter våbnet: ${ev.start.name}!`, "in");
      if (ev.m === this.targetId) this.publishTarget();
      return;
    }
    const { name, area } = monster.heavy ?? {};
    if (ev.p === "hit" && area) this.impacts.slam(new THREE.Vector3(area.x, area.y, area.z), area.radius, area.rotY, area.angle, area.width);
    this.stopHeavy(monster, ev.p === "hit");
    const head = monster.view.headPosition();
    if (ev.p === "stop") {
      monster.view.cancelAction();
      this.floatingTexts.spawn(head, "Afbrudt!", "#ffd34a", 1.3);
      if (away < SLAM_RANGE) addCombatLine(`${ev.by === me ? "Du" : (this.entities.get(ev.by ?? "")?.name ?? "Nogen")} afbrød ${monster.name}${name ? `s ${name}` : ""}.`, "info");
      return;
    }
    if (ev.miss) {
      this.floatingTexts.spawn(head, "Forbi!", "#ffd34a", 1.3);
      if (away < SLAM_RANGE) addCombatLine(`${monster.name} rammer ved siden af og er blottet.`, "info");
    }
    if (away < SLAM_RANGE) this.kick(0.8 * (1 - away / (SLAM_RANGE * 1.5)));
  }

  /** Fjerner varslet (`struck`: slaget faldt). */
  private stopHeavy(monster: Entity, struck: boolean) {
    this.telegraphs.end(monster.id, struck);
    if (!monster.heavy) return;
    monster.heavy = undefined;
    if (monster.id === this.targetId) this.publishTarget();
  }

  /** Monstrenes samarbejde (6.151): formularer for gruppen og råb, og bossen, der knækker (6.152). */
  private onTactic(ev: TacticEvent) {
    const monster = this.entities.get(ev.m);
    if (!monster || monster.hidden) return;
    this.combatSounds.tactic(ev);
    monster.foughtAt = this.clock;
    const me = this.room?.sessionId;
    const at = (id: string, where: "hand" | "ground" | "chest") => () => {
      const e = this.entities.get(id);
      return !e ? null : where === "hand" ? e.view.handPosition() : where === "ground" ? e.view.groundPosition() : e.view.chestPosition();
    };
    const el = ev.kind ? TACTIC_ELEMENT[ev.kind] : null;
    const near = this.local ? this.local.renderPosition.distanceTo(monster.view.root.position) < SLAM_RANGE * 2 : false;
    // "threat": dyret vil have en ud af sit revir og angriber, hvis man bliver.
    if (ev.p === "say" || ev.p === "threat") {
      if (ev.text) this.chatter.shout(monster.id, monster.view, ev.text);
      return;
    }
    if (ev.p === "cast" && el) {
      const now = performance.now();
      const d = ev.d ?? 1;
      monster.spell = { name: ev.name ?? "", start: now, end: now + d * 1000, spell: true };
      monster.view.playAction("Spellcast_Shoot", { windup: d });
      this.spellFx.startCast(ev.m, el, d, at(ev.m, "hand"), at(ev.m, "ground"));
      if (ev.t?.includes(me ?? "")) addCombatLine(`${monster.name} begynder på ${ev.name} mod dig.`, "in");
      if (ev.m === this.targetId) this.publishTarget();
      return;
    }
    this.stopSpell(monster);
    const head = monster.view.headPosition();
    if (ev.p === "stop") {
      monster.view.cancelAction();
      if (!ev.by) return;
      this.floatingTexts.spawn(head, "Afbrudt!", "#ffd34a", 1.3);
      if (near) addCombatLine(`${ev.by === me ? "Du" : (this.entities.get(ev.by)?.name ?? "Nogen")} afbrød ${monster.name}s ${ev.name}.`, "info");
    } else if (ev.p === "break") {
      this.floatingTexts.spawn(head, "Knækket!", "#ffd34a", 1.8);
      this.impacts.sparks(monster.view.chestPosition(), 0, 0);
      if (near) {
        this.kick(1);
        addCombatLine(`${monster.name} er knækket og blottet!`, "info");
      }
    } else if (el) {
      for (const id of ev.t ?? []) {
        if (ev.kind === "control") {
          const chest = at(id, "chest")();
          if (chest) this.spellFx.hit(chest, el);
        } else this.spellFx.bless(at(id, "ground"), el);
      }
      if (ev.kind === "buff") this.spellFx.nova(monster.view.groundPosition(), 5, el);
    }
  }

  private stopSpell(monster: Entity) {
    this.spellFx.stopCast(monster.id);
    if (!monster.spell) return;
    monster.spell = undefined;
    if (monster.id === this.targetId) this.publishTarget();
  }

  /** Bossen, der er i kamp i nærheden (den nærmeste), til bjælken øverst og musikken. */
  private bossNear(): Entity | null {
    const self = this.local?.renderPosition;
    if (!self) return null;
    let best: Entity | null = null;
    let reach = BOSS_RANGE;
    for (const e of this.entities.values()) {
      if (!e.monsterKind || e.dead || e.hidden || !e.target) continue;
      const def = MONSTERS[e.monsterKind];
      if (!def?.elite || !(def.traits?.phases || def.traits?.poise)) continue;
      const d = self.distanceTo(e.view.root.position);
      if (d < reach) [best, reach] = [e, d];
    }
    return best;
  }

  /** Kampmusikken følger dem, der er ude efter en selv, og bossen, der kæmpes mod i nærheden. */
  private updateBattleMusic(dt: number) {
    const ctx = this.weatherAudio.context;
    const { self } = getUiState();
    if (!ctx || !self || !this.room) return;
    const me = this.room.sessionId;
    const foes = self.dead
      ? []
      : [...this.entities.values()].filter((e) => e.monsterKind && !e.dead && !e.hidden && e.target === me).map((e) => ({ level: e.level, elite: !!MONSTERS[e.monsterKind!]?.elite }));
    const boss = self.dead ? null : this.bossNear();
    this.battleMusic.update(ctx, dangerOf({ level: self.level, life: self.hp / Math.max(1, self.maxHp) }, foes), boss ? { life: boss.hp / Math.max(1, boss.maxHp) } : null, dt);
  }

  private publishBoss() {
    const e = this.bossNear();
    const traits = e ? MONSTERS[e.monsterKind!]?.traits : undefined;
    const before = getUiState().boss;
    const boss: BossInfo | null = e
      ? {
          id: e.id, name: e.name, hp: e.hp, maxHp: e.maxHp,
          poise: traits?.poise ? (e.poise ?? 100) : null,
          broken: !!traits?.poise && decodeStatuses(e.statuses).some((s) => s.id === "exposed") && e.poise === 100,
          marks: before?.id === e.id ? before.marks : (traits?.phases ?? []).map((p) => p.at).filter((at) => at < 1),
          heavy: e.heavy ?? e.spell ?? null,
        }
      : null;
    if (!shallowEqual(before, boss)) setUiState({ boss });
  }

  /** Effekter når nogen forbereder, afbryder eller affyrer en formular. */
  private onSpell(ev: SpellEvent) {
    this.combatSounds.spell(ev);
    if (ev.p === "fire" && ev.s === this.room?.sessionId) this.lastUsed = { ability: ev.a, at: this.clock };
    const caster = this.entities.get(ev.s);
    if (ev.p === "cast") caster?.view.setCasting(true);
    else {
      caster?.view.setCasting(false);
      if (ev.p === "fire" && caster) this.act(caster, ABILITIES[ev.a]);
    }
    const el = spellElement(ev.a);
    if (!el) return;
    const at = (id: string, where: "hand" | "ground" | "chest") => () => {
      const e = this.entities.get(id);
      if (!e) return null;
      return where === "hand" ? e.view.handPosition() : where === "ground" ? e.view.groundPosition() : e.view.chestPosition();
    };
    if (ev.p === "cast") {
      if (this.entities.has(ev.s)) this.spellFx.startCast(ev.s, el, ev.d ?? 1, at(ev.s, "hand"), at(ev.s, "ground"));
      return;
    }
    this.spellFx.stopCast(ev.s);
    const source = this.entities.get(ev.s);
    if (ev.p !== "fire" || !source) return;
    const ability = ABILITIES[ev.a];
    const targets = (ev.t ?? []).map((id) => this.entities.get(id)).filter((e): e is Entity => !!e);
    const first = targets.find((t) => t !== source);
    this.after(source.view.contactDelay(), () => {
      this.spellFx.release(source.view.handPosition(), first ? first.view.chestPosition() : null, el);
      if (ability.target === "area") this.spellFx.nova(source.view.groundPosition(), ability.radius ?? 5, el);
    });
    for (const t of targets) {
      // Med projektil kommer træfferen, når projektilet når frem (se onCombat).
      if (ability.projectile && t !== source) continue;
      if (t.type === "monster") {
        const chest = at(t.id, "chest");
        this.delayed.push({ at: this.clock + source.view.contactDelay() + 0.05, fn: () => { const p = chest(); if (p) this.spellFx.hit(p, el); } });
      } else {
        this.spellFx.bless(at(t.id, "ground"), el);
      }
    }
  }

  /** Kamp-loggen: hvad man gør og tager (kun det, der angår en selv). */
  private logCombat(ev: CombatEvent, source: Entity | undefined, target: Entity | undefined) {
    const myId = this.room?.sessionId;
    const mine = ev.s === myId;
    const onMe = ev.t === myId;
    if (!mine && !onMe) return;
    const who = (e: Entity | undefined, me: boolean) => (me ? "Du" : (e?.name ?? "Noget"));
    const whom = (e: Entity | undefined, me: boolean) => (me ? "dig" : (e?.name ?? "noget"));
    const how = ev.o ? " med venstre hånd" : ev.h ? ` med ${ev.h}` : ev.a === "attack" || ev.a === "auto" ? "" : ` med ${ev.a === "item" ? "en drik" : ev.a === "rune" ? "en rune" : (isAbilityId(ev.a) ? ABILITIES[ev.a].name : isStatusId(ev.a) ? STATUSES[ev.a].name : ev.a)}`;
    const text =
      ev.k === "heal"
        ? `${who(source, mine)} helbreder ${mine && onMe ? "dig selv" : whom(target, onMe)}${how} for ${ev.v}.`
        : ev.k === "resist"
          ? `${onMe ? "Du modstod" : `${target?.name ?? "Målet"} modstod`} ${how.trim() || "angrebet"}.`
        : ev.k === "dodge"
          ? `${onMe ? "Du undveg" : `${target?.name ?? "Målet"} undveg`} ${mine ? "dit" : `${source?.name ?? "et"}s`} angreb.`
          : ev.k === "absorb"
            ? `${onMe ? "Dit skjold" : `${target?.name ?? "Målet"}s skjold`} optog ${source?.name ?? "et"}s angreb (${ev.v}).`
          : ev.k === "block"
            ? `${onMe ? "Dit skjold greb" : `${target?.name ?? "Målet"}s skjold greb`} ${mine ? "dit" : `${source?.name ?? "et"}s`} angreb.`
          : ev.k === "parry"
            ? `${onMe ? "Du parerede" : `${target?.name ?? "Målet"} parerede`} ${mine ? "dit" : `${source?.name ?? "et"}s`} angreb.`
            : `${who(source, mine)} rammer ${whom(target, onMe)}${how} for ${ev.v}.`;
    addCombatLine(text, ev.k === "heal" ? "heal" : onMe ? "in" : "out");
  }

  private onXp(ev: XpEvent) {
    addCombatLine(`Du får ${ev.gained} erfaring${ev.group ? ` (gruppe på ${ev.group})` : ""}.`, "info", "xp");
    if (ev.levelUp) {
      this.combatSounds.levelUp();
      addChatLine(null, `Niveau ${ev.levelUp}! Du har nye attributpoint: tryk C for at fordele dem.`, { topic: "xp" });
    }
    if (ev.levelUp && this.local) {
      this.floatingTexts.spawn(this.local.view.headPosition().setY(this.local.view.root.position.y + 2.6), `Niveau ${ev.levelUp}!`, "#ffd34a", 1.6);
    }
  }

  private onReceived(ev: Received) {
    const parts = ev.items.map((s) => {
      const name = ITEMS[s.id]?.name ?? s.id;
      return s.n > 1 ? `${name} ×${s.n}` : name;
    });
    if (ev.copper > 0) parts.push(coinText(ev.copper));
    if (parts.length > 0) addCombatLine(`Du får: ${parts.join(", ")}.`, "info", "loot");
    const rare = ev.items.find((s) => ITEMS[s.id]?.rarity !== "common" && ITEMS[s.id]?.kind === "equipment");
    if (rare) showFeedback(`${ITEMS[rare.id]!.name}!`, "info");
  }

  private setLootable(entity: Entity, lootable: boolean) {
    if (!!entity.lootMarker === lootable) return;
    if (entity.lootMarker) this.lootMarkers.remove(entity.lootMarker);
    entity.lootMarker = lootable ? this.lootMarkers.create(() => entity.view.groundPosition()) : undefined;
  }

  private startCooldown(abilityId: AbilityId, now: number) {
    const ability = ABILITIES[abilityId];
    const prev = getUiState().cooldowns;
    const ends = { ...prev.ends };
    if (ability.cooldown > 0) ends[abilityId] = { start: now, end: now + ability.cooldown * 1000 };
    setUiState({ cooldowns: { gcdStart: now, gcdEnd: now + GLOBAL_COOLDOWN * 1000, ends } });
  }

  // --- Mål ---

  private onKeyPress(code: string, alt = false) {
    if (!this.room || getUiState().arrival) return;
    // Alt + 1–9, 0, - og = bruger den øverste række af handlingslinjen.
    if (alt) {
      const i = code === "Digit0" ? 9 : code === "Minus" ? 10 : code === "Equal" ? 11 : /^Digit[1-9]$/.test(code) ? Number(code.slice(5)) - 1 : -1;
      if (i >= 0) this.useAbility(ACTION_BAR_ROW + i);
      return;
    }
    switch (code) {
      case "KeyR":
        this.toggleAutoAttack();
        break;
      case "Tab": {
        const next = this.findTabTarget(this.targetId);
        if (next) this.setTarget(next.id);
        break;
      }
      case "Escape": {
        const ui = getUiState();
        if (ui.gmOpen) this.toggleGm(false);
        else if (ui.dialog) this.showDialog(null);
        else if (ui.bank) this.closeBank();
        else if (ui.work) this.stopWork();
        else if (ui.workshop) this.openWorkshop(null);
        else if (ui.craftBagOpen) this.toggleCraftBag(false);
        else if (ui.craftsOpen) this.toggleCrafts(false);
        else if (ui.spellbookOpen) this.toggleSpellbook(false);
        else if (ui.characterOpen) this.toggleCharacter(false);
        else if (ui.factionsOpen) this.toggleFactions(false);
        else if (ui.inventoryOpen) this.toggleInventory(false);
        else if (ui.questLogOpen) this.toggleQuestLog(false);
        else this.setTarget(null);
        break;
      }
      case "KeyL":
        this.toggleQuestLog();
        break;
      case "KeyP":
        this.toggleSpellbook();
        break;
      case "KeyC":
        this.toggleCharacter();
        break;
      case "KeyK":
        this.toggleCrafts();
        break;
      case "KeyV":
        this.toggleCraftBag();
        break;
      case "KeyO":
        this.toggleFactions();
        break;
      case "KeyM":
        this.toggleMap();
        break;
      case "KeyG":
        this.toggleGm();
        break;
      case "KeyB":
      case "KeyI":
        this.toggleInventory();
        break;
      case "KeyF": {
        // Står man ved en NPC, tales der med den; ellers samles bytte op.
        const p = this.local?.body.state;
        const npc = p ? this.npcInReach(p) : null;
        const folk = p && !npc ? this.folk.nearest(p, NPC_INTERACT_RANGE) : null;
        if (npc && !getUiState().dialog) this.talkTo(npc.id);
        // Arbejdet går forud for byens folk: Rolf står ved ambolten hele dagen (6.163).
        else if (!this.useGate() && !this.useDoor() && !this.setHome() && !this.useCampfire() && !this.useWork()) {
          if (folk && !this.lootable.size) this.folk.talk(folk, p!);
          else this.takeLoot();
        }
        break;
      }
      case "KeyQ":
        this.usePotion();
        break;
      case "KeyT":
        this.assist();
        break;
      case "F9":
        graphicsSettings.cycle();
        break;
      case "Digit1":
      case "Digit2":
      case "Digit3":
      case "Digit4":
      case "Digit5":
      case "Digit6":
      case "Digit7":
      case "Digit8":
      case "Digit9":
        this.useAbility(Number(code.slice(5)) - 1);
        break;
      case "Digit0":
        this.useAbility(9);
        break;
      case "Minus":
        this.useAbility(10);
        break;
      case "Equal":
        this.useAbility(11);
        break;
    }
  }

  /** Neutrale, der passer sig selv, vælger man kun med et klik, så ingen slår på dem ved et uheld. */
  private minding(e: Entity): boolean {
    const def = MONSTERS[e.monsterKind ?? ""];
    return !!def && isNeutral(def) && e.target !== this.room?.sessionId && e.id !== this.targetId;
  }

  /**
   * Næste fjendtlige mål: levende monstre inden for rækkevidde, først dem
   * foran kameraet og nærmest. Gentagne tryk går videre til det næste.
   */
  private findTabTarget(current: string | null): Entity | null {
    if (!this.local) return null;
    const p = this.local.body.state;
    const yaw = this.camera.yaw;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    const candidates = [...this.entities.values()]
      .filter((e) => this.isFoe(e) && !e.dead && !e.hidden && !this.minding(e))
      .map((e) => {
        const pos = e.view.root.position;
        const dx = pos.x - p.x;
        const dz = pos.z - p.z;
        const dist = Math.hypot(dx, dz);
        const inFront = dist < 0.01 || (dx * fx + dz * fz) / dist > 0.5;
        return { e, dist, inFront };
      })
      .filter(({ dist }) => dist <= TAB_RANGE)
      .sort((a, b) => Number(b.inFront) - Number(a.inFront) || a.dist - b.dist)
      .map(({ e }) => e);
    if (candidates.length === 0) return null;
    const index = current ? candidates.findIndex((e) => e.id === current) : -1;
    return candidates[(index + 1) % candidates.length]!;
  }

  private setTarget(id: string | null) {
    const before = this.targetId;
    this.targetId = id && this.entities.has(id) ? id : null;
    if (this.targetId !== before) {
      if (before) this.entities.get(before)?.view.setTargeted(false);
      if (this.targetId) this.entities.get(this.targetId)?.view.setTargeted(true);
    }
    this.publishTarget();
    // Serveren kender målet, så makkere kan assistere.
    if (this.targetId !== before) this.room?.send(Msg.Target, { t: this.targetId ?? "" } satisfies TargetMessage);
    // Auto-angrebet følger målet: et nyt fjendtligt mål overtager det, intet mål slår det fra (en makker som mål lader det køre).
    const auto = getUiState().self?.auto;
    if (auto && this.room && this.targetId !== auto) {
      const next = this.targetId ? this.entities.get(this.targetId) : undefined;
      if (!next) this.room.send(Msg.AutoAttack, { t: "" } satisfies AutoAttack);
      else if (next.type === "monster" && !this.isFoe(next)) this.room.send(Msg.AutoAttack, { t: "" } satisfies AutoAttack);
      else if (next.type === "monster") this.room.send(Msg.AutoAttack, { t: next.id } satisfies AutoAttack);
    }
  }

  private publishTarget() {
    const e = this.targetId ? this.entities.get(this.targetId) : undefined;
    const target: TargetInfo | null = e
      ? { id: e.id, type: e.type, name: e.name, level: e.level, hp: e.hp, maxHp: e.maxHp, dead: e.dead, statuses: e.statuses, heavy: e.heavy ?? e.spell ?? null }
      : null;
    if (!shallowEqual(getUiState().target, target)) setUiState({ target });
  }

  /** Klik (uden at trække) på en figur vælger den som mål. */
  private bindClickTargeting(canvas: HTMLCanvasElement) {
    let down: { x: number; y: number } | null = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button === 0) down = { x: e.clientX, y: e.clientY };
    });
    canvas.addEventListener("pointerup", (e) => {
      if (e.button !== 0 || !down) return;
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      down = null;
      if (moved > CLICK_MAX_MOVE || !this.room) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      this.raycaster.setFromCamera(ndc, this.engine.camera);
      const hitboxes = [...[...this.entities.values()].filter((en) => !en.hidden).map((en) => en.view.hitbox), ...this.npcs.hitboxes, ...this.folk.hitboxes];
      const hit = this.raycaster.intersectObjects(hitboxes, false)[0];
      if (!hit) return;
      const id = hit.object.userData.entityId as string;
      const npcId = npcIdOfHitbox(id);
      if (npcId) return this.talkTo(npcId);
      const guard = this.entities.get(id);
      const friendly = guard?.npc && !guard.dead && !this.isFoe(guard);
      if (friendly && NPCS[guard.npc!]) return this.talkTo(guard.npc!);
      const folkId = friendly ? folkOfGuard(guard.npc!) : Townsfolk.idOf(id);
      if (folkId) {
        const p = this.local?.body.state;
        if (p && hit.distance < 40) this.folk.talk(folkId, p);
        return;
      }
      // Et klik på et lig med bytte samler det op.
      if (this.entities.get(id)?.lootMarker) this.takeLoot(id);
      else this.setTarget(id);
    });
  }
}

/**
 * Til afprøvning uden login: `?zone=frost` viser en zone bag login-boksen, og `?at=x,z` og `?view=` flytter kameraet
 * (fx `?zone=frost&at=22,10` ved den store sø). Ellers null: så er startskærmen det eneste, der vises.
 */
export function previewZone(): ZoneId | null {
  const q = new URLSearchParams(location.search);
  const zone = q.get("zone");
  if (isZoneId(zone)) return zone;
  return ["at", "view", "tracks"].some((k) => q.has(k)) ? "start" : null;
}

/** Serverens egne fejlbeskeder er på dansk og slutter med punktum; dem viser vi direkte. */
function describeJoinError(err: unknown): string {
  const message = err instanceof Error ? err.message : "";
  if (/^[A-ZÆØÅ].*\.$/.test(message)) return message;
  return "Kunne ikke forbinde til serveren. Kører den?";
}

function describeLeave(code: number): string | null {
  switch (code) {
    case LeaveCode.Consented:
      return null;
    case LeaveCode.LoggedInElsewhere:
      return "Figuren blev logget ind et andet sted.";
    case LeaveCode.ServerShutdown:
    case LeaveCode.DevRestart:
      return "Serveren genstarter. Prøv igen om lidt.";
    default:
      return "Forbindelsen til serveren blev afbrudt.";
  }
}

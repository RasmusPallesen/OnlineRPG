import * as THREE from "three";
import { keepSnowOff } from "./snow";
import { ITEMS, MONSTERS, isNeutral, weaponOf, type AbilityDef, type Appearance, type CharacterModel, type Locomotion, type MonsterKind, type QuestKind } from "@onlinerpg/shared";
import { lightTorch } from "./heldTorch";
import { createLightOrb } from "./lightOrb";
import { GripGuard, settleGrip } from "./gripGuard";
import { ORC_STAFF_TILT, orcClips, type OrcModel } from "./orcRig";
import type { Tool } from "../human/tools";
import { Nameplate, PLATE_FOOT } from "./Nameplate";
import { OVERLAY_LAYER } from "./paintStyles";
import { animationGap, boundFigure, castsShadow, figureEye } from "./figureLod";
import { figureQueue } from "./slices";
import { warmModel } from "./warmup";
import { tintedMaterial } from "./armorTint";
import { flowDress } from "./dressFlow";
import { applyGhostMaterials } from "./ghostMaterial";
import {
  instantiateCharacter,
  hasRealisticItem,
  hasRealisticMonster,
  instantiateMonster,
  instantiateRealisticMonster,
  instantiateItem,
  instantiateRealistic,
  loadCharacterAnimations,
  loadHuman,
  loadHumanBase,
  loadMonsterAnimations,
  loadOrcAnimations, loadRealisticAnimations,
  loadRealisticMonsterClips,
  realisticMonsterFile,
  type RealisticFigure,
} from "./assets";
import type { Human } from "../human/human";
import { recipeOf, type Recipe } from "../human/recipe";
import { wornGear } from "../human/wear";
import { isRealistic } from "../ui/graphicsSettings";
import { FLYER_BODY_HEIGHT, FLYER_CLIPS, FLYER_CLIP_FOR } from "./flyerRig";
import { BodyRock } from "./bodyRock";
import { DEFAULT_CONTACT, WHOLE_BODY, dazeTime, ownClip, strikeTiming, windupTime, type Strike } from "./strike";
import { QUADRUPED_CLIPS, QUADRUPED_CLIP_FOR, missingClips } from "./quadrupedRig";

/** Hvilken KayKit-animation hver bevægelsestilstand bruger. */
const KAYKIT_CLIP_FOR: Record<Locomotion, string> = {
  idle: "Idle",
  walk: "Walking_A",
  run: "Running_A",
  back: "Walking_Backwards",
  strafeLeft: "Running_Strafe_Left",
  strafeRight: "Running_Strafe_Right",
  jump: "Jump_Idle",
  fall: "Jump_Idle",
};

const FADE = 0.18;
/** Hvor meget realistiske stave vippes op mod lodret i hånden (radianer). */
const STAFF_TILT = THREE.MathUtils.degToRad(50);
const SHIELD_ARM = /^(clavicle|upperarm|lowerarm|hand|index|middle|ring|pinky|thumb).*_l$/;
/**
 * Med en fakkel bøjes venstre albue (oven på animationen), så underarmen peger frem og
 * knytnæven løfter faklen: skaftet går lige gennem hånden og står i hvilestillingen ca. 30°
 * ud fra kroppen og lidt frem, med flammen væk fra hovedet. Målt på Quaternius-skelettet
 * (samme for mænd og kvinder): 65° bøjning, -55° drejning af underarmen, 25° til siden.
 */
const TORCH_ELBOW = new THREE.Quaternion().setFromEuler(
  new THREE.Euler(THREE.MathUtils.degToRad(65), THREE.MathUtils.degToRad(-55), THREE.MathUtils.degToRad(25)),
);
/** Ind- og udtoning af angrebsanimationer oven på bevægelsen (sekunder). */
const ACTION_FADE_IN = 0.08;
const ACTION_FADE_OUT = 0.2;

/** Det synlige udstyr (genstands-id'er; tom streng = intet). */
export interface VisibleEquipment {
  mainHand: string;
  offHand: string;
  head: string;
  chest: string;
  legs: string;
  /** Resten ses kun på figurer med valgt udseende (src/human). */
  shoulders: string;
  back: string;
  arms: string;
  hands: string;
  waist: string;
  feet: string;
}
export const NO_EQUIPMENT: Readonly<VisibleEquipment> = { mainHand: "", offHand: "", head: "", chest: "", legs: "", shoulders: "", back: "", arms: "", hands: "", waist: "", feet: "" };

type Slot = "mainHand" | "offHand" | "head";
type Axis = [number, number, number];

/**
 * Det, der afhænger af modellens skelet: animationernes navne, knoglerne
 * udstyret hænger på, og hvilke dele rustningen farver. KayKit er
 * standarden; den realistiske prøve bruger Quaternius' figurer.
 */
interface Rig {
  clipFor: Record<Locomotion, string>;
  death: (monster: boolean) => string;
  hit: string;
  /** Klippet, når figuren vakler, hvis modellen har sit eget (ellers menneskets eller et strakt ryk). */
  stagger?: string;
  /** Spillets animationsnavne (KayKits) oversat til modellens. */
  action: (name: string, roll?: number) => string;
  /** Knoglen hver plads hænger på (navne som GLTFLoader renser dem). */
  slotBones: Partial<Record<Slot, string>>;
  /**
   * Greb for de realistiske genstande (Blender, mål i meter): hvor grebet sidder i
   * knoglens rum, og hvilke knogleakser genstandens X, Y og Z ligger langs.
   */
  realisticGrip?: Partial<Record<Slot, { position: [number, number, number]; axes: [Axis, Axis, Axis] }>>;
  /** Drejning og forskydning af det, der hænges på en knogle (KayKits genstande). */
  slotOffset?: Partial<Record<Slot, { position: [number, number, number]; rotation: [number, number, number]; scale: number }>>;
  /** Kropsdele, der skjules under en hjelm eller hat (fx en hætte). */
  hiddenByHeadgear?: RegExp;
  /** Kropsdele der farves af rustning på bryst og ben. */
  chestParts: RegExp;
  legParts: RegExp;
  isUpperBody: (bone: string) => boolean;
  hips: string;
  /** Baglæns gang: samme klip afspillet bagfra. */
  reversed?: Partial<Record<Locomotion, boolean>>;
  /** Figurer med eget skelet og egne klip i glb'en (flagermusen, bjørnen) i stedet for de fælles animationer. */
  ownClips?: boolean;
  /** Figurer på Quaternius' skelet: de fælles realistiske klip og genstande i menneskestørrelse. */
  quaternius?: boolean;
  /** Orkerne: deres egne klip (orc_animations.glb) i stedet for de fælles. */
  orcClips?: boolean;
  /** Klippet, der afspilles, når figuren dukker op (standard: KayKit-skeletternes opvågning). */
  spawn?: string;
  /** Hvor meget stave vippes i hånden (radianer; standard STAFF_TILT). */
  staffTilt?: number;
  /** Klippene, en model med egne klip skal have (der advares i konsollen, hvis nogen mangler). */
  requiredClips?: readonly string[];
  /** Højden (i meter, før skalering) af det øverste punkt, navneskiltet skal stå over, hoved og valg-cylinder; standard er en menneskefigur. */
  heights?: { nameplate: number; head: number; hitboxY: number; hitboxHeight: number; hitboxRadius: number };
}

const KAYKIT: Rig = {
  clipFor: KAYKIT_CLIP_FOR,
  death: (monster) => (monster ? "Death_C_Skeletons" : "Death_A"),
  hit: "Hit_A",
  action: (name) => name,
  slotBones: { mainHand: "handslotr", offHand: "handslotl", head: "head" },
  chestParts: /_(Body|ArmLeft|ArmRight|Cloak)$/,
  legParts: /_(LegLeft|LegRight)$/,
  // Navne som GLTFLoader renser dem: "upperarm.l" → "upperarml".
  isUpperBody: (bone) => /^(spine|chest|head|upperarm|lowerarm|wrist|hand|elbow)/.test(bone),
  hips: "hips",
};

/**
 * Flagermusen: eget skelet, egne klip i glb'en (Hover, Fly, Attack, Hit, Death). Kroppen svæver i selve
 * modellen, så figuren står på jorden og flyver oppe over den.
 */
const BAT: Rig = {
  clipFor: FLYER_CLIP_FOR,
  death: () => "Death",
  hit: "Hit",
  action: () => "Attack",
  slotBones: {},
  chestParts: /^$/,
  legParts: /^$/,
  // Angreb og slag er hele kroppen (styrt og bid), også mens den flyver.
  isUpperBody: () => true,
  hips: "body",
  ownClips: true,
  requiredClips: FLYER_CLIPS,
  heights: { nameplate: 1.8, head: FLYER_BODY_HEIGHT + 0.5, hitboxY: FLYER_BODY_HEIGHT, hitboxHeight: 1, hitboxRadius: 0.8 },
};

/** Lygtemænd og frostblus: flagermusens klip, men de svæver lavere. */
const WISP: Rig = { ...BAT, heights: { ...BAT.heights!, nameplate: 1.55 } };

/**
 * Frostbjørnen: firbenet skelet med egne klip (Idle, Walk, Run, Attack, Hit, Death) i glb'en,
 * i tre farver (scripts/blender/build_bear.py). Ryggen er omkring 0,95 m høj før skalering.
 */
const BEAR: Rig = {
  clipFor: QUADRUPED_CLIP_FOR,
  death: () => "Death",
  hit: "Hit",
  action: () => "Attack",
  slotBones: {},
  chestParts: /^$/,
  legParts: /^$/,
  // Angreb og slag er hele kroppen (rejser sig, slår og bider).
  isUpperBody: () => true,
  hips: "hips",
  ownClips: true,
  requiredClips: QUADRUPED_CLIPS,
  heights: { nameplate: 1.02, head: 0.75, hitboxY: 0.5, hitboxHeight: 1, hitboxRadius: 0.7 },
};

/**
 * Kloakrotten og Rottekongen: samme klipnavne som bjørnen, men eget, lavt skelet med lang hale
 * (scripts/blender/build_rat.py). Navneskiltet sidder højere over kongen, som bærer fem rotter på ryggen.
 */
const RAT: Rig = { ...BEAR, heights: { nameplate: 0.57, head: 0.35, hitboxY: 0.28, hitboxHeight: 0.6, hitboxRadius: 0.6 } };
const RAT_KING: Rig = { ...BEAR, heights: { nameplate: 0.77, head: 0.4, hitboxY: 0.35, hitboxHeight: 0.75, hitboxRadius: 0.6 } };

/**
 * Dalens dyr (6.145, scripts/blender/build_wildlife.py): bjørnens klipnavne, men hvert sit mål. Højderne er for
 * figuren i naturlig størrelse; spillet skalerer. Hjortens navn står over ryggen og ikke over gevirets spidser, som kun er oppe, når den løfter hovedet.
 */
const DEER: Rig = { ...BEAR, heights: { nameplate: 1.5, head: 1.4, hitboxY: 0.85, hitboxHeight: 1.7, hitboxRadius: 0.75 } };
const STAG: Rig = { ...BEAR, heights: { nameplate: 1.9, head: 1.5, hitboxY: 1, hitboxHeight: 2, hitboxRadius: 0.75 } };
const WOLF: Rig = { ...BEAR, heights: { nameplate: 1.12, head: 0.85, hitboxY: 0.5, hitboxHeight: 1, hitboxRadius: 0.75 } };
const BOAR: Rig = { ...BEAR, heights: { nameplate: 1, head: 0.6, hitboxY: 0.45, hitboxHeight: 0.95, hitboxRadius: 0.75 } };
const PIGLET: Rig = { ...BEAR, heights: { nameplate: 0.87, head: 0.55, hitboxY: 0.45, hitboxHeight: 1, hitboxRadius: 0.8 } };
/** Ravneskovens grævling (6.203): lav og bred. */
const BADGER: Rig = { ...BEAR, heights: { nameplate: 0.5, head: 0.24, hitboxY: 0.2, hitboxHeight: 0.5, hitboxRadius: 0.5 } };
/** Slangen ligger fladt, så skiltet og feltet, man klikker på, er større end den selv. */
const SNAKE: Rig = { ...BEAR, heights: { nameplate: 0.45, head: 0.2, hitboxY: 0.25, hitboxHeight: 0.55, hitboxRadius: 0.75 } };

/** Strandens krabber (6.201, scripts/blender/build_crab.py): brede og lave; de går sidelæns i klippene selv. */
const CRAB: Rig = { ...BEAR, heights: { nameplate: 1.05, head: 0.6, hitboxY: 0.42, hitboxHeight: 0.9, hitboxRadius: 1 } };

/** Luften (m) mellem issen og et monsters skilt. */
const PLATE_GAP = 0.1;
/** Højden (m) over fødderne af hovedets led og af figurens øverste punkt over det, i hvile. */
interface Crown { head: number; top: number }
/** Målene for hver slags fast, oprejst model, taget første gang den hentes. */
const crowns = new Map<string, Crown>();

/** Spillets (KayKits) angrebsnavne → Universal Animation Library. */
function realisticAction(name: string): string {
  if (name === "1H_Melee_Attack_Chop") return "Sword_Regular_A";
  if (name === "1H_Melee_Attack_Slice_Diagonal") return "Sword_Regular_B";
  if (name === "1H_Melee_Attack_Slice_Horizontal") return "Sword_Regular_C";
  if (name.startsWith("2H_Melee")) return "Sword_Attack";
  if (name.startsWith("Dualwield")) return "Sword_Regular_B";
  if (name.startsWith("Spellcast")) return "Spell_Simple_Shoot";
  if (name.includes("Ranged")) return "OverhandThrow";
  if (name === "Block") return "Sword_Block";
  if (name === "Unarmed_Melee_Attack_Punch_A") return "Punch_Jab";
  if (name === "Unarmed_Melee_Attack_Punch_B") return "Punch_Cross";
  if (name.startsWith("Hit_")) return "Hit_Chest";
  return "Sword_Attack";
}

const QUATERNIUS: Rig = {
  quaternius: true,
  clipFor: {
    idle: "Idle_Loop",
    walk: "Walk_Loop",
    run: "Jog_Fwd_Loop",
    back: "Walk_Loop",
    strafeLeft: "Jog_Fwd_Loop",
    strafeRight: "Jog_Fwd_Loop",
    jump: "Jump_Loop",
    fall: "Jump_Loop",
  },
  reversed: { back: true },
  death: () => "Death01",
  hit: "Hit_Chest",
  action: realisticAction,
  slotBones: { mainHand: "hand_r", offHand: "hand_l", head: "Head" },
  // Håndknoglerne: +Y mod knoerne, +Z ud af tommelfingersiden (fra lillefinger mod
  // pegefinger), ±X håndfladen. Genstandene er modelleret med grebet i origo, klingen
  // langs +Y (tommelfingersiden), æggen mod +X (knoerne) og forsiden mod +Z (håndryggen).
  realisticGrip: {
    mainHand: { position: [-0.02, 0.085, 0], axes: [[0, 1, 0], [0, 0, 1], [1, 0, 0]] },
    // Spejlet: håndryggen er -X på venstre hånd, så X vender mod håndleddet.
    offHand: { position: [0.02, 0.085, 0], axes: [[0, -1, 0], [0, 0, 1], [-1, 0, 0]] },
    // Hovedknoglen vender som figuren (+Y op, +Z frem); hjelmen har origo i leddet.
    head: { position: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] },
  },
  slotOffset: {
    mainHand: { position: [0, 0.08, 0.02], rotation: [-Math.PI / 2, 0, 0], scale: 0.85 },
    offHand: { position: [0, 0.08, -0.02], rotation: [0, 0, Math.PI / 2], scale: 0.85 },
  },
  hiddenByHeadgear: /_Head_Hood$/,
  chestParts: /_(Body|Arms_1|Arms|Acc_Pauldrons?)(_\d)?$/,
  legParts: /_Legs$/,
  isUpperBody: (bone) => /^(spine|neck|Head|clavicle|upperarm|lowerarm|hand|index|middle|pinky|ring|thumb)/.test(bone),
  hips: "pelvis",
};

/** Orkerne: Quaternius' skelet med egne bevægelser (se orcRig.ts). */
function orcRig(model: OrcModel): Rig {
  const { clipFor, death, hit, stagger, spawn, action } = orcClips(model);
  return {
    ...QUATERNIUS, clipFor, hit, stagger, spawn, action, death: () => death, orcClips: true,
    staffTilt: THREE.MathUtils.degToRad(ORC_STAFF_TILT), requiredClips: [...new Set([...Object.values(clipFor), death, hit, stagger, spawn])],
  };
}

/** Monstre med et eget skelet eller egne klip i den realistiske stil, efter modelnavn. */
const OWN_RIGS: Readonly<Record<string, Rig>> = {
  bat: BAT,
  bat_brown: BAT,
  bat_pale: BAT,
  frost_wisp: WISP,
  frost_bear_white: BEAR,
  frost_bear_brown: BEAR,
  frost_bear_grey: BEAR,
  deer_hind: DEER,
  deer_stag: STAG,
  wolf: WOLF,
  wolf_winter: WOLF,
  wolf_dark: WOLF,
  boar: BOAR,
  boar_piglet: PIGLET,
  badger: BADGER,
  crab: CRAB,
  crab_stone: CRAB,
  viper: SNAKE,
  viper_black: SNAKE,
  viper_copper: SNAKE,
  sewer_rat: RAT,
  rat_king: RAT_KING,
  orc_warrior: orcRig("orc_warrior"),
  orc_scout: orcRig("orc_scout"),
  orc_shaman: orcRig("orc_shaman"),
};

/** Hvilken Quaternius-figur en KayKit-model bliver til (spillere i rangertøj, NPC'er i bondetøj). */
function realisticFigure(model: CharacterModel, npc: boolean): RealisticFigure {
  const female = model === "rogue" || model === "mage" || model === "priest";
  return `${female ? "female" : "male"}_${npc ? "peasant" : "ranger"}`;
}

/** Modelnavnet på en genstand (tomt uden model). */
function modelOf(id: string): string {
  const visual = ITEMS[id]?.visual;
  return visual && "model" in visual ? visual.model : "";
}

function tintOf(id: string): string | null {
  const visual = ITEMS[id]?.visual;
  return visual && "tint" in visual ? visual.tint : null;
}


/** `cls`: klassen et menneskemonster blev født som (uden realistisk model vises klassens KayKit-figur). */
export type ViewKind =
  | { type: "player"; model: CharacterModel; appearance?: Appearance | null }
  /** `model` er det udseende, et monster med flere fik (MonsterDef.models, se monsterModelFor). */
  | { type: "monster"; kind: MonsterKind; cls?: CharacterModel; model?: string };

export interface ViewOptions {
  /** sessionId eller monster-id; bruges når man klikker på figuren. */
  id: string;
  name: string;
  level: number;
  kind: ViewKind;
  isLocal?: boolean;
  /** En NPC: venlig farve og titel i stedet for niveau og livsbjælke. */
  npcTitle?: string;
  /** En NPC, der kæmper (6.146): livsbjælken ses, når den er såret. */
  guard?: boolean;
  /** En af byens folk (6.140): eget tøj, størrelse og hverdagens bevægelser. */
  folk?: { gear: Recipe["gear"]; scale: number };
  /** Et menneskemonsters egen person og hverdagstøj (6.162); udstyret, det bærer, kommer uden på. */
  person?: { appearance: Appearance; clothes: Recipe["gear"] };
  /** Model og navneskilt hentes først med load(): i Dalen er der hundredvis af dyr, man aldrig kommer i nærheden af (6.156). */
  lazy?: boolean;
}

/** Tegnet over en NPC: "!" har en quest til en, "?" venter på at man afleverer. */
export type QuestMarker = "available" | "ready" | "active" | null;
/** En NPC kan have begge slags på én gang: de almindelige quests er gule, fagenes er grønne (6.176). */
export type QuestMarkers = Record<QuestKind, QuestMarker>;
export const QUEST_COLORS: Record<QuestKind, string> = { story: "#ffd23a", craft: "#4fe05a" };
/** En quest i gang er dæmpet, men fagets kan stadig kendes. */
export const QUEST_IDLE: Record<QuestKind, string> = { story: "#b8b8b8", craft: "#8db391" };
export const questColor = (kind: QuestKind, mark: QuestMarker): string => (mark === "active" ? QUEST_IDLE : QUEST_COLORS)[kind];

interface OverlayTrack {
  bone: THREE.Object3D;
  path: "quaternion" | "position";
  at: THREE.Interpolant;
}

interface Overlay {
  clip: string;
  tracks: OverlayTrack[];
  bones: THREE.Object3D[];
  /** Med skjold på armen bliver den, hvor den er, mens den anden slår: klippene fører den tværs over kroppen. */
  stillArm: boolean;
  elapsed: number;
  /** Figuren vakler og kan ikke andet imens. */
  stagger: boolean;
  /** Bevægelsens længde i sekunder, som den afspilles. */
  duration: number;
  /** Klippets tid efter så mange sekunder. */
  time: (elapsed: number) => number;
  /** Sekunder til slaget falder; null, når bevægelsen ikke er et slag. */
  contact: number | null;
  /** Så meget bevægelsen fylder (1 = helt). */
  weight: number;
  loop: boolean;
}

export interface ActionOptions {
  /** Evnen bag bevægelsen: figurer med eget udseende har egne klip til nogle af dem. */
  ability?: AbilityDef;
  /** Varslet før et tungt angreb (sekunder): slaget falder, når det er gået. */
  windup?: number;
  /** Et automatisk slag må ikke afbryde et slag, der ikke er faldet endnu. */
  yields?: boolean;
}

/**
 * Visuel repræsentation af en figur eller et monster: model, animationer,
 * navneskilt og en usynlig "klikflade" til at vælge den som mål.
 *
 * Bevægelsesanimationen kører i én mixer. Angreb og "ramt" afspilles i en
 * anden mixer ovenpå og blandes kun ind i overkroppen, så figuren kan løbe
 * og slå på samme tid. Står den stille, bruges hele kroppen.
 */
export class CharacterView {
  readonly root = new THREE.Group();
  /** Usynlig cylinder der rammes, når man klikker på figuren. */
  readonly hitbox: THREE.Mesh;
  readonly nameplate: Nameplate;
  private crown: Crown | null = null;
  /** Hvor højt (m) en hat, der hænger på hovedet, når op over hovedets led. */
  private hatTop = 0;
  /** Det højeste, figuren har på hovedet, målt fra hovedets led, og skiltets plads, når den står op. */
  private worn = 0;
  private plateY = 0;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly clips = new Map<string, THREE.AnimationClip>();
  private readonly overlayTracks = new Map<string, { full: OverlayTrack[]; upper: OverlayTrack[] }>();
  private bones: THREE.Object3D[] = [];
  private handBone: THREE.Object3D | null = null;
  private upperBones: THREE.Object3D[] = [];
  private current: THREE.AnimationAction | null = null;
  private overlay: Overlay | null = null;
  /** Knogler, hvis stilling i sidste billede var blandet; de lægges tilbage, før bevægelsen regnes videre. */
  private blended: THREE.Object3D[] = [];
  /** Så længe endnu (s) står figuren stille, fordi et slag netop faldt. */
  private frozen = 0;
  private readonly rock = new BodyRock();
  /** I kamp står figuren i kampstilling i stedet for at hænge med armene. */
  private fighting = false;
  private casting = false;
  private locomotion: Locomotion = "idle";
  private dead = false;
  /** Venstre underarm, der bøjes op, mens figuren holder en fakkel (se TORCH_ELBOW). */
  private torchElbow: THREE.Object3D | null = null;
  /** En hel-krops-animation (fx opvågning) der kører, indtil den er færdig. */
  private special: THREE.AnimationAction | null = null;
  private pendingSpawn = false;
  private disposed = false;
  private loading = false;
  /** Hast-effekt: lysende ring ved fødderne og striber, der stiger op. */
  private haste: THREE.Group | null = null;
  /** Bevægelsen, en stillestående figur laver i stedet for at stå (6.140). */
  private posed: string | null = null;
  private tools: readonly Tool[] = [];
  private toolObjects: THREE.Object3D[] = [];
  /** Redskaber, der hænger lodret i hånden (spand og kurv). */
  private hanging: THREE.Object3D[] = [];
  private makeClip: ((name: string) => THREE.AnimationClip | null) | null = null;
  private readonly savedQuat: THREE.Quaternion[] = [];
  private readonly savedPos: THREE.Vector3[] = [];
  private model: THREE.Object3D | null = null;
  /** Spillerens egen, konfigurerede figur (kun i den realistiske stil). */
  private human: Human | null = null;
  private equipment: VisibleEquipment = { ...NO_EQUIPMENT };
  /** Våbenmodeller hængt på hænderne (fjernes, når udstyret skifter). */
  private attached: THREE.Object3D[] = [];
  /** Våbnet i højre hånd og dets spids og midte (til sporet efter et sving). */
  private blade: { pivot: THREE.Object3D; tip: THREE.Vector3; base: THREE.Vector3 } | null = null;
  /** Holder udstyret i hænderne ude af kroppen (ikke orkerne, hvis klip er lavet til deres våben). */
  private guard: GripGuard | null = null;
  /** Skjold eller bog på venstre arm. */
  private shielded = false;
  private equipmentVersion = 0;
  private hips: THREE.Object3D | null = null;
  /** Tåballerne, venstre og højre (kun figurer med menneskefødder). */
  private feet: [THREE.Object3D, THREE.Object3D] | null = null;
  private questMarkers: THREE.Sprite[] = [];
  private questMarkerKey = "";
  private age = 0;
  /** Størrelse i forhold til et almindeligt skelet (kaptajnen og kongen er større). */
  private readonly scale: number;
  /** Modellens skelet (KayKit, eller Quaternius i den realistiske prøve). */
  private readonly rig: Rig;
  /** Klassefiguren et menneskemonster vises som (ellers null). */
  private readonly humanFigure: CharacterModel | null;

  constructor(readonly options: ViewOptions) {
    const isMonster = options.kind.type === "monster";
    const def = options.kind.type === "monster" ? MONSTERS[options.kind.kind] : undefined;
    this.scale = def?.scale ?? options.folk?.scale ?? 1;
    // Monstre med en realistisk model bruger også Quaternius-skelettet.
    const realisticMonster = options.kind.type === "monster" && hasRealisticMonster(options.kind.kind, options.kind.model);
    const ownRig = options.kind.type === "monster" ? OWN_RIGS[realisticMonsterFile(options.kind.kind, options.kind.model)] : undefined;
    this.rig = isRealistic() && (!isMonster || realisticMonster) ? ownRig || QUATERNIUS : KAYKIT;
    // Et menneskemonster uden (realistisk) model vises som sin klasses figur med figurernes animationer.
    this.humanFigure = options.kind.type === "monster" && !!options.kind.cls && this.rig === KAYKIT ? options.kind.cls : null;
    this.nameplate = new Nameplate(options.name, options.level, {
      color: options.npcTitle ? "#bcd6a6" : options.isLocal ? "#eadcb4" : def?.rare ? "#c3a4e6" : def?.elite ? "#e6c66a" : def && isNeutral(def) ? "#ddd3a4" : isMonster ? "#e0a798" : "#ece9e2",
      health: options.npcTitle ? (options.guard ? "wounded" : "never") : isMonster ? "targeted" : "wounded",
      foe: isMonster && !options.npcTitle,
      ornate: !!def && !options.npcTitle && (!!def.rare || !!def.elite),
      subtitle: options.npcTitle,
    });
    // Skiltet står lige over hovedet (6.184); for de oprejste findes højden, når modellen er hentet (measureCrown).
    this.nameplate.sprite.position.y = (this.rig.heights?.nameplate ?? 1.85) * this.scale + PLATE_GAP;
    this.nameplate.sprite.center.y = PLATE_FOOT;
    this.root.add(this.nameplate.sprite);

    this.hitbox = new THREE.Mesh(
      new THREE.CylinderGeometry(this.rig.heights?.hitboxRadius ?? 0.55, this.rig.heights?.hitboxRadius ?? 0.55, this.rig.heights?.hitboxHeight ?? 2, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.hitbox.position.y = (this.rig.heights?.hitboxY ?? 1) * this.scale;
    this.hitbox.scale.setScalar(this.scale);
    this.hitbox.userData.entityId = options.id;
    this.root.add(this.hitbox);

    this.root.add(this.rock.group);
    if (!options.lazy) this.load();
  }

  /** Henter figuren, første gang den skal ses. */
  load() {
    if (this.loading) return;
    this.loading = true;
    this.nameplate.show();
    void this.loadModel();
  }

  /** Modellen er hentet, har sit udstyr på og kan ses. */
  get loaded(): boolean {
    return this.current !== null;
  }

  get isDead(): boolean {
    return this.dead;
  }

  /** Tåballernes højde over figurens fødder, som den blev tegnet sidst; null uden menneskefødder. */
  footHeights(): [left: number, right: number] | null {
    if (!this.feet || this.dead || this.special) return null;
    const floor = this.root.matrixWorld.elements[13]!;
    return [this.feet[0].matrixWorld.elements[13]! - floor, this.feet[1].matrixWorld.elements[13]! - floor];
  }

  get airborne(): boolean {
    return this.locomotion === "jump" || this.locomotion === "fall";
  }

  /** Viser (eller fjerner) et udråbstegn eller spørgsmålstegn over hovedet. */
  setQuestMarkers(markers: QuestMarkers | null) {
    const shown = (["story", "craft"] as const).flatMap((kind) => (markers?.[kind] ? [{ kind, mark: markers[kind] }] : []));
    const key = shown.map((m) => m.kind + m.mark).join();
    if (key === this.questMarkerKey) return;
    this.questMarkerKey = key;
    for (const s of this.questMarkers) {
      this.root.remove(s);
      s.material.dispose();
    }
    this.questMarkers = shown.map(({ kind, mark }, i) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: markerTexture(mark === "available" ? "!" : "?", questColor(kind, mark)), depthWrite: false }));
      sprite.scale.set(0.7, 0.7, 1);
      // To mærker står ved siden af hinanden på skærmen, uanset hvordan figuren vender.
      sprite.center.x = shown.length === 1 ? 0.5 : i === 0 ? 0.85 : 0.15;
      sprite.position.y = this.markerY;
      sprite.renderOrder = 11;
      sprite.layers.set(OVERLAY_LAYER);
      this.root.add(sprite);
      return sprite;
    });
  }

  /** Questmærket svæver lige over navneskiltet. */
  private get markerY(): number {
    return this.nameplate.sprite.position.y + 0.85;
  }

  setTransform(x: number, y: number, z: number, rotY: number) {
    this.root.position.set(x, y, z);
    this.root.rotation.y = rotY;
  }

  setLocomotion(locomotion: Locomotion) {
    if (locomotion === this.locomotion) return;
    this.locomotion = locomotion;
    if (!this.dead && !this.special) this.playLocomotion();
  }

  /** Hvad figuren laver, når den står stille (et klip fra src/human/clips.ts eller biblioteket); null = bare står. */
  setPose(clip: string | null, clock?: number) {
    // Det, flere laver i takt (6.183), følger uret og ikke det tidspunkt, hver især begyndte.
    if (clock !== undefined && clip === this.posed && this.current && this.current === this.actions.get(clip!)) {
      const { duration } = this.current.getClip();
      const at = clock % duration, off = Math.abs(at - this.current.time);
      if (Math.min(off, duration - off) > 0.12) this.current.time = at;
    }
    if (clip === this.posed) return;
    this.posed = clip;
    if (clip === "Human_RingDance2" && this.model) flowDress(this.model, 1);
    if (this.locomotion === "idle" && !this.dead && !this.special) this.playLocomotion(0.35);
  }

  /** En enkelt bevægelse oven i det, figuren gør (rækker ud, drikker). */
  gesture(clip: string) {
    this.overlayClip(clip);
  }

  /** I kamp (eller lige efter) står figuren med våbnet fremme. */
  setFighting(on: boolean) {
    if (on === this.fighting) return;
    this.fighting = on;
    if (this.locomotion === "idle" && !this.dead && !this.special) this.playLocomotion(0.3);
  }

  /** Figuren samler en formular, til den bliver sluppet eller afbrudt. */
  setCasting(on: boolean) {
    if (on === this.casting) return;
    this.casting = on;
    if (this.staggering) return;
    if (on) {
      if (this.ownFigure) this.overlayClip("Human_CastLoop", { loop: true });
    } else if (this.overlay?.loop) this.stopOverlay();
  }

  /** Figuren vakler: et tungt angreb slog fejl. */
  setStaggered(on: boolean) {
    this.rock.staggered = on && !this.dead;
  }

  /** Hverdagens redskaber i hånden eller på ryggen (kun figurer med eget udseende). */
  setTools(tools: readonly Tool[]) {
    if (tools.length === this.tools.length && tools.every((t, i) => t === this.tools[i])) return;
    this.tools = tools;
    if (this.mixer) void this.placeTools();
  }

  private async placeTools() {
    const { human } = this;
    if (!human) return;
    const tools = this.tools;
    const { HANGING, WORN, makeTool, wearTool } = await import("../human/tools");
    const objects = await Promise.all(tools.map((t) => (t === "axe" ? instantiateItem("felling_axe", true) : t === "pickaxe" ? instantiateItem("pickaxe", true) : makeTool(t))));
    if (this.disposed || tools !== this.tools) return;
    for (const o of this.toolObjects) o.removeFromParent();
    this.toolObjects = [];
    this.hanging = [];
    const spine = human.bones.find((b) => b.name === "spine_03")!;
    tools.forEach((kind, i) => {
      const o = objects[i]!;
      keepSnowOff(o);
      if (WORN[kind]) wearTool(o, kind, spine, { pos: human.base.at("spine_03"), quat: human.base.joints[human.base.id.get("spine_03")!]!.quat });
      else {
        const bone = human.bones.find((b) => b.name === this.rig.slotBones.mainHand);
        const grip = this.rig.realisticGrip?.mainHand;
        if (!bone || !grip) return;
        const pivot = new THREE.Group();
        pivot.position.fromArray(grip.position);
        const [x, y, z] = grip.axes.map((a) => new THREE.Vector3().fromArray(a));
        if (HANGING.has(kind)) this.hanging.push(pivot);
        else pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x!, y!, z!));
        pivot.add(o);
        bone.add(pivot);
        this.toolObjects.push(pivot);
        return;
      }
      this.toolObjects.push(o);
    });
    this.castShadows(this.shadow);
  }

  /** Klippet, hvis det findes; hverdagens klip regnes ud, første gang de skal bruges. */
  private ensureClip(name: string): boolean {
    if (this.clips.has(name)) return true;
    const clip = this.mixer ? this.makeClip?.(name) : null;
    if (!clip || !this.mixer) return false;
    this.clips.set(name, clip);
    this.actions.set(name, this.mixer.clipAction(clip));
    return true;
  }

  setHealth(hp: number, maxHp: number) {
    this.nameplate.setHealth(hp, maxHp);
  }

  /** Er figuren spillerens valgte mål? */
  setTargeted(targeted: boolean) {
    this.nameplate.setTargeted(targeted);
  }

  setLevel(level: number) {
    this.nameplate.setLevel(level);
  }

  /** Et monster med skeletternes egne animationer (dødsfald og opvågning). */
  private get isSkeleton(): boolean {
    return this.options.kind.type === "monster" && !this.humanFigure;
  }

  /** Viser døden (en gang) eller vender tilbage til livet. */
  setDead(dead: boolean) {
    if (dead === this.dead) return;
    this.dead = dead;
    this.casting = false;
    this.stopOverlay();
    if (!dead) this.rock.reset();
    this.rock.staggered = false;
    this.special = null;
    this.nameplate.setDead(dead);
    if (dead) {
      const death = this.rig.death(this.isSkeleton);
      this.play(this.clips.has(death) ? death : this.rig.death(false), FADE, true);
    } else {
      this.playLocomotion();
    }
  }

  /** Viser det udstyr, figuren eller monstret bærer. */
  setEquipment(equipment: VisibleEquipment) {
    const e = this.equipment;
    if ((Object.keys(e) as Array<keyof VisibleEquipment>).every((k) => e[k] === equipment[k])) return;
    this.equipment = { ...equipment };
    void this.applyEquipment();
  }

  /** Monstre der dukker op, kravler op af jorden. */
  playSpawn() {
    if (!this.mixer) {
      this.pendingSpawn = this.loading;
      return;
    }
    const clip = this.rig.spawn ?? "Spawn_Ground_Skeletons";
    const action = this.actions.get(clip);
    if (this.dead) return;
    // Opvågningen findes kun til KayKit-skelettet; realistiske monstre står bare op, hvis de ikke har deres egen.
    if (!action) return this.playLocomotion(0);
    this.special = action;
    this.play(clip, 0, true);
  }

  /** Udseendet, figuren bygges af (spillere, NPC'er og menneskemonstre); null = en færdig model. */
  private get appearance(): Appearance | null {
    const { kind, person } = this.options;
    return (kind.type === "player" ? kind.appearance : person?.appearance) ?? null;
  }

  /** En figur med eget udseende og de klip, der hører til (src/human/clips.ts). */
  private get ownFigure(): boolean {
    return !!this.human && !!this.makeClip && !this.options.folk;
  }

  /** Afspiller et angreb (eller en anden kort bevægelse) oven på det, figuren gør. */
  playAction(name: string, options: ActionOptions = {}) {
    if (this.staggering) return;
    if (options.yields && this.overlay?.contact != null && this.overlay.elapsed < this.overlay.contact) return;
    const { mainHand, offHand } = this.equipment;
    const own = this.ownFigure ? ownClip(name, { mainHand: modelOf(mainHand), offHand: modelOf(offHand) }, options.ability) : null;
    // Et varslet angreb ser ens ud hver gang, så man lærer det at kende.
    const clip = own ?? this.rig.action(name, options.windup ? 1 : undefined);
    this.overlayClip(clip, { strike: true, windup: options.windup });
  }

  /** Spilleren arbejder i et fag (6.161): ét tag med hammeren eller hakken. */
  playWork(clip: string) {
    if (this.staggering || !this.ownFigure || !this.ensureClip(clip)) return;
    this.overlayClip(clip);
  }

  private overlayClip(clip: string, options: { strike?: boolean; windup?: number; weight?: number; loop?: boolean; stagger?: { seconds: number; time: (t: number) => number } } = {}) {
    if (this.dead || this.special) return;
    const tracks = this.overlayTracks.get(clip) ?? this.buildOverlay(clip);
    const source = this.clips.get(clip);
    if (!tracks || !source) return;
    const upperOnly = this.locomotion !== "idle" && !options.windup && !options.stagger && !WHOLE_BODY.has(clip);
    const strike: Strike = options.strike ? strikeTiming(clip, source.duration) : { from: 0, contact: 0, rate: 1 };
    const { windup, stagger, loop = false } = options;
    const end = source.duration;
    this.stopOverlay();
    this.overlay = {
      clip,
      tracks: upperOnly ? tracks.upper : tracks.full,
      bones: upperOnly ? this.upperBones : this.bones,
      stillArm: this.shielded && /^Sword_(Regular|Attack)/.test(clip),
      elapsed: 0,
      duration: stagger ? stagger.seconds : loop ? Infinity : windup ? windup + end - (strike.from + strike.contact * strike.rate) : (end - strike.from) / strike.rate,
      stagger: !!stagger,
      time: stagger ? stagger.time : loop ? (t) => t % end : windup ? (t) => Math.min(end, windupTime(strike, windup, t)) : (t) => Math.min(end, strike.from + t * strike.rate),
      contact: options.strike ? (windup ?? strike.contact) : null,
      weight: options.weight ?? 1,
      loop,
    };
  }

  /** Opgiver bevægelsen (et varslet angreb blev afbrudt). */
  cancelAction() {
    this.stopOverlay();
  }

  /** Sekunder til figurens igangværende slag falder (0, når det er faldet). */
  contactDelay(): number {
    const o = this.overlay;
    return o && o.contact !== null ? Math.max(0, o.contact - o.elapsed) : DEFAULT_CONTACT;
  }

  /** Er figuren midt i selve hugget? Så efterlader våbnet et spor. */
  get swinging(): boolean {
    const o = this.overlay;
    return !!o && o.contact !== null && o.elapsed > o.contact - 0.18 && o.elapsed < o.contact + 0.1;
  }

  /** Våbnets spids og midte i verden; false uden et våben, der kan svinges. */
  bladePoints(tip: THREE.Vector3, base: THREE.Vector3): boolean {
    if (!this.blade || !this.root.visible) return false;
    this.blade.pivot.updateWorldMatrix(true, false);
    tip.copy(this.blade.tip).applyMatrix4(this.blade.pivot.matrixWorld);
    base.copy(this.blade.base).applyMatrix4(this.blade.pivot.matrixWorld);
    return true;
  }

  /** Holder figuren stille et øjeblik, når et slag falder. */
  freeze(seconds: number) {
    this.frozen = Math.max(this.frozen, seconds);
  }

  /**
   * Et slag rammer fra retningen (dx, dz). Lette slag giver et stød i kroppen; kun de tunge får figuren
   * til at krympe sig, og aldrig midt i dens eget slag.
   */
  playHit(weight: "light" | "heavy" | "kill" = "heavy", dx = 0, dz = 0) {
    const turn = this.root.rotation.y;
    if (dx || dz) this.rock.jolt(dx, dz, turn, weight === "light" ? 0.4 : 1);
    if (weight === "kill" && (dx || dz)) this.rock.shove(dx, dz, turn);
    if (this.dead || this.overlay) return;
    this.overlayClip(this.rig.hit, { weight: weight === "light" ? 0.45 : 1 });
  }

  /** Figuren er slået ud af balance og gør ikke andet imens. */
  get staggering(): boolean {
    return !!this.overlay?.stagger;
  }

  /**
   * Slaget fra (dx, dz) får figuren til at vakle i `seconds` (6.157). Det, den var i gang med, slippes. Mennesker og
   * orker har deres eget klip; alle andre bruger deres ryk, strakt ud, og svajer med hele kroppen.
   */
  playStagger(seconds: number, dx = 0, dz = 0) {
    if (this.dead) return;
    const own = this.rig.stagger ?? (this.rig.quaternius ? "Human_Stagger" : null);
    const clip = own && this.ensureClip(own) ? own : this.rig.hit;
    this.rock.daze(dx, dz, this.root.rotation.y, seconds, clip !== own);
    const length = this.clips.get(clip)?.duration ?? 0;
    this.overlayClip(clip, { stagger: { seconds, time: (t) => (clip === own ? (t / seconds) * length : dazeTime(length, seconds, t)) } });
  }

  private orb: THREE.Object3D | null = null;

  /** Tænder eller slukker den lysende kugle over hovedet; farven følger klassen. */
  setOrb(model: CharacterModel | null) {
    if ((model !== null) === (this.orb !== null)) return;
    this.orb?.removeFromParent();
    this.orb = model && createLightOrb(model, 3.25);
    if (this.orb) this.root.add(this.orb);
  }

  /** Tænder/slukker den visuelle effekt for fartbuffet Hast. */
  setHaste(on: boolean) {
    if (on === (this.haste !== null)) return;
    if (!on) {
      this.disposeHaste();
      return;
    }
    const group = new THREE.Group();
    const mat = () =>
      new THREE.MeshBasicMaterial({
        color: 0x7fe8ff,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.75, 32), mat());
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    ring.name = "ring";
    group.add(ring);
    const streakGeo = new THREE.PlaneGeometry(0.04, 0.5);
    for (let i = 0; i < 6; i++) {
      const streak = new THREE.Mesh(streakGeo, mat());
      const a = (i / 6) * Math.PI * 2;
      streak.userData = { a, phase: i / 6 };
      streak.name = "streak";
      streak.position.set(Math.cos(a) * 0.6, 0.5, Math.sin(a) * 0.6);
      streak.rotation.y = -a + Math.PI / 2;
      group.add(streak);
    }
    this.haste = group;
    this.root.add(group);
  }

  private disposeHaste() {
    const g = this.haste;
    if (!g) return;
    this.haste = null;
    g.removeFromParent();
    const geos = new Set<THREE.BufferGeometry>();
    g.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        geos.add(o.geometry);
        (o.material as THREE.Material).dispose();
      }
    });
    geos.forEach((geo) => geo.dispose());
  }

  private animateHaste() {
    const g = this.haste;
    if (!g) return;
    const t = this.age;
    for (const child of g.children) {
      const m = child as THREE.Mesh;
      const mat = m.material as THREE.MeshBasicMaterial;
      if (child.name === "ring") {
        child.scale.setScalar(1 + Math.sin(t * 6) * 0.08);
        mat.opacity = 0.45 + Math.sin(t * 6) * 0.15;
      } else {
        const f = (t * 1.6 + (child.userData.phase as number)) % 1;
        child.position.y = 0.1 + f * 1.7;
        mat.opacity = Math.sin(f * Math.PI) * 0.7;
      }
    }
  }

  update(dt: number) {
    this.rock.update(dt);
    if (this.frozen > 0) {
      this.frozen -= dt;
      return;
    }
    const distance = this.root.position.distanceTo(figureEye);
    const shadow = castsShadow(distance, this.height, this.shadow);
    if (shadow !== this.shadow) this.castShadows(shadow);
    // Langt væk bevæges figuren sjældnere, men i samme fart.
    this.saved += dt;
    if (this.saved < animationGap(distance, this.height)) return;
    dt = this.saved;
    this.saved = 0;
    this.guard?.release();
    this.animate(dt);
    // Efter animationen (som sætter knoglen på ny hvert billede): albuen løfter faklen.
    if (this.torchElbow && !this.dead) this.torchElbow.quaternion.multiply(TORCH_ELBOW);
    for (const o of this.hanging) {
      o.parent!.getWorldQuaternion(hangQ);
      o.quaternion.copy(hangQ.invert()).multiply(hangTurn.setFromAxisAngle(UP, this.root.rotation.y));
    }
    this.human?.update(dt, this.locomotion === "run" ? 4 : this.locomotion === "idle" ? 0 : 1.5);
    this.followHead(dt);
    this.guard?.update(dt);
  }

  private animate(dt: number) {
    this.age += dt;
    this.animateHaste();
    for (const s of this.questMarkers) s.position.y = this.markerY + Math.sin(this.age * 2.5) * 0.08;
    // Bevægelsen regnes videre fra sin egen stilling, ikke fra den blandede (mixeren rører ikke knogler, der står stille).
    this.unblend();
    this.mixer?.update(dt);
    const overlay = this.overlay;
    if (!overlay) return;

    // Gem bevægelsens pose, læg angrebet ovenpå, og bland de to.
    const { bones } = overlay;
    for (let i = 0; i < bones.length; i++) {
      (this.savedQuat[i] ??= new THREE.Quaternion()).copy(bones[i]!.quaternion);
      (this.savedPos[i] ??= new THREE.Vector3()).copy(bones[i]!.position);
    }
    this.blended = bones;
    overlay.elapsed += dt;
    const t = overlay.elapsed;
    const at = overlay.time(t);
    for (const track of overlay.tracks) track.bone[track.path].fromArray(track.at.evaluate(at) as unknown as number[]);
    const w = overlay.weight * Math.min(1, t / ACTION_FADE_IN, Math.max(0, (overlay.duration - t) / ACTION_FADE_OUT));
    for (let i = 0; i < bones.length; i++) {
      const bone = bones[i]!;
      const k = overlay.stillArm && SHIELD_ARM.test(bone.name) ? 0 : w;
      bone.quaternion.copy(blendQ.copy(this.savedQuat[i]!).slerp(bone.quaternion, k));
      bone.position.copy(blendP.copy(this.savedPos[i]!).lerp(bone.position, k));
    }
    if (t >= overlay.duration) this.stopOverlay();
  }

  private unblend() {
    const { blended } = this;
    for (let i = 0; i < blended.length; i++) {
      blended[i]!.quaternion.copy(this.savedQuat[i]!);
      blended[i]!.position.copy(this.savedPos[i]!);
    }
    this.blended = [];
  }

  /** Verdenspunkt over hovedet (til skadetal og projektiler). */
  headPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.root.position).setY(this.root.position.y + (this.rig.heights ? this.rig.heights.head * this.scale : 2.1));
  }

  /** Hvor kroppen ligger på jorden (et lig ligger ikke, hvor figuren stod). */
  groundPosition(target = new THREE.Vector3()): THREE.Vector3 {
    if (!this.hips) return target.copy(this.root.position);
    this.hips.getWorldPosition(target);
    return target.setY(this.root.position.y);
  }

  /** Et monster, der danser elledans (6.156). */
  private get dances(): boolean {
    const { kind } = this.options;
    return kind.type === "monster" && !!MONSTERS[kind.kind]?.traits?.dances;
  }

  /** Lægger begge hænders sted (som figuren blev tegnet sidst) i `out`, hvis modellen er klar. */
  handsInto(out: THREE.Vector3[]) {
    if (!this.model) return;
    this.palms ??= ["hand_l", "hand_r"].map((name) => this.root.getObjectByName(name)).filter((b) => !!b);
    for (const bone of this.palms) out.push(new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld));
  }
  private palms: THREE.Object3D[] | null = null;

  /** Verdenspunkt i højre hånd (hvor formularer samles og slippes); brystet, hvis modellen ikke er klar. */
  handPosition(target = new THREE.Vector3()): THREE.Vector3 {
    const name = this.rig.slotBones.mainHand;
    if (name && (!this.handBone || this.handBone.name !== name || !this.handBone.parent)) {
      this.handBone = this.root.getObjectByName(name) ?? null;
    }
    if (!this.handBone) return this.chestPosition(target);
    return this.handBone.getWorldPosition(target);
  }

  chestPosition(target = new THREE.Vector3()): THREE.Vector3 {
    return target.copy(this.root.position).setY(this.root.position.y + 1.2);
  }

  dispose() {
    this.disposed = true;
    this.mixer?.stopAllAction();
    this.root.removeFromParent();
    this.disposeHaste();
    this.human?.dispose();
    this.nameplate.dispose();
    this.hitbox.geometry.dispose();
    (this.hitbox.material as THREE.Material).dispose();
  }

  /** Højden (m) op til hovedet. */
  private get height(): number {
    return (this.rig.heights?.head ?? 2.1) * this.scale;
  }

  /** Kaster figuren skygge lige nu? */
  private shadow = true;
  /** Tid (s), der endnu ikke er brugt på bevægelsen. Figurerne begynder forskudt, så de ikke alle bevæges i samme billede. */
  private saved = Math.random() * 0.05;

  private castShadows(on: boolean) {
    this.shadow = on;
    this.model?.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      // Dele, der aldrig kaster skygge (fx en flamme), skal heller ikke gøre det bagefter.
      const casts = (o.userData.casts ??= o.castShadow) as boolean;
      o.castShadow = casts && on;
    });
  }

  /**
   * Måler figuren i hvile, når modellen er hentet, og sætter skiltet over den. En formet figur måles ved hovedets knogle;
   * de faste modeller ved det øverste punkt over hovedet (horn og huer med), én gang pr. slags.
   */
  private measureCrown() {
    const { kind } = this.options;
    const head = this.bones.find((b) => /^head$/i.test(b.name));
    const idle = this.actions.get(this.rig.clipFor.idle);
    if (this.rig.heights || !head || !idle || !this.model) return;
    const key = this.human ? "" : `${this.rig.quaternius}:${kind.type === "monster" ? `${realisticMonsterFile(kind.kind, kind.model)}:${kind.kind}` : kind.model}`;
    this.crown = crowns.get(key) ?? null;
    if (!this.crown) {
      idle.play();
      this.mixer!.update(0);
      // Mens figuren blev hentet, kan den være løftet op fra jorden, fordi den endnu ikke stod i nogen stilling; her sættes den ned igen.
      this.human?.update(0);
      this.root.updateMatrixWorld(true);
      const at = head.getWorldPosition(new THREE.Vector3());
      let top = at.y;
      if (key) {
        const p = new THREE.Vector3();
        this.model.traverse((o) => {
          const mesh = o as THREE.SkinnedMesh;
          if (!mesh.isSkinnedMesh || !mesh.visible) return;
          const count = mesh.geometry.getAttribute("position").count;
          for (let i = 0, step = Math.ceil(count / 1500); i < count; i += step) {
            mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld);
            if (p.y > top && Math.hypot(p.x - at.x, p.z - at.z) < 0.3 * this.scale) top = p.y;
          }
        });
      }
      idle.stop();
      const floor = this.root.position.y;
      this.crown = { head: at.y - floor, top: top - floor };
      if (key) crowns.set(key, this.crown);
    }
    this.placePlate();
  }

  /** Skiltet over issen eller det, figuren har på hovedet; kaldes igen, når udstyret skifter. */
  private placePlate() {
    if (!this.crown) return;
    const { head, top } = this.crown;
    this.worn = Math.max(this.human?.crown() ?? 0, this.hatTop * (this.human?.rig.scale.y ?? 1)) * this.scale;
    this.plateY = Math.max(top, head + this.worn) + PLATE_GAP;
    this.nameplate.sprite.position.y = this.plateY;
  }

  /** Byens folk sidder på bænke og ligger i senge: så følger skiltet roligt hovedet ned og op igen. */
  private followHead(dt: number) {
    if (!this.crown || !this.human || this.options.kind.type !== "player") return;
    let goal = this.plateY;
    if (this.posed) {
      const now = this.human.bone("Head").getWorldPosition(blendP).y - this.root.position.y + this.worn + PLATE_GAP;
      // Et arbejde, hvor hovedet kun nikker, skal ikke få skiltet til at vippe.
      if (goal - now > 0.25) goal = now;
    }
    const { position } = this.nameplate.sprite;
    position.y += (goal - position.y) * Math.min(1, dt * 4);
  }

  /** Kaldes, når figuren har fået nye dele. */
  private fitted() {
    if (!this.model?.parent) return;
    boundFigure(this.root, this.height);
    this.castShadows(this.shadow);
  }

  /** Påklædningen, der sidst blev sat i gang. */
  private dressing: Promise<void> = Promise.resolve();

  private stopOverlay() {
    this.overlay = null;
  }

  private async loadModel() {
    const { kind } = this.options;
    const look = this.rig.quaternius ? this.appearance : null;
    // Kan figuren ikke hentes, vises klassens faste figur.
    const human = look ? await loadHuman(look.sex).catch((err: unknown) => (console.error(err), null)) : null;
    if (human && this.disposed) return human.dispose();
    this.human = human;
    const [obj, clips] =
      human
        ? [human.root, await loadRealisticAnimations()] as const
        : this.humanFigure
        ? await Promise.all([instantiateCharacter(this.humanFigure), loadCharacterAnimations()])
        : kind.type === "monster"
        ? this.rig.ownClips
          ? await Promise.all([instantiateRealisticMonster(kind.kind, kind.model), loadRealisticMonsterClips(kind.kind, kind.model)])
          : this.rig.quaternius
          ? await Promise.all([instantiateRealisticMonster(kind.kind, kind.model), this.rig.orcClips ? loadOrcAnimations() : loadRealisticAnimations()])
          : await Promise.all([instantiateMonster(kind.kind, kind.model), loadMonsterAnimations()])
        : this.rig.quaternius
          ? await Promise.all([instantiateRealistic(realisticFigure(kind.model, !!this.options.npcTitle)), loadRealisticAnimations()])
          : await Promise.all([instantiateCharacter(kind.model), loadCharacterAnimations()]);
    if (this.disposed) return;

    this.model = obj;
    applyGhostMaterials(obj);
    if (this.dances) flowDress(obj, this.posed === "Human_RingDance2" ? 1 : 0);
    await this.applyEquipment();
    // Er udstyret skiftet imens, er det den seneste påklædning, der skal ventes på.
    while (human && !human.recipe && !this.disposed) await this.applyEquipment();
    if (this.disposed) return;

    obj.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.push(o);
    });
    this.upperBones = this.bones.filter((b) => this.rig.isUpperBody(b.name));
    this.hips = this.bones.find((b) => b.name === this.rig.hips) ?? null;
    // "ball_l" hos Quaternius, "toesl" hos KayKit.
    const foot = (side: string) => this.bones.find((b) => new RegExp(`^(ball|toes)_?${side}$`).test(b.name));
    const [left, right] = [foot("l"), foot("r")];
    this.feet = left && right ? [left, right] : null;

    obj.scale.setScalar(this.scale);
    await warmModel(obj);
    if (this.disposed) return;
    this.rock.group.add(obj);
    this.fitted();
    this.mixer = new THREE.AnimationMixer(human?.rig ?? obj);
    if (this.rig.requiredClips) {
      const missing = missingClips(this.rig.requiredClips, clips.map((c) => c.name));
      if (missing.length) console.warn(`${this.options.name}: modellen mangler klippene ${missing.join(", ")}`);
    }
    for (const clip of clips) {
      this.clips.set(clip.name, clip);
      this.actions.set(clip.name, this.mixer.clipAction(clip));
    }
    // Dansende monstre (6.156) har menneskets skelet og låner dets formelklip.
    const dancer = kind.type === "monster" && this.dances && this.rig === QUATERNIUS;
    const base = human?.base ?? (dancer ? await loadHumanBase("female").catch((err: unknown) => (console.error(err), null)) : null);
    // De øvrige monstre på samme skelet låner kun det at vakle; det kommer bagefter, så figuren ikke skal vente på det.
    if (!base && kind.type === "monster" && this.rig === QUATERNIUS) {
      void loadHumanBase("male").then((b) => workClips(b, this.clips.get("Punch_Jab"))).then((make) => void (this.makeClip ??= make)).catch((err: unknown) => console.error(err));
    }
    if (base) this.makeClip = await workClips(base, this.clips.get("Punch_Jab"));
    if (this.disposed) return;
    if (this.tools.length) void this.placeTools();
    this.mixer.addEventListener("finished", (e) => {
      if (e.action === this.special) {
        this.special = null;
        if (!this.dead) this.playLocomotion();
      }
    });

    this.measureCrown();

    if (this.dead) {
      const death = this.rig.death(this.isSkeleton);
      this.play(death, 0, true);
      // Allerede død ved indlæsning: spring til slutningen af animationen.
      const action = this.actions.get(death);
      if (action) action.time = action.getClip().duration;
    } else if (this.pendingSpawn) {
      this.playSpawn();
    } else {
      this.playLocomotion(0);
    }
  }

  /**
   * Viser udstyret: våben, skjolde og hatte hænges på knoglerne som
   * modeller, og rustning farver kroppen. Figurernes og skeletternes egne
   * våben og hatte (ikke-skinnede dele) skjules, så kun det, figuren
   * faktisk bærer, ses.
   */
  private async applyEquipment() {
    const obj = this.model;
    if (!obj) return;
    const version = ++this.equipmentVersion;
    const eq = this.equipment;
    const models: Array<{ name: string; bone: string; slot: Slot; realistic: boolean }> = [];
    const realisticRig = !!this.rig.quaternius;
    // En konfigureret figur får rigtigt tøj på; kun våben og enkelte hatte hænges på som modeller.
    const worn = this.human ? (this.options.folk ? { gear: this.options.folk.gear, hat: false } : wornGear(eq)) : null;
    if (worn && this.options.person) worn.gear = { ...this.options.person.clothes, ...worn.gear };
    for (const slot of ["mainHand", "offHand", "head"] as const) {
      const visual = ITEMS[eq[slot]]?.visual;
      const bone = this.rig.slotBones[slot];
      if (!visual || !("model" in visual) || !bone) continue;
      const realistic = realisticRig && hasRealisticItem(visual.model);
      // Hjelme kun i den realistiske udgave (KayKits passer ikke på hovedet), og ikke på
      // monstre med egen model: de har hjelmen eller hætten modelleret på.
      if (realisticRig && slot === "head" && (!realistic || (this.options.kind.type === "monster" && !this.human))) continue;
      if (worn && slot === "head" && !worn.hat) continue;
      models.push({ name: visual.model, bone, slot, realistic });
    }
    const loaded = await Promise.all(models.map((m) => instantiateItem(m.name, m.realistic)));
    // Udstyret kan være skiftet igen, mens modellerne blev hentet.
    if (this.disposed || version !== this.equipmentVersion) return;

    const headgear = models.some((m) => m.slot === "head");
    const chestTint = tintOf(eq.chest);
    const legsTint = tintOf(eq.legs);
    if (this.human && worn) {
      await this.dressHuman(this.human, this.appearance!, worn.gear);
      if (this.disposed || version !== this.equipmentVersion) return;
    } else obj.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || this.attached.some((a) => isInside(o, a))) return;
      const skinned = (mesh as THREE.SkinnedMesh).isSkinnedMesh;
      mesh.visible = (skinned || o.name.endsWith("_Cape")) && !(headgear && this.rig.hiddenByHeadgear?.test(o.name));
      if (!skinned) return;
      const base = (mesh.userData.baseMaterial ??= mesh.material) as THREE.Material;
      const tint = this.rig.chestParts.test(o.name) ? chestTint : this.rig.legParts.test(o.name) ? legsTint : null;
      mesh.material = tint ? tintedMaterial(base, tint) : base;
    });
    // Monstre og faste figurer; de mennesker, der kan formes, får det i dressHuman.
    keepSnowOff(obj);
    for (const a of this.attached) a.removeFromParent();
    this.attached = [];
    this.hatTop = 0;
    this.blade = null;
    this.torchElbow = null;
    this.guard?.release();
    this.guard = null;
    const guarded: ConstructorParameters<typeof GripGuard>[2] = [];
    loaded.forEach((item, i) => {
      keepSnowOff(item);
      const { bone: boneName, slot, realistic } = models[i]!;
      const bone = obj.getObjectByName(boneName);
      if (!bone) return;
      const grip = realistic ? this.rig.realisticGrip?.[slot] : undefined;
      if (slot === "head") this.hatTop = new THREE.Box3().setFromObject(item).max.y;
      if (grip) {
        const pivot = new THREE.Group();
        pivot.position.fromArray(grip.position);
        const [x, y, z] = grip.axes.map((a) => new THREE.Vector3().fromArray(a));
        pivot.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x!, y!, z!));
        // Stave holdes mere opret: toppen vippes fra tommelfingeren op mod håndleddet.
        if (slot === "mainHand" && /staff|wand|scepter/.test(models[i]!.name)) item.rotation.z = this.rig.staffTilt ?? STAFF_TILT;
        // Kun våben, man slår med, trækker et spor. Klingen ligger langs genstandens +Y.
        if (slot === "mainHand" && weaponOf(eq.mainHand)?.kind === "melee") {
          const top = new THREE.Box3().setFromObject(item).max.y;
          this.blade = { pivot, tip: new THREE.Vector3(0, top, 0), base: new THREE.Vector3(0, top * 0.45, 0) };
        }
        if (slot !== "head" && !this.rig.orcClips) {
          const strapped = settleGrip(item, models[i]!.name, slot);
          guarded.push({ item, side: slot === "mainHand" ? "r" : "l", strapped });
        }
        pivot.add(item);
        bone.add(pivot);
        this.attached.push(pivot);
        // En fakkel i venstre hånd brænder (og lyser, se heldTorch.ts).
        const torch = slot === "offHand" ? ITEMS[eq.offHand] : undefined;
        if (torch?.burn) {
          lightTorch(item, !!torch.conjured);
          this.torchElbow = obj.getObjectByName("lowerarm_l") ?? null;
        }
        return;
      }
      let offset = this.rig.slotOffset?.[slot];
      // Stave og tryllestave holdes opret, ikke fremad som et sværd.
      if (offset && slot === "mainHand" && /staff|wand|scepter/.test(models[i]!.name)) offset = { ...offset, rotation: [Math.PI / 2, 0, 0] };
      if (offset) {
        // En mellemled, så våbnet ligger i hånden som på KayKits håndplads.
        const pivot = new THREE.Group();
        pivot.position.fromArray(offset.position);
        pivot.rotation.fromArray(offset.rotation);
        pivot.scale.setScalar(offset.scale);
        pivot.add(item);
        bone.add(pivot);
        this.attached.push(pivot);
      } else {
        bone.add(item);
        this.attached.push(item);
      }
    });
    this.shielded = guarded.some((g) => g.strapped);
    this.fitted();
    this.placePlate();
    // Kappen og håret hænger løst og regnes ikke med til kroppen.
    if (guarded.length) this.guard = new GripGuard(this.root, obj, guarded, (m) => m.userData.slot === "back" || /hair|hår|cape/i.test(m.name));
  }

  /**
   * Bygger kun kroppen om, når noget af tøjet er skiftet (ikke ved et nyt våben). Figurerne klædes på én ad gangen
   * og i små bidder, så billedet ikke hakker, når en hel lejr eller et torv kommer til syne.
   */
  private async dressHuman(human: Human, look: Appearance, gear: Recipe["gear"]) {
    if (human.wanted && JSON.stringify(human.wanted.gear) === JSON.stringify(gear)) return this.dressing;
    await (this.dressing = figureQueue.add(human.applySteps(recipeOf(look, gear))));
    // Sneen lægger sig ikke på figurer.
    keepSnowOff(human.root);
  }

  /** Klippets spor, så de kan aflæses på et bestemt tidspunkt (slag i løft, frys og hug). */
  private buildOverlay(name: string) {
    if (!this.ensureClip(name)) return null;
    const full: OverlayTrack[] = [];
    const upper: OverlayTrack[] = [];
    for (const track of this.clips.get(name)!.tracks) {
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
      const bone = this.bones.find((b) => b.name === nodeName);
      if (!bone || (propertyName !== "quaternion" && propertyName !== "position")) continue;
      const at = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
      const entry: OverlayTrack = { bone, path: propertyName, at };
      full.push(entry);
      if (this.rig.isUpperBody(nodeName)) upper.push(entry);
    }
    const entry = { full, upper };
    this.overlayTracks.set(name, entry);
    return entry;
  }

  /** Stillingen, figuren står i, når den ikke går: et arbejde, kampstilling eller bare stille. */
  private idlePose(): string | null {
    if (this.posed) return this.posed;
    if (!this.fighting || !this.rig.quaternius || this.rig.orcClips) return null;
    const { mainHand } = this.equipment;
    if (!mainHand) return this.ownFigure ? "Human_Stance" : null;
    return weaponOf(mainHand)?.kind === "melee" ? "Sword_Idle" : null;
  }

  private playLocomotion(fade = FADE) {
    const pose = this.locomotion === "idle" ? this.idlePose() : null;
    const posed = pose && this.ensureClip(pose) ? pose : null;
    this.play(posed ?? this.rig.clipFor[this.locomotion], fade);
    // Baglæns gang er samme klip afspillet bagfra.
    if (this.current) this.current.timeScale = this.rig.reversed?.[this.locomotion] ? -1 : 1;
  }

  private play(clipName: string, fade = FADE, once = false) {
    const next = this.actions.get(clipName);
    if (!next || next === this.current) return;
    next.reset().setEffectiveWeight(1);
    if (once) {
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    } else {
      next.setLoop(THREE.LoopRepeat, Infinity);
    }
    next.play();
    if (this.current && fade > 0) next.crossFadeFrom(this.current, fade, true);
    else this.current?.stop();
    this.current = next;
  }
}

const blendQ = new THREE.Quaternion();
const blendP = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const hangQ = new THREE.Quaternion();
const hangTurn = new THREE.Quaternion();

const workClipCache = new WeakMap<object, Map<string, THREE.AnimationClip | null>>();
/** Bygger hverdagens klip på en grundkrop, ét ad gangen (et par millisekunder), og husker dem. */
async function workClips(base: Human["base"], punch: THREE.AnimationClip | undefined): Promise<(name: string) => THREE.AnimationClip | null> {
  const { COMBAT, MADE, WORK, makeClips } = await import("../human/clips");
  const fist = new Map((punch?.tracks ?? []).filter((t) => t.name.endsWith(".quaternion")).map((t) => [t.name.replace(".quaternion", ""), new THREE.Quaternion().fromArray(t.values)]));
  let cache = workClipCache.get(base);
  if (!cache) workClipCache.set(base, (cache = new Map()));
  return (name) => {
    let clip = cache.get(name);
    if (clip === undefined) {
      const def = [...COMBAT, ...WORK, ...MADE].find((d) => d.name === name);
      cache.set(name, (clip = def ? makeClips(base, fist, [def])[0]! : null));
    }
    return clip;
  };
}

function isInside(o: THREE.Object3D, ancestor: THREE.Object3D): boolean {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p === ancestor) return true;
  return false;
}

const markerTextures = new Map<string, THREE.CanvasTexture>();

/** Et stort, tykt "!" eller "?" med sort kant (deles mellem alle NPC'er). */
function markerTexture(glyph: string, color: string): THREE.CanvasTexture {
  const key = glyph + color;
  let texture = markerTextures.get(key);
  if (!texture) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!;
    ctx.font = "900 110px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 14;
    ctx.strokeStyle = "rgba(40,25,0,0.9)";
    ctx.strokeText(glyph, 64, 70);
    ctx.fillStyle = color;
    ctx.fillText(glyph, 64, 70);
    texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    markerTextures.set(key, texture);
  }
  return texture;
}

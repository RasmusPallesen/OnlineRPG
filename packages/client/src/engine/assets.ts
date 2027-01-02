import * as THREE from "three";
import { retry } from "./retry";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { MONSTERS, baseModel, goblinModels, isGoblin, isHumanFoe, type CharacterModel, type MonsterKind, type Sex } from "@onlinerpg/shared";
import type { HumanBase } from "../human/body";
import type { Human } from "../human/human";
import { REALISTIC_ITEM_MODELS } from "./realisticItems";
import { REALISTIC_MONSTER_MODELS } from "./realisticMonsters";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

function load(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = retry(() => loader.loadAsync(url));
    cache.set(url, p);
  }
  return p;
}

const BASE = `${import.meta.env.BASE_URL}models/characters/`;
const MONSTER_BASE = `${import.meta.env.BASE_URL}models/monsters/`;

/** Alle KayKit-figurer deler skelet; animationerne ligger i én fælles fil. */
export async function loadCharacterAnimations(): Promise<THREE.AnimationClip[]> {
  return (await load(`${BASE}animations.glb`)).animations;
}

/** Skeletterne bruger de fælles animationer plus nogle få af deres egne. */
export async function loadMonsterAnimations(): Promise<THREE.AnimationClip[]> {
  const [common, own] = await Promise.all([loadCharacterAnimations(), load(`${MONSTER_BASE}skeleton-animations.glb`)]);
  return [...common, ...own.animations];
}

/** En ny, selvstændig kopi af en figurmodel (kan animeres uafhængigt). */
export function instantiateCharacter(model: CharacterModel): Promise<THREE.Object3D> {
  return instantiate(`${BASE}${model}.glb`);
}

/** Filen et monster bruger (kaptajnen og kongen er store krigere); `model` er det udseende, monstret fik (MonsterDef.models). */
const monsterFile = (kind: MonsterKind, model?: string) => model ?? MONSTERS[kind]?.model ?? kind;

/** Monstre, der kun har en model i den realistiske stil (Blender); de andre stile viser en lignende KayKit-model. */
const KAYKIT_MONSTER_STAND_IN: Readonly<Record<string, string>> = {
  zombie: "skeleton_minion",
  // Slottets væsner, indtil deres Blender-modeller er bygget (6.70).
  gargoyle: "skeleton_warrior",
  werewolf: "skeleton_warrior",
  bat: "skeleton_minion",
  spider: "skeleton_minion",
  // Frostplateauets beboere (6.87).
  frostalf_mage_male: "skeleton_mage",
  frostalf_mage_female: "skeleton_mage",
  frostalf_priest_male: "skeleton_mage",
  frostalf_priest_female: "skeleton_mage",
  frost_wisp: "skeleton_minion",
  frost_spirit: "skeleton_minion",
  snowstorm_spirit: "skeleton_mage",
  snow_hare: "skeleton_minion",
  elk: "skeleton_warrior",
  frost_bear: "skeleton_warrior",
  frost_bear_white: "skeleton_warrior",
  frost_bear_brown: "skeleton_warrior",
  frost_bear_grey: "skeleton_warrior",
  // Fangekælderens nye væsner (6.98).
  chain_hound: "skeleton_minion",
  sewer_rat: "skeleton_minion",
  rat_king: "skeleton_warrior",
  blood_leech: "skeleton_minion",
  ghoul: "skeleton_minion",
  // Munkene i krypten under klosteret (6.190).
  monk_brother: "skeleton_minion",
  monk_chained: "skeleton_warrior",
  monk_whisper: "skeleton_mage",
  monk_scribe: "skeleton_mage",
  monk_last_scribe: "skeleton_mage",
  // Ligene samme sted (6.192).
  corpse_nameless: "skeleton_minion",
  corpse_gatherer: "skeleton_minion",
  corpse_called: "skeleton_minion",
  // Kongen og hans hird samme sted (6.193).
  warrior_hird: "skeleton_warrior",
  warrior_king: "skeleton_warrior",
  // Den lyttende, Benskriveren og Kældermesteren samme sted (6.194).
  keeper_listener: "skeleton_warrior",
  keeper_bones: "skeleton_mage",
  keeper_cellar: "skeleton_warrior",
  jailer: "skeleton_warrior",
  bone_colossus: "skeleton_warrior",
  progenitor: "skeleton_mage",
  // Jernkæbeklanen (6.142).
  orc_scout: "skeleton_rogue",
  orc_warrior: "skeleton_warrior",
  orc_shaman: "skeleton_mage",
  // Dalens vilde natur (6.145).
  deer_hind: "skeleton_minion",
  deer_stag: "skeleton_warrior",
  viper: "skeleton_minion",
  viper_black: "skeleton_minion",
  viper_copper: "skeleton_minion",
  boar: "skeleton_warrior",
  boar_piglet: "skeleton_minion",
  badger: "skeleton_minion",
  // Ravneskovens flagermus, krabber og skovdæmoner (6.201).
  bat_brown: "skeleton_minion",
  bat_pale: "skeleton_minion",
  crab: "skeleton_minion",
  crab_stone: "skeleton_warrior",
  forest_demon: "skeleton_warrior",
  forest_demon_old: "skeleton_warrior",
  wolf: "skeleton_warrior",
  wolf_winter: "skeleton_warrior",
  wolf_dark: "skeleton_warrior",
  goblin: "skeleton_rogue",
  goblin_humbai: "skeleton_rogue",
  // Goblinernes klasser (6.164).
  goblin_knight: "skeleton_warrior",
  goblin_barbarian: "skeleton_warrior",
  goblin_rogue: "skeleton_rogue",
  goblin_mage: "skeleton_mage",
  goblin_priest: "skeleton_mage",
  goblin_humbai_knight: "skeleton_warrior",
  goblin_humbai_rogue: "skeleton_rogue",
  goblin_humbai_priest: "skeleton_mage",
  nisse: "skeleton_minion",
};
const kayKitFile = (file: string) => KAYKIT_MONSTER_STAND_IN[file] ?? file;

/**
 * Midlertidige figurer i den realistiske stil for monstre, hvis Blender-model ikke er bygget endnu (6.88).
 * Linjen gælder kun, så længe filen mangler i REALISTIC_MONSTER_MODELS; når modellen er pakket, bruges den.
 */
const REALISTIC_STAND_IN: Readonly<Record<string, string>> = {
  snow_hare: "werewolf",
  elk: "werewolf",
  // Bjørnen er bygget i tre farver (6.90); en gammel række med modellen frost_bear bliver brun.
  frost_bear: "frost_bear_brown",
  // Fangekælderen (6.98): genbrugte figurer, til Blender-modellerne er bygget.
  chain_hound: "werewolf",
  blood_leech: "zombie",
};

/** Filen et monster vises med i den realistiske stil: sin egen model, ellers den midlertidige figur. */
export function realisticMonsterFile(kind: MonsterKind, model?: string): string {
  const file = monsterFile(kind, model);
  return REALISTIC_MONSTER_MODELS.includes(file) ? file : (REALISTIC_STAND_IN[file] ?? file);
}

export function instantiateMonster(kind: MonsterKind, model?: string): Promise<THREE.Object3D> {
  return instantiate(`${MONSTER_BASE}${kayKitFile(monsterFile(kind, model))}.glb`);
}

/**
 * Har monstret en model i den realistiske stil (modelleret i Blender på
 * Quaternius-skelettet, se scripts/realistic-monsters.ts)? Så bruger det de
 * realistiske figurers animationer.
 */
export const hasRealisticMonster = (kind: MonsterKind, model?: string) => REALISTIC_MONSTER_MODELS.includes(realisticMonsterFile(kind, model));

/** Klippene, der er indbygget i et monsters egen glb (flagermusen har sit eget skelet og sine egne animationer). */
export async function loadRealisticMonsterClips(kind: MonsterKind, model?: string): Promise<THREE.AnimationClip[]> {
  return (await load(`${REALISTIC_BASE}monsters/${realisticMonsterFile(kind, model)}.glb`)).animations;
}

export function instantiateRealisticMonster(kind: MonsterKind, model?: string): Promise<THREE.Object3D> {
  return instantiate(`${REALISTIC_BASE}monsters/${realisticMonsterFile(kind, model)}.glb`);
}

const ITEM_BASE = `${import.meta.env.BASE_URL}models/items/`;

/**
 * Våben, der kun er modelleret i den realistiske stil (Blender); de andre stile viser en lignende KayKit-model.
 */
const KAYKIT_STAND_IN: Readonly<Record<string, string>> = {
  "2h_bow": "1h_crossbow",
  "2h_spear": "2h_staff",
  "2h_lance": "2h_staff",
  "2h_double_axe": "2h_axe",
  torch: "1h_wand",
  felling_axe: "2h_axe",
  pickaxe: "2h_axe",
};

/** Om genstandsmodellen findes i den realistiske stil (bygget i Blender, mål i meter). */
export const hasRealisticItem = (name: string) => REALISTIC_ITEM_MODELS.includes(name);

/**
 * En genstand (våben, skjold, hat) som en statisk model, der kan hænges på en knogle.
 * Med realistic hentes Blender-udgaven, hvis den findes (ellers KayKits).
 */
export async function instantiateItem(name: string, realistic = false): Promise<THREE.Object3D> {
  const url = realistic && hasRealisticItem(name) ? `${REALISTIC_BASE}items/${name}.glb` : `${ITEM_BASE}${KAYKIT_STAND_IN[baseModel(name)] ?? baseModel(name)}.glb`;
  const obj = (await load(url)).scene.clone();
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return obj;
}

const VILLAGE_BASE = `${import.meta.env.BASE_URL}models/village/`;

/** En landsbymodel (bygning eller ting). Kaldes én gang pr. model; resultatet klones. */
export async function loadVillageModel(name: string): Promise<THREE.Object3D> {
  return (await load(`${VILLAGE_BASE}${name}.glb`)).scene.clone();
}

async function instantiate(url: string): Promise<THREE.Object3D> {
  const gltf = await load(url);
  const obj = cloneSkinned(gltf.scene);
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) {
      o.castShadow = true;
      // Skinnede meshes kan bevæge sig ud over deres bind-pose-bounds.
      o.frustumCulled = false;
    }
  });
  return obj;
}

const REALISTIC_BASE = `${import.meta.env.BASE_URL}models/realistic/`;

/** Figurerne i den realistiske prøve (Quaternius, CC0); se scripts/realistic-assets.ts. */
export type RealisticFigure = "male_ranger" | "female_ranger" | "male_peasant" | "female_peasant";

export async function loadRealisticAnimations(): Promise<THREE.AnimationClip[]> {
  return (await load(`${REALISTIC_BASE}animations.glb`)).animations;
}

/** Orkernes egne klip (scripts/orc-animations.ts); de bruger ingen af de fælles. */
export async function loadOrcAnimations(): Promise<THREE.AnimationClip[]> {
  return (await load(`${REALISTIC_BASE}orc_animations.glb`)).animations;
}

const humans = new Map<Sex, Promise<HumanBase>>();
/** Grundkroppen (skelettet, som formelklippene regnes ud på). */
export async function loadHumanBase(sex: Sex): Promise<HumanBase> {
  const { HumanBase } = await import("../human/body");
  let base = humans.get(sex);
  if (!base) {
    base = load(`${REALISTIC_BASE}humans/${sex}.glb`).then((g) => new HumanBase(g, sex));
    humans.set(sex, base);
    // En fejlet hentning må ikke huskes.
    base.catch(() => humans.delete(sex));
  }
  return base;
}
/** Et menneske, der kan formes (src/human); koden og grundkroppen hentes først, når den skal bruges. */
export async function loadHuman(sex: Sex): Promise<Human> {
  const [{ Human }, base] = await Promise.all([import("../human/human"), loadHumanBase(sex)]);
  return new Human(base);
}

export function instantiateRealistic(figure: RealisticFigure): Promise<THREE.Object3D> {
  return instantiate(`${REALISTIC_BASE}${figure}.glb`);
}

/** Krypten fra Blender (scripts/blender/build_crypt.py), i spillets koordinater. */
export async function loadRealisticCrypt(zone: string): Promise<THREE.Object3D> {
  return (await load(`${REALISTIC_BASE}${zone}.glb`)).scene;
}

/** En etage af Vampyrfyrstens slot fra Blender (scripts/blender/build_castle.py), i spillets koordinater. */
export async function loadRealisticCastle(floor: string): Promise<THREE.Object3D> {
  return (await load(`${REALISTIC_BASE}castle_${floor}.glb`)).scene;
}

/** Byggesættet til Askeheden (borg, lejre, ruiner): ét modul pr. rodknude (scripts/blender/build_wastes.py). */
export async function loadWastesKit(): Promise<THREE.Object3D> {
  return (await load(`${REALISTIC_BASE}wastes_kit.glb`)).scene;
}

/** Byggesættet til Frostplateauet (sten, hytte, graner, døde træer): ét modul pr. rodknude (scripts/blender/build_frost.py). */
export async function loadFrostKit(): Promise<THREE.Object3D> {
  return (await load(`${REALISTIC_BASE}frost_kit.glb`)).scene;
}

/** Byggesættet til de realistiske huse: ét modul pr. rodknude, navngivet efter modulet. */
export async function loadVillageKit(): Promise<THREE.Object3D> {
  return (await load(`${REALISTIC_BASE}village_kit.glb`)).scene;
}

let preloads: Promise<void> = Promise.resolve();
const preloaded = new Set<string>();
/** Mens en zone indlæses, venter alt, der kun hentes på forhånd. */
let preloadHeld: Promise<void> | null = null;
let releasePreloads = () => {};

export function holdPreloads(hold: boolean) {
  if (hold) preloadHeld ??= new Promise((done) => (releasePreloads = done));
  else {
    releasePreloads();
    preloadHeld = null;
  }
}

/** Henter en fil i baggrunden, når de foregående er hentet, så spillet ikke hakker af mange på én gang. */
function preload(key: string, fetch: () => Promise<unknown>) {
  if (preloaded.has(key)) return;
  preloaded.add(key);
  preloads = preloads.then(async () => {
    await preloadHeld;
    // Fejler det, hentes filen igen, når den skal bruges.
    await fetch().catch(() => preloaded.delete(key));
  });
}

/** Henter alle figurer i baggrunden, så de er klar, når de dukker op. */
export function preloadCharacters(models: readonly CharacterModel[]) {
  preload("figurernes klip", loadCharacterAnimations);
  for (const m of models) preload(m, () => load(`${BASE}${m}.glb`));
}

export function preloadMonsters(kinds: readonly MonsterKind[], realistic = false) {
  preload("monstrenes klip", loadMonsterAnimations);
  const looks = kinds.flatMap((k) => {
    const def = MONSTERS[k];
    return (def && isGoblin(def) ? goblinModels(def) : (def?.models ?? [undefined])).map((model) => [k, model] as const);
  });
  for (const [kind, model] of looks) {
    const file = realisticMonsterFile(kind, model);
    if (realistic && MONSTERS[kind] && isHumanFoe(MONSTERS[kind]!)) {
      const sex = file === "human_female" ? "female" : "male";
      preload(`menneske ${sex}`, () => loadHumanBase(sex));
    }
    else if (realistic && REALISTIC_MONSTER_MODELS.includes(file)) {
      preload(file, () => load(`${REALISTIC_BASE}monsters/${file}.glb`));
      if (file.startsWith("orc_")) preload("orkernes klip", loadOrcAnimations);
    }
    // Menneskemonstre har ingen KayKit-model; de vises som deres klasses figur (se CharacterView).
    else if (!MONSTERS[kind]?.classes) preload(`kaykit ${file}`, () => load(`${MONSTER_BASE}${kayKitFile(monsterFile(kind, model))}.glb`));
  }
  if (realistic && REALISTIC_MONSTER_MODELS.length) preload("de realistiske klip", loadRealisticAnimations);
}

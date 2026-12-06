import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { CharacterModel, MonsterKind } from "@onlinerpg/shared";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map<string, Promise<GLTF>>();

function load(url: string): Promise<GLTF> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url);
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

export function instantiateMonster(kind: MonsterKind): Promise<THREE.Object3D> {
  return instantiate(`${MONSTER_BASE}${kind}.glb`);
}

/** Et våben (statisk model), der kan hænges på en hånd. */
export async function instantiateWeapon(name: string): Promise<THREE.Object3D> {
  const obj = (await load(`${MONSTER_BASE}${name}.glb`)).scene.clone();
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return obj;
}

/**
 * En kopi af én del af en figurmodel (fx "1H_Sword" eller "Mage_Hat").
 * Våben og hatte er ikke skinnede, så de kan vises for sig selv (ikoner).
 */
export async function characterPart(model: CharacterModel, name: string): Promise<THREE.Object3D | null> {
  const node = (await load(`${BASE}${model}.glb`)).scene.getObjectByName(name);
  return node ? node.clone() : null;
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

/** Start download af alle figurer i baggrunden, så valget føles øjeblikkeligt. */
export function preloadCharacters(models: readonly CharacterModel[]) {
  void loadCharacterAnimations();
  for (const m of models) void load(`${BASE}${m}.glb`);
}

export function preloadMonsters(kinds: readonly MonsterKind[], weapons: readonly string[]) {
  void loadMonsterAnimations();
  for (const k of kinds) void load(`${MONSTER_BASE}${k}.glb`);
  for (const w of weapons) void load(`${MONSTER_BASE}${w}.glb`);
}

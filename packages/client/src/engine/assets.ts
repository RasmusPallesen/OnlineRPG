import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { CharacterModel } from "@onlinerpg/shared";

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

/** Alle KayKit-figurer deler skelet; animationerne ligger i én fælles fil. */
export async function loadCharacterAnimations(): Promise<THREE.AnimationClip[]> {
  return (await load(`${BASE}animations.glb`)).animations;
}

/** En ny, selvstændig kopi af en figurmodel (kan animeres uafhængigt). */
export async function instantiateCharacter(model: CharacterModel): Promise<THREE.Object3D> {
  const gltf = await load(`${BASE}${model}.glb`);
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

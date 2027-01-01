import * as THREE from "three";
import { OVERLAY_LAYER } from "./paintStyles";

/**
 * Gør materialernes shadere klar, før de skal tegnes (6.179). Ellers oversættes de, første gang noget ses, og billedet
 * står stille imens. Grafikdriveren oversætter dem ved siden af, når ingen venter på svaret.
 */

/** Længere (ms) venter ingen: så bliver resten klar, når det ses, som før. */
const PATIENCE = 6000;

/** Ting, der først sættes i scenen senere (et spor efter en klinge, skum om en sten), men hvis shader skal være klar. */
const samples = new Map<string, () => THREE.Object3D>();

/** `make` laver en prøve med samme slags mesh og materiale, som spillet bruger. Den tegnes aldrig. */
export function keepWarm(name: string, make: () => THREE.Object3D) {
  samples.set(name, make);
}

/** Det, der skiller to udgaver af det samme materiales shader. */
function variant(o: THREE.Object3D, m: THREE.Material): string {
  const mesh = o as THREE.InstancedMesh & THREE.SkinnedMesh;
  return [m.uuid, o.type, !!mesh.isInstancedMesh, !!mesh.instanceColor, !!mesh.isSkinnedMesh, o.receiveShadow, Object.keys(mesh.geometry?.attributes ?? {}).join()].join("|");
}

/** Ét objekt pr. udgave af hvert materiale i `roots`, delt i selve scenen og det, der tegnes ovenpå (OVERLAY_LAYER). */
export function distinct(roots: readonly THREE.Object3D[]): { world: THREE.Object3D[]; overlay: THREE.Object3D[] } {
  const seen = new Set<string>();
  const out = { world: [] as THREE.Object3D[], overlay: [] as THREE.Object3D[] };
  const over = new THREE.Layers();
  over.set(OVERLAY_LAYER);
  for (const root of roots)
    root.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (!material) return;
      const keys = (Array.isArray(material) ? material : [material]).map((m) => variant(o, m));
      if (keys.every((k) => seen.has(k))) return;
      for (const k of keys) seen.add(k);
      (o.layers.test(over) ? out.overlay : out.world).push(o);
    });
  return out;
}

/** En liste, som WebGLRenderer.compile kan gå igennem uden at flytte objekterne ud af scenen. */
function bundle(list: readonly THREE.Object3D[]): THREE.Object3D {
  const group = new THREE.Object3D();
  group.traverse = (fn) => list.forEach(fn);
  group.traverseVisible = () => {};
  return group;
}

/**
 * Oversætter alt i `roots` med scenens lys. `target` er det, selve scenen tegnes til: farverum og tonemapping er en del
 * af shaderen, så den skal passe. Det, der ligger ovenpå, tegnes direkte på skærmen.
 */
export async function warm(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, target: THREE.WebGLRenderTarget | null, roots: readonly THREE.Object3D[]): Promise<void> {
  const { world, overlay } = distinct(roots);
  const before = renderer.getRenderTarget();
  const jobs: Array<Promise<unknown>> = [];
  try {
    for (const [list, to] of [[world, target], [overlay, null]] as const) {
      if (!list.length) continue;
      renderer.setRenderTarget(to);
      jobs.push(renderer.compileAsync(bundle(list), camera, scene));
    }
  } finally {
    renderer.setRenderTarget(before);
  }
  await Promise.race([Promise.all(jobs), new Promise((done) => setTimeout(done, PATIENCE))]);
}

export const warmSamples = (): THREE.Object3D[] => [...samples.values()].map((make) => make());

type Warmer = (roots: readonly THREE.Object3D[]) => Promise<void>;
let warmer: Warmer | null = null;
export function setWarmer(fn: Warmer) {
  warmer = fn;
}
/** En ny figur: vent med at sætte den i scenen, til dens shadere er klar. */
export const warmModel = async (obj: THREE.Object3D): Promise<void> => {
  await warmer?.([obj]).catch((err: unknown) => console.error(err));
};

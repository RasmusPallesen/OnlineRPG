import * as THREE from "three";

/**
 * Det, der spares på figurer, som står langt væk eller uden for billedet (6.180). En figur har op mod 20 dele, som
 * tegnes hver for sig, og en gang til i skyggekortet, så et torv med folk er det dyreste, processoren laver.
 */

/** Kameraets sted; sættes for hvert billede af motoren. */
export const figureEye = new THREE.Vector3();

/** Så tæt på (m) kaster en figur på størrelse med et menneske skygge. Den slukkes først lidt længere ude, så den ikke blinker. */
const SHADOW = { on: 20, off: 22 } as const;
/** Højden (m), afstandene er sat efter. En kæmpes skygge ses på længere afstand. */
const PERSON = 1.8;
/** Fra så langt væk (m) bevæges figuren højst hvert `every` sekund. */
const RATES = [{ from: 60, every: 1 / 12 }, { from: 30, every: 1 / 20 }] as const;

export function castsShadow(distance: number, height: number, now: boolean): boolean {
  return distance < (now ? SHADOW.off : SHADOW.on) * Math.max(1, height / PERSON);
}

/** Mindste tid (s) mellem to bevægelser på den afstand; 0 er hvert billede. */
export function animationGap(distance: number, height: number): number {
  const near = distance / Math.max(1, height / PERSON);
  return RATES.find((r) => near >= r.from)?.every ?? 0;
}

const center = new THREE.Vector3();
const inverse = new THREE.Matrix4();
/**
 * Giver de bløde dele en rund grænse, så three.js kan springe dem over uden for billedet. Den rigtige grænse skifter med
 * hver bevægelse og er dyr at regne ud; denne har plads til udstrakte arme, et fald og en krop, der ligger ned.
 */
export function boundFigure(root: THREE.Object3D, height: number) {
  root.updateWorldMatrix(true, true);
  const reach = 2 + 1.5 * height;
  root.getWorldPosition(center).y += height / 2;
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    mesh.boundingSphere = new THREE.Sphere(center.clone(), reach).applyMatrix4(inverse.copy(mesh.matrixWorld).invert());
    mesh.frustumCulled = true;
  });
}

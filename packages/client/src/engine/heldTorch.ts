import * as THREE from "three";
import { createRealisticFlame, type Flame, type FlamePalette } from "./torchFlame";

/**
 * Fakler i hånden: en levende flamme på toppen af faklen og et rigtigt punktlys, der
 * følger den. Lysene er en fast pulje (HELD_LIGHTS), der hele tiden ligger i scenen og
 * flyttes til de fakler, der er nærmest kameraets fokus. Antallet af lys ændrer sig
 * derfor aldrig, så materialerne ikke skal oversættes igen, når nogen tænder en fakkel.
 */

/** Hvor mange fakler i hånden der kan lyse på én gang. */
const HELD_LIGHTS = 4;
/** Lysets rækkevidde og styrke (lidt mindre end de faste fakler i environment.ts). */
const RANGE = 15;
const POWER = 9;
/** Hvor højt på faklen (glTF +Y, meter fra grebet) flammen sidder: lige ned i det forkullede hoved. */
export const TORCH_FLAME_Y = 0.41;

const FIRE: FlamePalette = { light: "#ff9a45" };
/** Den fremmanede fakkel brænder med en kold, magisk flamme. */
const ARCANE: FlamePalette = { outer: "#3b2fd0", mid: "#7fa2ff", core: "#eef3ff", light: "#9fb4ff" };

interface HeldFlame {
  anchor: THREE.Object3D;
  flame: Flame;
  color: THREE.Color;
  phase: number;
}

const flames = new Set<HeldFlame>();
let pool: THREE.PointLight[] = [];
let nextPhase = 0;

/** Lægger puljen af fakkellys i scenen (én gang). */
export function initHeldTorchLights(scene: THREE.Scene) {
  if (pool.length) return;
  pool = Array.from({ length: HELD_LIGHTS }, () => {
    const l = new THREE.PointLight("#ff9a45", 0, RANGE, 1.5);
    scene.add(l);
    return l;
  });
}

/** Tænder en flamme på en fakkel (genstandens model, grebet i origo og toppen mod +Y). */
export function lightTorch(item: THREE.Object3D, conjured: boolean) {
  const palette = conjured ? ARCANE : FIRE;
  const phase = (nextPhase += 1.37);
  const flame = createRealisticFlame(phase, 0.8, palette);
  const anchor = new THREE.Group();
  anchor.position.set(0, TORCH_FLAME_Y, 0);
  anchor.add(flame.object);
  item.add(anchor);
  flames.add({ anchor, flame, color: new THREE.Color(palette.light), phase });
}

function inScene(o: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  while (p.parent) p = p.parent;
  return (p as THREE.Scene).isScene === true;
}

const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const order: Array<{ f: HeldFlame; d: number; x: number; y: number; z: number }> = [];

/**
 * Flammerne blafrer og står altid lodret, uanset hvordan faklen holdes; lysene sættes
 * på de nærmeste. Om dagen lyser de kun svagt, om natten fuldt (som de faste fakler).
 */
export function updateHeldTorches(time: number, darkness: number, focus: THREE.Vector3) {
  order.length = 0;
  for (const f of flames) {
    if (!inScene(f.anchor)) {
      // Faklen er taget af, brændt ud, eller figuren er væk.
      if (!f.anchor.parent || !inScene(f.anchor)) flames.delete(f);
      continue;
    }
    f.anchor.parent!.getWorldQuaternion(tmpQ);
    f.flame.object.quaternion.copy(tmpQ.invert());
    f.flame.update(time);
    f.anchor.getWorldPosition(tmpP);
    order.push({ f, d: tmpP.distanceToSquared(focus), x: tmpP.x, y: tmpP.y + 0.1, z: tmpP.z });
  }
  order.sort((a, b) => a.d - b.d);
  const glow = 0.12 + 0.88 * darkness;
  pool.forEach((light, i) => {
    const o = order[i];
    if (!o || o.d > (RANGE + 25) ** 2) {
      light.intensity = 0;
      return;
    }
    const k = 0.88 + 0.08 * Math.sin(time * 13 + o.f.phase) + 0.05 * Math.sin(time * 29 + o.f.phase * 2.3);
    const fade = 1 - THREE.MathUtils.smoothstep(Math.sqrt(o.d), RANGE, RANGE + 25);
    light.color.copy(o.f.color);
    light.position.set(o.x, o.y, o.z);
    light.intensity = POWER * k * glow * fade;
  });
}

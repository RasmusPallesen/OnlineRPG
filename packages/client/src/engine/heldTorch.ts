import * as THREE from "three";
import { lightBothLayers } from "./paintStyles";
import { createRealisticFlame, type Flame, type FlamePalette } from "./torchFlame";

/**
 * Fakler i hånden: en levende flamme på toppen af faklen og et rigtigt punktlys, der
 * følger den. Lysene er en fast pulje (HELD_LIGHTS), der hele tiden ligger i scenen og
 * flyttes til de fakler, der er nærmest kameraets fokus. Antallet af lys ændrer sig
 * derfor aldrig, så materialerne ikke skal oversættes igen, når nogen tænder en fakkel.
 * Lejrbål og den lysende kugle (6.158) låner lys fra den samme pulje (addGlow).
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

export interface GlowOptions {
  color: string;
  /** Lysets rækkevidde (m) og styrke lige nu; 0 = slukket. */
  range: number;
  power: () => number;
  /** Hvor meget det blafrer: 1 = som en fakkel. */
  flicker: number;
  /** Kaldes hver billede, mens det er i scenen. */
  update?: (time: number) => void;
}

interface Glow extends Omit<GlowOptions, "color"> {
  anchor: THREE.Object3D;
  color: THREE.Color;
  phase: number;
}

const glows = new Set<Glow>();
let pool: THREE.PointLight[] = [];
let nextPhase = 0;

/** Lægger puljen af fakkellys i scenen (én gang). */
export function initHeldTorchLights(scene: THREE.Scene) {
  if (pool.length) return;
  pool = Array.from({ length: HELD_LIGHTS }, () => {
    const l = lightBothLayers(new THREE.PointLight("#ff9a45", 0, RANGE, 1.5));
    scene.add(l);
    return l;
  });
}

/** Lader noget lyse fra `anchor`, til det tages ud af scenen. De nærmeste får et rigtigt lys fra puljen. */
export function addGlow(anchor: THREE.Object3D, { color, ...rest }: GlowOptions) {
  glows.add({ anchor, color: new THREE.Color(color), phase: (nextPhase += 1.37), ...rest });
}

/** Tænder en flamme på en fakkel (genstandens model, grebet i origo og toppen mod +Y). */
export function lightTorch(item: THREE.Object3D, conjured: boolean) {
  const palette = conjured ? ARCANE : FIRE;
  const flame = createRealisticFlame(nextPhase * 1.7, 0.8, palette);
  const anchor = new THREE.Group();
  anchor.position.set(0, TORCH_FLAME_Y, 0);
  anchor.add(flame.object);
  item.add(anchor);
  addGlow(anchor, {
    color: palette.light,
    range: RANGE,
    power: () => POWER,
    flicker: 1,
    update(time) {
      // Flammen står lodret, uanset hvordan faklen holdes.
      item.getWorldQuaternion(tmpQ);
      flame.object.quaternion.copy(tmpQ.invert());
      flame.update(time);
    },
  });
}

function inScene(o: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  while (p.parent) p = p.parent;
  return (p as THREE.Scene).isScene === true;
}

const tmpQ = new THREE.Quaternion();
const tmpP = new THREE.Vector3();
const order: Array<{ f: Glow; d: number; x: number; y: number; z: number }> = [];

/**
 * Flammerne blafrer og står altid lodret, uanset hvordan faklen holdes; lysene sættes
 * på de nærmeste. Om dagen lyser de kun svagt, om natten fuldt (som de faste fakler).
 */
export function updateHeldTorches(time: number, darkness: number, focus: THREE.Vector3) {
  order.length = 0;
  for (const f of glows) {
    if (!inScene(f.anchor)) {
      // Faklen er taget af, brændt ud, eller figuren er væk.
      glows.delete(f);
      continue;
    }
    f.update?.(time);
    if (f.power() <= 0.01) continue;
    f.anchor.getWorldPosition(tmpP);
    order.push({ f, d: tmpP.distanceToSquared(focus), x: tmpP.x, y: tmpP.y + 0.1, z: tmpP.z });
  }
  order.sort((a, b) => a.d - b.d);
  const glow = 0.12 + 0.88 * darkness;
  pool.forEach((light, i) => {
    const o = order[i];
    if (!o || o.d > (o.f.range + 25) ** 2) {
      light.intensity = 0;
      return;
    }
    const { phase, flicker, range } = o.f;
    const k = 0.88 + flicker * (0.08 * Math.sin(time * 13 + phase) + 0.05 * Math.sin(time * 29 + phase * 2.3));
    const fade = 1 - THREE.MathUtils.smoothstep(Math.sqrt(o.d), range, range + 25);
    light.color.copy(o.f.color);
    light.position.set(o.x, o.y, o.z);
    light.distance = range;
    light.intensity = o.f.power() * k * glow * fade;
  });
}

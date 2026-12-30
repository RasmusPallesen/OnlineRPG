/**
 * Animationer, der er lavet som formler: nøglestillinger for hofte, ryg,
 * hænder og fødder, som regnes om til knogler med invers kinematik.
 * Fødderne bliver derfor stående, hvor de er sat.
 *
 * Figuren ser mod +Z, dens venstre er +X, og målene er i meter for grundmanden.
 * Resten af animationerne kommer fra spillets realistic/animations.glb.
 */
import * as THREE from "three";
import type { HumanBase } from "./body";

type P3 = [number, number, number];
interface Arm {
  /** Håndleddet i forhold til brystets midte (drejer med overkroppen). */
  at: P3;
  /** Hvor albuen peger hen. */
  elbow: P3;
  /** Fingrenes retning og håndfladens retning. */
  fingers: P3;
  palm: P3;
  /** 0 = åben hånd, 1 = knytnæve. */
  curl: number;
}
interface Leg {
  /** Anklen (z frem), højden over jorden, og fodens drejning ud og ned (grader). */
  at: P3;
  yaw: number;
  pitch: number;
  /** Væltet mod venstre (grader), når figuren ligger på siden. */
  roll: number;
  knee: P3;
}
interface Pose {
  hip: P3;
  /** Grader: forover, drejning mod venstre, hældning mod venstre. */
  hipRot: P3;
  spine: P3;
  head: P3;
  l: Arm;
  r: Arm;
  lf: Leg;
  rf: Leg;
}
type Part<T> = { [K in keyof T]?: T[K] extends P3 | number ? T[K] : Partial<T[K]> };
interface Key extends Part<Pose> { t: number; ease?: "in" | "out" | "lin" | "io" }
export interface ClipDef { name: string; label: string; loop: boolean; keys: Key[]; start?: Part<Pose>;
  /** Begge hænder om et skaft: så langt under højre hånd (meter) sidder venstre. */
  twoHands?: number }

const STANCE: Pose = {
  hip: [0, -0.09, -0.02], hipRot: [4, -22, 0], spine: [10, -14, 0], head: [-6, 34, 0],
  l: { at: [0.12, 0.02, 0.36], elbow: [0.5, -1, -0.1], fingers: [-0.25, 0.75, 0.6], palm: [-0.9, -0.1, 0.1], curl: 1 },
  r: { at: [-0.14, -0.03, 0.24], elbow: [-0.6, -1, -0.2], fingers: [0.25, 0.8, 0.5], palm: [0.9, -0.1, 0.1], curl: 1 },
  lf: { at: [0.13, 0.086, 0.2], yaw: 5, pitch: 0, roll: 0, knee: [0.15, 0, 1] },
  rf: { at: [-0.15, 0.1, -0.27], yaw: -38, pitch: 8, roll: 0, knee: [-0.45, 0, 1] },
};
const STAND: Part<Pose> = {
  hip: [0, -0.02, 0], hipRot: [0, 0, 0], spine: [2, 0, 0], head: [0, 0, 0],
  l: { at: [0.27, -0.44, 0.06], elbow: [0.4, 0, -1], fingers: [0.05, -1, 0.12], palm: [-1, 0, 0], curl: 0.35 },
  r: { at: [-0.27, -0.44, 0.06], elbow: [-0.4, 0, -1], fingers: [-0.05, -1, 0.12], palm: [1, 0, 0], curl: 0.35 },
  lf: { at: [0.12, 0.086, -0.06], yaw: 8, pitch: 0, knee: [0.1, 0, 1] }, rf: { at: [-0.12, 0.086, -0.1], yaw: -8, pitch: 0, knee: [-0.1, 0, 1] },
};
/** Åbne hænder foran brystet, som når man samler magi. */
const CASTER: Part<Pose> = {
  hip: [0, -0.07, 0], hipRot: [2, -8, 0], spine: [6, 0, 0], head: [4, 8, 0],
  l: { at: [0.15, -0.09, 0.32], elbow: [1, -0.7, -0.2], fingers: [-0.45, 0.35, 0.8], palm: [-0.8, 0.45, -0.1], curl: 0.22 },
  r: { at: [-0.15, -0.09, 0.32], elbow: [-1, -0.7, -0.2], fingers: [0.45, 0.35, 0.8], palm: [0.8, 0.45, -0.1], curl: 0.22 },
  lf: { at: [0.15, 0.086, 0.06], yaw: 12, pitch: 0, knee: [0.2, 0, 1] }, rf: { at: [-0.15, 0.086, -0.17], yaw: -24, pitch: 0, knee: [-0.3, 0, 1] },
};

/** Højre hånd om et redskab: skaftets retning (mod hovedet) og æggens retning. */
const hold = (shaft: P3, edge: P3): Pick<Arm, "fingers" | "palm"> => ({ fingers: edge, palm: new THREE.Vector3(...shaft).cross(new THREE.Vector3(...edge)).toArray() });

/** Sidder på jorden med krydsede ben. */
const SIT: Part<Pose> = {
  hip: [0, -0.76, -0.1], hipRot: [-10, 0, 0], spine: [22, 0, 0], head: [-6, 0, 0],
  l: { at: [0.27, -0.37, 0.25], elbow: [0.8, 0, -1], fingers: [0, -0.35, 1], palm: [0, -1, -0.35], curl: 0.25 },
  r: { at: [-0.27, -0.37, 0.25], elbow: [-0.8, 0, -1], fingers: [0, -0.35, 1], palm: [0, -1, -0.35], curl: 0.25 },
  lf: { at: [-0.13, 0.08, 0.2], yaw: -50, pitch: 15, roll: 40, knee: [1, 0.3, 0.6] }, rf: { at: [0.13, 0.08, 0.32], yaw: 50, pitch: 15, roll: -40, knee: [-1, 0.3, 0.6] },
};
/** Ligger på venstre side med hånden under kinden og front mod +Z. */
const SLEEP: Part<Pose> = {
  hip: [-0.2, -0.76, 0], hipRot: [0, 0, 90], spine: [16, 0, 0], head: [14, 0, 4],
  l: { at: [0.13, 0.2, 0.24], elbow: [0.3, -0.5, 1], fingers: [-0.1, 1, -0.3], palm: [-1, 0, 0], curl: 0.15 },
  r: { at: [0.1, -0.12, 0.34], elbow: [-1, -0.6, 0.2], fingers: [0.5, 0.5, 0.7], palm: [0.8, 0, -0.5], curl: 0.3 },
  lf: { at: [-0.86, 0.06, -0.12], yaw: -45, pitch: 0, roll: 90, knee: [0, 0, 1] }, rf: { at: [-0.74, 0.17, 0.02], yaw: -45, pitch: 0, roll: 80, knee: [0, 0, 1] },
};
/** Listende gang: krumme knæ og bløde skridt; foden står stille, mens den bærer. */
const SNEAK_TIME = 1.3;
export const SNEAK_SPEED = 0.72;
const sneak = (): Key[] => {
  const half = (SNEAK_SPEED * SNEAK_TIME * 0.6) / 2, S = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
  const foot = (phase: number, side: number): Partial<Leg> => {
    const p = ((phase % 1) + 1) % 1, heel = S((p - 0.42) / 0.18), s = (p - 0.6) / 0.4;
    return p < 0.6
      ? { at: [side * 0.1, 0.086 + 0.05 * heel, half - 2 * half * (p / 0.6)], pitch: 26 * heel, yaw: side * 9 }
      : { at: [side * (0.1 + 0.03 * Math.sin(s * Math.PI)), 0.136 - 0.05 * S(s) + 0.13 * Math.sin(s * Math.PI), -half + 2 * half * S(s)], pitch: 26 - 26 * S(s * 1.6), yaw: side * 9 };
  };
  return Array.from({ length: 25 }, (_, i) => {
    const u = i / 24, a = u * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    return { t: u * SNEAK_TIME, ease: "lin", hip: [0.025 * s, -0.27 + 0.012 * Math.cos(a * 2), -0.04], hipRot: [20, -7 * c, 0], spine: [26, 12 * c, 0], head: [-36, -5 * c, 0],
      l: { at: [0.22, -0.16 + 0.03 * s, 0.27 - 0.07 * c] }, r: { at: [-0.22, -0.16 - 0.03 * s, 0.27 + 0.07 * c] }, lf: foot(u, 1), rf: foot(u + 0.5, -1) } satisfies Key;
  });
};
const LUMBER: Part<Pose> = {
  hip: [0, -0.1, 0], hipRot: [6, -10, 0], spine: [14, -4, 0], head: [6, 12, 0],
  r: { at: [-0.1, -0.24, 0.36], elbow: [-1, -0.5, -0.3], ...hold([0.25, 0.35, 0.9], [0.9, -0.4, -0.1]), curl: 1 }, l: { elbow: [1, -0.6, -0.2], curl: 1 },
  lf: { at: [0.2, 0.086, 0.14], yaw: 14, pitch: 0, knee: [0.3, 0, 1] }, rf: { at: [-0.2, 0.086, -0.18], yaw: -30, pitch: 0, knee: [-0.35, 0, 1] },
};
const MINER: Part<Pose> = {
  hip: [0, -0.12, 0], hipRot: [10, 0, 0], spine: [18, 0, 0], head: [8, 0, 0],
  r: { at: [-0.06, -0.28, 0.4], elbow: [-1, -0.4, -0.3], ...hold([0.05, 0.25, 1], [0, -1, 0.25]), curl: 1 }, l: { elbow: [1, -0.4, -0.3], curl: 1 },
  lf: { at: [0.19, 0.086, 0.16], yaw: 12, pitch: 0, knee: [0.3, 0, 1] }, rf: { at: [-0.19, 0.086, -0.2], yaw: -28, pitch: 0, knee: [-0.35, 0, 1] },
};

export const MADE: ClipDef[] = [
  { name: "Human_Block", label: "Blokér", loop: false, keys: [
    { t: 0 },
    { t: 0.14, ease: "out", hip: [0, -0.15, -0.08], hipRot: [2, -14, 0], spine: [16, -6, 0], head: [12, 18, 0], l: { at: [-0.03, 0.16, 0.27], elbow: [0.6, -1, 0.2], fingers: [-0.35, 1, 0.05], palm: [-0.3, 0, -1] }, r: { at: [0.02, 0.1, 0.32], elbow: [-0.6, -1, 0.2], fingers: [0.35, 1, 0.05], palm: [0.3, 0, -1] } },
    { t: 0.3, hip: [0, -0.16, -0.08] },
    { t: 0.37, ease: "out", hip: [0, -0.19, -0.15], spine: [22, -6, 0], l: { at: [-0.03, 0.13, 0.22] }, r: { at: [0.02, 0.07, 0.26] } },
    { t: 0.62, hip: [0, -0.15, -0.09], spine: [16, -6, 0], l: { at: [-0.03, 0.16, 0.27] }, r: { at: [0.02, 0.1, 0.32] } },
    { t: 0.8 , hip: [0, -0.15, -0.09] }, { t: 1.1 } ] },
  { name: "Human_Use", label: "Bruger hånden", loop: false, start: STAND, keys: [
    { t: 0 },
    // Rækker ud, griber om noget i brysthøjde, drejer det to gange og trækker hånden til sig.
    { t: 0.4, hip: [0, -0.04, 0.04], hipRot: [4, 8, 0], spine: [8, 10, 0], head: [6, -12, 0], r: { at: [-0.16, -0.12, 0.5], elbow: [-0.7, -1, 0], fingers: [0.1, 0.1, 1], palm: [0.9, -0.3, 0], curl: 0.15 } },
    { t: 0.55, hip: [0, -0.045, 0.055], r: { at: [-0.15, -0.12, 0.53], curl: 0.75 } },
    { t: 0.8, spine: [9, 12, 2], r: { at: [-0.15, -0.13, 0.52], elbow: [-1, -0.4, 0], palm: [0.1, -1, 0] } },
    { t: 0.95, r: { curl: 0.35 } },
    { t: 1.12, spine: [8, 10, 0], r: { elbow: [-0.6, -1, 0], palm: [0.95, 0.2, 0], curl: 0.35 } },
    { t: 1.2, r: { curl: 0.8 } },
    { t: 1.45, spine: [9, 12, 2], r: { elbow: [-1, -0.4, 0], palm: [0.1, -1, 0] } },
    { t: 1.62, hip: [0, -0.04, 0.02], spine: [5, 4, 0], r: { at: [-0.18, -0.16, 0.38], elbow: [-0.7, -0.8, -0.3], palm: [0.6, -0.8, 0], curl: 0.4 } },
    { t: 2.05 } ] },
  { name: "Human_Sneak", label: "Sniger", loop: true, start: { l: { elbow: [1, -0.5, -0.6], fingers: [-0.1, -0.1, 1], palm: [-0.3, -1, 0], curl: 0.3 }, r: { elbow: [-1, -0.5, -0.6], fingers: [0.1, -0.1, 1], palm: [0.3, -1, 0], curl: 0.3 }, lf: { knee: [0.25, 0, 1] }, rf: { knee: [-0.25, 0, 1] } }, keys: sneak() },
  { name: "Human_SitDown", label: "Sætter sig", loop: false, start: STAND, keys: [
    { t: 0 },
    { t: 0.4, hip: [0, -0.3, -0.12], hipRot: [18, 0, 0], spine: [26, 0, 0], head: [2, 0, 0], l: { at: [0.26, -0.3, 0.26] }, r: { at: [-0.26, -0.3, 0.26] }, rf: { at: [-0.04, 0.12, 0.1], pitch: 12, yaw: 10 } },
    { t: 0.85, ease: "in", ...SIT, hip: [0, -0.68, -0.12], hipRot: [6, 0, 0], spine: [34, 0, 0], l: { at: [0.27, -0.42, 0.16], fingers: [0.1, -0.5, 1], palm: [0, -1, -0.4] }, r: { at: [-0.27, -0.42, 0.16], fingers: [-0.1, -0.5, 1], palm: [0, -1, -0.4] }, lf: { at: [0.02, 0.09, 0.12], yaw: -15, pitch: 8, roll: 15, knee: [0.9, 0.2, 0.8] }, rf: { at: [0.03, 0.09, 0.26], yaw: 30, pitch: 10, roll: -25, knee: [-0.9, 0.2, 0.8] } },
    { t: 1.35, ...SIT } ] },
  { name: "Human_SitIdle", label: "Sidder", loop: true, start: SIT, keys: [{ t: 0 }, { t: 1.6, spine: [19, 0, 0], head: [-5, 5, 0] }, { t: 3.2, spine: [23, 0, 0], head: [-6, -4, 0] }, { t: 4.8 }] },
  { name: "Human_StandUp", label: "Rejser sig", loop: false, start: SIT, keys: [
    { t: 0 },
    { t: 0.35, hip: [0, -0.73, -0.06], hipRot: [8, 0, 0], spine: [40, 0, 0], head: [-14, 0, 0], l: { at: [0.25, -0.4, 0.2] }, r: { at: [-0.25, -0.4, 0.2] }, lf: { at: [0.04, 0.09, 0.02], yaw: -10, pitch: 10, roll: 10, knee: [0.8, 0.2, 0.8] }, rf: { at: [-0.05, 0.086, 0.2], yaw: 5, pitch: 0, roll: 0, knee: [-0.6, 0.2, 1] } },
    { t: 0.85, hip: [0, -0.34, 0.02], hipRot: [24, 0, 0], spine: [30, 0, 0], head: [-14, 0, 0], l: { at: [0.26, -0.34, 0.2], fingers: [0, -0.8, 0.6], palm: [-0.8, -0.4, 0] }, r: { at: [-0.26, -0.34, 0.2], fingers: [0, -0.8, 0.6], palm: [0.8, -0.4, 0] }, lf: { at: [0.11, 0.1, -0.1], yaw: 6, pitch: 8, roll: 0, knee: [0.2, 0, 1] }, rf: { at: [-0.11, 0.086, 0.12], yaw: -8, knee: [-0.2, 0, 1] } },
    { t: 1.35, ...STAND } ] },
  { name: "Human_LieDown", label: "Lægger sig", loop: false, start: STAND, keys: [
    { t: 0 },
    { t: 0.5, hip: [0, -0.4, -0.05], hipRot: [18, 0, 8], spine: [28, 0, 6], head: [4, 0, 0], l: { at: [0.32, -0.36, 0.2], fingers: [0.2, -0.8, 0.5], palm: [0, -0.6, -1] }, r: { at: [-0.24, -0.3, 0.28] }, rf: { at: [-0.15, 0.1, -0.1], pitch: 10 } },
    { t: 1.0, hip: [-0.05, -0.74, 0], hipRot: [6, 0, 42], spine: [18, 0, 14], head: [4, 0, -16], l: { at: [0.4, -0.02, 0.2], elbow: [0.6, 0, -1], fingers: [0.8, -0.2, 0.6], palm: [0.3, -1, 0] }, r: { at: [-0.02, -0.26, 0.36] }, lf: { at: [-0.34, 0.07, 0.0], yaw: -30, pitch: 0, roll: 55, knee: [0.3, 0, 1] }, rf: { at: [-0.38, 0.1, 0.12], yaw: -30, pitch: 0, roll: 40, knee: [0, 0.4, 1] } },
    { t: 1.7, ...SLEEP } ] },
  { name: "Human_Sleep", label: "Sover", loop: true, start: SLEEP, keys: [{ t: 0 }, { t: 1.7, spine: [12.5, 0, -1], head: [16, 0, 4], r: { at: [0.09, -0.115, 0.35] } }, { t: 2.1, spine: [12.5, 0, -1] }, { t: 4.2 }] },
  { name: "Human_Chop", label: "Fælder med økse", loop: true, start: LUMBER, twoHands: 0.3, keys: [
    { t: 0 },
    { t: 0.5, hip: [-0.05, -0.1, -0.06], hipRot: [2, -34, 0], spine: [2, -34, 0], head: [2, 58, 0], r: { at: [-0.3, 0.14, 0.12], elbow: [-1, 0, -0.5], ...hold([-0.55, 0.7, -0.45], [0, 0.55, 0.85]) }, rf: { at: [-0.2, 0.086, -0.18], pitch: 0 } },
    { t: 0.62, hip: [-0.05, -0.1, -0.07], spine: [1, -36, 0] },
    { t: 0.76, ease: "in", hip: [0.02, -0.14, 0.03], hipRot: [6, -8, 0], spine: [12, -8, 0], head: [2, 14, 0], r: { at: [-0.24, -0.04, 0.32], elbow: [-1, -0.3, -0.4], ...hold([-0.85, 0.35, 0.45], [0.45, 0, 0.88]) }, rf: { at: [-0.2, 0.11, -0.17], pitch: 14 } },
    { t: 0.86, ease: "lin", hip: [0.05, -0.17, 0.07], hipRot: [8, 14, 0], spine: [18, 12, 0], head: [0, -22, 0], r: { at: [-0.06, -0.2, 0.44], elbow: [-1, -0.5, -0.2], ...hold([-0.1, 0.42, 0.95], [1, 0.05, 0.1]) }, rf: { at: [-0.2, 0.125, -0.16], pitch: 22 } },
    { t: 1.02, hip: [0.05, -0.175, 0.07], spine: [18, 12, 0] },
    { t: 1.2, hip: [0.02, -0.12, -0.03], hipRot: [6, 0, 0], spine: [12, 2, 0], head: [4, -2, 0], r: { at: [-0.12, -0.2, 0.34], ...hold([-0.1, 0.4, 0.95], [1, 0, 0.1]) }, rf: { at: [-0.2, 0.09, -0.18], pitch: 3 } },
    { t: 1.6 } ] },
  { name: "Human_Mine", label: "Miner med hakke", loop: true, start: MINER, twoHands: 0.3, keys: [
    { t: 0 },
    { t: 0.32, hip: [0, -0.1, -0.03], hipRot: [4, -6, 0], spine: [6, -6, 0], head: [2, 8, 0], r: { at: [-0.12, 0.08, 0.4], elbow: [-1, -0.3, 0], ...hold([-0.1, 1, 0.2], [0, -0.2, 1]) } },
    { t: 0.6, hip: [0, -0.06, -0.06], hipRot: [-6, -8, 0], spine: [-10, -8, 0], head: [10, 12, 0], r: { at: [-0.12, 0.42, 0.14], elbow: [-1, 0.2, 0.4], ...hold([-0.1, 0.6, -0.8], [0, 0.8, 0.6]) } },
    { t: 0.7, hip: [0, -0.06, -0.06], spine: [-11, -8, 0] },
    { t: 0.83, ease: "in", hip: [0, -0.13, 0.02], hipRot: [6, 0, 0], spine: [10, 0, 0], head: [6, 2, 0], r: { at: [-0.1, 0.24, 0.42], elbow: [-1, -0.2, 0], ...hold([-0.05, 0.75, 0.65], [0, -0.65, 0.75]) } },
    { t: 0.94, ease: "lin", hip: [0, -0.22, 0.05], hipRot: [18, 4, 0], spine: [32, 2, 0], head: [-10, -2, 0], r: { at: [-0.06, -0.2, 0.48], elbow: [-1, -0.4, -0.2], ...hold([0, 0.25, 1], [0, -1, 0.25]) }, rf: { at: [-0.19, 0.12, -0.19], pitch: 18 } },
    { t: 1.08, hip: [0, -0.225, 0.05], spine: [32, 2, 0] },
    { t: 1.28, hip: [0, -0.16, -0.02], hipRot: [12, 0, 0], spine: [20, 0, 0], head: [4, 0, 0], r: { at: [-0.06, -0.22, 0.38] }, rf: { at: [-0.19, 0.09, -0.2], pitch: 3 } },
    { t: 1.6 } ] },
  { name: "Human_Stance", label: "Angrebspositur", loop: true, keys: [
    { t: 0 }, { t: 0.55, hip: [0.015, -0.115, 0], spine: [12, -12, 0], l: { at: [0.12, 0.0, 0.35] }, r: { at: [-0.14, -0.05, 0.25] } },
    { t: 1.1, hip: [-0.01, -0.09, -0.03], spine: [9, -15, 1], l: { at: [0.13, 0.03, 0.36] }, r: { at: [-0.14, -0.02, 0.23] } },
    { t: 1.65, hip: [-0.005, -0.11, -0.01], spine: [12, -13, 0], l: { at: [0.115, 0.005, 0.35] }, r: { at: [-0.135, -0.045, 0.25] } }, { t: 2.2 } ] },
  { name: "Human_Kick", label: "Spark", loop: false, keys: [
    { t: 0 },
    { t: 0.16, hip: [0.05, -0.13, 0.04], spine: [14, -10, 0], rf: { at: [-0.13, 0.14, -0.22], pitch: 30 } },
    { t: 0.34, ease: "io", hip: [0.09, -0.05, 0.12], hipRot: [-8, 6, 4], spine: [4, 4, -4], rf: { at: [-0.07, 0.62, 0.2], pitch: 20, yaw: -5, knee: [-0.1, 0.4, 1] }, l: { at: [0.24, -0.08, 0.22] }, r: { at: [-0.24, -0.1, 0.12] } },
    { t: 0.46, ease: "in", hip: [0.09, -0.035, 0.2], hipRot: [-20, 14, 6], spine: [2, 6, -6], head: [8, -8, 0], rf: { at: [-0.03, 1.02, 0.94], pitch: -48, yaw: 0 }, l: { at: [0.33, -0.14, 0.1], curl: 1 }, r: { at: [-0.32, -0.26, -0.1] }, lf: { at: [0.13, 0.086, 0.2], yaw: 22 } },
    { t: 0.55, hip: [0.09, -0.035, 0.2], hipRot: [-20, 14, 6], spine: [2, 6, -6], rf: { at: [-0.03, 1.0, 0.92], pitch: -46 } },
    { t: 0.72, ease: "io", hip: [0.08, -0.06, 0.12], hipRot: [-6, 4, 3], spine: [6, 0, -2], rf: { at: [-0.08, 0.55, 0.26], pitch: 15 }, l: { at: [0.2, -0.04, 0.28] }, r: { at: [-0.2, -0.08, 0.18] } },
    { t: 0.95, ease: "io", hip: [0.0, -0.12, 0.0], rf: { at: [-0.15, 0.1, -0.22], pitch: 8, yaw: -34 } }, { t: 1.15 } ] },
  { name: "Human_Cheer", label: "Jubel", loop: false, start: STAND, keys: [
    { t: 0 },
    { t: 0.28, hip: [0, -0.2, -0.05], hipRot: [16, 0, 0], spine: [18, 0, 0], head: [-4, 0, 0], l: { at: [0.26, -0.28, 0.2], fingers: [0, 0.2, 1], curl: 1 }, r: { at: [-0.26, -0.28, 0.2], fingers: [0, 0.2, 1], curl: 1 } },
    { t: 0.52, ease: "out", hip: [0, 0.2, 0], hipRot: [-4, 0, 0], spine: [-12, 0, 0], head: [-18, 0, 0], l: { at: [0.3, 0.6, 0.06], elbow: [1, 0, 0.2], fingers: [0.1, 1, 0], palm: [-0.4, 0, 1], curl: 1 }, r: { at: [-0.3, 0.6, 0.06], elbow: [-1, 0, 0.2], fingers: [-0.1, 1, 0], palm: [0.4, 0, 1], curl: 1 }, lf: { at: [0.13, 0.27, -0.12], pitch: 45 }, rf: { at: [-0.13, 0.27, -0.2], pitch: 45 } },
    { t: 0.76, ease: "in", hip: [0, -0.15, 0], hipRot: [6, 0, 0], spine: [0, 0, 0], head: [-10, 0, 0], l: { at: [0.31, 0.4, 0.1] }, r: { at: [-0.31, 0.4, 0.1] }, lf: { at: [0.15, 0.086, -0.04], pitch: 0 }, rf: { at: [-0.15, 0.086, -0.1], pitch: 0 } },
    { t: 1.0, hip: [0.02, -0.03, 0], hipRot: [-2, 8, 0], spine: [-8, 10, 4], head: [-14, 4, 0], l: { at: [0.24, -0.02, 0.25], elbow: [0.6, -1, 0], fingers: [0, 1, 0.2], palm: [-1, 0, 0] }, r: { at: [-0.22, 0.64, 0.08] } },
    { t: 1.22, hip: [0.02, -0.07, 0], hipRot: [2, 4, 0], spine: [2, 6, 2], head: [-8, 2, 0], r: { at: [-0.28, 0.28, 0.16] } },
    { t: 1.42, hip: [0.02, -0.02, 0], hipRot: [-2, 8, 0], spine: [-9, 10, 4], head: [-15, 4, 0], r: { at: [-0.22, 0.65, 0.08] } },
    { t: 1.62, hip: [0.02, -0.07, 0], hipRot: [2, 4, 0], spine: [2, 6, 2], head: [-8, 2, 0], r: { at: [-0.28, 0.28, 0.16] } },
    { t: 1.84, hip: [0.02, -0.02, 0], spine: [-9, 10, 4], head: [-15, 4, 0], r: { at: [-0.22, 0.65, 0.08] } },
    { t: 2.05, hip: [0.02, -0.02, 0], spine: [-7, 9, 3], head: [-13, 4, 0], r: { at: [-0.22, 0.62, 0.08] } }, { t: 2.55 } ] },
  { name: "Human_Knockback", label: "Væltes bagover", loop: false, keys: [
    { t: 0 },
    { t: 0.1, ease: "out", hip: [0, -0.1, -0.12], hipRot: [14, -14, 0], spine: [28, -8, 0], head: [22, 14, 0], l: { at: [0.22, 0.02, 0.42], curl: 0.4 }, r: { at: [-0.22, -0.02, 0.4], curl: 0.4 } },
    { t: 0.32, ease: "lin", hip: [0, -0.14, -0.42], hipRot: [-26, -6, 0], spine: [-8, -4, 0], head: [6, 6, 0], l: { at: [0.5, 0.2, 0.22], elbow: [0.5, -1, 0], fingers: [0.6, 0.6, 0.4], palm: [0, -0.4, 1], curl: 0.1 }, r: { at: [-0.5, 0.2, 0.22], elbow: [-0.5, -1, 0], fingers: [-0.6, 0.6, 0.4], palm: [0, -0.4, 1], curl: 0.1 }, lf: { at: [0.13, 0.16, 0.12], pitch: -20 }, rf: { at: [-0.14, 0.1, -0.34], pitch: 10, yaw: -20 } },
    { t: 0.56, ease: "in", hip: [0, -0.7, -0.78], hipRot: [-52, 0, 0], spine: [16, 0, 0], head: [22, 0, 0], l: { at: [0.42, -0.2, -0.16], elbow: [1, 0, -0.4], fingers: [0.8, -0.5, 0], palm: [0, -0.4, -1] }, r: { at: [-0.42, -0.2, -0.16], elbow: [-1, 0, -0.4], fingers: [-0.8, -0.5, 0], palm: [0, -0.4, -1] }, lf: { at: [0.16, 0.42, 0.02], pitch: -35, knee: [0.2, 1, 0.6] }, rf: { at: [-0.16, 0.28, -0.1], pitch: -30, yaw: -10, knee: [-0.2, 1, 0.6] } },
    { t: 0.74, ease: "in", hip: [0, -0.83, -0.86], hipRot: [-84, 0, 0], spine: [2, 0, 0], head: [10, 0, 0], l: { at: [0.52, -0.02, -0.02], elbow: [1, 0.2, 0], fingers: [1, 0, 0.1], palm: [0, 0, -1] }, r: { at: [-0.52, -0.02, -0.02], elbow: [-1, 0.2, 0], fingers: [-1, 0, 0.1], palm: [0, 0, -1] }, lf: { at: [0.18, 0.5, 0.02], pitch: -40 }, rf: { at: [-0.16, 0.4, -0.02], pitch: -35 } },
    { t: 1.0, ease: "io", hip: [0, -0.845, -0.86], hipRot: [-90, 0, 0], spine: [-2, 0, 0], head: [-4, 0, 0], l: { at: [0.5, -0.12, 0.0] }, r: { at: [-0.5, -0.12, 0.0] }, lf: { at: [0.17, 0.1, -0.12], pitch: -20, knee: [0.35, 1, 0] }, rf: { at: [-0.18, 0.09, -0.02], pitch: -40, knee: [-0.5, 1, 0] } },
    { t: 1.5, hip: [0, -0.845, -0.86], hipRot: [-90, 0, 0], spine: [-1, 0, 0], head: [-4, 14, 0] } ] },
  { name: "Human_GetUp", label: "Kommer på benene", loop: false, start: { hip: [0, -0.845, -0.86], hipRot: [-90, 0, 0], spine: [-1, 0, 0], head: [-4, 14, 0], l: { at: [0.5, -0.12, 0], elbow: [1, 0.2, 0], fingers: [1, 0, 0.1], palm: [0, 0, -1], curl: 0.1 }, r: { at: [-0.5, -0.12, 0], elbow: [-1, 0.2, 0], fingers: [-1, 0, 0.1], palm: [0, 0, -1], curl: 0.1 }, lf: { at: [0.17, 0.1, -0.12], pitch: -20, yaw: 5, knee: [0.35, 1, 0] }, rf: { at: [-0.18, 0.09, -0.02], pitch: -40, yaw: -10, knee: [-0.5, 1, 0] } }, keys: [
    { t: 0 },
    { t: 0.4, hip: [0, -0.82, -0.84], hipRot: [-48, 0, 0], spine: [34, 0, 0], head: [18, 0, 0], l: { at: [0.34, -0.5, -0.14], elbow: [0.6, 0, -1], fingers: [0.4, 0, -1], palm: [0, -1, 0] }, r: { at: [-0.34, -0.5, -0.14], elbow: [-0.6, 0, -1], fingers: [-0.4, 0, -1], palm: [0, -1, 0] }, lf: { at: [0.17, 0.09, -0.3], pitch: 0 }, rf: { at: [-0.17, 0.09, -0.42], pitch: 0 } },
    { t: 0.8, hip: [0.02, -0.62, -0.52], hipRot: [18, 0, 0], spine: [42, 0, 0], head: [-10, 0, 0], l: { at: [0.2, -0.3, 0.32], elbow: [0.8, 0, -0.6], fingers: [0, -0.5, 1], palm: [0, -1, 0] }, r: { at: [-0.24, -0.44, 0.06], elbow: [-0.6, 0, -1], fingers: [0, -0.6, 0.7], palm: [0, -1, 0] }, lf: { at: [0.16, 0.086, -0.26], pitch: 0, knee: [0.3, 0.2, 1] }, rf: { at: [-0.17, 0.14, -0.62], pitch: 38, knee: [-0.4, 0, 1] } },
    { t: 1.25, hip: [0.0, -0.2, -0.3], hipRot: [14, -14, 0], spine: [22, -8, 0], head: [-12, 18, 0], l: { at: [0.18, -0.12, 0.34], curl: 0.8, fingers: [-0.2, 0.5, 0.8], palm: [-0.9, 0, 0], elbow: [0.5, -1, -0.1] }, r: { at: [-0.2, -0.16, 0.22], curl: 0.8, fingers: [0.2, 0.5, 0.8], palm: [0.9, 0, 0], elbow: [-0.6, -1, -0.2] }, lf: { at: [0.13, 0.086, -0.05], yaw: 5, knee: [0.15, 0, 1] }, rf: { at: [-0.15, 0.1, -0.5], yaw: -38, pitch: 10 } },
    { t: 1.65, hip: [0, -0.09, -0.24], hipRot: [4, -22, 0], spine: [10, -14, 0], head: [-6, 34, 0], l: { at: [0.12, 0.02, 0.36], curl: 1 }, r: { at: [-0.14, -0.03, 0.24], curl: 1 } } ] },
  { name: "Human_CastWard", label: "Defensiv formular", loop: false, start: CASTER, keys: [
    { t: 0 },
    // Armene krydses foran brystet og slås ud til et skjold.
    { t: 0.34, hip: [0, -0.17, -0.03], hipRot: [8, 0, 0], spine: [18, 0, 0], head: [10, 0, 0], l: { at: [-0.1, 0.04, 0.27], elbow: [0.7, -1, 0], fingers: [-0.45, 0.9, 0], palm: [-0.2, 0, -1], curl: 0.9 }, r: { at: [0.1, 0.0, 0.31], elbow: [-0.7, -1, 0], fingers: [0.45, 0.9, 0], palm: [0.2, 0, -1], curl: 0.9 } },
    { t: 0.5, hip: [0, -0.18, -0.03], spine: [19, 0, 0] },
    { t: 0.68, ease: "out", hip: [0, -0.06, 0.04], hipRot: [-3, 0, 0], spine: [-8, 0, 0], head: [-4, 0, 0], l: { at: [0.42, 0.18, 0.32], elbow: [0.7, -1, 0], fingers: [0.35, 0.9, 0.15], palm: [0.2, 0, 1], curl: 0 }, r: { at: [-0.42, 0.18, 0.32], elbow: [-0.7, -1, 0], fingers: [-0.35, 0.9, 0.15], palm: [-0.2, 0, 1], curl: 0 } },
    { t: 1.15, hip: [0, -0.07, 0.03], spine: [-6, 0, 0], l: { at: [0.4, 0.15, 0.33] }, r: { at: [-0.4, 0.15, 0.33] } }, { t: 1.6 } ] },
  { name: "Human_CastControl", label: "Crowd control-formular", loop: false, start: CASTER, keys: [
    { t: 0 },
    // Griber ud efter målet, knytter hånden og trækker det mod jorden.
    { t: 0.3, hip: [-0.02, -0.08, -0.06], hipRot: [0, -20, 0], spine: [0, -16, 0], head: [2, 30, 0], l: { at: [0.26, 0.1, 0.18], elbow: [1, -0.6, -0.3], fingers: [0.1, 0.9, 0.3], palm: [0, 0, 1], curl: 0.3 }, r: { at: [-0.32, 0.46, 0.02], elbow: [-1, -0.2, -0.3], fingers: [-0.1, 1, 0.1], palm: [0, -0.2, 1], curl: 0.45 } },
    { t: 0.52, ease: "out", hip: [0.02, -0.12, 0.08], hipRot: [6, 16, 0], spine: [10, 16, 0], head: [-6, -24, 0], l: { at: [0.3, -0.12, 0.1] }, r: { at: [-0.1, 0.16, 0.54], elbow: [-1, -0.7, 0], fingers: [0, 0.35, 1], palm: [0, -1, 0.35], curl: 0.35 } },
    { t: 0.82, hip: [0.02, -0.11, 0.07], spine: [9, 17, 0], r: { at: [-0.1, 0.17, 0.55], curl: 0.5 } },
    { t: 0.94, r: { at: [-0.1, 0.2, 0.52], curl: 1 } },
    { t: 1.14, ease: "in", hip: [0.02, -0.25, 0.02], hipRot: [16, 4, 0], spine: [26, 0, 0], head: [-16, -4, 0], l: { at: [0.34, -0.2, 0.0] }, r: { at: [-0.2, -0.32, 0.3], elbow: [-1, 0.1, -0.6], fingers: [0, -0.1, 1], palm: [0.6, -0.8, 0], curl: 1 } },
    { t: 1.36, hip: [0.02, -0.24, 0.02], spine: [25, 0, 0] }, { t: 1.8 } ] },
  { name: "Human_CastAttack", label: "Angrebsformular", loop: false, start: CASTER, keys: [
    { t: 0 },
    // Samler kraften ved højre hofte og støder begge håndflader frem.
    { t: 0.32, hip: [-0.05, -0.15, -0.1], hipRot: [4, -34, 0], spine: [8, -28, -3], head: [0, 54, 0], l: { at: [-0.02, -0.2, 0.25], elbow: [0.7, -0.6, 0.3], fingers: [-0.8, 0.1, 0.5], palm: [-0.4, -0.7, -0.4], curl: 0.35 }, r: { at: [-0.2, -0.3, 0.12], elbow: [-0.6, -0.2, -1], fingers: [0.6, 0.1, 0.7], palm: [0.3, 0.9, 0], curl: 0.35 }, lf: { at: [0.15, 0.1, 0.08], pitch: 0 } },
    { t: 0.44, hip: [-0.05, -0.155, -0.1], lf: { at: [0.15, 0.18, 0.18], pitch: -10 } },
    { t: 0.58, ease: "in", hip: [0.03, -0.17, 0.17], hipRot: [12, 4, 0], spine: [12, 4, 0], head: [-14, -4, 0], l: { at: [0.07, 0.1, 0.56], elbow: [1, -0.6, 0], fingers: [0.35, 0.9, 0.2], palm: [0, -0.1, 1], curl: 0.05 }, r: { at: [-0.07, 0.07, 0.56], elbow: [-1, -0.6, 0], fingers: [-0.35, 0.9, 0.2], palm: [0, -0.1, 1], curl: 0.05 }, lf: { at: [0.15, 0.086, 0.4], yaw: 6, pitch: 0 }, rf: { at: [-0.15, 0.11, -0.2], pitch: 14 } },
    { t: 0.86, hip: [0.03, -0.165, 0.16], spine: [10, 4, 0], l: { at: [0.08, 0.09, 0.55] }, r: { at: [-0.08, 0.06, 0.55] } },
    { t: 1.08, lf: { at: [0.15, 0.13, 0.24], pitch: 5 }, hip: [0, -0.1, 0.06] }, { t: 1.35 } ] },
  { name: "Human_CastLoop", label: "Cast time (løkke)", loop: true, start: CASTER, keys: [
    { t: 0, l: { at: [0.17, -0.02, 0.33] }, r: { at: [-0.17, -0.14, 0.31] } },
    { t: 0.5, hip: [0.015, -0.085, 0], spine: [5, 3, 0], l: { at: [0.13, -0.07, 0.39] }, r: { at: [-0.13, -0.09, 0.26] } },
    { t: 1, hip: [0, -0.06, 0], spine: [2, 0, 0], l: { at: [0.17, -0.14, 0.31] }, r: { at: [-0.17, -0.02, 0.33] } },
    { t: 1.5, hip: [-0.015, -0.085, 0], spine: [5, -3, 0], l: { at: [0.13, -0.09, 0.26] }, r: { at: [-0.13, -0.07, 0.39] } },
    { t: 2, l: { at: [0.17, -0.02, 0.33] }, r: { at: [-0.17, -0.14, 0.31] } } ] },
];

/** Sidder på en bænk (sædet er 0,5 m højt) med hænderne på lårene. */
const BENCH: Part<Pose> = {
  hip: [0, -0.35, 0], hipRot: [-4, 0, 0], spine: [12, 0, 0], head: [-4, 0, 0],
  l: { at: [0.17, -0.33, 0.28], elbow: [0.7, -0.2, -1], fingers: [-0.1, -0.3, 1], palm: [0, -1, -0.3], curl: 0.25 },
  r: { at: [-0.17, -0.33, 0.28], elbow: [-0.7, -0.2, -1], fingers: [0.1, -0.3, 1], palm: [0, -1, -0.3], curl: 0.25 },
  lf: { at: [0.13, 0.086, 0.42], yaw: 8, pitch: 0, knee: [0.15, 0.4, 1] }, rf: { at: [-0.13, 0.086, 0.38], yaw: -8, pitch: 0, knee: [-0.15, 0.4, 1] },
};
/** Et langt redskab med hovedet mod jorden foran sig. */
const TOOL: Part<Pose> = {
  hip: [0, -0.06, 0], hipRot: [4, 0, 0], spine: [12, 0, 0], head: [8, 0, 0],
  r: { at: [-0.1, -0.24, 0.34], elbow: [-1, -0.5, -0.3], ...hold([0, -0.8, 0.6], [0, 0.6, 0.8]), curl: 1 }, l: { elbow: [1, -0.2, -0.3], curl: 1 },
  lf: { at: [0.16, 0.086, 0.12], yaw: 10, pitch: 0, knee: [0.2, 0, 1] }, rf: { at: [-0.16, 0.086, -0.12], yaw: -20, pitch: 0, knee: [-0.25, 0, 1] },
};
/** På ét knæ med hænderne ved jorden. */
const KNEEL: Part<Pose> = {
  hip: [0, -0.46, -0.05], hipRot: [16, 0, 0], spine: [42, 0, 0], head: [-14, 0, 0],
  l: { at: [0.12, -0.3, 0.4], elbow: [1, -0.2, -0.4], fingers: [0, -0.8, 0.6], palm: [-0.4, -0.5, -0.8], curl: 0.4 },
  r: { at: [-0.12, -0.3, 0.4], elbow: [-1, -0.2, -0.4], fingers: [0, -0.8, 0.6], palm: [0.4, -0.5, -0.8], curl: 0.4 },
  lf: { at: [0.14, 0.086, 0.3], yaw: 8, pitch: 0, knee: [0.25, 0.3, 1] }, rf: { at: [-0.13, 0.14, -0.42], yaw: -4, pitch: 55, knee: [-0.1, -0.6, 1] },
};

/** Hånd i hånd i en ring (6.156): armene ud til siden, lidt fremme og løftet. */
const RING: Part<Pose> = {
  hip: [0, -0.04, 0], hipRot: [0, 0, 0], spine: [-2, 0, 0], head: [-4, 0, 0],
  l: { at: [0.62, 0.1, 0.2], elbow: [0.3, -1, -0.3], fingers: [1, 0.15, 0.25], palm: [0, -1, 0.1], curl: 0.35 },
  r: { at: [-0.62, 0.1, 0.2], elbow: [-0.3, -1, -0.3], fingers: [-1, 0.15, 0.25], palm: [0, -1, 0.1], curl: 0.35 },
};
/**
 * Sidelæns mod højre med 0,6 m/s (DANCE_SPEED i territories.ts): fødderne skiftes til at løfte sig, og venstre går
 * skiftevis foran og bag om højre. En fod på jorden driver baglæns i figurens eget rum, så den står stille i verden.
 */
const ringDance = (): Key[] => {
  const SPEED = 0.6, T = 1.6, beat = T / 4, n = 16;
  const foot = (t: number, from: number, land: number, z: (step: number) => number): P3 => {
    const u = ((t - from) % (2 * beat) + 2 * beat) % (2 * beat), step = Math.floor((((t - from) % T) + T) % T / (2 * beat));
    if (u >= beat) return [land + SPEED * (u - beat), 0.086, z(step)];
    const e = u / beat, s = e * e * (3 - 2 * e), before = z(step === 0 ? 1 : 0);
    return [land + SPEED * beat * (1 - s), 0.086 + 0.045 * Math.sin(e * Math.PI), before + (z(step) - before) * s];
  };
  return Array.from({ length: n + 1 }, (_, i): Key => {
    const t = (i / n) * T, sway = Math.sin((t / T) * 2 * Math.PI), bounce = Math.abs(Math.sin((t / beat) * Math.PI));
    const lift = 0.1 + 0.07 * sway;
    return {
      t, ease: "lin", hip: [0, -0.06 + 0.035 * bounce, 0], hipRot: [0, 9 * sway, 3 * sway], spine: [-2, -7 * sway, -4 * sway], head: [-4, 6 * sway, 5 * sway],
      l: { at: [0.62, lift, 0.2] }, r: { at: [-0.62, lift, 0.2] },
      rf: { at: foot(t, 0, -0.2, () => -0.03), pitch: 0 }, lf: { at: foot(t, beat, -0.02, (s) => (s === 0 ? 0.05 : -0.08)), pitch: 0 },
    };
  });
};

/** Byens arbejde og hverdag (6.140): bruges af folkene i Floddal. */
export const WORK: ClipDef[] = [
  { name: "Human_SitBench", label: "Sidder på en bænk", loop: true, start: BENCH, keys: [{ t: 0 }, { t: 1.8, spine: [10, 6, 0], head: [-6, 16, 0] }, { t: 3.6, spine: [13, -3, 0], head: [2, -10, 0] }, { t: 5.4 }] },
  { name: "Human_Sweep", label: "Fejer", loop: true, start: TOOL, twoHands: 0.42, keys: [
    { t: 0, hipRot: [4, -12, 0], spine: [12, -14, 0], r: { at: [-0.16, -0.24, 0.3], ...hold([-0.42, -0.8, 0.5], [-0.2, 0.5, 0.8]) } },
    { t: 0.55, hipRot: [4, 10, 0], spine: [14, 12, 0], r: { at: [-0.02, -0.26, 0.36], ...hold([0.42, -0.8, 0.5], [0.2, 0.5, 0.8]) } },
    { t: 0.75, spine: [11, 10, 0], r: { at: [-0.04, -0.18, 0.34], ...hold([0.3, -0.76, 0.6], [0.15, 0.6, 0.8]) } },
    { t: 1.3 } ] },
  { name: "Human_Rake", label: "River", loop: true, start: TOOL, twoHands: 0.42, keys: [
    { t: 0, hip: [0, -0.07, 0.05], spine: [18, 0, 0], r: { at: [-0.08, -0.16, 0.46], ...hold([0.05, -0.62, 0.8], [0, 0.8, 0.62]) } },
    { t: 0.8, hip: [0, -0.08, -0.07], spine: [9, -8, 0], r: { at: [-0.14, -0.28, 0.24], ...hold([0.02, -0.72, 0.7], [0, 0.7, 0.72]) } },
    { t: 1.1, hip: [0, -0.06, -0.02], spine: [8, -4, 0], r: { at: [-0.12, -0.14, 0.32], ...hold([0.04, -0.5, 0.86], [0, 0.86, 0.5]) } },
    { t: 1.6 } ] },
  { name: "Human_Hammer", label: "Hamrer", loop: true, start: { ...TOOL, l: { at: [0.14, -0.27, 0.38], elbow: [1, -0.6, -0.2], fingers: [-0.4, -0.2, 0.9], palm: [-0.4, -1, 0], curl: 0.7 } }, keys: [
    { t: 0, r: { at: [-0.12, -0.2, 0.42], elbow: [-1, -0.6, -0.3], ...hold([0.15, 0.2, 1], [0, -1, 0.2]) } },
    { t: 0.32, spine: [6, -8, 0], r: { at: [-0.24, 0.16, 0.2], elbow: [-1, -0.2, 0], ...hold([0, 0.95, -0.3], [0, 0.3, 0.95]) } },
    { t: 0.42, r: { at: [-0.24, 0.17, 0.19] } },
    { t: 0.58, ease: "in", spine: [15, 3, 0], r: { at: [-0.12, -0.21, 0.43], elbow: [-1, -0.6, -0.3], ...hold([0.15, 0.1, 1], [0, -1, 0.1]) } },
    { t: 0.68, r: { at: [-0.12, -0.17, 0.42] } }, { t: 0.95 } ] },
  { name: "Human_Fish", label: "Fisker", loop: true, start: { ...TOOL, spine: [4, 0, 0], head: [10, 0, 0], r: { at: [-0.06, -0.24, 0.3], elbow: [-1, -0.8, -0.3], ...hold([0.05, 0.42, 0.9], [0, -0.9, 0.42]), curl: 1 } }, twoHands: 0.24, keys: [
    { t: 0 }, { t: 2, spine: [5, 4, 0], r: { at: [-0.05, -0.23, 0.31] } }, { t: 4, head: [6, -14, 0] }, { t: 5, head: [12, 0, 0] },
    { t: 5.3, ease: "out", spine: [-2, 0, 0], r: { at: [-0.06, -0.12, 0.26], ...hold([0.05, 0.75, 0.66], [0, -0.66, 0.75]) } }, { t: 6.4, spine: [4, 0, 0] }, { t: 7.5 } ] },
  { name: "Human_Kneel", label: "Knæler og arbejder", loop: true, start: KNEEL, keys: [
    { t: 0 }, { t: 0.5, r: { at: [-0.05, -0.36, 0.46], curl: 0.9 } }, { t: 0.95, spine: [36, -6, 0], r: { at: [-0.2, -0.2, 0.34], curl: 0.9 } }, { t: 1.4, r: { curl: 0.3 } },
    { t: 1.9, spine: [42, 4, 0], l: { at: [0.05, -0.36, 0.46], curl: 0.9 } }, { t: 2.35, spine: [36, 6, 0], l: { at: [0.2, -0.2, 0.34] } }, { t: 2.9 } ] },
  { name: "Human_Sow", label: "Sår", loop: true, start: { ...TOOL, l: { at: [0.18, -0.26, 0.2], elbow: [1, -0.4, -0.6], fingers: [-0.7, 0, 0.7], palm: [0, 1, 0], curl: 0.5 } }, keys: [
    { t: 0, r: { at: [0.04, -0.24, 0.26], elbow: [-0.8, -0.5, 0.3], fingers: [0.7, -0.4, 0.4], palm: [0, -1, 0], curl: 0.8 } },
    { t: 0.4, spine: [8, 10, 0], r: { at: [0.0, -0.16, 0.34] } },
    { t: 0.85, ease: "out", spine: [6, -22, 0], r: { at: [-0.44, -0.1, 0.3], elbow: [-0.6, -1, -0.2], fingers: [-0.6, 0, 0.8], palm: [0, 1, 0.2], curl: 0.05 } },
    { t: 1.15, r: { at: [-0.42, -0.14, 0.26] } }, { t: 1.7 } ] },
  { name: "Human_Play", label: "Spiller lut", loop: true, start: { hip: [0, -0.04, 0], hipRot: [0, 6, 0], spine: [6, 4, 0], head: [10, 16, 0],
    l: { at: [0.4, 0.02, 0.26], elbow: [0.5, -1, 0], fingers: [-0.6, 0.7, 0.2], palm: [-0.4, 0.1, -1], curl: 0.5 }, r: { at: [-0.06, -0.2, 0.26], elbow: [-1, -0.2, 0.1], fingers: [0.8, -0.5, 0.1], palm: [0, 0, -1], curl: 0.4 },
    lf: { at: [0.14, 0.086, 0.06], yaw: 14, pitch: 0, knee: [0.2, 0, 1] }, rf: { at: [-0.13, 0.086, -0.06], yaw: -16, pitch: 0, knee: [-0.2, 0, 1] } }, keys: [
    { t: 0 }, { t: 0.18, r: { at: [-0.05, -0.27, 0.25] } }, { t: 0.36, r: { at: [-0.06, -0.19, 0.26] } }, { t: 0.54, spine: [5, 6, 3], l: { at: [0.36, 0.0, 0.27] }, r: { at: [-0.05, -0.27, 0.25] } },
    { t: 0.72, r: { at: [-0.06, -0.19, 0.26] } }, { t: 0.9, l: { at: [0.42, 0.03, 0.25] }, r: { at: [-0.05, -0.27, 0.25] } }, { t: 1.08, spine: [6, 4, -2], r: { at: [-0.06, -0.19, 0.26] } }, { t: 1.44 } ] },
  { name: "Human_Dance", label: "Danser", loop: true, start: STAND, keys: [
    { t: 0, hip: [0, -0.06, 0], l: { at: [0.34, 0.24, 0.16], elbow: [1, -0.6, 0], fingers: [0.2, 1, 0], palm: [-0.4, 0, 1], curl: 0.3 }, r: { at: [-0.3, -0.24, 0.12], elbow: [-1, 0, -0.6], fingers: [0.6, -0.6, 0.2], palm: [0.6, 0, -1], curl: 0.4 } },
    { t: 0.3, hip: [0.1, -0.01, 0], hipRot: [0, 10, 4], spine: [0, -8, -6], rf: { at: [-0.02, 0.24, 0.16], pitch: 14 } },
    { t: 0.6, hip: [0, -0.07, 0], hipRot: [0, 0, 0], spine: [2, 0, 0], rf: { at: [-0.13, 0.086, 0.02], pitch: 0 }, l: { at: [0.3, -0.24, 0.12], elbow: [1, 0, -0.6], fingers: [-0.6, -0.6, 0.2], palm: [-0.6, 0, -1] }, r: { at: [-0.34, 0.24, 0.16], elbow: [-1, -0.6, 0], fingers: [-0.2, 1, 0], palm: [0.4, 0, 1] } },
    { t: 0.9, hip: [-0.1, -0.01, 0], hipRot: [0, -10, -4], spine: [0, 8, 6], lf: { at: [0.02, 0.24, 0.16], pitch: 14 } },
    { t: 1.2 } ] },
  { name: "Human_RingDance", label: "Danser i ring", loop: true, start: RING, keys: ringDance() },
];

/** Et skridt rundt om egen akse: fødderne følger kroppen, og våbnet holdes strakt ud til siden. */
const whirl = (): Key[] => {
  const T = 0.62, n = 16, base = { l: [0.17, 0.06], r: [-0.17, -0.1] } as const;
  const foot = (side: "l" | "r", deg: number, lift: number): Partial<Leg> => {
    const a = (deg * Math.PI) / 180, [x, z] = base[side], at = (px: number, pz: number): [number, number] => [px * Math.cos(a) + pz * Math.sin(a), -px * Math.sin(a) + pz * Math.cos(a)];
    const [fx, fz] = at(x, z), [kx, kz] = at(side === "l" ? 0.25 : -0.25, 1);
    return { at: [fx, 0.09 + lift, fz], yaw: deg + (side === "l" ? 10 : -20), pitch: lift * 120, roll: 0, knee: [kx, 0, kz] };
  };
  const spin = Array.from({ length: n + 1 }, (_, i): Key => {
    const u = i / n, e = u * u * (3 - 2 * u), deg = -55 + 415 * e;
    return {
      t: 0.2 + u * T, ease: "lin", hip: [0, -0.16 + 0.05 * Math.sin(u * Math.PI), 0], hipRot: [6, deg, 0], spine: [10, 24, 0], head: [-6, 10, 0],
      r: { at: [-0.58, -0.08, 0.2], elbow: [-0.4, -1, -0.4], ...hold([-0.9, 0.05, 0.35], [0.35, 0, 0.93]), curl: 1 },
      l: { at: [0.3, -0.06, 0.24], elbow: [1, -0.6, -0.2], curl: 1 },
      lf: foot("l", deg * 0.98, 0.07 * Math.max(0, Math.sin(u * Math.PI * 4))), rf: foot("r", deg * 0.98, 0.07 * Math.max(0, -Math.sin(u * Math.PI * 4))),
    };
  });
  const end = foot("l", 360, 0), endR = foot("r", 360, 0);
  return [
    { t: 0 },
    { t: 0.17, ease: "out", hip: [0, -0.16, 0], hipRot: [6, -52, 0], spine: [12, -30, 0], head: [-4, 60, 0], r: { at: [-0.42, -0.02, 0], elbow: [-0.6, -1, -0.6], ...hold([-0.6, 0.35, -0.7], [-0.7, 0, 0.7]) }, l: { at: [-0.02, -0.04, 0.32] }, lf: foot("l", -20, 0), rf: foot("r", -45, 0) },
    ...spin,
    { t: 1.02, ease: "out", hip: [0, -0.15, 0], hipRot: [8, 366, 0], spine: [16, 22, 0], head: [-8, -20, 0], r: { at: [-0.16, -0.2, 0.42], ...hold([0.5, -0.1, 0.85], [0.85, 0, -0.5]) }, lf: end, rf: endR },
    { t: 1.3, hip: [0, -0.09, -0.02], hipRot: [4, 338, 0], spine: [10, -14, 0], head: [-6, 34, 0], lf: end, rf: endR },
  ];
};
/** Bueskytten: højre arm holder buen strakt frem, brystet er drejet til venstre, og venstre hånd trækker strengen. */
const ARCHER: Part<Pose> = {
  hip: [0, -0.06, -0.02], hipRot: [2, 38, 0], spine: [2, 26, 0], head: [0, -62, 0],
  r: { at: [-0.56, 0.1, 0.36], elbow: [-0.4, -1, 0.2], ...hold([0.08, 1, 0.05], [-0.87, 0, 0.5]), curl: 1 },
  l: { at: [-0.32, 0.1, 0.32], elbow: [0.9, 0.2, -0.3], fingers: [-0.87, 0, 0.5], palm: [0.4, -0.5, 0.75], curl: 0.8 },
  lf: { at: [0.14, 0.09, -0.2], yaw: 62, pitch: 0, knee: [0.6, 0, 0.6] }, rf: { at: [-0.06, 0.09, 0.22], yaw: 10, pitch: 0, knee: [-0.1, 0, 1] },
};
/** Armbrøsten løftet i strakt arm, med venstre hånd under forskæftet. */
const BOLTER: Part<Pose> = {
  hip: [0, -0.07, 0], hipRot: [2, 24, 0], spine: [4, 14, 0], head: [2, -36, 0],
  r: { at: [-0.38, 0.12, 0.42], elbow: [-0.7, -1, 0], ...hold([0, 1, 0], [-0.6, 0, 0.8]), curl: 1 },
  l: { at: [-0.3, 0.02, 0.46], elbow: [0.7, -1, 0], fingers: [-0.9, 0.2, 0.4], palm: [-0.1, 1, 0.1], curl: 0.5 },
  lf: { at: [0.15, 0.09, -0.16], yaw: 45, pitch: 0, knee: [0.4, 0, 1] }, rf: { at: [-0.1, 0.09, 0.2], yaw: 4, pitch: 0, knee: [-0.15, 0, 1] },
};

/** Kampens egne bevægelser (6.149): det, det fælles bibliotek ikke har. Hvornår slaget falder, står i engine/strike.ts. */
export const COMBAT: ClipDef[] = [
  { name: "Human_Bow", label: "Skyder med bue", loop: false, start: ARCHER, keys: [
    { t: 0 },
    { t: 0.24, ease: "out", l: { at: [0.02, 0.17, 0.26], elbow: [1, 0.35, -0.5] }, spine: [0, 30, 0] },
    { t: 0.36, l: { at: [0.04, 0.17, 0.25] } },
    // Strengen slippes: hånden farer tilbage, og buen vipper frem.
    { t: 0.42, ease: "out", l: { at: [0.24, 0.17, 0.12], curl: 0.1 }, spine: [-2, 34, 0], r: { at: [-0.58, 0.12, 0.38], ...hold([-0.2, 0.95, 0.25], [-0.87, -0.1, 0.45]) } },
    { t: 0.62, l: { at: [0.25, 0.14, 0.1], curl: 0.15 } }, { t: 0.95 } ] },
  { name: "Human_Crossbow", label: "Skyder med armbrøst", loop: false, start: BOLTER, keys: [
    { t: 0 }, { t: 0.24, hip: [0, -0.08, 0.02], r: { at: [-0.39, 0.15, 0.44] }, l: { at: [-0.31, 0.05, 0.48] } }, { t: 0.32 },
    { t: 0.37, ease: "out", hip: [0, -0.07, -0.05], spine: [-3, 14, 0], r: { at: [-0.34, 0.24, 0.32], ...hold([0.03, 0.95, -0.25], [-0.58, 0.22, 0.75]) }, l: { at: [-0.27, 0.13, 0.37] } },
    { t: 0.55, hip: [0, -0.07, -0.01], spine: [3, 14, 0], r: { at: [-0.38, 0.12, 0.41], ...hold([0, 1, 0], [-0.6, 0, 0.8]) }, l: { at: [-0.3, 0.02, 0.45] } }, { t: 0.85 } ] },
  { name: "Human_Whirl", label: "Hvirvelhug", loop: false, keys: whirl() },
  { name: "Human_ShieldBash", label: "Skjoldslag", loop: false, keys: [
    { t: 0 },
    { t: 0.16, ease: "out", hip: [0, -0.16, -0.12], hipRot: [8, 22, 0], spine: [16, 18, 0], head: [-8, -34, 0], l: { at: [0.2, 0.0, 0.16], elbow: [1, -0.7, -0.4], fingers: [-0.8, 0.5, 0.3], palm: [-0.3, 0, -1] }, r: { at: [-0.3, -0.12, 0.1] } },
    // Skulderen og skjoldet stødes frem med hele kroppens vægt.
    { t: 0.28, ease: "in", hip: [0.02, -0.15, 0.2], hipRot: [14, -30, 0], spine: [16, -26, 0], head: [-14, 52, 0], l: { at: [0.02, 0.1, 0.52], elbow: [1, -0.4, 0.1], fingers: [-0.95, 0.3, 0.05], palm: [-0.05, 0, -1] }, r: { at: [-0.34, -0.16, -0.02] }, lf: { at: [0.15, 0.086, 0.4] }, rf: { at: [-0.15, 0.13, -0.24], pitch: 24 } },
    { t: 0.42, hip: [0.02, -0.14, 0.19] }, { t: 0.8 } ] },
  // Vakler (6.157): hovedet og brystet slås bagud, den ene fod må redde balancen, og våbenarmen hænger, til han samler sig.
  { name: "Human_Stagger", label: "Vakler", loop: false, keys: [
    { t: 0 },
    { t: 0.09, ease: "out", hip: [0.01, -0.1, -0.1], hipRot: [-10, -8, 4], spine: [-20, 10, 8], head: [-26, 24, 10], l: { at: [0.34, 0.12, 0.24], elbow: [1, -0.6, -0.2], fingers: [0.4, 0.8, 0.4], palm: [-0.4, -0.2, 0.9], curl: 0.2 }, r: { at: [-0.38, -0.06, 0.1], elbow: [-1, -0.4, -0.5] }, rf: { at: [-0.17, 0.17, -0.36], pitch: 12 } },
    { t: 0.24, ease: "out", hip: [-0.05, -0.2, -0.2], hipRot: [6, -4, -8], spine: [6, 14, -12], head: [12, 14, -12], l: { at: [0.42, 0.02, 0.12], fingers: [0.7, 0.5, 0.5], palm: [-0.2, -0.8, 0.5], curl: 0.15 }, r: { at: [-0.36, -0.34, 0.08], elbow: [-0.8, -0.2, -0.8] }, rf: { at: [-0.22, 0.09, -0.52], yaw: -45, pitch: 0 }, lf: { at: [0.14, 0.1, 0.16], pitch: 8 } },
    // Sejler til den anden side og griber sig til hovedet.
    { t: 0.48, hip: [0.05, -0.18, -0.17], hipRot: [12, -10, 7], spine: [24, -4, 9], head: [20, -6, 12], l: { at: [0.1, 0.2, 0.2], elbow: [1, -0.5, 0.1], fingers: [-0.5, 0.85, 0], palm: [-0.3, -0.2, -0.95], curl: 0.3 }, r: { at: [-0.3, -0.4, 0.12] } },
    { t: 0.68, hip: [0, -0.17, -0.13], hipRot: [10, -14, -3], spine: [22, -8, -4], head: [10, 12, -5], l: { at: [0.13, 0.14, 0.26], curl: 0.5 }, r: { at: [-0.26, -0.3, 0.18] } },
    { t: 1.0 } ] },
  { name: "Human_Leap", label: "Springhug", loop: false, keys: [
    { t: 0 },
    { t: 0.14, ease: "out", hip: [0, -0.26, -0.06], hipRot: [16, -14, 0], spine: [20, -12, 0], head: [-14, 24, 0], r: { at: [-0.3, -0.2, -0.06], ...hold([-0.3, 0.4, -0.85], [0, 0.9, 0.4]) }, l: { at: [0.28, -0.2, 0.06] } },
    { t: 0.32, ease: "out", hip: [0, 0.3, 0.12], hipRot: [-10, -12, 0], spine: [-12, -14, 0], head: [6, 22, 0], r: { at: [-0.2, 0.42, 0.06], elbow: [-1, 0.2, 0.3], ...hold([-0.1, 0.55, -0.83], [0, 0.83, 0.55]) }, l: { at: [0.08, 0.36, 0.2], elbow: [1, 0.1, 0.3] }, lf: { at: [0.14, 0.5, 0.2], pitch: 30, knee: [0.2, 0.2, 1] }, rf: { at: [-0.14, 0.36, -0.22], pitch: 50, knee: [-0.2, 0.1, 1] } },
    { t: 0.48, ease: "in", hip: [0, -0.24, 0.2], hipRot: [24, 0, 0], spine: [32, 2, 0], head: [-24, -2, 0], r: { at: [-0.08, -0.2, 0.5], elbow: [-1, -0.4, -0.2], ...hold([0, 0.15, 1], [0, -1, 0.15]) }, l: { at: [0.12, -0.22, 0.42], elbow: [1, -0.4, -0.2] }, lf: { at: [0.17, 0.086, 0.34], pitch: 0, knee: [0.25, 0, 1] }, rf: { at: [-0.17, 0.12, -0.12], pitch: 18, knee: [-0.3, 0, 1] } },
    { t: 0.66, hip: [0, -0.23, 0.18] }, { t: 1.05 } ] },
];

/** Hvor skaftet ligger i hånden (samme mål som GRIP i weapons.ts). */
const HAND = { side: 0.02, out: 0.085 };
const V = THREE.Vector3, Q = THREE.Quaternion;
const vec = (p: P3) => new V(...p);
const euler = (p: P3, k = 1) => new Q().setFromEuler(new THREE.Euler((p[0] * k * Math.PI) / 180, (p[1] * k * Math.PI) / 180, (-p[2] * k * Math.PI) / 180, "YXZ"));

/** Lægger ændringer oven i en stilling. */
function merge(a: Pose, b: Part<Pose>): Pose {
  const out = { ...a } as Record<string, unknown>;
  for (const [k, v] of Object.entries(b)) if (k !== "t" && k !== "ease") out[k] = Array.isArray(v) ? v : { ...(a as unknown as Record<string, object>)[k], ...(v as object) };
  return out as unknown as Pose;
}
const numbers = (p: Pose): number[] => Object.values(p).flatMap((v) => (Array.isArray(v) ? v : Object.values(v as object).flat())) as number[];
/** Samme rækkefølge af felter som i STANCE. */
function rebuild(n: number[]): Pose {
  let i = 0;
  const read = (like: unknown): unknown => (typeof like === "number" ? n[i++] : Array.isArray(like) ? like.map(() => n[i++]) : Object.fromEntries(Object.entries(like as object).map(([k, v]) => [k, read(v)])));
  return read(STANCE) as Pose;
}

/** Bygger klippene på skelettet i hvilestillingen. `fist` er fingrenes drejning i en knytnæve (fra Punch_Jab). */
export function makeClips(base: HumanBase, fist: Map<string, THREE.Quaternion>, defs: readonly ClipDef[] = [...MADE, ...WORK, ...COMBAT]): THREE.AnimationClip[] {
  const J = base.joints, id = (n: string) => base.id.get(n)!, len = (a: string, b: string) => base.at(a).distanceTo(base.at(b));
  const local = J.map((j) => (j.parent < 0 ? j.quat.clone() : J[j.parent]!.quat.clone().invert().multiply(j.quat)));
  const offset = J.map((j) => (j.parent < 0 ? j.pos.clone() : j.pos.clone().sub(J[j.parent]!.pos).applyQuaternion(J[j.parent]!.quat.clone().invert())));
  const FINGERS = J.map((j, i) => [j.name, i] as const).filter(([n]) => /^(index|middle|ring|pinky|thumb)/.test(n));
  const basis = (x: THREE.Vector3, y: THREE.Vector3) => { const z = x.clone().cross(y).normalize(); return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z)); };

  const solve = (p: Pose, twoHands?: number) => {
    let shaft: { at: THREE.Vector3; quat: THREE.Quaternion } | null = null;
    const quat = J.map((j) => j.quat.clone()), pos = J.map((j) => j.pos.clone());
    const child = (n: string) => { const i = id(n), par = J[i]!.parent; pos[i]!.copy(offset[i]!).applyQuaternion(quat[par]!).add(pos[par]!); return pos[i]!; };
    const hipQ = euler(p.hipRot);
    pos[id("pelvis")]!.add(vec(p.hip));
    quat[id("pelvis")]!.premultiply(hipQ);
    // Ryggen bøjer lige meget i hvert led.
    const acc = hipQ.clone();
    for (const [n, k] of [["spine_01", 0.3], ["spine_02", 0.35], ["spine_03", 0.35]] as const) { child(n); acc.multiply(euler(p.spine, k)); quat[id(n)]!.premultiply(acc); }
    const chest = acc.clone(), center = base.at("spine_03").clone().add(new V(0, 0.12, 0.02)).sub(base.at("spine_03")).applyQuaternion(chest).add(pos[id("spine_03")]!);
    const headQ = chest.clone();
    for (const n of ["neck_01", "Head"]) { child(n); headQ.multiply(euler(p.head, 0.5)); quat[id(n)]!.premultiply(headQ); }

    const limb = (a: string, b: string, c: string, target: THREE.Vector3, pole: THREE.Vector3) => {
      const from = child(a), l1 = len(a, b), l2 = len(b, c), d = target.clone().sub(from), dist = Math.min(d.length(), (l1 + l2) * 0.998);
      d.normalize();
      const cos = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), h = Math.sqrt(Math.max(0, 1 - cos * cos)) * l1;
      const side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
      const mid = from.clone().addScaledVector(d, cos * l1).addScaledVector(side, h), end = from.clone().addScaledVector(d, dist);
      const up = mid.clone().sub(from).normalize(), low = end.clone().sub(mid).normalize();
      // Leddets akse: fra yder- til inderstykke (samme fortegn som i hvilestillingen).
      const axis = d.clone().cross(side).normalize().negate();
      quat[id(a)]!.copy(basis(axis, up));
      quat[id(b)]!.copy(basis(axis, low));
      pos[id(b)]!.copy(mid);
      pos[id(c)]!.copy(end);
      return { axis, low };
    };
    for (const side of ["r", "l"] as const) {
      const a = p[side], sg = side === "l" ? 1 : -1;
      const wrist = vec(a.at).applyQuaternion(chest).add(center);
      // Venstre hånd følger skaftet i højre: samme greb fra den anden side, længere nede.
      const grip = side === "l" ? shaft : null;
      if (grip) wrist.copy(grip.at).add(new V(-HAND.side, -HAND.out, -twoHands!).applyQuaternion(grip.quat));
      // Kravebenet løfter sig lidt, når armen gør.
      const cl = `clavicle_${side}`;
      child(cl);
      const raise = Math.max(0, a.at[1] - 0.1) * 0.9;
      quat[id(cl)]!.premultiply(chest.clone().multiply(new Q().setFromEuler(new THREE.Euler(0, -sg * Math.max(0, a.at[2] - 0.3) * 0.7, sg * raise))));
      const arm = limb(`upperarm_${side}`, `lowerarm_${side}`, `hand_${side}`, wrist, vec(a.elbow).applyQuaternion(chest));
      const fingers = vec(a.fingers).applyQuaternion(chest).normalize(), palm = vec(a.palm).applyQuaternion(chest);
      const x = palm.addScaledVector(fingers, -palm.dot(fingers)).normalize().multiplyScalar(sg);
      if (grip) { x.set(1, 0, 0).applyQuaternion(grip.quat); fingers.set(0, 1, 0).applyQuaternion(grip.quat); }
      quat[id(`hand_${side}`)]!.copy(basis(x, fingers));
      if (side === "r" && twoHands) { const q = quat[id("hand_r")]!.clone(); shaft = { quat: q, at: pos[id("hand_r")]!.clone().add(new V(-HAND.side, HAND.out, 0).applyQuaternion(q)) }; }
      // Underarmen tager halvdelen af håndens drejning.
      const xl = x.clone().addScaledVector(arm.low, -x.dot(arm.low)).normalize(), half = xl.add(arm.axis);
      if (half.lengthSq() > 0.1) quat[id(`lowerarm_${side}`)]!.copy(basis(half.normalize(), arm.low));

      const f = p[side === "l" ? "lf" : "rf"], ankle = vec(f.at);
      limb(`thigh_${side}`, `calf_${side}`, `foot_${side}`, ankle, vec(f.knee));
      const turn = new Q().setFromEuler(new THREE.Euler((f.pitch * Math.PI) / 180, (f.yaw * Math.PI) / 180, (-f.roll * Math.PI) / 180, "YXZ"));
      const fq = J[id(`foot_${side}`)]!.quat.clone().premultiply(turn);
      quat[id(`foot_${side}`)]!.copy(fq);
      // Tæerne bliver fladt på jorden, når hælen løftes.
      const flat = f.at[1] < 0.2 && f.pitch > 0 && Math.abs(f.roll) < 5 ? new Q().setFromEuler(new THREE.Euler(0, (f.yaw * Math.PI) / 180, 0)) : turn;
      quat[id(`ball_${side}`)]!.copy(J[id(`ball_${side}`)]!.quat).premultiply(flat);
    }
    const out = J.map((j, i) => (j.parent < 0 ? quat[i]!.clone() : quat[j.parent]!.clone().invert().multiply(quat[i]!)));
    for (const [n, i] of FINGERS) out[i]!.copy(local[i]!).slerp(fist.get(n) ?? local[i]!, Math.min(1.1, p[/_l$/.test(n) ? "l" : "r"].curl + (p[/_l$/.test(n) ? "l" : "r"].curl < 0.05 ? 0 : 0.08)));
    const root = J[id("pelvis")]!.parent;
    return { quat: out, pelvis: pos[id("pelvis")]!.clone().sub(J[root]!.pos).applyQuaternion(J[root]!.quat.clone().invert()) };
  };

  return defs.map((def) => {
    const first = merge(STANCE, def.start ?? {});
    let cur = first;
    const last = def.keys.length - 1;
    const keys = def.keys.map((k, i) => {
      // Sidste stilling er den første igen, medmindre klippet slutter et andet sted.
      cur = i === last && Object.keys(k).length === 1 ? merge(first, def.keys[0]!) : merge(cur, k);
      return { t: k.t, ease: k.ease ?? "io", n: numbers(cur) };
    });
    const dur = keys[last]!.t, frames = Math.round(dur * 30), times: number[] = [];
    const tracks = J.map(() => [] as number[]), hips: number[] = [];
    const EASE = { io: (x: number) => x * x * (3 - 2 * x), in: (x: number) => x ** 1.7, out: (x: number) => 1 - (1 - x) ** 2, lin: (x: number) => x };
    const prev = J.map(() => new Q());
    for (let f = 0; f <= frames; f++) {
      const t = (f / frames) * dur;
      const k = Math.max(0, keys.findLastIndex((q) => q.t <= t + 1e-6)), a = keys[k]!, b = keys[Math.min(last, k + 1)]!;
      const x = b.t > a.t ? EASE[b.ease]((t - a.t) / (b.t - a.t)) : 0;
      const r = solve(rebuild(a.n.map((v, i) => v + (b.n[i]! - v) * x)), def.twoHands);
      times.push(t);
      r.pelvis.toArray(hips, hips.length);
      r.quat.forEach((q, i) => { if (q.dot(prev[i]!) < 0) q.set(-q.x, -q.y, -q.z, -q.w); prev[i]!.copy(q); tracks[i]!.push(q.x, q.y, q.z, q.w); });
    }
    return new THREE.AnimationClip(def.name, dur, [
      new THREE.VectorKeyframeTrack("pelvis.position", times, hips),
      ...J.flatMap((j, i) => (j.name === "root" || /leaf/.test(j.name) ? [] : [new THREE.QuaternionKeyframeTrack(`${j.name}.quaternion`, times, tracks[i]!)])),
    ]);
  });
}

/** Sætter flere klip fra biblioteket sammen til ét (fx afsæt, luft og landing). */
export function chain(name: string, parts: Array<[clip: THREE.AnimationClip, from: number, to: number]>): THREE.AnimationClip {
  const tracks = new Map<string, { t: number[]; v: number[]; q: boolean }>();
  let start = 0;
  for (const [clip, from, to] of parts) {
    for (const tr of clip.tracks) {
      const size = tr.getValueSize(), o = tracks.get(tr.name) ?? { t: [], v: [], q: size === 4 };
      tracks.set(tr.name, o);
      const lerp = (tr as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
      for (let f = 0, n = Math.max(1, Math.round((to - from) * 30)); f < n; f++) {
        const t = from + ((to - from) * f) / n;
        o.t.push(start + t - from);
        o.v.push(...Array.from(lerp.evaluate(t) as ArrayLike<number>).slice(0, size));
      }
    }
    start += to - from;
  }
  return new THREE.AnimationClip(name, start, [...tracks].map(([n, o]) => (o.q ? new THREE.QuaternionKeyframeTrack(n, o.t, o.v) : new THREE.VectorKeyframeTrack(n, o.t, o.v))));
}

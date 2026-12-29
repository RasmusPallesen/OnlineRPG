/**
 * Kroppen: læser grundkroppen (public/models/realistic/humans) og former den
 * efter skyderne. Alt regnes i hvilestillingen (T-positur, +Y op, +Z frem,
 * meter), så udstyret bagefter kan bygges uden på den færdige krop.
 */
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Sex, Shape } from "./recipe";

const V = THREE.Vector3;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Blød klokke: 1 i midten, 0 ved radius. */
const bell = (d: number) => (Math.abs(d) >= 1 ? 0 : (1 - d * d) ** 2);
/** Klokke med fladt midterstykke, så det inderste flyttes stift. */
const plateau = (d: number, inner: number) => 1 - smooth(inner, 1, d);

export interface Part {
  name: string;
  pos: Float32Array;
  nor: Float32Array;
  uv: Float32Array;
  joints: Uint8Array;
  weights: Float32Array;
  index: Uint16Array | Uint32Array;
  material: THREE.MeshStandardMaterial;
}
export interface Joint {
  name: string;
  parent: number;
  /** Hvilestillingens placering og drejning. */
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}
export interface Landmarks {
  eye: THREE.Vector3;
  noseTip: THREE.Vector3;
  noseRoot: THREE.Vector3;
  mouth: THREE.Vector3;
  chin: THREE.Vector3;
  jaw: THREE.Vector3;
  cheek: THREE.Vector3;
  ear: THREE.Vector3;
  brow: THREE.Vector3;
  skull: THREE.Vector3;
}

export class HumanBase {
  readonly joints: Joint[] = [];
  readonly id = new Map<string, number>();
  readonly parts = new Map<string, Part>();
  readonly body: Part;
  /** Kroppens punkter samlet på tværs af UV-sømme: punkt -> samlet punkt. */
  readonly weld: Uint32Array;
  /** Et af punkterne for hvert samlet punkt. */
  readonly rep: number[] = [];
  readonly tris: Uint32Array;
  /** Kroppen med udglattede muskler og dens normaler (pr. samlet punkt). */
  readonly soft: Float32Array;
  readonly softNor: Float32Array;
  readonly mark: Landmarks;

  constructor(gltf: GLTF, readonly sex: Sex) {
    gltf.scene.updateMatrixWorld(true);
    let skeleton: THREE.Skeleton | null = null;
    gltf.scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      skeleton ??= m.skeleton;
      const g = m.geometry;
      // Indlæseren gør navne entydige med et tal bagest.
      const name = m.name.replace(/_\d+$/, "");
      this.parts.set(name, {
        name, pos: g.attributes.position!.array as Float32Array, nor: g.attributes.normal!.array as Float32Array, uv: g.attributes.uv!.array as Float32Array,
        joints: g.attributes.skinIndex!.array as Uint8Array, weights: g.attributes.skinWeight!.array as Float32Array, index: g.index!.array as Uint16Array,
        material: m.material as THREE.MeshStandardMaterial,
      });
    });
    const bones = skeleton!.bones as THREE.Bone[];
    bones.forEach((b, i) => {
      const m = skeleton!.boneInverses[i]!.clone().invert();
      this.joints.push({ name: b.name, parent: bones.indexOf(b.parent as THREE.Bone), pos: new V().setFromMatrixPosition(m), quat: new THREE.Quaternion().setFromRotationMatrix(m) });
      this.id.set(b.name, i);
    });
    this.body = this.parts.get("Krop")!;
    // Saml punkterne.
    const { pos, index } = this.body;
    const n = pos.length / 3;
    const seen = new Map<string, number>();
    this.weld = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const key = `${Math.round(pos[i * 3]! * 2e4)},${Math.round(pos[i * 3 + 1]! * 2e4)},${Math.round(pos[i * 3 + 2]! * 2e4)}`;
      let w = seen.get(key);
      if (w === undefined) {
        w = this.rep.length;
        seen.set(key, w);
        this.rep.push(i);
      }
      this.weld[i] = w;
    }
    this.tris = Uint32Array.from(index, (i) => this.weld[i]!);
    this.soft = this.smoothMuscles();
    this.softNor = normalsOf(this.soft, this.tris);
    this.mark = this.findLandmarks();
  }

  at(name: string): THREE.Vector3 {
    return this.joints[this.id.get(name)!]!.pos;
  }
  weightOf(part: Part, i: number, test: (name: string) => boolean): number {
    let w = 0;
    for (let k = 0; k < 4; k++) if (test(this.joints[part.joints[i * 4 + k]!]!.name)) w += part.weights[i * 4 + k]!;
    return w;
  }

  /** Udglatter alt undtagen hoved, hænder og fødder. */
  private smoothMuscles(): Float32Array {
    const n = this.rep.length;
    const near: Set<number>[] = Array.from({ length: n }, () => new Set());
    for (let t = 0; t < this.tris.length; t += 3)
      for (let k = 0; k < 3; k++) {
        near[this.tris[t + k]!]!.add(this.tris[t + ((k + 1) % 3)]!);
        near[this.tris[t + k]!]!.add(this.tris[t + ((k + 2) % 3)]!);
      }
    const free = new Float32Array(n);
    let p = new Float32Array(n * 3);
    this.rep.forEach((v, i) => {
      p.set(this.body.pos.subarray(v * 3, v * 3 + 3), i * 3);
      const fixed = this.weightOf(this.body, v, (b) => /^(Head|hand|index|middle|ring|pinky|thumb|foot|ball)/.test(b)) + 0.5 * this.weightOf(this.body, v, (b) => b === "neck_01");
      free[i] = clamp(1 - fixed * 1.5);
    });
    const lists = near.map((s) => [...s]);
    for (let step = 0; step < 16; step++) {
      // Taubin: et skridt ind og et lidt større ud, så kroppen ikke skrumper.
      for (const k of [0.6, -0.55]) {
        const q = p.slice();
        for (let i = 0; i < n; i++) {
          const list = lists[i]!;
          if (!free[i] || !list.length) continue;
          for (let a = 0; a < 3; a++) {
            let sum = 0;
            for (const j of list) sum += p[j * 3 + a]!;
            q[i * 3 + a] = p[i * 3 + a]! + k * free[i]! * (sum / list.length - p[i * 3 + a]!);
          }
        }
        p = q;
      }
    }
    return p;
  }

  private findLandmarks(): Landmarks {
    const eyes = this.parts.get("Oejne")!.pos;
    const eye = new V();
    let c = 0;
    for (let i = 0; i < eyes.length; i += 3) if (eyes[i]! > 0) { eye.add(new V(eyes[i], eyes[i + 1], eyes[i + 2])); c++; }
    eye.divideScalar(c);
    // Forreste punkt på ansigtet ved (x, y).
    const front = (x: number, y: number) => {
      let z = -1;
      const p = this.body.pos;
      for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]! - x) < 0.011 && Math.abs(p[i + 1]! - y) < 0.011) z = Math.max(z, p[i + 2]!);
      return new V(x, y, z);
    };
    // Afstandene fra øjnene er målt på de to grundkroppe.
    const m = this.sex === "male";
    const y = eye.y;
    return {
      eye, noseTip: front(0, y - (m ? 0.043 : 0.041)), noseRoot: front(0, y + 0.004), mouth: front(0, y - (m ? 0.074 : 0.069)),
      chin: front(0, y - (m ? 0.108 : 0.103)), jaw: new V(0.058, y - (m ? 0.082 : 0.076), 0.01), cheek: front(0.05, y - 0.03), ear: new V(0.082, y + 0.002, -0.012), brow: front(eye.x, y + 0.02), skull: new V(0, y + 0.03, -0.01),
    };
  }
}

/** Normaler for et samlet mesh, vægtet efter trekanternes areal. */
export function normalsOf(p: ArrayLike<number>, tris: ArrayLike<number>): Float32Array {
  const n = new Float32Array(p.length);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t]! * 3, b = tris[t + 1]! * 3, c = tris[t + 2]! * 3;
    const ux = p[b]! - p[a]!, uy = p[b + 1]! - p[a + 1]!, uz = p[b + 2]! - p[a + 2]!;
    const vx = p[c]! - p[a]!, vy = p[c + 1]! - p[a + 1]!, vz = p[c + 2]! - p[a + 2]!;
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const i of [a, b, c]) { n[i]! += x; n[i + 1]! += y; n[i + 2]! += z; }
  }
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1;
    n[i]! /= l; n[i + 1]! /= l; n[i + 2]! /= l;
  }
  return n;
}

/** Den formede krop, som udstyret bygges uden på. */
export interface Shaped {
  base: HumanBase;
  joints: THREE.Vector3[];
  /** Pr. samlet punkt: oprindelig plads, formet krop, udglattet krop og normal. */
  o: Float32Array;
  p: Float32Array;
  q: Float32Array;
  n: Float32Array;
  scale: number;
  /** Former et vilkårligt punkt, der følger hovedet (hår, øjne). */
  head: (v: THREE.Vector3, detail: boolean) => THREE.Vector3;
}

export function shapeBody(base: HumanBase, s: Shape): Shaped {
  const g = (k: string) => s[k] ?? 0;
  const L = base.mark;
  const male = base.sex === "male";
  const muscle = g("muscle"), fat = Math.max(0, g("weight")), thin = Math.max(0, -g("weight"));

  // ------------------------------------------------ knoglernes nye pladser
  const legLen = 1 + 0.09 * g("legLength"), armLen = 1 + 0.09 * g("armLength");
  const hand = 1 + 0.14 * g("hands"), foot = 1 + 0.14 * g("feet"), head = 1 + 0.09 * g("headSize");
  const shoulder = 1 + 0.17 * g("shoulders"), chest = 1 + 0.12 * g("chest") + 0.03 * fat - 0.04 * thin;
  const waist = 1 + 0.13 * g("waist") + 0.06 * fat - 0.06 * thin, hips = 1 + 0.13 * g("hips") + 0.03 * fat - 0.04 * thin;
  const bulk = 0.12 * (muscle - 0.6);
  const arm = 1 + 0.17 * g("arms") + bulk * 1.4 + 0.07 * fat - 0.1 * thin, leg = 1 + 0.13 * g("legs") + bulk + 0.05 * fat - 0.09 * thin;
  const neck = 1 + 0.16 * g("neck") + bulk + 0.05 * fat - 0.05 * thin;
  const step = (name: string): [number, number, number] => {
    if (name === "pelvis") return [1, legLen, 1];
    if (/^thigh/.test(name)) return [hips, 1, 1];
    if (/^(calf|foot)/.test(name)) return [1, legLen, 1];
    if (/^ball/.test(name)) return [foot, foot, foot];
    if (/^clavicle/.test(name)) return [1, 1, 1];
    if (/^upperarm/.test(name)) return [shoulder, 1, 1];
    if (/^(lowerarm|hand)/.test(name)) return [armLen, 1, 1];
    if (/^(index|middle|ring|pinky|thumb)/.test(name)) return [hand, hand, hand];
    return [1, 1, 1];
  };
  const stretch = (name: string): [number, number, number] => {
    if (name === "pelvis") return [hips, 1, 1 + (hips - 1) * 0.7];
    if (/^thigh/.test(name)) return [leg * (1 + (hips - 1) * 0.4), legLen, leg];
    if (/^calf/.test(name)) return [1 + (leg - 1) * 0.8, legLen, 1 + (leg - 1) * 0.8];
    if (/^(foot|ball)/.test(name)) return [foot, foot, foot];
    if (name === "spine_01") return [waist, 1, 1 + (waist - 1) * 0.8];
    if (name === "spine_02") return [(waist + chest) / 2, 1, (waist + chest) / 2];
    if (name === "spine_03") return [chest, 1, chest];
    if (name === "neck_01") return [neck, 1, neck];
    if (name === "Head") return [head, head, head];
    if (/^clavicle/.test(name)) return [shoulder, 1 + bulk, 1 + (chest - 1) * 0.6];
    if (/^upperarm/.test(name)) return [armLen, arm, arm];
    if (/^lowerarm/.test(name)) return [armLen, 1 + (arm - 1) * 0.8, 1 + (arm - 1) * 0.8];
    if (/^(hand|index|middle|ring|pinky|thumb)/.test(name)) return [hand, hand, hand];
    return [1, 1, 1];
  };
  const joints: THREE.Vector3[] = [];
  const stretches = base.joints.map((j) => stretch(j.name));
  for (const j of base.joints) {
    const parent = j.parent >= 0 ? base.joints[j.parent]! : null;
    if (!parent) { joints.push(j.pos.clone()); continue; }
    const k = step(j.name);
    joints.push(new V((j.pos.x - parent.pos.x) * k[0], (j.pos.y - parent.pos.y) * k[1], (j.pos.z - parent.pos.z) * k[2]).add(joints[j.parent]!));
  }

  // ------------------------------------------------ ansigtet
  const tmp = new V();
  const face = (v: THREE.Vector3, detail: boolean) => {
    const side = v.x < 0 ? -1 : 1;
    v.x *= side;
    const o = tmp.copy(v);
    const field = (c: THREE.Vector3, rx: number, ry = rx, rz = rx) => bell(Math.hypot((o.x - c.x) / rx, (o.y - c.y) / ry, (o.z - c.z) / rz));
    // Bredde og kæbe er brede bevægelser, som håret følger.
    const below = 1 - smooth(L.jaw.y - 0.01, L.eye.y + 0.01, o.y);
    const frontal = smooth(-0.06, 0.02, o.z);
    const onHead = smooth(L.chin.y - 0.06, L.chin.y - 0.015, o.y);
    let wide = 1 + 0.09 * g("faceWidth");
    wide += below * frontal * (0.15 * g("jaw") + 0.035 * fat);
    v.x *= 1 + (wide - 1) * onHead;
    v.y += 0.014 * g("forehead") * smooth(L.eye.y + 0.02, L.eye.y + 0.1, o.y);
    if (!detail) { v.x *= side; return v; }

    // Hagen.
    const chinField = field(L.chin, 0.05, 0.04, 0.07);
    v.y -= 0.013 * g("chinLength") * (1 - smooth(L.chin.y + 0.005, L.mouth.y + 0.004, o.y)) * frontal * onHead;
    v.x *= 1 + 0.3 * g("chinWidth") * chinField;
    v.z += 0.011 * g("chinDepth") * chinField;
    // Kinder og kindben.
    const cheek = field(L.cheek, 0.032, 0.022, 0.04);
    v.x += 0.007 * g("cheekbones") * cheek;
    v.z += 0.005 * g("cheekbones") * cheek;
    const low = field(new V(0.043, (L.mouth.y + L.cheek.y) / 2, L.cheek.z - 0.012), 0.032, 0.034, 0.05);
    const full = 0.009 * g("cheeks") + 0.007 * fat - 0.005 * thin;
    v.x += full * low;
    v.z += full * 0.6 * low;
    // Næsen: alt måles fra dens midterlinje.
    const nose = bell(Math.abs(o.x) / 0.027) * smooth(L.noseTip.y - 0.018, L.noseTip.y - 0.006, o.y) * (1 - smooth(L.noseRoot.y - 0.006, L.noseRoot.y + 0.012, o.y)) * smooth(L.noseTip.z - 0.045, L.noseTip.z - 0.025, o.z);
    const down = 1 - smooth(L.noseTip.y, L.noseRoot.y, o.y);
    v.x *= 1 + 0.42 * g("noseWidth") * nose * (0.35 + 0.65 * down);
    v.z += 0.009 * g("noseDepth") * nose * (0.25 + 0.75 * down);
    v.y -= 0.009 * g("noseLength") * nose * down;
    v.z += 0.0065 * g("noseBridge") * nose * bell((o.y - (L.noseTip.y + L.noseRoot.y) / 2 - 0.004) / 0.026);
    v.y += 0.0075 * g("noseTip") * nose * field(L.noseTip, 0.03, 0.022, 0.03);
    // Munden.
    const mouth = field(L.mouth, 0.045, 0.026, 0.05);
    v.x *= 1 + 0.24 * g("mouthWidth") * mouth;
    v.y += 0.0065 * g("mouthHeight") * mouth;
    const lip = field(L.mouth, 0.03, 0.013, 0.03);
    v.y += (o.y - L.mouth.y) * 0.55 * g("lips") * lip;
    v.z += 0.0035 * g("lips") * lip;
    v.y += 0.006 * g("mouthCorners") * field(new V(0.026, L.mouth.y, L.mouth.z - 0.012), 0.017, 0.014, 0.03);
    // Øjnene flyttes og skaleres stift inderst, så øjeæblet passer til lågene.
    const dx = o.x - L.eye.x, dy = o.y - L.eye.y;
    const e = plateau(Math.hypot(dx / 0.03, dy / 0.024), 0.6) * smooth(L.eye.z - 0.05, L.eye.z - 0.02, o.z);
    const size = 0.17 * g("eyeSize"), tilt = 0.17 * g("eyeTilt");
    v.x += e * (dx * size - dy * tilt + 0.0045 * g("eyeDistance"));
    v.y += e * (dy * size + dx * tilt + 0.005 * g("eyeHeight"));
    // Brynene.
    const brow = plateau(Math.hypot((o.x - L.brow.x) / 0.045, (o.y - L.brow.y) / 0.022), 0.55) * frontal;
    v.y += brow * (0.007 * g("browHeight") + (L.brow.x - o.x) * 0.2 * g("browTilt"));
    // Ørerne.
    const ear = smooth(L.ear.x - 0.012, L.ear.x + 0.002, o.x) * plateau(Math.hypot((o.y - L.ear.y) / 0.05, (o.z - L.ear.z) / 0.05), 0.75);
    const es = 0.25 * g("earSize");
    v.y += ear * (o.y - L.ear.y) * es;
    v.z += ear * (o.z - L.ear.z) * es;
    v.x += ear * 0.012 * g("earOut") * (0.4 + smooth(L.ear.z + 0.01, L.ear.z - 0.03, o.z));
    const tip = ear * smooth(L.ear.y + 0.006, L.ear.y + 0.03, o.y) * g("earPoint");
    v.y += 0.034 * tip * tip;
    v.z -= 0.018 * tip * tip;
    v.x += 0.007 * tip;
    v.x *= side;
    return v;
  };

  // ------------------------------------------------ kroppen
  const pelvis = base.at("pelvis"), spine2 = base.at("spine_02"), spine3 = base.at("spine_03"), thigh = base.at("thigh_l"), calf = base.at("calf_l");
  const bustC = new V(male ? 0.085 : 0.075, male ? 1.36 : 1.292, male ? 0.13 : 0.12);
  /** Hvor meget fedt (og barm) skubber ud langs normalen. */
  const flesh = (o: THREE.Vector3, n: THREE.Vector3) => {
    const x = Math.abs(o.x);
    const front = Math.max(0, n.z), back = Math.max(0, -n.z);
    let d = 0;
    if (x < 0.32) {
      const belly = bell(Math.hypot(x / 0.2, (o.y - (pelvis.y + 0.11)) / 0.21));
      d += belly * (0.085 * front + 0.03) * fat - belly * front * 0.014 * thin;
      d += bell(Math.hypot(x / 0.2, (o.y - pelvis.y) / 0.16)) * back * 0.03 * fat;
      d += bell(Math.hypot((x - 0.09) / 0.12, (o.y - spine3.y - 0.03) / 0.12)) * front * 0.022 * fat;
      d += 0.012 * fat * bell((o.y - spine2.y) / 0.3);
    }
    if (o.y < thigh.y && o.y > calf.y) d += 0.016 * fat * bell((o.y - (thigh.y - 0.1)) / 0.3);
    return d;
  };
  const a = new V(), b = new V();
  /** Knoglernes strækninger blandet efter punktets vægte. */
  const settle = (v: THREE.Vector3, js: ArrayLike<number>, ws: ArrayLike<number>, i: number) => {
    b.set(0, 0, 0);
    let total = 0;
    for (let k = 0; k < 4; k++) {
      const w = ws[i * 4 + k]!;
      if (!w) continue;
      const j = js[i * 4 + k]!, r = base.joints[j]!.pos, t = joints[j]!, m = stretches[j]!;
      b.x += w * (t.x + (v.x - r.x) * m[0]);
      b.y += w * (t.y + (v.y - r.y) * m[1]);
      b.z += w * (t.z + (v.z - r.z) * m[2]);
      total += w;
    }
    return v.copy(b).divideScalar(total || 1);
  };
  const count = base.rep.length;
  const o = new Float32Array(count * 3), p = new Float32Array(count * 3), q = new Float32Array(count * 3);
  const nor = new V(), sv = new V();
  base.rep.forEach((v, i) => {
    a.fromArray(base.body.pos, v * 3).toArray(o, i * 3);
    sv.fromArray(base.soft, i * 3);
    nor.fromArray(base.softNor, i * 3);
    let push = 0;
    const headW = base.weightOf(base.body, v, (n) => n === "Head");
    if (headW < 0.6) push = flesh(a, nor) * (1 - headW);
    const bust = bell(Math.hypot((Math.abs(a.x) - bustC.x) / 0.085, (a.y - bustC.y) / 0.085, (a.z - bustC.z) / 0.1));
    const lift = bust * g("bust") * (male ? 0.012 : 0.026);
    const morph = (t: THREE.Vector3, out: Float32Array) => {
      if (a.y > L.chin.y - 0.07 && Math.abs(a.x) < 0.14) face(t, true);
      t.addScaledVector(nor, push);
      t.z += lift;
      t.y -= lift * 0.12;
      settle(t, base.body.joints, base.body.weights, v).toArray(out, i * 3);
    };
    // Muskler: mellem den udglattede og den fulde krop.
    morph(new V().copy(sv).lerp(a, muscle), p);
    morph(sv, q);
  });
  // Fødderne på jorden.
  let floor = Infinity, top = -Infinity;
  for (let i = 1; i < p.length; i += 3) { floor = Math.min(floor, p[i]!); top = Math.max(top, p[i]!); }
  for (const arr of [p, q]) for (let i = 1; i < arr.length; i += 3) arr[i]! -= floor;
  for (const j of joints) if (j !== joints[0]) j.y -= floor;
  const headId = base.id.get("Head")!, hr = base.joints[headId]!.pos, ht = joints[headId]!;
  return {
    base, joints, o, p, q, n: normalsOf(p, base.tris), scale: g("height") / (top - floor),
    head: (v, detail) => face(v, detail).sub(hr).multiplyScalar(head).add(ht),
  };
}

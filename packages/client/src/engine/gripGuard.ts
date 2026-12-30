/**
 * Holder det, en figur har i hænderne, ude af dens krop (6.150).
 *
 * De fælles animationer er lavet uden tanke på, hvor langt et våben er, eller hvor bredt et skjold er. Efter
 * hvert billedes animation måles genstanden derfor mod kroppen, og er den inde i den, drejes håndleddet eller
 * flyttes hånden (med skulder og albue), til den er fri. Rettelsen huskes og slippes blødt igen.
 *
 * Kroppen beskrives pr. knogle med afstanden fra knoglens akse til huden (eller rustningen) hele vejen rundt,
 * regnet ud af figurens egne trekanter. Den passer derfor til både en skeletkriger og en ridder i plade.
 */
import * as THREE from "three";

const SLICES = 10, SECTORS = 16, END = 0.04;
/** Så langt fra kroppen holdes genstanden (meter). */
const MARGIN = 0.012;
const FLEX = 0.035;
/** Vide ærmer er løst stof: armen regnes ikke for tykkere end det her (meter i hvilestillingen). */
const ARM = 0.075;
const MAX_TURN = 1.35, MAX_MOVE = 0.4;
/** Hvor hurtigt en rettelse slippes igen (pr. sekund). */
const RELEASE = 9;
const STEPS = 14;

const BODY = ["pelvis", "spine_01", "spine_02", "spine_03", "neck_01", "Head", "thigh_l", "thigh_r", "calf_l", "calf_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r"];
/** Knogler, hvis hud regnes med til en anden (de drejer næsten ikke i forhold til den). */
const JOINED: Record<string, string> = { clavicle_l: "spine_03", clavicle_r: "spine_03", pauldron_l: "upperarm_l", pauldron_r: "upperarm_r" };

const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), m0 = new THREE.Matrix4();
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();

/** Et skjold (og en bog) sidder uden på hånden og hælder væk fra underarmen, så armen ligger bag det. */
const STRAPPED = /shield|spellbook/;
const SHIELD_OUT = 0.028, BOOK_OUT = 0.055, SHIELD_LEAN = THREE.MathUtils.degToRad(12);
/** Armbrøstens skæfte ligger oven på underarmen. */
const CROSSBOW_UP = 0.045, CROSSBOW_LEAN = THREE.MathUtils.degToRad(8);
/** Buens streng går forbi underarmen i stedet for igennem den. */
const BOW_ROLL = THREE.MathUtils.degToRad(40);

/** Lægger en realistisk genstand rigtigt i hånden (i grebets rum); true, hvis den er spændt på underarmen. */
export function settleGrip(item: THREE.Object3D, name: string, slot: "mainHand" | "offHand"): boolean {
  const strapped = slot === "offHand" && STRAPPED.test(name);
  if (strapped) {
    item.position.z = /book/.test(name) ? BOOK_OUT : SHIELD_OUT;
    item.rotation.y = -SHIELD_LEAN;
  } else if (/crossbow/.test(name)) {
    item.position.y = CROSSBOW_UP;
    item.rotation.z = -CROSSBOW_LEAN;
  } else if (/bow/.test(name)) item.rotation.y = BOW_ROLL;
  return strapped;
}

/** Afstanden fra en knogles akse (+Y) til huden, i skiver langs aksen og sektorer rundt om den. */
export class Profile {
  private readonly r = new Float32Array(SLICES * SECTORS);
  max = 0;
  constructor(readonly from: number, readonly to: number) {}

  add(p: THREE.Vector3) {
    const s = Math.min(SLICES - 1, Math.max(0, Math.floor(((p.y - this.from) / (this.to - this.from)) * SLICES)));
    const a = Math.floor(((Math.atan2(p.z, p.x) / (2 * Math.PI) + 1) % 1) * SECTORS) % SECTORS, d = Math.hypot(p.x, p.z);
    if (d > this.r[s * SECTORS + a]!) this.r[s * SECTORS + a] = d;
    if (d > this.max) this.max = d;
  }

  limit(r: number) {
    for (let i = 0; i < this.r.length; i++) if (this.r[i]! > r) this.r[i] = r;
    this.max = Math.min(this.max, r);
  }

  /** Udfylder sektorer, ingen punkter faldt i, med naboernes gennemsnit. */
  close() {
    for (let s = 0; s < SLICES; s++) {
      const row = this.r.slice(s * SECTORS, (s + 1) * SECTORS);
      if (row.every((x) => x === 0)) continue;
      for (let a = 0; a < SECTORS; a++) {
        if (row[a]) continue;
        let l = 1, h = 1;
        while (!row[(a - l + SECTORS) % SECTORS]) l++;
        while (!row[(a + h) % SECTORS]) h++;
        this.r[s * SECTORS + a] = (row[(a - l + SECTORS) % SECTORS]! * h + row[(a + h) % SECTORS]! * l) / (l + h);
      }
    }
  }

  /** Hvor dybt punktet (i knoglens rum) ligger under huden; 0 eller mindre er udenfor. `pad` gør huden tykkere. */
  depth(p: THREE.Vector3, pad = 0): number {
    // Ud over enden rundes huden af, så et bøjet led ikke har et hul.
    const over = Math.max(this.from - p.y, p.y - this.to, 0);
    if (over >= END) return 0;
    const d = Math.hypot(p.x, p.z);
    if (d >= this.max + pad) return 0;
    const y = Math.min(SLICES - 1, Math.max(0, ((p.y - this.from) / (this.to - this.from)) * SLICES - 0.5)), s = Math.min(SLICES - 2, Math.floor(y)), fy = y - s;
    const x = ((Math.atan2(p.z, p.x) / (2 * Math.PI) + 1) % 1) * SECTORS - 0.5 + SECTORS, a = Math.floor(x), fx = x - a, r = this.r;
    const at = (row: number) => r[row * SECTORS + (a % SECTORS)]! * (1 - fx) + r[row * SECTORS + ((a + 1) % SECTORS)]! * fx;
    return (at(s) * (1 - fy) + at(s + 1) * fy) * Math.sqrt(1 - (over / END) ** 2) + pad - d;
  }
}

interface Part { bone: THREE.Object3D; profile: Profile; inverse: THREE.Matrix4; scale: number }

/** Kroppens profiler ud fra de skinnede trekanter i hvilestillingen. */
export function measureBody(model: THREE.Object3D, skip: (mesh: THREE.SkinnedMesh) => boolean = () => false): Part[] {
  const points = new Map<string, { bone: THREE.Object3D; p: number[] }>();
  model.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || !mesh.visible || skip(mesh)) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes, { bones, boneInverses } = mesh.skeleton;
    const by = new Map(bones.map((b, i) => [b.name, i]));
    const to = bones.map((b) => { const i = by.get(partOf(b.name)) ?? -1; return i >= 0 && BODY.includes(bones[i]!.name) ? { bone: bones[i]!, m: boneInverses[i]!.clone().multiply(mesh.bindMatrix) } : null; });
    // Kun punkter, der bruges (det, tøjet dækker, tegnes ikke).
    const used = new Set<number>(), ix = mesh.geometry.index;
    if (ix) for (let i = 0; i < ix.count; i++) used.add(ix.getX(i));
    else for (let i = 0; i < position!.count; i++) used.add(i);
    for (const i of used) {
      let k = 0;
      for (let q = 1; q < 4; q++) if (skinWeight!.getComponent(i, q) > skinWeight!.getComponent(i, k)) k = q;
      const t = to[skinIndex!.getComponent(i, k)];
      if (!t) continue;
      let list = points.get(t.bone.name);
      if (!list) points.set(t.bone.name, (list = { bone: t.bone, p: [] }));
      v0.fromBufferAttribute(position as THREE.BufferAttribute, i).applyMatrix4(t.m);
      list.p.push(v0.x, v0.y, v0.z);
    }
  });
  return [...points.values()].map(({ bone, p }) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < p.length; i += 3) { lo = Math.min(lo, p[i]!); hi = Math.max(hi, p[i]!); }
    const profile = new Profile(lo, Math.max(hi, lo + 1e-4));
    for (let i = 0; i < p.length; i += 3) profile.add(v0.fromArray(p, i));
    profile.close();
    if (/^(upper|lower)arm/.test(bone.name)) profile.limit(ARM);
    return { bone, profile, inverse: new THREE.Matrix4(), scale: 1 };
  });
}

const partOf = (bone: string) => JOINED[bone] ?? (/^(index|middle|ring|pinky|thumb)/.test(bone) ? `hand_${/_l(_|$)|_leaf_l/.test(bone) ? "l" : "r"}` : bone);

/** Punkter på en genstand, højst ét pr. `step` meter, i rummet for `frame`. */
export function samplePoints(item: THREE.Object3D, frame: THREE.Object3D, step: number): THREE.Vector3[] {
  frame.updateWorldMatrix(true, true);
  const inv = frame.matrixWorld.clone().invert(), cells = new Map<string, THREE.Vector3>(), t = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  item.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const pos = mesh.geometry.attributes.position as THREE.BufferAttribute, ix = mesh.geometry.index, to = inv.clone().multiply(mesh.matrixWorld);
    for (let i = 0, n = ix ? ix.count : pos.count; i < n; i += 3) {
      t.forEach((p, k) => p.fromBufferAttribute(pos, ix ? ix.getX(i + k) : i + k).applyMatrix4(to));
      const cut = Math.max(1, Math.ceil(Math.max(t[0]!.distanceTo(t[1]!), t[1]!.distanceTo(t[2]!), t[2]!.distanceTo(t[0]!)) / step));
      for (let a = 0; a <= cut; a++) for (let b = 0; a + b <= cut; b++) {
        const p = new THREE.Vector3().addScaledVector(t[0]!, a / cut).addScaledVector(t[1]!, b / cut).addScaledVector(t[2]!, 1 - (a + b) / cut);
        const key = `${Math.round(p.x / step)},${Math.round(p.y / step)},${Math.round(p.z / step)}`;
        if (!cells.has(key)) cells.set(key, p);
      }
    }
  });
  return [...cells.values()];
}

/** Sætter en knogles drejning i verden (forælderens matrix skal være ny). */
function setWorldQuaternion(bone: THREE.Object3D, world: THREE.Quaternion) {
  bone.parent!.getWorldQuaternion(q0).invert();
  bone.quaternion.copy(q0.multiply(world));
}

/** Flytter hånden `move` (verden) ved at bøje skulder og albue; albuen bliver i samme plan. */
export function moveHand(upper: THREE.Object3D, lower: THREE.Object3D, hand: THREE.Object3D, move: THREE.Vector3) {
  const S = v1.setFromMatrixPosition(upper.matrixWorld).clone(), E = v1.setFromMatrixPosition(lower.matrixWorld).clone(), H = v1.setFromMatrixPosition(hand.matrixWorld).clone();
  const a = S.distanceTo(E), b = E.distanceTo(H), dir = H.clone().add(move).sub(S);
  const d = Math.min((a + b) * 0.995, Math.max(Math.abs(a - b) * 1.05 + 0.02, dir.length()));
  dir.normalize();
  const cos = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d)));
  const upperDir = E.clone().sub(S), bend = upperDir.clone().addScaledVector(dir, -upperDir.dot(dir));
  if (bend.lengthSq() < 1e-8) return;
  bend.normalize();
  const elbow = S.clone().addScaledVector(dir, cos * a).addScaledVector(bend, Math.sqrt(1 - cos * cos) * a), wrist = S.clone().addScaledVector(dir, d);
  const lowQ = lower.getWorldQuaternion(new THREE.Quaternion()).premultiply(new THREE.Quaternion().setFromUnitVectors(H.clone().sub(E).normalize(), wrist.clone().sub(elbow).normalize()));
  setWorldQuaternion(upper, upper.getWorldQuaternion(new THREE.Quaternion()).premultiply(q1.setFromUnitVectors(upperDir.normalize(), elbow.clone().sub(S).normalize())));
  upper.updateWorldMatrix(false, false);
  setWorldQuaternion(lower, lowQ);
  lower.updateWorldMatrix(false, false);
  hand.updateWorldMatrix(false, false);
}

interface Held {
  points: THREE.Vector3[];
  upper: THREE.Object3D; lower: THREE.Object3D; hand: THREE.Object3D;
  against: Part[];
  /** Som `against`, men uden den anden arm. */
  core: Part[];
  strapped: boolean;
  side: "l" | "r";
  /** Rettelsen lige nu, i figurens eget rum. */
  turn: THREE.Quaternion; move: THREE.Vector3;
  /** Skulder, albue og hånd, som animationen satte dem. */
  pose: THREE.Quaternion[] | null;
}

export class GripGuard {
  private readonly held: Held[] = [];
  private readonly parts: Part[];
  /** Knoglen, genstanden sidst ramte. */
  private hit: THREE.Object3D | null = null;
  private worst = 0;

  constructor(private readonly root: THREE.Object3D, model: THREE.Object3D, items: Array<{ item: THREE.Object3D; side: "l" | "r"; strapped: boolean }>, skip?: (mesh: THREE.SkinnedMesh) => boolean) {
    this.parts = measureBody(model, skip);
    // Skjoldarmen først: våbnet viger for den, hvor den ender.
    for (const { item, side, strapped } of [...items].sort((a, b) => a.side.localeCompare(b.side))) {
      const [upper, lower, hand] = ["upperarm", "lowerarm", "hand"].map((n) => model.getObjectByName(`${n}_${side}`));
      if (!upper || !lower || !hand) continue;
      const points = samplePoints(item, hand, strapped ? 0.07 : 0.045).filter((p) => p.length() > 0.12);
      const against = this.parts.filter((p) => p.bone !== hand && !(strapped && p.bone === lower)), other = new RegExp(`(arm|hand)_${side === "l" ? "r" : "l"}$`);
      this.held.push({ points, upper, lower, hand, strapped, side, against, core: against.filter((p) => !other.test(p.bone.name)), turn: new THREE.Quaternion(), move: new THREE.Vector3(), pose: null });
    }
  }

  /** Kaldes før animationen: mixeren skriver ikke en knogle, hvis klip står stille, så rettelsen skal væk først. */
  release() {
    for (const h of this.held) {
      if (h.pose) [h.upper, h.lower, h.hand].forEach((b, i) => b.quaternion.copy(h.pose![i]!));
      h.pose = null;
    }
  }

  /** Kaldes, når animationen har sat knoglerne. */
  update(dt: number) {
    if (!this.held.length) return;
    this.root.updateMatrixWorld(true);
    for (const h of this.held) this.solve(h, Math.exp(-RELEASE * dt));
  }

  private solve(h: Held, keep: number) {
    h.pose = [h.upper, h.lower, h.hand].map((b) => b.quaternion.clone());
    const bones = [h.upper, h.lower, h.hand], first = { move: h.move.clone(), turn: h.turn.clone() };
    // Et skjold er spændt på underarmen: håndleddet er lige.
    if (h.strapped) {
      const q = h.hand.quaternion, n = Math.hypot(q.y, q.w);
      if (n > 1e-4) q.set(0, q.y / n, 0, q.w / n);
      h.hand.updateWorldMatrix(false, false);
    }
    const start = bones.map((b) => b.quaternion.clone());
    const put = (q: THREE.Quaternion[]) => bones.forEach((b, i) => { b.quaternion.copy(q[i]!); b.updateWorldMatrix(false, false); });
    // Kan den huskede rettelse ikke bruges, begyndes forfra. Er der stadig ingen plads, må den anden arm vige pladsen
    // i regnestykket: hellere et strejf af den end gennem kroppen.
    const tries: Array<[keep: number, parts: Part[]]> = [[keep, h.against], [0, h.against], [keep, h.core], [0, h.core]];
    let best: { left: number; q: THREE.Quaternion[]; move: THREE.Vector3; turn: THREE.Quaternion } | null = null;
    for (const [k, parts] of tries) {
      put(start);
      h.move.copy(first.move);
      h.turn.copy(first.turn);
      if (this.attempt(h, k, parts)) return;
      if (!best || this.worst < best.left) best = { left: this.worst, q: bones.map((b) => b.quaternion.clone()), move: h.move.clone(), turn: h.turn.clone() };
    }
    put(best!.q);
    h.move.copy(best!.move);
    h.turn.copy(best!.turn);
  }

  /** Skubber genstanden fri; false, hvis den stadig er inde i kroppen. */
  private attempt(h: Held, keep: number, parts: Part[]): boolean {
    const base = this.root.getWorldQuaternion(new THREE.Quaternion()), back = base.clone().invert(), size = h.hand.matrixWorld.getMaxScaleOnAxis();
    h.move.multiplyScalar(keep);
    h.turn.slerp(q1.identity(), 1 - keep);
    if (h.move.lengthSq() > 1e-8) this.shift(h, h.move.clone().applyQuaternion(base));
    if (Math.abs(h.turn.w) < 0.999999) this.rotate(h, base.clone().multiply(h.turn).multiply(back));

    const push = new THREE.Vector3(), at = new THREE.Vector3(), grip = new THREE.Vector3();
    for (let step = 0; step < STEPS; step++) {
      if (!this.deepest(h, parts, push, at, step === 0)) return true;
      const lever = at.sub(grip.setFromMatrixPosition(h.hand.matrixWorld)), long = lever.length();
      const turned = 2 * Math.acos(Math.min(1, Math.abs(h.turn.w)));
      const own = this.hit === h.upper || this.hit === h.lower;
      if (h.strapped) {
        // Kroppen er altid bag skjoldet, så det skubbes frem langs sin egen flade i stedet for skiftevis for bryst og ben.
        const front = v1.set(h.side === "l" ? -1 : 1, 0, 0).transformDirection(h.hand.matrixWorld), deep = push.length(), along = push.dot(front);
        push.copy(front).multiplyScalar(along > 0.3 * deep ? Math.min(2 * deep, (deep * deep) / along) : Math.max(deep, 0.06 * size));
      }
      const across = v0.copy(push).addScaledVector(lever, -push.dot(lever) / (long * long));
      if (!h.strapped && long > 0.14 * size && across.length() > (own ? 0.05 : 0.45) * push.length() && turned < MAX_TURN) {
        const turn = new THREE.Quaternion().setFromAxisAngle(v1.copy(lever).cross(push).normalize(), Math.min(own ? 0.2 : 0.5, (push.lengthSq() / across.length()) / long));
        this.rotate(h, turn);
        h.turn.premultiply(back.clone().multiply(turn).multiply(base)).normalize();
      } else {
        if (h.move.length() > MAX_MOVE * size) break;
        this.shift(h, push);
        h.move.add(v0.copy(push).applyQuaternion(back));
      }
    }
    return !this.deepest(h, parts, push, at, false);
  }

  private rotate(h: Held, world: THREE.Quaternion) {
    setWorldQuaternion(h.hand, h.hand.getWorldQuaternion(new THREE.Quaternion()).premultiply(world));
    h.hand.updateWorldMatrix(false, false);
  }

  /** Flytter hånden. Et våben beholder sin retning; et skjold følger underarmen. */
  private shift(h: Held, move: THREE.Vector3) {
    const q = h.hand.getWorldQuaternion(new THREE.Quaternion());
    moveHand(h.upper, h.lower, h.hand, move);
    if (!h.strapped) { setWorldQuaternion(h.hand, q); h.hand.updateWorldMatrix(false, false); }
  }

  /** Det punkt på genstanden, der ligger dybest i kroppen, og den korteste vej ud (verden). */
  private deepest(h: Held, parts: Part[], push: THREE.Vector3, at: THREE.Vector3, fresh: boolean): boolean {
    let worst = 0;
    for (const part of parts) {
      if (fresh || part.bone === h.upper || part.bone === h.lower) { part.inverse.copy(part.bone.matrixWorld).invert(); part.scale = part.bone.matrixWorld.getMaxScaleOnAxis(); }
      const { profile, scale } = part, margin = MARGIN / scale;
      // En bøjet arm er tykkere om albuen, end den er i hvile.
      const pad = part.bone === h.upper && !h.strapped ? FLEX / scale : 0;
      m0.multiplyMatrices(part.inverse, h.hand.matrixWorld);
      for (const p of h.points) {
        if (part.bone === h.lower && p.length() < 0.17) continue;
        const depth = profile.depth(v0.copy(p).applyMatrix4(m0), pad);
        if (depth <= 0 || (depth + margin) * scale <= worst) continue;
        this.hit = part.bone;
        worst = (depth + margin) * scale;
        at.copy(p).applyMatrix4(h.hand.matrixWorld);
        push.set(v0.x, 0, v0.z);
        if (push.lengthSq() < 1e-10) push.set(1, 0, 0);
        push.transformDirection(part.bone.matrixWorld).multiplyScalar(worst);
      }
    }
    this.worst = worst;
    return worst > MARGIN;
  }
}

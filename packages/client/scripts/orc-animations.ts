/**
 * Orkernes egne animationer til Quaternius-skelettet.
 *
 *   pnpm --filter @onlinerpg/client orc-animations
 *
 * De fælles klip (public/models/realistic/animations.glb) er lavet til en rank fægter med et sværd i én hånd.
 * Orkerne går krumbøjet og bærer tohåndsøkse, bue og stav, så de får deres egne klip, skrevet her som
 * nøglepositurer: hvor hænder, fødder, hofte, bryst og hoved er på et tidspunkt. Mellem nøglerne glides der
 * jævnt, og for hvert billede regnes arme og ben ud med IK. Derfor bliver fødderne på jorden, og begge hænder
 * på skaftet. Gang og løb tager fodarbejdet fra Walk_Loop og Jog_Fwd_Loop.
 *
 * Rum: figuren ser mod +Z, +Y er op og +X er figurens venstre side. Vinkler er i grader; positiv hældning er fremad,
 * positiv drejning er mod figurens venstre side.
 *
 * Skriver public/models/realistic/orc_animations.glb. Klippenes navne og brug står i src/engine/orcRig.ts.
 */
import path from "node:path";
import * as THREE from "three";
import { Document, NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { meshopt, resample } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const DIR = path.resolve(import.meta.dirname, "../public/models/realistic");
const FPS = 30;
const RAD = Math.PI / 180;
type V3 = [number, number, number];
const vec = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

// ---------------------------------------------------------------- skelettet

const source = await io.read(path.join(DIR, "animations.glb"));
const world = new THREE.Object3D();
const bones = new Map<string, THREE.Object3D>();
(function add(nodes: Node[], parent: THREE.Object3D) {
  for (const n of nodes) {
    const o = new THREE.Object3D();
    o.name = n.getName();
    o.position.fromArray(n.getTranslation());
    o.quaternion.fromArray(n.getRotation());
    o.scale.fromArray(n.getScale());
    parent.add(o);
    bones.set(o.name, o);
    add(n.listChildren(), o);
  }
})(source.getRoot().listScenes()[0]!.listChildren(), world);
const bone = (name: string) => bones.get(name)!;

/** Et fælles klip som en funktion, der stiller skelettet på et tidspunkt. */
function sampler(name: string): (t: number) => void {
  const clip = source.getRoot().listAnimations().find((a) => a.getName() === name);
  if (!clip) throw new Error(`Klippet ${name} findes ikke`);
  const channels = clip.listChannels().map((ch) => {
    const s = ch.getSampler()!;
    const turn = ch.getTargetPath() === "rotation";
    const times = Float32Array.from(s.getInput()!.getArray()!);
    const out = s.getOutput()!;
    const size = turn ? 4 : 3;
    const values = new Float32Array(times.length * size);
    // getElement regner komprimerede tal om til rigtige.
    for (let i = 0; i < times.length; i++) values.set(out.getElement(i, []), i * size);
    const track = turn ? new THREE.QuaternionKeyframeTrack("b.quaternion", times, values) : new THREE.VectorKeyframeTrack("b.position", times, values);
    const interpolant = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
    return { o: bone(ch.getTargetNode()!.getName()), turn, interpolant };
  });
  return (t) => {
    for (const c of channels) {
      const v = c.interpolant.evaluate(t) as ArrayLike<number>;
      if (c.turn) c.o.quaternion.fromArray(v as number[]);
      else c.o.position.fromArray(v as number[]);
    }
    world.updateMatrixWorld(true);
  };
}

const pos = (o: THREE.Object3D) => new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
const rot = (o: THREE.Object3D) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().extractRotation(o.matrixWorld));
const axis = (o: THREE.Object3D, i: number) => new THREE.Vector3().setFromMatrixColumn(o.matrixWorld, i).normalize();
/** Drejer en knogle, så den vender som `q` i verden (og opdaterer alt under den). */
function setRot(o: THREE.Object3D, q: THREE.Quaternion) {
  o.quaternion.copy(rot(o.parent!).invert().multiply(q)).normalize();
  o.updateMatrixWorld(true);
}
const turn = (axisV: THREE.Vector3, rad: number) => new THREE.Quaternion().setFromAxisAngle(axisV, rad);
/** Hældning (frem), drejning (mod venstre) og krængning (mod højre side) i grader. */
const euler = ([pitch, yaw, roll]: readonly number[]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch! * RAD, yaw! * RAD, roll! * RAD, "YXZ"));

/** Leddets hængsel (albue, knæ): aksen i overarmens/lårets rum, og underdelens drejning, når leddet er strakt. */
interface Hinge { axis: THREE.Vector3; straight: THREE.Quaternion }
function hinge(upper: string, lower: string): Hinge {
  const sum = new THREE.Vector3();
  const u = bone(upper), l = bone(lower);
  for (const clip of ["Jog_Fwd_Loop", "Sword_Idle", "Walk_Loop", "Punch_Jab"]) {
    const sample = sampler(clip);
    for (let i = 0; i < 12; i++) {
      sample((i / 12) * 0.8);
      sum.add(axis(u, 1).cross(axis(l, 1)).applyQuaternion(rot(u).invert()));
    }
  }
  const a = sum.normalize();
  sampler("Idle_Loop")(0);
  // Læg underdelen i forlængelse af overdelen, og behold den lille naturlige vridning.
  const straight = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0).applyQuaternion(l.quaternion), new THREE.Vector3(0, 1, 0)).multiply(l.quaternion);
  return { axis: a, straight };
}
const HINGES = {
  arm_l: hinge("upperarm_l", "lowerarm_l"),
  arm_r: hinge("upperarm_r", "lowerarm_r"),
  leg_l: hinge("thigh_l", "calf_l"),
  leg_r: hinge("thigh_r", "calf_r"),
};

/** Hviledrejninger, hver positur begynder fra. */
sampler("Idle_Loop")(0);
const REST = new Map([...bones].map(([k, o]) => [k, o.quaternion.clone()] as const));
const FINGERS = [...bones.keys()].filter((b) => /^(index|middle|pinky|ring|thumb)_/.test(b));
const fingerPose = (side: "l" | "r") => new Map(FINGERS.filter((b) => b.endsWith(`_${side}`)).map((b) => [b, bone(b).quaternion.clone()] as const));
const relaxed = { l: fingerPose("l"), r: fingerPose("r") };
sampler("Spell_Simple_Shoot")(0.2);
const openLeft = fingerPose("l");
sampler("Sword_Idle")(0);
const fistRight = fingerPose("r");
// Hænderne er hinandens spejlbilleder i knoglens X.
const fistLeft = new Map([...fistRight].map(([b, q]) => [b.replace(/_r$/, "_l"), new THREE.Quaternion(q.x, -q.y, -q.z, q.w)] as const));

/** Foden fladt på jorden, tæerne lige frem: foden og tåballen i verden. */
const FOOT = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec([1, 0, 0]), vec([0, -0.511, 0.8596]), vec([0, -0.8596, -0.511])));
const BALL = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(vec([-1, 0, 0]), vec([0, 0, 1]), vec([0, 1, 0])));
const BALL_Y = -0.008;

// ---------------------------------------------------------------- positurer

/** En positur. Afstande i meter, vinkler i grader. */
interface Pose {
  /** Hoftens plads, og hofte, bryst og hoved som [hældning, drejning, krængning]; hovedet er lige ud ved 0. */
  pelvis: V3; hip: V3; chest: V3; head: V3;
  /** Skuldrene: [op, frem]. */
  shoulderR: [number, number]; shoulderL: [number, number];
  /** Højre hånds greb om våbnet, og retningen våbnets top peger. */
  grip: V3; haft: V3;
  /** Hvor æggen (og knoerne) trækkes hen; længden er vægten mod underarmens retning. */
  edge: V3;
  /** Hvor albuerne peger hen. */
  elbowR: V3; elbowL: V3;
  /** Venstre hånd: hvor meget den holder om våbnet (0-1), og hvor på skaftet (meter fra højre hånd). */
  hold: number; along: number;
  /** Venstre hånd, når den er fri: plads, tommelfingerens retning, og håndleddet bøjet bagover. */
  handL: V3; thumbL: V3; wristL: number;
  /** Venstre hånds fingre: -1 spredt, 0 afslappet, 1 knyttet. */
  fistL: number;
  /** Fødderne (tåballen): [x, z, drejning udad, løft, hælløft i grader]. */
  footL: [number, number, number, number, number]; footR: [number, number, number, number, number];
}
type Partially = { [K in keyof Pose]?: Pose[K] };

interface Weapon {
  /** Stavens top vippes så mange grader i hånden (staffTilt i src/engine/orcRig.ts). */
  tilt: number;
  /** Venstre hånd på buens streng i stedet for på skaftet. */
  bow?: boolean;
}

const GRIP_R = vec([-0.02, 0.085, 0]);
const GRIP_L = vec([0.02, 0.085, 0]);
/** Fingerspidserne om pilens nok, i håndens rum. */
const PINCH_L = vec([0.03, 0.115, 0.01]);

/** Største fejl i et klip: hvor langt en hånd er fra sit mål, og hvor meget håndleddet knækker. */
const worst = { reachR: 0, reachL: 0, foot: 0, wristR: 0, wristL: 0 };
const when: Partial<Record<keyof typeof worst, number>> = {};
let now = 0;
function note(k: keyof typeof worst, v: number) {
  if (v > worst[k]) [worst[k], when[k]] = [v, now];
}

/** To led mod et mål: bøjer hængslet, retter lemmet mod målet, og drejer albuen eller knæet mod `pole`. */
function limb(upper: string, lower: string, end: string, h: Hinge, target: THREE.Vector3, pole: THREE.Vector3): number {
  const u = bone(upper), l = bone(lower), e = bone(end);
  const a = l.position.length(), b = e.position.length();
  const from = pos(u);
  const reach = target.distanceTo(from);
  const d = THREE.MathUtils.clamp(reach, Math.abs(a - b) + 0.02, (a + b) * 0.995);
  const bend = Math.PI - Math.acos(THREE.MathUtils.clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1));
  l.quaternion.copy(turn(h.axis, bend).multiply(h.straight));
  u.updateMatrixWorld(true);
  const dir = target.clone().sub(from).normalize();
  setRot(u, new THREE.Quaternion().setFromUnitVectors(pos(e).sub(from).normalize(), dir).multiply(rot(u)));
  const flat = (v: THREE.Vector3) => v.clone().addScaledVector(dir, -v.dot(dir)).normalize();
  const now = flat(pos(l).sub(from)), want = flat(pole);
  setRot(u, turn(dir, Math.atan2(now.clone().cross(want).dot(dir), now.dot(want))).multiply(rot(u)));
  return Math.max(0, reach - d);
}

/** Håndens drejning, når våbnet peger mod `haft`, og underarmen kommer fra `arm`: knoerne følger armen så godt, grebet tillader. */
function handOnHaft(haft: THREE.Vector3, arm: THREE.Vector3, tilt: number, edge: THREE.Vector3): THREE.Quaternion {
  // Ligger underarmen langs skaftet, er knoernes retning ubestemt: så afgør æggens retning den.
  const from = arm.clone().add(edge);
  const side = from.addScaledVector(haft, -from.dot(haft)).normalize();
  const c = Math.cos(tilt * RAD), s = Math.sin(tilt * RAD);
  const y = side.clone().multiplyScalar(c).addScaledVector(haft, -s);
  const z = haft.clone().multiplyScalar(c).addScaledVector(side, s);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
}

/** Lægger halvdelen af håndens vridning i underarmen, så håndleddet ikke snor sig som et bolsjepapir. */
function finishHand(side: "l" | "r", q: THREE.Quaternion) {
  const lower = bone(`lowerarm_${side}`), hand = bone(`hand_${side}`);
  setRot(hand, q);
  const twist = 2 * Math.atan2(hand.quaternion.y, hand.quaternion.w);
  const half = Math.atan2(Math.sin(twist), Math.cos(twist)) * 0.5;
  lower.quaternion.multiply(turn(new THREE.Vector3(0, 1, 0), half));
  lower.updateMatrixWorld(true);
  setRot(hand, q);
}

function applyPose(p: Pose, weapon: Weapon) {
  for (const [k, q] of REST) bone(k).quaternion.copy(q);
  const pelvis = bone("pelvis");
  world.updateMatrixWorld(true);
  pelvis.position.copy(pelvis.parent!.worldToLocal(vec(p.pelvis)));
  pelvis.updateMatrixWorld(true);

  // Ryggen: hofte og bryst er givet, hvirvlerne imellem deler bøjningen. Hovedet holdes for sig, så blikket er fremad.
  const hip = euler(p.hip), chest = euler(p.chest);
  const head = euler([p.head[0] + 15, p.head[1], p.head[2]]);
  setRot(pelvis, hip);
  setRot(bone("spine_01"), hip.clone().slerp(chest, 0.3));
  setRot(bone("spine_02"), hip.clone().slerp(chest, 0.65));
  setRot(bone("spine_03"), chest);
  setRot(bone("neck_01"), chest.clone().slerp(head, 0.45));
  setRot(bone("Head"), head);

  for (const [side, s, [up, fwd]] of [["l", 1, p.shoulderL], ["r", -1, p.shoulderR]] as const) {
    const c = bone(`clavicle_${side}`);
    const local = turn(vec([0, 0, 1]), s * up * RAD).multiply(turn(vec([0, 1, 0]), -s * fwd * RAD));
    setRot(c, chest.clone().multiply(local).multiply(chest.clone().invert()).multiply(rot(c)));
  }

  // Højre hånd om våbnet. Håndens drejning afhænger af underarmen og omvendt, så de regnes ud et par gange.
  const edge = vec(p.edge);
  const grip = vec(p.grip), haft = vec(p.haft).normalize();
  let arm = grip.clone().sub(pos(bone("upperarm_r"))).normalize();
  let q = new THREE.Quaternion();
  let miss = 0;
  for (let i = 0; i < 8; i++) {
    q = handOnHaft(haft, arm, weapon.tilt, edge);
    miss = limb("upperarm_r", "lowerarm_r", "hand_r", HINGES.arm_r, grip.clone().sub(GRIP_R.clone().applyQuaternion(q)), vec(p.elbowR));
    arm = arm.lerp(axis(bone("lowerarm_r"), 1), 0.6).normalize();
  }
  finishHand("r", q);
  note("reachR", miss);
  note("wristR", axis(bone("lowerarm_r"), 1).angleTo(axis(bone("hand_r"), 1)) / RAD);

  // Venstre hånd: på skaftet (eller buens streng), fri, eller på vej imellem.
  const hr = bone("hand_r");
  const at = pos(hr).add(GRIP_R.clone().applyQuaternion(rot(hr)));
  if (weapon.bow) at.addScaledVector(axis(hr, 1), -0.25).addScaledVector(axis(hr, 2), 0.1);
  else at.addScaledVector(haft, p.along);
  const k = p.hold;
  const goal = vec(p.handL).lerp(at, k);
  // Venstre hånd kommer til skaftet fra den anden side.
  const mirrored = vec([-p.edge[0], p.edge[1], p.edge[2]]);
  const thumb = vec(p.thumbL).normalize().lerp(weapon.bow ? axis(hr, 2) : haft, k).normalize();
  const palm = weapon.bow ? PINCH_L : GRIP_L;
  arm = goal.clone().sub(pos(bone("upperarm_l"))).normalize();
  for (let i = 0; i < 8; i++) {
    q = handOnHaft(thumb, arm, 0, mirrored).multiply(turn(vec([0, 0, 1]), p.wristL * RAD * (1 - k)));
    miss = limb("upperarm_l", "lowerarm_l", "hand_l", HINGES.arm_l, goal.clone().sub(palm.clone().applyQuaternion(q)), vec(p.elbowL));
    arm = arm.lerp(axis(bone("lowerarm_l"), 1), 0.6).normalize();
  }
  finishHand("l", q);
  if (k > 0.95) {
    note("reachL", miss);
    note("wristL", axis(bone("lowerarm_l"), 1).angleTo(axis(bone("hand_l"), 1)) / RAD);
  }

  for (const [b, fist] of fistRight) bone(b).quaternion.copy(fist);
  const f = p.fistL + (1 - p.fistL) * k * (weapon.bow ? 0.75 : 1);
  for (const [b, rest] of relaxed.l) bone(b).quaternion.copy(rest).slerp((f < 0 ? openLeft : fistLeft).get(b)!, Math.min(1, Math.abs(f)));

  for (const [side, s, [x, z, out, lift, heel]] of [["l", 1, p.footL], ["r", -1, p.footR]] as const) {
    const yaw = turn(vec([0, 1, 0]), s * out * RAD);
    const foot = bone(`foot_${side}`), ball = bone(`ball_${side}`);
    const fq = yaw.clone().multiply(turn(vec([1, 0, 0]), heel * RAD)).multiply(FOOT);
    const ankle = vec([x, BALL_Y + lift, z]).sub(ball.position.clone().applyQuaternion(fq));
    // Knæet peger som tåen og lidt ud. Når hælen er løftet langt (knæler, ligger), peger det nedad.
    const knee = vec([s * 0.22, heel > 60 ? -0.8 : 0.1, 1]).applyQuaternion(yaw);
    note("foot", limb(`thigh_${side}`, `calf_${side}`, `foot_${side}`, HINGES[`leg_${side}`], ankle, knee));
    setRot(foot, fq);
    // Tæerne bliver flade, indtil foden er løftet eller strakt bagud.
    const flat = THREE.MathUtils.clamp(1 - lift / 0.08, 0, 1) * THREE.MathUtils.clamp((80 - heel) / 20, 0, 1);
    setRot(ball, yaw.clone().multiply(turn(vec([1, 0, 0]), heel * (1 - flat) * RAD)).multiply(BALL));
  }
}

// ---------------------------------------------------------------- nøgler til bevægelse

/** Monoton kubisk kurve: jævn, uden oversving, og stille ved yderpunkterne. */
function curve(ts: number[], ys: number[], t: number, loop: boolean): number {
  const n = ts.length;
  if (n === 1) return ys[0]!;
  const slope = (i: number) => (ys[i + 1]! - ys[i]!) / (ts[i + 1]! - ts[i]!);
  const tangent = (i: number) => {
    const edge = i === 0 || i === n - 1;
    if (edge && !loop) return 0;
    const a = slope(edge ? n - 2 : i - 1), b = slope(edge ? 0 : i);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  let i = 0;
  while (i < n - 2 && t > ts[i + 1]!) i++;
  const h = ts[i + 1]! - ts[i]!, x = THREE.MathUtils.clamp((t - ts[i]!) / h, 0, 1);
  const x2 = x * x, x3 = x2 * x;
  return (2 * x3 - 3 * x2 + 1) * ys[i]! + (x3 - 2 * x2 + x) * h * tangent(i) + (3 * x2 - 2 * x3) * ys[i + 1]! + (x3 - x2) * h * tangent(i + 1);
}

type Key = [time: number, pose: Partially];
/** Nøgler oven på en grundpositur: det, en nøgle ikke nævner, er som i grundposituren. */
function keyed(base: Pose, keys: Key[], loop = false): (t: number) => Pose {
  const ts = keys.map((k) => k[0]);
  const poses = keys.map((k) => ({ ...base, ...k[1] }));
  return (t) => {
    const out = {} as Record<string, unknown>;
    for (const name of Object.keys(base) as Array<keyof Pose>) {
      const v = base[name];
      out[name] = Array.isArray(v)
        ? v.map((_, i) => curve(ts, poses.map((p) => (p[name] as number[])[i]!), t, loop))
        : curve(ts, poses.map((p) => p[name] as number), t, loop);
    }
    return out as unknown as Pose;
  };
}
const plus = (a: readonly number[], b: readonly number[]) => a.map((v, i) => v + b[i]!) as V3;

interface Clip { name: string; duration: number; weapon: Weapon; frame: (t: number) => void }
const clips: Clip[] = [];
function clip(name: string, duration: number, weapon: Weapon, pose: (t: number) => Pose) {
  clips.push({ name, duration, weapon, frame: (t) => applyPose(pose(t), weapon) });
}

/** Gang og løb: fødderne fra et fælles klip, sat bredere og med lavere hofte; overkroppen fra `pose` (fasen 0-1, venstre fod forrest ved 0). */
function gait(name: string, from: string, weapon: Weapon, o: { drop: number; wide: number; bob?: number; stride?: number }, pose: (phase: number) => Pose) {
  const sample = sampler(from);
  const a = source.getRoot().listAnimations().find((x) => x.getName() === from)!;
  const duration = Math.max(...a.listChannels().map((c) => c.getSampler()!.getInput()!.getMax([])[0]!));
  clips.push({
    name, duration, weapon,
    frame: (t) => {
      sample(t);
      const legs = (["l", "r"] as const).map((side) => ({
        side, ankle: pos(bone(`foot_${side}`)), foot: rot(bone(`foot_${side}`)), ball: rot(bone(`ball_${side}`)),
        knee: pos(bone(`calf_${side}`)).sub(pos(bone(`thigh_${side}`)).lerp(pos(bone(`foot_${side}`)), 0.5)),
      }));
      const hipAt = pos(bone("pelvis"));
      const p = pose(t / duration);
      const move: V3 = [hipAt.x, (hipAt.y - 0.9) * (o.bob ?? 1), 0];
      applyPose({ ...p, pelvis: plus([0, 0.9 - o.drop, hipAt.z], plus(move, p.pelvis)), grip: plus(p.grip, move), handL: plus(p.handL, move) }, weapon);
      for (const { side, ankle, foot, ball, knee } of legs) {
        const s = side === "l" ? 1 : -1;
        const out = turn(vec([0, 1, 0]), s * 10 * RAD);
        const target = ankle.add(vec([s * o.wide, 0, 0]));
        target.z *= o.stride ?? 1;
        note("foot", limb(`thigh_${side}`, `calf_${side}`, `foot_${side}`, HINGES[`leg_${side}`], target, knee.normalize().add(vec([s * 0.3, 0, 0.6]))));
        setRot(bone(`foot_${side}`), out.clone().multiply(foot));
        setRot(bone(`ball_${side}`), out.clone().multiply(ball));
      }
    },
  });
}
const wave = (phase: number, amount: number, shift = 0) => amount * Math.cos((phase + shift) * Math.PI * 2);

/** Ramt: et ryk bagud fra grundposituren og tilbage. Våbnet følger brystet. */
function flinch(name: string, weapon: Weapon, base: Pose) {
  clip(name, 0.55, weapon, keyed(base, [
    [0, {}],
    [0.09, {
      pelvis: plus(base.pelvis, [0, -0.02, -0.05]), chest: plus(base.chest, [-20, -16, 5]), head: plus(base.head, [-16, 10, -8]),
      grip: plus(base.grip, [-0.03, 0.06, -0.07]), handL: plus(base.handL, [0.05, 0.08, -0.05]), shoulderL: [18, 0], shoulderR: [18, 0],
    }],
    [0.22, { pelvis: plus(base.pelvis, [0, -0.05, -0.03]), chest: plus(base.chest, [6, -8, 2]), head: plus(base.head, [10, 4, 0]), grip: plus(base.grip, [0, -0.02, -0.02]) }],
    [0.55, {}],
  ]));
}

/** Vakler (6.157): slås bagud, træder tilbage, svajer med hængende våben og samler sig igen. */
function stagger(name: string, weapon: Weapon, base: Pose) {
  const [px, py, pz] = base.pelvis, [lx, lz, lo] = base.footL, [rx, rz, ro] = base.footR;
  const slack = { hold: 0, thumbL: [0, 1, 0.2] as V3, elbowL: [1, -0.4, -0.4] as V3, elbowR: [-1, -0.3, -0.5] as V3 };
  clip(name, 1, weapon, keyed(base, [
    [0, {}],
    [0.1, {
      ...slack, pelvis: [px, py + 0.01, pz - 0.09], hip: [-6, -6, 3], chest: [-10, -18, 8], head: [-24, 12, -10], fistL: -0.7, shoulderR: [16, 0], shoulderL: [18, 0],
      grip: [-0.42, 1.0, 0.14], haft: [-0.4, 0.55, 0.7], handL: [0.44, 1.24, 0.24], footR: [rx, rz - 0.08, ro, 0.06, 8],
    }],
    [0.26, {
      ...slack, pelvis: [px - 0.06, py - 0.1, pz - 0.16], hip: [8, -4, -7], chest: [16, -4, -13], head: [14, 14, -14], fistL: -0.8,
      grip: [-0.4, 0.86, 0.12], haft: [-0.45, -0.1, 0.88], handL: [0.52, 1.06, 0.14], footR: [rx - 0.03, rz - 0.22, ro + 6, 0, 0], footL: [lx, lz - 0.04, lo, 0, 8],
    }],
    [0.5, {
      ...slack, pelvis: [px + 0.06, py - 0.08, pz - 0.12], hip: [14, -8, 7], chest: [36, 6, 9], head: [24, -8, 14], fistL: -0.3,
      grip: [-0.42, 0.64, 0.2], haft: [-0.4, -0.2, 0.88], handL: [0.36, 0.92, 0.3], footR: [rx - 0.03, rz - 0.22, ro + 6, 0, 6], footL: [lx, lz - 0.04, lo, 0, 0],
    }],
    [0.7, {
      ...slack, pelvis: [px - 0.01, py - 0.07, pz - 0.07], hip: [12, -8, -3], chest: [34, -4, -4], head: [10, 8, -5], fistL: 0.2,
      grip: [-0.36, 0.78, 0.26], haft: [-0.5, 0.25, 0.75], handL: [0.36, 0.92, 0.3], footR: [rx - 0.01, rz - 0.12, ro, 0.03, 6],
    }],
    [1, {}],
  ]));
}

/** Død: vakler, synker på knæ og falder forover på ansigtet; våbnet falder med til højre. */
function death(name: string, weapon: Weapon, base: Pose) {
  clip(name, 2.1, weapon, keyed(base, [
    [0, {}],
    [0.22, {
      pelvis: [-0.02, base.pelvis[1] + 0.02, -0.12], hip: [-4, -8, 0], chest: [-14, -14, 6], head: [-26, -8, -10], hold: 0, fistL: -0.6,
      grip: [-0.44, 0.92, 0.12], haft: [-0.35, 0.55, 0.75], handL: [0.34, 1.22, 0.24], thumbL: [0, 1, 0.2], elbowL: [1, -0.4, -0.4], elbowR: [-1, -0.3, -0.4],
      footL: [0.17, 0.14, 12, 0, 0], footR: [-0.18, -0.2, 18, 0, 12],
    }],
    [0.62, {
      pelvis: [0, 0.66, -0.02], hip: [10, 0, 0], chest: [24, 6, -4], head: [22, 6, 6], hold: 0, fistL: 0,
      grip: [-0.44, 0.6, 0.2], haft: [-0.45, 0.1, 0.9], handL: [0.3, 0.72, 0.24], elbowL: [1, -0.1, -0.5], elbowR: [-1, 0, -0.4],
      footL: [0.17, -0.02, 10, 0, 30], footR: [-0.18, -0.2, 12, 0, 45],
    }],
    [0.92, {
      pelvis: [0, 0.5, 0.12], hip: [6, 0, 0], chest: [30, 4, -6], head: [34, 4, 8], hold: 0, fistL: 0,
      grip: [-0.46, 0.4, 0.36], haft: [-0.5, -0.05, 0.86], handL: [0.36, 0.52, 0.36], elbowL: [1, 0.1, -0.4], elbowR: [-1, 0.1, -0.3],
      footL: [0.18, -0.24, 6, 0.05, 78], footR: [-0.19, -0.27, 6, 0.05, 80],
    }],
    [1.32, {
      pelvis: [0, 0.27, 0.32], hip: [70, 0, 0], chest: [82, 0, -4], head: [64, 30, 0], hold: 0, fistL: 0,
      grip: [-0.56, 0.12, 0.72], haft: [-0.7, 0.0, 0.7], handL: [0.44, 0.1, 0.82], thumbL: [-0.7, 0, 0.7], elbowL: [1, 0.4, -0.2], elbowR: [-1, 0.4, -0.2],
      footL: [0.18, -0.5, 8, 0.06, 95], footR: [-0.2, -0.5, 10, 0.06, 95],
    }],
    [1.44, {
      pelvis: [0, 0.22, 0.34], hip: [84, 0, 0], chest: [86, 0, -4], head: [66, 52, 0], hold: 0, fistL: 0,
      grip: [-0.58, 0.09, 0.74], haft: [-0.7, 0.0, 0.7], handL: [0.45, 0.06, 0.84], thumbL: [-0.7, 0, 0.7], elbowL: [1, 0.3, -0.2], elbowR: [-1, 0.3, -0.2],
      footL: [0.18, -0.56, 10, 0.05, 98], footR: [-0.2, -0.56, 14, 0.05, 98],
    }],
    [1.58, {
      pelvis: [0, 0.235, 0.34], hip: [84, 0, 0], chest: [82, 0, -4], head: [64, 56, 0], hold: 0, fistL: 0,
      grip: [-0.58, 0.09, 0.74], haft: [-0.7, 0.0, 0.7], handL: [0.45, 0.06, 0.84], thumbL: [-0.7, 0, 0.7], elbowL: [1, 0.3, -0.2], elbowR: [-1, 0.3, -0.2],
      footL: [0.18, -0.57, 12, 0.05, 98], footR: [-0.2, -0.57, 16, 0.05, 98],
    }],
    [2.1, {
      pelvis: [0, 0.215, 0.34], hip: [86, 0, 0], chest: [87, 0, -4], head: [68, 60, 0], hold: 0, fistL: 0,
      grip: [-0.58, 0.08, 0.74], haft: [-0.7, 0.0, 0.7], handL: [0.45, 0.05, 0.84], thumbL: [-0.7, 0, 0.7], elbowL: [1, 0.3, -0.2], elbowR: [-1, 0.3, -0.2],
      footL: [0.18, -0.58, 14, 0.05, 98], footR: [-0.2, -0.58, 18, 0.05, 98],
    }],
  ]));
}

// ---------------------------------------------------------------- krigeren: tohåndsøkse

const AXE: Weapon = { tilt: 0 };
/** Bredt og tungt, øksen på skrå foran kroppen med hovedet ude til højre. */
const WARRIOR: Pose = {
  edge: [0, 0, 0.45],
  pelvis: [0, 0.84, -0.05], hip: [10, -12, 0], chest: [26, -14, 0], head: [2, 4, 0], shoulderR: [6, 12], shoulderL: [6, 18],
  grip: [-0.24, 0.98, 0.3], haft: [-0.66, 0.68, 0.3], elbowR: [-1, -0.5, -0.5], elbowL: [1, -0.5, -0.1],
  hold: 1, along: -0.27, handL: [0.42, 0.95, 0.2], thumbL: [0, 0.3, 1], wristL: 0, fistL: 0.7,
  footL: [0.21, 0.2, 14, 0, 0], footR: [-0.23, -0.14, 34, 0, 0],
};
clip("OrcWarrior_Idle", 4, AXE, keyed(WARRIOR, [
  [0, {}],
  [1, { pelvis: [0.012, 0.832, -0.05], chest: [23, -13, 0], head: [0, 6, 0], shoulderR: [10, 12], shoulderL: [10, 18], grip: [-0.24, 0.995, 0.295] }],
  [2, { pelvis: [0, 0.838, -0.045], chest: [27, -12, 0], head: [4, 14, 3], grip: [-0.24, 0.975, 0.305] }],
  [3, { pelvis: [-0.015, 0.83, -0.05], chest: [23, -15, 0], head: [0, -10, -2], shoulderR: [10, 12], shoulderL: [10, 18], grip: [-0.245, 0.993, 0.295] }],
  [4, {}],
], true));
gait("OrcWarrior_Walk", "Walk_Loop", AXE, { drop: 0.05, wide: 0.075, bob: 1.1 }, (f) => ({
  ...WARRIOR, pelvis: [0, 0, 0.0], hip: [12, wave(f, -7), wave(f, 4, 0.25)], chest: [27 + wave(f * 2, 1.5), -4 + wave(f, 9), wave(f, -4, 0.25)],
  head: [3, wave(f, -2), wave(f, 2, 0.25)],
  grip: [-0.22 + wave(f, 0.03), 0.97, 0.3 + wave(f, 0.03)], haft: [-0.68, 0.66, 0.3 + wave(f, 0.06)],
}));
gait("OrcWarrior_Run", "Jog_Fwd_Loop", AXE, { drop: 0.03, wide: 0.05, bob: 0.9 }, (f) => ({
  ...WARRIOR, pelvis: [0, 0, 0], hip: [20, wave(f, -10), 0], chest: [40, -6 + wave(f, 13), 0], head: [-2, wave(f, -2), 0],
  grip: [-0.22 + wave(f, 0.04), 1.0 + wave(f * 2, 0.02, 0.2), 0.36 + wave(f, 0.05)], haft: [-0.72, 0.66, 0.1 + wave(f, 0.1)],
}));
clip("OrcWarrior_Chop", 1.15, AXE, keyed(WARRIOR, [
  [0, {}],
  [0.16, {
    pelvis: [-0.02, 0.88, -0.1], hip: [0, -20, 0], chest: [-4, -26, 4], head: [2, 2, 0], shoulderR: [32, 10], shoulderL: [30, 26],
    grip: [-0.12, 1.66, 0.12], haft: [-0.2, 0.62, -0.78], elbowR: [-1, 0.2, 0.3], elbowL: [0.9, 0.1, 0.7], footR: [-0.23, -0.16, 34, 0, 6], footL: [0.2, 0.26, 10, 0.05, 0],
  }],
  [0.25, {
    pelvis: [0, 0.86, 0], hip: [12, 0, 0], chest: [22, 0, 0], head: [0, 0, 0], shoulderR: [24, 24], shoulderL: [22, 28],
    grip: [-0.03, 1.55, 0.5], haft: [-0.06, 0.9, 0.42], elbowR: [-1, -0.2, 0.1], elbowL: [1, -0.2, 0.3], footR: [-0.23, -0.16, 34, 0, 20], footL: [0.2, 0.34, 8, 0.02, 0],
  }],
  [0.34, {
    pelvis: [0.02, 0.74, 0.06], hip: [26, 12, 0], chest: [52, 14, 0], head: [6, 0, 0], shoulderR: [6, 30], shoulderL: [6, 26],
    grip: [0.0, 0.86, 0.64], haft: [0.02, -0.12, 0.98], elbowR: [-1, -0.2, -0.2], elbowL: [1, 0, -0.2], along: -0.26, footR: [-0.23, -0.16, 34, 0, 30], footL: [0.2, 0.36, 8, 0, 0],
  }],
  [0.44, {
    pelvis: [0.02, 0.7, 0.07], hip: [30, 14, 0], chest: [58, 16, 0], head: [2, 0, 0], shoulderR: [4, 30], shoulderL: [4, 24],
    grip: [0.03, 0.66, 0.58], haft: [0.05, -0.5, 0.86], elbowR: [-1, 0, -0.3], elbowL: [1, 0.1, -0.3], footR: [-0.23, -0.16, 34, 0, 32], footL: [0.2, 0.36, 8, 0, 0],
  }],
  [0.62, {
    pelvis: [0.02, 0.715, 0.06], hip: [28, 12, 0], chest: [54, 14, 0], head: [0, 2, 0], shoulderR: [6, 28], shoulderL: [6, 24],
    grip: [0.02, 0.69, 0.57], haft: [0.03, -0.42, 0.9], elbowR: [-1, 0, -0.3], elbowL: [1, 0.1, -0.3], footR: [-0.23, -0.16, 34, 0, 28], footL: [0.2, 0.36, 8, 0, 0],
  }],
  [1.15, {}],
]));
clip("OrcWarrior_Cleave", 1.15, AXE, keyed(WARRIOR, [
  [0, {}],
  [0.17, {
    pelvis: [-0.05, 0.82, -0.08], hip: [8, -34, 0], chest: [14, -62, 4], head: [2, -4, 0], shoulderR: [14, -8], shoulderL: [14, 30],
    grip: [-0.4, 1.2, 0.12], haft: [-0.42, 0.72, -0.55], edge: [-0.4, 0, 0.6], elbowR: [-0.8, 0, -1], elbowL: [0.3, -1, 0.4], footL: [0.2, 0.24, 6, 0.04, 0],
  }],
  [0.27, {
    pelvis: [0, 0.79, 0], hip: [14, -4, 0], chest: [30, -18, 0], head: [2, 0, 0], shoulderR: [8, 20], shoulderL: [8, 20],
    grip: [-0.24, 1.08, 0.46], haft: [-0.8, 0.12, 0.58], edge: [0.6, 0, 0.8], elbowR: [-1, -0.5, -0.5], elbowL: [0.7, -0.9, 0], footR: [-0.23, -0.14, 34, 0, 14], footL: [0.21, 0.3, 10, 0, 0],
  }],
  [0.36, {
    pelvis: [0.02, 0.77, 0.03], hip: [16, 20, 0], chest: [36, 30, 0], head: [2, -2, 0], shoulderR: [6, 32], shoulderL: [8, 0],
    grip: [0.02, 1.0, 0.46], haft: [0.25, 0.02, 0.96], edge: [1.2, 0, 0], elbowR: [-1, -0.1, 0], elbowL: [1, -0.3, -0.5], along: -0.25, footR: [-0.23, -0.14, 34, 0, 28], footL: [0.21, 0.3, 10, 0, 0],
  }],
  [0.48, {
    pelvis: [0.03, 0.78, 0.02], hip: [14, 32, 0], chest: [30, 54, 0], head: [2, 2, 0], shoulderR: [8, 32], shoulderL: [12, -10],
    grip: [0.28, 1.08, 0.38], haft: [0.74, 0.62, 0.12], edge: [0.6, -0.4, -0.4], elbowR: [-0.8, -0.6, 0.6], elbowL: [1, -0.2, -0.7], along: -0.23, footR: [-0.23, -0.14, 34, 0, 34], footL: [0.21, 0.3, 10, 0, 0],
  }],
  [0.6, {
    pelvis: [0.03, 0.785, 0.01], hip: [14, 32, 0], chest: [28, 55, 0], head: [2, 2, 0], shoulderR: [8, 32], shoulderL: [12, -10],
    grip: [0.29, 1.1, 0.36], haft: [0.66, 0.74, 0.02], edge: [0.6, -0.4, -0.4], elbowR: [-0.8, -0.6, 0.6], elbowL: [1, -0.2, -0.7], along: -0.23, footR: [-0.23, -0.14, 34, 0, 30], footL: [0.21, 0.3, 10, 0, 0],
  }],
  [0.86, { hip: [12, 6, 0], chest: [28, 12, 0], grip: [0.02, 1.0, 0.44], haft: [-0.1, 0.85, 0.5], elbowR: [-1, -0.4, 0], elbowL: [1, -0.4, -0.3], footR: [-0.23, -0.14, 34, 0, 8], footL: [0.21, 0.24, 12, 0, 0] }],
  [1.15, {}],
]));
clip("OrcWarrior_Block", 0.6, AXE, keyed(WARRIOR, [
  [0, {}],
  [0.09, {
    pelvis: [0, 0.78, -0.08], hip: [6, -6, 0], chest: [16, -4, 0], head: [8, 0, 0], shoulderR: [20, 20], shoulderL: [20, 20],
    grip: [-0.16, 1.4, 0.42], haft: [-0.96, 0.24, 0.1], elbowR: [-0.5, -1, 0.2], elbowL: [0.5, -1, 0.2], along: -0.34,
  }],
  [0.2, {
    pelvis: [0, 0.75, -0.12], hip: [4, -6, 0], chest: [10, -4, 0], head: [10, 0, 0], shoulderR: [20, 16], shoulderL: [20, 16],
    grip: [-0.16, 1.35, 0.36], haft: [-0.96, 0.24, 0.1], elbowR: [-0.5, -1, 0.2], elbowL: [0.5, -1, 0.2], along: -0.34,
  }],
  [0.6, {}],
]));
clip("OrcWarrior_Roar", 1.7, AXE, keyed(WARRIOR, [
  [0, {}],
  [0.3, { pelvis: [0, 0.76, -0.04], hip: [20, 0, 0], chest: [46, 0, 0], head: [16, 0, 0], grip: [-0.3, 0.84, 0.36], haft: [-0.8, 0.4, 0.4], hold: 0.2, handL: [0.36, 0.86, 0.32], fistL: 1 }],
  [0.62, {
    pelvis: [0, 0.88, 0], hip: [-6, 0, 0], chest: [-16, 0, 0], head: [-30, 0, 0], shoulderR: [30, -8], shoulderL: [16, -14], hold: 0,
    grip: [-0.46, 1.62, 0.16], haft: [0.62, 0.72, 0.15], elbowR: [-1, -0.4, 0.3], elbowL: [1, -0.4, -0.3], handL: [0.58, 1.06, 0.18], thumbL: [0, 0.5, 1], fistL: 1,
  }],
  [0.8, {
    pelvis: [0, 0.87, 0], hip: [-6, 0, 0], chest: [-14, 4, 0], head: [-26, 8, 4], shoulderR: [28, -8], shoulderL: [16, -14], hold: 0,
    grip: [-0.46, 1.57, 0.18], haft: [0.68, 0.64, 0.24], elbowR: [-1, -0.4, 0.3], elbowL: [1, -0.4, -0.3], handL: [0.59, 1.03, 0.2], thumbL: [0, 0.5, 1], fistL: 1,
  }],
  [1.05, {
    pelvis: [0, 0.88, 0], hip: [-6, 0, 0], chest: [-16, -4, 0], head: [-28, -8, -4], shoulderR: [30, -8], shoulderL: [16, -14], hold: 0,
    grip: [-0.46, 1.62, 0.16], haft: [0.56, 0.78, 0.08], elbowR: [-1, -0.4, 0.3], elbowL: [1, -0.4, -0.3], handL: [0.58, 1.06, 0.18], thumbL: [0, 0.5, 1], fistL: 1,
  }],
  [1.7, {}],
]));
flinch("OrcWarrior_Hit", AXE, WARRIOR);
stagger("OrcWarrior_Stagger", AXE, WARRIOR);
death("OrcWarrior_Death", AXE, WARRIOR);

// ---------------------------------------------------------------- spejderen: bue, på lur

const BOW: Weapon = { tilt: 0, bow: true };
/** Sammenkrøben med buen lavt på skrå foran sig og venstre hånd ved strengen. */
const SCOUT: Pose = {
  edge: [0, 0, 0.45],
  pelvis: [0, 0.7, -0.08], hip: [18, -20, 0], chest: [40, -24, 0], head: [2, 6, 0], shoulderR: [2, 18], shoulderL: [4, 14],
  grip: [-0.2, 0.86, 0.5], haft: [0.62, 0.72, 0.3], elbowR: [-1, -0.4, -0.3], elbowL: [1, 0, -0.6],
  hold: 1, along: 0, handL: [0.34, 0.82, 0.24], thumbL: [0, 0.6, 1], wristL: 0, fistL: 0.2,
  footL: [0.17, 0.26, 10, 0, 0], footR: [-0.2, -0.22, 32, 0, 14],
};
clip("OrcScout_Idle", 5, BOW, keyed(SCOUT, [
  [0, {}],
  [0.9, { pelvis: [0.01, 0.69, -0.08], chest: [38, -22, 0], head: [0, 26, 4] }],
  [1.7, { pelvis: [0.012, 0.695, -0.075], chest: [40, -20, 0], head: [2, 30, 6] }],
  [2.4, { pelvis: [0, 0.69, -0.08], chest: [39, -24, 0], head: [-2, -4, 0] }],
  [3.3, { pelvis: [-0.012, 0.695, -0.085], chest: [41, -28, 0], head: [6, -30, -7] }],
  [4, { pelvis: [-0.01, 0.69, -0.08], chest: [38, -27, 0], head: [4, -26, -6] }],
  [5, {}],
], true));
gait("OrcScout_Walk", "Walk_Loop", BOW, { drop: 0.17, wide: 0.05, bob: 0.45 }, (f) => ({
  ...SCOUT, pelvis: [0, 0, 0], hip: [22, wave(f, -9), 0], chest: [44, -10 + wave(f, 8), 0], head: [0, wave(f, 5, 0.1), 0],
  grip: [-0.16 + wave(f, 0.02), 0.84, 0.48 + wave(f, 0.025)],
}));
gait("OrcScout_Run", "Jog_Fwd_Loop", BOW, { drop: 0.08, wide: 0.02 }, (f) => ({
  ...SCOUT, pelvis: [0, 0, 0], hip: [28, wave(f, -12), 0], chest: [50, wave(f, 16), 0], head: [-4, wave(f, -2), 0],
  hold: 0, grip: [-0.36, 0.86 + wave(f, 0.04), 0.2 + wave(f, 0.16)], haft: [-0.12, 0.35 - wave(f, 0.15), 0.94], elbowR: [-1, 0.1, -0.7],
  handL: [0.3 - wave(f, 0.04), 0.88 - wave(f, 0.06), 0.24 - wave(f, 0.22)], thumbL: [-0.3, 0.8, 0.5], elbowL: [0.8, 0.1, -1], fistL: 0.7,
}));
/** Fuldt optræk: siden til, buearmen strakt. */
const AIM: Partially = {
  pelvis: [0, 0.78, -0.04], hip: [4, 34, 0], chest: [8, 52, 0], head: [2, 4, -8], shoulderR: [6, 24], shoulderL: [12, -14],
  grip: [-0.06, 1.3, 0.58], haft: [0.22, 0.97, -0.02], elbowR: [-1, -0.5, 0], elbowL: [1, 0.15, -0.6],
  footL: [0.16, 0.04, 40, 0, 0], footR: [-0.16, 0.2, -6, 0, 0],
};
clip("OrcScout_Shoot", 1, BOW, keyed(SCOUT, [
  [0, {}],
  [0.15, AIM],
  [0.24, { ...AIM, grip: [-0.06, 1.31, 0.59] }],
  [0.3, { ...AIM, chest: [2, 56, 0], hold: 0, handL: [0.34, 1.42, -0.02], thumbL: [0, 1, 0.1], wristL: -10, fistL: -0.7, grip: [-0.08, 1.33, 0.62], haft: [0.16, 0.94, 0.3] }],
  [0.48, { ...AIM, chest: [4, 54, 0], hold: 0, handL: [0.36, 1.38, -0.04], thumbL: [0, 1, 0.1], fistL: -0.5, grip: [-0.08, 1.3, 0.61], haft: [0.16, 0.9, 0.4] }],
  [1, {}],
]));
clip("OrcScout_Slash", 0.85, BOW, keyed(SCOUT, [
  [0, {}],
  [0.13, {
    pelvis: [0.02, 0.72, -0.1], hip: [8, 22, 0], chest: [18, 40, 0], head: [2, 0, 0], shoulderL: [18, -16], hold: 0, fistL: -0.8,
    handL: [0.46, 1.42, 0.02], thumbL: [-0.5, 0.8, 0], elbowL: [1, 0, -0.4], grip: [-0.3, 0.92, 0.34], haft: [-0.1, 0.8, 0.5],
  }],
  [0.27, {
    pelvis: [0, 0.68, 0.06], hip: [20, -18, 0], chest: [38, -34, 0], head: [2, 2, 0], shoulderL: [8, 34], hold: 0, fistL: -0.8,
    handL: [0.02, 1.14, 0.68], thumbL: [-0.3, 0.9, 0], elbowL: [1, 0, 0], grip: [-0.44, 0.92, 0.06], haft: [-0.2, 0.35, 0.9], footL: [0.17, 0.36, 8, 0, 0], footR: [-0.2, -0.22, 32, 0, 34],
  }],
  [0.38, {
    pelvis: [-0.01, 0.67, 0.06], hip: [22, -26, 0], chest: [44, -46, 0], head: [2, 4, 0], shoulderL: [4, 34], hold: 0, fistL: -0.4,
    handL: [-0.2, 0.84, 0.46], thumbL: [-0.2, 0.7, 0.5], elbowL: [1, 0.2, 0.3], grip: [-0.45, 0.9, 0.02], haft: [-0.2, 0.35, 0.9], footL: [0.17, 0.36, 8, 0, 0], footR: [-0.2, -0.22, 32, 0, 34],
  }],
  [0.85, {}],
]));
clip("OrcScout_Duck", 0.5, BOW, keyed(SCOUT, [
  [0, {}],
  [0.1, { pelvis: [0.12, 0.6, -0.12], hip: [24, -20, -8], chest: [52, -26, -16], head: [8, 4, -10], grip: [-0.1, 0.8, 0.4] }],
  [0.2, { pelvis: [0.12, 0.6, -0.12], hip: [24, -20, -8], chest: [50, -26, -14], head: [6, 4, -8], grip: [-0.1, 0.8, 0.4] }],
  [0.5, {}],
]));
clip("OrcScout_Rise", 1.5, BOW, keyed(SCOUT, [
  [0, { pelvis: [0, 0.48, -0.14], hip: [34, -16, 0], chest: [68, -18, 0], head: [30, 0, 0], grip: [-0.14, 0.56, 0.46], footR: [-0.2, -0.26, 26, 0, 38] }],
  [0.35, { pelvis: [0, 0.49, -0.14], hip: [34, -16, 0], chest: [64, -18, 0], head: [-2, 24, 6], grip: [-0.14, 0.57, 0.46], footR: [-0.2, -0.26, 26, 0, 38] }],
  [0.75, { pelvis: [0, 0.5, -0.14], hip: [34, -16, 0], chest: [62, -20, 0], head: [-2, -26, -6], grip: [-0.14, 0.58, 0.46], footR: [-0.2, -0.26, 26, 0, 38] }],
  [1.5, {}],
]));
flinch("OrcScout_Hit", BOW, SCOUT);
stagger("OrcScout_Stagger", BOW, SCOUT);
death("OrcScout_Death", BOW, SCOUT);

// ---------------------------------------------------------------- shamanen: støtter sig til staven

const STAFF: Weapon = { tilt: 15 };
const SHAMAN: Pose = {
  edge: [0, 0, 0.45],
  pelvis: [0.02, 0.83, -0.08], hip: [12, -4, 0], chest: [38, -6, 0], head: [2, 2, 0], shoulderR: [14, 14], shoulderL: [2, 12],
  grip: [-0.34, 0.93, 0.42], haft: [0.02, 1, 0.05], elbowR: [-1, -0.5, -0.4], elbowL: [1, -0.1, -0.7],
  hold: 0, along: 0.3, handL: [0.28, 0.98, 0.34], thumbL: [-0.5, 0.8, 0.2], wristL: 0, fistL: 0.1,
  footL: [0.15, 0.1, 14, 0, 0], footR: [-0.16, -0.1, 24, 0, 0],
};
clip("OrcShaman_Idle", 5, STAFF, keyed(SHAMAN, [
  [0, {}],
  [1.2, { pelvis: [0.0, 0.822, -0.08], chest: [35, -8, 2], head: [0, 12, 5], shoulderL: [6, 12], handL: [0.3, 1.02, 0.36], thumbL: [-0.2, 0.9, 0.2], fistL: -0.4 }],
  [2.5, { pelvis: [-0.015, 0.826, -0.07], chest: [39, -9, 2], head: [6, 0, -3], handL: [0.26, 1.06, 0.38], thumbL: [-0.7, 0.6, 0.2], fistL: 0.3 }],
  [3.8, { pelvis: [0.005, 0.82, -0.08], chest: [35, -6, 0], head: [0, -14, -6], shoulderL: [6, 12], handL: [0.3, 1.0, 0.33], fistL: -0.3 }],
  [5, {}],
], true));
gait("OrcShaman_Walk", "Walk_Loop", STAFF, { drop: 0.07, wide: 0.03, bob: 0.9 }, (f) => {
  // Staven sættes i jorden foran, når venstre fod går frem, og skubber fra bagud.
  const reach = wave(f, 1, 0.0), lift = Math.max(0, Math.sin(-f * Math.PI * 2)) * 0.07;
  return {
    ...SHAMAN, pelvis: [0, 0, 0], hip: [14, wave(f, -6), wave(f, 3, 0.25)], chest: [39 + wave(f * 2, 1.5), wave(f, 8), wave(f, -3, 0.25)], head: [2, wave(f, -2), 0],
    grip: [-0.35, 0.93 + lift, 0.36 + 0.13 * reach], haft: [0, 1, 0.1 - 0.16 * reach], elbowR: [-1, -0.3, -0.6],
    handL: [0.3, 0.9 - wave(f, 0.02), 0.26 - wave(f, 0.13)], elbowL: [1, -0.1, -0.9],
  };
});
gait("OrcShaman_Run", "Jog_Fwd_Loop", STAFF, { drop: 0.06, wide: 0.02 }, (f) => ({
  ...SHAMAN, pelvis: [0, 0, 0], hip: [22, wave(f, -10), 0], chest: [46, wave(f, 14), 0], head: [-2, wave(f, -2), 0],
  grip: [-0.36, 0.98 + wave(f, 0.05), 0.26 + wave(f, 0.15)], haft: [0.06, 0.95, 0.34 + wave(f, 0.1)], elbowR: [-1, 0, -0.7],
  handL: [0.29 - wave(f, 0.03), 0.96 - wave(f, 0.06), 0.24 - wave(f, 0.2)], elbowL: [0.9, 0, -1], fistL: 0.6,
}));
clip("OrcShaman_Cast", 1.05, STAFF, keyed(SHAMAN, [
  [0, {}],
  [0.16, {
    pelvis: [-0.02, 0.86, -0.13], hip: [0, -18, 0], chest: [6, -34, 0], head: [2, 4, 0], shoulderR: [26, 0], shoulderL: [14, 24], fistL: 0.8,
    grip: [-0.44, 1.22, 0.16], haft: [0.02, 0.86, -0.5], elbowR: [-1, -0.4, -0.5], handL: [0.1, 1.24, 0.44], thumbL: [-0.4, 0.9, 0], elbowL: [1, -0.3, 0.1], footL: [0.15, 0.16, 12, 0.04, 0],
  }],
  [0.32, {
    pelvis: [0.02, 0.77, 0.05], hip: [18, 12, 0], chest: [36, 24, 0], head: [0, 0, 0], shoulderR: [16, 34], shoulderL: [14, -10], fistL: -1,
    grip: [-0.2, 1.2, 0.66], haft: [0.12, 0.88, 0.46], elbowR: [-1, -0.3, 0], handL: [0.52, 1.24, 0.2], thumbL: [-0.3, 0.9, 0.3], wristL: 30, elbowL: [1, -0.2, -0.4],
    footL: [0.15, 0.3, 10, 0, 0], footR: [-0.16, -0.12, 24, 0, 24],
  }],
  [0.52, {
    pelvis: [0.02, 0.775, 0.05], hip: [18, 12, 0], chest: [34, 22, 0], head: [0, 0, 0], shoulderR: [16, 32], shoulderL: [14, -10], fistL: -1,
    grip: [-0.2, 1.22, 0.64], haft: [0.12, 0.9, 0.4], elbowR: [-1, -0.3, 0], handL: [0.53, 1.28, 0.18], thumbL: [-0.3, 0.9, 0.3], wristL: 30, elbowL: [1, -0.2, -0.4],
    footL: [0.15, 0.3, 10, 0, 0], footR: [-0.16, -0.12, 24, 0, 24],
  }],
  [1.05, {}],
]));
/** Åndemaning: stav og hånd mod himlen, og så hamres staven i jorden. */
clip("OrcShaman_Raise", 1.6, STAFF, keyed(SHAMAN, [
  [0, {}],
  [0.32, {
    pelvis: [0, 0.89, -0.06], hip: [-4, 0, 0], chest: [-12, 0, 0], head: [-26, 0, 0], shoulderR: [32, 0], shoulderL: [30, 0], fistL: -1,
    grip: [-0.5, 1.5, 0.3], haft: [0.5, 0.84, 0.2], elbowR: [-1, -0.4, 0.2], handL: [0.42, 1.78, 0.2], thumbL: [0.2, 0.2, -1], wristL: 20, elbowL: [1, -0.4, 0.2],
  }],
  [0.72, {
    pelvis: [0, 0.89, -0.06], hip: [-4, 4, 0], chest: [-14, 5, 3], head: [-28, 6, 4], shoulderR: [32, 0], shoulderL: [32, 0], fistL: -1,
    grip: [-0.51, 1.51, 0.28], haft: [0.44, 0.86, 0.26], elbowR: [-1, -0.4, 0.2], handL: [0.4, 1.8, 0.22], thumbL: [0.2, 0.2, -1], wristL: 25, elbowL: [1, -0.4, 0.2],
  }],
  [0.9, {
    pelvis: [0, 0.72, -0.02], hip: [24, 0, 0], chest: [54, 0, 0], head: [6, 0, 0], shoulderR: [2, 22], shoulderL: [2, 20], fistL: -1,
    grip: [-0.3, 0.87, 0.52], haft: [0, 1, 0.02], elbowR: [-1, 0, -0.5], handL: [0.32, 0.62, 0.52], thumbL: [-1, 0, 0.3], wristL: 25, elbowL: [1, 0, -0.6],
  }],
  [1.1, {
    pelvis: [0, 0.725, -0.02], hip: [24, 0, 0], chest: [52, 0, 0], head: [2, 0, 0], shoulderR: [2, 22], shoulderL: [2, 20], fistL: -1,
    grip: [-0.3, 0.87, 0.52], haft: [0, 1, 0.02], elbowR: [-1, 0, -0.5], handL: [0.33, 0.64, 0.51], thumbL: [-1, 0, 0.3], wristL: 25, elbowL: [1, 0, -0.6],
  }],
  [1.6, {}],
]));
clip("OrcShaman_Block", 0.6, STAFF, keyed(SHAMAN, [
  [0, {}],
  [0.1, { pelvis: [0, 0.8, -0.12], chest: [18, 8, 0], head: [8, 0, 0], shoulderR: [16, 28], grip: [-0.12, 1.16, 0.48], haft: [0.35, 0.93, 0.05], handL: [0.36, 1.22, 0.36], fistL: -0.8, thumbL: [-0.4, 0.9, 0], wristL: 30 }],
  [0.22, { pelvis: [0, 0.79, -0.14], chest: [14, 8, 0], head: [8, 0, 0], shoulderR: [16, 28], grip: [-0.12, 1.14, 0.44], haft: [0.35, 0.93, 0.05], handL: [0.36, 1.2, 0.34], fistL: -0.8, thumbL: [-0.4, 0.9, 0], wristL: 30 }],
  [0.6, {}],
]));
flinch("OrcShaman_Hit", STAFF, SHAMAN);
stagger("OrcShaman_Stagger", STAFF, SHAMAN);
death("OrcShaman_Death", STAFF, SHAMAN);

// ---------------------------------------------------------------- skriv

const out = new Document();
const buffer = out.createBuffer();
const scene = out.createScene();
const nodes = new Map<string, Node>();
for (const [k, q] of REST) bone(k).quaternion.copy(q);
(function add(o: THREE.Object3D, parent: Node | null) {
  const n = out.createNode(o.name).setTranslation(o.position.toArray()).setRotation(o.quaternion.toArray() as [number, number, number, number]).setScale(o.scale.toArray());
  nodes.set(o.name, n);
  if (parent) parent.addChild(n);
  else scene.addChild(n);
  for (const c of o.children) add(c, n);
})(world.children[0]!, null);

const animated = [...bones.keys()].filter((b) => b !== "Armature" && b !== "root" && !b.includes("leaf"));
for (const c of clips) {
  for (const k of Object.keys(worst) as Array<keyof typeof worst>) worst[k] = 0;
  const frames = Math.round(c.duration * FPS);
  const times = Float32Array.from({ length: frames + 1 }, (_, i) => (i / frames) * c.duration);
  const rotations = new Map(animated.map((b) => [b, new Float32Array((frames + 1) * 4)] as const));
  const hips = new Float32Array((frames + 1) * 3);
  let step = 0, where = "";
  times.forEach((t, i) => {
    now = t;
    c.frame(t);
    for (const [b, values] of rotations) {
      const q = bone(b).quaternion;
      if (i > 0) {
        const last = new THREE.Quaternion().fromArray(values, (i - 1) * 4);
        if (q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
        const a = q.angleTo(last) / RAD;
        if (a > step) [step, where] = [a, `${b} ved ${t.toFixed(2)}`];
      }
      q.toArray(values, i * 4);
    }
    bone("pelvis").position.toArray(hips, i * 3);
  });
  const animation = out.createAnimation(c.name);
  const input = out.createAccessor().setType("SCALAR").setArray(times).setBuffer(buffer);
  const channel = (b: string, target: "rotation" | "translation", values: Float32Array) => {
    const s = out.createAnimationSampler().setInput(input).setInterpolation("LINEAR")
      .setOutput(out.createAccessor().setType(target === "rotation" ? "VEC4" : "VEC3").setArray(values as Float32Array<ArrayBuffer>).setBuffer(buffer));
    animation.addSampler(s).addChannel(out.createAnimationChannel().setTargetNode(nodes.get(b)!).setTargetPath(target).setSampler(s));
  };
  for (const [b, values] of rotations) channel(b, "rotation", values);
  channel("pelvis", "translation", hips);
  const cm = (k: keyof typeof worst) => (worst[k] < 0.001 ? "0" : `${(worst[k] * 100).toFixed(1)} cm (${when[k]!.toFixed(2)})`);
  const deg = (k: keyof typeof worst) => `${worst[k].toFixed(0)}° (${(when[k] ?? 0).toFixed(2)})`;
  console.log(`${c.name.padEnd(20)} ${c.duration.toFixed(2)} s  mangler: højre ${cm("reachR")}, venstre ${cm("reachL")}, fod ${cm("foot")}  håndled ${deg("wristR")} ${deg("wristL")}  største ryk ${step.toFixed(0)}° (${where})`);
}
await out.transform(resample({ tolerance: 2e-4 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
await io.write(path.join(DIR, "orc_animations.glb"), out);
console.log(`Skrev orc_animations.glb: ${clips.length} klip`);

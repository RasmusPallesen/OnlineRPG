/**
 * Et menneske: krop, ansigt, hår og udstyr på ét skelet, bygget af en
 * opskrift (recipe.ts). Skift opskriften, og kald `apply` igen.
 *
 * Skelettet er spillets (Quaternius/Unreal, 65 knogler), så alle animationer i
 * realistic/animations.glb passer. Fire ekstra knogler styres i `update`:
 * skulderpladerne og kappen.
 */
import * as THREE from "three";
import { HumanBase, normalsOf, shapeBody, smooth, type Part, type Shaped } from "./body";
import { dress, type Dressed } from "./gear";
import { eyeMaterial, gearMaterial, hairMaterial, paintSkin, skinMaterial, type SkinUniforms } from "./materials";
import { hipOffset } from "./hips";
import { grid, mixWeights, tube, type Mesh, type Weights } from "./mesh";
import { finish } from "../engine/slices";
import { fullShape, type Recipe } from "./recipe";

const EXTRA: Array<[name: string, parent: string, at: string]> = [
  ["pauldron_l", "clavicle_l", "upperarm_l"], ["pauldron_r", "clavicle_r", "upperarm_r"], ["cape_1", "spine_03", "spine_03"], ["cape_2", "cape_1", "calf_l"],
];
const Q = THREE.Quaternion, V = THREE.Vector3;
/** Så langt rager en skosål ned under den bare fod (se boots i gear.ts). */
const SOLE = 0.006;
/** Retninger, der søges yderpunkter i. */
const SIDES: Array<[number, number, number]> = [-1, 0, 1].flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z): [number, number, number] => [x, y, z]))).filter((d) => d.some(Boolean));

function dropExtra(m: THREE.SkinnedMesh) {
  m.removeFromParent();
  m.geometry.dispose();
  if (m.userData.own) (m.material as THREE.Material).dispose();
}

export class Human {
  readonly root = new THREE.Group();
  /** Alt, der animeres; skaleres til figurens højde. */
  readonly rig = new THREE.Group();
  readonly bones: THREE.Bone[] = [];
  readonly ids = new Map<string, number>();
  shaped!: Shaped;
  recipe!: Recipe;
  triangles = 0;
  private skeleton!: THREE.Skeleton;
  private readonly restQuat: THREE.Quaternion[] = [];
  private readonly body: THREE.SkinnedMesh;
  private readonly skin: SkinUniforms;
  private readonly iris: { uIris: { value: THREE.Color } };
  private readonly hairMats = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  private extras: THREE.SkinnedMesh[] = [];
  /** Opskriften, der sidst er bedt om; `recipe` er den, der ses. */
  wanted: Recipe | null = null;
  private pelvisScale = 1;
  private capeSwing = 0;
  /** Først når en animation har sat hoften, er dens tal værd at beholde, når figuren bygges om. */
  private animated = false;
  private readonly hip = new THREE.Vector3();
  /** Punkter yderst på fødder, hænder og krop i knoglens eget rum; de må aldrig komme under gulvet. */
  private contacts: Array<{ bone: THREE.Bone; at: THREE.Vector3; pad: number }> = [];

  constructor(readonly base: HumanBase) {
    this.root.add(this.rig);
    const local = (quat: THREE.Quaternion, parent: THREE.Quaternion) => parent.clone().invert().multiply(quat);
    for (const j of base.joints) {
      const b = new THREE.Bone();
      b.name = j.name;
      this.ids.set(j.name, this.bones.length);
      this.restQuat.push(j.quat);
      if (j.parent >= 0) { this.bones[j.parent]!.add(b); b.quaternion.copy(local(j.quat, base.joints[j.parent]!.quat)); }
      else { this.rig.add(b); b.quaternion.copy(j.quat); }
      this.bones.push(b);
    }
    for (const [name, parent] of EXTRA) {
      const b = new THREE.Bone();
      b.name = name;
      this.ids.set(name, this.bones.length);
      const p = this.ids.get(parent)!;
      this.restQuat.push(new Q());
      b.quaternion.copy(this.restQuat[p]!).invert();
      this.bones[p]!.add(b);
      this.bones.push(b);
    }
    const s = skinMaterial(base.body.material, base.mark);
    this.skin = s.u;
    this.body = this.skinned(this.partGeometry(base.body), s.mat, "krop");
    this.rig.add(this.body);
    const e = eyeMaterial(base.parts.get("Oejne")!.material);
    this.iris = e.u;
    this.eyeMat = e.mat;
  }
  private readonly eyeMat: THREE.Material;

  private skinned(g: THREE.BufferGeometry, m: THREE.Material, name: string): THREE.SkinnedMesh {
    const mesh = new THREE.SkinnedMesh(g, m);
    mesh.name = name;
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }
  private partGeometry(p: Part): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p.pos.slice(), 3));
    g.setAttribute("aRest", new THREE.BufferAttribute(p.pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(p.nor.slice(), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(p.uv, 2));
    g.setAttribute("skinIndex", new THREE.BufferAttribute(p.joints, 4));
    g.setAttribute("skinWeight", new THREE.BufferAttribute(p.weights, 4));
    g.setIndex(new THREE.BufferAttribute(p.index, 1));
    return g;
  }

  /** Bygger figuren om med det samme. I spillet bruges `applySteps`, så billedet ikke hakker. */
  apply(recipe: Recipe) {
    finish(this.applySteps(recipe));
  }

  /**
   * Som `apply`, men med pauser. Alt det nye regnes ud ved siden af, og figuren skifter i ét hug til sidst, så man aldrig
   * ser den halvt påklædt. Begynder en ny ombygning imens, opgives den gamle.
   */
  applySteps(recipe: Recipe): Generator<void, void> {
    this.wanted = recipe;
    return this.rebuild(recipe);
  }

  private *rebuild(recipe: Recipe): Generator<void, void> {
    if (this.wanted !== recipe) return;
    const shape = fullShape(recipe), base = this.base;
    const s = shapeBody(base, shape);
    yield;
    const d = yield* dress(s, this.ids, recipe.gear, recipe.cloth);
    const extras: THREE.SkinnedMesh[] = [];
    for (const p of d.pieces) {
      yield;
      const mat = gearMaterial(p.stuff);
      mat.color.set(p.color);
      (mat.userData.trim as { value: THREE.Color }).value.set(p.trim);
      const m = this.skinned(toGeometry(p.mesh), mat, `${p.slot}:${p.stuff}`);
      m.userData.own = true;
      m.userData.slot = p.slot;
      extras.push(m);
    }
    yield;
    this.head(recipe, d, s, extras);
    yield;
    if (this.wanted !== recipe) {
      for (const m of extras) dropExtra(m);
      return;
    }

    this.recipe = recipe;
    this.shaped = s;
    const hip = this.animated ? this.bone("pelvis").position.clone() : null;
    this.rig.scale.setScalar(s.scale);
    // Skelettet i den nye hvilestilling.
    const world: THREE.Matrix4[] = [];
    const place = [...s.joints, ...EXTRA.map(([, , at]) => s.joints[base.id.get(at)!]!.clone())];
    place[this.ids.get("cape_1")!]!.y += 0.02;
    place[this.ids.get("cape_1")!]!.z -= 0.13;
    place[this.ids.get("cape_2")!]!.set(0, s.joints[base.id.get("pelvis")!]!.y - 0.12, place[this.ids.get("cape_1")!]!.z - 0.03);
    this.bones.forEach((b, i) => {
      world.push(new THREE.Matrix4().compose(place[i]!, this.restQuat[i]!, new V(1, 1, 1)));
      const pi = this.bones.indexOf(b.parent as THREE.Bone);
      const m = pi >= 0 ? world[pi]!.clone().invert().multiply(world[i]!) : world[i]!.clone();
      b.position.setFromMatrixPosition(m);
    });
    if (hip) this.bone("pelvis").position.copy(hip);
    this.pelvisScale = s.joints[base.id.get("pelvis")!]!.y / 0.949;
    this.skeleton?.dispose();
    this.skeleton = new THREE.Skeleton(this.bones, world.map((m) => m.invert()));

    this.findContacts(s, recipe.gear.feet ? SOLE : 0);

    // Kroppen.
    const g = this.body.geometry, pos = g.attributes.position!.array as Float32Array, nor = g.attributes.normal!.array as Float32Array;
    for (let i = 0; i < base.weld.length; i++) {
      const w = base.weld[i]! * 3;
      for (let k = 0; k < 3; k++) { pos[i * 3 + k] = s.p[w + k]!; nor[i * 3 + k] = s.n[w + k]!; }
    }
    g.attributes.position!.needsUpdate = g.attributes.normal!.needsUpdate = true;

    for (const m of this.extras) dropExtra(m);
    this.extras = extras;
    this.rig.add(...extras);
    // Skjul det af kroppen, der er helt dækket.
    const idx: number[] = [], src = base.body.index;
    for (let i = 0; i < src.length; i += 3) {
      const a = src[i]!, b = src[i + 1]!, c = src[i + 2]!;
      // Bag visiret er der mørkt: ansigtet tegnes ikke.
      if (recipe.gear.head?.style === "ridderhjelm" && Math.min(base.body.pos[a * 3 + 1]!, base.body.pos[b * 3 + 1]!, base.body.pos[c * 3 + 1]!) > base.mark.chin.y + 0.012) continue;
      if (Math.min(d.hidden[base.weld[a]!]!, d.hidden[base.weld[b]!]!, d.hidden[base.weld[c]!]!) < 0.014) idx.push(a, b, c);
    }
    g.setIndex(idx);
    paintSkin(this.skin, recipe, shape.muscle!);
    this.iris.uIris.value.set(recipe.eyes);
    this.body.bind(this.skeleton, new THREE.Matrix4());
    for (const m of this.extras) m.bind(this.skeleton, new THREE.Matrix4());
    this.triangles = [this.body, ...this.extras].reduce((n, m) => n + m.geometry.index!.count / 3, 0);
  }

  /** Hvor højt (m) isse, hår og indbygget hjelm når op over hovedets led, når figuren står ret. */
  crown(): number {
    if (!this.skeleton) return 0;
    let top = -Infinity;
    for (const m of [this.body, ...this.extras]) {
      const pos = m.geometry.getAttribute("position");
      for (let i = 0; i < pos.count; i++) top = Math.max(top, pos.getY(i));
    }
    const head = this.skeleton.boneInverses[this.ids.get("Head")!]!.clone().invert();
    return (top - head.elements[13]!) * this.rig.scale.y;
  }

  /** De yderste punkter pr. knogle i den formede krop. */
  private findContacts(s: Shaped, sole: number) {
    const best = new Map<number, { d: number; bone: number; i: number }>(), { body, rep } = this.base;
    for (let i = 0; i < rep.length; i++) {
      const v = rep[i]!;
      let k = 0;
      for (let q = 1; q < 4; q++) if (body.weights[v * 4 + q]! > body.weights[v * 4 + k]!) k = q;
      const bone = body.joints[v * 4 + k]!;
      if (body.weights[v * 4 + k]! < 0.6) continue;
      for (const [n, dir] of SIDES.entries()) {
        const d = s.p[i * 3]! * dir[0] + s.p[i * 3 + 1]! * dir[1] + s.p[i * 3 + 2]! * dir[2], key = bone * SIDES.length + n, old = best.get(key);
        if (!old || d > old.d) best.set(key, { d, bone, i });
      }
    }
    const seen = new Set<number>();
    this.contacts = [];
    for (const { bone, i } of best.values()) {
      if (seen.has(i)) continue;
      seen.add(i);
      this.contacts.push({ bone: this.bones[bone]!, at: new V(s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]).applyMatrix4(this.skeleton.boneInverses[bone]!), pad: /^(foot|ball)/.test(this.bones[bone]!.name) ? sole : 0 });
    }
  }

  /** Løfter figuren, hvis et klip ville sætte en fod eller hånd ned i gulvet. */
  private ground() {
    this.rig.position.copy(this.hip);
    this.root.updateMatrixWorld(true);
    const p = new V(), floor = this.root.getWorldPosition(new V()).y, up = this.root.getWorldScale(new V()).y;
    let lift = 0;
    for (const c of this.contacts) lift = Math.max(lift, c.pad * this.rig.scale.y - (p.copy(c.at).applyMatrix4(c.bone.matrixWorld).y - floor) / up);
    this.rig.position.y += lift;
  }

  bone(name: string): THREE.Bone { return this.bones[this.ids.get(name)!]!; }

  private hairMat(p: Part, color: string): THREE.MeshStandardMaterial {
    let m = this.hairMats.get(p.material);
    if (!m) { m = hairMaterial(p.material); this.hairMats.set(p.material, m); }
    m.color.set(color);
    return m;
  }

  /** Øjne, bryn, hår og skæg. */
  private head(r: Recipe, d: Dressed, s: Shaped, extras: THREE.SkinnedMesh[]) {
    const { base } = this, L = base.mark, v = new V();
    const helmet = r.gear.head?.style, k = d.skull;
    const add = (name: string, mat: THREE.Material | null, o: { detail?: boolean; move?: (v: THREE.Vector3) => void; keep?: (x: number, y: number, z: number, tri: number) => boolean; w?: (y: number) => Weights; under?: boolean }) => {
      const p = base.parts.get(name)!, g = this.partGeometry(p), pos = g.attributes.position!.array as Float32Array;
      for (let i = 0; i < pos.length; i += 3) {
        v.fromArray(p.pos, i);
        o.move?.(v);
        s.head(v, o.detail ?? false).toArray(pos, i);
      }
      let idx = Array.from(p.index);
      if (o.keep || o.under) {
        idx = idx.flatMap((_, i) => {
          if (i % 3) return [];
          const t = [idx[i]!, idx[i + 1]!, idx[i + 2]!], c = (q: ArrayLike<number>, a: number) => (q[t[0]! * 3 + a]! + q[t[1]! * 3 + a]! + q[t[2]! * 3 + a]!) / 3;
          if (o.keep && !o.keep(Math.abs(c(p.pos, 0)), c(p.pos, 1), c(p.pos, 2), i / 3)) return [];
          // Under en hjelm er kun det hår tilbage, der hænger nedenfor.
          if (o.under && helmet) {
            if (helmet === "haette" || helmet === "ridderhjelm") return [];
            const back = c(pos, 2) - k.c[2], y = c(pos, 1) - k.c[1];
            if (y > (helmet === "laederhue" ? -0.02 : -0.028) - (back > 0 ? 0.03 : 0)) return [];
          }
          return t;
        });
        g.setIndex(idx);
      }
      if (!idx.length) return;
      if (o.w) {
        const si = new Uint16Array(pos.length / 3 * 4), sw = new Float32Array(si.length);
        for (let i = 0; i < pos.length / 3; i++) o.w(pos[i * 3 + 1]!).forEach(([j, w], n) => { si[i * 4 + n] = j; sw[i * 4 + n] = w; });
        g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
        g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
      }
      g.setAttribute("normal", new THREE.BufferAttribute(weldedNormals(p.pos, pos, g.index!.array), 3));
      extras.push(this.skinned(g, mat ?? this.hairMat(p, r.hairColor), name));
    };
    if (helmet !== "ridderhjelm") { add("Oejne", this.eyeMat, { detail: true }); add("Bryn", null, { detail: true }); }

    const H = this.ids.get("Head")!, N = this.ids.get("neck_01")!, S = this.ids.get("spine_03")!;
    // Langt hår følger ryggen nederst.
    const hang = (y: number): Weights => { const a = smooth(k.chin + 0.02, k.chin - 0.1, y); return a < 0.02 ? [[H, 1]] : mixWeights([[H, 1]], [[N, 0.4], [S, 0.6]], a); };
    const buzz = base.sex === "male" ? "Hair_Buzzed" : "Hair_BuzzedFemale";
    const longer = (v: THREE.Vector3) => { const y0 = L.eye.y - 0.03; if (v.y < y0) v.y = y0 + (v.y - y0) * (1 + (r.hairLength > 0 ? 1.1 : 0.62) * r.hairLength); };
    // Det korte hår løftes lidt, så issen og nakken ikke stikker igennem.
    const close = (v: THREE.Vector3) => { v.sub(L.skull).multiplyScalar(1.025).add(L.skull); };
    if (r.hair === "karse" || r.hair === "skilning" || r.hair === "hanekam") add(buzz, null, { move: close, under: true });
    if (r.hair === "skilning") add("Hair_SimpleParted", null, { under: true });
    if (r.hair === "langt") add("Hair_Long", null, { move: longer, w: hang, under: true });
    if (r.hair === "knolde") add("Hair_Buns", null, { under: true });
    const made = (m: Mesh, name = "Hår") => { const p = base.parts.get(buzz)!; const g = toGeometry(m); g.setAttribute("aRest", g.attributes.position!); extras.push(this.skinned(g, this.hairMat(p, r.hairColor), name)); };
    if (r.hair === "hestehale") { const bun = buns(base.parts.get("Hair_Buns")!); add("Hair_Buns", null, { keep: (_x, _y, _z, t) => !bun[t], under: true }); }
    if (r.hair === "hestehale" && helmet !== "haette" && helmet !== "ridderhjelm") {
      const len = 0.3 + 0.16 * r.hairLength, y = k.c[1] + (helmet ? -0.055 : 0.045), z = k.c[2] - k.back;
      const pts = Array.from({ length: 19 }, (_, i): [number, number, number] => { const t = i / 18; return [0.006 * Math.sin(t * 5), y + 0.035 * Math.sin(Math.min(1, t * 3) * Math.PI) * (1 - t) - len * t * t * 0.4 - len * 0.6 * t, z + 0.012 - 0.075 * Math.sin(Math.min(1, t * 1.7) * Math.PI / 2)]; });
      const tail = tube(pts, (t) => { const a = 0.017 + 0.024 * Math.sin(Math.min(1, t * 1.25) * Math.PI) ** 0.8 * (1 - t * 0.35); const e = t > 0.8 ? (1 - t) / 0.2 : 1; return [a * e + 0.002, a * 0.75 * e + 0.002]; }, (t) => mixWeights([[H, 1]], [[N, 0.4], [S, 0.6]], smooth(0.35, 1, t) * 0.75), 22);
      // Lokker på langs.
      tail.v.forEach((q, i) => { const a = (i % 22) / 22, t = Math.floor(i / 22) / 18, f = 0.005 * Math.sin(a * Math.PI * 14 + t * 5) * Math.sin(t * Math.PI); q.p = [q.p[0] + q.n[0] * f, q.p[1] + q.n[1] * f, q.p[2] + q.n[2] * f]; });
      made(tail);
    }
    if (r.hair === "hanekam" && !helmet) {
      const h = 0.062 + 0.035 * r.hairLength;
      const row = (off: number, tall: number) => grid(46, 5, (u, q) => {
        const a = 0.8 + u * 2.3, f = a < Math.PI / 2 ? k.front : k.back, e = Math.sin(Math.min(1, u * 1.02) * Math.PI) ** 0.45, spike = 0.72 + 0.28 * Math.abs(Math.sin(u * 40 + off * 300));
        const rr = 1 + ((q * tall * e * spike) / 0.1) * 1, y = k.c[1] + Math.sin(a) * k.b * rr, z = k.c[2] + Math.cos(a) * f * rr;
        return { o: [0, 0, 0], p: [off * (1 - q * 0.75) + 0.003 * Math.sin(u * 60 + q * 3), y - 0.004, z - q * 0.02], w: [[H, 1]] };
      });
      for (const [o, t] of [[-0.012, h * 0.93], [-0.004, h], [0.004, h * 0.98], [0.012, h * 0.92]] as const) made(row(o, t));
    }
    const noBeard = helmet === "ridderhjelm";
    if (!noBeard && r.beard !== "ingen" && r.beard !== "stubbe") {
      const lipY = L.mouth.y;
      add("Hair_Beard", null, {
        detail: true,
        move: r.beard === "lang" ? (q) => { if (q.y < lipY - 0.012) { const t = lipY - 0.012 - q.y; q.y -= t * 2.4; q.x *= 1 - Math.min(0.55, t * 5); q.z += t * 0.25; } } : undefined,
        keep: r.beard === "moustache" ? (x, y, z) => y > lipY - 0.004 && x < 0.036 && z > 0.04 : r.beard === "gedeskaeg" ? (x, y, z) => x < 0.027 && z > 0.03 && (y < lipY + 0.02) : undefined,
      });
    }
  }

  /** Kaldes hver gang mixeren har flyttet knoglerne. `dt` i sekunder, `speed` i m/s. */
  update(dt: number, speed = 0) {
    this.animated = true;
    const pelvis = this.bone("pelvis");
    hipOffset(pelvis.position, (pelvis.parent as THREE.Object3D).quaternion, this.pelvisScale, this.hip).multiplyScalar(this.rig.scale.y);
    for (const side of ["l", "r"]) {
      const arm = this.ids.get(`upperarm_${side}`)!, cl = this.ids.get(`clavicle_${side}`)!, b = this.bone(`pauldron_${side}`);
      const rest = this.restQuat[cl]!.clone().invert(); // hvile i kravebenets rum
      const now = this.bones[arm]!.quaternion.clone().multiply(this.restQuat[arm]!.clone().invert());
      b.quaternion.copy(rest).slerp(now, 0.52);
    }
    this.ground();
    // Kappen hænger lodret fra ryggen, men aldrig ind gennem benene.
    this.rig.updateMatrixWorld(true);
    const inv = new Q(), a = new V(), c = new V();
    this.rig.getWorldQuaternion(inv).invert();
    const spine = this.bone("spine_03").getWorldQuaternion(new Q()).premultiply(inv).multiply(this.restQuat[this.ids.get("spine_03")!]!.clone().invert());
    const lift = (n1: string, n2: string) => { this.bone(n1).getWorldPosition(a); this.bone(n2).getWorldPosition(c); c.sub(a).applyQuaternion(inv); return Math.atan2(-c.z, -c.y); };
    const legs = Math.max(lift("thigh_l", "calf_l"), lift("thigh_r", "calf_r"), 0), calves = Math.max(lift("calf_l", "foot_l"), lift("calf_r", "foot_r"), 0);
    this.capeSwing += (Math.min(0.55, speed * 0.09) - this.capeSwing) * Math.min(1, dt * 5);
    const back = new V(0, 0, 1).applyQuaternion(spine), yaw = new Q().setFromAxisAngle(new V(0, 1, 0), Math.atan2(back.x, back.z));
    const upright = new V(0, 1, 0).applyQuaternion(spine).y;
    const pitch = (x: number) => new Q().setFromAxisAngle(new V(1, 0, 0), x);
    const hang1 = yaw.clone().multiply(pitch(Math.min(0.9, legs * 0.35 + this.capeSwing))), hang2 = yaw.clone().multiply(pitch(Math.min(1.2, Math.max(legs * 0.8, calves * 0.55) + this.capeSwing * 1.3)));
    // Ligger figuren ned, følger kappen bare ryggen.
    const stand = smooth(0.35, 0.8, upright);
    const w1 = spine.clone().slerp(hang1, stand), w2 = spine.clone().slerp(hang2, stand);
    const parent = this.bone("spine_03").getWorldQuaternion(new Q()).premultiply(inv);
    this.bone("cape_1").quaternion.copy(parent.invert()).multiply(w1);
    this.bone("cape_2").quaternion.copy(w1).invert().multiply(w2);
  }

  dispose() {
    this.wanted = null;
    for (const m of [this.body, ...this.extras]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    for (const m of this.hairMats.values()) m.dispose();
    this.eyeMat.dispose();
    this.skeleton?.dispose();
  }
}

export function toGeometry(m: Mesh): THREE.BufferGeometry {
  const n = m.v.length, pos = new Float32Array(n * 3), uv = new Float32Array(n * 2), trim = new Float32Array(n), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  m.v.forEach((v, i) => {
    pos.set(v.p, i * 3);
    uv[i * 2] = v.p[0] * 4; uv[i * 2 + 1] = v.p[1] * 4;
    trim[i] = v.trim;
    v.w.slice(0, 4).forEach(([j, w], k) => { si[i * 4 + k] = j; sw[i * 4 + k] = w; });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normalsOf(pos, m.t), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("aTrim", new THREE.BufferAttribute(trim, 1));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(si, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(sw, 4));
  g.setIndex(m.t);
  return g;
}

/** Normaler på tværs af UV-sømme (punkter med samme oprindelige plads deler normal). */
function weldedNormals(rest: Float32Array, pos: Float32Array, index: ArrayLike<number>): Float32Array {
  const map = new Map<string, number>(), id = new Uint32Array(rest.length / 3);
  for (let i = 0; i < id.length; i++) {
    const key = `${Math.round(rest[i * 3]! * 2e4)},${Math.round(rest[i * 3 + 1]! * 2e4)},${Math.round(rest[i * 3 + 2]! * 2e4)}`;
    if (!map.has(key)) map.set(key, i);
    id[i] = map.get(key)!;
  }
  const n = normalsOf(pos, Array.from(index, (i) => id[i]!)), out = new Float32Array(rest.length);
  for (let i = 0; i < id.length; i++) for (let k = 0; k < 3; k++) out[i * 3 + k] = n[id[i]! * 3 + k]!;
  return out;
}

/** Hvilke trekanter i håret med to knolde der hører til selve knoldene (løse dele bag på hver side af hovedet). */
function buns(p: Part): boolean[] {
  const n = p.pos.length / 3, up = Array.from({ length: n }, (_, i) => i), seen = new Map<string, number>();
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i; };
  for (let i = 0; i < n; i++) {
    const key = [0, 1, 2].map((a) => p.pos[i * 3 + a]!.toFixed(4)).join();
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i); else up[root(i)] = root(j);
  }
  for (let i = 0; i < p.index.length; i++) if (i % 3) up[root(p.index[i]!)] = root(p.index[i - 1]!);
  const inner = new Map<number, number>();
  for (let i = 0; i < n; i++) inner.set(root(i), Math.min(inner.get(root(i)) ?? 1, p.pos[i * 3 + 2]! < -0.035 ? Math.abs(p.pos[i * 3]!) : 0));
  return Array.from({ length: p.index.length / 3 }, (_, t) => inner.get(root(p.index[t * 3]!))! > 0.045);
}

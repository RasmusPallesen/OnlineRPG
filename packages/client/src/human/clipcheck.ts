/**
 * Måler, hvor udstyr i hænderne skærer ind i kroppen (6.150). Bruges kun under udvikling, fra konsollen på en
 * side, som `pnpm dev` viser: `const c = await import("/src/human/clipcheck.ts"); await c.check({ main: "2h_axe" })`.
 *
 * Kroppen måles med de skinnede trekanter, som figuren tegnes med (viklingstal, så lag og huller i tøjet er
 * uden betydning), og altså ikke med de kapsler, som gripGuard.ts selv regner med.
 */
import * as THREE from "three";
import { ITEMS, defaultAppearance, type Locomotion } from "@onlinerpg/shared";
import { CharacterView, NO_EQUIPMENT, type ViewKind } from "../engine/CharacterView";

export interface Case {
  main?: string; off?: string; kind?: ViewKind; sex?: "male" | "female"; armor?: Partial<Record<string, string>>;
  moves?: string[]; fps?: number;
  /** Mål uden gripGuard (til sammenligning). */
  raw?: boolean;
}
interface Hit { move: string; hand: string; part: string; frames: number; of: number; depth: number; at: number }

export const LOCO: Locomotion[] = ["idle", "walk", "run", "back", "jump"];
export const ACTIONS = ["1H_Melee_Attack_Chop", "1H_Melee_Attack_Slice_Diagonal", "1H_Melee_Attack_Slice_Horizontal", "2H_Melee_Attack_Chop", "Spellcast_Shoot", "2H_Ranged_Shoot", "Block", "Hit_A"];
const idOf = (model?: string) => (model ? Object.keys(ITEMS).find((k) => { const v = ITEMS[k]!.visual; return v && "model" in v && v.model === model; }) ?? "" : "");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Inner = { current: unknown; attached: THREE.Object3D[]; model: THREE.Object3D; actions: Map<string, THREE.AnimationAction>; rig: { death(m: boolean): string } };

export async function figure(c: Case): Promise<CharacterView> {
  const kind: ViewKind = c.kind ?? { type: "player", model: "knight", appearance: defaultAppearance(c.sex ?? "male") };
  const view = new CharacterView({ id: "t", name: "t", level: 1, kind });
  view.setEquipment({ ...NO_EQUIPMENT, ...c.armor, mainHand: idOf(c.main), offHand: idOf(c.off) });
  const v = view as unknown as Inner, want = (c.main ? 1 : 0) + (c.off ? 1 : 0);
  for (let i = 0; i < 400 && !(v.current && v.attached.length >= want); i++) await wait(25);
  if (!v.current || v.attached.length < want) throw new Error(`figuren blev ikke klar: ${c.main} ${c.off}`);
  if (c.raw) (view as unknown as { guard: unknown }).guard = null;
  return view;
}

/** Punkter på genstanden, tyndet ud til ét pr. 2,5 cm, i dens eget rum. */
function samples(root: THREE.Object3D): THREE.Vector3[] {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), cells = new Map<string, THREE.Vector3>(), p = [0, 1, 2].map(() => new THREE.Vector3());
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const pos = m.geometry.attributes.position!, ix = m.geometry.index!, to = inv.clone().multiply(m.matrixWorld);
    for (let i = 0; i < ix.count; i += 3) {
      p.forEach((q, k) => q.fromBufferAttribute(pos, ix.getX(i + k)).applyMatrix4(to));
      const n = Math.max(1, Math.ceil(Math.max(p[0]!.distanceTo(p[1]!), p[1]!.distanceTo(p[2]!), p[2]!.distanceTo(p[0]!)) / 0.025));
      for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
        const q = new THREE.Vector3().addScaledVector(p[0]!, a / n).addScaledVector(p[1]!, b / n).addScaledVector(p[2]!, 1 - (a + b) / n);
        const key = q.toArray().map((x) => Math.round(x / 0.025)).join();
        if (!cells.has(key)) cells.set(key, q);
      }
    }
  });
  return [...cells.values()];
}

/** De skinnede trekanter (ni tal hver) med den knogle, der trækker mest i dem. */
class Body {
  tri = new Float32Array(0); bone: string[] = [];
  /** Hver knogles trekanter i en kasse: ligger et punkt i ingen af dem, er det udenfor. */
  private readonly boxes = new Map<string, THREE.Box3>();
  private readonly parts: Array<{ mesh: THREE.SkinnedMesh; idx: Uint32Array }> = [];
  constructor(model: THREE.Object3D) {
    model.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isSkinnedMesh || !mesh.visible || mesh.userData.slot === "back" || /hair|hår|beard|bryn|cape/i.test(mesh.name)) return;
      const ix = mesh.geometry.index!, idx = new Uint32Array(ix.count), si = mesh.geometry.attributes.skinIndex!, sw = mesh.geometry.attributes.skinWeight!;
      for (let i = 0; i < ix.count; i++) idx[i] = ix.getX(i);
      for (let i = 0; i < idx.length; i += 3) { let k = 0; for (let q = 1; q < 4; q++) if (sw.getComponent(idx[i]!, q) > sw.getComponent(idx[i]!, k)) k = q; this.bone.push(mesh.skeleton.bones[si.getComponent(idx[i]!, k)]!.name); }
      this.parts.push({ mesh, idx });
    });
    this.tri = new Float32Array(this.bone.length * 9);
  }
  pose() {
    let o = 0;
    const v = new THREE.Vector3();
    this.boxes.clear();
    for (const { mesh, idx } of this.parts) {
      mesh.skeleton.update();
      const n = mesh.geometry.attributes.position!.count, out = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).toArray(out, i * 3);
      for (const i of idx) { this.tri[o++] = out[i * 3]!; this.tri[o++] = out[i * 3 + 1]!; this.tri[o++] = out[i * 3 + 2]!; }
    }
    this.bone.forEach((b, k) => {
      let box = this.boxes.get(b);
      if (!box) this.boxes.set(b, (box = new THREE.Box3()));
      for (let i = k * 9; i < k * 9 + 9; i += 3) box.expandByPoint(v.fromArray(this.tri, i));
    });
  }
  /** Er punktet inde i kroppen? Så gives knoglen og dybden. */
  inside(p: THREE.Vector3, skip: (bone: string) => boolean): { bone: string; depth: number } | null {
    let close = false;
    for (const [b, box] of this.boxes) if (!skip(b) && box.containsPoint(p)) { close = true; break; }
    if (!close) return null;
    const t = this.tri;
    let w = 0, best = Infinity, near = -1;
    for (let i = 0, k = 0; i < t.length; i += 9, k++) {
      const ax = t[i]! - p.x, ay = t[i + 1]! - p.y, az = t[i + 2]! - p.z, bx = t[i + 3]! - p.x, by = t[i + 4]! - p.y, bz = t[i + 5]! - p.z, cx = t[i + 6]! - p.x, cy = t[i + 7]! - p.y, cz = t[i + 8]! - p.z;
      const a = Math.sqrt(ax * ax + ay * ay + az * az), b = Math.sqrt(bx * bx + by * by + bz * bz), c = Math.sqrt(cx * cx + cy * cy + cz * cz);
      w += Math.atan2(ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx), a * b * c + (ax * bx + ay * by + az * bz) * c + (bx * cx + by * cy + bz * cz) * a + (cx * ax + cy * ay + cz * az) * b);
      const d = Math.min(a, b, c);
      if (d < best) { best = d; near = k; }
    }
    if (w < Math.PI) return null; // sum af halve rumvinkler: 2π helt inde, 0 udenfor
    const bone = this.bone[near]!;
    if (skip(bone)) return null;
    // Afstanden til selve huden (hjørnerne kan ligge langt fra hinanden).
    let depth = best;
    const tri = new THREE.Triangle(), c = new THREE.Vector3();
    for (let i = 0; i < t.length; i += 9) {
      if (Math.abs(t[i]! - p.x) > best + 0.1 || Math.abs(t[i + 1]! - p.y) > best + 0.1 || Math.abs(t[i + 2]! - p.z) > best + 0.1) continue;
      tri.a.fromArray(t, i); tri.b.fromArray(t, i + 3); tri.c.fromArray(t, i + 6);
      depth = Math.min(depth, tri.closestPointToPoint(p, c).distanceTo(p));
    }
    return { bone, depth };
  }
}

export async function check(c: Case): Promise<Hit[]> {
  const view = await figure(c), v = view as unknown as Inner, scene = new THREE.Scene(), hits: Hit[] = [];
  scene.add(view.root);
  view.update(0.01);
  scene.updateMatrixWorld(true);
  const body = new Body(v.model);
  const items = v.attached.map((o) => ({ o, hand: /_l$/.test(o.parent!.name) || /_l$/.test(o.parent!.parent?.name ?? "") && !/_r$/.test(o.parent!.name) ? "l" : "r", pts: samples(o) }));
  const fps = c.fps ?? 10, sub = 6, p = new THREE.Vector3(), hp = new THREE.Vector3();
  for (const move of c.moves ?? [...LOCO, ...ACTIONS, ...ACTIONS.slice(0, 3).map((a) => `run+${a}`), "death"]) {
    const [loco, act] = move.includes("+") ? move.split("+") as [Locomotion, string] : LOCO.includes(move as Locomotion) ? [move as Locomotion, ""] as const : ["idle" as Locomotion, move] as const;
    view.setDead(false);
    view.setLocomotion(loco);
    for (let i = 0; i < 40; i++) view.update(1 / 60);
    if (act === "death") view.setDead(true); else if (act.startsWith("Human_")) view.gesture(act); else if (act) view.playAction(act);
    const seen = new Map<string, Hit>(), frames = Math.round((act ? 1.4 : 1.2) * fps);
    for (let f = 0; f < frames; f++) {
      for (let i = 0; i < sub; i++) view.update(1 / fps / sub);
      scene.updateMatrixWorld(true);
      body.pose();
      for (const { o, hand, pts } of items) {
        const handBone = view.root.getObjectByName(`hand_${hand}`)!.getWorldPosition(hp);
        const own = new RegExp(`^(hand|index|middle|ring|pinky|thumb).*_${hand}(_leaf)?$`);
        const now = new Map<string, number>();
        for (const q of pts) {
          p.copy(q).applyMatrix4(o.matrixWorld);
          if (p.distanceTo(handBone) < 0.05) continue;
          const r = body.inside(p, (b) => own.test(b));
          if (r) now.set(r.bone, Math.max(now.get(r.bone) ?? 0, r.depth));
        }
        for (const [part, depth] of now) {
          const key = hand + part, h = seen.get(key) ?? { move, hand, part, frames: 0, of: frames, depth: 0, at: 0 };
          h.frames++;
          if (depth > h.depth) { h.depth = depth; h.at = f / fps; }
          seen.set(key, h);
        }
      }
    }
    hits.push(...seen.values());
  }
  view.dispose();
  return hits;
}

/** Kort oversigt: bevægelse, hånd og kropsdel, antal billeder og største dybde i cm. */
export const brief = (h: Hit[]) => h.filter((x) => x.depth > 0.008).map((x) => `${x.move} ${x.hand}→${x.part} ${x.frames}/${x.of} ${(x.depth * 100).toFixed(1)}cm`);

/** De sæt, der måles: et våben af hver slags og de store skjolde. */
export const SETS: Record<string, Case> = {
  sword_round: { main: "1h_sword", off: "round_shield" }, axe_tower: { main: "1h_axe", off: "rectangle_shield" }, sword2: { main: "2h_sword" }, axe2: { main: "2h_axe" },
  dbl: { main: "2h_double_axe" }, spear: { main: "2h_spear" }, staff: { main: "2h_staff" }, wand_book: { main: "1h_wand", off: "spellbook_open" },
  knives: { main: "knife", off: "knife_offhand" }, bow: { main: "2h_bow" }, crossbow: { main: "1h_crossbow" }, torch: { main: "1h_sword", off: "torch" },
};
/** Måler sættene efter tur. */
export async function checkAll(extra: Partial<Case> = {}, names = Object.keys(SETS)): Promise<Record<string, string[]>> {
  const out: Record<string, string[]> = {};
  for (const n of names) out[n] = brief(await check({ fps: 6, ...SETS[n], ...extra }));
  return out;
}

/** Et ark med billeder: hver række er et sæt, hver kolonne et øjeblik ("bevægelse@sekunder"). Lægges oven på siden. */
export async function sheet(cases: Case[], shots: string[], opt: { w?: number; h?: number; yaw?: number; zoom?: number } = {}) {
  const { w = 230, h = 300, yaw = 0.5, zoom = 1 } = opt, r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  document.getElementById("sheet")?.remove();
  r.setSize(w * shots.length, h * cases.length);
  r.domElement.id = "sheet";
  r.domElement.style.cssText += ";position:fixed;left:0;top:0;z-index:99";
  document.body.append(r.domElement);
  r.setScissorTest(true);
  for (const [row, c] of cases.entries()) {
    const view = await figure(c), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(28 / zoom, w / h, 0.1, 30), sun = new THREE.DirectionalLight("#fff", 2.5);
    scene.background = new THREE.Color("#8a867f");
    sun.position.set(2, 4, 3);
    scene.add(view.root, sun, new THREE.HemisphereLight("#fff", "#887766", 2));
    view.nameplate.sprite.visible = false;
    for (const [col, shot] of shots.entries()) {
      const [move, at] = shot.split("@") as [string, string], [loco, act] = move.includes("+") ? move.split("+") as [string, string] : LOCO.includes(move as Locomotion) ? [move, ""] : ["idle", move];
      view.setDead(false);
      view.setLocomotion(loco as Locomotion);
      for (let i = 0; i < 40; i++) view.update(1 / 60);
      if (act === "death") view.setDead(true); else if (act.startsWith("Human_")) view.gesture(act); else if (act) view.playAction(act);
      for (let i = 0; i < Number(at) * 60; i++) view.update(1 / 60);
      cam.position.set(Math.sin(yaw) * 4.6, 1.4, Math.cos(yaw) * 4.6);
      cam.lookAt(0, 1, 0);
      r.setViewport(col * w, (cases.length - 1 - row) * h, w, h);
      r.setScissor(col * w, (cases.length - 1 - row) * h, w, h);
      r.render(scene, cam);
    }
    view.dispose();
  }
}

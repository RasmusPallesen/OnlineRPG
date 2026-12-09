/**
 * Tjekker at en figur eksporteret fra Blender (fx et monster bygget på
 * monster_base.blend) kan bruge de realistiske figurers animationer uden
 * ændringer.
 *
 *   pnpm --filter @onlinerpg/client check-monster-rig <figur.glb> [flere.glb ...]
 *   pnpm --filter @onlinerpg/client check-monster-rig --save-base <monster_base_test.glb>
 *
 * Animationerne i public/models/realistic/animations.glb indeholder
 * knoglernes lokale drejninger (og hoftens position) og bindes til figurens
 * knogler efter navn. Det virker kun, hvis figurens knogler har samme navne,
 * opbygning, længder og lokale akser som det skelet, klippene er lavet til.
 * Testen afspiller derfor hvert klip på både figurens eget skelet og det
 * kanoniske skelet (det der ligger i animations.glb) og sammenligner hver
 * animerede knogles drejning i verden. Drejningen afslører forkerte lokale
 * akser; placeringen må gerne afvige, fordi en figur kan have andre
 * proportioner (fx en højere kriger), og vises kun til orientering.
 * Bindingsstillingen (A- eller T-positur) må også gerne være forskellig: den
 * ligger i figurens inverse bindingsmatricer og påvirker ikke afspilningen.
 *
 * Klippene overskriver knoglernes drejning, så en ændret knogleakse (fx en
 * knogle, hvis "roll" er ændret i Blender) ses ikke på knoglerne, men kun på
 * kroppen, der er bundet til den gamle akse. Derfor sammenlignes figurens
 * bindingsstilling også med grundfilens (art/monsters/monster_base_bind.json,
 * skrevet med --save-base fra build_monster_base.py's testeksport): hver
 * vægtet knogle skal vende som i grundfilen. Monstre skal altså bindes i
 * grundfilens A-positur.
 *
 * Afslutter med kode 1, hvis en animeret knogle mangler, drejer forkert under
 * animation, eller en vægtet knogle vender anderledes end i grundfilen.
 */
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { NodeIO, type Node } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";

/** Tilladt afvigelse i drejning for en animeret knogle og i bindingsstillingen. */
const MAX_DEG = 0.5;
const BASE_BIND = path.resolve(import.meta.dirname, "../art/monsters/monster_base_bind.json");
/** Antal tidspunkter pr. klip, der sammenlignes. */
const SAMPLES = 6;

const saveBase = process.argv[2] === "--save-base";
const files = process.argv.slice(saveBase ? 3 : 2);
if (files.length === 0) throw new Error("Angiv en eller flere .glb-filer at tjekke");

await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder });

/** Bygger en three-objektstruktur af et glTF-scenetræ (kun transformer). */
function buildTree(nodes: Node[]): { root: THREE.Object3D; byName: Map<string, THREE.Object3D> } {
  const root = new THREE.Object3D();
  const byName = new Map<string, THREE.Object3D>();
  const add = (n: Node, parent: THREE.Object3D) => {
    const o = new THREE.Object3D();
    o.name = n.getName();
    o.position.fromArray(n.getTranslation());
    o.quaternion.fromArray(n.getRotation());
    o.scale.fromArray(n.getScale());
    parent.add(o);
    if (!byName.has(o.name)) byName.set(o.name, o);
    for (const c of n.listChildren()) add(c, o);
  };
  for (const n of nodes) add(n, root);
  return { root, byName };
}

const animFile = path.resolve(import.meta.dirname, "../public/models/realistic/animations.glb");
const animDoc = await io.read(animFile);
const canon = buildTree(animDoc.getRoot().listScenes()[0]!.listChildren());

/** Klippene som three-AnimationClips, bundet efter knoglenavn. */
const clips = animDoc.getRoot().listAnimations().map((a) => {
  const tracks = a.listChannels().map((ch) => {
    const name = ch.getTargetNode()!.getName();
    const s = ch.getSampler()!;
    const times = Float32Array.from(s.getInput()!.getArray()!);
    const values = Float32Array.from(s.getOutput()!.getArray()!);
    return ch.getTargetPath() === "rotation"
      ? new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, values)
      : new THREE.VectorKeyframeTrack(`${name}.position`, times, values);
  });
  return new THREE.AnimationClip(a.getName(), -1, tracks);
});
const animatedBones = new Set(clips.flatMap((c) => c.tracks.map((t) => t.name.split(".")[0]!)));

/** Knoglens verdensmatrix i forhold til skelettets rod ("pelvis"s forælder). */
function boneMatrix(o: THREE.Object3D, top: THREE.Object3D): THREE.Matrix4 {
  const m = new THREE.Matrix4();
  for (let p: THREE.Object3D | null = o; p && p !== top; p = p.parent) m.premultiply(p.matrix);
  return m;
}

/** Knoglernes bindingsmatricer (fra de inverse bindingsmatricer) i forhold til skelettets rod. */
function bindMatrices(doc: Awaited<ReturnType<typeof io.read>>, top: THREE.Object3D): Map<string, THREE.Matrix4> {
  const skin = doc.getRoot().listSkins()[0]!;
  const ibm = skin.getInverseBindMatrices()!;
  const meshNode = doc.getRoot().listNodes().find((n) => n.getSkin() === skin)!;
  const toTop = new THREE.Matrix4().copy(top.matrixWorld).invert().multiply(new THREE.Matrix4().fromArray(meshNode.getWorldMatrix()));
  const out = new Map<string, THREE.Matrix4>();
  skin.listJoints().forEach((j, i) => {
    out.set(j.getName(), toTop.clone().multiply(new THREE.Matrix4().fromArray(ibm.getElement(i, new Array(16))).invert()));
  });
  return out;
}

if (saveBase) {
  const doc = await io.read(files[0]!);
  const fig = buildTree(doc.getRoot().listScenes()[0]!.listChildren());
  fig.root.updateMatrixWorld(true);
  const top = fig.byName.get("pelvis")!.parent!;
  const data = Object.fromEntries([...bindMatrices(doc, top)].map(([k, m]) => [k, m.toArray().map((v) => Math.round(v * 1e6) / 1e6)]));
  fs.mkdirSync(path.dirname(BASE_BIND), { recursive: true });
  fs.writeFileSync(BASE_BIND, JSON.stringify(data, null, 0) + "\n");
  console.log(`Grundfilens bindingsstilling gemt i ${path.relative(process.cwd(), BASE_BIND)} (${Object.keys(data).length} knogler)`);
  process.exit(0);
}
const baseBind = fs.existsSync(BASE_BIND)
  ? new Map(Object.entries(JSON.parse(fs.readFileSync(BASE_BIND, "utf8")) as Record<string, number[]>).map(([k, v]) => [k, new THREE.Matrix4().fromArray(v)]))
  : null;
if (!baseBind) console.log(`(${path.basename(BASE_BIND)} findes ikke: bindingsstillingen tjekkes ikke)`);

let failed = false;
for (const file of files) {
  const doc = await io.read(file);
  const skin = doc.getRoot().listSkins()[0];
  if (!skin) {
    console.log(`${file}: ingen skin (ingen knoglebundet figur) i filen`);
    failed = true;
    continue;
  }
  const joints = skin.listJoints();
  const fig = buildTree(doc.getRoot().listScenes()[0]!.listChildren());
  const names = joints.map((j) => j.getName());
  const missing = [...animatedBones].filter((b) => !names.includes(b));
  const extra = names.filter((b) => !canon.byName.has(b));
  console.log(`\n${path.basename(file)}: ${joints.length} knogler`);
  if (missing.length) console.log(`  MANGLER animerede knogler: ${missing.join(", ")}`);
  if (extra.length) console.log(`  ekstra knogler (animeres ikke, følger forælderen): ${extra.join(", ")}`);
  // Blenders eksport tilføjer "neutral_bone" til punkter uden vægt; de står stille i luften.
  const neutral = names.indexOf("neutral_bone");

  // Bindingsstillingen: overarmens vinkel under vandret ud fra de inverse bindingsmatricer.
  const ibm = skin.getInverseBindMatrices()!;
  const bindPos = (name: string) => {
    const i = names.indexOf(name);
    if (i < 0) return null;
    const m = new THREE.Matrix4().fromArray(ibm.getElement(i, new Array(16))).invert();
    return new THREE.Vector3().setFromMatrixPosition(m);
  };
  const [ua, la] = [bindPos("upperarm_l"), bindPos("lowerarm_l")];
  if (ua && la) {
    const d = la.sub(ua);
    const deg = THREE.MathUtils.radToDeg(Math.atan2(-d.y, Math.hypot(d.x, d.z)));
    console.log(`  bindingsstilling: venstre overarm ${deg.toFixed(1)}° under vandret (${deg > 20 ? "A-positur" : "T-positur"})`);
  }

  // Afspil hvert klip på begge skeletter og sammenlign knoglerne.
  const top = fig.byName.get("pelvis")?.parent;
  const canonTop = canon.byName.get("pelvis")!.parent!;
  if (!top) {
    console.log("  MANGLER knoglen pelvis");
    failed = true;
    continue;
  }
  // Bindingsstillingen sammenlignet med grundfilens (kun vægtede knogler).
  fig.root.updateMatrixWorld(true);
  const weighted = new Set<number>();
  for (const mesh of doc.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives()) {
      const j = prim.getAttribute("JOINTS_0");
      const w = prim.getAttribute("WEIGHTS_0");
      if (!j || !w) continue;
      const jv: number[] = [];
      const wv: number[] = [];
      for (let i = 0; i < j.getCount(); i++) {
        j.getElement(i, jv);
        w.getElement(i, wv);
        for (let c = 0; c < 4; c++) if (wv[c]! > 0.01) weighted.add(jv[c]!);
      }
    }
  let bindBad = 0;
  if (neutral >= 0 && weighted.has(neutral)) {
    bindBad++;
    console.log("  FEJL: nogle punkter har ingen vægt på en rigtig knogle (eksporten har lagt dem på neutral_bone), så de står stille under animation");
  }
  if (baseBind) {
    const bind = bindMatrices(doc, top);
    const q1 = new THREE.Quaternion();
    const q2 = new THREE.Quaternion();
    const v = new THREE.Vector3();
    let worst = { v: 0, name: "" };
    for (const [i, name] of names.entries()) {
      const ref = baseBind.get(name);
      if (!ref || !weighted.has(i)) continue;
      bind.get(name)!.decompose(v, q1, v);
      ref.decompose(v, q2, v);
      const dd = THREE.MathUtils.radToDeg(q1.angleTo(q2));
      if (dd > worst.v) worst = { v: dd, name };
      if (dd > MAX_DEG && ++bindBad <= 4) console.log(`  FEJL: ${name} vender ${dd.toFixed(1)}° anderledes end i grundfilen`);
    }
    if (bindBad > 4) console.log(`  … og ${bindBad - 4} knogler mere`);
    if (bindBad) console.log("  (knoglens roll/akse er ændret, eller figuren er bundet i en anden positur end grundfilens A-positur)");
    console.log(`  bindingsstilling mod grundfilen: største afvigelse ${worst.v.toFixed(2)}° (${worst.name || "-"})`);
  }

  const figMixer = new THREE.AnimationMixer(fig.root);
  const canonMixer = new THREE.AnimationMixer(canon.root);
  let worstPos = { v: 0, where: "" };
  let worstDeg = { v: 0, where: "" };
  const qa = new THREE.Quaternion();
  const qb = new THREE.Quaternion();
  const pa = new THREE.Vector3();
  const pb = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (const clip of clips) {
    // Kun knogler, hvor klippet styrer drejningen hele vejen fra hoften og ud,
    // sammenlignes; de øvrige står i figurens egen hvilestilling (se nedenfor).
    const driven = new Set(clip.tracks.filter((t) => t.name.endsWith(".quaternion")).map((t) => t.name.split(".")[0]!));
    const fullyDriven = (o: THREE.Object3D): boolean => {
      for (let p: THREE.Object3D | null = o; p && p !== top; p = p.parent) if (!driven.has(p.name)) return false;
      return true;
    };
    const fa = figMixer.clipAction(clip);
    const ca = canonMixer.clipAction(clip);
    fa.play();
    ca.play();
    for (let k = 0; k < SAMPLES; k++) {
      const t = (clip.duration * k) / Math.max(1, SAMPLES - 1);
      figMixer.setTime(t);
      canonMixer.setTime(t);
      fig.root.updateMatrixWorld(true);
      canon.root.updateMatrixWorld(true);
      for (const name of names) {
        const a = fig.byName.get(name);
        const b = canon.byName.get(name);
        if (!a || !b) continue;
        boneMatrix(a, top).decompose(pa, qa, s);
        boneMatrix(b, canonTop).decompose(pb, qb, s);
        const dp = pa.distanceTo(pb);
        const dd = THREE.MathUtils.radToDeg(qa.angleTo(qb));
        const where = `${clip.name} t=${t.toFixed(2)} ${name}`;
        if (dp > worstPos.v) worstPos = { v: dp, where };
        if (fullyDriven(a) && dd > worstDeg.v) worstDeg = { v: dd, where };
      }
    }
    fa.stop();
    ca.stop();
    figMixer.uncacheClip(clip);
    canonMixer.uncacheClip(clip);
  }

  // Knogler med vægt, hvis hvilestilling afviger fra det kanoniske skelet, og
  // som nogle klip ikke animerer: dér vises figurens hvilestilling.
  for (const [i, name] of names.entries()) {
    const a = fig.byName.get(name);
    const b = canon.byName.get(name);
    if (!a || !b || !weighted.has(i)) continue;
    const dd = THREE.MathUtils.radToDeg(new THREE.Quaternion().fromArray(joints[i]!.getRotation()).angleTo(b.quaternion));
    const idle = clips.filter((c) => !c.tracks.some((t) => t.name === `${name}.quaternion`)).length;
    if (dd > MAX_DEG && idle > 0)
      console.log(`  bemærk: ${name} hviler ${dd.toFixed(1)}° anderledes end skelettet og animeres ikke i ${idle} klip`);
  }
  const ok = missing.length === 0 && worstDeg.v <= MAX_DEG && bindBad === 0;
  console.log(`  største afvigelse i drejning (animerede knogler): ${worstDeg.v.toFixed(2)}° (${worstDeg.where})`);
  console.log(`  største forskel i placering (proportioner, kun info): ${(worstPos.v * 1000).toFixed(1)} mm (${worstPos.where})`);
  console.log(`  ${ok ? "OK: animationerne passer" : "FEJL: animationerne passer ikke til skelettet"} (${clips.length} klip)`);
  if (!ok) failed = true;
}
process.exit(failed ? 1 : 0);

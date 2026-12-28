/**
 * Pakker de fotoscannede kampesten til Dalen: Poly Havens rock_moss_set_01 og rock_moss_set_02 (CC0) bliver til
 * public/models/realistic/boulders.glb. Hver sten får samme mål (radius 1, jorden i y = 0, så foden ligger under
 * jorden), tre detaljetrin og bagt skygge: hvor lidt himmel hvert punkt ser forbi stenen selv og jorden omkring.
 *
 *   pnpm --filter @onlinerpg/client realistic-rocks <mappe med rock_moss_set_01/ og rock_moss_set_02/ som glTF i 2K>
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO, type Primitive } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, mergeDocuments, prune, simplifyPrimitive, textureCompress, unpartition, weldPrimitive } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";
import * as THREE from "three";

const src = process.argv[2];
if (!src) throw new Error("Angiv mappen med Poly Haven-modellerne");
const OUT = path.resolve(import.meta.dirname, "../public/models/realistic/boulders.glb");
const PICK = ["rock01", "rock02", "rock04", "rock06", "rock07", "rock10", "rock11", "rock12"];
/** Trekanter i hvert detaljetrin. */
const LODS = [2600, 700, 170];
/** Så meget af stenen ligger under jorden. */
const BURIED = 0.34;
/** Toppen over jorden i forhold til radius; flade sten strækkes lidt, så de passer til kollisionens kugle. */
const TOP = [0.92, 1.25] as const;
const RAYS = 56;
/** Hvor meget af forskellen på længde og bredde der udlignes (0-1). */
const ROUNDER = 0.6;

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(path.join(src, "rock_moss_set_01/rock_moss_set_01.gltf"));
mergeDocuments(doc, await io.read(path.join(src, "rock_moss_set_02/rock_moss_set_02.gltf")));
const root = doc.getRoot();
const scene = root.listScenes()[0]!;
root.setDefaultScene(scene);

function normalise(p: Primitive) {
  const pos = p.getAttribute("POSITION")!;
  const nor = p.getAttribute("NORMAL")!;
  const [lo, hi] = [pos.getMin([]), pos.getMax([])];
  const k = 4 / (hi[0]! - lo[0]! + hi[2]! - lo[2]!);
  const height = (hi[1]! - lo[1]!) * k;
  // De aflange sten gøres lidt rundere, så de passer til kollisionen, som er en kugle.
  const kx = k * (4 / k / 2 / (hi[0]! - lo[0]!)) ** ROUNDER;
  const kz = k * (4 / k / 2 / (hi[2]! - lo[2]!)) ** ROUNDER;
  const top = height * (1 - BURIED);
  const stretch = Math.min(Math.max(top, TOP[0]), TOP[1]) / top;
  const v = [0, 0, 0];
  for (let i = 0; i < pos.getCount(); i++) {
    pos.getElement(i, v);
    pos.setElement(i, [(v[0]! - (lo[0]! + hi[0]!) / 2) * kx, ((v[1]! - lo[1]!) * k - height * BURIED) * stretch, (v[2]! - (lo[2]! + hi[2]!) / 2) * kz]);
    nor.getElement(i, v);
    const n = new THREE.Vector3(v[0]! / kx, v[1]! / (k * stretch), v[2]! / kz).normalize();
    nor.setElement(i, [n.x, n.y, n.z]);
  }
}

/** En kopi med egne punkter, så detaljetrinene ikke deler dem. */
function clonePrimitive(p: Primitive): Primitive {
  const c = p.clone();
  c.setIndices(p.getIndices()!.clone());
  for (const name of p.listSemantics()) c.setAttribute(name, p.getAttribute(name)!.clone());
  return c;
}

/** Bagt skygge: stråler over halvkuglen, der rammer stenen eller jorden. */
function bake(p: Primitive, solid: Float32Array) {
  const pos = p.getAttribute("POSITION")!;
  const nor = p.getAttribute("NORMAL")!;
  const out = new Float32Array(pos.getCount());
  const [o, n, d, t, b, up] = Array.from({ length: 6 }, () => new THREE.Vector3()) as [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3];
  for (let i = 0; i < out.length; i++) {
    o.fromArray(pos.getElement(i, []));
    n.fromArray(nor.getElement(i, [])).normalize();
    up.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0);
    t.crossVectors(up, n).normalize();
    b.crossVectors(n, t);
    o.addScaledVector(n, 0.012);
    let open = 0;
    for (let r = 0; r < RAYS; r++) {
      const s = Math.sqrt((r + 0.5) / RAYS);
      const a = r * 2.39996;
      d.copy(n).multiplyScalar(Math.sqrt(1 - s * s)).addScaledVector(t, Math.cos(a) * s).addScaledVector(b, Math.sin(a) * s);
      // Jorden rundt om stenen skygger nedefra, men giver lidt lys igen.
      if (d.y < 0 && (o.y < 0 || -o.y / d.y < 2.2)) {
        open += 0.22;
        continue;
      }
      if (!hits(o, d, solid)) open++;
    }
    out[i] = open / RAYS;
  }
  p.setAttribute("_AO", doc.createAccessor().setType("SCALAR").setArray(out).setBuffer(root.listBuffers()[0]!));
}

function hits(o: THREE.Vector3, d: THREE.Vector3, tri: Float32Array): boolean {
  for (let i = 0; i < tri.length; i += 9) {
    const [ax, ay, az] = [tri[i]!, tri[i + 1]!, tri[i + 2]!];
    const [e1x, e1y, e1z, e2x, e2y, e2z] = [tri[i + 3]! - ax, tri[i + 4]! - ay, tri[i + 5]! - az, tri[i + 6]! - ax, tri[i + 7]! - ay, tri[i + 8]! - az];
    const [px, py, pz] = [d.y * e2z - d.z * e2y, d.z * e2x - d.x * e2z, d.x * e2y - d.y * e2x];
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-9) continue;
    const [sx, sy, sz] = [o.x - ax, o.y - ay, o.z - az];
    const u = (sx * px + sy * py + sz * pz) / det;
    if (u < 0 || u > 1) continue;
    const [qx, qy, qz] = [sy * e1z - sz * e1y, sz * e1x - sx * e1z, sx * e1y - sy * e1x];
    const v = (d.x * qx + d.y * qy + d.z * qz) / det;
    if (v < 0 || u + v > 1) continue;
    if ((e2x * qx + e2y * qy + e2z * qz) / det > 0.01) return true;
  }
  return false;
}

const soup = (p: Primitive) => {
  const pos = p.getAttribute("POSITION")!;
  return Float32Array.from([...p.getIndices()!.getArray()!].flatMap((i) => pos.getElement(i, [])));
};

const nodes = root.listNodes().filter((n) => n.getMesh());
for (const node of nodes) {
  const id = PICK.find((k) => node.getName().endsWith(k));
  if (id) {
    const whole = node.getMesh()!.listPrimitives()[0]!;
    whole.setAttribute("TANGENT", null);
    normalise(whole);
    weldPrimitive(whole);
    const total = whole.getIndices()!.getCount() / 3;
    const sizes: number[] = [];
    let solid: Float32Array | null = null;
    LODS.forEach((want, lod) => {
      const p = clonePrimitive(whole);
      simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: Math.min(1, want / total), error: 0.08, lockBorder: false });
      // Skyggen regnes mod mellemtrinnet; det er rigeligt og meget hurtigere.
      if (!solid) {
        const caster = clonePrimitive(whole);
        simplifyPrimitive(caster, { simplifier: MeshoptSimplifier, ratio: Math.min(1, 900 / total), error: 0.08, lockBorder: false });
        solid = soup(caster);
        caster.dispose();
      }
      bake(p, solid);
      sizes.push(p.getIndices()!.getCount() / 3);
      scene.addChild(doc.createNode(`${id}_${lod}`).setMesh(doc.createMesh(`${id}_${lod}`).addPrimitive(p)));
    });
    console.log(id, sizes.join(" / "), "top", whole.getAttribute("POSITION")!.getMax([])[1]!.toFixed(2));
  }
  node.dispose();
}
for (const m of root.listMaterials()) m.setMetallicRoughnessTexture(null).setOcclusionTexture(null).setMetallicFactor(0).setRoughnessFactor(0.9);
await doc.transform(unpartition(), dedup(), prune({ keepAttributes: true }), textureCompress({ encoder: sharp, targetFormat: "webp", resize: [2048, 2048], quality: 80 }), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
doc.createExtension(EXTMeshoptCompression).setRequired(true);
await io.write(OUT, doc);
console.log(`boulders.glb: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB, ${root.listMaterials().length} materialer, ${root.listTextures().length} teksturer`);

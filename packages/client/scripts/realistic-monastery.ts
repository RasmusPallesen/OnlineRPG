/**
 * Pakker klosteret fra Blender: art/monastery/monastery.glb (bygget af scripts/blender/build_monastery.py -- --export)
 * bliver til public/models/realistic/monastery.glb med meshopt-komprimeret geometri og WebP-teksturer. Farvekanalen
 * COLOR_0 (skygge, højde over jorden, tone pr. sten) beholdes; shaderen i src/engine/ruinMaterial.ts læser den.
 *
 *   pnpm --filter @onlinerpg/client realistic-monastery
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "art/monastery/monastery.glb");
const OUT = path.join(ROOT, "public/models/realistic/monastery.glb");

if (!fs.existsSync(SRC)) {
  console.error(`mangler ${SRC}; kør først build_monastery.py med -- --export`);
  process.exit(1);
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(SRC);
await doc.transform(
  dedup(),
  weld(),
  prune({ keepLeaves: false, keepAttributes: true }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 80 }),
  meshopt({ encoder: MeshoptEncoder, level: "medium" }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
await io.write(OUT, doc);

console.log(`monastery.glb: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const p = mesh.listPrimitives();
  console.log(`  ${node.getName()}: ${p.reduce((n, q) => n + (q.getIndices()?.getCount() ?? 0) / 3, 0)} trekanter, ${p[0]!.listSemantics().join(" ")}`);
}

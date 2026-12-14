/**
 * Pakker byggesættet til Frostplateauet fra Blender: art/frost/frost_kit.glb
 * (bygget af scripts/blender/build_frost.py -- --export) bliver til
 * public/models/realistic/frost_kit.glb med meshopt-komprimeret geometri og
 * WebP-teksturer (højst 1024 px). Farvekanalen COLOR_0 (vind, himmel, AO)
 * beholdes. Scriptet skriver også src/engine/frostKit.ts, så klienten ved,
 * at sættet findes.
 *
 *   pnpm --filter @onlinerpg/client realistic-frost
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "art/frost/frost_kit.glb");
const OUT = path.join(ROOT, "public/models/realistic/frost_kit.glb");

if (!fs.existsSync(SRC)) {
  console.error(`mangler ${SRC}; kør først build_frost.py med -- --export`);
  process.exit(1);
}

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

const doc = await io.read(SRC);
await doc.transform(
  dedup(),
  weld(),
  prune({ keepLeaves: false }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 82 }),
  meshopt({ encoder: MeshoptEncoder, level: "medium" }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await io.write(OUT, doc);

console.log(`frost_kit.glb: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh();
  if (!mesh) continue;
  const tris = mesh.listPrimitives().reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  console.log(`  ${node.getName()}: ${tris} trekanter, ${mesh.listPrimitives().length} materialer`);
}
console.log(`  ${doc.getRoot().listTextures().length} teksturer`);

fs.writeFileSync(
  path.join(ROOT, "src/engine/frostKit.ts"),
  "// Skrevet af scripts/realistic-frost.ts; ret den ikke i hånden.\n/** Findes byggesættet til Frostplateauet (public/models/realistic/frost_kit.glb)? */\nexport const FROST_KIT = true;\n",
);

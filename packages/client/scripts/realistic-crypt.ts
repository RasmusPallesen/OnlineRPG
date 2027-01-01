/**
 * Pakker en krypt fra Blender til spillet: art/<zone>/<zone>.glb (uden argument den gamle krypt; bygget af
 * scripts/blender/build_crypt.py -- --export) bliver til
 * public/models/realistic/<zone>.glb med meshopt-komprimeret geometri og
 * WebP-teksturer (højst 1024 px).
 *
 *   pnpm --filter @onlinerpg/client realistic-crypt [catacombs]
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const ID = process.argv[2] === "catacombs" ? "catacombs" : "crypt";
const SRC = path.join(ROOT, `art/${ID}/${ID}.glb`);
const OUT = path.join(ROOT, `public/models/realistic/${ID}.glb`);

if (!fs.existsSync(SRC)) {
  console.error(`mangler ${SRC}; kør først build_crypt.py med -- --export`);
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
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 80 }),
  meshopt({ encoder: MeshoptEncoder, level: "medium" }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await io.write(OUT, doc);

const prims = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives());
const tris = prims.reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const textures = doc.getRoot().listTextures();
console.log(
  `${ID}.glb: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB, ${tris} trekanter, ` +
    `${prims.length} tegnekald, ${textures.length} teksturer`,
);

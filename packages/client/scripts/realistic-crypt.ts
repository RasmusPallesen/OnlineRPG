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
// Teksturkoordinater rundes til 1/1024 af teksturen (højst 4 mm); så fylder de under det halve efter pakning.
for (const mesh of doc.getRoot().listMeshes())
  for (const prim of mesh.listPrimitives()) {
    const uv = prim.getAttribute("TEXCOORD_0")?.getArray();
    if (ID !== "catacombs") continue;
    if (uv instanceof Float32Array) uv.forEach((v, i) => (uv[i] = Math.round(v * 1024) / 1024));
    // Den bagte skygge i 64 trin pr. farve; forskellen kan ikke ses, men bittesmå udsving fylder meget.
    const color = prim.getAttribute("COLOR_0")?.getArray();
    if (color instanceof Uint16Array) color.forEach((v, i) => (color[i] = i % 4 === 3 ? v : Math.round((v / 65535) * 63) * 1040));
    if (color instanceof Uint8Array) color.forEach((v, i) => (color[i] = i % 4 === 3 ? v : Math.round((v / 255) * 63) * 4));
  }
await doc.transform(
  dedup(),
  weld(),
  prune({ keepLeaves: false }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 80 }),
  meshopt({ encoder: MeshoptEncoder, level: ID === "catacombs" ? "high" : "medium" }),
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

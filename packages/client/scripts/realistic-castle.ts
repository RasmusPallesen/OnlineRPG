/**
 * Pakker en etage af Vampyrfyrstens slot fra Blender til spillet: art/castle/castle_<etage>.glb (bygget af
 * scripts/blender/build_castle.py -- --export) bliver til public/models/realistic/castle_<etage>.glb med
 * GPU-instanser af byggesættet (EXT_mesh_gpu_instancing), meshopt-komprimeret geometri og WebP-teksturer
 * (højst 1024 px).
 *
 *   pnpm --filter @onlinerpg/client realistic-castle            (stueetagen)
 *   pnpm --filter @onlinerpg/client realistic-castle -- first   (en anden etage)
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, instance, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const floor = process.argv.slice(2).find((a) => a !== "--") ?? "ground";
const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, `art/castle/castle_${floor}.glb`);
const OUT = path.join(ROOT, `public/models/realistic/castle_${floor}.glb`);

if (!fs.existsSync(SRC)) {
  console.error(`mangler ${SRC}; kør først build_castle.py med -- --export`);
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
  // Møbler, fakler og udsmykning er det samme mesh mange gange: tegn dem som instanser.
  instance({ min: 2 }),
  weld(),
  prune({ keepLeaves: false }),
  textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 80 }),
  meshopt({ encoder: MeshoptEncoder, level: "medium" }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
await io.write(OUT, doc);

const root = doc.getRoot();
const prims = root.listMeshes().flatMap((m) => m.listPrimitives());
const tris = prims.reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
const sizeMB = fs.statSync(OUT).size / 1e6;
console.log(
  `castle_${floor}.glb: ${sizeMB.toFixed(2)} MB, ${root.listMeshes().length} meshes, ${tris} unikke trekanter, ` +
    `${prims.length} tegnekald før instancering, ${root.listTextures().length} teksturer`,
);
// Budget (docs/design/07-grafik-og-blender.md): en etage må højst fylde ca. 6 MB pakket.
if (sizeMB > 6.5) {
  console.error(`for stor: ${sizeMB.toFixed(2)} MB (budget ca. 6 MB)`);
  process.exit(1);
}

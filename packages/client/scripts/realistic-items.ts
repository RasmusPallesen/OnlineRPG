/**
 * Pakker de realistiske genstande (våben, skjolde, bøger, hjelme) til spillet:
 * hver art/items/<model>.glb (bygget af scripts/blender/build_items.py) bliver
 * til public/models/realistic/items/<model>.glb med meshopt-komprimeret
 * geometri og WebP-teksturer (farve, normalmap og ORM, evt. glød).
 *
 *   pnpm --filter @onlinerpg/client realistic-items
 *
 * <model> er genstandens visual.model (fx 1h_sword), samme navn som KayKit-
 * filen i public/models/items. Scriptet skriver src/engine/realisticItems.ts
 * med listen, så klienten ved, hvilke genstande der findes i den realistiske stil.
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress, weld } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";
import { isSetModel } from "@onlinerpg/shared";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "art/items");
const OUT = path.join(ROOT, "public/models/realistic/items");
const LIST = path.join(ROOT, "src/engine/realisticItems.ts");
const KAYKIT = path.join(ROOT, "public/models/items");
/** Modeller uden KayKit-fil af samme navn (reservemodel i klienten: KAYKIT_STAND_IN i assets.ts). */
const KUN_REALISTISK = new Set(["2h_bow", "2h_spear", "2h_lance", "2h_double_axe", "torch", "felling_axe", "pickaxe"]);

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

fs.mkdirSync(OUT, { recursive: true });
const models: string[] = [];
let total = 0;
for (const file of fs.readdirSync(SRC).filter((f) => f.endsWith(".glb")).sort()) {
  const name = path.basename(file, ".glb");
  if (!fs.existsSync(path.join(KAYKIT, file)) && !KUN_REALISTISK.has(name) && !isSetModel(name)) {
    console.log(`${file}: springes over (ingen genstand bruger modellen ${name}; se visual.model i items.ts)`);
    continue;
  }
  const doc = await io.read(path.join(SRC, file));
  await doc.transform(
    dedup(),
    weld(),
    prune({ keepLeaves: false }),
    // Skygge, ruhed og metal er bløde flader: halv størrelse kan ikke ses, men sparer grafikhukommelse.
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(occlusion|metallicRoughness)/, resize: [512, 512], quality: 85 }),
    textureCompress({ encoder: sharp, targetFormat: "webp", slots: /^(?!occlusion|metallicRoughness)/, resize: [1024, 1024], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  const out = path.join(OUT, file);
  await io.write(out, doc);
  const tris = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  total += fs.statSync(out).size;
  console.log(`${file.padEnd(30)} ${(fs.statSync(out).size / 1024).toFixed(0).padStart(3)} KB, ${tris} trekanter`);
  models.push(name);
}

for (const file of fs.readdirSync(OUT)) {
  if (file.endsWith(".glb") && !models.includes(path.basename(file, ".glb"))) fs.rmSync(path.join(OUT, file));
}

fs.writeFileSync(
  LIST,
  `// Skrevet af scripts/realistic-items.ts – ret ikke i hånden.\n` +
    `/** Genstandsmodeller, der findes i den realistiske stil (public/models/realistic/items/). */\n` +
    `export const REALISTIC_ITEM_MODELS: readonly string[] = ${JSON.stringify(models)};\n`,
);
console.log(`\n${models.length} genstande i den realistiske stil, ${(total / 1024).toFixed(0)} KB i alt`);

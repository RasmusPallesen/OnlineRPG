/**
 * Pakker monstrene til den realistiske stil: hver art/monsters/<model>.glb
 * (eksporteret fra Blender med scripts/blender/bind_and_export.py) bliver til
 * public/models/realistic/monsters/<model>.glb med teksturer som WebP (højst
 * 1024 px) og meshopt-komprimeret geometri, ligesom figurerne.
 *
 *   pnpm --filter @onlinerpg/client realistic-monsters
 *
 * <model> er monstrets model i spillet (fx skeleton_warrior, som kaptajnen,
 * kongen, ridderen og benbryderen også bruger). Scriptet skriver også
 * src/engine/realisticMonsters.ts med listen over pakkede modeller, så
 * klienten ved, hvilke monstre der findes i den realistiske stil. Filer, der
 * ikke er bundet til skelettet, springes over.
 */
import fs from "node:fs";
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const ROOT = path.resolve(import.meta.dirname, "..");
const SRC = path.join(ROOT, "art/monsters");
const OUT = path.join(ROOT, "public/models/realistic/monsters");
const LIST = path.join(ROOT, "src/engine/realisticMonsters.ts");
/** Filer i art/monsters, der ikke er monstre. */
const SKIP = new Set(["monster_base_test"]);

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

fs.mkdirSync(OUT, { recursive: true });
const models: string[] = [];
for (const file of fs.readdirSync(SRC).filter((f) => f.endsWith(".glb")).sort()) {
  const name = path.basename(file, ".glb");
  if (SKIP.has(name)) continue;
  if (!/^[a-z0-9_]+$/.test(name)) {
    console.log(`${file}: springes over (navnet skal være monstrets model, fx skeleton_warrior)`);
    continue;
  }
  const doc = await io.read(path.join(SRC, file));
  const skins = doc.getRoot().listSkins();
  if (skins.length === 0) {
    console.log(`${file}: springes over (ikke bundet til skelettet; kør bind_and_export.py)`);
    continue;
  }
  await doc.transform(
    dedup(),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 85 }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  doc.createExtension(EXTMeshoptCompression).setRequired(true);
  const out = path.join(OUT, file);
  await io.write(out, doc);
  const tris = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
  console.log(`${file}: ${(fs.statSync(path.join(SRC, file)).size / 1024).toFixed(0)} KB → ${(fs.statSync(out).size / 1024).toFixed(0)} KB, ${tris} trekanter`);
  models.push(name);
}

// Pakkede filer, hvis kilde er fjernet, fjernes også.
for (const file of fs.readdirSync(OUT)) {
  if (file.endsWith(".glb") && !models.includes(path.basename(file, ".glb"))) fs.rmSync(path.join(OUT, file));
}

fs.writeFileSync(
  LIST,
  `// Skrevet af scripts/realistic-monsters.ts – ret ikke i hånden.\n` +
    `/** Monstermodeller, der findes i den realistiske stil (public/models/realistic/monsters/). */\n` +
    `export const REALISTIC_MONSTER_MODELS: readonly string[] = ${JSON.stringify(models)};\n`,
);
console.log(`\n${models.length} monstre i den realistiske stil: ${models.join(", ") || "ingen"}`);

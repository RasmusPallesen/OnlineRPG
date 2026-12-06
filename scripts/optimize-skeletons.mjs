// Optimerer KayKit Skeletons-figurerne (CC0) til monstre i klienten.
// Skeletterne har samme skelet som eventyrerne, så de genbruger
// animations.glb. Her gemmes kun modellerne (uden animationer), de få
// skelet-specifikke animationer og de våben, monstrene bærer.
//
// Brug: node scripts/optimize-skeletons.mjs <sti til .../kaykit_character_pack_skeletons>
// Kilde: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, resample } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import fs from "node:fs";
import path from "node:path";

const CHARACTERS = ["Skeleton_Minion", "Skeleton_Warrior", "Skeleton_Rogue", "Skeleton_Mage"];
const WEAPONS = [
  "Skeleton_Blade",
  "Skeleton_Axe",
  "Skeleton_Shield_Large_A",
  "Skeleton_Shield_Large_B",
  "Skeleton_Shield_Small_A",
  "Skeleton_Crossbow",
  "Skeleton_Staff",
];
const KEEP_ANIMATIONS = new Set(["Spawn_Ground_Skeletons", "Death_C_Skeletons", "Idle_Combat", "Walking_D_Skeletons"]);

const [srcDir] = process.argv.slice(2);
if (!srcDir) {
  console.error("Angiv stien til mappen kaykit_character_pack_skeletons");
  process.exit(1);
}
const outDir = path.resolve("packages/client/public/models/monsters");
fs.mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

function disposeAnimation(anim) {
  for (const sampler of anim.listSamplers()) sampler.dispose();
  for (const channel of anim.listChannels()) channel.dispose();
  anim.dispose();
}

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const compress = () => meshopt({ encoder: MeshoptEncoder, level: "medium" });

for (const name of CHARACTERS) {
  const src = path.join(srcDir, "Characters/gltf", `${name}.glb`);
  const doc = await io.read(src);
  for (const anim of doc.getRoot().listAnimations()) disposeAnimation(anim);
  await doc.transform(prune({ keepLeaves: true }), dedup(), compress());
  const out = path.join(outDir, `${name.toLowerCase()}.glb`);
  await io.write(out, doc);
  console.log(`${name}: ${kb(fs.statSync(src).size)} -> ${kb(fs.statSync(out).size)}`);
}

for (const name of WEAPONS) {
  const doc = await io.read(path.join(srcDir, "Assets/gltf", `${name}.gltf`));
  await doc.transform(prune(), dedup(), compress());
  const out = path.join(outDir, `${name.toLowerCase()}.glb`);
  await io.write(out, doc);
  console.log(`${name}: ${kb(fs.statSync(out).size)}`);
}

// Skelet-specifikke animationer (opvågning, død, kampstilling).
{
  const doc = await io.read(path.join(srcDir, "Characters/gltf", "Skeleton_Minion.glb"));
  for (const anim of doc.getRoot().listAnimations()) {
    if (!KEEP_ANIMATIONS.has(anim.getName())) disposeAnimation(anim);
  }
  for (const node of doc.getRoot().listNodes()) node.setMesh(null).setSkin(null);
  for (const mesh of doc.getRoot().listMeshes()) mesh.dispose();
  for (const tex of doc.getRoot().listTextures()) tex.dispose();
  await doc.transform(prune(), dedup(), resample(), compress());
  const out = path.join(outDir, "skeleton-animations.glb");
  await io.write(out, doc);
  console.log(`skeleton-animations.glb: ${kb(fs.statSync(out).size)}`);
}

fs.copyFileSync(path.join(srcDir, "..", "..", "LICENSE.txt"), path.join(outDir, "LICENSE-KayKit-Skeletons.txt"));

// Laver én lille model pr. genstand (våben, skjold, hat), så både spillere
// og monstre kan bære alt: modellen hænges på en knogle (handslot.r,
// handslot.l eller head). Eventyrernes våben og hatte ligger inde i
// figurfilerne og trækkes ud her med deres placering i forhold til knoglen;
// skeletternes våben findes som separate filer.
//
// Brug: node scripts/optimize-items.mjs <.../kaykit_character_pack_adventures> <.../kaykit_character_pack_skeletons>
// Kilder (CC0):
//   https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0
//   https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import fs from "node:fs";
import path from "node:path";

/** Dele inde i figurfilerne: fil → nodenavne. */
const PARTS = {
  "Characters/gltf/Knight.glb": [
    "1H_Sword", "2H_Sword", "Badge_Shield", "Rectangle_Shield", "Round_Shield", "Spike_Shield", "Knight_Helmet",
  ],
  "Characters/gltf/Barbarian.glb": ["1H_Axe", "1H_Axe_Offhand", "2H_Axe", "Barbarian_Round_Shield", "Barbarian_Hat"],
  "Characters/gltf/Mage.glb": ["1H_Wand", "2H_Staff", "Spellbook", "Spellbook_open", "Mage_Hat"],
  "Characters/gltf/Rogue.glb": ["Knife", "Knife_Offhand", "1H_Crossbow"],
};
const SKELETON_PARTS = {
  "Characters/gltf/Skeleton_Warrior.glb": ["Skeleton_Warrior_Helmet"],
  "Characters/gltf/Skeleton_Mage.glb": ["Skeleton_Mage_Hat"],
  "Characters/gltf/Skeleton_Rogue.glb": ["Skeleton_Rogue_Hood"],
};
const SKELETON_FILES = [
  "Skeleton_Blade", "Skeleton_Axe", "Skeleton_Crossbow", "Skeleton_Staff",
  "Skeleton_Shield_Large_A", "Skeleton_Shield_Large_B", "Skeleton_Shield_Small_A", "Skeleton_Shield_Small_B",
];

const [adventurers, skeletons] = process.argv.slice(2);
if (!adventurers || !skeletons) {
  console.error("Angiv stierne til kaykit_character_pack_adventures og kaykit_character_pack_skeletons");
  process.exit(1);
}
const outDir = path.resolve("packages/client/public/models/items");
fs.mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const compress = () => meshopt({ encoder: MeshoptEncoder, level: "medium" });
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

async function write(doc, name) {
  await doc.transform(prune(), dedup(), compress());
  const out = path.join(outDir, `${name.toLowerCase()}.glb`);
  await io.write(out, doc);
  console.log(`${name}: ${kb(fs.statSync(out).size)}`);
}

/** Gemmer én node (med dens lokale placering i forhold til knoglen) som sin egen fil. */
async function extract(file, nodeName) {
  const doc = await io.read(file);
  const root = doc.getRoot();
  const target = root.listNodes().find((n) => n.getName() === nodeName);
  if (!target) throw new Error(`${nodeName} findes ikke i ${file}`);
  for (const anim of root.listAnimations()) {
    for (const s of anim.listSamplers()) s.dispose();
    for (const c of anim.listChannels()) c.dispose();
    anim.dispose();
  }
  for (const n of root.listNodes()) if (n.listChildren().includes(target)) n.removeChild(target);
  const scene = root.listScenes()[0];
  for (const child of scene.listChildren()) scene.removeChild(child);
  scene.addChild(target);
  for (const skin of root.listSkins()) skin.dispose();
  const keep = new Set();
  target.traverse((n) => keep.add(n));
  for (const n of root.listNodes()) if (!keep.has(n)) n.dispose();
  await write(doc, nodeName);
}

for (const [file, names] of Object.entries(PARTS)) {
  for (const name of names) await extract(path.join(adventurers, file), name);
}
for (const [file, names] of Object.entries(SKELETON_PARTS)) {
  for (const name of names) await extract(path.join(skeletons, file), name);
}
for (const name of SKELETON_FILES) {
  await write(await io.read(path.join(skeletons, "Assets/gltf", `${name}.gltf`)), name);
}

// Optimerer landsbyens bygninger og rekvisitter fra KayKit Medieval Hexagon
// Pack (CC0): én lille glb pr. model i packages/client/public/models/village.
// Modellerne er i "brætspilsskala" (et hus er ca. 1 m), så spillet skalerer
// dem op (se VILLAGE_SCALE i shared/src/world/village.ts).
//
// Brug: node scripts/optimize-village.mjs <.../kaykit_medieval_hexagon_pack>
// Kilde: https://github.com/KayKit-Game-Assets/KayKit-Medieval-Hexagon-Pack-1.0
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import fs from "node:fs";
import path from "node:path";

/** Kildefil (under Assets/gltf) → navn i spillet. */
const MODELS = {
  "buildings/red/building_tavern_red": "tavern",
  "buildings/red/building_home_A_red": "home_a",
  "buildings/red/building_home_B_red": "home_b",
  "buildings/red/building_market_red": "market",
  "buildings/red/building_blacksmith_red": "blacksmith",
  "buildings/red/building_well_red": "well",
  "buildings/red/building_church_red": "church",
  "buildings/red/building_windmill_red": "windmill",
  "buildings/neutral/fence_wood_straight": "fence",
  "decoration/props/barrel": "barrel",
  "decoration/props/crate_A_big": "crate",
  "decoration/props/crate_B_small": "crate_small",
  "decoration/props/sack": "sack",
  "decoration/props/wheelbarrow": "wheelbarrow",
  "decoration/props/tent": "tent",
  "decoration/props/weaponrack": "weaponrack",
  "decoration/props/flag_red": "flag",
  "decoration/props/bucket_water": "bucket",
  "decoration/props/resource_lumber": "lumber",
  "decoration/props/target": "target",
};

const [src] = process.argv.slice(2);
if (!src) {
  console.error("Angiv stien til kaykit_medieval_hexagon_pack");
  process.exit(1);
}
const outDir = path.resolve("packages/client/public/models/village");
fs.mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

let total = 0;
for (const [file, name] of Object.entries(MODELS)) {
  const doc = await io.read(path.join(src, "Assets/gltf", `${file}.gltf`));
  await doc.transform(prune(), dedup(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const out = path.join(outDir, `${name}.glb`);
  await io.write(out, doc);
  total += fs.statSync(out).size;
  console.log(`${name}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
}
console.log(`I alt ${(total / 1024).toFixed(0)} KB`);
const license = fs.readdirSync(path.join(src, "../..")).find((f) => f.startsWith("LICENSE"));
if (license) fs.copyFileSync(path.join(src, "../..", license), path.join(outDir, "LICENSE-KayKit-Medieval-Hexagon.txt"));

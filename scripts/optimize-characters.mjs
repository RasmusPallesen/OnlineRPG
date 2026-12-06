// Optimerer KayKit Adventurers-figurer (CC0) til brug i klienten.
// Alle figurer deler samme skelet, så animationerne gemmes én gang i
// animations.glb, og figurfilerne indeholder kun mesh, skelet og tekstur.
// Ubrugte animationer fjernes, keyframes resamples, og alt komprimeres med Meshopt.
//
// Brug: node scripts/optimize-characters.mjs <sti til KayKit .../Characters/gltf>
// Kilde: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0
import { NodeIO } from "@gltf-transform/core";
import { EXTMeshoptCompression, KHRMeshQuantization } from "@gltf-transform/extensions";
import { dedup, meshopt, prune, resample } from "@gltf-transform/functions";
import { MeshoptEncoder } from "meshoptimizer";
import fs from "node:fs";
import path from "node:path";

const CHARACTERS = ["Knight", "Barbarian", "Mage", "Rogue"];

// Animationer vi bruger (bevægelse, kamp) eller forventer at bruge snart.
const KEEP_ANIMATIONS = new Set([
  "Idle", "Unarmed_Idle", "Walking_A", "Walking_Backwards", "Running_A",
  "Running_Strafe_Left", "Running_Strafe_Right",
  "Jump_Start", "Jump_Idle", "Jump_Land",
  "Hit_A", "Hit_B", "Death_A", "Death_A_Pose",
  "1H_Melee_Attack_Chop", "1H_Melee_Attack_Slice_Horizontal", "1H_Melee_Attack_Slice_Diagonal",
  "2H_Melee_Attack_Chop", "2H_Melee_Attack_Spin", "Dualwield_Melee_Attack_Stab",
  "Spellcast_Shoot", "Spellcast_Long", "Spellcast_Raise", "1H_Ranged_Shoot",
  "Unarmed_Melee_Attack_Punch_A", "Unarmed_Melee_Attack_Punch_B",
  "Block", "Cheer", "Interact", "PickUp", "Sit_Floor_Down", "Sit_Floor_Idle", "Sit_Floor_StandUp",
]);

const [srcDir] = process.argv.slice(2);
if (!srcDir) {
  console.error("Angiv stien til KayKit-mappen Characters/gltf");
  process.exit(1);
}
const outDir = path.resolve("packages/client/public/models/characters");
fs.mkdirSync(outDir, { recursive: true });

await MeshoptEncoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ "meshopt.encoder": MeshoptEncoder });

/**
 * Sletter en animation inkl. samplers og channels, så prune() bagefter kan
 * fjerne keyframe-data der ikke længere bruges (accessors kan deles mellem
 * animationer, så de må ikke slettes direkte).
 */
function disposeAnimation(anim) {
  for (const sampler of anim.listSamplers()) sampler.dispose();
  for (const channel of anim.listChannels()) channel.dispose();
  anim.dispose();
}

const kb = (n) => `${(n / 1024).toFixed(0)} KB`;
const optimize = [prune(), dedup(), resample(), meshopt({ encoder: MeshoptEncoder, level: "medium" })];

for (const name of CHARACTERS) {
  const src = path.join(srcDir, `${name}.glb`);
  const doc = await io.read(src);
  for (const anim of doc.getRoot().listAnimations()) disposeAnimation(anim);
  // Skelettet bevares, selvom der ikke er animationer tilbage.
  await doc.transform(prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const out = path.join(outDir, `${name.toLowerCase()}.glb`);
  await io.write(out, doc);
  console.log(`${name}: ${kb(fs.statSync(src).size)} -> ${kb(fs.statSync(out).size)}`);
}

// Fælles animationsfil: tag Knight, fjern alt geometri og overflødige animationer.
{
  const doc = await io.read(path.join(srcDir, "Knight.glb"));
  for (const anim of doc.getRoot().listAnimations()) {
    if (!KEEP_ANIMATIONS.has(anim.getName())) disposeAnimation(anim);
  }
  for (const node of doc.getRoot().listNodes()) node.setMesh(null).setSkin(null);
  for (const mesh of doc.getRoot().listMeshes()) mesh.dispose();
  for (const tex of doc.getRoot().listTextures()) tex.dispose();
  await doc.transform(...optimize);
  const out = path.join(outDir, "animations.glb");
  await io.write(out, doc);
  console.log(`animations.glb: ${kb(fs.statSync(out).size)} (${doc.getRoot().listAnimations().length} animationer)`);
}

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
import zlib from "node:zlib";

const CHARACTERS = ["Knight", "Barbarian", "Mage", "Rogue"];
/** Præsten er den hættede skygge med en omfarvet tekstur (pakken har ingen præst). */
const PRIEST_SOURCE = "Rogue_Hooded";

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

// --- Et minimalt PNG-værktøj (8-bit RGBA uden interlace, som KayKits teksturer) ---

function decodePng(buf) {
  let pos = 8;
  let width = 0;
  let height = 0;
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos);
    const type = buf.toString("ascii", pos + 4, pos + 8);
    const data = buf.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6 || data[12] !== 0) throw new Error("Kun 8-bit RGBA uden interlace");
    } else if (type === "IDAT") idat.push(data);
    pos += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let x = 0; x < stride; x++) {
      const v = raw[y * (stride + 1) + 1 + x];
      const a = x >= 4 ? px[y * stride + x - 4] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= 4 && y > 0 ? px[(y - 1) * stride + x - 4] : 0;
      const p = a + b - c;
      const paeth =
        Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      const pred = [0, a, b, (a + b) >> 1, paeth][filter];
      px[y * stride + x] = (v + pred) & 0xff;
    }
  }
  return { width, height, px };
}

function encodePng({ width, height, px }) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, 6, 0, 0, 0], 8);
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) px.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * Skyggens grønne stof bliver til hvid uld, og den mørke blågrønne kant til
 * guld. Lysstyrken bevares, så teksturens skygger og gradienter er intakte.
 */
function priestTexture(png) {
  const img = decodePng(png);
  const { px } = img;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i] / 255;
    const g = px[i + 1] / 255;
    const b = px[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (max === 0 || (max - min) / max < 0.35) continue;
    // Grønne/blågrønne nuancer (hue ca. 120–200°).
    let hue = 0;
    if (max === g) hue = 60 * ((b - r) / (max - min) + 2);
    else if (max === b) hue = 60 * ((r - g) / (max - min) + 4);
    else continue;
    if (hue < 120 || hue > 200) continue;
    const [tr, tg, tb] = hue > 165 && max < 0.6 ? [214, 172, 72] : [246, 240, 224];
    const shade = hue > 165 && max < 0.6 ? 0.55 + max : 0.62 + 0.45 * max;
    px[i] = Math.min(255, tr * shade);
    px[i + 1] = Math.min(255, tg * shade);
    px[i + 2] = Math.min(255, tb * shade);
  }
  return encodePng(img);
}

async function writeCharacter(source, outName, adjust) {
  const src = path.join(srcDir, `${source}.glb`);
  const doc = await io.read(src);
  for (const anim of doc.getRoot().listAnimations()) disposeAnimation(anim);
  adjust?.(doc);
  // Skelettet bevares, selvom der ikke er animationer tilbage.
  await doc.transform(prune({ keepLeaves: true }), dedup(), meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  const out = path.join(outDir, `${outName}.glb`);
  await io.write(out, doc);
  console.log(`${source} -> ${outName}: ${kb(fs.statSync(src).size)} -> ${kb(fs.statSync(out).size)}`);
}

for (const name of CHARACTERS) await writeCharacter(name, name.toLowerCase());
await writeCharacter(PRIEST_SOURCE, "priest", (doc) => {
  for (const tex of doc.getRoot().listTextures()) tex.setImage(priestTexture(Buffer.from(tex.getImage())));
});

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

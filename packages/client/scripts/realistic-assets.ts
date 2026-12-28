/**
 * Bygger modellerne til den realistiske prøve (grafikstilen "Realistisk")
 * ud fra Quaternius' gratis CC0-pakker. Resultatet ligger i
 * public/models/realistic/ og er committet, så scriptet skal kun køres,
 * når kilderne eller udvalget ændres.
 *
 *   pnpm --filter @onlinerpg/client realistic-assets <mappe med udpakkede pakker> [figurer,natur,jord,huse,landsby]
 *
 * Mappen skal indeholde (som de pakkes ud fra itch.io/opengameart):
 *   ubc/  Universal Base Characters[Standard]
 *   mco/  Modular Character Outfits - Fantasy[Standard]
 *   ual/  Animation Library[Standard] og Universal Animation Library 2 [Standard]
 *   nature/  Stylized Nature MegaKit[Standard] (valgfri)
 *   mvk/  Medieval Village MegaKit[Standard] (valgfri)
 *   fpk/  Fantasy Props MegaKit[Standard] (valgfri, kræver mvk)
 *   ph/   Poly Haven-filer i 1K: <id>_{diff,nor_gl,rough,ao,disp}_1k.jpg og sky_1k.hdr (valgfri)
 *
 * Figurerne: et tøjsæt (uden hoved) + hoved, hals, øjne og øjenbryn fra
 * Superhero-kroppen + evt. hår. Alle deler samme skelet, så delene bindes
 * direkte til tøjets skelet. Teksturer skaleres til 1024 px WebP, og
 * geometrien komprimeres med meshopt.
 *
 * Animationerne: UAL1 findes kun med Unreal-skelettet som FBX, så den læses
 * med three's FBXLoader; UAL2 findes som glTF. Kun knoglernes drejning og
 * hoftens position bevares (længder og rodens drejning kommer fra figuren).
 */
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { Document, NodeIO, type Node, type Primitive, type Skin } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, meshopt, mergeDocuments, prune, resample, textureCompress, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import sharp from "sharp";

const src = process.argv[2];
if (!src) throw new Error("Angiv mappen med de udpakkede Quaternius-pakker");
const OUT = path.resolve(import.meta.dirname, "../public/models/realistic");
fs.mkdirSync(OUT, { recursive: true });
/** Valgfrit andet argument: kun disse dele (figurer,natur,jord,huse,landsby), adskilt af komma. */
const only = process.argv[3]?.split(",");
const want = (part: string) => !only || only.includes(part);

const OUTFITS = path.join(src, "mco/Modular Character Outfits - Fantasy[Standard]/Exports/glTF (Godot-Unreal)/Outfits");
const BASE = path.join(src, "ubc/Universal Base Characters[Standard]/Base Characters/Godot - UE");
const HAIR = path.join(src, "ubc/Universal Base Characters[Standard]/Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)");
const UAL1 = path.join(src, "ual/Animation Library[Standard]/Unreal Engine/AL_Standard.fbx");
const UAL2 = path.join(src, "ual/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb");

/** De figurer, prøven bruger: tøj, krop (til hovedet) og hår. */
const CHARACTERS: Array<{ out: string; outfit: string; body: "Male" | "Female"; hair: string[]; hairColor: [number, number, number] }> = [
  { out: "male_ranger", outfit: "Male_Ranger", body: "Male", hair: [], hairColor: [0.16, 0.1, 0.06] },
  { out: "female_ranger", outfit: "Female_Ranger", body: "Female", hair: [], hairColor: [0.3, 0.12, 0.05] },
  { out: "male_peasant", outfit: "Male_Peasant", body: "Male", hair: ["Hair_SimpleParted", "Hair_Beard"], hairColor: [0.22, 0.14, 0.08] },
  { out: "female_peasant", outfit: "Female_Peasant", body: "Female", hair: ["Hair_Buns"], hairColor: [0.42, 0.25, 0.1] },
];

/** Animationer der tages med (navnene som i pakkerne). */
const UAL1_CLIPS = [
  "Idle_Loop", "Walk_Loop", "Jog_Fwd_Loop", "Sprint_Loop", "Jump_Start", "Jump_Loop", "Jump_Land", "Death01",
  "Hit_Chest", "Hit_Head", "Sword_Attack", "Sword_Idle", "Spell_Simple_Shoot", "Spell_Simple_Enter", "Punch_Jab",
  "Punch_Cross", "Interact", "Idle_Talking_Loop", "Roll", "PickUp_Table",
];
const UAL2_CLIPS = [
  "Sword_Regular_A", "Sword_Regular_B", "Sword_Regular_C", "Sword_Block", "Shield_OneShot", "Idle_Shield_Loop",
  "Consume", "OverhandThrow", "Melee_Hook", "Idle_FoldArms_Loop", "Yes",
];
/** Knogler hvis position animeres (resten har faste længder fra figuren). */
const MOVING_BONES = new Set(["pelvis"]);
/** Mannequinens hofte står lavere end figurernes; hoftebevægelsen skaleres op. */
const PELVIS_SCALE = 0.94 / 0.9167;

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "meshopt.decoder": MeshoptDecoder, "meshopt.encoder": MeshoptEncoder });

/**
 * Læser en .gltf og retter tekstur-stier, der ikke findes: Superhero-kroppene
 * peger på "T_..._Normal_png.png", men filen hedder "T_..._Normal.png", og
 * Fantasy Props MegaKit har teksturerne i en mappe for sig.
 */
async function readGltf(file: string): Promise<Document> {
  if (!file.endsWith(".gltf")) return io.read(file);
  const dir = path.dirname(file);
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  const resources: Record<string, Uint8Array> = {};
  for (const b of json.buffers ?? []) resources[b.uri] = fs.readFileSync(path.join(dir, decodeURIComponent(b.uri)));
  for (const img of json.images ?? []) {
    if (!img.uri) continue;
    const names = [img.uri, img.uri.replace(/_png\.png$/, ".png")].map((u: string) => decodeURIComponent(u));
    // Fantasy Props MegaKit har teksturerne i Textures/ ved siden af Exports/.
    const candidates = names.flatMap((u: string) => [path.join(dir, u), path.join(dir, "../../Textures", u)]);
    const found = candidates.find((c) => fs.existsSync(c));
    if (!found) throw new Error(`teksturen ${img.uri} mangler`);
    resources[img.uri] = fs.readFileSync(found);
  }
  return io.readJSON({ json, resources });
}

function skinOf(doc: Document): Skin {
  const skin = doc.getRoot().listSkins()[0];
  if (!skin) throw new Error("ingen skin");
  return skin;
}

/** Den knogle, der vejer mest for hvert hjørne (efter navn). */
function dominantJoint(prim: Primitive, jointNames: string[]): string[] {
  const joints = prim.getAttribute("JOINTS_0")!;
  const weights = prim.getAttribute("WEIGHTS_0")!;
  const out: string[] = [];
  const j = [0, 0, 0, 0];
  const w = [0, 0, 0, 0];
  for (let i = 0; i < joints.getCount(); i++) {
    joints.getElement(i, j);
    weights.getElement(i, w);
    let best = 0;
    for (let k = 1; k < 4; k++) if (w[k]! > w[best]!) best = k;
    out.push(jointNames[j[best]!]!);
  }
  return out;
}

/**
 * Flytter de skinnede meshes fra `from` over i `into` og binder dem til
 * `into`s skelet (samme knoglenavne; indeksene oversættes). `keep` kan
 * fjerne trekanter (fx kroppen under tøjet).
 */
async function graft(into: Document, fromFile: string, keep?: (meshName: string, joints: string[], tri: [number, number, number]) => boolean) {
  const from = await readGltf(fromFile);
  const fromSkin = skinOf(from);
  const fromNames = fromSkin.listJoints().map((n) => n.getName());
  const toSkin = skinOf(into);
  const toIndex = new Map(toSkin.listJoints().map((n, i) => [n.getName(), i]));
  const remap = fromNames.map((n) => {
    const i = toIndex.get(n);
    if (i === undefined) throw new Error(`knoglen ${n} findes ikke i målet`);
    return i;
  });

  for (const node of from.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || node.getSkin() !== fromSkin) continue;
    for (const prim of mesh.listPrimitives()) {
      const joints = prim.getAttribute("JOINTS_0")!;
      const v = [0, 0, 0, 0];
      const names = keep ? dominantJoint(prim, fromNames) : [];
      for (let i = 0; i < joints.getCount(); i++) {
        joints.getElement(i, v);
        joints.setElement(i, v.map((x) => remap[x]!));
      }
      if (keep) {
        const idx = prim.getIndices()!;
        const kept: number[] = [];
        for (let i = 0; i < idx.getCount(); i += 3) {
          const tri: [number, number, number] = [idx.getScalar(i), idx.getScalar(i + 1), idx.getScalar(i + 2)];
          if (keep(mesh.getName(), names, tri)) kept.push(...tri);
        }
        if (process.env.DEBUG) console.log(`  ${path.basename(fromFile)} ${mesh.getName()}: ${kept.length / 3} af ${idx.getCount() / 3} trekanter`);
        idx.setArray(new Uint32Array(kept));
        if (kept.length === 0) prim.dispose();
      }
    }
  }
  // Flyt alt over, og sæt de nye meshes på målets skelet.
  const map = mergeDocuments(into, from);
  const targetScene = into.getRoot().listScenes()[0]!;
  for (const node of from.getRoot().listNodes()) {
    if (!node.getMesh() || node.getSkin() !== fromSkin) continue;
    const copy = map.get(node) as Node;
    copy.setSkin(toSkin);
    copy.getParentNode()?.removeChild(copy);
    for (const scene of into.getRoot().listScenes()) scene.removeChild(copy);
    targetScene.addChild(copy);
  }
  // Kildens skelet og scene bruges ikke.
  for (const scene of into.getRoot().listScenes().slice(1)) scene.dispose();
  (map.get(fromSkin) as Skin).dispose();
}

const USED_ATTRIBUTES = new Set(["POSITION", "NORMAL", "TEXCOORD_0", "JOINTS_0", "WEIGHTS_0"]);
const HEAD_BONES = new Set(["Head", "neck_01"]);

if (want("figurer")) {
  for (const c of CHARACTERS) {
    const doc = await readGltf(path.join(OUTFITS, `${c.outfit}.gltf`));
    await graft(doc, path.join(BASE, `Superhero_${c.body}_FullBody.gltf`), (mesh, joints, tri) =>
      /^(Eyes|Eyebrows)$/.test(mesh) ? true : tri.every((i) => HEAD_BONES.has(joints[i]!)),
    );
    for (const h of c.hair) await graft(doc, path.join(HAIR, `${h}.gltf`));
    doc.getRoot().listScenes().forEach((s, i) => i > 0 && s.dispose());
    // Hårets tekstur er grå; farven kommer fra materialet (også øjenbrynene).
    for (const m of doc.getRoot().listMaterials())
      if (/hair/i.test(m.getName())) m.setBaseColorFactor([...c.hairColor, 1]);
    // Kun de egenskaber, spillet bruger (vertex-farverne ville ellers farve materialerne).
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives())
        for (const semantic of prim.listSemantics())
          if (!USED_ATTRIBUTES.has(semantic)) prim.setAttribute(semantic, null);
    await doc.transform(
      unpartition(),
      prune(),
      dedup(),
      textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 88 }),
      meshopt({ encoder: MeshoptEncoder, level: "medium" }),
    );
    const file = path.join(OUT, `${c.out}.glb`);
    await io.write(file, doc);
    console.log(`${c.out}.glb ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  }

  // ---------------------------------------------------------------- animationer

  interface TrackData {
    bone: string;
    path: "rotation" | "translation";
    times: Float32Array;
    values: Float32Array;
  }

  function keepTrack(bone: string, p: string): p is "rotation" | "translation" {
    if (bone === "root") return false;
    if (p === "rotation") return true;
    return p === "translation" && MOVING_BONES.has(bone);
  }

  function scaled(bone: string, p: string, values: Float32Array): Float32Array {
    if (p !== "translation" || bone !== "pelvis") return values;
    return values.map((v) => v * PELVIS_SCALE);
  }

  const clips = new Map<string, TrackData[]>();

  {
    const buf = fs.readFileSync(UAL1);
    const fbx = new FBXLoader().parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), "");
    for (const clip of fbx.animations) {
      const name = clip.name.replace(/^.*\|/, "");
      if (!UAL1_CLIPS.includes(name)) continue;
      const tracks: TrackData[] = [];
      for (const t of clip.tracks) {
        const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(t.name);
        const p = propertyName === "quaternion" ? "rotation" : propertyName === "position" ? "translation" : propertyName;
        if (!keepTrack(nodeName, p)) continue;
        tracks.push({ bone: nodeName, path: p, times: Float32Array.from(t.times), values: scaled(nodeName, p, Float32Array.from(t.values)) });
      }
      clips.set(name, tracks);
    }
  }
  {
    const ual2 = await io.read(UAL2);
    for (const anim of ual2.getRoot().listAnimations()) {
      const name = anim.getName();
      if (!UAL2_CLIPS.includes(name)) continue;
      const tracks: TrackData[] = [];
      for (const ch of anim.listChannels()) {
        const bone = ch.getTargetNode()!.getName();
        const p = ch.getTargetPath()!;
        if (!keepTrack(bone, p)) continue;
        const s = ch.getSampler()!;
        tracks.push({
          bone,
          path: p,
          times: Float32Array.from(s.getInput()!.getArray()!),
          values: scaled(bone, p, Float32Array.from(s.getOutput()!.getArray()!)),
        });
      }
      clips.set(name, tracks);
    }
  }
  for (const n of [...UAL1_CLIPS, ...UAL2_CLIPS]) if (!clips.has(n)) throw new Error(`animationen ${n} blev ikke fundet`);

  // Et dokument med skelettet (fra den mandlige figur) og animationerne.
  const skeletonSource = await readGltf(path.join(OUTFITS, "Male_Ranger.gltf"));
  const anims = new Document();
  const buffer = anims.createBuffer();
  const scene = anims.createScene();
  const nodes = new Map<string, Node>();
  const copyNode = (n: Node): Node => {
    const c = anims.createNode(n.getName()).setTranslation(n.getTranslation()).setRotation(n.getRotation()).setScale(n.getScale());
    nodes.set(n.getName(), c);
    for (const child of n.listChildren()) if (!child.getMesh()) c.addChild(copyNode(child));
    return c;
  };
  const armature = skeletonSource.getRoot().listScenes()[0]!.listChildren().find((n) => n.getName() === "Armature")!;
  scene.addChild(copyNode(armature));
  for (const [name, tracks] of clips) {
    const anim = anims.createAnimation(name);
    for (const t of tracks) {
      const node = nodes.get(t.bone);
      if (!node) continue;
      const input = anims.createAccessor().setType("SCALAR").setArray(t.times).setBuffer(buffer);
      const output = anims.createAccessor().setType(t.path === "rotation" ? "VEC4" : "VEC3").setArray(t.values).setBuffer(buffer);
      const sampler = anims.createAnimationSampler().setInput(input).setOutput(output).setInterpolation("LINEAR");
      anim.addSampler(sampler).addChannel(anims.createAnimationChannel().setTargetNode(node).setTargetPath(t.path).setSampler(sampler));
    }
  }
  anims.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await anims.transform(resample({ tolerance: 2e-4 }), prune({ keepLeaves: true }));
  const animFile = path.join(OUT, "animations.glb");
  await io.write(animFile, anims);
  console.log(`animations.glb ${(fs.statSync(animFile).size / 1024).toFixed(0)} KiB, ${clips.size} klip`);
}

// ---------------------------------------------------------------- natur og jord

/** Træer, sten og græs fra Stylized Nature MegaKit (Quaternius, CC0). */
const NATURE_DIR = path.join(src, "nature");
const NATURE = ["Pine_1", "Pine_3", "Pine_5", "CommonTree_1", "CommonTree_3", "Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3", "Grass_Common_Short", "Grass_Wispy_Short", "Bush_Common"];
if (want("natur") && fs.existsSync(NATURE_DIR)) {
  const gltfDir = fs.readdirSync(NATURE_DIR, { recursive: true, encoding: "utf8" }).find((p) => p.endsWith(`glTF${path.sep}Pine_1.gltf`));
  if (!gltfDir) throw new Error("Stylized Nature MegaKit: glTF-mappen blev ikke fundet");
  const dir = path.join(NATURE_DIR, path.dirname(gltfDir));
  fs.mkdirSync(path.join(OUT, "nature"), { recursive: true });
  for (const name of NATURE) {
    const doc = await readGltf(path.join(dir, `${name}.gltf`));
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives())
        for (const semantic of prim.listSemantics()) if (!["POSITION", "NORMAL", "TEXCOORD_0"].includes(semantic)) prim.setAttribute(semantic, null);
    await doc.transform(
      unpartition(),
      prune(),
      dedup(),
      textureCompress({ encoder: sharp, targetFormat: "webp", resize: [512, 512], quality: 85 }),
      meshopt({ encoder: MeshoptEncoder, level: "medium" }),
    );
    const file = path.join(OUT, "nature", `${name}.glb`);
    await io.write(file, doc);
    console.log(`nature/${name}.glb ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  }
}

/**
 * Jordmaterialer fra Poly Haven (CC0), hentet i 1K. Hvert materiale bliver til to billeder,
 * som engine/groundLayers.ts lægger i hver sin teksturstabel:
 *   <navn>_color.webp   RGB farve, A højde (0-1, strakt til hele skalaen)
 *   <navn>_detail.webp  R ruhed, G normal y, B skygge i hulningerne (AO), A normal x
 * Normalens to tal ligger i G og A, fordi WebP gemmer dem skarpest.
 */
const PH_DIR = path.join(src, "ph");
const GROUND = {
  grass: "rocky_terrain_02",
  dirt: "brown_mud_dry",
  rock: "aerial_rocks_02",
  cobble: "cobblestone_floor_08",
  forest: "forrest_ground_01",
  cracked: "dry_ground_01",
  gravel: "gravel_floor",
};
const GROUND_SIZE = 1024;
const TEX_DIR = path.resolve(import.meta.dirname, "../public/textures/realistic");

/**
 * Pakker et fotoscannet lag i to billeder: farve med højde i alfa, og detaljer (R ruhed, G normal y, B skygge, A normal x).
 * `from`: så stor en del af billedets top skæres væk (tækketagets mønning); resten gøres sømløs igen.
 */
async function packLayer(key: string, id: string, detailSize = GROUND_SIZE, from = 0) {
  const read = async (map: string, channels: 1 | 3) => {
    const img = sharp(path.join(PH_DIR, `${id}_${map}_1k.jpg`)).removeAlpha();
    const raw = await (channels === 1 ? img.extractChannel(0) : img.toColourspace("srgb")).raw().toBuffer({ resolveWithObject: true });
    if (from === 0) return sharp(raw.data, { raw: raw.info }).resize(GROUND_SIZE, GROUND_SIZE).raw().toBuffer();
    // Det øverste af det brugte stykke tones ind over det nederste, så kanterne passer sammen.
    const { width, height } = raw.info;
    const top = Math.round(height * from);
    const fade = Math.round(height * 0.12);
    const rows = height - top - fade;
    const out = Buffer.alloc(width * rows * channels);
    for (let y = 0; y < rows; y++)
      for (let i = 0; i < width * channels; i++) {
        const own = raw.data[(top + fade + y) * width * channels + i]!;
        const k = Math.max(0, (y - (rows - fade)) / fade);
        out[y * width * channels + i] = k > 0 ? own * (1 - k) + raw.data[(top + y - (rows - fade)) * width * channels + i]! * k : own;
      }
    return sharp(out, { raw: { width, height: rows, channels } }).resize(GROUND_SIZE, GROUND_SIZE, { fit: "fill" }).raw().toBuffer();
  };
  const [color, normal, rough, ao, height] = await Promise.all([read("diff", 3), read("nor_gl", 3), read("rough", 1), read("ao", 1), read("disp", 1)]);
  // Højderne ligger ofte i et smalt udsnit af skalaen: stræk dem ud mellem 1. og 99. percentil.
  const sorted = Uint8Array.from(height).sort();
  const low = sorted[Math.floor(sorted.length * 0.01)]!;
  const high = Math.max(low + 1, sorted[Math.floor(sorted.length * 0.99)]!);
  const pixels = GROUND_SIZE * GROUND_SIZE;
  const colorOut = Buffer.alloc(pixels * 4);
  const detailOut = Buffer.alloc(pixels * 4);
  for (let i = 0; i < pixels; i++) {
    color.copy(colorOut, i * 4, i * 3, i * 3 + 3);
    colorOut[i * 4 + 3] = Math.min(255, Math.max(0, Math.round(((height[i]! - low) / (high - low)) * 255)));
    detailOut[i * 4] = rough[i]!;
    detailOut[i * 4 + 1] = normal[i * 3 + 1]!;
    detailOut[i * 4 + 2] = ao[i]!;
    detailOut[i * 4 + 3] = normal[i * 3]!;
  }
  for (const [map, data, quality] of [["color", colorOut, 82], ["detail", detailOut, 76]] as const) {
    const file = path.join(TEX_DIR, `${key}_${map}.webp`);
    const size = map === "color" ? GROUND_SIZE : detailSize;
    // "exact" bevarer farven, hvor højden er 0; ellers bliver den sort dér.
    let img = sharp(data, { raw: { width: GROUND_SIZE, height: GROUND_SIZE, channels: 4 } });
    // Alfa er ikke gennemsigtighed: kanalerne skaleres hver for sig.
    if (size !== GROUND_SIZE) {
      const parts = await Promise.all([0, 1, 2, 3].map((c) => sharp(data, { raw: { width: GROUND_SIZE, height: GROUND_SIZE, channels: 4 } }).extractChannel(c).resize(size, size).raw().toBuffer()));
      const small = Buffer.alloc(size * size * 4);
      for (let i = 0; i < size * size; i++) for (let c = 0; c < 4; c++) small[i * 4 + c] = parts[c]![i]!;
      img = sharp(small, { raw: { width: size, height: size, channels: 4 } });
    }
    await img.webp({ quality, alphaQuality: map === "color" ? 40 : 50, exact: true }).toFile(file);
    console.log(`textures/realistic/${key}_${map}.webp ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  }
}

/** Findes kilden? Ligger der kun nogle af filerne i ph/, pakkes kun dem. */
const hasScan = (id: string) => fs.existsSync(path.join(PH_DIR, `${id}_diff_1k.jpg`));

if (want("jord") && fs.existsSync(PH_DIR)) {
  fs.mkdirSync(TEX_DIR, { recursive: true });
  for (const [key, id] of Object.entries(GROUND)) if (hasScan(id)) await packLayer(key, id);
  const sky = path.join(PH_DIR, "sky_1k.hdr");
  if (fs.existsSync(sky)) fs.copyFileSync(sky, path.join(TEX_DIR, "sky.hdr"));
}

/** Husenes overflader (Floddal, engine/architecture.ts). */
const ARCH = {
  plaster: "medieval_wall_01",
  rubble: "stone_wall",
  ashlar: "medieval_blocks_03",
  timber: "rough_wood",
  boards: "medieval_wood",
  tile: "clay_roof_tiles",
  slate: "roof_slates_02",
  thatch: "reed_roof_04",
};
if (want("huse")) for (const [key, id] of Object.entries(ARCH)) if (hasScan(id)) await packLayer(`arch_${key}`, id, 512, key === "thatch" ? 0.08 : 0);

/**
 * Byggesæt fra Medieval Village MegaKit (Quaternius, CC0): de moduler,
 * husene i engine/realisticVillage.ts samles af, som hver sin rodknude i én
 * fil, så teksturerne kun hentes én gang.
 */
const VILLAGE_DIR = path.join(src, "mvk/glTF");
const VILLAGE_KIT = [
  "Wall_Plaster_Straight", "Wall_Plaster_Straight_Base", "Wall_Plaster_Door_Round", "Wall_Plaster_Door_Flat",
  "Wall_Plaster_Window_Wide_Round", "Wall_Plaster_Window_Thin_Round", "Wall_Plaster_Window_Wide_Flat", "Wall_Plaster_WoodGrid",
  "Wall_UnevenBrick_Straight", "Wall_UnevenBrick_Door_Round", "Wall_UnevenBrick_Door_Flat",
  "Wall_UnevenBrick_Window_Wide_Round", "Wall_UnevenBrick_Window_Thin_Round", "Wall_BottomCover",
  "Window_Wide_Round1", "Window_Thin_Round1", "Window_Wide_Flat1", "WindowShutters_Wide_Round_Open", "WindowShutters_Thin_Round_Open",
  "Door_1_Round", "Door_4_Round", "Door_8_Flat", "DoorFrame_Round_WoodDark", "DoorFrame_Round_Brick", "DoorFrame_Flat_WoodDark",
  "Corner_Exterior_Wood", "Corner_Exterior_Brick", "Corner_ExteriorWide_Wood",
  "Roof_RoundTiles_4x4", "Roof_RoundTiles_4x6", "Roof_RoundTiles_6x4", "Roof_RoundTiles_6x6", "Roof_RoundTiles_6x8", "Roof_Front_Brick4", "Roof_Front_Brick6",
  "Roof_Tower_RoundTiles", "Roof_Wooden_2x1", "Roof_Wooden_2x1_Middle", "Roof_Wooden_2x1_Center", "Roof_Wooden_2x1_Center_Mirror",
  "Prop_Chimney", "Prop_Chimney2", "Prop_Crate", "Prop_Wagon", "Prop_WoodenFence_Single", "Prop_Support",
  "Balcony_Cross_Straight", "Floor_WoodDark", "Stairs_Exterior_Straight",
];
/** Småting fra Fantasy Props MegaKit (Quaternius, CC0); kun dem uden vertexfarver, så alt kan flettes. */
const PROPS_DIR = path.join(src, "fpk/Exports/glTF");
const PROPS_KIT = ["Barrel", "Crate_Wooden", "Bag", "Stall_Empty", "WeaponStand", "Bucket_Wooden_1", "Workbench", "Dummy", "Lantern_Wall"];
if (want("landsby") && fs.existsSync(VILLAGE_DIR)) {
  const kit = new Document();
  kit.createBuffer();
  const kitScene = kit.createScene("kit");
  const files = [
    ...VILLAGE_KIT.map((name) => [name, path.join(VILLAGE_DIR, `${name}.gltf`)] as const),
    ...(fs.existsSync(PROPS_DIR) ? PROPS_KIT.map((name) => [name, path.join(PROPS_DIR, `${name}.gltf`)] as const) : []),
  ];
  for (const [name, file] of files) {
    const part = await readGltf(file);
    const roots = part.getRoot().listScenes()[0]!.listChildren();
    if (roots.length !== 1) throw new Error(`${name}: ${roots.length} rodknuder`);
    roots[0]!.setName(name);
    mergeDocuments(kit, part);
  }
  for (const s of kit.getRoot().listScenes()) {
    if (s === kitScene) continue;
    for (const n of s.listChildren()) kitScene.addChild(n);
    s.dispose();
  }
  kit.getRoot().setDefaultScene(kitScene);
  for (const mesh of kit.getRoot().listMeshes())
    for (const prim of mesh.listPrimitives())
      for (const semantic of prim.listSemantics()) if (!["POSITION", "NORMAL", "TEXCOORD_0"].includes(semantic)) prim.setAttribute(semantic, null);
  await kit.transform(
    unpartition(),
    dedup(),
    prune({ keepLeaves: true }),
    textureCompress({ encoder: sharp, targetFormat: "webp", resize: [1024, 1024], quality: 82 }),
    meshopt({ encoder: MeshoptEncoder, level: "medium" }),
  );
  const file = path.join(OUT, "village_kit.glb");
  await io.write(file, kit);
  console.log(`village_kit.glb ${(fs.statSync(file).size / 1024).toFixed(0)} KiB, ${kit.getRoot().listMaterials().length} materialer, ${kit.getRoot().listTextures().length} teksturer`);
}

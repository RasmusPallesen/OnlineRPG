/**
 * Pakker grundkroppene til menneskene (mand og kvinde) med øjne, øjenbryn og
 * alle frisurer på ét skelet. Kilden er Quaternius' Universal Base Characters
 * (CC0). Resultatet er committet, så scriptet skal kun køres, når kilden eller
 * udvalget ændres.
 *
 *   pnpm --filter @onlinerpg/client realistic-humans "<mappe>/Universal Base Characters[Standard]"
 *
 * Skriver public/models/realistic/humans/{male,female}.glb. Punkterne pakkes
 * ikke med meshopt, fordi src/human/ regner på dem i meter i hvilestillingen.
 *
 * Hudens tekstur deles med sin middelfarve, så hudfarven kan vælges frit;
 * alfa er en maske for det malede undertøj (1 = hud, 0 = stof).
 */
import fs from "node:fs";
import path from "node:path";
import { Matrix4, Vector3 } from "three";
import { Document, NodeIO, VertexLayout, type Accessor } from "@gltf-transform/core";
import { EXTTextureWebP } from "@gltf-transform/extensions";
import sharp from "sharp";

const src = process.argv[2];
if (!src) throw new Error("Angiv mappen med Universal Base Characters[Standard]");
const root = fs.existsSync(path.join(src, "Base Characters")) ? src : path.join(src, path.basename(src));
const BASE = path.join(root, "Base Characters/Godot - UE");
const TEX = path.join(root, "Base Characters/Textures");
const HAIR = path.join(root, "Hairstyles/Rigged to Head Bone/glTF (Godot -Unreal)");
const OUT = path.resolve(import.meta.dirname, "../public/models/realistic/humans");
fs.mkdirSync(OUT, { recursive: true });
const HAIRS = ["Hair_Buzzed", "Hair_BuzzedFemale", "Hair_SimpleParted", "Hair_Long", "Hair_Buns", "Hair_Beard"];
// Hver egenskab for sig, så klienten kan læse tallene direkte.
const io = new NodeIO().registerExtensions([EXTTextureWebP]).setVertexLayout(VertexLayout.SEPARATE);

async function readGltf(file: string): Promise<Document> {
  const dir = path.dirname(file);
  const json = JSON.parse(fs.readFileSync(file, "utf8"));
  const resources: Record<string, Uint8Array> = {};
  for (const b of json.buffers ?? []) resources[b.uri] = fs.readFileSync(path.join(dir, decodeURIComponent(b.uri)));
  // Billederne lægges på for sig.
  delete json.images;
  delete json.textures;
  json.materials = (json.materials ?? []).map((m: { name: string }) => ({ name: m.name }));
  return io.readJSON({ json, resources });
}

/** Hud: farven delt med middelhuden (0,5 = middel), alfa = hudmaske. */
async function skinTexture(file: string): Promise<Uint8Array> {
  const { data, info } = await sharp(file).resize(1024, 1024).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const n = info.width * info.height;
  const out = Buffer.alloc(n * 4);
  const mean = [0, 0, 0];
  let count = 0;
  const cloth = (r: number, g: number, b: number) => Math.max(r, g, b) - Math.min(r, g, b) < 26 && Math.max(r, g, b) < 130;
  for (let i = 0; i < n; i++) {
    const [r, g, b] = [data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!];
    if (cloth(r, g, b)) continue;
    mean[0]! += r; mean[1]! += g; mean[2]! += b;
    count++;
  }
  const m = mean.map((x) => x / count);
  for (let i = 0; i < n; i++) {
    const c = [data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!] as const;
    const isCloth = cloth(...c);
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, Math.round((c[k]! / (isCloth ? 60 : m[k]!)) * 128));
    out[i * 4 + 3] = isCloth ? 0 : 255;
  }
  console.log(`  ${path.basename(file)}: middelhud ${m.map(Math.round)}, stof ${(100 * (1 - count / n)).toFixed(1)} %`);
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).webp({ quality: 90, alphaQuality: 90, exact: true }).toBuffer();
}
const webp = (file: string, size: number) => sharp(file).resize(size, size).removeAlpha().webp({ quality: 90 }).toBuffer();

const out3 = new Vector3();
for (const sex of ["Male", "Female"] as const) {
  const doc = await readGltf(path.join(BASE, `Superhero_${sex}_FullBody.gltf`));
  const target = new Document();
  target.createExtension(EXTTextureWebP).setRequired(true);
  const buffer = target.createBuffer();
  const scene = target.createScene();
  const srcSkin = doc.getRoot().listSkins()[0]!;
  const joints = srcSkin.listJoints();
  const nodes = new Map(joints.map((j) => [j, target.createNode(j.getName()).setTranslation(j.getTranslation()).setRotation(j.getRotation())]));
  for (const j of joints) {
    const p = j.getParentNode();
    const parent = p && nodes.get(p);
    if (parent) parent.addChild(nodes.get(j)!);
    else scene.addChild(nodes.get(j)!);
  }
  const index = new Map(joints.map((j, i) => [j.getName(), i]));
  const skin = target.createSkin("Menneske").setInverseBindMatrices(target.createAccessor().setType("MAT4").setArray(srcSkin.getInverseBindMatrices()!.getArray()!.slice()).setBuffer(buffer));
  for (const j of joints) skin.addJoint(nodes.get(j)!);
  const ibm = (s: typeof srcSkin, i: number) => new Matrix4().fromArray(s.getInverseBindMatrices()!.getElement(i, new Array(16).fill(0)));
  const headBind = ibm(srcSkin, index.get("Head")!).invert();

  const texture = (name: string, image: Uint8Array) => target.createTexture(name).setMimeType("image/webp").setImage(image);
  const S = sex;
  const bodyMat = target.createMaterial("Krop")
    .setBaseColorTexture(texture("hud", await skinTexture(path.join(TEX, S === "Male" ? "T_Superhero_Male_Dark.png" : "T_Superhero_Female_Dark_BaseColor.png"))))
    .setNormalTexture(texture("hud_normal", await webp(path.join(TEX, `Normals Unity - Godot/T_Superhero_${S}_Normal.png`), 1024)))
    .setMetallicRoughnessTexture(texture("hud_ruhed", await webp(path.join(TEX, `T_Superhero_${S}_Roughness.png`), 512)));
  const eyeMat = target.createMaterial("Oejne").setBaseColorTexture(texture("oejne", await webp(path.join(TEX, "T_Eye_Brown.png"), 256)));
  const hairMats = new Map<string, ReturnType<Document["createMaterial"]>>();
  for (const h of ["1", "2"]) {
    hairMats.set(h, target.createMaterial(`Haar_${h}`)
      .setBaseColorTexture(texture(`haar_${h}`, await webp(path.join(TEX, `T_Hair_${h}_BaseColor.png`), 512)))
      .setNormalTexture(texture(`haar_${h}_normal`, await webp(path.join(TEX, `Normals Unity - Godot/T_Hair_${h}_Normal.png`), 512))));
  }

  const copy = async (from: Document, rename: (n: string) => string | null, toHead: boolean) => {
    const fromSkin = from.getRoot().listSkins()[0]!;
    const names = fromSkin.listJoints().map((j) => j.getName());
    const move = toHead ? headBind.clone().multiply(ibm(fromSkin, names.indexOf("Head"))) : null;
    
    for (const node of from.getRoot().listNodes()) {
      const mesh = node.getMesh();
      if (!mesh || node.getSkin() !== fromSkin) continue;
      const name = rename(node.getName());
      if (!name) continue;
      const m = target.createMesh(name);
      for (const prim of mesh.listPrimitives()) {
        const get = (s: string) => prim.getAttribute(s)!;
        const p = target.createPrimitive();
        const add = (s: string, a: Accessor, array: Float32Array | Uint8Array | Uint16Array | Uint32Array, normalized = false) =>
          target.createAccessor().setType(a.getType()).setArray(array).setNormalized(normalized).setBuffer(buffer);
        const count = get("POSITION").getCount();
        const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2), jo = new Uint8Array(count * 4), we = new Float32Array(count * 4);
        const e: number[] = [];
        for (let i = 0; i < count; i++) {
          out3.fromArray(get("POSITION").getElement(i, e));
          if (move) out3.applyMatrix4(move);
          out3.toArray(pos, i * 3);
          out3.fromArray(get("NORMAL").getElement(i, e));
          if (move) out3.transformDirection(move);
          out3.toArray(nor, i * 3);
          const t = get("TEXCOORD_0").getElement(i, []);
          uv[i * 2] = t[0]!; uv[i * 2 + 1] = t[1]!;
          const js = get("JOINTS_0").getElement(i, []), ws = get("WEIGHTS_0").getElement(i, []);
          for (let k = 0; k < 4; k++) { jo[i * 4 + k] = index.get(names[js[k]!]!) ?? 0; we[i * 4 + k] = ws[k]!; }
        }
        p.setAttribute("POSITION", add("", get("POSITION"), pos)).setAttribute("NORMAL", add("", get("NORMAL"), nor)).setAttribute("TEXCOORD_0", add("", get("TEXCOORD_0"), uv))
          .setAttribute("JOINTS_0", add("", get("JOINTS_0"), jo)).setAttribute("WEIGHTS_0", add("", get("WEIGHTS_0"), we));
        const idx = prim.getIndices()!;
        p.setIndices(target.createAccessor().setType("SCALAR").setArray(Uint16Array.from(idx.getArray()!)).setBuffer(buffer));
        const mat = prim.getMaterial()?.getName() ?? "";
        p.setMaterial(/Eye/.test(mat) ? eyeMat : /Hair_?1/i.test(mat) ? hairMats.get("1")! : /Hair/i.test(mat) ? hairMats.get("2")! : bodyMat);
        m.addPrimitive(p);
        console.log(`  ${name}: ${count} punkter, ${idx.getCount() / 3} trekanter, ${mat}`);
      }
      scene.addChild(target.createNode(name).setMesh(m).setSkin(skin));
    }
  };
  console.log(sex);
  await copy(doc, (n) => (/^eyebrows/i.test(n) ? "Bryn" : /^eyes/i.test(n) ? "Oejne" : /super/i.test(n) ? "Krop" : null), false);
  for (const h of HAIRS) await copy(await readGltf(path.join(HAIR, `${h}.gltf`)), () => h, true);
  const file = path.join(OUT, `${sex.toLowerCase()}.glb`);
  await io.write(file, target);
  console.log(`${file} ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
}

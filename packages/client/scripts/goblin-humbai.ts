/**
 * Laver Humbai-goblinen (6.160) ud fra Barnas-goblinen: samme figur og skelet, men med askeblå hud og indigofarvet
 * vest, så man kan kende de to fraktioner på afstand.
 *
 *   pnpm --filter @onlinerpg/client goblin-humbai
 *
 * Læser art/monsters/goblin.glb og skriver art/monsters/goblin_humbai.glb. Kør bagefter realistic-monsters.
 */
import path from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import sharp from "sharp";

const DIR = path.resolve(import.meta.dirname, "../art/monsters");
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(path.join(DIR, "goblin.glb"));

for (const material of doc.getRoot().listMaterials()) {
  const texture = material.getBaseColorTexture();
  const image = texture?.getImage();
  if (!texture || !image) continue;
  const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += info.channels) {
    const [r, g, b] = [data[i]!, data[i + 1]!, data[i + 2]!];
    const max = Math.max(r, g, b);
    const sat = max ? (max - Math.min(r, g, b)) / max : 0;
    let to: readonly [number, number, number] | null = null;
    // Grøn hud bliver askeblå, og den rødbrune vest bliver indigo. Øjne, tænder, træ og bind er, som de var.
    if (g >= r && g > b && sat > 0.2) to = [0.78, 0.93, 1.06];
    else if (r > g * 1.45 && r < 130 && sat > 0.5) to = [0.68, 0.8, 1.5];
    if (!to) continue;
    const light = r * 0.35 + g * 0.55 + b * 0.1;
    for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, Math.round(light * to[c]! * 1.12));
  }
  texture.setImage(new Uint8Array(await sharp(data, { raw: info }).png().toBuffer())).setMimeType("image/png");
}
await io.write(path.join(DIR, "goblin_humbai.glb"), doc);
console.log("goblin_humbai.glb skrevet");

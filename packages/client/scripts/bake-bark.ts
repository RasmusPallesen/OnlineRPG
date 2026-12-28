/**
 * Bager træernes bark. Fem arter får fotoscannede flader fra Poly Haven (CC0); birken har ingen scanning og regnes af
 * en højdeformel. For dem alle lægges finere og grovere furer, skygge i revnerne og normaler i de samme to billeder:
 *   bark_<art>_color.webp   RGB farve, A højde (0-1, strakt til hele skalaen)
 *   bark_<art>_detail.webp  R ruhed, G normal y, B skygge i furerne (AO), A normal x
 * (samme pakning som jordens lag, se realistic-assets.ts)
 *
 *   pnpm --filter @onlinerpg/client bake-bark <mappe med <id>_diff_1k.jpg, _nor_gl_, _rough_, _ao_ og _disp_>
 */
import fs from "node:fs";
import path from "node:path";
import { hash2 } from "@onlinerpg/shared";
import sharp from "sharp";

const src = process.argv[2];
if (!src) throw new Error("Angiv mappen med Poly Haven-teksturerne");
const OUT = path.resolve(import.meta.dirname, "../public/textures/realistic");
const SIZE = 1024;

type Color = [number, number, number];
interface Scan {
  id: string;
  /** Barkens middelfarve (sRGB) i spillet, og hvor meget af scanningens egne farver der bliver. */
  tone: Color;
  saturation: number;
}
const SCANS: Record<string, Scan> = {
  oak: { id: "tree_bark_03", tone: [134, 121, 102], saturation: 0.3 },
  beech: { id: "chinese_hackberry_bark", tone: [128, 125, 111], saturation: 0.45 },
  willow: { id: "bark_willow_02", tone: [134, 122, 104], saturation: 0.6 },
  spruce: { id: "bark_platanus", tone: [116, 94, 78], saturation: 0.9 },
  pine: { id: "pine_bark", tone: [130, 98, 78], saturation: 0.55 },
};

const wrap = (a: number, n = SIZE) => ((a % n) + n) % n;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: Color, b: Color, t: number): Color => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- højdefeltets skygge og normaler

/** Skygge i furerne: hvor meget af himlen hvert punkt ser hen over fladen omkring sig. `relief` er højden i pixels. */
function bakeOcclusion(height: Float32Array, relief: number): Float32Array {
  const out = new Float32Array(SIZE * SIZE);
  const DIRS = 12;
  const STEPS = [1, 2, 4, 7, 12, 20];
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const h = height[y * SIZE + x]!;
      let open = 0;
      for (let d = 0; d < DIRS; d++) {
        const a = (d / DIRS) * Math.PI * 2;
        let horizon = 0;
        for (const s of STEPS) {
          const q = height[wrap(Math.round(y + Math.sin(a) * s)) * SIZE + wrap(Math.round(x + Math.cos(a) * s))]!;
          horizon = Math.max(horizon, ((q - h) * relief) / s);
        }
        open += 1 - horizon / Math.hypot(1, horizon);
      }
      out[y * SIZE + x] = open / DIRS;
    }
  return out;
}

/** Glidende gennemsnit i begge retninger hen over kanterne, så billedet stadig gentager sig sømløst. */
function blur(data: Float32Array, r: number): Float32Array {
  let from = data;
  for (const step of [1, SIZE]) {
    const to = new Float32Array(data.length);
    for (let line = 0; line < SIZE; line++) {
      const at = (i: number) => (step === 1 ? line * SIZE + wrap(i) : wrap(i) * SIZE + line);
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += from[at(i)]!;
      for (let i = 0; i < SIZE; i++) {
        to[at(i)] = sum / (2 * r + 1);
        sum += from[at(i + r + 1)]! - from[at(i - r)]!;
      }
    }
    from = to;
  }
  return from;
}

/** Strækker tallene, så 1. og 99. percentil bliver 0 og 1. */
function stretch(data: Float32Array): Float32Array {
  const sorted = Float32Array.from(data).sort();
  const low = sorted[Math.floor(sorted.length * 0.01)]!;
  const span = Math.max(1e-4, sorted[Math.floor(sorted.length * 0.99)]! - low);
  return data.map((v) => Math.min(1, Math.max(0, (v - low) / span)));
}

interface Maps {
  color: Float32Array;
  height: Float32Array;
  rough: Float32Array;
  ao: Float32Array;
  /** Hældning x og y (-1 til 1). */
  normal: Float32Array;
}

async function write(name: string, m: Maps) {
  const n = SIZE * SIZE;
  const color = Buffer.alloc(n * 4);
  const detail = Buffer.alloc(n * 4);
  const byte = (v: number) => Math.min(255, Math.max(0, Math.round(v)));
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) color[i * 4 + k] = byte(m.color[i * 3 + k]!);
    color[i * 4 + 3] = byte(m.height[i]! * 255);
    detail[i * 4] = byte(m.rough[i]! * 255);
    detail[i * 4 + 1] = byte(m.normal[i * 2 + 1]! * 127.5 + 127.5);
    detail[i * 4 + 2] = byte(m.ao[i]! * 255);
    detail[i * 4 + 3] = byte(m.normal[i * 2]! * 127.5 + 127.5);
  }
  for (const [map, data, quality] of [["color", color, 78], ["detail", detail, 72]] as const) {
    const file = path.join(OUT, `bark_${name}_${map}.webp`);
    // "exact" bevarer farven, hvor højden er 0; ellers bliver den sort dér.
    await sharp(data, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ quality, alphaQuality: map === "color" ? 30 : 50, exact: true }).toFile(file);
    console.log(`${path.basename(file)} ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`);
  }
}

// ---------------------------------------------------------------- de scannede arter

async function bakeScan(name: string, s: Scan) {
  const read = async (map: string, channels: 1 | 3) => {
    // Aflange scanninger (1 x 2 m) presses sammen til et kvadrat; treeField.ts strækker dem ud igen.
    const img = sharp(path.join(src!, `${s.id}_${map}_1k.jpg`)).resize(SIZE, SIZE, { fit: "fill" }).removeAlpha();
    return (channels === 1 ? img.extractChannel(0) : img.toColourspace("srgb")).raw().toBuffer();
  };
  const [diff, nor, rough, ao, disp] = await Promise.all([read("diff", 3), read("nor_gl", 3), read("rough", 1), read("ao", 1), read("disp", 1)]);
  const n = SIZE * SIZE;
  const height = stretch(Float32Array.from(disp));
  const light = new Float32Array(n);
  for (let i = 0; i < n; i++) light[i] = 0.3 * diff[i * 3]! + 0.59 * diff[i * 3 + 1]! + 0.11 * diff[i * 3 + 2]! + 1;
  // Store lyse og mørke felter i fotoet ville gentage sig som striber op ad stammen: de jævnes ud.
  const broad = blur(blur(light, 90), 90);
  // Egen skygge i furerne oven i scanningens, så den også ses på afstand, hvor normalerne er jævnet ud.
  const own = bakeOcclusion(height, 26);
  const color = new Float32Array(n * 3);
  const sum = [0, 0, 0];
  const normal = new Float32Array(n * 2);
  const shade = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    shade[i] = (ao[i]! / 255) * mix(0.35, 1, own[i]!);
    const flat = 128 / Math.pow(broad[i]!, 0.85);
    for (let k = 0; k < 3; k++) {
      const v = mix(light[i]!, diff[i * 3 + k]!, s.saturation) * flat * mix(0.62, 1, own[i]!);
      color[i * 3 + k] = v;
      sum[k]! += v;
    }
    normal[i * 2] = nor[i * 3]! / 127.5 - 1;
    normal[i * 2 + 1] = nor[i * 3 + 1]! / 127.5 - 1;
  }
  for (let i = 0; i < color.length; i++) color[i]! *= s.tone[i % 3]! / (sum[i % 3]! / n);
  await write(name, { color, height, rough: Float32Array.from(rough, (v) => v / 255), ao: shade, normal });
}

// ---------------------------------------------------------------- birken

/** Støj, der gentager sig efter px × py celler. */
function noise(u: number, v: number, px: number, py: number, seed: number): number {
  const x = u * px;
  const y = v * py;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = smooth(0, 1, x - i);
  const g = smooth(0, 1, y - j);
  const [a, b, c, d] = [wrap(i, px), wrap(i + 1, px), wrap(j, py), wrap(j + 1, py)];
  return mix(mix(hash2(a, c, seed), hash2(b, c, seed), f), mix(hash2(a, d, seed), hash2(b, d, seed), f), g);
}
/** Fraktal støj: samme støj i stadig mindre skala, 0-1. */
function fbm(u: number, v: number, px: number, py: number, seed: number, octaves: number): number {
  let sum = 0;
  let total = 0;
  for (let i = 0, amp = 0.5; i < octaves; i++, amp *= 0.5) {
    sum += amp * noise(u, v, px << i, py << i, seed + i);
    total += amp;
  }
  return sum / total;
}

/** Hvid næver med vandrette korkporer, papir, der skaller af i flager, og sorte, revnede ar. */
function birchAt(u: number, v: number): { height: number; color: Color; rough: number } {
  const n = fbm(u, v, 5, 6, 3, 6);
  const warp = (n - 0.5) * 0.05;
  const pore = smooth(0.66, 0.76, noise(u, v + warp, 7, 70, 11)) * smooth(0.4, 0.62, noise(u, v, 9, 14, 12));
  const fine = smooth(0.7, 0.8, noise(u, v + warp, 16, 150, 14)) * 0.6;
  const peel = smooth(0.52, 0.56, fbm(u, v + warp, 3, 9, 51, 4));
  const scar = smooth(0.63, 0.71, fbm(u, v, 5, 8, 23, 5) + 0.12 * (fbm(u, v, 24, 9, 8, 3) - 0.5));
  const crack = scar * fbm(u, v, 26, 12, 8, 4);
  const height = 0.55 + n * 0.12 + peel * 0.16 - pore * 0.28 - fine * 0.1 - scar * 0.12 + crack * 0.5;
  const paper = blend([222, 216, 203], [196, 178, 158], smooth(0.4, 0.7, n) * 0.7 + peel * 0.25);
  const color = blend(paper, blend([26, 23, 22], [74, 66, 60], crack), Math.max(pore * 0.8, fine * 0.55, scar * 0.95));
  return { height, color, rough: 0.6 + 0.32 * scar + 0.1 * pore };
}

async function bakeBirch() {
  const n = SIZE * SIZE;
  const m: Maps = { color: new Float32Array(n * 3), height: new Float32Array(n), rough: new Float32Array(n), ao: new Float32Array(n), normal: new Float32Array(n * 2) };
  for (let i = 0; i < n; i++) {
    const s = birchAt((i % SIZE) / SIZE, Math.floor(i / SIZE) / SIZE);
    m.color.set(s.color, i * 3);
    m.height[i] = s.height;
    m.rough[i] = s.rough;
  }
  const RELIEF = 22;
  m.ao = bakeOcclusion(m.height, RELIEF);
  const h = (x: number, y: number) => m.height[wrap(y) * SIZE + wrap(x)]!;
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      // Billedets række 0 er øverst, så y vender modsat normalkortets.
      const nx = ((h(x - 1, y) - h(x + 1, y)) * RELIEF) / 2;
      const ny = ((h(x, y + 1) - h(x, y - 1)) * RELIEF) / 2;
      const l = Math.hypot(nx, ny, 1);
      m.normal.set([nx / l, ny / l], (y * SIZE + x) * 2);
      const i = y * SIZE + x;
      for (let k = 0; k < 3; k++) m.color[i * 3 + k]! *= mix(0.7, 1, m.ao[i]!);
    }
  m.height = stretch(m.height);
  await write("birch", m);
}

await Promise.all([bakeBirch(), ...Object.entries(SCANS).map(([name, s]) => bakeScan(name, s))]);

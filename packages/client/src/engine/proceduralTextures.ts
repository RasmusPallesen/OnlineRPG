import { createRng, hash2 } from "@onlinerpg/shared";
import type { TreeSpecies } from "./fractalTree";

/**
 * Procedurale teksturer til træerne. Barken er en højdeformel: farve, normal og
 * ruhed regnes af samme højde, så de altid passer sammen, og teksturen gentager
 * sig sømløst. Løvet er en kvist tegnet på et lærred. Intet hentes som fil.
 */
type Color = [number, number, number];

const wrap = (a: number, n: number) => ((a % n) + n) % n;
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const blend = (a: Color, b: Color, t: number): Color => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Støj, der gentager sig efter px × py celler. */
function noise(u: number, v: number, px: number, py: number, seed: number): number {
  const x = u * px;
  const y = v * py;
  const i = Math.floor(x);
  const j = Math.floor(y);
  const f = smooth(0, 1, x - i);
  const g = smooth(0, 1, y - j);
  const a = wrap(i, px);
  const b = wrap(i + 1, px);
  const c = wrap(j, py);
  const d = wrap(j + 1, py);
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

/** Celler (Worley): afstanden ind til nærmeste cellegrænse og cellens eget tal. */
function cells(u: number, v: number, px: number, py: number, seed: number): { edge: number; id: number } {
  const x = u * px;
  const y = v * py;
  const i = Math.floor(x);
  const j = Math.floor(y);
  let near = 9;
  let second = 9;
  let id = 0;
  for (let q = -1; q <= 1; q++)
    for (let p = -1; p <= 1; p++) {
      const cx = wrap(i + p, px);
      const cy = wrap(j + q, py);
      const dx = i + p + 0.15 + 0.7 * hash2(cx, cy, seed) - x;
      const dy = j + q + 0.15 + 0.7 * hash2(cx, cy, seed + 7) - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < near) {
        second = near;
        near = d;
        id = hash2(cx, cy, seed + 13);
      } else if (d < second) second = d;
    }
  return { edge: second - near, id };
}

interface Bark {
  /** Hvor dybt højden ses i normalkortet. */
  depth: number;
  at(u: number, v: number): { height: number; color: Color; rough: number };
}

export const BARKS: Record<TreeSpecies, Bark> = {
  // Lodrette, krogede furer med lyse lavpletter på ryggene.
  oak: {
    depth: 9,
    at(u, v) {
      const wu = u + (fbm(u, v, 4, 3, 3, 3) - 0.5) * 0.16;
      const wv = v + (fbm(u, v, 3, 5, 9, 3) - 0.5) * 0.2;
      const ridge = smooth(0, 0.5, cells(wu, wv, 15, 4, 21).edge);
      const height = ridge * 0.5 + fbm(wu, v, 24, 5, 5, 5) * 0.5;
      const lichen = smooth(0.6, 0.8, fbm(u, v, 5, 5, 40, 4)) * ridge * 0.55;
      return { height, color: blend(blend([52, 42, 34], [112, 97, 80], smooth(0.15, 0.8, height)), [142, 134, 116], lichen), rough: 0.96 - 0.1 * height };
    },
  },
  // Hvid med vandrette korkporer og sorte, revnede ar.
  birch: {
    depth: 3,
    at(u, v) {
      const n = fbm(u, v, 6, 6, 3, 5);
      const pore = smooth(0.7, 0.78, noise(u, v, 5, 46, 11)) * smooth(0.35, 0.6, noise(u, v, 8, 8, 12));
      const { edge } = cells(u + (n - 0.5) * 0.2, v + (n - 0.5) * 0.15, 3, 4, 31);
      const scar = smooth(0.72, 0.8, fbm(u, v, 3, 5, 17, 4) + (0.25 - Math.min(0.25, edge)) * 0.6);
      const height = 0.72 + n * 0.25 - pore * 0.4 - scar * (0.3 + 0.35 * fbm(u, v, 20, 12, 8, 3));
      const color = blend(blend([224, 219, 207], [190, 180, 166], smooth(0.42, 0.68, n)), [38, 34, 32], Math.max(pore * 0.75, scar * 0.92));
      return { height, color, rough: 0.62 + 0.3 * scar };
    },
  },
  // Rødbrune, løse skæl.
  spruce: {
    depth: 7,
    at(u, v) {
      const w = (fbm(u, v, 5, 5, 3, 3) - 0.5) * 0.14;
      const { edge, id } = cells(u + w, v + w, 13, 9, 5);
      const height = smooth(0, 0.3, edge) * (0.3 + 0.3 * id) + fbm(u, v, 22, 16, 5, 5) * 0.4;
      return { height, color: blend([54, 40, 32], blend([126, 92, 72], [134, 116, 102], id), smooth(0.05, 0.7, height)), rough: 0.95 };
    },
  },
  // Bøgens bark er glat og grå med svage tværgående folder og blege lavpletter.
  beech: {
    depth: 2.2,
    at(u, v) {
      const n = fbm(u, v, 5, 7, 3, 5);
      const fold = smooth(0.62, 0.8, noise(u, v, 3, 34, 11)) * smooth(0.35, 0.7, noise(u, v, 6, 6, 12));
      const lichen = smooth(0.55, 0.72, fbm(u, v, 6, 6, 40, 4));
      const height = 0.66 + n * 0.3 - fold * 0.25;
      return { height, color: blend(blend([96, 94, 86], [136, 133, 122], smooth(0.35, 0.65, n)), [158, 162, 146], lichen * 0.55), rough: 0.82 };
    },
  },
  // Grå, dybt furet.
  willow: {
    depth: 10,
    at(u, v) {
      const wu = u + (fbm(u, v, 3, 3, 3, 3) - 0.5) * 0.26;
      const wv = v + (fbm(u, v, 3, 4, 9, 3) - 0.5) * 0.24;
      const ridge = smooth(0, 0.55, cells(wu, wv, 11, 3, 21).edge);
      const height = ridge * 0.6 + fbm(wu, v, 20, 6, 5, 5) * 0.4;
      return { height, color: blend([48, 43, 36], [124, 114, 96], smooth(0.12, 0.8, height)), rough: 0.96 };
    },
  },
  // Store rødlige plader.
  pine: {
    depth: 7,
    at(u, v) {
      const w = (fbm(u, v, 4, 4, 3, 3) - 0.5) * 0.2;
      const { edge, id } = cells(u + w, v + w, 7, 4, 5);
      const height = smooth(0, 0.24, edge) * (0.45 + 0.2 * id) + fbm(u, v, 18, 14, 5, 5) * 0.32;
      return { height, color: blend([58, 38, 28], blend([158, 98, 62], [142, 112, 92], id), smooth(0.08, 0.65, height)), rough: 0.93 };
    },
  },
};

export interface BarkMaps {
  size: number;
  color: Uint8Array<ArrayBuffer>;
  normal: Uint8Array<ArrayBuffer>;
  /** Ruheden ligger i den grønne kanal, som three.js læser. */
  rough: Uint8Array<ArrayBuffer>;
}

export function bakeBark(species: TreeSpecies, size: number): BarkMaps {
  const bark = BARKS[species];
  const heights = new Float32Array(size * size);
  const color = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const rough = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const s = bark.at(x / size, y / size);
      heights[i] = s.height;
      // Furerne får lidt skygge (indbygget ambient occlusion).
      const ao = 0.72 + 0.28 * smooth(0.1, 0.6, s.height);
      color.set([s.color[0] * ao, s.color[1] * ao, s.color[2] * ao, 255], i * 4);
      rough.set([255, s.rough * 255, 0, 255], i * 4);
    }
  const h = (x: number, y: number) => heights[wrap(y, size) * size + wrap(x, size)]!;
  const k = (bark.depth * size) / 512;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const nx = (h(x - 1, y) - h(x + 1, y)) * k;
      const ny = (h(x, y - 1) - h(x, y + 1)) * k;
      const l = Math.hypot(nx, ny, 1);
      normal.set([(nx / l) * 127 + 128, (ny / l) * 127 + 128, 127 / l + 128, 255], (y * size + x) * 4);
    }
  return { size, color, normal, rough };
}

const HUES: Record<TreeSpecies, number> = { oak: 86, birch: 74, spruce: 122, beech: 80, willow: 72, pine: 104 };

/** Bladkort: en kvist med blade eller nåle og gennemsigtig baggrund (række 0 nederst, som WebGL vil have det). */
export function drawLeafCard(species: TreeSpecies): { size: number; data: Uint8Array<ArrayBuffer> } {
  const S = 512;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  const rng = createRng(5);
  const tone = (light: number, saturation: number) => `hsl(${HUES[species] + (rng() - 0.5) * 16} ${saturation}% ${light + (rng() - 0.5) * 10}%)`;
  const line = (x: number, y: number, a: number, len: number, width: number, color: string) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  };
  g.lineCap = "round";

  if (species === "spruce") {
    const sprig = (x: number, y: number, a: number, len: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const t = i / n;
        for (const s of [-1, 1])
          line(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a + s * (0.75 + rng() * 0.35), 15 + rng() * 10, 2.6, tone(17 + t * 15 + rng() * 6, 24));
      }
      line(x, y, a, len, 4, "#4a3526");
    };
    for (let k = 0; k < 10; k++) {
      const t = k / 10;
      const len = (1 - t) * 190 + 40;
      for (const s of [-1, 1]) sprig(S / 2, S - 8 - t * (S - 60), -Math.PI / 2 + s * 0.95, len * (0.85 + rng() * 0.2), Math.ceil(len / 5.5));
    }
    sprig(S / 2, S - 4, -Math.PI / 2, S - 30, 90);
  } else if (species === "willow") {
    // Tynde kviste fra billedets bund (kvisten i træet) til toppen (spidsen, der hænger nederst).
    for (let k = 0; k < 15; k++) {
      let x = S * (0.06 + 0.88 * ((k * 0.618) % 1));
      const len = S * (0.62 + rng() * 0.36);
      const sway = (rng() - 0.5) * 0.5;
      const shade = 0.4 + 0.6 * (k / 15);
      let px = x;
      let py = S;
      for (let i = 1; i <= 34; i++) {
        const t = i / 34;
        const y = S - len * t;
        x += Math.sin(t * 5 + k) * sway * 3;
        g.strokeStyle = "#6d6a35";
        g.lineWidth = 2.6 - 1.6 * t;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(x, y);
        g.stroke();
        [px, py] = [x, y];
        for (const s of [-1, 1]) {
          const a = -Math.PI / 2 + s * (0.42 + rng() * 0.4);
          const l = 21 + rng() * 14;
          g.fillStyle = tone(24 + 16 * shade + rng() * 8, 34);
          g.beginPath();
          g.moveTo(x, y);
          g.quadraticCurveTo(x + Math.cos(a - 0.25) * l * 0.6, y + Math.sin(a - 0.25) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
          g.quadraticCurveTo(x + Math.cos(a + 0.25) * l * 0.6, y + Math.sin(a + 0.25) * l * 0.6, x, y);
          g.fill();
        }
      }
    }
  } else if (species === "pine") {
    // Runde børster af lange nåle for enden af hver kvist.
    for (let k = 0; k < 15; k++) {
      const a = -Math.PI / 2 + (((k * 0.618) % 1) - 0.5) * 4.6;
      const len = 70 + rng() * 125;
      const [x0, y0] = [S / 2, S * 0.56];
      line(x0, y0, a, len, 5, "#6b4a33");
      const [x, y] = [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
      for (let i = 0; i < 74; i++) line(x, y, a + (rng() - 0.5) * 4.2, 30 + rng() * 32, 2.7, tone(18 + 14 * (k / 15) + rng() * 8, 27));
    }
  } else {
    const oak = species === "oak";
    const leaf = (x: number, y: number, a: number, s: number, shade: number) => {
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = tone(17 + 20 * shade + rng() * 7, 30);
      g.beginPath();
      g.moveTo(0, 0);
      if (oak) {
        // Egebladets bølgede kant, frem ad den ene side og tilbage ad den anden.
        for (const q of [-1, 1])
          for (let i = 0; i <= 14; i++) {
            const t = q < 0 ? i / 14 : 1 - i / 14;
            g.lineTo(t * s, q * s * 0.27 * Math.sin(Math.PI * t ** 0.75) * (1 + 0.25 * Math.cos(t * 26)));
          }
      } else {
        g.quadraticCurveTo(s * 0.3, -s * 0.62, s, 0);
        g.quadraticCurveTo(s * 0.3, s * 0.62, 0, 0);
      }
      g.fill();
      line(0, 0, 0, s * 0.9, 1.6, "rgb(210 220 140 / 0.35)");
      g.restore();
    };
    // De bageste kviste er mørkest, så klyngen får dybde.
    const twigs = oak ? 13 : 15;
    const perTwig = oak ? 8 : 11;
    const x = S / 2;
    const y = S * 0.54;
    for (let k = 0; k < twigs; k++) {
      const a = -Math.PI / 2 + (((k * 0.618) % 1) - 0.5) * 5;
      const len = 110 + rng() * 130;
      line(x, y, a, len, 3, "#4d3b28");
      for (let i = 0; i < perTwig; i++) {
        const t = 0.15 + 0.85 * (i / perTwig);
        const px = x + Math.cos(a) * len * t;
        const py = y + Math.sin(a) * len * t;
        const s = (46 + rng() * 26) * (oak ? 0.86 : 0.52);
        const la = a + (i % 2 ? 1 : -1) * (0.5 + rng() * 0.7);
        const ex = px + Math.cos(la) * s;
        const ey = py + Math.sin(la) * s;
        if (Math.min(ex, ey) > 6 && Math.max(ex, ey) < S - 6) leaf(px, py, la, s, k / twigs);
      }
    }
  }

  const src = g.getImageData(0, 0, S, S).data;
  const mean = [0, 0, 0];
  let solid = 0;
  for (let i = 0; i < src.length; i += 4) {
    if (src[i + 3]! <= 200) continue;
    for (let k = 0; k < 3; k++) mean[k]! += src[i + k]!;
    solid++;
  }
  // Gennemsigtige pixels får løvets middelfarve, så kanterne ikke bliver mørke på afstand (mipmaps).
  const data = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const o = ((S - 1 - y) * S + x) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = src[i + 3]! > 60 ? src[i + k]! : mean[k]! / solid;
      data[o + 3] = src[i + 3]!;
    }
  return { size: S, data };
}

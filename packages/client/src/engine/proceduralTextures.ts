import { createRng } from "@onlinerpg/shared";
import type { TreeSpecies } from "./fractalTree";

/** Træernes løv: en kvist tegnet på et lærred ved indlæsningen. Barken er bagt på forhånd (scripts/bake-bark.ts). */
const HUES: Record<TreeSpecies, number> = { oak: 86, birch: 74, spruce: 122, beech: 80, willow: 80, pine: 104 };

/** Bladkort: en kvist med blade eller nåle og gennemsigtig baggrund (række 0 nederst, som WebGL vil have det). */
export function drawLeafCard(species: TreeSpecies): { size: number; data: Uint8Array<ArrayBuffer> } {
  // Mål i tegningen er 512 enheder; billedet er dobbelt så fint, så bladene kan være små.
  const S = 512;
  const size = S * 2;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true })!;
  g.scale(size / S, size / S);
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
          line(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a + s * (0.75 + rng() * 0.35), 12 + rng() * 9, 1.8, tone(17 + t * 15 + rng() * 6, 24));
      }
      line(x, y, a, len, 4, "#4a3526");
    };
    for (let k = 0; k < 14; k++) {
      const t = k / 14;
      const len = (1 - t) * 190 + 40;
      for (const s of [-1, 1]) sprig(S / 2, S - 8 - (t + (s > 0 ? 0.03 : 0)) * (S - 60), -Math.PI / 2 + s * (0.8 + rng() * 0.35), len * (0.55 + rng() * 0.55), Math.ceil(len / 3.4));
    }
    sprig(S / 2, S - 4, -Math.PI / 2, S - 30, 130);
  } else if (species === "willow") {
    // Kvistene springer ud fra grenen midt i billedets bund (kortets overkant), buer udad som et springvand og
    // hænger så lodret. Begyndte de alle på en vandret linje, ville hvert kort få en lige overkant og kronen en flad top.
    const strands = 22;
    for (let k = 0; k < strands; k++) {
      const goal = S * (0.05 + 0.9 * ((k * 0.618) % 1));
      const wide = Math.abs(goal / S - 0.5) * 2;
      const root = S * 0.5 + (goal - S * 0.5) * 0.18;
      const len = S * (0.42 + rng() * 0.46);
      const arch = S * 0.07 * rng() * (1 - 0.6 * wide);
      // De yderste kviste er længst om at nå ud og falder imens, så kortets overkant bliver en rund hvælving.
      const bend = 0.14 + 0.3 * wide * (0.6 + 0.6 * rng());
      const slump = S * (0.05 + 0.24 * wide ** 2) * (0.6 + 0.7 * rng());
      const sway = (rng() - 0.5) * 0.5;
      const shade = 0.4 + 0.6 * (k / strands);
      let [px, py] = [root, S * 0.9];
      for (let i = 1; i <= 36; i++) {
        const t = i / 36;
        const out = Math.min(1, t / bend);
        const x = root + (goal - root) * Math.sin((out * Math.PI) / 2) + Math.sin(t * 5 + k) * sway * 60 * t;
        const y = S * 0.9 + arch * Math.sin(Math.PI * Math.min(1, out * 0.8)) - slump * out ** 1.6 - (len - slump) * t ** 1.5;
        g.strokeStyle = "#6d6a35";
        g.lineWidth = 2.6 - 1.6 * t;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(x, y);
        g.stroke();
        const way = Math.atan2(y - py, x - px);
        [px, py] = [x, y];
        for (const s of [-1, 1]) {
          const a = way + s * (0.42 + rng() * 0.4);
          const l = 21 + rng() * 14;
          g.fillStyle = tone(18 + 14 * shade + rng() * 7, 32);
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
    for (let k = 0; k < 19; k++) {
      const a = -Math.PI / 2 + (((k * 0.618) % 1) - 0.5) * 5.2;
      const len = 50 + rng() * 150;
      const [x0, y0] = [S / 2, S * 0.56];
      line(x0, y0, a, len, 2.6, "#4f3b2a");
      const [x, y] = [x0 + Math.cos(a) * len, y0 + Math.sin(a) * len];
      for (let i = 0; i < 62; i++) line(x, y, a + (rng() - 0.5) * 4.2, 26 + rng() * 26, 1.5, tone(18 + 14 * (k / 24) + rng() * 8, 27));
    }
  } else {
    const oak = species === "oak";
    const leaf = (x: number, y: number, a: number, s: number, shade: number) => {
      const [ex, ey] = [x + Math.cos(a) * s, y + Math.sin(a) * s];
      if (Math.min(x, y, ex, ey) < 5 || Math.max(x, y, ex, ey) > S - 5) return;
      g.save();
      g.translate(x, y);
      g.rotate(a);
      g.fillStyle = tone(15 + 21 * shade + rng() * 8, 30);
      g.beginPath();
      g.moveTo(0, 0);
      if (oak) {
        // Egebladets bølgede kant, frem ad den ene side og tilbage ad den anden.
        for (const q of [-1, 1])
          for (let i = 0; i <= 14; i++) {
            const t = q < 0 ? i / 14 : 1 - i / 14;
            g.lineTo(t * s, q * s * 0.3 * Math.sin(Math.PI * t ** 0.75) * (1 + 0.22 * Math.cos(t * 26)));
          }
      } else {
        g.quadraticCurveTo(s * 0.3, -s * 0.66, s, 0);
        g.quadraticCurveTo(s * 0.3, s * 0.66, 0, 0);
      }
      g.fill();
      line(0, 0, 0, s * 0.9, 0.9, "rgb(210 220 140 / 0.35)");
      g.restore();
    };
    // Grene, der deler sig i småkviste med blade. De bageste er mørkest, så klyngen får dybde.
    const boughs = 14;
    const size0 = oak ? 25 : species === "birch" ? 17 : 21;
    const x = S / 2;
    const y = S * 0.54;
    for (let k = 0; k < boughs; k++) {
      const shade = k / boughs;
      const a = -Math.PI / 2 + (((k * 0.618) % 1) - 0.5) * 5.4;
      const len = 95 + rng() * 135;
      line(x, y, a, len, 2.6, "#4d3b28");
      for (let j = 0; j < 9; j++) {
        const t = 0.18 + 0.82 * (j / 8);
        const [px, py] = [x + Math.cos(a) * len * t, y + Math.sin(a) * len * t];
        const ta = j === 8 ? a : a + (j % 2 ? 1 : -1) * (0.55 + rng() * 0.5);
        const tl = 24 + rng() * 32;
        line(px, py, ta, tl, 1.3, "#54432d");
        for (let i = 0; i < 6; i++) {
          const f = 0.2 + 0.8 * (i / 5);
          leaf(px + Math.cos(ta) * tl * f, py + Math.sin(ta) * tl * f, i === 5 ? ta : ta + (i % 2 ? 1 : -1) * (0.6 + rng() * 0.6), size0 * (0.75 + rng() * 0.5), shade);
        }
      }
    }
  }

  const src = g.getImageData(0, 0, size, size).data;
  const mean = [0, 0, 0];
  let solid = 0;
  for (let i = 0; i < src.length; i += 4) {
    if (src[i + 3]! <= 200) continue;
    for (let k = 0; k < 3; k++) mean[k]! += src[i + k]!;
    solid++;
  }
  // Gennemsigtige pixels får løvets middelfarve, så kanterne ikke bliver mørke på afstand (mipmaps).
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const o = ((size - 1 - y) * size + x) * 4;
      for (let k = 0; k < 3; k++) data[o + k] = src[i + 3]! > 60 ? src[i + k]! : mean[k]! / solid;
      data[o + 3] = src[i + 3]!;
    }
  return { size, data };
}

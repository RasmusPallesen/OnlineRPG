import { createRng } from "@onlinerpg/shared";
import type { TreeSpecies } from "./fractalTree";

/** Træernes løv: en kvist tegnet på et lærred ved indlæsningen. Barken er bagt på forhånd (scripts/bake-bark.ts). */
const HUES: Record<TreeSpecies, number> = { oak: 86, birch: 74, spruce: 122, beech: 80, willow: 80, pine: 112, snag: 60 };

export interface LeafCard {
  size: number;
  data: Uint8Array<ArrayBuffer>;
  /**
   * Det, der er tilbage, når løvet falder (kun løvtræer), to tal pr. pixel: kvistenes dækning, også bag bladene, og
   * det øverste blads tilfældige tal, som afgør, hvornår netop det blad falder.
   */
  rest: Uint8Array<ArrayBuffer> | null;
}

/** Bladkort: en kvist med blade eller nåle og gennemsigtig baggrund (række 0 nederst, som WebGL vil have det). */
export function drawLeafCard(species: TreeSpecies): LeafCard {
  // Mål i tegningen er 512 enheder; billedet er dobbelt så fint, så bladene kan være små.
  const S = 512;
  const size = S * 2;
  const sheet = () => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const c = canvas.getContext("2d", { willReadFrequently: true })!;
    c.scale(size / S, size / S);
    c.lineCap = "round";
    return c;
  };
  const g = sheet();
  // Kvistene alene og bladenes tal. De har deres egen tilfældighed, så selve løvet tegnes, som det altid har været.
  const falls = species !== "spruce" && species !== "pine";
  const twigs = falls ? sheet() : null;
  const lots = falls ? sheet() : null;
  const luck = createRng(17);
  /** En kvist, som bliver siddende om vinteren; lidt kraftigere end bag løvet, så den kan ses mod himlen. */
  const twig = (x0: number, y0: number, x1: number, y1: number, width: number) => {
    if (!twigs) return;
    twigs.lineWidth = width;
    twigs.beginPath();
    twigs.moveTo(x0, y0);
    twigs.lineTo(x1, y1);
    twigs.stroke();
  };
  const fallsAt = () => {
    const v = Math.floor(luck() * 256);
    lots!.fillStyle = `rgb(${v} ${v} ${v})`;
  };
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
        twig(px, py, x, y, 3 - 1.6 * t);
        const way = Math.atan2(y - py, x - px);
        [px, py] = [x, y];
        for (const s of [-1, 1]) {
          const a = way + s * (0.42 + rng() * 0.4);
          const l = 21 + rng() * 14;
          g.fillStyle = tone(18 + 14 * shade + rng() * 7, 32);
          const path = new Path2D();
          path.moveTo(x, y);
          path.quadraticCurveTo(x + Math.cos(a - 0.25) * l * 0.6, y + Math.sin(a - 0.25) * l * 0.6, x + Math.cos(a) * l, y + Math.sin(a) * l);
          path.quadraticCurveTo(x + Math.cos(a + 0.25) * l * 0.6, y + Math.sin(a + 0.25) * l * 0.6, x, y);
          g.fill(path);
          fallsAt();
          lots!.fill(path);
        }
      }
    }
  } else if (species === "pine") {
    // En forgrenet kvist med lange, tynde nåle, som stritter hver for sig: står de tæt, flyder et skud sammen til et blad.
    const shoot = (x: number, y: number, a: number, len: number, shade: number) => {
      line(x, y, a, len, 2.6, "#5a4433");
      const n = Math.round(len * 0.75);
      for (let i = 0; i < n; i++) {
        const t = 0.12 + 0.88 * (i / n);
        const spread = (i % 2 ? 1 : -1) * (1.25 - 0.75 * t + (rng() - 0.5) * 0.5);
        line(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a + spread, 20 + rng() * 17, 1.4, tone(16 + 13 * shade + rng() * 9, 21));
      }
      // Kosten for enden af skuddet.
      for (let i = 0; i < 7; i++) line(x + Math.cos(a) * len, y + Math.sin(a) * len, a + (i / 6 - 0.5) * 1.7, 22 + rng() * 15, 1.4, tone(20 + 13 * shade + rng() * 9, 21));
    };
    const stem = (a: number, len: number, n: number) => {
      const [x, y] = [S / 2, S - 6];
      line(x, y, a, len, 3.8, "#5a4433");
      for (let k = 0; k < n; k++) {
        const t = 0.25 + 0.75 * (k / (n - 1));
        const side = k === n - 1 ? 0 : (k % 2 ? 1 : -1) * (0.6 + rng() * 0.4);
        shoot(x + Math.cos(a) * len * t, y + Math.sin(a) * len * t, a + side, 34 + rng() * 42, k / n);
      }
    };
    stem(-Math.PI / 2 - 0.7, 270 + rng() * 60, 11);
    stem(-Math.PI / 2 + 0.7, 270 + rng() * 60, 11);
    stem(-Math.PI / 2 - 0.2, 420, 13);
    stem(-Math.PI / 2 + 0.28, 360, 11);
  } else {
    const oak = species === "oak";
    const leaf = (x: number, y: number, a: number, s: number, shade: number) => {
      const [ex, ey] = [x + Math.cos(a) * s, y + Math.sin(a) * s];
      if (Math.min(x, y, ex, ey) < 5 || Math.max(x, y, ex, ey) > S - 5) return;
      const path = new Path2D();
      path.moveTo(0, 0);
      if (oak) {
        // Egebladets bølgede kant, frem ad den ene side og tilbage ad den anden.
        for (const q of [-1, 1])
          for (let i = 0; i <= 14; i++) {
            const t = q < 0 ? i / 14 : 1 - i / 14;
            path.lineTo(t * s, q * s * 0.3 * Math.sin(Math.PI * t ** 0.75) * (1 + 0.22 * Math.cos(t * 26)));
          }
      } else {
        path.quadraticCurveTo(s * 0.3, -s * 0.66, s, 0);
        path.quadraticCurveTo(s * 0.3, s * 0.66, 0, 0);
      }
      fallsAt();
      for (const c of [g, lots!]) {
        c.save();
        c.translate(x, y);
        c.rotate(a);
      }
      g.fillStyle = tone(15 + 21 * shade + rng() * 8, 30);
      g.fill(path);
      lots!.fill(path);
      lots!.restore();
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
      twig(x, y, x + Math.cos(a) * len, y + Math.sin(a) * len, 3.2);
      for (let j = 0; j < 9; j++) {
        const t = 0.18 + 0.82 * (j / 8);
        const [px, py] = [x + Math.cos(a) * len * t, y + Math.sin(a) * len * t];
        const ta = j === 8 ? a : a + (j % 2 ? 1 : -1) * (0.55 + rng() * 0.5);
        const tl = 24 + rng() * 32;
        line(px, py, ta, tl, 1.3, "#54432d");
        twig(px, py, px + Math.cos(ta) * tl, py + Math.sin(ta) * tl, 2);
        // De yderste skud, som løvet ellers skjuler. Ingen ved midten, hvor grenene mødes, for dér bliver kortet til en klat.
        for (let i = 0; i < (j < 3 ? 0 : 4); i++) {
          const f = 0.3 + 0.2 * i;
          const [qx, qy] = [px + Math.cos(ta) * tl * f, py + Math.sin(ta) * tl * f];
          const qa = ta + (i % 2 ? 1 : -1) * (0.45 + luck() * 0.5);
          const ql = 14 + luck() * 18;
          twig(qx, qy, qx + Math.cos(qa) * ql, qy + Math.sin(qa) * ql, 1.5);
        }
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
  let rest: LeafCard["rest"] = null;
  if (twigs && lots) {
    const bare = twigs.getImageData(0, 0, size, size).data;
    const lot = lots.getImageData(0, 0, size, size).data;
    rest = new Uint8Array(size * size * 2);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const o = ((size - 1 - y) * size + x) * 2;
        rest[o] = bare[i + 3]!;
        rest[o + 1] = lot[i + 3]! > 60 ? lot[i]! : 128;
      }
  }
  return { size, data, rest };
}

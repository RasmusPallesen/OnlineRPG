import * as THREE from "three";
import { FloddalPlan, fencePieces, toTown, townPlace } from "@onlinerpg/shared";
import type { Mason, V3 } from "./architecture";
import type { Town } from "./floddalHouses";

/**
 * Rekvisitterne i Floddal: brønden på torvet, boder, vogne, høstakke, bistader, både, hegn og kirkegårdens mur. De
 * mures af de samme teksturer som husene og ligger i de samme net, så de næsten ikke koster tegnekald.
 * Pladserne og kollisionen står i shared/world/floddal.ts.
 */
type Kind = FloddalPlan.ThingKind;
export const c = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
export const WOOD = c(0x6a5540);
export const PALE = c(0x8c7559);
export const DARK = c(0x3a2d22);
const STONE = c(0xa39a88);
export const MOSSY = c(0x7f7a68);
export const IRON = c(0x2b2a29);
const STRAW = c(0xb89a56);
const HAY = c(0xa69351);
const SACK = c(0xa58f6b);
const LEAF = c(0x4a672b);
const X: V3 = [1, 0, 0];

/** Et stykke stof, der hænger mellem fire hjørner; ses fra begge sider. */
export function cloth(m: Mason, p: readonly V3[], tint: THREE.Color, out: V3) {
  m.soft = true;
  m.poly(p, "plaster", tint, out, [0, 1, 0], [1, 1, 0.9, 0.9]);
  m.poly(p.map(([x, y, z]): V3 => [x - out[0] * 0.02, y - out[1] * 0.02, z - out[2] * 0.02]), "plaster", tint, [-out[0], -out[1], -out[2]], [0, 1, 0], [0.7, 0.7, 0.6, 0.6]);
  m.soft = false;
}
function barrel(m: Mason, x: number, z: number, y = 0, lying = false) {
  if (!lying) {
    m.lathe(x, z, [[0.27, y], [0.35, y + 0.28], [0.36, y + 0.48], [0.35, y + 0.68], [0.27, y + 0.95]], 11, "boards", PALE, m.rng() * 6, [0.6, 0.9, 1, 1, 0.95]);
    m.lathe(x, z, [[0.27, y + 0.93], [0, y + 0.93]], 11, "boards", WOOD);
    for (const h of [0.2, 0.74]) m.lathe(x, z, [[0.345, y + h], [0.36, y + h + 0.04], [0.352, y + h + 0.08]], 11, "timber", IRON);
    return;
  }
  // Liggende tønde: skiver langs z.
  const r = [0.27, 0.35, 0.36, 0.35, 0.27];
  for (let i = 1; i < 5; i++)
    for (let k = 0; k < 10; k++) {
      const p = (j: number, q: number): V3 => [x + Math.cos((q / 10) * 6.2832) * r[j]!, y + 0.36 + Math.sin((q / 10) * 6.2832) * r[j]!, z - 0.47 + j * 0.235];
      const a = ((k + 0.5) / 10) * 6.2832;
      m.poly([p(i - 1, k), p(i - 1, k + 1), p(i, k + 1), p(i, k)], "boards", PALE, [Math.cos(a), Math.sin(a), 0], [0, 0, 1], undefined, [k * 0.2, 0]);
    }
  for (const s of [-1, 1]) m.poly(Array.from({ length: 10 }, (_, q): V3 => [x + Math.cos((q / 10) * 6.2832) * 0.27, y + 0.36 + Math.sin((q / 10) * 6.2832) * 0.27, z + s * 0.45]), "boards", WOOD, [0, 0, s]);
}
export function crate(m: Mason, x: number, y: number, z: number, s: number, turn: number, fill?: THREE.Color) {
  const at = (dx: number, dy: number, dz: number): V3 => [x + Math.cos(turn) * dx + Math.sin(turn) * dz, y + dy, z - Math.sin(turn) * dx + Math.cos(turn) * dz];
  m.box([s, s * 0.8, s], at(0, s * 0.4, 0), "boards", PALE, 0, turn, 0.8);
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) m.box([0.07, s * 0.84, 0.07], at(dx * s * 0.48, s * 0.42, dz * s * 0.48), "timber", WOOD, 1, turn);
  if (!fill) return;
  // Grøntsager i toppen.
  for (let i = 0; i < 12; i++) {
    const r = 0.055 + m.rng() * 0.035;
    m.box([r * 2, r * 1.7, r * 2], at((m.rng() - 0.5) * s * 0.8, s * 0.82 + m.rng() * 0.05, (m.rng() - 0.5) * s * 0.8), "plaster", fill.clone().multiplyScalar(0.8 + m.rng() * 0.4), 1, m.rng() * 3);
  }
}
export function sack(m: Mason, x: number, y: number, z: number, k = 1) {
  m.lathe(x, z, [[0.2 * k, y], [0.29 * k, y + 0.12 * k], [0.27 * k, y + 0.42 * k], [0.1 * k, y + 0.6 * k], [0.13 * k, y + 0.7 * k], [0, y + 0.68 * k]], 8, "plaster", SACK, m.rng() * 6, [0.55, 0.85, 1, 0.8, 1, 0.9]);
}
function basket(m: Mason, x: number, y: number, z: number, r: number, fill: THREE.Color) {
  m.lathe(x, z, [[r * 0.72, y], [r, y + r * 0.95], [r * 1.06, y + r]], 10, "thatch", c(0x86643a), 0, [0.6, 1, 1]);
  m.lathe(x, z, [[r, y + r * 0.86], [r * 0.5, y + r * 1.12], [0, y + r * 1.2]], 10, "thatch", fill, 0, [0.75, 1, 1.1]);
}
/** Et hjul, der står lodret i planen på tværs af x-aksen. */
export function wheel(m: Mason, x: number, y: number, z: number, r: number, tint = WOOD) {
  const N = 12;
  const p = (k: number, q: number): V3 => [x, y + Math.cos((k / N) * 6.2832) * q, z + Math.sin((k / N) * 6.2832) * q];
  for (let k = 0; k < N; k++) {
    m.beam(p(k, r), p(k + 1, r), 0.09, 0.09, tint, "timber", X);
    m.beam(p(k + 0.5, r + 0.05), p(k + 1.5, r + 0.05), 0.07, 0.02, IRON, "timber", X);
    if (k % 2 === 0) m.beam(p(k, 0.08), p(k, r), 0.05, 0.05, tint, "timber", X);
  }
  m.box([0.22, 0.2, 0.2], [x, y, z], "timber", DARK, 0);
}
function hayPile(m: Mason, x: number, z: number, r: number, h: number, y = 0, tint = HAY) {
  m.lathe(x, z, [[r * 0.92, y - 0.1], [r, y + h * 0.18], [r * 0.93, y + h * 0.45], [r * 0.6, y + h * 0.78], [r * 0.16, y + h * 0.97], [0, y + h]], 13, "thatch", tint, m.rng() * 6, [0.55, 0.85, 1, 1.05, 1.1, 1.1]);
}
/** Buket af strå, planter eller blomster. */
function tuft(m: Mason, x: number, y: number, z: number, r: number, h: number, tint: THREE.Color, n = 5) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832 + m.rng();
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    const w = r * 0.45;
    const top: V3 = [x + dx * r, y + h * (0.7 + m.rng() * 0.4), z + dz * r];
    const pts: V3[] = [[x - dz * w * 0.3, y, z + dx * w * 0.3], [x + dx * r * 0.6 - dz * w, y + h * 0.6, z + dz * r * 0.6 + dx * w], top, [x + dx * r * 0.6 + dz * w, y + h * 0.6, z + dz * r * 0.6 - dx * w]];
    m.poly(pts, "thatch", tint, [-dx * 0.4, 1, -dz * 0.4], [0, 1, 0], [0.5, 0.9, 1.2, 0.9]);
    m.poly(pts, "thatch", tint, [dx * 0.4, -1, dz * 0.4], [0, 1, 0], [0.4, 0.7, 0.9, 0.7]);
  }
}
export const pick = (m: Mason, from: readonly number[]) => c(from[Math.floor(m.rng() * from.length)]!);
const VEG = [0xb5532a, 0x6c8a35, 0xa3322a, 0xc79a3a, 0x7c4a63, 0xcdbf9a];

function stall(m: Mason, stripe: number) {
  const [a, b] = [c(stripe), c(0xd9cfb6)];
  for (const x of [-1.35, 1.35]) {
    m.box([0.1, 2.45, 0.1], [x, 1.2, -0.8], "timber", WOOD);
    m.box([0.1, 2.05, 0.1], [x, 1, 0.8], "timber", WOOD);
    m.beam([x, 2.42, -0.9], [x, 1.98, 0.95], 0.07, 0.07, WOOD);
  }
  // Stribet sejldug med flæse foran.
  const N = 8;
  for (let i = 0; i < N; i++) {
    const [x0, x1] = [-1.5 + (i * 3) / N, -1.5 + ((i + 1) * 3) / N];
    const tint = i % 2 ? a : b;
    const dip = (x: number) => -0.08 * Math.cos(x * 1.05);
    cloth(m, [[x0, 2.5, -1], [x1, 2.5, -1], [x1, 2.02 + dip(x1), 1.08], [x0, 2.02 + dip(x0), 1.08]], tint, [0, 0.97, 0.22]);
    cloth(m, [[x0, 2.02 + dip(x0), 1.08], [x1, 2.02 + dip(x1), 1.08], [x1, 1.82 + dip(x1), 1.1], [(x0 + x1) / 2, 1.72, 1.11]], tint, [0, 0, 1]);
  }
  m.box([2.8, 0.07, 1.15], [0, 0.86, 0.3], "boards", PALE, 0);
  for (const x of [-1.2, 1.2]) for (const z of [-0.15, 0.75]) m.box([0.08, 0.86, 0.08], [x, 0.42, z], "timber", WOOD);
  cloth(m, [[-1.38, 0.84, 0.89], [1.38, 0.84, 0.89], [1.38, 0.25, 0.92], [-1.38, 0.25, 0.92]], b, [0, 0, 1]);
  for (let i = 0; i < 4; i++) crate(m, -1.02 + i * 0.68, 0.9, 0.35 + (m.rng() - 0.5) * 0.1, 0.5, (m.rng() - 0.5) * 0.2, pick(m, VEG));
  crate(m, -0.8, 0, -0.45, 0.6, 0.2);
  sack(m, 0.6, 0, -0.4);
}

/** Vogn med to eller fire hjul; `hay`: læsset med hø. */
function cart(m: Mason, hay: boolean) {
  const [w, l] = hay ? [1.5, 3.4] : [1.2, 2.2];
  const y = hay ? 0.85 : 0.68;
  m.box([w, 0.09, l], [0, y, 0], "boards", PALE, 2);
  for (const s of [-1, 1]) {
    for (const h of [0.18, 0.4]) m.beam([s * (w / 2 + h * 0.2), y + h, -l / 2], [s * (w / 2 + h * 0.2), y + h, l / 2], 0.05, 0.16, WOOD, "boards", X);
    for (let i = 0; i <= 3; i++) m.beam([s * w * 0.48, y - 0.05, -l / 2 + 0.1 + (i * (l - 0.2)) / 3], [s * (w / 2 + 0.14), y + (hay ? 0.95 : 0.55), -l / 2 + 0.1 + (i * (l - 0.2)) / 3], 0.07, 0.07, WOOD);
    for (const z of hay ? [-l * 0.32, l * 0.32] : [0]) wheel(m, s * (w / 2 + 0.2), hay ? 0.55 : 0.62, z, hay ? 0.5 : 0.57);
    m.beam([s * w * 0.35, y - 0.05, l / 2], [s * 0.32, hay ? 0.35 : 0.28, l / 2 + 1.35], 0.08, 0.09, WOOD);
  }
  for (const z of hay ? [-l * 0.32, l * 0.32] : [0]) m.box([w + 0.4, 0.12, 0.12], [0, hay ? 0.55 : 0.62, z], "timber", DARK, 0);
  if (hay) {
    // Læsset er tre runde bunker, der hænger lidt ud over siderne.
    for (const z of [-0.95, 0, 0.95]) hayPile(m, 0, z, 0.98, 1.35 + (z === 0 ? 0.25 : 0), y + 0.1);
  } else {
    sack(m, -0.25, y, -0.5);
    sack(m, 0.28, y, -0.2);
    crate(m, 0, y, 0.55, 0.62, 0.2, pick(m, VEG));
  }
}

function hive(m: Mason, x: number, y: number, z: number) {
  const r = [0.24, 0.27, 0.27, 0.24, 0.17, 0.05];
  const rings: Array<readonly [number, number]> = [];
  const shade: number[] = [];
  r.forEach((q, i) => {
    rings.push([q * 0.93, y + i * 0.105], [q, y + i * 0.105 + 0.05]);
    shade.push(0.6, 1.05);
  });
  m.lathe(x, z, [...rings, [0, y + 0.64]], 11, "thatch", STRAW, 0, [...shade, 1]);
  m.box([0.12, 0.07, 0.04], [x, y + 0.08, z + 0.26], "timber", c(0x15100c));
}

/** Køkkenhave: hævede bede med kål, porrer og bønner på stager. */
function garden(m: Mason) {
  for (let r = 0; r < 3; r++) {
    const z = -1 + r;
    m.box([4.6, 0.26, 0.66], [0, 0.03, z], "thatch", c(0x453022), 0, 0, 0.8);
    for (const s of [-1, 1]) m.box([4.7, 0.24, 0.05], [0, 0.05, z + s * 0.34], "boards", WOOD, 0);
    const what = Math.floor(m.rng() * 3);
    for (let i = 0; i < 9; i++) {
      const x = -2.1 + i * 0.52;
      if (what === 0) {
        tuft(m, x, 0.14, z, 0.2, 0.2, c(0x64813f), 6);
        m.box([0.17, 0.15, 0.17], [x, 0.24, z], "plaster", c(0x7f9a54), 1, m.rng());
      } else if (what === 1) tuft(m, x, 0.14, z, 0.12, 0.48, c(0x5f7d3a), 4);
      else {
        if (i % 2 === 0) m.beam([x, 0.1, z - 0.2], [x + 0.26, 1.6, z], 0.03, 0.03, PALE);
        for (let k = 0; k < 3; k++) tuft(m, x + k * 0.05, 0.2 + k * 0.42, z - 0.12 + k * 0.05, 0.17, 0.32, LEAF, 4);
      }
    }
  }
}

export const BUILD: Record<Kind, (m: Mason) => void> = {
  fountain(m) {
    const N = 8;
    const turn = Math.PI / 8;
    m.lathe(0, 0, [[2.6, -0.2], [2.6, 0.16], [2.32, 0.18], [2.25, 0.28], [2.2, 0.62], [2.38, 0.74], [2.38, 0.88], [2, 0.9], [1.96, 0.3]], N, "ashlar", STONE, turn, [0.6, 0.85, 0.8, 0.8, 0.95, 0.85, 1.05, 1.05, 0.4]);
    // Vandet i kummen tegnes som en mørk, blank flade.
    m.lathe(0, 0, [[2, 0.66], [0, 0.66]], N, "slate", c(0x24383c), turn);
    m.lathe(0, 0, [[0.62, 0.2], [0.55, 0.95], [0.4, 1.05], [0.32, 1.5], [0.42, 1.62], [1, 1.8], [1.05, 1.9], [0.9, 1.9], [0.3, 1.76]], N, "ashlar", STONE, turn, [0.5, 0.8, 0.8, 0.85, 0.75, 0.9, 1.05, 1, 0.5]);
    m.lathe(0, 0, [[0.92, 1.85], [0, 1.85]], N, "slate", c(0x2c4448), turn);
    m.lathe(0, 0, [[0.3, 1.7], [0.24, 2.2], [0.36, 2.3], [0.36, 2.4], [0, 2.4]], N, "ashlar", STONE, turn);
    statue(m, 2.38);
    // Fire tude i rygsøjlen med tynde stråler.
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const [x, z] = [Math.cos(a), Math.sin(a)];
      m.beam([x * 0.95, 1.86, z * 0.95], [x * 1.2, 1.82, z * 1.2], 0.09, 0.07, IRON);
      for (let k = 0; k < 4; k++) {
        const p = (t: number): V3 => [x * (1.2 + 0.32 * t), 1.8 - 1.14 * t * t, z * (1.2 + 0.32 * t)];
        m.beam(p(k / 4), p((k + 1) / 4), 0.045, 0.045, c(0xb9cdd2), "plaster");
      }
    }
  },
  stall_red: (m) => stall(m, 0x8c2f25),
  stall_blue: (m) => stall(m, 0x2f4d68),
  stall_green: (m) => stall(m, 0x3f5f38),
  well(m) {
    m.lathe(0, 0, [[1.02, -0.3], [0.98, 0.75], [1.08, 0.78], [1.08, 0.92], [0.74, 0.92], [0.72, 0.1]], 12, "rubble", MOSSY, 0, [0.55, 0.95, 0.85, 1.05, 1.05, 0.3]);
    m.lathe(0, 0, [[0.75, 0.25], [0, 0.25]], 12, "slate", c(0x10181a));
    for (const s of [-1, 1]) m.box([0.15, 2.3, 0.15], [s * 0.95, 1.15, 0], "timber", WOOD);
    m.box([2, 0.16, 0.16], [0, 1.75, 0], "timber", PALE, 0);
    m.beam([1.05, 1.75, 0], [1.05, 1.5, 0.25], 0.05, 0.05, IRON);
    m.box([0.03, 0.7, 0.03], [0.1, 1.4, 0], "timber", STRAW);
    m.lathe(0.1, 0, [[0.13, 0.8], [0.17, 1.08]], 8, "boards", PALE);
    for (const s of [-1, 1]) {
      const p: V3[] = [[-1.3, 2.75, 0], [1.3, 2.75, 0], [1.3, 2.15, s * 0.85], [-1.3, 2.15, s * 0.85]];
      m.poly(p.map(([x, y, z]): V3 => [x, y + 0.08, z]), "boards", WOOD, [0, 1, s], [0, 1, -s]);
      m.poly(p, "boards", DARK, [0, -1, -s], [0, 1, -s]);
    }
  },
  board(m) {
    for (const s of [-1, 1]) m.box([0.13, 2.2, 0.13], [s * 0.85, 1.05, 0], "timber", WOOD);
    m.box([1.75, 1.05, 0.06], [0, 1.4, 0], "boards", PALE, 0);
    for (const s of [-1, 1]) m.poly([[-1.15, 2.42, 0], [1.15, 2.42, 0], [1.15, 2.15, s * 0.32], [-1.15, 2.15, s * 0.32]], "boards", DARK, [0, 1, s], [0, 1, -s]);
    for (let i = 0; i < 7; i++) m.box([0.24 + m.rng() * 0.12, 0.3 + m.rng() * 0.12, 0.012], [-0.65 + (i % 4) * 0.42 + m.rng() * 0.08, 1.63 - Math.floor(i / 4) * 0.48, 0.04], "plaster", c(0xd8cba6));
  },
  signpost(m) {
    m.box([0.16, 2.9, 0.16], [0, 1.4, 0], "timber", WOOD);
    [[2.5, 0.25], [2.18, 2.1], [1.86, 3.6]].forEach(([y, a]) => {
      const d: V3 = [Math.cos(a!), 0, Math.sin(a!)];
      m.beam([d[0] * -0.15, y!, d[2] * -0.15], [d[0] * 0.95, y!, d[2] * 0.95], 0.05, 0.22, PALE, "boards");
      m.beam([d[0] * 0.95, y!, d[2] * 0.95], [d[0] * 1.08, y!, d[2] * 1.08], 0.05, 0.11, PALE, "boards");
    });
    m.lathe(0, 0, [[0.34, -0.1], [0.28, 0.18], [0, 0.28]], 7, "rubble", MOSSY);
  },
  bench(m) {
    m.box([1.9, 0.08, 0.44], [0, 0.46, 0], "boards", PALE, 0);
    for (const s of [-1, 1]) m.box([0.16, 0.44, 0.38], [s * 0.7, 0.21, 0], "ashlar", STONE);
  },
  table(m) {
    m.box([1.9, 0.08, 0.8], [0, 0.78, 0], "boards", PALE, 0);
    for (const s of [-1, 1]) {
      m.beam([s * 0.7, 0, -0.32], [s * 0.7, 0.75, 0.28], 0.08, 0.1, WOOD);
      m.beam([s * 0.7, 0, 0.32], [s * 0.7, 0.75, -0.28], 0.08, 0.1, WOOD);
      m.box([1.8, 0.06, 0.28], [0, 0.44, s * 0.78], "boards", PALE, 0);
      for (const x of [-0.7, 0.7]) m.box([0.08, 0.42, 0.22], [x, 0.21, s * 0.78], "timber", WOOD);
    }
    for (let i = 0; i < 4; i++) m.lathe(-0.6 + i * 0.4, (m.rng() - 0.5) * 0.5, [[0.05, 0.82], [0.055, 0.96], [0.04, 0.96]], 7, "boards", WOOD);
    m.lathe(0.75, 0.1, [[0.07, 0.82], [0.1, 0.92], [0.05, 1.06], [0.06, 1.12]], 8, "tile", c(0x8a5a3c));
  },
  barrel: (m) => barrel(m, 0, 0),
  barrels(m) {
    barrel(m, -0.65, 0);
    barrel(m, 0.1, 0.05);
    barrel(m, 0.82, 0, 0, true);
    barrel(m, -0.3, 0, 0.95);
  },
  crates(m) {
    crate(m, -0.36, 0, 0, 0.75, 0.1);
    crate(m, 0.42, 0, 0.1, 0.62, -0.25, pick(m, VEG));
    crate(m, -0.3, 0.6, 0.02, 0.56, 0.5, m.rng() < 0.6 ? pick(m, VEG) : undefined);
  },
  sacks(m) {
    sack(m, -0.4, 0, 0.1);
    sack(m, 0.12, 0, -0.16, 1.08);
    sack(m, 0.52, 0, 0.2, 0.92);
    sack(m, -0.05, 0, 0.32, 0.85);
  },
  baskets(m) {
    basket(m, -0.48, 0, 0, 0.31, pick(m, VEG));
    basket(m, 0.18, 0, 0.16, 0.26, pick(m, VEG));
    basket(m, 0.56, 0, -0.2, 0.28, pick(m, VEG));
  },
  cart: (m) => cart(m, false),
  haycart: (m) => cart(m, true),
  barrow(m) {
    m.box([0.62, 0.07, 0.95], [0, 0.45, 0.1], "boards", PALE, 2);
    for (const s of [-1, 1]) {
      m.beam([s * 0.33, 0.47, -0.4], [s * 0.38, 0.72, 0.6], 0.05, 0.3, WOOD, "boards", X);
      m.beam([s * 0.2, 0.36, -0.75], [s * 0.36, 0.58, 1.1], 0.06, 0.07, WOOD);
      m.box([0.06, 0.45, 0.06], [s * 0.3, 0.2, 0.55], "timber", WOOD);
    }
    wheel(m, 0, 0.27, -0.72, 0.24);
    hayPile(m, 0, 0.12, 0.36, 0.38, 0.48, c(0x5b4532));
  },
  woodpile(m) {
    for (let r = 0; r < 7; r++)
      for (let i = 0; i < 12 - (r % 2); i++) {
        const y = 0.1 + r * 0.17;
        const x = -1.16 + i * 0.205 + (r % 2) * 0.1;
        const q = 0.085 + m.rng() * 0.018;
        const l = 0.42 + m.rng() * 0.05;
        const tint = c(0x6b5138, 0.8 + m.rng() * 0.4);
        const ring = (z: number) => Array.from({ length: 6 }, (_, k): V3 => [x + Math.cos(k * 1.0472 + i) * q, y + Math.sin(k * 1.0472 + i) * q, z]);
        for (const s of [-1, 1]) m.poly(ring(s * l), "plaster", c(0xb08c5c, 0.75 + m.rng() * 0.4), [0, 0, s]);
        if (r === 6 || i === 0 || i >= 10) {
          const [a, b] = [ring(-l), ring(l)];
          for (let k = 0; k < 6; k++) m.poly([a[k]!, a[(k + 1) % 6]!, b[(k + 1) % 6]!, b[k]!], "timber", tint, [Math.cos((k + 0.5) * 1.0472 + i), Math.sin((k + 0.5) * 1.0472 + i), 0], [0, 0, 1]);
        }
      }
    for (const s of [-1, 1]) for (const z of [-0.3, 0.3]) m.box([0.09, 1.5, 0.09], [s * 1.32, 0.7, z], "timber", WOOD);
    m.poly([[-1.5, 1.62, -0.6], [1.5, 1.62, -0.6], [1.5, 1.36, 0.62], [-1.5, 1.36, 0.62]], "boards", WOOD, [0, 1, 0.2], [0, 0.2, -1]);
    m.poly([[-1.5, 1.56, -0.6], [1.5, 1.56, -0.6], [1.5, 1.3, 0.62], [-1.5, 1.3, 0.62]], "boards", DARK, [0, -1, -0.2], [0, 0.2, -1]);
  },
  chopping(m) {
    m.lathe(0, 0, [[0.36, -0.1], [0.32, 0.12], [0.31, 0.56], [0, 0.57]], 10, "timber", WOOD, 0, [0.6, 0.9, 1, 1]);
    m.beam([0.05, 0.55, 0], [-0.42, 1.0, 0.12], 0.045, 0.05, PALE);
    m.box([0.24, 0.18, 0.04], [0.08, 0.6, 0], "timber", c(0x777a7c), 0);
    for (let i = 0; i < 7; i++) {
      const a = i * 0.9;
      m.beam([Math.cos(a) * 0.5, 0.07, Math.sin(a) * 0.5], [Math.cos(a + 0.4) * 0.92, 0.07, Math.sin(a + 0.4) * 0.92], 0.11, 0.11, PALE);
    }
  },
  trough(m) {
    for (const s of [-1, 1]) m.beam([-1.02, 0.4, s * 0.3], [1.02, 0.4, s * 0.3], 0.08, 0.45, WOOD, "boards");
    for (const s of [-1, 1]) m.box([0.08, 0.45, 0.6], [s * 1, 0.4, 0], "boards", WOOD, 2);
    m.box([2, 0.06, 0.56], [0, 0.2, 0], "boards", DARK, 0);
    m.poly([[-0.97, 0.53, -0.27], [0.97, 0.53, -0.27], [0.97, 0.53, 0.27], [-0.97, 0.53, 0.27]], "slate", c(0x26383b), [0, 1, 0]);
    for (const x of [-0.75, 0.75]) m.box([0.14, 0.22, 0.75], [x, 0.09, 0], "timber", DARK, 2);
  },
  hayrack(m) {
    for (const s of [-1, 1]) {
      m.beam([s * 1, 0, -0.45], [s * 1, 1.3, 0.4], 0.08, 0.09, WOOD);
      m.beam([s * 1, 0, 0.45], [s * 1, 1.3, -0.4], 0.08, 0.09, WOOD);
      m.beam([-1.05, 1.28, s * 0.42], [1.05, 1.28, s * 0.42], 0.08, 0.08, WOOD);
      for (let i = 0; i < 9; i++) m.beam([-0.9 + i * 0.225, 0.62, 0], [-0.9 + i * 0.225, 1.28, s * 0.42], 0.035, 0.035, PALE);
    }
    for (const x of [-0.6, 0, 0.6]) hayPile(m, x, 0, 0.42, 0.75, 0.82);
  },
  haystack(m) {
    hayPile(m, 0, 0, 1.75, 3.1);
    m.box([0.1, 1.2, 0.1], [0, 3.1, 0], "timber", WOOD);
    for (let i = 0; i < 6; i++) hayPile(m, Math.cos(i * 1.1) * 1.75, Math.sin(i * 1.1) * 1.75, 0.35 + m.rng() * 0.25, 0.28);
    m.beam([1.3, 0, 0.9], [0.95, 1.75, 0.55], 0.045, 0.045, PALE);
  },
  haybale(m) {
    m.box([1.4, 0.62, 0.75], [0, 0.3, -0.25], "thatch", STRAW, 0);
    m.box([1.35, 0.6, 0.72], [0.05, 0.3, 0.5], "thatch", STRAW, 0, 0.08);
    m.box([1.35, 0.58, 0.74], [-0.04, 0.9, 0.08], "thatch", STRAW, 0, -0.12);
    for (const x of [-0.4, 0.4]) m.box([0.03, 0.6, 0.77], [x - 0.04, 0.9, 0.08], "timber", DARK, 1, -0.12);
  },
  stook: (m) => stook(m),
  hives(m) {
    m.box([2.5, 0.07, 0.6], [0, 0.45, 0], "boards", PALE, 0);
    for (const x of [-1, 1]) for (const z of [-0.2, 0.2]) m.box([0.09, 0.45, 0.09], [x, 0.21, z], "timber", WOOD);
    for (const x of [-0.85, 0, 0.85]) hive(m, x, 0.49, 0);
  },
  coop(m) {
    m.box([1.7, 0.95, 1.1], [0, 0.95, 0], "boards", PALE);
    for (const x of [-0.75, 0.75]) for (const z of [-0.45, 0.45]) m.box([0.1, 0.6, 0.1], [x, 0.25, z], "timber", WOOD);
    for (const s of [-1, 1]) {
      const p: V3[] = [[-1, 1.95, 0], [1, 1.95, 0], [1, 1.36, s * 0.78], [-1, 1.36, s * 0.78]];
      m.poly(p.map(([x, y, z]): V3 => [x, y + 0.1, z]), "thatch", STRAW, [0, 1, s], [0, 1, -s]);
      m.poly(p, "boards", DARK, [0, -1, -s], [0, 1, -s]);
      m.poly([p[2]!, p[3]!, [-1, 1.46, s * 0.78], [1, 1.46, s * 0.78]], "thatch", STRAW, [0, 0, s], [0, 1, 0], [0.6, 0.6, 0.8, 0.8]);
      m.poly([[s * 0.85, 1.4, -0.55], [s * 0.85, 1.4, 0.55], [s * 0.85, 1.93, 0]], "boards", PALE, [s, 0, 0]);
    }
    m.box([0.3, 0.38, 0.03], [0.2, 0.75, 0.56], "timber", c(0x17120e));
    m.beam([0.2, 0.55, 0.58], [0.2, 0.02, 1.25], 0.28, 0.04, WOOD, "boards", X);
  },
  scarecrow(m) {
    m.box([0.08, 2, 0.08], [0, 0.95, 0], "timber", WOOD);
    m.beam([-0.8, 1.42, 0], [0.8, 1.46, 0], 0.06, 0.06, WOOD);
    const coat = pick(m, [0x6b4a35, 0x4d5648, 0x5a3e4a]);
    m.lathe(0, 0, [[0.34, 0.72], [0.24, 1.15], [0.27, 1.5], [0.08, 1.62]], 8, "plaster", coat, 0, [0.7, 0.9, 1, 1]);
    for (const s of [-1, 1]) {
      m.beam([s * 0.2, 1.45, 0], [s * 0.72, 1.44, 0], 0.17, 0.19, coat, "plaster");
      tuft(m, s * 0.76, 1.38, 0, 0.12, 0.16, STRAW, 5);
    }
    m.lathe(0, 0, [[0.08, 1.6], [0.15, 1.72], [0.14, 1.86], [0, 1.95]], 8, "plaster", SACK);
    m.lathe(0, 0, [[0.36, 1.84], [0.34, 1.88], [0.15, 1.9], [0.11, 2.14], [0, 2.18]], 9, "thatch", STRAW);
  },
  plough(m) {
    m.beam([0, 0.42, -1.15], [0, 0.55, 0.95], 0.11, 0.13, WOOD);
    for (const s of [-1, 1]) m.beam([s * 0.06, 0.45, 0.35], [s * 0.34, 0.98, 1.35], 0.06, 0.07, WOOD);
    m.poly([[0.02, 0.45, 0.1], [0.34, 0.42, 0.62], [0.3, 0.04, 0.45], [0.02, -0.02, -0.25]], "timber", c(0x6d6f72), [1, 0.4, -0.4]);
    m.poly([[0.02, 0.45, 0.1], [0.34, 0.42, 0.62], [0.3, 0.04, 0.45], [0.02, -0.02, -0.25]], "timber", IRON, [-1, -0.4, 0.4]);
    m.box([0.05, 0.5, 0.09], [0, 0.22, -0.4], "timber", IRON);
    for (const s of [-1, 1]) wheel(m, s * 0.3, 0.3, -0.95, 0.27);
    m.box([0.6, 0.08, 0.08], [0, 0.3, -0.95], "timber", DARK, 0);
  },
  laundry(m) {
    for (const s of [-1, 1]) {
      m.box([0.1, 2.2, 0.1], [s * 2.5, 1.05, 0], "timber", WOOD);
      m.beam([s * 2.5, 2.1, -0.35], [s * 2.5, 2.1, 0.35], 0.07, 0.07, WOOD);
    }
    const y = (x: number) => 1.88 + 0.04 * x * x;
    for (let i = 0; i < 8; i++) {
      const [a, b] = [-2.5 + (i * 5) / 8, -2.5 + ((i + 1) * 5) / 8];
      m.beam([a, y(a), 0], [b, y(b), 0], 0.02, 0.02, STRAW);
    }
    let x = -2.1;
    while (x < 1.7) {
      const w = 0.42 + m.rng() * 0.6;
      const h = 0.6 + m.rng() * 0.65;
      const out = 0.05 + m.rng() * 0.16;
      cloth(m, [[x, y(x), 0], [x + w, y(x + w), 0], [x + w * 0.97, y(x) - h, out], [x + w * 0.03, y(x) - h * 0.97, out]], pick(m, [0xe6dfcc, 0xd8d0ba, 0x7f93a3, 0xb0705c, 0xcfc49a]), [0, 0.1, 1]);
      x += w + 0.12;
    }
  },
  planter(m) {
    m.box([1.6, 0.42, 0.55], [0, 0.21, 0], "boards", PALE, 0);
    for (const s of [-1, 1]) m.box([0.09, 0.5, 0.6], [s * 0.77, 0.24, 0], "timber", WOOD);
    m.box([1.48, 0.06, 0.45], [0, 0.42, 0], "thatch", c(0x3a281c), 0);
    const bloom = pick(m, [0xb4362d, 0xd6a13c, 0xa84f86, 0xe5ddca, 0x5d6bb0]);
    for (let i = 0; i < 9; i++) {
      const [x, z] = [-0.64 + i * 0.16, (m.rng() - 0.5) * 0.26];
      tuft(m, x, 0.44, z, 0.13, 0.26, LEAF, 4);
      for (let k = 0; k < 3; k++) m.box([0.08, 0.05, 0.08], [x + (m.rng() - 0.5) * 0.2, 0.66 + m.rng() * 0.12, z + (m.rng() - 0.5) * 0.2], "plaster", bloom.clone().multiplyScalar(0.8 + m.rng() * 0.4), 1, m.rng() * 3);
    }
  },
  boat(m) {
    // Spanter langs z; hver ring er (halv bredde, kant, køl).
    const rib = (t: number) => {
      const k = t * 2 - 1;
      const w = 0.74 * Math.sqrt(Math.max(0, 1 - Math.abs(k) ** 2.6));
      return { z: k * 2.15, w, rim: 0.62 + 0.3 * k * k, keel: 0.08 + 0.36 * Math.abs(k) ** 3 };
    };
    const N = 9;
    const hull = pick(m, [0x4c6472, 0x74492f, 0x55633f]);
    for (let i = 0; i < N; i++) {
      const [a, b] = [rib(i / N), rib((i + 1) / N)];
      for (const s of [-1, 1]) {
        const p = (r: typeof a, k: number): V3 => [s * r.w * [0.12, 0.78, 1][k]!, [r.keel, r.keel + (r.rim - r.keel) * 0.38, r.rim][k]!, r.z];
        for (let k = 0; k < 2; k++) {
          const q = [p(a, k), p(b, k), p(b, k + 1), p(a, k + 1)];
          m.poly(q, "boards", k ? hull : DARK, [s, k ? 0.1 : -1, 0], [0, 0, 1]);
          m.poly(q, "boards", WOOD, [-s, k ? -0.1 : 1, 0], [0, 0, 1], [0.6, 0.6, 0.8, 0.8]);
        }
        m.beam(p(a, 2), p(b, 2), 0.07, 0.07, PALE);
      }
      m.poly([[-a.w * 0.12, a.keel, a.z], [a.w * 0.12, a.keel, a.z], [b.w * 0.12, b.keel, b.z], [-b.w * 0.12, b.keel, b.z]], "boards", WOOD, [0, 1, 0], [0, 0, 1]);
    }
    for (const z of [-0.9, 0.35]) m.box([1.34, 0.05, 0.24], [0, 0.55, z], "boards", PALE, 0);
    m.beam([-0.35, 0.68, -1.3], [0.2, 0.72, 1.4], 0.05, 0.05, PALE);
    m.box([0.14, 0.03, 0.5], [0.24, 0.72, 1.6], "boards", PALE, 2);
  },
  nets(m) {
    for (const x of [-1.35, 0, 1.35]) m.box([0.09, 1.95, 0.09], [x, 0.9, 0], "timber", WOOD);
    m.beam([-1.5, 1.8, 0], [1.5, 1.8, 0], 0.07, 0.07, WOOD);
    const rope = c(0x7d7358);
    for (let i = 0; i <= 18; i++) {
      const x = -1.3 + (i / 18) * 2.6;
      for (const s of [-1, 1]) if (Math.abs(x + s * 0.5) <= 1.35) m.beam([x, 1.76, 0.03], [x + s * 0.5, 0.55, 0.2 + 0.05 * Math.sin(i)], 0.012, 0.012, rope);
    }
    for (let i = 0; i < 7; i++) m.box([0.09, 0.07, 0.07], [-1.2 + i * 0.4, 0.55, 0.22], "timber", c(0x9b6b45));
  },
  anvil(m) {
    m.lathe(0, 0, [[0.33, -0.1], [0.3, 0.5], [0, 0.5]], 9, "timber", WOOD);
    m.box([0.3, 0.1, 0.24], [0, 0.55, 0], "timber", IRON);
    m.box([0.18, 0.12, 0.14], [0, 0.65, 0], "timber", IRON);
    m.box([0.5, 0.13, 0.2], [0, 0.77, 0], "timber", c(0x3d3f42), 0);
    m.beam([0.24, 0.79, 0], [0.5, 0.82, 0], 0.09, 0.08, c(0x3d3f42));
    m.beam([-0.05, 0.87, 0.02], [0.32, 0.87, 0.16], 0.04, 0.04, PALE);
    m.box([0.08, 0.09, 0.16], [-0.08, 0.88, 0.01], "timber", IRON);
  },
  grindstone(m) {
    for (const s of [-1, 1]) {
      m.beam([s * 0.26, 0, -0.45], [s * 0.2, 0.78, 0], 0.07, 0.08, WOOD);
      m.beam([s * 0.26, 0, 0.45], [s * 0.2, 0.78, 0], 0.07, 0.08, WOOD);
    }
    m.box([0.62, 0.05, 0.05], [0.05, 0.76, 0], "timber", IRON, 0);
    disc(m, 0, 0.74, 0, 0.36, 0.14, c(0x9b9384));
    m.box([0.36, 0.2, 0.7], [0, 0.32, 0], "boards", PALE, 2);
  },
  wheels(m) {
    wheel(m, 0.1, 0.62, -0.1, 0.55);
    m.lathe(0.1, 0.3, [[0.55, 0.02], [0.55, 0.12], [0.45, 0.12], [0.45, 0.02]], 14, "timber", PALE);
    m.beam([0.5, 0, 0], [0.28, 1.3, 0], 0.09, 0.09, WOOD);
  },
  timber(m) {
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 5 - r; i++) {
        const x = -0.56 + i * 0.28 + r * 0.14;
        m.beam([x, 0.2 + r * 0.25, -2.2 + m.rng() * 0.3], [x, 0.2 + r * 0.25, 2.1 + m.rng() * 0.3], 0.24, 0.22, PALE);
      }
    for (const z of [-1.4, 1.4]) m.box([1.5, 0.12, 0.14], [0, 0.04, z], "timber", DARK, 0);
  },
  millstone(m) {
    disc(m, -0.1, 0.6, 0, 0.6, 0.22, c(0x99917f));
    m.lathe(0.45, 0.05, [[0.42, 0], [0.42, 0.2], [0.09, 0.21], [0.08, 0.05]], 16, "rubble", c(0x99917f));
  },
  churns(m) {
    for (const [x, z] of [[-0.34, 0], [0.08, 0.12], [0.42, -0.1]] as const) {
      m.lathe(x, z, [[0.18, 0], [0.17, 0.42], [0.1, 0.55], [0.1, 0.64], [0.13, 0.68], [0, 0.69]], 9, "boards", PALE, 0, [0.6, 1, 1, 0.9, 1, 1]);
      for (const y of [0.1, 0.36]) m.lathe(x, z, [[0.183, y], [0.183, y + 0.035]], 9, "timber", IRON);
    }
  },
  garden,
  statue(m) {
    m.box([1.1, 0.9, 1.1], [0, 0.4, 0], "ashlar", STONE);
    statue(m, 0.85);
  },
  /** Hjemstenen: en gammel, rejst sten med runer og en fod af mindre sten. */
  homestone(m) {
    const tone = c(0x86857b);
    const slab = (y: number, w: number, d: number, lean: number): V3[] => [[-w + lean, y, d], [w + lean, y, d], [w + lean, y, -d], [-w + lean, y, -d]];
    const rows = [slab(-0.2, 0.5, 0.3, 0), slab(0.7, 0.46, 0.26, 0.02), slab(1.5, 0.38, 0.21, -0.01), slab(1.92, 0.24, 0.15, 0.05), slab(2.1, 0.08, 0.07, 0.09)];
    const out: V3[] = [[0, 0.1, 1], [1, 0.1, 0], [0, 0.1, -1], [-1, 0.1, 0]];
    for (let r = 1; r < rows.length; r++) for (let k = 0; k < 4; k++) m.poly([rows[r - 1]![k]!, rows[r - 1]![(k + 1) % 4]!, rows[r]![(k + 1) % 4]!, rows[r]![k]!], "ashlar", tone, out[k]!, [0, 1, 0], r === 1 ? [0.6, 0.6, 1, 1] : undefined);
    m.poly(rows[4]!, "ashlar", tone, [0, 1, 0]);
    // Runerne er hugget ind på begge sider: en krans og en stav med to grene.
    const cut = c(0x2f3a3c);
    for (const s of [-1, 1]) {
      const z = (y: number) => s * (0.3 - 0.055 * (y + 0.2) + 0.004);
      const line = (x0: number, y0: number, x1: number, y1: number) => m.beam([x0, y0, z(y0)], [x1, y1, z(y1)], 0.035, 0.02, cut, "plaster");
      for (let i = 0; i < 10; i++) {
        const [p, q] = [(i / 10) * 6.2832, ((i + 1) / 10) * 6.2832];
        line(Math.cos(p) * 0.24, 1.22 + Math.sin(p) * 0.24, Math.cos(q) * 0.24, 1.22 + Math.sin(q) * 0.24);
      }
      line(0, 0.5, 0, 1.4);
      line(0, 1.2, 0.14, 1.34);
      line(0, 1.2, -0.14, 1.34);
      line(-0.12, 0.62, 0.12, 0.74);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832 + 0.2;
      const r = 0.12 + m.rng() * 0.08;
      m.lathe(Math.cos(a) * 0.68, Math.sin(a) * 0.5, [[r, -0.1], [r * 0.95, r * 0.6], [r * 0.4, r * 1.2], [0, r * 1.25]], 6, "rubble", MOSSY, m.rng() * 6, [0.6, 0.9, 1, 1]);
    }
  },
};

/** Et rundt, lodret stenhjul i planen på tværs af x-aksen. */
function disc(m: Mason, x: number, y: number, z: number, r: number, thick: number, tint: THREE.Color) {
  const N = 16;
  const ring = (dx: number) => Array.from({ length: N }, (_, k): V3 => [x + dx, y + Math.cos((k / N) * 6.2832) * r, z + Math.sin((k / N) * 6.2832) * r]);
  const [a, b] = [ring(-thick / 2), ring(thick / 2)];
  m.poly(a, "rubble", tint, [-1, 0, 0]);
  m.poly(b, "rubble", tint, X);
  for (let k = 0; k < N; k++) m.poly([a[k]!, a[(k + 1) % N]!, b[(k + 1) % N]!, b[k]!], "rubble", tint, [0, Math.cos(((k + 0.5) / N) * 6.2832), Math.sin(((k + 0.5) / N) * 6.2832)], X, [0.85, 0.85, 0.85, 0.85]);
}

/** Møllerpigen på brønden: en figur i kjortel med et neg i armen. */
function statue(m: Mason, y: number) {
  const s = c(0x8f8a7a);
  m.lathe(0, 0, [[0.3, y], [0.26, y + 0.3], [0.17, y + 0.72], [0.14, y + 0.86], [0.19, y + 1.1], [0.16, y + 1.22], [0.06, y + 1.28], [0.06, y + 1.34]], 10, "ashlar", s, 0, [0.7, 0.9, 1, 0.85, 1.05, 1.05, 0.8, 0.8]);
  m.lathe(0, 0, [[0.05, y + 1.32], [0.11, y + 1.4], [0.115, y + 1.5], [0.07, y + 1.59], [0, y + 1.62]], 9, "ashlar", s);
  m.lathe(0, -0.03, [[0.17, y + 1.2], [0.15, y + 1.42], [0.12, y + 1.58], [0, y + 1.65]], 9, "ashlar", s, 0, [0.7, 0.8, 0.9, 1]);
  m.beam([0.18, y + 1.14, 0], [0.3, y + 0.86, 0.12], 0.09, 0.09, s, "ashlar");
  m.beam([0.3, y + 0.86, 0.12], [0.05, y + 0.86, 0.24], 0.08, 0.08, s, "ashlar");
  m.beam([-0.18, y + 1.14, 0], [-0.3, y + 1.42, 0.12], 0.09, 0.09, s, "ashlar");
  m.beam([-0.3, y + 1.42, 0.12], [-0.28, y + 1.75, 0.18], 0.075, 0.075, s, "ashlar");
  m.lathe(-0.28, 0.18, [[0.05, y + 1.72], [0.13, y + 1.82], [0.05, y + 1.98], [0, y + 2]], 7, "ashlar", s);
  // Neget.
  m.lathe(0.16, 0.24, [[0.1, y + 0.6], [0.05, y + 0.86], [0.13, y + 1.16], [0, y + 1.2]], 8, "thatch", s);
}

/** Kornneg stillet op mod hinanden. */
function stook(m: Mason) {
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * 6.2832 + m.rng() * 0.3;
    const [x, z] = [Math.cos(a), Math.sin(a)];
    const foot: V3 = [x * 0.42, 0, z * 0.42];
    const waist: V3 = [x * 0.14, 0.75, z * 0.14];
    m.beam(foot, waist, 0.24, 0.24, STRAW, "thatch");
    m.beam(waist, [x * 0.12, 1.16, z * 0.12], 0.3, 0.3, c(0xc7a04e), "thatch");
  }
  m.lathe(0, 0, [[0.3, 0.72], [0.31, 0.8]], 9, "timber", c(0x6d5a34));
  tuft(m, 0, 1, 0, 0.3, 0.34, c(0xc9a352), 8);
}

function fence(m: Mason, kind: FloddalPlan.Fence["kind"], long: number, rise: number) {
  const h = long / 2;
  const y = (x: number) => (x / long) * rise;
  if (kind === "rail") {
    for (const x of [-h, 0]) {
      m.beam([x, y(x) - 0.2, 0], [x + 0.03 * (m.rng() - 0.5), y(x) + 1.18, 0.05 * (m.rng() - 0.5)], 0.13, 0.13, WOOD);
    }
    for (const v of [0.38, 0.7, 1.02]) m.beam([-h - 0.1, y(-h) + v + (m.rng() - 0.5) * 0.08, 0.07], [h + 0.1, y(h) + v + (m.rng() - 0.5) * 0.08, 0.07], 0.06, 0.11, PALE);
  } else if (kind === "picket") {
    const n = Math.max(2, Math.round(long / 0.17));
    for (const v of [0.28, 0.7]) m.beam([-h, y(-h) + v, -0.04], [h, y(h) + v, -0.04], 0.05, 0.08, WOOD);
    for (let i = 0; i < n; i++) {
      const x = -h + ((i + 0.5) * long) / n;
      const top = 0.88 + m.rng() * 0.08;
      m.box([0.1, top, 0.03], [x, y(x) + top / 2, 0], "boards", c(0xb9ae97));
    }
    m.box([0.11, 1.15, 0.11], [-h, y(-h) + 0.5, -0.04], "timber", WOOD);
  } else if (kind === "wattle") {
    const n = Math.max(2, Math.round(long / 0.5));
    for (let i = 0; i <= n; i++) {
      const x = -h + (i * long) / n;
      m.beam([x, y(x) - 0.2, 0], [x, y(x) + 1.05 + m.rng() * 0.12, 0], 0.06, 0.06, WOOD);
    }
    // Flettede vidjer: hver række går skiftevis foran og bag stagerne.
    for (let r = 0; r < 9; r++)
      for (let i = 0; i < n; i++) {
        const [a, b] = [-h + (i * long) / n, -h + ((i + 1) * long) / n];
        const s = (i + r) % 2 ? 0.045 : -0.045;
        m.beam([a, y(a) + 0.1 + r * 0.105, -s], [b, y(b) + 0.1 + r * 0.105, s], 0.045, 0.075, c(0x725a3f, 0.8 + m.rng() * 0.4));
      }
  } else {
    // Stendige: en mur, der smalner ind opad, med overliggere på højkant.
    const [d0, d1, top] = [0.3, 0.22, 0.92];
    const p = (x: number, z: number, v: number): V3 => [x, y(x) + v, z];
    for (const s of [-1, 1]) m.poly([p(-h - 0.02, s * d0, -0.35), p(h + 0.02, s * d0, -0.35), p(h + 0.02, s * d1, top), p(-h - 0.02, s * d1, top)], "rubble", MOSSY, [0, 0, s], [0, 1, 0], [0.55, 0.55, 1, 1]);
    for (const s of [-1, 1]) m.poly([p(s * h, -d0, -0.35), p(s * h, d0, -0.35), p(s * h, d1, top), p(s * h, -d1, top)], "rubble", MOSSY, [s, 0, 0], [0, 1, 0], [0.55, 0.55, 1, 1]);
    const n = Math.round(long / 0.42);
    for (let i = 0; i < n; i++) {
      const x = -h + ((i + 0.5) * long) / n;
      m.box([long / n - 0.03, 0.17 + m.rng() * 0.07, 0.52 + m.rng() * 0.08], [x, y(x) + top + 0.06, 0], "rubble", c(0x8c8674, 0.85 + m.rng() * 0.3), 0, (m.rng() - 0.5) * 0.12);
    }
  }
}

/** Sætter rekvisitter, hegn og neg i det net, de ligger i. */
export function buildThings(cell: (a: number, b: number) => Town) {
  for (const [kind, a, b, turn] of FloddalPlan.PLACED) {
    const p = townPlace(a, b);
    const { mason } = cell(a, b);
    mason.place(p.x, p.y, p.z, p.rotY + turn);
    BUILD[kind](mason);
  }
  for (const [a, b] of FloddalPlan.STOOKS) {
    const p = townPlace(a, b);
    const { mason } = cell(a, b);
    mason.place(p.x, p.y, p.z, a * 7);
    stook(mason);
  }
  for (const f of fencePieces()) {
    const { mason } = cell(...toTown(f.x, f.z));
    mason.place(f.x, f.y, f.z, f.rotY);
    fence(mason, f.kind, f.length, f.rise);
  }
}

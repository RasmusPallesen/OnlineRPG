import { CAMP_THINGS, GOBLIN_SITES, GOBLIN_THINGS, type GoblinThingKind, ORC_SITES, ORC_THINGS, type CampThingKind, type OrcThingKind, toTown, valleyHeight } from "@onlinerpg/shared";
import type { Mason, V3 } from "./architecture";
import { CAMP } from "./campThings";
import type { Town } from "./floddalHouses";
import { GOBLIN } from "./goblinThings";
import { BUILD, DARK, IRON, MOSSY, WOOD, c, cloth, crate, pick, sack, wheel } from "./floddalThings";

/**
 * Orkernes ting i Dalen (6.142): skindtelte, totemer, faner med en jernkæbe, trommer og brændte vogne. Mures som
 * tingene i Floddal; pladserne og kollisionen står i shared/world/orcs.ts.
 */
const BONE = c(0xcfc4a6);
const CHAR = c(0x16130f);
const HIDE = [0x6b4e35, 0x59422f, 0x75593c, 0x4d3b2c];
const BLOOD = c(0x6e1f18);
const RAW = c(0x4a3a2a);
const EARTH = c(0x80603f);
/** Rå sten: "ashlar" har fuger som en mur, så de rejste sten bruger det glatte lag. */
const MEGALITH = c(0x85837a);
const TAU = Math.PI * 2;

/** Et kranie (dyr eller ork) med ansigtet mod +z. */
export function skull(m: Mason, x: number, y: number, z: number, k = 1, horns = false) {
  m.lathe(x, z, [[0.04 * k, y - 0.02 * k], [0.12 * k, y + 0.04 * k], [0.14 * k, y + 0.14 * k], [0.09 * k, y + 0.24 * k], [0, y + 0.27 * k]], 8, "plaster", BONE, 0.2, [0.6, 0.85, 1, 1, 1]);
  m.box([0.13 * k, 0.11 * k, 0.12 * k], [x, y + 0.01 * k, z + 0.1 * k], "plaster", BONE, 1, 0, 0.9);
  for (const s of [-1, 1]) m.box([0.05 * k, 0.05 * k, 0.03 * k], [x + s * 0.055 * k, y + 0.12 * k, z + 0.125 * k], "plaster", CHAR, 1);
  if (horns)
    for (const s of [-1, 1]) {
      m.beam([x + s * 0.1 * k, y + 0.18 * k, z], [x + s * 0.32 * k, y + 0.24 * k, z], 0.07 * k, 0.07 * k, BONE, "plaster");
      m.beam([x + s * 0.31 * k, y + 0.23 * k, z], [x + s * 0.4 * k, y + 0.46 * k, z + 0.05 * k], 0.045 * k, 0.045 * k, BONE, "plaster");
    }
}
/** En spids pæl. */
function spike(m: Mason, x: number, z: number, h: number, r: number, lean: number) {
  const top: V3 = [x + lean, h, z + lean * 0.6];
  m.beam([x, -0.3, z], top, r * 2, r * 2, m.rng() < 0.5 ? RAW : WOOD);
  m.beam([top[0], h - 0.05, top[2]], [top[0] + lean * 0.12, h + 0.34, top[2]], r * 1.1, r * 1.1, WOOD);
}
/** Aske, forkullet brænde og sten; ild har den kun, hvis layoutet sætter en fakkel samme sted. */
function hearth(m: Mason, stones: number) {
  m.lathe(0, 0, [[0.66, 0.04], [0.4, 0.09], [0, 0.1]], 11, "plaster", CHAR, 0, [1.5, 1, 1]);
  for (let i = 0; i < stones; i++) {
    const a = (i / 9) * TAU + m.rng() * 0.3;
    const r = 0.12 + m.rng() * 0.08;
    m.lathe(Math.cos(a) * 0.7, Math.sin(a) * 0.7, [[r * 0.9, -0.06], [r, r * 0.7], [0, r * 1.5]], 6, "rubble", MOSSY, m.rng() * 6, [0.5, 0.8, 0.9]);
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + 0.4;
    m.beam([Math.cos(a) * 0.5, 0.08, Math.sin(a) * 0.5], [Math.cos(a + 2.7) * 0.35, 0.13, Math.sin(a + 2.7) * 0.35], 0.09, 0.09, CHAR);
  }
}
/** Pil med sorte fjer, der står skråt i jorden. */
function arrow(m: Mason, x: number, z: number, dx: number, dz: number) {
  const top: V3 = [x + dx, 0.62, z + dz];
  m.beam([x, -0.05, z], top, 0.022, 0.022, WOOD);
  for (const s of [-1, 1]) cloth(m, [[top[0], top[1], top[2]], [top[0] - dx * 0.28, 0.45, top[2] - dz * 0.28], [top[0] - dx * 0.2 + s * 0.06, 0.47, top[2] - dz * 0.2], [top[0] + s * 0.05, 0.63, top[2]]], CHAR, [0, 0.3, 1]);
}

const ORC: Record<OrcThingKind, (m: Mason) => void> = {
  orc_tent(m) {
    // Skind syet sammen over krydsede pæle, der stikker op som horn.
    const N = 8;
    const tint = pick(m, HIDE);
    const low = Array.from({ length: N + 1 }, (_, i): V3 => [Math.cos((i / N) * TAU + 0.39) * 1.75, 0.02, Math.sin((i / N) * TAU + 0.39) * 1.75]);
    const mid = low.map(([x, , z], i): V3 => [x * (i % 2 ? 0.6 : 0.68), 1.1, z * (i % 2 ? 0.6 : 0.68)]);
    const top = low.map(([x, , z]): V3 => [x * 0.1, 2.25, z * 0.1]);
    for (let i = 0; i < N; i++) {
      const a = ((i + 0.5) / N) * TAU + 0.39;
      const out: V3 = [Math.cos(a), 0.6, Math.sin(a)];
      const shade = c(HIDE[(i * 3) % HIDE.length]!).lerp(tint, 0.6);
      cloth(m, [top[i]!, top[i + 1]!, mid[i + 1]!, mid[i]!], shade, out);
      // Åbningen vender mod +z.
      if (Math.sin(a) > 0.9) m.poly([mid[i]!, mid[i + 1]!, low[i + 1]!, low[i]!].map(([x, y, z]): V3 => [x * 0.88, y, z * 0.88]), "plaster", c(0x0f0c09), out);
      else cloth(m, [mid[i]!, mid[i + 1]!, low[i + 1]!, low[i]!], shade, out);
      const [lx, , lz] = low[i]!;
      m.beam([lx * 1.02, -0.1, lz * 1.02], [-lx * 0.2, 2.75 + m.rng() * 0.3, -lz * 0.2], 0.08, 0.08, WOOD);
    }
    skull(m, 0, 1.25, 1.12, 1.1, true);
  },
  orc_totem(m) {
    m.lathe(0, 0, [[0.42, -0.1], [0.36, 0.2], [0, 0.34]], 8, "rubble", MOSSY);
    m.box([0.2, 3, 0.2], [0, 1.4, 0], "timber", DARK);
    m.beam([-0.62, 2.15, 0], [0.62, 2.25, 0], 0.09, 0.09, WOOD);
    skull(m, 0, 2.85, 0.02, 1.5, true);
    skull(m, 0, 2.2, 0.12, 1);
    skull(m, 0, 1.6, 0.12, 0.85);
    // Snore med knogler og klude, der hænger fra tværpinden.
    for (const x of [-0.56, -0.34, 0.34, 0.56]) {
      const l = 0.4 + m.rng() * 0.45;
      m.beam([x, 2.2, 0], [x, 2.2 - l, 0.02], 0.02, 0.02, WOOD);
      m.beam([x - 0.02, 2.2 - l, 0.02], [x + 0.03, 1.98 - l, 0.02], 0.045, 0.045, BONE, "plaster");
      if (Math.abs(x) > 0.5) cloth(m, [[x - 0.09, 2.14, 0.03], [x + 0.09, 2.14, 0.03], [x + 0.07, 1.72, 0.06], [x - 0.05, 1.62, 0.06]], BLOOD, [0, 0, 1]);
    }
  },
  orc_banner(m) {
    m.lathe(0, 0, [[0.32, -0.1], [0.26, 0.18], [0, 0.28]], 7, "rubble", MOSSY);
    m.box([0.11, 4.2, 0.11], [0, 2, 0], "timber", DARK);
    m.beam([-0.72, 3.72, 0.05], [0.72, 3.78, 0.05], 0.08, 0.08, WOOD);
    // Laset dug med en kæbe af jern: en bue med tænder.
    const hem = [1.75, 2.05, 1.5, 1.9, 1.6];
    for (let i = 0; i < 4; i++) {
      const [x0, x1] = [-0.62 + i * 0.31, -0.62 + (i + 1) * 0.31];
      cloth(m, [[x0, 3.72, 0.08], [x1, 3.73, 0.08], [x1, hem[i + 1]!, 0.13], [x0, hem[i]!, 0.13]], BLOOD, [0, 0, 1]);
    }
    for (const side of [0.155, 0.055]) {
      const jaw = (k: number): V3 => [Math.sin(k * 0.42) * 0.42, 2.98 - Math.cos(k * 0.42) * 0.34, side];
      for (let k = -3; k < 3; k++) m.beam(jaw(k), jaw(k + 1), 0.09, 0.02, IRON, "timber", [0, 0, 1]);
      for (let k = -3; k <= 3; k++) m.beam(jaw(k), [jaw(k)[0] * 0.86, jaw(k)[1] + 0.17, side], 0.05, 0.02, BONE, "plaster", [0, 0, 1]);
    }
    skull(m, 0, 4.08, 0, 1.1, true);
  },
  palisade(m) {
    for (let i = 0; i < 8; i++) spike(m, -1.42 + i * 0.405 + (m.rng() - 0.5) * 0.06, (m.rng() - 0.5) * 0.12, 1.75 + m.rng() * 0.5, 0.15 + m.rng() * 0.035, (m.rng() - 0.5) * 0.14);
    for (const y of [0.65, 1.45]) m.beam([-1.6, y, 0.24], [1.6, y + (m.rng() - 0.5) * 0.2, 0.24], 0.11, 0.11, WOOD);
  },
  war_drum(m) {
    m.lathe(0, 0, [[0.5, 0.12], [0.68, 0.45], [0.72, 0.8], [0.66, 1.2]], 14, "boards", RAW, 0.1, [0.6, 0.85, 1, 1]);
    m.lathe(0, 0, [[0.7, 1.14], [0.71, 1.24], [0.6, 1.27], [0, 1.24]], 14, "plaster", c(0xb59a72), 0.1, [0.8, 0.9, 1, 0.85]);
    for (const y of [0.3, 1]) m.lathe(0, 0, [[0.66, y], [0.75, y + 0.05], [0.7, y + 0.1]], 14, "timber", IRON, 0.1);
    for (let i = 0; i < 10; i++) {
      const [x, z] = [Math.cos((i / 10) * TAU), Math.sin((i / 10) * TAU)];
      m.beam([x * 0.7, 1.16, z * 0.7], [Math.cos(((i + 0.5) / 10) * TAU) * 0.66, 0.4, Math.sin(((i + 0.5) / 10) * TAU) * 0.66], 0.025, 0.025, BONE, "plaster");
    }
    for (const s of [-1, 1]) m.beam([s * 0.75, -0.1, 0.35], [s * 0.5, 0.4, -0.1], 0.12, 0.12, WOOD);
    m.beam([-0.3, 1.31, 0.2], [0.35, 1.31, -0.15], 0.05, 0.05, WOOD);
    skull(m, 0, 0.62, 0.72, 1.1);
  },
  burnt_wagon(m) {
    // Den ene side er sunket ned, og hjulet ligger ved siden af.
    for (let i = 0; i < 5; i++) if (i !== 2) m.beam([-0.6 + i * 0.3, 0.42 + i * 0.1, -1.9 + m.rng() * 0.5], [-0.6 + i * 0.3, 0.45 + i * 0.1, 1.2 + m.rng() * 0.8], 0.26, 0.06, CHAR, "boards");
    for (const z of [-1.3, 1.2]) m.beam([-0.95, 0.24, z], [0.95, 0.78, z], 0.13, 0.13, CHAR);
    wheel(m, 0.95, 0.56, -1.25, 0.54, CHAR);
    wheel(m, 0.95, 0.56, 1.2, 0.54, CHAR);
    m.lathe(-1.5, 1.4, [[0.5, 0.05], [0.56, 0.1], [0.44, 0.14], [0.1, 0.1], [0, 0.16]], 12, "timber", CHAR);
    // Buerne fra lærredet, to af dem knækkede.
    for (const [z, h] of [[-1.6, 1.5], [-0.4, 1.9], [0.9, 1.15]] as const) {
      m.beam([-0.72, 0.5, z], [-0.62, 0.4 + h * 0.7, z + 0.05], 0.05, 0.05, CHAR);
      if (h > 1.4) m.beam([-0.62, 0.4 + h * 0.7, z + 0.05], [0.05, 0.5 + h * 0.8, z + 0.1], 0.05, 0.05, CHAR);
    }
    cloth(m, [[-0.6, 1.5, -1.5], [-0.62, 1.7, -0.4], [-0.7, 0.8, -0.5], [-0.72, 0.65, -1.4]], c(0x4a4134), [-1, 0.2, 0]);
    m.lathe(0, 0, [[1.9, 0.02], [1.2, 0.05], [0, 0.06]], 13, "plaster", CHAR, 0, [3.5, 2, 1.6]);
    for (const [x, z, dx, dz] of [[0.6, 0.4, 0.15, -0.2], [-0.2, -0.9, -0.2, 0.1]] as const) arrow(m, x, z, dx, dz);
  },
  cold_fire(m) {
    hearth(m, 7);
    m.beam([0.95, 0.09, -0.5], [0.75, 0.09, 0.55], 0.17, 0.17, WOOD);
    for (let i = 0; i < 3; i++) m.beam([-0.8 + i * 0.12, 0.06, 0.65], [-0.62 + i * 0.16, 0.07, 0.85], 0.035, 0.035, BONE, "plaster");
  },
  orc_fire(m) {
    hearth(m, 9);
    for (const s of [-1, 1]) {
      m.beam([s * 0.85, -0.1, 0], [s * 0.8, 1.05, 0], 0.08, 0.08, WOOD);
      m.beam([s * 0.8, 1, 0], [s * 0.92, 1.2, 0], 0.05, 0.05, WOOD);
    }
    m.beam([-1, 1.06, 0], [1, 1.06, 0], 0.04, 0.04, IRON);
    // Et helt lår over ilden.
    m.lathe(0, 0, [[0, 0.84], [0.13, 0.9], [0.17, 1.06], [0.1, 1.2], [0, 1.24]], 9, "plaster", c(0x6b3a22), 0, [0.6, 0.8, 1, 1, 1]);
  },
  weapon_rack(m) {
    for (const s of [-1, 1]) {
      m.beam([s * 0.9, -0.1, -0.25], [s * 0.85, 1.3, 0.05], 0.09, 0.09, WOOD);
      m.beam([s * 0.9, -0.1, 0.3], [s * 0.85, 1.3, 0.05], 0.09, 0.09, WOOD);
    }
    for (const y of [0.45, 1.2]) m.beam([-1, y, 0.05], [1, y, 0.05], 0.08, 0.08, WOOD);
    for (let i = 0; i < 4; i++) {
      const x = -0.66 + i * 0.44;
      const h = 1.6 + m.rng() * 0.3;
      m.beam([x, 0, 0.32], [x + 0.03, h, 0], 0.05, 0.05, DARK);
      const blade: V3[] = i % 2 ? [[x, h + 0.02, 0.01], [x + 0.34, h + 0.1, 0.01], [x + 0.38, h - 0.3, 0.01], [x, h - 0.22, 0.01]] : [[x - 0.07, h - 0.05, 0.01], [x + 0.03, h + 0.4, 0], [x + 0.12, h - 0.05, 0.01]];
      cloth(m, blade, IRON, [0, 0, 1]);
    }
  },
  black_arrows(m) {
    for (let i = 0; i < 5; i++) arrow(m, (m.rng() - 0.5) * 0.7, (m.rng() - 0.5) * 0.7, 0.12 + m.rng() * 0.12, -0.2 + m.rng() * 0.12);
  },
  standing_stone(m) {
    const h = 1.7 + m.rng() * 0.8;
    const lean = (m.rng() - 0.5) * 0.3;
    const ring = (y: number, k: number): V3[] => [[-0.45, -0.24], [0.42, -0.28], [0.46, 0.2], [-0.4, 0.27]].map(([x, z]): V3 => [x! * k + (lean * y) / h, y, z! * k]);
    const [a, b, d] = [ring(-0.3, 1), ring(h * 0.6, 0.9), ring(h, 0.5)];
    for (const [p, q] of [[a, b], [b, d]] as const)
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const out: V3 = [(p[i]![0] + p[j]![0]) / 2, 0.1, (p[i]![2] + p[j]![2]) / 2];
        m.poly([p[i]!, p[j]!, q[j]!, q[i]!], "plaster", MEGALITH, out, [0, 1, 0], [0.7, 0.7, 1, 1]);
      }
    m.poly(d, "plaster", MEGALITH, [0, 1, 0]);
  },
  dolmen(m) {
    // Jorden om den, tre bæresten og en dæksten; dækstenen er skubbet til side.
    m.lathe(0, -0.3, [[2.7, -0.2], [2.1, 0.25], [1.5, 0.45], [0, 0.5]], 14, "thatch", c(0x55682f), 0.3, [0.7, 0.9, 1, 1]);
    m.box([0.5, 1.8, 2.1], [-1.1, 0.9, 0], "plaster", MEGALITH, 1, 0.06);
    m.box([0.5, 1.8, 2.1], [1.1, 0.9, 0], "plaster", MEGALITH, 1, -0.08);
    m.box([2, 1.7, 0.45], [0, 0.85, -1], "plaster", MEGALITH, 1, 0.03, 0.8);
    m.box([3.3, 0.55, 2.7], [0.15, 2.02, -0.1], "plaster", MEGALITH, 1, 0.14);
    m.poly([[-0.85, 0.4, 0.75], [0.85, 0.4, 0.75], [0.85, 1.75, 0.75], [-0.85, 1.75, 0.75]], "plaster", c(0x0c0b0a), [0, 0, 1]);
    m.beam([0.9, 0.35, 1.5], [1.9, 0.75, 1.9], 1.1, 0.3, MEGALITH, "plaster");
  },
  dig(m) {
    // Frisk jord, der er kommet ud mellem stenene, planker og værktøj.
    for (const [x, z, r, h] of [[-0.9, -0.3, 1.7, 1], [0.9, 0.1, 1.5, 0.75], [0, 0.9, 1.3, 0.45]] as const) m.lathe(x, z, [[r, -0.25], [r * 0.7, h * 0.5], [r * 0.25, h * 0.95], [0, h]], 12, "thatch", EARTH, m.rng() * 6, [0.7, 0.9, 1, 1]);
    for (let i = 0; i < 9; i++) {
      const [x, z, r] = [(m.rng() - 0.5) * 4, 0.6 + m.rng() * 1.3, 0.1 + m.rng() * 0.17];
      m.lathe(x, z, [[r, -0.05], [r * 0.9, r * 0.8], [0, r * 1.3]], 6, "rubble", c(0x77716a), m.rng() * 6);
    }
    for (let i = 0; i < 3; i++) m.beam([1.4 + i * 0.32, 0.06 + i * 0.05, 1.7], [1.7 + i * 0.3, 0.75, -0.3], 0.26, 0.06, WOOD, "boards");
    // To hakker og en kurv.
    for (const [x, turn] of [[-1.7, 0.3], [-1.2, -0.25]] as const) {
      m.beam([x, 0, 1.45], [x + turn, 1.15, 0.75], 0.05, 0.05, WOOD);
      m.beam([x + turn - 0.3, 1.05, 0.72], [x + turn + 0.3, 1.13, 0.78], 0.06, 0.06, IRON);
    }
    m.lathe(0.3, 1.8, [[0.22, 0], [0.32, 0.36], [0.27, 0.36], [0, 0.3]], 10, "thatch", c(0x8a7048));
  },
  watchtower(m) {
    const [r, deck] = [1.2, 4.2];
    const posts = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [a, b] of posts) m.beam([a * (r + 0.18), -0.3, b * (r + 0.18)], [a * (r - 0.1), 6.2, b * (r - 0.1)], 0.22, 0.22, WOOD);
    for (let i = 0; i < 4; i++) {
      const [a, b] = [posts[i]!, posts[(i + 1) % 4]!];
      m.beam([a[0] * r, 0.5, a[1] * r], [b[0] * r, 3.6, b[1] * r], 0.1, 0.1, RAW);
      m.beam([a[0] * 1.35, deck + 0.9, a[1] * 1.35], [b[0] * 1.35, deck + 0.9, b[1] * 1.35], 0.1, 0.1, WOOD);
      cloth(m, [[a[0] * 1.38, deck + 0.95, a[1] * 1.38], [b[0] * 1.38, deck + 0.95, b[1] * 1.38], [b[0] * 1.38, deck + 0.1, b[1] * 1.38], [a[0] * 1.38, deck + 0.1, a[1] * 1.38]], c(HIDE[i]!), [a[0] + b[0], 0, a[1] + b[1]]);
      cloth(m, [[a[0] * 1.7, 5.9, a[1] * 1.7], [b[0] * 1.7, 5.9, b[1] * 1.7], [0, 7.1, 0]], c(HIDE[(i + 1) % 4]!), [a[0] + b[0], 1.4, a[1] + b[1]]);
    }
    m.box([2.9, 0.14, 2.9], [0, deck, 0], "boards", RAW, 0);
    // Stigen på den ene side.
    for (const s of [-1, 1]) m.beam([s * 0.3, -0.1, 1.75], [s * 0.3, deck + 0.6, 1.42], 0.08, 0.08, WOOD);
    for (let y = 0.4; y < deck; y += 0.42) m.beam([-0.34, y, 1.72 - y * 0.07], [0.34, y, 1.72 - y * 0.07], 0.06, 0.06, WOOD);
  },
  command_tent(m) {
    // Et langt telt over tre bukke; forsiden (+z) er åben og har Vorguls faner.
    const [w, d, top] = [3.1, 2.4, 3.4];
    const xs = [-w, -1, 1, w];
    for (const x of xs) {
      for (const s of [-1, 1]) m.beam([x, -0.2, s * d], [x, top + 0.45, -s * 0.18], 0.14, 0.14, WOOD);
    }
    for (let i = 0; i < 3; i++)
      for (const s of [-1, 1]) {
        const [a, b] = [xs[i]!, xs[i + 1]!];
        const front = s === 1 && i === 1;
        const low = front ? 1.9 : 0.05;
        const z = (y: number) => s * d * (1 - y / top) + s * 0.05;
        cloth(m, [[a, top, z(top)], [b, top, z(top)], [b, 1.9, z(1.9) + s * 0.05], [a, 1.9, z(1.9) + s * 0.05]], c(HIDE[(i + (s > 0 ? 0 : 2)) % 4]!), [0, 0.6, s]);
        if (!front) cloth(m, [[a, 1.9, z(1.9) + s * 0.05], [b, 1.9, z(1.9) + s * 0.05], [b, low, z(low)], [a, low, z(low)]], c(HIDE[(i + 1) % 4]!), [0, 0.6, s]);
        else m.poly([[a, 0.02, d * 0.5], [b, 0.02, d * 0.5], [b, 1.95, d * 0.42], [a, 1.95, d * 0.42]], "plaster", c(0x0f0c09), [0, 0.1, 1]);
      }
    for (const s of [-1, 1]) {
      cloth(m, [[s * w, top, 0], [s * w, 0.05, -d], [s * w, 0.05, d]], c(HIDE[2]!), [s, 0.1, 0]);
      cloth(m, [[s * 1.5 - 0.35, 2.1, 1.25], [s * 1.5 + 0.35, 2.1, 1.25], [s * 1.5 + 0.28, 0.7, 2.05], [s * 1.5 - 0.2, 0.5, 2.1]], BLOOD, [0, 0.4, 1]);
    }
    skull(m, 0, 2.05, 1.15, 1.8, true);
  },
  spikes(m) {
    m.beam([-1.5, 0.45, -0.1], [1.5, 0.45, -0.1], 0.16, 0.16, DARK);
    for (let i = 0; i < 7; i++) {
      const x = -1.35 + i * 0.45;
      m.beam([x, -0.2, -0.45], [x + (m.rng() - 0.5) * 0.15, 0.95 + m.rng() * 0.2, 0.42], 0.13, 0.13, RAW);
      m.beam([x, 0.9, 0.36], [x + (m.rng() - 0.5) * 0.1, 1.3 + m.rng() * 0.15, 0.72], 0.07, 0.07, WOOD);
    }
  },
  cage(m) {
    for (const y of [0.1, 2.15]) for (const s of [-1, 1]) {
      m.beam([-1.05, y, s], [1.05, y, s], 0.16, 0.16, DARK);
      m.beam([s, y, -1.05], [s, y, 1.05], 0.16, 0.16, DARK);
    }
    for (let i = 0; i <= 6; i++) {
      const t = -0.96 + i * 0.32;
      for (const s of [-1, 1]) {
        m.beam([t, 0.1, s], [t, 2.15, s], 0.05, 0.05, IRON);
        m.beam([s, 0.1, t], [s, 2.15, t], 0.05, 0.05, IRON);
      }
      m.beam([t, 2.2, -1], [t, 2.2, 1], 0.06, 0.06, IRON);
    }
    m.box([1.9, 0.06, 1.9], [0, 0.05, 0], "thatch", c(0x7c6a3c), 0);
    skull(m, -0.5, 0.08, 0.4, 0.9);
    m.beam([0.2, 0.12, -0.3], [0.6, 0.12, 0.1], 0.05, 0.05, BONE, "plaster");
  },
  brazier(m) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU;
      m.beam([Math.cos(a) * 0.42, -0.1, Math.sin(a) * 0.42], [Math.cos(a + 0.5) * 0.24, 0.85, Math.sin(a + 0.5) * 0.24], 0.06, 0.06, IRON);
    }
    m.lathe(0, 0, [[0.16, 0.66], [0.38, 0.82], [0.44, 1.04], [0.38, 1.04], [0.2, 0.92], [0, 0.92]], 10, "timber", IRON, 0, [0.7, 1, 1, 0.8, 0.6, 0.6]);
    for (let i = 0; i < 5; i++) m.beam([Math.cos(i * 1.3) * 0.26, 0.94, Math.sin(i * 1.3) * 0.26], [-Math.cos(i * 1.3) * 0.18, 1.08, -Math.sin(i * 1.3) * 0.18], 0.08, 0.08, CHAR);
  },
  orc_throne(m) {
    // Bunden er en vogn fra en karavane; ryggen er to kæmpekæber, og på siderne hænger skjolde fra dem, der tabte.
    m.box([3, 0.45, 2.2], [0, 0.22, 0], "boards", RAW, 0);
    m.box([2, 0.3, 0.7], [0, 0.12, 1.4], "boards", WOOD, 0);
    m.box([1.5, 0.6, 1.1], [0, 0.72, 0.05], "timber", DARK, 0);
    cloth(m, [[-0.8, 1.05, -0.45], [0.8, 1.05, -0.45], [0.85, 1.03, 0.62], [-0.85, 1.03, 0.62]], c(HIDE[1]!), [0, 1, 0]);
    cloth(m, [[-0.85, 1.03, 0.62], [0.85, 1.03, 0.62], [0.6, 0.35, 0.74], [-0.7, 0.3, 0.74]], c(HIDE[1]!), [0, 0, 1]);
    m.box([1.7, 1.9, 0.22], [0, 1.75, -0.6], "boards", WOOD, 1);
    for (const s of [-1, 1]) {
      let [x, y] = [s * 0.85, 0.7];
      for (let k = 0; k < 6; k++) {
        const [nx, ny] = [s * (0.85 + Math.sin(k * 0.55 + 0.5) * 0.62), 0.7 + (k + 1) * 0.5];
        m.beam([x, y, -0.55], [nx, ny, -0.5], 0.26 - k * 0.025, 0.24 - k * 0.025, k % 2 ? IRON : BONE, k % 2 ? "timber" : "plaster");
        m.beam([nx, ny, -0.45], [nx - s * 0.24, ny + 0.14, -0.2], 0.09, 0.09, BONE, "plaster");
        [x, y] = [nx, ny];
      }
      m.box([0.24, 0.5, 1.1], [s * 0.88, 1.2, 0.05], "timber", DARK, 2);
      skull(m, s * 0.88, 1.44, 0.45, 1.2);
    }
    skull(m, 0, 2.6, -0.45, 2.2, true);
  },
  orc_forge(m) {
    m.box([2, 0.95, 1.5], [-0.6, 0.4, -0.2], "rubble", c(0x5e5852));
    m.box([1.3, 0.08, 0.9], [-0.6, 0.9, -0.1], "plaster", CHAR, 0);
    m.box([1.5, 1.1, 0.4], [-0.6, 1.45, -0.85], "rubble", c(0x4b4641));
    for (let i = 0; i < 6; i++) m.box([0.16, 0.12, 0.16], [-1 + i * 0.16, 0.98, -0.1 + (i % 3) * 0.14], "plaster", i % 2 ? c(0xd8500f, 1.6) : CHAR, 1, i);
    // Ambolten på sin stub og blæsebælgen.
    m.lathe(1.1, 0.4, [[0.34, -0.1], [0.32, 0.55], [0, 0.55]], 9, "timber", WOOD);
    m.box([0.62, 0.2, 0.26], [1.1, 0.76, 0.4], "timber", IRON, 0);
    m.box([0.26, 0.14, 0.2], [1.1, 0.6, 0.4], "timber", IRON, 0);
    m.beam([1.4, 0.8, 0.4], [1.68, 0.84, 0.4], 0.14, 0.12, IRON);
    m.beam([1, 0.89, 0.44], [1.36, 0.93, 0.7], 0.05, 0.05, WOOD);
    m.beam([0.5, 0.7, -0.7], [1.5, 0.85, -0.7], 0.55, 0.3, c(HIDE[0]!), "plaster");
    m.beam([1.5, 0.88, -0.7], [1.75, 1.3, -0.7], 0.06, 0.06, WOOD);
  },
  bunk(m) {
    for (const x of [-0.5, 0.5]) for (const z of [-1.08, 1.08]) m.box([0.1, 1.75, 0.1], [x, 0.85, z], "timber", WOOD);
    for (const y of [0.4, 1.25]) {
      m.box([1.02, 0.08, 2.2], [0, y, 0], "boards", RAW, 2);
      cloth(m, [[-0.46, y + 0.1, -1], [0.46, y + 0.1, -1], [0.46, y + 0.1, 0.9], [-0.46, y + 0.1, 0.9]], pick(m, HIDE), [0, 1, 0]);
      m.box([0.6, 0.14, 0.3], [0, y + 0.12, -0.85], "plaster", c(0x7a6a50), 0);
    }
  },
  spoils(m) {
    for (const [x, z, s, turn] of [[-0.8, -0.3, 0.8, 0.2], [0.2, -0.4, 0.7, -0.3], [-0.5, 0.55, 0.55, 0.7]] as const) crate(m, x, 0, z, s, turn);
    crate(m, -0.3, 0.62, -0.35, 0.55, 0.9);
    for (const [x, z] of [[0.95, -0.2], [0.75, 0.5], [1.2, 0.35]] as const) sack(m, x, 0, z, 0.95);
    // Mønter og et væltet skrin.
    m.lathe(0.15, 0.6, [[0.42, 0.02], [0.24, 0.14], [0, 0.2]], 9, "plaster", c(0xc99a35), 0, [0.8, 1, 1.1]);
    cloth(m, [[-1.1, 0.68, -0.1], [-0.4, 0.68, -0.1], [-0.35, 0.05, 0.35], [-1.15, 0.05, 0.3]], c(0x34506e), [0, 0.3, 1]);
  },
};

/** Bygger orkernes og goblinernes lejre og spor; bålene, der brænder, giver røg, man kan se langt væk. */
export function buildOrcs(cell: (a: number, b: number) => Town) {
  for (const s of [...ORC_SITES, ...GOBLIN_SITES]) {
    const town = cell(...toTown(s.x, s.z));
    const { mason } = town;
    for (const [kind, dx, dz, rotY] of s.things) {
      const [x, z] = [s.x + dx, s.z + dz];
      const y = valleyHeight(x, z);
      mason.place(x, y, z, rotY);
      if (kind in ORC_THINGS) ORC[kind as OrcThingKind](mason);
      else if (kind in GOBLIN_THINGS) GOBLIN[kind as GoblinThingKind](mason);
      else if (kind in CAMP_THINGS) CAMP[kind as CampThingKind](mason);
      else BUILD[kind as keyof typeof BUILD](mason);
      if (kind === "orc_fire" || kind === "campfire") town.smoke.push([x, y + 1.1, z]);
    }
  }
}

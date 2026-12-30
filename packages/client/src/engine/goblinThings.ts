import type { GoblinThingKind } from "@onlinerpg/shared";
import type { Mason, V3 } from "./architecture";
import { DARK, IRON, MOSSY, WOOD, c, cloth, crate, pick, sack, wheel } from "./floddalThings";

/**
 * Goblinernes ting (6.160): skæve hytter af det, de har taget med, en vejbom, bunker af skrot og de to faner. Mures som
 * orkernes ting (orcThings.ts); pladserne og kollisionen står i shared/world/goblins.ts.
 */
const HOLE = c(0x0f0c09);
const BONE = c(0xcfc4a6);
const PATCH = [0x7a3b26, 0x4f5a34, 0x6b5638, 0x8a7048, 0x3f4a58];
const BARNAS = c(0x8c2418);
const HUMBAI = c(0x24406e);
const HAND = c(0xd8b45a);
const EYE = c(0xd9dfe0);

/** Et bræt med den brede side mod `out`. */
const plank = (m: Mason, a: V3, b: V3, w: number, out: V3 = [0, 0, 1]) => m.beam(a, b, w, 0.05, m.rng() < 0.5 ? WOOD : DARK, "boards", out);

/** Stangen, tværpinden og det lasede flag; mærket sys på begge sider af `sign`. */
function banner(m: Mason, color: ReturnType<typeof c>, sign: (side: number) => void) {
  m.lathe(0, 0, [[0.3, -0.1], [0.24, 0.16], [0, 0.26]], 7, "rubble", MOSSY);
  m.beam([0, -0.2, 0], [0.08, 3.6, 0], 0.09, 0.09, WOOD);
  m.beam([-0.55, 3.2, 0.05], [0.68, 3.34, 0.05], 0.06, 0.06, DARK);
  const hem = [1.75, 1.5, 1.7, 1.42, 1.62];
  for (let i = 0; i < 4; i++) {
    const [x0, x1] = [-0.5 + i * 0.28, -0.5 + (i + 1) * 0.28];
    cloth(m, [[x0, 3.22 + i * 0.03, 0.08], [x1, 3.25 + i * 0.03, 0.08], [x1, hem[i + 1]!, 0.12], [x0, hem[i]!, 0.12]], color, [0, 0, 1]);
  }
  for (const side of [0.15, 0.05]) sign(side);
}

export const GOBLIN: Record<GoblinThingKind, (m: Mason) => void> = {
  goblin_hut(m) {
    // Fire skæve stolper, vægge af brædder og et tag af skind og klude; døren vender mod +z.
    const lean = (m.rng() - 0.5) * 0.3;
    const [w, d, h] = [1.25, 1.2, 1.55];
    for (const a of [-1, 1]) for (const b of [-1, 1]) m.beam([a * w, -0.3, b * d], [a * w + lean, h + (b < 0 ? -0.15 : 0.2), b * d], 0.13, 0.13, WOOD);
    for (let i = 0; i < 6; i++) {
      const t = -1 + (i + 0.5) / 3;
      const top = h - 0.1 - m.rng() * 0.25;
      plank(m, [t * w, -0.05, -d], [t * w + lean, top, -d], 0.42);
      for (const s of [-1, 1]) plank(m, [s * w, -0.05, t * d], [s * w + lean, top + 0.1, t * d], 0.42, [1, 0, 0]);
    }
    for (const s of [-1, 1]) for (const k of [0.5, 0.86]) plank(m, [s * w * k, -0.05, d], [s * w * k + lean, h, d], 0.4);
    m.poly([[-0.45, 0.02, d - 0.05], [0.45, 0.02, d - 0.05], [0.45 + lean, 1.35, d - 0.05], [-0.45 + lean, 1.35, d - 0.05]], "plaster", HOLE, [0, 0, 1]);
    const ridge: V3 = [lean * 1.4, h + 0.75, -0.1];
    const eaves: V3[] = [[-1.6 + lean, h - 0.05, 1.6], [1.6 + lean, h + 0.05, 1.55], [1.6 + lean, h - 0.25, -1.55], [-1.6 + lean, h - 0.2, -1.5]];
    for (let i = 0; i < 4; i++) {
      const [p, q] = [eaves[i]!, eaves[(i + 1) % 4]!];
      const mid: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.08, (p[2] + q[2]) / 2];
      const out: V3 = [mid[0] - ridge[0], 1.2, mid[2] - ridge[2]];
      cloth(m, [p, mid, ridge], pick(m, PATCH), out);
      cloth(m, [mid, q, ridge], pick(m, PATCH), out);
    }
    // Et vognhjul på taget og en krog med noget, der hænger til tørre.
    if (m.rng() < 0.4) wheel(m, w + 0.12, 0.5, -0.4, 0.48, WOOD);
    m.beam([w + lean, h, d], [w + 0.45 + lean, h + 0.12, d + 0.3], 0.05, 0.05, WOOD);
    cloth(m, [[w + 0.3 + lean, h + 0.05, d + 0.2], [w + 0.5 + lean, h + 0.1, d + 0.32], [w + 0.46 + lean, h - 0.55, d + 0.3], [w + 0.32 + lean, h - 0.45, d + 0.22]], pick(m, PATCH), [0.4, 0, 1]);
  },
  toll_gate(m) {
    // Bommen er hævet, så man kan gå under den. Skiltet er malet af en, der ikke kan stave.
    for (const s of [-1, 1]) {
      m.beam([s * 2.6, -0.9, 0], [s * 2.6, 2.9, 0], 0.24, 0.24, WOOD);
      m.lathe(s * 2.6, 0, [[0.5, -0.8], [0.42, 0.2], [0, 0.32]], 8, "rubble", MOSSY);
    }
    m.beam([-2.6, 2.7, 0], [2.6, 2.78, 0], 0.18, 0.18, DARK);
    for (let i = 0; i < 6; i++) m.beam([2.55 - i * 0.1, 1.1 + i * 0.68, 0.2], [2.45 - i * 0.1, 1.78 + i * 0.68, 0.2], 0.16, 0.12, i % 2 ? BONE : BARNAS, "plaster");
    m.box([0.5, 0.5, 0.4], [2.62, 0.75, 0.22], "rubble", MOSSY, 0);
    m.box([1.5, 0.5, 0.06], [-0.4, 2.32, 0.02], "boards", WOOD, 0, 0.06);
    for (const x of [-1, 0.2]) m.beam([x, 2.5, 0], [x, 2.74, 0], 0.03, 0.03, IRON);
    for (let i = 0; i < 4; i++) m.lathe(-0.85 + i * 0.3, 0.07, [[0, 2.24], [0.08, 2.3], [0, 2.38]], 7, "plaster", HAND);
  },
  barnas_banner(m) {
    // Den åbne hånd: en håndflade og fem fingre.
    banner(m, BARNAS, (z) => {
      m.box([0.3, 0.3, 0.02], [0.04, 2.35, z], "plaster", HAND, 0);
      for (let i = 0; i < 4; i++) m.beam([-0.07 + i * 0.075, 2.48, z], [-0.13 + i * 0.115, 2.8 - Math.abs(i - 1.4) * 0.05, z], 0.055, 0.02, HAND, "plaster", [0, 0, 1]);
      m.beam([0.17, 2.32, z], [0.36, 2.52, z], 0.06, 0.02, HAND, "plaster", [0, 0, 1]);
    });
  },
  humbai_banner(m) {
    // Det lukkede øje: en bue med vipper nedad.
    banner(m, HUMBAI, (z) => {
      const lid = (k: number): V3 => [0.05 + k * 0.12, 2.42 - Math.cos(k * 0.5) * 0.16, z];
      for (let k = -3; k < 3; k++) m.beam(lid(k), lid(k + 1), 0.055, 0.02, EYE, "plaster", [0, 0, 1]);
      for (let k = -2; k <= 2; k++) m.beam(lid(k), [lid(k)[0] + k * 0.03, lid(k)[1] - 0.17, z], 0.035, 0.02, EYE, "plaster", [0, 0, 1]);
    });
  },
  scrap_heap(m) {
    crate(m, -0.5, 0, -0.2, 0.75, 0.4);
    crate(m, 0.35, 0, -0.35, 0.6, -0.5);
    crate(m, -0.1, 0.55, -0.25, 0.5, 1);
    sack(m, 0.75, 0, 0.3, 0.9);
    sack(m, -0.95, 0, 0.45, 0.8);
    wheel(m, 0.98, 0.45, -0.3, 0.45, WOOD);
    for (let i = 0; i < 5; i++) plank(m, [-1 + i * 0.4, 0, 0.7 + m.rng() * 0.3], [-0.7 + i * 0.35, 0.8 + m.rng() * 0.5, -0.2], 0.16);
    // Gryder, der engang hang på kroen.
    for (const [x, z] of [[0.1, 0.75], [-0.4, 0.85]] as const) m.lathe(x, z, [[0.1, 0], [0.2, 0.1], [0.19, 0.24], [0.16, 0.24], [0, 0.08]], 9, "timber", IRON, m.rng());
    cloth(m, [[-0.6, 1.02, 0.05], [0.2, 1.05, 0.02], [0.3, 0.45, 0.35], [-0.65, 0.4, 0.4]], pick(m, PATCH), [0, 0.5, 1]);
  },
};

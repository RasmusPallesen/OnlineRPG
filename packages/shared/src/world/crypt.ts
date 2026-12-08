import type { MonsterCamp } from "./spawns";
import type { Prop } from "./layout";

/**
 * Krypten: en zone for sig, bygget som et sammenhængende gravkompleks under
 * jorden. Alt er flad bund og høje mure; rummene hænger sammen i to sløjfer
 * (så man kan flygte og blive omringet), og kongens sal ligger bag en port.
 *
 * Koordinater: x mod øst, z mod nord. Zonen er CRYPT_SIZE m på hver led.
 *
 *   Kongens sal ............. z 48..64   (porten i z 48)
 *   Gang mod kongen ......... z 32..48
 *   Korshallen .............. x -24..24, z 6..32  (to sidepodier med trapper)
 *   Midtergangen (skibet) ... x -7..7,   z -42..6   (søjler; tre sidegange)
 *   Benhuset (vest) ......... x -44..-24, z -44..-22
 *   Kapellet (vest) ......... x -26..-7,  z -18..-4
 *   Cellen (vest) ........... x -49..-37, z -6..6   (blindgyde)
 *   Gravkammeret (øst) ...... x 22..46,   z -36..-8
 *   Nedgangen ............... x -9..9,    z -60..-42  (indgang og genopstandelse)
 */
export const CRYPT_SIZE = 140;
const H = 6;
const T = 1.2;

type Gap = readonly [number, number];

/** En mur (vandret eller lodret) med åbninger. Over hver åbning ligger en overligger, så den ligner en bue. */
function wall(x1: number, z1: number, x2: number, z2: number, gaps: readonly Gap[] = []): Prop[] {
  const horizontal = z1 === z2;
  const a = horizontal ? Math.min(x1, x2) : Math.min(z1, z2);
  const b = horizontal ? Math.max(x1, x2) : Math.max(z1, z2);
  const fixed = horizontal ? z1 : x1;
  const sorted = [...gaps].sort((p, q) => p[0] - q[0]);
  const props: Prop[] = [];
  const segment = (from: number, to: number, y: number, height: number) => {
    if (to - from < 0.05) return;
    const mid = (from + to) / 2;
    const len = to - from;
    props.push({
      kind: "block",
      x: horizontal ? mid : fixed,
      y,
      z: horizontal ? fixed : mid,
      rotY: 0,
      sx: horizontal ? len : T,
      sy: height,
      sz: horizontal ? T : len,
    });
  };
  // Murene stikker T/2 ud i enderne, så hjørner lukker.
  let cursor = a - T / 2;
  for (const [g0, g1] of sorted) {
    segment(cursor, g0, 0, H);
    // Overligger: 4 m oppe, så man kan gå igennem.
    segment(g0, g1, 4, H - 4);
    cursor = g1;
  }
  segment(cursor, b + T / 2, 0, H);
  return props;
}

/** Et rum af fire mure; `gaps` pr. side (n/s/e/w). */
function room(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  gaps: { n?: Gap[]; s?: Gap[]; e?: Gap[]; w?: Gap[] } = {},
): Prop[] {
  return [
    ...wall(x0, z1, x1, z1, gaps.n),
    ...wall(x0, z0, x1, z0, gaps.s),
    ...wall(x1, z0, x1, z1, gaps.e),
    ...wall(x0, z0, x0, z1, gaps.w),
  ];
}

const pillar = (x: number, z: number, size = 1.4, height = 5.5): Prop => ({ kind: "block", x, y: 0, z, rotY: 0, sx: size, sy: height, sz: size });
const sarcophagus = (x: number, z: number, rotY = 0): Prop[] => [
  { kind: "block", x, y: 0, z, rotY, sx: 2.6, sy: 0.9, sz: 1.2 },
  { kind: "block", x, y: 0.9, z, rotY, sx: 2.8, sy: 0.25, sz: 1.35 },
];
const torch = (x: number, z: number, lit = false): Prop => ({ kind: "torch", x, y: 0, z, rotY: 0, lit });

/** Et podie med trappe. `dir` er hvilken vej trappen vender (den side man går op fra). */
function dais(x0: number, z0: number, x1: number, z1: number, height: number, stairs: "s" | "n" | "e" | "w"): Prop[] {
  const props: Prop[] = [{ kind: "block", x: (x0 + x1) / 2, y: 0, z: (z0 + z1) / 2, rotY: 0, sx: x1 - x0, sy: height, sz: z1 - z0 }];
  const steps = Math.round(height / 0.3) - 1;
  const run = 0.7;
  for (let i = 0; i < steps; i++) {
    const h = 0.3 * (i + 1);
    const off = run * (steps - i) - run / 2;
    if (stairs === "s") props.push({ kind: "block", x: (x0 + x1) / 2, y: 0, z: z0 - off, rotY: 0, sx: Math.min(x1 - x0, 5), sy: h, sz: run });
    else if (stairs === "n") props.push({ kind: "block", x: (x0 + x1) / 2, y: 0, z: z1 + off, rotY: 0, sx: Math.min(x1 - x0, 5), sy: h, sz: run });
    else if (stairs === "w") props.push({ kind: "block", x: x0 - off, y: 0, z: (z0 + z1) / 2, rotY: 0, sx: run, sy: h, sz: Math.min(z1 - z0, 5) });
    else props.push({ kind: "block", x: x1 + off, y: 0, z: (z0 + z1) / 2, rotY: 0, sx: run, sy: h, sz: Math.min(z1 - z0, 5) });
  }
  return props;
}

/** Kryptens faste rekvisitter. */
export function generateCryptLayout(): Prop[] {
  const props: Prop[] = [];

  // Nedgangen: indgangen fra landsbyen og stedet, man genopstår.
  props.push(...room(-9, -60, 9, -42, { n: [[-3, 3]] }));
  props.push(torch(-6, -57, true), torch(6, -57, true), torch(-4, -44, false), torch(4, -44, false));

  // Midtergangen (skibet): lange mure med tre sidegange og søjler langs midten.
  props.push(...wall(-7, -42, -7, 6, [[-36, -30], [-14, -8]]));
  props.push(...wall(7, -42, 7, 6, [[-25, -19]]));
  for (const z of [-36, -28, -20, -12, -4]) props.push(pillar(-3.5, z), pillar(3.5, z));
  props.push(torch(-6, -33, true), torch(6, -22, true), torch(-6, -11, true), torch(-2, 3, false), torch(2, 3, false));

  // Korshallen: stor hal hvor skibet, vestgangen og østgangen mødes. To podier med trapper.
  props.push(...room(-24, 6, 24, 32, { s: [[-4, 4]], n: [[-4, 4]], w: [[18, 24]], e: [[20, 26]] }));
  for (const [x, z] of [[-12, 14], [12, 14], [-12, 24], [12, 24]] as const) props.push(pillar(x, z, 1.6));
  props.push(...dais(-21, 27, -14, 31, 1.5, "s"), ...dais(14, 27, 21, 31, 1.5, "s"));
  props.push(torch(-22, 9, true), torch(22, 9, true), torch(-22, 30, false), torch(22, 30, false), torch(0, 30, true));

  // Benhuset: rum med sarkofager, nået fra skibet gennem en kort gang.
  props.push(...wall(-24, -36, -7, -36), ...wall(-24, -30, -7, -30));
  props.push(...room(-44, -44, -24, -22, { e: [[-36, -30]], n: [[-37, -31]] }));
  for (const [x, z] of [[-40, -40], [-40, -34], [-40, -28], [-30, -41], [-30, -25]] as const) props.push(...sarcophagus(x, z, x === -30 ? Math.PI / 2 : 0));
  props.push(pillar(-34, -33, 1.6), torch(-42, -42, true), torch(-26, -42, false), torch(-42, -24, false));

  // Vestgangen: lang, smal gang nordpå fra Benhuset op til Korshallens vestdør, med en blindgyde (cellen).
  props.push(...wall(-37, -22, -37, 24, [[-2, 2]]), ...wall(-31, -22, -31, 18));
  props.push(...wall(-31, 18, -24, 18), ...wall(-37, 24, -24, 24));
  props.push(...room(-49, -6, -37, 6, { e: [[-2, 2]] }));
  props.push(...sarcophagus(-46, -3, Math.PI / 2), ...sarcophagus(-46, 3, Math.PI / 2), torch(-47, 0, true), torch(-34, 10, false), torch(-34, -15, true));

  // Kapellet: lille rum med alter, åbent mod skibet.
  props.push(...wall(-26, -18, -7, -18), ...wall(-26, -4, -7, -4), ...wall(-26, -18, -26, -4));
  props.push({ kind: "block", x: -22, y: 0, z: -11, rotY: 0, sx: 1.4, sy: 1.1, sz: 4 }, { kind: "block", x: -22, y: 1.1, z: -11, rotY: 0, sx: 1.7, sy: 0.2, sz: 4.4 });
  props.push(pillar(-14, -16, 1.2, 4.5), pillar(-14, -6, 1.2, 4.5), torch(-24, -16, true), torch(-24, -6, true));

  // Østgangen og Gravkammeret: bred hal med fire søjler og et podie til skytterne.
  props.push(...wall(7, -25, 22, -25), ...wall(7, -19, 22, -19));
  props.push(...room(22, -36, 46, -8, { w: [[-25, -19]], n: [[31, 37]] }));
  for (const [x, z] of [[28, -30], [28, -14], [38, -30], [38, -14]] as const) props.push(pillar(x, z, 1.6));
  props.push(...dais(41, -30, 45, -14, 1.5, "w"));
  props.push(torch(24, -34, true), torch(24, -10, false), torch(44, -34, true), torch(44, -10, false), torch(14, -22, false));

  // Nordgangen fra Gravkammeret op til Korshallens østdør.
  props.push(...wall(31, -8, 31, 20), ...wall(37, -8, 37, 26));
  props.push(...wall(24, 20, 31, 20), ...wall(24, 26, 37, 26));
  props.push(torch(34, 8, true), torch(34, -2, false));

  // Gangen mod kongen og kongens sal (porten sidder i den sydlige mur).
  props.push(...wall(-4, 32, -4, 48), ...wall(4, 32, 4, 48));
  props.push(...room(-18, 48, 18, 64));
  for (const [x, z] of [[-12, 52], [12, 52], [-12, 58], [12, 58], [-6, 52], [6, 52]] as const) props.push(pillar(x, z, 1.5));
  props.push(...dais(-7, 59, 7, 63, 1.2, "s"));
  props.push(torch(-16, 62, true), torch(16, 62, true), torch(-16, 50, true), torch(16, 50, true), torch(-2, 46, true), torch(2, 46, true));

  return props;
}

export const CRYPT_CAMPS: readonly MonsterCamp[] = [
  { id: "benhus", x: -34, z: -33, radius: 6, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_rogue"] },
  { id: "kapel", x: -17, z: -11, radius: 3, monsters: ["skeleton_mage", "skeleton_mage"] },
  { id: "celle", x: -43, z: 0, radius: 3, monsters: ["skeleton_rogue", "skeleton_rogue"] },
  { id: "gravkammer", x: 33, z: -22, radius: 6, monsters: ["skeleton_warrior", "skeleton_rogue", "skeleton_rogue"] },
  { id: "korshal", x: 0, z: 19, radius: 8, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_mage", "skeleton_mage"] },
  { id: "kongen", x: 0, z: 54, radius: 0.1, monsters: ["skeleton_king"] },
];

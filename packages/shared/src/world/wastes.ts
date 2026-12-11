import { createRng } from "./random";
import type { Prop } from "./layout";
import type { MonsterCamp } from "./spawns";

/**
 * Askeheden: en udbrændt hede for niveau 8 og opefter. Åbent land med brede
 * bakker, spredte ruiner ved lejrene og Askefyrstens borg i øst. Man kommer ind
 * i det sydvestlige hjørne, hvor Hedevogterne har slået en lille lejr.
 *
 * Koordinater: x mod vest, z mod nord (øst er -x).
 */
export const WASTES_SIZE = 240;
const HALF = WASTES_SIZE / 2;

/** Askefyrstens borggård: en firkantet mur med to åbninger. */
export const FORTRESS = { x: 80, z: 30, half: 13 } as const;
/** Hvor man ankommer. */
export const WASTES_ARRIVAL = { x: -92, z: -88 } as const;
/** Hedevogternes lejr ved ankomsten. */
export const HEDGE_CAMP = { x: -80, z: -76 } as const;

const smooth = (a: number, b: number, v: number) => {
  const t = Math.min(Math.max((v - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
}

/** Terrænhøjde: lave, brede bakker, fladt ved ankomsten og borgen, bjerge langs kanten. */
export function wastesHeight(x: number, z: number): number {
  let h = 2.2 * Math.sin(x * 0.055 + 1.3) * Math.cos(z * 0.048) + 1.4 * Math.sin((x + z) * 0.09) * Math.cos((x - z) * 0.07);
  h *= smooth(6, 18, Math.hypot(x - WASTES_ARRIVAL.x, z - WASTES_ARRIVAL.z));
  h *= smooth(FORTRESS.half + 2, FORTRESS.half + 12, Math.hypot(x - FORTRESS.x, z - FORTRESS.z));
  h += smooth(HALF - 14, HALF - 2, Math.max(Math.abs(x), Math.abs(z))) * 26;
  return h;
}

export const WASTES_CAMPS: readonly MonsterCamp[] = [
  { id: "stenvejen", x: -52, z: -44, radius: 7, monsters: ["skeleton_knight", "skeleton_knight", "skeleton_marksman"] },
  { id: "sortmose", x: -30, z: -76, radius: 8, monsters: ["skeleton_knight", "skeleton_necromancer", "skeleton_necromancer", "skeleton_marksman"] },
  { id: "askevej", x: -50, z: 30, radius: 8, monsters: ["skeleton_knight", "skeleton_knight", "skeleton_marksman"] },
  { id: "knoglebakken", x: 0, z: 70, radius: 9, monsters: ["skeleton_brute", "skeleton_brute", "skeleton_marksman", "skeleton_necromancer"] },
  { id: "rastepladsen", x: 10, z: -35, radius: 9, monsters: ["skeleton_knight", "skeleton_knight", "skeleton_necromancer", "skeleton_marksman", "skeleton_brute"] },
  { id: "gravfeltet", x: 48, z: -72, radius: 9, monsters: ["skeleton_brute", "skeleton_brute", "skeleton_necromancer", "skeleton_necromancer"] },
  { id: "borgporten", x: 54, z: 30, radius: 5, monsters: ["skeleton_knight", "skeleton_knight", "skeleton_brute"] },
  // Borggården: selve fyrsten og hans livvagt.
  { id: "borggaard", x: 81, z: 30, radius: 6, monsters: ["skeleton_warlord", "skeleton_brute", "skeleton_necromancer", "skeleton_necromancer"] },
];

type Gap = readonly [number, number];

function wallH(props: Prop[], x1: number, x2: number, z: number, gaps: readonly Gap[], h = 4.5) {
  const t = 1.2;
  let cursor = x1;
  for (const [g0, g1] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (g0 > cursor) props.push({ kind: "block", x: (cursor + g0) / 2, y: wastesHeight((cursor + g0) / 2, z), z, rotY: 0, sx: g0 - cursor, sy: h, sz: t });
    props.push({ kind: "block", x: (g0 + g1) / 2, y: 4 + wastesHeight((g0 + g1) / 2, z), z, rotY: 0, sx: g1 - g0, sy: h - 4 + 0.6, sz: t });
    cursor = g1;
  }
  if (x2 > cursor) props.push({ kind: "block", x: (cursor + x2) / 2, y: wastesHeight((cursor + x2) / 2, z), z, rotY: 0, sx: x2 - cursor, sy: h, sz: t });
}

function wallV(props: Prop[], x: number, z1: number, z2: number, gaps: readonly Gap[], h = 4.5) {
  const t = 1.2;
  let cursor = z1;
  for (const [g0, g1] of [...gaps].sort((a, b) => a[0] - b[0])) {
    if (g0 > cursor) props.push({ kind: "block", x, y: wastesHeight(x, (cursor + g0) / 2), z: (cursor + g0) / 2, rotY: 0, sx: t, sy: h, sz: g0 - cursor });
    props.push({ kind: "block", x, y: 4 + wastesHeight(x, (g0 + g1) / 2), z: (g0 + g1) / 2, rotY: 0, sx: t, sy: h - 4 + 0.6, sz: g1 - g0 });
    cursor = g1;
  }
  if (z2 > cursor) props.push({ kind: "block", x, y: wastesHeight(x, (cursor + z2) / 2), z: (cursor + z2) / 2, rotY: 0, sx: t, sy: h, sz: z2 - cursor });
}

export function generateWastesLayout(): Prop[] {
  const rng = createRng(31337);
  const props: Prop[] = [];

  // Borgen: gård med indgang mod vest og en bagport mod nord.
  const f = FORTRESS;
  wallH(props, f.x - f.half, f.x + f.half, f.z - f.half, []);
  wallH(props, f.x - f.half, f.x + f.half, f.z + f.half, [[f.x - 3, f.x + 3]]);
  wallV(props, f.x - f.half, f.z - f.half, f.z + f.half, [[f.z - 4, f.z + 4]]);
  wallV(props, f.x + f.half, f.z - f.half, f.z + f.half, []);
  for (const [dx, dz] of [[-6, -6], [6, -6], [6, 6], [-6, 6]] as const) {
    props.push({ kind: "block", x: f.x + dx, y: wastesHeight(f.x + dx, f.z + dz), z: f.z + dz, rotY: 0, sx: 1.4, sy: 5.5, sz: 1.4 });
  }
  props.push(
    { kind: "torch", x: f.x - f.half - 1, y: 0, z: f.z - 5, rotY: 0, lit: true },
    { kind: "torch", x: f.x - f.half - 1, y: 0, z: f.z + 5, rotY: 0, lit: true },
    { kind: "torch", x: f.x - 4, y: 0, z: f.z + f.half + 1, rotY: 0, lit: false },
    { kind: "torch", x: f.x + 4, y: 0, z: f.z + f.half + 1, rotY: 0, lit: false },
  );

  // Hedevogternes lejr: telte, bål og stakitter omkring en lille plads.
  const hc = HEDGE_CAMP;
  for (const [dx, dz, rot] of [[-9, 4, 0.4], [-8, -5, -0.3], [9, 5, -0.5]] as const) {
    const x = hc.x + dx;
    const z = hc.z + dz;
    props.push({ kind: "block", x, y: wastesHeight(x, z), z, rotY: rot, sx: 4, sy: 2.6, sz: 3.2 });
  }
  props.push({ kind: "torch", x: hc.x, y: wastesHeight(hc.x, hc.z), z: hc.z, rotY: 0, lit: true });
  for (const [dx, dz] of [[-4, 2], [4, 2], [-4, -3], [4, -3]] as const) {
    props.push({ kind: "torch", x: hc.x + dx, y: wastesHeight(hc.x + dx, hc.z + dz), z: hc.z + dz, rotY: 0, lit: true });
  }
  for (let i = -5; i <= 5; i++) {
    const x = hc.x + i * 1.9;
    const z = hc.z + 12;
    props.push({ kind: "block", x, y: wastesHeight(x, z), z, rotY: 0, sx: 0.3, sy: 1.6, sz: 0.3 });
  }

  // Ruiner ved lejrene: nedfaldne søjler og et stykke mur.
  for (const camp of WASTES_CAMPS.filter((c) => c.id !== "borggaard")) {
    for (let i = 0; i < 4; i++) {
      const a = rng() * Math.PI * 2;
      const r = camp.radius + 3 + rng() * 4;
      const x = camp.x + Math.cos(a) * r;
      const z = camp.z + Math.sin(a) * r;
      props.push({ kind: "block", x, y: wastesHeight(x, z), z, rotY: rng() * Math.PI, sx: 0.9, sy: 2.5 + rng() * 2.5, sz: 0.9 });
    }
    const wx = camp.x - camp.radius - 4;
    wallH(props, wx - 5, wx + 5, camp.z - camp.radius - 5, [], 2.4);
    props.push({ kind: "torch", x: camp.x, y: wastesHeight(camp.x, camp.z), z: camp.z, rotY: 0, lit: false });
  }

  // Sten og døde træer spredt over heden (ikke ved ankomsten, lejrene eller borgen).
  const near = (x: number, z: number) =>
    Math.hypot(x - HEDGE_CAMP.x, z - HEDGE_CAMP.z) < 18 ||
    WASTES_CAMPS.some((c) => Math.hypot(x - c.x, z - c.z) < c.radius + 2) ||
    (Math.abs(x - f.x) < f.half + 4 && Math.abs(z - f.z) < f.half + 4);
  const limit = HALF - 16;
  let placed = 0;
  for (let attempts = 0; placed < 330 && attempts < 4000; attempts++) {
    const x = (rng() * 2 - 1) * limit;
    const z = (rng() * 2 - 1) * limit;
    if (near(x, z)) continue;
    const y = wastesHeight(x, z);
    if (rng() < 0.55) props.push({ kind: "tree", x, y, z, rotY: rng() * Math.PI * 2, scale: 0.7 + rng() * 0.8 });
    else props.push({ kind: "rock", x, y, z, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 1.6 });
    placed++;
  }
  return props;
}

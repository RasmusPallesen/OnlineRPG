import { createRng } from "./random";
import { SPAWN_FLAT_RADIUS, WORLD_SIZE, terrainHeight } from "./terrain";

export type Prop =
  | { kind: "tree"; x: number; y: number; z: number; rotY: number; scale: number }
  | { kind: "rock"; x: number; y: number; z: number; rotY: number; scale: number }
  /** Kasse (mur, trappetrin, platform). Størrelser er fulde mål i meter; y er bunden. */
  | { kind: "block"; x: number; y: number; z: number; rotY: number; sx: number; sy: number; sz: number };

/** Stammens radius ved skala 1 (kollision og grafik). */
export const TREE_TRUNK_RADIUS = 0.3;
export const TREE_TRUNK_HEIGHT = 2;
export const ROCK_RADIUS = 0.8;

/** Sten er delvist begravet: centrum ligger lidt over terrænet. */
export function rockCenterY(prop: { y: number; scale: number }): number {
  return prop.y + ROCK_RADIUS * prop.scale * 0.35;
}

function block(x: number, z: number, sx: number, sy: number, sz: number, rotY = 0, y?: number): Prop {
  return { kind: "block", x, y: y ?? terrainHeight(x, z), z, rotY, sx, sy, sz };
}

/** En lille ruin nord for spawn: mure til kamerakollision og en trappe op på en platform. */
function ruins(): Prop[] {
  const cx = 10;
  const cz = -12;
  const base = terrainHeight(cx, cz);
  const props: Prop[] = [
    block(cx, cz - 4, 10, 3.2, 0.8, 0, base - 0.2),
    block(cx - 5, cz, 0.8, 2.6, 8, 0, base - 0.2),
    block(cx + 5, cz + 1, 0.8, 1.6, 6, 0, base - 0.2),
    // Platform og trappe (trin på 0,3 m kan gås op ad uden at hoppe).
    block(cx + 1.5, cz - 1.5, 4, 1.5, 4, 0, base - 0.3),
  ];
  for (let i = 0; i < 4; i++) {
    const height = 0.3 * (i + 1);
    props.push(block(cx + 1.5, cz + 1.25 + (3 - i) * 0.7, 2, height, 0.7, 0, base - 0.3 + 0.0));
  }
  // Fritstående søjler.
  for (const [px, pz] of [[-13, -8], [-16, -1], [-9, -15]] as const) {
    props.push(block(px, pz, 0.9, 4, 0.9, 0.3));
  }
  return props;
}

/** Genererer zonens faste rekvisitter deterministisk. */
export function generateLayout(): Prop[] {
  const rng = createRng(4242);
  const props: Prop[] = ruins();
  const limit = WORLD_SIZE / 2 - 20;

  const blocked = (x: number, z: number) =>
    Math.hypot(x, z) < SPAWN_FLAT_RADIUS * 1.1 || (Math.abs(x - 10) < 9 && Math.abs(z + 12) < 9);

  let attempts = 0;
  let placed = 0;
  while (placed < 260 && attempts < 5000) {
    attempts++;
    const x = (rng() * 2 - 1) * limit;
    const z = (rng() * 2 - 1) * limit;
    if (blocked(x, z)) continue;
    const y = terrainHeight(x, z);
    const isTree = rng() < 0.8;
    if (isTree) {
      props.push({ kind: "tree", x, y, z, rotY: rng() * Math.PI * 2, scale: 0.8 + rng() * 0.7 });
    } else {
      props.push({ kind: "rock", x, y, z, rotY: rng() * Math.PI * 2, scale: 0.6 + rng() * 1.2 });
    }
    placed++;
  }
  return props;
}

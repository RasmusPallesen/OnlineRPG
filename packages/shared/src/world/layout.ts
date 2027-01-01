import { createRng, hash2 } from "./random";
import { RUINS_CENTER, WORLD_SIZE, terrainHeight } from "./terrain";
import { VILLAGE, VILLAGE_FLAT_RADIUS, type VillageModel } from "./village";

/** Flammens plads i hængelygten, set fra lygtepælens fod: midt i lygtens bur (`Lantern_Wall` i byggesættet). */
export const LANTERN_FLAME = { y: 1.6, z: 0.915 } as const;

export type Prop =
  | { kind: "tree"; x: number; y: number; z: number; rotY: number; scale: number; /** Træart (dalen); ellers vælger klienten efter stedet. */ species?: string; /** Et meget gammelt træ: højere og med en tykkere stamme (se {@link trunkRadius}). */ old?: true }
  | { kind: "rock"; x: number; y: number; z: number; rotY: number; scale: number }
  /** Kasse (mur, trappetrin, platform). Størrelser er fulde mål i meter; y er bunden. */
  | {
      kind: "block";
      x: number;
      y: number;
      z: number;
      rotY: number;
      sx: number;
      sy: number;
      sz: number;
      /** Hvad blokken forestiller (kun udseende), fx "niche" eller "sarcophagus"; se fx crypt.ts. */
      part?: string;
    }
  /** En model fra landsbyen (se village.ts). */
  | { kind: "village"; model: VillageModel; x: number; y: number; z: number; rotY: number }
  /**
   * Fakkel/ildfad (ingen kollision). `lit`: kaster også lys (der er et loft på, hvor mange lys scenen kan have).
   * `mount: "wall"`: en fakkel i et jernophæng på en mur. (x, z) ligger på murens flade, y er gulvet, og
   * `rotY` vender ud fra muren (lokal +z); flammen sidder i WALL_TORCH.flame.
   * `mount: "indoor"`: et lys inde i et hus, som brænder dag og nat; `y` er selve flammen, og resten tegnes med huset.
   * `mount: "shrine"`: kun flammen; resten er i modellen (dødslygten ved klosteret).
   */
  | { kind: "torch"; x: number; y: number; z: number; rotY: number; lit: boolean; mount?: "wall" | "shrine" | "fire" | "indoor" };

/**
 * Vægfaklen (Blender-modellen og spillets flamme skal være enige): ophænget sidder
 * `bracket` m over gulvet, og flammen (fakkelhovedets top) sidder i `flame`
 * i faklens koordinater (y op, z ud fra muren).
 */
export const WALL_TORCH = { bracket: 2.1, flame: { x: 0, y: 2.62, z: 0.42 } } as const;

/** Stammens radius ved skala 1 (kollision og grafik). */
export const TREE_TRUNK_RADIUS = 0.3;
export const TREE_TRUNK_HEIGHT = 2;
/** Så meget tykkere er et gammelt træs stamme end et almindeligt træs ved samme skala; passer til OLD_TREE_SHAPES i klienten. */
export const OLD_GIRTH: Readonly<Record<string, number>> = { oak: 1.6, birch: 0.95, spruce: 1, beech: 1.35, willow: 1.45, pine: 1.05, snag: 1.3 };
type TreeProp = Extract<Prop, { kind: "tree" }>;
/** Stammens radius (m): den samme for kollision, stifinding, jordens dække og det, man ser. */
export const trunkRadius = (p: TreeProp): number => TREE_TRUNK_RADIUS * p.scale * (p.old ? OLD_GIRTH[p.species ?? treeSpecies(p)]! : 1);

/** Lindevangs træarter: graner i højderne; ellers samles eg og birk i lunde med få indblandede træer af de andre arter. */
export function treeSpecies(p: { x: number; y: number; z: number }): "oak" | "birch" | "spruce" {
  const stray = hash2(Math.round(p.x * 10), Math.round(p.z * 10), 77);
  const grove = Math.sin(p.x * 0.05 + 1.3) + Math.sin(p.z * 0.043 + 0.4) + (stray - 0.5) * 1.6;
  if (p.y + (stray - 0.5) * 3 > 7 || grove < -0.9) return "spruce";
  return grove > 0.45 ? "birch" : "oak";
}
export const ROCK_RADIUS = 0.8;

/** Sten er delvist begravet: centrum ligger lidt over terrænet. */
export function rockCenterY(prop: { y: number; scale: number }): number {
  return prop.y + ROCK_RADIUS * prop.scale * 0.35;
}

function block(x: number, z: number, sx: number, sy: number, sz: number, rotY = 0, y?: number): Prop {
  return { kind: "block", x, y: y ?? terrainHeight(x, z), z, rotY, sx, sy, sz };
}

/** En lille ruin sydvest for landsbyen: mure og en trappe op på en platform. */
function ruins(): Prop[] {
  const cx = RUINS_CENTER.x;
  const cz = RUINS_CENTER.z;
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
  for (const [px, pz] of [[-7, 5], [-9, -3], [7, -6]] as const) {
    props.push(block(cx + px, cz + pz, 0.9, 4, 0.9, 0.3));
  }
  return props;
}

/** Genererer zonens faste rekvisitter deterministisk. */
export function generateLayout(): Prop[] {
  const rng = createRng(4242);
  const props: Prop[] = [
    ...ruins(),
    ...VILLAGE.map((p): Prop => ({ kind: "village", ...p, y: terrainHeight(p.x, p.z) })),
  ];
  const limit = WORLD_SIZE / 2 - 20;

  const blocked = (x: number, z: number) =>
    Math.hypot(x, z) < VILLAGE_FLAT_RADIUS + 3 ||
    (Math.abs(x - RUINS_CENTER.x) < 10 && Math.abs(z - RUINS_CENTER.z) < 10);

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
      const rotY = rng() * Math.PI * 2;
      const size = rng();
      // De gamle træer står et stykke fra landsbyen, spredt og i enkelte klynger.
      const old = Math.hypot(x, z) > VILLAGE_FLAT_RADIUS + 25 && hash2(Math.round(x * 10), Math.round(z * 10), 78) < (Math.sin(x * 0.031 + 2) + Math.sin(z * 0.037) > 1.1 ? 0.35 : 0.05);
      if (old) props.push({ kind: "tree", x, y, z, rotY, scale: 1.8 + size * 0.6, old });
      else props.push({ kind: "tree", x, y, z, rotY, scale: 0.6 + size * 0.95 });
    } else {
      props.push({ kind: "rock", x, y, z, rotY: rng() * Math.PI * 2, scale: 0.6 + rng() * 1.2 });
    }
    placed++;
  }
  props.push(...startTorches());
  return props;
}

/**
 * Fakler i startzonen: lygter om landsbyens plads og ved husene (de brænder
 * hele natten og lyser om natten), ved åbningen i hegnet og ved passene til
 * krypten og Askeheden, så man kan finde dem i mørket. Placeres sidst, så
 * træernes og stenenes tilfældige placering ikke flytter sig.
 */
function startTorches(): Prop[] {
  const spots: Array<[number, number, boolean]> = [
    // Pladsen og husene.
    [-9, -4, true], [-9, 4, true], [8, 2, true], [7, 12, true], [-1, -14, true], [4, -14, true],
    [-8, 14, true], [2, 16, true], [-15, 8, true], [13, -12, true], [22, 6, false], [-3, 30.5, true], [3, 30.5, true],
    // Ruinerne og kryptporten.
    [-31, -33, true], [-37, -33, true], [-31, -45, false], [-38, -48, false],
    // Askehedens pas.
    [63, 48, true], [69, 48, true],
  ];
  return spots.map(([x, z, lit]): Prop => ({ kind: "torch", x, y: terrainHeight(x, z), z, rotY: 0, lit }));
}

import type { MonsterCamp } from "./spawns";
import type { Prop } from "./layout";
import { WALL_HEIGHT, WALL_THICK, cryptBlocks, mountOnWalls } from "./cryptBlocks";

/**
 * Krypten under klosteret (afsnit 6.189): en lille zone til niveau 10-15, hvor man går fra rum til rum mod kongen.
 * Trappen i klosterets søndre korsarm fører ned til forkammeret, og hvert rum giver nøglen til det næste (doors.ts).
 * Stenkredsen er knudepunktet: herfra går man mod vest efter kongens navn (AL og DE) og siden mod nord gennem de to
 * navnedøre. Nøglerne er ens egne og bliver på nøgleringen, så vejen tilbage efter et dødsfald er kort.
 *
 * Koordinater: x mod vest, z mod nord (øst er -x). Blokkenes `part` siger, hvad de forestiller (Blender-modellen
 * bygges af scripts/blender/build_crypt.py ud fra dem); kollisionen er kun kasserne.
 *
 *   1 Forkammeret ......... x -10..10,  z -94..-68  (ankomst og genopstandelse; gulv 0)
 *   2 Stenkredsen ......... x -16..16,  z -56..-32  (knudepunktet; gulv -4)
 *   3 Nischegangene ....... x 16..60,   z -48..-20  (gange rundt om to klipper, med seks navnetavler)
 *   4 Benhuset ............ x 60..84,   z -56..-34  (Benskriveren: AL)
 *   5 Bodskælderen ........ x 24..72,   z -20..8    (celler og Kældermesterens stue: DE)
 *   6 Kulen ............... x -22..22,  z -18..22   (gangbro om en 5 m dyb grube; ned ad rampen i nordvest)
 *   7 Skriverens kapel .... x -58..-32, z -10..16   (Den sidste skriver: MAR; gulv -9 herfra)
 *   8 Sarkofaghallen ...... x -63..-27, z 26..62    (Kongens hird)
 *   9 Kongens gravhøj ..... x -15..21,  z 28..62    (Kongen uden navn, revnen og trappen op)
 */
export const CATACOMBS_SIZE = 200;
/** Gulvene: forkammeret, de øvre rum og alt fra Kulens bund. */
export const CATACOMBS_LEVELS = { entrance: 0, main: -4, deep: -9 } as const;
const L = CATACOMBS_LEVELS;

/** Rampen fra forkammeret ned til Stenkredsen. */
export const CATACOMBS_DESCENT = { x0: -5, x1: 5, z0: -68, z1: -56 } as const;
/** Gruben i Kulen: rampen løber langs vestsiden (x fra `rampX0`) fra kanten i nord ned mod syd. */
export const CATACOMBS_PIT = { x0: -13, x1: 13, z0: -11, z1: 17, rampX0: 7, rampTop: 17, rampBottom: -3 } as const;
/** Gangenes mure er lavere end rummenes. */
const LOW = 5;
/**
 * Lofterne: pladen ligger i højden, hvor hvælvet begynder, og holder kameraet under det. Selve hvælvet (1,5-3 m højere)
 * er kun i modellen.
 */
const CEILINGS: ReadonlyArray<readonly [x0: number, z0: number, x1: number, z1: number, y: number]> = [
  [-10, -94, 10, -68, L.entrance + WALL_HEIGHT],
  [-5, -68, 5, -56, L.entrance + 4.6],
  [-16, -56, 16, -32, L.main + WALL_HEIGHT],
  [16, -48, 60, -42, L.main + LOW], [24, -42, 30, -20, L.main + LOW], [39, -42, 45, -26, L.main + LOW], [54, -42, 60, -20, L.main + LOW], [30, -26, 54, -20, L.main + LOW],
  [60, -56, 84, -34, L.main + WALL_HEIGHT],
  [24, -20, 72, 8, L.main + WALL_HEIGHT],
  [-4, -32, 4, -18, L.main + LOW],
  [-22, -18, 22, 22, L.main + WALL_HEIGHT],
  [-32, 0, -22, 6, L.deep + LOW],
  [-58, -10, -32, 16, L.deep + WALL_HEIGHT],
  [-48, 16, -42, 26, L.deep + LOW],
  [-63, 26, -27, 62, L.deep + WALL_HEIGHT],
  [-27, 41, -15, 47, L.deep + LOW],
  [-15, 28, 21, 62, L.deep + WALL_HEIGHT],
];
/** Her er hvælvet styrtet ned: dyngen på gulvet spærrer, og modellen har hullet lige over den. */
const RUBBLE: ReadonlyArray<readonly [x: number, z: number, size: number]> = [
  [-6.5, -84, 2.2], [-10.5, -44.5, 2.6], [56.6, -38.6, 1.8], [66, -45.5, 1.6], [29, -16, 2.4], [-17.5, 15.5, 3], [-9.5, 3, 2], [-36, 0, 2], [-32.5, 46.5, 2.8], [-57.5, 40, 2], [-9, 45.5, 2.4],
];
/** Åbningerne, dørene sidder i. */
export const CATACOMBS_DOORWAY = 3.6;

const ramp = (t: number) => Math.min(Math.max(t, 0), 1);

/** Gulvhøjden (højdefeltet; 2 m mellem punkterne). */
export function catacombsHeight(x: number, z: number): number {
  // Revnen i gulvet bag kongens trone.
  if (x > 17 && x < 19 && z > 43 && z < 47) return L.deep - 1.5;
  if (x < -23 || z > 23) return L.deep;
  const p = CATACOMBS_PIT;
  if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) {
    return x < p.rampX0 ? L.deep : L.main + (L.deep - L.main) * ramp((p.rampTop - z) / (p.rampTop - p.rampBottom));
  }
  // Renden fra grubens bund ud gennem østvæggen til kapellet.
  if (x <= p.x0 && z > -1 && z < 7) return L.deep;
  const d = CATACOMBS_DESCENT;
  if (z <= d.z0) return L.entrance;
  if (z < d.z1) return L.entrance + (L.main - L.entrance) * ramp((z - d.z0) / (d.z1 - d.z0));
  return L.main;
}

const upper = cryptBlocks(L.main);
const deep = cryptBlocks(L.deep);
/** Åbningen til en dør med midten i `at`. */
const doorway = (at: number): [number, number] => [at - CATACOMBS_DOORWAY / 2, at + CATACOMBS_DOORWAY / 2];

/** Navnetavlerne i Nischegangene: x, z og murens retning. */
export const NAME_PLAQUES = [
  { x: 27, z: -47.2, rotY: 0 },
  { x: 50, z: -47.2, rotY: 0 },
  { x: 59.2, z: -28, rotY: Math.PI / 2 },
  { x: 24.8, z: -34, rotY: Math.PI / 2 },
  { x: 33, z: -20.8, rotY: 0 },
  { x: 53, z: -20.8, rotY: 0 },
] as const;

/** Kryptens faste rekvisitter. */
export function generateCatacombsLayout(): Prop[] {
  const props: Prop[] = [];
  const niche = { part: "niche", h: LOW };
  const bones = { part: "bones" };
  const H = WALL_HEIGHT;

  // --- 1 Forkammeret: ankomsten i syd, munkenes læsepult foran døren i nord. ---
  {
    const y = L.entrance;
    const { room, box, torch } = upper;
    props.push(...room(-10, -94, 10, -68, { n: [doorway(0)] }, { y }));
    for (const z of [-88, -80, -72]) props.push(upper.pillar(-7.6, z, 1.2, H, y), upper.pillar(7.6, z, 1.2, H, y));
    props.push(box("desk", 3.6, -71.5, 1.5, 1.25, 0.8, { y }));
    for (const x of [-4.5, 4.5]) props.push(box("bench", x, -81, 3.6, 0.5, 0.6, { y }), box("bench", x, -78, 3.6, 0.5, 0.6, { y }));
    props.push(torch(-8, -91, true, y), torch(8, -91, true, y), torch(-4, -69.5, true, y), torch(8, -76, false, y));
  }

  // Trappen ned: murene går fra bunden og op til forkammerets loft.
  const d = CATACOMBS_DESCENT;
  props.push(...upper.wall(d.x0, d.z0, d.x0, d.z1, [], { h: H + 4 }), ...upper.wall(d.x1, d.z0, d.x1, d.z1, [], { h: H + 4 }));
  // Muren over buen ned til Stenkredsen: trappens loft er højere end hallens.
  props.push(upper.box("lintel", 0, d.z1, 10, 2.8, 1.2, { y: L.main + H }));
  props.push(upper.torch(-3.8, -61, true), upper.torch(3.8, -58, false));

  // --- 2 Stenkredsen: otte stående sten. Mod vest Nischegangene, mod nord den første navnedør. ---
  props.push(...upper.room(-16, -56, 16, -32, { s: [[-4.4, 4.4]], w: [], n: [doorway(0)], e: [doorway(-45)] }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    props.push(upper.box("standing_stone", Math.sin(a) * 9, -44 + Math.cos(a) * 7.5, 1.1, 3.6, 1.5, { rotY: a }));
  }
  props.push(upper.box("altar_stone", 0, -44, 2.4, 0.8, 1.4));
  props.push(upper.torch(-14, -34, true), upper.torch(14, -34, true), upper.torch(-14, -54, true), upper.torch(14, -54, false), upper.torch(-3, -33.5, true));

  // --- 3 Nischegangene: 6 m brede gange rundt om to klipper. ---
  props.push(...upper.wall(16, -48, 60, -48, [], niche));
  props.push(...upper.wall(16, -42, 24, -42, [], niche), ...upper.wall(24, -42, 24, -20, [], niche));
  for (const [x0, x1] of [[30, 39], [45, 54]] as const) props.push(...upper.room(x0, -42, x1, -26, {}, niche));
  // Muren mod Bodskælderen (døren midt for tværgangen) og muren mod Benhuset.
  props.push(...upper.wall(24, -20, 72, -20, [doorway(42)], niche));
  props.push(...upper.wall(60, -56, 60, -34, [doorway(-45)], bones), ...upper.wall(60, -34, 60, -20, [], niche));
  for (const p of NAME_PLAQUES) props.push(upper.box("plaque", p.x, p.z, 1.5, 1.9, 0.3, { rotY: p.rotY }));
  props.push(upper.torch(20, -47, true), upper.torch(42, -47, true), upper.torch(57, -47, false), upper.torch(42, -34, false), upper.torch(27, -41.5, false), upper.torch(25, -23, true), upper.torch(59, -23, true), upper.torch(44.5, -21, true));

  // --- 4 Benhuset: væggene er stablede knogler; Benskriveren sidder ved pulten i vest. ---
  props.push(...upper.wall(60, -56, 84, -56, [], bones), ...upper.wall(60, -34, 84, -34, [], bones), ...upper.wall(84, -56, 84, -34, [], bones));
  props.push(...upper.dais(77, -50, 82, -40, 0.9, "w"), upper.box("desk", 78.2, -45, 0.8, 1.25, 2.2, { y: L.main + 0.9 }));
  for (const [x, z, s] of [[65, -53, 2.6], [65, -37, 2.6], [81, -53.5, 2.2], [81, -36.5, 2.2], [72, -36.5, 1.8], [72, -53.5, 1.8]] as const) props.push(upper.box("bone_pile", x, z, s, s * 0.5, s));
  for (const z of [-49, -41]) props.push(upper.pillar(70, z, 1.3, H));
  props.push(upper.torch(62, -54, true), upper.torch(62, -36, true), upper.torch(82, -51.5, true), upper.torch(82, -38.5, true));

  // --- 5 Bodskælderen: fire celler mod nord (to står åbne) og Kældermesterens stue i vest. ---
  props.push(...upper.wall(24, 8, 72, 8), ...upper.wall(24, -20, 24, 8), ...upper.wall(72, -20, 72, 8));
  props.push(...upper.wall(57, -20, 57, 8, [[-13, -7]]));
  props.push(...upper.wall(24, 0, 57, 0, [28, 36, 44, 52].map((x): [number, number] => [x - 2.4, x + 2.4])));
  for (const x of [32, 40, 48]) props.push(...upper.wall(x, 0, x, 8));
  for (const x of [36, 52]) props.push(upper.box("bars", x, 0, 4.8, 4, 0.2));
  props.push(upper.box("bone_pile", 30, 5.8, 1.6, 0.6, 1.6), upper.box("bone_pile", 46, 5.8, 1.6, 0.6, 1.6), upper.box("bench", 52, 6.6, 3, 0.5, 0.7));
  for (const x of [32, 50]) props.push(upper.pillar(x, -10, 1.3, H));
  props.push(...upper.dais(66, -8, 71, 2, 0.9, "w"), upper.box("desk", 68.5, 0.6, 2.2, 1.25, 0.8, { y: L.main + 0.9 }));
  props.push(upper.box("shelf", 62, 7, 4, 3, 0.8), upper.box("shelf", 67, 7, 4, 3, 0.8), upper.box("bars", 64.5, -18, 0.2, 4, 2.8), upper.box("bars", 68.5, -16.6, 8 - 1.4, 4, 0.2));
  props.push(upper.torch(26, -18, true), upper.torch(40, -1, true), upper.torch(55, -18, true), upper.torch(55, -1, false), upper.torch(59, -2, true), upper.torch(70.5, -11, true), upper.torch(70, 5, false));

  // --- Gangen nordpå fra Stenkredsen: to navnedøre efter hinanden (AL og DE). ---
  props.push(...upper.wall(-4, -32, -4, -18, [], niche), ...upper.wall(4, -32, 4, -18, [], niche));
  props.push(upper.torch(-3, -25, true));

  // --- 6 Kulen: gangbroen om gruben, rampen i nordvest og renden ud mod kapellet. ---
  const p = CATACOMBS_PIT;
  props.push(...upper.wall(-22, 22, 22, 22), ...upper.wall(-22, -18, 22, -18, [doorway(0)]), ...upper.wall(22, -18, 22, 22));
  // Østvæggen går ned til bunden, så døren til kapellet kan sidde nede i renden.
  props.push(...deep.wall(-22, -18, -22, 22, [doorway(3)], { h: H + 5 }));
  props.push(upper.box("parapet", -6, p.z0 - 0.4, 14, 1, 0.6), upper.box("parapet", 9, p.z0 - 0.4, 8, 1, 0.6));
  props.push(upper.box("parapet", p.x1 + 0.4, 0, 0.6, 1, 22));
  props.push(upper.box("parapet", -3, p.z1 + 0.4, 20, 1, 0.6));
  props.push(upper.box("parapet", p.x0 - 0.4, -6.4, 0.6, 1, 8.4), upper.box("parapet", p.x0 - 0.4, 12.6, 0.6, 1, 8.4));
  props.push(upper.box("parapet", -17.4, -2.5, 8, 1, 0.6), upper.box("parapet", -17.4, 8.5, 8, 1, 0.6));
  props.push(deep.pillar(-7, -6, 1.4, 11), deep.pillar(-7, 12, 1.4, 11), deep.pillar(3, 12, 1.4, 11), deep.pillar(3, -6, 1.4, 11));
  props.push(deep.box("altar_stone", -2, 3, 2.6, 0.8, 1.6), deep.box("bone_pile", 1, 14.5, 2, 1, 2), deep.box("bone_pile", -10, -8.5, 1.8, 0.9, 1.8));
  props.push(upper.torch(20, -16, true), upper.torch(20, 20, true), upper.torch(-20, 20, true), upper.torch(-20, -16, true), deep.torch(-10, 9.5, true), deep.torch(4.5, 3, true));

  // --- 7 Skriverens kapel: pulte i rækker, reoler langs væggene og alteret i øst. ---
  props.push(...deep.wall(-32, 0, -22, 0, [], { h: LOW }), ...deep.wall(-32, 6, -22, 6, [], { h: LOW }));
  props.push(...deep.room(-58, -10, -32, 16, { w: [], e: [[0.6, 5.4]], n: [doorway(-45)] }));
  props.push(...deep.dais(-57, -2, -52, 8, 0.9, "e"), deep.box("altar", -55, 3, 1.4, 1.2, 3, { y: L.deep + 0.9 }));
  for (const [x, z] of [[-50, -5], [-38, -5], [-50, 11], [-38, 11]] as const) props.push(deep.pillar(x, z, 1.2, H));
  for (const x of [-47, -42.5]) for (const z of [-3, 9]) props.push(deep.box("desk", x, z, 0.8, 1.25, 1.5));
  for (const x of [-52, -46, -40]) props.push(deep.box("shelf", x, -9, 4, 3, 0.8));
  props.push(deep.box("shelf", -53, 15, 4, 3, 0.8), deep.box("shelf", -37, 15, 4, 3, 0.8));
  props.push(deep.torch(-34, -7.5, true), deep.torch(-34, 13, true), deep.torch(-56, -6, true), deep.torch(-56, 12, true), deep.torch(-48.5, 14.5, true), deep.torch(-27, 5, true));
  props.push(...deep.wall(-48, 16, -48, 26, [], niche), ...deep.wall(-42, 16, -42, 26, [], niche), deep.torch(-43, 21, true));

  // --- 8 Sarkofaghallen: to rækker søjler, hirden i kisterne langs væggene og den store kiste i nord. ---
  props.push(...deep.room(-63, 26, -27, 62, { s: [[-47.4, -42.6]], w: [], e: [doorway(44)] }));
  for (const z of [32, 39, 49, 56]) props.push(deep.pillar(-53, z, 1.6, 6), deep.pillar(-37, z, 1.6, 6));
  for (const z of [30, 37, 51, 58]) props.push(deep.sarcophagus(-60, z), deep.sarcophagus(-30, z));
  props.push(...deep.dais(-51, 55, -39, 60, 0.9, "s"), deep.box("sarcophagus_great", -45, 58, 3.4, 1.4, 1.8, { y: L.deep + 0.9 }));
  props.push(deep.torch(-61, 33.5, true), deep.torch(-61, 44, true), deep.torch(-61, 54.5, true), deep.torch(-29, 33.5, true), deep.torch(-29, 54.5, true), deep.torch(-52, 60.5, true), deep.torch(-38, 60.5, true), deep.torch(-54, 27.5, false), deep.torch(-36, 27.5, false));
  props.push(...deep.wall(-27, 41, -15, 41, [], niche), ...deep.wall(-27, 47, -15, 47, [], niche), deep.torch(-21, 46, true));

  // --- 9 Kongens gravhøj: ottekantet sal, tronen i vest, tre navnesten og revnen bag tronen. ---
  props.push(...deep.room(-15, 28, 21, 62, { w: [[41.6, 46.4]] }));
  for (const [x, z, r] of [[-11, 58, Math.PI / 4], [17, 58, -Math.PI / 4], [-11, 32, -Math.PI / 4], [17, 32, Math.PI / 4]] as const) {
    props.push(deep.box("wall", x, z, 10, H, 1.2, { rotY: r }));
  }
  props.push(...deep.dais(10, 40, 16, 50, 1.2, "w"), deep.box("bier", 14.2, 45, 2, 0.9, 3, { y: L.deep + 1.2 }));
  for (const [x, z] of [[-4, 36], [7, 34], [-4, 54], [7, 56]] as const) props.push(deep.box("standing_stone", x, z, 1.5, 3.8, 1.2));
  for (const z of [37, 45, 53]) props.push(deep.box("plaque", -6, z, 1.6, 1.2, 0.6, { rotY: Math.PI / 2 }));
  props.push(deep.torch(-13, 39, true), deep.torch(-13, 51, true), deep.torch(1, 29.5, true), deep.torch(1, 60.5, true), deep.torch(19.5, 38, true), deep.torch(19.5, 53, true));

  for (const [x, z, size] of RUBBLE) props.push(upper.box("rubble", x, z, size, size * 0.3, size * 0.85, { y: catacombsHeight(x, z), rotY: x * 1.7 }));
  for (const [x0, z0, x1, z1, y] of CEILINGS) {
    props.push(upper.box("ceiling", (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0 + WALL_THICK, 0.4, z1 - z0 + WALL_THICK, { y }));
  }
  return mountOnWalls(props, catacombsHeight);
}

const many = <T,>(kind: T, n: number) => Array<T>(n).fill(kind);

/** Spawnpunkterne, rum for rum (niveau 10-15). Nøglerne til dørene ligger i byttet (items/loot.ts). */
export const CATACOMBS_CAMPS: readonly MonsterCamp[] = [
  // 1 Forkammeret (10).
  { id: "forkammer", x: -0.8, z: -74.4, radius: 2, monsters: many("silent_brother", 3) },
  // 2 Stenkredsen (10): de lyttende ligger skjult og rejser sig to og to.
  { id: "lyttende_sydvest", x: 12.4, z: -50.3, radius: 1.6, monsters: many("the_listener", 2) },
  { id: "lyttende_sydoest", x: -11.9, z: -51.3, radius: 1.6, monsters: many("the_listener", 2) },
  { id: "lyttende_nordvest", x: 10.9, z: -36.3, radius: 1.6, monsters: many("the_listener", 2) },
  { id: "lyttende_nordoest", x: -12.5, z: -37.8, radius: 1.6, monsters: many("the_listener", 2) },
  // 3 Nischegangene (11).
  { id: "nischer_syd", x: 34.5, z: -44.5, radius: 1.6, monsters: many("nameless_dead", 2) },
  { id: "nischer_oest", x: 27.4, z: -28.3, radius: 1.6, monsters: ["nameless_dead", "nameless_whisper"] },
  { id: "nischer_midt", x: 41.9, z: -32.5, radius: 1.6, monsters: many("nameless_dead", 2) },
  { id: "nischer_vest", x: 56.6, z: -33, radius: 1.6, monsters: ["nameless_dead", "nameless_whisper"] },
  // 4 Benhuset (12).
  { id: "benhus_syd", x: 68.5, z: -52.8, radius: 1.6, monsters: many("bone_gatherer", 2) },
  { id: "benhus_nord", x: 67.5, z: -38.3, radius: 1.6, monsters: many("bone_gatherer", 2) },
  { id: "benskriveren", x: 75, z: -45, radius: 0.1, monsters: ["bone_scribe"] },
  // 5 Bodskælderen (13).
  { id: "bod_gang", x: 35.1, z: -10, radius: 1.8, monsters: many("chained_brother", 2) },
  { id: "bod_celle_1", x: 28, z: 4, radius: 1, monsters: ["chained_brother"] },
  { id: "bod_celle_3", x: 44, z: 4, radius: 1, monsters: ["chained_brother"] },
  { id: "bod_port", x: 53.4, z: -12, radius: 1.6, monsters: many("chained_brother", 2) },
  { id: "kaeldermesteren", x: 63, z: -5, radius: 0.1, monsters: ["cellar_master"] },
  // 6 Kulen (13): to på gangbroen, sværmen i bunden.
  { id: "kulen_bro", x: 17.9, z: 4.9, radius: 1.6, monsters: many("nameless_whisper", 2) },
  { id: "kulen_bund_nord", x: -2.3, z: 9.6, radius: 3.2, monsters: many("called_dead", 5) },
  { id: "kulen_bund_syd", x: -2.4, z: -3.2, radius: 3.2, monsters: many("called_dead", 5) },
  // 7 Skriverens kapel (14).
  { id: "kapel_syd", x: -43.9, z: -5.5, radius: 1.6, monsters: many("scribe_spirit", 2) },
  { id: "kapel_nord", x: -41.1, z: 12.9, radius: 1.6, monsters: many("scribe_spirit", 2) },
  { id: "sidste_skriver", x: -49, z: 3, radius: 0.1, monsters: ["last_scribe"] },
  // 8 Sarkofaghallen (14): hirden ligger i kisterne, til nogen går forbi.
  { id: "hird_sydoest", x: -56.8, z: 32.6, radius: 1.6, monsters: many("kings_hird", 2) },
  { id: "hird_sydvest", x: -33.6, z: 34, radius: 1.6, monsters: many("kings_hird", 2) },
  { id: "hird_nordoest", x: -57.6, z: 54.6, radius: 1.6, monsters: many("kings_hird", 2) },
  { id: "hird_nordvest", x: -33.3, z: 53.7, radius: 1.6, monsters: many("kings_hird", 2) },
  // 9 Kongens gravhøj (15): kongen, og fire af hirden, som han selv vækker.
  { id: "kongen", x: 6, z: 45, radius: 0.1, monsters: ["nameless_king"] },
  { id: "kongens_vagt_syd", x: 0.7, z: 34.3, radius: 1.6, monsters: many("kings_hird", 2) },
  { id: "kongens_vagt_nord", x: 1.1, z: 56.4, radius: 1.6, monsters: many("kings_hird", 2) },
];

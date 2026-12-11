import type { MonsterCamp } from "./spawns";
import type { Prop } from "./layout";

/**
 * Krypten: et gammelt gravanlæg under en gravhøj, i tre niveauer. Man kommer
 * ind i gravhøjens forkammer, går ned ad en rampe til selve anlægget og kan
 * fra Kulens kant se (og springe) ned i dybet, hvor nekromanterne holder til.
 * Rummene hænger sammen i sløjfer, så man kan flygte og blive omringet, og
 * kongens gravhøj ligger bag en port.
 *
 * Koordinater: x mod vest, z mod nord (øst er -x). Zonen er CRYPT_SIZE m på hver led.
 * Blokkenes `part` siger, hvad de forestiller (Blender-modellen bruger det);
 * kollisionen er kun kasserne.
 *
 *   Kongens gravhøj ......... x -18..18,  z 48..64   (porten i gangen, z 45,5)
 *   Gang mod kongen ......... x -4..4,    z 32..48
 *   Sarkofaghallen .......... x -20..20,  z -10..32  (søjler, sarkofager langs væggene)
 *   Nekromantens kapel ...... x -46..-26, z 0..24    (alter og ritualkreds)
 *   Nischegangene ........... x -50..-14, z -36..0   (smalle gange med gravnicher, en lille sløjfe)
 *   Benhuset ................ x -62..-50, z -44..-22 (vægge af knogler)
 *   Stenkredsen (forhallen) . x -14..14,  z -42..-24 (stående sten i en ring)
 *   Fangekælderen ........... x 14..50,   z -42..-14 (celler med gitre)
 *   Kulen ................... x 22..54,   z -14..24  (gangbro rundt om en 5 m dyb kule)
 *   Gravhøjens forkammer .... x -9..9,    z -62..-50 (indgang og genopstandelse; 3 m over resten)
 */
export const CRYPT_SIZE = 140;
const H = 6;
const T = 1.2;

/** Gulvene: forkammeret, selve anlægget og bunden af Kulen. */
export const CRYPT_LEVELS = { entrance: 0, main: -3, pit: -8 } as const;
const L = CRYPT_LEVELS;

/** Rampen fra forkammeret ned til anlægget (z fra/til). */
export const CRYPT_DESCENT = { x0: -5, x1: 5, z0: -50, z1: -42 } as const;
/**
 * Kulen: gruben i Kulen-rummet. Bunden er x 37..45; langs vestsiden løber en
 * rampe (x 31..37) fra kanten i nord (z 15) ned til bunden (z -3).
 */
export const CRYPT_PIT = { x0: 31, x1: 45, z0: -7, z1: 15, rampX1: 37, rampTop: 15, rampBottom: -3 } as const;

const ramp = (t: number) => Math.min(Math.max(t, 0), 1);

/** Gulvhøjden i krypten (højdefeltet; 2 m mellem punkterne). */
export function cryptHeight(x: number, z: number): number {
  const p = CRYPT_PIT;
  if (x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) {
    if (x < p.rampX1) return L.main + (L.pit - L.main) * ramp((p.rampTop - z) / (p.rampTop - p.rampBottom));
    return L.pit;
  }
  if (z <= CRYPT_DESCENT.z0) return L.entrance;
  if (z < CRYPT_DESCENT.z1) return L.entrance + (L.main - L.entrance) * ramp((z - CRYPT_DESCENT.z0) / (CRYPT_DESCENT.z1 - CRYPT_DESCENT.z0));
  return L.main;
}

type Gap = readonly [number, number];

/**
 * En mur (vandret eller lodret) med åbninger. Over hver åbning ligger en
 * overligger 4 m oppe, så den ligner en bue. `y` er murens fod.
 */
function wall(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  gaps: readonly Gap[] = [],
  opts: { y?: number; h?: number; part?: string } = {},
): Prop[] {
  const y0 = opts.y ?? L.main;
  const h = opts.h ?? H;
  const part = opts.part ?? "wall";
  const horizontal = z1 === z2;
  const a = horizontal ? Math.min(x1, x2) : Math.min(z1, z2);
  const b = horizontal ? Math.max(x1, x2) : Math.max(z1, z2);
  const fixed = horizontal ? z1 : x1;
  const sorted = [...gaps].sort((p, q) => p[0] - q[0]);
  const props: Prop[] = [];
  const segment = (from: number, to: number, y: number, height: number, piece: string) => {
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
      part: piece,
    });
  };
  // Murene stikker T/2 ud i enderne, så hjørner lukker.
  let cursor = a - T / 2;
  for (const [g0, g1] of sorted) {
    segment(cursor, g0, y0, h, part);
    segment(g0, g1, y0 + 4, h - 4, "lintel");
    cursor = g1;
  }
  segment(cursor, b + T / 2, y0, h, part);
  return props;
}

/** Et rum af fire mure; `gaps` pr. side (n/s/e/w). */
function room(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  gaps: { n?: Gap[]; s?: Gap[]; e?: Gap[]; w?: Gap[] } = {},
  opts: { y?: number; h?: number; part?: string } = {},
): Prop[] {
  return [
    ...wall(x0, z1, x1, z1, gaps.n, opts),
    ...wall(x0, z0, x1, z0, gaps.s, opts),
    ...wall(x1, z0, x1, z1, gaps.e, opts),
    ...wall(x0, z0, x0, z1, gaps.w, opts),
  ];
}

const box = (part: string, x: number, z: number, sx: number, sy: number, sz: number, opts: { y?: number; rotY?: number } = {}): Prop => ({
  kind: "block",
  x,
  y: opts.y ?? L.main,
  z,
  rotY: opts.rotY ?? 0,
  sx,
  sy,
  sz,
  part,
});
const pillar = (x: number, z: number, size = 1.4, height = 5.5, y: number = L.main) => box("pillar", x, z, size, height, size, { y });
const sarcophagus = (x: number, z: number, rotY = 0, y: number = L.main) => box("sarcophagus", x, z, 2.6, 1.1, 1.2, { y, rotY });
const torch = (x: number, z: number, lit = false, y: number = L.main): Prop => ({ kind: "torch", x, y, z, rotY: 0, lit });

/** Et podie med trappe. `stairs` er den side, man går op fra. */
function dais(x0: number, z0: number, x1: number, z1: number, height: number, stairs: "s" | "n" | "e" | "w", part = "dais"): Prop[] {
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  const props: Prop[] = [box(part, cx, cz, x1 - x0, height, z1 - z0)];
  const steps = Math.round(height / 0.3) - 1;
  const run = 0.7;
  for (let i = 0; i < steps; i++) {
    const h = 0.3 * (i + 1);
    const off = run * (steps - i) - run / 2;
    if (stairs === "s") props.push(box("step", cx, z0 - off, Math.min(x1 - x0, 5), h, run));
    else if (stairs === "n") props.push(box("step", cx, z1 + off, Math.min(x1 - x0, 5), h, run));
    else if (stairs === "w") props.push(box("step", x0 - off, cz, run, h, Math.min(z1 - z0, 5)));
    else props.push(box("step", x1 + off, cz, run, h, Math.min(z1 - z0, 5)));
  }
  return props;
}

/** Kryptens faste rekvisitter. */
export function generateCryptLayout(): Prop[] {
  const props: Prop[] = [];
  const niche = { part: "niche" };

  // --- Gravhøjens forkammer: indgangen og stedet man genopstår. Stående sten langs væggene. ---
  props.push(...room(-9, -62, 9, -50, { n: [[-5, 5]] }, { y: L.entrance }));
  for (const z of [-59, -55]) props.push(box("standing_stone", -7.4, z, 1, 3.2, 1.4, { y: L.entrance }), box("standing_stone", 7.4, z, 1, 3.2, 1.4, { y: L.entrance }));
  props.push(torch(-6, -60, true, L.entrance), torch(6, -60, true, L.entrance));

  // Rampen ned: murene går fra bunden (-3) og op til forkammerets loft.
  props.push(...wall(CRYPT_DESCENT.x0, CRYPT_DESCENT.z0, CRYPT_DESCENT.x0, CRYPT_DESCENT.z1, [], { y: L.main, h: H + 3 }));
  props.push(...wall(CRYPT_DESCENT.x1, CRYPT_DESCENT.z0, CRYPT_DESCENT.x1, CRYPT_DESCENT.z1, [], { y: L.main, h: H + 3 }));
  props.push(torch(-3.8, -46, true));

  // --- Stenkredsen: forhal med otte stående sten i en ring. ---
  props.push(...room(-14, -42, 14, -24, { s: [[-5, 5]], n: [[-4, 4]], w: [[-36, -30]], e: [[-36, -30]] }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    props.push(box("standing_stone", Math.sin(a) * 7.5, -33 + Math.cos(a) * 6.5, 1.1, 3.6, 1.5, { rotY: a }));
  }
  props.push(box("altar_stone", 0, -33, 2.4, 0.8, 1.4));
  props.push(torch(-12, -26, true), torch(12, -26, true), torch(-12, -40, false), torch(12, -40, false));

  // --- Gangen nordpå til Sarkofaghallen. ---
  props.push(...wall(-4, -24, -4, -10, [], niche), ...wall(4, -24, 4, -10, [], niche));
  props.push(torch(-2.8, -17, false));

  // --- Sarkofaghallen: den store hal. To rækker søjler og sarkofager langs væggene. ---
  props.push(...room(-20, -10, 20, 32, { s: [[-4, 4]], n: [[-4, 4]], w: [[-6, 0], [6, 12]], e: [[-4, 2]] }));
  for (const z of [-2, 6, 14, 22, 28]) props.push(pillar(-8, z, 1.6, 6), pillar(8, z, 1.6, 6));
  for (const z of [-8, 18, 24]) props.push(sarcophagus(-16.5, z), sarcophagus(16.5, z));
  props.push(sarcophagus(16.5, 8), sarcophagus(16.5, 13));
  props.push(...dais(-6, 26, 6, 30, 0.9, "s"));
  props.push(box("sarcophagus_great", 0, 28.3, 3.4, 1.4, 1.8, { y: L.main + 0.9 }));
  props.push(torch(-18, -8, true), torch(18, -8, true), torch(-18, 30, true), torch(18, 30, true), torch(-5.5, 25, false), torch(5.5, 25, false));
  // Flere fakler langs hallens lange vægge (over sarkofagerne).
  props.push(torch(-18, 3, true), torch(18, 3, true), torch(-18, 15.5, true), torch(18, 15.5, true));

  // --- Nischegangene: smalle gange med gravnicher i væggene og en lille sløjfe. ---
  // Hovedgangen fra Stenkredsen mod vest (z -36..-30).
  props.push(...wall(-50, -36, -14, -36, [], niche));
  props.push(...wall(-50, -30, -14, -30, [[-42, -36], [-28, -22]], niche));
  // Gang 2 (x -28..-22) nordpå og ind i hallen (z -6..0).
  props.push(...wall(-28, -30, -28, 0, [[-18, -14]], niche), ...wall(-22, -30, -22, -6, [], niche));
  props.push(...wall(-28, 0, -20, 0, [], niche), ...wall(-22, -6, -20, -6, [], niche));
  // Gang 3 (x -42..-36) nordpå til kapellet.
  props.push(...wall(-42, -30, -42, 0, [], niche), ...wall(-36, -30, -36, 0, [[-18, -14]], niche));
  // Tværgangen mellem 2 og 3.
  props.push(...wall(-36, -18, -28, -18, [], niche), ...wall(-36, -14, -28, -14, [], niche));
  props.push(torch(-46, -33, true), torch(-25, -24, false), torch(-39, -8, true), torch(-32, -16, false));

  // --- Benhuset: for enden af hovedgangen; væggene er stablede knogler. ---
  props.push(...room(-62, -44, -50, -22, { e: [[-36, -30]] }, { part: "bones" }));
  props.push(box("bone_pile", -58, -40, 2.6, 1.2, 2.6), box("bone_pile", -58, -26, 2.6, 1.2, 2.6), box("bone_pile", -54, -41, 1.8, 0.8, 1.8));
  props.push(torch(-60, -33, true));

  // --- Nekromantens kapel: alter mod vest og en ritualkreds i midten. ---
  props.push(...wall(-26, 6, -20, 6), ...wall(-26, 12, -20, 12));
  props.push(...room(-46, 0, -26, 24, { e: [[6, 12]], s: [[-42, -36]] }));
  props.push(...dais(-45, 8, -41, 16, 0.9, "e"), box("altar", -43, 12, 1.4, 1.2, 3, { y: L.main + 0.9 }));
  for (const [x, z] of [[-40, 4], [-32, 4], [-40, 20], [-32, 20]] as const) props.push(pillar(x, z, 1.2, 5));
  props.push(torch(-44, 4, true), torch(-44, 20, true), torch(-28, 22, false));

  // --- Fangekælderen: en gang mod øst med fire celler bag gitre. To står åbne. ---
  props.push(...wall(14, -30, 44, -30));
  props.push(...wall(14, -36, 50, -36, [[18.6, 23.4], [26.6, 31.4], [34.6, 39.4], [42.6, 47.4]]));
  props.push(...wall(14, -42, 50, -42));
  for (const x of [18, 24, 26, 32, 34, 40, 42, 48]) props.push(...wall(x, -42, x, -36));
  // Gitre for de lukkede celler (de åbne er nr. 2 og 4).
  props.push(box("bars", 21, -36, 4.8, 4, 0.2), box("bars", 37, -36, 4.8, 4, 0.2));
  props.push(box("bone_pile", 29, -40, 1.6, 0.6, 1.6), box("bone_pile", 45, -40, 1.6, 0.6, 1.6));
  props.push(...wall(50, -36, 50, -14), ...wall(44, -30, 44, -14));
  props.push(torch(16, -33, true), torch(32, -32, false), torch(47, -22, true));

  // --- Kulen: et stort rum med en gangbro rundt om en dyb kule. ---
  props.push(...wall(20, -4, 22, -4), ...wall(20, 2, 22, 2));
  props.push(...room(22, -14, 54, 24, { s: [[44, 50]], w: [[-4, 2]] }));
  // Brystværn langs kanten (åbent ved rampen i nordvest og et sted mod syd, hvor man kan springe ned).
  const p = CRYPT_PIT;
  props.push(box("parapet", (p.x1 + p.rampX1) / 2 + 2, p.z1 + 0.4, p.x1 - p.rampX1 - 4, 1, 0.6));
  props.push(box("parapet", p.x1 + 0.4, (p.z0 + p.z1) / 2, 0.6, 1, p.z1 - p.z0));
  props.push(box("parapet", p.x0 - 0.4, (p.z0 + p.z1) / 2 - 3, 0.6, 1, p.z1 - p.z0 - 6));
  props.push(box("parapet", (p.x0 + p.x1) / 2 + 3, p.z0 - 0.4, p.x1 - p.x0 - 6, 1, 0.6));
  // Søjler i dybet og en offersten.
  props.push(pillar(39.5, 8, 1.4, 9, L.pit), pillar(43, -3, 1.4, 9, L.pit), box("altar_stone", 41.5, 11, 2.4, 0.8, 1.4, { y: L.pit }));
  props.push(torch(24, -12, true), torch(52, 22, true), torch(24, 22, false), torch(52, -12, false), torch(41, 0, true, L.pit));

  // --- Gangen mod kongen og kongens gravhøj (porten står i gangen). ---
  props.push(...wall(-4, 32, -4, 48, [], niche), ...wall(4, 32, 4, 48, [], niche));
  props.push(...room(-18, 48, 18, 64, { s: [[-4, 4]] }));
  // En tung dobbeltdør lukker salen; man kommer kun ind gennem porten (crypt_inner) foran den.
  props.push(box("door", 0, 48, 8, 4, 0.5));
  // Skrå hjørner, så salen bliver ottekantet.
  for (const [x, z, r] of [[-14, 60, Math.PI / 4], [14, 60, -Math.PI / 4], [-14, 52, -Math.PI / 4], [14, 52, Math.PI / 4]] as const) {
    props.push(box("wall", x, z, 9, H, T, { rotY: r }));
  }
  props.push(...dais(-5, 58, 5, 62.5, 1.2, "s"), box("bier", 0, 60.3, 3, 0.9, 2, { y: L.main + 1.2 }));
  for (const [x, z] of [[-9, 56], [9, 56], [-9, 51], [9, 51]] as const) props.push(box("standing_stone", x, z, 1.1, 3.8, 1.5));
  props.push(torch(-12, 56, true), torch(12, 56, true), torch(-2, 46, true), torch(2, 46, true));

  return mountOnWalls(props);
}

/**
 * Sætter fakler op på den nærmeste mur (højst 3,5 m væk) i et jernophæng; fakler
 * uden en mur i nærheden (fx ved podiet og nede i Kulen) bliver stående ildfade.
 */
function mountOnWalls(props: Prop[]): Prop[] {
  const walls = props.filter(
    (p): p is Extract<Prop, { kind: "block" }> => p.kind === "block" && (p.part === "wall" || p.part === "niche" || p.part === "bones"),
  );
  const inWall = (x: number, z: number) =>
    walls.some((w) => {
      const dx = x - w.x;
      const dz = z - w.z;
      const c = Math.cos(w.rotY);
      const s = Math.sin(w.rotY);
      return Math.abs(dx * c - dz * s) < w.sx / 2 && Math.abs(dx * s + dz * c) < w.sz / 2;
    });
  return props.map((t) => {
    if (t.kind !== "torch") return t;
    let best: { d: number; x: number; z: number; rotY: number } | null = null;
    for (const w of walls) {
      if (w.y > t.y + 0.5 || w.y + w.sy < t.y + 4) continue;
      // Murens akser i spillets plan (som three.js' rotation.y).
      const ex = { x: Math.cos(w.rotY), z: -Math.sin(w.rotY) };
      const ez = { x: Math.sin(w.rotY), z: Math.cos(w.rotY) };
      const dx = t.x - w.x;
      const dz = t.z - w.z;
      const lx = dx * ex.x + dz * ex.z;
      const lz = dx * ez.x + dz * ez.z;
      const hx = w.sx / 2;
      const hz = w.sz / 2;
      const margin = 0.7;
      const faces = [
        { out: lz - hz, a: lx, half: hx, along: ex, n: ez, at: hz },
        { out: -lz - hz, a: lx, half: hx, along: ex, n: { x: -ez.x, z: -ez.z }, at: -hz },
        { out: lx - hx, a: lz, half: hz, along: ez, n: ex, at: hx },
        { out: -lx - hx, a: lz, half: hz, along: ez, n: { x: -ex.x, z: -ex.z }, at: -hx },
      ];
      for (const f of faces) {
        if (f.out <= 0 || f.half <= margin) continue;
        const a = Math.max(-f.half + margin, Math.min(f.half - margin, f.a));
        // Punktet på fladen (f.at er afstanden fra midten langs normalen).
        const nAxis = f.along === ex ? ez : ex;
        const px = w.x + f.along.x * a + nAxis.x * f.at;
        const pz = w.z + f.along.z * a + nAxis.z * f.at;
        const d = Math.hypot(t.x - px, t.z - pz);
        if (d > 3.5 || (best && d >= best.d)) continue;
        // Ikke på en flade, der er dækket af en anden mur (hjørner, hvor murene overlapper).
        if (inWall(px + f.n.x * 0.3, pz + f.n.z * 0.3)) continue;
        best = { d, x: px, z: pz, rotY: Math.atan2(f.n.x, f.n.z) };
      }
    }
    if (!best) return t;
    // Gulvet foran muren (ved rampen ned er det ikke anlæggets niveau).
    const y = cryptHeight(best.x + Math.sin(best.rotY) * 0.5, best.z + Math.cos(best.rotY) * 0.5);
    return { ...t, x: best.x, y, z: best.z, rotY: best.rotY, mount: "wall" as const };
  });
}

export const CRYPT_CAMPS: readonly MonsterCamp[] = [
  { id: "stenkreds", x: -3.5, z: -33, radius: 1.5, monsters: ["skeleton_warrior", "skeleton_warrior"] },
  { id: "nischer", x: -32, z: -33, radius: 2, monsters: ["skeleton_warrior", "skeleton_rogue"] },
  { id: "tvaergang", x: -39, z: -10, radius: 1.5, monsters: ["skeleton_rogue", "skeleton_warrior"] },
  { id: "benhuset", x: -56, z: -33, radius: 3, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_rogue"] },
  { id: "fangekaelder", x: 30, z: -33, radius: 1.5, monsters: ["skeleton_rogue", "skeleton_rogue", "skeleton_warrior"] },
  { id: "kulens_kant", x: 26, z: 4, radius: 2, monsters: ["skeleton_rogue", "skeleton_rogue"] },
  { id: "kulens_bund", x: 41, z: 3, radius: 2, monsters: ["skeleton_mage", "skeleton_mage", "skeleton_warrior"] },
  { id: "kapellet", x: -36, z: 12, radius: 4, monsters: ["skeleton_mage", "skeleton_mage"] },
  { id: "sarkofaghallen", x: 0, z: 10, radius: 5, monsters: ["skeleton_warrior", "skeleton_warrior", "skeleton_mage", "skeleton_mage"] },
  { id: "kongen", x: 0, z: 55, radius: 0.1, monsters: ["skeleton_king"] },
];

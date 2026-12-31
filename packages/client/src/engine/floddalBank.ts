import { BANK_HOUSE, buildingPlace, type FloddalPlan } from "@onlinerpg/shared";
import type { Mason, Tint, V3 } from "./architecture";
import { DARK, IRON, OAK, STONE, Wall, color, roof, type Town } from "./floddalHouses";
import { sack } from "./floddalThings";

/**
 * Banken i Floddal (6.167): en klassisk bank i kvadersten med søjlegang og gavltrekant mod Brogade. Indenfor er der en
 * høj hal med ternet gulv, løber, piller og bænke, en skranke med messinggitter fra væg til væg, og bagved den runde
 * hvælvingsdør mellem to vægge af bokse. Målene og kollisionen står i shared/world/bankHouse.ts.
 */
const { w: W, d: D, wall: T, ceiling: TOP, eaves: H, door: DOOR, porch: PORCH, columns, columnZ, piers, counter, benches, lights } = BANK_HOUSE;
const PALE = color(0xbdb4a1);
const MARBLE = color(0xb9b2a3);
const CREAM = color(0x9c8f76);
const PANEL = color(0x4a3020);
const BRASS = color(0xb08a3a);
const GOLD = color(0xd9a53a);
const STEEL = color(0x666b70);
const [INX, INZ] = [W / 2 - T, D / 2 - T];

/** Glat metal, marmor og stof: teksturen ses næsten ikke. */
function smooth(m: Mason, draw: () => void) {
  m.soft = true;
  draw();
  m.soft = false;
}
/** En rund skive med kant, der vender ud langs +z. */
function disc(m: Mason, x: number, y: number, z0: number, z1: number, r: number, tint: Tint, sides = 28) {
  const p = (i: number, z: number, q = r): V3 => [x + Math.cos((i / sides) * Math.PI * 2) * q, y + Math.sin((i / sides) * Math.PI * 2) * q, z];
  m.poly(Array.from({ length: sides }, (_, i) => p(i, z1)), "plaster", tint, [0, 0, 1]);
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2;
    m.poly([p(i, z0), p(i + 1, z0), p(i + 1, z1), p(i, z1)], "plaster", tint, [Math.cos(a), Math.sin(a), 0], [0, 0, 1], [0.6, 0.6, 1, 1]);
  }
}
/** Bankens mærke: en guldmønt med to krydsede nøgler. */
function coin(m: Mason, x: number, y: number, z: number, r: number) {
  smooth(m, () => {
    disc(m, x, y, z, z + r * 0.12, r, BRASS);
    disc(m, x, y, z + r * 0.12, z + r * 0.17, r * 0.86, GOLD);
    const front = z + r * 0.2;
    for (const s of [-1, 1]) {
      const at = (k: number, side = 0): V3 => [x + s * k * r * 0.5 + side * r * 0.5, y + k * r * 0.5 - s * side * r * 0.5, front];
      m.beam(at(-0.75), at(0.8), r * 0.1, r * 0.08, PANEL, "plaster", [0, 0, 1]);
      for (const k of [0.45, 0.72]) m.beam(at(k), at(k, s * 0.3), r * 0.09, r * 0.08, PANEL, "plaster", [0, 0, 1]);
      const bow = at(-0.95);
      for (let i = 0; i < 8; i++) {
        const q = (j: number): V3 => [bow[0] + Math.cos((j / 8) * 6.2832) * r * 0.15, bow[1] + Math.sin((j / 8) * 6.2832) * r * 0.15, front];
        m.beam(q(i), q(i + 1), r * 0.08, r * 0.08, PANEL, "plaster", [0, 0, 1]);
      }
    }
  });
}

/** Bogstavernes streger i et felt på 1 x 1. */
const LETTERS: Record<string, ReadonlyArray<readonly [number, number, number, number]>> = {
  F: [[0, 0, 0, 1], [0, 1, 0.9, 1], [0, 0.54, 0.7, 0.54]],
  L: [[0, 0, 0, 1], [0, 0, 0.9, 0]],
  O: [[0.25, 0, 0.75, 0], [0.75, 0, 1, 0.3], [1, 0.3, 1, 0.7], [1, 0.7, 0.75, 1], [0.75, 1, 0.25, 1], [0.25, 1, 0, 0.7], [0, 0.7, 0, 0.3], [0, 0.3, 0.25, 0]],
  D: [[0, 0, 0, 1], [0, 1, 0.55, 1], [0.55, 1, 0.95, 0.65], [0.95, 0.65, 0.95, 0.35], [0.95, 0.35, 0.55, 0], [0.55, 0, 0, 0]],
  A: [[0, 0, 0.5, 1], [0.5, 1, 1, 0], [0.2, 0.36, 0.8, 0.36]],
  B: [[0, 0, 0, 1], [0, 1, 0.65, 1], [0.65, 1, 0.85, 0.76], [0.85, 0.76, 0.6, 0.53], [0.6, 0.53, 0, 0.53], [0.6, 0.53, 0.92, 0.27], [0.92, 0.27, 0.65, 0], [0.65, 0, 0, 0]],
  N: [[0, 0, 0, 1], [0, 1, 0.95, 0], [0.95, 0, 0.95, 1]],
  K: [[0, 0, 0, 1], [0, 0.45, 0.9, 1], [0.25, 0.6, 0.95, 0]],
};
function lettering(m: Mason, text: string, y: number, z: number, size: number) {
  const step = size * 1.02;
  smooth(m, () =>
    [...text].forEach((ch, i) => {
      const x = (i - text.length / 2) * step + size * 0.16;
      for (const [x0, y0, x1, y1] of LETTERS[ch] ?? []) m.beam([x + x0 * size * 0.68, y + y0 * size, z], [x + x1 * size * 0.68, y + y1 * size, z], size * 0.15, 0.05, DARK, "plaster", [0, 0, 1]);
    }),
  );
}

/** Et højt vindue med jerngitter; indefra falder dagslyset ind. */
function window_(w: Wall, u: number, v: number, wide: number, high: number, inside: boolean) {
  const [a, b, t] = [u - wide / 2, u + wide / 2, 0.18];
  const trim = inside ? OAK : PALE;
  const layer = inside ? "timber" : "ashlar";
  w.pane(a, b, v, v + high, 0.03, 0.85, false, inside ? "daylight" : undefined);
  w.slab(a - t, a, v - t, v + high + t, -0.02, 0.14, layer, trim);
  w.slab(b, b + t, v - t, v + high + t, -0.02, 0.14, layer, trim);
  w.slab(a - t, b + t, v + high, v + high + t + 0.06, -0.02, 0.18, layer, trim, 0);
  w.slab(a - t - 0.08, b + t + 0.08, v - t - 0.06, v, -0.02, 0.28, layer, trim, 0);
  w.slab(u - 0.03, u + 0.03, v, v + high, 0, 0.07, "timber", DARK);
  if (inside) return void w.slab(a, b, v + high * 0.62, v + high * 0.62 + 0.06, 0, 0.07, "timber", DARK, 0);
  w.slab(u - 0.16, u + 0.16, v + high - 0.02, v + high + 0.4, 0, 0.26, "ashlar", PALE);
  for (let i = 1; i < 6; i++) w.slab(a + (wide * i) / 6 - 0.014, a + (wide * i) / 6 + 0.014, v, v + high, 0.1, 0.128, "timber", IRON);
  for (const k of [0.2, 0.5, 0.8]) w.slab(a, b, v + high * k - 0.02, v + high * k + 0.02, 0.095, 0.133, "timber", IRON, 0);
}

function outside(t: Town) {
  const m = t.mason;
  const front = new Wall(t, [-W / 2, 0, D / 2], [0, 0, 1]);
  const back = new Wall(t, [W / 2, 0, -D / 2], [0, 0, -1]);
  const sides = [new Wall(t, [W / 2, 0, D / 2], [1, 0, 0]), new Wall(t, [-W / 2, 0, -D / 2], [-1, 0, 0])];
  const [l, r] = [(W - DOOR.width) / 2, (W + DOOR.width) / 2];
  const parts: Array<readonly [Wall, number, number]> = [[front, 0, l], [front, r, W], [back, 0, W], [sides[0]!, 0, D], [sides[1]!, 0, D]];
  for (const [w, u0, u1] of parts) {
    w.face(u0, u1, -0.6, H, "ashlar", PALE, 0.6, 0.7);
    // Sokkel, bånd og gesims.
    w.slab(u0, u1, -0.6, 0.62, -0.02, 0.1, "ashlar", STONE, 0, 0.85);
    w.slab(u0, u1, 0.62, 0.72, -0.02, 0.14, "ashlar", STONE, 0);
  }
  front.face(l, r, DOOR.height, H, "ashlar", PALE);
  for (const [w, wide] of [[front, W], [back, W], [sides[0]!, D], [sides[1]!, D]] as const) {
    w.slab(-0.1, wide + 0.1, H - 0.42, H - 0.3, -0.02, 0.1, "ashlar", STONE, 0);
    w.slab(-0.2, wide + 0.2, H - 0.14, H + 0.02, -0.02, 0.24, "ashlar", STONE, 0);
    for (let i = 0; i * 0.46 < H - 1.2; i++) {
      const [v, q] = [0.74 + i * 0.46, i % 2 ? 0.62 : 0.38];
      w.slab(-0.04, q, v, v + 0.43, -0.02, 0.05, "ashlar", STONE, 0);
      w.slab(wide - q, wide + 0.04, v, v + 0.43, -0.02, 0.05, "ashlar", STONE, 0);
    }
  }
  for (const u of [W / 2 - 3.2, W / 2 + 3.2]) window_(front, u, 1.35, 1.1, 2.3, false);
  for (const w of sides) for (const u of [2.6, 5.2, 7.8, 10.4]) window_(w, u, 1.35, 1.05, 2.4, false);

  // Døråbningen: karm af kvadre gennem hele muren, overligger og tærskel.
  const z = D / 2 - T / 2;
  for (const s of [-1, 1]) m.box([0.3, DOOR.height, T + 0.24], [s * (DOOR.width / 2 + 0.15), DOOR.height / 2, z], "ashlar", STONE);
  m.box([DOOR.width + 0.9, 0.34, T + 0.36], [0, DOOR.height + 0.17, z], "ashlar", STONE, 0);
  m.box([DOOR.width + 1.2, 0.12, T + 0.56], [0, DOOR.height + 0.4, z], "ashlar", PALE, 0);
  m.box([DOOR.width + 0.1, 0.3, T + 0.3], [0, -0.115, z], "ashlar", STONE, 0);
  coin(m, 0, DOOR.height + 0.95, D / 2 + 0.02, 0.4);

  // Søjlegangen.
  const edge = D / 2 + PORCH;
  m.box([W + 0.3, 0.6, PORCH + 0.35], [0, -0.26, D / 2 + PORCH / 2 + 0.17], "ashlar", STONE, 0);
  for (const x of columns) {
    m.box([0.86, 0.16, 0.86], [x, 0.1, columnZ], "ashlar", STONE, 0);
    m.lathe(x, columnZ, [[0.4, 0.18], [0.42, 0.25], [0.35, 0.33], [0.32, 0.38], [0.33, 1.5], [0.28, H - 1.1], [0.28, H - 1.05], [0.33, H - 1.02], [0.3, H - 0.96], [0.39, H - 0.86]], 18, "ashlar", MARBLE, 0, [0.7, 0.9, 0.8, 0.9, 1, 1, 0.8, 1, 0.85, 0.95]);
    m.box([0.84, 0.16, 0.84], [x, H - 0.78, columnZ], "ashlar", MARBLE, 0);
  }
  const beamZ = columnZ;
  m.box([W + 0.1, 0.7, 0.74], [0, H - 0.35, beamZ], "ashlar", PALE, 0);
  for (const s of [-1, 1]) m.box([0.74, 0.7, PORCH - 0.7], [s * 4.68, H - 0.35, D / 2 + (PORCH - 0.7) / 2], "ashlar", PALE, 0);
  m.poly([[-W / 2, H - 0.68, D / 2], [W / 2, H - 0.68, D / 2], [W / 2, H - 0.68, beamZ], [-W / 2, H - 0.68, beamZ]], "boards", OAK, [0, -1, 0], [0, 0, 1], [0.8, 0.8, 0.8, 0.8]);
  m.box([W + 0.5, 0.14, 1.1], [0, H + 0.02, beamZ + 0.04], "ashlar", STONE, 0);
  for (let i = 0; i < 34; i++) m.box([0.15, 0.12, 0.14], [-W / 2 + 0.17 + i * ((W - 0.34) / 33), H - 0.12, beamZ + 0.43], "ashlar", PALE);
  lettering(m, "FLODDAL BANK", H - 0.58, beamZ + 0.39, 0.38);

  // Taget og de to gavltrekanter med mønten i.
  const rise = (W / 2) * 0.5;
  roof(t, { x: 0, z: PORCH / 2, y: H + 0.05, half: W / 2, long: D + PORCH, ridge: "z", pitch: 0.5, hip: 0, kind: "slate", over: 0.4, gable: 0.4, sag: 0 });
  for (const [at, s] of [[edge - 0.1, 1], [-D / 2, -1]] as const) {
    m.poly([[-W / 2, H + 0.05, at], [W / 2, H + 0.05, at], [0, H + rise, at]], "ashlar", PALE, [0, 0, s]);
    for (const k of [-1, 1]) m.beam([k * (W / 2 + 0.2), H + 0.02, at + s * 0.18], [0, H + rise - 0.02, at + s * 0.18], 0.4, 0.26, STONE, "ashlar");
  }
  coin(m, 0, H + 0.98, edge - 0.08, 0.66);
}

function shelves(m: Mason, side: number) {
  const [z0, z1] = [-5.7, -2.3];
  const x = side * (INX - 0.18);
  for (const z of [z0, (z0 + z1) / 2, z1]) m.box([0.38, 3.1, 0.08], [x, 1.55, z], "boards", PANEL);
  m.box([0.46, 0.12, z1 - z0 + 0.2], [x, 3.12, (z0 + z1) / 2], "timber", OAK, 2);
  const spines = [0x6d2a22, 0x2f4638, 0x33435a, 0x6b4f28, 0x4a3a52, 0x8a7350];
  for (let k = 0; k < 6; k++) {
    const y = 0.12 + k * 0.5;
    m.box([0.36, 0.05, z1 - z0], [x, y, (z0 + z1) / 2], "boards", OAK, 2);
    if (k === 5) break;
    for (let z = z0 + 0.1; z < z1 - 0.12; ) {
      const [thick, high] = [0.06 + m.rng() * 0.06, 0.28 + m.rng() * 0.12];
      // Et hul i rækken hist og her, og ikke i midterstolpen.
      if (m.rng() > 0.12 && Math.abs(z + thick / 2 - (z0 + z1) / 2) > 0.09) m.box([0.24, high, thick - 0.008], [x - side * 0.02, y + 0.025 + high / 2, z + thick / 2], "plaster", color(spines[Math.floor(m.rng() * spines.length)]!, 0.8 + m.rng() * 0.4));
      z += thick;
    }
  }
}

function vault(m: Mason) {
  const z = -INZ;
  const y = 1.72;
  // Muren af store kvadre om hvælvingen.
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    m.beam([Math.cos(a) * 1.34, y + Math.sin(a) * 1.34, z + 0.1], [Math.cos(a) * 1.74, y + Math.sin(a) * 1.74, z + 0.1], 0.5, 0.24, i % 2 ? STONE : PALE, "ashlar", [0, 0, 1]);
  }
  smooth(m, () => {
    disc(m, 0, y, z, z + 0.16, 1.36, IRON, 36);
    disc(m, 0, y, z + 0.16, z + 0.3, 1.18, STEEL, 36);
    disc(m, 0, y, z + 0.3, z + 0.36, 0.98, color(0x4b5055), 36);
    disc(m, 0, y, z + 0.36, z + 0.42, 0.52, STEEL, 28);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      disc(m, Math.cos(a) * 1.08, y + Math.sin(a) * 1.08, z + 0.3, z + 0.35, 0.055, BRASS, 8);
    }
    // Hjulet, man drejer låsen med.
    const at = (a: number, r: number): V3 => [Math.cos(a) * r, y + Math.sin(a) * r, z + 0.62];
    m.box([0.12, 0.12, 0.24], [0, y, z + 0.52], "plaster", BRASS);
    for (let i = 0; i < 16; i++) m.beam(at((i / 16) * 6.2832, 0.42), at(((i + 1) / 16) * 6.2832, 0.42), 0.06, 0.06, BRASS, "plaster", [0, 0, 1]);
    for (let i = 0; i < 5; i++) m.beam(at((i / 5) * 6.2832 + 0.31, 0), at((i / 5) * 6.2832 + 0.31, 0.58), 0.05, 0.05, BRASS, "plaster", [0, 0, 1]);
    for (const dy of [-0.55, 0.55]) {
      m.box([0.6, 0.22, 0.16], [-1.3, y + dy, z + 0.32], "plaster", IRON);
      m.lathe(-1.58, z + 0.34, [[0.1, y + dy - 0.2], [0.1, y + dy + 0.2]], 10, "plaster", STEEL);
    }
  });
  // Bokse med hvert sit nummerskilt på begge sider.
  for (const s of [-1, 1]) {
    const [x0, x1] = [1.95, INX - 0.42];
    const mid = (s * (x0 + x1)) / 2;
    m.box([x1 - x0 + 0.12, 3.3, 0.34], [mid, 1.65, z + 0.17], "timber", PANEL);
    smooth(m, () => {
      for (let i = 0; i < 5; i++)
        for (let k = 0; k < 8; k++) {
          const [cw, ch] = [(x1 - x0) / 5, 0.385];
          const [x, cy] = [s * (x0 + (i + 0.5) * cw), 0.27 + k * ch];
          m.box([cw - 0.04, ch - 0.04, 0.05], [x, cy, z + 0.35], "plaster", color(0x5b6066, 0.85 + m.rng() * 0.3));
          m.box([0.14, 0.06, 0.02], [x, cy + 0.07, z + 0.385], "plaster", BRASS);
          m.box([0.045, 0.07, 0.03], [x, cy - 0.07, z + 0.39], "plaster", color(0x1a1816));
        }
    });
  }
}

/** En åben kiste fuld af mønter. */
function chest(m: Mason, x: number, z: number, turn: number) {
  const p = (dx: number, dy: number, dz: number): V3 => [x + Math.cos(turn) * dx + Math.sin(turn) * dz, dy, z - Math.sin(turn) * dx + Math.cos(turn) * dz];
  m.box([1, 0.5, 0.6], p(0, 0.27, 0), "boards", PANEL, 0, turn);
  m.box([1, 0.56, 0.08], p(0, 0.8, -0.34), "boards", PANEL, 0, turn);
  for (const s of [-1, 0, 1]) {
    m.box([0.08, 0.54, 0.64], p(s * 0.44, 0.27, 0), "timber", IRON, 1, turn);
    m.box([0.08, 0.6, 0.1], p(s * 0.44, 0.8, -0.34), "timber", IRON, 1, turn);
  }
  coins(m, ...([p(0, 0, 0)[0], 0.5, p(0, 0, 0)[2]] as const), 0.3, 0.16);
}
function coins(m: Mason, x: number, y: number, z: number, r: number, h: number) {
  smooth(m, () => {
    m.lathe(x, z, [[r, y], [r * 0.72, y + h * 0.55], [r * 0.3, y + h * 0.92], [0, y + h]], 12, "plaster", GOLD, 0, [0.7, 0.95, 1.1, 1.1]);
    for (let i = 0; i < 14; i++) {
      const [a, k] = [m.rng() * 6.28, m.rng()];
      m.box([0.07, 0.014, 0.07], [x + Math.cos(a) * r * k, y + h * (1 - k * 0.85) + 0.01, z + Math.sin(a) * r * k], "plaster", GOLD, 1, m.rng() * 3, 0.8 + m.rng() * 0.5);
    }
  });
}

function candle(t: Town, x: number, y: number, z: number, high = 0.2) {
  smooth(t.mason, () => t.mason.lathe(x, z, [[0.028, y], [0.026, y + high], [0, y + high]], 7, "plaster", color(0xe2d6b8)));
  // Flammen: to krydsende drager med spidsen opad, set fra begge sider.
  const o = t.mason.world([0, 0, 0]);
  for (const [nx, nz] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const at = (side: number, up: number): V3 => t.mason.world([x + nz * side, y + high + up, z - nx * side]);
    const n = t.mason.world([nx, 0, nz]);
    t.panes.push({ corners: [at(0, 0), at(0.022, 0.04), at(0, 0.13), at(-0.022, 0.04)], normal: [n[0] - o[0], 0, n[2] - o[2]], lit: 1, shine: "candle" });
  }
}

function teller(t: Town) {
  const m = t.mason;
  const { z, depth, height, grille } = counter;
  const wide = 2 * INX;
  m.box([wide, height - 0.08, depth - 0.14], [0, (height - 0.08) / 2, z], "boards", PANEL, 0);
  m.box([wide, 0.18, depth - 0.06], [0, 0.09, z], "timber", DARK, 0);
  smooth(m, () => m.box([wide, 0.08, depth], [0, height - 0.04, z], "slate", color(0x3f4a45), 0));
  // Fyldninger på forsiden.
  const front = z + depth / 2 - 0.07;
  const n = 7;
  for (let i = 0; i < n; i++) {
    const x = -wide / 2 + ((i + 0.5) * wide) / n;
    m.box([wide / n - 0.3, 0.6, 0.05], [x, 0.58, front + 0.02], "boards", OAK);
    for (const s of [-1, 1]) m.box([0.06, 0.72, 0.07], [x + s * (wide / n / 2 - 0.13), 0.58, front + 0.03], "timber", DARK);
    for (const y of [0.24, 0.92]) m.box([wide / n - 0.2, 0.06, 0.07], [x, y, front + 0.03], "timber", DARK, 0);
  }
  // Messinggitteret med lugen, hvor bankøren tager imod.
  smooth(m, () => {
    const hatch = 0.62;
    for (let x = -wide / 2 + 0.07; x < wide / 2; x += 0.14) {
      const y0 = Math.abs(x) < hatch ? 1.95 : height;
      m.box([0.022, grille - y0, 0.022], [x, (grille + y0) / 2, z], "plaster", BRASS);
    }
    for (const s of [-1, 1]) {
      m.box([wide / 2 - hatch, 0.045, 0.05], [s * (wide / 4 + hatch / 2), height + 0.12, z], "plaster", BRASS, 0);
      m.box([wide / 2 - hatch, 0.045, 0.05], [s * (wide / 4 + hatch / 2), 1.95, z], "plaster", BRASS, 0);
      m.box([0.07, grille - height, 0.07], [s * hatch, (grille + height) / 2, z], "plaster", BRASS);
    }
    m.box([hatch * 2, 0.06, 0.07], [0, 1.95, z], "plaster", BRASS, 0);
  });
  for (const x of [-INX + 0.09, -3.2, 3.2, INX - 0.09]) m.box([0.18, grille - height, 0.2], [x, (grille + height) / 2, z], "timber", OAK);
  m.box([wide, 0.2, 0.26], [0, grille + 0.05, z], "timber", OAK, 0);
  m.box([wide, 0.07, 0.38], [0, grille + 0.18, z], "timber", PANEL, 0);
  coin(m, 0, grille + 0.2, z + 0.14, 0.34);
  // Det, der ligger fremme: regnskabsbog, mønter i stabler og en skålvægt.
  smooth(m, () => {
    for (const s of [-1, 1]) m.box([0.24, 0.03, 0.34], [-0.95 + s * 0.12, height + 0.025, z - 0.16], "plaster", color(0xddd0ac), 2);
    m.box([0.54, 0.02, 0.38], [-0.95, height + 0.008, z - 0.16], "plaster", color(0x6d2a22), 2);
    for (let i = 0; i < 7; i++) {
      const h = 0.04 + m.rng() * 0.12;
      m.lathe(0.86 + (i % 4) * 0.1, z - 0.12 - Math.floor(i / 4) * 0.1, [[0.036, height], [0.036, height + h], [0, height + h]], 9, "plaster", i % 3 ? GOLD : color(0xb9bcc0));
    }
    const [x, y] = [1.75, height];
    m.lathe(x, z - 0.14, [[0.12, y], [0.03, y + 0.05], [0.02, y + 0.42]], 9, "plaster", BRASS);
    m.beam([x - 0.24, y + 0.42, z - 0.14], [x + 0.24, y + 0.38, z - 0.14], 0.025, 0.03, BRASS, "plaster");
    for (const [s, h] of [[-1, 0.17], [1, 0.13]] as const) {
      m.lathe(x + s * 0.24, z - 0.14, [[0.02, y + h], [0.1, y + h + 0.04]], 10, "plaster", BRASS);
      m.lathe(x + s * 0.24, z - 0.14, [[0.1, y + h + 0.035], [0, y + h + 0.015]], 10, "plaster", GOLD);
      m.box([0.008, 0.24, 0.008], [x + s * 0.24, y + h + 0.13, z - 0.14], "plaster", BRASS);
    }
  });
}

function inside(t: Town) {
  const m = t.mason;
  // Ternet gulv af lyse og mørke fliser, og en rød løber fra døren til lugen.
  const [NX, NZ] = [10, 13];
  const [z0, z1] = [-INZ, D / 2 - T];
  for (let i = 0; i < NX; i++)
    for (let k = 0; k < NZ; k++) {
      const [x, z] = [-INX + (i * 2 * INX) / NX, z0 + (k * (z1 - z0)) / NZ];
      const [dx, dz] = [(2 * INX) / NX - 0.012, (z1 - z0) / NZ - 0.012];
      const shade = 0.88 + m.rng() * 0.2;
      m.poly([[x, 0.035, z], [x + dx, 0.035, z], [x + dx, 0.035, z + dz], [x, 0.035, z + dz]], (i + k) % 2 ? "slate" : "ashlar", (i + k) % 2 ? color(0x3d4144) : MARBLE, [0, 1, 0], [0, 0, 1], [shade, shade, shade, shade], [m.rng(), m.rng()]);
    }
  m.poly([[-INX, 0.028, z0], [INX, 0.028, z0], [INX, 0.028, z1], [-INX, 0.028, z1]], "plaster", color(0x2a2725), [0, 1, 0]);
  smooth(m, () => {
    const rug = (half: number, y: number, a: number, b: number, tint: Tint) => m.poly([[-half, y, a], [half, y, a], [half, y, b], [-half, y, b]], "plaster", tint, [0, 1, 0], [0, 0, 1]);
    rug(0.95, 0.042, 0.35, 5.7, color(0xa8803a));
    rug(0.86, 0.046, 0.44, 5.61, color(0x6e1f1e));
    rug(0.7, 0.05, 0.6, 5.45, color(0x84302a));
  });

  const walls: Array<readonly [Wall, number]> = [
    [new Wall(t, [INX, 0, z1], [0, 0, -1]), 2 * INX],
    [new Wall(t, [-INX, 0, z0], [0, 0, 1]), 2 * INX],
    [new Wall(t, [-INX, 0, z1], [1, 0, 0]), z1 - z0],
    [new Wall(t, [INX, 0, z0], [-1, 0, 0]), z1 - z0],
  ];
  walls.forEach(([w, wide], i) => {
    // Den første væg har døren i midten.
    const gaps: ReadonlyArray<readonly [number, number]> = i === 0 ? [[0, wide / 2 - DOOR.width / 2], [wide / 2 + DOOR.width / 2, wide]] : [[0, wide]];
    for (const [a, b] of gaps) {
      w.face(a, b, 0, TOP, "plaster", CREAM, 0.7, 0.75);
      w.slab(a, b, 0, 1.12, -0.02, 0.05, "boards", PANEL);
      w.slab(a, b, 0, 0.18, 0.05, 0.08, "timber", DARK, 0);
      w.slab(a, b, 1.12, 1.2, -0.02, 0.1, "timber", OAK, 0);
      const n = Math.max(1, Math.round((b - a) / 0.9));
      for (let k = 0; k <= n; k++) w.slab(Math.max(a, a + (k * (b - a)) / n - 0.045), Math.min(b, a + (k * (b - a)) / n + 0.045), 0.18, 1.12, 0.05, 0.075, "timber", OAK);
    }
    if (i === 0) w.face(wide / 2 - DOOR.width / 2, wide / 2 + DOOR.width / 2, DOOR.height, TOP, "plaster", CREAM);
    w.slab(0, wide, TOP - 0.22, TOP, -0.02, 0.16, "timber", OAK, 0);
  });
  for (const u of [INX - 3.2, INX + 3.2]) window_(walls[0]![0], u, 1.35, 1.1, 2.3, true);
  // De samme vinduer som udefra; bag skranken dækker hylderne for dem.
  for (const z of [3.9, 1.3]) {
    window_(walls[2]![0], z1 - z, 1.35, 1.05, 2.4, true);
    window_(walls[3]![0], z - z0, 1.35, 1.05, 2.4, true);
  }

  // Kassetteloft.
  m.poly([[-INX, TOP, z0], [INX, TOP, z0], [INX, TOP, z1], [-INX, TOP, z1]], "plaster", CREAM, [0, -1, 0], [0, 0, 1], [0.8, 0.8, 0.8, 0.8]);
  for (const x of [-3.2, -1.07, 1.07, 3.2]) m.box([0.2, 0.2, z1 - z0], [x, TOP - 0.09, (z0 + z1) / 2], "timber", OAK, 2);
  for (let k = 1; k < 6; k++) m.box([2 * INX, 0.17, 0.18], [0, TOP - 0.075, z0 + (k * (z1 - z0)) / 6], "timber", OAK, 0);

  for (const [x, z] of piers) {
    m.box([0.62, 0.3, 0.62], [x, 0.15, z], "ashlar", STONE);
    m.lathe(x, z, [[0.28, 0.3], [0.25, 0.42], [0.25, 1.4], [0.22, TOP - 0.62], [0.27, TOP - 0.56], [0.24, TOP - 0.5], [0.33, TOP - 0.36]], 16, "ashlar", MARBLE, 0, [0.8, 0.9, 1, 1, 0.9, 0.85, 1]);
    m.box([0.68, 0.18, 0.68], [x, TOP - 0.27, z], "ashlar", PALE);
  }
  for (const [x, z] of benches) {
    m.box([0.46, 0.07, 1.9], [x, 0.46, z], "boards", OAK, 2);
    for (const dz of [-0.75, 0.75]) m.box([0.4, 0.44, 0.1], [x, 0.22, z + dz], "timber", PANEL);
    smooth(m, () => m.box([0.4, 0.06, 1.8], [x, 0.52, z], "plaster", color(0x6e1f1e), 2));
  }

  teller(t);
  vault(m);
  for (const s of [-1, 1]) shelves(m, s);
  chest(m, -2.6, -4.9, 0.25);
  chest(m, 2.75, -4.8, -0.3);
  sack(m, -3.45, 0.04, -5, 0.9);
  sack(m, -3.6, 0.04, -4.4, 0.8);
  sack(m, 3.65, 0.04, -4.9, 0.95);
  coins(m, -3.1, 0.04, -4.1, 0.24, 0.13);

  // Lysekronen, lamperne på gitteret og den over hvælvingen. Flammerne selv er i layoutet.
  const [[lx, ly, lz], ...lamps] = lights;
  m.box([0.04, TOP - ly - 0.3, 0.04], [lx, (TOP + ly + 0.3) / 2, lz], "timber", IRON);
  smooth(m, () => {
    m.lathe(lx, lz, [[0, ly - 0.16], [0.1, ly - 0.1], [0.12, ly - 0.02], [0.05, ly - 0.02]], 10, "plaster", BRASS);
    for (let i = 0; i < 24; i++) {
      const p = (k: number): V3 => [lx + Math.cos((k / 24) * 6.2832) * 0.85, ly, lz + Math.sin((k / 24) * 6.2832) * 0.85];
      m.beam(p(i), p(i + 1), 0.05, 0.08, BRASS, "plaster");
      if (i % 6 === 0) {
        m.beam(p(i), [lx, ly + 0.55, lz], 0.025, 0.025, IRON, "plaster");
        m.beam(p(i), [lx, ly - 0.06, lz], 0.03, 0.03, BRASS, "plaster");
      }
    }
  });
  for (let i = 0; i < 8; i++) candle(t, lx + Math.cos((i / 8) * 6.2832 + 0.2) * 0.85, ly + 0.04, lz + Math.sin((i / 8) * 6.2832 + 0.2) * 0.85, 0.16);
  for (const [x, y, z] of lamps) {
    smooth(m, () => m.lathe(x, z, [[0.03, y - 0.1], [0.11, y - 0.06], [0.12, y - 0.02], [0.04, y - 0.02]], 10, "plaster", BRASS));
    candle(t, x, y - 0.03, z, 0.1);
    if (z < -4) m.beam([x, y - 0.06, z], [x, y - 0.02, -INZ], 0.05, 0.05, IRON);
  }
}

/** `dry` er en celle for sig til alt indenfor: der bliver hverken vådt eller lægger sig sne. */
export function buildBank(t: Town, dry: Town, b: FloddalPlan.TownBuilding) {
  const p = buildingPlace(b);
  for (const c of [t, dry]) c.mason.place(p.x, p.y, p.z, p.rotY);
  outside(t);
  inside(dry);
}

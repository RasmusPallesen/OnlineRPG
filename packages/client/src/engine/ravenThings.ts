import * as THREE from "three";
import { CAMP_THINGS, RAVEN_PLACES, RAVEN_THINGS, type CampThingKind, type RavenThingKind, ravenHeight } from "@onlinerpg/shared";
import { Mason, type V3, archMaterial, vec } from "./architecture";
import { CAMP } from "./campThings";
import { ChimneySmoke } from "./chimneySmoke";
import type { Town } from "./floddalHouses";
import { seedOf } from "./floddalHouses";
import { BUILD, DARK, IRON, MOSSY, PALE, WOOD, c, cloth } from "./floddalThings";
import { glassMaterial, paneGlow, paneMesh } from "./floddalTown";
import { bat } from "./ravenCastle";

/**
 * Skovbrynets ting (6.197): Skovvagtens bjælkehus, gærdet og udkigstårnet, husenes bannere og tømmerpladsen. Mures som
 * tingene i Floddal; pladserne og kollisionen står i shared/world/ravenCamp.ts.
 */
const LOG = c(0x77604a);
const BARK = c(0x7d6a56);
/** Nyskåret ved. */
const FRESH = c(0xc9a06a);
const ROT = c(0x1c1512);
const SHINGLE = c(0x5d5346);
const BLACK = c(0x101014);
const TAU = Math.PI * 2;

/** En rund stamme fra punkt til punkt med lyst endetræ. */
function trunk(m: Mason, from: V3, to: V3, r: number, r2 = r, tint = BARK, ends = FRESH, sides = 8) {
  const u = vec.unit(vec.sub(to, from));
  const a = vec.unit(vec.cross(Math.abs(u[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], u));
  const b = vec.cross(u, a);
  const rim = (p: V3, q: number, i: number): V3 => vec.add(vec.add(p, a, Math.cos((i / sides) * TAU) * q), b, Math.sin((i / sides) * TAU) * q);
  const shade = 0.84 + m.rng() * 0.3;
  for (let i = 0; i < sides; i++) {
    const mid = ((i + 0.5) / sides) * TAU;
    const out = vec.add(vec.add([0, 0, 0], a, Math.cos(mid)), b, Math.sin(mid));
    const k = shade * (out[1] < -0.3 ? 0.62 : 1);
    m.poly([rim(from, r, i), rim(from, r, i + 1), rim(to, r2, i + 1), rim(to, r2, i)], "timber", tint, out, u, [k, k, k, k], [i * 0.21, shade]);
  }
  const disc = (p: V3, q: number, out: V3) => m.poly(Array.from({ length: sides }, (_, i) => rim(p, q, i)), "timber", ends, out, a);
  disc(from, r, [-u[0], -u[1], -u[2]]);
  disc(to, r2, u);
}

/** Et hus af liggende stammer: `w` x `d` med væghøjden `h`, sadeltag med rygning langs x, dør og vinduer på forsiden. */
function cabin(t: Town, w: number, d: number, h: number, rise: number, windows: readonly number[], porch: number) {
  const m = t.mason;
  const r = 0.16;
  const [hx, hz] = [w / 2 - 0.25, d / 2 - 0.25 - porch / 2];
  const z0 = -porch / 2;
  // Sokkel af kampesten.
  for (const s of [-1, 1]) {
    m.box([w, 0.9, 0.4], [0, -0.2, z0 + s * hz], "rubble", MOSSY, 0);
    m.box([0.4, 0.9, d - porch], [s * hx, -0.2, z0], "rubble", MOSSY, 2);
  }
  m.box([w - 0.6, h, d - porch - 0.6], [0, h / 2, z0], "plaster", c(0x17110c));
  for (let y = 0.4, i = 0; y < h; y += r * 1.86, i++) {
    for (const s of [-1, 1]) {
      trunk(m, [-hx - 0.28, y, z0 + s * hz], [hx + 0.28, y, z0 + s * hz], r, r, LOG, PALE, 6);
      trunk(m, [s * hx, y + r * 0.93, z0 - hz - 0.28], [s * hx, y + r * 0.93, z0 + hz + 0.28], r, r, LOG, PALE, 6);
    }
  }
  // Gavlene af stående brædder og taget af spån.
  const eave = h + 0.1;
  const over = 0.55;
  const front = z0 + hz + porch + over;
  const back = z0 - hz - over;
  const ridge = eave + rise;
  for (const s of [-1, 1]) m.poly([[s * hx, eave, z0 - hz], [s * hx, eave, z0 + hz], [s * hx, ridge - 0.1, z0]], "boards", PALE, [s, 0, 0]);
  const roofAt = (z: number) => (z > z0 ? ridge - ((z - z0) / (z0 + hz - z0)) * rise : ridge - ((z0 - z) / hz) * rise);
  const rows = 6;
  for (const [a, b] of [[z0, front], [z0, back]] as const)
    for (let i = 0; i < rows; i++) {
      const [za, zb] = [a + ((b - a) * i) / rows, a + ((b - a) * (i + 1.12)) / rows];
      // Svalegangens tag er fladere end resten.
      const y = (z: number) => (z > z0 + hz ? eave - (z - z0 - hz) * 0.28 : roofAt(z));
      const s = Math.sign(b - a);
      const lift = 0.06;
      const mossy = SHINGLE.clone().lerp(c(0x56613a), m.rng() * 0.5);
      for (const [dy, out] of [[lift, 1], [-0.1, -1]] as const)
        m.poly([[-w / 2 - 0.45, y(za) + dy, za], [w / 2 + 0.45, y(za) + dy, za], [w / 2 + 0.45, y(zb) + dy + 0.05, zb], [-w / 2 - 0.45, y(zb) + dy + 0.05, zb]], out > 0 ? "slate" : "boards", out > 0 ? mossy : DARK, [0, out, s * 0.6 * out], [0, 1, -s], out > 0 ? undefined : [0.5, 0.5, 0.5, 0.5]);
    }
  for (const s of [-1, 1]) for (const e of [front, back]) m.beam([s * (w / 2 + 0.45), ridge + 0.02, z0], [s * (w / 2 + 0.45), e === back ? roofAt(back) : eave - (front - z0 - hz) * 0.28, e], 0.08, 0.26, WOOD);
  m.beam([-w / 2 - 0.5, ridge + 0.1, z0], [w / 2 + 0.5, ridge + 0.1, z0], 0.24, 0.14, WOOD);
  // Døren og vinduerne.
  const face = z0 + hz + r + 0.02;
  m.box([1.05, 2, 0.08], [0, 1.25, face], "boards", WOOD);
  for (const x of [-0.6, 0.6]) m.box([0.14, 2.2, 0.16], [x, 1.3, face], "timber", DARK);
  m.box([1.5, 0.16, 0.18], [0, 2.36, face], "timber", DARK, 0);
  for (const y of [0.75, 1.7]) m.box([0.9, 0.07, 0.11], [0, y, face + 0.02], "timber", IRON, 0);
  const pane = (at: V3, side: V3, out: V3, lit: number) => {
    const p = (a: number, y: number): V3 => m.world([at[0] + side[0] * a + out[0] * 0.05, at[1] + y, at[2] + side[2] * a + out[2] * 0.05]);
    const [o, n] = [m.world([0, 0, 0]), m.world(out)];
    t.panes.push({ corners: [p(-0.38, -0.36), p(0.38, -0.36), p(0.38, 0.36), p(-0.38, 0.36)], normal: [n[0] - o[0], 0, n[2] - o[2]], lit });
    for (const s of [-1, 1]) {
      m.box([side[0] ? 0.12 : 0.14, 1, side[0] ? 0.14 : 0.12], [at[0] + side[0] * s * 0.46, at[1], at[2] + side[2] * s * 0.46], "timber", DARK);
      m.box([side[0] ? 1.1 : 0.14, 0.12, side[0] ? 0.14 : 1.1], [at[0], at[1] + s * 0.44, at[2]], "timber", DARK, side[0] ? 0 : 2);
    }
  };
  for (const x of windows) pane([x, 1.6, face], [1, 0, 0], [0, 0, 1], 0.95);
  for (const s of [-1, 1]) pane([s * (hx + r + 0.02), 1.6, z0], [0, 0, 1], [s, 0, 0], 0.7);
  if (porch > 0) {
    m.box([w, 0.14, porch + 0.3], [0, 0.12, z0 + hz + porch / 2 + 0.2], "boards", PALE, 0);
    for (const x of [-w / 2 + 0.2, -1.3, 1.3, w / 2 - 0.2]) trunk(m, [x, -0.3, front - 0.35], [x, eave - 0.42, front - 0.35], 0.1, 0.09, LOG);
    for (const s of [-1, 1]) for (const y of [0.55, 0.95]) m.beam([s * 1.3, y, front - 0.35], [s * (w / 2 - 0.2), y, front - 0.35], 0.07, 0.07, WOOD);
  }
  // Skorsten af kampesten.
  const cx = -hx * 0.55;
  m.box([0.9, ridge + 1.1, 0.8], [cx, (ridge + 1.1) / 2, z0 - hz * 0.45], "rubble", MOSSY);
  m.box([1.06, 0.18, 0.96], [cx, ridge + 1.1, z0 - hz * 0.45], "rubble", MOSSY);
  t.smoke.push(m.world([cx, ridge + 1.4, z0 - hz * 0.45]));
}

/** Et banner på en stage med en tværstang; `emblem` tegner mærket midt på dugen. */
function banner(m: Mason, tint: THREE.Color, edge: THREE.Color, emblem: (z: number) => void) {
  trunk(m, [0, -0.3, 0], [0, 4.3, 0], 0.07, 0.05, WOOD);
  m.lathe(0, 0, [[0.34, -0.1], [0.28, 0.18], [0, 0.28]], 7, "rubble", MOSSY);
  m.beam([-0.62, 3.95, 0.07], [0.62, 3.95, 0.07], 0.06, 0.06, WOOD);
  const row = (y: number): [V3, V3] => [[-0.52, y, 0.1 + 0.03 * Math.sin(y * 4)], [0.52, y, 0.1 + 0.03 * Math.sin(y * 4 + 1)]];
  for (let i = 0; i < 4; i++) {
    const [a, b] = [row(3.92 - i * 0.5), row(3.92 - (i + 1) * 0.5)];
    cloth(m, [a[0], a[1], b[1], b[0]], i === 3 ? edge : tint, [0, 0, 1]);
  }
  const [l, r] = row(1.92);
  cloth(m, [l, [0, 1.92, 0.1], [-0.26, 1.55, 0.1]], edge, [0, 0, 1]);
  cloth(m, [[0, 1.92, 0.1], r, [0.26, 1.55, 0.1]], edge, [0, 0, 1]);
  emblem(0.16);
}
/** En flad skive eller stjerne på et banner. */
function badge(m: Mason, n: number, y: number, z: number, out: number, dip: number, tint: THREE.Color) {
  const p = (i: number): V3 => [Math.sin((i / n) * TAU) * (i % 2 ? dip : out), y + Math.cos((i / n) * TAU) * (i % 2 ? dip : out), z];
  for (let i = 0; i < n; i++) m.poly([[0, y, z], p(i), p(i + 1)], "plaster", tint, [0, 0, 1]);
}

/** En økse, der læner sig op ad stativet. */
function axe(m: Mason, x: number) {
  m.beam([x, 0.02, 0.2], [x, 1.05, -0.02], 0.045, 0.055, PALE);
  const edge = (y: number, d: number): V3 => [x + d, y, 0.02];
  for (const s of [-1, 1]) m.poly([edge(1.02, -0.05), edge(1.08, 0.2), edge(0.8, 0.2), edge(0.9, -0.05)].map(([a, b, z]): V3 => [a, b, z + s * 0.02]), "plaster", c(0x8c9096), [0, 0, s]);
}

/** En ravn med næbbet mod +z. */
function raven(m: Mason, y: number) {
  const body: ReadonlyArray<readonly [r: number, z: number, y: number]> = [[0, -0.3, 0.02], [0.06, -0.24, 0.05], [0.105, -0.06, 0.13], [0.1, 0.07, 0.2], [0.06, 0.13, 0.29], [0.065, 0.17, 0.34], [0.045, 0.23, 0.345], [0, 0.34, 0.31]];
  const at = (k: number, i: number): V3 => [Math.cos((i / 7) * TAU) * body[k]![0], y + body[k]![2] + Math.sin((i / 7) * TAU) * body[k]![0] * 1.1, body[k]![1]];
  for (let k = 1; k < body.length; k++)
    for (let i = 0; i < 7; i++) {
      const a = ((i + 0.5) / 7) * TAU;
      const pts = [at(k - 1, i), at(k - 1, i + 1), at(k, i + 1), at(k, i)];
      m.poly(body[k - 1]![0] === 0 ? pts.slice(1) : body[k]![0] === 0 ? pts.slice(0, 3) : pts, "plaster", k > 6 ? c(0x2a2a2c) : BLACK, [Math.cos(a), Math.sin(a), 0]);
    }
  // Vingerne ligger langs kroppen, og halen stikker ud bagtil.
  for (const s of [-1, 1]) m.poly([[s * 0.1, y + 0.24, 0.08], [s * 0.125, y + 0.1, 0], [s * 0.05, y + 0.02, -0.36], [s * 0.08, y + 0.17, -0.1]], "plaster", c(0x17171d), [s, 0.3, 0]);
  m.box([0.1, 0.02, 0.24], [0, y + 0.02, -0.36], "plaster", BLACK, 2);
  for (const s of [-1, 1]) {
    m.beam([s * 0.035, y, 0], [s * 0.035, y + 0.08, 0], 0.016, 0.016, IRON);
    m.box([0.012, 0.014, 0.014], [s * 0.05, y + 0.37, 0.19], "plaster", c(0xd8c9a0));
  }
}

function stump(m: Mason, r: number, h: number, heart: boolean) {
  m.lathe(0, 0, [[r * 1.28, -0.25], [r * 1.08, h * 0.3], [r, h]], 13, "timber", BARK, 0.3, [0.6, 0.9, 1]);
  m.lathe(0, 0, [[r, h], [r * 0.55, h + 0.02], [0, h + 0.03]], 13, "timber", FRESH, 0.3);
  // Den sorte ring.
  if (heart) m.lathe(0, 0, [[r * 0.5, h + 0.028], [r * 0.42, h + 0.034]], 13, "plaster", ROT, 0.3);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + m.rng();
    m.beam([Math.cos(a) * r * 0.9, 0.22, Math.sin(a) * r * 0.9], [Math.cos(a) * r * 1.5, -0.12, Math.sin(a) * r * 1.5], 0.3, 0.26, BARK);
  }
}

const RAVEN: Record<RavenThingKind, (t: Town) => void> = {
  lodge: (t) => cabin(t, 8.2, 6.2, 2.7, 2.1, [-2.6, 2.6], 1.5),
  log_hut: (t) => cabin(t, 4.6, 4.2, 2.3, 1.6, [1.35], 0),
  stockade({ mason: m }) {
    for (let i = 0; i < 12; i++) {
      const x = -2.05 + i * 0.37;
      const h = 1.55 + m.rng() * 0.4;
      const lean = (m.rng() - 0.5) * 0.08;
      trunk(m, [x, -0.4, 0], [x + lean, h, 0], 0.17, 0.15, LOG, PALE, 6);
      m.lathe(x + lean, 0, [[0.15, h - 0.01], [0, h + 0.28]], 6, "timber", FRESH, 0, [0.8, 1]);
    }
    for (const y of [0.5, 1.25]) trunk(m, [-2.15, y, -0.24], [2.15, y, -0.24], 0.08, 0.07, WOOD, PALE, 6);
  },
  lookout({ mason: m }) {
    const deck = 4.6;
    const posts = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (const [a, b] of posts) trunk(m, [a * 1.3, -0.4, b * 1.3], [a * 1.05, 6.7, b * 1.05], 0.15, 0.11, LOG);
    posts.forEach((a, i) => {
      const b = posts[(i + 1) % 4]!;
      for (const [y, q] of [[0.4, 1.27], [2.4, 1.2]] as const) m.beam([a[0] * q, y, a[1] * q], [b[0] * (q - 0.06), y + 1.9, b[1] * (q - 0.06)], 0.1, 0.1, WOOD);
      for (const y of [deck + 0.5, deck + 1]) m.beam([a[0] * 1.3, y, a[1] * 1.3], [b[0] * 1.3, y, b[1] * 1.3], 0.09, 0.09, WOOD);
      const out: V3 = [a[0] + b[0], 1.6, a[1] + b[1]];
      const roofEdge: V3[] = [[a[0] * 1.7, 6.5, a[1] * 1.7], [b[0] * 1.7, 6.5, b[1] * 1.7], [0, 7.7, 0]];
      m.poly(roofEdge, "slate", SHINGLE, out);
      m.poly(roofEdge.map(([x, y, z]): V3 => [x, y - 0.06, z]), "boards", DARK, [-out[0], -1.6, -out[2]]);
    });
    m.box([2.9, 0.14, 2.9], [0, deck, 0], "boards", PALE, 0);
    for (const s of [-1, 1]) m.beam([s * 0.28, -0.1, 1.95], [s * 0.28, deck + 0.9, 1.5], 0.08, 0.08, WOOD);
    for (let y = 0.35; y < deck + 0.3; y += 0.4) m.beam([-0.32, y, 1.91 - y * 0.082], [0.32, y, 1.91 - y * 0.082], 0.05, 0.05, PALE);
    // Klokken, man slår på, når nogen mangler.
    m.lathe(0, 0.7, [[0.2, 5.75], [0.15, 5.95], [0.11, 6.12], [0, 6.16]], 10, "timber", c(0x8a6a35));
    m.beam([0, 6.15, 0.7], [0, 6.55, 0.7], 0.03, 0.03, IRON);
  },
  banner_dragon: ({ mason: m }) => banner(m, c(0x8c2f1c), c(0xc98a2e), (z) => {
    // En stiliseret flamme med tre tunger.
    for (const [x, h] of [[-0.17, 0.5], [0.17, 0.56], [0, 0.95]] as const) m.poly([[x - 0.13, 2.75, z], [x + 0.13, 2.75, z], [x + 0.04, 2.75 + h, z]], "plaster", c(0xe3b04a), [0, 0, 1]);
  }),
  banner_light: ({ mason: m }) => banner(m, c(0xe3dcc4), c(0xc9a544), (z) => badge(m, 16, 3.05, z, 0.38, 0.19, c(0xd19c2c))),
  banner_guild: ({ mason: m }) => banner(m, c(0x2f5044), c(0x1d2f29), (z) => {
    badge(m, 12, 3.05, z, 0.3, 0.29, c(0xb9a45c));
    m.poly([[-0.1, 2.95, z + 0.01], [0.1, 2.95, z + 0.01], [0.1, 3.15, z + 0.01], [-0.1, 3.15, z + 0.01]], "plaster", c(0x1d2f29), [0, 0, 1]);
  }),
  banner_blood: ({ mason: m }) => banner(m, c(0x3b1230), c(0x6e1526), (z) => bat(m, [0, 3.05, z], 0.25)),
  log_stack({ mason: m }) {
    const r = 0.3;
    for (let row = 0; row < 3; row++)
      for (let i = 0; i < 5 - row; i++) {
        const x = (i - (4 - row) / 2) * r * 2.08;
        const end = 2.55 + m.rng() * 0.35;
        trunk(m, [x, r + 0.08 + row * r * 1.78, -end], [x, r + 0.08 + row * r * 1.78, 2.55 + m.rng() * 0.3], r * (0.92 + m.rng() * 0.1), r * 0.86);
      }
    for (const s of [-1, 1]) for (const z of [-1.7, 1.7]) m.beam([s * 1.66, -0.3, z], [s * 1.72, 1.3, z], 0.13, 0.13, WOOD);
    for (const z of [-1.7, 1.7]) m.box([3.3, 0.14, 0.18], [0, 0.03, z], "timber", DARK, 0);
  },
  felled_oak({ mason: m }) {
    trunk(m, [0, 0.72, 4.6], [0.1, 0.62, -3.2], 0.86, 0.56, BARK, FRESH, 11);
    // Den sorte ring går hele vejen igennem.
    m.poly(Array.from({ length: 11 }, (_, i): V3 => [Math.cos((i / 11) * TAU) * 0.36, 0.72 + Math.sin((i / 11) * TAU) * 0.36, 4.612]), "plaster", ROT, [0, 0, 1]);
    m.poly(Array.from({ length: 11 }, (_, i): V3 => [Math.cos((i / 11) * TAU) * 0.27, 0.72 + Math.sin((i / 11) * TAU) * 0.27, 4.622]), "timber", FRESH, [0, 0, 1]);
    for (const [z, dx, dy, dz, r] of [[-1.6, 1.3, 1.1, -1.4, 0.24], [-2.8, -1.1, 0.5, -1.9, 0.3], [-3, 0.7, 1.4, -1.8, 0.26], [0.4, -0.5, 0.75, -0.5, 0.2]] as const) trunk(m, [0, 0.8, z], [dx, 0.8 + dy, z + dz], r, r * 0.55);
    for (let i = 0; i < 9; i++) m.box([0.18 + m.rng() * 0.2, 0.05, 0.1], [(m.rng() - 0.5) * 2.4, 0.04, 4.5 + m.rng() * 1.2], "timber", FRESH, 0, m.rng() * 3);
  },
  oak_stump: ({ mason: m }) => stump(m, 1.1, 0.62, true),
  saw_trestle({ mason: m }) {
    for (const z of [-1.2, 1.2]) for (const s of [-1, 1]) m.beam([s * 0.6, -0.1, z], [s * -0.2, 1.05, z], 0.12, 0.12, WOOD);
    trunk(m, [0, 0.98, -1.8], [0, 0.98, 1.75], 0.24, 0.21);
    // Saven sidder stadig i snittet.
    for (const s of [-1, 1]) m.poly([[-0.75, 1.02, 0.3 + s * 0.008], [0.75, 1.02, 0.3 + s * 0.008], [0.7, 1.2, 0.3 + s * 0.008], [-0.7, 1.2, 0.3 + s * 0.008]], "plaster", c(0x7d8288), [0, 0, s]);
    for (const s of [-1, 1]) m.beam([s * 0.75, 0.98, 0.3], [s * 0.75, 1.36, 0.3], 0.05, 0.05, PALE);
    m.lathe(0, 0.3, [[0.55, -0.02], [0.3, 0.08], [0, 0.12]], 9, "thatch", FRESH);
  },
  axe_row({ mason: m }) {
    for (const s of [-1, 0, 1]) m.beam([s * 2, -0.2, -0.05], [s * 2, 1, -0.05], 0.1, 0.1, WOOD);
    m.beam([-2.1, 0.92, -0.05], [2.1, 0.92, -0.05], 0.09, 0.09, WOOD);
    // Syv økser og én tom plads.
    for (let i = 0; i < 7; i++) axe(m, -1.72 + i * 0.49);
  },
  porridge_stump({ mason: m }) {
    stump(m, 0.36, 0.42, false);
    m.lathe(0, 0, [[0.09, 0.45], [0.17, 0.52], [0.18, 0.56], [0.14, 0.55], [0, 0.53]], 10, "timber", PALE);
    m.beam([0.05, 0.55, 0.02], [0.26, 0.66, 0.1], 0.02, 0.03, WOOD);
  },
  raven_post({ mason: m }) {
    m.box([0.56, 1.7, 0.36], [0, 0.5, 0], "ashlar", c(0x8b8780), 2, 0.05);
    m.box([0.64, 0.14, 0.44], [0, 1.4, 0], "ashlar", c(0x9a958c), 0, 0.05);
    bat(m, [0, 0.9, 0.2], 0.12);
    raven(m, 1.47);
  },
};

/** Skovvagtens lejr, tømmerpladsen og milepælen i Ravneskoven: ét net pr. sted, ruder med lys om aftenen og røg. */
export class RavenCamps {
  readonly object = new THREE.Group();
  private readonly walls = archMaterial();
  private readonly glow = { night: { value: 0 }, fire: { value: 1 } };
  private readonly glass = glassMaterial(this.glow);
  private readonly smoke: ChimneySmoke;

  constructor() {
    this.object.name = "raven-camps";
    const smoke: V3[] = [];
    for (const { id, spots } of RAVEN_PLACES) {
      const town: Town = { mason: new Mason(seedOf(id)), panes: [], signs: [], smoke };
      for (const { kind, x, z, rotY } of spots) {
        const y = ravenHeight(x, z);
        town.mason.place(x, y, z, rotY);
        if (kind in RAVEN_THINGS) RAVEN[kind as RavenThingKind](town);
        else if (kind in CAMP_THINGS) CAMP[kind as CampThingKind](town.mason);
        else BUILD[kind as keyof typeof BUILD](town.mason);
        if (kind === "campfire") smoke.push([x, y + 1.1, z]);
      }
      this.object.add(town.mason.build(this.walls));
      if (town.panes.length > 0) this.object.add(paneMesh(town.panes, this.glass));
    }
    this.smoke = new ChimneySmoke(smoke);
    this.object.add(this.smoke.object);
  }

  update(time: number, day: number, wind: number, light: THREE.Color, pixels: number) {
    this.glow.night.value = paneGlow(time, day);
    this.smoke.update(time, wind, light, pixels);
  }

  dispose() {
    this.smoke.dispose();
    this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.glass.map?.dispose();
    this.glass.dispose();
    this.walls.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

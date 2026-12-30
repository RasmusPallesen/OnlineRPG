import { FORT, FORT_GATES, FORT_HOUSES, FORT_TOWERS, FORT_WALL, FORT_WALLS, HOUSE_DOOR, HOUSE_WALL, SIDE_ROT, type FortHouse, toTown, valleyHeight } from "@onlinerpg/shared";
import type { Mason, V3 } from "./architecture";
import type { Town } from "./floddalHouses";
import { DARK, IRON, WOOD, c, cloth } from "./floddalThings";
import { skull } from "./orcThings";

/**
 * Jernborgen (6.155): mure af hele stammer på en fod af brudsten, tårne med skindtage, og tre huse af planker. Målene
 * er de samme som kollisionens (shared/world/fort.ts); dørene bygges i doors.ts, fordi de bevæger sig.
 */
const RAW = c(0x54432f);
const LOG = [0x5d4a35, 0x4f3e2d, 0x67523a, 0x493a2c];
const FOOT = c(0x75706a);
const HIDE = [0x5c4430, 0x4d3a2a, 0x68503a];
const BLOOD = c(0x6e1f18);
const EARTH = c(0x5b4937);

/** En mur langs lokal x fra 0 til `long`; ydersiden vender mod +z. */
function wall(m: Mason, long: number, height: number, outer: boolean) {
  const T = FORT_WALL.thick;
  // Foden: brudsten i stykker, så fugerne ikke bliver ens hele vejen.
  for (let x = 0; x < long; x += 4) {
    const w = Math.min(4, long - x);
    m.box([w, 1.5 + m.rng() * 0.12, T + 0.3 + m.rng() * 0.08], [x + w / 2, 0.1, 0], "rubble", FOOT, 1, 0, 0.9);
  }
  // Stammerne: to rækker forskudt for hinanden, spidse foroven.
  const step = 0.52;
  const n = Math.max(1, Math.round(long / step));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) * long) / n;
    const h = height + (m.rng() - 0.4) * 0.5;
    const r = 0.27 + m.rng() * 0.04;
    m.lathe(x, i % 2 ? 0.12 : -0.12, [[r, 0.6], [r * 0.96, h - 0.6], [0, h + 0.15]], 7, "timber", c(LOG[Math.floor(m.rng() * LOG.length)]!), m.rng() * 6, [0.65, 1, 1.1]);
  }
  for (const y of [1.9, height - 1.3]) for (const s of [-1, 1]) m.beam([0, y, s * 0.42], [long, y + (m.rng() - 0.5) * 0.1, s * 0.42], 0.16, 0.2, DARK);
  if (!outer) return;
  // Vægtergangen på indersiden.
  for (let x = 0; x < long; x += 3.2) {
    const w = Math.min(3.2, long - x);
    m.box([w - 0.03, 0.1, 1.3], [x + w / 2, height - 1.7, -1.25], "boards", RAW, 0);
    m.beam([x + w / 2, height - 3, -0.4], [x + w / 2, height - 1.8, -1.75], 0.14, 0.14, WOOD);
    // Skjolde og kranier på ydersiden, her og der.
    if (m.rng() < 0.3) skull(m, x + w / 2, height - 1.5, 0.5, 1.1, m.rng() < 0.4);
    else if (m.rng() < 0.3) shield(m, x + w / 2, height - 2.1, 0.52);
  }
}
function shield(m: Mason, x: number, y: number, z: number) {
  const ring = (r: number, d: number): V3[] => Array.from({ length: 9 }, (_, i): V3 => [x + Math.cos((i / 9) * 6.2832) * r, y + Math.sin((i / 9) * 6.2832) * r, z + d]);
  m.poly(ring(0.52, 0), "boards", m.rng() < 0.5 ? BLOOD : c(0x3c352c), [0, 0, 1]);
  m.poly(ring(0.15, 0.05), "plaster", IRON, [0, 0, 1]);
  const edge = ring(0.52, 0.01);
  for (let i = 0; i < 9; i++) m.beam(edge[i]!, edge[(i + 1) % 9]!, 0.07, 0.05, IRON, "timber", [0, 0, 1]);
}

/** Tårnet: en kasse af stammer, en platform med brystværn og et spidst tag af skind. */
function tower(m: Mason, size: number, height: number) {
  const r = size / 2;
  const deck = height - 2.9;
  m.box([size + 0.2, 2, size + 0.2], [0, 0.4, 0], "rubble", FOOT, 1, 0, 0.9);
  const n = Math.round(size / 0.5);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
    for (let i = 0; i <= n; i++) {
      const t = (i / n - 0.5) * (size - 0.4);
      const [x, z] = [dx * (r - 0.2) + (dx ? 0 : t), dz * (r - 0.2) + (dz ? 0 : t)];
      m.lathe(x, z, [[0.27, 1], [0.26, deck + 0.9 + m.rng() * 0.25], [0, deck + 1.4]], 6, "timber", c(LOG[Math.floor(m.rng() * LOG.length)]!), m.rng() * 6, [0.7, 1, 1.1]);
    }
  m.box([size + 0.9, 0.18, size + 0.9], [0, deck, 0], "boards", RAW, 0);
  for (const y of [2.6, deck - 0.4]) {
    for (const s of [-1, 1]) {
      m.beam([-r - 0.15, y, s * (r + 0.02)], [r + 0.15, y, s * (r + 0.02)], 0.16, 0.2, DARK);
      m.beam([s * (r + 0.02), y, -r - 0.15], [s * (r + 0.02), y, r + 0.15], 0.16, 0.2, DARK);
    }
  }
  const posts = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  for (const [a, b] of posts) m.beam([a * (r + 0.2), deck, b * (r + 0.2)], [a * (r + 0.1), height - 0.3, b * (r + 0.1)], 0.18, 0.18, WOOD);
  const eave = r + 0.7;
  for (let i = 0; i < 4; i++) {
    const [a, b] = [posts[i]!, posts[(i + 1) % 4]!];
    const out: V3 = [(a[0] + b[0]) / 2, 0.8, (a[1] + b[1]) / 2];
    cloth(m, [[a[0] * eave, height - 0.55, a[1] * eave], [b[0] * eave, height - 0.55, b[1] * eave], [0, height + 1.3, 0]], c(HIDE[i % HIDE.length]!), out);
  }
  skull(m, 0, height + 1.2, 0, 1.6, true);
}

/** Et hus af planker med tørvetag; indeni er der spær og stolper. Døren sidder på siden mod lokal +z. */
function house(m: Mason, h: FortHouse) {
  const turned = h.door[1] === "x";
  const [w, d] = turned ? [h.sz, h.sx] : [h.sx, h.sz];
  const t = HOUSE_WALL;
  const H = h.height;
  const gap = HOUSE_DOOR.width / 2;
  const planks = (x0: number, x1: number, z: number, y0: number, y1: number, face: 1 | -1) => {
    const n = Math.max(1, Math.round((x1 - x0) / 0.36));
    for (let i = 0; i < n; i++) m.box([(x1 - x0) / n - 0.015, y1 - y0, t * (0.86 + m.rng() * 0.14)], [x0 + ((i + 0.5) * (x1 - x0)) / n, (y0 + y1) / 2, z], "boards", c(LOG[Math.floor(m.rng() * LOG.length)]!), 1, 0, face === 1 ? 1 : 0.95);
  };
  const front = d / 2 - t / 2;
  planks(-w / 2, -gap, front, 0.3, H, 1);
  planks(gap, w / 2, front, 0.3, H, 1);
  planks(-gap, gap, front, HOUSE_DOOR.height, H, 1);
  planks(-w / 2, w / 2, -front, 0.3, H, -1);
  for (const s of [-1, 1]) {
    const n = Math.round((d - 2 * t) / 0.36);
    for (let i = 0; i < n; i++) m.box([t * (0.86 + m.rng() * 0.14), H - 0.3, (d - 2 * t) / n - 0.015], [s * (w / 2 - t / 2), (H + 0.3) / 2, -d / 2 + t + ((i + 0.5) * (d - 2 * t)) / n], "boards", c(LOG[Math.floor(m.rng() * LOG.length)]!), 1);
    // Foden af sten; åben ved døren.
    m.box([t + 0.2, 0.8, d + 0.2], [s * (w / 2 - t / 2), 0.05, 0], "rubble", FOOT);
    m.box([w / 2 - gap, 0.8, t + 0.2], [s * (gap + (w / 2 - gap) / 2), 0.05, front], "rubble", FOOT);
    // Dørkarmen med stødtænder.
    m.box([0.24, HOUSE_DOOR.height, t + 0.16], [s * (gap + 0.1), HOUSE_DOOR.height / 2, front], "timber", DARK);
    m.beam([s * (gap + 0.3), 0.2, d / 2 + 0.25], [s * (gap - 0.4), HOUSE_DOOR.height + 0.75, d / 2 + 0.4], 0.17, 0.17, c(0xcfc4a6), "plaster");
  }
  m.box([w, 0.8, t + 0.2], [0, 0.05, -front], "rubble", FOOT);
  m.box([w - t, 0.06, d - t], [0, 0.03, 0], "plaster", EARTH, 0, 0, 0.7);
  m.box([2 * gap + 0.5, 0.26, t + 0.16], [0, HOUSE_DOOR.height + 0.1, front], "timber", DARK, 0);
  // Taget: to skrå plader af brædder med tørv ovenpå; rygningen går langs x.
  const rise = d * 0.3;
  const eave = d / 2 + 0.7;
  const slope = Math.hypot(eave, rise);
  for (const s of [-1, 1]) {
    const up: V3 = [0, eave / slope, (s * rise) / slope];
    const down: V3 = [0, -rise / slope, (s * eave) / slope];
    const mid: V3 = [0, H + rise / 2 - 0.05, (s * eave) / 2];
    const half = w / 2 + 0.6;
    const slab = (lift: number, thick: number, layer: "boards" | "thatch", tint: ReturnType<typeof c>, k: number) =>
      m.solid([mid[0] + up[0] * lift, mid[1] + up[1] * lift, mid[2] + up[2] * lift], [[half, 0, 0], [up[0] * thick, up[1] * thick, up[2] * thick], [down[0] * (slope / 2) * k, down[1] * (slope / 2) * k, down[2] * (slope / 2) * k]], layer, tint, 2);
    slab(0.04, 0.05, "boards", RAW, 1);
    slab(0.2, 0.12, "thatch", c(0x5a5638), 0.99);
    for (let x = -w / 2 + 1; x <= w / 2 - 0.9; x += (w - 2) / Math.max(2, Math.round(w / 3))) m.beam([x, H - 0.1, s * (d / 2 - 0.2)], [x, H + rise - 0.25, 0], 0.16, 0.2, DARK);
    // Gavlene.
    m.poly([[s * (w / 2 - 0.1), H - 0.05, -d / 2], [s * (w / 2 - 0.1), H - 0.05, d / 2], [s * (w / 2 - 0.1), H + rise, 0]], "boards", RAW, [s, 0, 0]);
    m.poly([[s * (w / 2 - 0.16), H - 0.05, -d / 2], [s * (w / 2 - 0.16), H - 0.05, d / 2], [s * (w / 2 - 0.16), H + rise, 0]], "boards", RAW, [-s, 0, 0], [0, 1, 0], [0.6, 0.6, 0.6]);
    m.beam([s * (w / 2 + 0.45), H - 0.2, d / 2 + 0.8], [s * (w / 2 + 0.45), H + rise + 0.75, -0.6], 0.14, 0.2, DARK);
    m.beam([s * (w / 2 + 0.45), H - 0.2, -d / 2 - 0.8], [s * (w / 2 + 0.45), H + rise + 0.75, 0.6], 0.14, 0.2, DARK);
  }
  m.beam([-w / 2 - 0.6, H + rise + 0.12, 0], [w / 2 + 0.6, H + rise + 0.12, 0], 0.24, 0.24, DARK);
  skull(m, 0, HOUSE_DOOR.height + 0.32, d / 2 + 0.12, 1.5, true);
}

/** Alt det faste i Jernborgen. Tingene i gårdene står i ORC_SITES og bygges med de andre lejre. */
export function buildFort(cell: (a: number, b: number) => Town) {
  const level = valleyHeight(FORT.x, FORT.z);
  const at = (dx: number, dz: number, rotY: number, y = 0) => {
    const { mason } = cell(...toTown(FORT.x + dx, FORT.z + dz));
    mason.place(FORT.x + dx, level + y, FORT.z + dz, rotY);
    return mason;
  };
  for (const w of FORT_WALLS) {
    const outer = w.height === FORT_WALL.height;
    // Muren deles op, så hvert net kun dækker sin egen del af fortet.
    const n = Math.ceil((w.to - w.from) / 16);
    const long = (w.to - w.from) / n;
    for (let i = 0; i < n; i++) {
      const [a, b] = [w.from + i * long, w.from + (i + 1) * long];
      // Lokal x langs muren, og ydersiden (+z) væk fra fortets midte; de indre mure vender mod syd.
      if (w.axis === "x") wall(w.at > 0 && outer ? at(a, w.at, 0) : at(b, w.at, Math.PI), long, w.height, outer);
      else wall(w.at > 0 ? at(w.at, b, Math.PI / 2) : at(w.at, a, -Math.PI / 2), long, w.height, outer);
    }
  }
  for (const t of FORT_TOWERS) tower(at(t.dx, t.dz, 0), t.size, t.height);
  for (const [g, top] of [[FORT_GATES.main, FORT_WALL.height + 0.6], [FORT_GATES.smith, FORT_WALL.inner], [FORT_GATES.jaw, FORT_WALL.inner]] as const) {
    const m = at(g.dx, g.dz, Math.PI);
    const r = g.width / 2;
    m.box([g.width + 1, 0.5, FORT_WALL.thick + 0.2], [0, g.height + 0.28, 0], "timber", DARK, 0);
    m.box([g.width + 1.4, 0.4, FORT_WALL.thick], [0, top - 0.15, 0], "timber", WOOD, 0);
    for (let i = 0; i <= 6; i++) m.beam([-r + (i * g.width) / 6, g.height + 0.4, 0], [-r + (i * g.width) / 6, top - 0.2, 0], 0.3, 0.3, RAW);
    for (const s of [-1, 1]) m.box([0.36, g.height + 0.3, FORT_WALL.thick + 0.24], [s * (r + 0.16), g.height / 2, 0], "timber", DARK);
    // Kæbeporten: tænder af jern hænger ned over åbningen.
    if (g === FORT_GATES.jaw) for (let i = 0; i < 9; i++) m.beam([-r + 0.3 + i * ((g.width - 0.6) / 8), g.height + 0.1, 0.72], [-r + 0.3 + i * ((g.width - 0.6) / 8), g.height - 0.55 - 0.2 * Math.abs(i - 4) * 0.5, 0.78], 0.16, 0.1, i % 2 ? IRON : c(0xcfc4a6), i % 2 ? "timber" : "plaster");
    skull(m, 0, top + 0.05, 0.3, 2.4, true);
    for (const s of [-1, 1]) cloth(m, [[s * (r + 0.3) - 0.45, top - 0.3, 0.86], [s * (r + 0.3) + 0.45, top - 0.3, 0.86], [s * (r + 0.3) + 0.38, 2.2, 0.9], [s * (r + 0.3) - 0.3, 1.9, 0.9]], BLOOD, [0, 0, 1]);
  }
  for (const h of FORT_HOUSES) house(at(h.dx, h.dz, SIDE_ROT[h.door]), h);
}

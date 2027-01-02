import * as THREE from "three";
import { BROOK_BRIDGE, RAVEN_BRIDGE, RAVEN_CASTLE, ravenRoadMarks, type CastleHall, type CastleTower } from "@onlinerpg/shared";
import { Mason, archMaterial, type V3 } from "./architecture";
import { Wall, type Town } from "./floddalHouses";
import { glassMaterial, paneGlow, paneMesh } from "./floddalTown";

/**
 * Vampyrslottet set udefra og Ravneskovens to broer (6.196). Alt tegnes ud fra planen i shared/world/ravenwood.ts, så det
 * passer med kollisionen. Slottet er en silhuet på kanten: det ses fra det meste af skoven, og der er lys i få vinduer.
 */
const c = (hex: number, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const STONE = c(0x625d61);
const TRIM = c(0x4b474c);
const ROOF = c(0x5e2322);
const SLATE = c(0x3b3a42);
const IRON = c(0x232224);
const WOOD = c(0x4a3a2c);
/** Murene går så langt (m) ned i klippen. */
const ROOT = 4;

const SIDES: ReadonlyArray<readonly [nx: number, nz: number]> = [[0, 1], [1, 0], [0, -1], [-1, 0]];

/** Et højt, smalt vindue med spidsbue. Hvert femte har lys. */
function lancet(w: Wall, u: number, v: number, wide: number, high: number) {
  const { mason } = w.t;
  w.pane(u - wide / 2, u + wide / 2, v, v + high, 0.04, mason.rng() < 0.2 ? 0.75 + 0.45 * mason.rng() : 0);
  for (const s of [-1, 1]) w.slab(u + s * (wide / 2 + 0.12) - 0.12, u + s * (wide / 2 + 0.12) + 0.12, v - 0.2, v + high, -0.05, 0.16, "ashlar", TRIM);
  for (const s of [-1, 1]) w.strut(u + s * (wide / 2 + 0.14), v + high - 0.05, u, v + high + wide * 0.9, 0.24, 0.17, TRIM);
  w.slab(u - wide / 2 - 0.3, u + wide / 2 + 0.3, v - 0.4, v - 0.15, -0.05, 0.26, "ashlar", TRIM, 0);
}

/** Tinder langs en kant fra `a` til `b` i højden y. */
function battlement(m: Mason, a: V3, b: V3, thick: number) {
  const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const turn = Math.atan2(-(b[2] - a[2]), b[0] - a[0]);
  const at = (t: number, y: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + y, a[2] + (b[2] - a[2]) * t];
  m.box([long, 0.5, thick + 0.5], at(0.5, 0.1), "ashlar", TRIM, 0, turn);
  const n = Math.max(2, Math.round(long / 2.1));
  for (let i = 0; i < n; i++) m.box([long / n - 0.85, 1.5, 0.55], at((i + 0.5) / n, 1.05), "ashlar", STONE, 1, turn);
}

/** Halvdelen af en flagermus set forfra (bredde, højde) i meter: krop, vinge med kløer og flænget bagkant. */
const BAT: ReadonlyArray<readonly [number, number]> = [[0, -0.55], [0.16, -0.25], [0.5, -0.5], [0.72, -0.12], [1.12, -0.42], [1.24, 0.02], [1.75, -0.2], [1.5, 0.42], [1.02, 0.72], [0.6, 0.42], [0.22, 0.34], [0.2, 0.68], [0.06, 0.5], [0, 0.5]];
/** Et klippet stykke jern uden tykkelse, så det er tegnet fra begge sider. */
export function bat(m: Mason, [x, y, z]: V3, size: number) {
  const shape = THREE.ShapeUtils.triangulateShape(BAT.map(([u, v]) => new THREE.Vector2(u, v)), []);
  for (const s of [-1, 1])
    for (const [a, b, c2] of shape)
      for (const face of [-1, 1]) m.poly([a!, b!, c2!].map((i): V3 => [x + s * BAT[i]![0] * size, y + BAT[i]![1] * size, z + face * 0.03]), "ashlar", IRON, [0, 0, face]);
}

function tower(town: Town, t: CastleTower) {
  const m = town.mason;
  const r = t.w / 2;
  const { dx: x, dz: z, h } = t;
  const spire = t.h > 30 ? SLATE : ROOF;
  if (t.round) {
    const sides = 14;
    m.lathe(x, z, [[r * 1.12, -ROOT], [r * 1.06, 1.5], [r, 4], [r, h - 2.4], [r * 1.18, h - 1.2], [r * 1.18, h]], sides, "ashlar", STONE, 0, [0.7, 0.85, 1, 1, 0.85, 1]);
    for (const y of [h * 0.36, h * 0.7]) m.lathe(x, z, [[r, y - 0.2], [r + 0.22, y], [r + 0.22, y + 0.3], [r, y + 0.5]], sides, "ashlar", TRIM);
    m.lathe(x, z, [[r * 1.36, h - 0.3], [r * 1.32, h], [r * 0.72, h + t.roof * 0.42], [0, h + t.roof]], sides, "slate", spire, 0, [0.6, 0.85, 1, 1.1]);
  } else {
    m.box([t.w, h + ROOT, t.w], [x, (h - ROOT) / 2, z], "ashlar", STONE);
    for (const y of [h * 0.34, h * 0.68, h - 0.6]) m.box([t.w + 0.5, 0.45, t.w + 0.5], [x, y, z], "ashlar", TRIM, 0);
    // Støttepillerne i hjørnerne bliver smallere opad.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const [y, w] of [[h * 0.2, 1.7], [h * 0.42, 1.2]] as const) m.box([w, y * 2 + ROOT, w], [x + sx * r, y - ROOT / 2, z + sz * r], "ashlar", TRIM);
    const e = r + 0.75;
    const turn = Math.PI / 4;
    m.lathe(x, z, [[e * Math.SQRT2, h - 0.25], [e * Math.SQRT2 * 0.94, h + 0.2], [e * 0.72, h + t.roof * 0.4], [0, h + t.roof]], 4, "slate", spire, turn, [0.6, 0.85, 1, 1.1]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.lathe(x + sx * r, z + sz * r, [[0.85, h - 2], [0.85, h + 2], [1.05, h + 2.1], [0, h + 5.6]], 6, "slate", spire, 0, [0.8, 1, 0.8, 1.1]);
  }
  // Spiret ender i en jernspids. Aldrig en tværstang: ingen på slottet vil bo under et kors.
  m.beam([x, h + t.roof - 0.4, z], [x, h + t.roof + 2.6, z], 0.16, 0.16, IRON);
  m.lathe(x, z, [[0, h + t.roof - 0.1], [0.3, h + t.roof + 0.2], [0, h + t.roof + 0.5]], 8, "ashlar", IRON);
  // På de store tårne sidder slægtens våbendyr som vindfløj: en flagermus med udslåede vinger.
  if (!t.round || h > 30) bat(m, [x, h + t.roof + 2.3, z], h > 30 ? 1.5 : 1.1);
  for (const [nx, nz] of SIDES) {
    const wall = new Wall(town, [x + nx * (t.round ? r * 0.985 : r), 0, z + nz * (t.round ? r * 0.985 : r)], [nx, 0, nz]);
    for (let y = h > 30 ? 30 : 9; y < h - 5; y += 7.5) lancet(wall, 0, y, 1.05, 2.9);
  }
}

function hall(town: Town, b: CastleHall) {
  const m = town.mason;
  const { dx: x, dz: z, sx, sz, h, roof } = b;
  m.box([sx, h + ROOT, sz], [x, (h - ROOT) / 2, z], "ashlar", STONE);
  m.box([sx + 0.6, 0.5, sz + 0.6], [x, h - 0.1, z], "ashlar", TRIM, 0);
  // Rygningen følger den lange side.
  const along = sx >= sz;
  const [L, D] = along ? [sx / 2 + 0.2, sz / 2 + 0.7] : [sz / 2 + 0.2, sx / 2 + 0.7];
  const p = (l: number, y: number, d: number): V3 => (along ? [x + l, y, z + d] : [x + d, y, z + l]);
  for (const s of [-1, 1]) {
    m.poly([p(-L, h, s * D), p(L, h, s * D), p(L, h + roof, 0), p(-L, h + roof, 0)], "slate", ROOF, along ? [0, 1, s] : [s, 1, 0], UP, [0.7, 0.7, 1.05, 1.05]);
    m.poly([p(s * (L - 0.4), h, -D + 0.5), p(s * (L - 0.4), h, D - 0.5), p(s * (L - 0.4), h + roof - 0.3, 0)], "ashlar", STONE, along ? [s, 0, 0] : [0, 0, s]);
  }
  m.beam(p(-L - 0.1, h + roof, 0), p(L + 0.1, h + roof, 0), 0.4, 0.5, IRON);
  for (const [nx, nz] of SIDES) {
    const half = nx ? sz / 2 : sx / 2;
    const wall = new Wall(town, [x + (nx * sx) / 2, 0, z + (nz * sz) / 2], [nx, 0, nz]);
    const n = Math.max(2, Math.floor((half * 2) / 5));
    for (let i = 0; i <= n; i++) {
      // Piller mellem vinduerne.
      const u = -half + (i / n) * half * 2;
      wall.slab(u - 0.55, u + 0.55, -ROOT, h * 0.55, 0, 1.3, "ashlar", TRIM);
      wall.slab(u - 0.45, u + 0.45, h * 0.55, h - 1.4, 0, 0.7, "ashlar", TRIM);
      if (i < n) for (let y = h > 20 ? 14 : 7; y < h - 5; y += 6.5) lancet(wall, u + half / n, y, 1.5, 3.6);
    }
  }
}
const UP: V3 = [0, 1, 0];

function curtain(town: Town) {
  const m = town.mason;
  const { hx, hz, h, thick } = RAVEN_CASTLE.wall;
  const { width, height } = RAVEN_CASTLE.gate;
  for (const [a, b] of [[[-hx, -hz], [hx, -hz]], [[hx, -hz], [hx, hz]], [[-hx, hz], [-hx, -hz]]] as const) {
    const mid: V3 = [(a[0] + b[0]) / 2, (h - ROOT) / 2, (a[1] + b[1]) / 2];
    m.box([Math.abs(b[0] - a[0]) + thick, h + ROOT, Math.abs(b[1] - a[1]) + thick], mid, "ashlar", STONE);
    battlement(m, [a[0], h, a[1]], [b[0], h, b[1]], thick);
  }
  // Fronten med porten: en spidsbue med et sænket faldgitter.
  const g = width / 2;
  for (const s of [-1, 1]) {
    m.box([hx - g, h + ROOT, thick], [s * (g + (hx - g) / 2), (h - ROOT) / 2, hz], "ashlar", STONE);
    battlement(m, [s < 0 ? -hx : g, h, hz], [s < 0 ? -g : hx, h, hz], thick);
  }
  m.box([width, h - height + 2.5, thick], [0, (h + height + 2.5) / 2, hz], "ashlar", STONE);
  battlement(m, [-g, h + 2, hz], [g, h + 2, hz], thick);
  for (let i = 0; i < 8; i++) {
    const [a, b] = [i / 8, (i + 1) / 8];
    const arch = (t: number) => height - 2 + 4.4 * (1 - t * t);
    for (const s of [-1, 1]) m.box([g / 8 + 0.02, height + 2.6 - arch((a + b) / 2), thick + 0.3], [s * g * ((a + b) / 2), (arch((a + b) / 2) + height + 2.6) / 2, hz], "ashlar", TRIM);
  }
  for (let i = -5; i <= 5; i++) m.beam([i * 0.55, -0.4, hz - 0.2], [i * 0.55, height + 2.2, hz - 0.2], 0.16, 0.16, IRON);
  for (let y = 0.6; y < height + 2; y += 1.1) m.beam([-g, y, hz - 0.2], [g, y, hz - 0.2], 0.14, 0.14, IRON);
  // Mørket bag gitteret.
  m.box([width, height + 3, 0.2], [0, height / 2, hz - thick / 2], "plaster", c(0x0b0a0c), 0);
}

/** Slotsbroen: én høj bue over kløften. */
function gorgeBridge(m: Mason) {
  const b = RAVEN_BRIDGE;
  m.place(b.x, b.y, b.z, b.rotY);
  const [half, span, width] = [b.length / 2, 16.5, b.width];
  const step = 0.75;
  for (let z = -half; z < half - 1e-6; z += step) {
    const mid = z + step / 2;
    const k = Math.abs(mid) / span;
    const under = k < 1 ? -1.3 - 11 * (1 - Math.sqrt(1 - k ** 2.2)) : -13 + (Math.abs(mid) - span) * 0.85;
    m.box([width - 0.2, -under, step + 0.01], [0, under / 2 - 0.02, mid], "ashlar", STONE, 0, 0, 0.92);
    if (k < 1) m.box([width + 0.25, 0.6, step + 0.01], [0, under + 0.28, mid], "ashlar", TRIM, 0);
  }
  for (let z = -half; z < half - 1e-6; z += 1.9) m.box([width - 0.5, 0.12, 1.87], [0, 0.0, z + 0.95], "ashlar", c(0x6a6462), 0);
  for (const s of [-1, 1]) {
    const x = s * (width / 2 - 0.15);
    m.box([0.34, 1.15, b.length - 1], [x, 0.55, 0], "ashlar", STONE, 2);
    m.box([0.5, 0.16, b.length - 1], [x, 1.16, 0], "ashlar", TRIM, 2);
    for (let i = -3; i <= 3; i++) {
      const z = (i * (b.length - 3)) / 6;
      m.box([0.7, 2, 0.7], [x, 0.7, z], "ashlar", TRIM);
      m.lathe(x, z, [[0.55, 1.7], [0.5, 1.9], [0, 2.7]], 4, "ashlar", STONE, Math.PI / 4);
    }
  }
}

/** Milesten og vejskilte langs Skovvejen. */
function roadMarks(m: Mason) {
  for (const k of ravenRoadMarks()) {
    m.place(k.x, k.y, k.z, k.rotY);
    if (k.kind === "milestone") {
      const lean = (m.rng() - 0.5) * 0.12;
      m.box([0.5, 1.2, 0.3], [0, 0.3, 0], "ashlar", c(0x8b8780), 2, lean);
      m.lathe(0, 0, [[0.3, 0.88], [0.27, 1.02], [0.12, 1.12], [0, 1.14]], 8, "ashlar", c(0x8b8780), lean);
      // Slotsherrens mærke er hugget ind i forsiden.
      bat(m, [0, 0.55, 0.16], 0.11);
      continue;
    }
    m.beam([0, -0.4, 0], [0.04, 2.75, 0], 0.17, 0.17, WOOD);
    for (const [dx, dz] of [[0.3, 0.1], [-0.2, 0.28], [-0.15, -0.26]] as const) m.lathe(dx, dz, [[0.24, -0.1], [0.2, 0.14], [0, 0.24]], 6, "ashlar", STONE);
    k.arms.forEach((turn, i) => {
      // Armene er givet i verdens retninger; stolpen er drejet.
      m.place(k.x, k.y, k.z, turn);
      const y = 2.5 - i * 0.34;
      m.beam([0.02, y, 0.05], [0.02, y + 0.03 * (m.rng() - 0.5), 1.15], 0.05, 0.24, c(0x77634a));
      m.poly([[0.02, y + 0.12, 1.15], [0.02, y - 0.12, 1.15], [0.02, y, 1.36]], "boards", c(0x77634a), [1, 0, 0]);
      m.poly([[0.02, y + 0.12, 1.15], [0.02, y - 0.12, 1.15], [0.02, y, 1.36]], "boards", c(0x77634a), [-1, 0, 0]);
    });
  }
}

/** Den lille bro over bækken: planker på to stammer. */
function plankBridge(m: Mason) {
  const b = BROOK_BRIDGE;
  m.place(b.x, b.y, b.z, b.rotY);
  const half = b.length / 2;
  const n = Math.round(b.length / 0.34);
  for (let i = 0; i < n; i++) m.box([b.width - 0.1 + m.rng() * 0.3, 0.09, b.length / n - 0.03], [(m.rng() - 0.5) * 0.12, 0.02 + m.rng() * 0.015, -half + ((i + 0.5) * b.length) / n], "boards", c(0x5d4c3a, 0.8 + 0.4 * m.rng()), 0);
  for (const s of [-1, 1]) {
    const x = s * (b.width / 2 - 0.15);
    m.beam([x * 0.8, -0.24, -half], [x * 0.8, -0.24, half], 0.34, 0.34, WOOD);
    m.beam([x, 0.98, -half + 0.6], [x, 0.98, half - 0.6], 0.12, 0.1, WOOD);
    m.beam([x, 0.5, -half + 0.6], [x, 0.5, half - 0.6], 0.1, 0.07, WOOD);
    for (let i = 0; i <= 6; i++) {
      const z = -half + 0.6 + (i * (b.length - 1.2)) / 6;
      m.beam([x, -0.3, z], [x + s * 0.03 * m.rng(), 1.1 + 0.12 * m.rng(), z], 0.13, 0.13, WOOD);
    }
  }
}

export class RavenCastle {
  readonly object = new THREE.Group();
  private readonly walls = archMaterial();
  private readonly glow = { night: { value: 0 }, fire: { value: 1 } };
  private readonly glass = glassMaterial(this.glow);

  constructor() {
    this.object.name = "raven-castle";
    const town: Town = { mason: new Mason(6191), panes: [], signs: [], smoke: [] };
    const { x, y, z, rotY, towers, halls } = RAVEN_CASTLE;
    town.mason.place(x, y, z, rotY);
    curtain(town);
    for (const b of halls) hall(town, b);
    for (const t of towers) tower(town, t);
    this.object.add(town.mason.build(this.walls), paneMesh(town.panes, this.glass));
    for (const [i, build] of [gorgeBridge, plankBridge, roadMarks].entries()) {
      const mason = new Mason(11 + i);
      build(mason);
      this.object.add(mason.build(this.walls));
    }
  }

  update(time: number, day: number) {
    // Der er lys i vinduerne lidt før, det bliver mørkt: de skal kunne ses langt væk i skumringen.
    this.glow.night.value = 1.35 * paneGlow(time, day * 0.85);
  }

  dispose() {
    this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.glass.map?.dispose();
    this.glass.dispose();
    this.walls.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

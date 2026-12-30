import { CHARACTER } from "../movement/character";
import { ROCK_RADIUS, rockCenterY, trunkRadius, type Prop } from "./layout";
import { START_ZONE, type ZoneDef } from "./zones";
import { pieceFootprint } from "./village";

/** Cellestørrelse i meter. */
const CELL = 0.5;
/** Figurens højde: blokke, der starter højere oppe, kan man gå under. */
const CHARACTER_HEIGHT = 2 * (CHARACTER.halfHeight + CHARACTER.radius);
/** Hvor tæt figurens midte må komme på en forhindring. */
const CLEARANCE = CHARACTER.radius + 0.2;
/** Se clearLine. */
const END_SLACK = 0.6;
/** Stejlere end dette kan man ikke gå op ad (højdeforskel pr. meter). */
const MAX_GRADE = Math.tan(CHARACTER.maxSlope) * 0.9;
/**
 * Så mange celler må A* undersøge, før den giver op (og monstret går direkte).
 * Krypten har lange veje gennem smalle gange; søgningen bruger faste talrækker,
 * så selv en fuld søgning tager kun få millisekunder.
 */
const MAX_EXPANSIONS = 20000;

export interface Point2 {
  x: number;
  z: number;
}

/**
 * Et gitter over zonen, hvor celler med huse, træer, sten, mure og stejle
 * skråninger er blokeret. Monstre bruger det til at finde vej rundt om
 * landsbyens bygninger. Bygges én gang ud fra samme layout som kollisionen.
 */
export class NavGrid {
  /** Antal celler pr. side. */
  private readonly N: number;
  private readonly HALF: number;
  /** Gitterets midte. */
  private readonly ox: number;
  private readonly oz: number;
  /** 1 = blokeret. Index = iz * N + ix. */
  readonly blocked: Uint8Array;
  // A*'s arbejdsrækker genbruges mellem søgninger; `seen[c] === search` betyder, at
  // cellen er mødt i den igangværende søgning (så intet skal nulstilles).
  // De deles af alle gittere af samme størrelse: de mange udsnit af en stor zone ville ellers fylde 1,6 MB hver.
  private readonly work: SearchSpace;

  constructor(
    layout: readonly Prop[],
    private readonly zone: ZoneDef = START_ZONE,
    /** Et udsnit af zonen; ellers dækkes den hele. */
    area: { x: number; z: number; size: number } = { x: 0, z: 0, size: zone.size },
  ) {
    this.N = Math.round(area.size / CELL);
    this.HALF = area.size / 2;
    this.ox = area.x;
    this.oz = area.z;
    this.blocked = new Uint8Array(this.N * this.N);
    this.work = searchSpace(this.N * this.N);
    this.markSlopes();
    for (const p of layout) this.markProp(p);
  }

  private toCellX(x: number) {
    return Math.floor((x - this.ox + this.HALF) / CELL);
  }
  private toCellZ(z: number) {
    return Math.floor((z - this.oz + this.HALF) / CELL);
  }

  private inside(ix: number, iz: number) {
    return ix >= 0 && iz >= 0 && ix < this.N && iz < this.N;
  }

  private cellCenter(c: number): Point2 {
    const n = this.N;
    return { x: this.ox - this.HALF + ((c % n) + 0.5) * CELL, z: this.oz - this.HALF + (((c / n) | 0) + 0.5) * CELL };
  }

  isBlocked(x: number, z: number): boolean {
    const ix = this.toCellX(x);
    const iz = this.toCellZ(z);
    return !this.inside(ix, iz) || this.blocked[iz * this.N + ix] === 1;
  }

  /**
   * Kan man gå i lige linje fra a til b uden at ramme en blokeret celle?
   * Det første og sidste stykke tæller ikke: en figur, der står tæt op ad en
   * mur, står i en "blokeret" celle (cellerne har lidt luft om forhindringerne).
   */
  clearLine(a: Point2, b: Point2): boolean {
    const d = Math.hypot(b.x - a.x, b.z - a.z);
    const steps = Math.ceil(d / (CELL * 0.5));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      if (t * d < END_SLACK || (1 - t) * d < END_SLACK) continue;
      if (this.isBlocked(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /**
   * Korteste vej fra `from` til `to` som en liste af punkter (uden startpunktet),
   * udglattet så den kun knækker, hvor det er nødvendigt. Null, hvis der ingen vej er.
   *
   * `barriers` er det, der spærrer lige nu, men ikke hører til gitteret (lukkede døre): cellerne lukkes, mens der søges.
   */
  findPath(from: Point2, to: Point2, barriers: readonly NavBarrier[] = []): Point2[] | null {
    if (barriers.length === 0) return this.route(from, to);
    const shut: number[] = [];
    for (const b of barriers)
      this.eachInBox(b.x, b.z, b.hx, b.hz, b.rotY, (c) => {
        if (this.blocked[c]) return;
        this.blocked[c] = 1;
        shut.push(c);
      });
    const path = this.route(from, to);
    for (const c of shut) this.blocked[c] = 0;
    return path;
  }

  private route(from: Point2, to: Point2): Point2[] | null {
    const start = this.nearestOpen(this.toCellX(from.x), this.toCellZ(from.z));
    const goal = this.nearestOpen(this.toCellX(to.x), this.toCellZ(to.z));
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [to];

    const N = this.N;
    const gx = goal % N;
    const gz = (goal / N) | 0;
    const { blocked, work } = this;
    const search = ++work.search;
    const { gScore, came, seen, closedAt, heap: open } = work;
    open.clear();
    seen[start] = search;
    gScore[start] = 0;
    came[start] = -1;
    open.push(start, heuristic(start % N, (start / N) | 0, gx, gz));
    let expansions = 0;
    let found = false;

    while (open.size > 0) {
      const current = open.pop();
      if (current === goal) {
        found = true;
        break;
      }
      if (closedAt[current] === search) continue;
      closedAt[current] = search;
      if (++expansions > MAX_EXPANSIONS) return null;
      const cx = current % N;
      const cz = (current / N) | 0;
      const cg = gScore[current]!;
      for (let k = 0; k < 8; k++) {
        const dx = NDX[k]!;
        const dz = NDZ[k]!;
        const nx = cx + dx;
        const nz = cz + dz;
        if (nx < 0 || nz < 0 || nx >= N || nz >= N) continue;
        const next = nz * N + nx;
        if (blocked[next] || closedAt[next] === search) continue;
        // Ikke skære hjørner: begge naboceller på en diagonal skal være frie.
        if (dx !== 0 && dz !== 0 && (blocked[cz * N + nx] || blocked[nz * N + cx])) continue;
        const ng = cg + NCOST[k]!;
        if (seen[next] !== search || ng < gScore[next]!) {
          seen[next] = search;
          gScore[next] = ng;
          came[next] = current;
          open.push(next, ng + heuristic(nx, nz, gx, gz));
        }
      }
    }
    if (!found) return null;

    const cells: Point2[] = [];
    for (let c = goal; c !== start; c = came[c]!) cells.push(this.cellCenter(c));
    cells.reverse();
    // Sidste punkt er det rigtige mål (hvis det er frit), ikke cellens midte.
    if (!this.isBlocked(to.x, to.z)) cells[cells.length - 1] = { x: to.x, z: to.z };
    return this.smooth(from, cells);
  }

  /** Fjerner mellempunkter, man kan gå uden om i lige linje. */
  private smooth(from: Point2, cells: Point2[]): Point2[] {
    const out: Point2[] = [];
    let anchor = from;
    let i = 0;
    while (i < cells.length) {
      let j = cells.length - 1;
      while (j > i && !this.clearLine(anchor, cells[j]!)) j--;
      out.push(cells[j]!);
      anchor = cells[j]!;
      i = j + 1;
    }
    return out;
  }

  /** Den nærmeste frie celle (i en lille radius), eller -1. */
  private nearestOpen(ix: number, iz: number): number {
    for (let r = 0; r <= 6; r++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
          const x = ix + dx;
          const z = iz + dz;
          if (this.inside(x, z) && !this.blocked[z * this.N + x]) return z * this.N + x;
        }
      }
    }
    return -1;
  }

  private markSlopes() {
    // Højden i hver celles midte regnes kun én gang: naboens er den samme, som den til højre og nedenfor bruger.
    const n = this.N;
    const start = this.cellCenter(0);
    const row = (iz: number) => Float64Array.from({ length: n + 1 }, (_, ix) => this.zone.height(start.x + ix * CELL, start.z + iz * CELL));
    let here = row(0);
    for (let iz = 0; iz < n; iz++) {
      const below = row(iz + 1);
      for (let ix = 0; ix < n; ix++) {
        const h = here[ix]!;
        const grade = Math.max(Math.abs(here[ix + 1]! - h), Math.abs(below[ix]! - h)) / CELL;
        if (grade > MAX_GRADE) this.blocked[iz * n + ix] = 1;
      }
      here = below;
    }
  }

  private markProp(p: Prop) {
    switch (p.kind) {
      case "tree":
        this.markCircle(p.x, p.z, trunkRadius(p) + CLEARANCE);
        break;
      case "rock": {
        // Stenen er en kugle, der delvist er begravet: dens radius ved jorden.
        const r = ROCK_RADIUS * p.scale;
        const above = rockCenterY(p) - p.y;
        this.markCircle(p.x, p.z, Math.sqrt(Math.max(0, r * r - above * above)) + CLEARANCE);
        break;
      }
      case "block":
        // Lave ting (trappetrin) kan man gå op på.
        // Overliggere over en døråbning (højt oppe) spærrer ikke vejen.
        if (p.y - this.zone.height(p.x, p.z) > CHARACTER_HEIGHT) break;
        // Når den ikke op over jorden, er den selv gulvet (klosterets trappe).
        if (p.y + p.sy <= this.zone.height(p.x, p.z) + 0.05) break;
        if (p.sy > CHARACTER.stepHeight) this.markBox(p.x, p.z, p.sx / 2, p.sz / 2, p.rotY);
        break;
      case "village": {
        const f = pieceFootprint(p);
        if (f) this.markBox(f.x, f.z, f.halfX, f.halfZ, p.rotY);
        break;
      }
    }
  }

  private markCircle(x: number, z: number, r: number) {
    this.markWhere(x - r, z - r, x + r, z + r, (px, pz) => Math.hypot(px - x, pz - z) <= r);
  }

  /** Markerer en kasse drejet `rotY` om lodret (samme konvention som Rapier/three.js). */
  private markBox(x: number, z: number, hx: number, hz: number, rotY: number) {
    this.eachInBox(x, z, hx, hz, rotY, (cell) => (this.blocked[cell] = 1));
  }

  private eachInBox(x: number, z: number, hx: number, hz: number, rotY: number, visit: (cell: number) => void) {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const ex = hx + CLEARANCE;
    const ez = hz + CLEARANCE;
    const reach = Math.hypot(ex, ez);
    const inBox = (px: number, pz: number) => {
      // Punktet i kassens eget koordinatsystem (drej med -rotY).
      const dx = px - x;
      const dz = pz - z;
      const lx = c * dx - s * dz;
      const lz = s * dx + c * dz;
      return Math.abs(lx) <= ex && Math.abs(lz) <= ez;
    };
    this.eachWhere(x - reach, z - reach, x + reach, z + reach, inBox, visit);
  }

  private markWhere(minX: number, minZ: number, maxX: number, maxZ: number, test: (x: number, z: number) => boolean) {
    this.eachWhere(minX, minZ, maxX, maxZ, test, (cell) => (this.blocked[cell] = 1));
  }

  private eachWhere(minX: number, minZ: number, maxX: number, maxZ: number, test: (x: number, z: number) => boolean, visit: (cell: number) => void) {
    for (let iz = Math.max(0, this.toCellZ(minZ)); iz <= Math.min(this.N - 1, this.toCellZ(maxZ)); iz++) {
      for (let ix = Math.max(0, this.toCellX(minX)); ix <= Math.min(this.N - 1, this.toCellX(maxX)); ix++) {
        const { x, z } = this.cellCenter(iz * this.N + ix);
        if (test(x, z)) visit(iz * this.N + ix);
      }
    }
  }
}

interface SearchSpace {
  gScore: Float32Array;
  came: Int32Array;
  seen: Uint32Array;
  closedAt: Uint32Array;
  heap: MinHeap;
  search: number;
}
const spaces = new Map<number, SearchSpace>();
function searchSpace(cells: number): SearchSpace {
  let space = spaces.get(cells);
  if (!space) {
    space = { gScore: new Float32Array(cells), came: new Int32Array(cells), seen: new Uint32Array(cells), closedAt: new Uint32Array(cells), heap: new MinHeap(), search: 0 };
    spaces.set(cells, space);
  }
  return space;
}

/** Udsnittenes side og afstanden mellem deres midter (m). */
const WINDOW = 160;
const WINDOW_STEP = 32;
/** Plads til alle lejre og dyrenes steder i Dalen, som bygges på forhånd (warmNavigation). */
const MAX_WINDOWS = 160;
/** Et færdigt udsnit genbruges, når punktet er højst så langt (m) fra dets midte; så er der mindst 45 m til kanten. */
const WINDOW_REUSE = 35;

/** Det, monstre bruger til at finde vej: hele zonens gitter eller udsnit af en meget stor zone. */
export type Navigation = Pick<NavGrid, "isBlocked" | "clearLine" | "findPath">;

/** En kasse, der spærrer for tiden: midten, de halve mål og drejningen. */
export interface NavBarrier {
  x: number;
  z: number;
  hx: number;
  hz: number;
  rotY: number;
}

/**
 * Vejfinding, der kender de lukkede døre. Gitteret deles af alle rum i en stor zone, så dørene kan ikke skrives i det:
 * `shut` giver dem, der er lukket i dette rum lige nu.
 */
export class DoorNavigation implements Navigation {
  constructor(
    private readonly base: Navigation,
    private readonly shut: () => readonly NavBarrier[],
  ) {}

  isBlocked(x: number, z: number) {
    return this.shut().some((b) => crosses(b, { x, z }, { x, z })) || this.base.isBlocked(x, z);
  }
  clearLine(a: Point2, b: Point2) {
    return !this.shut().some((s) => crosses(s, a, b)) && this.base.clearLine(a, b);
  }
  findPath(from: Point2, to: Point2) {
    // Døre langt fra begge ender kan ikke ligge på vejen (monstre går højst ca. 60 m).
    const near = this.shut().filter((b) => Math.min(Math.hypot(b.x - from.x, b.z - from.z), Math.hypot(b.x - to.x, b.z - to.z)) < 80);
    return this.base.findPath(from, to, near);
  }
}

/** Skærer linjestykket kassen (med luft til en figur på tværs af den)? */
function crosses(b: NavBarrier, from: Point2, to: Point2): boolean {
  const c = Math.cos(b.rotY);
  const s = Math.sin(b.rotY);
  const local = (p: Point2) => [c * (p.x - b.x) - s * (p.z - b.z), s * (p.x - b.x) + c * (p.z - b.z)] as const;
  const [ax, az] = local(from);
  const [bx, bz] = local(to);
  let [t0, t1] = [0, 1];
  for (const [p, d, h] of [[ax, bx - ax, b.hx], [az, bz - az, b.hz + CHARACTER.radius]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > h) return false;
      continue;
    }
    const [u, v] = [(-h - p) / d, (h - p) / d];
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1;
}

/**
 * Stifinding i en meget stor zone: et {@link NavGrid} på 160 m omkring dem, der spørger. Udsnittene laves, når de
 * skal bruges, og de ældste smides ud. Målet kan højst være ca. 60 m væk, og længere går monstre ikke.
 */
export class NavTiles implements Navigation {
  private readonly windows = new Map<string, NavGrid>();

  constructor(
    private readonly layout: readonly Prop[],
    private readonly zone: ZoneDef,
  ) {}

  private around(p: Point2): NavGrid {
    const x = Math.round(p.x / WINDOW_STEP) * WINDOW_STEP;
    const z = Math.round(p.z / WINDOW_STEP) * WINDOW_STEP;
    const key = `${x},${z}`;
    let grid = this.windows.get(key);
    if (grid) this.windows.delete(key);
    else {
      // Et udsnit tager op mod 0,3 s at bygge, så en lejr på grænsen mellem to skal ikke koste to.
      for (const [other, ready] of this.windows) {
        const [ox, oz] = other.split(",").map(Number) as [number, number];
        if (Math.max(Math.abs(ox - p.x), Math.abs(oz - p.z)) <= WINDOW_REUSE) return ready;
      }
      const { size, props } = this.zone.tiles!;
      const near = (q: Prop) => Math.abs(q.x - x) < WINDOW / 2 + 20 && Math.abs(q.z - z) < WINDOW / 2 + 20;
      const all = this.layout.filter(near);
      const tile = (v: number) => Math.floor(v / size);
      for (let tz = tile(z - WINDOW / 2); tz <= tile(z + WINDOW / 2); tz++) for (let tx = tile(x - WINDOW / 2); tx <= tile(x + WINDOW / 2); tx++) all.push(...props(tx, tz));
      grid = new NavGrid(all, this.zone, { x, z, size: WINDOW });
    }
    // Sidst brugt ligger bagest.
    this.windows.set(key, grid);
    if (this.windows.size > MAX_WINDOWS) this.windows.delete(this.windows.keys().next().value!);
    return grid;
  }

  isBlocked(x: number, z: number) {
    return this.around({ x, z }).isBlocked(x, z);
  }
  clearLine(a: Point2, b: Point2) {
    return this.around(a).clearLine(a, b);
  }
  findPath(from: Point2, to: Point2, barriers?: readonly NavBarrier[]) {
    return this.around(from).findPath(from, to, barriers);
  }
}

export const createNavigation = (layout: readonly Prop[], zone: ZoneDef): Navigation => (zone.tiles ? new NavTiles(layout, zone) : new NavGrid(layout, zone));

const SQRT2 = Math.SQRT2;
// De otte naboer: retning og pris.
const NDX = [1, -1, 0, 0, 1, 1, -1, -1];
const NDZ = [0, 0, 1, -1, 1, -1, 1, -1];
const NCOST = [1, 1, 1, 1, SQRT2, SQRT2, SQRT2, SQRT2];

/** Oktil afstand (præcis for 8-nabo-gitre). */
function heuristic(ax: number, az: number, bx: number, bz: number): number {
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  return Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz);
}

/** En binær min-hob af (celle, prioritet) i talrækker, der vokser efter behov og genbruges. */
class MinHeap {
  private items = new Int32Array(1024);
  private prio = new Float32Array(1024);
  size = 0;

  clear() {
    this.size = 0;
  }

  push(item: number, priority: number) {
    if (this.size === this.items.length) {
      const items = new Int32Array(this.size * 2);
      items.set(this.items);
      this.items = items;
      const prio = new Float32Array(this.size * 2);
      prio.set(this.prio);
      this.prio = prio;
    }
    const { items, prio } = this;
    let i = this.size++;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (prio[parent]! <= priority) break;
      items[i] = items[parent]!;
      prio[i] = prio[parent]!;
      i = parent;
    }
    items[i] = item;
    prio[i] = priority;
  }

  /** Fjerner og giver cellen med lavest prioritet (kald kun, når size > 0). */
  pop(): number {
    const { items, prio } = this;
    const top = items[0]!;
    const n = --this.size;
    if (n > 0) {
      const item = items[n]!;
      const p = prio[n]!;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        if (l >= n) break;
        const r = l + 1;
        const m = r < n && prio[r]! < prio[l]! ? r : l;
        if (prio[m]! >= p) break;
        items[i] = items[m]!;
        prio[i] = prio[m]!;
        i = m;
      }
      items[i] = item;
      prio[i] = p;
    }
    return top;
  }
}

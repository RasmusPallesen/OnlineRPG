import { CHARACTER } from "../movement/character";
import { ROCK_RADIUS, TREE_TRUNK_RADIUS, rockCenterY, type Prop } from "./layout";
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
/** Så mange celler må A* undersøge, før den giver op (og monstret går direkte). */
const MAX_EXPANSIONS = 6000;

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
  /** 1 = blokeret. Index = iz * N + ix. */
  readonly blocked: Uint8Array;

  constructor(
    layout: readonly Prop[],
    private readonly zone: ZoneDef = START_ZONE,
  ) {
    this.N = Math.round(zone.size / CELL);
    this.HALF = zone.size / 2;
    this.blocked = new Uint8Array(this.N * this.N);
    this.markSlopes();
    for (const p of layout) this.markProp(p);
  }

  private toCell(v: number) {
    return Math.floor((v + this.HALF) / CELL);
  }

  private inside(ix: number, iz: number) {
    return ix >= 0 && iz >= 0 && ix < this.N && iz < this.N;
  }

  private cellCenter(c: number): Point2 {
    const n = this.N;
    return { x: -this.HALF + ((c % n) + 0.5) * CELL, z: -this.HALF + (((c / n) | 0) + 0.5) * CELL };
  }

  isBlocked(x: number, z: number): boolean {
    const ix = this.toCell(x);
    const iz = this.toCell(z);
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
   */
  findPath(from: Point2, to: Point2): Point2[] | null {
    const start = this.nearestOpen(this.toCell(from.x), this.toCell(from.z));
    const goal = this.nearestOpen(this.toCell(to.x), this.toCell(to.z));
    if (start < 0 || goal < 0) return null;
    if (start === goal) return [to];

    const gx = goal % this.N;
    const gz = (goal / this.N) | 0;
    const g = new Map<number, number>([[start, 0]]);
    const came = new Map<number, number>();
    const open = new MinHeap();
    open.push(start, heuristic(start % this.N, (start / this.N) | 0, gx, gz));
    const closed = new Set<number>();
    let expansions = 0;

    while (open.size > 0) {
      const current = open.pop()!;
      if (current === goal) break;
      if (closed.has(current)) continue;
      closed.add(current);
      if (++expansions > MAX_EXPANSIONS) return null;
      const cx = current % this.N;
      const cz = (current / this.N) | 0;
      const cg = g.get(current)!;
      for (const [dx, dz, cost] of NEIGHBOURS) {
        const nx = cx + dx;
        const nz = cz + dz;
        if (!this.inside(nx, nz)) continue;
        const next = nz * this.N + nx;
        if (this.blocked[next] || closed.has(next)) continue;
        // Ikke skære hjørner: begge naboceller på en diagonal skal være frie.
        if (dx !== 0 && dz !== 0 && (this.blocked[cz * this.N + nx] || this.blocked[nz * this.N + cx])) continue;
        const ng = cg + cost;
        if (ng < (g.get(next) ?? Infinity)) {
          g.set(next, ng);
          came.set(next, current);
          open.push(next, ng + heuristic(nx, nz, gx, gz));
        }
      }
    }
    if (!came.has(goal)) return null;

    const cells: Point2[] = [];
    for (let c = goal; c !== start; c = came.get(c)!) cells.push(this.cellCenter(c));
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
    for (let iz = 0; iz < this.N; iz++) {
      for (let ix = 0; ix < this.N; ix++) {
        const { x, z } = this.cellCenter(iz * this.N + ix);
        const h = this.zone.height(x, z);
        const grade = Math.max(
          Math.abs(this.zone.height(x + CELL, z) - h),
          Math.abs(this.zone.height(x, z + CELL) - h),
        ) / CELL;
        if (grade > MAX_GRADE) this.blocked[iz * this.N + ix] = 1;
      }
    }
  }

  private markProp(p: Prop) {
    switch (p.kind) {
      case "tree":
        this.markCircle(p.x, p.z, TREE_TRUNK_RADIUS * p.scale + CLEARANCE);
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
        if (p.sy > CHARACTER.stepHeight) this.markBox(p.x, p.z, p.sx / 2, p.sz / 2, p.rotY);
        break;
      case "village": {
        const f = pieceFootprint(p);
        if (f) this.markBox(p.x, p.z, f.halfX, f.halfZ, p.rotY);
        break;
      }
    }
  }

  private markCircle(x: number, z: number, r: number) {
    this.markWhere(x - r, z - r, x + r, z + r, (px, pz) => Math.hypot(px - x, pz - z) <= r);
  }

  /** Markerer en kasse drejet `rotY` om lodret (samme konvention som Rapier/three.js). */
  private markBox(x: number, z: number, hx: number, hz: number, rotY: number) {
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const ex = hx + CLEARANCE;
    const ez = hz + CLEARANCE;
    const reach = Math.hypot(ex, ez);
    this.markWhere(x - reach, z - reach, x + reach, z + reach, (px, pz) => {
      // Punktet i kassens eget koordinatsystem (drej med -rotY).
      const dx = px - x;
      const dz = pz - z;
      const lx = c * dx - s * dz;
      const lz = s * dx + c * dz;
      return Math.abs(lx) <= ex && Math.abs(lz) <= ez;
    });
  }

  private markWhere(minX: number, minZ: number, maxX: number, maxZ: number, test: (x: number, z: number) => boolean) {
    for (let iz = Math.max(0, this.toCell(minZ)); iz <= Math.min(this.N - 1, this.toCell(maxZ)); iz++) {
      for (let ix = Math.max(0, this.toCell(minX)); ix <= Math.min(this.N - 1, this.toCell(maxX)); ix++) {
        const { x, z } = this.cellCenter(iz * this.N + ix);
        if (test(x, z)) this.blocked[iz * this.N + ix] = 1;
      }
    }
  }
}


const SQRT2 = Math.SQRT2;
const NEIGHBOURS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/** Oktil afstand (præcis for 8-nabo-gitre). */
function heuristic(ax: number, az: number, bx: number, bz: number): number {
  const dx = Math.abs(ax - bx);
  const dz = Math.abs(az - bz);
  return Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz);
}

/** En simpel binær min-hob af (celle, prioritet). */
class MinHeap {
  private readonly items: number[] = [];
  private readonly prio: number[] = [];

  get size() {
    return this.items.length;
  }

  push(item: number, priority: number) {
    this.items.push(item);
    this.prio.push(priority);
    let i = this.items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.prio[parent]! <= this.prio[i]!) break;
      this.swap(i, parent);
      i = parent;
    }
  }

  pop(): number | undefined {
    if (this.items.length === 0) return undefined;
    const top = this.items[0];
    const lastItem = this.items.pop()!;
    const lastPrio = this.prio.pop()!;
    if (this.items.length > 0) {
      this.items[0] = lastItem;
      this.prio[0] = lastPrio;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let m = i;
        if (l < this.items.length && this.prio[l]! < this.prio[m]!) m = l;
        if (r < this.items.length && this.prio[r]! < this.prio[m]!) m = r;
        if (m === i) break;
        this.swap(i, m);
        i = m;
      }
    }
    return top;
  }

  private swap(a: number, b: number) {
    [this.items[a], this.items[b]] = [this.items[b]!, this.items[a]!];
    [this.prio[a], this.prio[b]] = [this.prio[b]!, this.prio[a]!];
  }
}

import { squareDistance } from "../world/floddal";
import { VALLEY_ROADS, toTown } from "../world/valley";

/**
 * Gangnettet i og omkring Floddal (6.140): vejene og gaderne fra VALLEY_ROADS som punkter med forbindelser, så byens
 * folk kan gå fra sted til sted uden at regne på hele zonens kollision. Midt på torvet går man rundt om brønden.
 */
export interface Walk {
  x: number;
  z: number;
}
interface Node extends Walk {
  next: Map<number, number>;
}

/** Vejene, folk bruger. Klosterets stier er for dem, der tør. */
const USED = VALLEY_ROADS.filter((r) => r.id !== "klosterstien" && r.id !== "kirkegaardsstien" && r.id !== "jernstien");
/** Vejen rundt om brønden (m fra midten): mellem kummen og bænkene. */
const RING = 4.2;
/** Så tæt på en anden vej hænger en vejs ende sammen med den (m). */
const SNAP = 5;

const far = (a: Walk, b: Walk) => Math.hypot(a.x - b.x, a.z - b.z);
/** Det nærmeste punkt på stykket ab. */
function nearestOn(a: Walk, b: Walk, p: Walk) {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const t = Math.min(Math.max(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1), 0), 1);
  return { x: a.x + dx * t, z: a.z + dz * t, t };
}
function crossing(a: Walk, b: Walk, c: Walk, d: Walk): Walk | null {
  const [rx, rz, sx, sz] = [b.x - a.x, b.z - a.z, d.x - c.x, d.z - c.z];
  const det = rx * sz - rz * sx;
  if (Math.abs(det) < 1e-6) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / det;
  const u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + rx * t, z: a.z + rz * t } : null;
}

type Net = { nodes: Node[]; edges: Array<readonly [number, number]> };
let net: Net | null = null;

function build(center: Walk): Net {
  /** Vejenes ender: kun de hænges på en anden vej i nærheden. */
  const ends = USED.flatMap((r) => [r.points[0]!, r.points.at(-1)!].map(([x, z]) => ({ x, z })));
  const isEnd = (p: Walk) => ends.some((e) => far(e, p) < 0.01);
  let lines = USED.flatMap((r) => r.points.slice(1).map((p, i) => [{ x: r.points[i]![0], z: r.points[i]![1] }, { x: p[0], z: p[1] }] as [Walk, Walk]));
  // Gaderne mødes i brønden: klip midten ud, og læg en ring i stedet.
  lines = lines.flatMap(([a, b]) => {
    const near = nearestOn(a, b, center);
    if (far(near, center) >= RING) return [[a, b]] as Array<[Walk, Walk]>;
    const len = far(a, b);
    const half = Math.sqrt(RING * RING - far(near, center) ** 2) / len;
    const at = (t: number): Walk => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    const out: Array<[Walk, Walk]> = [];
    const s = ((center.x - a.x) * (b.x - a.x) + (center.z - a.z) * (b.z - a.z)) / (len * len);
    if (s - half > 0) out.push([a, at(s - half)]);
    if (s + half < 1) out.push([at(s + half), b]);
    return out;
  });
  const ring = Array.from({ length: 24 }, (_, i) => ({ x: center.x + Math.cos((i / 12) * Math.PI) * RING, z: center.z + Math.sin((i / 12) * Math.PI) * RING }));
  const streets = lines.length;
  ring.forEach((p, i) => lines.push([p, ring[(i + 1) % ring.length]!]));

  // Hvert stykke deles, hvor andre krydser det eller ender ved det.
  const cuts = lines.map(() => [] as Walk[]);
  const boxes = lines.map(([a, b]) => [Math.min(a.x, b.x) - SNAP, Math.max(a.x, b.x) + SNAP, Math.min(a.z, b.z) - SNAP, Math.max(a.z, b.z) + SNAP] as const);
  const joins: Array<[Walk, Walk]> = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = 0; j < lines.length; j++) {
      if (i === j) continue;
      const [p, q] = [boxes[i]!, boxes[j]!];
      if (p[0] > q[1] || q[0] > p[1] || p[2] > q[3] || q[2] > p[3]) continue;
      const [a, b] = lines[i]!;
      const [c, d] = lines[j]!;
      if (i < j) {
        const x = crossing(a, b, c, d);
        if (x) cuts[i]!.push(x), cuts[j]!.push(x);
      }
      for (const end of [a, b]) {
        const on = nearestOn(c, d, end);
        const gap = far(on, end);
        // Gaderne ender på ringen om brønden; ellers er det kun en vejs yderste ende, der søger en anden vej.
        const reach = i < streets && j >= streets ? 0.3 : i < streets && isEnd(end) && j < streets ? SNAP : 0;
        if (gap > reach || gap < 0.05) continue;
        cuts[j]!.push({ x: on.x, z: on.z });
        joins.push([end, { x: on.x, z: on.z }]);
      }
    }
  const nodes: Node[] = [];
  const ids = new Map<string, number>();
  const id = (p: Walk) => {
    const key = `${Math.round(p.x * 5)},${Math.round(p.z * 5)}`;
    let n = ids.get(key);
    if (n === undefined) ids.set(key, (n = nodes.push({ x: p.x, z: p.z, next: new Map() }) - 1));
    return n;
  };
  const edges: Array<readonly [number, number]> = [];
  const link = (p: Walk, q: Walk) => {
    const [i, j] = [id(p), id(q)];
    if (i === j || nodes[i]!.next.has(j)) return;
    const d = far(p, q);
    nodes[i]!.next.set(j, d);
    nodes[j]!.next.set(i, d);
    edges.push([i, j]);
  };
  lines.forEach(([a, b], i) => {
    const row = [a, ...cuts[i]!.sort((p, q) => far(a, p) - far(a, q)), b];
    for (let k = 1; k < row.length; k++) link(row[k - 1]!, row[k]!);
  });
  for (const [p, q] of joins) link(p, q);
  return { nodes, edges };
}

/** Byens midte (brønden); sættes af første kald, så modulet ikke regner noget ved indlæsning. */
const network = (): Net => (net ??= build(centerOfTown()));
function centerOfTown(): Walk {
  // Storgade og Brogade mødes i (0, 0): enden af Brogade.
  const p = VALLEY_ROADS.find((r) => r.id === "brogade")!.points.at(-1)!;
  return { x: p[0], z: p[1] };
}

/** Stykkerne i nettet (til tests). */
export const townWalkEdges = (): Array<readonly [Walk, Walk]> => network().edges.map(([i, j]) => [network().nodes[i]!, network().nodes[j]!]);

/** Det nærmeste sted på nettet: punktet og de to ender af stykket. */
function entry(p: Walk) {
  const { nodes, edges } = network();
  let best = { x: 0, z: 0, ends: [0, 0] as readonly [number, number], d: Infinity };
  for (const e of edges) {
    const on = nearestOn(nodes[e[0]]!, nodes[e[1]]!, p);
    const d = far(on, p);
    if (d < best.d) best = { x: on.x, z: on.z, ends: e, d };
  }
  return best;
}

/** På torvet kan man gå på tværs, når brønden ikke er i vejen. */
function acrossSquare(p: Walk, q: Walk): boolean {
  const c = centerOfTown();
  if (![p, q].every((v) => squareDistance(...toTown(v.x, v.z)) < 0)) return false;
  return far(nearestOn(p, q, c), c) > RING - 0.1 && far(p, q) < 6;
}

/** Et sted, man når ad en smal vej: `via` er punkterne fra gaden og ind til det. */
export interface WalkSpot extends Walk {
  via?: readonly Walk[];
}

/** Vejen fra `from` til `to` langs gaderne, uden `from` selv. */
export function townPath(from: WalkSpot, to: WalkSpot): Walk[] {
  const out = [...(from.via ?? [])].reverse().map((p) => ({ x: p.x, z: p.z }));
  const start = out.at(-1) ?? from;
  const [first, ...rest] = to.via?.length ? to.via : [to];
  return [...out, ...streetPath(start, first!), ...rest.map((p) => ({ x: p.x, z: p.z })), ...(to.via?.length ? [{ x: to.x, z: to.z }] : [])];
}
function streetPath(from: Walk, to: Walk): Walk[] {
  if (far(from, to) < 3 || acrossSquare(from, to)) return [{ x: to.x, z: to.z }];
  const { nodes } = network();
  const [a, b] = [entry(from), entry(to)];
  const on = (e: typeof a): Walk => ({ x: e.x, z: e.z });
  if (a.ends[0] === b.ends[0] && a.ends[1] === b.ends[1]) return [on(a), on(b), { x: to.x, z: to.z }];
  const cost = new Map<number, number>();
  const came = new Map<number, number>();
  const open = new Set<number>();
  for (const n of a.ends) cost.set(n, far(nodes[n]!, a)), open.add(n);
  const guess = (n: number) => far(nodes[n]!, b);
  let last = -1;
  let total = Infinity;
  while (open.size) {
    let at = -1;
    let least = Infinity;
    for (const n of open) {
      const f = cost.get(n)! + guess(n);
      if (f < least) (least = f), (at = n);
    }
    if (least >= total) break;
    open.delete(at);
    if (b.ends.includes(at) && cost.get(at)! + guess(at) < total) (total = cost.get(at)! + guess(at)), (last = at);
    for (const [n, d] of nodes[at]!.next) {
      const c = cost.get(at)! + d;
      if (c < (cost.get(n) ?? Infinity)) cost.set(n, c), came.set(n, at), open.add(n);
    }
  }
  const back: Walk[] = [];
  for (let n: number | undefined = last < 0 ? undefined : last; n !== undefined; n = came.get(n)) back.push({ x: nodes[n]!.x, z: nodes[n]!.z });
  return [on(a), ...back.reverse(), on(b), { x: to.x, z: to.z }];
}

/** En lukket runde gennem punkterne: vejen og dens længde. */
export function townLoop(stops: readonly Walk[]): { points: Walk[]; length: number } {
  const points: Walk[] = [stops[0]!];
  stops.forEach((s, i) => points.push(...townPath(s, stops[(i + 1) % stops.length]!)));
  let length = 0;
  for (let i = 1; i < points.length; i++) length += far(points[i - 1]!, points[i]!);
  return { points, length };
}

/** Punktet `d` meter ude ad vejen, og retningen man går. */
export function alongWalk(points: readonly Walk[], d: number): Walk & { rotY: number } {
  let left = Math.max(0, d);
  let turn = 0;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    const len = far(a, b);
    if (len < 1e-3) continue;
    turn = Math.atan2(b.x - a.x, b.z - a.z);
    if (left <= len) return { x: a.x + ((b.x - a.x) * left) / len, z: a.z + ((b.z - a.z) * left) / len, rotY: turn };
    left -= len;
  }
  const end = points.at(-1)!;
  return { x: end.x, z: end.z, rotY: turn };
}

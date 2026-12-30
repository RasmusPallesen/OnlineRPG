/**
 * Jernborgen (6.154): Grashk Jernkæbes fæstning i en fjeldskål i Dalens nordøstlige hjørne. Kun data og lidt regning,
 * så server og klient bygger det samme. Alt måles fra midten langs verdens akser: `dx` vokser mod vest, `dz` mod nord.
 *
 * Man kommer op ad stien fra syd og må gennem tre porte i siksak: hovedporten til ydergården, smedens port til
 * mellemgården og kæbeporten til Grashks tingplads. Hver port har sin nøgle (doors.ts).
 */
export const FORT = { x: -1325, z: 2075, halfX: 38, halfZ: 50 } as const;
/** Ydermurens højde og tykkelse (m), og den lidt lavere mur mellem gårdene. */
export const FORT_WALL = { height: 6, thick: 1.4, inner: 5.2 } as const;

/** Muren mellem ydergården og mellemgården, og den mellem mellemgården og tingpladsen. */
const SMITH_WALL = -10;
const JAW_WALL = 16;
export const FORT_GATES = {
  main: { dx: 0, dz: -FORT.halfZ, width: 6, height: 4.4 },
  smith: { dx: 22, dz: SMITH_WALL, width: 4.4, height: 3.8 },
  jaw: { dx: -20, dz: JAW_WALL, width: 4.4, height: 3.8 },
} as const;

export interface FortWall {
  axis: "x" | "z";
  /** Murens plads på tværs, og hvor den går fra og til. */
  at: number;
  from: number;
  to: number;
  height: number;
}
const { halfX: W, halfZ: D } = FORT;
const across = (at: number, height: number, gate?: { dx: number; width: number }): FortWall[] =>
  gate
    ? [
        { axis: "x", at, from: -W, to: gate.dx - gate.width / 2, height },
        { axis: "x", at, from: gate.dx + gate.width / 2, to: W, height },
      ]
    : [{ axis: "x", at, from: -W, to: W, height }];
export const FORT_WALLS: readonly FortWall[] = [
  ...across(-D, FORT_WALL.height, FORT_GATES.main),
  ...across(D, FORT_WALL.height),
  { axis: "z", at: -W, from: -D, to: D, height: FORT_WALL.height },
  { axis: "z", at: W, from: -D, to: D, height: FORT_WALL.height },
  ...across(SMITH_WALL, FORT_WALL.inner, FORT_GATES.smith),
  ...across(JAW_WALL, FORT_WALL.inner, FORT_GATES.jaw),
];

/** Tårnene: hjørnerne, to om hovedporten og et ved hver af de indre porte. */
export const FORT_TOWERS: ReadonlyArray<{ dx: number; dz: number; size: number; height: number }> = [
  ...[-W, W].flatMap((dx) => [-D, D].map((dz) => ({ dx, dz, size: 4.6, height: 9 }))),
  ...[-1, 1].map((s) => ({ dx: s * 5.4, dz: -D - 0.6, size: 4.6, height: 8.6 })),
];

export type Side = "+x" | "-x" | "+z" | "-z";
export interface FortHouse {
  id: "barakken" | "smedjen" | "sejdhuset";
  dx: number;
  dz: number;
  /** Udvendige mål langs x og z, og væggenes højde. */
  sx: number;
  sz: number;
  height: number;
  /** Døren sidder midt på denne side. */
  door: Side;
}
export const FORT_HOUSES: readonly FortHouse[] = [
  { id: "barakken", dx: 27, dz: -34, sx: 13, sz: 21, height: 3.6, door: "-x" },
  { id: "smedjen", dx: -27, dz: -28, sx: 14, sz: 14, height: 3.6, door: "+x" },
  { id: "sejdhuset", dx: 1, dz: 3, sx: 16, sz: 14, height: 3.8, door: "+x" },
];
export const HOUSE_WALL = 0.5;
export const HOUSE_DOOR = { width: 2.6, height: 2.7 } as const;

export const SIDE_ROT: Record<Side, number> = { "+z": 0, "+x": Math.PI / 2, "-z": Math.PI, "-x": -Math.PI / 2 };
/** Midten af husets dør i forhold til fortets midte. */
export function houseDoor(h: FortHouse) {
  const x = h.door === "+x" ? 1 : h.door === "-x" ? -1 : 0;
  const z = h.door === "+z" ? 1 : h.door === "-z" ? -1 : 0;
  return { dx: h.dx + x * (h.sx - HOUSE_WALL) * 0.5, dz: h.dz + z * (h.sz - HOUSE_WALL) * 0.5, rotY: SIDE_ROT[h.door] };
}

/** Kasserne, man støder på: midten, målene og hvor højt over jorden de begynder. */
export interface FortBox {
  part: "wall" | "tower" | "house" | "roof";
  dx: number;
  dz: number;
  sx: number;
  sz: number;
  y: number;
  sy: number;
}
export function fortBoxes(): FortBox[] {
  const out: FortBox[] = [];
  const T = FORT_WALL.thick;
  for (const w of FORT_WALLS) {
    const [mid, long] = [(w.from + w.to) / 2, w.to - w.from];
    out.push(w.axis === "x" ? { part: "wall", dx: mid, dz: w.at, sx: long, sz: T, y: 0, sy: w.height } : { part: "wall", dx: w.at, dz: mid, sx: T, sz: long, y: 0, sy: w.height });
  }
  for (const t of FORT_TOWERS) out.push({ part: "tower", dx: t.dx, dz: t.dz, sx: t.size, sz: t.size, y: 0, sy: t.height });
  // Overliggerne over portene.
  for (const [g, h] of [[FORT_GATES.main, FORT_WALL.height + 0.6], [FORT_GATES.smith, FORT_WALL.inner], [FORT_GATES.jaw, FORT_WALL.inner]] as const)
    out.push({ part: "roof", dx: g.dx, dz: g.dz, sx: g.width, sz: T, y: g.height, sy: h - g.height });
  for (const h of FORT_HOUSES) {
    const t = HOUSE_WALL;
    const wall = (dx: number, dz: number, sx: number, sz: number, y = 0, sy = h.height, part: FortBox["part"] = "house") => out.push({ part, dx: h.dx + dx, dz: h.dz + dz, sx, sz, y, sy });
    for (const side of ["+x", "-x", "+z", "-z"] as const) {
      const alongZ = side[1] === "x";
      const s = side[0] === "+" ? 1 : -1;
      const off = (s * ((alongZ ? h.sx : h.sz) - t)) / 2;
      const long = alongZ ? h.sz : h.sx - 2 * t;
      const put = (mid: number, len: number, y = 0, sy: number = h.height, part: FortBox["part"] = "house") => (alongZ ? wall(off, mid, t, len, y, sy, part) : wall(mid, off, len, t, y, sy, part));
      if (side !== h.door) {
        put(0, long);
        continue;
      }
      const rest = (long - HOUSE_DOOR.width) / 2;
      for (const k of [-1, 1]) put(k * (HOUSE_DOOR.width + rest) * 0.5, rest);
      put(0, HOUSE_DOOR.width, HOUSE_DOOR.height, h.height - HOUSE_DOOR.height, "roof");
    }
    // Taget holder regnen ude; det skrå tag tegnes af klienten.
    wall(0, 0, h.sx + 1, h.sz + 1, h.height, 0.35, "roof");
  }
  return out;
}

/** Afstand (m) til fortets mur udefra; 0 inde i det. */
export const fortDistance = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - FORT.x) - W), Math.max(0, Math.abs(z - FORT.z) - D));
/** Er man inden for murene? Der kommer man kun ind med en nøgle. */
export const insideFort = (x: number, z: number) => fortDistance(x, z) === 0;
/** Så langt ude er jorden helt flad, og her er den landets egen igen (m). */
const FLAT = 9;
const BLEND = 34;
export function fortGround(x: number, z: number, h: number, level: number): number {
  const d = fortDistance(x, z);
  if (d >= BLEND) return h;
  const t = Math.min(1, Math.max(0, (d - FLAT) / (BLEND - FLAT)));
  return level + (h - level) * t * t * (3 - 2 * t);
}
/** Afstand (m) til kanten af den nedtrampede jord i fortet og foran porten; negativ på den. */
export function fortYard(x: number, z: number): number {
  const front = Math.hypot(x - FORT.x, z - (FORT.z - D - 8)) - 13;
  const inside = Math.max(Math.abs(x - FORT.x) - W, Math.abs(z - FORT.z) - D);
  return Math.min(front, inside + 1);
}

/** Orkernes sti fra vejen mod passet op til fortet. Den slutter et stykke fra porten, så vagterne ikke når den. */
export const FORT_PATH: ReadonlyArray<readonly [x: number, z: number]> = [
  [-1544, 1828], [-1520, 1866], [-1480, 1882], [-1448, 1852], [-1410, 1836], [-1398, 1868], [-1374, 1908], [-1344, 1940], [-1327, 1960], [-1325, 1984],
];

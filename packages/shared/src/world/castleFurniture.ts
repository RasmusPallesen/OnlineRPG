import { CASTLE_FLOORS, CASTLE_STAIRS, type CastleFloor, type CastleFloorId, type CastleRoom } from "./castle";
import type { Prop } from "./layout";

/**
 * Slottets inventar: møbler, søjler, statuer, sarkofager og trapper som kasser (`part` siger, hvad de forestiller).
 * Kasserne giver kollision og vejfinding, så man ikke går igennem noget, der ser massivt ud; Blender-modellen
 * (build_castle.py) stiller byggesættets moduler op præcis i kasserne. Murene kommer fra castleWalls.ts.
 *
 * Mål pr. `part` (bredde langs muren × højde × dybde ud i rummet, i meter) står i SIZES; modellen bygges i de mål.
 * Lokal +z er forsiden (som faklerne): en ting op ad en mur vender ind i rummet.
 */

/** Murens halve tykkelse (castleWalls.ts: T = 1,2): rummets indvendige flade ligger så langt inde. */
const FACE = 0.6;
/** Luft mellem muren og det, der står op ad den. */
const GAP = 0.05;

export const CASTLE_FURNITURE_SIZES = {
  pillar: [1.2, 7, 1.2],
  statue: [1.4, 3.4, 1.4],
  bench: [2, 0.5, 0.5],
  pew: [4, 1, 0.7],
  table: [3, 0.8, 1.1],
  table_long: [16, 0.8, 1.6],
  throne: [1.2, 2.6, 1.2],
  bookcase: [3, 3.2, 0.6],
  bookcase_double: [5, 3.2, 0.8],
  shelf: [3, 2.4, 0.6],
  sarcophagus: [2.4, 1.1, 1.1],
  sarcophagus_great: [3, 1.4, 1.3],
  chest: [1.2, 0.7, 0.7],
  barrel: [0.8, 1.1, 0.8],
  rack: [2.4, 2.2, 0.5],
  armor: [0.8, 2, 0.8],
  bed: [1.2, 1.6, 2.2],
  winch: [2.4, 1.6, 1.2],
  hearth: [4, 3.5, 1.4],
  lectern: [1, 1.2, 1.2],
  altar: [3.5, 1.2, 1.6],
  well: [3, 1, 3],
  planter: [3, 1.2, 0.8],
  tree_dead: [1.2, 5, 1.2],
} as const satisfies Record<string, readonly [number, number, number]>;

export type CastleFurniturePart = keyof typeof CASTLE_FURNITURE_SIZES;

type Side = "n" | "s" | "e" | "w";

const box = (part: string, x: number, z: number, sx: number, sy: number, sz: number, rotY: number): Prop => ({
  kind: "block",
  x,
  y: 0,
  z,
  rotY,
  sx,
  sy,
  sz,
  part,
});

/** En ting fra SIZES midt i rummet, drejet `rotY` (0 = forsiden mod nord, +z). */
const free = (part: CastleFurniturePart, x: number, z: number, rotY = 0, scale: readonly [number, number, number] = [1, 1, 1]): Prop => {
  const [w, h, d] = CASTLE_FURNITURE_SIZES[part];
  return box(part, x, z, w * scale[0], h * scale[1], d * scale[2], rotY);
};

/**
 * En ting op ad en af rummets mure, med forsiden ind i rummet. `at` er positionen langs muren (x for nord- og
 * sydmuren, z for øst- og vestmuren). Øst er -x (rummets x0), vest +x (x1).
 */
const against = (r: CastleRoom, side: Side, at: number, part: CastleFurniturePart): Prop => {
  const [w, h, d] = CASTLE_FURNITURE_SIZES[part];
  const inset = FACE + GAP + d / 2;
  switch (side) {
    case "s":
      return box(part, at, r.z0 + inset, w, h, d, 0);
    case "n":
      return box(part, at, r.z1 - inset, w, h, d, Math.PI);
    case "w":
      return box(part, r.x1 - inset, at, w, h, d, -Math.PI / 2);
    case "e":
      return box(part, r.x0 + inset, at, w, h, d, Math.PI / 2);
  }
};

const many = (r: CastleRoom, side: Side, ats: readonly number[], part: CastleFurniturePart) => ats.map((at) => against(r, side, at, part));

/** Inventaret pr. rum på stueetagen. */
function groundRooms(room: (id: string) => CastleRoom): Prop[] {
  const gate = room("ground_gatehouse");
  const barracks = room("ground_barracks");
  const armoury = room("ground_armoury");
  const vest = room("ground_vestibule");
  const portraits = room("ground_portraits");
  const banquet = room("ground_banquet");
  const library = room("ground_library");
  const forbidden = room("ground_forbidden");
  const kitchen = room("ground_kitchen");
  const larder = room("ground_larder");
  const servants = room("ground_servants");
  const quarters = room("ground_quarters");
  const north = room("ground_north");
  const sacristy = room("ground_sacristy");
  const chapel = room("ground_chapel");
  const garden = room("ground_garden");
  const orangery = room("ground_orangery");
  const mausoleum = room("ground_mausoleum");
  return [
    // Portbygningen: fire søjler, spillene til faldgitteret og våbenstativer langs siderne.
    free("pillar", 8, -63),
    free("pillar", -8, -63),
    free("pillar", 8, -73),
    free("pillar", -8, -73),
    ...many(gate, "s", [-8, 8], "winch"),
    ...many(gate, "n", [-12, 12], "chest"),
    ...many(gate, "w", [-75, -61.5], "rack"),
    ...many(gate, "e", [-75, -61.5], "rack"),
    // Vagtkasernen: køjer langs vestmuren, et bord med bænke og stativer mod syd.
    ...many(barracks, "w", [-75, -71, -67, -63], "bed"),
    free("table", 25, -68),
    free("bench", 25, -69.15),
    free("bench", 25, -66.85, Math.PI),
    ...many(barracks, "s", [21, 29], "rack"),
    ...many(barracks, "n", [21, 29], "chest"),
    // Våbenkammeret: stativer mod øst, rustninger på stativ og kister.
    ...many(armoury, "e", [-74, -70.5, -65.5, -62], "rack"),
    free("armor", -26, -72),
    free("armor", -26, -68),
    free("armor", -26, -64),
    ...many(armoury, "s", [-31, -21], "chest"),
    ...many(armoury, "n", [-31, -21], "rack"),
    // Vestibulen: fyrstens forfædre langs væggene og fire søjler.
    ...many(vest, "w", [-54, -49, -44], "statue"),
    ...many(vest, "e", [-54, -49, -44], "statue"),
    free("pillar", 6, -52),
    free("pillar", -6, -52),
    free("pillar", 6, -46),
    free("pillar", -6, -46),
    // Portrætgalleriet: bænke foran malerierne.
    free("bench", 20, -24.5, Math.PI),
    free("bench", 20, -35.5),
    // Gildesalen: to lange borde med bænke, højbord og trone mod nord, søjlerækker og et ildsted mod vest.
    free("table_long", 8, -2, Math.PI / 2),
    free("table_long", -8, -2, Math.PI / 2),
    ...[-8, -4, 0, 4].flatMap((z) => [
      free("bench", 9.35, z, -Math.PI / 2, [1.6, 1, 1]),
      free("bench", 6.65, z, Math.PI / 2, [1.6, 1, 1]),
      free("bench", -6.65, z, -Math.PI / 2, [1.6, 1, 1]),
      free("bench", -9.35, z, Math.PI / 2, [1.6, 1, 1]),
    ]),
    free("table", 0, 8.6, Math.PI, [4, 1, 1.2]),
    free("throne", 0, 10.4, Math.PI),
    ...[-12, -4, 4].flatMap((z) => [free("pillar", 16, z), free("pillar", -16, z)]),
    against(banquet, "w", -2, "hearth"),
    against(banquet, "e", -3, "hearth"),
    // Biblioteket: reoler langs alle mure, fire dobbeltreoler midt i og en læsepult.
    ...many(library, "s", [31.5, 35, 38.5, 42, 45.5, 49, 52.5], "bookcase"),
    ...many(library, "n", [31, 42, 45.5, 49, 52.5], "bookcase"),
    ...many(library, "w", [-33, -29.5, -26, -14, -10.5, -7], "bookcase"),
    free("bookcase_double", 41, -27),
    free("bookcase_double", 49, -27),
    free("bookcase_double", 41, -13),
    free("bookcase_double", 49, -13),
    free("lectern", 45, -20, -Math.PI / 2),
    free("table", 36, -20, Math.PI / 2),
    // Det forbudte bibliotek: reoler hele vejen rundt og et læsebord med okkulte skrifter.
    ...many(forbidden, "w", [-27.5, -24, -20.5, -17, -13.5], "bookcase"),
    ...many(forbidden, "n", [60.5, 64, 67.5], "bookcase"),
    ...many(forbidden, "s", [60.5, 64, 67.5], "bookcase"),
    free("lectern", 64, -20, -Math.PI / 2),
    // Køkkenet: to ildsteder, slagtebænke, hylder og tønder; Kældertrappen ned til fangekælderen.
    against(kitchen, "e", -14, "hearth"),
    against(kitchen, "s", -38, "hearth"),
    free("table", -38, -21, 0, [1, 1.1, 1.1]),
    free("table", -38, -14.5, 0, [1, 1.1, 1.1]),
    ...many(kitchen, "s", [-48, -31.5], "shelf"),
    ...many(kitchen, "n", [-42.5, -40.5], "barrel"),
    // Spisekammeret: hylder, tønder og kister.
    ...many(larder, "e", [0.5, 6.5], "shelf"),
    ...many(larder, "s", [-54, -42.5], "barrel"),
    ...many(larder, "n", [-54, -42.5], "barrel"),
    // Tjenergangen og Tjenerkvarteret.
    against(servants, "n", -34, "bench"),
    against(servants, "s", -38.6, "chest"),
    ...many(quarters, "e", [13, 18.5], "bed"),
    ...many(quarters, "w", [12, 16, 20], "bed"),
    // Nordgangen: bænke mod gården og statuer mod Gildesalen.
    ...many(north, "n", [-14, 14], "bench"),
    ...many(north, "s", [-22, -14, 14, 22], "statue"),
    // Sakristiet: skabe, et bord og kister.
    ...many(sacristy, "w", [-1, 10], "shelf"),
    free("table", 40.6, 5, Math.PI / 2, [0.8, 1, 1]),
    ...many(sacristy, "e", [0, 11], "chest"),
    // Slotskapellet: alteret mod vest og bænkerækker på begge sider af midtergangen (en er skubbet skæv).
    against(chapel, "w", 29, "altar"),
    ...[36, 39.5, 43, 46.5].flatMap((x, i) => [
      free("pew", x, 33.6, Math.PI / 2 + (i === 2 ? 0.18 : 0)),
      free("pew", x, 24.4, Math.PI / 2 + (i === 1 ? -0.12 : 0)),
    ]),
    // Den døde have: brønd, statuer, bede og døde træer.
    free("well", 0, 40),
    free("statue", 12, 32, Math.PI / 2),
    free("statue", -12, 32, -Math.PI / 2),
    free("statue", 12, 48, Math.PI / 2),
    free("statue", -12, 48, -Math.PI / 2),
    free("planter", 22, 40, Math.PI / 2, [2, 1, 1.5]),
    free("planter", -22, 40, -Math.PI / 2, [2, 1, 1.5]),
    free("tree_dead", 20, 51),
    free("tree_dead", -20, 27),
    free("tree_dead", -21, 53),
    // Orangeriet: plantekar langs murene og et dødt træ i midten.
    ...many(orangery, "e", [26, 30, 34, 38, 42], "planter"),
    ...many(orangery, "n", [-52, -48, -44, -40, -36, -32], "planter"),
    free("tree_dead", -41, 37),
    // Mausoleet: fyrstens store sarkofag mod nord, slægten langs siderne og to statuer ved døren.
    against(mausoleum, "n", 0, "sarcophagus_great"),
    ...many(mausoleum, "e", [62, 67], "sarcophagus"),
    ...many(mausoleum, "w", [62, 67], "sarcophagus"),
    free("statue", 6, 60),
    free("statue", -6, 60),
  ];
}

/** Trapperne som massive kasser (man kan ikke gå på dem endnu; et zoneskift ved foden kommer senere). */
function stairs(floorId: CastleFloorId): Prop[] {
  return CASTLE_STAIRS.filter((s) => s.from === floorId).map((s) => {
    const { x0, z0, x1, z1 } = s.rect;
    // Op: en massiv trappe op til loftet. Ned: en brystning rundt om trappeskakten.
    const up = s.to !== "dungeon";
    return box(up ? "stair_up" : "stair_down", (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, up ? CASTLE_FLOORS[floorId].ceiling : 1.1, z1 - z0, 0);
  });
}

/** Afstand mellem vægfaklerne langs en mur. */
const TORCH_STEP = 14;

/**
 * Flere vægfakler: hver mur får en fakkel for hver TORCH_STEP m (castleWalls.ts sætter kun én midt på de lange
 * mure). Fakler holder sig fra døre, hjørner, de eksisterende fakler og høje møbler op ad muren. Lyset er en
 * pulje, der flyttes til de nærmeste fakler (environment.ts), så flere fakler koster ikke flere lys.
 */
function extraTorches(floor: CastleFloor, items: readonly Prop[]): Prop[] {
  const out: Prop[] = [];
  const tall = items.filter((p): p is Extract<Prop, { kind: "block" }> => p.kind === "block" && p.sy > 1.2);
  for (const r of floor.rooms) {
    if (r.kind === "cell" || r.kind === "courtyard") continue;
    const cx = (r.x0 + r.x1) / 2;
    const cz = (r.z0 + r.z1) / 2;
    const long = r.x1 - r.x0 >= r.z1 - r.z0 ? "x" : "z";
    const walls = [
      { axis: "x" as const, at: r.z0, a: r.x0, b: r.x1, mid: cx, rotY: 0, face: (u: number) => [u, r.z0 + FACE] as const },
      { axis: "x" as const, at: r.z1, a: r.x0, b: r.x1, mid: cx, rotY: Math.PI, face: (u: number) => [u, r.z1 - FACE] as const },
      { axis: "z" as const, at: r.x1, a: r.z0, b: r.z1, mid: cz, rotY: -Math.PI / 2, face: (u: number) => [r.x1 - FACE, u] as const },
      { axis: "z" as const, at: r.x0, a: r.z0, b: r.z1, mid: cz, rotY: Math.PI / 2, face: (u: number) => [r.x0 + FACE, u] as const },
    ];
    for (const w of walls) {
      const doors = floor.doors.filter((d) => d.axis === w.axis && d.at === w.at);
      // Midten har castleWalls.ts allerede (på de lange mure); her kommer resten i trin af TORCH_STEP.
      const n = Math.floor((w.b - w.a - 3) / 2 / TORCH_STEP);
      // Korte mure får kun en fakkel i midten, hvis de er lange nok.
      const spots = w.axis === long || w.b - w.a < 16 ? [] : [w.mid];
      for (let k = 1; k <= n; k++) spots.push(w.mid - k * TORCH_STEP, w.mid + k * TORCH_STEP);
      for (const u of spots) {
        if (u < w.a + 1.5 || u > w.b - 1.5) continue;
        if (doors.some((d) => u > d.from - 1.5 && u < d.to + 1.5)) continue;
        const [x, z] = w.face(u);
        // Ikke bag reoler, statuer, ildsteder og andet højt op ad muren.
        if (tall.some((p) => Math.abs(p.x - x) < Math.max(p.sx, p.sz) / 2 + 0.6 && Math.abs(p.z - z) < Math.max(p.sx, p.sz) / 2 + 0.6)) continue;
        out.push({ kind: "torch", x, y: 0, z, rotY: w.rotY, lit: true, mount: "wall" });
      }
    }
  }
  return out;
}

export function castleFurniture(floorId: CastleFloorId): Prop[] {
  const floor = CASTLE_FLOORS[floorId];
  const room = (id: string) => {
    const r = floor.rooms.find((x) => x.id === id);
    if (!r) throw new Error(`Ukendt rum ${id}`);
    return r;
  };
  const items = [...(floorId === "ground" ? groundRooms(room) : []), ...stairs(floorId)];
  return [...items, ...extraTorches(floor, items)];
}

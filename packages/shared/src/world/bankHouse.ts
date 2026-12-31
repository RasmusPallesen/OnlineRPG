/**
 * Banken i Floddal (6.167): mål og inventar i husets eget koordinatsystem, så kollisionen (floddal.ts), døren (doors.ts)
 * og tegningen (client/engine/floddalBank.ts) følges ad. `x` er langs facaden og `z` ud ad døren; `y` er over jorden.
 * Gulvet ligger i jordhøjde, så figurer og dør står rigtigt.
 */
export const BANK_HOUSE = {
  /** Udvendige mål uden søjlegangen. */
  w: 10.5,
  d: 13,
  wall: 0.5,
  /** Loftet i hallen, og hvor taget begynder. */
  ceiling: 4.8,
  eaves: 5.5,
  door: { width: 2.4, height: 3 },
  /** Søjlegangen mod gaden. */
  porch: 2.2,
  columns: [-4.5, -1.85, 1.85, 4.5],
  columnZ: 8.25,
  /** Hallens fire piller. */
  piers: [[-3.2, 4.1], [3.2, 4.1], [-3.2, 1.5], [3.2, 1.5]],
  /** Skranken går fra væg til væg med et gitter ovenpå. */
  counter: { z: -0.6, depth: 0.75, height: 1.12, grille: 2.5 },
  /** Bænkene langs siderne. */
  benches: [[-4.4, 2.8], [4.4, 2.8]],
  /** Her står bankøren. */
  teller: { x: 0, z: -1.95 },
  /** Lysekronen, og lamperne på gitteret og bagvæggen. */
  lights: [[0, 3.35, 2.8], [-3.3, 2.75, -0.6], [3.3, 2.75, -0.6], [0, 3.6, -4.6]],
} as const;

/** Midten af døren i husets koordinater. */
export const BANK_DOOR_Z = BANK_HOUSE.d / 2 - BANK_HOUSE.wall / 2;

export function bankBoxes() {
  const { w, d, wall: t, eaves, door, columns, columnZ, piers, counter, benches, ceiling, porch } = BANK_HOUSE;
  const box = (x: number, z: number, sx: number, sz: number, sy: number, y = 0) => ({ x, z, y, sx, sy, sz });
  const side = (w - door.width) / 2;
  return [
    box(0, -(d - t) / 2, w, t, eaves),
    ...[-1, 1].flatMap((s) => [box((s * (w - t)) / 2, 0, t, d - 2 * t, eaves), box(s * (door.width / 2 + side / 2), BANK_DOOR_Z, side, t, eaves)]),
    box(0, BANK_DOOR_Z, door.width, t, eaves - door.height, door.height),
    ...columns.map((x) => box(x, columnZ, 0.62, 0.62, eaves - 0.7)),
    ...piers.map(([x, z]) => box(x, z, 0.5, 0.5, ceiling)),
    box(0, counter.z, w - 2 * t, counter.depth, counter.height),
    box(0, counter.z, w - 2 * t, 0.1, counter.grille - counter.height, counter.height),
    ...benches.map(([x, z]) => box(x, z, 0.5, 1.9, 0.48)),
    // Loftet over hallen, bjælkeværket over søjlerne og taget i to trin.
    box(0, 0, w, d, eaves - ceiling, ceiling),
    box(0, d / 2 + porch / 2, w, porch, 0.7, eaves - 0.7),
    box(0, porch / 2, w * 0.66, d + porch, 1.2, eaves),
    box(0, porch / 2, w * 0.3, d + porch, 1, eaves + 1.2),
  ];
}

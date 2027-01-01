import {
  VILLAGE_MODELS,
  forestDensity,
  northEast,
  pieceFootprint,
  plazaDistance,
  ravenForest,
  ravenRoad,
  ravenShore,
  roadDistance,
  shoreDistance,
  valleyForest,
  nearField,
  type FloddalPlan,
  type Prop,
  type VillageModel,
  type ZoneDef,
} from "@onlinerpg/shared";

/**
 * Farverne på minimappet, regnet ud fra zonens egne formler og rekvisitter, så kortet altid passer med
 * verden og nye zoner får et kort af sig selv. Ren matematik uden DOM; ui/mapTiles.ts tegner felterne.
 */

type Rgb = readonly [number, number, number];

const GRASS: Rgb = [116, 138, 74];
const ROCK: Rgb = [128, 122, 112];
const COBBLE: Rgb = [172, 160, 138];
const MEADOW: Rgb = [134, 154, 84];
const FOREST: Rgb = [60, 88, 50];
const HIGHLAND: Rgb = [138, 134, 112];
/** Markerne ved Floddal. */
const FIELD: Record<FloddalPlan.Crop, Rgb> = { wheat: [204, 172, 82], barley: [196, 182, 108], cabbage: [104, 138, 82], stubble: [190, 162, 106], plough: [128, 98, 72] };
const ROAD: Rgb = [206, 182, 134];
const WATER: Rgb = [62, 112, 142];
const ASH: Rgb = [100, 88, 80];
const SNOW: Rgb = [216, 226, 234];
const SPRUCE: Rgb = [112, 136, 136];
const ICE: Rgb = [142, 190, 214];
const FLOOR: Rgb = [112, 101, 88];
const OUTSIDE: Rgb = [20, 17, 14];

const clamp01 = (v: number) => Math.min(Math.max(v, 0), 1);
const blend = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

type Block = Extract<Prop, { kind: "block" }>;

/** Lukker blokken et rum af? Overliggere og gitre tæller med, så døre ikke gør rummet åbent udadtil. */
const seals = (b: Block) => b.part !== "ceiling" && (b.sy >= 4 || b.part === "lintel" || b.part === "portcullis" || b.part === "secret_door");

/**
 * Hvad der er inde i en krypt eller et slot: alt, man ikke kan nå fra zonens kant uden at gå gennem en mur.
 * Et gitter på 1 m er fint nok, for murene er tykkere end det.
 */
export function insideMask(size: number, layout: readonly Prop[]): (x: number, z: number) => boolean {
  const n = Math.ceil(size);
  const half = size / 2;
  // 0 = ikke besøgt, 1 = mur, 2 = udenfor.
  const cells = new Uint8Array(n * n);
  for (const b of layout) {
    if (b.kind !== "block" || !seals(b)) continue;
    const hx = Math.max(b.sx, 1.2) / 2;
    const hz = Math.max(b.sz, 1.2) / 2;
    const cos = Math.cos(b.rotY);
    const sin = Math.sin(b.rotY);
    const r = Math.hypot(hx, hz);
    for (let iz = Math.max(0, Math.floor(b.z - r + half)); iz <= Math.min(n - 1, Math.ceil(b.z + r + half)); iz++)
      for (let ix = Math.max(0, Math.floor(b.x - r + half)); ix <= Math.min(n - 1, Math.ceil(b.x + r + half)); ix++) {
        const dx = ix + 0.5 - half - b.x;
        const dz = iz + 0.5 - half - b.z;
        if (Math.abs(dx * cos - dz * sin) <= hx && Math.abs(dx * sin + dz * cos) <= hz) cells[iz * n + ix] = 1;
      }
  }
  const queue: number[] = [];
  const visit = (ix: number, iz: number) => {
    if (ix < 0 || iz < 0 || ix >= n || iz >= n || cells[iz * n + ix]) return;
    cells[iz * n + ix] = 2;
    queue.push(iz * n + ix);
  };
  for (let i = 0; i < n; i++) {
    visit(i, 0);
    visit(i, n - 1);
    visit(0, i);
    visit(n - 1, i);
  }
  while (queue.length > 0) {
    const c = queue.pop()!;
    const ix = c % n;
    const iz = (c - ix) / n;
    visit(ix + 1, iz);
    visit(ix - 1, iz);
    visit(ix, iz + 1);
    visit(ix, iz - 1);
  }
  return (x, z) => {
    const ix = Math.floor(x + half);
    const iz = Math.floor(z + half);
    return ix >= 0 && iz >= 0 && ix < n && iz < n && cells[iz * n + ix] !== 2;
  };
}

/** Jordens farve i et punkt. `texel` er pixelens side i meter: floder og veje bliver aldrig smallere end den. */
export type GroundColor = (x: number, z: number, height: number, slope: number, texel: number) => Rgb;

export function groundColor(zone: ZoneDef, layout: readonly Prop[], paving: (x: number, z: number) => number): GroundColor {
  const rocky = (base: Rgb, slope: number) => blend(base, ROCK, clamp01((slope - 0.55) / 0.5));
  switch (zone.look) {
    case "valley":
      return (x, z, _h, slope, texel) => {
        const min = texel / 2;
        if (shoreDistance(x, z, 20) < min - 0.5) return WATER;
        if (plazaDistance(x, z) < 0) return COBBLE;
        if (roadDistance(x, z) < min - 0.5) return ROAD;
        const field = nearField(x, z);
        if (field && field.edge < 0) return FIELD[field.crop];
        let c = blend(MEADOW, HIGHLAND, clamp01((northEast(x, z) - 1200) / 1100) * 0.7);
        c = blend(c, FOREST, valleyForest(x, z));
        return rocky(c, slope);
      };
    case "raven":
      return (x, z, h, slope, texel) => {
        const min = texel / 2;
        if (ravenShore(x, z, 20) < min - 0.5) return WATER;
        if (ravenRoad(x, z) < min - 0.5) return ROAD;
        let c = blend(MEADOW, HIGHLAND, clamp01((h - 150) / 250));
        c = blend(c, FOREST, ravenForest(x, z));
        return rocky(c, slope);
      };
    case "frost":
      return (x, z, _h, slope) => (zone.ice?.(x, z) ? ICE : rocky(blend(SNOW, SPRUCE, forestDensity(x, z) * 0.7), slope * 0.8));
    case "ash":
      return (_x, _z, _h, slope) => rocky(ASH, slope);
    case "crypt":
    case "castle": {
      const inside = insideMask(zone.size, layout);
      // Dybere gulve er mørkere.
      return (x, z, h) => (inside(x, z) ? blend(FLOOR, OUTSIDE, clamp01(-h * 0.06)) : OUTSIDE);
    }
    case "outdoor":
      return (x, z, _h, slope) => (paving(x, z) < 0 ? COBBLE : rocky(GRASS, slope));
  }
}

/** Lys fra nordvest hen over bakkerne: 1 på fladt land. `dx` og `dz` er landets stigning mod +x og +z. */
export const hillShade = (dx: number, dz: number) => Math.min(Math.max(1 - (dx + dz) * 0.42, 0.68), 1.25);

/** En rekvisit som figur på kortet; målene er i meter. */
export type MapShape =
  | { kind: "circle"; x: number; z: number; r: number; color: string; detail: boolean }
  | { kind: "box"; x: number; z: number; rotY: number; sx: number; sz: number; color: string; outline: boolean; detail: boolean };

const BUILDINGS: ReadonlySet<VillageModel> = new Set(["tavern", "home_a", "home_b", "home_c", "guildhall", "guildwing", "watermill", "market", "blacksmith", "church", "windmill"]);

/** Hvad en rekvisit er på kortet, eller null, når den ikke skal med. `detail`: kun når man er zoomet ind. */
export function propShape(p: Prop, zone: ZoneDef): MapShape | null {
  switch (p.kind) {
    case "tree":
      return { kind: "circle", x: p.x, z: p.z, r: 1.7 * p.scale, color: zone.look === "frost" ? "#5f7f78" : zone.look === "ash" ? "#3e3632" : "#46662f", detail: true };
    case "rock":
      return { kind: "circle", x: p.x, z: p.z, r: 0.8 * p.scale, color: "#8d877c", detail: true };
    case "torch":
      return null;
    case "village": {
      const f = pieceFootprint(p);
      const [w, , d] = VILLAGE_MODELS[p.model].size;
      if (!f || (p.model !== "fence" && Math.max(w, d) < 0.3)) return null;
      const building = BUILDINGS.has(p.model);
      return { kind: "box", x: f.x, z: f.z, rotY: p.rotY, sx: f.halfX * 2, sz: f.halfZ * 2, color: building ? "#96523a" : "#6d5236", outline: building, detail: !building };
    }
    case "block": {
      // Loft, overliggere og andet, man går under, ville skjule det, der er nedenunder.
      if (p.part === "ceiling" || p.y > zone.height(p.x, p.z) + 2) return null;
      // Floddal: husene tegnes som i landsbyen; tagene, tingene og hegnene for sig.
      if (p.part === "roof") return null;
      if (p.part === "building") return { kind: "box", x: p.x, z: p.z, rotY: p.rotY, sx: p.sx, sz: p.sz, color: Math.min(p.sx, p.sz) < 1.2 ? "#6d5236" : "#96523a", outline: Math.min(p.sx, p.sz) >= 1.2, detail: Math.min(p.sx, p.sz) < 1.2 };
      if (p.part === "fence" || p.part?.startsWith("thing:")) return { kind: "box", x: p.x, z: p.z, rotY: p.rotY, sx: p.sx, sz: Math.max(p.sz, 0.35), color: "#6d5236", outline: false, detail: true };
      // Klosterets trappe til katakomberne er et mørkt hul; gulvet omkring den er bare jord.
      if (p.part === "kloster_gulv") return null;
      if (p.part === "kloster_trin") return { kind: "box", x: p.x, z: p.z, rotY: p.rotY, sx: p.sx, sz: p.sz, color: "#2e2a26", outline: false, detail: false };
      const indoors = zone.look === "crypt" || zone.look === "castle";
      const wall = !indoors || p.sy >= 4 || seals(p);
      const color = p.part?.startsWith("bridge") || p.part?.startsWith("jetty") ? "#8a6a44" : p.part === "portcullis" ? "#8f6a3c" : wall ? (indoors ? "#c2b190" : "#8d8475") : "#857662";
      return { kind: "box", x: p.x, z: p.z, rotY: p.rotY, sx: p.sx, sz: p.sz, color, outline: false, detail: !wall };
    }
  }
}

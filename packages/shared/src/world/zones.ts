import { CASTLE_CAMPS, CASTLE_ZONE_SIZE, DUNGEON_CAMPS, castleHeight, dungeonHeight, generateCastleLayout } from "./castleWalls";
import { castleArrival } from "./castle";
import { FROST_ARRIVAL, FROST_CAMPS, FROST_SIZE, frostHeight, frostIce, generateFrostLayout } from "./frost";
import { CRYPT_CAMPS, CRYPT_SIZE, cryptHeight, generateCryptLayout } from "./crypt";
import { CATACOMBS_CAMPS, CATACOMBS_SIZE, catacombsHeight, generateCatacombsLayout } from "./catacombs";
import { generateLayout, type Prop } from "./layout";
import { MONSTER_CAMPS, type MonsterCamp } from "./spawns";
import { WASTES_ARRIVAL, WASTES_CAMPS, WASTES_SIZE, generateWastesLayout, wastesHeight } from "./wastes";
import { FLODDAL_SPAWN, VALLEY_SIZE, VALLEY_TILE, generateValleyLayout, valleyBed, valleyStand, valleyTile, valleyWater } from "./valley";
import { SKOV_SPAWN } from "./ravenCamp";
import { RAVEN_SIZE, RAVEN_TILE, generateRavenLayout, ravenHeight, ravenTile, ravenWater } from "./ravenwood";
import { FLODDAL_CAMPS } from "./floddalCamps";
import { GOBLIN_CAMPS } from "./goblins";
import { ORC_CAMPS } from "./orcCamps";
import { TERRAIN_SEGMENTS, WORLD_SIZE, terrainHeight } from "./terrain";

/** Zonerne i spillet. Hver zone er sit eget rum på serveren med sin egen verden. */
export const ZONE_IDS = ["start", "crypt", "wastes", "castle_ground", "frost", "castle_dungeon", "valley", "catacombs", "ravenwood"] as const;
export type ZoneId = (typeof ZONE_IDS)[number];

export const isZoneId = (value: unknown): value is ZoneId =>
  typeof value === "string" && (ZONE_IDS as readonly string[]).includes(value);

export interface ZoneDef {
  id: ZoneId;
  name: string;
  /** Sidelængde i meter; zonen er centreret om origo. */
  size: number;
  /** Antal terrænceller pr. side (cellen er 2 m). */
  segments: number;
  /** Terrænets højde i et punkt. */
  height(x: number, z: number): number;
  /** Terrænets kollision, hvor den ikke følger `height` (omkring huller i jorden, som faste kasser former). */
  bed?(x: number, z: number): number;
  /** Zonens faste rekvisitter (genereres ens hver gang). */
  layout(): Prop[];
  camps: readonly MonsterCamp[];
  /** Hvor nye figurer starter og hvor man genopstår (spredes lidt, se spawnRadius). */
  spawn: { x: number; z: number; rotY: number; radius: number };
  /** Har zonen byens NPC'er? */
  npcs: boolean;
  /** Udseende: udendørs dag eller mørk krypt. */
  look: "outdoor" | "crypt" | "ash" | "castle" | "frost" | "valley" | "raven";
  /** Hvor glat er jorden i et punkt (0 = normalt, 1 = blank is)? Udeladt: ingen steder. */
  ice?(x: number, z: number): number;
  /** Vandspejlets højde i et punkt, eller null på land. Er vandet dybt, svømmer man. */
  water?(x: number, z: number): number | null;
  /**
   * Meget store zoner: `layout()` har kun de faste ting, og resten (skoven) hentes pr. felt på `size` meter.
   * Kollision og stifinding bygges kun omkring figurerne (se ZonePhysics.prepare og NavTiles).
   */
  tiles?: { size: number; props(tx: number, tz: number): Prop[] };
}

export const ZONES: Readonly<Record<ZoneId, ZoneDef>> = {
  start: {
    id: "start",
    name: "Lindevang",
    size: WORLD_SIZE,
    segments: TERRAIN_SEGMENTS,
    height: terrainHeight,
    layout: generateLayout,
    camps: MONSTER_CAMPS,
    spawn: { x: 0, z: 0, rotY: 0, radius: 6 },
    npcs: true,
    look: "outdoor",
  },
  crypt: {
    id: "crypt",
    name: "Krypten",
    size: CRYPT_SIZE,
    segments: CRYPT_SIZE / 2,
    height: cryptHeight,
    layout: generateCryptLayout,
    camps: CRYPT_CAMPS,
    spawn: { x: 0, z: -53, rotY: 0, radius: 2 },
    npcs: false,
    look: "crypt",
  },
  wastes: {
    id: "wastes",
    name: "Askeheden",
    size: WASTES_SIZE,
    segments: WASTES_SIZE / 2,
    height: wastesHeight,
    layout: generateWastesLayout,
    camps: WASTES_CAMPS,
    spawn: { x: WASTES_ARRIVAL.x, z: WASTES_ARRIVAL.z, rotY: Math.PI / 4, radius: 3 },
    npcs: true,
    look: "ash",
  },
  castle_ground: {
    id: "castle_ground",
    name: "Vampyrfyrstens slot: Stueetagen",
    size: CASTLE_ZONE_SIZE,
    segments: CASTLE_ZONE_SIZE / 2,
    height: castleHeight,
    layout: () => generateCastleLayout("ground"),
    camps: CASTLE_CAMPS,
    spawn: { ...castleArrival("ground"), radius: 2 },
    npcs: true,
    look: "castle",
  },
  castle_dungeon: {
    id: "castle_dungeon",
    name: "Vampyrfyrstens slot: Fangekælderen",
    size: CASTLE_ZONE_SIZE,
    segments: CASTLE_ZONE_SIZE / 2,
    height: dungeonHeight,
    layout: () => generateCastleLayout("dungeon"),
    camps: DUNGEON_CAMPS,
    spawn: { ...castleArrival("dungeon", "cellar_stairs"), radius: 1.5 },
    npcs: true,
    look: "castle",
  },
  frost: {
    id: "frost",
    name: "Frostplateauet",
    size: FROST_SIZE,
    segments: FROST_SIZE / 2,
    height: frostHeight,
    layout: generateFrostLayout,
    camps: FROST_CAMPS,
    spawn: { x: FROST_ARRIVAL.x, z: FROST_ARRIVAL.z, rotY: 0, radius: 3 },
    npcs: true,
    look: "frost",
    ice: frostIce,
  },
  valley: {
    id: "valley",
    name: "Dalen",
    size: VALLEY_SIZE,
    segments: VALLEY_SIZE / 2,
    height: valleyStand,
    bed: valleyBed,
    layout: generateValleyLayout,
    camps: [...FLODDAL_CAMPS, ...ORC_CAMPS, ...GOBLIN_CAMPS],
    // Torvet i Floddal: her begynder nye figurer (se NEW_CHARACTER_ZONE).
    spawn: { ...FLODDAL_SPAWN, rotY: 0, radius: 3 },
    npcs: true,
    look: "valley",
    water: valleyWater,
    tiles: { size: VALLEY_TILE, props: valleyTile },
  },
  catacombs: {
    id: "catacombs",
    name: "Krypten under klosteret",
    size: CATACOMBS_SIZE,
    segments: CATACOMBS_SIZE / 2,
    height: catacombsHeight,
    layout: generateCatacombsLayout,
    camps: CATACOMBS_CAMPS,
    spawn: { x: 0, z: -89, rotY: 0, radius: 2 },
    npcs: false,
    look: "crypt",
  },
  // Landskabet er 6.196. Skovbrynet har folk, dyr og quests (6.197); resten af skoven er tom endnu.
  ravenwood: {
    id: "ravenwood",
    name: "Ravneskoven",
    size: RAVEN_SIZE,
    segments: RAVEN_SIZE / 2,
    height: (x, z) => ravenHeight(x, z),
    layout: generateRavenLayout,
    camps: [],
    // I Skovvagtens lejr, lige inden for lågen.
    spawn: { ...SKOV_SPAWN, rotY: Math.PI / 4, radius: 1.5 },
    npcs: true,
    look: "raven",
    water: ravenWater,
    tiles: { size: RAVEN_TILE, props: ravenTile },
  },
};

export const START_ZONE = ZONES.start;

/** Zonen, nye figurer begynder i: Floddal i Dalen (6.139). Figurer med en gemt plads berøres ikke. */
export const NEW_CHARACTER_ZONE: ZoneId = "valley";

/** Rummets navn på serveren: startzonen hedder som altid, de andre efter zonen. */
export const zoneRoomName = (id: ZoneId) => (id === "start" ? "zone" : `zone_${id}`);

/** Største koordinat nogen zone rummer (til at kontrollere porte og gemte positioner). */
export const MAX_ZONE_HALF = Math.max(...ZONE_IDS.map((id) => ZONES[id].size / 2));

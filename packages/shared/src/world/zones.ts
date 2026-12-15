import { CASTLE_CAMPS, CASTLE_ZONE_SIZE, DUNGEON_CAMPS, castleHeight, dungeonHeight, generateCastleLayout } from "./castleWalls";
import { castleArrival } from "./castle";
import { FROST_ARRIVAL, FROST_CAMPS, FROST_SIZE, frostHeight, frostIce, generateFrostLayout } from "./frost";
import { CRYPT_CAMPS, CRYPT_SIZE, cryptHeight, generateCryptLayout } from "./crypt";
import { generateLayout, type Prop } from "./layout";
import { MONSTER_CAMPS, type MonsterCamp } from "./spawns";
import { WASTES_ARRIVAL, WASTES_CAMPS, WASTES_SIZE, generateWastesLayout, wastesHeight } from "./wastes";
import { TERRAIN_SEGMENTS, WORLD_SIZE, terrainHeight } from "./terrain";

/** Zonerne i spillet. Hver zone er sit eget rum på serveren med sin egen verden. */
export const ZONE_IDS = ["start", "crypt", "wastes", "castle_ground", "frost", "castle_dungeon"] as const;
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
  /** Zonens faste rekvisitter (genereres ens hver gang). */
  layout(): Prop[];
  camps: readonly MonsterCamp[];
  /** Hvor nye figurer starter og hvor man genopstår (spredes lidt, se spawnRadius). */
  spawn: { x: number; z: number; rotY: number; radius: number };
  /** Har zonen byens NPC'er? */
  npcs: boolean;
  /** Udseende: udendørs dag eller mørk krypt. */
  look: "outdoor" | "crypt" | "ash" | "castle" | "frost";
  /** Hvor glat er jorden i et punkt (0 = normalt, 1 = blank is)? Udeladt: ingen steder. */
  ice?(x: number, z: number): number;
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
    npcs: false,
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
};

export const START_ZONE = ZONES.start;

/** Rummets navn på serveren: startzonen hedder som altid, de andre efter zonen. */
export const zoneRoomName = (id: ZoneId) => (id === "start" ? "zone" : `zone_${id}`);

/** Største koordinat nogen zone rummer (til at kontrollere porte og gemte positioner). */
export const MAX_ZONE_HALF = Math.max(...ZONE_IDS.map((id) => ZONES[id].size / 2));

/**
 * Skriver slottets layout som JSON til Blender (art/castle/castle_<etage>_layout.json): rum, døre, trapper og
 * rekvisitterne (kasserne med deres `part`) for én etage. Blender-scriptet bygger ud fra filen, så modellen
 * altid passer til kollisionen i packages/shared/src/world/castle.ts og castleWalls.ts.
 *
 *   pnpm --filter @onlinerpg/client castle-layout            (stueetagen)
 *   pnpm --filter @onlinerpg/client castle-layout -- first   (en anden etage; kun stueetagen er en zone endnu)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CASTLE_FLOORS, CASTLE_FURNITURE_SIZES, CASTLE_SIZE, CASTLE_STAIRS, WALL_TORCH, generateCastleLayout, type CastleFloorId } from "@onlinerpg/shared";

const floorId = (process.argv[2] ?? "ground") as CastleFloorId;
const floor = CASTLE_FLOORS[floorId];
if (!floor) throw new Error(`Ukendt etage ${floorId}; brug dungeon, ground, first eller second.`);

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, `../art/castle/castle_${floorId}_layout.json`);
const round = (v: number) => Math.round(v * 1000) / 1000;
const props = generateCastleLayout(floorId).map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? round(v) : v])));

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify(
    {
      floor: floorId,
      size: CASTLE_SIZE,
      ceiling: floor.ceiling,
      level: floor.level,
      wallTorch: WALL_TORCH,
      furnitureSizes: CASTLE_FURNITURE_SIZES,
      rooms: floor.rooms,
      doors: floor.doors,
      voids: floor.voids,
      stairs: CASTLE_STAIRS.filter((s) => s.from === floorId || s.to === floorId),
      props,
    },
    null,
    1,
  ),
);
console.log(`${floor.rooms.length} rum og ${props.length} rekvisitter skrevet til ${path.relative(process.cwd(), out)}`);

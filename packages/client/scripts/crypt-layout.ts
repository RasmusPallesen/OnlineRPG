/**
 * Skriver kryptens layout som JSON til Blender (art/crypt/crypt_layout.json):
 * rekvisitterne (kasserne med deres `part`), gulvhøjden i et gitter og de
 * særlige steder (rampen ned og Kulen). Blender-scriptet
 * scripts/blender/build_crypt.py bygger hele krypten ud fra filen, så
 * modellen altid passer til kollisionen i packages/shared/src/world/crypt.ts.
 *
 *   pnpm --filter @onlinerpg/client crypt-layout
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CRYPT_DESCENT, CRYPT_LEVELS, CRYPT_PIT, WALL_TORCH, ZONES } from "@onlinerpg/shared";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, "../art/crypt/crypt_layout.json");
const zone = ZONES.crypt;
const n = zone.segments;
const cell = zone.size / n;
const half = zone.size / 2;
const heights: number[] = [];
for (let iz = 0; iz <= n; iz++) for (let ix = 0; ix <= n; ix++) heights.push(zone.height(-half + ix * cell, -half + iz * cell));

const round = (v: number) => Math.round(v * 1000) / 1000;
const props = zone.layout().map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? round(v) : v])));

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify({ size: zone.size, segments: n, levels: CRYPT_LEVELS, descent: CRYPT_DESCENT, pit: CRYPT_PIT, spawn: zone.spawn, wallTorch: WALL_TORCH, heights, props }, null, 1),
);
console.log(`${props.length} rekvisitter skrevet til ${path.relative(process.cwd(), out)}`);

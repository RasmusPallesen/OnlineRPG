/**
 * Skriver klosterets plan som JSON til Blender (art/monastery/monastery_layout.json): mure med overkant og åbninger,
 * støttepiller, murbrokker, inventar og grave med jordens højde. Blender-scriptet bygger ud fra filen, så modellen
 * altid passer til kollisionen i packages/shared/src/world/monastery.ts.
 *
 *   pnpm --filter @onlinerpg/client monastery-layout
 */
import fs from "node:fs";
import path from "node:path";
import { BUTTRESS, BUTTRESSES, CATACOMB_STAIR, FITTINGS, GRAVES, GRAVEYARD, GRAVEYARD_GATE, GRAVE_LIGHT, MONASTERY_WALLS, RUBBLE, monasteryPoint, valleyHeight, valleyWaters } from "@onlinerpg/shared";

const out = path.resolve(import.meta.dirname, "../art/monastery/monastery_layout.json");
const floor = valleyWaters().monastery;
/** Jordens højde over gulvet. */
const ground = (e: number, n: number) => {
  const p = monasteryPoint(e, n);
  return Math.round((valleyHeight(p.x, p.z) - floor) * 1000) / 1000;
};
/** Højderne i et gitter på 1 m, så alt kan sættes på jorden. */
const grid = { e0: -45, n0: -55, size: [96, 116] as const, step: 1 };
const heights = Array.from({ length: grid.size[1] }, (_, j) => Array.from({ length: grid.size[0] }, (_, i) => ground(grid.e0 + i, grid.n0 + j)));

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(
  out,
  JSON.stringify({ walls: MONASTERY_WALLS, buttress: BUTTRESS, buttresses: BUTTRESSES, rubble: RUBBLE, fittings: FITTINGS, graves: GRAVES, graveyard: GRAVEYARD, gate: GRAVEYARD_GATE, light: GRAVE_LIGHT, stair: CATACOMB_STAIR, ground: { ...grid, heights } }),
);
console.log(`${MONASTERY_WALLS.length} mure og ${GRAVES.length} grave skrevet til ${path.relative(process.cwd(), out)}`);

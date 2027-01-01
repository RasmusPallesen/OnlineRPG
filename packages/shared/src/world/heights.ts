import { FROST_SIZE, frostHeight } from "./frost";
import { WORLD_SIZE, terrainHeight } from "./terrain";
import { RAVEN_SIZE, ravenHeight } from "./ravenwood";
import { VALLEY_SIZE, valleyHeight } from "./valley";
import { WASTES_SIZE, wastesHeight } from "./wastes";

/**
 * Terrænet i de udendørs zoner som rene formler. Filen har sin egen indgang i pakken ("@onlinerpg/shared/heights"),
 * så en baggrundstråd i browseren kan regne på landet uden at hente fysikken og resten af spillets regler.
 */
export type OpenLand = "outdoor" | "ash" | "frost" | "valley" | "raven";

/** Sidelængden (m) og højden. `cell` er afstanden mellem de punkter, der spørges om: smalle vandløb gøres så brede, at de ses. */
export const OPEN_LANDS: Record<OpenLand, { size: number; height(x: number, z: number, cell: number): number }> = {
  outdoor: { size: WORLD_SIZE, height: terrainHeight },
  ash: { size: WASTES_SIZE, height: wastesHeight },
  frost: { size: FROST_SIZE, height: frostHeight },
  valley: { size: VALLEY_SIZE, height: (x, z, cell) => valleyHeight(x, z, cell * 0.55) },
  raven: { size: RAVEN_SIZE, height: (x, z, cell) => ravenHeight(x, z, cell * 0.55) },
};

/** Højderne i midten af `n` x `n` lige store felter, række for række fra den mindste z. */
export function landHeights(look: OpenLand, n: number): Float32Array {
  const { size, height } = OPEN_LANDS[look];
  const cell = size / n;
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out[j * n + i] = height((i + 0.5) * cell - size / 2, (j + 0.5) * cell - size / 2, cell);
  return out;
}

import { FLODDAL, gravelDistance, plazaDistance, townPoint } from "@onlinerpg/shared";
import { expect, it } from "vitest";
import { PAVING_HALF, PAVING_REACH, pavingField } from "./floddalPaving";

it("belægningskortet passer med byplanen", () => {
  const map = pavingField();
  const n = PAVING_HALF * 4;
  for (const [a, b] of [[0, 0], [40, 1], [60, 38], [-45, 20], [30, 60], [108, 112], [10, -30], [-78, -10]] as const) {
    const p = townPoint(a, b);
    const [i, j] = [Math.floor((p.x - FLODDAL.x + PAVING_HALF) * 2), Math.floor((p.z - FLODDAL.z + PAVING_HALF) * 2)];
    const at = (c: number) => (map[(j * n + i) * 2 + c]! / 127.5 - 1) * PAVING_REACH;
    const clamp = (d: number) => Math.min(Math.max(d, -PAVING_REACH), PAVING_REACH);
    expect(Math.abs(at(0) - clamp(plazaDistance(p.x, p.z))), `brosten ${a},${b}`).toBeLessThan(0.5);
    if (plazaDistance(p.x, p.z) > 0) expect(Math.abs(at(1) - clamp(gravelDistance(p.x, p.z))), `grus ${a},${b}`).toBeLessThan(0.5);
  }
});

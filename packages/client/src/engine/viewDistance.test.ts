import { ABILITIES } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { VIEW, skyScale } from "./viewDistance";

describe("synsafstand", () => {
  it("tågen lukker, før landskabet hører op", () => {
    for (const v of [VIEW.medium, VIEW.short]) expect(v.fog).toBeLessThan(v.sight);
  });

  it("himlen er altid inden for det, der tegnes, og uændret ved lang afstand", () => {
    for (const v of Object.values(VIEW)) expect(skyScale(400, v.sight) * 400).toBeLessThan(v.sight);
    expect(skyScale(400, VIEW.long.sight)).toBe(8);
  });

  it("man ser altid længere, end nogen kan ramme", () => {
    const reach = Math.max(...Object.values(ABILITIES).map((a) => a.range ?? 0));
    expect(reach).toBeGreaterThan(10);
    for (const v of Object.values(VIEW)) expect(v.figures).toBeGreaterThan(1.5 * reach);
  });
});

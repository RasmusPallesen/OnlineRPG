import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GROUND_LAYERS } from "./groundLayers";

const dir = path.resolve(import.meta.dirname, "../../public/textures/realistic");

describe("jordens lag", () => {
  it.each(GROUND_LAYERS)("%s har farve og detaljer og står i licensfilen", (name) => {
    for (const map of ["color", "detail"]) expect(fs.existsSync(path.join(dir, `${name}_${map}.webp`))).toBe(true);
    expect(fs.readFileSync(path.join(dir, "LICENSE-PolyHaven.txt"), "utf8")).toContain(`- ${name}_*`);
  });
});

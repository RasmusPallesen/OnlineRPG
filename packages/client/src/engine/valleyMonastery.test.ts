import fs from "node:fs";
import path from "node:path";
import { BUTTRESSES, CATACOMB_STAIR, FITTINGS, GRAVES, MONASTERY_WALLS, RUBBLE } from "@onlinerpg/shared";
import { expect, it } from "vitest";

it("Blender-modellen er bygget efter den plan, kollisionen bruger", () => {
  const plan = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "../../art/monastery/monastery_layout.json"), "utf8"));
  // Fejler den: kør monastery-layout, build_monastery.py og realistic-monastery (se packages/client/CLAUDE.md).
  expect(plan.walls).toEqual(JSON.parse(JSON.stringify(MONASTERY_WALLS)));
  expect(plan.buttresses).toEqual(BUTTRESSES);
  expect(plan.rubble).toEqual(RUBBLE);
  expect(plan.fittings).toEqual(FITTINGS);
  expect(plan.stair).toEqual(CATACOMB_STAIR);
  expect(plan.graves).toEqual(GRAVES);
});

import { ITEMS, isSetModel } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { hasRealisticItem } from "./assets";

describe("sættenes modeller", () => {
  it("alle genstande fra et sæt har en bagt model", () => {
    for (const { id, visual } of Object.values(ITEMS)) if (visual && "model" in visual && isSetModel(visual.model)) expect(hasRealisticItem(visual.model), `${id}: ${visual.model}`).toBe(true);
  });
});

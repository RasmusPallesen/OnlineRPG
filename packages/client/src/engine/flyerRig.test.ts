import { describe, expect, it } from "vitest";
import { FLYER_CLIPS, FLYER_CLIP_FOR, missingFlyerClips } from "./flyerRig";

describe("flyvende væsner (flagermusen)", () => {
  it("hver bevægelse bruger et klip, som modellen skal have", () => {
    for (const clip of Object.values(FLYER_CLIP_FOR)) expect(FLYER_CLIPS).toContain(clip);
  });

  it("finder de klip, der mangler", () => {
    expect(missingFlyerClips(["Hover", "Fly", "Attack", "Hit", "Death"])).toEqual([]);
    expect(missingFlyerClips(["Hover", "Fly"])).toEqual(["Attack", "Hit", "Death"]);
  });
});

import { describe, expect, it } from "vitest";
import { QUADRUPED_CLIPS, QUADRUPED_CLIP_FOR, missingClips } from "./quadrupedRig";

describe("firbenede dyr (frostbjørnen)", () => {
  it("hver bevægelse bruger et klip, som modellen skal have", () => {
    for (const clip of Object.values(QUADRUPED_CLIP_FOR)) expect(QUADRUPED_CLIPS).toContain(clip);
  });

  it("finder de klip, der mangler", () => {
    expect(missingClips(QUADRUPED_CLIPS, ["Idle", "Walk", "Run", "Attack", "Hit", "Death"])).toEqual([]);
    expect(missingClips(QUADRUPED_CLIPS, ["Idle", "Walk"])).toEqual(["Run", "Attack", "Hit", "Death"]);
  });
});

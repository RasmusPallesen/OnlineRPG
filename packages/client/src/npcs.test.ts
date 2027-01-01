import { NPCS } from "@onlinerpg/shared";
import { describe, expect, it } from "vitest";
import { npcQuestMarkers } from "./npcs";

const marks = (npc: string, active: Record<string, number[]> = {}, done: string[] = [], level = 30) => npcQuestMarkers(NPCS[npc]!, { active, done }, null, level);

describe("mærker over NPC'erne (6.176)", () => {
  it("fagets mærke står for sig og rører ikke det almindelige", () => {
    expect(marks("hedvig")).toEqual({ story: null, craft: "available" });
    const before = marks("brand")!;
    const during = marks("brand", { fag_malm: [0] })!;
    expect(before.craft).toBe("available");
    expect(during.craft).toBe("active");
    expect(during.story).toBe(before.story);
  });
  it("uden quests er der intet mærke", () => {
    expect(marks("hedvig", {}, [], 0)).toBeNull();
  });
});

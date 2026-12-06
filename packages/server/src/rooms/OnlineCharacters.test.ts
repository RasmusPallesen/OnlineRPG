import { describe, expect, it } from "vitest";
import { RateLimiter } from "../auth/api";
import { OnlineCharacters } from "./OnlineCharacters";

describe("OnlineCharacters", () => {
  it("smider den gamle session ud og venter på at den frigives", async () => {
    const online = new OnlineCharacters();
    const events: string[] = [];
    const first = await online.claim(1, () => {
      events.push("kick");
      // Den gamle session gemmer asynkront og frigiver derefter.
      setTimeout(() => {
        events.push("saved");
        first.release();
      }, 10);
    });
    expect(online.isOnline(1)).toBe(true);

    const second = await online.claim(1, () => {});
    events.push("claimed");
    expect(events).toEqual(["kick", "saved", "claimed"]);
    expect(online.isOnline(1)).toBe(true);

    // En sen frigivelse fra den gamle session må ikke fjerne den nye.
    first.release();
    expect(online.isOnline(1)).toBe(true);
    second.release();
    expect(online.isOnline(1)).toBe(false);
  });
});

describe("RateLimiter", () => {
  it("tillader et antal forsøg pr. vindue", () => {
    const limiter = new RateLimiter(2, 1000);
    expect(limiter.allow("a", 0)).toBe(true);
    expect(limiter.allow("a", 10)).toBe(true);
    expect(limiter.allow("a", 20)).toBe(false);
    expect(limiter.allow("b", 20)).toBe(true);
    expect(limiter.allow("a", 1000)).toBe(true);
  });
});

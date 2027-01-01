import { describe, expect, it } from "vitest";
import { SliceQueue, finish, runUntil } from "./slices";

/** Et ur, der går 1 ms, hver gang nogen ser på det. */
const clock = () => {
  let t = 0;
  return () => ++t;
};
function* count(to: number, log: string[] = [], name = ""): Generator<void, number> {
  for (let i = 0; i < to; i++) {
    log.push(`${name}${i}`);
    yield;
  }
  return to;
}

describe("arbejde i bidder", () => {
  it("finish giver resultatet, runUntil stopper til tiden og fortsætter, hvor den slap", () => {
    expect(finish(count(5))).toBe(5);
    const log: string[] = [];
    const work = count(10, log);
    expect(runUntil(work, 4, clock())).toBe(false);
    expect(log.length).toBe(4);
    expect(runUntil(work, Infinity)).toBe(true);
    expect(log.length).toBe(10);
  });

  it("køen tager én opgave ad gangen og bruger flere billeder på dem", async () => {
    const queue = new SliceQueue();
    const log: string[] = [];
    const done = Promise.all([queue.add(count(6, log, "a")), queue.add(count(6, log, "b"))]);
    queue.run(clock());
    expect(log.length).toBeLessThan(7);
    for (let i = 0; i < 20; i++) queue.run(clock());
    await done;
    expect(log).toEqual(["a0", "a1", "a2", "a3", "a4", "a5", "b0", "b1", "b2", "b3", "b4", "b5"]);
  });

  it("en opgave, der fejler, spærrer ikke for de næste", async () => {
    const queue = new SliceQueue();
    const bad = queue.add(
      // eslint-disable-next-line require-yield
      (function* (): Generator<void, void> {
        throw new Error("nej");
      })(),
    );
    const good = queue.add(count(2));
    const failed = expect(bad).rejects.toThrow("nej");
    for (let i = 0; i < 5; i++) queue.run();
    await failed;
    await good;
  });
});

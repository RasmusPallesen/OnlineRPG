import { expect, it } from "vitest";
import { retry } from "./retry";

it("henter igen, til det lykkes, og giver op med den sidste fejl", async () => {
  let calls = 0;
  const flaky = (ok: number) => async () => {
    if (++calls < ok) throw new Error(`fejl ${calls}`);
    return "hentet";
  };
  expect(await retry(flaky(3), [0, 0])).toBe("hentet");
  expect(calls).toBe(3);
  calls = 0;
  await expect(retry(flaky(9), [0, 0])).rejects.toThrow("fejl 3");
});

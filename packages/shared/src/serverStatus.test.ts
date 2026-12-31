import { expect, test } from "vitest";
import { populationOf } from "./serverStatus";

test("befolkningen følger antallet af spillere", () => {
  expect([0, 9, 10, 29, 30, 200].map(populationOf)).toEqual(["low", "low", "medium", "medium", "high", "high"]);
});

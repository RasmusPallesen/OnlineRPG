import { describe, expect, it } from "vitest";
import { runChecks, failed } from "./checks";
import { BAD, GOOD, stub } from "./golden";
import { runScenario } from "./harness";
import { SCENARIOS } from "./scenarios";

const byId = (id: string) => SCENARIOS.find((s) => s.id === id)!;

describe("spilmester-evaluering (faste svar, ingen rigtig AI)", () => {
  it("har et godt svar til hver situation", () => {
    for (const s of SCENARIOS) expect(GOOD[s.id], s.id).toBeTruthy();
  });

  for (const s of SCENARIOS) {
    it(`prompten til "${s.id}" følger aftalen`, async () => {
      const o = await runScenario(s, stub(GOOD[s.id]!));
      const sent = JSON.parse(o.prompt.slice(o.prompt.indexOf("\n") + 1)) as { players: unknown; world: { playersOnline: number } };
      expect(sent.world.playersOnline).toBe(s.online.count);
      // Aldrig navne: spillerne er kun tal og steder.
      expect(JSON.stringify(sent.players)).not.toMatch(/"(name|username|account|playerName)"/);
      expect(o.prompt.length).toBeLessThan(62_000); // 60.000 før Ravneskovens 46 nye arter (6.200)
      expect(o.system).toContain("JSON schema");
    });

    it(`godt svar består i "${s.id}"`, async () => {
      const o = await runScenario(s, stub(GOOD[s.id]!));
      expect(failed(runChecks(o)), o.lines.join("\n")).toEqual([]);
    });
  }

  for (const b of BAD) {
    it(`fanger "${b.fault}" i "${b.id}"`, async () => {
      const o = await runScenario(byId(b.id), stub(b.answer));
      const names = failed(runChecks(o)).map((c) => c.name);
      expect(names).toContain(b.expectFail);
    });
  }

  it("situationerne ser ikke hinandens indhold", async () => {
    const a = await runScenario(byId("nybegyndere"), stub(GOOD.nybegyndere!));
    const b = await runScenario(byId("ingen-spillere"), stub(GOOD["ingen-spillere"]!));
    expect(b.prompt).not.toContain("eval_vagt");
    expect(a.ok).toBe(true);
  });
});

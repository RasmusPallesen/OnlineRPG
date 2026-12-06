import { beforeAll, describe, expect, it } from "vitest";
import { terrainHeight } from "../world/terrain";
import { CharacterBody, EMPTY_INPUT, SIM_DT, type MoveInput } from "./character";
import { ZonePhysics, loadRapier } from "./physics";

let physics: ZonePhysics;

beforeAll(async () => {
  physics = new ZonePhysics(await loadRapier());
});

function run(body: CharacterBody, input: Partial<MoveInput>, seconds: number) {
  const full = { ...EMPTY_INPUT, ...input };
  for (let t = 0; t < seconds; t += SIM_DT) body.step(full);
}

describe("terræn-kollision", () => {
  it("heightfield ligger hvor terrainHeight siger (gitterpunkter)", () => {
    // Punkter væk fra spawn, så terrænet er bakket.
    for (const [x, z] of [[-40, 30], [50, -44], [-62, -70], [30, 56]] as const) {
      const toi = physics.castRayStatic({ x, y: 200, z }, { x: 0, y: -1, z: 0 }, 400);
      expect(toi).not.toBeNull();
      const hitY = 200 - toi!;
      expect(Math.abs(hitY - terrainHeight(x, z))).toBeLessThan(0.05);
    }
  });
});

describe("CharacterBody", () => {
  it("lander på jorden og står stille", () => {
    const body = new CharacterBody(physics, 0, 0);
    run(body, {}, 1);
    expect(body.state.grounded).toBe(true);
    expect(body.state.locomotion).toBe("idle");
    expect(body.state.y).toBeCloseTo(terrainHeight(0, 0), 1);
    body.dispose();
  });

  it("løber fremad i kameraets retning med løbefart", () => {
    const body = new CharacterBody(physics, 0, 0);
    run(body, {}, 0.5);
    const startZ = body.state.z;
    run(body, { forward: 1, yaw: 0 }, 1);
    expect(body.state.z - startZ).toBeGreaterThan(5.5);
    expect(Math.abs(body.state.x)).toBeLessThan(0.01);
    expect(body.state.locomotion).toBe("run");
    body.dispose();
  });

  it("følger terrænet op og ned ad bakker uden at miste jordkontakt", () => {
    const body = new CharacterBody(physics, -30, 30);
    run(body, {}, 0.5);
    let airborneSteps = 0;
    for (let i = 0; i < 180; i++) {
      body.step({ ...EMPTY_INPUT, forward: 1, yaw: Math.PI * 0.75 });
      if (!body.state.grounded) airborneSteps++;
    }
    expect(airborneSteps).toBeLessThan(10);
    expect(Math.abs(body.state.y - terrainHeight(body.state.x, body.state.z))).toBeLessThan(0.4);
    body.dispose();
  });

  it("kan ikke gå gennem ruinens mur", () => {
    // Muren ligger ved z = -16, x fra 5 til 15. Start syd for den og løb nordpå (-z).
    const body = new CharacterBody(physics, 8, -10);
    run(body, {}, 0.5);
    run(body, { forward: 1, yaw: Math.PI }, 3);
    expect(body.state.z).toBeGreaterThan(-16);
    body.dispose();
  });

  it("går op ad trappen til platformen", () => {
    // Trappen går fra z ≈ -8 mod platformen ved z ≈ -13.5 (x = 11.5).
    const body = new CharacterBody(physics, 11.5, -6);
    run(body, {}, 0.5);
    const groundY = body.state.y;
    run(body, { forward: 1, yaw: Math.PI, walk: true }, 3);
    expect(body.state.y - groundY).toBeGreaterThan(1);
    body.dispose();
  });

  it("hopper og lander igen", () => {
    const body = new CharacterBody(physics, 0, 0);
    run(body, {}, 0.5);
    const groundY = body.state.y;
    body.step({ ...EMPTY_INPUT, jump: true });
    let peak = body.state.y;
    let sawJump = false;
    for (let i = 0; i < 120; i++) {
      body.step(EMPTY_INPUT);
      peak = Math.max(peak, body.state.y);
      if (body.state.locomotion === "jump") sawJump = true;
    }
    expect(sawJump).toBe(true);
    expect(peak - groundY).toBeGreaterThan(1);
    expect(body.state.grounded).toBe(true);
    expect(body.state.y).toBeCloseTo(groundY, 1);
    body.dispose();
  });
});

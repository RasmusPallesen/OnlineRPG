import { beforeAll, describe, expect, it } from "vitest";
import { RUINS_CENTER, terrainHeight } from "../world/terrain";

/** Ruinerne (se layout.ts): muren ligger 4 m nord (-z) for midten, trappen syd for platformen. */
const R = RUINS_CENTER;
import { quantizeYaw } from "../protocol";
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
    // Muren ligger ved z = R.z - 4, x fra R.x - 5 til R.x + 5. Start syd for den og løb nordpå (-z).
    const body = new CharacterBody(physics, R.x - 2, R.z + 2);
    run(body, {}, 0.5);
    run(body, { forward: 1, yaw: Math.PI }, 3);
    expect(body.state.z).toBeGreaterThan(R.z - 4);
    body.dispose();
  });

  it("går op ad trappen til platformen", () => {
    // Trappen går fra z ≈ R.z + 4 mod platformen ved z ≈ R.z - 1.5 (x = R.x + 1.5).
    const body = new CharacterBody(physics, R.x + 1.5, R.z + 6);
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

describe("prediction og reconciliation", () => {
  it("klientens genberegning fra serverens tilstand giver bit-for-bit samme resultat", () => {
    // "Server" og "klient" kører samme input. Klienten er hele tiden et par
    // input foran og korrigerer fra serverens tilstand hvert 3. trin, som i spillet.
    const server = new CharacterBody(physics, -30, 30);
    const client = new CharacterBody(physics, -30, 30);
    const inputs: Array<MoveInput & { seq: number }> = [];
    for (let seq = 1; seq <= 400; seq++) {
      const t = seq / 60;
      inputs.push({
        seq,
        forward: Math.sin(t) > -0.3 ? 1 : -1,
        strafe: Math.cos(t * 1.7) > 0.6 ? 1 : 0,
        yaw: quantizeYaw(t * 0.9),
        jump: seq % 97 === 0,
        walk: false,
      });
    }

    const lag = 8;
    let maxError = 0;
    for (let i = 0; i < inputs.length; i++) {
      client.step(inputs[i]!);
      const ack = i - lag;
      if (ack >= 0) server.step(inputs[ack]!);
      if (ack >= 0 && i % 3 === 0) {
        // Reconcile: overtag serverens tilstand og genberegn de ubekræftede input.
        const before = { ...client.state };
        client.applyState(server.state);
        for (let j = ack + 1; j <= i; j++) client.step(inputs[j]!);
        maxError = Math.max(maxError, Math.hypot(before.x - client.state.x, before.y - client.state.y, before.z - client.state.z));
      }
    }
    expect(maxError).toBe(0);
    server.dispose();
    client.dispose();
  });
});

describe("glat is", () => {
  it("figuren glider videre på isen, når man slipper, men ikke på sneen", async () => {
    const { ZONES } = await import("../world/zones");
    const { FROST_LAKES } = await import("../world/frost");
    const frost = new ZonePhysics(await loadRapier(), ZONES.frost);
    const lake = FROST_LAKES[0]!;
    const slide = (x: number, z: number) => {
      const body = new CharacterBody(frost, x, z);
      run(body, {}, 0.5);
      run(body, { forward: 1, yaw: Math.PI / 2 }, 2);
      const stopX = body.state.x;
      run(body, {}, 1);
      const drift = body.state.x - stopX;
      body.dispose();
      return drift;
    };
    // Isen: man løber mod vest (+x) hen over søen og glider flere meter, når man slipper.
    expect(slide(lake.x - lake.r + 3, lake.z)).toBeGreaterThan(2);
    // Sneen: man står stille med det samme.
    expect(Math.abs(slide(0, -80))).toBeLessThan(0.05);
    frost.dispose();
  });

  it("serveren og klienten glider ens (genberegning fra serverens tilstand)", async () => {
    const { ZONES } = await import("../world/zones");
    const { FROST_LAKES } = await import("../world/frost");
    const frost = new ZonePhysics(await loadRapier(), ZONES.frost);
    const lake = FROST_LAKES[0]!;
    const server = new CharacterBody(frost, lake.x - 8, lake.z);
    const client = new CharacterBody(frost, lake.x - 8, lake.z);
    run(server, {}, 0.3);
    run(server, { forward: 1, yaw: Math.PI / 2 }, 0.6);
    client.applyState(server.state);
    run(server, {}, 0.5);
    run(client, {}, 0.5);
    expect(client.state.x).toBeCloseTo(server.state.x, 6);
    expect(client.state.z).toBeCloseTo(server.state.z, 6);
    server.dispose();
    client.dispose();
    frost.dispose();
  });

  it("stand: springer kollisionen over, når figuren er i ro, og regner igen, når den er flyttet", () => {
    const body = new CharacterBody(physics, 0, 0);
    let steps = 0;
    const step = body.step.bind(body);
    body.step = (...args) => {
      steps++;
      step(...args);
    };
    for (let i = 0; i < 60; i++) body.stand();
    expect(body.state.grounded).toBe(true);
    const settled = steps;
    expect(settled).toBeLessThan(60);
    for (let i = 0; i < 60; i++) body.stand();
    expect(steps).toBe(settled);
    // Sat i luften: den falder ned igen i stedet for at blive hængende.
    body.setPosition(5, terrainHeight(5, 5) + 2, 5);
    for (let i = 0; i < 90; i++) body.stand();
    expect(body.state.y).toBeCloseTo(terrainHeight(5, 5), 1);
    expect(body.state.locomotion).toBe("idle");
    body.dispose();
  });
});

describe("terrænets kanter", () => {
  /** Løber fra `from` mod `to` og tæller trin, hvor figuren næsten står stille uden at røre en rekvisit. */
  const lostSteps = (ph: ZonePhysics, from: readonly [number, number], yaw: number, seconds: number) => {
    const body = new CharacterBody(ph, from[0], from[1]);
    run(body, {}, 0.7);
    let lost = 0;
    for (let i = 0; i < seconds * 60; i++) {
      const { x, z } = body.state;
      body.step({ ...EMPTY_INPUT, forward: 1, yaw });
      if (Math.hypot(body.state.x - x, body.state.z - z) < 0.06) lost++;
    }
    body.dispose();
    return lost;
  };

  it("figuren taber ikke trin, når den løber hen ad fladt terræn (Floddals storgade)", async () => {
    const { ZONES } = await import("../world/zones");
    const valley = new ZonePhysics(await loadRapier(), ZONES.valley);
    // Før rettelsen stod figuren næsten stille 11 gange på denne strækning.
    expect(lostSteps(valley, [1880, -147], quantizeYaw(Math.atan2(-50, 17.4)), 8)).toBe(0);
    valley.dispose();
  });

  it("felter gjort klar på forhånd giver samme bevægelse", async () => {
    const { ZONES } = await import("../world/zones");
    const rapier = await loadRapier();
    const [plain, ahead] = [new ZonePhysics(rapier, ZONES.ravenwood), new ZonePhysics(rapier, ZONES.ravenwood)];
    const { x, z } = ZONES.ravenwood.spawn;
    const [a, b] = [new CharacterBody(plain, x, z), new CharacterBody(ahead, x, z)];
    for (let i = 0; i < 1200; i++) {
      const input = { ...EMPTY_INPUT, forward: 1, yaw: quantizeYaw(0.8 + Math.sin(i / 200)) };
      ahead.prepareAhead(b.state.x, b.state.z, () => true);
      a.step(input);
      b.step(input);
    }
    // Rækkefølgen, felterne bygges i, kan flytte figuren brøkdele af en millimeter (det kunne den også før).
    expect(Math.hypot(a.state.x - b.state.x, a.state.y - b.state.y, a.state.z - b.state.z)).toBeLessThan(0.005);
    expect(Math.hypot(a.state.x - x, a.state.z - z)).toBeGreaterThan(40);
    plain.dispose();
    ahead.dispose();
  });
});

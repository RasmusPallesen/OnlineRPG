import * as THREE from "three";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { RAVEN_AREAS, RAVEN_CASTLE, RAVEN_PLACES, RAVEN_SIZE, castlePoint, coastDistance, generateRavenLayout, ravenHeight, ravenWater } from "@onlinerpg/shared";
import { RavenCastle } from "./ravenCastle";
import { RavenCamps } from "./ravenThings";
import { RAVEN_LAND } from "./ravenLand";
import { buildPatch } from "./valleyMaps";
import { ValleyWater } from "./valleyWater";

const triangles = (o: THREE.Object3D) => {
  let n = 0;
  o.traverse((m) => {
    const g = (m as THREE.Mesh).geometry;
    if (g) n += (g.index?.count ?? g.attributes.position!.count) / 3;
  });
  return n;
};
const finite = (o: THREE.Object3D) =>
  o.traverse((m) => {
    const g = (m as THREE.Mesh).geometry;
    if (g) for (const [name, a] of Object.entries(g.attributes)) expect((a.array as Float32Array).every(Number.isFinite), name).toBe(true);
  });

/** Et lærred, der tager imod alt: glassets billede er ligegyldigt her. */
const pen: unknown = new Proxy(function () {}, { get: () => pen, set: () => true, apply: () => pen });

describe("Ravneskoven, som den tegnes", () => {
  beforeAll(() => {
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) });
  });

  it("giver hvert område sin egen luft og farve", () => {
    const at = Object.fromEntries(RAVEN_AREAS.map((a) => [a.id, { air: RAVEN_LAND.air!(a.x, a.z), tint: RAVEN_LAND.tint(a.x, a.z, 0.5, 0, 0) }]));
    // Dyrelivet tier, når man kommer ind under egene, og på Kanten er der helt stille.
    expect(at.skovbrynet!.air.life).toBeGreaterThan(0.8);
    expect(at.den_tavse_skov!.air.life).toBeLessThan(0.3);
    expect(at.kanten!.air.life).toBeLessThan(0.1);
    // Mosen har den tætteste tåge, Kanten det længste udsyn.
    for (const a of RAVEN_AREAS) {
      expect(at[a.id]!.air.mist).toBeLessThanOrEqual(at.sortemosen!.air.mist);
      expect(at[a.id]!.air.sight).toBeLessThanOrEqual(at.kanten!.air.sight);
    }
    expect(at.skovbrynet!.tint[0]).toBeGreaterThan(at.skovbrynet!.tint[2]);
  });

  it("bygger jorden uden huller i tallene", () => {
    for (const [x, z] of [[-1200, -200], [0, -980], [310, 790], [1300, 0]] as const) {
      const { height, cover, tint } = buildPatch(x, z, 64, RAVEN_LAND) as unknown as Record<string, ArrayLike<number>>;
      for (const t of [height, cover, tint]) if (t) expect(Array.from(t).every(Number.isFinite)).toBe(true);
    }
  });

  it("tegner lejren og tømmerpladsen, hvor kollisionen står, uden at det koster ret meget", () => {
    const camps = new RavenCamps();
    finite(camps.object);
    const meshes = camps.object.children.filter((o) => !/glass/.test(o.name) && (o as THREE.Mesh).isMesh);
    expect(meshes).toHaveLength(RAVEN_PLACES.length);
    RAVEN_PLACES.forEach(({ id, spots }, i) => {
      const box = new THREE.Box3().setFromObject(meshes[i]!).expandByScalar(0.3);
      for (const s of spots) expect(box.containsPoint(new THREE.Vector3(s.x, ravenHeight(s.x, s.z) + 0.3, s.z)), `${id}: ${s.kind}`).toBe(true);
    });
    expect(triangles(camps.object)).toBeLessThan(90_000);
    camps.dispose();
  });

  it("tegner slottet, hvor dets mure står", () => {
    const castle = new RavenCastle();
    finite(castle.object);
    const box = new THREE.Box3().setFromObject(castle.object.children[0]!);
    expect(box.min.y).toBeLessThan(RAVEN_CASTLE.y - 2);
    expect(box.max.y).toBeGreaterThan(RAVEN_CASTLE.y + 50);
    const centre = box.getCenter(new THREE.Vector3());
    expect(Math.hypot(centre.x - RAVEN_CASTLE.x, centre.z - RAVEN_CASTLE.z)).toBeLessThan(12);
    // Hvert tårn i kollisionen har et tårn på billedet.
    const ray = new THREE.Raycaster();
    for (const t of RAVEN_CASTLE.towers) {
      const p = castlePoint(t.dx, t.dz);
      ray.set(new THREE.Vector3(p.x + 0.3, RAVEN_CASTLE.y + 200, p.z + 0.2), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(castle.object.children[0]!, true)[0];
      expect(hit!.point.y - RAVEN_CASTLE.y).toBeGreaterThan(t.h);
    }
    console.log("trekanter", triangles(castle.object), "højde", box.max.y - RAVEN_CASTLE.y);
    expect(triangles(castle.object)).toBeLessThan(120_000);
    castle.dispose();
  });

  it("lægger broernes dæk, hvor man går", () => {
    const castle = new RavenCastle();
    const ray = new THREE.Raycaster();
    const decks = generateRavenLayout().flatMap((p) => (p.kind === "block" && p.part === "bridge_deck" ? [p] : []));
    castle.object.updateMatrixWorld(true);
    expect(decks).toHaveLength(2);
    for (const d of decks) {
      ray.set(new THREE.Vector3(d.x + 0.1, ravenHeight(d.x, d.z) + 60, d.z + 0.1), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(castle.object, true)[0];
      expect(hit, `${d.x}, ${d.z}`).toBeDefined();
      // Blokken er dækkets underkant og tykkelse.
      expect(Math.abs(hit!.point.y - (d.y + d.sy)), `${d.x}, ${d.z}`).toBeLessThan(0.08);
    }
    castle.dispose();
  });

  it("lader havet nå stranden hele vejen og fortsætte ud over zonen", () => {
    const water = new ValleyWater(RAVEN_LAND);
    finite(water.object);
    const sea = new THREE.Group().add(...water.object.children.filter((c) => c.name === "sea"));
    const ray = new THREE.Raycaster();
    let [wet, dry] = [0, 0];
    for (let z = -RAVEN_SIZE / 2 + 30; z < RAVEN_SIZE / 2 - 30; z += 41)
      for (let x = 900; x < RAVEN_SIZE / 2; x += 23) {
        if (ravenHeight(x, z) > -0.05 || coastDistance(x, z) > 9) continue;
        ray.set(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
        expect(ray.intersectObject(sea)[0]?.point.y, `${x}, ${z}`).toBeCloseTo(0, 3);
        if (ravenWater(x, z) === null) dry++;
        else wet++;
      }
    console.log({ wet, dry, seaTris: triangles(sea) });
    expect(wet).toBeGreaterThan(50);
    expect(dry).toBe(0);
    expect(new THREE.Box3().setFromObject(sea).max.x).toBeGreaterThan(RAVEN_SIZE / 2 + 2000);
  }, 30_000);
});

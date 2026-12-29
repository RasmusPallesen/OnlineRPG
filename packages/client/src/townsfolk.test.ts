import { MADE, WORK } from "./human/clips";
import { DAY_LENGTH_S, FLODDAL, TOWNSFOLK, ZONES, folkPlans } from "@onlinerpg/shared";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { folkLook } from "./folkLooks";

// Figurerne kræver en browser; her er kun gangen gennem byen.
const built: string[] = [];
vi.mock("./engine/CharacterView", () => ({
  NO_EQUIPMENT: {},
  CharacterView: class {
    root = new THREE.Group();
    hitbox = new THREE.Object3D();
    nameplate = { sprite: { visible: false } };
    constructor(o: { id: string }) { built.push(o.id); }
    setTransform(x: number, y: number, z: number, r: number) {
      if (![x, y, z, r].every(Number.isFinite)) throw new Error("NaN");
      this.root.position.set(x, y, z);
    }
    setLocomotion() {} setPose() {} setTools() {} setEquipment() {} gesture() {} update() {}
    dispose() { this.root.removeFromParent(); }
  },
}));
vi.mock("./engine/SpeechBubble", () => ({ SpeechBubble: class { sprite = new THREE.Object3D(); update() { return true; } dispose() {} } }));
const { DOING, FOLK_MAX, Townsfolk } = await import("./townsfolk");

/** Klip fra det fælles bibliotek (animations.glb), som stillingerne bruger. */
const LIBRARY = ["Idle_Talking_Loop", "Idle_FoldArms_Loop", "Interact", "PickUp_Table", "Consume", "Yes"];

describe("byens folk på klienten", () => {
  it("har et klip til alt det, folk laver, og et udseende til alle", () => {
    const names = new Set([...LIBRARY, ...MADE.map((d) => d.name), ...WORK.map((d) => d.name)]);
    for (const [act, d] of Object.entries(DOING)) for (const c of [d.pose, ...(d.gestures ?? [])]) if (c) expect(names.has(c), `${act}: ${c}`).toBe(true);
    for (const f of TOWNSFOLK) for (const s of ["vinter", "sommer"] as const) expect(folkLook(f, s).gear.chest, f.id).toBeTruthy();
  });

  it("følger planen døgnet rundt uden at hoppe, og tegner højst det tilladte antal", () => {
    vi.useFakeTimers();
    const scene = new THREE.Scene();
    const folk = new Townsfolk(scene);
    folk.setZone(ZONES.valley, true);
    const eye = { x: FLODDAL.x, z: FLODDAL.z };
    const dt = 0.1;
    let most = 0;
    let late = 0;
    let checks = 0;
    const before = new Map<string, { x: number; z: number }>();
    for (let t = 0; t < DAY_LENGTH_S; t += dt) {
      vi.advanceTimersByTime(dt * 1000);
      const days = 150 + t / DAY_LENGTH_S;
      folk.update(dt, { days, rain: 0, eye, player: null, monsters: [] });
      const spots = folk.spots();
      for (const [id, p] of spots) {
        const q = before.get(id);
        if (q) expect(Math.hypot(p.x - q.x, p.z - q.z), `${id} kl. ${((days % 1) * 24).toFixed(1)}`).toBeLessThan(0.6);
        before.set(id, { ...p });
      }
      most = Math.max(most, scene.children.length);
      if (Math.round(t / dt) % 300 === 0) {
        for (const [id, plan] of folkPlans(days)) if (plan.place) {
          checks++;
          const p = spots.get(id)!;
          if (Math.hypot(p.x - plan.place.x, p.z - plan.place.z) > 1) late++;
        }
      }
    }
    expect(most).toBeGreaterThan(5);
    expect(most).toBeLessThanOrEqual(FOLK_MAX);
    expect(built.length).toBeGreaterThan(10);
    // De fleste er fremme ved det, de skal; resten er på vej.
    console.log("på vej", late, checks, "flest", most, "bygget", built.length);
    expect(late / checks).toBeLessThan(0.45);
    vi.useRealTimers();
  }, 60000);
});

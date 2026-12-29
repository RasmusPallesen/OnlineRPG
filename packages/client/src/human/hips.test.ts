import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { HipScale } from "./hips";

describe("hoftens højde", () => {
  it("bliver stående, når klippet er slut, og når figuren bygges om", () => {
    const rig = new THREE.Group(), pelvis = new THREE.Bone(), hips = new HipScale();
    pelvis.name = "pelvis";
    rig.add(pelvis);
    const mixer = new THREE.AnimationMixer(rig);
    const action = mixer.clipAction(new THREE.AnimationClip("hop", 1, [new THREE.VectorKeyframeTrack("pelvis.position", [0, 0.5, 1], [0, 1, 0, 0, 0.5, 0, 0, 0.9, 0])]));
    action.setLoop(THREE.LoopOnce, 1).clampWhenFinished = true;
    action.play();
    const run = (scale: number, frames: number) => { for (let i = 0; i < frames; i++) { mixer.update(1 / 60); hips.apply(pelvis.position, scale); } return pelvis.position.y; };
    expect(run(0.95, 80)).toBeCloseTo(0.855);
    expect(run(0.95, 300)).toBeCloseTo(0.855);
    pelvis.position.set(0, 1.3, 0);
    hips.restore(pelvis.position);
    expect(run(1.1, 300)).toBeCloseTo(0.99);
  });
});

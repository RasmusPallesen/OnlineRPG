import * as THREE from "three";
import { CharacterBody, SIM_DT, type MoveInput, type ZonePhysics } from "@onlinerpg/shared";
import type { Keyboard } from "../input/Keyboard";
import type { ThirdPersonCamera } from "../engine/ThirdPersonCamera";
import type { CharacterView } from "../engine/CharacterView";

/** Max simuleringstrin pr. frame, så en langsom frame ikke låser spillet. */
const MAX_STEPS_PER_FRAME = 8;

/**
 * Den spiller man selv styrer. Bevægelsen simuleres med et fast trin
 * (samme kode som serveren vil køre i M2), og grafikken interpoleres
 * mellem de to seneste trin, så den er glat ved enhver framerate.
 */
export class LocalPlayer {
  readonly body: CharacterBody;
  private accumulator = 0;
  private readonly prev = new THREE.Vector3();
  private readonly curr = new THREE.Vector3();
  private prevRot = 0;
  readonly renderPosition = new THREE.Vector3();

  constructor(
    physics: ZonePhysics,
    readonly view: CharacterView,
    private readonly keyboard: Keyboard,
    private readonly camera: ThirdPersonCamera,
    spawn: { x: number; z: number; rotY: number },
  ) {
    this.body = new CharacterBody(physics, spawn.x, spawn.z, spawn.rotY);
    this.camera.yaw = spawn.rotY;
    this.snapshot();
    this.prev.copy(this.curr);
    this.prevRot = this.body.state.rotY;
  }

  readInput(): MoveInput {
    const k = this.keyboard;
    return {
      forward: k.axis(["KeyS", "ArrowDown"], ["KeyW", "ArrowUp"]),
      strafe: k.axis(["KeyA", "ArrowLeft"], ["KeyD", "ArrowRight"]),
      yaw: this.camera.yaw,
      jump: k.isDown("Space"),
      walk: k.isDown("ShiftLeft", "ShiftRight"),
    };
  }

  update(dt: number) {
    const input = this.readInput();
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
      this.prev.copy(this.curr);
      this.prevRot = this.body.state.rotY;
      this.body.step(input);
      this.snapshot();
      this.accumulator -= SIM_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) this.accumulator = 0;

    const alpha = this.accumulator / SIM_DT;
    this.renderPosition.lerpVectors(this.prev, this.curr, alpha);
    const rot = lerpAngle(this.prevRot, this.body.state.rotY, alpha);
    this.view.setTransform(this.renderPosition.x, this.renderPosition.y, this.renderPosition.z, rot);
    this.view.setLocomotion(this.body.state.locomotion);
  }

  dispose() {
    this.body.dispose();
    this.view.dispose();
  }

  private snapshot() {
    const s = this.body.state;
    this.curr.set(s.x, s.y, s.z);
  }
}

function lerpAngle(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

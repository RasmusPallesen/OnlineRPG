import type RAPIER from "@dimforge/rapier3d-compat";
import { CHARACTER_GROUPS, type ZonePhysics } from "./physics";

/** Fast simuleringstrin for bevægelse (sekunder). Bruges af både klient og server. */
export const SIM_DT = 1 / 60;

export const CHARACTER = {
  radius: 0.35,
  /** Halv højde af kapslens cylinderdel. Samlet højde = 2 * (halfHeight + radius) = 1,8 m. */
  halfHeight: 0.55,
  runSpeed: 6,
  walkSpeed: 2.4,
  backSpeed: 3,
  strafeSpeed: 5.4,
  jumpVelocity: 7,
  gravity: -20,
  maxFallSpeed: -40,
  stepHeight: 0.45,
  maxSlope: (50 * Math.PI) / 180,
} as const;

/** Input for ét simuleringstrin. Værdier i [-1, 1]; yaw i radianer (kameraets retning). */
export interface MoveInput {
  forward: number;
  strafe: number;
  yaw: number;
  jump: boolean;
  walk: boolean;
}

export const EMPTY_INPUT: MoveInput = { forward: 0, strafe: 0, yaw: 0, jump: false, walk: false };

export type Locomotion = "idle" | "walk" | "run" | "back" | "strafeLeft" | "strafeRight" | "jump" | "fall";

/** Figurens tilstand. Position er ved fødderne. */
export interface CharacterState {
  x: number;
  y: number;
  z: number;
  rotY: number;
  vy: number;
  grounded: boolean;
  locomotion: Locomotion;
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

/** Fremadretning for en given yaw (modellerne vender mod +Z ved yaw 0). */
export function forwardVector(yaw: number) {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** Højre-retning set fra et kamera bag figuren. */
export function rightVector(yaw: number) {
  return { x: -Math.cos(yaw), z: Math.sin(yaw) };
}

/**
 * En spilstyret figur i zonen. Bevægelsen beregnes af Rapiers
 * kinematiske character controller (glider langs mure, går op ad trin,
 * holder sig til jorden ned ad bakker).
 */
export class CharacterBody {
  readonly state: CharacterState;
  private readonly collider: RAPIER.Collider;
  private readonly controller: RAPIER.KinematicCharacterController;
  private readonly centerOffset = CHARACTER.halfHeight + CHARACTER.radius;

  constructor(
    private readonly physics: ZonePhysics,
    x: number,
    z: number,
    rotY = 0,
  ) {
    const { rapier, world } = physics;
    const y = physics.heightAt(x, z) + 0.05;
    this.state = { x, y, z, rotY, vy: 0, grounded: false, locomotion: "idle" };

    this.collider = world.createCollider(
      rapier.ColliderDesc.capsule(CHARACTER.halfHeight, CHARACTER.radius)
        .setTranslation(x, y + this.centerOffset, z)
        .setCollisionGroups(CHARACTER_GROUPS),
    );

    this.controller = world.createCharacterController(0.02);
    this.controller.setUp({ x: 0, y: 1, z: 0 });
    this.controller.setSlideEnabled(true);
    this.controller.setMaxSlopeClimbAngle(CHARACTER.maxSlope);
    this.controller.setMinSlopeSlideAngle(CHARACTER.maxSlope + 0.05);
    this.controller.enableAutostep(CHARACTER.stepHeight, 0.25, false);
    this.controller.enableSnapToGround(0.4);
  }

  /** Flyt figuren direkte (spawn, teleport, server-korrektion). */
  setPosition(x: number, y: number, z: number) {
    Object.assign(this.state, { x, y, z, vy: 0 });
    this.collider.setTranslation({ x, y: y + this.centerOffset, z });
  }

  /** Overtag en tilstand fra serveren (bruges ved reconciliation). */
  applyState(next: Pick<CharacterState, "x" | "y" | "z" | "rotY" | "vy" | "grounded">) {
    const s = this.state;
    s.x = next.x;
    s.y = next.y;
    s.z = next.z;
    s.rotY = next.rotY;
    s.vy = next.vy;
    s.grounded = next.grounded;
    this.collider.setTranslation({ x: s.x, y: s.y + this.centerOffset, z: s.z });
  }

  /** Avancér figuren ét fast trin. */
  step(input: MoveInput, dt = SIM_DT, speedScale = 1) {
    const s = this.state;
    const forward = clamp1(input.forward);
    const strafe = clamp1(input.strafe);
    const moving = forward !== 0 || strafe !== 0;

    // Figuren vender samme vej som kameraet, når den bevæger sig.
    if (moving) s.rotY = input.yaw;

    // Vandret hastighed ud fra input i figurens lokale koordinater.
    let speed: number = CHARACTER.runSpeed;
    if (forward < 0) speed = CHARACTER.backSpeed;
    else if (forward === 0 && strafe !== 0) speed = CHARACTER.strafeSpeed;
    if (input.walk) speed = Math.min(speed, CHARACTER.walkSpeed);
    speed *= speedScale;

    let vx = 0;
    let vz = 0;
    if (moving) {
      const len = Math.hypot(forward, strafe);
      const f = forwardVector(s.rotY);
      const r = rightVector(s.rotY);
      vx = ((f.x * forward + r.x * strafe) / len) * speed;
      vz = ((f.z * forward + r.z * strafe) / len) * speed;
    }

    // Lodret: hop og tyngdekraft.
    if (s.grounded && input.jump) {
      s.vy = CHARACTER.jumpVelocity;
      s.grounded = false;
    } else {
      s.vy = Math.max(s.vy + CHARACTER.gravity * dt, CHARACTER.maxFallSpeed);
    }

    const desired = { x: vx * dt, y: s.vy * dt, z: vz * dt };
    this.controller.computeColliderMovement(this.collider, desired, undefined, CHARACTER_GROUPS);
    const moved = this.controller.computedMovement();
    const grounded = this.controller.computedGrounded();

    s.x += moved.x;
    s.y += moved.y;
    s.z += moved.z;
    this.collider.setTranslation({ x: s.x, y: s.y + this.centerOffset, z: s.z });

    // Ramte loftet på vej op, eller landede: nulstil lodret fart.
    if (s.vy > 0 && moved.y < desired.y * 0.5) s.vy = 0;
    if (grounded && s.vy < 0) s.vy = 0;
    s.grounded = grounded;

    // Sikkerhedsnet: faldt figuren ud af verden, sættes den tilbage ved spawn.
    if (s.y < -50) {
      const { x, z } = this.physics.zone.spawn;
      this.setPosition(x, this.physics.heightAt(x, z) + 1, z);
    }

    s.locomotion = this.locomotionFor(forward, strafe, input.walk);
  }

  dispose() {
    this.physics.world.removeCharacterController(this.controller);
    this.physics.world.removeCollider(this.collider, false);
  }

  private locomotionFor(forward: number, strafe: number, walk: boolean): Locomotion {
    const s = this.state;
    if (!s.grounded) return s.vy > 0 ? "jump" : "fall";
    if (forward > 0) return walk ? "walk" : "run";
    if (forward < 0) return "back";
    if (strafe > 0) return walk ? "walk" : "strafeRight";
    if (strafe < 0) return walk ? "walk" : "strafeLeft";
    return "idle";
  }
}

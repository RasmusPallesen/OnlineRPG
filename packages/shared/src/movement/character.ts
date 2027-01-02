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
  /**
   * Greb på blank is (pr. sekund): farten nærmer sig den ønskede med denne takt,
   * så man glider, når man starter, stopper og drejer. På almindelig jord er grebet fuldt.
   */
  iceGrip: 1.4,
  /** Når vandet når så højt op (m), svømmer man; under det vader man. */
  wadeDepth: 1.05,
  /** Så dybt ligger en svømmer i vandet. Dybere end `wadeDepth`, så man ikke skifter frem og tilbage. */
  swimDepth: 1.3,
  /** Farten i vand i forhold til på land: når man svømmer, og hvor meget vadning bremser i dybt vand. */
  swimSpeed: 0.5,
  wadeDrag: 0.4,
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

/** Flytter et trin uden input figuren mindre end dette (m), står den stille. */
const REST_EPSILON = 1e-3;

/** Mangler mere end denne andel af et trin på jorden, er det tabt ved en kant i terrænet (se {@link CharacterBody.step}). */
const LOST_STEP = 0.5;

export type Locomotion = "idle" | "walk" | "run" | "back" | "strafeLeft" | "strafeRight" | "jump" | "fall";

/** Figurens tilstand. Position er ved fødderne. */
export interface CharacterState {
  x: number;
  y: number;
  z: number;
  rotY: number;
  vy: number;
  /** Vandret fart (m/s); betyder kun noget på is, hvor figuren glider. */
  vx: number;
  vz: number;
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
    physics.prepare(x, z);
    const y = physics.heightAt(x, z) + 0.05;
    this.state = { x, y, z, rotY, vy: 0, vx: 0, vz: 0, grounded: false, locomotion: "idle" };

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
    Object.assign(this.state, { x, y, z, vy: 0, vx: 0, vz: 0 });
    this.collider.setTranslation({ x, y: y + this.centerOffset, z });
  }

  /** Overtag en tilstand fra serveren (bruges ved reconciliation). */
  applyState(next: Pick<CharacterState, "x" | "y" | "z" | "rotY" | "vy" | "grounded"> & Partial<Pick<CharacterState, "vx" | "vz">>) {
    const s = this.state;
    s.x = next.x;
    s.y = next.y;
    s.z = next.z;
    s.rotY = next.rotY;
    s.vy = next.vy;
    s.vx = next.vx ?? 0;
    s.vz = next.vz ?? 0;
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
    this.physics.prepare(s.x, s.z);

    // Vand: man vader langsommere, jo dybere det er, og svømmer, når man ikke længere kan bunde.
    const surface = this.physics.zone.water?.(s.x, s.z) ?? null;
    const depth = surface === null ? 0 : Math.max(0, surface - s.y);
    const swimming = depth > CHARACTER.wadeDepth;
    if (depth > 0) speed *= swimming ? CHARACTER.swimSpeed : 1 - CHARACTER.wadeDrag * (depth / CHARACTER.wadeDepth);

    let vx = 0;
    let vz = 0;
    if (moving) {
      const len = Math.hypot(forward, strafe);
      const f = forwardVector(s.rotY);
      const r = rightVector(s.rotY);
      vx = ((f.x * forward + r.x * strafe) / len) * speed;
      vz = ((f.z * forward + r.z * strafe) / len) * speed;
    }

    // Blank is: farten følger kun langsomt det ønskede, så man glider (også i luften over isen).
    const ice = this.physics.zone.ice?.(s.x, s.z) ?? 0;
    if (ice > 0) {
      const k = 1 - Math.exp(-CHARACTER.iceGrip * dt);
      vx = s.vx + (vx - s.vx) * k * ice + (vx - s.vx) * (1 - ice);
      vz = s.vz + (vz - s.vz) * k * ice + (vz - s.vz) * (1 - ice);
    }

    // Lodret: hop og tyngdekraft.
    if (swimming) {
      // Opdriften holder hovedet oven vande; falder man i, bremser vandet.
      s.vy = Math.min(s.vy * Math.exp(-6 * dt) + (depth - CHARACTER.swimDepth) * 20 * dt, 2);
    } else if (s.grounded && input.jump && speedScale > 0) {
      s.vy = CHARACTER.jumpVelocity;
      s.grounded = false;
    } else {
      s.vy = Math.max(s.vy + CHARACTER.gravity * dt, CHARACTER.maxFallSpeed);
    }

    const desired = { x: vx * dt, y: s.vy * dt, z: vz * dt };
    const wasGrounded = s.grounded;
    let moved = this.collide(desired);
    // Farten til næste trin: stødte figuren mod en rekvisit (træ, sten, mur), stopper glidningen
    // dér; terrænet tæller ikke, fordi dets indre kanter ellers kan bremse figuren et øjeblik.
    let hitProp = this.hitProp();
    // Ved kanten mellem to af terrænets trekanter taber controlleren af og til næsten hele trinnet, og det ses
    // som et hak. Har ingen rekvisit stoppet figuren, tager den resten af trinnet med det samme (6.204).
    const wanted = Math.hypot(desired.x, desired.z);
    const left = wanted > 0 ? 1 - Math.hypot(moved.x, moved.z) / wanted : 0;
    if (wasGrounded && !hitProp && left > LOST_STEP) {
      const first = moved;
      const rest = this.collide({ x: desired.x * left, y: desired.y * left, z: desired.z * left });
      moved = { x: first.x + rest.x, y: first.y + rest.y, z: first.z + rest.z };
      hitProp = this.hitProp();
    }
    const grounded = this.controller.computedGrounded();
    s.vx = hitProp && dt > 0 ? moved.x / dt : vx;
    s.vz = hitProp && dt > 0 ? moved.z / dt : vz;

    // Ramte loftet på vej op, eller landede: nulstil lodret fart.
    if (s.vy > 0 && moved.y < desired.y * 0.5) s.vy = 0;
    if (grounded && s.vy < 0) s.vy = 0;
    // En svømmer tæller som stående, så man kan bruge evner og ikke vises i frit fald.
    s.grounded = grounded || swimming;

    // Sikkerhedsnet: faldt figuren ud af verden, sættes den tilbage ved spawn.
    if (s.y < -50) {
      const { x, z } = this.physics.zone.spawn;
      this.setPosition(x, this.physics.heightAt(x, z) + 1, z);
    }

    s.locomotion = this.locomotionFor(forward, strafe, input.walk);
  }

  /** Flytter figuren så langt ad `desired`, som verden tillader, og returnerer, hvor langt den kom. */
  private collide(desired: { x: number; y: number; z: number }): { x: number; y: number; z: number } {
    const s = this.state;
    this.controller.computeColliderMovement(this.collider, desired, undefined, CHARACTER_GROUPS);
    const { x, y, z } = this.controller.computedMovement();
    s.x += x;
    s.y += y;
    s.z += z;
    this.collider.setTranslation({ x: s.x, y: s.y + this.centerOffset, z: s.z });
    return { x, y, z };
  }

  /** Ramte figuren en rekvisit (ikke terrænet) i den seneste {@link collide}? */
  private hitProp(): boolean {
    for (let i = 0; i < this.controller.numComputedCollisions(); i++) {
      const hit = this.controller.computedCollision(i);
      if (hit?.collider && !this.physics.isTerrain(hit.collider.handle)) return true;
    }
    return false;
  }

  /** Stedet, hvor figuren sidst stod helt stille (se {@link stand}). */
  private rested: { x: number; y: number; z: number } | null = null;

  /**
   * Et trin uden input. Er figuren faldet til ro på jorden og ikke flyttet siden, kan der intet ske, og den dyre
   * kollision springes over. Kun til dem, serveren styrer: spillernes trin skal være ens på server og klient.
   */
  stand() {
    const s = this.state;
    const r = this.rested;
    if (r && r.x === s.x && r.y === s.y && r.z === s.z) {
      s.locomotion = "idle";
      return;
    }
    const { x, y, z } = s;
    this.step({ ...EMPTY_INPUT, yaw: s.rotY });
    const still = s.grounded && s.vx === 0 && s.vy === 0 && s.vz === 0 && Math.hypot(s.x - x, s.y - y, s.z - z) < REST_EPSILON;
    this.rested = still ? { x: s.x, y: s.y, z: s.z } : null;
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

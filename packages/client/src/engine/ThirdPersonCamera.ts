import * as THREE from "three";
import type { ZonePhysics } from "@onlinerpg/shared";

const MIN_DISTANCE = 2;
const MAX_DISTANCE = 14;
const MIN_PITCH = -0.35;
const MAX_PITCH = 1.3;
const TARGET_HEIGHT = 1.6;
const ROTATE_SPEED = 0.005;
/** Kameraets "radius" ved kollision; holder nærplanet fri af mure. */
const CAMERA_RADIUS = 0.3;

/**
 * Orbit-kamera bag figuren. Træk med musen for at dreje, scroll for at zoome.
 * Hvis noget er i vejen mellem figur og kamera, trækkes kameraet ind.
 */
export class ThirdPersonCamera {
  /** Vandret vinkel. 0 = kameraet står bag en figur der vender mod +Z. */
  yaw = 0;
  pitch = 0.35;
  private distance = 7;
  /** Den faktisk brugte afstand efter kollision (glides ud igen). */
  private currentDistance = 7;
  private dragging = false;
  private readonly target = new THREE.Vector3();

  physics: ZonePhysics | null = null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    dom: HTMLElement,
  ) {
    dom.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 && e.button !== 2) return;
      this.dragging = true;
      dom.setPointerCapture(e.pointerId);
    });
    dom.addEventListener("pointerup", (e) => {
      this.dragging = false;
      dom.releasePointerCapture(e.pointerId);
    });
    dom.addEventListener("pointermove", (e) => {
      if (!this.dragging) return;
      this.yaw -= e.movementX * ROTATE_SPEED;
      this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * ROTATE_SPEED, MIN_PITCH, MAX_PITCH);
    });
    dom.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.distance = THREE.MathUtils.clamp(this.distance * (1 + Math.sign(e.deltaY) * 0.12), MIN_DISTANCE, MAX_DISTANCE);
      },
      { passive: false },
    );
    dom.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  /** Placer kameraet i forhold til figurens fødder. */
  update(feet: THREE.Vector3, dt: number) {
    this.target.set(feet.x, feet.y + TARGET_HEIGHT, feet.z);

    // Retning fra target mod kameraet (bagud og opad).
    const cosP = Math.cos(this.pitch);
    const dir = new THREE.Vector3(-Math.sin(this.yaw) * cosP, Math.sin(this.pitch), -Math.cos(this.yaw) * cosP);

    let allowed = this.distance;
    const hit = this.physics?.castSphereStatic(this.target, dir, CAMERA_RADIUS, this.distance);
    if (hit != null) allowed = Math.max(0.4, hit);

    // Ind med det samme (så vi aldrig ser gennem en mur), ud igen blødt.
    this.currentDistance =
      allowed < this.currentDistance ? allowed : THREE.MathUtils.damp(this.currentDistance, allowed, 6, dt);

    this.camera.position.copy(this.target).addScaledVector(dir, this.currentDistance);
    const minY = (this.physics?.heightAt(this.camera.position.x, this.camera.position.z) ?? 0) + 0.4;
    if (this.camera.position.y < minY) this.camera.position.y = minY;
    this.camera.lookAt(this.target);
  }
}

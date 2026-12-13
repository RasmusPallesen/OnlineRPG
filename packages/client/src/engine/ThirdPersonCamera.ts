import * as THREE from "three";
import type { ZonePhysics } from "@onlinerpg/shared";

/** Nærmeste afstand i tredjeperson; zoomer man længere ind, springer kameraet til førsteperson (afstand 0). */
const MIN_DISTANCE = 1.6;
/** Afstanden kameraet springer ud til, når man zoomer ud af førsteperson. */
const FIRST_PERSON_EXIT = 2.2;
/** Kameraet regnes for førsteperson, når den glidende afstand er under dette (så figuren skjules). */
const FIRST_PERSON_BELOW = 0.45;
/** Hvor langt op og ned man kan kigge i førsteperson. */
const FIRST_PERSON_PITCH = 1.4;
const MAX_DISTANCE = 14;
const MIN_PITCH = -0.35;
const MAX_PITCH = 1.3;
/** Øjnenes højde over fødderne (kameraets mål i tredjeperson og kameraets plads i førsteperson). */
const TARGET_HEIGHT = 1.6;
const ROTATE_SPEED = 0.005;
/** Kameraets "radius" ved kollision; holder nærplanet fri af mure. */
const CAMERA_RADIUS = 0.3;

/**
 * Orbit-kamera bag figuren. Træk med musen for at dreje, scroll for at zoome.
 * Hvis noget er i vejen mellem figur og kamera, trækkes kameraet ind. Zoomer man helt ind,
 * bliver det til førsteperson: kameraet sidder i øjenhøjde, og figuren skjules.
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

  /** Er kameraet (næsten) inde i figuren? Så skjuler spillet figuren og dens navneskilt. */
  get firstPerson(): boolean {
    return this.distance === 0 && this.currentDistance < FIRST_PERSON_BELOW;
  }

  private get minPitch(): number {
    return this.distance === 0 ? -FIRST_PERSON_PITCH : MIN_PITCH;
  }

  private get maxPitch(): number {
    return this.distance === 0 ? FIRST_PERSON_PITCH : MAX_PITCH;
  }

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
      this.pitch = THREE.MathUtils.clamp(this.pitch + e.movementY * ROTATE_SPEED, this.minPitch, this.maxPitch);
    });
    dom.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const out = e.deltaY > 0;
        if (this.distance === 0) {
          // Ud af førsteperson: tilbage til tredjeperson i en lille afstand.
          if (out) this.distance = FIRST_PERSON_EXIT;
          return;
        }
        const next = this.distance * (1 + (out ? 0.12 : -0.12));
        // Ind forbi tredjepersons nærmeste afstand: førsteperson.
        this.distance = !out && next < MIN_DISTANCE ? 0 : THREE.MathUtils.clamp(next, MIN_DISTANCE, MAX_DISTANCE);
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

    // Zoomer man ud igen, skal blikket ikke fra førsteperson længere end tredjeperson tillader.
    this.pitch = THREE.MathUtils.clamp(this.pitch, this.minPitch, this.maxPitch);

    let allowed = this.distance;
    if (this.distance > 0) {
      const hit = this.physics?.castSphereStatic(this.target, dir, CAMERA_RADIUS, this.distance);
      if (hit != null) allowed = Math.max(0.4, hit);
    }

    // Ind med det samme (så vi aldrig ser gennem en mur), ud igen blødt.
    this.currentDistance =
      allowed < this.currentDistance ? allowed : THREE.MathUtils.damp(this.currentDistance, allowed, 6, dt);

    this.camera.position.copy(this.target).addScaledVector(dir, this.currentDistance);
    const minY = (this.physics?.heightAt(this.camera.position.x, this.camera.position.z) ?? 0) + 0.4;
    if (this.camera.position.y < minY) this.camera.position.y = minY;
    // Kameraet ser langs -dir (mod målet i tredjeperson, og lige ud i førsteperson, hvor afstanden er 0).
    this.camera.lookAt(this.camera.position.x - dir.x, this.camera.position.y - dir.y, this.camera.position.z - dir.z);
  }
}

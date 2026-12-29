import type { Vector3 } from "three";

/**
 * Animationernes hofte er målt på grundmanden og skal ganges med figurens egen
 * hoftehøjde. Mixeren skriver kun hoften, når den har flyttet sig. Står et klip
 * stille (fx efter sidste billede), er tallet i knoglen altså vores eget fra
 * sidst, og ganges det igen og igen, synker figuren i gulvet eller stiger til
 * vejrs. Derfor huskes det rå tal.
 */
export class HipScale {
  private raw: Vector3 | null = null;
  private out: Vector3 | null = null;

  apply(hip: Vector3, scale: number) {
    if (!this.raw || !this.out) { this.raw = hip.clone(); this.out = hip.clone(); }
    else if (!hip.equals(this.out)) this.raw.copy(hip);
    this.out.copy(hip.copy(this.raw).multiplyScalar(scale));
  }
  /** Når skelettet er bygget om: læg den sidste stilling tilbage, så mixeren ikke savnes. */
  restore(hip: Vector3) { if (this.out) hip.copy(this.out); }
}

import { Vector3, type Quaternion } from "three";

/**
 * Animationernes hofte er målt på grundmanden og skal ganges med figurens egen
 * hoftehøjde. Knoglen selv røres ikke: mixeren skriver den kun, når den har
 * flyttet sig, og blander af og til to bevægelser, så et ændret tal ville blive
 * ganget igen og igen, og figuren ville synke i gulvet eller stige til vejrs.
 * I stedet regnes forskellen ud, og hele figuren flyttes så meget.
 */
export function hipOffset(hip: Vector3, parent: Quaternion, scale: number, target = new Vector3()): Vector3 {
  return target.copy(hip).multiplyScalar(scale - 1).applyQuaternion(parent);
}

import * as THREE from "three";

/** Så langt (m) skubbes en figur, der bliver dræbt af et hårdt slag. */
const SHOVE = 0.55;

/**
 * Stød i kroppen, som ikke kræver et klip og derfor virker på alle figurer (6.149): et slag skubber
 * og vipper modellen, og en fjeder retter den op. Modellen ligger i `group`; figurens plads røres ikke.
 */
export class BodyRock {
  readonly group = new THREE.Group();
  /** Udsving og fart langs figurens egne akser (x til siden, z frem). */
  private x = 0;
  private z = 0;
  private vx = 0;
  private vz = 0;
  private shoveX = 0;
  private shoveZ = 0;
  private age = 0;
  /** Figuren vakler (blottet efter et mislykket tungt angreb). */
  staggered = false;
  private dazed = 0;
  private sway = 0;

  /** Et stød i verdensretningen (dx, dz); `turn` er figurens drejning. Styrke 1 er et tungt slag. */
  jolt(dx: number, dz: number, turn: number, strength: number) {
    const { x, z } = local(dx, dz, turn);
    this.vx += x * strength * 4;
    this.vz += z * strength * 4;
  }

  /** Vakler så længe (s) oven i klippet, med et kraftigt skub fra slaget (6.157). `sway`: også kroppens egen svajen. */
  daze(dx: number, dz: number, turn: number, seconds: number, sway: boolean) {
    if (dx || dz) this.jolt(dx, dz, turn, 1.7);
    if (sway) this.dazed = seconds;
  }

  /** Kroppen kastes bagud og bliver der (et dødeligt slag). */
  shove(dx: number, dz: number, turn: number) {
    const { x, z } = local(dx, dz, turn);
    this.shoveX = x * SHOVE;
    this.shoveZ = z * SHOVE;
  }

  reset() {
    this.x = this.z = this.vx = this.vz = this.shoveX = this.shoveZ = this.dazed = 0;
    this.staggered = false;
    this.group.position.set(0, 0, 0);
  }

  update(dt: number) {
    this.age += dt;
    // Små skridt, så fjederen er rolig ved lave billedtal.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.vx += (-260 * this.x - 22 * this.vx) * h;
      this.vz += (-260 * this.z - 22 * this.vz) * h;
      this.x += this.vx * h;
      this.z += this.vz * h;
    }
    this.dazed -= dt;
    this.sway = THREE.MathUtils.damp(this.sway, this.staggered || this.dazed > 0.25 ? 1 : 0, 8, dt);
    const { group } = this;
    const k = 1 - Math.exp(-9 * dt);
    group.position.x += (this.shoveX + this.x * 0.5 - group.position.x) * (this.shoveX || this.shoveZ ? k : 1);
    group.position.z += (this.shoveZ + this.z * 0.5 - group.position.z) * (this.shoveX || this.shoveZ ? k : 1);
    group.rotation.x = this.z * 0.9 + this.sway * (0.16 + 0.05 * Math.sin(this.age * 5.2));
    group.rotation.z = -this.x * 0.9 + this.sway * 0.1 * Math.sin(this.age * 3.7);
  }
}

function local(dx: number, dz: number, turn: number): { x: number; z: number } {
  const len = Math.hypot(dx, dz) || 1;
  const [x, z, c, s] = [dx / len, dz / len, Math.cos(turn), Math.sin(turn)];
  return { x: x * c - z * s, z: x * s + z * c };
}

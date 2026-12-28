import * as THREE from "three";
import { MONASTERY, createRng, valleyWaters, type WeatherLook } from "@onlinerpg/shared";
import { loadModel } from "./realisticWorld";
import { ivyMaterial, ruinMaterial, ruinUniforms } from "./ruinMaterial";

/**
 * Det forladte kloster syd for skovsøen: Blender-modellen (scripts/blender/build_monastery.py), der står på planen i
 * shared/src/world/monastery.ts, og allikerne, der kredser om tårnet. Modellen hentes først, når man nærmer sig.
 */
const LOAD_AT = 1100;
/** De små ting (fliser, inskriptioner, græstotter) tegnes kun så tæt på (m fra delens kant). */
const FINE_REACH = 70;
const SEEN_FROM = 1500;

export class ValleyMonastery {
  readonly object = new THREE.Group();
  private readonly birds = new Jackdaws();
  private readonly fine: THREE.Mesh[] = [];
  private readonly materials: THREE.Material[] = [];
  private asked = false;
  private disposed = false;
  private readonly center = new THREE.Vector3();

  constructor() {
    this.object.name = "monastery";
    this.center.set(MONASTERY.x, valleyWaters().monastery, MONASTERY.z);
    this.object.position.copy(this.center);
    this.object.rotation.y = MONASTERY.turn;
    this.object.visible = false;
    this.object.add(this.birds.object);
  }

  private async load() {
    const model = await loadModel("../monastery");
    if (this.disposed) return;
    const made = new Map<string, THREE.Material>();
    const materialFor = (name: string, scan: THREE.MeshStandardMaterial) => {
      let m = made.get(name);
      if (!m) {
        m = name === "Vedbend" ? ivyMaterial(scan) : name === "Moerk" ? new THREE.MeshBasicMaterial({ color: "#050506" }) : ruinMaterial(scan, name === "Mur" ? "wall" : name === "Kvader" ? "block" : name === "Trae" ? "wood" : name === "Bark" ? "bark" : "iron");
        made.set(name, m);
        this.materials.push(m);
      }
      return m;
    };
    for (const part of model.parts) {
      const scan = part.material as THREE.MeshStandardMaterial;
      const mesh = new THREE.Mesh(part.geometry, materialFor(scan.name, scan));
      mesh.applyMatrix4(part.matrix);
      const fine = part.name.startsWith("fin_");
      mesh.castShadow = scan.name !== "Moerk" && !(fine && scan.name === "Vedbend");
      mesh.receiveShadow = true;
      if (fine) this.fine.push(mesh);
      this.object.add(mesh);
      part.geometry.computeBoundingSphere();
    }
    this.object.updateMatrixWorld(true);
  }

  private readonly at = new THREE.Vector3();

  update(time: number, camera: THREE.Vector3, weather: WeatherLook, day: number) {
    const away = Math.hypot(camera.x - this.center.x, camera.z - this.center.z);
    if (!this.asked && away < LOAD_AT) {
      this.asked = true;
      this.load().catch((e) => {
        console.error("Klosteret kunne ikke hentes", e);
        this.asked = false;
      });
    }
    this.object.visible = away < SEEN_FROM;
    if (!this.object.visible) return;
    ruinUniforms.uRuinTime.value = time;
    ruinUniforms.uRuinWind.value = weather.wind;
    for (const m of this.fine) {
      const s = m.geometry.boundingSphere!;
      m.visible = this.at.copy(s.center).applyMatrix4(m.matrixWorld).distanceTo(camera) < s.radius * 0.8 + FINE_REACH;
    }
    this.birds.update(time, away < 400 && day > 0.2 && weather.rain < 0.35, weather.wind);
  }

  dispose() {
    this.disposed = true;
    // Geometrien hører til den fælles model og genbruges, hvis man kommer igen.
    for (const m of this.materials) m.dispose();
    this.birds.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

/** Alliker om tårnet: to vinger og en krop pr. fugl; de flyver i skæve cirkler og svæver mellem vingeslagene. */
class Jackdaws {
  readonly object: THREE.InstancedMesh;
  private readonly time = { value: 0 };
  private readonly paths: Array<{ r: number; h: number; speed: number; phase: number; sway: number }> = [];

  constructor() {
    const COUNT = 11;
    const span = 0.36;
    // x frem er flyveretningen; vingerne ligger langs z.
    const position = [
      0.2, 0, 0, -0.16, 0, 0.05, -0.16, 0, -0.05, -0.12, 0.01, 0, -0.3, 0, 0.07, -0.3, 0, -0.07,
      0.1, 0.01, 0.02, 0.05, 0.01, span * 0.55, -0.12, 0.01, 0.02, 0.05, 0.01, span * 0.55, -0.1, 0.01, span, -0.12, 0.01, 0.02,
      0.1, 0.01, -0.02, -0.12, 0.01, -0.02, 0.05, 0.01, -span * 0.55, 0.05, 0.01, -span * 0.55, -0.12, 0.01, -0.02, -0.1, 0.01, -span,
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    const m = new THREE.MeshLambertMaterial({ name: "Jackdaw", color: "#16171b", side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uBirdTime = this.time;
      shader.vertexShader = shader.vertexShader.replace("void main() {", "uniform float uBirdTime;\nvoid main() {").replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  float lot = float(gl_InstanceID) * 1.7;
  float glide = smoothstep(-0.2, 0.5, sin(uBirdTime * 0.6 + lot * 2.3));
  float beat = sin(uBirdTime * (13.0 + fract(lot) * 3.0) + lot) * glide * 0.75 + 0.16;
  float out2 = abs(position.z);
  transformed.y += beat * out2;
  transformed.z *= 1.0 - 0.2 * abs(beat);
}`,
      );
    };
    this.object = new THREE.InstancedMesh(g, m, COUNT);
    this.object.name = "jackdaws";
    this.object.frustumCulled = false;
    this.object.visible = false;
    const rng = createRng(77);
    for (let i = 0; i < COUNT; i++) this.paths.push({ r: 7 + rng() * 17, h: 18 + rng() * 14, speed: (0.26 + rng() * 0.16) * (rng() < 0.75 ? 1 : -1), phase: rng() * 6.28, sway: rng() * 6.28 });
  }

  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly turn = new THREE.Euler();
  private readonly here = new THREE.Vector3();
  private readonly next = new THREE.Vector3();
  private readonly size = new THREE.Vector3(1.25, 1.25, 1.25);

  private spot(i: number, t: number, wind: number, out: THREE.Vector3) {
    const p = this.paths[i]!;
    const a = p.phase + t * p.speed;
    const r = p.r * (1 + 0.3 * Math.sin(a * 2.3 + p.sway));
    // Midten er tårnet: 17 m mod vest (+x) og 11 m mod nord fra kirkens midte.
    return out.set(17 + Math.cos(a) * r * 1.25 + wind * 4, p.h + 2.4 * Math.sin(a * 1.7 + p.sway) + 0.7 * Math.sin(t * 0.9 + p.phase), 11 + Math.sin(a) * r);
  }

  update(time: number, flying: boolean, wind: number) {
    this.object.visible = flying;
    if (!flying) return;
    this.time.value = time;
    for (let i = 0; i < this.paths.length; i++) {
      this.spot(i, time, wind, this.here);
      const d = this.spot(i, time + 0.1, wind, this.next).sub(this.here);
      const bank = 0.45 * Math.sign(this.paths[i]!.speed);
      this.turn.set(bank, Math.atan2(-d.z, d.x), Math.atan2(d.y, Math.hypot(d.x, d.z)), "YZX");
      this.object.setMatrixAt(i, this.m.compose(this.here, this.q.setFromEuler(this.turn), this.size));
    }
    this.object.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.object.geometry.dispose();
    (this.object.material as THREE.Material).dispose();
    this.object.dispose();
  }
}

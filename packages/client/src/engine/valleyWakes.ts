import * as THREE from "three";
import { flowAt, type Stream } from "./valleyFlow";

/** Skum og strømlæ omkring det, der står i vandet: vandet hober sig op foran, løber udenom og hvirvler bagved. */
export interface Obstacle {
  x: number;
  z: number;
  /** Radius ved vandspejlet (m). */
  r: number;
  /** Hvor kraftigt det bryder vandet (1 = en kampesten). */
  force: number;
}

/** Fladen omkring en forhindring, i dens radius: op ad strømmen, ned ad strømmen og til hver side. */
const [AHEAD, BEHIND, ASIDE] = [2, 6.5, 2.9];

const uniforms = { uWakeTime: { value: 0 } };
let shared: { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial } | null = null;

function parts() {
  if (shared) return shared;
  const geometry = new THREE.BufferGeometry();
  // x på tværs, z med strømmen.
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([-ASIDE, 0, -AHEAD, ASIDE, 0, -AHEAD, ASIDE, 0, BEHIND, -ASIDE, 0, BEHIND], 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  const material = new THREE.MeshStandardMaterial({ name: "ValleyWakes", color: "#a9b0ac", roughness: 0.75, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  material.userData.ownWetness = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "attribute vec4 wake;\nattribute vec2 bank;\nvarying vec2 vBank;\nvarying vec4 vWake;\nvarying vec2 vAt;\nvoid main() {")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvWake = wake;\nvBank = vec2(bank.x + position.x * wake.x, bank.y);\nvAt = position.xz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "void main() {",
        `uniform float uWakeTime;
varying vec4 vWake;
varying vec2 vBank;
varying vec2 vAt;
float kHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float kNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(kHash(i), kHash(i + vec2(1, 0)), f.x), mix(kHash(i + vec2(0, 1)), kHash(i + vec2(1, 1)), f.x), f.y); }
void main() {`,
      )
      .replace(
        "#include <color_fragment>",
        `{
  float r = vWake.x, speed = vWake.y;
  // Strømmen bøjer og flakker, så intet bliver en ren cirkel eller en lige linje.
  vec2 q = vAt + (vec2(kNoise(vAt * 1.3 + vWake.w * 40.0 + uWakeTime * 0.3), kNoise(vAt * 1.3 + 9.0 - uWakeTime * 0.25)) - 0.5) * 0.55;
  float d = length(q);
  vec2 run = vec2(q.x, q.y) * r - vec2(0.0, uWakeTime * speed);
  run += (vec2(kNoise(run * 1.7 + vWake.w * 91.0), kNoise(run * 1.4 + 17.0)) - 0.5) * 1.1;
  float fine = (1.0 - abs(2.0 * kNoise(run * vec2(3.6, 1.7) + vWake.w * 91.0) - 1.0)) * 0.55 + kNoise(run.yx * vec2(5.0, 9.0)) * 0.45;
  float front = smoothstep(0.7, -0.9, q.y);
  float collar = smoothstep(1.55, 1.0, d) * (0.4 + 0.6 * front);
  float down = max(q.y, 0.0);
  float fade = 1.0 - smoothstep(1.0, ${BEHIND.toFixed(1)}, q.y);
  float arms = (1.0 - smoothstep(0.0, 0.22 + 0.09 * down, abs(abs(q.x) - 0.95 - 0.2 * down))) * step(0.0, q.y) * fade;
  float lee = (1.0 - smoothstep(0.35, 1.0 + 0.1 * down, abs(q.x))) * smoothstep(0.2, 1.2, q.y) * fade * fade;
  float body = max(collar, max(arms * 0.75, lee * 0.6)) * vWake.z;
  float a = smoothstep(1.0 - body, 1.35 - body * 0.8, fine + 0.12);
  a *= smoothstep(-${AHEAD.toFixed(1)}, -1.4, q.y) * smoothstep(${ASIDE.toFixed(1)}, 2.2, abs(vAt.x));
  // Kun ude i vandet, aldrig op på bredden.
  a *= smoothstep(0.1, -0.35, abs(vBank.x) - vBank.y);
  if (a < 0.01) discard;
  diffuseColor.rgb *= 0.7 + 0.5 * fine;
  diffuseColor.a = a * 0.8;
}`,
      );
  };
  material.customProgramCacheKey = () => "valley-wakes";
  return (shared = { geometry, material });
}

export function setWakeTime(time: number) {
  uniforms.uWakeTime.value = time;
}

/**
 * Hvor lang fladen kan være, og hvor meget den hælder, når den skal ligge på vandet hele vejen. Null, hvor vandet
 * knækker så brat, at den ville rage ud i luften.
 */
function layOut(f: NonNullable<ReturnType<typeof flowAt>>, r: number): { stretch: number; tilt: number } | null {
  const run = Math.abs(f.stream.axis === "x" ? f.x : f.z);
  const level = (m: number) => f.stream.levelAt(f.u + m * run) - f.level;
  for (const stretch of [1, 0.6, 0.35]) {
    const [up, down] = [-AHEAD * r * stretch, BEHIND * r * stretch];
    const tilt = level(down * 0.6) / (down * 0.6);
    if ([up, up / 2, down / 4, down / 2, (down * 3) / 4, down].every((m) => Math.abs(level(m) - tilt * m) < 0.09)) return { stretch, tilt };
  }
  return null;
}

/** En prøve til warmup.ts. */
export function wakeSample(): THREE.InstancedMesh {
  const { geometry, material } = parts();
  const mesh = new THREE.InstancedMesh(geometry, material, 1);
  mesh.receiveShadow = true;
  return mesh;
}

/** Ét mesh med alle forhindringerne, eller null når ingen af dem står i rindende vand. */
export function wakeMesh(list: readonly Obstacle[], streams?: readonly Stream[]): THREE.InstancedMesh | null {
  const found = list.flatMap((o) => {
    const f = flowAt(o.x, o.z, streams);
    const lie = f && layOut(f, o.r);
    return lie ? [{ o, f, ...lie }] : [];
  });
  if (found.length === 0) return null;
  const { geometry, material } = parts();
  const own = new THREE.BufferGeometry();
  for (const name of ["position", "normal"]) own.setAttribute(name, geometry.getAttribute(name));
  own.setIndex(geometry.getIndex());
  const wake = new Float32Array(found.length * 4);
  const bank = new Float32Array(found.length * 2);
  const mesh = new THREE.InstancedMesh(own, material, found.length);
  const m = new THREE.Matrix4();
  const [side, up, dir] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  found.forEach(({ o, f, stretch, tilt }, i) => {
    const mid = f.stream.point(f.u);
    bank.set([(o.x - mid.x) * f.z - (o.z - mid.z) * f.x, f.stream.halfAt(f.u)], i * 2);
    // Fladen følger vandspejlet ned ad strømmen.
    dir.set(f.x, tilt, f.z).normalize();
    side.set(f.z, 0, -f.x);
    up.crossVectors(dir, side);
    m.makeBasis(side.multiplyScalar(o.r), up, dir.multiplyScalar(o.r * stretch)).setPosition(o.x, f.level + 0.035, o.z);
    mesh.setMatrixAt(i, m);
    const force = o.force * Math.min(1, 0.35 + 0.5 * f.speed + 0.4 * f.foam);
    wake.set([o.r, f.speed, force, (o.x * 0.37 + o.z * 0.71) % 1], i * 4);
  });
  own.setAttribute("wake", new THREE.InstancedBufferAttribute(wake, 4));
  own.setAttribute("bank", new THREE.InstancedBufferAttribute(bank, 2));
  mesh.renderOrder = 2;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

export function dropWakes(mesh: THREE.InstancedMesh | null) {
  if (!mesh) return;
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.dispose();
}

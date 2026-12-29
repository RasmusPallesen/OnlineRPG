import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { FLODDAL_BRIDGE, FloddalPlan, LAKE_JETTY, ORC_FIRES, WATERMILL, buildingPlace, createRng, millWheel, townPoint, tradeCampDistance, valleyHeight, valleyWaters } from "@onlinerpg/shared";
import type { V3 } from "./architecture";

/**
 * Det i Floddal, byggesættet ikke har: vandmøllens hjul og grundmur, broen, badebroen ved søen, laugets bannere,
 * kirkegårdens sten og røgen fra skorstenene. Alt er bygget af kasser med en tegnet trætekstur.
 */

function woodTexture(): THREE.Texture {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const rng = createRng(31);
  g.fillStyle = "#6a5a48";
  g.fillRect(0, 0, S, S);
  // Årer på langs (v), med enkelte knaster og revner.
  for (let i = 0; i < 520; i++) {
    const x = rng() * S;
    const w = 0.5 + rng() * 2;
    const l = 24 + rng() * 23;
    g.fillStyle = `hsl(${26 + rng() * 12} ${14 + rng() * 14}% ${l}% / 0.32)`;
    g.fillRect(x, rng() * S - 40, w, 60 + rng() * 200);
  }
  for (let i = 0; i < 7; i++) {
    const [x, y, r] = [rng() * S, rng() * S, 3 + rng() * 5];
    for (let k = 3; k > 0; k--) {
      g.fillStyle = `rgb(45 32 22 / ${0.22 * k})`;
      g.beginPath();
      g.ellipse(x, y, r * (1.6 - k * 0.35), r * (2.8 - k * 0.6), 0, 0, 7);
      g.fill();
    }
  }
  g.fillStyle = "rgb(28 20 14 / 0.65)";
  for (let i = 0; i < 12; i++) g.fillRect(rng() * S, rng() * S, 1 + rng(), 20 + rng() * 70);
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Size = readonly [number, number, number];
/** En bjælke eller et bræt med midten i `at`. Årerne følger den længste side, og hvert stykke får sit eget udsnit. */
function beam(size: Size, at: Size, rng: () => number, turn?: THREE.Euler, tone = 1): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(...size);
  const long = size.indexOf(Math.max(...size));
  const p = g.getAttribute("position");
  const n = g.getAttribute("normal");
  const uv = g.getAttribute("uv");
  const [ou, ov] = [rng(), rng()];
  for (let i = 0; i < p.count; i++) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)];
    const face = [n.getX(i), n.getY(i), n.getZ(i)].findIndex((c) => Math.abs(c) > 0.5);
    const across = [0, 1, 2].find((c) => c !== long && c !== face)!;
    uv.setXY(i, v[across]! * 1.1 + ou, (face === long ? v[(long + 1) % 3]! * 1.1 : v[long]! * 0.45) + ov);
  }
  const shade = tone * (0.72 + rng() * 0.5);
  g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).fill(shade), 3));
  if (turn) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(turn));
  g.translate(...at);
  return g;
}

function merge(parts: THREE.BufferGeometry[], material: THREE.Material): THREE.Mesh {
  const mesh = new THREE.Mesh(mergeGeometries(parts)!, material);
  parts.forEach((p) => p.dispose());
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

const SPOKES = 8;
const PADDLES = 20;
/** Hjulet drejer om sin egen z-akse. */
function wheelParts(radius: number, width: number): THREE.BufferGeometry[] {
  const rng = createRng(77);
  const parts = [beam([0.34, 0.34, width + 1.5], [0, 0, 0], rng, undefined, 0.7)];
  const around = (a: number, r: number, z: number, size: Size, tone = 1) => {
    const g = beam(size, [0, 0, 0], rng, undefined, tone);
    g.rotateZ(a);
    g.translate(-Math.sin(a) * r, Math.cos(a) * r, z);
    parts.push(g);
  };
  for (const side of [-1, 1]) {
    const z = side * (width / 2 - 0.09);
    for (let i = 0; i < SPOKES; i++) around((i / SPOKES) * Math.PI * 2, (radius - 0.3) / 2, z, [0.13, radius - 0.3, 0.12]);
    // To ringe af korte planker.
    for (const [r, h] of [[radius - 0.38, 0.32], [radius * 0.55, 0.14]] as const)
      for (let i = 0; i < PADDLES; i++) around(((i + 0.5) / PADDLES) * Math.PI * 2, r, z, [(2 * Math.PI * r) / PADDLES + 0.05, h, 0.09], 0.85);
  }
  for (let i = 0; i < PADDLES; i++) around((i / PADDLES) * Math.PI * 2, radius - 0.27, 0, [0.07, 0.62, width - 0.24], 0.75);
  return parts;
}

export class ValleyVillage {
  readonly object = new THREE.Group();
  private readonly wood = new THREE.MeshStandardMaterial({ name: "ValleyWood", map: woodTexture(), vertexColors: true, roughness: 0.88 });
  private readonly stone = new THREE.MeshStandardMaterial({ name: "ValleyStone", color: "#77746b", vertexColors: true, roughness: 0.95 });
  private readonly wheel: THREE.Group;
  private readonly cloth: THREE.MeshStandardMaterial;
  private readonly smoke: THREE.Points;
  private readonly time = { value: 0 };
  private readonly wind = { value: 0 };

  constructor(chimneys: readonly V3[]) {
    this.object.name = "floddal";
    const hub = millWheel();
    this.wheel = new THREE.Group();
    this.wheel.position.set(hub.x, hub.y, hub.z);
    this.wheel.rotation.y = hub.rotY;
    this.wheel.add(merge(wheelParts(hub.radius, hub.width), this.wood));
    this.object.add(this.wheel, this.millFrame(), this.bridge(), this.jetty(), this.churchyard());
    this.cloth = this.clothMaterial();
    this.object.add(this.banners());
    this.smoke = this.createSmoke(chimneys);
    this.object.add(this.smoke);
  }

  /** Møllens grundmur af store sten og lejet, som hjulets aksel hviler i ude i floden. */
  private millFrame(): THREE.Group {
    const group = new THREE.Group();
    group.position.set(WATERMILL.x, valleyWaters().town, WATERMILL.z);
    group.rotation.y = WATERMILL.rotY;
    const rng = createRng(12);
    const stones: THREE.BufferGeometry[] = [];
    const half = 3.35;
    // Fire mure af kvadersten i forbandt, lidt uens i størrelse.
    for (let row = 0; row < 7; row++) {
      const y = -0.22 - row * 0.52;
      for (let s = 0; s < 4; s++)
        for (let i = 0; i < 7; i++) {
          const t = -half + ((i + (row % 2) * 0.5) * (2 * half)) / 6.5;
          if (t > half) continue;
          const g = beam([0.9 + rng() * 0.05, 0.5, 0.34 + rng() * 0.12], [Math.min(t, half - 0.4), y, half - 0.05], rng, undefined, 0.95);
          g.rotateY((s * Math.PI) / 2);
          stones.push(g);
        }
    }
    group.add(merge(stones, this.stone));
    const { radius, width } = WATERMILL.wheel;
    const hub = millWheel();
    const axle = hub.y - valleyWaters().town;
    const outer = -(half + 0.35 + width + 0.55);
    const wood = [
      ...[-0.9, 0.9].map((x) => beam([0.24, 4.8, 0.24], [x * 0.62, axle - 1.9, outer], rng, new THREE.Euler(0, 0, x * 0.2), 0.7)),
      beam([1.5, 0.28, 0.3], [0, axle - 0.28, outer], rng, undefined, 0.7),
      // Sliske langs hjulet, så man kan se, hvor vandet ledes ind.
      beam([radius * 2.6, 0.5, 0.1], [0.4, axle - radius + 0.75, outer - 0.35], rng, undefined, 0.6),
    ];
    group.add(merge(wood, this.wood));
    return group;
  }

  private bridge(): THREE.Object3D {
    const { x, z, rotY, length, width } = FLODDAL_BRIDGE;
    const top = 0.12;
    const rng = createRng(21);
    const parts: THREE.BufferGeometry[] = [];
    for (let t = -length / 2 + 0.14; t < length / 2; t += 0.285) parts.push(beam([width + (rng() - 0.5) * 0.16, 0.08, 0.26], [(rng() - 0.5) * 0.06, top - 0.04 + (rng() - 0.5) * 0.015, t], rng, new THREE.Euler(0, (rng() - 0.5) * 0.015, 0)));
    for (const s of [-1, 1]) {
      parts.push(beam([0.3, 0.36, length], [s * (width / 2 - 0.35), top - 0.26, 0], rng, undefined, 0.7));
      const rail = s * (width / 2 - 0.1);
      const run = length - 2;
      for (let i = 0; i <= 10; i++) parts.push(beam([0.14, 1.12, 0.14], [rail, top + 0.54, -run / 2 + (i * run) / 10], rng, undefined, 0.85));
      parts.push(beam([0.17, 0.1, run + 0.3], [rail, top + 1.1, 0], rng), beam([0.07, 0.12, run], [rail, top + 0.6, 0], rng));
    }
    // Pæle og skråstivere i floden.
    for (const t of [-7, 0, 7]) {
      for (const s of [-1, 1]) parts.push(beam([0.32, 5.4, 0.32], [s * (width / 2 - 0.35), top - 3.1, t], rng, undefined, 0.6));
      parts.push(beam([width - 0.2, 0.3, 0.32], [0, top - 0.56, t], rng, undefined, 0.6), beam([0.14, 3.1, 0.16], [0, top - 2.0, t + 0.2], rng, new THREE.Euler(0, 0, 0.95), 0.6));
    }
    const mesh = merge(parts, this.wood);
    mesh.position.set(x, valleyWaters().town, z);
    mesh.rotation.y = rotY;
    return mesh;
  }

  private jetty(): THREE.Object3D {
    const { x, z, rotY, length, width } = LAKE_JETTY;
    const rng = createRng(22);
    const parts: THREE.BufferGeometry[] = [];
    for (let t = -length / 2 + 0.14; t < length / 2; t += 0.29) parts.push(beam([width + (rng() - 0.5) * 0.22, 0.07, 0.25], [(rng() - 0.5) * 0.1, -0.035 + (rng() - 0.5) * 0.02, t], rng, new THREE.Euler(0, (rng() - 0.5) * 0.03, 0), 0.85));
    for (const s of [-1, 1]) {
      parts.push(beam([0.16, 0.22, length], [s * (width / 2 - 0.25), -0.18, 0], rng, undefined, 0.65));
      for (let i = 0; i < 4; i++) parts.push(beam([0.2, 4 + rng() * 0.3, 0.2], [s * (width / 2 + 0.02), -1.5 + rng() * 0.3, -length / 2 + 1.2 + i * 3.6], rng, new THREE.Euler(0, 0, (rng() - 0.5) * 0.05), 0.6));
    }
    const mesh = merge(parts, this.wood);
    mesh.position.set(x, valleyWaters().lake + 0.55, z);
    mesh.rotation.y = rotY;
    return mesh;
  }

  private churchyard(): THREE.Object3D {
    const rng = createRng(44);
    const stones: THREE.BufferGeometry[] = [];
    // Rækker på begge sider af kirken.
    for (let row = 0; row < 8; row++)
      for (let i = 0; i < 6; i++) {
        const side = i < 3 ? -1 : 1;
        if (rng() < 0.25) continue;
        const p = townPoint(side * (10.2 + (i % 3) * 3.1 + (rng() - 0.5) * 0.5), 49 + row * 4.3 + (rng() - 0.5) * 0.6);
        const h = 0.75 + rng() * 0.5;
        const lean = new THREE.Euler((rng() - 0.5) * 0.25, 0.2 + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.18);
        const y = valleyHeight(p.x, p.z);
        stones.push(beam([0.56, h, 0.13], [p.x, y + h / 2 - 0.1, p.z], rng, lean, 0.9));
        // Afrundet top som en kort cylinder.
        const cap = new THREE.CylinderGeometry(0.28, 0.28, 0.13, 14, 1).rotateX(Math.PI / 2).toNonIndexed();
        cap.translate(0, h / 2, 0);
        cap.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(lean));
        cap.translate(p.x, y + h / 2 - 0.1, p.z);
        cap.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(cap.getAttribute("position").count * 3).fill(0.85), 3));
        cap.setIndex([...Array(cap.getAttribute("position").count).keys()]);
        stones.push(cap);
      }
    return merge(stones, this.stone);
  }

  private clothMaterial(): THREE.MeshStandardMaterial {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 256;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#23463a";
    g.fillRect(0, 0, 128, 256);
    g.strokeStyle = "#b8913f";
    g.lineWidth = 6;
    g.strokeRect(8, 8, 112, 240);
    // Laugets mærke: et møllehjul over to bølger.
    g.lineWidth = 5;
    g.beginPath();
    g.arc(64, 100, 30, 0, 7);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      g.moveTo(64 + Math.cos(a) * 36, 100 + Math.sin(a) * 36);
      g.lineTo(64 - Math.cos(a) * 36, 100 - Math.sin(a) * 36);
    }
    g.stroke();
    for (const y of [160, 178]) {
      g.beginPath();
      for (let x = 26; x <= 102; x += 2) g.lineTo(x, y + Math.sin((x - 26) * 0.165) * 6);
      g.stroke();
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.MeshStandardMaterial({ name: "ValleyCloth", map, side: THREE.DoubleSide, roughness: 0.95 });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uClothTime: this.time, uClothWind: this.wind });
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "uniform float uClothTime;\nuniform float uClothWind;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ float loose = 1.0 - uv.y; transformed.z += loose * (0.05 + 0.5 * uClothWind) * (0.35 + 0.3 * sin(uClothTime * 2.1 + position.y * 2.4 + position.x) + 0.15 * sin(uClothTime * 4.7 + position.x * 5.0)); }");
    };
    m.customProgramCacheKey = () => "valley-cloth";
    return m;
  }

  private banners(): THREE.Object3D {
    const group = new THREE.Group();
    const p = buildingPlace(FloddalPlan.BUILDINGS.find((b) => b.kind === "guildhall")!);
    group.position.set(p.x, p.y, p.z);
    group.rotation.y = p.rotY;
    const rng = createRng(3);
    const poles: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1]) {
      const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 2.5, 6, 12), this.cloth);
      cloth.position.set((s < 0 ? -1.1 : 5.9), 5.9, 5.55);
      cloth.castShadow = cloth.receiveShadow = true;
      group.add(cloth);
      poles.push(beam([1.25, 0.08, 0.08], [(s < 0 ? -1.1 : 5.9), 7.17, 5.55], rng), beam([0.07, 0.07, 0.5], [(s < 0 ? -1.1 : 5.9), 7.17, 5.35], rng));
    }
    group.add(merge(poles, this.wood));
    return group;
  }

  /** Røg: bløde skyer, der stiger fra hver skorsten, breder sig og driver med vinden. */
  private createSmoke(chimneys: readonly V3[]): THREE.Points {
    const PUFFS = 26;
    const root: number[] = [];
    const seed: number[] = [];
    for (const at of chimneys)
      for (let i = 0; i < PUFFS; i++) {
        root.push(...at);
        seed.push(i / PUFFS);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(root, 3));
    g.setAttribute("seed", new THREE.Float32BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: this.time, wind: this.wind, tint: { value: new THREE.Color(0.6, 0.6, 0.62) }, scale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute float seed;
        uniform float time; uniform float wind; uniform float scale;
        varying float vAlpha; varying float vSeed;
        void main() {
          float t = fract(time * 0.045 + seed);
          float lot = fract(sin(dot(position.xz, vec2(12.9, 78.2)) + seed * 91.0) * 43758.5);
          vec3 p = position;
          p.y += t * (9.0 - 4.0 * wind);
          p.xz += vec2(0.92, 0.38) * t * t * (3.0 + 16.0 * wind) + vec2(sin(time * 0.5 + seed * 20.0), cos(time * 0.4 + seed * 14.0)) * 0.5 * t;
          vSeed = lot;
          vAlpha = smoothstep(0.0, 0.08, t) * pow(1.0 - t, 1.6) * 0.34;
          vec4 v = viewMatrix * vec4(p, 1.0);
          gl_PointSize = min(400.0, scale * (0.5 + 3.4 * t) / max(-v.z, 1.0));
          gl_Position = projectionMatrix * v;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 tint; varying float vAlpha; varying float vSeed;
        void main() {
          vec2 q = gl_PointCoord - 0.5;
          float r = length(q + 0.07 * sin(q.yx * 13.0 + vSeed * 30.0));
          float a = smoothstep(0.5, 0.05, r) * vAlpha;
          if (a < 0.004) discard;
          gl_FragColor = vec4(tint, a);
        }`,
    });
    const points = new THREE.Points(g, m);
    points.frustumCulled = false;
    points.renderOrder = 8;
    return points;
  }

  /** `light` er himlens farve ved horisonten; røgen har ikke sit eget lys. */
  update(time: number, dt: number, wind: number, light: THREE.Color, pixels: number, eye: THREE.Vector3) {
    this.time.value = time;
    this.wind.value = wind;
    // Strømmen skubber hjulets nederste skovle med sig.
    this.wheel.children[0]!.rotation.z += dt * 0.55;
    const u = (this.smoke.material as THREE.ShaderMaterial).uniforms;
    (u.tint!.value as THREE.Color).copy(light).lerp(new THREE.Color(1, 1, 1).multiplyScalar(light.g), 0.6);
    u.scale!.value = pixels;
    this.smoke.visible = Math.hypot(eye.x - WATERMILL.x, eye.z - WATERMILL.z) < 700 || tradeCampDistance(eye.x, eye.z) < 500 || ORC_FIRES.some((f) => Math.hypot(eye.x - f.x, eye.z - f.z) < 900);
  }

  dispose() {
    this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of [this.wood, this.stone, this.cloth]) {
      m.map?.dispose();
      m.dispose();
    }
    (this.smoke.material as THREE.Material).dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

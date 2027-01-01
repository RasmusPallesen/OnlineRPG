import * as THREE from "three";
import { FloddalPlan } from "@onlinerpg/shared";
import { Mason, archMaterial, type V3 } from "./architecture";
import { buildHouse, seedOf, type Hanging, type Pane, type Town } from "./floddalHouses";
import { buildBank } from "./floddalBank";
import { buildThings } from "./floddalThings";
import { buildCamp } from "./campThings";
import { buildOrcs } from "./orcThings";
import { buildFort } from "./orcFort";

/**
 * Samler Floddal: huse, lader, hegn og rekvisitter i net på {@link CELL} m, så kun det, kameraet ser, tegnes. Ruderne
 * har deres eget materiale, fordi der er lys i dem om aftenen.
 */
const CELL = 64;

/** Blyindfattede ruder: skrå tern med lidt ujævnt glas. */
function leadedGlass(): THREE.Texture {
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, S, S);
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < 4; j++) {
      g.fillStyle = `rgb(${[150, 235, 190, 255, 210, 170][(i * 5 + j * 3) % 6]} ${[190, 225, 205][(i + j) % 3]} ${[190, 170, 210][(i * 2 + j) % 3]})`;
      g.save();
      g.translate((i + 0.5) * 32, (j + 0.5) * 32);
      g.rotate(Math.PI / 4);
      g.fillRect(-12, -12, 24, 24);
      g.restore();
    }
  g.strokeStyle = "#0a0a0a";
  g.lineWidth = 3.4;
  for (let i = -4; i <= 8; i++) {
    g.beginPath();
    g.moveTo(i * 32, 0);
    g.lineTo(i * 32 + S, S);
    g.moveTo(i * 32, 0);
    g.lineTo(i * 32 - S, S);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Skiltenes tegninger i et ark på 5 x 2 felter. */
const SIGNS: ReadonlyArray<Hanging["kind"]> = ["bed", "bread", "anvil", "fish", "shears", "boot", "barrel", "flask", "shield", "candle"];
function signSheet(): THREE.Texture {
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = S * 5;
  canvas.height = S * 2;
  const g = canvas.getContext("2d")!;
  const line = (...p: number[]) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.stroke();
  };
  const shape = (...p: number[]) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i]!, p[i + 1]!);
    g.closePath();
    g.fill();
  };
  const oval = (x: number, y: number, a: number, b: number, turn = 0) => {
    g.beginPath();
    g.ellipse(x, y, a, b, turn, 0, 7);
    g.fill();
  };
  const draw: Record<Hanging["kind"], () => void> = {
    bed: () => (g.fillRect(24, 44, 9, 50), g.fillRect(24, 72, 82, 12), g.fillRect(97, 64, 9, 30), oval(48, 62, 13, 8), g.fillRect(62, 58, 36, 14)),
    bread: () => {
      oval(64, 68, 40, 22, -0.2);
      g.strokeStyle = "#3a2417";
      for (const x of [42, 58, 74]) line(x, 54, x + 12, 78);
    },
    anvil: () => shape(18, 46, 104, 46, 104, 60, 80, 66, 76, 80, 92, 92, 36, 92, 52, 80, 48, 66, 34, 60),
    fish: () => (oval(58, 66, 34, 17), shape(86, 66, 108, 48, 108, 84)),
    shears: () => (line(40, 28, 78, 78), line(88, 28, 50, 78), oval(44, 90, 13, 13), oval(84, 90, 13, 13)),
    boot: () => shape(46, 28, 76, 28, 74, 70, 104, 84, 104, 98, 44, 98),
    barrel: () => {
      oval(64, 66, 27, 36);
      g.strokeStyle = "#3a2417";
      line(40, 50, 88, 50);
      line(40, 82, 88, 82);
    },
    flask: () => (g.fillRect(56, 26, 16, 34), g.fillRect(50, 22, 28, 8), oval(64, 80, 28, 22)),
    shield: () => {
      shape(34, 28, 94, 28, 92, 68, 64, 102, 36, 68);
      g.strokeStyle = "#23463a";
      g.beginPath();
      g.arc(64, 58, 16, 0, 7);
      g.stroke();
      line(64, 40, 64, 76);
      line(46, 58, 82, 58);
    },
    candle: () => (g.fillRect(54, 52, 20, 46), g.fillRect(40, 94, 48, 8), oval(64, 38, 7, 13)),
  };
  SIGNS.forEach((kind, i) => {
    g.save();
    g.translate((i % 5) * S, Math.floor(i / 5) * S);
    g.beginPath();
    g.rect(0, 0, S, S);
    g.clip();
    g.fillStyle = ["#5a2a22", "#2e4438", "#33404f", "#5b4526"][i % 4]!;
    g.fillRect(0, 0, S, S);
    g.strokeStyle = g.fillStyle = "#d9b566";
    g.lineWidth = 5;
    g.strokeRect(7, 7, S - 14, S - 14);
    g.lineWidth = 7;
    draw[kind]();
    g.restore();
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

interface Quads {
  position: number[];
  normal: number[];
  uv: number[];
  extra: number[];
}
const quads = (): Quads => ({ position: [], normal: [], uv: [], extra: [] });
function addQuad(q: Quads, c: readonly V3[], n: V3, uv: ReadonlyArray<readonly [number, number]>, extra: number) {
  for (const i of [0, 1, 2, 0, 2, 3]) {
    q.position.push(...c[i]!);
    q.normal.push(...n);
    q.uv.push(...uv[i]!);
    q.extra.push(extra);
  }
}
function quadMesh(q: Quads, material: THREE.Material, name: string): THREE.Mesh {
  const g = new THREE.BufferGeometry();
  const box = new THREE.Box3().setFromArray(q.position);
  const c = box.getCenter(new THREE.Vector3());
  g.setAttribute("position", new THREE.Float32BufferAttribute(q.position, 3));
  g.translate(-c.x, -c.y, -c.z);
  g.setAttribute("normal", new THREE.Float32BufferAttribute(q.normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(q.uv, 2));
  g.setAttribute("lit", new THREE.Float32BufferAttribute(q.extra, 1));
  const mesh = new THREE.Mesh(g, material);
  mesh.name = name;
  mesh.position.copy(c);
  mesh.receiveShadow = true;
  return mesh;
}

/** Ruderne som ét net; `material` er {@link glassMaterial}. */
export function paneMesh(panes: readonly Pane[], material: THREE.Material): THREE.Mesh {
  const q = quads();
  for (const p of panes) {
    const [a, b, , d] = p.corners as [V3, V3, V3, V3];
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.62;
    const h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / 0.62;
    // Hjørnerne skal gå mod uret set udefra.
    const n = new THREE.Vector3(...b).sub(new THREE.Vector3(...a)).cross(new THREE.Vector3(...d).sub(new THREE.Vector3(...a)));
    const turn = n.dot(new THREE.Vector3(...p.normal)) < 0;
    const c = turn ? [p.corners[1]!, p.corners[0]!, p.corners[3]!, p.corners[2]!] : p.corners;
    addQuad(q, c, p.normal, [[0, 0], [w, 0], [w, h], [0, h]], p.fire ? 2 : p.shine === "candle" ? 1.3 : p.shine ? -1 : p.lit);
  }
  return quadMesh(q, material, "floddal-glass");
}

/** Blyindfattet glas med lys i om aftenen; `glow` er hvor mørkt det er, og ildens flakken. */
export function glassMaterial(glow: { night: { value: number }; fire: { value: number } }): THREE.MeshStandardMaterial {
  const map = leadedGlass();
  const m = new THREE.MeshStandardMaterial({ name: "FloddalGlass", map, color: "#66757c", roughness: 0.14, metalness: 0, emissive: "#ff9a3c", emissiveMap: map, emissiveIntensity: 1 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNight: glow.night, uFire: glow.fire });
    shader.vertexShader = shader.vertexShader.replace("void main() {", "attribute float lit;\nvarying float vLit;\nvoid main() {\nvLit = lit;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "varying float vLit;\nuniform float uNight;\nuniform float uFire;\nvoid main() {")
      // Essens gløder: revner i mørke kul i stedet for ruder.
      .replace("#include <map_fragment>", "#include <map_fragment>\nif (vLit > 1.5) diffuseColor.rgb = vec3(0.03, 0.02, 0.015);")
      .replace(
        "#include <emissivemap_fragment>",
        "#include <emissivemap_fragment>\nif (vLit > 1.5) { vec2 q = vMapUv * 7.0; float c = sin(q.x * 2.1 + sin(q.y * 1.7) * 2.0) * sin(q.y * 2.6 + sin(q.x * 1.3) * 1.5); totalEmissiveRadiance = vec3(2.6, 0.55, 0.06) * uFire * smoothstep(-0.2, 0.9, c + 0.25); }\nelse if (vLit > 1.1) totalEmissiveRadiance = vec3(2.2, 1.0, 0.22) * uFire;\nelse if (vLit < -0.5) totalEmissiveRadiance = diffuseColor.rgb * vec3(2.6, 2.7, 2.7) * max(0.03, 1.0 - uNight / 1.5);\nelse totalEmissiveRadiance *= uNight * vLit;",
      );
  };
  m.customProgramCacheKey = () => "floddal-glass";
  return m;
}

/** Hvor stærkt ruderne lyser. */
export const paneGlow = (time: number, day: number) => 1.7 * (1 - THREE.MathUtils.smoothstep(day, 0.25, 0.75)) * (0.94 + 0.06 * Math.sin(time * 5.3) * Math.sin(time * 1.7));

export class FloddalTown {
  readonly object = new THREE.Group();
  /** Skorstenenes piber i verden, hvor røgen stiger op. */
  readonly smoke: V3[] = [];
  private readonly walls = archMaterial();
  /** Vægge og inventar indenfor: uden regn og sne. */
  private readonly indoors = archMaterial();
  private readonly glass: THREE.MeshStandardMaterial;
  private readonly signs = new THREE.MeshStandardMaterial({ name: "FloddalSigns", map: signSheet(), roughness: 0.8 });
  private readonly glow = { night: { value: 0 }, fire: { value: 1 } };

  constructor() {
    this.object.name = "floddal-town";
    this.indoors.userData.ownWetness = true;
    this.indoors.defines = { ...this.indoors.defines, NO_SNOW: "" };
    this.glass = glassMaterial(this.glow);
    const cells = new Map<string, Town>();
    const cell = (a: number, b: number) => {
      const key = `${Math.round(a / CELL)},${Math.round(b / CELL)}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { mason: new Mason(seedOf(key)), panes: [], signs: [], smoke: this.smoke }));
      return c;
    };
    const dry: Town = { mason: new Mason(seedOf("inde")), panes: [], signs: [], smoke: this.smoke };
    for (const b of [...FloddalPlan.BUILDINGS, ...FloddalPlan.BARNS]) {
      if (b.kind === "bank") buildBank(cell(b.a, b.b), dry, b);
      else buildHouse(cell(b.a, b.b), b);
    }
    buildThings(cell);
    buildCamp(cell);
    buildOrcs(cell);
    buildFort(cell);
    const signs = quads();
    for (const town of [...cells.values(), dry]) {
      if (!town.mason.empty) this.object.add(town.mason.build(town === dry ? this.indoors : this.walls));
      if (town.panes.length > 0) this.object.add(paneMesh(town.panes, this.glass));
      for (const s of town.signs) this.signQuads(signs, s);
    }
    this.object.add(quadMesh(signs, this.signs, "floddal-signs"));
  }

  private signQuads(q: Quads, s: Hanging) {
    const i = SIGNS.indexOf(s.kind);
    const [u, v] = [(i % 5) / 5, 1 - (Math.floor(i / 5) + 1) / 2];
    for (const side of [-1, 1]) {
      const n: V3 = [Math.sin(s.rotY) * side, 0, Math.cos(s.rotY) * side];
      const r: V3 = [n[2], 0, -n[0]];
      const c = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([x, y]): V3 => [s.at[0] + r[0] * x * 0.38 + n[0] * 0.042, s.at[1] + y * 0.28, s.at[2] + r[2] * x * 0.38 + n[2] * 0.042]);
      addQuad(q, c, n, [[u, v], [u + 0.2, v], [u + 0.2, v + 0.5], [u, v + 0.5]], 0);
    }
  }

  update(time: number, day: number) {
    this.glow.night.value = paneGlow(time, day);
    this.glow.fire.value = 0.85 + 0.2 * Math.sin(time * 3.1) * Math.sin(time * 7.3) + 0.12 * Math.sin(time * 13);
  }

  dispose() {
    this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of [this.glass, this.signs]) {
      m.map?.dispose();
      m.dispose();
    }
    this.walls.dispose();
    this.indoors.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

import * as THREE from "three";
import { createRng, hash2, type Prop } from "@onlinerpg/shared";
import { SKIP_AO_GLSL } from "./skipAo";
import { smooth } from "./landCover";
import { plantSeason } from "./season";
import type { ValleyMaps } from "./valleyMaps";
import { dropWakes, wakeMesh, wakeSample, type Obstacle } from "./valleyWakes";
import { leafMaterialOf, leafShadowMaterial, withCrownShade } from "./treeField";

/**
 * Siv og dunhamre ved bredden, åkander på søen og buske i skovbrynet. Kun pynt: de sås i felter på 32 m omkring
 * kameraet og smides ud igen, når man går videre.
 */
const TILE = 32;
const REACH = 105;

const uniforms = { uReedTime: { value: 0 }, uReedWind: { value: 0 }, uReedEye: { value: new THREE.Vector3() } };

function reedGeometry(): THREE.BufferGeometry {
  const rng = createRng(9);
  const position: number[] = [];
  const color: number[] = [];
  const tri = (pts: number[][], tint: readonly [number, number, number][]) => pts.forEach((p, i) => (position.push(...p), color.push(...tint[i]!)));
  const low = [0.05, 0.075, 0.025] as [number, number, number];
  for (let i = 0; i < 20; i++) {
    const a = rng() * Math.PI * 2;
    const r = 0.42 * Math.sqrt(rng());
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const h = 1.1 + rng() * 0.95;
    const lean = 0.12 + rng() * 0.4;
    const [dx, dz] = [Math.cos(a * 3), Math.sin(a * 3)];
    const w = 0.016 + rng() * 0.01;
    const dry = rng();
    const tip = [0.2 + 0.16 * dry, 0.26 + 0.04 * dry, 0.07] as [number, number, number];
    const mid = tip.map((c, k) => (c + low[k]!) / 2) as [number, number, number];
    const [mx, mz] = [x + dx * lean * 0.3, z + dz * lean * 0.3];
    const L = [x - dz * w, -0.3, z + dx * w];
    const R = [x + dz * w, -0.3, z - dx * w];
    const ML = [mx - dz * w * 0.8, h * 0.6, mz + dx * w * 0.8];
    const MR = [mx + dz * w * 0.8, h * 0.6, mz - dx * w * 0.8];
    const T = [x + dx * lean, h, z + dz * lean];
    tri([L, R, MR], [low, low, mid]);
    tri([L, MR, ML], [low, mid, mid]);
    tri([ML, MR, T], [mid, mid, tip]);
    if (i % 6 !== 0) continue;
    // Dunhammer: en brun kolbe på en stiv stængel.
    const head = new THREE.CylinderGeometry(0.028, 0.026, 0.24, 6, 1).toNonIndexed().translate(x, h + 0.2, z);
    const stem = new THREE.CylinderGeometry(0.007, 0.009, h + 0.75, 3, 1, true).toNonIndexed().translate(x, (h + 0.45) / 2, z);
    for (const [g, c] of [[head, [0.1, 0.05, 0.022]], [stem, [0.16, 0.18, 0.06]]] as const) {
      const p = g.getAttribute("position");
      for (let k = 0; k < p.count; k++) {
        position.push(p.getX(k), p.getY(k), p.getZ(k));
        color.push(...c);
      }
      g.dispose();
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** En busk af de samme bladkort som træerne: en lav, uregelmæssig kuppel. */
function bushGeometry(seed: number): THREE.BufferGeometry {
  const rng = createRng(seed);
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const [a, x, y, p, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < 34; i++) {
    const turn = i * 2.4;
    const up = rng();
    const r = 0.72 * Math.sqrt(1 - up * up * 0.85) * (0.55 + 0.5 * rng());
    a.set(Math.cos(turn) * r, 0.12 + up * 0.85, Math.sin(turn) * r);
    y.set(a.x * 0.9 + rng() - 0.5, 0.7 + rng() * 0.5, a.z * 0.9 + rng() - 0.5).normalize();
    x.set(rng() - 0.5, rng() - 0.5, rng() - 0.5).cross(y).normalize();
    const s = 0.6 + rng() * 0.35;
    const b = position.length / 3;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]] as const) {
      p.copy(a).addScaledVector(x, (u - 0.5) * s).addScaledVector(y, (v - 0.4) * s);
      n.set(p.x, p.y + 0.35, p.z).normalize();
      position.push(p.x, p.y, p.z);
      normal.push(n.x, Math.max(n.y, 0.1), n.z);
      uv.push(u, v);
    }
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeBoundingBox();
  return withCrownShade(g, g.boundingBox!);
}

/** En klynge åkandeblade med en enkelt hvid blomst. */
function lilyGeometry(): THREE.BufferGeometry {
  const rng = createRng(19);
  const position: number[] = [];
  const color: number[] = [];
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const d = 0.32 * Math.sqrt(i) * 1.15;
    const [x, z, r] = [Math.cos(a) * d, Math.sin(a) * d, 0.13 + rng() * 0.12];
    const cut = rng() * 6.28;
    const c = [0.045 + rng() * 0.03, 0.1 + rng() * 0.05, 0.03];
    for (let k = 0; k < 9; k++) {
      const e = (q: number) => cut + 0.25 + (q / 9) * 5.8;
      position.push(x, 0.012, z, x + Math.cos(e(k + 1)) * r, 0.018, z + Math.sin(e(k + 1)) * r, x + Math.cos(e(k)) * r, 0.018, z + Math.sin(e(k)) * r);
      for (let q = 0; q < 3; q++) color.push(...c);
    }
    if (i !== 4) continue;
    for (let k = 0; k < 14; k++) {
      const p = (k / 14) * 6.28 * 2;
      const up = k < 7 ? 0.05 : 0.1;
      const s = k < 7 ? 0.11 : 0.07;
      position.push(x, 0.03, z, x + Math.cos(p + 0.35) * s * 0.7, up * 0.7, z + Math.sin(p + 0.35) * s * 0.7, x + Math.cos(p) * s, up, z + Math.sin(p) * s);
      color.push(0.8, 0.6, 0.25, 0.85, 0.82, 0.78, 0.9, 0.86, 0.84);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(color, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

function plantMaterial(name: string, sway: number, season: "wilts" | "gone"): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name, vertexColors: true, side: THREE.DoubleSide, roughness: 0.75 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, plantSeason);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "uniform float uSeasonLily;\nuniform float uReedTime;\nuniform float uReedWind;\nuniform vec3 uReedEye;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
{
  vec3 root = instanceMatrix[3].xyz;
  float lot = fract(sin(dot(root.xz, vec2(12.99, 78.23))) * 43758.5);
  transformed *= 1.0 - smoothstep(${(REACH * 0.62).toFixed(1)}, ${(REACH * 0.8).toFixed(1)}, distance(root, uReedEye) + lot * 14.0);
  ${season === "gone" ? "transformed *= smoothstep(0.0, 0.25, uSeasonLily * 1.25 - lot);" : ""}
  float up = max(transformed.y, 0.0);
  transformed.xz += ${sway.toFixed(3)} * up * up * (0.3 + 1.4 * uReedWind) * vec2(sin(uReedTime * 1.5 + root.x * 0.4 + lot * 3.0), 0.6 * cos(uReedTime * 1.2 + root.z * 0.4));
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", "uniform float uSeasonWilt;\nvoid main() {")
      // Sivene står brune og tørre hele vinteren.
      .replace("#include <color_fragment>", `#include <color_fragment>${season === "wilts" ? "\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.7, 1.15, 0.55) * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), uSeasonWilt * 0.9);" : ""}`)
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${SKIP_AO_GLSL}`);
  };
  m.customProgramCacheKey = () => `valley-${sway}-${season}`;
  return m;
}

type Kind = "reed" | "lily" | "bush";

export class ValleyDetails {
  readonly object = new THREE.Group();
  private readonly tiles = new Map<string, { x: number; z: number; meshes: THREE.InstancedMesh[] }>();
  private readonly shapes: Record<Kind, { geometry: THREE.BufferGeometry; material: THREE.Material }>;

  constructor(
    private readonly maps: ValleyMaps,
    private readonly blocked: (x: number, z: number) => boolean,
  ) {
    this.object.name = "valley-details";
    this.shapes = {
      reed: { geometry: reedGeometry(), material: plantMaterial("ValleyReeds", 0.06, "wilts") },
      lily: { geometry: lilyGeometry(), material: plantMaterial("ValleyLilies", 0, "gone") },
      bush: { geometry: bushGeometry(7), material: leafMaterialOf("beech") },
    };
  }

  /** En prøve af hver slags til warmup.ts; stedet, man ankommer til, har dem ikke nødvendigvis. */
  samples(): THREE.Object3D[] {
    const plants = (["reed", "lily", "bush"] as const).map((kind) => {
      const mesh = new THREE.InstancedMesh(this.shapes[kind].geometry, this.shapes[kind].material, 1);
      if (kind === "bush") mesh.setColorAt(0, new THREE.Color());
      mesh.receiveShadow = true;
      return mesh;
    });
    return [...plants, wakeSample()];
  }

  private sow(tx: number, tz: number): THREE.InstancedMesh[] {
    const spots: Record<Kind, THREE.Matrix4[]> = { reed: [], lily: [], bush: [] };
    const tints: THREE.Color[] = [];
    const stems: Obstacle[] = [];
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const n = 26;
    const step = TILE / n;
    const { land } = this.maps;
    const middle = [(tx + 0.5) * TILE, (tz + 0.5) * TILE] as const;
    const lake = land.still().find((s) => Math.hypot(middle[0] - s.x, middle[1] - s.z) < s.r + 56 + TILE);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const gx = tx * n + i;
        const gz = tz * n + j;
        const roll = hash2(gx, gz, 9300);
        const x = (gx + hash2(gx, gz, 9301)) * step;
        const z = (gz + hash2(gx, gz, 9302)) * step;
        const [forest, road, shore] = this.maps.mask(x, z);
        const turn = hash2(gx, gz, 9303) * 6.28;
        const size = 0.75 + 0.5 * hash2(gx, gz, 9304);
        const put = (kind: Kind, y: number, s: number) => spots[kind].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, turn), new THREE.Vector3(s, s, s)));
        const clump = hash2(Math.floor(x / 9), Math.floor(z / 9), 9305);
        const still = !!lake && Math.hypot(x - lake.x, z - lake.z) < lake.r + 56;
        if (shore > -1.5 && shore < 0.7 && !(land.sea && land.sea.distance(x, z) < 30) && road > 3 && clump < (still ? 0.62 : 0.36) && roll < 0.55) {
          // Siv gror kun, hvor vandet står næsten stille.
          if (!still && land.rapids(x, z) > 0.04) continue;
          put("reed", Math.max(this.maps.height(x, z), (land.water(x, z) ?? -1e3) - 0.75), size);
          if (!still && shore < -0.15) stems.push({ x, z, r: 0.34 * size, force: 0.62 });
        }
        else if (still && shore < -2.5 && shore > -13 && clump < 0.4 && roll < 0.13) put("lily", lake.level, size);
        else if (roll < 0.05 && shore > 2.5 && road > 1.6 && this.maps.tended(x, z) > 2.5) {
          // Skovbrynet og lysningernes kant har flest buske.
          const edge = smooth(0.08, 0.3, forest) * (1 - smooth(0.55, 0.9, forest));
          if (hash2(gx, gz, 9306) > 0.07 + 0.75 * edge || this.blocked(x, z)) continue;
          put("bush", this.maps.height(x, z) - 0.05, size * 1.05);
          const [r, g, b] = this.maps.tint(x, z);
          tints.push(new THREE.Color(r * 0.9, g * 0.95, b * 0.85));
        }
      }
    const out: THREE.InstancedMesh[] = [];
    for (const kind of ["reed", "lily", "bush"] as const) {
      const list = spots[kind];
      if (list.length === 0) continue;
      const mesh = new THREE.InstancedMesh(this.shapes[kind].geometry, this.shapes[kind].material, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      if (kind === "bush") tints.forEach((c, i) => mesh.setColorAt(i, c));
      mesh.receiveShadow = true;
      mesh.castShadow = kind === "bush";
      // Samme skygge som træernes løv, så den forsvinder, når busken taber bladene.
      if (kind === "bush") mesh.customDepthMaterial = leafShadowMaterial("beech");
      mesh.computeBoundingSphere();
      this.object.add(mesh);
      out.push(mesh);
    }
    const wakes = wakeMesh(stems, land.streams());
    if (wakes) {
      this.object.add(wakes);
      out.push(wakes);
    }
    return out;
  }

  update(time: number, camera: THREE.Vector3, wind: number) {
    uniforms.uReedTime.value = time;
    uniforms.uReedWind.value = wind;
    uniforms.uReedEye.value.copy(camera);
    let best: { d: number; tx: number; tz: number } | null = null;
    const away = (tx: number, tz: number) => Math.hypot((tx + 0.5) * TILE - camera.x, (tz + 0.5) * TILE - camera.z);
    const n = Math.ceil(REACH / TILE);
    const [cx, cz] = [Math.floor(camera.x / TILE), Math.floor(camera.z / TILE)];
    for (let tz = cz - n; tz <= cz + n; tz++)
      for (let tx = cx - n; tx <= cx + n; tx++) {
        const d = away(tx, tz);
        if (d < REACH && (!best || d < best.d) && !this.tiles.has(`${tx},${tz}`)) best = { d, tx, tz };
      }
    if (best) this.tiles.set(`${best.tx},${best.tz}`, { x: best.tx, z: best.tz, meshes: this.sow(best.tx, best.tz) });
    for (const [key, t] of this.tiles) {
      if (away(t.x, t.z) < REACH + 60) continue;
      this.drop(t.meshes);
      this.tiles.delete(key);
    }
  }

  private drop(meshes: readonly THREE.InstancedMesh[]) {
    for (const m of meshes) {
      if (m.geometry.hasAttribute("wake")) dropWakes(m);
      else m.removeFromParent().dispose();
    }
  }

  dispose() {
    for (const t of this.tiles.values()) this.drop(t.meshes);
    for (const [kind, s] of Object.entries(this.shapes)) {
      s.geometry.dispose();
      // Buskenes løv er træernes og genbruges.
      if (kind !== "bush") s.material.dispose();
    }
    this.object.clear();
    this.object.removeFromParent();
  }
}

/** Alt det faste, der ikke må gro planter igennem. Klosterets mure er lange og tynde og har deres eget opslag (monasterySolid). */
export const solidProps = (layout: readonly Prop[]) => layout.filter((p) => p.kind !== "torch" && !(p.kind === "block" && /deck|rail|wheel|roof|^kloster/.test(p.part ?? "")));

import * as THREE from "three";
import { FloddalPlan, FLODDAL, createRng, hash2, townPoint, valleyHeight } from "@onlinerpg/shared";
import { SKIP_AO_GLSL } from "./skipAo";
import { cropUniforms } from "./season";

/**
 * Afgrøderne på markerne ved Floddal: hvede og byg i bølger for vinden, kålhoveder på rad og stubbe efter leen.
 * Hver mark er delt i tern på {@link CELL} m. Tæt på har planterne rigtige aks og blade; længere ude er der færre,
 * bredere planter, så en mark altid ser fuld ud, men koster det samme. Kornet følger året (cropLook i season.ts): det
 * spirer, modnes, høstes i strimler til stubbe og pløjes ned.
 */
const CELL = 16;
/** Så langt fra kameraet (m) tegnes afgrøderne. */
const REACH = 420;

const uniforms = { uCropTime: { value: 0 }, uCropWind: { value: 0 }, uCropEye: { value: new THREE.Vector3() } };

class Sheaf {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly color: number[] = [];
  tri(points: ReadonlyArray<readonly [number, number, number]>, n: readonly [number, number, number], tint: ReadonlyArray<readonly [number, number, number]>) {
    points.forEach((p, i) => {
      this.position.push(...p);
      this.normal.push(...n);
      this.color.push(...tint[i]!);
    });
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.color, 3));
    return g;
  }
}

/** En tot korn: strå med aks. Byg nikker og har lange stakke; hvede står rankt. */
function grain(barley: boolean, stalks: number, wide: number, spread: number, tone = 1): THREE.BufferGeometry {
  const rng = createRng(barley ? 61 : 60);
  const s = new Sheaf();
  const low = [0.085, 0.075, 0.02] as const;
  const mid = barley ? ([0.38, 0.31, 0.09] as const) : ([0.42, 0.27, 0.06] as const);
  const ear = barley ? ([0.54, 0.42, 0.14] as const) : ([0.58, 0.34, 0.07] as const);
  for (let i = 0; i < stalks; i++) {
    const a = (i / stalks) * Math.PI * 2 + rng();
    const r = spread * Math.sqrt(rng());
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const h = (barley ? 0.74 : 0.86) * (0.86 + rng() * 0.28);
    const lean = 0.05 + rng() * 0.12;
    const [dx, dz] = [Math.cos(a * 2.3), Math.sin(a * 2.3)];
    const [px, pz] = [-dz, dx];
    const at = (t: number, k: number, w: number) => [x + dx * lean * t * t + px * w * k, h * t, z + dz * lean * t * t + pz * w * k] as const;
    // Normalen peger mest opad, så marken får himlens lys som én flade.
    const n = [dx * 0.35, 0.88, dz * 0.35] as const;
    const w = 0.006 * wide;
    s.tri([at(0, -1, w * 1.4), at(0, 1, w * 1.4), at(0.8, 0, w)], n, [low, low, mid]);
    const e = 0.016 * wide;
    const nod = barley ? 0.16 : 0.03;
    const top = [x + dx * (lean + nod), h * (barley ? 1.0 : 1.12), z + dz * (lean + nod)] as const;
    const [l, q] = [at(0.9, -1, e), at(0.9, 1, e)];
    s.tri([at(0.76, 0, 0), q, l], n, [mid, ear, ear]);
    s.tri([l, q, top], n, [ear, ear, [ear[0] * 1.25, ear[1] * 1.25, ear[2] * 1.3]]);
    if (barley && wide < 2)
      for (const k of [-1, 1]) s.tri([at(0.9, k, e * 0.4), at(0.93, k, e * 0.2), [top[0] + dx * 0.1 + px * k * 0.035, top[1] + 0.02, top[2] + dz * 0.1 + pz * k * 0.035]], n, [ear, ear, ear]);
  }
  for (let i = 0; i < s.color.length; i++) s.color[i] = s.color[i]! * tone;
  return s.build();
}

/** Et kålhoved: brede ydre blade og et lyst, rundt hjerte. */
function cabbage(leaves: number, rounds: number): THREE.BufferGeometry {
  const rng = createRng(62);
  const s = new Sheaf();
  for (let i = 0; i < leaves; i++) {
    const a = (i / leaves) * Math.PI * 2 * 1.618 * 3;
    const r = 0.2 + rng() * 0.1;
    const lift = 0.1 + rng() * 0.12;
    const [c, d] = [Math.cos(a), Math.sin(a)];
    const p = (out: number, side: number, y: number) => [c * out - d * side, y, d * out + c * side] as const;
    const n = [c * 0.4, 0.85, d * 0.4] as const;
    const [vein, edge] = [[0.2, 0.27, 0.13], [0.09, 0.17, 0.075]] as const;
    s.tri([p(0.02, 0, 0.03), p(r * 0.75, 0.13, lift), p(r, 0, lift + 0.03)], n, [vein, edge, edge]);
    s.tri([p(0.02, 0, 0.03), p(r, 0, lift + 0.03), p(r * 0.75, -0.13, lift)], n, [vein, edge, edge]);
    s.tri([p(r * 0.75, 0.13, lift), p(r * 1.25, 0.04, lift * 0.8), p(r, 0, lift + 0.03)], n, [edge, [0.13, 0.2, 0.1], edge]);
    s.tri([p(r * 0.75, -0.13, lift), p(r, 0, lift + 0.03), p(r * 1.25, -0.04, lift * 0.8)], n, [edge, edge, [0.13, 0.2, 0.1]]);
  }
  const heart = new THREE.SphereGeometry(0.135, rounds, Math.max(3, rounds - 3), 0, Math.PI * 2, 0, Math.PI * 0.62).toNonIndexed();
  const [p, n] = [heart.getAttribute("position"), heart.getAttribute("normal")];
  for (let i = 0; i < p.count; i++) {
    s.position.push(p.getX(i), p.getY(i) + 0.13, p.getZ(i));
    s.normal.push(n.getX(i), n.getY(i), n.getZ(i));
    const k = 0.7 + 0.5 * Math.max(0, n.getY(i));
    s.color.push(0.22 * k, 0.31 * k, 0.13 * k);
  }
  heart.dispose();
  return s.build();
}

/** Afhøstet: korte, stive strå. */
function stubs(count: number, wide: number): THREE.BufferGeometry {
  const rng = createRng(63);
  const s = new Sheaf();
  for (let i = 0; i < count; i++) {
    const a = rng() * 6.28;
    const [x, z] = [(rng() - 0.5) * 0.34, (rng() - 0.5) * 0.14];
    const h = 0.1 + rng() * 0.09;
    const w = 0.007 * wide;
    const [c, d] = [Math.cos(a) * w, Math.sin(a) * w];
    const t = 0.8 + rng() * 0.4;
    s.tri([[x - c, 0, z - d], [x + c, 0, z + d], [x + (rng() - 0.5) * 0.06, h, z + (rng() - 0.5) * 0.06]], [0, 1, 0], [[0.2 * t, 0.14 * t, 0.05 * t], [0.2 * t, 0.14 * t, 0.05 * t], [0.55 * t, 0.42 * t, 0.17 * t]]);
  }
  return s.build();
}

/**
 * Hvordan et detaljetrin glider over i det næste: inden `to` (m) er der `share` af planterne tilbage, de er `widen`
 * gange bredere og har `tone` gange farven. Så ses der ingen grænse, hvor trinnet skifter.
 */
interface Thin {
  to: number;
  share: number;
  widen: number;
  tone: number;
}
type Growth = "corn" | "cabbage" | "stubble";
/** GLSL: planten, som den er på denne dag. `transformed` er i plantens egne mål (m). */
const GROW_GLSL: Record<Growth, string> = {
  corn: `
  // Høsten går over marken i strimler på fire meter; så er kun stubbene tilbage, til de pløjes ned.
  vec3 stand = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
  float swath = fract(sin(floor(dot(stand.xz, vec2(0.21, 0.13))) * 12.9898) * 43758.5);
  float mown = step(swath * 0.98 + 0.01, uCropYear.z);
  float tall = transformed.y;
  transformed.y = mix(tall * uCropYear.x, min(tall, 0.15), mown);
  transformed.xz *= mix(0.45 + 0.55 * uCropYear.x, tall > 0.75 ? 0.35 : 0.7, mown);
  if (uCropYear.w > 0.0) transformed *= 1.0 - smoothstep(0.0, 0.2, uCropYear.w - 0.8 * swath);
  float shine = dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  // Marken modnes ikke lige hurtigt over det hele.
  vColor.rgb = mix(vec3(0.5, 0.86, 0.12) * (0.02 + 0.85 * shine), vColor.rgb, smoothstep(0.0, 1.0, uCropYear.y * 1.5 - 0.5 * swath));
  vColor.rgb = mix(vColor.rgb, vec3(0.42, 0.32, 0.14) * (0.6 + 0.6 * swath), mown);`,
  cabbage: "transformed *= uCropOther.x;",
  stubble: "transformed *= uCropOther.y;",
};
function cropMaterial(growth: Growth, sway: number, thin?: Thin): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ name: `Crop${sway}`, vertexColors: true, side: THREE.DoubleSide, roughness: 0.82 });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, cropUniforms);
    shader.vertexShader = shader.vertexShader.replace("void main() {", "uniform vec4 uCropYear;\nuniform vec2 uCropOther;\nvoid main() {").replace("#include <begin_vertex>", `#include <begin_vertex>\n{${GROW_GLSL[growth]}\n}`);
    if (sway > 0)
      shader.vertexShader = shader.vertexShader.replace("void main() {", "uniform float uCropTime;\nuniform float uCropWind;\nuniform vec3 uCropEye;\nvoid main() {").replace(
        // Efter væksten, så vinden kun bøjer det, der står.
        "#include <morphtarget_vertex>",
        `#include <morphtarget_vertex>
{
  vec3 root = (modelMatrix * vec4(instanceMatrix[3].xyz, 1.0)).xyz;
${thin ? `  float gone = smoothstep(${(thin.to * 0.4).toFixed(1)}, ${thin.to.toFixed(1)}, distance(root, uCropEye));
  float lot = fract(sin(dot(root.xz, vec2(12.99, 78.23))) * 43758.5);
  // De overskydende svinder ind én for én.
  float order = (lot - ${thin.share.toFixed(2)}) / ${(1 - thin.share).toFixed(2)};
  if (order > 0.0) transformed *= clamp((1.0 - order - gone) * 6.0 + 1.0, 0.0, 1.0);
  transformed.xz *= mix(1.0, ${thin.widen.toFixed(2)}, gone);
  vColor.rgb *= mix(1.0, ${thin.tone.toFixed(3)}, gone);` : ""}
  // Vindstød løber som bølger hen over marken.
  float gust = sin(dot(root.xz, vec2(0.16, 0.09)) - uCropTime * (0.9 + 1.4 * uCropWind)) * 0.6 + sin(dot(root.xz, vec2(-0.07, 0.23)) - uCropTime * 1.3) * 0.4;
  float up = max(transformed.y, 0.0);
  float bend = up * up * ${sway.toFixed(2)} * (0.12 + 0.75 * uCropWind) * (0.55 + 0.75 * gust);
  vec2 along = transpose(mat2(instanceMatrix[0].xz, instanceMatrix[2].xz)) * vec2(0.9, 0.42);
  transformed.xz += along * bend + 0.012 * up * sin(uCropTime * 3.1 + root.x * 3.0 + root.z * 5.0);
  transformed.y -= bend * bend * 0.5;
  // Hvor vinden trykker kornet ned, vender det de lyse sider opad.
  vColor.rgb *= 1.0 + 0.22 * gust * up * (0.3 + uCropWind);
}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);")
      .replace("#include <opaque_fragment>", `#include <opaque_fragment>${SKIP_AO_GLSL}`);
  };
  m.customProgramCacheKey = () => `crop-${growth}-${sway}-${thin?.to ?? 0}`;
  return m;
}

interface Level {
  material: THREE.Material;
  /** Detaljetrinnet bruges ud til denne afstand (m). */
  to: number;
  geometry: THREE.BufferGeometry;
  /** Hver n'te plante, og hvor meget større den så er. */
  every: number;
  scale: number;
}
interface CropLook {
  /** Afstanden mellem planterne i rækken, og hvor mange rækker der er pr. fure. */
  step: number;
  rows: number;
  levels: Level[];
}

interface Cell {
  crop: FloddalPlan.Crop;
  x: number;
  z: number;
  /** Planternes pladser i tilfældig rækkefølge; regnes første gang, de skal bruges. */
  spots: Float32Array | null;
  a: number;
  b: number;
  field: FloddalPlan.Field;
  mesh: THREE.InstancedMesh | null;
  level: number;
}

/** Højden på terrænets trekanter (2 m mellem punkterne), gemt pr. punkt. */
const lattice = new Map<number, number>();
export function groundAt(x: number, z: number): number {
  const at = (ix: number, iz: number) => {
    const key = (ix + 4096) * 8192 + iz + 4096;
    let h = lattice.get(key);
    if (h === undefined) lattice.set(key, (h = valleyHeight(ix * 2, iz * 2)));
    return h;
  };
  const [ix, iz] = [Math.floor(x / 2), Math.floor(z / 2)];
  const [u, v] = [x / 2 - ix, z / 2 - iz];
  const [b, c] = [at(ix + 1, iz), at(ix, iz + 1)];
  if (u + v < 1) {
    const a = at(ix, iz);
    return a + (b - a) * u + (c - a) * v;
  }
  const d = at(ix + 1, iz + 1);
  return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

export class FloddalCrops {
  readonly object = new THREE.Group();
  private readonly looks: Partial<Record<FloddalPlan.Crop, CropLook>>;
  private readonly cells: Cell[] = [];

  constructor() {
    this.object.name = "floddal-crops";
    const tall = [cropMaterial("corn", 0.42, { to: 22, share: 0.5, widen: 1.35, tone: 0.92 }), cropMaterial("corn", 0.42, { to: 78, share: 0.5, widen: 2.2, tone: 0.91 }), cropMaterial("corn", 0.42)] as const;
    const [head, straw] = [cropMaterial("cabbage", 0), cropMaterial("stubble", 0)];
    const corn = (barley: boolean): CropLook => ({
      step: 0.34,
      rows: 2,
      levels: [
        { to: 22, material: tall[0], geometry: grain(barley, 13, 1, 0.17), every: 1, scale: 1 },
        // De brede strå viser flere aks og færre mørke stængler, så de er dæmpet lidt.
        { to: 78, material: tall[1], geometry: grain(barley, 8, 2.2, 0.26, 0.92), every: 2, scale: 1.02 },
        { to: REACH, material: tall[2], geometry: grain(barley, 8, 5, 0.55, 0.84), every: 4, scale: 1.04 },
      ],
    });
    this.looks = {
      wheat: corn(false),
      barley: corn(true),
      cabbage: { step: 0.62, rows: 1, levels: [{ to: 26, material: head, geometry: cabbage(13, 9), every: 1, scale: 1 }, { to: REACH * 0.5, material: head, geometry: cabbage(6, 5), every: 1, scale: 1.08 }] },
      stubble: { step: 0.36, rows: 3, levels: [{ to: 24, material: straw, geometry: stubs(11, 1), every: 1, scale: 1 }, { to: 85, material: straw, geometry: stubs(6, 3), every: 2, scale: 1.25 }] },
    };
    for (const f of FloddalPlan.FIELDS) {
      if (!this.looks[f.crop]) continue;
      for (let a = f.a - f.ha; a < f.a + f.ha; a += CELL)
        for (let b = f.b - f.hb; b < f.b + f.hb; b += CELL) {
          const p = townPoint(a + CELL / 2, b + CELL / 2);
          this.cells.push({ crop: f.crop, x: p.x, z: p.z, a, b, field: f, spots: null, mesh: null, level: -1 });
        }
    }
  }

  /** x, y, z, drejning og størrelse for hver plante i ternet. */
  private sow(c: Cell): Float32Array {
    const look = this.looks[c.crop]!;
    const gap = FloddalPlan.ROW / look.rows;
    const seed = 9400 + FloddalPlan.FIELDS.indexOf(c.field);
    const spots: Array<{ order: number; v: number[] }> = [];
    const jitter = c.crop === "cabbage" ? 0.08 : 0.3;
    for (let j = Math.ceil(c.b / gap); j * gap < Math.min(c.b + CELL, c.field.b + c.field.hb); j++)
      for (let i = Math.ceil(c.a / look.step); i * look.step < Math.min(c.a + CELL, c.field.a + c.field.ha); i++) {
        const h = hash2(i, j, seed);
        const a = (i + (h - 0.5) * jitter * 2) * look.step;
        const b = (j + (hash2(i, j, seed + 1) - 0.5) * jitter) * gap;
        if (FloddalPlan.fieldEdge(c.field, a, b) > -0.5 || (c.crop === "cabbage" && h < 0.05)) continue;
        const p = townPoint(a, b);
        // Kornet er tættere og højere nogle steder på marken end andre.
        const patch = 0.92 + 0.16 * Math.sin(p.x * 0.21 + Math.sin(p.z * 0.13) * 2) * Math.sin(p.z * 0.17);
        spots.push({ order: hash2(i, j, seed + 2), v: [p.x, groundAt(p.x, p.z), p.z, h * 6.28 * 5, patch * (0.84 + 0.32 * hash2(i, j, seed + 3))] });
      }
    spots.sort((p, q) => p.order - q.order);
    return Float32Array.from(spots.flatMap((s) => s.v));
  }

  private show(c: Cell, level: number) {
    if (c.mesh) {
      c.mesh.removeFromParent();
      c.mesh.dispose();
      c.mesh = null;
    }
    c.level = level;
    if (level < 0) return;
    const look = this.looks[c.crop]!;
    const l = look.levels[level]!;
    const spots = (c.spots ??= this.sow(c));
    const n = Math.ceil(spots.length / 5 / l.every);
    if (n === 0) return;
    const mesh = new THREE.InstancedMesh(l.geometry, l.material, n);
    // Pladserne regnes fra ternets midte, så tallene er små nok til at være præcise.
    const y0 = spots[1]!;
    const at = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const [x, y, z, r, k] = spots.subarray(i * 5, i * 5 + 5) as unknown as [number, number, number, number, number];
      const size = k * l.scale;
      mesh.setMatrixAt(i, m.compose(at.set(x - c.x, y - y0 - 0.02, z - c.z), q.setFromAxisAngle(up, r), s.set(size, size, size)));
    }
    mesh.position.set(c.x, y0, c.z);
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    this.object.add(mesh);
    c.mesh = mesh;
  }

  update(time: number, wind: number, eye: THREE.Vector3) {
    uniforms.uCropTime.value = time;
    uniforms.uCropWind.value = wind;
    uniforms.uCropEye.value.copy(eye);
    this.object.visible = Math.hypot(eye.x - FLODDAL.x, eye.z - FLODDAL.z) < REACH + 320;
    if (!this.object.visible) return;
    // Er der intet på marken, tegnes planterne ikke.
    const [year, other] = [cropUniforms.uCropYear.value, cropUniforms.uCropOther.value];
    const stands: Partial<Record<FloddalPlan.Crop, boolean>> = { wheat: year.x > 0.01 && year.w < 0.99, barley: year.x > 0.01 && year.w < 0.99, cabbage: other.x > 0.01, stubble: other.y > 0.01 };
    for (const c of this.cells) if (c.mesh) c.mesh.visible = stands[c.crop] ?? true;
    // De nærmeste tern, der er tegnet forkert, i højst et par millisekunder pr. billede.
    const wrong: Array<{ c: Cell; level: number; d: number }> = [];
    for (const c of this.cells) {
      const d = Math.max(0, Math.hypot(eye.x - c.x, eye.z - c.z) - CELL * 0.5);
      // Lidt slør, så ternet ikke skifter frem og tilbage på grænsen.
      const level = this.looks[c.crop]!.levels.findIndex((l, i) => d < l.to * (i === c.level ? 1.12 : 1));
      if (level !== c.level) wrong.push({ c, level, d });
    }
    wrong.sort((p, q) => p.d - q.d);
    const until = performance.now() + 3;
    for (const { c, level } of wrong) {
      this.show(c, level);
      if (performance.now() > until) break;
    }
  }

  dispose() {
    for (const c of this.cells) c.mesh?.dispose();
    for (const look of Object.values(this.looks))
      for (const l of look.levels) {
        l.material.dispose();
        l.geometry.dispose();
      }
    this.object.clear();
    this.object.removeFromParent();
  }
}

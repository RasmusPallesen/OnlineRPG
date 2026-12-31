import * as THREE from "three";
import { underRoof } from "./shelter";
import type { ZoneDef } from "@onlinerpg/shared";

/**
 * Fodspor i sneen: hele året på Frostplateauet og om vinteren i de andre zoner (kun den realistiske stil). Hver figur, der
 * går på sneen, sætter et aftryk for hvert skridt, skiftevis venstre og højre fod.
 * Aftrykket er en flad mærkat med et normalkort (en fordybning med en lille vold
 * af skubbet sne omkring), så det lyses som rigtig sne. Sporene fyger til med
 * tiden: langsomt i stille vejr, hurtigt i snefald og blæst.
 */

const MAX = 900;
/** Sekunder, før et spor er væk i stille, klart vejr. */
const LIFE = 480;
/** Skridtlængde i meter og afstand fra midten til hver fod. */
const STRIDE = 0.72;
const SIDE = 0.13;

interface Walker {
  x: number;
  z: number;
  left: boolean;
  seen: number;
}

export class FrostFootprints {
  readonly object: THREE.InstancedMesh;
  private readonly age = new Float32Array(MAX);
  private readonly fade: THREE.InstancedBufferAttribute;
  private next = 0;
  private count = 0;
  private readonly walkers = new Map<string, Walker>();
  private frame = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly qYaw = new THREE.Quaternion();
  private readonly up = new THREE.Vector3(0, 1, 0);
  private readonly n = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly scale = new THREE.Vector3(1, 1, 1);

  /** `cover` (0-1 for en højde) siger, hvor meget sne årstiden har lagt. Uden den er der altid sne. */
  constructor(
    private readonly zone: ZoneDef,
    private readonly cover?: (y: number) => number,
  ) {
    const geo = new THREE.PlaneGeometry(0.2, 0.36);
    geo.rotateX(-Math.PI / 2);
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.fade.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aFade", this.fade);
    const { map, normalMap } = footprintTextures();
    const material = new THREE.MeshStandardMaterial({
      color: cover ? new THREE.Color(0.58, 0.58, 0.61) : new THREE.Color(0.8, 0.83, 0.88),
      map,
      normalMap,
      normalScale: new THREE.Vector2(3, 3),
      roughness: 0.85,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    // Aftrykket må ikke selv blive dækket af årstidens snelag.
    material.defines = { ...material.defines, NO_SNOW: "" };
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "attribute float aFade;\nvarying float vFade;\nvoid main() {")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFade = aFade;");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "varying float vFade;\nvoid main() {")
        .replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.a *= vFade;")
        // Et spor, der er ved at fyge til, bliver også fladere.
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nnormal = normalize(mix(nonPerturbedNormal, normal, vFade));");
    };
    material.customProgramCacheKey = () => "frost-footprints";
    this.object = new THREE.InstancedMesh(geo, material, MAX);
    this.object.count = 0;
    this.object.receiveShadow = true;
    this.object.frustumCulled = false;
    this.object.renderOrder = 1;
  }

  /** Følger sneen årstiden? */
  get seasonal() {
    return this.cover !== undefined;
  }

  /** Kaldes hver frame for hver figur på sneen (id, fødderne i verden). */
  track(id: string, x: number, y: number, z: number) {
    const ground = this.zone.height(x, z);
    let w = this.walkers.get(id);
    if (!w) {
      this.walkers.set(id, { x, z, left: false, seen: this.frame });
      return;
    }
    w.seen = this.frame;
    const dx = x - w.x;
    const dz = z - w.z;
    const d = Math.hypot(dx, dz);
    // Teleport eller hop gennem en port: start forfra.
    if (d > 4) {
      w.x = x;
      w.z = z;
      return;
    }
    if (d < STRIDE) return;
    w.x = x;
    w.z = z;
    // I luften, på isen eller ude i vandet sætter man ingen spor.
    if (y - ground > 0.35 || (this.zone.ice?.(x, z) ?? 0) > 0) return;
    // Tynd sne ligger i pletter; dér ses der ingen spor.
    if (this.cover && (this.cover(y) < 0.5 || underRoof(x, z))) return;
    const yaw = Math.atan2(dx, dz);
    const side = w.left ? -SIDE : SIDE;
    w.left = !w.left;
    const fx = x + Math.cos(yaw) * side;
    const fz = z - Math.sin(yaw) * side;
    this.place(fx, fz, yaw + (w.left ? 0.06 : -0.06), this.cover ? y : undefined);
  }

  /** `at` er føddernes højde: dalens terræn er tegnet lidt grovere, end højden regnes. */
  private place(x: number, z: number, yaw: number, at?: number) {
    const h = at ?? this.zone.height(x, z);
    const e = 0.3;
    this.n.set(this.zone.height(x - e, z) - this.zone.height(x + e, z), 2 * e, this.zone.height(x, z - e) - this.zone.height(x, z + e)).normalize();
    this.q.setFromUnitVectors(this.up, this.n).multiply(this.qYaw.setFromAxisAngle(this.up, yaw));
    this.m.compose(this.pos.set(x, h + (this.cover ? 0.03 : 0.015), z), this.q, this.scale);
    const i = this.next;
    this.object.setMatrixAt(i, this.m);
    this.age[i] = 0;
    this.fade.setX(i, 1);
    this.next = (i + 1) % MAX;
    this.count = Math.min(this.count + 1, MAX);
    this.object.count = this.count;
    this.object.instanceMatrix.needsUpdate = true;
  }

  /** Sporene fyger til: `snow` (0–1) er snefaldet `wind` (0–1) blæsten og `thaw` tøvejret. */
  update(dt: number, snow: number, wind: number, thaw = 0) {
    this.frame++;
    const rate = (1 + 10 * snow + 4 * wind + 6 * thaw) / LIFE;
    for (let i = 0; i < this.count; i++) {
      const a = (this.age[i]! += dt * rate);
      // Først falmer kanten lidt, så fylder sneen hullet hurtigere op til sidst.
      this.fade.setX(i, a >= 1 ? 0 : 1 - a * a * (3 - 2 * a));
    }
    this.fade.needsUpdate = true;
    // Glem figurer, der ikke er set i et stykke tid.
    if (this.frame % 300 === 0) for (const [id, w] of this.walkers) if (this.frame - w.seen > 300) this.walkers.delete(id);
  }

  dispose() {
    this.object.geometry.dispose();
    const mat = this.object.material as THREE.MeshStandardMaterial;
    mat.map?.dispose();
    mat.normalMap?.dispose();
    mat.dispose();
  }
}

let textures: { map: THREE.DataTexture; normalMap: THREE.DataTexture } | null = null;

/** Et støvleaftryk som højdefelt: sål og hæl trykket ned, en lav vold af sne omkring. */
function footprintTextures() {
  if (textures) return textures;
  const W = 64;
  const H = 128;
  const height = new Float32Array(W * H);
  const sm = (a: number, b: number, v: number) => {
    const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const ellipse = (u: number, v: number, cu: number, cv: number, ru: number, rv: number) => Math.hypot((u - cu) / ru, (v - cv) / rv);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const v = (y + 0.5) / H;
      // Forfod (bredest) og hæl, med en smal svang imellem.
      const d = Math.min(ellipse(u, v, 0.5, 0.33, 0.3, 0.22), ellipse(u, v, 0.5, 0.74, 0.24, 0.15), ellipse(u, v, 0.5, 0.54, 0.19, 0.2));
      const press = 1 - sm(0.82, 1.0, d);
      // Mønster i sålen: tværgående riller.
      const tread = 0.08 * Math.sin(v * 95) * press;
      const rim = sm(0.95, 1.12, d) * (1 - sm(1.15, 1.55, d)) * 0.22;
      height[y * W + x] = -press * 0.9 + tread + rim;
    }
  const color = new Uint8Array(W * H * 4);
  const normal = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const hx = height[y * W + Math.min(W - 1, x + 1)]! - height[y * W + Math.max(0, x - 1)]!;
      const hy = height[Math.min(H - 1, y + 1) * W + x]! - height[Math.max(0, y - 1) * W + x]!;
      const nx = -hx * 3;
      const ny = hy * 3;
      const len = Math.hypot(nx, ny, 1);
      normal.set([((nx / len) * 0.5 + 0.5) * 255, ((ny / len) * 0.5 + 0.5) * 255, ((1 / len) * 0.5 + 0.5) * 255, 255], i * 4);
      // Inde i aftrykket er sneen presset og lidt blålig; kanten falmer helt ud.
      const depth = Math.max(0, -height[i]!);
      const u = (x + 0.5) / W - 0.5;
      const v = (y + 0.5) / H - 0.5;
      const edge = 1 - sm(0.36, 0.5, Math.hypot(u * 1.9, v));
      color.set([Math.round(255 * (1 - 0.42 * depth)), Math.round(255 * (1 - 0.3 * depth)), Math.round(255 * (1 - 0.08 * depth)), Math.round(255 * edge)], i * 4);
    }
  const map = new THREE.DataTexture(color, W, H);
  map.colorSpace = THREE.SRGBColorSpace;
  const normalMap = new THREE.DataTexture(normal, W, H);
  for (const t of [map, normalMap]) {
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
  }
  textures = { map, normalMap };
  return textures;
}

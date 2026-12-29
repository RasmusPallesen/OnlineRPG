import * as THREE from "three";
import { WEATHER_LOOK, type WeatherId } from "@onlinerpg/shared";

/** Tidskonstanter (sekunder): efter ca. tre gange er overfladen næsten så våd eller tør, som den bliver. */
const SOAK_S = 14;
const DRY_S = 100;
const FILL_S = 40;
const DRAIN_S = 170;

/** Fælles for alle jordmaterialer: ændres her og slår igennem alle steder. */
export const wetUniforms = {
  /** Hvor våd overfladen er (0 tør, 1 gennemblødt). */
  uWet: { value: 0 },
  /** Hvor meget vand der står i fuger og lavninger (0-1). */
  uPools: { value: 0 },
  /** Regnens kraft lige nu: ringene i vandet. */
  uDrops: { value: 0 },
  uWetTime: { value: 0 },
};

/** "?wet=1,0.6" i adressen fastholder våd og vand (til afprøvning, fx lige efter regn). */
function wetOverride(): [number, number] | null {
  if (typeof location === "undefined") return null;
  const v = new URLSearchParams(location.search).get("wet");
  if (v === null) return null;
  const [wet = 0, pools = wet] = v.split(",").map((n) => THREE.MathUtils.clamp(Number(n) || 0, 0, 1));
  return [wet, pools];
}

/**
 * Hvor vådt landskabet er. Regnen gennembløder jorden på et halvt minut og fylder langsomt fuger og
 * lavninger; bagefter tørrer overfladen først, og vandpytterne bliver længst. Sol tørrer hurtigere end gråvejr.
 */
export class Wetness {
  wet = 0;
  pools = 0;
  private readonly fixed = wetOverride();

  /** Vejret er sat uden overgang: det har regnet længe, eller der er tørt. */
  settle(id: WeatherId, snow = 0) {
    const rain = WEATHER_LOOK[id].rain * (1 - snow);
    this.wet = wetFor(rain);
    this.pools = poolsFor(rain);
  }

  /** `snow` er den del af nedbøren, der falder som sne og ikke gør noget vådt. */
  update(id: WeatherId, dt: number, snow = 0) {
    const { light } = WEATHER_LOOK[id];
    const rain = WEATHER_LOOK[id].rain * (1 - snow);
    const wet = wetFor(rain);
    const pools = poolsFor(rain);
    const sun = 0.5 + light;
    this.wet += (wet - this.wet) * (1 - Math.exp(-dt / (wet > this.wet ? SOAK_S : DRY_S / sun)));
    this.pools += (pools - this.pools) * (1 - Math.exp(-dt / (pools > this.pools ? FILL_S : DRAIN_S / sun)));
    // Helt tørt igen, så shaderen springer regnestykket over.
    if (rain === 0 && this.wet < 0.01) this.wet = 0;
    if (rain === 0 && this.pools < 0.01) this.pools = 0;
    if (this.fixed) [this.wet, this.pools] = this.fixed;
  }
}

const wetFor = (rain: number) => Math.min(1, rain * 2.6);
const poolsFor = (rain: number) => Math.min(1, rain * 1.1);

/**
 * GLSL til jorden. `height` er lagenes blandede højde (0-1), `holds` hvor godt stedet holder på vandet.
 * Kræver `Ground` og `groundNoise` fra groundLayers.ts.
 */
export const WET_GLSL = /* glsl */ `
uniform float uWet;
uniform float uPools;
uniform float uDrops;
uniform float uWetTime;

/** Ringe efter regndråber: hældningen af vandets overflade. Hver celle får en dråbe ad gangen. */
vec2 dropRings(vec2 p, float seed) {
  vec2 cell = floor(p);
  float lot = groundHash(cell + seed);
  float beat = uWetTime * (0.9 + 0.5 * lot) + lot * 17.0;
  float t = fract(beat);
  // Et nyt sted i cellen for hver dråbe; svag regn springer nogle over.
  vec2 n = vec2(groundHash(cell + floor(beat) * 0.37 + seed), groundHash(cell + floor(beat) * 0.73 + seed + 9.1));
  if (fract(n.x * 7.0 + n.y * 3.0) > 0.25 + uDrops) return vec2(0.0);
  vec2 d = fract(p) - 0.3 - 0.4 * n;
  float r = length(d);
  float x = (r - t * 0.3) * 38.0;
  return d / max(r, 1e-3) * sin(x) * exp(-x * x * 0.12) * (1.0 - t) * (1.0 - t);
}

/** Hvor meget vand der dækker punktet (0-1). */
float groundWater = 0.0;

void groundWet(inout Ground g, vec3 p, vec3 up, float height, float holds, float far) {
  if (uWet <= 0.0) return;
  float water = 0.0;
  // Vandet står kun på det flade: først i fugerne og hulningerne, så i de lavninger, støjen lægger ud.
  float level = uPools * holds * smoothstep(0.968, 0.992, up.y);
  if (level > 0.02) {
    float basin = smoothstep(0.42, 0.8, groundNoise(p.xz * 0.37 + 40.0) * 0.6 + groundNoise(p.xz * 1.13 + 11.0) * 0.28 + groundNoise(p.xz * 4.1) * 0.12);
    water = smoothstep(0.0, 0.14, level * (0.2 + 1.1 * basin) - height);
  }
  // Vådt materiale er mørkere og mættet; tætte flader (sten) bliver blanke, porøse (jord, græs) mindre.
  // Lige stor dæmpning af lyse og mørke farver, så mørk aske ikke bliver sort.
  float lit = dot(g.color, vec3(0.299, 0.587, 0.114));
  g.color = max(mix(vec3(lit), g.color, 1.0 + 0.22 * uWet), 0.0) * (1.0 - uWet * mix(0.34, 0.46, holds));
  // Langt væk er ujævnhederne udjævnet; dér ville glansen lægge sig som sne på skråningerne.
  g.rough *= 1.0 - uWet * mix(0.34, 0.6, holds) * (1.0 - smoothstep(50.0, 200.0, length(cameraPosition - p)));
  // Grus og jord har små flader i alle retninger: glansen bredes ud, hvor normalen skifter fra punkt til punkt, så den ikke glimter.
  vec3 bx = dFdx(g.bend), by = dFdy(g.bend);
  g.rough = min(1.0, sqrt(g.rough * g.rough + min(0.5 * (dot(bx, bx) + dot(by, by)), 0.3)));
  if (water <= 0.0) return;
  vec2 ring = vec2(0.0);
  if (uDrops > 0.02 && far < 0.6) ring = (dropRings(p.xz * 1.4, 0.0) + dropRings(p.xz * 1.9 + 5.3, 3.7)) * 0.34 * (1.0 - far / 0.6);
  g.color *= 1.0 - 0.5 * water;
  g.rough = mix(g.rough, 0.06, water);
  g.bend = mix(g.bend, vec3(ring.x, 0.0, ring.y), water);
  g.ao = mix(g.ao, 1.0, water);
  groundWater = water;
}
`;

interface Dry {
  color: THREE.Color;
  roughness: number;
}
const dry = new WeakMap<THREE.MeshStandardMaterial, Dry>();

/**
 * Huse, sten, træer og planter bliver mørkere og blankere i regnen. Tallene sættes på de færdige
 * materialer, så det koster ingen tid i shaderen. Jorden har sit eget regnestykke og springes over.
 */
export class WetScenery {
  private root: THREE.Object3D | null = null;
  private shown = 0;
  private wait = 0;

  update(root: THREE.Object3D, wet: number, dt: number) {
    this.wait -= dt;
    const changed = root !== this.root || Math.abs(wet - this.shown) > 0.02 || (wet === 0) !== (this.shown === 0);
    // Modeller hentes i baggrunden, så der ses efter nye materialer, så længe det er vådt.
    if (!changed && (wet === 0 || this.wait > 0)) return;
    this.root = root;
    this.shown = wet;
    this.wait = 2;
    const seen = new Set<THREE.Material>();
    root.traverse((o) => {
      const material = (o as THREE.Mesh).material;
      if (!material) return;
      for (const m of Array.isArray(material) ? material : [material]) {
        if (seen.has(m)) continue;
        seen.add(m);
        wetten(m, wet);
      }
    });
  }
}

export function wetten(material: THREE.Material, wet: number) {
  const m = material as THREE.MeshStandardMaterial;
  if (!m.isMeshStandardMaterial || m.userData.ownWetness) return;
  let d = dry.get(m);
  if (!d) {
    if (wet === 0) return;
    dry.set(m, (d = { color: m.color.clone(), roughness: m.roughness }));
  }
  m.color.copy(d.color).multiplyScalar(1 - 0.38 * wet);
  m.roughness = d.roughness * (1 - 0.55 * wet);
}

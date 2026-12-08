import * as THREE from "three";
import { sunDirection, sunElevation } from "@onlinerpg/shared";
import { OVERLAY_LAYER } from "./paintStyles";

/**
 * Himlen: farveforløb gennem døgnet, en himmelkuppel med glød ved solen,
 * stjerner, sol og måne. Alt udregnes af døgnets fase (se shared/world/daycycle).
 */

export interface SkyKey {
  /** Fase 0–1 (0 midnat, 0,25 solopgang, 0,5 middag, 0,75 solnedgang). */
  t: number;
  top: string;
  horizon: string;
  hemiSky: string;
  hemiGround: string;
  hemi: number;
  /** Solens lysfarve og styrke (ved fuld højde). */
  sun: string;
  sunPower: number;
}

export const SKY_KEYS: readonly SkyKey[] = [
  { t: 0.0, top: "#04061a", horizon: "#0b1030", hemiSky: "#4a5aa0", hemiGround: "#161a2c", hemi: 0.75, sun: "#ff9a5a", sunPower: 0 },
  { t: 0.19, top: "#10173a", horizon: "#34325f", hemiSky: "#5a64a8", hemiGround: "#1d2030", hemi: 0.8, sun: "#ff9a5a", sunPower: 0 },
  { t: 0.25, top: "#3a5c9c", horizon: "#ff9a5a", hemiSky: "#ffcfa4", hemiGround: "#4a4032", hemi: 1.0, sun: "#ffb070", sunPower: 1.3 },
  { t: 0.32, top: "#5d9ae0", horizon: "#bfe0f5", hemiSky: "#dff0ff", hemiGround: "#5a6b3a", hemi: 1.2, sun: "#ffe2b0", sunPower: 1.9 },
  { t: 0.5, top: "#3f86d8", horizon: "#9cc7e8", hemiSky: "#cfe6ff", hemiGround: "#5a6b3a", hemi: 1.3, sun: "#fff1d6", sunPower: 2.4 },
  { t: 0.68, top: "#4a88d6", horizon: "#b8d4e8", hemiSky: "#d8e4f0", hemiGround: "#5a6638", hemi: 1.25, sun: "#ffe0a8", sunPower: 2.1 },
  { t: 0.75, top: "#364a9c", horizon: "#ff7a3a", hemiSky: "#ffb890", hemiGround: "#4a3a30", hemi: 1.0, sun: "#ff8a45", sunPower: 1.3 },
  { t: 0.82, top: "#191c4a", horizon: "#7a3a6a", hemiSky: "#7a64a0", hemiGround: "#252030", hemi: 0.85, sun: "#ff6a40", sunPower: 0 },
  { t: 0.92, top: "#04061a", horizon: "#0b1030", hemiSky: "#4a5aa0", hemiGround: "#161a2c", hemi: 0.75, sun: "#ff9a5a", sunPower: 0 },
  { t: 1.0, top: "#04061a", horizon: "#0b1030", hemiSky: "#4a5aa0", hemiGround: "#161a2c", hemi: 0.75, sun: "#ff9a5a", sunPower: 0 },
];

/** Resultatet for et tidspunkt. */
export interface SkyState {
  top: THREE.Color;
  horizon: THREE.Color;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemi: number;
  sunColor: THREE.Color;
  sunPower: number;
}

export const createSkyState = (): SkyState => ({
  top: new THREE.Color(),
  horizon: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
  hemi: 1,
  sunColor: new THREE.Color(),
  sunPower: 0,
});

const A = new THREE.Color();
const B = new THREE.Color();
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Blander farverne mellem de to nøgler, fasen ligger imellem. */
export function sampleSky(phase: number, out: SkyState): SkyState {
  let i = 0;
  while (i < SKY_KEYS.length - 2 && phase >= SKY_KEYS[i + 1]!.t) i++;
  const a = SKY_KEYS[i]!;
  const b = SKY_KEYS[i + 1]!;
  const k = smooth(Math.min(Math.max((phase - a.t) / (b.t - a.t), 0), 1));
  const mix = (target: THREE.Color, x: string, y: string) => target.copy(A.set(x)).lerp(B.set(y), k);
  mix(out.top, a.top, b.top);
  mix(out.horizon, a.horizon, b.horizon);
  mix(out.hemiSky, a.hemiSky, b.hemiSky);
  mix(out.hemiGround, a.hemiGround, b.hemiGround);
  mix(out.sunColor, a.sun, b.sun);
  out.hemi = a.hemi + (b.hemi - a.hemi) * k;
  out.sunPower = a.sunPower + (b.sunPower - a.sunPower) * k;
  return out;
}

/** Radial glød som tekstur til sol, måne og fakkelskær. */
export function glowTexture(inner: string, outer: string, size = 128, core = 0.3): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, inner);
  grad.addColorStop(core, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function moonTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const halo = g.createRadialGradient(size / 2, size / 2, size * 0.18, size / 2, size / 2, size / 2);
  halo.addColorStop(0, "rgba(190,205,255,0.55)");
  halo.addColorStop(1, "rgba(190,205,255,0)");
  g.fillStyle = halo;
  g.fillRect(0, 0, size, size);
  g.fillStyle = "#e8eeff";
  g.beginPath();
  g.arc(size / 2, size / 2, size * 0.17, 0, Math.PI * 2);
  g.fill();
  // Kratere.
  g.fillStyle = "rgba(150,165,205,0.55)";
  for (const [x, y, r] of [[-0.05, -0.04, 0.045], [0.06, 0.03, 0.035], [-0.02, 0.07, 0.03], [0.05, -0.08, 0.022]] as const) {
    g.beginPath();
    g.arc(size / 2 + x * size, size / 2 + y * size, r * size, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const DOME_RADIUS = 400;

/** Himmelkuppel, stjerner, sol og måne; følger kameraet. */
export class Sky {
  readonly group = new THREE.Group();
  private readonly domeMat: THREE.ShaderMaterial;
  private readonly stars: THREE.Points;
  private readonly starMat: THREE.PointsMaterial;
  private readonly sun: THREE.Sprite;
  private readonly moon: THREE.Sprite;
  private readonly sunDir = new THREE.Vector3();

  constructor() {
    this.domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunGlow: { value: new THREE.Color() },
        glow: { value: 0 },
        moonDir: { value: new THREE.Vector3(0, -1, 0) },
        moonGlow: { value: 0 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunGlow;
        uniform float glow; uniform vec3 moonDir; uniform float moonGlow;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          float up = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizon, top, pow(up, 0.5));
          // Under horisonten: mørkere mod bunden, så terrænets kant ikke lyser.
          col = mix(col, horizon * 0.55, clamp(-d.y * 4.0, 0.0, 1.0));
          float s = max(dot(d, normalize(sunDir)), 0.0);
          // Bred glød ved horisonten mod solen, og en skarpere nær skiven.
          float lowBand = exp(-abs(d.y) * 5.0);
          col += sunGlow * glow * (pow(s, 5.0) * 0.55 * (0.35 + lowBand) + pow(s, 80.0) * 0.9);
          float m = max(dot(d, normalize(moonDir)), 0.0);
          col += vec3(0.35, 0.42, 0.7) * moonGlow * (pow(m, 40.0) * 0.35);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(DOME_RADIUS, 32, 16), this.domeMat);
    dome.renderOrder = -4;
    dome.frustumCulled = false;

    // Stjerner: tilfældige punkter, forskellig lysstyrke.
    const count = 700;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    for (let i = 0; i < count; i++) {
      const u = rnd() * 2 - 1;
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const R = DOME_RADIUS - 12;
      pos.set([Math.cos(a) * r * R, u * R, Math.sin(a) * r * R], i * 3);
      const b = 0.35 + rnd() * 0.65;
      const tint = rnd();
      col.set([b * (0.85 + tint * 0.15), b * 0.92, b * (1 - tint * 0.2)], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    this.starMat = new THREE.PointsMaterial({
      size: 2.2,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(geo, this.starMat);
    this.stars.renderOrder = -3;
    this.stars.frustumCulled = false;

    const sunTex = glowTexture("rgba(255,244,214,1)", "rgba(255,190,110,0)", 128, 0.22);
    this.sun = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: sunTex, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.AdditiveBlending }),
    );
    this.sun.scale.setScalar(120);
    this.sun.renderOrder = -2;
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTexture(), transparent: true, depthWrite: false, fog: false, toneMapped: false }));
    this.moon.scale.setScalar(70);
    this.moon.renderOrder = -2;
    // Sol og måne er i skærmfarver (toneMapped: false) og lægges oven på en eventuel malet stil.
    this.sun.layers.set(OVERLAY_LAYER);
    this.moon.layers.set(OVERLAY_LAYER);

    this.group.add(dome, this.stars, this.sun, this.moon);
  }

  /** Sætter himlen for fasen; `state` er farverne fra sampleSky, `night` 0–1, `overcast` dæmper sol, måne og stjerner. */
  update(phase: number, camera: THREE.Camera, state: SkyState, night: number, overcast = 0) {
    this.group.position.copy(camera.position);
    const d = sunDirection(phase);
    this.sunDir.set(d.x, d.y, d.z).normalize();
    const elev = sunElevation(phase);

    const u = this.domeMat.uniforms as Record<string, { value: any }>;
    u.top!.value.copy(state.top);
    u.horizon!.value.copy(state.horizon);
    u.sunDir!.value.copy(this.sunDir);
    u.sunGlow!.value.copy(state.sunColor);
    // Gløden er stærkest, når solen står lavt.
    u.glow!.value = Math.max(0, 1 - Math.abs(elev) * 2.2) * (1 - overcast * 0.6) + Math.max(0, elev) * 0.15;
    u.moonDir!.value.copy(this.sunDir).negate();
    u.moonGlow!.value = Math.max(0, -elev) * (1 - overcast);

    this.sun.position.copy(this.sunDir).multiplyScalar(DOME_RADIUS - 20);
    this.moon.position.copy(this.sunDir).multiplyScalar(-(DOME_RADIUS - 20));
    const sunVis = Math.min(Math.max((elev + 0.12) / 0.2, 0), 1) * (1 - overcast * 0.7);
    const moonVis = Math.min(Math.max((-elev + 0.1) / 0.25, 0), 1) * (1 - overcast * 0.8);
    this.sun.material.opacity = sunVis;
    this.sun.material.color.copy(state.sunColor).lerp(A.set("#ffffff"), 0.4);
    // Solen er større og rødere nær horisonten.
    this.sun.scale.setScalar(120 * (1 + Math.max(0, 0.35 - Math.abs(elev)) * 1.2));
    this.sun.visible = sunVis > 0.01;
    this.moon.material.opacity = moonVis;
    this.moon.visible = moonVis > 0.01;

    // Stjernerne drejer langsomt med natten.
    this.stars.rotation.set(0.6, 0, phase * Math.PI * 2);
    this.starMat.opacity = Math.max(0, night - 0.35) / 0.65 * (1 - overcast);
    this.stars.visible = this.starMat.opacity > 0.01;
  }

  setVisible(v: boolean) {
    this.group.visible = v;
  }
}

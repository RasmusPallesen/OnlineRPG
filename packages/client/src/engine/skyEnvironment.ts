import * as THREE from "three";
import type { ZoneDef } from "@onlinerpg/shared";
import { CLOUD_GLSL, DOME_GLSL, SUN_GLSL, type Sky, type SkyState } from "./sky";

/**
 * Miljølyset fra spillets egen himmel (kun den realistiske stil). Himlen, der tegnes,
 * bliver også lagt i et lille terningkort, som three filtrerer til omgivende lys og
 * genskin (PMREM). Så følger lyset på sten, træer og jord tidspunktet, solens side og
 * vejret i stedet for ét fast billede af en dagshimmel.
 *
 * Kortet bestemmer kun farve og retning. Dets styrke holdes fast ({@link SKY_LIGHT}),
 * og døgnets og vejrets lysstyrke ligger som før i scene.environmentIntensity. Derfor
 * bliver nætterne ikke mørkere, og et nyt kort kan ikke ses som et ryk i lysstyrken.
 */

/**
 * Lyset, en vandret flade får fra kortet. Den faste HDRI-himmel gav 1,53, men der var solen med;
 * den har spillet i forvejen som retningslys. Med 1,1 får lodrette flader det samme lys som før.
 */
export const SKY_LIGHT = 1.1;
/** Hvor meget af himlens farve lyset beholder. Den tegnede himmel er mere mættet end rigtigt himmellys. */
export const SKY_TINT = 0.34;
const GLOW = 0.6;
const CUBE = 128;
/** Sekunder mellem nye kort (et døgn varer 20 minutter, og vejret er ca. 20 sekunder om at skifte). */
const INTERVAL_S = 1.5;

/** Hvor meget af lyset jorden kaster op igen. */
export const GROUND_BOUNCE: Partial<Record<ZoneDef["look"], number>> = { outdoor: 0.16, valley: 0.15, raven: 0.12, ash: 0.18, frost: 0.4 };

const lum = (c: THREE.Color) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

/**
 * Faktoren, der giver kortet omtrent styrken {@link SKY_LIGHT} (målt: 0,7 til 1,5 i alle vejrtyper). Kuplens farve er mix(horizon, top, sqrt(y));
 * vægtet med cosinus over halvkuglen giver det 0,2 horisont og 0,8 top. Dertil kommer gløden om
 * sol og måne og skyerne, som først dækker for alvor, når `cover` er højt.
 */
export function skyGain(state: Pick<SkyState, "top" | "horizon" | "sunColor">, glow: number, moonGlow: number, lit: THREE.Color, shade: THREE.Color, cover: number, dark: number): number {
  const dome = 0.2 * lum(state.horizon) + 0.8 * lum(state.top) + 0.25 * GLOW * glow * lum(state.sunColor) + 0.007 * moonGlow;
  // I uvejr er næsten kun skyernes mørke underside at se.
  const edge = 0.6 * (1 - 0.7 * dark ** 4);
  const clouds = edge * lum(lit) + (1 - edge) * lum(shade);
  const low = dome + (clouds - dome) * cover * cover;
  // De tynde, høje slør er hvidlige også om natten og fylder derfor meget dér.
  const veil = 0.05 * Math.min(1, cover / 0.3) * (1 - cover * cover);
  return SKY_LIGHT / Math.max(1e-4, low + (lum(lit) - low) * veil);
}

export class SkyEnvironment {
  private readonly pmrem: THREE.PMREMGenerator;
  private readonly scene = new THREE.Scene();
  private readonly cube = new THREE.WebGLCubeRenderTarget(CUBE, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private readonly cubeCamera = new THREE.CubeCamera(0.1, 10, this.cube);
  private readonly uniforms: Record<string, THREE.IUniform>;
  private target: THREE.WebGLCubeRenderTarget | null = null;
  private wait = 0;
  /** Himlen er tegnet i terningkortet, men endnu ikke filtreret. */
  private drawn = false;
  /** Tallene bag det sidste kort; uden ændringer laves der ikke et nyt. */
  private last: number[] = [];

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    sky: Sky,
  ) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.uniforms = {
      ...sky.uniforms,
      // Lynet lyser gennem environmentIntensity og må ikke brænde sig fast i kortet.
      flash: { value: 0 },
      glow: { value: 0 },
      gain: { value: 1 },
      ground: { value: new THREE.Color() },
    };
    const material = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthTest: false,
      depthWrite: false,
      uniforms: this.uniforms,
      vertexShader: "varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        ${SUN_GLSL}
        ${DOME_GLSL}
        ${CLOUD_GLSL}
        uniform float gain; uniform vec3 ground;
        varying vec3 vDir;
        void main() {
          vec3 d = normalize(vDir);
          vec3 up = normalize(vec3(d.x, max(d.y, 0.001), d.z));
          vec3 col = domeColor(up);
          vec4 cloud = cloudColor(up);
          // De tynde slør på en skyfri himmel er langt lysere end nattehimlen og ville styre hele lyset.
          col = mix(col, cloud.rgb, cloud.a * smoothstep(0.0, 0.3, cover));
          col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, ${SKY_TINT.toFixed(2)}) * gain;
          gl_FragColor = vec4(mix(ground, col, smoothstep(-0.08, 0.04, d.y)), 1.0);
        }`,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 32, 16), material));
  }

  /**
   * Kaldes hver frame, efter himlen er sat. Himlen tegnes i én frame og filtreres i den
   * næste, så arbejdet ikke samles. `now`: lav kortet færdigt med det samme (zoneskift).
   */
  update(dt: number, look: ZoneDef["look"], state: SkyState, glow: number, now = false): THREE.Texture {
    this.wait -= dt;
    if (now || !this.target) {
      this.prepare(look, state, glow);
      this.draw();
      this.filter();
    } else if (this.drawn) this.filter();
    else if (this.wait <= 0) {
      this.wait = INTERVAL_S;
      if (this.prepare(look, state, glow)) this.draw();
    }
    return this.target!.texture;
  }

  /** Sætter tallene til næste kort. Returnerer, om de har ændret sig. */
  private prepare(look: ZoneDef["look"], state: SkyState, glow: number): boolean {
    const u = this.uniforms;
    const cover = Math.min(1, u.cover!.value as number);
    u.glow!.value = glow * GLOW;
    u.gain!.value = skyGain(state, glow, u.moonGlow!.value, u.lit!.value, u.shade!.value, cover, u.dark!.value);
    const ground = (u.ground!.value as THREE.Color).copy(state.hemiGround);
    ground.multiplyScalar(((GROUND_BOUNCE[look] ?? 0.16) * SKY_LIGHT) / Math.max(1e-4, lum(ground)));
    const { top, horizon, sunColor } = state;
    const sun = u.sunDir!.value as THREE.Vector3;
    const values = [top, horizon, sunColor, ground].flatMap((c) => c.toArray() as number[]);
    values.push(...sun.toArray(), glow, cover, u.dark!.value as number, cover > 0.02 ? (u.time!.value as number) : 0);
    const changed = values.length !== this.last.length || values.some((v, i) => Math.abs(v - this.last[i]!) > 0.001 + Math.abs(this.last[i]!) * 0.005);
    if (changed) this.last = values;
    return changed;
  }

  private draw() {
    this.cubeCamera.update(this.renderer, this.scene);
    this.drawn = true;
  }

  private filter() {
    this.target = this.pmrem.fromCubemap(this.cube.texture, this.target);
    this.drawn = false;
  }
}

import * as THREE from "three";
import { OVERLAY_LAYER } from "./paintStyles";

/**
 * En levende fakkelflamme til den realistiske stil: tre lag flammebilleder
 * (rødlig yderkant, orange midte, næsten hvid kerne), der hver flimrer og
 * svajer i sin egen takt, og små gløder, der stiger op og slukker. Foden af
 * flammen er i origo; den vokser opad (y). Alt lægges additivt og uden
 * tonemapping, så flammen lyser i mørket.
 *
 * Alt ligger i OVERLAY_LAYER: ambient occlusion (GTAO) ville ellers se
 * billedernes firkanter som massive flader og tegne et mørkt rektangel om
 * flammen.
 */
/** Flammens farver (yderkant, midte, kerne) og lysets farve. Udeladt = almindelig ild. */
export interface FlamePalette {
  outer?: string;
  mid?: string;
  core?: string;
  light: string;
}

export interface Flame {
  object: THREE.Object3D;
  update(time: number): void;
}

const EMBERS = 7;

let flameTexture: THREE.CanvasTexture | null = null;
/** En dråbeformet flamme: bred, blød bund og en spids top. */
function texture(): THREE.CanvasTexture {
  if (flameTexture) return flameTexture;
  const w = 64;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    // v = 0 forneden, 1 foroven.
    const v = 1 - (y + 0.5) / h;
    // Flammens halve bredde: rund bund, der smalner ind mod en spids.
    const half = 0.5 * Math.sin(Math.PI * Math.min(1, (v + 0.08) / 1.08) ** 0.7) * (1 - v) ** 0.6 + 0.02;
    for (let x = 0; x < w; x++) {
      const u = Math.abs((x + 0.5) / w - 0.5);
      const edge = Math.max(0, 1 - u / Math.max(half, 1e-3));
      const a = Math.min(1, edge ** 1.6 * Math.min(1, v * 6) * (1 - v) ** 0.35 * 1.3);
      const i = (y * w + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  flameTexture = new THREE.CanvasTexture(canvas);
  flameTexture.colorSpace = THREE.SRGBColorSpace;
  return flameTexture;
}

const layerMaterials = new Map<string, THREE.SpriteMaterial>();
function layerMaterial(color: string): THREE.SpriteMaterial {
  let m = layerMaterials.get(color);
  if (!m) {
    m = new THREE.SpriteMaterial({
      map: texture(),
      color,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    layerMaterials.set(color, m);
  }
  return m;
}

let emberMaterial: THREE.PointsMaterial | null = null;

/** Lagene: farve, bredde, højde og hvor meget de flimrer. */
const LAYERS = [
  { color: "#c2380e", w: 0.3, h: 0.62, flicker: 0.16, sway: 0.05 },
  { color: "#ff8a1e", w: 0.22, h: 0.48, flicker: 0.12, sway: 0.035 },
  { color: "#ffe6a0", w: 0.11, h: 0.24, flicker: 0.08, sway: 0.015 },
] as const;

export function createRealisticFlame(phase: number, size = 1, palette?: FlamePalette): Flame {
  const object = new THREE.Group();
  object.scale.setScalar(size);
  const tint = [palette?.outer, palette?.mid, palette?.core];
  const sprites = LAYERS.map((l, i) => {
    const s = new THREE.Sprite(layerMaterial(tint[i] ?? l.color));
    s.center.set(0.5, 0.04);
    s.scale.set(l.w, l.h, 1);
    object.add(s);
    return s;
  });

  // Gløder: punkter, der stiger op, driver lidt og bliver mørke (usynlige, når de lægges additivt).
  const positions = new Float32Array(EMBERS * 3);
  const colors = new Float32Array(EMBERS * 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  emberMaterial ??= new THREE.PointsMaterial({
    size: 0.035,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
  });
  const embers = new THREE.Points(geometry, emberMaterial);
  // Punkterne flytter sig hele tiden; deres afgrænsning skal ikke regnes ud hver gang.
  embers.frustumCulled = false;
  object.add(embers);
  object.traverse((o) => o.layers.set(OVERLAY_LAYER));
  const seeds = Array.from({ length: EMBERS }, (_, i) => ({ offset: i / EMBERS + phase * 0.13, speed: 0.55 + ((i * 7919) % 13) / 30, dir: i * 2.4 }));

  return {
    object,
    update(time) {
      LAYERS.forEach((l, i) => {
        const t = time * (9 + i * 3.7) + phase * (1 + i);
        const k = 1 + l.flicker * Math.sin(t) + l.flicker * 0.6 * Math.sin(t * 2.3 + 1.1);
        const s = sprites[i]!;
        s.scale.set(l.w * (1 / Math.sqrt(k)), l.h * k, 1);
        s.position.x = l.sway * Math.sin(time * 5.1 + phase + i);
        s.position.z = l.sway * Math.cos(time * 4.3 + phase * 1.7 + i);
      });
      seeds.forEach((e, i) => {
        const life = (time * e.speed * 0.8 + e.offset) % 1;
        positions[i * 3] = Math.sin(e.dir + life * 5) * 0.06 * (0.3 + life);
        positions[i * 3 + 1] = 0.15 + life * 0.85;
        positions[i * 3 + 2] = Math.cos(e.dir * 1.3 + life * 4) * 0.06 * (0.3 + life);
        const glow = (1 - life) ** 1.5;
        colors[i * 3] = 1 * glow;
        colors[i * 3 + 1] = 0.55 * glow;
        colors[i * 3 + 2] = 0.15 * glow;
      });
      geometry.attributes.position!.needsUpdate = true;
      geometry.attributes.color!.needsUpdate = true;
    },
  };
}

import * as THREE from "three";
import type { CharacterModel } from "@onlinerpg/shared";
import { addGlow } from "./heldTorch";
import { OVERLAY_LAYER } from "./paintStyles";

/** Lyset er roligere end en fakkels. Det kommer højt oppefra og skal nå bredt ud på jorden. */
const RANGE = 32;
const POWER = 24;
/** Magikerens kugle er kølig og arkan, præstens varm og gylden. */
const COLORS = { mage: { core: "#eef4ff", halo: "#5f8dff", light: "#a9c4ff" }, priest: { core: "#fffbe8", halo: "#ffc65a", light: "#ffe0a0" } } as const;

let halo: THREE.CanvasTexture | null = null;
function haloTexture(): THREE.CanvasTexture {
  if (halo) return halo;
  const S = 128;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const g = canvas.getContext("2d")!;
  const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.16, "rgba(255,255,255,0.85)");
  grad.addColorStop(0.32, "rgba(255,255,255,0.28)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, S, S);
  halo = new THREE.CanvasTexture(canvas);
  halo.colorSpace = THREE.SRGBColorSpace;
  return halo;
}

const materials = new Map<string, THREE.SpriteMaterial>();
function material(color: string): THREE.SpriteMaterial {
  let m = materials.get(color);
  if (!m) materials.set(color, (m = new THREE.SpriteMaterial({ map: haloTexture(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
  return m;
}

/** Den lysende kugle over hovedet (6.158): svæver i små ryk, og tre gnister kredser om den. Tag den ud af scenen for at slukke. */
export function createLightOrb(model: CharacterModel, height: number): THREE.Object3D {
  const colors = COLORS[model === "priest" ? "priest" : "mage"];
  const orb = new THREE.Group();
  const sprite = (color: string, size: number) => {
    const s = new THREE.Sprite(material(color));
    s.scale.setScalar(size);
    s.layers.set(OVERLAY_LAYER);
    orb.add(s);
    return s;
  };
  const outer = sprite(colors.halo, 0.95);
  sprite(colors.core, 0.34);
  const sparks = [0, 1, 2].map(() => sprite(colors.core, 0.07));
  const phase = Math.random() * 6;
  orb.position.y = height;
  addGlow(orb, {
    color: colors.light,
    range: RANGE,
    power: () => POWER,
    flicker: 0.25,
    update(time) {
      const t = time + phase;
      orb.position.set(Math.sin(t * 0.7) * 0.06, height + Math.sin(t * 1.6) * 0.05, Math.cos(t * 0.9) * 0.06);
      outer.scale.setScalar(0.95 + 0.07 * Math.sin(t * 2.3));
      sparks.forEach((s, i) => {
        const a = t * (1.6 + i * 0.35) + i * 2.1;
        s.position.set(Math.cos(a) * 0.2, Math.sin(a * 0.8 + i) * 0.1, Math.sin(a) * 0.2);
      });
    },
  });
  return orb;
}

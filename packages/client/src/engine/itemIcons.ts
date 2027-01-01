import * as THREE from "three";
import { ITEMS, isSetModel, type ItemDef, type ItemSlot } from "@onlinerpg/shared";
import { instantiateItem } from "./assets";
import { withoutLand } from "./landShadow";

/**
 * Ikoner til tasken. Genstande med en 3D-model tegnes ud fra modellen i en
 * lille, separat renderer (én gang pr. genstand); resten får en enkel tegning.
 */

const SIZE = 128;
/** Ikonet, hvor en ting vises stort (valget efter en boss). */
export const LARGE_ICON = 384;
/** Modeller, der kun findes i den realistiske stil. */
const KUN_REALISTISK = new Set(["torch"]);
const cache = new Map<string, Promise<string>>();
let renderer: THREE.WebGLRenderer | null = null;
let queue: Promise<unknown> = Promise.resolve();

export function itemIcon(id: string, size = SIZE): Promise<string> {
  const key = `${id}@${size}`;
  let p = cache.get(key);
  if (!p) {
    const def = ITEMS[id];
    p = def ? createIcon(def, size) : Promise.resolve(svgIcon("chest"));
    cache.set(key, p);
  }
  return p;
}

async function createIcon(def: ItemDef, size: number): Promise<string> {
  const visual = def.visual;
  if (!visual || "tint" in visual) {
    const kind = def.icon ?? (def.slot ? SLOT_ICON[def.slot] : undefined) ?? "chest";
    return svgIcon(kind, visual && "tint" in visual ? visual.tint : undefined);
  }
  try {
    // Uden KayKit-fil (faklen og sættene til niveau 16-30) tegnes ikonet ud fra Blender-modellen.
    const obj = await instantiateItem(visual.model, KUN_REALISTISK.has(visual.model) || isSetModel(visual.model));
    // Ét ikon ad gangen, da de deler renderer.
    const result = queue.then(() => render(obj, size));
    queue = result.catch(() => {});
    return await result;
  } catch (err) {
    console.warn("Kunne ikke tegne ikon for", def.id, err);
    return svgIcon("chest");
  }
}

function render(obj: THREE.Object3D, pixels: number): string {
  renderer ??= new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(pixels, pixels, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x404050, 2.2));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 3, 4);
  scene.add(sun);

  obj.position.set(0, 0, 0);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);
  obj.traverse((o) => (o.visible = true));
  const pivot = new THREE.Group();
  pivot.add(obj);
  // Lange ting (våben) vises på skrå, som på et klassisk ikon.
  const size = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  if (size.y > size.x * 1.6 && size.y > size.z * 1.6) pivot.rotation.set(0.25, 0.5, -Math.PI / 4);
  else pivot.rotation.set(0.25, -0.6, 0);
  scene.add(pivot);

  // Kameraet rykkes så tæt på, at genstanden lige fylder billedet.
  // Præcis (ud fra hjørnepunkterne), ellers bliver drejede ting for små.
  const box = new THREE.Box3().setFromObject(pivot, true);
  const center = box.getCenter(new THREE.Vector3());
  const extent = box.getSize(new THREE.Vector3());
  const halfFov = THREE.MathUtils.degToRad(15);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 100);
  const dist = (Math.max(extent.x, extent.y) / 2 / Math.tan(halfFov)) * 1.12 + extent.z / 2;
  camera.position.set(center.x, center.y, center.z + dist);
  camera.lookAt(center);

  const r = renderer;
  withoutLand(() => r.render(scene, camera));
  return renderer.domElement.toDataURL("image/png");
}

/** Ikonet for udstyr uden 3D-model, efter pladsen (farven følger genstandens `tint`). */
const SLOT_ICON: Partial<Record<ItemSlot, SvgIcon>> = {
  legs: "legs",
  face: "mask",
  neck: "amulet",
  ear: "earring",
  finger: "ring",
  shoulders: "shoulders",
  back: "cloak",
  arms: "bracers",
  hands: "gloves",
  waist: "belt",
  feet: "boots",
};

const SVG: Record<SvgIcon | "head", string> = {
  potion: `<path d="M26 10h12v6l-1 2v8c8 3 13 9 13 17 0 10-8 17-18 17s-18-7-18-17c0-8 5-14 13-17v-8l-1-2z" fill="#7a3a30" stroke="#1a0e0a" stroke-width="3"/><path d="M17 42c0-2 30-2 30 0 0 9-7 14-15 14s-15-5-15-14z" fill="#e0443a"/><rect x="25" y="6" width="14" height="7" rx="2" fill="#a77a4a" stroke="#1a0e0a" stroke-width="2"/><circle cx="24" cy="44" r="3" fill="#ffb0a0"/>`,
  potion_large: `<path d="M24 8h16v7l-1 2v7c9 3 15 10 15 19 0 11-9 19-22 19S10 54 10 43c0-9 6-16 15-19v-7l-1-2z" fill="#6a3a5a" stroke="#1a0e0a" stroke-width="3"/><path d="M13 40c0-2 38-2 38 0 0 11-9 18-19 18s-19-7-19-18z" fill="#ff3a5a"/><rect x="23" y="4" width="18" height="7" rx="2" fill="#c8a060" stroke="#1a0e0a" stroke-width="2"/><circle cx="22" cy="43" r="3.5" fill="#ffc0d0"/>`,
  bone: `<g transform="rotate(-40 32 32)"><rect x="14" y="27" width="36" height="10" rx="4" fill="#ece3c8" stroke="#3a3020" stroke-width="3"/><circle cx="14" cy="26" r="7" fill="#ece3c8" stroke="#3a3020" stroke-width="3"/><circle cx="14" cy="38" r="7" fill="#ece3c8" stroke="#3a3020" stroke-width="3"/><circle cx="50" cy="26" r="7" fill="#ece3c8" stroke="#3a3020" stroke-width="3"/><circle cx="50" cy="38" r="7" fill="#ece3c8" stroke="#3a3020" stroke-width="3"/><rect x="14" y="29" width="36" height="6" fill="#ece3c8"/></g>`,
  crystal: `<path d="M32 4l14 18-14 38-14-38z" fill="#8a4fe0" stroke="#1e0f38" stroke-width="3"/><path d="M32 4l-6 18h12z" fill="#c9a3ff"/><path d="M18 22h28" stroke="#1e0f38" stroke-width="2"/><path d="M32 22v38" stroke="#5a2fa0" stroke-width="2"/>`,
  bag: `<path d="M20 22c0-8 5-14 12-14s12 6 12 14" fill="none" stroke="#3a2412" stroke-width="4"/><path d="M14 26c0-4 4-6 18-6s18 2 18 6l4 28c0 4-4 6-22 6s-22-2-22-6z" fill="#9a6a3a" stroke="#3a2412" stroke-width="3"/><path d="M18 36h28" stroke="#3a2412" stroke-width="3"/><rect x="26" y="34" width="12" height="9" rx="2" fill="#d9b24a" stroke="#3a2412" stroke-width="2"/>`,
  dish: `<path d="M8 30h48c0 14-9 24-24 24S8 44 8 30z" fill="#7a5230" stroke="#1a0e06" stroke-width="3" stroke-linejoin="round"/><ellipse cx="32" cy="30" rx="24" ry="7" fill="#c98f4a" stroke="#1a0e06" stroke-width="3"/><circle cx="25" cy="29" r="3" fill="#7d9a4a"/><circle cx="37" cy="31" r="3.4" fill="#a8482c"/><path d="M24 20q-4-5 0-9t0-7M38 20q-4-5 0-9t0-7" stroke="#e8e0d0" stroke-width="2.4" fill="none" opacity="0.7"/>`,
  rag: `<path d="M14 18c6-6 30-8 38-2 3 8-1 14 2 22-6 8-30 10-40 4-3-8 3-14 0-24z" fill="#3a2a1c" stroke="#120a04" stroke-width="3" stroke-linejoin="round"/><path d="M18 26c8 3 20 2 30-2M17 38c10 3 22 2 33-3" stroke="#6a4a2a" stroke-width="3" fill="none"/><path d="M40 16c2 4 1 8 4 10" stroke="#120a04" stroke-width="2" fill="none"/>`,
  wood: `<g stroke="#1a0e06" stroke-width="3" stroke-linejoin="round"><path d="M10 40l30-8 4 10-30 9z" fill="#6a4526"/><path d="M20 28l32 6-2 10-32-6z" fill="#7d5430"/><path d="M14 22l32-6 3 10-32 7z" fill="#8f6238"/><ellipse cx="47" cy="21" rx="4" ry="5.5" fill="#e0b98a"/><ellipse cx="51" cy="39" rx="3.5" ry="5.5" fill="#d6ab78"/><ellipse cx="12" cy="45.5" rx="3.5" ry="5.5" fill="#d6ab78"/></g>`,
  key: `<circle cx="22" cy="22" r="12" fill="#d9b24a" stroke="#3a2a0a" stroke-width="3"/><circle cx="22" cy="22" r="5" fill="#3a2a0a"/><path d="M30 30l22 22" stroke="#3a2a0a" stroke-width="10" stroke-linecap="round"/><path d="M30 30l22 22" stroke="#d9b24a" stroke-width="5" stroke-linecap="round"/><path d="M44 44l6-6M50 50l6-6" stroke="#3a2a0a" stroke-width="5" stroke-linecap="round"/>`,
  chest: `<path d="M22 8l10 6 10-6 14 8-4 14-6-2v28H18V28l-6 2-4-14z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M22 8l10 6 10-6" fill="none" stroke="#c8a070" stroke-width="3"/><path d="M18 40h28" stroke="#5a4428" stroke-width="3"/>`,
  legs: `<path d="M16 8h32l4 50H38l-6-30-6 30H12z" fill="#6a5a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M16 15h32" stroke="#3a2e1e" stroke-width="4"/>`,
  // Grundfarven #8a6a44 skiftes ud med genstandens farve (se svgIcon).
  ring: `<circle cx="32" cy="38" r="16" fill="none" stroke="#1e140a" stroke-width="10"/><circle cx="32" cy="38" r="16" fill="none" stroke="#8a6a44" stroke-width="5"/><path d="M24 14l8-8 8 8-8 9z" fill="#4ac0e0" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/>`,
  earring: `<circle cx="32" cy="12" r="6" fill="none" stroke="#1e140a" stroke-width="6"/><circle cx="32" cy="12" r="6" fill="none" stroke="#8a6a44" stroke-width="3"/><path d="M32 18v8" stroke="#1e140a" stroke-width="5"/><path d="M32 18v8" stroke="#8a6a44" stroke-width="2"/><path d="M32 26l12 16-12 18-12-18z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M32 32l6 10-6 10-6-10z" fill="#e0443a"/>`,
  amulet: `<path d="M12 8c0 20 8 28 20 28s20-8 20-28" fill="none" stroke="#1e140a" stroke-width="6"/><path d="M12 8c0 20 8 28 20 28s20-8 20-28" fill="none" stroke="#8a6a44" stroke-width="3"/><circle cx="32" cy="46" r="13" fill="#8a6a44" stroke="#1e140a" stroke-width="3"/><circle cx="32" cy="46" r="6" fill="#4ac0e0" stroke="#1e140a" stroke-width="2"/>`,
  mask: `<path d="M8 20c8-6 40-6 48 0 0 18-10 34-24 34S8 38 8 20z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M16 28c4-3 9-3 12 1-3 4-9 4-12-1zM48 28c-4-3-9-3-12 1 3 4 9 4 12-1z" fill="#1e140a"/><path d="M32 30v12" stroke="#1e140a" stroke-width="2"/>`,
  shoulders: `<path d="M4 34c0-14 8-22 20-22l4 10-4 22H8z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M60 34c0-14-8-22-20-22l-4 10 4 22h16z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M8 30h14M42 30h14" stroke="#1e140a" stroke-width="2"/>`,
  cloak: `<path d="M24 6h16l4 6c8 12 12 30 12 46H8c0-16 4-34 12-46z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M26 14l-6 42M38 14l6 42" stroke="#1e140a" stroke-width="2" opacity="0.5"/><circle cx="32" cy="10" r="4" fill="#d9b24a" stroke="#1e140a" stroke-width="2"/>`,
  bracers: `<path d="M8 20l20-6 4 14-20 6z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M32 36l20-6 4 14-20 6z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M14 22l3 10M22 19l3 10M38 38l3 10M46 35l3 10" stroke="#1e140a" stroke-width="2"/>`,
  gloves: `<rect x="19" y="8" width="7" height="24" rx="3.5" fill="#8a6a44" stroke="#1e140a" stroke-width="2.5"/><rect x="27" y="5" width="7" height="27" rx="3.5" fill="#8a6a44" stroke="#1e140a" stroke-width="2.5"/><rect x="35" y="7" width="7" height="25" rx="3.5" fill="#8a6a44" stroke="#1e140a" stroke-width="2.5"/><rect x="43" y="12" width="6" height="20" rx="3" fill="#8a6a44" stroke="#1e140a" stroke-width="2.5"/><path d="M8 30c2-4 7-4 10 0l2 2h29v14l-6 12H20z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M20 48h26" stroke="#1e140a" stroke-width="3"/>`,
  belt: `<path d="M4 26h56v12H4z" fill="#8a6a44" stroke="#1e140a" stroke-width="3"/><rect x="22" y="20" width="20" height="24" rx="3" fill="none" stroke="#d9b24a" stroke-width="5"/><rect x="22" y="20" width="20" height="24" rx="3" fill="none" stroke="#1e140a" stroke-width="1.5"/><path d="M32 26v12" stroke="#d9b24a" stroke-width="3"/>`,
  boots: `<path d="M14 6h18v32l20 8c6 2 8 6 8 12H14z" fill="#8a6a44" stroke="#1e140a" stroke-width="3" stroke-linejoin="round"/><path d="M14 50h46" stroke="#1e140a" stroke-width="3"/><path d="M14 14h18" stroke="#1e140a" stroke-width="3"/>`,
  head: `<path d="M10 40c0-16 10-28 22-28s22 12 22 28z" fill="#8a6a44" stroke="#1e140a" stroke-width="3"/><path d="M6 40h52v8H6z" fill="#6a5034" stroke="#1e140a" stroke-width="3"/><path d="M22 18c4 4 4 16 0 22" stroke="#5a4428" stroke-width="2" fill="none"/>`,
};

type SvgIcon =
  | NonNullable<ItemDef["icon"]>
  | "chest"
  | "legs"
  | "ring"
  | "earring"
  | "amulet"
  | "mask"
  | "shoulders"
  | "cloak"
  | "bracers"
  | "gloves"
  | "belt"
  | "boots";

function svgIcon(kind: SvgIcon, tint?: string): string {
  // Rustningens grundfarve kan skiftes, så fx ringbrynje og vest ser forskellige ud.
  const body = tint ? SVG[kind].replace(/#8a6a44|#6a5a44/g, tint) : SVG[kind];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

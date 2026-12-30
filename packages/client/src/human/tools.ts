/**
 * Hverdagens redskaber til byens folk (6.140), bygget af få simple former. Grebet er i origo, skaftet går langs +Y
 * mod redskabets hoved, og æggen vender mod +X, som våbnene i models/realistic/items.
 */
import * as THREE from "three";

export type Tool = "axe" | "broom" | "rake" | "scythe" | "hoe" | "hammer" | "pickaxe" | "rod" | "mug" | "bucket" | "basket" | "lute" | "sack" | "pack";
/** Redskaber, der hænger lodret i hånden, uanset hvordan den drejer. */
export const HANGING: ReadonlySet<Tool> = new Set<Tool>(["bucket", "basket"]);
/** Ting, der bæres på kroppen i stedet for i hånden: plads i forhold til figurens midte (m, foran = +z) og drejning. */
export const WORN: Partial<Record<Tool, { at: [number, number, number]; turn: [number, number, number] }>> = {
  sack: { at: [-0.12, 1.42, -0.24], turn: [0.5, 0, 0.25] },
  pack: { at: [0, 1.2, -0.27], turn: [0, 0, 0] },
  lute: { at: [0.02, 1.08, 0.2], turn: [0.1, 0, -1.15] },
};

const paint = (color: string, roughness = 0.9, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
let paints: Record<"wood" | "pale" | "iron" | "straw" | "linen" | "leather" | "dark", THREE.MeshStandardMaterial> | null = null;
const mats = () => (paints ??= { wood: paint("#6b4d30"), pale: paint("#a07a4a", 0.6), iron: paint("#6e7074", 0.45, 0.8), straw: paint("#b7994f"), linen: paint("#b3a078"), leather: paint("#5a3d27", 0.75), dark: paint("#2b2119") });

const made = new Map<Tool, THREE.Group>();

/** Skovøksen og hakken er spillets egne modeller (felling_axe og pickaxe); de hentes af CharacterView. */
export function makeTool(kind: Exclude<Tool, "axe" | "pickaxe">): THREE.Group {
  let model = made.get(kind);
  if (!model) made.set(kind, (model = build(kind)));
  return model.clone();
}

function build(kind: Exclude<Tool, "axe" | "pickaxe">): THREE.Group {
  const g = new THREE.Group();
  const m = mats();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, turn: [number, number, number] = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.rotation.set(...turn);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  const shaft = (from: number, to: number, r = 0.014, mat: THREE.Material = m.wood) => add(new THREE.CylinderGeometry(r * 0.9, r, to - from, 7), mat, 0, (from + to) / 2);
  switch (kind) {
    case "broom":
      shaft(-0.62, 1.05);
      add(new THREE.CylinderGeometry(0.13, 0.03, 0.42, 9), m.straw, 0, 1.24);
      add(new THREE.CylinderGeometry(0.045, 0.04, 0.06, 9), m.dark, 0, 1.08);
      break;
    case "rake":
      shaft(-0.62, 1.3);
      add(new THREE.BoxGeometry(0.03, 0.03, 0.56), m.wood, 0, 1.3);
      for (let i = 0; i < 9; i++) add(new THREE.CylinderGeometry(0.004, 0.008, 0.11, 4), m.pale, -0.05, 1.3, -0.25 + i * 0.0625, [0, 0, Math.PI / 2]);
      break;
    case "scythe": {
      shaft(-0.62, 1.22, 0.016);
      const blade = new THREE.Shape();
      blade.moveTo(0, 0.035).quadraticCurveTo(0.4, 0.07, 0.74, -0.13).quadraticCurveTo(0.4, 0.0, 0, -0.035);
      add(new THREE.ExtrudeGeometry(blade, { depth: 0.006, bevelEnabled: false, curveSegments: 10 }), m.iron, 0, 1.22, 0, [0, -Math.PI / 2, 0]);
      add(new THREE.CylinderGeometry(0.011, 0.011, 0.14, 6), m.wood, 0.07, -0.05, 0, [0, 0, Math.PI / 2]);
      break;
    }
    case "hoe":
      shaft(-0.5, 0.85, 0.016);
      add(new THREE.BoxGeometry(0.2, 0.012, 0.16), m.iron, 0.1, 0.83, 0, [0, 0, -0.35]);
      break;
    case "hammer":
      shaft(-0.08, 0.26, 0.015);
      add(new THREE.BoxGeometry(0.13, 0.055, 0.055), m.iron, 0.01, 0.27);
      break;
    case "rod": {
      shaft(-0.35, 2.5, 0.011, m.pale);
      // Snøren hænger fra spidsen ned mod vandet, når stangen holdes ca. 25 grader over vandret.
      add(new THREE.CylinderGeometry(0.0025, 0.0025, 2.6, 3), m.linen, 1.17, 1.93, 0, [0, 0, 1.12]);
      break;
    }
    case "mug":
      add(new THREE.CylinderGeometry(0.042, 0.046, 0.12, 10), m.wood, 0.07, 0.02);
      add(new THREE.CylinderGeometry(0.037, 0.037, 0.01, 10), paint("#c9a653", 0.3), 0.07, 0.077);
      add(new THREE.TorusGeometry(0.03, 0.007, 5, 10), m.wood, 0.02, 0.02);
      break;
    case "bucket":
      add(new THREE.CylinderGeometry(0.14, 0.11, 0.25, 12, 1, true), Object.assign(m.pale.clone(), { side: THREE.DoubleSide }), 0, -0.36);
      add(new THREE.CylinderGeometry(0.125, 0.125, 0.01, 12), paint("#4d6670", 0.1), 0, -0.29);
      for (const y of [-0.27, -0.44]) add(new THREE.TorusGeometry(y > -0.3 ? 0.138 : 0.118, 0.006, 5, 14), m.iron, 0, y, 0, [Math.PI / 2, 0, 0]);
      add(new THREE.TorusGeometry(0.135, 0.005, 4, 12, Math.PI), m.iron, 0, -0.24, 0, [0, 0, 0]).scale.y = 1.75;
      break;
    case "basket":
      add(new THREE.CylinderGeometry(0.19, 0.14, 0.18, 12), m.straw, 0, -0.33);
      add(new THREE.TorusGeometry(0.17, 0.01, 5, 12, Math.PI), m.pale, 0, -0.25, 0, [0, 0, 0]).scale.y = 1.4;
      for (let i = 0; i < 5; i++) add(new THREE.IcosahedronGeometry(0.06, 1), paint(["#7a9a4c", "#a8542f", "#86a85a"][i % 3]!), Math.cos(i * 1.26) * 0.09, -0.23, Math.sin(i * 1.26) * 0.09);
      break;
    case "lute": {
      const body = add(new THREE.SphereGeometry(0.17, 14, 10), m.pale, 0, -0.1, -0.02);
      body.scale.set(0.85, 1.15, 0.45);
      add(new THREE.CylinderGeometry(0.145, 0.145, 0.006, 16), paint("#d0ab6d", 0.5), 0, -0.1, 0.05, [Math.PI / 2, 0, 0]).scale.set(0.9, 1, 1.2);
      add(new THREE.CylinderGeometry(0.035, 0.035, 0.008, 10), m.dark, 0, -0.06, 0.052, [Math.PI / 2, 0, 0]);
      add(new THREE.BoxGeometry(0.045, 0.44, 0.02), m.wood, 0, 0.27, 0.035);
      add(new THREE.BoxGeometry(0.06, 0.12, 0.02), m.dark, 0, 0.51, 0.01, [-0.6, 0, 0]);
      break;
    }
    case "sack": {
      const s = add(new THREE.SphereGeometry(0.2, 12, 9), m.linen);
      s.scale.set(0.95, 1.45, 0.8);
      add(new THREE.CylinderGeometry(0.07, 0.03, 0.1, 8), m.linen, 0, 0.31);
      break;
    }
    case "pack":
      add(new THREE.BoxGeometry(0.4, 0.5, 0.24), m.leather);
      add(new THREE.CylinderGeometry(0.09, 0.09, 0.52, 10), m.linen, 0, 0.33, 0, [0, 0, Math.PI / 2]);
      for (const x of [-0.12, 0.12]) add(new THREE.BoxGeometry(0.03, 0.52, 0.25), m.dark, x, 0, -0.005);
      add(new THREE.CylinderGeometry(0.06, 0.07, 0.16, 9), m.iron, 0.25, -0.12, 0);
      break;
  }
  return g;
}

/** Sætter en ting fast på kroppen: placeret, som figuren står i hvilestillingen, og hængt på ryggens øverste led. */
export function wearTool(tool: THREE.Object3D, kind: Tool, spine: THREE.Object3D, rest: { pos: THREE.Vector3; quat: THREE.Quaternion }) {
  const w = WORN[kind]!;
  const inv = rest.quat.clone().invert();
  tool.position.set(...w.at).sub(rest.pos).applyQuaternion(inv);
  tool.quaternion.setFromEuler(new THREE.Euler(...w.turn)).premultiply(inv);
  spine.add(tool);
}

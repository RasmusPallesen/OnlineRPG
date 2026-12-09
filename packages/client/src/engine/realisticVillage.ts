import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { VILLAGE_MODELS, type Prop, type VillageModel } from "@onlinerpg/shared";
import { loadVillageKit } from "./assets";

/**
 * Landsbyens huse i den realistiske prøve, samlet af moduler fra Quaternius'
 * Medieval Village MegaKit (CC0). Modulerne er 2 m brede og 3 m høje pr.
 * etage; et hus er nx × nz moduler og skaleres, så væggene ligger præcis på
 * den kolliderende grundflade i shared (VILLAGE_MODELS[...].footprint).
 * Som i shared vender døren mod +z, før huset drejes.
 *
 * Alle huse flettes til én mesh pr. materiale, så hele landsbyen koster
 * omkring ti draw calls.
 */

/** Et modul i husets eget koordinatsystem (meter, før skalering). */
interface Piece {
  m: string;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

type Material = "plaster" | "brick";

interface HouseSpec {
  nx: number;
  nz: number;
  floors: number;
  /** Stueetagen og etagerne ovenover. */
  walls: [Material, Material];
  door: "round" | "flat";
  /** Taget (spænder over nx × nz moduler med rygningen langs z) og gavlen. */
  roof: string;
  /** Hvor tagets origo ligger langs z (de fleste tage står midt på huset). */
  roofZ?: number;
  /** Gavl, eller ingen (tårntaget har sine egne sider). */
  gable?: string;
  /** Brede vinduer også i stueetagen. */
  wideBelow?: boolean;
  /** Skorsten (x, z) i meter fra midten, oven på taget. */
  chimney?: [number, number, string];
  /** Hvor mange vægfelter mellem hvert vindue (1 = alle). */
  windowEvery?: number;
}

const FLOOR = 3;
const MODULE = 2;

const WALLS: Record<Material, { straight: string; base?: string; door: Record<"round" | "flat", string>; wide: string; thin: string }> = {
  plaster: {
    straight: "Wall_Plaster_Straight",
    base: "Wall_Plaster_Straight_Base",
    door: { round: "Wall_Plaster_Door_Round", flat: "Wall_Plaster_Door_Flat" },
    wide: "Wall_Plaster_Window_Wide_Round",
    thin: "Wall_Plaster_Window_Thin_Round",
  },
  brick: {
    straight: "Wall_UnevenBrick_Straight",
    door: { round: "Wall_UnevenBrick_Door_Round", flat: "Wall_UnevenBrick_Door_Flat" },
    wide: "Wall_UnevenBrick_Window_Wide_Round",
    thin: "Wall_UnevenBrick_Window_Thin_Round",
  },
};

/** Hvad der sidder i hullet i et vægmodul (vinduer og døre er separate modeller). */
const INSERTS: Record<string, Array<{ m: string; x?: number }>> = {
  Wall_Plaster_Window_Wide_Round: [{ m: "Window_Wide_Round1" }, { m: "WindowShutters_Wide_Round_Open" }],
  Wall_UnevenBrick_Window_Wide_Round: [{ m: "Window_Wide_Round1" }, { m: "WindowShutters_Wide_Round_Open" }],
  Wall_Plaster_Window_Thin_Round: [{ m: "Window_Thin_Round1" }],
  Wall_UnevenBrick_Window_Thin_Round: [{ m: "Window_Thin_Round1" }],
  Wall_Plaster_Door_Round: [{ m: "Door_1_Round", x: -0.53 }],
  Wall_UnevenBrick_Door_Round: [{ m: "Door_4_Round", x: -0.53 }],
  Wall_Plaster_Door_Flat: [{ m: "Door_8_Flat", x: -0.53 }],
  Wall_UnevenBrick_Door_Flat: [{ m: "Door_8_Flat", x: -0.53 }],
};

function house(spec: HouseSpec): Piece[] {
  const out: Piece[] = [];
  const W = spec.nx * MODULE;
  const D = spec.nz * MODULE;
  const sides = [
    { n: spec.nx, rotY: 0, at: (t: number) => [t, D / 2] as const },
    { n: spec.nz, rotY: Math.PI / 2, at: (t: number) => [W / 2, -t] as const },
    { n: spec.nx, rotY: Math.PI, at: (t: number) => [-t, -D / 2] as const },
    { n: spec.nz, rotY: -Math.PI / 2, at: (t: number) => [-W / 2, t] as const },
  ];
  const every = spec.windowEvery ?? 2;
  for (let f = 0; f < spec.floors; f++) {
    const set = WALLS[spec.walls[f === 0 ? 0 : 1]];
    const y = f * FLOOR;
    sides.forEach((side, s) => {
      for (let i = 0; i < side.n; i++) {
        const t = -side.n + 1 + i * MODULE;
        const [x, z] = side.at(t);
        const door = f === 0 && s === 0 && i === Math.floor((side.n - 1) / 2);
        let m: string;
        if (door) m = set.door[spec.door];
        else if ((i + f + s) % every === 0) m = f === 0 && !spec.wideBelow ? set.thin : set.wide;
        else m = f === 0 && set.base ? set.base : set.straight;
        out.push({ m, x, y, z, rotY: side.rotY });
        for (const ins of INSERTS[m] ?? []) {
          const dx = ins.x ?? 0;
          out.push({ m: ins.m, x: x + Math.cos(side.rotY) * dx, y, z: z - Math.sin(side.rotY) * dx, rotY: side.rotY });
        }
        if (f > 0) out.push({ m: "Wall_BottomCover", x, y, z, rotY: side.rotY });
      }
    });
    const corner = spec.walls[f === 0 ? 0 : 1] === "brick" ? "Corner_Exterior_Brick" : "Corner_Exterior_Wood";
    for (const [cx, cz, r] of [[1, 1, 0], [1, -1, Math.PI / 2], [-1, -1, Math.PI], [-1, 1, -Math.PI / 2]] as const)
      out.push({ m: corner, x: (cx * W) / 2, y, z: (cz * D) / 2, rotY: r });
  }
  const top = spec.floors * FLOOR;
  out.push({ m: spec.roof, x: 0, y: top, z: spec.roofZ ?? 0, rotY: 0 });
  if (spec.gable) out.push({ m: spec.gable, x: 0, y: top, z: D / 2, rotY: 0 }, { m: spec.gable, x: 0, y: top, z: -D / 2, rotY: Math.PI });
  if (spec.chimney) out.push({ m: spec.chimney[2], x: spec.chimney[0], y: top, z: spec.chimney[1], rotY: 0 });
  return out;
}

/**
 * Husene. Møllen findes ikke i sættet og bliver et stentårn; markedet en
 * købmandsgård med brede vinduer. Ting og hegn er stadig KayKit.
 */
const HOUSES: Partial<Record<VillageModel, { spec: HouseSpec }>> = {
  tavern: {
    spec: { nx: 3, nz: 3, floors: 2, walls: ["brick", "plaster"], door: "round", roof: "Roof_RoundTiles_6x6", gable: "Roof_Front_Brick6", chimney: [1.6, -1.2, "Prop_Chimney"], windowEvery: 1 },
  },
  home_a: {
    spec: { nx: 2, nz: 2, floors: 1, walls: ["plaster", "plaster"], door: "round", roof: "Roof_RoundTiles_4x4", gable: "Roof_Front_Brick4" },
  },
  home_b: {
    spec: { nx: 2, nz: 3, floors: 2, walls: ["brick", "plaster"], door: "flat", roof: "Roof_RoundTiles_4x6", gable: "Roof_Front_Brick4", chimney: [-1, -1.5, "Prop_Chimney2"] },
  },
  blacksmith: {
    spec: { nx: 3, nz: 3, floors: 1, walls: ["brick", "brick"], door: "flat", roof: "Roof_RoundTiles_6x6", gable: "Roof_Front_Brick6", chimney: [-1.6, -1, "Prop_Chimney"] },
  },
  market: {
    spec: { nx: 3, nz: 2, floors: 1, walls: ["plaster", "plaster"], door: "round", roof: "Roof_RoundTiles_6x4", roofZ: -2, gable: "Roof_Front_Brick6", wideBelow: true, windowEvery: 1 },
  },
  windmill: {
    spec: { nx: 2, nz: 2, floors: 3, walls: ["brick", "brick"], door: "flat", roof: "Roof_Tower_RoundTiles", windowEvery: 2 },
  },
  church: {
    spec: { nx: 2, nz: 3, floors: 2, walls: ["brick", "brick"], door: "round", roof: "Roof_RoundTiles_4x6", gable: "Roof_Front_Brick4", windowEvery: 1 },
  },
};

export const hasRealisticHouse = (model: VillageModel) => model in HOUSES;

/** Skala, så væggene (nx·2 × nz·2 m) får netop grundfladens mål. */
function houseScale(model: VillageModel, spec: HouseSpec): number {
  const fp = (VILLAGE_MODELS[model] as { footprint?: readonly [number, number] }).footprint;
  if (!fp) throw new Error(`${model} har ingen grundflade i shared`);
  return fp[0] / (spec.nx * MODULE);
}

/** Geometrien i float32, så den kan flyttes og flettes (meshopt-kvantisering er heltal). */
function toFloat(geo: THREE.BufferGeometry, matrix: THREE.Matrix4): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  for (const name of ["position", "normal", "uv"]) {
    const a = geo.getAttribute(name);
    if (!a) {
      // Enkelte små dele (fx glas) har ingen UV; de får nuller, så de kan flettes med resten.
      out.setAttribute(name, new THREE.BufferAttribute(new Float32Array(geo.getAttribute("position").count * 2), 2));
      continue;
    }
    const arr = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  const index = geo.getIndex();
  out.setIndex(index ? Array.from(index.array) : [...Array(geo.getAttribute("position").count).keys()]);
  out.applyMatrix4(matrix);
  return out;
}

export function createRealisticVillage(layout: Prop[]): THREE.Group {
  const group = new THREE.Group();
  group.name = "realistic-village";
  void (async () => {
    const kit = await loadVillageKit();
    kit.updateMatrixWorld(true);
    const modules = new Map<string, Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }>>();
    for (const root of kit.children) {
      const parts: Array<{ geo: THREE.BufferGeometry; mat: THREE.Material; local: THREE.Matrix4 }> = [];
      // Modulerne står i origo; rodknudens egen skala og forskydning er
      // meshopt-kvantiseringens og skal med.
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        parts.push({ geo: mesh.geometry, mat: mesh.material as THREE.Material, local: mesh.matrixWorld.clone() });
      });
      modules.set(root.name, parts);
    }
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const place = new THREE.Matrix4();
    const piece = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of layout) {
      if (p.kind !== "village") continue;
      const def = HOUSES[p.model];
      if (!def) continue;
      const s = houseScale(p.model, def.spec);
      place.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, p.rotY), new THREE.Vector3(s, s, s));
      for (const pc of house(def.spec)) {
        const parts = modules.get(pc.m);
        if (!parts) throw new Error(`byggesættet mangler ${pc.m}`);
        piece.compose(new THREE.Vector3(pc.x, pc.y, pc.z), q.setFromAxisAngle(up, pc.rotY), new THREE.Vector3(1, 1, 1));
        const world = place.clone().multiply(piece);
        for (const part of parts) {
          const list = buckets.get(part.mat) ?? [];
          list.push(toFloat(part.geo, world.clone().multiply(part.local)));
          buckets.set(part.mat, list);
        }
      }
    }
    for (const [mat, geos] of buckets) {
      const merged = mergeGeometries(geos);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const std = mat as THREE.MeshStandardMaterial;
      // Kun metalbeslagene er metal; ORM-teksturernes blå kanal er ellers 0, men ikke alle steder.
      if (!/Metal/.test(std.name)) std.metalness = 0;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = std.name;
      mesh.castShadow = !std.transparent;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  })();
  return group;
}

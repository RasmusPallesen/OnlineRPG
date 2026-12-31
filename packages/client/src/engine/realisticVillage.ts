import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { LANTERN_FLAME as LANTERN_SPOT, VILLAGE_MODELS, type Prop, type VillageModel } from "@onlinerpg/shared";
import { loadVillageKit } from "./assets";

/**
 * Landsbyens huse og ting i den realistiske prøve, samlet af moduler fra Quaternius'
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
  /** Skala (ens eller pr. akse); standard 1. */
  s?: number | readonly [number, number, number];
  /**
   * Tager kun denne brøkdel af punktlysenes lys (sol og himmel som normalt).
   * Til lygten: flammens lys sidder centimeter fra metallet og ville lyse det hvidt.
   */
  pointLight?: number;
}

type Material = "plaster" | "brick";

interface HouseSpec {
  nx: number;
  nz: number;
  floors: number;
  /** Stueetagen og etagerne ovenover. */
  walls: [Material, Material];
  door: "round" | "flat" | "none";
  /** Taget (spænder over nx × nz moduler med rygningen langs z) og gavlen. */
  roof: string;
  /** Hvor tagets origo ligger langs z (de fleste tage står midt på huset). */
  roofZ?: number;
  /** Gavl, eller ingen (tårntaget har sine egne sider). */
  gable?: string;
  /** Brede vinduer også i stueetagen. */
  wideBelow?: boolean;
  /** Kun smalle vinduer (tårne). */
  thinOnly?: boolean;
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
        const door = spec.door !== "none" && f === 0 && s === 0 && i === Math.floor((side.n - 1) / 2);
        let m: string;
        if (door && spec.door !== "none") m = set.door[spec.door];
        else if ((i + f + s) % every === 0) m = spec.thinOnly || (f === 0 && !spec.wideBelow) ? set.thin : set.wide;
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
 * købmandsgård med brede vinduer.
 */
const SPECS: Partial<Record<VillageModel, HouseSpec>> = {
  tavern: { nx: 3, nz: 3, floors: 2, walls: ["brick", "plaster"], door: "round", roof: "Roof_RoundTiles_6x6", gable: "Roof_Front_Brick6", chimney: [1.6, -1.2, "Prop_Chimney"], windowEvery: 1 },
  home_a: { nx: 2, nz: 2, floors: 1, walls: ["plaster", "plaster"], door: "round", roof: "Roof_RoundTiles_4x4", gable: "Roof_Front_Brick4" },
  home_b: { nx: 2, nz: 3, floors: 2, walls: ["brick", "plaster"], door: "flat", roof: "Roof_RoundTiles_4x6", gable: "Roof_Front_Brick4", chimney: [-1, -1.5, "Prop_Chimney2"] },
  blacksmith: { nx: 3, nz: 3, floors: 1, walls: ["brick", "brick"], door: "flat", roof: "Roof_RoundTiles_6x6", gable: "Roof_Front_Brick6", chimney: [-1.6, -1, "Prop_Chimney"] },
  market: { nx: 3, nz: 2, floors: 1, walls: ["plaster", "plaster"], door: "round", roof: "Roof_RoundTiles_6x4", roofZ: -2, gable: "Roof_Front_Brick6", wideBelow: true, windowEvery: 1 },
  windmill: { nx: 2, nz: 2, floors: 3, walls: ["brick", "brick"], door: "flat", roof: "Roof_Tower_RoundTiles", windowEvery: 2 },
  // Floddal: laugshuset er byens højeste hus med en lav sidefløj; vandmøllen har stengrund og bindingsværk.
  guildhall: { nx: 3, nz: 4, floors: 3, walls: ["brick", "plaster"], door: "round", roof: "Roof_RoundTiles_6x8", gable: "Roof_Front_Brick6", chimney: [1.7, -2.2, "Prop_Chimney"], wideBelow: true, windowEvery: 1 },
  guildwing: { nx: 2, nz: 2, floors: 1, walls: ["brick", "brick"], door: "flat", roof: "Roof_RoundTiles_4x4", gable: "Roof_Front_Brick4", chimney: [-1, -0.8, "Prop_Chimney2"], windowEvery: 1 },
  home_c: { nx: 3, nz: 2, floors: 1, walls: ["plaster", "plaster"], door: "flat", roof: "Roof_RoundTiles_6x4", roofZ: -2, gable: "Roof_Front_Brick6", wideBelow: true, windowEvery: 2, chimney: [1.8, -0.8, "Prop_Chimney2"] },
  watermill: { nx: 3, nz: 3, floors: 2, walls: ["brick", "plaster"], door: "flat", roof: "Roof_RoundTiles_6x6", gable: "Roof_Front_Brick6", windowEvery: 2 },
};

/** Skorstenenes munding i husets eget koordinatsystem (m), så der kan stige røg op af dem. */
export function chimneyTop(model: VillageModel): THREE.Vector3 | null {
  const spec = SPECS[model];
  if (!spec?.chimney) return null;
  return new THREE.Vector3(spec.chimney[0], spec.floors * FLOOR + 3.1, spec.chimney[1]).multiplyScalar(houseScale(model, spec.nx));
}

const shift = (pieces: Piece[], dz: number) => pieces.map((p) => ({ ...p, z: p.z + dz }));

/**
 * Kirken: et højt skib (3 × 4 moduler, væggene strakt til 4,8 m, så
 * vinduerne bliver høje og smalle og portalen høj) med indgang i gavlen mod
 * pladsen og et firkantet tårn med spir bag skibet, som en landsbykirke.
 * Forsiden står 3 m foran kirkens punkt i shared (som KayKit-kirken), og
 * kollisionskassen er flyttet tilsvarende bagud (footprint i shared).
 */
function church(): Piece[] {
  const STRETCH = 1.6;
  const nave = house({ nx: 3, nz: 4, floors: 1, walls: ["brick", "brick"], door: "round", roof: "Roof_RoundTiles_6x8", gable: "Roof_Front_Brick6", windowEvery: 1 }).map(
    (p): Piece =>
      /^Roof_/.test(p.m) ? { ...p, y: FLOOR * STRETCH } : { ...p, y: p.y * STRETCH, s: [1, STRETCH, 1] },
  );
  const tower = house({ nx: 2, nz: 2, floors: 4, walls: ["brick", "brick"], door: "none", roof: "Roof_Tower_RoundTiles", windowEvery: 2, thinOnly: true });
  // I modulmeter før skalering 0,95: skibets forside ligger 3,0 m / 0,95 foran origo.
  const front = 3 / 0.95;
  return [...shift(nave, front - 4), ...shift(tower, front - 8 - 2)];
}

/** Husene som moduler; nx (moduler i bredden) giver skalaen. */
const HOUSES: Partial<Record<VillageModel, { pieces: Piece[]; nx: number }>> = {
  ...Object.fromEntries(Object.entries(SPECS).map(([model, spec]) => [model, { pieces: house(spec), nx: spec.nx }])),
  church: { pieces: church(), nx: 3 },
};

const at = (m: string, x = 0, y = 0, z = 0, rotY = 0, s: Piece["s"] = 1): Piece => ({ m, x, y, z, rotY, s });

/**
 * Småtingene: ét eller flere moduler i modellens eget koordinatsystem (i
 * meter, centreret på grundfladen som i shared). Størrelserne følger
 * KayKit-modellerne nogenlunde, så kollisionen stadig passer.
 */
const PROPS: Partial<Record<VillageModel, Piece[]>> = {
  barrel: [at("Barrel", 0, 0, 0, 0, 1.15)],
  crate: [at("Crate_Wooden", 0, 0, 0, 0, 1.15)],
  crate_small: [at("Crate_Wooden", 0, 0, 0, 0.4, 0.75)],
  sack: [at("Bag", 0, 0, 0, 0, 0.8)],
  bucket: [at("Bucket_Wooden_1", 0, 0, 0, 0, 1.3)],
  weaponrack: [at("WeaponStand", 0, 0, 0, 0, 0.8)],
  target: [at("Dummy", 0, 0, 0, Math.PI / 2)],
  lumber: [at("Workbench", 0, 0, 0, 0, [1.5, 1.15, 1.3])],
  tent: [at("Stall_Empty", 0, 0, 0, 0, 1.1)],
  // Vognen er 4 m lang med origo ved forenden; skaleret til en trækvogn.
  wheelbarrow: [at("Prop_Wagon", 0, 0, 1.14 * 0.62, 0, 0.62)],
  // Hegnet er 5,75 m langs z; tre fag gærde, lidt højere end sættets.
  fence: [-1.92, 0, 1.92].map((z) => at("Prop_WoodenFence_Single", 0, 0, z, Math.PI / 2, [0.94, 1.4, 1])),
  // Brønden: en lav stenkiste, to stolper og et lille bræddetag med en spand.
  well: [
    at("Prop_Chimney2", 0, 0, 0, 0, [1.7, 0.27, 1.7]),
    at("Corner_Exterior_Wood", 0.8, 0, 0, 0, [1, 0.78, 1]),
    at("Corner_Exterior_Wood", -0.8, 0, 0, 0, [1, 0.78, 1]),
    at("Roof_Wooden_2x1_Center", 0, 2.2, 0, Math.PI / 2, [0.85, 0.8, 0.85]),
    at("Roof_Wooden_2x1_Center_Mirror", 0, 2.2, 0, Math.PI / 2, [0.85, 0.8, 0.85]),
    at("Bucket_Wooden_1", 0.45, 0.8, 0.5, 0.3),
  ],
};

/**
 * Lygtepæl i stedet for KayKits fakkel: en træstolpe med en væglygte øverst,
 * hvis arm peger ind mod landsbyens plads. Flammen, skæret og lyset fra
 * createTorches flyttes ind i lygten (LANTERN_FLAME, i pælens koordinater).
 */
const LANTERN_POST = 2.7;
const LANTERN: Piece[] = [
  at("Corner_Exterior_Wood", 0, 0, 0, 0, [1, LANTERN_POST / 3, 1]),
  { ...at("Lantern_Wall", 0, LANTERN_POST - 1.42, 0.11), pointLight: 0.14 },
];
export const LANTERN_FLAME = new THREE.Vector3(0, LANTERN_SPOT.y, LANTERN_SPOT.z);
export const lanternRotY = (x: number, z: number) => Math.atan2(-x, -z);

/** Et hus med en dør (stierne til pladsen går fra den). */
export const isHouse = (model: VillageModel) => model in HOUSES;

/** Har modellen en realistisk udgave? (Ellers vises KayKit-modellen.) */
export const hasRealisticModel = (model: VillageModel) => model in HOUSES || model in PROPS;

/** Skala, så væggene (nx·2 × nz·2 m) får netop grundfladens mål. */
function houseScale(model: VillageModel, nx: number): number {
  const fp = (VILLAGE_MODELS[model] as { footprint?: readonly number[] }).footprint;
  if (!fp) throw new Error(`${model} har ingen grundflade i shared`);
  return fp[0]! / (nx * MODULE);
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

/** `lanternYaw`: lygternes drejning, når de ikke skal pege mod origo som i Lindevang. */
export function createRealisticVillage(layout: Prop[], lanternYaw: (x: number, z: number) => number = lanternRotY): THREE.Group {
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
    const dims = new Map<string, THREE.Material>();
    const dimmed = (mat: THREE.Material, k: number) => {
      const key = `${mat.uuid}:${k}`;
      let m = dims.get(key);
      if (!m) {
        const c = (mat as THREE.MeshStandardMaterial).clone();
        c.name = `${mat.name}_lantern`;
        c.onBeforeCompile = (shader) => {
          shader.fragmentShader = shader.fragmentShader.replace(
            "#include <lights_fragment_begin>",
            THREE.ShaderChunk.lights_fragment_begin.replace(
              "getPointLightInfo( pointLight, geometryPosition, directLight );",
              `getPointLightInfo( pointLight, geometryPosition, directLight );\ndirectLight.color *= ${k.toFixed(3)};`,
            ),
          );
        };
        c.customProgramCacheKey = () => `lantern-${k}`;
        dims.set(key, (m = c));
      }
      return m;
    };
    const place = new THREE.Matrix4();
    const piece = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const p of layout) {
      let pieces: Piece[] | undefined;
      let s = 1;
      let rotY = p.rotY;
      if (p.kind === "torch") {
        if (p.mount === "shrine" || p.mount === "fire" || p.mount === "indoor") continue;
        pieces = LANTERN;
        rotY = lanternYaw(p.x, p.z);
      } else if (p.kind === "village") {
        const def = HOUSES[p.model];
        pieces = def ? def.pieces : PROPS[p.model];
        if (def) s = houseScale(p.model, def.nx);
      }
      if (!pieces) continue;
      place.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(up, rotY), new THREE.Vector3(s, s, s));
      for (const pc of pieces) {
        const parts = modules.get(pc.m);
        if (!parts) throw new Error(`byggesættet mangler ${pc.m}`);
        const ps = pc.s ?? 1;
        piece.compose(new THREE.Vector3(pc.x, pc.y, pc.z), q.setFromAxisAngle(up, pc.rotY), typeof ps === "number" ? new THREE.Vector3(ps, ps, ps) : new THREE.Vector3(...ps));
        const world = place.clone().multiply(piece);
        for (const part of parts) {
          const mat = pc.pointLight === undefined ? part.mat : dimmed(part.mat, pc.pointLight);
          const list = buckets.get(mat) ?? [];
          list.push(toFloat(part.geo, world.clone().multiply(part.local)));
          buckets.set(mat, list);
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

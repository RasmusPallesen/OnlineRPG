import * as THREE from "three";
import {
  ROCK_RADIUS,
  TREE_TRUNK_HEIGHT,
  TREE_TRUNK_RADIUS,
  buildHeightGrid,
  createRng,
  rockCenterY,
  type Prop,
  type ZoneDef,
} from "@onlinerpg/shared";

export type ZoneLook = ZoneDef["look"];

/** Himmel, lys og tåge for en zone (dag udendørs, eller den mørke krypt). */
export interface Atmosphere {
  /** Solen (eller "månen" i krypten); skyggerne følger spilleren. */
  readonly sun: THREE.DirectionalLight;
  setLook(look: ZoneLook): void;
}

const LOOKS = {
  outdoor: { sky: "#9cc7e8", fogNear: 50, fogFar: 160, hemiSky: "#cfe6ff", hemiGround: "#5a6b3a", hemi: 1.3, sun: "#fff1d6", sunPower: 2.4 },
  // Næsten sort, med et svagt blåt skær og varmt fakkellys fra rekvisitterne.
  crypt: { sky: "#08070c", fogNear: 12, fogFar: 70, hemiSky: "#7f88b8", hemiGround: "#3a3340", hemi: 1.7, sun: "#9aa8e0", sunPower: 1.3 },
  // Rødgrå aske-himmel og lavt, varmt lys.
  ash: { sky: "#6f5750", fogNear: 25, fogFar: 115, hemiSky: "#d0a89a", hemiGround: "#3d2f2a", hemi: 1.25, sun: "#ffa86b", sunPower: 1.9 },
} as const;

export function createAtmosphere(scene: THREE.Scene): Atmosphere {
  const skyColor = new THREE.Color(LOOKS.outdoor.sky);
  scene.background = skyColor;
  const fog = new THREE.Fog(skyColor, 50, 160);
  scene.fog = fog;

  const hemisphere = new THREE.HemisphereLight("#cfe6ff", "#5a6b3a", 1.3);
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight("#fff1d6", 2.4);
  sun.position.set(30, 50, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  const s = 30;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 150 });
  scene.add(sun, sun.target);

  return {
    sun,
    setLook(look) {
      const l = LOOKS[look];
      skyColor.set(l.sky);
      fog.color.set(l.sky);
      fog.near = l.fogNear;
      fog.far = l.fogFar;
      hemisphere.color.set(l.hemiSky);
      hemisphere.groundColor.set(l.hemiGround);
      hemisphere.intensity = l.hemi;
      sun.color.set(l.sun);
      sun.intensity = l.sunPower;
    },
  };
}

const GRASS_LOW = new THREE.Color("#6f9c45");
const GRASS_HIGH = new THREE.Color("#8bb257");
const DIRT = new THREE.Color("#9a7b52");
const ROCK = new THREE.Color("#8a8984");
const SNOW = new THREE.Color("#eef2f3");
const ASH_LOW = new THREE.Color("#5a514b");
const ASH_HIGH = new THREE.Color("#72655a");
const ASH_ROCK = new THREE.Color("#403a37");
const FLAGSTONE_A = new THREE.Color("#4a4640");
const FLAGSTONE_B = new THREE.Color("#5c564d");

/**
 * Terrænmesh bygget fra præcis samme højdegitter som kollisionen,
 * med flad skygge og farver efter højde og hældning.
 */
export function createTerrain(zone: ZoneDef): THREE.Mesh {
  const n = zone.segments;
  const cell = zone.size / n;
  const half = zone.size / 2;
  const grid = buildHeightGrid(zone.size, n, zone.height);
  const crypt = zone.look === "crypt";
  const ash = zone.look === "ash";
  const h = (ix: number, iz: number) => grid[iz * (n + 1) + ix]!;

  const positions: number[] = [];
  const colors: number[] = [];
  const rng = createRng(99);
  const color = new THREE.Color();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const pushTri = (p1: THREE.Vector3, p2: THREE.Vector3, p3: THREE.Vector3) => {
    normal.crossVectors(e1.subVectors(p2, p1), e2.subVectors(p3, p1)).normalize();
    const height = (p1.y + p2.y + p3.y) / 3;
    const slope = 1 - Math.abs(normal.y);
    if (crypt) color.copy(FLAGSTONE_A).lerp(FLAGSTONE_B, rng());
    else if (ash) color.copy(slope > 0.3 || height > 10 ? ASH_ROCK : ASH_LOW).lerp(ASH_HIGH, rng());
    else if (height > 20) color.copy(SNOW);
    else if (slope > 0.35 || height > 12) color.copy(ROCK);
    else if (slope > 0.2) color.copy(DIRT);
    else color.copy(GRASS_LOW).lerp(GRASS_HIGH, rng());
    for (const p of [p1, p2, p3]) {
      positions.push(p.x, p.y, p.z);
      colors.push(color.r, color.g, color.b);
    }
  };

  const p00 = new THREE.Vector3();
  const p10 = new THREE.Vector3();
  const p01 = new THREE.Vector3();
  const p11 = new THREE.Vector3();
  for (let iz = 0; iz < n; iz++) {
    for (let ix = 0; ix < n; ix++) {
      const x0 = -half + ix * cell;
      const z0 = -half + iz * cell;
      p00.set(x0, h(ix, iz), z0);
      p10.set(x0 + cell, h(ix + 1, iz), z0);
      p01.set(x0, h(ix, iz + 1), z0 + cell);
      p11.set(x0 + cell, h(ix + 1, iz + 1), z0 + cell);
      // Samme diagonal (10-01) som Rapiers heightfield; verificeret med raycasts.
      pushTri(p00, p01, p10);
      pushTri(p10, p01, p11);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  mesh.receiveShadow = true;
  return mesh;
}

/** Træer, sten og ruiner. Træer og sten tegnes med instancing (få draw calls). */
export function createProps(layout: Prop[], look: ZoneLook = "outdoor"): THREE.Group {
  const group = new THREE.Group();
  const trees = layout.filter((p) => p.kind === "tree");
  const rocks = layout.filter((p) => p.kind === "rock");
  const blocks = layout.filter((p) => p.kind === "block");

  const trunkGeo = new THREE.CylinderGeometry(TREE_TRUNK_RADIUS * 0.8, TREE_TRUNK_RADIUS, TREE_TRUNK_HEIGHT, 6);
  trunkGeo.translate(0, TREE_TRUNK_HEIGHT / 2, 0);
  const leafLowGeo = new THREE.ConeGeometry(1.7, 2.6, 7);
  leafLowGeo.translate(0, TREE_TRUNK_HEIGHT + 1.0, 0);
  const leafHighGeo = new THREE.ConeGeometry(1.2, 2.2, 7);
  leafHighGeo.translate(0, TREE_TRUNK_HEIGHT + 2.4, 0);
  const rockGeo = new THREE.DodecahedronGeometry(ROCK_RADIUS, 0);

  const trunkMat = new THREE.MeshLambertMaterial({ color: "#7a5230", flatShading: true });
  const leafMat = new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true });
  const rockMat = new THREE.MeshLambertMaterial({ color: "#8c8c88", flatShading: true });
  // Kryptens sten er mørkere og skifter lidt fra blok til blok.
  const stoneColors = look === "ash" ? ["#5b5650", "#68615a", "#4d4944"] : look === "crypt" ? ["#6e6a63", "#625e58", "#78736a", "#58544e"] : ["#a39d8f"];
  const stoneMats = stoneColors.map((color) => new THREE.MeshLambertMaterial({ color, flatShading: true }));

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const leafColor = new THREE.Color();
  const leafTints = look === "ash" ? ["#4b3f36", "#5a4a3d", "#3d322b"] : ["#3f7a3a", "#4a8a3c", "#356b35", "#5b8f3a"];

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const leavesLow = new THREE.InstancedMesh(leafLowGeo, leafMat, trees.length);
  const leavesHigh = new THREE.InstancedMesh(leafHighGeo, leafMat, trees.length);
  trees.forEach((t, i) => {
    q.setFromAxisAngle(up, t.rotY);
    m.compose(pos.set(t.x, t.y - 0.1, t.z), q, scl.setScalar(t.scale));
    trunks.setMatrixAt(i, m);
    leavesLow.setMatrixAt(i, m);
    leavesHigh.setMatrixAt(i, m);
    leafColor.set(leafTints[i % leafTints.length]!);
    leavesLow.setColorAt(i, leafColor);
    leavesHigh.setColorAt(i, leafColor);
  });

  const rockMesh = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  rocks.forEach((r, i) => {
    q.setFromEuler(new THREE.Euler(r.rotY * 0.7, r.rotY, r.rotY * 1.3));
    m.compose(pos.set(r.x, rockCenterY(r), r.z), q, scl.setScalar(r.scale));
    rockMesh.setMatrixAt(i, m);
  });

  for (const im of [trunks, leavesLow, leavesHigh, rockMesh]) {
    im.castShadow = true;
    im.receiveShadow = true;
    group.add(im);
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  boxGeo.translate(0, 0.5, 0);
  for (const b of blocks) {
    if (b.kind !== "block") continue;
    const mesh = new THREE.Mesh(boxGeo, stoneMats[Math.abs(Math.round(b.x * 7 + b.z * 13)) % stoneMats.length]!);
    mesh.position.set(b.x, b.y, b.z);
    mesh.scale.set(b.sx, b.sy, b.sz);
    mesh.rotation.y = b.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

const TORCH_POWER = 70;

/** Fakler og ildfade med levende flamme og (for de udvalgte) lys. `update` får tiden i sekunder. */
export function createTorches(layout: Prop[]): { group: THREE.Group; update(time: number): void } {
  const group = new THREE.Group();
  const torches = layout.filter((p): p is Extract<Prop, { kind: "torch" }> => p.kind === "torch");
  const postGeo = new THREE.CylinderGeometry(0.12, 0.18, 1.1, 6);
  postGeo.translate(0, 0.55, 0);
  const bowlGeo = new THREE.CylinderGeometry(0.42, 0.22, 0.34, 8);
  bowlGeo.translate(0, 1.27, 0);
  const flameGeo = new THREE.SphereGeometry(0.26, 8, 6);
  flameGeo.scale(1, 1.8, 1);
  flameGeo.translate(0, 1.75, 0);
  const coreGeo = new THREE.SphereGeometry(0.14, 6, 5);
  coreGeo.scale(1, 1.8, 1);
  coreGeo.translate(0, 1.68, 0);
  const iron = new THREE.MeshLambertMaterial({ color: "#2b2724", flatShading: true });
  const flameMat = new THREE.MeshBasicMaterial({ color: "#ff9a2e", transparent: true, opacity: 0.9 });
  const coreMat = new THREE.MeshBasicMaterial({ color: "#fff0a8" });
  const flames: Array<{ flame: THREE.Mesh; light: THREE.PointLight | null; phase: number }> = [];
  torches.forEach((t, i) => {
    const g = new THREE.Group();
    g.position.set(t.x, t.y, t.z);
    g.add(new THREE.Mesh(postGeo, iron), new THREE.Mesh(bowlGeo, iron));
    const flame = new THREE.Mesh(flameGeo, flameMat);
    g.add(flame, new THREE.Mesh(coreGeo, coreMat));
    let light: THREE.PointLight | null = null;
    if (t.lit) {
      light = new THREE.PointLight("#ff9a45", TORCH_POWER, 22, 1.5);
      light.position.set(0, 1.9, 0);
      g.add(light);
    }
    group.add(g);
    flames.push({ flame, light, phase: i * 1.7 });
  });
  return {
    group,
    update(time) {
      for (const f of flames) {
        const k = 1 + 0.12 * Math.sin(time * 11 + f.phase) + 0.07 * Math.sin(time * 23 + f.phase * 2);
        f.flame.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k));
        if (f.light) f.light.intensity = TORCH_POWER * (0.9 + 0.2 * (k - 0.9));
      }
    },
  };
}

import * as THREE from "three";
import {
  ROCK_RADIUS,
  TERRAIN_SEGMENTS,
  TREE_TRUNK_HEIGHT,
  TREE_TRUNK_RADIUS,
  WORLD_SIZE,
  buildHeightGrid,
  createRng,
  rockCenterY,
  type Prop,
} from "@onlinerpg/shared";

/** Himmel, lys og tåge. Returnerer solen, så skyggerne kan følge spilleren. */
export function createSky(scene: THREE.Scene): THREE.DirectionalLight {
  const skyColor = new THREE.Color("#9cc7e8");
  scene.background = skyColor;
  scene.fog = new THREE.Fog(skyColor, 50, 160);

  scene.add(new THREE.HemisphereLight("#cfe6ff", "#5a6b3a", 1.3));

  const sun = new THREE.DirectionalLight("#fff1d6", 2.4);
  sun.position.set(30, 50, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  const s = 30;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 150 });
  scene.add(sun, sun.target);
  return sun;
}

const GRASS_LOW = new THREE.Color("#6f9c45");
const GRASS_HIGH = new THREE.Color("#8bb257");
const DIRT = new THREE.Color("#9a7b52");
const ROCK = new THREE.Color("#8a8984");
const SNOW = new THREE.Color("#eef2f3");

/**
 * Terrænmesh bygget fra præcis samme højdegitter som kollisionen,
 * med flad skygge og farver efter højde og hældning.
 */
export function createTerrain(): THREE.Mesh {
  const n = TERRAIN_SEGMENTS;
  const cell = WORLD_SIZE / n;
  const half = WORLD_SIZE / 2;
  const grid = buildHeightGrid();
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
    if (height > 20) color.copy(SNOW);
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
export function createProps(layout: Prop[]): THREE.Group {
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
  const stoneMat = new THREE.MeshLambertMaterial({ color: "#a39d8f", flatShading: true });

  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const leafColor = new THREE.Color();
  const leafTints = ["#3f7a3a", "#4a8a3c", "#356b35", "#5b8f3a"];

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
    const mesh = new THREE.Mesh(boxGeo, stoneMat);
    mesh.position.set(b.x, b.y, b.z);
    mesh.scale.set(b.sx, b.sy, b.sz);
    mesh.rotation.y = b.rotY;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  return group;
}

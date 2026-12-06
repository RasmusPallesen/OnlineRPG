import * as THREE from "three";

/** Grundlæggende low-poly omgivelser: himmel, lys, tåge og jord. */
export function createEnvironment(scene: THREE.Scene) {
  const skyColor = new THREE.Color("#9cc7e8");
  scene.background = skyColor;
  scene.fog = new THREE.Fog(skyColor, 40, 140);

  scene.add(new THREE.HemisphereLight("#cfe6ff", "#5a6b3a", 1.2));

  const sun = new THREE.DirectionalLight("#fff1d6", 2.2);
  sun.position.set(30, 50, 20);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const s = 40;
  Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 150 });
  scene.add(sun);

  // Flad low-poly jord med let støj i højden og vertex-farver.
  const ground = new THREE.PlaneGeometry(200, 200, 60, 60);
  ground.rotateX(-Math.PI / 2);
  const pos = ground.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const grassA = new THREE.Color("#6f9c45");
  const grassB = new THREE.Color("#85ad52");
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    // Hold området omkring spawn fladt (M1 indfører rigtigt terræn med kollision).
    const hill = dist > 25 ? (Math.sin(x * 0.15) + Math.cos(z * 0.12)) * Math.min((dist - 25) / 20, 1) * 1.5 : 0;
    pos.setY(i, hill + (Math.random() - 0.5) * 0.15);
    tmp.copy(grassA).lerp(grassB, Math.random());
    colors.push(tmp.r, tmp.g, tmp.b);
  }
  ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const groundMesh = new THREE.Mesh(
    ground.toNonIndexed(),
    new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  );
  groundMesh.receiveShadow = true;
  scene.add(groundMesh);

  // En håndfuld low-poly træer og sten som pladsholdere.
  const trunkMat = new THREE.MeshLambertMaterial({ color: "#7a5230", flatShading: true });
  const leafMat = new THREE.MeshLambertMaterial({ color: "#3f7a3a", flatShading: true });
  const rockMat = new THREE.MeshLambertMaterial({ color: "#8c8c88", flatShading: true });
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.35, 2, 6);
  const leafGeo = new THREE.ConeGeometry(1.6, 3.5, 7);
  const rockGeo = new THREE.DodecahedronGeometry(0.8, 0);

  const rng = mulberry32(1337);
  for (let i = 0; i < 60; i++) {
    const angle = rng() * Math.PI * 2;
    const r = 14 + rng() * 40;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (rng() < 0.75) {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 1;
      const leaves = new THREE.Mesh(leafGeo, leafMat);
      leaves.position.y = 3.4;
      tree.add(trunk, leaves);
      tree.scale.setScalar(0.8 + rng() * 0.6);
      tree.position.set(x, 0, z);
      tree.traverse((o) => (o.castShadow = true));
      scene.add(tree);
    } else {
      const rock = new THREE.Mesh(rockGeo, rockMat);
      rock.position.set(x, 0.3, z);
      rock.rotation.set(rng() * 3, rng() * 3, rng() * 3);
      rock.scale.setScalar(0.6 + rng() * 0.9);
      rock.castShadow = true;
      scene.add(rock);
    }
  }
}

/** Lille deterministisk PRNG, så verden ser ens ud for alle. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

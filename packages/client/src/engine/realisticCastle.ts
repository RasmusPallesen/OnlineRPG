import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { loadRealisticCastle } from "./assets";

/** Spejle tegner scenen en gang til hver; kun de nærmeste spejler, de andre viser det mørke glas. */
const MIRROR_MAX = 2;
const MIRROR_RANGE = 18;
/** Spejlbilledets opløsning i forhold til skærmen. */
const MIRROR_RES = 0.75;
/** Glasset er 3,2 m højt med en bue øverst; spejlet dækker rektanglet under buen (2,7 m). */
const MIRROR_RECT = 2.7 / 3.2;

/** Etager med en pakket Blender-model (public/models/realistic/castle_<etage>.glb); de andre viser kasserne. */
export const REALISTIC_CASTLE_FLOORS: ReadonlySet<string> = new Set(["ground", "dungeon"]);

/**
 * En etage af Vampyrfyrstens slot i den realistiske stil: gulv, mure, inventar og fakkelholdere som én model
 * fra Blender, bygget ud fra samme layout som kollisionen (castle.ts, castleWalls.ts, castleFurniture.ts; se
 * docs/design/07-grafik-og-blender.md). Byggesættets gentagelser er GPU-instanser. Flammerne og lyset tegnes
 * af createTorches.
 */
export function createRealisticCastle(floor: string): THREE.Group {
  const group = new THREE.Group();
  group.name = `realistic-castle:${floor}`;
  void loadRealisticCastle(floor).then((scene) => {
    // Klonen deler geometri med den gemte model.
    const model = scene.clone();
    const glass: Glass[] = [];
    model.updateMatrixWorld(true);
    model.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      // Stor og statisk: modtager skygger, kaster ingen.
      mesh.receiveShadow = true;
      mesh.castShadow = false;
      const mat = mesh.material as THREE.Material;
      if (mat?.name !== "Spejl") return;
      // Spejlglassets placeringer (et pr. instans). Pakningen kvantiserer punkterne og lægger skalaen i
      // matricen, så rektanglet regnes ud fra geometrien i verdenskoordinater.
      const inst = mesh as THREE.InstancedMesh;
      const count = inst.isInstancedMesh ? inst.count : 1;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Matrix4();
        if (inst.isInstancedMesh) inst.getMatrixAt(i, m);
        const g = glassFrom(mesh.geometry, m.premultiply(mesh.matrixWorld));
        if (g) glass.push(g);
      }
    });
    group.add(model);
    if (glass.length) group.add(createMirrors(glass));
  });
  return group;
}

interface Glass {
  center: THREE.Vector3;
  normal: THREE.Vector3;
  up: THREE.Vector3;
  width: number;
  height: number;
}

/** Glassets rektangel i verden: midte, normal (ud i rummet), op, bredde og højde under buen. */
function glassFrom(geometry: THREE.BufferGeometry, world: THREE.Matrix4): Glass | null {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const c = box.getCenter(new THREE.Vector3());
  const half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
  const cw = c.clone().applyMatrix4(world);
  const axes = [0, 1, 2].map((k) => {
    const d = new THREE.Vector3().setComponent(k, half.getComponent(k));
    return c.clone().add(d).applyMatrix4(world).sub(cw);
  });
  const thin = axes.reduce((a, b, k) => (b.length() < axes[a]!.length() ? k : a), 0);
  const rest = axes.filter((_, k) => k !== thin);
  const vert = Math.abs(rest[0]!.y) > Math.abs(rest[1]!.y) ? rest[0]! : rest[1]!;
  const side = vert === rest[0] ? rest[1]! : rest[0]!;
  const normalAttr = geometry.getAttribute("normal");
  if (!normalAttr) return null;
  const n = new THREE.Vector3().fromBufferAttribute(normalAttr, 0);
  n.applyMatrix3(new THREE.Matrix3().getNormalMatrix(world)).normalize();
  const up = vert.clone().normalize();
  if (up.y < 0) up.negate();
  const height = vert.length() * 2;
  const rect = height * MIRROR_RECT;
  // Rektanglet står på glassets underkant og ligger en smule foran glasset.
  const center = cw.clone().addScaledVector(up, rect / 2 - height / 2).addScaledVector(n, 0.01);
  return { center, normal: n, up, width: side.length() * 2, height: rect };
}

/**
 * Spejle man kan se sig selv i: et Reflector-plan foran glasset i hvert spejl. Et usynligt hjælpeobjekt vælger
 * hvert billede de MIRROR_MAX nærmeste spejle i synsfeltet inden for MIRROR_RANGE; resten skjules, så det
 * mørke glas bag dem ses.
 */
function createMirrors(placements: Glass[]): THREE.Group {
  const mirrors = new THREE.Group();
  mirrors.name = "castle-mirrors";
  const items = placements.map((gl) => {
    const geometry = new THREE.PlaneGeometry(gl.width, gl.height);
    const r = new Reflector(geometry, { textureWidth: 256, textureHeight: 256, color: 0x9a9a9a, clipBias: 0.003 });
    // Planets +Z er spejlets normal, +Y op.
    const x = new THREE.Vector3().crossVectors(gl.up, gl.normal).normalize();
    r.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, gl.up, gl.normal));
    r.position.copy(gl.center);
    r.visible = false;
    // Den realistiske pipeline tegner scenen igen med et normal-materiale (GTAO); spejlet må kun tegne sit billede
    // i den almindelige tegning, ellers overskrives det af normalerne.
    const reflect = r.onBeforeRender.bind(r);
    r.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
      if (scene.overrideMaterial) return;
      reflect(renderer, scene, camera, geometry, material, group);
    };
    mirrors.add(r);
    return { r, center: gl.center, normal: gl.normal, radius: Math.hypot(gl.width, gl.height) / 2 };
  });
  // Tom geometri uden frustum-test: onBeforeRender kaldes hvert billede, også når spejlene er skjult.
  const chooser = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  chooser.frustumCulled = false;
  const tmp = new THREE.Vector3();
  const frustum = new THREE.Frustum();
  const view = new THREE.Matrix4();
  const sphere = new THREE.Sphere();
  const own = new Set<THREE.WebGLRenderTarget>(items.map((it) => it.r.getRenderTarget()));
  const buffer = new THREE.Vector2();
  chooser.onBeforeRender = (renderer, _scene, camera) => {
    // Spejlenes egne billeder (tegnet til deres render targets) må ikke vælge om.
    const target = renderer.getRenderTarget();
    if (target && own.has(target as THREE.WebGLRenderTarget)) return;
    const eye = camera.getWorldPosition(tmp);
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const near = items
      // Afstand delt med, hvor direkte man ser på spejlet: spejle set fra siden viser mindre.
      .map((it) => ({ it, d: it.center.distanceTo(eye), s: it.center.distanceTo(eye) / Math.max(0.15, eye.clone().sub(it.center).normalize().dot(it.normal)) }))
      // Kun spejle i synsfeltet, som kameraet står foran.
      .filter(({ it, d }) => {
        if (d > MIRROR_RANGE || eye.clone().sub(it.center).dot(it.normal) <= 0) return false;
        sphere.set(it.center, it.radius);
        return frustum.intersectsSphere(sphere);
      })
      .sort((a, b) => a.s - b.s)
      .slice(0, MIRROR_MAX)
      .map(({ it }) => it);
    // Spejlets billede er hele skærmbilledet set fra det spejlede kamera (spejlet fylder en del af det), så
    // opløsningen følger skærmen.
    renderer.getDrawingBufferSize(buffer).multiplyScalar(MIRROR_RES);
    for (const it of items) {
      it.r.visible = near.includes(it);
      const rt = it.r.getRenderTarget();
      if (it.r.visible && (rt.width !== Math.round(buffer.x) || rt.height !== Math.round(buffer.y))) rt.setSize(Math.round(buffer.x), Math.round(buffer.y));
    }
  };
  mirrors.add(chooser);
  return mirrors;
}

import * as THREE from "three";
import { ROCK_RADIUS, VALLEY_TILE, VALLEY_TREES, hash2, rockCenterY, valleyTile, type Prop, type ValleyTree } from "@onlinerpg/shared";
import { TREE_LODS, TREE_SHAPES, growTree, meshTree, type TreeSpecies } from "./fractalTree";
import { HEIGHT, toGeometry, treeMaterials, treeUniforms, withCrownShade } from "./treeField";
import { bakeImpostors, impostorMaterial, type ImpostorAtlas, type ImpostorSource } from "./treeImpostor";
import { landTint } from "./valleyMaps";
import { barkTiled, rockMaterial } from "./valleyMaterials";
import { loadModel } from "./realisticWorld";
import { FOREST_REACH } from "./valleyTerrain";

/**
 * Dalens skov. Træerne sås i felter på 64 m omkring kameraet. De nærmeste er rigtige træer i tre detaljetrin; længere
 * ude er de billeder (treeImpostor.ts), og yderst er skoven en farve på jorden (valleyTerrain.ts).
 */

const VARIANTS = 3;
/** Detaljetrin efter afstand (m); efter det sidste overtager billederne. */
const LOD = [20, 46, 112] as const;
/** Så mange træer pr. form og detaljetrin er der plads til. */
const ROOM = [40, 110, 420] as const;
const ROCKS = ["Rock_Medium_1", "Rock_Medium_2", "Rock_Medium_3"];
const ROCK_REACH = 190;
/** Så langt (m) flytter kameraet sig, før træerne fordeles igen. */
const REFRESH = 1.5;
/** Tal pr. kort: sted og skala, mål, art og drejning, farve. */
const CARD = 13;

interface Tree {
  x: number;
  y: number;
  z: number;
  form: number;
  scale: number;
  matrix: THREE.Matrix4;
  tint: THREE.Color;
}
interface Tile {
  x: number;
  z: number;
  trees: Tree[];
  rocks: THREE.Matrix4[];
  cards: Float32Array | null;
}

/** Hvor meget løvet følger farvemasken, og artens egen tone. */
const LEAF_TONE: Record<ValleyTree, readonly [number, number, number]> = { oak: [1, 0.98, 0.9], beech: [1.02, 1.1, 0.82], willow: [1.12, 1.12, 0.86], spruce: [0.86, 0.92, 0.98], pine: [0.98, 0.98, 0.94] };

export class ValleyForest {
  readonly object = new THREE.Group();
  private readonly forms: Array<{ height: number; levels: THREE.InstancedMesh[][] }> = [];
  private readonly tiles = new Map<string, Tile>();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly rocks: THREE.InstancedMesh[][] = [];
  private readonly barks = new Map<TreeSpecies, THREE.MeshStandardMaterial>();
  private readonly stone = rockMaterial();
  private atlas: ImpostorAtlas | null = null;
  private cards: THREE.Mesh | null = null;
  private readonly chosenAt = new THREE.Vector3(Infinity, 0, 0);
  private readonly uniforms = { ...treeUniforms, uNear: { value: new THREE.Vector4(0, 0, 0, LOD[2]) }, uReach: { value: FOREST_REACH } };
  private changed = false;
  private wait = 0;
  private disposed = false;
  private readonly ring: Array<{ dx: number; dz: number; d: number }> = [];
  readonly ready: Promise<void>;

  constructor(private readonly renderer: THREE.WebGLRenderer, fixed: readonly Prop[]) {
    this.object.name = "valley-forest";
    const n = Math.ceil(FOREST_REACH / VALLEY_TILE);
    for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) this.ring.push({ dx, dz, d: Math.hypot(dx, dz) * VALLEY_TILE });
    this.ring.sort((a, b) => a.d - b.d);
    this.ready = this.build(fixed);
  }

  private async build(fixed: readonly Prop[]) {
    const sources: ImpostorSource[] = [];
    for (const species of VALLEY_TREES) {
      for (let v = 0; v < VARIANTS; v++) {
        // Luft mellem arterne, så indlæsningen ikke fryser billedet i ét stykke.
        await new Promise((r) => setTimeout(r));
        if (this.disposed) return;
        sources.push(this.addForm(species, v));
      }
    }
    this.atlas = bakeImpostors(this.renderer, sources);
    this.cards = this.createCards(this.atlas);
    this.object.add(this.cards);
    this.tiles.set("fixed", this.plant([...fixed], 0, 0));
    this.changed = true;
    this.chosenAt.x = Infinity;
    const models = await Promise.all(ROCKS.map(loadModel));
    if (this.disposed) return;
    for (const model of models)
      this.rocks.push(
        model.parts.map((part) => {
          const mesh = this.instanced(part.geometry, this.stone, 500, false);
          mesh.userData.local = part.matrix;
          return mesh;
        }),
      );
    this.chosenAt.x = Infinity;
  }

  private addForm(species: TreeSpecies, variant: number): ImpostorSource {
    const shape = TREE_SHAPES[species];
    const seed = 11 + variant * 101;
    const skeleton = growTree(shape, seed);
    const { bark: young, leaves } = treeMaterials(species);
    let bark = this.barks.get(species);
    if (!bark) this.barks.set(species, (bark = barkTiled(young as THREE.MeshStandardMaterial)));
    let source: ImpostorSource | null = null;
    const levels = TREE_LODS.map((_, lod) => {
      const mesh = meshTree(shape, skeleton, seed, lod);
      const foliage = toGeometry(mesh.leaves);
      foliage.computeBoundingBox();
      const crown = foliage.boundingBox!;
      const wood = withCrownShade(toGeometry(mesh.wood), crown);
      withCrownShade(foliage, crown);
      if (lod === 1) source = { wood, foliage, bark, leaves: leaves as THREE.MeshStandardMaterial };
      // De fjerneste kaster ingen skygge: de står uden for skyggekortet.
      return [this.instanced(wood, bark, ROOM[lod]!, true, lod < 2), this.instanced(foliage, leaves, ROOM[lod]!, true, lod < 2)];
    });
    this.forms.push({ height: skeleton.height, levels });
    return source!;
  }

  private instanced(geometry: THREE.BufferGeometry, material: THREE.Material, room: number, own: boolean, shadow = true): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geometry, material, room);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    mesh.userData.own = own;
    this.meshes.push(mesh);
    this.object.add(mesh);
    return mesh;
  }

  /** Træerne og stenene i et felt med alt, der skal bruges for at tegne dem. */
  private plant(props: readonly Prop[], x: number, z: number): Tile {
    const tile: Tile = { x, z, trees: [], rocks: [], cards: null };
    const up = new THREE.Vector3(0, 1, 0);
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    for (const p of props) {
      if (p.kind === "rock") {
        q.setFromAxisAngle(up, p.rotY);
        tile.rocks.push(new THREE.Matrix4().compose(pos.set(p.x, rockCenterY(p) - ROCK_RADIUS * p.scale * 0.6, p.z), q, scl.setScalar(p.scale * 0.95)));
      }
      if (p.kind !== "tree" || !p.species) continue;
      const species = p.species as ValleyTree;
      const r = hash2(Math.round(p.x * 10), Math.round(p.z * 10), 5);
      const form = VALLEY_TREES.indexOf(species) * VARIANTS + Math.floor(r * VARIANTS);
      const s = (HEIGHT[species] * p.scale) / this.forms[form]!.height;
      const own = LEAF_TONE[species];
      const land = landTint(p.x, p.z, 0, 0, 0);
      const light = 0.84 + 0.3 * hash2(Math.round(p.x * 10), Math.round(p.z * 10), 6);
      const tint = new THREE.Color(...([0, 1, 2].map((c) => own[c]! * light * (0.35 + 0.65 * land[c]!)) as [number, number, number]));
      tile.trees.push({ x: p.x, y: p.y - 0.15, z: p.z, form, scale: s, matrix: new THREE.Matrix4().compose(pos.set(p.x, p.y - 0.15, p.z), q.setFromAxisAngle(up, p.rotY), scl.setScalar(s)), tint });
    }
    const frames = this.atlas!.frames;
    tile.cards = new Float32Array(tile.trees.length * CARD);
    tile.trees.forEach((t, i) => {
      const f = frames[t.form]!;
      const rotY = Math.atan2(t.matrix.elements[8]!, t.matrix.elements[10]!);
      tile.cards!.set([t.x, t.y, t.z, t.scale, f.half, f.low, f.height, 0, t.form, rotY, t.tint.r, t.tint.g, t.tint.b], i * CARD);
    });
    return tile;
  }

  private createCards(atlas: ImpostorAtlas): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = 0;
    const material = impostorMaterial(atlas, this.uniforms);
    material.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(g, material);
    mesh.name = "tree-cards";
    mesh.frustumCulled = false;
    return mesh;
  }

  private fillCards() {
    const g = this.cards!.geometry as THREE.InstancedBufferGeometry;
    let total = 0;
    for (const t of this.tiles.values()) total += t.trees.length;
    let buffer = (g.getAttribute("place") as THREE.InterleavedBufferAttribute | undefined)?.data as THREE.InstancedInterleavedBuffer | undefined;
    if (!buffer || buffer.count < total) {
      // Lidt luft, så bufferen sjældent skal laves om.
      g.dispose();
      buffer = new THREE.InstancedInterleavedBuffer(new Float32Array(Math.ceil(total * 1.35 + 500) * CARD), CARD);
      buffer.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute("place", new THREE.InterleavedBufferAttribute(buffer, 4, 0));
      g.setAttribute("frame", new THREE.InterleavedBufferAttribute(buffer, 4, 4));
      g.setAttribute("kind", new THREE.InterleavedBufferAttribute(buffer, 2, 8));
      g.setAttribute("tone", new THREE.InterleavedBufferAttribute(buffer, 3, 10));
    }
    let at = 0;
    for (const t of this.tiles.values()) {
      (buffer.array as Float32Array).set(t.cards!, at);
      at += t.cards!.length;
    }
    buffer.clearUpdateRanges();
    buffer.addUpdateRange(0, at);
    buffer.needsUpdate = true;
    g.instanceCount = total;
  }

  /** Kaldes hver frame; nye felter sås i højst `budget` millisekunder. */
  update(time: number, camera: THREE.Vector3, wind: number, day: number, dt: number, budget: number) {
    treeUniforms.uTreeTime.value = time;
    treeUniforms.uTreeWind.value = wind;
    treeUniforms.uTreeDay.value = day;
    if (!this.cards) return;
    const cx = Math.floor(camera.x / VALLEY_TILE);
    const cz = Math.floor(camera.z / VALLEY_TILE);
    const until = performance.now() + budget;
    let near = false;
    for (const r of this.ring) {
      if (r.d > FOREST_REACH) break;
      const key = `${cx + r.dx},${cz + r.dz}`;
      if (this.tiles.has(key)) continue;
      this.tiles.set(key, this.plant(valleyTile(cx + r.dx, cz + r.dz), (cx + r.dx + 0.5) * VALLEY_TILE, (cz + r.dz + 0.5) * VALLEY_TILE));
      this.changed = true;
      near ||= r.d < LOD[2] + VALLEY_TILE;
      if (performance.now() > until) break;
    }
    this.wait -= dt;
    if (this.changed && this.wait <= 0) {
      for (const [key, t] of this.tiles) if (key !== "fixed" && Math.hypot(t.x - camera.x, t.z - camera.z) > FOREST_REACH + 3 * VALLEY_TILE) this.tiles.delete(key);
      this.fillCards();
      this.changed = false;
      this.wait = 0.3;
    }
    if (!near && this.chosenAt.distanceTo(camera) < REFRESH) return;
    this.chosenAt.copy(camera);
    this.uniforms.uNear.value.set(camera.x, camera.z, 0, LOD[2]);
    this.choose(camera);
  }

  private choose(camera: THREE.Vector3) {
    for (const m of this.meshes) m.count = 0;
    const m4 = new THREE.Matrix4();
    for (const [key, tile] of this.tiles) {
      const d = key === "fixed" ? 0 : Math.hypot(tile.x - camera.x, tile.z - camera.z) - VALLEY_TILE * 0.71;
      if (d > ROCK_REACH) continue;
      for (const m of tile.rocks) {
        // Modellen følger stenens plads, så den er den samme, uanset hvilke felter der er i nærheden.
        const parts = this.rocks[Math.floor(hash2(Math.round(m.elements[12]! * 10), Math.round(m.elements[14]! * 10), 8230) * ROCKS.length)];
        if (!parts || Math.hypot(m.elements[12]! - camera.x, m.elements[14]! - camera.z) > ROCK_REACH) continue;
        for (const mesh of parts) if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, m4.multiplyMatrices(m, mesh.userData.local as THREE.Matrix4));
      }
      if (d > LOD[2]) continue;
      for (const t of tile.trees) {
        const away = Math.hypot(t.x - camera.x, t.z - camera.z);
        // Samme grænse som i kortenes shader, så et træ aldrig mangler og aldrig står dobbelt.
        if (away >= LOD[2]) continue;
        let lod = away < LOD[0] ? 0 : away < LOD[1] ? 1 : 2;
        const { levels } = this.forms[t.form]!;
        while (lod < 2 && levels[lod]![0]!.count >= ROOM[lod]!) lod++;
        const [wood, leaves] = levels[lod]!;
        if (wood!.count >= ROOM[lod]!) continue;
        wood!.setMatrixAt(wood!.count++, t.matrix);
        leaves!.setColorAt(leaves!.count, t.tint);
        leaves!.setMatrixAt(leaves!.count++, t.matrix);
      }
    }
    for (const m of this.meshes) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, m.count * 16);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  dispose() {
    this.disposed = true;
    for (const m of this.meshes) {
      if (m.userData.own) m.geometry.dispose();
      m.dispose();
    }
    if (this.cards) {
      this.cards.geometry.dispose();
      (this.cards.material as THREE.Material).dispose();
    }
    for (const b of this.barks.values()) b.dispose();
    this.stone.dispose();
    this.atlas?.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

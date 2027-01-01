import * as THREE from "three";
import { ROCK_RADIUS, hash2, valleyNoise, type Prop } from "@onlinerpg/shared";
import { loadModel } from "./realisticWorld";
import type { Land } from "./land";
import { VALLEY_LAND } from "./valleyLand";
import { boulderMaterial } from "./valleyMaterials";
import { dropWakes, wakeMesh, type Obstacle } from "./valleyWakes";

/**
 * Dalens sten: fotoscannede kampesten (scripts/realistic-rocks.ts), der ligger en tredjedel nede i jorden og læner
 * sig med skrænten. Omkring dem og langs vandløbene ligger småsten, som kun er pynt. Shaderen lader jord, græs og mos
 * krybe op ad foden (valleyMaterials.ts).
 */
const FORMS = ["rock01", "rock02", "rock04", "rock06", "rock07", "rock10", "rock11", "rock12"];
/** Detaljetrin efter afstand i forhold til stenens radius. */
const DETAIL = [16, 48];
const REACH = 210;
const RUBBLE_REACH = 58;
const ROOM = [60, 220, 700];
const REFRESH = 2;

type Rock = Extract<Prop, { kind: "rock" }>;

interface Stone {
  form: number;
  r: number;
  x: number;
  z: number;
  matrix: THREE.Matrix4;
  /** Jordens højde ved stenen, dens hældning (x, z) og vandspejlet. */
  foot: readonly [number, number, number, number];
  /** Jordens farvetone og hvor fugtigt og skygget stedet er. */
  land: readonly [number, number, number, number];
}
interface Tile {
  x: number;
  z: number;
  props: readonly Rock[];
  stones: Stone[] | null;
  rubble: Stone[] | null;
  wakes: THREE.InstancedMesh | null;
}

export class ValleyRocks {
  readonly object = new THREE.Group();
  private readonly forms: THREE.InstancedMesh[][] = [];
  private readonly tiles = new Map<string, Tile>();
  private readonly materials: THREE.Material[] = [];
  private readonly at = new THREE.Vector3(Infinity, 0, 0);
  private changed = false;
  private disposed = false;

  constructor(private readonly land: Land = VALLEY_LAND) {
    this.object.name = "valley-rocks";
    void this.load();
  }

  private async load() {
    const model = await loadModel("../boulders");
    if (this.disposed) return;
    const own = new Map<THREE.Material, THREE.Material>();
    for (const form of FORMS)
      this.forms.push(
        ROOM.map((room, lod) => {
          const part = model.parts.find((p) => p.name === `${form}_${lod}`)!;
          let material = own.get(part.material);
          if (!material) {
            own.set(part.material, (material = boulderMaterial(part.material as THREE.MeshStandardMaterial)));
            this.materials.push(material);
          }
          const g = new THREE.BufferGeometry();
          for (const [name, a] of Object.entries(part.geometry.attributes)) g.setAttribute(name, a);
          g.setIndex(part.geometry.index);
          g.setAttribute("foot", new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4));
          g.setAttribute("land", new THREE.InstancedBufferAttribute(new Float32Array(room * 4), 4));
          const mesh = new THREE.InstancedMesh(g, material, room);
          mesh.userData.local = part.matrix;
          mesh.castShadow = lod < 2;
          mesh.receiveShadow = true;
          mesh.frustumCulled = false;
          mesh.count = 0;
          mesh.visible = false;
          this.object.add(mesh);
          return mesh;
        }),
      );
    this.changed = true;
  }

  add(key: string, props: readonly Prop[], x: number, z: number) {
    this.tiles.set(key, { x, z, props: props.filter((p): p is Rock => p.kind === "rock"), stones: null, rubble: null, wakes: null });
    this.changed = true;
  }

  remove(key: string) {
    dropWakes(this.tiles.get(key)?.wakes ?? null);
    this.tiles.delete(key);
  }

  private stone(x: number, z: number, r: number, turn: number, form: number, seat?: number): Stone {
    const e = Math.max(0.8, r * 0.8);
    const y = this.land.height(x, z);
    const sx = (this.land.height(x + e, z) - this.land.height(x - e, z)) / (2 * e);
    const sz = (this.land.height(x, z + e) - this.land.height(x, z - e)) / (2 * e);
    const steep = Math.hypot(sx, sz);
    // Stenen læner sig med skrænten og ligger dybere, jo stejlere der er, så undersiden aldrig ses.
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(-sx * 0.75, 1, -sz * 0.75).normalize());
    tilt.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
    const matrix = new THREE.Matrix4().compose(new THREE.Vector3(x, (seat ?? y - r * 0.12) - r * Math.min(0.3, (seat === undefined ? 0 : 0.08) + 0.2 * steep), z), tilt, new THREE.Vector3(r, r, r));
    const forest = this.land.forest(x, z);
    const damp = Math.max(forest, 1 - THREE.MathUtils.smoothstep(this.land.shore(x, z, 14), 0, 12));
    return { form, r, x, z, matrix, foot: [y, sx, sz, this.land.water(x, z) ?? -1e4], land: [...this.land.tint(x, z, forest, damp, 0), damp] };
  }

  /** Småsten omkring de store sten og grus og rullesten langs vandløbene. */
  private rubble(tile: Tile): Stone[] {
    const out: Stone[] = [];
    const pick = (k: number, i: number) => hash2(k, i, 8410);
    for (const s of tile.stones!) {
      const k = Math.round(s.x * 10) * 31 + Math.round(s.z * 10);
      const n = Math.round(2 + s.r * 3.2);
      for (let i = 0; i < n; i++) {
        const a = pick(k, i * 4) * Math.PI * 2;
        const d = s.r * (0.95 + 0.9 * pick(k, i * 4 + 1) ** 1.6);
        const r = Math.min(0.42, s.r * (0.07 + 0.2 * pick(k, i * 4 + 2) ** 2));
        if (r > 0.045) out.push(this.stone(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, r, a * 5, Math.floor(pick(k, i * 4 + 3) * FORMS.length)));
      }
    }
    const streams = this.land.streams();
    const half = this.land.tile / 2;
    for (const s of streams) {
      const mid = s.axis === "x" ? tile.x : tile.z;
      for (let k = Math.ceil((mid - half) / 0.7); k * 0.7 < mid + half; k++) {
        const u = k * 0.7;
        if (u < s.from || u > s.to) continue;
        const rapids = s.steepAt(u);
        for (const side of [-1, 1]) {
          const lot = (i: number) => hash2(k * 2 + (side > 0 ? 1 : 0), i, s === streams[0] ? 8420 : 8430);
          const p = s.point(u);
          const slope = s.slopeAt(u);
          const l = Math.hypot(1, slope);
          // Stenene ligger mest ved kanten og i klynger; i fossen også ude i vandet.
          const off = side * (s.halfAt(u) + 1.1 - (1.9 + rapids * 2.4) * lot(1));
          const [ax, az] = s.axis === "x" ? [-slope / l, 1 / l] : [1 / l, -slope / l];
          const [x, z] = [p.x + ax * off, p.z + az * off];
          if (Math.abs(x - tile.x) > half || Math.abs(z - tile.z) > half) continue;
          if (lot(0) > 0.75 * THREE.MathUtils.smoothstep(valleyNoise(x / 9, z / 9, 8440, 2), 0.42, 0.68) + 0.5 * rapids) continue;
          const r = 0.06 + 0.2 * lot(2) ** 2.5 + 0.38 * rapids * lot(3) ** 2;
          out.push(this.stone(x, z, r, lot(4) * 6.28, Math.floor(lot(5) * FORMS.length)));
        }
      }
    }
    return out;
  }

  update(camera: THREE.Vector3) {
    if (this.forms.length === 0) return;
    // Højst ét felt pr. billede, så det ikke hakker.
    for (const t of this.tiles.values()) {
      const d = Math.hypot(t.x - camera.x, t.z - camera.z) - this.land.tile * 0.71;
      if (!t.stones && d < REACH) {
        t.stones = t.props.map((p) => this.stone(p.x, p.z, ROCK_RADIUS * p.scale * 1.05, p.rotY, Math.floor(hash2(Math.round(p.x * 10), Math.round(p.z * 10), 8230) * FORMS.length), p.y));
        this.changed = true;
        break;
      }
      if (t.stones && !t.rubble && d < RUBBLE_REACH) {
        t.rubble = this.rubble(t);
        const wet: Obstacle[] = [...t.stones, ...t.rubble].filter((s) => s.r > 0.16 && s.foot[3] - s.foot[0] > 0.04 && s.foot[3] - s.matrix.elements[13]! < s.r * 0.8).map((s) => ({ x: s.x, z: s.z, r: s.r, force: Math.min(1, 0.55 + s.r * 0.6) }));
        t.wakes = wakeMesh(wet, this.land.streams());
        if (t.wakes) this.object.add(t.wakes);
        this.changed = true;
        break;
      }
    }
    if (!this.changed && this.at.distanceTo(camera) < REFRESH) return;
    this.changed = false;
    this.at.copy(camera);
    this.choose(camera);
  }

  private choose(camera: THREE.Vector3) {
    for (const levels of this.forms) for (const m of levels) m.count = 0;
    const m4 = new THREE.Matrix4();
    const put = (s: Stone, reach: number) => {
      const away = Math.hypot(s.x - camera.x, s.z - camera.z);
      if (away > reach) return;
      let lod = away < 3 + DETAIL[0]! * s.r ? 0 : away < 6 + DETAIL[1]! * s.r ? 1 : 2;
      const levels = this.forms[s.form]!;
      while (lod < 2 && levels[lod]!.count >= ROOM[lod]!) lod++;
      const mesh = levels[lod]!;
      if (mesh.count >= ROOM[lod]!) return;
      const i = mesh.count++;
      mesh.setMatrixAt(i, m4.multiplyMatrices(s.matrix, mesh.userData.local as THREE.Matrix4));
      (mesh.geometry.getAttribute("foot").array as Float32Array).set(s.foot, i * 4);
      (mesh.geometry.getAttribute("land").array as Float32Array).set(s.land, i * 4);
    };
    for (const t of this.tiles.values()) {
      const d = Math.hypot(t.x - camera.x, t.z - camera.z) - this.land.tile * 0.71;
      if (t.wakes) t.wakes.visible = d < RUBBLE_REACH + 40;
      if (d < REACH && t.stones) for (const s of t.stones) put(s, REACH);
      // Små sten forsvinder, før de bliver til enkelte billedpunkter.
      if (d < RUBBLE_REACH && t.rubble) for (const s of t.rubble) put(s, Math.min(RUBBLE_REACH, 14 + s.r * 190));
    }
    for (const levels of this.forms)
      for (const m of levels) {
        m.visible = m.count > 0;
        if (!m.visible) continue;
        for (const [a, size] of [[m.instanceMatrix, 16], [m.geometry.getAttribute("foot"), 4], [m.geometry.getAttribute("land"), 4]] as const) {
          const b = a as THREE.BufferAttribute;
          b.clearUpdateRanges();
          b.addUpdateRange(0, m.count * size);
          b.needsUpdate = true;
        }
      }
  }

  dispose() {
    this.disposed = true;
    for (const key of [...this.tiles.keys()]) this.remove(key);
    for (const levels of this.forms)
      for (const m of levels) {
        m.geometry.dispose();
        m.dispose();
      }
    for (const m of this.materials) m.dispose();
    this.object.clear();
    this.object.removeFromParent();
  }
}

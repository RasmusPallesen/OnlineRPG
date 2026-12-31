import * as THREE from "three";
import { WORKSHOPS, nightOnly, plantsAround, valleyHeight, type Plant, type Skills } from "@onlinerpg/shared";
import { Mason, archMaterial, type V3 } from "./engine/architecture";
import { DARK, IRON, PALE, WOOD, c, cloth, crate, sack } from "./engine/floddalThings";

/** Så langt væk (m) ses urterne, og så langt skal man gå, før de lægges om. */
const HERB_SIGHT = 70;
const REDRAW = 12;
const MAX_HERBS = 220;

type Herb = "yarrow" | "nettle" | "mint" | "mushroom" | "henbane" | "moonflower";
interface Look {
  /** Stænglens højde, antal stængler og bredden af klyngen (m). */
  tall: number;
  stems: number;
  wide: number;
  green: number;
  leaves: number;
  bloom: number;
  /** Blomstens bredde; svampens er hatten. */
  size: number;
  glow?: number;
}
const LOOKS: Record<Herb, Look> = {
  yarrow: { tall: 0.5, stems: 7, wide: 0.24, green: 0x5f7a3c, leaves: 2, bloom: 0xf2eedc, size: 0.1 },
  nettle: { tall: 0.62, stems: 8, wide: 0.26, green: 0x35602c, leaves: 5, bloom: 0x8d9a5a, size: 0.03 },
  mint: { tall: 0.36, stems: 9, wide: 0.28, green: 0x4d8a55, leaves: 4, bloom: 0xb59ad8, size: 0.05 },
  mushroom: { tall: 0.13, stems: 6, wide: 0.22, green: 0xd9cbb0, leaves: 0, bloom: 0x9a5a34, size: 0.13 },
  henbane: { tall: 0.44, stems: 5, wide: 0.2, green: 0x6d7350, leaves: 4, bloom: 0xd9cf86, size: 0.08 },
  moonflower: { tall: 0.4, stems: 5, wide: 0.22, green: 0x3d5f4a, leaves: 3, bloom: 0xdfeaff, size: 0.12, glow: 0x9fc0ff },
};

/** En klynge af en urt: stængler, blade og blomster som ganske få trekanter. */
function herbGeometry(look: Look, seed: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const tint = new THREE.Color();
  const tri = (a: V3, b: V3, d: V3, color: number, shade = 1) => {
    tint.setHex(color).multiplyScalar(shade);
    pos.push(...a, ...b, ...d);
    for (let i = 0; i < 3; i++) col.push(tint.r, tint.g, tint.b);
  };
  let n = seed;
  const rng = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const mushroom = look.leaves === 0;
  for (let i = 0; i < look.stems; i++) {
    const [turn, r] = [rng() * 6.2832, Math.sqrt(rng()) * look.wide];
    const [x, z] = [Math.cos(turn) * r, Math.sin(turn) * r];
    const h = look.tall * (0.65 + rng() * 0.45);
    const top: V3 = [x * 1.25, h, z * 1.25];
    const w = mushroom ? 0.022 : 0.008;
    tri([x - w, 0, z], [x + w, 0, z], top, look.green, 0.7);
    tri([x, 0, z - w], [x, 0, z + w], top, look.green, 0.8);
    for (let k = 0; k < look.leaves; k++) {
      const f = 0.2 + (0.65 * k) / look.leaves;
      const a = rng() * 6.2832;
      const long = look.tall * 0.28 * (1.2 - f);
      const [lx, ly, lz] = [x * (1 + f * 0.25), h * f, z * (1 + f * 0.25)];
      const side: V3 = [lx + Math.cos(a + 0.45) * long * 0.6, ly + 0.02, lz + Math.sin(a + 0.45) * long * 0.6];
      const other: V3 = [lx + Math.cos(a - 0.45) * long * 0.6, ly + 0.02, lz + Math.sin(a - 0.45) * long * 0.6];
      const tip: V3 = [lx + Math.cos(a) * long, ly + 0.05, lz + Math.sin(a) * long];
      tri([lx, ly, lz], side, tip, look.green, 0.9 + rng() * 0.3);
      tri([lx, ly, lz], tip, other, look.green, 0.8 + rng() * 0.3);
    }
    // Skærmen eller hatten: en flad kegle, der ses både oppe- og nedefra.
    const S = 6;
    const size = look.size * (0.7 + rng() * 0.5);
    const drop = mushroom ? size * 0.5 : -size * 0.25;
    for (let k = 0; k < S; k++) {
      const p = (q: number): V3 => [top[0] + Math.cos((q / S) * 6.2832) * size * 0.5, h - drop, top[2] + Math.sin((q / S) * 6.2832) * size * 0.5];
      tri([top[0], h + (mushroom ? size * 0.12 : 0), top[2]], p(k + 1), p(k), look.bloom, 0.85 + (k % 2) * 0.15);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

/** Arbejdsbordene foran mestrenes huse. Ambolten står der i forvejen. */
function buildBenches(m: Mason) {
  const table = (w: number, d: number, h: number) => {
    m.box([w, 0.07, d], [0, h, 0], "boards", PALE, 0);
    for (const x of [-1, 1]) for (const z of [-1, 1]) m.box([0.09, h, 0.09], [x * (w / 2 - 0.1), h / 2, z * (d / 2 - 0.1)], "timber", WOOD);
    m.box([w - 0.2, 0.08, 0.06], [0, h * 0.35, 0], "timber", WOOD, 0);
  };
  const roll = (x: number, y: number, z: number, long: number, r: number, tint: THREE.Color) => {
    m.soft = true;
    for (let k = 0; k < 4; k++) m.box([long, r * 1.42, r * 1.42], [x, y, z], "plaster", tint, 0, 0, 0.85 + k * 0.03);
    m.soft = false;
  };
  for (const w of WORKSHOPS) {
    if (w.craft === "smithing") continue;
    m.place(w.x, valleyHeight(w.x, w.z), w.z, w.rotY);
    switch (w.craft) {
      case "tailoring":
        table(1.9, 0.9, 0.86);
        cloth(m, [[-0.75, 0.905, 0.4], [0.2, 0.905, 0.4], [0.2, 0.905, -0.3], [-0.75, 0.905, -0.3]], c(0x7d5a3a), [0, 1, 0]);
        cloth(m, [[-0.75, 0.9, 0.47], [0.2, 0.9, 0.47], [0.15, 0.45, 0.5], [-0.7, 0.5, 0.5]], c(0x7d5a3a), [0, 0, 1]);
        roll(0.6, 0.98, -0.2, 0.55, 0.12, c(0x6b2f33));
        roll(0.62, 0.97, 0.08, 0.5, 0.1, c(0x3d5570));
        m.beam([0.42, 0.92, 0.3], [0.74, 0.92, 0.38], 0.03, 0.02, IRON);
        crate(m, 1.35, 0, 0.1, 0.45, 0.3, c(0xc9bfa6));
        break;
      case "woodworking":
        table(2.1, 0.7, 0.88);
        m.box([0.3, 0.2, 0.12], [-0.85, 0.82, 0.42], "timber", DARK);
        m.beam([-0.5, 0.97, 0], [0.7, 0.97, 0.05], 0.1, 0.09, PALE);
        m.box([0.26, 0.11, 0.09], [0.3, 1.07, 0.03], "timber", DARK, 0, 0.04);
        for (let i = 0; i < 6; i++) m.beam([1.35 + (i % 3) * 0.15, 0.08 + Math.floor(i / 3) * 0.14, -0.7], [1.35 + (i % 3) * 0.15, 0.08 + Math.floor(i / 3) * 0.14, 0.8], 0.13, 0.13, i % 2 ? WOOD : PALE);
        for (let i = 0; i < 9; i++) m.box([0.09, 0.02, 0.03], [(m.rng() - 0.5) * 1.8, 0.02, 0.5 + m.rng() * 0.4], "boards", PALE, 0, m.rng() * 6);
        break;
      case "jewelcrafting":
        table(1.5, 0.75, 0.86);
        m.lathe(-0.35, 0, [[0.05, 0.9], [0.24, 0.93], [0.24, 0.99], [0.05, 1.01], [0, 1.01]], 14, "ashlar", c(0x8d8b84));
        m.beam([-0.35, 1, 0], [-0.35, 1.22, 0], 0.03, 0.03, IRON);
        m.box([0.36, 0.1, 0.26], [0.35, 0.94, -0.1], "timber", DARK, 0, 0.2);
        for (const [i, tint] of [0x9b2f3a, 0xd9a13a, 0xbcd0e6, 0x7a4fa0].entries()) m.lathe(0.24 + (i % 2) * 0.18, -0.16 + Math.floor(i / 2) * 0.12, [[0.012, 0.99], [0.035, 1.01], [0, 1.045]], 6, "plaster", c(tint));
        m.lathe(0.55, 0.22, [[0.035, 0.9], [0.03, 1.02], [0, 1.02]], 8, "plaster", c(0xe6dcc0));
        break;
      case "alchemy":
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * 6.2832;
          m.lathe(Math.cos(a) * 0.55, Math.sin(a) * 0.55, [[0.13, -0.05], [0.14, 0.1], [0, 0.2]], 6, "rubble", c(0x7f7a68), i);
        }
        m.lathe(0, 0, [[0.4, 0], [0.3, 0.06], [0, 0.09]], 9, "plaster", c(0x1a1512));
        m.lathe(0, 0, [[0.12, 0.3], [0.36, 0.38], [0.44, 0.62], [0.38, 0.86], [0.43, 0.93]], 14, "plaster", c(0x26272a), 0, [0.6, 0.8, 1, 1, 1.2]);
        m.lathe(0, 0, [[0.38, 0.84], [0, 0.84]], 14, "plaster", c(0x4a6a45));
        for (const a of [0.5, 2.6, 4.7]) m.beam([Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85], [0, 1.75, 0], 0.06, 0.06, WOOD);
        m.beam([0, 1.7, 0], [0, 0.95, 0], 0.02, 0.02, IRON);
        crate(m, 1.2, 0, 0.1, 0.42, 0.4, c(0x4d7a3c));
        break;
      case "cooking":
        m.lathe(0, 0, [[0.6, -0.05], [0.62, 0.35], [0.5, 0.4], [0.46, 0.2], [0, 0.18]], 10, "rubble", c(0x8a857a), 0, [0.7, 1, 1, 0.5, 0.4]);
        for (const x of [-0.75, 0.75]) m.beam([x, 0, 0], [x, 1.15, 0], 0.07, 0.07, DARK);
        m.beam([-0.85, 1.1, 0], [0.85, 1.1, 0], 0.05, 0.05, IRON);
        m.lathe(0, 0, [[0.1, 0.5], [0.28, 0.55], [0.32, 0.74], [0.27, 0.9], [0.31, 0.94]], 12, "plaster", c(0x2b2a29), 0, [0.6, 0.9, 1, 1, 1.2]);
        m.lathe(0, 0, [[0.27, 0.86], [0, 0.86]], 12, "plaster", c(0x9a6a34));
        m.beam([0, 1.1, 0], [0, 0.95, 0], 0.02, 0.02, IRON);
        sack(m, 1.2, 0, 0.2, 0.8);
        break;
      case "runecraft":
        table(1.3, 0.8, 0.9);
        m.box([1.1, 0.05, 0.6], [0, 1.02, -0.06], "boards", PALE, 0);
        cloth(m, [[-0.32, 1.055, 0.2], [0.22, 1.055, 0.2], [0.22, 1.055, -0.3], [-0.32, 1.055, -0.3]], c(0xe2d6b4), [0, 1, 0]);
        for (let i = 0; i < 4; i++) m.beam([-0.2, 1.06, 0.1 - i * 0.1], [0.05 + m.rng() * 0.1, 1.06, 0.1 - i * 0.1], 0.012, 0.004, c(0x1d1a30));
        m.lathe(0.42, 0.05, [[0.05, 1.04], [0.055, 1.1], [0.03, 1.13], [0, 1.13]], 8, "plaster", c(0x20223a));
        m.beam([0.42, 1.12, 0.05], [0.5, 1.36, 0.0], 0.02, 0.01, c(0xe8e4da));
        for (let i = 0; i < 4; i++) m.box([0.3, 0.07, 0.22], [-0.95, 0.04 + i * 0.075, 0], "plaster", [c(0x5a2b2b), c(0x2f4a3a), c(0x33405f), c(0x6a5530)][i]!, 0, m.rng() * 0.6);
        break;
    }
  }
}

/** Fagenes ting ude i Dalen (6.162): arbejdsbordene og de urter, man kan plukke. Kun udseende; reglerne er i shared. */
export class WorkViews {
  private readonly group = new THREE.Group();
  private readonly herbs = new Map<Herb, THREE.InstancedMesh>();
  private drawn: { x: number; z: number; key: string } | null = null;

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    scene.add(this.group);
  }

  /** `here` er spillerens sted i Dalen, eller null alle andre steder. */
  update(here: { x: number; z: number } | null, night: boolean, skills: Skills | null) {
    this.group.visible = !!here;
    if (!here) return;
    if (this.herbs.size === 0) this.build();
    const now = Date.now();
    const veins = skills?.crafts?.alchemy?.veins ?? {};
    const key = `${night}|${Object.entries(veins).filter(([, v]) => v.until > now).map(([k]) => k).join()}`;
    if (this.drawn && this.drawn.key === key && Math.hypot(this.drawn.x - here.x, this.drawn.z - here.z) < REDRAW) return;
    this.drawn = { x: here.x, z: here.z, key };
    const near = plantsAround(here, "herbs", 2).filter((q) => Math.hypot(q.x - here.x, q.z - here.z) < HERB_SIGHT && !((veins[q.key]?.until ?? 0) > now));
    for (const [id, mesh] of this.herbs) this.place(mesh, near.filter((q) => q.yields === id && (night || !nightOnly(q.yields))));
  }

  private place(mesh: THREE.InstancedMesh, plants: Plant[]) {
    const at = new THREE.Object3D();
    mesh.count = Math.min(plants.length, MAX_HERBS);
    for (let i = 0; i < mesh.count; i++) {
      const q = plants[i]!;
      at.position.set(q.x, q.y - 0.02, q.z);
      at.rotation.y = (q.x * 7.3 + q.z * 3.1) % 6.2832;
      at.scale.setScalar(1.05 + ((Math.abs(q.x * 13.7 + q.z) % 1) * 0.5));
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private build() {
    const mason = new Mason(6162);
    buildBenches(mason);
    const benches = mason.build(archMaterial());
    benches.castShadow = benches.receiveShadow = true;
    this.group.add(benches);
    for (const [i, id] of (Object.keys(LOOKS) as Herb[]).entries()) {
      const look = LOOKS[id];
      const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85, ...(look.glow ? { emissive: look.glow, emissiveIntensity: 0.22 } : {}) });
      const mesh = new THREE.InstancedMesh(herbGeometry(look, 71 + i * 13), material, MAX_HERBS);
      mesh.count = 0;
      // Instanserne ligger rundt om spilleren, så nettets egen kugle passer ikke.
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.herbs.set(id, mesh);
      this.group.add(mesh);
    }
  }
}

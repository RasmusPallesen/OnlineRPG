import * as THREE from "three";
import { WORKSHOPS, nightOnly, plantsAround, valleyHeight, type Plant, type Skills } from "@onlinerpg/shared";
import { Mason, archMaterial } from "./engine/architecture";
import { DARK, IRON, PALE, WOOD, c, cloth, crate, sack } from "./engine/floddalThings";
import { HERBS, HERB_VARIANTS, herbGeometry, herbMaterial, herbWeather, type Herb } from "./engine/herbs";

/** Så langt væk (m) ses urterne, og så langt skal man gå, før de lægges om. */
const HERB_SIGHT = 70;
const REDRAW = 3;
/** Inden for denne afstand (m) tegnes urterne med alle blade og blomster. */
const HERB_CLOSE = 17;
const MAX_HERBS = 120;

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

interface HerbMesh {
  id: Herb;
  variant: number;
  fine: boolean;
  mesh: THREE.InstancedMesh;
}
/** Nettene bygges først, når der står en af slagsen i nærheden: de 36 tager tilsammen et par hundrede millisekunder. */
const NOTHING = new THREE.BufferGeometry();

/** Fagenes ting ude i Dalen (6.163): arbejdsbordene og de urter, man kan plukke. Kun udseende; reglerne er i shared. */
export class WorkViews {
  private readonly group = new THREE.Group();
  private readonly herbs: HerbMesh[] = [];
  private drawn: { x: number; z: number; key: string } | null = null;

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    scene.add(this.group);
  }

  /** `here` er spillerens sted i Dalen, eller null alle andre steder. */
  update(here: { x: number; z: number } | null, night: boolean, skills: Skills | null) {
    this.group.visible = !!here;
    if (!here) return;
    if (this.herbs.length === 0) this.build();
    const now = Date.now();
    const veins = skills?.crafts?.alchemy?.veins ?? {};
    const key = `${night}|${Object.entries(veins).filter(([, v]) => v.until > now).map(([k]) => k).join()}`;
    if (this.drawn && this.drawn.key === key && Math.hypot(this.drawn.x - here.x, this.drawn.z - here.z) < REDRAW) return;
    this.drawn = { x: here.x, z: here.z, key };
    const near = plantsAround(here, "herbs", 2).flatMap((q) => {
      const away = Math.hypot(q.x - here.x, q.z - here.z);
      return away < HERB_SIGHT && !((veins[q.key]?.until ?? 0) > now) && (night || !nightOnly(q.yields)) ? [{ q, fine: away < HERB_CLOSE }] : [];
    });
    for (const h of this.herbs) this.place(h, near.filter(({ q, fine }) => q.yields === h.id && fine === h.fine && Math.floor(lot(q, 1) * HERB_VARIANTS) === h.variant).map(({ q }) => q));
  }

  /** Hvert billede: vinden i urterne, og hvor stærkt natlyset lyser (`darkness` 0-1). */
  breathe(time: number, wind: number, darkness: number) {
    herbWeather.uHerbTime.value = time;
    herbWeather.uHerbWind.value = wind;
    herbWeather.uHerbNight.value = darkness;
  }

  private place(h: HerbMesh, plants: Plant[]) {
    const { mesh } = h;
    const at = new THREE.Object3D();
    const tint = new THREE.Color();
    mesh.count = Math.min(plants.length, MAX_HERBS);
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    if (mesh.geometry === NOTHING) mesh.geometry = herbGeometry(h.id, h.variant, h.fine);
    for (let i = 0; i < mesh.count; i++) {
      const q = plants[i]!;
      at.position.set(q.x, q.y - 0.02, q.z);
      at.rotation.y = lot(q, 2) * 6.2832;
      at.scale.setScalar(1.05 + lot(q, 3) * 0.5);
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
      const light = 0.86 + lot(q, 4) * 0.24;
      mesh.setColorAt(i, tint.setRGB(light * (0.94 + lot(q, 5) * 0.12), light, light * (0.94 + lot(q, 6) * 0.1)));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }

  private build() {
    const mason = new Mason(6162);
    buildBenches(mason);
    const benches = mason.build(archMaterial());
    benches.castShadow = benches.receiveShadow = true;
    this.group.add(benches);
    for (const id of HERBS) {
      const material = herbMaterial(id);
      for (let variant = 0; variant < HERB_VARIANTS; variant++)
        for (const fine of [true, false]) {
          const mesh = new THREE.InstancedMesh(NOTHING, material, MAX_HERBS);
          mesh.setColorAt(0, new THREE.Color(1, 1, 1));
          mesh.count = 0;
          mesh.visible = false;
          // Instanserne ligger rundt om spilleren, så nettets egen kugle passer ikke.
          mesh.frustumCulled = false;
          mesh.receiveShadow = true;
          mesh.castShadow = fine;
          this.herbs.push({ id, variant, fine, mesh });
          this.group.add(mesh);
        }
    }
  }
}

/** Et fast tal (0-1) ud fra stedet, så planten ser ens ud, hver gang man kommer forbi. */
const lot = (q: Plant, k: number) => Math.abs(Math.sin(q.x * 12.9 + q.z * 78.2 + k * 37.7) * 43758.5) % 1;

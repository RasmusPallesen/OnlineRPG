import * as THREE from "three";
import { ZONES, decodeDoors, doorsIn, type DoorDef, type ZoneId } from "@onlinerpg/shared";
import { Mason, archMaterial, type V3 } from "./engine/architecture";
import { DARK, IRON, WOOD, c } from "./engine/floddalThings";

/** Så længe (s) er en dør om at gå op eller i, og så langt går den op. */
const SWING_SECONDS = 1.1;
const SWING_ANGLE = 1.75;
const BONE = c(0xcfc4a6);

/** Et dørblad med hængslet i x = 0; det går ud langs +x. `outside`: +z er dørens yderside (det andet blad er vendt om). */
function buildLeaf(m: Mason, d: DoorDef, w: number, outside: boolean) {
  const h = d.height;
  if (d.look === "boards") {
    const n = Math.round(w / 0.3);
    for (let i = 0; i < n; i++) m.box([w / n - 0.012, h - 0.06 - m.rng() * 0.05, 0.08], [((i + 0.5) * w) / n, h / 2, 0], "boards", WOOD);
    for (const y of [0.5, h - 0.5]) m.box([w * 0.94, 0.16, 0.16], [w / 2, y, 0], "timber", DARK, 0);
    m.beam([0.15, 0.55, -0.07], [w - 0.15, h - 0.55, -0.07], 0.13, 0.06, DARK);
  } else if (d.look === "bank") {
    // Tungt egetræ med fyldninger, jernbånd og messingknopper.
    m.box([w - 0.01, h - 0.03, 0.1], [w / 2, h / 2, 0], "boards", c(0x4b3220));
    for (const s of [-1, 1]) {
      for (const x of [0.09, w - 0.09]) m.box([0.17, h - 0.03, 0.05], [x, h / 2, s * 0.07], "timber", c(0x5d3f28));
      for (const y of [0.13, h * 0.36, h * 0.7, h - 0.12]) {
        m.box([w - 0.03, 0.2, 0.05], [w / 2, y, s * 0.072], "timber", c(0x5d3f28), 0);
        m.box([w - 0.05, 0.07, 0.02], [w / 2, y, s * 0.105], "timber", IRON, 0);
        for (let i = 0; i < 6; i++) m.box([0.045, 0.045, 0.03], [0.1 + (i * (w - 0.2)) / 5, y, s * 0.12], "timber", c(0xb08d42), 1, 0);
      }
    }
  } else {
    // Stammer side om side, spidse foroven, med jernbånd og nagler.
    const n = Math.round(w / 0.36);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * w) / n;
      const top = h - 0.42 - m.rng() * 0.12;
      m.lathe(x, 0, [[(w / n) * 0.52, 0.04], [(w / n) * 0.52, top], [0, top + 0.38]], 7, "timber", WOOD, m.rng() * 6, [0.7, 1, 1]);
    }
    for (const y of [0.55, h * 0.5, h - 0.85]) {
      for (const s of [-1, 1]) {
        m.box([w * 0.98, 0.18, 0.04], [w / 2, y, s * 0.21], "timber", IRON, 0);
        for (let i = 0; i < n; i++) m.box([0.07, 0.07, 0.04], [((i + 0.5) * w) / n, y, s * 0.24], "timber", c(0x54504a), 1, 0.7);
      }
    }
  }
  // Ringen, man trækker i, på begge sider.
  const ring = (z: number): V3[] => Array.from({ length: 9 }, (_, k): V3 => [w - 0.32 + Math.cos((k / 8) * 6.2832) * 0.13, h * 0.42 + Math.sin((k / 8) * 6.2832) * 0.13, z]);
  for (const s of [-1, 1]) {
    const r = ring(s * (d.look === "gate" ? 0.27 : d.look === "bank" ? 0.16 : 0.12));
    for (let k = 0; k < 8; k++) m.beam(r[k]!, r[k + 1]!, 0.035, 0.035, IRON, "timber", [0, 0, 1]);
  }
  // Låsen sidder kun udvendig: et beslag af ben med et jernskilt og et nøglehul.
  if (!d.key || !outside) return;
  const y = h * 0.42 - 0.42;
  m.box([0.42, 0.52, 0.07], [w - 0.34, y, 0.25], "plaster", BONE, 1);
  m.box([0.32, 0.42, 0.07], [w - 0.34, y, 0.28], "timber", IRON, 0);
  m.box([0.07, 0.07, 0.02], [w - 0.34, y + 0.04, 0.32], "plaster", c(0x050404), 0, 0.8);
  m.box([0.04, 0.12, 0.02], [w - 0.34, y - 0.04, 0.32], "plaster", c(0x050404), 0);
}

interface View {
  def: DoorDef;
  leaves: Array<{ pivot: THREE.Group; side: 1 | -1 }>;
  /** 0 = lukket, 1 = åben. */
  at: number;
  open: boolean;
}

/** Dørene i zonen (6.155): bladene drejer om hængslerne og går indad. Hvad der er åbent, bestemmer serveren. */
export class DoorViews {
  private readonly group = new THREE.Group();
  private views: View[] = [];
  private material: THREE.MeshStandardMaterial | null = null;
  /** Den seneste tilstand; null, indtil rummet har sendt den. */
  private known: ReadonlySet<string> | null = null;

  constructor(
    scene: THREE.Scene,
    private readonly moved: (door: DoorDef, open: boolean) => void,
  ) {
    scene.add(this.group);
  }

  setZone(zone: ZoneId) {
    for (const v of this.views) for (const l of v.leaves) l.pivot.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.group.clear();
    this.views = [];
    this.known = null;
    const defs = doorsIn(zone);
    if (defs.length === 0) return;
    this.material ??= archMaterial();
    defs.forEach((def, n) => {
      const frame = new THREE.Group();
      frame.position.set(def.x, ZONES[zone].height(def.x, def.z), def.z);
      frame.rotation.y = def.rotY;
      const w = def.width / def.leaves;
      const leaves = Array.from({ length: def.leaves }, (_, i) => {
        const side = i === 0 ? 1 : -1;
        const mason = new Mason(900 + n * 7 + i);
        mason.place(0, 0, 0, 0);
        buildLeaf(mason, def, w - 0.006, i === 0);
        const mesh = mason.build(this.material!);
        const pivot = new THREE.Group();
        pivot.position.x = (-side * def.width) / 2;
        // En drejning på 180 grader i stedet for en spejling, så fladerne ikke vender vrangen ud.
        const turn = new THREE.Group();
        turn.rotation.y = side === 1 ? 0 : Math.PI;
        turn.add(mesh);
        pivot.add(turn);
        frame.add(pivot);
        return { pivot, side } as const;
      });
      this.group.add(frame);
      this.views.push({ def, leaves: leaves.map((l) => ({ ...l })), at: 0, open: false });
    });
  }

  isOpen(id: string): boolean {
    return this.known?.has(id) ?? false;
  }

  /** Serverens åbne døre. Ved indgangen står de med det samme rigtigt; senere bevæger de sig og kan høres. */
  setOpen(text: string): ReadonlySet<string> {
    const first = this.known === null;
    this.known = decodeDoors(text);
    for (const v of this.views) {
      const open = this.known.has(v.def.id);
      if (open === v.open) continue;
      v.open = open;
      if (first) v.at = open ? 1 : 0;
      else this.moved(v.def, open);
    }
    return this.known;
  }

  update(dt: number) {
    for (const v of this.views) {
      const to = v.open ? 1 : 0;
      v.at += Math.max(-dt / SWING_SECONDS, Math.min(dt / SWING_SECONDS, to - v.at));
      const ease = v.at * v.at * (3 - 2 * v.at);
      for (const l of v.leaves) l.pivot.rotation.y = l.side * ease * SWING_ANGLE;
    }
  }
}

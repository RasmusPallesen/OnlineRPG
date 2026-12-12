import { describe, expect, it } from "vitest";
import { CASTLE_FLOORS } from "./castle";
import { castleFurniture } from "./castleFurniture";
import type { Prop } from "./layout";

type Block = Extract<Prop, { kind: "block" }>;
interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

/** Kassens grundflade i verden (drejet `rotY`, omskrevet med en akseparallel kasse). */
function footprint(p: Block): Box {
  const c = Math.abs(Math.cos(p.rotY));
  const s = Math.abs(Math.sin(p.rotY));
  const hx = (p.sx / 2) * c + (p.sz / 2) * s;
  const hz = (p.sx / 2) * s + (p.sz / 2) * c;
  return { x0: p.x - hx, z0: p.z - hz, x1: p.x + hx, z1: p.z + hz };
}
const overlaps = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1;

describe("Slottets inventar (stueetagen)", () => {
  const floor = CASTLE_FLOORS.ground;
  const items = castleFurniture("ground").filter((p): p is Block => p.kind === "block");

  it("alt står inde i et rum, fri af murene", () => {
    for (const p of items) {
      const f = footprint(p);
      const room = floor.rooms.find((r) => f.x0 >= r.x0 + 0.6 - 1e-6 && f.x1 <= r.x1 - 0.6 + 1e-6 && f.z0 >= r.z0 + 0.6 - 1e-6 && f.z1 <= r.z1 - 0.6 + 1e-6);
      expect(room, `${p.part} ved (${p.x}, ${p.z})`).toBeDefined();
    }
  });

  it("intet står i vejen for en dør (2 m ind i rummet på begge sider)", () => {
    for (const d of floor.doors) {
      const zone: Box =
        d.axis === "x" ? { x0: d.from - 0.5, x1: d.to + 0.5, z0: d.at - 2.6, z1: d.at + 2.6 } : { x0: d.at - 2.6, x1: d.at + 2.6, z0: d.from - 0.5, z1: d.to + 0.5 };
      for (const p of items) expect(overlaps(footprint(p), zone), `${p.part} ved (${p.x}, ${p.z}) foran døren ${d.a} -> ${d.b}`).toBe(false);
    }
  });

  it("tingene overlapper ikke hinanden", () => {
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i]!;
        const b = items[j]!;
        expect(overlaps(footprint(a), footprint(b)), `${a.part} (${a.x}, ${a.z}) og ${b.part} (${b.x}, ${b.z})`).toBe(false);
      }
    }
  });
});

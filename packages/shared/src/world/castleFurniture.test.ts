import { describe, expect, it } from "vitest";
import { CASTLE_FLOORS } from "./castle";
import { castleFurniture } from "./castleFurniture";
import { generateCastleLayout } from "./castleWalls";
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

describe.each(["ground", "dungeon"] as const)("Slottets inventar (%s)", (floorId) => {
  const floor = CASTLE_FLOORS[floorId];
  const items = castleFurniture(floorId).filter((p): p is Block => p.kind === "block");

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

  it("faklerne sidder på en mur, fri af døre og hinanden", () => {
    const torches = generateCastleLayout(floorId).filter((p) => p.kind === "torch");
    expect(torches.length).toBeGreaterThan(floorId === "ground" ? 30 : 15);
    for (const t of torches) {
      const onWall = floor.rooms.some(
        (r) =>
          (Math.abs(t.z - (r.z0 + 0.6)) < 1e-6 || Math.abs(t.z - (r.z1 - 0.6)) < 1e-6 || Math.abs(t.x - (r.x0 + 0.6)) < 1e-6 || Math.abs(t.x - (r.x1 - 0.6)) < 1e-6) &&
          t.x >= r.x0 && t.x <= r.x1 && t.z >= r.z0 && t.z <= r.z1,
      );
      expect(onWall, `fakkel ved (${t.x}, ${t.z})`).toBe(true);
      for (const d of floor.doors) {
        const along = d.axis === "x" ? t.x : t.z;
        const across = d.axis === "x" ? t.z : t.x;
        const inGap = Math.abs(across - d.at) < 1 && along > d.from - 1 && along < d.to + 1;
        expect(inGap, `fakkel ved (${t.x}, ${t.z}) i døren ${d.a} -> ${d.b}`).toBe(false);
      }
    }
    // To fakler på samme side af en mur står mindst 2 m fra hinanden (ryg mod ryg gennem muren er fint).
    for (let i = 0; i < torches.length; i++)
      for (let j = i + 1; j < torches.length; j++)
        if (torches[i]!.rotY === torches[j]!.rotY) expect(Math.hypot(torches[i]!.x - torches[j]!.x, torches[i]!.z - torches[j]!.z)).toBeGreaterThan(2);
  });
});

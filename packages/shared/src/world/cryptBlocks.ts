import type { Prop } from "./layout";

/**
 * Byggeklodserne til krypterne (crypt.ts og catacombs.ts): mure med åbninger, rum, podier og fakler. Blokkenes `part`
 * siger, hvad de forestiller (Blender-modellen bruger det); kollisionen er kun kasserne.
 */
export const WALL_HEIGHT = 6;
export const WALL_THICK = 1.2;

type Gap = readonly [number, number];

/** Klodserne til et gulv i højden `floor`; `y` kan stadig vælges for den enkelte klods. */
export function cryptBlocks(floor: number) {
  /**
   * En mur (vandret eller lodret) med åbninger. Over hver åbning ligger en
   * overligger 4 m oppe, så den ligner en bue. `y` er murens fod.
   */
  function wall(
    x1: number,
    z1: number,
    x2: number,
    z2: number,
    gaps: readonly Gap[] = [],
    opts: { y?: number; h?: number; part?: string } = {},
  ): Prop[] {
    const y0 = opts.y ?? floor;
    const h = opts.h ?? WALL_HEIGHT;
    const part = opts.part ?? "wall";
    const horizontal = z1 === z2;
    const a = horizontal ? Math.min(x1, x2) : Math.min(z1, z2);
    const b = horizontal ? Math.max(x1, x2) : Math.max(z1, z2);
    const fixed = horizontal ? z1 : x1;
    const sorted = [...gaps].sort((p, q) => p[0] - q[0]);
    const props: Prop[] = [];
    const segment = (from: number, to: number, y: number, height: number, piece: string) => {
      if (to - from < 0.05) return;
      const mid = (from + to) / 2;
      const len = to - from;
      props.push({
        kind: "block",
        x: horizontal ? mid : fixed,
        y,
        z: horizontal ? fixed : mid,
        rotY: 0,
        sx: horizontal ? len : WALL_THICK,
        sy: height,
        sz: horizontal ? WALL_THICK : len,
        part: piece,
      });
    };
    // Murene stikker WALL_THICK/2 ud i enderne, så hjørner lukker.
    let cursor = a - WALL_THICK / 2;
    for (const [g0, g1] of sorted) {
      segment(cursor, g0, y0, h, part);
      segment(g0, g1, y0 + 4, h - 4, "lintel");
      cursor = g1;
    }
    segment(cursor, b + WALL_THICK / 2, y0, h, part);
    return props;
  }

  /** Et rum af fire mure; `gaps` pr. side (n/s/e/w). */
  function room(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    gaps: { n?: Gap[]; s?: Gap[]; e?: Gap[]; w?: Gap[] } = {},
    opts: { y?: number; h?: number; part?: string } = {},
  ): Prop[] {
    return [
      ...wall(x0, z1, x1, z1, gaps.n, opts),
      ...wall(x0, z0, x1, z0, gaps.s, opts),
      ...wall(x1, z0, x1, z1, gaps.e, opts),
      ...wall(x0, z0, x0, z1, gaps.w, opts),
    ];
  }

  const box = (part: string, x: number, z: number, sx: number, sy: number, sz: number, opts: { y?: number; rotY?: number } = {}): Prop => ({
    kind: "block",
    x,
    y: opts.y ?? floor,
    z,
    rotY: opts.rotY ?? 0,
    sx,
    sy,
    sz,
    part,
  });
  const pillar = (x: number, z: number, size = 1.4, height = 5.5, y: number = floor) => box("pillar", x, z, size, height, size, { y });
  const sarcophagus = (x: number, z: number, rotY = 0, y: number = floor) => box("sarcophagus", x, z, 2.6, 1.1, 1.2, { y, rotY });
  const torch = (x: number, z: number, lit = false, y: number = floor): Prop => ({ kind: "torch", x, y, z, rotY: 0, lit });

  /** Et podie med trappe. `stairs` er den side, man går op fra. */
  function dais(x0: number, z0: number, x1: number, z1: number, height: number, stairs: "s" | "n" | "e" | "w", part = "dais"): Prop[] {
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    const props: Prop[] = [box(part, cx, cz, x1 - x0, height, z1 - z0)];
    const steps = Math.round(height / 0.3) - 1;
    const run = 0.7;
    for (let i = 0; i < steps; i++) {
      const h = 0.3 * (i + 1);
      const off = run * (steps - i) - run / 2;
      if (stairs === "s") props.push(box("step", cx, z0 - off, Math.min(x1 - x0, 5), h, run));
      else if (stairs === "n") props.push(box("step", cx, z1 + off, Math.min(x1 - x0, 5), h, run));
      else if (stairs === "w") props.push(box("step", x0 - off, cz, run, h, Math.min(z1 - z0, 5)));
      else props.push(box("step", x1 + off, cz, run, h, Math.min(z1 - z0, 5)));
    }
    return props;
  }

  return { wall, room, box, pillar, sarcophagus, torch, dais };
}

/**
 * Sætter fakler op på den nærmeste mur (højst 3,5 m væk) i et jernophæng; fakler
 * uden en mur i nærheden (fx ved podiet og nede i Kulen) bliver stående ildfade.
 */
export function mountOnWalls(props: Prop[], height: (x: number, z: number) => number): Prop[] {
  const walls = props.filter(
    (p): p is Extract<Prop, { kind: "block" }> => p.kind === "block" && (p.part === "wall" || p.part === "niche" || p.part === "bones"),
  );
  const inWall = (x: number, z: number) =>
    walls.some((w) => {
      const dx = x - w.x;
      const dz = z - w.z;
      const c = Math.cos(w.rotY);
      const s = Math.sin(w.rotY);
      return Math.abs(dx * c - dz * s) < w.sx / 2 && Math.abs(dx * s + dz * c) < w.sz / 2;
    });
  return props.map((t) => {
    if (t.kind !== "torch") return t;
    let best: { d: number; x: number; z: number; rotY: number } | null = null;
    for (const w of walls) {
      if (w.y > t.y + 0.5 || w.y + w.sy < t.y + 4) continue;
      // Murens akser i spillets plan (som three.js' rotation.y).
      const ex = { x: Math.cos(w.rotY), z: -Math.sin(w.rotY) };
      const ez = { x: Math.sin(w.rotY), z: Math.cos(w.rotY) };
      const dx = t.x - w.x;
      const dz = t.z - w.z;
      const lx = dx * ex.x + dz * ex.z;
      const lz = dx * ez.x + dz * ez.z;
      const hx = w.sx / 2;
      const hz = w.sz / 2;
      const margin = 0.7;
      const faces = [
        { out: lz - hz, a: lx, half: hx, along: ex, n: ez, at: hz },
        { out: -lz - hz, a: lx, half: hx, along: ex, n: { x: -ez.x, z: -ez.z }, at: -hz },
        { out: lx - hx, a: lz, half: hz, along: ez, n: ex, at: hx },
        { out: -lx - hx, a: lz, half: hz, along: ez, n: { x: -ex.x, z: -ex.z }, at: -hx },
      ];
      for (const f of faces) {
        if (f.out <= 0 || f.half <= margin) continue;
        const a = Math.max(-f.half + margin, Math.min(f.half - margin, f.a));
        // Punktet på fladen (f.at er afstanden fra midten langs normalen).
        const nAxis = f.along === ex ? ez : ex;
        const px = w.x + f.along.x * a + nAxis.x * f.at;
        const pz = w.z + f.along.z * a + nAxis.z * f.at;
        const d = Math.hypot(t.x - px, t.z - pz);
        if (d > 3.5 || (best && d >= best.d)) continue;
        // Ikke på en flade, der er dækket af en anden mur (hjørner, hvor murene overlapper).
        if (inWall(px + f.n.x * 0.3, pz + f.n.z * 0.3)) continue;
        best = { d, x: px, z: pz, rotY: Math.atan2(f.n.x, f.n.z) };
      }
    }
    if (!best) return t;
    // Gulvet foran muren (ved rampen ned er det ikke anlæggets niveau).
    const y = height(best.x + Math.sin(best.rotY) * 0.5, best.z + Math.cos(best.rotY) * 0.5);
    return { ...t, x: best.x, y, z: best.z, rotY: best.rotY, mount: "wall" as const };
  });
}

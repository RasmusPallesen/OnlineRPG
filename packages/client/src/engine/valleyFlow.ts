import type { Stream } from "@onlinerpg/shared";
import { VALLEY_LAND } from "./valleyLand";

/**
 * Strømmen i dalens vandløb. Vandet får fart, hvor det falder, og beholder noget af den i høllen nedenfor; skummet
 * fra et fald driver med og dør ud. Vandfladen, sten og siv læser de samme tal. Ren matematik uden Three.js.
 */
export type { Stream };

/** Meter (langs aksen) mellem punkterne. */
export const FLOW_STEP = 2;

export interface Flow {
  n: number;
  /** Meter langs vandfladen, også hvor løbet snor sig og falder, så mønstret ikke strækkes i faldene. */
  metres: Float32Array;
  /** Fart på midten (m/s). */
  speed: Float32Array;
  /** Skum, 0-1. */
  foam: Float32Array;
  /** Vandspejlets fald pr. meter. */
  drop: Float32Array;
}

const cache = new WeakMap<Stream, Flow>();

export function streamFlow(s: Stream): Flow {
  const known = cache.get(s);
  if (known) return known;
  const n = Math.floor((s.to - s.from) / FLOW_STEP);
  const table = () => new Float32Array(n + 1);
  const f: Flow = { n, metres: table(), speed: table(), foam: table(), drop: table() };
  let last = s.point(s.from);
  let speed = 0.3;
  let foam = 0;
  for (let i = 0; i <= n; i++) {
    const u = s.from + i * FLOW_STEP;
    const p = s.point(u);
    const ds = Math.hypot(p.x - last.x, p.z - last.z);
    last = p;
    f.metres[i] = (f.metres[i - 1] ?? 0) + Math.hypot(ds, s.levelAt(u) - s.levelAt(Math.max(s.from, u - FLOW_STEP)));
    const run = Math.hypot(1, s.slopeAt(u)) * 2 * FLOW_STEP;
    const drop = Math.max(0, s.levelAt(u - FLOW_STEP) - s.levelAt(u + FLOW_STEP)) / run;
    const calm = 0.26 + 1.1 / s.halfAt(u) + 0.5 * s.steepAt(u);
    speed = Math.max(calm + Math.min(2.6, drop * 5), calm + (speed - calm) * Math.exp(-ds / 9));
    foam = Math.max(Math.min(1, Math.max(0, drop - 0.05) * 2.6), foam * Math.exp(-ds / 5));
    f.speed[i] = Math.min(3, speed);
    f.foam[i] = foam;
    f.drop[i] = drop;
  }
  cache.set(s, f);
  return f;
}

/** Sprøjtet ved foden af et fald (0-1): vandet kommer hurtigt ned og bremses brat. */
export function splashAt(s: Stream, u: number): number {
  const drop = (v: number) => Math.max(0, s.levelAt(v - 1) - s.levelAt(v + 1)) / (2 * Math.hypot(1, s.slopeAt(v)));
  let above = 0;
  for (let d = 0.5; d <= 6; d += 0.5) above = Math.max(above, drop(u - d) * Math.exp(-d / 3));
  return Math.min(1, Math.max(0, above - drop(u) - 0.12) * 1.1);
}

/** Strømmen i et punkt: vandløbet, vandspejlet, retningen (x, z), farten og skummet; null på land og i søen. */
export function flowAt(x: number, z: number, streams: readonly Stream[] = VALLEY_LAND.streams()) {
  for (const s of streams) {
    const hit = s.near(x, z, 14);
    if (!hit || hit.d > hit.half + 0.6) continue;
    const f = streamFlow(s);
    const i = Math.min(f.n, Math.max(0, Math.round((hit.u - s.from) / FLOW_STEP)));
    const slope = s.slopeAt(hit.u);
    const l = Math.hypot(1, slope);
    const edge = Math.min(1, hit.d / hit.half);
    return {
      stream: s,
      u: hit.u,
      level: hit.level,
      x: (s.axis === "x" ? 1 : slope) / l,
      z: (s.axis === "x" ? slope : 1) / l,
      speed: f.speed[i]! * (0.35 + 0.65 * (1 - edge * edge)),
      foam: f.foam[i]!,
    };
  }
  return null;
}

/**
 * Elledansens trin (6.183): én frase, som alle i ringen danser i takt, og som lyset omkring dem følger
 * (engine/fairyRings.ts). Rækkefølgen er: rundt hånd i hånd, ind mod midten med armene løftet, og så snurrer hver
 * anden, mens de andre holder kredsen åben.
 */
const CYCLE = 1.2;
/** Frasens længde i sekunder. */
export const PHRASE = 12 * CYCLE;
/** Sidelæns fart i m/s: den samme som DANCE_SPEED i server/game/territories.ts, så fødderne står fast. */
export const RING_SPEED = 0.8;
/** Hvor langt (m) de løber ind mod midten. */
const INWARD = 0.72;

const smooth = (a: number, b: number, t: number) => {
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};
const wrap = (t: number) => ((t % PHRASE) + PHRASE) % PHRASE;
/** 0 uden for stykket fra a til b (i takter), 1 inde i det. */
const part = (t: number, a: number, b: number, edge = 0.35) => smooth(a * CYCLE, a * CYCLE + edge, t) * (1 - smooth(b * CYCLE - edge, b * CYCLE, t));

/** Hvor samlet ringen er inde ved midten (0-1). */
export const gather = (time: number): number => {
  const t = wrap(time) / CYCLE;
  return smooth(4, 5, t) * (1 - smooth(5.15, 6.6, t));
};
const TURNS = [[6.6, 8.9], [9.1, 11.4]] as const;
/** Hvor langt (grader) den ene halvdel (0 eller 1) har snurret. */
export const twirl = (time: number, half: 0 | 1): number => 360 * smooth(TURNS[half][0], TURNS[half][1], wrap(time) / CYCLE);
/** Hvor meget den ene halvdel snurrer lige nu (0-1). */
export const twirling = (time: number, half: 0 | 1): number => part(wrap(time), TURNS[half][0], TURNS[half][1], 0.6);

type P3 = [number, number, number];
const mix = (list: ReadonlyArray<readonly [P3, number]>): P3 => [0, 1, 2].map((i) => list.reduce((n, [p, w]) => n + p[i]! * w, 0)) as P3;
const mirror = ([x, y, z]: P3): P3 => [-x, y, z];

/** Nøglestillingerne til clips.ts. En fod på jorden driver baglæns i figurens eget rum, så den står stille i verden. */
export function ringDanceKeys(half: 0 | 1) {
  const beat = CYCLE / 4;
  /** Foden på jorden: hvor den blev sat (tid t0), og hvordan kroppen vendte og stod. */
  const planted = (t0: number, side: 1 | -1, count: number) => {
    const at = t0 + beat * 0.5;
    const yaw = (twirl(at, half) * Math.PI) / 180;
    const [x, z] = side === 1 ? [0.06, count % 2 ? 0.05 : -0.08] : [-0.14, -0.03];
    return { x: x * Math.cos(yaw) + z * Math.sin(yaw) - (RING_SPEED * beat) / 2, z: -x * Math.sin(yaw) + z * Math.cos(yaw) + INWARD * gather(at), yaw };
  };
  const foot = (t: number, side: 1 | -1) => {
    const f = step(t, side);
    // I snurret drejer fødderne næsten med kroppen: ellers vikler benene og kjolen sig om hinanden.
    const spin = 0.8 * part(t, TURNS[half][0], TURNS[half][1], 0.3);
    if (spin === 0) return f;
    const yaw = (twirl(t, half) * Math.PI) / 180, x = side * 0.1;
    const blend = (a: number, b: number) => a + (b - a) * spin;
    return {
      ...f, at: [blend(f.at[0], x * Math.cos(yaw)), f.at[1], blend(f.at[2], -x * Math.sin(yaw) + INWARD * gather(t))] as P3, yaw: blend(f.yaw, (yaw * 180) / Math.PI + side * 8),
      knee: [blend(f.knee[0], side * 0.12 * Math.cos(yaw) + Math.sin(yaw)), 0, blend(f.knee[2], Math.cos(yaw) - side * 0.12 * Math.sin(yaw))] as P3,
    };
  };
  const step = (t: number, side: 1 | -1) => {
    // Fødderne skiftes: højre i luften i det første slag, venstre i det næste.
    const from = side === 1 ? beat : 0;
    const count = Math.floor((t - from) / (2 * beat));
    const into = t - from - count * 2 * beat;
    const land = from + count * 2 * beat + beat;
    const to = planted(land, side, count);
    const was = planted(land - 2 * beat, side, count - 1);
    // Over frasens kant er der drejet en hel gang.
    if (was.yaw - to.yaw > Math.PI) was.yaw -= Math.PI * 2;
    const turn = (yaw: number) => ({ yaw: (yaw * 180) / Math.PI + side * 8, knee: [side * 0.12 * Math.cos(yaw) + Math.sin(yaw), 0, Math.cos(yaw) - side * 0.12 * Math.sin(yaw)] as P3 });
    if (into >= beat) return { at: [to.x + RING_SPEED * (into - beat), 0.086, to.z] as P3, pitch: 0, ...turn(to.yaw) };
    const e = into / beat, s = e * e * (3 - 2 * e);
    const x = was.x + RING_SPEED * beat;
    return { at: [x + (to.x - x) * s, 0.086 + 0.06 * Math.sin(e * Math.PI), was.z + (to.z - was.z) * s] as P3, pitch: 14 * Math.sin(e * Math.PI), ...turn(was.yaw + (to.yaw - was.yaw) * s) };
  };
  const n = Math.round(PHRASE / 0.075);
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = (i / n) * PHRASE;
    const sway = Math.sin((t / CYCLE) * 2 * Math.PI), bounce = Math.abs(Math.sin((t / beat) * Math.PI));
    const inward = gather(t);
    const [mine, theirs] = [TURNS[half], TURNS[half ? 0 : 1]];
    const spin = part(t, mine[0], mine[1], 0.45), watch = part(t, theirs[0], theirs[1], 0.5);
    const ring = Math.max(0, 1 - inward - spin - watch);
    // Armene: hånd i hånd, løftet ind mod midten, den ene højt og den anden ude i snurret, og åbne mod den, der snurrer.
    const wave = 0.1 + 0.11 * sway;
    const left: P3 = mix([[[0.62, wave, 0.2], ring], [[0.24, 0.5, 0.26], inward], [[0.14, 0.58, 0.06], spin], [[0.5, 0.3 + 0.08 * sway, 0.22], watch]]);
    const right: P3 = mix([[[0.62, wave, 0.2], ring], [[0.24, 0.5, 0.26], inward], [[0.56, 0.06, 0.06], spin], [[0.5, 0.3 - 0.08 * sway, 0.22], watch]]);
    const fingers = (up: number): P3 => mix([[[1, 0.15, 0.25], ring], [[0.15, 1, 0.35], inward], [up ? [-0.2, 1, 0] : [1, 0.25, 0], spin], [[0.75, 0.6, 0.2], watch]]);
    const palm = (up: number): P3 => mix([[[0, -1, 0.1], ring], [[-0.7, 0.2, 0.6], inward], [up ? [-0.3, 0.2, 1] : [0, -1, 0.2], spin], [[-0.3, 0.3, 1], watch]]);
    const elbow: P3 = [0.6, -0.8, -0.3];
    const yaw = twirl(t, half);
    return {
      t, ease: "lin" as const,
      hip: [0.02 * sway, -0.055 + 0.045 * bounce, INWARD * inward] as P3,
      hipRot: [4 * gather(t + 0.35) - 7 * gather(t - 0.5), yaw + 10 * sway * (1 - spin), 4 * sway * (1 - spin)] as P3,
      spine: [-3 - 9 * inward - 4 * spin, -9 * sway * (1 - spin) + 8 * spin, -6 * sway * (1 - spin) - 5 * spin] as P3,
      head: [-4 - 12 * inward - 6 * spin, 9 * sway * (1 - spin) + 14 * spin, 7 * sway] as P3,
      l: { at: left, fingers: fingers(1), palm: palm(1), elbow, curl: 0.3 },
      r: { at: mirror(right), fingers: mirror(fingers(0)), palm: mirror(palm(0)), elbow: mirror(elbow), curl: 0.3 },
      lf: foot(t, 1), rf: foot(t, -1),
    };
  });
}

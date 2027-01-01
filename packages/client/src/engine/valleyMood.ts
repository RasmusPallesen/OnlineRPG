import type { WeatherLook } from "@onlinerpg/shared";
import type { Air } from "./land";
import { smooth } from "./landCover";
import type { ValleyMaps } from "./valleyMaps";
import type { MoteAmounts } from "./valleyMotes";

/**
 * Stemningen dér, hvor man står: hvor tung skoven er, om man er på en eng, ved vandet eller oppe mod højlandet
 * (hver 0-1). Farvetonen, tågen, partiklerne og lydene læser de samme tal, så de skifter sammen.
 */
export interface PlaceMood {
  forest: number;
  meadow: number;
  water: number;
  highland: number;
  /** Det forladte kloster og kirkegården. */
  ruin?: number;
  /** Områdets egen luft (Ravneskoven). */
  air?: Air;
}

/** Sekunder, stemningen er om at glide det meste af vejen over i en ny. */
const GLIDE_S = 1.8;

export class ValleyMood implements PlaceMood {
  forest = 0;
  meadow = 0;
  water = 0;
  highland = 0;
  ruin = 0;
  air?: Air;
  private fresh = true;

  update(maps: ValleyMaps, x: number, z: number, dt: number) {
    let forest = 0;
    let meadow = 0;
    let shore = 24;
    // Fem punkter, så et enkelt træ eller en sti ikke afgør det.
    for (const [dx, dz] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]] as const) {
      const m = maps.mask(x + dx, z + dz);
      forest += m[0] / 5;
      shore = Math.min(shore, m[2]);
      meadow += maps.cover(x + dx, z + dz)[0] / 5;
    }
    const k = this.fresh ? 1 : 1 - Math.exp(-dt / GLIDE_S);
    this.fresh = false;
    this.forest += (smooth(0.15, 0.75, forest) - this.forest) * k;
    this.meadow += (smooth(0.05, 0.5, meadow) * (1 - smooth(0.2, 0.6, forest)) - this.meadow) * k;
    this.water += (1 - smooth(1, 20, shore) - this.water) * k;
    this.ruin += (maps.land.ruin(x, z) - this.ruin) * k;
    this.highland += (maps.land.highland(x, z) - this.highland) * k;
    const air = maps.land.air?.(x, z);
    if (!air) return;
    if (!this.air) return void (this.air = air);
    for (const key of ["mist", "height", "sight", "saturation", "exposure", "life", "ground"] as const) this.air[key] += (air[key] - this.air[key]) * k;
    for (const key of ["shadow", "highlight"] as const) for (const c of [0, 1, 2] as const) this.air[key][c] += (air[key][c] - this.air[key][c]) * k;
  }
}

/** Hvad der svæver i luften her og nu. `day` er dagslyset (0-1). */
export function moteAmounts(m: PlaceMood, day: number, w: Pick<WeatherLook, "rain" | "wind" | "cover">): MoteAmounts {
  // Regn vasker luften ren.
  const dry = 1 - smooth(0.02, 0.25, w.rain);
  const sunny = day * dry * (1 - 0.6 * smooth(0.5, 1, w.cover));
  const calm = 1 - smooth(0.35, 0.9, w.wind);
  return {
    pollen: sunny * (0.3 + 0.45 * m.meadow + 0.35 * m.forest) * (1 - 0.6 * m.highland),
    seeds: day * dry * (0.08 + 0.75 * m.meadow) * (1 - m.forest) * (1 - 0.7 * m.highland),
    // Uden lys ville bladene kun være sorte pletter.
    leaves: smooth(0.08, 0.5, day) * (0.12 + 0.6 * m.forest) * (0.35 + 0.65 * w.wind + 0.2 * m.forest) * (1 + 1.2 * (m.ruin ?? 0)) * (1 - 0.8 * m.highland),
    fireflies: (1 - smooth(0.05, 0.45, day)) * dry * calm * (0.12 + 0.5 * m.water + 0.35 * m.meadow + 0.25 * m.forest) * (1 - m.highland),
    gnats: dry * calm * m.water * (0.25 + 0.6 * day),
  };
}

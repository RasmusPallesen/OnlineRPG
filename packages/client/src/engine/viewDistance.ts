/**
 * Hvor langt man ser (6.181). Kun Dalen er så stor, at det betyder noget; i de andre zoner lukker tågen før 200 m.
 * "Lang" er det udseende, spillet havde, før valget kom.
 */
export type ViewDistance = "long" | "medium" | "short";

export interface ViewProfile {
  label: string;
  /** Så langt væk (m) tegnes landskabet. */
  sight: number;
  /** Tågen må højst nå så langt (m), så kanten af landskabet ikke ses. */
  fog: number;
  /** De rigtige træers detaljetrin (m); efter det sidste er træerne billeder. */
  trees: readonly [number, number, number];
  /** Monstre og andre spillere. Altid længere end nogen kan skyde. */
  figures: number;
  /** Folk, man kan tale med, og byens øvrige folk. */
  npcs: number;
  folk: number;
}

export const VIEW: Record<ViewDistance, ViewProfile> = {
  long: { label: "Lang", sight: 3600, fog: Infinity, trees: [20, 46, 112], figures: 180, npcs: 80, folk: 75 },
  medium: { label: "Mellem", sight: 800, fog: 760, trees: [15, 34, 80], figures: 120, npcs: 65, folk: 55 },
  short: { label: "Kort", sight: 250, fog: 235, trees: [10, 23, 56], figures: 80, npcs: 50, folk: 40 },
};

export const isViewDistance = (v: unknown): v is ViewDistance => typeof v === "string" && Object.hasOwn(VIEW, v);

/** Himlen er en kuppel omkring kameraet, `radius` stor; den skal være inden for det, der tegnes. */
export const skyScale = (radius: number, sight: number) => Math.min(8, (0.97 * sight) / radius);

/** Kvalitetstrinene. "Høj" er det udseende, spillet havde, før valget kom. */
export type Quality = "low" | "medium" | "high";

export interface QualityProfile {
  label: string;
  /** Højeste opløsning i forhold til skærmens punkter (devicePixelRatio). */
  maxPixelRatio: number;
  /** Kantudjævning (MSAA) i den realistiske stil. */
  msaa: number;
  /** Ambient occlusion: antal prøver, eller 0 for slået fra (så tegnes scenen også én gang mindre). */
  aoSamples: number;
  /** Volumetrisk tåge: antal skridt gennem luften, eller 0 for slået fra. */
  fogSteps: number;
  /** Glød på plateauet. */
  bloom: boolean;
  /** Skyggekortets side i punkter. */
  shadowSize: number;
}

export const QUALITY: Record<Quality, QualityProfile> = {
  low: { label: "Lav", maxPixelRatio: 1, msaa: 2, aoSamples: 0, fogSteps: 0, bloom: false, shadowSize: 1024 },
  medium: { label: "Mellem", maxPixelRatio: 1.25, msaa: 2, aoSamples: 6, fogSteps: 10, bloom: true, shadowSize: 2048 },
  high: { label: "Høj", maxPixelRatio: 2, msaa: 4, aoSamples: 12, fogSteps: 18, bloom: true, shadowSize: 2048 },
};

export const isQuality = (v: unknown): v is Quality => typeof v === "string" && Object.hasOwn(QUALITY, v);

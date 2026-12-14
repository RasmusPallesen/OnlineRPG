import { ATTRIBUTE_IDS, ATTRIBUTE_INFO, type ItemStats } from "@onlinerpg/shared";

/**
 * Kort linje med hvad en genstand (eller alt udstyret samlet) giver, fx
 * "+12 % kraft · +30 rustning · +2 styrke". Tomme værdier springes over.
 */
export function statSummary(stats: Partial<ItemStats> | undefined): string[] {
  if (!stats) return [];
  const out: string[] = [];
  if (stats.power) out.push(`+${stats.power} % kraft`);
  if (stats.armor) out.push(`+${stats.armor} rustning`);
  if (stats.health) out.push(`+${stats.health} liv`);
  for (const a of ATTRIBUTE_IDS) if (stats[a]) out.push(`+${stats[a]} ${ATTRIBUTE_INFO[a].name.toLowerCase()}`);
  return out;
}

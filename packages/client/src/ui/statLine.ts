const STAT_NAMES: Record<string, string> = { power: "% kraft", armor: "rustning", health: "liv", str: "styrke", res: "resiliens", agi: "smidighed", int: "intelligens", wis: "visdom", cha: "karisma" };

/** "+3 styrke · +12 liv" */
export const statLine = (stats: Partial<Record<string, number>>): string =>
  Object.entries(stats)
    .filter(([, v]) => v)
    .map(([k, v]) => `+${v} ${STAT_NAMES[k]}`)
    .join(" · ");

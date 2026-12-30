/** Materialerne til fagene (6.161). De ligger i materialepungen: en tæller pr. slags, så de ikke fylder i tasken. */
export const MATERIAL_IDS = ["copper", "bog_iron", "iron", "silver", "coal", "stone", "quartz", "garnet", "haft", "oil"] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

export interface MaterialDef {
  name: string;
  /** Farven på mærket i vinduerne og på kortet. */
  color: string;
  text: string;
  /** Prisen hos smeden. Det, der ikke har nogen, skal man selv finde. */
  price?: number;
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  copper: { name: "Kobber", color: "#c8733a", text: "Blødt og villigt. Det leder magi, og det tilgiver begyndere." },
  bog_iron: { name: "Myremalm", color: "#8a4b2e", text: "Rustrøde klumper. Sejt jern, når det bliver banket rent." },
  iron: { name: "Jernmalm", color: "#7d8790", text: "Hårdt og ærligt. Det vil være helt varmt, før det giver sig." },
  silver: { name: "Sølv", color: "#cfd6dc", text: "Kræver en rolig hånd. Det beskytter den, der bærer det." },
  coal: { name: "Kul", color: "#2e2c2b", text: "Uden kul er der ingen glød.", price: 3 },
  stone: { name: "Kvadersten", color: "#a39c90", text: "Til sokler, slibesten og alt det, der skal stå længe." },
  quartz: { name: "Bjergkrystal", color: "#dfe9f2", text: "En juvelkunstner vil kunne bruge den." },
  garnet: { name: "Granat", color: "#8e1f35", text: "En gnist af mørkerødt, som sad dybt i åren." },
  haft: { name: "Skæfte", color: "#94683c", text: "Asketræ, høvlet til. Brand har altid nogle stående.", price: 6 },
  oil: { name: "Hærdeolie", color: "#b99a3e", text: "Køler langsommere end vand, så stålet ikke slår sig.", price: 4 },
};

export type Pouch = Partial<Record<MaterialId, number>>;
/** Højst så mange af hver slags. */
export const MAX_MATERIAL = 999;

export const isMaterialId = (v: unknown): v is MaterialId => typeof v === "string" && Object.hasOwn(MATERIALS, v);

export function sanitizePouch(raw: unknown): Pouch {
  const out: Pouch = {};
  if (!raw || typeof raw !== "object") return out;
  for (const id of MATERIAL_IDS) {
    const n = (raw as Record<string, unknown>)[id];
    if (Number.isInteger(n) && (n as number) > 0) out[id] = Math.min(n as number, MAX_MATERIAL);
  }
  return out;
}

export function addMaterial(pouch: Pouch, id: MaterialId, n: number) {
  pouch[id] = Math.min(MAX_MATERIAL, (pouch[id] ?? 0) + n);
}

/** Det første, der mangler, eller null, når pungen dækker det hele `times` gange. */
export function missingMaterial(pouch: Pouch, cost: Pouch, times = 1): MaterialId | null {
  return MATERIAL_IDS.find((id) => (pouch[id] ?? 0) < (cost[id] ?? 0) * times) ?? null;
}

export function spendMaterials(pouch: Pouch, cost: Pouch, times = 1) {
  for (const id of MATERIAL_IDS) {
    const left = (pouch[id] ?? 0) - (cost[id] ?? 0) * times;
    if (left > 0) pouch[id] = left;
    else delete pouch[id];
  }
}

/** "2 kobber og 1 kul" */
export function materialText(pouch: Pouch): string {
  const parts = MATERIAL_IDS.filter((id) => pouch[id]).map((id) => `${pouch[id]} ${MATERIALS[id].name.toLocaleLowerCase("da")}`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} og ${parts.at(-1)}` : (parts[0] ?? "");
}

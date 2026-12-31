/**
 * Materialerne til fagene (6.161 og 6.163). De ligger i materialepungen: en tæller pr. slags, så de ikke fylder i tasken.
 * Rækkefølgen er den, pungen viser.
 */
export const MATERIAL_IDS = [
  "copper", "bog_iron", "iron", "silver", "gold", "coal", "stone", "haft", "oil",
  "quartz", "garnet", "amber", "moonstone", "ruby",
  "pine", "willow", "beech", "oak",
  "hide", "pelt", "sinew", "horn", "bone", "silk", "linen", "thread",
  "yarrow", "nettle", "mint", "mushroom", "henbane", "moonflower", "venom", "aether", "ink",
  "meat", "grain", "roots", "salt",
  "wild_heart", "grave_glow", "war_steel", "elf_tear", "blood_stone", "ever_rime", "odd_luck",
] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

export interface MaterialDef {
  name: string;
  /** Farven på mærket i vinduerne og på kortet. */
  color: string;
  text: string;
  /** Prisen, og hos hvem (fagets værksted). Det, der ikke har nogen, skal man selv finde. */
  price?: number;
  seller?: "smithing" | "tailoring" | "cooking" | "runecraft";
}

export const MATERIALS: Record<MaterialId, MaterialDef> = {
  copper: { name: "Kobber", color: "#c8733a", text: "Blødt og villigt. Det leder magi, og det tilgiver begyndere." },
  bog_iron: { name: "Myremalm", color: "#8a4b2e", text: "Rustrøde klumper. Sejt jern, når det bliver banket rent." },
  iron: { name: "Jernmalm", color: "#7d8790", text: "Hårdt og ærligt. Det vil være helt varmt, før det giver sig." },
  silver: { name: "Sølv", color: "#cfd6dc", text: "Kræver en rolig hånd. Det beskytter den, der bærer det." },
  gold: { name: "Guld", color: "#e2b93b", text: "Små klumper. Røvere, gobliner og orker har altid lidt på sig, og det er sjældent deres eget." },
  coal: { name: "Kul", color: "#2e2c2b", text: "Uden kul er der ingen glød.", price: 3, seller: "smithing" },
  stone: { name: "Kvadersten", color: "#a39c90", text: "Til sokler, slibesten og alt det, der skal stå længe." },
  haft: { name: "Skæfte", color: "#94683c", text: "Asketræ, høvlet til. Brand har altid nogle stående, og en snedker laver dem selv.", price: 6, seller: "smithing" },
  oil: { name: "Hærdeolie", color: "#b99a3e", text: "Køler langsommere end vand, så stålet ikke slår sig. En alkymist kan brygge den.", price: 4, seller: "smithing" },
  quartz: { name: "Bjergkrystal", color: "#dfe9f2", text: "Klar som en kold morgen. Den samler tanken." },
  garnet: { name: "Granat", color: "#8e1f35", text: "En gnist af mørkerødt, som sad dybt i åren." },
  amber: { name: "Rav", color: "#e0912a", text: "Harpiks fra en skov, der stod her før Dalen. Den sidder i gamle træer og i nissernes lommer." },
  moonstone: { name: "Månesten", color: "#b9c8ea", text: "Lygtemændene samler dem i mosen. De lyser kun, når ingen ser det." },
  ruby: { name: "Rubin", color: "#c4122f", text: "Rød som det, vampyrerne lever af." },
  pine: { name: "Fyrretræ", color: "#c99a5b", text: "Let og nemt. Det dufter af harpiks." },
  willow: { name: "Piletræ", color: "#b7a878", text: "Bøjeligt, og det hvisker, når det bliver skåret." },
  beech: { name: "Bøgetræ", color: "#caa27a", text: "Tæt og jævnt. Det slår sig, hvis man skynder sig." },
  oak: { name: "Egetræ", color: "#8a6038", text: "Hårdt og stædigt. Det holder længere end den, der bruger det." },
  hide: { name: "Skind", color: "#a9774a", text: "Hjort, slange og rotte. Skrabet rent og klar til saksen." },
  pelt: { name: "Pels", color: "#7b6652", text: "Tyk underuld fra ulv og bjørn." },
  sinew: { name: "Sene", color: "#d8c9a8", text: "Stærkere end garn, og den strammer, når den tørrer." },
  horn: { name: "Horn", color: "#c9b48c", text: "Tak og tand. Til knapper, håndtag og leje for snoren." },
  bone: { name: "Ben", color: "#e5dfcf", text: "Tørt og hvidt. Nogle af dem gik rundt i går." },
  silk: { name: "Silke", color: "#e9e6f0", text: "Spundet af noget med otte ben. Den kan ikke rives over." },
  linen: { name: "Lærred", color: "#d9cfb8", text: "Vævet i Floddal.", price: 4, seller: "tailoring" },
  thread: { name: "Garn", color: "#b0563f", text: "Vokset tråd på en pind.", price: 2, seller: "tailoring" },
  yarrow: { name: "Røllike", color: "#efe9d2", text: "Hvide skærme på engen. Den lukker sår." },
  nettle: { name: "Brændenælde", color: "#4f7d3a", text: "Den brænder først og styrker bagefter." },
  mint: { name: "Vandmynte", color: "#8fb7a0", text: "Gror med fødderne i vandet. Den køler." },
  mushroom: { name: "Skovsvamp", color: "#b98d64", text: "Fra bunden af mørk skov. God i en gryde, sær i en kedel." },
  henbane: { name: "Bulmeurt", color: "#8a7a4d", text: "Den bør man ikke spise. Man bør heller ikke stole på den." },
  moonflower: { name: "Natlys", color: "#e8e27a", text: "Den åbner sig kun, når solen er væk." },
  venom: { name: "Gift", color: "#8bbf3f", text: "Et par dråber i et lille glas. Hold proppen i." },
  aether: { name: "Æterstøv", color: "#7fa8e8", text: "Det, der bliver tilbage, når noget unaturligt går i stykker." },
  ink: { name: "Runeblæk", color: "#2b2f5a", text: "Det tørrer kun på det, man mener. En alkymist kan brygge det.", price: 8, seller: "runecraft" },
  meat: { name: "Kød", color: "#a2403a", text: "Mørkt og magert." },
  grain: { name: "Korn", color: "#dcbf6a", text: "Hvede og byg fra Østergård.", price: 2, seller: "cooking" },
  roots: { name: "Rodfrugter", color: "#c9763a", text: "Gulerod, pastinak og et par løg.", price: 2, seller: "cooking" },
  salt: { name: "Salt", color: "#f2f2ee", text: "Kommer langvejs fra i små poser.", price: 3, seller: "cooking" },
  wild_heart: { name: "Vildhjerte", color: "#d2502c", text: "Sjældent. Det banker stadig. Dalens stærkeste dyr bærer på et." },
  grave_glow: { name: "Gravglød", color: "#7fe0b0", text: "Sjældent. Lyset, der holdt en død oprejst." },
  war_steel: { name: "Krigsstål", color: "#5b6472", text: "Sjældent. Orkisk stål, der har set et slag og husker det." },
  elf_tear: { name: "Alvetåre", color: "#a8f0ea", text: "Sjældent. Den er grædt af noget, der ikke er et menneske." },
  blood_stone: { name: "Blodsten", color: "#6e0f1c", text: "Sjældent. Den er varm, og den bliver varmere om natten." },
  ever_rime: { name: "Evig rim", color: "#cdeeff", text: "Sjældent. Det smelter ikke, heller ikke i essen." },
  odd_luck: { name: "Skæv lykke", color: "#d7c04a", text: "Sjældent. En knap, en mønt med hul, en tand af messing. Goblinen svor, at den virkede." },
};

/** De sjældne grundstoffer (6.163): ét kan lægges i et stykke arbejde og giver genstanden sit eget præg. */
export const RARE_IDS = ["wild_heart", "grave_glow", "war_steel", "elf_tear", "blood_stone", "ever_rime", "odd_luck"] as const satisfies readonly MaterialId[];
export type RareId = (typeof RARE_IDS)[number];
export const isRareId = (v: unknown): v is RareId => RARE_IDS.includes(v as RareId);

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

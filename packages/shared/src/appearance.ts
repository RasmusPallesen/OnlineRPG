/**
 * Et menneskes udseende: køn, krop, ansigt, hår og farver, uden udstyr.
 * Spilleren vælger det, når figuren oprettes; serveren renser og gemmer det,
 * og klienten bygger figuren af det (client/src/human).
 */
export type Sex = "male" | "female";

export interface ShapeDef {
  id: string;
  label: string;
  group: "krop" | "hoved" | "øjne" | "næse" | "mund" | "kæbe" | "ører";
  min: number;
  max: number;
  /** Standard for mand og kvinde. */
  def: [male: number, female: number];
}
const s = (id: string, label: string, group: ShapeDef["group"], min = -1, max = 1, male = 0, female = male): ShapeDef => ({ id, label, group, min, max, def: [male, female] });

/** Alle skydere. Værdierne går fra -1 til 1, hvor 0 er grundkroppen, bortset fra højde (meter) og muskler. */
export const SHAPES: readonly ShapeDef[] = [
  s("height", "Højde (m)", "krop", 1.5, 2.1, 1.82, 1.7),
  s("muscle", "Muskler", "krop", 0, 1.2, 0.5, 0.6),
  s("weight", "Vægt", "krop"),
  s("shoulders", "Skulderbredde", "krop", -1, 1, -0.25, 0),
  s("chest", "Brystkasse", "krop", -1, 1, -0.2, 0),
  s("bust", "Barm", "krop", -1, 1, 0, 0),
  s("waist", "Talje", "krop"),
  s("hips", "Hofter", "krop", -1, 1, 0, -0.15),
  s("arms", "Armenes tykkelse", "krop", -1, 1, -0.3, 0),
  s("legs", "Benenes tykkelse", "krop", -1, 1, 0, -0.15),
  s("legLength", "Benlængde", "krop"),
  s("armLength", "Armlængde", "krop"),
  s("neck", "Halsens tykkelse", "krop", -1, 1, -0.2, 0),
  s("hands", "Hænder", "krop"),
  s("feet", "Fødder", "krop"),
  s("headSize", "Hovedets størrelse", "hoved"),
  s("faceWidth", "Ansigtets bredde", "hoved"),
  s("forehead", "Pandens højde", "hoved"),
  s("cheekbones", "Kindben", "hoved"),
  s("cheeks", "Kinder", "hoved"),
  s("eyeSize", "Størrelse", "øjne"),
  s("eyeDistance", "Afstand", "øjne"),
  s("eyeHeight", "Højde", "øjne"),
  s("eyeTilt", "Hældning", "øjne"),
  s("browHeight", "Brynenes højde", "øjne"),
  s("browTilt", "Brynenes hældning", "øjne", -1, 1, 0.35, 0.35),
  s("noseWidth", "Bredde", "næse"),
  s("noseLength", "Længde", "næse"),
  s("noseDepth", "Fremspring", "næse"),
  s("noseBridge", "Næseryg", "næse"),
  s("noseTip", "Næsetippens retning", "næse"),
  s("mouthWidth", "Bredde", "mund"),
  s("lips", "Læbernes fylde", "mund"),
  s("mouthHeight", "Højde", "mund"),
  s("mouthCorners", "Mundvige", "mund"),
  s("jaw", "Kæbens bredde", "kæbe"),
  s("chinLength", "Hagens længde", "kæbe"),
  s("chinWidth", "Hagens bredde", "kæbe"),
  s("chinDepth", "Hagens fremspring", "kæbe"),
  s("earSize", "Størrelse", "ører"),
  s("earPoint", "Spidse ører", "ører", 0, 1, 0),
  s("earOut", "Udstående", "ører"),
];
export type Shape = Record<string, number>;

export const HAIRS = { ingen: "Skaldet", karse: "Karseklippet", skilning: "Skilning", langt: "Langt hår", knolde: "To knolde", hestehale: "Hestehale", hanekam: "Hanekam" } as const;
export const BEARDS = { ingen: "Intet", stubbe: "Skægstubbe", moustache: "Overskæg", gedeskaeg: "Gedeskæg", fuld: "Fuldskæg", lang: "Langt skæg" } as const;
export type Hair = keyof typeof HAIRS;
export type Beard = keyof typeof BEARDS;

export const SKINS = ["#f3d3bd", "#e6b797", "#d59d76", "#b97d55", "#935d3b", "#6b4129", "#452a1d", "#a9b8c4"] as const;
export const HAIR_COLORS = ["#17120f", "#3a2417", "#6b4423", "#a06a35", "#d3a861", "#e9d7ad", "#7d3b1e", "#8d8d8d", "#e8e8e8"] as const;
export const EYE_COLORS = ["#5a3417", "#7a5a24", "#4d6b35", "#3d6f94", "#6d8fa8", "#6b7075", "#b5862b", "#7d3fa0"] as const;

export interface Appearance {
  v: 1;
  sex: Sex;
  /** Kun de skydere, der afviger fra standarden. */
  shape: Shape;
  skin: string;
  hair: Hair;
  beard: Beard;
  hairColor: string;
  hairLength: number;
  eyes: string;
  lips: number;
  freckles: number;
  age: number;
}

export const defaultShape = (sex: Sex): Shape => Object.fromEntries(SHAPES.map((d) => [d.id, d.def[sex === "male" ? 0 : 1]]));

export function defaultAppearance(sex: Sex): Appearance {
  return {
    v: 1, sex, shape: {}, skin: SKINS[1], hair: sex === "male" ? "skilning" : "langt", beard: "ingen",
    hairColor: sex === "male" ? HAIR_COLORS[1] : HAIR_COLORS[2], hairLength: 0, eyes: EYE_COLORS[3], lips: sex === "male" ? 0.1 : 0.45, freckles: 0, age: 0,
  };
}

/** Lille, fast talgenerator, så samme frø altid giver samme person. */
export function random(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** En tilfældig, men troværdig person. */
export function randomAppearance(sex: Sex, seed: number): Appearance {
  const r = random(seed);
  const bell = () => (r() + r() + r()) / 1.5 - 1;
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const def = defaultShape(sex);
  const shape: Shape = {};
  for (const d of SHAPES) {
    const spread = d.group === "krop" ? 0.55 : 0.75;
    const half = d.id === "height" ? 0.17 : ((d.max - d.min) / 2) * spread;
    const v = Math.min(d.max, Math.max(d.min, def[d.id]! + bell() * half));
    shape[d.id] = Math.round(v * 100) / 100;
  }
  shape.earPoint = 0;
  const old = r() < 0.2, tone = Math.floor(r() * 7);
  // Mørk hud får oftest mørkt hår; rødt og lyst hår hører til de lyse hudfarver.
  const natural = HAIR_COLORS.slice(0, tone > 3 ? 2 : tone > 2 ? 4 : 7);
  return {
    v: 1, sex, shape, skin: SKINS[tone]!,
    hair: sex === "male" ? pick(["ingen", "karse", "karse", "skilning", "skilning", "langt", "hestehale", "hanekam"] as const) : pick(["langt", "langt", "knolde", "hestehale", "hestehale", "skilning", "karse"] as const),
    beard: sex === "male" ? pick(["ingen", "ingen", "stubbe", "moustache", "gedeskaeg", "fuld", "lang"] as const) : "ingen",
    hairColor: old ? pick(HAIR_COLORS.slice(7)) : pick(natural), hairLength: Math.round(bell() * 100) / 100,
    eyes: pick(EYE_COLORS.slice(0, 6)), lips: sex === "male" ? 0.1 : Math.round(r() * 80) / 100, freckles: r() < 0.3 ? Math.round(r() * 100) / 100 : 0, age: old ? 0.8 : Math.round(r() * 40) / 100,
  };
}

/**
 * Renser et udseende fra klienten eller databasen: ukendte felter fjernes, tal
 * holdes inden for skyderne, og farver skal være fra paletterne. Null, hvis det
 * slet ikke er et udseende.
 */
export function sanitizeAppearance(raw: unknown): Appearance | null {
  if (!raw || typeof raw !== "object") return null;
  const a = raw as Partial<Record<keyof Appearance, unknown>>;
  if (a.v !== 1 || (a.sex !== "male" && a.sex !== "female")) return null;
  const base = defaultAppearance(a.sex), def = defaultShape(a.sex);
  const num = (v: unknown, d: number, min: number, max: number) => (typeof v === "number" && Number.isFinite(v) ? Math.round(Math.min(max, Math.max(min, v)) * 100) / 100 : d);
  const of = <T,>(list: readonly T[], v: unknown, d: T): T => (list.includes(v as T) ? (v as T) : d);
  const given = (a.shape && typeof a.shape === "object" ? a.shape : {}) as Record<string, unknown>;
  const shape: Shape = {};
  for (const d of SHAPES) {
    if (!Object.hasOwn(given, d.id)) continue;
    const v = num(given[d.id], def[d.id]!, d.min, d.max);
    if (v !== def[d.id]) shape[d.id] = v;
  }
  return {
    v: 1, sex: a.sex, shape,
    skin: of<string>(SKINS, a.skin, base.skin), hairColor: of<string>(HAIR_COLORS, a.hairColor, base.hairColor), eyes: of<string>(EYE_COLORS, a.eyes, base.eyes),
    hair: of(Object.keys(HAIRS) as Hair[], a.hair, base.hair), beard: of(Object.keys(BEARDS) as Beard[], a.beard, base.beard),
    hairLength: num(a.hairLength, 0, -1, 1), lips: num(a.lips, base.lips, 0, 1), freckles: num(a.freckles, 0, 0, 1), age: num(a.age, 0, 0, 1),
  };
}

/** Udseendet, som det sendes i en spillers tilstand ("" = intet valgt). */
export const encodeAppearance = (a: Appearance | null): string => (a ? JSON.stringify(a) : "");
export function decodeAppearance(text: string): Appearance | null {
  if (!text) return null;
  try { return sanitizeAppearance(JSON.parse(text)); } catch { return null; }
}

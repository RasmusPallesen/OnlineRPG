import type { MadeQuality } from "./made";
import { isMaterialId, type MaterialId } from "./materials";

/**
 * Fagenes udvikling (6.161). Man bliver bedre af at lære noget nyt, ikke af at gentage: en ny opskrift eller et nyt
 * metal lærer mest, og ting langt under ens niveau lærer intet. Ved siden af niveauet øves hvert greb for sig
 * (håndelaget), og det, man har opdaget, står i værkbogen. Det hele ligger i figurens `skills` (skills.ts).
 */
export const CRAFT_IDS = ["mining", "smithing", "tailoring", "woodworking", "jewelcrafting", "alchemy", "cooking", "runecraft"] as const;
export type CraftId = (typeof CRAFT_IDS)[number];

export const CRAFT_GRIPS = {
  mining: { listen: "Lytte", dig: "Hugge", shore: "Afstive", split: "Kløve" },
  smithing: { heat: "Varme", strike: "Slag", quench: "Hærdning", edge: "Æg" },
  tailoring: { feel: "Føle", cut: "Klippe", stitch: "Sy", finish: "Voks" },
  woodworking: { read: "Læse årer", carve: "Skære", rasp: "Raspe", bend: "Dampe", finish: "Slibe" },
  jewelcrafting: { loupe: "Lup", facet: "Facet", turn: "Vende", polish: "Polere" },
  alchemy: { gather: "Sanke", blend: "Blande", stir: "Røre", thin: "Fortynde", tap: "Tappe" },
  cooking: { fire: "Ild", stir: "Røre", season: "Krydre", time: "Tid" },
  runecraft: { line: "Streg", wild: "Slippe løs", calm: "Dæmpe", bind: "Binde" },
} as const;

export const CRAFTS: Record<CraftId, { name: string; text: string }> = {
  mining: { name: "Minedrift", text: "Bank på Dalens klipper, og lyt. En klar klang betyder, at der løber en åre." },
  smithing: { name: "Smedning", text: "Gå til ambolten hos Brand i Floddal med metal og kul." },
  tailoring: { name: "Skrædderi", text: "Hedvigs bord i Floddal. Skind og pels får du af Dalens dyr, og silke af det, der har otte ben." },
  woodworking: { name: "Træarbejde", text: "Hallas værksted i Floddal. Gren og kævle skærer du selv af Dalens træer." },
  jewelcrafting: { name: "Juvelkunst", text: "Sunnivas værksted i Floddal. Metal og krystaller kommer fra klipperne, og guld fra dem, der har stjålet det." },
  alchemy: { name: "Alkymi", text: "Marens kedel i Floddal. Urterne gror i engen, i skoven og ved vandet, og en af dem kun om natten." },
  cooking: { name: "Madlavning", text: "Ildstedet hos Kirstine, eller et hvilket som helst lejrbål i Dalen. Kødet løber rundt derude." },
  runecraft: { name: "Runekunst", text: "Eskils skrivepult i Floddal. Æterstøv falder af det, der ikke burde kunne gå, og blækket kan brygges." },
};

export interface CraftProgress {
  xp: number;
  /** Øvelse i hvert greb. */
  grips: Record<string, number>;
  /** Hvor mange gange man har lavet hver ting ("opskrift:metal"), eller gravet i hvert lag ("malm:lag"). */
  done: Record<string, number>;
  /** Den bedste kvalitet af hver ting. */
  best: Record<string, MadeQuality>;
  /** Opdagelserne i værkbogen. */
  notes: string[];
  /** Årerne, træerne og urterne, man har fundet: hvad der var, og hvornår (ms) der igen er noget at hente. */
  veins: Record<string, { ore: MaterialId; until: number }>;
}
export type Crafts = Partial<Record<CraftId, CraftProgress>>;

export const MAX_CRAFT_LEVEL = 30;
export const MAX_GRIP = 5;
const MAX_VEINS = 80;
const MAX_KEYS = 400;

export const emptyCraft = (): CraftProgress => ({ xp: 0, grips: {}, done: {}, best: {}, notes: [], veins: {} });

/** Læren, der skal til fra `level` til det næste. */
export const craftNeed = (level: number): number => 100 + 110 * level;
/** Læren i alt ved begyndelsen af hvert niveau. */
const TOTAL: readonly number[] = (() => {
  const out = [0, 0];
  for (let l = 1; l < MAX_CRAFT_LEVEL; l++) out.push(out[l]! + craftNeed(l));
  return out;
})();
export const craftXp = (level: number): number => TOTAL[Math.min(Math.max(Math.round(level), 1), MAX_CRAFT_LEVEL)]!;

export function craftLevel(xp: number): number {
  let l = 1;
  while (l < MAX_CRAFT_LEVEL && xp >= TOTAL[l + 1]!) l++;
  return l;
}

/** Hvor langt der er til næste niveau (0-1). */
export function craftFraction(xp: number): number {
  const l = craftLevel(xp);
  return l >= MAX_CRAFT_LEVEL ? 1 : (xp - TOTAL[l]!) / craftNeed(l);
}

export const craftRank = (level: number): string => (level > 20 ? "Mester" : level > 10 ? "Svend" : "Lærling");

const GRIP_AT = [0, 10, 30, 70, 150] as const;
/** Håndelaget i et greb: 1-5. */
export const gripLevel = (practice = 0): number => GRIP_AT.filter((at) => practice >= at).length;
/** Øvelsen, der hører til et trin (1-5). */
export const gripPractice = (level: number): number => GRIP_AT[Math.min(Math.max(level, 1), MAX_GRIP) - 1]!;
/** Hvor langt der er til næste trin i grebet (0-1). */
export function gripFraction(practice = 0): number {
  const l = gripLevel(practice);
  return l >= MAX_GRIP ? 1 : (practice - GRIP_AT[l - 1]!) / (GRIP_AT[l]! - GRIP_AT[l - 1]!);
}

/** 3 første gang, derefter lidt mindre for hver gang ned til en fjerdedel. */
export const novelty = (times: number): number => (times <= 0 ? 3 : Math.max(0.25, 1 - 0.1 * times));

/** Over ens eget niveau lærer mest; fra ti niveauer under lærer det intet. */
export function difficulty(task: number, level: number): number {
  const d = task - level;
  if (d > 0) return 1.25;
  if (d <= -10) return 0;
  return d >= -5 ? 1 + 0.1 * d : 0.5 + 0.1 * (d + 5);
}

/** Læren i ét stykke arbejde. `execution` er 0,5 (gik galt) til 1,5 (mesterligt); `share` er arbejdets størrelse. */
export const lessonXp = (task: number, level: number, times: number, execution: number, share = 1): number =>
  Math.round((20 + 4 * task) * novelty(times) * difficulty(task, level) * execution * share);

export interface Lesson {
  xp: number;
  /** Det nye niveau, hvis man steg. */
  level: number | null;
  /** Første gang med netop dette. */
  first: boolean;
}

/** Skriver et stykke arbejde ind: lære, og at det er gjort én gang mere. */
export function learn(p: CraftProgress, key: string, task: number, execution: number, share = 1): Lesson {
  const times = p.done[key] ?? 0;
  const before = craftLevel(p.xp);
  const xp = lessonXp(task, before, times, execution, share);
  p.xp = Math.min(p.xp + xp, TOTAL[MAX_CRAFT_LEVEL]!);
  if (times > 0 || Object.keys(p.done).length < MAX_KEYS) p.done[key] = Math.min(times + 1, 9999);
  const level = craftLevel(p.xp);
  return { xp, level: level > before ? level : null, first: times === 0 };
}

/** Øver et greb. Returnerer det nye trin, hvis det steg. */
export function practise(p: CraftProgress, grip: string, amount: number): number | null {
  const before = gripLevel(p.grips[grip]);
  p.grips[grip] = Math.min((p.grips[grip] ?? 0) + amount, GRIP_AT[MAX_GRIP - 1]!);
  const after = gripLevel(p.grips[grip]);
  return after > before ? after : null;
}

/** Skriver en opdagelse i værkbogen. Returnerer, om den var ny. */
export function discover(p: CraftProgress, note: string): boolean {
  if (p.notes.includes(note)) return false;
  p.notes.push(note);
  return true;
}

/** Husker en åre; de ældste glemmes, når der er for mange. */
export function rememberVein(p: CraftProgress, key: string, ore: MaterialId, until: number) {
  delete p.veins[key];
  p.veins[key] = { ore, until };
  const keys = Object.keys(p.veins);
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_VEINS))) delete p.veins[old];
}

const record = (raw: unknown): [string, unknown][] => (raw && typeof raw === "object" && !Array.isArray(raw) ? Object.entries(raw).slice(0, MAX_KEYS) : []);
const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** Renser gemte fag; ukendte og ødelagte værdier begynder forfra. */
export function sanitizeCrafts(value: unknown): Crafts | undefined {
  const out: Crafts = {};
  for (const id of CRAFT_IDS) {
    const raw = (value as Record<string, unknown> | null | undefined)?.[id] as Partial<CraftProgress> | null | undefined;
    if (!raw || typeof raw !== "object") continue;
    const p = emptyCraft();
    if (positive(raw.xp)) p.xp = Math.min(Math.floor(raw.xp), TOTAL[MAX_CRAFT_LEVEL]!);
    for (const [k, v] of record(raw.grips)) if (Object.hasOwn(CRAFT_GRIPS[id], k) && positive(v)) p.grips[k] = Math.min(v, GRIP_AT[MAX_GRIP - 1]!);
    for (const [k, v] of record(raw.done)) if (positive(v)) p.done[k] = Math.min(Math.floor(v), 9999);
    for (const [k, v] of record(raw.best)) if (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 3) p.best[k] = v as MadeQuality;
    if (Array.isArray(raw.notes)) p.notes = [...new Set(raw.notes.filter((n): n is string => typeof n === "string"))].slice(0, MAX_KEYS);
    for (const [k, v] of record(raw.veins).slice(0, MAX_VEINS)) {
      const vein = v as { ore?: unknown; until?: unknown } | null;
      if (isMaterialId(vein?.ore) && typeof vein.until === "number" && Number.isFinite(vein.until)) p.veins[k] = { ore: vein.ore, until: vein.until };
    }
    out[id] = p;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

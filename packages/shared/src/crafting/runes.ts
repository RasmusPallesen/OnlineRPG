import type { MadeQuality } from "./made";

/**
 * Runerne (6.162): en sætning af et "når", et "hvad" og en styrke, skrevet på et stykke udstyr. Jo vildere den blev
 * skrevet, jo stærkere er den, og jo oftere gør den noget, ingen havde bedt om.
 */
export const RUNE_WHENS = {
  hit: { name: "når du rammer", level: 1, chance: 0.16 },
  struck: { name: "når du bliver ramt", level: 1, chance: 0.22 },
  kill: { name: "når du fælder en fjende", level: 3, chance: 1 },
  cast: { name: "når du bruger en evne", level: 6, chance: 0.14 },
  low: { name: "når du er hårdt såret", level: 9, chance: 1 },
} as const;
export const RUNE_WHATS = {
  ember: { name: "slår ilden ud", level: 1, text: "Skade på fjenden." },
  frost: { name: "bider kulden", level: 2, text: "Lidt skade, og fjenden sænkes." },
  life: { name: "lukker sårene sig", level: 4, text: "Helbreder dig." },
  spirit: { name: "vender kraften tilbage", level: 6, text: "Giver mana, energi eller raseri." },
  stone: { name: "bliver huden til sten", level: 8, text: "Et skjold, der optager skade." },
  wind: { name: "løfter vinden dig", level: 10, text: "Du løber hurtigere et øjeblik." },
} as const;
export type RuneWhen = keyof typeof RUNE_WHENS;
export type RuneWhat = keyof typeof RUNE_WHATS;
export const isRuneWhen = (v: unknown): v is RuneWhen => typeof v === "string" && Object.hasOwn(RUNE_WHENS, v);
export const isRuneWhat = (v: unknown): v is RuneWhat => typeof v === "string" && Object.hasOwn(RUNE_WHATS, v);

/** Den tredje styrke kræver et sjældent grundstof. */
export const RUNE_POWERS = ["", "stærkt", "voldsomt"] as const;
export type RunePower = 1 | 2 | 3;

export interface Rune {
  when: RuneWhen;
  what: RuneWhat;
  power: RunePower;
  /** 0-100. */
  wild: number;
  q: MadeQuality;
  by: string;
}

export function sanitizeRune(raw: unknown): Rune | undefined {
  const r = raw as Partial<Rune> | null | undefined;
  if (!r || typeof r !== "object" || !isRuneWhen(r.when) || !isRuneWhat(r.what) || typeof r.by !== "string") return undefined;
  const whole = (v: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? Math.round(v as number) : lo));
  return { when: r.when, what: r.what, power: whole(r.power, 1, 3) as RunePower, wild: whole(r.wild, 0, 100), q: whole(r.q, 0, 3) as MadeQuality, by: r.by.slice(0, 40) };
}

export const sameRune = (a?: Rune, b?: Rune): boolean =>
  a === b || (!!a && !!b && a.when === b.when && a.what === b.what && a.power === b.power && a.wild === b.wild && a.q === b.q && a.by === b.by);

export const wildName = (wild: number): string => (wild < 25 ? "tam" : wild < 50 ? "urolig" : wild < 75 ? "vild" : "rasende");

/** "Når du rammer, slår ilden ud (stærkt)" */
export function runeText(r: Pick<Rune, "when" | "what" | "power">): string {
  const text = `${RUNE_WHENS[r.when].name}, ${RUNE_WHATS[r.what].name}`;
  return `${text[0]!.toLocaleUpperCase("da")}${text.slice(1)}${r.power > 1 ? ` (${RUNE_POWERS[r.power - 1]})` : ""}`;
}

/** Runens kraft i forhold til en jævn, tam rune af første styrke. */
export const runeForce = (r: Pick<Rune, "power" | "wild" | "q">): number => (0.7 + 0.3 * r.power) * (0.9 + 0.1 * r.q) * (1 + r.wild / 250);
/** Chancen for, at runen gør noget andet, end der står. */
export const wildChance = (wild: number): number => (wild < 15 ? 0 : (wild / 100) * 0.35);
/** Mindst så lang tid (s) mellem to gange, runer virker på den samme figur; "hårdt såret" venter længere. */
export const RUNE_REST = 2.5;
export const RUNE_LOW_REST = 60;
export const RUNE_LOW_HP = 0.3;
/** Højst så mange runer virker på én gang (de første på udstyret). */
export const MAX_RUNES = 3;

/** Det uventede. De fleste er til at leve med, og nogle er bedre end det, der stod. */
export const WILD_TURNS = {
  double: { chance: 0.34, text: "Runen brøler. Den gør det hele to gange." },
  shield: { chance: 0.16, text: "Runen læser sig selv baglæns og lægger sig om dig som et skjold." },
  wind: { chance: 0.16, text: "Runen rykker i dig, og du er let på fødderne." },
  fizzle: { chance: 0.18, text: "Runen nyser. Der drysser gnister ned, og så sker der ikke mere." },
  bite: { chance: 0.16, text: "Runen bider den hånd, der bærer den." },
} as const;
export type WildTurn = keyof typeof WILD_TURNS;
export function wildTurn(roll: number): WildTurn {
  for (const [id, t] of Object.entries(WILD_TURNS) as [WildTurn, { chance: number }][]) if ((roll -= t.chance) < 0) return id;
  return "fizzle";
}

// --- Formularer, man har skrevet om ---

/** Man kan skrive en evne om, så den passer til en selv: noget bliver bedre, og noget andet koster. */
export const FORMULA_MODS = {
  light: { name: "Let", level: 1, text: "Koster en fjerdedel mindre og virker lidt svagere.", cost: 0.75, power: 0.93, cast: 1, echo: 0 },
  heavy: { name: "Tung", level: 3, text: "Virker 15 % stærkere og koster en tredjedel mere.", cost: 1.33, power: 1.15, cast: 1, echo: 0 },
  swift: { name: "Hurtig", level: 6, text: "Kastes en fjerdedel hurtigere og koster lidt mere. Kun evner, der skal kastes.", cost: 1.15, power: 1, cast: 0.75, echo: 0 },
  echo: { name: "Ekko", level: 10, text: "Rammer af og til en gang til med halv kraft. Koster lidt mere.", cost: 1.12, power: 1, cast: 1, echo: 0.16 },
} as const;
export type FormulaMod = keyof typeof FORMULA_MODS;
export const isFormulaMod = (v: unknown): v is FormulaMod => typeof v === "string" && Object.hasOwn(FORMULA_MODS, v);
export interface Formula {
  mod: FormulaMod;
  q: MadeQuality;
  wild: number;
}
export type Formulas = Record<string, Formula>;
/** Så mange evner kan man have skrevet om på én gang. */
export const formulaSlots = (level: number): number => 1 + Math.floor(level / 10);

export function sanitizeFormulas(raw: unknown, isAbility: (id: string) => boolean): Formulas | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const out: Formulas = {};
  for (const [id, v] of Object.entries(raw).slice(0, 8)) {
    const f = v as Partial<Formula> | null;
    if (!isAbility(id) || !f || !isFormulaMod(f.mod)) continue;
    const whole = (n: unknown, hi: number) => Math.min(hi, Math.max(0, Number.isFinite(n) ? Math.round(n as number) : 0));
    out[id] = { mod: f.mod, q: whole(f.q, 3) as MadeQuality, wild: whole(f.wild, 100) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Det, omskrivningen gør ved evnen. God skrivning gør ulempen mindre. */
export function formulaEffect(f: Formula | undefined): { cost: number; power: number; cast: number; echo: number } {
  if (!f) return { cost: 1, power: 1, cast: 1, echo: 0 };
  const m = FORMULA_MODS[f.mod];
  const k = 1 - 0.15 * f.q;
  return { cost: m.cost > 1 ? 1 + (m.cost - 1) * k : m.cost, power: m.power < 1 ? 1 - (1 - m.power) * k : m.power, cast: m.cast, echo: m.echo * (1 + 0.1 * f.q) };
}

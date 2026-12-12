/**
 * Statuseffekter: tidsbegrænsede buffs og debuffs på spillere og monstre.
 * Definitionerne er fælles, så klienten kan vise navn og ikon, og serveren
 * (som bestemmer) bruger de samme tal.
 */

export type StatusId =
  | "shield_wall"
  | "protected"
  | "enraged"
  | "war_cry"
  | "stunned"
  | "slowed"
  | "bleeding"
  | "poisoned"
  | "burning"
  | "evasion"
  | "barrier"
  | "renewing"
  | "faith_shield"
  | "arcane_intellect"
  | "holy_bulwark"
  | "shield_block"
  | "unyielding"
  | "blood_frenzy"
  | "battle_roar"
  | "iron_skin"
  | "fortitude"
  | "death_mark"
  | "shadow_dance"
  | "clarity"
  | "guardian_angel"
  | "swiftness"
  | "mesmerized"
  | "feared"
  | "rooted"
  | "silenced"
  | "sundered"
  | "vulnerable"
  | "hexed"
  | "plague"
  | "blinded"
  | "frozen"
  | "courage"
  | "aegis"
  | "blessing_might"
  | "blessing_ward";

export interface StatusDef {
  id: StatusId;
  name: string;
  description: string;
  /** Standardvarighed i sekunder. */
  duration: number;
  /** Skadelig for den, der har den (vises rødt). */
  harmful: boolean;
  /** Multiplikator på skade man giver. */
  dealt?: number;
  /** Multiplikator på skade man tager. */
  taken?: number;
  /** Multiplikator på magisk kraft (trylleskade og helbredelse). */
  spell?: number;
  /** Tillæg til chancen for at undvige. */
  dodge?: number;
  /** Multiplikator på fart (monstre). */
  speed?: number;
  /** Kan ikke handle eller bevæge sig. */
  stun?: boolean;
  /** Forsvinder, første gang man tager skade (hypnose). */
  breaksOnDamage?: boolean;
  /** Flygter i panik væk fra den, der lagde den. */
  fear?: boolean;
  /** Kan ikke bevæge sig, men godt angribe. */
  root?: boolean;
  /** Kan ikke kaste trylleformularer eller skyde (monstre med rækkevidde). */
  silence?: boolean;
  /** Skade eller helbredelse hvert `every` sekund; størrelsen følger den der lagde den. */
  tick?: { every: number; kind: "damage" | "heal" };
  /**
   * Samme familie virker ikke dobbelt: kun den stærkeste (den, der ændrer mest) i en familie
   * tæller. Bruges til svækkelser og rustningsbrud, så flere kilder ikke ganges sammen.
   */
  family?: "armor_break" | "weaken";
  /** Optager skade op til den mængde, den blev lagt med. */
  absorb?: boolean;
}

const LIST: StatusDef[] = [
  { id: "shield_wall", name: "Skjoldmur", description: "Du tager 40 % mindre skade.", duration: 8, harmful: false, taken: 0.6 },
  { id: "protected", name: "Beskyttet", description: "Tager 25 % mindre skade.", duration: 15, harmful: false, taken: 0.75 },
  { id: "enraged", name: "Raseri", description: "Giver 25 % mere skade.", duration: 10, harmful: false, dealt: 1.25 },
  { id: "war_cry", name: "Krigsråb", description: "Giver 20 % mindre skade.", duration: 8, harmful: true, dealt: 0.8, family: "weaken" },
  { id: "stunned", name: "Bedøvet", description: "Kan ikke handle.", duration: 2, harmful: true, stun: true },
  { id: "slowed", name: "Sænket", description: "Bevæger sig langsommere.", duration: 4, harmful: true, speed: 0.5 },
  { id: "bleeding", name: "Blødning", description: "Mister liv over tid.", duration: 12, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "poisoned", name: "Forgiftet", description: "Mister liv over tid.", duration: 10, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "burning", name: "Brændende", description: "Mister liv over tid.", duration: 12, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "evasion", name: "Undvigelse", description: "Meget større chance for at undvige.", duration: 6, harmful: false, dodge: 0.35 },
  { id: "barrier", name: "Barriere", description: "Optager skade.", duration: 10, harmful: false, absorb: true },
  { id: "renewing", name: "Fornyelse", description: "Bliver helbredt over tid.", duration: 12, harmful: false, tick: { every: 2, kind: "heal" } },
  { id: "faith_shield", name: "Troens skjold", description: "Optager skade.", duration: 12, harmful: false, absorb: true },
  { id: "arcane_intellect", name: "Arkan intellekt", description: "Giver 10 % mere magisk kraft.", duration: 120, harmful: false, spell: 1.1 },
  { id: "holy_bulwark", name: "Helligt skjold", description: "Optager skade.", duration: 12, harmful: false, absorb: true },
  { id: "shield_block", name: "Skjoldblok", description: "Du tager 60 % mindre skade.", duration: 5, harmful: false, taken: 0.4 },
  { id: "unyielding", name: "Uigennemtrængelig", description: "Du tager 30 % mindre skade og undviger lettere.", duration: 12, harmful: false, taken: 0.7, dodge: 0.1 },
  { id: "blood_frenzy", name: "Blodrus", description: "Giver 20 % mere skade.", duration: 12, harmful: false, dealt: 1.2 },
  { id: "battle_roar", name: "Vilddyrsråb", description: "Giver 10 % mere skade.", duration: 30, harmful: false, dealt: 1.1 },
  { id: "iron_skin", name: "Jernhud", description: "Du tager 30 % mindre skade.", duration: 15, harmful: false, taken: 0.7 },
  { id: "fortitude", name: "Standhaftighed", description: "Bliver helbredt over tid.", duration: 12, harmful: false, tick: { every: 2, kind: "heal" } },
  { id: "death_mark", name: "Dødsmærke", description: "Tager 25 % mere skade.", duration: 15, harmful: true, taken: 1.25, family: "armor_break" },
  { id: "shadow_dance", name: "Skyggedans", description: "Meget stor chance for at undvige.", duration: 6, harmful: false, dodge: 0.5 },
  { id: "clarity", name: "Arkan klarhed", description: "Giver 15 % mere magisk kraft.", duration: 30, harmful: false, spell: 1.15 },
  { id: "swiftness", name: "Hast", description: "Du løber 40 % hurtigere.", duration: 10, harmful: false, speed: 1.4 },
  { id: "mesmerized", name: "Hypnotiseret", description: "Står i trance, til den tager skade.", duration: 12, harmful: true, stun: true, breaksOnDamage: true },
  { id: "feared", name: "Rædselsslagen", description: "Flygter i panik.", duration: 8, harmful: true, fear: true },
  { id: "rooted", name: "Rodfæstet", description: "Kan ikke bevæge sig.", duration: 8, harmful: true, root: true },
  { id: "silenced", name: "Tavs", description: "Kan ikke kaste formularer eller skyde.", duration: 8, harmful: true, silence: true },
  { id: "sundered", name: "Knust rustning", description: "Tager 15 % mere skade.", duration: 15, harmful: true, taken: 1.15, family: "armor_break" },
  { id: "vulnerable", name: "Sårbar", description: "Tager 15 % mere skade.", duration: 25, harmful: true, taken: 1.15, family: "armor_break" },
  { id: "hexed", name: "Svækket", description: "Gør 25 % mindre skade og bevæger sig lidt langsommere.", duration: 20, harmful: true, dealt: 0.75, speed: 0.85, family: "weaken" },
  { id: "plague", name: "Pest", description: "Gør 15 % mindre skade og løber 25 % langsommere.", duration: 15, harmful: true, dealt: 0.85, speed: 0.75, family: "weaken" },
  { id: "blinded", name: "Blændet", description: "Gør halvt så meget skade.", duration: 8, harmful: true, dealt: 0.5, family: "weaken" },
  { id: "frozen", name: "Frosset", description: "Fastfrosset og kan ikke handle.", duration: 3, harmful: true, stun: true },
  { id: "courage", name: "Mod", description: "Du tager 7 % mindre skade og undviger lidt lettere.", duration: 120, harmful: false, taken: 0.93, dodge: 0.05 },
  { id: "aegis", name: "Skjoldkreds", description: "Et fælles skjold, der optager skade.", duration: 15, harmful: false, absorb: true },
  { id: "blessing_might", name: "Styrkens velsignelse", description: "Giver 10 % mere skade.", duration: 120, harmful: false, dealt: 1.1 },
  { id: "blessing_ward", name: "Beskyttelsens velsignelse", description: "Du tager 8 % mindre skade.", duration: 120, harmful: false, taken: 0.92 },
  { id: "guardian_angel", name: "Vagtengel", description: "Optager meget skade.", duration: 8, harmful: false, absorb: true },
];

export const STATUSES: Readonly<Record<StatusId, StatusDef>> = Object.fromEntries(LIST.map((s) => [s.id, s])) as Record<
  StatusId,
  StatusDef
>;

export function isStatusId(value: unknown): value is StatusId {
  return typeof value === "string" && Object.hasOwn(STATUSES, value);
}

/** En aktiv status på en figur. */
export interface StatusInstance {
  id: StatusId;
  /** Zonens tid hvor den slutter. */
  until: number;
  /** Hvem lagde den (sessionId), til trussel og skadetal. */
  source: string;
  /** Skade/helbredelse pr. tik, eller hvor meget der kan optages. */
  value: number;
  /** Zonens tid for næste tik. */
  nextTick: number;
}

/** Statuser på én figur. Ren logik uden netværk, så den kan testes. */
export class StatusSet {
  private readonly items = new Map<StatusId, StatusInstance>();

  get size(): number {
    return this.items.size;
  }

  list(): StatusInstance[] {
    return [...this.items.values()];
  }

  has(id: StatusId): boolean {
    return this.items.has(id);
  }

  /** Lægger en status på (forny: den stærkeste værdi og den længste tid vinder). */
  apply(id: StatusId, now: number, source: string, value = 0, duration = STATUSES[id].duration): void {
    const def = STATUSES[id];
    const old = this.items.get(id);
    const until = Math.max(now + duration, old?.until ?? 0);
    this.items.set(id, {
      id,
      until,
      source,
      value: Math.max(value, old?.value ?? 0),
      nextTick: old?.nextTick ?? now + (def.tick?.every ?? 0),
    });
  }

  remove(id: StatusId): void {
    this.items.delete(id);
  }

  clear(): void {
    this.items.clear();
  }

  /** Fjerner udløbne. Returnerer true hvis noget forsvandt. */
  expire(now: number): boolean {
    let changed = false;
    for (const [id, s] of this.items) {
      if (s.until <= now) {
        this.items.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  /** Statuser hvis tik er nået; flytter deres næste tik frem. */
  dueTicks(now: number): StatusInstance[] {
    const due: StatusInstance[] = [];
    for (const s of this.items.values()) {
      const tick = STATUSES[s.id].tick;
      if (!tick) continue;
      while (s.nextTick <= now && s.nextTick <= s.until) {
        due.push({ ...s });
        s.nextTick += tick.every;
      }
    }
    return due;
  }

  private product(pick: (d: StatusDef) => number | undefined): number {
    let m = 1;
    // Statuser i samme familie tæller kun med den stærkeste.
    const best = new Map<string, number>();
    for (const s of this.items.values()) {
      const def = STATUSES[s.id];
      const v = pick(def);
      if (v === undefined) continue;
      if (!def.family) {
        m *= v;
        continue;
      }
      const old = best.get(def.family);
      if (old === undefined || Math.abs(v - 1) > Math.abs(old - 1)) best.set(def.family, v);
    }
    for (const v of best.values()) m *= v;
    return m;
  }

  /** Multiplikator på skade man giver. */
  get dealt(): number {
    return this.product((d) => d.dealt);
  }

  /** Multiplikator på skade man tager. */
  get taken(): number {
    return this.product((d) => d.taken);
  }

  get spell(): number {
    return this.product((d) => d.spell);
  }

  get speed(): number {
    return this.product((d) => d.speed);
  }

  get dodge(): number {
    let sum = 0;
    for (const s of this.items.values()) sum += STATUSES[s.id].dodge ?? 0;
    return sum;
  }

  get stunned(): boolean {
    for (const s of this.items.values()) if (STATUSES[s.id].stun) return true;
    return false;
  }

  get feared(): boolean {
    return this.any((d) => d.fear);
  }

  get rooted(): boolean {
    return this.any((d) => d.root);
  }

  get silenced(): boolean {
    return this.any((d) => d.silence);
  }

  private any(pick: (d: StatusDef) => boolean | undefined): boolean {
    for (const s of this.items.values()) if (pick(STATUSES[s.id])) return true;
    return false;
  }

  /** Hvem lagde statusen (til at flygte fra)? */
  sourceOf(id: StatusId): string | undefined {
    return this.items.get(id)?.source;
  }

  /** Fjerner statuser, der forsvinder ved skade (hypnose). */
  breakOnDamage(): boolean {
    let changed = false;
    for (const s of [...this.items.values()]) {
      if (STATUSES[s.id].breaksOnDamage) {
        this.items.delete(s.id);
        changed = true;
      }
    }
    return changed;
  }

  /** Lader skjolde optage skade; returnerer det, der er tilbage. */
  absorb(amount: number): number {
    let left = amount;
    for (const s of this.items.values()) {
      if (left <= 0) break;
      if (!STATUSES[s.id].absorb) continue;
      const taken = Math.min(s.value, left);
      s.value -= taken;
      left -= taken;
      if (s.value <= 0) this.items.delete(s.id);
    }
    return left;
  }

  /** Kompakt tekst til netværket: "id:sekunder" adskilt af komma. */
  encode(now: number): string {
    return this.list()
      .map((s) => `${s.id}:${Math.max(1, Math.ceil(s.until - now))}`)
      .join(",");
  }
}

/** Fartfaktoren fra statuseffekter i den kodede tekst (til bevægelsesforudsigelse). */
export function speedScaleOf(text: string): number {
  let m = 1;
  for (const { id } of decodeStatuses(text)) m *= STATUSES[id].speed ?? 1;
  return m;
}

/** Læser teksten fra StatusSet.encode. */
export function decodeStatuses(text: string): Array<{ id: StatusId; left: number }> {
  if (!text) return [];
  const out: Array<{ id: StatusId; left: number }> = [];
  for (const part of text.split(",")) {
    const [id, left] = part.split(":");
    if (isStatusId(id)) out.push({ id, left: Number(left) || 0 });
  }
  return out;
}

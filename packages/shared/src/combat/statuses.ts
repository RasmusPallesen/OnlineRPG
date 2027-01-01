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
  | "light_orb"
  | "tracking"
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
  | "blessing_ward"
  | "divine_protection"
  | "intercession"
  | "light_aura"
  | "disarmed"
  | "hold_the_line"
  | "guardian_oath"
  | "last_bastion"
  | "predator_instinct"
  | "madness"
  | "flesh_shield"
  | "daunted"
  | "tribe_shield"
  | "thorns_rage"
  | "mountain_heart"
  | "crippling_poison"
  | "shadow_cloak"
  | "focus"
  | "flame_shield"
  | "soul_fire"
  | "current_shield"
  | "tide_strength"
  | "current_haste"
  | "riverway"
  | "hope_light"
  | "heavenly_ward"
  | "fanaticism"
  | "penance"
  | "purgatory"
  | "starburn"
  | "scorched"
  | "halo_fire"
  | "lacerated"
  | "old_blood"
  | "blood_mist"
  | "exposed"
  | "staggered"
  | "numbed"
  | "corroded"
  | "festering"
  | "blade_dance"
  | "chilled"
  | "runemark"
  | "lit"
  | "off_balance"
  | "duel_stance"
  | "axe_dance"
  | "axe_wall"
  | "ice_armor"
  | "ice_prison"
  | "arcane_surge"
  | "warded"
  | "thorn_prayer"
  | "sanctuary"
  | "light_wall"
  | "unbroken"
  | "blessed_staff";

/** Et mærke på en fjende, som linjernes stilarter kan bygge videre på, uanset hvem der satte det (6.187). */
export type StatusMark = "fire" | "frost" | "bleed" | "daze" | "rune" | "light";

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
  /** Står så fast, at slag ikke kan få en til at vakle (6.157). */
  steady?: boolean;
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
  family?: "armor_break" | "weaken" | "frenzy";
  /** Optager skade op til den mængde, den blev lagt med. */
  absorb?: boolean;
  /** Skadeskjold: den, der rammer figuren i nærkamp eller på afstand, tager selv så meget skade (statussens værdi). */
  thorns?: boolean;
  /** Multiplikator på skade fra våbnet (våbenevner og auto-angreb). */
  weapon?: number;
  /** Multiplikator på tiden mellem auto-angrebets slag (0,8 = 25 % hurtigere). */
  haste?: number;
  /** Tillæg til chancen for at parere. */
  parry?: number;
  /** Mærket, den sætter på en fjende. */
  mark?: StatusMark;
  /** En gift: åbner for giftens stilarter (6.177). */
  venom?: boolean;
  /** Våbnet i venstre hånd slår med hver gang. */
  offhand?: boolean;
}

const LIST: StatusDef[] = [
  { id: "shield_wall", name: "Skjoldmur", description: "Du tager 40 % mindre skade og kan ikke bringes ud af balance.", duration: 8, harmful: false, taken: 0.6, steady: true },
  { id: "protected", name: "Beskyttet", description: "Tager 25 % mindre skade.", duration: 15, harmful: false, taken: 0.75 },
  { id: "enraged", name: "Raseri", description: "Giver 25 % mere skade.", duration: 10, harmful: false, dealt: 1.25, family: "frenzy" },
  { id: "war_cry", name: "Krigsråb", description: "Giver 20 % mindre skade.", duration: 8, harmful: true, dealt: 0.8, family: "weaken" },
  { id: "stunned", mark: "daze", name: "Bedøvet", description: "Kan ikke handle.", duration: 2, harmful: true, stun: true },
  { id: "slowed", name: "Sænket", description: "Bevæger sig langsommere.", duration: 4, harmful: true, speed: 0.5 },
  { id: "bleeding", mark: "bleed", name: "Blødning", description: "Mister liv over tid.", duration: 12, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "poisoned", venom: true, name: "Forgiftet", description: "Mister liv over tid.", duration: 10, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "burning", mark: "fire", name: "Brændende", description: "Mister liv over tid.", duration: 12, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "evasion", name: "Undvigelse", description: "Meget større chance for at undvige.", duration: 6, harmful: false, dodge: 0.35 },
  { id: "barrier", name: "Barriere", description: "Optager skade.", duration: 10, harmful: false, absorb: true },
  { id: "renewing", name: "Fornyelse", description: "Bliver helbredt over tid.", duration: 12, harmful: false, tick: { every: 2, kind: "heal" } },
  { id: "faith_shield", name: "Troens skjold", description: "Optager skade.", duration: 12, harmful: false, absorb: true },
  { id: "arcane_intellect", name: "Arkan intellekt", description: "Giver 10 % mere magisk kraft.", duration: 120, harmful: false, spell: 1.1 },
  { id: "tracking", name: "Sporing", description: "Din sporing når længere på minimappet.", duration: 60, harmful: false },
  { id: "light_orb", name: "Lysende kugle", description: "En lysende kugle svæver over dit hoved.", duration: 900, harmful: false },
  { id: "holy_bulwark", name: "Helligt skjold", description: "Optager skade.", duration: 12, harmful: false, absorb: true },
  { id: "shield_block", name: "Skjoldblok", description: "Du tager 60 % mindre skade og kan ikke bringes ud af balance.", duration: 5, harmful: false, taken: 0.4, steady: true },
  { id: "unyielding", name: "Uigennemtrængelig", description: "Du tager 30 % mindre skade, undviger lettere og kan ikke bringes ud af balance.", duration: 12, harmful: false, taken: 0.7, dodge: 0.1, steady: true },
  { id: "blood_frenzy", name: "Blodrus", description: "Giver 20 % mere skade (ikke oven i Raseri og Vanvid).", duration: 12, harmful: false, dealt: 1.2, family: "frenzy" },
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
  { id: "vulnerable", mark: "rune", name: "Sårbar", description: "Tager 15 % mere skade.", duration: 25, harmful: true, taken: 1.15, family: "armor_break" },
  { id: "hexed", name: "Svækket", description: "Gør 25 % mindre skade og bevæger sig lidt langsommere.", duration: 20, harmful: true, dealt: 0.75, speed: 0.85, family: "weaken" },
  { id: "plague", name: "Pest", description: "Gør 15 % mindre skade og løber 25 % langsommere.", duration: 15, harmful: true, dealt: 0.85, speed: 0.75, family: "weaken" },
  { id: "blinded", name: "Blændet", description: "Gør halvt så meget skade.", duration: 8, harmful: true, dealt: 0.5, family: "weaken" },
  { id: "exposed", mark: "daze", name: "Blottet", description: "Vakler: kan ikke handle og tager 30 % mere skade.", duration: 3, harmful: true, stun: true, taken: 1.3 },
  { id: "staggered", mark: "daze", name: "Vakler", description: "Er slået ud af balance og kan ikke handle. Bagefter står man fast et stykke tid.", duration: 1, harmful: true, stun: true },
  { id: "frozen", mark: "frost", name: "Frosset", description: "Fastfrosset og kan ikke handle.", duration: 3, harmful: true, stun: true },
  { id: "courage", name: "Mod", description: "Du tager 7 % mindre skade og undviger lidt lettere.", duration: 120, harmful: false, taken: 0.93, dodge: 0.05 },
  { id: "aegis", name: "Skjoldkreds", description: "Et fælles skjold, der optager skade.", duration: 15, harmful: false, absorb: true },
  { id: "blessing_might", name: "Styrkens velsignelse", description: "Giver 10 % mere skade.", duration: 120, harmful: false, dealt: 1.1 },
  { id: "blessing_ward", name: "Beskyttelsens velsignelse", description: "Du tager 8 % mindre skade.", duration: 120, harmful: false, taken: 0.92 },
  { id: "guardian_angel", name: "Vagtengel", description: "Optager meget skade.", duration: 8, harmful: false, absorb: true },
  // --- Specialiseringer, niveau 16-30 (DESIGN 6.93) ---
  { id: "divine_protection", name: "Guddommelig beskyttelse", description: "Du tager 50 % mindre skade.", duration: 8, harmful: false, taken: 0.5 },
  { id: "intercession", name: "Forbøn", description: "Tager 40 % mindre skade.", duration: 6, harmful: false, taken: 0.6 },
  { id: "light_aura", name: "Lysets aura", description: "Bliver helbredt lidt over tid.", duration: 30, harmful: false, tick: { every: 3, kind: "heal" } },
  { id: "disarmed", name: "Afvæbnet", description: "Gør 30 % mindre skade.", duration: 10, harmful: true, dealt: 0.7, family: "weaken" },
  { id: "hold_the_line", name: "Hold linjen", description: "Tager 20 % mindre skade.", duration: 10, harmful: false, taken: 0.8 },
  { id: "guardian_oath", name: "Vogterens ed", description: "Tager 30 % mindre skade; ridderen tager fjendernes vrede.", duration: 10, harmful: false, taken: 0.7 },
  { id: "last_bastion", name: "Sidste skanse", description: "Du tager 60 % mindre skade.", duration: 10, harmful: false, taken: 0.4 },
  { id: "predator_instinct", name: "Rovdyrsinstinkt", description: "Større chance for at undvige.", duration: 8, harmful: false, dodge: 0.25 },
  { id: "madness", name: "Vanvid", description: "Giver 20 % mere skade (ikke oven i Raseri og Blodrus), men du tager 20 % mere.", duration: 12, harmful: false, dealt: 1.2, taken: 1.2, family: "frenzy" },
  { id: "flesh_shield", name: "Kødskjold", description: "Optager skade.", duration: 12, harmful: false, absorb: true },
  { id: "daunted", name: "Trodset", description: "Gør 20 % mindre skade.", duration: 10, harmful: true, dealt: 0.8, family: "weaken" },
  { id: "tribe_shield", name: "Stammens skjold", description: "Tager 15 % mindre skade.", duration: 15, harmful: false, taken: 0.85 },
  { id: "thorns_rage", name: "Vredens svar", description: "Den, der slår dig, tager selv skade.", duration: 15, harmful: false, thorns: true },
  { id: "mountain_heart", name: "Bjergets hjerte", description: "Du tager 50 % mindre skade og heles over tid.", duration: 15, harmful: false, taken: 0.5, tick: { every: 3, kind: "heal" } },
  { id: "crippling_poison", venom: true, name: "Lammende gift", description: "Mister liv over tid og bevæger sig langsommere.", duration: 12, harmful: true, speed: 0.6, tick: { every: 2, kind: "damage" } },
  { id: "shadow_cloak", name: "Skyggekappe", description: "Stor chance for at undvige.", duration: 5, harmful: false, dodge: 0.4 },
  { id: "focus", name: "Fokus", description: "Giver 20 % mere skade.", duration: 15, harmful: false, dealt: 1.2 },
  { id: "flame_shield", name: "Flammeskjold", description: "Optager skade.", duration: 15, harmful: false, absorb: true },
  { id: "soul_fire", name: "Ildsjæl", description: "Giver 25 % mere magisk kraft.", duration: 15, harmful: false, spell: 1.25 },
  { id: "current_shield", name: "Strømskjold", description: "Den, der slår dig, tager selv skade.", duration: 20, harmful: false, thorns: true },
  { id: "tide_strength", name: "Tidevandets kraft", description: "Giver 15 % mere våbenskade.", duration: 30, harmful: false, weapon: 1.15 },
  { id: "current_haste", name: "Strømmens hast", description: "Slår 20 % hurtigere med våbnet.", duration: 15, harmful: false, haste: 1 / 1.2 },
  { id: "riverway", name: "Flodvej", description: "Løber 30 % hurtigere.", duration: 10, harmful: false, speed: 1.3 },
  { id: "hope_light", name: "Håbets lys", description: "Bliver helbredt kraftigt over tid.", duration: 15, harmful: false, tick: { every: 3, kind: "heal" } },
  { id: "heavenly_ward", name: "Himmelsk værn", description: "Tager 20 % mindre skade.", duration: 8, harmful: false, taken: 0.8 },
  { id: "fanaticism", name: "Fanatisme", description: "Giver 25 % mere magisk kraft, men du tager 10 % mere skade.", duration: 15, harmful: false, spell: 1.25, taken: 1.1 },
  { id: "penance", mark: "light", name: "Bodsgang", description: "Gør 20 % mindre skade og bevæger sig langsommere.", duration: 8, harmful: true, dealt: 0.8, speed: 0.6, family: "weaken" },
  { id: "purgatory", mark: "light", name: "Skærsild", description: "Brænder kraftigt.", duration: 12, harmful: true, tick: { every: 2, kind: "damage" } },
  // Egne brande og sår, så de ikke bare fornyer Forbrænding eller Blødning.
  { id: "starburn", mark: "fire", name: "Stjernebrand", description: "Brænder af stjerneild.", duration: 10, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "scorched", mark: "fire", name: "Brændende jord", description: "Står i brændende jord.", duration: 12, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "halo_fire", mark: "light", name: "Glorieild", description: "Brænder af hellig ild.", duration: 10, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "lacerated", mark: "bleed", name: "Flænset", description: "Bløder fra mange knivsår.", duration: 10, harmful: true, tick: { every: 2, kind: "damage" } },
  // Skyggens linjer (6.177).
  { id: "numbed", venom: true, name: "Sløvet", description: "Gift i armene: gør 20 % mindre skade.", duration: 15, harmful: true, dealt: 0.8, family: "weaken" },
  { id: "corroded", venom: true, name: "Ætset", description: "Giften æder rustningen: tager 15 % mere skade.", duration: 15, harmful: true, taken: 1.15, family: "armor_break" },
  { id: "festering", venom: true, name: "Betændt", description: "Et snavset sår: mister liv over tid.", duration: 14, harmful: true, tick: { every: 2, kind: "damage" } },
  { id: "blade_dance", name: "Klingedans", description: "Slår 25 % hurtigere, og venstre hånd slår med hver gang.", duration: 10, harmful: false, haste: 0.8, offhand: true },
  // Linjerne for Ridder, Barbar, Magiker og Præst (6.187). De fire første er mærker, som stilarterne bygger videre på.
  { id: "chilled", mark: "frost", name: "Nedkølet", description: "Kulden sidder i kroppen. Frosten kan splintre den.", duration: 10, harmful: true },
  { id: "runemark", mark: "rune", name: "Rune", description: "En lysende rune. Den kan vækkes og udlades.", duration: 10, harmful: true },
  { id: "lit", mark: "light", name: "Belyst", description: "Lyset har mærket den skyldige.", duration: 10, harmful: true },
  { id: "off_balance", mark: "daze", name: "Ude af balance", description: "Står dårligt og kan vælte for et hårdt slag.", duration: 5, harmful: true },
  { id: "duel_stance", name: "Duelstilling", description: "Parerer 20 % flere slag og slår 15 % hurtigere.", duration: 10, harmful: false, parry: 0.2, haste: 0.85 },
  { id: "axe_dance", name: "Øksedans", description: "Slår 25 % hurtigere, og venstre hånd slår med hver gang.", duration: 10, harmful: false, haste: 0.8, offhand: true },
  { id: "axe_wall", name: "Mur af økser", description: "Du tager 25 % mindre skade.", duration: 8, harmful: false, taken: 0.75 },
  { id: "ice_armor", name: "Ispanser", description: "Optager skade.", duration: 15, harmful: false, absorb: true },
  { id: "ice_prison", mark: "frost", name: "Isfængsel", description: "Sidder fast i is og kan ikke bevæge sig.", duration: 6, harmful: true, root: true },
  { id: "arcane_surge", name: "Overflod", description: "Giver 15 % mere magisk kraft.", duration: 15, harmful: false, spell: 1.15 },
  { id: "warded", name: "Værneord", description: "Optager skade.", duration: 12, harmful: false, absorb: true },
  { id: "thorn_prayer", name: "Tornebøn", description: "Den, der slår, tager selv skade.", duration: 20, harmful: false, thorns: true },
  { id: "sanctuary", name: "Fristed", description: "Tager 15 % mindre skade.", duration: 12, harmful: false, taken: 0.85 },
  { id: "light_wall", name: "Lysmur", description: "Tager 30 % mindre skade.", duration: 8, harmful: false, taken: 0.7 },
  { id: "unbroken", name: "Den ubrudte kreds", description: "Optager meget skade.", duration: 15, harmful: false, absorb: true },
  { id: "blessed_staff", name: "Velsignet stav", description: "Slår 15 % hårdere og 20 % hurtigere.", duration: 15, harmful: false, weapon: 1.15, haste: 0.8 },
  // Stamfaderens sidste fase (6.99): raseri på bossen og tågen omkring ham.
  { id: "old_blood", name: "Det gamle blod", description: "Gør 30 % mere skade og slår hurtigere.", duration: 600, harmful: false, dealt: 1.3, haste: 0.75 },
  { id: "blood_mist", name: "Blodtåge", description: "Står i Stamfaderens blodtåge.", duration: 3, harmful: true, tick: { every: 1, kind: "damage" } },
];

export const STATUSES: Readonly<Record<StatusId, StatusDef>> = Object.fromEntries(LIST.map((s) => [s.id, s])) as Record<
  StatusId,
  StatusDef
>;

export function isStatusId(value: unknown): value is StatusId {
  return typeof value === "string" && Object.hasOwn(STATUSES, value);
}

export function marksOf(ids: Iterable<StatusId>): Set<StatusMark> {
  const out = new Set<StatusMark>();
  for (const id of ids) {
    const { mark } = STATUSES[id];
    if (mark) out.add(mark);
  }
  return out;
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

  /** Multiplikator på våbenskade. */
  get weapon(): number {
    return this.product((d) => d.weapon);
  }

  /** Multiplikator på tiden mellem auto-angrebets slag. */
  get haste(): number {
    return this.product((d) => d.haste);
  }

  /** Skadeskjolde: hvem lagde dem, og hvor meget de giver igen (den stærkeste tæller). */
  get thorns(): { id: StatusId; source: string; value: number } | null {
    let best: { id: StatusId; source: string; value: number } | null = null;
    for (const s of this.items.values()) {
      if (STATUSES[s.id].thorns && s.value > (best?.value ?? 0)) best = { id: s.id, source: s.source, value: s.value };
    }
    return best;
  }

  /** Gifte på figuren lige nu. */
  get venoms(): number {
    let n = 0;
    for (const id of this.items.keys()) if (STATUSES[id].venom) n++;
    return n;
  }

  /** Slår venstre hånd med hver gang (Klingedans)? */
  get offhand(): boolean {
    return this.any((d) => d.offhand);
  }

  /** Giften slår igennem på én gang: fjerner den gift, der tikker, og returnerer den skade, der var tilbage i den. */
  drainVenom(now: number): number {
    let sum = 0;
    for (const s of [...this.items.values()]) {
      const { venom, tick } = STATUSES[s.id];
      if (!venom || !tick) continue;
      sum += s.value * Math.max(0, Math.floor((s.until - Math.max(now, s.nextTick)) / tick.every) + 1);
      this.items.delete(s.id);
    }
    return sum;
  }

  /** Mærkerne på figuren lige nu. */
  get marks(): Set<StatusMark> {
    return marksOf(this.items.keys());
  }

  get parry(): number {
    let sum = 0;
    for (const id of this.items.keys()) sum += STATUSES[id].parry ?? 0;
    return sum;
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

  /** Står fast: slag kan ikke få en til at vakle. */
  get steady(): boolean {
    return this.any((d) => d.steady);
  }

  get feared(): boolean {
    return this.any((d) => d.fear);
  }

  /** Farten for en spiller: 0, når han er bedøvet eller holdt fast (monstrene regner det selv ud). */
  get moveScale(): number {
    return this.stunned || this.rooted ? 0 : this.speed;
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

const holdsFast = (def: StatusDef) => !!(def.stun || def.root);
/** Tager kontrollen fra den, der har den: kan ikke handle, bevæge sig eller kaste formularer. */
export const takesControl = (id: StatusId): boolean => {
  const def = STATUSES[id];
  return holdsFast(def) || !!def.silence || !!def.fear;
};

/** Fartfaktoren fra statuseffekter i den kodede tekst (til bevægelsesforudsigelse). */
export function speedScaleOf(text: string): number {
  let m = 1;
  for (const { id } of decodeStatuses(text)) m *= holdsFast(STATUSES[id]) ? 0 : (STATUSES[id].speed ?? 1);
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

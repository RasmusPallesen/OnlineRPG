import { MONSTERS, STATUSES, type AbilityDef, type MonsterKind } from "@onlinerpg/shared";

/**
 * Det, en bot ved om fjenderne (6.175): egne kampe og det, andre har fortalt. Den vælger taktik efter det og holder sig fra
 * det, der har slået den. Alt er tal fra rigtige kampe; intet er skrevet på forhånd.
 */
export const TACTICS = ["straight", "guard", "weaken", "control", "distance"] as const;
export type Tactic = (typeof TACTICS)[number];

/** `did`: "Jeg …", `will`: "Så vil jeg …" og `short` til listen for spilmesteren. */
export const TACTIC_TEXT: Record<Tactic, { did: string; will: string; short: string }> = {
  straight: { did: "gik lige på", will: "gå lige på den", short: "gå lige på" },
  guard: { did: "dækkede mig, før jeg slog", will: "dække mig først", short: "dæk dig først" },
  weaken: { did: "svækkede den først", will: "svække den først", short: "svæk den først" },
  control: { did: "bedøvede den", will: "bedøve den", short: "bedøv den" },
  distance: { did: "holdt afstand", will: "holde afstand", short: "hold afstand" },
};

const statuses = (a: AbilityDef, to: "target" | "self") => (a.apply ?? []).filter((s) => s.to === to || (a.target === "ally" && s.to === "target")).map((s) => STATUSES[s.status]);
/** Dækker en selv: skjold, mindre skade eller bedre til at undvige. */
export const isGuard = (a: AbilityDef) => a.kind === "buff" && (a.target === "self" || a.target === "ally") && !a.vanish && statuses(a, "self").some((s) => !s.harmful && (s.absorb || (s.taken ?? 1) < 1 || (s.dodge ?? 0) > 0));
export const isStun = (a: AbilityDef) => !!a.interrupt || (a.target === "enemy" && statuses(a, "target").some((s) => s.stun && !s.breaksOnDamage));
export const isWeakening = (a: AbilityDef) => a.target === "enemy" && !isStun(a) && statuses(a, "target").some((s) => s.harmful && !s.stun && !s.fear);

/** De taktikker, en figur med disse evner kan bruge. */
export function tacticsFor(known: readonly AbilityDef[], ranged: boolean): Tactic[] {
  const can: Record<Tactic, boolean> = { straight: true, guard: known.some(isGuard), weaken: known.some(isWeakening), control: known.some(isStun), distance: ranged };
  return TACTICS.filter((t) => can[t]);
}

/** Kampe mod én slags fjende med én taktik. `score` er summen af karaktererne (-1 nederlag, op mod 1 let sejr). */
export interface Tally {
  n: number;
  wins: number;
  score: number;
}
export interface Fight {
  kind: MonsterKind;
  tactic: Tactic;
  /** Havde den hjælp af andre? */
  together: boolean;
}
/** En erfaring, som den bliver fortalt videre. `from` er den, der selv var med. */
export interface Story extends Fight, Tally {
  from: string;
  /** Fjendens tunge angreb, hvis fortælleren kender det. */
  heavy?: string;
}
export interface LoreData {
  own: Story[];
  heard: Story[];
}

/** Så meget vejer andres kampe i forhold til ens egne, og så mange kampe tæller højst med pr. fortæller. */
const HEARD_WEIGHT = 0.5;
const HEARD_MAX = 6;
/** Det, botten venter af en taktik, den intet ved om. Bedre end det bruger den igen; dårligere, så prøver den noget nyt. */
const UNKNOWN = 0.3;
/** Så tit prøver den noget andet end det bedste, den kender. */
const CURIOUS = 0.15;
/** Så tit prøver den en taktik, hverken den selv eller andre har fortalt om, mod den slags. */
const EXPLORE = 0.4;

/** Så mange sejre over samme slags gider de høre om ved ét bål. */
const SAME_KIND = 2;

const keyOf = (f: Fight) => `${f.kind}|${f.tactic}|${f.together}`;

/** Karakteren for en kamp: et nederlag er -1, og en sejr er bedre, jo mindre den kostede (`lost`: tabt liv som andel af det hele). */
export const fightScore = (won: boolean, lost: number) => (won ? 1 - 0.8 * Math.min(1, lost) : -1);

export class Lore {
  private readonly own = new Map<string, Story>();
  /** Kampen → fortælleren → det nyeste, den har fortalt. Samme kampe tæller derfor kun én gang, uanset hvem man hører dem fra. */
  private readonly heard = new Map<string, Map<string, Story>>();
  private readonly heavies = new Map<MonsterKind, string>();
  /** Skifter, hver gang den lærer noget. */
  version = 0;

  constructor(
    readonly name: string,
    data?: LoreData,
  ) {
    for (const s of data?.own ?? []) if (MONSTERS[s.kind]) this.keep(this.own, s);
    for (const s of data?.heard ?? []) if (MONSTERS[s.kind]) this.hear(s);
  }

  private keep(into: Map<string, Story>, s: Story) {
    into.set(keyOf(s), { ...s });
    if (s.heavy) this.heavies.set(s.kind, s.heavy);
  }

  /** En kamp er slut. */
  record(fight: Fight, won: boolean, lost: number) {
    const was = this.own.get(keyOf(fight)) ?? { ...fight, n: 0, wins: 0, score: 0, from: this.name };
    this.own.set(keyOf(fight), { ...was, n: was.n + 1, wins: was.wins + (won ? 1 : 0), score: was.score + fightScore(won, lost) });
    this.version++;
  }

  /** Den har set eller mærket fjendens tunge angreb og er klar til det næste gang. */
  sawHeavy(kind: MonsterKind, name: string) {
    if (this.heavies.get(kind) === name) return;
    this.heavies.set(kind, name);
    this.version++;
  }
  knowsHeavy(kind: MonsterKind): boolean {
    return this.heavies.has(kind);
  }

  /** Hører en andens erfaring. Returnerer, om der var noget nyt i den. */
  hear(s: Story): boolean {
    if (!this.isNews(s)) return false;
    const by = this.heard.get(keyOf(s)) ?? new Map<string, Story>();
    by.set(s.from, { ...s });
    this.heard.set(keyOf(s), by);
    if (s.heavy) this.heavies.set(s.kind, s.heavy);
    this.version++;
    return true;
  }
  isNews(s: Story): boolean {
    return s.from !== this.name && (this.heard.get(keyOf(s))?.get(s.from)?.n ?? 0) < s.n;
  }

  /** Egne og andres kampe lagt sammen; andres vejer mindre. */
  private weigh(f: Fight): Tally {
    const own = this.own.get(keyOf(f));
    const sum: Tally = own ? { n: own.n, wins: own.wins, score: own.score } : { n: 0, wins: 0, score: 0 };
    for (const s of this.heard.get(keyOf(f))?.values() ?? []) {
      const w = (HEARD_WEIGHT * Math.min(s.n, HEARD_MAX)) / s.n;
      sum.n += s.n * w;
      sum.wins += s.wins * w;
      sum.score += s.score * w;
    }
    return sum;
  }

  /** Den taktik, den tror mest på. */
  best(kind: MonsterKind, together: boolean, can: readonly Tactic[]): Tactic {
    const worth = (tactic: Tactic) => {
      const t = this.weigh({ kind, tactic, together });
      return (t.score + UNKNOWN) / (t.n + 1);
    };
    return can.reduce((a, b) => (worth(b) > worth(a) ? b : a));
  }
  choose(kind: MonsterKind, together: boolean, can: readonly Tactic[], random: () => number = Math.random): Tactic {
    const untried = can.filter((tactic) => this.weigh({ kind, tactic, together }).n === 0);
    if (untried.length === can.length || (untried.length > 0 && random() < EXPLORE)) return untried[Math.floor(random() * untried.length)]!;
    return random() < CURIOUS ? can[Math.floor(random() * can.length)]! : this.best(kind, together, can);
  }

  /** Er der flere nederlag end sejre mod den, egne og andres? */
  fears(kind: MonsterKind, together: boolean): boolean {
    let [wins, losses] = [0, 0];
    for (const tactic of TACTICS) {
      const t = this.weigh({ kind, tactic, together });
      wins += t.wins;
      losses += t.n - t.wins;
    }
    return losses >= HEARD_WEIGHT && losses > wins;
  }

  private told(s: Story): Story {
    const heavy = this.heavies.get(s.kind);
    return { ...s, ...(heavy ? { heavy } : {}) };
  }

  /** Den bedste historie til tilhørerne: helst selv oplevet, helst et nederlag, helst om noget andet end det, der lige er talt om (`heardOf`), og kun noget, mindst én af dem ikke har hørt. */
  storyFor(listeners: readonly Lore[], heardOf: ReadonlyMap<MonsterKind, number> = new Map()): Story | null {
    const news = (s: Story) => listeners.filter((l) => l.isNews(s)).length;
    const rank = (s: Story) => (s.from === this.name ? 100 : 0) + (s.wins < s.n ? 20 : 0) - (heardOf.has(s.kind) ? 110 : 0) + news(s) * 3 + Math.min(s.n, 5);
    const all = [...this.own.values(), ...[...this.heard.values()].flatMap((m) => [...m.values()])].filter((s) => news(s) > 0 && (s.wins < s.n || (heardOf.get(s.kind) ?? 0) < SAME_KIND));
    const best = all.sort((a, b) => rank(b) - rank(a))[0];
    return best ? this.told(best) : null;
  }

  /** Har den oplevet noget, den ikke har fortalt disse? */
  untold(listeners: readonly Lore[]): number {
    return [...this.own.values()].filter((s) => listeners.some((l) => l.isNews(s))).length;
  }

  toJSON(): LoreData {
    return { own: [...this.own.values()].map((s) => this.told(s)), heard: [...this.heard.values()].flatMap((m) => [...m.values()]) };
  }
}

const times = (n: number) => (n === 1 ? "én gang" : `${n} gange`);

/** Historien, som botten fortæller den ved bålet. */
export function tell(s: Story, teller: string): string {
  const name = MONSTERS[s.kind]?.name ?? "Et væsen";
  const { did } = TACTIC_TEXT[s.tactic];
  const losses = s.n - s.wins;
  const ease = s.wins > 0 ? (s.score + losses) / s.wins : 0;
  const how = ease > 0.75 ? "det gik let" : ease > 0.45 ? "det gik godt nok" : "det var lige ved at gå galt";
  const heavy = s.heavy ? ` Hold øje med ${s.heavy}.` : "";
  const company = s.together ? " Jeg var ikke alene." : "";
  const tale =
    losses === 0
      ? `${name}: slået ${times(s.wins)}. Jeg ${did}, og ${how}.${company}`
      : s.wins === 0
        ? `Pas på ${name}! Jeg ${did} og tabte ${times(losses)}.${company}`
        : `${name}: ${s.wins} ${s.wins === 1 ? "sejr" : "sejre"} og ${losses} nederlag, da jeg ${did}.${company}`;
  return s.from === teller ? tale + heavy : `${s.from} fortalte mig: "${tale}"${heavy}`;
}

/** Det, en bot ved, til /bots viden: én linje pr. fjende med det bedste råd og hvem det kommer fra. */
export function loreLines(data: LoreData, own: string): string[] {
  const kinds = new Map<MonsterKind, Story[]>();
  for (const s of [...data.own, ...data.heard]) kinds.set(s.kind, [...(kinds.get(s.kind) ?? []), s]);
  return [...kinds]
    .sort((a, b) => (MONSTERS[a[0]]?.level ?? 0) - (MONSTERS[b[0]]?.level ?? 0))
    .map(([kind, stories]) => {
      const sum = (f: (s: Story) => number) => stories.reduce((n, s) => n + f(s), 0);
      const wins = sum((s) => s.wins);
      const best = stories.reduce((a, b) => (b.score / b.n > a.score / a.n ? b : a));
      const from = [...new Set(stories.map((s) => s.from).filter((n) => n !== own))];
      const heavy = stories.find((s) => s.heavy)?.heavy;
      return `${MONSTERS[kind]?.name ?? kind} (${MONSTERS[kind]?.level ?? "?"}): ${wins} vundet, ${sum((s) => s.n) - wins} tabt. ${wins > 0 ? `Bedst: ${TACTIC_TEXT[best.tactic].short}${best.together ? ", sammen med andre" : ""}` : "Intet har virket endnu"}${heavy ? `. Kender ${heavy}` : ""}${from.length > 0 ? `. Hørt fra ${from.join(", ")}` : ""}`;
    });
}

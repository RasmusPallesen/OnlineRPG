import { benchStart, secretRoll, touch, type BenchRules } from "./bench";
import type { ItemId } from "../items/items";
import { MATERIALS, type MaterialId, type Pouch } from "./materials";
import type { CraftProgress } from "./progress";

/**
 * Alkymiens regler (6.163): bryggen er et punkt på et kort i tåge. Hver ingrediens flytter det sin egen vej, og virkningerne
 * ligger steder, som ikke står i koden: de regnes ud fra et hemmeligt tal, som hver verden har sit eget af.
 */
export const HERBS = ["yarrow", "nettle", "mint", "mushroom", "henbane", "moonflower", "venom", "aether"] as const satisfies readonly MaterialId[];
export type Herb = (typeof HERBS)[number];
export const isHerb = (v: unknown): v is Herb => HERBS.includes(v as Herb);

/** Vejen, hver ingrediens fører bryggen (øst, nord). */
export const HERB_WAY: Record<Herb, readonly [number, number]> = {
  yarrow: [2, 0.7], nettle: [0.3, 2.1], mint: [-1.9, 0.8], mushroom: [1.3, -1.6], henbane: [-0.7, -2.2], moonflower: [-2.9, -1.3], venom: [3.3, -0.9], aether: [-0.6, 3.5],
};
/** Det, en bryg kan blive til. */
export interface Effect {
  id: string;
  name: string;
  level: number;
  item?: ItemId;
  material?: MaterialId;
  /** Så mange giver en jævn bryg; hver kvalitet over giver én mere af et materiale. */
  count: number;
}
export const EFFECTS: readonly Effect[] = [
  { id: "heal", name: "Lægedrik", level: 1, item: "brew_heal", count: 2 },
  { id: "oil", name: "Hærdeolie", level: 2, material: "oil", count: 2 },
  { id: "ink", name: "Runeblæk", level: 3, material: "ink", count: 2 },
  { id: "spirit", name: "Klarvand", level: 5, item: "brew_spirit", count: 2 },
  { id: "bear", name: "Bjørnens drik", level: 7, item: "brew_bear", count: 2 },
  { id: "fox", name: "Rævens drik", level: 8, item: "brew_fox", count: 2 },
  { id: "owl", name: "Uglens drik", level: 10, item: "brew_owl", count: 2 },
  { id: "stone", name: "Stenhud", level: 12, item: "brew_stone", count: 2 },
  { id: "luck", name: "Heldets drik", level: 15, item: "brew_luck", count: 2 },
];
export const effectOf = (id: unknown): Effect | undefined => EFFECTS.find((e) => e.id === id);
export const placeNote = (id: string) => `place:${id}`;
export const pathNote = (id: string, path: readonly Herb[]) => `path:${id}:${path.join(",")}`;

const MAP = 10;
const spots = new Map<number, readonly { effect: Effect; x: number; y: number }[]>();
/** Virkningernes steder i denne verden: de svære ligger længst ude, og ingen af dem ligger oven i hinanden. */
export function effectSpots(secret: number) {
  let out = spots.get(secret);
  if (out) return out;
  const slots = EFFECTS.map((e, i) => ({ i, roll: secretRoll(secret, `slot/${e.id}`) })).sort((a, b) => a.roll - b.roll).map((s) => s.i);
  const turn = secretRoll(secret, "turn") * Math.PI * 2;
  out = EFFECTS.map((effect, i) => {
    const angle = turn + ((slots.indexOf(i) + (secretRoll(secret, `lean/${effect.id}`) - 0.5) * 0.4) / EFFECTS.length) * Math.PI * 2;
    const r = 3.4 + effect.level * 0.36 + secretRoll(secret, `far/${effect.id}`) * 0.8;
    return { effect, x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  });
  spots.set(secret, out);
  return out;
}

export interface BrewState {
  x: number;
  y: number;
  trail: [number, number][];
  path: Herb[];
  last: readonly [number, number];
  sensed: string[];
  /** Det, bryggen blev til. */
  effect: string | null;
}

export const BREW_REACH = 2;
const SIGHT = 2.6;

/** Vejen til en virkning, man har brygget godt før: den, rutinen går. */
export function knownPath(p: CraftProgress, id: string): Herb[] | null {
  const note = p.notes.findLast((n) => n.startsWith(`path:${id}:`));
  const path = note?.slice(`path:${id}:`.length).split(",").filter(isHerb) ?? [];
  return path.length > 0 ? path : null;
}
export function pathCost(path: readonly Herb[]): Pouch {
  const cost: Pouch = {};
  for (const id of path) cost[id] = (cost[id] ?? 0) + 1;
  return cost;
}

const near = (s: BrewState, secret: number) =>
  effectSpots(secret)
    .map((e) => ({ ...e, d: Math.hypot(e.x - s.x, e.y - s.y) }))
    .sort((a, b) => a.d - b.d)[0]!;

/** Kvaliteten efter, hvor tæt på midten bryggen kom. */
export const brewScore = (d: number): number => (d < 0.45 ? 92 : d < 0.9 ? 86 - (d - 0.45) * 40 : d < 1.45 ? 64 - (d - 0.9) * 30 : 44 - (d - 1.45) * 60);

export const ALCHEMY: BenchRules<BrewState> = {
  steps: 9,
  moods: {
    clear: { chance: 0.45, sign: "Vandet i kedlen er klart og stille.", lesson: "Stille vand: urterne går den vej, de plejer." },
    lively: { chance: 0.3, sign: "Vandet drejer rundt af sig selv.", lesson: "Livligt vand: alt kommer lidt længere, end du tror. Brug mindre, eller fortynd." },
    heavy: { chance: 0.25, sign: "Der ligger en hinde over vandet.", lesson: "Tungt vand: urterne når ikke helt frem. Rør en gang mere." },
  },
  start(w, r, h) {
    w.score = benchStart(w, r, h.p);
    return { x: 0, y: 0, trail: [[0, 0]], path: [], last: [0, 0], sensed: [], effect: null };
  },
  acts: ({ s }) => [
    ...HERBS.map((id) => ({ id: `add_${id}`, name: MATERIALS[id].name, text: "Kom det i kedlen.", grip: "blend", cost: { [id]: 1 } })),
    ...(s.path.length ? [{ id: "stir", name: "Rør", text: "Et lille skridt videre ad samme vej.", grip: "stir" }, { id: "water", name: "Fortynd", text: "Tilbage mod midten, et stykke af vejen.", grip: "thin" }] : []),
    { id: "bottle", name: "Tap på flaske", text: "Bryggen bliver til det, den er tættest på.", grip: "tap" },
  ],
  step(w, _r, act, _aim, h) {
    const { s } = w;
    if (act === "bottle") {
      if (s.path.length === 0) return { no: "Der er kun vand i kedlen." };
      w.over = true;
      return "Du hælder op og holder flasken mod lyset.";
    }
    const reach = w.mood === "lively" ? 1.15 : w.mood === "heavy" ? 0.86 : 1;
    const wobble = (grip: string) => (h.random() - 0.5) * (0.5 - 0.09 * touch(h.p, grip));
    let say: string;
    if (act === "water") {
      if (!s.path.length) return { no: "" };
      const back = 0.24 + 0.02 * touch(h.p, "thin");
      s.x *= 1 - back;
      s.y *= 1 - back;
      say = "Farven bliver lysere.";
    } else if (act === "stir") {
      if (!s.path.length) return { no: "" };
      s.x += s.last[0] * 0.24 + wobble("stir") * 0.3;
      s.y += s.last[1] * 0.24 + wobble("stir") * 0.3;
      say = "Skeen trækker en streg gennem overfladen.";
    } else {
      const herb = act.slice(4);
      if (!act.startsWith("add_") || !isHerb(herb)) return { no: "" };
      const [dx, dy] = HERB_WAY[herb];
      s.x += dx * reach + wobble("blend");
      s.y += dy * reach + wobble("blend");
      s.last = [dx, dy];
      s.path.push(herb);
      say = `${MATERIALS[herb].name} synker, og farven skifter.`;
    }
    s.trail.push([Math.round(s.x * 100) / 100, Math.round(s.y * 100) / 100]);
    if (Math.hypot(s.x, s.y) > MAP + 1.5) {
      w.failed = true;
      return "Det bruser op over kanten og æder et hul i gulvet.";
    }
    for (const e of effectSpots(h.secret)) {
      if (s.sensed.includes(e.effect.id) || Math.hypot(e.x - s.x, e.y - s.y) > SIGHT) continue;
      s.sensed.push(e.effect.id);
      say = `Der stiger en damp op. Et sted tæt på ligger ${e.effect.name.toLocaleLowerCase("da")}.`;
    }
    return say;
  },
  finish(w, _r, h) {
    const { s } = w;
    if (w.failed) return null;
    const n = near(s, h.secret);
    // Alvetåren samler bryggen, så den falder på plads.
    const d = n.d * (w.rare ? 0.55 : 1) * (1 - 0.05 * touch(h.p, "tap"));
    if (d > BREW_REACH) {
      w.failed = true;
      return "Det blev til grumset vand. Det lugter af våd hund.";
    }
    s.effect = n.effect.id;
    // Bryggens egen sværhed tæller med i stedet for opskriftens.
    w.score = Math.min(100, brewScore(d) + (w.score - 18) * 0.5);
    return `Det blev til ${n.effect.name.toLocaleLowerCase("da")}.`;
  },
  meters: () => [],
  picture: ({ s }, _r, h) => ({
    kind: "map", x: s.x, y: s.y, trail: s.trail, sight: SIGHT,
    places: effectSpots(h.secret)
      .filter((e) => s.sensed.includes(e.effect.id) || h.p.notes.includes(placeNote(e.effect.id)))
      .map((e) => ({ x: e.x, y: e.y, name: e.effect.name, known: h.p.notes.includes(placeNote(e.effect.id)) })),
  }),
};
export const BREW_MAP = MAP;

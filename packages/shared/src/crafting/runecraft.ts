import { benchStart, strength, type BenchRules } from "./bench";

/** Runekunstens regler (6.163): skriv dybt nok, før vildskaben løber af med dig. En smule vildskab er ikke kun af det onde. */
export interface RuneState {
  depth: number;
  wild: number;
  /** Hvad runen vil lige nu. Svarer grebet til det, bliver linjen smuk. */
  call: RuneCall;
}
type RuneCall = "calm" | "tug" | "stall";
type RuneAct = "careful" | "deep" | "free" | "breathe";

/** Hvor smuk linjen bliver, når man svarer runen sådan. */
const ANSWER: Record<RuneAct, Record<RuneCall, number>> = {
  careful: { calm: 13, tug: 2, stall: 1 },
  deep: { calm: 4, tug: 0, stall: 13 },
  free: { calm: 0, tug: 9, stall: 4 },
  breathe: { calm: 1, tug: 9, stall: -2 },
};
const CALL_SIGN: Record<RuneCall, string> = {
  calm: "Den ligger stille og lader sig skrive.",
  tug: "Den rykker i pennen og vil afsted.",
  stall: "Den holder igen. Stregen vil ikke rigtig ned.",
};
const nextCall = (mood: string, random: () => number): RuneCall => {
  const [tug, stall] = mood === "hungry" ? [0.5, 0.2] : mood === "sleepy" ? [0.15, 0.55] : [0.28, 0.27];
  const roll = random();
  return roll < tug ? "tug" : roll < tug + stall ? "stall" : "calm";
};

export const RUNE_DEPTH = 100;

export const RUNECRAFT: BenchRules<RuneState> = {
  steps: 8,
  moods: {
    still: { chance: 0.4, sign: "Blækket ligger blankt og venter.", lesson: "Stille blæk: det gør, hvad hånden gør." },
    hungry: { chance: 0.32, sign: "Blækket trækker i pennen.", lesson: "Sultent blæk: dybe streger vækker det dobbelt. Hold pusterum, når den rykker." },
    sleepy: { chance: 0.28, sign: "Blækket tørrer, næsten før du har skrevet.", lesson: "Søvnigt blæk: lette streger når ikke ned. Skriv dybt, når den holder igen." },
  },
  start(w, r, h, power) {
    w.score = benchStart(w, r, h.p) - 6 - (power - 1) * 3;
    return { depth: 0, wild: 6 + 9 * power + Math.round(h.random() * 10), call: nextCall(w.mood, h.random) };
  },
  acts: ({ s }) => [
    { id: "careful", name: "Let streg", text: "Smuk og rolig, men den når ikke dybt.", grip: "line" },
    { id: "deep", name: "Dyb streg", text: "Når langt ned og vækker noget.", grip: "line" },
    { id: "free", name: "Frit løb", text: "Lad runen skrive sig selv. Meget dybde og meget vildskab.", grip: "wild" },
    { id: "breathe", name: "Pusterum", text: "Læg hånden fladt på den, til den falder til ro.", grip: "calm" },
    ...(s.depth >= RUNE_DEPTH ? [{ id: "bind", name: "Bind den", text: "Sæt den sidste prik. Runen beholder den vildskab, den har nu.", grip: "bind" }] : []),
  ],
  step(w, _r, act, _aim, h) {
    const { s } = w;
    if (act === "bind") {
      if (s.depth < RUNE_DEPTH) return { no: "Den er ikke dyb nok endnu." };
      w.score += 14 * strength(h.p, "bind");
      w.over = true;
      return "Du sætter prikken. Der bliver stille et øjeblik.";
    }
    if (act !== "careful" && act !== "deep" && act !== "free" && act !== "breathe") return { no: "" };
    const fit = ANSWER[act][s.call];
    const surge = h.random() * 9;
    const grip = act === "free" ? "wild" : act === "breathe" ? "calm" : "line";
    w.score += fit * strength(h.p, grip);
    if (act === "breathe") s.wild = Math.max(0, s.wild - 22 * strength(h.p, grip));
    else if (act === "careful") {
      s.depth += (w.mood === "sleepy" ? 16 : 21) * strength(h.p, grip);
      s.wild += 3 + surge * 0.5;
    } else if (act === "deep") {
      s.depth += 34 * strength(h.p, grip);
      s.wild += (12 + surge) * (w.mood === "hungry" ? 1.6 : 1);
    } else {
      s.depth += 46 * strength(h.p, grip);
      s.wild += (24 + surge * 2) / strength(h.p, grip);
    }
    const say = fit >= 9 ? { careful: "Stregen ligger tyndt og rent.", deep: "Noget dernede vågner og læser med.", free: "Pennen løber, og du løber med.", breathe: "Du mærker den trække vejret langsommere." }[act] : fit >= 4 ? "Det går. Men I er ikke helt enige, runen og dig." : "Runen ville noget andet. Linjen knækker.";
    s.call = nextCall(w.mood, h.random);
    if (s.wild >= 100) {
      w.failed = true;
      return "Runen slår ud som en gnist og brænder sig selv væk. Dine øjenbryn også.";
    }
    return say;
  },
  finish(w) {
    if (!w.over && !w.failed) w.failed = true;
    return w.failed && w.s.wild < 100 ? "Den nåede aldrig at blive bundet. Stregerne falmer." : null;
  },
  meters: ({ s }) => [
    { label: "Dybde", value: Math.min(100, s.depth), tone: "#7fa8e8", tip: "Når den er fuld, kan runen bindes." },
    { label: "Vildskab", value: s.wild, tone: s.wild > 75 ? "#d2502c" : "#9a6ad0", marks: [25, 50, 75], tip: "Runen beholder den vildskab, den bliver bundet med. En vild rune er stærkere og mere uforudsigelig. Ved 100 brænder den væk." },
  ],
  picture: ({ s }) => ({ kind: "rune", depth: Math.min(1, s.depth / RUNE_DEPTH), wild: Math.min(1, s.wild / 100) }),
  sign: ({ s }) => (s.depth >= RUNE_DEPTH ? "Runen er dyb nok til at blive bundet." : CALL_SIGN[s.call]),
};

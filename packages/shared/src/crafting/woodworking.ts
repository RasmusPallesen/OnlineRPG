import { benchStart, strength, swing, touch, type BenchRules } from "./bench";

/** Træarbejdets regler (6.162): skær med årerne og ikke imod dem, og stop, når tykkelsen er rigtig. */
const SEGMENTS = 5;
const LOOKS = 2;
type Grain = "up" | "down" | "knot";

export interface WoodState {
  grain: Grain[];
  /** Hvad årerne ligner. De kan sno sig indeni. */
  shown: Grain[];
  looked: boolean[];
  at: number;
  /** Hvor meget der er taget af, og feltet, hvor tykkelsen er rigtig. */
  cut: number;
  window: [number, number];
  steamed: boolean;
  looks: number;
  sanded: number;
  marks: string;
}

const LETTER: Record<Grain, string> = { up: "u", down: "d", knot: "k" };

export const WOODWORKING: BenchRules<WoodState> = {
  steps: 9,
  moods: {
    calm: { chance: 0.4, sign: "Årerne løber jævnt, og træet er tørt.", lesson: "Roligt træ: stol på årerne, og skær dybt, når de er med dig." },
    twisted: { chance: 0.32, sign: "Årerne ser lige ud, men de glimter skævt i lyset.", lesson: "Snoet træ: årerne lyver oftere. Se efter, før du skærer dybt." },
    green: { chance: 0.28, sign: "Der er stadig saft i det, og spånerne krøller.", lesson: "Friskt træ: der ryger mere af for hvert snit. Tag det let." },
  },
  start(w, r, h) {
    w.score = benchStart(w, r, h.p) - 4;
    const grain = Array.from({ length: SEGMENTS }, (): Grain => {
      const roll = h.random();
      return roll < 0.18 ? "knot" : roll < 0.59 ? "up" : "down";
    });
    const lie = w.mood === "twisted" ? 0.42 : 0.13;
    const shown = grain.map((g): Grain => (g !== "knot" && h.random() < lie ? (g === "up" ? "down" : "up") : g));
    const lo = Math.round(62 + h.random() * 14);
    return { grain, shown, looked: grain.map(() => false), at: 0, cut: 0, window: [lo, lo + 11], steamed: false, looks: LOOKS, sanded: 0, marks: "" };
  },
  acts({ s }) {
    if (s.at >= SEGMENTS)
      return [
        { id: "sand", name: "Slib", text: "Tager en smule af og gør det glat.", grip: "finish" },
        { id: "done", name: "Læg det fra dig", text: "Det er, som det skal være.", grip: "finish" },
      ];
    return [
      { id: "deep_up", name: "Dybt snit opad", text: "Tager meget af. Skal følge årerne.", grip: "carve" },
      { id: "deep_down", name: "Dybt snit nedad", text: "Tager meget af. Skal følge årerne.", grip: "carve" },
      { id: "light_up", name: "Let snit opad", text: "Tager lidt af og tilgiver mere.", grip: "carve" },
      { id: "light_down", name: "Let snit nedad", text: "Tager lidt af og tilgiver mere.", grip: "carve" },
      { id: "rasp", name: "Rasp", text: "Er ligeglad med årerne. Bedst til knaster.", grip: "rasp" },
      ...(s.steamed ? [] : [{ id: "steam", name: "Damp", text: "Næste snit kan ikke flænse, men træet svulmer lidt.", grip: "bend" }]),
      ...(s.looks > 0 && !s.looked[s.at] ? [{ id: "look", name: `Se efter (${s.looks})`, text: "Drej emnet i lyset, og se, hvordan årerne virkelig løber her.", grip: "read" }] : []),
    ];
  },
  step(w, _r, act, _aim, h) {
    const { s } = w;
    if (s.at >= SEGMENTS) {
      if (act === "done") {
        w.over = true;
        return "Du vejer det i hånden og lægger det fra dig.";
      }
      if (act !== "sand") return { no: "" };
      s.cut += 4;
      w.score += (5 * strength(h.p, "finish")) / (1 + s.sanded++);
      return "Støvet drysser, og fladen bliver blank.";
    }
    if (act === "look") {
      if (s.looks <= 0 || s.looked[s.at]) return { no: "Du har set det, der er at se." };
      s.looks--;
      const to = Math.min(SEGMENTS, s.at + 1 + Math.floor(touch(h.p, "read") / 2));
      for (let i = s.at; i < to; i++) {
        s.looked[i] = true;
        s.shown[i] = s.grain[i]!;
      }
      // At se efter koster opmærksomhed, ikke et greb.
      w.step--;
      return s.grain[s.at] === "knot" ? "En knast, og den går dybt." : "Nu kan du se, hvor årerne vil hen.";
    }
    if (act === "steam") {
      if (s.steamed) return { no: "Træet er varmt og blødt." };
      s.steamed = true;
      s.cut = Math.max(0, s.cut - 5);
      w.score += 2 * strength(h.p, "bend");
      return "Dampen trækker ind, og træet bliver føjeligt.";
    }
    const g = s.grain[s.at]!;
    const more = (w.mood === "green" ? 1.3 : 1) * swing(h, act === "rasp" ? "rasp" : "carve", 0.2);
    let say: string;
    if (act === "rasp") {
      s.cut += 7 * more;
      w.score += (g === "knot" ? 11 : 4) * strength(h.p, "rasp");
      say = g === "knot" ? "Knasten bliver rund og glat." : "Raspen tager jævnt, men den efterlader ridser.";
    } else {
      const m = /^(deep|light)_(up|down)$/.exec(act);
      if (!m) return { no: "" };
      const deep = m[1] === "deep";
      const right = g === m[2];
      s.cut += (deep ? 19 : 11) * more;
      if (right) {
        w.score += (deep ? 13 : 8.5) * strength(h.p, "carve");
        say = deep ? "En lang, ren spån. Det synger i kniven." : "Spånen krøller fint.";
      } else if (s.steamed) {
        w.score += 3;
        say = "Det river i træet, men dampen redder det.";
      } else {
        w.score -= g === "knot" ? (deep ? 13 : 6) : deep ? 11 : 4;
        s.cut += deep ? 7 : 2;
        say = g === "knot" ? "Kniven hugger fast i knasten." : "Det flænser. Årerne løb den anden vej.";
      }
      s.steamed = false;
    }
    s.marks += act === "rasp" ? "r" : act.startsWith("deep") ? "D" : "l";
    s.at++;
    return say;
  },
  finish(w) {
    const { cut, window: [lo, hi], at } = w.s;
    if (at < SEGMENTS) {
      w.score -= (SEGMENTS - at) * 14;
      return "Den ene ende står stadig rå.";
    }
    const off = cut < lo ? lo - cut : cut > hi ? cut - hi : 0;
    if (off === 0) w.score += 22;
    else w.score += Math.max(-24, 12 - off * 2);
    if (cut > 125) w.failed = true;
    return w.failed ? "Der er ikke træ nok tilbage. Det knækker." : off === 0 ? "Tykkelsen er lige, som den skal være." : cut < lo ? "Det er stadig lidt tungt i den ene side." : "Det er blevet en smule for tyndt.";
  },
  meters: ({ s }) => [
    { label: "Taget af", value: (s.cut / 125) * 100, tone: "#caa27a", window: [(s.window[0] / 125) * 100, (s.window[1] / 125) * 100], tip: "Stop i det lyse felt. For lidt er klodset, og for meget knækker." },
  ],
  picture: ({ s, base }) => ({ kind: "wood", grain: s.shown.map((g, i) => (s.looked[i] ? LETTER[g].toUpperCase() : LETTER[g])).join(""), at: s.at, cuts: s.marks, stuff: base ?? "pine" }),
  sign: ({ s }) => (s.at >= SEGMENTS ? "Formen er der. Nu mangler kun det sidste." : s.shown[s.at] === "knot" ? "Her sidder en knast." : `Her ser årerne ud til at løbe ${s.shown[s.at] === "up" ? "opad" : "nedad"}.`),
};

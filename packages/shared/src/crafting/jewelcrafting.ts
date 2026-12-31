import { benchStart, strength, touch, type BenchRules } from "./bench";

/** Juvelkunstens regler (6.163): hver facet giver mere ild og mere spænding, og et sted i stenen sidder et brist. */
export interface GemState {
  shine: number;
  strain: number;
  /** Så meget spænding kan den tåle. */
  limit: number;
  /** Det, luppen har vist: bristet ligger et sted imellem. */
  seen: [number, number] | null;
  facets: number;
  polished: number;
  turned: number;
}

const WIDEST = 120;

export const JEWELCRAFTING: BenchRules<GemState> = {
  steps: 9,
  moods: {
    clear: { chance: 0.4, sign: "Lyset går lige igennem den.", lesson: "Klar sten: den gør, hvad den lover. Brug luppen, og gå tæt på." },
    milky: { chance: 0.3, sign: "Der ligger en tåge dybt inde i den.", lesson: "Mælket sten: den tåler mindre, men hver facet lyser mere op." },
    stubborn: { chance: 0.3, sign: "Hjulet hyler, når du lægger den til.", lesson: "Hård sten: den tåler meget og lyser langsomt. Tag de store facetter." },
  },
  start(w, r, h) {
    w.score = benchStart(w, r, h.p) - 2;
    return { shine: 0, strain: 0, limit: Math.round((w.mood === "milky" ? 48 : w.mood === "stubborn" ? 78 : 58) + h.random() * 42), seen: null, facets: 0, polished: 0, turned: 0 };
  },
  acts: ({ s }) => [
    { id: "bold", name: "Stor facet", text: "Meget ild, meget spænding.", grip: "facet" },
    { id: "fine", name: "Lille facet", text: "Lidt ild, lidt spænding.", grip: "facet" },
    ...(s.turned < 2 ? [{ id: "turn", name: "Vend stenen", text: "Lad den hvile på en anden side. Spændingen falder.", grip: "turn" }] : []),
    { id: "polish", name: "Polér", text: "Sikker glans, men mindre for hver gang.", grip: "polish" },
    { id: "loupe", name: "Lup", text: "Se, omtrent hvor meget den kan holde til endnu.", grip: "loupe" },
    { id: "done", name: "Sæt den i fatningen", text: "Stop, mens den er hel.", grip: "polish" },
  ],
  step(w, _r, act, _aim, h) {
    const { s } = w;
    if (act === "done") {
      if (s.facets < 2) return { no: "Den er stadig kun en sten. Slib mindst to facetter." };
      w.over = true;
      return "Den klikker på plads i fatningen.";
    }
    if (act === "loupe") {
      const doubt = 15 - 2.4 * touch(h.p, "loupe");
      const mid = s.limit + (h.random() - 0.5) * doubt;
      s.seen = [Math.max(s.strain, mid - doubt), mid + doubt];
      return "Der er bristet, fint som et hår. Nu ved du nogenlunde, hvor det sidder.";
    }
    if (act === "turn") {
      if (s.turned >= 2) return { no: "Den har ikke flere sider at hvile på." };
      s.turned++;
      s.strain = Math.max(0, s.strain - 19 * strength(h.p, "turn"));
      return "Du lader den køle af. Den falder til ro.";
    }
    if (act === "polish") {
      w.score += (7 * strength(h.p, "polish")) / (1 + s.polished++);
      s.strain += 2;
      return s.polished > 2 ? "Den kan næsten ikke blive blankere." : "Klædet bliver sort, og stenen bliver lys.";
    }
    if (act !== "bold" && act !== "fine") return { no: "" };
    const bold = act === "bold";
    const light = (bold ? 11.5 : 6) * (w.mood === "milky" ? 1.25 : w.mood === "stubborn" ? 0.88 : 1) * strength(h.p, "facet");
    s.strain += bold ? 14 + h.random() * 14 : 6 + h.random() * 6;
    s.facets++;
    if (s.strain > s.limit) {
      w.failed = true;
      return "Et lille kling. Den er i to stykker, og ingen af dem er noget værd.";
    }
    w.score += light;
    s.shine += light;
    return s.limit - s.strain < 12 ? "Den synger højt og tyndt. Den er på kanten." : bold ? "Ilden springer op i den." : "En smal kant af lys mere.";
  },
  finish(w) {
    if (w.over || w.failed) return null;
    if (w.s.facets < 2) w.failed = true;
    return w.failed ? "Den blev aldrig andet end en sten." : null;
  },
  meters: ({ s }) => [
    {
      label: "Spænding", value: (s.strain / WIDEST) * 100, tone: "#c0503c", tip: "Et sted til højre sidder bristet. Luppen fortæller cirka hvor.",
      ...(s.seen ? { window: [(s.seen[0] / WIDEST) * 100, Math.min(100, (s.seen[1] / WIDEST) * 100)] as const } : {}),
    },
  ],
  picture: ({ s, base }, r) => ({ kind: "gem", facets: s.facets, stone: r.target === "gem" ? (base ?? "quartz") : r.extra.garnet ? "garnet" : "quartz", strain: Math.min(1, s.strain / WIDEST) }),
};

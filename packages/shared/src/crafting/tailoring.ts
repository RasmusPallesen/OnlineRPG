import { benchStart, strength, swing, touch, type BenchRules } from "./bench";

/** Skrædderiets regler (6.163): find det gode skind, læg mønstret uden om hullerne, og sy, så stingene passer til trækket. */
export const HIDE_W = 7;
export const HIDE_H = 5;
const HOLE = 0, THIN = 1, PLAIN = 2, FINE = 3;
const FEELS = 3;
const STITCHES = 3;
type Cell = readonly [number, number];

const SHAPES: Record<string, readonly Cell[]> = {
  strip: [[0, 0], [1, 0], [2, 0]],
  corner: [[0, 0], [1, 0], [0, 1]],
  square: [[0, 0], [1, 0], [0, 1], [1, 1]],
  step: [[0, 0], [1, 0], [1, 1], [2, 1]],
  tee: [[0, 0], [1, 0], [2, 0], [1, 1]],
  body: [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
};
const PATTERNS: Record<string, readonly string[]> = {
  gloves: ["corner", "corner"], shoes: ["strip", "strip"], cap: ["square", "strip"], cloak: ["body", "strip"], pouch: ["square", "square"],
  robe: ["body", "square"], vest: ["body", "corner"], trousers: ["strip", "strip", "square"], shoulders: ["tee", "tee"], boots: ["step", "step"],
  mantle: ["body", "tee", "strip"], pack: ["body", "square", "strip"],
};

export interface SewState {
  cells: number[];
  seen: boolean[];
  used: boolean[];
  pieces: string[];
  at: number;
  turn: number;
  feels: number;
  /** Værdien af det, der er klippet, og hvor mange felter det var. */
  worth: number;
  area: number;
  /** Trækket i de tre sømme (0-100). */
  pull: number[];
  sewn: number;
  waxed: boolean;
}

/** Mønsterdelen, som den ligger nu. */
export function pieceCells(name: string, turn: number): Cell[] {
  let cells = SHAPES[name]!.map(([x, y]): Cell => [x, y]);
  for (let i = 0; i < turn % 4; i++) cells = cells.map(([x, y]): Cell => [-y, x]);
  const [mx, my] = [Math.min(...cells.map((c) => c[0])), Math.min(...cells.map((c) => c[1]))];
  return cells.map(([x, y]): Cell => [x - mx, y - my]);
}

const at = (x: number, y: number) => y * HIDE_W + x;
const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < HIDE_W && y < HIDE_H;
const free = (s: SewState, x: number, y: number) => inside(x, y) && s.cells[at(x, y)] !== HOLE && !s.used[at(x, y)];
export function fitsAnywhere(s: SewState): boolean {
  const name = s.pieces[s.at];
  if (!name) return false;
  for (let turn = 0; turn < 4; turn++) for (let y = 0; y < HIDE_H; y++) for (let x = 0; x < HIDE_W; x++) if (pieceCells(name, turn).every(([a, b]) => free(s, x + a, y + b))) return true;
  return false;
}

const cutting = (s: SewState) => s.at < s.pieces.length;
const pullWord = (v: number) => (v > 66 ? "Sømmen trækker hårdt." : v > 33 ? "Sømmen ligger jævnt." : "Sømmen hænger løst.");

export const TAILORING: BenchRules<SewState> = {
  // Nok til at klippe, mærke efter, vokse og sy: man løber ikke tør.
  steps: 10,
  moods: {
    even: { chance: 0.4, sign: "Det ligger fladt og roligt på bordet.", lesson: "Roligt stof: stingene skal passe til trækket, og så går det." },
    stretchy: { chance: 0.3, sign: "Det giver sig under fingeren og bliver ved med at give sig.", lesson: "Strækvilligt stof: sømmen trækker mindre, end den ser ud til. Hold dig fra de små sting." },
    stiff: { chance: 0.3, sign: "Det knirker, når du folder det.", lesson: "Stift stof: voks tråden, før du syr, ellers springer stingene." },
  },
  start(w, r, h) {
    w.score = benchStart(w, r, h.p);
    const cells = Array.from({ length: HIDE_W * HIDE_H }, () => {
      const roll = h.random();
      return roll < 0.08 ? HOLE : roll < 0.32 ? THIN : roll < 0.74 ? PLAIN : FINE;
    });
    return {
      cells, seen: cells.map(() => false), used: cells.map(() => false), pieces: [...(PATTERNS[r.id] ?? ["square", "strip"])], at: 0, turn: 0, feels: FEELS, worth: 0, area: 0,
      pull: Array.from({ length: STITCHES }, () => Math.round(h.random() * 100)), sewn: 0, waxed: false,
    };
  },
  acts(w) {
    const { s } = w;
    if (cutting(s)) {
      return [
        { id: "cut", name: "Klip", text: "Peg på stoffet, og klip delen ud der.", grip: "cut", aim: true },
        ...(s.feels > 0 ? [{ id: "feel", name: `Mærk efter (${s.feels})`, text: "Peg, og find de tynde og de fine steder omkring fingeren.", grip: "feel", aim: true }] : []),
        { id: "turn", name: "Vend delen", text: "Drej mønstret en kvart omgang.", grip: "cut" },
        ...(fitsAnywhere(s) ? [] : [{ id: "patch", name: "Lap", text: "Der er ikke plads til delen. Stykk den sammen af rester.", grip: "stitch" }]),
      ];
    }
    return [
      { id: "small", name: "Små sting", text: "Holder et hårdt træk. Svækker tyndt stof.", grip: "stitch" },
      { id: "even", name: "Jævne sting", text: "Går an til det meste og er bedst til det rolige.", grip: "stitch" },
      { id: "long", name: "Lange sting", text: "Til en løs søm. De springer, hvis den trækker.", grip: "stitch" },
      ...(s.waxed ? [] : [{ id: "wax", name: "Voks tråden", text: "Resten af stingene glider lettere.", grip: "finish" }]),
    ];
  },
  step(w, _r, act, aim, h) {
    const { s } = w;
    const [x, y] = [aim[0] ?? -1, aim[1] ?? -1];
    if (cutting(s)) {
      if (act === "turn") {
        // At vende delen koster ikke noget greb.
        s.turn = (s.turn + 1) % 4;
        return { no: "" };
      }
      if (act === "feel") {
        if (s.feels <= 0) return { no: "Fingrene kan ikke mærke mere." };
        if (!inside(x, y)) return { no: "Peg på stoffet." };
        s.feels--;
        const reach = 1 + (touch(h.p, "feel") >= 3 ? 1 : 0);
        for (let j = -reach; j <= reach; j++) for (let i = -reach; i <= reach; i++) if (inside(x + i, y + j)) s.seen[at(x + i, y + j)] = true;
        return "Du lader fingeren glide hen over det. Her er tyndt, og dér er det fint.";
      }
      if (act === "patch") {
        if (fitsAnywhere(s)) return { no: "Der er stadig plads til delen." };
        s.at++;
        s.turn = 0;
        w.score -= 14;
        return "Du stykker delen sammen af rester. Det kan ses.";
      }
      if (act !== "cut") return { no: "" };
      const cells = pieceCells(s.pieces[s.at]!, s.turn);
      if (!cells.every(([a, b]) => free(s, x + a, y + b))) return { no: "Der er delen ikke plads til." };
      let sum = 0;
      for (const [a, b] of cells) {
        const i = at(x + a, y + b);
        s.used[i] = true;
        const v = s.cells[i]!;
        sum += v === FINE ? 1 : v === PLAIN ? 0.72 : -0.1;
      }
      s.worth += sum;
      s.area += cells.length;
      s.at++;
      s.turn = 0;
      const mean = sum / cells.length;
      w.score += (cells.length / PIECE_AREA(s)) * 40 * mean * strength(h.p, "cut");
      return mean > 0.85 ? "Saksen løber. Det er det bedste, der var." : mean > 0.6 ? "Et pænt stykke." : "Der var en tynd plet midt i det.";
    }
    if (act === "wax") {
      if (s.waxed) return { no: "Tråden er vokset." };
      s.waxed = true;
      w.score += 5 * strength(h.p, "finish");
      return "Tråden bliver mørk og glat.";
    }
    const want = act === "small" ? 85 : act === "even" ? 50 : act === "long" ? 15 : null;
    if (want === null) return { no: "" };
    const pull = Math.max(0, s.pull[s.sewn]! - (w.mood === "stretchy" ? 25 : 0));
    const off = Math.abs(pull - want);
    const fit = Math.max(-0.4, 1 - off / 38);
    const snap = w.mood === "stiff" && !s.waxed;
    w.score += (10.5 * fit * strength(h.p, "stitch") * swing(h, "stitch") + (s.waxed ? 2 : 0)) * (snap ? 0.35 : 1) - (snap ? 3 : 0);
    if (act === "small" && s.worth / Math.max(1, s.area) < 0.55) w.score -= 4;
    s.sewn++;
    if (s.sewn >= STITCHES) w.over = true;
    return snap ? "Tråden springer to gange, før sømmen sidder." : fit > 0.7 ? "Stingene lægger sig, som om de altid havde været der." : fit > 0.2 ? "Sømmen holder." : "Sømmen slår folder.";
  },
  meters: (w) => [
    { label: "Klip", value: w.s.area ? Math.max(0, (w.s.worth / w.s.area) * 100) : 0, tone: "#a9774a", tip: "Hvor godt stof der er kommet med indtil nu." },
    { label: "Sømme", value: (w.s.sewn / STITCHES) * 100, tone: "#b0563f" },
  ],
  picture: (w) => ({
    kind: "hide", w: HIDE_W, h: HIDE_H, stuff: w.base ?? "linen", piece: cutting(w.s) ? pieceCells(w.s.pieces[w.s.at]!, w.s.turn) : null,
    cells: w.s.cells.map((v, i) => (w.s.used[i] ? "x" : v === HOLE ? "#" : v === FINE && w.s.seen[i] ? "*" : !w.s.seen[i] ? "." : v === THIN ? "-" : "o")).join(""),
  }),
  sign: (w) => (cutting(w.s) ? `Del ${w.s.at + 1} af ${w.s.pieces.length} skal klippes.` : w.s.sewn < STITCHES ? pullWord(w.s.pull[w.s.sewn]!) : null),
};
const PIECE_AREA = (s: SewState) => s.pieces.reduce((n, id) => n + SHAPES[id]!.length, 0);

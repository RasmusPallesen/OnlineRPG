import { benchStart, secretRoll, strength, touch, type BenchRules } from "./bench";
import type { MaterialId } from "./materials";

/** Madlavningens regler (6.162): ilden lever sit eget liv. Maden skal være mør, uden at den brænder på, og hver ret har en yndlingsurt. */
export const SPICES = ["yarrow", "nettle", "mint", "mushroom", "salt"] as const satisfies readonly MaterialId[];
export type Spice = (typeof SPICES)[number];
const SPICE_NAME: Record<Spice, string> = { yarrow: "røllike", nettle: "nælde", mint: "mynte", mushroom: "svamp", salt: "salt" };

/** Krydderierne fra det, retten holder mest af, til det, den slet ikke kan lide. */
export const tastes = (dish: string, secret: number): Spice[] => [...SPICES].sort((a, b) => secretRoll(secret, `${dish}/${a}`) - secretRoll(secret, `${dish}/${b}`));
export const spiceNote = (dish: string) => `spice:${dish}`;

export interface CookState {
  heat: number;
  done: number;
  burnt: number;
  want: number;
  spiced: Spice[];
  stirred: number;
  lid: boolean;
}

export const COOKING: BenchRules<CookState> = {
  steps: 8,
  moods: {
    steady: { chance: 0.4, sign: "Gløderne ligger jævnt.", lesson: "Rolig ild: den bliver, hvor du lægger den." },
    gusty: { chance: 0.3, sign: "Vinden tager i flammerne.", lesson: "Urolig ild: varmen springer. Læg låg på, så maden ikke mærker det." },
    fatty: { chance: 0.3, sign: "Det spytter og hvæser, så snart det rammer gryden.", lesson: "Fed mad: den brænder på dobbelt så hurtigt. Rør tidligt." },
  },
  start(w, r, h) {
    w.score = benchStart(w, r, h.p) - 2;
    return { heat: 35 + Math.round(h.random() * 20), done: 0, burnt: 0, want: Math.round(70 + h.random() * 16), spiced: [], stirred: 0, lid: false };
  },
  acts: ({ s }) => [
    { id: "wood", name: "Læg på", text: "Mere ild. Den tager et øjeblik om at få fat.", grip: "fire" },
    { id: "ash", name: "Skub fra", text: "Træk gryden ud til gløderne.", grip: "fire" },
    { id: "stir", name: "Rør", text: "Løsner det, der er ved at sætte sig.", grip: "stir" },
    ...(s.lid ? [] : [{ id: "lid", name: "Læg låg på", text: "Holder på varmen og lukker vinden ude.", grip: "time" }]),
    ...SPICES.filter((id) => !s.spiced.includes(id) && s.spiced.length < 2).map((id) => ({ id: `spice_${id}`, name: `Kom ${SPICE_NAME[id]} i`, text: "Nogle retter elsker det, og andre tager skade.", grip: "season", cost: { [id]: 1 } })),
    { id: "serve", name: "Tag det af", text: "Nu er det færdigt.", grip: "time" },
  ],
  step(w, r, act, _aim, h) {
    const { s } = w;
    if (act === "serve") {
      if (s.done < 20) return { no: "Det er helt råt endnu." };
      w.over = true;
      return "Du løfter gryden af. Folk vender hovedet.";
    }
    let say = "";
    if (act === "wood") s.heat += 24 * strength(h.p, "fire");
    else if (act === "ash") s.heat -= 26 * strength(h.p, "fire");
    else if (act === "stir") {
      s.burnt = Math.max(0, s.burnt - 24 * strength(h.p, "stir"));
      w.score += (4 * strength(h.p, "stir")) / (1 + s.stirred++);
      say = "Skeen skraber i bunden, og det løsner sig.";
    } else if (act === "lid") {
      if (s.lid) return { no: "Låget er på." };
      s.lid = true;
      say = "Låget klaprer og falder til ro.";
    } else {
      const spice = SPICES.find((id) => act === `spice_${id}`);
      if (!spice || s.spiced.includes(spice) || s.spiced.length >= 2) return { no: "" };
      s.spiced.push(spice);
      const rank = tastes(r.id, h.secret).indexOf(spice);
      w.score += [17, 9, 3, -4, -10][rank]! * (rank < 3 ? strength(h.p, "season") : 1);
      say = ["Du smager og bliver stille. Det var netop det, der manglede.", "Det klæder den.", "Det gør hverken fra eller til.", "Hm. Det bliver lidt skarpt.", "Du skynder dig at drikke et glas vand."][rank]!;
    }
    const gust = (w.mood === "gusty" ? 22 : 9) * (s.lid ? 0.35 : 1) * (1 - 0.1 * touch(h.p, "fire"));
    s.heat = Math.min(100, Math.max(8, s.heat + (h.random() - 0.5) * 2 * gust));
    s.done += (s.heat / 4) * (s.lid ? 1.15 : 1);
    s.burnt += (Math.max(0, s.heat - 48) / 2.4) * (w.mood === "fatty" ? 1.9 : 1);
    if (s.burnt >= 100) {
      w.failed = true;
      return "Der står sort røg op. Det er ikke mad længere.";
    }
    if (say) return say;
    return s.heat > 75 ? "Flammerne slikker op ad siden." : s.heat > 45 ? "Det bobler, som det skal." : "Det småsnurrer.";
  },
  finish(w) {
    const { done, want, burnt } = w.s;
    const off = Math.abs(done - want);
    const late = done > want + 8;
    w.score += Math.max(-20, 46 - Math.max(0, off - 4) * 2.4) - Math.max(0, burnt - 18) * 0.55;
    if (done < 40) w.failed = true;
    return w.failed ? "Det er stadig råt indeni." : off <= 6 ? "Mørt hele vejen igennem." : late ? "Det har fået lidt for meget." : "Det kunne godt have haft et øjeblik mere.";
  },
  meters: ({ s }, _r, h) => [
    { label: "Ild", value: s.heat, tone: s.heat > 75 ? "#ff8a3c" : s.heat > 45 ? "#d2602c" : "#7a3a24", tip: "Høj varme er hurtig, men den brænder på." },
    { label: "Mørhed", value: Math.min(100, s.done), tone: "#a2603a", tip: "Den skal være mør, ikke kogt i stykker.", ...(touch(h.p, "time") > 0 ? { window: [s.want - 14 + 2 * touch(h.p, "time"), Math.min(100, s.want + 14 - 2 * touch(h.p, "time"))] as const } : {}) },
    { label: "Brændt på", value: s.burnt, tone: "#3a3230", marks: [18] },
  ],
  picture: ({ s }) => ({ kind: "pot", heat: s.heat, done: Math.min(100, s.done), smoke: Math.min(1, s.burnt / 100) }),
  sign: ({ s }) => (s.done > s.want + 6 ? "Det begynder at falde fra hinanden." : s.done > s.want - 8 ? "Det dufter færdigt." : s.done > 45 ? "Det er ved at være mørt." : "Det er råt i midten."),
};

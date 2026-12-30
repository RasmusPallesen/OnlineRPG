import { ITEMS, type ItemId } from "../items/items";
import { townPlace } from "../world/valley";
import { METAL, type MadeQuality, type Metal } from "./made";
import type { Pouch } from "./materials";
import { gripLevel, craftLevel, type CraftProgress } from "./progress";

/**
 * Smedningens regler (6.161). Et emne får fem greb. Man vælger dem selv og svarer på det, metallet fortæller; der er
 * ingen klik på tid. Hvert emne har sit eget sind, som kun ses på glød og klang, indtil man har lært det at kende.
 */
export interface SmithRecipe {
  id: string;
  item: ItemId;
  /** Fagniveauet, hvor opskriften er på niveau. */
  level: number;
  /** Stykker metal. */
  metal: number;
  extra: Pouch;
}

const recipe = (id: string, level: number, metal: number, extra: Pouch): SmithRecipe => ({ id, item: `forged_${id}`, level, metal, extra: { coal: 1, ...extra } });

export const SMITH_RECIPES: readonly SmithRecipe[] = [
  recipe("buckle", 1, 2, {}),
  recipe("knife", 1, 2, { haft: 1 }),
  recipe("sword", 3, 3, { haft: 1 }),
  recipe("shield", 3, 3, { haft: 1 }),
  recipe("wand", 4, 2, { haft: 1, quartz: 1 }),
  recipe("axe", 5, 4, { haft: 1 }),
  recipe("helm", 6, 3, {}),
  recipe("offhand_knife", 7, 2, { haft: 1 }),
  recipe("bracers", 8, 3, {}),
  recipe("staff", 9, 3, { haft: 1, quartz: 2 }),
  recipe("mail", 11, 6, { coal: 2 }),
  recipe("greaves", 13, 5, { coal: 2 }),
  recipe("greatsword", 14, 6, { haft: 1, coal: 2 }),
  recipe("plate", 15, 8, { coal: 2, garnet: 1 }),
];
const BY_ID = new Map(SMITH_RECIPES.map((r) => [r.id, r]));
export const smithRecipe = (id: unknown): SmithRecipe | undefined => BY_ID.get(id as string);

export const recipeKey = (recipe: string, metal: Metal) => `${recipe}:${metal}`;
/** Så svært er det: det sværeste af opskriften og metallet. */
export const smithTask = (r: SmithRecipe, metal: Metal): number => Math.max(r.level, METAL[metal].level);
/** Man kan prøve det, der er op til tre niveauer over én selv. */
export const SMITH_AHEAD = 3;
export const smithCost = (r: SmithRecipe, metal: Metal): Pouch => ({ ...r.extra, [metal]: r.metal });
export const smithName = (r: SmithRecipe): string => ITEMS[r.item]!.name;

/** Ambolten under udhænget hos Brand, og så tæt på (m) skal man stå. */
export const ANVIL = (() => {
  const { x, z } = townPlace(-66.2, 4.6);
  return { x, z } as const;
})();
export const ANVIL_RANGE = 6;

export const SMITH_STEPS = 5;
/** Formen (0-100), der skal til, før det er en genstand og ikke et stykke skrot. */
export const SMITH_FORM = 60;
/** Kvalitetens tærskler: god, fin og mesterlig. */
export const SMITH_MARKS = [45, 66, 86] as const;

export const SMITH_ACTS = {
  heat: { grip: "heat", name: "Varm op", text: "Tilbage i essen. Pas på: for varmt metal brænder." },
  hard: { grip: "strike", name: "Hårdt slag", text: "Flytter meget metal, men køler det." },
  soft: { grip: "strike", name: "Let slag", text: "Former lidt og retter struktur op." },
  water: { grip: "quench", name: "Hærd i vand", text: "Hårdest af alt, men det rammer brat." },
  oil: { grip: "quench", name: "Hærd i olie", text: "Roligere end vand. Koster 1 hærdeolie." },
  edge: { grip: "edge", name: "Slib", text: "Giver æg og finish. Bedst, når det er hærdet." },
} as const;
export type SmithAct = keyof typeof SMITH_ACTS;
export const isSmithAct = (v: unknown): v is SmithAct => typeof v === "string" && Object.hasOwn(SMITH_ACTS, v);

/** Emnets sind. `sign` ses straks; `lesson` står i værkbogen, når man har fået noget godt ud af det. */
export const SMITH_MOODS = {
  willing: { name: "Villigt", chance: 0.32, sign: "Metallet ligger roligt og gløder jævnt.", lesson: "Villigt emne: det gør, som du vil. Gå efter det bedste." },
  brittle: { name: "Skørt", chance: 0.18, sign: "Emnet synger højt og tyndt, når du lægger det på ambolten.", lesson: "Skørt emne: hårde slag skader det, og vand kan flække det. Brug olie." },
  tough: { name: "Sejt", chance: 0.18, sign: "Hammeren springer tilbage med et dumpt bump.", lesson: "Sejt emne: lette slag preller næsten af. Slå hårdt." },
  impure: { name: "Urent", chance: 0.16, sign: "Små sorte prikker vandrer i gløden.", lesson: "Urent emne: gør det varmere, end metallet ellers vil være, så slaggen løber ud." },
  cold: { name: "Koldt", chance: 0.16, sign: "Farven falder, næsten før du har set den.", lesson: "Koldt emne: det mister varmen dobbelt så hurtigt. Varm op, før du hærder." },
} as const;
export type SmithMood = keyof typeof SMITH_MOODS;
const MOODS = Object.keys(SMITH_MOODS) as SmithMood[];

export interface SmithWork {
  recipe: string;
  metal: Metal;
  mood: SmithMood;
  heat: number;
  form: number;
  score: number;
  step: number;
  quenched: boolean;
  /** Slaggen er brændt ud af et urent emne. */
  pure: boolean;
  ground: number;
  /** Lette slag indtil nu: hvert giver lidt mindre end det forrige. */
  soft: number;
  cracked: boolean;
}

/** Hvor god man er til netop dette: rutinen fra niveauet og fradraget for det, der er over én. */
const footing = (level: number, task: number): number => Math.max(-15, Math.min(12, (level - task) * (level < task ? 5 : 1.5)));

export function startSmithing(p: CraftProgress, r: SmithRecipe, metal: Metal, random: () => number, mood?: SmithMood): SmithWork {
  let roll = random();
  const picked = mood ?? MOODS.find((m) => (roll -= SMITH_MOODS[m].chance) < 0) ?? "willing";
  const [lo, hi] = METAL[metal].heat;
  return { recipe: r.id, metal, mood: picked, heat: Math.round(lo + (hi - lo) * 0.8), form: 0, score: 18 + footing(craftLevel(p.xp), smithTask(r, metal)), step: 0, quenched: false, pure: false, ground: 0, soft: 0, cracked: false };
}

/** Ét greb. Ændrer arbejdet og returnerer, hvad man ser og hører. */
export function smithStep(w: SmithWork, act: SmithAct, p: CraftProgress, random: () => number): string {
  const [lo, hi] = METAL[w.metal].heat;
  const skill = 1 + 0.07 * (gripLevel(p.grips[SMITH_ACTS[act].grip]) - 1);
  // Et øvet greb svinger mindre.
  const swing = 1 + (random() - 0.5) * (0.3 - 0.05 * (gripLevel(p.grips[SMITH_ACTS[act].grip]) - 1));
  const drop = w.mood === "cold" ? 2 : 1;
  w.step++;
  const cool = (by: number) => (w.heat = Math.max(8, w.heat - by * drop));
  const say = ((): string => {
    switch (act) {
      case "heat": {
        const again = w.quenched;
        if (again) {
          w.quenched = false;
          w.score -= 12;
        }
        w.heat = Math.min(100, w.heat + 34 * swing);
        if (w.heat > hi + 17) {
          w.score -= 14;
          return "Hvide gnister! Metallet brænder, og noget af det er tabt.";
        }
        if (w.mood === "impure" && !w.pure && w.heat > hi) {
          w.pure = true;
          w.score += 16 * skill;
          return "Slaggen løber ud, og gløden bliver ren.";
        }
        if (again) return "Hærdningen går ud af metallet igen.";
        return w.heat > hi ? "Det gløder næsten hvidt. Lidt for varmt." : w.heat < lo ? "Det er stadig mørkerødt." : "Gløden er jævn og god.";
      }
      case "hard":
      case "soft": {
        if (w.quenched) {
          w.score -= 20;
          if (w.mood === "brittle" || act === "hard") w.cracked = true;
          return w.cracked ? "Et hårdt kling, og så en revne tværs igennem." : "Det hærdede metal vil ikke give sig.";
        }
        const warm = w.heat >= lo;
        const fit = warm ? 1 : 0.45;
        const hot = w.heat > hi;
        if (act === "hard") {
          w.form = Math.min(100, w.form + 32 * fit * skill * swing);
          if (!warm) w.score -= 8;
          if (hot) w.score -= 5;
          if (w.mood === "brittle") w.score -= 10;
          else if (w.mood === "tough") w.score += 8;
          cool(18);
          if (w.mood === "brittle") return "Der lyder et lille knæk inde i metallet.";
          return !warm ? "Det er for koldt. Slaget sætter mærker." : hot ? "Det flyder næsten under hammeren." : "Metallet giver sig, som det skal.";
        }
        const dull = w.mood === "tough" ? 0.4 : 1;
        w.form = Math.min(100, w.form + 17 * fit * skill * swing * dull);
        w.score += (15 * fit * skill * swing * dull) / (1 + 0.35 * w.soft++);
        cool(11);
        return dull < 1 ? "Slaget preller af." : warm ? "Strukturen lægger sig, tæt og fin." : "Det er for koldt til at rette sig.";
      }
      case "water":
      case "oil": {
        if (w.quenched) return "Det er allerede hærdet.";
        const warm = w.heat >= lo;
        w.heat = 8;
        if (!warm) {
          w.score += 3;
          return "Der kommer kun lidt damp. Det var ikke varmt nok til at blive hårdt.";
        }
        w.quenched = true;
        const steel = METAL[w.metal].steel ? 1 : 0.5;
        if (act === "oil") {
          w.score += 16 * skill * swing * steel;
          return "Olien bobler, og metallet bliver mørkt og hårdt.";
        }
        if (w.mood === "brittle" && random() < 0.6) {
          w.cracked = true;
          return "Pling! Emnet flækker i vandet.";
        }
        w.score += 24 * skill * swing * steel;
        return "En sky af damp. Det ringer rent, da du løfter det op.";
      }
      case "edge": {
        w.form = Math.min(100, w.form + 4);
        w.score += ((w.quenched ? 17 : 6) * skill * swing) / (1 + w.ground);
        w.ground++;
        return w.quenched ? "Ægget står skarpt og blankt." : "Det er for blødt til at holde en rigtig æg.";
      }
    }
  })();
  if (w.step === SMITH_STEPS && !w.quenched && METAL[w.metal].steel) w.score -= 12;
  w.score = Math.min(100, Math.max(0, w.score));
  return say;
}

export const smithDone = (w: SmithWork): boolean => w.cracked || w.step >= SMITH_STEPS;
export const scoreQuality = (score: number): MadeQuality => SMITH_MARKS.filter((m) => score >= m).length as MadeQuality;
/** Kvaliteten, eller null, når det endte som skrot. */
export const smithResult = (w: SmithWork): MadeQuality | null => (w.cracked || w.form < SMITH_FORM ? null : scoreQuality(w.score));
/** Udførelsen (0,5-1,5), som læren ganges med. */
export const smithExecution = (w: SmithWork): number => (smithResult(w) === null ? 0.5 : 0.5 + Math.min(1, w.score / 90));

/** Rutinearbejde: en ting, man har lavet nok gange, laves i en fart et trin under ens bedste. */
export const ROUTINE_AFTER = 3;
export const ROUTINE_MAX = 10;
export const ROUTINE_SECONDS = 2;
export const canRoutine = (p: CraftProgress, key: string): boolean => (p.done[key] ?? 0) >= ROUTINE_AFTER && p.best[key] !== undefined;
export const routineQuality = (p: CraftProgress, key: string): MadeQuality => Math.max(0, (p.best[key] ?? 0) - 1) as MadeQuality;

/** Opdagelsernes navne: emnets sind og metallets varme. */
export const moodNote = (m: SmithMood) => `mood:${m}`;
export const metalNote = (m: Metal) => `metal:${m}`;
/** Så mange ting i et metal, før man kender dets varme. */
export const METAL_KNOWN = 3;

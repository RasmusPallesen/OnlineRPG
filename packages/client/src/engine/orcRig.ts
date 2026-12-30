import type { Locomotion } from "@onlinerpg/shared";

/**
 * Orkerne går på det fælles Quaternius-skelet, men har egne klip i orc_animations.glb
 * (scripts/orc-animations.ts): krigeren med tohåndsøkse, spejderen med bue og shamanen med stav.
 * Her står, hvilket klip hver bevægelse og hvert angreb bruger.
 */
export type OrcModel = "orc_warrior" | "orc_scout" | "orc_shaman";

const PREFIX: Record<OrcModel, string> = { orc_warrior: "OrcWarrior_", orc_scout: "OrcScout_", orc_shaman: "OrcShaman_" };

/** Hvor meget stavens top vippes i shamanens hånd (grader); klippene er lavet til netop den vinkel. */
export const ORC_STAFF_TILT = 15;

export interface OrcClips {
  clipFor: Record<Locomotion, string>;
  death: string;
  hit: string;
  stagger: string;
  /** Afspilles, når orken dukker op. */
  spawn: string;
  /** Spillets angrebsnavn → klip. `roll` (0-1) giver krigeren afveksling. */
  action: (name: string, roll?: number) => string;
}

const ACTIONS: Record<OrcModel, (name: string, roll: number) => string> = {
  orc_warrior: (name, roll) => {
    if (name === "Block") return "Block";
    if (name.startsWith("Spellcast")) return "Roar";
    // Et sving fra siden, når angrebet hedder det, og ellers hvert tredje slag.
    return /Slice|Spin/.test(name) || roll < 1 / 3 ? "Cleave" : "Chop";
  },
  // Med buen i højre hånd slår spejderen fra sig med kløerne på venstre.
  orc_scout: (name) => (name === "Block" ? "Duck" : /Ranged|Spellcast/.test(name) ? "Shoot" : "Slash"),
  orc_shaman: (name) => (name === "Block" ? "Block" : /Raise|Summon|Long/.test(name) ? "Raise" : "Cast"),
};
const SPAWN: Record<OrcModel, string> = { orc_warrior: "Roar", orc_scout: "Rise", orc_shaman: "Raise" };

export function orcClips(model: OrcModel): OrcClips {
  const p = PREFIX[model];
  const [idle, walk, run] = [`${p}Idle`, `${p}Walk`, `${p}Run`];
  return {
    clipFor: { idle, walk, run, back: walk, strafeLeft: run, strafeRight: run, jump: run, fall: run },
    death: `${p}Death`,
    hit: `${p}Hit`,
    stagger: `${p}Stagger`,
    spawn: p + SPAWN[model],
    action: (name, roll = Math.random()) => (name.startsWith("Hit_") || name === `${p}Hit` ? `${p}Hit` : p + ACTIONS[model](name, roll)),
  };
}

import { MAX_LEVEL } from "./combat/stats";
import { ITEMS } from "./items/items";
import { QUESTS } from "./npc/quests";
import { WORLD_SIZE } from "./world/terrain";

/**
 * Progression: hvad der kræves for at komme videre. Et krav kan sættes på en
 * port (et nyt område), en NPC (som først dukker op), en vare i en butik,
 * en linje i et monsters bytte og en quest. Alle krav skal være opfyldt.
 */

export type Requirement =
  | { type: "level"; level: number }
  /** Questen skal være afleveret. */
  | { type: "quest"; quest: string }
  /** Nøglen skal ligge på nøgleringen (den bruges ikke op). */
  | { type: "key"; item: string };

/** Det en spillers fremskridt kan svare på. */
export interface Progress {
  level: number;
  questDone(id: string): boolean;
  hasKey(id: string): boolean;
}

export function isMet(req: Requirement, p: Progress): boolean {
  switch (req.type) {
    case "level":
      return p.level >= req.level;
    case "quest":
      return p.questDone(req.quest);
    case "key":
      return p.hasKey(req.item);
  }
}

/** De krav, der endnu ikke er opfyldt. */
export function unmet(reqs: readonly Requirement[] | undefined, p: Progress): Requirement[] {
  return (reqs ?? []).filter((r) => !isMet(r, p));
}

export const meets = (reqs: readonly Requirement[] | undefined, p: Progress) => unmet(reqs, p).length === 0;

/** Kravet som tekst til spilleren. */
export function describeRequirement(req: Requirement): string {
  switch (req.type) {
    case "level":
      return `Niveau ${req.level}`;
    case "quest":
      return `Quest: ${QUESTS[req.quest]?.name ?? req.quest}`;
    case "key":
      return `Nøgle: ${ITEMS[req.item]?.name ?? req.item}`;
  }
}

export const describeRequirements = (reqs: readonly Requirement[]) => reqs.map(describeRequirement).join(", ");

// --- Porte ---

/** En port: står man tæt på og opfylder kravene, flyttes man til målet. */
export interface GateDef {
  id: string;
  name: string;
  x: number;
  z: number;
  /** Hvor man står, når man er kommet igennem. */
  toX: number;
  toZ: number;
  toRotY: number;
  requires: Requirement[];
  /** Hvad der står, når man ikke må komme igennem. */
  locked: string;
}

/** Hvor tæt man skal stå på en port for at bruge den. */
export const GATE_RANGE = 4;

export const DEFAULT_GATES: readonly GateDef[] = [
  {
    id: "crypt_entrance",
    name: "Kryptens port",
    x: -34,
    z: -35,
    toX: 56,
    toZ: 30,
    toRotY: 0,
    requires: [{ type: "level", level: 4 }, { type: "key", item: "crypt_key" }],
    locked: "Den tunge jernport er låst. Spalten til en stor nøgle sidder midt i den.",
  },
  { id: "crypt_exit", name: "Ud af krypten", x: 56, z: 24, toX: -34, toZ: -31, toRotY: 0, requires: [], locked: "" },
  {
    id: "crypt_inner",
    name: "Kongens sal",
    x: 56,
    z: 52,
    toX: 56,
    toZ: 57,
    toRotY: 0,
    requires: [{ type: "quest", quest: "crypt_cleansing" }],
    locked: "Porten til kongens sal rører sig ikke. Først når krypten er renset, åbner den sig.",
  },
  { id: "crypt_inner_exit", name: "Ud af kongens sal", x: 56, z: 68, toX: 56, toZ: 46, toRotY: Math.PI, requires: [], locked: "" },
];

/** Portene, der er i spillet nu (udskiftes på stedet, se NPCS). */
export const GATES: Record<string, GateDef> = Object.fromEntries(DEFAULT_GATES.map((g) => [g.id, g]));

export function gateInRange(gate: GateDef, p: { x: number; z: number }, tolerance = 0): boolean {
  return Math.hypot(p.x - gate.x, p.z - gate.z) <= GATE_RANGE + tolerance;
}

/** Den nærmeste port inden for rækkevidde. */
export function nearestGate(p: { x: number; z: number }, tolerance = 0): GateDef | undefined {
  let best: GateDef | undefined;
  let bestDist = Infinity;
  for (const g of Object.values(GATES)) {
    const d = Math.hypot(p.x - g.x, p.z - g.z);
    if (d <= GATE_RANGE + tolerance && d < bestDist) {
      best = g;
      bestDist = d;
    }
  }
  return best;
}

// --- Rensning (bruges af content.ts) ---

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

/** Renser en liste af krav. Returnerer null, hvis noget i den er ugyldigt. */
export function sanitizeRequirements(raw: unknown, knownQuests?: ReadonlySet<string>): Requirement[] | null {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > 6) return null;
  const out: Requirement[] = [];
  for (const r of raw) {
    if (!isObj(r)) return null;
    if (r.type === "level" && Number.isInteger(r.level) && (r.level as number) >= 1 && (r.level as number) <= MAX_LEVEL) {
      out.push({ type: "level", level: r.level as number });
    } else if (r.type === "quest" && typeof r.quest === "string" && (!knownQuests || knownQuests.has(r.quest))) {
      out.push({ type: "quest", quest: r.quest });
    } else if (r.type === "key" && typeof r.item === "string" && ITEMS[r.item]?.kind === "key") {
      out.push({ type: "key", item: r.item });
    } else return null;
  }
  return out;
}

export function sanitizeGate(raw: unknown, warn: (m: string) => void): GateDef | null {
  if (!isObj(raw)) return null;
  const id = typeof raw.id === "string" && /^[a-z][a-z0-9_]{0,39}$/.test(raw.id) ? raw.id : null;
  if (!id) return warn(`Port med ugyldigt id "${String(raw.id)}" er sprunget over.`), null;
  const limit = WORLD_SIZE / 2;
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= limit ? v : null);
  const [x, z, toX, toZ] = [n(raw.x), n(raw.z), n(raw.toX), n(raw.toZ)];
  const toRotY = typeof raw.toRotY === "number" && Math.abs(raw.toRotY) <= 100 ? raw.toRotY : 0;
  const name = typeof raw.name === "string" && raw.name.trim() && raw.name.length <= 40 ? raw.name : null;
  const locked = typeof raw.locked === "string" && raw.locked.length <= 300 ? raw.locked : "";
  if (x === null || z === null || toX === null || toZ === null || !name) {
    return warn(`Port ${id} er sprunget over: navn eller placering er ugyldig.`), null;
  }
  const requires = sanitizeRequirements(raw.requires);
  if (!requires) return warn(`Port ${id} er sprunget over: et krav er ugyldigt.`), null;
  return { id, name, x, z, toX, toZ, toRotY, requires, locked };
}

import { FACTIONS, type FactionId } from "../factions";
import { meets, type Progress } from "../progression";
import { QUESTS, isQuestId, type QuestId } from "./quests";

/** Det der gemmes og sendes til klienten: tællere for aktive quests og de afleverede. */
export interface QuestLogData {
  /** Quest → antal for hvert mål ("kill" og "craft" tælles her, "talk" og "visit" er 0 eller 1; "collect" ses i tasken og "material" i pungen). */
  active: Record<QuestId, number[]>;
  done: QuestId[];
}

/** Fagenes quests (6.163) er deres egen slags: de har egne pladser i questloggen, egen tæller og grønne mærker (6.176). */
export type QuestKind = "story" | "craft";
/** Fagquests kendes på deres id, så de ikke skal have en kolonne i databasen. */
export const questKind = (id: QuestId): QuestKind => (id.startsWith("fag_") ? "craft" : "story");

export type QuestStatus = "locked" | "available" | "active" | "ready" | "done";

export type QuestProblem = "choose" | "level" | "locked" | "active" | "done" | "full" | "full_craft" | "not_ready" | "invalid";

export const QUEST_PROBLEM_TEXT: Record<QuestProblem, string> = {
  choose: "Vælg en belønning først.",
  level: "Dit niveau er for lavt.",
  locked: "Den quest kan du ikke få endnu.",
  active: "Den er du allerede i gang med.",
  done: "Den har du allerede klaret.",
  full: "Du har for mange quests i gang.",
  full_craft: "Du har for mange fagquests i gang.",
  not_ready: "Du er ikke færdig endnu.",
  invalid: "Det kan du ikke.",
};

/** Så mange quests af hver slags kan man have i gang på én gang. */
export const MAX_ACTIVE_QUESTS = 10;

/** Det spilleren har i tasken (til "collect"-mål). */
export interface ItemCounter {
  count(id: string): number;
  /** Materialerne i pungen. */
  material?(id: string): number;
}

export const emptyQuestLog = (): QuestLogData => ({ active: {}, done: [] });

/** Læser en gemt questlog og fjerner alt ukendt (fx en quest, der er taget ud af spillet). */
export function sanitizeQuestLog(raw: unknown): QuestLogData {
  const log = emptyQuestLog();
  if (!raw || typeof raw !== "object") return log;
  const r = raw as Partial<QuestLogData>;
  if (Array.isArray(r.done)) log.done = [...new Set(r.done.filter(isQuestId))];
  if (r.active && typeof r.active === "object") {
    for (const [id, counts] of Object.entries(r.active)) {
      if (!isQuestId(id) || log.done.includes(id)) continue;
      const objectives = QUESTS[id]!.objectives;
      log.active[id] = objectives.map((o, i) => {
        const n = Array.isArray(counts) ? Number(counts[i]) : 0;
        return o.type !== "collect" && o.type !== "material" && Number.isInteger(n) ? Math.min(Math.max(n, 0), o.count) : 0;
      });
    }
  }
  return log;
}

/**
 * En figurs quests. Serveren ændrer den; klienten bruger samme klasse til
 * at vise status (udråbstegn og spørgsmålstegn over NPC'erne, questloggen).
 */
export class QuestLog {
  readonly active: Record<QuestId, number[]>;
  readonly done: Set<QuestId>;

  constructor(data: QuestLogData) {
    const clean = sanitizeQuestLog(data);
    this.active = clean.active;
    this.done = new Set(clean.done);
  }

  toJSON(): QuestLogData {
    return {
      active: Object.fromEntries(Object.entries(this.active).map(([id, c]) => [id, [...c]])),
      done: [...this.done],
    };
  }

  /** De aktive quests af én slags. */
  activeOf(kind: QuestKind): QuestId[] {
    return Object.keys(this.active).filter((id) => questKind(id) === kind);
  }

  /** Hvor mange quests af slagsen man har klaret. */
  doneOf(kind: QuestKind): number {
    return [...this.done].filter((id) => questKind(id) === kind).length;
  }

  /** Hvad spilleren kan af en quests krav (niveau, afleverede quests, nøgler). */
  playerProgress(
    level: number,
    hasKey: (id: string) => boolean = () => false,
    standing: (f: FactionId) => number = (f) => FACTIONS[f].base,
  ): Progress {
    return { level, questDone: (q) => this.done.has(q), hasKey, standing };
  }

  status(id: QuestId, level: number, items: ItemCounter, hasKey?: (id: string) => boolean, standing?: (f: FactionId) => number): QuestStatus {
    const q = QUESTS[id];
    if (!q) return "locked";
    if (this.done.has(id)) return "done";
    if (this.active[id]) return this.isComplete(id, items) ? "ready" : "active";
    if (level < q.level || (q.requires && !this.done.has(q.requires))) return "locked";
    if (!meets(q.requirements, this.playerProgress(level, hasKey, standing))) return "locked";
    return "available";
  }

  /** Hvor langt man er med hvert mål (højst målets antal). */
  progress(id: QuestId, items: ItemCounter): number[] {
    const q = QUESTS[id];
    const counts = this.active[id];
    if (!q || !counts) return [];
    return q.objectives.map((o, i) =>
      o.type === "collect" ? Math.min(items.count(o.item), o.count) : o.type === "material" ? Math.min(items.material?.(o.material) ?? 0, o.count) : (counts[i] ?? 0),
    );
  }

  isComplete(id: QuestId, items: ItemCounter): boolean {
    const q = QUESTS[id];
    if (!q || !this.active[id]) return false;
    const p = this.progress(id, items);
    return q.objectives.every((o, i) => (p[i] ?? 0) >= o.count);
  }

  accept(id: QuestId, level: number, hasKey?: (id: string) => boolean, standing?: (f: FactionId) => number): QuestProblem | null {
    const q = QUESTS[id];
    if (!q) return "invalid";
    if (this.done.has(id)) return "done";
    if (this.active[id]) return "active";
    if (q.requires && !this.done.has(q.requires)) return "locked";
    if (level < q.level) return "level";
    if (!meets(q.requirements, this.playerProgress(level, hasKey, standing))) return "locked";
    const kind = questKind(id);
    if (this.activeOf(kind).length >= MAX_ACTIVE_QUESTS) return kind === "craft" ? "full_craft" : "full";
    this.active[id] = q.objectives.map(() => 0);
    return null;
  }

  abandon(id: QuestId): boolean {
    if (!this.active[id]) return false;
    delete this.active[id];
    return true;
  }

  /** Tæller et dræbt monster med. Returnerer de quests, der rykkede sig. */
  onKill(monster: string): QuestId[] {
    const changed: QuestId[] = [];
    for (const [id, counts] of Object.entries(this.active)) {
      QUESTS[id]!.objectives.forEach((o, i) => {
        if (o.type === "kill" && o.monster === monster && (counts[i] ?? 0) < o.count) {
          counts[i] = (counts[i] ?? 0) + 1;
          if (!changed.includes(id)) changed.push(id);
        }
      });
    }
    return changed;
  }

  /** Spilleren har talt med en NPC (afleveret en besked). Returnerer de quests, der rykkede sig. */
  onTalk(npc: string): QuestId[] {
    const changed: QuestId[] = [];
    for (const [id, counts] of Object.entries(this.active)) {
      QUESTS[id]!.objectives.forEach((o, i) => {
        if (o.type === "talk" && o.npc === npc && !counts[i]) {
          counts[i] = 1;
          if (!changed.includes(id)) changed.push(id);
        }
      });
    }
    return changed;
  }

  /** Spilleren har lavet noget i et fag. Returnerer de quests, der rykkede sig. */
  onCraft(craft: string, recipe: string, level: number, quality: number): QuestId[] {
    const changed: QuestId[] = [];
    for (const [id, counts] of Object.entries(this.active)) {
      QUESTS[id]!.objectives.forEach((o, i) => {
        if (o.type !== "craft" || o.craft !== craft || (o.recipe && o.recipe !== recipe) || level < (o.level ?? 0) || quality < (o.quality ?? 0) || (counts[i] ?? 0) >= o.count) return;
        counts[i] = (counts[i] ?? 0) + 1;
        if (!changed.includes(id)) changed.push(id);
      });
    }
    return changed;
  }

  /** Spilleren står på et sted. Returnerer de quests, der rykkede sig. */
  onVisit(zone: string, x: number, z: number): QuestId[] {
    const changed: QuestId[] = [];
    for (const [id, counts] of Object.entries(this.active)) {
      QUESTS[id]!.objectives.forEach((o, i) => {
        if (o.type === "visit" && o.zone === zone && !counts[i] && Math.hypot(o.x - x, o.z - z) <= o.radius) {
          counts[i] = 1;
          if (!changed.includes(id)) changed.push(id);
        }
      });
    }
    return changed;
  }

  /** Har spilleren et mål af typen visit i denne zone, som endnu ikke er nået? (så serveren ved, om den skal kigge) */
  hasOpenVisit(zone: string): boolean {
    return Object.entries(this.active).some(([id, counts]) => QUESTS[id]!.objectives.some((o, i) => o.type === "visit" && o.zone === zone && !counts[i]));
  }

  /** Markerer questen som afleveret. Serveren tager genstandene og giver belønningen. */
  complete(id: QuestId) {
    delete this.active[id];
    this.done.add(id);
    // Valgte man den ene af to, falder den anden ud af loggen.
    for (const other of Object.keys(this.active)) if (QUESTS[other]?.requirements?.some((r) => r.type === "quest_not" && r.quest === id)) delete this.active[other];
  }
}
